import {
  CalendarEntry,
  CastMember,
  EpisodeVideo,
  HomeRowShape,
  LibraryItem,
  MediaType,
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
import {
  SERIES_FORMATS,
  filterReleasedSeasons,
  getMediaYear,
  isCompatibleSeasonRelation,
  normalizeSeriesKey,
  parseAnimeSeasonFromTitle,
  sharesSeriesStem,
  stripSeasonSuffix,
} from '../utils/animeSeasons';
import { resolveAnimeAudioStatus } from '../utils/animeAudio';

export {
  filterReleasedSeasons,
  isCompatibleSeasonRelation,
  normalizeSeriesKey,
  parseAnimeSeasonFromTitle,
  stripSeasonSuffix,
};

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
  'Mahou Shounen': 'Garotos Mágicos',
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
  'Super Power': 'Superpoderes',
  Friendship: 'Amizade',
  School: 'Escolar',
  Magic: 'Magia',
  'Martial Arts': 'Artes Marciais',
  Historical: 'Histórico',
  Military: 'Militar',
  Demons: 'Demônios',
  Vampire: 'Vampiro',
  Harem: 'Harém',
  Kids: 'Infantil',
  Space: 'Espaço',
  Parody: 'Paródia',
  Police: 'Policial',
  Game: 'Jogos',
  Cars: 'Carros',
  Racing: 'Corrida',
  Samurai: 'Samurai',
  Tragedy: 'Tragédia',
  Crime: 'Crime',
  Food: 'Culinária',
  Cooking: 'Culinária',
  Workplace: 'Trabalho',
  Medical: 'Médico',
  Political: 'Político',
  Family: 'Família',
  Gore: 'Gore',
  Zombies: 'Zumbis',
  Youth: 'Juventude',
  Law: 'Direito',
  Documentary: 'Documentário',
  Mature: 'Adulto',
  Dementia: 'Experimental',
  Tokusatsu: 'Tokusatsu',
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

export function localizeAnimeDisplayTitle(rawTitle: string): string {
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

const MEDIA_HOME_CARD_FIELDS = `
  id
  idMal
  title { english romaji native }
  coverImage { extraLarge large }
  bannerImage
  description(asHtml: false)
  genres
  isAdult
  format
  status
  episodes
  duration
  season
  seasonYear
  startDate { year }
  averageScore
  meanScore
  nextAiringEpisode { episode airingAt }
`;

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
        status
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

export function resolveHighResCoverUrl(url?: string | null): string | undefined {
  if (!url || !url.trim()) return undefined;
  const trimmed = url.trim();
  if (trimmed.includes('anilistcdn/media/anime/cover/')) {
    return trimmed.replace(/\/cover\/(?:small|medium)\//i, '/cover/large/');
  }
  if (trimmed.includes('media.kitsu.') && trimmed.includes('/poster_images/')) {
    return trimmed.replace(/\/(?:tiny|small|medium|large)\.jpg$/i, '/original.jpg');
  }
  if (trimmed.includes('metahub.space/poster/')) {
    return trimmed.replace(/\/poster\/(?:small|medium)\//i, '/poster/large/');
  }
  if (trimmed.includes('metahub.space/background/')) {
    return trimmed.replace(/\/background\/(?:small|medium)\//i, '/background/large/');
  }
  return trimmed;
}

function mapAniListToMeta(m: AniListMedia, preferHighRes = false): MetaPreview {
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
  const poster = preferHighRes
    ? m.coverImage?.extraLarge || m.coverImage?.large || undefined
    : m.coverImage?.large || m.coverImage?.extraLarge || undefined;
  const posterHd =
    m.coverImage?.extraLarge || resolveHighResCoverUrl(m.coverImage?.large) || undefined;
  const background =
    m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large || undefined;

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
    posterHd,
    background,
    description: cachedDesc || rawDesc,
    genres: genres.length > 0 ? genres : ['Anime'],
    runtime: formatDurationLabel(m.duration, isMovie, m.episodes),
    runtimeMinutes: m.duration ?? (isMovie ? 105 : 24),
    badges: [formatBadge, 'HD'],
    audioTags: resolveAnimeAudioStatus({
      id: `anilist:${m.id}`,
      name: title,
      altTitles,
      type: isMovie ? 'movie' : 'series',
      genres,
    }).hasDub
      ? ['DUB']
      : ['LEG'],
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
export function unifyAnimeSeriesList(rawItems: MetaPreview[]): MetaPreview[] {
  // Remove duplicatas exatas por ID (inclusive filmes) antes do agrupamento por franquia
  const seenIds = new Set<string>();
  const items: MetaPreview[] = [];
  for (const item of rawItems) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    items.push(item);
  }

  const n = items.length;
  if (n <= 1) {
    return items.map((item) => {
      if (item.type !== 'series') return item;
      const cleanedName = stripSeasonSuffix(item.name);
      if (cleanedName === item.name) return item;
      const altTitles = Array.from(new Set([item.name, ...(item.altTitles ?? [])]));
      return { ...item, name: cleanedName, altTitles };
    });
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
      if (single.type !== 'series') return single;
      const cleanedName = stripSeasonSuffix(single.name);
      if (cleanedName === single.name) return single;
      const altTitles = Array.from(new Set([single.name, ...(single.altTitles ?? [])]));
      return { ...single, name: cleanedName, altTitles };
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
    const mergedImdbId =
      primary.imdbId ??
      sorted.find((c) => c.imdbId)?.imdbId ??
      (primary.id.startsWith('tt') ? primary.id : sorted.find((c) => c.id.startsWith('tt'))?.id);
    const mergedAnilistId = primary.anilistId ?? sorted.find((c) => c.anilistId !== undefined)?.anilistId;
    const mergedMalId = primary.idMal ?? sorted.find((c) => c.idMal !== undefined)?.idMal;
    // Seleciona a capa oficial da temporada MAIS RECENTE (maior ano com arte disponível)
    const latestFirst = [...sorted].sort((a, b) => {
      const yearA = parseInt(a.year || '0', 10) || 0;
      const yearB = parseInt(b.year || '0', 10) || 0;
      if (yearA !== yearB) return yearB - yearA;
      const hdA = a.posterHd ? 1 : 0;
      const hdB = b.posterHd ? 1 : 0;
      return hdB - hdA;
    });
    const latestWithPoster = latestFirst.find((c) => Boolean(c.posterHd || c.poster));
    const latestWithBg = latestFirst.find((c) => Boolean(c.background));

    const mergedPoster =
      latestWithPoster?.poster ?? primary.poster ?? sorted.find((c) => Boolean(c.poster))?.poster;
    const mergedPosterHd =
      resolveHighResCoverUrl(latestWithPoster?.posterHd ?? latestWithPoster?.poster) ??
      resolveHighResCoverUrl(primary.posterHd ?? primary.poster) ??
      sorted.find((c) => Boolean(c.posterHd))?.posterHd;
    const mergedBg =
      resolveHighResCoverUrl(latestWithBg?.background) ??
      resolveHighResCoverUrl(primary.background) ??
      sorted.find((c) => Boolean(c.background))?.background;
    const mergedLogo =
      latestFirst.find((c) => Boolean(c.logo))?.logo ??
      primary.logo ??
      sorted.find((c) => Boolean(c.logo))?.logo;
    const mergedDesc = primary.description || sorted.find((c) => Boolean(c.description))?.description || '';
    const mergedGenres = primary.genres.length > 0 ? primary.genres : sorted.find((c) => c.genres.length > 0)?.genres ?? [];
    const mergedRating = primary.imdbRating ?? sorted.find((c) => typeof c.imdbRating === 'number')?.imdbRating;

    return {
      ...primary,
      name: primary.type === 'series' ? stripSeasonSuffix(primary.name) : primary.name,
      poster: mergedPoster,
      posterHd: mergedPosterHd,
      background: mergedBg,
      logo: mergedLogo,
      description: mergedDesc,
      genres: mergedGenres,
      imdbRating: mergedRating,
      ratings: primary.ratings ?? sorted.find((c) => Boolean(c.ratings))?.ratings,
      altTitles: mergedAltTitles.length > 0 ? mergedAltTitles : primary.altTitles,
      relatedSeasonIds: mergedRelIds.length > 1 ? mergedRelIds : primary.relatedSeasonIds,
      kitsuId: mergedKitsuId,
      imdbId: mergedImdbId,
      anilistId: mergedAnilistId,
      idMal: mergedMalId,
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

async function queryAniList<T>(
  query: string,
  variables?: Record<string, unknown>,
  retries = 1,
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: createTimeoutSignal(6500),
      });
      if (res.status === 429 && attempt < retries) {
        const retryAfterSec = parseInt(res.headers.get('retry-after') || '1', 10);
        await new Promise((r) => setTimeout(r, Math.min(1200, Math.max(400, retryAfterSec * 1000))));
        continue;
      }
      if (!res.ok) {
        throw new Error(`AniList HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
      if (!json.data) {
        throw new Error(json.errors?.[0]?.message || 'Resposta inválida da API de anime.');
      }
      return json.data;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Falha na consulta de catálogo.');
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
    }
  }
  throw lastError ?? new Error('Não foi possível consultar o catálogo de animes.');
}

function buildCalendarFromLists(lists: MetaPreview[][]): CalendarEntry[] {
  const seen = new Set<string>();
  const calendar: CalendarEntry[] = [];
  lists.flat().forEach((anime) => {
    if (!anime.nextAiringAt || !anime.nextAiringEpisode || seen.has(anime.id)) return;
    seen.add(anime.id);
    const dt = new Date(anime.nextAiringAt * 1000);
    const isoDate = dt.toISOString().slice(0, 10);
    const airTime = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const detectedSeason = parseAnimeSeasonFromTitle(anime.name) || 1;
    calendar.push({
      id: `cal:${anime.id}:${anime.nextAiringEpisode}`,
      metaId: anime.id,
      type: anime.type,
      seriesName: anime.name,
      episodeTitle: `Episódio ${anime.nextAiringEpisode}`,
      seasonNumber: detectedSeason,
      episodeNumber: anime.nextAiringEpisode,
      airDate: isoDate,
      airTime,
      airingAt: anime.nextAiringAt,
      poster: anime.poster,
      background: anime.background,
      watched: false,
    });
  });
  calendar.sort((a, b) => a.airDate.localeCompare(b.airDate));
  return calendar.slice(0, 24);
}

export async function fetchXperienceAnimeHomeCatalogs(options?: {
  onPartial?: (partial: { rows: Record<string, MetaPreview[]>; calendar: CalendarEntry[] }) => void;
}): Promise<{
  rows: Record<string, MetaPreview[]>;
  calendar: CalendarEntry[];
}> {
  const { current } = getSeasonCycle();

  const primaryQuery = `
    query AnimixHomePrimary {
      trendingMovies: Page(perPage: 16) {
        media(type: ANIME, format: MOVIE, sort: TRENDING_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      trendingSeries: Page(perPage: 18) {
        media(type: ANIME, format: TV, sort: TRENDING_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      bestMovies: Page(perPage: 16) {
        media(type: ANIME, format: MOVIE, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      bestSeries: Page(perPage: 16) {
        media(type: ANIME, format: TV, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      ghibli: Studio(search: "Studio Ghibli") {
        media(sort: POPULARITY_DESC, perPage: 18) {
          nodes {
            ${MEDIA_HOME_CARD_FIELDS}
          }
        }
      }
      crunchyrollTop: Page(perPage: 16) {
        media(type: ANIME, format: TV, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      airingNow: Page(perPage: 18) {
        media(type: ANIME, format: TV, status: RELEASING, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      thisSeason: Page(perPage: 16) {
        media(type: ANIME, format: TV, season: ${current.season}, seasonYear: ${current.year}, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
    }
  `;

  const categoriesQueryA = `
    query AnimixHomeCatA {
      favorites: Page(perPage: 16) {
        media(type: ANIME, format: TV, sort: FAVOURITES_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      upcomingSeries: Page(perPage: 14) {
        media(type: ANIME, format: TV, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      actionShonen: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Action", sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      adventure: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Adventure", sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      fantasyIsekai: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Fantasy", sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      romanceDrama: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Romance", "Drama"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
    }
  `;

  const categoriesQueryB = `
    query AnimixHomeCatB {
      mysteryThriller: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Mystery", "Thriller", "Psychological"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      scifiMecha: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Sci-Fi", "Mecha"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      comedySlice: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Comedy", "Slice of Life"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      sports: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre: "Sports", sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      horrorSupernatural: Page(perPage: 14) {
        media(type: ANIME, format: TV, genre_in: ["Horror", "Supernatural"], sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
      classics: Page(perPage: 14) {
        media(type: ANIME, format: TV, endDate_lesser: 20150101, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_HOME_CARD_FIELDS}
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

  type CatAPayload = {
    favorites?: { media?: AniListMedia[] };
    upcomingSeries?: { media?: AniListMedia[] };
    actionShonen?: { media?: AniListMedia[] };
    adventure?: { media?: AniListMedia[] };
    fantasyIsekai?: { media?: AniListMedia[] };
    romanceDrama?: { media?: AniListMedia[] };
  };

  type CatBPayload = {
    mysteryThriller?: { media?: AniListMedia[] };
    scifiMecha?: { media?: AniListMedia[] };
    comedySlice?: { media?: AniListMedia[] };
    sports?: { media?: AniListMedia[] };
    horrorSupernatural?: { media?: AniListMedia[] };
    classics?: { media?: AniListMedia[] };
  };

  const mapList = (arr?: AniListMedia[]) =>
    unifyAnimeSeriesList((arr ?? []).filter((m) => Boolean(m?.id)).map((m) => mapAniListToMeta(m, false)));

  // 1. Dispara catálogo principal imediatamente (~350ms) e já entrega para a UI sem travar em traduções
  const data = await queryAniList<PrimaryPayload>(primaryQuery);

  const trendingMovies = mapList(data.trendingMovies?.media);
  const trendingSeries = mapList(data.trendingSeries?.media);
  const bestMovies = mapList(data.bestMovies?.media);
  const bestSeries = mapList(data.bestSeries?.media);
  const ghibli = mapList(data.ghibli?.media?.nodes);
  const crunchyrollTop = mapList(data.crunchyrollTop?.media);
  const airingNow = mapList(data.airingNow?.media);
  const thisSeason = mapList(data.thisSeason?.media);

  const baseRows: Record<string, MetaPreview[]> = {
    anime_trending_movies: trendingMovies,
    anime_trending_series: trendingSeries,
    anime_best_movies: bestMovies,
    anime_best_series: bestSeries,
    anime_ghibli: ghibli,
    kb_crunchyroll_top50_series: crunchyrollTop,
    streaming_hidive_series: airingNow,
    anime_this_season: thisSeason.length > 0 ? thisSeason : airingNow,
  };

  const calendar = buildCalendarFromLists([airingNow, trendingSeries, thisSeason]);
  options?.onPartial?.({ rows: baseRows, calendar });

  // 2. Carrega fileiras de gêneros em dois blocos leves (complexidade bem abaixo de 500)
  const [catARes, catBRes] = await Promise.allSettled([
    queryAniList<CatAPayload>(categoriesQueryA),
    queryAniList<CatBPayload>(categoriesQueryB),
  ]);

  const catAData: CatAPayload = catARes.status === 'fulfilled' ? catARes.value : {};
  const catBData: CatBPayload = catBRes.status === 'fulfilled' ? catBRes.value : {};

  const rows: Record<string, MetaPreview[]> = {
    ...baseRows,
    anime_favorites: mapList(catAData.favorites?.media),
    anime_upcoming_series: mapList(catAData.upcomingSeries?.media),
    anime_action_shonen: mapList(catAData.actionShonen?.media),
    anime_adventure: mapList(catAData.adventure?.media),
    anime_fantasy_isekai: mapList(catAData.fantasyIsekai?.media),
    anime_romance_drama: mapList(catAData.romanceDrama?.media),
    anime_mystery_thriller: mapList(catBData.mysteryThriller?.media),
    anime_scifi_mecha: mapList(catBData.scifiMecha?.media),
    anime_comedy_slice: mapList(catBData.comedySlice?.media),
    anime_sports: mapList(catBData.sports?.media),
    anime_horror_supernatural: mapList(catBData.horrorSupernatural?.media),
    anime_classics: mapList(catBData.classics?.media),
  };

  // Aquece a tradução dos destaques em segundo plano sem bloquear o retorno do catálogo
  const heroWarmup = [
    ...trendingSeries.slice(0, 3),
    ...airingNow.slice(0, 3),
    ...thisSeason.slice(0, 2),
  ]
    .map((m) => m.description || '')
    .filter(Boolean);
  if (heroWarmup.length > 0) {
    void translateBatchToPtBr(heroWarmup).catch(() => {});
  }

  return { rows, calendar };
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
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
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
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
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
    let targetMediaNode: AniListMedia = media;
    let isSequel = false;

    if (!nextEp?.airingAt || !nextEp?.episode) {
      const sequelEdge = (media.relations?.edges ?? []).find(
        (e) =>
          e.relationType === 'SEQUEL' &&
          e.node?.type === 'ANIME' &&
          e.node?.nextAiringEpisode?.airingAt &&
          e.node?.nextAiringEpisode?.episode,
      );
      if (sequelEdge?.node?.nextAiringEpisode) {
        nextEp = sequelEdge.node.nextAiringEpisode;
        targetMediaNode = sequelEdge.node as AniListMedia;
        isSequel = true;
      }
    }

    if (!nextEp?.airingAt || !nextEp?.episode) continue;
    seenMeta.add(libItem.metaId);

    // Determina a numeração real da temporada a partir dos títulos da biblioteca e metadados
    const candidateTitles = [
      libItem.name,
      targetMediaNode.title?.english,
      targetMediaNode.title?.romaji,
      media.title?.english,
      media.title?.romaji,
    ].filter(Boolean) as string[];

    let detectedSeason: number | null = null;
    for (const title of candidateTitles) {
      const parsed = parseAnimeSeasonFromTitle(title);
      if (parsed !== null) {
        detectedSeason = parsed;
        break;
      }
    }

    if (detectedSeason === null) {
      const prequels = (media.relations?.edges ?? []).filter(
        (e) => e.relationType === 'PREQUEL' && e.node?.type === 'ANIME',
      );
      if (prequels.length > 0) {
        detectedSeason = prequels.length + 1;
      } else if (isSequel) {
        detectedSeason = 2;
      }
    }

    const finalSeason = detectedSeason && detectedSeason > 0 ? detectedSeason : 1;

    const dt = new Date(nextEp.airingAt * 1000);
    const isoDate = dt.toISOString().slice(0, 10);
    const airTime = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    entries.push({
      id: `cal:${libItem.metaId}:${nextEp.episode}`,
      metaId: libItem.metaId,
      type: libItem.type,
      seriesName: libItem.name || targetMediaNode.title?.english || targetMediaNode.title?.romaji || 'Anime',
      episodeTitle: `Episódio ${nextEp.episode}`,
      seasonNumber: finalSeason,
      episodeNumber: nextEp.episode,
      airDate: isoDate,
      airTime,
      airingAt: nextEp.airingAt,
      poster: libItem.poster || targetMediaNode.coverImage?.extraLarge || targetMediaNode.coverImage?.large || undefined,
      background: libItem.background || targetMediaNode.bannerImage || libItem.poster || undefined,
      watched: false,
      _airingAt: nextEp.airingAt,
    });
  }

  entries.sort((a, b) => a._airingAt - b._airingAt);
  const clean = entries.map(({ _airingAt: _, ...rest }) => rest);
  libraryCalendarCache.set(cacheKey, { fetchedAt: Date.now(), entries: clean });
  return clean;
}

export interface WatchingLatestAiredInfo {
  metaId: string;
  type: MediaType;
  seriesName: string;
  seasonNumber: number;
  latestAiredEpisode: number;
  latestAiredAt?: number;
  poster?: string;
  background?: string;
}

const watchingLatestCache = new Map<string, { fetchedAt: number; items: WatchingLatestAiredInfo[] }>();

export async function fetchLatestAiredForWatching(
  libraryItems: LibraryItem[],
): Promise<WatchingLatestAiredInfo[]> {
  if (!libraryItems || libraryItems.length === 0) return [];

  const watchingOnly = libraryItems.filter((item) => item.status === 'watching').slice(0, 50);
  if (watchingOnly.length === 0) return [];

  const anilistPairs = watchingOnly
    .map((item) => {
      const m = /^anilist:(\d+)$/.exec(item.metaId);
      return m ? { id: Number(m[1]), item } : null;
    })
    .filter((v): v is { id: number; item: LibraryItem } => Boolean(v && v.id > 0));

  const malPairs = watchingOnly
    .map((item) => {
      const m = /^mal:(\d+)$/.exec(item.metaId);
      return m ? { idMal: Number(m[1]), item } : null;
    })
    .filter((v): v is { idMal: number; item: LibraryItem } => Boolean(v && v.idMal > 0));

  const anilistIds = Array.from(new Set(anilistPairs.map((p) => p.id))).slice(0, 50);
  const malIds = Array.from(new Set(malPairs.map((p) => p.idMal))).slice(0, 50);

  if (anilistIds.length === 0 && malIds.length === 0) return [];

  const cacheKey = `w:${anilistIds.slice().sort((a, b) => a - b).join(',')}|${malIds.slice().sort((a, b) => a - b).join(',')}`;
  const cached = watchingLatestCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60_000) {
    return cached.items;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - 7 * 24 * 3600;

  const mediaQuery = `
    query WatchingMediaStatus($ids: [Int], $malIds: [Int], $nowSec: Int, $sinceSec: Int) {
      byId: Page(perPage: 50) {
        media(id_in: $ids, type: ANIME) {
          id
          idMal
          status
          episodes
          title { english romaji native }
          coverImage { extraLarge large }
          bannerImage
          nextAiringEpisode { episode airingAt }
        }
      }
      byMal: Page(perPage: 50) {
        media(idMal_in: $malIds, type: ANIME) {
          id
          idMal
          status
          episodes
          title { english romaji native }
          coverImage { extraLarge large }
          bannerImage
          nextAiringEpisode { episode airingAt }
        }
      }
      recentSchedules: Page(perPage: 50) {
        airingSchedules(mediaId_in: $ids, airingAt_greater: $sinceSec, airingAt_lesser: $nowSec, sort: TIME_DESC) {
          mediaId
          episode
          airingAt
        }
      }
    }
  `;

  type WatchingPayload = {
    byId?: { media?: AniListMedia[] };
    byMal?: { media?: AniListMedia[] };
    recentSchedules?: {
      airingSchedules?: Array<{ mediaId?: number; episode?: number; airingAt?: number }>;
    };
  };

  const data = await queryAniList<WatchingPayload>(mediaQuery, {
    ids: anilistIds.length > 0 ? anilistIds : [-1],
    malIds: malIds.length > 0 ? malIds : [-1],
    nowSec,
    sinceSec,
  });

  const mediaById = new Map<number, AniListMedia>();
  const mediaByMalId = new Map<number, AniListMedia>();
  [...(data.byId?.media ?? []), ...(data.byMal?.media ?? [])].forEach((m) => {
    if (!m?.id) return;
    mediaById.set(m.id, m);
    if (m.idMal) mediaByMalId.set(m.idMal, m);
  });

  const latestSchedByMediaId = new Map<number, { episode: number; airingAt: number }>();
  (data.recentSchedules?.airingSchedules ?? []).forEach((s) => {
    if (!s?.mediaId || !s?.episode || !s?.airingAt) return;
    const prev = latestSchedByMediaId.get(s.mediaId);
    if (!prev || s.episode > prev.episode) {
      latestSchedByMediaId.set(s.mediaId, { episode: s.episode, airingAt: s.airingAt });
    }
  });

  const results: WatchingLatestAiredInfo[] = [];
  const seen = new Set<string>();

  for (const libItem of watchingOnly) {
    if (seen.has(libItem.metaId)) continue;
    const aniMatch = /^anilist:(\d+)$/.exec(libItem.metaId);
    const malMatch = /^mal:(\d+)$/.exec(libItem.metaId);
    const media = aniMatch
      ? mediaById.get(Number(aniMatch[1]))
      : malMatch
        ? mediaByMalId.get(Number(malMatch[1]))
        : undefined;
    if (!media?.id) continue;
    seen.add(libItem.metaId);

    const recent = latestSchedByMediaId.get(media.id);
    const nextEp = media.nextAiringEpisode;
    let latestEp = recent?.episode ?? 0;
    const latestAiredAt = recent?.airingAt;

    if (nextEp?.episode && nextEp.episode > 1) {
      latestEp = Math.max(latestEp, nextEp.episode - 1);
    } else if (media.status === 'FINISHED' && media.episodes && media.episodes > 0) {
      latestEp = Math.max(latestEp, media.episodes);
    }

    if (latestEp <= 0) continue;

    const seasonNumber =
      parseAnimeSeasonFromTitle(libItem.name) ||
      parseAnimeSeasonFromTitle(media.title?.english || media.title?.romaji || '') ||
      1;

    results.push({
      metaId: libItem.metaId,
      type: libItem.type,
      seriesName: libItem.name || media.title?.english || media.title?.romaji || 'Anime',
      seasonNumber,
      latestAiredEpisode: latestEp,
      latestAiredAt,
      poster: libItem.poster || media.coverImage?.extraLarge || media.coverImage?.large || undefined,
      background: libItem.background || media.bannerImage || libItem.poster || undefined,
    });
  }

  watchingLatestCache.set(cacheKey, { fetchedAt: Date.now(), items: results });
  return results;
}

export async function fetchXperienceFolderCatalog(slug: string): Promise<MetaPreview[]> {
  const seasons = getSeasonCycle();
  let queryBody = '';

  switch (slug) {
    case 'anime.top_rated':
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: SCORE_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.latest_release':
      queryBody = `Page(perPage: 24) { media(type: ANIME, status: RELEASING, sort: START_DATE_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.trending':
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.most_popular':
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.upcoming':
      queryBody = `Page(perPage: 24) { media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.airing_now':
    case 'anime.hidive':
      queryBody = `Page(perPage: 24) { media(type: ANIME, format: TV, status: RELEASING, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.last_season':
      queryBody = `Page(perPage: 24) { media(type: ANIME, season: ${seasons.last.season}, seasonYear: ${seasons.last.year}, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.this_season':
      queryBody = `Page(perPage: 24) { media(type: ANIME, season: ${seasons.current.season}, seasonYear: ${seasons.current.year}, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.next_season':
      queryBody = `Page(perPage: 24) { media(type: ANIME, season: ${seasons.next.season}, seasonYear: ${seasons.next.year}, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    case 'anime.ghibli':
      queryBody = `Studio(search: "Studio Ghibli") { media(sort: POPULARITY_DESC, perPage: 24) { nodes { ${MEDIA_HOME_CARD_FIELDS} } } }`;
      break;
    case 'anime.crunchyroll_top50':
      queryBody = `Page(perPage: 24) { media(type: ANIME, format: TV, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
      break;
    default:
      queryBody = `Page(perPage: 24) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_HOME_CARD_FIELDS} } }`;
  }

  const data = await queryAniList<{
    Page?: { media?: AniListMedia[] };
    Studio?: { media?: { nodes?: AniListMedia[] } };
  }>(`query Folder { ${queryBody} }`);

  const list = data.Page?.media ?? data.Studio?.media?.nodes ?? [];
  return unifyAnimeSeriesList(list.filter((m) => Boolean(m?.id)).map((m) => mapAniListToMeta(m, false)));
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
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniList<{ Page?: { media?: AniListMedia[] } }>(query, {
    search: hasSearch ? cleanSearch : undefined,
    genre: mappedGenre || undefined,
  });

  return unifyAnimeSeriesList(
    (data.Page?.media ?? []).filter((m) => Boolean(m?.id)).map((m) => mapAniListToMeta(m, false)),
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
  seasonNumber?: number;
  episodeNumber?: number;
  absoluteEpisodeNumber?: number;
  title?: Record<string, string | null | undefined>;
  overview?: string | null;
  image?: string | null;
  length?: number;
  airDate?: string | null;
}

function pickAniZipTitle(az: AniZipEpisodeRaw | undefined, fallback: string): string {
  const t = az?.title;
  if (!t) return fallback;
  return (
    t['pt-BR']?.trim() ||
    t['pt-br']?.trim() ||
    t.pt?.trim() ||
    t.en?.trim() ||
    t['x-jat']?.trim() ||
    fallback
  );
}

interface AniZipData {
  episodes: Record<number, AniZipEpisodeRaw>;
  imdbId?: string;
}

interface CinemetaEpisodeMeta {
  season: number;
  episode: number;
  title?: string;
  overview?: string;
  thumbnail?: string;
  released?: string;
}

const aniZipDataCache = new Map<number, AniZipData>();
const aniZipEmptyTs = new Map<number, number>();
const aniZipInflight = new Map<number, Promise<AniZipData>>();
const ANIZIP_EMPTY_TTL_MS = 2 * 60 * 1000;
const cinemetaVideosCache = new Map<string, CinemetaEpisodeMeta[]>();
const cinemetaVideosInflight = new Map<string, Promise<CinemetaEpisodeMeta[]>>();

async function fetchAniZipData(anilistId: number): Promise<AniZipData> {
  const cached = aniZipDataCache.get(anilistId);
  if (cached) return cached;
  const emptyTs = aniZipEmptyTs.get(anilistId);
  if (emptyTs && Date.now() - emptyTs < ANIZIP_EMPTY_TTL_MS) return { episodes: {} };

  const inflight = aniZipInflight.get(anilistId);
  if (inflight) return inflight;

  const task = (async (): Promise<AniZipData> => {
    try {
      const res = await fetch(`https://api.ani.zip/mappings?anilist_id=${anilistId}`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) {
        aniZipEmptyTs.set(anilistId, Date.now());
        return { episodes: {} };
      }
      const data = (await res.json()) as {
        episodes?: Record<string, AniZipEpisodeRaw>;
        mappings?: { imdb_id?: string | null };
      };
      const mapped: Record<number, AniZipEpisodeRaw> = {};
      if (data.episodes) {
        // Indexa pela chave numérica sequencial (episódio real do AniList/absoluto) para evitar
        // que episodeNumber relativo de temporadas futuras (ex.: T23 E1) sobrescreva o episódio 1.
        Object.entries(data.episodes).forEach(([key, ep]) => {
          if (!/^\d+$/.test(key)) return;
          const seqNum = Number(key);
          if (Number.isFinite(seqNum) && seqNum > 0) {
            mapped[seqNum] = ep;
          }
        });
      }
      const imdbId =
        typeof data.mappings?.imdb_id === 'string' && /^tt\d+$/i.test(data.mappings.imdb_id)
          ? data.mappings.imdb_id
          : undefined;
      const result: AniZipData = { episodes: mapped, imdbId };
      if (Object.keys(mapped).length > 0 || imdbId) {
        aniZipDataCache.set(anilistId, result);
      } else {
        aniZipEmptyTs.set(anilistId, Date.now());
      }
      return result;
    } catch {
      aniZipEmptyTs.set(anilistId, Date.now());
      return { episodes: {} };
    } finally {
      aniZipInflight.delete(anilistId);
    }
  })();

  aniZipInflight.set(anilistId, task);
  return task;
}

async function fetchAniZipEpisodes(anilistId: number): Promise<Record<number, AniZipEpisodeRaw>> {
  const data = await fetchAniZipData(anilistId);
  return data.episodes;
}

async function fetchCinemetaSeasonEpisodes(
  imdbId: string,
  tvdbSeason: number,
): Promise<Record<number, CinemetaEpisodeMeta>> {
  if (!/^tt\d+$/i.test(imdbId)) return {};
  let allVideos = cinemetaVideosCache.get(imdbId);
  if (!allVideos) {
    let inflight = cinemetaVideosInflight.get(imdbId);
    if (!inflight) {
      inflight = (async () => {
        try {
          const res = await fetch(
            `https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(imdbId)}.json`,
            { signal: createTimeoutSignal(4500) },
          );
          if (!res.ok) return [] as CinemetaEpisodeMeta[];
          const json = (await res.json()) as {
            meta?: { videos?: Array<Record<string, unknown>> };
          };
          const parsed: CinemetaEpisodeMeta[] = (json.meta?.videos ?? [])
            .map((v): CinemetaEpisodeMeta | null => {
              const season = Number(v.season);
              const episode = Number(v.episode ?? v.number);
              if (!Number.isFinite(season) || !Number.isFinite(episode) || episode <= 0) {
                return null;
              }
              const rawDate =
                typeof v.firstAired === 'string'
                  ? v.firstAired
                  : typeof v.released === 'string'
                    ? v.released
                    : undefined;
              return {
                season,
                episode,
                title: typeof v.name === 'string' ? v.name.trim() : undefined,
                overview:
                  typeof v.overview === 'string'
                    ? cleanSourceMetaText(stripPlainText(v.overview))
                    : typeof v.description === 'string'
                      ? cleanSourceMetaText(stripPlainText(v.description))
                      : undefined,
                thumbnail: typeof v.thumbnail === 'string' ? v.thumbnail.trim() : undefined,
                released: rawDate ? rawDate.slice(0, 10) : undefined,
              };
            })
            .filter((item): item is CinemetaEpisodeMeta => item !== null);
          cinemetaVideosCache.set(imdbId, parsed);
          return parsed;
        } catch {
          return [] as CinemetaEpisodeMeta[];
        } finally {
          cinemetaVideosInflight.delete(imdbId);
        }
      })();
      cinemetaVideosInflight.set(imdbId, inflight);
    }
    allVideos = await inflight;
  }

  const byEpisode: Record<number, CinemetaEpisodeMeta> = {};
  allVideos
    .filter((v) => v.season === tvdbSeason)
    .forEach((v) => {
      if (!byEpisode[v.episode]) byEpisode[v.episode] = v;
    });
  return byEpisode;
}

const realDetailsCache = new Map<
  number,
  { ts: number; data: { meta: MetaPreview; people: Record<string, PersonProfile> } }
>();
const realDetailsInflight = new Map<
  number,
  Promise<{ meta: MetaPreview; people: Record<string, PersonProfile> } | null>
>();
const REAL_DETAILS_TTL_MS = 15 * 60 * 1000;

/**
 * Fallback ultra-rápido quando a API AniList retorna HTTP 429 ou demora.
 * Constrói temporadas e episódios diretamente via api.ani.zip ou pela contagem conhecida em meta.runtime.
 */
export async function fetchQuickEpisodesFromAniZip(
  anilistId: number,
  baseMeta: MetaPreview,
): Promise<MetaPreview> {
  if (baseMeta.type === 'movie') {
    return baseMeta;
  }

  const { episodes: epMap, imdbId: azImdbId } = await fetchAniZipData(anilistId);
  const resolvedImdbId = azImdbId ?? baseMeta.imdbId ?? (baseMeta.id.startsWith('tt') ? baseMeta.id : undefined);
  const sortedKeys = Object.keys(epMap)
    .map(Number)
    .filter((k) => Number.isFinite(k) && k > 0)
    .sort((a, b) => a - b);

  const fallbackThumb = baseMeta.background || baseMeta.posterHd || baseMeta.poster || '';
  const fallbackDesc = baseMeta.description || 'Episódio da série.';
  const fallbackYear = baseMeta.year || '';
  const defaultRuntime = baseMeta.runtimeMinutes ?? 24;

  const videos: EpisodeVideo[] = [];
  const seasonsInfo: SeasonInfo[] = [];

  const todayIso = new Date().toISOString().slice(0, 10);

  if (sortedKeys.length > 0) {
    const buckets = new Map<number, EpisodeVideo[]>();
    let lastSeason = 1;
    const maxEpBySeason = new Map<number, number>();

    for (const absKey of sortedKeys) {
      const az = epMap[absKey];
      if (!az || az.seasonNumber === 0) continue;
      const targetSeason =
        typeof az.seasonNumber === 'number' && az.seasonNumber > 0 ? az.seasonNumber : lastSeason;
      lastSeason = targetSeason;
      const prevMax = maxEpBySeason.get(targetSeason) ?? 0;
      const epNum =
        typeof az.episodeNumber === 'number' && az.episodeNumber > 0 ? az.episodeNumber : prevMax + 1;
      maxEpBySeason.set(targetSeason, Math.max(prevMax, epNum));

      const rawTitle = pickAniZipTitle(az, `Episódio ${epNum}`);
      const rawOverview =
        (az.overview ? cleanSourceMetaText(stripPlainText(az.overview)) : '') || fallbackDesc;
      const releasedDate = az.airDate?.slice(0, 10) || fallbackYear;
      const notYetAired =
        baseMeta.status === 'Em breve' ||
        (/^\d{4}-\d{2}-\d{2}$/.test(releasedDate) && releasedDate > todayIso);

      const list = buckets.get(targetSeason) ?? [];
      if (!list.some((existing) => existing.episode === epNum)) {
        list.push({
          id: `${baseMeta.id}:${targetSeason}:${epNum}`,
          season: targetSeason,
          episode: epNum,
          absoluteEpisode: az.absoluteEpisodeNumber ?? absKey,
          imdbId: resolvedImdbId,
          imdbSeason: typeof az.seasonNumber === 'number' ? az.seasonNumber : undefined,
          imdbEpisode: typeof az.episodeNumber === 'number' && az.episodeNumber > 0 ? az.episodeNumber : epNum,
          title: getCachedPt(rawTitle) || rawTitle,
          overview: getCachedPt(rawOverview) || rawOverview,
          released: releasedDate,
          runtimeMinutes: az.length ?? defaultRuntime,
          thumbnail: az.image || fallbackThumb,
          notYetAired,
        });
        buckets.set(targetSeason, list);
      }
    }

    const sortedSeasons = Array.from(buckets.keys()).sort((a, b) => a - b);
    const normalizeAbsFromOne =
      sortedSeasons.length === 1 &&
      ((buckets.get(sortedSeasons[0])?.[0]?.absoluteEpisode ?? 1) > 1);
    sortedSeasons.forEach((sn, idx) => {
      const normalizedSeason = idx + 1;
      const eps = (buckets.get(sn) ?? [])
        .sort((a, b) => a.episode - b.episode)
        .map((ep) => ({
          ...ep,
          id: `${baseMeta.id}:${normalizedSeason}:${ep.episode}`,
          season: normalizedSeason,
          absoluteEpisode: normalizeAbsFromOne ? ep.episode : ep.absoluteEpisode,
        }));
      if (eps.length === 0) return;
      const firstAbs = eps[0].absoluteEpisode ?? eps[0].episode;
      const lastAbs = eps[eps.length - 1].absoluteEpisode ?? eps[eps.length - 1].episode;
      const epRangeStr = firstAbs !== lastAbs ? `Ep. ${firstAbs} - ${lastAbs}` : `Ep. ${firstAbs}`;
      seasonsInfo.push({
        season: normalizedSeason,
        title: `Temporada ${normalizedSeason} (${epRangeStr})`,
        year: eps[0].released?.slice(0, 4) || fallbackYear || undefined,
        episodeCount: eps.length,
        anilistId,
        imdbId: resolvedImdbId,
        imdbSeason: sn,
      });
      videos.push(...eps);
    });
  }

  // Se o AniZip não retornou episódios, sintetiza pela contagem conhecida (ex.: "12 ep · 24m")
  if (videos.length === 0 && baseMeta.status !== 'Em breve') {
    const epMatch = baseMeta.runtime?.match(/(\d+)\s*ep\b/i);
    const knownCount = epMatch ? Math.min(200, Math.max(1, parseInt(epMatch[1], 10))) : 0;
    if (knownCount > 0) {
      seasonsInfo.push({
        season: 1,
        title: 'Temporada 1',
        year: fallbackYear || undefined,
        episodeCount: knownCount,
        anilistId,
      });
      for (let i = 1; i <= knownCount; i++) {
        videos.push({
          id: `${baseMeta.id}:1:${i}`,
          season: 1,
          episode: i,
          absoluteEpisode: i,
          title: `Episódio ${i}`,
          overview: fallbackDesc,
          released: fallbackYear,
          runtimeMinutes: defaultRuntime,
          thumbnail: fallbackThumb,
        });
      }
    }
  }

  return {
    ...baseMeta,
    seasonsInfo: seasonsInfo.length > 0 ? seasonsInfo : baseMeta.seasonsInfo,
    videos,
  };
}

const ONE_PIECE_ARCS: Record<number, string> = {
  1: 'East Blue: Romance Dawn & Orange Town',
  2: 'East Blue: Vila Syrup & Baratie',
  3: 'East Blue: Arlong Park & Loguetown',
  4: 'East Blue: Ilha Warship',
  5: 'Entrada na Grand Line & Laboon',
  6: 'Alabasta: Little Garden & Ilha Drum',
  7: 'Alabasta: Reino de Alabasta',
  8: 'Pós-Alabasta & Ilha Ruluka',
  9: 'Sky Island: Jaya & Skypiea',
  10: 'Sky Island: Fuga da Fortaleza G-8',
  11: 'Water 7: Long Ring Long Land & Enies Lobby',
  12: 'Thriller Bark',
  13: 'Guerra dos Maiorais: Arquipélago Sabaody & Impel Down',
  14: 'Guerra dos Maiorais: Marineford & Pós-Guerra',
  15: 'Ilha dos Homens-Peixe',
  16: 'Punk Hazard',
  17: 'Dressrosa',
  18: 'Zou & Silver Mine',
  19: 'Ilha Whole Cake & Marine Rookie',
  20: 'Reverie',
  21: 'País de Wano',
  22: 'Egghead',
  23: 'Elbaph',
};

export async function fetchRealAnimeDetails(
  anilistId: number,
): Promise<{ meta: MetaPreview; people: Record<string, PersonProfile> } | null> {
  const cached = realDetailsCache.get(anilistId);
  if (cached && Date.now() - cached.ts < REAL_DETAILS_TTL_MS) {
    return cached.data;
  }
  const inflight = realDetailsInflight.get(anilistId);
  if (inflight) return inflight;

  const task = fetchRealAnimeDetailsInternal(anilistId)
    .then((res) => {
      if (res) {
        realDetailsCache.set(anilistId, { ts: Date.now(), data: res });
      }
      return res;
    })
    .finally(() => {
      realDetailsInflight.delete(anilistId);
    });

  realDetailsInflight.set(anilistId, task);
  return task;
}

async function fetchRealAnimeDetailsInternal(
  anilistId: number,
): Promise<{ meta: MetaPreview; people: Record<string, PersonProfile> } | null> {
  // Inicia AniZip em paralelo com o nó principal do AniList desde t=0ms para cortar a latência pela metade
  const initialAniZipPromise = fetchAniZipData(anilistId);
  const initial = await fetchMediaDetailsNode(anilistId).catch(() => null);
  if (!initial) return null;

  // Para séries, coleta continuações/prequels compatíveis (TV/ONA do mesmo arco) e unifica em T1, T2, T3...
  const visited = new Map<number, AniListMedia>();
  visited.set(initial.id, initial);

  if (initial.format !== 'MOVIE') {
    const collectNeighbors = (node: AniListMedia) =>
      (node.relations?.edges ?? [])
        .filter(
          (e) =>
            isCompatibleSeasonRelation(node, e.node, e.relationType) &&
            sharesSeriesStem(initial, e.node) &&
            !visited.has(e.node!.id),
        )
        .map((e) => e.node!.id);

    let frontier = collectNeighbors(initial);
    let hops = 0;
    while (frontier.length > 0 && visited.size < 12 && hops < 3) {
      hops++;
      const batch = Array.from(new Set(frontier)).filter((id) => !visited.has(id)).slice(0, 10);
      if (batch.length === 0) break;
      const nodes = await fetchSeasonBatch(batch).catch(() => [] as AniListMedia[]);
      if (nodes.length === 0) break;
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

  const { seasons: activeVisited, hasUnreleasedOnly } = filterReleasedSeasons(
    Array.from(visited.values()),
  );

  const orderedSeasons = activeVisited.sort((a, b) => {
    const yA = a.startDate?.year || a.seasonYear || 9999;
    const yB = b.startDate?.year || b.seasonYear || 9999;
    if (yA !== yB) return yA - yB;
    const mA = a.startDate?.month || 1;
    const mB = b.startDate?.month || 1;
    if (mA !== mB) return mA - mB;
    return a.id - b.id;
  });

  // Busca em paralelo a Temporada 1 (raiz) + metadados reais de episódios via AniZip (reaproveitando o inicial)
  const rootTarget = orderedSeasons[0] ?? initial;
  const [rootRes, ...aniZipResults] = await Promise.allSettled([
    rootTarget.id !== initial.id
      ? fetchMediaDetailsNode(rootTarget.id).catch(() => rootTarget)
      : Promise.resolve(rootTarget),
    ...(hasUnreleasedOnly
      ? []
      : orderedSeasons.map((s) =>
          s.id === anilistId ? initialAniZipPromise : fetchAniZipData(s.id),
        )),
  ]);

  const rootMedia =
    rootRes.status === 'fulfilled' && rootRes.value ? rootRes.value : rootTarget;

  const base = mapAniListToMeta(rootMedia, true);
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

    if (!hasUnreleasedOnly) {
      const firstAniZipRes = aniZipResults[0];
      const firstAniZipData =
        firstAniZipRes && firstAniZipRes.status === 'fulfilled'
          ? firstAniZipRes.value
          : { episodes: {} };
      const firstEpMap = firstAniZipData.episodes;
      if (firstAniZipData.imdbId && !base.imdbId) {
        base.imdbId = firstAniZipData.imdbId;
      }
      const distinctTvdbSeasons =
        orderedSeasons.length === 1
          ? Array.from(
              new Set(
                Object.values(firstEpMap)
                  .map((ep) => ep.seasonNumber)
                  .filter((sn): sn is number => typeof sn === 'number' && sn > 0),
              ),
            ).sort((a, b) => a - b)
          : [];

      // Caso 1: anime longo cadastrado como entrada única no AniList (ex.: One Piece) com várias temporadas reais no TVDB/AniZip
      if (orderedSeasons.length === 1 && distinctTvdbSeasons.length > 1) {
      const seasonNode = orderedSeasons[0];
      const sched = seasonNode.airingSchedule?.nodes ?? [];
      const fallbackThumb =
        seasonNode.bannerImage ||
        seasonNode.coverImage?.extraLarge ||
        seasonNode.coverImage?.large ||
        base.background ||
        base.poster;
      const fallbackDesc =
        cleanSourceMetaText(stripPlainText(seasonNode.description)) ||
        base.description ||
        'Episódio da série.';
      const fallbackYear = String(seasonNode.seasonYear || seasonNode.startDate?.year || base.year || '');

      const buckets = new Map<number, EpisodeVideo[]>();
      const sortedKeys = Object.keys(firstEpMap)
        .map(Number)
        .filter((k) => Number.isFinite(k) && k > 0)
        .sort((a, b) => a - b);

      let lastValidSeason = distinctTvdbSeasons[0];
      const maxKnownSeasonEp = new Map<number, number>();

      for (const absKey of sortedKeys) {
        const az = firstEpMap[absKey];
        if (!az) continue;
        // Ignora placeholders futuros vazios sem temporada, título ou data
        const hasTitle = Boolean(
          az.title?.['pt-BR']?.trim() ||
            az.title?.['pt-br']?.trim() ||
            az.title?.pt?.trim() ||
            az.title?.en?.trim() ||
            az.title?.['x-jat']?.trim(),
        );
        const hasMeta = hasTitle || Boolean(az.airDate) || Boolean(az.image);
        if (!hasMeta && !(typeof az.seasonNumber === 'number' && az.seasonNumber > 0)) {
          continue;
        }
        // Ignora especiais mapeados como temporada 0 (crossovers/OVAs) para não poluir as temporadas regulares
        if (az.seasonNumber === 0) continue;

        const targetSeason =
          typeof az.seasonNumber === 'number' && az.seasonNumber > 0
            ? az.seasonNumber
            : lastValidSeason;
        if (typeof az.seasonNumber === 'number' && az.seasonNumber > 0) {
          lastValidSeason = az.seasonNumber;
        }

        const prevMax = maxKnownSeasonEp.get(targetSeason) ?? 0;
        const epNum =
          typeof az.seasonNumber === 'number' &&
          az.seasonNumber > 0 &&
          typeof az.episodeNumber === 'number' &&
          az.episodeNumber > 0
            ? az.episodeNumber
            : prevMax + 1;
        maxKnownSeasonEp.set(targetSeason, Math.max(prevMax, epNum));

        const nowSec = Math.floor(Date.now() / 1000);
        const todayIso = new Date(nowSec * 1000).toISOString().slice(0, 10);
        const schedNode = sched.find((s) => s.episode === absKey);
        const airingAt =
          schedNode?.airingAt ??
          (seasonNode.nextAiringEpisode?.episode === absKey
            ? seasonNode.nextAiringEpisode.airingAt ?? undefined
            : undefined);
        const released =
          az.airDate?.slice(0, 10) ||
          (airingAt
            ? new Date(airingAt * 1000).toISOString().slice(0, 10)
            : fallbackYear);
        const notYetAired = Boolean(
          (airingAt && airingAt > nowSec) ||
            seasonNode.status === 'NOT_YET_RELEASED' ||
            (seasonNode.nextAiringEpisode?.episode && absKey >= seasonNode.nextAiringEpisode.episode) ||
            (/^\d{4}-\d{2}-\d{2}$/.test(released) && released > todayIso),
        );
        const rawEpTitle = pickAniZipTitle(az, `Episódio ${epNum}`);
        const rawEpOverview =
          (az.overview ? cleanSourceMetaText(stripPlainText(az.overview)) : '') || fallbackDesc;

        const list = buckets.get(targetSeason) ?? [];
        // Evita duplicata caso dois registros mapeiem para o mesmo par temporada/episódio
        if (!list.some((existing) => existing.episode === epNum)) {
          list.push({
            id: `${base.id}:${targetSeason}:${epNum}`,
            season: targetSeason,
            episode: epNum,
            absoluteEpisode: az.absoluteEpisodeNumber ?? absKey,
            imdbId: firstAniZipData.imdbId,
            imdbSeason: targetSeason,
            imdbEpisode: epNum,
            title: rawEpTitle,
            overview: rawEpOverview,
            released,
            runtimeMinutes: az.length ?? seasonNode.duration ?? rootMedia.duration ?? 24,
            thumbnail: az.image || fallbackThumb,
            airingAt,
            notYetAired,
          });
          buckets.set(targetSeason, list);
        }
      }

      const sortedSeasonNums = Array.from(buckets.keys()).sort((a, b) => a - b);
      const isOnePiece = base.id === 'anilist:21' || /one piece/i.test(base.name);
      for (const sn of sortedSeasonNums) {
        const eps = (buckets.get(sn) ?? []).sort((a, b) => a.episode - b.episode);
        if (eps.length === 0) continue;
        const firstYear = eps[0].released?.slice(0, 4) || fallbackYear;
        const firstAbs = eps[0].absoluteEpisode ?? eps[0].episode;
        const lastAbs = eps[eps.length - 1].absoluteEpisode ?? eps[eps.length - 1].episode;
        const epRangeStr = firstAbs !== lastAbs ? `Ep. ${firstAbs} - ${lastAbs}` : `Ep. ${firstAbs}`;
        const arcName = isOnePiece ? ONE_PIECE_ARCS[sn] : undefined;
        const seasonTitle = arcName ? `${arcName} (${epRangeStr})` : `Temporada ${sn} (${epRangeStr})`;

        seasonsInfo!.push({
          season: sn,
          title: seasonTitle,
          year: firstYear || undefined,
          episodeCount: eps.length,
          anilistId: seasonNode.id,
          imdbId: firstAniZipData.imdbId,
          imdbSeason: sn,
        });
        videos!.push(...eps);
      }
    } else {
      // Caso 2: franquia dividida em múltiplos nós do AniList (T1, T2, T3...) sem corte artificial de 120 episódios
      const activeSeasonData = orderedSeasons.map((seasonNode, sIdx) => {
        const aniZipRes = aniZipResults[sIdx];
        const azData: AniZipData =
          aniZipRes && aniZipRes.status === 'fulfilled' ? aniZipRes.value : { episodes: {} };
        const epMap = azData.episodes;
        const validAniZipKeys = Object.keys(epMap)
          .map(Number)
          .filter((k) => {
            if (!Number.isFinite(k) || k <= 0) return false;
            const entry = epMap[k];
            if (!entry) return false;
            return Boolean(
              entry.airDate ||
                entry.image ||
                entry.title?.['pt-BR'] ||
                entry.title?.['pt-br'] ||
                entry.title?.pt ||
                entry.title?.en ||
                entry.title?.['x-jat'],
            );
          })
          .sort((a, b) => a - b);
        const sched = seasonNode.airingSchedule?.nodes ?? [];
        const aniZipMaxEp = validAniZipKeys.reduce((max, k) => Math.max(max, k), 0);
        const epCount =
          seasonNode.episodes ??
          (aniZipMaxEp > 0
            ? aniZipMaxEp
            : sched.length > 0
              ? sched.length
              : seasonNode.nextAiringEpisode?.episode
                ? Math.max(1, seasonNode.nextAiringEpisode.episode - 1)
                : 12);
        const safeCount = Math.max(1, epCount);

        const seasonNums = validAniZipKeys
          .map((k) => epMap[k]?.seasonNumber)
          .filter((sn): sn is number => typeof sn === 'number' && sn >= 0);
        const dominantTvdbSeason =
          seasonNums.length > 0
            ? seasonNums.sort(
                (a, b) =>
                  seasonNums.filter((x) => x === b).length -
                  seasonNums.filter((x) => x === a).length,
              )[0]
            : undefined;

        return {
          seasonNode,
          azData,
          epMap,
          validAniZipKeys,
          sched,
          safeCount,
          dominantTvdbSeason,
        };
      });

      // Para séries onde AniZip traz menos episódios que o AniList (ex.: Owarimonogatari 2017 com 2 especiais de TV vs 7 episódios reais),
      // busca os episódios individuais da temporada exata do TVDB/IMDb no Cinemeta em paralelo.
      const cinemetaResults = await Promise.all(
        activeSeasonData.map(async (entry) => {
          if (
            entry.azData.imdbId &&
            typeof entry.dominantTvdbSeason === 'number' &&
            entry.validAniZipKeys.length < entry.safeCount
          ) {
            return fetchCinemetaSeasonEpisodes(entry.azData.imdbId, entry.dominantTvdbSeason);
          }
          return {} as Record<number, CinemetaEpisodeMeta>;
        }),
      );

      // Só adota absoluteEpisodeNumber do AniZip quando a 1ª temporada da série começa em 1 e está completa;
      // evita saltos quebrados de franquia (ex.: E62 -> E63 -> E3 -> E4 em Owarimonogatari).
      const rootSeasonEntry = activeSeasonData.find(
        (e) =>
          e.seasonNode.status !== 'NOT_YET_RELEASED' &&
          e.seasonNode.status !== 'CANCELLED',
      );
      const trustAniZipAbsolute = Boolean(
        rootSeasonEntry &&
          rootSeasonEntry.epMap[1]?.absoluteEpisodeNumber === 1 &&
          rootSeasonEntry.validAniZipKeys.length >= rootSeasonEntry.safeCount,
      );

      let runningEpOffset = 0;

      activeSeasonData.forEach((entry, sIdx) => {
        const { seasonNode, azData, epMap, validAniZipKeys, sched, safeCount, dominantTvdbSeason } = entry;
        if (seasonNode.status === 'NOT_YET_RELEASED' || seasonNode.status === 'CANCELLED') {
          return;
        }
        const seasonNum = seasonsInfo!.length + 1;
        const cinemetaEps = cinemetaResults[sIdx] ?? {};
        const cinemetaCount = Object.keys(cinemetaEps).length;
        const preferCinemetaEpisodes =
          cinemetaCount >= safeCount ||
          (validAniZipKeys.length < safeCount && cinemetaCount > validAniZipKeys.length);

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

        const resolvedSeasonImdb = azData.imdbId ?? base.imdbId;

        seasonsInfo!.push({
          season: seasonNum,
          title: seasonTitle,
          year: seasonYear || undefined,
          episodeCount: safeCount,
          anilistId: seasonNode.id,
          imdbId: resolvedSeasonImdb,
          imdbSeason: dominantTvdbSeason,
        });

        const nowSec = Math.floor(Date.now() / 1000);
        const todayIso = new Date(nowSec * 1000).toISOString().slice(0, 10);

        for (let i = 0; i < safeCount; i++) {
          const epNum = i + 1;
          const az = epMap[epNum];
          const cinEp = cinemetaEps[epNum];
          const schedNode = sched.find((s) => s.episode === epNum);
          const airingAt =
            schedNode?.airingAt ??
            (seasonNode.nextAiringEpisode?.episode === epNum
              ? seasonNode.nextAiringEpisode.airingAt ?? undefined
              : undefined);

          const released =
            (preferCinemetaEpisodes ? cinEp?.released : undefined) ||
            az?.airDate?.slice(0, 10) ||
            cinEp?.released ||
            (airingAt
              ? new Date(airingAt * 1000).toISOString().slice(0, 10)
              : seasonYear || base.year);

          const notYetAired = Boolean(
            (airingAt && airingAt > nowSec) ||
              seasonNode.status === 'NOT_YET_RELEASED' ||
              (seasonNode.nextAiringEpisode?.episode && epNum >= seasonNode.nextAiringEpisode.episode) ||
              (/^\d{4}-\d{2}-\d{2}$/.test(released) && released > todayIso),
          );

          const rawEpTitle =
            (preferCinemetaEpisodes && cinEp?.title ? cinEp.title : undefined) ||
            pickAniZipTitle(az, cinEp?.title || `Episódio ${epNum}`);
          const rawEpOverview =
            (preferCinemetaEpisodes && cinEp?.overview ? cinEp.overview : undefined) ||
            (az?.overview ? cleanSourceMetaText(stripPlainText(az.overview)) : '') ||
            cinEp?.overview ||
            seasonDesc;
          const epThumb =
            (preferCinemetaEpisodes && cinEp?.thumbnail ? cinEp.thumbnail : undefined) ||
            az?.image ||
            cinEp?.thumbnail ||
            seasonThumb;

          const azAbs =
            trustAniZipAbsolute &&
            typeof az?.absoluteEpisodeNumber === 'number' &&
            az.absoluteEpisodeNumber > 0
              ? az.absoluteEpisodeNumber
              : undefined;
          const computedAbs = azAbs ?? runningEpOffset + epNum;

          const epImdbSeason =
            typeof az?.seasonNumber === 'number' && az.seasonNumber >= 0
              ? az.seasonNumber
              : dominantTvdbSeason;
          const epImdbEpisode =
            preferCinemetaEpisodes && cinEp?.episode
              ? cinEp.episode
              : typeof az?.episodeNumber === 'number' && az.episodeNumber > 0
                ? az.episodeNumber
                : epNum;

          videos!.push({
            id: `${base.id}:${seasonNum}:${epNum}`,
            season: seasonNum,
            episode: epNum,
            absoluteEpisode: computedAbs,
            imdbId: resolvedSeasonImdb,
            imdbSeason: epImdbSeason,
            imdbEpisode: epImdbEpisode,
            title: rawEpTitle,
            overview: rawEpOverview,
            released,
            runtimeMinutes:
              (preferCinemetaEpisodes ? undefined : az?.length) ??
              seasonNode.duration ??
              rootMedia.duration ??
              24,
            thumbnail: epThumb,
            airingAt,
            notYetAired,
          });
        }

        runningEpOffset += safeCount;
      });
    }
    }
  }

  // Aplica traduções já em cache imediatamente e não bloqueia a exibição dos episódios na tradução em lote;
  // DetailsView traduz sinopse e episódios visíveis de forma progressiva em segundo plano.
  const cachedBaseDesc = getCachedPt(base.description);
  if (cachedBaseDesc) {
    base.description = cachedBaseDesc;
  }
  if (videos && videos.length > 0) {
    videos.forEach((v) => {
      const cTitle = getCachedPt(v.title);
      const cOverview = getCachedPt(v.overview);
      if (cTitle) v.title = cTitle;
      if (cOverview) v.overview = cOverview;
    });
  }
  rawBiosToTranslate.forEach((b) => {
    const cBio = getCachedPt(b.raw);
    if (cBio && people[b.personId]) {
      people[b.personId].bio = cBio;
    }
  });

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
      .map((m) => mapAniListToMeta(m, false))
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

export type DiscoverAniListMode = '2010s' | '2000s' | 'classics' | 'genre';

const DISCOVER_ANILIST_CACHE_PREFIX = 'animix_discover_anilist_v1:';
const DISCOVER_ANILIST_TTL_MS = 15 * 60 * 1000;

export function readCachedDiscoverAniListCatalog(
  cacheKey: string,
): { ts: number; items: MetaPreview[] } | null {
  try {
    const raw = window.localStorage.getItem(`${DISCOVER_ANILIST_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; items?: MetaPreview[] };
    if (!Array.isArray(parsed.items)) return null;
    return { ts: Number(parsed.ts || 0), items: parsed.items };
  } catch {
    return null;
  }
}

function writeCachedDiscoverAniListCatalog(cacheKey: string, items: MetaPreview[]): void {
  try {
    const compact = items.slice(0, 48).map((m) => ({
      ...m,
      description: m.description ? m.description.slice(0, 260) : '',
      videos: undefined,
    }));
    window.localStorage.setItem(
      `${DISCOVER_ANILIST_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), items: compact }),
    );
  } catch {
    // ignora limite de armazenamento
  }
}

export async function fetchDiscoverAniListCatalog(
  mode: DiscoverAniListMode,
  options?: { genre?: string; format?: 'MOVIE' | 'TV'; perPage?: number; page?: number; force?: boolean },
): Promise<MetaPreview[]> {
  const genre = options?.genre?.trim() || '';
  const format = options?.format;
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const perPage = Math.min(50, Math.max(12, options?.perPage ?? 48));
  const cacheKey = `${mode}:${genre || 'all'}:${format || 'all'}`;

  const cached = page === 1 ? readCachedDiscoverAniListCatalog(cacheKey) : null;
  if (
    page === 1 &&
    !options?.force &&
    cached &&
    cached.items.length > 0 &&
    Date.now() - cached.ts < DISCOVER_ANILIST_TTL_MS
  ) {
    return cached.items;
  }

  const variables: Record<string, unknown> = {
    perPage,
    page,
    ...(genre ? { genre } : {}),
    ...(format ? { format } : {}),
  };

  let dateClause = '';
  let sortClause = 'SCORE_DESC';
  let minPopularity = 10000;

  if (mode === '2010s') {
    dateClause = 'startDate_greater: 20100101, startDate_lesser: 20191231,';
    sortClause = 'SCORE_DESC';
    minPopularity = genre ? 4000 : 12000;
  } else if (mode === '2000s') {
    dateClause = 'startDate_greater: 20000101, startDate_lesser: 20091231,';
    sortClause = 'SCORE_DESC';
    minPopularity = genre ? 2500 : 8000;
  } else if (mode === 'classics') {
    dateClause = 'startDate_greater: 19750101, startDate_lesser: 19991231,';
    sortClause = 'SCORE_DESC';
    minPopularity = genre ? 1500 : 5000;
  } else {
    sortClause = 'POPULARITY_DESC';
    minPopularity = 1000;
  }

  const varDefs: string[] = ['$perPage: Int', '$page: Int'];
  const args: string[] = [
    'type: ANIME',
    'isAdult: false',
    `popularity_greater: ${minPopularity}`,
    `sort: ${sortClause}`,
  ];
  if (dateClause) args.push(dateClause.replace(/,$/, ''));
  if (genre) {
    varDefs.push('$genre: String');
    args.push('genre: $genre');
  }
  if (format) {
    varDefs.push('$format: MediaFormat');
    args.push('format: $format');
  }

  const query = `
    query (${varDefs.join(', ')}) {
      Page(page: $page, perPage: $perPage) {
        media(${args.join(', ')}) {
          ${MEDIA_HOME_CARD_FIELDS}
        }
      }
    }
  `;

  try {
    const data = await queryAniList<{ Page?: { media?: AniListMedia[] } }>(query, variables, 1);
    const rawList = data.Page?.media ?? [];
    const mapped = unifyAnimeSeriesList(
      rawList.filter((m) => Boolean(m?.id)).map((m) => mapAniListToMeta(m, false)),
    );
    if (mapped.length > 0) {
      if (page === 1) {
        writeCachedDiscoverAniListCatalog(cacheKey, mapped);
      }
      return mapped;
    }
    return cached?.items ?? [];
  } catch (err) {
    if (cached && cached.items.length > 0) {
      return cached.items;
    }
    throw err;
  }
}

const KITSU_AGE_CACHE_PREFIX = 'animix_kitsu_age_v1:';
const KITSU_AGE_TTL_MS = 30 * 60 * 1000;

const KITSU_GENRE_SLUG_MAP: Record<string, string> = {
  Action: 'action',
  Adventure: 'adventure',
  Comedy: 'comedy',
  Drama: 'drama',
  Fantasy: 'fantasy',
  Romance: 'romance',
  'Sci-Fi': 'science-fiction',
  Mystery: 'mystery',
  Thriller: 'thriller',
  Psychological: 'psychological',
  Supernatural: 'supernatural',
  Horror: 'horror',
  Sports: 'sports',
  'Slice of Life': 'slice-of-life',
  Mecha: 'mecha',
  School: 'school-life',
  Magic: 'magic',
  'Martial Arts': 'martial-arts',
  Historical: 'historical',
  Ecchi: 'ecchi',
};

interface KitsuAnimeNode {
  id: string;
  attributes?: {
    canonicalTitle?: string;
    titles?: { en?: string; en_jp?: string; ja_jp?: string };
    synopsis?: string;
    averageRating?: string | null;
    startDate?: string | null;
    episodeCount?: number | null;
    episodeLength?: number | null;
    subtype?: string | null;
    status?: string | null;
    ageRating?: string | null;
    ageRatingGuide?: string | null;
    posterImage?: {
      tiny?: string;
      small?: string;
      medium?: string;
      large?: string;
      original?: string;
    } | null;
    coverImage?: {
      small?: string;
      large?: string;
      original?: string;
    } | null;
  };
}

function mapKitsuToMeta(node: KitsuAnimeNode, forcedAgeRating: string): MetaPreview | null {
  const attr = node.attributes;
  if (!node.id || !attr) return null;
  const rawTitle = attr.titles?.en || attr.canonicalTitle || attr.titles?.en_jp;
  if (!rawTitle) return null;
  const subtype = (attr.subtype || 'TV').toUpperCase();
  const isMovie = subtype === 'MOVIE';
  const baseTitle = isMovie ? rawTitle : stripSeasonSuffix(rawTitle);
  const title = localizeAnimeDisplayTitle(baseTitle);
  const altTitles = Array.from(
    new Set(
      [rawTitle, attr.canonicalTitle, attr.titles?.en_jp, attr.titles?.en].filter(
        (t): t is string => Boolean(t && t.trim() && t !== title),
      ),
    ),
  );
  const avgNum = attr.averageRating ? parseFloat(attr.averageRating) : NaN;
  const score10 = Number.isFinite(avgNum) && avgNum > 0 ? Number((avgNum / 10).toFixed(1)) : undefined;
  const poster =
    attr.posterImage?.original ||
    attr.posterImage?.large ||
    attr.posterImage?.medium ||
    attr.posterImage?.small;
  const posterHd =
    resolveHighResCoverUrl(attr.posterImage?.original || attr.posterImage?.large || poster);
  const background =
    attr.coverImage?.original || attr.coverImage?.large || posterHd;
  const year = attr.startDate ? attr.startDate.slice(0, 4) : '';
  const desc = cleanSourceMetaText(stripPlainText(attr.synopsis || ''));

  return {
    id: `kitsu:${node.id}`,
    kitsuId: node.id,
    type: isMovie ? 'movie' : 'series',
    name: title,
    altTitles: altTitles.length > 0 ? altTitles : undefined,
    year,
    poster,
    posterHd,
    background,
    description: desc,
    genres: [],
    imdbRating: score10,
    ratings: score10 ? { imdb: score10 } : undefined,
    certification: forcedAgeRating,
    status:
      attr.status === 'current'
        ? 'Simulcast'
        : attr.status === 'upcoming' || attr.status === 'unreleased' || attr.status === 'tba'
          ? 'Em breve'
          : attr.status === 'finished'
            ? 'Finalizado'
            : undefined,
    totalEpisodes: attr.episodeCount ?? undefined,
    runtime: formatDurationLabel(attr.episodeLength, isMovie, attr.episodeCount),
    formatLabel: isMovie ? 'FILME' : 'ANIME',
    badges: [isMovie ? 'FILME' : 'ANIME'],
    addonId: 'community.anime.kitsu',
  };
}

export function readCachedDiscoverAgeCatalog(
  cacheKey: string,
): { ts: number; items: MetaPreview[] } | null {
  try {
    const raw = window.localStorage.getItem(`${KITSU_AGE_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; items?: MetaPreview[] };
    if (!Array.isArray(parsed.items)) return null;
    return { ts: Number(parsed.ts || 0), items: parsed.items };
  } catch {
    return null;
  }
}

function writeCachedDiscoverAgeCatalog(cacheKey: string, items: MetaPreview[]): void {
  try {
    const compact = items.slice(0, 48).map((m) => ({
      ...m,
      description: m.description ? m.description.slice(0, 220) : '',
      videos: undefined,
    }));
    window.localStorage.setItem(
      `${KITSU_AGE_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), items: compact }),
    );
  } catch {
    // ignora limite de armazenamento
  }
}

/**
 * Busca títulos reais por faixa etária oficial usando a API pública do Kitsu
 * (independente de limite HTTP 429 da AniList), sempre agrupando temporadas.
 */
export async function fetchDiscoverByAgeRating(
  ageRating: 'L' | '10' | '12' | '14' | '16' | '18',
  options?: { genre?: string; format?: 'MOVIE' | 'TV'; force?: boolean },
): Promise<MetaPreview[]> {
  const genre = options?.genre?.trim() || '';
  const genreSlug = genre ? KITSU_GENRE_SLUG_MAP[genre] || '' : '';
  const format = options?.format;
  const cacheKey = `${ageRating}:${genreSlug || 'all'}:${format || 'all'}`;

  const cached = readCachedDiscoverAgeCatalog(cacheKey);
  if (
    !options?.force &&
    cached &&
    cached.items.length > 0 &&
    Date.now() - cached.ts < KITSU_AGE_TTL_MS
  ) {
    return cached.items;
  }

  const buildQueries = (): string[] => {
    const baseParts: string[] = ['sort=-userCount', 'page[limit]=20'];
    if (format === 'MOVIE') baseParts.push('filter[subtype]=movie');
    if (format === 'TV') baseParts.push('filter[subtype]=TV');
    const suffix = baseParts.join('&');

    const withCat = (ageParam: string, fallbackCats: string): string[] => {
      if (genreSlug) {
        return [
          `https://kitsu.io/api/edge/anime?filter[ageRating]=${ageParam}&filter[categories]=${encodeURIComponent(genreSlug)}&${suffix}`,
        ];
      }
      return fallbackCats
        .split('|')
        .map(
          (cat) =>
            `https://kitsu.io/api/edge/anime?filter[ageRating]=${ageParam}${cat ? `&filter[categories]=${cat}` : ''}&${suffix}`,
        );
    };

    if (ageRating === 'L') {
      return [
        ...withCat('G', '|slice-of-life|adventure'),
        `https://kitsu.io/api/edge/anime?filter[ageRating]=G&${suffix}&page[offset]=20`,
      ];
    }
    if (ageRating === '10') {
      return withCat('PG', 'comedy|sports|slice-of-life');
    }
    if (ageRating === '12') {
      return [
        ...withCat('PG', '|fantasy'),
        `https://kitsu.io/api/edge/anime?filter[ageRating]=PG&${suffix}&page[offset]=20`,
      ];
    }
    if (ageRating === '14') {
      return withCat('PG', 'action|mystery|supernatural');
    }
    if (ageRating === '16') {
      return withCat('R', 'action|horror|psychological');
    }
    // 18+ (R+ / violência intensa / nudez leve / conteúdo adulto mainstream — sem pornografia explícita)
    return withCat('R', 'ecchi|horror|thriller');
  };

  const urls = buildQueries();
  try {
    const settled = await Promise.allSettled(
      urls.map(async (url) => {
        const res = await fetch(url, {
          headers: { Accept: 'application/vnd.api+json' },
          signal: createTimeoutSignal(10000),
        });
        if (!res.ok) throw new Error(`Kitsu HTTP ${res.status}`);
        const data = (await res.json()) as { data?: KitsuAnimeNode[] };
        return Array.isArray(data.data) ? data.data : [];
      }),
    );

    const seenNodeIds = new Set<string>();
    const rawNodes: KitsuAnimeNode[] = [];
    settled.forEach((s) => {
      if (s.status !== 'fulfilled') return;
      for (const node of s.value) {
        if (!node?.id || seenNodeIds.has(node.id)) continue;
        seenNodeIds.add(node.id);
        rawNodes.push(node);
      }
    });

    const filteredNodes =
      ageRating === '18'
        ? (() => {
            const strong = rawNodes.filter((n) => {
              const guide = (n.attributes?.ageRatingGuide || '').toLowerCase();
              return guide.includes('mild nudity') || guide.includes('17+') || guide.includes('violence');
            });
            return strong.length >= 12 ? strong : rawNodes;
          })()
        : rawNodes;

    const mapped = filteredNodes
      .map((n) => mapKitsuToMeta(n, ageRating))
      .filter((item): item is MetaPreview => item !== null && Boolean(item.poster));

    const unified = unifyAnimeSeriesList(mapped).slice(0, 60);
    if (unified.length > 0) {
      writeCachedDiscoverAgeCatalog(cacheKey, unified);
      return unified;
    }
    return cached?.items ?? [];
  } catch (err) {
    if (cached && cached.items.length > 0) {
      return cached.items;
    }
    throw err;
  }
}

/**
 * Paginação contínua na API pública do Kitsu por faixa etária (milhares de títulos reais).
 */
export async function fetchDiscoverByAgeRatingPage(
  ageRating: 'L' | '10' | '12' | '14' | '16' | '18',
  options?: { genre?: string; format?: 'MOVIE' | 'TV'; offset?: number; limit?: number },
): Promise<{ items: MetaPreview[]; hasMore: boolean; nextOffset: number }> {
  const genre = options?.genre?.trim() || '';
  const genreSlug = genre ? KITSU_GENRE_SLUG_MAP[genre] || '' : '';
  const format = options?.format;
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const limit = Math.min(20, Math.max(10, options?.limit ?? 20));

  const ageParam =
    ageRating === 'L' ? 'G' : ageRating === '16' || ageRating === '18' ? 'R' : 'PG';

  const baseParts: string[] = ['sort=-userCount', `page[limit]=${limit}`];
  if (format === 'MOVIE') baseParts.push('filter[subtype]=movie');
  if (format === 'TV') baseParts.push('filter[subtype]=TV');
  const suffix = baseParts.join('&');

  // Busca duas fatias consecutivas para entregar ~30-40 títulos por carregamento infinito
  const offsets = [offset, offset + limit];
  const urls = offsets.map((off) => {
    const catPart = genreSlug ? `&filter[categories]=${encodeURIComponent(genreSlug)}` : '';
    return `https://kitsu.io/api/edge/anime?filter[ageRating]=${ageParam}${catPart}&${suffix}&page[offset]=${off}`;
  });

  const settled = await Promise.allSettled(
    urls.map(async (url) => {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.api+json' },
        signal: createTimeoutSignal(10000),
      });
      if (!res.ok) throw new Error(`Kitsu HTTP ${res.status}`);
      const data = (await res.json()) as { data?: KitsuAnimeNode[]; meta?: { count?: number } };
      return {
        nodes: Array.isArray(data.data) ? data.data : [],
        total: Number(data.meta?.count ?? 0),
      };
    }),
  );

  const seenNodeIds = new Set<string>();
  const rawNodes: KitsuAnimeNode[] = [];
  let maxTotal = 0;
  let fetchedCount = 0;

  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    if (s.value.total > maxTotal) maxTotal = s.value.total;
    fetchedCount += s.value.nodes.length;
    for (const node of s.value.nodes) {
      if (!node?.id || seenNodeIds.has(node.id)) continue;
      seenNodeIds.add(node.id);
      rawNodes.push(node);
    }
  }

  const mapped = rawNodes
    .map((n) => mapKitsuToMeta(n, ageRating))
    .filter((item): item is MetaPreview => item !== null && Boolean(item.poster));
  const unified = unifyAnimeSeriesList(mapped);
  const nextOffset = offset + limit * offsets.length;
  const hasMore = fetchedCount > 0 && (maxTotal === 0 ? fetchedCount >= limit : nextOffset < maxTotal);

  return { items: unified, hasMore, nextOffset };
}

/**
 * Paginação contínua geral na API pública do Kitsu para a aba Explorar (Todos / Temporada / Animes / Filmes / Gêneros).
 */
export async function fetchDiscoverKitsuBrowsePage(options?: {
  genre?: string;
  format?: 'MOVIE' | 'TV';
  airingOnly?: boolean;
  upcomingOnly?: boolean;
  offset?: number;
  limit?: number;
}): Promise<{ items: MetaPreview[]; hasMore: boolean; nextOffset: number }> {
  const genre = options?.genre?.trim() || '';
  const genreSlug = genre ? KITSU_GENRE_SLUG_MAP[genre] || '' : '';
  const format = options?.format;
  const airingOnly = Boolean(options?.airingOnly);
  const upcomingOnly = Boolean(options?.upcomingOnly);
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const limit = Math.min(20, Math.max(10, options?.limit ?? 20));

  const params: string[] = ['sort=-userCount', `page[limit]=${limit}`];
  if (genreSlug) params.push(`filter[categories]=${encodeURIComponent(genreSlug)}`);
  if (format === 'MOVIE') params.push('filter[subtype]=movie');
  if (format === 'TV') params.push('filter[subtype]=TV');
  if (airingOnly) params.push('filter[status]=current');
  else if (upcomingOnly) params.push('filter[status]=upcoming');

  const offsets = [offset, offset + limit];
  const urls = offsets.map(
    (off) => `https://kitsu.io/api/edge/anime?${params.join('&')}&page[offset]=${off}`,
  );

  const settled = await Promise.allSettled(
    urls.map(async (url) => {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.api+json' },
        signal: createTimeoutSignal(10000),
      });
      if (!res.ok) throw new Error(`Kitsu HTTP ${res.status}`);
      const data = (await res.json()) as { data?: KitsuAnimeNode[]; meta?: { count?: number } };
      return {
        nodes: Array.isArray(data.data) ? data.data : [],
        total: Number(data.meta?.count ?? 0),
      };
    }),
  );

  const seenNodeIds = new Set<string>();
  const rawNodes: KitsuAnimeNode[] = [];
  let maxTotal = 0;
  let fetchedCount = 0;

  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    if (s.value.total > maxTotal) maxTotal = s.value.total;
    fetchedCount += s.value.nodes.length;
    for (const node of s.value.nodes) {
      if (!node?.id || seenNodeIds.has(node.id)) continue;
      seenNodeIds.add(node.id);
      rawNodes.push(node);
    }
  }

  const mapped = rawNodes
    .map((n) => {
      const rawAge = (n.attributes?.ageRating || '').toUpperCase();
      const rating =
        rawAge === 'G'
          ? 'L'
          : rawAge === 'R' || rawAge === 'R18'
            ? '16'
            : '12';
      return mapKitsuToMeta(n, rating);
    })
    .filter((item): item is MetaPreview => item !== null && Boolean(item.poster));

  const unified = unifyAnimeSeriesList(mapped);
  const nextOffset = offset + limit * offsets.length;
  const hasMore = fetchedCount > 0 && (maxTotal === 0 ? fetchedCount >= limit : nextOffset < maxTotal);

  return { items: unified, hasMore, nextOffset };
}

