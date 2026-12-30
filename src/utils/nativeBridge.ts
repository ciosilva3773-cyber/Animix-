interface AnimixNativeBridge {
  isNativeApp?: () => boolean;
  getSafeAreaInsetsJson?: () => string;
  setLandscapeMode?: (landscape: boolean) => void;
  downloadMedia?: (fileUrl: string, filename: string, title: string, mimeType: string) => boolean;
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

