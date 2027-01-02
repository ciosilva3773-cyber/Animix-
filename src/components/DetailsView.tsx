import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Download,
  Eye,
  Layers,
  Lock,
  LogIn,
  Play,
  Plus,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ContinueWatchingItem,
  EpisodeVideo,
  InstalledAddon,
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
import { useHeroElasticPull } from '../hooks/useElasticOverscroll';
import {
  formatEpisodeReleaseHint,
  isUnreleasedAnime,
  isUnreleasedEpisode,
} from '../utils/animeStatus';
import { peekCachedArtwork } from '../services/artworkEnrichment';
import {
  FORMAT_PT_MAP,
  GENRE_PT_MAP,
  resolveHighResCoverUrl,
} from '../services/xperienceAnime';
import {
  AGE_RATING_INFO,
  normalizeAgeRating,
  resolveAnimeAgeRating,
} from '../utils/ageRating';
import {
  peekCachedStreamsForMeta,
  resolveStreamsDetailedForAnime,
} from '../services/stremio';
import { resolveAnimeAudioStatus } from '../utils/animeAudio';
import {
  DEFAULT_EPISODES_PAGE_SIZE,
  getInitialVisibleEpisodeCount,
  getNextVisibleEpisodeCount,
} from '../utils/episodePagination';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { PosterCover } from './PosterCover';
import { AnimixLoader, EpisodesSkeleton } from './AnimixLoader';

const probedDubbingKeys = new Set<string>();
if (typeof window !== 'undefined') {
  window.addEventListener('animix-cache-cleared', () => {
    probedDubbingKeys.clear();
  });
}

interface DetailsViewProps {
  meta: MetaPreview;
  relatedItems: MetaPreview[];
  people: Record<string, PersonProfile>;
  addons?: InstalledAddon[];
  libraryStatus: LibraryStatus | null;
  continueWatchingItem?: ContinueWatchingItem | null;
  isWatched: (id: string) => boolean;
  onBack: () => void;
  onPlay: (meta: MetaPreview, episode?: EpisodeVideo) => void;
  onSelectSource: (meta: MetaPreview, episode?: EpisodeVideo) => void;
  onSetLibraryStatus: (meta: MetaPreview, status: LibraryStatus) => void;
  onToggleLibrary: (meta: MetaPreview) => void;
  onToggleWatched: (
    id: string,
    label?: string,
    context?: { meta: MetaPreview; episode?: EpisodeVideo },
  ) => void;
  onOpenMeta: (meta: MetaPreview) => void;
  onOpenPerson: (personId: string) => void;
  onOpenParty: (meta: MetaPreview) => void;
  onDownloadEpisode?: (meta: MetaPreview, episode?: EpisodeVideo) => void;
  signedIn?: boolean;
  authReady?: boolean;
  cloudSyncing?: boolean;
  onSignInCloud?: () => void;
}

export const DetailsView: React.FC<DetailsViewProps> = React.memo(({
  meta,
  relatedItems,
  people,
  addons,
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
  signedIn = true,
  authReady = true,
  cloudSyncing = false,
  onSignInCloud,
}) => {
  const [statusPickerOpen, setStatusPickerOpen] = useState(false);
  const detailsRootRef = useRef<HTMLDivElement | null>(null);
  const heroArtworkRef = useRef<HTMLDivElement | null>(null);
  const detailsBodyRef = useRef<HTMLDivElement | null>(null);
  useHeroElasticPull(detailsRootRef, heroArtworkRef, detailsBodyRef);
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

  const resumeEpForActiveSeason =
    continueWatchingItem?.seasonNumber === activeSeason
      ? continueWatchingItem.episodeNumber
      : undefined;

  const [visibleEpisodeCount, setVisibleEpisodeCount] = useState<number>(() =>
    getInitialVisibleEpisodeCount(seasonEpisodes, resumeEpForActiveSeason, DEFAULT_EPISODES_PAGE_SIZE),
  );

  useEffect(() => {
    setVisibleEpisodeCount(
      getInitialVisibleEpisodeCount(seasonEpisodes, resumeEpForActiveSeason, DEFAULT_EPISODES_PAGE_SIZE),
    );
  }, [meta.id, activeSeason]);

  useEffect(() => {
    setVisibleEpisodeCount((prev) => {
      if (seasonEpisodes.length === 0) return 0;
      const minInitial = getInitialVisibleEpisodeCount(
        seasonEpisodes,
        resumeEpForActiveSeason,
        DEFAULT_EPISODES_PAGE_SIZE,
      );
      if (prev < minInitial) return minInitial;
      return Math.min(seasonEpisodes.length, prev);
    });
  }, [seasonEpisodes.length, resumeEpForActiveSeason]);

  const visibleEpisodes = useMemo(
    () => seasonEpisodes.slice(0, visibleEpisodeCount),
    [seasonEpisodes, visibleEpisodeCount],
  );
  const remainingEpisodeCount = Math.max(0, seasonEpisodes.length - visibleEpisodes.length);

  const [ptEpisodeMap, setPtEpisodeMap] = useState<
    Record<string, { title?: string; overview?: string }>
  >({});

  useEffect(() => {
    if (visibleEpisodes.length === 0) return;
    const toTranslate: Array<{ id: string; field: 'title' | 'overview'; raw: string }> = [];
    visibleEpisodes.forEach((ep) => {
      if (ep.title && !ptEpisodeMap[ep.id]?.title && !getCachedPt(ep.title) && !isLikelyPortuguese(ep.title)) {
        toTranslate.push({ id: ep.id, field: 'title', raw: ep.title });
      }
      if (
        ep.overview &&
        !ptEpisodeMap[ep.id]?.overview &&
        !getCachedPt(ep.overview) &&
        !isLikelyPortuguese(ep.overview)
      ) {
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
  }, [meta.id, activeSeason, visibleEpisodes]);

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
  const firstPlayableEpisode = useMemo(
    () => seasonEpisodes.find((ep) => !isUnreleasedEpisode(ep, meta)),
    [seasonEpisodes, meta],
  );
  const allSeasonUnreleased = seasonEpisodes.length > 0 && !firstPlayableEpisode;
  const primaryEpisode =
    resumeEpisode && !isUnreleasedEpisode(resumeEpisode, meta)
      ? resumeEpisode
      : (firstPlayableEpisode ?? seasonEpisodes[0]);
  const libraryButtonLabel =
    libraryStatus === 'watching'
      ? 'Assistindo'
      : libraryStatus === 'completed'
        ? 'Assistido'
        : libraryStatus === 'plan_to_watch'
          ? 'Salvo'
          : 'Lista';
  const directorPerson = meta.directorId ? people[meta.directorId] : undefined;
  const [audioRevision, setAudioRevision] = useState(0);

  useEffect(() => {
    const onAudioUpdated = () => setAudioRevision((prev) => prev + 1);
    window.addEventListener('animix-audio-updated', onAudioUpdated);
    return () => window.removeEventListener('animix-audio-updated', onAudioUpdated);
  }, []);

  const audioStatus = useMemo(
    () => resolveAnimeAudioStatus(meta, peekCachedStreamsForMeta(meta.id)),
    [meta, audioRevision],
  );

  // Sonda silenciosa em segundo plano: se ainda constar como Legendado, verifica os streams reais dos addons instalados
  useEffect(() => {
    if (audioStatus.hasDub || !addons || addons.length === 0) return;
    if (meta.type === 'series' && !meta.videos) return;
    const probeEpisode =
      meta.type === 'series'
        ? (resumeEpisode ?? seasonEpisodes[0])
        : undefined;
    if (meta.type === 'series' && !probeEpisode) return;

    const probeKey = `${meta.id}:${probeEpisode?.season ?? 0}:${probeEpisode?.episode ?? 0}`;
    if (probedDubbingKeys.has(probeKey)) return;
    probedDubbingKeys.add(probeKey);

    let cancelled = false;
    void resolveStreamsDetailedForAnime(addons, meta, probeEpisode)
      .then(() => {
        if (!cancelled) {
          setAudioRevision((prev) => prev + 1);
        }
      })
      .catch(() => {
        // mantém badge atual caso addon falhe ou dê timeout
      });

    return () => {
      cancelled = true;
    };
  }, [audioStatus.hasDub, addons, meta, resumeEpisode, seasonEpisodes]);
  const resolvedAgeCode = useMemo(() => resolveAnimeAgeRating(meta), [meta]);
  const ageRatingMeta = useMemo(() => {
    const code = normalizeAgeRating(resolvedAgeCode) ?? '12';
    return AGE_RATING_INFO[code];
  }, [resolvedAgeCode]);
  const starScore =
    meta.imdbRating ??
    meta.ratings?.mal ??
    meta.ratings?.imdb ??
    meta.ratings?.tmdb;

  return (
    <div
      ref={detailsRootRef}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#090909] pb-[calc(2.5rem+var(--safe-bottom))] md:pb-14"
    >
      {/* Hero com capa ampla, nítida (sem desfoque) com espaço vertical generoso */}
      <div className="relative w-full h-[50vh] min-h-[390px] max-h-[540px] overflow-hidden bg-[#090909] select-none">
        <div
          ref={heroArtworkRef}
          className="absolute inset-0 origin-top will-change-transform"
        >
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
            className="w-full h-full object-cover object-[center_top] sm:object-center"
            fallbackLabel={meta.name}
          />
        </div>

        {/* Gradiente superior suave para proteger botão voltar e status bar */}
        <div
          aria-hidden="true"
          className="absolute -inset-x-px -top-1 h-28 bg-gradient-to-b from-black/80 via-black/35 to-transparent pointer-events-none"
        />

        {/* Gradiente inferior com sobreposição extra para eliminar qualquer linha clara na borda */}
        <div
          aria-hidden="true"
          className="absolute -inset-x-px -bottom-1.5 h-48 bg-gradient-to-t from-[#090909] from-[8%] via-[#090909]/85 via-[44%] to-transparent pointer-events-none"
        />

        {/* Botão voltar */}
        <div className="absolute top-[calc(0.75rem+var(--safe-top))] left-4 sm:left-8 z-20">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-black/55 border border-white/15 text-white flex items-center justify-center hover:bg-black/75 transition cursor-pointer shadow-lg active:scale-95"
            aria-label="Voltar"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {/* Título e selos sobre o degradê da parte inferior da capa */}
        <div className="absolute bottom-0 inset-x-0 z-10 max-w-5xl w-full mx-auto px-4 sm:px-8 pb-3">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            <AgeRatingBadge rating={resolvedAgeCode} size="sm" />
            {isUnreleasedAnime(meta) ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-tight shadow-sm bg-amber-500/20 text-amber-300 border border-amber-400/45">
                Em breve
              </span>
            ) : (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-tight shadow-sm ${
                  audioStatus.hasDub
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/35'
                    : 'bg-white/10 text-white/85 border border-white/20'
                }`}
              >
                {audioStatus.hasDub ? 'Dublado' : 'Legendado'}
              </span>
            )}
            {meta.type === 'movie' && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-white/85 bg-white/10 border border-white/20">
                Filme
              </span>
            )}
          </div>

          <h1 className="font-display text-[26px] sm:text-[40px] leading-[1.08] font-bold tracking-tight text-white break-words drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
            {meta.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] sm:text-[13.5px] text-white/90 mt-1 font-medium drop-shadow-sm">
            {starScore && (
              <span className="text-white font-semibold inline-flex items-center gap-1 tabular-nums">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {starScore.toFixed(1)}
              </span>
            )}
            {meta.year && (
              <>
                {starScore && <span>·</span>}
                <span className="tabular-nums">{meta.year}</span>
              </>
            )}
            {seasons.length > 0 && (
              <>
                <span>·</span>
                <span>{seasons.length === 1 ? '1 temporada' : `${seasons.length} temporadas`}</span>
              </>
            )}
            {meta.runtime &&
              !(seasons.length > 0 && /^\d+\s*temporadas?$/i.test(meta.runtime.trim())) && (
                <>
                  <span>·</span>
                  <span>{meta.runtime}</span>
                </>
              )}
            {meta.status && meta.status !== 'Simulcast' && !(isUnreleasedAnime(meta) && meta.status === 'Em breve') && (
              <>
                <span>·</span>
                <span>{meta.status}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Conteúdo principal em fundo sólido #090909 sobrepondo 2px da borda do hero */}
      <div
        ref={detailsBodyRef}
        className="relative -mt-0.5 bg-[#090909] max-w-5xl w-full mx-auto px-4 sm:px-8 pt-3.5 space-y-3"
      >
        {/* Ação principal */}
        {(isUnreleasedAnime(meta) && seasonEpisodes.length === 0) || allSeasonUnreleased ? (
          <div
            role="status"
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#1a1a1d] border border-amber-400/35 text-amber-200 font-semibold text-[13.5px] flex items-center justify-center gap-2 select-none text-center"
          >
            <CalendarClock className="w-4.5 h-4.5 shrink-0 text-amber-300" />
            <span>
              {allSeasonUnreleased && seasonEpisodes[0]
                ? `Episódios ainda não lançados · ${formatEpisodeReleaseHint(seasonEpisodes[0])}`
                : meta.year && Number(meta.year) > new Date().getFullYear()
                  ? `Estreia em breve · ${meta.year}`
                  : 'Estreia em breve · Ainda não lançado'}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onPlay(meta, primaryEpisode)}
            className="nv-btn-primary relative overflow-hidden w-full h-11 rounded-2xl font-semibold text-[14.5px] flex items-center justify-center gap-2 cursor-pointer shadow-lg"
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
        )}

        {/* Ações secundárias sólidas (sem desfoque) */}
        <div
          className={`grid gap-2 ${
            meta.type === 'movie' ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setStatusPickerOpen(true)}
            className={`py-2.5 rounded-xl border text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition active:scale-95 ${
              inLibrary
                ? 'border-[var(--nuvio-accent)]/70 bg-[var(--nuvio-accent)]/20'
                : 'bg-[#161619] border-white/10 hover:bg-[#1f1f23] hover:border-white/20'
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
              className="py-2.5 rounded-xl bg-[#161619] border border-white/10 hover:bg-[#1f1f23] hover:border-white/20 text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition active:scale-95"
              title="Baixar filme"
            >
              <Download className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
              <span>Baixar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectSource(meta, primaryEpisode)}
            className="py-2.5 rounded-xl bg-[#161619] border border-white/10 hover:bg-[#1f1f23] hover:border-white/20 text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition active:scale-95"
          >
            <Layers className="w-4 h-4" />
            <span>Fontes</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenParty(meta)}
            className="py-2.5 rounded-xl bg-[#161619] border border-white/10 hover:bg-[#1f1f23] hover:border-white/20 text-[11.5px] font-medium flex flex-col items-center gap-1 cursor-pointer text-white transition active:scale-95"
          >
            <Users className="w-4 h-4" />
            <span className="inline-flex items-center gap-1">
              {!signedIn && <Lock className="w-3 h-3 text-[#A3A3A8]" />}
              <span>Juntos</span>
            </span>
          </button>
        </div>

        {/* Sinopse dividida em parágrafos com Ver mais */}
        {fullDescription && (
          <div className="pt-0.5 max-w-3xl">
            {descExpanded || !isLongDescription ? (
              <div className="space-y-2 text-[13px] sm:text-[14px] leading-relaxed text-white/85">
                {synopsisParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            ) : (
              <p className="text-[13px] sm:text-[14px] leading-relaxed text-white/85 line-clamp-3">
                {fullDescription}
              </p>
            )}
            {isLongDescription && (
              <button
                type="button"
                onClick={() => setDescExpanded((prev) => !prev)}
                className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-white/90 hover:text-white transition cursor-pointer"
                style={{ color: descExpanded ? undefined : 'var(--nuvio-accent)' }}
              >
                <span>{descExpanded ? 'Ver menos' : 'Ver mais'}</span>
                {descExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        )}

        {/* Cápsulas de metadados, classificação indicativa, direção, estúdio e gêneros (como na imagem de exemplo) */}
        <div className="flex flex-wrap items-center gap-2 pt-1 pb-1">
          {/* Cápsula de classificação indicativa com descrição completa */}
          {ageRatingMeta && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#161619] border border-white/10 shadow-sm">
              <AgeRatingBadge rating={resolvedAgeCode} size="xs" />
              <span className="text-[12px] text-[#D1D1D6] font-medium">
                {ageRatingMeta.description}
              </span>
            </div>
          )}

          {/* Cápsula de direção */}
          {directorPerson && (
            <button
              type="button"
              onClick={() => onOpenPerson(directorPerson.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#161619] border border-white/10 hover:border-white/20 text-[12px] text-white/80 hover:text-white transition cursor-pointer shadow-sm"
            >
              <span>Direção:</span>
              <span className="text-white font-medium underline decoration-white/30">{directorPerson.name}</span>
            </button>
          )}

          {/* Cápsula de estúdio */}
          {meta.studios?.[0] && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#161619] border border-white/10 text-[12px] text-white/80 shadow-sm">
              <span>Estúdio:</span>
              <span className="text-white font-medium">{meta.studios[0]}</span>
            </div>
          )}

          {/* Cápsula de temporada/época */}
          {meta.seasonLabel && (
            <div className="inline-flex items-center px-3 py-1.5 rounded-full bg-[#161619] border border-white/10 text-[12px] text-white/80 font-medium shadow-sm">
              {meta.seasonLabel}
            </div>
          )}

          {/* Cápsulas individuais de gêneros */}
          {meta.genres.map((genre) => (
            <div
              key={genre}
              className="inline-flex items-center px-3 py-1.5 rounded-full bg-[#161619] border border-white/10 text-[12px] text-white/85 font-medium shadow-sm"
            >
              {GENRE_PT_MAP[genre] ?? genre}
            </div>
          ))}
        </div>
      </div>

      {/* Sheet de seleção de status da lista (Planejo ver, Assistindo, Assistido, Remover) */}
      {statusPickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5 animate-animix-backdrop"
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

              {!signedIn ? (
                <div className="pt-1 space-y-4">
                  <div className="rounded-2xl bg-[#202020] border border-white/8 p-4 flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[var(--nuvio-accent)]/15 border border-[var(--nuvio-accent)]/35 text-[var(--nuvio-accent)] flex items-center justify-center shrink-0">
                      <Lock className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-white">
                        Faça login para salvar na Minha lista
                      </div>
                      <p className="text-[11.5px] text-[#A3A3A8] leading-relaxed mt-0.5">
                        Entre com sua conta Google para organizar este anime em Planejo ver, Assistindo ou Assistidos.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!authReady || cloudSyncing}
                    onClick={() => {
                      setStatusPickerOpen(false);
                      onSignInCloud?.();
                    }}
                    className="w-full h-11 px-5 rounded-xl text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 active:scale-[0.99] disabled:opacity-50"
                    style={{ backgroundColor: 'var(--nuvio-accent)' }}
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{cloudSyncing ? 'Conectando...' : 'Entrar com Google'}</span>
                  </button>
                </div>
              ) : (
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
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* Episódios, Seiyuu e Relacionados em fundo sólido #090909 */}
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-8 pt-1">
        {/* Carregamento de episódios e metadados em português */}
        {meta.type === 'series' && seasons.length === 0 && (
          <section className="mt-1">
            <div className="flex items-center justify-between gap-3 mb-2.5">
              <h2 className="text-[17px] font-semibold text-white">Episódios</h2>
              {meta.videos !== undefined ? (
                <span className="text-[12px] text-[#A3A3A8]">
                  {meta.status === 'Em breve' ? 'Estreia em breve' : 'Nenhum episódio disponível'}
                </span>
              ) : (
                <AnimixLoader variant="inline" label="Sincronizando episódios..." />
              )}
            </div>
            {meta.videos !== undefined ? (
              <div className="rounded-2xl bg-[#141416] border border-white/8 p-4 text-[13px] text-[#A3A3A8] leading-relaxed">
                {meta.status === 'Em breve'
                  ? 'Esta produção ainda não estreou. Os episódios serão liberados automaticamente após o lançamento.'
                  : 'Ainda não há episódios lançados disponíveis para reprodução.'}
              </div>
            ) : (
              <EpisodesSkeleton count={4} />
            )}
          </section>
        )}

        {/* Episódios integrados por temporada */}
        {seasons.length > 0 && (
          <section className="mt-1">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[17px] font-bold text-white shrink-0">Episódios</h2>
                <span className="text-[11.5px] font-medium text-[#A3A3A8] truncate">
                  {seasons.length > 1
                    ? `· T${activeSeason} (${activeSeasonInfo?.episodeCount ?? seasonEpisodes.length} ep)`
                    : `· ${seasonEpisodes.length} ep`}
                </span>
              </div>
              {seasons.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto nuvio-scrollbar-hide py-0.5 max-w-[62%] sm:max-w-none shrink-0">
                  {seasons.map((sn) => {
                    const active = sn === activeSeason;
                    return (
                      <button
                        key={sn}
                        type="button"
                        onClick={() => setSelectedSeason(sn)}
                        className="shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition"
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
              )}
            </div>

            <div className="space-y-3">
              {visibleEpisodes.map((ep) => {
                const watched = isWatched(ep.id);
                const episodeUnreleased = isUnreleasedEpisode(ep, meta);
                const releaseHint = episodeUnreleased ? formatEpisodeReleaseHint(ep) : '';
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
                const durationLabel =
                  isCurrentCw && epRemainingMin !== null ? `${epRemainingMin} min rest.` : `${epDur} min`;
                return (
                  <div
                    key={ep.id}
                    onClick={() => onPlay(meta, ep)}
                    className={`animix-episode-row rounded-[22px] bg-[#141416] hover:bg-[#19191d] border p-2.5 sm:p-3 flex items-stretch gap-3.5 sm:gap-4 cursor-pointer group transition-colors ${
                      episodeUnreleased
                        ? 'border-amber-400/20'
                        : 'border-white/[0.08]'
                    } ${isCurrentCw ? 'ring-1 ring-[var(--nuvio-accent)]/60' : ''}`}
                  >
                    <div className="relative w-[144px] sm:w-[196px] aspect-video rounded-[14px] overflow-hidden shrink-0 nuvio-grain bg-[#1b1b1f]">
                      <MediaImage
                        src={ep.thumbnail || meta.background || meta.poster}
                        alt={ep.title}
                        className={`w-full h-full object-cover transition-transform duration-300 ${
                          episodeUnreleased ? 'opacity-50' : 'group-hover:scale-[1.03]'
                        }`}
                        fallbackLabel={`E${displayEpisodeNum}`}
                      />
                      {!episodeUnreleased && (
                        <div className="hidden sm:flex absolute inset-0 bg-black/30 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Play className="w-6 h-6 text-white fill-white drop-shadow" />
                        </div>
                      )}
                      <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-black/80 text-[11px] font-bold text-white leading-tight tabular-nums">
                        E{displayEpisodeNum}
                      </span>
                      {episodeUnreleased && (
                        <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-md bg-amber-500/90 text-[10.5px] font-bold text-[#090909] leading-tight">
                          Em breve
                        </span>
                      )}
                      <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/80 text-[11px] font-semibold text-white leading-tight tabular-nums">
                        {durationLabel}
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

                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 sm:py-1">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="text-[14.5px] sm:text-[16px] font-bold text-white truncate leading-snug">
                            {displayEpisodeNum}. {ptEpisodeMap[ep.id]?.title || getCachedPt(ep.title) || ep.title}
                          </h3>
                          {seasonSubLabel && (
                            <span className="text-[10.5px] text-[#A3A3A8] font-medium shrink-0 tabular-nums">
                              · {seasonSubLabel}
                            </span>
                          )}
                        </div>
                        {episodeUnreleased ? (
                          <p className="text-[12px] sm:text-[12.5px] text-amber-300 mt-1 flex items-center gap-1.5 leading-snug">
                            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Episódio não lançado · {releaseHint}</span>
                          </p>
                        ) : (
                          <p className="text-[12px] sm:text-[13px] text-[#A3A3A8] mt-1 line-clamp-1 leading-snug">
                            {ptEpisodeMap[ep.id]?.overview || getCachedPt(ep.overview) || ep.overview}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-2.5">
                        {episodeUnreleased ? (
                          <span className="text-[11px] font-medium text-amber-300/85 truncate">
                            Aguardando lançamento
                          </span>
                        ) : isCurrentCw && epPct > 0 ? (
                          <span
                            className="text-[11px] font-medium whitespace-nowrap tabular-nums"
                            style={{ color: 'var(--nuvio-accent)' }}
                          >
                            Continuar ({epPct}%)
                          </span>
                        ) : (
                          <span />
                        )}
                        {!episodeUnreleased && (
                          <div className="flex items-center gap-2.5 shrink-0">
                            {onDownloadEpisode && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDownloadEpisode(meta, ep);
                                }}
                                className="text-[12px] font-medium text-white/85 hover:text-white inline-flex items-center gap-1.5 cursor-pointer min-h-[32px] px-1 rounded-lg hover:bg-white/5 transition whitespace-nowrap"
                                title="Baixar este episódio"
                              >
                                <Download className="w-3.5 h-3.5 text-[var(--nuvio-accent)] shrink-0" />
                                <span>Baixar</span>
                              </button>
                            )}
                            {onDownloadEpisode && (
                              <span className="h-3.5 w-px bg-white/15 shrink-0" aria-hidden="true" />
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
                                  { meta, episode: ep },
                                );
                              }}
                              className="text-[12px] font-medium text-white/85 hover:text-white inline-flex items-center gap-1.5 cursor-pointer min-h-[32px] px-1 rounded-lg hover:bg-white/5 transition whitespace-nowrap"
                            >
                              <Check className={`w-3.5 h-3.5 shrink-0 ${watched ? 'text-[#22c55e]' : 'text-white/75'}`} />
                              <span className={watched ? 'text-[#22c55e]' : undefined}>
                                {watched ? 'Assistido' : 'Marcar'}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {remainingEpisodeCount > 0 && (
              <div className="mt-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleEpisodeCount((prev) =>
                      getNextVisibleEpisodeCount(prev, seasonEpisodes.length, DEFAULT_EPISODES_PAGE_SIZE),
                    )
                  }
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#161619] hover:bg-[#1d1d22] border border-white/10 text-[13.5px] font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.99]"
                >
                  <ChevronDown className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
                  <span>Mostrar mais</span>
                  <span className="text-[12px] font-normal text-[#A3A3A8] tabular-nums">
                    ({visibleEpisodes.length} de {seasonEpisodes.length})
                  </span>
                </button>
                {remainingEpisodeCount > DEFAULT_EPISODES_PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setVisibleEpisodeCount(seasonEpisodes.length)}
                    className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#121215] hover:bg-[#19191d] border border-white/8 text-[13px] font-medium text-[#A3A3A8] hover:text-white flex items-center justify-center cursor-pointer transition whitespace-nowrap"
                  >
                    Ver todos ({seasonEpisodes.length})
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Seiyuu e direção clicável -> PersonView */}
        {meta.cast && meta.cast.length > 0 && (
          <section className="mt-6">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-[17px] font-semibold text-white">Seiyuu e direção</h2>
              <span className="text-[11.5px] text-[#A3A3A8]">Toque para ver perfil</span>
            </div>
            <div className="flex gap-3.5 overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
              {meta.cast.map((member, idx) => {
                const person = member.personId ? people[member.personId] : undefined;
                const initials = member.name
                  .split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('');
                return (
                  <button
                    key={`${member.id || member.personId || 'cast'}-${idx}`}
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
                    <div className="text-[12px] font-medium text-white mt-1.5 leading-tight">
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
          <section className="mt-6">
            <h2 className="text-[17px] font-semibold text-white mb-2.5">Você também pode gostar</h2>
            <div className="flex gap-2.5 overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
              {(meta.recommendations?.length ? meta.recommendations : relatedItems).slice(0, 10).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMeta(item)}
                  className="shrink-0 w-[128px] sm:w-[148px] text-left cursor-pointer group flex flex-col items-stretch animix-card-press"
                >
                  <PosterCover
                    item={item}
                    className="aspect-[2/3] rounded-xl"
                    imageClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="mt-1 px-0.5 text-[12px] font-semibold text-white leading-tight line-clamp-2">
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
