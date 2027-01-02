import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import {
  APP_RELEASE,
  compareSemver,
  getBundledGithubRepo,
  isRemoteReleaseNewer,
  parseExplicitVersionCode,
  parseReleaseNotes,
  resolveRemoteVersionCode,
  type VersionCheckResponse,
} from '../data/appVersion';
import { installApkNative, type NativeUpdateStatus } from '../utils/nativeBridge';
import { createTimeoutSignal } from '../services/translatePt';

const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function normalizeGithubRepo(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = trimmed.split('/');
  if (parts.length >= 2) {
    return `${parts[0]}/${parts[1]}`;
  }
  return trimmed;
}

async function fetchGithubLatestReleaseDirect(repo: string): Promise<VersionCheckResponse> {
  const basePayload: VersionCheckResponse = {
    checkedAt: Date.now(),
    currentVersion: APP_RELEASE.version,
    currentVersionCode: APP_RELEASE.versionCode,
    appId: APP_RELEASE.appId,
    channel: APP_RELEASE.channel,
    source: 'github',
    githubRepo: repo,
    remoteVersion: APP_RELEASE.version,
    remoteVersionCode: APP_RELEASE.versionCode,
    hasUpdate: false,
    apkUrl: null,
    apkFileName: null,
    apkSizeBytes: null,
    releaseUrl: `https://github.com/${repo}/releases`,
    publishedAt: APP_RELEASE.releaseDate,
    notes: APP_RELEASE.changelog,
  };

  if (!GITHUB_REPO_RE.test(repo)) {
    return {
      ...basePayload,
      error: 'Canal de atualizações inválido neste build.',
    };
  }

  try {
    const ghResp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
      signal: createTimeoutSignal(9000),
    });

    if (ghResp.ok) {
      const rel = (await ghResp.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string;
        body?: string;
        assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
      };

      const remoteVer = (rel.tag_name || APP_RELEASE.version).replace(/^v/i, '');
      const apkAsset = (rel.assets ?? []).find((a) =>
        (a.name || '').toLowerCase().endsWith('.apk'),
      );
      const fallbackApkUrl = `https://github.com/${repo}/releases/download/v${remoteVer}/Animix-v${remoteVer}.apk`;
      const explicitRemoteCode = parseExplicitVersionCode(rel.body || '');
      const remoteCode = resolveRemoteVersionCode(remoteVer, explicitRemoteCode);
      const hasUpdate = isRemoteReleaseNewer(remoteVer, explicitRemoteCode);
      const isRemoteOlderOrEqual = compareSemver(remoteVer, APP_RELEASE.version) <= 0;

      return {
        ...basePayload,
        remoteVersion: hasUpdate ? remoteVer : APP_RELEASE.version,
        remoteVersionCode: hasUpdate ? remoteCode : APP_RELEASE.versionCode,
        hasUpdate,
        apkUrl: hasUpdate
          ? apkAsset?.browser_download_url ?? fallbackApkUrl
          : `https://github.com/${repo}/releases/download/v${APP_RELEASE.version}/Animix-v${APP_RELEASE.version}.apk`,
        apkFileName: hasUpdate
          ? apkAsset?.name ?? `Animix-v${remoteVer}.apk`
          : `Animix-v${APP_RELEASE.version}.apk`,
        apkSizeBytes: hasUpdate && typeof apkAsset?.size === 'number' ? apkAsset.size : null,
        releaseUrl: rel.html_url ?? `https://github.com/${repo}/releases`,
        publishedAt: rel.published_at ?? APP_RELEASE.releaseDate,
        notes: hasUpdate ? parseReleaseNotes(rel.body || '', APP_RELEASE.changelog) : APP_RELEASE.changelog,
      };
    }
  } catch {
    // Continua para o fallback de raw manifest caso a API pública falhe ou limite conexões
  }

  // Fallback para raw manifest no GitHub (sem restrições de limite de taxa ou cabeçalhos especiais)
  try {
    const rawManifestUrl = `https://raw.githubusercontent.com/${repo}/main/public/version.json`;
    const rawResp = await fetch(rawManifestUrl, {
      cache: 'no-store',
      signal: createTimeoutSignal(8000),
    });
    if (rawResp.ok) {
      const staticJson = (await rawResp.json()) as {
        version?: string;
        versionCode?: number;
        apkUrl?: string | null;
        notes?: string[];
        releaseDate?: string;
      };
      const remoteVer = (staticJson.version || APP_RELEASE.version).replace(/^v/i, '');
      const explicitRemoteCode =
        typeof staticJson.versionCode === 'number' && Number.isFinite(staticJson.versionCode)
          ? staticJson.versionCode
          : null;
      const remoteCode = resolveRemoteVersionCode(remoteVer, explicitRemoteCode);
      const hasUpdate = isRemoteReleaseNewer(remoteVer, explicitRemoteCode);
      const fallbackApkUrl =
        staticJson.apkUrl ||
        `https://github.com/${repo}/releases/download/v${remoteVer}/Animix-v${remoteVer}.apk`;

      return {
        ...basePayload,
        remoteVersion: hasUpdate ? remoteVer : APP_RELEASE.version,
        remoteVersionCode: hasUpdate ? remoteCode : APP_RELEASE.versionCode,
        hasUpdate,
        apkUrl: hasUpdate
          ? fallbackApkUrl
          : `https://github.com/${repo}/releases/download/v${APP_RELEASE.version}/Animix-v${APP_RELEASE.version}.apk`,
        apkFileName: hasUpdate ? `Animix-v${remoteVer}.apk` : `Animix-v${APP_RELEASE.version}.apk`,
        apkSizeBytes: null,
        releaseUrl: `https://github.com/${repo}/releases/latest`,
        publishedAt: staticJson.releaseDate ?? APP_RELEASE.releaseDate,
        notes:
          hasUpdate && Array.isArray(staticJson.notes) && staticJson.notes.length > 0
            ? staticJson.notes
            : APP_RELEASE.changelog,
      };
    }
  } catch {
    // ignora e cai no fallback local
  }

  return {
    ...basePayload,
    error: 'Não foi possível contatar o servidor de atualizações no momento. Verifique sua conexão.',
  };
}

export function useAppUpdater() {
  const [webUpdateReady, setWebUpdateReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applyingWebUpdate, setApplyingWebUpdate] = useState(false);
  const [remoteInfo, setRemoteInfo] = useState<VersionCheckResponse | null>(null);
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [installState, setInstallState] = useState<NativeUpdateStatus>({
    status: 'idle',
    progress: 0,
    message: '',
  });

  const isNativeAndroid =
    Capacitor.isNativePlatform() ||
    Boolean(
      typeof window !== 'undefined' &&
        (window as { AnimixNative?: { isNativeApp?: () => boolean } }).AnimixNative?.isNativeApp?.(),
    );

  const bundledRepo = normalizeGithubRepo(getBundledGithubRepo());
  const swRegRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const shouldDisableSw = isNativeAndroid || import.meta.env.DEV;
    if (shouldDisableSw) {
      setWebUpdateReady(false);
      // No APK nativo e no preview de dev, remove qualquer SW antigo (ex.: dev-sw.js ou v1.0.3) que cause tela branca ou aviso falso
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => {
            regs.forEach((reg) => {
              void reg.unregister();
            });
          })
          .catch(() => {});
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        window.caches
          .keys()
          .then((keys) => {
            keys
              .filter((k) => /workbox|vite-pwa|precache/i.test(k))
              .forEach((k) => {
                void window.caches.delete(k);
              });
          })
          .catch(() => {});
      }
      return;
    }

    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setWebUpdateReady(true);
          setDismissedBanner(false);
        },
        onOfflineReady() {
          setOfflineReady(true);
        },
        onRegisteredSW(_swUrl, registration) {
          swRegRef.current = registration;
        },
      });
      updateSwFnRef.current = updateSW;
    } catch {
      // ignore SW registration failure in unsupported embedded contexts
    }
  }, [isNativeAndroid]);

  // Escuta progresso e erros do instalador nativo Android
  useEffect(() => {
    const onNativeStatus = (event: Event) => {
      const detail = (event as CustomEvent<Partial<NativeUpdateStatus>>).detail;
      if (!detail || !detail.status) return;
      setInstallState({
        status: detail.status,
        progress: typeof detail.progress === 'number' ? detail.progress : 0,
        message: typeof detail.message === 'string' ? detail.message : '',
      });
    };
    window.addEventListener('animix-update-status', onNativeStatus);
    return () => window.removeEventListener('animix-update-status', onNativeStatus);
  }, []);

  const checkForUpdates = useCallback(
    async (options?: { force?: boolean }): Promise<VersionCheckResponse | null> => {
      const targetRepo = normalizeGithubRepo(getBundledGithubRepo());

      setChecking(true);
      try {
        if (!isNativeAndroid && swRegRef.current) {
          await swRegRef.current.update().catch(() => {});
        }

        const isNative = isNativeAndroid;
        let payload: VersionCheckResponse | null = null;

        // No APK Android compilado via GitHub Actions, o repositório já vem embutido automaticamente
        if (isNative && targetRepo) {
          try {
            payload = await fetchGithubLatestReleaseDirect(targetRepo);
          } catch (err) {
            payload = {
              checkedAt: Date.now(),
              currentVersion: APP_RELEASE.version,
              currentVersionCode: APP_RELEASE.versionCode,
              appId: APP_RELEASE.appId,
              channel: APP_RELEASE.channel,
              source: 'github',
              githubRepo: targetRepo,
              remoteVersion: APP_RELEASE.version,
              remoteVersionCode: APP_RELEASE.versionCode,
              hasUpdate: false,
              apkUrl: null,
              apkFileName: null,
              apkSizeBytes: null,
              releaseUrl: `https://github.com/${targetRepo}/releases`,
              publishedAt: APP_RELEASE.releaseDate,
              notes: APP_RELEASE.changelog,
              error:
                err instanceof Error
                  ? `Falha ao consultar atualizações: ${err.message}`
                  : 'Sem conexão para verificar atualizações.',
            };
          }
        }

        // Na web, tenta API do servidor primeiro (lê ANIMIX_GITHUB_REPO do servidor se existir)
        if (!payload && !isNative) {
          const qs = new URLSearchParams();
          if (targetRepo) qs.set('repo', targetRepo);
          if (options?.force) qs.set('force', '1');
          const suffix = qs.toString() ? `?${qs.toString()}` : '';

          try {
            const resp = await fetch(`/api/app/version${suffix}`, {
              cache: 'no-store',
              signal: createTimeoutSignal(9000),
            });
            const ct = resp.headers.get('content-type') || '';
            if (resp.ok && ct.includes('application/json')) {
              payload = (await resp.json()) as VersionCheckResponse;
            }
          } catch {
            // fallback abaixo
          }
        }

        // Fallback direto para API pública do GitHub se o repositório estiver embutido
        if (!payload && targetRepo) {
          try {
            payload = await fetchGithubLatestReleaseDirect(targetRepo);
          } catch {
            // fallback final para version.json local
          }
        }

        if (!payload) {
          const fallbackResp = await fetch('/version.json', { cache: 'no-store' });
          if (fallbackResp.ok) {
            const staticJson = (await fallbackResp.json()) as {
              version?: string;
              versionCode?: number;
              apkUrl?: string | null;
              notes?: string[];
              releaseDate?: string;
            };
            const remoteVer = (staticJson.version || APP_RELEASE.version).replace(/^v/i, '');
            const explicitRemoteCode =
              typeof staticJson.versionCode === 'number' &&
              Number.isFinite(staticJson.versionCode)
                ? staticJson.versionCode
                : null;
            const remoteCode = resolveRemoteVersionCode(remoteVer, explicitRemoteCode);
            payload = {
              checkedAt: Date.now(),
              currentVersion: APP_RELEASE.version,
              currentVersionCode: APP_RELEASE.versionCode,
              appId: APP_RELEASE.appId,
              channel: APP_RELEASE.channel,
              source: 'local',
              githubRepo: targetRepo || null,
              remoteVersion: remoteVer,
              remoteVersionCode: remoteCode,
              hasUpdate: isRemoteReleaseNewer(remoteVer, explicitRemoteCode),
              apkUrl: staticJson.apkUrl ?? null,
              apkFileName: null,
              apkSizeBytes: null,
              releaseUrl: null,
              publishedAt: staticJson.releaseDate ?? APP_RELEASE.releaseDate,
              notes:
                Array.isArray(staticJson.notes) && staticJson.notes.length > 0
                  ? staticJson.notes
                  : APP_RELEASE.changelog,
            };
          }
        }

        if (payload) {
          setRemoteInfo(payload);
          if (payload.hasUpdate) {
            setDismissedBanner(false);
          }
        }
        return payload;
      } catch {
        return null;
      } finally {
        setChecking(false);
      }
    },
    [isNativeAndroid],
  );

  // Verificação silenciosa automática ao iniciar o app
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkForUpdates();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [checkForUpdates]);

  const applyWebUpdate = useCallback(async () => {
    setApplyingWebUpdate(true);
    try {
      if (!isNativeAndroid && updateSwFnRef.current) {
        await updateSwFnRef.current(true);
      } else {
        window.location.reload();
      }
    } finally {
      setApplyingWebUpdate(false);
    }
  }, [isNativeAndroid]);

  const installApkUpdate = useCallback((url: string) => {
    if (!url) return;
    if (isNativeAndroid) {
      setInstallState({
        status: 'downloading',
        progress: 0,
        message: 'Iniciando download do APK...',
      });
    }
    installApkNative(url);
  }, [isNativeAndroid]);

  const effectiveWebUpdateReady = !isNativeAndroid && webUpdateReady;
  const hasApkUpdate = Boolean(remoteInfo?.hasUpdate);
  const hasAnyUpdate = effectiveWebUpdateReady || hasApkUpdate;

  return {
    release: APP_RELEASE,
    isNativeAndroid,
    webUpdateReady: effectiveWebUpdateReady,
    offlineReady,
    checking,
    applyingWebUpdate,
    remoteInfo,
    bundledRepo,
    hasApkUpdate,
    hasAnyUpdate,
    dismissedBanner,
    installState,
    dismissBanner: () => setDismissedBanner(true),
    checkForUpdates,
    applyWebUpdate,
    installApkUpdate,
  };
}
