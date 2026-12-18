export type CropType = 'wheat' | 'corn';
export type ProductType = 'bread' | 'cornbread';
export type ItemId = CropType | ProductType | 'chicken_feed' | 'egg' | 'saw';
export type VillagerId = 'clara' | 'gus' | 'penny' | 'barnaby';

// Massive 48x48 Hay Day-style expandable estate bounds centered around the starter farmstead (0..6, 0..7)
export const FARM_MIN_GX = -20;
export const FARM_MAX_GX = 27;
export const FARM_MIN_GY = -20;
export const FARM_MAX_GY = 27;

export const STARTER_MIN_GX = 0;
export const STARTER_MAX_GX = 6;
export const STARTER_MIN_GY = 0;
export const STARTER_MAX_GY = 7;

export const SAW_BUY_PRICE = 45;
export const TREE_CLEAR_XP = 5;

export interface WildTree {
  id: string;
  gx: number;
  gy: number;
  kind: 'pine' | 'apple';
  scale: number;
  flipX: boolean;
}

export type DecorType =
  | 'chicken_coop'
  | 'sheep_pen'
  | 'cow_pasture'
  | 'windmill'
  | 'sunflower_patch'
  | 'scarecrow'
  | 'hay_bales'
  | 'pine_tree';

export type ChickenPhase = 'hungry' | 'eating' | 'producing' | 'ready';

export interface ChickenState {
  id: string;
  phase: ChickenPhase;
  stateStartedAt: number;
  productionMs: number;
  seed: number;
}

export interface FeedMillJob {
  id: string;
  startedAt: number;
  durationMs: number;
  yieldQty: number;
}

export const MAX_CHICKENS_PER_COOP = 6;
export const CHICKEN_EATING_MS = 2500;
export const CHICKEN_PRODUCTION_FAST_MS = 20000; // 20 seconds for easy testing
export const CHICKEN_PRODUCTION_STANDARD_MS = 20 * 60 * 1000; // 20 minutes standard Hay Day
export const FEED_MILL_FAST_MS = 5000; // 5 seconds for testing
export const FEED_MILL_STANDARD_MS = 5 * 60 * 1000; // 5 minutes standard Hay Day
export const CHICKEN_FEED_RECIPE = {
  wheatQty: 2,
  cornQty: 1,
  yieldQty: 3,
  xp: 6,
} as const;

export type ToolMode = 'inspect' | 'plant_wheat' | 'plant_corn' | 'harvest';
export type BuildingKey = 'barn' | 'silo' | 'bakery' | 'feed_mill';

export interface GridCoord {
  gx: number;
  gy: number;
}

export const DEFAULT_BUILDING_POSITIONS: Record<BuildingKey, GridCoord> = {
  barn: { gx: 0.9, gy: 1.5 },
  silo: { gx: 2.55, gy: 1.35 },
  bakery: { gx: 4.1, gy: 1.7 },
  feed_mill: { gx: 5.55, gy: 1.85 },
};

export interface PlotState {
  id: string;
  gx: number;
  gy: number;
  crop: CropType | null;
  plantedAt: number | null;
  growthMs: number;
}

export interface BakeryJob {
  id: string;
  recipe: ProductType;
  startedAt: number;
  durationMs: number;
}

export interface OrderRequirement {
  itemId: ItemId;
  qty: number;
}

export interface OrderTicket {
  id: string;
  villagerId: VillagerId;
  villagerName: string;
  greeting: string;
  items: OrderRequirement[];
  rewardCoins: number;
  rewardXp: number;
  cooldownUntil?: number;
}

export interface FarmDecor {
  id: string;
  type: DecorType;
  gx: number;
  gy: number;
  placedAt: number;
  lastCollectedAt: number;
  chickens?: ChickenState[];
}

export interface Inventory {
  wheat: number;
  corn: number;
  bread: number;
  cornbread: number;
  chicken_feed: number;
  egg: number;
  saw: number;
}

export interface RoadsideCrate {
  index: number;
  status: 'empty' | 'listed' | 'sold';
  itemId?: ItemId;
  qty?: number;
  price?: number;
  advertised?: boolean;
  listedAt?: number;
  expectedSellAt?: number;
  buyerName?: string;
  buyerFarmId?: string;
  soldAt?: number;
}

export const ROADSIDE_INITIAL_UNLOCKED = 6;
export const ROADSIDE_MAX_SLOTS = 10;
export const ROADSIDE_UNLOCK_COSTS = [0, 0, 0, 0, 0, 0, 5, 5, 7, 10] as const;
export const ROADSIDE_FREE_AD_COOLDOWN_MS = 120_000;

export function createInitialRoadsideCrates(): RoadsideCrate[] {
  return Array.from({ length: ROADSIDE_MAX_SLOTS }, (_, index) => ({
    index,
    status: 'empty' as const,
  }));
}

export interface GameState {
  coins: number;
  diamonds: number;
  xp: number;
  level: number;
  siloCapacity: number;
  barnCapacity: number;
  inventory: Inventory;
  plots: PlotState[];
  bakeryQueue: BakeryJob[];
  bakeryReady: ProductType[];
  feedMillQueue: FeedMillJob[];
  feedMillReady: number;
  orders: OrderTicket[];
  decors: FarmDecor[];
  wildTrees: WildTree[];
  buildingPositions: Record<BuildingKey, GridCoord>;
  barnPainted: boolean;
  siloPainted: boolean;
  fastAnimalTimers: boolean;
  roadsideUnlockedSlots: number;
  roadsideCrates: RoadsideCrate[];
  roadsideFreeAdReadyAt: number;
  ordersCompleted: number;
  totalHarvested: number;
}

export interface CropDefinition {
  id: CropType;
  name: string;
  growthMs: number;
  yieldQty: number;
  xp: number;
  sellPrice: number;
  seedPrice: number;
  speedUpDiamondCost: number;
  unlockLevel: number;
}

export interface RecipeDefinition {
  id: ProductType;
  name: string;
  ingredients: { itemId: CropType; qty: number }[];
  durationMs: number;
  xp: number;
  sellPrice: number;
  unlockLevel: number;
}

export type ShopCategory = 'land' | 'animal_homes' | 'animals' | 'decor';

export interface ShopItemDefinition {
  id: string;
  kind: 'plot' | 'decor' | 'seed' | 'animal' | 'tool';
  name: string;
  subtitle: string;
  price: number;
  xpReward: number;
  unlockLevel: number;
  category: ShopCategory;
  decorType?: DecorType;
  animalType?: 'chicken';
  cropType?: CropType;
  seedQty?: number;
  toolItem?: 'saw';
  toolQty?: number;
  maxCount?: number;
  producesCoins?: number;
  produceCooldownMs?: number;
}

export const CROP_DEFS: Record<CropType, CropDefinition> = {
  wheat: {
    id: 'wheat',
    name: 'Wheat',
    growthMs: 120000,
    yieldQty: 2,
    xp: 2,
    sellPrice: 3,
    seedPrice: 2,
    speedUpDiamondCost: 1,
    unlockLevel: 1,
  },
  corn: {
    id: 'corn',
    name: 'Corn',
    growthMs: 300000,
    yieldQty: 2,
    xp: 4,
    sellPrice: 6,
    seedPrice: 4,
    speedUpDiamondCost: 2,
    unlockLevel: 1,
  },
};

export const RECIPE_DEFS: Record<ProductType, RecipeDefinition> = {
  bread: {
    id: 'bread',
    name: 'Fresh Bread',
    ingredients: [{ itemId: 'wheat', qty: 2 }],
    durationMs: 10000,
    xp: 8,
    sellPrice: 18,
    unlockLevel: 1,
  },
  cornbread: {
    id: 'cornbread',
    name: 'Golden Cornbread',
    ingredients: [
      { itemId: 'corn', qty: 2 },
      { itemId: 'wheat', qty: 1 },
    ],
    durationMs: 15000,
    xp: 14,
    sellPrice: 34,
    unlockLevel: 2,
  },
};

export const ITEM_NAMES: Record<ItemId, string> = {
  wheat: 'Wheat',
  corn: 'Corn',
  bread: 'Bread',
  cornbread: 'Cornbread',
  chicken_feed: 'Chicken Feed',
  egg: 'Fresh Egg',
  saw: 'Saw',
};

export const ITEM_SELL_PRICE: Record<ItemId, number> = {
  wheat: 3,
  corn: 6,
  bread: 18,
  cornbread: 34,
  chicken_feed: 7,
  egg: 18,
  saw: 36,
};

export const VILLAGER_PROFILES: Record<
  VillagerId,
  { name: string; role: string; avatar: string; greetings: string[] }
> = {
  clara: {
    name: 'Clara',
    role: 'Village Baker',
    avatar: '/src/assets/images/villager_clara_1797082383876.jpg',
    greetings: [
      'Could you spare fresh grain for the village fair?',
      'Everyone loves warm loaves straight from your oven!',
      'Baking pies today—need your finest harvest!',
    ],
  },
  gus: {
    name: 'Farmer Gus',
    role: 'Neighbor Rancher',
    avatar: '/src/assets/images/villager_gus_1797082386467.jpg',
    greetings: [
      'Howdy neighbor! My barn is running low on feed.',
      'Your crops are looking mighty golden this morning!',
      'Trade you good coins for a fresh farm crate!',
    ],
  },
  penny: {
    name: 'Penny',
    role: 'Market Runner',
    avatar: '/src/assets/images/villager_penny_1797082384585.jpg',
    greetings: [
      'Folks downtown are lining up for Farm Day bread!',
      'Got a picnic basket to fill before sunset!',
      'Super quick delivery request from the valley!',
    ],
  },
  barnaby: {
    name: 'Mayor Barnaby',
    role: 'Town Mayor',
    avatar: '/src/assets/images/villager_barnaby_1797082401916.jpg',
    greetings: [
      'The Town Hall banquet needs your finest produce!',
      'A splendid harvest deserves a generous reward!',
      'Top coins for our favorite local homestead!',
    ],
  },
};

// Coordinates for up to 12 farmland soil plots (6 starter + 6 expandable)
export const PLOT_SLOT_COORDS: { gx: number; gy: number }[] = [
  // Starter 6 (3x2 sunny center patch)
  { gx: 2, gy: 4 },
  { gx: 3, gy: 4 },
  { gx: 4, gy: 4 },
  { gx: 2, gy: 5 },
  { gx: 3, gy: 5 },
  { gx: 4, gy: 5 },
  // Expandable 6 (adjacent tidy rows)
  { gx: 5, gy: 4 },
  { gx: 5, gy: 5 },
  { gx: 2, gy: 6 },
  { gx: 3, gy: 6 },
  { gx: 4, gy: 6 },
  { gx: 5, gy: 6 },
];

// Coordinates for placed animals & decorations around the farmstead
export const DECOR_SPOT_MAP: Record<DecorType, { gx: number; gy: number }[]> = {
  chicken_coop: [
    { gx: 1, gy: 6 },
    { gx: 0, gy: 5 },
    { gx: 1, gy: 4 },
    { gx: 3, gy: 7 },
  ],
  sheep_pen: [{ gx: 0, gy: 4 }, { gx: -2, gy: 4 }],
  cow_pasture: [{ gx: 1, gy: 7 }, { gx: -2, gy: 6 }],
  windmill: [{ gx: 5, gy: 1 }, { gx: 10, gy: 2 }],
  sunflower_patch: [
    { gx: 6, gy: 4 },
    { gx: 6, gy: 5 },
    { gx: 1, gy: 3 },
    { gx: 6, gy: 2 },
    { gx: 2, gy: 7 },
  ],
  scarecrow: [
    { gx: 1, gy: 4 },
    { gx: 5, gy: 7 },
    { gx: 3, gy: 7 },
  ],
  hay_bales: [
    { gx: 2, gy: 3 },
    { gx: 3, gy: 3 },
    { gx: 4, gy: 3 },
  ],
  pine_tree: [
    { gx: 0, gy: 3 },
    { gx: 6, gy: 3 },
    { gx: 0, gy: 6 },
    { gx: 4, gy: 7 },
    { gx: 0, gy: 0 },
    { gx: 6, gy: 0 },
  ],
};

export const SHOP_ITEMS: ShopItemDefinition[] = [
  {
    id: 'extra_plot',
    kind: 'plot',
    name: 'Farmland Plot',
    subtitle: 'Grow more crops at once',
    price: 35,
    xpReward: 10,
    unlockLevel: 1,
    category: 'land',
    maxCount: 30,
  },
  {
    id: 'saw_single',
    kind: 'tool',
    name: 'Saw (x1)',
    subtitle: 'Clear 1 wild forest tree',
    price: SAW_BUY_PRICE,
    xpReward: 4,
    unlockLevel: 1,
    category: 'land',
    toolItem: 'saw',
    toolQty: 1,
  },
  {
    id: 'saw_bundle',
    kind: 'tool',
    name: 'Saw Bundle (x3)',
    subtitle: '3 Saws for forest clearing',
    price: 120,
    xpReward: 12,
    unlockLevel: 1,
    category: 'land',
    toolItem: 'saw',
    toolQty: 3,
  },
  {
    id: 'wheat_pack',
    kind: 'seed',
    name: 'Wheat Sack (x5)',
    subtitle: 'Instant 5 Wheat in Silo',
    price: 10,
    xpReward: 2,
    unlockLevel: 1,
    category: 'land',
    cropType: 'wheat',
    seedQty: 5,
  },
  {
    id: 'corn_pack',
    kind: 'seed',
    name: 'Corn Sack (x5)',
    subtitle: 'Instant 5 Corn in Silo',
    price: 20,
    xpReward: 4,
    unlockLevel: 1,
    category: 'land',
    cropType: 'corn',
    seedQty: 5,
  },
  {
    id: 'chicken_coop',
    kind: 'decor',
    name: 'Chicken Coop',
    subtitle: 'Holds up to 6 chickens',
    price: 5,
    xpReward: 12,
    unlockLevel: 1,
    category: 'animal_homes',
    decorType: 'chicken_coop',
    maxCount: 4,
  },
  {
    id: 'chicken',
    kind: 'animal',
    animalType: 'chicken',
    name: 'Chicken',
    subtitle: 'Drag onto a Chicken Coop',
    price: 20,
    xpReward: 5,
    unlockLevel: 1,
    category: 'animals',
  },
  {
    id: 'sheep_pen',
    kind: 'decor',
    name: 'Woolly Sheep Pen',
    subtitle: 'Tap for +22 coins every 35s',
    price: 140,
    xpReward: 28,
    unlockLevel: 2,
    category: 'animal_homes',
    decorType: 'sheep_pen',
    maxCount: 1,
    producesCoins: 22,
    produceCooldownMs: 35000,
  },
  {
    id: 'cow_pasture',
    kind: 'decor',
    name: 'Dairy Cow Pasture',
    subtitle: 'Tap for +36 coins every 45s',
    price: 240,
    xpReward: 42,
    unlockLevel: 3,
    category: 'animal_homes',
    decorType: 'cow_pasture',
    maxCount: 1,
    producesCoins: 36,
    produceCooldownMs: 45000,
  },
  {
    id: 'sunflower_patch',
    kind: 'decor',
    name: 'Sunflower Patch',
    subtitle: 'Bright sunny farm blooms',
    price: 30,
    xpReward: 10,
    unlockLevel: 1,
    category: 'decor',
    decorType: 'sunflower_patch',
    maxCount: 3,
  },
  {
    id: 'scarecrow',
    kind: 'decor',
    name: 'Friendly Scarecrow',
    subtitle: 'Guards your golden fields',
    price: 45,
    xpReward: 14,
    unlockLevel: 1,
    category: 'decor',
    decorType: 'scarecrow',
    maxCount: 2,
  },
  {
    id: 'hay_bales',
    kind: 'decor',
    name: 'Golden Hay Bales',
    subtitle: 'Cozy rustic stack',
    price: 25,
    xpReward: 8,
    unlockLevel: 1,
    category: 'decor',
    decorType: 'hay_bales',
    maxCount: 2,
  },
  {
    id: 'pine_tree',
    kind: 'decor',
    name: 'Leafy Tree',
    subtitle: 'Lush country shade tree',
    price: 40,
    xpReward: 12,
    unlockLevel: 1,
    category: 'decor',
    decorType: 'pine_tree',
    maxCount: 3,
  },
  {
    id: 'windmill',
    kind: 'decor',
    name: 'Country Windmill',
    subtitle: 'Spinning sails +30 XP',
    price: 180,
    xpReward: 35,
    unlockLevel: 2,
    category: 'decor',
    decorType: 'windmill',
    maxCount: 1,
  },
];

export function xpNeededForLevel(level: number): number {
  return Math.round(55 + (level - 1) * 45 + Math.pow(level - 1, 1.35) * 18);
}

export function formatTimerSeconds(totalSecs: number): string {
  const s = Math.max(0, Math.ceil(totalSecs));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function getSiloCount(inv: Inventory): number {
  return inv.wheat + inv.corn;
}

export function getBarnCount(inv: Inventory): number {
  return (
    inv.bread +
    inv.cornbread +
    (inv.chicken_feed ?? 0) +
    (inv.egg ?? 0) +
    (inv.saw ?? 0)
  );
}

/**
 * Deterministic natural forest generator for the massive 48x48 Hay Day estate.
 * Keeps the central starter farmyard (0..6, 0..7), dirt road (7..8), and pond completely clear
 * while surrounding all outer expandable sectors with lush, choppable wild forest trees.
 */
export function createInitialWildTrees(): WildTree[] {
  const trees: WildTree[] = [];
  const used = new Set<string>();

  const addTree = (gx: number, gy: number, seed: number) => {
    const key = `${gx},${gy}`;
    if (used.has(key)) return;
    // Keep starter central farmyard clear
    if (gx >= STARTER_MIN_GX && gx <= STARTER_MAX_GX && gy >= STARTER_MIN_GY && gy <= STARTER_MAX_GY) {
      return;
    }
    // Keep dirt road & roadside verge clear
    if (gx === 7 || gx === 8) return;
    // Keep pond area clear
    if (Math.hypot(gx - 0.2, gy - 7.6) < 1.8) return;
    if (gx < FARM_MIN_GX + 1 || gx > FARM_MAX_GX - 1 || gy < FARM_MIN_GY + 1 || gy > FARM_MAX_GY - 1) {
      return;
    }
    used.add(key);
    const sHash = Math.abs(Math.sin(seed * 12.9898 + gx * 78.233 + gy * 37.719) * 43758.5453) % 1;
    trees.push({
      id: `wtree_${gx}_${gy}`,
      gx,
      gy,
      kind: sHash > 0.45 ? 'pine' : 'apple',
      scale: 0.9 + sHash * 0.24,
      flipX: ((gx * 7 + gy * 13) & 1) === 1,
    });
  };

  // Curated close-ring trees right outside the starter farmstead so players see Saw-ready trees immediately
  const starterBorderTrees: [number, number][] = [
    [-1, 0],
    [-1, 2],
    [-1, 4],
    [-1, 6],
    [-2, 1],
    [-2, 5],
    [0, -1],
    [2, -1],
    [4, -1],
    [6, -1],
    [1, -2],
    [5, -2],
    [2, 9],
    [4, 9],
    [6, 9],
    [9, 0],
    [9, 2],
    [9, 5],
    [9, 7],
    [10, 1],
    [10, 4],
  ];
  starterBorderTrees.forEach(([gx, gy], idx) => addTree(gx, gy, idx + 1));

  // Procedural outer forest groves across the entire 48x48 estate (clustered like Hay Day woods)
  for (let gx = FARM_MIN_GX + 1; gx <= FARM_MAX_GX - 1; gx++) {
    for (let gy = FARM_MIN_GY + 1; gy <= FARM_MAX_GY - 1; gy++) {
      if (gx >= -2 && gx <= 10 && gy >= -2 && gy <= 9) continue;
      if (gx === 7 || gx === 8) continue;

      // Smooth organic grove noise + deterministic tile hash so trees form natural clusters & clearings
      const groveWave =
        Math.sin(gx * 0.28 + gy * 0.19) * 0.5 +
        Math.cos(gx * 0.17 - gy * 0.31) * 0.5;
      const hash =
        Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453123) % 1;

      const distFromCenter = Math.hypot(gx - 3, gy - 3.5);
      // Higher density toward deep woods, pleasant spacing in mid-estate expansion sectors
      const threshold = distFromCenter > 17 ? 0.78 : groveWave > 0.12 ? 0.83 : 0.92;
      if (hash > threshold) {
        // Avoid packing trees tightly on directly adjacent orthogonal tiles so each tree is easy to tap
        if (
          used.has(`${gx - 1},${gy}`) ||
          used.has(`${gx},${gy - 1}`) ||
          used.has(`${gx + 1},${gy}`) ||
          used.has(`${gx},${gy + 1}`)
        ) {
          continue;
        }
        addTree(gx, gy, gx * 31 + gy * 17);
      }
    }
  }

  return trees;
}

let orderSeq = 1;

export function generateOrderTicket(
  level: number,
  preferredVillager?: VillagerId
): OrderTicket {
  const villagers: VillagerId[] = ['clara', 'gus', 'penny', 'barnaby'];
  const villagerId =
    preferredVillager ?? villagers[Math.floor(Math.random() * villagers.length)];
  const profile = VILLAGER_PROFILES[villagerId];
  const greeting =
    profile.greetings[Math.floor(Math.random() * profile.greetings.length)];

  const items: OrderRequirement[] = [];
  const roll = Math.random();

  if (roll > 0.72) {
    // Fresh Egg delivery order!
    items.push({ itemId: 'egg', qty: 2 + Math.floor(Math.random() * 3) });
    if (Math.random() > 0.4) {
      items.push({
        itemId: Math.random() > 0.5 ? 'bread' : 'wheat',
        qty: Math.random() > 0.5 ? 1 : 2,
      });
    }
  } else if (level >= 2 && roll > 0.5) {
    // Include cornbread or bread + crop
    items.push({ itemId: 'cornbread', qty: 1 });
    items.push({
      itemId: Math.random() > 0.5 ? 'wheat' : 'corn',
      qty: 2 + Math.floor(Math.random() * 2),
    });
  } else if (roll > 0.25) {
    // Bread + crop or eggs
    items.push({ itemId: 'bread', qty: 1 + (level >= 3 && Math.random() > 0.6 ? 1 : 0) });
    if (Math.random() > 0.3) {
      items.push({
        itemId: Math.random() > 0.55 ? 'egg' : Math.random() > 0.45 ? 'wheat' : 'corn',
        qty: 2 + Math.floor(Math.random() * 2),
      });
    }
  } else {
    // Pure crop basket
    const wQty = 2 + Math.floor(Math.random() * 4);
    items.push({ itemId: 'wheat', qty: wQty });
    if (Math.random() > 0.4) {
      items.push({ itemId: 'corn', qty: 1 + Math.floor(Math.random() * 3) });
    }
  }

  // Compute generous reward (above raw sell price so orders always feel awesome!)
  let baseCoins = 0;
  let baseXp = 0;
  for (const req of items) {
    baseCoins += ITEM_SELL_PRICE[req.itemId] * req.qty;
    baseXp +=
      req.itemId === 'wheat'
        ? 3 * req.qty
        : req.itemId === 'corn'
        ? 5 * req.qty
        : req.itemId === 'egg'
        ? 9 * req.qty
        : req.itemId === 'bread'
        ? 11 * req.qty
        : 18 * req.qty;
  }

  return {
    id: `ord_${Date.now()}_${orderSeq++}`,
    villagerId,
    villagerName: profile.name,
    greeting,
    items,
    rewardCoins: Math.round(baseCoins * 1.45) + 8,
    rewardXp: Math.round(baseXp * 1.2) + 5,
  };
}

export function createInitialGameState(): GameState {
  const now = Date.now();
  const starterPlots: PlotState[] = PLOT_SLOT_COORDS.slice(0, 6).map((coord, idx) => {
    // Make the starter farm immediately vibrant & playable:
    // 2 ripe wheat ready to swipe-harvest right away, 1 growing corn, 3 empty plots ready to plant!
    if (idx === 0 || idx === 1) {
      return {
        id: `plot_${idx}`,
        gx: coord.gx,
        gy: coord.gy,
        crop: 'wheat',
        plantedAt: now - CROP_DEFS.wheat.growthMs - 1000,
        growthMs: CROP_DEFS.wheat.growthMs,
      };
    }
    if (idx === 2) {
      return {
        id: `plot_${idx}`,
        gx: coord.gx,
        gy: coord.gy,
        crop: 'corn',
        plantedAt: now - 5000,
        growthMs: CROP_DEFS.corn.growthMs,
      };
    }
    return {
      id: `plot_${idx}`,
      gx: coord.gx,
      gy: coord.gy,
      crop: null,
      plantedAt: null,
      growthMs: 0,
    };
  });

  const starterOrders: OrderTicket[] = [
    {
      id: 'ord_starter_1',
      villagerId: 'clara',
      villagerName: 'Clara',
      greeting: 'Warm fresh bread makes the whole village smile!',
      items: [
        { itemId: 'bread', qty: 1 },
        { itemId: 'wheat', qty: 2 },
      ],
      rewardCoins: 42,
      rewardXp: 24,
    },
    {
      id: 'ord_starter_2',
      villagerId: 'gus',
      villagerName: 'Farmer Gus',
      greeting: 'Howdy neighbor! Could use a fresh bushel of wheat.',
      items: [{ itemId: 'wheat', qty: 4 }],
      rewardCoins: 26,
      rewardXp: 16,
    },
    {
      id: 'ord_starter_3',
      villagerId: 'penny',
      villagerName: 'Penny',
      greeting: 'Filling picnic baskets with sweet golden corn!',
      items: [
        { itemId: 'corn', qty: 2 },
        { itemId: 'wheat', qty: 2 },
      ],
      rewardCoins: 36,
      rewardXp: 20,
    },
    {
      id: 'ord_starter_4',
      villagerId: 'barnaby',
      villagerName: 'Mayor Barnaby',
      greeting: 'The Town Hall breakfast calls for fresh farm eggs!',
      items: [
        { itemId: 'egg', qty: 3 },
        { itemId: 'bread', qty: 1 },
      ],
      rewardCoins: 112,
      rewardXp: 44,
    },
  ];

  return {
    coins: 500,
    diamonds: 30,
    xp: 12,
    level: 1,
    siloCapacity: 40,
    barnCapacity: 50,
    inventory: {
      wheat: 8,
      corn: 4,
      bread: 1,
      cornbread: 0,
      chicken_feed: 6,
      egg: 0,
      saw: 5,
    },
    plots: starterPlots,
    bakeryQueue: [],
    bakeryReady: [],
    feedMillQueue: [],
    feedMillReady: 0,
    orders: starterOrders,
    decors: [
      {
        id: 'decor_starter_hay',
        type: 'hay_bales',
        gx: 2,
        gy: 3,
        placedAt: now,
        lastCollectedAt: now,
      },
      {
        id: 'decor_starter_sunflowers',
        type: 'sunflower_patch',
        gx: 6,
        gy: 4,
        placedAt: now,
        lastCollectedAt: now,
      },
    ],
    wildTrees: createInitialWildTrees(),
    buildingPositions: {
      barn: { ...DEFAULT_BUILDING_POSITIONS.barn },
      silo: { ...DEFAULT_BUILDING_POSITIONS.silo },
      bakery: { ...DEFAULT_BUILDING_POSITIONS.bakery },
      feed_mill: { ...DEFAULT_BUILDING_POSITIONS.feed_mill },
    },
    barnPainted: false,
    siloPainted: false,
    fastAnimalTimers: true,
    roadsideUnlockedSlots: ROADSIDE_INITIAL_UNLOCKED,
    roadsideCrates: createInitialRoadsideCrates(),
    roadsideFreeAdReadyAt: 0,
    ordersCompleted: 0,
    totalHarvested: 0,
  };
}
