import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, Client, InStatement } from '@libsql/client';
import {
  ChatMessage,
  ClanInfo,
  LeaderboardEntry,
  PlayerEntity,
  StructureEntity,
} from '../shared/types';
import { GameWorld } from '../shared/simulation';

export interface DbStatus {
  mode: 'turso' | 'local';
  connected: boolean;
  providerLabel: string;
}

function resolveTursoConfig(): { url: string; authToken?: string; isRemoteTurso: boolean } {
  const rawUrl = (
    process.env.URL ||
    process.env.TURSO_DATABASE_URL ||
    process.env.LIBSQL_URL ||
    process.env.DATABASE_URL ||
    ''
  ).trim();

  const rawToken = (
    process.env.TOKEN ||
    process.env.TURSO_AUTH_TOKEN ||
    process.env.LIBSQL_AUTH_TOKEN ||
    process.env.DATABASE_AUTH_TOKEN ||
    ''
  ).trim();

  if (
    rawUrl &&
    (rawUrl.startsWith('libsql://') ||
      rawUrl.startsWith('wss://') ||
      rawUrl.startsWith('https://') ||
      rawUrl.startsWith('http://') ||
      rawUrl.startsWith('file:'))
  ) {
    const isRemote = !rawUrl.startsWith('file:');
    return {
      url: rawUrl,
      authToken: rawToken || undefined,
      isRemoteTurso: isRemote,
    };
  }

  // Local libSQL fallback when URL/TOKEN env vars are not set yet (e.g. local dev / preview)
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return {
    url: `file:${path.join(dataDir, 'cmp_world.db')}`,
    isRemoteTurso: false,
  };
}

export class PersistenceManager {
  public client: Client;
  public status: DbStatus;

  private dirtyStructures = new Map<string, StructureEntity>();
  private deletedStructureIds = new Set<string>();
  private dirtyClans = new Map<string, ClanInfo>();
  private pendingChats: ChatMessage[] = [];
  private flushing = false;

  constructor() {
    const cfg = resolveTursoConfig();
    this.client = createClient({
      url: cfg.url,
      authToken: cfg.authToken,
    });
    this.status = {
      mode: cfg.isRemoteTurso ? 'turso' : 'local',
      connected: false,
      providerLabel: cfg.isRemoteTurso ? 'Turso Cloud (libSQL)' : 'Local libSQL (Fallback)',
    };
  }

  public async initSchema(): Promise<void> {
    await this.client.batch(
      [
        `CREATE TABLE IF NOT EXISTS world_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS players (
          id TEXT PRIMARY KEY,
          auth_token TEXT NOT NULL,
          name TEXT NOT NULL,
          skin TEXT NOT NULL,
          clan_id TEXT,
          data_json TEXT NOT NULL,
          kills INTEGER NOT NULL DEFAULT 0,
          deaths INTEGER NOT NULL DEFAULT 0,
          raids_completed INTEGER NOT NULL DEFAULT 0,
          play_seconds INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS structures (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          clan_id TEXT,
          layer INTEGER NOT NULL,
          gx INTEGER NOT NULL,
          gy INTEGER NOT NULL,
          type TEXT NOT NULL,
          data_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS clans (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          tag TEXT NOT NULL,
          invite_code TEXT NOT NULL,
          data_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          channel TEXT NOT NULL,
          sender_name TEXT NOT NULL,
          clan_tag TEXT,
          text TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`,
      ],
      'write'
    );
    this.status.connected = true;
    console.log(`[CMP DB] Connected: ${this.status.providerLabel}`);
  }

  public async getOrCreateWorldSeed(): Promise<number> {
    const res = await this.client.execute({
      sql: `SELECT value FROM world_meta WHERE key = 'world_seed'`,
      args: [],
    });
    if (res.rows.length > 0 && res.rows[0].value) {
      const parsed = Number(res.rows[0].value);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    const seed = 20261204;
    await this.client.execute({
      sql: `INSERT OR REPLACE INTO world_meta (key, value) VALUES ('world_seed', ?)`,
      args: [String(seed)],
    });
    return seed;
  }

  public async loadWorldState(world: GameWorld): Promise<void> {
    // Load clans
    const clanRows = await this.client.execute(`SELECT data_json FROM clans`);
    for (const row of clanRows.rows) {
      try {
        const clan = JSON.parse(String(row.data_json)) as ClanInfo;
        if (clan && clan.id) world.clans.set(clan.id, clan);
      } catch {
        // ignore malformed
      }
    }

    // Load player-built structures
    const structRows = await this.client.execute(`SELECT data_json FROM structures`);
    let loadedStructs = 0;
    for (const row of structRows.rows) {
      try {
        const s = JSON.parse(String(row.data_json)) as StructureEntity;
        if (s && s.id && s.hp > 0) {
          world.addStructureInternal(s, false);
          loadedStructs++;
        }
      } catch {
        // ignore
      }
    }

    // Load last 35 chat messages
    const chatRows = await this.client.execute(
      `SELECT id, channel, sender_name, clan_tag, text, created_at
       FROM chat_messages
       ORDER BY created_at DESC
       LIMIT 35`
    );
    const loadedChat: ChatMessage[] = [];
    for (const row of chatRows.rows) {
      loadedChat.push({
        id: String(row.id),
        senderId: 'history',
        senderName: String(row.sender_name),
        clanTag: row.clan_tag ? String(row.clan_tag) : null,
        channel: (String(row.channel) as ChatMessage['channel']) || 'global',
        text: String(row.text),
        timestamp: Number(row.created_at),
      });
    }
    loadedChat.reverse();
    world.chatHistory = loadedChat;

    console.log(
      `[CMP DB] Loaded ${loadedStructs} player structures, ${world.clans.size} clans, ${loadedChat.length} chat messages.`
    );
  }

  public async loadOrAuthenticatePlayer(
    world: GameWorld,
    playerId: string,
    authToken: string,
    desiredName: string,
    desiredSkin: string
  ): Promise<{ player: PlayerEntity; finalId: string; finalToken: string }> {
    const cleanId = playerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36) || `p_${Date.now().toString(36)}`;
    const cleanToken = authToken.slice(0, 64) || `tok_${Math.random().toString(36).slice(2)}`;

    const res = await this.client.execute({
      sql: `SELECT auth_token, data_json FROM players WHERE id = ?`,
      args: [cleanId],
    });

    if (res.rows.length > 0) {
      const savedToken = String(res.rows[0].auth_token);
      if (savedToken === cleanToken) {
        try {
          const restored = JSON.parse(String(res.rows[0].data_json)) as PlayerEntity;
          restored.name = desiredName.trim().slice(0, 18) || restored.name;
          restored.skin = desiredSkin || restored.skin;
          restored.altitude = 0;
          return { player: restored, finalId: cleanId, finalToken: cleanToken };
        } catch {
          // fallback to fresh player
        }
      } else {
        // ID collision with different token — issue a fresh unique ID
        const newId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const fresh = world.createDefaultPlayer(newId, desiredName, desiredSkin);
        await this.savePlayerImmediate(fresh, cleanToken, 0);
        return { player: fresh, finalId: newId, finalToken: cleanToken };
      }
    }

    const fresh = world.createDefaultPlayer(cleanId, desiredName, desiredSkin);
    await this.savePlayerImmediate(fresh, cleanToken, 0);
    return { player: fresh, finalId: cleanId, finalToken: cleanToken };
  }

  public async savePlayerImmediate(
    p: PlayerEntity,
    authToken: string,
    deltaPlaySeconds = 0
  ): Promise<void> {
    if (p.isBot) return;
    try {
      await this.client.execute({
        sql: `INSERT INTO players (
                id, auth_token, name, skin, clan_id, data_json,
                kills, deaths, raids_completed, play_seconds, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                skin = excluded.skin,
                clan_id = excluded.clan_id,
                data_json = excluded.data_json,
                kills = excluded.kills,
                deaths = excluded.deaths,
                raids_completed = excluded.raids_completed,
                play_seconds = players.play_seconds + ?,
                updated_at = excluded.updated_at`,
        args: [
          p.id,
          authToken,
          p.name,
          p.skin,
          p.clanId,
          JSON.stringify(p),
          p.kills,
          p.deaths,
          p.raidsCompleted,
          Math.max(0, Math.round(deltaPlaySeconds)),
          Date.now(),
          Math.max(0, Math.round(deltaPlaySeconds)),
        ],
      });
    } catch (err) {
      console.error('[CMP DB] savePlayerImmediate error:', err);
    }
  }

  public queueStructureChange(s: StructureEntity, deleted = false) {
    if (s.ownerId === 'world' || s.ownerId.startsWith('npc_')) return;
    if (deleted || s.hp <= 0) {
      this.dirtyStructures.delete(s.id);
      this.deletedStructureIds.add(s.id);
    } else {
      this.deletedStructureIds.delete(s.id);
      this.dirtyStructures.set(s.id, s);
    }
  }

  public queueClanChange(clan: ClanInfo) {
    this.dirtyClans.set(clan.id, clan);
  }

  public queueChatMessage(msg: ChatMessage) {
    if (msg.channel === 'clan') return; // Keep private clan chat ephemeral or separate
    this.pendingChats.push(msg);
  }

  public async flushPending(
    activePlayers: { player: PlayerEntity; token: string; sessionDeltaSec: number }[]
  ): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      const statements: InStatement[] = [];
      const now = Date.now();

      for (const delId of this.deletedStructureIds) {
        statements.push({
          sql: `DELETE FROM structures WHERE id = ?`,
          args: [delId],
        });
      }
      this.deletedStructureIds.clear();

      for (const s of this.dirtyStructures.values()) {
        statements.push({
          sql: `INSERT OR REPLACE INTO structures (
                  id, owner_id, clan_id, layer, gx, gy, type, data_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            s.id,
            s.ownerId,
            s.clanId ?? null,
            s.layer,
            s.gx,
            s.gy,
            s.type,
            JSON.stringify(s),
            now,
          ],
        });
      }
      this.dirtyStructures.clear();

      for (const c of this.dirtyClans.values()) {
        statements.push({
          sql: `INSERT OR REPLACE INTO clans (
                  id, name, tag, invite_code, data_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)`,
          args: [c.id, c.name, c.tag, c.inviteCode, JSON.stringify(c), now],
        });
      }
      this.dirtyClans.clear();

      for (const m of this.pendingChats) {
        statements.push({
          sql: `INSERT OR REPLACE INTO chat_messages (
                  id, channel, sender_name, clan_tag, text, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)`,
          args: [m.id, m.channel, m.senderName, m.clanTag ?? null, m.text, m.timestamp],
        });
      }
      this.pendingChats = [];

      for (const entry of activePlayers) {
        const p = entry.player;
        if (p.isBot) continue;
        const sec = Math.max(0, Math.round(entry.sessionDeltaSec));
        statements.push({
          sql: `INSERT INTO players (
                  id, auth_token, name, skin, clan_id, data_json,
                  kills, deaths, raids_completed, play_seconds, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  name = excluded.name,
                  skin = excluded.skin,
                  clan_id = excluded.clan_id,
                  data_json = excluded.data_json,
                  kills = excluded.kills,
                  deaths = excluded.deaths,
                  raids_completed = excluded.raids_completed,
                  play_seconds = players.play_seconds + ?,
                  updated_at = excluded.updated_at`,
          args: [
            p.id,
            entry.token,
            p.name,
            p.skin,
            p.clanId,
            JSON.stringify(p),
            p.kills,
            p.deaths,
            p.raidsCompleted,
            sec,
            now,
            sec,
          ],
        });
      }

      if (statements.length > 0) {
        await this.client.batch(statements, 'write');
      }
    } catch (err) {
      console.error('[CMP DB] Flush batch failed:', err);
    } finally {
      this.flushing = false;
    }
  }

  public async getLeaderboard(limit = 15): Promise<LeaderboardEntry[]> {
    try {
      const res = await this.client.execute({
        sql: `SELECT p.name, c.tag AS clan_tag, p.kills, p.raids_completed, p.play_seconds
              FROM players p
              LEFT JOIN clans c ON p.clan_id = c.id
              ORDER BY p.kills DESC, p.raids_completed DESC, p.play_seconds DESC
              LIMIT ?`,
        args: [limit],
      });

      return res.rows.map((r) => ({
        name: String(r.name),
        clanTag: r.clan_tag ? String(r.clan_tag) : null,
        kills: Number(r.kills ?? 0),
        raidsCompleted: Number(r.raids_completed ?? 0),
        playSeconds: Number(r.play_seconds ?? 0),
      }));
    } catch {
      return [];
    }
  }
}
