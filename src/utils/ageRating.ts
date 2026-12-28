import type { MetaPreview } from '../types/nuvio';

export type AgeRatingCode = 'L' | '10' | '12' | '14' | '16' | '18';

export interface AgeRatingMeta {
  code: AgeRatingCode;
  shortLabel: string;
  titleLabel: string;
  description: string;
  bg: string;
  text: string;
  border?: string;
}

export const AGE_RATING_ORDER: AgeRatingCode[] = ['L', '10', '12', '14', '16', '18'];

export const AGE_RATING_INFO: Record<AgeRatingCode, AgeRatingMeta> = {
  L: {
    code: 'L',
    shortLabel: 'L',
    titleLabel: 'Livre',
    description: 'Livre para todos os públicos',
    bg: '#0C9447',
    text: '#FFFFFF',
  },
  '10': {
    code: '10',
    shortLabel: '10',
    titleLabel: '10+',
    description: 'Não recomendado para menores de 10 anos',
    bg: '#0072BC',
    text: '#FFFFFF',
  },
  '12': {
    code: '12',
    shortLabel: '12',
    titleLabel: '12+',
    description: 'Não recomendado para menores de 12 anos',
    bg: '#F8C300',
    text: '#090909',
  },
  '14': {
    code: '14',
    shortLabel: '14',
    titleLabel: '14+',
    description: 'Não recomendado para menores de 14 anos',
    bg: '#E66A14',
    text: '#FFFFFF',
  },
  '16': {
    code: '16',
    shortLabel: '16',
    titleLabel: '16+',
    description: 'Não recomendado para menores de 16 anos',
    bg: '#D31F26',
    text: '#FFFFFF',
  },
  '18': {
    code: '18',
    shortLabel: '18',
    titleLabel: '18+',
    description: 'Não recomendado para menores de 18 anos',
    bg: '#111113',
    text: '#FFFFFF',
    border: 'rgba(255,255,255,0.45)',
  },
};

export function normalizeAgeRating(raw?: string | null): AgeRatingCode | undefined {
  if (!raw) return undefined;
  const val = raw.trim().toUpperCase();
  if (!val) return undefined;

  if (
    val === 'L' ||
    val === 'LIVRE' ||
    val === 'AL' ||
    val === 'G' ||
    val === 'ALL' ||
    val === 'TV-G' ||
    val === 'TV-Y'
  ) {
    return 'L';
  }
  if (val === '10' || val === '10+' || val === 'PG' || val === 'TV-Y7' || val === 'TV-PG') {
    return '10';
  }
  if (val === '12' || val === '12+' || val === 'PG-13' || val.startsWith('PG-13')) {
    return '12';
  }
  if (val === '14' || val === '14+' || val === 'TV-14') {
    return '14';
  }
  if (
    val === '16' ||
    val === '16+' ||
    val === 'TV-MA' ||
    val === 'R' ||
    val.startsWith('R - 17') ||
    val.startsWith('R-17')
  ) {
    return '16';
  }
  if (
    val === '18' ||
    val === '18+' ||
    val === 'NC-17' ||
    val === 'R+' ||
    val.startsWith('R+') ||
    val === 'RX'
  ) {
    return '18';
  }

  return undefined;
}

export interface AgeClassifyInput {
  certification?: string | null;
  isAdult?: boolean | null;
  genres?: string[] | null;
  tags?: Array<{ name?: string | null; rank?: number | null; isAdult?: boolean | null }> | null;
  studios?: string[] | null;
}

export function classifyAnimeAgeRating(input: AgeClassifyInput): AgeRatingCode {
  const direct = normalizeAgeRating(input.certification);
  if (direct) return direct;

  if (input.isAdult) return '18';

  const genres = new Set(
    (input.genres ?? [])
      .filter(Boolean)
      .map((g) =>
        g
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim(),
      ),
  );

  const tagRanks = new Map<string, number>();
  for (const tag of input.tags ?? []) {
    if (tag.isAdult) return '18';
    if (!tag.name) continue;
    const key = tag.name.toLowerCase().trim();
    const rank = typeof tag.rank === 'number' ? tag.rank : 60;
    const prev = tagRanks.get(key) ?? 0;
    if (rank > prev) tagRanks.set(key, rank);
  }

  const hasTag = (name: string, minRank = 40) => (tagRanks.get(name) ?? 0) >= minRank;

  // 18+ : conteúdo adulto explícito ou violência extrema
  if (
    hasTag('hentai', 1) ||
    hasTag('erotica', 1) ||
    hasTag('torture', 65) ||
    hasTag('gore', 75) ||
    hasTag('body horror', 80) ||
    hasTag('cannibalism', 70) ||
    hasTag('sexual content', 80)
  ) {
    return '18';
  }

  const hasTerror = genres.has('horror') || genres.has('terror');
  const hasEcchi = genres.has('ecchi');
  const hasThriller = genres.has('thriller') || genres.has('suspense');
  const hasAction = genres.has('action') || genres.has('acao');
  const hasDrama = genres.has('drama');
  const hasPsychological = genres.has('psychological') || genres.has('psicologico');
  const hasMystery = genres.has('mystery') || genres.has('misterio');
  const hasSupernatural = genres.has('supernatural') || genres.has('sobrenatural');

  // 16+ : terror intenso, ecchi explícito, violência pesada, drogas, crime
  if (
    hasTerror ||
    hasEcchi ||
    hasTag('gore', 45) ||
    hasTag('nudity', 55) ||
    hasTag('sexual content', 50) ||
    hasTag('drugs', 60) ||
    hasTag('suicide', 55) ||
    hasTag('yakuza', 55) ||
    hasTag('crime', 60) ||
    hasTag('death game', 65) ||
    hasTag('assassins', 65) ||
    hasTag('gambling', 65) ||
    (hasTag('violence', 65) && (hasAction || hasThriller || hasPsychological)) ||
    (hasTag('seinen', 50) && (hasAction || hasThriller || hasPsychological || hasDrama)) ||
    (hasThriller && hasPsychological)
  ) {
    return '16';
  }

  // 14+ : ação de combate, mistério intenso, psicológico, sobrenatural, shonen de batalha
  if (
    hasAction ||
    hasPsychological ||
    hasThriller ||
    hasSupernatural ||
    hasMystery ||
    hasTag('shounen', 55) ||
    hasTag('martial arts', 50) ||
    hasTag('swordplay', 50) ||
    hasTag('war', 55) ||
    hasTag('military', 55) ||
    hasTag('demons', 50) ||
    hasTag('vampire', 50) ||
    hasTag('survival', 55) ||
    hasTag('guns', 55) ||
    hasTag('battle royale', 50) ||
    hasTag('dark fantasy', 50) ||
    hasTag('tragedy', 60)
  ) {
    return '14';
  }

  // 12+ : aventura com drama, fantasia, sci-fi, mecha, romance escolar
  if (
    genres.has('adventure') ||
    genres.has('aventura') ||
    genres.has('fantasy') ||
    genres.has('fantasia') ||
    genres.has('sci-fi') ||
    genres.has('ficcao cientifica') ||
    genres.has('mecha') ||
    genres.has('drama') ||
    genres.has('romance') ||
    hasTag('isekai', 50) ||
    hasTag('shoujo', 50) ||
    hasTag('josei', 50) ||
    hasTag('magic', 50)
  ) {
    return '12';
  }

  // Livre (L) : infantil, educativo ou slice of life / música leves
  if (
    hasTag('kids', 40) ||
    hasTag('family friendly', 40) ||
    hasTag('educational', 40) ||
    hasTag('iyashikei', 55)
  ) {
    return 'L';
  }

  const isGhibli = (input.studios ?? []).some((s) => /ghibli/i.test(s));
  if (isGhibli && !hasAction && !hasDrama) {
    return 'L';
  }

  if (
    (genres.has('slice of life') || genres.has('music') || genres.has('musica')) &&
    !hasDrama
  ) {
    return 'L';
  }

  // 10+ : comédia, esportes, mahou shoujo leves
  if (
    genres.has('comedy') ||
    genres.has('comedia') ||
    genres.has('sports') ||
    genres.has('esportes') ||
    genres.has('mahou shoujo')
  ) {
    return '10';
  }

  return '12';
}

export function resolveAnimeAgeRating(meta?: Partial<MetaPreview> | null): AgeRatingCode {
  if (!meta) return '12';
  const normalized = normalizeAgeRating(meta.certification);
  if (normalized) return normalized;
  return classifyAnimeAgeRating({
    genres: meta.genres,
    studios: meta.studios,
  });
}
