import { MetaPreview } from '../types/nuvio';

export interface ArtworkEnrichmentResult {
  logo?: string;
  imdbId?: string;
  metahubPoster?: string;
  kitsuPoster?: string;
  fetchedAt: number;
}

const ARTWORK_CACHE_PREFIX = 'animix_artwork_v1:';
const ARTWORK_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ARTWORK_NEGATIVE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CONCURRENT_LOOKUPS = 4;

const memoryCache = new Map<string, ArtworkEnrichmentResult>();
const inFlight = new Map<string, Promise<ArtworkEnrichmentResult | null>>();
const pendingQueue: Array<() => void> = [];
let activeCount = 0;

const IMDB_REGEX = /\b(tt\d{6,10})\b/i;

export function extractImdbId(item: Pick<MetaPreview, 'id' | 'logo' | 'background' | 'poster'>): string | undefined {
  if (item.id && IMDB_REGEX.test(item.id)) {
    const m = item.id.match(IMDB_REGEX);
    if (m) return m[1];
  }
  const fields = [item.logo, item.background, item.poster];
  for (const raw of fields) {
    if (!raw || typeof raw !== 'string') continue;
    const m = raw.match(/metahub\.space\/[^/]+\/[^/]+\/(tt\d{6,10})/i) ?? raw.match(IMDB_REGEX);
    if (m) return m[1];
  }
  return undefined;
}

export function buildMetahubPosterUrl(imdbId: string): string {
  return `https://images.metahub.space/poster/medium/${imdbId}/img`;
}

export function buildMetahubLogoUrl(imdbId: string): string {
  return `https://images.metahub.space/logo/medium/${imdbId}/img`;
}

export function isMetahubPosterUrl(url?: string): boolean {
  return Boolean(url && /images\.metahub\.space\/poster\//i.test(url));
}

function getCacheKey(item: Pick<MetaPreview, 'id' | 'kitsuId' | 'name'>): string {
  if (item.kitsuId) return `kitsu:${item.kitsuId}`;
  if (item.id.startsWith('kitsu:')) return item.id;
  if (item.id.startsWith('tt')) return item.id;
  const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `title:${slug}`;
}

function readStored(key: string): ArtworkEnrichmentResult | null {
  const mem = memoryCache.get(key);
  if (mem) {
    const ttl = mem.logo || mem.metahubPoster ? ARTWORK_CACHE_TTL_MS : ARTWORK_NEGATIVE_TTL_MS;
    if (Date.now() - mem.fetchedAt < ttl) return mem;
  }
  try {
    const raw = window.localStorage.getItem(`${ARTWORK_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ArtworkEnrichmentResult;
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
    const ttl = parsed.logo || parsed.metahubPoster ? ARTWORK_CACHE_TTL_MS : ARTWORK_NEGATIVE_TTL_MS;
    if (Date.now() - parsed.fetchedAt >= ttl) return null;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: ArtworkEnrichmentResult): void {
  memoryCache.set(key, value);
  try {
    window.localStorage.setItem(`${ARTWORK_CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignora limite de armazenamento
  }
}

function runWithLimit<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activeCount++;
      task()
        .then(resolve)
        .catch(reject)
        .finally(() => {
          activeCount--;
          const next = pendingQueue.shift();
          if (next) next();
        });
    };
    if (activeCount < MAX_CONCURRENT_LOOKUPS) {
      execute();
    } else {
      pendingQueue.push(execute);
    }
  });
}

function createTimeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const ctrl = new AbortController();
  window.setTimeout(() => ctrl.abort(), ms);
  return ctrl.signal;
}

export function peekCachedArtwork(item: Pick<MetaPreview, 'id' | 'kitsuId' | 'name' | 'logo' | 'background' | 'poster'>): ArtworkEnrichmentResult | null {
  const existingImdb = extractImdbId(item);
  const key = getCacheKey(item);
  const stored = readStored(key);
  if (stored) {
    return existingImdb && !stored.imdbId
      ? {
          ...stored,
          imdbId: existingImdb,
          metahubPoster: buildMetahubPosterUrl(existingImdb),
          logo: stored.logo || item.logo || buildMetahubLogoUrl(existingImdb),
        }
      : stored;
  }
  if (existingImdb) {
    return {
      imdbId: existingImdb,
      metahubPoster: buildMetahubPosterUrl(existingImdb),
      logo: item.logo || buildMetahubLogoUrl(existingImdb),
      fetchedAt: Date.now(),
    };
  }
  if (item.logo) {
    return {
      logo: item.logo,
      fetchedAt: Date.now(),
    };
  }
  return null;
}

/**
 * Busca pôster oficial com título/logo integrado (Metahub) e logo transparente oficial (Fanart.tv / Metahub)
 * via addon Anime Kitsu e Cinemeta, com cache persistente e controle de concorrência.
 */
export function resolveOfficialArtwork(item: MetaPreview): Promise<ArtworkEnrichmentResult | null> {
  const existingImdb = extractImdbId(item);
  const key = getCacheKey(item);
  const stored = readStored(key);

  if (stored && (stored.metahubPoster || stored.logo)) {
    return Promise.resolve(
      existingImdb && !stored.imdbId
        ? {
            ...stored,
            imdbId: existingImdb,
            metahubPoster: buildMetahubPosterUrl(existingImdb),
            logo: stored.logo || item.logo || buildMetahubLogoUrl(existingImdb),
          }
        : stored,
    );
  }
  if (existingImdb && item.logo) {
    const result: ArtworkEnrichmentResult = {
      imdbId: existingImdb,
      metahubPoster: buildMetahubPosterUrl(existingImdb),
      logo: item.logo,
      fetchedAt: Date.now(),
    };
    writeStored(key, result);
    return Promise.resolve(result);
  }

  // Se já temos logo oficial e não temos kitsuId, não precisa buscar toda hora em search
  if (item.logo && !item.kitsuId && !item.id.startsWith('kitsu:')) {
    return Promise.resolve({
      logo: item.logo,
      fetchedAt: Date.now(),
    });
  }

  const running = inFlight.get(key);
  if (running) return running;

  const task = runWithLimit(async (): Promise<ArtworkEnrichmentResult | null> => {
    let foundImdb = existingImdb;
    let foundLogo = item.logo;
    let foundKitsuPoster: string | undefined;

    const kitsuId = item.kitsuId || (item.id.startsWith('kitsu:') ? item.id.slice(6) : undefined);

    try {
      if (kitsuId) {
        const res = await fetch(
          `https://anime-kitsu.strem.fun/meta/anime/kitsu:${encodeURIComponent(kitsuId)}.json`,
          { signal: createTimeoutSignal(6000) },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            meta?: { imdb_id?: string; logo?: string; poster?: string; background?: string };
          };
          const meta = data.meta;
          if (meta) {
            if (!foundImdb && typeof meta.imdb_id === 'string' && IMDB_REGEX.test(meta.imdb_id)) {
              foundImdb = meta.imdb_id;
            }
            if (!foundImdb && typeof meta.logo === 'string') {
              const m = meta.logo.match(/metahub\.space\/[^/]+\/[^/]+\/(tt\d{6,10})/i);
              if (m) foundImdb = m[1];
            }
            if (!foundLogo && typeof meta.logo === 'string' && meta.logo.trim()) {
              foundLogo = meta.logo.trim();
            }
            if (typeof meta.poster === 'string' && meta.poster.trim()) {
              foundKitsuPoster = meta.poster.trim();
            }
          }
        }
      } else {
        const queryTitle = (item.altTitles?.[0] || item.name || '').trim();
        if (queryTitle.length >= 2) {
          const catType = item.type === 'movie' ? 'movie' : 'series';
          const [kitsuRes, cinemetaRes] = await Promise.allSettled([
            fetch(
              `https://anime-kitsu.strem.fun/catalog/anime/kitsu-anime-list/search=${encodeURIComponent(queryTitle)}.json`,
              { signal: createTimeoutSignal(5500) },
            ).then((r) => (r.ok ? r.json() : null)),
            fetch(
              `https://v3-cinemeta.strem.io/catalog/${catType}/top/search=${encodeURIComponent(queryTitle)}.json`,
              { signal: createTimeoutSignal(5500) },
            ).then((r) => (r.ok ? r.json() : null)),
          ]);

          if (kitsuRes.status === 'fulfilled' && kitsuRes.value) {
            const first = (kitsuRes.value as { metas?: Array<{ logo?: string; poster?: string; id?: string }> }).metas?.[0];
            if (first?.logo && !foundLogo) foundLogo = first.logo;
            if (first?.logo && !foundImdb) {
              const m = first.logo.match(/metahub\.space\/[^/]+\/[^/]+\/(tt\d{6,10})/i);
              if (m) foundImdb = m[1];
            }
          }
          if (cinemetaRes.status === 'fulfilled' && cinemetaRes.value && !foundImdb) {
            const metas = (cinemetaRes.value as { metas?: Array<{ id?: string; name?: string; poster?: string }> }).metas ?? [];
            const targetNorm = queryTitle.toLowerCase().replace(/[^a-z0-9]+/g, '');
            const matched =
              metas.find((m) => (m.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === targetNorm) ??
              metas.find((m) => {
                const nm = (m.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
                return nm && targetNorm && (nm.includes(targetNorm) || targetNorm.includes(nm));
              });
            if (matched?.id && IMDB_REGEX.test(matched.id)) {
              foundImdb = matched.id;
            }
          }
        }
      }
    } catch {
      // ignora erro individual de enriquecimento
    }

    const result: ArtworkEnrichmentResult = {
      imdbId: foundImdb,
      metahubPoster: foundImdb ? buildMetahubPosterUrl(foundImdb) : undefined,
      logo: foundLogo || (foundImdb ? buildMetahubLogoUrl(foundImdb) : undefined),
      kitsuPoster: foundKitsuPoster,
      fetchedAt: Date.now(),
    };

    writeStored(key, result);
    return result;
  }).finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, task);
  return task;
}
