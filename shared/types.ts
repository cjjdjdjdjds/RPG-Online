export type InputMode = 'keyboard' | 'gamepad' | 'touch';
export type InputModePreference = 'auto' | InputMode;

export type WorldLayer = 0 | 1; // 0 = Overworld, 1 = Mines

export type BiomeType = 'meadow' | 'forest' | 'quarry' | 'snow' | 'ashlands' | 'cavern';

export type ItemCategory =
  | 'weapon'
  | 'tool'
  | 'shield'
  | 'totem'
  | 'elytra'
  | 'armor'
  | 'helmet'
  | 'ammo'
  | 'explosive'
  | 'building'
  | 'consumable'
  | 'resource';

export type WeaponStyle =
  | 'sword'
  | 'katana'
  | 'spear'
  | 'hammer'
  | 'bow'
  | 'crossbow'
  | 'staff'
  | 'rocket'
  | 'pearl'
  | 'throwable';

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  category: ItemCategory;
  maxStack: number;
  color: string;
  accentColor?: string;
  icon: string;
  tier?: number;
  // Combat stats
  damage?: number;
  range?: number;
  cooldown?: number; // seconds
  weaponStyle?: WeaponStyle;
  shieldBreak?: boolean; // Breaks enemy shield like Minecraft axe/hammer
  bleedDamage?: number;
  projectileSpeed?: number;
  ammoType?: string;
  raidDamage?: number; // Damage dealt to claimed bases
  woodRaidOnly?: boolean;
  // Defense / Utility
  defense?: number; // Fraction e.g. 0.15 = 15% dmg reduction
  shieldBlockRatio?: number; // e.g. 0.85 or 1.0
  shieldArc?: number; // radians
  healAmount?: number;
  hungerAmount?: number;
  absorptionAmount?: number;
  // Mining power
  woodPower?: number;
  stonePower?: number;
  mineTier?: number; // Minimum tier required for hard ores (1=wood, 2=stone, 3=iron, 4=diamond, 5=obsidian)
  // Building placement
  structureType?: StructureType;
}

export interface InventorySlot {
  itemId: string;
  count: number;
}

export type StructureType =
  | 'wood_floor'
  | 'stone_floor'
  | 'wood_wall'
  | 'stone_wall'
  | 'iron_wall'
  | 'obsidian_wall'
  | 'wood_door'
  | 'iron_door'
  | 'wood_roof'
  | 'stone_roof'
  | 'workbench_1'
  | 'furnace'
  | 'workbench_2'
  | 'chest'
  | 'claim_totem'
  | 'bed'
  | 'spike_trap'
  | 'auto_turret'
  | 'campfire'
  | 'torch_post'
  | 'launch_pad'
  // World-generated permanent landmarks
  | 'mine_entrance'
  | 'mine_exit'
  | 'ancient_shrine'
  | 'sky_tower'
  | 'loot_vault';

export interface StructureEntity {
  id: string;
  type: StructureType;
  layer: WorldLayer;
  gx: number; // Grid X
  gy: number; // Grid Y
  x: number;  // World center X
  y: number;  // World center Y
  hp: number;
  maxHp: number;
  ownerId: string; // 'world' | 'bandit_faction' | playerId
  ownerName: string;
  clanId?: string | null;
  isOpen?: boolean; // For doors
  raidBlockUntil?: number; // Timestamp in seconds
  chestSlots?: (InventorySlot | null)[];
  lastShotAt?: number; // For auto_turret
  indestructible?: boolean; // World portals / mine entrances
}

export type ResourceKind =
  | 'oak_tree'
  | 'pine_tree'
  | 'berry_bush'
  | 'stone_node'
  | 'coal_vein'
  | 'iron_vein'
  | 'sulfur_vein'
  | 'gold_vein'
  | 'diamond_vein'
  | 'obsidian_vein'
  | 'crystal_cluster';

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  layer: WorldLayer;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  reqTier: number;
  respawnAt?: number;
}

export type MobKind =
  | 'boar'
  | 'wolf'
  | 'frost_wolf'
  | 'cave_spider'
  | 'skeleton_archer'
  | 'bandit_raider'
  | 'bandit_captain'
  | 'deep_warden';

export interface MobEntity {
  id: string;
  kind: MobKind;
  name: string;
  layer: WorldLayer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  radius: number;
  homeX: number;
  homeY: number;
  targetId?: string | null;
  attackCooldown: number;
  isBoss?: boolean;
  shieldUp?: boolean;
}

export interface ProjectileEntity {
  id: string;
  ownerId: string;
  ownerName: string;
  clanId?: string | null;
  layer: WorldLayer;
  kind: 'arrow' | 'fire_arrow' | 'bolt' | 'firework_rocket' | 'raid_rocket' | 'magic_orb' | 'pearl' | 'turret_laser';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  damage: number;
  raidDamage: number;
  woodRaidOnly?: boolean;
  ttl: number;
  splashRadius?: number;
}

export interface PlantedCharge {
  id: string;
  ownerId: string;
  ownerName: string;
  clanId?: string | null;
  kind: 'satchel' | 'c4' | 'fire_bomb';
  layer: WorldLayer;
  x: number;
  y: number;
  explodeAt: number;
  fuseDuration: number;
  raidDamage: number;
  pvpDamage: number;
  radius: number;
  woodOnly?: boolean;
}

export interface DroppedLoot {
  id: string;
  layer: WorldLayer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  itemId: string;
  count: number;
  expiresAt: number;
}

export interface WorldEventFX {
  id: string;
  layer: WorldLayer;
  kind:
    | 'slash'
    | 'crit_slash'
    | 'hit'
    | 'shield_block'
    | 'shield_parry'
    | 'shield_break'
    | 'totem_pop'
    | 'explosion'
    | 'firework_burst'
    | 'mine_hit'
    | 'heal'
    | 'blink'
    | 'text';
  x: number;
  y: number;
  angle?: number;
  radius?: number;
  color?: string;
  text?: string;
  playerId?: string;
  createdAt: number;
}

export interface PlayerEquipment {
  helmet: InventorySlot | null;
  armor: InventorySlot | null;
  elytra: InventorySlot | null;
  offhand: InventorySlot | null; // Shield, Totem of Undying, Firework, Torch, Food
}

export interface PlayerEntity {
  id: string;
  name: string;
  skin: string;
  clanId: string | null;
  clanTag: string | null;
  layer: WorldLayer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  absorption: number; // Golden shield hearts (from Totem / Golden Apple)
  stamina: number;
  maxStamina: number;
  hunger: number;
  maxHunger: number;
  // Elytra & combat states
  altitude: number; // 0 = on ground, 0.01..1.0 = flying with Elytra!
  elytraBoostUntil: number;
  shieldRaising: boolean;
  shieldRaisedAt: number;
  shieldDisabledUntil: number;
  attackAnimUntil: number;
  comboStep: number;
  bleedUntil: number;
  burnUntil: number;
  regenUntil: number;
  fireResistUntil: number;
  activeSlot: number; // 0..8
  inventory: (InventorySlot | null)[]; // length 27
  equipment: PlayerEquipment;
  kills: number;
  deaths: number;
  raidsCompleted: number;
  bedX?: number | null;
  bedY?: number | null;
  isBot?: boolean;
  questsDone: string[];
}

export interface PublicPlayerSnapshot {
  id: string;
  name: string;
  skin: string;
  clanTag: string | null;
  layer: WorldLayer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  absorption: number;
  altitude: number;
  elytraBoost: boolean;
  shieldRaising: boolean;
  shieldDisabled: boolean;
  attacking: boolean;
  heldItemId: string | null;
  offhandItemId: string | null;
  helmetId: string | null;
  armorId: string | null;
  hasElytra: boolean;
  kills: number;
}

export interface ClanInfo {
  id: string;
  name: string;
  tag: string;
  leaderId: string;
  memberIds: string[];
  memberNames: string[];
  inviteCode: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  clanTag?: string | null;
  channel: 'global' | 'clan' | 'system' | 'raid' | 'kill';
  text: string;
  timestamp: number;
}

export interface PlayerInputPacket {
  moveX: number; // -1..1
  moveY: number; // -1..1
  angle: number;
  aimDist?: number;
  attack: boolean;
  secondary: boolean; // Shield hold / Offhand use
  sprint: boolean;
  activeSlot: number;
}

export interface LandmarkMarker {
  id: string;
  kind: 'mine' | 'shrine' | 'sky_tower' | 'bandit_base' | 'claim';
  name: string;
  x: number;
  y: number;
  ownerId?: string;
  clanId?: string | null;
}

export interface WorldSnapshot {
  tick: number;
  worldTime: number; // 0..1 (0.0=dawn, 0.25=noon, 0.5=dusk, 0.75=midnight)
  onlineCount: number;
  self: PlayerEntity;
  players: PublicPlayerSnapshot[];
  structures: StructureEntity[];
  resources: ResourceNode[];
  mobs: MobEntity[];
  projectiles: ProjectileEntity[];
  charges: PlantedCharge[];
  loots: DroppedLoot[];
  fx: WorldEventFX[];
  openChest?: { id: string; title: string; slots: (InventorySlot | null)[] } | null;
  nearbyStations: string[];
  clan: ClanInfo | null;
  landmarks: LandmarkMarker[];
}

export interface LeaderboardEntry {
  name: string;
  clanTag: string | null;
  kills: number;
  raidsCompleted: number;
  playSeconds: number;
}
