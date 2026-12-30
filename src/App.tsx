import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { buildDemoStreamsForMeta, HERO_IDS } from './data/seedCatalog';
import { resolveStreamsForAnime } from './services/stremio';
import { normalizeSeriesKey } from './services/xperienceAnime';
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
import { XperienceFolderModal } from './components/XperienceFolderModal';
import { ToastHost } from './components/ToastHost';
import { AnimixLoader, TopProgressBar } from './components/AnimixLoader';
import { OfflineIndicator, UpdateBanner } from './components/UpdateBanner';
import { useAppUpdater } from './hooks/useAppUpdater';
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
  const [libraryInitialTab, setLibraryInitialTab] = useState<LibraryStatus>('plan_to_watch');
  const [searchSeedQuery, setSearchSeedQuery] = useState('');
  const [selectedMeta, setSelectedMeta] = useState<MetaPreview | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [partyMeta, setPartyMeta] = useState<MetaPreview | null>(null);
  const [streamsTarget, setStreamsTarget] = useState<{ meta: MetaPreview; episode?: EpisodeVideo } | null>(null);
  const [playerLaunch, setPlayerLaunch] = useState<PlayerLaunchData | null>(null);
  const [showProfileSwitcher, setShowProfileSwitcher] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showDownloads, setShowDownloads] = useState(false);
  const [activeFolder, setActiveFolder] = useState<XperienceFolder | null>(null);
  const [resolvingMeta, setResolvingMeta] = useState(false);
  const [settingsPanelRequest, setSettingsPanelRequest] = useState<SettingsPanel | undefined>(undefined);
  const [heroRotationSeed] = useState<number>(
    () => Math.floor(Date.now() / (1000 * 60 * 5)) + Math.floor(Math.random() * 97),
  );

  useEffect(() => {
    if (selectedTab !== 'settings' && settingsPanelRequest) {
      setSettingsPanelRequest(undefined);
    }
  }, [selectedTab, settingsPanelRequest]);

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
      } else if (showProfileSwitcher) {
        setShowProfileSwitcher(false);
      } else if (selectedPersonId) {
        setSelectedPersonId(null);
      } else if (selectedMeta) {
        setSelectedMeta(null);
      } else if (selectedTab !== 'home') {
        setSelectedTab('home');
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
    showProfileSwitcher,
    selectedPersonId,
    selectedMeta,
    selectedTab,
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
      .map((id) => (sectionItemsById.get(id) ?? []).filter((m) => Boolean(m.background || m.poster)))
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

  const openMeta = (meta: MetaPreview) => {
    setSelectedPersonId(null);
    setSelectedMeta(meta);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // Enriquece em segundo plano com episódios, seiyuu reais (com fotos) e recomendações
    if (meta.id.startsWith('anilist:') || !meta.videos || !meta.recommendations) {
      store.resolveMeta(meta.type, meta.id, meta).then((enriched) => {
        if (enriched) {
          setSelectedMeta((curr) =>
            curr && (curr.id === meta.id || curr.id === enriched.id) ? enriched : curr,
          );
        }
      });
    }
  };

  const openMetaById = async (type: MediaType, id: string) => {
    setResolvingMeta(true);
    try {
      const resolved = await store.resolveMeta(type, id);
      if (resolved) {
        setSelectedPersonId(null);
        setSelectedMeta(resolved);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        store.showToast('Metadados do título indisponíveis.');
      }
    } finally {
      setResolvingMeta(false);
    }
  };

  const openSearchWithGenre = (genre: string) => {
    setSelectedMeta(null);
    setSearchSeedQuery(genre);
    setSelectedTab('search');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isPlayableDirectUrl = (url?: string): boolean =>
    Boolean(
      url &&
        /^https?:\/\//i.test(url) &&
        !/commondatastorage\.googleapis\.com\/gtv-videos-bucket|storage\.googleapis\.com\/gtv-videos-bucket/i.test(
          url,
        ),
    );

  const quickPlay = async (meta: MetaPreview, episode?: EpisodeVideo, initialPos = 0) => {
    const targetEpisode = episode ?? meta.videos?.[0];
    setPartyMeta(null);
    const placeholder = buildDemoStreamsForMeta(meta)[0];
    setPlayerLaunch({
      meta,
      episode: targetEpisode,
      stream: placeholder,
      availableStreams: [],
      initialPositionSeconds: initialPos,
    });
  };

  const resumeItem = (item: ContinueWatchingItem) => {
    const localMeta = store.allKnownMeta.find((m) => m.id === item.metaId);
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
      void store.resolveMeta(item.type, item.metaId, baseMeta).then((resolved) => {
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
  };

  const playDownload = async (dl: DownloadItem) => {
    setResolvingMeta(true);
    try {
      const resolved = (await store.resolveMeta(dl.type, dl.metaId)) ?? store.allKnownMeta[0];
      if (!resolved) return;
      const stream: StreamItem = {
        id: dl.id,
        addonId: 'downloads',
        addonName: 'Download Offline',
        title: dl.title,
        subtitle: dl.quality,
        url: dl.videoUrl ?? resolved.sampleVideoUrl,
        quality: dl.quality.includes('4K') ? '4K' : dl.quality.includes('720p') ? '720p' : '1080p',
        isDirectPlayable: true,
      };
      setPlayerLaunch({ meta: resolved, stream });
    } finally {
      setResolvingMeta(false);
    }
  };

  const openParty = (meta?: MetaPreview) => {
    setPartyMeta(meta ?? selectedMeta ?? heroItems[0] ?? store.allKnownMeta[0] ?? null);
  };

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
    if (!selectedMeta) return [];
    const excludedIds = new Set(selectedMeta.relatedSeasonIds ?? []);
    const excludedKeys = new Set(
      [selectedMeta.name, ...(selectedMeta.altTitles ?? [])]
        .map((t) => normalizeSeriesKey(t))
        .filter((k) => k.length >= 2),
    );
    return store.allKnownMeta.filter((m) => {
      if (m.id === selectedMeta.id) return false;
      if (m.anilistId && excludedIds.has(m.anilistId)) return false;
      if (selectedMeta.type === 'series' && m.type === 'series') {
        const mKeys = [m.name, ...(m.altTitles ?? [])]
          .map((t) => normalizeSeriesKey(t))
          .filter((k) => k.length >= 2);
        if (mKeys.some((k) => excludedKeys.has(k))) return false;
      }
      return true;
    });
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
          signedIn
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
            if (watchParty.isHost && watchParty.activeRoomCode) {
              void watchParty.changeRoomMedia(playerLaunch.meta, nextEp);
            }
            quickPlay(playerLaunch.meta, nextEp, 0);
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

  const activePageKey = selectedMeta ? `details-${selectedMeta.id}` : `tab-${selectedTab}`;

  return (
    <div className="min-h-screen bg-[var(--nuvio-bg)] text-[var(--nuvio-text)]">
      {/* Proteção sutil para a barra de status ao rolar no Android */}
      <div
        className="fixed top-0 inset-x-0 h-[calc(var(--safe-top)+0.75rem)] bg-gradient-to-b from-[#090909] via-[#090909]/85 to-transparent pointer-events-none z-[52]"
        aria-hidden="true"
      />
      <TopProgressBar active={store.xperienceLoading || resolvingMeta} />

      <FloatingNav
        selectedTab={selectedTab}
        onSelectTab={(tab) => {
          setSelectedMeta(null);
          setSelectedPersonId(null);
          if (tab !== 'search') setSearchSeedQuery('');
          setSelectedTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        navBarStyle="expanded"
        glowEnabled
        themeId="crimson"
        activeProfile={store.activeProfile}
        showBrandLogo={selectedTab === 'home' && !selectedMeta}
      />

      <main>
        <div key={activePageKey} className="animate-animix-page">
          {selectedMeta ? (
          <DetailsView
            meta={selectedMeta}
            relatedItems={relatedItems}
            people={store.people}
            libraryStatus={store.getLibraryStatus(selectedMeta.id)}
            continueWatchingItem={store.getContinueWatchingForMeta(selectedMeta.id)}
            isWatched={store.isWatched}
            onBack={() => setSelectedMeta(null)}
            onPlay={(meta, ep) => {
              const cw = store.getContinueWatchingForMeta(meta.id);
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
                quickPlay(meta, targetEp, cw.positionSeconds);
              } else {
                quickPlay(meta, ep, 0);
              }
            }}
            onSelectSource={(meta, ep) => setStreamsTarget({ meta, episode: ep })}
            onSetLibraryStatus={store.setLibraryStatus}
            onToggleLibrary={store.toggleLibrary}
            onToggleWatched={store.toggleWatched}
            onOpenMeta={openMeta}
            onOpenPerson={(personId) => setSelectedPersonId(personId)}
            onOpenParty={(meta) => openParty(meta)}
          />
        ) : selectedTab === 'home' ? (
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
            onOpenFolder={(folder) => setActiveFolder(folder)}
            onOpenCalendar={() => setShowCalendar(true)}
            isInLibrary={store.isInLibrary}
            onOpenMeta={openMeta}
            onQuickPlay={(meta) => {
              const cw = store.getContinueWatchingForMeta(meta.id);
              if (cw) {
                void resumeItem(cw);
              } else {
                void quickPlay(meta, meta.videos?.[0], 0);
              }
            }}
            onResumeItem={resumeItem}
            onRemoveContinueWatching={store.removeContinueWatching}
            onToggleLibrary={store.toggleLibrary}
            onOpenDiscover={() => {
              setSelectedTab('discover');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenLibrary={(tab) => {
              if (tab) setLibraryInitialTab(tab);
              setSelectedTab('library');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSearchGenre={openSearchWithGenre}
          />
        ) : selectedTab === 'search' ? (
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
            onOpenPerson={(personId) => setSelectedPersonId(personId)}
          />
        ) : selectedTab === 'discover' ? (
          <DiscoverView
            allKnownMeta={store.allKnownMeta}
            addons={store.addons}
            showRatingsOnPosters={store.settings.showRatingsOnPosters}
            onOpenMeta={openMeta}
            onSelectGenre={openSearchWithGenre}
          />
        ) : selectedTab === 'library' ? (
          <LibraryView
            library={store.library}
            continueWatching={store.continueWatching}
            initialTab={libraryInitialTab}
            allKnownMeta={store.allKnownMeta}
            downloads={store.downloads}
            activeProfile={store.activeProfile}
            upcomingCount={upcomingCount}
            showRatingsOnPosters={store.settings.showRatingsOnPosters}
            onOpenMetaById={openMetaById}
            onResumeItem={resumeItem}
            onRemoveFromLibrary={store.removeFromLibrary}
            onOpenCalendar={() => setShowCalendar(true)}
            onOpenDownloads={() => setShowDownloads(true)}
          />
        ) : (
          <SettingsView
            activeProfile={store.activeProfile}
            cloudUser={store.cloudUser}
            authReady={store.authReady}
            cloudSyncing={store.cloudSyncing}
            lastSyncedAt={store.lastSyncedAt}
            settings={store.settings}
            addons={store.addons}
            collections={store.collections}
            allKnownMeta={store.allKnownMeta}
            library={store.library}
            watchedIds={store.watchedIds}
            watchStats={store.watchStats}
            downloadsCount={store.downloads.length}
            partyCode={watchParty.activeRoomCode || ''}
            onSelectGenre={openSearchWithGenre}
            onSignInCloud={store.signInCloud}
            onSignOutCloud={store.signOutCloud}
            onUpdatePlayerSettings={store.updatePlayerSettings}
            onUpdateIntegrations={store.updateIntegrations}
            onAddAddon={store.addAddon}
            onToggleAddon={store.toggleAddon}
            onRemoveAddon={store.removeAddon}
            onRefreshAddon={store.refreshAddon}
            onSaveCollection={store.saveCollection}
            onDeleteCollection={store.deleteCollection}
            onOpenProfileSwitcher={() => setShowProfileSwitcher(true)}
            onOpenDownloads={() => setShowDownloads(true)}
            onOpenParty={() => openParty()}
            initialPanel={settingsPanelRequest}
            updater={updater}
          />
        )}
        </div>
      </main>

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
          signedIn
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
          onSignIn={store.signInCloud}
          onClose={() => setPartyMeta(null)}
          onCreateRoom={(meta, lock) => watchParty.createRoom(meta, meta.videos?.[0], lock)}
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
            store.enqueueDownload(streamsTarget.meta, stream, streamsTarget.episode);
          }}
        />
      )}

      {showProfileSwitcher && (
        <ProfileSwitcherModal
          profiles={store.profiles}
          activeProfile={store.activeProfile}
          animeSuggestions={store.allKnownMeta}
          cloudUser={store.cloudUser}
          cloudSyncing={store.cloudSyncing}
          onSignInCloud={store.signInCloud}
          onSignOutCloud={store.signOutCloud}
          onClose={() => setShowProfileSwitcher(false)}
          onSelect={store.selectProfile}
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
          onRemove={store.removeDownload}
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
          setSelectedMeta(null);
          setSelectedPersonId(null);
          setPartyMeta(null);
          setSettingsPanelRequest('updates');
          setSelectedTab('settings');
        }}
        onDismiss={updater.dismissBanner}
      />

      <OfflineIndicator />

      <ToastHost message={store.toast} />
    </div>
  );
}
