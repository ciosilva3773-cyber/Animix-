import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  Calendar,
  CalendarClock,
  Check,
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
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { HomeSkeleton } from './AnimixLoader';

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
}

const FOLDER_ICON_MAP: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties; strokeWidth?: number }>> = {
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
  'Slice of Life',
  'Esportes',
  'Sobrenatural',
  'Terror',
  'Clássicos',
];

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

function formatAirDateLabel(isoDate: string): string {
  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const tomorrow = new Date(today.getTime() + 86_400_000).toISOString().slice(0, 10);
  if (isoDate === todayIso) return 'Hoje';
  if (isoDate === tomorrow) return 'Amanhã';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
}

const ScrollableRow: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className = '', children }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 8);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    syncScrollState();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener('scroll', syncScrollState, { passive: true });
    window.addEventListener('resize', syncScrollState);
    return () => {
      el.removeEventListener('scroll', syncScrollState);
      window.removeEventListener('resize', syncScrollState);
    };
  }, [syncScrollState, children]);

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
        className={`flex overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 pb-1 ${className}`}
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
};

export const HomeView: React.FC<HomeViewProps> = ({
  heroItems,
  continueWatching,
  calendar = [],
  sections,
  xperienceFolders,
  allKnownMeta,
  posterCardStyle,
  showRatingsOnPosters,
  showLibraryBadge,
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
  onSearchGenre,
}) => {
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPausedByUser, setHeroPausedByUser] = useState(false);
  const [activeCategory, setActiveCategory] = useState('Tudo');
  const touchStartXRef = useRef<number | null>(null);

  const heroSlides = useMemo(() => heroItems.slice(0, 6), [heroItems]);
  const slideCount = heroSlides.length;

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

  // Rolagem automática (reinicia a contagem após qualquer troca manual e pausa durante hover/toque)
  useEffect(() => {
    if (heroPausedByUser || slideCount <= 1) return;
    const timer = window.setTimeout(() => {
      setHeroIndex((prev) => (prev + 1) % slideCount);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [heroIndex, heroPausedByUser, slideCount]);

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

  const hero = heroSlides[heroIndex] ?? heroSlides[0] ?? allKnownMeta[0];
  const [heroTranslatedDescs, setHeroTranslatedDescs] = useState<Record<string, string>>({});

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

  const categoryMatches = useMemo(() => {
    if (activeCategory === 'Tudo') return null;
    const target = activeCategory.toLowerCase();
    return allKnownMeta.filter((item) => {
      if (activeCategory === 'Filmes') return item.type === 'movie';
      if (activeCategory === 'Em exibição') {
        return item.status === 'Simulcast' || Boolean(item.nextAiringAt);
      }
      if (activeCategory === 'Em breve') {
        return item.status === 'Em breve';
      }
      if (activeCategory === 'Clássicos') {
        const yr = Number(item.year);
        return Number.isFinite(yr) && yr > 1960 && yr < 2015;
      }
      return item.genres.some((g) => g.toLowerCase() === target);
    });
  }, [activeCategory, allKnownMeta]);

  const enabledSections = useMemo(
    () => sections.filter((s) => s.enabled),
    [sections],
  );

  // Seleciona uma capa real única (banner de anime do AniList) para cada categoria
  const folderCoverMap = useMemo(() => {
    const rowById = new Map<string, MetaPreview[]>();
    sections.forEach((sec) => {
      if (sec.items.length > 0) rowById.set(sec.id, sec.items);
    });
    const usedIds = new Set<string>();
    const map: Record<string, string> = {};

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
        map[folder.id] = chosen.background || chosen.poster || '';
      }
    });

    return map;
  }, [xperienceFolders, sections, allKnownMeta]);

  if (!hero) {
    return (
      <div className="min-h-screen pt-[calc(5.25rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto animate-nuvio-fade">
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

  const heroInLibrary = isInLibrary(hero.id);
  const heroCw = continueWatching.find((c) => c.metaId === hero.id) ?? null;

  const renderPosterCard = (item: MetaPreview) => {
    const saved = isInLibrary(item.id);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onOpenMeta(item)}
        className="shrink-0 w-[132px] sm:w-[152px] cursor-pointer group text-left"
      >
        <div className="relative nuvio-poster-aspect rounded-xl overflow-hidden border border-white/10 animix-shimmer nuvio-grain transition duration-300 group-hover:border-white/25">
          <MediaImage
            src={item.poster || item.background}
            alt={item.name}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            fallbackLabel={item.name}
          />
          {showRatingsOnPosters && item.imdbRating && (
            <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur text-[10px] font-semibold text-white">
              ★ {item.imdbRating.toFixed(1)}
            </div>
          )}
          <div className="absolute top-2 left-2 flex items-center gap-1">
            <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
            {showLibraryBadge && saved && (
              <div
                className="w-5 h-5 rounded-full flex items-center justify-center text-white shadow"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </div>
            )}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
          {posterCardStyle !== 'clean' && (
            <div className="absolute bottom-2.5 left-2.5 right-2.5">
              <div className="text-[12px] font-semibold text-white leading-tight line-clamp-2">
                {item.name}
              </div>
            </div>
          )}
        </div>
        {posterCardStyle === 'titled' && (
          <div className="text-[11px] text-[#A3A3A8] mt-1.5 truncate">
            {item.type === 'series' ? 'Anime' : 'Filme'} · {item.year}
            {item.audioTags?.[0] ? ` · ${item.audioTags.join('/')}` : ''}
          </div>
        )}
      </button>
    );
  };

  const renderWideCard = (item: MetaPreview) => (
    <button
      key={item.id}
      type="button"
      onClick={() => onOpenMeta(item)}
      className="nv-card group relative shrink-0 w-[256px] sm:w-[288px] rounded-2xl overflow-hidden cursor-pointer text-left"
    >
      <div className="relative h-[142px] sm:h-[158px] nuvio-grain overflow-hidden">
        <MediaImage
          src={item.background || item.poster}
          alt={item.name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          fallbackLabel={item.name}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
        <div className="absolute top-2.5 left-2.5">
          <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
        </div>
        {showRatingsOnPosters && item.imdbRating && (
          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur border border-white/10 text-[10.5px] font-semibold text-white">
            ★ {item.imdbRating.toFixed(1)}
          </div>
        )}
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
  );

  const renderRankedCard = (item: MetaPreview, idx: number) => (
    <button
      key={item.id}
      type="button"
      onClick={() => onOpenMeta(item)}
      className="relative shrink-0 flex items-end cursor-pointer group text-left"
    >
      <span className="rank-num -mr-4 pb-1 z-0">{idx + 1}</span>
      <div className="relative z-10 w-[124px] sm:w-[138px] h-[184px] sm:h-[204px] rounded-xl overflow-hidden border border-white/10 nuvio-grain transition duration-300 group-hover:scale-[1.03] group-hover:border-white/25">
        <MediaImage
          src={item.poster || item.background}
          alt={item.name}
          className="w-full h-full object-cover"
          fallbackLabel={item.name}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
        <div className="absolute top-2 left-2">
          <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
        </div>
        <div className="absolute bottom-2.5 left-2.5 right-2.5">
          <div className="text-[12.5px] font-semibold text-white leading-tight line-clamp-2">
            {item.name}
          </div>
        </div>
      </div>
    </button>
  );

  const renderSection = (section: HomeCatalogSection) => {
    if (section.kind === 'continue_watching') {
      if (continueWatching.length === 0) return null;
      return (
        <section key={section.id} className="animix-section-row">
          <div className="flex items-center justify-between gap-3 mb-3.5">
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
          <ScrollableRow className="gap-3.5">
            {continueWatching.map((item) => {
              const pct = item.durationSeconds > 0
                ? Math.min(
                    100,
                    Math.max(item.positionSeconds > 0 ? 3 : 0, Math.round((item.positionSeconds / item.durationSeconds) * 100)),
                  )
                : 0;
              const remainingMin = Math.max(
                1,
                Math.round(Math.max(0, item.durationSeconds - item.positionSeconds) / 60),
              );
              const subLabel =
                item.seasonNumber && item.episodeNumber
                  ? `T${item.seasonNumber} E${item.episodeNumber}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                  : 'Filme';
              return (
                <div
                  key={item.id}
                  onClick={() => onResumeItem(item)}
                  className="nv-card group relative shrink-0 w-[264px] sm:w-[292px] rounded-2xl overflow-hidden cursor-pointer"
                >
                  <div className="relative h-[146px] sm:h-[160px] nuvio-grain overflow-hidden">
                    <MediaImage
                      src={item.background || item.poster}
                      alt={item.name}
                      className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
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
                      className="absolute top-2.5 right-11 w-7 h-7 rounded-full bg-black/60 backdrop-blur border border-white/15 flex items-center justify-center text-white/80 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition hover:text-white cursor-pointer"
                      title="Remover"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>

                    <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/60 backdrop-blur flex items-center justify-center border border-white/15">
                      <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                    </div>

                    <div className="absolute left-3.5 right-3.5 bottom-3">
                      <div className="text-[14px] font-semibold text-white leading-tight truncate">
                        {item.name}
                      </div>
                      <div className="text-[11.5px] text-white/75 mt-0.5 truncate">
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
        <section key={section.id} className="animix-section-row">
          <div className="flex items-center justify-between gap-3 mb-3.5">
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
          <ScrollableRow className="gap-3.5">
            {upcomingEntries.map((entry) => {
              const targetMeta = allKnownMeta.find((m) => m.id === entry.metaId);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    if (targetMeta) onOpenMeta(targetMeta);
                    else if (onOpenCalendar) onOpenCalendar();
                  }}
                  className="nv-card group shrink-0 w-[236px] sm:w-[264px] rounded-2xl overflow-hidden text-left cursor-pointer"
                >
                  <div className="relative h-[126px] sm:h-[138px] overflow-hidden nuvio-grain">
                    <MediaImage
                      src={entry.background || entry.poster}
                      alt={entry.seriesName}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      fallbackLabel={entry.seriesName}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/30 to-black/15" />
                    <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur border border-white/15 text-[10.5px] font-semibold text-white">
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
                        {entry.episodeTitle}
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
        <section key={section.id} className="animix-section-row">
          <div className="flex items-center justify-between gap-3 mb-3.5">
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
          <ScrollableRow className="gap-3.5">
            {xperienceFolders.map((folder) => {
              const Icon = getFolderIcon(folder.slug);
              const accent = folder.accent || '#E52338';
              const coverUrl = folderCoverMap[folder.id];
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => onOpenFolder({ ...folder, backdropUrl: coverUrl })}
                  className="group relative shrink-0 w-[224px] sm:w-[252px] h-[126px] sm:h-[140px] rounded-2xl overflow-hidden border border-white/15 hover:border-white/35 transition-all duration-300 cursor-pointer text-left p-4 flex flex-col justify-between bg-[#1D1D22] nuvio-grain"
                  style={{
                    backgroundImage:
                      folder.gradient ||
                      'linear-gradient(135deg, #24161A 0%, #17171B 60%, #111114 100%)',
                  }}
                >
                  {coverUrl && (
                    <MediaImage
                      src={coverUrl}
                      alt={folder.title}
                      className="absolute inset-0 w-full h-full object-cover object-center opacity-70 transition-transform duration-500 group-hover:scale-105 group-hover:opacity-85"
                      fallbackLabel={folder.title}
                    />
                  )}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(180deg, rgba(9,9,11,0.28) 0%, rgba(9,9,11,0.52) 48%, rgba(9,9,11,0.92) 100%)`,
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
                      className="w-8 h-8 rounded-xl flex items-center justify-center border border-white/15 bg-black/50 backdrop-blur-md shadow-lg transition-transform duration-300 group-hover:scale-105"
                      style={{ color: accent }}
                    >
                      <Icon className="w-4 h-4" strokeWidth={2.2} />
                    </span>
                    <span className="w-7 h-7 rounded-full flex items-center justify-center bg-black/40 backdrop-blur-sm border border-white/10 text-white/70 transition-all duration-300 group-hover:text-white group-hover:bg-black/60 group-hover:translate-x-0.5">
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
      <section key={section.id} className="animix-section-row">
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <h2 className="text-[17px] sm:text-[19px] font-semibold tracking-tight text-white truncate">
            {section.title}
          </h2>
          {genreAction ? (
            <button
              type="button"
              onClick={() => setActiveCategory(genreAction)}
              className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-0.5"
            >
              <span>Ver tudo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : linkedFolder ? (
            <button
              type="button"
              onClick={() =>
                onOpenFolder({ ...linkedFolder, backdropUrl: folderCoverMap[linkedFolder.id] })
              }
              className="text-[12.5px] text-[#A3A3A8] hover:text-white transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-0.5"
            >
              <span>Ver tudo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
        <ScrollableRow className={section.tileShape === 'ranked' ? 'gap-5 pt-2' : 'gap-3.5'}>
          {section.items.map((item, idx) =>
            section.tileShape === 'ranked'
              ? renderRankedCard(item, idx)
              : section.tileShape === 'wide'
                ? renderWideCard(item)
                : renderPosterCard(item),
          )}
        </ScrollableRow>
      </section>
    );
  };

  return (
    <div className="min-h-screen pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 animate-nuvio-fade">
      {/* Hero Carrossel (Rolagem Manual e Automática) */}
      <section
        className="relative overflow-hidden min-h-[470px] sm:min-h-[560px] lg:min-h-[620px] flex flex-col justify-end select-none"
        onMouseEnter={() => setHeroPausedByUser(true)}
        onMouseLeave={() => setHeroPausedByUser(false)}
        onTouchStart={handleHeroTouchStart}
        onTouchEnd={handleHeroTouchEnd}
      >
        {/* Slides de fundo com transição suave */}
        {heroSlides.map((slide, idx) => {
          const active = idx === heroIndex;
          return (
            <div
              key={slide.id}
              aria-hidden={!active}
              className={`absolute inset-0 nuvio-grain transition-opacity duration-700 ease-out ${
                active ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <MediaImage
                src={slide.background || slide.poster}
                alt={slide.name}
                className="w-full h-full object-cover object-center"
                fallbackLabel={slide.name}
              />
            </div>
          );
        })}

        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,9,0.58) 0%, rgba(9,9,9,0.12) 36%, rgba(9,9,9,0.82) 76%, #090909 100%)',
          }}
        />
        <div
          className="hidden sm:block absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(9,9,9,0.88) 0%, rgba(9,9,9,0.45) 45%, rgba(9,9,9,0.12) 100%)',
          }}
        />

        {/* Setas laterais de navegação manual (desktop/tablet) */}
        {slideCount > 1 && (
          <>
            <button
              type="button"
              onClick={goToPrevHero}
              className="hidden sm:flex absolute left-4 lg:left-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full glass-chip text-white items-center justify-center hover:bg-white/20 transition cursor-pointer"
              aria-label="Destaque anterior"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goToNextHero}
              className="hidden sm:flex absolute right-4 lg:right-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full glass-chip text-white items-center justify-center hover:bg-white/20 transition cursor-pointer"
              aria-label="Próximo destaque"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Conteúdo principal do Hero */}
        <div className="relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-14 lg:px-20 pb-6 pt-[calc(5.25rem+var(--safe-top))] sm:pt-[calc(8.5rem+var(--safe-top))]">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <span
                className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold tracking-wide uppercase text-white"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                Em Destaque
              </span>
              <span className="text-[12px] text-white/85 font-medium">
                {hero.type === 'series' ? 'Anime' : 'Filme'} · {hero.genres.slice(0, 2).join(' · ')}
                {hero.seasonLabel ? ` · ${hero.seasonLabel}` : ''}
              </span>
            </div>

            <h1 className="font-display text-[28px] sm:text-[46px] lg:text-[56px] leading-[1.04] font-bold tracking-tight text-white">
              {hero.name}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-[12px] sm:text-[13px] text-white/80 mt-3 font-medium">
              <AgeRatingBadge rating={resolveAnimeAgeRating(hero)} size="sm" />
              {(hero.ratings?.mal || hero.imdbRating) && (
                <span className="text-white font-semibold inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  {(hero.ratings?.mal ?? hero.imdbRating)?.toFixed(1)}
                  {hero.ratings?.mal && <span className="text-[10.5px] text-white/60 font-normal">MAL</span>}
                </span>
              )}
              <span className="text-white/40">·</span>
              <span>{hero.year}</span>
              {hero.runtime && (
                <>
                  <span className="text-white/40">·</span>
                  <span>{hero.runtime}</span>
                </>
              )}
              {hero.audioTags && hero.audioTags.length > 0 && (
                <span className="px-2 py-0.5 rounded border border-white/25 text-[10.5px] text-white/90">
                  {hero.audioTags.join(' · ')}
                </span>
              )}
              {hero.badges?.[0] && (
                <span className="px-2 py-0.5 rounded border border-white/25 text-[10.5px] text-white/90">
                  {hero.badges[0]}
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
              >
                {heroInLibrary ? (
                  <Bookmark className="w-4.5 h-4.5" style={{ color: 'var(--nuvio-accent)', fill: 'var(--nuvio-accent)' }} />
                ) : (
                  <Plus className="w-5 h-5" />
                )}
              </button>
            </div>

            {slideCount > 1 && (
              <div className="flex items-center gap-3 mt-6">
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

                {/* Controles compactos para mobile */}
                <div className="flex sm:hidden items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    onClick={goToPrevHero}
                    className="w-8 h-8 rounded-full glass-chip text-white flex items-center justify-center active:scale-95 transition cursor-pointer"
                    aria-label="Destaque anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={goToNextHero}
                    className="w-8 h-8 rounded-full glass-chip text-white flex items-center justify-center active:scale-95 transition cursor-pointer"
                    aria-label="Próximo destaque"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <span className="hidden sm:inline text-[11px] font-medium text-white/55 tabular-nums ml-1">
                  {heroIndex + 1} / {slideCount}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 mt-2">
        {/* Barra rápida de categorias */}
        <div className="mb-7">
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

        {/* Grade filtrada quando uma categoria específica é selecionada */}
        {categoryMatches ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-[19px] font-semibold text-white">
                {activeCategory}{' '}
                <span className="text-[13px] font-normal text-[#A3A3A8]">
                  ({categoryMatches.length})
                </span>
              </h2>
              <div className="flex items-center gap-3">
                {!['Filmes', 'Em exibição', 'Em breve', 'Clássicos'].includes(activeCategory) && (
                  <button
                    type="button"
                    onClick={() => onSearchGenre(activeCategory)}
                    className="text-[12px] font-medium hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--nuvio-accent)' }}
                  >
                    Ver mais na busca
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveCategory('Tudo')}
                  className="text-[12px] text-[#A3A3A8] hover:text-white cursor-pointer"
                >
                  Limpar filtro
                </button>
              </div>
            </div>
            {categoryMatches.length === 0 ? (
              <div className="rounded-2xl bg-[#171717] border border-white/10 p-8 text-center">
                <p className="text-[14px] text-white font-medium">
                  Nenhum anime nesta categoria no momento
                </p>
                <p className="text-[12px] text-[#A3A3A8] mt-1">
                  Tente outro gênero ou volte para Tudo para ver o catálogo completo.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
                {categoryMatches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenMeta(item)}
                    className="cursor-pointer group text-left"
                  >
                    <div className="relative nuvio-poster-aspect rounded-xl overflow-hidden border border-white/10 nuvio-grain transition duration-300 group-hover:border-white/25">
                      <MediaImage
                        src={item.poster || item.background}
                        alt={item.name}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        fallbackLabel={item.name}
                      />
                      <div className="absolute top-2 left-2 flex items-center gap-1">
                        <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
                        {showLibraryBadge && isInLibrary(item.id) && (
                          <div
                            className="w-5 h-5 rounded-full flex items-center justify-center text-white shadow"
                            style={{ backgroundColor: 'var(--nuvio-accent)' }}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                      {showRatingsOnPosters && item.imdbRating && (
                        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur text-[10px] font-semibold text-white">
                          ★ {item.imdbRating.toFixed(1)}
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                      <div className="absolute bottom-2 left-2.5 right-2.5">
                        <div className="text-[11.5px] font-semibold text-white leading-tight line-clamp-2">
                          {item.name}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="space-y-10">
            {enabledSections.map((section) => renderSection(section))}
          </div>
        )}
      </div>
    </div>
  );
};
