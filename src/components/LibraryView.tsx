import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  Eye,
  Lock,
  LogIn,
  MoreVertical,
  Play,
  Trash2,
} from 'lucide-react';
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
import { MediaImage } from './MediaImage';
import { PosterCover } from './PosterCover';

interface LibraryViewProps {
  library: LibraryItem[];
  continueWatching: ContinueWatchingItem[];
  initialTab?: LibraryStatus;
  allKnownMeta: MetaPreview[];
  downloads: DownloadItem[];
  activeProfile: NuvioProfile;
  upcomingCount: number;
  showRatingsOnPosters: boolean;
  signedIn: boolean;
  authReady?: boolean;
  cloudSyncing?: boolean;
  onSignInCloud: () => void;
  onOpenMetaById: (type: MediaType, id: string) => void;
  onResumeItem?: (item: ContinueWatchingItem) => void;
  onSetLibraryStatus?: (meta: MetaPreview, status: LibraryStatus) => void;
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
  signedIn,
  authReady = true,
  cloudSyncing = false,
  onSignInCloud,
  onOpenMetaById,
  onResumeItem,
  onSetLibraryStatus,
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
  const [menuItemId, setMenuItemId] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!menuItemId) return;
    const handleOutside = () => setMenuItemId(null);
    window.addEventListener('click', handleOutside);
    return () => window.removeEventListener('click', handleOutside);
  }, [menuItemId]);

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

  const buildMetaFromLibraryItem = (item: LibraryItem): MetaPreview => {
    const existing = metaById.get(item.metaId);
    if (existing) return existing;
    return {
      id: item.metaId,
      type: item.type,
      name: item.name,
      year: item.year,
      poster: item.poster,
      background: item.background,
      description: '',
      imdbRating: item.imdbRating,
      genres: item.genres ?? [],
    };
  };

  if (!signedIn) {
    return (
      <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto animate-animix-page">
        <div className="mb-6">
          <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-white">
            Minha lista
          </h1>
          <p className="text-[13px] text-[#A3A3A8] mt-0.5">
            Exclusiva para contas conectadas
          </p>
        </div>

        <div className="max-w-md mx-auto mt-8 sm:mt-14 rounded-3xl bg-[#171717] border border-white/10 p-6 sm:p-8 text-center shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-[var(--nuvio-accent)]/15 border border-[var(--nuvio-accent)]/35 mx-auto flex items-center justify-center mb-4">
            <Lock className="w-6 h-6 text-[var(--nuvio-accent)]" />
          </div>
          <h2 className="font-display text-[19px] sm:text-[21px] font-bold text-white tracking-tight">
            Faça login para acessar Minha lista
          </h2>
          <p className="text-[13px] text-[#A3A3A8] leading-relaxed mt-2">
            Entre com sua conta Google para salvar animes em Planejo ver, Assistindo ou Assistidos e manter sua lista sincronizada na nuvem.
          </p>
          <button
            type="button"
            disabled={!authReady || cloudSyncing}
            onClick={onSignInCloud}
            className="mt-6 w-full h-11 px-6 rounded-xl text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 active:scale-[0.98] disabled:opacity-50"
            style={{ backgroundColor: 'var(--nuvio-accent)' }}
          >
            <LogIn className="w-4 h-4" />
            <span>{cloudSyncing ? 'Conectando...' : 'Entrar com Google'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto animate-animix-page">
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
            className="h-10 px-3.5 rounded-full bg-[#171717] border border-white/10 text-[12px] font-medium text-white/90 hover:border-white/25 transition inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Downloads ({downloads.length})
          </button>
          <button
            type="button"
            onClick={onOpenCalendar}
            className="h-10 px-3.5 rounded-full bg-[#171717] border border-white/10 text-[12px] font-medium text-white/90 hover:border-white/25 transition inline-flex items-center gap-1.5 cursor-pointer"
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

      {/* Assistindo em cards horizontais; Salvos e Assistidos em cards verticais (2:3) */}
      {items.length === 0 ? (
        <div className="rounded-2xl bg-[#171717] border border-white/10 p-10 text-center">
          <p className="text-[15px] font-medium text-white">Nenhum anime nesta aba ainda</p>
          <p className="text-[12.5px] text-[#A3A3A8] mt-1">
            Toque em &quot;+ Lista&quot; em qualquer anime ou filme para escolher entre Planejo ver, Assistindo ou Assistido.
          </p>
        </div>
      ) : tab === 'watching' ? (
        <div key="watching" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 animix-tab-panel">
          {items.map((item) => {
            const cw = cwByMetaId.get(item.metaId);
            const pct =
              cw && cw.durationSeconds > 0
                ? Math.min(
                    100,
                    Math.max(cw.positionSeconds > 0 ? 3 : 0, Math.round((cw.positionSeconds / cw.durationSeconds) * 100)),
                  )
                : 0;
            const cwEnds = cw ? calcEndsAt(cw.positionSeconds, cw.durationSeconds, 1) : null;
            const epText =
              cw?.seasonNumber && cw?.episodeNumber
                ? cw.absoluteEpisodeNumber && cw.absoluteEpisodeNumber !== cw.episodeNumber
                  ? `Ep. ${cw.absoluteEpisodeNumber} (T${cw.seasonNumber} E${cw.episodeNumber})`
                  : `T${cw.seasonNumber} E${cw.episodeNumber}`
                : null;
            const posterMeta = buildMetaFromLibraryItem(item);
            const menuOpen = menuItemId === item.metaId;
            const backdropSrc = cw?.background || item.background || posterMeta.background || item.poster;

            return (
              <div key={item.metaId} className="relative group min-w-0 animix-grid-card">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => (cw && onResumeItem ? onResumeItem(cw) : onOpenMetaById(item.type, item.metaId))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (cw && onResumeItem) {
                        onResumeItem(cw);
                      } else {
                        onOpenMetaById(item.type, item.metaId);
                      }
                    }
                  }}
                  className="nv-card relative rounded-2xl overflow-hidden cursor-pointer animix-card-press"
                >
                  <div className="relative h-[173px] sm:h-[169px] nuvio-grain overflow-hidden">
                    <MediaImage
                      src={backdropSrc}
                      fallbackSrc={item.poster}
                      alt={item.name}
                      aspect="wide"
                      fallbackLabel={item.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/30 to-transparent" />

                    {/* Ações no topo direito: menu de status + retomar reprodução */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuItemId((prev) => (prev === item.metaId ? null : item.metaId));
                      }}
                      className="absolute top-2.5 right-12 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur border border-white/15 text-white flex items-center justify-center hover:bg-black/85 transition cursor-pointer"
                      aria-label={`Opções de ${item.name}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (cw && onResumeItem) {
                          onResumeItem(cw);
                        } else {
                          onOpenMetaById(item.type, item.metaId);
                        }
                      }}
                      className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur border border-white/15 text-white flex items-center justify-center hover:bg-[var(--nuvio-accent)] hover:border-transparent active:scale-95 transition cursor-pointer"
                      aria-label={cw ? `Continuar ${item.name}` : `Abrir ${item.name}`}
                      title={cw ? 'Continuar assistindo' : 'Abrir detalhes'}
                    >
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </button>

                    {/* Título e progresso na base do card horizontal */}
                    <div className="absolute left-3.5 right-3.5 bottom-3">
                      <div className="text-[15px] font-semibold text-white leading-tight truncate">
                        {item.name}
                      </div>
                      <div className="text-[12px] text-white/75 mt-0.5 flex items-center gap-2 truncate tabular-nums">
                        <span className="truncate">
                          {cw
                            ? `${epText ? `${epText} · ` : ''}${pct > 0 ? `${pct}%` : 'Retomar'}${cwEnds ? ` · ${cwEnds.remainingMin} min` : ''}`
                            : item.year || (item.type === 'series' ? 'Anime' : 'Filme')}
                        </span>
                        {showRatingsOnPosters && item.imdbRating && (
                          <span className="text-white/90 font-medium shrink-0">
                            ★ {item.imdbRating.toFixed(1)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Barra de progresso na base do card horizontal */}
                  <div className="h-[3.5px] w-full bg-white/10">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--nuvio-accent)' }}
                    />
                  </div>
                </div>

                {/* Popover compacto de mudança de status */}
                {menuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-12 right-2 z-30 w-44 rounded-2xl bg-[#1A1A1E] border border-white/15 shadow-2xl p-1.5 space-y-0.5 animate-nuvio-fade"
                  >
                    {onSetLibraryStatus &&
                      (
                        [
                          { id: 'plan_to_watch' as LibraryStatus, label: 'Planejo ver', icon: Bookmark },
                          { id: 'watching' as LibraryStatus, label: 'Assistindo', icon: Eye },
                          { id: 'completed' as LibraryStatus, label: 'Assistido', icon: CheckCircle2 },
                        ]
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = item.status === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onSetLibraryStatus(posterMeta, opt.id);
                              setMenuItemId(null);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl text-[12px] flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                              active ? 'bg-white/12 text-white font-semibold' : 'text-[#D1D1D6] hover:bg-white/8 hover:text-white'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 truncate">
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{opt.label}</span>
                            </span>
                            {active && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nuvio-accent)' }} />}
                          </button>
                        );
                      })}
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMetaById(item.type, item.metaId);
                        setMenuItemId(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-[12px] text-[#D1D1D6] hover:bg-white/8 hover:text-white flex items-center gap-2 text-left transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 shrink-0" />
                      <span>Ver detalhes</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveFromLibrary(item.metaId);
                        setMenuItemId(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-[12px] text-[#ff6b76] hover:bg-red-500/12 flex items-center gap-2 text-left transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Remover da lista</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div key={tab} className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 -mx-0.5 sm:mx-0 sm:gap-3 animix-tab-panel">
          {items.map((item, idx) => {
            const posterMeta = buildMetaFromLibraryItem(item);
            const menuOpen = menuItemId === item.metaId;
            const isLeftColumn = idx % 3 === 0;

            return (
              <div key={item.metaId} className="relative group min-w-0 flex flex-col animix-grid-card">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenMetaById(item.type, item.metaId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenMetaById(item.type, item.metaId);
                    }
                  }}
                  className="relative cursor-pointer animix-card-press"
                >
                  <PosterCover
                    item={posterMeta}
                    className="nuvio-poster-aspect rounded-xl"
                    imageClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  />

                  {/* Botão de menu rápido (mover status / remover) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuItemId((prev) => (prev === item.metaId ? null : item.metaId));
                    }}
                    className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-full bg-black/70 border border-white/20 text-white flex items-center justify-center hover:bg-black/90 transition cursor-pointer"
                    aria-label={`Opções de ${item.name}`}
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Título e metadados abaixo do pôster vertical */}
                <button
                  type="button"
                  onClick={() => onOpenMetaById(item.type, item.metaId)}
                  className="mt-1.5 px-0.5 text-left cursor-pointer"
                >
                  <div className="text-[12px] font-semibold text-white leading-tight line-clamp-2">
                    {item.name}
                  </div>
                  <div className="text-[10.5px] text-[#A3A3A8] mt-0.5 truncate tabular-nums flex items-center justify-between gap-1">
                    <span className="truncate">
                      {item.year || (item.type === 'series' ? 'Anime' : 'Filme')}
                    </span>
                    {showRatingsOnPosters && item.imdbRating && (
                      <span className="text-white/85 font-medium shrink-0">
                        ★ {item.imdbRating.toFixed(1)}
                      </span>
                    )}
                  </div>
                </button>

                {/* Popover compacto de mudança de status */}
                {menuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-10 z-30 w-42 sm:w-44 rounded-2xl bg-[#1A1A1E] border border-white/15 shadow-2xl p-1.5 space-y-0.5 animate-nuvio-fade ${
                      isLeftColumn ? 'left-1 origin-top-left' : 'right-1 origin-top-right'
                    }`}
                  >
                    {onSetLibraryStatus &&
                      (
                        [
                          { id: 'plan_to_watch' as LibraryStatus, label: 'Planejo ver', icon: Bookmark },
                          { id: 'watching' as LibraryStatus, label: 'Assistindo', icon: Eye },
                          { id: 'completed' as LibraryStatus, label: 'Assistido', icon: CheckCircle2 },
                        ]
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = item.status === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onSetLibraryStatus(posterMeta, opt.id);
                              setMenuItemId(null);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl text-[12px] flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                              active ? 'bg-white/12 text-white font-semibold' : 'text-[#D1D1D6] hover:bg-white/8 hover:text-white'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 truncate">
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{opt.label}</span>
                            </span>
                            {active && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nuvio-accent)' }} />}
                          </button>
                        );
                      })}
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveFromLibrary(item.metaId);
                        setMenuItemId(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-[12px] text-[#ff6b76] hover:bg-red-500/12 flex items-center gap-2 text-left transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Remover da lista</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
