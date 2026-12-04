import React, { useMemo, useState } from 'react';
import { Hammer, Package, Search, X, ArrowLeftRight, Trash2 } from 'lucide-react';
import { ITEMS } from '../../shared/items';
import { RECIPES, RecipeCategory, STATION_NAMES } from '../../shared/recipes';
import { InventorySlot, WorldSnapshot } from '../../shared/types';

interface CraftingModalProps {
  snapshot: WorldSnapshot;
  initialTab?: 'craft' | 'building';
  onCraft: (recipeId: string, mult: number) => void;
  onSwapSlots: (from: number, to: number) => void;
  onEquipSlot: (slotIdx: number) => void;
  onUnequip: (key: 'helmet' | 'armor' | 'elytra' | 'offhand') => void;
  onDropSlot: (slotIdx: number) => void;
  onTransferChest: (fromChest: boolean, slotIdx: number) => void;
  onClose: () => void;
}

const CATEGORY_TABS: { id: RecipeCategory | 'all'; label: string; icon: string }[] = [
  { id: 'all', label: 'Все', icon: '✨' },
  { id: 'tools', label: 'Инструменты', icon: '⛏️' },
  { id: 'weapons', label: 'Оружие PvP', icon: '⚔️' },
  { id: 'defense', label: 'Щиты / Тотем / Элитры', icon: '🛡️' },
  { id: 'building', label: 'Стройка и Приват', icon: '🧱' },
  { id: 'raiding', label: 'Рейд и Снаряды', icon: '💣' },
  { id: 'smelting', label: 'Плавка и Еда', icon: '🔥' },
];

export const CraftingModal: React.FC<CraftingModalProps> = ({
  snapshot,
  initialTab = 'craft',
  onCraft,
  onSwapSlots,
  onEquipSlot,
  onUnequip,
  onDropSlot,
  onTransferChest,
  onClose,
}) => {
  const [category, setCategory] = useState<RecipeCategory | 'all'>(
    initialTab === 'building' ? 'building' : 'all'
  );
  const [search, setSearch] = useState('');
  const [onlyCraftable, setOnlyCraftable] = useState(false);
  const [selectedInvIdx, setSelectedInvIdx] = useState<number | null>(null);

  const self = snapshot.self;
  const openChest = snapshot.openChest;

  const itemTotals = useMemo(() => {
    const map: Record<string, number> = {};
    if (self.equipment.offhand) {
      map[self.equipment.offhand.itemId] =
        (map[self.equipment.offhand.itemId] || 0) + self.equipment.offhand.count;
    }
    for (const s of self.inventory) {
      if (s) map[s.itemId] = (map[s.itemId] || 0) + s.count;
    }
    return map;
  }, [self.inventory, self.equipment.offhand]);

  const filteredRecipes = useMemo(() => {
    return RECIPES.filter((r) => {
      if (category !== 'all' && r.category !== category) return false;
      const resItem = ITEMS[r.resultItemId];
      if (!resItem) return false;
      if (
        search.trim() &&
        !resItem.name.toLowerCase().includes(search.trim().toLowerCase()) &&
        !resItem.description.toLowerCase().includes(search.trim().toLowerCase())
      ) {
        return false;
      }
      if (onlyCraftable) {
        const stationOk = r.station === 'none' || snapshot.nearbyStations.includes(r.station);
        const ingOk = r.ingredients.every((ing) => (itemTotals[ing.itemId] || 0) >= ing.count);
        if (!stationOk || !ingOk) return false;
      }
      return true;
    });
  }, [category, search, onlyCraftable, snapshot.nearbyStations, itemTotals]);

  const handleSlotClick = (idx: number) => {
    if (openChest) {
      onTransferChest(false, idx);
      return;
    }
    if (selectedInvIdx === null) {
      if (self.inventory[idx]) setSelectedInvIdx(idx);
    } else if (selectedInvIdx === idx) {
      setSelectedInvIdx(null);
    } else {
      onSwapSlots(selectedInvIdx, idx);
      setSelectedInvIdx(null);
    }
  };

  const selectedSlot: InventorySlot | null =
    selectedInvIdx !== null ? self.inventory[selectedInvIdx] ?? null : null;
  const selectedDef = selectedSlot ? ITEMS[selectedSlot.itemId] : null;

  const canEquipSelected =
    selectedDef &&
    (['helmet', 'armor', 'elytra', 'shield', 'totem'].includes(selectedDef.category) ||
      selectedDef.id === 'firework_rocket' ||
      selectedDef.id === 'fire_arrow');

  return (
    <div
      data-ui-panel="true"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Hammer className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-extrabold text-white sm:text-lg">
                {openChest ? `Сундук: ${openChest.title}` : 'Снаряжение, Инвентарь и Крафт'}
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {snapshot.nearbyStations.length === 0 ? (
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-400">
                  Рядом: Ручной крафт
                </span>
              ) : (
                snapshot.nearbyStations.map((st) => (
                  <span
                    key={st}
                    className="rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-0.5 font-semibold text-emerald-300"
                  >
                    ✓ {STATION_NAMES[st as keyof typeof STATION_NAMES] || st}
                  </span>
                ))
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body Grid */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
          {/* LEFT: Equipment + Inventory (+ Open Chest if active!) */}
          <div className="space-y-4 lg:col-span-5">
            {/* Equipment Slots */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Экипировка Выжившего
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { key: 'helmet', label: 'Шлем', placeholder: '🪖' },
                    { key: 'armor', label: 'Броня', placeholder: '🥋' },
                    { key: 'elytra', label: 'Элитры', placeholder: '🪽' },
                    { key: 'offhand', label: 'Лев. рука [F]', placeholder: '🛡️/🗿' },
                  ] as const
                ).map((eq) => {
                  const slot = self.equipment[eq.key];
                  const def = slot ? ITEMS[slot.itemId] : null;
                  return (
                    <button
                      key={eq.key}
                      type="button"
                      onClick={() => slot && onUnequip(eq.key)}
                      title={def ? `${def.name} (нажмите, чтобы снять)` : eq.label}
                      className={`flex flex-col items-center justify-center rounded-xl border p-2 transition ${
                        slot
                          ? 'border-amber-400/60 bg-slate-800/90 hover:bg-slate-700'
                          : 'border-dashed border-slate-700 bg-slate-900/60 text-slate-600'
                      }`}
                    >
                      <span className="text-2xl">{def ? def.icon : eq.placeholder}</span>
                      <span className="mt-1 truncate text-[10px] font-bold text-slate-300">
                        {def ? def.name.split(' ')[0] : eq.label}
                      </span>
                      {slot && slot.count > 1 && (
                        <span className="text-[10px] font-bold text-amber-300">x{slot.count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Open Chest Panel (if interacting with a Chest / Vault!) */}
            {openChest && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase text-amber-300">
                    🧰 Содержимое Сундука (нажмите на предмет для переноса)
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {openChest.slots.map((slot, idx) => {
                    const def = slot ? ITEMS[slot.itemId] : null;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => slot && onTransferChest(true, idx)}
                        className="relative flex h-12 flex-col items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/85 hover:border-amber-400"
                      >
                        {def && (
                          <>
                            <span className="text-xl">{def.icon}</span>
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
              </div>
            )}

            {/* Player Inventory (Slots 0..8 = Hotbar, 9..26 = Backpack) */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
                  <Package className="h-3.5 w-3.5 text-amber-400" />
                  {openChest ? 'Ваш Инвентарь (клик -> в сундук)' : 'Инвентарь (клик для перемещения / экипировки)'}
                </span>
              </div>

              <div className="mb-1.5 text-[10px] font-semibold text-amber-400/90">Пояс быстрого доступа [1–9]:</div>
              <div className="grid grid-cols-9 gap-1">
                {self.inventory.slice(0, 9).map((slot, idx) => {
                  const def = slot ? ITEMS[slot.itemId] : null;
                  const isSel = selectedInvIdx === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotClick(idx)}
                      onDoubleClick={() => onEquipSlot(idx)}
                      className={`relative flex h-11 flex-col items-center justify-center rounded-lg border transition ${
                        isSel
                          ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400'
                          : 'border-slate-700 bg-slate-900 hover:border-slate-500'
                      }`}
                    >
                      <span className="absolute left-1 top-0.5 text-[8px] text-slate-500">
                        {idx + 1}
                      </span>
                      {def && (
                        <>
                          <span className="text-lg">{def.icon}</span>
                          {slot && slot.count > 1 && (
                            <span className="absolute bottom-0 right-1 text-[9px] font-bold text-white">
                              {slot.count}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mb-1.5 mt-3 text-[10px] font-semibold text-slate-400">Рюкзак:</div>
              <div className="grid grid-cols-9 gap-1">
                {self.inventory.slice(9, 27).map((slot, i) => {
                  const idx = i + 9;
                  const def = slot ? ITEMS[slot.itemId] : null;
                  const isSel = selectedInvIdx === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotClick(idx)}
                      onDoubleClick={() => onEquipSlot(idx)}
                      className={`relative flex h-11 flex-col items-center justify-center rounded-lg border transition ${
                        isSel
                          ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400'
                          : 'border-slate-800 bg-slate-900/75 hover:border-slate-600'
                      }`}
                    >
                      {def && (
                        <>
                          <span className="text-lg">{def.icon}</span>
                          {slot && slot.count > 1 && (
                            <span className="absolute bottom-0 right-1 text-[9px] font-bold text-white">
                              {slot.count}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Item Action Bar */}
              {selectedDef && selectedInvIdx !== null && !openChest && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <span>{selectedDef.icon}</span>
                      <span>{selectedDef.name}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{selectedDef.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedInvIdx >= 9 && (
                      <button
                        type="button"
                        onClick={() => {
                          onSwapSlots(selectedInvIdx, self.activeSlot);
                          setSelectedInvIdx(null);
                        }}
                        className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        ⚡ В руку
                      </button>
                    )}
                    {canEquipSelected && (
                      <button
                        type="button"
                        onClick={() => {
                          onEquipSlot(selectedInvIdx);
                          setSelectedInvIdx(null);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Экипировать
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onDropSlot(selectedInvIdx);
                        setSelectedInvIdx(null);
                      }}
                      className="flex items-center gap-1 rounded-lg bg-rose-950/80 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Сбросить
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Categorized Crafting System */}
          <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-950/60 p-3 lg:col-span-7">
            {/* Category Pills */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              {CATEGORY_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCategory(t.id)}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    category === t.id
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span>{t.icon}</span>
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* Search & Filter */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск крафта (C4, Тотем, Элитры, Щит, Стена...)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={onlyCraftable}
                  onChange={(e) => setOnlyCraftable(e.target.checked)}
                  className="rounded border-slate-600 accent-amber-500"
                />
                <span>Доступные сейчас</span>
              </label>
            </div>

            {/* Recipe List */}
            <div className="max-h-[430px] flex-1 space-y-2 overflow-y-auto pr-1">
              {filteredRecipes.map((r) => {
                const resItem = ITEMS[r.resultItemId];
                if (!resItem) return null;
                const stationOk = r.station === 'none' || snapshot.nearbyStations.includes(r.station);
                const ingOk = r.ingredients.every((ing) => (itemTotals[ing.itemId] || 0) >= ing.count);
                const canCraft = stationOk && ingOk;

                return (
                  <div
                    key={r.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 transition ${
                      canCraft
                        ? 'border-slate-700 bg-slate-900/90 hover:border-amber-400/60'
                        : 'border-slate-800/70 bg-slate-900/40 opacity-75'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-2xl"
                        style={{ borderColor: resItem.color }}
                      >
                        {resItem.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {resItem.name} {r.resultCount > 1 ? `x${r.resultCount}` : ''}
                          </span>
                          {r.station !== 'none' && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                stationOk
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {STATION_NAMES[r.station]}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">{resItem.description}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {r.ingredients.map((ing) => {
                            const ingDef = ITEMS[ing.itemId];
                            const have = itemTotals[ing.itemId] || 0;
                            const ok = have >= ing.count;
                            return (
                              <span
                                key={ing.itemId}
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                  ok
                                    ? 'bg-slate-800 text-emerald-300'
                                    : 'bg-slate-950 text-rose-400'
                                }`}
                              >
                                <span>{ingDef?.icon}</span>
                                <span>{ingDef?.name}:</span>
                                <span>
                                  {have}/{ing.count}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!canCraft}
                        onClick={() => onCraft(r.id, 1)}
                        className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                      >
                        Создать
                      </button>
                      <button
                        type="button"
                        disabled={!canCraft}
                        onClick={() => onCraft(r.id, 5)}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                        title="Создать до 5 раз"
                      >
                        x5
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
