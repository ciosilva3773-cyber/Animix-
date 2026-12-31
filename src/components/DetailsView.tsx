import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Download,
  Eye,
  Layers,
  Play,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  ContinueWatchingItem,
  EpisodeVideo,
  LibraryStatus,
  MetaPreview,
  PersonProfile,
} from '../types/nuvio';
import {
  getCachedPt,
  isLikelyPortuguese,
  translateBatchToPtBr,
  translateToPtBr,
} from '../services/translatePt';
import { peekCachedArtwork } from '../services/artworkEnrichment';
import {
  FORMAT_PT_MAP,
  GENRE_PT_MAP,
  resolveHighResCoverUrl,
} from '../services/xperienceAnime';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { PosterCover } from './PosterCover';
import { AnimixLoader, EpisodesSkeleton } from './AnimixLoader';

interface DetailsViewProps {
  meta: MetaPreview;
  relatedItems: MetaPreview[];
  people: Record<string, PersonProfile>;
  libraryStatus: LibraryStatus | null;
  continueWatchingItem?: ContinueWatchingItem | null;
  isWatched: (id: string) => boolean;
  onBack: () => void;
  onPlay: (meta: MetaPreview, episode?: EpisodeVideo) => void;
  onSelectSource: (meta: MetaPreview, episode?: EpisodeVideo) => void;
  onSetLibraryStatus: (meta: MetaPreview, status: LibraryStatus) => void;
  onToggleLibrary: (meta: MetaPreview) => void;
  onToggleWatched: (id: string, label?: string) => void;
  onOpenMeta: (meta: MetaPreview) => void;
  onOpenPerson: (personId: string) => void;
  onOpenParty: (meta: MetaPreview) => void;
  onDownloadEpisode?: (meta: MetaPreview, episode?: EpisodeVideo) => void;
}

export const DetailsView: React.FC<DetailsViewProps> = React.memo(({
  meta,
  relatedItems,
  people,
  libraryStatus,
  continueWatchingItem,
  isWatched,
  onBack,
  onPlay,
  onSelectSource,
  onSetLibraryStatus,
  onToggleLibrary,
  onToggleWatched,
  onOpenMeta,
  onOpenPerson,
  onOpenParty,
  onDownloadEpisode,
}) => {
  const [statusPickerOpen, setStatusPickerOpen] = useState(false);
  const seasons = useMemo(() => {
    if (!meta.videos || meta.videos.length === 0) return [];
    const unique = Array.from(new Set(meta.videos.map((v) => v.season))).sort((a, b) => a - b);
    return unique;
  }, [meta.videos]);

  const [selectedSeason, setSelectedSeason] = useState<number>(
    () => continueWatchingItem?.seasonNumber ?? seasons[0] ?? 1,
  );

  useEffect(() => {
    setSelectedSeason(continueWatchingItem?.seasonNumber ?? seasons[0] ?? 1);
  }, [meta.id, continueWatchingItem?.seasonNumber]);

  const activeSeason = seasons.includes(selectedSeason) ? selectedSeason : (seasons[0] ?? 1);

  const activeSeasonInfo = useMemo(
    () => meta.seasonsInfo?.find((s) => s.season === activeSeason),
    [meta.seasonsInfo, activeSeason],
  );

  const [ptDescription, setPtDescription] = useState<string>(
    () => (meta.description ? getCachedPt(meta.description) || meta.description : ''),
  );
  const [descExpanded, setDescExpanded] = useState<boolean>(false);

  useEffect(() => {
    setDescExpanded(false);
    const raw = meta.description || '';
    if (!raw) {
      setPtDescription('');
      return;
    }
    const cached = getCachedPt(raw);
    if (cached && isLikelyPortuguese(cached)) {
      setPtDescription(cached);
      return;
    }
    setPtDescription(raw);
    if (isLikelyPortuguese(raw)) return;

    let cancelled = false;
    translateToPtBr(raw).then((translated) => {
      if (!cancelled && translated) setPtDescription(translated);
    });
    return () => {
      cancelled = true;
    };
  }, [meta.id, meta.description]);

  const fullDescription = useMemo(
    () => (ptDescription || meta.description || '').trim(),
    [ptDescription, meta.description],
  );

  const synopsisParagraphs = useMemo(() => {
    if (!fullDescription) return [];
    const normalized = fullDescription.replace(/\r\n/g, '\n');
    const explicit = normalized
      .split(/\n{2,}|\n(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (explicit.length > 1) return explicit;

    const sentences = normalized
      .replace(/\s+/g, ' ')
      .match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [normalized];

    if (sentences.length <= 2) return [normalized];

    const grouped: string[] = [];
    for (let i = 0; i < sentences.length; i += 2) {
      grouped.push(sentences.slice(i, i + 2).join(' '));
    }
    return grouped;
  }, [fullDescription]);

  const isLongDescription = fullDescription.length > 210 || synopsisParagraphs.length > 1;

  const seasonEpisodes = useMemo(() => {
    if (!meta.videos) return [];
    return meta.videos
      .filter((v) => v.season === activeSeason)
      .sort((a, b) => a.episode - b.episode);
  }, [meta.videos, activeSeason]);

  const [ptEpisodeMap, setPtEpisodeMap] = useState<
    Record<string, { title?: string; overview?: string }>
  >({});

  useEffect(() => {
    if (seasonEpisodes.length === 0) return;
    const toTranslate: Array<{ id: string; field: 'title' | 'overview'; raw: string }> = [];
    seasonEpisodes.slice(0, 60).forEach((ep) => {
      if (ep.title && !getCachedPt(ep.title) && !isLikelyPortuguese(ep.title)) {
        toTranslate.push({ id: ep.id, field: 'title', raw: ep.title });
      }
      if (ep.overview && !getCachedPt(ep.overview) && !isLikelyPortuguese(ep.overview)) {
        toTranslate.push({ id: ep.id, field: 'overview', raw: ep.overview });
      }
    });
    if (toTranslate.length === 0) return;

    let cancelled = false;
    translateBatchToPtBr(toTranslate.map((t) => t.raw)).then((results) => {
      if (cancelled) return;
      setPtEpisodeMap((prev) => {
        const next = { ...prev };
        toTranslate.forEach((entry, idx) => {
          const translated = results[idx];
          if (translated) {
            next[entry.id] = {
              ...(next[entry.id] ?? {}),
              [entry.field]: translated,
            };
          }
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [meta.id, activeSeason, seasonEpisodes]);

  const inLibrary = libraryStatus !== null;
  const hasResume = Boolean(continueWatchingItem);
  const resumePct = continueWatchingItem && continueWatchingItem.durationSeconds > 0
    ? Math.min(100, Math.max(0, Math.round((continueWatchingItem.positionSeconds / continueWatchingItem.durationSeconds) * 100)))
    : 0;
  const resumeEpisode = useMemo(() => {
    if (!continueWatchingItem?.seasonNumber || !continueWatchingItem?.episodeNumber) return undefined;
    return meta.videos?.find(
      (v) => v.season === continueWatchingItem.seasonNumber && v.episode === continueWatchingItem.episodeNumber,
    );
  }, [continueWatchingItem, meta.videos]);
  const libraryButtonLabel =
    libraryStatus === 'watching'
      ? 'Assistindo'
      : libraryStatus === 'completed'
        ? 'Assistido'
        : libraryStatus === 'plan_to_watch'
          ? 'Salvo'
          : 'Lista';
  const directorPerson = meta.directorId ? people[meta.directorId] : undefined;

  const ratingsList = useMemo(() => {
    const r = meta.ratings;
    if (!r) return [];
    const items: Array<{ label: string; value: string; icon: string }> = [];
    if (r.mal) items.push({ label: 'MAL', value: r.mal.toFixed(2), icon: '/assets/ratings/rating_mal.png' });
    if (r.imdb) items.push({ label: 'IMDb', value: r.imdb.toFixed(1), icon: '/assets/ratings/rating_imdb.png' });
    if (r.rottenTomatoes) {
      items.push({
        label: 'Tomatometer',
        value: `${r.rottenTomatoes}%`,
        icon: r.rottenTomatoesCertified
          ? '/assets/ratings/rating_rotten_tomatoes_certified.png'
          : '/assets/ratings/rating_rotten_tomatoes.png',
      });
    }
    if (r.audienceScore) {
      items.push({
        label: 'Público',
        value: `${r.audienceScore}%`,
        icon: '/assets/ratings/rating_audience_verified_hot.png',
      });
    }
    if (r.metacritic) items.push({ label: 'Metacritic', value: String(r.metacritic), icon: '/assets/ratings/rating_metacritic.png' });
    if (r.tmdb) items.push({ label: 'TMDB', value: r.tmdb.toFixed(1), icon: '/assets/ratings/rating_tmdb.png' });
    if (r.trakt) items.push({ label: 'Trakt', value: `${r.trakt}%`, icon: '/assets/ratings/rating_trakt.png' });
    if (r.letterboxd) items.push({ label: 'Letterboxd', value: r.letterboxd.toFixed(1), icon: '/assets/ratings/rating_letterboxd.png' });
    return items;
  }, [meta.ratings]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#090909] pb-[calc(2.5rem+var(--safe-bottom))] md:pb-14">
      {/* Hero em tela cheia com a capa oficial do anime */}
      <div className="relative overflow-hidden min-h-[410px] sm:min-h-[500px] flex flex-col justify-end">
        <div className="absolute inset-0 nuvio-grain">
          <MediaImage
            src={
              peekCachedArtwork(meta)?.metahubPoster ||
              peekCachedArtwork(meta)?.kitsuPoster ||
              resolveHighResCoverUrl(meta.posterHd || meta.poster) ||
              resolveHighResCoverUrl(meta.background) ||
              meta.poster ||
              meta.background
            }
            fallbackSrc={resolveHighResCoverUrl(meta.posterHd || meta.background) || meta.poster}
            alt={meta.name}
            priority
            className="w-full h-full object-cover object-[center_20%]"
            fallbackLabel={meta.name}
          />
        </div>
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,9,0.52) 0%, rgba(9,9,9,0.12) 40%, rgba(9,9,9,0.88) 80%, #090909 100%)',
          }}
        />

        {/* Botão voltar */}
        <div className="relative z-10 max-w-5xl w-full mx-auto px-4 sm:px-8 pt-[calc(1rem+var(--safe-top))] mb-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full glass-chip text-white flex items-center justify-center hover:bg-white/15 transition cursor-pointer"
            aria-label="Voltar"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {/* Título e metadados */}
        <div className="relative z-10 max-w-5xl w-full mx-auto px-4 sm:px-8 pb-4 pt-20 sm:pt-28">
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            <AgeRatingBadge rating={resolveAnimeAgeRating(meta)} size="sm" />
            {(meta.audioTags ?? []).map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded text-[10.5px] font-semibold text-white"
                style={{ backgroundColor: 'rgba(229, 35, 56, 0.25)', border: '1px solid rgba(229, 35, 56, 0.45)' }}
              >
                {tag}
              </span>
            ))}
            {(meta.badges ?? [meta.type === 'movie' ? 'FILME' : 'ANIME', 'HD']).map((b) => (
              <span
                key={b}
                className="px-2 py-0.5 rounded border border-white/20 text-[10.5px] text-white/90"
              >
                {FORMAT_PT_MAP[b] ?? b}
              </span>
            ))}
          </div>

          <h1 className="font-display text-[26px] sm:text-[42px] leading-[1.05] font-bold tracking-tight text-white break-words">
            {meta.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] sm:text-[13.5px] text-white/80 mt-2 font-medium">
            {meta.imdbRating && (
              <span className="text-white font-semibold inline-flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {meta.imdbRating.toFixed(1)}
              </span>
            )}
            {meta.year && (
              <>
                <span>·</span>
                <span>{meta.year}</span>
              </>
            )}
            {meta.runtime && (
              <>
                <span>·</span>
                <span>{meta.runtime}</span>
              </>
            )}
            {meta.status && (
              <>
                <span>·</span>
                <span>{meta.status}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Ações principais */}
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-8 mt-2">
        <button
          type="button"
          onClick={() => onPlay(meta, resumeEpisode ?? seasonEpisodes[0])}
          className="nv-btn-primary relative overflow-hidden w-full h-12 rounded-2xl font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer shadow-lg"
        >
          <Play className="w-4.5 h-4.5 fill-current" />
          {hasResume
            ? continueWatchingItem?.seasonNumber && continueWatchingItem?.episodeNumber
              ? `Continuar T${continueWatchingItem.seasonNumber} E${continueWatchingItem.episodeNumber}`
              : 'Continuar'
            : 'Assistir'}
          {hasResume && resumePct > 0 && (
            <span className="absolute bottom-0 inset-x-0 h-[3px] bg-black/20">
              <span
                className="block h-full bg-black/70"
                style={{ width: `${resumePct}%` }}
              />
            </span>
          )}
        </button>

        {/* Grade de ações rápidas (Baixar no topo apenas para filmes; séries têm em cada episódio) */}
        <div
          className={`grid gap-2 mt-4 ${
            meta.type === 'movie' ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setStatusPickerOpen(true)}
            className={`py-2.5 rounded-xl bg-[#171717] border text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition active:scale-95 ${
              inLibrary ? 'border-[var(--nuvio-accent)]/60 bg-[var(--nuvio-accent)]/10' : 'border-white/10 hover:border-white/20'
            }`}
            aria-haspopup="dialog"
            aria-expanded={statusPickerOpen}
          >
            {inLibrary ? (
              <Check className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>{libraryButtonLabel}</span>
          </button>

          {meta.type === 'movie' && (
            <button
              type="button"
              onClick={() => onDownloadEpisode?.(meta)}
              className="py-2.5 rounded-xl bg-[#171717] border border-white/10 hover:border-white/20 text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition"
              title="Baixar filme"
            >
              <Download className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
              <span>Baixar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectSource(meta, resumeEpisode ?? seasonEpisodes[0])}
            className="py-2.5 rounded-xl bg-[#171717] border border-white/10 hover:border-white/20 text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition"
          >
            <Layers className="w-4 h-4" />
            <span>Fontes</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenParty(meta)}
            className="py-2.5 rounded-xl bg-[#171717] border border-white/10 hover:border-white/20 text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition"
          >
            <span className="w-2 h-2 rounded-full bg-[#22c55e] my-1 pulse-dot" />
            <span>Juntos</span>
          </button>
        </div>

        {/* Sheet de seleção de status da lista (Planejo ver, Assistindo, Assistido, Remover) */}
        {statusPickerOpen && (
          <div
            className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5 animate-animix-backdrop"
            onClick={() => setStatusPickerOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Organizar na lista"
          >
            <div
              className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.5rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[16px] font-semibold text-white truncate">Organizar na lista</h3>
                  <p className="text-[12px] text-[#A3A3A8] truncate mt-0.5">{meta.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusPickerOpen(false)}
                  className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 pt-1">
                {(
                  [
                    {
                      id: 'plan_to_watch' as LibraryStatus,
                      label: 'Planejo ver',
                      desc: 'Salvar na aba Salvos para assistir depois',
                      icon: Bookmark,
                    },
                    {
                      id: 'watching' as LibraryStatus,
                      label: 'Assistindo',
                      desc: 'Mover para a aba Assistindo agora',
                      icon: Eye,
                    },
                    {
                      id: 'completed' as LibraryStatus,
                      label: 'Assistido',
                      desc: 'Marcar como concluído na aba Assistidos',
                      icon: CheckCircle2,
                    },
                  ]
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = libraryStatus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSetLibraryStatus(meta, opt.id);
                        setStatusPickerOpen(false);
                      }}
                      className={`w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition cursor-pointer active:scale-[0.99] ${
                        active
                          ? 'bg-[var(--nuvio-accent)]/14 border-[var(--nuvio-accent)]/55 text-white'
                          : 'bg-[#202020] border-white/8 text-white hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: active ? 'var(--nuvio-accent)' : 'rgba(255,255,255,0.08)',
                            color: '#fff',
                          }}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold truncate">{opt.label}</div>
                          <div className="text-[11px] text-[#A3A3A8] truncate">{opt.desc}</div>
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--nuvio-accent)' }} />}
                    </button>
                  );
                })}

                {inLibrary && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleLibrary(meta);
                      setStatusPickerOpen(false);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#202020] border border-red-500/20 text-[#ff6b76] hover:bg-red-500/10 transition flex items-center gap-3 text-[13px] font-medium cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0 ml-1" />
                    <span>Remover da lista</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Sinopse dividida em parágrafos com Ver mais */}
        {fullDescription && (
          <div className="mt-6 max-w-3xl">
            {descExpanded || !isLongDescription ? (
              <div className="space-y-3 text-[14px] sm:text-[15px] leading-relaxed text-[#D1D1D6]">
                {synopsisParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            ) : (
              <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#D1D1D6] line-clamp-3">
                {fullDescription}
              </p>
            )}
            {isLongDescription && (
              <button
                type="button"
                onClick={() => setDescExpanded((prev) => !prev)}
                className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-white/90 hover:text-white transition cursor-pointer"
                style={{ color: descExpanded ? undefined : 'var(--nuvio-accent)' }}
              >
                <span>{descExpanded ? 'Ver menos' : 'Ver mais'}</span>
                {descExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        )}

        {/* Classificação indicativa, Direção & Gêneros */}
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <div className="px-3 py-1.5 rounded-full bg-[#171717] border border-white/10 inline-flex items-center">
            <AgeRatingBadge rating={resolveAnimeAgeRating(meta)} size="xs" showDescription />
          </div>
          {directorPerson && (
            <button
              type="button"
              onClick={() => onOpenPerson(directorPerson.id)}
              className="px-3 py-1.5 rounded-full bg-[#171717] border border-white/15 hover:border-[var(--nuvio-accent)] text-[12px] text-white cursor-pointer transition"
            >
              Direção: <span className="underline decoration-white/30">{directorPerson.name}</span>
            </button>
          )}
          {meta.studios?.[0] && (
            <span className="px-3 py-1.5 rounded-full bg-[#171717] border border-white/15 text-[12px] text-white/90">
              Estúdio: <span className="font-medium">{meta.studios[0]}</span>
            </span>
          )}
          {meta.seasonLabel && (
            <span className="px-3 py-1.5 rounded-full bg-[#171717] border border-white/10 text-[12px] text-[#A3A3A8]">
              {meta.seasonLabel}
            </span>
          )}
          {meta.genres.map((g) => (
            <span
              key={g}
              className="px-3 py-1.5 rounded-full bg-[#171717] border border-white/10 text-[12px] text-[#A3A3A8]"
            >
              {GENRE_PT_MAP[g] ?? g}
            </span>
          ))}
        </div>

        {/* Notas multi-fonte (ícones oficiais Nuvio) */}
        {ratingsList.length > 0 && (
          <div className="flex flex-wrap gap-2.5 mt-6">
            {ratingsList.map((r) => (
              <div
                key={r.label}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#171717] border border-white/10"
              >
                <img src={r.icon} alt={r.label} className="w-4 h-4 object-contain" />
                <span className="text-[12.5px] font-semibold text-white">{r.value}</span>
                <span className="text-[10.5px] text-[#6E6E73] hidden sm:inline">{r.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Carregamento de episódios e metadados em português */}
        {meta.type === 'series' && seasons.length === 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-[17px] font-semibold text-white">Episódios</h2>
              <AnimixLoader variant="inline" label="Sincronizando episódios..." />
            </div>
            <EpisodesSkeleton count={4} />
          </section>
        )}

        {/* Episódios integrados por temporada */}
        {seasons.length > 0 && (
          <section className="mt-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[17px] font-semibold text-white">Episódios</h2>
                  {seasons.length > 1 && (
                    <span className="text-[11.5px] font-medium text-[#A3A3A8]">
                      · {seasons.length} temporadas integradas
                    </span>
                  )}
                </div>
                {activeSeasonInfo && (
                  <p className="text-[12px] text-[#A3A3A8] mt-0.5 truncate max-w-xl">
                    Temporada {activeSeasonInfo.season}
                    {activeSeasonInfo.title ? ` · ${activeSeasonInfo.title}` : ''}
                    {activeSeasonInfo.year ? ` (${activeSeasonInfo.year})` : ''}
                    {` · ${activeSeasonInfo.episodeCount} ep`}
                  </p>
                )}
              </div>
              <div className="flex gap-1.5 overflow-x-auto nuvio-scrollbar-hide pb-0.5 max-w-full">
                {seasons.map((sn) => {
                  const active = sn === activeSeason;
                  return (
                    <button
                      key={sn}
                      type="button"
                      onClick={() => setSelectedSeason(sn)}
                      className="shrink-0 px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer transition"
                      style={
                        active
                          ? { backgroundColor: 'var(--nuvio-accent)', color: '#fff' }
                          : {
                              backgroundColor: '#171717',
                              color: '#A3A3A8',
                              border: '1px solid rgba(255,255,255,0.08)',
                            }
                      }
                    >
                      T{sn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              {seasonEpisodes.map((ep) => {
                const watched = isWatched(ep.id);
                const isCurrentCw = Boolean(
                  continueWatchingItem &&
                    continueWatchingItem.seasonNumber === ep.season &&
                    continueWatchingItem.episodeNumber === ep.episode,
                );
                const epPct = isCurrentCw && continueWatchingItem && continueWatchingItem.durationSeconds > 0
                  ? Math.min(100, Math.max(0, Math.round((continueWatchingItem.positionSeconds / continueWatchingItem.durationSeconds) * 100)))
                  : 0;
                const epDur = ep.runtimeMinutes ?? 24;
                const epRemainingMin = isCurrentCw && continueWatchingItem
                  ? Math.max(1, Math.round(Math.max(0, continueWatchingItem.durationSeconds - continueWatchingItem.positionSeconds) / 60))
                  : null;
                    const displayEpisodeNum = ep.absoluteEpisode ?? ep.episode;
                    const seasonSubLabel =
                      ep.absoluteEpisode && ep.absoluteEpisode !== ep.episode
                        ? `T${ep.season} E${ep.episode}`
                        : undefined;
                    return (
                      <div
                        key={ep.id}
                        onClick={() => onPlay(meta, ep)}
                        className={`nv-card rounded-2xl p-3 flex items-center gap-3.5 cursor-pointer group ${
                          isCurrentCw ? 'ring-1 ring-[var(--nuvio-accent)]/60' : ''
                        }`}
                      >
                        <div className="relative w-[96px] sm:w-[120px] h-[60px] sm:h-[70px] rounded-xl overflow-hidden shrink-0 nuvio-grain">
                          <MediaImage
                            src={ep.thumbnail || meta.background || meta.poster}
                            alt={ep.title}
                            className="w-full h-full object-cover"
                            fallbackLabel={`E${displayEpisodeNum}`}
                          />
                          <div className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                            <Play className="w-5 h-5 text-white fill-white" />
                          </div>
                          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-semibold text-white">
                            E{displayEpisodeNum}
                          </span>
                          {isCurrentCw && epPct > 0 && (
                            <div className="absolute bottom-0 inset-x-0 h-[3px] bg-black/50">
                              <div
                                className="h-full"
                                style={{ width: `${epPct}%`, backgroundColor: 'var(--nuvio-accent)' }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="text-[13.5px] font-semibold text-white truncate">
                                {displayEpisodeNum}. {ptEpisodeMap[ep.id]?.title || getCachedPt(ep.title) || ep.title}
                              </span>
                              {seasonSubLabel && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[#A3A3A8] font-medium shrink-0">
                                  {seasonSubLabel}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[#A3A3A8] shrink-0">
                              {isCurrentCw && epRemainingMin !== null ? `${epRemainingMin}m rest.` : `${epDur}m`}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-[#A3A3A8] mt-0.5 line-clamp-1">
                            {ptEpisodeMap[ep.id]?.overview || getCachedPt(ep.overview) || ep.overview}
                          </p>
                          <div className="flex items-center justify-between mt-1 gap-2">
                            {isCurrentCw && epPct > 0 ? (
                              <span
                                className="text-[10.5px] font-medium"
                                style={{ color: 'var(--nuvio-accent)' }}
                              >
                                Continuar ({epPct}%)
                              </span>
                            ) : (
                              <span />
                            )}
                            <div className="flex items-center gap-2">
                              {onDownloadEpisode && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDownloadEpisode(meta, ep);
                                  }}
                                  className="text-[10.5px] text-[#A3A3A8] hover:text-white inline-flex items-center gap-1 cursor-pointer py-0.5 px-1.5 rounded-lg hover:bg-white/5 transition"
                                  title="Baixar este episódio"
                                >
                                  <Download className="w-3 h-3 text-[var(--nuvio-accent)]" />
                                  <span>Baixar</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleWatched(
                                    ep.id,
                                    seasonSubLabel
                                      ? `Ep. ${displayEpisodeNum} (${seasonSubLabel})`
                                      : `T${ep.season} E${ep.episode}`,
                                  );
                                }}
                                className="text-[10.5px] text-[#A3A3A8] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className={`w-3 h-3 ${watched ? 'text-[#22c55e]' : ''}`} />
                                {watched ? 'Assistido' : 'Marcar'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
              })}
            </div>
          </section>
        )}

        {/* Seiyuu e direção clicável -> PersonView */}
        {meta.cast && meta.cast.length > 0 && (
          <section className="mt-9">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="text-[17px] font-semibold text-white">Seiyuu e direção</h2>
              <span className="text-[11.5px] text-[#A3A3A8]">Toque para ver perfil</span>
            </div>
            <div className="flex gap-4 overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
              {meta.cast.map((member) => {
                const person = member.personId ? people[member.personId] : undefined;
                const initials = member.name
                  .split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('');
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => {
                      if (person) onOpenPerson(person.id);
                    }}
                    className={`shrink-0 w-[86px] text-center group ${
                      person ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <div
                      className="w-16 h-16 mx-auto rounded-full border border-white/15 overflow-hidden flex items-center justify-center text-sm font-semibold text-white transition group-hover:scale-105 group-hover:border-[var(--nuvio-accent)] shadow-lg"
                      style={{ backgroundColor: person?.tone ?? '#26262a' }}
                    >
                      {member.photo ? (
                        <img
                          src={member.photo}
                          alt={member.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </div>
                    <div className="text-[12px] font-medium text-white mt-2 leading-tight">
                      {member.name}
                    </div>
                    <div className="text-[10.5px] text-[#6E6E73] truncate">{member.character}</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Relacionados / Recomendações reais */}
        {(meta.recommendations?.length ? meta.recommendations : relatedItems).length > 0 && (
          <section className="mt-10">
            <h2 className="text-[17px] font-semibold text-white mb-3.5">Você também pode gostar</h2>
            <div className="flex gap-3.5 overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
              {(meta.recommendations?.length ? meta.recommendations : relatedItems).slice(0, 10).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMeta(item)}
                  className="shrink-0 w-[132px] sm:w-[148px] text-left cursor-pointer group flex flex-col items-stretch"
                >
                  <PosterCover
                    item={item}
                    className="aspect-[2/3] rounded-xl"
                    imageClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="mt-2 px-0.5 text-[12px] font-semibold text-white leading-snug line-clamp-2">
                    {item.name}
                  </div>
                  {item.year && (
                    <div className="px-0.5 text-[11px] text-[#A3A3A8] mt-0.5 truncate tabular-nums">
                      {item.year}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
});
