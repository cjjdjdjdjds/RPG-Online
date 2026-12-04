export const GAME_TITLE = 'CMP';
export const GAME_VERSION = '1.0.0';

export const WORLD_SIZE = 4800; // 100x100 grid tiles of 48px
export const TILE_SIZE = 48;
export const GRID_COUNT = WORLD_SIZE / TILE_SIZE; // 100

export const LAYER_OVERWORLD = 0;
export const LAYER_MINES = 1;

export const SERVER_TICK_RATE = 20; // 20 Hz authoritative simulation
export const SERVER_DT = 1 / SERVER_TICK_RATE;

export const PLAYER_RADIUS = 18;
export const PLAYER_BASE_SPEED = 225;
export const PLAYER_SPRINT_MULT = 1.26;
export const PLAYER_SHIELD_SLOW_MULT = 0.62;
export const PLAYER_ELYTRA_GLIDE_SPEED = 360;
export const PLAYER_ELYTRA_BOOST_SPEED = 560;

export const MAX_INVENTORY_SLOTS = 27; // Slots 0..8 = Hotbar (9 slots), 9..26 = Backpack (18 slots)
export const HOTBAR_SLOTS = 9;

export const CLAIM_RADIUS = 384; // 8 tiles radius around Claim Totem
export const RAID_BLOCK_DURATION = 60; // 60 seconds combat/rebuild lock during active raid

export const DAY_DURATION_SEC = 300; // 5 minutes full day-night cycle

export const VIEW_DISTANCE = 1150; // Spatial interest radius for multiplayer sync

export const SKIN_COLORS = [
  { id: 'amber', name: 'Янтарный Странник', body: '#f59e0b', accent: '#fef3c7' },
  { id: 'emerald', name: 'Изумрудный Рейнджер', body: '#10b981', accent: '#d1fae5' },
  { id: 'crimson', name: 'Алый Рейдер', body: '#ef4444', accent: '#fee2e2' },
  { id: 'cobalt', name: 'Кобальтовый Страж', body: '#3b82f6', accent: '#dbeafe' },
  { id: 'violet', name: 'Аметистовый Фантом', body: '#8b5cf6', accent: '#ede9fe' },
  { id: 'Frost', name: 'Северный Волк', body: '#06b6d4', accent: '#cffafe' },
];
