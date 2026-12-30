import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Download, Play, Trash2 } from 'lucide-react';
import {
  ContinueWatchingItem,
  DownloadItem,
  LibraryItem,
  LibraryStatus,
  MediaType,
  MetaPreview,
  NuvioProfile,
} from '../types/nuvio';
import { calcEndsAt } from '../utils/endsAt';
import { classifyAnimeAgeRating, resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';

interface LibraryViewProps {
  library: LibraryItem[];
  continueWatching: ContinueWatchingItem[];
  initialTab?: LibraryStatus;
  allKnownMeta: MetaPreview[];
  downloads: DownloadItem[];
  activeProfile: NuvioProfile;
  upcomingCount: number;
  showRatingsOnPosters: boolean;
  onOpenMetaById: (type: MediaType, id: string) => void;
  onResumeItem?: (item: ContinueWatchingItem) => void;
  onRemoveFromLibrary: (metaId: string) => void;
  onOpenCalendar: () => void;
  onOpenDownloads: () => void;
}

type SortMode = 'recent' | 'rating' | 'title';

export const LibraryView: React.FC<LibraryViewProps> = React.memo(({
  library,
  continueWatching,
  initialTab = 'plan_to_watch',
  allKnownMeta,
  downloads,
  activeProfile,
  upcomingCount,
  showRatingsOnPosters,
  onOpenMetaById,
  onResumeItem,
  onRemoveFromLibrary,
  onOpenCalendar,
  onOpenDownloads,
}) => {
  const metaById = useMemo(
    () => new Map(allKnownMeta.map((m) => [m.id, m])),
    [allKnownMeta],
  );
  const cwByMetaId = useMemo(
    () => new Map(continueWatching.map((c) => [c.metaId, c])),
    [continueWatching],
  );
  const [tab, setTab] = useState<LibraryStatus>(initialTab);
  const [sortMode, setSortMode] = useState<SortMode>('recent');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const counts = useMemo(
    () => ({
      plan_to_watch: library.filter((i) => i.status === 'plan_to_watch').length,
      watching: library.filter((i) => i.status === 'watching').length,
      completed: library.filter((i) => i.status === 'completed').length,
    }),
    [library],
  );

  const items = useMemo(() => {
    const filtered = library.filter((i) => i.status === tab);
    return [...filtered].sort((a, b) => {
      if (sortMode === 'rating') return (b.imdbRating ?? 0) - (a.imdbRating ?? 0);
      if (sortMode === 'title') return a.name.localeCompare(b.name, 'pt-BR');
      return b.addedAt - a.addedAt;
    });
  }, [library, tab, sortMode]);

  return (
    <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-white">
            Minha lista
          </h1>
          <p className="text-[13px] text-[#A3A3A8] mt-0.5">
            Perfil: <span className="text-white font-medium">{activeProfile.name}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenDownloads}
            className="h-9 px-3.5 rounded-full bg-[#171717] border border-white/10 text-[12px] font-medium text-white/90 hover:border-white/25 transition inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Downloads ({downloads.length})
          </button>
          <button
            type="button"
            onClick={onOpenCalendar}
            className="h-9 px-3.5 rounded-full bg-[#171717] border border-white/10 text-[12px] font-medium text-white/90 hover:border-white/25 transition inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            Calendário{upcomingCount > 0 ? ` (${upcomingCount})` : ''}
          </button>
        </div>
      </div>

      {/* Abas segmentadas + ordenação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex p-1 rounded-2xl bg-[#171717] border border-white/10 w-full sm:w-auto sm:min-w-[360px]">
          {(
            [
              { id: 'plan_to_watch', label: `Salvos (${counts.plan_to_watch})` },
              { id: 'watching', label: `Assistindo (${counts.watching})` },
              { id: 'completed', label: `Assistidos (${counts.completed})` },
            ] as Array<{ id: LibraryStatus; label: string }>
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="flex-1 py-2 px-3 rounded-xl text-[12px] font-medium cursor-pointer transition whitespace-nowrap"
                style={
                  active
                    ? { backgroundColor: '#28282B', color: '#FFFFFF' }
                    : { color: '#A3A3A8' }
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className="h-10 px-3.5 rounded-xl bg-[#171717] border border-white/10 text-[12.5px] text-white outline-none cursor-pointer sm:w-48"
        >
          <option value="recent">Mais recentes</option>
          <option value="rating">Maior nota</option>
          <option value="title">Ordem alfabética</option>
        </select>
      </div>

      {/* Grade de cartões largos */}
      {items.length === 0 ? (
        <div className="rounded-2xl bg-[#171717] border border-white/10 p-10 text-center">
          <p className="text-[15px] font-medium text-white">Nenhum anime nesta aba ainda</p>
          <p className="text-[12.5px] text-[#A3A3A8] mt-1">
            Toque em &quot;+ Lista&quot; em qualquer anime ou filme para organizar aqui.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {items.map((item) => {
            const cw = cwByMetaId.get(item.metaId);
            const pct = cw && cw.durationSeconds > 0
              ? Math.min(100, Math.max(cw.positionSeconds > 0 ? 3 : 0, Math.round((cw.positionSeconds / cw.durationSeconds) * 100)))
              : 0;
            const cwEnds = cw ? calcEndsAt(cw.positionSeconds, cw.durationSeconds, 1) : null;
            const epText = cw?.seasonNumber && cw?.episodeNumber
              ? cw.absoluteEpisodeNumber && cw.absoluteEpisodeNumber !== cw.episodeNumber
                ? `Ep. ${cw.absoluteEpisodeNumber} (T${cw.seasonNumber} E${cw.episodeNumber})`
                : `T${cw.seasonNumber} E${cw.episodeNumber}`
              : null;
            return (
              <div
                key={item.metaId}
                onClick={() => onOpenMetaById(item.type, item.metaId)}
                className="nv-card group rounded-2xl overflow-hidden cursor-pointer"
              >
                <div className="relative h-[126px] sm:h-[144px] bg-[#161619] nuvio-grain overflow-hidden">
                  <MediaImage
                    src={item.background || item.poster}
                    alt={item.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    fallbackLabel={item.name}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/15 to-transparent" />
                  <div className="absolute top-2.5 left-2.5">
                    <AgeRatingBadge
                      rating={
                        metaById.has(item.metaId)
                          ? resolveAnimeAgeRating(metaById.get(item.metaId))
                          : classifyAnimeAgeRating({ genres: item.genres })
                      }
                      size="xs"
                    />
                  </div>
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {cw && onResumeItem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onResumeItem(cw);
                        }}
                        className="w-7 h-7 rounded-full bg-black/65 backdrop-blur border border-white/20 flex items-center justify-center text-white hover:bg-[var(--nuvio-accent)] transition cursor-pointer"
                        title="Continuar assistindo"
                      >
                        <Play className="w-3 h-3 fill-white ml-0.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFromLibrary(item.metaId);
                      }}
                      className="w-7 h-7 rounded-full bg-black/60 backdrop-blur border border-white/15 flex items-center justify-center text-white/80 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition hover:text-[#FF4D5A] cursor-pointer"
                      title="Remover de Minha lista"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="absolute bottom-2.5 left-3 right-3 text-[13.5px] font-semibold text-white truncate">
                    {item.name}
                  </div>
                </div>
                {item.status === 'watching' && (
                  <div className="h-[3px] w-full bg-white/10">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--nuvio-accent)' }}
                    />
                  </div>
                )}
                <div className="px-3 py-2.5 flex items-center justify-between text-[11.5px] text-[#A3A3A8] gap-2">
                  <span className="truncate">
                    {item.status === 'watching' && cw
                      ? `${epText ? `${epText} · ` : ''}${pct > 0 ? `${pct}%` : 'Retomar'}${cwEnds ? ` · ${cwEnds.remainingMin}m` : ''}`
                      : `${item.type === 'series' ? 'Anime' : 'Filme'}${item.year ? ` · ${item.year}` : ''}`}
                  </span>
                  {showRatingsOnPosters && item.imdbRating && (
                    <span className="text-white/90 font-medium shrink-0">★ {item.imdbRating.toFixed(1)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
