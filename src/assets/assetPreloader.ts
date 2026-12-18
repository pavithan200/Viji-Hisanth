import {
  BARN_NOT_CONSTRUCTED_URL,
  BARN_PANEL_BG_URL,
  BARN_STAGE_1_URL,
  CANCEL_BTN_URL,
  CHICKEN_BASKET_URL,
  CHICKEN_COOP_URL,
  CHICKEN_EATING_FRAME_URLS,
  CHICKEN_EATING_URL,
  CHICKEN_FEED_URL,
  CHICKEN_FULL_FRAME_URLS,
  CHICKEN_FULL_URL,
  CHICKEN_HUNGRY_FRAME_URLS,
  CHICKEN_HUNGRY_URL,
  CHICKEN_URL,
  CHICKEN_WALKING_URL,
  CHICKEN_WALK_FRAME_URLS,
  COIN_SPRITE_URL,
  CORN_SPRITE_URL,
  CORN_STAGE_5_URL,
  CORN_STAGE_URLS,
  DIAMOND_SPRITE_URL,
  EGG_URL,
  FIELD_SPRITE_URL,
  LEAFY_TREE_URL,
  NEWSPAPER_MAILBOX_URL,
  PAINT_BRUSH_URL,
  ROADSIDE_SHOP_CRATE_URL,
  ROADSIDE_SHOP_URL,
  SAW_URL,
  SHOP_ICON_URL,
  SILO_BROKEN_URL,
  SILO_STAGE_1_URL,
  WHEAT_SPRITE_URL,
  WHEAT_STAGE_5_URL,
  WHEAT_STAGE_URLS,
} from '../components/FarmIcons';
import { soundEngine } from '../audio/soundEngine';
import { VILLAGER_PROFILES } from '../types/game';

export const TILE_W = 108;
export const TILE_H = 54;

export interface MeasuredPlotSprite {
  img: HTMLImageElement;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
}

export interface ChickenSpriteSet {
  idle: MeasuredPlotSprite | null;
  walking: MeasuredPlotSprite | null;
  walkFrames: (MeasuredPlotSprite | null)[];
  eating: MeasuredPlotSprite | null;
  eatingFrames: (MeasuredPlotSprite | null)[];
  full: MeasuredPlotSprite | null;
  fullFrames: (MeasuredPlotSprite | null)[];
  hungry: MeasuredPlotSprite | null;
  hungryFrames: (MeasuredPlotSprite | null)[];
}

export interface PreloadedFarmAssets {
  ready: boolean;
  wheatImg: HTMLImageElement | null;
  fieldSprite: MeasuredPlotSprite | null;
  wheatStageSprites: (MeasuredPlotSprite | null)[];
  wheatStage5Sprite: MeasuredPlotSprite | null;
  cornStageSprites: (MeasuredPlotSprite | null)[];
  cornStage5Sprite: MeasuredPlotSprite | null;
  barnUnpaintedSprite: MeasuredPlotSprite | null;
  barnStage1Sprite: MeasuredPlotSprite | null;
  siloBrokenSprite: MeasuredPlotSprite | null;
  siloStage1Sprite: MeasuredPlotSprite | null;
  leafyTreeSprite: MeasuredPlotSprite | null;
  chickenCoopSprite: MeasuredPlotSprite | null;
  chickenSprites: ChickenSpriteSet;
  eggImg: HTMLImageElement | null;
  chickenFeedImg: HTMLImageElement | null;
  chickenBasketImg: HTMLImageElement | null;
  sawImg: HTMLImageElement | null;
  roadsideShopSprite: MeasuredPlotSprite | null;
  newspaperMailboxSprite: MeasuredPlotSprite | null;
  roadsideShopCrateImg: HTMLImageElement | null;
  paintBrushSource: HTMLCanvasElement | HTMLImageElement | null;
  uiImages: HTMLImageElement[];
}

const cachedAssets: PreloadedFarmAssets = {
  ready: false,
  wheatImg: null,
  fieldSprite: null,
  wheatStageSprites: [null, null, null, null],
  wheatStage5Sprite: null,
  cornStageSprites: [null, null, null, null],
  cornStage5Sprite: null,
  barnUnpaintedSprite: null,
  barnStage1Sprite: null,
  siloBrokenSprite: null,
  siloStage1Sprite: null,
  leafyTreeSprite: null,
  chickenCoopSprite: null,
  chickenSprites: {
    idle: null,
    walking: null,
    walkFrames: [null, null, null, null, null],
    eating: null,
    eatingFrames: [null, null, null, null, null],
    full: null,
    fullFrames: [null, null, null, null, null],
    hungry: null,
    hungryFrames: [null, null, null, null, null],
  },
  eggImg: null,
  chickenFeedImg: null,
  chickenBasketImg: null,
  sawImg: null,
  roadsideShopSprite: null,
  newspaperMailboxSprite: null,
  roadsideShopCrateImg: null,
  paintBrushSource: null,
  uiImages: [],
};

let preloadPromise: Promise<PreloadedFarmAssets> | null = null;
const progressListeners = new Set<(ratio: number) => void>();
let currentRatio = 0;

function notifyProgress(ratio: number) {
  currentRatio = Math.max(currentRatio, Math.min(1, ratio));
  progressListeners.forEach((cb) => cb(currentRatio));
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

async function loadDecodedImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(null), 6000);
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Ignore decode rejection if already drawable
      }
      finish(img);
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

/**
 * Measures the exact opaque isometric soil diamond bounds of a WebP sprite so
 * Field.webp, Wheat_Stage_1..5, and Corn_Stage_1..5 align pixel-for-pixel on the 2:1 grid
 * even when tall stalks or outer corn leaves overhang the soil edges.
 */
export function measurePlotSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let maxY = 0;
  let soilMinX = w;
  let soilMaxX = 0;
  let soilMaxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          const a = data[o + 3];
          if (a > 28) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;

            // Detect warm brown tilled soil pixels (excludes overhanging green corn leaves & bright yellow cobs)
            const r = data[o];
            const g = data[o + 1];
            const b = data[o + 2];
            if (a > 40 && r > 95 && r < 235 && g < 155 && r - g > 24 && g - b > 14) {
              if (x < soilMinX) soilMinX = x;
              if (x > soilMaxX) soilMaxX = x;
              if (y > soilMaxY) soilMaxY = y;
            }
          }
        }
      }
    }
  } catch {
    // Fallback if canvas pixel read is restricted
  }

  const useSoilBounds = soilMaxX - soilMinX > w * 0.4 && soilMaxY > 0;
  const refMinX = useSoilBounds ? soilMinX : minX;
  const refMaxX = useSoilBounds ? soilMaxX : maxX;
  const refMaxY = useSoilBounds ? soilMaxY : maxY;

  if (refMaxX <= refMinX || refMaxY <= 0) {
    const fallbackSize = TILE_W * 1.12;
    return {
      img,
      drawX: -fallbackSize * 0.5,
      drawY: -fallbackSize * 0.52,
      drawW: fallbackSize,
      drawH: fallbackSize,
    };
  }

  const spanW = refMaxX - refMinX + 1;
  const targetDiamondW = TILE_W * 0.99;
  const scale = targetDiamondW / spanW;
  const centerX = (refMinX + refMaxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: TILE_H * 0.5 - refMaxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures the exact opaque bounds of Barn sprites so Barn_Not_Constructed
 * and Barn_Stage_1 share the exact same isometric footprint and ground anchor.
 */
export function measureBarnSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= 0) {
    return { img, drawX: -88, drawY: -124, drawW: 176, drawH: 176 };
  }

  const spanW = maxX - minX + 1;
  const targetW = 166;
  const scale = targetW / spanW;
  const centerX = (minX + maxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: 42 - maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures the exact opaque bounds of Silo sprites so Silo_Broken and Silo_Stage1
 * share the exact same standalone isometric footprint and ground anchor.
 */
export function measureSiloSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= 0) {
    return { img, drawX: -52, drawY: -102, drawW: 104, drawH: 132 };
  }

  const spanW = maxX - minX + 1;
  const targetW = 96;
  const scale = targetW / spanW;
  const centerX = (minX + maxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: 32 - maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures the exact opaque bounds and trunk root base of Leafy_Tree.webp so every
 * tree stands firmly centered on its isometric tile with roots planted cleanly on the grass.
 */
export function measureTreeSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let trunkMinX = w;
  let trunkMaxX = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      // Find trunk root horizontal center in the bottom 14% of the sprite height
      const rootBandTop = Math.floor(minY + (maxY - minY) * 0.86);
      for (let y = rootBandTop; y <= maxY; y += 2) {
        for (let x = minX; x <= maxX; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 48) {
            if (x < trunkMinX) trunkMinX = x;
            if (x > trunkMaxX) trunkMaxX = x;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= 0) {
    return { img, drawX: -48, drawY: -88, drawW: 96, drawH: 96 };
  }

  const spanW = maxX - minX + 1;
  const targetW = 94;
  const scale = targetW / spanW;
  const anchorX =
    trunkMaxX > trunkMinX ? (trunkMinX + trunkMaxX) * 0.5 : (minX + maxX) * 0.5;

  return {
    img,
    drawX: -anchorX * scale,
    drawY: 10 - maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures opaque bounds of Chicken_Coop.webp so the fenced pen centers cleanly
 * on its isometric tile with room for up to 6 animated chickens roaming inside.
 */
export function measureCoopSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= 0) {
    return { img, drawX: -88, drawY: -86, drawW: 176, drawH: 138 };
  }

  const spanW = maxX - minX + 1;
  const targetW = 178;
  const scale = targetW / spanW;
  const centerX = (minX + maxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: 44 - maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures opaque bounds of Roadside_Shop.webp so the striped market stall rests cleanly
 * along the dirt road apron at the farm entrance.
 */
export function measureRoadsideShopSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= 0) {
    return { img, drawX: -72, drawY: -102, drawW: 144, drawH: 136 };
  }

  const spanW = maxX - minX + 1;
  const targetW = 148;
  const scale = targetW / spanW;
  const centerX = (minX + maxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: 32 - maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures opaque bounds of Newspaper_Mailbox.webp so its wooden post plants squarely
 * beside the Roadside Shop along the dirt road.
 */
export function measureMailboxSprite(img: HTMLImageElement): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= 0) {
    return { img, drawX: -30, drawY: -62, drawW: 60, drawH: 68 };
  }

  const spanW = maxX - minX + 1;
  const targetW = 58;
  const scale = targetW / spanW;
  const centerX = (minX + maxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: 12 - maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures each Chicken state sprite (idle, walking, eating, full, hungry) and anchors
 * its feet/base at (0, 0) so transitions between poses stay firmly planted on the coop floor.
 */
export function measureChickenSprite(
  img: HTMLImageElement,
  targetH = 34
): MeasuredPlotSprite {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= minY) {
    return { img, drawX: -16, drawY: -34, drawW: 32, drawH: 34 };
  }

  const spanH = maxY - minY + 1;
  const scale = targetH / spanH;
  const centerX = (minX + maxX) * 0.5;

  return {
    img,
    drawX: -centerX * scale,
    drawY: -maxY * scale,
    drawW: w * scale,
    drawH: h * scale,
  };
}

/**
 * Measures all 5 chicken walk-cycle PNGs using one shared opaque reference bounding box
 * so frame transitions 01 -> 02 -> 03 -> 04 -> 05 stay pixel-locked with zero jitter or scale pop.
 */
export function measureChickenWalkFrames(
  imgs: (HTMLImageElement | null)[],
  targetH = 36
): (MeasuredPlotSprite | null)[] {
  const refImg = imgs.find((im): im is HTMLImageElement => im !== null);
  if (!refImg) return imgs.map(() => null);

  const w = refImg.naturalWidth;
  const h = refImg.naturalHeight;
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  try {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      for (const img of imgs) {
        if (!img || img.naturalWidth !== w || img.naturalHeight !== h) continue;
        octx.clearRect(0, 0, w, h);
        octx.drawImage(img, 0, 0);
        const data = octx.getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y += 2) {
          for (let x = 0; x < w; x += 2) {
            if (data[(y * w + x) * 4 + 3] > 32) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
      }
    }
  } catch {
    // Fallback
  }

  if (maxX <= minX || maxY <= minY) {
    return imgs.map((img) => (img ? measureChickenSprite(img, targetH) : null));
  }

  const spanH = maxY - minY + 1;
  const scale = targetH / spanH;
  const centerX = (minX + maxX) * 0.5;
  const drawX = -centerX * scale;
  const drawY = -maxY * scale;
  const drawW = w * scale;
  const drawH = h * scale;

  return imgs.map((img) =>
    img
      ? {
          img,
          drawX,
          drawY,
          drawW,
          drawH,
        }
      : null
  );
}

/**
 * Strips pure-white exterior background from paint_brush PNG (if opaque white)
 * so the sweeping brush animation looks cleanly cut out over the Barn and Silo.
 */
export function createCleanBrushCanvas(img: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  try {
    const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!octx) return img;
    octx.drawImage(img, 0, 0, w, h);
    const imgData = octx.getImageData(0, 0, w, h);
    const d = imgData.data;
    if (d[3] > 230 && d[0] > 240 && d[1] > 240 && d[2] > 240) {
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;
      const pushIfWhite = (x: number, y: number) => {
        const idx = y * w + x;
        if (visited[idx]) return;
        const o = idx * 4;
        if (d[o] > 236 && d[o + 1] > 236 && d[o + 2] > 236) {
          visited[idx] = 1;
          queue[tail++] = idx;
        }
      };
      for (let x = 0; x < w; x++) {
        pushIfWhite(x, 0);
        pushIfWhite(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        pushIfWhite(0, y);
        pushIfWhite(w - 1, y);
      }
      while (head < tail) {
        const idx = queue[head++];
        const o = idx * 4;
        d[o + 3] = 0;
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0) pushIfWhite(x - 1, y);
        if (x < w - 1) pushIfWhite(x + 1, y);
        if (y > 0) pushIfWhite(x, y - 1);
        if (y < h - 1) pushIfWhite(x, y + 1);
      }
      octx.putImageData(imgData, 0, 0);
      return off;
    }
  } catch {
    // Fallback to raw image
  }
  return img;
}

export function getPreloadedFarmAssets(): PreloadedFarmAssets {
  return cachedAssets;
}

/**
 * Asynchronously preloads and GPU-decodes all farm sprites, isometric plot bounds,
 * buildings, crops, villager portraits, UI icons, and Web Audio synthesis graphs
 * while yielding between pixel scans so the winter loading screen stays silky 60fps.
 */
export function preloadFarmAssets(onProgress?: (ratio: number) => void): Promise<PreloadedFarmAssets> {
  if (onProgress) {
    progressListeners.add(onProgress);
    onProgress(currentRatio);
  }

  if (cachedAssets.ready) {
    notifyProgress(1);
    return Promise.resolve(cachedAssets);
  }

  if (preloadPromise) {
    return preloadPromise;
  }

  const villagerUrls = Object.values(VILLAGER_PROFILES).map((v) => v.avatar);

  // Build ordered list of async preload tasks so progress smoothly tracks real work
  const tasks: Array<() => Promise<void>> = [
    // 1. Audio engine graph pre-warm
    async () => {
      await soundEngine.preloadAudio();
    },
    // 2. Soil Field base plot sprite
    async () => {
      const img = await loadDecodedImage(FIELD_SPRITE_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.fieldSprite = measurePlotSprite(img);
      }
    },
    // 3. Wheat icon + Wheat Stage 1..5 sprites
    async () => {
      cachedAssets.wheatImg = await loadDecodedImage(WHEAT_SPRITE_URL);
    },
    ...WHEAT_STAGE_URLS.map((url, idx) => async () => {
      const img = await loadDecodedImage(url);
      if (img) {
        await yieldToMain();
        cachedAssets.wheatStageSprites[idx] = measurePlotSprite(img);
      }
    }),
    async () => {
      const img = await loadDecodedImage(WHEAT_STAGE_5_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.wheatStage5Sprite = measurePlotSprite(img);
      }
    },
    // 4. Corn icon + Corn Stage 1..5 sprites
    async () => {
      const img = await loadDecodedImage(CORN_SPRITE_URL);
      if (img) cachedAssets.uiImages.push(img);
    },
    ...CORN_STAGE_URLS.map((url, idx) => async () => {
      const img = await loadDecodedImage(url);
      if (img) {
        await yieldToMain();
        cachedAssets.cornStageSprites[idx] = measurePlotSprite(img);
      }
    }),
    async () => {
      const img = await loadDecodedImage(CORN_STAGE_5_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.cornStage5Sprite = measurePlotSprite(img);
      }
    },
    // 5. Standalone Barn & Silo building sprites + Paint Brush cutout
    async () => {
      const img = await loadDecodedImage(BARN_NOT_CONSTRUCTED_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.barnUnpaintedSprite = measureBarnSprite(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(BARN_STAGE_1_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.barnStage1Sprite = measureBarnSprite(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(SILO_BROKEN_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.siloBrokenSprite = measureSiloSprite(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(SILO_STAGE_1_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.siloStage1Sprite = measureSiloSprite(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(LEAFY_TREE_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.leafyTreeSprite = measureTreeSprite(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(PAINT_BRUSH_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.paintBrushSource = createCleanBrushCanvas(img);
      }
    },
    // 5B. Chicken Coop, all 5 Chicken state sprites, Feed, Basket & Egg
    async () => {
      const img = await loadDecodedImage(CHICKEN_COOP_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.chickenCoopSprite = measureCoopSprite(img);
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.chickenSprites.idle = measureChickenSprite(img, 36);
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_WALKING_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.chickenSprites.walking = measureChickenSprite(img, 35);
      }
    },
    async () => {
      const walkImgs = await Promise.all(
        CHICKEN_WALK_FRAME_URLS.map((url) => loadDecodedImage(url))
      );
      await yieldToMain();
      cachedAssets.chickenSprites.walkFrames = measureChickenWalkFrames(walkImgs, 36);
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_EATING_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.chickenSprites.eating = measureChickenSprite(img, 30);
      }
    },
    async () => {
      const eatImgs = await Promise.all(
        CHICKEN_EATING_FRAME_URLS.map((url) => loadDecodedImage(url))
      );
      await yieldToMain();
      cachedAssets.chickenSprites.eatingFrames = measureChickenWalkFrames(eatImgs, 36);
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_FULL_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.chickenSprites.full = measureChickenSprite(img, 36);
      }
    },
    async () => {
      const fullImgs = await Promise.all(
        CHICKEN_FULL_FRAME_URLS.map((url) => loadDecodedImage(url))
      );
      await yieldToMain();
      cachedAssets.chickenSprites.fullFrames = measureChickenWalkFrames(fullImgs, 36);
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_HUNGRY_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.chickenSprites.hungry = measureChickenSprite(img, 34);
      }
    },
    async () => {
      const hungryImgs = await Promise.all(
        CHICKEN_HUNGRY_FRAME_URLS.map((url) => loadDecodedImage(url))
      );
      await yieldToMain();
      cachedAssets.chickenSprites.hungryFrames = measureChickenWalkFrames(hungryImgs, 34);
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_FEED_URL);
      if (img) {
        cachedAssets.chickenFeedImg = img;
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(CHICKEN_BASKET_URL);
      if (img) {
        cachedAssets.chickenBasketImg = img;
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(EGG_URL);
      if (img) {
        cachedAssets.eggImg = img;
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(SAW_URL);
      if (img) {
        cachedAssets.sawImg = img;
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(ROADSIDE_SHOP_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.roadsideShopSprite = measureRoadsideShopSprite(img);
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(NEWSPAPER_MAILBOX_URL);
      if (img) {
        await yieldToMain();
        cachedAssets.newspaperMailboxSprite = measureMailboxSprite(img);
        cachedAssets.uiImages.push(img);
      }
    },
    async () => {
      const img = await loadDecodedImage(ROADSIDE_SHOP_CRATE_URL);
      if (img) {
        cachedAssets.roadsideShopCrateImg = img;
        cachedAssets.uiImages.push(img);
      }
    },
    // 6. Currency icons, Shop icon & Villager portraits for zero-lag HUD & modals
    async () => {
      const img = await loadDecodedImage(COIN_SPRITE_URL);
      if (img) cachedAssets.uiImages.push(img);
    },
    async () => {
      const img = await loadDecodedImage(DIAMOND_SPRITE_URL);
      if (img) cachedAssets.uiImages.push(img);
    },
    async () => {
      const img = await loadDecodedImage(SHOP_ICON_URL);
      if (img) cachedAssets.uiImages.push(img);
    },
    async () => {
      const img = await loadDecodedImage(BARN_PANEL_BG_URL);
      if (img) cachedAssets.uiImages.push(img);
    },
    async () => {
      const img = await loadDecodedImage(CANCEL_BTN_URL);
      if (img) cachedAssets.uiImages.push(img);
    },
    ...villagerUrls.map((url) => async () => {
      const img = await loadDecodedImage(url);
      if (img) cachedAssets.uiImages.push(img);
    }),
  ];

  const total = tasks.length;
  let completed = 0;

  preloadPromise = (async () => {
    // Run fetches concurrently in small batches so network I/O overlaps while pixel scans stay smooth
    const CONCURRENCY = 4;
    let cursor = 0;

    const worker = async () => {
      while (cursor < tasks.length) {
        const myIndex = cursor++;
        try {
          await tasks[myIndex]();
        } catch {
          // Never block game launch if an optional asset fails
        }
        completed++;
        notifyProgress(completed / total);
      }
    };

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    cachedAssets.ready = true;
    notifyProgress(1);
    return cachedAssets;
  })();

  return preloadPromise;
}
