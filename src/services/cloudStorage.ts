import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Database,
  get as rtdbGet,
  getDatabase,
  onValue,
  ref as rtdbRef,
  set as rtdbSet,
  update as rtdbUpdate,
} from 'firebase/database';
import {
  DEFAULT_BUILDING_POSITIONS,
  GameState,
  ROADSIDE_INITIAL_UNLOCKED,
  ROADSIDE_MAX_SLOTS,
  RoadsideCrate,
  createInitialGameState,
  createInitialRoadsideCrates,
  createInitialWildTrees,
} from '../types/game';

export interface SavedFarmAccount {
  farmId: string;
  farmName: string;
  avatarColor: string;
  avatarInitials: string;
  friendIds: string[];
  createdAt: number;
  updatedAt: number;
  state: GameState;
}

export interface FetchFarmResult {
  account: SavedFarmAccount | null;
  error?: 'not_found' | 'timeout' | 'network';
  source?: 'cloud' | 'local';
}

export interface PurchaseCrateResult {
  ok: boolean;
  reason?: 'not_found' | 'already_sold' | 'invalid_crate' | 'timeout' | 'network';
  purchasedCrate?: RoadsideCrate;
  updatedSeller?: SavedFarmAccount;
}

export type CloudSyncStatus = 'connected' | 'offline';

export interface CloudStorageProvider {
  readonly mode: 'firebase_rtdb' | 'local_shared';
  readonly databaseUrl: string | null;
  getConnectionStatus(): CloudSyncStatus;
  subscribeConnectionStatus(onChange: (status: CloudSyncStatus) => void): () => void;
  getFarm(farmId: string): Promise<SavedFarmAccount | null>;
  fetchFarmWithStatus(farmId: string): Promise<FetchFarmResult>;
  saveFarm(account: SavedFarmAccount): Promise<boolean>;
  listAllFarms(): Promise<SavedFarmAccount[]>;
  purchaseCrate(
    sellerFarmId: string,
    slotIndex: number,
    buyer: {
      buyerFarmId: string;
      buyerName: string;
      updatedBuyerAccount?: SavedFarmAccount;
    }
  ): Promise<PurchaseCrateResult>;
  subscribeFarm(
    farmId: string,
    onChange: (account: SavedFarmAccount) => void
  ): () => void;
  subscribeMarketplace(onChange: () => void): () => void;
}

const DEFAULT_FIREBASE_CONFIG = {
  projectId: 'farm-day-6d886',
  databaseURL: 'https://farm-day-6d886-default-rtdb.firebaseio.com',
};

const NETWORK_TIMEOUT_MS = 6000;
const SESSION_FARM_ID_KEY = 'farm_day_session_farm_id_v1';
const LOCAL_ACCOUNT_PREFIX = 'farm_day_acct_v1_';
const LOCAL_INDEX_KEY = 'farm_day_acct_index_v1';
const BROADCAST_CHANNEL_NAME = 'farm_day_realtime_sync_v1';

const AVATAR_PALETTE = [
  '#2B8A3E',
  '#D97706',
  '#1971C2',
  '#C92A2A',
  '#9C36B5',
  '#0B7285',
  '#E8590C',
  '#5C940D',
];

class NetworkTimeoutError extends Error {
  constructor(ms: number) {
    super(`Firebase RTDB request timed out after ${ms}ms`);
    this.name = 'NetworkTimeoutError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms = NETWORK_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new NetworkTimeoutError(ms));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Normalizes RTDB array-like values (Firebase RTDB strips empty arrays and can return
 * numeric-keyed objects for sparse arrays).
 */
function toArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val.filter((item) => item !== null && item !== undefined) as T[];
  if (val && typeof val === 'object') {
    const entries = Object.entries(val as Record<string, unknown>);
    entries.sort((a, b) => Number(a[0]) - Number(b[0]));
    return entries
      .map(([, v]) => v)
      .filter((item) => item !== null && item !== undefined) as T[];
  }
  return [];
}

function normalizeCratesFromRtdb(raw: unknown): RoadsideCrate[] {
  const base = createInitialRoadsideCrates();
  if (!raw) return base;
  if (Array.isArray(raw)) {
    for (let i = 0; i < ROADSIDE_MAX_SLOTS; i++) {
      const entry = raw[i] as Partial<RoadsideCrate> | undefined;
      if (entry && typeof entry === 'object' && entry.status) {
        base[i] = { ...entry, index: i, status: entry.status };
      }
    }
    return base;
  }
  if (typeof raw === 'object') {
    const map = raw as Record<string, Partial<RoadsideCrate>>;
    for (let i = 0; i < ROADSIDE_MAX_SLOTS; i++) {
      const entry = map[String(i)];
      if (entry && typeof entry === 'object' && entry.status) {
        base[i] = { ...entry, index: i, status: entry.status };
      }
    }
    return base;
  }
  return base;
}

export function normalizeFarmId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('FD-')) return cleaned;
  if (cleaned.startsWith('FD') && cleaned.length >= 4) {
    return `FD-${cleaned.slice(2)}`;
  }
  return `FD-${cleaned}`;
}

export function isValidFarmId(farmId: string): boolean {
  return /^FD-[A-Z0-9]{3,10}$/.test(farmId);
}

export function computeAvatarMeta(farmName: string, farmId: string): {
  avatarColor: string;
  avatarInitials: string;
} {
  let hash = 0;
  for (let i = 0; i < farmId.length; i++) {
    hash = (hash * 31 + farmId.charCodeAt(i)) >>> 0;
  }
  const avatarColor = AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  const words = farmName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let avatarInitials = 'FD';
  if (words.length >= 2) {
    avatarInitials = `${words[0][0] ?? 'F'}${words[1].replace('#', '')[0] ?? 'D'}`.toUpperCase();
  } else if (words.length === 1) {
    avatarInitials = words[0].slice(0, 2).toUpperCase();
  }
  return { avatarColor, avatarInitials };
}

export function sanitizeGameState(parsed: Partial<GameState> | undefined | null): GameState {
  const initial = createInitialGameState();
  if (!parsed || typeof parsed.coins !== 'number' || !parsed.inventory) {
    return initial;
  }

  const rawPlots = toArray<GameState['plots'][number]>(parsed.plots);
  if (rawPlots.length < 6) {
    return initial;
  }
  const sanitizedPlots = rawPlots.map((p) => ({
    ...p,
    crop: p.crop ?? null,
    plantedAt: typeof p.plantedAt === 'number' ? p.plantedAt : null,
    growthMs: typeof p.growthMs === 'number' ? p.growthMs : 0,
  }));

  const hasDiamondsField = typeof parsed.diamonds === 'number';
  const savedPositions = parsed.buildingPositions;
  const rawDecors = toArray<GameState['decors'][number]>(parsed.decors);
  const mergedDecors =
    parsed.decors !== undefined
      ? rawDecors.map((d) =>
          d.type === 'chicken_coop'
            ? { ...d, chickens: toArray<NonNullable<typeof d.chickens>[number]>(d.chickens) }
            : d
        )
      : initial.decors;

  const rawWildTrees =
    parsed.wildTrees !== undefined
      ? toArray<GameState['wildTrees'][number]>(parsed.wildTrees)
      : createInitialWildTrees().filter((wt) => {
          const tx = Math.round(wt.gx);
          const ty = Math.round(wt.gy);
          if (sanitizedPlots.some((p) => Math.round(p.gx) === tx && Math.round(p.gy) === ty)) return false;
          if (mergedDecors.some((d) => Math.round(d.gx) === tx && Math.round(d.gy) === ty)) return false;
          return true;
        });

  const rawOrders = toArray<GameState['orders'][number]>(parsed.orders).map((ord) => ({
    ...ord,
    items: toArray<typeof ord.items[number]>(ord.items),
  }));

  return {
    ...initial,
    ...parsed,
    coins: hasDiamondsField ? parsed.coins : 500,
    diamonds: hasDiamondsField ? parsed.diamonds! : 30,
    barnCapacity: Math.max(parsed.barnCapacity ?? initial.barnCapacity, initial.barnCapacity),
    barnPainted: parsed.barnPainted ?? false,
    siloPainted: parsed.siloPainted ?? false,
    plots: sanitizedPlots,
    orders: rawOrders.length > 0 ? rawOrders : initial.orders,
    bakeryQueue: toArray<GameState['bakeryQueue'][number]>(parsed.bakeryQueue),
    bakeryReady: toArray<GameState['bakeryReady'][number]>(parsed.bakeryReady),
    inventory: {
      ...initial.inventory,
      ...parsed.inventory,
      chicken_feed:
        typeof parsed.inventory.chicken_feed === 'number'
          ? parsed.inventory.chicken_feed
          : initial.inventory.chicken_feed,
      egg: typeof parsed.inventory.egg === 'number' ? parsed.inventory.egg : 0,
      saw: typeof parsed.inventory.saw === 'number' ? parsed.inventory.saw : initial.inventory.saw,
    },
    decors: mergedDecors,
    wildTrees: rawWildTrees,
    feedMillQueue: toArray<GameState['feedMillQueue'][number]>(parsed.feedMillQueue),
    feedMillReady: typeof parsed.feedMillReady === 'number' ? parsed.feedMillReady : 0,
    fastAnimalTimers:
      typeof parsed.fastAnimalTimers === 'boolean' ? parsed.fastAnimalTimers : true,
    roadsideUnlockedSlots:
      typeof parsed.roadsideUnlockedSlots === 'number'
        ? Math.max(ROADSIDE_INITIAL_UNLOCKED, Math.min(ROADSIDE_MAX_SLOTS, parsed.roadsideUnlockedSlots))
        : ROADSIDE_INITIAL_UNLOCKED,
    roadsideCrates: normalizeCratesFromRtdb(parsed.roadsideCrates),
    roadsideFreeAdReadyAt:
      typeof parsed.roadsideFreeAdReadyAt === 'number' ? parsed.roadsideFreeAdReadyAt : 0,
    buildingPositions: {
      barn:
        savedPositions?.barn &&
        typeof savedPositions.barn.gx === 'number' &&
        typeof savedPositions.barn.gy === 'number'
          ? savedPositions.barn
          : { ...DEFAULT_BUILDING_POSITIONS.barn },
      silo:
        savedPositions?.silo &&
        typeof savedPositions.silo.gx === 'number' &&
        typeof savedPositions.silo.gy === 'number'
          ? savedPositions.silo
          : { ...DEFAULT_BUILDING_POSITIONS.silo },
      bakery:
        savedPositions?.bakery &&
        typeof savedPositions.bakery.gx === 'number' &&
        typeof savedPositions.bakery.gy === 'number'
          ? savedPositions.bakery
          : { ...DEFAULT_BUILDING_POSITIONS.bakery },
      feed_mill:
        savedPositions?.feed_mill &&
        typeof savedPositions.feed_mill.gx === 'number' &&
        typeof savedPositions.feed_mill.gy === 'number'
          ? savedPositions.feed_mill
          : { ...DEFAULT_BUILDING_POSITIONS.feed_mill },
    },
  };
}

function sanitizeAccount(
  raw: Partial<SavedFarmAccount> | null | undefined,
  fallbackId?: string
): SavedFarmAccount | null {
  const idSource = typeof raw?.farmId === 'string' ? raw.farmId : fallbackId;
  if (!raw || !idSource) return null;
  const farmId = normalizeFarmId(idSource);
  if (!farmId) return null;
  const numPart = farmId.replace(/^FD-/, '');
  const farmName =
    typeof raw.farmName === 'string' && raw.farmName.trim().length > 0
      ? raw.farmName.trim()
      : `Farmer #${numPart}`;
  const { avatarColor, avatarInitials } = computeAvatarMeta(farmName, farmId);
  const friendIds = Array.from(
    new Set(
      toArray<string>(raw.friendIds)
        .map((id) => normalizeFarmId(String(id)))
        .filter(Boolean)
    )
  );
  return {
    farmId,
    farmName,
    avatarColor: typeof raw.avatarColor === 'string' ? raw.avatarColor : avatarColor,
    avatarInitials: typeof raw.avatarInitials === 'string' ? raw.avatarInitials : avatarInitials,
    friendIds,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    state: sanitizeGameState(raw.state),
  };
}

function stripUndefined<T>(data: T): T {
  return JSON.parse(JSON.stringify(data)) as T;
}

export function getSessionFarmId(): string | null {
  try {
    const existing = sessionStorage.getItem(SESSION_FARM_ID_KEY);
    return existing ? normalizeFarmId(existing) : null;
  } catch {
    return null;
  }
}

export function setSessionFarmId(farmId: string): void {
  try {
    sessionStorage.setItem(SESSION_FARM_ID_KEY, normalizeFarmId(farmId));
  } catch {
    // Ignore storage unavailability
  }
}

export function generateUniqueFarmId(existingIds: Set<string>): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    const code = 1000 + Math.floor(Math.random() * 9000);
    const candidate = `FD-${code}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `FD-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

export function createFreshFarmAccount(existingIds: Set<string> = new Set()): SavedFarmAccount {
  const farmId = generateUniqueFarmId(existingIds);
  const suffix = farmId.replace(/^FD-/, '');
  const farmName = `Farmer #${suffix}`;
  const { avatarColor, avatarInitials } = computeAvatarMeta(farmName, farmId);
  const now = Date.now();
  return {
    farmId,
    farmName,
    avatarColor,
    avatarInitials,
    friendIds: [],
    createdAt: now,
    updatedAt: now,
    state: createInitialGameState(),
  };
}

/* ============================================================================
 * Safely parse VITE_FIREBASE_CONFIG (handles JSON strings, wrapped quotes,
 * double-encoded JSON, or direct object config) with live RTDB fallback!
 * ============================================================================ */
interface ParsedFirebaseConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  databaseURL: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

function parseFirebaseConfigSafely(): ParsedFirebaseConfig {
  const raw: unknown = import.meta.env.VITE_FIREBASE_CONFIG;
  let candidate: Record<string, unknown> | null = null;

  if (raw && typeof raw === 'object') {
    candidate = raw as Record<string, unknown>;
  } else if (typeof raw === 'string') {
    let trimmed = raw.trim();
    if (trimmed.length > 0) {
      // Unwrap accidental outer single/double quotes set in Vercel env UI
      if (
        (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
        (trimmed.startsWith('"') && trimmed.endsWith('"') && !trimmed.startsWith('{"'))
      ) {
        trimmed = trimmed.slice(1, -1).trim();
      }
      try {
        let parsed: unknown = JSON.parse(trimmed);
        // Handle double-stringified JSON (e.g. "\"{\\\"databaseURL\\\":...}\"")
        if (typeof parsed === 'string') {
          parsed = JSON.parse(parsed);
        }
        if (parsed && typeof parsed === 'object') {
          candidate = parsed as Record<string, unknown>;
        }
      } catch {
        // Invalid JSON string -> fall back cleanly to default RTDB config
        candidate = null;
      }
    }
  }

  const projectId =
    typeof candidate?.projectId === 'string' && candidate.projectId.trim().length > 0
      ? candidate.projectId.trim()
      : DEFAULT_FIREBASE_CONFIG.projectId;

  let databaseURL =
    typeof candidate?.databaseURL === 'string' && candidate.databaseURL.trim().length > 0
      ? candidate.databaseURL.trim()
      : '';

  if (!databaseURL) {
    databaseURL =
      projectId === DEFAULT_FIREBASE_CONFIG.projectId
        ? DEFAULT_FIREBASE_CONFIG.databaseURL
        : `https://${projectId}-default-rtdb.firebaseio.com`;
  }

  return {
    ...(candidate ?? {}),
    projectId,
    databaseURL,
  } as ParsedFirebaseConfig;
}

/* ============================================================================
 * 1. Local Shared Storage Mirror (localStorage + storage + BroadcastChannel)
 *    Provides instant multi-tab sync AND resilient offline fallback.
 * ============================================================================ */
interface SyncBroadcastMessage {
  type: 'farm:updated' | 'crate:sold';
  farmId: string;
  updatedAt: number;
}

class LocalSharedStorageProvider implements CloudStorageProvider {
  readonly mode = 'local_shared' as const;
  readonly databaseUrl = null;
  private channel: BroadcastChannel | null = null;
  private farmListeners = new Map<string, Set<(acct: SavedFarmAccount) => void>>();
  private marketListeners = new Set<() => void>();

  constructor() {
    if (typeof window === 'undefined') return;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        this.channel.onmessage = (event: MessageEvent<SyncBroadcastMessage>) => {
          const msg = event.data;
          if (!msg || !msg.farmId) return;
          this.notifyFarmListeners(msg.farmId);
          this.notifyMarketListeners();
        };
      } catch {
        this.channel = null;
      }
    }

    window.addEventListener('storage', (event: StorageEvent) => {
      if (!event.key) return;
      if (event.key.startsWith(LOCAL_ACCOUNT_PREFIX)) {
        const farmId = event.key.slice(LOCAL_ACCOUNT_PREFIX.length);
        this.notifyFarmListeners(farmId);
        this.notifyMarketListeners();
      } else if (event.key === LOCAL_INDEX_KEY) {
        this.notifyMarketListeners();
      }
    });
  }

  getConnectionStatus(): CloudSyncStatus {
    return 'offline';
  }

  subscribeConnectionStatus(_onChange: (status: CloudSyncStatus) => void): () => void {
    return () => {};
  }

  private readIndex(): string[] {
    try {
      const raw = localStorage.getItem(LOCAL_INDEX_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map((v) => normalizeFarmId(String(v))).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  private writeIndex(ids: string[]): void {
    try {
      localStorage.setItem(LOCAL_INDEX_KEY, JSON.stringify(Array.from(new Set(ids))));
    } catch {
      // Ignore quota errors
    }
  }

  readAccountSync(farmId: string): SavedFarmAccount | null {
    const norm = normalizeFarmId(farmId);
    if (!norm) return null;
    try {
      const raw = localStorage.getItem(`${LOCAL_ACCOUNT_PREFIX}${norm}`);
      if (!raw) return null;
      return sanitizeAccount(JSON.parse(raw) as Partial<SavedFarmAccount>, norm);
    } catch {
      return null;
    }
  }

  writeAccountSync(account: SavedFarmAccount): void {
    const clean = stripUndefined(account);
    try {
      localStorage.setItem(`${LOCAL_ACCOUNT_PREFIX}${clean.farmId}`, JSON.stringify(clean));
      const idx = this.readIndex();
      if (!idx.includes(clean.farmId)) {
        idx.push(clean.farmId);
        this.writeIndex(idx);
      }
    } catch {
      // Ignore quota errors
    }
  }

  private broadcast(msg: SyncBroadcastMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // Ignore channel close races
    }
  }

  private notifyFarmListeners(farmId: string): void {
    const norm = normalizeFarmId(farmId);
    const set = this.farmListeners.get(norm);
    if (!set || set.size === 0) return;
    const latest = this.readAccountSync(norm);
    if (!latest) return;
    set.forEach((cb) => {
      try {
        cb(latest);
      } catch {
        // Guard listener errors
      }
    });
  }

  private notifyMarketListeners(): void {
    this.marketListeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // Guard listener errors
      }
    });
  }

  async getFarm(farmId: string): Promise<SavedFarmAccount | null> {
    return this.readAccountSync(farmId);
  }

  async fetchFarmWithStatus(farmId: string): Promise<FetchFarmResult> {
    const acct = this.readAccountSync(farmId);
    return acct
      ? { account: acct, source: 'local' }
      : { account: null, error: 'not_found', source: 'local' };
  }

  async saveFarm(account: SavedFarmAccount): Promise<boolean> {
    const normalized = sanitizeAccount({ ...account, updatedAt: Date.now() }, account.farmId);
    if (!normalized) return false;
    this.writeAccountSync(normalized);
    this.broadcast({
      type: 'farm:updated',
      farmId: normalized.farmId,
      updatedAt: normalized.updatedAt,
    });
    return true;
  }

  async listAllFarms(): Promise<SavedFarmAccount[]> {
    const ids = new Set<string>(this.readIndex());
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(LOCAL_ACCOUNT_PREFIX)) {
          ids.add(key.slice(LOCAL_ACCOUNT_PREFIX.length));
        }
      }
    } catch {
      // Ignore storage enumeration errors
    }
    const accounts: SavedFarmAccount[] = [];
    ids.forEach((id) => {
      const acct = this.readAccountSync(id);
      if (acct) accounts.push(acct);
    });
    return accounts.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async purchaseCrate(
    sellerFarmId: string,
    slotIndex: number,
    buyer: {
      buyerFarmId: string;
      buyerName: string;
      updatedBuyerAccount?: SavedFarmAccount;
    }
  ): Promise<PurchaseCrateResult> {
    const seller = this.readAccountSync(sellerFarmId);
    if (!seller) return { ok: false, reason: 'not_found' };
    const crates = normalizeCratesFromRtdb(seller.state.roadsideCrates);
    const target = crates[slotIndex];
    if (!target || !target.itemId || !target.qty || !target.price) {
      return { ok: false, reason: 'invalid_crate' };
    }
    if (target.status !== 'listed') {
      return { ok: false, reason: 'already_sold' };
    }

    const soldAt = Date.now();
    const soldCrate: RoadsideCrate = {
      ...target,
      status: 'sold',
      buyerName: buyer.buyerName,
      buyerFarmId: buyer.buyerFarmId,
      soldAt,
    };

    const updatedSeller: SavedFarmAccount = {
      ...seller,
      updatedAt: soldAt,
      state: {
        ...seller.state,
        roadsideCrates: crates.map((c, idx) => (idx === slotIndex ? soldCrate : c)),
      },
    };

    this.writeAccountSync(updatedSeller);
    if (buyer.updatedBuyerAccount) {
      this.writeAccountSync(buyer.updatedBuyerAccount);
    }
    this.broadcast({
      type: 'crate:sold',
      farmId: updatedSeller.farmId,
      updatedAt: soldAt,
    });

    return {
      ok: true,
      purchasedCrate: soldCrate,
      updatedSeller,
    };
  }

  subscribeFarm(farmId: string, onChange: (account: SavedFarmAccount) => void): () => void {
    const norm = normalizeFarmId(farmId);
    let set = this.farmListeners.get(norm);
    if (!set) {
      set = new Set();
      this.farmListeners.set(norm, set);
    }
    set.add(onChange);
    return () => {
      const current = this.farmListeners.get(norm);
      if (!current) return;
      current.delete(onChange);
      if (current.size === 0) this.farmListeners.delete(norm);
    };
  }

  subscribeMarketplace(onChange: () => void): () => void {
    this.marketListeners.add(onChange);
    return () => {
      this.marketListeners.delete(onChange);
    };
  }
}

/* ============================================================================
 * 2. Firebase Realtime Database Provider (PRIMARY Cloud Sync for Phone <-> Laptop)
 *    Stores every saved farm at `farms/{farmId}` using firebase/database.
 *    Every read/write has a strict 6-second timeout & try/catch so UI never hangs!
 * ============================================================================ */
class FirebaseRtdbProvider implements CloudStorageProvider {
  readonly mode = 'firebase_rtdb' as const;
  readonly databaseUrl: string;
  private db: Database;
  private localMirror = new LocalSharedStorageProvider();
  private status: CloudSyncStatus = 'offline';
  private statusListeners = new Set<(status: CloudSyncStatus) => void>();

  constructor(app: FirebaseApp, databaseUrl: string) {
    this.databaseUrl = databaseUrl;
    this.db = getDatabase(app, databaseUrl);

    // Track live Firebase Realtime Database socket connection via .info/connected
    try {
      onValue(
        rtdbRef(this.db, '.info/connected'),
        (snap) => {
          const isConnected = snap.val() === true;
          this.setStatus(isConnected ? 'connected' : 'offline');
        },
        () => {
          this.setStatus('offline');
        }
      );
    } catch {
      this.setStatus('offline');
    }
  }

  private setStatus(next: CloudSyncStatus) {
    if (this.status === next) return;
    this.status = next;
    this.statusListeners.forEach((cb) => {
      try {
        cb(next);
      } catch {
        // Ignore listener errors
      }
    });
  }

  getConnectionStatus(): CloudSyncStatus {
    return this.status;
  }

  subscribeConnectionStatus(onChange: (status: CloudSyncStatus) => void): () => void {
    this.statusListeners.add(onChange);
    onChange(this.status);
    return () => {
      this.statusListeners.delete(onChange);
    };
  }

  async fetchFarmWithStatus(farmId: string): Promise<FetchFarmResult> {
    const norm = normalizeFarmId(farmId);
    if (!norm) return { account: null, error: 'not_found' };

    try {
      const snap = await withTimeout(rtdbGet(rtdbRef(this.db, `farms/${norm}`)), NETWORK_TIMEOUT_MS);
      this.setStatus('connected');
      if (!snap.exists()) {
        // Check local mirror as fallback if another local tab just created it before cloud write completed
        const localAcct = this.localMirror.readAccountSync(norm);
        if (localAcct) {
          return { account: localAcct, source: 'local' };
        }
        return { account: null, error: 'not_found', source: 'cloud' };
      }
      const acct = sanitizeAccount(snap.val() as Partial<SavedFarmAccount>, norm);
      if (!acct) {
        return { account: null, error: 'not_found', source: 'cloud' };
      }
      this.localMirror.writeAccountSync(acct);
      return { account: acct, source: 'cloud' };
    } catch (err) {
      const isTimeout = err instanceof NetworkTimeoutError;
      if (isTimeout) {
        this.setStatus('offline');
      }
      // If local mirror has this farm (e.g., testing offline or same browser), still allow loading it!
      const localAcct = this.localMirror.readAccountSync(norm);
      if (localAcct) {
        return { account: localAcct, source: 'local' };
      }
      return {
        account: null,
        error: isTimeout ? 'timeout' : 'network',
      };
    }
  }

  async getFarm(farmId: string): Promise<SavedFarmAccount | null> {
    const res = await this.fetchFarmWithStatus(farmId);
    return res.account;
  }

  async saveFarm(account: SavedFarmAccount): Promise<boolean> {
    const clean = sanitizeAccount({ ...account, updatedAt: Date.now() }, account.farmId);
    if (!clean) return false;

    // Always write immediately to local mirror + BroadcastChannel for zero-latency local sync
    await this.localMirror.saveFarm(clean);

    try {
      await withTimeout(
        rtdbSet(rtdbRef(this.db, `farms/${clean.farmId}`), stripUndefined(clean)),
        NETWORK_TIMEOUT_MS
      );
      this.setStatus('connected');
      return true;
    } catch {
      // Local mirror succeeded; cloud write timed out or offline
      return false;
    }
  }

  async listAllFarms(): Promise<SavedFarmAccount[]> {
    try {
      const snap = await withTimeout(rtdbGet(rtdbRef(this.db, 'farms')), NETWORK_TIMEOUT_MS);
      this.setStatus('connected');
      if (!snap.exists()) {
        return this.localMirror.listAllFarms();
      }
      const rawMap = snap.val() as Record<string, Partial<SavedFarmAccount>>;
      const list: SavedFarmAccount[] = [];
      Object.entries(rawMap).forEach(([key, entry]) => {
        const acct = sanitizeAccount(entry, key);
        if (acct) list.push(acct);
      });
      return list.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return this.localMirror.listAllFarms();
    }
  }

  async purchaseCrate(
    sellerFarmId: string,
    slotIndex: number,
    buyer: {
      buyerFarmId: string;
      buyerName: string;
      updatedBuyerAccount?: SavedFarmAccount;
    }
  ): Promise<PurchaseCrateResult> {
    const normSeller = normalizeFarmId(sellerFarmId);
    try {
      // 1. Fetch fresh seller snapshot directly from RTDB with 6s timeout
      const sellerSnap = await withTimeout(
        rtdbGet(rtdbRef(this.db, `farms/${normSeller}`)),
        NETWORK_TIMEOUT_MS
      );
      this.setStatus('connected');

      if (!sellerSnap.exists()) {
        return this.localMirror.purchaseCrate(normSeller, slotIndex, buyer);
      }

      const seller = sanitizeAccount(sellerSnap.val() as Partial<SavedFarmAccount>, normSeller);
      if (!seller) return { ok: false, reason: 'not_found' };

      const crates = normalizeCratesFromRtdb(seller.state.roadsideCrates);
      const target = crates[slotIndex];
      if (!target || !target.itemId || !target.qty || !target.price) {
        return { ok: false, reason: 'invalid_crate' };
      }
      if (target.status !== 'listed') {
        return { ok: false, reason: 'already_sold' };
      }

      const soldAt = Date.now();
      const soldCrate: RoadsideCrate = {
        ...target,
        status: 'sold',
        buyerName: buyer.buyerName,
        buyerFarmId: buyer.buyerFarmId,
        soldAt,
      };

      const updatedSeller: SavedFarmAccount = {
        ...seller,
        updatedAt: soldAt,
        state: {
          ...seller.state,
          roadsideCrates: crates.map((c, idx) => (idx === slotIndex ? soldCrate : c)),
        },
      };

      // 2. Atomically update BOTH seller crate & buyer farm nodes in one RTDB multi-path update!
      const atomicUpdates: Record<string, unknown> = {
        [`farms/${normSeller}/state/roadsideCrates/${slotIndex}`]: stripUndefined(soldCrate),
        [`farms/${normSeller}/updatedAt`]: soldAt,
      };

      if (buyer.updatedBuyerAccount) {
        const cleanBuyer = sanitizeAccount(
          { ...buyer.updatedBuyerAccount, updatedAt: soldAt },
          buyer.updatedBuyerAccount.farmId
        );
        if (cleanBuyer) {
          atomicUpdates[`farms/${cleanBuyer.farmId}`] = stripUndefined(cleanBuyer);
        }
      }

      await withTimeout(rtdbUpdate(rtdbRef(this.db), atomicUpdates), NETWORK_TIMEOUT_MS);

      // Mirror updates locally so same-browser tabs also update instantaneously
      await this.localMirror.saveFarm(updatedSeller);
      if (buyer.updatedBuyerAccount) {
        await this.localMirror.saveFarm(buyer.updatedBuyerAccount);
      }

      return {
        ok: true,
        purchasedCrate: soldCrate,
        updatedSeller,
      };
    } catch (err) {
      const isTimeout = err instanceof NetworkTimeoutError;
      if (isTimeout) this.setStatus('offline');
      // Fallback to local multi-tab atomic purchase if seller exists locally
      const localSeller = this.localMirror.readAccountSync(normSeller);
      if (localSeller) {
        return this.localMirror.purchaseCrate(normSeller, slotIndex, buyer);
      }
      return { ok: false, reason: isTimeout ? 'timeout' : 'network' };
    }
  }

  subscribeFarm(farmId: string, onChange: (account: SavedFarmAccount) => void): () => void {
    const norm = normalizeFarmId(farmId);
    const unsubLocal = this.localMirror.subscribeFarm(norm, onChange);
    let unsubRemote: () => void = () => {};
    try {
      unsubRemote = onValue(
        rtdbRef(this.db, `farms/${norm}`),
        (snap) => {
          this.setStatus('connected');
          if (!snap.exists()) return;
          const acct = sanitizeAccount(snap.val() as Partial<SavedFarmAccount>, norm);
          if (acct) {
            this.localMirror.writeAccountSync(acct);
            onChange(acct);
          }
        },
        () => {
          // Keep local mirror active on transient disconnect
        }
      );
    } catch {
      // Local mirror already active
    }
    return () => {
      unsubRemote();
      unsubLocal();
    };
  }

  subscribeMarketplace(onChange: () => void): () => void {
    const unsubLocal = this.localMirror.subscribeMarketplace(onChange);
    let unsubRemote: () => void = () => {};
    try {
      unsubRemote = onValue(
        rtdbRef(this.db, 'farms'),
        () => {
          this.setStatus('connected');
          onChange();
        },
        () => {}
      );
    } catch {
      // Local mirror already active
    }
    return () => {
      unsubRemote();
      unsubLocal();
    };
  }
}

/* ============================================================================
 * Singleton Provider Factory — ALWAYS boots Firebase Realtime Database (RTDB)
 * using VITE_FIREBASE_CONFIG or the default Farm Day RTDB project fallback!
 * ============================================================================ */
function createCloudStorageProvider(): CloudStorageProvider {
  try {
    const config = parseFirebaseConfigSafely();
    const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
    return new FirebaseRtdbProvider(app, config.databaseURL);
  } catch {
    return new LocalSharedStorageProvider();
  }
}

export const cloudStorage: CloudStorageProvider = createCloudStorageProvider();
