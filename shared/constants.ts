export const GAME_TITLE = 'CMP';
export const GAME_VERSION = '1.1.0';

export const WORLD_SIZE = 4800; // 100x100 grid tiles of 48px
export const TILE_SIZE = 48;
export const GRID_COUNT = WORLD_SIZE / TILE_SIZE; // 100

export const LAYER_OVERWORLD = 0;
export const LAYER_MINES = 1;

export const SERVER_TICK_RATE = 20; // 20 Hz authoritative simulation
export const SERVER_DT = 1 / SERVER_TICK_RATE;

export const PLAYER_RADIUS = 18;
export const PLAYER_BASE_SPEED = 150;
export const PLAYER_SPRINT_MULT = 1.22;
export const PLAYER_SHIELD_SLOW_MULT = 0.68;
export const PLAYER_ELYTRA_GLIDE_SPEED = 245;
export const PLAYER_ELYTRA_BOOST_SPEED = 375;

export const MAX_INVENTORY_SLOTS = 27; // Slots 0..8 = Hotbar (9 slots), 9..26 = Backpack (18 slots)
export const HOTBAR_SLOTS = 9;

export const CLAIM_RADIUS = 384; // 8 tiles radius around Claim Totem
export const RAID_BLOCK_DURATION = 60; // 60 seconds combat/rebuild lock during active raid

export const DAY_DURATION_SEC = 480; // 8 minutes calm day-night cycle

export const VIEW_DISTANCE = 1150;

export const SKIN_COLORS = [
  { id: 'amber', name: 'Путник', body: '#c2854c', accent: '#e6ccb2' },
  { id: 'emerald', name: 'Следопыт', body: '#4d7c57', accent: '#cfe1d2' },
  { id: 'crimson', name: 'Наёмник', body: '#9e4747', accent: '#e5c6c6' },
  { id: 'cobalt', name: 'Страж', body: '#4b6b8a', accent: '#cbd8e6' },
  { id: 'violet', name: 'Охотник', body: '#6e5a7d', accent: '#dcd3e3' },
  { id: 'Frost', name: 'Северянин', body: '#5c7c85', accent: '#d2e1e6' },
];
