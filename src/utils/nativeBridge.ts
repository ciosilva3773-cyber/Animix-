export interface AnimixDownloadProgressEvent {
  id: string;
  status: 'downloading' | 'paused' | 'completed' | 'failed';
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  localPath: string;
  playbackUrl: string;
  folderPath: string;
  error?: string;
}

interface AnimixNativeBridge {
  isNativeApp?: () => boolean;
  getSafeAreaInsetsJson?: () => string;
  setLandscapeMode?: (landscape: boolean) => void;
  downloadMedia?: (fileUrl: string, filename: string, title: string, mimeType: string) => boolean;
  hasStoragePermission?: () => boolean;
  requestStoragePermission?: () => void;
  getDownloadsDirPath?: () => string;
  getLocalPlaybackUrl?: (localPath: string) => string;
  startInAppDownload?: (id: string, fileUrl: string, filename: string, title: string, mimeType: string) => boolean;
  pauseInAppDownload?: (id: string) => void;
  cancelInAppDownload?: (id: string) => void;
  deleteInAppDownload?: (id: string, localPath: string) => boolean;
  downloadAndInstallApk?: (url: string) => void;
  openExternalBrowser?: (url: string) => boolean;
  openCastSettings?: () => boolean;
  castMediaIntent?: (url: string, title: string, mimeType: string) => boolean;
  consumePendingOAuthCallback?: () => string;
  hasNotificationPermission?: () => boolean;
  requestNotificationPermission?: () => void;
  showSystemNotification?: (notifKey: string, title: string, body: string, payloadJson: string) => boolean;
  consumePendingNotificationTap?: () => string;
  nativeOAuthHttpRequest?: (
    requestId: string,
    url: string,
    method: string,
    headersJson: string,
    body: string,
  ) => boolean;
}

declare global {
  interface Window {
    AnimixNative?: AnimixNativeBridge;
  }
}

export interface SafeAreaInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.AnimixNative?.isNativeApp?.()) return true;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function readNativeSafeAreaInsets(): SafeAreaInsets | null {
  if (typeof window === 'undefined') return null;
  const raw = window.AnimixNative?.getSafeAreaInsetsJson?.();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SafeAreaInsets>;
    return {
      top: Number(parsed.top) || 0,
      bottom: Number(parsed.bottom) || 0,
      left: Number(parsed.left) || 0,
      right: Number(parsed.right) || 0,
    };
  } catch {
    return null;
  }
}

export function syncNativeSafeAreaInsets(): void {
  if (typeof document === 'undefined') return;
  const insets = readNativeSafeAreaInsets();
  if (!insets) return;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--animix-safe-top', `${insets.top.toFixed(2)}px`);
  rootStyle.setProperty('--animix-safe-bottom', `${insets.bottom.toFixed(2)}px`);
  rootStyle.setProperty('--animix-safe-left', `${insets.left.toFixed(2)}px`);
  rootStyle.setProperty('--animix-safe-right', `${insets.right.toFixed(2)}px`);
}

let safeAreaInitialized = false;

export function initNativeSafeAreaSync(): void {
  if (typeof window === 'undefined') return;
  syncNativeSafeAreaInsets();
  if (safeAreaInitialized) return;
  safeAreaInitialized = true;

  window.addEventListener('animix-insets', syncNativeSafeAreaInsets);
  window.addEventListener('resize', syncNativeSafeAreaInsets);
  window.setTimeout(syncNativeSafeAreaInsets, 150);
  window.setTimeout(syncNativeSafeAreaInsets, 500);
}

export async function enterPlayerLandscape(fullscreenEl?: HTMLElement | null): Promise<void> {
  if (typeof window === 'undefined') return;

  if (window.AnimixNative?.setLandscapeMode) {
    try {
      window.AnimixNative.setLandscapeMode(true);
      syncNativeSafeAreaInsets();
      return;
    } catch {
      // continua para o fallback web
    }
  }

  try {
    if (!document.fullscreenElement && fullscreenEl?.requestFullscreen) {
      await fullscreenEl.requestFullscreen().catch(() => {});
    }
    const orientation = screen.orientation as unknown as {
      lock?: (mode: string) => Promise<void>;
    } | undefined;
    if (orientation?.lock) {
      await orientation.lock('landscape').catch(() => {});
    }
  } catch {
    // navegador pode bloquear sem gesto direto
  }
}

export function exitPlayerLandscape(): void {
  if (typeof window === 'undefined') return;

  if (window.AnimixNative?.setLandscapeMode) {
    try {
      window.AnimixNative.setLandscapeMode(false);
      syncNativeSafeAreaInsets();
    } catch {
      // ignora erro da ponte nativa
    }
  }

  try {
    const orientation = screen.orientation as unknown as { unlock?: () => void } | undefined;
    orientation?.unlock?.();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  } catch {
    // ignora erro ao sair da tela cheia
  }
}

export interface NativeUpdateStatus {
  status: 'idle' | 'downloading' | 'ready' | 'permission_required' | 'error';
  progress: number;
  message: string;
}

export function installApkNative(url: string): boolean {
  if (typeof window === 'undefined' || !url) return false;
  if (window.AnimixNative?.downloadAndInstallApk) {
    try {
      window.AnimixNative.downloadAndInstallApk(url);
      return true;
    } catch {
      // fallback para navegador
    }
  }
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.click();
  return false;
}

export function hasNativeStoragePermission(): boolean {
  if (typeof window === 'undefined') return false;
  if (!window.AnimixNative?.hasStoragePermission) return true;
  try {
    return Boolean(window.AnimixNative.hasStoragePermission());
  } catch {
    return false;
  }
}

export function requestNativeStoragePermission(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (!window.AnimixNative?.requestStoragePermission) return Promise.resolve(true);
  if (hasNativeStoragePermission()) return Promise.resolve(true);

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('animix-storage-permission', handler);
      resolve(hasNativeStoragePermission());
    }, 15000);
    const handler = (ev: Event) => {
      window.clearTimeout(timer);
      window.removeEventListener('animix-storage-permission', handler);
      const detail = (ev as CustomEvent<{ granted?: boolean }>).detail;
      resolve(Boolean(detail?.granted));
    };
    window.addEventListener('animix-storage-permission', handler);
    try {
      window.AnimixNative?.requestStoragePermission?.();
    } catch {
      window.clearTimeout(timer);
      window.removeEventListener('animix-storage-permission', handler);
      resolve(false);
    }
  });
}

export function getNativeDownloadsDirPath(): string | null {
  if (typeof window === 'undefined' || !window.AnimixNative?.getDownloadsDirPath) return null;
  try {
    const path = window.AnimixNative.getDownloadsDirPath();
    return path || null;
  } catch {
    return null;
  }
}

export function getNativeLocalPlaybackUrl(localPath?: string): string | null {
  if (typeof window === 'undefined' || !localPath || !window.AnimixNative?.getLocalPlaybackUrl) {
    return null;
  }
  try {
    const url = window.AnimixNative.getLocalPlaybackUrl(localPath);
    return url || null;
  } catch {
    return null;
  }
}

export function onNativeDownloadProgress(
  listener: (event: AnimixDownloadProgressEvent) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<AnimixDownloadProgressEvent>).detail;
    if (detail && detail.id) {
      listener(detail);
    }
  };
  window.addEventListener('animix-download-progress', handler);
  return () => window.removeEventListener('animix-download-progress', handler);
}

export function openExternalBrowserNative(url: string): boolean {
  if (typeof window === 'undefined' || !url) return false;
  if (window.AnimixNative?.openExternalBrowser) {
    try {
      return Boolean(window.AnimixNative.openExternalBrowser(url));
    } catch {
      return false;
    }
  }
  return false;
}

export function openCastSettingsNative(): boolean {
  if (typeof window === 'undefined' || !window.AnimixNative?.openCastSettings) return false;
  try {
    return Boolean(window.AnimixNative.openCastSettings());
  } catch {
    return false;
  }
}

export function castMediaIntentNative(url: string, title: string, mimeType: string): boolean {
  if (typeof window === 'undefined' || !url || !window.AnimixNative?.castMediaIntent) return false;
  try {
    return Boolean(window.AnimixNative.castMediaIntent(url, title, mimeType));
  } catch {
    return false;
  }
}

export function consumePendingOAuthCallback(): string | null {
  if (typeof window === 'undefined' || !window.AnimixNative?.consumePendingOAuthCallback) {
    return null;
  }
  try {
    const url = window.AnimixNative.consumePendingOAuthCallback();
    return url ? url : null;
  } catch {
    return null;
  }
}

export function onNativeOAuthCallback(listener: (callbackUrl: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<{ url?: string }>).detail;
    if (detail?.url) {
      listener(detail.url);
    }
  };
  window.addEventListener('animix-oauth-callback', handler);
  return () => window.removeEventListener('animix-oauth-callback', handler);
}

export interface NativeHttpResult {
  ok: boolean;
  status: number;
  body: string;
  error?: string;
}

export function nativeMalOAuthRequest(options: {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  headers?: Record<string, string>;
  body?: string;
}): Promise<NativeHttpResult> {
  if (typeof window === 'undefined' || !window.AnimixNative?.nativeOAuthHttpRequest) {
    return Promise.reject(new Error('Ponte nativa indisponível neste dispositivo.'));
  }
  const requestId = `mal_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('animix-native-http', handler);
      reject(new Error('Tempo esgotado ao contactar o MyAnimeList.'));
    }, 18000);

    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        requestId?: string;
        ok?: boolean;
        status?: number;
        body?: string;
        error?: string;
      }>).detail;
      if (!detail || detail.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener('animix-native-http', handler);
      resolve({
        ok: Boolean(detail.ok),
        status: Number(detail.status) || 0,
        body: detail.body || '',
        error: detail.error || undefined,
      });
    };

    window.addEventListener('animix-native-http', handler);
    try {
      const started = window.AnimixNative?.nativeOAuthHttpRequest?.(
        requestId,
        options.url,
        options.method,
        JSON.stringify(options.headers || {}),
        options.body || '',
      );
      if (!started) {
        window.clearTimeout(timer);
        window.removeEventListener('animix-native-http', handler);
        reject(new Error('Não foi possível iniciar a requisição nativa.'));
      }
    } catch (err) {
      window.clearTimeout(timer);
      window.removeEventListener('animix-native-http', handler);
      reject(err instanceof Error ? err : new Error('Falha na ponte nativa.'));
    }
  });
}

export type SystemNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function getSystemNotificationPermission(): SystemNotificationPermission {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.AnimixNative?.hasNotificationPermission) {
    try {
      return window.AnimixNative.hasNotificationPermission() ? 'granted' : 'default';
    } catch {
      return 'denied';
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'default';
}

export async function requestSystemNotificationPermission(): Promise<SystemNotificationPermission> {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.AnimixNative?.requestNotificationPermission) {
    const current = getSystemNotificationPermission();
    if (current === 'granted') return 'granted';
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener('animix-notification-permission', handler);
        resolve(getSystemNotificationPermission());
      }, 15000);
      const handler = (ev: Event) => {
        window.clearTimeout(timer);
        window.removeEventListener('animix-notification-permission', handler);
        const detail = (ev as CustomEvent<{ granted?: boolean }>).detail;
        resolve(detail?.granted ? 'granted' : getSystemNotificationPermission());
      };
      window.addEventListener('animix-notification-permission', handler);
      try {
        window.AnimixNative?.requestNotificationPermission?.();
      } catch {
        window.clearTimeout(timer);
        window.removeEventListener('animix-notification-permission', handler);
        resolve('denied');
      }
    });
  }

  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    const res = await Notification.requestPermission();
    return res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'default';
  } catch {
    return 'denied';
  }
}

export async function showSystemNotification(options: {
  key: string;
  title: string;
  body: string;
  icon?: string;
  payloadJson?: string;
  onClick?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  if (window.AnimixNative?.showSystemNotification) {
    try {
      return Boolean(
        window.AnimixNative.showSystemNotification(
          options.key,
          options.title,
          options.body,
          options.payloadJson || '',
        ),
      );
    } catch {
      return false;
    }
  }

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(options.title, {
          body: options.body,
          icon: options.icon || '/assets/brand/animix-icon-192.png',
          tag: options.key,
          data: options.payloadJson || null,
        });
        return true;
      }
    }

    const n = new Notification(options.title, {
      body: options.body,
      icon: options.icon || '/assets/brand/animix-icon-192.png',
      tag: options.key,
    });
    if (options.onClick) {
      n.onclick = () => {
        try {
          window.focus();
        } catch {
          // noop
        }
        options.onClick?.();
        n.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function consumePendingNotificationTap(): string | null {
  if (typeof window === 'undefined' || !window.AnimixNative?.consumePendingNotificationTap) {
    return null;
  }
  try {
    const payload = window.AnimixNative.consumePendingNotificationTap();
    return payload ? payload : null;
  } catch {
    return null;
  }
}

export function onNativeNotificationTap(listener: (payloadJson: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<{ payload?: string }>).detail;
    if (detail?.payload) {
      listener(detail.payload);
    }
  };
  window.addEventListener('animix-notification-tap', handler);
  return () => window.removeEventListener('animix-notification-tap', handler);
}


