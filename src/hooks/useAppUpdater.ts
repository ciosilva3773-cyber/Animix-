import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { APP_RELEASE, compareSemver, type VersionCheckResponse } from '../data/appVersion';

const UPDATE_REPO_STORAGE_KEY = 'animix_update_github_repo_v1';

export function getSavedUpdateRepo(): string {
  try {
    return localStorage.getItem(UPDATE_REPO_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveUpdateRepo(repo: string): string {
  const trimmed = repo.trim();
  try {
    if (trimmed) {
      localStorage.setItem(UPDATE_REPO_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(UPDATE_REPO_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota
  }
  return trimmed;
}

export function useAppUpdater() {
  const [webUpdateReady, setWebUpdateReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applyingWebUpdate, setApplyingWebUpdate] = useState(false);
  const [remoteInfo, setRemoteInfo] = useState<VersionCheckResponse | null>(null);
  const [savedRepo, setSavedRepo] = useState<string>(() => getSavedUpdateRepo());
  const [dismissedBanner, setDismissedBanner] = useState(false);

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

        const qs = new URLSearchParams();
        if (targetRepo) qs.set('repo', targetRepo);
        if (options?.force) qs.set('force', '1');
        const suffix = qs.toString() ? `?${qs.toString()}` : '';

        let payload: VersionCheckResponse | null = null;
        try {
          const resp = await fetch(`/api/app/version${suffix}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(9000),
          });
          if (resp.ok) {
            payload = (await resp.json()) as VersionCheckResponse;
          }
        } catch {
          // fallback para version.json estático (útil no APK offline)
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
    dismissBanner: () => setDismissedBanner(true),
    checkForUpdates,
    applyWebUpdate,
  };
}
