export type AutoClearCacheInterval = 'off' | 'on_launch' | 'daily' | 'weekly';

/**
 * Prefixos de chaves de cache regeneráveis no localStorage/sessionStorage.
 * NUNCA inclui perfis, biblioteca, continuar assistindo, downloads, configurações, addons ou sessão de conta.
 */
export const CACHE_KEY_PREFIXES = [
  'animix_home_catalog_cache',
  'animix_xperience_cache',
  'animix_discover_cache',
  'animix_addon_catalog_cache',
  'animix_stremio_cache',
  'animix_stream_cache',
  'animix_pt_cache',
  'animix_translate_cache',
  'animix_aniskip_cache',
  'animix_anizip_cache',
  'animix_metadata_cache',
  'animix_trailer_cache',
  'animix_gif_cache',
  'nuvio_catalog_cache',
  'nuvio_stream_cache',
  'nuvio_discover_cache',
];

export const PROTECTED_KEY_PREFIXES = [
  'nuvio_state',
  'animix_state',
  'animix_party_client_id',
  'animix_party_server_url',
  'animix_offline_downloads',
  'animix_tracker_',
  'animix_profile_selected',
  'firebase:',
];

export interface StorageLike {
  length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  removeItem: (key: string) => void;
}

export function isProtectedKey(key: string): boolean {
  const lower = key.toLowerCase();
  return PROTECTED_KEY_PREFIXES.some((prefix) => lower.startsWith(prefix.toLowerCase()));
}

export function isCacheStorageKey(key: string): boolean {
  if (!key || isProtectedKey(key)) return false;
  const lower = key.toLowerCase();
  if (CACHE_KEY_PREFIXES.some((prefix) => lower.startsWith(prefix.toLowerCase()))) {
    return true;
  }
  return (
    (lower.startsWith('animix_') || lower.startsWith('nuvio_')) &&
    (lower.includes('_cache') || lower.includes('cache_v') || lower.includes('_catalog_v'))
  );
}

export function estimateStorageCacheBytes(storage: StorageLike | null | undefined): {
  bytes: number;
  keyCount: number;
  keys: string[];
} {
  if (!storage) return { bytes: 0, keyCount: 0, keys: [] };
  let bytes = 0;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k || !isCacheStorageKey(k)) continue;
    const val = storage.getItem(k) ?? '';
    // UTF-16 aproximado (2 bytes por caractere) para chave + valor
    bytes += (k.length + val.length) * 2;
    keys.push(k);
  }
  return { bytes, keyCount: keys.length, keys };
}

export function clearStorageCacheKeys(storage: StorageLike | null | undefined): {
  removedCount: number;
  freedBytes: number;
} {
  const snapshot = estimateStorageCacheBytes(storage);
  if (!storage) return { removedCount: 0, freedBytes: 0 };
  for (const key of snapshot.keys) {
    try {
      storage.removeItem(key);
    } catch {
      // ignora erro pontual de storage
    }
  }
  return { removedCount: snapshot.keyCount, freedBytes: snapshot.bytes };
}

export function isAutoClearCacheDue(
  interval: AutoClearCacheInterval,
  lastClearedAtMs: number | undefined,
  nowMs: number,
  isFreshLaunch: boolean,
): boolean {
  if (interval === 'off') return false;
  if (interval === 'on_launch') return isFreshLaunch;
  if (!lastClearedAtMs || lastClearedAtMs <= 0) return true;
  const elapsed = nowMs - lastClearedAtMs;
  if (interval === 'daily') return elapsed >= 24 * 60 * 60 * 1000;
  if (interval === 'weekly') return elapsed >= 7 * 24 * 60 * 60 * 1000;
  return false;
}

export function formatCacheSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.max(1, Math.round(bytes))} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1).replace('.', ',')} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2).replace('.', ',')} GB`;
}

export async function getTotalAppCacheSizeBytes(): Promise<{
  bytes: number;
  storageKeys: number;
  cacheBuckets: number;
}> {
  let bytes = 0;
  let storageKeys = 0;
  let cacheBuckets = 0;

  if (typeof window !== 'undefined') {
    const ls = estimateStorageCacheBytes(window.localStorage);
    const ss = estimateStorageCacheBytes(window.sessionStorage);
    bytes += ls.bytes + ss.bytes;
    storageKeys = ls.keyCount + ss.keyCount;

    if ('caches' in window && window.caches?.keys) {
      try {
        const names = await window.caches.keys();
        for (const name of names) {
          // Não conta buckets de downloads offline salvos pelo usuário
          if (name.toLowerCase().includes('offline-media')) continue;
          cacheBuckets++;
          const cache = await window.caches.open(name);
          const requests = await cache.keys();
          // Estimativa segura caso o cabeçalho Content-Length não exista em respostas opacas
          for (const req of requests) {
            try {
              const res = await cache.match(req);
              const cl = res?.headers.get('content-length');
              const parsed = cl ? parseInt(cl, 10) : 0;
              if (Number.isFinite(parsed) && parsed > 0) {
                bytes += parsed;
              } else {
                bytes += 24 * 1024;
              }
            } catch {
              bytes += 12 * 1024;
            }
          }
        }
      } catch {
        // Cache API indisponível no ambiente
      }
    }
  }

  return { bytes, storageKeys, cacheBuckets };
}

export async function clearAllAppCaches(): Promise<{
  freedBytes: number;
  removedStorageKeys: number;
  removedCacheBuckets: number;
}> {
  const before = await getTotalAppCacheSizeBytes();
  let removedStorageKeys = 0;
  let removedCacheBuckets = 0;

  if (typeof window !== 'undefined') {
    removedStorageKeys += clearStorageCacheKeys(window.localStorage).removedCount;
    removedStorageKeys += clearStorageCacheKeys(window.sessionStorage).removedCount;

    if ('caches' in window && window.caches?.keys) {
      try {
        const names = await window.caches.keys();
        for (const name of names) {
          if (name.toLowerCase().includes('offline-media')) continue;
          const deleted = await window.caches.delete(name);
          if (deleted) removedCacheBuckets++;
        }
      } catch {
        // ignora erro ao limpar Cache API
      }
    }

    // Dispara evento para que serviços com Map em memória limpem seus caches
    try {
      window.dispatchEvent(new CustomEvent('animix-cache-cleared'));
    } catch {
      // ignora
    }
  }

  return {
    freedBytes: before.bytes,
    removedStorageKeys,
    removedCacheBuckets,
  };
}
