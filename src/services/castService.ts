export interface CastCapabilities {
  hasNativeAndroid: boolean;
  hasRemotePlayback: boolean;
  hasAirPlay: boolean;
  isChromeLike: boolean;
  isSecureContext: boolean;
}

export interface CastSessionSnapshot {
  active: boolean;
  provider: 'google-cast' | 'remote-playback' | 'airplay' | null;
  deviceName: string;
  playerState: 'idle' | 'buffering' | 'playing' | 'paused';
  currentTime: number;
  duration: number;
  isMuted: boolean;
}

export interface CastLoadMediaPayload {
  url: string;
  title: string;
  subtitle?: string;
  posterUrl?: string;
  startTime?: number;
}

const CAST_SENDER_SDK_URL =
  'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';

/**
 * Checks whether a media URL can be sent directly to Chromecast / TV / external casters.
 * Rejects local offline blobs, Capacitor file URIs, and magnet links.
 */
export function isCastableStreamUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (/\/_capacitor_file_/i.test(trimmed)) return false;
  return true;
}

/**
 * Resolves the best MIME content type for Google Cast / Android video intents.
 */
export function resolveCastContentType(url: string): string {
  const clean = url.trim().toLowerCase();
  if (/\.m3u8(\?|$|#)/.test(clean) || /\/hls\b|playlist\.m3u8/.test(clean)) {
    return 'application/x-mpegurl';
  }
  if (/\.mpd(\?|$|#)/.test(clean)) {
    return 'application/dash+xml';
  }
  if (/\.webm(\?|$|#)/.test(clean)) {
    return 'video/webm';
  }
  if (/\.mkv(\?|$|#)/.test(clean)) {
    return 'video/x-matroska';
  }
  if (/\.mov(\?|$|#)/.test(clean)) {
    return 'video/quicktime';
  }
  return 'video/mp4';
}

export function formatCastTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function detectCastCapabilities(videoEl?: HTMLVideoElement | null): CastCapabilities {
  if (typeof window === 'undefined') {
    return {
      hasNativeAndroid: false,
      hasRemotePlayback: false,
      hasAirPlay: false,
      isChromeLike: false,
      isSecureContext: false,
    };
  }
  const win = window as unknown as {
    AnimixNative?: { isNativeApp?: () => boolean };
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  const hasNativeAndroid = Boolean(
    win.AnimixNative?.isNativeApp?.() || win.Capacitor?.isNativePlatform?.(),
  );
  const vAny = videoEl as unknown as {
    remote?: { prompt?: () => Promise<void> };
    webkitShowPlaybackTargetPicker?: () => void;
  } | null | undefined;

  const hasRemotePlayback = Boolean(vAny?.remote && typeof vAny.remote.prompt === 'function');
  const hasAirPlay = Boolean(typeof vAny?.webkitShowPlaybackTargetPicker === 'function');
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isChromeLike =
    !hasNativeAndroid && /\b(Chrome|Chromium|Edg|Brave|Opera)\//i.test(ua) && !/\bFirefox\//i.test(ua);

  return {
    hasNativeAndroid,
    hasRemotePlayback,
    hasAirPlay,
    isChromeLike,
    isSecureContext: Boolean(window.isSecureContext),
  };
}

interface CastGlobalWindow extends Window {
  __onGCastApiAvailable?: (isAvailable: boolean) => void;
  cast?: {
    framework?: {
      CastContext: {
        getInstance: () => CastContextInstance;
      };
      RemotePlayer: new () => RemotePlayerInstance;
      RemotePlayerController: new (player: RemotePlayerInstance) => RemotePlayerControllerInstance;
      CastContextEventType?: {
        SESSION_STATE_CHANGED: string;
        CAST_STATE_CHANGED: string;
      };
      RemotePlayerEventType?: {
        ANY_CHANGE: string;
      };
    };
  };
  chrome?: {
    cast?: {
      AutoJoinPolicy?: { ORIGIN_SCOPED: string };
      media?: {
        DEFAULT_MEDIA_RECEIVER_APP_ID: string;
        MediaInfo: new (contentId: string, contentType: string) => {
          metadata: unknown;
        };
        GenericMediaMetadata: new () => {
          title?: string;
          subtitle?: string;
          images?: Array<{ url: string }>;
        };
        LoadRequest: new (mediaInfo: unknown) => {
          autoplay?: boolean;
          currentTime?: number;
        };
      };
    };
  };
}

interface CastSessionInstance {
  getCastDevice?: () => { friendlyName?: string };
  loadMedia: (request: unknown) => Promise<void>;
  endSession?: (stopCasting: boolean) => void;
}

interface CastContextInstance {
  setOptions: (options: Record<string, unknown>) => void;
  requestSession: () => Promise<void>;
  getCurrentSession: () => CastSessionInstance | null;
  endCurrentSession: (stopCasting: boolean) => void;
}

interface RemotePlayerInstance {
  isConnected?: boolean;
  isPaused?: boolean;
  isMuted?: boolean;
  currentTime?: number;
  duration?: number;
  playerState?: string;
}

interface RemotePlayerControllerInstance {
  playOrPause: () => void;
  seek: () => void;
  muteOrUnmute: () => void;
  stop: () => void;
  addEventListener: (eventType: string, listener: () => void) => void;
  removeEventListener: (eventType: string, listener: () => void) => void;
}

let sdkLoadPromise: Promise<boolean> | null = null;
let castContextInitialized = false;
let activeRemotePlayer: RemotePlayerInstance | null = null;
let activeRemoteController: RemotePlayerControllerInstance | null = null;

function ensureCastContextInitialized(): CastContextInstance | null {
  const win = window as CastGlobalWindow;
  const framework = win.cast?.framework;
  const castMedia = win.chrome?.cast?.media;
  if (!framework?.CastContext || !castMedia?.DEFAULT_MEDIA_RECEIVER_APP_ID) {
    return null;
  }
  const ctx = framework.CastContext.getInstance();
  if (!castContextInitialized) {
    ctx.setOptions({
      receiverApplicationId: castMedia.DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: win.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED ?? 'origin_scoped',
    });
    castContextInitialized = true;
  }
  return ctx;
}

/**
 * Lazily loads the official Google Cast Web Sender SDK only when the user opens Cast on Chrome-like browsers.
 */
export function loadGoogleCastSdk(timeoutMs = 7000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const win = window as CastGlobalWindow;
  if (win.cast?.framework && win.chrome?.cast?.media) {
    ensureCastContextInitialized();
    return Promise.resolve(true);
  }
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok) sdkLoadPromise = null;
      resolve(ok);
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);

    const prevCallback = win.__onGCastApiAvailable;
    win.__onGCastApiAvailable = (isAvailable: boolean) => {
      prevCallback?.(isAvailable);
      if (isAvailable) {
        try {
          ensureCastContextInitialized();
          finish(true);
        } catch {
          finish(false);
        }
      } else {
        finish(false);
      }
    };

    const existing = document.querySelector('script[data-animix-cast-sdk="true"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = CAST_SENDER_SDK_URL;
      script.async = true;
      script.dataset.animixCastSdk = 'true';
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    }
  });

  return sdkLoadPromise;
}

export async function startGoogleCastSession(
  payload: CastLoadMediaPayload,
  onStateChange?: (snapshot: CastSessionSnapshot) => void,
): Promise<{ ok: true; deviceName: string } | { ok: false; error: string }> {
  const ready = await loadGoogleCastSdk();
  if (!ready) {
    return {
      ok: false,
      error: 'Chromecast do navegador indisponível aqui. Use o botão do sistema ou copie o link do vídeo.',
    };
  }
  const win = window as CastGlobalWindow;
  const ctx = ensureCastContextInitialized();
  const castMedia = win.chrome?.cast?.media;
  const framework = win.cast?.framework;
  if (!ctx || !castMedia || !framework) {
    return { ok: false, error: 'Não foi possível inicializar o Google Cast neste dispositivo.' };
  }

  try {
    await ctx.requestSession();
    const session = ctx.getCurrentSession();
    if (!session) {
      return { ok: false, error: 'Nenhum dispositivo Chromecast selecionado.' };
    }

    const contentType = resolveCastContentType(payload.url);
    const mediaInfo = new castMedia.MediaInfo(payload.url, contentType);
    const metadata = new castMedia.GenericMediaMetadata();
    metadata.title = payload.title;
    if (payload.subtitle) metadata.subtitle = payload.subtitle;
    if (payload.posterUrl && /^https?:\/\//i.test(payload.posterUrl)) {
      metadata.images = [{ url: payload.posterUrl }];
    }
    mediaInfo.metadata = metadata;

    const loadRequest = new castMedia.LoadRequest(mediaInfo);
    loadRequest.autoplay = true;
    if (payload.startTime && Number.isFinite(payload.startTime) && payload.startTime > 0) {
      loadRequest.currentTime = payload.startTime;
    }

    await session.loadMedia(loadRequest);
    const deviceName = session.getCastDevice?.()?.friendlyName || 'Chromecast';

    if (framework.RemotePlayer && framework.RemotePlayerController) {
      const player = new framework.RemotePlayer();
      const controller = new framework.RemotePlayerController(player);
      activeRemotePlayer = player;
      activeRemoteController = controller;

      const emit = () => {
        if (!onStateChange) return;
        const connected = Boolean(player.isConnected);
        const stateRaw = String(player.playerState || '').toUpperCase();
        const playerState: CastSessionSnapshot['playerState'] =
          stateRaw === 'BUFFERING' || stateRaw === 'LOADING'
            ? 'buffering'
            : player.isPaused
              ? 'paused'
              : connected
                ? 'playing'
                : 'idle';
        onStateChange({
          active: connected,
          provider: connected ? 'google-cast' : null,
          deviceName,
          playerState,
          currentTime: Number(player.currentTime) || 0,
          duration: Number(player.duration) || 0,
          isMuted: Boolean(player.isMuted),
        });
      };

      const eventType = framework.RemotePlayerEventType?.ANY_CHANGE;
      if (eventType) {
        controller.addEventListener(eventType, emit);
      }
      emit();
    }

    return { ok: true, deviceName };
  } catch (err) {
    const code = err instanceof Error ? err.message : String(err || '');
    if (/cancel/i.test(code)) {
      return { ok: false, error: 'Seleção de dispositivo cancelada.' };
    }
    return {
      ok: false,
      error: 'Não foi possível conectar ao Chromecast. Verifique se o celular e a TV estão no mesmo Wi-Fi.',
    };
  }
}

export function toggleGoogleCastPlayPause(): void {
  activeRemoteController?.playOrPause();
}

export function toggleGoogleCastMute(): void {
  activeRemoteController?.muteOrUnmute();
}

export function seekGoogleCastTo(seconds: number): void {
  if (!activeRemotePlayer || !activeRemoteController) return;
  const max = activeRemotePlayer.duration || 0;
  const clamped = Math.max(0, max > 0 ? Math.min(max, seconds) : seconds);
  activeRemotePlayer.currentTime = clamped;
  activeRemoteController.seek();
}

export function stopGoogleCastSession(): void {
  try {
    const win = window as CastGlobalWindow;
    const ctx = win.cast?.framework?.CastContext?.getInstance();
    ctx?.endCurrentSession(true);
  } catch {
    // noop
  }
  activeRemotePlayer = null;
  activeRemoteController = null;
}

export async function promptBrowserRemotePlayback(
  videoEl: HTMLVideoElement | null,
): Promise<{ ok: true; provider: 'remote-playback' | 'airplay' } | { ok: false; error: string }> {
  if (!videoEl) {
    return { ok: false, error: 'Player de vídeo não está pronto ainda.' };
  }
  const vAny = videoEl as unknown as {
    remote?: { prompt?: () => Promise<void> };
    webkitShowPlaybackTargetPicker?: () => void;
  };
  if (typeof vAny.webkitShowPlaybackTargetPicker === 'function') {
    try {
      vAny.webkitShowPlaybackTargetPicker();
      return { ok: true, provider: 'airplay' };
    } catch {
      return { ok: false, error: 'AirPlay indisponível neste dispositivo.' };
    }
  }
  if (vAny.remote && typeof vAny.remote.prompt === 'function') {
    try {
      await vAny.remote.prompt();
      return { ok: true, provider: 'remote-playback' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/abort|cancel|dismiss/i.test(msg)) {
        return { ok: false, error: 'Seleção de dispositivo cancelada.' };
      }
      return { ok: false, error: 'Nenhum dispositivo de transmissão compatível encontrado pelo navegador.' };
    }
  }
  return { ok: false, error: 'Este navegador não suporta transmissão direta pelo vídeo.' };
}
