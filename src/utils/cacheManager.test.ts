import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearStorageCacheKeys,
  estimateStorageCacheBytes,
  formatCacheSize,
  isAutoClearCacheDue,
  isCacheStorageKey,
  type StorageLike,
} from './cacheManager';

function makeMockStorage(entries: Record<string, string>): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(entries));
  return {
    data,
    get length() {
      return data.size;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(k: string) {
      return data.get(k) ?? null;
    },
    removeItem(k: string) {
      data.delete(k);
    },
  };
}

test('isCacheStorageKey matches caches and protects user data keys', () => {
  assert.equal(isCacheStorageKey('animix_home_catalog_cache_v3'), true);
  assert.equal(isCacheStorageKey('animix_addon_catalog_cache:mal'), true);
  assert.equal(isCacheStorageKey('animix_discover_cache_v1'), true);
  assert.equal(isCacheStorageKey('nuvio_state_v1'), false);
  assert.equal(isCacheStorageKey('animix_offline_downloads_v1'), false);
  assert.equal(isCacheStorageKey('animix_tracker_trakt_v1'), false);
  assert.equal(isCacheStorageKey('firebase:authUser:abc'), false);
});

test('clearStorageCacheKeys clears only cache keys and preserves user state', () => {
  const store = makeMockStorage({
    animix_home_catalog_cache_v1: 'a'.repeat(500),
    animix_stremio_cache_ep1: 'b'.repeat(200),
    nuvio_state_v1: '{"profiles":[1]}',
    animix_offline_downloads_v1: '[{"id":"dl1"}]',
  });

  const before = estimateStorageCacheBytes(store);
  assert.equal(before.keyCount, 2);
  assert.ok(before.bytes > 1000);

  const res = clearStorageCacheKeys(store);
  assert.equal(res.removedCount, 2);
  assert.equal(store.data.has('nuvio_state_v1'), true);
  assert.equal(store.data.has('animix_offline_downloads_v1'), true);
  assert.equal(store.data.has('animix_home_catalog_cache_v1'), false);
});

test('isAutoClearCacheDue evaluates intervals correctly', () => {
  const now = 1_700_000_000_000;
  const hour = 60 * 60 * 1000;
  assert.equal(isAutoClearCacheDue('off', 0, now, true), false);
  assert.equal(isAutoClearCacheDue('on_launch', now, now, true), true);
  assert.equal(isAutoClearCacheDue('on_launch', now, now, false), false);
  assert.equal(isAutoClearCacheDue('daily', now - 23 * hour, now, false), false);
  assert.equal(isAutoClearCacheDue('daily', now - 25 * hour, now, false), true);
  assert.equal(isAutoClearCacheDue('weekly', now - 6 * 24 * hour, now, false), false);
  assert.equal(isAutoClearCacheDue('weekly', now - 8 * 24 * hour, now, false), true);
});

test('formatCacheSize renders readable pt-BR units', () => {
  assert.equal(formatCacheSize(0), '0 KB');
  assert.equal(formatCacheSize(2048), '2 KB');
  assert.equal(formatCacheSize(3.5 * 1024 * 1024), '3,5 MB');
});
