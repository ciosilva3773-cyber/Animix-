import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppNotificationItem, CalendarEntry, LibraryItem } from '../types/nuvio';
import type { VersionCheckResponse } from '../data/appVersion';
import { fetchLatestAiredForWatching } from '../services/xperienceAnime';
import {
  appendAndDeduplicateNotifications,
  type CalendarSnapshotEntry,
  evaluateAppUpdateNotification,
  evaluateCalendarReleases,
  evaluateWatchingNewEpisodes,
  mergeCalendarSnapshots,
} from '../utils/notifications';
import {
  consumePendingNotificationTap,
  getSystemNotificationPermission,
  onNativeNotificationTap,
  requestSystemNotificationPermission,
  showSystemNotification,
  type SystemNotificationPermission,
} from '../utils/nativeBridge';

const STORAGE_ITEMS_PREFIX = 'animix_notifications_items_v1:';
const STORAGE_KEYS_PREFIX = 'animix_notifications_seen_keys_v1:';
const STORAGE_BASELINE_PREFIX = 'animix_notifications_watch_baseline_v1:';
const STORAGE_SNAPSHOTS_PREFIX = 'animix_notifications_cal_snapshots_v1:';
const MAX_SEEN_KEYS = 300;

function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignora quota excedida
  }
}

interface UseNotificationsOptions {
  profileId: number;
  calendar: CalendarEntry[];
  library: LibraryItem[];
  episodeNotificationsEnabled: boolean;
  updater: {
    release: { version: string };
    hasApkUpdate: boolean;
    webUpdateReady: boolean;
    remoteInfo: VersionCheckResponse | null;
  };
  onNotificationTarget?: (target: AppNotificationItem['target']) => void;
}

export function useNotifications({
  profileId,
  calendar,
  library,
  episodeNotificationsEnabled,
  updater,
  onNotificationTarget,
}: UseNotificationsOptions) {
  const [notifications, setNotifications] = useState<AppNotificationItem[]>(() =>
    readStorageJson<AppNotificationItem[]>(`${STORAGE_ITEMS_PREFIX}${profileId}`, []),
  );
  const [systemPermission, setSystemPermission] = useState<SystemNotificationPermission>(() =>
    getSystemNotificationPermission(),
  );

  const seenKeysRef = useRef<string[]>(
    readStorageJson<string[]>(`${STORAGE_KEYS_PREFIX}${profileId}`, []),
  );
  const baselineRef = useRef<Record<string, number>>(
    readStorageJson<Record<string, number>>(`${STORAGE_BASELINE_PREFIX}${profileId}`, {}),
  );
  const snapshotsRef = useRef<Record<string, CalendarSnapshotEntry>>(
    readStorageJson<Record<string, CalendarSnapshotEntry>>(
      `${STORAGE_SNAPSHOTS_PREFIX}${profileId}`,
      {},
    ),
  );
  const onTargetRef = useRef(onNotificationTarget);
  onTargetRef.current = onNotificationTarget;

  // Recarrega estado isolado quando o usuário troca de perfil
  useEffect(() => {
    setNotifications(
      readStorageJson<AppNotificationItem[]>(`${STORAGE_ITEMS_PREFIX}${profileId}`, []),
    );
    seenKeysRef.current = readStorageJson<string[]>(`${STORAGE_KEYS_PREFIX}${profileId}`, []);
    baselineRef.current = readStorageJson<Record<string, number>>(
      `${STORAGE_BASELINE_PREFIX}${profileId}`,
      {},
    );
    snapshotsRef.current = readStorageJson<Record<string, CalendarSnapshotEntry>>(
      `${STORAGE_SNAPSHOTS_PREFIX}${profileId}`,
      {},
    );
  }, [profileId]);

  const dispatchBatch = useCallback(
    (incoming: AppNotificationItem[], allowEpisodes: boolean) => {
      if (incoming.length === 0) return;
      const seenSet = new Set(seenKeysRef.current);
      const fresh = incoming.filter((item) => {
        if (seenSet.has(item.key)) return false;
        if (item.kind !== 'app_update' && !allowEpisodes) return false;
        return true;
      });
      if (fresh.length === 0) return;

      const updatedSeen = [...seenKeysRef.current, ...fresh.map((f) => f.key)].slice(
        -MAX_SEEN_KEYS,
      );
      seenKeysRef.current = updatedSeen;
      writeStorageJson(`${STORAGE_KEYS_PREFIX}${profileId}`, updatedSeen);

      setNotifications((prev) => {
        const next = appendAndDeduplicateNotifications(prev, fresh);
        writeStorageJson(`${STORAGE_ITEMS_PREFIX}${profileId}`, next);
        return next;
      });

      const currentPerm = getSystemNotificationPermission();
      setSystemPermission(currentPerm);
      if (currentPerm === 'granted') {
        fresh.slice(0, 3).forEach((item) => {
          void showSystemNotification({
            key: item.key,
            title: item.title,
            body: item.body,
            icon: item.image,
            payloadJson: JSON.stringify(item.target),
            onClick: () => onTargetRef.current?.(item.target),
          });
        });
      }
    },
    [profileId],
  );

  // Monitoramento de atualizações disponíveis do app e APK
  useEffect(() => {
    const seenSet = new Set(seenKeysRef.current);
    const updateNotif = evaluateAppUpdateNotification({
      hasApkUpdate: updater.hasApkUpdate,
      webUpdateReady: updater.webUpdateReady,
      currentVersion: updater.release.version,
      remoteVersion: updater.remoteInfo?.remoteVersion,
      notifiedKeys: seenSet,
      nowMs: Date.now(),
    });
    if (updateNotif) {
      dispatchBatch([updateNotif], episodeNotificationsEnabled);
    }
  }, [
    updater.hasApkUpdate,
    updater.webUpdateReady,
    updater.release.version,
    updater.remoteInfo?.remoteVersion,
    episodeNotificationsEnabled,
    dispatchBatch,
  ]);

  // Monitoramento de episódios lançados do calendário (imediato e periódico a cada 60s)
  const checkCalendarNow = useCallback(() => {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const nextSnapshots = mergeCalendarSnapshots(snapshotsRef.current, calendar, nowSec);
    snapshotsRef.current = nextSnapshots;
    writeStorageJson(`${STORAGE_SNAPSHOTS_PREFIX}${profileId}`, nextSnapshots);

    if (!episodeNotificationsEnabled) return;
    const seenSet = new Set(seenKeysRef.current);
    const releases = evaluateCalendarReleases(nextSnapshots, seenSet, nowMs);
    if (releases.length > 0) {
      dispatchBatch(releases, episodeNotificationsEnabled);
    }
  }, [calendar, episodeNotificationsEnabled, profileId, dispatchBatch]);

  useEffect(() => {
    checkCalendarNow();
    const timer = window.setInterval(checkCalendarNow, 60_000);
    return () => window.clearInterval(timer);
  }, [checkCalendarNow]);

  // Monitoramento de novos episódios da lista Assistindo
  const watchingItems = useMemo(
    () => library.filter((item) => item.status === 'watching'),
    [library],
  );

  const checkWatchingNow = useCallback(async () => {
    if (!episodeNotificationsEnabled || watchingItems.length === 0) return;
    try {
      const latest = await fetchLatestAiredForWatching(watchingItems);
      if (latest.length === 0) return;
      const seenSet = new Set(seenKeysRef.current);
      const { notifications: newEps, nextBaseline } = evaluateWatchingNewEpisodes(
        latest,
        baselineRef.current,
        seenSet,
        Date.now(),
      );
      baselineRef.current = nextBaseline;
      writeStorageJson(`${STORAGE_BASELINE_PREFIX}${profileId}`, nextBaseline);
      if (newEps.length > 0) {
        dispatchBatch(newEps, episodeNotificationsEnabled);
      }
    } catch {
      // ignora erro transitório de rede
    }
  }, [episodeNotificationsEnabled, watchingItems, profileId, dispatchBatch]);

  useEffect(() => {
    if (!episodeNotificationsEnabled || watchingItems.length === 0) return;
    const initialTimer = window.setTimeout(() => {
      void checkWatchingNow();
    }, 3200);
    const interval = window.setInterval(() => {
      void checkWatchingNow();
    }, 10 * 60_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [episodeNotificationsEnabled, watchingItems, checkWatchingNow]);

  // Escuta cliques em notificações nativas Android (em aberto ou cold-start)
  useEffect(() => {
    const handlePayload = (rawPayload: string) => {
      try {
        const target = JSON.parse(rawPayload) as AppNotificationItem['target'];
        if (target && target.action) {
          onTargetRef.current?.(target);
        }
      } catch {
        // ignora payload inválido
      }
    };

    const pending = consumePendingNotificationTap();
    if (pending) {
      handlePayload(pending);
    }
    return onNativeNotificationTap(handlePayload);
  }, []);

  const requestSystemPermission = useCallback(async () => {
    const perm = await requestSystemNotificationPermission();
    setSystemPermission(perm);
    return perm;
  }, []);

  const refreshSystemPermission = useCallback(() => {
    setSystemPermission(getSystemNotificationPermission());
  }, []);

  const markAsRead = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((item) => (item.id === id ? { ...item, read: true } : item));
        writeStorageJson(`${STORAGE_ITEMS_PREFIX}${profileId}`, next);
        return next;
      });
    },
    [profileId],
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((item) => (item.read ? item : { ...item, read: true }));
      writeStorageJson(`${STORAGE_ITEMS_PREFIX}${profileId}`, next);
      return next;
    });
  }, [profileId]);

  const clearReadNotifications = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.filter((item) => !item.read);
      writeStorageJson(`${STORAGE_ITEMS_PREFIX}${profileId}`, next);
      return next;
    });
  }, [profileId]);

  const removeNotification = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.filter((item) => item.id !== id);
        writeStorageJson(`${STORAGE_ITEMS_PREFIX}${profileId}`, next);
        return next;
      });
    },
    [profileId],
  );

  const unreadCount = useMemo(
    () => notifications.reduce((acc, item) => acc + (item.read ? 0 : 1), 0),
    [notifications],
  );

  return {
    notifications,
    unreadCount,
    systemPermission,
    requestSystemPermission,
    refreshSystemPermission,
    markAsRead,
    markAllAsRead,
    clearReadNotifications,
    removeNotification,
    checkNow: () => {
      checkCalendarNow();
      void checkWatchingNow();
    },
  };
}
