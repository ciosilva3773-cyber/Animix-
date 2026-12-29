import { MetaPreview } from '../types/nuvio';
import { resolveAnimeMappings } from './stremio';
import { createTimeoutSignal } from './translatePt';

export type SkipSegmentType = 'op' | 'ed' | 'recap';

export interface SkipSegment {
  type: SkipSegmentType;
  startTime: number;
  endTime: number;
  episodeLength?: number;
}

export interface EpisodeSkipSegments {
  op?: SkipSegment;
  ed?: SkipSegment;
  recap?: SkipSegment;
  source: 'aniskip' | 'meta' | 'none';
}

const skipCache = new Map<string, EpisodeSkipSegments>();

interface AniSkipApiResponse {
  found?: boolean;
  results?: Array<{
    skipType?: string;
    episodeLength?: number;
    interval?: {
      startTime?: number;
      endTime?: number;
    };
  }>;
}

function normalizeSegment(
  type: SkipSegmentType,
  start: number | undefined,
  end: number | undefined,
  episodeLength?: number,
): SkipSegment | undefined {
  if (typeof start !== 'number' || typeof end !== 'number') return undefined;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return undefined;
  const s = Math.max(0, start);
  const e = Math.max(0, end);
  if (e - s < 10) return undefined;
  if (episodeLength && episodeLength > 60 && s >= episodeLength - 2) return undefined;
  return {
    type,
    startTime: s,
    endTime: episodeLength && episodeLength > 60 ? Math.min(episodeLength, e) : e,
    episodeLength,
  };
}

function buildFromMeta(meta: MetaPreview): EpisodeSkipSegments {
  const seg = meta.skipSegments;
  if (!seg) return { source: 'none' };
  const op = seg.intro ? normalizeSegment('op', seg.intro[0], seg.intro[1]) : undefined;
  const ed = seg.outro ? normalizeSegment('ed', seg.outro[0], seg.outro[1]) : undefined;
  const recap = seg.recap ? normalizeSegment('recap', seg.recap[0], seg.recap[1]) : undefined;
  if (!op && !ed && !recap) return { source: 'none' };
  return { op, ed, recap, source: 'meta' };
}

async function queryAniSkip(
  malId: number,
  episodeNumber: number,
  episodeLengthSec: number,
): Promise<EpisodeSkipSegments | null> {
  const lenParam =
    Number.isFinite(episodeLengthSec) && episodeLengthSec > 60
      ? Math.round(episodeLengthSec)
      : 0;
  const url = `https://api.aniskip.com/v2/skip-times/${malId}/${episodeNumber}?types=op&types=ed&types=recap&episodeLength=${lenParam}`;

  const res = await fetch(url, { signal: createTimeoutSignal(6000) });
  if (res.status === 404) return null;
  if (!res.ok) return null;

  const data = (await res.json()) as AniSkipApiResponse;
  if (!data.found || !Array.isArray(data.results) || data.results.length === 0) {
    return null;
  }

  let op: SkipSegment | undefined;
  let ed: SkipSegment | undefined;
  let recap: SkipSegment | undefined;

  for (const row of data.results) {
    const start = row.interval?.startTime;
    const end = row.interval?.endTime;
    const len = typeof row.episodeLength === 'number' ? row.episodeLength : undefined;
    if (row.skipType === 'op' && !op) {
      op = normalizeSegment('op', start, end, len);
    } else if (row.skipType === 'ed' && !ed) {
      ed = normalizeSegment('ed', start, end, len);
    } else if (row.skipType === 'recap' && !recap) {
      recap = normalizeSegment('recap', start, end, len);
    }
  }

  if (!op && !ed && !recap) return null;
  return { op, ed, recap, source: 'aniskip' };
}

export async function fetchEpisodeSkipSegments(
  meta: MetaPreview,
  episodeNumber: number,
  episodeLengthSec = 0,
): Promise<EpisodeSkipSegments> {
  if (meta.type === 'movie' || !Number.isFinite(episodeNumber) || episodeNumber < 1) {
    return buildFromMeta(meta);
  }

  const normalizedEp = Math.floor(episodeNumber);
  const lengthBucket =
    episodeLengthSec > 60 ? Math.round(episodeLengthSec / 60) : 0;
  const cacheKey = `${meta.id}|${meta.idMal ?? ''}|${meta.anilistId ?? ''}|${normalizedEp}|${lengthBucket}`;

  if (skipCache.has(cacheKey)) {
    return skipCache.get(cacheKey)!;
  }

  try {
    let malId = meta.idMal && meta.idMal > 0 ? meta.idMal : undefined;
    if (!malId) {
      const mappings = await resolveAnimeMappings({
        metaId: meta.id,
        anilistId: meta.anilistId,
        idMal: meta.idMal,
        kitsuId: meta.kitsuId,
        year: meta.year,
      });
      malId = mappings?.malId;
    }

    if (malId && malId > 0) {
      // Tenta primeiro com a duração real do stream (evita drift em versões diferentes)
      let found = await queryAniSkip(malId, normalizedEp, episodeLengthSec);
      // Fallback sem restrição de duração se a fonte diferir em alguns segundos
      if (!found && episodeLengthSec > 60) {
        found = await queryAniSkip(malId, normalizedEp, 0);
      }
      if (found) {
        skipCache.set(cacheKey, found);
        return found;
      }
    }
  } catch {
    // Fallback gracioso para metadados locais
  }

  const fallback = buildFromMeta(meta);
  skipCache.set(cacheKey, fallback);
  return fallback;
}

export function getActiveSkipSegment(
  segments: EpisodeSkipSegments | null,
  currentTimeSec: number,
): SkipSegment | null {
  if (!segments) return null;
  const ordered: Array<SkipSegment | undefined> = [
    segments.recap,
    segments.op,
    segments.ed,
  ];
  for (const seg of ordered) {
    if (!seg) continue;
    // Pequena tolerância para não piscar nos últimos 1.5s do trecho
    if (currentTimeSec >= seg.startTime && currentTimeSec < seg.endTime - 1.5) {
      return seg;
    }
  }
  return null;
}

export function formatSkipTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
