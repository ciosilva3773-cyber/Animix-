import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { APP_RELEASE, compareSemver, type VersionCheckResponse } from '../data/appVersion';
import { installApkNative, type NativeUpdateStatus } from '../utils/nativeBridge';

const UPDATE_REPO_STORAGE_KEY = 'animix_update_github_repo_v1';
const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function normalizeGithubRepo(raw: string): string {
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

export function getSavedUpdateRepo(): string {
  try {
    return localStorage.getItem(UPDATE_REPO_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveUpdateRepo(repo: string): string {
  const normalized = normalizeGithubRepo(repo);
  try {
    if (normalized) {
      localStorage.setItem(UPDATE_REPO_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(UPDATE_REPO_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota
  }
  return normalized;
}

function parseVersionCodeFromText(body: string, version: string): number {
  const match = body.match(/versionCode[:\s=]+(\d+)/i) || body.match(/build[:\s#]+(\d+)/i);
  if (match?.[1]) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const clean = version
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const major = clean[0] ?? 1;
  const minor = clean[1] ?? 0;
  const patch = clean[2] ?? 0;
  return major * 10000 + minor * 100 + patch;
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
      error: 'Formato inválido. Use usuario/repositorio (ex.: seu-usuario/animix).',
    };
  }

  const ghResp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });

  if (ghResp.status === 404) {
    return {
      ...basePayload,
      error: 'Nenhuma release publicada ainda neste repositório (ou o repo é privado).',
    };
  }
  if (ghResp.status === 403) {
    return {
      ...basePayload,
      error: 'Limite de consultas da API do GitHub atingido. Tente novamente em alguns minutos.',
    };
  }
  if (!ghResp.ok) {
    return {
      ...basePayload,
      error: `GitHub Releases retornou HTTP ${ghResp.status}.`,
    };
  }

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
  const remoteCode = parseVersionCodeFromText(rel.body || '', remoteVer);
  const cmp = compareSemver(remoteVer, APP_RELEASE.version);
  const hasUpdate = cmp > 0 || (cmp === 0 && remoteCode > APP_RELEASE.versionCode);

  const parsedNotes = (rel.body || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\s]+/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .slice(0, 10);

  return {
    ...basePayload,
    remoteVersion: remoteVer,
    remoteVersionCode: remoteCode,
    hasUpdate,
    apkUrl: apkAsset?.browser_download_url ?? null,
    apkFileName: apkAsset?.name ?? null,
    apkSizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : null,
    releaseUrl: rel.html_url ?? `https://github.com/${repo}/releases`,
    publishedAt: rel.published_at ?? APP_RELEASE.releaseDate,
    notes: parsedNotes.length > 0 ? parsedNotes : APP_RELEASE.changelog,
  };
}

export function useAppUpdater() {
  const [webUpdateReady, setWebUpdateReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applyingWebUpdate, setApplyingWebUpdate] = useState(false);
  const [remoteInfo, setRemoteInfo] = useState<VersionCheckResponse | null>(null);
  const [savedRepo, setSavedRepo] = useState<string>(() => getSavedUpdateRepo());
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [installState, setInstallState] = useState<NativeUpdateStatus>({
    status: 'idle',
    progress: 0,
    message: '',
  });

  const swRegRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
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
  }, []);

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
    async (options?: { repo?: string; force?: boolean }): Promise<VersionCheckResponse | null> => {
      const targetRepo =
        options?.repo !== undefined ? saveUpdateRepo(options.repo) : getSavedUpdateRepo();
      if (options?.repo !== undefined) {
        setSavedRepo(targetRepo);
      }

      setChecking(true);
      try {
        if (swRegRef.current) {
          await swRegRef.current.update().catch(() => {});
        }

        const isNative = Capacitor.isNativePlatform();
        let payload: VersionCheckResponse | null = null;

        // No APK Android standalone, consulta o GitHub Releases diretamente (não há servidor Express local)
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
                  ? `Falha ao consultar GitHub Releases: ${err.message}`
                  : 'Sem conexão para consultar o GitHub Releases.',
            };
          }
        }

        // Na web (ou se não houve consulta direta), tenta API do servidor primeiro
        if (!payload && !isNative) {
          const qs = new URLSearchParams();
          if (targetRepo) qs.set('repo', targetRepo);
          if (options?.force) qs.set('force', '1');
          const suffix = qs.toString() ? `?${qs.toString()}` : '';

          try {
            const resp = await fetch(`/api/app/version${suffix}`, {
              cache: 'no-store',
              signal: AbortSignal.timeout(9000),
            });
            const ct = resp.headers.get('content-type') || '';
            if (resp.ok && ct.includes('application/json')) {
              payload = (await resp.json()) as VersionCheckResponse;
            }
          } catch {
            // fallback abaixo
          }
        }

        // Fallback direto para API pública do GitHub se houver repositório salvo e a rota /api falhou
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
            const remoteCode = staticJson.versionCode ?? APP_RELEASE.versionCode;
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
              hasUpdate:
                compareSemver(remoteVer, APP_RELEASE.version) > 0 ||
                remoteCode > APP_RELEASE.versionCode,
              apkUrl: staticJson.apkUrl ?? null,
              apkFileName: null,
              apkSizeBytes: null,
              releaseUrl: null,
              publishedAt: staticJson.releaseDate ?? APP_RELEASE.releaseDate,
              notes: staticJson.notes ?? APP_RELEASE.changelog,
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
    [],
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
      if (updateSwFnRef.current) {
        await updateSwFnRef.current(true);
      } else {
        window.location.reload();
      }
    } finally {
      setApplyingWebUpdate(false);
    }
  }, []);

  const installApkUpdate = useCallback((url: string) => {
    if (!url) return;
    if (Capacitor.isNativePlatform()) {
      setInstallState({
        status: 'downloading',
        progress: 0,
        message: 'Iniciando download do APK...',
      });
    }
    installApkNative(url);
  }, []);

  const hasApkUpdate = Boolean(remoteInfo?.hasUpdate);
  const hasAnyUpdate = webUpdateReady || hasApkUpdate;

  return {
    release: APP_RELEASE,
    isNativeAndroid: Capacitor.isNativePlatform(),
    webUpdateReady,
    offlineReady,
    checking,
    applyingWebUpdate,
    remoteInfo,
    savedRepo,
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
