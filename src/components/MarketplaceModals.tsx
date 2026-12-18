import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Lock,
  Megaphone,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  GameState,
  ITEM_NAMES,
  ItemId,
  ROADSIDE_MAX_SLOTS,
  ROADSIDE_UNLOCK_COSTS,
  RoadsideCrate,
  formatTimerSeconds,
  getBarnCount,
  getSiloCount,
} from '../types/game';
import {
  FriendFarmProfile,
  NEWSPAPER_REFRESH_MS,
  NewspaperListing,
  getRoadsidePriceBounds,
  isSiloItem,
} from '../types/marketplace';
import {
  CANCEL_BTN_URL,
  COIN_SPRITE_URL,
  CoinIcon,
  DiamondIcon,
  ItemIcon,
  NEWSPAPER_MAILBOX_URL,
  ROADSIDE_SHOP_CRATE_URL,
  ROADSIDE_SHOP_URL,
  StarLevelIcon,
} from './FarmIcons';

/* ---------------- Flying Coins Layer (Roadside Shop Sale Collect FX) ---------------- */
export interface FlyingCoinBurst {
  id: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  coins: { offsetX: number; offsetY: number; delayMs: number }[];
}

export const FlyingCoinsLayer: React.FC<{ bursts: FlyingCoinBurst[] }> = ({ bursts }) => {
  if (bursts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      {bursts.map((burst) =>
        burst.coins.map((c, idx) => {
          const sx = burst.startX + c.offsetX;
          const sy = burst.startY + c.offsetY;
          const dx = burst.targetX - sx;
          const dy = burst.targetY - sy;
          return (
            <img
              key={`${burst.id}_${idx}`}
              src={COIN_SPRITE_URL}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              draggable={false}
              className="animate-fly-coin fixed w-8 h-8 object-contain drop-shadow-[0_3px_6px_rgba(74,38,11,0.5)]"
              style={
                {
                  left: `${sx - 16}px`,
                  top: `${sy - 16}px`,
                  animationDelay: `${c.delayMs}ms`,
                  '--dx': `${dx}px`,
                  '--dy': `${dy}px`,
                } as React.CSSProperties
              }
            />
          );
        })
      )}
    </div>
  );
};

/* ---------------- 1. Authentic Hay Day Roadside Shop Modal ---------------- */
export const RoadsideShopModal: React.FC<{
  mode: 'own' | 'visitor';
  ownerName: string;
  ownerLevel: number;
  playerState: GameState;
  crates: RoadsideCrate[];
  unlockedSlots: number;
  now: number;
  canVisitFarm?: boolean;
  onVisitFarm?: () => void;
  onListItem?: (
    slotIndex: number,
    itemId: ItemId,
    qty: number,
    price: number,
    advertise: boolean
  ) => boolean;
  onCollectSoldCrate?: (slotIndex: number, clientX: number, clientY: number) => void;
  onUnlockSlot?: () => void;
  onBuyVisitorCrate?: (slotIndex: number) => void;
  onClose: () => void;
}> = ({
  mode,
  ownerName,
  ownerLevel,
  playerState,
  crates,
  unlockedSlots,
  now,
  canVisitFarm = false,
  onVisitFarm,
  onListItem,
  onCollectSoldCrate,
  onUnlockSlot,
  onBuyVisitorCrate,
  onClose,
}) => {
  const [sellingSlotIndex, setSellingSlotIndex] = useState<number | null>(null);
  const [pickerTab, setPickerTab] = useState<'barn' | 'silo'>('silo');
  const [selectedItem, setSelectedItem] = useState<ItemId>('wheat');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(3);
  const [advertise, setAdvertise] = useState(true);

  const siloItems: ItemId[] = ['wheat', 'corn'];
  const barnItems: ItemId[] = ['egg', 'chicken_feed', 'bread', 'cornbread', 'saw'];

  const freeAdSecsLeft = Math.max(
    0,
    Math.ceil((playerState.roadsideFreeAdReadyAt - now) / 1000)
  );
  const isFreeAdReady = freeAdSecsLeft <= 0;

  const openSellPicker = (slotIdx: number) => {
    const allItems: ItemId[] = [...siloItems, ...barnItems];
    const firstStocked = allItems.find((id) => playerState.inventory[id] > 0) ?? 'wheat';
    const stock = playerState.inventory[firstStocked];
    const initialQty = Math.max(1, Math.min(stock > 0 ? Math.min(stock, 5) : 1, 10));
    const bounds = getRoadsidePriceBounds(firstStocked, initialQty);

    setPickerTab(isSiloItem(firstStocked) ? 'silo' : 'barn');
    setSelectedItem(firstStocked);
    setQty(initialQty);
    setPrice(bounds.defaultPrice);
    setAdvertise(isFreeAdReady);
    setSellingSlotIndex(slotIdx);
  };

  const handleSelectPickerItem = (itemId: ItemId) => {
    const stock = playerState.inventory[itemId];
    const nextQty = Math.max(1, Math.min(stock > 0 ? Math.min(stock, 5) : 1, 10));
    const bounds = getRoadsidePriceBounds(itemId, nextQty);
    setSelectedItem(itemId);
    setQty(nextQty);
    setPrice(bounds.defaultPrice);
  };

  const handleChangeQty = (delta: number) => {
    const maxAllowed = Math.max(1, Math.min(10, playerState.inventory[selectedItem]));
    const nextQty = Math.max(1, Math.min(maxAllowed, qty + delta));
    const bounds = getRoadsidePriceBounds(selectedItem, nextQty);
    setQty(nextQty);
    setPrice(bounds.defaultPrice);
  };

  const handleMaxQty = () => {
    const maxAllowed = Math.max(1, Math.min(10, playerState.inventory[selectedItem]));
    const bounds = getRoadsidePriceBounds(selectedItem, maxAllowed);
    setQty(maxAllowed);
    setPrice(bounds.defaultPrice);
  };

  const activeBounds = useMemo(
    () => getRoadsidePriceBounds(selectedItem, qty),
    [selectedItem, qty]
  );

  const stockForSelected = playerState.inventory[selectedItem];
  const canConfirmListing =
    sellingSlotIndex !== null && stockForSelected >= qty && qty >= 1 && price >= activeBounds.min;

  const displaySlotCount = mode === 'own' ? ROADSIDE_MAX_SLOTS : crates.length;
  const visibleCrates = useMemo(() => {
    const list: RoadsideCrate[] = [];
    for (let i = 0; i < displaySlotCount; i++) {
      list.push(crates[i] ?? { index: i, status: 'empty' });
    }
    return list;
  }, [crates, displaySlotCount]);

  const soldCount = visibleCrates.filter((c) => c.status === 'sold').length;
  const activeForSaleCount = visibleCrates.filter((c) => c.status === 'listed').length;
  const nextUnlockCost =
    unlockedSlots < ROADSIDE_MAX_SLOTS ? ROADSIDE_UNLOCK_COSTS[unlockedSlots] : 0;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[780px] max-h-[90dvh] flex flex-col rounded-3xl bg-[#FFF6DC] border-[4px] border-[#6E390F] shadow-[0_18px_42px_rgba(24,10,2,0.62)] overflow-hidden">
        {/* Classic Red-and-White Striped Market Stall Awning Header */}
        <div
          className="relative px-4 py-3 border-b-[4px] border-[#6E390F] flex items-center justify-between gap-3"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, #D93829 0px, #D93829 34px, #FFF8E7 34px, #FFF8E7 68px)',
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-transparent to-black/25 pointer-events-none" />

          <div className="relative z-10 flex items-center gap-2.5 min-w-0 bg-[#5C2C0A]/90 border-2 border-[#FFD97D] rounded-2xl px-3 py-1.5 shadow-md">
            <img
              src={ROADSIDE_SHOP_URL}
              alt="Roadside Shop"
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-10 h-10 object-contain shrink-0 drop-shadow"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[17px] sm:text-[20px] font-bold text-white text-outline-dark leading-tight truncate">
                  {mode === 'own' ? 'My Roadside Shop' : `${ownerName}'s Shop`}
                </h2>
                <span className="text-[11px] font-extrabold text-[#FFE680] tabular-nums whitespace-nowrap">
                  Lv.{ownerLevel}
                </span>
              </div>
              <p className="text-[11px] font-bold text-[#FCE5B3] leading-tight truncate">
                {mode === 'own'
                  ? soldCount > 0
                    ? `${soldCount} crate${soldCount > 1 ? 's' : ''} sold · Tap coin piles to collect!`
                    : 'Tap any wooden crate to list crops, eggs, bakery goods or saws'
                  : activeForSaleCount > 0
                  ? `${activeForSaleCount} item${activeForSaleCount > 1 ? 's' : ''} available · Tap a crate to buy`
                  : 'All crates sold out · Check back soon!'}
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-2 shrink-0">
            {mode === 'visitor' && canVisitFarm && onVisitFarm && (
              <button
                type="button"
                onClick={onVisitFarm}
                className="game-btn flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-b from-[#6EDB44] to-[#2F9E22] border-2 border-[#195E10] text-white text-[12px] font-extrabold shadow-md whitespace-nowrap cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Visit Farm</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Roadside Shop"
              className="game-btn w-11 h-11 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <img
                src={CANCEL_BTN_URL}
                alt="Close"
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-contain drop-shadow-[0_3px_5px_rgba(32,14,2,0.5)] pointer-events-none select-none"
              />
            </button>
          </div>
        </div>

        {/* Wooden Stall Shelf Body */}
        <div className="flex-1 overflow-y-auto farm-scroll p-3 sm:p-4 bg-gradient-to-b from-[#D99B52] via-[#C6833B] to-[#B06F2B]">
          {/* Own Shop Top Info Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-2.5 py-1.5 rounded-xl bg-[#6B3A12]/80 border border-[#E8B872]/50 text-[#FFF4D2] text-[11.5px] font-bold">
            <div className="flex items-center gap-3 tabular-nums">
              <span>
                Silo: {getSiloCount(playerState.inventory)}/{playerState.siloCapacity}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Barn: {getBarnCount(playerState.inventory)}/{playerState.barnCapacity}
              </span>
            </div>
            {mode === 'own' ? (
              <div className="flex items-center gap-1.5 text-[#FFE680] tabular-nums">
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isFreeAdReady
                    ? 'Free Newspaper Ad Ready!'
                    : `Next Free Ad: ${formatTimerSeconds(freeAdSecsLeft)}`}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[#FFE680] tabular-nums">
                <CoinIcon className="w-4 h-4" />
                <span>Your Coins: {playerState.coins}</span>
              </div>
            )}
          </div>

          {/* 2-Row Wooden Crates Grid (uses attached Roadside_Shop_Crate.webp) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3">
            {visibleCrates.map((crate) => {
              const isLocked = mode === 'own' && crate.index >= unlockedSlots;
              const isNextLock = mode === 'own' && crate.index === unlockedSlots;
              const unlockCost = ROADSIDE_UNLOCK_COSTS[crate.index] ?? 5;

              if (isLocked) {
                return (
                  <button
                    key={crate.index}
                    type="button"
                    disabled={!isNextLock || !onUnlockSlot}
                    onClick={() => {
                      if (isNextLock && onUnlockSlot) onUnlockSlot();
                    }}
                    className={`game-btn relative aspect-[4/4.35] rounded-2xl overflow-hidden flex flex-col items-center justify-center p-2 text-center border-2 ${
                      isNextLock
                        ? 'border-[#FFD43B] bg-[#5E320F]/75 cursor-pointer hover:brightness-105'
                        : 'border-[#5C3110]/60 bg-[#4A250B]/55 opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <img
                      src={ROADSIDE_SHOP_CRATE_URL}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-contain p-1 opacity-30 grayscale pointer-events-none"
                    />
                    <div className="relative z-10 flex flex-col items-center gap-1">
                      <div className="w-9 h-9 rounded-full bg-[#3B1E07]/85 border-2 border-[#D4A458] flex items-center justify-center text-[#FFE066]">
                        <Lock className="w-4 h-4" />
                      </div>
                      {isNextLock ? (
                        <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1C7ED6] border border-[#A5D8FF] text-white text-[11px] font-extrabold tabular-nums shadow">
                          <DiamondIcon className="w-3.5 h-3.5" />
                          <span>Unlock {unlockCost}</span>
                        </div>
                      ) : (
                        <span className="text-[10.5px] font-extrabold text-[#E8CFA1]">
                          Slot #{crate.index + 1}
                        </span>
                      )}
                    </div>
                  </button>
                );
              }

              // Own Shop: SOLD crate with glowing Coin Pile -> tap to collect!
              if (mode === 'own' && crate.status === 'sold') {
                return (
                  <button
                    key={crate.index}
                    type="button"
                    onClick={(e) => {
                      if (onCollectSoldCrate) {
                        onCollectSoldCrate(crate.index, e.clientX, e.clientY);
                      }
                    }}
                    className="game-btn group relative aspect-[4/4.35] rounded-2xl p-1.5 flex flex-col items-center justify-between cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <img
                      src={ROADSIDE_SHOP_CRATE_URL}
                      alt="Sold Crate"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-contain drop-shadow-[0_6px_10px_rgba(48,20,4,0.45)] pointer-events-none"
                    />

                    {/* Vibrant SOLD ribbon */}
                    <span className="relative z-10 mt-1 px-2.5 py-0.5 rounded-md bg-[#2FB344] border-2 border-white text-white font-display text-[11px] font-bold tracking-wide uppercase shadow">
                      SOLD!
                    </span>

                    {/* Bouncing Golden Coin Pile inside crate */}
                    <div className="relative z-10 flex items-center justify-center animate-gentle-bob">
                      <CoinIcon className="w-9 h-9 -mr-3" />
                      <CoinIcon className="w-11 h-11 z-10" />
                      <CoinIcon className="w-9 h-9 -ml-3" />
                    </div>

                    {/* Collect Amount Footer */}
                    <div className="relative z-10 w-[88%] mb-1 rounded-xl bg-gradient-to-b from-[#FFE66D] to-[#F2A618] border-2 border-[#7A4404] py-1 px-1.5 text-center shadow">
                      <div className="flex items-center justify-center gap-1 font-display text-[13px] font-bold text-[#4A2202] leading-none tabular-nums">
                        <CoinIcon className="w-3.5 h-3.5" />
                        <span>+{crate.price}</span>
                      </div>
                      <div className="text-[9.5px] font-extrabold text-[#6E3606] truncate leading-tight">
                        {crate.buyerName ? `By ${crate.buyerName}` : 'Tap to collect'}
                      </div>
                    </div>
                  </button>
                );
              }

              // Own Shop: Empty unlocked crate -> tap to Put on Sale
              if (mode === 'own' && crate.status === 'empty') {
                return (
                  <button
                    key={crate.index}
                    type="button"
                    onClick={() => openSellPicker(crate.index)}
                    className="game-btn group relative aspect-[4/4.35] rounded-2xl p-2 flex flex-col items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <img
                      src={ROADSIDE_SHOP_CRATE_URL}
                      alt="Empty Wooden Crate"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-contain drop-shadow-[0_6px_10px_rgba(48,20,4,0.45)] group-hover:brightness-105 transition-all pointer-events-none"
                    />
                    <div className="relative z-10 flex flex-col items-center gap-1">
                      <div className="w-9 h-9 rounded-full bg-[#FFF7DA]/90 border-2 border-[#9E5B1E] text-[#7A3F0E] flex items-center justify-center shadow group-hover:scale-110 transition-transform">
                        <Plus className="w-5 h-5 stroke-[3]" />
                      </div>
                      <span className="font-display text-[12px] font-bold text-[#5C2E09] bg-[#FFF8E2]/85 px-2 py-0.5 rounded-lg border border-[#C98E42]">
                        Sell Item
                      </span>
                    </div>
                  </button>
                );
              }

              // Visitor Shop: Empty or already SOLD crate
              if (mode === 'visitor' && crate.status !== 'listed') {
                return (
                  <div
                    key={crate.index}
                    className="relative aspect-[4/4.35] rounded-2xl p-2 flex flex-col items-center justify-center opacity-80"
                  >
                    <img
                      src={ROADSIDE_SHOP_CRATE_URL}
                      alt="Empty Crate"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-contain opacity-80 pointer-events-none"
                    />
                    {crate.status === 'sold' ? (
                      <div className="relative z-10 flex flex-col items-center gap-1">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#C92A2A] border-2 border-[#FFF5F5] text-white font-display text-[12px] font-bold uppercase -rotate-6 shadow">
                          SOLD
                        </span>
                        {crate.itemId && (
                          <span className="text-[10px] font-extrabold text-[#5E320C] bg-[#FFF8E2]/80 px-1.5 rounded">
                            {ITEM_NAMES[crate.itemId]}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="relative z-10 text-[11px] font-extrabold text-[#7D4B1B]/75">
                        Empty
                      </span>
                    )}
                  </div>
                );
              }

              // Listed Crate (Own shop waiting for buyer OR Visitor shop ready to buy!)
              const itemId = crate.itemId!;
              const crateQty = crate.qty ?? 1;
              const cratePrice = crate.price ?? 1;
              const canAfford = playerState.coins >= cratePrice;
              const secsToSell =
                mode === 'own' && crate.expectedSellAt
                  ? Math.max(1, Math.ceil((crate.expectedSellAt - now) / 1000))
                  : null;

              const WrapperTag = mode === 'visitor' ? 'button' : 'div';
              return (
                <WrapperTag
                  key={crate.index}
                  {...(mode === 'visitor'
                    ? {
                        type: 'button' as const,
                        onClick: () => onBuyVisitorCrate?.(crate.index),
                      }
                    : {})}
                  className={`relative aspect-[4/4.35] rounded-2xl p-1.5 flex flex-col items-center justify-between ${
                    mode === 'visitor'
                      ? 'game-btn cursor-pointer group focus-visible:outline-2 focus-visible:outline-white'
                      : ''
                  }`}
                >
                  <img
                    src={ROADSIDE_SHOP_CRATE_URL}
                    alt={`${ITEM_NAMES[itemId]} Crate`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_6px_10px_rgba(48,20,4,0.45)] pointer-events-none ${
                      mode === 'visitor' ? 'group-hover:brightness-105' : ''
                    }`}
                  />

                  {/* Top Row: Advertised Megaphone indicator or Item Name */}
                  <div className="relative z-10 w-full flex items-center justify-between px-1.5 pt-0.5">
                    {crate.advertised ? (
                      <span
                        title="Advertised in The Daily Dirt"
                        className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#F08C00] border border-[#FFF4D2] text-white text-[9.5px] font-black shadow-sm"
                      >
                        <Megaphone className="w-2.5 h-2.5" />
                        <span>AD</span>
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="font-display text-[13px] font-bold text-white text-outline-dark tabular-nums">
                      x{crateQty}
                    </span>
                  </div>

                  {/* Center Item Sprite inside the Wooden Crate */}
                  <div className="relative z-10 flex flex-col items-center justify-center -my-1">
                    <ItemIcon
                      itemId={itemId}
                      className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_3px_4px_rgba(52,24,4,0.45)]"
                    />
                  </div>

                  {/* Bottom Price Plaque */}
                  <div
                    className={`relative z-10 w-[88%] mb-1 rounded-xl border-2 py-1 px-1.5 text-center shadow ${
                      mode === 'visitor'
                        ? canAfford
                          ? 'bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-[#1A5E10] text-white'
                          : 'bg-[#E5D7B9] border-[#9E8B6B] text-[#6E5C42]'
                        : 'bg-[#FFF8E2] border-[#8A5018] text-[#4E2402]'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1 font-display text-[13px] font-bold leading-none tabular-nums">
                      <CoinIcon className="w-3.5 h-3.5" />
                      <span>{cratePrice}</span>
                    </div>
                    <div
                      className={`text-[9.5px] font-extrabold leading-tight truncate ${
                        mode === 'visitor'
                          ? canAfford
                            ? 'text-[#EBFBEE]'
                            : 'text-[#8C7A5E]'
                          : 'text-[#8A5622]'
                      }`}
                    >
                      {mode === 'visitor'
                        ? canAfford
                          ? `Buy ${ITEM_NAMES[itemId]}`
                          : 'Need Coins'
                        : secsToSell !== null
                        ? `Buyer ~${secsToSell}s`
                        : 'Listed'}
                    </div>
                  </div>
                </WrapperTag>
              );
            })}
          </div>

          {mode === 'own' && unlockedSlots < ROADSIDE_MAX_SLOTS && (
            <div className="mt-3 text-center text-[11.5px] font-extrabold text-[#FFF6DC] drop-shadow-sm">
              Unlock slot #{unlockedSlots + 1} for {nextUnlockCost} Diamonds to sell even more goods at once.
            </div>
          )}
        </div>

        {/* ==================== "PUT ON SALE" SUB-MODAL OVERLAY ==================== */}
        {mode === 'own' && sellingSlotIndex !== null && (
          <div
            className="absolute inset-0 z-30 bg-black/55 flex items-center justify-center p-2.5 sm:p-4"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setSellingSlotIndex(null);
            }}
          >
            <div className="w-full max-w-[540px] max-h-[82dvh] flex flex-col rounded-3xl bg-[#FFF8E3] border-[4px] border-[#784214] shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-gradient-to-b from-[#C87B35] to-[#9E571C] border-b-[3px] border-[#6A360D]">
                <h3 className="font-display text-[18px] font-bold text-white text-outline-brown">
                  Put on Sale · Crate #{sellingSlotIndex + 1}
                </h3>
                <button
                  type="button"
                  onClick={() => setSellingSlotIndex(null)}
                  aria-label="Cancel listing"
                  className="game-btn w-9 h-9 cursor-pointer"
                >
                  <img
                    src={CANCEL_BTN_URL}
                    alt="Close"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto farm-scroll p-3.5 space-y-3">
                {/* Silo / Barn Picker Switch */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerTab('silo');
                      handleSelectPickerItem('wheat');
                    }}
                    className={`game-btn flex-1 py-1.5 px-3 rounded-xl border-2 text-[12.5px] font-extrabold cursor-pointer ${
                      pickerTab === 'silo'
                        ? 'bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
                        : 'bg-[#F5ECD4] border-[#D4B47B] text-[#7D4D1D]'
                    }`}
                  >
                    Silo (Crops)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerTab('barn');
                      handleSelectPickerItem('egg');
                    }}
                    className={`game-btn flex-1 py-1.5 px-3 rounded-xl border-2 text-[12.5px] font-extrabold cursor-pointer ${
                      pickerTab === 'barn'
                        ? 'bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-[#8A5205] text-[#4E2402]'
                        : 'bg-[#F5ECD4] border-[#D4B47B] text-[#7D4D1D]'
                    }`}
                  >
                    Barn (Goods & Saws)
                  </button>
                </div>

                {/* Item Selection Row */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {(pickerTab === 'silo' ? siloItems : barnItems).map((itemId) => {
                    const count = playerState.inventory[itemId];
                    const isSelected = selectedItem === itemId;
                    return (
                      <button
                        key={itemId}
                        type="button"
                        onClick={() => handleSelectPickerItem(itemId)}
                        className={`game-btn relative rounded-2xl border-2 p-2 flex flex-col items-center gap-1 cursor-pointer ${
                          isSelected
                            ? 'bg-[#FFEFA8] border-[#D98218] shadow-sm'
                            : 'bg-[#FFFDF5] border-[#DEC493] hover:bg-[#FAF0D4]'
                        } ${count === 0 ? 'opacity-50' : ''}`}
                      >
                        <ItemIcon itemId={itemId} className="w-9 h-9" />
                        <span className="text-[11px] font-extrabold text-[#4E280A] truncate w-full text-center">
                          {ITEM_NAMES[itemId]}
                        </span>
                        <span className="text-[10.5px] font-black text-[#8A5622] tabular-nums">
                          Stock: {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quantity & Price Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Quantity */}
                  <div className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[12px] font-extrabold text-[#6E3E14]">Quantity (max 10)</span>
                      <button
                        type="button"
                        disabled={stockForSelected <= 0}
                        onClick={handleMaxQty}
                        className="text-[11px] font-black text-[#1971C2] hover:underline cursor-pointer disabled:opacity-40"
                      >
                        Max ({Math.min(10, stockForSelected)})
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleChangeQty(-1)}
                        disabled={qty <= 1}
                        className="game-btn w-9 h-9 rounded-xl bg-[#F5E6C2] border-2 border-[#B5813E] flex items-center justify-center text-[#5A2B09] cursor-pointer disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4 stroke-[3]" />
                      </button>
                      <span className="font-display text-[22px] font-bold text-[#4E280A] tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleChangeQty(1)}
                        disabled={qty >= Math.min(10, stockForSelected)}
                        className="game-btn w-9 h-9 rounded-xl bg-[#F5E6C2] border-2 border-[#B5813E] flex items-center justify-center text-[#5A2B09] cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4 stroke-[3]" />
                      </button>
                    </div>
                  </div>

                  {/* Coin Price */}
                  <div className="rounded-2xl bg-[#FFFDF4] border-2 border-[#D4B47B] p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[12px] font-extrabold text-[#6E3E14]">Total Price</span>
                      <div className="flex items-center gap-1.5 text-[10.5px] font-black">
                        <button
                          type="button"
                          onClick={() => setPrice(activeBounds.min)}
                          className="text-[#8A5622] hover:text-[#4E280A] cursor-pointer"
                        >
                          Min
                        </button>
                        <span className="text-[#C9AF82]">/</span>
                        <button
                          type="button"
                          onClick={() => setPrice(activeBounds.defaultPrice)}
                          className="text-[#8A5622] hover:text-[#4E280A] cursor-pointer"
                        >
                          Base
                        </button>
                        <span className="text-[#C9AF82]">/</span>
                        <button
                          type="button"
                          onClick={() => setPrice(activeBounds.max)}
                          className="text-[#2B8A3E] hover:underline cursor-pointer"
                        >
                          Max
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPrice((p) => Math.max(activeBounds.min, p - Math.max(1, Math.round(qty * 2))))
                        }
                        disabled={price <= activeBounds.min}
                        className="game-btn w-9 h-9 rounded-xl bg-[#F5E6C2] border-2 border-[#B5813E] flex items-center justify-center text-[#5A2B09] cursor-pointer disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4 stroke-[3]" />
                      </button>
                      <div className="flex items-center gap-1 font-display text-[20px] font-bold text-[#7A4204] tabular-nums">
                        <CoinIcon className="w-5 h-5" />
                        <span>{price}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPrice((p) => Math.min(activeBounds.max, p + Math.max(1, Math.round(qty * 2))))
                        }
                        disabled={price >= activeBounds.max}
                        className="game-btn w-9 h-9 rounded-xl bg-[#F5E6C2] border-2 border-[#B5813E] flex items-center justify-center text-[#5A2B09] cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4 stroke-[3]" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Advertise in Newspaper Toggle */}
                <button
                  type="button"
                  disabled={!isFreeAdReady}
                  onClick={() => setAdvertise((a) => !a)}
                  className={`game-btn w-full rounded-2xl border-2 p-3 flex items-center justify-between gap-3 text-left cursor-pointer ${
                    advertise && isFreeAdReady
                      ? 'bg-[#FFF2C2] border-[#E08E1B]'
                      : 'bg-[#FAF2DE] border-[#D4B47B]'
                  } ${!isFreeAdReady ? 'opacity-65 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl border-2 flex items-center justify-center shrink-0 ${
                        advertise && isFreeAdReady
                          ? 'bg-[#F08C00] border-[#8A4600] text-white'
                          : 'bg-[#EFE2C1] border-[#C4A671] text-[#8A5A2B]'
                      }`}
                    >
                      <Megaphone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-[14px] font-bold text-[#4E280A]">
                        Advertise in The Daily Dirt
                      </div>
                      <div className="text-[11px] font-bold text-[#7D4D1D]">
                        {isFreeAdReady
                          ? 'Free megaphone ad · Simulated farmers buy 3x faster!'
                          : `Free ad recharging (${formatTimerSeconds(freeAdSecsLeft)} left)`}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 ${
                      advertise && isFreeAdReady
                        ? 'bg-[#2FB344] border-[#1A6326] text-white'
                        : 'bg-white border-[#C4A671]'
                    }`}
                  >
                    {advertise && isFreeAdReady && <Check className="w-4 h-4 stroke-[3]" />}
                  </div>
                </button>

                {/* Confirm Put on Sale CTA */}
                <button
                  type="button"
                  disabled={!canConfirmListing}
                  onClick={() => {
                    if (!canConfirmListing || sellingSlotIndex === null || !onListItem) return;
                    const ok = onListItem(
                      sellingSlotIndex,
                      selectedItem,
                      qty,
                      price,
                      advertise && isFreeAdReady
                    );
                    if (ok) setSellingSlotIndex(null);
                  }}
                  className={`game-btn w-full py-2.5 px-4 rounded-2xl border-[3px] font-display text-[16px] font-bold flex items-center justify-center gap-2 cursor-pointer ${
                    canConfirmListing
                      ? 'bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-[#195E10] text-white shadow-md'
                      : 'bg-[#E5D7B9] border-[#BFA982] text-[#8A7554] cursor-not-allowed'
                  }`}
                >
                  <Store className="w-5 h-5" />
                  <span>
                    {stockForSelected <= 0
                      ? `No ${ITEM_NAMES[selectedItem]} in stock`
                      : `Put ${qty} ${ITEM_NAMES[selectedItem]} on Sale for ${price} Coins`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- 2. Two-Page Daily Dirt Newspaper Marketplace Modal ---------------- */
export const DailyDirtNewspaperModal: React.FC<{
  edition: number;
  listings: NewspaperListing[];
  nextRefreshAt: number;
  now: number;
  onSelectListing: (listing: NewspaperListing) => void;
  onManualRefresh: () => void;
  onClose: () => void;
}> = ({
  edition,
  listings,
  nextRefreshAt,
  now,
  onSelectListing,
  onManualRefresh,
  onClose,
}) => {
  const secsToRefresh = Math.max(
    0,
    Math.min(Math.ceil(NEWSPAPER_REFRESH_MS / 1000), Math.ceil((nextRefreshAt - now) / 1000))
  );
  const leftPage = listings.slice(0, 4);
  const rightPage = listings.slice(4, 8);

  const renderAdCard = (listing: NewspaperListing) => {
    const crate = listing.shopCrates[listing.featuredCrateIndex];
    const isSold = crate?.status === 'sold';
    return (
      <button
        key={listing.id}
        type="button"
        onClick={() => onSelectListing(listing)}
        className={`game-btn group relative w-full text-left rounded-xl border-2 p-2.5 flex items-center gap-2.5 transition-all cursor-pointer ${
          isSold
            ? 'bg-[#E8DEC4]/80 border-[#C4B28C] opacity-75'
            : 'bg-[#FDF6E3] border-[#B89D6B] hover:border-[#8C521B] hover:bg-[#FFFBF0] shadow-[0_2px_0_rgba(110,72,26,0.2)]'
        }`}
      >
        {/* Newspaper Print Item Frame */}
        <div className="relative w-14 h-14 rounded-xl bg-[#F3E5C2] border-2 border-[#C7AD7B] flex items-center justify-center shrink-0">
          <ItemIcon itemId={listing.itemId} className="w-11 h-11" />
          <span className="absolute -bottom-1 -right-1 font-display text-[13px] font-bold text-white text-outline-dark tabular-nums">
            x{listing.qty}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display text-[13.5px] font-bold text-[#3D220A] truncate">
                {listing.sellerName}
              </span>
              {listing.isRealPlayer && listing.sellerFarmId && (
                <span className="px-1.5 py-0.5 rounded bg-[#E6FCF5] border border-[#20C997] text-[#087F5B] text-[9px] font-black tracking-wide shrink-0">
                  {listing.sellerFarmId}
                </span>
              )}
            </div>
            <span className="text-[10.5px] font-extrabold text-[#7D562C] tabular-nums shrink-0">
              Lv.{listing.sellerLevel}
            </span>
          </div>
          <div className="text-[11px] font-bold text-[#6E4920] truncate">
            {listing.headline}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 font-display text-[14px] font-bold text-[#7A3F04] tabular-nums">
              <CoinIcon className="w-4 h-4" />
              <span>{listing.price}</span>
            </span>

            {isSold ? (
              <span className="text-[10px] font-black uppercase text-[#B82525] tracking-wider">
                Sold
              </span>
            ) : listing.isBargain ? (
              <span className="text-[10px] font-black uppercase text-[#247A2D] tracking-wide">
                Great Deal
              </span>
            ) : (
              <span className="text-[10.5px] font-extrabold text-[#1971C2] group-hover:underline">
                Visit Shop
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[840px] max-h-[90dvh] flex flex-col rounded-2xl bg-[#EFE0BE] border-[4px] border-[#6E481F] shadow-[0_20px_48px_rgba(18,10,2,0.65)] overflow-hidden">
        {/* Classic Broadsheet Masthead */}
        <div className="relative px-4 py-3 bg-[#E6D1A5] border-b-[3px] border-double border-[#6E481F] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={NEWSPAPER_MAILBOX_URL}
              alt="Daily Dirt"
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-10 h-10 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-[20px] sm:text-[24px] font-bold tracking-wider text-[#3A2008] leading-none">
                THE DAILY DIRT
              </h2>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] font-extrabold text-[#6E4B22] tabular-nums">
                <span>Valley Farm Classifieds · Edition #{edition}</span>
                <span aria-hidden="true">·</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Fresh ads in {secsToRefresh}s
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onManualRefresh}
              className="game-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-2 border-[#8A5205] text-[#4E2402] text-[12px] font-extrabold cursor-pointer whitespace-nowrap shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Edition</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Daily Dirt Newspaper"
              className="game-btn w-10 h-10 cursor-pointer shrink-0"
            >
              <img
                src={CANCEL_BTN_URL}
                alt="Close"
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-contain pointer-events-none"
              />
            </button>
          </div>
        </div>

        {/* Two-Page Open Newspaper Spread */}
        <div className="flex-1 overflow-y-auto farm-scroll p-3 sm:p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-0 rounded-xl bg-[#F5E9CE] border-2 border-[#BDA16E] shadow-inner overflow-hidden">
            {/* Left Page */}
            <div className="p-3 sm:p-3.5 space-y-2.5 md:border-r-2 md:border-[#C9B080] md:shadow-[inset_-12px_0_16px_-12px_rgba(84,52,16,0.28)]">
              <div className="flex items-center justify-between border-b border-[#C9B080] pb-1 text-[11px] font-extrabold text-[#704A1F]">
                <span>Page 1 · Featured Harvests</span>
                <span>Tap any ad to visit shop</span>
              </div>
              {leftPage.map(renderAdCard)}
            </div>

            {/* Right Page */}
            <div className="p-3 sm:p-3.5 space-y-2.5 md:shadow-[inset_12px_0_16px_-12px_rgba(84,52,16,0.28)]">
              <div className="flex items-center justify-between border-b border-[#C9B080] pb-1 text-[11px] font-extrabold text-[#704A1F]">
                <span>Page 2 · Tools & Valley Bargains</span>
                <span>All crates real-time</span>
              </div>
              {rightPage.map(renderAdCard)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- 3. Hay Day Bottom Friends Ribbon Drawer ---------------- */
export const FriendsDrawer: React.FC<{
  myFarmId: string;
  myFarmName: string;
  friends: FriendFarmProfile[];
  visitingFriendId: string | null;
  onSearchAddFriend: (rawFarmId: string) => Promise<{ ok: boolean; message: string }>;
  onVisitFriend: (friend: FriendFarmProfile) => void;
  onClose: () => void;
}> = ({
  myFarmId,
  myFarmName,
  friends,
  visitingFriendId,
  onSearchAddFriend,
  onVisitFriend,
  onClose,
}) => {
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchFeedback, setSearchFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [copiedMyId, setCopiedMyId] = useState(false);

  const handleCopyMyId = async () => {
    try {
      await navigator.clipboard.writeText(myFarmId);
    } catch {
      const el = document.createElement('textarea');
      el.value = myFarmId;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedMyId(true);
    window.setTimeout(() => setCopiedMyId(false), 1800);
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchInput.trim() || searching) return;
    setSearching(true);
    setSearchFeedback(null);
    try {
      const res = await onSearchAddFriend(searchInput);
      setSearchFeedback(res);
      if (res.ok) {
        setSearchInput('');
      }
    } catch {
      setSearchFeedback({ ok: false, message: 'Connection error, please try again.' });
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 pointer-events-none flex flex-col justify-end">
      <div className="pointer-events-auto mx-2 sm:mx-3 mb-2 rounded-3xl bg-[#FFF6DC]/98 border-[3.5px] border-[#784214] shadow-[0_-10px_30px_rgba(32,14,2,0.45)] overflow-hidden">
        {/* Friends Drawer Header + My Farm ID + Copy Button */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-gradient-to-b from-[#D48A3B] to-[#A65E1E] border-b-2 border-[#6B370E]">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-5 h-5 text-[#FFF4CC] shrink-0" />
            <h3 className="font-display text-[15.5px] sm:text-[16.5px] font-bold text-white text-outline-brown truncate">
              Neighborhood Friends
            </h3>
            <div className="flex items-center gap-1.5 rounded-xl bg-[#5A2D0B]/85 border border-[#FFD97D]/70 px-2 py-0.5 text-[11px] font-extrabold text-[#FFF4D2]">
              <span className="hidden md:inline text-[#FCD98D]">{myFarmName} ·</span>
              <span className="tracking-wider text-[#FFE680]">{myFarmId}</span>
              <button
                type="button"
                onClick={handleCopyMyId}
                className={`game-btn flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black cursor-pointer ${
                  copiedMyId
                    ? 'bg-[#2FB344] text-white'
                    : 'bg-[#FFE66D] text-[#4E2402]'
                }`}
              >
                {copiedMyId ? <Check className="w-3 h-3 stroke-[3]" /> : <Copy className="w-3 h-3" />}
                <span>{copiedMyId ? 'Copied' : 'Copy ID'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Search & Add Real Friend by Farm ID */}
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#8A5A2B] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value.toUpperCase());
                    if (searchFeedback) setSearchFeedback(null);
                  }}
                  placeholder="Add Farm ID (FD-8392)"
                  aria-label="Search and add friend by Farm ID"
                  className="w-[162px] sm:w-[196px] pl-7 pr-2 py-1 rounded-xl bg-[#FFFDF5] border-2 border-[#6B370E] text-[11.5px] font-extrabold text-[#4E280A] uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal placeholder:text-[#9E784B] outline-none focus:border-[#FFE066]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchInput.trim()}
                className="game-btn flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-2 border-[#185B0F] text-white text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>{searching ? '...' : 'Add'}</span>
              </button>
            </form>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Friends Bar"
              className="game-btn w-8 h-8 cursor-pointer shrink-0"
            >
              <img
                src={CANCEL_BTN_URL}
                alt="Close"
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-contain pointer-events-none"
              />
            </button>
          </div>
        </div>

        {/* Inline Feedback Banner for Friend ID Search */}
        {searchFeedback && (
          <div
            className={`px-4 py-1 text-[11.5px] font-extrabold border-b ${
              searchFeedback.ok
                ? 'bg-[#EBFBEE] border-[#8CE99A] text-[#1E6E2B]'
                : 'bg-[#FFF5F5] border-[#FFA8A8] text-[#C92A2A]'
            }`}
          >
            {searchFeedback.message}
          </div>
        )}

        {/* Horizontal Scrollable Friends Cards */}
        <div className="flex items-stretch gap-2.5 overflow-x-auto farm-scroll px-3 py-2.5">
          {friends.map((friend) => {
            const activeCount = friend.shopCrates.filter((c) => c.status === 'listed').length;
            const isCurrentlyVisiting = visitingFriendId === friend.id;

            return (
              <div
                key={friend.id}
                className={`relative shrink-0 w-[166px] rounded-2xl border-2 p-2.5 flex flex-col justify-between gap-2 transition-colors ${
                  isCurrentlyVisiting
                    ? 'bg-[#EBFBEE] border-[#2F9E44] shadow-sm'
                    : friend.isRealPlayer
                    ? 'bg-[#E6FCF5] border-[#12B886]'
                    : friend.isGreg
                    ? 'bg-[#FFF5CC] border-[#E09F1F]'
                    : 'bg-[#FFFDF5] border-[#D9BC84]'
                }`}
              >
                {/* Avatar + Level + Badges */}
                <div className="flex items-center gap-2">
                  <div
                    className="relative w-11 h-11 rounded-2xl border-2 border-[#784214] overflow-hidden flex items-center justify-center shrink-0 shadow-sm"
                    style={{ backgroundColor: friend.avatarColor }}
                  >
                    {friend.avatarUrl && !failedAvatars[friend.id] ? (
                      <img
                        src={friend.avatarUrl}
                        alt={friend.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedAvatars((prev) => ({ ...prev, [friend.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-[15px] font-bold text-white">
                        {friend.avatarInitials}
                      </span>
                    )}
                    {/* Level star badge */}
                    <div className="absolute -bottom-1 -right-1 w-6 h-6 flex items-center justify-center">
                      <StarLevelIcon className="w-6 h-6" />
                      <span className="absolute text-[9px] font-black text-white text-outline-dark tabular-nums">
                        {friend.level}
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="font-display text-[13.5px] font-bold text-[#4E280A] leading-tight truncate">
                      {friend.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-extrabold text-[#7D4D1D] tabular-nums">
                      {activeCount > 0 ? (
                        <span className="flex items-center gap-0.5 text-[#247A2D]">
                          <ShoppingBag className="w-3 h-3 shrink-0" />
                          <span>{activeCount} on sale</span>
                        </span>
                      ) : (
                        <span>Shop empty</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Real Farm ID / Help / Greg highlight line */}
                <div className="flex items-center justify-between text-[10px] font-extrabold">
                  {friend.isRealPlayer && friend.farmId ? (
                    <span className="px-1.5 py-0.5 rounded bg-[#0CA678] text-white tracking-wider">
                      ID: {friend.farmId}
                    </span>
                  ) : friend.needsHelp ? (
                    <span className="flex items-center gap-1 text-[#D9480F]">
                      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Needs Help!</span>
                    </span>
                  ) : friend.isGreg ? (
                    <span className="flex items-center gap-1 text-[#B06C00]">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Daily Bargains</span>
                    </span>
                  ) : (
                    <span className="text-[#8E6538] truncate">{friend.tagline}</span>
                  )}
                </div>

                {/* Visit Farm CTA */}
                <button
                  type="button"
                  onClick={() => onVisitFriend(friend)}
                  className={`game-btn w-full py-1.5 px-2.5 rounded-xl border-2 text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer ${
                    isCurrentlyVisiting
                      ? 'bg-[#2FB344] border-[#1A6326] text-white'
                      : 'bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-[#195E10] text-white shadow-sm'
                  }`}
                >
                  {isCurrentlyVisiting ? 'Viewing Farm' : 'Visit Farm'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
