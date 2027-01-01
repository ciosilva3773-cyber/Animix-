import type { LibraryStatus, SyncedTrackerEntry } from '../types/nuvio';

export function mapMalStatusToLibrary(
  status?: string,
  episodesWatched?: number,
): LibraryStatus | null {
  switch ((status || '').toLowerCase()) {
    case 'watching':
      return 'watching';
    case 'completed':
      return 'completed';
    case 'plan_to_watch':
      return 'plan_to_watch';
    case 'on_hold':
      return episodesWatched && episodesWatched > 0 ? 'watching' : 'plan_to_watch';
    default:
      return null;
  }
}

export function mapAniListStatusToLibrary(
  status?: string,
  progress?: number,
): LibraryStatus | null {
  switch ((status || '').toUpperCase()) {
    case 'CURRENT':
    case 'REPEATING':
      return 'watching';
    case 'COMPLETED':
      return 'completed';
    case 'PLANNING':
      return 'plan_to_watch';
    case 'PAUSED':
      return progress && progress > 0 ? 'watching' : 'plan_to_watch';
    default:
      return null;
  }
}

export function mapKitsuStatusToLibrary(
  status?: string,
  progress?: number,
): LibraryStatus | null {
  switch ((status || '').toLowerCase()) {
    case 'current':
      return 'watching';
    case 'completed':
      return 'completed';
    case 'planned':
      return 'plan_to_watch';
    case 'on_hold':
      return progress && progress > 0 ? 'watching' : 'plan_to_watch';
    default:
      return null;
  }
}

export function mapLibraryStatusToRemote(
  provider: 'mal' | 'anilist' | 'kitsu',
  status: LibraryStatus,
): string {
  if (provider === 'mal') {
    return status; // watching | completed | plan_to_watch
  }
  if (provider === 'anilist') {
    if (status === 'watching') return 'CURRENT';
    if (status === 'completed') return 'COMPLETED';
    return 'PLANNING';
  }
  if (status === 'watching') return 'current';
  if (status === 'completed') return 'completed';
  return 'planned';
}

export interface MalAnimelistItemRaw {
  node?: {
    id?: number;
    title?: string;
    main_picture?: { large?: string; medium?: string };
    start_season?: { year?: number };
    mean?: number;
    media_type?: string;
    num_episodes?: number;
    genres?: Array<{ name?: string }>;
  };
  list_status?: {
    status?: string;
    num_episodes_watched?: number;
    score?: number;
    updated_at?: string;
  };
}

export function normalizeMalListPayload(payload: {
  data?: MalAnimelistItemRaw[];
}): SyncedTrackerEntry[] {
  const rows = Array.isArray(payload.data) ? payload.data : [];
  const entries: SyncedTrackerEntry[] = [];

  for (const row of rows) {
    const node = row.node;
    const listStatus = row.list_status;
    if (!node?.id || !node.title) continue;

    const episodesWatched = Math.max(0, Number(listStatus?.num_episodes_watched) || 0);
    const mappedStatus = mapMalStatusToLibrary(listStatus?.status, episodesWatched);
    if (!mappedStatus) continue;

    const updatedMs = listStatus?.updated_at ? Date.parse(listStatus.updated_at) : NaN;
    const ratingRaw =
      typeof listStatus?.score === 'number' && listStatus.score > 0
        ? listStatus.score
        : typeof node.mean === 'number' && node.mean > 0
          ? Number(node.mean.toFixed(1))
          : undefined;

    entries.push({
      provider: 'mal',
      remoteId: `mal:${node.id}`,
      malId: node.id,
      name: node.title,
      type: node.media_type === 'movie' ? 'movie' : 'series',
      status: mappedStatus,
      episodesWatched,
      totalEpisodes:
        typeof node.num_episodes === 'number' && node.num_episodes > 0
          ? node.num_episodes
          : undefined,
      year: node.start_season?.year,
      poster: node.main_picture?.large || node.main_picture?.medium || '',
      imdbRating: ratingRaw,
      genres: (node.genres || []).map((g) => g.name || '').filter(Boolean),
      updatedAt: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
    });
  }

  return entries;
}

export interface AniListCollectionEntryRaw {
  status?: string;
  progress?: number;
  score?: number;
  updatedAt?: number;
  media?: {
    id?: number;
    idMal?: number;
    format?: string;
    episodes?: number;
    seasonYear?: number;
    averageScore?: number;
    genres?: string[];
    title?: { userPreferred?: string; english?: string; romaji?: string };
    coverImage?: { extraLarge?: string; large?: string };
    bannerImage?: string;
  };
}

export function normalizeAniListPayload(payload: {
  data?: {
    MediaListCollection?: {
      lists?: Array<{ entries?: AniListCollectionEntryRaw[] }>;
    };
  };
}): SyncedTrackerEntry[] {
  const lists = payload.data?.MediaListCollection?.lists || [];
  const entries: SyncedTrackerEntry[] = [];
  const seen = new Set<number>();

  for (const list of lists) {
    for (const row of list.entries || []) {
      const m = row.media;
      if (!m?.id || seen.has(m.id)) continue;
      const title = m.title?.userPreferred || m.title?.english || m.title?.romaji;
      if (!title) continue;

      const episodesWatched = Math.max(0, Number(row.progress) || 0);
      const mappedStatus = mapAniListStatusToLibrary(row.status, episodesWatched);
      if (!mappedStatus) continue;

      seen.add(m.id);
      const score =
        typeof row.score === 'number' && row.score > 0
          ? row.score
          : typeof m.averageScore === 'number' && m.averageScore > 0
            ? Number((m.averageScore / 10).toFixed(1))
            : undefined;

      entries.push({
        provider: 'anilist',
        remoteId: `anilist:${m.id}`,
        anilistId: m.id,
        malId: typeof m.idMal === 'number' ? m.idMal : undefined,
        name: title,
        type: m.format === 'MOVIE' ? 'movie' : 'series',
        status: mappedStatus,
        episodesWatched,
        totalEpisodes: typeof m.episodes === 'number' && m.episodes > 0 ? m.episodes : undefined,
        year: m.seasonYear,
        poster: m.coverImage?.extraLarge || m.coverImage?.large || '',
        background: m.bannerImage || undefined,
        imdbRating: score,
        genres: Array.isArray(m.genres) ? m.genres.filter(Boolean) : [],
        updatedAt:
          typeof row.updatedAt === 'number' && row.updatedAt > 0
            ? row.updatedAt * 1000
            : Date.now(),
      });
    }
  }

  return entries;
}

export interface KitsuLibraryPayloadRaw {
  data?: Array<{
    id?: string;
    attributes?: {
      status?: string;
      progress?: number;
      ratingTwenty?: number;
      updatedAt?: string;
    };
    relationships?: {
      anime?: { data?: { id?: string } };
    };
  }>;
  included?: Array<{
    id?: string;
    type?: string;
    attributes?: {
      canonicalTitle?: string;
      titles?: Record<string, string>;
      subtype?: string;
      startDate?: string;
      episodeCount?: number;
      averageRating?: string;
      posterImage?: { large?: string; original?: string; medium?: string };
      coverImage?: { large?: string; original?: string };
    };
  }>;
}

export function normalizeKitsuListPayload(payload: KitsuLibraryPayloadRaw): SyncedTrackerEntry[] {
  const includedMap = new Map<string, NonNullable<KitsuLibraryPayloadRaw['included']>[number]>();
  for (const inc of payload.included || []) {
    if (inc.type === 'anime' && inc.id) {
      includedMap.set(inc.id, inc);
    }
  }

  const entries: SyncedTrackerEntry[] = [];
  for (const row of payload.data || []) {
    const animeId = row.relationships?.anime?.data?.id;
    if (!animeId) continue;
    const anime = includedMap.get(animeId);
    const attrs = anime?.attributes;
    const title =
      attrs?.canonicalTitle || attrs?.titles?.en || attrs?.titles?.en_jp || attrs?.titles?.ja_jp;
    if (!title) continue;

    const episodesWatched = Math.max(0, Number(row.attributes?.progress) || 0);
    const mappedStatus = mapKitsuStatusToLibrary(row.attributes?.status, episodesWatched);
    if (!mappedStatus) continue;

    const yearMatch = /^(\d{4})/.exec(attrs?.startDate || '');
    const updatedMs = row.attributes?.updatedAt ? Date.parse(row.attributes.updatedAt) : NaN;
    const rating20 = row.attributes?.ratingTwenty;
    const avg100 = attrs?.averageRating ? Number(attrs.averageRating) : NaN;
    const rating =
      typeof rating20 === 'number' && rating20 > 0
        ? Number((rating20 / 2).toFixed(1))
        : Number.isFinite(avg100) && avg100 > 0
          ? Number((avg100 / 10).toFixed(1))
          : undefined;

    entries.push({
      provider: 'kitsu',
      remoteId: `kitsu:${animeId}`,
      kitsuId: animeId,
      name: title,
      type: attrs?.subtype === 'movie' ? 'movie' : 'series',
      status: mappedStatus,
      episodesWatched,
      totalEpisodes:
        typeof attrs?.episodeCount === 'number' && attrs.episodeCount > 0
          ? attrs.episodeCount
          : undefined,
      year: yearMatch ? Number(yearMatch[1]) : undefined,
      poster:
        attrs?.posterImage?.large ||
        attrs?.posterImage?.original ||
        attrs?.posterImage?.medium ||
        '',
      background: attrs?.coverImage?.large || attrs?.coverImage?.original || undefined,
      imdbRating: rating,
      genres: [],
      updatedAt: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
    });
  }

  return entries;
}

export async function enrichMalEntriesWithAniList(
  entries: SyncedTrackerEntry[],
): Promise<SyncedTrackerEntry[]> {
  const malIds = Array.from(
    new Set(entries.map((e) => e.malId).filter((id): id is number => typeof id === 'number')),
  );
  if (malIds.length === 0) return entries;

  const mapByMalId = new Map<
    number,
    { anilistId: number; poster?: string; background?: string; genres?: string[] }
  >();

  for (let i = 0; i < malIds.length; i += 50) {
    const chunk = malIds.slice(i, i + 50);
    try {
      const resp = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query:
            'query ($ids: [Int]) { Page(perPage: 50) { media(idMal_in: $ids, type: ANIME) { id idMal genres bannerImage coverImage { extraLarge large } } } }',
          variables: { ids: chunk },
        }),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        data?: {
          Page?: {
            media?: Array<{
              id?: number;
              idMal?: number;
              genres?: string[];
              bannerImage?: string;
              coverImage?: { extraLarge?: string; large?: string };
            }>;
          };
        };
      };
      for (const m of json.data?.Page?.media || []) {
        if (typeof m.id === 'number' && typeof m.idMal === 'number') {
          mapByMalId.set(m.idMal, {
            anilistId: m.id,
            poster: m.coverImage?.extraLarge || m.coverImage?.large,
            background: m.bannerImage || undefined,
            genres: Array.isArray(m.genres) ? m.genres.filter(Boolean) : undefined,
          });
        }
      }
    } catch {
      // mantém entradas MAL originais se enriquecimento opcional falhar
    }
  }

  return entries.map((entry) => {
    const match = entry.malId ? mapByMalId.get(entry.malId) : undefined;
    if (!match) return entry;
    return {
      ...entry,
      anilistId: match.anilistId,
      poster: entry.poster || match.poster || '',
      background: entry.background || match.background,
      genres: entry.genres.length > 0 ? entry.genres : match.genres || [],
    };
  });
}

export const ANILIST_LIST_GRAPHQL = `
query ($userId: Int, $userName: String) {
  MediaListCollection(userId: $userId, userName: $userName, type: ANIME) {
    lists {
      entries {
        status
        progress
        score(format: POINT_10_DECIMAL)
        updatedAt
        media {
          id
          idMal
          format
          episodes
          seasonYear
          averageScore
          genres
          title { userPreferred english romaji }
          coverImage { extraLarge large }
          bannerImage
        }
      }
    }
  }
}
`;

export function normalizeTrackerTitleForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findMatchingRemoteEntry(
  localItem: { metaId: string; name: string },
  remoteEntries: SyncedTrackerEntry[],
): SyncedTrackerEntry | undefined {
  const aniMatch = /^anilist:(\d+)$/.exec(localItem.metaId);
  const malMatch = /^mal:(\d+)$/.exec(localItem.metaId);
  const kitsuMatch = /^kitsu:(\d+)$/.exec(localItem.metaId);

  const localAniId = aniMatch ? Number(aniMatch[1]) : undefined;
  const localMalId = malMatch ? Number(malMatch[1]) : undefined;
  const localKitsuId = kitsuMatch ? kitsuMatch[1] : undefined;
  const localTitle = normalizeTrackerTitleForMatch(localItem.name);

  for (const remote of remoteEntries) {
    if (localAniId && remote.anilistId === localAniId) return remote;
    if (localMalId && remote.malId === localMalId) return remote;
    if (localKitsuId && remote.kitsuId === localKitsuId) return remote;
    if (remote.remoteId === localItem.metaId) return remote;
  }

  if (localTitle.length >= 2) {
    return remoteEntries.find(
      (remote) => normalizeTrackerTitleForMatch(remote.name) === localTitle,
    );
  }
  return undefined;
}

const titleIdsCache = new Map<string, { anilistId?: number; malId?: number } | null>();

export async function searchAnimeIdsByTitle(
  title: string,
): Promise<{ anilistId?: number; malId?: number } | null> {
  const clean = title.trim();
  const key = normalizeTrackerTitleForMatch(clean);
  if (key.length < 2) return null;
  if (titleIdsCache.has(key)) return titleIdsCache.get(key) ?? null;

  try {
    const resp = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query:
          'query ($search: String) { Media(search: $search, type: ANIME) { id idMal title { romaji english userPreferred } } }',
        variables: { search: clean },
      }),
    });
    if (!resp.ok) {
      titleIdsCache.set(key, null);
      return null;
    }
    const json = (await resp.json()) as {
      data?: {
        Media?: {
          id?: number;
          idMal?: number;
        } | null;
      };
    };
    const m = json.data?.Media;
    if (!m?.id && !m?.idMal) {
      titleIdsCache.set(key, null);
      return null;
    }
    const result = {
      anilistId: typeof m.id === 'number' ? m.id : undefined,
      malId: typeof m.idMal === 'number' ? m.idMal : undefined,
    };
    titleIdsCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}

