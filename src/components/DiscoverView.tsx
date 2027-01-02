import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHorizontalElasticScroll } from '../hooks/useElasticOverscroll';
import { ChevronRight, Loader2, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import {
  ANIME_CATALOGS_ADDON_ID,
  ANIME_CATALOGS_GENRE_OPTIONS,
  ANIME_CATALOGS_RANKINGS_LIST,
  DISCOVER_DECADES_LIST,
} from '../data/animeCatalogsConfig';
import { BUILT_IN_ANIME_CATALOGS_ADDON } from '../data/seedCatalog';
import {
  fetchAddonCatalogCached,
  readCachedAddonCatalog,
} from '../services/stremio';
import {
  fetchDiscoverAniListCatalog,
  fetchDiscoverByAgeRating,
  fetchDiscoverByAgeRatingPage,
  fetchDiscoverKitsuBrowsePage,
  normalizeSeriesKey,
  readCachedDiscoverAgeCatalog,
  readCachedDiscoverAniListCatalog,
  resolveHighResCoverUrl,
  unifyAnimeSeriesList,
} from '../services/xperienceAnime';
import { InstalledAddon, MetaPreview } from '../types/nuvio';
import {
  AGE_RATING_INFO,
  AGE_RATING_ORDER,
  AgeRatingCode,
  resolveAnimeAgeRating,
} from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { PosterCover } from './PosterCover';

const ElasticShelfTrack: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useHorizontalElasticScroll(ref, 14);
  return (
    <div
      ref={ref}
      className="flex items-start gap-2 sm:gap-2.5 overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10"
    >
      {children}
    </div>
  );
};

interface DiscoverViewProps {
  allKnownMeta: MetaPreview[];
  addons?: InstalledAddon[];
  showRatingsOnPosters: boolean;
  onOpenMeta: (meta: MetaPreview) => void;
  onSelectGenre: (genre: string) => void;
}

type DiscoverSection = 'explore' | 'rankings' | 'decades';
type ExploreSubFilter = 'all' | 'airing' | 'series' | 'movie';
type DecadeId = '2010s' | '2000s' | 'classics';

const INITIAL_RENDER_STEP = 36;
const INFINITE_RENDER_STEP = 30;

function normalizeTitleForEnrich(raw: string): string {
  return normalizeSeriesKey(raw);
}

export const DiscoverView: React.FC<DiscoverViewProps> = React.memo(({
  allKnownMeta,
  addons = [],
  onOpenMeta,
}) => {
  const [section, setSection] = useState<DiscoverSection>('explore');
  const [exploreFilter, setExploreFilter] = useState<ExploreSubFilter>('all');
  const [selectedRankingId, setSelectedRankingId] = useState<string>(
    ANIME_CATALOGS_RANKINGS_LIST[0]?.id ?? 'myanimelist_top-all-time',
  );
  const [selectedDecadeId, setSelectedDecadeId] = useState<DecadeId>('2010s');

  const [selectedApiGenre, setSelectedApiGenre] = useState<string>('');
  const [ageFilter, setAgeFilter] = useState<'all' | AgeRatingCode>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [visibleLimit, setVisibleLimit] = useState(INITIAL_RENDER_STEP);

  const [remoteItems, setRemoteItems] = useState<MetaPreview[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  const [exploreGenreItems, setExploreGenreItems] = useState<MetaPreview[]>([]);
  const [exploreGenreLoading, setExploreGenreLoading] = useState(false);

  const [ageCatalogItems, setAgeCatalogItems] = useState<MetaPreview[]>([]);
  const [ageCatalogLoading, setAgeCatalogLoading] = useState(false);

  // Estado de paginação infinita real (busca novas páginas automaticamente ao rolar)
  const [extraItems, setExtraItems] = useState<MetaPreview[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [remoteHasMore, setRemoteHasMore] = useState(true);
  const nextPageRef = useRef(2);
  const nextKitsuOffsetRef = useRef(40);
  const nextAddonSkipRef = useRef(100);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const viewKeyRef = useRef('');

  const viewKey = `${section}|${exploreFilter}|${selectedRankingId}|${selectedDecadeId}|${selectedApiGenre}|${ageFilter}`;

  const animeCatalogsAddon = useMemo(() => {
    const installed = addons.find((a) => a.id === ANIME_CATALOGS_ADDON_ID);
    if (installed) return installed.enabled ? installed : null;
    return BUILT_IN_ANIME_CATALOGS_ADDON;
  }, [addons]);

  // Índice rápido de metadados conhecidos para preencher gêneros/notas/logos/capas HD faltantes
  const knownLookup = useMemo(() => {
    const byMal = new Map<number, MetaPreview>();
    const byKey = new Map<string, MetaPreview>();
    for (const m of allKnownMeta) {
      if (m.idMal) byMal.set(m.idMal, m);
      const k = normalizeTitleForEnrich(m.name);
      if (k && !byKey.has(k)) byKey.set(k, m);
      (m.altTitles ?? []).forEach((alt) => {
        const ak = normalizeTitleForEnrich(alt);
        if (ak && !byKey.has(ak)) byKey.set(ak, m);
      });
    }
    return { byMal, byKey };
  }, [allKnownMeta]);

  const enrichItems = useCallback(
    (list: MetaPreview[]): MetaPreview[] => {
      return list.map((item) => {
        const match =
          (item.idMal ? knownLookup.byMal.get(item.idMal) : undefined) ??
          knownLookup.byKey.get(normalizeTitleForEnrich(item.name));
        if (!match) {
          return item.posterHd
            ? item
            : { ...item, posterHd: resolveHighResCoverUrl(item.poster) };
        }
        return {
          ...item,
          genres: item.genres.length > 0 ? item.genres : match.genres,
          studios: item.studios?.length ? item.studios : match.studios,
          certification: item.certification || match.certification,
          posterHd: item.posterHd || match.posterHd || resolveHighResCoverUrl(item.poster),
          logo: item.logo || match.logo,
          description: item.description || match.description,
          imdbRating: item.imdbRating ?? match.imdbRating,
          ratings: item.ratings ?? match.ratings,
        };
      });
    },
    [knownLookup],
  );

  // Reinicia paginação infinita ao trocar de aba ou filtro
  useEffect(() => {
    viewKeyRef.current = viewKey;
    setVisibleLimit(INITIAL_RENDER_STEP);
    setExtraItems([]);
    setLoadingMore(false);
    setRemoteHasMore(true);
    nextPageRef.current = 2;
    nextKitsuOffsetRef.current = 40;
    nextAddonSkipRef.current = 100;
    loadingMoreRef.current = false;
  }, [viewKey]);

  const activeGenreLabel = useMemo(
    () =>
      ANIME_CATALOGS_GENRE_OPTIONS.find((g) => g.apiGenre === selectedApiGenre)?.labelPt ??
      'Todos',
    [selectedApiGenre],
  );

  const activeRankingMeta = useMemo(
    () =>
      ANIME_CATALOGS_RANKINGS_LIST.find((c) => c.id === selectedRankingId) ??
      ANIME_CATALOGS_RANKINGS_LIST[0],
    [selectedRankingId],
  );

  const activeDecadeMeta = useMemo(
    () =>
      DISCOVER_DECADES_LIST.find((d) => d.id === selectedDecadeId) ??
      DISCOVER_DECADES_LIST[0],
    [selectedDecadeId],
  );

  // Carrega Ranking externo (MyAnimeList / Kitsu via addon)
  const loadRanking = useCallback(
    async (catalogId: string, apiGenre: string, force = false) => {
      if (!animeCatalogsAddon) return;
      const cacheKey = `${animeCatalogsAddon.id}:anime:${catalogId}:${apiGenre || 'all'}`;
      const cached = readCachedAddonCatalog(cacheKey);
      if (cached && cached.items.length > 0) {
        setRemoteItems(cached.items);
        setRemoteLoading(false);
      } else {
        setRemoteLoading(true);
      }
      setRemoteError(null);
      try {
        const items = await fetchAddonCatalogCached(animeCatalogsAddon, 'anime', catalogId, {
          genre: apiGenre || undefined,
          limit: 100,
          force,
          skip: 0,
        });
        setRemoteItems(items);
        setRemoteHasMore(items.length >= 25);
        nextAddonSkipRef.current = 100;
      } catch (err) {
        if (!cached || cached.items.length === 0) {
          setRemoteError(
            err instanceof Error ? err.message : 'Não foi possível carregar este ranking.',
          );
          setRemoteItems([]);
          setRemoteHasMore(false);
        }
      } finally {
        setRemoteLoading(false);
      }
    },
    [animeCatalogsAddon],
  );

  // Carrega Décadas direto da AniList (com fallback automático Kitsu)
  const loadDecade = useCallback(
    async (decadeId: DecadeId, apiGenre: string, force = false) => {
      const cacheKey = `${decadeId}:${apiGenre || 'all'}:all`;
      const cached = readCachedDiscoverAniListCatalog(cacheKey);
      if (cached && cached.items.length > 0) {
        setRemoteItems(cached.items);
        setRemoteLoading(false);
      } else {
        setRemoteLoading(true);
      }
      setRemoteError(null);
      try {
        const items = await fetchDiscoverAniListCatalog(decadeId, {
          genre: apiGenre || undefined,
          perPage: 48,
          page: 1,
          force,
        });
        setRemoteItems(items);
        setRemoteHasMore(items.length >= 20);
        nextPageRef.current = 2;
      } catch (err) {
        if (!cached || cached.items.length === 0) {
          setRemoteError(
            err instanceof Error ? err.message : 'Não foi possível carregar esta década.',
          );
          setRemoteItems([]);
          setRemoteHasMore(false);
        }
      } finally {
        setRemoteLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (section === 'rankings') {
      if (!animeCatalogsAddon) {
        setSection('explore');
        return;
      }
      void loadRanking(selectedRankingId, selectedApiGenre, false);
    } else if (section === 'decades') {
      void loadDecade(selectedDecadeId, selectedApiGenre, false);
    } else {
      setRemoteError(null);
      setRemoteLoading(false);
    }
  }, [section, selectedRankingId, selectedDecadeId, selectedApiGenre, animeCatalogsAddon, loadRanking, loadDecade]);

  // Busca live na AniList/Kitsu quando o usuário filtra gênero na aba Explorar
  useEffect(() => {
    if (section !== 'explore' || !selectedApiGenre) {
      setExploreGenreItems([]);
      setExploreGenreLoading(false);
      return;
    }
    let cancelled = false;
    const format =
      exploreFilter === 'movie' ? 'MOVIE' : exploreFilter === 'series' ? 'TV' : undefined;
    const cacheKey = `genre:${selectedApiGenre}:${format || 'all'}`;
    const cached = readCachedDiscoverAniListCatalog(cacheKey);
    if (cached && cached.items.length > 0) {
      setExploreGenreItems(cached.items);
      setExploreGenreLoading(false);
    } else {
      setExploreGenreLoading(true);
    }
    fetchDiscoverKitsuBrowsePage({
      genre: selectedApiGenre,
      format,
      airingOnly: exploreFilter === 'airing',
      offset: 0,
      limit: 20,
    })
      .then((res) => {
        if (!cancelled && res.items.length > 0) {
          setExploreGenreItems((prev) => unifyAnimeSeriesList([...res.items, ...prev]));
          nextKitsuOffsetRef.current = res.nextOffset;
          setRemoteHasMore(res.hasMore);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setExploreGenreLoading(false);
      });
    fetchDiscoverAniListCatalog('genre', {
      genre: selectedApiGenre,
      format,
      perPage: 48,
      page: 1,
    })
      .then((res) => {
        if (!cancelled && res.length > 0) {
          setExploreGenreItems((prev) => unifyAnimeSeriesList([...prev, ...res]));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [section, selectedApiGenre, exploreFilter]);

  // Busca live inicial na API do Kitsu sempre que um filtro de faixa etária estiver ativo
  useEffect(() => {
    if (ageFilter === 'all') {
      setAgeCatalogItems([]);
      setAgeCatalogLoading(false);
      return;
    }
    let cancelled = false;
    const format =
      section === 'explore'
        ? exploreFilter === 'movie'
          ? 'MOVIE'
          : exploreFilter === 'series'
            ? 'TV'
            : undefined
        : undefined;
    const cacheKey = `${ageFilter}:${(selectedApiGenre || 'all').toLowerCase().replace(/\s+/g, '-')}:${format || 'all'}`;
    const cached = readCachedDiscoverAgeCatalog(cacheKey);
    if (cached && cached.items.length > 0) {
      setAgeCatalogItems(cached.items);
      setAgeCatalogLoading(false);
    } else {
      setAgeCatalogLoading(true);
    }
    fetchDiscoverByAgeRating(ageFilter, {
      genre: selectedApiGenre || undefined,
      format,
    })
      .then((res) => {
        if (!cancelled) {
          setAgeCatalogItems(res);
          setRemoteHasMore(true);
          nextKitsuOffsetRef.current = 40;
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAgeCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ageFilter, selectedApiGenre, exploreFilter, section]);

  // Pré-aquecimento suave em segundo plano
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (animeCatalogsAddon) {
        void fetchAddonCatalogCached(animeCatalogsAddon, 'anime', 'myanimelist_top-all-time', {
          limit: 100,
        }).catch(() => {});
      }
      void fetchDiscoverAniListCatalog('2010s', { perPage: 48 }).catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [animeCatalogsAddon]);

  const currentYear = String(new Date().getFullYear());
  const activeFilterCount = (selectedApiGenre ? 1 : 0) + (ageFilter !== 'all' ? 1 : 0);

  // Unificação única para evitar processamento pesado duplicado ao abrir a aba
  const unifiedAllMeta = useMemo(
    () => unifyAnimeSeriesList(allKnownMeta),
    [allKnownMeta],
  );

  // Coleções organizadas para a visão inicial da aba Explorar (sem filtros)
  const exploreShelves = useMemo(() => {
    const sortedByRating = [...unifiedAllMeta].sort(
      (a, b) => (b.imdbRating ?? 0) - (a.imdbRating ?? 0),
    );
    const airing = unifiedAllMeta.filter(
      (m) => m.status === 'Simulcast' || m.year === currentYear || m.year === String(Number(currentYear) - 1),
    );
    const movies = sortedByRating.filter((m) => m.type === 'movie');
    return {
      airing: airing.slice(0, 16),
      topRated: sortedByRating.slice(0, 16),
      movies: movies.slice(0, 16),
    };
  }, [unifiedAllMeta, currentYear]);

  // Lista unificada principal (sempre sem temporadas duplicadas)
  const displayItems = useMemo(() => {
    if (section === 'rankings' || section === 'decades') {
      const combined = [...remoteItems, ...extraItems];
      const enriched = unifyAnimeSeriesList(enrichItems(combined));
      if (ageFilter === 'all') return enriched;
      const localMatches = enriched.filter((item) => resolveAnimeAgeRating(item) === ageFilter);
      if (localMatches.length >= 24) return localMatches;
      return unifyAnimeSeriesList([...localMatches, ...enrichItems(ageCatalogItems), ...enrichItems(extraItems)]);
    }

    const baseSource =
      ageFilter !== 'all'
        ? unifyAnimeSeriesList([
            ...enrichItems(ageCatalogItems),
            ...enrichItems(extraItems),
            ...unifiedAllMeta.filter((m) => resolveAnimeAgeRating(m) === ageFilter),
            ...(selectedApiGenre ? exploreGenreItems : []),
          ])
        : selectedApiGenre
          ? unifyAnimeSeriesList([
              ...exploreGenreItems,
              ...enrichItems(extraItems),
              ...unifiedAllMeta.filter((m) => m.genres.includes(activeGenreLabel)),
            ])
          : extraItems.length > 0
            ? unifyAnimeSeriesList([...unifiedAllMeta, ...enrichItems(extraItems)])
            : unifiedAllMeta;

    return baseSource.filter((item) => {
      if (exploreFilter === 'movie' && item.type !== 'movie') return false;
      if (exploreFilter === 'series' && item.type !== 'series') return false;
      if (
        exploreFilter === 'airing' &&
        !(item.status === 'Simulcast' || item.year === currentYear || item.id.startsWith('kitsu:'))
      ) {
        return false;
      }
      if (
        selectedApiGenre &&
        ageFilter === 'all' &&
        !item.id.startsWith('kitsu:') &&
        item.genres.length > 0 &&
        !item.genres.includes(activeGenreLabel)
      ) {
        return false;
      }
      if (ageFilter !== 'all' && !item.id.startsWith('kitsu:') && resolveAnimeAgeRating(item) !== ageFilter) {
        return false;
      }
      return true;
    });
  }, [
    section,
    remoteItems,
    extraItems,
    enrichItems,
    ageFilter,
    ageCatalogItems,
    selectedApiGenre,
    exploreGenreItems,
    unifiedAllMeta,
    activeGenreLabel,
    exploreFilter,
    currentYear,
  ]);

  const showExploreShelves =
    section === 'explore' && exploreFilter === 'all' && activeFilterCount === 0;
  const visibleItems = displayItems.slice(0, visibleLimit);
  const isLoadingGrid =
    section === 'explore'
      ? (exploreGenreLoading || ageCatalogLoading) && displayItems.length === 0
      : remoteLoading || (ageFilter !== 'all' && ageCatalogLoading && displayItems.length === 0);

  // Busca próxima página automaticamente via rolagem infinita
  const loadNextPage = useCallback(async () => {
    if (loadingMoreRef.current) return;

    // Se ainda existem itens em memória fora do limite renderizado, revela imediatamente antes de buscar rede
    if (displayItems.length > visibleLimit) {
      setVisibleLimit((prev) => prev + INFINITE_RENDER_STEP);
      // Continua se já estiver perto do fim do buffer em memória
      if (displayItems.length - (visibleLimit + INFINITE_RENDER_STEP) > 12) {
        return;
      }
    }

    if (!remoteHasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const activeKeyAtStart = viewKeyRef.current;

    try {
      const format =
        section === 'explore'
          ? exploreFilter === 'movie'
            ? 'MOVIE'
            : exploreFilter === 'series'
              ? 'TV'
              : undefined
          : undefined;

      if (ageFilter !== 'all') {
        const res = await fetchDiscoverByAgeRatingPage(ageFilter, {
          genre: selectedApiGenre || undefined,
          format,
          offset: nextKitsuOffsetRef.current,
          limit: 20,
        });
        if (viewKeyRef.current !== activeKeyAtStart) return;
        nextKitsuOffsetRef.current = res.nextOffset;
        setRemoteHasMore(res.hasMore);
        if (res.items.length > 0) {
          setExtraItems((prev) => unifyAnimeSeriesList([...prev, ...res.items]));
          setVisibleLimit((prev) => prev + INFINITE_RENDER_STEP);
        }
      } else if (section === 'rankings' && animeCatalogsAddon) {
        const skip = nextAddonSkipRef.current;
        const fresh = await fetchAddonCatalogCached(
          animeCatalogsAddon,
          'anime',
          selectedRankingId,
          {
            genre: selectedApiGenre || undefined,
            limit: 100,
            skip,
          },
        );
        if (viewKeyRef.current !== activeKeyAtStart) return;
        nextAddonSkipRef.current = skip + 100;
        if (fresh.length > 0) {
          setExtraItems((prev) => unifyAnimeSeriesList([...prev, ...fresh]));
          setVisibleLimit((prev) => prev + INFINITE_RENDER_STEP);
          setRemoteHasMore(fresh.length >= 20);
        } else {
          setRemoteHasMore(false);
        }
      } else if (section === 'decades') {
        const page = nextPageRef.current;
        const fresh = await fetchDiscoverAniListCatalog(selectedDecadeId, {
          genre: selectedApiGenre || undefined,
          perPage: 48,
          page,
        });
        if (viewKeyRef.current !== activeKeyAtStart) return;
        nextPageRef.current = page + 1;
        if (fresh.length > 0) {
          setExtraItems((prev) => unifyAnimeSeriesList([...prev, ...fresh]));
          setVisibleLimit((prev) => prev + INFINITE_RENDER_STEP);
          setRemoteHasMore(fresh.length >= 16);
        } else {
          setRemoteHasMore(false);
        }
      } else {
        // Explorar (Todos / Temporada / Animes / Filmes / Gênero) -> paginação contínua Kitsu
        const res = await fetchDiscoverKitsuBrowsePage({
          genre: selectedApiGenre || undefined,
          format,
          airingOnly: exploreFilter === 'airing',
          offset: nextKitsuOffsetRef.current,
          limit: 20,
        });
        if (viewKeyRef.current !== activeKeyAtStart) return;
        nextKitsuOffsetRef.current = res.nextOffset;
        setRemoteHasMore(res.hasMore);
        if (res.items.length > 0) {
          setExtraItems((prev) => unifyAnimeSeriesList([...prev, ...res.items]));
          setVisibleLimit((prev) => prev + INFINITE_RENDER_STEP);
        }
      }
    } catch {
      if (viewKeyRef.current === activeKeyAtStart) {
        setRemoteHasMore(false);
      }
    } finally {
      if (viewKeyRef.current === activeKeyAtStart) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [
    displayItems.length,
    visibleLimit,
    remoteHasMore,
    section,
    exploreFilter,
    ageFilter,
    selectedApiGenre,
    selectedRankingId,
    selectedDecadeId,
    animeCatalogsAddon,
  ]);

  // Observador automático de rolagem infinita
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || isLoadingGrid || (section !== 'explore' && remoteError)) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void loadNextPage();
        }
      },
      { rootMargin: '500px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isLoadingGrid, section, remoteError, loadNextPage, visibleItems.length]);

  const clearAllFilters = () => {
    setSelectedApiGenre('');
    setAgeFilter('all');
  };

  const renderPosterCard = (item: MetaPreview, idx: number, showRank: boolean) => (
    <button
      key={`${section}-${selectedRankingId}-${selectedDecadeId}-${item.id}`}
      type="button"
      onClick={() => onOpenMeta(item)}
      className="animix-grid-card w-full min-w-0 flex flex-col items-stretch cursor-pointer group text-left animix-card-press"
    >
      <PosterCover
        item={item}
        className="aspect-[2/3] rounded-xl"
        imageClassName="md:transition-transform md:duration-300 md:group-hover:scale-[1.03]"
      />
      <div className="w-full mt-1 px-0.5 text-[12px] font-semibold text-white leading-tight truncate">
        {item.name}
      </div>
      <div className="w-full px-0.5 text-[10.5px] text-[#A3A3A8] leading-tight mt-0.5 truncate tabular-nums">
        {showRank ? `#${idx + 1}` : ''}
        {showRank && item.year ? ' · ' : ''}
        {item.year || (item.type === 'series' ? 'Anime' : 'Filme')}
      </div>
    </button>
  );

  const renderShelf = (
    title: string,
    items: MetaPreview[],
    onSeeAll: () => void,
  ) => {
    if (items.length === 0) return null;
    return (
      <section>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 className="font-display text-[17px] sm:text-[19px] font-bold text-white tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onSeeAll}
            className="text-[12.5px] font-medium text-[#A3A3A8] hover:text-white inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0 transition"
          >
            <span>Ver todos</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <ElasticShelfTrack>
          {items.map((item) => (
            <button
              key={`shelf-${title}-${item.id}`}
              type="button"
              onClick={() => onOpenMeta(item)}
              className="w-[122px] sm:w-[140px] shrink-0 flex flex-col cursor-pointer group text-left animix-card-press"
            >
              <PosterCover
                item={item}
                className="aspect-[2/3] rounded-xl"
                imageClassName="transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div className="mt-1 px-0.5 text-[12px] font-semibold text-white leading-tight truncate">
                {item.name}
              </div>
              {item.year && (
                <div className="px-0.5 text-[10.5px] text-[#A3A3A8] leading-tight mt-0.5 truncate tabular-nums">
                  {item.year}
                </div>
              )}
            </button>
          ))}
        </ElasticShelfTrack>
      </section>
    );
  };

  return (
    <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto">
      {/* Cabeçalho limpo */}
      <div className="mb-3.5">
        <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-white">
          Descobrir
        </h1>
        <p className="text-[13px] text-[#A3A3A8] mt-0.5">
          Explore catálogo, rankings oficiais e clássicos por década
        </p>
      </div>

      {/* Navegação principal segmentada (3 abas limpas) */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#141416] border border-white/8 mb-3 max-w-md">
        {(
          [
            { id: 'explore', label: 'Explorar' },
            ...(animeCatalogsAddon ? [{ id: 'rankings' as const, label: 'Rankings' }] : []),
            { id: 'decades', label: 'Décadas' },
          ] as Array<{ id: DiscoverSection; label: string }>
        ).map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-h-[40px] px-3 rounded-xl text-[13px] font-semibold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#F5F5F7] text-[#090909] shadow-sm'
                  : 'text-[#A3A3A8] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-barra contextual + Botão único de Filtros (Gênero / Faixa Etária) */}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto nuvio-scrollbar-hide py-0.5">
          {section === 'explore' &&
            (
              [
                { id: 'all', label: 'Todos' },
                { id: 'airing', label: 'Temporada' },
                { id: 'series', label: 'Animes' },
                { id: 'movie', label: 'Filmes' },
              ] as Array<{ id: ExploreSubFilter; label: string }>
            ).map((f) => {
              const active = exploreFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setExploreFilter(f.id)}
                  className={`min-h-[38px] px-4 rounded-xl text-[12.5px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition ${
                    active
                      ? 'bg-[var(--nuvio-accent)] text-white'
                      : 'bg-[#171717] text-[#D4D4D8] border border-white/8 hover:border-white/20'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}

          {section === 'rankings' &&
            ANIME_CATALOGS_RANKINGS_LIST.map((cat) => {
              const active = selectedRankingId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedRankingId(cat.id)}
                  className={`min-h-[38px] px-4 rounded-xl text-[12.5px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition ${
                    active
                      ? 'bg-[var(--nuvio-accent)] text-white'
                      : 'bg-[#171717] text-[#D4D4D8] border border-white/8 hover:border-white/20'
                  }`}
                >
                  {cat.shortTitlePt}
                </button>
              );
            })}

          {section === 'decades' &&
            DISCOVER_DECADES_LIST.map((dec) => {
              const active = selectedDecadeId === dec.id;
              return (
                <button
                  key={dec.id}
                  type="button"
                  onClick={() => setSelectedDecadeId(dec.id)}
                  className={`min-h-[38px] px-4 rounded-xl text-[12.5px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition ${
                    active
                      ? 'bg-[var(--nuvio-accent)] text-white'
                      : 'bg-[#171717] text-[#D4D4D8] border border-white/8 hover:border-white/20'
                  }`}
                >
                  {dec.shortTitlePt}
                </button>
              );
            })}
        </div>

        <button
          type="button"
          onClick={() => setFiltersOpen((prev) => !prev)}
          aria-expanded={filtersOpen}
          className={`min-h-[38px] px-3.5 rounded-xl text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition border ${
            filtersOpen || activeFilterCount > 0
              ? 'bg-white/12 text-white border-white/25'
              : 'bg-[#171717] text-[#D4D4D8] border-white/8 hover:border-white/20'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Filtros</span>
          {activeFilterCount > 0 && (
            <span className="ml-0.5 tabular-nums text-[11px] font-bold text-[var(--nuvio-accent)]">
              ({activeFilterCount})
            </span>
          )}
        </button>
      </div>

      {/* Painel organizado e recolhível de Filtros (Gênero + Faixa Etária) */}
      {filtersOpen && (
        <div className="mb-6 rounded-2xl bg-[#141416] border border-white/10 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-white">Filtrar títulos</span>
            <div className="flex items-center gap-3">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[12px] font-medium cursor-pointer"
                  style={{ color: 'var(--nuvio-accent)' }}
                >
                  Limpar
                </button>
              )}
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Fechar filtros"
                className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#A3A3A8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-medium text-[#A3A3A8] mb-2">Gênero</div>
            <div className="flex flex-wrap gap-1.5">
              {ANIME_CATALOGS_GENRE_OPTIONS.map((g) => {
                const active = selectedApiGenre === g.apiGenre;
                return (
                  <button
                    key={g.labelPt}
                    type="button"
                    onClick={() => setSelectedApiGenre(g.apiGenre)}
                    className={`min-h-[34px] px-3 rounded-lg text-[12px] font-medium cursor-pointer whitespace-nowrap transition ${
                      active
                        ? 'bg-[#F5F5F7] text-[#090909]'
                        : 'bg-[#1D1D20] text-[#C4C4C9] border border-white/6 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    {g.labelPt}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-medium text-[#A3A3A8] mb-2">Faixa etária</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAgeFilter('all')}
                className={`min-h-[34px] px-3 rounded-lg text-[12px] font-medium cursor-pointer whitespace-nowrap transition ${
                  ageFilter === 'all'
                    ? 'bg-[#F5F5F7] text-[#090909]'
                    : 'bg-[#1D1D20] text-[#C4C4C9] border border-white/6 hover:border-white/20 hover:text-white'
                }`}
              >
                Todas
              </button>
              {AGE_RATING_ORDER.map((code) => {
                const active = ageFilter === code;
                const info = AGE_RATING_INFO[code];
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setAgeFilter(active ? 'all' : code)}
                    title={info.description}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[12px] font-medium cursor-pointer whitespace-nowrap transition inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-white/18 text-white border border-white/35'
                        : 'bg-[#1D1D20] text-[#C4C4C9] border border-white/6 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <AgeRatingBadge rating={code} size="xs" />
                    <span>{info.titleLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Resumo discreto de filtros ativos quando o painel está recolhido */}
      {!filtersOpen && activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-5 text-[12px] text-[#A3A3A8]">
          <span>Filtros ativos:</span>
          {selectedApiGenre && (
            <button
              type="button"
              onClick={() => setSelectedApiGenre('')}
              className="px-2.5 py-1 rounded-lg bg-white/10 text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{activeGenreLabel}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {ageFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setAgeFilter('all')}
              className="px-2.5 py-1 rounded-lg bg-white/10 text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{AGE_RATING_INFO[ageFilter].titleLabel}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Prateleiras organizadas no modo Explorar -> Todos sem filtros */}
      {showExploreShelves && (
        <div className="space-y-4 mb-4">
          {renderShelf('Em Alta na Temporada', exploreShelves.airing, () =>
            setExploreFilter('airing'),
          )}
          {renderShelf('Mais Avaliados no App', exploreShelves.topRated, () =>
            setSection(animeCatalogsAddon ? 'rankings' : 'explore'),
          )}
          {renderShelf('Melhores Filmes', exploreShelves.movies, () =>
            setExploreFilter('movie'),
          )}
        </div>
      )}

      {/* Cabeçalho da grade principal (sem contador de títulos disponíveis) */}
      <div className="flex items-baseline justify-between gap-4 mb-2.5">
        <div className="min-w-0">
          <h2 className="font-display text-[18px] sm:text-[21px] font-bold text-white tracking-tight truncate">
            {section === 'rankings'
              ? activeRankingMeta?.titlePt
              : section === 'decades'
                ? activeDecadeMeta.titlePt
                : showExploreShelves
                  ? 'Catálogo Completo'
                  : selectedApiGenre || ageFilter !== 'all'
                    ? [
                        selectedApiGenre ? activeGenreLabel : null,
                        ageFilter !== 'all' ? AGE_RATING_INFO[ageFilter].titleLabel : null,
                        exploreFilter === 'movie'
                          ? 'Filmes'
                          : exploreFilter === 'series'
                            ? 'Animes'
                            : exploreFilter === 'airing'
                              ? 'Temporada'
                              : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : exploreFilter === 'airing'
                      ? 'Destaques da Temporada'
                      : exploreFilter === 'movie'
                        ? 'Filmes de Anime'
                        : exploreFilter === 'series'
                          ? 'Séries de Anime'
                          : 'Catálogo Completo'}
          </h2>
          <p className="text-[12px] text-[#A3A3A8] mt-0.5">
            {section === 'rankings'
              ? `${activeRankingMeta?.sourceName ?? 'Ranking'}${selectedApiGenre ? ` · ${activeGenreLabel}` : ''}`
              : section === 'decades'
                ? `${activeDecadeMeta.subtitlePt}${selectedApiGenre ? ` · ${activeGenreLabel}` : ''}`
                : ageFilter !== 'all'
                  ? AGE_RATING_INFO[ageFilter].description
                  : selectedApiGenre
                    ? `Animes e filmes de ${activeGenreLabel}`
                    : 'Role para carregar mais animes automaticamente'}
          </p>
        </div>

        {(section === 'rankings' || section === 'decades') && (
          <button
            type="button"
            onClick={() =>
              void (section === 'rankings'
                ? loadRanking(selectedRankingId, selectedApiGenre, true)
                : loadDecade(selectedDecadeId, selectedApiGenre, true))
            }
            disabled={remoteLoading}
            className="min-h-[36px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[12px] text-[#D4D4D8] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${remoteLoading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        )}
      </div>

      {/* Grade de pôsteres com rolagem infinita automática */}
      <section>
        {isLoadingGrid ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 -mx-0.5 sm:mx-0 sm:gap-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="w-full">
                <div className="w-full aspect-[2/3] rounded-xl bg-[#171717] border border-white/10 animix-shimmer" />
                <div className="h-3 w-3/4 rounded bg-[#171717] mt-2" />
              </div>
            ))}
          </div>
        ) : section !== 'explore' && remoteError ? (
          <div className="rounded-2xl bg-[#171717] border border-white/10 p-8 text-center">
            <p className="text-[14px] text-white font-medium">
              Não foi possível carregar esta lista agora
            </p>
            <p className="text-[12px] text-[#A3A3A8] mt-1">{remoteError}</p>
            <button
              type="button"
              onClick={() =>
                void (section === 'rankings'
                  ? loadRanking(selectedRankingId, selectedApiGenre, true)
                  : loadDecade(selectedDecadeId, selectedApiGenre, true))
              }
              className="mt-4 min-h-[40px] px-4 py-2 rounded-xl text-[12.5px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--nuvio-accent)' }}
            >
              Tentar novamente
            </button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-2xl bg-[#171717] border border-white/10 p-8 text-center">
            <p className="text-[14px] text-white font-medium">
              Nenhum anime encontrado para essa combinação de filtros
            </p>
            <p className="text-[12px] text-[#A3A3A8] mt-1">
              Tente remover um filtro para visualizar mais títulos.
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-4 min-h-[40px] px-4 py-2 rounded-xl text-[12.5px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 items-start gap-x-2 gap-y-3 -mx-0.5 sm:mx-0 sm:gap-x-3 sm:gap-y-3.5">
              {visibleItems.map((item, idx) =>
                renderPosterCard(
                  item,
                  idx,
                  section !== 'explore' && ageFilter === 'all',
                ),
              )}
            </div>

            {/* Sentinela invisível de rolagem infinita */}
            <div ref={sentinelRef} className="w-full h-16 flex items-center justify-center mt-4">
              {loadingMore && (
                <div className="inline-flex items-center gap-2 text-[12.5px] text-[#A3A3A8]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--nuvio-accent)]" />
                  <span>Carregando mais títulos...</span>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
});
