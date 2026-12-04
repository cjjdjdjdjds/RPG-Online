import {
  CLAIM_RADIUS,
  LAYER_MINES,
  LAYER_OVERWORLD,
  PLAYER_RADIUS,
  SKIN_COLORS,
  TILE_SIZE,
  WORLD_SIZE,
} from '../../shared/constants';
import { ITEMS, STRUCTURE_STATS } from '../../shared/items';
import {
  MobEntity,
  PlantedCharge,
  PublicPlayerSnapshot,
  ResourceNode,
  StructureEntity,
  WorldEventFX,
  WorldLayer,
  WorldSnapshot,
} from '../../shared/types';
import { getBiomeAt } from '../../shared/worldGen';
import { soundEngine } from '../audio/soundEngine';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  big?: boolean;
}

interface SlashArcFX {
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  crit: boolean;
  life: number;
  maxLife: number;
}

export class GameRenderer {
  public camX = WORLD_SIZE / 2;
  public camY = WORLD_SIZE / 2;
  public camZoom = 1.0;
  public shakeMag = 0;

  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private slashes: SlashArcFX[] = [];
  private seenFXIds = new Set<string>();
  private interpPlayers = new Map<string, { x: number; y: number; angle: number; altitude: number }>();
  private interpMobs = new Map<string, { x: number; y: number; angle: number }>();

  // Local player Totem of Undying screen overlay timer!
  public totemOverlayTimer = 0;

  private lightCanvas: HTMLCanvasElement | null = null;
  private lastBeepSec = 0;

  public consumeFXEvents(
    snapshot: WorldSnapshot,
    onVibrate?: (ms: number, strong: number) => void
  ) {
    for (const fx of snapshot.fx) {
      if (this.seenFXIds.has(fx.id)) continue;
      this.seenFXIds.add(fx.id);
      if (this.seenFXIds.size > 400) {
        const first = this.seenFXIds.values().next().value;
        if (first) this.seenFXIds.delete(first);
      }

      this.spawnFXVisuals(fx, snapshot.self.id, onVibrate);
    }
  }

  private spawnFXVisuals(
    fx: WorldEventFX,
    selfId: string,
    onVibrate?: (ms: number, strong: number) => void
  ) {
    if (fx.text) {
      this.texts.push({
        x: fx.x + (Math.random() - 0.5) * 14,
        y: fx.y - 16,
        vy: -42,
        text: fx.text,
        color: fx.color || '#ffffff',
        life: 1.15,
        maxLife: 1.15,
        big: fx.kind === 'totem_pop' || fx.kind === 'shield_break' || fx.kind === 'shield_parry',
      });
    }

    switch (fx.kind) {
      case 'slash':
      case 'crit_slash': {
        const isCrit = fx.kind === 'crit_slash';
        soundEngine.playSlash(isCrit);
        this.slashes.push({
          x: fx.x,
          y: fx.y,
          angle: fx.angle ?? 0,
          radius: fx.radius ?? 74,
          color: isCrit ? '#facc15' : fx.color ?? '#f8fafc',
          crit: isCrit,
          life: 0.17,
          maxLife: 0.17,
        });
        break;
      }
      case 'hit': {
        soundEngine.playHit();
        this.burstParticles(fx.x, fx.y, 8, '#ef4444', 110, 0.35);
        break;
      }
      case 'mine_hit': {
        soundEngine.playMine();
        this.burstParticles(fx.x, fx.y, 7, fx.color || '#cbd5e1', 95, 0.35);
        break;
      }
      case 'shield_block': {
        soundEngine.playShieldBlock(false);
        this.burstParticles(fx.x, fx.y, 8, '#e2e8f0', 110, 0.3);
        break;
      }
      case 'shield_parry': {
        soundEngine.playShieldBlock(true);
        this.shakeMag = Math.max(this.shakeMag, 6);
        onVibrate?.(90, 0.5);
        this.burstParticles(fx.x, fx.y, 18, '#facc15', 175, 0.45);
        break;
      }
      case 'shield_break': {
        soundEngine.playShieldBreak();
        this.shakeMag = Math.max(this.shakeMag, 8);
        onVibrate?.(140, 0.75);
        this.burstParticles(fx.x, fx.y, 22, '#f59e0b', 190, 0.55);
        break;
      }
      case 'totem_pop': {
        soundEngine.playTotemPop();
        this.shakeMag = Math.max(this.shakeMag, 12);
        onVibrate?.(260, 0.95);
        if (fx.playerId === selfId) {
          this.totemOverlayTimer = 1.85;
        }
        // Iconic golden + emerald particle explosion!
        for (let i = 0; i < 52; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 60 + Math.random() * 240;
          this.particles.push({
            x: fx.x,
            y: fx.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 4 + Math.random() * 5,
            color: i % 2 === 0 ? '#facc15' : '#10b981',
            alpha: 1,
            life: 0.95,
            maxLife: 0.95,
          });
        }
        break;
      }
      case 'explosion': {
        soundEngine.playExplosion();
        this.shakeMag = Math.max(this.shakeMag, 15);
        onVibrate?.(240, 0.9);
        this.burstParticles(fx.x, fx.y, 38, '#f97316', 250, 0.7);
        this.burstParticles(fx.x, fx.y, 20, '#fde047', 160, 0.5);
        break;
      }
      case 'firework_burst': {
        soundEngine.playFirework();
        this.burstParticles(fx.x, fx.y, 24, fx.color || '#f43f5e', 190, 0.55);
        this.burstParticles(fx.x, fx.y, 14, '#38bdf8', 140, 0.45);
        break;
      }
      case 'heal':
      case 'blink': {
        this.burstParticles(fx.x, fx.y, 12, fx.color || '#38bdf8', 100, 0.45);
        break;
      }
    }
  }

  private burstParticles(x: number, y: number, count: number, color: string, maxSpeed: number, life: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * maxSpeed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.5 + Math.random() * 3.5,
        color,
        alpha: 1,
        life,
        maxLife: life,
      });
    }
  }

  public render(
    canvas: HTMLCanvasElement,
    snapshot: WorldSnapshot,
    dt: number,
    mouseWorld: { x: number; y: number } | null,
    seed = 20261204
  ) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const self = snapshot.self;

    // Smooth camera follow + slight zoom out when gliding on Elytra!
    const targetZoom = self.altitude > 0.05 ? 0.86 - self.altitude * 0.1 : 1.0;
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, dt * 6);
    this.camX += (self.x - this.camX) * Math.min(1, dt * 11);
    this.camY += (self.y - this.camY) * Math.min(1, dt * 11);

    if (this.shakeMag > 0.1) {
      this.shakeMag *= Math.pow(0.04, dt);
    } else {
      this.shakeMag = 0;
    }

    const shakeX = (Math.random() - 0.5) * this.shakeMag * 2;
    const shakeY = (Math.random() - 0.5) * this.shakeMag * 2;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background clear
    ctx.fillStyle = self.layer === LAYER_MINES ? '#090b10' : '#0f172a';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    const halfW = width / 2 / this.camZoom + 96;
    const halfH = height / 2 / this.camZoom + 96;

    // 1. Render Terrain Biomes & Grid
    this.drawTerrain(ctx, self.layer, this.camX - halfW, this.camY - halfH, this.camX + halfW, this.camY + halfH, seed);

    // 2. Render Floors & Traps & Landmarks (ground layer)
    for (const s of snapshot.structures) {
      const st = STRUCTURE_STATS[s.type];
      if (st.isFloor || s.type === 'spike_trap' || s.type === 'launch_pad' || s.type === 'sky_tower' || s.type === 'bed') {
        this.drawStructure(ctx, s, self);
      }
    }

    // 3. Render Claim Zone Rings when holding Building item, Claim Totem, or Hammer
    const heldId = self.inventory[self.activeSlot]?.itemId;
    const heldDef = heldId ? ITEMS[heldId] : null;
    const showClaims = heldDef?.category === 'building' || heldId === 'build_hammer';
    for (const s of snapshot.structures) {
      if (s.type === 'claim_totem') {
        const isFriendly =
          s.ownerId === self.id || (self.clanId && s.clanId && self.clanId === s.clanId);
        if (showClaims || (s.raidBlockUntil && s.raidBlockUntil > 0)) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(s.x, s.y, CLAIM_RADIUS, 0, Math.PI * 2);
          ctx.strokeStyle = isFriendly ? 'rgba(56, 189, 248, 0.45)' : 'rgba(239, 68, 68, 0.45)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([12, 8]);
          ctx.stroke();
          ctx.fillStyle = isFriendly ? 'rgba(56, 189, 248, 0.04)' : 'rgba(239, 68, 68, 0.04)';
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 4. Snap-to-Grid Building Ghost Preview!
    if (heldDef?.category === 'building' && heldDef.structureType && self.altitude === 0) {
      const previewPos = mouseWorld ?? {
        x: self.x + Math.cos(self.angle) * 56,
        y: self.y + Math.sin(self.angle) * 56,
      };
      if (Math.hypot(previewPos.x - self.x, previewPos.y - self.y) <= 210) {
        const gx = Math.floor(previewPos.x / TILE_SIZE);
        const gy = Math.floor(previewPos.y / TILE_SIZE);
        const wx = gx * TILE_SIZE;
        const wy = gy * TILE_SIZE;
        const enemyClaim = snapshot.structures.find(
          (s) =>
            s.type === 'claim_totem' &&
            s.ownerId !== self.id &&
            !(self.clanId && s.clanId === self.clanId) &&
            Math.hypot(s.x - (wx + 24), s.y - (wy + 24)) <= CLAIM_RADIUS
        );
        ctx.save();
        ctx.fillStyle = enemyClaim ? 'rgba(239, 68, 68, 0.35)' : 'rgba(34, 197, 94, 0.32)';
        ctx.strokeStyle = enemyClaim ? '#ef4444' : '#22c55e';
        ctx.lineWidth = 2;
        ctx.fillRect(wx + 2, wy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeRect(wx + 2, wy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.restore();
      }
    }

    // 5. Render Dropped Loot
    const nowSec = performance.now() / 1000;
    for (const l of snapshot.loots) {
      const def = ITEMS[l.itemId];
      if (!def) continue;
      const bob = Math.sin(nowSec * 4 + l.x) * 3;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(l.x, l.y + 8, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(l.x, l.y + bob, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.icon, l.x, l.y + bob + 1);

      if (l.count > 1) {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`x${l.count}`, l.x + 10, l.y + bob + 10);
      }
      ctx.restore();
    }

    // 6. Render Walls, Stations, Doors, Chests, Claim Totems
    for (const s of snapshot.structures) {
      const st = STRUCTURE_STATS[s.type];
      if (!st.isFloor && !st.isRoof && s.type !== 'spike_trap' && s.type !== 'launch_pad' && s.type !== 'sky_tower' && s.type !== 'bed') {
        this.drawStructure(ctx, s, self);
      }
    }

    // 7. Render Planted Raid Charges (C4 / Satchel / Fire Bomb) with blinking red LED!
    if (snapshot.charges.length > 0 && Math.floor(nowSec * 3) !== this.lastBeepSec) {
      this.lastBeepSec = Math.floor(nowSec * 3);
      soundEngine.playBeep();
    }
    for (const chg of snapshot.charges) {
      this.drawPlantedCharge(ctx, chg, nowSec);
    }

    // 8. Render Natural Resources (Rocks, Ore Veins, Trees)
    for (const r of snapshot.resources) {
      this.drawResource(ctx, r, nowSec);
    }

    // 9. Render Mobs & Bosses
    for (const m of snapshot.mobs) {
      this.drawMob(ctx, m, dt);
    }

    // 10. Render Ground Players (altitude <= 0.05)
    for (const p of snapshot.players) {
      if (p.altitude <= 0.05) {
        this.drawPlayer(ctx, p, p.id === self.id, dt, nowSec);
      }
    }

    // 11. Render Roofs (semi-transparent if player is near/inside own base!)
    for (const s of snapshot.structures) {
      if (STRUCTURE_STATS[s.type].isRoof) {
        const dist = Math.hypot(s.x - self.x, s.y - self.y);
        const isFriendly = s.ownerId === self.id || (self.clanId && s.clanId === self.clanId);
        const alpha = dist < 130 && isFriendly ? 0.16 : dist < 72 ? 0.25 : 0.92;
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawStructure(ctx, s, self);
        ctx.restore();
      }
    }

    // 12. Render Airborne Elytra Players ABOVE Roofs & Trees!
    for (const p of snapshot.players) {
      if (p.altitude > 0.05) {
        this.drawPlayer(ctx, p, p.id === self.id, dt, nowSec);
      }
    }

    // 13. Render Projectiles
    for (const prj of snapshot.projectiles) {
      ctx.save();
      ctx.translate(prj.x, prj.y);
      ctx.rotate(prj.angle);
      if (prj.kind === 'firework_rocket' || prj.kind === 'raid_rocket') {
        this.burstParticles(prj.x, prj.y, 1, prj.kind === 'raid_rocket' ? '#fb923c' : '#f43f5e', 30, 0.2);
        ctx.fillStyle = prj.kind === 'raid_rocket' ? '#ef4444' : '#f43f5e';
        ctx.fillRect(-10, -4, 20, 8);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(-14, -3, 5, 6);
      } else if (prj.kind === 'magic_orb' || prj.kind === 'pearl') {
        ctx.fillStyle = prj.kind === 'pearl' ? '#14b8a6' : '#34d399';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (prj.kind === 'turret_laser') {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
      } else {
        ctx.strokeStyle = prj.kind === 'fire_arrow' ? '#fb923c' : '#e2e8f0';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-11, 0);
        ctx.lineTo(11, 0);
        ctx.stroke();
        ctx.fillStyle = prj.kind === 'fire_arrow' ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(7, -4);
        ctx.lineTo(7, 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 14. Render Slash Arcs & Particles & Floating Combat Text
    this.updateAndDrawEffects(ctx, dt);

    ctx.restore(); // End world transform

    // 15. Dynamic Night & Underground Mine Lighting Overlay!
    this.drawDynamicLighting(ctx, width, height, snapshot);

    // 16. Totem of Undying Pop Fullscreen Heroic Overlay!
    if (this.totemOverlayTimer > 0) {
      this.totemOverlayTimer = Math.max(0, this.totemOverlayTimer - dt);
      this.drawTotemScreenEffect(ctx, width, height, this.totemOverlayTimer);
    }

    ctx.restore();
  }

  private drawTerrain(
    ctx: CanvasRenderingContext2D,
    layer: WorldLayer,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    seed: number
  ) {
    const startGx = Math.max(0, Math.floor(minX / TILE_SIZE));
    const endGx = Math.min(WORLD_SIZE / TILE_SIZE - 1, Math.ceil(maxX / TILE_SIZE));
    const startGy = Math.max(0, Math.floor(minY / TILE_SIZE));
    const endGy = Math.min(WORLD_SIZE / TILE_SIZE - 1, Math.ceil(maxY / TILE_SIZE));

    const palette: Record<string, [string, string]> = {
      meadow: ['#1f4d2e', '#245835'],
      forest: ['#163b24', '#1b452b'],
      quarry: ['#3b3632', '#443e39'],
      snow: ['#cbd5e1', '#dce4ee'],
      ashlands: ['#231b24', '#2c212d'],
      cavern: ['#141821', '#181d28'],
    };

    for (let gx = startGx; gx <= endGx; gx++) {
      for (let gy = startGy; gy <= endGy; gy++) {
        const wx = gx * TILE_SIZE;
        const wy = gy * TILE_SIZE;
        const biome = getBiomeAt(wx + 24, wy + 24, layer, seed);
        const colors = palette[biome] || palette.meadow;
        ctx.fillStyle = (gx + gy) % 2 === 0 ? colors[0] : colors[1];
        ctx.fillRect(wx, wy, TILE_SIZE + 0.6, TILE_SIZE + 0.6);

        // Subtle deterministic ground detail
        const h = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
        if (h % 7 === 0) {
          ctx.fillStyle =
            biome === 'ashlands'
              ? 'rgba(249, 115, 22, 0.25)'
              : biome === 'cavern'
              ? 'rgba(56, 189, 248, 0.14)'
              : biome === 'snow'
              ? 'rgba(255, 255, 255, 0.5)'
              : 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(wx + (h % 32) + 6, wy + ((h >> 4) % 32) + 6, 4, 4);
        }
      }
    }

    // World Border
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, WORLD_SIZE, WORLD_SIZE);
  }

  private drawStructure(ctx: CanvasRenderingContext2D, s: StructureEntity, self: WorldSnapshot['self']) {
    const st = STRUCTURE_STATS[s.type];
    const left = s.gx * TILE_SIZE;
    const top = s.gy * TILE_SIZE;

    ctx.save();
    if (st.isFloor) {
      ctx.fillStyle = st.color;
      ctx.fillRect(left + 1, top + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left + 1, top + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.restore();
      return;
    }

    if (st.isRoof) {
      ctx.fillStyle = st.color;
      ctx.fillRect(left, top, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.strokeRect(left + 3, top + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.restore();
      return;
    }

    if (s.type === 'mine_entrance' || s.type === 'mine_exit') {
      ctx.fillStyle = '#292524';
      ctx.fillRect(left + 2, top + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.fillStyle = '#090b10';
      ctx.fillRect(left + 9, top + 9, TILE_SIZE - 18, TILE_SIZE - 18);
      // Ladder rungs
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(left + 14, top + 14 + i * 9);
        ctx.lineTo(left + TILE_SIZE - 14, top + 14 + i * 9);
        ctx.stroke();
      }
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'center';
      ctx.fillText(s.type === 'mine_entrance' ? '⛏️ ШАХТА [E]' : '⬆️ ВЫХОД [E]', s.x, top - 6);
      ctx.restore();
      return;
    }

    if (s.type === 'sky_tower' || s.type === 'launch_pad') {
      const pulse = (Math.sin(performance.now() * 0.005) + 1) * 0.5;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 20 + pulse * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🌀', s.x, s.y);
      if (s.type === 'sky_tower') {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillStyle = '#bae6fd';
        ctx.fillText('ВЗЛЁТ ЭЛИТР', s.x, top - 5);
      }
      ctx.restore();
      return;
    }

    if (s.type === 'ancient_shrine') {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 23, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = '22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💠', s.x, s.y);
      ctx.restore();
      return;
    }

    if (st.isDoor) {
      ctx.fillStyle = s.isOpen ? 'rgba(180, 83, 9, 0.28)' : st.color;
      if (s.isOpen) {
        ctx.fillRect(left + 2, top + 2, 10, TILE_SIZE - 4);
      } else {
        ctx.fillRect(left + 3, top + 12, TILE_SIZE - 6, TILE_SIZE - 24);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.strokeRect(left + 3, top + 12, TILE_SIZE - 6, TILE_SIZE - 24);
        const isFriendly = s.ownerId === self.id || (self.clanId && s.clanId === self.clanId);
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isFriendly ? '🔓' : '🔒', s.x, s.y + 4);
      }
    } else if (
      s.type === 'wood_wall' ||
      s.type === 'stone_wall' ||
      s.type === 'iron_wall' ||
      s.type === 'obsidian_wall'
    ) {
      ctx.fillStyle = st.color;
      ctx.fillRect(left + 2, top + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.strokeStyle = s.type === 'obsidian_wall' ? '#a855f7' : 'rgba(15, 23, 42, 0.7)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(left + 2, top + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(left + 6, top + 6, TILE_SIZE - 12, 6);
    } else {
      // Interactive station / chest / claim totem / turret / bed / campfire
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.roundRect(left + 5, top + 5, TILE_SIZE - 10, TILE_SIZE - 10, 8);
      ctx.fill();
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      const iconMap: Partial<Record<StructureEntity['type'], string>> = {
        workbench_1: '🛠️',
        furnace: '🔥',
        workbench_2: '⚒️',
        chest: '🧰',
        loot_vault: '👑',
        claim_totem: '🏛️',
        bed: '🛏️',
        spike_trap: '⚙️',
        auto_turret: '📡',
        campfire: '🏕️',
        torch_post: '🕯️',
      };
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(iconMap[s.type] || '📦', s.x, s.y + 1);
    }

    // Structure HP bar if damaged
    if (s.hp < s.maxHp && !s.indestructible) {
      const ratio = Math.max(0, s.hp / s.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(left + 4, top - 7, TILE_SIZE - 8, 5);
      ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(left + 4, top - 7, (TILE_SIZE - 8) * ratio, 5);
    }

    ctx.restore();
  }

  private drawPlantedCharge(ctx: CanvasRenderingContext2D, chg: PlantedCharge, nowSec: number) {
    const blink = Math.floor(nowSec * 8) % 2 === 0;
    ctx.save();
    ctx.beginPath();
    ctx.arc(chg.x, chg.y, chg.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.09)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = blink ? '#ef4444' : '#1e293b';
    ctx.beginPath();
    ctx.arc(chg.x, chg.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(chg.kind === 'c4' ? '📟' : chg.kind === 'satchel' ? '🧨' : '🍾', chg.x, chg.y);
    ctx.restore();
  }

  private drawResource(ctx: CanvasRenderingContext2D, r: ResourceNode, nowSec: number) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(r.x + 3, r.y + 6, r.radius * 0.95, r.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    if (r.kind === 'oak_tree' || r.kind === 'pine_tree') {
      const sway = Math.sin(nowSec * 1.6 + r.x * 0.05) * 2;
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = r.kind === 'pine_tree' ? '#14532d' : '#15803d';
      ctx.beginPath();
      ctx.arc(r.x + sway, r.y - 3, r.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = r.kind === 'pine_tree' ? '#166534' : '#22c55e';
      ctx.beginPath();
      ctx.arc(r.x + sway - 4, r.y - 7, r.radius * 0.65, 0, Math.PI * 2);
      ctx.fill();
    } else if (r.kind === 'berry_bush') {
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      for (const [ox, oy] of [[-6, -4], [6, -3], [0, 6], [-4, 5]]) {
        ctx.beginPath();
        ctx.arc(r.x + ox, r.y + oy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Rock & Ore Veins!
      const oreColor: Record<string, [string, string]> = {
        stone_node: ['#64748b', '#94a3b8'],
        coal_vein: ['#475569', '#0f172a'],
        iron_vein: ['#57534e', '#f97316'],
        sulfur_vein: ['#57534e', '#facc15'],
        gold_vein: ['#475569', '#fde047'],
        diamond_vein: ['#334155', '#38bdf8'],
        obsidian_vein: ['#1e1b4b', '#a855f7'],
        crystal_cluster: ['#1e293b', '#34d399'],
      };
      const [rockCol, crystalCol] = oreColor[r.kind] || ['#64748b', '#94a3b8'];

      ctx.fillStyle = rockCol;
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const rad = r.radius * (i % 2 === 0 ? 1 : 0.84);
        const px = r.x + Math.cos(a) * rad;
        const py = r.y + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (r.kind !== 'stone_node') {
        ctx.fillStyle = crystalCol;
        for (const [ox, oy, sz] of [[-7, -5, 5], [6, -4, 4.5], [1, 7, 5]]) {
          ctx.beginPath();
          ctx.arc(r.x + ox, r.y + oy, sz, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (r.hp < r.maxHp) {
      const ratio = Math.max(0, r.hp / r.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(r.x - 18, r.y - r.radius - 10, 36, 4);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(r.x - 18, r.y - r.radius - 10, 36 * ratio, 4);
    }
    ctx.restore();
  }

  private drawMob(ctx: CanvasRenderingContext2D, m: MobEntity, dt: number) {
    let interp = this.interpMobs.get(m.id);
    if (!interp || Math.hypot(m.x - interp.x, m.y - interp.y) > 180) {
      interp = { x: m.x, y: m.y, angle: m.angle };
      this.interpMobs.set(m.id, interp);
    } else {
      const k = Math.min(1, dt * 14);
      interp.x += (m.x - interp.x) * k;
      interp.y += (m.y - interp.y) * k;
      interp.angle = m.angle;
    }

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(interp.x, interp.y + 7, m.radius, m.radius * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    const colorMap: Record<MobEntity['kind'], string> = {
      boar: '#92400e',
      wolf: '#64748b',
      frost_wolf: '#bae6fd',
      cave_spider: '#312e81',
      skeleton_archer: '#e2e8f0',
      bandit_raider: '#dc2626',
      bandit_captain: '#b91c1c',
      deep_warden: '#059669',
    };
    const iconMap: Record<MobEntity['kind'], string> = {
      boar: '🐗',
      wolf: '🐺',
      frost_wolf: '🐺',
      cave_spider: '🕷️',
      skeleton_archer: '💀',
      bandit_raider: '🥷',
      bandit_captain: '🏴‍☠️',
      deep_warden: '👹',
    };

    ctx.fillStyle = colorMap[m.kind];
    ctx.strokeStyle = m.isBoss ? '#34d399' : '#0f172a';
    ctx.lineWidth = m.isBoss ? 3.5 : 2;
    ctx.beginPath();
    ctx.arc(interp.x, interp.y, m.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = `${m.isBoss ? 26 : 18}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(iconMap[m.kind], interp.x, interp.y + 1);

    // Name & HP bar
    const barW = m.isBoss ? 68 : 38;
    const ratio = Math.max(0, m.hp / m.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(interp.x - barW / 2, interp.y - m.radius - 11, barW, 5);
    ctx.fillStyle = m.isBoss ? '#10b981' : '#ef4444';
    ctx.fillRect(interp.x - barW / 2, interp.y - m.radius - 11, barW * ratio, 5);

    if (m.isBoss || m.kind.startsWith('bandit')) {
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(m.name, interp.x, interp.y - m.radius - 16);
    }

    ctx.restore();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PublicPlayerSnapshot,
    isSelf: boolean,
    dt: number,
    nowSec: number
  ) {
    let interp = this.interpPlayers.get(p.id);
    if (!interp || Math.hypot(p.x - interp.x, p.y - interp.y) > 220) {
      interp = { x: p.x, y: p.y, angle: p.angle, altitude: p.altitude };
      this.interpPlayers.set(p.id, interp);
    } else {
      const k = Math.min(1, dt * (isSelf ? 20 : 14));
      interp.x += (p.x - interp.x) * k;
      interp.y += (p.y - interp.y) * k;
      interp.altitude += (p.altitude - interp.altitude) * k;
      interp.angle = p.angle;
    }

    const skinCfg = SKIN_COLORS.find((s) => s.id === p.skin) || SKIN_COLORS[0];
    const liftY = interp.altitude * 34;
    const scale = 1 + interp.altitude * 0.22;

    // Firework trail particles when Elytra boosting!
    if (p.elytraBoost && interp.altitude > 0.05) {
      this.particles.push({
        x: interp.x - Math.cos(interp.angle) * 18,
        y: interp.y - liftY - Math.sin(interp.angle) * 18,
        vx: (Math.random() - 0.5) * 40,
        vy: (Math.random() - 0.5) * 40,
        size: 3.5,
        color: Math.random() > 0.5 ? '#f43f5e' : '#facc15',
        alpha: 1,
        life: 0.3,
        maxLife: 0.3,
      });
    }

    ctx.save();

    // Ground drop shadow (separates when flying on Elytra!)
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(
      interp.x,
      interp.y + 9,
      PLAYER_RADIUS * (1 - interp.altitude * 0.25),
      PLAYER_RADIUS * 0.6 * (1 - interp.altitude * 0.25),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Character body transform (lifted when flying!)
    ctx.save();
    ctx.translate(interp.x, interp.y - liftY);
    ctx.scale(scale, scale);
    ctx.rotate(interp.angle);

    // 1. ELYTRA WINGS ON BACK!
    if (p.hasElytra) {
      const wingSpread = interp.altitude > 0.05 ? 0.85 + Math.sin(nowSec * 9) * 0.08 : 0.28;
      ctx.save();
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;

      // Left Wing
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.quadraticCurveTo(-24, -14 - wingSpread * 20, -28, -4 - wingSpread * 22);
      ctx.quadraticCurveTo(-18, 0, -8, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Right Wing
      ctx.beginPath();
      ctx.moveTo(-6, 4);
      ctx.quadraticCurveTo(-24, 14 + wingSpread * 20, -28, 4 + wingSpread * 22);
      ctx.quadraticCurveTo(-18, 0, -8, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 2. Main Body Circle + Armor Overlay
    ctx.fillStyle = skinCfg.body;
    ctx.strokeStyle = isSelf ? '#ffffff' : '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (p.armorId) {
      const armorDef = ITEMS[p.armorId];
      if (armorDef) {
        ctx.strokeStyle = armorDef.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, PLAYER_RADIUS - 3, -Math.PI * 0.7, Math.PI * 0.7);
        ctx.stroke();
      }
    }

    if (p.helmetId) {
      const helmDef = ITEMS[p.helmetId];
      if (helmDef) {
        ctx.fillStyle = helmDef.color;
        ctx.beginPath();
        ctx.arc(-2, 0, PLAYER_RADIUS * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Offhand Item (Left Hand: Totem of Undying OR Shield!)
    const offDef = p.offhandItemId ? ITEMS[p.offhandItemId] : null;
    if (p.shieldRaising) {
      // Active glowing directional shield arc!
      ctx.strokeStyle = offDef?.color || '#38bdf8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 8, -1.05, 1.05);
      ctx.stroke();
    } else if (offDef?.id === 'totem_undying') {
      // Golden Totem idol in offhand!
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(12, -14, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (offDef?.category === 'shield') {
      ctx.fillStyle = offDef.color;
      ctx.fillRect(8, -18, 6, 13);
    }

    // 4. Main-hand Weapon / Item (Right Hand)
    const swingOffset = p.attacking ? Math.sin(nowSec * 28) * 0.75 : 0;
    ctx.save();
    ctx.rotate(swingOffset);
    // Hands
    ctx.fillStyle = skinCfg.accent;
    ctx.beginPath();
    ctx.arc(14, 12, 5.5, 0, Math.PI * 2);
    ctx.arc(14, -12, 5.5, 0, Math.PI * 2);
    ctx.fill();

    if (p.heldItemId && ITEMS[p.heldItemId]) {
      const held = ITEMS[p.heldItemId];
      if (held.category === 'weapon' || held.category === 'tool') {
        ctx.strokeStyle = held.color;
        ctx.lineWidth = held.weaponStyle === 'hammer' ? 5 : 3.5;
        ctx.beginPath();
        ctx.moveTo(14, 11);
        ctx.lineTo(held.weaponStyle === 'spear' ? 40 : 32, 4);
        ctx.stroke();
      } else {
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(held.icon, 20, 12);
      }
    }
    ctx.restore();

    ctx.restore(); // End rotated character transform

    // Shield Disabled indicator
    if (p.shieldDisabled) {
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('🛡️💥', interp.x, interp.y - liftY - 38);
    }

    // Player Name + Clan Tag + Health + Golden Absorption Bar!
    const label = p.clanTag ? `[${p.clanTag}] ${p.name}` : p.name;
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(label, interp.x + 1, interp.y - liftY - 30 + 1);
    ctx.fillStyle = isSelf ? '#fde047' : '#f8fafc';
    ctx.fillText(label, interp.x, interp.y - liftY - 30);

    const barW = 42;
    const barX = interp.x - barW / 2;
    const barY = interp.y - liftY - 25;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = isSelf ? '#22c55e' : '#ef4444';
    ctx.fillRect(barX, barY, barW * clamp01(p.hp / p.maxHp), 5);

    if (p.absorption > 0) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(barX, barY - 3, barW * clamp01(p.absorption / 40), 2.5);
    }

    ctx.restore();
  }

  private updateAndDrawEffects(ctx: CanvasRenderingContext2D, dt: number) {
    // Slash arcs
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.slashes.splice(i, 1);
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      ctx.save();
      ctx.globalAlpha = 1 - prog;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.crit ? 7 : 4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * (0.7 + prog * 0.3), s.angle - 1.05, s.angle + 1.05);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating combat texts
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.94;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.font = t.big ? '900 14px Inter, sans-serif' : 'bold 12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  private drawDynamicLighting(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    snapshot: WorldSnapshot
  ) {
    const self = snapshot.self;
    let darkness = 0;

    if (self.layer === LAYER_MINES) {
      darkness = 0.68;
    } else {
      // Smooth day-night curve: 0.0..0.52 bright day, 0.6..0.9 night
      const t = snapshot.worldTime;
      if (t > 0.5 && t <= 0.65) {
        darkness = ((t - 0.5) / 0.15) * 0.56;
      } else if (t > 0.65 && t <= 0.88) {
        darkness = 0.56;
      } else if (t > 0.88) {
        darkness = (1 - (t - 0.88) / 0.12) * 0.56;
      }
    }

    if (darkness <= 0.02) return;

    if (!this.lightCanvas) {
      this.lightCanvas = document.createElement('canvas');
    }
    const lw = Math.max(1, Math.floor(width / 2));
    const lh = Math.max(1, Math.floor(height / 2));
    if (this.lightCanvas.width !== lw || this.lightCanvas.height !== lh) {
      this.lightCanvas.width = lw;
      this.lightCanvas.height = lh;
    }

    const lctx = this.lightCanvas.getContext('2d');
    if (!lctx) return;

    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = self.layer === LAYER_MINES ? `rgba(4, 6, 14, ${darkness})` : `rgba(6, 11, 28, ${darkness})`;
    lctx.fillRect(0, 0, lw, lh);

    lctx.globalCompositeOperation = 'destination-out';

    const punchLight = (wx: number, wy: number, radius: number) => {
      const sx = ((wx - this.camX) * this.camZoom + width / 2) * 0.5;
      const sy = ((wy - this.camY) * this.camZoom + height / 2) * 0.5;
      const r = radius * this.camZoom * 0.5;
      if (sx + r < 0 || sy + r < 0 || sx - r > lw || sy - r > lh) return;
      const grad = lctx.createRadialGradient(sx, sy, r * 0.12, sx, sy, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grad;
      lctx.beginPath();
      lctx.arc(sx, sy, r, 0, Math.PI * 2);
      lctx.fill();
    };

    // Player personal aura (brighter if holding torch!)
    const heldTorch =
      self.inventory[self.activeSlot]?.itemId === 'torch_post_item' ||
      self.equipment.offhand?.itemId === 'torch_post_item';
    punchLight(self.x, self.y, heldTorch ? 340 : 230);

    for (const s of snapshot.structures) {
      const lr = STRUCTURE_STATS[s.type]?.lightRadius;
      if (lr) punchLight(s.x, s.y, lr);
    }

    for (const r of snapshot.resources) {
      if (r.kind === 'crystal_cluster' || r.kind === 'diamond_vein' || r.kind === 'obsidian_vein') {
        punchLight(r.x, r.y, 130);
      }
    }

    ctx.drawImage(this.lightCanvas, 0, 0, width, height);
  }

  private drawTotemScreenEffect(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    rem: number
  ) {
    const progress = 1 - rem / 1.85;
    const alpha = rem > 0.5 ? 0.42 : (rem / 0.5) * 0.42;

    ctx.save();
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.15,
      width / 2,
      height / 2,
      width * 0.65
    );
    grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
    grad.addColorStop(1, `rgba(250, 204, 21, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Iconic Floating Spinning Totem Emblem in center!
    if (progress < 0.75) {
      const p = progress / 0.75;
      const sc = p < 0.3 ? (p / 0.3) * 1.25 : 1.25 - ((p - 0.3) / 0.7) * 0.4;
      ctx.translate(width / 2, height * 0.38);
      ctx.scale(sc, sc);
      ctx.rotate(Math.sin(p * Math.PI * 3) * 0.22);
      ctx.globalAlpha = 1 - p * 0.85;
      ctx.font = '72px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🗿', 0, 0);
      ctx.font = '900 20px Inter, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText('ТОТЕМ БЕССМЕРТИЯ СРАБОТАЛ!', 0, 54);
    }
    ctx.restore();
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
