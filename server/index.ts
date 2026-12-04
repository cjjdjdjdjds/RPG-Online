import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { SERVER_DT, SERVER_TICK_RATE, GAME_VERSION } from '../shared/constants';
import { GameWorld } from '../shared/simulation';
import { ChatMessage } from '../shared/types';
import { PersistenceManager } from './db';

interface ConnectedClient {
  ws: WebSocket;
  playerId: string | null;
  authToken: string;
  lastSavedAt: number;
}

async function bootstrap() {
  const db = new PersistenceManager();
  await db.initSchema();
  const seed = await db.getOrCreateWorldSeed();

  const clients = new Set<ConnectedClient>();

  const broadcastChat = (msg: ChatMessage) => {
    const payload = JSON.stringify({ type: 'chat', message: msg });
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN || !c.playerId) continue;
      if (msg.channel === 'clan') {
        const sender = world.players.get(msg.senderId);
        const receiver = world.players.get(c.playerId);
        if (!sender || !receiver || !sender.clanId || sender.clanId !== receiver.clanId) {
          continue;
        }
      }
      c.ws.send(payload);
    }
  };

  const world = new GameWorld({
    seed,
    isSingleplayer: false,
    callbacks: {
      onChatMessage: (msg) => {
        db.queueChatMessage(msg);
        broadcastChat(msg);
      },
      onStructureChanged: (struct, deleted) => {
        db.queueStructureChange(struct, deleted);
      },
      onClanChanged: (clan) => {
        db.queueClanChange(clan);
      },
    },
  });

  await db.loadWorldState(world);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/api/status', (_req, res) => {
    let onlineCount = 0;
    const onlineNames: string[] = [];
    for (const p of world.players.values()) {
      if (!p.isBot) {
        onlineCount++;
        onlineNames.push(p.clanTag ? `[${p.clanTag}] ${p.name}` : p.name);
      }
    }
    res.json({
      ok: true,
      game: 'CMP',
      version: GAME_VERSION,
      onlineCount,
      onlineNames,
      worldSeed: world.seed,
      worldTime: world.getNormalizedDayTime(),
      db: db.status,
    });
  });

  app.get('/api/leaderboard', async (_req, res) => {
    const entries = await db.getLeaderboard(20);
    res.json({ ok: true, entries });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const client: ConnectedClient = {
      ws,
      playerId: null,
      authToken: '',
      lastSavedAt: Date.now(),
    };
    clients.add(client);

    ws.on('message', async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', t: msg.t }));
        }
        return;
      }

      if (msg.type === 'join') {
        if (client.playerId) return;
        const rawId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const rawToken = typeof msg.token === 'string' ? msg.token : '';
        const rawName = typeof msg.name === 'string' ? msg.name : 'Выживший';
        const rawSkin = typeof msg.skin === 'string' ? msg.skin : 'amber';

        // If same playerId is already connected in another tab, disconnect old socket cleanly
        for (const other of clients) {
          if (other !== client && other.playerId && other.playerId === rawId) {
            other.ws.close(4000, 'Logged in from another tab');
          }
        }

        const auth = await db.loadOrAuthenticatePlayer(world, rawId, rawToken, rawName, rawSkin);
        client.playerId = auth.finalId;
        client.authToken = auth.finalToken;
        client.lastSavedAt = Date.now();

        world.addOrRestorePlayer(auth.player);

        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'welcome',
              playerId: auth.finalId,
              token: auth.finalToken,
              seed: world.seed,
              chatHistory: world.chatHistory,
              dbMode: db.status.mode,
            })
          );
        }

        world.pushChat(
          'system',
          'system',
          'Сервер',
          `🟢 ${auth.player.name} присоединился к выживанию!`
        );
        return;
      }

      if (!client.playerId) return;
      const pid = client.playerId;

      switch (msg.type) {
        case 'input':
          world.setPlayerInput(pid, msg.input);
          break;
        case 'space':
          world.triggerSpaceAction(pid);
          break;
        case 'firework':
          world.triggerFireworkBoostOnly(pid);
          break;
        case 'interact':
          world.interact(pid);
          break;
        case 'place_at': {
          const p = world.players.get(pid);
          if (p && typeof msg.x === 'number' && typeof msg.y === 'number') {
            world.tryUsePrimaryAction(p, { x: msg.x, y: msg.y });
          }
          break;
        }
        case 'craft':
          world.craftRecipe(pid, String(msg.recipeId || ''), Number(msg.multiplier || 1));
          break;
        case 'swap_slots':
          world.swapInventorySlots(pid, Number(msg.from), Number(msg.to));
          break;
        case 'swap_offhand':
          world.swapActiveWithOffhand(pid);
          break;
        case 'equip':
          world.equipFromInventory(pid, Number(msg.slotIdx));
          break;
        case 'unequip':
          world.unequipSlot(pid, msg.equipKey);
          break;
        case 'drop_slot':
          world.dropInventorySlot(pid, Number(msg.slotIdx));
          break;
        case 'chest_transfer':
          world.transferChestSlot(pid, Boolean(msg.fromChest), Number(msg.slotIdx));
          break;
        case 'chat': {
          const p = world.players.get(pid);
          if (p && typeof msg.text === 'string') {
            const ch = msg.channel === 'clan' && p.clanId ? 'clan' : 'global';
            world.pushChat(ch, p.id, p.name, msg.text, p.clanTag);
          }
          break;
        }
        case 'clan_create':
          world.createClan(pid, String(msg.name || ''), String(msg.tag || ''));
          break;
        case 'clan_join':
          world.joinClanByCode(pid, String(msg.code || ''));
          break;
        case 'clan_leave':
          world.leaveClan(pid);
          break;
      }
    });

    ws.on('close', async () => {
      clients.delete(client);
      if (client.playerId) {
        const p = world.players.get(client.playerId);
        if (p) {
          const elapsedSec = (Date.now() - client.lastSavedAt) / 1000;
          await db.savePlayerImmediate(p, client.authToken, elapsedSec);
          world.removePlayer(client.playerId);
          world.pushChat('system', 'system', 'Сервер', `⚪ ${p.name} покинул мир.`);
        }
      }
    });
  });

  // Authoritative 20 Hz Simulation Loop
  setInterval(() => {
    world.step(SERVER_DT);

    for (const c of clients) {
      if (!c.playerId || c.ws.readyState !== WebSocket.OPEN) continue;
      const snap = world.buildSnapshotFor(c.playerId);
      if (snap) {
        c.ws.send(JSON.stringify({ type: 'snapshot', snapshot: snap }));
      }
    }
  }, 1000 / SERVER_TICK_RATE);

  // Periodic Turso DB Batch Persistence (every 4 seconds)
  setInterval(() => {
    const now = Date.now();
    const active: { player: any; token: string; sessionDeltaSec: number }[] = [];
    for (const c of clients) {
      if (!c.playerId) continue;
      const p = world.players.get(c.playerId);
      if (p) {
        const delta = (now - c.lastSavedAt) / 1000;
        c.lastSavedAt = now;
        active.push({ player: p, token: c.authToken, sessionDeltaSec: delta });
      }
    }
    void db.flushPending(active);
  }, 4000);

  // Serve Frontend (Static in prod OR Vite middleware in dev)
  const distClientDir = path.resolve(process.cwd(), 'dist/client');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distClientDir);

  if (isProd) {
    app.use(express.static(distClientDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distClientDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`==================================================`);
    console.log(`🚀 CMP Online Survival Server running on 0.0.0.0:${port}`);
    console.log(`🗄️  Database: ${db.status.providerLabel}`);
    console.log(`🌱 World Seed: ${world.seed}`);
    console.log(`==================================================`);
  });

  const gracefulShutdown = async () => {
    console.log('[CMP] Saving world to DB before shutdown...');
    const now = Date.now();
    const active: { player: any; token: string; sessionDeltaSec: number }[] = [];
    for (const c of clients) {
      if (!c.playerId) continue;
      const p = world.players.get(c.playerId);
      if (p) active.push({ player: p, token: c.authToken, sessionDeltaSec: (now - c.lastSavedAt) / 1000 });
    }
    await db.flushPending(active);
    process.exit(0);
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

bootstrap().catch((err) => {
  console.error('[CMP] Fatal startup error:', err);
  process.exit(1);
});
