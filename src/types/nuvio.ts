export type MediaType = 'movie' | 'series';

export type AppScreenTab = 'home' | 'search' | 'discover' | 'library' | 'settings';

export type ThemeId =
  | 'crimson'
  | 'coral'
  | 'ruby'
  | 'original'
  | 'arctic_blue'
  | 'emerald'
  | 'rose_gold'
  | 'copper'
  | 'graphite'
  | 'gold'
  | 'custom';

export type NavBarStyle = 'adaptive' | 'expanded' | 'compact' | 'classic';

export type PosterCardStyle = 'clean' | 'titled' | 'compact';

export interface ExternalRatings {
  imdb?: number;
  rottenTomatoes?: number;
  rottenTomatoesCertified?: boolean;
  audienceScore?: number;
  metacritic?: number;
  tmdb?: number;
  trakt?: number;
  letterboxd?: number;
  mal?: number;
}

export interface PersonProfile {
  id: string;
  name: string;
  role: string;
  born: string;
  bio: string;
  tone: string;
  photo?: string;
  creditIds: string[];
}

export interface CastMember {
  id: number;
  personId?: string;
  name: string;
  character: string;
  role?: 'Seiyuu' | 'Ator' | 'Atriz' | 'Diretor' | 'Roteirista' | 'Criador';
  photo?: string;
}

export interface EpisodeVideo {
  id: string;
  season: number;
  episode: number;
  absoluteEpisode?: number;
  imdbId?: string;
  imdbSeason?: number;
  imdbEpisode?: number;
  title: string;
  overview: string;
  released: string;
  airingAt?: number;
  notYetAired?: boolean;
  runtimeMinutes?: number;
  thumbnail?: string;
  rating?: number;
}

export interface SeasonInfo {
  season: number;
  title: string;
  year?: string;
  episodeCount: number;
  anilistId?: number;
  imdbId?: string;
  imdbSeason?: number;
}

export interface MetaPreview {
  id: string;
  type: MediaType;
  name: string;
  altTitles?: string[];
  year: string;
  poster?: string;
  posterHd?: string;
  background?: string;
  logo?: string;
  description: string;
  genres: string[];
  runtime?: string;
  runtimeMinutes?: number;
  badges?: string[];
  imdbRating?: number;
  ratings?: ExternalRatings;
  certification?: string;
  country?: string;
  language?: string;
  status?: string;
  addonId?: string;
  directorId?: string;
  cast?: CastMember[];
  directors?: string[];
  writers?: string[];
  studios?: string[];
  seasonLabel?: string;
  audioTags?: string[];
  trailerUrl?: string;
  videos?: EpisodeVideo[];
  seasonsInfo?: SeasonInfo[];
  relatedSeasonIds?: number[];
  hasPrequel?: boolean;
  collectionId?: string;
  skipSegments?: {
    recap?: [number, number];
    intro?: [number, number];
    outro?: [number, number];
  };
  sampleVideoUrl?: string;
  anilistId?: number;
  idMal?: number;
  kitsuId?: string | number;
  imdbId?: string;
  totalEpisodes?: number;
  nextAiringEpisode?: number;
  nextAiringAt?: number;
  formatLabel?: string;
  recommendations?: MetaPreview[];
}

export interface ContinueWatchingItem {
  id: string;
  metaId: string;
  type: MediaType;
  name: string;
  poster?: string;
  background?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  absoluteEpisodeNumber?: number;
  episodeTitle?: string;
  positionSeconds: number;
  durationSeconds: number;
  lastUpdated: number;
  providerName?: string;
  sampleVideoUrl?: string;
}

export type LibraryStatus = 'watching' | 'plan_to_watch' | 'completed';

export interface LibraryItem {
  metaId: string;
  type: MediaType;
  name: string;
  year: string;
  poster?: string;
  background?: string;
  imdbRating?: number;
  genres: string[];
  status: LibraryStatus;
  addedAt: number;
}

export interface AddonCatalogDef {
  type: string;
  id: string;
  name: string;
  extra?: Array<{
    name: string;
    isRequired?: boolean;
    options?: string[];
  }>;
}

export interface StremioManifest {
  id: string;
  version: string;
  name: string;
  description?: string;
  logo?: string;
  background?: string;
  resources: Array<string | { name: string; types?: string[]; idPrefixes?: string[] }>;
  types: string[];
  catalogs?: AddonCatalogDef[];
  idPrefixes?: string[];
  behaviorHints?: {
    configurable?: boolean;
    configurationRequired?: boolean;
  };
}

export interface InstalledAddon {
  id: string;
  url: string;
  manifest: StremioManifest;
  enabled: boolean;
  installedAt: number;
  isBuiltIn?: boolean;
  cannotDisable?: boolean;
}

export interface StreamItem {
  id: string;
  addonId: string;
  addonName: string;
  title: string;
  subtitle: string;
  url?: string;
  infoHash?: string;
  externalUrl?: string;
  quality: '4K' | '1080p' | '720p' | 'HD' | 'SD';
  codec?: string;
  hdr?: string;
  audio?: string;
  sizeLabel?: string;
  providerTag?: string;
  seeders?: number;
  isDirectPlayable: boolean;
}

export interface SubtitleTrack {
  id: string;
  lang: string;
  label: string;
  url?: string;
  cues?: Array<{ start: number; end: number; text: string }>;
}

export interface DownloadItem {
  id: string;
  metaId: string;
  type: MediaType;
  title: string;
  episodeLabel?: string;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  poster?: string;
  background?: string;
  sizeBytes: number;
  downloadedBytes?: number;
  totalBytes?: number;
  progress: number;
  status: 'downloading' | 'paused' | 'completed' | 'failed';
  quality: string;
  createdAt: number;
  videoUrl?: string;
  localPath?: string;
  playbackUrl?: string;
  folderPath?: string;
  errorMessage?: string;
  sourceStreamId?: string;
  mimeType?: string;
  isCachedInWeb?: boolean;
}

export type HomeRowShape = 'poster' | 'wide' | 'ranked';

export interface HomeCatalogSection {
  id: string;
  title: string;
  subtitle?: string;
  type: 'movie' | 'series' | 'mixed';
  source: 'builtin' | 'addon' | 'collection' | 'xperience';
  kind?: 'continue_watching' | 'collections' | 'spotlight' | 'calendar' | 'catalog';
  addonId?: string;
  catalogId?: string;
  items: MetaPreview[];
  tileShape: HomeRowShape;
  enabled: boolean;
  customizableShape?: boolean;
}

export interface XperienceFolder {
  id: string;
  title: string;
  slug: string;
  subtitle?: string;
  accent?: string;
  gradient?: string;
  backdropUrl?: string;
  logoUrl?: string;
  catalogIds: string[];
}

export interface CollectionFolder {
  id: string;
  name: string;
  tileShape: 'poster' | 'wide' | 'square';
  genreFilter?: string;
  itemIds: string[];
}

export interface NuvioCollection {
  id: string;
  title: string;
  description?: string;
  pinAboveCatalogs: boolean;
  showAllTab: boolean;
  folders: CollectionFolder[];
  createdAt: number;
}

export interface NuvioProfile {
  id: number;
  name: string;
  avatarColorHex: string;
  avatarUrl?: string;
  initials: string;
  tag?: string;
  pin?: string;
  themeId: ThemeId;
  isKids?: boolean;
}

export interface SubtitleAppearance {
  fontSize: number;
  color: string;
  backgroundOpacity: number;
  bottomOffset: number;
  bold: boolean;
}

export type AutoClearCacheInterval = 'off' | 'on_launch' | 'daily' | 'weekly';

export interface PlayerSettings {
  autoPlayNextEpisode: boolean;
  autoSkipIntro: boolean;
  autoSkipRecap: boolean;
  autoSkipOutro: boolean;
  endsAtEnabled: boolean;
  defaultQuality: 'auto' | '4K' | '1080p' | '720p';
  autoEnableSubtitles?: boolean;
  hideCastButton?: boolean;
  hidePartyButton?: boolean;
  preferredSubtitleLang: string;
  preferredAudioLang: string;
  rememberPlaybackSpeed: boolean;
  playbackSpeed: number;
  autoClearCacheInterval?: AutoClearCacheInterval;
  lastCacheClearedAt?: number;
  subtitles: SubtitleAppearance;
}

export type SyncSourceId = 'animix' | 'mal' | 'anilist' | 'kitsu';

export interface SyncedTrackerEntry {
  provider: 'mal' | 'anilist' | 'kitsu';
  remoteId: string;
  malId?: number;
  anilistId?: number;
  kitsuId?: string;
  name: string;
  type: MediaType;
  status: LibraryStatus;
  episodesWatched: number;
  totalEpisodes?: number;
  year?: number;
  poster: string;
  background?: string;
  imdbRating?: number;
  genres: string[];
  updatedAt: number;
}

export interface IntegrationState {
  malConnected: boolean;
  malUsername?: string;
  anilistConnected: boolean;
  anilistUsername?: string;
  kitsuConnected: boolean;
  kitsuUsername?: string;
  librarySource?: SyncSourceId;
  progressSource?: SyncSourceId;
  tmdbEnrichmentEnabled: boolean;
  debridProvider: 'none' | 'real_debrid' | 'alldebrid' | 'premiumize' | 'torbox';
  debridConfigured: boolean;
  episodeNotificationsEnabled: boolean;
  blurUnwatchedThumbnails: boolean;
}

export interface CalendarEntry {
  id: string;
  metaId: string;
  type: MediaType;
  seriesName: string;
  episodeTitle: string;
  seasonNumber: number;
  episodeNumber: number;
  airDate: string; // YYYY-MM-DD
  airTime?: string;
  airingAt?: number;
  poster?: string;
  background?: string;
  watched: boolean;
}

export type PartyMessageKind = 'text' | 'gif' | 'sticker' | 'system';
export type PartyControlLock = 'host_only' | 'everyone';

export interface PartyMessage {
  id: string;
  roomCode?: string;
  senderUid?: string;
  user: string;
  initials?: string;
  avatarUrl?: string;
  text: string;
  time: string;
  color: string;
  kind?: PartyMessageKind;
  mediaUrl?: string;
  stickerId?: string;
  replyToId?: string;
  replyToUser?: string;
  replyToPreview?: string;
  reactions?: Record<string, string[]>;
  videoTimestampSec?: number;
  createdAtMs?: number;
}

export interface WatchRoomDoc {
  roomCode: string;
  hostUid: string;
  hostName: string;
  metaId: string;
  metaType: MediaType;
  title: string;
  poster?: string;
  background?: string;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  playbackStatus: 'playing' | 'paused';
  positionSeconds: number;
  playbackRate: number;
  stateUpdatedAtMs: number;
  stateSeq?: number;
  lastActionBy?: string;
  serverUpdatedAtMs?: number;
  controlLock: PartyControlLock;
  active: boolean;
}

export interface WatchRoomParticipant {
  roomCode: string;
  uid: string;
  name: string;
  initials: string;
  color: string;
  avatarUrl?: string;
  role: 'host' | 'guest';
  ready: boolean;
  joinedAtMs: number;
  lastSeenMs: number;
}

export interface SavedGifItem {
  id: string;
  url: string;
  label: string;
  addedAt: number;
}

export interface NuvioSettingsState {
  themeId: ThemeId;
  amoledEnabled: boolean;
  customThemeColor: string;
  navBarStyle: NavBarStyle;
  navBarGlowEnabled: boolean;
  posterCardStyle: PosterCardStyle;
  showRatingsOnPosters: boolean;
  showLibraryBadge: boolean;
  showResumePromptOnLaunch: boolean;
  player: PlayerSettings;
  integrations: IntegrationState;
  homeCatalogOrder: string[];
  hiddenCatalogIds: string[];
  homeRowShapes?: Record<string, HomeRowShape>;
  homeRowTitles?: Record<string, string>;
}

export interface ProfileWatchStats {
  totalSeconds: number;
  byGenre: Record<string, number>;
}

export interface PlayerLaunchData {
  meta: MetaPreview;
  episode?: EpisodeVideo;
  stream: StreamItem;
  availableStreams?: StreamItem[];
  initialPositionSeconds?: number;
}

export type AppNotificationKind = 'calendar_release' | 'watching_new_episode' | 'app_update';

export interface AppNotificationTarget {
  action: 'open_meta' | 'open_calendar' | 'open_updates';
  metaId?: string;
  mediaType?: MediaType;
  episodeNumber?: number;
  seasonNumber?: number;
}

export interface AppNotificationItem {
  id: string;
  key: string;
  kind: AppNotificationKind;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  image?: string;
  metaLabel?: string;
  target: AppNotificationTarget;
}

