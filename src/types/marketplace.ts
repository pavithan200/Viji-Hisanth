import {
  CHICKEN_PRODUCTION_FAST_MS,
  CROP_DEFS,
  DEFAULT_BUILDING_POSITIONS,
  FarmDecor,
  GameState,
  ITEM_SELL_PRICE,
  ItemId,
  PlotState,
  RoadsideCrate,
  VILLAGER_PROFILES,
  WildTree,
  createInitialGameState,
  createInitialRoadsideCrates,
  createInitialWildTrees,
} from './game';
import type { SavedFarmAccount } from '../services/cloudStorage';

export const NEWSPAPER_REFRESH_MS = 60_000;

export interface FriendFarmProfile {
  id: string;
  farmId?: string;
  isRealPlayer?: boolean;
  name: string;
  level: number;
  tagline: string;
  isGreg?: boolean;
  avatarUrl?: string;
  avatarColor: string;
  avatarInitials: string;
  needsHelp: boolean;
  helpedAt?: number;
  shopCrates: RoadsideCrate[];
  farmState: GameState;
}

export interface NewspaperListing {
  id: string;
  sellerId: string;
  sellerFarmId?: string;
  isRealPlayer?: boolean;
  sellerName: string;
  sellerLevel: number;
  avatarUrl?: string;
  avatarColor: string;
  avatarInitials: string;
  isFriend: boolean;
  featuredCrateIndex: number;
  itemId: ItemId;
  qty: number;
  price: number;
  isBargain: boolean;
  headline: string;
  shopCrates: RoadsideCrate[];
  farmProfile: FriendFarmProfile;
}

export const SIMULATED_BUYER_NAMES = [
  'Greg',
  'Kalu Farm',
  'Sunny Acres',
  'Green Valley',
  "Tom's Farm",
  'Maple Ridge',
  'Bluebell Barn',
  'Farmer Clara',
  'Peach Orchard',
  'Clover Hollow',
];

/**
 * Hay Day-style price bounds for a Roadside Shop listing (min = 1/ea, default = base value, max = ~3.6x base).
 */
export function getRoadsidePriceBounds(itemId: ItemId, qty: number) {
  const safeQty = Math.max(1, Math.min(10, qty));
  const unitBase = ITEM_SELL_PRICE[itemId];
  const min = safeQty;
  const defaultPrice = Math.max(min, Math.round(unitBase * safeQty));
  const max = Math.max(defaultPrice + safeQty, Math.round(unitBase * 3.6 * safeQty));
  return { min, defaultPrice, max };
}

export function isSiloItem(itemId: ItemId): boolean {
  return itemId === 'wheat' || itemId === 'corn';
}

function buildCustomFriendFarmState(config: {
  level: number;
  plots: { gx: number; gy: number; crop: 'wheat' | 'corn' | null; ripe?: boolean }[];
  decors: {
    type: FarmDecor['type'];
    gx: number;
    gy: number;
    chickens?: number;
  }[];
  barnPos?: { gx: number; gy: number };
  siloPos?: { gx: number; gy: number };
  bakeryPos?: { gx: number; gy: number };
  feedMillPos?: { gx: number; gy: number };
  extraClearRadius?: number;
}): GameState {
  const now = Date.now();
  const base = createInitialGameState();

  const plots: PlotState[] = config.plots.map((p, idx) => ({
    id: `fplot_${idx}_${p.gx}_${p.gy}`,
    gx: p.gx,
    gy: p.gy,
    crop: p.crop,
    plantedAt:
      p.crop === null
        ? null
        : p.ripe
        ? now - CROP_DEFS[p.crop].growthMs - 5000
        : now - Math.round(CROP_DEFS[p.crop].growthMs * 0.55),
    growthMs: p.crop ? CROP_DEFS[p.crop].growthMs : 0,
  }));

  const decors: FarmDecor[] = config.decors.map((d, idx) => ({
    id: `fdecor_${idx}_${d.type}`,
    type: d.type,
    gx: d.gx,
    gy: d.gy,
    placedAt: now - 100_000,
    lastCollectedAt: now,
    chickens:
      d.type === 'chicken_coop'
        ? Array.from({ length: d.chickens ?? 4 }, (_, ci) => ({
            id: `fchick_${idx}_${ci}`,
            phase: ci % 3 === 0 ? 'ready' : 'producing',
            stateStartedAt: now - 3000 * ci,
            productionMs: CHICKEN_PRODUCTION_FAST_MS * 8,
            seed: ((idx + 1) * 0.17 + ci * 0.23) % 1,
          }))
        : undefined,
  }));

  const bPos = {
    barn: config.barnPos ?? { ...DEFAULT_BUILDING_POSITIONS.barn },
    silo: config.siloPos ?? { ...DEFAULT_BUILDING_POSITIONS.silo },
    bakery: config.bakeryPos ?? { ...DEFAULT_BUILDING_POSITIONS.bakery },
    feed_mill: config.feedMillPos ?? { ...DEFAULT_BUILDING_POSITIONS.feed_mill },
  };

  // Clear wild trees around friend's custom layout so their farmstead looks uniquely expanded
  const clearRad = config.extraClearRadius ?? 1.5;
  const wildTrees: WildTree[] = createInitialWildTrees().filter((wt) => {
    const tx = Math.round(wt.gx);
    const ty = Math.round(wt.gy);
    if (Math.hypot(tx - 3, ty - 3.5) < 4.5 + clearRad) return false;
    if (plots.some((pl) => Math.abs(pl.gx - tx) <= 1 && Math.abs(pl.gy - ty) <= 1)) return false;
    if (decors.some((dc) => Math.abs(dc.gx - tx) <= 1 && Math.abs(dc.gy - ty) <= 1)) return false;
    return true;
  });

  return {
    ...base,
    level: config.level,
    barnPainted: true,
    siloPainted: true,
    plots,
    decors,
    wildTrees,
    buildingPositions: bPos,
    bakeryQueue: [],
    bakeryReady: [],
    feedMillQueue: [],
    feedMillReady: 0,
  };
}

function makeCratesFromStock(
  specs: { itemId: ItemId; qty: number; priceMultiplier?: number; advertised?: boolean }[],
  totalSlots = 6
): RoadsideCrate[] {
  const crates: RoadsideCrate[] = Array.from({ length: totalSlots }, (_, index) => ({
    index,
    status: 'empty' as const,
  }));

  specs.slice(0, totalSlots).forEach((sp, i) => {
    const bounds = getRoadsidePriceBounds(sp.itemId, sp.qty);
    const mult = sp.priceMultiplier ?? 1;
    const rawPrice = Math.round(bounds.defaultPrice * mult);
    const price = Math.max(bounds.min, Math.min(bounds.max, rawPrice));
    crates[i] = {
      index: i,
      status: 'listed',
      itemId: sp.itemId,
      qty: sp.qty,
      price,
      advertised: sp.advertised ?? i === 0,
      listedAt: Date.now() - 10_000,
    };
  });

  return crates;
}

export function createInitialFriends(): FriendFarmProfile[] {
  return [
    {
      id: 'friend_greg',
      name: "Greg's Farm",
      level: 42,
      tagline: 'Neighborhood mentor · Daily bargain crates!',
      isGreg: true,
      avatarUrl: VILLAGER_PROFILES.gus.avatar,
      avatarColor: '#D97706',
      avatarInitials: 'GF',
      needsHelp: false,
      shopCrates: makeCratesFromStock([
        { itemId: 'saw', qty: 2, priceMultiplier: 0.72, advertised: true },
        { itemId: 'wheat', qty: 10, priceMultiplier: 0.5 },
        { itemId: 'egg', qty: 4, priceMultiplier: 0.8 },
        { itemId: 'bread', qty: 3, priceMultiplier: 0.85 },
        { itemId: 'chicken_feed', qty: 6, priceMultiplier: 0.7 },
        { itemId: 'corn', qty: 8, priceMultiplier: 0.65 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 42,
        barnPos: { gx: 0.5, gy: 0.8 },
        siloPos: { gx: 2.2, gy: 0.6 },
        bakeryPos: { gx: 4.1, gy: 1.0 },
        feedMillPos: { gx: 5.7, gy: 1.2 },
        extraClearRadius: 3.5,
        plots: [
          { gx: 1, gy: 3, crop: 'wheat', ripe: true },
          { gx: 2, gy: 3, crop: 'wheat', ripe: true },
          { gx: 3, gy: 3, crop: 'wheat', ripe: true },
          { gx: 4, gy: 3, crop: 'corn', ripe: true },
          { gx: 5, gy: 3, crop: 'corn', ripe: true },
          { gx: 1, gy: 4, crop: 'wheat', ripe: true },
          { gx: 2, gy: 4, crop: 'wheat', ripe: true },
          { gx: 3, gy: 4, crop: 'corn', ripe: true },
          { gx: 4, gy: 4, crop: 'corn', ripe: true },
          { gx: 5, gy: 4, crop: 'wheat', ripe: true },
          { gx: 2, gy: 5, crop: 'corn', ripe: false },
          { gx: 3, gy: 5, crop: 'wheat', ripe: true },
        ],
        decors: [
          { type: 'windmill', gx: 5, gy: -1 },
          { type: 'chicken_coop', gx: 1, gy: 6, chickens: 6 },
          { type: 'sheep_pen', gx: -1, gy: 4 },
          { type: 'cow_pasture', gx: -1, gy: 6 },
          { type: 'scarecrow', gx: 4, gy: 5 },
          { type: 'sunflower_patch', gx: 6, gy: 3 },
          { type: 'sunflower_patch', gx: 6, gy: 4 },
          { type: 'hay_bales', gx: 0, gy: 3 },
        ],
      }),
    },
    {
      id: 'friend_kalu',
      name: 'Kalu Farm',
      level: 18,
      tagline: 'Golden wheat fields & fresh farm eggs',
      avatarUrl: VILLAGER_PROFILES.clara.avatar,
      avatarColor: '#2B8A3E',
      avatarInitials: 'KF',
      needsHelp: true,
      shopCrates: makeCratesFromStock([
        { itemId: 'egg', qty: 6, priceMultiplier: 1.0, advertised: true },
        { itemId: 'wheat', qty: 10, priceMultiplier: 0.9 },
        { itemId: 'chicken_feed', qty: 5, priceMultiplier: 1.1 },
        { itemId: 'saw', qty: 1, priceMultiplier: 1.2 },
        { itemId: 'corn', qty: 6, priceMultiplier: 1.0 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 18,
        barnPos: { gx: 1.2, gy: 1.4 },
        siloPos: { gx: 2.8, gy: 1.4 },
        bakeryPos: { gx: 4.5, gy: 1.5 },
        feedMillPos: { gx: 5.8, gy: 2.3 },
        extraClearRadius: 2.2,
        plots: [
          { gx: 2, gy: 3, crop: 'wheat', ripe: true },
          { gx: 3, gy: 3, crop: 'wheat', ripe: true },
          { gx: 4, gy: 3, crop: 'wheat', ripe: true },
          { gx: 2, gy: 4, crop: 'corn', ripe: true },
          { gx: 3, gy: 4, crop: 'corn', ripe: true },
          { gx: 4, gy: 4, crop: 'wheat', ripe: true },
          { gx: 2, gy: 5, crop: 'wheat', ripe: false },
          { gx: 3, gy: 5, crop: 'corn', ripe: true },
          { gx: 4, gy: 5, crop: 'wheat', ripe: true },
        ],
        decors: [
          { type: 'chicken_coop', gx: 0, gy: 5, chickens: 5 },
          { type: 'chicken_coop', gx: 1, gy: 7, chickens: 4 },
          { type: 'sunflower_patch', gx: 5, gy: 4 },
          { type: 'sunflower_patch', gx: 5, gy: 5 },
          { type: 'scarecrow', gx: 1, gy: 3 },
          { type: 'hay_bales', gx: 5, gy: 3 },
        ],
      }),
    },
    {
      id: 'friend_sunny',
      name: 'Sunny Acres',
      level: 14,
      tagline: 'Warm country loaves straight from the oven',
      avatarUrl: VILLAGER_PROFILES.penny.avatar,
      avatarColor: '#E67700',
      avatarInitials: 'SA',
      needsHelp: false,
      shopCrates: makeCratesFromStock([
        { itemId: 'bread', qty: 4, priceMultiplier: 1.05, advertised: true },
        { itemId: 'cornbread', qty: 2, priceMultiplier: 1.15 },
        { itemId: 'corn', qty: 8, priceMultiplier: 0.9 },
        { itemId: 'wheat', qty: 10, priceMultiplier: 0.85 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 14,
        barnPos: { gx: 0.8, gy: 1.6 },
        siloPos: { gx: 2.3, gy: 1.5 },
        bakeryPos: { gx: 3.9, gy: 1.6 },
        feedMillPos: { gx: 5.5, gy: 1.6 },
        extraClearRadius: 1.8,
        plots: [
          { gx: 1, gy: 4, crop: 'corn', ripe: true },
          { gx: 2, gy: 4, crop: 'corn', ripe: true },
          { gx: 3, gy: 4, crop: 'corn', ripe: true },
          { gx: 4, gy: 4, crop: 'corn', ripe: true },
          { gx: 1, gy: 5, crop: 'wheat', ripe: true },
          { gx: 2, gy: 5, crop: 'wheat', ripe: true },
          { gx: 3, gy: 5, crop: 'wheat', ripe: false },
          { gx: 4, gy: 5, crop: 'wheat', ripe: true },
        ],
        decors: [
          { type: 'windmill', gx: 5, gy: 4 },
          { type: 'chicken_coop', gx: 2, gy: 6, chickens: 4 },
          { type: 'sunflower_patch', gx: 5, gy: 5 },
          { type: 'hay_bales', gx: 3, gy: 3 },
          { type: 'pine_tree', gx: 0, gy: 3 },
        ],
      }),
    },
    {
      id: 'friend_green_valley',
      name: 'Green Valley',
      level: 24,
      tagline: 'Pasture pastures, lush trees & clearing tools',
      avatarUrl: VILLAGER_PROFILES.barnaby.avatar,
      avatarColor: '#1971C2',
      avatarInitials: 'GV',
      needsHelp: true,
      shopCrates: makeCratesFromStock([
        { itemId: 'saw', qty: 3, priceMultiplier: 1.1, advertised: true },
        { itemId: 'corn', qty: 10, priceMultiplier: 0.95 },
        { itemId: 'egg', qty: 5, priceMultiplier: 1.0 },
        { itemId: 'bread', qty: 3, priceMultiplier: 1.1 },
        { itemId: 'wheat', qty: 10, priceMultiplier: 0.8 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 24,
        barnPos: { gx: 0.9, gy: 1.3 },
        siloPos: { gx: 2.6, gy: 1.1 },
        bakeryPos: { gx: 4.3, gy: 1.3 },
        feedMillPos: { gx: 5.6, gy: 1.9 },
        extraClearRadius: 2.8,
        plots: [
          { gx: 2, gy: 3, crop: 'wheat', ripe: true },
          { gx: 3, gy: 3, crop: 'corn', ripe: true },
          { gx: 4, gy: 3, crop: 'wheat', ripe: true },
          { gx: 2, gy: 4, crop: 'corn', ripe: true },
          { gx: 3, gy: 4, crop: 'wheat', ripe: true },
          { gx: 4, gy: 4, crop: 'corn', ripe: true },
          { gx: 2, gy: 5, crop: 'wheat', ripe: true },
          { gx: 3, gy: 5, crop: 'corn', ripe: false },
        ],
        decors: [
          { type: 'sheep_pen', gx: 0, gy: 4 },
          { type: 'cow_pasture', gx: 1, gy: 6 },
          { type: 'chicken_coop', gx: 4, gy: 6, chickens: 6 },
          { type: 'scarecrow', gx: 5, gy: 4 },
          { type: 'sunflower_patch', gx: 5, gy: 5 },
          { type: 'pine_tree', gx: -1, gy: 2 },
        ],
      }),
    },
    {
      id: 'friend_tom',
      name: "Tom's Farm",
      level: 29,
      tagline: 'Rare Saws, Cornbread & express barn stock',
      avatarColor: '#C92A2A',
      avatarInitials: 'TF',
      needsHelp: false,
      shopCrates: makeCratesFromStock([
        { itemId: 'cornbread', qty: 3, priceMultiplier: 1.2, advertised: true },
        { itemId: 'saw', qty: 2, priceMultiplier: 1.05 },
        { itemId: 'egg', qty: 6, priceMultiplier: 1.1 },
        { itemId: 'chicken_feed', qty: 9, priceMultiplier: 0.95 },
        { itemId: 'bread', qty: 4, priceMultiplier: 1.0 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 29,
        barnPos: { gx: 1.4, gy: 1.2 },
        siloPos: { gx: 3.1, gy: 1.1 },
        bakeryPos: { gx: 4.8, gy: 1.4 },
        feedMillPos: { gx: 5.9, gy: 2.5 },
        extraClearRadius: 3.0,
        plots: [
          { gx: 1, gy: 4, crop: 'wheat', ripe: true },
          { gx: 2, gy: 4, crop: 'wheat', ripe: true },
          { gx: 3, gy: 4, crop: 'wheat', ripe: true },
          { gx: 4, gy: 4, crop: 'wheat', ripe: true },
          { gx: 1, gy: 5, crop: 'corn', ripe: true },
          { gx: 2, gy: 5, crop: 'corn', ripe: true },
          { gx: 3, gy: 5, crop: 'corn', ripe: true },
          { gx: 4, gy: 5, crop: 'corn', ripe: true },
          { gx: 5, gy: 5, crop: 'corn', ripe: true },
        ],
        decors: [
          { type: 'windmill', gx: 0, gy: 3 },
          { type: 'chicken_coop', gx: 2, gy: 6, chickens: 6 },
          { type: 'cow_pasture', gx: 4, gy: 6 },
          { type: 'hay_bales', gx: 1, gy: 3 },
          { type: 'hay_bales', gx: 2, gy: 3 },
          { type: 'scarecrow', gx: 5, gy: 4 },
        ],
      }),
    },
    {
      id: 'friend_maple',
      name: 'Maple Ridge',
      level: 11,
      tagline: 'Cozy hillside crops at friendly prices',
      avatarColor: '#9C36B5',
      avatarInitials: 'MR',
      needsHelp: false,
      shopCrates: makeCratesFromStock([
        { itemId: 'wheat', qty: 10, priceMultiplier: 0.65, advertised: true },
        { itemId: 'corn', qty: 5, priceMultiplier: 0.8 },
        { itemId: 'egg', qty: 3, priceMultiplier: 0.9 },
        { itemId: 'chicken_feed', qty: 4, priceMultiplier: 0.85 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 11,
        extraClearRadius: 1.2,
        plots: [
          { gx: 2, gy: 4, crop: 'wheat', ripe: true },
          { gx: 3, gy: 4, crop: 'wheat', ripe: true },
          { gx: 4, gy: 4, crop: 'corn', ripe: true },
          { gx: 2, gy: 5, crop: 'wheat', ripe: true },
          { gx: 3, gy: 5, crop: 'corn', ripe: false },
          { gx: 4, gy: 5, crop: 'wheat', ripe: true },
        ],
        decors: [
          { type: 'chicken_coop', gx: 1, gy: 6, chickens: 3 },
          { type: 'sunflower_patch', gx: 5, gy: 4 },
          { type: 'scarecrow', gx: 1, gy: 4 },
          { type: 'pine_tree', gx: 5, gy: 6 },
        ],
      }),
    },
    {
      id: 'friend_bluebell',
      name: 'Bluebell Barn',
      level: 35,
      tagline: 'Grand poultry estate & artisan bakery',
      avatarColor: '#0B7285',
      avatarInitials: 'BB',
      needsHelp: true,
      shopCrates: makeCratesFromStock([
        { itemId: 'egg', qty: 10, priceMultiplier: 0.95, advertised: true },
        { itemId: 'saw', qty: 3, priceMultiplier: 1.0 },
        { itemId: 'cornbread', qty: 2, priceMultiplier: 1.1 },
        { itemId: 'bread', qty: 5, priceMultiplier: 0.95 },
        { itemId: 'wheat', qty: 10, priceMultiplier: 0.75 },
        { itemId: 'corn', qty: 10, priceMultiplier: 0.85 },
      ]),
      farmState: buildCustomFriendFarmState({
        level: 35,
        barnPos: { gx: 0.7, gy: 1.2 },
        siloPos: { gx: 2.3, gy: 1.1 },
        bakeryPos: { gx: 4.0, gy: 1.2 },
        feedMillPos: { gx: 5.5, gy: 1.4 },
        extraClearRadius: 3.2,
        plots: [
          { gx: 2, gy: 3, crop: 'corn', ripe: true },
          { gx: 3, gy: 3, crop: 'corn', ripe: true },
          { gx: 4, gy: 3, crop: 'wheat', ripe: true },
          { gx: 5, gy: 3, crop: 'wheat', ripe: true },
          { gx: 2, gy: 4, crop: 'wheat', ripe: true },
          { gx: 3, gy: 4, crop: 'wheat', ripe: true },
          { gx: 4, gy: 4, crop: 'corn', ripe: true },
          { gx: 5, gy: 4, crop: 'corn', ripe: true },
        ],
        decors: [
          { type: 'chicken_coop', gx: 1, gy: 5, chickens: 6 },
          { type: 'chicken_coop', gx: 3, gy: 6, chickens: 6 },
          { type: 'sheep_pen', gx: 5, gy: 6 },
          { type: 'windmill', gx: 0, gy: 3 },
          { type: 'sunflower_patch', gx: 6, gy: 3 },
          { type: 'sunflower_patch', gx: 6, gy: 5 },
        ],
      }),
    },
  ];
}

const RANDOM_NEIGHBOR_POOL: {
  id: string;
  name: string;
  level: number;
  tagline: string;
  color: string;
  initials: string;
  avatarUrl?: string;
}[] = [
  {
    id: 'pub_peach',
    name: 'Peach Orchard',
    level: 19,
    tagline: 'Sun-ripened harvest & fresh market goods',
    color: '#E8590C',
    initials: 'PO',
    avatarUrl: VILLAGER_PROFILES.clara.avatar,
  },
  {
    id: 'pub_golden',
    name: 'Golden Meadow',
    level: 22,
    tagline: 'Crisp grains & golden cornbread',
    color: '#D99100',
    initials: 'GM',
  },
  {
    id: 'pub_clover',
    name: 'Clover Hollow',
    level: 16,
    tagline: 'Lucky finds & forest clearing Saws',
    color: '#2F9E44',
    initials: 'CH',
    avatarUrl: VILLAGER_PROFILES.penny.avatar,
  },
  {
    id: 'pub_riverbend',
    name: 'Riverbend Farm',
    level: 27,
    tagline: 'Fresh eggs & country bakery treats',
    color: '#1864AB',
    initials: 'RF',
  },
  {
    id: 'pub_oakwood',
    name: 'Oakwood Acres',
    level: 31,
    tagline: 'Timber tools & bumper crop bundles',
    color: '#6741D9',
    initials: 'OA',
    avatarUrl: VILLAGER_PROFILES.gus.avatar,
  },
  {
    id: 'pub_rusty',
    name: 'Rusty Wheel',
    level: 15,
    tagline: 'Bargain wheat & fresh chicken feed',
    color: '#A61E4D',
    initials: 'RW',
  },
];

const AD_HEADLINES: Record<ItemId, string[]> = {
  wheat: ['Fresh Golden Wheat!', 'Bumper Wheat Harvest', 'Bargain Wheat Bundle'],
  corn: ['Sweet Sun-Grown Corn', 'Crisp Yellow Corn!', 'Farm-Fresh Corn Cobs'],
  egg: ['Warm Farm Eggs!', 'Fresh Coop Eggs', 'Morning Egg Basket'],
  chicken_feed: ['Quality Chicken Feed', 'Fresh Milled Feed', 'Coop Feed Bags!'],
  bread: ['Hot Bakery Bread!', 'Crusty Country Loaves', 'Oven-Fresh Bread'],
  cornbread: ['Golden Cornbread!', 'Buttery Cornbread', 'Sweet Bakery Treat'],
  saw: ['Rare Forest Saws!', 'Tree-Clearing Saws', 'Sharp Estate Saws'],
};

function randomPick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Converts a real player's saved farm account into a live visitable FriendFarmProfile.
 */
export function accountToFriendProfile(account: SavedFarmAccount): FriendFarmAccountProfile {
  const unlocked = Math.max(1, account.state.roadsideUnlockedSlots ?? 6);
  const allCrates = account.state.roadsideCrates ?? createInitialRoadsideCrates();
  const visibleCrates = allCrates.slice(0, unlocked);
  const listedCount = visibleCrates.filter((c) => c.status === 'listed').length;

  return {
    id: account.farmId,
    farmId: account.farmId,
    isRealPlayer: true,
    name: account.farmName,
    level: account.state.level,
    tagline:
      listedCount > 0
        ? `Live Farm · ${listedCount} crate${listedCount > 1 ? 's' : ''} for sale`
        : `Live Farm · ${account.farmId}`,
    avatarColor: account.avatarColor,
    avatarInitials: account.avatarInitials,
    needsHelp: false,
    shopCrates: visibleCrates,
    farmState: account.state,
  };
}

type FriendFarmAccountProfile = FriendFarmProfile;

/**
 * Generates a fresh 8-ad edition of The Daily Dirt Newspaper (4 Left Page + 4 Right Page),
 * featuring real players' active Roadside Shop crates first, followed by active friends
 * and simulated online farmers across the valley.
 */
export function generateDailyDirtEdition(
  friends: FriendFarmProfile[],
  editionSeq: number,
  realAccounts: SavedFarmAccount[] = [],
  currentFarmId?: string
): NewspaperListing[] {
  const listings: NewspaperListing[] = [];
  const includedSellerIds = new Set<string>();
  const allItems: ItemId[] = ['wheat', 'corn', 'egg', 'chicken_feed', 'bread', 'cornbread', 'saw'];

  // 0. Feature real saved players who currently have active listed crates in their Roadside Shop!
  const otherRealSellers = realAccounts
    .filter((acct) => acct.farmId !== currentFarmId)
    .map((acct) => {
      const profile = accountToFriendProfile(acct);
      const featuredCrate =
        profile.shopCrates.find((c) => c.status === 'listed' && c.advertised) ??
        profile.shopCrates.find((c) => c.status === 'listed');
      return { account: acct, profile, featuredCrate };
    })
    .filter(
      (entry): entry is {
        account: SavedFarmAccount;
        profile: FriendFarmProfile;
        featuredCrate: RoadsideCrate;
      } => Boolean(entry.featuredCrate && entry.featuredCrate.itemId && entry.featuredCrate.qty && entry.featuredCrate.price)
    )
    .sort((a, b) => {
      const advDiff = Number(Boolean(b.featuredCrate.advertised)) - Number(Boolean(a.featuredCrate.advertised));
      if (advDiff !== 0) return advDiff;
      return b.account.updatedAt - a.account.updatedAt;
    });

  otherRealSellers.slice(0, 4).forEach(({ profile, featuredCrate }, idx) => {
    const itemId = featuredCrate.itemId!;
    const qty = featuredCrate.qty!;
    const price = featuredCrate.price!;
    const bounds = getRoadsidePriceBounds(itemId, qty);
    includedSellerIds.add(profile.id);
    listings.push({
      id: `news_${editionSeq}_real_${idx}_${profile.id}_${featuredCrate.index}`,
      sellerId: profile.id,
      sellerFarmId: profile.farmId,
      isRealPlayer: true,
      sellerName: profile.name,
      sellerLevel: profile.level,
      avatarColor: profile.avatarColor,
      avatarInitials: profile.avatarInitials,
      isFriend: friends.some((f) => f.id === profile.id),
      featuredCrateIndex: featuredCrate.index,
      itemId,
      qty,
      price,
      isBargain: price <= Math.round(bounds.defaultPrice * 0.92),
      headline: featuredCrate.advertised
        ? `Live Ad · ${AD_HEADLINES[itemId][0]}`
        : randomPick(AD_HEADLINES[itemId]),
      shopCrates: profile.shopCrates,
      farmProfile: profile,
    });
  });

  // 1. Pick up to 3 simulated friends who still have unsold items in their Roadside Shop
  const activeFriends = friends
    .filter(
      (f) =>
        !f.isRealPlayer &&
        !includedSellerIds.has(f.id) &&
        f.shopCrates.some((c) => c.status === 'listed')
    )
    .sort(() => Math.random() - 0.5)
    .slice(0, Math.max(0, Math.min(3, 8 - listings.length)));

  activeFriends.forEach((friend, idx) => {
    const featuredCrate =
      friend.shopCrates.find((c) => c.status === 'listed' && c.advertised) ??
      friend.shopCrates.find((c) => c.status === 'listed');
    if (!featuredCrate || !featuredCrate.itemId || !featuredCrate.qty || !featuredCrate.price) return;
    const bounds = getRoadsidePriceBounds(featuredCrate.itemId, featuredCrate.qty);
    includedSellerIds.add(friend.id);
    listings.push({
      id: `news_${editionSeq}_f_${idx}_${friend.id}`,
      sellerId: friend.id,
      sellerName: friend.name,
      sellerLevel: friend.level,
      avatarUrl: friend.avatarUrl,
      avatarColor: friend.avatarColor,
      avatarInitials: friend.avatarInitials,
      isFriend: true,
      featuredCrateIndex: featuredCrate.index,
      itemId: featuredCrate.itemId,
      qty: featuredCrate.qty,
      price: featuredCrate.price,
      isBargain: featuredCrate.price <= Math.round(bounds.defaultPrice * 0.92),
      headline: randomPick(AD_HEADLINES[featuredCrate.itemId]),
      shopCrates: friend.shopCrates,
      farmProfile: friend,
    });
  });

  // 2. Fill remaining slots up to 8 with randomized online valley farmers (including Saws, Eggs, Crops, Bakery)
  const shuffledNeighbors = [...RANDOM_NEIGHBOR_POOL].sort(() => Math.random() - 0.5);
  const guaranteedFeaturedPool: ItemId[] = ['saw', 'egg', 'wheat', 'corn', 'bread', 'chicken_feed'];
  let nIdx = 0;

  while (listings.length < 8 && nIdx < shuffledNeighbors.length) {
    const seller = shuffledNeighbors[nIdx++];
    const featuredItem =
      nIdx - 1 < guaranteedFeaturedPool.length
        ? guaranteedFeaturedPool[nIdx - 1]
        : randomPick(allItems);

    const qty =
      featuredItem === 'saw'
        ? 1 + Math.floor(Math.random() * 3)
        : featuredItem === 'bread' || featuredItem === 'cornbread'
        ? 2 + Math.floor(Math.random() * 3)
        : featuredItem === 'wheat' || featuredItem === 'corn'
        ? 5 + Math.floor(Math.random() * 6)
        : 3 + Math.floor(Math.random() * 5);

    const priceRoll = 0.65 + Math.random() * 0.85; // mix of bargains and full-price listings
    const secondaryCount = 3 + Math.floor(Math.random() * 3);
    const stockSpecs: {
      itemId: ItemId;
      qty: number;
      priceMultiplier: number;
      advertised?: boolean;
    }[] = [{ itemId: featuredItem, qty, priceMultiplier: priceRoll, advertised: true }];

    for (let s = 1; s < secondaryCount; s++) {
      const it = randomPick(allItems);
      const sq =
        it === 'saw'
          ? 1 + Math.floor(Math.random() * 2)
          : it === 'wheat' || it === 'corn'
          ? 4 + Math.floor(Math.random() * 7)
          : 2 + Math.floor(Math.random() * 5);
      stockSpecs.push({
        itemId: it,
        qty: sq,
        priceMultiplier: 0.75 + Math.random() * 0.75,
      });
    }

    const shopCrates = makeCratesFromStock(stockSpecs, 6);
    const featuredCrate = shopCrates[0];
    const bounds = getRoadsidePriceBounds(featuredItem, qty);

    const dynamicFarmProfile: FriendFarmProfile = {
      id: `${seller.id}_ed${editionSeq}`,
      name: seller.name,
      level: seller.level,
      tagline: seller.tagline,
      avatarUrl: seller.avatarUrl,
      avatarColor: seller.color,
      avatarInitials: seller.initials,
      needsHelp: Math.random() < 0.35,
      shopCrates,
      farmState: buildCustomFriendFarmState({
        level: seller.level,
        extraClearRadius: 1.8 + (nIdx % 3) * 0.6,
        plots: [
          { gx: 2, gy: 4, crop: nIdx % 2 === 0 ? 'wheat' : 'corn', ripe: true },
          { gx: 3, gy: 4, crop: 'wheat', ripe: true },
          { gx: 4, gy: 4, crop: 'corn', ripe: true },
          { gx: 2, gy: 5, crop: 'corn', ripe: true },
          { gx: 3, gy: 5, crop: 'wheat', ripe: true },
          { gx: 4, gy: 5, crop: nIdx % 2 === 0 ? 'corn' : 'wheat', ripe: false },
          { gx: 5, gy: 4, crop: 'wheat', ripe: true },
          { gx: 5, gy: 5, crop: 'corn', ripe: true },
        ],
        decors: [
          { type: 'chicken_coop', gx: 1, gy: 6, chickens: 3 + (nIdx % 4) },
          { type: nIdx % 2 === 0 ? 'windmill' : 'sheep_pen', gx: 0, gy: 4 },
          { type: 'sunflower_patch', gx: 6, gy: 4 },
          { type: 'scarecrow', gx: 1, gy: 3 },
          { type: 'hay_bales', gx: 3, gy: 3 },
        ],
      }),
    };

    listings.push({
      id: `news_${editionSeq}_p_${nIdx}_${seller.id}`,
      sellerId: dynamicFarmProfile.id,
      sellerName: seller.name,
      sellerLevel: seller.level,
      avatarUrl: seller.avatarUrl,
      avatarColor: seller.color,
      avatarInitials: seller.initials,
      isFriend: false,
      featuredCrateIndex: 0,
      itemId: featuredItem,
      qty,
      price: featuredCrate.price ?? bounds.defaultPrice,
      isBargain: (featuredCrate.price ?? bounds.defaultPrice) <= Math.round(bounds.defaultPrice * 0.92),
      headline: randomPick(AD_HEADLINES[featuredItem]),
      shopCrates,
      farmProfile: dynamicFarmProfile,
    });
  }

  return listings;
}
