import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ITEMS } from '../../shared/items';
import { CraftingRecipe, RECIPES, STATION_NAMES } from '../../shared/recipes';
import { InventorySlot, WorldSnapshot } from '../../shared/types';

interface CraftingModalProps {
  snapshot: WorldSnapshot;
  initialTab?: 'craft' | 'building' | 'inventory';
  onCraft: (recipeId: string, mult: number) => void;
  onSwapSlots: (from: number, to: number) => void;
  onEquipSlot: (slotIdx: number) => void;
  onUnequip: (key: 'helmet' | 'armor' | 'elytra' | 'offhand') => void;
  onDropSlot: (slotIdx: number) => void;
  onTransferChest: (fromChest: boolean, slotIdx: number) => void;
  onClose: () => void;
}

type SubCat = 'tools' | 'weapons' | 'defense' | 'base' | 'walls' | 'raid_smelt';

const CRAFT_GROUPS: { id: SubCat; label: string }[] = [
  { id: 'tools', label: 'Инструменты' },
  { id: 'weapons', label: 'Оружие' },
  { id: 'defense', label: 'Броня и Крылья' },
  { id: 'base', label: 'База и Станки' },
  { id: 'walls', label: 'Стены и Двери' },
  { id: 'raid_smelt', label: 'Рейд и Ресурсы' },
];

function belongsToGroup(r: CraftingRecipe, g: SubCat): boolean {
  if (g === 'tools') return r.category === 'tools';
  if (g === 'weapons') return r.category === 'weapons';
  if (g === 'defense') return r.category === 'defense';
  if (g === 'raid_smelt') return r.category === 'raiding' || r.category === 'smelting';
  if (r.category === 'building') {
    const isWallOrTrap =
      r.resultItemId.includes('wall') ||
      r.resultItemId.includes('door') ||
      r.resultItemId.includes('roof') ||
      r.resultItemId.includes('floor') ||
      r.resultItemId.includes('trap') ||
      r.resultItemId.includes('turret');
    return g === 'walls' ? isWallOrTrap : !isWallOrTrap;
  }
  return false;
}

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
  const openChest = snapshot.openChest;
  const [section, setSection] = useState<'inventory' | 'craft'>(
    openChest || initialTab === 'inventory' ? 'inventory' : 'craft'
  );
  const [group, setGroup] = useState<SubCat>(
    initialTab === 'building' ? 'base' : 'tools'
  );
  const [selectedInvIdx, setSelectedInvIdx] = useState<number | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('');

  useEffect(() => {
    if (openChest) setSection('inventory');
  }, [openChest]);

  const self = snapshot.self;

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

  const groupRecipes = useMemo(
    () => RECIPES.filter((r) => belongsToGroup(r, group)),
    [group]
  );

  useEffect(() => {
    if (groupRecipes.length > 0 && !groupRecipes.some((r) => r.id === selectedRecipeId)) {
      setSelectedRecipeId(groupRecipes[0].id);
    }
  }, [groupRecipes, selectedRecipeId]);

  const activeRecipe =
    groupRecipes.find((r) => r.id === selectedRecipeId) || groupRecipes[0] || null;
  const activeRecipeItem = activeRecipe ? ITEMS[activeRecipe.resultItemId] : null;
  const activeStationOk =
    activeRecipe
      ? activeRecipe.station === 'none' || snapshot.nearbyStations.includes(activeRecipe.station)
      : false;
  const activeIngOk = activeRecipe
    ? activeRecipe.ingredients.every((ing) => (itemTotals[ing.itemId] || 0) >= ing.count)
    : false;
  const canCraftActive = activeStationOk && activeIngOk;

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
      className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden bg-black/65 p-2"
    >
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#424852] bg-[#22262c] text-stone-100 shadow-2xl">
        {/* Top Bar: Mode Switcher + Close */}
        <div className="flex items-center justify-between border-b border-[#343942] bg-[#1c1f24] px-3 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSection('inventory')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                section === 'inventory'
                  ? 'bg-[#467a4d] text-white'
                  : 'bg-[#2b3038] text-stone-300 hover:bg-[#353b45]'
              }`}
            >
              {openChest ? `Сундук и Рюкзак` : 'Рюкзак и Броня'}
            </button>
            <button
              type="button"
              onClick={() => setSection('craft')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                section === 'craft'
                  ? 'bg-[#467a4d] text-white'
                  : 'bg-[#2b3038] text-stone-300 hover:bg-[#353b45]'
              }`}
            >
              Крафт предметов
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2b3038] p-1.5 text-stone-300 hover:bg-[#3a404a] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* SECTION 1: INVENTORY & CHEST (Zero Scroll!) */}
        {section === 'inventory' && (
          <div className="flex flex-col gap-2.5 p-3">
            {/* Equipment Row (compact if chest is not open, or always 1 compact row) */}
            {!openChest && (
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { key: 'helmet', label: 'Шлем', placeholder: '🪖' },
                    { key: 'armor', label: 'Броня', placeholder: '🥋' },
                    { key: 'elytra', label: 'Элитры', placeholder: '🪽' },
                    { key: 'offhand', label: 'Лев. рука [F]', placeholder: '🛡️' },
                  ] as const
                ).map((eq) => {
                  const slot = self.equipment[eq.key];
                  const def = slot ? ITEMS[slot.itemId] : null;
                  return (
                    <button
                      key={eq.key}
                      type="button"
                      onClick={() => slot && onUnequip(eq.key)}
                      className={`flex h-12 items-center gap-2 rounded-lg border px-2 text-left transition ${
                        slot
                          ? 'border-[#6b7480] bg-[#2f353d] hover:bg-[#39404a]'
                          : 'border-[#363c45] bg-[#1d2025] text-stone-500'
                      }`}
                    >
                      <span className="text-lg">{def ? def.icon : eq.placeholder}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-semibold text-stone-200">
                          {def ? def.name : eq.label}
                        </div>
                        {slot && (
                          <div className="text-[9px] text-stone-400">Нажмите — снять</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Open Chest Grid (9x2 = 18 slots) */}
            {openChest && (
              <div className="rounded-lg border border-[#4a515c] bg-[#1b1e23] p-2">
                <div className="mb-1 text-[11px] font-semibold text-stone-300">
                  {openChest.title} — нажмите на предмет, чтобы забрать:
                </div>
                <div className="grid grid-cols-9 gap-1">
                  {openChest.slots.map((slot, idx) => {
                    const def = slot ? ITEMS[slot.itemId] : null;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => slot && onTransferChest(true, idx)}
                        className="relative flex h-9 items-center justify-center rounded border border-[#3a404a] bg-[#262b32] hover:border-stone-400 sm:h-10"
                      >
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
              </div>
            )}

            {/* 27-Slot Player Inventory (9x3 compact grid) */}
            <div className="rounded-lg border border-[#383e47] bg-[#1b1e23] p-2">
              <div className="mb-1 text-[11px] text-stone-400">
                {openChest
                  ? 'Ваш инвентарь (нажмите на предмет, чтобы положить в сундук):'
                  : 'Верхний ряд [1–9] — быстрый пояс, ниже — рюкзак:'}
              </div>
              <div className="grid grid-cols-9 gap-1">
                {self.inventory.map((slot, idx) => {
                  const def = slot ? ITEMS[slot.itemId] : null;
                  const isSel = selectedInvIdx === idx;
                  const isHotbar = idx < 9;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotClick(idx)}
                      onDoubleClick={() => onEquipSlot(idx)}
                      className={`relative flex h-9 items-center justify-center rounded border transition sm:h-11 ${
                        isSel
                          ? 'border-[#b5834e] bg-[#4a3b2c]'
                          : isHotbar
                          ? 'border-[#4b5361] bg-[#2a3038] hover:border-stone-400'
                          : 'border-[#343a44] bg-[#22262d] hover:border-stone-500'
                      }`}
                    >
                      {isHotbar && (
                        <span className="absolute left-1 top-0 text-[8px] text-stone-400">
                          {idx + 1}
                        </span>
                      )}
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
            </div>

            {/* Fixed Bottom Item Bar */}
            {!openChest && (
              <div className="flex h-12 items-center justify-between gap-2 rounded-lg border border-[#383e47] bg-[#1c1f24] px-3">
                {selectedDef && selectedInvIdx !== null ? (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-stone-100">
                        {selectedDef.icon} {selectedDef.name}
                      </div>
                      <div className="truncate text-[10px] text-stone-400">
                        {selectedDef.description}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {selectedInvIdx >= 9 && (
                        <button
                          type="button"
                          onClick={() => {
                            onSwapSlots(selectedInvIdx, self.activeSlot);
                            setSelectedInvIdx(null);
                          }}
                          className="rounded bg-[#9e6b3b] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#b37b46]"
                        >
                          В руку
                        </button>
                      )}
                      {canEquipSelected && (
                        <button
                          type="button"
                          onClick={() => {
                            onEquipSlot(selectedInvIdx);
                            setSelectedInvIdx(null);
                          }}
                          className="rounded bg-[#467a4d] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#528c5a]"
                        >
                          Надеть
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onDropSlot(selectedInvIdx);
                          setSelectedInvIdx(null);
                        }}
                        className="rounded bg-[#7c3a3a] px-2 py-1 text-[11px] font-semibold text-stone-100 hover:bg-[#944646]"
                      >
                        Выбросить
                      </button>
                    </div>
                  </>
                ) : (
                  <span className="text-xs text-stone-400">
                    Выберите предмет в ячейке, чтобы переместить, надеть или выбросить.
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: COMPACT GRID CRAFTING (Zero Scroll — Everything Fits!) */}
        {section === 'craft' && (
          <div className="flex flex-col gap-2.5 p-3">
            {/* 6 Compact Category Tabs */}
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
              {CRAFT_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  className={`truncate rounded-md px-2 py-1.5 text-[11px] font-bold transition ${
                    group === g.id
                      ? 'bg-[#9e6b3b] text-white'
                      : 'bg-[#2b3038] text-stone-300 hover:bg-[#353b45]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {/* Compact Recipe Icon Grid (8 cols on sm, 6 cols on mobile — max 16 items = 2–3 short rows, NO scroll!) */}
            <div className="grid grid-cols-6 gap-1.5 rounded-lg border border-[#383e47] bg-[#1b1e23] p-2 sm:grid-cols-8">
              {groupRecipes.map((r) => {
                const resItem = ITEMS[r.resultItemId];
                if (!resItem) return null;
                const stOk = r.station === 'none' || snapshot.nearbyStations.includes(r.station);
                const ingOk = r.ingredients.every((ing) => (itemTotals[ing.itemId] || 0) >= ing.count);
                const ready = stOk && ingOk;
                const isSelected = activeRecipe?.id === r.id;

                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRecipeId(r.id)}
                    className={`relative flex h-11 flex-col items-center justify-center rounded-lg border transition sm:h-12 ${
                      isSelected
                        ? 'border-[#d49b63] bg-[#3d3329]'
                        : ready
                        ? 'border-[#4a6b4f] bg-[#253028] hover:border-[#66946d]'
                        : 'border-[#323740] bg-[#22262c] opacity-65 hover:opacity-95'
                    }`}
                  >
                    <span className="text-lg sm:text-xl">{resItem.icon}</span>
                    {r.resultCount > 1 && (
                      <span className="absolute bottom-0 right-1 text-[9px] font-bold text-stone-200">
                        x{r.resultCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Recipe Details + Craft Button (Fixed Box, No Scroll!) */}
            {activeRecipe && activeRecipeItem && (
              <div className="flex flex-col justify-between gap-2 rounded-lg border border-[#3d444f] bg-[#1c1f24] p-2.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">
                      {activeRecipeItem.icon} {activeRecipeItem.name}
                      {activeRecipe.resultCount > 1 ? ` (x${activeRecipe.resultCount})` : ''}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        activeStationOk
                          ? 'bg-[#2c4230] text-[#a7d4ae]'
                          : 'bg-[#4a2b2b] text-[#e3a6a6]'
                      }`}
                    >
                      {STATION_NAMES[activeRecipe.station]}
                    </span>
                  </div>

                  <p className="mt-0.5 truncate text-[11px] text-stone-400">
                    {activeRecipeItem.description}
                  </p>

                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeRecipe.ingredients.map((ing) => {
                      const def = ITEMS[ing.itemId];
                      const have = itemTotals[ing.itemId] || 0;
                      const ok = have >= ing.count;
                      return (
                        <span
                          key={ing.itemId}
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            ok
                              ? 'bg-[#2a332c] text-[#b4dbb9]'
                              : 'bg-[#362626] text-[#dea4a4]'
                          }`}
                        >
                          {def?.icon} {def?.name}: {have}/{ing.count}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canCraftActive}
                    onClick={() => onCraft(activeRecipe.id, 1)}
                    className="flex-1 rounded-lg bg-[#467a4d] px-4 py-2 text-xs font-bold text-white hover:bg-[#528c5a] disabled:cursor-not-allowed disabled:bg-[#2e333b] disabled:text-stone-500 sm:flex-none"
                  >
                    Создать
                  </button>
                  <button
                    type="button"
                    disabled={!canCraftActive}
                    onClick={() => onCraft(activeRecipe.id, 5)}
                    className="rounded-lg bg-[#323842] px-2.5 py-2 text-xs font-bold text-stone-200 hover:bg-[#3d4450] disabled:opacity-40"
                  >
                    x5
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
