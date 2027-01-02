import { EpisodeVideo, InstalledAddon, MediaType, StreamItem } from '../types/nuvio';

export interface ParsedEpisodeTag {
  seasons: number[];
  episodes: number[];
  absoluteEpisodes: number[];
  isBatchOrRange: boolean;
  isExplicitlySeasonPack: boolean;
  hasExplicitEpisode: boolean;
  hasExplicitSeason: boolean;
}

export interface StreamMatchAssessment {
  parsed: ParsedEpisodeTag;
  score: number;
  matchKind: 'exact_season_ep' | 'exact_absolute_ep' | 'season_only' | 'episode_only' | 'ambiguous' | 'mismatch_season' | 'mismatch_episode';
  isMismatch: boolean;
}

function normalizeTagText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_]/g, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeParseInt(val: string | undefined): number | null {
  if (!val) return null;
  const n = parseInt(val, 10);
  if (!Number.isFinite(n) || n <= 0 || n > 3000) return null;
  return n;
}

function safeDecodeUrlPath(url?: string): string {
  if (!url) return '';
  try {
    const clean = url.split('?')[0].split('#')[0];
    return decodeURIComponent(clean).replace(/[/\\._-]+/g, ' ');
  } catch {
    return url.split('?')[0].split('#')[0].replace(/[/\\._-]+/g, ' ');
  }
}

/**
 * Extrai temporadas, episódios relativos e episódios absolutos de um texto de fonte (título, subtítulo e nome do arquivo na URL).
 * Reconhece padrões comuns em PT-BR e EN: T03 EP01, T3 E1, S03E01, 3x01, Temporada 3, Season 3, Ep. 197, Episódio 12, etc.
 */
export function parseStreamEpisodeTags(stream: Pick<StreamItem, 'title' | 'subtitle' | 'url'>): ParsedEpisodeTag {
  const combined = normalizeTagText(
    [stream.title || '', stream.subtitle || '', safeDecodeUrlPath(stream.url)].join(' | '),
  );

  const seasons = new Set<number>();
  const episodes = new Set<number>();
  const absoluteEpisodes = new Set<number>();
  let isBatchOrRange = false;
  let isExplicitlySeasonPack = false;

  // Ignora tags técnicas que podem confundir números (ex.: 1080p, 720p, 4K, x264, x265, H.264, 10bit, 5.1, AAC)
  const sanitized = combined
    .replace(/\b(?:2160|1440|1080|720|576|480|360)p\b/gi, ' ')
    .replace(/\b[hx]\s*26[45]\b/gi, ' ')
    .replace(/\b(?:10|8)\s*-?\s*bit\b/gi, ' ')
    .replace(/\b(?:4k|8k|2k|uhd|fhd|hd|sd)\b/gi, ' ')
    .replace(/\b(?:aac|flac|opus|mp3|eac3|ac3|ddp?)\s*\d?(?:\.\d)?\b/gi, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ');

  // 1. Padrões explícitos de temporada + episódio juntos: S03E01, T03 EP01, T3E1, 3x01
  const pairedPatterns = [
    /\b[st]\s*0*(\d{1,2})\s*[-./·• ]*\s*(?:ep|e|episodio|episode)\.?\s*0*(\d{1,4})(?!\d)/gi,
    /\b(\d{1,2})\s*x\s*0*(\d{1,3})(?!\d)/gi,
    /\b(?:season|temporada)\s*0*(\d{1,2})\s*[-–:,·• ]+\s*(?:ep|episodio|episode)\.?\s*0*(\d{1,4})(?!\d)/gi,
  ];
  for (const re of pairedPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(sanitized)) !== null) {
      const s = safeParseInt(m[1]);
      const e = safeParseInt(m[2]);
      if (s !== null && s <= 30) seasons.add(s);
      if (e !== null) episodes.add(e);
    }
  }

  // 2. Temporada isolada: T03, T3, Temporada 3, 3ª Temporada, Season 3, 3rd Season, S03
  const seasonOnlyPatterns = [
    /\b(?:temporada|season)\s*0*(\d{1,2})\b/gi,
    /\b(\d{1,2})\s*(?:ª|a|st|nd|rd|th)\s*(?:temporada|season)\b/gi,
    /\b[ts]\s*0*(\d{1,2})\b(?!\s*(?:ep|e|\d))/gi,
  ];
  for (const re of seasonOnlyPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(sanitized)) !== null) {
      const s = safeParseInt(m[1]);
      if (s !== null && s <= 30) seasons.add(s);
    }
  }

  // 3. Episódio absoluto explícito entre parênteses ou rótulo "Ep. 197" / "Abs 197" / "#197"
  const absPatterns = [
    /\b(?:ep|episodio|episode|abs)\.?\s*0*(\d{1,4})(?!\d)/gi,
    /(?:^|\s)-\s*0*(\d{1,4})\s*(?:v\d)?(?:\s|$|\|)/g,
  ];
  for (const re of absPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(sanitized)) !== null) {
      const e = safeParseInt(m[1]);
      if (e === null) continue;
      if (e > 50 || (seasons.size > 0 && !episodes.has(e))) {
        absoluteEpisodes.add(e);
      } else {
        episodes.add(e);
      }
    }
  }

  // 4. Intervalos / pacotes completos (ex.: EP 01-12, Batch, Completo)
  if (/\b(?:batch|completo|complete|full\s*season|temporada\s*completa|all\s*episodes)\b/i.test(sanitized)) {
    isExplicitlySeasonPack = true;
    isBatchOrRange = true;
  }
  if (/\b(?:ep|episodio|episode|e)\.?\s*0*\d{1,3}\s*[-~]\s*0*\d{1,3}\b/i.test(sanitized)) {
    isBatchOrRange = true;
  }

  return {
    seasons: Array.from(seasons).sort((a, b) => a - b),
    episodes: Array.from(episodes).sort((a, b) => a - b),
    absoluteEpisodes: Array.from(absoluteEpisodes).sort((a, b) => a - b),
    isBatchOrRange,
    isExplicitlySeasonPack,
    hasExplicitEpisode: episodes.size > 0 || absoluteEpisodes.size > 0,
    hasExplicitSeason: seasons.size > 0,
  };
}

/**
 * Avalia o quanto uma fonte corresponde ao episódio/temporada selecionado pelo usuário.
 */
export function assessStreamEpisodeMatch(
  stream: Pick<StreamItem, 'title' | 'subtitle' | 'url'>,
  episode?: EpisodeVideo,
): StreamMatchAssessment {
  const parsed = parseStreamEpisodeTags(stream);
  if (!episode) {
    return { parsed, score: 0, matchKind: 'ambiguous', isMismatch: false };
  }

  const targetSeason = Math.max(1, episode.season || 1);
  const imdbSeason =
    typeof episode.imdbSeason === 'number' && episode.imdbSeason >= 0
      ? episode.imdbSeason
      : undefined;
  const targetEp = Math.max(1, episode.episode || 1);
  const imdbEp =
    typeof episode.imdbEpisode === 'number' && episode.imdbEpisode > 0
      ? episode.imdbEpisode
      : undefined;
  const targetAbs =
    typeof episode.absoluteEpisode === 'number' && episode.absoluteEpisode > 0
      ? episode.absoluteEpisode
      : targetEp;

  const matchesTargetSeason =
    parsed.seasons.includes(targetSeason) ||
    (imdbSeason !== undefined && parsed.seasons.includes(imdbSeason));
  const matchesTargetRelEp =
    parsed.episodes.includes(targetEp) ||
    parsed.absoluteEpisodes.includes(targetEp) ||
    (imdbEp !== undefined &&
      (parsed.episodes.includes(imdbEp) || parsed.absoluteEpisodes.includes(imdbEp)));
  const matchesTargetAbsEp =
    targetAbs !== targetEp &&
    (parsed.absoluteEpisodes.includes(targetAbs) || parsed.episodes.includes(targetAbs));

  // Caso 1: Fonte declara explicitamente temporada E episódio que batem
  if (matchesTargetSeason && (matchesTargetRelEp || matchesTargetAbsEp)) {
    const exactImdbScore =
      imdbSeason !== undefined &&
      imdbSeason !== targetSeason &&
      parsed.seasons.includes(imdbSeason)
        ? 125
        : 110;
    return {
      parsed,
      score:
        matchesTargetAbsEp && parsed.absoluteEpisodes.includes(targetAbs)
          ? Math.max(120, exactImdbScore)
          : exactImdbScore,
      matchKind: 'exact_season_ep',
      isMismatch: false,
    };
  }

  // Caso 2: Fonte declara número absoluto grande (ex.: Ep. 197 em T3 E1) e ele bate exatamente
  if (matchesTargetAbsEp && targetAbs > 24) {
    // Se tiver uma temporada explicitamente ERRADA junto, marca como suspeito mas tolera se for absoluta real
    if (parsed.hasExplicitSeason && !matchesTargetSeason) {
      return {
        parsed,
        score: -40,
        matchKind: 'mismatch_season',
        isMismatch: true,
      };
    }
    return {
      parsed,
      score: 95,
      matchKind: 'exact_absolute_ep',
      isMismatch: false,
    };
  }

  // Caso 3: Fonte declara temporada explicitamente diferente (ex.: T01 quando usuário quer T03)
  if (parsed.hasExplicitSeason && !matchesTargetSeason) {
    return {
      parsed,
      score: -100,
      matchKind: 'mismatch_season',
      isMismatch: true,
    };
  }

  // Caso 4: Mesma temporada, mas episódio diferente (ex.: T03 EP02 quando usuário quer T03 EP01)
  if (
    parsed.hasExplicitEpisode &&
    !parsed.isBatchOrRange &&
    !matchesTargetRelEp &&
    !matchesTargetAbsEp
  ) {
    return {
      parsed,
      score: -85,
      matchKind: 'mismatch_episode',
      isMismatch: true,
    };
  }

  // Caso 5: Só temporada certa (ex.: pack/lista da temporada certa)
  if (matchesTargetSeason && !parsed.hasExplicitEpisode) {
    return {
      parsed,
      score: 40,
      matchKind: 'season_only',
      isMismatch: false,
    };
  }

  // Caso 6: Sem temporada declarada, mas episódio relativo bate (comum em animes de temporada única)
  if (!parsed.hasExplicitSeason && matchesTargetRelEp) {
    return {
      parsed,
      score: targetSeason === 1 ? 75 : 25,
      matchKind: 'episode_only',
      isMismatch: false,
    };
  }

  // Caso 7: Fonte genérica sem tags de temporada/episódio
  return {
    parsed,
    score: targetSeason === 1 ? 0 : -15,
    matchKind: 'ambiguous',
    isMismatch: false,
  };
}

export interface FilteredStreamsResult {
  matched: StreamItem[];
  mismatched: StreamItem[];
  hasStrictMatches: boolean;
}

/**
 * Separa e ordena fontes em correspondentes ao episódio/temporada vs incompatíveis.
 * Para séries multi-temporada (ex.: T3 E1), impede que T01 EP01 apareça misturado quando há fontes corretas.
 */
export function filterAndRankStreamsForEpisode(
  streams: StreamItem[],
  episode?: EpisodeVideo,
): FilteredStreamsResult {
  if (!episode || streams.length === 0) {
    return { matched: streams, mismatched: [], hasStrictMatches: false };
  }

  const assessed = streams.map((stream, index) => ({
    stream,
    index,
    info: assessStreamEpisodeMatch(stream, episode),
  }));

  const exactMatches = assessed.filter(
    (a) => a.info.matchKind === 'exact_season_ep' || a.info.matchKind === 'exact_absolute_ep',
  );
  const mismatched = assessed.filter((a) => a.info.isMismatch);
  const targetSeason = Math.max(1, episode.season || 1);

  if (exactMatches.length > 0) {
    const keepPool = assessed.filter((a) => {
      if (a.info.isMismatch) return false;
      // Em temporadas >= 2, se já existem fontes com temporada/episódio exatos, remove também fontes sem tag de temporada que dizem apenas "EP01"
      if (targetSeason > 1 && a.info.matchKind === 'episode_only') {
        return false;
      }
      if (targetSeason > 1 && a.info.matchKind === 'ambiguous') {
        return false;
      }
      return true;
    });

    const sorted = (keepPool.length > 0 ? keepPool : exactMatches)
      .sort((a, b) => b.info.score - a.info.score || a.index - b.index)
      .map((a) => a.stream);

    const keptIds = new Set(sorted.map((s) => s.id));
    const removed = assessed
      .filter((a) => !keptIds.has(a.stream.id))
      .sort((a, b) => b.info.score - a.info.score || a.index - b.index)
      .map((a) => a.stream);

    return {
      matched: sorted,
      mismatched: removed,
      hasStrictMatches: true,
    };
  }

  // Sem match exato: ainda remove fontes explicitamente de temporada/episódio errado se sobrar alguma válida
  const nonMismatch = assessed.filter((a) => !a.info.isMismatch);
  if (nonMismatch.length > 0) {
    return {
      matched: nonMismatch
        .sort((a, b) => b.info.score - a.info.score || a.index - b.index)
        .map((a) => a.stream),
      mismatched: mismatched
        .sort((a, b) => b.info.score - a.info.score || a.index - b.index)
        .map((a) => a.stream),
      hasStrictMatches: false,
    };
  }

  // Se TODAS as fontes foram marcadas como erradas, retorna todas como mismatched (não esconde 100% da tela, mas sinaliza)
  return {
    matched: [],
    mismatched: assessed
      .sort((a, b) => b.info.score - a.info.score || a.index - b.index)
      .map((a) => a.stream),
    hasStrictMatches: false,
  };
}

export interface AnimeIdSet {
  anilistId?: number;
  malId?: number;
  kitsuId?: number | string;
  imdbId?: string;
  imdbSeason?: number;
}

export interface BuildStreamTargetIdsInput {
  type: MediaType;
  metaId: string;
  imdbId?: string | null;
  rootIds?: AnimeIdSet;
  seasonIds?: AnimeIdSet;
  episode?: Pick<
    EpisodeVideo,
    'id' | 'season' | 'episode' | 'absoluteEpisode' | 'imdbId' | 'imdbSeason' | 'imdbEpisode'
  >;
}

/**
 * Monta a lista de IDs candidatos para consulta em addons sem vazar IDs da Temporada 1
 * (ex.: kitsu:<T1>:<epRelativo> ou metaId genérico) quando o usuário pediu temporada >= 2,
 * respeitando a temporada real do IMDb/TVDB quando a obra faz parte de uma franquia agrupada.
 */
export function buildEpisodeStreamTargetIds(input: BuildStreamTargetIdsInput): string[] {
  const { type, metaId, imdbId, rootIds, seasonIds, episode } = input;
  const isSeries = type === 'series';
  const season = Math.max(1, episode?.season ?? 1);
  const episodeNum = Math.max(1, episode?.episode ?? 1);
  const absNum =
    typeof episode?.absoluteEpisode === 'number' && episode.absoluteEpisode > 0
      ? episode.absoluteEpisode
      : undefined;
  const hasGenuineAbsolute = absNum !== undefined && (season === 1 || absNum > episodeNum);

  const effectiveImdbId = episode?.imdbId ?? seasonIds?.imdbId ?? rootIds?.imdbId ?? imdbId;
  const effectiveImdbSeason =
    episode?.imdbSeason !== undefined && episode.imdbSeason >= 0
      ? episode.imdbSeason
      : seasonIds?.imdbSeason !== undefined && seasonIds.imdbSeason >= 0
        ? seasonIds.imdbSeason
        : rootIds?.imdbSeason !== undefined && rootIds.imdbSeason >= 0
          ? rootIds.imdbSeason
          : season;
  const effectiveImdbEp =
    episode?.imdbEpisode !== undefined && episode.imdbEpisode > 0
      ? episode.imdbEpisode
      : episodeNum;

  const targetIds: string[] = [];

  if (!isSeries) {
    if (effectiveImdbId) targetIds.push(effectiveImdbId);
    if (
      episode?.id &&
      (!effectiveImdbId || !episode.id.startsWith('tt') || episode.id.startsWith(effectiveImdbId))
    ) {
      targetIds.push(episode.id);
    }
    if (!effectiveImdbId || !metaId.startsWith('tt') || metaId === effectiveImdbId) {
      targetIds.push(metaId);
    }
    if (rootIds?.anilistId) targetIds.push(`anilist:${rootIds.anilistId}`);
    if (rootIds?.malId) targetIds.push(`mal:${rootIds.malId}`);
    if (rootIds?.kitsuId) targetIds.push(`kitsu:${rootIds.kitsuId}`);
    return Array.from(new Set(targetIds.filter(Boolean)));
  }

  // 1. IMDb com temporada/episódio exatos do TVDB (ex.: tt1480925:5:1 para Owarimonogatari 2017)
  if (effectiveImdbId) {
    targetIds.push(`${effectiveImdbId}:${effectiveImdbSeason}:${effectiveImdbEp}`);
  }

  // 2. ID nativo do episódio (ex.: anilist:97940:2:2 ou tt...:5:1 compatível)
  if (
    episode?.id &&
    (!effectiveImdbId ||
      !episode.id.startsWith('tt') ||
      episode.id === `${effectiveImdbId}:${effectiveImdbSeason}:${effectiveImdbEp}`)
  ) {
    targetIds.push(episode.id);
  }

  // 3. IDs próprios da temporada solicitada (ex.: Black Clover T2 tem anilist:195604 / kitsu:50024 / mal:61967)
  if (season > 1 && seasonIds) {
    if (seasonIds.kitsuId) {
      targetIds.push(`kitsu:${seasonIds.kitsuId}:${episodeNum}`);
    }
    if (seasonIds.anilistId) {
      targetIds.push(`anilist:${seasonIds.anilistId}:1:${episodeNum}`);
      targetIds.push(`anilist:${seasonIds.anilistId}:${season}:${episodeNum}`);
    }
    if (seasonIds.malId) {
      targetIds.push(`mal:${seasonIds.malId}:1:${episodeNum}`);
      targetIds.push(`mal:${seasonIds.malId}:${season}:${episodeNum}`);
    }
  }

  // 4. IDs da série raiz — protegidos para nunca consultar T1 com número relativo quando season > 1
  const rootAnilist = rootIds?.anilistId;
  const rootMal = rootIds?.malId;
  const rootKitsu = rootIds?.kitsuId;

  if (season === 1) {
    if (
      metaId.includes(':') &&
      metaId.split(':').length >= 3 &&
      (!effectiveImdbId || !metaId.startsWith('tt') || metaId === `${effectiveImdbId}:${effectiveImdbSeason}:${effectiveImdbEp}`)
    ) {
      targetIds.push(metaId);
    }
    if (rootAnilist) {
      targetIds.push(`anilist:${rootAnilist}:1:${episodeNum}`);
      if (absNum && absNum !== episodeNum) {
        targetIds.push(`anilist:${rootAnilist}:1:${absNum}`);
      }
    }
    if (rootMal) {
      targetIds.push(`mal:${rootMal}:1:${episodeNum}`);
    }
    if (rootKitsu) {
      targetIds.push(`kitsu:${rootKitsu}:${absNum ?? episodeNum}`);
    }
  } else {
    if (rootAnilist) {
      targetIds.push(`anilist:${rootAnilist}:${season}:${episodeNum}`);
      if (hasGenuineAbsolute && absNum) {
        targetIds.push(`anilist:${rootAnilist}:1:${absNum}`);
      }
    }
    if (rootMal) {
      targetIds.push(`mal:${rootMal}:${season}:${episodeNum}`);
    }
    // Só consulta kitsu da série raiz em temporadas >= 2 usando número absoluto real (ex.: Ep 172),
    // ou se o Kitsu ID da temporada for o mesmo da raiz. Nunca envia kitsu:<T1>:<epRelativo>.
    if (rootKitsu) {
      const sameAsSeasonKitsu =
        seasonIds?.kitsuId !== undefined && String(seasonIds.kitsuId) === String(rootKitsu);
      if (hasGenuineAbsolute && absNum) {
        targetIds.push(`kitsu:${rootKitsu}:${absNum}`);
      } else if (sameAsSeasonKitsu) {
        targetIds.push(`kitsu:${rootKitsu}:${episodeNum}`);
      }
    }
  }

  return Array.from(new Set(targetIds.filter(Boolean)));
}

/**
 * Verifica se um addon de stream declara suporte ao tipo e prefixo de ID consultado.
 */
export function addonSupportsVideoId(
  addon: Pick<InstalledAddon, 'manifest'>,
  type: MediaType,
  videoId: string,
): boolean {
  const streamRes = addon.manifest.resources.find((r) =>
    typeof r === 'string' ? r === 'stream' : r.name === 'stream',
  );
  if (!streamRes) return false;

  if (typeof streamRes !== 'string') {
    if (Array.isArray(streamRes.types) && streamRes.types.length > 0) {
      const acceptsType =
        streamRes.types.includes(type) || (type === 'series' && streamRes.types.includes('anime'));
      if (!acceptsType) return false;
    }
    if (Array.isArray(streamRes.idPrefixes) && streamRes.idPrefixes.length > 0) {
      return streamRes.idPrefixes.some((p) => videoId.startsWith(p));
    }
  }

  const prefixes = addon.manifest.idPrefixes;
  if (Array.isArray(prefixes) && prefixes.length > 0) {
    return prefixes.some((p) => videoId.startsWith(p));
  }
  return true;
}

/**
 * Garante que a reprodução automática de um episódio de série nunca escolha
 * streams explicitamente marcados como de outra temporada/episódio.
 */
export function selectStreamsForAutoPlay(
  detailed: FilteredStreamsResult,
  type: MediaType,
  hasEpisode: boolean,
): StreamItem[] {
  if (detailed.matched.length > 0) return detailed.matched;
  if (type === 'series' && hasEpisode) return [];
  return detailed.mismatched;
}

export interface StreamCacheEntryLike {
  ts: number;
  streams: StreamItem[];
  incomplete: boolean;
}

/**
 * Decide se um novo resultado de busca de fontes deve substituir uma entrada existente em cache.
 * Impede que respostas parciais (ex.: quando um addon lento como FrostStream dá timeout)
 * sobrescrevam um cache completo ainda válido.
 */
export function shouldReplaceStreamCacheEntry(
  prev: StreamCacheEntryLike | undefined,
  next: StreamCacheEntryLike,
  now: number,
  completeTtlMs = 5 * 60 * 1000,
): boolean {
  if (!prev) return true;
  const prevFreshComplete = !prev.incomplete && prev.streams.length > 0 && now - prev.ts < completeTtlMs;
  if (prevFreshComplete && next.incomplete) {
    return false;
  }
  if (!next.incomplete && next.streams.length > 0) {
    return true;
  }
  if (next.streams.length === 0) {
    return false;
  }
  if (!prevFreshComplete) {
    return next.streams.length >= prev.streams.length || now - prev.ts >= completeTtlMs;
  }
  return true;
}

/**
 * Calcula o timeout apropriado por addon de stream (FrostStream pode levar ~10-20s em cold start).
 */
export function getAddonStreamTimeoutMs(addonId: string): number {
  if (addonId === 'com.froststream') return 30000;
  return 8500;
}
