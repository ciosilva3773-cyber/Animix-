import {
  CalendarEntry,
  CastMember,
  EpisodeVideo,
  HomeRowShape,
  LibraryItem,
  MetaPreview,
  PersonProfile,
  SeasonInfo,
  XperienceFolder,
} from '../types/nuvio';
import {
  cleanSourceMetaText,
  createTimeoutSignal,
  getCachedPt,
  translateBatchToPtBr,
} from './translatePt';
import { classifyAnimeAgeRating } from '../utils/ageRating';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

// Mapeamento dos gêneros do AniList para pt-BR mantendo consistência na interface
export const GENRE_PT_MAP: Record<string, string> = {
  Action: 'Ação',
  Adventure: 'Aventura',
  Comedy: 'Comédia',
  Drama: 'Drama',
  Ecchi: 'Ecchi',
  Fantasy: 'Fantasia',
  Horror: 'Terror',
  'Mahou Shoujo': 'Garotas Mágicas',
  Mecha: 'Mecha',
  Music: 'Música',
  Mystery: 'Mistério',
  Psychological: 'Psicológico',
  Romance: 'Romance',
  'Sci-Fi': 'Ficção Científica',
  'Slice of Life': 'Cotidiano',
  Sports: 'Esportes',
  Supernatural: 'Sobrenatural',
  Thriller: 'Suspense',
};

export const FORMAT_PT_MAP: Record<string, string> = {
  MOVIE: 'FILME',
  TV: 'ANIME',
  TV_SHORT: 'CURTA',
  SPECIAL: 'ESPECIAL',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'MÚSICA',
};

const PT_BR_TITLE_MAP: Record<string, string> = {
  'a silent voice': 'A Voz do Silêncio',
  'koe no katachi': 'A Voz do Silêncio',
  'spirited away': 'A Viagem de Chihiro',
  'sen to chihiro no kamikakushi': 'A Viagem de Chihiro',
  'howls moving castle': 'O Castelo Animado',
  'howl s moving castle': 'O Castelo Animado',
  'my neighbor totoro': 'Meu Amigo Totoro',
  'grave of the fireflies': 'Túmulo dos Vagalumes',
  'kikis delivery service': 'O Serviço de Entregas da Kiki',
  'kiki s delivery service': 'O Serviço de Entregas da Kiki',
  'the boy and the heron': 'O Menino e a Garça',
  'your name': 'Seu Nome',
  'kimi no na wa': 'Seu Nome',
  'weathering with you': 'O Tempo com Você',
  'tenki no ko': 'O Tempo com Você',
  '5 centimeters per second': '5 Centímetros por Segundo',
  'i want to eat your pancreas': 'Quero Comer Seu Pâncreas',
  'josee the tiger and the fish': 'Josee, o Tigre e os Peixes',
  ponyo: 'Ponyo: Uma Amizade que Veio do Mar',
  'princess mononoke': 'Princesa Mononoke',
  'the wind rises': 'Vidas ao Vento',
  'castle in the sky': 'O Castelo no Céu',
  'nausicaa of the valley of the wind': 'Nausicaä do Vale do Vento',
  'whisper of the heart': 'Sussurros do Coração',
  'the secret world of arrietty': 'O Mundo dos Pequeninos',
  'when marnie was there': 'As Memórias de Marnie',
  'the tale of the princess kaguya': 'O Conto da Princesa Kaguya',
  'porco rosso': 'Porco Rosso: O Último Herói Romântico',
  'a whisker away': 'Olhos de Gato',
  'violet evergarden the movie': 'Violet Evergarden: O Filme',
  'the girl who leapt through time': 'A Garota que Conquistou o Tempo',
  'summer wars': 'Guerras de Verão',
  'wolf children': 'Crianças Lobo',
  'the garden of words': 'O Jardim das Palavras',
  'suzume': 'Suzume',
};

function localizeAnimeDisplayTitle(rawTitle: string): string {
  const key = rawTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return PT_BR_TITLE_MAP[key] ?? rawTitle;
}

const SEASON_PT_MAP: Record<string, string> = {
  WINTER: 'Inverno',
  SPRING: 'Primavera',
  SUMMER: 'Verão',
  FALL: 'Outono',
};

const STATUS_PT_MAP: Record<string, string> = {
  RELEASING: 'Simulcast',
  FINISHED: 'Finalizado',
  NOT_YET_RELEASED: 'Em breve',
  CANCELLED: 'Cancelado',
  HIATUS: 'Hiato',
};

function translateStaffRole(role: string): string {
  if (!role) return 'Direção';
  if (/chief director/i.test(role)) return 'Direção Geral';
  if (/assistant director/i.test(role)) return 'Assistente de Direção';
  if (/episode director/i.test(role)) return 'Direção de Episódio';
  if (/director/i.test(role)) return 'Direção';
  if (/original creator/i.test(role)) return 'Criador Original';
  if (/series composition/i.test(role)) return 'Roteiro / Composição';
  if (/character design/i.test(role)) return 'Design de Personagens';
  if (/music/i.test(role)) return 'Trilha Sonora';
  return role;
}

// Definições reais baseadas diretamente no perfil Xperience enviado pelo usuário
export interface XperienceRowConfig {
  id: string;
  title: string;
  subtitle: string;
  type: 'movie' | 'series';
  defaultShape: HomeRowShape;
}

export const XPERIENCE_ANIME_ROWS: XperienceRowConfig[] = [
  {
    id: 'anime_trending_series',
    title: 'Animes em Alta',
    subtitle: '',
    type: 'series',
    defaultShape: 'ranked',
  },
  {
    id: 'kb_crunchyroll_top50_series',
    title: 'Mais Populares',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_favorites',
    title: 'Favoritos do Público',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'streaming_hidive_series',
    title: 'Exibindo Agora',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_this_season',
    title: 'Destaques da Temporada',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_upcoming_series',
    title: 'Em Breve',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_trending_movies',
    title: 'Filmes em Alta',
    subtitle: '',
    type: 'movie',
    defaultShape: 'poster',
  },
  {
    id: 'anime_action_shonen',
    title: 'Ação & Adrenalina',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_adventure',
    title: 'Aventura & Exploração',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_fantasy_isekai',
    title: 'Fantasia & Mundos Mágicos',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_romance_drama',
    title: 'Romance & Drama',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_mystery_thriller',
    title: 'Mistério & Suspense',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_scifi_mecha',
    title: 'Ficção Científica & Mecha',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_comedy_slice',
    title: 'Comédia & Cotidiano',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_sports',
    title: 'Esportes',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_horror_supernatural',
    title: 'Terror & Sobrenatural',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_best_series',
    title: 'Aclamados pela Crítica',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
  {
    id: 'anime_best_movies',
    title: 'Melhores Filmes de Anime',
    subtitle: '',
    type: 'movie',
    defaultShape: 'poster',
  },
  {
    id: 'anime_ghibli',
    title: 'Studio Ghibli',
    subtitle: '',
    type: 'movie',
    defaultShape: 'poster',
  },
  {
    id: 'anime_classics',
    title: 'Clássicos Atemporais',
    subtitle: '',
    type: 'series',
    defaultShape: 'poster',
  },
];

// 12 pastas reais de anime do perfil (identidade visual Dark Cinematográfico em pt-BR)
export const XPERIENCE_ANIME_FOLDERS: XperienceFolder[] = [
  {
    id: '37c16f7e-cc7f-43e5-9241-7f49c80eacd3',
    title: 'Mais Avaliados',
    slug: 'anime.top_rated',
    subtitle: 'Melhores notas',
    accent: '#F59E0B',
    gradient: 'linear-gradient(135deg, #1E1912 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_toprated_movies', 'anime_toprated_series'],
  },
  {
    id: 'f5e1998c-81f5-47a8-9da4-43424de8c437',
    title: 'Lançamentos',
    slug: 'anime.latest_release',
    subtitle: 'Chegaram agora',
    accent: '#E52338',
    gradient: 'linear-gradient(135deg, #241216 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_latest_movies', 'anime_latest_series'],
  },
  {
    id: '65875c2a-de09-4e82-add8-05f9c58c3e1d',
    title: 'Em Alta',
    slug: 'anime.trending',
    subtitle: 'Tendência global',
    accent: '#F97316',
    gradient: 'linear-gradient(135deg, #231610 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_trending_movies', 'anime_trending_series'],
  },
  {
    id: 'b8a01b91-9328-4b47-854d-5030216813e5',
    title: 'Mais Populares',
    slug: 'anime.most_popular',
    subtitle: 'Favoritos da comunidade',
    accent: '#38BDF8',
    gradient: 'linear-gradient(135deg, #101C24 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_best_movies', 'anime_best_series'],
  },
  {
    id: 'edc3b019-02b7-4d30-b68b-692a23c7220b',
    title: 'Em Breve',
    slug: 'anime.upcoming',
    subtitle: 'Próximas estreias',
    accent: '#A78BFA',
    gradient: 'linear-gradient(135deg, #191526 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_upcoming_movies', 'anime_upcoming_series'],
  },
  {
    id: 'a1dca7a9-85d7-40bc-8250-50dc664b655c',
    title: 'Exibindo Agora',
    slug: 'anime.airing_now',
    subtitle: 'Novos episódios',
    accent: '#10B981',
    gradient: 'linear-gradient(135deg, #101E1A 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_airing_series'],
  },
  {
    id: '248d9edf-377b-4c63-b027-b5b7fa500614',
    title: 'Temporada Passada',
    slug: 'anime.last_season',
    subtitle: 'Destaques anteriores',
    accent: '#94A3B8',
    gradient: 'linear-gradient(135deg, #171A20 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['mal_last_season_movies', 'mal_last_season_series'],
  },
  {
    id: 'a2740cf0-1b12-4a64-93f2-6582d5c97662',
    title: 'Esta Temporada',
    slug: 'anime.this_season',
    subtitle: 'Lançamentos atuais',
    accent: '#EC4899',
    gradient: 'linear-gradient(135deg, #22131C 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['mal_current_season_movies', 'mal_current_season_series'],
  },
  {
    id: '082efa62-aefb-48f2-9683-b5c8fe5f8ce7',
    title: 'Próxima Temporada',
    slug: 'anime.next_season',
    subtitle: 'Confirmados',
    accent: '#6366F1',
    gradient: 'linear-gradient(135deg, #141628 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['mal_next_season_movies', 'mal_next_season_series'],
  },
  {
    id: '532dfcc9-211f-4064-a269-1b5be741aad3',
    title: 'Studio Ghibli',
    slug: 'anime.ghibli',
    subtitle: 'Coleção clássica',
    accent: '#2DD4BF',
    gradient: 'linear-gradient(135deg, #10201E 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['anime_ghibli'],
  },
  {
    id: 'df5b6495-6ae6-4511-8d4a-3eeff1dda366',
    title: 'Crunchyroll Top 10',
    slug: 'anime.crunchyroll_top50',
    subtitle: 'Mais assistidos',
    accent: '#FB923C',
    gradient: 'linear-gradient(135deg, #251710 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['kb_crunchyroll_top50_series'],
  },
  {
    id: '8b8bbe8c-a1a9-4567-b343-44a7cb786890',
    title: 'HIDIVE',
    slug: 'anime.hidive',
    subtitle: 'Simulcasts exclusivos',
    accent: '#22D3EE',
    gradient: 'linear-gradient(135deg, #101D22 0%, #141416 55%, #0E0E10 100%)',
    catalogIds: ['streaming_hidive_series'],
  },
];

interface AniListMedia {
  id: number;
  idMal?: number | null;
  type?: string | null;
  title?: { english?: string | null; romaji?: string | null; native?: string | null };
  synonyms?: string[] | null;
  coverImage?: { extraLarge?: string | null; large?: string | null };
  bannerImage?: string | null;
  description?: string | null;
  genres?: string[] | null;
  isAdult?: boolean | null;
  tags?: Array<{ name?: string | null; rank?: number | null; isAdult?: boolean | null }> | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  duration?: number | null;
  season?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  averageScore?: number | null;
  meanScore?: number | null;
  studios?: { nodes?: Array<{ name?: string | null }> | null } | null;
  nextAiringEpisode?: { episode?: number | null; airingAt?: number | null } | null;
  airingSchedule?: {
    nodes?: Array<{ episode?: number | null; airingAt?: number | null }> | null;
  } | null;
  characters?: {
    edges?: Array<{
      role?: string | null;
      node?: { id?: number | null; name?: { full?: string | null } | null } | null;
      voiceActors?: Array<{
        id?: number | null;
        name?: { full?: string | null } | null;
        image?: { large?: string | null } | null;
        description?: string | null;
        languageV2?: string | null;
      }> | null;
    }> | null;
  } | null;
  staff?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number | null;
        name?: { full?: string | null } | null;
        image?: { large?: string | null } | null;
        description?: string | null;
      } | null;
    }> | null;
  } | null;
  recommendations?: {
    nodes?: Array<{ mediaRecommendation?: AniListMedia | null }> | null;
  } | null;
  relations?: {
    edges?: Array<{
      relationType?: string | null;
      node?: AniListMedia | null;
    }> | null;
  } | null;
}

const SERIES_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);

const MEDIA_CARD_FIELDS = `
  id
  idMal
  title { english romaji native }
  synonyms
  coverImage { extraLarge large }
  bannerImage
  description(asHtml: false)
  genres
  isAdult
  tags { name rank isAdult }
  format
  status
  episodes
  duration
  season
  seasonYear
  startDate { year month day }
  averageScore
  meanScore
  studios(isMain: true) { nodes { name } }
  nextAiringEpisode { episode airingAt }
  relations {
    edges {
      relationType
      node {
        id
        type
        format
        seasonYear
        startDate { year }
        episodes
        title { english romaji }
      }
    }
  }
`;

function stripPlainText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatDurationLabel(minutes?: number | null, isMovie?: boolean, episodes?: number | null): string | undefined {
  if (isMovie && minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }
  if (episodes) {
    return `${episodes} ep${minutes ? ` · ${minutes}m` : ''}`;
  }
  return minutes ? `${minutes} min` : undefined;
}

export function stripSeasonSuffix(raw: string): string {
  let cleaned = raw.trim();
  for (let i = 0; i < 3; i++) {
    const next = cleaned
      .replace(
        /\s*(?:[:\-–]\s*)?(?:\d+(?:st|nd|rd|th)\s+Season|Season\s+\d+|\d+ª\s+Temporada|Temporada\s+\d+|The\s+Final\s+Season|Final\s+Season|Temporada\s+Final|The\s+Final\s+Chapters|Final\s+Chapters|Part\s+\d+|Parte\s+\d+|Cour\s+\d+)\b.*$/i,
        '',
      )
      .replace(/\s*(?:[:\-–]\s*)?(?:II|III|IV|V|VI|VII|VIII|R2)\s*$/, '')
      .replace(/\s+[2-9]\s*$/, '')
      .replace(/[:\-–\s]+$/, '')
      .trim();
    if (next === cleaned || next.length < 2) break;
    cleaned = next;
  }
  return cleaned.length >= 2 ? cleaned : raw.trim();
}

export function normalizeSeriesKey(value: string): string {
  return stripSeasonSuffix(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function sharesSeriesStem(a?: AniListMedia | null, b?: AniListMedia | null): boolean {
  const keysA = [a?.title?.english, a?.title?.romaji]
    .filter((t): t is string => Boolean(t && t.trim()))
    .map((t) => normalizeSeriesKey(t))
    .filter((k) => k.length >= 4);
  const keysB = [b?.title?.english, b?.title?.romaji]
    .filter((t): t is string => Boolean(t && t.trim()))
    .map((t) => normalizeSeriesKey(t))
    .filter((k) => k.length >= 4);
  return keysA.some((ka) => keysB.some((kb) => ka === kb || ka.includes(kb) || kb.includes(ka)));
}

function getMediaYear(m?: AniListMedia | null): number | null {
  const y = m?.startDate?.year || m?.seasonYear;
  return typeof y === 'number' && y > 1900 ? y : null;
}

/**
 * Evita que prequels/spin-offs cronológicos lançados depois (ex.: MONSTERS 2024 vs One Piece 1999)
 * ou ONAs de título distinto sejam tratados como temporadas da mesma série principal.
 */
function isCompatibleSeasonRelation(
  anchor: AniListMedia,
  candidate: AniListMedia | null | undefined,
  relationType?: string | null,
): boolean {
  if (!candidate?.id || candidate.type !== 'ANIME') return false;
  if (!candidate.format || !SERIES_FORMATS.has(candidate.format)) return false;
  if (relationType !== 'PREQUEL' && relationType !== 'SEQUEL') return false;

  const sameTitle = sharesSeriesStem(anchor, candidate);
  if (anchor.format && candidate.format !== anchor.format && !sameTitle) {
    return false;
  }

  const anchorYear = getMediaYear(anchor);
  const candYear = getMediaYear(candidate);
  if (anchorYear && candYear) {
    if (relationType === 'PREQUEL' && candYear > anchorYear) return false;
    if (relationType === 'SEQUEL' && candYear < anchorYear) return false;
  }

  return true;
}

function mapAniListToMeta(m: AniListMedia): MetaPreview {
  const isMovie = m.format === 'MOVIE';
  const rawTitle = m.title?.english || m.title?.romaji || 'Anime';

  const seriesRelations = (m.relations?.edges ?? []).filter((e) =>
    isCompatibleSeasonRelation(m, e.node, e.relationType),
  );
  const prequelNode = seriesRelations.find((e) => e.relationType === 'PREQUEL')?.node;
  const hasPrequel = Boolean(!isMovie && prequelNode);

  // Se for continuação real da série, mantém o nome base da série unificada no card
  const baseTitle = hasPrequel
    ? stripSeasonSuffix(
        prequelNode?.title?.english || prequelNode?.title?.romaji || rawTitle,
      )
    : rawTitle;
  const title = localizeAnimeDisplayTitle(baseTitle);

  const year = String(m.seasonYear || m.startDate?.year || '');
  const score10 = m.averageScore ? Number((m.averageScore / 10).toFixed(2)) : m.meanScore ? Number((m.meanScore / 10).toFixed(2)) : undefined;
  const genres = (m.genres ?? []).map((g) => GENRE_PT_MAP[g] ?? g);
  const seasonLabel =
    m.season && m.seasonYear ? `${SEASON_PT_MAP[m.season] ?? m.season} ${m.seasonYear}` : year || undefined;
  const studios = (m.studios?.nodes ?? [])
    .map((s) => s.name)
    .filter((n): n is string => Boolean(n));
  const poster = m.coverImage?.extraLarge || m.coverImage?.large || undefined;
  const background = m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large || undefined;

  const relationTitles = seriesRelations.flatMap((e) => [
    e.node?.title?.english,
    e.node?.title?.romaji,
  ]);
  const altTitles = Array.from(
    new Set(
      [title, rawTitle, m.title?.romaji, m.title?.english, m.title?.native, ...(m.synonyms ?? []), ...relationTitles]
        .filter((t): t is string => Boolean(t && t.trim()))
        .map((t) => t.trim()),
    ),
  );

  const relatedSeasonIds = Array.from(
    new Set([
      m.id,
      ...seriesRelations
        .map((e) => e.node?.id)
        .filter((id): id is number => typeof id === 'number'),
    ]),
  );

  const rawDesc = cleanSourceMetaText(stripPlainText(m.description));
  const cachedDesc = rawDesc ? getCachedPt(rawDesc) : undefined;
  const formatBadge =
    (m.format ? FORMAT_PT_MAP[m.format] : undefined) ?? (isMovie ? 'FILME' : 'ANIME');

  return {
    id: `anilist:${m.id}`,
    type: isMovie ? 'movie' : 'series',
    name: title,
    altTitles: altTitles.length > 0 ? altTitles : undefined,
    year,
    poster,
    background,
    description: cachedDesc || rawDesc,
    genres: genres.length > 0 ? genres : ['Anime'],
    runtime: formatDurationLabel(m.duration, isMovie, m.episodes),
    runtimeMinutes: m.duration ?? (isMovie ? 105 : 24),
    badges: [formatBadge, 'HD'],
    audioTags: ['LEG'],
    imdbRating: score10,
    ratings: score10
      ? {
          mal: score10,
          imdb: Number(Math.min(9.6, score10).toFixed(1)),
          tmdb: Number(Math.min(9.5, score10).toFixed(1)),
        }
      : undefined,
    status: m.status ? (STATUS_PT_MAP[m.status] ?? m.status) : undefined,
    certification: classifyAnimeAgeRating({
      isAdult: m.isAdult,
      genres: m.genres ?? [],
      tags: m.tags ?? [],
      studios,
    }),
    studios: studios.length > 0 ? studios : undefined,
    seasonLabel,
    addonId: 'xperience.anilist',
    anilistId: m.id,
    idMal: m.idMal ?? undefined,
    totalEpisodes: m.episodes ?? undefined,
    nextAiringEpisode: m.nextAiringEpisode?.episode ?? undefined,
    nextAiringAt: m.nextAiringEpisode?.airingAt ?? undefined,
    formatLabel: formatBadge,
    relatedSeasonIds: relatedSeasonIds.length > 1 ? relatedSeasonIds : undefined,
    hasPrequel,
  };
}

/**
 * Agrupa temporadas da mesma série em um único card integrado (como no Nuvio).
 */
export function unifyAnimeSeriesList(items: MetaPreview[]): MetaPreview[] {
  const n = items.length;
  if (n <= 1) {
    return items.map((item) =>
      item.type === 'series' && !item.id.startsWith('anilist:')
        ? { ...item, name: stripSeasonSuffix(item.name) }
        : item,
    );
  }

  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const byAnilistId = new Map<number, number>();
  const bySeriesBaseName = new Map<string, number>();

  items.forEach((item, idx) => {
    if (item.type !== 'series') return;

    const ids = item.relatedSeasonIds ?? (item.anilistId ? [item.anilistId] : []);
    ids.forEach((id) => {
      const prev = byAnilistId.get(id);
      if (prev !== undefined) union(prev, idx);
      else byAnilistId.set(id, idx);
    });

    const candidateTitles = [item.name, ...(item.altTitles ?? [])];
    const seenKeysForItem = new Set<string>();
    candidateTitles.forEach((rawTitle) => {
      const baseKey = normalizeSeriesKey(rawTitle);
      if (baseKey.length < 3 || seenKeysForItem.has(baseKey)) return;
      seenKeysForItem.add(baseKey);
      const prev = bySeriesBaseName.get(baseKey);
      if (prev !== undefined) union(prev, idx);
      else bySeriesBaseName.set(baseKey, idx);
    });
  });

  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const arr = groups.get(root);
    if (arr) arr.push(i);
    else groups.set(root, [i]);
  }

  const pickBest = (indices: number[]): MetaPreview => {
    const candidates = indices.map((i) => items[i]);
    if (candidates.length === 1) {
      const single = candidates[0];
      return single.type === 'series' && !single.id.startsWith('anilist:')
        ? { ...single, name: stripSeasonSuffix(single.name) }
        : single;
    }

    const sorted = [...candidates].sort((a, b) => {
      // Prefere temporada inicial (sem prequel), depois AniList, depois título sem sufixo de temporada, depois ano mais antigo
      const preA = a.hasPrequel ? 1 : 0;
      const preB = b.hasPrequel ? 1 : 0;
      if (preA !== preB) return preA - preB;

      const srcA = a.id.startsWith('anilist:') ? 0 : 1;
      const srcB = b.id.startsWith('anilist:') ? 0 : 1;
      if (srcA !== srcB) return srcA - srcB;

      const suffixLenA = a.name.trim().length - stripSeasonSuffix(a.name).length;
      const suffixLenB = b.name.trim().length - stripSeasonSuffix(b.name).length;
      if (suffixLenA !== suffixLenB) return suffixLenA - suffixLenB;

      const yearA = parseInt(a.year || '9999', 10) || 9999;
      const yearB = parseInt(b.year || '9999', 10) || 9999;
      return yearA - yearB;
    });

    const primary = sorted[0];
    const mergedAltTitles = Array.from(
      new Set(sorted.flatMap((c) => [c.name, ...(c.altTitles ?? [])])),
    );
    const mergedRelIds = Array.from(
      new Set(sorted.flatMap((c) => c.relatedSeasonIds ?? (c.anilistId ? [c.anilistId] : []))),
    );
    const mergedKitsuId = primary.kitsuId ?? sorted.find((c) => c.kitsuId !== undefined)?.kitsuId;

    return {
      ...primary,
      name: primary.type === 'series' ? stripSeasonSuffix(primary.name) : primary.name,
      altTitles: mergedAltTitles.length > 0 ? mergedAltTitles : primary.altTitles,
      relatedSeasonIds: mergedRelIds.length > 1 ? mergedRelIds : primary.relatedSeasonIds,
      kitsuId: mergedKitsuId,
    };
  };

  const result: MetaPreview[] = [];
  const emittedGroup = new Set<number>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (emittedGroup.has(root)) continue;
    emittedGroup.add(root);
    result.push(pickBest(groups.get(root)!));
  }
  return result;
}

function getSeasonCycle(): {
  current: { season: string; year: number };
  last: { season: string; year: number };
  next: { season: string; year: number };
} {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const seasons = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
  const idx = month <= 3 ? 0 : month <= 6 ? 1 : month <= 9 ? 2 : 3;
  const prevIdx = (idx + 3) % 4;
  const nextIdx = (idx + 1) % 4;
  return {
    current: { season: seasons[idx], year },
    last: { season: seasons[prevIdx], year: prevIdx === 3 ? year - 1 : year },
    next: { season: seasons[nextIdx], year: nextIdx === 0 ? year + 1 : year },
  };
}

async function queryAniList<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: createTimeoutSignal(11000),
  });
  if (!res.ok) {
    throw new Error(`AniList HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (!json.data) {
    throw new Error(json.errors?.[0]?.message || 'Resposta inválida da API de anime.');
  }
  return json.data;
}

export async function fetchXperienceAnimeHomeCatalogs(): Promise<{
  rows: Record<string, MetaPreview[]>;
  calendar: CalendarEntry[];
}> {
  const { current } = getSeasonCycle();

  const primaryQuery = `
    query AnimixHomePrimary {
      trendingMovies: Page(perPage: 16) {
        media(type: ANIME, format: MOVIE, sort: TRENDING_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      trendingSeries: Page(perPage: 18) {
        media(type: ANIME, format: TV, sort: TRENDING_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      bestMovies: Page(perPage: 16) {
        media(type: ANIME, format: MOVIE, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      bestSeries: Page(perPage: 16) {
        media(type: ANIME, format: TV, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      ghibli: Studio(search: "Studio Ghibli") {
        media(sort: POPULARITY_DESC, perPage: 18) {
          nodes {
            ${MEDIA_CARD_FIELDS}
          }
        }
      }
      crunchyrollTop: Page(perPage: 16) {
        media(type: ANIME, format: TV, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      airingNow: Page(perPage: 18) {
        media(type: ANIME, format: TV, status: RELEASING, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      thisSeason: Page(perPage: 16) {
        media(type: ANIME, format: TV, season: ${current.season}, seasonYear: ${current.year}, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
    }
  `;

  const secondaryQuery = `
    query AnimixHomeCategories {
      favorites: Page(perPage: 16) {
        media(type: ANIME, format: TV, sort: FAVOURITES_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      upcomingSeries: Page(perPage: 14) {
        media(type: ANIME, format: TV, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      actionShonen: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Action", sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      adventure: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Adventure", sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      fantasyIsekai: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Fantasy", sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      romanceDrama: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Romance", "Drama"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      mysteryThriller: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Mystery", "Thriller", "Psychological"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      scifiMecha: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Sci-Fi", "Mecha"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      comedySlice: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Comedy", "Slice of Life"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      sports: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Sports", sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      horrorSupernatural: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Horror", "Supernatural"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      classics: Page(perPage: 14) {
        media(type: ANIME, format: TV, endDate_lesser: 20150101, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
    }
  `;

  type PrimaryPayload = {
    trendingMovies?: { media?: AniListMedia[] };
    trendingSeries?: { media?: AniListMedia[] };
    bestMovies?: { media?: AniListMedia[] };
    bestSeries?: { media?: AniListMedia[] };
    ghibli?: { media?: { nodes?: AniListMedia[] } };
    crunchyrollTop?: { media?: AniListMedia[] };
    airingNow?: { media?: AniListMedia[] };
    thisSeason?: { media?: AniListMedia[] };
  };

  type SecondaryPayload = {
    favorites?: { media?: AniListMedia[] };
    upcomingSeries?: { media?: AniListMedia[] };
    actionShonen?: { media?: AniListMedia[] };
    adventure?: { media?: AniListMedia[] };
    fantasyIsekai?: { media?: AniListMedia[] };
    romanceDrama?: { media?: AniListMedia[] };
    mysteryThriller?: { media?: AniListMedia[] };
    scifiMecha?: { media?: AniListMedia[] };
    comedySlice?: { media?: AniListMedia[] };
    sports?: { media?: AniListMedia[] };
    horrorSupernatural?: { media?: AniListMedia[] };
    classics?: { media?: AniListMedia[] };
  };

  const [primaryRes, secondaryRes] = await Promise.allSettled([
    queryAniList<PrimaryPayload>(primaryQuery),
    queryAniList<SecondaryPayload>(secondaryQuery),
  ]);

  if (primaryRes.status === 'rejected') {
    throw primaryRes.reason;
  }

  const data = primaryRes.value;
  const catData: SecondaryPayload =
    secondaryRes.status === 'fulfilled' ? secondaryRes.value : {};

  const mapList = (arr?: AniListMedia[]) =>
    unifyAnimeSeriesList((arr ?? []).filter((m) => Boolean(m?.id)).map(mapAniListToMeta));

  const trendingMovies = mapList(data.trendingMovies?.media);
  const trendingSeries = mapList(data.trendingSeries?.media);
  const bestMovies = mapList(data.bestMovies?.media);
  const bestSeries = mapList(data.bestSeries?.media);
  const ghibli = mapList(data.ghibli?.media?.nodes);
  const crunchyrollTop = mapList(data.crunchyrollTop?.media);
  const airingNow = mapList(data.airingNow?.media);
  const thisSeason = mapList(data.thisSeason?.media);

  const rows: Record<string, MetaPreview[]> = {
    anime_trending_movies: trendingMovies,
    anime_trending_series: trendingSeries,
    anime_best_movies: bestMovies,
    anime_best_series: bestSeries,
    anime_ghibli: ghibli,
    kb_crunchyroll_top50_series: crunchyrollTop,
    anime_favorites: mapList(catData.favorites?.media),
    streaming_hidive_series: airingNow,
    anime_this_season: thisSeason.length > 0 ? thisSeason : airingNow,
    anime_upcoming_series: mapList(catData.upcomingSeries?.media),
    anime_action_shonen: mapList(catData.actionShonen?.media),
    anime_adventure: mapList(catData.adventure?.media),
    anime_fantasy_isekai: mapList(catData.fantasyIsekai?.media),
    anime_romance_drama: mapList(catData.romanceDrama?.media),
    anime_mystery_thriller: mapList(catData.mysteryThriller?.media),
    anime_scifi_mecha: mapList(catData.scifiMecha?.media),
    anime_comedy_slice: mapList(catData.comedySlice?.media),
    anime_sports: mapList(catData.sports?.media),
    anime_horror_supernatural: mapList(catData.horrorSupernatural?.media),
    anime_classics: mapList(catData.classics?.media),
  };

  // Constrói calendário real com próximos episódios exibindo agora
  const seen = new Set<string>();
  const calendar: CalendarEntry[] = [];
  [...airingNow, ...trendingSeries, ...thisSeason].forEach((anime) => {
    if (!anime.nextAiringAt || !anime.nextAiringEpisode || seen.has(anime.id)) return;
    seen.add(anime.id);
    const dt = new Date(anime.nextAiringAt * 1000);
    const isoDate = dt.toISOString().slice(0, 10);
    const airTime = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    calendar.push({
      id: `cal:${anime.id}:${anime.nextAiringEpisode}`,
      metaId: anime.id,
      type: anime.type,
      seriesName: anime.name,
      episodeTitle: `Episódio ${anime.nextAiringEpisode}`,
      seasonNumber: 1,
      episodeNumber: anime.nextAiringEpisode,
      airDate: isoDate,
      airTime,
      poster: anime.poster,
      background: anime.background,
      watched: false,
    });
  });

  calendar.sort((a, b) => a.airDate.localeCompare(b.airDate));

  // Garante que os destaques do Hero e rotação de destaques já carreguem sinopse traduzida para PT-BR
  const heroCandidates = Array.from(
    new Map(
      [
        ...trendingSeries.slice(0, 6),
        ...airingNow.slice(0, 6),
        ...thisSeason.slice(0, 5),
        ...trendingMovies.slice(0, 5),
        ...bestSeries.slice(0, 4),
      ].map((m) => [m.id, m]),
    ).values(),
  );
  const descsToTranslate = heroCandidates.map((item) => item.description || '');
  if (descsToTranslate.some(Boolean)) {
    try {
      const translatedDescs = await translateBatchToPtBr(descsToTranslate);
      heroCandidates.forEach((item, idx) => {
        if (translatedDescs[idx]) {
          item.description = translatedDescs[idx];
        }
      });
    } catch {
      // mantém descrição original em caso de falha de rede
    }
  }

  return { rows, calendar: calendar.slice(0, 24) };
}

const libraryCalendarCache = new Map<string, { fetchedAt: number; entries: CalendarEntry[] }>();

export async function fetchAiringCalendarForLibrary(
  libraryItems: LibraryItem[],
): Promise<CalendarEntry[]> {
  if (!libraryItems || libraryItems.length === 0) return [];

  const anilistPairs = libraryItems
    .map((item) => {
      const m = /^anilist:(\d+)$/.exec(item.metaId);
      return m ? { id: Number(m[1]), item } : null;
    })
    .filter((v): v is { id: number; item: LibraryItem } => Boolean(v && v.id > 0));

  const malPairs = libraryItems
    .map((item) => {
      const m = /^mal:(\d+)$/.exec(item.metaId);
      return m ? { idMal: Number(m[1]), item } : null;
    })
    .filter((v): v is { idMal: number; item: LibraryItem } => Boolean(v && v.idMal > 0));

  const anilistIds = Array.from(new Set(anilistPairs.map((p) => p.id))).slice(0, 50);
  const malIds = Array.from(new Set(malPairs.map((p) => p.idMal))).slice(0, 50);

  if (anilistIds.length === 0 && malIds.length === 0) return [];

  const cacheKey = `${anilistIds.slice().sort((a, b) => a - b).join(',')}|${malIds.slice().sort((a, b) => a - b).join(',')}`;
  const cached = libraryCalendarCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60_000) {
    return cached.entries;
  }

  const query = `
    query LibraryAiringCalendar($ids: [Int], $malIds: [Int]) {
      byId: Page(perPage: 50) {
        media(id_in: $ids, type: ANIME) {
          id
          idMal
          format
          status
          title { english romaji native }
          coverImage { extraLarge large }
          bannerImage
          nextAiringEpisode { episode airingAt }
          relations {
            edges {
              relationType
              node {
                id
                type
                format
                status
                nextAiringEpisode { episode airingAt }
              }
            }
          }
        }
      }
      byMal: Page(perPage: 50) {
        media(idMal_in: $malIds, type: ANIME) {
          id
          idMal
          format
          status
          title { english romaji native }
          coverImage { extraLarge large }
          bannerImage
          nextAiringEpisode { episode airingAt }
          relations {
            edges {
              relationType
              node {
                id
                type
                format
                status
                nextAiringEpisode { episode airingAt }
              }
            }
          }
        }
      }
    }
  `;

  type CalPayload = {
    byId?: { media?: AniListMedia[] };
    byMal?: { media?: AniListMedia[] };
  };

  const data = await queryAniList<CalPayload>(query, {
    ids: anilistIds.length > 0 ? anilistIds : [-1],
    malIds: malIds.length > 0 ? malIds : [-1],
  });

  const mediaById = new Map<number, AniListMedia>();
  const mediaByMalId = new Map<number, AniListMedia>();
  [...(data.byId?.media ?? []), ...(data.byMal?.media ?? [])].forEach((m) => {
    if (!m?.id) return;
    mediaById.set(m.id, m);
    if (m.idMal) mediaByMalId.set(m.idMal, m);
  });

  const entries: Array<CalendarEntry & { _airingAt: number }> = [];
  const seenMeta = new Set<string>();

  for (const libItem of libraryItems) {
    if (seenMeta.has(libItem.metaId)) continue;
    const aniMatch = /^anilist:(\d+)$/.exec(libItem.metaId);
    const malMatch = /^mal:(\d+)$/.exec(libItem.metaId);
    const media = aniMatch
      ? mediaById.get(Number(aniMatch[1]))
      : malMatch
        ? mediaByMalId.get(Number(malMatch[1]))
        : undefined;
    if (!media) continue;

    // Verifica o próximo episódio do próprio título ou de continuação em exibição
    let nextEp = media.nextAiringEpisode;
    if (!nextEp?.airingAt || !nextEp?.episode) {
      const sequelEdge = (media.relations?.edges ?? []).find(
        (e) =>
          e.relationType === 'SEQUEL' &&
          e.node?.type === 'ANIME' &&
          e.node?.nextAiringEpisode?.airingAt &&
          e.node?.nextAiringEpisode?.episode,
      );
      nextEp = sequelEdge?.node?.nextAiringEpisode;
    }

    if (!nextEp?.airingAt || !nextEp?.episode) continue;
    seenMeta.add(libItem.metaId);

    const dt = new Date(nextEp.airingAt * 1000);
    const isoDate = dt.toISOString().slice(0, 10);
    const airTime = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    entries.push({
      id: `cal:${libItem.metaId}:${nextEp.episode}`,
      metaId: libItem.metaId,
      type: libItem.type,
      seriesName: libItem.name || media.title?.english || media.title?.romaji || 'Anime',
      episodeTitle: `Episódio ${nextEp.episode}`,
      seasonNumber: 1,
      episodeNumber: nextEp.episode,
      airDate: isoDate,
      airTime,
      poster: libItem.poster || media.coverImage?.extraLarge || media.coverImage?.large || undefined,
      background: libItem.background || media.bannerImage || libItem.poster || undefined,
      watched: false,
      _airingAt: nextEp.airingAt,
    });
  }

  entries.sort((a, b) => a._airingAt - b._airingAt);
  const clean = entries.map(({ _airingAt: _, ...rest }) => rest);
  libraryCalendarCache.set(cacheKey, { fetchedAt: Date.now(), entries: clean });
  return clean;
}

export async function fetchXperienceFolderCatalog(slug: string): Promise<MetaPreview[]> {
  const seasons = getSeasonCycle();
  let queryBody = '';

  switch (slug) {
    case 'anime.top_rated':
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: SCORE_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.latest_release':
      queryBody = `Page(perPage: 24) { media(type: ANIME, status: RELEASING, sort: START_DATE_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.trending':
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.most_popular':
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.upcoming':
      queryBody = `Page(perPage: 24) { media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.airing_now':
    case 'anime.hidive':
      queryBody = `Page(perPage: 24) { media(type: ANIME, format: TV, status: RELEASING, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.last_season':
      queryBody = `Page(perPage: 24) { media(type: ANIME, season: ${seasons.last.season}, seasonYear: ${seasons.last.year}, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.this_season':
      queryBody = `Page(perPage: 24) { media(type: ANIME, season: ${seasons.current.season}, seasonYear: ${seasons.current.year}, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.next_season':
      queryBody = `Page(perPage: 24) { media(type: ANIME, season: ${seasons.next.season}, seasonYear: ${seasons.next.year}, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    case 'anime.ghibli':
      queryBody = `Studio(search: "Studio Ghibli") { media(sort: POPULARITY_DESC, perPage: 24) { nodes { ${MEDIA_CARD_FIELDS} } } }`;
      break;
    case 'anime.crunchyroll_top50':
      queryBody = `Page(perPage: 24) { media(type: ANIME, format: TV, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
      break;
    default:
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} } }`;
  }

  const data = await queryAniList<{
    Page?: { media?: AniListMedia[] };
    Studio?: { media?: { nodes?: AniListMedia[] } };
  }>(`query Folder { ${queryBody} }`);

  const list = data.Page?.media ?? data.Studio?.media?.nodes ?? [];
  return unifyAnimeSeriesList(list.filter((m) => Boolean(m?.id)).map(mapAniListToMeta));
}

function normalizeSearchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const PT_TO_ANILIST_GENRE = new Map<string, string>([
  ...Object.entries(GENRE_PT_MAP).flatMap(([en, pt]) => [
    [normalizeSearchKey(pt), en] as [string, string],
    [normalizeSearchKey(en), en] as [string, string],
  ]),
  ['slice of life', 'Slice of Life'],
  ['mahou shoujo', 'Mahou Shoujo'],
]);

export async function searchRealAnime(search: string, genre?: string): Promise<MetaPreview[]> {
  const cleanSearch = search.trim();
  const mappedGenre = genre
    ? PT_TO_ANILIST_GENRE.get(normalizeSearchKey(genre)) ?? genre
    : PT_TO_ANILIST_GENRE.get(normalizeSearchKey(cleanSearch));
  const useGenreOnly = !genre && Boolean(mappedGenre);
  const hasSearch = !useGenreOnly && cleanSearch.length >= 2;
  const query = `
    query SearchAnime($search: String, $genre: String) {
      Page(perPage: 24) {
        media(
          type: ANIME
          isAdult: false
          ${hasSearch ? 'search: $search' : ''}
          ${mappedGenre ? 'genre: $genre' : ''}
          sort: ${hasSearch ? 'SEARCH_MATCH' : 'POPULARITY_DESC'}
        ) {
          ${MEDIA_CARD_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniList<{ Page?: { media?: AniListMedia[] } }>(query, {
    search: hasSearch ? cleanSearch : undefined,
    genre: mappedGenre || undefined,
  });

  return unifyAnimeSeriesList(
    (data.Page?.media ?? []).filter((m) => Boolean(m?.id)).map(mapAniListToMeta),
  );
}

const ANIME_DETAILS_FIELDS = `
  ${MEDIA_CARD_FIELDS}
  airingSchedule(perPage: 50) {
    nodes { episode airingAt }
  }
  characters(sort: [ROLE, RELEVANCE], perPage: 10) {
    edges {
      role
      node { id name { full } }
      voiceActors(language: JAPANESE, sort: [RELEVANCE]) {
        id
        name { full }
        image { large }
        description(asHtml: false)
      }
    }
  }
  staff(perPage: 6) {
    edges {
      role
      node {
        id
        name { full }
        image { large }
        description(asHtml: false)
      }
    }
  }
  recommendations(perPage: 10, sort: [RATING_DESC]) {
    nodes {
      mediaRecommendation {
        ${MEDIA_CARD_FIELDS}
      }
    }
  }
`;

async function fetchMediaDetailsNode(id: number): Promise<AniListMedia | null> {
  const query = `
    query AnimeDetails($id: Int!) {
      Media(id: $id, type: ANIME) {
        ${ANIME_DETAILS_FIELDS}
      }
    }
  `;
  const data = await queryAniList<{ Media?: AniListMedia }>(query, { id });
  return data.Media ?? null;
}

async function fetchSeasonBatch(ids: number[]): Promise<AniListMedia[]> {
  if (ids.length === 0) return [];
  const query = `
    query AnimeSeasonsBatch($ids: [Int]) {
      Page(perPage: 20) {
        media(id_in: $ids, type: ANIME) {
          ${MEDIA_CARD_FIELDS}
          airingSchedule(perPage: 50) {
            nodes { episode airingAt }
          }
        }
      }
    }
  `;
  const data = await queryAniList<{ Page?: { media?: AniListMedia[] } }>(query, { ids });
  return data.Page?.media ?? [];
}

interface AniZipEpisodeRaw {
  episodeNumber?: number;
  title?: Record<string, string | undefined>;
  overview?: string;
  image?: string;
  length?: number;
  airDate?: string;
}

const aniZipCache = new Map<number, Record<number, AniZipEpisodeRaw>>();

async function fetchAniZipEpisodes(anilistId: number): Promise<Record<number, AniZipEpisodeRaw>> {
  const cached = aniZipCache.get(anilistId);
  if (cached) return cached;

  try {
    const res = await fetch(`https://api.ani.zip/mappings?anilist_id=${anilistId}`, {
      signal: createTimeoutSignal(7000),
    });
    if (!res.ok) return {};
    const data = (await res.json()) as { episodes?: Record<string, AniZipEpisodeRaw> };
    const mapped: Record<number, AniZipEpisodeRaw> = {};
    if (data.episodes) {
      Object.entries(data.episodes).forEach(([key, ep]) => {
        if (!/^\d+$/.test(key)) return;
        const num = ep.episodeNumber ?? Number(key);
        if (Number.isFinite(num) && num > 0) {
          mapped[num] = ep;
        }
      });
    }
    aniZipCache.set(anilistId, mapped);
    return mapped;
  } catch {
    return {};
  }
}

export async function fetchRealAnimeDetails(
  anilistId: number,
): Promise<{ meta: MetaPreview; people: Record<string, PersonProfile> } | null> {
  const initial = await fetchMediaDetailsNode(anilistId);
  if (!initial) return null;

  // Para séries, coleta apenas continuações/prequels compatíveis (TV/ONA do mesmo arco) e unifica em T1, T2, T3...
  const visited = new Map<number, AniListMedia>();
  visited.set(initial.id, initial);

  if (initial.format !== 'MOVIE') {
    const collectNeighbors = (node: AniListMedia) =>
      (node.relations?.edges ?? [])
        .filter(
          (e) =>
            isCompatibleSeasonRelation(node, e.node, e.relationType) &&
            !visited.has(e.node!.id),
        )
        .map((e) => e.node!.id);

    let frontier = collectNeighbors(initial);
    let hops = 0;
    while (frontier.length > 0 && visited.size < 16 && hops < 6) {
      hops++;
      const batch = Array.from(new Set(frontier)).filter((id) => !visited.has(id)).slice(0, 12);
      if (batch.length === 0) break;
      const nodes = await fetchSeasonBatch(batch);
      const next: number[] = [];
      nodes.forEach((node) => {
        if (!visited.has(node.id)) {
          visited.set(node.id, node);
          next.push(...collectNeighbors(node));
        }
      });
      frontier = next;
    }
  }

  const orderedSeasons = Array.from(visited.values()).sort((a, b) => {
    const yA = a.startDate?.year || a.seasonYear || 9999;
    const yB = b.startDate?.year || b.seasonYear || 9999;
    if (yA !== yB) return yA - yB;
    const mA = a.startDate?.month || 1;
    const mB = b.startDate?.month || 1;
    if (mA !== mB) return mA - mB;
    return a.id - b.id;
  });

  // Busca em paralelo a Temporada 1 (raiz) + metadados reais de episódios (títulos, sinopses e thumbs) via AniZip
  const rootTarget = orderedSeasons[0] ?? initial;
  const [rootRes, ...aniZipResults] = await Promise.allSettled([
    rootTarget.id !== initial.id ? fetchMediaDetailsNode(rootTarget.id) : Promise.resolve(rootTarget),
    ...orderedSeasons.map((s) => fetchAniZipEpisodes(s.id)),
  ]);

  const rootMedia =
    rootRes.status === 'fulfilled' && rootRes.value ? rootRes.value : rootTarget;

  const base = mapAniListToMeta(rootMedia);
  const allSeasonIds = orderedSeasons.map((s) => s.id);
  const people: Record<string, PersonProfile> = {};
  const cast: CastMember[] = [];
  const palette = ['#2B1B1E', '#172336', '#211E33', '#152923', '#332419', '#25262B'];

  const rawBiosToTranslate: Array<{ personId: string; raw: string }> = [];

  (rootMedia.characters?.edges ?? initial.characters?.edges ?? []).forEach((edge, idx) => {
    const va = edge.voiceActors?.[0];
    if (!va?.id || !va.name?.full) return;
    const personId = `va:${va.id}`;
    const charName = edge.node?.name?.full || 'Personagem';
    const rawBio = cleanSourceMetaText(stripPlainText(va.description));
    if (rawBio) rawBiosToTranslate.push({ personId, raw: rawBio });

    cast.push({
      id: va.id,
      personId,
      name: va.name.full,
      character: charName,
      role: 'Seiyuu',
      photo: va.image?.large ?? undefined,
    });
    people[personId] = {
      id: personId,
      name: va.name.full,
      role: 'Seiyuu',
      born: 'Japão',
      bio: rawBio || `Voz original de ${charName} em ${base.name}.`,
      tone: palette[idx % palette.length],
      photo: va.image?.large ?? undefined,
      creditIds: [base.id],
    };
  });

  let directorId: string | undefined;
  const directors: string[] = [];
  (rootMedia.staff?.edges ?? initial.staff?.edges ?? []).forEach((edge, idx) => {
    const roleStr = edge.role || '';
    if (!edge.node?.id || !edge.node.name?.full) return;
    if (/director/i.test(roleStr) && !directorId) {
      directorId = `staff:${edge.node.id}`;
      directors.push(edge.node.name.full);
      const rawBio = cleanSourceMetaText(stripPlainText(edge.node.description));
      if (rawBio) rawBiosToTranslate.push({ personId: directorId, raw: rawBio });

      people[directorId] = {
        id: directorId,
        name: edge.node.name.full,
        role: translateStaffRole(roleStr),
        born: 'Japão',
        bio: rawBio || `Direção de ${base.name}.`,
        tone: palette[(idx + 2) % palette.length],
        photo: edge.node.image?.large ?? undefined,
        creditIds: [base.id],
      };
    }
  });

  // Constrói temporadas integradas (T1, T2, T3...) e episódios com metadados reais
  let videos: EpisodeVideo[] | undefined;
  let seasonsInfo: SeasonInfo[] | undefined;

  if (base.type === 'series') {
    videos = [];
    seasonsInfo = [];

    orderedSeasons.forEach((seasonNode, sIdx) => {
      const seasonNum = sIdx + 1;
      const aniZipRes = aniZipResults[sIdx];
      const epMap =
        aniZipRes && aniZipRes.status === 'fulfilled' ? aniZipRes.value : {};
      const sched = seasonNode.airingSchedule?.nodes ?? [];
      const aniZipMaxEp = Object.keys(epMap).reduce((max, k) => Math.max(max, Number(k) || 0), 0);
      const epCount =
        seasonNode.episodes ??
        (aniZipMaxEp > 0
          ? aniZipMaxEp
          : sched.length > 0
            ? sched.length
            : seasonNode.nextAiringEpisode?.episode
              ? Math.max(1, seasonNode.nextAiringEpisode.episode - 1)
              : 12);
      const capped = Math.min(120, Math.max(1, epCount));
      const rawSeasonTitle = seasonNode.title?.english || seasonNode.title?.romaji || `Temporada ${seasonNum}`;
      const seasonTitle = rawSeasonTitle
        .replace(/\bThe Final Season\b/gi, 'Temporada Final')
        .replace(/\bFinal Season\b/gi, 'Temporada Final')
        .replace(/\bThe Final Chapters\b/gi, 'Capítulos Finais')
        .replace(/\b(\d+)(?:st|nd|rd|th)\s+Season\b/gi, '$1ª Temporada')
        .replace(/\bSeason\s+(\d+)\b/gi, 'Temporada $1')
        .replace(/\bPart\s+(\d+)\b/gi, 'Parte $1');
      const seasonYear = String(seasonNode.seasonYear || seasonNode.startDate?.year || '');
      const seasonThumb =
        seasonNode.bannerImage ||
        seasonNode.coverImage?.extraLarge ||
        seasonNode.coverImage?.large ||
        base.background ||
        base.poster;
      const seasonDesc =
        cleanSourceMetaText(stripPlainText(seasonNode.description)) ||
        base.description ||
        `Episódio da Temporada ${seasonNum}.`;

      seasonsInfo!.push({
        season: seasonNum,
        title: seasonTitle,
        year: seasonYear || undefined,
        episodeCount: capped,
        anilistId: seasonNode.id,
      });

      for (let i = 0; i < capped; i++) {
        const epNum = i + 1;
        const az = epMap[epNum];
        const schedNode = sched.find((s) => s.episode === epNum);
        const released =
          az?.airDate?.slice(0, 10) ||
          (schedNode?.airingAt
            ? new Date(schedNode.airingAt * 1000).toISOString().slice(0, 10)
            : seasonYear || base.year);

        const rawEpTitle =
          az?.title?.pt?.trim() ||
          az?.title?.['pt-br']?.trim() ||
          az?.title?.en?.trim() ||
          az?.title?.['x-jat']?.trim() ||
          `Episódio ${epNum}`;
        const rawEpOverview =
          (az?.overview ? cleanSourceMetaText(stripPlainText(az.overview)) : '') ||
          seasonDesc;

        videos!.push({
          id: `${base.id}:${seasonNum}:${epNum}`,
          season: seasonNum,
          episode: epNum,
          title: rawEpTitle,
          overview: rawEpOverview,
          released,
          runtimeMinutes: az?.length ?? seasonNode.duration ?? rootMedia.duration ?? 24,
          thumbnail: az?.image || seasonThumb,
        });
      }
    });
  }

  // Traduz primeiro a sinopse principal, primeiros 24 episódios e biografias para PT-BR sem sobrecarregar a rede
  try {
    const eagerVideos = videos ? videos.slice(0, 24) : [];
    const textsToTranslate: string[] = [base.description];
    eagerVideos.forEach((v) => {
      textsToTranslate.push(v.title, v.overview);
    });
    rawBiosToTranslate.forEach((b) => {
      textsToTranslate.push(b.raw);
    });

    const translated = await translateBatchToPtBr(textsToTranslate);
    let cursor = 0;
    if (translated[cursor]) {
      base.description = translated[cursor];
    }
    cursor++;

    eagerVideos.forEach((v) => {
      const tTitle = translated[cursor++];
      const tOverview = translated[cursor++];
      if (tTitle) v.title = tTitle;
      if (tOverview) v.overview = tOverview;
    });

    rawBiosToTranslate.forEach((b) => {
      const tBio = translated[cursor++];
      if (tBio && people[b.personId]) {
        people[b.personId].bio = tBio;
      }
    });
  } catch {
    // mantém textos disponíveis caso a tradução falhe
  }

  const seasonIdSet = new Set(allSeasonIds);
  const allFranchiseTitles = Array.from(
    new Set(
      [
        base.name,
        ...(base.altTitles ?? []),
        ...orderedSeasons.flatMap((s) => [s.title?.english, s.title?.romaji, s.title?.native]),
      ].filter((t): t is string => Boolean(t && t.trim())),
    ),
  );
  const franchiseKeys = new Set(
    allFranchiseTitles.map((t) => normalizeSeriesKey(t)).filter((k) => k.length >= 2),
  );

  const recommendations = unifyAnimeSeriesList(
    (rootMedia.recommendations?.nodes ?? initial.recommendations?.nodes ?? [])
      .map((n) => n.mediaRecommendation)
      .filter((rec): rec is AniListMedia => Boolean(rec?.id) && !seasonIdSet.has(rec!.id))
      .map(mapAniListToMeta)
      .filter((recMeta) => {
        if (recMeta.type !== 'series') return true;
        const recKeys = [recMeta.name, ...(recMeta.altTitles ?? [])]
          .map((t) => normalizeSeriesKey(t))
          .filter((k) => k.length >= 2);
        return !recKeys.some((k) => franchiseKeys.has(k));
      }),
  );

  const latestSeason = orderedSeasons[orderedSeasons.length - 1] ?? rootMedia;
  const totalSeasons = seasonsInfo?.length ?? 1;

  return {
    meta: {
      ...base,
      name: stripSeasonSuffix(base.name),
      altTitles: allFranchiseTitles.length > 0 ? allFranchiseTitles : base.altTitles,
      hasPrequel: false,
      relatedSeasonIds: allSeasonIds.length > 1 ? allSeasonIds : undefined,
      seasonsInfo,
      runtime:
        totalSeasons > 1
          ? `${totalSeasons} temporadas`
          : base.runtime,
      status: latestSeason.status ? (STATUS_PT_MAP[latestSeason.status] ?? latestSeason.status) : base.status,
      cast,
      directorId,
      directors: directors.length > 0 ? directors : undefined,
      videos,
      recommendations,
    },
    people,
  };
}

export interface ParsedXperienceProfile {
  name: string;
  animeRowIds: string[];
  skippedNonAnimeIds: string[];
  folderCount: number;
}

export function parseXperienceProfileJson(rawJson: string): ParsedXperienceProfile {
  const parsed = JSON.parse(rawJson) as {
    exportType?: string;
    name?: string;
    config?: {
      home_rows?: Array<{ catalog_id?: string; enabled?: boolean; position?: number }>;
      collections?: Array<{ title?: string; folders?: unknown[] }>;
    };
  };

  if (parsed.exportType !== 'xperienceProfile' || !parsed.config) {
    throw new Error('Arquivo JSON inválido: esperado exportType "xperienceProfile".');
  }

  const knownAnimeIds = new Set(XPERIENCE_ANIME_ROWS.map((r) => r.id));
  const sortedRows = [...(parsed.config.home_rows ?? [])]
    .filter((r) => r.enabled !== false && typeof r.catalog_id === 'string')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  const animeRowIds: string[] = [];
  const skippedNonAnimeIds: string[] = [];

  sortedRows.forEach((row) => {
    const id = row.catalog_id!;
    if (knownAnimeIds.has(id)) {
      animeRowIds.push(id);
    } else {
      skippedNonAnimeIds.push(id);
    }
  });

  const animeCol = parsed.config.collections?.find((c) => /anime/i.test(c.title ?? ''));

  return {
    name: parsed.name || 'Xperience Layout',
    animeRowIds,
    skippedNonAnimeIds,
    folderCount: animeCol?.folders?.length ?? 0,
  };
}
