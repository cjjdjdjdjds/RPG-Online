import {
  CLAIM_RADIUS,
  DAY_DURATION_SEC,
  GRID_COUNT,
  HOTBAR_SLOTS,
  LAYER_MINES,
  LAYER_OVERWORLD,
  MAX_INVENTORY_SLOTS,
  PLAYER_BASE_SPEED,
  PLAYER_ELYTRA_BOOST_SPEED,
  PLAYER_ELYTRA_GLIDE_SPEED,
  PLAYER_RADIUS,
  PLAYER_SHIELD_SLOW_MULT,
  PLAYER_SPRINT_MULT,
  RAID_BLOCK_DURATION,
  SKIN_COLORS,
  TILE_SIZE,
  VIEW_DISTANCE,
  WORLD_SIZE,
} from './constants';
import { ITEMS, STRUCTURE_STATS } from './items';
import { RECIPES } from './recipes';
import {
  ChatMessage,
  ClanInfo,
  DroppedLoot,
  InventorySlot,
  LandmarkMarker,
  MobEntity,
  PlantedCharge,
  PlayerEntity,
  PlayerInputPacket,
  ProjectileEntity,
  PublicPlayerSnapshot,
  ResourceNode,
  StructureEntity,
  StructureType,
  WorldEventFX,
  WorldLayer,
  WorldSnapshot,
} from './types';
import {
  createMobEntity,
  createResourceNode,
  generateInitialWorld,
  getBiomeAt,
} from './worldGen';

let uidCounter = 1;
function nextUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(uidCounter++).toString(36)}`;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface SimulationCallbacks {
  onChatMessage?: (msg: ChatMessage) => void;
  onStructureChanged?: (struct: StructureEntity, deleted?: boolean) => void;
  onPlayerStatsChanged?: (player: PlayerEntity) => void;
  onClanChanged?: (clan: ClanInfo) => void;
}

export class GameWorld {
  public seed: number;
  public isSingleplayer: boolean;
  public tickCount = 0;
  public simTime = 65; // Start in pleasant morning daylight (0.22 of day)
  public players = new Map<string, PlayerEntity>();
  public inputs = new Map<string, PlayerInputPacket>();
  public playerCooldowns = new Map<string, number>();
  public openChestByPlayer = new Map<string, string>();

  public structures = new Map<string, StructureEntity>();
  public gridIndex = new Map<string, StructureEntity[]>(); // `${layer}:${gx}:${gy}`
  public resources = new Map<string, ResourceNode>();
  public mobs = new Map<string, MobEntity>();
  public projectiles = new Map<string, ProjectileEntity>();
  public charges = new Map<string, PlantedCharge>();
  public loots = new Map<string, DroppedLoot>();
  public recentFX: WorldEventFX[] = [];

  public clans = new Map<string, ClanInfo>();
  public chatHistory: ChatMessage[] = [];
  public staticLandmarks: LandmarkMarker[] = [];

  private lastRaidAlertByOwner = new Map<string, number>();
  private callbacks: SimulationCallbacks;

  constructor(options: { seed?: number; isSingleplayer?: boolean; callbacks?: SimulationCallbacks } = {}) {
    this.seed = options.seed ?? 202612;
    this.isSingleplayer = Boolean(options.isSingleplayer);
    this.callbacks = options.callbacks ?? {};

    const initial = generateInitialWorld(this.seed);
    for (const s of initial.structures) {
      this.addStructureInternal(s, false);
    }
    for (const r of initial.resources) {
      this.resources.set(r.id, r);
    }
    for (const m of initial.mobs) {
      this.mobs.set(m.id, m);
    }
    this.staticLandmarks = initial.landmarks;

    if (this.isSingleplayer) {
      // Spawn a Training Chest near sanctuary so solo players can optionally test endgame PvP/Elytra/Raid items immediately OR play normally
      const demoChest: StructureEntity = {
        id: 'sp_arsenal_chest',
        type: 'chest',
        layer: LAYER_OVERWORLD,
        gx: 52,
        gy: 52,
        x: 52 * TILE_SIZE + 24,
        y: 52 * TILE_SIZE + 24,
        hp: 99999,
        maxHp: 99999,
        ownerId: 'world',
        ownerName: 'Арсенал Новичка (Одиночный режим)',
        indestructible: true,
        chestSlots: [
          { itemId: 'elytra', count: 1 },
          { itemId: 'firework_rocket', count: 32 },
          { itemId: 'totem_undying', count: 2 },
          { itemId: 'iron_shield', count: 1 },
          { itemId: 'crossbow', count: 1 },
          { itemId: 'warhammer', count: 1 },
          { itemId: 'satchel_charge', count: 4 },
          { itemId: 'c4_charge', count: 2 },
          { itemId: 'arrow', count: 48 },
          { itemId: 'golden_apple', count: 4 },
          null, null, null, null, null, null, null, null,
        ],
      };
      this.addStructureInternal(demoChest, false);

      // Spawn 3 roaming AI Duelist Bots in Singleplayer so PvP mechanics (Shields, Totem pops, Swords/Bows) can be tested live!
      this.spawnPracticeBot('sp_bot_1', 'Рейдер Ворон [БОТ]', 'crimson', 2080, 2720);
      this.spawnPracticeBot('sp_bot_2', 'Охотница Рысь [БОТ]', 'emerald', 2780, 2120);
      this.spawnPracticeBot('sp_bot_3', 'Чемпион Арены [БОТ]', 'violet', 1950, 1980);
    }
  }

  private spawnPracticeBot(id: string, name: string, skin: string, x: number, y: number) {
    const bot = this.createDefaultPlayer(id, name, skin);
    bot.isBot = true;
    bot.x = x;
    bot.y = y;
    bot.inventory[0] = { itemId: 'iron_sword', count: 1 };
    bot.inventory[1] = { itemId: 'hunting_bow', count: 1 };
    bot.inventory[2] = { itemId: 'arrow', count: 64 };
    bot.equipment.offhand = { itemId: 'totem_undying', count: 1 };
    bot.equipment.helmet = { itemId: 'iron_helmet', count: 1 };
    bot.equipment.armor = { itemId: 'leather_armor', count: 1 };
    bot.equipment.elytra = { itemId: 'elytra', count: 1 };
    this.players.set(id, bot);
  }

  public createDefaultPlayer(id: string, name: string, skin = 'amber'): PlayerEntity {
    const angleOffset = Math.random() * Math.PI * 2;
    const dist = 110 + Math.random() * 80;
    const inv: (InventorySlot | null)[] = Array.from({ length: MAX_INVENTORY_SLOTS }, () => null);
    inv[0] = { itemId: 'wood_pickaxe', count: 1 };
    inv[1] = { itemId: 'wood_sword', count: 1 };
    inv[2] = { itemId: 'wood_axe', count: 1 };
    inv[3] = { itemId: 'berries', count: 8 };
    inv[4] = { itemId: 'torch_post_item', count: 3 };

    const validSkin = SKIN_COLORS.some((s) => s.id === skin) ? skin : 'amber';

    return {
      id,
      name: name.trim().slice(0, 18) || 'Выживший',
      skin: validSkin,
      clanId: null,
      clanTag: null,
      layer: LAYER_OVERWORLD,
      x: WORLD_SIZE / 2 + Math.cos(angleOffset) * dist,
      y: WORLD_SIZE / 2 + Math.sin(angleOffset) * dist,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 100,
      maxHp: 100,
      absorption: 0,
      stamina: 100,
      maxStamina: 100,
      hunger: 100,
      maxHunger: 100,
      altitude: 0,
      elytraBoostUntil: 0,
      shieldRaising: false,
      shieldRaisedAt: 0,
      shieldDisabledUntil: 0,
      attackAnimUntil: 0,
      comboStep: 0,
      bleedUntil: 0,
      burnUntil: 0,
      regenUntil: 0,
      fireResistUntil: 0,
      activeSlot: 0,
      inventory: inv,
      equipment: {
        helmet: null,
        armor: null,
        elytra: null,
        offhand: { itemId: 'wood_shield', count: 1 },
      },
      kills: 0,
      deaths: 0,
      raidsCompleted: 0,
      bedX: null,
      bedY: null,
      questsDone: [],
    };
  }

  public addOrRestorePlayer(player: PlayerEntity): PlayerEntity {
    if (player.clanId) {
      const c = this.clans.get(player.clanId);
      player.clanTag = c ? c.tag : null;
      if (!c) player.clanId = null;
    }
    this.players.set(player.id, player);
    this.inputs.set(player.id, {
      moveX: 0,
      moveY: 0,
      angle: player.angle,
      attack: false,
      secondary: false,
      sprint: false,
      activeSlot: player.activeSlot,
    });
    return player;
  }

  public removePlayer(playerId: string) {
    this.players.delete(playerId);
    this.inputs.delete(playerId);
    this.playerCooldowns.delete(playerId);
    this.openChestByPlayer.delete(playerId);
  }

  public setPlayerInput(playerId: string, input: PlayerInputPacket) {
    const p = this.players.get(playerId);
    if (!p) return;
    const slot = clamp(Math.floor(input.activeSlot || 0), 0, HOTBAR_SLOTS - 1);
    p.activeSlot = slot;
    p.angle = Number.isFinite(input.angle) ? input.angle : p.angle;
    this.inputs.set(playerId, {
      moveX: clamp(input.moveX || 0, -1, 1),
      moveY: clamp(input.moveY || 0, -1, 1),
      angle: p.angle,
      aimDist: clamp(input.aimDist ?? 56, 36, 185),
      attack: Boolean(input.attack),
      secondary: Boolean(input.secondary),
      sprint: Boolean(input.sprint),
      activeSlot: slot,
    });
  }

  public addStructureInternal(s: StructureEntity, notify = true) {
    this.structures.set(s.id, s);
    const key = `${s.layer}:${s.gx}:${s.gy}`;
    let cell = this.gridIndex.get(key);
    if (!cell) {
      cell = [];
      this.gridIndex.set(key, cell);
    }
    const existingIdx = cell.findIndex((item) => item.id === s.id);
    if (existingIdx >= 0) cell[existingIdx] = s;
    else cell.push(s);

    if (notify && s.ownerId !== 'world' && !s.ownerId.startsWith('npc_')) {
      this.callbacks.onStructureChanged?.(s, false);
    }
  }

  public removeStructureInternal(s: StructureEntity, notify = true) {
    this.structures.delete(s.id);
    const key = `${s.layer}:${s.gx}:${s.gy}`;
    const cell = this.gridIndex.get(key);
    if (cell) {
      const next = cell.filter((x) => x.id !== s.id);
      if (next.length === 0) this.gridIndex.delete(key);
      else this.gridIndex.set(key, next);
    }
    if (notify && s.ownerId !== 'world' && !s.ownerId.startsWith('npc_')) {
      this.callbacks.onStructureChanged?.(s, true);
    }
  }

  public getActiveClaimAt(layer: WorldLayer, x: number, y: number): StructureEntity | null {
    let closest: StructureEntity | null = null;
    let bestDist = CLAIM_RADIUS;
    for (const s of this.structures.values()) {
      if (s.type === 'claim_totem' && s.layer === layer && s.hp > 0) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= bestDist) {
          bestDist = d;
          closest = s;
        }
      }
    }
    return closest;
  }

  public isAuthorized(player: PlayerEntity, struct: StructureEntity): boolean {
    if (struct.ownerId === 'world') return true;
    if (struct.ownerId === player.id) return true;
    if (player.clanId && struct.clanId && player.clanId === struct.clanId) return true;
    return false;
  }

  public emitFX(fx: Omit<WorldEventFX, 'id' | 'createdAt'>) {
    this.recentFX.push({
      ...fx,
      id: nextUid('fx'),
      createdAt: this.simTime,
    });
  }

  public pushChat(
    channel: ChatMessage['channel'],
    senderId: string,
    senderName: string,
    text: string,
    clanTag?: string | null
  ) {
    const clean = text.trim().slice(0, 220);
    if (!clean) return;
    const msg: ChatMessage = {
      id: nextUid('chat'),
      senderId,
      senderName,
      clanTag: clanTag ?? null,
      channel,
      text: clean,
      timestamp: Date.now(),
    };
    this.chatHistory.push(msg);
    if (this.chatHistory.length > 60) {
      this.chatHistory.shift();
    }
    this.callbacks.onChatMessage?.(msg);
  }

  public markQuest(player: PlayerEntity, questId: string) {
    if (!player.questsDone.includes(questId)) {
      player.questsDone.push(questId);
    }
  }

  // ================= MAIN SIMULATION STEP =================
  public step(dt: number) {
    this.tickCount++;
    this.simTime += dt;

    // Keep FX from last 0.35s for snapshots
    this.recentFX = this.recentFX.filter((f) => this.simTime - f.createdAt <= 0.22);

    // Respawn depleted natural resources after 45s
    for (const r of this.resources.values()) {
      if (r.hp <= 0 && r.respawnAt && this.simTime >= r.respawnAt) {
        r.hp = r.maxHp;
        r.respawnAt = undefined;
      }
    }

    // Update AI Practice Bots if Singleplayer
    if (this.isSingleplayer) {
      this.updatePracticeBots(dt);
    }

    // Update Players
    for (const p of this.players.values()) {
      this.updatePlayer(p, dt);
    }

    // Update Auto-Turrets & Spike Traps
    this.updateBaseDefenses(dt);

    // Update Mobs
    this.updateMobs(dt);

    // Update Projectiles
    this.updateProjectiles(dt);

    // Update Planted Raid Charges (C4 / Satchels / Fire Bombs)
    this.updatePlantedCharges();

    // Update Dropped Loot & Auto-pickup
    this.updateLoots(dt);
  }

  private updatePracticeBots(dt: number) {
    const humanPlayers = Array.from(this.players.values()).filter((p) => !p.isBot && p.layer === LAYER_OVERWORLD);
    for (const bot of this.players.values()) {
      if (!bot.isBot) continue;
      let target: PlayerEntity | null = null;
      let bestDist = 340;
      for (const h of humanPlayers) {
        const d = Math.hypot(h.x - bot.x, h.y - bot.y);
        if (d < bestDist) {
          bestDist = d;
          target = h;
        }
      }

      if (target) {
        const dx = target.x - bot.x;
        const dy = target.y - bot.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angle = Math.atan2(dy, dx);
        const wantShield = bot.hp < 55 && Math.sin(this.simTime * 2.5) > 0.2;
        const useBow = dist > 165 && dist < 320;
        const activeSlot = useBow ? 1 : 0;
        const moveScale = dist > 72 ? 0.85 : -0.35;
        const strafe = Math.sin(this.simTime * 1.8 + bot.x * 0.01) * 0.45;
        this.setPlayerInput(bot.id, {
          moveX: (dx / dist) * moveScale - (dy / dist) * strafe,
          moveY: (dy / dist) * moveScale + (dx / dist) * strafe,
          angle,
          attack: !wantShield && (dist < 86 || useBow),
          secondary: wantShield,
          sprint: false,
          activeSlot,
        });
      } else {
        // Gentle patrol
        const patrolAngle = this.simTime * 0.4 + bot.id.length;
        this.setPlayerInput(bot.id, {
          moveX: Math.cos(patrolAngle) * 0.3,
          moveY: Math.sin(patrolAngle) * 0.3,
          angle: patrolAngle,
          attack: false,
          secondary: false,
          sprint: false,
          activeSlot: 0,
        });
      }
    }
  }

  private updatePlayer(p: PlayerEntity, dt: number) {
    const input = this.inputs.get(p.id) ?? {
      moveX: 0,
      moveY: 0,
      angle: p.angle,
      attack: false,
      secondary: false,
      sprint: false,
      activeSlot: p.activeSlot,
    };

    // Hunger & passive regeneration / status effects
    p.hunger = Math.max(0, p.hunger - dt * 0.14);
    if (this.simTime < p.regenUntil) {
      p.hp = Math.min(p.maxHp, p.hp + dt * 9.5);
    } else if (p.hunger > 55 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + dt * 1.4);
    }

    if (this.simTime < p.bleedUntil && Math.floor((this.simTime - dt) * 2) !== Math.floor(this.simTime * 2)) {
      this.applyDamageToPlayer(p, 4, null, 'Кровотечение', true);
    }
    if (
      this.simTime < p.burnUntil &&
      this.simTime >= p.fireResistUntil &&
      Math.floor((this.simTime - dt) * 2) !== Math.floor(this.simTime * 2)
    ) {
      this.applyDamageToPlayer(p, 5, null, 'Огонь', true);
    }

    // Shield state
    const heldSlot = p.inventory[p.activeSlot];
    const offhandSlot = p.equipment.offhand;
    const shieldItem =
      (offhandSlot && ITEMS[offhandSlot.itemId]?.category === 'shield' ? ITEMS[offhandSlot.itemId] : null) ||
      (heldSlot && ITEMS[heldSlot.itemId]?.category === 'shield' ? ITEMS[heldSlot.itemId] : null);

    const canRaiseShield = Boolean(shieldItem) && this.simTime >= p.shieldDisabledUntil && p.altitude === 0;
    if (input.secondary && canRaiseShield) {
      if (!p.shieldRaising) {
        p.shieldRaising = true;
        p.shieldRaisedAt = this.simTime;
      }
    } else {
      p.shieldRaising = false;
    }

    // Movement & Elytra Flight!
    let mx = input.moveX;
    let my = input.moveY;
    const mLen = Math.hypot(mx, my);
    if (mLen > 1) {
      mx /= mLen;
      my /= mLen;
    }

    if (p.altitude > 0) {
      // ELYTRA FLIGHT!
      if (!p.equipment.elytra || p.layer !== LAYER_OVERWORLD) {
        p.altitude = 0;
      } else {
        const isBoosted = this.simTime < p.elytraBoostUntil;
        const speed = isBoosted ? PLAYER_ELYTRA_BOOST_SPEED : PLAYER_ELYTRA_GLIDE_SPEED;
        // Glide along aim direction blended with movement stick
        const dirX = mLen > 0.15 ? mx : Math.cos(p.angle);
        const dirY = mLen > 0.15 ? my : Math.sin(p.angle);
        const dNorm = Math.hypot(dirX, dirY) || 1;
        p.vx = (dirX / dNorm) * speed;
        p.vy = (dirY / dNorm) * speed;
        p.angle = Math.atan2(p.vy, p.vx);

        const nextX = clamp(p.x + p.vx * dt, 48, WORLD_SIZE - 48);
        const nextY = clamp(p.y + p.vy * dt, 48, WORLD_SIZE - 48);
        p.x = nextX;
        p.y = nextY;

        const sinkRate = p.equipment.elytra.itemId === 'armored_elytra' ? 0.055 : 0.08;
        if (!isBoosted) {
          p.altitude = Math.max(0, p.altitude - sinkRate * dt);
        }

        // If landing onto an enemy roof, slide out so roofs protect bases from aerial landing!
        if (p.altitude === 0) {
          this.ejectFromEnemyRoofOrSolid(p);
        }
      }
    } else {
      // GROUND MOVEMENT
      let speed = PLAYER_BASE_SPEED;
      const gx = Math.floor(p.x / TILE_SIZE);
      const gy = Math.floor(p.y / TILE_SIZE);
      const cell = this.gridIndex.get(`${p.layer}:${gx}:${gy}`);
      if (cell) {
        for (const s of cell) {
          if (STRUCTURE_STATS[s.type]?.isFloor) speed *= 1.13;
          // Launch pad or Sky Tower triggers Elytra launch!
          if ((s.type === 'sky_tower' || s.type === 'launch_pad') && p.equipment.elytra && p.layer === LAYER_OVERWORLD) {
            p.altitude = 1.0;
            p.elytraBoostUntil = this.simTime + 2.0;
            this.markQuest(p, 'fly_elytra');
            this.emitFX({
              layer: p.layer,
              kind: 'firework_burst',
              x: p.x,
              y: p.y,
              color: '#38bdf8',
            });
          }
        }
      }

      if (input.sprint && mLen > 0.1 && p.stamina > 5 && !p.shieldRaising) {
        speed *= PLAYER_SPRINT_MULT;
        p.stamina = Math.max(0, p.stamina - dt * 18);
      } else {
        p.stamina = Math.min(p.maxStamina, p.stamina + dt * 16);
      }

      if (p.shieldRaising) {
        speed *= PLAYER_SHIELD_SLOW_MULT;
      }

      p.vx = mx * speed;
      p.vy = my * speed;

      this.moveCircleWithCollisions(p, p.vx * dt, p.vy * dt, PLAYER_RADIUS);
    }

    // Close open chest if walked away
    const openChestId = this.openChestByPlayer.get(p.id);
    if (openChestId) {
      const c = this.structures.get(openChestId);
      if (!c || c.hp <= 0 || c.layer !== p.layer || Math.hypot(c.x - p.x, c.y - p.y) > 135) {
        this.openChestByPlayer.delete(p.id);
      }
    }

    // Primary Attack / Mine / Shoot / Place
    if (input.attack && !p.shieldRaising) {
      this.tryUsePrimaryAction(p);
    }
  }

  private ejectFromEnemyRoofOrSolid(p: PlayerEntity) {
    const gx = Math.floor(p.x / TILE_SIZE);
    const gy = Math.floor(p.y / TILE_SIZE);
    const cell = this.gridIndex.get(`${p.layer}:${gx}:${gy}`);
    if (!cell) return;
    const blocked = cell.some(
      (s) =>
        (STRUCTURE_STATS[s.type]?.solid && !(STRUCTURE_STATS[s.type]?.isDoor && s.isOpen)) ||
        (STRUCTURE_STATS[s.type]?.isRoof && !this.isAuthorized(p, s))
    );
    if (!blocked) return;

    for (let r = 1; r <= 5; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          const tgx = clamp(gx + dx, 1, GRID_COUNT - 2);
          const tgy = clamp(gy + dy, 1, GRID_COUNT - 2);
          const tCell = this.gridIndex.get(`${p.layer}:${tgx}:${tgy}`);
          const tBlocked = tCell?.some(
            (s) =>
              (STRUCTURE_STATS[s.type]?.solid && !(STRUCTURE_STATS[s.type]?.isDoor && s.isOpen)) ||
              (STRUCTURE_STATS[s.type]?.isRoof && !this.isAuthorized(p, s))
          );
          if (!tBlocked) {
            p.x = tgx * TILE_SIZE + 24;
            p.y = tgy * TILE_SIZE + 24;
            return;
          }
        }
      }
    }
  }

  private moveCircleWithCollisions(
    ent: { layer: WorldLayer; x: number; y: number },
    dx: number,
    dy: number,
    radius: number
  ) {
    ent.x = clamp(ent.x + dx, radius + 24, WORLD_SIZE - radius - 24);
    ent.y = clamp(ent.y + dy, radius + 24, WORLD_SIZE - radius - 24);

    // Collide with nearby solid grid structures
    const minGx = Math.max(0, Math.floor((ent.x - radius - TILE_SIZE) / TILE_SIZE));
    const maxGx = Math.min(GRID_COUNT - 1, Math.floor((ent.x + radius + TILE_SIZE) / TILE_SIZE));
    const minGy = Math.max(0, Math.floor((ent.y - radius - TILE_SIZE) / TILE_SIZE));
    const maxGy = Math.min(GRID_COUNT - 1, Math.floor((ent.y + radius + TILE_SIZE) / TILE_SIZE));

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gy = minGy; gy <= maxGy; gy++) {
        const cell = this.gridIndex.get(`${ent.layer}:${gx}:${gy}`);
        if (!cell) continue;
        for (const s of cell) {
          if (s.hp <= 0) continue;
          const st = STRUCTURE_STATS[s.type];
          if (!st.solid) continue;
          if (st.isDoor && s.isOpen) continue;

          // Circle vs AABB resolution
          const left = s.gx * TILE_SIZE;
          const right = left + TILE_SIZE;
          const top = s.gy * TILE_SIZE;
          const bottom = top + TILE_SIZE;

          const closestX = clamp(ent.x, left, right);
          const closestY = clamp(ent.y, top, bottom);
          const distX = ent.x - closestX;
          const distY = ent.y - closestY;
          const distSq = distX * distX + distY * distY;

          if (distSq < radius * radius) {
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
              const overlap = radius - dist;
              ent.x += (distX / dist) * overlap;
              ent.y += (distY / dist) * overlap;
            } else {
              ent.y += radius;
            }
          }
        }
      }
    }

    // Collide with natural resource nodes
    for (const r of this.resources.values()) {
      if (r.layer !== ent.layer || r.hp <= 0 || r.kind === 'berry_bush') continue;
      const rx = ent.x - r.x;
      const ry = ent.y - r.y;
      const minD = radius + r.radius * 0.78;
      const dSq = rx * rx + ry * ry;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.01;
        const push = minD - d;
        ent.x += (rx / d) * push;
        ent.y += (ry / d) * push;
      }
    }
  }

  // ================= ACTIONS: DASH / ELYTRA / FIREWORK / OFFHAND =================
  public triggerSpaceAction(playerId: string) {
    const p = this.players.get(playerId);
    if (!p) return;

    // 1. If wearing Elytra on Overworld: Take off or Firework Boost!
    if (p.equipment.elytra && p.layer === LAYER_OVERWORLD) {
      if (p.altitude <= 0) {
        if (p.stamina < 20) return;
        p.stamina -= 20;
        p.altitude = 0.85;
        p.elytraBoostUntil = this.simTime + 0.75;
        this.markQuest(p, 'fly_elytra');
        this.emitFX({
          layer: p.layer,
          kind: 'blink',
          x: p.x,
          y: p.y,
          color: '#38bdf8',
          text: '🪽 ВЗЛЁТ!',
        });
        return;
      } else {
        // Already airborne: boost with Firework if available, else descend & land!
        if (this.consumeItemFromPlayer(p, 'firework_rocket', 1)) {
          p.altitude = 1.0;
          p.elytraBoostUntil = this.simTime + 1.85;
          this.markQuest(p, 'fly_elytra');
          this.emitFX({
            layer: p.layer,
            kind: 'firework_burst',
            x: p.x,
            y: p.y,
            color: '#f43f5e',
            text: '🎆 УСКОРЕНИЕ!',
          });
        } else {
          p.altitude = 0;
          this.ejectFromEnemyRoofOrSolid(p);
        }
        return;
      }
    }

    // 2. Ground Combat Dash / Roll!
    if (p.stamina >= 24 && p.altitude === 0) {
      p.stamina -= 24;
      const dashDist = 72;
      const dx = Math.cos(p.angle) * dashDist;
      const dy = Math.sin(p.angle) * dashDist;
      this.moveCircleWithCollisions(p, dx, dy, PLAYER_RADIUS);
      this.emitFX({
        layer: p.layer,
        kind: 'blink',
        x: p.x,
        y: p.y,
        color: '#e2e8f0',
      });
    }
  }

  public triggerFireworkBoostOnly(playerId: string) {
    const p = this.players.get(playerId);
    if (!p || !p.equipment.elytra || p.layer !== LAYER_OVERWORLD) return;
    if (this.consumeItemFromPlayer(p, 'firework_rocket', 1)) {
      p.altitude = 1.0;
      p.elytraBoostUntil = this.simTime + 1.9;
      this.markQuest(p, 'fly_elytra');
      this.emitFX({
        layer: p.layer,
        kind: 'firework_burst',
        x: p.x,
        y: p.y,
        color: '#f43f5e',
      });
    }
  }

  // ================= PRIMARY ACTION: COMBAT, MINING, BUILDING, CONSUMABLES, RAIDING =================
  public tryUsePrimaryAction(p: PlayerEntity, targetWorldPos?: { x: number; y: number }) {
    const cd = this.playerCooldowns.get(p.id) ?? 0;
    if (this.simTime < cd) return;

    const slot = p.inventory[p.activeSlot];
    const item = slot ? ITEMS[slot.itemId] : null;
    const cooldown = item?.cooldown ?? 0.36;
    this.playerCooldowns.set(p.id, this.simTime + cooldown);

    // 1. Consumables
    if (slot && item?.category === 'consumable') {
      if (item.healAmount) p.hp = Math.min(p.maxHp, p.hp + item.healAmount);
      if (item.hungerAmount) p.hunger = Math.min(p.maxHunger, p.hunger + item.hungerAmount);
      if (item.absorptionAmount) {
        p.absorption = Math.max(p.absorption, item.absorptionAmount);
        p.regenUntil = this.simTime + 6;
      }
      if (item.id === 'bandage') p.bleedUntil = 0;

      this.consumeSlot(p, p.activeSlot, 1);
      this.emitFX({
        layer: p.layer,
        kind: 'heal',
        x: p.x,
        y: p.y,
        color: '#22c55e',
        text: `+${item.healAmount ?? 0} HP`,
      });
      return;
    }

    // 2. Firework Rocket used directly while wearing Elytra -> Instant Takeoff + Rocket Boost!
    if (slot && item?.id === 'firework_rocket' && p.equipment.elytra && p.layer === LAYER_OVERWORLD) {
      this.consumeSlot(p, p.activeSlot, 1);
      p.altitude = 1.0;
      p.elytraBoostUntil = this.simTime + 2.0;
      this.markQuest(p, 'fly_elytra');
      this.emitFX({
        layer: p.layer,
        kind: 'firework_burst',
        x: p.x,
        y: p.y,
        color: '#f43f5e',
        text: '🎆 РЕАКТИВНЫЙ ВЗЛЁТ!',
      });
      return;
    }

    // 3. Equip armor/helmet/elytra/shield/totem directly by clicking!
    if (slot && item && ['helmet', 'armor', 'elytra', 'shield', 'totem'].includes(item.category)) {
      this.equipFromInventory(p.id, p.activeSlot);
      return;
    }

    // 4. Building Block Placement
    if (slot && item?.category === 'building' && item.structureType) {
      if (p.altitude > 0) {
        this.emitFX({ layer: p.layer, kind: 'text', x: p.x, y: p.y - 24, text: 'Приземлитесь для стройки!', color: '#facc15' });
        return;
      }
      const placeDist = clamp(this.inputs.get(p.id)?.aimDist ?? 56, 36, 185);
      const tx = targetWorldPos ? targetWorldPos.x : p.x + Math.cos(p.angle) * placeDist;
      const ty = targetWorldPos ? targetWorldPos.y : p.y + Math.sin(p.angle) * placeDist;
      this.tryPlaceStructure(p, p.activeSlot, item.structureType, tx, ty);
      return;
    }

    // 5. Raid Explosives (Satchel / C4 / Fire Bomb)
    if (slot && item?.category === 'explosive') {
      const plantDist = 52;
      const px = clamp(p.x + Math.cos(p.angle) * plantDist, 48, WORLD_SIZE - 48);
      const py = clamp(p.y + Math.sin(p.angle) * plantDist, 48, WORLD_SIZE - 48);
      const kind = item.id === 'c4_charge' ? 'c4' : item.id === 'satchel_charge' ? 'satchel' : 'fire_bomb';
      const fuse = kind === 'c4' ? 3.5 : kind === 'satchel' ? 4.0 : 1.8;

      const charge: PlantedCharge = {
        id: nextUid('chg'),
        ownerId: p.id,
        ownerName: p.name,
        clanId: p.clanId,
        kind,
        layer: p.layer,
        x: px,
        y: py,
        explodeAt: this.simTime + fuse,
        fuseDuration: fuse,
        raidDamage: item.raidDamage ?? 400,
        pvpDamage: kind === 'c4' ? 95 : kind === 'satchel' ? 65 : 35,
        radius: kind === 'c4' ? 115 : 95,
        woodOnly: item.woodRaidOnly,
      };
      this.charges.set(charge.id, charge);
      this.consumeSlot(p, p.activeSlot, 1);
      this.emitFX({
        layer: p.layer,
        kind: 'text',
        x: px,
        y: py - 18,
        color: '#ef4444',
        text: `💣 ${fuse.toFixed(1)}с!`,
      });
      return;
    }

    // 6. Ranged Weapons (Bow, Crossbow, Staff, Rocket Launcher, Ender Pearl)
    if (
      item &&
      item.weaponStyle &&
      ['bow', 'crossbow', 'staff', 'rocket', 'pearl'].includes(item.weaponStyle)
    ) {
      this.fireRangedWeapon(p, item);
      return;
    }

    // 7. Melee Swing & Mining!
    p.attackAnimUntil = this.simTime + 0.22;
    p.comboStep = (p.comboStep + 1) % 3;
    const isCritCombo = p.comboStep === 0 && item?.category === 'weapon';
    const isAerialDive = p.altitude > 0.15;

    let baseDamage = item?.damage ?? 9; // Bare fists = 9
    if (isCritCombo) baseDamage = Math.round(baseDamage * 1.32);
    if (isAerialDive) {
      baseDamage = Math.round(baseDamage * 1.38);
      p.altitude = 0; // Dive attack lands!
      this.ejectFromEnemyRoofOrSolid(p);
    }

    // Katana dash-step
    if (item?.weaponStyle === 'katana' && p.altitude === 0) {
      this.moveCircleWithCollisions(p, Math.cos(p.angle) * 20, Math.sin(p.angle) * 20, PLAYER_RADIUS);
    }

    const reach = item?.range ?? 62;
    const arc = item?.weaponStyle === 'spear' ? 0.68 : 1.35;

    this.emitFX({
      layer: p.layer,
      kind: isCritCombo || isAerialDive ? 'crit_slash' : 'slash',
      x: p.x + Math.cos(p.angle) * 26,
      y: p.y + Math.sin(p.angle) * 26,
      angle: p.angle,
      radius: reach,
      color: item?.color ?? '#f8fafc',
      playerId: p.id,
    });

    // Hit Players (PvP!)
    for (const other of this.players.values()) {
      if (other.id === p.id || other.layer !== p.layer) continue;
      if (p.clanId && other.clanId === p.clanId) continue; // Friendly fire protection for clanmates!
      // Can't melee high-flying players unless also airborne
      if (other.altitude > 0.35 && p.altitude < 0.1) continue;

      const dx = other.x - p.x;
      const dy = other.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > reach + PLAYER_RADIUS) continue;
      const angDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - p.angle));
      if (angDiff > arc) continue;

      this.resolvePlayerHit(p, other, baseDamage, item?.shieldBreak ?? false, item?.bleedDamage ?? 0);
    }

    // Hit Mobs
    for (const mob of this.mobs.values()) {
      if (mob.layer !== p.layer || mob.hp <= 0) continue;
      const dx = mob.x - p.x;
      const dy = mob.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > reach + mob.radius) continue;
      const angDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - p.angle));
      if (angDiff > arc + 0.15) continue;

      this.damageMob(mob, baseDamage, p);
    }

    // Hit Natural Resources (Mining Trees & Ores!)
    let minedOne = false;
    for (const res of this.resources.values()) {
      if (res.layer !== p.layer || res.hp <= 0 || minedOne) continue;
      const dx = res.x - p.x;
      const dy = res.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > reach + res.radius) continue;
      const angDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - p.angle));
      if (angDiff > 1.15) continue;

      minedOne = true;
      this.harvestResource(p, res, item);
    }

    // Hit Structures (Repair with Build Hammer OR Protected Warning!)
    if (!minedOne) {
      const checkX = p.x + Math.cos(p.angle) * 44;
      const checkY = p.y + Math.sin(p.angle) * 44;
      const gx = Math.floor(checkX / TILE_SIZE);
      const gy = Math.floor(checkY / TILE_SIZE);
      const cell = this.gridIndex.get(`${p.layer}:${gx}:${gy}`);
      if (cell && cell.length > 0) {
        const targetStruct = cell[cell.length - 1];
        if (targetStruct && !targetStruct.indestructible && targetStruct.hp > 0) {
          if (item?.id === 'build_hammer' && this.isAuthorized(p, targetStruct)) {
            if (targetStruct.hp < targetStruct.maxHp) {
              targetStruct.hp = Math.min(targetStruct.maxHp, targetStruct.hp + 120);
              this.callbacks.onStructureChanged?.(targetStruct, false);
              this.emitFX({
                layer: p.layer,
                kind: 'heal',
                x: targetStruct.x,
                y: targetStruct.y,
                color: '#38bdf8',
                text: '🔨 Починка',
              });
            }
          } else if (!this.isAuthorized(p, targetStruct)) {
            const claim = this.getActiveClaimAt(p.layer, targetStruct.x, targetStruct.y);
            if (claim && !this.isAuthorized(p, claim)) {
              // PROTECTED BY ENEMY CLAIM TOTEM — CANNOT BREAK BY HAND/PICKAXE!
              this.emitFX({
                layer: p.layer,
                kind: 'shield_block',
                x: targetStruct.x,
                y: targetStruct.y,
                color: '#f59e0b',
                text: '🔒 Защищено Приватом! Нужна взрывчатка!',
              });
            } else {
              // Unclaimed abandoned block — takes tiny chip damage
              this.damageStructure(targetStruct, 8, p, false);
            }
          }
        }
      }
    }
  }

  private fireRangedWeapon(p: PlayerEntity, item: NonNullable<(typeof ITEMS)[string]>) {
    if (item.weaponStyle === 'pearl') {
      this.consumeSlot(p, p.activeSlot, 1);
      this.spawnProjectile(p, 'pearl', item.projectileSpeed ?? 680, 5, 0, 0.65);
      return;
    }

    if (item.weaponStyle === 'staff') {
      if (p.stamina < 10) return;
      p.stamina -= 10;
      this.spawnProjectile(p, 'magic_orb', item.projectileSpeed ?? 580, item.damage ?? 32, 0, 0.9);
      return;
    }

    if (item.weaponStyle === 'rocket') {
      if (!this.consumeItemFromPlayer(p, 'raid_rocket', 1)) {
        this.emitFX({ layer: p.layer, kind: 'text', x: p.x, y: p.y - 24, text: 'Нет Осадных Ракет!', color: '#f87171' });
        return;
      }
      this.spawnProjectile(p, 'raid_rocket', item.projectileSpeed ?? 520, item.damage ?? 75, item.raidDamage ?? 260, 1.3, 95);
      return;
    }

    // Crossbow can shoot Firework Rockets if held in Offhand or Inventory!
    if (item.weaponStyle === 'crossbow') {
      if (p.equipment.offhand?.itemId === 'firework_rocket' || this.hasItem(p, 'firework_rocket', 1)) {
        // Prefer firework if in offhand, or fallback to arrows first unless no arrows
        const useFirework = p.equipment.offhand?.itemId === 'firework_rocket' || (!this.hasItem(p, 'arrow', 1) && !this.hasItem(p, 'fire_arrow', 1));
        if (useFirework && this.consumeItemFromPlayer(p, 'firework_rocket', 1)) {
          this.spawnProjectile(p, 'firework_rocket', 760, 54, 45, 0.85, 85);
          return;
        }
      }
    }

    // Bow / Crossbow arrows (check Fire Arrows first if in offhand, else normal arrow, else fire arrow)
    let arrowKind: 'arrow' | 'fire_arrow' | null = null;
    if (p.equipment.offhand?.itemId === 'fire_arrow' && this.consumeItemFromPlayer(p, 'fire_arrow', 1)) {
      arrowKind = 'fire_arrow';
    } else if (this.consumeItemFromPlayer(p, 'arrow', 1)) {
      arrowKind = 'arrow';
    } else if (this.consumeItemFromPlayer(p, 'fire_arrow', 1)) {
      arrowKind = 'fire_arrow';
    }

    if (!arrowKind) {
      this.emitFX({ layer: p.layer, kind: 'text', x: p.x, y: p.y - 24, text: 'Нет стрел!', color: '#f87171' });
      return;
    }

    const projKind = arrowKind === 'fire_arrow' ? 'fire_arrow' : item.weaponStyle === 'crossbow' ? 'bolt' : 'arrow';
    const raidDmg = arrowKind === 'fire_arrow' ? 38 : 0;
    this.spawnProjectile(
      p,
      projKind,
      item.projectileSpeed ?? 660,
      (item.damage ?? 28) + (arrowKind === 'fire_arrow' ? 6 : 0),
      raidDmg,
      0.95,
      undefined,
      arrowKind === 'fire_arrow'
    );
  }

  private spawnProjectile(
    p: PlayerEntity,
    kind: ProjectileEntity['kind'],
    speed: number,
    damage: number,
    raidDamage: number,
    ttl: number,
    splashRadius?: number,
    woodRaidOnly?: boolean
  ) {
    const id = nextUid('prj');
    this.projectiles.set(id, {
      id,
      ownerId: p.id,
      ownerName: p.name,
      clanId: p.clanId,
      layer: p.layer,
      kind,
      x: p.x + Math.cos(p.angle) * 22,
      y: p.y + Math.sin(p.angle) * 22,
      vx: Math.cos(p.angle) * speed,
      vy: Math.sin(p.angle) * speed,
      angle: p.angle,
      damage,
      raidDamage,
      woodRaidOnly,
      ttl,
      splashRadius,
    });
  }

  private resolvePlayerHit(
    attacker: PlayerEntity | null,
    defender: PlayerEntity,
    rawDamage: number,
    shieldBreak: boolean,
    bleedDamage: number,
    sourceAngle?: number
  ) {
    // Check Shield Block!
    if (defender.shieldRaising && this.simTime >= defender.shieldDisabledUntil) {
      const shieldSlot =
        defender.equipment.offhand && ITEMS[defender.equipment.offhand.itemId]?.category === 'shield'
          ? defender.equipment.offhand
          : defender.inventory[defender.activeSlot];
      const shieldDef = shieldSlot ? ITEMS[shieldSlot.itemId] : null;
      if (shieldDef && shieldDef.category === 'shield') {
        const incomingAngle =
          sourceAngle !== undefined
            ? sourceAngle
            : attacker
            ? Math.atan2(attacker.y - defender.y, attacker.x - defender.x)
            : defender.angle;
        const diff = Math.abs(normalizeAngle(incomingAngle - defender.angle));
        if (diff <= (shieldDef.shieldArc ?? 2.2) / 2) {
          if (shieldBreak) {
            // SHIELD SHATTER! (Minecraft Axe / Warhammer style!)
            defender.shieldDisabledUntil = this.simTime + 3.5;
            defender.shieldRaising = false;
            this.emitFX({
              layer: defender.layer,
              kind: 'shield_break',
              x: defender.x,
              y: defender.y,
              color: '#f59e0b',
              text: '🛡️💥 ЩИТ ПРОБИТ!',
              playerId: defender.id,
            });
            this.applyDamageToPlayer(defender, Math.round(rawDamage * 0.35), attacker);
            return 'broken';
          }

          // Perfect Parry within 0.28s!
          if (this.simTime - defender.shieldRaisedAt <= 0.28) {
            if (attacker) {
              this.playerCooldowns.set(attacker.id, this.simTime + 0.9);
              this.moveCircleWithCollisions(
                attacker,
                Math.cos(defender.angle) * 34,
                Math.sin(defender.angle) * 34,
                PLAYER_RADIUS
              );
            }
            this.emitFX({
              layer: defender.layer,
              kind: 'shield_parry',
              x: defender.x,
              y: defender.y,
              color: '#facc15',
              text: '⚡ ПАРИРОВАНИЕ!',
            });
            return 'parried';
          }

          const blockedRatio = shieldDef.shieldBlockRatio ?? 0.85;
          const rest = Math.round(rawDamage * (1 - blockedRatio));
          this.emitFX({
            layer: defender.layer,
            kind: 'shield_block',
            x: defender.x,
            y: defender.y,
            color: '#94a3b8',
            text: '🛡️ БЛОК',
          });
          if (rest > 0) {
            this.applyDamageToPlayer(defender, rest, attacker);
          }
          return 'blocked';
        }
      }
    }

    if (bleedDamage > 0) {
      defender.bleedUntil = this.simTime + 4.0;
    }

    if (attacker) {
      const kbAngle = Math.atan2(defender.y - attacker.y, defender.x - attacker.x);
      if (defender.altitude === 0) {
        this.moveCircleWithCollisions(defender, Math.cos(kbAngle) * 16, Math.sin(kbAngle) * 16, PLAYER_RADIUS);
      }
    }

    this.applyDamageToPlayer(defender, rawDamage, attacker);
    return 'hit';
  }

  public applyDamageToPlayer(
    p: PlayerEntity,
    rawDamage: number,
    attacker: PlayerEntity | null,
    reason = 'Бой',
    ignoreArmor = false
  ) {
    let dmg = rawDamage;
    if (!ignoreArmor) {
      const hDef = p.equipment.helmet ? ITEMS[p.equipment.helmet.itemId]?.defense ?? 0 : 0;
      const aDef = p.equipment.armor ? ITEMS[p.equipment.armor.itemId]?.defense ?? 0 : 0;
      const eDef = p.equipment.elytra ? ITEMS[p.equipment.elytra.itemId]?.defense ?? 0 : 0;
      const totalDef = clamp(hDef + aDef + eDef, 0, 0.65);
      dmg = Math.max(1, Math.round(dmg * (1 - totalDef)));
      if (p.altitude > 0.2) {
        dmg = Math.round(dmg * 1.12);
      }
    }

    // Golden Absorption Hearts absorb first!
    if (p.absorption > 0) {
      const absorbed = Math.min(p.absorption, dmg);
      p.absorption -= absorbed;
      dmg -= absorbed;
    }

    p.hp -= dmg;
    this.emitFX({
      layer: p.layer,
      kind: 'hit',
      x: p.x,
      y: p.y - 12,
      color: '#ef4444',
      text: `-${rawDamage > 0 ? Math.max(1, Math.round(rawDamage)) : dmg}`,
    });

    if (p.hp > 0) return;

    // ================= TOTEM OF UNDYING CHECK! =================
    let consumedTotem = false;
    if (p.equipment.offhand?.itemId === 'totem_undying' && p.equipment.offhand.count > 0) {
      p.equipment.offhand.count -= 1;
      if (p.equipment.offhand.count <= 0) p.equipment.offhand = null;
      consumedTotem = true;
    } else {
      const active = p.inventory[p.activeSlot];
      if (active?.itemId === 'totem_undying' && active.count > 0) {
        this.consumeSlot(p, p.activeSlot, 1);
        consumedTotem = true;
      }
    }

    if (consumedTotem) {
      p.hp = 45;
      p.absorption = 35;
      p.bleedUntil = 0;
      p.burnUntil = 0;
      p.regenUntil = this.simTime + 7.5;
      p.fireResistUntil = this.simTime + 12.0;
      this.markQuest(p, 'totem_ready');

      // Shockwave pushback around survivor
      for (const other of this.players.values()) {
        if (other.id === p.id || other.layer !== p.layer) continue;
        const d = Math.hypot(other.x - p.x, other.y - p.y);
        if (d < 130 && d > 1) {
          const ang = Math.atan2(other.y - p.y, other.x - p.x);
          this.moveCircleWithCollisions(other, Math.cos(ang) * 42, Math.sin(ang) * 42, PLAYER_RADIUS);
        }
      }

      this.emitFX({
        layer: p.layer,
        kind: 'totem_pop',
        x: p.x,
        y: p.y,
        radius: 140,
        color: '#facc15',
        text: '🗿 ТОТЕМ БЕССМЕРТИЯ!',
        playerId: p.id,
      });

      this.pushChat('kill', 'system', 'Тотем', `🗿 ${p.name} спасся от гибели с помощью Тотема Бессмертия!`);
      return;
    }

    // ================= PLAYER DEATH & LOOT DROP =================
    p.deaths += 1;
    if (attacker && attacker.id !== p.id) {
      attacker.kills += 1;
      this.callbacks.onPlayerStatsChanged?.(attacker);
      this.pushChat('kill', 'system', 'PvP', `⚔️ ${attacker.name} поверг ${p.name}!`);
    } else {
      this.pushChat('kill', 'system', 'Мир', `💀 ${p.name} погиб (${reason}).`);
    }

    // Drop inventory items (bots replenish after respawn)
    for (let i = 0; i < p.inventory.length; i++) {
      const s = p.inventory[i];
      if (!s) continue;
      if (s.itemId === 'wood_pickaxe' || s.itemId === 'wood_sword') continue;
      this.spawnLoot(p.layer, p.x, p.y, s.itemId, s.count);
      p.inventory[i] = null;
    }

    // Ensure starter tools after respawn
    if (!this.hasItem(p, 'wood_pickaxe', 1)) this.giveItem(p, 'wood_pickaxe', 1);
    if (!this.hasItem(p, 'wood_sword', 1)) this.giveItem(p, 'wood_sword', 1);

    p.hp = p.maxHp;
    p.absorption = 0;
    p.hunger = 100;
    p.stamina = 100;
    p.altitude = 0;
    p.bleedUntil = 0;
    p.burnUntil = 0;
    p.layer = LAYER_OVERWORLD;

    if (p.isBot) {
      p.x = 1900 + Math.random() * 1000;
      p.y = 1900 + Math.random() * 1000;
      p.inventory[0] = { itemId: 'iron_sword', count: 1 };
      p.inventory[1] = { itemId: 'hunting_bow', count: 1 };
      p.inventory[2] = { itemId: 'arrow', count: 48 };
      p.equipment.offhand = { itemId: 'totem_undying', count: 1 };
    } else if (p.bedX && p.bedY) {
      // Check if player's bed still exists!
      const bgx = Math.floor(p.bedX / TILE_SIZE);
      const bgy = Math.floor(p.bedY / TILE_SIZE);
      const cell = this.gridIndex.get(`${LAYER_OVERWORLD}:${bgx}:${bgy}`);
      const hasBed = cell?.some((s) => s.type === 'bed' && s.hp > 0 && this.isAuthorized(p, s));
      if (hasBed) {
        p.x = p.bedX;
        p.y = p.bedY;
      } else {
        p.bedX = null;
        p.bedY = null;
        p.x = WORLD_SIZE / 2 + (Math.random() - 0.5) * 160;
        p.y = WORLD_SIZE / 2 + (Math.random() - 0.5) * 160;
      }
    } else {
      p.x = WORLD_SIZE / 2 + (Math.random() - 0.5) * 160;
      p.y = WORLD_SIZE / 2 + (Math.random() - 0.5) * 160;
    }

    this.callbacks.onPlayerStatsChanged?.(p);
  }

  // ================= MINING & HARVESTING =================
  private harvestResource(
    p: PlayerEntity,
    res: ResourceNode,
    tool: (typeof ITEMS)[string] | null
  ) {
    const isTree = res.kind === 'oak_tree' || res.kind === 'pine_tree' || res.kind === 'berry_bush';
    const tier = tool?.mineTier ?? 0;

    if (!isTree && tier < res.reqTier) {
      const neededNames = ['', 'Деревянная кирка', 'Каменная кирка', 'Железная кирка', 'Алмазная кирка'];
      this.emitFX({
        layer: p.layer,
        kind: 'text',
        x: res.x,
        y: res.y - 20,
        color: '#f87171',
        text: `Нужна ${neededNames[res.reqTier] || 'Кирка выше'}!`,
      });
      return;
    }

    const power = isTree ? tool?.woodPower ?? 10 : tool?.stonePower ?? 12;
    res.hp -= power;

    this.emitFX({
      layer: p.layer,
      kind: 'mine_hit',
      x: res.x,
      y: res.y,
      color: isTree ? '#84cc16' : '#cbd5e1',
    });

    // Give resources progressively on hit + bonus on break!
    const yieldTable: Record<ResourceNode['kind'], { itemId: string; hitCount: number; breakBonus: number }> = {
      oak_tree: { itemId: 'wood', hitCount: 3, breakBonus: 7 },
      pine_tree: { itemId: 'wood', hitCount: 4, breakBonus: 8 },
      berry_bush: { itemId: 'berries', hitCount: 2, breakBonus: 3 },
      stone_node: { itemId: 'stone', hitCount: 3, breakBonus: 6 },
      coal_vein: { itemId: 'coal', hitCount: 2, breakBonus: 5 },
      iron_vein: { itemId: 'iron_ore', hitCount: 2, breakBonus: 4 },
      sulfur_vein: { itemId: 'sulfur_ore', hitCount: 2, breakBonus: 5 },
      gold_vein: { itemId: 'gold_ore', hitCount: 2, breakBonus: 3 },
      diamond_vein: { itemId: 'diamond', hitCount: 1, breakBonus: 3 },
      obsidian_vein: { itemId: 'obsidian', hitCount: 1, breakBonus: 3 },
      crystal_cluster: { itemId: 'crystal_core', hitCount: 1, breakBonus: 2 },
    };

    const y = yieldTable[res.kind];
    this.giveItemOrDrop(p, y.itemId, y.hitCount);
    this.markQuest(p, 'gather_resources');

    if (res.hp <= 0) {
      res.hp = 0;
      res.respawnAt = this.simTime + 45;
      this.giveItemOrDrop(p, y.itemId, y.breakBonus);
    }
  }

  // ================= BUILDING & STRUCTURE PROTECTION =================
  private tryPlaceStructure(
    p: PlayerEntity,
    slotIndex: number,
    structType: StructureType,
    tx: number,
    ty: number
  ) {
    if (Math.hypot(tx - p.x, ty - p.y) > 210) return;

    const gx = clamp(Math.floor(tx / TILE_SIZE), 2, GRID_COUNT - 3);
    const gy = clamp(Math.floor(ty / TILE_SIZE), 2, GRID_COUNT - 3);
    const wx = gx * TILE_SIZE + 24;
    const wy = gy * TILE_SIZE + 24;

    // Protect Central Spawn Sanctuary & Mine Entrances
    if (p.layer === LAYER_OVERWORLD && Math.hypot(wx - 2424, wy - 2424) < 230) {
      this.emitFX({
        layer: p.layer,
        kind: 'text',
        x: wx,
        y: wy,
        color: '#f87171',
        text: 'Нельзя строить на Алтаре Спавна!',
      });
      return;
    }

    for (const s of this.structures.values()) {
      if (
        s.layer === p.layer &&
        (s.type === 'mine_entrance' || s.type === 'mine_exit' || s.type === 'sky_tower') &&
        Math.hypot(s.x - wx, s.y - wy) < 110
      ) {
        this.emitFX({
          layer: p.layer,
          kind: 'text',
          x: wx,
          y: wy,
          color: '#f87171',
          text: 'Слишком близко к входу в Шахту/Шпилю!',
        });
        return;
      }
    }

    // Check Active Claim Protection!
    const claim = this.getActiveClaimAt(p.layer, wx, wy);
    if (claim && !this.isAuthorized(p, claim)) {
      this.emitFX({
        layer: p.layer,
        kind: 'shield_block',
        x: wx,
        y: wy,
        color: '#f59e0b',
        text: `🔒 Чужая территория [${claim.ownerName}]!`,
      });
      return;
    }

    // Raid Block check: cannot rebuild walls mid-raid!
    if (claim && claim.raidBlockUntil && claim.raidBlockUntil > this.simTime) {
      const rem = Math.ceil(claim.raidBlockUntil - this.simTime);
      this.emitFX({
        layer: p.layer,
        kind: 'text',
        x: wx,
        y: wy,
        color: '#ef4444',
        text: `🚨 РЕЙД-БЛОК (${rem}с)! Стройка заблокирована!`,
      });
      return;
    }

    // Prevent placing Claim Totem overlapping another Claim Totem
    if (structType === 'claim_totem') {
      for (const s of this.structures.values()) {
        if (s.type === 'claim_totem' && s.layer === p.layer && s.hp > 0) {
          if (!this.isAuthorized(p, s) && Math.hypot(s.x - wx, s.y - wy) < CLAIM_RADIUS * 1.75) {
            this.emitFX({
              layer: p.layer,
              kind: 'text',
              x: wx,
              y: wy,
              color: '#f87171',
              text: 'Слишком близко к чужому Привату!',
            });
            return;
          }
        }
      }
    }

    const stStats = STRUCTURE_STATS[structType];
    const existing = this.gridIndex.get(`${p.layer}:${gx}:${gy}`) ?? [];
    const sameCategoryExists = existing.some((e) => {
      if (e.hp <= 0) return false;
      const es = STRUCTURE_STATS[e.type];
      if (stStats.isFloor) return Boolean(es.isFloor);
      if (stStats.isRoof) return Boolean(es.isRoof);
      return !es.isFloor && !es.isRoof;
    });
    if (sameCategoryExists) return;

    // Don't trap self inside solid wall
    if (stStats.solid && Math.hypot(p.x - wx, p.y - wy) < TILE_SIZE * 0.65) {
      return;
    }

    const created: StructureEntity = {
      id: nextUid('str'),
      type: structType,
      layer: p.layer,
      gx,
      gy,
      x: wx,
      y: wy,
      hp: stStats.maxHp,
      maxHp: stStats.maxHp,
      ownerId: p.id,
      ownerName: p.name,
      clanId: p.clanId,
      isOpen: false,
      chestSlots: structType === 'chest' ? Array.from({ length: 18 }, () => null) : undefined,
    };

    this.addStructureInternal(created, true);
    this.consumeSlot(p, slotIndex, 1);

    if (structType === 'claim_totem') {
      this.markQuest(p, 'build_claim');
      this.emitFX({
        layer: p.layer,
        kind: 'heal',
        x: wx,
        y: wy,
        color: '#f59e0b',
        text: '🏛️ Территория защищена Приватом!',
      });
    } else if (structType === 'bed') {
      p.bedX = wx;
      p.bedY = wy;
      this.emitFX({
        layer: p.layer,
        kind: 'heal',
        x: wx,
        y: wy,
        color: '#22c55e',
        text: '🛏️ Точка возрождения установлена!',
      });
    }
  }

  public damageStructure(
    s: StructureEntity,
    dmg: number,
    attacker: PlayerEntity | null,
    isRaidWeapon: boolean,
    woodOnly = false
  ) {
    if (s.indestructible || s.hp <= 0 || dmg <= 0) return;
    const st = STRUCTURE_STATS[s.type];
    if (woodOnly && !st.woodMaterial) {
      this.emitFX({
        layer: s.layer,
        kind: 'shield_block',
        x: s.x,
        y: s.y,
        color: '#94a3b8',
        text: 'Огонь не берёт камень/металл!',
      });
      return;
    }

    const claim = this.getActiveClaimAt(s.layer, s.x, s.y);
    if (claim && (!attacker || !this.isAuthorized(attacker, claim)) && !isRaidWeapon) {
      return;
    }

    // Trigger Raid Block & Raid Notification!
    if (claim && isRaidWeapon && (!attacker || !this.isAuthorized(attacker, claim))) {
      claim.raidBlockUntil = this.simTime + RAID_BLOCK_DURATION;
      const lastAlert = this.lastRaidAlertByOwner.get(claim.id) ?? -999;
      if (this.simTime - lastAlert > 18) {
        this.lastRaidAlertByOwner.set(claim.id, this.simTime);
        this.pushChat(
          'raid',
          'system',
          'РЕЙД',
          `🚨 ШТУРМ БАЗЫ! Атакована постройка [${claim.ownerName}] в секторе (${claim.gx}, ${claim.gy})!`
        );
      }
      if (attacker) this.markQuest(attacker, 'raid_base');
    }

    s.hp -= dmg;
    if (s.hp <= 0) {
      s.hp = 0;
      // Spill Chest Loot on destruction!
      if (s.chestSlots) {
        for (const item of s.chestSlots) {
          if (item && item.count > 0) {
            this.spawnLoot(s.layer, s.x, s.y, item.itemId, item.count);
          }
        }
      }
      if (s.type === 'claim_totem') {
        if (attacker) {
          attacker.raidsCompleted += 1;
          this.markQuest(attacker, 'raid_base');
          this.callbacks.onPlayerStatsChanged?.(attacker);
        }
        this.pushChat(
          'raid',
          'system',
          'РЕЙД',
          `💥 Тотем Привата [${s.ownerName}] УНИЧТОЖЕН${attacker ? ` игроком ${attacker.name}` : ''}! Защита дома снята!`
        );
      }
      this.removeStructureInternal(s, true);
    } else {
      this.callbacks.onStructureChanged?.(s, false);
    }
  }

  // ================= INTERACT: DOORS, CHESTS, MINE ENTRANCES, DISMANTLE =================
  public interact(playerId: string) {
    const p = this.players.get(playerId);
    if (!p || p.altitude > 0.25) return;

    // 1. Find closest interactive structure within 95px
    let bestStruct: StructureEntity | null = null;
    let bestDist = 96;

    for (const s of this.structures.values()) {
      if (s.layer !== p.layer || s.hp <= 0) continue;
      if (
        s.type === 'mine_entrance' ||
        s.type === 'mine_exit' ||
        s.type === 'wood_door' ||
        s.type === 'iron_door' ||
        s.type === 'chest' ||
        s.type === 'loot_vault' ||
        s.type === 'bed' ||
        s.type === 'claim_totem' ||
        (p.inventory[p.activeSlot]?.itemId === 'build_hammer' && this.isAuthorized(p, s) && !s.indestructible)
      ) {
        const d = Math.hypot(s.x - p.x, s.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          bestStruct = s;
        }
      }
    }

    if (!bestStruct) return;

    // Mine Entrance / Exit transition!
    if (bestStruct.type === 'mine_entrance') {
      p.layer = LAYER_MINES;
      p.altitude = 0;
      p.x = bestStruct.x;
      p.y = bestStruct.y + TILE_SIZE;
      this.openChestByPlayer.delete(p.id);
      this.markQuest(p, 'enter_mine');
      this.emitFX({
        layer: LAYER_MINES,
        kind: 'blink',
        x: p.x,
        y: p.y,
        color: '#facc15',
        text: '⛏️ Подземные Шахты',
      });
      return;
    }

    if (bestStruct.type === 'mine_exit') {
      p.layer = LAYER_OVERWORLD;
      p.altitude = 0;
      p.x = bestStruct.x;
      p.y = bestStruct.y + TILE_SIZE;
      this.openChestByPlayer.delete(p.id);
      this.emitFX({
        layer: LAYER_OVERWORLD,
        kind: 'blink',
        x: p.x,
        y: p.y,
        color: '#38bdf8',
        text: '🌍 Поверхность',
      });
      return;
    }

    // Dismantle own structure when holding Build Hammer!
    const held = p.inventory[p.activeSlot];
    if (held?.itemId === 'build_hammer' && this.isAuthorized(p, bestStruct) && !bestStruct.indestructible) {
      const claim = this.getActiveClaimAt(p.layer, bestStruct.x, bestStruct.y);
      if (claim?.raidBlockUntil && claim.raidBlockUntil > this.simTime) {
        this.emitFX({
          layer: p.layer,
          kind: 'text',
          x: bestStruct.x,
          y: bestStruct.y,
          color: '#ef4444',
          text: 'Нельзя разбирать во время Рейд-Блока!',
        });
        return;
      }
      if (bestStruct.chestSlots) {
        for (const item of bestStruct.chestSlots) {
          if (item) this.spawnLoot(p.layer, bestStruct.x, bestStruct.y, item.itemId, item.count);
        }
      }
      const dropId = STRUCTURE_STATS[bestStruct.type].dropItem;
      if (dropId) this.giveItemOrDrop(p, dropId, 1);
      this.removeStructureInternal(bestStruct, true);
      return;
    }

    // Doors (Owner & Clan only!)
    if (bestStruct.type === 'wood_door' || bestStruct.type === 'iron_door') {
      const claim = this.getActiveClaimAt(p.layer, bestStruct.x, bestStruct.y);
      if (this.isAuthorized(p, bestStruct) || (!claim && bestStruct.ownerId.startsWith('npc_'))) {
        bestStruct.isOpen = !bestStruct.isOpen;
        this.callbacks.onStructureChanged?.(bestStruct, false);
      } else {
        this.emitFX({
          layer: p.layer,
          kind: 'shield_block',
          x: bestStruct.x,
          y: bestStruct.y,
          color: '#ef4444',
          text: '🔒 Дверь заперта владельцем! Взорвите для рейда!',
        });
      }
      return;
    }

    // Chests & Loot Vaults!
    if (bestStruct.type === 'chest' || bestStruct.type === 'loot_vault') {
      const claim = this.getActiveClaimAt(p.layer, bestStruct.x, bestStruct.y);
      const lockedByEnemyClaim =
        bestStruct.ownerId !== 'world' &&
        claim &&
        !this.isAuthorized(p, claim) &&
        !this.isAuthorized(p, bestStruct);

      if (lockedByEnemyClaim) {
        this.emitFX({
          layer: p.layer,
          kind: 'shield_block',
          x: bestStruct.x,
          y: bestStruct.y,
          color: '#f59e0b',
          text: '🔒 Сундук защищён Тотемом Привата! Сломайте сундук или Тотем взрывчаткой!',
        });
        return;
      }

      if (this.openChestByPlayer.get(p.id) === bestStruct.id) {
        this.openChestByPlayer.delete(p.id);
      } else {
        this.openChestByPlayer.set(p.id, bestStruct.id);
      }
      return;
    }

    // Bed respawn bind
    if (bestStruct.type === 'bed' && this.isAuthorized(p, bestStruct)) {
      p.bedX = bestStruct.x;
      p.bedY = bestStruct.y;
      this.emitFX({
        layer: p.layer,
        kind: 'heal',
        x: bestStruct.x,
        y: bestStruct.y,
        color: '#22c55e',
        text: '🛏️ Дом привязан!',
      });
      return;
    }

    // Claim Totem sync clan
    if (bestStruct.type === 'claim_totem' && this.isAuthorized(p, bestStruct)) {
      bestStruct.clanId = p.clanId;
      this.callbacks.onStructureChanged?.(bestStruct, false);
      this.emitFX({
        layer: p.layer,
        kind: 'heal',
        x: bestStruct.x,
        y: bestStruct.y,
        color: '#f59e0b',
        text: p.clanTag ? `🏛️ Доступ открыт клану [${p.clanTag}]!` : '🏛️ Тотем Привата активен!',
      });
    }
  }

  // ================= BASE DEFENSES, PROJECTILES, EXPLOSIONS & MOBS =================
  private updateBaseDefenses(dt: number) {
    for (const s of this.structures.values()) {
      if (s.hp <= 0) continue;

      if (s.type === 'spike_trap') {
        for (const p of this.players.values()) {
          if (p.layer !== s.layer || p.altitude > 0.2 || this.isAuthorized(p, s)) continue;
          if (Math.hypot(p.x - s.x, p.y - s.y) < 28) {
            if (!s.lastShotAt || this.simTime - s.lastShotAt > 0.9) {
              s.lastShotAt = this.simTime;
              this.applyDamageToPlayer(p, 16, null, 'Шипы базы');
            }
          }
        }
      }

      if (s.type === 'auto_turret') {
        if (s.lastShotAt && this.simTime - s.lastShotAt < 0.85) continue;
        let target: PlayerEntity | null = null;
        let bestDist = 340;
        for (const p of this.players.values()) {
          if (p.layer !== s.layer || p.isBot || this.isAuthorized(p, s)) continue;
          const d = Math.hypot(p.x - s.x, p.y - s.y);
          if (d < bestDist) {
            bestDist = d;
            target = p;
          }
        }
        if (target) {
          s.lastShotAt = this.simTime;
          const ang = Math.atan2(target.y - s.y, target.x - s.x);
          const id = nextUid('tur');
          this.projectiles.set(id, {
            id,
            ownerId: s.ownerId,
            ownerName: 'Авто-Турель',
            clanId: s.clanId,
            layer: s.layer,
            kind: 'turret_laser',
            x: s.x + Math.cos(ang) * 20,
            y: s.y + Math.sin(ang) * 20,
            vx: Math.cos(ang) * 720,
            vy: Math.sin(ang) * 720,
            angle: ang,
            damage: 18,
            raidDamage: 0,
            ttl: 0.6,
          });
        }
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (const prj of Array.from(this.projectiles.values())) {
      prj.ttl -= dt;
      prj.x += prj.vx * dt;
      prj.y += prj.vy * dt;

      const owner = this.players.get(prj.ownerId) ?? null;

      // Ender Pearl teleports owner on expire or wall hit!
      if (prj.kind === 'pearl') {
        const gx = Math.floor(prj.x / TILE_SIZE);
        const gy = Math.floor(prj.y / TILE_SIZE);
        const hitWall = this.gridIndex
          .get(`${prj.layer}:${gx}:${gy}`)
          ?.some((s) => STRUCTURE_STATS[s.type]?.solid && !(STRUCTURE_STATS[s.type]?.isDoor && s.isOpen));
        if (hitWall || prj.ttl <= 0) {
          if (owner && owner.layer === prj.layer) {
            owner.x = clamp(prj.x - prj.vx * dt, 48, WORLD_SIZE - 48);
            owner.y = clamp(prj.y - prj.vy * dt, 48, WORLD_SIZE - 48);
            this.ejectFromEnemyRoofOrSolid(owner);
            this.emitFX({ layer: owner.layer, kind: 'blink', x: owner.x, y: owner.y, color: '#14b8a6', text: '✨ БЛИНК!' });
          }
          this.projectiles.delete(prj.id);
        }
        continue;
      }

      if (prj.ttl <= 0 || prj.x < 16 || prj.y < 16 || prj.x > WORLD_SIZE - 16 || prj.y > WORLD_SIZE - 16) {
        if (prj.splashRadius) {
          this.triggerExplosion(prj.layer, prj.x, prj.y, prj.splashRadius, prj.damage, prj.raidDamage, owner, prj.woodRaidOnly);
        }
        this.projectiles.delete(prj.id);
        continue;
      }

      // Check Player Hit
      let consumed = false;
      for (const p of this.players.values()) {
        if (p.id === prj.ownerId || p.layer !== prj.layer) continue;
        if (prj.clanId && p.clanId && prj.clanId === p.clanId) continue;
        if (Math.hypot(p.x - prj.x, p.y - prj.y) <= PLAYER_RADIUS + 8) {
          if (prj.splashRadius) {
            this.triggerExplosion(prj.layer, prj.x, prj.y, prj.splashRadius, prj.damage, prj.raidDamage, owner, prj.woodRaidOnly);
          } else {
            const incomingAngle = Math.atan2(-prj.vy, -prj.vx);
            const res = this.resolvePlayerHit(owner, p, prj.damage, false, 0, incomingAngle);
            if (res === 'hit' && prj.kind === 'fire_arrow') {
              p.burnUntil = this.simTime + 4.0;
            }
          }
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.projectiles.delete(prj.id);
        continue;
      }

      // Check Mob Hit
      for (const m of this.mobs.values()) {
        if (m.layer !== prj.layer || m.hp <= 0) continue;
        // Bandit structure turrets shouldn't shoot bandit mobs
        if (prj.ownerId.startsWith('npc_') || prj.ownerId.startsWith('mob_')) continue;
        if (Math.hypot(m.x - prj.x, m.y - prj.y) <= m.radius + 8) {
          if (prj.splashRadius) {
            this.triggerExplosion(prj.layer, prj.x, prj.y, prj.splashRadius, prj.damage, prj.raidDamage, owner, prj.woodRaidOnly);
          } else {
            this.damageMob(m, prj.damage, owner);
          }
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.projectiles.delete(prj.id);
        continue;
      }

      // Check Solid Structure Hit
      const gx = Math.floor(prj.x / TILE_SIZE);
      const gy = Math.floor(prj.y / TILE_SIZE);
      const cell = this.gridIndex.get(`${prj.layer}:${gx}:${gy}`);
      if (cell) {
        const solidHit = cell.find(
          (s) => s.hp > 0 && STRUCTURE_STATS[s.type]?.solid && !(STRUCTURE_STATS[s.type]?.isDoor && s.isOpen)
        );
        if (solidHit && solidHit.ownerId !== prj.ownerId) {
          if (prj.splashRadius) {
            this.triggerExplosion(prj.layer, prj.x, prj.y, prj.splashRadius, prj.damage, prj.raidDamage, owner, prj.woodRaidOnly);
          } else if (prj.raidDamage > 0) {
            this.damageStructure(solidHit, prj.raidDamage, owner, true, prj.woodRaidOnly);
            this.emitFX({ layer: prj.layer, kind: 'explosion', x: prj.x, y: prj.y, radius: 34, color: '#fb923c' });
          } else {
            this.emitFX({ layer: prj.layer, kind: 'mine_hit', x: prj.x, y: prj.y, color: '#94a3b8' });
          }
          this.projectiles.delete(prj.id);
        }
      }
    }
  }

  private updatePlantedCharges() {
    for (const chg of Array.from(this.charges.values())) {
      if (this.simTime < chg.explodeAt) continue;
      this.charges.delete(chg.id);
      const owner = this.players.get(chg.ownerId) ?? null;
      this.triggerExplosion(
        chg.layer,
        chg.x,
        chg.y,
        chg.radius,
        chg.pvpDamage,
        chg.raidDamage,
        owner,
        chg.woodOnly
      );
    }
  }

  private triggerExplosion(
    layer: WorldLayer,
    x: number,
    y: number,
    radius: number,
    pvpDamage: number,
    raidDamage: number,
    owner: PlayerEntity | null,
    woodOnly = false
  ) {
    this.emitFX({
      layer,
      kind: radius > 90 ? 'explosion' : 'firework_burst',
      x,
      y,
      radius,
      color: woodOnly ? '#f97316' : '#ef4444',
    });

    // Damage structures in blast radius!
    if (raidDamage > 0) {
      for (const s of Array.from(this.structures.values())) {
        if (s.layer !== layer || s.hp <= 0 || s.indestructible) continue;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= radius) {
          const falloff = d < radius * 0.55 ? 1.0 : 0.65;
          this.damageStructure(s, Math.round(raidDamage * falloff), owner, true, woodOnly);
        }
      }
    }

    // Damage players in blast radius
    for (const p of this.players.values()) {
      if (p.layer !== layer) continue;
      if (owner && p.clanId && owner.clanId === p.clanId && p.id !== owner.id) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= radius) {
        const scale = p.id === owner?.id ? 0.35 : 1 - (d / radius) * 0.45;
        const incomingAngle = Math.atan2(y - p.y, x - p.x);
        this.resolvePlayerHit(owner, p, Math.round(pvpDamage * scale), false, 0, incomingAngle);
      }
    }

    // Damage mobs
    for (const m of this.mobs.values()) {
      if (m.layer !== layer || m.hp <= 0) continue;
      const d = Math.hypot(m.x - x, m.y - y);
      if (d <= radius) {
        this.damageMob(m, pvpDamage, owner);
      }
    }
  }

  // ================= MOBS & BOSSES =================
  private updateMobs(dt: number) {
    const isNight = this.getNormalizedDayTime() > 0.62 && this.getNormalizedDayTime() < 0.92;

    for (const m of this.mobs.values()) {
      if (m.hp <= 0) {
        // Respawn mob after 50s at home position
        m.attackCooldown -= dt;
        if (m.attackCooldown <= -45) {
          m.hp = m.maxHp;
          m.x = m.homeX;
          m.y = m.homeY;
          m.attackCooldown = 0;
        }
        continue;
      }

      if (m.attackCooldown > 0) m.attackCooldown -= dt;

      const aggroRange = m.isBoss ? 360 : isNight ? 280 : 220;
      let target: PlayerEntity | null = null;
      let bestDist = aggroRange;

      for (const p of this.players.values()) {
        if (p.layer !== m.layer || p.isBot || p.altitude > 0.35) continue;
        const d = Math.hypot(p.x - m.x, p.y - m.y);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }

      if (!target || Math.hypot(m.x - m.homeX, m.y - m.homeY) > 540) {
        // Return home
        const hx = m.homeX - m.x;
        const hy = m.homeY - m.y;
        const hd = Math.hypot(hx, hy);
        if (hd > 18) {
          m.angle = Math.atan2(hy, hx);
          this.moveCircleWithCollisions(m, (hx / hd) * 95 * dt, (hy / hd) * 95 * dt, m.radius);
        }
        continue;
      }

      const dx = target.x - m.x;
      const dy = target.y - m.y;
      const dist = Math.hypot(dx, dy) || 1;
      m.angle = Math.atan2(dy, dx);

      if (m.kind === 'skeleton_archer') {
        if (dist > 165) {
          this.moveCircleWithCollisions(m, (dx / dist) * 125 * dt, (dy / dist) * 125 * dt, m.radius);
        }
        if (dist < 300 && m.attackCooldown <= 0) {
          m.attackCooldown = 1.65;
          const id = nextUid('mprj');
          this.projectiles.set(id, {
            id,
            ownerId: m.id,
            ownerName: m.name,
            layer: m.layer,
            kind: 'arrow',
            x: m.x + Math.cos(m.angle) * 18,
            y: m.y + Math.sin(m.angle) * 18,
            vx: Math.cos(m.angle) * 480,
            vy: Math.sin(m.angle) * 480,
            angle: m.angle,
            damage: 16,
            raidDamage: 0,
            ttl: 0.85,
          });
        }
        continue;
      }

      const speed = m.isBoss ? 148 : m.kind === 'boar' ? 130 : 158;
      if (dist > m.radius + PLAYER_RADIUS + 4) {
        this.moveCircleWithCollisions(m, (dx / dist) * speed * dt, (dy / dist) * speed * dt, m.radius);
      }

      if (dist <= m.radius + PLAYER_RADIUS + 18 && m.attackCooldown <= 0) {
        m.attackCooldown = m.isBoss ? 1.15 : 0.95;
        const mobDmg =
          m.kind === 'deep_warden'
            ? 36
            : m.kind === 'bandit_captain'
            ? 24
            : m.kind === 'frost_wolf'
            ? 20
            : 14;
        const incomingAngle = Math.atan2(m.y - target.y, m.x - target.x);
        this.resolvePlayerHit(null, target, mobDmg, m.kind === 'deep_warden', 0, incomingAngle);
      }
    }
  }

  private damageMob(m: MobEntity, dmg: number, attacker: PlayerEntity | null) {
    m.hp -= dmg;
    this.emitFX({
      layer: m.layer,
      kind: 'hit',
      x: m.x,
      y: m.y - 14,
      color: '#fb923c',
      text: `-${dmg}`,
    });

    if (m.hp <= 0) {
      m.hp = 0;
      m.attackCooldown = 0;
      if (m.kind === 'boar' || m.kind === 'wolf') {
        this.spawnLoot(m.layer, m.x, m.y, 'raw_meat', 2);
        this.spawnLoot(m.layer, m.x, m.y, 'leather', 2);
      } else if (m.kind === 'frost_wolf') {
        this.spawnLoot(m.layer, m.x, m.y, 'leather', 3);
        this.spawnLoot(m.layer, m.x, m.y, 'wing_membrane', 1);
      } else if (m.kind === 'cave_spider') {
        this.spawnLoot(m.layer, m.x, m.y, 'wing_membrane', 1);
        this.spawnLoot(m.layer, m.x, m.y, 'coal', 4);
      } else if (m.kind === 'skeleton_archer') {
        this.spawnLoot(m.layer, m.x, m.y, 'arrow', 10);
        this.spawnLoot(m.layer, m.x, m.y, 'gold_ore', 2);
      } else if (m.kind === 'bandit_raider') {
        this.spawnLoot(m.layer, m.x, m.y, 'gunpowder', 4);
        this.spawnLoot(m.layer, m.x, m.y, 'iron_ingot', 2);
      } else if (m.kind === 'bandit_captain') {
        this.spawnLoot(m.layer, m.x, m.y, 'satchel_charge', 1);
        this.spawnLoot(m.layer, m.x, m.y, 'golden_apple', 1);
      } else if (m.kind === 'deep_warden') {
        this.spawnLoot(m.layer, m.x, m.y, 'totem_undying', 1);
        this.spawnLoot(m.layer, m.x, m.y, 'crystal_core', 3);
        this.spawnLoot(m.layer, m.x, m.y, 'diamond', 6);
        if (attacker) {
          this.pushChat('kill', 'system', 'Босс', `🏆 ${attacker.name} сокрушил Хранителя Глубин в Шахтах!`);
        }
      }
    }
  }

  // ================= LOOT & INVENTORY MANAGEMENT =================
  public spawnLoot(layer: WorldLayer, x: number, y: number, itemId: string, count: number) {
    if (!ITEMS[itemId] || count <= 0) return;
    const ang = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * 65;
    const id = nextUid('loot');
    this.loots.set(id, {
      id,
      layer,
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      itemId,
      count,
      expiresAt: this.simTime + 150,
    });
  }

  private updateLoots(dt: number) {
    for (const l of Array.from(this.loots.values())) {
      if (this.simTime >= l.expiresAt) {
        this.loots.delete(l.id);
        continue;
      }
      l.x = clamp(l.x + l.vx * dt, 32, WORLD_SIZE - 32);
      l.y = clamp(l.y + l.vy * dt, 32, WORLD_SIZE - 32);
      l.vx *= 0.88;
      l.vy *= 0.88;

      for (const p of this.players.values()) {
        if (p.isBot || p.layer !== l.layer || p.altitude > 0.35) continue;
        const d = Math.hypot(p.x - l.x, p.y - l.y);
        if (d < 44) {
          const rem = this.giveItem(p, l.itemId, l.count);
          if (rem === 0) {
            this.loots.delete(l.id);
            break;
          } else {
            l.count = rem;
          }
        }
      }
    }
  }

  public hasItem(p: PlayerEntity, itemId: string, needed: number): boolean {
    let total = 0;
    if (p.equipment.offhand?.itemId === itemId) total += p.equipment.offhand.count;
    for (const s of p.inventory) {
      if (s?.itemId === itemId) total += s.count;
    }
    return total >= needed;
  }

  public consumeItemFromPlayer(p: PlayerEntity, itemId: string, count: number): boolean {
    if (!this.hasItem(p, itemId, count)) return false;
    let rem = count;
    if (p.equipment.offhand?.itemId === itemId) {
      const take = Math.min(rem, p.equipment.offhand.count);
      p.equipment.offhand.count -= take;
      rem -= take;
      if (p.equipment.offhand.count <= 0) p.equipment.offhand = null;
    }
    for (let i = 0; i < p.inventory.length && rem > 0; i++) {
      const s = p.inventory[i];
      if (s?.itemId === itemId) {
        const take = Math.min(rem, s.count);
        s.count -= take;
        rem -= take;
        if (s.count <= 0) p.inventory[i] = null;
      }
    }
    return true;
  }

  public consumeSlot(p: PlayerEntity, slotIdx: number, count: number) {
    const s = p.inventory[slotIdx];
    if (!s) return;
    s.count -= count;
    if (s.count <= 0) p.inventory[slotIdx] = null;
  }

  public giveItem(p: PlayerEntity, itemId: string, count: number): number {
    const def = ITEMS[itemId];
    if (!def) return 0;
    let rem = count;

    // Stack into existing slots
    for (let i = 0; i < p.inventory.length && rem > 0; i++) {
      const s = p.inventory[i];
      if (s && s.itemId === itemId && s.count < def.maxStack) {
        const add = Math.min(rem, def.maxStack - s.count);
        s.count += add;
        rem -= add;
      }
    }

    // Fill empty slots
    for (let i = 0; i < p.inventory.length && rem > 0; i++) {
      if (!p.inventory[i]) {
        const add = Math.min(rem, def.maxStack);
        p.inventory[i] = { itemId, count: add };
        rem -= add;
      }
    }

    if (itemId === 'totem_undying' || itemId === 'iron_shield' || itemId === 'bastion_shield') {
      this.markQuest(p, 'totem_ready');
    }
    return rem;
  }

  public giveItemOrDrop(p: PlayerEntity, itemId: string, count: number) {
    const rem = this.giveItem(p, itemId, count);
    if (rem > 0) {
      this.spawnLoot(p.layer, p.x, p.y, itemId, rem);
    }
  }

  // ================= CRAFTING, EQUIPMENT, SWAPPING & CHEST TRANSFER =================
  public getNearbyStations(p: PlayerEntity): string[] {
    const found = new Set<string>();
    for (const s of this.structures.values()) {
      if (s.layer !== p.layer || s.hp <= 0) continue;
      if (
        s.type === 'campfire' ||
        s.type === 'furnace' ||
        s.type === 'workbench_1' ||
        s.type === 'workbench_2'
      ) {
        if (Math.hypot(s.x - p.x, s.y - p.y) <= 155) {
          found.add(s.type);
          if (s.type === 'furnace') found.add('campfire');
          if (s.type === 'workbench_2') found.add('workbench_1');
        }
      }
    }
    return Array.from(found);
  }

  public craftRecipe(playerId: string, recipeId: string, multiplier = 1): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;

    const stations = this.getNearbyStations(p);
    if (recipe.station !== 'none' && !stations.includes(recipe.station)) {
      return false;
    }

    const mult = clamp(Math.floor(multiplier), 1, 10);
    for (let n = 0; n < mult; n++) {
      const canAfford = recipe.ingredients.every((ing) => this.hasItem(p, ing.itemId, ing.count));
      if (!canAfford) break;
      for (const ing of recipe.ingredients) {
        this.consumeItemFromPlayer(p, ing.itemId, ing.count);
      }
      this.giveItemOrDrop(p, recipe.resultItemId, recipe.resultCount);
      this.markQuest(p, 'craft_item');
    }
    return true;
  }

  public swapInventorySlots(playerId: string, fromIdx: number, toIdx: number) {
    const p = this.players.get(playerId);
    if (!p) return;
    if (fromIdx < 0 || fromIdx >= MAX_INVENTORY_SLOTS || toIdx < 0 || toIdx >= MAX_INVENTORY_SLOTS) return;
    const a = p.inventory[fromIdx];
    const b = p.inventory[toIdx];
    if (a && b && a.itemId === b.itemId) {
      const max = ITEMS[a.itemId]?.maxStack ?? 1;
      const move = Math.min(a.count, max - b.count);
      if (move > 0) {
        b.count += move;
        a.count -= move;
        if (a.count <= 0) p.inventory[fromIdx] = null;
        return;
      }
    }
    p.inventory[fromIdx] = b;
    p.inventory[toIdx] = a;
  }

  public swapActiveWithOffhand(playerId: string) {
    const p = this.players.get(playerId);
    if (!p) return;
    const cur = p.inventory[p.activeSlot];
    const off = p.equipment.offhand;
    p.equipment.offhand = cur;
    p.inventory[p.activeSlot] = off;
    if (p.equipment.offhand?.itemId === 'totem_undying' || ITEMS[p.equipment.offhand?.itemId ?? '']?.category === 'shield') {
      this.markQuest(p, 'totem_ready');
    }
  }

  public equipFromInventory(playerId: string, slotIdx: number) {
    const p = this.players.get(playerId);
    if (!p || slotIdx < 0 || slotIdx >= MAX_INVENTORY_SLOTS) return;
    const slot = p.inventory[slotIdx];
    if (!slot) return;
    const def = ITEMS[slot.itemId];
    if (!def) return;

    if (def.category === 'helmet') {
      const prev = p.equipment.helmet;
      p.equipment.helmet = slot;
      p.inventory[slotIdx] = prev;
    } else if (def.category === 'armor') {
      const prev = p.equipment.armor;
      p.equipment.armor = slot;
      p.inventory[slotIdx] = prev;
    } else if (def.category === 'elytra') {
      const prev = p.equipment.elytra;
      p.equipment.elytra = slot;
      p.inventory[slotIdx] = prev;
    } else if (def.category === 'shield' || def.category === 'totem' || def.id === 'firework_rocket' || def.id === 'fire_arrow') {
      const prev = p.equipment.offhand;
      p.equipment.offhand = slot;
      p.inventory[slotIdx] = prev;
      this.markQuest(p, 'totem_ready');
    }
  }

  public unequipSlot(playerId: string, equipKey: keyof PlayerEntity['equipment']) {
    const p = this.players.get(playerId);
    if (!p) return;
    const eq = p.equipment[equipKey];
    if (!eq) return;
    const rem = this.giveItem(p, eq.itemId, eq.count);
    if (rem === 0) {
      p.equipment[equipKey] = null;
      if (equipKey === 'elytra') p.altitude = 0;
    } else {
      eq.count = rem;
    }
  }

  public dropInventorySlot(playerId: string, slotIdx: number) {
    const p = this.players.get(playerId);
    if (!p || slotIdx < 0 || slotIdx >= MAX_INVENTORY_SLOTS) return;
    const s = p.inventory[slotIdx];
    if (!s) return;
    p.inventory[slotIdx] = null;
    this.spawnLoot(
      p.layer,
      p.x + Math.cos(p.angle) * 32,
      p.y + Math.sin(p.angle) * 32,
      s.itemId,
      s.count
    );
  }

  public transferChestSlot(playerId: string, fromChest: boolean, slotIdx: number) {
    const p = this.players.get(playerId);
    if (!p) return;
    const chestId = this.openChestByPlayer.get(playerId);
    if (!chestId) return;
    const chest = this.structures.get(chestId);
    if (!chest || !chest.chestSlots) return;

    if (fromChest) {
      const item = chest.chestSlots[slotIdx];
      if (!item) return;
      const rem = this.giveItem(p, item.itemId, item.count);
      if (rem === 0) chest.chestSlots[slotIdx] = null;
      else item.count = rem;
    } else {
      const item = p.inventory[slotIdx];
      if (!item) return;
      const def = ITEMS[item.itemId];
      if (!def) return;
      let rem = item.count;

      for (let i = 0; i < chest.chestSlots.length && rem > 0; i++) {
        const cs = chest.chestSlots[i];
        if (cs && cs.itemId === item.itemId && cs.count < def.maxStack) {
          const add = Math.min(rem, def.maxStack - cs.count);
          cs.count += add;
          rem -= add;
        }
      }
      for (let i = 0; i < chest.chestSlots.length && rem > 0; i++) {
        if (!chest.chestSlots[i]) {
          const add = Math.min(rem, def.maxStack);
          chest.chestSlots[i] = { itemId: item.itemId, count: add };
          rem -= add;
        }
      }

      if (rem === 0) p.inventory[slotIdx] = null;
      else item.count = rem;
    }
    this.callbacks.onStructureChanged?.(chest, false);
  }

  // ================= CLAN SYSTEM (FOR TEAM BASES & RAIDS!) =================
  public createClan(playerId: string, name: string, tag: string): ClanInfo | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    const cleanTag = tag.trim().toUpperCase().replace(/[^A-ZА-Я0-9]/g, '').slice(0, 4);
    const cleanName = name.trim().slice(0, 22);
    if (!cleanTag || !cleanName) return null;

    this.leaveClan(playerId);

    const id = nextUid('clan');
    const inviteCode = Math.random().toString(36).substring(2, 7).toUpperCase();
    const clan: ClanInfo = {
      id,
      name: cleanName,
      tag: cleanTag,
      leaderId: p.id,
      memberIds: [p.id],
      memberNames: [p.name],
      inviteCode,
    };
    this.clans.set(id, clan);
    p.clanId = id;
    p.clanTag = cleanTag;

    // Sync player's owned structures to clan!
    for (const s of this.structures.values()) {
      if (s.ownerId === p.id) {
        s.clanId = id;
        this.callbacks.onStructureChanged?.(s, false);
      }
    }

    this.callbacks.onClanChanged?.(clan);
    return clan;
  }

  public joinClanByCode(playerId: string, code: string): ClanInfo | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    const norm = code.trim().toUpperCase();
    let found: ClanInfo | null = null;
    for (const c of this.clans.values()) {
      if (c.inviteCode === norm) {
        found = c;
        break;
      }
    }
    if (!found) return null;

    this.leaveClan(playerId);
    if (!found.memberIds.includes(p.id)) {
      found.memberIds.push(p.id);
      found.memberNames.push(p.name);
    }
    p.clanId = found.id;
    p.clanTag = found.tag;

    for (const s of this.structures.values()) {
      if (s.ownerId === p.id) {
        s.clanId = found.id;
        this.callbacks.onStructureChanged?.(s, false);
      }
    }

    this.callbacks.onClanChanged?.(found);
    return found;
  }

  public leaveClan(playerId: string) {
    const p = this.players.get(playerId);
    if (!p || !p.clanId) return;
    const clan = this.clans.get(p.clanId);
    if (clan) {
      const idx = clan.memberIds.indexOf(p.id);
      if (idx >= 0) {
        clan.memberIds.splice(idx, 1);
        clan.memberNames.splice(idx, 1);
      }
      if (clan.memberIds.length === 0) {
        this.clans.delete(clan.id);
      } else {
        if (clan.leaderId === p.id) clan.leaderId = clan.memberIds[0];
        this.callbacks.onClanChanged?.(clan);
      }
    }
    p.clanId = null;
    p.clanTag = null;
    for (const s of this.structures.values()) {
      if (s.ownerId === p.id) {
        s.clanId = null;
        this.callbacks.onStructureChanged?.(s, false);
      }
    }
  }

  // ================= WORLD SNAPSHOT GENERATION =================
  public getNormalizedDayTime(): number {
    return (this.simTime % DAY_DURATION_SEC) / DAY_DURATION_SEC;
  }

  public buildSnapshotFor(playerId: string): WorldSnapshot | null {
    const self = this.players.get(playerId);
    if (!self) return null;

    const playersList: PublicPlayerSnapshot[] = [];
    let humanCount = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) humanCount++;
      if (p.layer !== self.layer) continue;
      if (p.id !== self.id && Math.hypot(p.x - self.x, p.y - self.y) > VIEW_DISTANCE) continue;
      playersList.push({
        id: p.id,
        name: p.name,
        skin: p.skin,
        clanTag: p.clanTag,
        layer: p.layer,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        angle: Math.round(p.angle * 100) / 100,
        hp: Math.ceil(p.hp),
        maxHp: p.maxHp,
        absorption: Math.ceil(p.absorption),
        altitude: Math.round(p.altitude * 100) / 100,
        elytraBoost: this.simTime < p.elytraBoostUntil,
        shieldRaising: p.shieldRaising,
        shieldDisabled: this.simTime < p.shieldDisabledUntil,
        attacking: this.simTime < p.attackAnimUntil,
        heldItemId: p.inventory[p.activeSlot]?.itemId ?? null,
        offhandItemId: p.equipment.offhand?.itemId ?? null,
        helmetId: p.equipment.helmet?.itemId ?? null,
        armorId: p.equipment.armor?.itemId ?? null,
        hasElytra: Boolean(p.equipment.elytra),
        kills: p.kills,
      });
    }

    const structs: StructureEntity[] = [];
    for (const s of this.structures.values()) {
      if (s.layer !== self.layer || s.hp <= 0) continue;
      if (Math.hypot(s.x - self.x, s.y - self.y) <= VIEW_DISTANCE) {
        // Don't leak private chest contents in general structure snapshot
        structs.push(s.chestSlots ? { ...s, chestSlots: undefined } : s);
      }
    }

    const resList: ResourceNode[] = [];
    for (const r of this.resources.values()) {
      if (r.layer !== self.layer || r.hp <= 0) continue;
      if (Math.hypot(r.x - self.x, r.y - self.y) <= VIEW_DISTANCE) {
        resList.push(r);
      }
    }

    const mobList: MobEntity[] = [];
    for (const m of this.mobs.values()) {
      if (m.layer !== self.layer || m.hp <= 0) continue;
      if (Math.hypot(m.x - self.x, m.y - self.y) <= VIEW_DISTANCE) {
        mobList.push(m);
      }
    }

    const projList: ProjectileEntity[] = [];
    for (const prj of this.projectiles.values()) {
      if (prj.layer !== self.layer) continue;
      if (Math.hypot(prj.x - self.x, prj.y - self.y) <= VIEW_DISTANCE) {
        projList.push(prj);
      }
    }

    const chgList: PlantedCharge[] = [];
    for (const c of this.charges.values()) {
      if (c.layer === self.layer && Math.hypot(c.x - self.x, c.y - self.y) <= VIEW_DISTANCE) {
        chgList.push(c);
      }
    }

    const lootList: DroppedLoot[] = [];
    for (const l of this.loots.values()) {
      if (l.layer === self.layer && Math.hypot(l.x - self.x, l.y - self.y) <= VIEW_DISTANCE) {
        lootList.push(l);
      }
    }

    const fxList = this.recentFX.filter(
      (f) => f.layer === self.layer && Math.hypot(f.x - self.x, f.y - self.y) <= VIEW_DISTANCE
    );

    let openChest: WorldSnapshot['openChest'] = null;
    const openId = this.openChestByPlayer.get(self.id);
    if (openId) {
      const cs = this.structures.get(openId);
      if (cs && cs.chestSlots) {
        openChest = {
          id: cs.id,
          title: cs.ownerName || 'Сундук',
          slots: cs.chestSlots,
        };
      }
    }

    // Dynamic claim markers on map
    const landmarks: LandmarkMarker[] = [...this.staticLandmarks];
    for (const s of this.structures.values()) {
      if (s.type === 'claim_totem' && s.layer === LAYER_OVERWORLD && s.hp > 0 && !s.ownerId.startsWith('npc_')) {
        landmarks.push({
          id: s.id,
          kind: 'claim',
          name: `База: ${s.ownerName}`,
          x: s.x,
          y: s.y,
          ownerId: s.ownerId,
          clanId: s.clanId,
        });
      }
    }

    return {
      tick: this.tickCount,
      worldTime: this.getNormalizedDayTime(),
      onlineCount: Math.max(1, humanCount),
      self,
      players: playersList,
      structures: structs,
      resources: resList,
      mobs: mobList,
      projectiles: projList,
      charges: chgList,
      loots: lootList,
      fx: fxList,
      openChest,
      nearbyStations: this.getNearbyStations(self),
      clan: self.clanId ? this.clans.get(self.clanId) ?? null : null,
      landmarks,
    };
  }
}
