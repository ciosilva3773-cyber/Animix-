import type { AppNotificationItem, CalendarEntry } from '../types/nuvio';
import type { WatchingLatestAiredInfo } from '../services/xperienceAnime';

export interface CalendarSnapshotEntry {
  id: string;
  metaId: string;
  type: CalendarEntry['type'];
  seriesName: string;
  seasonNumber: number;
  episodeNumber: number;
  airingAt: number;
  poster?: string;
  background?: string;
  watched: boolean;
}

const MAX_NOTIFICATIONS = 60;
const CALENDAR_RELEASE_WINDOW_SEC = 72 * 3600;
const WATCHING_RECENT_WINDOW_SEC = 24 * 3600;
const SNAPSHOT_RETENTION_SEC = 7 * 24 * 3600;

export function mergeCalendarSnapshots(
  existing: Record<string, CalendarSnapshotEntry>,
  calendar: CalendarEntry[],
  nowSec: number,
): Record<string, CalendarSnapshotEntry> {
  const next: Record<string, CalendarSnapshotEntry> = {};

  for (const [key, snap] of Object.entries(existing)) {
    if (snap && snap.airingAt > 0 && nowSec - snap.airingAt <= SNAPSHOT_RETENTION_SEC) {
      next[key] = snap;
    }
  }

  for (const entry of calendar) {
    if (!entry.airingAt || entry.airingAt <= 0) continue;
    const key = `${entry.metaId}:${entry.episodeNumber}`;
    next[key] = {
      id: entry.id,
      metaId: entry.metaId,
      type: entry.type,
      seriesName: entry.seriesName,
      seasonNumber: entry.seasonNumber || 1,
      episodeNumber: entry.episodeNumber,
      airingAt: entry.airingAt,
      poster: entry.poster,
      background: entry.background,
      watched: Boolean(entry.watched),
    };
  }

  return next;
}

export function evaluateCalendarReleases(
  snapshots: Record<string, CalendarSnapshotEntry>,
  notifiedKeys: Set<string>,
  nowMs: number,
): AppNotificationItem[] {
  const nowSec = Math.floor(nowMs / 1000);
  const created: AppNotificationItem[] = [];

  for (const snap of Object.values(snapshots)) {
    if (snap.watched) continue;
    if (!snap.airingAt || snap.airingAt > nowSec) continue;
    if (nowSec - snap.airingAt > CALENDAR_RELEASE_WINDOW_SEC) continue;

    const key = `cal:${snap.metaId}:${snap.episodeNumber}`;
    if (notifiedKeys.has(key)) continue;

    const seasonPart = snap.seasonNumber > 1 ? `T${snap.seasonNumber} · ` : '';
    created.push({
      id: `${key}:${nowMs}`,
      key,
      kind: 'calendar_release',
      title: `${snap.seriesName}`,
      body: `${seasonPart}Episódio ${snap.episodeNumber} do calendário já foi lançado.`,
      createdAt: snap.airingAt * 1000,
      read: false,
      image: snap.poster || snap.background,
      metaLabel: 'Calendário',
      target: {
        action: 'open_meta',
        metaId: snap.metaId,
        mediaType: snap.type,
        episodeNumber: snap.episodeNumber,
        seasonNumber: snap.seasonNumber,
      },
    });
  }

  return created.sort((a, b) => b.createdAt - a.createdAt);
}

export function evaluateWatchingNewEpisodes(
  watchingLatest: WatchingLatestAiredInfo[],
  baselineMap: Record<string, number>,
  notifiedKeys: Set<string>,
  nowMs: number,
): {
  notifications: AppNotificationItem[];
  nextBaseline: Record<string, number>;
} {
  const nowSec = Math.floor(nowMs / 1000);
  const nextBaseline: Record<string, number> = { ...baselineMap };
  const notifications: AppNotificationItem[] = [];

  for (const info of watchingLatest) {
    if (!info.metaId || info.latestAiredEpisode <= 0) continue;
    const prevKnown = baselineMap[info.metaId];
    const ep = info.latestAiredEpisode;
    const watchKey = `watch:${info.metaId}:${ep}`;
    const calKey = `cal:${info.metaId}:${ep}`;

    if (typeof prevKnown !== 'number') {
      nextBaseline[info.metaId] = ep;
      const airedVeryRecently =
        typeof info.latestAiredAt === 'number' &&
        info.latestAiredAt <= nowSec &&
        nowSec - info.latestAiredAt <= WATCHING_RECENT_WINDOW_SEC;
      if (airedVeryRecently && !notifiedKeys.has(watchKey) && !notifiedKeys.has(calKey)) {
        const seasonPart = info.seasonNumber > 1 ? `T${info.seasonNumber} · ` : '';
        notifications.push({
          id: `${watchKey}:${nowMs}`,
          key: watchKey,
          kind: 'watching_new_episode',
          title: info.seriesName,
          body: `${seasonPart}Episódio ${ep} disponível na sua lista Assistindo.`,
          createdAt: (info.latestAiredAt || nowSec) * 1000,
          read: false,
          image: info.poster || info.background,
          metaLabel: 'Assistindo',
          target: {
            action: 'open_meta',
            metaId: info.metaId,
            mediaType: info.type,
            episodeNumber: ep,
            seasonNumber: info.seasonNumber,
          },
        });
      }
      continue;
    }

    if (ep > prevKnown) {
      nextBaseline[info.metaId] = ep;
      if (!notifiedKeys.has(watchKey) && !notifiedKeys.has(calKey)) {
        const seasonPart = info.seasonNumber > 1 ? `T${info.seasonNumber} · ` : '';
        notifications.push({
          id: `${watchKey}:${nowMs}`,
          key: watchKey,
          kind: 'watching_new_episode',
          title: info.seriesName,
          body: `${seasonPart}Novo episódio ${ep} disponível para assistir.`,
          createdAt: info.latestAiredAt ? info.latestAiredAt * 1000 : nowMs,
          read: false,
          image: info.poster || info.background,
          metaLabel: 'Assistindo',
          target: {
            action: 'open_meta',
            metaId: info.metaId,
            mediaType: info.type,
            episodeNumber: ep,
            seasonNumber: info.seasonNumber,
          },
        });
      }
    }
  }

  return { notifications, nextBaseline };
}

export function evaluateAppUpdateNotification(params: {
  hasApkUpdate: boolean;
  webUpdateReady: boolean;
  currentVersion: string;
  remoteVersion?: string;
  notifiedKeys: Set<string>;
  nowMs: number;
}): AppNotificationItem | null {
  if (params.hasApkUpdate && params.remoteVersion) {
    const key = `update:apk:${params.remoteVersion}`;
    if (params.notifiedKeys.has(key)) return null;
    return {
      id: `${key}:${params.nowMs}`,
      key,
      kind: 'app_update',
      title: `Animix v${params.remoteVersion} disponível`,
      body: 'Nova versão do aplicativo e APK pronta para atualização.',
      createdAt: params.nowMs,
      read: false,
      metaLabel: 'Atualização',
      target: { action: 'open_updates' },
    };
  }

  if (params.webUpdateReady) {
    const key = `update:web:${params.currentVersion}`;
    if (params.notifiedKeys.has(key)) return null;
    return {
      id: `${key}:${params.nowMs}`,
      key,
      kind: 'app_update',
      title: 'Atualização do aplicativo pronta',
      body: 'Uma nova versão web está pronta para ser aplicada.',
      createdAt: params.nowMs,
      read: false,
      metaLabel: 'Atualização',
      target: { action: 'open_updates' },
    };
  }

  return null;
}

export function appendAndDeduplicateNotifications(
  existing: AppNotificationItem[],
  incoming: AppNotificationItem[],
): AppNotificationItem[] {
  if (incoming.length === 0) return existing;
  const byKey = new Map<string, AppNotificationItem>();
  for (const item of existing) {
    if (!byKey.has(item.key)) byKey.set(item.key, item);
  }
  for (const item of incoming) {
    if (!byKey.has(item.key)) byKey.set(item.key, item);
  }
  return Array.from(byKey.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_NOTIFICATIONS);
}

export function formatRelativeNotificationTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 7) return `Há ${diffDays} dias`;
  return new Date(timestampMs).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
