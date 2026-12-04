import { SERVER_DT } from '../../shared/constants';
import { GameWorld } from '../../shared/simulation';
import { ChatMessage, PlayerInputPacket, StructureEntity, WorldSnapshot } from '../../shared/types';
import { soundEngine } from '../audio/soundEngine';
import { InputManager } from './inputManager';
import { GameRenderer } from './renderer';

export type PlayMode = 'online' | 'singleplayer';

export interface ClientListeners {
  onSnapshot?: (snap: WorldSnapshot) => void;
  onChatListChanged?: (messages: ChatMessage[]) => void;
  onConnectionChanged?: (status: 'connecting' | 'connected' | 'disconnected', dbMode?: string) => void;
  onPingUpdated?: (ms: number) => void;
}

const SP_SAVE_KEY = 'cmp_singleplayer_save_v1';
const PLAYER_AUTH_KEY = 'cmp_online_identity_v1';

export class GameClient {
  public mode: PlayMode;
  public input: InputManager;
  public renderer = new GameRenderer();

  private ws: WebSocket | null = null;
  private localWorld: GameWorld | null = null;
  private localPlayerId = 'sp_hero';

  public latestSnapshot: WorldSnapshot | null = null;
  public chatMessages: ChatMessage[] = [];
  public worldSeed = 20261204;
  public pingMs = 0;

  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private simAccumulator = 0;
  private lastInputSentAt = 0;
  private lastUiNotifyAt = 0;
  private spSaveAccumulator = 0;
  private pingTimer: number | null = null;
  private destroyed = false;

  private listeners: ClientListeners;

  constructor(
    mode: PlayMode,
    playerName: string,
    skin: string,
    input: InputManager,
    listeners: ClientListeners
  ) {
    this.mode = mode;
    this.input = input;
    this.listeners = listeners;

    if (mode === 'singleplayer') {
      this.initSingleplayer(playerName, skin);
    } else {
      this.initOnline(playerName, skin);
    }
  }

  private initSingleplayer(playerName: string, skin: string) {
    this.localWorld = new GameWorld({
      seed: 20261204,
      isSingleplayer: true,
      callbacks: {
        onChatMessage: (msg) => {
          this.chatMessages = [...this.chatMessages.slice(-59), msg];
          this.listeners.onChatListChanged?.(this.chatMessages);
        },
      },
    });

    let hero = this.localWorld.createDefaultPlayer(this.localPlayerId, playerName, skin);

    // Restore saved Singleplayer progress if available
    try {
      const raw = localStorage.getItem(SP_SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.player) {
          hero = {
            ...hero,
            ...parsed.player,
            id: this.localPlayerId,
            name: playerName.trim() || parsed.player.name,
            skin: skin || parsed.player.skin,
            altitude: 0,
          };
        }
        if (Array.isArray(parsed?.structures)) {
          for (const s of parsed.structures as StructureEntity[]) {
            if (s && s.id && s.hp > 0) {
              this.localWorld.addStructureInternal(s, false);
            }
          }
        }
      }
    } catch {
      // ignore corrupted save
    }

    this.localWorld.addOrRestorePlayer(hero);
    this.localWorld.pushChat(
      'system',
      'system',
      'Обучение',
      '🧭 Одиночный режим запущен! Рядом со спавном открыт Сундук Арсенала, шахты и 3 базы рейдеров для штурма!'
    );

    this.listeners.onConnectionChanged?.('connected', 'singleplayer');
    this.latestSnapshot = this.localWorld.buildSnapshotFor(this.localPlayerId);
    if (this.latestSnapshot) this.listeners.onSnapshot?.(this.latestSnapshot);
  }

  private saveSingleplayerToLocal() {
    if (!this.localWorld) return;
    const hero = this.localWorld.players.get(this.localPlayerId);
    if (!hero) return;
    const playerStructs: StructureEntity[] = [];
    for (const s of this.localWorld.structures.values()) {
      if (s.ownerId === this.localPlayerId && s.hp > 0) {
        playerStructs.push(s);
      }
    }
    try {
      localStorage.setItem(
        SP_SAVE_KEY,
        JSON.stringify({
          player: hero,
          structures: playerStructs,
        })
      );
    } catch {
      // storage quota full
    }
  }

  public resetSingleplayerSave(playerName: string, skin: string) {
    if (this.mode !== 'singleplayer') return;
    localStorage.removeItem(SP_SAVE_KEY);
    this.chatMessages = [];
    this.initSingleplayer(playerName, skin);
  }

  private initOnline(playerName: string, skin: string) {
    this.listeners.onConnectionChanged?.('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;

    let identity = {
      playerId: `p_${Math.random().toString(36).slice(2, 10)}`,
      token: `tok_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
    };
    try {
      const saved = localStorage.getItem(PLAYER_AUTH_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.playerId && parsed?.token) identity = parsed;
      } else {
        localStorage.setItem(PLAYER_AUTH_KEY, JSON.stringify(identity));
      }
    } catch {
      // ignore
    }

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.destroyed) return;
      ws.send(
        JSON.stringify({
          type: 'join',
          playerId: identity.playerId,
          token: identity.token,
          name: playerName,
          skin,
        })
      );

      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
        }
      }, 2500);
    };

    ws.onmessage = (ev) => {
      if (this.destroyed) return;
      let data: any;
      try {
        data = JSON.parse(String(ev.data));
      } catch {
        return;
      }

      if (data.type === 'welcome') {
        this.worldSeed = data.seed || 20261204;
        try {
          localStorage.setItem(
            PLAYER_AUTH_KEY,
            JSON.stringify({ playerId: data.playerId, token: data.token })
          );
        } catch {
          // ignore
        }
        this.chatMessages = Array.isArray(data.chatHistory) ? data.chatHistory : [];
        this.listeners.onChatListChanged?.(this.chatMessages);
        this.listeners.onConnectionChanged?.('connected', data.dbMode);
      } else if (data.type === 'snapshot') {
        const snap = data.snapshot as WorldSnapshot;
        this.latestSnapshot = snap;
        this.renderer.consumeFXEvents(snap, (ms, strong) => {
          if (this.input.getEffectiveMode() === 'gamepad') {
            this.input.vibrateGamepad(ms, strong, strong * 0.6);
          }
        });

        const now = performance.now();
        if (now - this.lastUiNotifyAt >= 80) {
          this.lastUiNotifyAt = now;
          this.listeners.onSnapshot?.(snap);
        }
      } else if (data.type === 'chat' && data.message) {
        this.chatMessages = [...this.chatMessages.slice(-59), data.message as ChatMessage];
        this.listeners.onChatListChanged?.(this.chatMessages);
      } else if (data.type === 'pong' && typeof data.t === 'number') {
        this.pingMs = Math.max(1, Math.round(performance.now() - data.t));
        this.listeners.onPingUpdated?.(this.pingMs);
      }
    };

    ws.onclose = () => {
      if (this.destroyed) return;
      this.listeners.onConnectionChanged?.('disconnected');
    };
  }

  public attachCanvas(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.lastFrameTime = performance.now();
    const loop = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;
      this.tickFrame(now, dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private tickFrame(nowMs: number, dt: number) {
    const canvas = this.canvas;
    if (!canvas) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const selfScreenX =
      this.latestSnapshot
        ? (this.latestSnapshot.self.x - this.renderer.camX) * this.renderer.camZoom + width / 2
        : width / 2;
    const selfScreenY =
      this.latestSnapshot
        ? (this.latestSnapshot.self.y - this.renderer.camY) * this.renderer.camZoom + height / 2
        : height / 2;

    const sampled: PlayerInputPacket = this.input.sampleInput(
      selfScreenX,
      selfScreenY,
      this.renderer.camZoom
    );

    // Compute clamped world aim target when using keyboard+mouse
    let mouseWorld: { x: number; y: number } | null = null;
    if (this.input.getEffectiveMode() === 'keyboard' && this.latestSnapshot) {
      const dist = sampled.aimDist ?? 56;
      mouseWorld = {
        x: this.latestSnapshot.self.x + Math.cos(sampled.angle) * dist,
        y: this.latestSnapshot.self.y + Math.sin(sampled.angle) * dist,
      };
    }

    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.setPlayerInput(this.localPlayerId, sampled);
      this.simAccumulator += dt;
      while (this.simAccumulator >= SERVER_DT) {
        this.simAccumulator -= SERVER_DT;
        this.localWorld.step(SERVER_DT);
        const snap = this.localWorld.buildSnapshotFor(this.localPlayerId);
        if (snap) {
          this.latestSnapshot = snap;
          this.renderer.consumeFXEvents(snap, (ms, strong) => {
            if (this.input.getEffectiveMode() === 'gamepad') {
              this.input.vibrateGamepad(ms, strong, strong * 0.6);
            }
          });
        }
      }

      this.spSaveAccumulator += dt;
      if (this.spSaveAccumulator >= 6) {
        this.spSaveAccumulator = 0;
        this.saveSingleplayerToLocal();
      }

      if (this.latestSnapshot && nowMs - this.lastUiNotifyAt >= 80) {
        this.lastUiNotifyAt = nowMs;
        this.listeners.onSnapshot?.(this.latestSnapshot);
      }
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (nowMs - this.lastInputSentAt >= 45) {
        this.lastInputSentAt = nowMs;
        this.ws.send(JSON.stringify({ type: 'input', input: sampled }));
      }
    }

    if (this.latestSnapshot) {
      this.renderer.render(canvas, this.latestSnapshot, dt, mouseWorld, this.worldSeed);
    }
  }

  // ================= GAMEPLAY ACTIONS =================
  public triggerSpace() {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.triggerSpaceAction(this.localPlayerId);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'space' }));
    }
  }

  public triggerFirework() {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.triggerFireworkBoostOnly(this.localPlayerId);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'firework' }));
    }
  }

  public triggerInteract() {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.interact(this.localPlayerId);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'interact' }));
    }
  }

  public swapOffhand() {
    soundEngine.playCraft();
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.swapActiveWithOffhand(this.localPlayerId);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'swap_offhand' }));
    }
  }

  public craft(recipeId: string, multiplier = 1) {
    soundEngine.playCraft();
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.craftRecipe(this.localPlayerId, recipeId, multiplier);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'craft', recipeId, multiplier }));
    }
  }

  public swapSlots(from: number, to: number) {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.swapInventorySlots(this.localPlayerId, from, to);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'swap_slots', from, to }));
    }
  }

  public equipSlot(slotIdx: number) {
    soundEngine.playCraft();
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.equipFromInventory(this.localPlayerId, slotIdx);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'equip', slotIdx }));
    }
  }

  public unequip(equipKey: 'helmet' | 'armor' | 'elytra' | 'offhand') {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.unequipSlot(this.localPlayerId, equipKey);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'unequip', equipKey }));
    }
  }

  public dropSlot(slotIdx: number) {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.dropInventorySlot(this.localPlayerId, slotIdx);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'drop_slot', slotIdx }));
    }
  }

  public transferChest(fromChest: boolean, slotIdx: number) {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.transferChestSlot(this.localPlayerId, fromChest, slotIdx);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'chest_transfer', fromChest, slotIdx }));
    }
  }

  public sendChat(channel: 'global' | 'clan', text: string) {
    if (!text.trim()) return;
    if (this.mode === 'singleplayer' && this.localWorld) {
      const p = this.localWorld.players.get(this.localPlayerId);
      if (p) this.localWorld.pushChat(channel, p.id, p.name, text, p.clanTag);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'chat', channel, text }));
    }
  }

  public createClan(name: string, tag: string) {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.createClan(this.localPlayerId, name, tag);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'clan_create', name, tag }));
    }
  }

  public joinClan(code: string) {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.joinClanByCode(this.localPlayerId, code);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'clan_join', code }));
    }
  }

  public leaveClan() {
    if (this.mode === 'singleplayer' && this.localWorld) {
      this.localWorld.leaveClan(this.localPlayerId);
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'clan_leave' }));
    }
  }

  public destroy() {
    this.destroyed = true;
    if (this.mode === 'singleplayer') {
      this.saveSingleplayerToLocal();
    }
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
