import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  ArrowLeftRight,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Gauge,
  Languages,
  Layers,
  ListVideo,
  Lock,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipForward,
  SlidersHorizontal,
  Subtitles,
  Unlock,
  Upload,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { CastSheetContent } from './CastSheetContent';
import type { CastSessionSnapshot } from '../services/castService';

const Rewind10Icon: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.85))' }}
  >
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <polyline points="3 3 3 8 8 8" />
    <text
      x="12"
      y="14.9"
      textAnchor="middle"
      fill="currentColor"
      stroke="none"
      fontSize="6.8"
      fontWeight="700"
      fontFamily="system-ui, sans-serif"
    >
      10
    </text>
  </svg>
);

const Forward10Icon: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.85))' }}
  >
    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.85.83 6.74 2.74L21 8" />
    <polyline points="21 3 21 8 16 8" />
    <text
      x="12"
      y="14.9"
      textAnchor="middle"
      fill="currentColor"
      stroke="none"
      fontSize="6.8"
      fontWeight="700"
      fontFamily="system-ui, sans-serif"
    >
      10
    </text>
  </svg>
);

const NuvioCcIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active = false,
  className = 'w-6 h-5',
}) => (
  <div
    className={`rounded-[5px] border-[1.8px] flex items-center justify-center font-bold text-[9px] tracking-tight transition select-none ${className} ${
      active
        ? 'border-white text-white bg-white/25 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]'
        : 'border-white/80 text-white/85 hover:border-white hover:text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]'
    }`}
  >
    CC
  </div>
);

const NuvioAudioTrackIcon: React.FC<{ muted?: boolean; className?: string }> = ({
  muted = false,
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.85))' }}
  >
    <rect x="7" y="3.5" width="10" height="17" rx="5" />
    <circle cx="12" cy="8.5" r="1.4" fill="currentColor" />
    <circle cx="12" cy="15.5" r="1.4" fill="currentColor" />
    {muted && <line x1="4" y1="4" x2="20" y2="20" stroke="#FF4D5A" strokeWidth="2.2" />}
  </svg>
);

const NuvioAspectIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.85))' }}
  >
    <path d="M4 8V5a1 1 0 0 1 1-1h3" />
    <path d="M16 4h3a1 1 0 0 1 1 1v3" />
    <path d="M20 16v3a1 1 0 0 1-1 1h-3" />
    <path d="M8 20H5a1 1 0 0 1-1-1v-3" />
  </svg>
);
import {
  EpisodeVideo,
  InstalledAddon,
  PartyControlLock,
  PartyMessage,
  PlayerLaunchData,
  PlayerSettings,
  StreamItem,
  SubtitleTrack,
  WatchRoomDoc,
  WatchRoomParticipant,
  NuvioProfile,
} from '../types/nuvio';
import type { SendMessageInput } from '../services/watchParty';
import { calcEndsAt } from '../utils/endsAt';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { resolveStreamsForAnime, resolveSubtitlesForAnime } from '../services/stremio';
import { isStreamDubbedInPortuguese } from '../utils/animeAudio';
import { formatEpisodeReleaseHint, isUnreleasedEpisode } from '../utils/animeStatus';
import {
  EpisodeSkipSegments,
  fetchEpisodeSkipSegments,
  formatSkipTime,
  getActiveSkipSegment,
  SkipSegment,
} from '../services/aniskip';
import {
  fetchAndParseSubtitleTrack,
  getActiveSubtitleText,
  isPortugueseSubLang,
  parseSubtitleText,
  SubtitleCue,
} from '../utils/subtitles';
import { AgeRatingBadge } from './AgeRatingBadge';
import { AnimixLoader } from './AnimixLoader';
import { LivePartyPopups, type LivePartyPopupItem } from './LivePartyPopups';
import { PlayerPartyDrawer } from './PlayerPartyDrawer';
import { enterPlayerLandscape, exitPlayerLandscape } from '../utils/nativeBridge';
import {
  buildHlsQualityOptions,
  buildStreamQualityOptions,
  formatNetworkSpeedLabel,
  mapDefaultQualityToHeight,
  pickTargetHeightForNetwork,
  resolveNetworkSpeedSnapshot,
  selectQualityOptionForHeight,
  smoothBandwidthMbps,
  type HlsLevelSummary,
  type QualityOption,
} from '../utils/streamQuality';

interface PlayerViewProps {
  launch: PlayerLaunchData;
  playerSettings: PlayerSettings;
  addons: InstalledAddon[];
  partyCode: string;
  partyMessages: PartyMessage[];
  partyRoom?: WatchRoomDoc | null;
  partyParticipants?: WatchRoomParticipant[];
  partyIsHost?: boolean;
  partyCanControl?: boolean;
  currentUserUid?: string;
  signedIn?: boolean;
  activeProfile?: NuvioProfile;
  partyRoomBusy?: boolean;
  partyRoomError?: string | null;
  onPartySignIn?: () => void;
  onPartyCreateRoom?: (
    controlLock: PartyControlLock,
    initialPlayback?: {
      playbackStatus: 'playing' | 'paused';
      positionSeconds: number;
      playbackRate: number;
    },
  ) => void;
  onPartyJoinRoom?: (code: string) => void;
  onPartyLeaveRoom?: () => void;
  onPartyCloseRoom?: () => void;
  onPartySetControlLock?: (next: PartyControlLock) => void;
  onPartyCopyCode?: (code: string) => void;
  onPartySyncPlayback?: (patch: {
    playbackStatus: 'playing' | 'paused';
    positionSeconds: number;
    playbackRate?: number;
  }) => void;
  onPartySendMessage?: (input: SendMessageInput) => Promise<void> | void;
  onPartyReact?: (message: PartyMessage, emoji: string) => void;
  onPartyDeleteMessage?: (messageId: string) => void;
  onPartyCopyInvite?: () => void;
  onUpdatePlayerSettings: (patch: Partial<PlayerSettings>) => void;
  onProgress: (
    positionSeconds: number,
    durationSeconds: number,
    activeStream?: StreamItem,
    immediate?: boolean,
  ) => void;
  onWatchTime?: (elapsedSeconds: number) => void;
  onNextEpisode: (episode: EpisodeVideo) => void;
  onOpenFullParty: () => void;
  onClose: () => void;
}

type PlayerSheet = 'party' | 'cast' | 'audio' | 'subtitles' | 'source' | 'episodes' | null;
type VideoFitMode = 'contain' | 'cover' | 'zoom';

interface EmbeddedTrackOption {
  id: string;
  label: string;
  lang: string;
  kind: 'hls' | 'native';
  index: number;
}

const SPEEDS = [0.75, 1.0, 1.25, 1.5, 2.0];
const SUBTITLE_COLORS = [
  { label: 'Branco', hex: '#FFFFFF' },
  { label: 'Amarelo', hex: '#FACC15' },
  { label: 'Ciano', hex: '#38BDF8' },
  { label: 'Verde', hex: '#4ADE80' },
];

function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|$|#)/i.test(url) || /\/hls\b|playlist\.m3u8/i.test(url);
}

function isPlaceholderStream(stream: StreamItem): boolean {
  return (
    !stream.url ||
    stream.addonId === 'searching' ||
    stream.addonId === 'nuvio-addons' ||
    stream.addonId === 'demo' ||
    stream.addonId === 'sample'
  );
}

type AudioLangKey = 'pt-dub' | 'dual' | 'jp-sub' | 'en-dub' | 'es-dub' | 'default';

interface StreamAudioLangInfo {
  key: AudioLangKey;
  label: string;
  badge: string;
  order: number;
}

function detectStreamAudioLang(stream: StreamItem): StreamAudioLangInfo {
  const raw = `${stream.audio || ''} ${stream.title || ''} ${stream.subtitle || ''} ${stream.providerTag || ''} ${stream.addonName || ''}`.toLowerCase();

  if (/\bdual[\s_-]*(?:áudio|audio)?\b/i.test(raw)) {
    return { key: 'dual', label: 'Dual Áudio (PT-BR / Japonês)', badge: 'DUAL', order: 1 };
  }
  if (
    /\b(dublado|dub|pt-?br|portugu[eê]s|brazilian)\b|🇧🇷/i.test(raw) &&
    !/\b(only sub|somente legendado)\b/i.test(raw)
  ) {
    return { key: 'pt-dub', label: 'Português (Dublado)', badge: 'PT-BR', order: 0 };
  }
  if (/\b(legendado|leg|subbed|japon[eê]s|japones|japanese|jpn|raw|original)\b|🇯🇵/i.test(raw)) {
    return { key: 'jp-sub', label: 'Japonês · Original (Legendado)', badge: 'JP', order: 2 };
  }
  if (/\b(english|ingl[eê]s|eng dub|en-us)\b|🇺🇸|🇬🇧/i.test(raw)) {
    return { key: 'en-dub', label: 'Inglês (Dublado)', badge: 'EN', order: 3 };
  }
  if (/\b(espa[nñ]ol|latino|castellano)\b|🇪🇸|🇲🇽/i.test(raw)) {
    return { key: 'es-dub', label: 'Espanhol', badge: 'ES', order: 4 };
  }
  return { key: 'default', label: 'Áudio padrão da fonte', badge: 'PADRÃO', order: 5 };
}

function scoreStreamQualityRank(quality: string): number {
  if (quality === '4K') return 5;
  if (quality === '1080p') return 4;
  if (quality === '720p') return 3;
  if (quality === 'HD') return 2;
  return 1;
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  launch,
  playerSettings,
  addons,
  partyCode: _partyCode,
  partyMessages,
  partyRoom = null,
  partyParticipants = [],
  partyIsHost = false,
  partyCanControl = false,
  currentUserUid,
  signedIn = false,
  activeProfile,
  partyRoomBusy = false,
  partyRoomError = null,
  onPartySignIn,
  onPartyCreateRoom,
  onPartyJoinRoom,
  onPartyLeaveRoom,
  onPartyCloseRoom,
  onPartySetControlLock,
  onPartyCopyCode,
  onPartySyncPlayback,
  onPartySendMessage,
  onPartyReact,
  onPartyDeleteMessage,
  onPartyCopyInvite,
  onUpdatePlayerSettings,
  onProgress,
  onWatchTime,
  onNextEpisode,
  onOpenFullParty: _onOpenFullParty,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const localSubInputRef = useRef<HTMLInputElement | null>(null);

  const controlsTimeoutRef = useRef<number | null>(null);
  const tapTimeoutRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' }>({
    time: 0,
    zone: 'center',
  });
  const pointerDownRef = useRef<{
    x: number;
    y: number;
    at: number;
    pointerId: number;
  } | null>(null);
  const lastPointerTapAtRef = useRef(0);
  const showControlsRef = useRef(true);
  const failedUrlsRef = useRef<Set<string>>(new Set());
  const hlsTriedFallbackRef = useRef<Set<string>>(new Set());

  const {
    meta,
    episode,
    stream: initialStream,
    initialPositionSeconds = 0,
    availableStreams: initialAvailable,
  } = launch;

  const [currentStream, setCurrentStream] = useState<StreamItem>(initialStream);
  const [allStreams, setAllStreams] = useState<StreamItem[]>(() =>
    (initialAvailable && initialAvailable.length > 0 ? initialAvailable : [initialStream]).filter(
      (s) => !isPlaceholderStream(s),
    ),
  );
  const [loadingStreams, setLoadingStreams] = useState(() => isPlaceholderStream(initialStream));
  const [pendingStreamAddons, setPendingStreamAddons] = useState<string[]>([]);
  const loadingStreamsRef = useRef(isPlaceholderStream(initialStream));

  const fallbackDurationSec = (episode?.runtimeMinutes ?? meta.runtimeMinutes ?? 24) * 60;

  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState(playerSettings.playbackSpeed || 1);
  const [fitMode, setFitMode] = useState<VideoFitMode>('contain');
  const [currentTime, setCurrentTime] = useState(initialPositionSeconds);
  const [seekingTime, setSeekingTime] = useState<number | null>(null);
  const [duration, setDuration] = useState(fallbackDurationSec);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Legendas & faixas de áudio
  const [addonSubtitles, setAddonSubtitles] = useState<SubtitleTrack[]>([]);
  const [localSubtitles, setLocalSubtitles] = useState<SubtitleTrack[]>([]);
  const [embeddedSubTracks, setEmbeddedSubTracks] = useState<EmbeddedTrackOption[]>([]);
  const [hlsAudioTracks, setHlsAudioTracks] = useState<Array<{ index: number; name: string; lang?: string }>>([]);
  const [activeHlsAudioIdx, setActiveHlsAudioIdx] = useState<number>(-1);

  // Qualidade adaptativa (Automática por rede / Manual HLS ou por fonte)
  const [sourceSheetTab, setSourceSheetTab] = useState<'quality' | 'sources'>('quality');
  const [hlsLevels, setHlsLevels] = useState<HlsLevelSummary[]>([]);
  const [activeHlsLevelIdx, setActiveHlsLevelIdx] = useState<number>(-1);
  const [qualityMode, setQualityMode] = useState<string>(() =>
    playerSettings.defaultQuality === 'auto'
      ? 'auto'
      : `default:${playerSettings.defaultQuality}`,
  );
  const [measuredMbps, setMeasuredMbps] = useState<number | null>(null);
  const [hlsBandwidthBps, setHlsBandwidthBps] = useState<number | null>(null);
  const [netTick, setNetTick] = useState(0);

  const [loadingSubtitles, setLoadingSubtitles] = useState(false);
  const [selectedSubId, setSelectedSubId] = useState<string>('off');
  const [subtitleLoadingId, setSubtitleLoadingId] = useState<string | null>(null);
  const [subtitleError, setSubtitleError] = useState<string | null>(null);
  const [activeCues, setActiveCues] = useState<SubtitleCue[]>([]);
  const [activeCueLine, setActiveCueLine] = useState<string | null>(null);
  const [nativeCueText, setNativeCueText] = useState<string | null>(null);
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState(0);
  const [subSheetTab, setSubSheetTab] = useState<'tracks' | 'style'>('tracks');

  // Episódios por temporada dentro do player
  const [episodeSheetSeason, setEpisodeSheetSeason] = useState<number>(episode?.season ?? 1);

  // Controles HUD & travamento
  const [showControls, setShowControls] = useState(true);
  const [screenLocked, setScreenLocked] = useState(false);
  const [sheet, setSheet] = useState<PlayerSheet>(null);
  const [castState, setCastState] = useState<CastSessionSnapshot>({
    active: false,
    provider: null,
    deviceName: '',
    playerState: 'idle',
    currentTime: 0,
    duration: 0,
    isMuted: false,
  });
  // Estados de animação suave de entrada e saída para painéis inferiores e gaveta da sala
  const [renderedModalSheet, setRenderedModalSheet] = useState<Exclude<PlayerSheet, 'party' | null> | null>(null);
  const [modalSheetOpen, setModalSheetOpen] = useState(false);
  const [partyMounted, setPartyMounted] = useState(false);
  const [partyMotionOpen, setPartyMotionOpen] = useState(false);
  const [partyDrawerTab, setPartyDrawerTab] = useState<'session' | 'chat'>('session');
  const [unreadPartyChatCount, setUnreadPartyChatCount] = useState(0);
  const [liveChatPopups, setLiveChatPopups] = useState<LivePartyPopupItem[]>([]);

  const [showSpeedPopover, setShowSpeedPopover] = useState(false);
  const [rippleAnim, setRippleAnim] = useState<{ side: 'left' | 'right'; label: string } | null>(null);
  const [nowTick, setNowTick] = useState(0);
  const [floatingBursts, setFloatingBursts] = useState<Array<{ id: string; emoji: string; leftPct: number }>>([]);
  const [skipSegments, setSkipSegments] = useState<EpisodeSkipSegments | null>(null);
  const [activeSkipSegment, setActiveSkipSegment] = useState<SkipSegment | null>(null);

  const hasPlayedRef = useRef(initialPositionSeconds > 0);
  const currentTimeRef = useRef(initialPositionSeconds);
  const durationRef = useRef(fallbackDurationSec);
  const bufferedEndRef = useRef(0);
  const seekingTimeRef = useRef<number | null>(null);
  const lastRenderedSecRef = useRef(Math.floor(initialPositionSeconds));
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressThumbRef = useRef<HTMLDivElement | null>(null);
  const rangeInputRef = useRef<HTMLInputElement | null>(null);
  const currentStreamRef = useRef(initialStream);
  const allStreamsRef = useRef(allStreams);
  const speedRef = useRef(speed);
  const initialPositionRef = useRef(initialPositionSeconds);
  const streamErrorRef = useRef<string | null>(null);
  const sheetRef = useRef<PlayerSheet>(null);
  const selectedSubIdRef = useRef(selectedSubId);
  const activeCuesRef = useRef(activeCues);
  const activeCueLineRef = useRef<string | null>(null);
  const subtitleOffsetSecRef = useRef(subtitleOffsetSec);
  const activeSkipSigRef = useRef('');
  const onProgressRef = useRef(onProgress);
  const onWatchTimeRef = useRef(onWatchTime);
  const lastWatchTickMsRef = useRef<number | null>(null);
  const accumWatchSecRef = useRef(0);
  const initialSeekAppliedRef = useRef(false);
  const userTouchedSubRef = useRef(false);
  const isRemotePartyUpdateRef = useRef(false);
  const lastRemoteStateAtRef = useRef(0);
  const lastAppliedPartyKeyRef = useRef('');
  const pendingPartySyncRef = useRef<{
    targetSec: number;
    status: 'playing' | 'paused';
    rate: number;
    receivedAtMs: number;
  } | null>(null);
  const lastLocalPartyActionRef = useRef<{
    status: 'playing' | 'paused';
    pos: number;
    atMs: number;
  } | null>(null);
  const seenPartyMsgIdsRef = useRef<Set<string>>(new Set());
  const prevPartyReactionsRef = useRef<Map<string, Record<string, string[]>>>(new Map());
  const partyBaselineRoomRef = useRef<string | null>(null);
  const partyBaselineHydratedRef = useRef(false);
  const partyJoinedAtMsRef = useRef(Date.now());
  const popupTimersRef = useRef<number[]>([]);
  const skipSegmentsRef = useRef<EpisodeSkipSegments | null>(null);
  const autoSkippedTypesRef = useRef<Set<string>>(new Set());
  const qualityModeRef = useRef(qualityMode);
  const resumeOnStreamSwapRef = useRef<number | null>(null);
  const lastAutoStreamSwapAtRef = useRef(0);
  const measuredMbpsRef = useRef<number | null>(null);
  const hlsBandwidthBpsRef = useRef<number | null>(null);

  qualityModeRef.current = qualityMode;
  measuredMbpsRef.current = measuredMbps;
  hlsBandwidthBpsRef.current = hlsBandwidthBps;
  showControlsRef.current = showControls;
  sheetRef.current = sheet;
  seekingTimeRef.current = seekingTime;
  selectedSubIdRef.current = selectedSubId;
  activeCuesRef.current = activeCues;
  subtitleOffsetSecRef.current = subtitleOffsetSec;

  durationRef.current = duration;
  currentStreamRef.current = currentStream;
  allStreamsRef.current = allStreams;
  loadingStreamsRef.current = loadingStreams;
  speedRef.current = speed;
  initialPositionRef.current = initialPositionSeconds;
  streamErrorRef.current = streamError;
  onProgressRef.current = onProgress;
  onWatchTimeRef.current = onWatchTime;
  skipSegmentsRef.current = skipSegments;

  const flushWatchTime = useCallback((force = false) => {
    const whole = Math.floor(accumWatchSecRef.current);
    if (whole <= 0) return;
    if (!force && whole < 15) return;
    accumWatchSecRef.current -= whole;
    onWatchTimeRef.current?.(whole);
  }, []);

  // Reseta a guarda de auto-skip ao trocar de episódio
  useEffect(() => {
    autoSkippedTypesRef.current = new Set();
    setSkipSegments(null);
  }, [meta.id, episode?.id, episode?.episode]);

  // Busca timestamps reais de abertura, encerramento e recap via AniSkip (com fallback local)
  useEffect(() => {
    let cancelled = false;
    const epNum = episode?.episode ?? 1;
    const lenSec = videoReady && duration > 60 ? duration : 0;
    void fetchEpisodeSkipSegments(meta, epNum, lenSec).then((result) => {
      if (!cancelled) {
        setSkipSegments(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [meta, episode?.episode, videoReady, duration]);

  // Dispara reações flutuantes e notificações pop-up estilo live quando novas mensagens/reações chegam
  const triggerFloatingEmoji = useCallback((emoji: string) => {
    const id = `burst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const leftPct = 15 + Math.random() * 60;
    setFloatingBursts((prev) => [...prev.slice(-10), { id, emoji, leftPct }]);
    window.setTimeout(() => {
      setFloatingBursts((prev) => prev.filter((b) => b.id !== id));
    }, 2300);
  }, []);

  const enqueueLivePopup = useCallback((item: Omit<LivePartyPopupItem, 'exiting'>) => {
    setLiveChatPopups((prev) => [...prev.slice(-2), { ...item, exiting: false }]);
    const fadeTimer = window.setTimeout(() => {
      setLiveChatPopups((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, exiting: true } : p)),
      );
    }, 3000);
    const removeTimer = window.setTimeout(() => {
      setLiveChatPopups((prev) => prev.filter((p) => p.id !== item.id));
    }, 3380);
    popupTimersRef.current.push(fadeTimer, removeTimer);
  }, []);

  useEffect(() => {
    return () => {
      popupTimersRef.current.forEach((id) => window.clearTimeout(id));
      popupTimersRef.current = [];
    };
  }, []);

  const isViewingPartyChat = sheet === 'party' && partyDrawerTab === 'chat';

  useEffect(() => {
    if (isViewingPartyChat) {
      setUnreadPartyChatCount(0);
      setLiveChatPopups([]);
    }
  }, [isViewingPartyChat]);

  useEffect(() => {
    const roomCode = partyRoom?.active ? partyRoom.roomCode : null;
    if (partyBaselineRoomRef.current !== roomCode) {
      partyBaselineRoomRef.current = roomCode;
      partyJoinedAtMsRef.current = Date.now();
      partyBaselineHydratedRef.current = false;
      seenPartyMsgIdsRef.current.clear();
      prevPartyReactionsRef.current.clear();
      setLiveChatPopups([]);
      setUnreadPartyChatCount(0);
      if (roomCode && partyMessages.length > 0) {
        partyMessages.forEach((m) => {
          seenPartyMsgIdsRef.current.add(m.id);
          if (m.reactions) prevPartyReactionsRef.current.set(m.id, m.reactions);
        });
        partyBaselineHydratedRef.current = true;
      }
      return;
    }

    if (!roomCode) return;

    // Primeira hidratação de histórico da sala após entrar — evita flood de mensagens antigas
    if (!partyBaselineHydratedRef.current) {
      if (partyMessages.length > 0) {
        const recentCutoff = partyJoinedAtMsRef.current - 2500;
        const allOld = partyMessages.every((m) => (m.createdAtMs ?? 0) < recentCutoff);
        if (allOld || partyMessages.length > 1) {
          partyMessages.forEach((m) => {
            seenPartyMsgIdsRef.current.add(m.id);
            if (m.reactions) prevPartyReactionsRef.current.set(m.id, m.reactions);
          });
          partyBaselineHydratedRef.current = true;
          return;
        }
        partyBaselineHydratedRef.current = true;
      } else {
        return;
      }
    }

    const isPureEmojiBurst = (raw: string): boolean => {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.length > 12) return false;
      if (/[a-zA-Z0-9]/.test(trimmed)) return false;
      return /\p{Extended_Pictographic}/u.test(trimmed);
    };

    const summarizeMsg = (m: PartyMessage): string => {
      if (m.kind === 'sticker') return 'figurinha';
      if (m.kind === 'gif') return 'GIF';
      const txt = m.text.trim();
      return txt.length > 18 ? `"${txt.slice(0, 18)}…"` : `"${txt}"`;
    };

    let newUnread = 0;

    for (const msg of partyMessages) {
      const isNewMsg = !seenPartyMsgIdsRef.current.has(msg.id);
      if (isNewMsg) {
        seenPartyMsgIdsRef.current.add(msg.id);
        const isMine = Boolean(currentUserUid && msg.senderUid === currentUserUid);
        if (!isMine && msg.kind !== 'system') {
          if (msg.kind === 'sticker') {
            triggerFloatingEmoji('🔥');
          } else if (msg.kind !== 'gif' && isPureEmojiBurst(msg.text)) {
            triggerFloatingEmoji(msg.text.trim());
          }

          if (!isViewingPartyChat) {
            newUnread += 1;
            const initials = (msg.initials || msg.user[0] || 'A').slice(0, 2).toUpperCase();
            const authorPart = partyParticipants.find((p) => p.uid === msg.senderUid);
            const avatarUrl = msg.avatarUrl || authorPart?.avatarUrl;
            if (msg.kind === 'sticker') {
              enqueueLivePopup({
                id: `pop_${msg.id}`,
                kind: 'sticker',
                user: msg.user,
                initials,
                color: msg.color,
                avatarUrl,
                stickerId: msg.stickerId,
                text: msg.text,
              });
            } else if (msg.kind === 'gif' && msg.mediaUrl) {
              enqueueLivePopup({
                id: `pop_${msg.id}`,
                kind: 'gif',
                user: msg.user,
                initials,
                color: msg.color,
                avatarUrl,
                mediaUrl: msg.mediaUrl,
                text: msg.text,
              });
            } else if (isPureEmojiBurst(msg.text)) {
              enqueueLivePopup({
                id: `pop_${msg.id}`,
                kind: 'emoji',
                user: msg.user,
                initials,
                color: msg.color,
                avatarUrl,
                emoji: msg.text.trim(),
              });
            } else {
              enqueueLivePopup({
                id: `pop_${msg.id}`,
                kind: 'text',
                user: msg.user,
                initials,
                color: msg.color,
                avatarUrl,
                text: msg.text,
              });
            }
          }
        }
      }

      // Detecta novas reações com emojis em qualquer mensagem
      const prevReactions = prevPartyReactionsRef.current.get(msg.id) ?? {};
      const nextReactions = msg.reactions ?? {};
      for (const [emoji, uids] of Object.entries(nextReactions)) {
        if (!Array.isArray(uids)) continue;
        const prevUids = Array.isArray(prevReactions[emoji]) ? prevReactions[emoji] : [];
        for (const uid of uids) {
          if (!prevUids.includes(uid) && uid !== currentUserUid) {
            triggerFloatingEmoji(emoji);
            if (!isViewingPartyChat) {
              const reactor = partyParticipants.find((p) => p.uid === uid);
              const reactorName = reactor?.name || 'Alguém';
              const reactorInitials = (reactor?.initials || reactorName[0] || 'A')
                .slice(0, 2)
                .toUpperCase();
              enqueueLivePopup({
                id: `react_${msg.id}_${emoji}_${uid}_${Date.now()}`,
                kind: 'reaction',
                user: reactorName,
                initials: reactorInitials,
                color: reactor?.color || '#E52338',
                avatarUrl: reactor?.avatarUrl,
                emoji,
                text: summarizeMsg(msg),
              });
            }
          }
        }
      }
      if (msg.reactions) {
        prevPartyReactionsRef.current.set(msg.id, msg.reactions);
      }
    }

    if (newUnread > 0 && !isViewingPartyChat) {
      setUnreadPartyChatCount((prev) => prev + newUnread);
    }
  }, [
    partyRoom?.active,
    partyRoom?.roomCode,
    partyMessages,
    partyParticipants,
    currentUserUid,
    isViewingPartyChat,
    triggerFloatingEmoji,
    enqueueLivePopup,
  ]);

  const applyRemotePartyState = useCallback(
    (payload: {
      targetSec: number;
      status: 'playing' | 'paused';
      rate: number;
      receivedAtMs: number;
    }) => {
      const v = videoRef.current;
      if (!v || v.readyState < 1) {
        pendingPartySyncRef.current = payload;
        return;
      }
      pendingPartySyncRef.current = null;
      const extraElapsed =
        payload.status === 'playing'
          ? Math.max(0, Math.min(15, (Date.now() - payload.receivedAtMs) / 1000)) * payload.rate
          : 0;
      const dur = durationRef.current || (Number.isFinite(v.duration) ? v.duration : 86400);
      const finalSec = Math.max(0, Math.min(dur, payload.targetSec + extraElapsed));

      isRemotePartyUpdateRef.current = true;
      try {
        const drift = Math.abs(v.currentTime - finalSec);
        if (drift > 1.2) {
          v.currentTime = finalSec;
          setCurrentTime(finalSec);
          currentTimeRef.current = finalSec;
        }
        if (payload.rate && Math.abs(v.playbackRate - payload.rate) > 0.05) {
          v.playbackRate = payload.rate;
          setSpeed(payload.rate);
        }
        if (payload.status === 'playing' && v.paused) {
          v.play()
            .then(() => {
              setAutoplayBlocked(false);
              setPlaying(true);
            })
            .catch(() => {
              setAutoplayBlocked(true);
            });
        } else if (payload.status === 'paused' && !v.paused) {
          v.pause();
          setPlaying(false);
        }
      } finally {
        window.setTimeout(() => {
          isRemotePartyUpdateRef.current = false;
        }, 350);
      }
    },
    [],
  );

  // Sincronização em tempo real do Watch Party (usa stateSeq monotônico do servidor, imune a relógios dessincronizados)
  useEffect(() => {
    if (!partyRoom || !partyRoom.active) {
      lastAppliedPartyKeyRef.current = '';
      pendingPartySyncRef.current = null;
      return;
    }
    if (partyRoom.metaId !== meta.id) return;

    const seqPart = partyRoom.stateSeq ?? 0;
    const key = `${partyRoom.roomCode}:${seqPart}:${partyRoom.stateUpdatedAtMs}:${partyRoom.playbackStatus}:${Math.round(partyRoom.positionSeconds * 2)}:${partyRoom.playbackRate}`;
    if (key === lastAppliedPartyKeyRef.current) return;
    lastAppliedPartyKeyRef.current = key;

    // Ignora eco da nossa própria ação recente (evita travar ou dar pulo para trás no anfitrião)
    const local = lastLocalPartyActionRef.current;
    if (
      local &&
      currentUserUid &&
      partyRoom.lastActionBy === currentUserUid &&
      Date.now() - local.atMs < 4000 &&
      local.status === partyRoom.playbackStatus &&
      Math.abs(local.pos - partyRoom.positionSeconds) < 3.0
    ) {
      return;
    }

    // Se estiver pausado, o segundo é sempre exato (zero compensação de tempo)
    let elapsedSec = 0;
    if (partyRoom.playbackStatus === 'playing') {
      if (typeof partyRoom.serverUpdatedAtMs === 'number') {
        const serverDelta = (Date.now() - partyRoom.serverUpdatedAtMs) / 1000;
        if (serverDelta > 0 && serverDelta < 20) {
          elapsedSec = serverDelta * (partyRoom.playbackRate || 1);
        }
      } else {
        const clientDelta = (Date.now() - partyRoom.stateUpdatedAtMs) / 1000;
        if (clientDelta > 0 && clientDelta < 5) {
          elapsedSec = clientDelta * (partyRoom.playbackRate || 1);
        }
      }
    }

    const targetSec = Math.max(
      0,
      Math.min(durationRef.current || 86400, partyRoom.positionSeconds + elapsedSec),
    );
    applyRemotePartyState({
      targetSec,
      status: partyRoom.playbackStatus,
      rate: partyRoom.playbackRate || 1,
      receivedAtMs: Date.now(),
    });
  }, [
    partyRoom?.roomCode,
    partyRoom?.active,
    partyRoom?.metaId,
    partyRoom?.playbackStatus,
    partyRoom?.positionSeconds,
    partyRoom?.playbackRate,
    partyRoom?.stateUpdatedAtMs,
    partyRoom?.stateSeq,
    partyRoom?.lastActionBy,
    partyRoom?.serverUpdatedAtMs,
    currentUserUid,
    meta.id,
    applyRemotePartyState,
  ]);

  // Pulso periódico do controlador (a cada 6s apenas enquanto reproduz) para corrigir atraso/buffering dos convidados
  useEffect(() => {
    if (!partyRoom?.active || !partyCanControl || !onPartySyncPlayback) return;
    if (partyRoom.metaId !== meta.id || !playing) return;
    const timer = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.paused || v.seeking || v.readyState < 2 || isRemotePartyUpdateRef.current) return;
      lastLocalPartyActionRef.current = {
        status: 'playing',
        pos: v.currentTime,
        atMs: Date.now(),
      };
      onPartySyncPlayback({
        playbackStatus: 'playing',
        positionSeconds: v.currentTime,
        playbackRate: speed,
      });
    }, 6000);
    return () => window.clearInterval(timer);
  }, [
    partyRoom?.active,
    partyRoom?.metaId,
    partyCanControl,
    onPartySyncPlayback,
    meta.id,
    playing,
    speed,
  ]);

  const commitProgress = useCallback((immediate = false, overridePos?: number) => {
    if (!hasPlayedRef.current || streamErrorRef.current) return;
    const dur = durationRef.current;
    if (!dur || dur < 5) return;
    const pos = overridePos !== undefined ? overridePos : currentTimeRef.current;
    if (pos <= 0 && overridePos === undefined) return;
    onProgressRef.current(pos, dur, currentStreamRef.current, immediate);
  }, []);

  // Abre automaticamente na horizontal real (Android Activity + Fullscreen API fallback) ao iniciar o player
  useEffect(() => {
    void enterPlayerLandscape(containerRef.current);

    return () => {
      lastWatchTickMsRef.current = null;
      flushWatchTime(true);
      if (tapTimeoutRef.current) window.clearTimeout(tapTimeoutRef.current);
      if (controlsTimeoutRef.current) window.clearTimeout(controlsTimeoutRef.current);
      exitPlayerLandscape();
    };
  }, [flushWatchTime]);

  // Busca fontes reais dos addons em segundo plano sem reiniciar o vídeo se já estiver reproduzindo uma fonte válida
  const streamRefreshReqRef = useRef(0);
  const refreshStreams = useCallback(
    async (force = false) => {
      if (currentStreamRef.current.addonId === 'downloads' && !force) {
        return;
      }
      const reqId = ++streamRefreshReqRef.current;
      if (force) {
        failedUrlsRef.current.clear();
        hlsTriedFallbackRef.current.clear();
        setStreamError(null);
        setBuffering(true);
      }
      loadingStreamsRef.current = true;
      setLoadingStreams(true);
      setPendingStreamAddons([]);

      const pickFirstPlayable = (list: StreamItem[]): StreamItem | undefined =>
        list.find((r) => r.url && r.isDirectPlayable && !failedUrlsRef.current.has(r.url)) ??
        list.find((r) => Boolean(r.url && !failedUrlsRef.current.has(r.url)));

      const mergeResolvedStreams = (rawResolved: StreamItem[], isDone: boolean) => {
        const resolved = rawResolved.filter((r) => !isPlaceholderStream(r));
        if (resolved.length === 0) return;

        const active = currentStreamRef.current;
        const activeFailed = Boolean(active.url && failedUrlsRef.current.has(active.url));
        const keepActive =
          Boolean(active.url) &&
          !isPlaceholderStream(active) &&
          !activeFailed &&
          !(active.addonId === 'resume-cache' && resolved.some((r) => r.url === active.url)) &&
          !resolved.some((r) => r.url === active.url);

        const merged = keepActive ? [active, ...resolved] : resolved;
        setAllStreams(merged);

        if (isPlaceholderStream(active) || activeFailed || streamErrorRef.current) {
          const next = pickFirstPlayable(resolved);
          if (next) {
            setStreamError(null);
            setBuffering(true);
            setVideoReady(false);
            setCurrentStream(next);
          } else if (isDone) {
            setBuffering(false);
            setStreamError(
              'As fontes encontradas não puderam ser reproduzidas neste player. Abra "Fontes" para escolher outra opção.',
            );
          }
        }
      };

      try {
        const resolved = await resolveStreamsForAnime(addons, meta, episode, {
          forceRefresh: force,
          onUpdate: (partial, progress) => {
            if (reqId !== streamRefreshReqRef.current) return;
            setPendingStreamAddons(progress.pendingAddons);
            mergeResolvedStreams(partial, progress.done);
            if (progress.done) {
              loadingStreamsRef.current = false;
              setLoadingStreams(false);
            }
          },
        });
        if (reqId !== streamRefreshReqRef.current) return;
        const realResolved = resolved.filter((r) => !isPlaceholderStream(r));
        if (realResolved.length > 0) {
          mergeResolvedStreams(realResolved, true);
        } else {
          const active = currentStreamRef.current;
          const activeValid =
            Boolean(active.url) &&
            !isPlaceholderStream(active) &&
            !failedUrlsRef.current.has(active.url!);
          if (!activeValid) {
            setAllStreams([]);
            setBuffering(false);
            setStreamError(
              'Nenhuma fonte compatível foi encontrada para este episódio nos addons instalados.',
            );
          }
        }
      } catch {
        if (reqId !== streamRefreshReqRef.current) return;
        const active = currentStreamRef.current;
        if (isPlaceholderStream(active) || (active.url && failedUrlsRef.current.has(active.url))) {
          setBuffering(false);
          setStreamError('Não foi possível consultar os addons instalados no momento.');
        }
      } finally {
        if (reqId === streamRefreshReqRef.current) {
          loadingStreamsRef.current = false;
          setPendingStreamAddons([]);
          setLoadingStreams(false);
        }
      }
    },
    [addons, meta, episode],
  );

  useEffect(() => {
    void refreshStreams(false);
    return () => {
      streamRefreshReqRef.current += 1;
    };
  }, [refreshStreams]);

  // Busca legendas reais dos addons + OpenSubtitles para o título/episódio atual
  const refreshSubtitles = useCallback(async () => {
    setLoadingSubtitles(true);
    setSubtitleError(null);
    try {
      const tracks = await resolveSubtitlesForAnime(addons, meta, episode);
      setAddonSubtitles(tracks);
    } catch {
      // mantém legendas disponíveis
    } finally {
      setLoadingSubtitles(false);
    }
  }, [addons, meta, episode]);

  useEffect(() => {
    userTouchedSubRef.current = false;
    setSelectedSubId('off');
    setActiveCues([]);
    setNativeCueText(null);
    setSubtitleOffsetSec(0);
    void refreshSubtitles();
  }, [refreshSubtitles]);

  // Seleciona automaticamente legenda PT se preferida e o stream não for apenas dublado
  const activateSubtitleTrack = useCallback(
    async (trackId: string, overrideTracks?: SubtitleTrack[]) => {
      setSubtitleError(null);
      setSelectedSubId(trackId);

      // Limpa faixas nativas/HLS antes de aplicar nova seleção
      if (hlsRef.current) {
        hlsRef.current.subtitleTrack = -1;
      }
      const v = videoRef.current;
      if (v) {
        for (let i = 0; i < v.textTracks.length; i++) {
          v.textTracks[i].mode = 'disabled';
        }
      }
      setNativeCueText(null);

      if (trackId === 'off') {
        setActiveCues([]);
        return;
      }

      if (trackId.startsWith('embedded:hls:')) {
        const idx = Number(trackId.replace('embedded:hls:', ''));
        setActiveCues([]);
        if (hlsRef.current && Number.isFinite(idx)) {
          hlsRef.current.subtitleTrack = idx;
          hlsRef.current.subtitleDisplay = false;
        }
        return;
      }

      if (trackId.startsWith('embedded:native:')) {
        const idx = Number(trackId.replace('embedded:native:', ''));
        setActiveCues([]);
        if (v && Number.isFinite(idx) && v.textTracks[idx]) {
          v.textTracks[idx].mode = 'hidden';
        }
        return;
      }

      const pool = overrideTracks ?? [...localSubtitles, ...addonSubtitles];
      const target = pool.find((t) => t.id === trackId);
      if (!target) return;

      if (target.cues && target.cues.length > 0) {
        setActiveCues(target.cues);
        return;
      }

      if (!target.url) return;
      setSubtitleLoadingId(trackId);
      try {
        const cues = await fetchAndParseSubtitleTrack(target.url);
        if (cues.length === 0) {
          setSubtitleError('Arquivo de legenda vazio ou em formato não suportado.');
          setActiveCues([]);
          return;
        }
        setAddonSubtitles((prev) =>
          prev.map((t) => (t.id === trackId ? { ...t, cues } : t)),
        );
        setActiveCues(cues);
      } catch {
        setSubtitleError(
          'O servidor desta legenda bloqueou o download direto. Escolha outra faixa ou carregue um arquivo .srt / .vtt.',
        );
        setActiveCues([]);
      } finally {
        setSubtitleLoadingId(null);
      }
    },
    [addonSubtitles, localSubtitles],
  );

  // Legendas permanecem desativadas por padrão (só ativa automaticamente se o usuário habilitar nas configurações)
  useEffect(() => {
    if (!playerSettings.autoEnableSubtitles) return;
    if (userTouchedSubRef.current) return;
    if (selectedSubId !== 'off') return;
    if (addonSubtitles.length === 0) return;

    const streamDesc = `${currentStream.title} ${currentStream.subtitle}`.toLowerCase();
    const isDubOnly = streamDesc.includes('dublado') && !streamDesc.includes('dual');
    if (isDubOnly) return;

    const pref = (playerSettings.preferredSubtitleLang || 'pt').toLowerCase();
    const match =
      addonSubtitles.find((t) =>
        pref.startsWith('pt') ? isPortugueseSubLang(t.lang) : t.lang.toLowerCase().startsWith(pref),
      ) ?? null;

    if (match) {
      userTouchedSubRef.current = true;
      void activateSubtitleTrack(match.id, addonSubtitles);
    }
  }, [
    playerSettings.autoEnableSubtitles,
    addonSubtitles,
    selectedSubId,
    currentStream.title,
    currentStream.subtitle,
    playerSettings.preferredSubtitleLang,
    activateSubtitleTrack,
  ]);

  // Mantém a linha de legenda sincronizada quando usuário busca manualmente na timeline ou ajusta atraso
  useEffect(() => {
    if (selectedSubId === 'off' || selectedSubId.startsWith('embedded:')) {
      activeCueLineRef.current = null;
      setActiveCueLine(null);
      return;
    }
    const line = getActiveSubtitleText(activeCues, seekingTime ?? currentTime, subtitleOffsetSec);
    activeCueLineRef.current = line;
    setActiveCueLine(line);
  }, [selectedSubId, activeCues, subtitleOffsetSec, seekingTime, currentTime]);

  // Sincroniza o botão Pular Abertura quando segmentos carregam ou usuário salta na timeline
  useEffect(() => {
    const seg = getActiveSkipSegment(skipSegments, seekingTime ?? currentTime);
    const sig = seg ? `${seg.type}:${seg.startTime}` : '';
    activeSkipSigRef.current = sig;
    setActiveSkipSegment(seg);
  }, [skipSegments, seekingTime, currentTime]);

  // Coleta faixas de legenda embutidas do elemento <video> (quando existirem)
  const syncNativeTextTracks = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const list: EmbeddedTrackOption[] = [];
    for (let i = 0; i < v.textTracks.length; i++) {
      const tt = v.textTracks[i];
      if (tt.kind === 'metadata' || tt.kind === 'chapters') continue;
      list.push({
        id: `embedded:native:${i}`,
        label: tt.label || (tt.language ? `Embutida (${tt.language.toUpperCase()})` : `Faixa ${i + 1}`),
        lang: tt.language || 'und',
        kind: 'native',
        index: i,
      });
    }
    setEmbeddedSubTracks((prev) => {
      const hlsOnly = prev.filter((p) => p.kind === 'hls');
      return [...hlsOnly, ...list];
    });
  }, []);

  // Observa cues ativas de faixas embutidas (native/HLS) quando selecionadas
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !selectedSubId.startsWith('embedded:')) {
      setNativeCueText(null);
      return;
    }

    const readActive = () => {
      const texts: string[] = [];
      for (let i = 0; i < v.textTracks.length; i++) {
        const tt = v.textTracks[i];
        if (tt.mode === 'disabled') continue;
        const cues = tt.activeCues;
        if (!cues) continue;
        for (let j = 0; j < cues.length; j++) {
          const cue = cues[j] as unknown as { text?: string };
          if (cue?.text) {
            texts.push(cue.text.replace(/<[^>]*>/g, '').trim());
          }
        }
      }
      setNativeCueText(texts.length > 0 ? texts.join('\n') : null);
    };

    for (let i = 0; i < v.textTracks.length; i++) {
      v.textTracks[i].addEventListener('cuechange', readActive);
    }
    const pollId = window.setInterval(readActive, 1000);
    return () => {
      window.clearInterval(pollId);
      for (let i = 0; i < v.textTracks.length; i++) {
        v.textTracks[i].removeEventListener('cuechange', readActive);
      }
    };
  }, [selectedSubId, videoReady]);

  // Tenta alternar automaticamente para a próxima transmissão jogável em caso de erro de stream
  const tryNextAvailableStream = useCallback((failedUrl?: string): boolean => {
    if (failedUrl) failedUrlsRef.current.add(failedUrl);
    const next = allStreamsRef.current.find(
      (st) =>
        !isPlaceholderStream(st) &&
        st.url &&
        st.isDirectPlayable &&
        !failedUrlsRef.current.has(st.url),
    );
    if (!next) return false;
    setStreamError(null);
    setAutoplayBlocked(false);
    setBuffering(true);
    setVideoReady(false);
    setCurrentStream(next);
    return true;
  }, []);

  // Motor real de vídeo (HTML5 direto + HLS.js para .m3u8) — estabilizado por refs para nunca reiniciar à toa
  const attachStreamToVideo = useCallback(
    (url: string, forceHls = false) => {
      const video = videoRef.current;
      if (!video || !url) return;

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      setHlsAudioTracks([]);
      setActiveHlsAudioIdx(-1);
      setHlsLevels([]);
      setActiveHlsLevelIdx(-1);
      setEmbeddedSubTracks([]);
      setVideoReady(false);
      setAutoplayBlocked(false);
      setBuffering(true);
      setStreamError(null);
      initialSeekAppliedRef.current = false;

      const tryPlayVideo = () => {
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err: unknown) => {
            const name =
              typeof err === 'object' && err !== null && 'name' in err
                ? String((err as { name?: unknown }).name || '')
                : '';
            if (name === 'NotAllowedError') {
              setAutoplayBlocked(true);
              setBuffering(false);
              setPlaying(false);
            }
          });
        }
      };

      const isLocalOfflineUrl =
        url.startsWith('blob:') ||
        url.includes('/_capacitor_file_') ||
        url.startsWith('file://');
      const useHls = !isLocalOfflineUrl && (forceHls || isHlsUrl(url)) && Hls.isSupported();

      if (useHls) {
        hlsTriedFallbackRef.current.add(url);
        const startPos = Math.max(
          0,
          resumeOnStreamSwapRef.current ?? currentTimeRef.current ?? initialPositionRef.current ?? 0,
        );
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startPosition: startPos > 2 ? startPos : -1,
          maxBufferLength: 24,
          maxMaxBufferLength: 45,
          backBufferLength: 15,
          startFragPrefetch: true,
          abrEwmaDefaultEstimate: 3_500_000,
        });
        hlsRef.current = hls;

        let recoveredMedia = false;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          const parsedLevels: HlsLevelSummary[] = hls.levels.map((lvl, index) => ({
            index,
            height: lvl.height,
            width: lvl.width,
            bitrate: lvl.bitrate,
            name: lvl.name,
          }));
          setHlsLevels(parsedLevels);
          setActiveHlsLevelIdx(hls.currentLevel);

          if (parsedLevels.length > 1) {
            const mode = qualityModeRef.current;
            const opts = buildHlsQualityOptions(parsedLevels);
            if (mode === 'auto') {
              const snap = resolveNetworkSpeedSnapshot(
                hls.bandwidthEstimate,
                measuredMbpsRef.current,
              );
              const targetH = pickTargetHeightForNetwork(snap);
              const picked = selectQualityOptionForHeight(opts, targetH);
              hls.currentLevel = -1;
              if (picked?.hlsLevelIndex !== undefined && snap.mbps !== null) {
                hls.startLevel = picked.hlsLevelIndex;
              }
            } else if (mode.startsWith('default:')) {
              const defH = mapDefaultQualityToHeight(
                mode.replace('default:', '') as '4K' | '1080p' | '720p',
              );
              const picked = defH ? selectQualityOptionForHeight(opts, defH) : null;
              if (picked?.hlsLevelIndex !== undefined) {
                hls.currentLevel = picked.hlsLevelIndex;
                setQualityMode(picked.id);
              }
            }
          }

          setHlsAudioTracks(
            hls.audioTracks.map((tr, index) => ({
              index,
              name: tr.name || tr.lang?.toUpperCase() || `Áudio ${index + 1}`,
              lang: tr.lang,
            })),
          );
          setActiveHlsAudioIdx(hls.audioTrack);

          setEmbeddedSubTracks(
            hls.subtitleTracks.map((tr, index) => ({
              id: `embedded:hls:${index}`,
              label: tr.name || tr.lang?.toUpperCase() || `Embutida ${index + 1}`,
              lang: tr.lang || 'und',
              kind: 'hls',
              index,
            })),
          );
          hls.subtitleTrack = -1;
          video.playbackRate = speedRef.current;
          tryPlayVideo();
        });

        hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
          setActiveHlsLevelIdx(data.level);
        });

        hls.on(Hls.Events.FRAG_LOADED, (_evt, data) => {
          const stats = data.frag?.stats;
          const totalBytes = stats?.total ?? stats?.loaded ?? 0;
          const startMs = stats?.loading?.start ?? 0;
          const endMs = stats?.loading?.end ?? 0;
          const durSec = (endMs - startMs) / 1000;
          if (totalBytes > 4096 && durSec > 0.04) {
            const sampleMbps = (totalBytes * 8) / durSec / 1_000_000;
            setMeasuredMbps((prev) => smoothBandwidthMbps(prev, sampleMbps));
          }
          if (typeof hls.bandwidthEstimate === 'number' && hls.bandwidthEstimate > 50_000) {
            setHlsBandwidthBps(hls.bandwidthEstimate);
          }
        });

        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_evt, data) => {
          setActiveHlsAudioIdx(data.id);
        });

        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
            recoveredMedia = true;
            hls.recoverMediaError();
            return;
          }
          hls.destroy();
          hlsRef.current = null;
          if (!tryNextAvailableStream(url)) {
            if (loadingStreamsRef.current) {
              setVideoReady(false);
              setBuffering(true);
              setStreamError(null);
              return;
            }
            setBuffering(false);
            setStreamError(
              'Esta transmissão HLS não pôde ser carregada. Escolha outra qualidade ou fonte em Reprodução.',
            );
          }
        });

        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url;
        video.load();
        tryPlayVideo();
      }
    },
    [tryNextAvailableStream],
  );

  useEffect(() => {
    if (!currentStream.url) return;
    attachStreamToVideo(currentStream.url, false);
    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [currentStream.url, attachStreamToVideo]);

  useEffect(() => {
    if (!currentStream.url) {
      setBuffering(loadingStreams);
    }
  }, [currentStream.url, loadingStreams]);

  // Watchdog contra travamento silencioso (tenta HLS aos 7.5s se proxy ocultar extensão e troca fonte aos 15s)
  useEffect(() => {
    const activeUrl = currentStream.url;
    if (!activeUrl || videoReady || streamError || autoplayBlocked) return;

    const hlsFallbackTimer = window.setTimeout(() => {
      if (Hls.isSupported() && !hlsTriedFallbackRef.current.has(activeUrl)) {
        attachStreamToVideo(activeUrl, true);
      }
    }, 7500);

    const stallTimer = window.setTimeout(() => {
      if (!tryNextAvailableStream(activeUrl)) {
        if (loadingStreamsRef.current) {
          setVideoReady(false);
          setBuffering(true);
          return;
        }
        setBuffering(false);
        setStreamError(
          'O servidor desta transmissão demorou muito para responder. Escolha outra opção em Fontes ou toque em Buscar de novo.',
        );
      }
    }, 15000);

    return () => {
      window.clearTimeout(hlsFallbackTimer);
      window.clearTimeout(stallTimer);
    };
  }, [
    currentStream.url,
    videoReady,
    streamError,
    autoplayBlocked,
    attachStreamToVideo,
    tryNextAvailableStream,
  ]);

  // Transições suaves de entrada e saída dos painéis inferiores
  useEffect(() => {
    const targetModal = sheet && sheet !== 'party' ? sheet : null;
    if (targetModal) {
      setRenderedModalSheet(targetModal);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setModalSheetOpen(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }
    setModalSheetOpen(false);
    const timer = window.setTimeout(() => {
      setRenderedModalSheet(null);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [sheet]);

  // Transição suave de entrada e saída da gaveta Sessão em grupo
  useEffect(() => {
    if (sheet === 'party') {
      setPartyMounted(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setPartyMotionOpen(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }
    setPartyMotionOpen(false);
    const timer = window.setTimeout(() => {
      setPartyMounted(false);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [sheet]);

  // Sincroniza barra de progresso diretamente no DOM ao revelar HUD (sem disparar segundo render)
  useEffect(() => {
    if (showControls || sheet) {
      const t = currentTimeRef.current;
      const dur = durationRef.current;
      if (dur > 0) {
        const pct = Math.min(100, Math.max(0, (t / dur) * 100));
        if (progressFillRef.current) progressFillRef.current.style.width = `${pct}%`;
        if (progressThumbRef.current) progressThumbRef.current.style.left = `${pct}%`;
        if (rangeInputRef.current) rangeInputRef.current.value = String(Math.min(dur, t));
      }
    }
  }, [showControls, sheet]);

  // Atualiza relógio de término periodicamente apenas enquanto HUD ou Reprodução estiver visível
  useEffect(() => {
    if (!showControls && sheet !== 'source') return;
    if (sheet === 'source') setNowTick((n) => n + 1);
    const id = window.setInterval(() => setNowTick((n) => n + 1), 20000);
    return () => window.clearInterval(id);
  }, [showControls, sheet]);

  // Monitora velocidade de rede apenas quando painel Reprodução está aberto ou fallback automático ativo
  useEffect(() => {
    if (sheet !== 'source') return;
    setNetTick((t) => t + 1);
    const pollId = window.setInterval(() => setNetTick((t) => t + 1), 4000);
    const nav = navigator as unknown as {
      connection?: { addEventListener?: (e: string, fn: () => void) => void; removeEventListener?: (e: string, fn: () => void) => void };
    };
    const onNetChange = () => setNetTick((t) => t + 1);
    nav.connection?.addEventListener?.('change', onNetChange);
    return () => {
      window.clearInterval(pollId);
      nav.connection?.removeEventListener?.('change', onNetChange);
    };
  }, [sheet]);

  const networkSnapshot = useMemo(() => {
    void netTick;
    return resolveNetworkSpeedSnapshot(hlsBandwidthBps, measuredMbps);
  }, [hlsBandwidthBps, measuredMbps, netTick]);

  const hlsQualityOptions = useMemo(() => buildHlsQualityOptions(hlsLevels), [hlsLevels]);
  const streamQualityOptions = useMemo(
    () => buildStreamQualityOptions(allStreams, currentStream),
    [allStreams, currentStream],
  );
  const usingHlsLevels = hlsQualityOptions.length > 1;
  const availableQualityOptions: QualityOption[] = usingHlsLevels
    ? hlsQualityOptions
    : streamQualityOptions;

  const activeQualityOption = useMemo<QualityOption | null>(() => {
    if (availableQualityOptions.length === 0) return null;
    if (usingHlsLevels) {
      if (activeHlsLevelIdx >= 0) {
        const byExact = availableQualityOptions.find((o) => o.hlsLevelIndex === activeHlsLevelIdx);
        if (byExact) return byExact;
        const lvl = hlsLevels.find((l) => l.index === activeHlsLevelIdx);
        if (lvl?.height) {
          return selectQualityOptionForHeight(availableQualityOptions, lvl.height);
        }
      }
      return selectQualityOptionForHeight(
        availableQualityOptions,
        pickTargetHeightForNetwork(networkSnapshot),
      );
    }
    return (
      availableQualityOptions.find((o) => o.stream?.url === currentStream.url) ??
      availableQualityOptions.find((o) => o.shortLabel === currentStream.quality) ??
      availableQualityOptions[0]
    );
  }, [
    availableQualityOptions,
    usingHlsLevels,
    activeHlsLevelIdx,
    hlsLevels,
    networkSnapshot,
    currentStream.url,
    currentStream.quality,
  ]);

  const isAutoQuality = qualityMode === 'auto' || qualityMode.startsWith('default:');
  const activeQualityDisplay = useMemo(() => {
    const res = activeQualityOption?.shortLabel || currentStream.quality || 'HD';
    return isAutoQuality ? `Auto (${res})` : res;
  }, [activeQualityOption, currentStream.quality, isAutoQuality]);

  // Controle automático de qualidade para streams não-HLS quando há múltiplas resoluções disponíveis
  useEffect(() => {
    if (!isAutoQuality || usingHlsLevels) return;
    if (streamQualityOptions.length <= 1) return;
    if (networkSnapshot.mbps === null && !networkSnapshot.saveData && !networkSnapshot.effectiveType) return;
    const now = Date.now();
    if (now - lastAutoStreamSwapAtRef.current < 8000) return;

    const targetHeight = pickTargetHeightForNetwork(networkSnapshot);
    const desired = selectQualityOptionForHeight(streamQualityOptions, targetHeight);
    if (!desired?.stream?.url || desired.stream.url === currentStream.url) return;
    if (failedUrlsRef.current.has(desired.stream.url)) return;
    if (!hasPlayedRef.current && videoReady) return;

    lastAutoStreamSwapAtRef.current = now;
    resumeOnStreamSwapRef.current = currentTimeRef.current;
    setCurrentStream(desired.stream);
  }, [
    isAutoQuality,
    usingHlsLevels,
    streamQualityOptions,
    networkSnapshot,
    currentStream.url,
    videoReady,
  ]);

  // Sincroniza velocidade e volume no vídeo
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted;
    }
  }, [volume, muted]);

  // Salva progresso periodicamente com intervalo estável
  useEffect(() => {
    const id = window.setInterval(() => {
      commitProgress(false);
    }, 8000);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        commitProgress(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [commitProgress]);

  // Auto-oculta HUD após 3.5s (funciona normalmente mesmo com a gaveta Watch Party aberta)
  const hasModalSheet = Boolean(sheet && sheet !== 'party');

  const resetControlsTimer = useCallback(() => {
    const t = currentTimeRef.current;
    const wholeSec = Math.floor(t);
    if (wholeSec !== lastRenderedSecRef.current) {
      lastRenderedSecRef.current = wholeSec;
      setCurrentTime(t);
    }
    setShowControls(true);
    if (controlsTimeoutRef.current) window.clearTimeout(controlsTimeoutRef.current);
    if (playing && !hasModalSheet && !screenLocked && !showSpeedPopover) {
      controlsTimeoutRef.current = window.setTimeout(() => {
        setShowControls(false);
        setShowSpeedPopover(false);
      }, 3500);
    }
  }, [playing, hasModalSheet, screenLocked, showSpeedPopover]);

  useEffect(() => {
    if (showControls) {
      if (controlsTimeoutRef.current) window.clearTimeout(controlsTimeoutRef.current);
      if (playing && !hasModalSheet && !screenLocked && !showSpeedPopover) {
        controlsTimeoutRef.current = window.setTimeout(() => {
          setShowControls(false);
          setShowSpeedPopover(false);
        }, 3500);
      }
    }
  }, [showControls, playing, hasModalSheet, screenLocked, showSpeedPopover]);

  const displayedTime = seekingTime ?? currentTime;
  const endsInfo = useMemo(() => {
    void nowTick;
    return calcEndsAt(displayedTime, duration, speed);
  }, [displayedTime, duration, speed, nowTick]);

  const handleTogglePlay = useCallback(() => {
    const v = videoRef.current;
    let nextPlaying = !playing;
    if (v) {
      if (v.paused) {
        v.play().catch(() => {});
        setPlaying(true);
        nextPlaying = true;
      } else {
        v.pause();
        setPlaying(false);
        nextPlaying = false;
      }
    } else {
      setPlaying(nextPlaying);
    }
    if (partyRoom && partyCanControl && !isRemotePartyUpdateRef.current && onPartySyncPlayback) {
      lastRemoteStateAtRef.current = Date.now();
      lastLocalPartyActionRef.current = {
        status: nextPlaying ? 'playing' : 'paused',
        pos: currentTimeRef.current,
        atMs: Date.now(),
      };
      onPartySyncPlayback({
        playbackStatus: nextPlaying ? 'playing' : 'paused',
        positionSeconds: currentTimeRef.current,
        playbackRate: speed,
      });
    } else if (partyRoom && partyRoom.active && !partyCanControl) {
      setRippleAnim({ side: 'right', label: 'Só o anfitrião controla a sala' });
      window.setTimeout(() => setRippleAnim(null), 1600);
    }
    resetControlsTimer();
  }, [playing, partyRoom, partyCanControl, onPartySyncPlayback, speed, resetControlsTimer]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
    resetControlsTimer();
  }, [resetControlsTimer]);

  const handleSeek = useCallback(
    (nextSec: number) => {
      lastWatchTickMsRef.current = null;
      const clamped = Math.max(0, Math.min(duration, nextSec));
      lastRenderedSecRef.current = Math.floor(clamped);
      setCurrentTime(clamped);
      currentTimeRef.current = clamped;
      if (duration > 0) {
        const pct = Math.min(100, Math.max(0, (clamped / duration) * 100));
        if (progressFillRef.current) progressFillRef.current.style.width = `${pct}%`;
        if (progressThumbRef.current) progressThumbRef.current.style.left = `${pct}%`;
        if (rangeInputRef.current) rangeInputRef.current.value = String(clamped);
      }
      if (videoRef.current) {
        videoRef.current.currentTime = clamped;
        if (videoReady) hasPlayedRef.current = true;
      }
      if (partyRoom && partyCanControl && !isRemotePartyUpdateRef.current && onPartySyncPlayback) {
        lastRemoteStateAtRef.current = Date.now();
        lastLocalPartyActionRef.current = {
          status: playing ? 'playing' : 'paused',
          pos: clamped,
          atMs: Date.now(),
        };
        onPartySyncPlayback({
          playbackStatus: playing ? 'playing' : 'paused',
          positionSeconds: clamped,
          playbackRate: speed,
        });
      }
      resetControlsTimer();
    },
    [duration, resetControlsTimer, videoReady, partyRoom, partyCanControl, onPartySyncPlayback, playing, speed],
  );

  const handleSkipForward = useCallback(
    (deltaSec: number, label = `+${deltaSec}s`) => {
      handleSeek(currentTimeRef.current + deltaSec);
      setRippleAnim({ side: 'right', label });
      window.setTimeout(() => setRippleAnim(null), 700);
    },
    [handleSeek],
  );

  const handleSkipBackward = useCallback(
    (deltaSec: number, label = `-${deltaSec}s`) => {
      handleSeek(currentTimeRef.current - deltaSec);
      setRippleAnim({ side: 'left', label });
      window.setTimeout(() => setRippleAnim(null), 700);
    },
    [handleSeek],
  );

  const handleSkipSegment = useCallback(
    (seg: SkipSegment, isAuto = false) => {
      autoSkippedTypesRef.current.add(seg.type);
      const canControl = !partyRoom || partyCanControl;
      if (
        seg.type === 'ed' &&
        !isAuto &&
        seg.endTime >= durationRef.current - 8 &&
        episode &&
        meta.videos &&
        canControl
      ) {
        const nextIndex = meta.videos.findIndex((v) => v.id === episode.id) + 1;
        const nextEp = meta.videos[nextIndex];
        if (nextEp && !isUnreleasedEpisode(nextEp, meta)) {
          flushWatchTime(true);
          commitProgress(true, durationRef.current);
          onNextEpisode(nextEp);
          return;
        }
      }

      const targetSec = Math.min(Math.max(0, durationRef.current - 1), seg.endTime);
      handleSeek(targetSec);
      const label =
        seg.type === 'op'
          ? isAuto
            ? 'Abertura pulada automaticamente'
            : 'Abertura pulada'
          : seg.type === 'recap'
            ? 'Recap pulado'
            : 'Encerramento pulado';
      setRippleAnim({ side: 'right', label });
      window.setTimeout(() => setRippleAnim(null), 1100);
    },
    [handleSeek, partyRoom, partyCanControl, episode, meta.videos, flushWatchTime, commitProgress, onNextEpisode],
  );

  // activeSkipSegment agora é atualizado sob demanda em onTimeUpdate e seek (evita re-renders a cada frame)

  const getCurrentVideoSeconds = useCallback(() => currentTimeRef.current, []);

  const handleClosePartyDrawer = useCallback(() => {
    setSheet(null);
  }, []);

  const handleOpenPartyChatFromPopup = useCallback(() => {
    setPartyDrawerTab('chat');
    setUnreadPartyChatCount(0);
    setLiveChatPopups([]);
    setSheet('party');
  }, []);

  const handlePartyCreateRoom = useCallback(
    (lock: PartyControlLock) => {
      onPartyCreateRoom?.(lock, {
        playbackStatus: playing ? 'playing' : 'paused',
        positionSeconds: currentTimeRef.current,
        playbackRate: speed,
      });
    },
    [onPartyCreateRoom, playing, speed],
  );

  const handlePartyResync = useCallback(() => {
    if (!partyRoom) return;
    let elapsed = 0;
    if (partyRoom.playbackStatus === 'playing') {
      const refMs = partyRoom.serverUpdatedAtMs ?? partyRoom.stateUpdatedAtMs;
      const delta = (Date.now() - refMs) / 1000;
      if (delta > 0 && delta < 20) {
        elapsed = delta * (partyRoom.playbackRate || 1);
      }
    }
    applyRemotePartyState({
      targetSec: partyRoom.positionSeconds + elapsed,
      status: partyRoom.playbackStatus,
      rate: partyRoom.playbackRate || 1,
      receivedAtMs: Date.now(),
    });
  }, [partyRoom, applyRemotePartyState]);

  const handlePartyCopyCode = useCallback(
    (code: string) => {
      if (onPartyCopyCode) {
        onPartyCopyCode(code);
      } else {
        navigator.clipboard?.writeText(code).catch(() => {});
      }
    },
    [onPartyCopyCode],
  );

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    onUpdatePlayerSettings({ playbackSpeed: nextSpeed });
    if (partyRoom && partyCanControl && !isRemotePartyUpdateRef.current && onPartySyncPlayback) {
      lastRemoteStateAtRef.current = Date.now();
      lastLocalPartyActionRef.current = {
        status: playing ? 'playing' : 'paused',
        pos: currentTimeRef.current,
        atMs: Date.now(),
      };
      onPartySyncPlayback({
        playbackStatus: playing ? 'playing' : 'paused',
        positionSeconds: currentTimeRef.current,
        playbackRate: nextSpeed,
      });
    }
    resetControlsTimer();
  };

  const handleCycleFitMode = () => {
    setFitMode((prev) => (prev === 'contain' ? 'cover' : prev === 'cover' ? 'zoom' : 'contain'));
    resetControlsTimer();
  };

  const handleClose = useCallback(() => {
    exitPlayerLandscape();
    lastWatchTickMsRef.current = null;
    flushWatchTime(true);
    commitProgress(true);
    onClose();
  }, [commitProgress, flushWatchTime, onClose]);

  // Atalhos de teclado no desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        handleSkipBackward(10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        handleSkipForward(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setSheet((prev) => (prev === 'subtitles' ? null : 'subtitles'));
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else {
          void containerRef.current?.requestFullscreen?.().catch(() => {});
        }
      } else if (e.key === 'Escape') {
        if (sheet) setSheet(null);
        else handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleSkipBackward, handleSkipForward, handleToggleMute, handleClose, sheet]);

  // Toque único instantâneo para mostrar HUD (e ágil para ocultar); toque duplo salta ±10s ou pausa
  const processStageTap = (clientX: number, rect: DOMRect) => {
    if (screenLocked) return;
    if (showSpeedPopover) {
      setShowSpeedPopover(false);
      return;
    }
    if (sheet) {
      setSheet(null);
      return;
    }

    const relX = (clientX - rect.left) / Math.max(1, rect.width);
    const zone: 'left' | 'center' | 'right' =
      relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center';

    const now = Date.now();
    const isDoubleTap =
      now - lastTapRef.current.time < 245 && lastTapRef.current.zone === zone;

    if (tapTimeoutRef.current) {
      window.clearTimeout(tapTimeoutRef.current);
      tapTimeoutRef.current = null;
    }

    if (isDoubleTap) {
      lastTapRef.current = { time: 0, zone: 'center' };
      if (zone === 'left') handleSkipBackward(10, '-10s');
      else if (zone === 'right') handleSkipForward(10, '+10s');
      else handleTogglePlay();
      return;
    }

    lastTapRef.current = { time: now, zone };

    if (!showControlsRef.current) {
      // Atualiza tempo e exibe HUD em um único batch de renderização
      const t = currentTimeRef.current;
      const wholeSec = Math.floor(t);
      if (wholeSec !== lastRenderedSecRef.current) {
        lastRenderedSecRef.current = wholeSec;
        setCurrentTime(t);
      }
      setShowControls(true);
      return;
    }

    tapTimeoutRef.current = window.setTimeout(() => {
      tapTimeoutRef.current = null;
      setShowControls(false);
      setShowSpeedPopover(false);
    }, 145);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      at: Date.now(),
      pointerId: e.pointerId,
    };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const down = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!down || down.pointerId !== e.pointerId) return;
    const dx = Math.abs(e.clientX - down.x);
    const dy = Math.abs(e.clientY - down.y);
    const dt = Date.now() - down.at;
    if (dx > 18 || dy > 18 || dt > 550) return;
    lastPointerTapAtRef.current = Date.now();
    processStageTap(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    // Evita disparo duplicado quando o toque já foi processado via PointerUp
    if (Date.now() - lastPointerTapAtRef.current < 450) return;
    processStageTap(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handleSwitchStream = (nextStream: StreamItem, nextQualityMode?: string) => {
    if (nextStream.url) failedUrlsRef.current.delete(nextStream.url);
    resumeOnStreamSwapRef.current = currentTimeRef.current > 1 ? currentTimeRef.current : null;
    if (nextQualityMode) setQualityMode(nextQualityMode);
    setStreamError(null);
    setBuffering(true);
    setCurrentStream(nextStream);
    setSheet(null);
    resetControlsTimer();
  };

  const handleSelectQualityOption = (option: 'auto' | QualityOption) => {
    const persistDefault = (height?: number) => {
      if (option === 'auto') {
        onUpdatePlayerSettings({ defaultQuality: 'auto' });
        return;
      }
      if (!height) return;
      const mapped =
        height >= 2000 ? '4K' : height >= 1000 ? '1080p' : height <= 720 ? '720p' : 'auto';
      onUpdatePlayerSettings({ defaultQuality: mapped });
    };

    if (option === 'auto') {
      setQualityMode('auto');
      persistDefault();
      if (hlsRef.current && usingHlsLevels) {
        hlsRef.current.currentLevel = -1;
        hlsRef.current.nextLevel = -1;
      } else if (streamQualityOptions.length > 1) {
        const targetH = pickTargetHeightForNetwork(networkSnapshot);
        const best = selectQualityOptionForHeight(streamQualityOptions, targetH);
        if (best?.stream?.url && best.stream.url !== currentStream.url) {
          handleSwitchStream(best.stream, 'auto');
          return;
        }
      }
      setSheet(null);
      resetControlsTimer();
      return;
    }

    if (option.kind === 'hls' && option.hlsLevelIndex !== undefined && hlsRef.current) {
      hlsRef.current.nextLevel = option.hlsLevelIndex;
      hlsRef.current.currentLevel = option.hlsLevelIndex;
      setActiveHlsLevelIdx(option.hlsLevelIndex);
      setQualityMode(option.id);
      persistDefault(option.height);
      setSheet(null);
      resetControlsTimer();
      return;
    }

    if (option.kind === 'stream' && option.stream) {
      persistDefault(option.height);
      if (option.stream.url !== currentStream.url) {
        handleSwitchStream(option.stream, option.id);
      } else {
        setQualityMode(option.id);
        setSheet(null);
        resetControlsTimer();
      }
    }
  };

  const handleLocalSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      let text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      if (text.includes('\uFFFD')) {
        try {
          text = new TextDecoder('windows-1252').decode(buffer);
        } catch {
          // fallback utf-8
        }
      }
      const cues = parseSubtitleText(text);
      if (cues.length === 0) {
        setSubtitleError('Nenhuma legenda válida encontrada no arquivo selecionado.');
        return;
      }
      const id = `local:${Date.now()}`;
      const track: SubtitleTrack = {
        id,
        lang: 'pt',
        label: `${file.name} (Arquivo local)`,
        cues,
      };
      setLocalSubtitles((prev) => [track, ...prev]);
      userTouchedSubRef.current = true;
      await activateSubtitleTrack(id, [track, ...localSubtitles, ...addonSubtitles]);
    } catch {
      setSubtitleError('Não foi possível ler o arquivo de legenda.');
    } finally {
      e.target.value = '';
    }
  };

  const activeSubtitleText =
    selectedSubId === 'off'
      ? null
      : selectedSubId.startsWith('embedded:')
        ? nativeCueText
        : activeCueLine;

  const allSubtitleOptions = useMemo(
    () => [...localSubtitles, ...addonSubtitles],
    [localSubtitles, addonSubtitles],
  );

  const activeSubBadge = useMemo(() => {
    if (selectedSubId === 'off') return null;
    const found =
      allSubtitleOptions.find((t) => t.id === selectedSubId) ??
      embeddedSubTracks.find((t) => t.id === selectedSubId);
    if (!found) return 'ON';
    const lang = found.lang.toLowerCase();
    if (isPortugueseSubLang(lang)) return 'PT';
    return lang.slice(0, 2).toUpperCase();
  }, [selectedSubId, allSubtitleOptions, embeddedSubTracks]);

  const seasons = useMemo(() => {
    if (!meta.videos || meta.videos.length === 0) return [];
    return Array.from(new Set(meta.videos.map((v) => v.season))).sort((a, b) => a - b);
  }, [meta.videos]);

  useEffect(() => {
    if (episode?.season) setEpisodeSheetSeason(episode.season);
  }, [episode?.season]);

  const activeSeasonEpisodes = useMemo(() => {
    if (!meta.videos) return [];
    return meta.videos
      .filter((v) => v.season === episodeSheetSeason)
      .sort((a, b) => a.episode - b.episode);
  }, [meta.videos, episodeSheetSeason]);

  const subtitleLabel = episode
    ? (episode.absoluteEpisode && episode.absoluteEpisode !== episode.episode
        ? `Ep. ${episode.absoluteEpisode} (T${episode.season} E${episode.episode}) · ${episode.title}`
        : `T${episode.season} E${episode.episode} · ${episode.title}`)
    : meta.type === 'series'
      ? 'Anime'
      : 'Filme';

  const playedPct = duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, Math.max(playedPct, (bufferedEnd / duration) * 100)) : 0;
  const fitLabel = fitMode === 'contain' ? 'Ajustar' : fitMode === 'cover' ? 'Preencher' : 'Zoom';
  const subAppearance = playerSettings.subtitles;
  const isPartyDrawerOpen = sheet === 'party';
  const hasBlockingOverlay = Boolean(buffering || streamError || autoplayBlocked);
  const hudVisible = showControls && !screenLocked && !streamError && !autoplayBlocked;
  const hudCenterVisible = hudVisible && !sheet && !isPartyDrawerOpen && !hasBlockingOverlay;
  const subtitleLiftPx =
    hudVisible && !isPartyDrawerOpen && subAppearance.bottomOffset < 16
      ? -(16 - subAppearance.bottomOffset) * 4.5
      : 0;

  const currentAudioLang = useMemo(() => detectStreamAudioLang(currentStream), [currentStream]);

  const audioLanguageOptions = useMemo(() => {
    const playable = allStreams.filter((st) => st.isDirectPlayable && Boolean(st.url));
    const pool = playable.length > 0 ? playable : [currentStream];
    const groups = new Map<
      AudioLangKey,
      { info: StreamAudioLangInfo; streams: StreamItem[] }
    >();

    for (const st of pool) {
      const info = detectStreamAudioLang(st);
      const existing = groups.get(info.key);
      if (existing) {
        existing.streams.push(st);
      } else {
        groups.set(info.key, { info, streams: [st] });
      }
    }

    return Array.from(groups.values())
      .map(({ info, streams }) => {
        const isCurrentGroup = currentAudioLang.key === info.key;
        let bestStream = streams[0];
        if (isCurrentGroup) {
          bestStream = currentStream;
        } else {
          bestStream = [...streams].sort((a, b) => {
            const score = (st: StreamItem) =>
              (st.addonId === currentStream.addonId ? 100 : 0) +
              (st.quality === currentStream.quality ? 40 : 0) +
              scoreStreamQualityRank(st.quality);
            return score(b) - score(a);
          })[0];
        }
        return {
          ...info,
          count: streams.length,
          bestStream,
          isActive: isCurrentGroup,
        };
      })
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return a.order - b.order;
      });
  }, [allStreams, currentStream, currentAudioLang.key]);

  return (
    <div
      ref={containerRef}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' && showControls && !showSpeedPopover) {
          resetControlsTimer();
        }
      }}
      className="fixed inset-0 w-full h-full z-[65] bg-black overflow-hidden select-none touch-manipulation"
    >
      <div className="absolute inset-0 w-full h-full flex flex-col justify-between overflow-hidden">
      <input
        ref={localSubInputRef}
        type="file"
        accept=".srt,.vtt,text/vtt,application/x-subrip"
        onChange={handleLocalSubtitleUpload}
        className="hidden"
      />

      {/* Backdrop suave enquanto o stream ainda está preparando (evita ícone cinza gigante da WebView) */}
      {(!videoReady || !currentStream.url) && (
        <div
          className="absolute inset-0 nuvio-grain bg-cover bg-center opacity-30 pointer-events-none"
          style={{ backgroundImage: `url(${meta.background || meta.poster || ''})` }}
        />
      )}

      {/* Vídeo HTML5 / HLS real conectado diretamente ao stream do addon */}
      {currentStream.url && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          preload="auto"
          muted={muted}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.duration && Number.isFinite(v.duration)) {
              setDuration(v.duration);
              if (!initialSeekAppliedRef.current) {
                initialSeekAppliedRef.current = true;
                const desiredStart = resumeOnStreamSwapRef.current ?? initialPositionSeconds ?? 0;
                resumeOnStreamSwapRef.current = null;
                const startAt = Math.min(desiredStart, Math.max(0, v.duration - 5));
                if (startAt > 0 && Math.abs(v.currentTime - startAt) > 2) {
                  v.currentTime = startAt;
                  setCurrentTime(startAt);
                }
              }
            }
            v.playbackRate = speed;
            v.volume = volume;
            syncNativeTextTracks();
            setVideoReady(true);
            setBuffering(false);
            setAutoplayBlocked(false);
            setPlaying(!v.paused);
            setStreamError(null);
            if (pendingPartySyncRef.current) {
              applyRemotePartyState(pendingPartySyncRef.current);
            }
          }}
          onProgress={(e) => {
            const v = e.currentTarget;
            if (v.buffered && v.buffered.length > 0) {
              const nextEnd = v.buffered.end(v.buffered.length - 1);
              if (Math.abs(nextEnd - bufferedEndRef.current) >= 1.5) {
                bufferedEndRef.current = nextEnd;
                setBufferedEnd(nextEnd);
              }
            }
          }}
          onWaiting={() => {
            lastWatchTickMsRef.current = null;
            setBuffering(true);
          }}
          onSeeking={() => {
            lastWatchTickMsRef.current = null;
          }}
          onSeeked={() => {
            setBuffering(false);
          }}
          onPlaying={() => {
            hasPlayedRef.current = true;
            lastWatchTickMsRef.current = Date.now();
            setVideoReady(true);
            setAutoplayBlocked(false);
            setBuffering(false);
            setPlaying(true);
          }}
          onCanPlay={() => {
            setVideoReady(true);
            setBuffering(false);
            if (pendingPartySyncRef.current) {
              applyRemotePartyState(pendingPartySyncRef.current);
            }
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            const t = v.currentTime;
            if (t > 1) hasPlayedRef.current = true;
            currentTimeRef.current = t;

            // Atualiza barra de progresso direto no DOM sem disparar re-render React 4x/s
            const dur = durationRef.current;
            if (seekingTimeRef.current === null && dur > 0) {
              const pct = Math.min(100, Math.max(0, (t / dur) * 100));
              if (progressFillRef.current) {
                progressFillRef.current.style.width = `${pct}%`;
              }
              if (progressThumbRef.current) {
                progressThumbRef.current.style.left = `${pct}%`;
              }
              if (rangeInputRef.current) {
                rangeInputRef.current.value = String(Math.min(dur, t));
              }
            }

            // Atualiza legenda apenas quando a fala realmente mudar (busca binária O(log n))
            const subId = selectedSubIdRef.current;
            if (subId !== 'off' && !subId.startsWith('embedded:')) {
              const nextLine = getActiveSubtitleText(
                activeCuesRef.current,
                t,
                subtitleOffsetSecRef.current,
              );
              if (nextLine !== activeCueLineRef.current) {
                activeCueLineRef.current = nextLine;
                setActiveCueLine(nextLine);
              }
            }

            // Atualiza botão Pular Abertura apenas na borda de entrada/saída do segmento
            const seg = getActiveSkipSegment(skipSegmentsRef.current, t);
            const segSig = seg ? `${seg.type}:${seg.startTime}` : '';
            if (segSig !== activeSkipSigRef.current) {
              activeSkipSigRef.current = segSig;
              setActiveSkipSegment(seg);
            }

            // Só atualiza estado de texto do tempo (1x/s) quando o HUD ou um painel estiver visível
            if (showControlsRef.current || sheetRef.current !== null) {
              const wholeSec = Math.floor(t);
              if (wholeSec !== lastRenderedSecRef.current) {
                lastRenderedSecRef.current = wholeSec;
                setCurrentTime(t);
              }
            }

            // Auto-skip real de abertura (apenas uma vez por episódio para permitir voltar manualmente)
            const opSeg = skipSegmentsRef.current?.op;
            const canAutoControl = !partyRoom || partyCanControl;
            if (
              playerSettings.autoSkipIntro &&
              canAutoControl &&
              opSeg &&
              !autoSkippedTypesRef.current.has('op') &&
              !v.paused &&
              !v.seeking &&
              v.readyState >= 2 &&
              t >= opSeg.startTime &&
              t < opSeg.endTime - 2
            ) {
              handleSkipSegment(opSeg, true);
              return;
            }

            // Conta apenas tempo REAL com o vídeo rodando (nunca seeks/pausas/travamentos)
            if (!v.paused && !v.seeking && v.readyState >= 2) {
              const nowMs = Date.now();
              if (lastWatchTickMsRef.current !== null) {
                const deltaSec = (nowMs - lastWatchTickMsRef.current) / 1000;
                if (deltaSec > 0 && deltaSec <= 2.5) {
                  accumWatchSecRef.current += deltaSec;
                  if (accumWatchSecRef.current >= 15) {
                    flushWatchTime(false);
                  }
                }
              }
              lastWatchTickMsRef.current = nowMs;
            } else {
              lastWatchTickMsRef.current = null;
            }
          }}
          onPlay={() => {
            lastWatchTickMsRef.current = Date.now();
            setPlaying(true);
          }}
          onPause={() => {
            lastWatchTickMsRef.current = null;
            flushWatchTime(true);
            setPlaying(false);
            commitProgress(true);
          }}
          onEnded={() => {
            lastWatchTickMsRef.current = null;
            flushWatchTime(true);
            setPlaying(false);
            hasPlayedRef.current = true;
            commitProgress(true, durationRef.current);
            if (playerSettings.autoPlayNextEpisode && episode && meta.videos) {
              const nextIndex = meta.videos.findIndex((v) => v.id === episode.id) + 1;
              const nextEp = meta.videos[nextIndex];
              if (nextEp && !isUnreleasedEpisode(nextEp, meta)) onNextEpisode(nextEp);
            }
          }}
          onError={() => {
            const failedUrl = currentStream.url;
            const isLocalOffline = Boolean(
              failedUrl &&
                (failedUrl.startsWith('blob:') ||
                  failedUrl.includes('/_capacitor_file_') ||
                  failedUrl.startsWith('file://')),
            );
            if (
              failedUrl &&
              !isLocalOffline &&
              Hls.isSupported() &&
              !hlsTriedFallbackRef.current.has(failedUrl)
            ) {
              attachStreamToVideo(failedUrl, true);
              return;
            }
            if (tryNextAvailableStream(failedUrl)) return;
            if (loadingStreamsRef.current) {
              setVideoReady(false);
              setBuffering(true);
              setStreamError(null);
              return;
            }
            setBuffering(false);
            setStreamError(
              'Esta transmissão não pôde ser reproduzida no navegador. Escolha outra fonte em Fontes.',
            );
          }}
          className={`absolute inset-0 w-full h-full bg-black transition-opacity duration-200 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          } ${
            fitMode === 'contain'
              ? 'object-contain'
              : fitMode === 'cover'
                ? 'object-cover'
                : 'object-cover scale-[1.12]'
          }`}
        />
      )}

      {/* Camada de renderização de legendas estilizadas */}
      {activeSubtitleText && (
        <div
          className="absolute inset-x-6 sm:inset-x-16 z-[15] pointer-events-none flex justify-center will-change-transform transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            bottom: `${subAppearance.bottomOffset}%`,
            transform: `translate3d(0, ${subtitleLiftPx}px, 0)`,
          }}
        >
          <span
            className="inline-block max-w-3xl px-3.5 py-1.5 rounded-lg text-center whitespace-pre-line leading-snug"
            style={{
              fontSize: `${subAppearance.fontSize}px`,
              color: subAppearance.color,
              fontWeight: subAppearance.bold ? 700 : 500,
              backgroundColor: `rgba(0, 0, 0, ${subAppearance.backgroundOpacity})`,
              textShadow: '0 1px 4px rgba(0, 0, 0, 0.95), 0 0 10px rgba(0, 0, 0, 0.7)',
            }}
          >
            {activeSubtitleText}
          </span>
        </div>
      )}

      {/* Reações flutuantes ao vivo da sala Watch Party */}
      {floatingBursts.length > 0 && (
        <div className="pointer-events-none absolute right-6 bottom-24 w-24 h-56 z-[18] overflow-visible">
          {floatingBursts.map((b) => (
            <span
              key={b.id}
              className="absolute bottom-0 text-[28px] select-none animate-float-reaction"
              style={{ left: `${b.leftPct}%` }}
            >
              {b.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Notificações pop-up estilo live (mensagens, emojis, figurinhas e GIFs) — canto superior esquerdo não invasivo */}
      {partyRoom?.active && !screenLocked && !isViewingPartyChat && (
        <LivePartyPopups
          items={liveChatPopups}
          hudShiftDown={hudVisible && !isPartyDrawerOpen}
          onTapPopup={handleOpenPartyChatFromPopup}
        />
      )}

      {/* Camada interativa para toque único (HUD) e duplo toque (-10s / play / +10s) */}
      <div
        className="absolute inset-0 z-[5] cursor-pointer touch-manipulation"
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={() => {
          pointerDownRef.current = null;
        }}
        onClick={handleStageClick}
        aria-hidden="true"
      />

      {/* Indicador de salto no duplo toque / pulo de trecho */}
      {rippleAnim && (
        <div
          className={`absolute top-1/2 -translate-y-1/2 z-20 pointer-events-none flex items-center justify-center animate-nuvio-fade ${
            rippleAnim.label.length > 6
              ? 'inset-x-0 px-4'
              : rippleAnim.side === 'left'
                ? 'left-12'
                : 'right-12'
          }`}
        >
          {rippleAnim.label.length > 6 ? (
            <div className="px-4 py-2.5 rounded-2xl bg-black/80 border border-white/20 backdrop-blur-md flex items-center gap-2 text-white font-semibold text-[13px] shadow-2xl">
              <SkipForward className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
              <span>{rippleAnim.label}</span>
            </div>
          ) : (
            <div className="w-20 h-20 rounded-full bg-black/75 border border-white/20 backdrop-blur-md flex flex-col items-center justify-center text-white font-bold text-sm shadow-2xl">
              {rippleAnim.side === 'left' ? (
                <RotateCcw className="w-5 h-5 mb-0.5 text-white/90" />
              ) : (
                <RotateCw className="w-5 h-5 mb-0.5 text-white/90" />
              )}
              <span>{rippleAnim.label}</span>
            </div>
          )}
        </div>
      )}

      {/* Indicador de carregamento / buffering — sempre isolado no centro sem botão de play/pause por cima */}
      {buffering && !streamError && !autoplayBlocked && (
        <div className="absolute inset-0 z-[25] flex flex-col items-center justify-center pointer-events-none px-6 animate-nuvio-fade">
          <AnimixLoader
            variant="section"
            className="!py-0"
            label={
              videoReady
                ? undefined
                : isPlaceholderStream(currentStream) || loadingStreams
                  ? 'Buscando fontes nos addons...'
                  : `Carregando ${currentStream.addonName || 'transmissão'}...`
            }
            sublabel={
              videoReady
                ? undefined
                : isPlaceholderStream(currentStream)
                  ? pendingStreamAddons.length > 0
                    ? `Consultando ${pendingStreamAddons.join(', ')}...`
                    : meta.name
                  : `${activeQualityDisplay} · ${currentStream.title || meta.name}`
            }
          />
        </div>
      )}

      {/* Botão de início manual caso a WebView bloqueie autoplay sem toque */}
      {autoplayBlocked && !streamError && (
        <div className="absolute inset-0 z-[28] flex items-center justify-center bg-black/65 backdrop-blur-sm animate-nuvio-fade">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAutoplayBlocked(false);
              const v = videoRef.current;
              if (v) {
                v.play().catch(() => {});
                setPlaying(true);
                if (partyRoom && partyCanControl && !isRemotePartyUpdateRef.current && onPartySyncPlayback) {
                  lastLocalPartyActionRef.current = {
                    status: 'playing',
                    pos: currentTimeRef.current,
                    atMs: Date.now(),
                  };
                  onPartySyncPlayback({
                    playbackStatus: 'playing',
                    positionSeconds: currentTimeRef.current,
                    playbackRate: speed,
                  });
                }
              }
            }}
            className="px-6 py-3.5 rounded-full bg-white text-[#090909] font-semibold text-[14px] flex items-center gap-2.5 shadow-2xl active:scale-95 transition cursor-pointer"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>Toque para reproduzir</span>
          </button>
        </div>
      )}

      {/* Mensagem amigável de erro na fonte */}
      {streamError && (
        <div className="absolute inset-0 z-[30] bg-black/88 backdrop-blur-md flex items-center justify-center p-6 text-center animate-nuvio-fade">
          <div className="max-w-md p-6 rounded-3xl nuvio-glass border border-white/15 space-y-4 shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--nuvio-accent-soft)] text-[var(--nuvio-accent)] flex items-center justify-center">
              <RefreshCw className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display text-[16px] font-bold text-white">Falha ao reproduzir transmissão</h3>
              <p className="text-[12.5px] text-[#A3A3A8] mt-1.5 leading-relaxed">{streamError}</p>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSourceSheetTab('sources');
                  setSheet('source');
                }}
                className="flex-1 min-w-[160px] h-11 px-4 rounded-xl text-[13px] font-semibold text-white cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                Reprodução ({allStreams.length})
              </button>
              <button
                type="button"
                onClick={() => void refreshStreams(true)}
                className="h-11 px-4 rounded-xl bg-white/10 text-[13px] font-medium text-white hover:bg-white/15 cursor-pointer whitespace-nowrap"
              >
                Buscar de novo
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="h-11 px-4 rounded-xl bg-white/10 text-[13px] font-medium text-white hover:bg-white/15 cursor-pointer whitespace-nowrap"
              >
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Faixas de gradiente topo e base (menos overdraw sobre vídeo e animação travada em 60/120fps) */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-32 pointer-events-none player-motion-hud-fade ${
          hudVisible && !isPartyDrawerOpen ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.36) 55%, rgba(0,0,0,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-48 pointer-events-none player-motion-hud-fade ${
          hudVisible && !isPartyDrawerOpen ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'linear-gradient(0deg, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.45) 58%, rgba(0,0,0,0) 100%)',
        }}
      />

      {/* Botão de desbloqueio quando a tela está travada */}
      {screenLocked && (
        <div className="absolute top-[max(1rem,var(--safe-top))] left-[max(1.25rem,var(--safe-left))] z-30 animate-nuvio-fade">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setScreenLocked(false);
              setShowControls(true);
            }}
            className="min-h-[40px] px-4 rounded-full bg-black/82 border border-white/20 text-white text-[12px] font-medium flex items-center gap-2 shadow-2xl cursor-pointer hover:bg-black"
          >
            <Unlock className="w-4 h-4 text-[var(--nuvio-accent)]" />
            <span>Desbloquear tela</span>
          </button>
        </div>
      )}

      {/* Indicador discreto quando estiver transmitindo para Chromecast com o HUD recolhido */}
      {castState.active && !hudVisible && !screenLocked && (
        <div className="absolute top-[max(1rem,var(--safe-top))] left-[max(1.25rem,var(--safe-left))] z-30 animate-nuvio-fade">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSheet('cast');
            }}
            className="min-h-[38px] px-3.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-[12px] font-medium flex items-center gap-2 shadow-2xl cursor-pointer backdrop-blur-md"
          >
            <Cast className="w-3.5 h-3.5 text-emerald-300" />
            <span className="max-w-[180px] truncate">Transmitindo · {castState.deviceName}</span>
          </button>
        </div>
      )}

      {/* Topo do Player personalizado: Voltar à esquerda junto com Anime/Classificação/Episódio · Ajustar/Travar/Sala à direita */}
      <div
        className={`relative z-20 flex items-center justify-between gap-3 sm:gap-4 pl-[max(1rem,var(--safe-left))] pr-[max(1rem,var(--safe-right))] sm:px-8 pt-[max(0.75rem,var(--safe-top))] sm:pt-5 player-motion-hud ${
          hudVisible && !isPartyDrawerOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 -translate-y-2.5 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1 mr-2">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleClose();
            }}
            className="w-10 h-10 rounded-full player-hud-glass text-white flex items-center justify-center transition-transform cursor-pointer shrink-0 active:scale-95"
            aria-label="Voltar"
            title="Voltar"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 text-left">
            <h1 className="text-[14.5px] sm:text-[17px] font-bold text-white [text-shadow:0_1px_5px_rgba(0,0,0,0.9)] truncate leading-tight">
              {meta.name}
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px] sm:text-[11.5px] text-white/85 font-medium [text-shadow:0_1px_3px_rgba(0,0,0,0.88)] min-w-0">
              <AgeRatingBadge rating={resolveAnimeAgeRating(meta)} size="xs" />
              <span className="truncate">
                {episode
                  ? episode.absoluteEpisode && episode.absoluteEpisode !== episode.episode
                    ? `Ep. ${episode.absoluteEpisode} · T${episode.season || 1} E${episode.episode || 1}`
                    : `T${episode.season || 1} E${episode.episode || 1}`
                  : 'Filme'}
                {episode?.title && episode.title !== `Episódio ${episode.episode}` ? ` · ${episode.title}` : ''}
              </span>
            </div>
          </div>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 sm:gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={handleCycleFitMode}
            className="h-9 px-2.5 sm:px-3.5 rounded-full player-hud-glass text-white text-[12px] font-medium flex items-center gap-1.5 transition-transform cursor-pointer active:scale-95 whitespace-nowrap"
            title={`Proporção: ${fitLabel}`}
            aria-label="Ajustar proporção da tela"
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{fitLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setScreenLocked(true);
              setShowControls(false);
            }}
            className="h-9 px-2.5 sm:px-3.5 rounded-full player-hud-glass text-white text-[12px] font-medium flex items-center gap-1.5 transition-transform cursor-pointer active:scale-95 whitespace-nowrap"
            title="Travar tela"
            aria-label="Travar tela"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Travar</span>
          </button>

          {!playerSettings.hideCastButton && (
            <button
              type="button"
              onClick={() => setSheet(sheet === 'cast' ? null : 'cast')}
              className={`relative h-9 px-2.5 sm:px-3.5 rounded-full border text-[12px] font-medium flex items-center gap-1.5 transition-transform cursor-pointer shadow-lg active:scale-95 whitespace-nowrap ${
                sheet === 'cast' || castState.active
                  ? 'bg-emerald-500/22 border-emerald-400 text-emerald-300'
                  : 'player-hud-glass text-white'
              }`}
              aria-label="Transmitir"
              title={castState.active ? `Transmitindo para ${castState.deviceName}` : 'Transmitir'}
            >
              <Cast className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {castState.active ? 'Transmitindo' : 'Transmitir'}
              </span>
              {castState.active && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              )}
            </button>
          )}

          {!playerSettings.hidePartyButton && (
            <button
              type="button"
              onClick={() => setSheet(isPartyDrawerOpen ? null : 'party')}
              className={`relative h-9 px-2.5 sm:px-3.5 rounded-full border text-[12px] font-medium flex items-center gap-1.5 transition-transform cursor-pointer shadow-lg active:scale-95 whitespace-nowrap ${
                isPartyDrawerOpen || partyRoom?.active
                  ? 'bg-[#22c55e]/22 border-[#22c55e] text-[#22c55e]'
                  : 'player-hud-glass text-white'
              }`}
              aria-label="Sala"
              title={partyRoom?.active ? `Assistir em grupo · Sala ativa (${partyParticipants.length})` : 'Assistir em grupo (Sala)'}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {partyRoom?.active ? `Sala (${partyParticipants.length})` : 'Sala'}
              </span>
              {unreadPartyChatCount > 0 && !isViewingPartyChat && (
                <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--nuvio-accent)] text-[10px] font-bold text-white flex items-center justify-center tabular-nums shadow-sm">
                  {unreadPartyChatCount > 9 ? '9+' : unreadPartyChatCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Controles centrais centralizados no quadro do vídeo: (-10) translúcido · (Play/Pause) branco sólido · (+10) translúcido */}
      <div
        className={`absolute inset-0 z-20 pointer-events-none flex items-center justify-center player-motion-hud ${
          hudCenterVisible
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-1.5'
        }`}
      >
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`flex items-center justify-center gap-7 sm:gap-11 ${
            hudCenterVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSkipBackward(10)}
            className="w-[45px] h-[45px] sm:w-[53px] sm:h-[53px] rounded-full player-hud-glass text-white text-[12.5px] sm:text-[13.5px] font-semibold font-mono-num flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            title="Voltar 10 segundos"
            aria-label="Voltar 10 segundos"
          >
            -10
          </button>

          <button
            type="button"
            onClick={handleTogglePlay}
            className="w-[60px] h-[60px] sm:w-[76px] sm:h-[76px] rounded-full bg-white hover:bg-white/95 text-[#090909] flex items-center justify-center shadow-[0_12px_32px_rgba(0,0,0,0.55)] hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            aria-label={playing ? 'Pausar' : 'Reproduzir'}
          >
            {playing ? (
              <Pause className="w-6 h-6 sm:w-[30px] sm:h-[30px] fill-current" />
            ) : (
              <Play className="w-6 h-6 sm:w-[30px] sm:h-[30px] fill-current ml-0.5 sm:ml-1" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSkipForward(10)}
            className="w-[45px] h-[45px] sm:w-[53px] sm:h-[53px] rounded-full player-hud-glass text-white text-[12.5px] sm:text-[13.5px] font-semibold font-mono-num flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            title="Avançar 10 segundos"
            aria-label="Avançar 10 segundos"
          >
            +10
          </button>
        </div>
      </div>

      {/* Botão flutuante inteligente de abertura/encerramento AniSkip — desliza via GPU junto com o HUD */}
      {activeSkipSegment && !screenLocked && !streamError && !sheet && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`absolute right-[max(1rem,var(--safe-right))] sm:right-8 bottom-6 sm:bottom-10 z-[24] animate-nuvio-fade will-change-transform transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showControls ? '-translate-y-[112px] sm:-translate-y-[114px]' : 'translate-y-0'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSkipSegment(activeSkipSegment, false)}
            className="min-h-[38px] px-4 py-1.5 rounded-full bg-white/95 text-[#090909] border border-white/40 text-[12px] sm:text-[12.5px] font-semibold shadow-2xl hover:bg-white active:scale-95 transition-transform cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
          >
            <SkipForward className="w-3.5 h-3.5 shrink-0" />
            <span>
              {activeSkipSegment.type === 'op'
                ? 'Pular abertura'
                : activeSkipSegment.type === 'recap'
                  ? 'Pular recap'
                  : 'Pular encerramento'}
            </span>
            <span className="text-[11px] font-mono-num text-[#52525B]">
              {formatSkipTime(activeSkipSegment.endTime)}
            </span>
          </button>
        </div>
      )}

      {/* Base personalizada: tempos acima · barra vermelha · término abaixo · dock de 5 botões */}
      <div
        className={`relative z-20 w-full max-w-6xl mx-auto pl-[max(1rem,var(--safe-left))] pr-[max(1rem,var(--safe-right))] sm:px-8 pb-[max(0.75rem,var(--safe-bottom))] sm:pb-5 player-motion-hud ${
          hudVisible && !isPartyDrawerOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2.5 pointer-events-none'
        }`}
      >
        {/* Linha de tempo decorrido / total acima da barra */}
        <div className="flex items-center justify-between gap-3 mb-1 text-[11.5px] sm:text-[13px] font-mono-num font-medium text-white/95 [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]">
          <span>{endsInfo.elapsedLabel}</span>
          <span>{endsInfo.totalLabel}</span>
        </div>

        {/* Barra de progresso vermelha de ponta a ponta */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="relative h-5 flex items-center group"
        >
          <div className="w-full h-1 sm:h-1.5 rounded-full bg-white/20 overflow-hidden relative">
            <div
              className="absolute inset-y-0 left-0 bg-white/30"
              style={{ width: `${bufferedPct}%` }}
            />
            {duration > 0 &&
              [skipSegments?.recap, skipSegments?.op, skipSegments?.ed].map((seg) => {
                if (!seg) return null;
                const leftPct = Math.max(0, Math.min(100, (seg.startTime / duration) * 100));
                const widthPct = Math.max(
                  0.6,
                  Math.min(100 - leftPct, ((seg.endTime - seg.startTime) / duration) * 100),
                );
                return (
                  <div
                    key={`${seg.type}-${seg.startTime}`}
                    className="absolute inset-y-0 bg-white/50 pointer-events-none"
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  />
                );
              })}
            <div
              ref={progressFillRef}
              className="absolute inset-y-0 left-0"
              style={{ width: `${playedPct}%`, backgroundColor: 'var(--nuvio-accent)' }}
            />
          </div>
          <div
            ref={progressThumbRef}
            className="absolute w-3.5 h-3.5 rounded-full bg-white shadow-md pointer-events-none -translate-x-1/2 transition-transform group-hover:scale-125"
            style={{ left: `${playedPct}%` }}
          />
          <input
            ref={rangeInputRef}
            type="range"
            min={0}
            max={Math.max(10, duration)}
            step={1}
            defaultValue={Math.min(duration, displayedTime)}
            onInput={(e) => setSeekingTime(Number((e.target as HTMLInputElement).value))}
            onChange={(e) => {
              const targetVal = Number(e.target.value);
              setSeekingTime(null);
              handleSeek(targetVal);
            }}
            onMouseUp={() => setSeekingTime(null)}
            onTouchEnd={() => setSeekingTime(null)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            aria-label="Linha do tempo"
          />
        </div>

        {/* Linha inferior: Termina às / Faltam X min */}
        <div className="flex items-center justify-between gap-3 mt-1 mb-2.5 sm:mb-3 text-[11px] sm:text-[12.5px] font-medium [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
          <span className="inline-flex items-center gap-1.5 text-white/85 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nuvio-accent)' }} />
            <span>
              Termina às <strong className="text-white font-mono-num">{endsInfo.endTime}</strong>
            </span>
          </span>
          <span className="text-white/65 font-mono-num whitespace-nowrap">
            Faltam {endsInfo.remainingMin} min
          </span>
        </div>

        {/* Dock inferior de 5 botões uniformes: Legendas | Áudio | Reprodução | Episódios | Próximo */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`grid gap-1.5 sm:gap-2.5 ${
            episode && meta.videos && meta.videos.length > 1 ? 'grid-cols-5' : 'grid-cols-3'
          }`}
        >
          {/* 1. Legendas ON/OFF */}
          <button
            type="button"
            onClick={() => {
              setShowSpeedPopover(false);
              setSheet(sheet === 'subtitles' ? null : 'subtitles');
            }}
            className={`h-10 sm:h-11 px-2 sm:px-3 rounded-xl border text-[11.5px] sm:text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-transform cursor-pointer active:scale-95 whitespace-nowrap overflow-hidden ${
              sheet === 'subtitles'
                ? 'bg-white/20 border-white/40 text-white'
                : 'player-hud-glass text-white/95'
            }`}
            title="Legendas e sincronização"
            aria-label="Legendas"
          >
            <Subtitles className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline truncate">Legendas</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold leading-none shrink-0 ${
                selectedSubId !== 'off'
                  ? 'bg-white/22 text-white'
                  : 'bg-white/10 text-white/55'
              }`}
            >
              {selectedSubId !== 'off' ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* 2. Áudio */}
          <button
            type="button"
            onClick={() => {
              setShowSpeedPopover(false);
              setSheet(sheet === 'audio' ? null : 'audio');
            }}
            className={`h-10 sm:h-11 px-2 sm:px-3 rounded-xl border text-[11.5px] sm:text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-transform cursor-pointer active:scale-95 whitespace-nowrap overflow-hidden ${
              sheet === 'audio'
                ? 'bg-white/20 border-white/40 text-white'
                : 'player-hud-glass text-white/95'
            }`}
            title="Áudio e faixa"
            aria-label="Áudio"
          >
            {muted ? <VolumeX className="w-4 h-4 shrink-0" /> : <Volume2 className="w-4 h-4 shrink-0" />}
            <span className="hidden sm:inline truncate">Áudio</span>
          </button>

          {/* 3. Reprodução (Qualidade + Velocidade + Fontes) */}
          <button
            type="button"
            onClick={() => {
              setShowSpeedPopover(false);
              if (sheet === 'source') {
                setSheet(null);
              } else {
                setSourceSheetTab('quality');
                setSheet('source');
              }
            }}
            className={`h-10 sm:h-11 px-2 sm:px-3 rounded-xl border text-[11.5px] sm:text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-transform cursor-pointer active:scale-95 whitespace-nowrap overflow-hidden ${
              sheet === 'source'
                ? 'bg-white/20 border-white/40 text-white'
                : 'player-hud-glass text-white/95'
            }`}
            title={`Reprodução · ${activeQualityDisplay} · ${speed}x`}
            aria-label="Reprodução"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline truncate">Reprodução</span>
            {speed !== 1.0 && (
              <span className="px-1 py-0.5 rounded bg-white/18 text-[9.5px] font-mono-num font-bold leading-none text-white shrink-0">
                {speed}x
              </span>
            )}
          </button>

          {/* 4. Episódios */}
          {episode && meta.videos && meta.videos.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setShowSpeedPopover(false);
                setSheet(sheet === 'episodes' ? null : 'episodes');
              }}
              className={`h-10 sm:h-11 px-2 sm:px-3 rounded-xl border text-[11.5px] sm:text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-transform cursor-pointer active:scale-95 whitespace-nowrap overflow-hidden ${
                sheet === 'episodes'
                  ? 'bg-white/20 border-white/40 text-white'
                  : 'player-hud-glass text-white/95'
              }`}
              title="Lista de episódios"
              aria-label="Episódios"
            >
              <ListVideo className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline truncate">Episódios</span>
            </button>
          )}

          {/* 5. Próximo */}
          {episode && meta.videos && meta.videos.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const nextIndex = meta.videos!.findIndex((v) => v.id === episode.id) + 1;
                const nextEp = meta.videos![nextIndex];
                if (nextEp) onNextEpisode(nextEp);
              }}
              disabled={meta.videos.findIndex((v) => v.id === episode.id) >= meta.videos.length - 1}
              className="h-10 sm:h-11 px-2 sm:px-3 rounded-xl border player-hud-glass text-white/95 text-[11.5px] sm:text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-transform cursor-pointer active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap overflow-hidden"
              title="Próximo episódio"
              aria-label="Próximo"
            >
              <SkipForward className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline truncate">Próximo</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrim fosco sem blur pesado sobre vídeo para manter 60/120fps durante animações */}
      {renderedModalSheet && (
        <div
          onClick={() => setSheet(null)}
          data-open={modalSheetOpen ? 'true' : 'false'}
          className="absolute inset-0 z-[28] bg-black/58 cursor-pointer player-motion-scrim"
          aria-hidden="true"
        />
      )}

      {/* Painel inferior (Sheet) com animação suave GPU-composited pura */}
      {renderedModalSheet && (
        <div
          onClick={(e) => e.stopPropagation()}
          data-open={modalSheetOpen ? 'true' : 'false'}
          className="absolute inset-x-0 bottom-0 z-30 max-w-2xl mx-auto max-h-[82%] flex flex-col rounded-t-[28px] player-glass-sheet player-motion-sheet border-t border-x p-4 sm:p-6"
        >
          <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mb-3 shrink-0" />

          <div className="flex items-center justify-between mb-3 shrink-0 gap-3">
            <h3 className="text-[16px] font-semibold text-white truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
              {renderedModalSheet === 'subtitles'
                ? 'Legendas e Sincronização'
                : renderedModalSheet === 'audio'
                  ? 'Áudio'
                  : renderedModalSheet === 'cast'
                    ? 'Transmitir para TV'
                    : renderedModalSheet === 'source'
                      ? 'Reprodução'
                      : 'Episódios'}
            </h3>
            <button
              type="button"
              onClick={() => setSheet(null)}
              className="h-9 px-3.5 rounded-full player-glass-pill text-[12px] font-medium text-white/90 hover:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition active:scale-95"
            >
              <X className="w-3.5 h-3.5" />
              <span>Fechar</span>
            </button>
          </div>

          <div className="space-y-3 overflow-y-auto nuvio-scrollbar-hide text-[13px] pb-2">
            {/* Sheet de Legendas estilo vidro */}
            {renderedModalSheet === 'subtitles' && (
              <div className="space-y-3.5 animate-nuvio-tab">
                <div className="flex items-center gap-1.5 p-1 rounded-xl player-glass-track">
                  <button
                    type="button"
                    onClick={() => setSubSheetTab('tracks')}
                    className={`flex-1 min-h-[36px] rounded-lg text-[12px] font-semibold cursor-pointer transition ${
                      subSheetTab === 'tracks'
                        ? 'bg-white text-[#090909] shadow-md'
                        : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    Faixas ({allSubtitleOptions.length + embeddedSubTracks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubSheetTab('style')}
                    className={`flex-1 min-h-[36px] rounded-lg text-[12px] font-semibold cursor-pointer transition ${
                      subSheetTab === 'style'
                        ? 'bg-white text-[#090909] shadow-md'
                        : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    Estilo e Atraso
                  </button>
                </div>

                {subSheetTab === 'tracks' ? (
                  <div className="space-y-2 animate-nuvio-tab">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[#A3A3A8]">
                        {loadingSubtitles
                          ? 'Buscando legendas nos addons...'
                          : `${allSubtitleOptions.length + embeddedSubTracks.length} faixas disponíveis`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void refreshSubtitles()}
                          disabled={loadingSubtitles}
                          className="min-h-[34px] px-3 rounded-full player-glass-pill text-[11.5px] text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${loadingSubtitles ? 'animate-spin' : ''}`} />
                          <span>Atualizar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => localSubInputRef.current?.click()}
                          className="min-h-[34px] px-3 rounded-full player-glass-pill text-[11.5px] text-white inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Carregar .SRT/.VTT</span>
                        </button>
                      </div>
                    </div>

                    {subtitleError && (
                      <div className="p-3 rounded-xl bg-[#FF4D5A]/15 border border-[#FF4D5A]/35 text-[12px] text-[#FFB4BA]">
                        {subtitleError}
                      </div>
                    )}

                    {/* Desligada */}
                    <button
                      type="button"
                      onClick={() => {
                        userTouchedSubRef.current = true;
                        void activateSubtitleTrack('off');
                      }}
                      className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-left cursor-pointer transition ${
                        selectedSubId === 'off'
                          ? 'player-glass-card-active text-white'
                          : 'player-glass-card text-white/85'
                      }`}
                    >
                      <span className="font-medium">Desligada</span>
                      {selectedSubId === 'off' && (
                        <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
                      )}
                    </button>

                    {/* Faixas embutidas no stream/HLS */}
                    {embeddedSubTracks.map((tr) => {
                      const active = selectedSubId === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => {
                            userTouchedSubRef.current = true;
                            void activateSubtitleTrack(tr.id);
                          }}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                            active
                              ? 'player-glass-card-active text-white'
                              : 'player-glass-card text-white/85'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-white truncate">{tr.label}</div>
                            <div className="text-[11px] text-[#A3A3A8]">Faixa embutida no vídeo</div>
                          </div>
                          {active && <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />}
                        </button>
                      );
                    })}

                    {/* Faixas de addons e arquivos locais */}
                    {allSubtitleOptions.map((tr) => {
                      const active = selectedSubId === tr.id;
                      const isLoadingThis = subtitleLoadingId === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => {
                            userTouchedSubRef.current = true;
                            void activateSubtitleTrack(tr.id);
                          }}
                          className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left cursor-pointer transition ${
                            active
                              ? 'player-glass-card-active text-white'
                              : 'player-glass-card text-white/85'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-white truncate">{tr.label}</div>
                            <div className="text-[11px] text-[#A3A3A8] uppercase font-mono-num">
                              {tr.lang}
                            </div>
                          </div>
                          {isLoadingThis ? (
                            <span className="text-[11px] text-white/75 shrink-0">Carregando...</span>
                          ) : active ? (
                            <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}

                    {!loadingSubtitles &&
                      allSubtitleOptions.length === 0 &&
                      embeddedSubTracks.length === 0 && (
                        <div className="p-4 rounded-2xl bg-white/5 border border-white/8 text-center text-[12px] text-[#A3A3A8]">
                          Nenhuma legenda encontrada pelos addons para este episódio. Você pode carregar um arquivo .SRT ou .VTT acima.
                        </div>
                      )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Prévia ao vivo */}
                    <div className="rounded-2xl bg-black/45 border border-white/15 h-20 flex items-center justify-center px-4">
                      <span
                        className="px-3 py-1 rounded-lg text-center"
                        style={{
                          fontSize: `${subAppearance.fontSize}px`,
                          color: subAppearance.color,
                          fontWeight: subAppearance.bold ? 700 : 500,
                          backgroundColor: `rgba(0,0,0,${subAppearance.backgroundOpacity})`,
                        }}
                      >
                        Exemplo de legenda sincronizada em Português.
                      </span>
                    </div>

                    {/* Sincronização / Delay */}
                    <div className="p-3.5 rounded-2xl player-glass-card space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-medium text-white">Sincronização (atraso)</span>
                        <span className="text-[12px] font-mono-num text-white/90">
                          {subtitleOffsetSec > 0 ? `+${subtitleOffsetSec.toFixed(1)}s` : `${subtitleOffsetSec.toFixed(1)}s`}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { label: '-1.0s', delta: -1 },
                          { label: '-0.2s', delta: -0.2 },
                          { label: '0.0s', delta: 0 },
                          { label: '+0.2s', delta: 0.2 },
                          { label: '+1.0s', delta: 1 },
                        ].map((btn) => (
                          <button
                            key={btn.label}
                            type="button"
                            onClick={() =>
                              setSubtitleOffsetSec((prev) =>
                                btn.delta === 0
                                  ? 0
                                  : Math.max(-15, Math.min(15, Number((prev + btn.delta).toFixed(1)))),
                              )
                            }
                            className="min-h-[36px] rounded-xl player-glass-pill text-[11.5px] font-mono-num font-medium text-white cursor-pointer transition"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Tamanho e posição */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-2xl player-glass-card">
                        <div className="flex justify-between text-[12px] text-white/75 mb-2">
                          <span>Tamanho da fonte</span>
                          <span className="font-mono-num text-white">{subAppearance.fontSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={14}
                          max={32}
                          value={subAppearance.fontSize}
                          onChange={(e) =>
                            onUpdatePlayerSettings({
                              subtitles: { ...subAppearance, fontSize: Number(e.target.value) },
                            })
                          }
                          className="nuvio-slider w-full"
                        />
                      </div>

                      <div className="p-3.5 rounded-2xl player-glass-card">
                        <div className="flex justify-between text-[12px] text-white/75 mb-2">
                          <span>Posição vertical</span>
                          <span className="font-mono-num text-white">{subAppearance.bottomOffset}%</span>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={28}
                          value={subAppearance.bottomOffset}
                          onChange={(e) =>
                            onUpdatePlayerSettings({
                              subtitles: { ...subAppearance, bottomOffset: Number(e.target.value) },
                            })
                          }
                          className="nuvio-slider w-full"
                        />
                      </div>
                    </div>

                    {/* Fundo, Cor e Negrito */}
                    <div className="p-3.5 rounded-2xl player-glass-card space-y-3">
                      <div>
                        <div className="flex justify-between text-[12px] text-[#A3A3A8] mb-2">
                          <span>Opacidade do fundo</span>
                          <span className="font-mono-num text-white">
                            {Math.round(subAppearance.backgroundOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.9}
                          step={0.05}
                          value={subAppearance.backgroundOpacity}
                          onChange={(e) =>
                            onUpdatePlayerSettings({
                              subtitles: {
                                ...subAppearance,
                                backgroundOpacity: Number(e.target.value),
                              },
                            })
                          }
                          className="nuvio-slider w-full"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-[#A3A3A8]">Cor:</span>
                          {SUBTITLE_COLORS.map((c) => {
                            const active = subAppearance.color.toUpperCase() === c.hex;
                            return (
                              <button
                                key={c.hex}
                                type="button"
                                onClick={() =>
                                  onUpdatePlayerSettings({
                                    subtitles: { ...subAppearance, color: c.hex },
                                  })
                                }
                                title={c.label}
                                className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                                  active ? 'border-[var(--nuvio-accent)] scale-110' : 'border-white/25'
                                }`}
                                style={{ backgroundColor: c.hex }}
                              />
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePlayerSettings({
                              subtitles: { ...subAppearance, bold: !subAppearance.bold },
                            })
                          }
                          className="min-h-[34px] px-3.5 rounded-full text-[11.5px] font-semibold cursor-pointer transition"
                          style={
                            subAppearance.bold
                              ? { backgroundColor: 'var(--nuvio-accent)', color: '#fff' }
                              : { backgroundColor: 'rgba(255,255,255,0.1)', color: '#D1D1D6' }
                          }
                        >
                          {subAppearance.bold ? 'Negrito ativo' : 'Texto normal'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sheet de Áudio (somente volume, faixas do vídeo e troca de idioma entre fontes) */}
            {renderedModalSheet === 'audio' && (
              <div className="space-y-3.5 animate-nuvio-tab">
                <div className="p-3.5 rounded-2xl player-glass-card space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-medium text-white">Volume</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-mono-num text-white/75">
                        {muted ? 'Mudo' : `${Math.round(volume * 100)}%`}
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleMute}
                        className="px-3 py-1 rounded-full player-glass-pill text-[11px] font-medium text-white cursor-pointer transition"
                      >
                        {muted ? 'Ativar som' : 'Silenciar'}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setVolume(val);
                      if (val > 0 && muted) setMuted(false);
                    }}
                    className="nuvio-slider w-full"
                  />
                </div>

                {hlsAudioTracks.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11.5px] text-white/70 font-medium">Faixas de áudio do vídeo</div>
                    {hlsAudioTracks.map((tr) => {
                      const active = tr.index === activeHlsAudioIdx;
                      return (
                        <button
                          key={tr.index}
                          type="button"
                          onClick={() => {
                            if (hlsRef.current) {
                              hlsRef.current.audioTrack = tr.index;
                              setActiveHlsAudioIdx(tr.index);
                            }
                          }}
                          className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left cursor-pointer transition ${
                            active
                              ? 'player-glass-card-active text-white'
                              : 'player-glass-card text-white/85'
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="font-medium truncate">{tr.name}</span>
                            {tr.lang && (
                              <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono-num uppercase text-white/75 shrink-0">
                                {tr.lang}
                              </span>
                            )}
                          </div>
                          {active && <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-white/70 font-medium">
                      <Languages className="w-3.5 h-3.5 text-[var(--nuvio-accent)]" />
                      <span>Idioma do áudio</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshStreams(true)}
                      disabled={loadingStreams}
                      className="h-7 px-2.5 rounded-full player-glass-pill text-[11px] font-medium text-white/90 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 transition"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingStreams ? 'animate-spin' : ''}`} />
                      <span>{loadingStreams ? 'Buscando...' : 'Verificar fontes'}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {audioLanguageOptions.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          if (!opt.isActive) {
                            handleSwitchStream(opt.bestStream);
                          }
                        }}
                        className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition ${
                          opt.isActive
                            ? 'player-glass-card-active text-white cursor-default'
                            : 'player-glass-card text-white/85 cursor-pointer active:scale-[0.99]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-semibold text-white truncate">
                              {opt.label}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/12 text-[9.5px] font-bold font-mono-num text-white/85 shrink-0">
                              {opt.badge}
                            </span>
                          </div>
                          <div className="text-[11px] text-white/65 truncate mt-0.5">
                            {opt.bestStream.addonName} · {opt.bestStream.quality}
                            {opt.count > 1 ? ` · ${opt.count} versões` : ''}
                          </div>
                        </div>
                        {opt.isActive ? (
                          <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
                        ) : (
                          <span className="px-2.5 py-1 rounded-full player-glass-pill text-[11px] font-medium text-white shrink-0">
                            Trocar
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {audioLanguageOptions.length <= 1 && !loadingStreams && (
                    <p className="text-[11px] text-white/55 px-1">
                      Nenhuma outra versão de idioma foi encontrada nas fontes deste episódio.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Painel unificado: Reprodução (Velocidade + Qualidade + Fontes dos Addons) */}
            {renderedModalSheet === 'source' && (
              <div className="space-y-3.5 animate-nuvio-tab">
                {/* Velocidade integrada diretamente em Reprodução */}
                <div className="p-3 rounded-2xl player-glass-card space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--nuvio-accent)' }} />
                      Velocidade de reprodução
                    </span>
                    <span className="text-[11px] text-white/70 font-mono-num">
                      Termina às <strong className="text-white">{endsInfo.endTime}</strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {SPEEDS.map((sp) => {
                      const active = speed === sp;
                      return (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => handleSpeedChange(sp)}
                          className={`h-9 rounded-xl text-[12px] font-semibold font-mono-num cursor-pointer transition active:scale-95 ${
                            active
                              ? 'bg-white text-[#090909] shadow-md'
                              : 'player-glass-pill text-white/85'
                          }`}
                        >
                          {sp}x
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 p-1 rounded-xl player-glass-track">
                  <button
                    type="button"
                    onClick={() => setSourceSheetTab('quality')}
                    className={`flex-1 min-h-[36px] rounded-lg text-[12px] font-semibold cursor-pointer transition whitespace-nowrap ${
                      sourceSheetTab === 'quality'
                        ? 'bg-white text-[#090909] shadow-md'
                        : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    Qualidade · {activeQualityDisplay}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceSheetTab('sources')}
                    className={`flex-1 min-h-[36px] rounded-lg text-[12px] font-semibold cursor-pointer transition whitespace-nowrap ${
                      sourceSheetTab === 'sources'
                        ? 'bg-white text-[#090909] shadow-md'
                        : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    Fontes ({allStreams.length})
                  </button>
                </div>

                {sourceSheetTab === 'quality' ? (
                  <div className="space-y-2.5">
                    {/* Leitura real da velocidade da rede */}
                    <div className="px-3.5 py-2.5 rounded-2xl player-glass-card flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-[12px] text-[#D1D1D6] min-w-0">
                        <Wifi className="w-4 h-4 text-[#22c55e] shrink-0" />
                        <span className="truncate">
                          Rede:{' '}
                          <strong className="text-white font-mono-num">
                            {formatNetworkSpeedLabel(networkSnapshot.mbps)}
                          </strong>
                          {networkSnapshot.saveData ? ' · Economia de dados' : ''}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-[#A3A3A8] shrink-0 whitespace-nowrap">
                        {usingHlsLevels ? 'Adaptativo (HLS)' : 'Por fonte'}
                      </span>
                    </div>

                    {/* Opção Automática baseada na velocidade da rede */}
                    <button
                      type="button"
                      onClick={() => handleSelectQualityOption('auto')}
                      className={`w-full p-3.5 rounded-2xl flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                        isAutoQuality
                          ? 'player-glass-card-active'
                          : 'player-glass-card'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13.5px] font-semibold text-white">
                            Automática
                          </span>
                          <span className="text-[11px] font-medium text-[#22c55e]">
                            Recomendada
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[#A3A3A8] mt-0.5">
                          Ajusta a qualidade automaticamente conforme a velocidade da rede
                          {activeQualityOption ? ` · agora em ${activeQualityOption.shortLabel}` : ''}
                        </div>
                      </div>
                      {isAutoQuality && (
                        <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
                      )}
                    </button>

                    {/* Opções manuais reais (níveis HLS ou resoluções das fontes) */}
                    {availableQualityOptions.map((opt) => {
                      const active =
                        !isAutoQuality &&
                        (qualityMode === opt.id ||
                          (usingHlsLevels && opt.hlsLevelIndex === activeHlsLevelIdx));
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectQualityOption(opt)}
                          className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                            active
                              ? 'player-glass-card-active'
                              : 'player-glass-card'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-semibold text-white truncate">
                              {opt.label}
                            </div>
                            {opt.sublabel && (
                              <div className="text-[11px] text-[#A3A3A8] truncate mt-0.5">
                                {opt.sublabel}
                              </div>
                            )}
                          </div>
                          {active ? (
                            <Check className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
                          ) : (
                            <span className="text-[11px] text-white/65 shrink-0 whitespace-nowrap">
                              Selecionar
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {availableQualityOptions.length === 0 && (
                      <div className="p-3.5 rounded-2xl bg-white/5 border border-white/8 text-[12px] text-[#A3A3A8] text-center">
                        A fonte atual possui resolução única ({currentStream.quality}). Toque em{' '}
                        <strong className="text-white">Fontes</strong> para trocar de servidor.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="min-w-0 flex flex-col">
                        <span className="text-[11.5px] text-[#A3A3A8]">
                          Transmissões encontradas ({allStreams.length}):
                        </span>
                        {loadingStreams && pendingStreamAddons.length > 0 && (
                          <span className="text-[10.5px] text-white/60 truncate">
                            Consultando {pendingStreamAddons.join(', ')}...
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void refreshStreams(true)}
                        disabled={loadingStreams}
                        className="min-h-[32px] px-3 rounded-full player-glass-pill text-[11.5px] text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingStreams ? 'animate-spin' : ''}`} />
                        <span>Atualizar</span>
                      </button>
                    </div>
                    {allStreams.length === 0 && (
                      <div className="p-4 rounded-2xl player-glass-card text-center text-[12px] text-[#A3A3A8]">
                        {loadingStreams
                          ? 'Buscando fontes nos addons instalados...'
                          : 'Nenhuma fonte encontrada nos addons instalados para este episódio.'}
                      </div>
                    )}
                    {allStreams.map((st) => {
                      const isCurrent = currentStream.url === st.url && currentStream.id === st.id;
                      const isDual = /\bdual\b/i.test(`${st.title} ${st.subtitle}`);
                      const isDub = !isDual && isStreamDubbedInPortuguese(st);
                      return (
                        <button
                          key={st.id || st.url}
                          type="button"
                          onClick={() => handleSwitchStream(st)}
                          className={`w-full p-3.5 rounded-2xl flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                            isCurrent
                              ? 'player-glass-card-active'
                              : 'player-glass-card'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-bold text-white shrink-0"
                                style={{ backgroundColor: 'var(--nuvio-accent)' }}
                              >
                                {st.quality}
                              </span>
                              {(isDub || isDual) && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#22c55e]/20 text-[#22c55e] shrink-0">
                                  {isDual ? 'Dual Áudio' : 'Dublado PT-BR'}
                                </span>
                              )}
                              <span className="text-[11px] text-[#A3A3A8] truncate">{st.addonName}</span>
                            </div>
                            <div className="text-[13.5px] font-semibold text-white truncate">{st.title}</div>
                            {st.subtitle && (
                              <div className="text-[11px] text-[#A3A3A8] truncate mt-0.5">{st.subtitle}</div>
                            )}
                          </div>
                          {isCurrent ? (
                            <span className="text-[11.5px] font-semibold text-[var(--nuvio-accent)] shrink-0 flex items-center gap-1 whitespace-nowrap">
                              <Check className="w-3.5 h-3.5" />
                              Reproduzindo
                            </span>
                          ) : (
                            <span className="text-[11.5px] text-white/70 shrink-0 whitespace-nowrap">Reproduzir</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Episódios integrados com seletor de temporada */}
            {renderedModalSheet === 'episodes' && (
              <div className="space-y-3 animate-nuvio-tab">
                {seasons.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto nuvio-scrollbar-hide pb-0.5">
                    {seasons.map((sn) => {
                      const active = sn === episodeSheetSeason;
                      return (
                        <button
                          key={sn}
                          type="button"
                          onClick={() => setEpisodeSheetSeason(sn)}
                          className={`min-h-[34px] shrink-0 px-3.5 py-1 rounded-full text-[12px] font-semibold cursor-pointer transition ${
                            active
                              ? 'text-white border border-white/15 shadow-md'
                              : 'player-glass-pill text-white/75'
                          }`}
                          style={
                            active
                              ? { backgroundColor: 'var(--nuvio-accent)' }
                              : undefined
                          }
                        >
                          T{sn}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeSeasonEpisodes.length > 0 ? (
                  <div className="space-y-2">
                    {activeSeasonEpisodes.map((ep) => {
                      const isCurrent = episode?.id === ep.id;
                      const epUnreleased = isUnreleasedEpisode(ep, meta);
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => {
                            setSheet(null);
                            onNextEpisode(ep);
                          }}
                          className={`w-full min-h-[48px] p-3.5 rounded-2xl text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                            isCurrent
                              ? 'player-glass-card-active text-white'
                              : epUnreleased
                                ? 'player-glass-card text-amber-200/80 border border-amber-400/20'
                                : 'player-glass-card text-white/80 hover:text-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {ep.absoluteEpisode && ep.absoluteEpisode !== ep.episode
                                ? `Ep. ${ep.absoluteEpisode} (T${ep.season} E${ep.episode}) · ${ep.title}`
                                : `T${ep.season} E${ep.episode} · ${ep.title}`}
                            </div>
                            {epUnreleased && (
                              <div className="text-[11px] text-amber-300/90 truncate mt-0.5">
                                Não lançado · {formatEpisodeReleaseHint(ep)}
                              </div>
                            )}
                          </div>
                          <span
                            className={`text-[11px] font-mono-num shrink-0 ${
                              epUnreleased ? 'text-amber-300 font-semibold' : 'text-[#A3A3A8]'
                            }`}
                          >
                            {epUnreleased ? 'Em breve' : `${ep.runtimeMinutes ?? 24}m`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-white/5 text-[#A3A3A8] text-center">
                    Filme de anime único ({meta.runtime ?? '1h 52m'}).
                  </div>
                )}
              </div>
            )}

            {renderedModalSheet === 'cast' && (
              <CastSheetContent
                streamUrl={currentStream.url || ''}
                title={meta.name}
                subtitle={
                  episode
                    ? `T${episode.season || 1} E${episode.episode || 1}${
                        episode.title && episode.title !== `Episódio ${episode.episode}`
                          ? ` · ${episode.title}`
                          : ''
                      }`
                    : 'Filme'
                }
                posterUrl={meta.poster || meta.background}
                qualityLabel={activeQualityDisplay}
                currentTime={currentTimeRef.current}
                videoRef={videoRef}
                castState={castState}
                onCastStateChange={setCastState}
                onPauseLocalVideo={() => {
                  const v = videoRef.current;
                  if (v && !v.paused) {
                    v.pause();
                  }
                }}
              />
            )}

          </div>
        </div>
      )}
      </div>

      {/* Painel lateral acoplado à direita — Sessão em grupo com transição suave e sem re-render por tick de vídeo */}
      {partyMounted && (
        <PlayerPartyDrawer
          meta={meta}
          signedIn={signedIn}
          currentUserUid={currentUserUid}
          activeProfile={activeProfile}
          partyRoom={partyRoom}
          partyParticipants={partyParticipants}
          partyMessages={partyMessages}
          partyIsHost={partyIsHost}
          partyCanControl={partyCanControl}
          roomBusy={partyRoomBusy}
          roomError={partyRoomError}
          drawerVisible={partyMotionOpen}
          activeTab={partyDrawerTab}
          onTabChange={setPartyDrawerTab}
          getCurrentVideoSeconds={getCurrentVideoSeconds}
          onSignIn={onPartySignIn}
          onCreateRoom={handlePartyCreateRoom}
          onJoinRoom={onPartyJoinRoom}
          onLeaveRoom={onPartyLeaveRoom}
          onCloseRoom={onPartyCloseRoom}
          onSetControlLock={onPartySetControlLock}
          onResyncToHost={handlePartyResync}
          onSendMessage={onPartySendMessage}
          onReact={onPartyReact}
          onDeleteMessage={onPartyDeleteMessage}
          onCopyInvite={onPartyCopyInvite}
          onCopyCode={handlePartyCopyCode}
          onTriggerFloatingEmoji={triggerFloatingEmoji}
          onJumpToTimestamp={handleSeek}
          onClose={handleClosePartyDrawer}
        />
      )}
    </div>
  );
};
