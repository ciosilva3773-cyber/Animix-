import {
  ANIME_CATALOGS_ADDON_ID,
  ANIME_CATALOGS_LIST,
  ANIME_CATALOGS_MANIFEST_RAW_GENRES,
  ANIME_CATALOGS_MANIFEST_URL,
} from './animeCatalogsConfig';
import {
  CalendarEntry,
  ContinueWatchingItem,
  InstalledAddon,
  LibraryItem,
  MetaPreview,
  NuvioCollection,
  NuvioProfile,
  PartyMessage,
  PersonProfile,
  StreamItem,
  SubtitleTrack,
} from '../types/nuvio';

// Perfil padrão inicial (subperfis extras são criados sob demanda pelo usuário)
export const DEFAULT_PROFILES: NuvioProfile[] = [
  {
    id: 1,
    name: 'Principal',
    initials: 'P',
    avatarColorHex: '#E52338',
    tag: 'Perfil principal',
    themeId: 'crimson',
  },
];

// Addons embutidos oficiais do Animix (instalados por padrão)
export const BUILT_IN_KITSU_ADDON: InstalledAddon = {
  id: 'community.anime.kitsu',
  url: 'https://anime-kitsu.strem.fun/manifest.json',
  enabled: true,
  installedAt: Date.now() - 86400000 * 14,
  isBuiltIn: true,
  cannotDisable: true,
  manifest: {
    id: 'community.anime.kitsu',
    name: 'Anime Kitsu',
    version: '0.0.10',
    description: 'Catálogo real de animes via Kitsu.io (Tendências, Em Exibição e Populares).',
    resources: ['catalog', 'meta', 'subtitles'],
    types: ['anime', 'series', 'movie'],
    catalogs: [
      { type: 'anime', id: 'kitsu-anime-trending', name: 'Kitsu Em Alta' },
      { type: 'anime', id: 'kitsu-anime-airing', name: 'Kitsu Em Exibição' },
      { type: 'anime', id: 'kitsu-anime-popular', name: 'Kitsu Populares' },
      { type: 'anime', id: 'kitsu-anime-rating', name: 'Kitsu Melhor Avaliados' },
      {
        type: 'anime',
        id: 'kitsu-anime-list',
        name: 'Busca Kitsu',
        extra: [{ name: 'search', isRequired: true }],
      },
    ],
  },
};

export const BUILT_IN_CINEMETA_ADDON: InstalledAddon = {
  id: 'com.linvo.cinemeta',
  url: 'https://v3-cinemeta.strem.io/manifest.json',
  enabled: true,
  installedAt: Date.now() - 86400000 * 13,
  isBuiltIn: true,
  cannotDisable: true,
  manifest: {
    id: 'com.linvo.cinemeta',
    name: 'Cinemeta',
    version: '3.0.14',
    description: 'Catálogo oficial Stremio Cinemeta (com filtro estrito para animes).',
    resources: ['meta'],
    types: ['movie', 'series'],
    idPrefixes: ['tt'],
    catalogs: [],
  },
};

export const BUILT_IN_ANIME_CATALOGS_ADDON: InstalledAddon = {
  id: ANIME_CATALOGS_ADDON_ID,
  url: ANIME_CATALOGS_MANIFEST_URL,
  enabled: true,
  installedAt: Date.now() - 86400000 * 12,
  isBuiltIn: true,
  cannotDisable: true,
  manifest: {
    id: ANIME_CATALOGS_ADDON_ID,
    name: 'Anime Catalogs (PT-BR)',
    version: '1.0.3',
    description:
      'Catálogos de MyAnimeList, AniList, AniDB, Kitsu e Notify.Moe integrados em português no Início e em Descobrir.',
    logo: 'https://1fe84bc728af-stremio-anime-catalogs.baby-beamup.club/addon-logo.png',
    background: 'https://1fe84bc728af-stremio-anime-catalogs.baby-beamup.club/addon-background.jpg',
    resources: ['catalog', 'meta'],
    types: ['anime', 'movie', 'series'],
    catalogs: ANIME_CATALOGS_LIST.map((cat) => ({
      type: cat.type,
      id: cat.id,
      name: cat.titlePt,
      extra: [{ name: 'genre', options: ANIME_CATALOGS_MANIFEST_RAW_GENRES }, { name: 'skip' }],
    })),
  },
};

export const BUILT_IN_FENIXFLIX_ADDON: InstalledAddon = {
  id: 'com.fenixflix',
  url: 'https://fenixflix.fenixhub.online/qualities=4k,1080p,720p,sd%7Caudio=dublado,legendado%7Ccatalogs=recentes_series%7Cfallback=1/manifest.json',
  enabled: true,
  installedAt: Date.now() - 86400000 * 10,
  isBuiltIn: true,
  cannotDisable: true,
  manifest: {
    id: 'com.fenixflix',
    name: 'FenixFlix',
    version: '1.3.3',
    description: 'Filmes, séries e animes dublados e legendados em português (PT-BR) em qualidade HD e 4K.',
    logo: 'https://files.catbox.moe/mtoh35.png',
    background: 'https://dl.strem.io/addon-background.jpg',
    resources: [
      'stream',
      'catalog',
      {
        name: 'meta',
        types: ['movie', 'series', 'anime'],
        idPrefixes: ['tt', 'tmdb', 'dramabox', 'zeusanime2', 'zeusanimev2', 'zeusanime'],
      },
    ],
    types: ['movie', 'series', 'anime'],
    catalogs: [],
    idPrefixes: ['tt', 'tmdb', 'dramabox', 'kitsu', 'mal', 'anilist', 'anidb', 'zeusanime2', 'zeusanimev2', 'zeusanime'],
  },
};

export const BUILT_IN_M3UMUX_ADDON: InstalledAddon = {
  id: 'org.m3umux',
  url: 'https://m3umux.joaotolovi.com/0d91d03cc68531136ee64f1ebf318f25400d23799105fe45/manifest.json',
  enabled: true,
  installedAt: Date.now() - 86400000 * 9,
  isBuiltIn: true,
  cannotDisable: true,
  manifest: {
    id: 'org.m3umux',
    name: 'M3U Mux',
    version: '1.2.0',
    description: 'M3U playlist multiplexer com busca multilíngue e streams diretos.',
    logo: 'https://m3umux.joaotolovi.com/assets/m3u-mux-logo-512.png',
    resources: ['stream', 'meta', 'catalog'],
    types: ['movie', 'series'],
    catalogs: [],
    idPrefixes: ['tt', 'm3u'],
  },
};

export const BUILT_IN_FROSTSTREAM_ADDON: InstalledAddon = {
  id: 'com.froststream',
  url: 'https://froststream.cc/usr_32c7f83e8c4cf3a2beb5/manifest.json',
  enabled: true,
  installedAt: Date.now() - 86400000 * 8,
  isBuiltIn: true,
  cannotDisable: true,
  manifest: {
    id: 'com.froststream',
    name: 'FrostStream',
    version: '2.5.1',
    description:
      'Filmes, séries e canais ao vivo com reprodução rapida, multiplas fontes para assistir, e sobretudo sem travamentos e com ótima qualidade. Aproveite sem interrupções.',
    logo: 'https://froststream.dpdns.org/assets/logo.webp',
    background: 'https://froststream.dpdns.org/assets/background.jpeg',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series', 'tv'],
    catalogs: [],
    idPrefixes: ['tt', 'cs:', 'tmdb:', 'rdc:'],
  },
};

export const DEFAULT_INSTALLED_ADDONS: InstalledAddon[] = [
  BUILT_IN_KITSU_ADDON,
  BUILT_IN_ANIME_CATALOGS_ADDON,
  BUILT_IN_CINEMETA_ADDON,
  BUILT_IN_FENIXFLIX_ADDON,
  BUILT_IN_M3UMUX_ADDON,
  BUILT_IN_FROSTSTREAM_ADDON,
];

export function mergeDefaultAddons(existing: InstalledAddon[] = []): InstalledAddon[] {
  const current = existing.filter(
    (a) => a.id !== 'org.stremio.cinemeta' && a.url !== 'https://cinemeta.strem.io/manifest.json',
  );
  DEFAULT_INSTALLED_ADDONS.forEach((def) => {
    const idx = current.findIndex((a) => a.id === def.id || a.url === def.url);
    if (idx >= 0) {
      current[idx] = {
        ...current[idx],
        ...def,
        manifest: {
          ...current[idx].manifest,
          ...def.manifest,
          catalogs: def.manifest.catalogs ?? [],
        },
        enabled: def.cannotDisable ? true : current[idx].enabled,
        cannotDisable: def.cannotDisable,
        isBuiltIn: true,
      };
    } else {
      current.push({ ...def });
    }
  });
  // Garante que o Cinemeta nunca tenha catálogos ativos no app
  const cinemetaIdx = current.findIndex((a) => a.id === 'com.linvo.cinemeta');
  if (cinemetaIdx >= 0) {
    current[cinemetaIdx].manifest.catalogs = [];
    current[cinemetaIdx].manifest.resources = current[cinemetaIdx].manifest.resources.filter(
      (r) => r !== 'catalog',
    );
  }
  return current;
}

export const SUGGESTED_ADDONS = [
  {
    name: 'Anime Catalogs (MAL / AniList / AniDB)',
    description: 'Listas curadas de MyAnimeList, AniList, AniDB, Kitsu e Notify.Moe',
    url: ANIME_CATALOGS_MANIFEST_URL,
  },
  {
    name: 'Anime Kitsu',
    description: 'Catálogo oficial comunitário de animes (Kitsu.io)',
    url: 'https://anime-kitsu.strem.fun/manifest.json',
  },
  {
    name: 'OpenSubtitles v3',
    description: 'Legendas multilíngue incluindo Português (BR)',
    url: 'https://opensubtitles-v3.strem.io/manifest.json',
  },
];

// Sem títulos ou seiyuu fictícios — tudo vem ao vivo da API real (AniList / Kitsu)
export const PEOPLE: Record<string, PersonProfile> = {};
export const HERO_IDS: string[] = [];
export const SEED_CATALOG: MetaPreview[] = [];

export const CURATED_COLLECTIONS = [
  {
    id: 'shonen',
    title: 'Ação & Shonen',
    sub: 'Batalhas épicas',
    grad: 'linear-gradient(135deg, #3A151A 0%, #171717 100%)',
    dot: '#E52338',
    genreQuery: 'Action',
  },
  {
    id: 'fantasia',
    title: 'Fantasia',
    sub: 'Mundos mágicos',
    grad: 'linear-gradient(135deg, #1E1C36 0%, #171717 100%)',
    dot: '#A78BFA',
    genreQuery: 'Fantasy',
  },
  {
    id: 'scifi',
    title: 'Sci-Fi & Mecha',
    sub: 'Futuro distópico',
    grad: 'linear-gradient(135deg, #162436 0%, #171717 100%)',
    dot: '#60A5FA',
    genreQuery: 'Sci-Fi',
  },
  {
    id: 'slice',
    title: 'Slice of Life',
    sub: 'Drama & cotidiano',
    grad: 'linear-gradient(135deg, #182E26 0%, #171717 100%)',
    dot: '#34D399',
    genreQuery: 'Slice of Life',
  },
];

export const GENRE_CARDS = [
  { name: 'Ação', apiGenre: 'Action', count: 'Catálogo ao vivo', grad: 'linear-gradient(135deg, #3A151A, #171717)' },
  { name: 'Aventura', apiGenre: 'Adventure', count: 'Catálogo ao vivo', grad: 'linear-gradient(135deg, #2D1F18, #171717)' },
  { name: 'Fantasia', apiGenre: 'Fantasy', count: 'Catálogo ao vivo', grad: 'linear-gradient(135deg, #1E1C36, #171717)' },
  { name: 'Ficção Científica', apiGenre: 'Sci-Fi', count: 'Catálogo ao vivo', grad: 'linear-gradient(135deg, #162436, #171717)' },
  { name: 'Mistério', apiGenre: 'Mystery', count: 'Catálogo ao vivo', grad: 'linear-gradient(135deg, #1F242C, #171717)' },
  { name: 'Slice of Life', apiGenre: 'Slice of Life', count: 'Catálogo ao vivo', grad: 'linear-gradient(135deg, #182E26, #171717)' },
];

export const INITIAL_CONTINUE_WATCHING: ContinueWatchingItem[] = [];
export const INITIAL_LIBRARY: LibraryItem[] = [];

export const INITIAL_COLLECTIONS: NuvioCollection[] = [
  {
    id: 'col-xperience-anime',
    title: 'Anime (Xperience)',
    description: '12 pastas importadas do seu perfil xperience-layout-profile.json',
    pinAboveCatalogs: true,
    showAllTab: true,
    createdAt: Date.now() - 86400000 * 3,
    folders: [],
  },
];

export const INITIAL_CALENDAR: CalendarEntry[] = [];
export const INITIAL_PARTY_MESSAGES: PartyMessage[] = [];

export function buildDemoStreamsForMeta(meta: MetaPreview): StreamItem[] {
  return [
    {
      id: `ext-search-${meta.id}-1`,
      addonId: 'nuvio-addons',
      addonName: 'Fontes externas',
      title: `${meta.name} · 1080p Legendado PT-BR`,
      subtitle: 'Conecte um addon de stream (ex.: Torrentio, Comet) em Perfil → Addons',
      quality: '1080p',
      hdr: 'BD',
      codec: 'HEVC',
      audio: 'AAC · JP / PT-BR',
      isDirectPlayable: true,
    },
    {
      id: `ext-search-${meta.id}-2`,
      addonId: 'nuvio-addons',
      addonName: 'Fontes externas',
      title: `${meta.name} · 720p Simulcast`,
      subtitle: 'Conecte um addon de stream para reprodução direta',
      quality: '720p',
      codec: 'H.264',
      audio: 'Stereo',
      isDirectPlayable: true,
    },
  ];
}

export const DEMO_SUBTITLE_TRACKS: SubtitleTrack[] = [
  { id: 'off', lang: 'off', label: 'Desligada' },
  { id: 'pt-default', lang: 'pt', label: 'Português (BR) · Fansub ASS' },
  { id: 'en-default', lang: 'en', label: 'Inglês (Subs)' },
  { id: 'ja-romaji', lang: 'ja', label: 'Japonês (Romaji)' },
];
