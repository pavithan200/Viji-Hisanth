import React, { useEffect, useRef, useState } from 'react';
import { Check, Home, Minus, Plus, X } from 'lucide-react';
import {
  BuildingKey,
  CHICKEN_EATING_MS,
  CROP_DEFS,
  ChickenState,
  CropType,
  DEFAULT_BUILDING_POSITIONS,
  FARM_MAX_GX,
  FARM_MAX_GY,
  FARM_MIN_GX,
  FARM_MIN_GY,
  FarmDecor,
  GameState,
  MAX_CHICKENS_PER_COOP,
  PlotState,
  SHOP_ITEMS,
  STARTER_MAX_GX,
  STARTER_MAX_GY,
  STARTER_MIN_GX,
  STARTER_MIN_GY,
  ToolMode,
  WildTree,
  formatTimerSeconds,
} from '../types/game';
import {
  ChickenSpriteSet,
  MeasuredPlotSprite,
  TILE_H,
  TILE_W,
  getPreloadedFarmAssets,
  preloadFarmAssets,
} from '../assets/assetPreloader';
import { soundEngine } from '../audio/soundEngine';
import {
  CHICKEN_BASKET_URL,
  CHICKEN_FEED_URL,
  CornIcon,
  DiamondIcon,
  EggIcon,
  PAINT_BRUSH_URL,
  SAW_URL,
  WheatIcon,
} from './FarmIcons';

export interface FarmBurstEvent {
  id: number;
  gx: number;
  gy: number;
  text: string;
  color: string;
  particleColor: string;
  count?: number;
}

interface IsometricFarmCanvasProps {
  gameState: GameState;
  toolMode: ToolMode;
  readyOrderCount: number;
  soldRoadsideCount: number;
  hasNewNewspaper: boolean;
  visitingFriend?: {
    id: string;
    name: string;
    level: number;
    activeShopCount: number;
    needsHelp: boolean;
  } | null;
  cameraFocusSeq?: number;
  truckDeliverySeq: number;
  burstEvents: FarmBurstEvent[];
  draggingShopChicken: { clientX: number; clientY: number } | null;
  pendingShopChickenDrop: { id: number; clientX: number; clientY: number } | null;
  onDropShopChickenOnCoop: (coopId: string | null) => void;
  onPlantPlot: (plotId: string, crop: CropType) => boolean;
  onHarvestPlot: (plotId: string, comboIndex: number) => boolean;
  onSpeedUpPlot: (plotId: string) => boolean;
  onMoveBuilding: (key: BuildingKey, gx: number, gy: number) => void;
  onMovePlot: (plotId: string, gx: number, gy: number) => void;
  onMoveDecor: (decorId: string, gx: number, gy: number) => void;
  onPaintBarn: () => void;
  onPaintSilo: () => void;
  onOpenBarn: () => void;
  onOpenSilo: () => void;
  onOpenBakery: () => void;
  onOpenFeedMill: () => void;
  onOpenOrders: () => void;
  onOpenRoadsideShop: () => void;
  onOpenNewspaper: () => void;
  onHelpFriend?: () => void;
  onTapDecor: (decorId: string) => void;
  onFeedChicken: (coopId: string, chickenId: string) => boolean;
  onCollectEgg: (coopId: string, chickenId: string, comboIndex: number) => boolean;
  onStartClearTree: (treeId: string) => boolean;
  onFinishClearTree: (treeId: string) => void;
  onOpenShopAnimals: () => void;
  onOpenShopLand: () => void;
  onFirstInteract: () => void;
  onCanvasReady?: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'spark' | 'smoke' | 'leaf';
}

interface FloatingLabel {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

interface SelectedPlotPopover {
  plotId: string;
  screenX: number;
  screenY: number;
}

type MoveTarget =
  | { kind: 'building'; key: BuildingKey }
  | { kind: 'plot'; plotId: string }
  | { kind: 'decor'; decorId: string; name: string };

interface MoveUiState {
  label: string;
  isValid: boolean;
}

interface FlyingEgg {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  t: number;
  duration: number;
}

interface CuttingTreeAnim {
  tree: WildTree;
  startedAt: number;
  fallStartedAt: number;
  phase: 'sawing' | 'falling';
  fallDir: 1 | -1;
  chipAccum: number;
  completed: boolean;
}

interface ChickenSimBody {
  lx: number;
  ly: number;
  targetLx: number;
  targetLy: number;
  facingRight: boolean;
  /** Active sub-behavior while fed/producing: alternates strictly between 'walking' and 'eating' */
  fedActivity: 'walking' | 'eating';
  switchAt: number;
  grainAccum: number;
  /** Monotonic state animation timer (seconds), reset cleanly to 0 on every state/activity transition */
  animTime: number;
  /** Tracks last observed ChickenPhase so transitions reset frame index to 01 with zero leftover frames */
  lastPhase: ChickenState['phase'];
}

const COOP_CHICKEN_ANCHORS = [
  { lx: -26, ly: 6 },
  { lx: -4, ly: 17 },
  { lx: 22, ly: 11 },
  { lx: 34, ly: -1 },
  { lx: -16, ly: -4 },
  { lx: 9, ly: 3 },
];

const HOLD_DURATION_MS = 5000;
const HOLD_RING_DELAY_MS = 160;

function getBuildingPos(st: GameState, key: BuildingKey): { gx: number; gy: number } {
  return st.buildingPositions?.[key] ?? DEFAULT_BUILDING_POSITIONS[key];
}

function getMoveTargetLabel(target: MoveTarget): string {
  if (target.kind === 'plot') return 'Field';
  if (target.kind === 'decor') return target.name;
  if (target.key === 'barn') return 'Barn';
  if (target.key === 'silo') return 'Silo';
  if (target.key === 'feed_mill') return 'Feed Mill';
  return 'Bakery';
}

function snapToGrid(target: MoveTarget, rawGx: number, rawGy: number): { gx: number; gy: number } {
  if (target.kind === 'building' && target.key === 'barn') {
    const tx = Math.max(FARM_MIN_GX, Math.min(FARM_MAX_GX, Math.round(rawGx)));
    const ty = Math.max(FARM_MIN_GY, Math.min(FARM_MAX_GY - 1, Math.floor(rawGy)));
    return { gx: tx, gy: ty + 0.5 };
  }
  const tx = Math.max(FARM_MIN_GX, Math.min(FARM_MAX_GX, Math.round(rawGx)));
  const ty = Math.max(FARM_MIN_GY, Math.min(FARM_MAX_GY, Math.round(rawGy)));
  return { gx: tx, gy: ty };
}

function getFootprintTiles(
  target: MoveTarget,
  gx: number,
  gy: number
): { gx: number; gy: number }[] {
  if (target.kind === 'building' && target.key === 'barn') {
    const tx = Math.round(gx);
    const ty = Math.floor(gy);
    return [
      { gx: tx, gy: ty },
      { gx: tx, gy: ty + 1 },
    ];
  }
  return [{ gx: Math.round(gx), gy: Math.round(gy) }];
}

function isTileBlockedByEnvironment(tx: number, ty: number): boolean {
  // Massive 48x48 expandable estate bounds
  if (tx < FARM_MIN_GX || tx > FARM_MAX_GX || ty < FARM_MIN_GY || ty > FARM_MAX_GY) return true;
  // Dirt road running vertically along gx = 7..8
  if (tx === 7 || tx === 8) return true;
  // Reserve grassy roadside entrance tiles for Roadside Shop (5.85, 7.25) & Newspaper Mailbox (6.18, 8.45)
  if (tx === 6 && (ty === 7 || ty === 8)) return true;
  // Left-front pond centered at (0.2, 7.6)
  if (Math.hypot(tx - 0.2, ty - 7.6) < 1.35) return true;
  return false;
}

function isPlacementValid(
  st: GameState,
  target: MoveTarget,
  gx: number,
  gy: number
): boolean {
  const tiles = getFootprintTiles(target, gx, gy);

  for (const tile of tiles) {
    if (isTileBlockedByEnvironment(tile.gx, tile.gy)) return false;

    const buildings: BuildingKey[] = ['barn', 'silo', 'bakery', 'feed_mill'];
    for (const bKey of buildings) {
      if (target.kind === 'building' && target.key === bKey) continue;
      const bPos = getBuildingPos(st, bKey);
      const bTiles = getFootprintTiles({ kind: 'building', key: bKey }, bPos.gx, bPos.gy);
      if (bTiles.some((bt) => bt.gx === tile.gx && bt.gy === tile.gy)) return false;
    }

    for (const pl of st.plots) {
      if (target.kind === 'plot' && target.plotId === pl.id) continue;
      if (Math.round(pl.gx) === tile.gx && Math.round(pl.gy) === tile.gy) return false;
    }

    for (const dec of st.decors) {
      if (target.kind === 'decor' && target.decorId === dec.id) continue;
      if (Math.round(dec.gx) === tile.gx && Math.round(dec.gy) === tile.gy) return false;
    }

    for (const wt of st.wildTrees ?? []) {
      if (Math.round(wt.gx) === tile.gx && Math.round(wt.gy) === tile.gy) return false;
    }
  }

  return true;
}

function gridToIso(gx: number, gy: number): { x: number; y: number } {
  return {
    x: (gx - gy) * (TILE_W * 0.5),
    y: (gx + gy) * (TILE_H * 0.5),
  };
}

function isoToGrid(ix: number, iy: number): { gx: number; gy: number } {
  const halfW = TILE_W * 0.5;
  const halfH = TILE_H * 0.5;
  const gx = (ix / halfW + iy / halfH) * 0.5;
  const gy = (iy / halfH - ix / halfW) * 0.5;
  return { gx, gy };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Sprite measurements & brush cutout live in src/assets/assetPreloader.ts
// so all heavy pixel scans complete asynchronously during the winter loading screen.

// Natural bushes & wildflowers scattered across the expanded 48x48 estate (frustum-culled at render)
const OUTER_BUSHES: { gx: number; gy: number; scale: number; berries: boolean }[] = (() => {
  const list: { gx: number; gy: number; scale: number; berries: boolean }[] = [];
  for (let gx = FARM_MIN_GX + 1; gx <= FARM_MAX_GX - 1; gx += 3) {
    for (let gy = FARM_MIN_GY + 1; gy <= FARM_MAX_GY - 1; gy += 3) {
      if (gx >= STARTER_MIN_GX - 1 && gx <= STARTER_MAX_GX + 1 && gy >= STARTER_MIN_GY - 1 && gy <= STARTER_MAX_GY + 1) {
        continue;
      }
      if (gx === 7 || gx === 8) continue;
      const h = Math.abs(Math.sin(gx * 45.23 + gy * 91.17) * 43758.5453) % 1;
      if (h > 0.68) {
        list.push({
          gx: gx + (h - 0.5) * 0.8,
          gy: gy + (((h * 13) % 1) - 0.5) * 0.8,
          scale: 0.78 + (h - 0.68) * 1.15,
          berries: h > 0.84,
        });
      }
    }
  }
  return list;
})();

const MEADOW_FLOWERS: { gx: number; gy: number; c: string }[] = (() => {
  const base = [
    { gx: 0.4, gy: 2.8, c: '#FFF380' },
    { gx: 1.2, gy: 3.2, c: '#FFFFFF' },
    { gx: 2.8, gy: 2.7, c: '#FFD43B' },
    { gx: 5.6, gy: 2.8, c: '#FF8787' },
    { gx: 6.3, gy: 1.8, c: '#FFFFFF' },
    { gx: 1.6, gy: 7.4, c: '#FFF380' },
    { gx: 4.8, gy: 7.4, c: '#FF9EAA' },
    { gx: 6.4, gy: 7.1, c: '#FFFFFF' },
    { gx: 8.3, gy: 1.6, c: '#FFD43B' },
    { gx: 8.4, gy: 4.8, c: '#FFFFFF' },
  ];
  const palette = ['#FFF380', '#FFFFFF', '#FFD43B', '#FF9EAA', '#B2F2BB'];
  for (let gx = FARM_MIN_GX + 2; gx <= FARM_MAX_GX - 2; gx += 4) {
    for (let gy = FARM_MIN_GY + 2; gy <= FARM_MAX_GY - 2; gy += 4) {
      if (gx >= 0 && gx <= 8 && gy >= 0 && gy <= 8) continue;
      if (gx === 7 || gx === 8) continue;
      const h = Math.abs(Math.sin(gx * 29.7 + gy * 61.3) * 12345.67) % 1;
      if (h > 0.42) {
        base.push({
          gx: gx + (h - 0.5) * 1.6,
          gy: gy + (((h * 7) % 1) - 0.5) * 1.6,
          c: palette[Math.floor(h * palette.length) % palette.length],
        });
      }
    }
  }
  return base;
})();

// Wooden & stone land-sector boundary stakes marking the starter farmyard & expandable outer zones
const EXPANSION_MARKERS: { gx: number; gy: number; kind: 'wood' | 'stone' }[] = (() => {
  const markers: { gx: number; gy: number; kind: 'wood' | 'stone' }[] = [];
  // Starter farmyard perimeter corners & mid-stakes (West, North, South of 0..6, 0..7)
  const starterStakes: [number, number][] = [
    [-0.45, -0.45],
    [2.5, -0.45],
    [5.5, -0.45],
    [-0.45, 2.5],
    [-0.45, 5.5],
    [-0.45, 7.6],
    [2.5, 7.6],
    [5.5, 7.6],
  ];
  starterStakes.forEach(([gx, gy], idx) =>
    markers.push({ gx, gy, kind: idx % 2 === 0 ? 'stone' : 'wood' })
  );

  // Outer expandable 8x8 estate plot corner markers
  const xLines = [-16, -8, 0, 9, 17, 25];
  const yLines = [-16, -8, 0, 8, 16, 24];
  for (const gx of xLines) {
    for (const gy of yLines) {
      if (gx >= 0 && gx <= 6 && gy >= 0 && gy <= 7) continue;
      markers.push({
        gx: gx - 0.45,
        gy: gy - 0.45,
        kind: (gx + gy) % 16 === 0 ? 'stone' : 'wood',
      });
    }
  }
  return markers;
})();

const BUTTERFLIES = [
  { baseGx: 3.5, baseGy: 4.8, color: '#FFE066', phase: 0.2, speed: 0.9 },
  { baseGx: 5.8, baseGy: 3.6, color: '#FF9EC4', phase: 2.1, speed: 1.1 },
  { baseGx: 1.8, baseGy: 5.5, color: '#74C0FC', phase: 4.0, speed: 0.85 },
];

export const IsometricFarmCanvas: React.FC<IsometricFarmCanvasProps> = ({
  gameState,
  toolMode,
  readyOrderCount,
  soldRoadsideCount,
  hasNewNewspaper,
  visitingFriend = null,
  cameraFocusSeq = 0,
  truckDeliverySeq,
  burstEvents,
  draggingShopChicken,
  pendingShopChickenDrop,
  onDropShopChickenOnCoop,
  onPlantPlot,
  onHarvestPlot,
  onSpeedUpPlot,
  onMoveBuilding,
  onMovePlot,
  onMoveDecor,
  onPaintBarn,
  onPaintSilo,
  onOpenBarn,
  onOpenSilo,
  onOpenBakery,
  onOpenFeedMill,
  onOpenOrders,
  onOpenRoadsideShop,
  onOpenNewspaper,
  onHelpFriend,
  onTapDecor,
  onFeedChicken,
  onCollectEgg,
  onStartClearTree,
  onFinishClearTree,
  onOpenShopAnimals,
  onOpenShopLand,
  onFirstInteract,
  onCanvasReady,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const moveBarRef = useRef<HTMLDivElement | null>(null);
  const coopBarRef = useRef<HTMLDivElement | null>(null);
  const treeBarRef = useRef<HTMLDivElement | null>(null);

  // Mirror latest React props into refs so the 60fps canvas loop never restarts
  const stateRef = useRef(gameState);
  stateRef.current = gameState;
  const toolRef = useRef(toolMode);
  toolRef.current = toolMode;
  const readyOrderRef = useRef(readyOrderCount);
  readyOrderRef.current = readyOrderCount;
  const soldRoadsideRef = useRef(soldRoadsideCount);
  soldRoadsideRef.current = soldRoadsideCount;
  const hasNewNewspaperRef = useRef(hasNewNewspaper);
  hasNewNewspaperRef.current = hasNewNewspaper;
  const visitingFriendRef = useRef(visitingFriend);
  visitingFriendRef.current = visitingFriend;
  const draggingShopChickenRef = useRef(draggingShopChicken);
  draggingShopChickenRef.current = draggingShopChicken;

  const callbacksRef = useRef({
    onDropShopChickenOnCoop,
    onPlantPlot,
    onHarvestPlot,
    onSpeedUpPlot,
    onMoveBuilding,
    onMovePlot,
    onMoveDecor,
    onPaintBarn,
    onPaintSilo,
    onOpenBarn,
    onOpenSilo,
    onOpenBakery,
    onOpenFeedMill,
    onOpenOrders,
    onOpenRoadsideShop,
    onOpenNewspaper,
    onHelpFriend,
    onTapDecor,
    onFeedChicken,
    onCollectEgg,
    onStartClearTree,
    onFinishClearTree,
    onOpenShopAnimals,
    onOpenShopLand,
    onFirstInteract,
    onCanvasReady,
  });
  callbacksRef.current = {
    onDropShopChickenOnCoop,
    onPlantPlot,
    onHarvestPlot,
    onSpeedUpPlot,
    onMoveBuilding,
    onMovePlot,
    onMoveDecor,
    onPaintBarn,
    onPaintSilo,
    onOpenBarn,
    onOpenSilo,
    onOpenBakery,
    onOpenFeedMill,
    onOpenOrders,
    onOpenRoadsideShop,
    onOpenNewspaper,
    onHelpFriend,
    onTapDecor,
    onFeedChicken,
    onCollectEgg,
    onStartClearTree,
    onFinishClearTree,
    onOpenShopAnimals,
    onOpenShopLand,
    onFirstInteract,
    onCanvasReady,
  };

  // Camera state (world iso center & scale)
  const camRef = useRef({
    x: 42,
    y: 192,
    scale: 1,
    targetScale: 1,
    baseScale: 1,
  });

  // Simulation visual refs (particles, floating labels, scythe swipe trail, truck animation, hover)
  const particlesRef = useRef<Particle[]>([]);
  const labelsRef = useRef<FloatingLabel[]>([]);
  const trailRef = useRef<TrailPoint[]>([]);
  const plotBounceRef = useRef<Record<string, number>>({});
  const hoverTargetRef = useRef<string | null>(null);
  const processedBurstsRef = useRef<Set<number>>(new Set());

  // Hydrate synchronously from background-preloaded & pre-measured sprite cache (zero pop-in on frame 1!)
  const preloaded = getPreloadedFarmAssets();
  const wheatImgRef = useRef<HTMLImageElement | null>(preloaded.wheatImg);
  const fieldSpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.fieldSprite);
  const wheatStageSpritesRef = useRef<(MeasuredPlotSprite | null)[]>([...preloaded.wheatStageSprites]);
  const wheatStage5SpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.wheatStage5Sprite);
  const cornStageSpritesRef = useRef<(MeasuredPlotSprite | null)[]>([...preloaded.cornStageSprites]);
  const cornStage5SpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.cornStage5Sprite);
  const cropStage5Ref = useRef<Record<string, { crop: CropType; until: number }>>({});
  const barnUnpaintedSpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.barnUnpaintedSprite);
  const barnStage1SpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.barnStage1Sprite);
  const siloBrokenSpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.siloBrokenSprite);
  const siloStage1SpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.siloStage1Sprite);
  const leafyTreeSpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.leafyTreeSprite);
  const chickenCoopSpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.chickenCoopSprite);
  const chickenSpritesRef = useRef<ChickenSpriteSet>({ ...preloaded.chickenSprites });
  const eggImgRef = useRef<HTMLImageElement | null>(preloaded.eggImg);
  const sawImgRef = useRef<HTMLImageElement | null>(preloaded.sawImg);
  const roadsideShopSpriteRef = useRef<MeasuredPlotSprite | null>(preloaded.roadsideShopSprite);
  const newspaperMailboxSpriteRef = useRef<MeasuredPlotSprite | null>(
    preloaded.newspaperMailboxSprite
  );
  const paintBrushSourceRef = useRef<HTMLCanvasElement | HTMLImageElement | null>(
    preloaded.paintBrushSource
  );
  const canvasReadyNotifiedRef = useRef(false);

  // Live chicken roaming bodies, world hit positions, flying eggs, and active Saw tree-clearing animations
  const chickenSimRef = useRef<Record<string, ChickenSimBody>>({});
  const liveChickenWorldPosRef = useRef<
    Record<string, { coopId: string; chickenId: string; wx: number; wy: number }>
  >({});
  const flyingEggsRef = useRef<FlyingEgg[]>([]);
  const cuttingTreesRef = useRef<Record<string, CuttingTreeAnim>>({});

  // Multi-touch pinch zoom state
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef({
    active: false,
    startDist: 1,
    startScale: 1,
    lastMidX: 0,
    lastMidY: 0,
  });

  // Independent Barn & Silo paint transformation animations (sweeping brush + billowing cartoon smoke + pop reveal)
  const barnPaintAnimRef = useRef({
    active: false,
    progress: 0,
    swapped: false,
    smokeAccum: 0,
    popAt: 0,
  });
  const siloPaintAnimRef = useRef({
    active: false,
    progress: 0,
    swapped: false,
    smokeAccum: 0,
    popAt: 0,
  });

  // Ensure refs sync if preloader completes slightly after mount
  useEffect(() => {
    let active = true;
    const syncFromCache = () => {
      if (!active) return;
      const cache = getPreloadedFarmAssets();
      wheatImgRef.current = cache.wheatImg;
      fieldSpriteRef.current = cache.fieldSprite;
      wheatStageSpritesRef.current = [...cache.wheatStageSprites];
      wheatStage5SpriteRef.current = cache.wheatStage5Sprite;
      cornStageSpritesRef.current = [...cache.cornStageSprites];
      cornStage5SpriteRef.current = cache.cornStage5Sprite;
      barnUnpaintedSpriteRef.current = cache.barnUnpaintedSprite;
      barnStage1SpriteRef.current = cache.barnStage1Sprite;
      siloBrokenSpriteRef.current = cache.siloBrokenSprite;
      siloStage1SpriteRef.current = cache.siloStage1Sprite;
      leafyTreeSpriteRef.current = cache.leafyTreeSprite;
      chickenCoopSpriteRef.current = cache.chickenCoopSprite;
      chickenSpritesRef.current = { ...cache.chickenSprites };
      eggImgRef.current = cache.eggImg;
      sawImgRef.current = cache.sawImg;
      roadsideShopSpriteRef.current = cache.roadsideShopSprite;
      newspaperMailboxSpriteRef.current = cache.newspaperMailboxSprite;
      paintBrushSourceRef.current = cache.paintBrushSource;
    };
    syncFromCache();
    if (!getPreloadedFarmAssets().ready) {
      preloadFarmAssets().then(syncFromCache);
    }
    return () => {
      active = false;
    };
  }, []);

  // Smoothly focus camera & clear local overlays whenever visiting a friend's farm or returning home
  useEffect(() => {
    if (cameraFocusSeq === 0 && !visitingFriend) return;
    const cam = camRef.current;
    cam.x = 58;
    cam.y = 228;
    cam.scale = cam.baseScale * 0.88;
    cam.targetScale = cam.baseScale;
    setPopover(null);
    setPaintBrushPopover(null);
    setSelectedCoopId(null);
    setSelectedTreeId(null);
    moveRef.current.active = false;
    moveRef.current.target = null;
    setMoveUi(null);
    holdRef.current.active = false;
    holdRef.current.target = null;
  }, [visitingFriend?.id, cameraFocusSeq]);

  // Truck delivery animation state
  const truckAnimRef = useRef({
    active: false,
    progress: 0, // 0..1: 0..0.48 drives out, 0.48..0.62 pause offscreen, 0.62..1 returns
    lastSeq: truckDeliverySeq,
  });

  // Pointer interaction state
  const pointerRef = useRef({
    down: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    mode: 'none' as 'none' | 'pan' | 'harvest_swipe' | 'plant_swipe' | 'move_drag',
    swipedPlots: new Set<string>(),
    harvestCombo: 0,
  });

  // 5-Second Long Press hold tracker for Edit / Move Mode
  const holdRef = useRef<{
    active: boolean;
    target: MoveTarget | null;
    startTime: number;
    origGx: number;
    origGy: number;
    ripePlotAtStart: PlotState | null;
  }>({
    active: false,
    target: null,
    startTime: 0,
    origGx: 0,
    origGy: 0,
    ripePlotAtStart: null,
  });

  // Live 60fps Edit / Move Mode state
  const moveRef = useRef<{
    active: boolean;
    target: MoveTarget | null;
    origGx: number;
    origGy: number;
    gx: number;
    gy: number;
    isValid: boolean;
    enteredAt: number;
    dragOffsetGx: number;
    dragOffsetGy: number;
  }>({
    active: false,
    target: null,
    origGx: 0,
    origGy: 0,
    gx: 0,
    gy: 0,
    isValid: true,
    enteredAt: 0,
    dragOffsetGx: 0,
    dragOffsetGy: 0,
  });

  const [popover, setPopover] = useState<SelectedPlotPopover | null>(null);
  const [paintBrushPopover, setPaintBrushPopover] = useState<{
    target: 'barn' | 'silo';
    screenX: number;
    screenY: number;
  } | null>(null);
  const [selectedCoopId, setSelectedCoopId] = useState<string | null>(null);
  const selectedCoopIdRef = useRef<string | null>(null);
  selectedCoopIdRef.current = selectedCoopId;
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);
  const selectedTreeIdRef = useRef<string | null>(null);
  selectedTreeIdRef.current = selectedTreeId;
  const [sawDragUi, setSawDragUi] = useState<{
    treeId: string;
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const sawDragRef = useRef<{
    active: boolean;
    treeId: string;
    startX: number;
    startY: number;
    moved: boolean;
    triggered: boolean;
  }>({
    active: false,
    treeId: '',
    startX: 0,
    startY: 0,
    moved: false,
    triggered: false,
  });
  const [coopSwipeUi, setCoopSwipeUi] = useState<{
    tool: 'feed' | 'basket';
    coopId: string;
    clientX: number;
    clientY: number;
  } | null>(null);
  const coopSwipeRef = useRef<{
    active: boolean;
    tool: 'feed' | 'basket';
    coopId: string;
    touchedIds: Set<string>;
    combo: number;
  }>({
    active: false,
    tool: 'feed',
    coopId: '',
    touchedIds: new Set(),
    combo: 0,
  });
  const [moveUi, setMoveUi] = useState<MoveUiState | null>(null);
  const [, setTick] = useState(0);

  // Trigger truck delivery animation whenever truckDeliverySeq increments
  useEffect(() => {
    if (truckDeliverySeq > truckAnimRef.current.lastSeq) {
      truckAnimRef.current.lastSeq = truckDeliverySeq;
      truckAnimRef.current.active = true;
      truckAnimRef.current.progress = 0;
    }
  }, [truckDeliverySeq]);

  // Spawn burst particles & floating text from external game events
  useEffect(() => {
    for (const ev of burstEvents) {
      if (processedBurstsRef.current.has(ev.id)) continue;
      processedBurstsRef.current.add(ev.id);
      const pos = gridToIso(ev.gx, ev.gy);
      labelsRef.current.push({
        x: pos.x,
        y: pos.y - 34,
        vy: -36,
        text: ev.text,
        color: ev.color,
        life: 0,
        maxLife: 1.35,
      });
      const count = ev.count ?? 14;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = 45 + Math.random() * 85;
        particlesRef.current.push({
          x: pos.x + (Math.random() - 0.5) * 16,
          y: pos.y - 12 + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd * 0.6 - 55,
          size: 4 + Math.random() * 4.5,
          color: ev.particleColor,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.35,
          gravity: 190,
          kind: 'spark',
        });
      }
    }
    if (processedBurstsRef.current.size > 120) {
      processedBurstsRef.current.clear();
    }
  }, [burstEvents]);

  // Keep popover & selected Chicken Coop countdown timers live
  useEffect(() => {
    if (!popover && !selectedCoopId) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 250);
    return () => window.clearInterval(id);
  }, [popover, selectedCoopId]);

  // Handle dropping a Chicken dragged out of the Farm Shop onto a placed Chicken Coop
  const lastShopDropIdRef = useRef(0);
  useEffect(() => {
    if (!pendingShopChickenDrop || pendingShopChickenDrop.id === lastShopDropIdRef.current) return;
    lastShopDropIdRef.current = pendingShopChickenDrop.id;
    const { wx, wy } = screenToWorld(pendingShopChickenDrop.clientX, pendingShopChickenDrop.clientY);
    const coops = stateRef.current.decors.filter((d) => d.type === 'chicken_coop');
    let matchedId: string | null = null;
    let bestDist = Infinity;
    for (const coop of coops) {
      const cIso = gridToIso(coop.gx, coop.gy);
      const dist = Math.hypot((wx - cIso.x) / 1.15, (wy - (cIso.y - 6)) / 0.85);
      if (dist <= 95 && dist < bestDist) {
        bestDist = dist;
        matchedId = coop.id;
      }
    }
    callbacksRef.current.onDropShopChickenOnCoop(matchedId);
  }, [pendingShopChickenDrop]);

  // Helper: convert screen client coords to world iso coords
  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = camRef.current;
    return {
      wx: (sx - rect.width * 0.5) / cam.scale + cam.x,
      wy: (sy - rect.height * 0.5) / cam.scale + cam.y,
    };
  };

  const worldToScreen = (wx: number, wy: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { sx: 0, sy: 0 };
    const rect = canvas.getBoundingClientRect();
    const cam = camRef.current;
    return {
      sx: (wx - cam.x) * cam.scale + rect.width * 0.5,
      sy: (wy - cam.y) * cam.scale + rect.height * 0.5,
    };
  };

  // Hit-testing isometric entities
  const hitTestWorld = (wx: number, wy: number) => {
    const st = stateRef.current;

    // 1. Check Soil Plots first (tight isometric diamond check)
    const { gx, gy } = isoToGrid(wx, wy);
    for (const plot of st.plots) {
      if (Math.abs(gx - plot.gx) <= 0.52 && Math.abs(gy - plot.gy) <= 0.52) {
        return { kind: 'plot' as const, plot };
      }
    }

    // 2. Check placed animal pens / interactive decors (generous pen hit box for Chicken Coops)
    for (const decor of st.decors) {
      if (decor.type === 'chicken_coop') {
        const cIso = gridToIso(decor.gx, decor.gy);
        if (Math.abs(wx - cIso.x) <= 84 && wy >= cIso.y - 62 && wy <= cIso.y + 44) {
          return { kind: 'decor' as const, decor };
        }
      } else if (Math.abs(gx - decor.gx) <= 0.58 && Math.abs(gy - decor.gy) <= 0.58) {
        return { kind: 'decor' as const, decor };
      }
    }

    // 3. Check Feed Mill (dynamic grid position)
    const feedMillPos = getBuildingPos(st, 'feed_mill');
    const feedMillIso = gridToIso(feedMillPos.gx, feedMillPos.gy);
    if (
      Math.abs(wx - feedMillIso.x) <= 64 &&
      wy >= feedMillIso.y - 108 &&
      wy <= feedMillIso.y + 34
    ) {
      return { kind: 'feed_mill' as const };
    }

    // 4. Check Bakery (dynamic grid position)
    const bakeryPos = getBuildingPos(st, 'bakery');
    const bakeryIso = gridToIso(bakeryPos.gx, bakeryPos.gy);
    if (
      Math.abs(wx - bakeryIso.x) <= 72 &&
      wy >= bakeryIso.y - 106 &&
      wy <= bakeryIso.y + 38
    ) {
      return { kind: 'bakery' as const };
    }

    // 4. Check Standalone Silo (dynamic grid position)
    const siloPos = getBuildingPos(st, 'silo');
    const siloIso = gridToIso(siloPos.gx, siloPos.gy);
    if (
      Math.abs(wx - siloIso.x) <= 52 &&
      wy >= siloIso.y - 115 &&
      wy <= siloIso.y + 36
    ) {
      return { kind: 'silo' as const };
    }

    // 5. Check Standalone Red Barn (dynamic grid position)
    const barnPos = getBuildingPos(st, 'barn');
    const barnIso = gridToIso(barnPos.gx, barnPos.gy);
    if (
      Math.abs(wx - barnIso.x) <= 84 &&
      wy >= barnIso.y - 115 &&
      wy <= barnIso.y + 44
    ) {
      return { kind: 'barn' as const };
    }

    // 5. Check Roadside Shop Stall (grassy farm side right beside the dirt road: gx 5.85, gy 7.25)
    const shopIso = gridToIso(5.85, 7.25);
    if (
      Math.abs(wx - shopIso.x) <= 74 &&
      wy >= shopIso.y - 102 &&
      wy <= shopIso.y + 38
    ) {
      return { kind: 'roadside_shop' as const };
    }

    // 5B. Check Newspaper Mailbox on the grass verge right next to Roadside Shop (gx 6.18, gy 8.45)
    const mailIso = gridToIso(6.18, 8.45);
    if (
      Math.abs(wx - mailIso.x) <= 44 &&
      wy >= mailIso.y - 72 &&
      wy <= mailIso.y + 26
    ) {
      return { kind: 'mailbox' as const };
    }

    // 5C. Check Roadside Order Board & Truck (around gx: 7.0, gy: 3.7 and truck at 7.9, 5.0)
    const boardIso = gridToIso(7.0, 3.7);
    if (
      Math.abs(wx - boardIso.x) <= 68 &&
      wy >= boardIso.y - 84 &&
      wy <= boardIso.y + 40
    ) {
      return { kind: 'orders' as const };
    }
    const truckIso = gridToIso(7.9, 5.0);
    if (
      Math.abs(wx - truckIso.x) <= 66 &&
      wy >= truckIso.y - 54 &&
      wy <= truckIso.y + 36
    ) {
      return { kind: 'orders' as const };
    }

    // 6. Check Wild Forest Trees (front-most first by gx + gy so foreground trees win overlaps)
    const wildTrees = st.wildTrees ?? [];
    let bestTree: WildTree | null = null;
    let bestDepth = -Infinity;
    for (const wt of wildTrees) {
      if (cuttingTreesRef.current[wt.id]) continue;
      const tIso = gridToIso(wt.gx, wt.gy);
      const s = wt.scale || 1;
      if (
        Math.abs(wx - tIso.x) <= 44 * s &&
        wy >= tIso.y - 84 * s &&
        wy <= tIso.y + 18 * s
      ) {
        const depth = wt.gx + wt.gy;
        if (depth > bestDepth) {
          bestDepth = depth;
          bestTree = wt;
        }
      }
    }
    if (bestTree) {
      return { kind: 'wild_tree' as const, tree: bestTree };
    }

    return { kind: 'ground' as const };
  };

  const clampCamera = (cam: { x: number; y: number }) => {
    cam.x = Math.max(-2450, Math.min(2450, cam.x));
    cam.y = Math.max(-1060, Math.min(1420, cam.y));
  };

  const spawnLocalBurst = (
    gx: number,
    gy: number,
    text: string,
    color: string,
    particleColor: string
  ) => {
    const pos = gridToIso(gx, gy);
    labelsRef.current.push({
      x: pos.x,
      y: pos.y - 30,
      vy: -38,
      text,
      color,
      life: 0,
      maxLife: 1.2,
    });
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
      const spd = 40 + Math.random() * 75;
      particlesRef.current.push({
        x: pos.x,
        y: pos.y - 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.55 - 50,
        size: 3.5 + Math.random() * 4,
        color: particleColor,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.3,
        gravity: 180,
        kind: 'spark',
      });
    }
  };

  const isPlotRipe = (plot: PlotState, now: number) => {
    if (!plot.crop || plot.plantedAt === null) return false;
    return now - plot.plantedAt >= plot.growthMs;
  };

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const fitCamera = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      // Frame the whole farm (Barn, Bakery, 6+ Soil Plots, Order Board & Road) comfortably
      const fitW = rect.width / 980;
      const fitH = rect.height / 575;
      const ideal = Math.max(0.54, Math.min(1.18, Math.min(fitW, fitH)));
      camRef.current.baseScale = ideal;
      camRef.current.scale = ideal;
      camRef.current.targetScale = ideal;
      camRef.current.x = 42;
      camRef.current.y = 192;
    };

    fitCamera();
    const ro = new ResizeObserver(fitCamera);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let smokeAccum = 0;

    const drawGrassTile = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      tint: number
    ) => {
      const { x, y } = gridToIso(gx, gy);
      ctx.beginPath();
      ctx.moveTo(x, y - TILE_H * 0.5);
      ctx.lineTo(x + TILE_W * 0.5, y);
      ctx.lineTo(x, y + TILE_H * 0.5);
      ctx.lineTo(x - TILE_W * 0.5, y);
      ctx.closePath();

      // Road on gx 7..8
      if (gx === 7 || gx === 8) {
        const roadFill = gx === 7 ? '#D8A96A' : '#CE9B59';
        ctx.fillStyle = roadFill;
        ctx.fill();
        // Subtle dirt pebbles / ruts
        ctx.strokeStyle = 'rgba(138, 86, 36, 0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
        return;
      }

      const grassColors = ['#7ED14B', '#77CA46', '#84D651', '#73C443'];
      ctx.fillStyle = grassColors[tint % grassColors.length];
      ctx.fill();
      ctx.strokeStyle = 'rgba(65, 138, 34, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    const drawPond = (ctx: CanvasRenderingContext2D, time: number) => {
      const c = gridToIso(0.2, 7.6);
      ctx.save();
      ctx.translate(c.x, c.y);

      // Sandy stone shore
      ctx.beginPath();
      ctx.ellipse(0, 2, 76, 38, -0.1, 0, Math.PI * 2);
      ctx.fillStyle = '#C6B07B';
      ctx.fill();
      ctx.strokeStyle = '#6A5B36';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Sparkling blue water
      const waterGrad = ctx.createLinearGradient(0, -28, 0, 34);
      waterGrad.addColorStop(0, '#4CC9F0');
      waterGrad.addColorStop(1, '#2695D4');
      ctx.beginPath();
      ctx.ellipse(0, 2, 66, 31, -0.1, 0, Math.PI * 2);
      ctx.fillStyle = waterGrad;
      ctx.fill();

      // Gentle animated water ripples
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      const wave = Math.sin(time * 2.2) * 4;
      ctx.beginPath();
      ctx.moveTo(-26 + wave, -5);
      ctx.quadraticCurveTo(-10 + wave, -9, 6 + wave, -5);
      ctx.moveTo(-4 - wave, 10);
      ctx.quadraticCurveTo(14 - wave, 6, 30 - wave, 10);
      ctx.stroke();

      // Cute lily pads
      ctx.fillStyle = '#38A83B';
      ctx.strokeStyle = '#1D6B22';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-34, 8, 11, 6, 0.2, 0.2, Math.PI * 1.9);
      ctx.lineTo(-34, 8);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(32, -8, 9, 5, -0.3, 0.3, Math.PI * 1.85);
      ctx.lineTo(32, -8);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const drawTree = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      kind: 'pine' | 'apple',
      scale: number,
      time: number,
      flipX = false,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null = null,
      sawState: {
        phase: 'idle' | 'sawing' | 'falling';
        elapsedSec: number;
        fallT: number;
        fallDir: 1 | -1;
        isSelected: boolean;
      } | null = null
    ) => {
      const { x, y } = gridToIso(gx, gy);
      const sway = Math.sin(time * 1.6 + gx * 1.3 + gy) * 2.2;
      const isSawing = sawState?.phase === 'sawing';
      const isFalling = sawState?.phase === 'falling';
      const fallT = isFalling ? Math.min(1, Math.max(0, sawState.fallT)) : 0;
      const shakeX = isSawing ? Math.sin(sawState.elapsedSec * 52) * 2.5 : 0;
      const fallAlpha = isFalling ? Math.max(0, 1 - Math.pow(fallT, 1.35)) : 1;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // Selected wild tree glowing ring highlight at base
      if (sawState?.isSelected && !isSawing && !isFalling) {
        const pulse = 0.85 + Math.sin(time * 6) * 0.15;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 232, 102, ${pulse})`;
        ctx.fillStyle = 'rgba(255, 232, 102, 0.22)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 4, 38, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Soft ground shadow (fades & shrinks as tree falls)
      ctx.save();
      ctx.globalAlpha = fallAlpha;
      ctx.fillStyle = moveLift ? 'rgba(20, 48, 14, 0.2)' : 'rgba(26, 66, 20, 0.25)';
      ctx.beginPath();
      ctx.ellipse(2, 5, (moveLift ? 34 : 31) * (1 - fallT * 0.45), (moveLift ? 15 : 14) * (1 - fallT * 0.45), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Apply falling tilt & sawing vibration anchored at trunk root (0, 0)
      ctx.save();
      ctx.globalAlpha = fallAlpha;
      ctx.translate(shakeX, 0);
      if (isFalling) {
        const tiltRad = sawState.fallDir * 1.44 * fallT * fallT;
        ctx.rotate(tiltRad);
      }

      const leafySprite = leafyTreeSpriteRef.current;
      if (leafySprite) {
        if (moveLift) {
          ctx.translate(0, -moveLift.liftY);
          ctx.scale(moveLift.scale, moveLift.scale);
          ctx.shadowColor = moveLift.isValid ? '#69DB7C' : '#FF6B6B';
          ctx.shadowBlur = 18;
        }
        // Subtle breeze sway anchored at trunk roots (y = 0)
        const swaySkew = isSawing
          ? Math.sin(sawState.elapsedSec * 44) * 0.045
          : Math.sin(time * 1.45 + gx * 1.3 + gy * 0.9) * 0.026;
        ctx.transform(flipX ? -1 : 1, 0, swaySkew, 1, 0, 0);
        ctx.drawImage(
          leafySprite.img,
          leafySprite.drawX,
          leafySprite.drawY,
          leafySprite.drawW,
          leafySprite.drawH
        );
      } else {
        if (moveLift) {
          ctx.translate(0, -moveLift.liftY);
          ctx.scale(moveLift.scale, moveLift.scale);
        }

        // Trunk (fallback while sprite loads)
        ctx.fillStyle = '#8C4E24';
        ctx.strokeStyle = '#4B250C';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -6, -24, 12, 26, 4);
        ctx.fill();
        ctx.stroke();

        if (kind === 'pine') {
          const layers = [
            { y: -20, w: 30, h: 28, c: '#258733' },
            { y: -38, w: 24, h: 26, c: '#2FA13E' },
            { y: -54, w: 17, h: 22, c: '#44BA4F' },
          ];
          layers.forEach((l, idx) => {
            const sx = sway * (0.4 + idx * 0.3);
            ctx.beginPath();
            ctx.moveTo(sx, l.y - l.h);
            ctx.lineTo(l.w + sx * 0.4, l.y);
            ctx.quadraticCurveTo(sx * 0.3, l.y + 7, -l.w + sx * 0.4, l.y);
            ctx.closePath();
            ctx.fillStyle = l.c;
            ctx.fill();
            ctx.strokeStyle = '#154D1C';
            ctx.lineWidth = 2.3;
            ctx.stroke();
          });
        } else {
          ctx.fillStyle = '#38A83B';
          ctx.strokeStyle = '#19571D';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(-14 + sway * 0.5, -36, 17, 0, Math.PI * 2);
          ctx.arc(14 + sway * 0.5, -35, 16, 0, Math.PI * 2);
          ctx.arc(sway * 0.8, -50, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#5DD152';
          ctx.beginPath();
          ctx.arc(-4 + sway * 0.8, -55, 11, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Active Hay Day Saw reciprocating back-and-forth across the tree trunk during the 1.5s sawing phase!
      if (isSawing) {
        const sawImg = sawImgRef.current;
        const stroke = Math.sin(sawState.elapsedSec * 30) * 16;
        const bladeAngle = -0.36;
        const moveDx = Math.cos(bladeAngle) * stroke;
        const moveDy = Math.sin(bladeAngle) * stroke;

        ctx.save();
        ctx.translate(4 + moveDx, -14 + moveDy);
        ctx.rotate(bladeAngle + Math.sin(sawState.elapsedSec * 30) * 0.05);
        if (sawImg) {
          ctx.shadowColor = 'rgba(42, 20, 4, 0.42)';
          ctx.shadowBlur = 6;
          ctx.drawImage(sawImg, -30, -30, 60, 60);
        } else {
          ctx.fillStyle = '#DCE4EC';
          ctx.strokeStyle = '#4B5563';
          ctx.lineWidth = 2;
          ctx.fillRect(-24, -6, 48, 12);
          ctx.strokeRect(-24, -6, 48, 12);
        }
        ctx.restore();
      }

      ctx.restore();
    };

    const drawBush = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      scale: number,
      berries: boolean
    ) => {
      const { x, y } = gridToIso(gx, gy);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      ctx.fillStyle = 'rgba(26, 66, 20, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 18, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#33942A';
      ctx.strokeStyle = '#195417';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(-9, -4, 10, 0, Math.PI * 2);
      ctx.arc(9, -3, 9.5, 0, Math.PI * 2);
      ctx.arc(0, -10, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#5CC746';
      ctx.beginPath();
      ctx.arc(-3, -13, 6.2, 0, Math.PI * 2);
      ctx.fill();

      if (berries) {
        ctx.fillStyle = '#FF5C77';
        ctx.beginPath();
        ctx.arc(-6, -6, 2.1, 0, Math.PI * 2);
        ctx.arc(5, -9, 2.1, 0, Math.PI * 2);
        ctx.arc(2, -3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawExpansionBoundaries = (
      ctx: CanvasRenderingContext2D,
      visMinX: number,
      visMaxX: number,
      visMinY: number,
      visMaxY: number
    ) => {
      // Subtle dashed meadow lines framing the unlocked central starter farmstead (0..6, 0..7)
      ctx.save();
      const nw = gridToIso(-0.48, -0.48);
      const ne = gridToIso(6.52, -0.48);
      const se = gridToIso(6.52, 7.52);
      const sw = gridToIso(-0.48, 7.52);
      ctx.strokeStyle = 'rgba(255, 248, 214, 0.34)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(nw.x, nw.y);
      ctx.lineTo(ne.x, ne.y);
      ctx.moveTo(sw.x, sw.y);
      ctx.lineTo(se.x, se.y);
      ctx.moveTo(nw.x, nw.y);
      ctx.lineTo(sw.x, sw.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Subtle wooden & stone sector boundary stakes across visible outer estate
      for (const m of EXPANSION_MARKERS) {
        const mp = gridToIso(m.gx, m.gy);
        if (mp.x < visMinX || mp.x > visMaxX || mp.y < visMinY || mp.y > visMaxY) continue;
        ctx.save();
        ctx.translate(mp.x, mp.y);
        if (m.kind === 'stone') {
          ctx.fillStyle = 'rgba(30, 56, 20, 0.24)';
          ctx.beginPath();
          ctx.ellipse(0, 3, 10, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#C9C2B2';
          ctx.strokeStyle = '#6A6254';
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, -6.5, -10, 13, 13, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#E5DFCF';
          ctx.beginPath();
          ctx.ellipse(-1.5, -6, 3.5, 2.2, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(30, 56, 20, 0.24)';
          ctx.beginPath();
          ctx.ellipse(0, 3, 7, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#B8783C';
          ctx.strokeStyle = '#59300F';
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, -3.5, -16, 7, 18, 2);
          ctx.fill();
          ctx.stroke();
          // Little red surveyor ribbon band like Hay Day expansion stakes
          ctx.fillStyle = '#E0483E';
          ctx.fillRect(-3.5, -12, 7, 3);
        }
        ctx.restore();
      }
      ctx.restore();
    };

    const drawFenceRow = (ctx: CanvasRenderingContext2D) => {
      // Wooden fence separating the central starter farmyard from the dirt road along gx = 6.55
      ctx.save();
      for (let gy = 0; gy <= 7; gy++) {
        if (gy === 3 || gy === 4 || gy === 6 || gy === 7) continue; // Openings for Order Board & Roadside Shop entrance
        const p1 = gridToIso(6.55, gy);
        const p2 = gridToIso(6.55, gy + 0.9);

        // Rails
        ctx.strokeStyle = '#5C3213';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 16);
        ctx.lineTo(p2.x, p2.y - 16);
        ctx.moveTo(p1.x, p1.y - 7);
        ctx.lineTo(p2.x, p2.y - 7);
        ctx.stroke();

        ctx.strokeStyle = '#C98949';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 16);
        ctx.lineTo(p2.x, p2.y - 16);
        ctx.moveTo(p1.x, p1.y - 7);
        ctx.lineTo(p2.x, p2.y - 7);
        ctx.stroke();

        // Post
        ctx.fillStyle = '#B57135';
        ctx.strokeStyle = '#4F280C';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, p1.x - 4, p1.y - 24, 8, 25, 2.5);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawMoveGridGuides = (
      ctx: CanvasRenderingContext2D,
      centerGx: number,
      centerGy: number,
      wildTreeSet: Set<string>
    ) => {
      const minX = Math.max(FARM_MIN_GX, Math.round(centerGx) - 9);
      const maxX = Math.min(FARM_MAX_GX, Math.round(centerGx) + 9);
      const minY = Math.max(FARM_MIN_GY, Math.round(centerGy) - 9);
      const maxY = Math.min(FARM_MAX_GY, Math.round(centerGy) + 9);
      ctx.save();
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gy = minY; gy <= maxY; gy++) {
          if (isTileBlockedByEnvironment(gx, gy)) continue;
          if (wildTreeSet.has(`${gx},${gy}`)) continue;
          const { x, y } = gridToIso(gx, gy);
          ctx.beginPath();
          ctx.moveTo(x, y - TILE_H * 0.48);
          ctx.lineTo(x + TILE_W * 0.48, y);
          ctx.lineTo(x, y + TILE_H * 0.48);
          ctx.lineTo(x - TILE_W * 0.48, y);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const drawMoveTileHighlights = (
      ctx: CanvasRenderingContext2D,
      tiles: { gx: number; gy: number }[],
      isValid: boolean,
      time: number
    ) => {
      const pulse = 0.08 * Math.sin(time * 7);
      ctx.save();
      for (const tile of tiles) {
        const { x, y } = gridToIso(tile.gx, tile.gy);
        ctx.beginPath();
        ctx.moveTo(x, y - TILE_H * 0.49);
        ctx.lineTo(x + TILE_W * 0.49, y);
        ctx.lineTo(x, y + TILE_H * 0.49);
        ctx.lineTo(x - TILE_W * 0.49, y);
        ctx.closePath();

        ctx.fillStyle = isValid
          ? `rgba(56, 217, 74, ${0.48 + pulse})`
          : `rgba(235, 58, 48, ${0.52 + pulse})`;
        ctx.fill();

        ctx.strokeStyle = isValid ? '#D3F9D8' : '#FFE3E3';
        ctx.lineWidth = 4.5;
        ctx.stroke();

        ctx.strokeStyle = isValid ? '#2B8A3E' : '#B81D1D';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Subtle crisp X on blocked tiles so red blocked state is unmistakable
        if (!isValid) {
          ctx.strokeStyle = 'rgba(255, 236, 236, 0.85)';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - 16, y - 8);
          ctx.lineTo(x + 16, y + 8);
          ctx.moveTo(x + 16, y - 8);
          ctx.lineTo(x - 16, y + 8);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const drawHoldProgressRing = (
      ctx: CanvasRenderingContext2D,
      wx: number,
      wy: number,
      radius: number,
      progress: number,
      secsRemaining: number,
      time: number
    ) => {
      const clamped = Math.max(0, Math.min(1, progress));
      const startAngle = -Math.PI * 0.5;
      const endAngle = startAngle + Math.PI * 2 * clamped;
      const pulse = 1 + Math.sin(time * 9) * 0.025;

      ctx.save();
      ctx.translate(wx, wy);
      ctx.scale(pulse, pulse);

      // Soft warm glow behind ring
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(42, 20, 6, 0.55)';
      ctx.lineWidth = 11;
      ctx.stroke();

      // Inner subtle track
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.35)';
      ctx.lineWidth = 6.5;
      ctx.stroke();

      // Smooth glowing green-gold fill arc
      const arcGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
      arcGrad.addColorStop(0, '#FFE066');
      arcGrad.addColorStop(0.5, '#8CE99A');
      arcGrad.addColorStop(1, '#37B24D');
      ctx.beginPath();
      ctx.arc(0, 0, radius, startAngle, endAngle);
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Crisp highlight sheen on arc
      ctx.beginPath();
      ctx.arc(0, 0, radius, startAngle, endAngle);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Bright glowing dot at the leading edge of the ring
      const tipX = Math.cos(endAngle) * radius;
      const tipY = Math.sin(endAngle) * radius;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#2B8A3E';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Compact floating pill above ring showing remaining hold seconds
      const labelY = -radius - 20;
      ctx.fillStyle = 'rgba(54, 27, 8, 0.9)';
      ctx.strokeStyle = '#FFD43B';
      ctx.lineWidth = 2.2;
      drawRoundedRect(ctx, -52, labelY - 12, 104, 23, 11);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFF9DB';
      ctx.font = '800 11px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Hold to Move · ${Math.max(1, secsRemaining)}s`, 0, labelY + 3);

      ctx.restore();
    };

    const drawBarn = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      now: number,
      time: number,
      isHovered: boolean,
      isBarnPainted: boolean,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null
    ) => {
      const { x, y } = gridToIso(gx, gy);
      const paintAnim = barnPaintAnimRef.current;
      const showPaintedBarn = isBarnPainted || (paintAnim.active && paintAnim.swapped);
      const popAge = paintAnim.popAt ? (now - paintAnim.popAt) / 340 : 1;
      const popScale =
        popAge < 1 ? 1 + Math.sin(popAge * Math.PI) * 0.12 : 1;

      ctx.save();
      ctx.translate(x, y);

      // Ground shadow (softens & widens slightly when lifted in Move Mode)
      ctx.fillStyle = moveLift ? 'rgba(20, 48, 14, 0.18)' : 'rgba(28, 66, 20, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 16, moveLift ? 84 : 76, moveLift ? 35 : 32, 0, 0, Math.PI * 2);
      ctx.fill();

      // === STANDALONE BARN SPRITE (Barn_Not_Constructed -> Barn_Stage_1) ===
      const activeBarnSprite = showPaintedBarn
        ? barnStage1SpriteRef.current
        : barnUnpaintedSpriteRef.current;

      ctx.save();
      if (moveLift) {
        ctx.translate(0, -moveLift.liftY);
        ctx.scale(moveLift.scale, moveLift.scale);
      }
      ctx.scale(popScale, 2 - popScale);
      if (activeBarnSprite) {
        if (moveLift) {
          ctx.shadowColor = moveLift.isValid ? '#69DB7C' : '#FF6B6B';
          ctx.shadowBlur = 20;
        } else if (isHovered) {
          ctx.shadowColor = '#FFE066';
          ctx.shadowBlur = 16;
        }
        ctx.drawImage(
          activeBarnSprite.img,
          activeBarnSprite.drawX,
          activeBarnSprite.drawY,
          activeBarnSprite.drawW,
          activeBarnSprite.drawH
        );
      } else {
        ctx.fillStyle = showPaintedBarn ? '#D93428' : '#9E8570';
        ctx.strokeStyle = '#4D2812';
        ctx.lineWidth = 2.6;
        drawRoundedRect(ctx, -58, -60, 110, 86, 8);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Animated sweeping paintbrush over the Barn during paint transformation!
      if (paintAnim.active && paintAnim.progress < 0.78) {
        const brushSrc = paintBrushSourceRef.current;
        if (brushSrc) {
          const sweepT = paintAnim.progress / 0.78;
          const bx = -38 + Math.sin(sweepT * Math.PI * 4) * 38;
          const by = -42 + Math.cos(sweepT * Math.PI * 3) * 18;
          const tilt = Math.sin(sweepT * Math.PI * 4) * 0.35 - 0.15;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(tilt);
          ctx.drawImage(brushSrc, -34, -24, 68, 48);
          ctx.restore();
        }
      }

      // Bouncing paint prompt indicator above unpainted Barn (only before painted & not moving)
      if (!moveLift && !showPaintedBarn && !paintAnim.active) {
        const bob = Math.sin(time * 4.2) * 4;
        ctx.save();
        ctx.translate(0, -110 + bob);
        ctx.fillStyle = '#FFFDF2';
        ctx.strokeStyle = '#1971C2';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-5, 15);
        ctx.lineTo(0, 22);
        ctx.lineTo(5, 15);
        ctx.fill();
        const brushSrc = paintBrushSourceRef.current;
        if (brushSrc) {
          ctx.drawImage(brushSrc, -13, -10, 26, 20);
        }
        ctx.restore();
      } else if (!moveLift && isHovered && showPaintedBarn) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, -40, -120, 80, 24, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 12px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('BARN', 0, -104);
      }

      ctx.restore();
    };

    const drawSilo = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      now: number,
      time: number,
      isHovered: boolean,
      isSiloPainted: boolean,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null
    ) => {
      const { x, y } = gridToIso(gx, gy);
      const paintAnim = siloPaintAnimRef.current;
      const showPaintedSilo = isSiloPainted || (paintAnim.active && paintAnim.swapped);
      const popAge = paintAnim.popAt ? (now - paintAnim.popAt) / 340 : 1;
      const popScale =
        popAge < 1 ? 1 + Math.sin(popAge * Math.PI) * 0.12 : 1;

      ctx.save();
      ctx.translate(x, y);

      // Ground shadow
      ctx.fillStyle = moveLift ? 'rgba(20, 48, 14, 0.18)' : 'rgba(28, 66, 20, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 12, moveLift ? 52 : 46, moveLift ? 23 : 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // === STANDALONE SILO SPRITE (Silo_Broken -> Silo_Stage1) ===
      const activeSiloSprite = showPaintedSilo
        ? siloStage1SpriteRef.current
        : siloBrokenSpriteRef.current;

      ctx.save();
      if (moveLift) {
        ctx.translate(0, -moveLift.liftY);
        ctx.scale(moveLift.scale, moveLift.scale);
      }
      ctx.scale(popScale, 2 - popScale);
      if (activeSiloSprite) {
        if (moveLift) {
          ctx.shadowColor = moveLift.isValid ? '#69DB7C' : '#FF6B6B';
          ctx.shadowBlur = 20;
        } else if (isHovered) {
          ctx.shadowColor = '#FFE066';
          ctx.shadowBlur = 16;
        }
        ctx.drawImage(
          activeSiloSprite.img,
          activeSiloSprite.drawX,
          activeSiloSprite.drawY,
          activeSiloSprite.drawW,
          activeSiloSprite.drawH
        );
      } else {
        ctx.fillStyle = showPaintedSilo ? '#D93426' : '#947458';
        ctx.strokeStyle = '#4D2812';
        ctx.lineWidth = 2.6;
        drawRoundedRect(ctx, -28, -76, 56, 94, 10);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Animated sweeping paintbrush over the Silo during paint transformation!
      if (paintAnim.active && paintAnim.progress < 0.78) {
        const brushSrc = paintBrushSourceRef.current;
        if (brushSrc) {
          const sweepT = paintAnim.progress / 0.78;
          const bx = -16 + Math.sin(sweepT * Math.PI * 4) * 26;
          const by = -44 + Math.cos(sweepT * Math.PI * 3) * 18;
          const tilt = Math.sin(sweepT * Math.PI * 4) * 0.35 - 0.15;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(tilt);
          ctx.drawImage(brushSrc, -32, -22, 64, 44);
          ctx.restore();
        }
      }

      // Bouncing paint prompt indicator above broken Silo (only before painted & not moving)
      if (!moveLift && !showPaintedSilo && !paintAnim.active) {
        const bob = Math.sin(time * 4.2 + 1.4) * 4;
        ctx.save();
        ctx.translate(0, -104 + bob);
        ctx.fillStyle = '#FFFDF2';
        ctx.strokeStyle = '#1971C2';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-5, 15);
        ctx.lineTo(0, 22);
        ctx.lineTo(5, 15);
        ctx.fill();
        const brushSrc = paintBrushSourceRef.current;
        if (brushSrc) {
          ctx.drawImage(brushSrc, -13, -10, 26, 20);
        }
        ctx.restore();
      } else if (!moveLift && isHovered && showPaintedSilo) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, -38, -116, 76, 24, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 12px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SILO', 0, -100);
      }

      ctx.restore();
    };

    const drawBakery = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      time: number,
      isHovered: boolean,
      isBaking: boolean,
      bakeProgress: number,
      readyCount: number,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null
    ) => {
      const { x, y } = gridToIso(gx, gy);
      ctx.save();
      ctx.translate(x, y);

      // Ground shadow
      ctx.fillStyle = moveLift ? 'rgba(20, 48, 14, 0.2)' : 'rgba(28, 66, 20, 0.28)';
      ctx.beginPath();
      ctx.ellipse(2, 12, moveLift ? 82 : 74, moveLift ? 35 : 32, 0, 0, Math.PI * 2);
      ctx.fill();

      if (moveLift) {
        ctx.translate(0, -moveLift.liftY);
        ctx.scale(moveLift.scale, moveLift.scale);
        ctx.shadowColor = moveLift.isValid ? '#69DB7C' : '#FF6B6B';
        ctx.shadowBlur = 18;
      } else if (isHovered) {
        ctx.shadowColor = '#FFE066';
        ctx.shadowBlur = 18;
      }
      ctx.shadowBlur = moveLift ? 14 : 0;

      // Stone Chimney (top-left)
      ctx.fillStyle = '#B89B7A';
      ctx.strokeStyle = '#523822';
      ctx.lineWidth = 2.4;
      drawRoundedRect(ctx, -32, -96, 20, 44, 3);
      ctx.fill();
      ctx.stroke();
      // Chimney rim
      ctx.fillStyle = '#D4B898';
      drawRoundedRect(ctx, -35, -100, 26, 8, 2);
      ctx.fill();
      ctx.stroke();

      // Left-front wall (warm cream plaster)
      ctx.fillStyle = '#F7E1BE';
      ctx.strokeStyle = '#5E3415';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-54, -34);
      ctx.lineTo(-4, -10);
      ctx.lineTo(-4, 28);
      ctx.lineTo(-54, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Right-front wall (slightly shaded plaster)
      ctx.fillStyle = '#E5C697';
      ctx.beginPath();
      ctx.moveTo(-4, -10);
      ctx.lineTo(48, -34);
      ctx.lineTo(48, 4);
      ctx.lineTo(-4, 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing arched brick oven on left-front wall!
      const glowPulse = isBaking ? 0.8 + Math.sin(time * 7) * 0.2 : 0.45;
      ctx.fillStyle = isBaking ? `rgba(255, 138, 30, ${glowPulse})` : '#5C2C12';
      ctx.strokeStyle = '#7A3516';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-38, 9);
      ctx.lineTo(-38, -7);
      ctx.quadraticCurveTo(-28, -22, -18, -3);
      ctx.lineTo(-18, 19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (isBaking) {
        ctx.fillStyle = '#FFE57F';
        ctx.beginPath();
        ctx.ellipse(-28, 7, 6, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cozy Bread display counter on right-front wall
      ctx.fillStyle = '#A8622A';
      ctx.strokeStyle = '#4F260B';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(8, 2);
      ctx.lineTo(38, -12);
      ctx.lineTo(38, -2);
      ctx.lineTo(8, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Little loaves sitting on display shelf
      ctx.fillStyle = '#E59732';
      ctx.strokeStyle = '#6B340A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(18, -1, 7, 4.5, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(30, -7, 6.5, 4, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Warm tiled pitched roof
      ctx.fillStyle = '#D9662B';
      ctx.strokeStyle = '#5C200B';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-60, -32);
      ctx.lineTo(-4, -76);
      ctx.lineTo(54, -32);
      ctx.lineTo(-4, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Striped red-and-cream shop awning over right window
      const stripes = 5;
      for (let i = 0; i < stripes; i++) {
        const t0 = i / stripes;
        const t1 = (i + 1) / stripes;
        const x0 = 2 + t0 * 44;
        const y0 = -14 - t0 * 21;
        const x1 = 2 + t1 * 44;
        const y1 = -14 - t1 * 21;
        ctx.fillStyle = i % 2 === 0 ? '#E03D2F' : '#FFF7E4';
        ctx.strokeStyle = '#6B2114';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x1 + 8, y1 + 11);
        ctx.lineTo(x0 + 8, y0 + 11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Cute golden bread emblem sign on roof front
      ctx.fillStyle = '#FFF4CC';
      ctx.strokeStyle = '#6E390B';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-4, -44, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E5962B';
      ctx.beginPath();
      ctx.ellipse(-4, -44, 8, 5, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Active baking progress ring above oven
      if (isBaking) {
        ctx.save();
        ctx.translate(-4, -92);
        ctx.fillStyle = 'rgba(54, 29, 10, 0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFE066';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 11, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * bakeProgress);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(bakeProgress * 100)}%`, 0, 3);
        ctx.restore();
      }

      // Bouncing ready Bread collect bubble!
      if (!moveLift && readyCount > 0) {
        const bob = Math.sin(time * 4.5) * 4;
        ctx.save();
        ctx.translate(22, -96 + bob);
        ctx.fillStyle = '#FFFDF2';
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Little pointer tail
        ctx.beginPath();
        ctx.moveTo(-6, 19);
        ctx.lineTo(0, 27);
        ctx.lineTo(6, 19);
        ctx.fill();
        // Loaf icon
        ctx.fillStyle = '#E59A3C';
        ctx.strokeStyle = '#6B340A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 1, 12, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Count badge
        ctx.fillStyle = '#2F9E44';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(15, -13, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${readyCount}`, 15, -9);
        ctx.restore();
      } else if (!moveLift && isHovered) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, -38, -118, 76, 24, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 12px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('BAKERY', 0, -102);
      }

      ctx.restore();
    };

    const drawFeedMill = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      time: number,
      isHovered: boolean,
      isMilling: boolean,
      millProgress: number,
      readyCount: number,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null
    ) => {
      const { x, y } = gridToIso(gx, gy);
      ctx.save();
      ctx.translate(x, y);

      if (moveLift) {
        ctx.fillStyle = 'rgba(20, 48, 14, 0.22)';
        ctx.beginPath();
        ctx.ellipse(2, 16, 62, 27, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(0, -moveLift.liftY);
        ctx.scale(moveLift.scale, moveLift.scale);
      }

      if (isHovered || moveLift) {
        ctx.shadowColor = moveLift ? (moveLift.isValid ? '#69DB7C' : '#FF6B6B') : '#FFF176';
        ctx.shadowBlur = 18;
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(28, 66, 20, 0.25)';
      ctx.beginPath();
      ctx.ellipse(2, 16, 56, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stone base foundation
      ctx.fillStyle = '#B5ADA0';
      ctx.strokeStyle = '#574E42';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.lineTo(0, 22);
      ctx.lineTo(42, 4);
      ctx.lineTo(42, -6);
      ctx.lineTo(0, 12);
      ctx.lineTo(-42, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wooden mill tower (left wall)
      ctx.fillStyle = '#B87638';
      ctx.strokeStyle = '#522C0D';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-36, -4);
      ctx.lineTo(0, 12);
      ctx.lineTo(0, -52);
      ctx.lineTo(-28, -62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wooden mill tower (right sunlit wall)
      ctx.fillStyle = '#D4924E';
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(36, -4);
      ctx.lineTo(28, -62);
      ctx.lineTo(0, -52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Timber planks detail
      ctx.strokeStyle = 'rgba(82, 44, 13, 0.32)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-18, 4);
      ctx.lineTo(-14, -56);
      ctx.moveTo(18, 4);
      ctx.lineTo(14, -56);
      ctx.stroke();

      // Grain chute hopper on left side
      ctx.fillStyle = '#8F511E';
      ctx.strokeStyle = '#4A2408';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-40, -24);
      ctx.lineTo(-24, -18);
      ctx.lineTo(-24, -4);
      ctx.lineTo(-38, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Spinning wooden grinder wheel on front-right face
      ctx.save();
      ctx.translate(18, -22);
      const wheelRot = isMilling ? time * 5.2 : time * 0.45;
      ctx.rotate(wheelRot);
      ctx.fillStyle = '#F2C96B';
      ctx.strokeStyle = '#5C310C';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(-13, 0);
        ctx.lineTo(13, 0);
        ctx.stroke();
      }
      ctx.fillStyle = '#7A4212';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Country green pitched shingle roof
      ctx.fillStyle = '#3E8E36';
      ctx.strokeStyle = '#1B4A16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-40, -54);
      ctx.lineTo(0, -88);
      ctx.lineTo(40, -54);
      ctx.lineTo(0, -40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Roof highlight crest
      ctx.fillStyle = '#5BB34B';
      ctx.beginPath();
      ctx.moveTo(0, -86);
      ctx.lineTo(36, -55);
      ctx.lineTo(0, -43);
      ctx.closePath();
      ctx.fill();

      // Active milling progress ring above roof
      if (isMilling) {
        ctx.save();
        ctx.translate(0, -100);
        ctx.fillStyle = 'rgba(46, 24, 6, 0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#7CE850';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 11, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * millProgress);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(millProgress * 100)}%`, 0, 3);
        ctx.restore();
      }

      // Bouncing ready Chicken Feed collect bubble
      if (!moveLift && readyCount > 0) {
        const bob = Math.sin(time * 4.5 + 1.1) * 4;
        ctx.save();
        ctx.translate(18, -98 + bob);
        ctx.fillStyle = '#FFFDF2';
        ctx.strokeStyle = '#2F9E44';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-6, 19);
        ctx.lineTo(0, 27);
        ctx.lineTo(6, 19);
        ctx.fill();
        const feedImg = getPreloadedFarmAssets().chickenFeedImg;
        if (feedImg) {
          ctx.drawImage(feedImg, -14, -14, 28, 28);
        }
        ctx.fillStyle = '#2F9E44';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(15, -13, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${readyCount}`, 15, -9);
        ctx.restore();
      } else if (!moveLift && isHovered) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, -44, -118, 88, 24, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 11.5px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('FEED MILL', 0, -102);
      }

      ctx.restore();
    };

    const drawOrderBoardAndTruck = (
      ctx: CanvasRenderingContext2D,
      time: number,
      isHovered: boolean,
      readyOrders: number
    ) => {
      // === ROADSIDE ORDER BOARD ===
      const bPos = gridToIso(7.0, 3.7);
      ctx.save();
      ctx.translate(bPos.x, bPos.y);

      if (isHovered) {
        ctx.shadowColor = '#FFE066';
        ctx.shadowBlur = 16;
      }

      // Shadow
      ctx.fillStyle = 'rgba(55, 42, 18, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 6, 30, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Wooden posts
      ctx.fillStyle = '#8C4E1D';
      ctx.strokeStyle = '#4A2409';
      ctx.lineWidth = 2.4;
      drawRoundedRect(ctx, -20, -34, 8, 38, 2);
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, 12, -34, 8, 38, 2);
      ctx.fill();
      ctx.stroke();

      // Notice board panel
      ctx.fillStyle = '#C97C36';
      drawRoundedRect(ctx, -28, -68, 56, 38, 5);
      ctx.fill();
      ctx.stroke();

      // Inner corkboard
      ctx.fillStyle = '#E6B274';
      drawRoundedRect(ctx, -23, -63, 46, 28, 3);
      ctx.fill();

      // Little roof over board
      ctx.fillStyle = '#A63A24';
      ctx.beginPath();
      ctx.moveTo(-34, -66);
      ctx.lineTo(0, -80);
      ctx.lineTo(34, -66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pinned order slips
      const slips = [
        { sx: -19, sy: -60, pin: '#E03131' },
        { sx: -4, sy: -58, pin: '#2F9E44' },
        { sx: 9, sy: -60, pin: '#1971C2' },
      ];
      slips.forEach((s) => {
        ctx.fillStyle = '#FFF9E2';
        ctx.strokeStyle = '#8A5A2B';
        ctx.lineWidth = 1.2;
        ctx.fillRect(s.sx, s.sy, 11, 14);
        ctx.strokeRect(s.sx, s.sy, 11, 14);
        ctx.fillStyle = s.pin;
        ctx.beginPath();
        ctx.arc(s.sx + 5.5, s.sy + 1, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Green Ready Order Checkmark Badge!
      if (readyOrders > 0) {
        const bob = Math.sin(time * 4.8) * 4;
        ctx.save();
        ctx.translate(22, -82 + bob);
        ctx.fillStyle = '#2FB344';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.lineTo(-1, 4.5);
        ctx.lineTo(6, -4.5);
        ctx.stroke();
        ctx.restore();
      } else if (isHovered) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -40, -102, 80, 22, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ORDERS', 0, -87);
      }
      ctx.restore();

      // === CUTE RED FARM DELIVERY TRUCK ===
      let truckGy = 5.0;
      let engineBob = 0;
      if (truckAnimRef.current.active) {
        const p = truckAnimRef.current.progress;
        engineBob = Math.sin(time * 32) * 1.4;
        if (p < 0.48) {
          // Drive up the road away from farm
          const ease = (p / 0.48) * (p / 0.48);
          truckGy = 5.0 - ease * 8.5;
        } else if (p < 0.62) {
          truckGy = -3.8;
        } else {
          // Return smoothly into parking spot
          const backT = (p - 0.62) / 0.38;
          const easeOut = 1 - Math.pow(1 - backT, 2);
          truckGy = -3.8 + easeOut * 8.8;
        }
      }

      if (truckGy > -2.5) {
        const tPos = gridToIso(7.9, truckGy);
        ctx.save();
        ctx.translate(tPos.x, tPos.y + engineBob);

        // Truck shadow
        ctx.fillStyle = 'rgba(65, 42, 16, 0.3)';
        ctx.beginPath();
        ctx.ellipse(2, 12, 42, 18, -0.35, 0, Math.PI * 2);
        ctx.fill();

        // Truck wooden cargo bed (rear-left)
        ctx.fillStyle = '#C9833C';
        ctx.strokeStyle = '#572D0D';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-34, -8);
        ctx.lineTo(-2, -24);
        ctx.lineTo(14, -14);
        ctx.lineTo(-18, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cargo bed side wall
        ctx.fillStyle = '#B06A28';
        ctx.beginPath();
        ctx.moveTo(-34, -8);
        ctx.lineTo(-18, 2);
        ctx.lineTo(-18, 13);
        ctx.lineTo(-34, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Red truck cab (front-right facing up-right along road)
        ctx.fillStyle = '#E0312B';
        ctx.strokeStyle = '#5C110E';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-6, -12);
        ctx.lineTo(18, -24);
        ctx.lineTo(36, -12);
        ctx.lineTo(36, 4);
        ctx.lineTo(12, 16);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cab roof
        ctx.fillStyle = '#F24942';
        ctx.beginPath();
        ctx.moveTo(0, -28);
        ctx.lineTo(18, -36);
        ctx.lineTo(30, -28);
        ctx.lineTo(12, -20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Windshield glass
        ctx.fillStyle = '#B2EBF2';
        ctx.strokeStyle = '#335C67';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(15, -22);
        ctx.lineTo(28, -28);
        ctx.lineTo(33, -17);
        ctx.lineTo(20, -11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Wheels
        [
          { wx: -18, wy: 11 },
          { wx: 18, wy: 13 },
        ].forEach((w) => {
          ctx.fillStyle = '#2B2D42';
          ctx.strokeStyle = '#111111';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(w.wx, w.wy, 9, 10, 0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#CBD5E1';
          ctx.beginPath();
          ctx.ellipse(w.wx, w.wy, 4, 4.5, 0.25, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.restore();
      }
    };

    const drawRoadsideShop = (
      ctx: CanvasRenderingContext2D,
      time: number,
      isHovered: boolean,
      soldCount: number,
      visiting: { name: string; activeShopCount: number } | null
    ) => {
      const sPos = gridToIso(5.85, 7.25);
      ctx.save();
      ctx.translate(sPos.x, sPos.y);

      // Packed dirt market apron & soft stall shadow
      ctx.fillStyle = 'rgba(72, 46, 18, 0.24)';
      ctx.beginPath();
      ctx.ellipse(2, 16, 70, 31, 0, 0, Math.PI * 2);
      ctx.fill();

      const shopSprite = roadsideShopSpriteRef.current;
      if (shopSprite) {
        if (isHovered) {
          ctx.shadowColor = '#FFE066';
          ctx.shadowBlur = 18;
        }
        ctx.drawImage(
          shopSprite.img,
          shopSprite.drawX,
          shopSprite.drawY,
          shopSprite.drawW,
          shopSprite.drawH
        );
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#C97B35';
        ctx.strokeStyle = '#5C2E0B';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -46, -54, 92, 62, 8);
        ctx.fill();
        ctx.stroke();
      }

      // Floating bouncing golden Coin alert when player's listed crates have SOLD!
      if (!visiting && soldCount > 0) {
        const bob = Math.sin(time * 5.2) * 4.5;
        ctx.save();
        ctx.translate(0, -108 + bob);
        ctx.fillStyle = '#FFD43B';
        ctx.strokeStyle = '#6B3807';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFF9DB';
        ctx.beginPath();
        ctx.arc(-4, -5, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#5C2C04';
        ctx.font = '900 16px Fredoka, Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('$', 0, 6);

        // Count chip on top-right of coin badge
        ctx.fillStyle = '#2FB344';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(14, -12, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 11px Nunito, sans-serif';
        ctx.fillText(String(soldCount), 14, -8);
        ctx.restore();
      } else if (visiting && visiting.activeShopCount > 0) {
        // Bouncing emerald sale tag above friend's Roadside Shop so visitors spot items for sale immediately!
        const bob = Math.sin(time * 4.6) * 4;
        ctx.save();
        ctx.translate(0, -106 + bob);
        ctx.fillStyle = '#2B9348';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.6;
        drawRoundedRect(ctx, -48, -14, 96, 26, 13);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`SHOP · ${visiting.activeShopCount} LEFT`, 0, 3);
        ctx.restore();
      } else if (isHovered) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -56, -112, 112, 23, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(visiting ? `${visiting.name.toUpperCase()} SHOP` : 'ROADSIDE SHOP', 0, -96);
      }

      ctx.restore();
    };

    const drawNewspaperMailbox = (
      ctx: CanvasRenderingContext2D,
      time: number,
      isHovered: boolean,
      hasNewPaper: boolean
    ) => {
      const mPos = gridToIso(6.18, 8.45);
      ctx.save();
      ctx.translate(mPos.x, mPos.y);

      // Soft ground shadow
      ctx.fillStyle = 'rgba(55, 42, 18, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 22, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animate lively Hay Day mailbox flag/wobble bounce when a fresh Daily Dirt edition arrives!
      const bounceCycle = hasNewPaper ? Math.max(0, Math.sin(time * 5.2)) : 0;
      const wobble = hasNewPaper ? Math.sin(time * 9.5) * 0.085 * bounceCycle : 0;
      const hopY = hasNewPaper ? -bounceCycle * 5.5 : 0;

      ctx.save();
      ctx.translate(0, hopY);
      ctx.rotate(wobble);

      const mailSprite = newspaperMailboxSpriteRef.current;
      if (mailSprite) {
        if (isHovered || hasNewPaper) {
          ctx.shadowColor = isHovered ? '#FFE066' : 'rgba(255, 224, 102, 0.7)';
          ctx.shadowBlur = isHovered ? 16 : 9;
        }
        ctx.drawImage(
          mailSprite.img,
          mailSprite.drawX,
          mailSprite.drawY,
          mailSprite.drawW,
          mailSprite.drawH
        );
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#9E6126';
        ctx.fillRect(-4, -26, 8, 30);
        ctx.fillStyle = '#D9DEE3';
        drawRoundedRect(ctx, -16, -44, 32, 20, 6);
        ctx.fill();
      }
      ctx.restore();

      // Crisp floating "DAILY DIRT" / New Edition sparkle badge
      if (hasNewPaper) {
        const bob = Math.sin(time * 5.4) * 3.5;
        ctx.save();
        ctx.translate(10, -72 + bob);
        ctx.fillStyle = '#E03131';
        ctx.strokeStyle = '#FFF9DB';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -28, -11, 56, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 10px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('NEW AD!', 0, 3);
        ctx.restore();
      } else if (isHovered) {
        ctx.fillStyle = '#FFF7DE';
        ctx.strokeStyle = '#6B3811';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -46, -80, 92, 22, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5A2B09';
        ctx.font = '800 11px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DAILY DIRT', 0, -65);
      }

      ctx.restore();
    };

    const drawPlot = (
      ctx: CanvasRenderingContext2D,
      plot: PlotState,
      overrideGx: number,
      overrideGy: number,
      now: number,
      time: number,
      isHovered: boolean,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null
    ) => {
      const { x, y } = gridToIso(overrideGx, overrideGy);
      const bounceAge = plotBounceRef.current[plot.id]
        ? (now - plotBounceRef.current[plot.id]) / 260
        : 1;
      const squash =
        bounceAge < 1 ? 1 + Math.sin(bounceAge * Math.PI) * 0.12 : 1;

      ctx.save();
      ctx.translate(x, y);

      if (moveLift) {
        // Soft floating shadow beneath lifted soil plot
        ctx.fillStyle = 'rgba(20, 48, 14, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, 6, 46, 21, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(0, -moveLift.liftY);
        ctx.scale(moveLift.scale, moveLift.scale);
      }

      ctx.scale(squash, 2 - squash);

      // Check if this is a Wheat or Corn plot with its full isometric stage sprite ready
      const cropElapsed =
        plot.crop !== null && plot.plantedAt !== null
          ? Math.max(0, now - plot.plantedAt)
          : 0;
      const cropProgress =
        plot.crop !== null && plot.growthMs > 0
          ? Math.min(1, cropElapsed / plot.growthMs)
          : 0;
      const cropStageIdx =
        cropProgress >= 1 ? 3 : cropProgress >= 0.67 ? 2 : cropProgress >= 0.33 ? 1 : 0;
      const activeCropStageSprite =
        plot.crop === 'wheat'
          ? wheatStageSpritesRef.current[cropStageIdx]
          : plot.crop === 'corn'
          ? cornStageSpritesRef.current[cropStageIdx]
          : null;
      const useFullCropStageSprite = !!activeCropStageSprite;

      const stage5Entry = cropStage5Ref.current[plot.id];
      const stage5Remaining = plot.crop === null && stage5Entry ? stage5Entry.until - now : 0;
      const stage5Sprite =
        stage5Entry?.crop === 'corn'
          ? cornStage5SpriteRef.current
          : wheatStage5SpriteRef.current;
      const showCropStage5 =
        plot.crop === null && stage5Remaining > 0 && !!stage5Sprite;

      if (useFullCropStageSprite && activeCropStageSprite) {
        const breezeSkew =
          cropStageIdx >= 2
            ? Math.sin(time * 2.5 + plot.gx * 1.2 + plot.gy * 0.8) * (cropStageIdx === 3 ? 0.024 : 0.014)
            : 0;
        ctx.save();
        if (isHovered) {
          ctx.shadowColor = '#FFF176';
          ctx.shadowBlur = 14;
        }
        // Subtle breeze sway anchored at soil base
        ctx.transform(1, 0, breezeSkew, 1, 0, 0);
        ctx.drawImage(
          activeCropStageSprite.img,
          activeCropStageSprite.drawX,
          activeCropStageSprite.drawY,
          activeCropStageSprite.drawW,
          activeCropStageSprite.drawH
        );
        ctx.restore();
      } else {
        const fieldSprite = fieldSpriteRef.current;
        if (fieldSprite) {
          ctx.save();
          if (isHovered) {
            ctx.shadowColor = '#FFF176';
            ctx.shadowBlur = 12;
          }
          ctx.drawImage(
            fieldSprite.img,
            fieldSprite.drawX,
            fieldSprite.drawY,
            fieldSprite.drawW,
            fieldSprite.drawH
          );
          ctx.restore();
        } else {
          // Soil 3D side bevel fallback
          ctx.fillStyle = '#6E3E1C';
          ctx.beginPath();
          ctx.moveTo(-TILE_W * 0.44, 0);
          ctx.lineTo(0, TILE_H * 0.44);
          ctx.lineTo(TILE_W * 0.44, 0);
          ctx.lineTo(TILE_W * 0.44, 6);
          ctx.lineTo(0, TILE_H * 0.44 + 6);
          ctx.lineTo(-TILE_W * 0.44, 6);
          ctx.closePath();
          ctx.fill();

          // Main tilled soil diamond fallback
          ctx.beginPath();
          ctx.moveTo(0, -TILE_H * 0.44);
          ctx.lineTo(TILE_W * 0.44, 0);
          ctx.lineTo(0, TILE_H * 0.44);
          ctx.lineTo(-TILE_W * 0.44, 0);
          ctx.closePath();

          ctx.fillStyle = plot.crop ? '#8D5224' : '#9E6130';
          ctx.fill();
          ctx.strokeStyle = isHovered ? '#FFF176' : '#592E10';
          ctx.lineWidth = isHovered ? 3.2 : 2.2;
          ctx.stroke();

          // Neat diagonal soil furrows
          ctx.strokeStyle = 'rgba(72, 34, 10, 0.42)';
          ctx.lineWidth = 2;
          for (let i = -2; i <= 2; i++) {
            const off = i * 8;
            ctx.beginPath();
            ctx.moveTo(-22 + off * 0.5, off * 0.45 - 6);
            ctx.lineTo(22 + off * 0.5, off * 0.45 + 6);
            ctx.stroke();
          }
        }

        // Overlay freshly harvested Stage 5 (cut wheat sheaves or corn baskets) briefly before revealing clean Field.webp
        if (showCropStage5 && stage5Sprite) {
          const fadeAlpha = stage5Remaining < 260 ? Math.max(0, stage5Remaining / 260) : 1;
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.drawImage(
            stage5Sprite.img,
            stage5Sprite.drawX,
            stage5Sprite.drawY,
            stage5Sprite.drawW,
            stage5Sprite.drawH
          );
          ctx.restore();
        }
      }

      // Draw crop growth stages
      if (plot.crop && plot.plantedAt !== null) {
        const elapsed = Math.max(0, now - plot.plantedAt);
        const progress = Math.min(1, elapsed / plot.growthMs);
        const ripe = progress >= 1;
        const sway = Math.sin(time * 2.8 + plot.gx * 1.1 + plot.gy * 0.7) * (ripe ? 4 : 2);

        const spots = [
          { dx: -18, dy: -3 },
          { dx: 0, dy: -10 },
          { dx: 18, dy: -3 },
          { dx: -9, dy: 5 },
          { dx: 10, dy: 5 },
          { dx: 0, dy: 12 },
        ];

        if (!useFullCropStageSprite) {
          if (plot.crop === 'wheat') {
            const wheatImg = wheatImgRef.current;
            if (wheatImg && wheatImg.complete && wheatImg.naturalWidth > 0) {
              spots.forEach((s, idx) => {
                const stalkSway = sway * (0.55 + progress * 0.65);
                if (progress < 0.35) {
                  const h = 7 + progress * 24;
                  ctx.strokeStyle = '#53A82E';
                  ctx.lineWidth = 2.6;
                  ctx.lineCap = 'round';
                  ctx.beginPath();
                  ctx.moveTo(s.dx, s.dy);
                  ctx.quadraticCurveTo(s.dx + stalkSway * 0.4, s.dy - h * 0.5, s.dx + stalkSway, s.dy - h);
                  ctx.stroke();
                } else {
                  const growthScale = 0.52 + progress * 0.58;
                  const drawW = 24 * growthScale;
                  const drawH = 26 * growthScale;
                  const leanRad = stalkSway * 0.032 + (idx % 2 === 0 ? -0.14 : 0.14);
                  ctx.save();
                  ctx.translate(s.dx, s.dy + 2);
                  ctx.rotate(leanRad);
                  if (!ripe) {
                    ctx.filter = 'hue-rotate(24deg) saturate(0.88)';
                  }
                  ctx.drawImage(wheatImg, -drawW * 0.5, -drawH + 2, drawW, drawH);
                  ctx.restore();
                }
              });
            }
          } else {
            // Corn crop fallback while sprite loads
            spots.forEach((s, idx) => {
              const h = 10 + progress * 28 + (idx % 2) * 4;
              const stalkSway = sway * (0.5 + progress * 0.5);
              ctx.strokeStyle = '#2F8F2B';
              ctx.lineWidth = 3.4;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(s.dx, s.dy);
              ctx.quadraticCurveTo(s.dx + stalkSway * 0.3, s.dy - h * 0.5, s.dx + stalkSway, s.dy - h);
              ctx.stroke();

              if (progress > 0.25) {
                ctx.strokeStyle = '#53C440';
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(s.dx + stalkSway * 0.4, s.dy - h * 0.45);
                ctx.quadraticCurveTo(s.dx - 10, s.dy - h * 0.55, s.dx - 13, s.dy - h * 0.3);
                ctx.moveTo(s.dx + stalkSway * 0.4, s.dy - h * 0.55);
                ctx.quadraticCurveTo(s.dx + 10, s.dy - h * 0.65, s.dx + 13, s.dy - h * 0.38);
                ctx.stroke();
              }

              if (progress > 0.68) {
                ctx.fillStyle = '#FFD729';
                ctx.strokeStyle = '#8F5600';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.ellipse(
                  s.dx + stalkSway * 0.65 + 3,
                  s.dy - h * 0.58,
                  ripe ? 4.2 : 3,
                  ripe ? 7.5 : 5,
                  0.35,
                  0,
                  Math.PI * 2
                );
                ctx.fill();
                ctx.stroke();
              }
            });
          }
        }

        // Subtle growth progress arc when growing, or golden shimmer sparkle when ripe
        if (!ripe) {
          const secsLeft = Math.ceil((plot.growthMs - elapsed) / 1000);
          const timeLabel = formatTimerSeconds(secsLeft);
          ctx.fillStyle = 'rgba(42, 23, 8, 0.74)';
          drawRoundedRect(ctx, -23, -48, 46, 16, 8);
          ctx.fill();
          // Mini green fill bar inside
          ctx.fillStyle = '#6BE340';
          drawRoundedRect(ctx, -21, -46, Math.max(4, 42 * progress), 12, 6);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 10px Nunito, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(timeLabel, 0, -36.5);
        } else {
          // Animated golden star glint signaling "Swipe or Tap to Harvest!"
          const pulse = 0.55 + Math.sin(time * 5 + plot.gx * 2) * 0.45;
          ctx.save();
          ctx.translate(0, -40 - Math.sin(time * 3.5 + plot.gy) * 3);
          ctx.globalAlpha = pulse;
          ctx.fillStyle = '#FFF9C4';
          ctx.strokeStyle = '#E08E00';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const r = i % 2 === 0 ? 8 : 3.2;
            const a = (i * Math.PI) / 4;
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    };

    const drawDecor = (
      ctx: CanvasRenderingContext2D,
      decor: FarmDecor,
      overrideGx: number,
      overrideGy: number,
      now: number,
      time: number,
      moveLift: { liftY: number; scale: number; isValid: boolean } | null
    ) => {
      const { x, y } = gridToIso(overrideGx, overrideGy);
      const shopDef = SHOP_ITEMS.find((s) => s.decorType === decor.type);
      const canCollect =
        !moveLift &&
        !!shopDef?.producesCoins &&
        !!shopDef.produceCooldownMs &&
        now - decor.lastCollectedAt >= shopDef.produceCooldownMs;

      if (decor.type === 'pine_tree') {
        drawTree(
          ctx,
          overrideGx,
          overrideGy,
          'pine',
          0.92,
          time,
          Math.round(overrideGx + overrideGy) % 2 === 1,
          moveLift
        );
        return;
      }

      ctx.save();
      ctx.translate(x, y);
      if (moveLift) {
        ctx.fillStyle = 'rgba(20, 48, 14, 0.2)';
        ctx.beginPath();
        ctx.ellipse(0, 6, 40, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(0, -moveLift.liftY);
        ctx.scale(moveLift.scale, moveLift.scale);
      }

      if (decor.type === 'hay_bales') {
        // Cozy golden hay rolls
        ctx.fillStyle = 'rgba(35, 72, 20, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, 6, 30, 14, 0, 0, Math.PI * 2);
        ctx.fill();

        const drawBale = (bx: number, by: number) => {
          ctx.fillStyle = '#F0BE42';
          ctx.strokeStyle = '#7D4E09';
          ctx.lineWidth = 2.2;
          drawRoundedRect(ctx, bx - 16, by - 12, 32, 20, 9);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFD966';
          ctx.beginPath();
          ctx.ellipse(bx - 10, by - 2, 6, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        };
        drawBale(-10, 0);
        drawBale(11, 2);
        drawBale(1, -13);
      } else if (decor.type === 'sunflower_patch') {
        const flowers = [
          { fx: -16, fy: 0 },
          { fx: 0, fy: -6 },
          { fx: 16, fy: 2 },
          { fx: -5, fy: 8 },
        ];
        flowers.forEach((f, idx) => {
          const sway = Math.sin(time * 2.5 + idx) * 2.5;
          ctx.strokeStyle = '#2F8F2B';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(f.fx, f.fy);
          ctx.lineTo(f.fx + sway, f.fy - 22);
          ctx.stroke();
          // Petals
          ctx.fillStyle = '#FFD426';
          ctx.strokeStyle = '#8F5300';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(f.fx + sway, f.fy - 24, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Brown center
          ctx.fillStyle = '#6B340A';
          ctx.beginPath();
          ctx.arc(f.fx + sway, f.fy - 24, 4.2, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (decor.type === 'scarecrow') {
        // Post & cross arms
        ctx.strokeStyle = '#6E3B16';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(0, -40);
        ctx.moveTo(-22, -26);
        ctx.lineTo(22, -26);
        ctx.stroke();
        // Plaid shirt
        ctx.fillStyle = '#E04836';
        ctx.strokeStyle = '#5C180E';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, -10, -32, 20, 22, 4);
        ctx.fill();
        ctx.stroke();
        // Head
        ctx.fillStyle = '#F5D598';
        ctx.beginPath();
        ctx.arc(0, -40, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Straw hat
        ctx.fillStyle = '#F2C14E';
        ctx.beginPath();
        ctx.ellipse(0, -47, 17, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -48, 9, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
      } else if (decor.type === 'windmill') {
        // Tall rustic windmill with rotating wooden sails!
        ctx.fillStyle = 'rgba(28, 66, 20, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, 8, 36, 16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#E3C396';
        ctx.strokeStyle = '#5C3415';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-22, 8);
        ctx.lineTo(-13, -72);
        ctx.lineTo(13, -72);
        ctx.lineTo(22, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Red dome roof
        ctx.fillStyle = '#D93B2B';
        ctx.beginPath();
        ctx.arc(0, -72, 14, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Spinning sails
        ctx.save();
        ctx.translate(0, -68);
        ctx.rotate(time * 1.15);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.fillStyle = '#FFF5D6';
          ctx.strokeStyle = '#6B3A14';
          ctx.lineWidth = 2;
          drawRoundedRect(ctx, -4, -44, 11, 38, 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#8C4E1D';
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (decor.type === 'chicken_coop') {
        const coopSprite = chickenCoopSpriteRef.current;
        const chickens = decor.chickens ?? [];
        const isSelectedCoop = !moveLift && selectedCoopIdRef.current === decor.id;
        const isShopDragging = !!draggingShopChickenRef.current;
        const hasOpenSlot = chickens.length < MAX_CHICKENS_PER_COOP;

        // Soft highlight ring when selected or when dragging a Chicken from the Shop
        if (isShopDragging) {
          const pulse = 0.55 + Math.sin(time * 7) * 0.25;
          ctx.save();
          ctx.fillStyle = hasOpenSlot
            ? `rgba(81, 207, 102, ${0.22 * pulse})`
            : 'rgba(255, 107, 107, 0.2)';
          ctx.strokeStyle = hasOpenSlot ? '#40C057' : '#FA5252';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(0, 6, 92, 46, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (isSelectedCoop) {
          ctx.save();
          ctx.strokeStyle = '#FFE066';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(0, 6, 86, 43, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Draw authentic Hay Day Chicken Coop sprite
        if (coopSprite) {
          ctx.save();
          if (moveLift) {
            ctx.shadowColor = moveLift.isValid ? '#69DB7C' : '#FF6B6B';
            ctx.shadowBlur = 18;
          }
          ctx.drawImage(
            coopSprite.img,
            coopSprite.drawX,
            coopSprite.drawY,
            coopSprite.drawW,
            coopSprite.drawH
          );
          ctx.restore();
        } else {
          // Minimal fallback while loading
          ctx.fillStyle = '#D6BC6B';
          ctx.strokeStyle = '#7A5B22';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 4, 60, 30, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Render all chickens inside the fenced pen (depth-sorted by local y)
        const chickenSprites = chickenSpritesRef.current;
        const eggImg = eggImgRef.current;
        const sortedChickens = chickens
          .map((ch, idx) => {
            const sim = chickenSimRef.current[ch.id];
            const anchor = COOP_CHICKEN_ANCHORS[idx % COOP_CHICKEN_ANCHORS.length];
            const lx = sim ? sim.lx : anchor.lx;
            const ly = sim ? sim.ly : anchor.ly;
            return { ch, sim, lx, ly };
          })
          .sort((a, b) => a.ly - b.ly);

        let readyEggsCount = 0;
        let hungryCount = 0;

        for (const entry of sortedChickens) {
          const { ch, sim, lx, ly } = entry;
          const phase = ch.phase;
          if (phase === 'ready') readyEggsCount++;
          if (phase === 'hungry') hungryCount++;

          // Record exact live world position for pixel-accurate swipe feeding / egg collecting!
          if (!moveLift) {
            liveChickenWorldPosRef.current[ch.id] = {
              coopId: decor.id,
              chickenId: ch.id,
              wx: x + lx,
              wy: y + ly,
            };
          }

          const facingRight = sim ? sim.facingRight : ch.seed % 2 === 0;
          const animTime = sim ? sim.animTime : 0;

          ctx.save();
          ctx.translate(lx, ly);

          // Tiny cozy ground shadow under each chicken
          ctx.fillStyle = 'rgba(54, 34, 10, 0.28)';
          ctx.beginPath();
          ctx.ellipse(0, 1, 12, 5.5, 0, 0, Math.PI * 2);
          ctx.fill();

          if (phase === 'ready') {
            // 4. Egg Ready State — EXCLUSIVELY plays Full 5-frame loop (01 -> 05) alongside Egg.webp
            // Straw nest ring under ready chicken
            ctx.fillStyle = '#E8C563';
            ctx.strokeStyle = '#9C711B';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(0, 1, 14, 6.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Egg.webp visibly tucked right beneath / beside the chicken
            if (eggImg) {
              ctx.save();
              ctx.translate(10, -1);
              ctx.rotate(Math.sin(time * 3.8 + ch.seed) * 0.06);
              ctx.drawImage(eggImg, -7.5, -14, 15, 17);
              ctx.restore();
            }

            const validFullFrames = chickenSprites.fullFrames.filter(
              (f): f is MeasuredPlotSprite => f !== null
            );
            const sp =
              validFullFrames.length > 0
                ? validFullFrames[Math.floor(animTime * 7) % validFullFrames.length]
                : chickenSprites.full;
            if (sp) {
              ctx.save();
              ctx.translate(-2, 0);
              ctx.drawImage(sp.img, sp.drawX, sp.drawY, sp.drawW, sp.drawH);
              ctx.restore();
            }

            // Little glowing golden sparkle over ready egg
            const spk = 0.55 + Math.sin(time * 6.5 + ch.seed) * 0.45;
            ctx.fillStyle = `rgba(255, 243, 150, ${spk})`;
            ctx.beginPath();
            ctx.arc(12, -16, 3.2, 0, Math.PI * 2);
            ctx.fill();
          } else if (phase === 'hungry') {
            // 2. Hungry State — STRICTLY plays Hungry 5-frame loop (01 -> 05) in place until fed
            const validHungryFrames = chickenSprites.hungryFrames.filter(
              (f): f is MeasuredPlotSprite => f !== null
            );
            const sp =
              validHungryFrames.length > 0
                ? validHungryFrames[Math.floor(animTime * 6.5) % validHungryFrames.length]
                : chickenSprites.hungry;
            if (sp) {
              ctx.save();
              ctx.drawImage(sp.img, sp.drawX, sp.drawY, sp.drawW, sp.drawH);
              ctx.restore();
            }
          } else {
            // 3. Fed / Producing State (initial 'eating' + entire 'producing' timer):
            // Alternates strictly between Walking (01 -> 05) and Eating/Pecking (01 -> 05)
            const isActivelyEating = phase === 'eating' || !sim || sim.fedActivity === 'eating';

            if (isActivelyEating) {
              const validEatFrames = chickenSprites.eatingFrames.filter(
                (f): f is MeasuredPlotSprite => f !== null
              );
              const sp =
                validEatFrames.length > 0
                  ? validEatFrames[Math.floor(animTime * 7.5) % validEatFrames.length]
                  : chickenSprites.eating;
              if (sp) {
                ctx.save();
                if (!facingRight) ctx.scale(-1, 1);
                ctx.drawImage(sp.img, sp.drawX, sp.drawY, sp.drawW, sp.drawH);
                ctx.restore();
              }
              // Scattered yellow feed seeds on the coop floor right near the beak
              ctx.fillStyle = '#FFD43B';
              const beakX = facingRight ? 10 : -10;
              ctx.beginPath();
              ctx.arc(beakX, 1, 2, 0, Math.PI * 2);
              ctx.arc(beakX + (facingRight ? 4 : -4), 2.5, 1.8, 0, Math.PI * 2);
              ctx.arc(beakX - (facingRight ? 3 : -3), 3, 1.6, 0, Math.PI * 2);
              ctx.fill();
            } else {
              const validWalkFrames = chickenSprites.walkFrames.filter(
                (f): f is MeasuredPlotSprite => f !== null
              );
              const sp =
                validWalkFrames.length > 0
                  ? validWalkFrames[Math.floor(animTime * 7.5) % validWalkFrames.length]
                  : chickenSprites.walking;
              if (sp) {
                ctx.save();
                if (!facingRight) ctx.scale(-1, 1);
                ctx.drawImage(sp.img, sp.drawX, sp.drawY, sp.drawW, sp.drawH);
                ctx.restore();
              }
            }
          }

          ctx.restore();
        }

        // Drop label when dragging a Chicken from the Shop
        if (isShopDragging) {
          ctx.save();
          ctx.translate(0, -76 + Math.sin(time * 6) * 3);
          ctx.fillStyle = hasOpenSlot ? '#2F9E44' : '#C92A2A';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.5;
          drawRoundedRect(ctx, -58, -14, 116, 26, 13);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 12px Nunito, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            hasOpenSlot
              ? `Drop Here (${chickens.length}/${MAX_CHICKENS_PER_COOP})`
              : `Full (${MAX_CHICKENS_PER_COOP}/${MAX_CHICKENS_PER_COOP})`,
            0,
            3
          );
          ctx.restore();
        } else if (!moveLift && !isSelectedCoop && readyEggsCount > 0) {
          // Bouncing Egg-Ready indicator bubble above coop!
          const bob = Math.sin(time * 4.8) * 4;
          ctx.save();
          ctx.translate(22, -74 + bob);
          ctx.fillStyle = '#FFFDF2';
          ctx.strokeStyle = '#E08E1B';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, 19, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-5, 17);
          ctx.lineTo(0, 24);
          ctx.lineTo(5, 17);
          ctx.fill();
          if (eggImg) {
            ctx.drawImage(eggImg, -10, -12, 20, 24);
          }
          ctx.fillStyle = '#F08C00';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(14, -12, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 10.5px Nunito, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${readyEggsCount}`, 14, -8.5);
          ctx.restore();
        } else if (!moveLift && !isSelectedCoop && hungryCount > 0 && readyEggsCount === 0) {
          // Gentle subtle feed-needed icon pulse when hungry chickens wait
          const bob = Math.sin(time * 3.4) * 2.5;
          const feedImg = getPreloadedFarmAssets().chickenFeedImg;
          if (feedImg) {
            ctx.save();
            ctx.globalAlpha = 0.92;
            ctx.translate(-20, -68 + bob);
            ctx.fillStyle = '#FFF9E6';
            ctx.strokeStyle = '#A6631B';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(0, 0, 15, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.drawImage(feedImg, -11, -11, 22, 22);
            ctx.restore();
          }
        }
      } else if (decor.type === 'sheep_pen') {
        // Fenced pasture
        ctx.fillStyle = '#8ED656';
        ctx.strokeStyle = '#8C5220';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 4, 44, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Two fluffy bouncing sheep
        [
          { sx: -12, sy: -2 + Math.sin(time * 3.4) * 2.5 },
          { sx: 14, sy: 4 + Math.cos(time * 3.1) * 2.5 },
        ].forEach((s) => {
          ctx.fillStyle = '#FFFDF5';
          ctx.strokeStyle = '#4E3B2B';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(s.sx - 5, s.sy, 8, 0, Math.PI * 2);
          ctx.arc(s.sx + 4, s.sy - 2, 9, 0, Math.PI * 2);
          ctx.arc(s.sx + 2, s.sy + 4, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Head
          ctx.fillStyle = '#E3C3A3';
          ctx.beginPath();
          ctx.ellipse(s.sx + 11, s.sy - 2, 5.5, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      } else if (decor.type === 'cow_pasture') {
        ctx.fillStyle = '#89D152';
        ctx.strokeStyle = '#8C5220';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 4, 46, 23, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Cute spotted dairy cow
        const bob = Math.sin(time * 2.4) * 1.5;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#3B281B';
        ctx.lineWidth = 2.4;
        drawRoundedRect(ctx, -18, -14 + bob, 32, 18, 8);
        ctx.fill();
        ctx.stroke();
        // Black spots
        ctx.fillStyle = '#2B2D42';
        ctx.beginPath();
        ctx.arc(-6, -6 + bob, 5, 0, Math.PI * 2);
        ctx.arc(5, -2 + bob, 4, 0, Math.PI * 2);
        ctx.fill();
        // Cow head & pink snout
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(16, -11 + bob, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFB3BA';
        ctx.beginPath();
        ctx.ellipse(21, -8 + bob, 6, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Coin collect bubble above animal pens when ready!
      if (canCollect && shopDef?.producesCoins) {
        const bob = Math.sin(time * 4.5 + decor.gx) * 3.5;
        ctx.save();
        ctx.translate(0, -48 + bob);
        ctx.fillStyle = '#FFFBEA';
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Coin inside
        ctx.fillStyle = '#FFD43B';
        ctx.strokeStyle = '#8C4D00';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7A3E00';
        ctx.font = '900 9px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`+${shopDef.producesCoins}`, 0, 3);
        ctx.restore();
      }

      ctx.restore();
    };

    const renderFrame = (perfNow: number) => {
      const rawDt = (perfNow - lastTime) / 1000;
      const dt = Math.min(rawDt, 0.05);
      lastTime = perfNow;
      const time = perfNow / 1000;
      const now = Date.now();

      const st = stateRef.current;
      const cam = camRef.current;
      cam.scale += (cam.targetScale - cam.scale) * Math.min(1, dt * 10);

      // Update truck animation
      if (truckAnimRef.current.active) {
        truckAnimRef.current.progress += dt / 3.4;
        if (truckAnimRef.current.progress >= 1) {
          truckAnimRef.current.active = false;
          truckAnimRef.current.progress = 0;
        } else if (Math.random() < dt * 12) {
          // Truck exhaust puff
          const p = truckAnimRef.current.progress;
          const tGy = p < 0.48 ? 5.0 - Math.pow(p / 0.48, 2) * 8.5 : 5.0;
          if (tGy > -1.5) {
            const tp = gridToIso(7.9, tGy);
            particlesRef.current.push({
              x: tp.x - 24,
              y: tp.y + 4,
              vx: -14 + Math.random() * 8,
              vy: -18 - Math.random() * 12,
              size: 5 + Math.random() * 4,
              color: 'rgba(255,255,255,0.75)',
              life: 0,
              maxLife: 0.7,
              gravity: -15,
              kind: 'smoke',
            });
          }
        }
      }

      // Check 5-second Long Press Hold timer to enter Hay Day-style Edit / Move Mode!
      const hold = holdRef.current;
      if (hold.active && hold.target && pointerRef.current.down && !pointerRef.current.moved) {
        const heldMs = now - hold.startTime;
        if (heldMs >= HOLD_DURATION_MS) {
          const target = hold.target;
          const snapped = snapToGrid(target, hold.origGx, hold.origGy);
          const valid = isPlacementValid(st, target, snapped.gx, snapped.gy);
          hold.active = false;
          hold.target = null;
          hold.ripePlotAtStart = null;

          const pWorld = screenToWorld(pointerRef.current.lastX, pointerRef.current.lastY);
          const pGrid = isoToGrid(pWorld.wx, pWorld.wy);
          moveRef.current = {
            active: true,
            target,
            origGx: hold.origGx,
            origGy: hold.origGy,
            gx: snapped.gx,
            gy: snapped.gy,
            isValid: valid,
            enteredAt: now,
            dragOffsetGx: snapped.gx - pGrid.gx,
            dragOffsetGy: snapped.gy - pGrid.gy,
          };

          // Seamlessly hand off the active pointer into continuous dragging!
          pointerRef.current.mode = 'move_drag';
          soundEngine.playPickup();
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate(35);
            } catch {
              // ignore unsupported haptic errors
            }
          }
          setPopover(null);
          setPaintBrushPopover(null);
          setSelectedCoopId(null);
          setSelectedTreeId(null);
          setMoveUi({
            label: getMoveTargetLabel(target),
            isValid: valid,
          });
        }
      }

      // Advance active Saw tree-clearing animations (1.5s sawing + wood chips -> 0.65s falling & fading + leaf burst)
      const cuttingMap = cuttingTreesRef.current;
      for (const treeId of Object.keys(cuttingMap)) {
        const anim = cuttingMap[treeId];
        if (!anim || anim.completed) continue;
        const elapsedMs = now - anim.startedAt;
        const tIso = gridToIso(anim.tree.gx, anim.tree.gy);

        if (anim.phase === 'sawing') {
          anim.chipAccum += dt;
          if (anim.chipAccum >= 0.045) {
            anim.chipAccum = 0;
            const chipColors = ['#F2C97D', '#D99B4E', '#A66326', '#FFF3BF'];
            for (let k = 0; k < 2; k++) {
              const dir = Math.random() > 0.5 ? 1 : -1;
              particlesRef.current.push({
                x: tIso.x + (Math.random() - 0.5) * 10,
                y: tIso.y - 12 + (Math.random() - 0.5) * 6,
                vx: dir * (28 + Math.random() * 54),
                vy: -36 - Math.random() * 52,
                size: 2.4 + Math.random() * 2.4,
                color: chipColors[Math.floor(Math.random() * chipColors.length)],
                life: 0,
                maxLife: 0.45 + Math.random() * 0.3,
                gravity: 220,
                kind: 'spark',
              });
            }
          }

          if (elapsedMs >= 1500) {
            anim.phase = 'falling';
            anim.fallStartedAt = now;
            soundEngine.playTreeFall();
            // Leafy canopy burst as the tree topples
            const leafColors = ['#3FA329', '#74C64D', '#2B7A26', '#B2F2BB', '#FFE066'];
            for (let i = 0; i < 18; i++) {
              const ang = (Math.PI * 2 * i) / 18 + Math.random() * 0.25;
              particlesRef.current.push({
                x: tIso.x + anim.fallDir * 14 + (Math.random() - 0.5) * 26,
                y: tIso.y - 42 + (Math.random() - 0.5) * 22,
                vx: Math.cos(ang) * (40 + Math.random() * 48) + anim.fallDir * 24,
                vy: Math.sin(ang) * 26 - 35,
                size: 3.6 + Math.random() * 2.8,
                color: leafColors[i % leafColors.length],
                life: 0,
                maxLife: 0.72 + Math.random() * 0.35,
                gravity: 110,
                kind: 'leaf',
              });
            }
          }
        } else if (anim.phase === 'falling') {
          const fallElapsed = now - anim.fallStartedAt;
          if (fallElapsed >= 650) {
            anim.completed = true;
            delete cuttingMap[treeId];
            callbacksRef.current.onFinishClearTree(treeId);
          }
        }
      }

      const barnPos = getBuildingPos(st, 'barn');
      const siloPos = getBuildingPos(st, 'silo');
      const bakeryPos = getBuildingPos(st, 'bakery');
      const feedMillPos = getBuildingPos(st, 'feed_mill');

      // Update Barn paint transformation animation (billowing cartoon smoke clouds + swap to Barn_Stage_1!)
      const bAnim = barnPaintAnimRef.current;
      if (bAnim.active) {
        bAnim.progress += dt / 1.15;
        bAnim.smokeAccum += dt;

        if (bAnim.progress < 0.85 && bAnim.smokeAccum >= 0.045) {
          bAnim.smokeAccum = 0;
          const bp = gridToIso(barnPos.gx, barnPos.gy);
          for (let k = 0; k < 3; k++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 14 + Math.random() * 56;
            particlesRef.current.push({
              x: bp.x + Math.cos(ang) * rad,
              y: bp.y - 34 + Math.sin(ang) * rad * 0.65,
              vx: Math.cos(ang) * (24 + Math.random() * 34),
              vy: -22 - Math.random() * 28,
              size: 16 + Math.random() * 14,
              color: k === 0 ? 'rgba(255, 252, 242, 0.94)' : 'rgba(241, 246, 250, 0.88)',
              life: 0,
              maxLife: 0.72 + Math.random() * 0.38,
              gravity: -18,
              kind: 'smoke',
            });
          }
        }

        if (!bAnim.swapped && bAnim.progress >= 0.52) {
          bAnim.swapped = true;
          bAnim.popAt = now;
          const bp = gridToIso(barnPos.gx, barnPos.gy);
          for (let i = 0; i < 16; i++) {
            const ang = (Math.PI * 2 * i) / 16;
            particlesRef.current.push({
              x: bp.x + Math.cos(ang) * 32,
              y: bp.y - 30 + Math.sin(ang) * 20,
              vx: Math.cos(ang) * 65,
              vy: Math.sin(ang) * 40 - 25,
              size: 20 + Math.random() * 10,
              color: 'rgba(255, 254, 248, 0.95)',
              life: 0,
              maxLife: 0.85,
              gravity: -12,
              kind: 'smoke',
            });
          }
          for (let i = 0; i < 16; i++) {
            const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
            const spd = 65 + Math.random() * 80;
            particlesRef.current.push({
              x: bp.x,
              y: bp.y - 42,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd * 0.65 - 65,
              size: 4.5 + Math.random() * 4,
              color: i % 2 === 0 ? '#FFD43B' : '#FF6B6B',
              life: 0,
              maxLife: 0.75,
              gravity: 175,
              kind: 'spark',
            });
          }
          callbacksRef.current.onPaintBarn();
        }

        if (bAnim.progress >= 1) {
          bAnim.active = false;
          bAnim.progress = 0;
        }
      }

      // Update Silo paint transformation animation (billowing cartoon smoke clouds + swap to Silo_Stage1!)
      const sAnim = siloPaintAnimRef.current;
      if (sAnim.active) {
        sAnim.progress += dt / 1.15;
        sAnim.smokeAccum += dt;

        if (sAnim.progress < 0.85 && sAnim.smokeAccum >= 0.045) {
          sAnim.smokeAccum = 0;
          const sp = gridToIso(siloPos.gx, siloPos.gy);
          for (let k = 0; k < 3; k++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 10 + Math.random() * 42;
            particlesRef.current.push({
              x: sp.x + Math.cos(ang) * rad,
              y: sp.y - 36 + Math.sin(ang) * rad * 0.75,
              vx: Math.cos(ang) * (20 + Math.random() * 30),
              vy: -22 - Math.random() * 26,
              size: 14 + Math.random() * 12,
              color: k === 0 ? 'rgba(255, 252, 242, 0.94)' : 'rgba(241, 246, 250, 0.88)',
              life: 0,
              maxLife: 0.72 + Math.random() * 0.36,
              gravity: -18,
              kind: 'smoke',
            });
          }
        }

        if (!sAnim.swapped && sAnim.progress >= 0.52) {
          sAnim.swapped = true;
          sAnim.popAt = now;
          const sp = gridToIso(siloPos.gx, siloPos.gy);
          for (let i = 0; i < 14; i++) {
            const ang = (Math.PI * 2 * i) / 14;
            particlesRef.current.push({
              x: sp.x + Math.cos(ang) * 26,
              y: sp.y - 34 + Math.sin(ang) * 20,
              vx: Math.cos(ang) * 58,
              vy: Math.sin(ang) * 38 - 24,
              size: 18 + Math.random() * 10,
              color: 'rgba(255, 254, 248, 0.95)',
              life: 0,
              maxLife: 0.82,
              gravity: -12,
              kind: 'smoke',
            });
          }
          for (let i = 0; i < 16; i++) {
            const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
            const spd = 60 + Math.random() * 75;
            particlesRef.current.push({
              x: sp.x,
              y: sp.y - 44,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd * 0.65 - 65,
              size: 4.5 + Math.random() * 4,
              color: i % 2 === 0 ? '#FFD43B' : '#69DB7C',
              life: 0,
              maxLife: 0.75,
              gravity: 175,
              kind: 'spark',
            });
          }
          callbacksRef.current.onPaintSilo();
        }

        if (sAnim.progress >= 1) {
          sAnim.active = false;
          sAnim.progress = 0;
        }
      }

      // Bakery chimney smoke when baking
      const activeBake = st.bakeryQueue[0] ?? null;
      if (activeBake) {
        smokeAccum += dt;
        if (smokeAccum > 0.36) {
          smokeAccum = 0;
          const activeBakeryPos =
            moveRef.current.active &&
            moveRef.current.target?.kind === 'building' &&
            moveRef.current.target.key === 'bakery'
              ? { gx: moveRef.current.gx, gy: moveRef.current.gy }
              : bakeryPos;
          const bp = gridToIso(activeBakeryPos.gx, activeBakeryPos.gy);
          particlesRef.current.push({
            x: bp.x - 22,
            y: bp.y - 102,
            vx: 6 + Math.random() * 8,
            vy: -28 - Math.random() * 14,
            size: 6 + Math.random() * 5,
            color: 'rgba(255, 252, 245, 0.78)',
            life: 0,
            maxLife: 1.5,
            gravity: -6,
            kind: 'smoke',
          });
        }
      }

      // Update particles & floating labels
      const particles = particlesRef.current;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'smoke') p.size += dt * 7;
      }

      // Update live chickens inside every placed Chicken Coop (strict per-state animation state machine)
      const activeChickenIds = new Set<string>();
      for (const decor of st.decors) {
        if (decor.type !== 'chicken_coop' || !decor.chickens) continue;
        const coopIso = gridToIso(decor.gx, decor.gy);
        const pickCoopWaypoint = () => {
          const u = (Math.random() - 0.5) * 1.45;
          const v = (Math.random() - 0.5) * 1.45;
          return {
            lx: Math.max(-38, Math.min(38, (u - v) * 28)),
            ly: Math.max(-5, Math.min(22, 7 + (u + v) * 12)),
          };
        };

        decor.chickens.forEach((ch: ChickenState, idx: number) => {
          activeChickenIds.add(ch.id);
          let sim = chickenSimRef.current[ch.id];
          if (!sim) {
            const anchor = COOP_CHICKEN_ANCHORS[idx % COOP_CHICKEN_ANCHORS.length];
            sim = {
              lx: anchor.lx,
              ly: anchor.ly,
              targetLx: anchor.lx,
              targetLy: anchor.ly,
              facingRight: idx % 2 === 0,
              fedActivity: 'eating',
              switchAt: now + 1800,
              grainAccum: 0,
              // Small staggered offset for initial idle loops so chickens don't blink in exact lockstep
              animTime: idx * 0.22,
              lastPhase: ch.phase,
            };
            chickenSimRef.current[ch.id] = sim;
          }

          // Detect phase transitions and reset animation frame timer cleanly to Frame 01
          if (sim.lastPhase !== ch.phase) {
            sim.lastPhase = ch.phase;
            sim.animTime = 0;
            sim.grainAccum = 0;
            if (ch.phase === 'producing') {
              // Immediately begin walking right after the initial eating burst finishes
              const wp = pickCoopWaypoint();
              sim.targetLx = wp.lx;
              sim.targetLy = wp.ly;
              sim.fedActivity = 'walking';
              sim.switchAt = now + 1900 + Math.random() * 900;
            } else if (ch.phase === 'eating') {
              sim.fedActivity = 'eating';
              sim.switchAt = now + CHICKEN_EATING_MS;
            }
          }

          // Advance smooth 60fps animation clock
          sim.animTime += dt;

          if (ch.phase === 'hungry') {
            // Hungry state: stay strictly in place playing Hungry 01..05 (never walk or eat)
            sim.fedActivity = 'eating';
          } else if (ch.phase === 'ready') {
            // Egg Ready state: stay strictly in place on straw nest playing Full 01..05
            sim.fedActivity = 'eating';
          } else if (ch.phase === 'eating') {
            // Initial feeding reaction: peck in place with Eating 01..05 & grain particles
            sim.fedActivity = 'eating';
            sim.grainAccum += dt;
            if (sim.grainAccum >= 0.24) {
              sim.grainAccum = 0;
              particlesRef.current.push({
                x: coopIso.x + sim.lx + (sim.facingRight ? 9 : -9),
                y: coopIso.y + sim.ly - 3,
                vx: (Math.random() - 0.5) * 32,
                vy: -24 - Math.random() * 20,
                size: 2.6,
                color: '#FFD43B',
                life: 0,
                maxLife: 0.35,
                gravity: 160,
                kind: 'spark',
              });
            }
          } else {
            // Fed / Producing state: continuously alternate Walking (01..05) <-> Eating/Pecking (01..05)
            if (sim.fedActivity === 'walking') {
              const speed = 22;
              const dx = sim.targetLx - sim.lx;
              const dy = sim.targetLy - sim.ly;
              const dist = Math.hypot(dx, dy);
              if (dist < 2.2 || now >= sim.switchAt) {
                // Reached waypoint -> pause in place and play Eating/Pecking loop
                sim.fedActivity = 'eating';
                sim.animTime = 0;
                sim.grainAccum = 0;
                sim.switchAt = now + 1900 + Math.random() * 700;
              } else {
                const step = Math.min(dist, speed * dt);
                sim.lx += (dx / dist) * step;
                sim.ly += (dy / dist) * step;
                if (Math.abs(dx) > 0.3) {
                  sim.facingRight = dx > 0;
                }
              }
            } else {
              // Eating/Pecking pause between walks
              sim.grainAccum += dt;
              if (sim.grainAccum >= 0.32) {
                sim.grainAccum = 0;
                particlesRef.current.push({
                  x: coopIso.x + sim.lx + (sim.facingRight ? 9 : -9),
                  y: coopIso.y + sim.ly - 3,
                  vx: (Math.random() - 0.5) * 26,
                  vy: -20 - Math.random() * 16,
                  size: 2.3,
                  color: '#FFD43B',
                  life: 0,
                  maxLife: 0.32,
                  gravity: 155,
                  kind: 'spark',
                });
              }
              if (now >= sim.switchAt) {
                // Done pecking -> pick a fresh spot in the coop and walk again!
                const wp = pickCoopWaypoint();
                sim.targetLx = wp.lx;
                sim.targetLy = wp.ly;
                sim.fedActivity = 'walking';
                sim.animTime = 0;
                sim.switchAt = now + 2000 + Math.random() * 1000;
              }
            }
          }
        });
      }
      // Clean up stale simulation entries if farm reset
      for (const id of Object.keys(chickenSimRef.current)) {
        if (!activeChickenIds.has(id)) {
          delete chickenSimRef.current[id];
          delete liveChickenWorldPosRef.current[id];
        }
      }

      // Advance flying eggs arcing into Red Barn
      const flyingEggs = flyingEggsRef.current;
      for (let i = flyingEggs.length - 1; i >= 0; i--) {
        const fe = flyingEggs[i];
        fe.t += dt / fe.duration;
        if (fe.t >= 1) {
          // Small arrival sparkle on Barn
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI * 2 * k) / 6;
            particlesRef.current.push({
              x: fe.targetX,
              y: fe.targetY,
              vx: Math.cos(ang) * 42,
              vy: Math.sin(ang) * 28 - 22,
              size: 3.5,
              color: '#FFE066',
              life: 0,
              maxLife: 0.42,
              gravity: 120,
              kind: 'spark',
            });
          }
          flyingEggs.splice(i, 1);
        }
      }

      const labels = labelsRef.current;
      for (let i = labels.length - 1; i >= 0; i--) {
        const l = labels[i];
        l.life += dt;
        if (l.life >= l.maxLife) {
          labels.splice(i, 1);
          continue;
        }
        l.y += l.vy * dt;
        l.vy *= 0.96;
      }

      // Update swipe scythe trail
      const trail = trailRef.current;
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].age += dt;
        if (trail[i].age > 0.28) trail.splice(i, 1);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = canvas.width / Math.max(1, canvas.clientWidth);

      ctx.save();
      ctx.scale(dpr, dpr);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;

      // Sunny lush emerald meadow backdrop fill
      const bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
      bgGrad.addColorStop(0, '#6BC947');
      bgGrad.addColorStop(0.5, '#7AD14E');
      bgGrad.addColorStop(1, '#5EB83C');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      // Apply world camera transform
      ctx.save();
      ctx.translate(cw * 0.5, ch * 0.5);
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cam.x, -cam.y);

      // Compute visible world frustum bounds for 60fps culling across the 48x48 estate
      const halfVisW = (cw * 0.5) / cam.scale + 180;
      const halfVisH = (ch * 0.5) / cam.scale + 180;
      const visMinX = cam.x - halfVisW;
      const visMaxX = cam.x + halfVisW;
      const visMinY = cam.y - halfVisH;
      const visMaxY = cam.y + halfVisH;

      const cNW = isoToGrid(visMinX, visMinY);
      const cNE = isoToGrid(visMaxX, visMinY);
      const cSW = isoToGrid(visMinX, visMaxY);
      const cSE = isoToGrid(visMaxX, visMaxY);
      const minGx = Math.max(FARM_MIN_GX, Math.floor(Math.min(cNW.gx, cNE.gx, cSW.gx, cSE.gx)) - 1);
      const maxGx = Math.min(FARM_MAX_GX, Math.ceil(Math.max(cNW.gx, cNE.gx, cSW.gx, cSE.gx)) + 1);
      const minGy = Math.max(FARM_MIN_GY, Math.floor(Math.min(cNW.gy, cNE.gy, cSW.gy, cSE.gy)) - 1);
      const maxGy = Math.min(FARM_MAX_GY, Math.ceil(Math.max(cNW.gy, cNE.gy, cSW.gy, cSE.gy)) + 1);

      // 1. Frustum-culled 48x48 Isometric Grass Meadow & Extended Dirt Road tiles
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gy = minGy; gy <= maxGy; gy++) {
          const tileIso = gridToIso(gx, gy);
          if (
            tileIso.x < visMinX - TILE_W ||
            tileIso.x > visMaxX + TILE_W ||
            tileIso.y < visMinY - TILE_H ||
            tileIso.y > visMaxY + TILE_H
          ) {
            continue;
          }
          drawGrassTile(ctx, gx, gy, Math.abs(gx * 3 + gy * 7));
        }
      }

      // Subtle wooden/stone boundary markers separating starter farmyard & outer expandable plots
      drawExpansionBoundaries(ctx, visMinX, visMaxX, visMinY, visMaxY);

      // Stepping stones between Barn, Bakery, and Soil Plots
      const stones = [
        { gx: 2.4, gy: 2.8 },
        { gx: 2.9, gy: 3.1 },
        { gx: 3.5, gy: 3.1 },
        { gx: 4.1, gy: 2.8 },
        { gx: 5.7, gy: 3.7 },
        { gx: 6.2, gy: 3.7 },
      ];
      stones.forEach((stPos) => {
        const sp = gridToIso(stPos.gx, stPos.gy);
        ctx.fillStyle = '#D9CBAF';
        ctx.strokeStyle = '#8C7A5B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, 13, 6.5, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Frustum-culled meadow wildflowers across the expanded estate
      for (const fl of MEADOW_FLOWERS) {
        const fp = gridToIso(fl.gx, fl.gy);
        if (fp.x < visMinX || fp.x > visMaxX || fp.y < visMinY || fp.y > visMaxY) continue;
        ctx.fillStyle = fl.c;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, 3.5, 0, Math.PI * 2);
        ctx.arc(fp.x + 7, fp.y + 3, 2.8, 0, Math.PI * 2);
        ctx.arc(fp.x - 5, fp.y + 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pond in left-front corner of starter farmyard
      drawPond(ctx, time);

      // Split-rail fence along road
      drawFenceRow(ctx);

      // In Move Mode: draw subtle buildable grid lines + glowing green/red target tile highlight
      const move = moveRef.current;
      let activeLift: { liftY: number; scale: number; isValid: boolean } | null = null;
      if (move.active && move.target) {
        const wildTreeSet = new Set<string>();
        for (const wt of st.wildTrees ?? []) {
          wildTreeSet.add(`${Math.round(wt.gx)},${Math.round(wt.gy)}`);
        }
        drawMoveGridGuides(ctx, move.gx, move.gy, wildTreeSet);
        const highlightTiles = getFootprintTiles(move.target, move.gx, move.gy);
        drawMoveTileHighlights(ctx, highlightTiles, move.isValid, time);

        const enterT = Math.min(1, (now - move.enteredAt) / 240);
        const popBump = Math.sin(enterT * Math.PI) * 0.08;
        const liftEase = 1 - Math.pow(1 - enterT, 3);
        const floatBob = Math.sin(time * 5.2) * 4.5;
        activeLift = {
          liftY: 16 * liftEase + floatBob,
          scale: 1.03 + popBump,
          isValid: move.isValid,
        };
      }

      // 2. Depth-sorted 2.5D render list (Painter's Algorithm by gx + gy)
      type DrawItem = { depth: number; draw: () => void };
      const drawList: DrawItem[] = [];

      // Frustum-culled natural bushes in outer estate
      for (const b of OUTER_BUSHES) {
        const bIso = gridToIso(b.gx, b.gy);
        if (bIso.x < visMinX || bIso.x > visMaxX || bIso.y < visMinY || bIso.y > visMaxY) continue;
        drawList.push({
          depth: b.gx + b.gy - 0.05,
          draw: () => drawBush(ctx, b.gx, b.gy, b.scale, b.berries),
        });
      }

      // Frustum-culled Wild Forest Trees (interactive Saw-clearable trees across outer zones)
      for (const wt of st.wildTrees ?? []) {
        const tIso = gridToIso(wt.gx, wt.gy);
        if (
          tIso.x < visMinX - 80 ||
          tIso.x > visMaxX + 80 ||
          tIso.y < visMinY - 40 ||
          tIso.y > visMaxY + 120
        ) {
          continue;
        }
        const cutAnim = cuttingTreesRef.current[wt.id];
        const isSelectedTree = !move.active && selectedTreeIdRef.current === wt.id;
        const sawState = cutAnim
          ? {
              phase: cutAnim.phase,
              elapsedSec: (now - cutAnim.startedAt) / 1000,
              fallT:
                cutAnim.phase === 'falling'
                  ? Math.min(1, (now - cutAnim.fallStartedAt) / 650)
                  : 0,
              fallDir: cutAnim.fallDir,
              isSelected: false,
            }
          : isSelectedTree
          ? {
              phase: 'idle' as const,
              elapsedSec: 0,
              fallT: 0,
              fallDir: 1 as const,
              isSelected: true,
            }
          : null;

        drawList.push({
          depth: wt.gx + wt.gy + (cutAnim ? 0.25 : 0),
          draw: () =>
            drawTree(
              ctx,
              wt.gx,
              wt.gy,
              wt.kind,
              wt.scale,
              time,
              wt.flipX,
              null,
              sawState
            ),
        });
      }

      // Standalone Red Barn
      const isMovingBarn =
        move.active && move.target?.kind === 'building' && move.target.key === 'barn';
      const renderBarnGx = isMovingBarn ? move.gx : barnPos.gx;
      const renderBarnGy = isMovingBarn ? move.gy : barnPos.gy;
      drawList.push({
        depth: renderBarnGx + renderBarnGy + (isMovingBarn ? 0.95 : 0.4),
        draw: () =>
          drawBarn(
            ctx,
            renderBarnGx,
            renderBarnGy,
            now,
            time,
            !move.active && hoverTargetRef.current === 'barn',
            st.barnPainted,
            isMovingBarn ? activeLift : null
          ),
      });

      // Standalone Grain Silo
      const isMovingSilo =
        move.active && move.target?.kind === 'building' && move.target.key === 'silo';
      const renderSiloGx = isMovingSilo ? move.gx : siloPos.gx;
      const renderSiloGy = isMovingSilo ? move.gy : siloPos.gy;
      drawList.push({
        depth: renderSiloGx + renderSiloGy + (isMovingSilo ? 0.95 : 0.35),
        draw: () =>
          drawSilo(
            ctx,
            renderSiloGx,
            renderSiloGy,
            now,
            time,
            !move.active && hoverTargetRef.current === 'silo',
            st.siloPainted,
            isMovingSilo ? activeLift : null
          ),
      });

      // Bakery
      const isMovingBakery =
        move.active && move.target?.kind === 'building' && move.target.key === 'bakery';
      const renderBakeryGx = isMovingBakery ? move.gx : bakeryPos.gx;
      const renderBakeryGy = isMovingBakery ? move.gy : bakeryPos.gy;
      const bakeProgress = activeBake
        ? Math.min(1, Math.max(0, (now - activeBake.startedAt) / activeBake.durationMs))
        : 0;
      drawList.push({
        depth: renderBakeryGx + renderBakeryGy + (isMovingBakery ? 0.95 : 0.4),
        draw: () =>
          drawBakery(
            ctx,
            renderBakeryGx,
            renderBakeryGy,
            time,
            !move.active && hoverTargetRef.current === 'bakery',
            !!activeBake,
            bakeProgress,
            st.bakeryReady.length,
            isMovingBakery ? activeLift : null
          ),
      });

      // Feed Mill
      const isMovingFeedMill =
        move.active && move.target?.kind === 'building' && move.target.key === 'feed_mill';
      const renderFeedMillGx = isMovingFeedMill ? move.gx : feedMillPos.gx;
      const renderFeedMillGy = isMovingFeedMill ? move.gy : feedMillPos.gy;
      const activeMill = st.feedMillQueue?.[0] ?? null;
      const millProgress = activeMill
        ? Math.min(1, Math.max(0, (now - activeMill.startedAt) / activeMill.durationMs))
        : 0;
      drawList.push({
        depth: renderFeedMillGx + renderFeedMillGy + (isMovingFeedMill ? 0.95 : 0.4),
        draw: () =>
          drawFeedMill(
            ctx,
            renderFeedMillGx,
            renderFeedMillGy,
            time,
            !move.active && hoverTargetRef.current === 'feed_mill',
            !!activeMill,
            millProgress,
            st.feedMillReady ?? 0,
            isMovingFeedMill ? activeLift : null
          ),
      });

      // Order Board & Truck
      drawList.push({
        depth: 7.0 + 4.3,
        draw: () =>
          drawOrderBoardAndTruck(
            ctx,
            time,
            !move.active && hoverTargetRef.current === 'orders',
            visitingFriendRef.current ? 0 : readyOrderRef.current
          ),
      });

      // Roadside Shop Stall (on grassy roadside verge near farm entrance)
      drawList.push({
        depth: 5.85 + 7.25 + 0.35,
        draw: () =>
          drawRoadsideShop(
            ctx,
            time,
            !move.active && hoverTargetRef.current === 'roadside_shop',
            soldRoadsideRef.current,
            visitingFriendRef.current
          ),
      });

      // Newspaper Mailbox on grassy verge right next to Roadside Shop
      drawList.push({
        depth: 6.18 + 8.45 + 0.3,
        draw: () =>
          drawNewspaperMailbox(
            ctx,
            time,
            !move.active && hoverTargetRef.current === 'mailbox',
            hasNewNewspaperRef.current
          ),
      });

      // Farmland Soil Plots
      st.plots.forEach((plot) => {
        const isMovingPlot =
          move.active && move.target?.kind === 'plot' && move.target.plotId === plot.id;
        const pGx = isMovingPlot ? move.gx : plot.gx;
        const pGy = isMovingPlot ? move.gy : plot.gy;
        drawList.push({
          depth: pGx + pGy + (isMovingPlot ? 0.9 : 0),
          draw: () =>
            drawPlot(
              ctx,
              plot,
              pGx,
              pGy,
              now,
              time,
              !move.active && hoverTargetRef.current === plot.id,
              isMovingPlot ? activeLift : null
            ),
        });
      });

      // Placed Decorations & Animals
      st.decors.forEach((decor) => {
        const isMovingDecor =
          move.active && move.target?.kind === 'decor' && move.target.decorId === decor.id;
        const dGx = isMovingDecor ? move.gx : decor.gx;
        const dGy = isMovingDecor ? move.gy : decor.gy;
        drawList.push({
          depth: dGx + dGy + (isMovingDecor ? 0.92 : 0.15),
          draw: () => drawDecor(ctx, decor, dGx, dGy, now, time, isMovingDecor ? activeLift : null),
        });
      });

      drawList.sort((a, b) => a.depth - b.depth);
      for (const item of drawList) {
        item.draw();
      }

      // 3. Fluttering ambient butterflies
      BUTTERFLIES.forEach((b) => {
        const gx = b.baseGx + Math.sin(time * b.speed + b.phase) * 0.85;
        const gy = b.baseGy + Math.cos(time * b.speed * 0.8 + b.phase) * 0.7;
        const bp = gridToIso(gx, gy);
        const flap = Math.abs(Math.sin(time * 13 + b.phase)) * 5;
        ctx.save();
        ctx.translate(bp.x, bp.y - 36 - Math.sin(time * 3 + b.phase) * 6);
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(-3, 0, 4, 2 + flap * 0.5, -0.4, 0, Math.PI * 2);
        ctx.ellipse(3, 0, 4, 2 + flap * 0.5, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 4. Particles (harvest sparks, golden coins, chimney smoke)
      for (const p of particles) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 5. Scythe Swipe Trail
      if (trail.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1];
          const curr = trail[i];
          const alpha = Math.max(0, 1 - curr.age / 0.28);
          ctx.strokeStyle = `rgba(255, 245, 160, ${alpha * 0.88})`;
          ctx.lineWidth = 10 * alpha;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5B. Flying Eggs arcing into Barn inventory
      const eggImgFly = eggImgRef.current;
      if (eggImgFly && flyingEggs.length > 0) {
        for (const fe of flyingEggs) {
          const ease = 1 - Math.pow(1 - Math.min(1, fe.t), 2);
          const fx = fe.startX + (fe.targetX - fe.startX) * ease;
          const fy =
            fe.startY + (fe.targetY - fe.startY) * ease - Math.sin(ease * Math.PI) * 92;
          const s = 1 + Math.sin(ease * Math.PI) * 0.35;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(fe.t * 3.2);
          ctx.scale(s, s);
          ctx.drawImage(eggImgFly, -11, -13, 22, 26);
          ctx.restore();
        }
      }

      // 6. Floating Reward Labels (+2 Wheat, +1 Egg +2 XP, etc.)
      for (const l of labels) {
        const alpha = Math.min(1, (1 - l.life / l.maxLife) * 1.6);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '800 15px Fredoka, Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#3B1E08';
        ctx.strokeText(l.text, l.x, l.y);
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, l.x, l.y);
        ctx.restore();
      }

      // 7. 5-Second Long Press Circular Progress Ring around held building or field plot
      if (holdRef.current.active && holdRef.current.target && !move.active) {
        const heldMs = now - holdRef.current.startTime;
        if (heldMs >= HOLD_RING_DELAY_MS) {
          const progress = Math.min(
            1,
            (heldMs - HOLD_RING_DELAY_MS) / (HOLD_DURATION_MS - HOLD_RING_DELAY_MS)
          );
          const secsLeft = Math.ceil((HOLD_DURATION_MS - heldMs) / 1000);
          const ht = holdRef.current.target;
          const anchor = gridToIso(holdRef.current.origGx, holdRef.current.origGy);
          const ringOffsetY =
            ht.kind === 'plot'
              ? -6
              : ht.kind === 'decor'
              ? -18
              : ht.key === 'silo'
              ? -38
              : -34;
          const ringRadius =
            ht.kind === 'plot'
              ? 42
              : ht.kind === 'decor'
              ? 46
              : ht.key === 'barn'
              ? 68
              : ht.key === 'silo'
              ? 48
              : 60;
          drawHoldProgressRing(
            ctx,
            anchor.x,
            anchor.y + ringOffsetY,
            ringRadius,
            progress,
            secsLeft,
            time
          );
        }
      }

      ctx.restore(); // end camera transform

      // Keep floating Move Mode confirmation bar smoothly locked above the lifted item at 60fps
      if (move.active && move.target && moveBarRef.current) {
        const itemIso = gridToIso(move.gx, move.gy);
        const topOffsetWorld =
          move.target.kind === 'plot'
            ? 56
            : move.target.kind === 'decor'
            ? 72
            : move.target.key === 'barn'
            ? 122
            : move.target.key === 'silo'
            ? 116
            : 118;
        const screenX = (itemIso.x - cam.x) * cam.scale + cw * 0.5;
        const screenY =
          (itemIso.y - topOffsetWorld - (activeLift?.liftY ?? 16) - cam.y) * cam.scale +
          ch * 0.5;
        const clampedX = Math.max(96, Math.min(cw - 96, screenX));
        const clampedY = Math.max(106, Math.min(ch - 82, screenY));
        moveBarRef.current.style.left = `${clampedX}px`;
        moveBarRef.current.style.top = `${clampedY}px`;
      }

      // Keep floating Chicken Coop action bar smoothly locked near the selected Chicken Coop at 60fps
      if (selectedCoopIdRef.current && coopBarRef.current && !move.active) {
        const selCoop = st.decors.find((d) => d.id === selectedCoopIdRef.current);
        if (selCoop) {
          const cIso = gridToIso(selCoop.gx, selCoop.gy);
          const screenX = (cIso.x - cam.x) * cam.scale + cw * 0.5;
          const belowY = (cIso.y + 52 - cam.y) * cam.scale + ch * 0.5;
          const aboveY = (cIso.y - 78 - cam.y) * cam.scale + ch * 0.5;
          const clampedX = Math.max(132, Math.min(cw - 132, screenX));
          // Prefer below coop if room above bottom dock; otherwise float neatly above coop
          const useBelow = belowY < ch - 136;
          const clampedY = useBelow
            ? Math.max(104, Math.min(ch - 136, belowY))
            : Math.max(114, Math.min(ch - 140, aboveY));
          coopBarRef.current.style.left = `${clampedX}px`;
          coopBarRef.current.style.top = `${clampedY}px`;
          coopBarRef.current.style.transform = useBelow
            ? 'translate(-50%, 0%)'
            : 'translate(-50%, -100%)';
        }
      }

      // Keep floating Wild Tree Saw Action Bubble locked right above the selected wild tree at 60fps
      if (selectedTreeIdRef.current && treeBarRef.current && !move.active) {
        const selTree = (st.wildTrees ?? []).find((t) => t.id === selectedTreeIdRef.current);
        if (selTree) {
          const tIso = gridToIso(selTree.gx, selTree.gy);
          const screenX = (tIso.x - cam.x) * cam.scale + cw * 0.5;
          const screenY = (tIso.y - 84 * (selTree.scale || 1) - cam.y) * cam.scale + ch * 0.5;
          const clampedX = Math.max(88, Math.min(cw - 88, screenX));
          const clampedY = Math.max(108, Math.min(ch - 124, screenY));
          treeBarRef.current.style.left = `${clampedX}px`;
          treeBarRef.current.style.top = `${clampedY}px`;
        }
      }

      // Soft drifting cloud shadows across top edge for cozy atmosphere
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = '#FFFFFF';
      const cloudOffset = (time * 18) % (cw + 320);
      ctx.beginPath();
      ctx.ellipse(cloudOffset - 160, 48, 120, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore(); // end DPR transform

      if (!canvasReadyNotifiedRef.current && cw > 0 && ch > 0) {
        canvasReadyNotifiedRef.current = true;
        callbacksRef.current.onCanvasReady?.();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Confirm or Cancel Edit / Move Mode
  const handleConfirmMove = () => {
    const move = moveRef.current;
    if (!move.active || !move.target) return;
    const valid = isPlacementValid(stateRef.current, move.target, move.gx, move.gy);
    if (!valid) {
      soundEngine.playError();
      move.isValid = false;
      setMoveUi((prev) => (prev ? { ...prev, isValid: false } : prev));
      return;
    }

    const { target, gx, gy } = move;
    move.active = false;
    move.target = null;
    setMoveUi(null);

    if (target.kind === 'building') {
      callbacksRef.current.onMoveBuilding(target.key, gx, gy);
    } else if (target.kind === 'plot') {
      plotBounceRef.current[target.plotId] = Date.now();
      callbacksRef.current.onMovePlot(target.plotId, gx, gy);
    } else {
      callbacksRef.current.onMoveDecor(target.decorId, gx, gy);
    }

    soundEngine.playBuild();
    spawnLocalBurst(gx, gy, 'Placed!', '#D8F5A2', '#69DB7C');
  };

  const handleCancelMove = () => {
    const move = moveRef.current;
    if (!move.active) return;
    move.active = false;
    move.target = null;
    setMoveUi(null);
    soundEngine.playClick();
  };

  // Pointer interaction handlers (Tap, 5s Long-Press Move Mode, Swipe-to-Harvest, Swipe-to-Plant, Pan & 2-Finger Pinch Zoom)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    callbacksRef.current.onFirstInteract();
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Start smooth 2-finger pinch zoom whenever a second touch lands
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      pinchRef.current = {
        active: true,
        startDist: dist,
        startScale: camRef.current.targetScale,
        lastMidX: midX,
        lastMidY: midY,
      };
      holdRef.current.active = false;
      holdRef.current.target = null;
      holdRef.current.ripePlotAtStart = null;
      pointerRef.current.down = false;
      pointerRef.current.mode = 'none';
      setPopover(null);
      setPaintBrushPopover(null);
      return;
    }

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const now = Date.now();
    const activeTool = toolRef.current;

    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointerRef.current;
    p.down = true;
    p.pointerId = e.pointerId;
    p.startX = e.clientX;
    p.startY = e.clientY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    p.moved = false;
    p.swipedPlots.clear();
    p.harvestCombo = 0;

    // If currently in Edit / Move Mode, drag the lifted item or pan the camera
    const move = moveRef.current;
    if (move.active && move.target) {
      const liftedIso = gridToIso(move.gx, move.gy);
      const dist = Math.hypot(wx - liftedIso.x, wy - (liftedIso.y - 24));
      if (dist <= 98) {
        const pointerGrid = isoToGrid(wx, wy);
        move.dragOffsetGx = move.gx - pointerGrid.gx;
        move.dragOffsetGy = move.gy - pointerGrid.gy;
        p.mode = 'move_drag';
      } else {
        p.mode = 'pan';
      }
      return;
    }

    const hit = hitTestWorld(wx, wy);

    // While visiting a friend's farm, disable Move Mode & crop tools (read-only exploration + Roadside Shop/Mailbox!)
    if (visitingFriendRef.current) {
      holdRef.current.active = false;
      holdRef.current.target = null;
      holdRef.current.ripePlotAtStart = null;
      p.mode = 'pan';
      return;
    }

    // Immediate swipe-harvest when Harvest Scythe tool is active
    if (activeTool === 'harvest') {
      p.mode = 'harvest_swipe';
      setPopover(null);
      setPaintBrushPopover(null);
      trailRef.current.push({ x: wx, y: wy, age: 0 });
      if (hit.kind === 'plot' && isPlotRipe(hit.plot, now)) {
        const harvestedCrop = hit.plot.crop!;
        p.swipedPlots.add(hit.plot.id);
        const ok = callbacksRef.current.onHarvestPlot(hit.plot.id, p.harvestCombo++);
        if (ok) {
          plotBounceRef.current[hit.plot.id] = now;
          cropStage5Ref.current[hit.plot.id] = { crop: harvestedCrop, until: now + 1350 };
          const def = CROP_DEFS[harvestedCrop];
          spawnLocalBurst(
            hit.plot.gx,
            hit.plot.gy,
            `+${def.yieldQty} ${def.name}  +${def.xp} XP`,
            '#FFF59D',
            harvestedCrop === 'wheat' ? '#FFD43B' : '#8CE99A'
          );
        }
      }
      return;
    }

    // Swipe-plant if seed tool selected
    if (activeTool === 'plant_wheat' || activeTool === 'plant_corn') {
      p.mode = 'plant_swipe';
      setPopover(null);
      setPaintBrushPopover(null);
      if (hit.kind === 'plot' && !hit.plot.crop) {
        const crop: CropType = activeTool === 'plant_wheat' ? 'wheat' : 'corn';
        p.swipedPlots.add(hit.plot.id);
        const ok = callbacksRef.current.onPlantPlot(hit.plot.id, crop);
        if (ok) {
          plotBounceRef.current[hit.plot.id] = now;
          spawnLocalBurst(
            hit.plot.gx,
            hit.plot.gy,
            `Planted ${CROP_DEFS[crop].name}`,
            '#D8F5A2',
            '#74C64D'
          );
        }
      }
      return;
    }

    // Inspect / Explore mode: start 5-second long-press hold timer on Barn, Silo, Bakery, Feed Mill, Field plots, or Decors
    if (
      hit.kind === 'barn' ||
      hit.kind === 'silo' ||
      hit.kind === 'bakery' ||
      hit.kind === 'feed_mill'
    ) {
      const pos = getBuildingPos(stateRef.current, hit.kind);
      holdRef.current = {
        active: true,
        target: { kind: 'building', key: hit.kind },
        startTime: now,
        origGx: pos.gx,
        origGy: pos.gy,
        ripePlotAtStart: null,
      };
    } else if (hit.kind === 'plot') {
      holdRef.current = {
        active: true,
        target: { kind: 'plot', plotId: hit.plot.id },
        startTime: now,
        origGx: hit.plot.gx,
        origGy: hit.plot.gy,
        ripePlotAtStart: isPlotRipe(hit.plot, now) ? hit.plot : null,
      };
    } else if (hit.kind === 'decor') {
      const def = SHOP_ITEMS.find((s) => s.decorType === hit.decor.type);
      holdRef.current = {
        active: true,
        target: { kind: 'decor', decorId: hit.decor.id, name: def?.name ?? 'Decor' },
        startTime: now,
        origGx: hit.decor.gx,
        origGy: hit.decor.gy,
        ripePlotAtStart: null,
      };
    } else {
      holdRef.current.active = false;
      holdRef.current.target = null;
      holdRef.current.ripePlotAtStart = null;
    }

    p.mode = 'pan';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle active 2-finger pinch-to-zoom & pan smoothly
    if (pinchRef.current.active && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const cam = camRef.current;
      const minScale = Math.max(0.2, cam.baseScale * 0.24);
      const maxScale = cam.baseScale * 2.15;
      const ratio = dist / pinchRef.current.startDist;
      const nextScale = Math.max(minScale, Math.min(maxScale, pinchRef.current.startScale * ratio));
      cam.targetScale = nextScale;
      cam.scale = nextScale;
      cam.x -= (midX - pinchRef.current.lastMidX) / cam.scale;
      cam.y -= (midY - pinchRef.current.lastMidY) / cam.scale;
      clampCamera(cam);
      pinchRef.current.lastMidX = midX;
      pinchRef.current.lastMidY = midY;
      return;
    }

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const p = pointerRef.current;

    if (!p.down) {
      if (moveRef.current.active) {
        hoverTargetRef.current = null;
        return;
      }
      const hit = hitTestWorld(wx, wy);
      hoverTargetRef.current =
        hit.kind === 'plot'
          ? hit.plot.id
          : hit.kind === 'barn' ||
            hit.kind === 'silo' ||
            hit.kind === 'bakery' ||
            hit.kind === 'feed_mill' ||
            hit.kind === 'orders' ||
            hit.kind === 'roadside_shop' ||
            hit.kind === 'mailbox'
          ? hit.kind
          : null;
      return;
    }

    const dx = e.clientX - p.lastX;
    const dy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    const moveThreshold = holdRef.current.active ? 10 : 7;
    if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > moveThreshold) {
      p.moved = true;
    }

    const now = Date.now();

    // Dragging the lifted item across the isometric grid in Move Mode
    const activeMove = moveRef.current;
    if (p.mode === 'move_drag' && activeMove.active && activeMove.target) {
      const target = activeMove.target;
      const g = isoToGrid(wx, wy);
      const snapped = snapToGrid(
        target,
        g.gx + activeMove.dragOffsetGx,
        g.gy + activeMove.dragOffsetGy
      );
      if (snapped.gx !== activeMove.gx || snapped.gy !== activeMove.gy) {
        activeMove.gx = snapped.gx;
        activeMove.gy = snapped.gy;
        const valid = isPlacementValid(stateRef.current, target, activeMove.gx, activeMove.gy);
        soundEngine.playGridSnap(valid);
        if (valid !== activeMove.isValid) {
          activeMove.isValid = valid;
          setMoveUi((prev) => (prev ? { ...prev, isValid: valid } : prev));
        }
      }
      return;
    }

    // If finger moved during a long-press hold, cancel the 5s hold (and smoothly transition to harvest swipe if started on a ripe plot!)
    if (p.moved && holdRef.current.active) {
      const ripePlot = holdRef.current.ripePlotAtStart;
      holdRef.current.active = false;
      holdRef.current.target = null;
      holdRef.current.ripePlotAtStart = null;

      if (ripePlot && isPlotRipe(ripePlot, now)) {
        p.mode = 'harvest_swipe';
        setPopover(null);
        setPaintBrushPopover(null);
        trailRef.current.push({ x: wx, y: wy, age: 0 });
        if (!p.swipedPlots.has(ripePlot.id) && ripePlot.crop) {
          const harvestedCrop = ripePlot.crop;
          p.swipedPlots.add(ripePlot.id);
          const ok = callbacksRef.current.onHarvestPlot(ripePlot.id, p.harvestCombo++);
          if (ok) {
            plotBounceRef.current[ripePlot.id] = now;
            cropStage5Ref.current[ripePlot.id] = { crop: harvestedCrop, until: now + 1350 };
            const def = CROP_DEFS[harvestedCrop];
            spawnLocalBurst(
              ripePlot.gx,
              ripePlot.gy,
              `+${def.yieldQty} ${def.name}  +${def.xp} XP`,
              '#FFF59D',
              harvestedCrop === 'wheat' ? '#FFD43B' : '#8CE99A'
            );
          }
        }
      }
    }

    if (p.mode === 'harvest_swipe') {
      trailRef.current.push({ x: wx, y: wy, age: 0 });
      const hit = hitTestWorld(wx, wy);
      if (
        hit.kind === 'plot' &&
        !p.swipedPlots.has(hit.plot.id) &&
        isPlotRipe(hit.plot, now)
      ) {
        const harvestedCrop = hit.plot.crop!;
        p.swipedPlots.add(hit.plot.id);
        const ok = callbacksRef.current.onHarvestPlot(hit.plot.id, p.harvestCombo++);
        if (ok) {
          plotBounceRef.current[hit.plot.id] = now;
          cropStage5Ref.current[hit.plot.id] = { crop: harvestedCrop, until: now + 1350 };
          const def = CROP_DEFS[harvestedCrop];
          spawnLocalBurst(
            hit.plot.gx,
            hit.plot.gy,
            `+${def.yieldQty} ${def.name}  +${def.xp} XP`,
            '#FFF59D',
            harvestedCrop === 'wheat' ? '#FFD43B' : '#8CE99A'
          );
        }
      }
      return;
    }

    if (p.mode === 'plant_swipe') {
      const hit = hitTestWorld(wx, wy);
      if (hit.kind === 'plot' && !p.swipedPlots.has(hit.plot.id) && !hit.plot.crop) {
        const crop: CropType = toolRef.current === 'plant_wheat' ? 'wheat' : 'corn';
        p.swipedPlots.add(hit.plot.id);
        const ok = callbacksRef.current.onPlantPlot(hit.plot.id, crop);
        if (ok) {
          plotBounceRef.current[hit.plot.id] = now;
          spawnLocalBurst(
            hit.plot.gx,
            hit.plot.gy,
            `Planted ${CROP_DEFS[crop].name}`,
            '#D8F5A2',
            '#74C64D'
          );
        }
      }
      return;
    }

    if (p.mode === 'pan' && p.moved) {
      setPopover(null);
      setPaintBrushPopover(null);
      const cam = camRef.current;
      cam.x -= dx / cam.scale;
      cam.y -= dy / cam.scale;
      clampCamera(cam);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (pinchRef.current.active) {
      if (activePointersRef.current.size < 2) {
        pinchRef.current.active = false;
      }
      return;
    }

    const p = pointerRef.current;
    holdRef.current.active = false;
    holdRef.current.target = null;
    holdRef.current.ripePlotAtStart = null;

    if (!p.down) return;
    p.down = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    // In Move Mode: tapping another tile snaps the lifted item there for effortless touch placement
    const activeMoveUp = moveRef.current;
    if (activeMoveUp.active && activeMoveUp.target) {
      if (!p.moved && p.mode === 'pan') {
        const target = activeMoveUp.target;
        const { wx, wy } = screenToWorld(e.clientX, e.clientY);
        const g = isoToGrid(wx, wy);
        const snapped = snapToGrid(target, g.gx, g.gy);
        if (snapped.gx !== activeMoveUp.gx || snapped.gy !== activeMoveUp.gy) {
          activeMoveUp.gx = snapped.gx;
          activeMoveUp.gy = snapped.gy;
          const valid = isPlacementValid(stateRef.current, target, activeMoveUp.gx, activeMoveUp.gy);
          soundEngine.playGridSnap(valid);
          if (valid !== activeMoveUp.isValid) {
            activeMoveUp.isValid = valid;
            setMoveUi((prev) => (prev ? { ...prev, isValid: valid } : prev));
          }
        }
      }
      p.mode = 'none';
      return;
    }

    // Handle crisp tap (no drag movement)
    if (!p.moved && p.mode === 'pan') {
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hit = hitTestWorld(wx, wy);
      const now = Date.now();
      const visiting = visitingFriendRef.current;

      // Visiting a Friend's Farm: allow tapping Roadside Shop & Mailbox, and friendly reactions on buildings/animals!
      if (visiting) {
        if (hit.kind === 'roadside_shop') {
          callbacksRef.current.onOpenRoadsideShop();
        } else if (hit.kind === 'mailbox') {
          callbacksRef.current.onOpenNewspaper();
        } else if (hit.kind === 'decor' && hit.decor.type === 'chicken_coop') {
          soundEngine.playAnimal('chicken');
          spawnLocalBurst(hit.decor.gx, hit.decor.gy, `${visiting.name}'s Chickens!`, '#FFF3BF', '#FFD43B');
        } else if (hit.kind === 'plot' && visiting.needsHelp && callbacksRef.current.onHelpFriend) {
          callbacksRef.current.onHelpFriend();
          spawnLocalBurst(hit.plot.gx, hit.plot.gy, 'Helped Friend!  +15 XP', '#B2F2BB', '#69DB7C');
        } else if (hit.kind === 'barn' || hit.kind === 'silo' || hit.kind === 'bakery' || hit.kind === 'feed_mill') {
          soundEngine.playClick();
          const bPos = getBuildingPos(stateRef.current, hit.kind);
          spawnLocalBurst(bPos.gx, bPos.gy, `${visiting.name}`, '#FFF7DA', '#FFD43B');
        }
        p.mode = 'none';
        return;
      }

      if (hit.kind === 'roadside_shop') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        setSelectedTreeId(null);
        callbacksRef.current.onOpenRoadsideShop();
      } else if (hit.kind === 'mailbox') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        setSelectedTreeId(null);
        callbacksRef.current.onOpenNewspaper();
      } else if (hit.kind === 'barn') {
        setPopover(null);
        setSelectedTreeId(null);
        if (!stateRef.current.barnPainted && !barnPaintAnimRef.current.active) {
          const bPos = getBuildingPos(stateRef.current, 'barn');
          const barnIso = gridToIso(bPos.gx, bPos.gy);
          const screen = worldToScreen(barnIso.x, barnIso.y - 106);
          setPaintBrushPopover({ target: 'barn', screenX: screen.sx, screenY: screen.sy });
        } else if (stateRef.current.barnPainted) {
          setPaintBrushPopover(null);
          callbacksRef.current.onOpenBarn();
        }
      } else if (hit.kind === 'silo') {
        setPopover(null);
        setSelectedTreeId(null);
        if (!stateRef.current.siloPainted && !siloPaintAnimRef.current.active) {
          const sPos = getBuildingPos(stateRef.current, 'silo');
          const siloIso = gridToIso(sPos.gx, sPos.gy);
          const screen = worldToScreen(siloIso.x, siloIso.y - 102);
          setPaintBrushPopover({ target: 'silo', screenX: screen.sx, screenY: screen.sy });
        } else if (stateRef.current.siloPainted) {
          setPaintBrushPopover(null);
          callbacksRef.current.onOpenSilo();
        }
      } else if (hit.kind === 'bakery') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        setSelectedTreeId(null);
        callbacksRef.current.onOpenBakery();
      } else if (hit.kind === 'feed_mill') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        setSelectedTreeId(null);
        callbacksRef.current.onOpenFeedMill();
      } else if (hit.kind === 'orders') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        setSelectedTreeId(null);
        callbacksRef.current.onOpenOrders();
      } else if (hit.kind === 'decor') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedTreeId(null);
        if (hit.decor.type === 'chicken_coop') {
          soundEngine.playAnimal('chicken');
          setSelectedCoopId((prev) => (prev === hit.decor.id ? null : hit.decor.id));
        } else {
          setSelectedCoopId(null);
          callbacksRef.current.onTapDecor(hit.decor.id);
        }
      } else if (hit.kind === 'plot') {
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        if (isPlotRipe(hit.plot, now)) {
          const harvestedCrop = hit.plot.crop!;
          const ok = callbacksRef.current.onHarvestPlot(hit.plot.id, 0);
          if (ok) {
            plotBounceRef.current[hit.plot.id] = now;
            cropStage5Ref.current[hit.plot.id] = { crop: harvestedCrop, until: now + 1350 };
            const def = CROP_DEFS[harvestedCrop];
            spawnLocalBurst(
              hit.plot.gx,
              hit.plot.gy,
              `+${def.yieldQty} ${def.name}  +${def.xp} XP`,
              '#FFF59D',
              harvestedCrop === 'wheat' ? '#FFD43B' : '#8CE99A'
            );
            setPopover(null);
          }
        } else {
          if (hit.plot.crop === null && (cropStage5Ref.current[hit.plot.id]?.until ?? 0) > now) {
            delete cropStage5Ref.current[hit.plot.id];
          }
          const plotIso = gridToIso(hit.plot.gx, hit.plot.gy);
          const screen = worldToScreen(plotIso.x, plotIso.y - 34);
          setPopover({
            plotId: hit.plot.id,
            screenX: screen.sx,
            screenY: screen.sy,
          });
        }
        setSelectedTreeId(null);
      } else if (hit.kind === 'wild_tree') {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        soundEngine.playClick();
        setSelectedTreeId((prev) => (prev === hit.tree.id ? null : hit.tree.id));
      } else {
        setPopover(null);
        setPaintBrushPopover(null);
        setSelectedCoopId(null);
        setSelectedTreeId(null);
      }
    }
    p.mode = 'none';
  };

  // Swipe-drag handler for Chicken_Feed.webp & Chicken_Basket.webp from the Coop Action Bar
  const processCoopSwipeAt = (clientX: number, clientY: number) => {
    const swipe = coopSwipeRef.current;
    if (!swipe.active) return;
    const { wx, wy } = screenToWorld(clientX, clientY);
    const coop = stateRef.current.decors.find((d) => d.id === swipe.coopId);
    if (!coop || !coop.chickens) return;

    // Sprinkle falling grain crumbs when dragging Chicken Feed bag
    if (swipe.tool === 'feed' && Math.random() < 0.45) {
      particlesRef.current.push({
        x: wx + (Math.random() - 0.5) * 14,
        y: wy + 8,
        vx: (Math.random() - 0.5) * 24,
        vy: 28 + Math.random() * 24,
        size: 2.6,
        color: '#FFD43B',
        life: 0,
        maxLife: 0.34,
        gravity: 160,
        kind: 'spark',
      });
    }

    for (const ch of coop.chickens) {
      if (swipe.touchedIds.has(ch.id)) continue;
      const pos = liveChickenWorldPosRef.current[ch.id];
      if (!pos) continue;
      const dist = Math.hypot(wx - pos.wx, wy - (pos.wy - 14));
      if (dist > 40) continue;

      if (swipe.tool === 'feed' && ch.phase === 'hungry') {
        swipe.touchedIds.add(ch.id);
        const ok = callbacksRef.current.onFeedChicken(coop.id, ch.id);
        if (ok) {
          soundEngine.playFeedChicken();
          for (let i = 0; i < 10; i++) {
            const ang = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
            particlesRef.current.push({
              x: pos.wx,
              y: pos.wy - 8,
              vx: Math.cos(ang) * (34 + Math.random() * 26),
              vy: Math.sin(ang) * 20 - 38,
              size: 3.2,
              color: i % 2 === 0 ? '#FFD43B' : '#FFF3BF',
              life: 0,
              maxLife: 0.45,
              gravity: 170,
              kind: 'spark',
            });
          }
          labelsRef.current.push({
            x: pos.wx,
            y: pos.wy - 28,
            vy: -28,
            text: 'Yum!',
            color: '#FFE066',
            life: 0,
            maxLife: 0.85,
          });
        }
      } else if (swipe.tool === 'basket' && ch.phase === 'ready') {
        swipe.touchedIds.add(ch.id);
        const ok = callbacksRef.current.onCollectEgg(coop.id, ch.id, swipe.combo++);
        if (ok) {
          soundEngine.playEggCollect(swipe.combo - 1);
          const barnPos = getBuildingPos(stateRef.current, 'barn');
          const barnIso = gridToIso(barnPos.gx, barnPos.gy);
          flyingEggsRef.current.push({
            startX: pos.wx,
            startY: pos.wy - 16,
            targetX: barnIso.x,
            targetY: barnIso.y - 44,
            t: 0,
            duration: 0.72,
          });
          labelsRef.current.push({
            x: pos.wx,
            y: pos.wy - 30,
            vy: -34,
            text: '+1 Egg  +2 XP',
            color: '#FFF3BF',
            life: 0,
            maxLife: 1.15,
          });
          for (let i = 0; i < 10; i++) {
            const ang = (Math.PI * 2 * i) / 10;
            particlesRef.current.push({
              x: pos.wx,
              y: pos.wy - 12,
              vx: Math.cos(ang) * 48,
              vy: Math.sin(ang) * 28 - 44,
              size: 3.8,
              color: i % 2 === 0 ? '#FFF3BF' : '#FFD43B',
              life: 0,
              maxLife: 0.5,
              gravity: 150,
              kind: 'spark',
            });
          }
        }
      }
    }
  };

  useEffect(() => {
    if (!coopSwipeUi) return;
    const handleMove = (ev: PointerEvent) => {
      setCoopSwipeUi((prev) =>
        prev ? { ...prev, clientX: ev.clientX, clientY: ev.clientY } : null
      );
      processCoopSwipeAt(ev.clientX, ev.clientY);
    };
    const handleUp = () => {
      coopSwipeRef.current.active = false;
      coopSwipeRef.current.touchedIds.clear();
      setCoopSwipeUi(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [coopSwipeUi !== null]);

  const startCoopToolSwipe = (
    tool: 'feed' | 'basket',
    coopId: string,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    callbacksRef.current.onFirstInteract();
    coopSwipeRef.current = {
      active: true,
      tool,
      coopId,
      touchedIds: new Set(),
      combo: 0,
    };
    setCoopSwipeUi({
      tool,
      coopId,
      clientX: e.clientX,
      clientY: e.clientY,
    });
  };

  // Trigger Hay Day Sawing + Tree Fall animation for a selected wild tree
  const triggerCutTree = (treeId: string): boolean => {
    if (cuttingTreesRef.current[treeId]) return false;
    const tree = (stateRef.current.wildTrees ?? []).find((t) => t.id === treeId);
    if (!tree) return false;
    const started = callbacksRef.current.onStartClearTree(treeId);
    if (!started) return false;

    setSelectedTreeId(null);
    cuttingTreesRef.current[treeId] = {
      tree,
      startedAt: Date.now(),
      fallStartedAt: 0,
      phase: 'sawing',
      fallDir: tree.flipX ? -1 : 1,
      chipAccum: 0,
      completed: false,
    };
    soundEngine.playSawing();
    return true;
  };

  // Drag-or-Tap Saw interaction from the floating Wild Tree radial bubble
  useEffect(() => {
    if (!sawDragUi) return;
    const isPointerOverTree = (treeId: string, clientX: number, clientY: number) => {
      const tree = (stateRef.current.wildTrees ?? []).find((t) => t.id === treeId);
      if (!tree) return false;
      const { wx, wy } = screenToWorld(clientX, clientY);
      const tIso = gridToIso(tree.gx, tree.gy);
      const s = tree.scale || 1;
      return Math.abs(wx - tIso.x) <= 58 * s && wy >= tIso.y - 96 * s && wy <= tIso.y + 32 * s;
    };

    const handleMove = (ev: PointerEvent) => {
      const drag = sawDragRef.current;
      if (!drag.active) return;
      const dist = Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY);
      if (dist > 8) drag.moved = true;
      setSawDragUi((prev) =>
        prev
          ? {
              ...prev,
              clientX: ev.clientX,
              clientY: ev.clientY,
              moved: drag.moved,
            }
          : null
      );

      // Immediately start sawing as soon as the player drags the Saw directly onto the tree trunk/canopy!
      if (drag.moved && !drag.triggered && isPointerOverTree(drag.treeId, ev.clientX, ev.clientY)) {
        drag.triggered = true;
        drag.active = false;
        setSawDragUi(null);
        triggerCutTree(drag.treeId);
      }
    };

    const handleUp = (ev: PointerEvent) => {
      const drag = sawDragRef.current;
      const wasActive = drag.active;
      const wasMoved = drag.moved;
      const alreadyTriggered = drag.triggered;
      const targetTreeId = drag.treeId;

      drag.active = false;
      drag.triggered = false;
      setSawDragUi(null);

      if (!wasActive || alreadyTriggered) return;
      // Clean click/tap on the Saw button OR release over the tree triggers the Saw animation!
      if (!wasMoved || isPointerOverTree(targetTreeId, ev.clientX, ev.clientY)) {
        triggerCutTree(targetTreeId);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [sawDragUi !== null]);

  const startSawInteraction = (treeId: string, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    callbacksRef.current.onFirstInteract();
    if ((stateRef.current.inventory.saw ?? 0) <= 0) {
      // Trigger toast feedback via onStartClearTree
      callbacksRef.current.onStartClearTree(treeId);
      return;
    }
    sawDragRef.current = {
      active: true,
      treeId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      triggered: false,
    };
    setSawDragUi({
      treeId,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    });
  };

  const handleZoomStep = (factor: number) => {
    soundEngine.playClick();
    const cam = camRef.current;
    const minScale = Math.max(0.2, cam.baseScale * 0.24);
    const maxScale = cam.baseScale * 2.15;
    cam.targetScale = Math.max(minScale, Math.min(maxScale, cam.targetScale * factor));
  };

  const handleRecenterCamera = () => {
    soundEngine.playClick();
    const cam = camRef.current;
    cam.x = 42;
    cam.y = 192;
    cam.targetScale = cam.baseScale;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    setPopover(null);
    setPaintBrushPopover(null);
    const cam = camRef.current;
    const minScale = Math.max(0.2, cam.baseScale * 0.24);
    const maxScale = cam.baseScale * 2.15;
    const factor = e.deltaY > 0 ? 0.9 : 1.11;
    const prevScale = cam.targetScale;
    const nextScale = Math.max(minScale, Math.min(maxScale, prevScale * factor));

    // Smoothly zoom toward the pointer cursor across the massive 48x48 map
    const canvas = canvasRef.current;
    if (canvas && nextScale !== prevScale) {
      const rect = canvas.getBoundingClientRect();
      const offsetX = e.clientX - rect.left - rect.width * 0.5;
      const offsetY = e.clientY - rect.top - rect.height * 0.5;
      const worldBeforeX = offsetX / cam.scale + cam.x;
      const worldBeforeY = offsetY / cam.scale + cam.y;
      cam.targetScale = nextScale;
      cam.x = worldBeforeX - offsetX / nextScale;
      cam.y = worldBeforeY - offsetY / nextScale;
      clampCamera(cam);
    } else {
      cam.targetScale = nextScale;
    }
  };

  const selectedPlot = popover
    ? gameState.plots.find((pl) => pl.id === popover.plotId) ?? null
    : null;

  const selectedPlotSecsLeft =
    selectedPlot && selectedPlot.crop && selectedPlot.plantedAt
      ? Math.max(
          0,
          Math.ceil((selectedPlot.growthMs - (Date.now() - selectedPlot.plantedAt)) / 1000)
        )
      : 0;

  const [coopTick, setCoopTick] = useState(0);
  useEffect(() => {
    if (!selectedCoopId) return;
    const id = window.setInterval(() => setCoopTick((t) => (t + 1) % 10000), 250);
    return () => window.clearInterval(id);
  }, [selectedCoopId]);

  // Derived stats for the currently tapped Chicken Coop floating action bar
  const selectedCoop = selectedCoopId
    ? gameState.decors.find((d) => d.id === selectedCoopId && d.type === 'chicken_coop') ?? null
    : null;
  const coopNow = coopTick >= 0 ? Date.now() : Date.now();
  const coopChickens = selectedCoop?.chickens ?? [];
  const coopHungryCount = coopChickens.filter((c) => c.phase === 'hungry').length;
  const coopReadyCount = coopChickens.filter((c) => c.phase === 'ready').length;
  const coopActiveProducers = coopChickens.filter(
    (c) => c.phase === 'eating' || c.phase === 'producing'
  );
  // Find the soonest egg timer for the radial progress ring + countdown
  let soonestEggRemainingMs = 0;
  let soonestEggProgress = 0;
  if (coopActiveProducers.length > 0) {
    let bestRem = Infinity;
    let bestProg = 0;
    for (const ch of coopActiveProducers) {
      if (ch.phase === 'eating') {
        const eatRem = Math.max(0, CHICKEN_EATING_MS - (coopNow - ch.stateStartedAt));
        const totalRem = eatRem + ch.productionMs;
        if (totalRem < bestRem) {
          bestRem = totalRem;
          bestProg = 0.04;
        }
      } else {
        const elapsed = Math.max(0, coopNow - ch.stateStartedAt);
        const rem = Math.max(0, ch.productionMs - elapsed);
        if (rem < bestRem) {
          bestRem = rem;
          bestProg = Math.min(1, elapsed / Math.max(1, ch.productionMs));
        }
      }
    }
    soonestEggRemainingMs = bestRem === Infinity ? 0 : bestRem;
    soonestEggProgress = bestProg;
  }

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={handleWheel}
        className={`block w-full h-full touch-none select-none ${
          moveUi
            ? 'cursor-move'
            : toolMode === 'harvest'
            ? 'cursor-crosshair'
            : toolMode === 'plant_wheat' || toolMode === 'plant_corn'
            ? 'cursor-cell'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Hay Day-Style Edit / Move Mode Floating Confirmation Bar (Checkmark + Cancel) */}
      {moveUi && (
        <div
          ref={moveBarRef}
          className="absolute z-30 -translate-x-1/2 -translate-y-full pointer-events-auto flex items-center gap-2 rounded-2xl bg-[#FFF8E2]/96 border-[3px] border-[#784214] px-2.5 py-1.5 shadow-[0_10px_24px_rgba(32,16,4,0.48)]"
          style={{ left: '50%', top: '42%' }}
        >
          <button
            type="button"
            onClick={handleCancelMove}
            aria-label="Cancel move"
            title="Cancel and return to original spot"
            className="game-btn w-10 h-10 rounded-full bg-gradient-to-b from-[#FF6B6B] to-[#D92626] border-[2.5px] border-[#7A1111] text-white flex items-center justify-center shadow-[0_3px_0_#7A1111] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5 stroke-[3.2]" />
          </button>

          <div className="px-1 text-center select-none">
            <div className="font-display text-[13px] font-bold text-[#4E280A] leading-tight whitespace-nowrap">
              Move {moveUi.label}
            </div>
            <div
              className={`text-[10px] font-extrabold leading-tight whitespace-nowrap ${
                moveUi.isValid ? 'text-[#2B8A3E]' : 'text-[#C92A2A]'
              }`}
            >
              {moveUi.isValid ? 'Drag to move' : 'Space blocked'}
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirmMove}
            aria-label="Confirm new position"
            title={moveUi.isValid ? 'Place here' : 'Move to an empty green tile'}
            className={`game-btn w-10 h-10 rounded-full border-[2.5px] text-white flex items-center justify-center cursor-pointer shrink-0 ${
              moveUi.isValid
                ? 'bg-gradient-to-b from-[#69DB7C] to-[#2F9E44] border-[#1B662B] shadow-[0_3px_0_#1B662B]'
                : 'bg-gradient-to-b from-[#ADB5BD] to-[#868E96] border-[#495057] shadow-[0_3px_0_#495057] opacity-85'
            }`}
          >
            <Check className="w-5 h-5 stroke-[3.4]" />
          </button>
        </div>
      )}

      {/* Floating Paintbrush Popover above unpainted Barn or broken Silo (never shown again once Stage 1) */}
      {paintBrushPopover &&
        ((paintBrushPopover.target === 'barn' && !gameState.barnPainted) ||
          (paintBrushPopover.target === 'silo' && !gameState.siloPainted)) && (
          <div
            className="absolute z-20 -translate-x-1/2 -translate-y-full pointer-events-auto"
            style={{
              left: `${Math.max(96, Math.min((containerRef.current?.clientWidth ?? 600) - 96, paintBrushPopover.screenX))}px`,
              top: `${Math.max(108, paintBrushPopover.screenY)}px`,
            }}
          >
            <button
              type="button"
              onClick={() => {
                const target = paintBrushPopover.target;
                setPaintBrushPopover(null);
                if (target === 'barn') {
                  barnPaintAnimRef.current = {
                    active: true,
                    progress: 0,
                    swapped: false,
                    smokeAccum: 0,
                    popAt: 0,
                  };
                } else {
                  siloPaintAnimRef.current = {
                    active: true,
                    progress: 0,
                    swapped: false,
                    smokeAccum: 0,
                    popAt: 0,
                  };
                }
              }}
              className="game-btn flex items-center gap-2.5 rounded-2xl bg-[#FFF8E2] border-[3px] border-[#784214] px-3 py-2 shadow-[0_10px_22px_rgba(32,16,4,0.45)] cursor-pointer"
            >
              <div className="w-12 h-12 rounded-full bg-white border-2 border-[#228BE6] flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
                <img
                  src={PAINT_BRUSH_URL}
                  alt="Paint Brush"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="w-11 h-11 object-contain"
                />
              </div>
              <div className="text-left pr-1">
                <div className="font-display text-[14px] font-bold text-[#4E280A] leading-tight whitespace-nowrap">
                  {paintBrushPopover.target === 'barn' ? 'Paint Barn' : 'Paint Silo'}
                </div>
                <div className="text-[11px] font-extrabold text-[#1971C2] whitespace-nowrap">
                  Tap to paint · +15 XP
                </div>
              </div>
            </button>
          </div>
        )}

      {/* Contextual Floating Seed Picker / Growth Timer Popover right above tapped Soil Plot */}
      {popover && selectedPlot && (
        <div
          className="absolute z-20 -translate-x-1/2 -translate-y-full pointer-events-auto"
          style={{
            left: `${Math.max(115, Math.min((containerRef.current?.clientWidth ?? 600) - 115, popover.screenX))}px`,
            top: `${Math.max(108, popover.screenY)}px`,
          }}
        >
          {!selectedPlot.crop ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[#FFF7E0] border-[3px] border-[#7B4517] px-2.5 py-2 shadow-[0_8px_18px_rgba(45,22,5,0.42)]">
              <button
                type="button"
                onClick={() => {
                  const ok = onPlantPlot(selectedPlot.id, 'wheat');
                  if (ok) {
                    plotBounceRef.current[selectedPlot.id] = Date.now();
                    spawnLocalBurst(selectedPlot.gx, selectedPlot.gy, 'Planted Wheat', '#D8F5A2', '#74C64D');
                    setPopover(null);
                  }
                }}
                className="game-btn flex flex-col items-center justify-center min-w-[74px] min-h-[60px] rounded-xl bg-gradient-to-b from-[#FFF3B0] to-[#F7CA44] border-2 border-[#9A5B09] px-2 py-1 text-[#4A2506] shadow-sm cursor-pointer"
              >
                <WheatIcon className="w-7 h-7" />
                <span className="text-[12px] font-extrabold leading-tight whitespace-nowrap">
                  Wheat
                </span>
                <span className="text-[10px] font-bold text-[#7A4409] tabular-nums">
                  {gameState.inventory.wheat > 0 ? `In Silo: ${gameState.inventory.wheat}` : 'Free Seed'} · 2m
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const ok = onPlantPlot(selectedPlot.id, 'corn');
                  if (ok) {
                    plotBounceRef.current[selectedPlot.id] = Date.now();
                    spawnLocalBurst(selectedPlot.gx, selectedPlot.gy, 'Planted Corn', '#D8F5A2', '#74C64D');
                    setPopover(null);
                  }
                }}
                className="game-btn flex flex-col items-center justify-center min-w-[74px] min-h-[60px] rounded-xl bg-gradient-to-b from-[#DDF9B5] to-[#8CD84E] border-2 border-[#357A19] px-2 py-1 text-[#1B4A0E] shadow-sm cursor-pointer"
              >
                <CornIcon className="w-7 h-7" />
                <span className="text-[12px] font-extrabold leading-tight whitespace-nowrap">
                  Corn
                </span>
                <span className="text-[10px] font-bold text-[#275E15] tabular-nums">
                  {gameState.inventory.corn > 0 ? `In Silo: ${gameState.inventory.corn}` : '4 Coins'} · 5m
                </span>
              </button>
            </div>
          ) : selectedPlotSecsLeft > 0 ? (
            <div className="flex items-center gap-2.5 rounded-2xl bg-[#FFF7E0] border-[3px] border-[#7B4517] px-3 py-2 shadow-[0_8px_18px_rgba(45,22,5,0.42)]">
              {selectedPlot.crop === 'wheat' ? (
                <WheatIcon className="w-7 h-7 shrink-0" />
              ) : (
                <CornIcon className="w-7 h-7 shrink-0" />
              )}
              <div className="flex flex-col">
                <span className="text-[13px] font-extrabold text-[#4E280B] leading-tight whitespace-nowrap">
                  {CROP_DEFS[selectedPlot.crop].name}
                </span>
                <span className="text-[11px] font-bold text-[#8A5624] tabular-nums">
                  Ready in {formatTimerSeconds(selectedPlotSecsLeft)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const ok = onSpeedUpPlot(selectedPlot.id);
                  if (ok) {
                    spawnLocalBurst(selectedPlot.gx, selectedPlot.gy, 'Ripe!', '#FFF176', '#FFD43B');
                    setPopover(null);
                  }
                }}
                className="game-btn flex items-center gap-1 rounded-xl bg-gradient-to-b from-[#7BE84A] to-[#39A823] border-2 border-[#1E6313] px-2.5 py-1.5 text-white text-[12px] font-extrabold whitespace-nowrap cursor-pointer"
              >
                <span>Grow Now</span>
                <DiamondIcon className="w-4 h-4" />
                <span className="tabular-nums">
                  {CROP_DEFS[selectedPlot.crop].speedUpDiamondCost}
                </span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                const harvestedCrop = selectedPlot.crop!;
                const ok = onHarvestPlot(selectedPlot.id, 0);
                if (ok) {
                  const t = Date.now();
                  plotBounceRef.current[selectedPlot.id] = t;
                  cropStage5Ref.current[selectedPlot.id] = { crop: harvestedCrop, until: t + 1350 };
                  const def = CROP_DEFS[harvestedCrop];
                  spawnLocalBurst(
                    selectedPlot.gx,
                    selectedPlot.gy,
                    `+${def.yieldQty} ${def.name}  +${def.xp} XP`,
                    '#FFF59D',
                    '#FFD43B'
                  );
                  setPopover(null);
                }
              }}
              className="game-btn flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#FFE66D] to-[#F5A623] border-[3px] border-[#824506] px-3.5 py-2 text-[#4E2403] font-extrabold text-[13px] shadow-lg whitespace-nowrap cursor-pointer"
            >
              <span>Tap or Swipe to Harvest!</span>
            </button>
          )}
        </div>
      )}

      {/* Hay Day-Style Floating Chicken Coop Action Bar (Feed Bag / Egg Basket / Radial Timer) */}
      {selectedCoop && !moveUi && (
        <div
          ref={coopBarRef}
          className={`absolute z-20 -translate-x-1/2 -translate-y-full pointer-events-auto transition-opacity duration-150 ${
            coopSwipeUi ? 'opacity-45' : 'opacity-100'
          }`}
          style={{ left: '50%', top: '44%' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="rounded-2xl bg-[#FFF8E2]/96 border-[3px] border-[#784214] px-3 py-2 shadow-[0_10px_24px_rgba(32,16,4,0.46)] min-w-[184px]">
            {/* Compact Header Row */}
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-[13px] font-bold text-[#4E280A] leading-none whitespace-nowrap">
                  Chicken Coop
                </span>
                <span className="text-[11px] font-extrabold text-[#8A5622] tabular-nums leading-none">
                  {coopChickens.length}/{MAX_CHICKENS_PER_COOP}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setSelectedCoopId(null);
                }}
                aria-label="Close coop panel"
                className="w-5 h-5 rounded-full bg-[#E9D7AF] hover:bg-[#DFC690] text-[#5C2E0B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5 stroke-[3]" />
              </button>
            </div>

            {coopChickens.length === 0 ? (
              <div className="flex items-center gap-2.5">
                <div className="text-[11px] font-extrabold text-[#7D4D1D] leading-snug">
                  Coop is empty!
                  <div className="text-[10px] font-bold text-[#9C6C36]">
                    Drag Chickens here from Shop
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setSelectedCoopId(null);
                    onOpenShopAnimals();
                  }}
                  className="game-btn shrink-0 px-2.5 py-1.5 rounded-xl bg-gradient-to-b from-[#FFE36E] to-[#F2AC18] border-2 border-[#8A5205] text-[#4E2402] text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                >
                  Buy Chickens
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2.5">
                {/* Draggable Chicken Feed Bag (shown whenever any chicken is hungry) */}
                {coopHungryCount > 0 && (
                  <button
                    type="button"
                    onPointerDown={(e) => startCoopToolSwipe('feed', selectedCoop.id, e)}
                    className="game-btn relative flex flex-col items-center justify-center min-w-[76px] rounded-xl bg-gradient-to-b from-[#FFF3C4] to-[#F6CB5B] border-2 border-[#9A5B09] px-2 py-1.5 cursor-grab active:cursor-grabbing touch-none select-none shadow-sm"
                  >
                    <div className="relative w-10 h-10 flex items-center justify-center">
                      <img
                        src={CHICKEN_FEED_URL}
                        alt="Chicken Feed"
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-10 h-10 object-contain drop-shadow-sm pointer-events-none select-none"
                      />
                      <span
                        className={`absolute -top-1 -right-2 min-w-[20px] h-5 px-1 rounded-full border-2 border-white text-[10px] font-black flex items-center justify-center tabular-nums shadow-sm ${
                          gameState.inventory.chicken_feed > 0
                            ? 'bg-[#2F9E44] text-white'
                            : 'bg-[#E03131] text-white'
                        }`}
                      >
                        {gameState.inventory.chicken_feed}
                      </span>
                    </div>
                    <span className="mt-0.5 text-[10px] font-extrabold text-[#4E280A] leading-tight whitespace-nowrap">
                      Drag Feed
                    </span>
                  </button>
                )}

                {/* Draggable Chicken Basket (shown whenever any chicken has eggs ready) */}
                {coopReadyCount > 0 && (
                  <button
                    type="button"
                    onPointerDown={(e) => startCoopToolSwipe('basket', selectedCoop.id, e)}
                    className="game-btn relative flex flex-col items-center justify-center min-w-[76px] rounded-xl bg-gradient-to-b from-[#E5FBD1] to-[#8CE058] border-2 border-[#2F7A18] px-2 py-1.5 cursor-grab active:cursor-grabbing touch-none select-none shadow-sm"
                  >
                    <div className="relative w-10 h-10 flex items-center justify-center">
                      <img
                        src={CHICKEN_BASKET_URL}
                        alt="Egg Basket"
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-10 h-10 object-contain drop-shadow-sm pointer-events-none select-none"
                      />
                      <span className="absolute -top-1 -right-2 min-w-[20px] h-5 px-1 rounded-full bg-[#F08C00] border-2 border-white text-white text-[10px] font-black flex items-center justify-center tabular-nums shadow-sm">
                        {coopReadyCount}
                      </span>
                    </div>
                    <span className="mt-0.5 text-[10px] font-extrabold text-[#1C4D0E] leading-tight whitespace-nowrap">
                      Drag Basket
                    </span>
                  </button>
                )}

                {/* Radial Progress Ring + Countdown Timer for active producing chickens */}
                {coopActiveProducers.length > 0 && (
                  <div className="flex flex-col items-center justify-center min-w-[72px] rounded-xl bg-[#FFFDF4] border-2 border-[#D4B47B] px-2 py-1.5">
                    <div className="relative w-10 h-10 flex items-center justify-center">
                      <svg viewBox="0 0 40 40" className="w-10 h-10 -rotate-90" aria-hidden="true">
                        <circle
                          cx="20"
                          cy="20"
                          r="16"
                          fill="none"
                          stroke="#E8D3A2"
                          strokeWidth="4"
                        />
                        <circle
                          cx="20"
                          cy="20"
                          r="16"
                          fill="none"
                          stroke="#37B24D"
                          strokeWidth="4"
                          strokeLinecap="round"
                          strokeDasharray={`${2 * Math.PI * 16}`}
                          strokeDashoffset={`${2 * Math.PI * 16 * (1 - soonestEggProgress)}`}
                        />
                      </svg>
                      <EggIcon className="absolute w-5 h-5" />
                    </div>
                    <span className="mt-0.5 text-[10px] font-extrabold text-[#5C2E0B] tabular-nums leading-tight whitespace-nowrap">
                      {formatTimerSeconds(Math.ceil(soonestEggRemainingMs / 1000))}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Helpful swipe prompt */}
            {coopChickens.length > 0 && (coopHungryCount > 0 || coopReadyCount > 0) && (
              <div className="mt-1 text-center text-[10px] font-bold text-[#8A5622]">
                {coopHungryCount > 0 && coopReadyCount > 0
                  ? 'Swipe Feed on hungry hens · Basket on eggs'
                  : coopReadyCount > 0
                  ? 'Drag basket over chickens to collect eggs'
                  : gameState.inventory.chicken_feed > 0
                  ? 'Drag feed bag over hungry chickens'
                  : 'Craft more feed at the Feed Mill!'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Hay Day Wild Tree Saw Action Bubble (Tap or Drag Saw to Clear) */}
      {selectedTreeId && !moveUi && (gameState.wildTrees ?? []).some((t) => t.id === selectedTreeId) && (
        <div
          ref={treeBarRef}
          className={`absolute z-20 -translate-x-1/2 -translate-y-full pointer-events-auto transition-opacity duration-150 ${
            sawDragUi?.moved ? 'opacity-35' : 'opacity-100'
          }`}
          style={{ left: '50%', top: '42%' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="relative flex flex-col items-center">
            <div className="flex items-center gap-2 rounded-2xl bg-[#FFF8E2]/96 border-[3px] border-[#784214] px-2.5 py-2 shadow-[0_10px_24px_rgba(32,16,4,0.48)]">
              <button
                type="button"
                onPointerDown={(e) => startSawInteraction(selectedTreeId, e)}
                aria-label="Use Saw to clear tree"
                title="Tap or drag Saw onto tree to clear (+5 XP)"
                className={`game-btn relative flex flex-col items-center justify-center min-w-[74px] rounded-xl border-2 px-2 py-1.5 touch-none select-none shadow-sm ${
                  (gameState.inventory.saw ?? 0) > 0
                    ? 'bg-gradient-to-b from-[#FFF3C4] to-[#F6CB5B] border-[#9A5B09] cursor-grab active:cursor-grabbing'
                    : 'bg-[#EFE6D2] border-[#BFA882] cursor-pointer'
                }`}
              >
                <div className="relative w-11 h-11 flex items-center justify-center">
                  <img
                    src={SAW_URL}
                    alt="Saw"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className={`w-10 h-10 object-contain drop-shadow-sm pointer-events-none select-none ${
                      (gameState.inventory.saw ?? 0) <= 0 ? 'opacity-55 grayscale-[30%]' : ''
                    }`}
                  />
                  <span
                    className={`absolute -top-1 -right-2 min-w-[24px] h-5 px-1.5 rounded-full border-2 border-white text-[10px] font-black flex items-center justify-center tabular-nums shadow-sm ${
                      (gameState.inventory.saw ?? 0) > 0
                        ? 'bg-[#2F9E44] text-white'
                        : 'bg-[#E03131] text-white'
                    }`}
                  >
                    x{gameState.inventory.saw ?? 0}
                  </span>
                </div>
                <span className="mt-0.5 text-[10px] font-extrabold text-[#4E280A] leading-tight whitespace-nowrap">
                  {(gameState.inventory.saw ?? 0) > 0 ? 'Cut Tree' : 'No Saws'}
                </span>
              </button>

              {(gameState.inventory.saw ?? 0) <= 0 && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setSelectedTreeId(null);
                    onOpenShopLand();
                  }}
                  className="game-btn px-2.5 py-2 rounded-xl bg-gradient-to-b from-[#FFE36E] to-[#F2AC18] border-2 border-[#8A5205] text-[#4E2402] text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                >
                  Buy Saws
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setSelectedTreeId(null);
                }}
                aria-label="Close tree action"
                className="self-start w-5 h-5 rounded-full bg-[#E9D7AF] hover:bg-[#DFC690] text-[#5C2E0B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5 stroke-[3]" />
              </button>
            </div>
            <div className="mt-0.5 rounded-full bg-[#4E2609]/85 px-2 py-0.5 text-[9.5px] font-extrabold text-[#FFF3BF] whitespace-nowrap shadow-sm">
              {(gameState.inventory.saw ?? 0) > 0
                ? 'Drag Saw onto tree or tap · +5 XP'
                : 'Get Saws in Farm Shop or Roadside Shop'}
            </div>
          </div>
        </div>
      )}

      {/* Floating Dragged Saw Ghost Cursor while dragging Saw.webp onto a Wild Tree */}
      {sawDragUi && sawDragUi.moved && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 select-none"
          style={{
            left: `${sawDragUi.clientX}px`,
            top: `${sawDragUi.clientY}px`,
          }}
        >
          <img
            src={SAW_URL}
            alt="Dragging Saw"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-16 h-16 object-contain drop-shadow-[0_10px_14px_rgba(32,16,4,0.5)] -rotate-12 scale-110"
          />
        </div>
      )}

      {/* Compact Estate Zoom & Home Camera Controls (for quick full-estate overview & zoom-in) */}
      <div className="pointer-events-auto absolute left-2.5 top-[68px] z-20 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => handleZoomStep(1.24)}
          aria-label="Zoom in"
          title="Zoom in"
          className="game-btn w-8 h-8 rounded-xl bg-[#FFF8E2]/92 border-2 border-[#784214] text-[#5C2E0B] flex items-center justify-center shadow-[0_3px_8px_rgba(32,16,4,0.28)] cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(0.8)}
          aria-label="Zoom out to inspect estate"
          title="Zoom out"
          className="game-btn w-8 h-8 rounded-xl bg-[#FFF8E2]/92 border-2 border-[#784214] text-[#5C2E0B] flex items-center justify-center shadow-[0_3px_8px_rgba(32,16,4,0.28)] cursor-pointer"
        >
          <Minus className="w-4 h-4 stroke-[3]" />
        </button>
        <button
          type="button"
          onClick={handleRecenterCamera}
          aria-label="Re-center on starter farmstead"
          title="Center on farmstead"
          className="game-btn w-8 h-8 rounded-xl bg-[#FFF8E2]/92 border-2 border-[#784214] text-[#5C2E0B] flex items-center justify-center shadow-[0_3px_8px_rgba(32,16,4,0.28)] cursor-pointer"
        >
          <Home className="w-3.5 h-3.5 stroke-[2.6]" />
        </button>
      </div>

      {/* Floating Dragged Feed Bag or Egg Basket Ghost following finger/cursor during Coop Swipe */}
      {coopSwipeUi && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 select-none"
          style={{
            left: `${coopSwipeUi.clientX}px`,
            top: `${coopSwipeUi.clientY}px`,
          }}
        >
          <img
            src={coopSwipeUi.tool === 'feed' ? CHICKEN_FEED_URL : CHICKEN_BASKET_URL}
            alt={coopSwipeUi.tool === 'feed' ? 'Dragging Chicken Feed' : 'Dragging Egg Basket'}
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-16 h-16 object-contain drop-shadow-[0_10px_14px_rgba(32,16,4,0.48)] -rotate-12 scale-110"
          />
        </div>
      )}
    </div>
  );
};
