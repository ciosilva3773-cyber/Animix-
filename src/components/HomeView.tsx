import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Flame,
  History,
  Play,
  Plus,
  Radio,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import {
  CalendarEntry,
  ContinueWatchingItem,
  HomeCatalogSection,
  LibraryStatus,
  MetaPreview,
  NuvioCollection,
  PosterCardStyle,
  XperienceFolder,
} from '../types/nuvio';
import { getCachedPt, isLikelyPortuguese, translateToPtBr } from '../services/translatePt';
import {
  ArtworkEnrichmentResult,
  peekCachedArtwork,
  resolveOfficialArtwork,
} from '../services/artworkEnrichment';
import { resolveHeroFullHdSources } from '../utils/heroArtwork';
import { isUnreleasedAnime } from '../utils/animeStatus';
import {
  fetchDiscoverAniListCatalog,
  fetchDiscoverKitsuBrowsePage,
  FORMAT_PT_MAP,
  GENRE_PT_MAP,
  unifyAnimeSeriesList,
} from '../services/xperienceAnime';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { resolveAnimeAudioStatus } from '../utils/animeAudio';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { PosterCover } from './PosterCover';
import { HomeSkeleton } from './AnimixLoader';
import { formatCalendarSubtitle } from './CalendarModal';
import { useHorizontalElasticScroll } from '../hooks/useElasticOverscroll';

interface HomeViewProps {
  heroItems: MetaPreview[];
  continueWatching: ContinueWatchingItem[];
  calendar?: CalendarEntry[];
  sections: HomeCatalogSection[];
  xperienceFolders: XperienceFolder[];
  collections: NuvioCollection[];
  allKnownMeta: MetaPreview[];
  posterCardStyle: PosterCardStyle;
  showRatingsOnPosters: boolean;
  showLibraryBadge: boolean;
  blurUnwatchedThumbnails: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  onRetryLoad: () => void;
  onOpenFolder: (folder: XperienceFolder) => void;
  onOpenCalendar?: () => void;
  isInLibrary: (metaId: string) => boolean;
  onOpenMeta: (meta: MetaPreview) => void;
  onQuickPlay: (meta: MetaPreview) => void;
  onResumeItem: (item: ContinueWatchingItem) => void;
  onRemoveContinueWatching: (id: string) => void;
  onToggleLibrary: (meta: MetaPreview) => void;
  onOpenDiscover: () => void;
  onOpenLibrary: (tab?: LibraryStatus) => void;
  onSearchGenre: (genre: string) => void;
  revealAnimating?: boolean;
  isActiveTab?: boolean;
}

const FOLDER_ICON_MAP: Record<
  string,
  React.ComponentType<{ className?: string; style?: React.CSSProperties; strokeWidth?: number }>
> = {
  'anime.top_rated': Award,
  'anime.latest_release': Sparkles,
  'anime.trending': Flame,
  'anime.most_popular': TrendingUp,
  'anime.upcoming': Clock,
  'anime.airing_now': Radio,
  'anime.last_season': History,
  'anime.this_season': Calendar,
  'anime.next_season': CalendarClock,
  'anime.ghibli': Film,
  'anime.crunchyroll_top50': Trophy,
  'anime.hidive': Tv,
};

function getFolderIcon(slug: string) {
  return FOLDER_ICON_MAP[slug] || Star;
}

const FOLDER_SOURCE_ROW_MAP: Record<string, string[]> = {
  'anime.top_rated': ['anime_best_series', 'anime_best_movies'],
  'anime.latest_release': ['anime_trending_series', 'anime_trending_movies'],
  'anime.trending': ['anime_trending_movies', 'anime_trending_series'],
  'anime.most_popular': ['kb_crunchyroll_top50_series', 'anime_best_series'],
  'anime.upcoming': ['anime_best_movies', 'anime_trending_movies'],
  'anime.airing_now': ['streaming_hidive_series', 'anime_trending_series'],
  'anime.last_season': ['anime_best_series', 'kb_crunchyroll_top50_series'],
  'anime.this_season': ['streaming_hidive_series', 'anime_trending_series'],
  'anime.next_season': ['anime_trending_series', 'anime_best_series'],
  'anime.ghibli': ['anime_ghibli', 'anime_best_movies'],
  'anime.crunchyroll_top50': ['kb_crunchyroll_top50_series', 'anime_trending_series'],
  'anime.hidive': ['streaming_hidive_series', 'kb_crunchyroll_top50_series'],
};

const HOME_CATEGORY_CHIPS = [
  'Tudo',
  'Em exibição',
  'Em breve',
  'Filmes',
  'Ação',
  'Aventura',
  'Fantasia',
  'Romance',
  'Drama',
  'Comédia',
  'Mistério',
  'Suspense',
  'Psicológico',
  'Ficção Científica',
  'Mecha',
  'Cotidiano',
  'Esportes',
  'Sobrenatural',
  'Terror',
  'Clássicos',
];

const HOME_CATEGORY_TO_API_GENRE: Record<string, string> = {
  Ação: 'Action',
  Aventura: 'Adventure',
  Fantasia: 'Fantasy',
  Romance: 'Romance',
  Drama: 'Drama',
  Comédia: 'Comedy',
  Mistério: 'Mystery',
  Suspense: 'Thriller',
  Psicológico: 'Psychological',
  'Ficção Científica': 'Sci-Fi',
  Mecha: 'Mecha',
  Cotidiano: 'Slice of Life',
  Esportes: 'Sports',
  Sobrenatural: 'Supernatural',
  Terror: 'Horror',
};

const ROW_ACTION_GENRE_MAP: Record<string, string> = {
  anime_action_shonen: 'Ação',
  anime_adventure: 'Aventura',
  anime_fantasy_isekai: 'Fantasia',
  anime_romance_drama: 'Romance',
  anime_mystery_thriller: 'Mistério',
  anime_scifi_mecha: 'Ficção Científica',
  anime_comedy_slice: 'Comédia',
  anime_sports: 'Esportes',
  anime_horror_supernatural: 'Sobrenatural',
};

const ROW_ACTION_FOLDER_MAP: Record<string, string> = {
  anime_trending_series: 'anime.trending',
  anime_trending_movies: 'anime.trending',
  streaming_hidive_series: 'anime.airing_now',
  anime_this_season: 'anime.this_season',
  anime_upcoming_series: 'anime.upcoming',
  kb_crunchyroll_top50_series: 'anime.most_popular',
  anime_favorites: 'anime.most_popular',
  anime_best_series: 'anime.top_rated',
  anime_best_movies: 'anime.top_rated',
  anime_ghibli: 'anime.ghibli',
};

const INITIAL_VISIBLE_SECTIONS = 5;
const SECTION_BATCH_STEP = 5;

function formatAirDateLabel(isoDate: string): string {
  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const tomorrow = new Date(today.getTime() + 86_400_000).toISOString().slice(0, 10);
  if (isoDate === todayIso) return 'Hoje';
  if (isoDate === tomorrow) return 'Amanhã';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return dt
    .toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
    .replace('.', '');
}

const ScrollableRow: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = React.memo(({ className = '', children }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  useHorizontalElasticScroll(trackRef, 14);

  const syncScrollState = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    const el = trackRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 8);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    const raf = window.requestAnimationFrame(syncScrollState);
    const el = trackRef.current;
    if (!el) return () => window.cancelAnimationFrame(raf);
    el.addEventListener('scroll', syncScrollState, { passive: true });
    window.addEventListener('resize', syncScrollState);
    return () => {
      window.cancelAnimationFrame(raf);
      el.removeEventListener('scroll', syncScrollState);
      window.removeEventListener('resize', syncScrollState);
    };
  }, [syncScrollState]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <div className="relative group/row">
      {canLeft && (
        <button
          type="button"
          onClick={() => scrollByDir(-1)}
          aria-label="Rolar para a esquerda"
          className="hidden md:flex absolute -left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/80 border border-white/15 text-white items-center justify-center shadow-2xl opacity-0 group-hover/row:opacity-100 hover:bg-black transition cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}
      <div
        ref={trackRef}
        className={`flex items-start overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 ${className}`}
      >
        {children}
      </div>
      {canRight && (
        <button
          type="button"
          onClick={() => scrollByDir(1)}
          aria-label="Rolar para a direita"
          className="hidden md:flex absolute -right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/80 border border-white/15 text-white items-center justify-center shadow-2xl opacity-0 group-hover/row:opacity-100 hover:bg-black transition cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    </div>
  );
});

interface HomeHeroCarouselProps {
  heroSlides: MetaPreview[];
  continueWatching: ContinueWatchingItem[];
  isInLibrary: (metaId: string) => boolean;
  onQuickPlay: (meta: MetaPreview) => void;
  onOpenMeta: (meta: MetaPreview) => void;
  onToggleLibrary: (meta: MetaPreview) => void;
  revealAnimating: boolean;
  isActiveTab: boolean;
}

const HomeHeroCarousel: React.FC<HomeHeroCarouselProps> = React.memo(
  ({
    heroSlides,
    continueWatching,
    isInLibrary,
    onQuickPlay,
    onOpenMeta,
    onToggleLibrary,
    revealAnimating,
    isActiveTab,
  }) => {
    const [heroIndex, setHeroIndex] = useState(0);
    const [heroPausedByUser, setHeroPausedByUser] = useState(false);
    const [, setAudioRevision] = useState(0);
    const [heroArtworkMap, setHeroArtworkMap] = useState<Record<string, ArtworkEnrichmentResult>>({});
    const [heroTranslatedDescs, setHeroTranslatedDescs] = useState<Record<string, string>>({});
    const touchStartXRef = useRef<number | null>(null);

    const slideCount = heroSlides.length;

    useEffect(() => {
      const onAudioUpdated = () => setAudioRevision((prev) => prev + 1);
      window.addEventListener('animix-audio-updated', onAudioUpdated);
      return () => window.removeEventListener('animix-audio-updated', onAudioUpdated);
    }, []);

    useEffect(() => {
      if (heroSlides.length === 0) return;
      let cancelled = false;

      const currentSlide = heroSlides[heroIndex];
      const nextSlide = slideCount > 1 ? heroSlides[(heroIndex + 1) % slideCount] : undefined;
      const targets = [currentSlide, nextSlide].filter((s): s is MetaPreview => Boolean(s));

      const cachedPatch: Record<string, ArtworkEnrichmentResult> = {};
      let hasCachedPatch = false;
      for (const slide of targets) {
        if (heroArtworkMap[slide.id]) continue;
        const cached = peekCachedArtwork(slide);
        if (cached && (cached.tvdbBackground || cached.metahubBackground || cached.kitsuCover)) {
          cachedPatch[slide.id] = cached;
          hasCachedPatch = true;
          continue;
        }
        resolveOfficialArtwork(slide).then((art) => {
          if (!cancelled && art) {
            setHeroArtworkMap((prev) => (prev[slide.id] ? prev : { ...prev, [slide.id]: art }));
          }
        });
      }

      if (hasCachedPatch) {
        setHeroArtworkMap((prev) => ({ ...prev, ...cachedPatch }));
      }

      return () => {
        cancelled = true;
      };
    }, [heroSlides, heroIndex, slideCount, heroArtworkMap]);

    useEffect(() => {
      if (heroIndex >= slideCount && slideCount > 0) {
        setHeroIndex(0);
      }
    }, [heroIndex, slideCount]);

    const goToNextHero = useCallback(() => {
      if (slideCount <= 1) return;
      setHeroIndex((prev) => (prev + 1) % slideCount);
    }, [slideCount]);

    const goToPrevHero = useCallback(() => {
      if (slideCount <= 1) return;
      setHeroIndex((prev) => (prev - 1 + slideCount) % slideCount);
    }, [slideCount]);

    useEffect(() => {
      if (!isActiveTab || heroPausedByUser || slideCount <= 1) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const timer = window.setTimeout(() => {
        setHeroIndex((prev) => (prev + 1) % slideCount);
      }, 6500);
      return () => window.clearTimeout(timer);
    }, [heroIndex, heroPausedByUser, slideCount, isActiveTab]);

    const hero = heroSlides[heroIndex] ?? heroSlides[0];

    useEffect(() => {
      if (!hero?.description) return;
      if (getCachedPt(hero.description) || isLikelyPortuguese(hero.description)) return;
      let cancelled = false;
      translateToPtBr(hero.description).then((translated) => {
        if (!cancelled && translated) {
          setHeroTranslatedDescs((prev) => ({ ...prev, [hero.id]: translated }));
        }
      });
      return () => {
        cancelled = true;
      };
    }, [hero?.id, hero?.description]);

    if (!hero) return null;

    const nextIdx = slideCount > 1 ? (heroIndex + 1) % slideCount : -1;
    const renderedSlideIndices = nextIdx >= 0 && nextIdx !== heroIndex ? [heroIndex, nextIdx] : [heroIndex];

    const heroInLibrary = isInLibrary(hero.id);
    const heroCw = continueWatching.find((c) => c.metaId === hero.id) ?? null;

    const handleHeroTouchStart = (e: React.TouchEvent) => {
      touchStartXRef.current = e.touches[0]?.clientX ?? null;
      setHeroPausedByUser(true);
    };

    const handleHeroTouchEnd = (e: React.TouchEvent) => {
      const startX = touchStartXRef.current;
      const endX = e.changedTouches[0]?.clientX ?? null;
      touchStartXRef.current = null;
      if (startX !== null && endX !== null) {
        const delta = endX - startX;
        if (Math.abs(delta) > 48) {
          if (delta < 0) goToNextHero();
          else goToPrevHero();
        }
      }
      setHeroPausedByUser(false);
    };

    return (
      <section
        className="relative overflow-hidden min-h-[470px] sm:min-h-[560px] lg:min-h-[620px] flex flex-col justify-end select-none"
        onMouseEnter={() => setHeroPausedByUser(true)}
        onMouseLeave={() => setHeroPausedByUser(false)}
        onTouchStart={handleHeroTouchStart}
        onTouchEnd={handleHeroTouchEnd}
      >
        {/* Monta apenas o slide ativo e o próximo pré-carregado para evitar 6 camadas Full HD simultâneas */}
        {renderedSlideIndices.map((idx) => {
          const slide = heroSlides[idx];
          if (!slide) return null;
          const active = idx === heroIndex;
          const cachedArt = heroArtworkMap[slide.id] ?? peekCachedArtwork(slide);
          const heroMedia = resolveHeroFullHdSources(slide, cachedArt);
          return (
            <div
              key={slide.id}
              aria-hidden={!active}
              className={`absolute inset-0 transition-opacity duration-500 ease-out ${
                active ? 'opacity-100 z-[1]' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              <MediaImage
                src={heroMedia.src}
                previewSrc={heroMedia.previewSrc}
                fallbackSrcs={heroMedia.fallbackSrcs}
                alt={slide.name}
                aspect="wide"
                priority
                className="w-full h-full object-cover object-[50%_20%]"
                fallbackLabel={slide.name}
              />
            </div>
          );
        })}

        <div
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,9,0.58) 0%, rgba(9,9,9,0.12) 36%, rgba(9,9,9,0.82) 76%, #090909 100%)',
          }}
        />
        <div
          className="hidden sm:block absolute inset-0 z-[2] pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(9,9,9,0.88) 0%, rgba(9,9,9,0.45) 45%, rgba(9,9,9,0.12) 100%)',
          }}
        />

        {/* Conteúdo principal do Hero */}
        <div
          className={`relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-14 lg:px-20 pb-2.5 sm:pb-3.5 pt-[calc(5.25rem+var(--safe-top))] sm:pt-[calc(8.5rem+var(--safe-top))] ${
            revealAnimating ? 'animix-hero-reveal' : ''
          }`}
        >
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <span
                className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold tracking-wide uppercase text-white"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                Em Destaque
              </span>
              <span className="text-[12px] text-white/85 font-medium">
                {hero.type === 'series' ? 'Anime' : 'Filme'} ·{' '}
                {hero.genres
                  .slice(0, 2)
                  .map((g) => GENRE_PT_MAP[g] ?? g)
                  .join(' · ')}
                {hero.seasonLabel ? ` · ${hero.seasonLabel}` : ''}
              </span>
            </div>

            <h1 className="font-display text-[28px] sm:text-[46px] lg:text-[56px] leading-[1.04] font-bold tracking-tight text-white">
              {hero.name}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-[12px] sm:text-[13px] text-white/80 mt-3 font-medium">
              <AgeRatingBadge rating={resolveAnimeAgeRating(hero)} size="sm" />
              {(hero.ratings?.mal || hero.imdbRating) && (
                <span className="text-white font-semibold inline-flex items-center gap-1 tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  {(hero.ratings?.mal ?? hero.imdbRating)?.toFixed(1)}
                  {hero.ratings?.mal && <span className="text-[10.5px] text-white/60 font-normal">MAL</span>}
                </span>
              )}
              <span className="text-white/40">·</span>
              <span className="tabular-nums">{hero.year}</span>
              {hero.runtime && (
                <>
                  <span className="text-white/40">·</span>
                  <span>{hero.runtime}</span>
                </>
              )}
              <span className="px-2 py-0.5 rounded border border-white/25 text-[10.5px] text-white/90">
                {resolveAnimeAudioStatus(hero).hasDub ? 'DUB' : 'LEG'}
              </span>
              {hero.badges?.[0] && (
                <span className="px-2 py-0.5 rounded border border-white/25 text-[10.5px] text-white/90">
                  {FORMAT_PT_MAP[hero.badges[0]] ?? hero.badges[0]}
                </span>
              )}
            </div>

            <p className="text-[13.5px] sm:text-[14.5px] leading-relaxed text-white/75 mt-3 line-clamp-2 sm:line-clamp-3">
              {heroTranslatedDescs[hero.id] || getCachedPt(hero.description) || hero.description}
            </p>

            <div className="flex items-center gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => onQuickPlay(hero)}
                className="nv-btn-primary h-11 sm:h-12 px-6 sm:px-7 rounded-xl font-semibold text-[13.5px] sm:text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer flex-1 sm:flex-initial"
              >
                <Play className="w-4 h-4 fill-current" />
                {heroCw
                  ? heroCw.seasonNumber && heroCw.episodeNumber
                    ? `Continuar T${heroCw.seasonNumber} E${heroCw.episodeNumber}`
                    : 'Continuar'
                  : 'Assistir'}
              </button>
              <button
                type="button"
                onClick={() => onOpenMeta(hero)}
                className="h-11 sm:h-12 px-5 rounded-xl glass-chip text-white text-[13.5px] font-medium hover:bg-white/15 transition cursor-pointer"
              >
                Detalhes
              </button>
              <button
                type="button"
                onClick={() => onToggleLibrary(hero)}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl glass-chip text-white flex items-center justify-center hover:bg-white/15 transition cursor-pointer"
                title={heroInLibrary ? 'Remover de Minha lista' : 'Adicionar à Minha lista'}
                aria-label={heroInLibrary ? 'Remover de Minha lista' : 'Adicionar à Minha lista'}
              >
                {heroInLibrary ? (
                  <Bookmark
                    className="w-4.5 h-4.5"
                    style={{ color: 'var(--nuvio-accent)', fill: 'var(--nuvio-accent)' }}
                  />
                ) : (
                  <Plus className="w-5 h-5" />
                )}
              </button>
            </div>

            {slideCount > 1 && (
              <div className="flex items-center gap-3 mt-3 sm:mt-3.5">
                <div className="flex items-center gap-2">
                  {heroSlides.map((item, idx) => {
                    const active = idx === heroIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setHeroIndex(idx)}
                        className="h-1.5 rounded-full transition-all duration-300 cursor-pointer"
                        style={{
                          width: active ? '32px' : '10px',
                          backgroundColor: active ? 'var(--nuvio-accent)' : 'rgba(255,255,255,0.28)',
                        }}
                        aria-label={`Destaque ${idx + 1}: ${item.name}`}
                      />
                    );
                  })}
                </div>

                <span className="hidden sm:inline text-[11px] font-medium text-white/55 tabular-nums ml-1">
                  {heroIndex + 1} / {slideCount}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  },
);

const HomePosterCard: React.FC<{
  item: MetaPreview;
  priority?: boolean;
  onOpenMeta: (meta: MetaPreview) => void;
}> = React.memo(({ item, priority = false, onOpenMeta }) => (
  <button
    type="button"
    onClick={() => onOpenMeta(item)}
    className="shrink-0 w-[128px] sm:w-[148px] flex flex-col items-stretch cursor-pointer group text-left animix-card-press"
  >
    <PosterCover
      item={item}
      priority={priority}
      className="nuvio-poster-aspect rounded-xl"
      imageClassName="md:transition-transform md:duration-300 md:group-hover:scale-[1.03]"
    />
    <div className="mt-1 px-0.5 text-[12px] sm:text-[12.5px] font-semibold text-white leading-tight truncate">
      {item.name}
    </div>
    {item.year && (
      <div className="px-0.5 text-[10.5px] sm:text-[11px] text-[#A3A3A8] leading-tight mt-0.5 truncate tabular-nums">
        {item.year}
      </div>
    )}
  </button>
));

const HomeWideCard: React.FC<{
  item: MetaPreview;
  showRatingsOnPosters: boolean;
  onOpenMeta: (meta: MetaPreview) => void;
}> = React.memo(({ item, showRatingsOnPosters, onOpenMeta }) => (
  <button
    type="button"
    onClick={() => onOpenMeta(item)}
    className="nv-card group relative shrink-0 w-[264px] sm:w-[297px] rounded-2xl overflow-hidden cursor-pointer text-left"
  >
    <div className="relative h-[146px] sm:h-[163px] nuvio-grain overflow-hidden">
      <MediaImage
        src={item.background || item.poster}
        fallbackSrc={item.poster}
        alt={item.name}
        className="w-full h-full object-cover md:transition-transform md:duration-500 md:group-hover:scale-105"
        fallbackLabel={item.name}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
      <div className="absolute top-2.5 left-2.5">
        <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
      </div>
      {isUnreleasedAnime(item) ? (
        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/85 border border-amber-400/55 text-[10px] font-bold text-amber-300">
          Em breve
        </div>
      ) : showRatingsOnPosters && item.imdbRating ? (
        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/75 border border-white/10 text-[10.5px] font-semibold text-white tabular-nums">
          ★ {item.imdbRating.toFixed(1)}
        </div>
      ) : null}
      <div className="absolute left-3.5 right-3.5 bottom-3">
        <div className="text-[14px] font-semibold text-white leading-tight truncate">
          {item.name}
        </div>
        <div className="text-[11px] text-white/70 mt-0.5 truncate">
          {item.type === 'series' ? 'Anime' : 'Filme'} · {item.year}
          {item.genres[0] ? ` · ${item.genres[0]}` : ''}
        </div>
      </div>
    </div>
  </button>
));

const HomeRankedCard: React.FC<{
  item: MetaPreview;
  rank: number;
  priority?: boolean;
  onOpenMeta: (meta: MetaPreview) => void;
}> = React.memo(({ item, rank, priority = false, onOpenMeta }) => {
  const isDoubleDigit = rank >= 10;
  const cardWidthClass =
    rank === 1
      ? 'w-[148px] sm:w-[168px]'
      : isDoubleDigit
        ? 'w-[166px] sm:w-[186px]'
        : 'w-[158px] sm:w-[178px]';
  const offsetPadClass =
    rank === 1
      ? 'pl-[20px] sm:pl-[24px]'
      : isDoubleDigit
        ? 'pl-[38px] sm:pl-[42px]'
        : 'pl-[30px] sm:pl-[34px]';
  const numBoxClass =
    rank === 1
      ? 'w-[28px] sm:w-[32px]'
      : isDoubleDigit
        ? 'w-[47px] sm:w-[51px]'
        : 'w-[41px] sm:w-[45px]';

  return (
    <button
      type="button"
      onClick={() => onOpenMeta(item)}
      className={`relative shrink-0 flex flex-col cursor-pointer group text-left animix-card-press ${cardWidthClass}`}
    >
      <div className={`relative w-full ${offsetPadClass}`}>
        <span
          aria-hidden="true"
          className={`rank-num pointer-events-none absolute left-0 bottom-[-2px] z-0 ${numBoxClass} pr-0 text-right whitespace-nowrap ${
            isDoubleDigit ? 'rank-num--double' : ''
          }`}
        >
          {rank}
        </span>
        <PosterCover
          item={item}
          priority={priority}
          className="z-10 shrink-0 !w-[128px] sm:!w-[144px] h-[192px] sm:h-[216px] rounded-xl shadow-[-6px_0_14px_rgba(0,0,0,0.65)] md:group-hover:scale-[1.03]"
        />
      </div>
      <div className={`mt-1 ${offsetPadClass} pr-0.5 text-[12px] font-semibold text-white leading-tight truncate`}>
        {item.name}
      </div>
      {item.year && (
        <div className={`${offsetPadClass} text-[10.5px] text-[#A3A3A8] leading-tight mt-0.5 truncate tabular-nums`}>
          {item.year}
        </div>
      )}
    </button>
  );
});

const HomeSectionRow: React.FC<{
  section: HomeCatalogSection;
  isTopPriorityRow: boolean;
  continueWatching: ContinueWatchingItem[];
  calendar: CalendarEntry[];
  xperienceFolders: XperienceFolder[];
  folderCoverMap: Record<string, { url: string; fallback?: string }>;
  knownMetaById: Map<string, MetaPreview>;
  showRatingsOnPosters: boolean;
  blurUnwatchedThumbnails: boolean;
  onOpenMeta: (meta: MetaPreview) => void;
  onResumeItem: (item: ContinueWatchingItem) => void;
  onRemoveContinueWatching: (id: string) => void;
  onOpenLibrary: (tab?: LibraryStatus) => void;
  onOpenCalendar?: () => void;
  onOpenDiscover: () => void;
  onOpenFolder: (folder: XperienceFolder) => void;
  onSelectGenreFilter: (genre: string) => void;
}> = React.memo(
  ({
    section,
    isTopPriorityRow,
    continueWatching,
    calendar,
    xperienceFolders,
    folderCoverMap,
    knownMetaById,
    showRatingsOnPosters,
    blurUnwatchedThumbnails,
    onOpenMeta,
    onResumeItem,
    onRemoveContinueWatching,
    onOpenLibrary,
    onOpenCalendar,
    onOpenDiscover,
    onOpenFolder,
    onSelectGenreFilter,
  }) => {
    if (section.kind === 'continue_watching') {
      if (continueWatching.length === 0) return null;
      return (
        <section className="animix-section-row">
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <h2 className="text-[17px] sm:text-[19px] font-semibold tracking-tight text-white">
              {section.title}
            </h2>
            <button
              type="button"
              onClick={() => onOpenLibrary('watching')}
              className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
            >
              Ver tudo
            </button>
          </div>
          <ScrollableRow className="gap-2 sm:gap-2.5">
            {continueWatching.map((item, idx) => {
              const pct =
                item.durationSeconds > 0
                  ? Math.min(
                      100,
                      Math.max(
                        item.positionSeconds > 0 ? 3 : 0,
                        Math.round((item.positionSeconds / item.durationSeconds) * 100),
                      ),
                    )
                  : 0;
              const remainingMin = Math.max(
                1,
                Math.round(Math.max(0, item.durationSeconds - item.positionSeconds) / 60),
              );
              const subLabel =
                item.seasonNumber && item.episodeNumber
                  ? item.absoluteEpisodeNumber && item.absoluteEpisodeNumber !== item.episodeNumber
                    ? `Ep. ${item.absoluteEpisodeNumber} (T${item.seasonNumber} E${item.episodeNumber})${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                    : `T${item.seasonNumber} E${item.episodeNumber}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                  : 'Filme';
              return (
                <div
                  key={item.id}
                  onClick={() => onResumeItem(item)}
                  className="nv-card group relative shrink-0 w-[272px] sm:w-[301px] rounded-2xl overflow-hidden cursor-pointer"
                >
                  <div className="relative h-[150px] sm:h-[165px] nuvio-grain overflow-hidden">
                    <MediaImage
                      src={item.background || item.poster}
                      fallbackSrc={item.poster}
                      alt={item.name}
                      priority={idx < 3}
                      className={`w-full h-full object-cover md:transition-transform md:duration-500 md:group-hover:scale-105 ${
                        blurUnwatchedThumbnails ? 'blur-sm' : ''
                      }`}
                      fallbackLabel={item.name}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveContinueWatching(item.id);
                      }}
                      className="absolute top-2.5 right-11 w-7 h-7 rounded-full bg-black/70 border border-white/15 flex items-center justify-center text-white/80 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition hover:text-white cursor-pointer"
                      title="Remover"
                      aria-label={`Remover ${item.name} de continuar assistindo`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>

                    <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/70 flex items-center justify-center border border-white/15">
                      <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                    </div>

                    <div className="absolute left-3.5 right-3.5 bottom-3">
                      <div className="text-[14px] font-semibold text-white leading-tight truncate">
                        {item.name}
                      </div>
                      <div className="text-[11.5px] text-white/75 mt-0.5 truncate tabular-nums">
                        {subLabel} · {remainingMin} min
                      </div>
                    </div>
                  </div>
                  <div className="h-[3px] w-full bg-white/10">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--nuvio-accent)' }}
                    />
                  </div>
                </div>
              );
            })}
          </ScrollableRow>
        </section>
      );
    }

    if (section.kind === 'calendar') {
      const upcomingEntries = calendar.slice(0, 14);
      if (upcomingEntries.length === 0) return null;
      return (
        <section className="animix-section-row">
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <h2 className="text-[17px] sm:text-[19px] font-semibold tracking-tight text-white flex items-center gap-2">
              <CalendarClock className="w-4.5 h-4.5" style={{ color: 'var(--nuvio-accent)' }} />
              <span>{section.title}</span>
            </h2>
            {onOpenCalendar && (
              <button
                type="button"
                onClick={onOpenCalendar}
                className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Calendário completo
              </button>
            )}
          </div>
          <ScrollableRow className="gap-2 sm:gap-2.5">
            {upcomingEntries.map((entry) => {
              const targetMeta = knownMetaById.get(entry.metaId);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    if (targetMeta) onOpenMeta(targetMeta);
                    else if (onOpenCalendar) onOpenCalendar();
                  }}
                  className="nv-card group shrink-0 w-[243px] sm:w-[272px] rounded-2xl overflow-hidden text-left cursor-pointer"
                >
                  <div className="relative h-[130px] sm:h-[142px] overflow-hidden nuvio-grain">
                    <MediaImage
                      src={entry.background || entry.poster}
                      fallbackSrc={entry.poster}
                      alt={entry.seriesName}
                      className="w-full h-full object-cover md:transition-transform md:duration-500 md:group-hover:scale-105"
                      fallbackLabel={entry.seriesName}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/30 to-black/15" />
                    <div className="pointer-events-none absolute top-2.5 right-2.5 z-10">
                      <AgeRatingBadge
                        rating={resolveAnimeAgeRating(
                          targetMeta ?? { name: entry.seriesName, type: 'series' },
                        )}
                        size="xs"
                      />
                    </div>
                    <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10.5px] font-semibold text-white">
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--nuvio-accent)' }}
                      />
                      <span>{formatAirDateLabel(entry.airDate)}</span>
                      <span className="text-white/60 font-mono-num">· {entry.airTime}</span>
                    </div>
                    <div className="absolute inset-x-3 bottom-2.5">
                      <div className="text-[13.5px] font-semibold text-white leading-tight truncate">
                        {entry.seriesName}
                      </div>
                      <div className="text-[11px] text-white/75 mt-0.5 truncate">
                        {formatCalendarSubtitle(entry)}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </ScrollableRow>
        </section>
      );
    }

    if (section.kind === 'collections') {
      return (
        <section className="animix-section-row">
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <h2 className="text-[17px] sm:text-[19px] font-semibold tracking-tight text-white">
              {section.title}
            </h2>
            <button
              type="button"
              onClick={onOpenDiscover}
              className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
            >
              Explorar
            </button>
          </div>
          <ScrollableRow className="gap-2 sm:gap-2.5">
            {xperienceFolders.map((folder) => {
              const Icon = getFolderIcon(folder.slug);
              const accent = folder.accent || '#E52338';
              const cover = folderCoverMap[folder.id];
              const coverUrl = cover?.url;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => onOpenFolder({ ...folder, backdropUrl: coverUrl || cover?.fallback })}
                  className="group relative shrink-0 w-[231px] sm:w-[260px] h-[130px] sm:h-[144px] rounded-2xl overflow-hidden border border-white/15 hover:border-white/35 transition-colors duration-200 cursor-pointer text-left p-4 flex flex-col justify-between bg-[#1D1D22] nuvio-grain animix-card-press"
                  style={{
                    backgroundImage:
                      folder.gradient ||
                      'linear-gradient(135deg, #24161A 0%, #17171B 60%, #111114 100%)',
                  }}
                >
                  {coverUrl && (
                    <MediaImage
                      src={coverUrl}
                      fallbackSrc={cover?.fallback}
                      alt={folder.title}
                      className="absolute inset-0 w-full h-full object-cover object-center opacity-70 md:transition-transform md:duration-500 md:group-hover:scale-105 md:group-hover:opacity-85"
                      fallbackLabel={folder.title}
                    />
                  )}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(9,9,11,0.28) 0%, rgba(9,9,11,0.52) 48%, rgba(9,9,11,0.92) 100%)',
                    }}
                  />
                  <div
                    className="pointer-events-none absolute inset-0 opacity-25 mix-blend-screen"
                    style={{
                      background: `radial-gradient(circle at top left, ${accent} 0%, transparent 58%)`,
                    }}
                  />
                  <div className="relative z-10 flex items-center justify-between">
                    <span
                      className="w-8 h-8 rounded-xl flex items-center justify-center border border-white/15 bg-black/60 shadow-lg"
                      style={{ color: accent }}
                    >
                      <Icon className="w-4 h-4" strokeWidth={2.2} />
                    </span>
                    <span className="w-7 h-7 rounded-full flex items-center justify-center bg-black/50 border border-white/10 text-white/70">
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="relative z-10">
                    <div className="text-[15.5px] sm:text-[16.5px] font-bold tracking-tight text-white leading-tight truncate drop-shadow">
                      {folder.title}
                    </div>
                    {folder.subtitle && (
                      <div className="text-[11.5px] text-white/75 mt-0.5 truncate drop-shadow-sm">
                        {folder.subtitle}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </ScrollableRow>
        </section>
      );
    }

    if (section.kind === 'spotlight' || section.items.length === 0) return null;

    const genreAction = ROW_ACTION_GENRE_MAP[section.id];
    const folderSlug = ROW_ACTION_FOLDER_MAP[section.id];
    const linkedFolder = folderSlug
      ? xperienceFolders.find((f) => f.slug === folderSlug)
      : undefined;

    return (
      <section className="animix-section-row">
        <div className="flex items-center justify-between gap-3 mb-1.5">
          <h2 className="text-[17px] sm:text-[19px] font-semibold tracking-tight text-white truncate">
            {section.title}
          </h2>
          {genreAction ? (
            <button
              type="button"
              onClick={() => onSelectGenreFilter(genreAction)}
              className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-0.5"
            >
              <span>Ver tudo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : linkedFolder ? (
            <button
              type="button"
              onClick={() =>
                onOpenFolder({
                  ...linkedFolder,
                  backdropUrl:
                    folderCoverMap[linkedFolder.id]?.url || folderCoverMap[linkedFolder.id]?.fallback,
                })
              }
              className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-0.5"
            >
              <span>Ver tudo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
        <ScrollableRow
          className={section.tileShape === 'ranked' ? 'gap-2.5 sm:gap-3 pt-0.5' : 'gap-2 sm:gap-2.5'}
        >
          {section.items.map((item, idx) =>
            section.tileShape === 'ranked' ? (
              <HomeRankedCard
                key={item.id}
                item={item}
                rank={idx + 1}
                priority={isTopPriorityRow && idx < 4}
                onOpenMeta={onOpenMeta}
              />
            ) : section.tileShape === 'wide' ? (
              <HomeWideCard
                key={item.id}
                item={item}
                showRatingsOnPosters={showRatingsOnPosters}
                onOpenMeta={onOpenMeta}
              />
            ) : (
              <HomePosterCard
                key={item.id}
                item={item}
                priority={isTopPriorityRow && idx < 4}
                onOpenMeta={onOpenMeta}
              />
            ),
          )}
        </ScrollableRow>
      </section>
    );
  },
);

export const HomeView: React.FC<HomeViewProps> = React.memo(
  ({
    heroItems,
    continueWatching,
    calendar = [],
    sections,
    xperienceFolders,
    allKnownMeta,
    showRatingsOnPosters,
    blurUnwatchedThumbnails,
    isLoading,
    errorMessage,
    onRetryLoad,
    onOpenFolder,
    onOpenCalendar,
    isInLibrary,
    onOpenMeta,
    onQuickPlay,
    onResumeItem,
    onRemoveContinueWatching,
    onToggleLibrary,
    onOpenDiscover,
    onOpenLibrary,
    revealAnimating = false,
    isActiveTab = true,
  }) => {
    const [activeCategory, setActiveCategory] = useState('Tudo');
    const [visibleSectionCount, setVisibleSectionCount] = useState(INITIAL_VISIBLE_SECTIONS);
    const sectionsSentinelRef = useRef<HTMLDivElement | null>(null);

    const heroSlides = useMemo(() => heroItems.slice(0, 6), [heroItems]);
    const hasHero = heroSlides.length > 0 || allKnownMeta.length > 0;
    const effectiveHeroSlides = useMemo(
      () => (heroSlides.length > 0 ? heroSlides : allKnownMeta.slice(0, 1)),
      [heroSlides, allKnownMeta],
    );

    const knownMetaById = useMemo(
      () => new Map(allKnownMeta.map((m) => [m.id, m])),
      [allKnownMeta],
    );

    const localCategoryMatches = useMemo(() => {
      if (activeCategory === 'Tudo') return null;
      const target = activeCategory.toLowerCase();
      return allKnownMeta.filter((item) => {
        if (activeCategory === 'Filmes') return item.type === 'movie';
        if (activeCategory === 'Em exibição') {
          return item.status === 'Simulcast' || Boolean(item.nextAiringAt);
        }
        if (activeCategory === 'Em breve') {
          return isUnreleasedAnime(item);
        }
        if (activeCategory === 'Clássicos') {
          const yr = Number(item.year);
          return Number.isFinite(yr) && yr > 1960 && yr < 2015;
        }
        if (activeCategory === 'Cotidiano') {
          return item.genres.some((g) => {
            const lower = g.toLowerCase();
            return lower === 'cotidiano' || lower === 'slice of life';
          });
        }
        return item.genres.some((g) => (GENRE_PT_MAP[g] ?? g).toLowerCase() === target);
      });
    }, [activeCategory, allKnownMeta]);

    const [remoteCatItems, setRemoteCatItems] = useState<MetaPreview[]>([]);
    const [remoteCatPage, setRemoteCatPage] = useState(1);
    const [remoteCatKitsuOffset, setRemoteCatKitsuOffset] = useState(0);
    const [remoteCatLoading, setRemoteCatLoading] = useState(false);
    const [remoteCatHasMore, setRemoteCatHasMore] = useState(false);
    const categorySentinelRef = useRef<HTMLDivElement | null>(null);
    const catReqIdRef = useRef(0);

    const loadCategoryPage = useCallback(
      async (category: string, page: number, kitsuOffset: number, replace: boolean) => {
        const reqId = ++catReqIdRef.current;
        setRemoteCatLoading(true);
        try {
          let fetched: MetaPreview[] = [];
          let hasMore = false;
          let nextKitsuOffset = kitsuOffset;

          if (category === 'Em exibição') {
            const res = await fetchDiscoverKitsuBrowsePage({
              airingOnly: true,
              offset: kitsuOffset,
              limit: 20,
            });
            fetched = res.items;
            hasMore = res.hasMore;
            nextKitsuOffset = res.nextOffset;
          } else if (category === 'Em breve') {
            const res = await fetchDiscoverKitsuBrowsePage({
              upcomingOnly: true,
              offset: kitsuOffset,
              limit: 20,
            });
            fetched = res.items.filter((i) => isUnreleasedAnime(i));
            hasMore = res.hasMore && res.items.length > 0;
            nextKitsuOffset = res.nextOffset;
          } else if (category === 'Filmes') {
            const batch = await fetchDiscoverAniListCatalog('genre', {
              format: 'MOVIE',
              page,
              perPage: 48,
            });
            if (batch.length > 0) {
              fetched = batch;
              hasMore = batch.length >= 24;
            } else {
              const kRes = await fetchDiscoverKitsuBrowsePage({
                format: 'MOVIE',
                offset: kitsuOffset,
                limit: 20,
              });
              fetched = kRes.items;
              hasMore = kRes.hasMore;
              nextKitsuOffset = kRes.nextOffset;
            }
          } else if (category === 'Clássicos') {
            const batch = await fetchDiscoverAniListCatalog('classics', {
              page,
              perPage: 48,
            });
            fetched = batch;
            hasMore = batch.length >= 20;
          } else {
            const apiGenre = HOME_CATEGORY_TO_API_GENRE[category];
            if (apiGenre) {
              const batch = await fetchDiscoverAniListCatalog('genre', {
                genre: apiGenre,
                page,
                perPage: 48,
              });
              if (batch.length > 0) {
                fetched = batch;
                hasMore = batch.length >= 24;
              } else {
                const kRes = await fetchDiscoverKitsuBrowsePage({
                  genre: apiGenre,
                  offset: kitsuOffset,
                  limit: 20,
                });
                fetched = kRes.items;
                hasMore = kRes.hasMore;
                nextKitsuOffset = kRes.nextOffset;
              }
            }
          }

          if (catReqIdRef.current !== reqId) return;
          setRemoteCatItems((prev) => {
            const combined = replace ? fetched : [...prev, ...fetched];
            const seen = new Set<string>();
            const deduped: MetaPreview[] = [];
            for (const item of combined) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                deduped.push(item);
              }
            }
            return unifyAnimeSeriesList(deduped);
          });
          setRemoteCatPage(page + 1);
          setRemoteCatKitsuOffset(nextKitsuOffset);
          setRemoteCatHasMore(hasMore);
        } catch {
          if (catReqIdRef.current === reqId) {
            setRemoteCatHasMore(false);
          }
        } finally {
          if (catReqIdRef.current === reqId) {
            setRemoteCatLoading(false);
          }
        }
      },
      [],
    );

    useEffect(() => {
      if (activeCategory === 'Tudo') {
        catReqIdRef.current += 1;
        setRemoteCatItems([]);
        setRemoteCatPage(1);
        setRemoteCatKitsuOffset(0);
        setRemoteCatHasMore(false);
        setRemoteCatLoading(false);
        return;
      }
      setRemoteCatItems([]);
      setRemoteCatPage(1);
      setRemoteCatKitsuOffset(0);
      setRemoteCatHasMore(true);
      void loadCategoryPage(activeCategory, 1, 0, true);
    }, [activeCategory, loadCategoryPage]);

    useEffect(() => {
      if (activeCategory === 'Tudo' || !remoteCatHasMore || remoteCatLoading) return;
      const node = categorySentinelRef.current;
      if (!node || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && !remoteCatLoading) {
            void loadCategoryPage(activeCategory, remoteCatPage, remoteCatKitsuOffset, false);
          }
        },
        { rootMargin: '420px 0px' },
      );
      observer.observe(node);
      return () => observer.disconnect();
    }, [
      activeCategory,
      remoteCatHasMore,
      remoteCatLoading,
      remoteCatPage,
      remoteCatKitsuOffset,
      loadCategoryPage,
    ]);

    const categoryMatches = useMemo(() => {
      if (activeCategory === 'Tudo' || !localCategoryMatches) return null;
      const seen = new Set<string>();
      const combined: MetaPreview[] = [];
      for (const item of [...localCategoryMatches, ...remoteCatItems]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push(item);
        }
      }
      return unifyAnimeSeriesList(combined);
    }, [activeCategory, localCategoryMatches, remoteCatItems]);

    const renderableSections = useMemo(
      () =>
        sections.filter((s) => {
          if (!s.enabled) return false;
          if (s.kind === 'continue_watching') return continueWatching.length > 0;
          if (s.kind === 'calendar') return calendar.length > 0;
          if (s.kind === 'collections') return xperienceFolders.length > 0;
          if (s.kind === 'spotlight') return false;
          return s.items.length > 0;
        }),
      [sections, continueWatching.length, calendar.length, xperienceFolders.length],
    );

    // Monta progressivamente as fileiras restantes ao rolar sem sacrificar nenhuma seção
    useEffect(() => {
      if (!isActiveTab || activeCategory !== 'Tudo') return;
      if (visibleSectionCount >= renderableSections.length) return;
      const node = sectionsSentinelRef.current;
      if (!node || typeof IntersectionObserver === 'undefined') {
        setVisibleSectionCount(renderableSections.length);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setVisibleSectionCount((prev) =>
              Math.min(renderableSections.length, prev + SECTION_BATCH_STEP),
            );
          }
        },
        { rootMargin: '950px 0px' },
      );
      observer.observe(node);
      return () => observer.disconnect();
    }, [isActiveTab, activeCategory, visibleSectionCount, renderableSections.length]);

    // Aquece lentamente mais fileiras quando ocioso para rolagem rápida sem travar a abertura
    useEffect(() => {
      if (!isActiveTab || activeCategory !== 'Tudo') return;
      if (visibleSectionCount >= renderableSections.length) return;
      const timer = window.setTimeout(() => {
        setVisibleSectionCount((prev) =>
          Math.min(renderableSections.length, prev + 3),
        );
      }, 650);
      return () => window.clearTimeout(timer);
    }, [isActiveTab, activeCategory, visibleSectionCount, renderableSections.length]);

    const visibleSections = useMemo(
      () => renderableSections.slice(0, visibleSectionCount),
      [renderableSections, visibleSectionCount],
    );

    const folderCoverMap = useMemo(() => {
      const rowById = new Map<string, MetaPreview[]>();
      sections.forEach((sec) => {
        if (sec.items.length > 0) rowById.set(sec.id, sec.items);
      });
      const usedIds = new Set<string>();
      const map: Record<string, { url: string; fallback?: string }> = {};

      const pickFrom = (list: MetaPreview[], requireBackground: boolean) =>
        list.find((m) => {
          if (usedIds.has(m.id)) return false;
          return requireBackground ? Boolean(m.background) : Boolean(m.background || m.poster);
        });

      xperienceFolders.forEach((folder) => {
        const preferredRowIds = FOLDER_SOURCE_ROW_MAP[folder.slug] ?? [];
        const candidatePool = preferredRowIds.flatMap((id) => rowById.get(id) ?? []);
        const chosen =
          pickFrom(candidatePool, true) ??
          pickFrom(allKnownMeta, true) ??
          pickFrom(candidatePool, false) ??
          pickFrom(allKnownMeta, false);

        if (chosen) {
          usedIds.add(chosen.id);
          map[folder.id] = {
            url: chosen.background || chosen.poster || '',
            fallback: chosen.poster,
          };
        }
      });

      return map;
    }, [xperienceFolders, sections, allKnownMeta]);

    const hasXperienceRows = useMemo(
      () => sections.some((s) => s.source === 'xperience' && s.items.length > 0),
      [sections],
    );

    if (!hasHero) {
      return (
        <div className="min-h-screen pt-[calc(5.25rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto">
          {isLoading ? (
            <HomeSkeleton />
          ) : (
            <div className="rounded-3xl bg-[#171717] border border-white/10 p-10 text-center max-w-lg mx-auto mt-16">
              <h2 className="font-display text-[20px] font-bold text-white">
                Não foi possível carregar os catálogos reais
              </h2>
              <p className="text-[13px] text-[#A3A3A8] mt-2">
                {errorMessage || 'Verifique sua conexão e tente atualizar novamente.'}
              </p>
              <button
                type="button"
                onClick={onRetryLoad}
                className="nv-btn-primary mt-5 h-11 px-6 rounded-xl text-[13.5px] font-semibold cursor-pointer"
              >
                Tentar novamente
              </button>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16">
        <HomeHeroCarousel
          heroSlides={effectiveHeroSlides}
          continueWatching={continueWatching}
          isInLibrary={isInLibrary}
          onQuickPlay={onQuickPlay}
          onOpenMeta={onOpenMeta}
          onToggleLibrary={onToggleLibrary}
          revealAnimating={revealAnimating}
          isActiveTab={isActiveTab}
        />

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 mt-0">
          {/* Barra rápida de categorias */}
          <div className="mb-2.5 sm:mb-3">
            <div className="flex items-center gap-2 overflow-x-auto nuvio-scrollbar-hide py-1">
              {HOME_CATEGORY_CHIPS.map((cat) => {
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className="px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap cursor-pointer transition shrink-0"
                    style={
                      active
                        ? { backgroundColor: '#F5F5F7', color: '#090909' }
                        : {
                            backgroundColor: '#171717',
                            color: '#A3A3A8',
                            border: '1px solid rgba(255,255,255,0.08)',
                          }
                    }
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Aviso discreto caso o catálogo principal esteja indisponível mesmo com addons ativos */}
          {errorMessage && !hasXperienceRows && (
            <div className="mb-6 rounded-2xl bg-[#171717] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-white">
                  Catálogo principal indisponível no momento
                </div>
                <div className="text-[11.5px] text-[#A3A3A8] truncate">{errorMessage}</div>
              </div>
              <button
                type="button"
                onClick={onRetryLoad}
                className="h-8 px-3.5 rounded-xl text-[12px] font-semibold text-white cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                Recarregar catálogo
              </button>
            </div>
          )}

          {/* Grade filtrada sem limite quando uma categoria específica é selecionada */}
          {categoryMatches ? (
            <section className="space-y-4 animate-animix-page">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="text-[19px] font-semibold text-white">
                  {activeCategory}{' '}
                  <span className="text-[13px] font-normal text-[#A3A3A8] tabular-nums">
                    ({categoryMatches.length}
                    {remoteCatHasMore ? '+' : ''})
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveCategory('Tudo')}
                  className="text-[12px] text-[#A3A3A8] hover:text-white cursor-pointer px-3 py-1.5 rounded-full bg-white/5 border border-white/10 transition"
                >
                  Limpar filtro
                </button>
              </div>
              {categoryMatches.length === 0 && !remoteCatLoading ? (
                <div className="rounded-2xl bg-[#171717] border border-white/10 p-8 text-center">
                  <p className="text-[14px] text-white font-medium">
                    Nenhum anime nesta categoria no momento
                  </p>
                  <p className="text-[12px] text-[#A3A3A8] mt-1">
                    Tente outro gênero ou volte para Tudo para ver o catálogo completo.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 -mx-0.5 sm:mx-0 sm:gap-2.5">
                    {categoryMatches.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onOpenMeta(item)}
                        className="animix-grid-card w-full min-w-0 flex flex-col items-stretch cursor-pointer group text-left animix-card-press"
                      >
                        <PosterCover
                          item={item}
                          className="nuvio-poster-aspect rounded-xl"
                          imageClassName="md:transition-transform md:duration-300 md:group-hover:scale-[1.03]"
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
                  </div>

                  {/* Sentinela de rolagem infinita + botão manual */}
                  <div ref={categorySentinelRef} className="pt-2 flex flex-col items-center gap-3">
                    {remoteCatLoading && (
                      <div className="py-3 text-[12.5px] text-[#A3A3A8]">
                        Carregando mais títulos de {activeCategory}...
                      </div>
                    )}
                    {remoteCatHasMore && !remoteCatLoading && (
                      <button
                        type="button"
                        onClick={() =>
                          void loadCategoryPage(activeCategory, remoteCatPage, remoteCatKitsuOffset, false)
                        }
                        className="h-10 px-5 rounded-full bg-[#171717] border border-white/12 text-[12.5px] font-semibold text-white hover:bg-[#222226] transition cursor-pointer"
                      >
                        Carregar mais de {activeCategory}
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {visibleSections.map((section, idx) => (
                <HomeSectionRow
                  key={section.id}
                  section={section}
                  isTopPriorityRow={idx < 2}
                  continueWatching={continueWatching}
                  calendar={calendar}
                  xperienceFolders={xperienceFolders}
                  folderCoverMap={folderCoverMap}
                  knownMetaById={knownMetaById}
                  showRatingsOnPosters={showRatingsOnPosters}
                  blurUnwatchedThumbnails={blurUnwatchedThumbnails}
                  onOpenMeta={onOpenMeta}
                  onResumeItem={onResumeItem}
                  onRemoveContinueWatching={onRemoveContinueWatching}
                  onOpenLibrary={onOpenLibrary}
                  onOpenCalendar={onOpenCalendar}
                  onOpenDiscover={onOpenDiscover}
                  onOpenFolder={onOpenFolder}
                  onSelectGenreFilter={setActiveCategory}
                />
              ))}
              {visibleSectionCount < renderableSections.length && (
                <div ref={sectionsSentinelRef} className="h-12 w-full" aria-hidden="true" />
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
);
