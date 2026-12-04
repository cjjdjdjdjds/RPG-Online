import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  Hammer,
  Map as MapIcon,
  Settings,
  Users,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { LAYER_MINES, TILE_SIZE, WORLD_SIZE } from '../../shared/constants';
import { ITEMS } from '../../shared/items';
import { InputMode, WorldSnapshot } from '../../shared/types';
import { getBiomeAt } from '../../shared/worldGen';
import { PlayMode } from '../engine/gameClient';

interface HUDProps {
  snapshot: WorldSnapshot;
  playMode: PlayMode;
  inputMode: InputMode;
  activeSlot: number;
  pingMs: number;
  seed: number;
  connStatus: 'connecting' | 'connected' | 'disconnected';
  dbMode: string;
  onSelectSlot: (slot: number) => void;
  onSwapOffhand: () => void;
  onInteract: () => void;
  onOpenInventory: () => void;
  onOpenBuild: () => void;
  onOpenMap: () => void;
  onOpenClan: () => void;
  onOpenSettings: () => void;
}

const STARTER_QUESTS = [
  { id: 'gather_resources', label: 'Добыть дерево и камень' },
  { id: 'craft_item', label: 'Создать предмет в меню Крафта' },
  { id: 'build_claim', label: 'Поставить Тотем Привата для защиты дома' },
  { id: 'enter_mine', label: 'Спуститься в Подземную Шахту за рудой' },
  { id: 'totem_ready', label: 'Экипировать Щит или Тотем Бессмертия [F]' },
  { id: 'fly_elytra', label: 'Взлететь на Элитрах [Пробел] / Шпиль' },
  { id: 'raid_base', label: 'Провести рейд чужой базы взрывчаткой' },
];

export const HUD: React.FC<HUDProps> = ({
  snapshot,
  playMode,
  inputMode,
  activeSlot,
  pingMs,
  seed,
  connStatus,
  dbMode,
  onSelectSlot,
  onSwapOffhand,
  onInteract,
  onOpenInventory,
  onOpenBuild,
  onOpenMap,
  onOpenClan,
  onOpenSettings,
}) => {
  const self = snapshot.self;
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [questsOpen, setQuestsOpen] = useState(true);

  // Draw Live Minimap
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 124;
    canvas.width = size;
    canvas.height = size;

    const viewSpan = 1600;
    const minX = self.x - viewSpan / 2;
    const minY = self.y - viewSpan / 2;

    const palette: Record<string, string> = {
      meadow: '#225433',
      forest: '#163a24',
      quarry: '#4a433d',
      snow: '#cbd5e1',
      ashlands: '#2e1f30',
      cavern: '#111622',
    };

    const step = 8;
    for (let px = 0; px < size; px += step) {
      for (let py = 0; py < size; py += step) {
        const wx = minX + (px / size) * viewSpan;
        const wy = minY + (py / size) * viewSpan;
        if (wx < 0 || wy < 0 || wx > WORLD_SIZE || wy > WORLD_SIZE) {
          ctx.fillStyle = '#090d16';
        } else {
          const b = getBiomeAt(wx, wy, self.layer, seed);
          ctx.fillStyle = palette[b] || '#225433';
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    // Landmarks
    for (const lm of snapshot.landmarks) {
      const mx = ((lm.x - minX) / viewSpan) * size;
      const my = ((lm.y - minY) / viewSpan) * size;
      if (mx < 4 || my < 4 || mx > size - 4 || my > size - 4) continue;
      ctx.fillStyle =
        lm.kind === 'mine'
          ? '#facc15'
          : lm.kind === 'bandit_base'
          ? '#ef4444'
          : lm.kind === 'sky_tower'
          ? '#38bdf8'
          : '#a855f7';
      ctx.beginPath();
      ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Other nearby players
    for (const p of snapshot.players) {
      if (p.id === self.id) continue;
      const px = ((p.x - minX) / viewSpan) * size;
      const py = ((p.y - minY) / viewSpan) * size;
      if (px < 2 || py < 2 || px > size - 2 || py > size - 2) continue;
      ctx.fillStyle = self.clanTag && p.clanTag === self.clanTag ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Self arrow/dot
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [snapshot, self.x, self.y, self.layer, self.clanTag, self.id, seed]);

  // Nearby interactive structure prompt!
  const nearbyPrompt = useMemo(() => {
    if (self.altitude > 0.25) return null;
    const keyHint =
      inputMode === 'gamepad' ? '[X]' : inputMode === 'touch' ? '[ОТКР]' : '[E]';
    const heldHammer = self.inventory[activeSlot]?.itemId === 'build_hammer';

    for (const s of snapshot.structures) {
      const d = Math.hypot(s.x - self.x, s.y - self.y);
      if (d > 94) continue;
      if (s.type === 'mine_entrance') return `${keyHint} Спуститься в Шахту (${s.ownerName})`;
      if (s.type === 'mine_exit') return `${keyHint} Подняться на Поверхность`;
      if (s.type === 'chest' || s.type === 'loot_vault') return `${keyHint} Открыть ${s.ownerName || 'Сундук'}`;
      if (s.type === 'wood_door' || s.type === 'iron_door')
        return `${keyHint} ${s.isOpen ? 'Закрыть' : 'Открыть'} дверь`;
      if (s.type === 'bed' && s.ownerId === self.id) return `${keyHint} Привязать возрождение`;
      if (s.type === 'claim_totem' && s.ownerId === self.id)
        return `${keyHint} Синхронизировать доступ клана`;
      if (heldHammer && s.ownerId === self.id && !s.indestructible)
        return `${keyHint} Разобрать постройку`;
    }
    return null;
  }, [snapshot.structures, self.x, self.y, self.altitude, self.id, self.inventory, activeSlot, inputMode]);

  const inputBadge =
    inputMode === 'gamepad'
      ? '🎮 Геймпад'
      : inputMode === 'touch'
      ? '📱 Мобильное'
      : '⌨️ ПК (Клав+Мышь)';

  const isNight = snapshot.worldTime > 0.6 && snapshot.worldTime < 0.9;
  const gx = Math.floor(self.x / TILE_SIZE);
  const gy = Math.floor(self.y / TILE_SIZE);
  const offhandDef = self.equipment.offhand ? ITEMS[self.equipment.offhand.itemId] : null;
  const elytraDef = self.equipment.elytra ? ITEMS[self.equipment.elytra.itemId] : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none">
      {/* TOP-LEFT: Vitals, Elytra Altimeter, Input Mode & Starter Quests */}
      <div className="pointer-events-auto absolute left-3 top-3 flex max-w-[270px] flex-col gap-2" data-ui-panel="true">
        <div className="rounded-2xl border border-slate-700/75 bg-slate-950/80 p-3 shadow-xl backdrop-blur-md">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span className="font-extrabold text-white">
              {self.clanTag ? `[${self.clanTag}] ` : ''}
              {self.name}
            </span>
            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-semibold text-amber-300">
              {inputBadge}
            </span>
          </div>

          {/* HP + Golden Absorption */}
          <div className="space-y-1.5">
            <div>
              <div className="mb-0.5 flex justify-between text-[10px] font-bold">
                <span className="text-rose-300">❤️ Здоровье</span>
                <span className="text-white">
                  {Math.ceil(self.hp)}/{self.maxHp}
                  {self.absorption > 0 && (
                    <span className="ml-1 text-amber-300">+{Math.ceil(self.absorption)} 💛</span>
                  )}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-rose-600 to-emerald-500 transition-all"
                  style={{ width: `${Math.min(100, (self.hp / self.maxHp) * 100)}%` }}
                />
              </div>
              {self.absorption > 0 && (
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${Math.min(100, (self.absorption / 40) * 100)}%` }}
                  />
                </div>
              )}
            </div>

            {/* Stamina & Hunger compact row */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] font-bold text-sky-300">
                  <span>⚡ Энергия</span>
                  <span>{Math.round(self.stamina)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${self.stamina}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] font-bold text-orange-300">
                  <span>🍖 Сытость</span>
                  <span>{Math.round(self.hunger)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-orange-400 transition-all"
                    style={{ width: `${self.hunger}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Elytra Flight Altimeter */}
            {elytraDef && (
              <div className="mt-1 rounded-lg border border-sky-500/30 bg-sky-950/40 px-2 py-1 text-[10px]">
                <div className="flex items-center justify-between font-bold text-sky-200">
                  <span>🪽 {elytraDef.name}</span>
                  <span>
                    {self.altitude > 0.05
                      ? `ПОЛЁТ ${Math.round(self.altitude * 100)}%`
                      : inputMode === 'gamepad'
                      ? '[A] Взлёт'
                      : '[Пробел] Взлёт'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Objectives Guide */}
        <div className="hidden rounded-2xl border border-slate-700/70 bg-slate-950/75 px-3 py-2 backdrop-blur-md sm:block">
          <button
            type="button"
            onClick={() => setQuestsOpen(!questsOpen)}
            className="flex w-full items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-amber-300"
          >
            <span>
              🎯 Путь Выжившего ({self.questsDone.length}/{STARTER_QUESTS.length})
            </span>
            {questsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {questsOpen && (
            <div className="mt-1.5 space-y-1">
              {STARTER_QUESTS.map((q) => {
                const done = self.questsDone.includes(q.id);
                return (
                  <div
                    key={q.id}
                    className={`flex items-center gap-1.5 text-[11px] ${
                      done ? 'text-emerald-400 line-through opacity-75' : 'text-slate-300'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle className="h-3 w-3 shrink-0 text-slate-500" />
                    )}
                    <span>{q.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* TOP-RIGHT: Minimap + World Status + Quick Buttons */}
      <div className="pointer-events-auto absolute right-3 top-3 flex flex-col items-end gap-2" data-ui-panel="true">
        <div className="flex items-start gap-2">
          {/* Quick Action Buttons */}
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={onOpenInventory}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/85 px-2.5 py-2 text-xs font-bold text-amber-300 shadow hover:border-amber-400"
            >
              <Backpack className="h-4 w-4" />
              <span className="hidden sm:inline">Крафт [Tab]</span>
            </button>
            <button
              type="button"
              onClick={onOpenBuild}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/85 px-2.5 py-2 text-xs font-bold text-emerald-300 shadow hover:border-emerald-400"
            >
              <Hammer className="h-4 w-4" />
              <span className="hidden sm:inline">Стройка [B]</span>
            </button>
            <button
              type="button"
              onClick={onOpenClan}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/85 px-2.5 py-2 text-xs font-bold text-sky-300 shadow hover:border-sky-400"
            >
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Клан [G]</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/85 px-2.5 py-2 text-xs font-bold text-slate-300 shadow hover:border-slate-400"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Меню [Esc]</span>
            </button>
          </div>

          {/* Minimap Card */}
          <div
            onClick={onOpenMap}
            className="cursor-pointer overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950/85 p-1.5 shadow-xl backdrop-blur-md hover:border-amber-400/70"
            title="Открыть полную карту мира [M]"
          >
            <canvas ref={minimapRef} className="h-28 w-28 rounded-xl sm:h-32 sm:w-32" />
            <div className="mt-1 flex items-center justify-between px-1 text-[10px] font-bold text-slate-300">
              <span>
                {self.layer === LAYER_MINES ? '⛏️ Шахты' : isNight ? '🌙 Ночь' : '☀️ День'}
              </span>
              <span>
                ({gx},{gy})
              </span>
            </div>
            <div className="flex items-center justify-between px-1 text-[9px] text-slate-400">
              <span>
                {playMode === 'singleplayer'
                  ? '🧭 Одиночный'
                  : connStatus === 'connected'
                  ? `🟢 Онлайн: ${snapshot.onlineCount}`
                  : '🔄 Сеть...'}
              </span>
              {playMode === 'online' && <span>{pingMs}ms</span>}
            </div>
          </div>
        </div>
      </div>

      {/* CONTEXTUAL INTERACTION PROMPT */}
      {nearbyPrompt && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2" data-ui-panel="true">
          <button
            type="button"
            onClick={onInteract}
            className="animate-bounce rounded-full border border-amber-400/80 bg-slate-950/90 px-4 py-1.5 text-xs font-extrabold text-amber-300 shadow-lg backdrop-blur-md hover:bg-amber-500 hover:text-slate-950"
          >
            {nearbyPrompt}
          </button>
        </div>
      )}

      {/* BOTTOM CENTER: HOTBAR [1..9] + OFFHAND SLOT [F] (SHIELD / TOTEM OF UNDYING) */}
      <div
        data-ui-panel="true"
        className="pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/85 p-1.5 shadow-2xl backdrop-blur-md"
      >
        {/* Dedicated Offhand Slot (Shield / Totem of Undying!) */}
        <button
          type="button"
          onClick={onSwapOffhand}
          title="Левая рука (Щит / Тотем Бессмертия) — нажмите [F] для быстрой смены с выбранным слотом"
          className="relative flex h-11 w-11 flex-col items-center justify-center rounded-xl border-2 border-yellow-500/70 bg-slate-900/95 transition hover:border-yellow-300 sm:h-12 sm:w-12"
        >
          <span className="absolute left-1 top-0.5 text-[8px] font-black text-yellow-400">F</span>
          {offhandDef ? (
            <>
              <span className="text-xl">{offhandDef.icon}</span>
              {self.equipment.offhand && self.equipment.offhand.count > 1 && (
                <span className="absolute bottom-0.5 right-1 text-[10px] font-bold text-white">
                  {self.equipment.offhand.count}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs opacity-35">🛡️</span>
          )}
        </button>

        <div className="h-8 w-px bg-slate-700/80" />

        {/* 9 Hotbar Slots */}
        <div className="flex items-center gap-1">
          {self.inventory.slice(0, 9).map((slot, idx) => {
            const def = slot ? ITEMS[slot.itemId] : null;
            const selected = activeSlot === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSlot(idx)}
                className={`relative flex h-11 w-10 flex-col items-center justify-center rounded-xl border transition sm:h-12 sm:w-12 ${
                  selected
                    ? 'scale-105 border-amber-400 bg-amber-500/20 shadow-md ring-1 ring-amber-400'
                    : 'border-slate-700/80 bg-slate-900/85 hover:border-slate-500'
                }`}
              >
                <span className="absolute left-1 top-0.5 text-[8px] font-bold text-slate-400">
                  {idx + 1}
                </span>
                {def && (
                  <>
                    <span className="text-lg sm:text-xl">{def.icon}</span>
                    {slot && slot.count > 1 && (
                      <span className="absolute bottom-0.5 right-1 text-[10px] font-bold text-white">
                        {slot.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* Map shortcut on mobile */}
        <button
          type="button"
          onClick={onOpenMap}
          className="flex h-11 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-amber-300 hover:border-amber-400 sm:hidden"
        >
          <MapIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
