import React, { useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  CalendarClock,
  Clock,
  Film,
  Flame,
  History,
  Radio,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import { MetaPreview, XperienceFolder } from '../types/nuvio';
import { fetchXperienceFolderCatalog } from '../services/xperienceAnime';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { AnimixLoader, PosterGridSkeleton } from './AnimixLoader';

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

interface XperienceFolderModalProps {
  folder: XperienceFolder;
  showRatingsOnPosters: boolean;
  onClose: () => void;
  onOpenMeta: (meta: MetaPreview) => void;
}

export const XperienceFolderModal: React.FC<XperienceFolderModalProps> = ({
  folder,
  showRatingsOnPosters,
  onClose,
  onOpenMeta,
}) => {
  const [items, setItems] = useState<MetaPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const Icon = FOLDER_ICON_MAP[folder.slug] || Star;
  const accent = folder.accent || '#E52338';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchXperienceFolderCatalog(folder.slug)
      .then((res) => {
        if (!cancelled) setItems(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar pasta.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [folder.slug]);

  return (
    <div className="fixed inset-0 z-[72] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5">
      <div className="w-full sm:max-w-4xl rounded-t-3xl sm:rounded-3xl bg-[#0F0F11] border border-white/12 overflow-hidden animate-nuvio-sheet max-h-[90vh] flex flex-col">
        {/* Cabeçalho Dark Cinematográfico com arte real do anime */}
        <div
          className="relative px-5 sm:px-7 py-7 sm:py-8 shrink-0 overflow-hidden border-b border-white/10 bg-[#17171B]"
          style={{
            backgroundImage:
              folder.gradient ||
              'linear-gradient(135deg, #24161A 0%, #17171B 60%, #0F0F11 100%)',
          }}
        >
          {(folder.backdropUrl || items[0]?.background || items[0]?.poster) && (
            <MediaImage
              src={folder.backdropUrl || items[0]?.background || items[0]?.poster}
              alt={folder.title}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
              fallbackLabel={folder.title}
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F0F11] via-[#0F0F11]/60 to-black/35" />
          <div
            className="pointer-events-none absolute inset-0 opacity-25 mix-blend-screen"
            style={{
              background: `radial-gradient(circle at top left, ${accent} 0%, transparent 55%)`,
            }}
          />
          <div className="relative z-10 flex items-center gap-4 pr-12">
            <span
              className="w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center border border-white/15 bg-black/50 backdrop-blur-md shadow-lg"
              style={{ color: accent }}
            >
              <Icon className="w-6 h-6" strokeWidth={2.1} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-white leading-tight truncate drop-shadow">
                {folder.title}
              </h2>
              {folder.subtitle && (
                <p className="text-[13px] text-white/75 mt-0.5 truncate drop-shadow-sm">{folder.subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 w-9 h-9 rounded-full bg-black/55 backdrop-blur border border-white/15 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grade real */}
        <div className="p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 overflow-y-auto nuvio-scrollbar-hide flex-1">
          {loading ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <AnimixLoader variant="inline" label={`Carregando ${folder.title}...`} />
              </div>
              <PosterGridSkeleton count={12} />
            </div>
          ) : error ? (
            <div className="py-12 text-center">
              <p className="text-[14px] text-white font-medium">Não foi possível carregar</p>
              <p className="text-[12px] text-[#A3A3A8] mt-1">{error}</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMeta(item);
                  }}
                  className="cursor-pointer group text-left"
                >
                  <div className="relative nuvio-poster-aspect rounded-xl overflow-hidden border border-white/10 animix-shimmer nuvio-grain transition duration-300 group-hover:border-white/30">
                    <MediaImage
                      src={item.poster || item.background}
                      alt={item.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      fallbackLabel={item.name}
                    />
                    <div className="absolute top-1.5 left-1.5">
                      <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
                    </div>
                    {showRatingsOnPosters && item.imdbRating && (
                      <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur text-[10px] font-semibold text-white inline-flex items-center gap-0.5">
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                        {item.imdbRating.toFixed(1)}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                    <div className="absolute bottom-2 left-2 right-2">
                      <div className="text-[11px] font-semibold text-white leading-tight line-clamp-2">
                        {item.name}
                      </div>
                    </div>
                  </div>
                  <div className="text-[10.5px] text-[#A3A3A8] mt-1 truncate">
                    {item.type === 'series' ? 'Anime' : 'Filme'} · {item.year}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
