import { HomeRowShape } from '../types/nuvio';

export const ANIME_CATALOGS_ADDON_ID = 'org.stremio.animecatalogs';

export const ANIME_CATALOGS_MANIFEST_URL =
  'https://1fe84bc728af-stremio-anime-catalogs.baby-beamup.club/%7B%22myanimelist_top-all-time%22%3A%22on%22%2C%22myanimelist_top-airing%22%3A%22on%22%2C%22myanimelist_top-series%22%3A%22on%22%2C%22myanimelist_top-movies%22%3A%22on%22%2C%22myanimelist_popular%22%3A%22on%22%2C%22myanimelist_most-favorited%22%3A%22on%22%2C%22anidb_best-of-10s%22%3A%22on%22%2C%22anidb_best-of-00s%22%3A%22on%22%2C%22anilist_trending-now%22%3A%22on%22%2C%22anilist_popular-this-season%22%3A%22on%22%2C%22anilist_upcoming-next-season%22%3A%22on%22%2C%22kitsu_highest-rated%22%3A%22on%22%2C%22notifymoe_airing-now%22%3A%22on%22%7D/manifest.json';

export type AnimeCatalogPlacement = 'home' | 'discover';

export interface AnimeCatalogEntryConfig {
  id: string;
  type: 'anime';
  titlePt: string;
  shortTitlePt: string;
  sourceName: string;
  placement: AnimeCatalogPlacement;
  tileShape: HomeRowShape;
  mediaType: 'series' | 'movie' | 'mixed';
}

export const ANIME_CATALOGS_LIST: AnimeCatalogEntryConfig[] = [
  // 5 listas dinâmicas para a Tela Inicial (foco em exibição, temporada e lançamentos)
  {
    id: 'myanimelist_top-airing',
    type: 'anime',
    titlePt: 'Em Exibição no MyAnimeList',
    shortTitlePt: 'Em Exibição MAL',
    sourceName: 'MyAnimeList',
    placement: 'home',
    tileShape: 'wide',
    mediaType: 'series',
  },
  {
    id: 'anilist_trending-now',
    type: 'anime',
    titlePt: 'Em Alta Agora no AniList',
    shortTitlePt: 'Em Alta AniList',
    sourceName: 'AniList',
    placement: 'home',
    tileShape: 'ranked',
    mediaType: 'series',
  },
  {
    id: 'anilist_popular-this-season',
    type: 'anime',
    titlePt: 'Populares desta Temporada',
    shortTitlePt: 'Temporada AniList',
    sourceName: 'AniList',
    placement: 'home',
    tileShape: 'poster',
    mediaType: 'series',
  },
  {
    id: 'anilist_upcoming-next-season',
    type: 'anime',
    titlePt: 'Próxima Temporada no AniList',
    shortTitlePt: 'Próxima Temporada',
    sourceName: 'AniList',
    placement: 'home',
    tileShape: 'poster',
    mediaType: 'series',
  },
  {
    id: 'notifymoe_airing-now',
    type: 'anime',
    titlePt: 'Lançando Agora (Notify.Moe)',
    shortTitlePt: 'Lançando Agora',
    sourceName: 'Notify.Moe',
    placement: 'home',
    tileShape: 'poster',
    mediaType: 'series',
  },

  // 8 listas curadas para a área Descobrir (rankings históricos, filmes, favoritos e décadas)
  {
    id: 'myanimelist_top-all-time',
    type: 'anime',
    titlePt: 'Melhores de Todos os Tempos',
    shortTitlePt: 'Top Geral MAL',
    sourceName: 'MyAnimeList',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'mixed',
  },
  {
    id: 'myanimelist_top-series',
    type: 'anime',
    titlePt: 'Melhores Séries de Anime',
    shortTitlePt: 'Top Séries MAL',
    sourceName: 'MyAnimeList',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'series',
  },
  {
    id: 'myanimelist_top-movies',
    type: 'anime',
    titlePt: 'Melhores Filmes de Anime',
    shortTitlePt: 'Top Filmes MAL',
    sourceName: 'MyAnimeList',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'movie',
  },
  {
    id: 'myanimelist_popular',
    type: 'anime',
    titlePt: 'Mais Populares',
    shortTitlePt: 'Populares MAL',
    sourceName: 'MyAnimeList',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'mixed',
  },
  {
    id: 'myanimelist_most-favorited',
    type: 'anime',
    titlePt: 'Mais Favoritados pelos Fãs',
    shortTitlePt: 'Favoritados MAL',
    sourceName: 'MyAnimeList',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'mixed',
  },
  {
    id: 'kitsu_highest-rated',
    type: 'anime',
    titlePt: 'Melhor Avaliados no Kitsu',
    shortTitlePt: 'Top Kitsu',
    sourceName: 'Kitsu',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'mixed',
  },
  {
    id: 'anidb_best-of-10s',
    type: 'anime',
    titlePt: 'Melhores dos Anos 2010',
    shortTitlePt: 'Anos 2010 (AniDB)',
    sourceName: 'AniDB',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'mixed',
  },
  {
    id: 'anidb_best-of-00s',
    type: 'anime',
    titlePt: 'Melhores dos Anos 2000',
    shortTitlePt: 'Anos 2000 (AniDB)',
    sourceName: 'AniDB',
    placement: 'discover',
    tileShape: 'poster',
    mediaType: 'mixed',
  },
];

export const ANIME_CATALOGS_BY_ID = new Map(
  ANIME_CATALOGS_LIST.map((entry) => [entry.id, entry]),
);

export const ANIME_CATALOGS_HOME_IDS = new Set(
  ANIME_CATALOGS_LIST.filter((entry) => entry.placement === 'home').map((entry) => entry.id),
);

export const ANIME_CATALOGS_DISCOVER_LIST = ANIME_CATALOGS_LIST.filter(
  (entry) => entry.placement === 'discover',
);

// Apenas os 6 rankings externos com dados ativos e completos (100 itens cada)
export const ANIME_CATALOGS_RANKINGS_LIST = ANIME_CATALOGS_LIST.filter(
  (entry) => entry.placement === 'discover' && !entry.id.startsWith('anidb_'),
);

export const DISCOVER_DECADES_LIST: Array<{
  id: '2010s' | '2000s' | 'classics';
  titlePt: string;
  shortTitlePt: string;
  subtitlePt: string;
}> = [
  {
    id: '2010s',
    titlePt: 'Melhores dos Anos 2010',
    shortTitlePt: 'Anos 2010',
    subtitlePt: '2010–2019 · AniList',
  },
  {
    id: '2000s',
    titlePt: 'Melhores dos Anos 2000',
    shortTitlePt: 'Anos 2000',
    subtitlePt: '2000–2009 · AniList',
  },
  {
    id: 'classics',
    titlePt: 'Clássicos (Anos 80 e 90)',
    shortTitlePt: 'Clássicos 80–90',
    subtitlePt: '1975–1999 · AniList',
  },
];

export const ANIME_CATALOGS_GENRE_OPTIONS: Array<{ labelPt: string; apiGenre: string }> = [
  { labelPt: 'Todos', apiGenre: '' },
  { labelPt: 'Ação', apiGenre: 'Action' },
  { labelPt: 'Aventura', apiGenre: 'Adventure' },
  { labelPt: 'Fantasia', apiGenre: 'Fantasy' },
  { labelPt: 'Comédia', apiGenre: 'Comedy' },
  { labelPt: 'Drama', apiGenre: 'Drama' },
  { labelPt: 'Romance', apiGenre: 'Romance' },
  { labelPt: 'Ficção Científica', apiGenre: 'Sci-Fi' },
  { labelPt: 'Mistério', apiGenre: 'Mystery' },
  { labelPt: 'Suspense', apiGenre: 'Thriller' },
  { labelPt: 'Psicológico', apiGenre: 'Psychological' },
  { labelPt: 'Sobrenatural', apiGenre: 'Supernatural' },
  { labelPt: 'Terror', apiGenre: 'Horror' },
  { labelPt: 'Esportes', apiGenre: 'Sports' },
  { labelPt: 'Cotidiano', apiGenre: 'Slice of Life' },
  { labelPt: 'Mecha', apiGenre: 'Mecha' },
  { labelPt: 'Escolar', apiGenre: 'School' },
  { labelPt: 'Magia', apiGenre: 'Magic' },
  { labelPt: 'Artes Marciais', apiGenre: 'Martial Arts' },
  { labelPt: 'Histórico', apiGenre: 'Historical' },
];

export const ANIME_CATALOGS_MANIFEST_RAW_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Sci-Fi',
  'Space',
  'Mystery',
  'Magic',
  'Supernatural',
  'Police',
  'Fantasy',
  'Sports',
  'Romance',
  'Cars',
  'Slice of Life',
  'Racing',
  'Horror',
  'Psychological',
  'Thriller',
  'Martial Arts',
  'Super Power',
  'School',
  'Ecchi',
  'Vampire',
  'Historical',
  'Military',
  'Dementia',
  'Mecha',
  'Demons',
  'Samurai',
  'Harem',
  'Music',
  'Parody',
  'Game',
  'Kids',
  'Mahou Shoujo',
  'Mahou Shounen',
  'Gore',
  'Law',
  'Cooking',
  'Mature',
  'Medical',
  'Political',
  'Tokusatsu',
  'Youth',
  'Workplace',
  'Crime',
  'Zombies',
  'Documentary',
  'Family',
  'Food',
  'Friendship',
  'Tragedy',
];
