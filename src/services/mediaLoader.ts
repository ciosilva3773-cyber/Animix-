/**
 * Carregador resiliente de mídias animadas (WebP / GIF) para Watch Party.
 * Evita rajadas simultâneas que disparam bloqueios 428 no CDN (BunnyCDN/OtakuGIFs)
 * e faz retentativa automática com cache em memória compartilhado entre seletor e chat.
 */

const loadedMediaCache = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string>>();

interface QueueTask {
  url: string;
  attempt: number;
  resolve: (resolvedUrl: string) => void;
  reject: (err: Error) => void;
}

const pendingQueue: QueueTask[] = [];
let activeWorkers = 0;
let lastDispatchAt = 0;

function isRateLimitedHost(url: string): boolean {
  return /otakugifs\.xyz/i.test(url);
}

function probeImageElement(url: string, timeoutMs = 10000): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (typeof Image === 'undefined') {
      resolve(url);
      return;
    }
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      reject(new Error('Tempo esgotado ao carregar mídia.'));
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (img.naturalWidth > 0) {
        resolve(url);
      } else {
        reject(new Error('Imagem vazia retornada pelo servidor.'));
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(new Error('Falha ao baixar GIF/WebP.'));
    };

    img.src = url;
  });
}

let activeLimitedWorkers = 0;

function scheduleDrain(): void {
  const maxConcurrent = 3;
  while (activeWorkers < maxConcurrent && pendingQueue.length > 0) {
    const nextIdx = pendingQueue.findIndex(
      (t) => !isRateLimitedHost(t.url) || activeLimitedWorkers < 1,
    );
    if (nextIdx === -1) break;
    const [task] = pendingQueue.splice(nextIdx, 1);
    const limited = isRateLimitedHost(task.url);
    activeWorkers++;
    if (limited) activeLimitedWorkers++;

    void (async () => {
      try {
        const minSpacingMs = limited ? 280 : 40;
        const now = Date.now();
        const waitMs = Math.max(0, lastDispatchAt + minSpacingMs - now);
        lastDispatchAt = now + waitMs;
        if (waitMs > 0) {
          await new Promise((r) => window.setTimeout(r, waitMs));
        }

        const resolved = await probeImageElement(task.url, 11000);
        loadedMediaCache.set(task.url, resolved);
        task.resolve(resolved);
      } catch (err) {
        if (task.attempt < 4) {
          const backoffMs = 450 * Math.pow(1.8, task.attempt);
          window.setTimeout(() => {
            pendingQueue.push({
              ...task,
              attempt: task.attempt + 1,
            });
            scheduleDrain();
          }, backoffMs);
        } else {
          task.reject(err instanceof Error ? err : new Error('Não foi possível carregar a mídia.'));
        }
      } finally {
        activeWorkers--;
        if (limited) activeLimitedWorkers = Math.max(0, activeLimitedWorkers - 1);
        scheduleDrain();
      }
    })();
  }
}

export function getCachedMediaUrl(url: string): string | undefined {
  return loadedMediaCache.get(url.trim());
}

export function loadResilientMedia(rawUrl: string, forceReload = false): Promise<string> {
  const url = rawUrl.trim();
  if (!url) return Promise.reject(new Error('URL de mídia vazia.'));

  if (!forceReload) {
    const cached = loadedMediaCache.get(url);
    if (cached) return Promise.resolve(cached);

    const existing = inFlightLoads.get(url);
    if (existing) return existing;
  } else {
    loadedMediaCache.delete(url);
    inFlightLoads.delete(url);
  }

  const promise = new Promise<string>((resolve, reject) => {
    pendingQueue.push({
      url,
      attempt: 0,
      resolve,
      reject,
    });
    scheduleDrain();
  }).finally(() => {
    inFlightLoads.delete(url);
  });

  inFlightLoads.set(url, promise);
  return promise;
}
