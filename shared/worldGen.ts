import {
  BiomeType,
  InventorySlot,
  LandmarkMarker,
  MobEntity,
  ResourceKind,
  ResourceNode,
  StructureEntity,
  StructureType,
  WorldLayer,
} from './types';
import {
  LAYER_MINES,
  LAYER_OVERWORLD,
  TILE_SIZE,
  WORLD_SIZE,
} from './constants';
import { STRUCTURE_STATS } from './items';

// Fast deterministic PRNG (Mulberry32)
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2D(x: number, y: number, scale: number, seed: number): number {
  const sx = x / scale;
  const sy = y / scale;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const n00 = hash2D(ix, iy, seed);
  const n10 = hash2D(ix + 1, iy, seed);
  const n01 = hash2D(ix, iy + 1, seed);
  const n11 = hash2D(ix + 1, iy + 1, seed);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

export function getBiomeAt(x: number, y: number, layer: WorldLayer, seed = 1337): BiomeType {
  if (layer === LAYER_MINES) return 'cavern';

  const cx = WORLD_SIZE / 2;
  const cy = WORLD_SIZE / 2;
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);

  const warp = (valueNoise2D(x, y, 420, seed + 11) - 0.5) * 320;
  if (dist + warp < 620) {
    return 'meadow';
  }

  // North snowy region
  if (y + warp < 1200) {
    return 'snow';
  }

  // South-East volcanic ashlands
  if (x + warp > 3350 && y + warp > 3250) {
    return 'ashlands';
  }

  const moisture = valueNoise2D(x, y, 680, seed + 55);
  if (moisture < 0.38) {
    return 'quarry';
  }
  if (moisture > 0.56) {
    return 'forest';
  }
  return 'meadow';
}

export const MINE_SHAFTS = [
  { id: 'mine_center', name: 'Карьерная Шахта', gx: 59, gy: 43 },
  { id: 'mine_nw', name: 'Северная Шахта', gx: 24, gy: 24 },
  { id: 'mine_ne', name: 'Восточная Шахта', gx: 76, gy: 24 },
  { id: 'mine_sw', name: 'Лесная Шахта', gx: 24, gy: 75 },
  { id: 'mine_se', name: 'Вулканическая Шахта', gx: 76, gy: 74 },
];

export const SKY_TOWERS = [
  { id: 'sky_1', name: 'Шпиль Ветров (Юг)', gx: 50, gy: 61 },
  { id: 'sky_2', name: 'Шпиль Ветров (Север)', gx: 50, gy: 37 },
  { id: 'sky_3', name: 'Шпиль Ветров (Запад)', gx: 36, gy: 50 },
  { id: 'sky_4', name: 'Шпиль Ветров (Восток)', gx: 65, gy: 51 },
];

function makeGridStructure(
  id: string,
  type: StructureType,
  layer: WorldLayer,
  gx: number,
  gy: number,
  ownerId: string,
  ownerName: string,
  indestructible = false,
  chestItems?: InventorySlot[]
): StructureEntity {
  const stats = STRUCTURE_STATS[type];
  const chestSlots: (InventorySlot | null)[] | undefined =
    type === 'chest' || type === 'loot_vault'
      ? Array.from({ length: 18 }, (_, i) => (chestItems && chestItems[i] ? { ...chestItems[i] } : null))
      : undefined;

  return {
    id,
    type,
    layer,
    gx,
    gy,
    x: gx * TILE_SIZE + TILE_SIZE / 2,
    y: gy * TILE_SIZE + TILE_SIZE / 2,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    ownerId,
    ownerName,
    clanId: null,
    isOpen: false,
    indestructible,
    chestSlots,
  };
}

export interface GeneratedWorldData {
  structures: StructureEntity[];
  resources: ResourceNode[];
  mobs: MobEntity[];
  landmarks: LandmarkMarker[];
}

export function generateInitialWorld(seed = 202612): GeneratedWorldData {
  const rng = mulberry32(seed);
  const structures: StructureEntity[] = [];
  const resources: ResourceNode[] = [];
  const mobs: MobEntity[] = [];
  const landmarks: LandmarkMarker[] = [];

  const occupiedGrid = new Set<string>();
  const markGrid = (layer: WorldLayer, gx: number, gy: number) => occupiedGrid.add(`${layer}:${gx}:${gy}`);
  const isGridFree = (layer: WorldLayer, gx: number, gy: number) => !occupiedGrid.has(`${layer}:${gx}:${gy}`);

  const pushStruct = (s: StructureEntity) => {
    structures.push(s);
    markGrid(s.layer, s.gx, s.gy);
  };

  // 1. Central Ancient Sanctuary at (50, 50) -> (2424, 2424)
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      pushStruct(
        makeGridStructure(
          `sanctuary_floor_${dx}_${dy}`,
          'stone_floor',
          LAYER_OVERWORLD,
          50 + dx,
          50 + dy,
          'world',
          'Древний Храм',
          true
        )
      );
    }
  }
  pushStruct(
    makeGridStructure('ancient_shrine_main', 'ancient_shrine', LAYER_OVERWORLD, 50, 50, 'world', 'Алтарь Возрождения', true)
  );
  pushStruct(
    makeGridStructure('spawn_wb1', 'workbench_1', LAYER_OVERWORLD, 48, 48, 'world', 'Общий Верстак', true)
  );
  pushStruct(
    makeGridStructure('spawn_furnace', 'furnace', LAYER_OVERWORLD, 52, 48, 'world', 'Общая Плавильня', true)
  );
  pushStruct(
    makeGridStructure('spawn_campfire', 'campfire', LAYER_OVERWORLD, 50, 52, 'world', 'Вечный Огонь', true)
  );
  landmarks.push({
    id: 'shrine_center',
    kind: 'shrine',
    name: 'Древний Алтарь (Центр)',
    x: 50 * TILE_SIZE + 24,
    y: 50 * TILE_SIZE + 24,
  });

  // 2. Mine Entrances (Overworld) <-> Mine Exits (Mines)
  for (const m of MINE_SHAFTS) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        markGrid(LAYER_OVERWORLD, m.gx + dx, m.gy + dy);
        markGrid(LAYER_MINES, m.gx + dx, m.gy + dy);
      }
    }
    pushStruct(
      makeGridStructure(m.id, 'mine_entrance', LAYER_OVERWORLD, m.gx, m.gy, 'world', m.name, true)
    );
    pushStruct(
      makeGridStructure(`${m.id}_torch`, 'torch_post', LAYER_OVERWORLD, m.gx + 1, m.gy, 'world', m.name, true)
    );
    pushStruct(
      makeGridStructure(`${m.id}_exit`, 'mine_exit', LAYER_MINES, m.gx, m.gy, 'world', `Выход: ${m.name}`, true)
    );
    pushStruct(
      makeGridStructure(`${m.id}_mine_torch`, 'torch_post', LAYER_MINES, m.gx + 1, m.gy, 'world', m.name, true)
    );
    landmarks.push({
      id: m.id,
      kind: 'mine',
      name: m.name,
      x: m.gx * TILE_SIZE + 24,
      y: m.gy * TILE_SIZE + 24,
    });
  }

  // 3. Sky Launch Towers (for Elytra flight!)
  for (const st of SKY_TOWERS) {
    pushStruct(
      makeGridStructure(st.id, 'sky_tower', LAYER_OVERWORLD, st.gx, st.gy, 'world', st.name, true)
    );
    landmarks.push({
      id: st.id,
      kind: 'sky_tower',
      name: st.name,
      x: st.gx * TILE_SIZE + 24,
      y: st.gy * TILE_SIZE + 24,
    });
  }

  // 4. Three Raidable NPC Outlaw Fortresses (so players can raid enemy houses right away + learn raiding!)
  buildOutlawFortress(
    pushStruct,
    mobs,
    landmarks,
    'bandit_wood_camp',
    'Лагерь Изгоев [Рейд Ур.1]',
    35,
    62,
    'wood_wall',
    'wood_door',
    'wood_floor',
    'wood_roof',
    false,
    [
      { itemId: 'iron_ingot', count: 16 },
      { itemId: 'gunpowder', count: 14 },
      { itemId: 'elytra', count: 1 },
      { itemId: 'firework_rocket', count: 18 },
      { itemId: 'iron_shield', count: 1 },
      { itemId: 'cooked_meat', count: 8 },
    ]
  );

  buildOutlawFortress(
    pushStruct,
    mobs,
    landmarks,
    'bandit_stone_fort',
    'Форт Мародёров [Рейд Ур.2]',
    71,
    60,
    'stone_wall',
    'iron_door',
    'stone_floor',
    'stone_roof',
    false,
    [
      { itemId: 'totem_undying', count: 1 },
      { itemId: 'diamond', count: 8 },
      { itemId: 'crossbow', count: 1 },
      { itemId: 'warhammer', count: 1 },
      { itemId: 'c4_charge', count: 2 },
      { itemId: 'golden_apple', count: 3 },
    ]
  );

  buildOutlawFortress(
    pushStruct,
    mobs,
    landmarks,
    'bandit_iron_citadel',
    'Цитадель Синдиката [Рейд Ур.3]',
    29,
    35,
    'iron_wall',
    'iron_door',
    'stone_floor',
    'stone_roof',
    true,
    [
      { itemId: 'totem_undying', count: 2 },
      { itemId: 'armored_elytra', count: 1 },
      { itemId: 'obsidian_blade', count: 1 },
      { itemId: 'bastion_shield', count: 1 },
      { itemId: 'golden_apple', count: 5 },
      { itemId: 'obsidian', count: 12 },
      { itemId: 'firework_rocket', count: 32 },
    ]
  );

  // 5. Underground Mines Central Crystal Vault & Deep Warden Boss (Layer 1 at 50, 50)
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -3; dy <= 3; dy++) {
      pushStruct(
        makeGridStructure(
          `mine_vault_floor_${dx}_${dy}`,
          'stone_floor',
          LAYER_MINES,
          50 + dx,
          50 + dy,
          'world',
          'Зал Стража Глубин',
          true
        )
      );
    }
  }
  pushStruct(
    makeGridStructure('mine_boss_vault_1', 'loot_vault', LAYER_MINES, 49, 49, 'world', 'Древний Сундук Шахт', false, [
      { itemId: 'totem_undying', count: 1 },
      { itemId: 'diamond', count: 10 },
      { itemId: 'crystal_core', count: 4 },
      { itemId: 'elytra', count: 1 },
      { itemId: 'golden_apple', count: 3 },
    ])
  );
  pushStruct(
    makeGridStructure('mine_boss_torch_1', 'torch_post', LAYER_MINES, 47, 47, 'world', 'Свет Глубин', true)
  );
  pushStruct(
    makeGridStructure('mine_boss_torch_2', 'torch_post', LAYER_MINES, 53, 53, 'world', 'Свет Глубин', true)
  );

  mobs.push({
    id: 'boss_deep_warden',
    kind: 'deep_warden',
    name: 'Хранитель Глубин [БОСС]',
    layer: LAYER_MINES,
    x: 50 * TILE_SIZE + 24,
    y: 50 * TILE_SIZE + 24,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 950,
    maxHp: 950,
    radius: 30,
    homeX: 50 * TILE_SIZE + 24,
    homeY: 50 * TILE_SIZE + 24,
    attackCooldown: 0,
    isBoss: true,
  });

  // 6. Overworld Natural Resources (Trees, Bushes, Rocks, Surface Ores)
  let resCounter = 0;
  for (let i = 0; i < 420; i++) {
    const x = 140 + rng() * (WORLD_SIZE - 280);
    const y = 140 + rng() * (WORLD_SIZE - 280);
    const gx = Math.floor(x / TILE_SIZE);
    const gy = Math.floor(y / TILE_SIZE);
    if (!isGridFree(LAYER_OVERWORLD, gx, gy)) continue;
    // Keep immediate altar plaza clear
    if (Math.hypot(x - 2424, y - 2424) < 230) continue;

    const biome = getBiomeAt(x, y, LAYER_OVERWORLD, seed);
    let kind: ResourceKind = 'oak_tree';
    const roll = rng();

    if (biome === 'meadow') {
      if (roll < 0.45) kind = 'oak_tree';
      else if (roll < 0.72) kind = 'berry_bush';
      else if (roll < 0.94) kind = 'stone_node';
      else kind = 'coal_vein';
    } else if (biome === 'forest') {
      if (roll < 0.55) kind = 'oak_tree';
      else if (roll < 0.8) kind = 'pine_tree';
      else if (roll < 0.92) kind = 'berry_bush';
      else kind = 'stone_node';
    } else if (biome === 'quarry') {
      if (roll < 0.42) kind = 'stone_node';
      else if (roll < 0.65) kind = 'coal_vein';
      else if (roll < 0.84) kind = 'iron_vein';
      else kind = 'sulfur_vein';
    } else if (biome === 'snow') {
      if (roll < 0.48) kind = 'pine_tree';
      else if (roll < 0.75) kind = 'stone_node';
      else if (roll < 0.92) kind = 'iron_vein';
      else kind = 'gold_vein';
    } else if (biome === 'ashlands') {
      if (roll < 0.36) kind = 'sulfur_vein';
      else if (roll < 0.64) kind = 'coal_vein';
      else if (roll < 0.85) kind = 'obsidian_vein';
      else kind = 'gold_vein';
    }

    resources.push(createResourceNode(`res_ow_${++resCounter}`, kind, LAYER_OVERWORLD, x, y));
  }

  // 7. Underground Mines Rich Ore Veins & Crystal Clusters!
  for (let i = 0; i < 340; i++) {
    const x = 160 + rng() * (WORLD_SIZE - 320);
    const y = 160 + rng() * (WORLD_SIZE - 320);
    const gx = Math.floor(x / TILE_SIZE);
    const gy = Math.floor(y / TILE_SIZE);
    if (!isGridFree(LAYER_MINES, gx, gy)) continue;
    if (Math.hypot(x - 2424, y - 2424) < 220) continue;

    const distCenter = Math.hypot(x - 2424, y - 2424);
    const roll = rng();
    let kind: ResourceKind = 'stone_node';

    if (distCenter < 950) {
      // Deep inner caverns — richest diamonds, crystals & obsidian!
      if (roll < 0.22) kind = 'diamond_vein';
      else if (roll < 0.4) kind = 'gold_vein';
      else if (roll < 0.58) kind = 'obsidian_vein';
      else if (roll < 0.74) kind = 'crystal_cluster';
      else if (roll < 0.88) kind = 'sulfur_vein';
      else kind = 'iron_vein';
    } else {
      if (roll < 0.24) kind = 'stone_node';
      else if (roll < 0.44) kind = 'coal_vein';
      else if (roll < 0.68) kind = 'iron_vein';
      else if (roll < 0.84) kind = 'sulfur_vein';
      else if (roll < 0.94) kind = 'gold_vein';
      else kind = 'diamond_vein';
    }

    resources.push(createResourceNode(`res_mine_${++resCounter}`, kind, LAYER_MINES, x, y));
  }

  // 8. Wildlife & Dungeon Monsters
  let mobCounter = 0;
  for (let i = 0; i < 38; i++) {
    const x = 220 + rng() * (WORLD_SIZE - 440);
    const y = 220 + rng() * (WORLD_SIZE - 440);
    if (Math.hypot(x - 2424, y - 2424) < 520) continue;
    const biome = getBiomeAt(x, y, LAYER_OVERWORLD, seed);
    let kind: MobEntity['kind'] = 'boar';
    if (biome === 'snow') kind = 'frost_wolf';
    else if (biome === 'forest' && rng() > 0.5) kind = 'wolf';
    else if (biome === 'ashlands') kind = 'bandit_raider';

    mobs.push(createMobEntity(`mob_ow_${++mobCounter}`, kind, LAYER_OVERWORLD, x, y));
  }

  for (let i = 0; i < 32; i++) {
    const x = 240 + rng() * (WORLD_SIZE - 480);
    const y = 240 + rng() * (WORLD_SIZE - 480);
    const kind: MobEntity['kind'] = rng() > 0.45 ? 'cave_spider' : 'skeleton_archer';
    mobs.push(createMobEntity(`mob_mine_${++mobCounter}`, kind, LAYER_MINES, x, y));
  }

  return { structures, resources, mobs, landmarks };
}

function buildOutlawFortress(
  pushStruct: (s: StructureEntity) => void,
  mobs: MobEntity[],
  landmarks: LandmarkMarker[],
  baseId: string,
  baseName: string,
  cx: number,
  cy: number,
  wallType: StructureType,
  doorType: StructureType,
  floorType: StructureType,
  roofType: StructureType,
  withTurret: boolean,
  loot: InventorySlot[]
) {
  const ownerId = `npc_${baseId}`;

  // 5x5 Fortress room
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const gx = cx + dx;
      const gy = cy + dy;
      pushStruct(makeGridStructure(`${baseId}_fl_${dx}_${dy}`, floorType, LAYER_OVERWORLD, gx, gy, ownerId, baseName));
      pushStruct(makeGridStructure(`${baseId}_rf_${dx}_${dy}`, roofType, LAYER_OVERWORLD, gx, gy, ownerId, baseName));

      const isEdge = Math.abs(dx) === 2 || Math.abs(dy) === 2;
      if (isEdge) {
        if (dx === 0 && dy === 2) {
          pushStruct(makeGridStructure(`${baseId}_door`, doorType, LAYER_OVERWORLD, gx, gy, ownerId, baseName));
        } else {
          pushStruct(makeGridStructure(`${baseId}_w_${dx}_${dy}`, wallType, LAYER_OVERWORLD, gx, gy, ownerId, baseName));
        }
      }
    }
  }

  // Claim Totem inside! (Protects base from pickaxes — requires explosives to raid!)
  pushStruct(makeGridStructure(`${baseId}_claim`, 'claim_totem', LAYER_OVERWORLD, cx, cy - 1, ownerId, baseName));
  // Loot Chest!
  pushStruct(makeGridStructure(`${baseId}_chest`, 'chest', LAYER_OVERWORLD, cx - 1, cy - 1, ownerId, baseName, false, loot));
  // Torch
  pushStruct(makeGridStructure(`${baseId}_torch`, 'torch_post', LAYER_OVERWORLD, cx + 1, cy + 1, ownerId, baseName));

  if (withTurret) {
    pushStruct(makeGridStructure(`${baseId}_turret`, 'auto_turret', LAYER_OVERWORLD, cx + 1, cy - 1, ownerId, baseName));
  } else {
    pushStruct(makeGridStructure(`${baseId}_trap`, 'spike_trap', LAYER_OVERWORLD, cx, cy + 3, ownerId, baseName));
  }

  // Exterior Guard Mobs
  const wx = cx * TILE_SIZE + 24;
  const wy = (cy + 4) * TILE_SIZE + 24;
  mobs.push(createMobEntity(`${baseId}_guard1`, 'bandit_raider', LAYER_OVERWORLD, wx - 42, wy));
  mobs.push(createMobEntity(`${baseId}_guard2`, 'bandit_captain', LAYER_OVERWORLD, wx + 42, wy));

  landmarks.push({
    id: baseId,
    kind: 'bandit_base',
    name: baseName,
    x: cx * TILE_SIZE + 24,
    y: cy * TILE_SIZE + 24,
    ownerId,
  });
}

export function createResourceNode(
  id: string,
  kind: ResourceKind,
  layer: WorldLayer,
  x: number,
  y: number
): ResourceNode {
  const cfg: Record<ResourceKind, { hp: number; radius: number; reqTier: number }> = {
    oak_tree: { hp: 90, radius: 26, reqTier: 0 },
    pine_tree: { hp: 110, radius: 27, reqTier: 0 },
    berry_bush: { hp: 35, radius: 18, reqTier: 0 },
    stone_node: { hp: 120, radius: 24, reqTier: 1 },
    coal_vein: { hp: 135, radius: 24, reqTier: 1 },
    iron_vein: { hp: 175, radius: 25, reqTier: 2 },
    sulfur_vein: { hp: 160, radius: 24, reqTier: 2 },
    gold_vein: { hp: 220, radius: 25, reqTier: 3 },
    diamond_vein: { hp: 280, radius: 26, reqTier: 3 },
    obsidian_vein: { hp: 380, radius: 28, reqTier: 4 },
    crystal_cluster: { hp: 310, radius: 26, reqTier: 3 },
  };
  const c = cfg[kind];
  return {
    id,
    kind,
    layer,
    x,
    y,
    radius: c.radius,
    hp: c.hp,
    maxHp: c.hp,
    reqTier: c.reqTier,
  };
}

export function createMobEntity(
  id: string,
  kind: MobEntity['kind'],
  layer: WorldLayer,
  x: number,
  y: number
): MobEntity {
  const stats: Record<MobEntity['kind'], { name: string; hp: number; radius: number }> = {
    boar: { name: 'Дикий Кабан', hp: 75, radius: 18 },
    wolf: { name: 'Лесной Волк', hp: 95, radius: 17 },
    frost_wolf: { name: 'Ледяной Волк', hp: 135, radius: 19 },
    cave_spider: { name: 'Пещерный Паук', hp: 110, radius: 17 },
    skeleton_archer: { name: 'Скелет-Стрелок', hp: 105, radius: 17 },
    bandit_raider: { name: 'Мародёр-Изгой', hp: 150, radius: 18 },
    bandit_captain: { name: 'Капитан Рейдеров', hp: 250, radius: 20 },
    deep_warden: { name: 'Хранитель Глубин [БОСС]', hp: 950, radius: 30 },
  };
  const s = stats[kind];
  return {
    id,
    kind,
    name: s.name,
    layer,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: s.hp,
    maxHp: s.hp,
    radius: s.radius,
    homeX: x,
    homeY: y,
    attackCooldown: 0,
    shieldUp: kind === 'bandit_captain',
  };
}
