import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  KeyRound,
  Lock,
  Music,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Store,
  Trash2,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CloudSyncStatus } from '../services/cloudStorage';
import {
  CHICKEN_FEED_RECIPE,
  FEED_MILL_FAST_MS,
  FEED_MILL_STANDARD_MS,
  GameState,
  ITEM_NAMES,
  ITEM_SELL_PRICE,
  ItemId,
  MAX_CHICKENS_PER_COOP,
  ProductType,
  RECIPE_DEFS,
  SAW_BUY_PRICE,
  SHOP_ITEMS,
  ShopCategory,
  ShopItemDefinition,
  VILLAGER_PROFILES,
  formatTimerSeconds,
  getBarnCount,
  getSiloCount,
} from '../types/game';
import {
  BARN_PANEL_BG_URL,
  BakeryIcon,
  BreadIcon,
  CANCEL_BTN_URL,
  ChickenCoopIcon,
  ChickenFeedIcon,
  ChickenIcon,
  CoinIcon,
  CornIcon,
  CornbreadIcon,
  FeedMillIcon,
  ItemIcon,
  LeafyTreeIcon,
  OrderBoardIcon,
  PlotIcon,
  SawIcon,
  ShopIcon,
  StarLevelIcon,
  WheatIcon,
} from './FarmIcons';

/* ---------------- Shared Wooden Modal Frame ---------------- */
const FarmModalFrame: React.FC<{
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ title, subtitle, icon, onClose, children, maxWidthClass = 'max-w-[700px]' }) => (
  <div
    className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-2.5 sm:p-4"
    onPointerDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      className={`relative w-full ${maxWidthClass} max-h-[88dvh] flex flex-col rounded-3xl bg-[#FFF8E3] border-[4px] border-[#784214] shadow-[0_16px_38px_rgba(32,14,2,0.55)] overflow-hidden`}
    >
      {/* Timber Header Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-gradient-to-b from-[#C87B35] to-[#9E571C] border-b-[3px] border-[#6A360D]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FFF6DA] border-2 border-[#6A360D] flex items-center justify-center shrink-0 shadow-inner">
            {icon}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[18px] sm:text-[20px] font-bold text-white text-outline-brown leading-tight truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] sm:text-[12px] font-bold text-[#FFE8B3] leading-tight truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="game-btn w-11 h-11 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <img
            src={CANCEL_BTN_URL}
            alt="Close"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-full h-full object-contain drop-shadow-[0_3px_5px_rgba(32,14,2,0.45)] pointer-events-none select-none"
          />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto farm-scroll p-3 sm:p-4">{children}</div>
    </div>
  </div>
);

/* ---------------- Authentic Hay Day Storage Panel (Image 2 Frame + Image 3 Cancel Button) ---------------- */
const HayDayStoragePanel: React.FC<{
  titleLabel: string;
  used: number;
  capacity: number;
  items: ItemId[];
  state: GameState;
  upgradeCost: number;
  upgradeTarget: 'barn' | 'silo';
  onSellItem: (itemId: ItemId, qty: number) => void;
  onUpgradeStorage: (target: 'silo' | 'barn') => void;
  onClose: () => void;
}> = ({
  titleLabel,
  used,
  capacity,
  items,
  state,
  upgradeCost,
  upgradeTarget,
  onSellItem,
  onUpgradeStorage,
  onClose,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<ItemId | null>(() => {
    const firstWithStock = items.find((id) => state.inventory[id] > 0);
    return firstWithStock ?? items[0] ?? null;
  });

  const fillRatio = Math.min(1, capacity > 0 ? used / capacity : 0);
  const filteredItems = items.filter((id) =>
    ITEM_NAMES[id].toLowerCase().includes(query.trim().toLowerCase())
  );

  const activeItem =
    selectedItem && items.includes(selectedItem) ? selectedItem : items[0] ?? null;
  const activeQty = activeItem ? state.inventory[activeItem] : 0;
  const activePrice = activeItem ? ITEM_SELL_PRICE[activeItem] : 0;
  const canUpgrade = state.coins >= upgradeCost;

  // Needle position along the top curved capacity gauge (24% -> 74% across panel width)
  const gaugeMarkerLeftPct = 25 + fillRatio * 48;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Fixed-Aspect Wrapper locked exactly to the 1179x1334 Hay Day panel PNG */}
      <div
        className="relative select-none"
        style={{
          aspectRatio: '1179 / 1334',
          height: 'min(93dvh, 610px)',
          maxWidth: '94vw',
        }}
      >
        {/* Background Empty Storage Panel Frame (2nd Image) */}
        <img
          src={BARN_PANEL_BG_URL}
          alt={`${titleLabel} Panel`}
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-contain pointer-events-none drop-shadow-[0_18px_36px_rgba(20,10,2,0.58)]"
        />

        {/* Top Capacity Gauge "Max" label + live fill indicator dot */}
        <div className="pointer-events-none absolute top-[2.5%] left-[23%] right-[24%] h-[5.2%] flex items-center">
          <span
            className="absolute top-[52%] -translate-x-1/2 -translate-y-1/2 w-[2.8%] aspect-square rounded-full bg-[#3D1D06] border-[2px] border-[#FFF7CC] shadow-sm transition-all duration-300"
            style={{ left: `${((gaugeMarkerLeftPct - 23) / 53) * 100}%` }}
          />
          <span className="ml-auto mr-[6.5%] font-display text-[clamp(9px,1.9vh,13px)] font-bold text-[#FFF9E6] text-outline-dark tracking-wide">
            Max
          </span>
        </div>

        {/* Wooden Plank Header Bar: Search Magnifier (Left) + Title & Count (Center) */}
        <div className="absolute top-[7.8%] left-[9%] right-[13.5%] h-[9.2%] flex items-center gap-2 px-[2%]">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              if (searchOpen) setQuery('');
            }}
            aria-label="Search stored items"
            title="Search items"
            className="game-btn shrink-0 w-[9.5%] aspect-square rounded-full bg-gradient-to-b from-[#FFE66D] to-[#F09A12] border-[2.5px] border-[#FFF7D6] shadow-[0_3px_6px_rgba(62,28,6,0.45)] flex items-center justify-center text-[#5A2906] cursor-pointer"
          >
            <Search className="w-[58%] h-[58%] stroke-[2.8]" />
          </button>

          <div className="flex-1 text-center pr-[4%]">
            <h2 className="font-display text-[clamp(13px,2.85vh,22px)] font-bold tracking-[0.02em] text-white text-outline-dark uppercase leading-none whitespace-nowrap">
              {titleLabel}: <span className="tabular-nums">{used}/{capacity}</span>
            </h2>
          </div>
        </div>

        {/* Glossy Yellow-and-Red Circular Cancel Button (3rd Image) overlapping right edge */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close storage panel"
          className="game-btn absolute top-[10.8%] right-[1.2%] w-[13.5%] aspect-square z-20 cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded-full"
        >
          <img
            src={CANCEL_BTN_URL}
            alt="Cancel"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-full h-full object-contain drop-shadow-[0_4px_8px_rgba(40,18,2,0.5)] pointer-events-none select-none"
          />
        </button>

        {/* Cream Inner Content Area: Search bar (optional) + 3-Column Hay Day Item Grid */}
        <div className="absolute top-[19.8%] bottom-[19.4%] left-[13.2%] right-[13.2%] flex flex-col overflow-hidden px-[2.5%] py-[2%]">
          {searchOpen && (
            <div className="mb-2 flex items-center gap-1.5 rounded-xl bg-white/90 border-2 border-[#D4A657] px-2.5 py-1 shadow-inner shrink-0">
              <Search className="w-3.5 h-3.5 text-[#8A5A2B] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter items..."
                autoFocus
                className="w-full bg-transparent text-[clamp(11px,2vh,13px)] font-bold text-[#4E280A] placeholder:text-[#A38152] outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-[#8A5A2B] hover:text-[#4E280A] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* 3-Column Hay Day Item Grid */}
          <div className="flex-1 overflow-y-auto farm-scroll pr-0.5">
            {filteredItems.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center text-[clamp(11px,2.1vh,14px)] font-extrabold text-[#9A7440]">
                No matching items found
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-x-[3%] gap-y-[6%] pt-[2%]">
                {filteredItems.map((itemId) => {
                  const qty = state.inventory[itemId];
                  const price = ITEM_SELL_PRICE[itemId];
                  const isSelected = activeItem === itemId;
                  return (
                    <button
                      key={itemId}
                      type="button"
                      onClick={() => setSelectedItem(itemId)}
                      className={`group relative flex flex-col items-center justify-center rounded-2xl p-[8%] transition-transform active:scale-95 cursor-pointer ${
                        isSelected
                          ? 'bg-[#FFEBA6]/80 ring-[2.5px] ring-[#E08E1B] shadow-sm'
                          : 'hover:bg-[#F7E9C4]/65'
                      }`}
                    >
                      <div className="relative w-full aspect-square max-w-[78px] flex items-center justify-center">
                        <ItemIcon
                          itemId={itemId}
                          className={`w-[82%] h-[82%] transition-opacity ${
                            qty === 0 ? 'opacity-45 grayscale-[30%]' : 'opacity-100'
                          }`}
                        />
                        {/* Crisp Hay Day white-with-dark-outline quantity number */}
                        <span className="absolute -bottom-[4%] -right-[4%] font-display text-[clamp(15px,3.2vh,24px)] font-bold text-white text-outline-dark leading-none tabular-nums">
                          {qty}
                        </span>
                      </div>
                      <span className="mt-[4%] text-[clamp(10px,1.85vh,12px)] font-extrabold text-[#5E320C] leading-tight text-center truncate w-full">
                        {ITEM_NAMES[itemId]}
                      </span>
                      <span className="flex items-center gap-0.5 text-[clamp(9px,1.6vh,11px)] font-bold text-[#8E5B24] tabular-nums">
                        <CoinIcon className="w-3 h-3" />
                        {price}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Subtle Selected Item Footer Hint inside cream box */}
          {activeItem && (
            <div className="mt-1 pt-1 border-t border-[#E6D19E]/80 flex items-center justify-between text-[clamp(10px,1.8vh,12px)] font-extrabold text-[#6E3E14] shrink-0">
              <span className="truncate">
                Selected: <span className="text-[#4B2306]">{ITEM_NAMES[activeItem]}</span>
              </span>
              <span className="tabular-nums shrink-0 ml-2">
                {activeQty > 0 ? `In stock: ${activeQty}` : 'Out of stock'}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Left Glossy Purple Button Overlay (Quick Sell Selected Item) */}
        <button
          type="button"
          disabled={!activeItem || activeQty <= 0}
          onClick={() => {
            if (activeItem && activeQty > 0) onSellItem(activeItem, 1);
          }}
          className={`game-btn absolute bottom-[6.4%] left-[12.2%] w-[36.2%] h-[10.5%] rounded-full flex flex-col items-center justify-center px-2 leading-tight cursor-pointer ${
            activeItem && activeQty > 0
              ? 'opacity-100'
              : 'opacity-60 cursor-not-allowed'
          }`}
        >
          <span className="font-display text-[clamp(11px,2.2vh,15px)] font-bold text-white text-outline-dark uppercase tracking-wide leading-none">
            {activeItem && activeQty > 0 ? `Sell 1 ${ITEM_NAMES[activeItem]}` : 'Sell Item'}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-[clamp(9px,1.7vh,12px)] font-extrabold text-[#FFF3BF] leading-none tabular-nums">
            {activeItem && activeQty > 0 ? (
              <>
                <CoinIcon className="w-3.5 h-3.5" />
                <span>+{activePrice} Coins</span>
              </>
            ) : (
              <span>Tap stocked item</span>
            )}
          </span>
        </button>

        {/* Bottom Right Glossy Yellow Button Overlay (INCREASE STORAGE) */}
        <button
          type="button"
          disabled={!canUpgrade}
          onClick={() => onUpgradeStorage(upgradeTarget)}
          className={`game-btn absolute bottom-[6.4%] left-[49.6%] w-[37.4%] h-[10.5%] rounded-full flex flex-col items-center justify-center px-2 leading-tight cursor-pointer ${
            canUpgrade ? 'opacity-100' : 'opacity-65 cursor-not-allowed'
          }`}
        >
          <span className="font-display text-[clamp(11px,2.15vh,15px)] font-bold text-white text-outline-dark uppercase tracking-wide leading-none whitespace-nowrap">
            Increase Storage
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-[clamp(9px,1.7vh,12px)] font-extrabold text-[#4E2402] leading-none tabular-nums">
            <span>+15</span>
            <CoinIcon className="w-3.5 h-3.5" />
            <span>{upgradeCost}</span>
          </span>
        </button>
      </div>
    </div>
  );
};

/* ---------------- 1A. Barn Storage Modal (Bakery Goods, Chicken Feed & Fresh Eggs) ---------------- */
export const BarnStorageModal: React.FC<{
  state: GameState;
  onSellItem: (itemId: ItemId, qty: number) => void;
  onUpgradeStorage: (target: 'silo' | 'barn') => void;
  onClose: () => void;
}> = ({ state, onSellItem, onUpgradeStorage, onClose }) => {
  const barnUsed = getBarnCount(state.inventory);
  const barnUpgradeCost = 55 + Math.max(0, state.barnCapacity - 50) * 3;
  const barnItems: ItemId[] = ['saw', 'egg', 'chicken_feed', 'bread', 'cornbread'];

  return (
    <HayDayStoragePanel
      titleLabel="Barn Storage"
      used={barnUsed}
      capacity={state.barnCapacity}
      items={barnItems}
      state={state}
      upgradeCost={barnUpgradeCost}
      upgradeTarget="barn"
      onSellItem={onSellItem}
      onUpgradeStorage={onUpgradeStorage}
      onClose={onClose}
    />
  );
};

/* ---------------- 1B. Grain Silo Modal (Wheat & Corn Crops Only) ---------------- */
export const SiloStorageModal: React.FC<{
  state: GameState;
  onSellItem: (itemId: ItemId, qty: number) => void;
  onUpgradeStorage: (target: 'silo' | 'barn') => void;
  onClose: () => void;
}> = ({ state, onSellItem, onUpgradeStorage, onClose }) => {
  const siloUsed = getSiloCount(state.inventory);
  const siloUpgradeCost = 45 + Math.max(0, state.siloCapacity - 40) * 2;
  const cropItems: ItemId[] = ['wheat', 'corn'];

  return (
    <HayDayStoragePanel
      titleLabel="Silo Storage"
      used={siloUsed}
      capacity={state.siloCapacity}
      items={cropItems}
      state={state}
      upgradeCost={siloUpgradeCost}
      upgradeTarget="silo"
      onSellItem={onSellItem}
      onUpgradeStorage={onUpgradeStorage}
      onClose={onClose}
    />
  );
};

/* ---------------- 2. Bakery Production Modal ---------------- */
export const BakeryModal: React.FC<{
  state: GameState;
  now: number;
  onStartBake: (recipe: ProductType) => void;
  onCollectBakery: () => void;
  onClose: () => void;
}> = ({ state, now, onStartBake, onCollectBakery, onClose }) => {
  const activeJob = state.bakeryQueue[0] ?? null;
  const bakeProgress = activeJob
    ? Math.min(1, Math.max(0, (now - activeJob.startedAt) / activeJob.durationMs))
    : 0;
  const secsLeft = activeJob
    ? Math.max(0, Math.ceil((activeJob.durationMs - (now - activeJob.startedAt)) / 1000))
    : 0;

  const recipes: ProductType[] = ['bread', 'cornbread'];

  return (
    <FarmModalFrame
      title="Country Bakery"
      subtitle="Turn harvested Wheat and Corn into warm village favorites"
      icon={<BakeryIcon className="w-7 h-7" />}
      onClose={onClose}
      maxWidthClass="max-w-[640px]"
    >
      {/* Active Oven Queue & Ready Tray */}
      <div className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-[15px] font-bold text-[#5C2E0B]">
              Brick Oven Queue
            </span>
            <span className="text-[12px] font-bold text-[#8A5A2B] tabular-nums">
              {state.bakeryQueue.length} / 3 slots
            </span>
          </div>

          {state.bakeryReady.length > 0 && (
            <button
              type="button"
              onClick={onCollectBakery}
              className="game-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-[#FFE66D] to-[#F2A618] border-2 border-[#854D05] text-[#4E2403] text-[12px] font-extrabold whitespace-nowrap cursor-pointer shadow-sm"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Collect {state.bakeryReady.length} Ready!</span>
            </button>
          )}
        </div>

        {/* 3 Oven Queue Slots */}
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const job = state.bakeryQueue[slotIdx];
            const isActive = slotIdx === 0 && !!job;
            return (
              <div
                key={slotIdx}
                className={`rounded-xl border-2 px-2.5 py-2 flex items-center gap-2 min-h-[56px] ${
                  isActive
                    ? 'bg-[#FFF3CC] border-[#D98218]'
                    : job
                    ? 'bg-[#FAF2DE] border-[#D4B47B]'
                    : 'bg-[#F5ECD4]/70 border-dashed border-[#C9AF82]'
                }`}
              >
                {job ? (
                  <>
                    <ItemIcon itemId={job.recipe} className="w-7 h-7 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-extrabold text-[#4E280A] truncate">
                        {RECIPE_DEFS[job.recipe].name}
                      </div>
                      {isActive ? (
                        <div className="mt-1">
                          <div className="w-full h-2 rounded-full bg-[#E6C78E] overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#FF9F2E] to-[#F06518]"
                              style={{ width: `${bakeProgress * 100}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-[#8A4D10] tabular-nums">
                            {secsLeft}s left
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] font-bold text-[#8A5A2B]">Queued</span>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="w-full text-center text-[11px] font-bold text-[#A68B60]">
                    Empty Slot
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Recipes Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {recipes.map((recipeId) => {
          const def = RECIPE_DEFS[recipeId];
          const unlocked = state.level >= def.unlockLevel;
          const hasIngredients = def.ingredients.every(
            (ing) => state.inventory[ing.itemId] >= ing.qty
          );
          const queueFull = state.bakeryQueue.length >= 3;
          const canBake = unlocked && hasIngredients && !queueFull;

          return (
            <div
              key={recipeId}
              className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF1C2] border-2 border-[#D4A44C] flex items-center justify-center shrink-0">
                  {recipeId === 'bread' ? (
                    <BreadIcon className="w-9 h-9" />
                  ) : (
                    <CornbreadIcon className="w-9 h-9" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="font-display text-[15px] font-bold text-[#4E280A] truncate">
                      {def.name}
                    </h3>
                    <span className="text-[11px] font-extrabold text-[#2B8A3E] whitespace-nowrap tabular-nums">
                      +{def.xp} XP
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-[#8A5A2B] tabular-nums">
                    Bake time: {def.durationMs / 1000}s · In Barn: {state.inventory[recipeId]}
                  </div>
                  {/* Ingredients */}
                  <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                    {def.ingredients.map((ing) => {
                      const have = state.inventory[ing.itemId];
                      const ok = have >= ing.qty;
                      return (
                        <div
                          key={ing.itemId}
                          className="flex items-center gap-1 text-[12px] font-extrabold tabular-nums"
                        >
                          <ItemIcon itemId={ing.itemId} className="w-5 h-5" />
                          <span className={ok ? 'text-[#267A2E]' : 'text-[#C92A2A]'}>
                            {have}/{ing.qty}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!canBake}
                onClick={() => onStartBake(recipeId)}
                className={`game-btn w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border-2 text-[13px] font-extrabold whitespace-nowrap cursor-pointer ${
                  canBake
                    ? 'bg-gradient-to-b from-[#72DF47] to-[#32A01E] border-[#1B6110] text-white shadow-sm'
                    : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
                }`}
              >
                {!unlocked ? (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Unlocks at Level {def.unlockLevel}</span>
                  </>
                ) : queueFull ? (
                  <span>Oven Full (3/3)</span>
                ) : !hasIngredients ? (
                  <span>Need More Crops</span>
                ) : (
                  <span>Bake {def.name}</span>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </FarmModalFrame>
  );
};

/* ---------------- 2B. Feed Mill Production Modal ---------------- */
export const FeedMillModal: React.FC<{
  state: GameState;
  now: number;
  onStartMill: () => void;
  onCollectMill: () => void;
  onClose: () => void;
}> = ({ state, now, onStartMill, onCollectMill, onClose }) => {
  const activeJob = state.feedMillQueue[0] ?? null;
  const millProgress = activeJob
    ? Math.min(1, Math.max(0, (now - activeJob.startedAt) / Math.max(1, activeJob.durationMs)))
    : 0;
  const secsLeft = activeJob
    ? Math.max(0, Math.ceil((activeJob.durationMs - (now - activeJob.startedAt)) / 1000))
    : 0;
  const millDurationSecs = (state.fastAnimalTimers ? FEED_MILL_FAST_MS : FEED_MILL_STANDARD_MS) / 1000;
  const hasIngredients =
    state.inventory.wheat >= CHICKEN_FEED_RECIPE.wheatQty &&
    state.inventory.corn >= CHICKEN_FEED_RECIPE.cornQty;
  const feedIngredients: { itemId: ItemId; qty: number }[] = [
    { itemId: 'wheat', qty: CHICKEN_FEED_RECIPE.wheatQty },
    { itemId: 'corn', qty: CHICKEN_FEED_RECIPE.cornQty },
  ];
  const queueFull = state.feedMillQueue.length >= 3;
  const canMill = hasIngredients && !queueFull;

  return (
    <FarmModalFrame
      title="Feed Mill"
      subtitle="Mill harvested Wheat & Corn into fresh Chicken Feed bags"
      icon={<FeedMillIcon className="w-7 h-7" />}
      onClose={onClose}
      maxWidthClass="max-w-[600px]"
    >
      {/* Active Grinder Queue & Ready Feed */}
      <div className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-[15px] font-bold text-[#5C2E0B]">
              Mill Hopper Queue
            </span>
            <span className="text-[12px] font-bold text-[#8A5A2B] tabular-nums">
              {state.feedMillQueue.length} / 3 slots
            </span>
          </div>

          {state.feedMillReady > 0 && (
            <button
              type="button"
              onClick={onCollectMill}
              className="game-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-[#FFE66D] to-[#F2A618] border-2 border-[#854D05] text-[#4E2403] text-[12px] font-extrabold whitespace-nowrap cursor-pointer shadow-sm"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Collect {state.feedMillReady} Feed!</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const job = state.feedMillQueue[slotIdx];
            const isActive = slotIdx === 0 && !!job;
            return (
              <div
                key={slotIdx}
                className={`rounded-xl border-2 px-2.5 py-2 flex items-center gap-2 min-h-[56px] ${
                  isActive
                    ? 'bg-[#FFF3CC] border-[#D98218]'
                    : job
                    ? 'bg-[#FAF2DE] border-[#D4B47B]'
                    : 'bg-[#F5ECD4]/70 border-dashed border-[#C9AF82]'
                }`}
              >
                {job ? (
                  <>
                    <ChickenFeedIcon className="w-7 h-7 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-extrabold text-[#4E280A] truncate">
                        +{job.yieldQty} Feed
                      </div>
                      {isActive ? (
                        <div className="mt-1">
                          <div className="w-full h-2 rounded-full bg-[#E6C78E] overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#FF9F2E] to-[#F06518]"
                              style={{ width: `${millProgress * 100}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-[#8A4D10] tabular-nums">
                            {formatTimerSeconds(secsLeft)} left
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] font-bold text-[#8A5A2B]">Queued</span>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="w-full text-center text-[11px] font-bold text-[#A68B60]">
                    Empty Slot
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Chicken Feed Recipe Card */}
      <div className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-14 h-14 rounded-2xl bg-[#FFF1C2] border-2 border-[#D4A44C] flex items-center justify-center shrink-0">
            <ChickenFeedIcon className="w-11 h-11" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-[16px] font-bold text-[#4E280A]">
                Chicken Feed (x{CHICKEN_FEED_RECIPE.yieldQty})
              </h3>
              <span className="text-[11px] font-extrabold text-[#2B8A3E] tabular-nums">
                +{CHICKEN_FEED_RECIPE.xp} XP
              </span>
            </div>
            <div className="text-[11px] font-bold text-[#8A5A2B] tabular-nums mt-0.5">
              Mill time: {formatTimerSeconds(millDurationSecs)} · In Barn: {state.inventory.chicken_feed}
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1.5">
              {feedIngredients.map((ing) => {
                const have = state.inventory[ing.itemId];
                const ok = have >= ing.qty;
                return (
                  <div
                    key={ing.itemId}
                    className="flex items-center gap-1 text-[12px] font-extrabold tabular-nums"
                  >
                    <ItemIcon itemId={ing.itemId} className="w-5 h-5" />
                    <span className={ok ? 'text-[#267A2E]' : 'text-[#C92A2A]'}>
                      {have}/{ing.qty}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={!canMill}
          onClick={onStartMill}
          className={`game-btn w-full sm:w-auto flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl border-2 text-[13px] font-extrabold whitespace-nowrap cursor-pointer shrink-0 ${
            canMill
              ? 'bg-gradient-to-b from-[#72DF47] to-[#32A01E] border-[#1B6110] text-white shadow-sm'
              : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
          }`}
        >
          {queueFull ? (
            <span>Hopper Full (3/3)</span>
          ) : !hasIngredients ? (
            <span>Need 2 Wheat + 1 Corn</span>
          ) : (
            <span>Mill 3 Chicken Feed</span>
          )}
        </button>
      </div>
    </FarmModalFrame>
  );
};

/* ---------------- 3. Roadside Order Board & Roadside Shop Modal ---------------- */
export const OrderBoardModal: React.FC<{
  state: GameState;
  onFulfillOrder: (orderId: string) => void;
  onTrashOrder: (orderId: string) => void;
  onSellItem: (itemId: ItemId, qty: number) => void;
  onBuySaw: (qty: number, price: number) => void;
  onClose: () => void;
}> = ({ state, onFulfillOrder, onTrashOrder, onSellItem, onBuySaw, onClose }) => {
  const [tab, setTab] = useState<'truck' | 'roadside'>('truck');
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const roadsideItems: ItemId[] = ['egg', 'saw', 'bread', 'cornbread', 'wheat', 'corn', 'chicken_feed'];

  return (
    <FarmModalFrame
      title={tab === 'truck' ? 'Truck Order Board' : 'Roadside Shop Stand'}
      subtitle={
        tab === 'truck'
          ? `Deliver fresh Eggs, Crops & Bakery goods for Coins & XP · Completed: ${state.ordersCompleted}`
          : 'Buy Saws for clearing forest trees or sell your harvest directly to neighbors for Coins'
      }
      icon={<OrderBoardIcon className="w-7 h-7" />}
      onClose={onClose}
      maxWidthClass="max-w-[740px]"
    >
      {/* Switch between Truck Orders & Roadside Shop Stand */}
      <div className="flex items-center gap-2 mb-3">
        <button
          type="button"
          onClick={() => setTab('truck')}
          className={`game-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border-2 text-[12px] font-extrabold cursor-pointer ${
            tab === 'truck'
              ? 'bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
              : 'bg-[#F5ECD4] border-[#D4B47B] text-[#7D4D1D]'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Truck Orders</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('roadside')}
          className={`game-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border-2 text-[12px] font-extrabold cursor-pointer ${
            tab === 'roadside'
              ? 'bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
              : 'bg-[#F5ECD4] border-[#D4B47B] text-[#7D4D1D]'
          }`}
        >
          <Store className="w-4 h-4" />
          <span>Roadside Shop</span>
        </button>
      </div>

      {tab === 'roadside' ? (
        <div className="space-y-3">
          {/* Roadside Supplies: Buy Saws for clearing wild forest trees */}
          <div className="rounded-2xl bg-[#FFF6D6] border-2 border-[#D4A44C] p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-[#FFFDF4] border border-[#D9AE5B] flex items-center justify-center shrink-0">
                <SawIcon className="w-9 h-9" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-[14.5px] font-bold text-[#4E280A] leading-tight">
                  Forest Clearing Saws
                </div>
                <div className="text-[11px] font-extrabold text-[#8A5A2B] tabular-nums">
                  In Barn: {state.inventory.saw ?? 0} · Clear wild trees on your expanded estate
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={state.coins < SAW_BUY_PRICE}
                onClick={() => onBuySaw(1, SAW_BUY_PRICE)}
                className={`game-btn flex items-center gap-1 px-3 py-1.5 rounded-xl border-2 text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer tabular-nums ${
                  state.coins >= SAW_BUY_PRICE
                    ? 'bg-gradient-to-b from-[#FFE36E] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
                    : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
                }`}
              >
                <span>Buy 1</span>
                <CoinIcon className="w-3.5 h-3.5" />
                <span>{SAW_BUY_PRICE}</span>
              </button>
              <button
                type="button"
                disabled={state.coins < 120}
                onClick={() => onBuySaw(3, 120)}
                className={`game-btn flex items-center gap-1 px-3 py-1.5 rounded-xl border-2 text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer tabular-nums ${
                  state.coins >= 120
                    ? 'bg-gradient-to-b from-[#72DF47] to-[#32A01E] border-[#1B6110] text-white'
                    : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
                }`}
              >
                <span>Buy 3</span>
                <CoinIcon className="w-3.5 h-3.5" />
                <span>120</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {roadsideItems.map((itemId) => {
            const qty = state.inventory[itemId];
            const unitPrice = ITEM_SELL_PRICE[itemId];
            return (
              <div
                key={itemId}
                className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[#FFF2C6] border border-[#D9AE5B] flex items-center justify-center shrink-0">
                    <ItemIcon itemId={itemId} className="w-9 h-9" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-[14px] font-bold text-[#4E280A] truncate">
                      {ITEM_NAMES[itemId]}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-extrabold text-[#8A5A2B] tabular-nums">
                      <span>Stock: {qty}</span>
                      <span className="flex items-center gap-0.5 text-[#8C4D00]">
                        <CoinIcon className="w-3.5 h-3.5" />
                        {unitPrice}/ea
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={qty < 1}
                    onClick={() => onSellItem(itemId, 1)}
                    className={`game-btn px-2.5 py-1.5 rounded-xl border-2 text-[11px] font-extrabold whitespace-nowrap cursor-pointer ${
                      qty >= 1
                        ? 'bg-gradient-to-b from-[#72DF47] to-[#32A01E] border-[#1B6110] text-white'
                        : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
                    }`}
                  >
                    Sell 1
                  </button>
                  {qty > 1 && (
                    <button
                      type="button"
                      onClick={() => onSellItem(itemId, qty)}
                      className="game-btn px-2.5 py-1.5 rounded-xl border-2 bg-gradient-to-b from-[#FFE36E] to-[#F2AC18] border-[#8A5205] text-[#4E2402] text-[11px] font-extrabold whitespace-nowrap cursor-pointer tabular-nums"
                    >
                      All (+{qty * unitPrice})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {state.orders.map((order) => {
          const profile = VILLAGER_PROFILES[order.villagerId];
          const canFulfill = order.items.every(
            (req) => state.inventory[req.itemId] >= req.qty
          );

          return (
            <div
              key={order.id}
              className={`rounded-2xl border-2 p-3 flex flex-col justify-between gap-2.5 transition-colors ${
                canFulfill
                  ? 'bg-[#FFFDF2] border-[#3EA82C] shadow-[0_3px_10px_rgba(47,158,68,0.16)]'
                  : 'bg-[#FFFDF5] border-[#D4B47B]'
              }`}
            >
              {/* Villager portrait + greeting */}
              <div className="flex items-center gap-2.5">
                <div className="w-12 h-12 rounded-full overflow-hidden border-[2.5px] border-[#8C521F] bg-[#F5DCA8] shrink-0 flex items-center justify-center">
                  {!failedAvatars[order.villagerId] ? (
                    <img
                      src={profile.avatar}
                      alt={profile.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedAvatars((prev) => ({ ...prev, [order.villagerId]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-display font-bold text-[#6E390B] text-lg">
                      {profile.name[0]}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[15px] font-bold text-[#4E280A] truncate">
                      {order.villagerName}
                    </span>
                    <button
                      type="button"
                      onClick={() => onTrashOrder(order.id)}
                      title="Skip this order for a fresh request"
                      aria-label={`Skip order from ${order.villagerName}`}
                      className="game-btn p-1.5 rounded-lg text-[#9E6B38] hover:bg-[#F3E2BE] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] font-bold text-[#7F5328] leading-snug line-clamp-2">
                    “{order.greeting}”
                  </p>
                </div>
              </div>

              {/* Requested Items */}
              <div className="flex flex-wrap items-center gap-3 py-1.5 px-2.5 rounded-xl bg-[#FAF0D4] border border-[#E6CE98]">
                {order.items.map((req) => {
                  const have = state.inventory[req.itemId];
                  const ok = have >= req.qty;
                  return (
                    <div key={req.itemId} className="flex items-center gap-1.5">
                      <ItemIcon itemId={req.itemId} className="w-6 h-6" />
                      <div className="leading-tight">
                        <div className="text-[11px] font-bold text-[#693D16]">
                          {ITEM_NAMES[req.itemId]}
                        </div>
                        <div
                          className={`text-[12px] font-extrabold tabular-nums ${
                            ok ? 'text-[#23862B]' : 'text-[#C92A2A]'
                          }`}
                        >
                          {have} / {req.qty}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reward & Deliver CTA */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-[13px] font-extrabold tabular-nums">
                  <span className="flex items-center gap-1 text-[#8C4D00]">
                    <CoinIcon className="w-5 h-5" />+{order.rewardCoins}
                  </span>
                  <span className="flex items-center gap-1 text-[#1971C2]">
                    <StarLevelIcon className="w-5 h-5" />+{order.rewardXp} XP
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!canFulfill}
                  onClick={() => onFulfillOrder(order.id)}
                  className={`game-btn flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 text-[12px] font-extrabold whitespace-nowrap cursor-pointer ${
                    canFulfill
                      ? 'bg-gradient-to-b from-[#72DF47] to-[#32A01E] border-[#1B6110] text-white shadow-sm'
                      : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                  <span>Deliver</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </FarmModalFrame>
  );
};

/* ---------------- 4. Interactive Bottom Build & Shop Drawer ---------------- */
export const ShopDrawer: React.FC<{
  state: GameState;
  initialCategory?: ShopCategory;
  isDraggingChicken: boolean;
  onStartDragChicken: (clientX: number, clientY: number) => void;
  onBuyItem: (item: ShopItemDefinition) => void;
  onClose: () => void;
}> = ({
  state,
  initialCategory = 'land',
  isDraggingChicken,
  onStartDragChicken,
  onBuyItem,
  onClose,
}) => {
  const [category, setCategory] = useState<ShopCategory>(initialCategory);
  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  const filtered = SHOP_ITEMS.filter((it) => it.category === category);
  const chickenCoops = state.decors.filter((d) => d.type === 'chicken_coop');
  const totalChickens = chickenCoops.reduce((sum, c) => sum + (c.chickens?.length ?? 0), 0);
  const maxChickenSlots = chickenCoops.length * MAX_CHICKENS_PER_COOP;

  const getOwnedCount = (item: ShopItemDefinition) => {
    if (item.kind === 'plot') return state.plots.length;
    if (item.kind === 'animal' && item.animalType === 'chicken') return totalChickens;
    if (item.kind === 'decor' && item.decorType) {
      return state.decors.filter((d) => d.type === item.decorType).length;
    }
    return 0;
  };

  const getMaxCount = (item: ShopItemDefinition) => {
    if (item.kind === 'animal' && item.animalType === 'chicken') {
      return maxChickenSlots;
    }
    return item.maxCount;
  };

  const renderShopVisual = (item: ShopItemDefinition) => {
    if (item.kind === 'plot') return <PlotIcon className="w-8 h-8" />;
    if (item.kind === 'tool' && item.toolItem === 'saw') return <SawIcon className="w-9 h-9" />;
    if (item.cropType === 'wheat') return <WheatIcon className="w-8 h-8" />;
    if (item.cropType === 'corn') return <CornIcon className="w-8 h-8" />;
    if (item.decorType === 'chicken_coop') return <ChickenCoopIcon className="w-10 h-10" />;
    if (item.animalType === 'chicken') return <ChickenIcon className="w-10 h-10" />;
    if (item.decorType === 'sheep_pen')
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <circle cx="15" cy="19" r="7" fill="#FFFDF5" stroke="#4E3B2B" strokeWidth="2" />
          <circle cx="22" cy="18" r="7" fill="#FFFDF5" stroke="#4E3B2B" strokeWidth="2" />
          <circle cx="27" cy="17" r="4" fill="#E3C3A3" stroke="#4E3B2B" strokeWidth="1.8" />
        </svg>
      );
    if (item.decorType === 'cow_pasture')
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <rect x="6" y="13" width="20" height="13" rx="5" fill="#FFFFFF" stroke="#3B281B" strokeWidth="2" />
          <circle cx="13" cy="19" r="3" fill="#2B2D42" />
          <circle cx="26" cy="17" r="6" fill="#FFFFFF" stroke="#3B281B" strokeWidth="2" />
          <ellipse cx="29" cy="19" rx="4" ry="3" fill="#FFB3BA" stroke="#3B281B" strokeWidth="1.5" />
        </svg>
      );
    if (item.decorType === 'windmill')
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M12 32 L15 11 L21 11 L24 32 Z" fill="#E3C396" stroke="#5C3415" strokeWidth="2" />
          <path d="M8 6 L28 24 M28 6 L8 24" stroke="#784214" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    if (item.decorType === 'sunflower_patch')
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M18 32 V16" stroke="#2F8F2B" strokeWidth="3" strokeLinecap="round" />
          <circle cx="18" cy="14" r="8" fill="#FFD426" stroke="#8F5300" strokeWidth="2" />
          <circle cx="18" cy="14" r="3.8" fill="#6B340A" />
        </svg>
      );
    if (item.decorType === 'scarecrow')
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M18 32 V12 M8 19 H28" stroke="#6E3B16" strokeWidth="3" strokeLinecap="round" />
          <circle cx="18" cy="12" r="5" fill="#F5D598" stroke="#5C3210" strokeWidth="1.8" />
          <ellipse cx="18" cy="8" rx="9" ry="2.8" fill="#F2C14E" stroke="#6E3B05" strokeWidth="1.6" />
        </svg>
      );
    if (item.decorType === 'hay_bales')
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <rect x="6" y="16" width="24" height="14" rx="6" fill="#F0BE42" stroke="#7D4E09" strokeWidth="2" />
          <ellipse cx="12" cy="23" rx="4" ry="6" fill="#FFD966" stroke="#7D4E09" strokeWidth="1.5" />
        </svg>
      );
    return <LeafyTreeIcon className="w-9 h-9" />;
  };

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-30 px-2 sm:px-4 pb-2 transition-opacity duration-150 ${
        isDraggingChicken ? 'opacity-20 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      <div className="mx-auto max-w-[860px] rounded-3xl bg-[#FFF8E3] border-[4px] border-[#784214] shadow-[0_-10px_30px_rgba(32,14,2,0.42)] overflow-hidden">
        {/* Compact Shop Top Tabs */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-gradient-to-b from-[#C87B35] to-[#9E571C] border-b-[3px] border-[#6A360D]">
          <div className="flex items-center gap-2 shrink-0">
            <ShopIcon className="w-6 h-6 shrink-0" />
            <span className="font-display text-[15px] sm:text-[16px] font-bold text-white text-outline-brown whitespace-nowrap">
              Farm Shop
            </span>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto farm-scroll">
            {(
              [
                { id: 'land', label: 'Land & Seeds' },
                { id: 'animal_homes', label: 'Animal Homes' },
                { id: 'animals', label: 'Animals' },
                { id: 'decor', label: 'Decor' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`game-btn px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-[12px] font-extrabold whitespace-nowrap cursor-pointer border-2 ${
                  category === tab.id
                    ? 'bg-[#FFF5CC] text-[#5C2B07] border-[#6A360D]'
                    : 'bg-[#824413]/70 text-[#FFE8B8] border-transparent hover:bg-[#824413]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Farm Shop"
            className="game-btn w-8 h-8 rounded-xl bg-gradient-to-b from-[#FF6B5B] to-[#D62E22] border-2 border-[#6E120C] text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Horizontal Carousel of Shop Cards */}
        <div className="flex items-stretch gap-2.5 overflow-x-auto farm-scroll p-2.5">
          {filtered.map((item) => {
            const isChickenItem = item.kind === 'animal' && item.animalType === 'chicken';
            const owned = getOwnedCount(item);
            const maxCap = getMaxCount(item);
            const needsCoopFirst = isChickenItem && chickenCoops.length === 0;
            const maxed = !needsCoopFirst && maxCap !== undefined && owned >= maxCap;
            const unlocked = state.level >= item.unlockLevel;
            const affordable = state.coins >= item.price;
            const canBuy = unlocked && !needsCoopFirst && !maxed && affordable;

            return (
              <div
                key={item.id}
                className={`w-[168px] shrink-0 rounded-2xl bg-[#FFFDF4] border-2 p-2.5 flex flex-col justify-between gap-2 ${
                  isChickenItem && canBuy
                    ? 'border-[#3FA329] shadow-[0_2px_10px_rgba(47,158,68,0.16)]'
                    : 'border-[#D4B47B]'
                }`}
              >
                {/* Draggable visual area for Chicken item */}
                <div
                  onPointerDown={
                    isChickenItem && canBuy
                      ? (e) => {
                          e.preventDefault();
                          onStartDragChicken(e.clientX, e.clientY);
                        }
                      : undefined
                  }
                  className={
                    isChickenItem && canBuy
                      ? 'cursor-grab active:cursor-grabbing touch-none select-none'
                      : ''
                  }
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="w-12 h-12 rounded-xl bg-[#FFF2C6] border border-[#D9AE5B] flex items-center justify-center shrink-0">
                      {renderShopVisual(item)}
                    </div>
                    {maxCap !== undefined && (
                      <span className="text-[11px] font-extrabold text-[#8A5A2B] tabular-nums">
                        {owned}/{maxCap}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5">
                    <div className="font-display text-[13.5px] font-bold text-[#4E280A] leading-tight">
                      {item.name}
                    </div>
                    <div className="text-[11px] font-bold text-[#8A5A2B] leading-snug mt-0.5">
                      {isChickenItem
                        ? needsCoopFirst
                          ? 'Place a Chicken Coop first'
                          : 'Drag onto Coop or tap to add'
                        : item.subtitle}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canBuy}
                  onClick={() => onBuyItem(item)}
                  className={`game-btn w-full flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-xl border-2 text-[12px] font-extrabold whitespace-nowrap cursor-pointer ${
                    canBuy
                      ? 'bg-gradient-to-b from-[#FFE36E] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
                      : 'bg-[#E8DEC5] border-[#C4B597] text-[#8E7F65] cursor-not-allowed'
                  }`}
                >
                  {!unlocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lv. {item.unlockLevel}</span>
                    </>
                  ) : needsCoopFirst ? (
                    <span>Need Coop</span>
                  ) : maxed ? (
                    <span>{isChickenItem ? 'Coop Full' : 'Max Owned'}</span>
                  ) : (
                    <>
                      <CoinIcon className="w-4 h-4" />
                      <span className="tabular-nums">{item.price}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ---------------- 5. Level Up Celebration Modal ---------------- */
export const LevelUpModal: React.FC<{
  level: number;
  bonusCoins: number;
  onClose: () => void;
}> = ({ level, bonusCoins, onClose }) => {
  const unlocks =
    level === 2
      ? ['Golden Cornbread in Bakery', 'Woolly Sheep Pen & Windmill in Shop']
      : level === 3
      ? ['Dairy Cow Pasture in Shop', 'Higher-value Villager Orders']
      : ['Bonus Coin Harvest Gift', 'Expanded Villager Rewards'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-[380px] rounded-3xl bg-[#FFF8E3] border-[4px] border-[#8A4D0E] shadow-[0_16px_42px_rgba(20,10,0,0.6)] p-5 text-center">
        <div className="mx-auto w-16 h-16 flex items-center justify-center relative mb-2">
          <StarLevelIcon className="w-16 h-16" />
          <span className="absolute font-display text-[22px] font-bold text-white text-outline-dark tabular-nums">
            {level}
          </span>
        </div>
        <h2 className="font-display text-[24px] font-bold text-[#4E280A] leading-tight">
          Level {level} Reached!
        </h2>
        <p className="text-[13px] font-bold text-[#8A5A2B] mt-1">
          Your farm is thriving! Here is your harvest celebration bonus:
        </p>

        <div className="mt-3 inline-flex items-center gap-1.5 rounded-2xl bg-[#FFF1BD] border-2 border-[#D4961A] px-4 py-1.5 text-[16px] font-extrabold text-[#6E3B04] tabular-nums">
          <CoinIcon className="w-6 h-6" />+{bonusCoins} Coins
        </div>

        <div className="mt-3 rounded-2xl bg-[#FFFDF4] border border-[#E2C994] p-2.5 text-left space-y-1">
          {unlocks.map((u, i) => (
            <div key={i} className="text-[12px] font-extrabold text-[#2B7A26] flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0 stroke-[3]" />
              <span>{u}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="game-btn mt-4 w-full py-2.5 px-4 rounded-2xl bg-gradient-to-b from-[#72DF47] to-[#32A01E] border-2 border-[#1B6110] text-white font-display text-[17px] font-bold cursor-pointer shadow-md"
        >
          Keep Farming!
        </button>
      </div>
    </div>
  );
};

/* ---------------- 6. Settings / Farm Account & Guide Modal ---------------- */
export const FarmMenuModal: React.FC<{
  farmId: string;
  farmName: string;
  cloudSyncStatus: CloudSyncStatus;
  musicOn: boolean;
  sfxOn: boolean;
  fastAnimalTimers: boolean;
  onUpdateFarmName: (nextName: string) => void;
  onLoginFarmId: (rawFarmId: string) => Promise<{ ok: boolean; message: string }>;
  onCreateNewFarmAccount: () => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onToggleFastTimers: () => void;
  onResetFarm: () => void;
  onClose: () => void;
}> = ({
  farmId,
  farmName,
  cloudSyncStatus,
  musicOn,
  sfxOn,
  fastAnimalTimers,
  onUpdateFarmName,
  onLoginFarmId,
  onCreateNewFarmAccount,
  onToggleMusic,
  onToggleSfx,
  onToggleFastTimers,
  onResetFarm,
  onClose,
}) => {
  const [copiedId, setCopiedId] = useState(false);
  const [nameDraft, setNameDraft] = useState(farmName);
  const [editingName, setEditingName] = useState(false);
  const [showSwitchForm, setShowSwitchForm] = useState(false);
  const [loginInput, setLoginInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginFeedback, setLoginFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setNameDraft(farmName);
  }, [farmName]);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(farmId);
    } catch {
      // Clipboard fallback
      const el = document.createElement('textarea');
      el.value = farmId;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim();
    if (!cleaned) return;
    onUpdateFarmName(cleaned.slice(0, 22));
    setEditingName(false);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginInput.trim() || loginBusy) return;
    setLoginBusy(true);
    setLoginFeedback(null);
    try {
      const res = await onLoginFarmId(loginInput);
      setLoginFeedback(res);
      if (res.ok) {
        setLoginInput('');
        setShowSwitchForm(false);
        onClose();
      }
    } catch {
      setLoginFeedback({ ok: false, message: 'Connection error, please try again.' });
    } finally {
      setLoginBusy(false);
    }
  };

  return (
    <FarmModalFrame
      title="Farm Account & Settings"
      subtitle="Share your Farm ID, switch saved farms, and adjust preferences"
      icon={<StarLevelIcon className="w-7 h-7" />}
      onClose={onClose}
      maxWidthClass="max-w-[500px]"
    >
      <div className="space-y-3">
        {/* Cloud Sync Connection Verification Badge */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2 text-[12px] font-extrabold ${
            cloudSyncStatus === 'connected'
              ? 'bg-[#EBFBEE] border-[#37B24D] text-[#1B6E29]'
              : 'bg-[#FFF3BF] border-[#E0A11B] text-[#7A4B04]'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {cloudSyncStatus === 'connected' ? (
              <Cloud className="w-4 h-4 shrink-0 text-[#2F9E44]" />
            ) : (
              <CloudOff className="w-4 h-4 shrink-0 text-[#C27803]" />
            )}
            <span className="truncate">
              {cloudSyncStatus === 'connected'
                ? 'Cloud Sync: Connected (Firebase RTDB)'
                : 'Offline / Local Mode'}
            </span>
          </span>
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              cloudSyncStatus === 'connected' ? 'bg-[#2FB344]' : 'bg-[#E67700]'
            }`}
          />
        </div>

        {/* Farm ID & Editable Farm Name Card */}
        <div className="rounded-2xl bg-[#FFF6D6] border-2 border-[#D4A44C] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#8A5622]">
                Your Unique Farm ID
              </div>
              <div className="font-display text-[21px] font-bold text-[#4E2402] tracking-wider leading-tight">
                {farmId}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyId}
              className={`game-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 text-[12px] font-extrabold cursor-pointer ${
                copiedId
                  ? 'bg-[#2FB344] border-[#1A6326] text-white'
                  : 'bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
              }`}
            >
              {copiedId ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId ? 'Copied!' : 'Copy ID'}</span>
            </button>
          </div>

          {/* Editable Farm Name */}
          {editingName ? (
            <form onSubmit={handleSaveName} className="flex items-center gap-1.5">
              <input
                type="text"
                value={nameDraft}
                maxLength={22}
                onChange={(e) => setNameDraft(e.target.value)}
                autoFocus
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white border-2 border-[#C49E5A] text-[13px] font-extrabold text-[#4E280A] outline-none focus:border-[#D98218]"
              />
              <button
                type="submit"
                className="game-btn px-3 py-1.5 rounded-xl bg-[#2FB344] border-2 border-[#195E10] text-white text-[12px] font-extrabold cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setNameDraft(farmName);
                  setEditingName(false);
                }}
                className="game-btn px-2.5 py-1.5 rounded-xl bg-[#EFE1BD] border-2 border-[#C49E5A] text-[#5C2E0B] text-[12px] font-extrabold cursor-pointer"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E6C782]">
              <div className="text-[12.5px] font-extrabold text-[#5C2E0B] truncate">
                Farm Name: <span className="text-[#2E1403]">{farmName}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="game-btn flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF4] border border-[#C9A258] text-[#6E3E14] text-[11px] font-extrabold cursor-pointer shrink-0"
              >
                <Pencil className="w-3 h-3" />
                <span>Rename</span>
              </button>
            </div>
          )}

          {/* Switch / Login Farm ID & Start Fresh Account */}
          <div className="pt-1.5 border-t border-[#E6C782] space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSwitchForm((s) => !s);
                  setLoginFeedback(null);
                }}
                className="game-btn flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-b from-[#6EDB44] to-[#2F9E22] border-2 border-[#195E10] text-white text-[12px] font-extrabold cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>Switch / Login Farm ID</span>
              </button>
              <button
                type="button"
                onClick={onCreateNewFarmAccount}
                title="Create a brand-new Farm ID while keeping this farm saved"
                className="game-btn flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-[#FFFDF4] border-2 border-[#C49E5A] text-[#5C2E0B] text-[12px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
                <span>New Farm</span>
              </button>
            </div>

            {showSwitchForm && (
              <form onSubmit={handleLoginSubmit} className="space-y-1.5 pt-1">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={loginInput}
                    onChange={(e) => {
                      setLoginInput(e.target.value.toUpperCase());
                      if (loginFeedback) setLoginFeedback(null);
                    }}
                    placeholder="Enter saved Farm ID (e.g. FD-1049)"
                    autoFocus
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border-2 border-[#C49E5A] text-[12.5px] font-extrabold text-[#4E280A] uppercase tracking-wider outline-none focus:border-[#D98218]"
                  />
                  <button
                    type="submit"
                    disabled={loginBusy || !loginInput.trim()}
                    className="game-btn px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-2 border-[#8A5205] text-[#4E2402] text-[12px] font-extrabold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {loginBusy ? 'Loading...' : 'Load Farm'}
                  </button>
                </div>
                {loginFeedback && (
                  <div
                    className={`text-[11.5px] font-extrabold ${
                      loginFeedback.ok ? 'text-[#247A2D]' : 'text-[#C92A2A]'
                    }`}
                  >
                    {loginFeedback.message}
                  </div>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Audio toggles */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onToggleMusic}
            className={`game-btn flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl border-2 text-[13px] font-extrabold cursor-pointer ${
              musicOn
                ? 'bg-[#E9F9DF] border-[#3FA329] text-[#1D5E13]'
                : 'bg-[#F2E9D6] border-[#C9B794] text-[#7D6C52]'
            }`}
          >
            <Music className="w-4 h-4" />
            <span>Music: {musicOn ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSfx}
            className={`game-btn flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl border-2 text-[13px] font-extrabold cursor-pointer ${
              sfxOn
                ? 'bg-[#E9F9DF] border-[#3FA329] text-[#1D5E13]'
                : 'bg-[#F2E9D6] border-[#C9B794] text-[#7D6C52]'
            }`}
          >
            {sfxOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>Sounds: {sfxOn ? 'On' : 'Off'}</span>
          </button>
        </div>

        {/* Chicken & Feed Mill Timer Mode */}
        <button
          type="button"
          onClick={onToggleFastTimers}
          className="game-btn w-full flex items-center justify-between gap-2 py-2.5 px-3.5 rounded-2xl bg-[#FFF6D6] border-2 border-[#D4A44C] text-[#5C2E0B] text-[12px] font-extrabold cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#B8680B]" />
            <span>Egg &amp; Feed Mill Timers</span>
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[#FFE38A] border border-[#C98E1A] text-[11px] tabular-nums">
            {fastAnimalTimers ? 'Fast (20s / 5s)' : 'Standard (20m / 5m)'}
          </span>
        </button>

        {/* Quick Farm Guide */}
        <div className="rounded-2xl bg-[#FFFDF4] border-2 border-[#DEC48E] p-3 text-[11.5px] font-bold text-[#613813] space-y-1">
          <div>1. Share your Farm ID so friends can search you in the Friends drawer, visit your real farm, and buy from your Roadside Shop!</div>
          <div>2. Open another browser tab to start a second independent farm and trade live in real time.</div>
          <div>3. Tap any wild forest tree and drag/tap the Saw to clear space (+5 XP), or hold any building/field for 5s to enter Move Mode.</div>
        </div>

        {/* Reset Current Farm */}
        <button
          type="button"
          onClick={onResetFarm}
          className="game-btn w-full flex items-center justify-center gap-2 py-2 px-4 rounded-2xl bg-[#FFE9E6] border-2 border-[#D94B3E] text-[#9E1C13] text-[12.5px] font-extrabold cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset Current Farm ({farmId})</span>
        </button>
      </div>
    </FarmModalFrame>
  );
};
