import {
  EpisodeVideo,
  InstalledAddon,
  MediaType,
  MetaPreview,
  StreamItem,
  StremioManifest,
  SubtitleTrack,
} from '../types/nuvio';
import {
  cleanSourceMetaText,
  createTimeoutSignal,
  getCachedPt,
  translateBatchToPtBr,
} from './translatePt';
import {
  FORMAT_PT_MAP,
  GENRE_PT_MAP,
  localizeAnimeDisplayTitle,
  resolveHighResCoverUrl,
  stripSeasonSuffix,
  unifyAnimeSeriesList,
} from './xperienceAnime';
import { classifyAnimeAgeRating } from '../utils/ageRating';
import { formatSubtitleLang, isPortugueseSubLang } from '../utils/subtitles';
import { isStreamDubbedInPortuguese, registerDubbedAnime } from '../utils/animeAudio';
import {
  FilteredStreamsResult,
  addonSupportsVideoId,
  buildEpisodeStreamTargetIds,
  filterAndRankStreamsForEpisode,
  getAddonStreamTimeoutMs,
  selectStreamsForAutoPlay,
  shouldReplaceStreamCacheEntry,
} from '../utils/streamMatcher';

export function normalizeManifestUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('Informe a URL do addon.');
  if (trimmed.startsWith('stremio://')) {
    trimmed = 'https://' + trimmed.slice('stremio://'.length);
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = 'https://' + trimmed;
  }
  const url = new URL(trimmed);
  if (!url.pathname.endsWith('/manifest.json')) {
    url.pathname = url.pathname.replace(/\/$/, '') + '/manifest.json';
  }
  return url.toString();
}

export function addonBaseUrl(manifestUrl: string): string {
  return manifestUrl.replace(/\/manifest\.json(\?.*)?$/i, '').replace(/\/$/, '');
}

export async function fetchAddonManifest(rawUrl: string): Promise<{ url: string; manifest: StremioManifest }> {
  const url = normalizeManifestUrl(rawUrl);
  const res = await fetch(url, { signal: createTimeoutSignal(9000) });
  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status} ao verificar o manifest do addon.`);
  }
  const data = (await res.json()) as Partial<StremioManifest>;
  if (!data.id || !data.name || !data.version || !Array.isArray(data.resources)) {
    throw new Error('Formato de manifest Stremio inválido.');
  }
  return {
    url,
    manifest: {
      id: data.id,
      name: data.name,
      version: data.version,
      description: data.description,
      logo: data.logo,
      resources: data.resources,
      types: Array.isArray(data.types) ? data.types : ['movie', 'series'],
      catalogs: Array.isArray(data.catalogs) ? data.catalogs : [],
      idPrefixes: Array.isArray(data.idPrefixes) ? data.idPrefixes : undefined,
      behaviorHints: data.behaviorHints,
    },
  };
}

function mapRawMetaToPreview(raw: Record<string, unknown>, addonId: string): MetaPreview | null {
  const id = typeof raw.id === 'string' ? raw.id : null;
  const rawName = typeof raw.name === 'string' ? raw.name : null;
  if (!id || !rawName) return null;

  const rawAnimeType = typeof raw.animeType === 'string' ? raw.animeType.trim().toUpperCase() : '';
  const type: MediaType =
    raw.type === 'movie' || rawAnimeType === 'MOVIE' ? 'movie' : 'series';
  const localizedName = localizeAnimeDisplayTitle(rawName);
  const name = type === 'series' ? stripSeasonSuffix(localizedName) : localizedName;
  const rawAliases = Array.isArray(raw.aliases)
    ? raw.aliases.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
    : [];
  const altTitles = Array.from(
    new Set([rawName, localizedName, ...rawAliases].filter((t) => t !== name)),
  );

  const rawRating = raw.imdbRating ? parseFloat(String(raw.imdbRating)) : undefined;
  const rawYear = raw.releaseInfo ? String(raw.releaseInfo).slice(0, 4) : raw.year ? String(raw.year) : '';
  const rawGenres = Array.isArray(raw.genres)
    ? raw.genres.filter((g): g is string => typeof g === 'string')
    : Array.isArray(raw.genre)
      ? raw.genre.filter((g): g is string => typeof g === 'string')
      : [];
  const genres = rawGenres.map((g) => GENRE_PT_MAP[g] ?? g);
  const rawDesc = typeof raw.description === 'string' ? cleanSourceMetaText(raw.description) : '';
  const description = (rawDesc ? getCachedPt(rawDesc) : undefined) || rawDesc;

  const kitsuId =
    typeof raw.kitsu_id === 'string' || typeof raw.kitsu_id === 'number'
      ? String(raw.kitsu_id)
      : id.startsWith('kitsu:')
        ? id.slice('kitsu:'.length)
        : undefined;

  const formatLabel = rawAnimeType
    ? FORMAT_PT_MAP[rawAnimeType] ?? rawAnimeType
    : type === 'movie'
      ? 'FILME'
      : 'ANIME';

  const posterUrl = typeof raw.poster === 'string' ? raw.poster : undefined;
  return {
    id,
    type,
    name,
    altTitles: altTitles.length > 0 ? altTitles : undefined,
    year: rawYear,
    poster: posterUrl,
    posterHd: resolveHighResCoverUrl(posterUrl),
    background: typeof raw.background === 'string' ? raw.background : undefined,
    logo: typeof raw.logo === 'string' ? raw.logo : undefined,
    description,
    genres,
    runtime: typeof raw.runtime === 'string' ? raw.runtime : undefined,
    formatLabel,
    badges: [formatLabel],
    imdbRating: rawRating && !Number.isNaN(rawRating) ? rawRating : undefined,
    ratings: rawRating && !Number.isNaN(rawRating) ? { imdb: rawRating } : undefined,
    certification: classifyAnimeAgeRating({
      certification:
        typeof raw.certification === 'string'
          ? raw.certification
          : typeof raw.ageRating === 'string'
            ? raw.ageRating
            : undefined,
      genres: rawGenres,
    }),
    country: typeof raw.country === 'string' ? raw.country : undefined,
    language: typeof raw.language === 'string' ? raw.language : undefined,
    status: typeof raw.status === 'string' ? raw.status : undefined,
    addonId,
    kitsuId,
    videos: Array.isArray(raw.videos)
      ? raw.videos
          .map((v: Record<string, unknown>) => ({
            id: String(v.id ?? ''),
            season: Number(v.season ?? 1),
            episode: Number(v.episode ?? v.number ?? 1),
            title: String(v.title ?? v.name ?? `Episódio ${v.episode ?? 1}`),
            overview: typeof v.overview === 'string' ? cleanSourceMetaText(v.overview) : '',
            released: typeof v.released === 'string' ? v.released.slice(0, 10) : '',
            thumbnail: typeof v.thumbnail === 'string' ? v.thumbnail : undefined,
          }))
          .filter((ep) => ep.id && ep.season > 0)
      : undefined,
  };
}

export async function fetchAddonCatalog(
  addon: InstalledAddon,
  type: string,
  catalogId: string,
  searchQuery?: string,
  genre?: string,
  skip?: number,
): Promise<MetaPreview[]> {
  const base = addonBaseUrl(addon.url);
  const extras: string[] = [];
  if (searchQuery) extras.push(`search=${encodeURIComponent(searchQuery)}`);
  if (genre) extras.push(`genre=${encodeURIComponent(genre)}`);
  if (typeof skip === 'number' && skip > 0) extras.push(`skip=${Math.floor(skip)}`);
  const suffix = extras.length > 0 ? `/${extras.join('&')}.json` : '.json';
  const endpoint = `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${suffix}`;

  const res = await fetch(endpoint, { signal: createTimeoutSignal(11000) });
  if (!res.ok) throw new Error(`Catalog HTTP ${res.status}`);
  const data = (await res.json()) as { metas?: Array<Record<string, unknown>> };
  if (!Array.isArray(data.metas)) return [];
  const parsed = data.metas
    .map((raw) => mapRawMetaToPreview(raw, addon.id))
    .filter((item): item is MetaPreview => item !== null);
  return unifyAnimeSeriesList(parsed);
}

const STREMIO_CATALOG_CACHE_PREFIX = 'animix_stremio_cat_v1:';
const STREMIO_CATALOG_TTL_MS = 15 * 60 * 1000;

export function readCachedAddonCatalog(cacheKey: string): { ts: number; items: MetaPreview[] } | null {
  try {
    const raw = window.localStorage.getItem(`${STREMIO_CATALOG_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; items?: MetaPreview[] };
    if (!Array.isArray(parsed.items)) return null;
    return { ts: Number(parsed.ts || 0), items: parsed.items };
  } catch {
    return null;
  }
}

function writeCachedAddonCatalog(cacheKey: string, items: MetaPreview[]): void {
  try {
    const compact = items.slice(0, 80).map((m) => ({
      ...m,
      description: m.description ? m.description.slice(0, 220) : '',
      videos: undefined,
    }));
    window.localStorage.setItem(
      `${STREMIO_CATALOG_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), items: compact }),
    );
  } catch {
    // ignora limite de armazenamento
  }
}

export async function fetchAddonCatalogCached(
  addon: InstalledAddon,
  type: string,
  catalogId: string,
  options?: { genre?: string; limit?: number; force?: boolean; ttlMs?: number; skip?: number },
): Promise<MetaPreview[]> {
  const genre = options?.genre?.trim() || '';
  const skip = typeof options?.skip === 'number' && options.skip > 0 ? Math.floor(options.skip) : 0;
  const limit = options?.limit ?? 100;
  const ttlMs = options?.ttlMs ?? STREMIO_CATALOG_TTL_MS;
  const cacheKey = `${addon.id}:${type}:${catalogId}:${genre || 'all'}${skip > 0 ? `:skip=${skip}` : ''}`;

  const cached = skip === 0 ? readCachedAddonCatalog(cacheKey) : null;
  if (!options?.force && cached && cached.items.length > 0 && Date.now() - cached.ts < ttlMs) {
    return cached.items.slice(0, limit);
  }

  try {
    const fresh = await fetchAddonCatalog(
      addon,
      type,
      catalogId,
      undefined,
      genre || undefined,
      skip,
    );
    if (fresh.length > 0) {
      if (skip === 0) {
        writeCachedAddonCatalog(cacheKey, fresh);
      }
      return fresh.slice(0, limit);
    }
    return cached?.items.slice(0, limit) ?? [];
  } catch (err) {
    if (cached && cached.items.length > 0) {
      return cached.items.slice(0, limit);
    }
    throw err;
  }
}

export async function fetchAddonMeta(
  addon: InstalledAddon,
  type: MediaType,
  id: string,
): Promise<MetaPreview | null> {
  const base = addonBaseUrl(addon.url);
  const endpoint = `${base}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
  const res = await fetch(endpoint, { signal: createTimeoutSignal(8000) });
  if (!res.ok) return null;
  const data = (await res.json()) as { meta?: Record<string, unknown> };
  if (!data.meta) return null;
  const parsed = mapRawMetaToPreview(data.meta, addon.id);
  if (!parsed) return null;

  try {
    const texts: string[] = [parsed.description];
    const videosToTranslate = (parsed.videos ?? []).slice(0, 120);
    videosToTranslate.forEach((v) => {
      texts.push(v.title, v.overview || parsed.description);
    });
    const translated = await translateBatchToPtBr(texts);
    let idx = 0;
    if (translated[idx]) parsed.description = translated[idx];
    idx++;
    videosToTranslate.forEach((v) => {
      const tTitle = translated[idx++];
      const tOverview = translated[idx++];
      if (tTitle) v.title = tTitle;
      if (tOverview) v.overview = tOverview;
    });
  } catch {
    // mantém texto original caso falhe a tradução
  }

  return parsed;
}

function detectQuality(text: string): StreamItem['quality'] {
  if (/2160p|4k|uhd/i.test(text)) return '4K';
  if (/1080p|fhd/i.test(text)) return '1080p';
  if (/720p/i.test(text)) return '720p';
  if (/480p|sd/i.test(text)) return 'SD';
  return 'HD';
}

export interface AddonStreamFetchOutcome {
  addonId: string;
  addonName: string;
  videoId: string;
  streams: StreamItem[];
  failed: boolean;
}

const inFlightAddonStreamFetches = new Map<string, Promise<AddonStreamFetchOutcome>>();

function fetchAddonStreamOutcome(
  addon: InstalledAddon,
  type: MediaType,
  videoId: string,
  forceRefresh = false,
): Promise<AddonStreamFetchOutcome> {
  const inflightKey = `${addon.id}::${type}::${videoId}`;
  if (!forceRefresh) {
    const existing = inFlightAddonStreamFetches.get(inflightKey);
    if (existing) return existing;
  }

  const base = addonBaseUrl(addon.url);
  const endpoint = `${base}/stream/${encodeURIComponent(type)}/${encodeURIComponent(videoId)}.json`;
  const timeoutMs = getAddonStreamTimeoutMs(addon.id);

  let promise: Promise<AddonStreamFetchOutcome> | undefined;
  promise = (async (): Promise<AddonStreamFetchOutcome> => {
    try {
      const res = await fetch(endpoint, { signal: createTimeoutSignal(timeoutMs) });
      if (!res.ok) {
        return {
          addonId: addon.id,
          addonName: addon.manifest.name,
          videoId,
          streams: [],
          failed: res.status !== 404,
        };
      }
      const data = (await res.json()) as { streams?: Array<Record<string, unknown>> };
      if (!Array.isArray(data.streams)) {
        return { addonId: addon.id, addonName: addon.manifest.name, videoId, streams: [], failed: false };
      }
      const streams = data.streams.map((s, idx) => {
        const title = String(s.name ?? s.title ?? addon.manifest.name);
        const subtitle = String(s.description ?? s.title ?? '').replace(/\n/g, ' · ');
        const combined = `${title} ${subtitle}`;
        const url = typeof s.url === 'string' ? s.url : undefined;
        const infoHash = typeof s.infoHash === 'string' ? s.infoHash : undefined;
        const externalUrl = typeof s.externalUrl === 'string' ? s.externalUrl : undefined;
        return {
          id: `${addon.id}:${idx}:${videoId}`,
          addonId: addon.id,
          addonName: addon.manifest.name,
          title,
          subtitle,
          url,
          infoHash,
          externalUrl,
          quality: detectQuality(combined),
          hdr: /dv|dolby vision/i.test(combined) ? 'DV' : /hdr/i.test(combined) ? 'HDR' : undefined,
          codec: /hevc|x265|h\.?265/i.test(combined) ? 'HEVC' : /av1/i.test(combined) ? 'AV1' : /x264|h\.?264/i.test(combined) ? 'H.264' : undefined,
          isDirectPlayable: Boolean(url && !infoHash),
        } satisfies StreamItem;
      });
      return {
        addonId: addon.id,
        addonName: addon.manifest.name,
        videoId,
        streams,
        failed: false,
      };
    } catch {
      return {
        addonId: addon.id,
        addonName: addon.manifest.name,
        videoId,
        streams: [],
        failed: true,
      };
    } finally {
      if (promise && inFlightAddonStreamFetches.get(inflightKey) === promise) {
        inFlightAddonStreamFetches.delete(inflightKey);
      }
    }
  })();

  if (!forceRefresh) {
    inFlightAddonStreamFetches.set(inflightKey, promise);
  }
  return promise;
}

export async function fetchAddonStreams(
  addons: InstalledAddon[],
  type: MediaType,
  videoId: string,
): Promise<StreamItem[]> {
  const streamAddons = addons.filter(
    (a) => a.enabled && addonSupportsVideoId(a, type, videoId),
  );

  const results = await Promise.all(
    streamAddons.map((addon) => fetchAddonStreamOutcome(addon, type, videoId)),
  );

  return results.flatMap((r) => r.streams);
}

export async function fetchAddonSubtitles(
  addons: InstalledAddon[],
  type: MediaType,
  videoId: string,
): Promise<SubtitleTrack[]> {
  const subAddons = addons.filter((a) => {
    if (!a.enabled) return false;
    return a.manifest.resources.some((r) =>
      typeof r === 'string' ? r === 'subtitles' : r.name === 'subtitles',
    );
  });

  const results = await Promise.allSettled(
    subAddons.map(async (addon) => {
      const base = addonBaseUrl(addon.url);
      const endpoint = `${base}/subtitles/${encodeURIComponent(type)}/${encodeURIComponent(videoId)}.json`;
      const res = await fetch(endpoint, { signal: createTimeoutSignal(6000) });
      if (!res.ok) return [] as SubtitleTrack[];
      const data = (await res.json()) as { subtitles?: Array<Record<string, unknown>> };
      if (!Array.isArray(data.subtitles)) return [];
      return data.subtitles
        .filter((s) => typeof s.url === 'string')
        .slice(0, 18)
        .map((s, idx) => {
          const lang = String(s.lang ?? 'und');
          const labelName = formatSubtitleLang(lang);
          return {
            id: `${addon.id}-sub-${videoId}-${idx}`,
            lang,
            label: `${labelName} · ${addon.manifest.name}`,
            url: String(s.url),
          } satisfies SubtitleTrack;
        });
    }),
  );

  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

export async function resolveSubtitlesForAnime(
  addons: InstalledAddon[],
  meta: MetaPreview,
  episode?: EpisodeVideo,
): Promise<SubtitleTrack[]> {
  const season = episode?.season ?? 1;
  const episodeNum = episode?.episode ?? 1;
  const isSeries = meta.type === 'series';

  const seasonInfo =
    isSeries && season > 1 ? meta.seasonsInfo?.find((s) => s.season === season) : undefined;
  const targetIds: string[] = [];
  const [imdbId, rootMappings, seasonMappings] = await Promise.all([
    resolveImdbIdForAnime(meta.name, meta.type, meta.altTitles, {
      anilistId: meta.anilistId,
      idMal: meta.idMal,
      kitsuId: meta.kitsuId,
      year: meta.year,
      metaId: meta.id,
    }),
    resolveAnimeMappings({
      anilistId: meta.anilistId,
      idMal: meta.idMal,
      kitsuId: meta.kitsuId,
      year: meta.year,
      metaId: meta.id,
    }),
    seasonInfo?.anilistId && seasonInfo.anilistId !== meta.anilistId
      ? resolveAnimeMappings({
          anilistId: seasonInfo.anilistId,
          year: seasonInfo.year,
          metaId: `anilist:${seasonInfo.anilistId}`,
        })
      : Promise.resolve(null),
  ]);
  if (imdbId) {
    targetIds.push(isSeries ? `${imdbId}:${season}:${episodeNum}` : imdbId);
  }
  if (episode?.id && (!imdbId || !episode.id.startsWith('tt') || episode.id.startsWith(imdbId))) {
    targetIds.push(episode.id);
  }
  if (isSeries && season > 1 && seasonMappings?.kitsuId) {
    targetIds.push(`kitsu:${seasonMappings.kitsuId}:${episodeNum}`);
  } else if (meta.kitsuId && (!isSeries || season <= 1)) {
    targetIds.push(isSeries ? `kitsu:${meta.kitsuId}:${episodeNum}` : `kitsu:${meta.kitsuId}`);
  } else if (isSeries && season > 1 && rootMappings?.kitsuId && episode?.absoluteEpisode && episode.absoluteEpisode > episodeNum) {
    targetIds.push(`kitsu:${rootMappings.kitsuId}:${episode.absoluteEpisode}`);
  }
  if ((!isSeries || season <= 1) && (!imdbId || !meta.id.startsWith('tt') || meta.id === imdbId)) {
    targetIds.push(meta.id);
  }

  const uniqueIds = Array.from(new Set(targetIds.filter(Boolean)));
  const hasOpenSubtitles = addons.some(
    (a) => a.enabled && a.url.includes('opensubtitles-v3.strem.io'),
  );

  const subtitleAddons: InstalledAddon[] = hasOpenSubtitles
    ? addons
    : [
        ...addons,
        {
          id: 'org.stremio.opensubtitlesv3',
          url: 'https://opensubtitles-v3.strem.io/manifest.json',
          enabled: true,
          installedAt: 0,
          manifest: {
            id: 'org.stremio.opensubtitlesv3',
            name: 'OpenSubtitles v3',
            version: '1.0.0',
            resources: ['subtitles'],
            types: ['movie', 'series'],
          },
        },
      ];

  const batches = await Promise.allSettled(
    uniqueIds.slice(0, 3).map((tid) => fetchAddonSubtitles(subtitleAddons, meta.type, tid)),
  );

  const seenUrls = new Set<string>();
  const tracks: SubtitleTrack[] = [];
  batches.forEach((res) => {
    if (res.status !== 'fulfilled') return;
    res.value.forEach((tr) => {
      if (!tr.url || seenUrls.has(tr.url)) return;
      seenUrls.add(tr.url);
      tracks.push(tr);
    });
  });

  tracks.sort((a, b) => {
    const rank = (lang: string) => {
      const l = lang.toLowerCase();
      if (isPortugueseSubLang(l)) return l === 'pob' || l === 'pt-br' ? 0 : 1;
      if (l === 'eng' || l === 'en') return 2;
      if (l === 'spa' || l === 'es' || l === 'lat') return 3;
      return 4;
    };
    return rank(a.lang) - rank(b.lang);
  });

  return tracks;
}

export const fetchStreamsFromAddons = fetchAddonStreams;

const imdbIdCache = new Map<string, string | null>();
const animeMappingsCache = new Map<string, AniZipMappings | null>();

interface AnimeLookupHints {
  anilistId?: number;
  idMal?: number;
  kitsuId?: string | number;
  year?: string;
  metaId?: string;
}

interface AniZipMappings {
  imdbId?: string;
  kitsuId?: number;
  malId?: number;
  anilistId?: number;
  type?: string;
}

// Padrões explícitos de obras não-anime (live-action, dorama, novela, documentário, paródias Lego etc.)
const NON_ANIME_TITLE_RE =
  /\b(live[\s._-]*action|dorama|k[\s._-]*drama|j[\s._-]*drama|c[\s._-]*drama|telenovela|novela|reality[\s._-]*show|talk[\s._-]*show|document[aá]rio|documentary|making[\s._-]*of|behind[\s._-]*the[\s._-]*scenes|stage[\s._-]*play|musical|concert|show[\s._-]*ao[\s._-]*vivo|podcast)\b/i;

const NON_MAIN_ANIME_SEARCH_RE =
  /\b(live[\s._-]*on[\s._-]*stage|stage[\s._-]*play|mini[\s._-]*anime|bonus\s+content|picture\s+drama|abridged|reaction|minecraft|special\s+preview|fan\s+wai\s+pian|tebie\s+pian|zhaoxiangguan\s+de\s+richang|tribute|parody)\b/i;

const ANIME_GENRE_RE = /^(anime|animation|anima[cç][aã]o)$/i;
const ANIME_ID_PREFIX_RE = /^(anilist|kitsu|mal|anidb):/i;

function normalizeTitleForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanAnimeBaseTitle(raw: string): string {
  return raw
    .replace(/\s*(\(tv\)|\(movie\)|season\s*\d+|temporada\s*\d+|2nd season|3rd season|part\s*\d+|cour\s*\d+).*$/i, '')
    .replace(/:\s*parte\s*\d+.*$/i, '')
    .trim();
}

function extractNumericIdFromMeta(metaId?: string, prefix?: string): number | undefined {
  if (!metaId || !prefix) return undefined;
  const re = new RegExp(`^${prefix}:(\\d+)`, 'i');
  const match = metaId.match(re);
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function isAnimeGenreList(genres?: string[]): boolean {
  if (!Array.isArray(genres) || genres.length === 0) return false;
  return genres.some((g) => ANIME_GENRE_RE.test(g.trim()));
}

function isExcludedByNonAnimeTitle(candidateTitle: string, targetTitle: string): boolean {
  if (NON_ANIME_TITLE_RE.test(candidateTitle) && !NON_ANIME_TITLE_RE.test(targetTitle)) {
    return true;
  }
  if (/\blego\b/i.test(candidateTitle) && !/\blego\b/i.test(targetTitle)) {
    return true;
  }
  return false;
}

const FRANCHISE_SUBTITLES = [
  'bakemonogatari',
  'nisemonogatari',
  'nekomonogatari',
  'kabukimonogatari',
  'hanamonogatari',
  'otorimonogatari',
  'onimonogatari',
  'koimonogatari',
  'tsukimonogatari',
  'koyomimonogatari',
  'kizumonogatari',
  'zoku owarimonogatari',
  'owarimonogatari',
  'off monster',
  'off & monster',
  'shippuden',
  'boruto',
  'daima',
  'dragon ball gt',
  'dragon ball super',
  'dragon ball z',
  'thousand year blood war',
  'sennen kessen',
];

const PROVIDER_OR_META_WORD_RE =
  /^(fenixflix|redeflix|mikazuki|torrentio|comet|mediafusion|m3umux|natsu|lupin|dublado|legendado|dual|audio|portugues|japanese|english|1080p|720p|480p|2160p|4k|hd|sd|mkv|mp4|hevc|x264|x265|h264|h265)$/i;

function extractStreamDeclaredSeriesTitle(stream: StreamItem): string | null {
  const candidates = [stream.subtitle, stream.title].filter(Boolean);
  for (const raw of candidates) {
    // Ex.: "🐦‍🔥 Monogatari Series: Off & Monster Season · ⏸️ T01 EP01 · ..."
    const parts = raw.split(/\s*[·\n|]+\s*/).map((p) => p.trim()).filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (/^(?:⏸️\s*)?(?:[st]\s*\d+|ep\.?\s*\d+|temporada\s*\d+|season\s*\d+)\b/i.test(part)) {
        if (i > 0) {
          const prev = parts[i - 1]
            .replace(/[^\p{L}\p{N}\s:&'-]/gu, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const tokens = prev.split(' ').filter((w) => w.length >= 2 && !PROVIDER_OR_META_WORD_RE.test(w));
          if (tokens.length > 0 && prev.length >= 4) {
            return prev;
          }
        }
        break;
      }
    }
  }
  return null;
}

export function isNonAnimeStream(stream: StreamItem, meta: MetaPreview): boolean {
  const combined = `${stream.title} ${stream.subtitle} ${stream.url ?? ''}`;
  const target = `${meta.name} ${(meta.altTitles ?? []).join(' ')}`;
  if (NON_ANIME_TITLE_RE.test(combined) && !NON_ANIME_TITLE_RE.test(target)) {
    return true;
  }
  if (/\blego\b/i.test(combined) && !/\blego\b/i.test(target)) {
    return true;
  }
  // Evita retornar streams explicitamente identificados como remake live-action da Netflix/HBO/etc.
  if (
    /\b(netflix|hbo|disney\+?)\s+(live[\s._-]*action|remake|s[eé]rie\s+real)\b/i.test(combined) &&
    !NON_ANIME_TITLE_RE.test(target)
  ) {
    return true;
  }

  // Rejeita streams de outro título dentro da mesma franquia (ex.: Bakemonogatari / Tsukimonogatari / Off & Monster quando o usuário abriu Owarimonogatari)
  const normCombined = normalizeTitleForMatch(combined);
  const normTarget = normalizeTitleForMatch(target);
  for (const sub of FRANCHISE_SUBTITLES) {
    const normSub = normalizeTitleForMatch(sub);
    if (normCombined.includes(normSub) && !normTarget.includes(normSub)) {
      return true;
    }
  }

  // Rejeita streams que declaram explicitamente outro nome de série sem nenhuma palavra em comum com a obra
  const declaredTitle = extractStreamDeclaredSeriesTitle(stream);
  if (declaredTitle) {
    const normDeclared = normalizeTitleForMatch(declaredTitle);
    const declaredWords = normDeclared.split(' ').filter((w) => w.length >= 3);
    const targetWords = new Set(normTarget.split(' ').filter((w) => w.length >= 3));
    if (
      declaredWords.length > 0 &&
      targetWords.size > 0 &&
      !declaredWords.some((w) => targetWords.has(w))
    ) {
      return true;
    }
  }

  return false;
}

function isAnimeCatalogResult(item: MetaPreview, catalogType?: string, addonId?: string): boolean {
  if (isExcludedByNonAnimeTitle(item.name, '')) return false;
  if (catalogType === 'anime' || addonId === 'community.anime.kitsu') return true;
  if (ANIME_ID_PREFIX_RE.test(item.id)) return true;
  if (isAnimeGenreList(item.genres)) return true;
  return false;
}

export async function resolveAnimeMappings(hints?: AnimeLookupHints): Promise<AniZipMappings | null> {
  if (!hints) return null;

  const anilistId = hints.anilistId ?? extractNumericIdFromMeta(hints.metaId, 'anilist');
  const malId = hints.idMal ?? extractNumericIdFromMeta(hints.metaId, 'mal');
  const rawKitsu = hints.kitsuId ?? extractNumericIdFromMeta(hints.metaId, 'kitsu');
  const kitsuId = rawKitsu !== undefined && /^\d+$/.test(String(rawKitsu)) ? Number(rawKitsu) : undefined;
  const imdbId = hints.metaId && /^tt\d+$/i.test(hints.metaId) ? hints.metaId : undefined;

  const queryParam = anilistId
    ? `anilist_id=${anilistId}`
    : malId
      ? `mal_id=${malId}`
      : kitsuId
        ? `kitsu_id=${kitsuId}`
        : imdbId
          ? `imdb_id=${imdbId}`
          : null;

  if (!queryParam) return null;
  if (animeMappingsCache.has(queryParam)) {
    return animeMappingsCache.get(queryParam)!;
  }

  try {
    const res = await fetch(`https://api.ani.zip/mappings?${queryParam}`, {
      signal: createTimeoutSignal(4500),
    });
    if (!res.ok) {
      animeMappingsCache.set(queryParam, null);
      return null;
    }
    const data = (await res.json()) as {
      mappings?: {
        imdb_id?: string | null;
        kitsu_id?: number | string | null;
        mal_id?: number | string | null;
        anilist_id?: number | string | null;
        type?: string | null;
      };
    };
    const m = data.mappings;
    if (!m) {
      animeMappingsCache.set(queryParam, null);
      return null;
    }
    const result: AniZipMappings = {
      imdbId: typeof m.imdb_id === 'string' && m.imdb_id.startsWith('tt') ? m.imdb_id : undefined,
      kitsuId: Number(m.kitsu_id) > 0 ? Number(m.kitsu_id) : undefined,
      malId: Number(m.mal_id) > 0 ? Number(m.mal_id) : undefined,
      anilistId: Number(m.anilist_id) > 0 ? Number(m.anilist_id) : undefined,
      type: typeof m.type === 'string' ? m.type.toUpperCase() : undefined,
    };
    animeMappingsCache.set(queryParam, result);
    return result;
  } catch {
    return null;
  }
}

export async function resolveImdbIdForAnime(
  title: string,
  type: MediaType,
  altTitles?: string[],
  hints?: AnimeLookupHints,
): Promise<string | null> {
  const hintKey = hints
    ? `${hints.anilistId ?? ''}|${hints.idMal ?? ''}|${hints.kitsuId ?? ''}|${hints.year ?? ''}`
    : '';
  const cacheKey = `${type}:${title.toLowerCase().trim()}:${hintKey}`;
  if (imdbIdCache.has(cacheKey)) {
    return imdbIdCache.get(cacheKey)!;
  }

  // 1. Fonte prioritária 100% anime: AniZip (nunca retorna remakes live-action)
  const mappings = await resolveAnimeMappings(hints);
  if (mappings?.imdbId) {
    imdbIdCache.set(cacheKey, mappings.imdbId);
    return mappings.imdbId;
  }

  // 2. Fallback no Cinemeta com validação rigorosa de gênero Animation/Anime
  const candidates = [
    cleanAnimeBaseTitle(title),
    ...(altTitles ?? []).map(cleanAnimeBaseTitle),
  ].filter(Boolean);

  const uniqueCandidates = Array.from(new Set(candidates)).slice(0, 3);
  const normalizedTargets = new Set(uniqueCandidates.map(normalizeTitleForMatch).filter(Boolean));
  const targetYear = hints?.year ? parseInt(String(hints.year).slice(0, 4), 10) : NaN;
  const catType = type === 'movie' ? 'movie' : 'series';

  for (const name of uniqueCandidates) {
    try {
      const endpoint = `https://v3-cinemeta.strem.io/catalog/${catType}/top/search=${encodeURIComponent(name)}.json`;
      const res = await fetch(endpoint, { signal: createTimeoutSignal(5000) });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        metas?: Array<{ id?: string; name?: string; releaseInfo?: string; year?: string | number }>;
      };
      const rawMetas = (data.metas ?? [])
        .filter((m): m is { id: string; name: string; releaseInfo?: string; year?: string | number } =>
          Boolean(m.id?.startsWith('tt') && m.name && !isExcludedByNonAnimeTitle(m.name, title)),
        )
        .slice(0, 8);

      if (rawMetas.length === 0) continue;

      // Consulta /meta/{type}/{id}.json em paralelo para confirmar gênero Animation/Anime
      const metaChecks = await Promise.allSettled(
        rawMetas.slice(0, 6).map(async (item) => {
          const metaRes = await fetch(
            `https://v3-cinemeta.strem.io/meta/${catType}/${encodeURIComponent(item.id)}.json`,
            { signal: createTimeoutSignal(4500) },
          );
          if (!metaRes.ok) return null;
          const metaJson = (await metaRes.json()) as {
            meta?: {
              id?: string;
              name?: string;
              genres?: string[];
              country?: string;
              year?: string | number;
              releaseInfo?: string;
            };
          };
          const m = metaJson.meta;
          if (!m?.id || !isAnimeGenreList(m.genres)) return null;

          const normName = normalizeTitleForMatch(m.name ?? item.name);
          let score = 0;
          if (normalizedTargets.has(normName)) {
            score += 100;
          } else if (
            Array.from(normalizedTargets).some((t) => normName.includes(t) || t.includes(normName))
          ) {
            score += 40;
          }

          if (m.country && /japan/i.test(m.country)) {
            score += 35;
          }

          const rawYear = m.year ?? m.releaseInfo ?? item.releaseInfo ?? item.year;
          const candYear = rawYear ? parseInt(String(rawYear).slice(0, 4), 10) : NaN;
          if (Number.isFinite(targetYear) && Number.isFinite(candYear)) {
            const diff = Math.abs(candYear - targetYear);
            if (diff <= 1) score += 80;
            else if (diff <= 2) score += 30;
            else if (diff > 5) score -= 25;
          }

          return { id: m.id, score };
        }),
      );

      const verified = metaChecks
        .map((r) => (r.status === 'fulfilled' ? r.value : null))
        .filter((v): v is { id: string; score: number } => v !== null)
        .sort((a, b) => b.score - a.score);

      if (verified.length > 0 && verified[0].score >= 40) {
        imdbIdCache.set(cacheKey, verified[0].id);
        return verified[0].id;
      }
    } catch {
      // continua tentando outros nomes candidatos
    }
  }

  imdbIdCache.set(cacheKey, null);
  return null;
}

const STREAM_CACHE_TTL_MS = 5 * 60 * 1000;
const STREAM_INCOMPLETE_CACHE_TTL_MS = 12 * 1000;
const streamResolutionCache = new Map<
  string,
  { ts: number; streams: StreamItem[]; incomplete: boolean; failedAddons: string[] }
>();

export interface StreamResolutionProgress {
  pendingAddons: string[];
  failedAddons: string[];
  done: boolean;
}

export interface ResolveStreamsOptions {
  forceRefresh?: boolean;
  onUpdate?: (result: FilteredStreamsResult, progress: StreamResolutionProgress) => void;
}

export interface ResolveAutoStreamsOptions {
  forceRefresh?: boolean;
  onUpdate?: (streams: StreamItem[], progress: StreamResolutionProgress) => void;
}

function makeStreamCacheKey(
  addons: InstalledAddon[],
  type: MediaType,
  metaId: string,
  season: number,
  episodeNum: number,
): string {
  const activeAddonIds = addons
    .filter((a) => a.enabled)
    .map((a) => a.id)
    .sort()
    .join(',');
  return `${activeAddonIds}::${type}:${metaId}:${season}:${episodeNum}`;
}

export function clearStreamCacheForEpisode(
  type: MediaType,
  metaId: string,
  season = 1,
  episodeNum = 1,
): void {
  const suffix = `::${type}:${metaId}:${season}:${episodeNum}`;
  for (const key of Array.from(streamResolutionCache.keys())) {
    if (key.endsWith(suffix)) {
      streamResolutionCache.delete(key);
    }
  }
}

export function peekCachedStreamsForMeta(metaId: string): StreamItem[] | null {
  if (!metaId) return null;
  const collected: StreamItem[] = [];
  const marker = `:${metaId}:`;
  const now = Date.now();
  for (const [key, entry] of streamResolutionCache.entries()) {
    const ttl = entry.incomplete ? STREAM_INCOMPLETE_CACHE_TTL_MS : STREAM_CACHE_TTL_MS;
    if (now - entry.ts >= ttl) continue;
    if (key.includes(marker) && entry.streams.length > 0) {
      collected.push(...entry.streams);
    }
  }
  return collected.length > 0 ? collected : null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('animix-cache-cleared', () => {
    streamResolutionCache.clear();
  });
}

function sortStreamsList(streams: StreamItem[]): StreamItem[] {
  const rankQuality = (q: string) => {
    if (q === '1080p') return 4;
    if (q === '4K') return 3;
    if (q === '720p') return 2;
    return 1;
  };
  return [...streams].sort((a, b) => {
    const aDub = isStreamDubbedInPortuguese(a);
    const bDub = isStreamDubbedInPortuguese(b);
    if (aDub && !bDub) return -1;
    if (!aDub && bDub) return 1;
    return rankQuality(b.quality) - rankQuality(a.quality);
  });
}

function consolidateStreamOutcomes(
  outcomes: AddonStreamFetchOutcome[],
  meta: MetaPreview,
  hasImdbSeasonOffset: boolean,
): StreamItem[] {
  const nonKitsuFound = outcomes.some(
    (o) =>
      !o.videoId.startsWith('kitsu:') &&
      o.streams.some((st) => Boolean(st.url) && !isNonAnimeStream(st, meta)),
  );
  const seenUrls = new Set<string>();
  const collected: StreamItem[] = [];
  for (const outcome of outcomes) {
    if (hasImdbSeasonOffset && nonKitsuFound && outcome.videoId.startsWith('kitsu:')) {
      continue;
    }
    for (const st of outcome.streams) {
      if (!st.url || seenUrls.has(st.url)) continue;
      if (isNonAnimeStream(st, meta)) continue;
      seenUrls.add(st.url);
      collected.push(st);
    }
  }
  return sortStreamsList(collected);
}

export async function resolveStreamsDetailedForAnime(
  addons: InstalledAddon[],
  meta: MetaPreview,
  episode?: EpisodeVideo,
  optionsOrForce: boolean | ResolveStreamsOptions = false,
): Promise<FilteredStreamsResult> {
  const options: ResolveStreamsOptions =
    typeof optionsOrForce === 'boolean' ? { forceRefresh: optionsOrForce } : optionsOrForce;
  const all = await resolveRawStreamsForAnime(
    addons,
    meta,
    episode,
    Boolean(options.forceRefresh),
    options.onUpdate
      ? (partialStreams, progress) => {
          options.onUpdate?.(filterAndRankStreamsForEpisode(partialStreams, episode), progress);
        }
      : undefined,
  );
  return filterAndRankStreamsForEpisode(all, episode);
}

export async function resolveStreamsForAnime(
  addons: InstalledAddon[],
  meta: MetaPreview,
  episode?: EpisodeVideo,
  optionsOrForce: boolean | ResolveAutoStreamsOptions = false,
): Promise<StreamItem[]> {
  const options: ResolveAutoStreamsOptions =
    typeof optionsOrForce === 'boolean' ? { forceRefresh: optionsOrForce } : optionsOrForce;
  const detailed = await resolveStreamsDetailedForAnime(addons, meta, episode, {
    forceRefresh: Boolean(options.forceRefresh),
    onUpdate: options.onUpdate
      ? (partialDetailed, progress) => {
          options.onUpdate?.(
            selectStreamsForAutoPlay(partialDetailed, meta.type, Boolean(episode)),
            progress,
          );
        }
      : undefined,
  });
  return selectStreamsForAutoPlay(detailed, meta.type, Boolean(episode));
}

async function resolveRawStreamsForAnime(
  addons: InstalledAddon[],
  meta: MetaPreview,
  episode?: EpisodeVideo,
  forceRefresh = false,
  onRawUpdate?: (streams: StreamItem[], progress: StreamResolutionProgress) => void,
): Promise<StreamItem[]> {
  const streamAddons = addons.filter(
    (a) =>
      a.enabled &&
      a.manifest.resources.some((r) => (typeof r === 'string' ? r === 'stream' : r.name === 'stream')),
  );
  if (streamAddons.length === 0) {
    onRawUpdate?.([], { pendingAddons: [], failedAddons: [], done: true });
    return [];
  }

  const season = episode?.season ?? 1;
  const episodeNum = episode?.episode ?? 1;
  const isSeries = meta.type === 'series';
  const cacheKey = makeStreamCacheKey(streamAddons, meta.type, meta.id, season, episodeNum);

  if (!forceRefresh) {
    const cached = streamResolutionCache.get(cacheKey);
    const ttl = cached?.incomplete ? STREAM_INCOMPLETE_CACHE_TTL_MS : STREAM_CACHE_TTL_MS;
    if (
      cached &&
      !cached.incomplete &&
      Date.now() - cached.ts < ttl &&
      cached.streams.length > 0
    ) {
      onRawUpdate?.(cached.streams, { pendingAddons: [], failedAddons: [], done: true });
      return cached.streams;
    }
  }

  const seasonInfo = isSeries
    ? meta.seasonsInfo?.find((s) => s.season === season)
    : undefined;
  const seasonAnilistCandidate =
    seasonInfo?.anilistId && seasonInfo.anilistId !== meta.anilistId
      ? seasonInfo.anilistId
      : undefined;

  // Resolve em paralelo o mapeamento da série raiz e o mapeamento específico da temporada >= 2
  const [mappings, seasonMappings] = await Promise.all([
    resolveAnimeMappings({
      anilistId: meta.anilistId,
      idMal: meta.idMal,
      kitsuId: meta.kitsuId,
      year: meta.year,
      metaId: meta.id,
    }),
    seasonAnilistCandidate
      ? resolveAnimeMappings({
          anilistId: seasonAnilistCandidate,
          year: seasonInfo?.year,
          metaId: `anilist:${seasonAnilistCandidate}`,
        })
      : Promise.resolve(null),
  ]);

  // 1. IMDb ID exclusivamente do anime (Episódio/Temporada -> AniZip -> Cinemeta Animation)
  const imdbId =
    episode?.imdbId ??
    seasonInfo?.imdbId ??
    meta.imdbId ??
    mappings?.imdbId ??
    seasonMappings?.imdbId ??
    (await resolveImdbIdForAnime(meta.name, meta.type, meta.altTitles, {
      anilistId: meta.anilistId,
      idMal: meta.idMal,
      kitsuId: meta.kitsuId,
      year: meta.year,
      metaId: meta.id,
    }));

  const uniqueIds = buildEpisodeStreamTargetIds({
    type: meta.type,
    metaId: meta.id,
    imdbId,
    rootIds: {
      anilistId: meta.anilistId ?? mappings?.anilistId,
      malId: meta.idMal ?? mappings?.malId,
      kitsuId: meta.kitsuId ?? mappings?.kitsuId,
      imdbId: meta.imdbId ?? mappings?.imdbId,
      imdbSeason: season === 1 ? (episode?.imdbSeason ?? seasonInfo?.imdbSeason) : undefined,
    },
    seasonIds: seasonAnilistCandidate || seasonInfo?.imdbSeason !== undefined
      ? {
          anilistId: seasonMappings?.anilistId ?? seasonAnilistCandidate,
          malId: seasonMappings?.malId,
          kitsuId: seasonMappings?.kitsuId,
          imdbId: seasonInfo?.imdbId ?? seasonMappings?.imdbId,
          imdbSeason: seasonInfo?.imdbSeason,
        }
      : undefined,
    episode,
  });

  const hasImdbSeasonOffset =
    isSeries &&
    episode?.imdbSeason !== undefined &&
    episode.imdbSeason !== season;

  const tasks: Array<{ addon: InstalledAddon; tid: string }> = [];
  for (const tid of uniqueIds) {
    for (const addon of streamAddons) {
      if (addonSupportsVideoId(addon, meta.type, tid)) {
        tasks.push({ addon, tid });
      }
    }
  }

  if (tasks.length === 0) {
    onRawUpdate?.([], { pendingAddons: [], failedAddons: [], done: true });
    return [];
  }

  const pendingCounts = new Map<string, number>();
  for (const { addon } of tasks) {
    pendingCounts.set(addon.manifest.name, (pendingCounts.get(addon.manifest.name) ?? 0) + 1);
  }
  const getPendingNames = () =>
    Array.from(pendingCounts.entries())
      .filter(([, count]) => count > 0)
      .map(([name]) => name);

  if (onRawUpdate) {
    onRawUpdate([], { pendingAddons: getPendingNames(), failedAddons: [], done: false });
  }

  const outcomes: AddonStreamFetchOutcome[] = [];
  const failedAddonSet = new Set<string>();
  let lastEmittedCount = -1;

  await Promise.all(
    tasks.map(async ({ addon, tid }) => {
      const outcome = await fetchAddonStreamOutcome(addon, meta.type, tid, forceRefresh);
      outcomes.push(outcome);
      if (outcome.failed) {
        failedAddonSet.add(addon.manifest.name);
      }
      pendingCounts.set(addon.manifest.name, Math.max(0, (pendingCounts.get(addon.manifest.name) ?? 1) - 1));

      if (onRawUpdate) {
        const currentPending = getPendingNames();
        const isDone = currentPending.length === 0;
        const consolidated = consolidateStreamOutcomes(outcomes, meta, hasImdbSeasonOffset);
        if (consolidated.length !== lastEmittedCount || isDone) {
          lastEmittedCount = consolidated.length;
          if (consolidated.some(isStreamDubbedInPortuguese)) {
            registerDubbedAnime(meta.id, meta.name);
          }
          onRawUpdate(consolidated, {
            pendingAddons: currentPending,
            failedAddons: Array.from(failedAddonSet),
            done: isDone,
          });
        } else {
          onRawUpdate(consolidated, {
            pendingAddons: currentPending,
            failedAddons: Array.from(failedAddonSet),
            done: false,
          });
        }
      }
    }),
  );

  const allFoundStreams = consolidateStreamOutcomes(outcomes, meta, hasImdbSeasonOffset);
  const failedAddons = Array.from(failedAddonSet);
  const incomplete = failedAddons.length > 0;
  const now = Date.now();
  const prevCache = streamResolutionCache.get(cacheKey);
  const nextCache = { ts: now, streams: allFoundStreams, incomplete, failedAddons };

  if (shouldReplaceStreamCacheEntry(prevCache, nextCache, now, STREAM_CACHE_TTL_MS)) {
    streamResolutionCache.set(cacheKey, nextCache);
  }

  if (allFoundStreams.some(isStreamDubbedInPortuguese)) {
    registerDubbedAnime(meta.id, meta.name);
  }

  return allFoundStreams;
}

const CINEMETA_BASE_URL = 'https://v3-cinemeta.strem.io';
const cinemetaAnimeCheckCache = new Map<string, MetaPreview | null>();
const ANIME_COUNTRY_RE = /\b(japan|china|south korea|taiwan)\b/i;
const WESTERN_PRIMARY_COUNTRY_RE =
  /^(united states|usa|united kingdom|uk|canada|france|germany|australia|spain|italy|brazil|mexico|ireland|belgium|netherlands|sweden|norway|denmark|poland|russia)\b/i;

function isCinemetaAddon(addon: InstalledAddon): boolean {
  return (
    addon.id === 'com.linvo.cinemeta' ||
    addon.id === 'org.stremio.cinemeta' ||
    addon.url.includes('v3-cinemeta.strem.io')
  );
}

function parseRuntimeMinutes(raw?: string): number | undefined {
  if (!raw) return undefined;
  const m = raw.match(/(\d+)\s*min/i);
  if (!m) return undefined;
  const val = Number(m[1]);
  return Number.isFinite(val) ? val : undefined;
}

async function fetchCinemetaMetaLite(
  baseUrl: string,
  type: MediaType,
  id: string,
): Promise<Record<string, unknown> | null> {
  try {
    const endpoint = `${baseUrl}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
    const res = await fetch(endpoint, { signal: createTimeoutSignal(4500) });
    if (!res.ok) return null;
    const data = (await res.json()) as { meta?: Record<string, unknown> };
    return data.meta && typeof data.meta === 'object' ? data.meta : null;
  } catch {
    return null;
  }
}

async function validateCinemetaAnimeCandidate(
  baseUrl: string,
  candidate: MetaPreview,
): Promise<MetaPreview | null> {
  const cacheKey = `${candidate.type}:${candidate.id}`;
  if (cinemetaAnimeCheckCache.has(cacheKey)) {
    return cinemetaAnimeCheckCache.get(cacheKey)!;
  }

  if (
    isExcludedByNonAnimeTitle(candidate.name, '') ||
    NON_MAIN_ANIME_SEARCH_RE.test(candidate.name)
  ) {
    cinemetaAnimeCheckCache.set(cacheKey, null);
    return null;
  }

  const [rawMetaRes, aniZipRes] = await Promise.allSettled([
    fetchCinemetaMetaLite(baseUrl, candidate.type, candidate.id),
    resolveAnimeMappings({ metaId: candidate.id }),
  ]);

  const rawMeta = rawMetaRes.status === 'fulfilled' ? rawMetaRes.value : null;
  const aniZip = aniZipRes.status === 'fulfilled' ? aniZipRes.value : null;

  const rawGenres = rawMeta
    ? Array.isArray(rawMeta.genre)
      ? rawMeta.genre.filter((g): g is string => typeof g === 'string')
      : Array.isArray(rawMeta.genres)
        ? rawMeta.genres.filter((g): g is string => typeof g === 'string')
        : []
    : [];
  const hasAnimationGenre = rawGenres.some((g) => ANIME_GENRE_RE.test(g.trim()));

  // Se o Cinemeta trouxe gêneros e NÃO tem Animation, descarta (live-action, teatro, documentário, série real)
  if (rawGenres.length > 0 && !hasAnimationGenre) {
    cinemetaAnimeCheckCache.set(cacheKey, null);
    return null;
  }

  const runtimeStr = typeof rawMeta?.runtime === 'string' ? rawMeta.runtime : candidate.runtime;
  const runtimeMin = parseRuntimeMinutes(runtimeStr);
  if (candidate.type !== 'movie' && runtimeMin !== undefined && runtimeMin > 0 && runtimeMin < 12) {
    cinemetaAnimeCheckCache.set(cacheKey, null);
    return null;
  }

  // Exige que seja anime real: mapeado no AniZip (excluindo shorts/música/especial) OU Animation de país asiático
  const aniZipValid =
    Boolean(aniZip?.anilistId || aniZip?.malId || aniZip?.kitsuId) &&
    aniZip?.type !== 'TV_SHORT' &&
    aniZip?.type !== 'MUSIC' &&
    aniZip?.type !== 'SPECIAL';

  const country = typeof rawMeta?.country === 'string' ? rawMeta.country.trim() : '';
  const asianAnimationFallback =
    hasAnimationGenre &&
    ANIME_COUNTRY_RE.test(country) &&
    !WESTERN_PRIMARY_COUNTRY_RE.test(country);

  if (!aniZipValid && !asianAnimationFallback) {
    cinemetaAnimeCheckCache.set(cacheKey, null);
    return null;
  }

  const parsedFull = rawMeta ? mapRawMetaToPreview(rawMeta, candidate.addonId ?? 'com.linvo.cinemeta') : null;
  const base = parsedFull ?? candidate;
  const enriched: MetaPreview = {
    ...base,
    id: candidate.id,
    type: candidate.type,
    name: candidate.name || base.name,
    poster: resolveHighResCoverUrl(base.poster || candidate.poster),
    posterHd: resolveHighResCoverUrl(base.poster || candidate.poster),
    background: resolveHighResCoverUrl(base.background || candidate.background || base.poster),
    logo: base.logo || candidate.logo,
    runtime: runtimeStr,
    runtimeMinutes: runtimeMin ?? base.runtimeMinutes,
    anilistId: aniZip?.anilistId ?? base.anilistId,
    idMal: aniZip?.malId ?? base.idMal,
    kitsuId: aniZip?.kitsuId ? String(aniZip.kitsuId) : base.kitsuId,
    addonId: 'com.linvo.cinemeta',
  };

  cinemetaAnimeCheckCache.set(cacheKey, enriched);
  return enriched;
}

async function fetchCinemetaRawSearch(
  baseUrl: string,
  type: MediaType,
  query: string,
): Promise<MetaPreview[]> {
  try {
    const endpoint = `${baseUrl}/catalog/${encodeURIComponent(type)}/top/search=${encodeURIComponent(query)}.json`;
    const res = await fetch(endpoint, { signal: createTimeoutSignal(7000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { metas?: Array<Record<string, unknown>> };
    if (!Array.isArray(data.metas)) return [];
    return data.metas
      .map((raw) => mapRawMetaToPreview(raw, 'com.linvo.cinemeta'))
      .filter((item): item is MetaPreview => item !== null);
  } catch {
    return [];
  }
}

export async function searchAddonCatalogs(
  addons: InstalledAddon[],
  query: string,
): Promise<MetaPreview[]> {
  const clean = query.trim();
  if (!clean) return [];

  const cinemetaAddon = addons.find((a) => isCinemetaAddon(a));
  const cinemetaEnabled = cinemetaAddon ? cinemetaAddon.enabled : true;
  const cinemetaBase =
    cinemetaAddon && cinemetaAddon.url.includes('v3-cinemeta.strem.io')
      ? addonBaseUrl(cinemetaAddon.url)
      : CINEMETA_BASE_URL;

  // Outros addons customizados com busca (remove o buscador antigo do Kitsu e AnimeCatalogs que traziam spam/comerciais)
  const customSearchAddons = addons.filter(
    (a) =>
      a.enabled &&
      !isCinemetaAddon(a) &&
      a.id !== 'community.anime.kitsu' &&
      a.id !== 'org.stremio.animecatalogs' &&
      Array.isArray(a.manifest.catalogs) &&
      a.manifest.catalogs.some((cat) => cat.extra?.some((ex) => ex.name === 'search')),
  );

  const [cinemetaSeriesRes, cinemetaMoviesRes, customRes] = await Promise.allSettled([
    cinemetaEnabled ? fetchCinemetaRawSearch(cinemetaBase, 'series', clean) : Promise.resolve([]),
    cinemetaEnabled ? fetchCinemetaRawSearch(cinemetaBase, 'movie', clean) : Promise.resolve([]),
    Promise.allSettled(
      customSearchAddons.flatMap((addon) =>
        (addon.manifest.catalogs ?? [])
          .filter((cat) => cat.extra?.some((ex) => ex.name === 'search'))
          .slice(0, 2)
          .map(async (cat) => ({
            catalogType: cat.type,
            addonId: addon.id,
            items: await fetchAddonCatalog(addon, cat.type, cat.id, clean),
          })),
      ),
    ),
  ]);

  const rawSeries = cinemetaSeriesRes.status === 'fulfilled' ? cinemetaSeriesRes.value : [];
  const rawMovies = cinemetaMoviesRes.status === 'fulfilled' ? cinemetaMoviesRes.value : [];

  const normQ = normalizeTitleForMatch(clean);
  const rankRaw = (list: MetaPreview[], cap: number) => {
    const prefiltered = list.filter(
      (item) =>
        !isExcludedByNonAnimeTitle(item.name, '') &&
        !NON_MAIN_ANIME_SEARCH_RE.test(item.name),
    );
    prefiltered.sort((a, b) => {
      const na = normalizeTitleForMatch(a.name);
      const nb = normalizeTitleForMatch(b.name);
      const score = (n: string) => (n === normQ ? 0 : n.startsWith(normQ) ? 1 : n.includes(normQ) ? 2 : 3);
      return score(na) - score(nb);
    });
    return prefiltered.slice(0, cap);
  };

  const candidates = [...rankRaw(rawSeries, 10), ...rankRaw(rawMovies, 6)];
  const validated = await Promise.all(
    candidates.map((item) => validateCinemetaAnimeCandidate(cinemetaBase, item)),
  );

  const map = new Map<string, MetaPreview>();
  validated.forEach((item) => {
    if (item && !map.has(item.id)) {
      map.set(item.id, item);
    }
  });

  if (customRes.status === 'fulfilled') {
    customRes.value.forEach((res) => {
      if (res.status === 'fulfilled') {
        const { catalogType, addonId, items } = res.value;
        items.forEach((item) => {
          if (!isAnimeCatalogResult(item, catalogType, addonId)) return;
          if (NON_MAIN_ANIME_SEARCH_RE.test(item.name)) return;
          if (!map.has(item.id)) map.set(item.id, item);
        });
      }
    });
  }

  return unifyAnimeSeriesList(Array.from(map.values()));
}

