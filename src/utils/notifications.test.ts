import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendAndDeduplicateNotifications,
  evaluateAppUpdateNotification,
  evaluateCalendarReleases,
  evaluateWatchingNewEpisodes,
  mergeCalendarSnapshots,
} from './notifications';

test('evaluateCalendarReleases detects episode once airingAt passes and deduplicates by key', () => {
  const nowMs = 1_800_000_000_000;
  const nowSec = Math.floor(nowMs / 1000);
  const snapshots = mergeCalendarSnapshots(
    {},
    [
      {
        id: 'cal:anilist:101:5',
        metaId: 'anilist:101',
        type: 'series',
        seriesName: 'Frieren',
        episodeTitle: 'Episódio 5',
        seasonNumber: 1,
        episodeNumber: 5,
        airDate: '2027-01-02',
        airTime: '12:00',
        airingAt: nowSec - 120,
        watched: false,
      },
      {
        id: 'cal:anilist:102:3',
        metaId: 'anilist:102',
        type: 'series',
        seriesName: 'Solo Leveling',
        episodeTitle: 'Episódio 3',
        seasonNumber: 2,
        episodeNumber: 3,
        airDate: '2027-01-03',
        airTime: '14:00',
        airingAt: nowSec + 3600,
        watched: false,
      },
    ],
    nowSec,
  );

  const first = evaluateCalendarReleases(snapshots, new Set(), nowMs);
  assert.equal(first.length, 1);
  assert.equal(first[0].key, 'cal:anilist:101:5');
  assert.equal(first[0].kind, 'calendar_release');

  const second = evaluateCalendarReleases(snapshots, new Set([first[0].key]), nowMs);
  assert.equal(second.length, 0);
});

test('evaluateWatchingNewEpisodes seeds baseline quietly for older episodes and notifies on advancement', () => {
  const nowMs = 1_800_000_000_000;
  const nowSec = Math.floor(nowMs / 1000);

  // Primeiro carregamento com episódio antigo (>24h): cria baseline sem flood
  const seed = evaluateWatchingNewEpisodes(
    [
      {
        metaId: 'anilist:200',
        type: 'series',
        seriesName: 'Dandadan',
        seasonNumber: 1,
        latestAiredEpisode: 8,
        latestAiredAt: nowSec - 5 * 24 * 3600,
      },
    ],
    {},
    new Set(),
    nowMs,
  );
  assert.equal(seed.notifications.length, 0);
  assert.equal(seed.nextBaseline['anilist:200'], 8);

  // Quando sai o episódio 9, gera notificação uma única vez
  const next = evaluateWatchingNewEpisodes(
    [
      {
        metaId: 'anilist:200',
        type: 'series',
        seriesName: 'Dandadan',
        seasonNumber: 1,
        latestAiredEpisode: 9,
        latestAiredAt: nowSec - 60,
      },
    ],
    seed.nextBaseline,
    new Set(),
    nowMs,
  );
  assert.equal(next.notifications.length, 1);
  assert.equal(next.notifications[0].key, 'watch:anilist:200:9');
  assert.equal(next.nextBaseline['anilist:200'], 9);
});

test('evaluateAppUpdateNotification detects remote APK update and deduplicates', () => {
  const nowMs = 1_800_000_000_000;
  const notif = evaluateAppUpdateNotification({
    hasApkUpdate: true,
    webUpdateReady: false,
    currentVersion: '1.0.7',
    remoteVersion: '1.0.8',
    notifiedKeys: new Set(),
    nowMs,
  });
  assert.ok(notif);
  assert.equal(notif.kind, 'app_update');
  assert.equal(notif.key, 'update:apk:1.0.8');

  const duplicate = evaluateAppUpdateNotification({
    hasApkUpdate: true,
    webUpdateReady: false,
    currentVersion: '1.0.7',
    remoteVersion: '1.0.8',
    notifiedKeys: new Set(['update:apk:1.0.8']),
    nowMs,
  });
  assert.equal(duplicate, null);
});

test('appendAndDeduplicateNotifications preserves order and deduplicates keys', () => {
  const merged = appendAndDeduplicateNotifications(
    [
      {
        id: '1',
        key: 'k1',
        kind: 'app_update',
        title: 'Old',
        body: 'Old body',
        createdAt: 100,
        read: true,
        target: { action: 'open_updates' },
      },
    ],
    [
      {
        id: '2',
        key: 'k2',
        kind: 'calendar_release',
        title: 'New',
        body: 'New body',
        createdAt: 200,
        read: false,
        target: { action: 'open_calendar' },
      },
      {
        id: '3',
        key: 'k1',
        kind: 'app_update',
        title: 'Dup',
        body: 'Dup',
        createdAt: 300,
        read: false,
        target: { action: 'open_updates' },
      },
    ],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].key, 'k2');
  assert.equal(merged[1].key, 'k1');
});
