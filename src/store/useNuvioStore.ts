import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILT_IN_CINEMETA_ADDON,
  DEFAULT_INSTALLED_ADDONS,
  DEFAULT_PROFILES,
  INITIAL_COLLECTIONS,
  INITIAL_CONTINUE_WATCHING,
  INITIAL_LIBRARY,
  INITIAL_PARTY_MESSAGES,
  mergeDefaultAddons,
} from '../data/seedCatalog';
import { applyNuvioTheme } from '../data/themes';
import {
  auth,
  formatFirebaseAuthError,
  onAuthStateChanged,
  signInWithGoogleAccount,
  signOutAccount,
  type User,
} from '../services/firebase';
import {
  bootstrapOrLoadCloudAccount,
  deleteSubprofileCloudData,
  syncAddonDelete,
  syncAddonUpsert,
  syncCollectionDelete,
  syncCollectionUpsert,
  syncContinueWatchingDelete,
  syncContinueWatchingUpsert,
  syncLibraryDelete,
  syncLibraryUpsert,
  syncProfileStateUpsert,
  syncRootFieldsToCloud,
} from '../services/firebaseSync';
import {
  ANIME_CATALOGS_ADDON_ID,
  ANIME_CATALOGS_BY_ID,
  ANIME_CATALOGS_HOME_IDS,
  ANIME_CATALOGS_LIST,
} from '../data/animeCatalogsConfig';
import {
  fetchAddonCatalogCached,
  fetchAddonManifest,
  fetchAddonMeta,
  readCachedAddonCatalog,
  resolveAnimeMappings,
} from '../services/stremio';
import {
  deleteInAppDownload,
  parseSizeLabelToBytes,
  pauseInAppDownload,
  startInAppMediaDownload,
} from '../services/downloadService';
import { onNativeDownloadProgress } from '../utils/nativeBridge';
import { clearAllAppCaches, isAutoClearCacheDue } from '../utils/cacheManager';
import { isLikelyPortuguese, translateToPtBr } from '../services/translatePt';
import {
  fetchAiringCalendarForLibrary,
  fetchQuickEpisodesFromAniZip,
  fetchRealAnimeDetails,
  fetchXperienceAnimeHomeCatalogs,
  GENRE_PT_MAP,
  normalizeSeriesKey,
  parseAnimeSeasonFromTitle,
  searchRealAnime,
  stripSeasonSuffix,
  unifyAnimeSeriesList,
  XPERIENCE_ANIME_FOLDERS,
  XPERIENCE_ANIME_ROWS,
} from '../services/xperienceAnime';
import {
  CalendarEntry,
  ContinueWatchingItem,
  DownloadItem,
  EpisodeVideo,
  HomeCatalogSection,
  InstalledAddon,
  IntegrationState,
  LibraryItem,
  LibraryStatus,
  MediaType,
  MetaPreview,
  NuvioCollection,
  NuvioProfile,
  NuvioSettingsState,
  PartyMessage,
  PersonProfile,
  ProfileWatchStats,
  StreamItem,
  SyncedTrackerEntry,
} from '../types/nuvio';
import { formatClockHHMM } from '../utils/endsAt';
import { pushTrackerStatusUpdate, type ProviderId } from '../services/trackerClient';
import {
  findMatchingRemoteEntry,
  searchAnimeIdsByTitle,
} from '../services/trackerLibraryNormalizer';

// Chaves v4 garantem a remoção completa de qualquer título fictício salvo localmente;
// Chaves v5 armazenam listas e históricos isolados por subperfil
const STORAGE_KEYS = {
  profiles: 'nuvio_profiles_v4',
  activeProfileId: 'nuvio_active_profile_v4',
  settings: 'nuvio_settings_v4',
  addons: 'nuvio_addons_v4',
  library: 'nuvio_library_v4',
  continueWatching: 'nuvio_continue_watching_v4',
  watchedIds: 'nuvio_watched_ids_v4',
  libraryByProfile: 'nuvio_profile_library_v5',
  continueWatchingByProfile: 'nuvio_profile_cw_v5',
  watchedIdsByProfile: 'nuvio_profile_watched_v5',
  searchHistoryByProfile: 'nuvio_profile_search_v5',
  watchStatsByProfile: 'nuvio_profile_watch_stats_v1',
  collections: 'nuvio_collections_v4',
  downloads: 'nuvio_downloads_v4',
  calendar: 'nuvio_calendar_v4',
  calendarWatched: 'nuvio_calendar_watched_v1',
  searchHistory: 'nuvio_search_history_v4',
  partyMessages: 'nuvio_party_messages_v4',
};

// Ordem limpa e completa do Feed (combina Xperience + 5 listas dinâmicas do Anime Catalogs)
const DEFAULT_HOME_ORDER = [
  'continue_watching',
  'recommended_for_you',
  'anime_trending_series',
  `${ANIME_CATALOGS_ADDON_ID}:anime:myanimelist_top-airing`,
  'kb_crunchyroll_top50_series',
  'anime_favorites',
  'xperience_folders',
  `${ANIME_CATALOGS_ADDON_ID}:anime:anilist_trending-now`,
  'streaming_hidive_series',
  'anime_this_season',
  `${ANIME_CATALOGS_ADDON_ID}:anime:anilist_popular-this-season`,
  'calendar_upcoming',
  `${ANIME_CATALOGS_ADDON_ID}:anime:anilist_upcoming-next-season`,
  'anime_upcoming_series',
  `${ANIME_CATALOGS_ADDON_ID}:anime:notifymoe_airing-now`,
  'anime_trending_movies',
  'anime_action_shonen',
  'anime_adventure',
  'anime_fantasy_isekai',
  'anime_romance_drama',
  'anime_mystery_thriller',
  'anime_scifi_mecha',
  'anime_comedy_slice',
  'anime_sports',
  'anime_horror_supernatural',
  'anime_best_series',
  'anime_best_movies',
  'anime_ghibli',
  'anime_classics',
];

const DEFAULT_SETTINGS: NuvioSettingsState = {
  themeId: 'crimson',
  amoledEnabled: false,
  customThemeColor: '#E52338',
  navBarStyle: 'expanded',
  navBarGlowEnabled: true,
  posterCardStyle: 'titled',
  showRatingsOnPosters: true,
  showLibraryBadge: true,
  showResumePromptOnLaunch: false,
  player: {
    autoPlayNextEpisode: true,
    autoSkipIntro: false,
    autoSkipRecap: false,
    autoSkipOutro: false,
    endsAtEnabled: true,
    defaultQuality: 'auto',
    autoEnableSubtitles: false,
    hideCastButton: false,
    hidePartyButton: false,
    preferredSubtitleLang: 'pt',
    preferredAudioLang: 'pt',
    rememberPlaybackSpeed: true,
    playbackSpeed: 1,
    autoClearCacheInterval: 'off',
    subtitles: {
      fontSize: 20,
      color: '#FFFFFF',
      backgroundOpacity: 0.62,
      bottomOffset: 10,
      bold: false,
    },
  },
  integrations: {
    malConnected: false,
    anilistConnected: false,
    kitsuConnected: false,
    librarySource: 'animix',
    progressSource: 'animix',
    tmdbEnrichmentEnabled: false,
    debridProvider: 'none',
    debridConfigured: false,
    episodeNotificationsEnabled: true,
    blurUnwatchedThumbnails: false,
  },
  homeCatalogOrder: DEFAULT_HOME_ORDER,
  hiddenCatalogIds: [],
  homeRowShapes: {},
  homeRowTitles: {},
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignora limite de armazenamento
  }
}

function readPerProfileMap<T>(
  v5Key: string,
  legacyV4Key: string,
  initialProfileId: number,
  fallbackValue: T[],
): Record<string, T[]> {
  try {
    const rawV5 = window.localStorage.getItem(v5Key);
    if (rawV5) {
      const parsed = JSON.parse(rawV5) as Record<string, T[]>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
    const legacy = readJson<T[]>(legacyV4Key, fallbackValue);
    if (Array.isArray(legacy) && legacy.length > 0) {
      return { [String(initialProfileId)]: legacy };
    }
  } catch {
    // ignora erro de leitura
  }
  return {};
}

const UNTOUCHED_SAMPLE_EXTRAS: Array<{ id: number; name: string; tag: string }> = [
  { id: 2, name: 'Dublado', tag: 'Áudio PT-BR' },
  { id: 3, name: 'Kids', tag: 'Classificação Livre' },
  { id: 4, name: 'Visita', tag: 'Temporário' },
];

function stripLegacyAiAvatars(list: NuvioProfile[]): NuvioProfile[] {
  return list.map((p) =>
    p.avatarUrl && p.avatarUrl.startsWith('preset:')
      ? { ...p, avatarUrl: undefined }
      : p,
  );
}

function pruneUnusedSampleProfiles(
  list: NuvioProfile[],
  activeId: number,
  libMap: Record<string, LibraryItem[]>,
  cwMap: Record<string, ContinueWatchingItem[]>,
  watchedMap: Record<string, string[]>,
): NuvioProfile[] {
  const sanitized = stripLegacyAiAvatars(list);
  if (sanitized.length <= 1) return sanitized;
  const filtered = sanitized.filter((p) => {
    if (p.id === activeId) return true;
    const isUntouchedSample = UNTOUCHED_SAMPLE_EXTRAS.some(
      (s) => s.id === p.id && p.name === s.name && (p.tag ?? '') === s.tag,
    );
    if (!isUntouchedSample) return true;
    const k = String(p.id);
    const hasData =
      (libMap[k]?.length ?? 0) > 0 ||
      (cwMap[k]?.length ?? 0) > 0 ||
      (watchedMap[k]?.length ?? 0) > 0;
    return hasData;
  });
  return filtered.length > 0 ? filtered : [sanitized[0]];
}

function reconcileLibraryWithContinueWatching(
  libMap: Record<string, LibraryItem[]>,
  cwMap: Record<string, ContinueWatchingItem[]>,
): { nextLib: Record<string, LibraryItem[]>; changed: Array<{ profileId: number; item: LibraryItem }> } {
  const nextLib: Record<string, LibraryItem[]> = { ...libMap };
  const changed: Array<{ profileId: number; item: LibraryItem }> = [];

  Object.entries(cwMap).forEach(([profileKey, cwList]) => {
    if (!Array.isArray(cwList) || cwList.length === 0) return;
    const pid = Number(profileKey);
    const current = nextLib[profileKey] ? [...nextLib[profileKey]] : [];
    let modified = false;

    cwList.forEach((cw) => {
      const idx = current.findIndex((item) => item.metaId === cw.metaId);
      if (idx === -1) {
        const entry: LibraryItem = {
          metaId: cw.metaId,
          type: cw.type,
          name: cw.name,
          year: '',
          poster: cw.poster,
          background: cw.background,
          genres: [],
          status: 'watching',
          addedAt: cw.lastUpdated || Date.now(),
        };
        current.unshift(entry);
        modified = true;
        if (Number.isFinite(pid) && pid >= 1) changed.push({ profileId: pid, item: entry });
      } else if (current[idx].status === 'plan_to_watch') {
        const updated: LibraryItem = {
          ...current[idx],
          status: 'watching',
          addedAt: Math.max(current[idx].addedAt || 0, cw.lastUpdated || 0),
        };
        current[idx] = updated;
        modified = true;
        if (Number.isFinite(pid) && pid >= 1) changed.push({ profileId: pid, item: updated });
      }
    });

    if (modified) {
      current.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
      nextLib[profileKey] = current;
    }
  });

  return { nextLib, changed };
}

const STATUS_LABELS: Record<LibraryStatus, string> = {
  watching: 'Assistindo',
  plan_to_watch: 'Salvos',
  completed: 'Assistidos',
};

export function useNuvioStore() {
  const [initialActiveId] = useState<number>(() =>
    readJson(STORAGE_KEYS.activeProfileId, DEFAULT_PROFILES[0].id),
  );
  const [activeProfileId, setActiveProfileId] = useState<number>(initialActiveId);
  const [settings, setSettings] = useState<NuvioSettingsState>(() => {
    const stored = readJson<Partial<NuvioSettingsState>>(STORAGE_KEYS.settings, {});
    return {
      ...DEFAULT_SETTINGS,
      player: {
        ...DEFAULT_SETTINGS.player,
        ...(stored.player ?? {}),
        endsAtEnabled: stored.player?.endsAtEnabled ?? true,
        subtitles: {
          ...DEFAULT_SETTINGS.player.subtitles,
          ...(stored.player?.subtitles ?? {}),
        },
      },
      integrations: {
        ...DEFAULT_SETTINGS.integrations,
        ...(stored.integrations ?? {}),
      },
    };
  });
  const integrationsRef = useRef(settings.integrations);
  integrationsRef.current = settings.integrations;
  const [addons, setAddons] = useState<InstalledAddon[]>(() => {
    const stored = readJson<InstalledAddon[]>(STORAGE_KEYS.addons, []);
    return mergeDefaultAddons(stored);
  });
  const [libraryByProfile, setLibraryByProfile] = useState<Record<string, LibraryItem[]>>(() => {
    const rawLib = readPerProfileMap(
      STORAGE_KEYS.libraryByProfile,
      STORAGE_KEYS.library,
      initialActiveId,
      INITIAL_LIBRARY,
    );
    const rawCw = readPerProfileMap(
      STORAGE_KEYS.continueWatchingByProfile,
      STORAGE_KEYS.continueWatching,
      initialActiveId,
      INITIAL_CONTINUE_WATCHING,
    );
    return reconcileLibraryWithContinueWatching(rawLib, rawCw).nextLib;
  });
  const libraryByProfileRef = useRef(libraryByProfile);
  libraryByProfileRef.current = libraryByProfile;
  const [continueWatchingByProfile, setContinueWatchingByProfile] = useState<
    Record<string, ContinueWatchingItem[]>
  >(() =>
    readPerProfileMap(
      STORAGE_KEYS.continueWatchingByProfile,
      STORAGE_KEYS.continueWatching,
      initialActiveId,
      INITIAL_CONTINUE_WATCHING,
    ),
  );
  const continueWatchingByProfileRef = useRef(continueWatchingByProfile);
  continueWatchingByProfileRef.current = continueWatchingByProfile;
  const [watchedIdsByProfile, setWatchedIdsByProfile] = useState<Record<string, string[]>>(() =>
    readPerProfileMap(
      STORAGE_KEYS.watchedIdsByProfile,
      STORAGE_KEYS.watchedIds,
      initialActiveId,
      [],
    ),
  );
  const watchedIdsByProfileRef = useRef(watchedIdsByProfile);
  watchedIdsByProfileRef.current = watchedIdsByProfile;
  const lastTrackerPushRef = useRef<
    Record<string, { status: LibraryStatus; progress?: number; ts: number }>
  >({});
  const [profiles, setProfiles] = useState<NuvioProfile[]>(() =>
    pruneUnusedSampleProfiles(
      readJson(STORAGE_KEYS.profiles, DEFAULT_PROFILES),
      initialActiveId,
      libraryByProfile,
      continueWatchingByProfile,
      watchedIdsByProfile,
    ),
  );
  const [collections, setCollections] = useState<NuvioCollection[]>(() =>
    readJson(STORAGE_KEYS.collections, INITIAL_COLLECTIONS),
  );
  const [downloads, setDownloads] = useState<DownloadItem[]>(() =>
    readJson(STORAGE_KEYS.downloads, []),
  );
  const [libraryCalendarEntries, setLibraryCalendarEntries] = useState<CalendarEntry[]>([]);
  const [calendarWatchedMap, setCalendarWatchedMap] = useState<Record<string, boolean>>(() =>
    readJson(STORAGE_KEYS.calendarWatched, {}),
  );
  const [searchHistoryByProfile, setSearchHistoryByProfile] = useState<Record<string, string[]>>(
    () =>
      readPerProfileMap(
        STORAGE_KEYS.searchHistoryByProfile,
        STORAGE_KEYS.searchHistory,
        readJson(STORAGE_KEYS.activeProfileId, DEFAULT_PROFILES[0].id),
        ['Frieren', 'One Piece', 'Studio Ghibli'],
      ),
  );
  const [watchStatsByProfile, setWatchStatsByProfile] = useState<Record<string, ProfileWatchStats>>(
    () => readJson(STORAGE_KEYS.watchStatsByProfile, {}),
  );
  const [partyCode] = useState('NV-4829');
  const [partyMessages, setPartyMessages] = useState<PartyMessage[]>(() =>
    readJson(STORAGE_KEYS.partyMessages, INITIAL_PARTY_MESSAGES),
  );

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? DEFAULT_PROFILES[0],
    [profiles, activeProfileId],
  );
  const activeProfileKey = String(activeProfile.id);
  const activeProfileIdRef = useRef<number>(activeProfile.id);
  activeProfileIdRef.current = activeProfile.id;

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const library = useMemo(
    () => (cloudUser ? (libraryByProfile[activeProfileKey] ?? INITIAL_LIBRARY) : []),
    [cloudUser, libraryByProfile, activeProfileKey],
  );
  const continueWatching = useMemo(
    () => continueWatchingByProfile[activeProfileKey] ?? INITIAL_CONTINUE_WATCHING,
    [continueWatchingByProfile, activeProfileKey],
  );
  const watchedIds = useMemo(
    () => watchedIdsByProfile[activeProfileKey] ?? [],
    [watchedIdsByProfile, activeProfileKey],
  );
  const searchHistory = useMemo(
    () => searchHistoryByProfile[activeProfileKey] ?? [],
    [searchHistoryByProfile, activeProfileKey],
  );
  const watchStats = useMemo<ProfileWatchStats>(
    () => watchStatsByProfile[activeProfileKey] ?? { totalSeconds: 0, byGenre: {} },
    [watchStatsByProfile, activeProfileKey],
  );

  // Catálogos ao vivo vindos do perfil Xperience (via AniList GraphQL real) e addons Stremio (Kitsu)
  const [xperienceRows, setXperienceRows] = useState<Record<string, MetaPreview[]>>(() => {
    const cached = readJson<{ ts?: number; rows?: Record<string, MetaPreview[]> } | null>(
      'animix_home_catalog_cache_v2',
      null,
    );
    return cached?.rows && typeof cached.rows === 'object' ? cached.rows : {};
  });
  const [xperienceLoading, setXperienceLoading] = useState<boolean>(() => {
    const cached = readJson<{ ts?: number; rows?: Record<string, MetaPreview[]> } | null>(
      'animix_home_catalog_cache_v2',
      null,
    );
    return !(cached?.rows && Object.keys(cached.rows).length > 0);
  });
  const [xperienceError, setXperienceError] = useState<string | null>(null);
  const [peopleMap, setPeopleMap] = useState<Record<string, PersonProfile>>({});
  const [addonCatalogs, setAddonCatalogs] = useState<Record<string, MetaPreview[]>>(() => {
    const hydrated: Record<string, MetaPreview[]> = {};
    ANIME_CATALOGS_LIST.filter((c) => c.placement === 'home').forEach((cat) => {
      const cacheKey = `${ANIME_CATALOGS_ADDON_ID}:${cat.type}:${cat.id}:all`;
      const cached = readCachedAddonCatalog(cacheKey);
      if (cached && cached.items.length > 0) {
        hydrated[`${ANIME_CATALOGS_ADDON_ID}:${cat.type}:${cat.id}`] = cached.items.slice(0, 16);
      }
    });
    return hydrated;
  });
  const [catalogsLoading, setCatalogsLoading] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const cloudUidRef = useRef<string | null>(null);
  const rootSyncTimerRef = useRef<number | null>(null);
  const pendingRootPatchRef = useRef<{
    profiles?: NuvioProfile[];
    activeProfileId?: number;
    settings?: NuvioSettingsState;
  }>({});
  const profileStateTimersRef = useRef<Map<number, number>>(new Map());
  const pendingProfileStateRef = useRef<
    Map<number, { watchedIds: string[]; searchHistory: string[]; watchStats?: ProfileWatchStats }>
  >(new Map());
  const cwSyncTimersRef = useRef<Map<string, number>>(new Map());
  const pendingCwRef = useRef<Map<string, { profileId: number; entry: ContinueWatchingItem }>>(
    new Map(),
  );

  const latestSnapshotRef = useRef({
    profiles,
    activeProfileId,
    settings,
    libraryByProfile,
    continueWatchingByProfile,
    watchedIdsByProfile,
    searchHistoryByProfile,
    watchStatsByProfile,
    addons,
    collections,
  });
  latestSnapshotRef.current = {
    profiles,
    activeProfileId,
    settings,
    libraryByProfile,
    continueWatchingByProfile,
    watchedIdsByProfile,
    searchHistoryByProfile,
    watchStatsByProfile,
    addons,
    collections,
  };

  const scheduleRootSync = useCallback(
    (patch: {
      profiles?: NuvioProfile[];
      activeProfileId?: number;
      settings?: NuvioSettingsState;
    }) => {
      const uid = cloudUidRef.current;
      if (!uid) return;
      pendingRootPatchRef.current = { ...pendingRootPatchRef.current, ...patch };
      if (rootSyncTimerRef.current !== null) {
        window.clearTimeout(rootSyncTimerRef.current);
      }
      rootSyncTimerRef.current = window.setTimeout(async () => {
        rootSyncTimerRef.current = null;
        const activeUid = cloudUidRef.current;
        if (!activeUid) return;
        const payload = { ...pendingRootPatchRef.current };
        pendingRootPatchRef.current = {};
        try {
          await syncRootFieldsToCloud(activeUid, payload);
          setLastSyncedAt(Date.now());
        } catch (err) {
          console.error(err);
        }
      }, 1200);
    },
    [],
  );

  const scheduleProfileStateSync = useCallback(
    (
      profileId: number,
      patch: {
        watchedIds?: string[];
        searchHistory?: string[];
        watchStats?: ProfileWatchStats;
      },
    ) => {
      const uid = cloudUidRef.current;
      if (!uid) return;
      const key = String(profileId);
      const snap = latestSnapshotRef.current;
      const prevPending = pendingProfileStateRef.current.get(profileId);
      const nextState = {
        watchedIds:
          patch.watchedIds ?? prevPending?.watchedIds ?? snap.watchedIdsByProfile[key] ?? [],
        searchHistory:
          patch.searchHistory ??
          prevPending?.searchHistory ??
          snap.searchHistoryByProfile[key] ??
          [],
        watchStats:
          patch.watchStats ?? prevPending?.watchStats ?? snap.watchStatsByProfile[key],
      };
      pendingProfileStateRef.current.set(profileId, nextState);

      const existingTimer = profileStateTimersRef.current.get(profileId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      const timer = window.setTimeout(async () => {
        profileStateTimersRef.current.delete(profileId);
        const activeUid = cloudUidRef.current;
        const target = pendingProfileStateRef.current.get(profileId);
        pendingProfileStateRef.current.delete(profileId);
        if (!activeUid || !target) return;
        try {
          await syncProfileStateUpsert(activeUid, profileId, target);
          setLastSyncedAt(Date.now());
        } catch (err) {
          console.error(err);
        }
      }, 900);
      profileStateTimersRef.current.set(profileId, timer);
    },
    [],
  );

  const cancelCwSync = useCallback((profileId: number, metaId: string) => {
    const syncKey = `${profileId}__${metaId}`;
    const existing = cwSyncTimersRef.current.get(syncKey);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      cwSyncTimersRef.current.delete(syncKey);
    }
    pendingCwRef.current.delete(syncKey);
  }, []);

  const scheduleCwSync = useCallback(
    (profileId: number, entry: ContinueWatchingItem, immediate = false) => {
      const uid = cloudUidRef.current;
      if (!uid) return;
      const syncKey = `${profileId}__${entry.metaId}`;
      pendingCwRef.current.set(syncKey, { profileId, entry });

      const existing = cwSyncTimersRef.current.get(syncKey);
      if (immediate && existing !== undefined) {
        window.clearTimeout(existing);
        cwSyncTimersRef.current.delete(syncKey);
      }

      if (immediate) {
        const target = pendingCwRef.current.get(syncKey);
        pendingCwRef.current.delete(syncKey);
        if (!target) return;
        syncContinueWatchingUpsert(uid, target.profileId, target.entry)
          .then(() => setLastSyncedAt(Date.now()))
          .catch((err) => console.error(err));
        return;
      }

      if (cwSyncTimersRef.current.has(syncKey)) return;
      const timer = window.setTimeout(async () => {
        cwSyncTimersRef.current.delete(syncKey);
        const activeUid = cloudUidRef.current;
        const target = pendingCwRef.current.get(syncKey);
        pendingCwRef.current.delete(syncKey);
        if (!activeUid || !target) return;
        try {
          await syncContinueWatchingUpsert(activeUid, target.profileId, target.entry);
          setLastSyncedAt(Date.now());
        } catch (err) {
          console.error(err);
        }
      }, 4000);
      cwSyncTimersRef.current.set(syncKey, timer);
    },
    [],
  );

  const clearPendingSyncQueues = useCallback(() => {
    if (rootSyncTimerRef.current !== null) {
      window.clearTimeout(rootSyncTimerRef.current);
      rootSyncTimerRef.current = null;
    }
    pendingRootPatchRef.current = {};
    profileStateTimersRef.current.forEach((t) => window.clearTimeout(t));
    profileStateTimersRef.current.clear();
    pendingProfileStateRef.current.clear();
    cwSyncTimersRef.current.forEach((t) => window.clearTimeout(t));
    cwSyncTimersRef.current.clear();
    pendingCwRef.current.clear();
  }, []);

  const resetAccountState = useCallback(() => {
    clearPendingSyncQueues();
    setProfiles(DEFAULT_PROFILES.map((p) => ({ ...p })));
    setActiveProfileId(DEFAULT_PROFILES[0].id);
    setLibraryByProfile({});
    setContinueWatchingByProfile({});
    setWatchedIdsByProfile({});
    setSearchHistoryByProfile({});
    setWatchStatsByProfile({});
    setCollections(INITIAL_COLLECTIONS);
    setCalendarWatchedMap({});
    setPartyMessages(INITIAL_PARTY_MESSAGES);
    setLastSyncedAt(null);

    try {
      [
        STORAGE_KEYS.profiles,
        STORAGE_KEYS.activeProfileId,
        STORAGE_KEYS.library,
        STORAGE_KEYS.continueWatching,
        STORAGE_KEYS.watchedIds,
        STORAGE_KEYS.libraryByProfile,
        STORAGE_KEYS.continueWatchingByProfile,
        STORAGE_KEYS.watchedIdsByProfile,
        STORAGE_KEYS.searchHistoryByProfile,
        STORAGE_KEYS.watchStatsByProfile,
        STORAGE_KEYS.collections,
        STORAGE_KEYS.calendarWatched,
        STORAGE_KEYS.searchHistory,
        STORAGE_KEYS.partyMessages,
      ].forEach((storageKey) => window.localStorage.removeItem(storageKey));
    } catch {
      // ignora erro de armazenamento
    }
  }, [clearPendingSyncQueues]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || !user.emailVerified) {
        const wasSignedIn = cloudUidRef.current !== null;
        cloudUidRef.current = null;
        setCloudUser(null);
        setCloudSyncing(false);
        setAuthReady(true);
        if (wasSignedIn) {
          resetAccountState();
        }
        return;
      }

      cloudUidRef.current = user.uid;
      setCloudUser(user);
      setAuthReady(true);
      setCloudSyncing(true);

      try {
        const snap = latestSnapshotRef.current;
        const hydrated = await bootstrapOrLoadCloudAccount(user, snap);
        if (cloudUidRef.current !== user.uid) return;

        const cleanedProfiles = pruneUnusedSampleProfiles(
          hydrated.profiles,
          hydrated.activeProfileId,
          hydrated.libraryByProfile,
          hydrated.continueWatchingByProfile,
          hydrated.watchedIdsByProfile,
        );
        const safeActiveId = cleanedProfiles.some((p) => p.id === hydrated.activeProfileId)
          ? hydrated.activeProfileId
          : cleanedProfiles[0]?.id ?? DEFAULT_PROFILES[0].id;
        setProfiles(cleanedProfiles);
        setActiveProfileId(safeActiveId);
        const removedAiAvatar = hydrated.profiles.some(
          (p) => p.avatarUrl && p.avatarUrl.startsWith('preset:'),
        );
        if (cleanedProfiles.length < hydrated.profiles.length || removedAiAvatar) {
          syncRootFieldsToCloud(user.uid, {
            profiles: cleanedProfiles,
            activeProfileId: safeActiveId,
          }).catch(console.error);
        }
        if (hydrated.settingsPatch && Object.keys(hydrated.settingsPatch).length > 0) {
          setSettings((prev) => ({
            ...DEFAULT_SETTINGS,
            ...prev,
            ...hydrated.settingsPatch,
            player: {
              ...DEFAULT_SETTINGS.player,
              ...(hydrated.settingsPatch.player ?? {}),
              subtitles: {
                ...DEFAULT_SETTINGS.player.subtitles,
                ...(hydrated.settingsPatch.player?.subtitles ?? {}),
              },
            },
            integrations: {
              ...DEFAULT_SETTINGS.integrations,
              ...(hydrated.settingsPatch.integrations ?? {}),
            },
          }));
        }
        const reconciled = reconcileLibraryWithContinueWatching(
          hydrated.libraryByProfile,
          hydrated.continueWatchingByProfile,
        );
        setLibraryByProfile(reconciled.nextLib);
        setContinueWatchingByProfile(hydrated.continueWatchingByProfile);
        setWatchedIdsByProfile(hydrated.watchedIdsByProfile);
        setSearchHistoryByProfile(hydrated.searchHistoryByProfile);
        if (hydrated.watchStatsByProfile) {
          setWatchStatsByProfile(hydrated.watchStatsByProfile);
        }
        if (reconciled.changed.length > 0) {
          reconciled.changed.forEach(({ profileId, item }) => {
            syncLibraryUpsert(user.uid, profileId, item).catch(console.error);
          });
        }

        const mergedAddons = mergeDefaultAddons(hydrated.addons);
        setAddons(mergedAddons);
        setCollections(hydrated.collections);
        setLastSyncedAt(Date.now());
        showToast(
          hydrated.isNewAccount
            ? `Conta criada na nuvem (${user.displayName || user.email})`
            : `Conta sincronizada (${user.displayName || user.email})`,
        );
      } catch (err) {
        console.error(err);
        showToast('Erro ao sincronizar conta na nuvem.');
      } finally {
        setCloudSyncing(false);
      }
    });

    return () => {
      unsub();
      clearPendingSyncQueues();
    };
  }, [clearPendingSyncQueues, resetAccountState, showToast]);

  const signInCloud = useCallback(async () => {
    try {
      setCloudSyncing(true);
      await signInWithGoogleAccount();
    } catch (err) {
      setCloudSyncing(false);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        /popup-closed-by-user|cancelled-popup-request/i.test(msg)
      ) {
        return;
      }
      showToast(formatFirebaseAuthError(err));
    }
  }, [showToast]);

  const signOutCloud = useCallback(async () => {
    try {
      clearPendingSyncQueues();
      cloudUidRef.current = null;
      setCloudUser(null);
      await signOutAccount();
      resetAccountState();
      showToast('Você saiu da conta e os perfis foram limpos');
    } catch {
      showToast('Não foi possível sair da conta.');
    }
  }, [clearPendingSyncQueues, resetAccountState, showToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Persistência local isolada por subperfil (fallback e cache instantâneo)
  useEffect(() => writeJson(STORAGE_KEYS.profiles, profiles), [profiles]);
  useEffect(() => writeJson(STORAGE_KEYS.activeProfileId, activeProfileId), [activeProfileId]);
  useEffect(() => writeJson(STORAGE_KEYS.settings, settings), [settings]);
  useEffect(() => writeJson(STORAGE_KEYS.addons, addons), [addons]);
  useEffect(() => writeJson(STORAGE_KEYS.libraryByProfile, libraryByProfile), [libraryByProfile]);
  useEffect(
    () => writeJson(STORAGE_KEYS.continueWatchingByProfile, continueWatchingByProfile),
    [continueWatchingByProfile],
  );
  useEffect(
    () => writeJson(STORAGE_KEYS.watchedIdsByProfile, watchedIdsByProfile),
    [watchedIdsByProfile],
  );
  useEffect(() => writeJson(STORAGE_KEYS.collections, collections), [collections]);
  useEffect(() => writeJson(STORAGE_KEYS.downloads, downloads), [downloads]);
  useEffect(
    () => writeJson(STORAGE_KEYS.calendarWatched, calendarWatchedMap),
    [calendarWatchedMap],
  );
  useEffect(
    () => writeJson(STORAGE_KEYS.searchHistoryByProfile, searchHistoryByProfile),
    [searchHistoryByProfile],
  );
  useEffect(
    () => writeJson(STORAGE_KEYS.watchStatsByProfile, watchStatsByProfile),
    [watchStatsByProfile],
  );
  useEffect(() => writeJson(STORAGE_KEYS.partyMessages, partyMessages), [partyMessages]);

  // Mantém o visual Dark Cinematográfico v2 (Crimson) fixo
  useEffect(() => {
    applyNuvioTheme('crimson', false, '#E52338');
  }, []);

  const refreshAddonCatalogs = useCallback(async () => {
    const enabled = addons.filter(
      (a) =>
        a.enabled &&
        a.id !== 'com.linvo.cinemeta' &&
        a.id !== 'com.fenixflix' &&
        a.id !== 'org.m3umux' &&
        a.id !== 'com.froststream' &&
        a.manifest.catalogs &&
        a.manifest.catalogs.length > 0,
    );
    if (enabled.length === 0) {
      setAddonCatalogs((prev) => {
        const cleaned: Record<string, MetaPreview[]> = {};
        Object.entries(prev).forEach(([k, v]) => {
          if (!k.startsWith('com.linvo.cinemeta:')) cleaned[k] = v;
        });
        return cleaned;
      });
      return;
    }
    setCatalogsLoading(true);
    const next: Record<string, MetaPreview[]> = {};
    await Promise.allSettled(
      enabled.flatMap((addon) => {
        const targetCats =
          addon.id === ANIME_CATALOGS_ADDON_ID
            ? (addon.manifest.catalogs ?? []).filter(
                (cat) =>
                  !cat.extra?.some((ex) => ex.isRequired) && ANIME_CATALOGS_HOME_IDS.has(cat.id),
              )
            : (addon.manifest.catalogs ?? [])
                .filter((cat) => !cat.extra?.some((ex) => ex.isRequired))
                .slice(0, 2);

        return targetCats.map(async (cat) => {
          const items = await fetchAddonCatalogCached(addon, cat.type, cat.id, {
            limit: addon.id === ANIME_CATALOGS_ADDON_ID ? 16 : 14,
          });
          if (items.length > 0) {
            const key = `${addon.id}:${cat.type}:${cat.id}`;
            next[key] = items;
            setAddonCatalogs((prev) => ({ ...prev, [key]: items }));
          }
        });
      }),
    );
    setAddonCatalogs((prev) => {
      const cleaned: Record<string, MetaPreview[]> = {};
      Object.entries(prev).forEach(([k, v]) => {
        if (!k.startsWith('com.linvo.cinemeta:')) cleaned[k] = v;
      });
      return { ...cleaned, ...next };
    });
    setCatalogsLoading(false);
  }, [addons]);

  const refreshXperienceCatalogs = useCallback(async (force = false) => {
    const cached = readJson<{ ts?: number; rows?: Record<string, MetaPreview[]> } | null>(
      'animix_home_catalog_cache_v2',
      null,
    );
    const hasCachedRows = Boolean(cached?.rows && Object.keys(cached.rows).length > 0);
    const cacheFresh = Boolean(
      hasCachedRows && cached?.ts && Date.now() - cached.ts < 10 * 60 * 1000,
    );
    if (!force && cacheFresh) {
      setXperienceLoading(false);
      return;
    }

    if (!hasCachedRows) {
      setXperienceLoading(true);
    }
    setXperienceError(null);
    try {
      const { rows } = await fetchXperienceAnimeHomeCatalogs({
        onPartial: ({ rows: partialRows }) => {
          setXperienceRows((prev) => ({ ...prev, ...partialRows }));
          setXperienceLoading(false);
        },
      });
      setXperienceRows(rows);
      writeJson('animix_home_catalog_cache_v2', { ts: Date.now(), rows });
    } catch (err) {
      if (!hasCachedRows) {
        setXperienceError(err instanceof Error ? err.message : 'Falha ao carregar catálogos reais.');
      }
    } finally {
      setXperienceLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshXperienceCatalogs(false);
  }, [refreshXperienceCatalogs]);

  useEffect(() => {
    refreshAddonCatalogs();
  }, [refreshAddonCatalogs]);

  // Consolida animes salvos em Minha lista + histórico do perfil (Continuar assistindo e episódios assistidos)
  const calendarSourceItems = useMemo<LibraryItem[]>(() => {
    const map = new Map<string, LibraryItem>();
    library.forEach((item) => {
      map.set(item.metaId, item);
    });
    continueWatching.forEach((cw) => {
      if (map.has(cw.metaId)) return;
      map.set(cw.metaId, {
        metaId: cw.metaId,
        type: cw.type,
        name: cw.name,
        year: '',
        poster: cw.poster,
        background: cw.background,
        genres: [],
        status: 'watching',
        addedAt: cw.lastUpdated || 0,
      });
    });
    watchedIds.forEach((rawId) => {
      const m = /^((?:anilist|mal|kitsu):\d+|tt\d+)/.exec(rawId);
      const baseId = m ? m[1] : rawId.includes(':') ? rawId.split(':').slice(0, 2).join(':') : rawId;
      if (!baseId || map.has(baseId)) return;
      map.set(baseId, {
        metaId: baseId,
        type: 'series',
        name: '',
        year: '',
        genres: [],
        status: 'watching',
        addedAt: 0,
      });
    });
    return Array.from(map.values());
  }, [library, continueWatching, watchedIds]);

  // Busca horários de exibição exclusivamente para animes da Minha lista e histórico do perfil
  useEffect(() => {
    let cancelled = false;
    if (calendarSourceItems.length === 0) {
      setLibraryCalendarEntries([]);
      return;
    }
    fetchAiringCalendarForLibrary(calendarSourceItems)
      .then((entries) => {
        if (!cancelled) {
          setLibraryCalendarEntries(entries);
        }
      })
      .catch(() => {
        // fallback para dados locais já carregados no catálogo
      });
    return () => {
      cancelled = true;
    };
  }, [calendarSourceItems]);

  const updateSettings = useCallback(
    (patch: Partial<NuvioSettingsState>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        scheduleRootSync({ settings: next });
        return next;
      });
    },
    [scheduleRootSync],
  );

  const updatePlayerSettings = useCallback(
    (patch: Partial<NuvioSettingsState['player']>) => {
      setSettings((prev) => {
        const next: NuvioSettingsState = {
          ...prev,
          player: {
            ...prev.player,
            ...patch,
            subtitles: {
              ...prev.player.subtitles,
              ...(patch.subtitles ?? {}),
            },
          },
        };
        scheduleRootSync({ settings: next });
        return next;
      });
    },
    [scheduleRootSync],
  );

  const updateIntegrations = useCallback(
    (patch: Partial<NuvioSettingsState['integrations']>) => {
      setSettings((prev) => {
        const next: NuvioSettingsState = {
          ...prev,
          integrations: {
            ...prev.integrations,
            ...patch,
          },
        };
        scheduleRootSync({ settings: next });
        return next;
      });
    },
    [scheduleRootSync],
  );

  const selectProfile = useCallback(
    (profile: NuvioProfile, options?: { silent?: boolean }) => {
      setActiveProfileId(profile.id);
      scheduleRootSync({ activeProfileId: profile.id });
      if (!options?.silent) {
        showToast(`Bem-vindo, ${profile.name}`);
      }
    },
    [scheduleRootSync, showToast],
  );

  const upsertProfile = useCallback(
    (input: {
      id?: number;
      name: string;
      avatarColorHex: string;
      avatarUrl?: string;
      themeId: NuvioProfile['themeId'];
      pin?: string;
      tag?: string;
    }) => {
      const cleanName = input.name.trim() || 'Perfil';
      const cleanAvatarUrl = input.avatarUrl?.trim() || undefined;
      const initials = cleanName
        .split(/\s+/)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
        .slice(0, 2);

      const cleanPin =
        input.pin && /^\d{4}$/.test(input.pin.trim()) ? input.pin.trim() : undefined;

      if (input.id) {
        setProfiles((prev) => {
          const next = prev.map((p) =>
            p.id === input.id
              ? {
                  ...p,
                  name: cleanName,
                  avatarColorHex: input.avatarColorHex,
                  avatarUrl: cleanAvatarUrl,
                  themeId: input.themeId,
                  pin: cleanPin,
                  tag: input.tag ?? p.tag,
                  initials,
                }
              : p,
          );
          scheduleRootSync({ profiles: next });
          return next;
        });
        showToast(`Perfil ${cleanName} atualizado`);
      } else {
        setProfiles((prev) => {
          const nextId = Math.max(0, ...prev.map((p) => p.id)) + 1;
          const next = [
            ...prev,
            {
              id: nextId,
              name: cleanName,
              avatarColorHex: input.avatarColorHex,
              avatarUrl: cleanAvatarUrl,
              themeId: input.themeId,
              pin: cleanPin,
              tag: input.tag ?? 'Perfil personalizado',
              initials,
            },
          ];
          scheduleRootSync({ profiles: next });
          return next;
        });
        showToast(`Perfil ${cleanName} criado`);
      }
    },
    [scheduleRootSync, showToast],
  );

  const deleteProfile = useCallback(
    (profileId: number) => {
      if (profiles.length <= 1) {
        showToast('É necessário manter ao menos um perfil.');
        return;
      }
      const key = String(profileId);
      const snap = latestSnapshotRef.current;
      const libMetaIds = (snap.libraryByProfile[key] ?? []).map((i) => i.metaId);
      const cwMetaIds = (snap.continueWatchingByProfile[key] ?? []).map((i) => i.metaId);

      setProfiles((prev) => {
        const remaining = prev.filter((p) => p.id !== profileId);
        const nextActiveId =
          activeProfileId === profileId && remaining[0] ? remaining[0].id : activeProfileId;
        if (nextActiveId !== activeProfileId) {
          setActiveProfileId(nextActiveId);
        }
        scheduleRootSync({ profiles: remaining, activeProfileId: nextActiveId });
        return remaining;
      });
      setLibraryByProfile((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setContinueWatchingByProfile((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setWatchedIdsByProfile((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setSearchHistoryByProfile((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      const uid = cloudUidRef.current;
      if (uid) {
        deleteSubprofileCloudData(uid, profileId, libMetaIds, cwMetaIds).catch(console.error);
      }
      showToast('Perfil removido');
    },
    [activeProfileId, profiles.length, scheduleRootSync, showToast],
  );

  const isInLibrary = useCallback(
    (metaId: string) => library.some((item) => item.metaId === metaId),
    [library],
  );

  const getLibraryStatus = useCallback(
    (metaId: string): LibraryStatus | null =>
      library.find((item) => item.metaId === metaId)?.status ?? null,
    [library],
  );

  const getContinueWatchingForMeta = useCallback(
    (metaId: string): ContinueWatchingItem | null =>
      continueWatching.find((item) => item.metaId === metaId) ?? null,
    [continueWatching],
  );

  const getConnectedTargetProviders = useCallback((integ: IntegrationState): ProviderId[] => {
    const isConnected = (p: ProviderId): boolean =>
      p === 'mal'
        ? integ.malConnected
        : p === 'anilist'
          ? integ.anilistConnected
          : integ.kitsuConnected;

    const targets = new Set<ProviderId>();
    if (
      (integ.librarySource === 'mal' ||
        integ.librarySource === 'anilist' ||
        integ.librarySource === 'kitsu') &&
      isConnected(integ.librarySource)
    ) {
      targets.add(integ.librarySource);
    }
    if (
      (integ.progressSource === 'mal' ||
        integ.progressSource === 'anilist' ||
        integ.progressSource === 'kitsu') &&
      isConnected(integ.progressSource)
    ) {
      targets.add(integ.progressSource);
    }
    if (
      targets.size === 0 &&
      integ.librarySource === 'animix' &&
      integ.progressSource === 'animix'
    ) {
      if (integ.malConnected) targets.add('mal');
      if (integ.anilistConnected) targets.add('anilist');
      if (integ.kitsuConnected) targets.add('kitsu');
    }
    return Array.from(targets);
  }, []);

  const resolveIdsForMeta = useCallback(
    async (
      meta: {
        id: string;
        name?: string;
        anilistId?: number;
        idMal?: number;
        kitsuId?: string | number;
      },
      provider: ProviderId,
    ): Promise<{ malId?: number; anilistId?: number; kitsuId?: string }> => {
      const anilistMatch = /^anilist:(\d+)$/.exec(meta.id);
      const malMatch = /^mal:(\d+)$/.exec(meta.id);
      const kitsuMatch = /^kitsu:(\d+)$/.exec(meta.id);

      let anilistId = meta.anilistId || (anilistMatch ? Number(anilistMatch[1]) : undefined);
      let malId = meta.idMal || (malMatch ? Number(malMatch[1]) : undefined);
      let kitsuId: string | undefined =
        meta.kitsuId !== undefined
          ? String(meta.kitsuId)
          : kitsuMatch
            ? kitsuMatch[1]
            : undefined;

      if (
        (provider === 'mal' && !malId) ||
        (provider === 'anilist' && !anilistId) ||
        (provider === 'kitsu' && !kitsuId)
      ) {
        const mappings = await resolveAnimeMappings({
          metaId: meta.id,
          anilistId,
          idMal: malId,
          kitsuId,
        }).catch(() => null);
        if (mappings) {
          malId = malId || mappings.malId;
          anilistId = anilistId || mappings.anilistId;
          kitsuId =
            kitsuId || (mappings.kitsuId !== undefined ? String(mappings.kitsuId) : undefined);
        }
      }

      if (
        meta.name &&
        ((provider === 'mal' && !malId) ||
          (provider === 'anilist' && !anilistId) ||
          (provider === 'kitsu' && !kitsuId))
      ) {
        const byTitle = await searchAnimeIdsByTitle(meta.name).catch(() => null);
        if (byTitle) {
          malId = malId || byTitle.malId;
          anilistId = anilistId || byTitle.anilistId;
        }
        if (provider === 'kitsu' && !kitsuId && anilistId) {
          const kitsuMap = await resolveAnimeMappings({ anilistId }).catch(() => null);
          if (kitsuMap?.kitsuId !== undefined) {
            kitsuId = String(kitsuMap.kitsuId);
          }
        }
      }

      return { malId, anilistId, kitsuId };
    },
    [],
  );

  const pushStatusToConfiguredTracker = useCallback(
    (
      meta: MetaPreview,
      status: LibraryStatus,
      progress?: number,
      options?: { force?: boolean; providers?: ProviderId[] },
    ) => {
      const targetProviders =
        options?.providers ?? getConnectedTargetProviders(integrationsRef.current);
      if (targetProviders.length === 0) return;

      const now = Date.now();
      const providersToPush = targetProviders.filter((provider) => {
        if (options?.force) return true;
        const key = `${provider}:${meta.id}`;
        const prev = lastTrackerPushRef.current[key];
        if (prev && prev.status === status && prev.progress === progress && now - prev.ts < 15000) {
          return false;
        }
        return true;
      });
      if (providersToPush.length === 0) return;

      for (const provider of providersToPush) {
        lastTrackerPushRef.current[`${provider}:${meta.id}`] = { status, progress, ts: now };
      }

      void (async () => {
        for (const provider of providersToPush) {
          const { malId, anilistId, kitsuId } = await resolveIdsForMeta(meta, provider);
          await pushTrackerStatusUpdate({
            provider,
            malId,
            anilistId,
            kitsuId,
            status,
            progress,
          });
        }
      })();
    },
    [getConnectedTargetProviders, resolveIdsForMeta],
  );

  const toggleLibrary = useCallback(
    (meta: MetaPreview, status: LibraryStatus = 'plan_to_watch') => {
      const uid = cloudUidRef.current;
      if (!uid) {
        showToast('Faça login com sua conta Google para usar Minha lista.');
        return;
      }
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      let added = false;
      setLibraryByProfile((prev) => {
        const current = prev[key] ?? [];
        const exists = current.some((item) => item.metaId === meta.id);
        if (exists) {
          syncLibraryDelete(uid, pid, meta.id).catch(console.error);
          showToast('Removido de Minha lista');
          return { ...prev, [key]: current.filter((item) => item.metaId !== meta.id) };
        }
        added = true;
        const entry: LibraryItem = {
          metaId: meta.id,
          type: meta.type,
          name: meta.name,
          year: meta.year,
          poster: meta.poster,
          background: meta.background,
          imdbRating: meta.imdbRating,
          genres: meta.genres,
          status,
          addedAt: Date.now(),
        };
        syncLibraryUpsert(uid, pid, entry).catch(console.error);
        showToast('Adicionado à Minha lista');
        return { ...prev, [key]: [entry, ...current] };
      });
      if (added) {
        pushStatusToConfiguredTracker(meta, status);
      }
    },
    [pushStatusToConfiguredTracker, showToast],
  );

  const removeFromLibrary = useCallback(
    (metaId: string) => {
      const uid = cloudUidRef.current;
      if (!uid) {
        showToast('Faça login com sua conta Google para usar Minha lista.');
        return;
      }
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      setLibraryByProfile((prev) => ({
        ...prev,
        [key]: (prev[key] ?? []).filter((item) => item.metaId !== metaId),
      }));
      setContinueWatchingByProfile((prev) => {
        const current = prev[key] ?? [];
        const hasCw = current.some((item) => item.metaId === metaId);
        if (!hasCw) return prev;
        cancelCwSync(pid, metaId);
        syncContinueWatchingDelete(uid, pid, metaId).catch(console.error);
        return { ...prev, [key]: current.filter((item) => item.metaId !== metaId) };
      });
      syncLibraryDelete(uid, pid, metaId).catch(console.error);
      showToast('Removido de Minha lista');
    },
    [cancelCwSync, showToast],
  );

  const setLibraryStatus = useCallback(
    (meta: MetaPreview, status: LibraryStatus) => {
      const uid = cloudUidRef.current;
      if (!uid) {
        showToast('Faça login com sua conta Google para usar Minha lista.');
        return;
      }
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      setLibraryByProfile((prev) => {
        const current = prev[key] ?? [];
        const existing = current.find((item) => item.metaId === meta.id);
        const entry: LibraryItem = existing
          ? { ...existing, status }
          : {
              metaId: meta.id,
              type: meta.type,
              name: meta.name,
              year: meta.year,
              poster: meta.poster,
              background: meta.background,
              imdbRating: meta.imdbRating,
              genres: meta.genres,
              status,
              addedAt: Date.now(),
            };
        syncLibraryUpsert(uid, pid, entry).catch(console.error);
        const nextList = existing
          ? current.map((item) => (item.metaId === meta.id ? entry : item))
          : [entry, ...current];
        return { ...prev, [key]: nextList };
      });
      pushStatusToConfiguredTracker(meta, status);
      showToast(`Movido para ${STATUS_LABELS[status]}`);
    },
    [pushStatusToConfiguredTracker, showToast],
  );

  const importTrackerLibrary = useCallback(
    (entries: SyncedTrackerEntry[]): number => {
      if (!Array.isArray(entries) || entries.length === 0) return 0;
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      const uid = cloudUidRef.current;
      const activeCwSet = new Set(
        (continueWatchingByProfileRef.current[key] ?? []).map((c) => c.metaId),
      );

      setLibraryByProfile((prev) => {
        const current = [...(prev[key] ?? [])];
        const byMetaId = new Map<string, number>();
        const byStem = new Map<string, number>();
        current.forEach((item, idx) => {
          byMetaId.set(item.metaId, idx);
          const stem = normalizeSeriesKey(item.name);
          if (stem.length >= 2 && !byStem.has(stem)) {
            byStem.set(stem, idx);
          }
        });

        for (const remote of entries) {
          const canonicalId = remote.anilistId
            ? `anilist:${remote.anilistId}`
            : remote.malId
              ? `mal:${remote.malId}`
              : remote.remoteId;
          const stem = normalizeSeriesKey(remote.name);

          let existingIdx = byMetaId.get(canonicalId);
          if (existingIdx === undefined) {
            existingIdx = byMetaId.get(remote.remoteId);
          }
          if (existingIdx === undefined && stem.length >= 2) {
            existingIdx = byStem.get(stem);
          }

          const remoteYearStr = remote.year !== undefined ? String(remote.year) : '';
          if (existingIdx !== undefined) {
            const cur = current[existingIdx]!;
            const keepWatchingStatus =
              (cur.status === 'watching' || activeCwSet.has(cur.metaId)) &&
              remote.status === 'plan_to_watch';
            const merged: LibraryItem = {
              ...cur,
              metaId: cur.metaId.startsWith('anilist:') ? cur.metaId : canonicalId,
              poster: cur.poster || remote.poster,
              background: cur.background || remote.background,
              imdbRating: cur.imdbRating ?? remote.imdbRating,
              genres: cur.genres.length > 0 ? cur.genres : remote.genres,
              year: cur.year || remoteYearStr,
              status: keepWatchingStatus ? 'watching' : remote.status,
            };
            current[existingIdx] = merged;
            byMetaId.set(merged.metaId, existingIdx);
            if (uid) syncLibraryUpsert(uid, pid, merged).catch(console.error);
          } else {
            const created: LibraryItem = {
              metaId: canonicalId,
              type: remote.type,
              name: remote.name,
              year: remoteYearStr,
              poster: remote.poster,
              background: remote.background,
              imdbRating: remote.imdbRating,
              genres: remote.genres,
              status: remote.status,
              addedAt: remote.updatedAt || Date.now(),
            };
            const newIdx = current.length;
            current.push(created);
            byMetaId.set(canonicalId, newIdx);
            if (remote.remoteId !== canonicalId) {
              byMetaId.set(remote.remoteId, newIdx);
            }
            if (stem.length >= 2 && !byStem.has(stem)) {
              byStem.set(stem, newIdx);
            }
            if (uid) syncLibraryUpsert(uid, pid, created).catch(console.error);
          }
        }

        return { ...prev, [key]: current };
      });

      return entries.length;
    },
    [],
  );

  const syncTrackerEntries = useCallback(
    async (
      provider: ProviderId,
      remoteEntries: SyncedTrackerEntry[],
    ): Promise<{ importedCount: number; pushedCount: number }> => {
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      const localLib = [...(libraryByProfileRef.current[key] ?? [])];
      const localCw = [...(continueWatchingByProfileRef.current[key] ?? [])];
      const cwByMetaId = new Map(localCw.map((c) => [c.metaId, c]));

      // Garante que itens em Continuar assistindo também sejam considerados na subida mesmo se faltarem na biblioteca
      const existingIds = new Set(localLib.map((i) => i.metaId));
      for (const cw of localCw) {
        if (!existingIds.has(cw.metaId)) {
          localLib.push({
            metaId: cw.metaId,
            type: cw.type,
            name: cw.name,
            year: '',
            poster: cw.poster,
            background: cw.background,
            genres: [],
            status: 'watching',
            addedAt: cw.lastUpdated,
          });
        }
      }

      const toPush = localLib.filter((item) => {
        const remoteMatch = findMatchingRemoteEntry(item, remoteEntries);
        if (!remoteMatch) return true;
        if (item.status === 'watching' && remoteMatch.status === 'plan_to_watch') {
          return true;
        }
        return false;
      });

      const importedCount = importTrackerLibrary(remoteEntries);

      let pushedCount = 0;
      for (const item of toPush) {
        const { malId, anilistId, kitsuId } = await resolveIdsForMeta(
          { id: item.metaId, name: item.name },
          provider,
        );
        const cw = cwByMetaId.get(item.metaId);
        let progress: number | undefined;
        if (item.status === 'watching' && cw) {
          const epNum = cw.absoluteEpisodeNumber ?? cw.episodeNumber;
          if (typeof epNum === 'number' && epNum > 0) {
            const ratio = cw.durationSeconds > 0 ? cw.positionSeconds / cw.durationSeconds : 0;
            progress = ratio >= 0.94 ? epNum : Math.max(0, epNum - 1);
          }
        }
        const ok = await pushTrackerStatusUpdate({
          provider,
          malId,
          anilistId,
          kitsuId,
          status: item.status,
          progress,
        });
        if (ok) pushedCount += 1;
      }

      return { importedCount, pushedCount };
    },
    [importTrackerLibrary, resolveIdsForMeta],
  );

  const isWatched = useCallback((id: string) => watchedIds.includes(id), [watchedIds]);

  const toggleWatched = useCallback(
    (id: string, label?: string, context?: { meta: MetaPreview; episode?: EpisodeVideo }) => {
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      const existingWatched = watchedIdsByProfileRef.current[key] ?? [];
      const markingWatched = !existingWatched.includes(id);

      setWatchedIdsByProfile((prev) => {
        const current = prev[key] ?? [];
        let next: string[];
        if (current.includes(id)) {
          showToast(label ? `${label} marcado como não visto` : 'Marcado como não visto');
          next = current.filter((item) => item !== id);
        } else {
          showToast(label ? `${label} marcado como assistido` : 'Marcado como assistido');
          next = [...current, id];
        }
        scheduleProfileStateSync(pid, { watchedIds: next });
        return { ...prev, [key]: next };
      });

      if (markingWatched && context?.meta) {
        const videos = context.meta.videos ?? [];
        const ep = context.episode;
        const epNum = ep?.absoluteEpisode ?? ep?.episode;
        const isLastEp = videos.length > 0 && ep?.id === videos[videos.length - 1]?.id;
        pushStatusToConfiguredTracker(context.meta, isLastEp ? 'completed' : 'watching', epNum, {
          force: true,
        });
      }
    },
    [pushStatusToConfiguredTracker, scheduleProfileStateSync, showToast],
  );

  // Acumula apenas segundos REAIS reproduzidos no player (ignora seeks/saltos e apenas dar play)
  const recordRealWatchTime = useCallback(
    (meta: MetaPreview, elapsedSeconds: number) => {
      if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return;
      const safeDelta = Math.min(120, Math.round(elapsedSeconds));
      if (safeDelta <= 0) return;

      const pid = activeProfileIdRef.current;
      const key = String(pid);

      setWatchStatsByProfile((prev) => {
        const current = prev[key] ?? { totalSeconds: 0, byGenre: {} };
        const nextTotal = Math.min(500000000, current.totalSeconds + safeDelta);
        const nextByGenre: Record<string, number> = { ...current.byGenre };

        const uniqueGenres = new Set<string>();
        for (const raw of meta.genres ?? []) {
          const trimmed = String(raw).trim();
          if (!trimmed) continue;
          const label = GENRE_PT_MAP[trimmed] ?? trimmed;
          uniqueGenres.add(label);
        }
        uniqueGenres.forEach((genre) => {
          nextByGenre[genre] = Math.min(500000000, (nextByGenre[genre] ?? 0) + safeDelta);
        });

        const nextStats: ProfileWatchStats = {
          totalSeconds: nextTotal,
          byGenre: nextByGenre,
        };
        scheduleProfileStateSync(pid, { watchStats: nextStats });
        return { ...prev, [key]: nextStats };
      });
    },
    [scheduleProfileStateSync],
  );

  const savePlaybackProgress = useCallback(
    (
      meta: MetaPreview,
      positionSeconds: number,
      durationSeconds: number,
      episode?: EpisodeVideo,
      stream?: StreamItem,
      options?: { immediate?: boolean },
    ) => {
      if (!durationSeconds || durationSeconds < 5) return;
      const pid = activeProfileIdRef.current;
      const profileKey = String(pid);
      const clampedPos = Math.max(0, Math.min(durationSeconds, positionSeconds));
      const progressRatio = clampedPos / durationSeconds;
      const now = Date.now();
      const uid = cloudUidRef.current;
      const immediate = Boolean(options?.immediate);

      const upsertLibraryStatus = (nextStatus: LibraryStatus, forceTimestamp = false) => {
        if (!uid) return;
        setLibraryByProfile((prev) => {
          const current = prev[profileKey] ?? [];
          const existing = current.find((item) => item.metaId === meta.id);
          if (existing && existing.status === nextStatus && !forceTimestamp) {
            return prev;
          }
          const entry: LibraryItem = existing
            ? {
                ...existing,
                name: meta.name || existing.name,
                year: meta.year || existing.year,
                poster: meta.poster || existing.poster,
                background: meta.background || existing.background,
                imdbRating: meta.imdbRating ?? existing.imdbRating,
                genres: meta.genres?.length ? meta.genres : existing.genres,
                status: nextStatus,
                addedAt: now,
              }
            : {
                metaId: meta.id,
                type: meta.type,
                name: meta.name,
                year: meta.year,
                poster: meta.poster,
                background: meta.background,
                imdbRating: meta.imdbRating,
                genres: meta.genres,
                status: nextStatus,
                addedAt: now,
              };
          if (uid && (!existing || existing.status !== nextStatus)) {
            syncLibraryUpsert(uid, pid, entry).catch(console.error);
          }
          const rest = current.filter((item) => item.metaId !== meta.id);
          return { ...prev, [profileKey]: [entry, ...rest] };
        });
      };

      const wasAlreadyWatching = (libraryByProfileRef.current[profileKey] ?? []).some(
        (item) => item.metaId === meta.id && item.status === 'watching',
      );

      if (progressRatio >= 0.94) {
        const targetId = episode ? episode.id : meta.id;
        setWatchedIdsByProfile((prev) => {
          const current = prev[profileKey] ?? [];
          if (current.includes(targetId)) return prev;
          const next = [...current, targetId];
          scheduleProfileStateSync(pid, { watchedIds: next });
          return { ...prev, [profileKey]: next };
        });

        const finishedEpNum = episode?.absoluteEpisode ?? episode?.episode;

        // Se for filme ou último episódio, move para Assistidos e limpa de Continuar assistindo
        if (meta.type === 'movie' || !episode || !meta.videos || meta.videos.length === 0) {
          cancelCwSync(pid, meta.id);
          setContinueWatchingByProfile((prev) => {
            const current = prev[profileKey] ?? [];
            const filtered = current.filter((item) => item.metaId !== meta.id);
            return filtered.length === current.length ? prev : { ...prev, [profileKey]: filtered };
          });
          if (uid) syncContinueWatchingDelete(uid, pid, meta.id).catch(console.error);
          upsertLibraryStatus('completed', true);
          pushStatusToConfiguredTracker(meta, 'completed', finishedEpNum, { force: true });
          return;
        }

        const currentIndex = meta.videos.findIndex((v) => v.id === episode.id);
        const nextEp = currentIndex >= 0 ? meta.videos[currentIndex + 1] : undefined;
        if (!nextEp) {
          cancelCwSync(pid, meta.id);
          setContinueWatchingByProfile((prev) => {
            const current = prev[profileKey] ?? [];
            const filtered = current.filter((item) => item.metaId !== meta.id);
            return filtered.length === current.length ? prev : { ...prev, [profileKey]: filtered };
          });
          if (uid) syncContinueWatchingDelete(uid, pid, meta.id).catch(console.error);
          upsertLibraryStatus('completed', true);
          pushStatusToConfiguredTracker(meta, 'completed', finishedEpNum, { force: true });
          return;
        }

        // Avança Continuar assistindo automaticamente para o próximo episódio
        const nextDurSec = (nextEp.runtimeMinutes ?? meta.runtimeMinutes ?? 24) * 60;
        const nextEntry: ContinueWatchingItem = {
          id: `cw:${meta.id}:${nextEp.season}:${nextEp.episode}`,
          metaId: meta.id,
          type: meta.type,
          name: meta.name,
          poster: meta.poster,
          background: meta.background,
          seasonNumber: nextEp.season,
          episodeNumber: nextEp.episode,
          absoluteEpisodeNumber: nextEp.absoluteEpisode,
          episodeTitle: nextEp.title,
          positionSeconds: 0,
          durationSeconds: nextDurSec,
          lastUpdated: now,
          providerName: stream?.quality
            ? `${stream.providerTag ?? stream.addonName} · ${stream.quality}`
            : undefined,
          sampleVideoUrl: undefined,
        };
        setContinueWatchingByProfile((prev) => {
          const current = prev[profileKey] ?? [];
          const filtered = current.filter((item) => item.metaId !== meta.id);
          return { ...prev, [profileKey]: [nextEntry, ...filtered].slice(0, 12) };
        });
        upsertLibraryStatus('watching', true);
        pushStatusToConfiguredTracker(meta, 'watching', finishedEpNum, { force: true });
        scheduleCwSync(pid, nextEntry, true);
        return;
      }

      const key = episode ? `cw:${meta.id}:${episode.season}:${episode.episode}` : `cw:${meta.id}`;
      const entry: ContinueWatchingItem = {
        id: key,
        metaId: meta.id,
        type: meta.type,
        name: meta.name,
        poster: meta.poster,
        background: meta.background,
        seasonNumber: episode?.season,
        episodeNumber: episode?.episode,
        absoluteEpisodeNumber: episode?.absoluteEpisode,
        episodeTitle: episode?.title,
        positionSeconds: clampedPos,
        durationSeconds,
        lastUpdated: now,
        providerName: stream?.quality
          ? `${stream.providerTag ?? stream.addonName} · ${stream.quality}`
          : undefined,
        sampleVideoUrl: stream?.url ?? meta.sampleVideoUrl,
      };

      setContinueWatchingByProfile((prev) => {
        const current = prev[profileKey] ?? [];
        const filtered = current.filter((item) => item.metaId !== meta.id);
        return { ...prev, [profileKey]: [entry, ...filtered].slice(0, 12) };
      });
      // Garante sincronização imediata com a aba "Assistindo" de Minha lista e com o tracker conectado
      upsertLibraryStatus('watching', false);
      const currentEpNum = episode?.absoluteEpisode ?? episode?.episode;
      const progressBeforeCurrent =
        !wasAlreadyWatching && typeof currentEpNum === 'number' && currentEpNum > 1
          ? currentEpNum - 1
          : undefined;
      pushStatusToConfiguredTracker(meta, 'watching', progressBeforeCurrent);
      scheduleCwSync(pid, entry, immediate);
    },
    [cancelCwSync, pushStatusToConfiguredTracker, scheduleCwSync, scheduleProfileStateSync],
  );

  const removeContinueWatching = useCallback(
    (id: string) => {
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      setContinueWatchingByProfile((prev) => {
        const current = prev[key] ?? [];
        const target = current.find((item) => item.id === id);
        if (target) {
          cancelCwSync(pid, target.metaId);
          const uid = cloudUidRef.current;
          if (uid) {
            syncContinueWatchingDelete(uid, pid, target.metaId).catch(console.error);
          }
        }
        return { ...prev, [key]: current.filter((item) => item.id !== id) };
      });
      showToast('Removido de Continuar assistindo');
    },
    [cancelCwSync, showToast],
  );

  const addAddon = useCallback(
    async (rawUrl: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const { url, manifest } = await fetchAddonManifest(rawUrl);
        if (addons.some((a) => a.id === manifest.id || a.url === url)) {
          return { ok: false, message: `${manifest.name} já está instalado.` };
        }
        const entry: InstalledAddon = {
          id: manifest.id,
          url,
          manifest,
          enabled: true,
          installedAt: Date.now(),
        };
        setAddons((prev) => [...prev, entry]);
        const uid = cloudUidRef.current;
        if (uid) syncAddonUpsert(uid, entry).catch(console.error);
        showToast(`${manifest.name} instalado`);
        return { ok: true, message: `${manifest.name} foi validado e adicionado com sucesso.` };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Não foi possível acessar o manifest do addon.';
        return { ok: false, message };
      }
    },
    [addons, showToast],
  );

  const toggleAddon = useCallback(
    (addonId: string) => {
      setAddons((prev) => {
        const target = prev.find((a) => a.id === addonId);
        if (target?.cannotDisable) {
          showToast(`${target.manifest.name} é um addon padrão e não pode ser desativado.`);
          return prev;
        }
        const next = prev.map((a) => (a.id === addonId ? { ...a, enabled: !a.enabled } : a));
        const updated = next.find((a) => a.id === addonId);
        const uid = cloudUidRef.current;
        if (uid && updated) syncAddonUpsert(uid, updated).catch(console.error);
        return next;
      });
    },
    [showToast],
  );

  const removeAddon = useCallback(
    (addonId: string) => {
      const target = addons.find((a) => a.id === addonId);
      if (target?.cannotDisable || target?.isBuiltIn) {
        showToast(`${target?.manifest.name ?? 'Este addon'} é padrão e não pode ser removido.`);
        return;
      }
      setAddons((prev) => prev.filter((a) => a.id !== addonId));
      const uid = cloudUidRef.current;
      if (uid) syncAddonDelete(uid, addonId).catch(console.error);
      showToast('Addon removido');
    },
    [addons, showToast],
  );

  const refreshAddon = useCallback(
    async (addonId: string) => {
      const target = addons.find((a) => a.id === addonId);
      if (!target) return;
      try {
        const { manifest } = await fetchAddonManifest(target.url);
        const updated: InstalledAddon = { ...target, manifest };
        setAddons((prev) =>
          prev.map((a) => (a.id === addonId ? updated : a)),
        );
        const uid = cloudUidRef.current;
        if (uid) syncAddonUpsert(uid, updated).catch(console.error);
        showToast(`${manifest.name} atualizado`);
      } catch {
        showToast(`Não foi possível atualizar ${target.manifest.name}`);
      }
    },
    [addons, showToast],
  );

  const autoClearRanRef = useRef(false);
  useEffect(() => {
    if (autoClearRanRef.current) return;
    autoClearRanRef.current = true;
    const interval = settings.player.autoClearCacheInterval ?? 'off';
    const lastAt = settings.player.lastCacheClearedAt ?? 0;
    if (isAutoClearCacheDue(interval, lastAt, Date.now(), true)) {
      void clearAllAppCaches().then(() => {
        setSettings((prev) => ({
          ...prev,
          player: { ...prev.player, lastCacheClearedAt: Date.now() },
        }));
      });
    }
  }, [settings.player.autoClearCacheInterval, settings.player.lastCacheClearedAt]);

  const applyDownloadProgressEvent = useCallback(
    (ev: {
      id: string;
      status: DownloadItem['status'];
      progress: number;
      downloadedBytes: number;
      totalBytes: number;
      localPath: string;
      playbackUrl: string;
      folderPath: string;
      error?: string;
    }) => {
      setDownloads((prev) =>
        prev.map((d) => {
          if (d.id !== ev.id) return d;
          return {
            ...d,
            status: ev.status,
            progress: ev.status === 'completed' ? 100 : ev.progress >= 0 ? ev.progress : d.progress,
            downloadedBytes: ev.downloadedBytes > 0 ? ev.downloadedBytes : d.downloadedBytes,
            totalBytes: ev.totalBytes > 0 ? ev.totalBytes : d.totalBytes,
            sizeBytes: ev.totalBytes > 0 ? ev.totalBytes : ev.downloadedBytes > 0 ? ev.downloadedBytes : d.sizeBytes,
            localPath: ev.localPath || d.localPath,
            playbackUrl: ev.playbackUrl || d.playbackUrl,
            folderPath: ev.folderPath || d.folderPath,
            isCachedInWeb: ev.localPath?.startsWith('https://animix.offline/') ? true : d.isCachedInWeb,
            errorMessage: ev.status === 'failed' ? ev.error || 'Falha ao baixar arquivo.' : undefined,
          };
        }),
      );
      if (ev.status === 'completed') {
        showToast('Download concluído! Disponível em Downloads offline.');
      }
    },
    [showToast],
  );

  useEffect(() => onNativeDownloadProgress(applyDownloadProgressEvent), [applyDownloadProgressEvent]);

  const enqueueDownload = useCallback(
    (meta: MetaPreview, stream: StreamItem, episode?: EpisodeVideo): boolean => {
      const targetUrl = (stream.url || stream.externalUrl || '').trim();
      if (!targetUrl && !stream.infoHash) {
        showToast('Esta fonte não possui link direto disponível para download.');
        return false;
      }

      const id = episode ? `dl-${episode.id}` : `dl-${meta.id}`;
      const epLabel = episode
        ? episode.absoluteEpisode && episode.absoluteEpisode !== episode.episode
          ? `Ep. ${episode.absoluteEpisode} (T${episode.season} E${episode.episode}) · ${episode.title}`
          : `T${episode.season} E${episode.episode} · ${episode.title}`
        : undefined;
      const realBytes = parseSizeLabelToBytes(stream.sizeLabel);
      const isMagnet = targetUrl.startsWith('magnet:') || (!targetUrl && Boolean(stream.infoHash));
      const magnetUrl = stream.infoHash
        ? stream.infoHash.startsWith('magnet:')
          ? stream.infoHash
          : `magnet:?xt=urn:btih:${stream.infoHash}`
        : targetUrl;

      setDownloads((prev) => {
        const filtered = prev.filter((d) => d.id !== id);
        return [
          {
            id,
            metaId: meta.id,
            type: meta.type,
            title: meta.name,
            episodeLabel: epLabel,
            episodeId: episode?.id,
            seasonNumber: episode?.season,
            episodeNumber: episode?.episode,
            poster: meta.poster,
            background: meta.background,
            sizeBytes: realBytes,
            downloadedBytes: 0,
            totalBytes: realBytes,
            progress: isMagnet ? 100 : 0,
            status: isMagnet ? 'completed' : 'downloading',
            quality: `${stream.quality} ${stream.codec ?? ''}`.trim(),
            createdAt: Date.now(),
            videoUrl: isMagnet ? magnetUrl : targetUrl,
            sourceStreamId: stream.id,
          },
          ...filtered,
        ];
      });

      void startInAppMediaDownload(id, meta, stream, episode, applyDownloadProgressEvent).then((res) => {
        if (!res.success) {
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === id ? { ...d, status: 'failed', errorMessage: res.message } : d,
            ),
          );
          showToast(res.message);
        } else {
          if (res.folderPath) {
            setDownloads((prev) =>
              prev.map((d) =>
                d.id === id ? { ...d, folderPath: res.folderPath, mimeType: res.mimeType } : d,
              ),
            );
          }
          showToast(res.message);
        }
      });

      return true;
    },
    [applyDownloadProgressEvent, showToast],
  );

  const toggleDownloadPause = useCallback(
    (id: string) => {
      const target = downloads.find((d) => d.id === id);
      if (!target || target.status === 'completed') return;
      if (target.status === 'downloading') {
        pauseInAppDownload(id);
        setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, status: 'paused' } : d)));
        return;
      }
      if (!target.videoUrl) return;
      const metaStub: MetaPreview = {
        id: target.metaId,
        type: target.type,
        name: target.title,
        year: '',
        poster: target.poster,
        background: target.background,
        description: '',
        genres: [],
      };
      const qualityMatch: StreamItem['quality'] = /4k|2160/i.test(target.quality)
        ? '4K'
        : /1080/i.test(target.quality)
          ? '1080p'
          : /720/i.test(target.quality)
            ? '720p'
            : /sd|480/i.test(target.quality)
              ? 'SD'
              : 'HD';
      const streamStub: StreamItem = {
        id: target.sourceStreamId || target.id,
        addonId: 'downloads',
        addonName: 'Download',
        title: target.title,
        subtitle: target.quality,
        url: target.videoUrl,
        quality: qualityMatch,
        isDirectPlayable: true,
      };
      setDownloads((prev) =>
        prev.map((d) => (d.id === id ? { ...d, status: 'downloading', errorMessage: undefined } : d)),
      );
      void startInAppMediaDownload(id, metaStub, streamStub, undefined, applyDownloadProgressEvent);
    },
    [applyDownloadProgressEvent, downloads],
  );

  const retryDownload = useCallback(
    (id: string) => {
      toggleDownloadPause(id);
    },
    [toggleDownloadPause],
  );

  const removeDownload = useCallback(
    (id: string) => {
      const target = downloads.find((d) => d.id === id);
      void deleteInAppDownload(id, target?.localPath);
      setDownloads((prev) => prev.filter((d) => d.id !== id));
      showToast('Download excluído');
    },
    [downloads, showToast],
  );

  const saveCollection = useCallback(
    (collectionItem: NuvioCollection) => {
      setCollections((prev) => {
        const exists = prev.some((c) => c.id === collectionItem.id);
        if (exists) {
          return prev.map((c) => (c.id === collectionItem.id ? collectionItem : c));
        }
        return [collectionItem, ...prev];
      });
      const uid = cloudUidRef.current;
      if (uid) syncCollectionUpsert(uid, collectionItem).catch(console.error);
      showToast(`Coleção "${collectionItem.title}" salva`);
    },
    [showToast],
  );

  const deleteCollection = useCallback(
    (id: string) => {
      setCollections((prev) => prev.filter((c) => c.id !== id));
      const uid = cloudUidRef.current;
      if (uid) syncCollectionDelete(uid, id).catch(console.error);
      showToast('Coleção excluída');
    },
    [showToast],
  );

  const toggleCalendarWatched = useCallback((id: string) => {
    setCalendarWatchedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const addSearchHistory = useCallback(
    (term: string) => {
      const clean = term.trim();
      if (!clean) return;
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      setSearchHistoryByProfile((prev) => {
        const current = prev[key] ?? [];
        const next = [clean, ...current.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
        scheduleProfileStateSync(pid, { searchHistory: next });
        return { ...prev, [key]: next };
      });
    },
    [scheduleProfileStateSync],
  );

  const removeSearchHistory = useCallback(
    (term: string) => {
      const pid = activeProfileIdRef.current;
      const key = String(pid);
      setSearchHistoryByProfile((prev) => {
        const current = prev[key] ?? [];
        const next = current.filter((t) => t !== term);
        scheduleProfileStateSync(pid, { searchHistory: next });
        return { ...prev, [key]: next };
      });
    },
    [scheduleProfileStateSync],
  );

  const addPartyMessage = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const msg: PartyMessage = {
        id: `msg-${Date.now()}`,
        user: 'Você',
        text: clean,
        time: formatClockHHMM(new Date()),
        color: activeProfile.avatarColorHex,
      };
      setPartyMessages((prev) => [...prev, msg]);
    },
    [activeProfile.avatarColorHex],
  );

  const allKnownMeta = useMemo(() => {
    const map = new Map<string, MetaPreview>();
    Object.values(xperienceRows).forEach((list) => {
      list.forEach((m) => {
        if (!map.has(m.id)) map.set(m.id, m);
      });
    });
    Object.values(addonCatalogs).forEach((list) => {
      list.forEach((m) => {
        if (!map.has(m.id)) map.set(m.id, m);
      });
    });
    return unifyAnimeSeriesList(Array.from(map.values()));
  }, [xperienceRows, addonCatalogs]);

  // Calendário contém animes salvos em Minha lista ou no histórico do perfil ativo
  const calendar = useMemo<CalendarEntry[]>(() => {
    if (calendarSourceItems.length === 0) return [];
    const allowedMap = new Map(calendarSourceItems.map((item) => [item.metaId, item]));
    const byMeta = new Map<string, CalendarEntry>();

    libraryCalendarEntries.forEach((entry) => {
      if (!allowedMap.has(entry.metaId)) return;
      byMeta.set(entry.metaId, {
        ...entry,
        watched: Boolean(calendarWatchedMap[entry.id]),
      });
    });

    // Complemento instantâneo para itens da lista/histórico que já estão em memória no catálogo
    allKnownMeta.forEach((anime) => {
      const sourceItem = allowedMap.get(anime.id);
      if (!sourceItem || byMeta.has(anime.id)) return;
      if (!anime.nextAiringAt || !anime.nextAiringEpisode) return;
      const dt = new Date(anime.nextAiringAt * 1000);
      const isoDate = dt.toISOString().slice(0, 10);
      const airTime = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const id = `cal:${anime.id}:${anime.nextAiringEpisode}`;
      const detectedSeason =
        parseAnimeSeasonFromTitle(sourceItem.name) ||
        parseAnimeSeasonFromTitle(anime.name) ||
        1;
      byMeta.set(anime.id, {
        id,
        metaId: anime.id,
        type: sourceItem.type,
        seriesName: sourceItem.name || anime.name,
        episodeTitle: `Episódio ${anime.nextAiringEpisode}`,
        seasonNumber: detectedSeason,
        episodeNumber: anime.nextAiringEpisode,
        airDate: isoDate,
        airTime,
        airingAt: anime.nextAiringAt,
        poster: sourceItem.poster || anime.poster,
        background: sourceItem.background || anime.background,
        watched: Boolean(calendarWatchedMap[id]),
      });
    });

    return Array.from(byMeta.values()).sort((a, b) =>
      `${a.airDate} ${a.airTime}`.localeCompare(`${b.airDate} ${b.airTime}`),
    );
  }, [calendarSourceItems, libraryCalendarEntries, allKnownMeta, calendarWatchedMap]);

  const mergePeople = useCallback((incoming: Record<string, PersonProfile>) => {
    if (Object.keys(incoming).length === 0) return;
    setPeopleMap((prev) => ({ ...prev, ...incoming }));
  }, []);

  const resolveMeta = useCallback(
    async (type: MediaType, id: string, hintMeta?: MetaPreview): Promise<MetaPreview | null> => {
      const local = hintMeta ?? allKnownMeta.find((m) => m.id === id);

      const ensurePtMeta = async (item: MetaPreview | null): Promise<MetaPreview | null> => {
        if (!item) return null;
        if (item.description && !isLikelyPortuguese(item.description)) {
          try {
            const ptDesc = await translateToPtBr(item.description);
            if (ptDesc && ptDesc !== item.description) {
              return { ...item, description: ptDesc };
            }
          } catch {
            // mantém descrição atual se tradução falhar
          }
        }
        return item;
      };

      const tryResolveAniListId = async (
        anilistNum: number,
        requireTitleMatch = !id.startsWith('tt'),
      ): Promise<MetaPreview | null> => {
        if (!Number.isFinite(anilistNum) || anilistNum <= 0) return null;
        try {
          const detailed = await fetchRealAnimeDetails(anilistNum);
          if (detailed) {
            if (requireTitleMatch && local?.name) {
              const localKeys = new Set(
                [local.name, ...(local.altTitles ?? [])]
                  .map((t) => normalizeSeriesKey(t))
                  .filter((k) => k.length >= 2),
              );
              const detailKeys = [detailed.meta.name, ...(detailed.meta.altTitles ?? [])]
                .map((t) => normalizeSeriesKey(t))
                .filter((k) => k.length >= 2);
              const sharesTitle =
                localKeys.size === 0 || detailKeys.some((dk) => localKeys.has(dk));
              if (!sharesTitle) {
                return null;
              }
            }
            mergePeople(detailed.people);
            const preservedImdb = id.startsWith('tt') ? id : local?.imdbId;
            return {
              ...detailed.meta,
              imdbId: detailed.meta.imdbId ?? preservedImdb,
              kitsuId: detailed.meta.kitsuId ?? local?.kitsuId,
              idMal: detailed.meta.idMal ?? local?.idMal,
            };
          }
        } catch {
          // fallback abaixo
        }
        return null;
      };

      if (id.startsWith('anilist:')) {
        const numericId = Number(id.replace('anilist:', ''));
        const detailed = await tryResolveAniListId(numericId);
        if (detailed) return detailed;
        if (local) {
          return fetchQuickEpisodesFromAniZip(numericId, local);
        }
        return null;
      }

      if (local?.anilistId) {
        const detailed = await tryResolveAniListId(local.anilistId);
        if (detailed) return detailed;
      }

      // 1. Tenta mapeamento oficial via AniZip (imdb_id / kitsu_id / mal_id -> anilist_id exato)
      try {
        const mappings = await resolveAnimeMappings({
          metaId: id,
          kitsuId: local?.kitsuId,
          idMal: local?.idMal,
        });
        if (mappings?.anilistId) {
          const detailed = await tryResolveAniListId(mappings.anilistId);
          if (detailed) return detailed;
        }
      } catch {
        // segue para meta de addon / busca por título estrita
      }

      let candidateName = local?.name;
      let candidateType = local?.type ?? type;
      let fetchedAddonMeta: MetaPreview | null = null;

      if (!candidateName) {
        const metaAddons = addons.filter(
          (a) =>
            a.enabled &&
            a.manifest.resources.some((r) => (typeof r === 'string' ? r === 'meta' : r.name === 'meta')),
        );
        for (const addon of metaAddons) {
          try {
            const fetched = await fetchAddonMeta(addon, type, id);
            if (fetched) {
              fetchedAddonMeta = fetched;
              candidateName = fetched.name;
              candidateType = fetched.type;
              break;
            }
          } catch {
            // tenta o próximo addon
          }
        }
      }

      if (candidateName) {
        const targetKeys = new Set(
          [candidateName, ...(local?.altTitles ?? []), ...(fetchedAddonMeta?.altTitles ?? [])]
            .map((t) => normalizeSeriesKey(t))
            .filter((k) => k.length >= 2),
        );
        const isStrictTitleMatch = (item: MetaPreview) => {
          const candKeys = [item.name, ...(item.altTitles ?? [])]
            .map((t) => normalizeSeriesKey(t))
            .filter((k) => k.length >= 2);
          return candKeys.some((ck) => targetKeys.has(ck));
        };

        const knownAniList = allKnownMeta.find(
          (m) =>
            m.id.startsWith('anilist:') &&
            m.type === candidateType &&
            isStrictTitleMatch(m),
        );
        if (knownAniList?.anilistId) {
          const detailed = await tryResolveAniListId(knownAniList.anilistId);
          if (detailed) return detailed;
        }

        try {
          const cleanQuery = stripSeasonSuffix(candidateName);
          const searched = await searchRealAnime(cleanQuery);
          const matched = searched.find(
            (m) =>
              m.anilistId &&
              m.type === candidateType &&
              isStrictTitleMatch(m),
          );
          if (matched?.anilistId) {
            const detailed = await tryResolveAniListId(matched.anilistId);
            if (detailed) return detailed;
          }
        } catch {
          // fallback para meta do addon caso AniList falhe
        }
      }

      if (fetchedAddonMeta) return ensurePtMeta(fetchedAddonMeta);
      if (local && (local.videos || local.type === 'movie')) {
        return ensurePtMeta(local);
      }

      const metaAddons = addons.filter(
        (a) =>
          a.enabled &&
          a.manifest.resources.some((r) => (typeof r === 'string' ? r === 'meta' : r.name === 'meta')),
      );
      for (const addon of metaAddons) {
        try {
          const fetched = await fetchAddonMeta(addon, type, id);
          if (fetched) return ensurePtMeta(fetched);
        } catch {
          // tenta o próximo addon
        }
      }
      return ensurePtMeta(local ?? null);
    },
    [addons, allKnownMeta, mergePeople],
  );

  const homeSections = useMemo<HomeCatalogSection[]>(() => {
    const knownById = new Map(allKnownMeta.map((m) => [m.id, m]));
    const activeProfileKey = String(activeProfileId);
    const activeLib = libraryByProfile[activeProfileKey] ?? [];
    const activeCw = continueWatchingByProfile[activeProfileKey] ?? [];
    const activeWatchedSet = new Set(watchedIdsByProfile[activeProfileKey] ?? []);

    // Calcula gêneros favoritos a partir da lista, histórico e tempo assistido do perfil
    const genreScores = new Map<string, number>();
    const seedIds = new Set<string>();
    activeLib.forEach((entry) => {
      seedIds.add(entry.metaId);
      const genres = entry.genres.length > 0 ? entry.genres : knownById.get(entry.metaId)?.genres ?? [];
      genres.forEach((g) => genreScores.set(g, (genreScores.get(g) ?? 0) + 3));
    });
    activeCw.forEach((cw) => {
      seedIds.add(cw.metaId);
      (knownById.get(cw.metaId)?.genres ?? []).forEach((g) =>
        genreScores.set(g, (genreScores.get(g) ?? 0) + 2),
      );
    });
    const activeWatchStats = watchStatsByProfile[activeProfileKey];
    if (activeWatchStats?.byGenre) {
      Object.entries(activeWatchStats.byGenre).forEach(([g, sec]) => {
        if (sec > 0) genreScores.set(g, (genreScores.get(g) ?? 0) + Math.min(10, sec / 180));
      });
    }

    const recommendedPool = Array.from(
      new Map(
        [
          ...(xperienceRows['anime_best_series'] ?? []),
          ...(xperienceRows['anime_favorites'] ?? []),
          ...(xperienceRows['kb_crunchyroll_top50_series'] ?? []),
          ...(xperienceRows['anime_trending_series'] ?? []),
          ...(xperienceRows['anime_this_season'] ?? []),
        ].map((m) => [m.id, m]),
      ).values(),
    );

    const recommendedItems = recommendedPool
      .filter((item) => !activeWatchedSet.has(item.id) && !seedIds.has(item.id))
      .map((item) => {
        const genreMatch = item.genres.reduce((sum, g) => sum + (genreScores.get(g) ?? 0), 0);
        const ratingBoost = item.imdbRating ?? 7.5;
        return { item, score: genreMatch * 2 + ratingBoost };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 16)
      .map((x) => x.item);

    const baseList: HomeCatalogSection[] = [
      {
        id: 'continue_watching',
        title: 'Continuar assistindo',
        type: 'mixed',
        source: 'builtin',
        kind: 'continue_watching',
        items: [],
        tileShape: 'wide',
        enabled: true,
        customizableShape: false,
      },
      {
        id: 'recommended_for_you',
        title: 'Recomendados para você',
        type: 'series',
        source: 'builtin',
        kind: 'catalog',
        items: recommendedItems.length > 0 ? recommendedItems : (xperienceRows['anime_best_series'] ?? []),
        tileShape: 'poster',
        enabled: true,
        customizableShape: false,
      },
      {
        id: 'calendar_upcoming',
        title: 'Próximos episódios',
        type: 'series',
        source: 'builtin',
        kind: 'calendar',
        items: [],
        tileShape: 'wide',
        enabled: true,
        customizableShape: false,
      },
      {
        id: 'xperience_folders',
        title: 'Categorias',
        type: 'mixed',
        source: 'collection',
        kind: 'collections',
        items: [],
        tileShape: 'wide',
        enabled: true,
        customizableShape: false,
      },
      ...XPERIENCE_ANIME_ROWS.map((row) => ({
        id: row.id,
        title: row.title,
        type: row.type,
        source: 'xperience' as const,
        kind: 'catalog' as const,
        catalogId: row.id,
        items: unifyAnimeSeriesList(xperienceRows[row.id] ?? []),
        tileShape: row.defaultShape,
        enabled: true,
        customizableShape: false,
      })),
    ];

    Object.entries(addonCatalogs).forEach(([key, items]) => {
      const [addonId, catType, catId] = key.split(':');
      if (
        addonId === 'com.linvo.cinemeta' ||
        addonId === 'com.fenixflix' ||
        addonId === 'org.m3umux' ||
        addonId === 'com.froststream'
      ) {
        return;
      }
      if (addonId === ANIME_CATALOGS_ADDON_ID && !ANIME_CATALOGS_HOME_IDS.has(catId)) return;
      const unified = unifyAnimeSeriesList(items);
      if (unified.length < 4) return;
      const addon = addons.find((a) => a.id === addonId);
      if (!addon || !addon.enabled) return;

      const ptEntry =
        addonId === ANIME_CATALOGS_ADDON_ID ? ANIME_CATALOGS_BY_ID.get(catId) : undefined;
      const catDef = addon.manifest.catalogs?.find((c) => c.id === catId && c.type === catType);
      const defaultTitle =
        ptEntry?.titlePt ??
        catDef?.name ??
        `${addon.manifest.name ?? 'Addon'} ${catType === 'movie' ? 'Filmes' : 'Animes'}`;

      baseList.push({
        id: key,
        title: defaultTitle,
        subtitle: ptEntry?.sourceName ?? addon.manifest.name ?? 'Addon externo',
        type: ptEntry?.mediaType ?? (catType === 'movie' ? 'movie' : 'series'),
        source: 'addon',
        kind: 'catalog',
        addonId,
        catalogId: catId,
        items: unified,
        tileShape: ptEntry?.tileShape ?? 'poster',
        enabled: true,
        customizableShape: false,
      });
    });

    const orderMap = new Map<string, number>();
    DEFAULT_HOME_ORDER.forEach((id, idx) => orderMap.set(id, idx));

    return [...baseList].sort((a, b) => {
      const posA = orderMap.has(a.id) ? orderMap.get(a.id)! : 1000 + baseList.indexOf(a);
      const posB = orderMap.has(b.id) ? orderMap.get(b.id)! : 1000 + baseList.indexOf(b);
      return posA - posB;
    });
  }, [
    addonCatalogs,
    addons,
    xperienceRows,
    allKnownMeta,
    activeProfileId,
    libraryByProfile,
    continueWatchingByProfile,
    watchedIdsByProfile,
    watchStatsByProfile,
  ]);

  return {
    profiles,
    activeProfile,
    cloudUser,
    authReady,
    cloudSyncing,
    lastSyncedAt,
    signInCloud,
    signOutCloud,
    people: peopleMap,
    settings,
    addons,
    library,
    continueWatching,
    watchedIds,
    watchStats,
    collections,
    downloads,
    calendar,
    searchHistory,
    partyCode,
    partyMessages,
    catalogsLoading: catalogsLoading || xperienceLoading,
    xperienceLoading,
    xperienceError,
    xperienceFolders: XPERIENCE_ANIME_FOLDERS,
    allKnownMeta,
    homeSections,
    toast,
    showToast,
    updateSettings,
    updatePlayerSettings,
    updateIntegrations,
    selectProfile,
    upsertProfile,
    deleteProfile,
    isInLibrary,
    getLibraryStatus,
    getContinueWatchingForMeta,
    toggleLibrary,
    removeFromLibrary,
    setLibraryStatus,
    importTrackerLibrary,
    syncTrackerEntries,
    isWatched,
    toggleWatched,
    recordRealWatchTime,
    savePlaybackProgress,
    removeContinueWatching,
    addAddon,
    toggleAddon,
    removeAddon,
    refreshAddon,
    refreshAddonCatalogs,
    refreshXperienceCatalogs: () => refreshXperienceCatalogs(true),
    enqueueDownload,
    toggleDownloadPause,
    retryDownload,
    removeDownload,
    saveCollection,
    deleteCollection,
    toggleCalendarWatched,
    addSearchHistory,
    removeSearchHistory,
    addPartyMessage,
    resolveMeta,
    mergePeople,
  };
}
