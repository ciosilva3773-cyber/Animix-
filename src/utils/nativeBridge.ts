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

