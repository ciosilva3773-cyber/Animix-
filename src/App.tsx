import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppNotificationItem,
  AppScreenTab,
  ContinueWatchingItem,
  DownloadItem,
  EpisodeVideo,
  LibraryStatus,
  MediaType,
  MetaPreview,
  PlayerLaunchData,
  StreamItem,
  WatchRoomDoc,
  XperienceFolder,
} from './types/nuvio';
import { useNuvioStore } from './store/useNuvioStore';
import { useWatchParty } from './hooks/useWatchParty';
import { useVerticalElasticScroll } from './hooks/useElasticOverscroll';
import { buildDemoStreamsForMeta, HERO_IDS } from './data/seedCatalog';
import { resolveStreamsForAnime } from './services/stremio';
import { openMagnetLink, resolveOfflinePlaybackUrl } from './services/downloadService';
import { fetchQuickEpisodesFromAniZip, normalizeSeriesKey } from './services/xperienceAnime';
import {
  formatEpisodeReleaseHint,
  isUnreleasedAnime,
  isUnreleasedEpisode,
} from './utils/animeStatus';
import { FloatingNav } from './components/FloatingNav';
import { HomeView } from './components/HomeView';
import { SearchView } from './components/SearchView';
import { DiscoverView } from './components/DiscoverView';
import { LibraryView } from './components/LibraryView';
import { DetailsView } from './components/DetailsView';
import { PersonView } from './components/PersonView';
import { PartyView } from './components/PartyView';
import { StreamsModal } from './components/StreamsModal';
import { PlayerView } from './components/PlayerView';
import { SettingsView, type SettingsPanel } from './components/SettingsView';
import { ProfileSwitcherModal } from './components/ProfileGate';
import { CalendarModal } from './components/CalendarModal';
import { DownloadsModal } from './components/DownloadsModal';
import { NotificationsModal } from './components/NotificationsModal';
import { XperienceFolderModal } from './components/XperienceFolderModal';
import { ToastHost } from './components/ToastHost';
import { AnimixLoader, TopProgressBar } from './components/AnimixLoader';
import { OfflineIndicator, UpdateBanner } from './components/UpdateBanner';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useNotifications } from './hooks/useNotifications';
import { App as CapApp } from '@capacitor/app';

export default function App() {
  const store = useNuvioStore();
  const updater = useAppUpdater();
  const watchParty = useWatchParty({
    cloudUser: store.cloudUser,
    activeProfile: store.activeProfile,
    showToast: store.showToast,
  });

  const [selectedTab, setSelectedTab] = useState<AppScreenTab>('home');
  const [visitedTabs, setVisitedTabs] = useState<Record<AppScreenTab, boolean>>({
    home: true,
    search: false,
    discover: false,
    library: false,
    settings: false,
  });
  const [libraryInitialTab, setLibraryInitialTab] = useState<LibraryStatus>('plan_to_watch');
  const [searchSeedQuery, setSearchSeedQuery] = useState('');
  const [selectedMeta, setSelectedMeta] = useState<MetaPreview | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsClosing, setDetailsClosing] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [partyMeta, setPartyMeta] = useState<MetaPreview | null>(null);
  const [streamsTarget, setStreamsTarget] = useState<{
    meta: MetaPreview;
    episode?: EpisodeVideo;
    mode?: 'play' | 'download';
  } | null>(null);
  const [playerLaunch, setPlayerLaunch] = useState<PlayerLaunchData | null>(null);
  const [showProfileSwitcher, setShowProfileSwitcher] = useState(false);
  const [profileGateOpen, setProfileGateOpen] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return false;
      if (params.get('sala')) return false;
      return window.sessionStorage.getItem('animix_profile_selected_v1') !== '1';
    } catch {
      return false;
    }
  });
  const [stageMasked, setStageMasked] = useState(profileGateOpen);
  const [appRevealing, setAppRevealing] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showDownloads, setShowDownloads] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [activeFolder, setActiveFolder] = useState<XperienceFolder | null>(null);
  const [resolvingMeta, setResolvingMeta] = useState(false);
  const [settingsPanelRequest, setSettingsPanelRequest] = useState<SettingsPanel | undefined>(undefined);
  const [settingsPanel, setSettingsPanel] = useState<SettingsPanel>('root');
  const [heroRotationSeed] = useState<number>(
    () => Math.floor(Date.now() / (1000 * 60 * 5)) + Math.floor(Math.random() * 97),
  );

  const tabScrollRef = useRef<Record<AppScreenTab, number>>({
    home: 0,
    search: 0,
    discover: 0,
    library: 0,
    settings: 0,
  });
  const detailsCloseTimerRef = useRef<number | null>(null);
  const detailsOpenRafRef = useRef<number | null>(null);
  const appRevealTimerRef = useRef<number | null>(null);
  const routeStageRef = useRef<HTMLDivElement | null>(null);
  const mainContentRef = useRef<HTMLElement | null>(null);
  const navStageRef = useRef<HTMLDivElement | null>(null);
  const routeScrimRef = useRef<HTMLDivElement | null>(null);
  const detailsOverlayRef = useRef<HTMLDivElement | null>(null);
  const elasticBlocked = Boolean(
    profileGateOpen ||
      selectedMeta ||
      activeFolder ||
      showCalendar ||
      showDownloads ||
      showNotifications ||
      selectedPersonId ||
      partyMeta ||
      streamsTarget ||
      showProfileSwitcher ||
      playerLaunch,
  );
  useVerticalElasticScroll(mainContentRef, {
    disabled: elasticBlocked,
    maxPull: 22,
    resistance: 155,
  });
  const swipeStateRef = useRef<{
    active: boolean;
    decided: boolean;
    dragging: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
  }>({
    active: false,
    decided: false,
    dragging: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    velocityX: 0,
  });

  // Mantém referência atualizada para callbacks estáveis sem quebrar React.memo das abas
  const storeRef = useRef(store);
  storeRef.current = store;
  const routeStateRef = useRef({ selectedTab, selectedMeta, detailsOpen, detailsClosing });
  routeStateRef.current = { selectedTab, selectedMeta, detailsOpen, detailsClosing };

  // Limpa timers de transição ao desmontar
  useEffect(() => {
    return () => {
      if (detailsCloseTimerRef.current !== null) window.clearTimeout(detailsCloseTimerRef.current);
      if (detailsOpenRafRef.current !== null) window.cancelAnimationFrame(detailsOpenRafRef.current);
      if (appRevealTimerRef.current !== null) window.clearTimeout(appRevealTimerRef.current);
    };
  }, []);

  const triggerAppReveal = useCallback(() => {
    setStageMasked(false);
    setAppRevealing(true);
    if (appRevealTimerRef.current !== null) {
      window.clearTimeout(appRevealTimerRef.current);
    }
    appRevealTimerRef.current = window.setTimeout(() => {
      setAppRevealing(false);
      appRevealTimerRef.current = null;
    }, 600);
  }, []);

  // Trava a rolagem do fundo enquanto a tela de detalhes está aberta (evita pulos no Android)
  useEffect(() => {
    if (!selectedMeta) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedMeta]);

  const clearInlineRouteStyles = useCallback(() => {
    const overlay = detailsOverlayRef.current;
    const stage = routeStageRef.current;
    const navStage = navStageRef.current;
    const scrim = routeScrimRef.current;
    if (overlay) {
      overlay.style.transition = '';
      overlay.style.transform = '';
    }
    if (stage) {
      stage.style.transition = '';
      stage.style.transform = '';
    }
    if (navStage) {
      navStage.style.transition = '';
      navStage.style.transform = '';
    }
    if (scrim) {
      scrim.style.transition = '';
      scrim.style.opacity = '';
    }
  }, []);

  const closeDetails = useCallback(
    (immediate = false) => {
      if (detailsOpenRafRef.current !== null) {
        window.cancelAnimationFrame(detailsOpenRafRef.current);
        detailsOpenRafRef.current = null;
      }
      if (detailsCloseTimerRef.current !== null) {
        window.clearTimeout(detailsCloseTimerRef.current);
        detailsCloseTimerRef.current = null;
      }
      if (immediate) {
        clearInlineRouteStyles();
        setDetailsOpen(false);
        setDetailsClosing(false);
        setSelectedMeta(null);
        return;
      }
      if (!selectedMeta) return;
      clearInlineRouteStyles();
      setDetailsOpen(false);
      setDetailsClosing(true);
      detailsCloseTimerRef.current = window.setTimeout(() => {
        setDetailsClosing(false);
        setSelectedMeta(null);
        detailsCloseTimerRef.current = null;
      }, 240);
    },
    [selectedMeta, clearInlineRouteStyles],
  );

  const navigateToTab = useCallback(
    (tab: AppScreenTab) => {
      if (selectedMeta) {
        closeDetails(true);
      }
      setSelectedPersonId(null);
      if (tab !== 'search') setSearchSeedQuery('');
      if (tab === selectedTab) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        tabScrollRef.current[tab] = 0;
        return;
      }
      tabScrollRef.current[selectedTab] = window.scrollY;
      setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
      setSelectedTab(tab);
      const restoreY = tabScrollRef.current[tab] ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: restoreY, behavior: 'instant' as ScrollBehavior });
      });
    },
    [selectedTab, selectedMeta, closeDetails],
  );

  const handleDetailsTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (!detailsOpen || detailsClosing) return;
    const touch = e.touches[0];
    if (!touch || touch.clientX > 36) return;
    swipeStateRef.current = {
      active: true,
      decided: false,
      dragging: false,
      startX: touch.clientX,
      startY: touch.clientY,
      lastX: touch.clientX,
      lastTime: performance.now(),
      velocityX: 0,
    };
  }, [detailsOpen, detailsClosing]);

  const handleDetailsTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    const st = swipeStateRef.current;
    if (!st.active) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - st.startX;
    const dy = touch.clientY - st.startY;
    if (!st.decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      st.decided = true;
      if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        st.dragging = true;
        if (detailsOverlayRef.current) detailsOverlayRef.current.style.transition = 'none';
        if (routeStageRef.current) routeStageRef.current.style.transition = 'none';
        if (navStageRef.current) navStageRef.current.style.transition = 'none';
        if (routeScrimRef.current) routeScrimRef.current.style.transition = 'none';
      } else {
        st.active = false;
        return;
      }
    }
    if (!st.dragging) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.velocityX = (touch.clientX - st.lastX) / dt;
    st.lastX = touch.clientX;
    st.lastTime = now;

    const width = Math.max(1, window.innerWidth);
    const clampedX = Math.max(0, Math.min(width, dx));
    const progress = clampedX / width;
    const shift = `translate3d(${-14 * (1 - progress)}%, 0, 0)`;
    if (detailsOverlayRef.current) {
      detailsOverlayRef.current.style.transform = `translate3d(${clampedX}px, 0, 0)`;
    }
    if (routeStageRef.current) {
      routeStageRef.current.style.transform = shift;
    }
    if (navStageRef.current) {
      navStageRef.current.style.transform = shift;
    }
    if (routeScrimRef.current) {
      routeScrimRef.current.style.opacity = String(Math.max(0, 1 - progress));
    }
  }, []);

  const handleDetailsTouchEnd = useCallback(() => {
    const st = swipeStateRef.current;
    if (!st.active) return;
    swipeStateRef.current.active = false;
    if (!st.dragging) return;
    const width = Math.max(1, window.innerWidth);
    const dx = st.lastX - st.startX;
    const shouldPop = dx > width * 0.28 || st.velocityX > 0.55;
    if (shouldPop) {
      closeDetails();
    } else {
      clearInlineRouteStyles();
    }
  }, [closeDetails, clearInlineRouteStyles]);

  useEffect(() => {
    if (settingsPanelRequest) {
      setSettingsPanel(settingsPanelRequest);
    }
  }, [settingsPanelRequest]);

  useEffect(() => {
    if (selectedTab !== 'settings') {
      if (settingsPanelRequest) {
        setSettingsPanelRequest(undefined);
      }
      if (settingsPanel !== 'root') {
        setSettingsPanel('root');
        tabScrollRef.current.settings = 0;
      }
    }
  }, [selectedTab, settingsPanelRequest, settingsPanel]);

  useEffect(() => {
    const handleBack = () => {
      if (playerLaunch) {
        setPlayerLaunch(null);
      } else if (partyMeta) {
        setPartyMeta(null);
      } else if (streamsTarget) {
        setStreamsTarget(null);
      } else if (activeFolder) {
        setActiveFolder(null);
      } else if (showCalendar) {
        setShowCalendar(false);
      } else if (showDownloads) {
        setShowDownloads(false);
      } else if (showNotifications) {
        setShowNotifications(false);
      } else if (showProfileSwitcher) {
        setShowProfileSwitcher(false);
      } else if (selectedPersonId) {
        setSelectedPersonId(null);
      } else if (selectedMeta && !detailsClosing) {
        closeDetails();
      } else if (selectedTab === 'settings' && settingsPanel !== 'root') {
        setSettingsPanel('root');
      } else if (selectedTab !== 'home') {
        navigateToTab('home');
      } else {
        try {
          void CapApp.exitApp();
        } catch {
          window.history.back();
        }
      }
    };

    const listenerPromise = CapApp.addListener('backButton', () => {
      handleBack();
    });

    const onPopState = () => {
      handleBack();
    };

    window.addEventListener('popstate', onPopState);

    return () => {
      listenerPromise.then((l) => l.remove()).catch(() => {});
      window.removeEventListener('popstate', onPopState);
    };
  }, [
    playerLaunch,
    partyMeta,
    streamsTarget,
    activeFolder,
    showCalendar,
    showDownloads,
    showNotifications,
    showProfileSwitcher,
    selectedPersonId,
    selectedMeta,
    detailsClosing,
    closeDetails,
    selectedTab,
    settingsPanel,
    navigateToTab,
  ]);

  const heroItems = useMemo(() => {
    const pinned = HERO_IDS.map((id) => store.allKnownMeta.find((m) => m.id === id)).filter(
      Boolean,
    ) as MetaPreview[];
    if (pinned.length > 0) return pinned;

    const priorityRowIds = [
      'anime_this_season',
      'streaming_hidive_series',
      'anime_trending_series',
      'anime_trending_movies',
      'kb_crunchyroll_top50_series',
      'anime_favorites',
      'anime_best_series',
      'anime_action_shonen',
      'anime_fantasy_isekai',
    ];
    const sectionItemsById = new Map(store.homeSections.map((s) => [s.id, s.items]));
    const rowLists = priorityRowIds
      .map((id) =>
        (sectionItemsById.get(id) ?? []).filter(
          (m) => Boolean(m.background || m.poster) && !isUnreleasedAnime(m),
        ),
      )
      .filter((arr) => arr.length > 0);

    // Intercala itens de diferentes fileiras ao vivo para evitar repetição fixa
    const poolMap = new Map<string, MetaPreview>();
    const maxLen = rowLists.reduce((max, arr) => Math.max(max, arr.length), 0);
    for (let i = 0; i < Math.min(maxLen, 10); i++) {
      for (const list of rowLists) {
        const candidate = list[i];
        if (candidate && !poolMap.has(candidate.id)) {
          poolMap.set(candidate.id, candidate);
        }
      }
    }

    if (poolMap.size === 0) {
      store.allKnownMeta.slice(0, 18).forEach((m) => {
        if (!poolMap.has(m.id)) poolMap.set(m.id, m);
      });
    }

    const pool = Array.from(poolMap.values()).filter((m) => Boolean(m.background || m.poster));
    if (pool.length <= 6) return pool;

    // Embaralhamento determinístico por sessão/rotação garantindo mix de séries e filmes em alta
    const withBg = pool.filter((m) => Boolean(m.background && m.background !== m.poster));
    const source = withBg.length >= 8 ? withBg : pool;
    const scored = source.map((item, idx) => {
      let hash = (heroRotationSeed * 2654435761 + idx * 1597334677) >>> 0;
      for (let c = 0; c < item.id.length; c++) {
        hash = ((hash << 5) - hash + item.id.charCodeAt(c)) >>> 0;
      }
      return { item, key: hash };
    });
    scored.sort((a, b) => a.key - b.key);
    return scored.slice(0, 6).map((entry) => entry.item);
  }, [store.homeSections, store.allKnownMeta, heroRotationSeed]);
  const heroItemsRef = useRef(heroItems);
  heroItemsRef.current = heroItems;

  const openMeta = useCallback(
    (meta: MetaPreview) => {
      if (detailsCloseTimerRef.current !== null) {
        window.clearTimeout(detailsCloseTimerRef.current);
        detailsCloseTimerRef.current = null;
      }
      if (detailsOpenRafRef.current !== null) {
        window.cancelAnimationFrame(detailsOpenRafRef.current);
        detailsOpenRafRef.current = null;
      }
      clearInlineRouteStyles();
      const { selectedMeta: currMeta, detailsOpen: currOpen, detailsClosing: currClosing } =
        routeStateRef.current;
      const alreadyOpen = Boolean(currMeta && currOpen && !currClosing);
      setSelectedPersonId(null);
      setDetailsClosing(false);
      setSelectedMeta(meta);

      if (alreadyOpen) {
        detailsOverlayRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      } else {
        setDetailsOpen(false);
        detailsOpenRafRef.current = window.requestAnimationFrame(() => {
          detailsOpenRafRef.current = window.requestAnimationFrame(() => {
            setDetailsOpen(true);
            detailsOpenRafRef.current = null;
          });
        });
      }

      // Enriquece em segundo plano com episódios, seiyuu reais (com fotos) e recomendações
      if (meta.id.startsWith('anilist:') || !meta.videos || !meta.recommendations) {
        let fullResolved = false;
        const anilistNum = meta.id.startsWith('anilist:')
          ? Number(meta.id.replace('anilist:', ''))
          : 0;

        if (
          meta.type === 'series' &&
          (!meta.videos || meta.videos.length === 0) &&
          Number.isFinite(anilistNum) &&
          anilistNum > 0
        ) {
          fetchQuickEpisodesFromAniZip(anilistNum, meta)
            .then((quickMeta) => {
              if (fullResolved || !quickMeta.videos || quickMeta.videos.length === 0) return;
              setSelectedMeta((curr) =>
                curr && curr.id === meta.id && (!curr.videos || curr.videos.length === 0)
                  ? { ...curr, videos: quickMeta.videos, seasonsInfo: quickMeta.seasonsInfo }
                  : curr,
              );
            })
            .catch(() => {
              // resolveMeta fará o fallback caso necessário
            });
        }

        storeRef.current.resolveMeta(meta.type, meta.id, meta).then((enriched) => {
          fullResolved = true;
          if (enriched) {
            setSelectedMeta((curr) =>
              curr && (curr.id === meta.id || curr.id === enriched.id) ? enriched : curr,
            );
          }
        });
      }
    },
    [clearInlineRouteStyles],
  );

  const openMetaById = useCallback(
    async (type: MediaType, id: string) => {
      setResolvingMeta(true);
      try {
        const resolved = await storeRef.current.resolveMeta(type, id);
        if (resolved) {
          openMeta(resolved);
        } else {
          storeRef.current.showToast('Metadados do título indisponíveis.');
        }
      } finally {
        setResolvingMeta(false);
      }
    },
    [openMeta],
  );

  const openSearchWithGenre = useCallback(
    (genre: string) => {
      const { selectedMeta: currMeta, selectedTab: currTab } = routeStateRef.current;
      if (currMeta) closeDetails(true);
      setSearchSeedQuery(genre);
      setVisitedTabs((prev) => (prev.search ? prev : { ...prev, search: true }));
      tabScrollRef.current[currTab] = window.scrollY;
      setSelectedTab('search');
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      });
    },
    [closeDetails],
  );

  const handleOpenFolder = useCallback((folder: XperienceFolder) => setActiveFolder(folder), []);
  const handleOpenCalendar = useCallback(() => setShowCalendar(true), []);
  const handleOpenDownloads = useCallback(() => setShowDownloads(true), []);
  const handleOpenNotifications = useCallback(() => setShowNotifications(true), []);
  const handleOpenProfileSwitcher = useCallback(() => setShowProfileSwitcher(true), []);
  const handleOpenPerson = useCallback((personId: string) => setSelectedPersonId(personId), []);
  const handleOpenDiscover = useCallback(() => navigateToTab('discover'), [navigateToTab]);
  const handleOpenLibrary = useCallback(
    (tab?: LibraryStatus) => {
      if (tab) setLibraryInitialTab(tab);
      navigateToTab('library');
    },
    [navigateToTab],
  );
  const handleToggleLibrary = useCallback((meta: MetaPreview) => {
    if (!storeRef.current.cloudUser) {
      storeRef.current.showToast('Faça login com sua conta Google para salvar na Minha lista.');
      setShowProfileSwitcher(true);
      return;
    }
    storeRef.current.toggleLibrary(meta);
  }, []);
  const handleNotificationTarget = useCallback(
    (target: AppNotificationItem['target']) => {
      setShowNotifications(false);
      if (target.action === 'open_meta' && target.metaId) {
        void openMetaById(target.mediaType || 'series', target.metaId);
        return;
      }
      if (target.action === 'open_calendar') {
        setShowCalendar(true);
        return;
      }
      if (target.action === 'open_updates') {
        setPartyMeta(null);
        tabScrollRef.current.settings = 0;
        setSettingsPanelRequest('updates');
        navigateToTab('settings');
      }
    },
    [openMetaById, navigateToTab],
  );
  const notificationsState = useNotifications({
    profileId: store.activeProfile.id,
    calendar: store.calendar,
    library: store.library,
    episodeNotificationsEnabled: store.settings.integrations.episodeNotificationsEnabled,
    updater,
    onNotificationTarget: handleNotificationTarget,
  });
  const handleBackDetails = useCallback(() => closeDetails(), [closeDetails]);
  const handleSelectSource = useCallback(
    (meta: MetaPreview, episode?: EpisodeVideo) => setStreamsTarget({ meta, episode, mode: 'play' }),
    [],
  );
  const handleDownloadEpisode = useCallback(
    (meta: MetaPreview, episode?: EpisodeVideo) =>
      setStreamsTarget({ meta, episode, mode: 'download' }),
    [],
  );

  const isPlayableDirectUrl = (url?: string): boolean =>
    Boolean(
      url &&
        /^https?:\/\//i.test(url) &&
        !/commondatastorage\.googleapis\.com\/gtv-videos-bucket|storage\.googleapis\.com\/gtv-videos-bucket/i.test(
          url,
        ),
    );

  const quickPlay = useCallback(
    async (meta: MetaPreview, episode?: EpisodeVideo, initialPos = 0) => {
      const targetEpisode = episode ?? meta.videos?.[0];
      if (targetEpisode && isUnreleasedEpisode(targetEpisode, meta)) {
        storeRef.current.showToast(
          `Episódio ainda não lançado · ${formatEpisodeReleaseHint(targetEpisode)}`,
        );
        return;
      }
      if (!targetEpisode && isUnreleasedAnime(meta)) {
        storeRef.current.showToast('Estreia em breve · Título ainda não lançado.');
        return;
      }
      setPartyMeta(null);
      const placeholder = buildDemoStreamsForMeta(meta)[0];
      setPlayerLaunch({
        meta,
        episode: targetEpisode,
        stream: placeholder,
        availableStreams: [],
        initialPositionSeconds: initialPos,
      });
    },
    [],
  );

  const resumeItem = useCallback(
    (item: ContinueWatchingItem) => {
      const currStore = storeRef.current;
      const localMeta = currStore.allKnownMeta.find((m) => m.id === item.metaId);
      const parsedAnilistId = item.metaId.startsWith('anilist:')
        ? Number(item.metaId.replace('anilist:', ''))
        : localMeta?.anilistId;

      const baseMeta: MetaPreview = localMeta ?? {
        id: item.metaId,
        type: item.type,
        name: item.name,
        year: '',
        poster: item.poster,
        background: item.background ?? item.poster,
        description: '',
        genres: [],
        addonId: 'animix',
        anilistId: Number.isFinite(parsedAnilistId) ? parsedAnilistId : undefined,
      };

      const fallbackEpisode: EpisodeVideo | undefined =
        item.seasonNumber && item.episodeNumber
          ? {
              id: `${item.metaId}:${item.seasonNumber}:${item.episodeNumber}`,
              season: item.seasonNumber,
              episode: item.episodeNumber,
              title: item.episodeTitle || `Episódio ${item.episodeNumber}`,
              overview: '',
              released: '',
              thumbnail: item.background || item.poster,
            }
          : undefined;

      const localEpisode =
        (item.seasonNumber && item.episodeNumber
          ? baseMeta.videos?.find(
              (v) => v.season === item.seasonNumber && v.episode === item.episodeNumber,
            )
          : baseMeta.videos?.[0]) ?? fallbackEpisode;

      setPartyMeta(null);

      if (item.positionSeconds > 0 && isPlayableDirectUrl(item.sampleVideoUrl)) {
        const resumeStream: StreamItem = {
          id: `resume:${item.metaId}:${item.seasonNumber ?? 1}:${item.episodeNumber ?? 1}`,
          addonId: 'resume-cache',
          addonName: item.providerName?.split('·')[0]?.trim() || 'Fonte anterior',
          title: item.providerName || item.name,
          subtitle: 'Retomando episódio',
          url: item.sampleVideoUrl,
          quality: item.providerName?.includes('4K')
            ? '4K'
            : item.providerName?.includes('720p')
              ? '720p'
              : '1080p',
          isDirectPlayable: true,
        };
        setPlayerLaunch({
          meta: baseMeta,
          episode: localEpisode,
          stream: resumeStream,
          availableStreams: [resumeStream],
          initialPositionSeconds: item.positionSeconds,
        });
      } else {
        void quickPlay(baseMeta, localEpisode, item.positionSeconds);
      }

      // Enriquece metadados e lista completa de episódios em segundo plano sem bloquear o player
      if (!localMeta?.videos || localMeta.videos.length === 0) {
        void currStore.resolveMeta(item.type, item.metaId, baseMeta).then((resolved) => {
          if (!resolved) return;
          const matchedEp =
            (item.seasonNumber && item.episodeNumber
              ? resolved.videos?.find(
                  (v) => v.season === item.seasonNumber && v.episode === item.episodeNumber,
                )
              : resolved.videos?.[0]) ?? fallbackEpisode;
          setPlayerLaunch((curr) =>
            curr && curr.meta.id === item.metaId
              ? {
                  ...curr,
                  meta: resolved,
                  episode: matchedEp ?? curr.episode,
                }
              : curr,
          );
        });
      }
    },
    [quickPlay],
  );

  const playDownload = async (dl: DownloadItem) => {
    if (dl.videoUrl?.startsWith('magnet:')) {
      openMagnetLink(dl.videoUrl, dl.title);
      store.showToast('Abrindo link magnet no aplicativo de torrent.');
      return;
    }
    setResolvingMeta(true);
    try {
      const offlineUrl = await resolveOfflinePlaybackUrl(dl);
      const resolved = (await store.resolveMeta(dl.type, dl.metaId)) ?? store.allKnownMeta[0];
      if (!resolved) return;
      const playableUrl = offlineUrl || dl.playbackUrl || dl.videoUrl || resolved.sampleVideoUrl;
      if (!playableUrl) {
        store.showToast('Arquivo offline não encontrado. Baixe novamente este episódio.');
        return;
      }
      const matchedEp =
        dl.seasonNumber && dl.episodeNumber
          ? resolved.videos?.find(
              (v) => v.season === dl.seasonNumber && v.episode === dl.episodeNumber,
            ) ?? {
              id: dl.episodeId || `${dl.metaId}:${dl.seasonNumber}:${dl.episodeNumber}`,
              season: dl.seasonNumber,
              episode: dl.episodeNumber,
              title: dl.title,
              overview: '',
              released: '',
              thumbnail: dl.poster,
            }
          : undefined;
      const stream: StreamItem = {
        id: dl.id,
        addonId: 'downloads',
        addonName: dl.localPath || dl.isCachedInWeb ? 'Offline no app' : 'Download',
        title: dl.title,
        subtitle: dl.quality,
        url: playableUrl,
        quality: dl.quality.includes('4K') ? '4K' : dl.quality.includes('720p') ? '720p' : '1080p',
        isDirectPlayable: true,
      };
      setPlayerLaunch({ meta: resolved, episode: matchedEp, stream });
    } finally {
      setResolvingMeta(false);
    }
  };

  const handleSignOutCloud = useCallback(() => {
    void watchParty.leaveRoom();
    store.signOutCloud();
  }, [watchParty, store]);

  const handleOpenParty = useCallback((meta?: MetaPreview) => {
    const { selectedMeta: currMeta } = routeStateRef.current;
    setPartyMeta(meta ?? currMeta ?? heroItemsRef.current[0] ?? storeRef.current.allKnownMeta[0] ?? null);
  }, []);

  const handleHomeQuickPlay = useCallback(
    (meta: MetaPreview) => {
      const cw = storeRef.current.getContinueWatchingForMeta(meta.id);
      if (cw) {
        void resumeItem(cw);
        return;
      }
      const playableEp =
        meta.videos?.find((v) => !isUnreleasedEpisode(v, meta)) ?? meta.videos?.[0];
      void quickPlay(meta, playableEp, 0);
    },
    [resumeItem, quickPlay],
  );

  const handleDetailsPlay = useCallback(
    (meta: MetaPreview, ep?: EpisodeVideo) => {
      if (ep && isUnreleasedEpisode(ep, meta)) {
        storeRef.current.showToast(
          `Episódio ainda não lançado · ${formatEpisodeReleaseHint(ep)}`,
        );
        return;
      }
      const cw = storeRef.current.getContinueWatchingForMeta(meta.id);
      const matchesSavedEpisode =
        cw &&
        (meta.type === 'movie' ||
          !ep ||
          (ep.season === cw.seasonNumber && ep.episode === cw.episodeNumber));
      if (cw && matchesSavedEpisode) {
        const targetEp =
          ep ??
          (cw.seasonNumber && cw.episodeNumber
            ? meta.videos?.find(
                (v) => v.season === cw.seasonNumber && v.episode === cw.episodeNumber,
              )
            : meta.videos?.[0]);
        void quickPlay(meta, targetEp, cw.positionSeconds);
      } else {
        void quickPlay(meta, ep, 0);
      }
    },
    [quickPlay],
  );

  // Abre automaticamente a tela Watch Party se o usuário acessou via link de convite ?sala=CODE
  useEffect(() => {
    if (!watchParty.pendingInviteCode || partyMeta) return;
    const fallbackMeta = heroItems[0] ?? store.allKnownMeta[0];
    if (fallbackMeta) {
      setPartyMeta(fallbackMeta);
    }
  }, [watchParty.pendingInviteCode, partyMeta, heroItems, store.allKnownMeta]);

  const playSyncedFromRoom = async (room: WatchRoomDoc) => {
    setResolvingMeta(true);
    try {
      const resolved =
        (await store.resolveMeta(room.metaType, room.metaId)) ??
        partyMeta ??
        store.allKnownMeta.find((m) => m.id === room.metaId);
      if (!resolved) {
        store.showToast('Não foi possível abrir o anime desta sala.');
        return;
      }
      const ep =
        room.episodeId
          ? resolved.videos?.find((v) => v.id === room.episodeId)
          : room.seasonNumber && room.episodeNumber
            ? resolved.videos?.find(
                (v) => v.season === room.seasonNumber && v.episode === room.episodeNumber,
              )
            : resolved.videos?.[0];
      const elapsed =
        room.playbackStatus === 'playing'
          ? Math.max(0, (Date.now() - room.stateUpdatedAtMs) / 1000) * (room.playbackRate || 1)
          : 0;
      setPartyMeta(null);
      await quickPlay(resolved, ep, Math.max(0, room.positionSeconds + elapsed));
    } finally {
      setResolvingMeta(false);
    }
  };

  const relatedItems = useMemo(() => {
    if (!selectedMeta || (selectedMeta.recommendations && selectedMeta.recommendations.length > 0)) {
      return [];
    }
    const excludedIds = new Set(selectedMeta.relatedSeasonIds ?? []);
    const excludedKeys = new Set(
      [selectedMeta.name, ...(selectedMeta.altTitles ?? [])]
        .map((t) => normalizeSeriesKey(t))
        .filter((k) => k.length >= 2),
    );
    const out: MetaPreview[] = [];
    for (const m of store.allKnownMeta) {
      if (out.length >= 12) break;
      if (m.id === selectedMeta.id) continue;
      if (m.anilistId && excludedIds.has(m.anilistId)) continue;
      if (selectedMeta.type === 'series' && m.type === 'series') {
        const mKeys = [m.name, ...(m.altTitles ?? [])]
          .map((t) => normalizeSeriesKey(t))
          .filter((k) => k.length >= 2);
        if (mKeys.some((k) => excludedKeys.has(k))) continue;
      }
      out.push(m);
    }
    return out;
  }, [selectedMeta, store.allKnownMeta]);

  const upcomingCount = useMemo(
    () => store.calendar.filter((c) => !c.watched).length,
    [store.calendar],
  );

  const activePerson = selectedPersonId ? store.people[selectedPersonId] : undefined;

  if (playerLaunch) {
    return (
      <>
        <PlayerView
          key={`${playerLaunch.meta.id}:${playerLaunch.episode?.id ?? 'movie'}`}
          launch={playerLaunch}
          playerSettings={store.settings.player}
          addons={store.addons}
          partyCode={watchParty.activeRoomCode || ''}
          partyMessages={watchParty.messages}
          partyRoom={watchParty.room}
          partyParticipants={watchParty.participants}
          partyIsHost={watchParty.isHost}
          partyCanControl={watchParty.canControlPlayback}
          currentUserUid={watchParty.currentUserUid}
          signedIn={Boolean(store.cloudUser)}
          activeProfile={store.activeProfile}
          partyRoomBusy={watchParty.roomBusy}
          partyRoomError={watchParty.roomError}
          onPartySignIn={store.signInCloud}
          onPartyCreateRoom={(lock, initialPlayback) => {
            void watchParty.createRoom(
              playerLaunch.meta,
              playerLaunch.episode,
              lock,
              initialPlayback,
            );
          }}
          onPartyJoinRoom={(code) => {
            void watchParty.joinRoom(code);
          }}
          onPartyLeaveRoom={() => {
            void watchParty.leaveRoom();
          }}
          onPartyCloseRoom={() => {
            void watchParty.closeRoom();
          }}
          onPartySetControlLock={watchParty.setControlLock}
          onPartyCopyCode={(code) => {
            navigator.clipboard?.writeText(code).catch(() => {});
            store.showToast(`Código ${code} copiado!`);
          }}
          onPartySyncPlayback={watchParty.syncPlayback}
          onPartySendMessage={watchParty.sendMessage}
          onPartyReact={watchParty.reactToMessage}
          onPartyDeleteMessage={watchParty.removeMessage}
          onPartyCopyInvite={() => watchParty.copyInviteLink()}
          onUpdatePlayerSettings={store.updatePlayerSettings}
          onProgress={(pos, dur, activeStream, immediate) =>
            store.savePlaybackProgress(
              playerLaunch.meta,
              pos,
              dur,
              playerLaunch.episode,
              activeStream ?? playerLaunch.stream,
              { immediate },
            )
          }
          onWatchTime={(elapsedSeconds) =>
            store.recordRealWatchTime(playerLaunch.meta, elapsedSeconds)
          }
          onNextEpisode={(nextEp) => {
            if (isUnreleasedEpisode(nextEp, playerLaunch.meta)) {
              storeRef.current.showToast(
                `Próximo episódio ainda não lançado · ${formatEpisodeReleaseHint(nextEp)}`,
              );
              return;
            }
            if (watchParty.isHost && watchParty.activeRoomCode) {
              void watchParty.changeRoomMedia(playerLaunch.meta, nextEp);
            }
            void quickPlay(playerLaunch.meta, nextEp, 0);
          }}
          onOpenFullParty={() => {
            const m = playerLaunch.meta;
            setPlayerLaunch(null);
            setPartyMeta(m);
          }}
          onClose={() => setPlayerLaunch(null)}
        />
        <ToastHost message={store.toast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--nuvio-bg)] text-[var(--nuvio-text)] overflow-x-clip">
      {/* Proteção sutil para a barra de status ao rolar no Android */}
      <div
        className="fixed top-0 inset-x-0 h-[calc(var(--safe-top)+0.75rem)] bg-gradient-to-b from-[#090909] via-[#090909]/85 to-transparent pointer-events-none z-[52]"
        aria-hidden="true"
      />
      <TopProgressBar active={!stageMasked && (store.xperienceLoading || resolvingMeta)} />

      {/* Palco principal com abas persistentes (zero remount, troca instantânea estilo app nativo) */}
      <div
        ref={routeStageRef}
        data-pushed={detailsOpen ? 'true' : 'false'}
        aria-hidden={stageMasked || undefined}
        className={`animix-route-stage min-h-screen bg-[var(--nuvio-bg)] ${
          stageMasked ? 'opacity-0 invisible pointer-events-none' : ''
        } ${appRevealing ? 'animix-app-reveal' : ''}`}
      >
        <main ref={mainContentRef}>
          <div
            className={selectedTab === 'home' ? 'animix-tab-panel block' : 'hidden'}
            aria-hidden={selectedTab !== 'home'}
          >
            <HomeView
              heroItems={heroItems}
              continueWatching={store.continueWatching}
              calendar={store.calendar}
              sections={store.homeSections}
              xperienceFolders={store.xperienceFolders}
              collections={store.collections}
              allKnownMeta={store.allKnownMeta}
              posterCardStyle={store.settings.posterCardStyle}
              showRatingsOnPosters={store.settings.showRatingsOnPosters}
              showLibraryBadge={store.settings.showLibraryBadge}
              blurUnwatchedThumbnails={store.settings.integrations.blurUnwatchedThumbnails}
              isLoading={store.xperienceLoading}
              errorMessage={store.xperienceError}
              onRetryLoad={store.refreshXperienceCatalogs}
              onOpenFolder={handleOpenFolder}
              onOpenCalendar={handleOpenCalendar}
              isInLibrary={store.isInLibrary}
              onOpenMeta={openMeta}
              onQuickPlay={handleHomeQuickPlay}
              onResumeItem={resumeItem}
              onRemoveContinueWatching={store.removeContinueWatching}
              onToggleLibrary={handleToggleLibrary}
              onOpenDiscover={handleOpenDiscover}
              onOpenLibrary={handleOpenLibrary}
              onSearchGenre={openSearchWithGenre}
              revealAnimating={appRevealing}
              isActiveTab={selectedTab === 'home' && !detailsOpen && !playerLaunch}
            />
          </div>

          {visitedTabs.search && (
            <div
              className={selectedTab === 'search' ? 'animix-tab-panel block' : 'hidden'}
              aria-hidden={selectedTab !== 'search'}
            >
              <SearchView
                allKnownMeta={store.allKnownMeta}
                people={store.people}
                addons={store.addons}
                searchHistory={store.searchHistory}
                initialQuery={searchSeedQuery}
                showRatingsOnPosters={store.settings.showRatingsOnPosters}
                showLibraryBadge={store.settings.showLibraryBadge}
                isInLibrary={store.isInLibrary}
                onAddSearchHistory={store.addSearchHistory}
                onRemoveSearchHistory={store.removeSearchHistory}
                onOpenMeta={openMeta}
                onOpenPerson={handleOpenPerson}
              />
            </div>
          )}

          {visitedTabs.discover && (
            <div
              className={selectedTab === 'discover' ? 'animix-tab-panel block' : 'hidden'}
              aria-hidden={selectedTab !== 'discover'}
            >
              <DiscoverView
                allKnownMeta={store.allKnownMeta}
                addons={store.addons}
                showRatingsOnPosters={store.settings.showRatingsOnPosters}
                onOpenMeta={openMeta}
                onSelectGenre={openSearchWithGenre}
              />
            </div>
          )}

          {visitedTabs.library && (
            <div
              className={selectedTab === 'library' ? 'animix-tab-panel block' : 'hidden'}
              aria-hidden={selectedTab !== 'library'}
            >
              <LibraryView
                library={store.library}
                continueWatching={store.continueWatching}
                initialTab={libraryInitialTab}
                allKnownMeta={store.allKnownMeta}
                downloads={store.downloads}
                activeProfile={store.activeProfile}
                upcomingCount={upcomingCount}
                showRatingsOnPosters={store.settings.showRatingsOnPosters}
                signedIn={Boolean(store.cloudUser)}
                authReady={store.authReady}
                cloudSyncing={store.cloudSyncing}
                onSignInCloud={store.signInCloud}
                onOpenMetaById={openMetaById}
                onResumeItem={resumeItem}
                onSetLibraryStatus={store.setLibraryStatus}
                onRemoveFromLibrary={store.removeFromLibrary}
                onOpenCalendar={handleOpenCalendar}
                onOpenDownloads={handleOpenDownloads}
              />
            </div>
          )}

          {visitedTabs.settings && (
            <div
              className={selectedTab === 'settings' ? 'animix-tab-panel block' : 'hidden'}
              aria-hidden={selectedTab !== 'settings'}
            >
              <SettingsView
                activeProfile={store.activeProfile}
                cloudUser={store.cloudUser}
                authReady={store.authReady}
                cloudSyncing={store.cloudSyncing}
                lastSyncedAt={store.lastSyncedAt}
                settings={store.settings}
                addons={store.addons}
                allKnownMeta={store.allKnownMeta}
                library={store.library}
                watchedIds={store.watchedIds}
                watchStats={store.watchStats}
                downloadsCount={store.downloads.length}
                partyCode={watchParty.activeRoomCode || ''}
                onSelectGenre={openSearchWithGenre}
                onSignInCloud={store.signInCloud}
                onSignOutCloud={handleSignOutCloud}
                onUpdatePlayerSettings={store.updatePlayerSettings}
                onUpdateIntegrations={store.updateIntegrations}
                onSyncTrackerEntries={store.syncTrackerEntries}
                onAddAddon={store.addAddon}
                onToggleAddon={store.toggleAddon}
                onRemoveAddon={store.removeAddon}
                onRefreshAddon={store.refreshAddon}
                onOpenProfileSwitcher={handleOpenProfileSwitcher}
                onOpenDownloads={handleOpenDownloads}
                onOpenParty={handleOpenParty}
                initialPanel={settingsPanelRequest}
                currentPanel={settingsPanel}
                onPanelChange={setSettingsPanel}
                updater={updater}
              />
            </div>
          )}
        </main>
      </div>

      {/* Navegação fixa separada da altura da página, sincronizada ao slide horizontal */}
      <div
        ref={navStageRef}
        data-pushed={detailsOpen ? 'true' : 'false'}
        aria-hidden={stageMasked || undefined}
        className={`fixed inset-0 pointer-events-none z-40 animix-route-stage ${
          stageMasked ? 'opacity-0 invisible' : ''
        }`}
      >
        <FloatingNav
          selectedTab={selectedTab}
          onSelectTab={navigateToTab}
          navBarStyle="expanded"
          glowEnabled
          themeId="crimson"
          activeProfile={store.activeProfile}
          showBrandLogo={selectedTab === 'home'}
          revealAnimating={appRevealing}
          unreadNotificationsCount={notificationsState.unreadCount}
          onOpenNotifications={handleOpenNotifications}
        />
      </div>

      {/* Camada de detalhes empilhada com slide horizontal suave + gesto de deslizar para voltar */}
      {selectedMeta && (
        <>
          <div
            ref={routeScrimRef}
            data-open={detailsOpen ? 'true' : 'false'}
            className="animix-route-scrim"
            aria-hidden="true"
            onClick={handleBackDetails}
          />
          <div
            ref={detailsOverlayRef}
            data-open={detailsOpen ? 'true' : 'false'}
            data-closing={detailsClosing ? 'true' : 'false'}
            className="animix-route-push"
            onTouchStart={handleDetailsTouchStart}
            onTouchMove={handleDetailsTouchMove}
            onTouchEnd={handleDetailsTouchEnd}
            onTouchCancel={handleDetailsTouchEnd}
          >
            <div key={selectedMeta.id} className="animix-detail-swap">
              <DetailsView
                meta={selectedMeta}
                relatedItems={relatedItems}
                people={store.people}
                addons={store.addons}
                libraryStatus={store.getLibraryStatus(selectedMeta.id)}
                continueWatchingItem={store.getContinueWatchingForMeta(selectedMeta.id)}
                isWatched={store.isWatched}
                onBack={handleBackDetails}
                onPlay={handleDetailsPlay}
                onSelectSource={handleSelectSource}
                onSetLibraryStatus={store.setLibraryStatus}
                onToggleLibrary={store.toggleLibrary}
                onToggleWatched={store.toggleWatched}
                onOpenMeta={openMeta}
                onOpenPerson={handleOpenPerson}
                onOpenParty={handleOpenParty}
                onDownloadEpisode={handleDownloadEpisode}
                signedIn={Boolean(store.cloudUser)}
                authReady={store.authReady}
                cloudSyncing={store.cloudSyncing}
                onSignInCloud={store.signInCloud}
              />
            </div>
          </div>
        </>
      )}

      {activePerson && (
        <PersonView
          person={activePerson}
          allKnownMeta={store.allKnownMeta}
          onClose={() => setSelectedPersonId(null)}
          onOpenMeta={openMeta}
        />
      )}

      {partyMeta && (
        <PartyView
          meta={partyMeta}
          allKnownMeta={store.allKnownMeta}
          signedIn={Boolean(store.cloudUser)}
          activeProfile={store.activeProfile}
          currentUserUid={watchParty.currentUserUid}
          room={watchParty.room}
          participants={watchParty.participants}
          messages={watchParty.messages}
          isHost={watchParty.isHost}
          roomBusy={watchParty.roomBusy}
          roomError={watchParty.roomError}
          myParticipant={watchParty.myParticipant}
          initialJoinCode={watchParty.pendingInviteCode}
          serverHealth={watchParty.serverHealth}
          customServerUrl={watchParty.customServerUrl}
          activeServerEndpoint={watchParty.activeServerEndpoint}
          onUpdateServerUrl={watchParty.updateServerUrl}
          onRefreshServerHealth={watchParty.refreshServerHealth}
          onResolveMeta={store.resolveMeta}
          onChangeRoomMedia={(nextMeta, nextEp) => watchParty.changeRoomMedia(nextMeta, nextEp)}
          onSignIn={store.signInCloud}
          onClose={() => setPartyMeta(null)}
          onCreateRoom={(meta, lock, ep) => watchParty.createRoom(meta, ep ?? meta.videos?.[0], lock)}
          onJoinRoom={(code) => watchParty.joinRoom(code)}
          onLeaveRoom={() => {
            void watchParty.leaveRoom();
          }}
          onCloseRoom={() => {
            void watchParty.closeRoom();
          }}
          onSetControlLock={watchParty.setControlLock}
          onToggleReady={watchParty.setReady}
          onPlaySynced={(room) => {
            void playSyncedFromRoom(room);
          }}
          onSendMessage={watchParty.sendMessage}
          onReact={watchParty.reactToMessage}
          onDeleteMessage={watchParty.removeMessage}
          onCopyCode={(code) => {
            navigator.clipboard?.writeText(code).catch(() => {});
            store.showToast(`Código ${code} copiado!`);
          }}
          onCopyInviteLink={(code) => watchParty.copyInviteLink(code)}
          onJumpToTimestamp={(sec) => {
            if (watchParty.room) {
              setPartyMeta(null);
              store.resolveMeta(watchParty.room.metaType, watchParty.room.metaId).then((res) => {
                if (res) {
                  const ep = watchParty.room?.episodeId
                    ? res.videos?.find((v) => v.id === watchParty.room?.episodeId)
                    : res.videos?.[0];
                  void quickPlay(res, ep, sec);
                }
              });
            }
          }}
        />
      )}

      {streamsTarget && (
        <StreamsModal
          meta={streamsTarget.meta}
          episode={streamsTarget.episode}
          addons={store.addons}
          mode={streamsTarget.mode}
          onClose={() => setStreamsTarget(null)}
          onSelectStream={(stream) => {
            if (!stream.isDirectPlayable && stream.externalUrl) {
              store.showToast('Link externo da fonte copiado.');
              navigator.clipboard?.writeText(stream.externalUrl).catch(() => {});
              return;
            }
            setPlayerLaunch({
              meta: streamsTarget.meta,
              episode: streamsTarget.episode,
              stream,
            });
            setStreamsTarget(null);
          }}
          onSaveDownload={(stream) => {
            const started = store.enqueueDownload(
              streamsTarget.meta,
              stream,
              streamsTarget.episode,
            );
            if (started && streamsTarget.mode === 'download') {
              setStreamsTarget(null);
            }
          }}
        />
      )}

      {(showProfileSwitcher || profileGateOpen) && (
        <ProfileSwitcherModal
          mode={profileGateOpen && !showProfileSwitcher ? 'launch' : 'switch'}
          profiles={store.profiles}
          activeProfile={store.activeProfile}
          animeSuggestions={store.allKnownMeta}
          cloudUser={store.cloudUser}
          cloudSyncing={store.cloudSyncing}
          onSignInCloud={store.signInCloud}
          onSignOutCloud={handleSignOutCloud}
          onPrepareProfile={(profile) => {
            store.selectProfile(profile, { silent: true });
          }}
          onStartReveal={triggerAppReveal}
          onClose={() => {
            setShowProfileSwitcher(false);
            setStageMasked(false);
            if (profileGateOpen) {
              try {
                window.sessionStorage.setItem('animix_profile_selected_v1', '1');
              } catch {
                // ignore storage errors
              }
              setProfileGateOpen(false);
            }
          }}
          onSelect={(profile) => {
            store.selectProfile(profile, { silent: true });
            setStageMasked(false);
            try {
              window.sessionStorage.setItem('animix_profile_selected_v1', '1');
            } catch {
              // ignore storage errors
            }
            setProfileGateOpen(false);
          }}
          onSaveProfile={store.upsertProfile}
          onDeleteProfile={store.deleteProfile}
        />
      )}

      {showCalendar && (
        <CalendarModal
          entries={store.calendar}
          onClose={() => setShowCalendar(false)}
          onToggleWatched={store.toggleCalendarWatched}
          onOpenSeries={openMetaById}
        />
      )}

      {showDownloads && (
        <DownloadsModal
          downloads={store.downloads}
          onClose={() => setShowDownloads(false)}
          onPlayDownload={playDownload}
          onTogglePause={store.toggleDownloadPause}
          onRetry={store.retryDownload}
          onRemove={store.removeDownload}
        />
      )}

      {showNotifications && (
        <NotificationsModal
          notifications={notificationsState.notifications}
          unreadCount={notificationsState.unreadCount}
          systemPermission={notificationsState.systemPermission}
          episodeNotificationsEnabled={store.settings.integrations.episodeNotificationsEnabled}
          onRequestSystemPermission={notificationsState.requestSystemPermission}
          onMarkAsRead={notificationsState.markAsRead}
          onMarkAllAsRead={notificationsState.markAllAsRead}
          onClearRead={notificationsState.clearReadNotifications}
          onRemove={notificationsState.removeNotification}
          onSelectNotification={(item) => handleNotificationTarget(item.target)}
          onClose={() => setShowNotifications(false)}
        />
      )}

      {activeFolder && (
        <XperienceFolderModal
          folder={activeFolder}
          showRatingsOnPosters={store.settings.showRatingsOnPosters}
          onClose={() => setActiveFolder(null)}
          onOpenMeta={openMeta}
        />
      )}

      {resolvingMeta && (
        <AnimixLoader
          variant="overlay"
          label="Abrindo anime..."
          sublabel="Carregando detalhes e episódios"
        />
      )}

      <UpdateBanner
        webUpdateReady={updater.webUpdateReady}
        applyingWebUpdate={updater.applyingWebUpdate}
        remoteInfo={updater.remoteInfo}
        dismissed={updater.dismissedBanner}
        installState={updater.installState}
        onApplyWebUpdate={() => {
          void updater.applyWebUpdate();
        }}
        onInstallApk={updater.installApkUpdate}
        onOpenUpdatesPanel={() => {
          setPartyMeta(null);
          tabScrollRef.current.settings = 0;
          setSettingsPanelRequest('updates');
          navigateToTab('settings');
        }}
        onDismiss={updater.dismissBanner}
      />

      <OfflineIndicator />

      <ToastHost message={store.toast} />
    </div>
  );
}
