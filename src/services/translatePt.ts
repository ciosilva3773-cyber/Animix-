const STORAGE_KEY = 'nuvio_pt_cache_v1';
const MAX_CACHE_ENTRIES = 2500;
const SEP_TOKEN = '<<<987>>>';
const SEP_JOIN = `\n\n${SEP_TOKEN}\n\n`;
const SEP_SPLIT_RE = /\s*<<<\s*987\s*>>>\s*/;

const memoryCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();
let cacheLoaded = false;
let persistTimer: number | null = null;

function ensureCacheLoaded() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    Object.entries(parsed).forEach(([k, v]) => {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        memoryCache.set(k, v);
      }
    });
  } catch {
    // ignora erro de leitura no localStorage
  }
}

function schedulePersistCache() {
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      while (memoryCache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey === undefined) break;
        memoryCache.delete(oldestKey);
      }
      const obj: Record<string, string> = {};
      memoryCache.forEach((v, k) => {
        obj[k] = v;
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // ignora limite de armazenamento
    }
  }, 400);
}

export function cleanSourceMetaText(raw: string): string {
  return raw
    .replace(/\((?:Source|Written by):?\s*([^)]+)\)/gi, '')
    .replace(/\[Written by [^\]]+\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isLikelyPortuguese(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length < 4) return true;
  if (/^Epis[oó]dio\s+\d+$/i.test(clean)) return true;
  if (/^Temporada\s+\d+$/i.test(clean)) return true;
  // Acentos típicos do português e palavras de função inequívocas
  const hasPtChars = /[ãõçáéíóúâêôà]/i.test(clean);
  const ptWords = (clean.match(/\b(não|para|com|uma|um|dos|das|seu|sua|após|entre|sobre|quando|como|mais|também|episódio|temporada|história|mundo)\b/gi) ?? []).length;
  const enWords = (clean.match(/\b(the|and|with|that|this|from|after|into|their|they|when|where|while|about|before|through|episode)\b/gi) ?? []).length;
  if (hasPtChars && enWords <= 1) return true;
  if (ptWords >= 3 && enWords === 0) return true;
  return false;
}

export function getCachedPt(text: string): string | undefined {
  ensureCacheLoaded();
  const clean = cleanSourceMetaText(text);
  if (!clean) return '';
  return memoryCache.get(clean);
}

async function fetchGoogleTranslateRaw(queryText: string): Promise<string> {
  const body = new URLSearchParams({ q: queryText }).toString();
  const res = await fetch(
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt&dt=t',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!res.ok) throw new Error(`Translate HTTP ${res.status}`);
  const data = (await res.json()) as [Array<[string]>?];
  if (!Array.isArray(data?.[0])) return queryText;
  return data[0].map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : '')).join('');
}

async function translateSingleUncached(clean: string): Promise<string> {
  const existing = inflightRequests.get(clean);
  if (existing) return existing;

  const task = (async () => {
    try {
      const translated = (await fetchGoogleTranslateRaw(clean)).trim();
      if (translated) {
        memoryCache.set(clean, translated);
        schedulePersistCache();
        return translated;
      }
      return clean;
    } catch {
      return clean;
    } finally {
      inflightRequests.delete(clean);
    }
  })();

  inflightRequests.set(clean, task);
  return task;
}

async function translateChunk(items: string[]): Promise<string[]> {
  if (items.length === 0) return [];
  if (items.length === 1) {
    return [await translateSingleUncached(items[0])];
  }

  try {
    const joined = await fetchGoogleTranslateRaw(items.join(SEP_JOIN));
    const parts = joined.split(SEP_SPLIT_RE).map((p) => p.trim());
    if (parts.length === items.length && parts.every((p) => p.length > 0)) {
      parts.forEach((pt, idx) => {
        memoryCache.set(items[idx], pt);
      });
      schedulePersistCache();
      return parts;
    }
  } catch {
    // fallback individual abaixo
  }

  return Promise.all(items.map((item) => translateSingleUncached(item)));
}

/**
 * Traduz em lote uma lista de textos para Português (BR) com deduplicação e cache persistente.
 */
export async function translateBatchToPtBr(texts: string[]): Promise<string[]> {
  ensureCacheLoaded();
  if (texts.length === 0) return [];

  const cleaned = texts.map((t) => cleanSourceMetaText(t ?? ''));
  const toFetchSet = new Set<string>();
  const resolved = new Map<string, string>();

  cleaned.forEach((item) => {
    if (!item) {
      resolved.set(item, '');
      return;
    }
    const cached = memoryCache.get(item);
    if (cached !== undefined) {
      resolved.set(item, cached);
      return;
    }
    if (isLikelyPortuguese(item)) {
      resolved.set(item, item);
      return;
    }
    toFetchSet.add(item);
  });

  if (toFetchSet.size > 0) {
    const uniqueQueue = Array.from(toFetchSet);
    const chunks: string[][] = [];
    let currentChunk: string[] = [];
    let currentLen = 0;

    uniqueQueue.forEach((text) => {
      const addLen = text.length + SEP_JOIN.length;
      if (
        currentChunk.length > 0 &&
        (currentChunk.length >= 22 || currentLen + addLen > 2400)
      ) {
        chunks.push(currentChunk);
        currentChunk = [];
        currentLen = 0;
      }
      currentChunk.push(text);
      currentLen += addLen;
    });
    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }

    const chunkResults = await Promise.all(chunks.map((c) => translateChunk(c)));
    chunks.forEach((chunk, cIdx) => {
      const out = chunkResults[cIdx];
      chunk.forEach((src, i) => {
        resolved.set(src, out[i] || src);
      });
    });
  }

  return cleaned.map((c) => resolved.get(c) ?? c);
}

export async function translateToPtBr(text: string): Promise<string> {
  const clean = cleanSourceMetaText(text ?? '');
  if (!clean) return '';
  const [translated] = await translateBatchToPtBr([clean]);
  return translated || clean;
}
