import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hand,
  Home,
  Music,
  Settings,
  Sparkles,
  Store,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { preloadFarmAssets } from './assets/assetPreloader';
import { soundEngine } from './audio/soundEngine';
import {
  BakeryIcon,
  BarnIcon,
  CHICKEN_URL,
  CoinIcon,
  CornIcon,
  DiamondIcon,
  FeedMillIcon,
  NewspaperMailboxIcon,
  OrderBoardIcon,
  RoadsideShopIcon,
  ScytheIcon,
  ShopIcon,
  SiloIcon,
  StarLevelIcon,
  WheatIcon,
} from './components/FarmIcons';
import {
  BakeryModal,
  BarnStorageModal,
  FarmMenuModal,
  FeedMillModal,
  LevelUpModal,
  OrderBoardModal,
  ShopDrawer,
  SiloStorageModal,
} from './components/GameModals';
import {
  DailyDirtNewspaperModal,
  FlyingCoinBurst,
  FlyingCoinsLayer,
  FriendsDrawer,
  RoadsideShopModal,
} from './components/MarketplaceModals';
import { FarmBurstEvent, IsometricFarmCanvas } from './components/IsometricFarmCanvas';
import { LoadingScreen } from './components/LoadingScreen';
import {
  BuildingKey,
  CHICKEN_EATING_MS,
  CHICKEN_FEED_RECIPE,
  CHICKEN_PRODUCTION_FAST_MS,
  CHICKEN_PRODUCTION_STANDARD_MS,
  CROP_DEFS,
  CropType,
  DECOR_SPOT_MAP,
  DEFAULT_BUILDING_POSITIONS,
  FARM_MAX_GX,
  FARM_MAX_GY,
  FARM_MIN_GX,
  FARM_MIN_GY,
  FEED_MILL_FAST_MS,
  FEED_MILL_STANDARD_MS,
  GameState,
  ITEM_NAMES,
  ITEM_SELL_PRICE,
  ItemId,
  MAX_CHICKENS_PER_COOP,
  PLOT_SLOT_COORDS,
  ProductType,
  RECIPE_DEFS,
  ROADSIDE_FREE_AD_COOLDOWN_MS,
  ROADSIDE_INITIAL_UNLOCKED,
  ROADSIDE_MAX_SLOTS,
  ROADSIDE_UNLOCK_COSTS,
  SHOP_ITEMS,
  ShopCategory,
  ShopItemDefinition,
  TREE_CLEAR_XP,
  ToolMode,
  createInitialGameState,
  createInitialRoadsideCrates,
  generateOrderTicket,
  getBarnCount,
  getSiloCount,
  xpNeededForLevel,
} from './types/game';
import {
  FriendFarmProfile,
  NEWSPAPER_REFRESH_MS,
  NewspaperListing,
  SIMULATED_BUYER_NAMES,
  accountToFriendProfile,
  createInitialFriends,
  generateDailyDirtEdition,
  isSiloItem,
} from './types/marketplace';
import {
  CloudSyncStatus,
  SavedFarmAccount,
  cloudStorage,
  computeAvatarMeta,
  createFreshFarmAccount,
  getSessionFarmId,
  isValidFarmId,
  normalizeFarmId,
  setSessionFarmId,
} from './services/cloudStorage';

type ActiveModal =
  | 'none'
  | 'barn'
  | 'silo'
  | 'bakery'
  | 'feed_mill'
  | 'orders'
  | 'roadside_shop'
  | 'newspaper'
  | 'shop'
  | 'menu';

interface ActiveAccountMeta {
  farmId: string;
  farmName: string;
  avatarColor: string;
  avatarInitials: string;
  friendIds: string[];
  createdAt: number;
}

function bootstrapSessionAccountSync(): {
  meta: ActiveAccountMeta;
  state: GameState;
  needsRemoteHydration: boolean;
} {
  const existingSessionId = getSessionFarmId();
  if (existingSessionId) {
    // Check synchronous localStorage copy first so reload is instantaneous
    try {
      const raw = localStorage.getItem(`farm_day_acct_v1_${existingSessionId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedFarmAccount;
        if (parsed && parsed.farmId && parsed.state) {
          return {
            meta: {
              farmId: parsed.farmId,
              farmName: parsed.farmName,
              avatarColor: parsed.avatarColor,
              avatarInitials: parsed.avatarInitials,
              friendIds: Array.isArray(parsed.friendIds) ? parsed.friendIds : [],
              createdAt: parsed.createdAt ?? Date.now(),
            },
            state: parsed.state,
            needsRemoteHydration: cloudStorage.mode !== 'local_shared',
          };
        }
      }
    } catch {
      // Fall through to async cloud hydration
    }
    const suffix = existingSessionId.replace(/^FD-/, '');
    const defaultName = `Farmer #${suffix}`;
    const avatar = computeAvatarMeta(defaultName, existingSessionId);
    return {
      meta: {
        farmId: existingSessionId,
        farmName: defaultName,
        avatarColor: avatar.avatarColor,
        avatarInitials: avatar.avatarInitials,
        friendIds: [],
        createdAt: Date.now(),
      },
      state: createInitialGameState(),
      needsRemoteHydration: true,
    };
  }

  // Brand-new browser tab/session: auto-generate a unique Farm ID & fresh independent farm!
  const existingLocalIds = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('farm_day_acct_v1_')) {
        existingLocalIds.add(key.slice('farm_day_acct_v1_'.length));
      }
    }
  } catch {
    // Ignore storage enumeration errors
  }
  const fresh = createFreshFarmAccount(existingLocalIds);
  setSessionFarmId(fresh.farmId);
  return {
    meta: {
      farmId: fresh.farmId,
      farmName: fresh.farmName,
      avatarColor: fresh.avatarColor,
      avatarInitials: fresh.avatarInitials,
      friendIds: [],
      createdAt: fresh.createdAt,
    },
    state: fresh.state,
    needsRemoteHydration: false,
  };
}

export default function App() {
  const initialBootstrapRef = useRef<ReturnType<typeof bootstrapSessionAccountSync> | null>(null);
  if (!initialBootstrapRef.current) {
    initialBootstrapRef.current = bootstrapSessionAccountSync();
  }
  const initialBoot = initialBootstrapRef.current;

  const [screen, setScreen] = useState<'loading' | 'playing'>('loading');
  const [preloadRatio, setPreloadRatio] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);
  const [farmCanvasReady, setFarmCanvasReady] = useState(false);
  const [accountMeta, setAccountMeta] = useState<ActiveAccountMeta>(initialBoot.meta);
  const accountMetaRef = useRef<ActiveAccountMeta>(accountMeta);
  accountMetaRef.current = accountMeta;
  const accountHydratedRef = useRef<boolean>(!initialBoot.needsRemoteHydration);
  const suppressSaveRef = useRef<boolean>(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(() =>
    cloudStorage.getConnectionStatus()
  );

  useEffect(() => {
    return cloudStorage.subscribeConnectionStatus(setCloudSyncStatus);
  }, []);

  const [gameState, setGameState] = useState<GameState>(initialBoot.state);
  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [shopInitialCategory, setShopInitialCategory] = useState<ShopCategory>('land');
  const [toolMode, setToolMode] = useState<ToolMode>('inspect');
  const [musicOn, setMusicOn] = useState(true);
  const [sfxOn, setSfxOn] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [levelUpPopup, setLevelUpPopup] = useState<{ level: number; bonusCoins: number } | null>(
    null
  );
  const [truckDeliverySeq, setTruckDeliverySeq] = useState(0);
  const [burstEvents, setBurstEvents] = useState<FarmBurstEvent[]>([]);
  const [draggingShopChicken, setDraggingShopChicken] = useState<{
    clientX: number;
    clientY: number;
  } | null>(null);
  const [pendingShopChickenDrop, setPendingShopChickenDrop] = useState<{
    id: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const shopDropSeqRef = useRef(1);

  // Roadside Shop flying coins, Daily Dirt Newspaper, and Neighborhood Friends (Simulated + Real Farm IDs)
  const coinCounterRef = useRef<HTMLDivElement | null>(null);
  const coinBurstSeqRef = useRef(1);
  const [flyingCoinBursts, setFlyingCoinBursts] = useState<FlyingCoinBurst[]>([]);
  const [simulatedFriends, setSimulatedFriends] = useState<FriendFarmProfile[]>(() =>
    createInitialFriends()
  );
  const [realFriends, setRealFriends] = useState<FriendFarmProfile[]>([]);
  const friends = useMemo(() => {
    const greg = simulatedFriends.filter((f) => f.isGreg);
    const others = simulatedFriends.filter((f) => !f.isGreg);
    return [...greg, ...realFriends, ...others];
  }, [simulatedFriends, realFriends]);
  const friendsRef = useRef<FriendFarmProfile[]>(friends);
  friendsRef.current = friends;

  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false);
  const [visitingFarm, setVisitingFarm] = useState<FriendFarmProfile | null>(null);
  const visitingFarmRef = useRef<FriendFarmProfile | null>(visitingFarm);
  visitingFarmRef.current = visitingFarm;
  const [cameraFocusSeq, setCameraFocusSeq] = useState(0);
  const [visitTransitioning, setVisitTransitioning] = useState(false);
  const [newspaperEdition, setNewspaperEdition] = useState(1);
  const newspaperEditionRef = useRef(1);
  const [newspaperListings, setNewspaperListings] = useState<NewspaperListing[]>(() =>
    generateDailyDirtEdition(createInitialFriends(), 1)
  );
  const [newspaperNextRefreshAt, setNewspaperNextRefreshAt] = useState(
    () => Date.now() + NEWSPAPER_REFRESH_MS
  );
  const newspaperNextRefreshRef = useRef(newspaperNextRefreshAt);
  newspaperNextRefreshRef.current = newspaperNextRefreshAt;
  const [hasNewNewspaper, setHasNewNewspaper] = useState(true);

  // Immediately kick off async background preloading of all sprites, crops, buildings, portraits, and audio
  useEffect(() => {
    let active = true;
    preloadFarmAssets((ratio) => {
      if (active) setPreloadRatio(ratio);
    }).then(() => {
      if (active) setAssetsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCanvasReady = useCallback(() => {
    setFarmCanvasReady(true);
  }, []);

  const burstIdRef = useRef(1);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2300);
  }, []);

  const pushBurst = useCallback(
    (gx: number, gy: number, text: string, color: string, particleColor: string, count = 14) => {
      const id = burstIdRef.current++;
      setBurstEvents((prev) => [...prev.slice(-16), { id, gx, gy, text, color, particleColor, count }]);
    },
    []
  );

  // Helper: Refresh live friend profiles for all real saved Farm IDs in this account's friendIds
  const refreshRealFriends = useCallback(async (friendIds: string[]) => {
    if (friendIds.length === 0) {
      setRealFriends([]);
      return;
    }
    const fetched = await Promise.all(friendIds.map((id) => cloudStorage.getFarm(id)));
    const profiles: FriendFarmProfile[] = fetched
      .filter((acct): acct is SavedFarmAccount => acct !== null)
      .map((acct) => accountToFriendProfile(acct));
    setRealFriends(profiles);
  }, []);

  // Helper: Refresh The Daily Dirt Newspaper blending live saved Farm IDs + simulated valley farmers
  const refreshNewspaperEdition = useCallback(
    async (incrementEdition: boolean, markUnread: boolean) => {
      const allRealFarms = await cloudStorage.listAllFarms();
      const ed = incrementEdition ? newspaperEditionRef.current + 1 : newspaperEditionRef.current;
      newspaperEditionRef.current = ed;
      setNewspaperEdition(ed);
      setNewspaperListings(
        generateDailyDirtEdition(friendsRef.current, ed, allRealFarms, accountMetaRef.current.farmId)
      );
      if (incrementEdition) {
        const nextAt = Date.now() + NEWSPAPER_REFRESH_MS;
        newspaperNextRefreshRef.current = nextAt;
        setNewspaperNextRefreshAt(nextAt);
      }
      if (markUnread) {
        setHasNewNewspaper(true);
      }
    },
    []
  );

  // Initial Cloud / Session Hydration & initial Marketplace sync
  useEffect(() => {
    let active = true;
    (async () => {
      if (initialBoot.needsRemoteHydration) {
        const existing = await cloudStorage.getFarm(initialBoot.meta.farmId);
        if (!active) return;
        if (existing) {
          suppressSaveRef.current = true;
          setAccountMeta({
            farmId: existing.farmId,
            farmName: existing.farmName,
            avatarColor: existing.avatarColor,
            avatarInitials: existing.avatarInitials,
            friendIds: existing.friendIds,
            createdAt: existing.createdAt,
          });
          gameStateRef.current = existing.state;
          setGameState(existing.state);
          accountHydratedRef.current = true;
          await refreshRealFriends(existing.friendIds);
        } else {
          accountHydratedRef.current = true;
          await cloudStorage.saveFarm({
            ...initialBoot.meta,
            updatedAt: Date.now(),
            state: initialBoot.state,
          });
        }
      } else {
        // Persist newly created session farm immediately so other tabs can search & visit it right away!
        await cloudStorage.saveFarm({
          ...accountMetaRef.current,
          updatedAt: Date.now(),
          state: gameStateRef.current,
        });
        await refreshRealFriends(accountMetaRef.current.friendIds);
      }
      if (active) {
        await refreshNewspaperEdition(false, false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialBoot, refreshNewspaperEdition, refreshRealFriends]);

  // Continuously auto-save full farm state whenever any action occurs
  useEffect(() => {
    if (!accountHydratedRef.current) return;
    if (suppressSaveRef.current) {
      suppressSaveRef.current = false;
      return;
    }
    void cloudStorage.saveFarm({
      ...accountMeta,
      updatedAt: Date.now(),
      state: gameState,
    });
  }, [accountMeta, gameState]);

  // Real-time subscription to MY OWN farm so when another tab/device buys one of my Roadside Shop crates,
  // my stall immediately updates to "SOLD!" and notifies me to collect the Coins!
  useEffect(() => {
    const unsub = cloudStorage.subscribeFarm(accountMeta.farmId, (remoteAccount) => {
      const remoteCrates = remoteAccount.state.roadsideCrates ?? createInitialRoadsideCrates();
      const localCrates = gameStateRef.current.roadsideCrates ?? createInitialRoadsideCrates();
      const newlySold = remoteCrates.filter((rc, idx) => {
        const lc = localCrates[idx];
        return rc.status === 'sold' && lc && lc.status === 'listed';
      });
      if (newlySold.length === 0) return;

      suppressSaveRef.current = true;
      setGameState((prev) => {
        const prevCrates = prev.roadsideCrates ?? createInitialRoadsideCrates();
        const mergedCrates = prevCrates.map((lc, idx) => {
          const rc = remoteCrates[idx];
          if (rc && rc.status === 'sold' && lc.status === 'listed') {
            return rc;
          }
          return lc;
        });
        const next = { ...prev, roadsideCrates: mergedCrates };
        gameStateRef.current = next;
        return next;
      });

      soundEngine.playCoin();
      const first = newlySold[0];
      if (first && first.itemId) {
        const buyerLabel = first.buyerFarmId
          ? `${first.buyerName ?? 'A farmer'} (${first.buyerFarmId})`
          : first.buyerName ?? 'A neighbor';
        showToast(
          `${buyerLabel} bought your ${first.qty} ${ITEM_NAMES[first.itemId]}! Collect Coins in your Roadside Shop!`
        );
      }
    });
    return unsub;
  }, [accountMeta.farmId, showToast]);

  // Real-time subscription to marketplace changes across other tabs/devices:
  // Keeps real Friends' shops & Daily Dirt Newspaper listings live!
  useEffect(() => {
    let debounceTimer: number | null = null;
    const unsub = cloudStorage.subscribeMarketplace(() => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshRealFriends(accountMetaRef.current.friendIds);
        void refreshNewspaperEdition(false, false);
      }, 220);
    });
    return () => {
      unsub();
      if (debounceTimer) window.clearTimeout(debounceTimer);
    };
  }, [refreshNewspaperEdition, refreshRealFriends]);

  // Real-time subscription to a visited real player's farm so buildings, crops, & Roadside Shop stay live!
  useEffect(() => {
    if (!visitingFarm?.isRealPlayer || !visitingFarm.farmId) return;
    const targetId = visitingFarm.farmId;
    const unsub = cloudStorage.subscribeFarm(targetId, (remoteAccount) => {
      const updatedProfile = accountToFriendProfile(remoteAccount);
      setVisitingFarm((prev) => (prev && prev.farmId === targetId ? updatedProfile : prev));
    });
    return unsub;
  }, [visitingFarm?.farmId, visitingFarm?.isRealPlayer]);

  // Helper to apply XP & automatic Level-Up rewards inside state updates
  const applyXpGain = useCallback(
    (prev: GameState, gainedXp: number): GameState => {
      let nextXp = prev.xp + gainedXp;
      let nextLevel = prev.level;
      let nextCoins = prev.coins;
      let leveledUpTo: number | null = null;
      let totalBonus = 0;

      while (nextXp >= xpNeededForLevel(nextLevel)) {
        nextXp -= xpNeededForLevel(nextLevel);
        nextLevel += 1;
        const bonus = 40 + nextLevel * 15;
        nextCoins += bonus;
        totalBonus += bonus;
        leveledUpTo = nextLevel;
      }

      if (leveledUpTo !== null) {
        const lvl = leveledUpTo;
        const bonus = totalBonus;
        window.setTimeout(() => {
          soundEngine.playLevelUp();
          setLevelUpPopup({ level: lvl, bonusCoins: bonus });
        }, 120);
      }

      return {
        ...prev,
        xp: nextXp,
        level: nextLevel,
        coins: nextCoins,
      };
    },
    []
  );

  // Simulation heartbeat (400ms): finishes Bakery oven, Feed Mill, and Chicken Egg production states
  useEffect(() => {
    if (screen !== 'playing') return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);

      setGameState((prev) => {
        let changed = false;
        let nextBakeryQueue = prev.bakeryQueue;
        let nextBakeryReady = prev.bakeryReady;
        let nextFeedQueue = prev.feedMillQueue;
        let nextFeedReady = prev.feedMillReady;
        let nextDecors = prev.decors;

        // 1. Bakery oven completion
        if (prev.bakeryQueue.length > 0) {
          const head = prev.bakeryQueue[0];
          if (current - head.startedAt >= head.durationMs) {
            nextBakeryQueue = prev.bakeryQueue.slice(1).map((job, idx) =>
              idx === 0 ? { ...job, startedAt: current } : job
            );
            nextBakeryReady = [...prev.bakeryReady, head.recipe];
            soundEngine.playBakeryCollect();
            changed = true;
          }
        }

        // 2. Feed Mill completion
        if (prev.feedMillQueue.length > 0) {
          const head = prev.feedMillQueue[0];
          if (current - head.startedAt >= head.durationMs) {
            nextFeedQueue = prev.feedMillQueue.slice(1).map((job, idx) =>
              idx === 0 ? { ...job, startedAt: current } : job
            );
            nextFeedReady = prev.feedMillReady + head.yieldQty;
            soundEngine.playBakeryCollect();
            changed = true;
          }
        }

        // 3. Chicken eating (2.5s) -> producing -> ready egg state transitions
        let decorsChanged = false;
        const mappedDecors = prev.decors.map((d) => {
          if (d.type !== 'chicken_coop' || !d.chickens || d.chickens.length === 0) return d;
          let coopChanged = false;
          const nextChickens = d.chickens.map((ch) => {
            if (ch.phase === 'eating' && current - ch.stateStartedAt >= CHICKEN_EATING_MS) {
              coopChanged = true;
              return { ...ch, phase: 'producing' as const, stateStartedAt: current };
            }
            if (ch.phase === 'producing' && current - ch.stateStartedAt >= ch.productionMs) {
              coopChanged = true;
              return { ...ch, phase: 'ready' as const, stateStartedAt: current };
            }
            return ch;
          });
          if (!coopChanged) return d;
          decorsChanged = true;
          return { ...d, chickens: nextChickens };
        });

        if (decorsChanged) {
          nextDecors = mappedDecors;
          changed = true;
        }

        // 4. Simulated online/NPC buyers browsing & buying player's listed Roadside Shop crates
        let nextRoadsideCrates = prev.roadsideCrates ?? createInitialRoadsideCrates();
        let crateSoldMsg: string | null = null;
        let cratesChanged = false;
        const mappedCrates = nextRoadsideCrates.map((crate) => {
          if (
            crate.status === 'listed' &&
            crate.expectedSellAt &&
            current >= crate.expectedSellAt &&
            crate.itemId
          ) {
            cratesChanged = true;
            const buyer =
              SIMULATED_BUYER_NAMES[Math.floor(Math.random() * SIMULATED_BUYER_NAMES.length)];
            crateSoldMsg = `${buyer} bought your ${crate.qty} ${ITEM_NAMES[crate.itemId]}!`;
            return {
              ...crate,
              status: 'sold' as const,
              buyerName: buyer,
              soldAt: current,
            };
          }
          return crate;
        });
        if (cratesChanged) {
          nextRoadsideCrates = mappedCrates;
          changed = true;
          soundEngine.playCoin();
          if (crateSoldMsg) {
            const msg = crateSoldMsg;
            window.setTimeout(() => showToast(msg), 20);
          }
        }

        if (!changed) return prev;
        const nextState: GameState = {
          ...prev,
          bakeryQueue: nextBakeryQueue,
          bakeryReady: nextBakeryReady,
          feedMillQueue: nextFeedQueue,
          feedMillReady: nextFeedReady,
          decors: nextDecors,
          roadsideCrates: nextRoadsideCrates,
        };
        gameStateRef.current = nextState;
        return nextState;
      });

      // 5. Auto-refresh Daily Dirt Newspaper every 60 seconds (including live player listings) and bounce Mailbox flag
      if (current >= newspaperNextRefreshRef.current) {
        const nextAt = current + NEWSPAPER_REFRESH_MS;
        newspaperNextRefreshRef.current = nextAt;
        void refreshNewspaperEdition(true, true);
      }
    }, 400);
    return () => window.clearInterval(id);
  }, [refreshNewspaperEdition, screen, showToast]);

  // Global drag-and-drop listeners for dragging a Chicken from the Shop onto a placed Chicken Coop
  useEffect(() => {
    if (!draggingShopChicken) return;
    const handleMove = (e: PointerEvent) => {
      setDraggingShopChicken({ clientX: e.clientX, clientY: e.clientY });
    };
    const handleUp = (e: PointerEvent) => {
      setDraggingShopChicken(null);
      setPendingShopChickenDrop({
        id: shopDropSeqRef.current++,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingShopChicken !== null]);

  const handleFirstInteract = useCallback(() => {
    soundEngine.unlockAndStartMusic();
  }, []);

  const handleLoadingComplete = useCallback(() => {
    setScreen('playing');
  }, []);

  // Plant Wheat or Corn on an empty soil plot
  const handlePlantPlot = useCallback(
    (plotId: string, crop: CropType): boolean => {
      const def = CROP_DEFS[crop];
      let planted = false;
      let errorMsg: string | null = null;

      setGameState((prev) => {
        const plot = prev.plots.find((p) => p.id === plotId);
        if (!plot || plot.crop !== null) return prev;

        let nextCoins = prev.coins;
        const nextInv = { ...prev.inventory };

        if (nextInv[crop] > 0) {
          nextInv[crop] -= 1;
        } else if (crop === 'wheat') {
          // Wheat starter seed is always free if at 0 so the player can NEVER soft-lock!
        } else if (nextCoins >= def.seedPrice) {
          nextCoins -= def.seedPrice;
        } else {
          errorMsg = `Need 1 Corn or ${def.seedPrice} Coins to plant Corn!`;
          return prev;
        }

        planted = true;
        const t = Date.now();
        return {
          ...prev,
          coins: nextCoins,
          inventory: nextInv,
          plots: prev.plots.map((p) =>
            p.id === plotId
              ? { ...p, crop, plantedAt: t, growthMs: def.growthMs }
              : p
          ),
        };
      });

      if (planted) {
        soundEngine.playPlant();
      } else if (errorMsg) {
        soundEngine.playError();
        showToast(errorMsg);
      }
      return planted;
    },
    [showToast]
  );

  // Harvest a ripe soil plot (tap or swipe!)
  const handleHarvestPlot = useCallback(
    (plotId: string, comboIndex: number): boolean => {
      let harvested = false;
      let siloFull = false;

      setGameState((prev) => {
        const plot = prev.plots.find((p) => p.id === plotId);
        if (!plot || !plot.crop || plot.plantedAt === null) return prev;
        if (Date.now() - plot.plantedAt < plot.growthMs) return prev;

        const def = CROP_DEFS[plot.crop];
        const siloUsed = getSiloCount(prev.inventory);
        if (siloUsed + def.yieldQty > prev.siloCapacity) {
          siloFull = true;
          return prev;
        }

        harvested = true;
        const nextState: GameState = {
          ...prev,
          inventory: {
            ...prev.inventory,
            [plot.crop]: prev.inventory[plot.crop] + def.yieldQty,
          },
          plots: prev.plots.map((p) =>
            p.id === plotId ? { ...p, crop: null, plantedAt: null, growthMs: 0 } : p
          ),
          totalHarvested: prev.totalHarvested + def.yieldQty,
        };
        return applyXpGain(nextState, def.xp);
      });

      if (harvested) {
        soundEngine.playHarvest(comboIndex);
      } else if (siloFull) {
        soundEngine.playError();
        showToast('Silo is full! Sell crops in your Silo or fulfill Orders.');
      }
      return harvested;
    },
    [applyXpGain, showToast]
  );

  // Instant speed-up on a growing plot (1 Diamond for Wheat, 2 Diamonds for Corn — never uses Coins)
  const handleSpeedUpPlot = useCallback(
    (plotId: string): boolean => {
      const plot = gameState.plots.find((p) => p.id === plotId);
      if (!plot || !plot.crop) return false;
      const def = CROP_DEFS[plot.crop];
      const diamondCost = def.speedUpDiamondCost;

      if (gameState.diamonds < diamondCost) {
        soundEngine.playError();
        showToast(
          `Need ${diamondCost} ${diamondCost === 1 ? 'Diamond' : 'Diamonds'} to grow ${def.name} to final stage.`
        );
        return false;
      }

      setGameState((prev) => {
        const targetPlot = prev.plots.find((p) => p.id === plotId);
        if (!targetPlot || !targetPlot.crop || prev.diamonds < diamondCost) return prev;
        return {
          ...prev,
          diamonds: prev.diamonds - diamondCost,
          plots: prev.plots.map((p) =>
            p.id === plotId ? { ...p, plantedAt: Date.now() - p.growthMs - 500 } : p
          ),
        };
      });

      soundEngine.playCoin();
      return true;
    },
    [gameState.diamonds, gameState.plots, showToast]
  );

  // Move a building (Barn, Silo, or Bakery) to a new grid spot and persist layout
  const handleMoveBuilding = useCallback((key: BuildingKey, gx: number, gy: number) => {
    setGameState((prev) => ({
      ...prev,
      buildingPositions: {
        ...(prev.buildingPositions ?? DEFAULT_BUILDING_POSITIONS),
        [key]: { gx, gy },
      },
    }));
  }, []);

  // Move a Field plot to a new grid spot and persist layout
  const handleMovePlot = useCallback((plotId: string, gx: number, gy: number) => {
    setGameState((prev) => ({
      ...prev,
      plots: prev.plots.map((pl) => (pl.id === plotId ? { ...pl, gx, gy } : pl)),
    }));
  }, []);

  // Move a placed decoration or animal pen to a new grid spot and persist layout
  const handleMoveDecor = useCallback((decorId: string, gx: number, gy: number) => {
    setGameState((prev) => ({
      ...prev,
      decors: prev.decors.map((d) => (d.id === decorId ? { ...d, gx, gy } : d)),
    }));
  }, []);

  // Paint the Level 1 unpainted Barn into Barn_Stage_1
  const handlePaintBarn = useCallback(() => {
    soundEngine.playBuild();
    const barnPos = gameState.buildingPositions?.barn ?? DEFAULT_BUILDING_POSITIONS.barn;
    setGameState((prev) => {
      if (prev.barnPainted) return prev;
      return applyXpGain(
        {
          ...prev,
          barnPainted: true,
        },
        15
      );
    });
    pushBurst(barnPos.gx, barnPos.gy, 'Barn Painted!  +15 XP', '#FFE89E', '#FFD43B', 20);
  }, [applyXpGain, gameState.buildingPositions, pushBurst]);

  // Paint the Level 1 broken Silo into Silo_Stage1
  const handlePaintSilo = useCallback(() => {
    soundEngine.playBuild();
    const siloPos = gameState.buildingPositions?.silo ?? DEFAULT_BUILDING_POSITIONS.silo;
    setGameState((prev) => {
      if (prev.siloPainted) return prev;
      return applyXpGain(
        {
          ...prev,
          siloPainted: true,
        },
        15
      );
    });
    pushBurst(siloPos.gx, siloPos.gy, 'Silo Repaired!  +15 XP', '#B2F2BB', '#FFD43B', 20);
  }, [applyXpGain, gameState.buildingPositions, pushBurst]);

  // Collect ready baked goods from Bakery
  const handleCollectBakery = useCallback(() => {
    let collectedCount = 0;
    let barnFull = false;
    const bakeryPos = gameState.buildingPositions?.bakery ?? DEFAULT_BUILDING_POSITIONS.bakery;

    setGameState((prev) => {
      if (prev.bakeryReady.length === 0) return prev;
      const barnUsed = getBarnCount(prev.inventory);
      if (barnUsed + prev.bakeryReady.length > prev.barnCapacity) {
        barnFull = true;
        return prev;
      }

      const nextInv = { ...prev.inventory };
      let gainedXp = 0;
      for (const item of prev.bakeryReady) {
        nextInv[item] += 1;
        gainedXp += RECIPE_DEFS[item].xp;
      }
      collectedCount = prev.bakeryReady.length;
      return applyXpGain(
        {
          ...prev,
          inventory: nextInv,
          bakeryReady: [],
        },
        gainedXp
      );
    });

    if (collectedCount > 0) {
      soundEngine.playBakeryCollect();
      pushBurst(bakeryPos.gx, bakeryPos.gy, `+${collectedCount} Baked Goods!`, '#FFE89E', '#FFAE33', 16);
    } else if (barnFull) {
      soundEngine.playError();
      showToast('Red Barn is full! Deliver an order or upgrade Barn.');
    }
  }, [applyXpGain, gameState.buildingPositions, pushBurst, showToast]);

  // Tap Bakery building: if goods are ready, collect immediately first; otherwise open Bakery modal
  const handleOpenBakery = useCallback(() => {
    soundEngine.playClick();
    if (gameState.bakeryReady.length > 0) {
      handleCollectBakery();
    } else {
      setActiveModal('bakery');
    }
  }, [gameState.bakeryReady.length, handleCollectBakery]);

  // Start baking a recipe in Bakery
  const handleStartBake = useCallback(
    (recipe: ProductType) => {
      const def = RECIPE_DEFS[recipe];
      let started = false;

      setGameState((prev) => {
        if (prev.level < def.unlockLevel || prev.bakeryQueue.length >= 3) return prev;
        const hasAll = def.ingredients.every((ing) => prev.inventory[ing.itemId] >= ing.qty);
        if (!hasAll) return prev;

        const nextInv = { ...prev.inventory };
        for (const ing of def.ingredients) {
          nextInv[ing.itemId] -= ing.qty;
        }
        started = true;
        return {
          ...prev,
          inventory: nextInv,
          bakeryQueue: [
            ...prev.bakeryQueue,
            {
              id: `bake_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              recipe,
              startedAt: Date.now(),
              durationMs: def.durationMs,
            },
          ],
        };
      });

      if (started) {
        const bakeryPos = gameState.buildingPositions?.bakery ?? DEFAULT_BUILDING_POSITIONS.bakery;
        soundEngine.playBakeryStart();
        pushBurst(bakeryPos.gx, bakeryPos.gy, `Baking ${def.name}`, '#FFD8A8', '#FF922B', 10);
      } else {
        soundEngine.playError();
      }
    },
    [gameState.buildingPositions, pushBurst]
  );

  // Fulfill a villager order from the Roadside Order Board
  const handleFulfillOrder = useCallback(
    (orderId: string) => {
      let rewardInfo: { coins: number; xp: number } | null = null;

      setGameState((prev) => {
        const order = prev.orders.find((o) => o.id === orderId);
        if (!order) return prev;
        const canFill = order.items.every((req) => prev.inventory[req.itemId] >= req.qty);
        if (!canFill) return prev;

        const nextInv = { ...prev.inventory };
        for (const req of order.items) {
          nextInv[req.itemId] -= req.qty;
        }
        rewardInfo = { coins: order.rewardCoins, xp: order.rewardXp };

        const replacement = generateOrderTicket(prev.level, order.villagerId);
        const nextOrders = prev.orders.map((o) => (o.id === orderId ? replacement : o));

        return applyXpGain(
          {
            ...prev,
            coins: prev.coins + order.rewardCoins,
            inventory: nextInv,
            orders: nextOrders,
            ordersCompleted: prev.ordersCompleted + 1,
          },
          order.rewardXp
        );
      });

      if (rewardInfo) {
        const info = rewardInfo as { coins: number; xp: number };
        soundEngine.playTruckDeliver();
        setTruckDeliverySeq((s) => s + 1);
        setActiveModal('none');
        pushBurst(
          7.4,
          4.2,
          `+${info.coins} Coins  +${info.xp} XP`,
          '#FFE66D',
          '#FFD43B',
          22
        );
      } else {
        soundEngine.playError();
      }
    },
    [applyXpGain, pushBurst]
  );

  // Trash / replace an order on the Order Board
  const handleTrashOrder = useCallback((orderId: string) => {
    soundEngine.playClick();
    setGameState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId ? generateOrderTicket(prev.level, o.villagerId) : o
      ),
    }));
  }, []);

  // Sell surplus item in Barn / Silo
  const handleSellItem = useCallback(
    (itemId: ItemId, qty: number) => {
      let sold = false;
      const earned = ITEM_SELL_PRICE[itemId] * qty;
      setGameState((prev) => {
        if (prev.inventory[itemId] < qty) return prev;
        sold = true;
        return {
          ...prev,
          coins: prev.coins + earned,
          inventory: {
            ...prev.inventory,
            [itemId]: prev.inventory[itemId] - qty,
          },
        };
      });
      if (sold) {
        soundEngine.playCoin();
        const isCrop = itemId === 'wheat' || itemId === 'corn';
        const pos = isCrop
          ? gameState.buildingPositions?.silo ?? DEFAULT_BUILDING_POSITIONS.silo
          : gameState.buildingPositions?.barn ?? DEFAULT_BUILDING_POSITIONS.barn;
        pushBurst(pos.gx, pos.gy, `+${earned} Coins`, '#FFE66D', '#FFD43B', 10);
      }
    },
    [gameState.buildingPositions, pushBurst]
  );

  // Upgrade Silo or Barn capacity
  const handleUpgradeStorage = useCallback(
    (target: 'silo' | 'barn') => {
      let upgraded = false;
      setGameState((prev) => {
        const cost =
          target === 'silo'
            ? 45 + Math.max(0, prev.siloCapacity - 40) * 2
            : 55 + Math.max(0, prev.barnCapacity - 50) * 3;
        if (prev.coins < cost) return prev;
        upgraded = true;
        return applyXpGain(
          {
            ...prev,
            coins: prev.coins - cost,
            siloCapacity: target === 'silo' ? prev.siloCapacity + 15 : prev.siloCapacity,
            barnCapacity: target === 'barn' ? prev.barnCapacity + 15 : prev.barnCapacity,
          },
          10
        );
      });
      if (upgraded) {
        soundEngine.playBuild();
        const pos =
          target === 'silo'
            ? gameState.buildingPositions?.silo ?? DEFAULT_BUILDING_POSITIONS.silo
            : gameState.buildingPositions?.barn ?? DEFAULT_BUILDING_POSITIONS.barn;
        pushBurst(
          pos.gx,
          pos.gy,
          `${target === 'silo' ? 'Silo' : 'Barn'} +15!`,
          '#B2F2BB',
          '#69DB7C',
          16
        );
      } else {
        soundEngine.playError();
      }
    },
    [applyXpGain, gameState.buildingPositions, pushBurst]
  );

  // Buy an item from the Build & Shop Drawer
  const handleBuyShopItem = useCallback(
    (item: ShopItemDefinition) => {
      let boughtCoord: { gx: number; gy: number } | null = null;
      let err: string | null = null;

      setGameState((prev) => {
        if (prev.level < item.unlockLevel) {
          err = `Unlocks at Level ${item.unlockLevel}`;
          return prev;
        }
        if (prev.coins < item.price) {
          err = 'Not enough Coins!';
          return prev;
        }

        const isTileOccupied = (tx: number, ty: number) => {
          if (tx < FARM_MIN_GX || tx > FARM_MAX_GX || ty < FARM_MIN_GY || ty > FARM_MAX_GY) return true;
          if (tx === 7 || tx === 8) return true;
          if (tx === 6 && (ty === 7 || ty === 8)) return true;
          if (Math.hypot(tx - 0.2, ty - 7.6) < 1.35) return true;
          if (prev.plots.some((p) => Math.round(p.gx) === tx && Math.round(p.gy) === ty)) return true;
          if (prev.decors.some((d) => Math.round(d.gx) === tx && Math.round(d.gy) === ty)) return true;
          if ((prev.wildTrees ?? []).some((wt) => Math.round(wt.gx) === tx && Math.round(wt.gy) === ty))
            return true;
          const bPos = prev.buildingPositions ?? DEFAULT_BUILDING_POSITIONS;
          const barnX = Math.round(bPos.barn.gx);
          const barnY = Math.floor(bPos.barn.gy);
          if (tx === barnX && (ty === barnY || ty === barnY + 1)) return true;
          if (tx === Math.round(bPos.silo.gx) && ty === Math.round(bPos.silo.gy)) return true;
          if (tx === Math.round(bPos.bakery.gx) && ty === Math.round(bPos.bakery.gy)) return true;
          if (bPos.feed_mill && tx === Math.round(bPos.feed_mill.gx) && ty === Math.round(bPos.feed_mill.gy))
            return true;
          return false;
        };

        const findFreeFarmTile = (preferred: { gx: number; gy: number }[]) => {
          const fromPreferred = preferred.find((c) => !isTileOccupied(Math.round(c.gx), Math.round(c.gy)));
          if (fromPreferred) return fromPreferred;
          // Prefer starter farmyard first, then expand outward across cleared estate tiles
          for (let ty = 0; ty <= 7; ty++) {
            for (let tx = 0; tx <= 6; tx++) {
              if (!isTileOccupied(tx, ty)) return { gx: tx, gy: ty };
            }
          }
          for (let r = 1; r <= 24; r++) {
            for (let ty = 3 - r; ty <= 4 + r; ty++) {
              for (let tx = 3 - r; tx <= 4 + r; tx++) {
                if (Math.abs(tx - 3) !== r && Math.abs(ty - 4) !== r) continue;
                if (!isTileOccupied(tx, ty)) return { gx: tx, gy: ty };
              }
            }
          }
          return null;
        };

        if (item.kind === 'tool' && item.toolItem === 'saw' && item.toolQty) {
          if (getBarnCount(prev.inventory) + item.toolQty > prev.barnCapacity) {
            err = 'Barn is full! Sell items or increase Barn storage.';
            return prev;
          }
          const barnPos = prev.buildingPositions?.barn ?? DEFAULT_BUILDING_POSITIONS.barn;
          boughtCoord = { gx: barnPos.gx, gy: barnPos.gy };
          return applyXpGain(
            {
              ...prev,
              coins: prev.coins - item.price,
              inventory: {
                ...prev.inventory,
                saw: (prev.inventory.saw ?? 0) + item.toolQty,
              },
            },
            item.xpReward
          );
        }

        if (item.kind === 'plot') {
          const maxPlots = item.maxCount ?? 30;
          if (prev.plots.length >= maxPlots) {
            err = 'All farmland plots built!';
            return prev;
          }
          const coord = findFreeFarmTile(PLOT_SLOT_COORDS);
          if (!coord) {
            err = 'Clear some wild trees with a Saw to make room!';
            return prev;
          }

          boughtCoord = coord;
          return applyXpGain(
            {
              ...prev,
              coins: prev.coins - item.price,
              plots: [
                ...prev.plots,
                {
                  id: `plot_${Date.now()}_${prev.plots.length}`,
                  gx: coord.gx,
                  gy: coord.gy,
                  crop: null,
                  plantedAt: null,
                  growthMs: 0,
                },
              ],
            },
            item.xpReward
          );
        }

        if (item.kind === 'seed' && item.cropType && item.seedQty) {
          if (getSiloCount(prev.inventory) + item.seedQty > prev.siloCapacity) {
            err = 'Silo is full! Expand Silo first.';
            return prev;
          }
          const siloPos = prev.buildingPositions?.silo ?? DEFAULT_BUILDING_POSITIONS.silo;
          boughtCoord = { gx: siloPos.gx, gy: siloPos.gy };
          return applyXpGain(
            {
              ...prev,
              coins: prev.coins - item.price,
              inventory: {
                ...prev.inventory,
                [item.cropType]: prev.inventory[item.cropType] + item.seedQty,
              },
            },
            item.xpReward
          );
        }

        if (item.kind === 'decor' && item.decorType) {
          const ownedCount = prev.decors.filter((d) => d.type === item.decorType).length;
          const spots = DECOR_SPOT_MAP[item.decorType] ?? [];
          const cap = item.maxCount ?? spots.length;
          if (ownedCount >= cap) {
            err = 'Maximum owned!';
            return prev;
          }
          const coord = findFreeFarmTile(spots);
          if (!coord) {
            err = 'Clear some wild trees with a Saw to make room!';
            return prev;
          }
          boughtCoord = coord;
          const t = Date.now();
          return applyXpGain(
            {
              ...prev,
              coins: prev.coins - item.price,
              decors: [
                ...prev.decors,
                {
                  id: `decor_${item.decorType}_${t}`,
                  type: item.decorType,
                  gx: coord.gx,
                  gy: coord.gy,
                  placedAt: t,
                  lastCollectedAt: t - (item.produceCooldownMs ?? 0),
                  chickens: item.decorType === 'chicken_coop' ? [] : undefined,
                },
              ],
            },
            item.xpReward
          );
        }

        if (item.kind === 'animal' && item.animalType === 'chicken') {
          const targetCoop = prev.decors.find(
            (d) => d.type === 'chicken_coop' && (d.chickens?.length ?? 0) < MAX_CHICKENS_PER_COOP
          );
          if (!targetCoop) {
            const hasAnyCoop = prev.decors.some((d) => d.type === 'chicken_coop');
            err = hasAnyCoop
              ? `All Chicken Coops are full (${MAX_CHICKENS_PER_COOP}/${MAX_CHICKENS_PER_COOP})! Build another Coop.`
              : 'Build a Chicken Coop from Animal Homes first!';
            return prev;
          }
          boughtCoord = { gx: targetCoop.gx, gy: targetCoop.gy };
          const t = Date.now();
          const newChicken = {
            id: `chick_${t}_${Math.random().toString(36).slice(2, 6)}`,
            phase: 'hungry' as const,
            stateStartedAt: t,
            productionMs: prev.fastAnimalTimers
              ? CHICKEN_PRODUCTION_FAST_MS
              : CHICKEN_PRODUCTION_STANDARD_MS,
            seed: Math.random(),
          };
          return applyXpGain(
            {
              ...prev,
              coins: prev.coins - item.price,
              decors: prev.decors.map((d) =>
                d.id === targetCoop.id
                  ? { ...d, chickens: [...(d.chickens ?? []), newChicken] }
                  : d
              ),
            },
            item.xpReward
          );
        }

        return prev;
      });

      if (boughtCoord) {
        const bc = boughtCoord as { gx: number; gy: number };
        if (item.animalType === 'chicken') {
          soundEngine.playAnimal('chicken');
        }
        soundEngine.playBuild();
        pushBurst(bc.gx, bc.gy, `${item.name} +${item.xpReward} XP`, '#B2F2BB', '#FFE066', 18);
      } else if (err) {
        soundEngine.playError();
        showToast(err);
      }
    },
    [applyXpGain, pushBurst, showToast]
  );

  // Drop a Chicken dragged from the Shop directly onto a specific Chicken Coop
  const handleDropShopChickenOnCoop = useCallback(
    (coopId: string | null) => {
      if (!coopId) {
        soundEngine.playError();
        showToast('Drop the Chicken onto a placed Chicken Coop!');
        return;
      }
      const chickenShopItem = SHOP_ITEMS.find((it) => it.id === 'animal_chicken');
      const price = chickenShopItem?.price ?? 20;
      const xpReward = chickenShopItem?.xpReward ?? 5;
      const current = gameStateRef.current;
      const targetCoop = current.decors.find((d) => d.id === coopId && d.type === 'chicken_coop');
      if (!targetCoop) {
        soundEngine.playError();
        showToast('Drop the Chicken onto a placed Chicken Coop!');
        return;
      }
      if ((targetCoop.chickens?.length ?? 0) >= MAX_CHICKENS_PER_COOP) {
        soundEngine.playError();
        showToast(`This Chicken Coop is full (${MAX_CHICKENS_PER_COOP}/${MAX_CHICKENS_PER_COOP})!`);
        return;
      }
      if (current.coins < price) {
        soundEngine.playError();
        showToast(`Need ${price} Coins to buy a Chicken!`);
        return;
      }

      const t = Date.now();
      const newChicken = {
        id: `chick_${t}_${Math.random().toString(36).slice(2, 6)}`,
        phase: 'hungry' as const,
        stateStartedAt: t,
        productionMs: current.fastAnimalTimers
          ? CHICKEN_PRODUCTION_FAST_MS
          : CHICKEN_PRODUCTION_STANDARD_MS,
        seed: Math.random(),
      };
      const nextState = applyXpGain(
        {
          ...current,
          coins: current.coins - price,
          decors: current.decors.map((d) =>
            d.id === coopId ? { ...d, chickens: [...(d.chickens ?? []), newChicken] } : d
          ),
        },
        xpReward
      );
      gameStateRef.current = nextState;
      setGameState(nextState);
      soundEngine.playAnimal('chicken');
      soundEngine.playBuild();
      pushBurst(targetCoop.gx, targetCoop.gy, `+1 Chicken  +${xpReward} XP`, '#B2F2BB', '#FFE066', 16);
    },
    [applyXpGain, pushBurst, showToast]
  );

  // Feed a single hungry chicken during a Hay Day Feed Bag swipe (synchronous ref guard prevents over-spend)
  const handleFeedChicken = useCallback(
    (coopId: string, chickenId: string): boolean => {
      const current = gameStateRef.current;
      const coop = current.decors.find((d) => d.id === coopId && d.type === 'chicken_coop');
      if (!coop || !coop.chickens) return false;
      const chicken = coop.chickens.find((c) => c.id === chickenId);
      if (!chicken || chicken.phase !== 'hungry') return false;

      if (current.inventory.chicken_feed <= 0) {
        soundEngine.playError();
        showToast('Out of Chicken Feed! Craft more at the Feed Mill.');
        return false;
      }

      const t = Date.now();
      const productionMs = current.fastAnimalTimers
        ? CHICKEN_PRODUCTION_FAST_MS
        : CHICKEN_PRODUCTION_STANDARD_MS;
      const nextState: GameState = {
        ...current,
        inventory: {
          ...current.inventory,
          chicken_feed: current.inventory.chicken_feed - 1,
        },
        decors: current.decors.map((d) =>
          d.id === coopId
            ? {
                ...d,
                chickens: (d.chickens ?? []).map((c) =>
                  c.id === chickenId
                    ? { ...c, phase: 'eating' as const, stateStartedAt: t, productionMs }
                    : c
                ),
              }
            : d
        ),
      };
      gameStateRef.current = nextState;
      setGameState(nextState);
      return true;
    },
    [showToast]
  );

  // Collect 1 Egg from a ready chicken during a Hay Day Egg Basket swipe (+1 Egg to Barn, +2 XP)
  const handleCollectEgg = useCallback(
    (coopId: string, chickenId: string, _comboIndex: number): boolean => {
      const current = gameStateRef.current;
      const coop = current.decors.find((d) => d.id === coopId && d.type === 'chicken_coop');
      if (!coop || !coop.chickens) return false;
      const chicken = coop.chickens.find((c) => c.id === chickenId);
      if (!chicken || chicken.phase !== 'ready') return false;

      if (getBarnCount(current.inventory) + 1 > current.barnCapacity) {
        soundEngine.playError();
        showToast('Barn is full! Sell items or upgrade your Barn.');
        return false;
      }

      const t = Date.now();
      const nextState = applyXpGain(
        {
          ...current,
          inventory: {
            ...current.inventory,
            egg: current.inventory.egg + 1,
          },
          decors: current.decors.map((d) =>
            d.id === coopId
              ? {
                  ...d,
                  chickens: (d.chickens ?? []).map((c) =>
                    c.id === chickenId
                      ? { ...c, phase: 'hungry' as const, stateStartedAt: t }
                      : c
                  ),
                }
              : d
          ),
        },
        2
      );
      gameStateRef.current = nextState;
      setGameState(nextState);
      return true;
    },
    [applyXpGain, showToast]
  );

  // Collect ready Chicken Feed bags from the Feed Mill into the Barn
  const handleCollectFeedMill = useCallback(() => {
    const current = gameStateRef.current;
    if (current.feedMillReady <= 0) return;
    if (getBarnCount(current.inventory) + current.feedMillReady > current.barnCapacity) {
      soundEngine.playError();
      showToast('Red Barn is full! Sell items or increase Barn storage.');
      return;
    }
    const readyQty = current.feedMillReady;
    const batches = Math.max(1, Math.round(readyQty / CHICKEN_FEED_RECIPE.yieldQty));
    const gainedXp = batches * CHICKEN_FEED_RECIPE.xp;
    const nextState = applyXpGain(
      {
        ...current,
        inventory: {
          ...current.inventory,
          chicken_feed: current.inventory.chicken_feed + readyQty,
        },
        feedMillReady: 0,
      },
      gainedXp
    );
    gameStateRef.current = nextState;
    setGameState(nextState);
    soundEngine.playBakeryCollect();
    const millPos = current.buildingPositions?.feed_mill ?? DEFAULT_BUILDING_POSITIONS.feed_mill;
    pushBurst(millPos.gx, millPos.gy, `+${readyQty} Chicken Feed!`, '#FFE89E', '#FFD43B', 16);
  }, [applyXpGain, pushBurst, showToast]);

  // Tap Feed Mill building: collect ready bags immediately, or open Feed Mill crafting modal
  const handleOpenFeedMill = useCallback(() => {
    soundEngine.playClick();
    if (gameStateRef.current.feedMillReady > 0) {
      handleCollectFeedMill();
    } else {
      setActiveModal('feed_mill');
    }
  }, [handleCollectFeedMill]);

  // Start milling 3 Chicken Feed (2 Wheat + 1 Corn)
  const handleStartFeedMill = useCallback(() => {
    const current = gameStateRef.current;
    if (current.feedMillQueue.length >= 3) {
      soundEngine.playError();
      return;
    }
    const hasIngredients =
      current.inventory.wheat >= CHICKEN_FEED_RECIPE.wheatQty &&
      current.inventory.corn >= CHICKEN_FEED_RECIPE.cornQty;
    if (!hasIngredients) {
      soundEngine.playError();
      showToast('Need 2 Wheat and 1 Corn to mill Chicken Feed!');
      return;
    }
    const nextInv = {
      ...current.inventory,
      wheat: current.inventory.wheat - CHICKEN_FEED_RECIPE.wheatQty,
      corn: current.inventory.corn - CHICKEN_FEED_RECIPE.cornQty,
    };
    const durationMs = current.fastAnimalTimers ? FEED_MILL_FAST_MS : FEED_MILL_STANDARD_MS;
    const nextState: GameState = {
      ...current,
      inventory: nextInv,
      feedMillQueue: [
        ...current.feedMillQueue,
        {
          id: `mill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          startedAt: Date.now(),
          durationMs,
          yieldQty: CHICKEN_FEED_RECIPE.yieldQty,
        },
      ],
    };
    gameStateRef.current = nextState;
    setGameState(nextState);
    soundEngine.playBakeryStart();
    const millPos = current.buildingPositions?.feed_mill ?? DEFAULT_BUILDING_POSITIONS.feed_mill;
    pushBurst(millPos.gx, millPos.gy, 'Milling 3 Feed', '#FFD8A8', '#FF922B', 10);
  }, [pushBurst, showToast]);

  const handleToggleFastTimers = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => {
      const nextFast = !prev.fastAnimalTimers;
      showToast(
        nextFast
          ? 'Timers set to Fast Testing (20s Eggs / 5s Feed)'
          : 'Timers set to Hay Day Standard (20m Eggs / 5m Feed)'
      );
      return { ...prev, fastAnimalTimers: nextFast };
    });
  }, [showToast]);

  // Tap placed animal pen / decor on the farm (Chicken Coops are handled by the canvas floating action bar)
  const handleTapDecor = useCallback(
    (decorId: string) => {
      const decor = gameState.decors.find((d) => d.id === decorId);
      if (!decor || decor.type === 'chicken_coop') return;
      const def = SHOP_ITEMS.find((s) => s.decorType === decor.type);

      if (def?.producesCoins && def.produceCooldownMs) {
        const elapsed = Date.now() - decor.lastCollectedAt;
        if (elapsed >= def.produceCooldownMs) {
          const coins = def.producesCoins;
          setGameState((prev) =>
            applyXpGain(
              {
                ...prev,
                coins: prev.coins + coins,
                decors: prev.decors.map((d) =>
                  d.id === decorId ? { ...d, lastCollectedAt: Date.now() } : d
                ),
              },
              5
            )
          );
          if (decor.type === 'sheep_pen') soundEngine.playAnimal('sheep');
          else soundEngine.playAnimal('cow');
          soundEngine.playCoin();
          pushBurst(decor.gx, decor.gy, `+${coins} Coins  +5 XP`, '#FFE66D', '#FFD43B', 16);
        } else {
          const secs = Math.ceil((def.produceCooldownMs - elapsed) / 1000);
          soundEngine.playClick();
          showToast(`${def.name}: Ready in ${secs}s`);
        }
      }
    },
    [applyXpGain, gameState.decors, pushBurst, showToast]
  );

  // Start sawing a wild forest tree (synchronously deducts 1 Saw via gameStateRef so saws cannot be double-spent)
  const handleStartClearTree = useCallback(
    (treeId: string): boolean => {
      const current = gameStateRef.current;
      const targetTree = (current.wildTrees ?? []).find((t) => t.id === treeId);
      if (!targetTree) return false;

      if ((current.inventory.saw ?? 0) <= 0) {
        soundEngine.playError();
        showToast('Out of Saws! Buy more in the Farm Shop or Roadside Shop.');
        return false;
      }

      const nextState: GameState = {
        ...current,
        inventory: {
          ...current.inventory,
          saw: (current.inventory.saw ?? 0) - 1,
        },
      };
      gameStateRef.current = nextState;
      setGameState(nextState);
      return true;
    },
    [showToast]
  );

  // Permanently clear the wild forest tree once its falling animation completes (+5 XP)
  const handleFinishClearTree = useCallback(
    (treeId: string) => {
      const current = gameStateRef.current;
      const targetTree = (current.wildTrees ?? []).find((t) => t.id === treeId);
      if (!targetTree) return;

      const nextState = applyXpGain(
        {
          ...current,
          wildTrees: (current.wildTrees ?? []).filter((t) => t.id !== treeId),
        },
        TREE_CLEAR_XP
      );
      gameStateRef.current = nextState;
      setGameState(nextState);
      pushBurst(
        targetTree.gx,
        targetTree.gy,
        `+${TREE_CLEAR_XP} XP`,
        '#B2F2BB',
        '#74C64D',
        14
      );
    },
    [applyXpGain, pushBurst]
  );

  // Buy Saws directly from the Roadside Shop Stand
  const handleBuySawFromRoadside = useCallback(
    (qty: number, price: number) => {
      const current = gameStateRef.current;
      if (current.coins < price) {
        soundEngine.playError();
        showToast(`Need ${price} Coins to buy ${qty} ${qty === 1 ? 'Saw' : 'Saws'}!`);
        return;
      }
      if (getBarnCount(current.inventory) + qty > current.barnCapacity) {
        soundEngine.playError();
        showToast('Red Barn is full! Sell items or increase Barn storage.');
        return;
      }
      const nextState = applyXpGain(
        {
          ...current,
          coins: current.coins - price,
          inventory: {
            ...current.inventory,
            saw: (current.inventory.saw ?? 0) + qty,
          },
        },
        qty * 4
      );
      gameStateRef.current = nextState;
      setGameState(nextState);
      soundEngine.playCoin();
      soundEngine.playBuild();
      const barnPos = current.buildingPositions?.barn ?? DEFAULT_BUILDING_POSITIONS.barn;
      pushBurst(barnPos.gx, barnPos.gy, `+${qty} ${qty === 1 ? 'Saw' : 'Saws'}!`, '#FFE66D', '#FFD43B', 14);
    },
    [applyXpGain, pushBurst, showToast]
  );

  // Trigger a flying golden coin arc from a sold Roadside Shop crate up to the HUD Coin Counter
  const spawnFlyingCoins = useCallback((startX: number, startY: number) => {
    const targetRect = coinCounterRef.current?.getBoundingClientRect();
    const targetX = targetRect ? targetRect.left + targetRect.width * 0.35 : window.innerWidth - 160;
    const targetY = targetRect ? targetRect.top + targetRect.height * 0.5 : 32;
    const id = coinBurstSeqRef.current++;
    const coins = Array.from({ length: 7 }, (_, idx) => ({
      offsetX: (Math.random() - 0.5) * 42,
      offsetY: (Math.random() - 0.5) * 28,
      delayMs: idx * 55,
    }));
    setFlyingCoinBursts((prev) => [...prev.slice(-6), { id, startX, startY, targetX, targetY, coins }]);
    window.setTimeout(() => {
      setFlyingCoinBursts((prev) => prev.filter((b) => b.id !== id));
    }, 1150);
  }, []);

  // List an item from Silo/Barn in one of the player's Roadside Shop crates
  const handleListRoadsideItem = useCallback(
    (
      slotIndex: number,
      itemId: ItemId,
      qty: number,
      price: number,
      advertise: boolean
    ): boolean => {
      const current = gameStateRef.current;
      const crates = current.roadsideCrates ?? createInitialRoadsideCrates();
      const targetCrate = crates[slotIndex];
      if (!targetCrate || targetCrate.status !== 'empty' || slotIndex >= current.roadsideUnlockedSlots) {
        return false;
      }
      if (current.inventory[itemId] < qty || qty < 1) {
        soundEngine.playError();
        showToast(`Not enough ${ITEM_NAMES[itemId]} in stock!`);
        return false;
      }

      const t = Date.now();
      const canAdvertise = advertise && t >= current.roadsideFreeAdReadyAt;
      // Advertised crates attract simulated buyers faster (35-60s vs 90-135s) while leaving plenty of time for real friends to buy live!
      const sellDelayMs = canAdvertise
        ? 35000 + Math.random() * 25000
        : 90000 + Math.random() * 45000;

      const nextCrates = crates.map((c, idx) =>
        idx === slotIndex
          ? {
              index: idx,
              status: 'listed' as const,
              itemId,
              qty,
              price,
              advertised: canAdvertise,
              listedAt: t,
              expectedSellAt: t + sellDelayMs,
            }
          : c
      );

      const nextState: GameState = {
        ...current,
        inventory: {
          ...current.inventory,
          [itemId]: current.inventory[itemId] - qty,
        },
        roadsideCrates: nextCrates,
        roadsideFreeAdReadyAt: canAdvertise
          ? t + ROADSIDE_FREE_AD_COOLDOWN_MS
          : current.roadsideFreeAdReadyAt,
      };
      gameStateRef.current = nextState;
      setGameState(nextState);
      soundEngine.playBuild();
      showToast(
        canAdvertise
          ? `Listed ${qty} ${ITEM_NAMES[itemId]} & advertised in The Daily Dirt!`
          : `Listed ${qty} ${ITEM_NAMES[itemId]} for ${price} Coins!`
      );
      return true;
    },
    [showToast]
  );

  // Tap a SOLD crate in player's Roadside Shop to collect Coins with flying coin FX
  const handleCollectSoldCrate = useCallback(
    (slotIndex: number, clientX: number, clientY: number) => {
      const current = gameStateRef.current;
      const crates = current.roadsideCrates ?? createInitialRoadsideCrates();
      const targetCrate = crates[slotIndex];
      if (!targetCrate || targetCrate.status !== 'sold' || !targetCrate.price) return;

      const earned = targetCrate.price;
      const nextCrates = crates.map((c, idx) =>
        idx === slotIndex ? { index: idx, status: 'empty' as const } : c
      );

      const nextState: GameState = {
        ...current,
        coins: current.coins + earned,
        roadsideCrates: nextCrates,
      };
      gameStateRef.current = nextState;
      setGameState(nextState);
      soundEngine.playCashRegister();
      spawnFlyingCoins(clientX, clientY);
      pushBurst(5.85, 7.25, `+${earned} Coins!`, '#FFE66D', '#FFD43B', 16);
    },
    [pushBurst, spawnFlyingCoins]
  );

  // Unlock an additional locked Roadside Shop crate slot using Diamonds
  const handleUnlockRoadsideSlot = useCallback(() => {
    const current = gameStateRef.current;
    if (current.roadsideUnlockedSlots >= ROADSIDE_MAX_SLOTS) return;
    const cost = ROADSIDE_UNLOCK_COSTS[current.roadsideUnlockedSlots] ?? 5;
    if (current.diamonds < cost) {
      soundEngine.playError();
      showToast(`Need ${cost} Diamonds to unlock crate slot #${current.roadsideUnlockedSlots + 1}!`);
      return;
    }
    const nextState: GameState = {
      ...current,
      diamonds: current.diamonds - cost,
      roadsideUnlockedSlots: current.roadsideUnlockedSlots + 1,
    };
    gameStateRef.current = nextState;
    setGameState(nextState);
    soundEngine.playBuild();
    showToast(`Unlocked Roadside Shop Crate #${nextState.roadsideUnlockedSlots}!`);
  }, [showToast]);

  // Smoothly travel to a Friend's (real saved Farm ID or simulated neighbor) or Newspaper Seller's custom-built farm
  const handleVisitFarm = useCallback(
    async (profile: FriendFarmProfile, openShopOnArrival = false) => {
      soundEngine.unlockAndStartMusic();
      soundEngine.playVisitFarm();
      setVisitTransitioning(true);
      setFriendsDrawerOpen(false);
      setToolMode('inspect');
      setActiveModal('none');

      // Fetch freshest snapshot directly from Firebase RTDB (6s timeout) if visiting a real saved Farm ID
      let liveFriend = friendsRef.current.find((f) => f.id === profile.id) ?? profile;
      let hadNetworkWarning = false;
      if (profile.isRealPlayer && profile.farmId) {
        try {
          const res = await cloudStorage.fetchFarmWithStatus(profile.farmId);
          if (res.account) {
            liveFriend = accountToFriendProfile(res.account);
          } else if (res.error === 'timeout' || res.error === 'network') {
            hadNetworkWarning = true;
          }
        } catch {
          hadNetworkWarning = true;
        }
      }

      window.setTimeout(() => {
        setVisitingFarm(liveFriend);
        setCameraFocusSeq((s) => s + 1);
        setVisitTransitioning(false);
        if (openShopOnArrival) {
          setActiveModal('roadside_shop');
          if (hadNetworkWarning) {
            showToast('Connection error — showing cached farm.');
          }
        } else if (hadNetworkWarning) {
          showToast('Connection error — showing cached farm.');
        } else {
          showToast(`Welcome to ${liveFriend.name}! Tap their Roadside Shop to browse.`);
        }
      }, 170);
    },
    [showToast]
  );

  // Immediately return from a friend's farm back to the player's own farmstead
  const handleReturnHome = useCallback(() => {
    soundEngine.playVisitFarm();
    setVisitTransitioning(true);
    setActiveModal('none');
    setFriendsDrawerOpen(false);
    window.setTimeout(() => {
      setVisitingFarm(null);
      setCameraFocusSeq((s) => s + 1);
      setVisitTransitioning(false);
      showToast('Welcome back to your farm!');
    }, 150);
  }, [showToast]);

  // Buy an item from a Friend's or Daily Dirt Seller's Roadside Shop crate
  // Supports REAL-TIME atomic purchasing for real player Farm IDs!
  const handleBuyVisitorCrate = useCallback(
    async (slotIndex: number) => {
      const targetFarm = visitingFarmRef.current;
      if (!targetFarm) return;
      const targetCrate = targetFarm.shopCrates[slotIndex];
      if (!targetCrate || targetCrate.status !== 'listed' || !targetCrate.itemId || !targetCrate.qty || !targetCrate.price) {
        return;
      }

      const current = gameStateRef.current;
      const { itemId, qty, price } = targetCrate;
      if (current.coins < price) {
        soundEngine.playError();
        showToast(`Need ${price} Coins to buy ${qty} ${ITEM_NAMES[itemId]}!`);
        return;
      }

      if (isSiloItem(itemId)) {
        if (getSiloCount(current.inventory) + qty > current.siloCapacity) {
          soundEngine.playError();
          showToast('Your Grain Silo is full! Sell or use crops first.');
          return;
        }
      } else {
        if (getBarnCount(current.inventory) + qty > current.barnCapacity) {
          soundEngine.playError();
          showToast('Your Red Barn is full! Sell items or increase Barn storage.');
          return;
        }
      }

      // Real Player Farm ID -> Atomic cross-device RTDB purchase updating BOTH seller & buyer nodes!
      if (targetFarm.isRealPlayer && targetFarm.farmId) {
        const nextBuyerState: GameState = {
          ...current,
          coins: current.coins - price,
          inventory: {
            ...current.inventory,
            [itemId]: current.inventory[itemId] + qty,
          },
        };
        const updatedBuyerAccount: SavedFarmAccount = {
          ...accountMetaRef.current,
          updatedAt: Date.now(),
          state: nextBuyerState,
        };

        let result;
        try {
          result = await cloudStorage.purchaseCrate(targetFarm.farmId, slotIndex, {
            buyerFarmId: accountMetaRef.current.farmId,
            buyerName: accountMetaRef.current.farmName,
            updatedBuyerAccount,
          });
        } catch {
          soundEngine.playError();
          showToast('Connection error, please try again.');
          return;
        }

        if (!result.ok || !result.updatedSeller) {
          soundEngine.playError();
          if (result.reason === 'timeout' || result.reason === 'network') {
            showToast('Connection error, please try again.');
          } else if (result.reason === 'already_sold') {
            showToast('Oops! Another farmer just bought that crate.');
          } else {
            showToast('Could not complete purchase right now.');
          }
          try {
            const refreshed = await cloudStorage.getFarm(targetFarm.farmId);
            if (refreshed) {
              setVisitingFarm(accountToFriendProfile(refreshed));
            }
          } catch {
            // Ignore secondary refresh error
          }
          return;
        }

        // Atomic RTDB update already persisted the buyer node; suppress duplicate follow-up write
        suppressSaveRef.current = true;
        gameStateRef.current = nextBuyerState;
        setGameState(nextBuyerState);

        const updatedProfile = accountToFriendProfile(result.updatedSeller);
        setVisitingFarm(updatedProfile);
        setRealFriends((prev) =>
          prev.map((f) => (f.farmId === updatedProfile.farmId ? updatedProfile : f))
        );
        setNewspaperListings((prev) =>
          prev.map((ad) =>
            ad.sellerId === updatedProfile.id
              ? { ...ad, shopCrates: updatedProfile.shopCrates, farmProfile: updatedProfile }
              : ad
          )
        );
        soundEngine.playCashRegister();
        showToast(`Bought ${qty} ${ITEM_NAMES[itemId]} from ${updatedProfile.name} (${updatedProfile.farmId})!`);
        return;
      }

      // Simulated Neighbor / Greg Farm purchase
      const nextState: GameState = {
        ...current,
        coins: current.coins - price,
        inventory: {
          ...current.inventory,
          [itemId]: current.inventory[itemId] + qty,
        },
      };
      gameStateRef.current = nextState;
      setGameState(nextState);

      const updatedCrates = targetFarm.shopCrates.map((c, idx) =>
        idx === slotIndex
          ? { ...c, status: 'sold' as const, buyerName: accountMetaRef.current.farmName, soldAt: Date.now() }
          : c
      );
      const updatedProfile: FriendFarmProfile = {
        ...targetFarm,
        shopCrates: updatedCrates,
      };
      setVisitingFarm(updatedProfile);

      setSimulatedFriends((prev) =>
        prev.map((f) => (f.id === targetFarm.id ? { ...f, shopCrates: updatedCrates } : f))
      );
      setNewspaperListings((prev) =>
        prev.map((ad) =>
          ad.sellerId === targetFarm.id
            ? {
                ...ad,
                shopCrates: updatedCrates,
                farmProfile: { ...ad.farmProfile, shopCrates: updatedCrates },
              }
            : ad
        )
      );

      soundEngine.playCashRegister();
      showToast(`Bought ${qty} ${ITEM_NAMES[itemId]} from ${targetFarm.name}!`);
    },
    [showToast]
  );

  // Help a friend who has a Help Needed badge on their farm (+15 XP)
  const handleHelpVisitingFriend = useCallback(() => {
    if (!visitingFarm || !visitingFarm.needsHelp) return;
    const friendName = visitingFarm.name;
    const friendId = visitingFarm.id;
    setVisitingFarm((prev) => (prev ? { ...prev, needsHelp: false, helpedAt: Date.now() } : null));
    setSimulatedFriends((prev) =>
      prev.map((f) => (f.id === friendId ? { ...f, needsHelp: false, helpedAt: Date.now() } : f))
    );
    setGameState((prev) => applyXpGain(prev, 15));
    soundEngine.playHarvest(3);
    showToast(`Helped ${friendName}! Earned +15 XP!`);
  }, [applyXpGain, showToast, visitingFarm]);

  // Open Daily Dirt Newspaper, refresh live real player listings & clear Mailbox bounce flag
  const handleOpenNewspaper = useCallback(() => {
    soundEngine.unlockAndStartMusic();
    soundEngine.playNewspaperOpen();
    setHasNewNewspaper(false);
    setActiveModal('newspaper');
    void refreshNewspaperEdition(false, false);
  }, [refreshNewspaperEdition]);

  // Manual Refresh button in The Daily Dirt Newspaper
  const handleManualRefreshNewspaper = useCallback(() => {
    soundEngine.playNewspaperOpen();
    setHasNewNewspaper(false);
    void refreshNewspaperEdition(true, false).then(() => {
      showToast(`Fresh Daily Dirt Edition #${newspaperEditionRef.current} delivered!`);
    });
  }, [refreshNewspaperEdition, showToast]);

  // Search & Add a real friend by their unique Farm ID (e.g. FD-8392)
  const handleSearchAddFriend = useCallback(
    async (rawFarmId: string): Promise<{ ok: boolean; message: string }> => {
      const normalized = normalizeFarmId(rawFarmId);
      if (!isValidFarmId(normalized)) {
        soundEngine.playError();
        return { ok: false, message: 'Enter a valid Farm ID like FD-8392.' };
      }
      if (normalized === accountMetaRef.current.farmId) {
        soundEngine.playError();
        return { ok: false, message: "That's your own Farm ID! Share it with friends to visit you." };
      }

      try {
        const res = await cloudStorage.fetchFarmWithStatus(normalized);
        if (res.error === 'timeout' || res.error === 'network') {
          soundEngine.playError();
          showToast('Connection error, please try again.');
          return { ok: false, message: 'Connection error, please try again.' };
        }
        const found = res.account;
        if (!found) {
          soundEngine.playError();
          const msg = `Farm ID ${normalized} not found in cloud.`;
          showToast(msg);
          return { ok: false, message: msg };
        }

        const profile = accountToFriendProfile(found);
        const alreadyFriend = accountMetaRef.current.friendIds.includes(found.farmId);
        if (!alreadyFriend) {
          const nextFriendIds = [found.farmId, ...accountMetaRef.current.friendIds];
          setAccountMeta((prev) => ({ ...prev, friendIds: nextFriendIds }));
        }
        setRealFriends((prev) => {
          const without = prev.filter((f) => f.farmId !== found.farmId);
          return [profile, ...without];
        });
        soundEngine.playBuild();
        return {
          ok: true,
          message: alreadyFriend
            ? `Refreshed ${found.farmName} (${found.farmId})! Click Visit Farm to explore.`
            : `Added ${found.farmName} (${found.farmId}) to your Friends!`,
        };
      } catch {
        soundEngine.playError();
        showToast('Connection error, please try again.');
        return { ok: false, message: 'Connection error, please try again.' };
      }
    },
    [showToast]
  );

  // Switch / Login into an existing saved Farm ID (from Settings or Title/Loading screen)
  const handleLoginFarmId = useCallback(
    async (rawFarmId: string): Promise<{ ok: boolean; message: string }> => {
      const normalized = normalizeFarmId(rawFarmId);
      if (!isValidFarmId(normalized)) {
        soundEngine.playError();
        return { ok: false, message: 'Enter a valid Farm ID (e.g. FD-1049).' };
      }
      if (normalized === accountMetaRef.current.farmId) {
        return { ok: true, message: `Already logged into ${normalized}.` };
      }

      try {
        const res = await cloudStorage.fetchFarmWithStatus(normalized);
        if (res.error === 'timeout' || res.error === 'network') {
          soundEngine.playError();
          showToast('Connection error, please try again.');
          return { ok: false, message: 'Connection error, please try again.' };
        }
        const found = res.account;
        if (!found) {
          soundEngine.playError();
          const msg = `Farm ID ${normalized} not found in cloud.`;
          showToast(msg);
          return { ok: false, message: msg };
        }

        // Persist current farm one last time before switching session
        void cloudStorage.saveFarm({
          ...accountMetaRef.current,
          updatedAt: Date.now(),
          state: gameStateRef.current,
        });

        setSessionFarmId(found.farmId);
        suppressSaveRef.current = true;
        const nextMeta: ActiveAccountMeta = {
          farmId: found.farmId,
          farmName: found.farmName,
          avatarColor: found.avatarColor,
          avatarInitials: found.avatarInitials,
          friendIds: found.friendIds,
          createdAt: found.createdAt,
        };
        accountMetaRef.current = nextMeta;
        setAccountMeta(nextMeta);
        gameStateRef.current = found.state;
        setGameState(found.state);
        setVisitingFarm(null);
        setToolMode('inspect');
        setCameraFocusSeq((s) => s + 1);
        void refreshRealFriends(found.friendIds);
        void refreshNewspaperEdition(false, false);

        soundEngine.playVisitFarm();
        showToast(`Loaded ${found.farmName} (${found.farmId}) · Lv.${found.state.level}!`);
        return { ok: true, message: `Loaded ${found.farmName} (${found.farmId})!` };
      } catch {
        soundEngine.playError();
        showToast('Connection error, please try again.');
        return { ok: false, message: 'Connection error, please try again.' };
      }
    },
    [refreshNewspaperEdition, refreshRealFriends, showToast]
  );

  // Create a brand-new Farm Account with a fresh Farm ID while keeping previous farms saved
  const handleCreateNewFarmAccount = useCallback(async () => {
    soundEngine.playBuild();
    await cloudStorage.saveFarm({
      ...accountMetaRef.current,
      updatedAt: Date.now(),
      state: gameStateRef.current,
    });
    const allFarms = await cloudStorage.listAllFarms();
    const existingIds = new Set(allFarms.map((f) => f.farmId));
    const fresh = createFreshFarmAccount(existingIds);
    setSessionFarmId(fresh.farmId);
    const nextMeta: ActiveAccountMeta = {
      farmId: fresh.farmId,
      farmName: fresh.farmName,
      avatarColor: fresh.avatarColor,
      avatarInitials: fresh.avatarInitials,
      friendIds: [],
      createdAt: fresh.createdAt,
    };
    accountMetaRef.current = nextMeta;
    setAccountMeta(nextMeta);
    gameStateRef.current = fresh.state;
    setGameState(fresh.state);
    setRealFriends([]);
    setVisitingFarm(null);
    setActiveModal('none');
    setToolMode('inspect');
    setCameraFocusSeq((s) => s + 1);
    await cloudStorage.saveFarm(fresh);
    await refreshNewspaperEdition(false, false);
    showToast(`Started new farm ${fresh.farmName} (${fresh.farmId})!`);
  }, [refreshNewspaperEdition, showToast]);

  // Rename the active farm account
  const handleUpdateFarmName = useCallback(
    (nextName: string) => {
      const cleaned = nextName.trim();
      if (!cleaned) return;
      const avatar = computeAvatarMeta(cleaned, accountMetaRef.current.farmId);
      setAccountMeta((prev) => ({
        ...prev,
        farmName: cleaned,
        avatarColor: avatar.avatarColor,
        avatarInitials: avatar.avatarInitials,
      }));
      soundEngine.playClick();
      showToast(`Farm renamed to "${cleaned}"!`);
    },
    [showToast]
  );

  const handleToggleMusic = useCallback(() => {
    soundEngine.unlockAndStartMusic();
    setMusicOn((prev) => {
      const next = !prev;
      soundEngine.setMusicEnabled(next);
      return next;
    });
  }, []);

  const handleToggleSfx = useCallback(() => {
    soundEngine.unlockAndStartMusic();
    setSfxOn((prev) => {
      const next = !prev;
      soundEngine.setSfxEnabled(next);
      return next;
    });
  }, []);

  const handleResetFarm = useCallback(() => {
    soundEngine.playClick();
    const fresh = createInitialGameState();
    setGameState(fresh);
    setActiveModal('none');
    setToolMode('inspect');
    showToast('Started a fresh new Farm Day!');
  }, [showToast]);

  // Derived HUD metrics
  const readyOrderCount = useMemo(
    () =>
      gameState.orders.filter((order) =>
        order.items.every((req) => gameState.inventory[req.itemId] >= req.qty)
      ).length,
    [gameState.orders, gameState.inventory]
  );

  const ripePlotCount = useMemo(
    () =>
      gameState.plots.filter(
        (p) => p.crop !== null && p.plantedAt !== null && now - p.plantedAt >= p.growthMs
      ).length,
    [gameState.plots, now]
  );

  const soldRoadsideCount = useMemo(
    () => (gameState.roadsideCrates ?? []).filter((c) => c.status === 'sold').length,
    [gameState.roadsideCrates]
  );

  const activeFriendsShopCount = useMemo(
    () => friends.filter((f) => f.shopCrates.some((c) => c.status === 'listed')).length,
    [friends]
  );

  const visitingCanvasMeta = useMemo(() => {
    if (!visitingFarm) return null;
    return {
      id: visitingFarm.id,
      name: visitingFarm.name,
      level: visitingFarm.level,
      activeShopCount: visitingFarm.shopCrates.filter((c) => c.status === 'listed').length,
      needsHelp: visitingFarm.needsHelp,
    };
  }, [visitingFarm]);

  const xpNeeded = xpNeededForLevel(gameState.level);
  const xpPct = Math.min(100, (gameState.xp / xpNeeded) * 100);
  const combinedLoadProgress = preloadRatio * 0.9 + (farmCanvasReady ? 0.1 : 0);
  const isFarmFullyPreloaded = assetsReady && farmCanvasReady;

  return (
    <main className="relative w-full h-[100dvh] overflow-hidden select-none bg-[#6CC947]">
      {/* Pre-mount & warm the live 2.5D isometric farm underneath the loading screen once sprites are decoded */}
      {(assetsReady || screen === 'playing') && (
        <div
          className={`relative w-full h-full ${
            screen === 'loading' ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          {/* 2.5D Isometric Interactive Farm World (Own Farm OR Visited Friend's Farm) */}
          <IsometricFarmCanvas
            gameState={visitingFarm ? visitingFarm.farmState : gameState}
            toolMode={visitingFarm ? 'inspect' : toolMode}
            readyOrderCount={readyOrderCount}
            soldRoadsideCount={soldRoadsideCount}
            hasNewNewspaper={hasNewNewspaper}
            visitingFriend={visitingCanvasMeta}
            cameraFocusSeq={cameraFocusSeq}
            truckDeliverySeq={truckDeliverySeq}
            burstEvents={burstEvents}
            draggingShopChicken={visitingFarm ? null : draggingShopChicken}
            pendingShopChickenDrop={visitingFarm ? null : pendingShopChickenDrop}
            onDropShopChickenOnCoop={handleDropShopChickenOnCoop}
            onPlantPlot={handlePlantPlot}
            onHarvestPlot={handleHarvestPlot}
            onSpeedUpPlot={handleSpeedUpPlot}
            onMoveBuilding={handleMoveBuilding}
            onMovePlot={handleMovePlot}
            onMoveDecor={handleMoveDecor}
            onPaintBarn={handlePaintBarn}
            onPaintSilo={handlePaintSilo}
            onOpenBarn={() => {
              soundEngine.playClick();
              setActiveModal('barn');
            }}
            onOpenSilo={() => {
              soundEngine.playClick();
              setActiveModal('silo');
            }}
            onOpenBakery={handleOpenBakery}
            onOpenFeedMill={handleOpenFeedMill}
            onOpenOrders={() => {
              soundEngine.playClick();
              setActiveModal('orders');
            }}
            onOpenRoadsideShop={() => {
              soundEngine.unlockAndStartMusic();
              soundEngine.playClick();
              setActiveModal('roadside_shop');
            }}
            onOpenNewspaper={handleOpenNewspaper}
            onHelpFriend={handleHelpVisitingFriend}
            onOpenShopAnimals={() => {
              soundEngine.playClick();
              setShopInitialCategory('animals');
              setActiveModal('shop');
            }}
            onOpenShopLand={() => {
              soundEngine.playClick();
              setShopInitialCategory('land');
              setActiveModal('shop');
            }}
            onFeedChicken={handleFeedChicken}
            onCollectEgg={handleCollectEgg}
            onStartClearTree={handleStartClearTree}
            onFinishClearTree={handleFinishClearTree}
            onTapDecor={handleTapDecor}
            onFirstInteract={handleFirstInteract}
            onCanvasReady={handleCanvasReady}
          />

          {/* Smooth camera travel veil when hopping between Home and Friends' Farms */}
          <div
            className={`pointer-events-none fixed inset-0 z-30 bg-[#FFF7DC] transition-opacity duration-200 ${
              visitTransitioning ? 'opacity-70' : 'opacity-0'
            }`}
          />

      {/* ==================== CLEAN LOW-OCCLUSION MOBILE HUD ==================== */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3.5">
        {/* TOP HUD BAR: Level/XP (Left) & Coin Balance + Audio/Settings (Right) */}
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Level Star + XP Progress Meter */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0 drop-shadow-[0_3px_4px_rgba(14,55,95,0.45)] z-10">
              <StarLevelIcon className="w-11 h-11" />
              <span className="absolute font-display text-[16px] font-bold text-white text-outline-dark tabular-nums">
                {gameState.level}
              </span>
            </div>

            <div className="-ml-3 pl-4 pr-3 py-1 rounded-r-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] shadow-[0_4px_10px_rgba(32,16,4,0.3)] min-w-[134px] sm:min-w-[164px]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-[#5C2E0B] leading-none mb-1">
                <span>Level {gameState.level}</span>
                <span className="tabular-nums text-[#8A5622]">
                  {gameState.xp}/{xpNeeded} XP
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#DFC797] border border-[#9E6E32] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#5AD4FF] to-[#1D9BF0] transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Top-Center: Visiting Friend Farm Banner (only visible when visiting another farm) */}
          {visitingFarm && (
            <div className="pointer-events-auto hidden md:flex items-center gap-2.5 rounded-2xl bg-[#FFF6DC]/95 border-[3px] border-[#784214] px-3.5 py-1.5 shadow-[0_6px_16px_rgba(32,16,4,0.38)]">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 leading-tight">
                  <span className="font-display text-[15px] font-bold text-[#4E2609] truncate">
                    {visitingFarm.name}
                  </span>
                  <span className="text-[11px] font-extrabold text-[#8A5622] tabular-nums">
                    Lv.{visitingFarm.level}
                  </span>
                </div>
                <div className="text-[10.5px] font-bold text-[#7D4D1D] truncate">
                  Exploring neighbor&apos;s farmstead
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveModal('roadside_shop');
                }}
                className="game-btn flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-2 border-[#8A5205] text-[#4E2402] text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer"
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Shop ({visitingFarm.shopCrates.filter((c) => c.status === 'listed').length})
                </span>
              </button>

              {visitingFarm.needsHelp && (
                <button
                  type="button"
                  onClick={handleHelpVisitingFriend}
                  className="game-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-2 border-[#195E10] text-white text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Help (+15 XP)</span>
                </button>
              )}
            </div>
          )}

          {/* Top-Right: Coin & Diamond Balances + Audio + Settings */}
          <div className="pointer-events-auto flex items-center gap-2">
            {/* Coin Counter */}
            <div
              ref={coinCounterRef}
              className="flex items-center gap-1.5 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] px-2.5 py-1 shadow-[0_4px_10px_rgba(32,16,4,0.3)]"
            >
              <CoinIcon className="w-6 h-6 shrink-0" />
              <span className="font-display text-[17px] font-bold text-[#5A2B07] tabular-nums pr-0.5">
                {gameState.coins}
              </span>
            </div>

            {/* Diamond Counter */}
            <div className="flex items-center gap-1.5 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] px-2.5 py-1 shadow-[0_4px_10px_rgba(32,16,4,0.3)]">
              <DiamondIcon className="w-6 h-6 shrink-0" />
              <span className="font-display text-[17px] font-bold text-[#5A2B07] tabular-nums pr-0.5">
                {gameState.diamonds}
              </span>
            </div>

            {/* Cheerful Music Quick Toggle */}
            <button
              type="button"
              onClick={handleToggleMusic}
              aria-label={musicOn ? 'Mute background music' : 'Play background music'}
              title={musicOn ? 'Music On' : 'Music Off'}
              className={`game-btn w-10 h-10 rounded-2xl border-[2.5px] flex items-center justify-center shadow-[0_4px_10px_rgba(32,16,4,0.28)] cursor-pointer ${
                musicOn
                  ? 'bg-[#FFF8E2]/95 border-[#784214] text-[#2F8F2B]'
                  : 'bg-[#E5D7B9]/95 border-[#784214] text-[#8F7454]'
              }`}
            >
              {musicOn ? <Music className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>

            {/* SFX Quick Toggle */}
            <button
              type="button"
              onClick={handleToggleSfx}
              aria-label={sfxOn ? 'Mute sound effects' : 'Enable sound effects'}
              title={sfxOn ? 'SFX On' : 'SFX Off'}
              className={`game-btn hidden sm:flex w-10 h-10 rounded-2xl border-[2.5px] items-center justify-center shadow-[0_4px_10px_rgba(32,16,4,0.28)] cursor-pointer ${
                sfxOn
                  ? 'bg-[#FFF8E2]/95 border-[#784214] text-[#C86D14]'
                  : 'bg-[#E5D7B9]/95 border-[#784214] text-[#8F7454]'
              }`}
            >
              {sfxOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>

            {/* Settings / Guide */}
            <button
              type="button"
              onClick={() => {
                soundEngine.unlockAndStartMusic();
                soundEngine.playClick();
                setActiveModal('menu');
              }}
              aria-label="Open farm settings and guide"
              className="game-btn w-10 h-10 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] text-[#6E3B12] flex items-center justify-center shadow-[0_4px_10px_rgba(32,16,4,0.28)] cursor-pointer"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Soft non-blocking Toast Notice */}
        {toast && (
          <div className="self-center rounded-2xl bg-[#4E2609]/92 border-2 border-[#E6B35A] px-4 py-1.5 text-[13px] font-extrabold text-[#FFF7DA] shadow-lg">
            {toast}
          </div>
        )}

        {/* BOTTOM DOCK: Build/Shop OR Return Home (Left), Farming Tools (Center), Shortcuts + Friends (Right) */}
        {activeModal !== 'shop' && !friendsDrawerOpen && (
          <div className="flex items-end justify-between gap-2">
            {/* Bottom-Left: Prominent Return Home Button when Visiting a Friend, OR Farm Shop Button at Home */}
            {visitingFarm ? (
              <button
                type="button"
                onClick={handleReturnHome}
                className="pointer-events-auto game-btn flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-[3px] border-[#185B0F] text-white shadow-[0_8px_18px_rgba(16,48,12,0.48)] cursor-pointer whitespace-nowrap"
              >
                <Home className="w-5 h-5 stroke-[2.6] shrink-0" />
                <span className="font-display text-[15px] sm:text-[16px] font-bold text-outline-dark">
                  Return Home
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlockAndStartMusic();
                  soundEngine.playClick();
                  setShopInitialCategory('land');
                  setActiveModal('shop');
                }}
                aria-label="Open Farm Shop"
                title="Farm Shop"
                className="pointer-events-auto game-btn flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
              >
                <ShopIcon className="w-full h-full" />
              </button>
            )}

            {/* Bottom-Center: Quick Farming Toolbar (Home) OR Visiting Quick Shop Card (Mobile) */}
            {visitingFarm ? (
              <div className="pointer-events-auto flex md:hidden items-center gap-1.5 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] px-2.5 py-1.5 shadow-[0_6px_14px_rgba(32,16,4,0.35)]">
                <span className="font-display text-[13px] font-bold text-[#4E2609] truncate max-w-[110px]">
                  {visitingFarm.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setActiveModal('roadside_shop');
                  }}
                  className="game-btn px-2 py-1 rounded-lg bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border border-[#8A5205] text-[#4E2402] text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                >
                  Shop
                </button>
              </div>
            ) : (
              <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl bg-[#FFF8E2]/95 border-[3px] border-[#784214] p-1 shadow-[0_6px_14px_rgba(32,16,4,0.35)]">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setToolMode('inspect');
                  }}
                  title="Tap buildings or pan camera"
                  className={`game-btn flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[12px] font-extrabold whitespace-nowrap cursor-pointer ${
                    toolMode === 'inspect'
                      ? 'bg-[#C87B35] text-white shadow-inner'
                      : 'text-[#6A3A12] hover:bg-[#F5E6C2]'
                  }`}
                >
                  <Hand className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">Explore</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setToolMode((m) => (m === 'plant_wheat' ? 'inspect' : 'plant_wheat'));
                  }}
                  title="Tap or swipe soil plots to plant Wheat"
                  className={`game-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-extrabold whitespace-nowrap cursor-pointer ${
                    toolMode === 'plant_wheat'
                      ? 'bg-[#F2B520] text-[#4A2403] shadow-inner'
                      : 'text-[#6A3A12] hover:bg-[#F5E6C2]'
                  }`}
                >
                  <WheatIcon className="w-5 h-5 shrink-0" />
                  <span className="tabular-nums">{gameState.inventory.wheat}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setToolMode((m) => (m === 'plant_corn' ? 'inspect' : 'plant_corn'));
                  }}
                  title="Tap or swipe soil plots to plant Corn"
                  className={`game-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-extrabold whitespace-nowrap cursor-pointer ${
                    toolMode === 'plant_corn'
                      ? 'bg-[#69C73C] text-white shadow-inner'
                      : 'text-[#6A3A12] hover:bg-[#F5E6C2]'
                  }`}
                >
                  <CornIcon className="w-5 h-5 shrink-0" />
                  <span className="tabular-nums">{gameState.inventory.corn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setToolMode((m) => (m === 'harvest' ? 'inspect' : 'harvest'));
                  }}
                  title="Swipe across ripe crops to harvest"
                  className={`game-btn relative flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-extrabold whitespace-nowrap cursor-pointer ${
                    toolMode === 'harvest'
                      ? 'bg-[#2B9348] text-white shadow-inner'
                      : 'text-[#6A3A12] hover:bg-[#F5E6C2]'
                  }`}
                >
                  <ScytheIcon className="w-5 h-5 shrink-0" />
                  <span className="hidden sm:inline">Harvest</span>
                  {ripePlotCount > 0 && (
                    <span className="ml-0.5 text-[11px] font-black text-[#D9480F] bg-[#FFF3BF] rounded-md px-1 tabular-nums">
                      {ripePlotCount}
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Bottom-Right: Building Shortcuts + Roadside Shop + Daily Dirt + Friends Ribbon Button */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              {!visitingFarm && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      if (!gameState.barnPainted) {
                        showToast('Tap your Barn on the farm to paint it first!');
                        return;
                      }
                      setActiveModal('barn');
                    }}
                    aria-label="Open Red Barn Storage"
                    title="Red Barn"
                    className="game-btn hidden sm:flex w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
                  >
                    <BarnIcon className="w-7 h-7" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      if (!gameState.siloPainted) {
                        showToast('Tap your Silo on the farm to paint it first!');
                        return;
                      }
                      setActiveModal('silo');
                    }}
                    aria-label="Open Grain Silo Storage"
                    title="Grain Silo"
                    className="game-btn hidden sm:flex w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
                  >
                    <SiloIcon className="w-7 h-7" />
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenBakery}
                    aria-label="Open Country Bakery"
                    title="Country Bakery"
                    className="game-btn relative hidden md:flex w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
                  >
                    <BakeryIcon className="w-7 h-7" />
                    {gameState.bakeryReady.length > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#F08C00] border-2 border-white text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                        {gameState.bakeryReady.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenFeedMill}
                    aria-label="Open Feed Mill"
                    title="Feed Mill"
                    className="game-btn relative hidden md:flex w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
                  >
                    <FeedMillIcon className="w-7 h-7" />
                    {gameState.feedMillReady > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#F08C00] border-2 border-white text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                        {gameState.feedMillReady}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setActiveModal('orders');
                    }}
                    aria-label="Open Truck Order Board"
                    title="Truck Order Board"
                    className="game-btn relative w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] flex items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
                  >
                    <OrderBoardIcon className="w-7 h-7" />
                    {readyOrderCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#2FB344] border-2 border-white text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                        {readyOrderCount}
                      </span>
                    )}
                  </button>
                </>
              )}

              {/* Roadside Shop Quick Shortcut */}
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlockAndStartMusic();
                  soundEngine.playClick();
                  setActiveModal('roadside_shop');
                }}
                aria-label="Open Roadside Shop"
                title={visitingFarm ? `${visitingFarm.name}'s Roadside Shop` : 'My Roadside Shop'}
                className="game-btn relative w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] flex items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
              >
                <RoadsideShopIcon className="w-8 h-8" />
                {!visitingFarm && soldRoadsideCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#F59F00] border-2 border-white text-[#4A2202] text-[10px] font-black flex items-center justify-center tabular-nums">
                    {soldRoadsideCount}
                  </span>
                )}
              </button>

              {/* Daily Dirt Newspaper Quick Shortcut */}
              <button
                type="button"
                onClick={handleOpenNewspaper}
                aria-label="Open The Daily Dirt Newspaper"
                title="The Daily Dirt Newspaper"
                className="game-btn relative w-11 h-11 rounded-2xl bg-[#FFF8E2]/95 border-[2.5px] border-[#784214] flex items-center justify-center shadow-[0_5px_12px_rgba(32,16,4,0.34)] cursor-pointer"
              >
                <NewspaperMailboxIcon className="w-8 h-8" />
                {hasNewNewspaper && (
                  <span className="absolute -top-1.5 -right-1.5 px-1 h-4 rounded-full bg-[#E03131] border-2 border-white text-white text-[8.5px] font-black flex items-center justify-center">
                    NEW
                  </span>
                )}
              </button>

              {/* Friends Ribbon Drawer Button */}
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlockAndStartMusic();
                  soundEngine.playClick();
                  setFriendsDrawerOpen(true);
                }}
                aria-label="Open Friends Bar"
                title="Friends · Visit Farms"
                className="game-btn relative flex items-center gap-1.5 h-11 px-3 rounded-2xl bg-gradient-to-b from-[#FFE66D] to-[#F2AC18] border-[2.5px] border-[#784214] text-[#4E2402] shadow-[0_5px_12px_rgba(32,16,4,0.38)] cursor-pointer whitespace-nowrap"
              >
                <Users className="w-5 h-5 stroke-[2.6] shrink-0" />
                <span className="hidden sm:inline font-display text-[13.5px] font-bold">
                  Friends
                </span>
                {activeFriendsShopCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#2FB344] border-2 border-white text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                    {activeFriendsShopCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ==================== INTERACTIVE GAME MODALS & SHOP DRAWER ==================== */}
      {activeModal === 'barn' && (
        <BarnStorageModal
          state={gameState}
          onSellItem={handleSellItem}
          onUpgradeStorage={handleUpgradeStorage}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'silo' && (
        <SiloStorageModal
          state={gameState}
          onSellItem={handleSellItem}
          onUpgradeStorage={handleUpgradeStorage}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'bakery' && (
        <BakeryModal
          state={gameState}
          now={now}
          onStartBake={handleStartBake}
          onCollectBakery={handleCollectBakery}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'feed_mill' && (
        <FeedMillModal
          state={gameState}
          now={now}
          onStartMill={handleStartFeedMill}
          onCollectMill={handleCollectFeedMill}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'orders' && (
        <OrderBoardModal
          state={gameState}
          onFulfillOrder={handleFulfillOrder}
          onTrashOrder={handleTrashOrder}
          onSellItem={handleSellItem}
          onBuySaw={handleBuySawFromRoadside}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'roadside_shop' && (
        <RoadsideShopModal
          mode={visitingFarm ? 'visitor' : 'own'}
          ownerName={visitingFarm ? visitingFarm.name : accountMeta.farmName}
          ownerLevel={visitingFarm ? visitingFarm.level : gameState.level}
          playerState={gameState}
          crates={
            visitingFarm
              ? visitingFarm.shopCrates
              : gameState.roadsideCrates ?? createInitialRoadsideCrates()
          }
          unlockedSlots={
            visitingFarm
              ? visitingFarm.shopCrates.length
              : gameState.roadsideUnlockedSlots ?? ROADSIDE_INITIAL_UNLOCKED
          }
          now={now}
          onListItem={handleListRoadsideItem}
          onCollectSoldCrate={handleCollectSoldCrate}
          onUnlockSlot={handleUnlockRoadsideSlot}
          onBuyVisitorCrate={(slotIndex) => {
            void handleBuyVisitorCrate(slotIndex);
          }}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'newspaper' && (
        <DailyDirtNewspaperModal
          edition={newspaperEdition}
          listings={newspaperListings}
          nextRefreshAt={newspaperNextRefreshAt}
          now={now}
          onSelectListing={(listing) => {
            void handleVisitFarm(listing.farmProfile, true);
          }}
          onManualRefresh={handleManualRefreshNewspaper}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {friendsDrawerOpen && activeModal === 'none' && (
        <FriendsDrawer
          myFarmId={accountMeta.farmId}
          myFarmName={accountMeta.farmName}
          friends={friends}
          visitingFriendId={visitingFarm?.id ?? null}
          onSearchAddFriend={handleSearchAddFriend}
          onVisitFriend={(friend) => {
            void handleVisitFarm(friend, false);
          }}
          onClose={() => {
            soundEngine.playClick();
            setFriendsDrawerOpen(false);
          }}
        />
      )}

      {/* Flying Coins burst animation when collecting earned coins from Roadside Shop crates */}
      <FlyingCoinsLayer bursts={flyingCoinBursts} />

      {activeModal === 'shop' && (
        <ShopDrawer
          state={gameState}
          initialCategory={shopInitialCategory}
          isDraggingChicken={draggingShopChicken !== null}
          onStartDragChicken={(clientX, clientY) => {
            soundEngine.playClick();
            setDraggingShopChicken({ clientX, clientY });
          }}
          onBuyItem={handleBuyShopItem}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'menu' && (
        <FarmMenuModal
          farmId={accountMeta.farmId}
          farmName={accountMeta.farmName}
          cloudSyncStatus={cloudSyncStatus}
          musicOn={musicOn}
          sfxOn={sfxOn}
          fastAnimalTimers={gameState.fastAnimalTimers}
          onUpdateFarmName={handleUpdateFarmName}
          onLoginFarmId={handleLoginFarmId}
          onCreateNewFarmAccount={() => {
            void handleCreateNewFarmAccount();
          }}
          onToggleMusic={handleToggleMusic}
          onToggleSfx={handleToggleSfx}
          onToggleFastTimers={handleToggleFastTimers}
          onResetFarm={handleResetFarm}
          onClose={() => {
            soundEngine.playClick();
            setActiveModal('none');
          }}
        />
      )}

      {/* Floating Chicken ghost sprite while dragging a Chicken from the Shop onto a Chicken Coop */}
      {draggingShopChicken && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 select-none"
          style={{
            left: `${draggingShopChicken.clientX}px`,
            top: `${draggingShopChicken.clientY}px`,
          }}
        >
          <img
            src={CHICKEN_URL}
            alt="Dragging Chicken"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-16 h-16 object-contain drop-shadow-[0_10px_14px_rgba(32,16,4,0.5)] scale-110"
          />
        </div>
      )}

      {levelUpPopup && (
        <LevelUpModal
          level={levelUpPopup.level}
          bonusCoins={levelUpPopup.bonusCoins}
          onClose={() => {
            soundEngine.playClick();
            setLevelUpPopup(null);
          }}
        />
      )}
        </div>
      )}

      {/* Winter Cartoon Loading Overlay (fades out seamlessly once all assets & isometric farm are ready) */}
      {screen === 'loading' && (
        <LoadingScreen
          realProgress={combinedLoadProgress}
          isReady={isFarmFullyPreloaded}
          currentFarmId={accountMeta.farmId}
          onLoginFarmId={handleLoginFarmId}
          onComplete={handleLoadingComplete}
        />
      )}
    </main>
  );
}
