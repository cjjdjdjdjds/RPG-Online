import React, { useEffect, useMemo, useRef } from 'react';
import { Backpack, Hammer, Map as MapIcon, Settings, Users } from 'lucide-react';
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

export const HUD: React.FC<HUDProps> = ({
  snapshot,
  playMode,
  inputMode,
  activeSlot,
  pingMs,
  seed,
  connStatus,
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

  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 96;
    canvas.width = size;
    canvas.height = size;

    const viewSpan = 1600;
    const minX = self.x - viewSpan / 2;
    const minY = self.y - viewSpan / 2;

    const palette: Record<string, string> = {
      meadow: '#4a7342',
      forest: '#375933',
      quarry: '#6d665d',
      snow: '#d6dde3',
      ashlands: '#433d3f',
      cavern: '#2b2a29',
    };

    const step = 8;
    for (let px = 0; px < size; px += step) {
      for (let py = 0; py < size; py += step) {
        const wx = minX + (px / size) * viewSpan;
        const wy = minY + (py / size) * viewSpan;
        if (wx < 0 || wy < 0 || wx > WORLD_SIZE || wy > WORLD_SIZE) {
          ctx.fillStyle = '#1c1e22';
        } else {
          const b = getBiomeAt(wx, wy, self.layer, seed);
          ctx.fillStyle = palette[b] || '#4a7342';
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    for (const lm of snapshot.landmarks) {
      const mx = ((lm.x - minX) / viewSpan) * size;
      const my = ((lm.y - minY) / viewSpan) * size;
      if (mx < 4 || my < 4 || mx > size - 4 || my > size - 4) continue;
      ctx.fillStyle =
        lm.kind === 'mine'
          ? '#e0b84c'
          : lm.kind === 'bandit_base'
          ? '#c95555'
          : '#d6c7a9';
      ctx.beginPath();
      ctx.arc(mx, my, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of snapshot.players) {
      if (p.id === self.id) continue;
      const px = ((p.x - minX) / viewSpan) * size;
      const py = ((p.y - minY) / viewSpan) * size;
      if (px < 2 || py < 2 || px > size - 2 || py > size - 2) continue;
      ctx.fillStyle = self.clanTag && p.clanTag === self.clanTag ? '#6ea8d6' : '#d45b5b';
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [snapshot, self.x, self.y, self.layer, self.clanTag, self.id, seed]);

  const nearbyPrompt = useMemo(() => {
    if (self.altitude > 0.25) return null;
    const keyHint =
      inputMode === 'gamepad' ? '[X]' : inputMode === 'touch' ? '' : '[E] ';
    const heldHammer = self.inventory[activeSlot]?.itemId === 'build_hammer';

    for (const s of snapshot.structures) {
      const d = Math.hypot(s.x - self.x, s.y - self.y);
      if (d > 94) continue;
      if (s.type === 'mine_entrance') return `${keyHint}Спуститься в шахту`;
      if (s.type === 'mine_exit') return `${keyHint}Выйти на поверхность`;
      if (s.type === 'chest' || s.type === 'loot_vault') return `${keyHint}Открыть сундук`;
      if (s.type === 'wood_door' || s.type === 'iron_door')
        return `${keyHint}${s.isOpen ? 'Закрыть' : 'Открыть'} дверь`;
      if (s.type === 'bed' && s.ownerId === self.id) return `${keyHint}Точка возрождения`;
      if (heldHammer && s.ownerId === self.id && !s.indestructible)
        return `${keyHint}Разобрать постройку`;
    }
    return null;
  }, [snapshot.structures, self.x, self.y, self.altitude, self.id, self.inventory, activeSlot, inputMode]);

  const gx = Math.floor(self.x / TILE_SIZE);
  const gy = Math.floor(self.y / TILE_SIZE);
  const offhandDef = self.equipment.offhand ? ITEMS[self.equipment.offhand.itemId] : null;
  const elytraDef = self.equipment.elytra ? ITEMS[self.equipment.elytra.itemId] : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none">
      {/* TOP-LEFT: Clean Status Bars */}
      <div
        className="pointer-events-auto absolute left-2.5 top-2.5 w-48 rounded-xl border border-[#3d434d] bg-[#20242a]/90 p-2.5 shadow-lg sm:w-56"
        data-ui-panel="true"
      >
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-stone-200">
          <span className="truncate">
            {self.clanTag ? `[${self.clanTag}] ` : ''}
            {self.name}
          </span>
          <span className="text-[10px] font-normal text-stone-400">
            {inputMode === 'gamepad' ? 'Геймпад' : inputMode === 'touch' ? 'Сенсор' : 'ПК'}
          </span>
        </div>

        <div className="space-y-1.5">
          <div>
            <div className="mb-0.5 flex justify-between text-[10px] text-stone-300">
              <span>Здоровье</span>
              <span>
                {Math.ceil(self.hp)}/{self.maxHp}
                {self.absorption > 0 ? ` (+${Math.ceil(self.absorption)})` : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded bg-[#14171a]">
              <div
                className="h-full bg-[#b84646] transition-all"
                style={{ width: `${Math.min(100, (self.hp / self.maxHp) * 100)}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <div className="mb-0.5 text-[9px] text-stone-400">Энергия</div>
              <div className="h-1.5 overflow-hidden rounded bg-[#14171a]">
                <div
                  className="h-full bg-[#5a8ab0] transition-all"
                  style={{ width: `${self.stamina}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-0.5 text-[9px] text-stone-400">Сытость</div>
              <div className="h-1.5 overflow-hidden rounded bg-[#14171a]">
                <div
                  className="h-full bg-[#b88044] transition-all"
                  style={{ width: `${self.hunger}%` }}
                />
              </div>
            </div>
          </div>

          {elytraDef && (
            <div className="pt-0.5 text-[10px] font-semibold text-stone-300">
              🪽 {self.altitude > 0.05 ? `Полёт (${Math.round(self.altitude * 100)}%)` : 'Элитры готовы'}
            </div>
          )}
        </div>
      </div>

      {/* TOP-RIGHT: Clean Action Buttons + Compact Minimap */}
      <div
        className="pointer-events-auto absolute right-2.5 top-2.5 flex items-start gap-2"
        data-ui-panel="true"
      >
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={onOpenInventory}
            className="flex items-center gap-1.5 rounded-lg border border-[#3d434d] bg-[#20242a]/90 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#2c313a]"
          >
            <Backpack className="h-3.5 w-3.5 text-[#c9955d]" />
            <span>Крафт</span>
          </button>
          <button
            type="button"
            onClick={onOpenBuild}
            className="flex items-center gap-1.5 rounded-lg border border-[#3d434d] bg-[#20242a]/90 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#2c313a]"
          >
            <Hammer className="h-3.5 w-3.5 text-[#78ad7f]" />
            <span>Стройка</span>
          </button>
          <button
            type="button"
            onClick={onOpenClan}
            className="flex items-center gap-1.5 rounded-lg border border-[#3d434d] bg-[#20242a]/90 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#2c313a]"
          >
            <Users className="h-3.5 w-3.5 text-stone-300" />
            <span>Клан</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-lg border border-[#3d434d] bg-[#20242a]/90 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#2c313a]"
          >
            <Settings className="h-3.5 w-3.5 text-stone-400" />
            <span>Меню</span>
          </button>
        </div>

        <div
          onClick={onOpenMap}
          className="cursor-pointer rounded-xl border border-[#3d434d] bg-[#20242a]/90 p-1.5 shadow-lg hover:border-stone-500"
          title="Карта мира"
        >
          <canvas ref={minimapRef} className="h-20 w-20 rounded-lg sm:h-24 sm:w-24" />
          <div className="mt-1 flex items-center justify-between px-0.5 text-[9px] font-semibold text-stone-300">
            <span>{self.layer === LAYER_MINES ? 'Шахты' : 'Мир'}</span>
            <span>
              {gx},{gy}
            </span>
          </div>
          <div className="flex items-center justify-between px-0.5 text-[9px] text-stone-400">
            <span>
              {playMode === 'singleplayer'
                ? 'Одиночный'
                : connStatus === 'connected'
                ? `Онлайн: ${snapshot.onlineCount}`
                : 'Сеть...'}
            </span>
            {playMode === 'online' && <span>{pingMs}мс</span>}
          </div>
        </div>
      </div>

      {/* CONTEXTUAL INTERACTION BUTTON */}
      {nearbyPrompt && (
        <div
          className="pointer-events-auto absolute bottom-20 left-1/2 -translate-x-1/2"
          data-ui-panel="true"
        >
          <button
            type="button"
            onClick={onInteract}
            className="rounded-lg border border-[#b5834e] bg-[#22262c]/95 px-3.5 py-1.5 text-xs font-bold text-stone-100 shadow-lg hover:bg-[#2f353d]"
          >
            {nearbyPrompt}
          </button>
        </div>
      )}

      {/* BOTTOM HOTBAR [1..9] + LEFT HAND [F] */}
      <div
        data-ui-panel="true"
        className="pointer-events-auto absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-xl border border-[#3d434d] bg-[#20242a]/95 p-1.5 shadow-xl"
      >
        <button
          type="button"
          onClick={onSwapOffhand}
          title="Левая рука (Щит / Тотем)"
          className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-[#8c734b] bg-[#2b2a26] hover:border-[#b59767] sm:h-11 sm:w-11"
        >
          <span className="absolute left-1 top-0 text-[8px] font-bold text-[#d4b483]">F</span>
          {offhandDef ? (
            <>
              <span className="text-lg">{offhandDef.icon}</span>
              {self.equipment.offhand && self.equipment.offhand.count > 1 && (
                <span className="absolute bottom-0 right-1 text-[9px] font-bold text-white">
                  {self.equipment.offhand.count}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs opacity-35">🛡️</span>
          )}
        </button>

        <div className="h-7 w-px bg-[#383e47]" />

        <div className="flex items-center gap-1">
          {self.inventory.slice(0, 9).map((slot, idx) => {
            const def = slot ? ITEMS[slot.itemId] : null;
            const selected = activeSlot === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSlot(idx)}
                className={`relative flex h-10 w-9 items-center justify-center rounded-lg border transition sm:h-11 sm:w-11 ${
                  selected
                    ? 'border-[#c9955d] bg-[#3b332b]'
                    : 'border-[#343a44] bg-[#262b32] hover:border-stone-500'
                }`}
              >
                <span className="absolute left-1 top-0 text-[8px] text-stone-400">
                  {idx + 1}
                </span>
                {def && (
                  <>
                    <span className="text-base sm:text-lg">{def.icon}</span>
                    {slot && slot.count > 1 && (
                      <span className="absolute bottom-0 right-1 text-[9px] font-bold text-stone-100">
                        {slot.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenMap}
          className="flex h-10 w-9 items-center justify-center rounded-lg border border-[#343a44] bg-[#262b32] text-stone-300 sm:hidden"
        >
          <MapIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
