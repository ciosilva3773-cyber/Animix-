import {
  LibraryItem,
  MetaPreview,
  ProfileWatchStats,
} from '../types/nuvio';
import { GENRE_PT_MAP } from '../services/xperienceAnime';

export interface GenreStat {
  genre: string;
  watchSeconds: number;
  titleCount: number;
  percentage: number;
}

export interface ProfileStatsSummary {
  totalSeconds: number;
  totalMinutes: number;
  totalHours: number;
  episodesWatched: number;
  moviesCompleted: number;
  watchingCount: number;
  completedCount: number;
  planToWatchCount: number;
  averageRating: number | null;
  topGenres: GenreStat[];
}

function normalizeGenreLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return GENRE_PT_MAP[trimmed] ?? trimmed;
}

export function formatWatchDuration(totalSeconds: number): { primary: string; detail: string } {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe <= 0) {
    return { primary: '0 min', detail: 'Aguardando tempo real no player' };
  }
  if (safe < 60) {
    return { primary: `${safe}s`, detail: 'Contagem real no player' };
  }
  const totalMinutes = Math.floor(safe / 60);
  const remSec = safe % 60;
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days >= 1) {
    const primary = hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    const totalH = (totalMinutes / 60).toFixed(1).replace('.', ',');
    return { primary, detail: `${totalH} h assistidas` };
  }
  if (hours >= 1) {
    const primary = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    return { primary, detail: `${totalMinutes.toLocaleString('pt-BR')} min reais` };
  }
  return {
    primary: `${totalMinutes} min`,
    detail: remSec > 0 ? `${totalMinutes}m ${remSec}s reais` : `${totalMinutes} min reais`,
  };
}

export function computeProfileStats(params: {
  library: LibraryItem[];
  watchedIds: string[];
  allKnownMeta: MetaPreview[];
  watchStats: ProfileWatchStats;
}): ProfileStatsSummary {
  const { library, watchedIds, allKnownMeta, watchStats } = params;

  const metaById = new Map<string, MetaPreview>();
  const episodeToMeta = new Map<string, MetaPreview>();

  for (const m of allKnownMeta) {
    metaById.set(m.id, m);
    if (m.anilistId) metaById.set(`anilist:${m.anilistId}`, m);
    if (m.kitsuId !== undefined) metaById.set(`kitsu:${m.kitsuId}`, m);
    if (m.idMal) metaById.set(`mal:${m.idMal}`, m);

    if (Array.isArray(m.videos)) {
      for (const ep of m.videos) {
        episodeToMeta.set(ep.id, m);
      }
    }
  }

  const libraryById = new Map<string, LibraryItem>();
  let watchingCount = 0;
  let completedCount = 0;
  let planToWatchCount = 0;

  for (const item of library) {
    libraryById.set(item.metaId, item);
    if (item.status === 'watching') watchingCount++;
    else if (item.status === 'completed') completedCount++;
    else if (item.status === 'plan_to_watch') planToWatchCount++;
  }

  // Contadores de episódios e filmes concluídos (apenas metadado de progresso, sem inflar minutos)
  let episodesWatched = 0;
  let moviesCompleted = 0;
  const countedIds = new Set<string>();
  const trackedMetaIds = new Set<string>();

  for (const id of watchedIds) {
    if (!id || countedIds.has(id)) continue;
    countedIds.add(id);

    const epMeta = episodeToMeta.get(id);
    if (epMeta) {
      episodesWatched++;
      trackedMetaIds.add(epMeta.id);
      continue;
    }

    const movieMeta = metaById.get(id);
    const libMovie = libraryById.get(id);
    if ((movieMeta && movieMeta.type === 'movie') || (libMovie && libMovie.type === 'movie')) {
      moviesCompleted++;
      trackedMetaIds.add(id);
      continue;
    }

    episodesWatched++;
    const parts = id.split(':');
    if (parts.length >= 2) {
      const parent = metaById.get(`${parts[0]}:${parts[1]}`);
      if (parent) trackedMetaIds.add(parent.id);
    }
  }

  for (const item of library) {
    if (item.status === 'completed' || item.status === 'watching') {
      trackedMetaIds.add(item.metaId);
    }
  }

  // Tempo real assistido e gêneros favoritos baseados EXCLUSIVAMENTE nos segundos reais reproduzidos
  const totalSeconds = Math.max(0, Math.round(watchStats?.totalSeconds || 0));
  const genreSecondsMap = new Map<string, number>();

  for (const [rawGenre, rawSec] of Object.entries(watchStats?.byGenre ?? {})) {
    const sec = Math.max(0, Math.round(Number(rawSec) || 0));
    if (sec <= 0) continue;
    const label = normalizeGenreLabel(rawGenre);
    if (!label) continue;
    genreSecondsMap.set(label, (genreSecondsMap.get(label) ?? 0) + sec);
  }

  const rankedRaw = Array.from(genreSecondsMap.entries())
    .map(([genre, watchSeconds]) => ({
      genre,
      watchSeconds,
      titleCount: 0,
    }))
    .sort((a, b) => b.watchSeconds - a.watchSeconds)
    .slice(0, 6);

  const totalWeight = rankedRaw.reduce((sum, g) => sum + g.watchSeconds, 0);
  const topGenres: GenreStat[] = rankedRaw.map((g) => ({
    ...g,
    percentage: totalWeight > 0 ? Math.round((g.watchSeconds / totalWeight) * 100) : 0,
  }));

  // Nota média apenas dos animes realmente acompanhados
  const ratings: number[] = [];
  for (const id of trackedMetaIds) {
    const r = metaById.get(id)?.imdbRating ?? libraryById.get(id)?.imdbRating;
    if (typeof r === 'number' && Number.isFinite(r) && r > 0) {
      ratings.push(r);
    }
  }
  const averageRating =
    ratings.length > 0
      ? Number((ratings.reduce((sum, r) => sum + r, 0) / ratings.length).toFixed(1))
      : null;

  const totalMinutes = Math.floor(totalSeconds / 60);

  return {
    totalSeconds,
    totalMinutes,
    totalHours: Number((totalMinutes / 60).toFixed(1)),
    episodesWatched,
    moviesCompleted,
    watchingCount,
    completedCount,
    planToWatchCount,
    averageRating,
    topGenres,
  };
}
