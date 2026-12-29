const STORAGE_KEY = 'nuvio_pt_cache_v3';
const MAX_CACHE_ENTRIES = 2500;
const SEP_TOKEN = '<<<987>>>';
const SEP_JOIN = `\n\n${SEP_TOKEN}\n\n`;
const SEP_SPLIT_RE = /\s*<<<\s*987\s*>>>\s*/;

const memoryCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();
let cacheLoaded = false;
let persistTimer: number | null = null;

/**
 * Signal compatível com qualquer versão do Android WebView (sem depender de AbortSignal.timeout).
 */
export function createTimeoutSignal(ms: number): AbortSignal | undefined {
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
  } catch {
    // fallback via AbortController abaixo
  }
  if (typeof AbortController === 'undefined') return undefined;
  const controller = new AbortController();
  window.setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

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
  if (!clean || clean.length < 3) return true;
  if (/^Epis[oó]dio\s+\d+$/i.test(clean)) return true;
  if (/^Temporada\s+\d+$/i.test(clean)) return true;

  const hasPtSpecificChars = /[ãõç]/i.test(clean);
  const hasAccents = /[ãõçáéíóúâêôà]/i.test(clean);
  const ptWords = (
    clean.match(
      /\b(não|para|com|uma|um|dos|das|seu|sua|após|entre|sobre|quando|como|mais|também|episódio|temporada|história|mundo|enquanto|durante|jovem|escola|poder|batalha|amigos|cidade|reino|vida|morte|antes|depois|contra|porque|sempre|todos|toda|todo|pelo|pela|que)\b/gi,
    ) ?? []
  ).length;
  const enWords = (
    clean.match(
      /\b(the|and|with|that|this|from|after|into|their|they|when|where|while|about|before|through|episode|who|whom|which|has|have|had|was|were|been|will|would|could|should|school|world|known|life|story|between|young|must|find|finds|becomes|become|his|her|she|him)\b/gi,
    ) ?? []
  ).length;

  if (enWords >= 3 && ptWords < enWords) return false;
  if (ptWords >= 3 && enWords === 0) return true;
  if (hasPtSpecificChars && ptWords >= 1 && enWords <= 1) return true;
  if (hasAccents && ptWords >= 2 && ptWords > enWords) return true;
  if (ptWords >= 5 && ptWords > enWords * 2) return true;
  return false;
}

export function getCachedPt(text: string): string | undefined {
  ensureCacheLoaded();
  const clean = cleanSourceMetaText(text);
  if (!clean) return '';
  return memoryCache.get(clean);
}

function parseClients5Response(data: unknown): string {
  if (!Array.isArray(data)) return '';
  if (typeof data[0] === 'string') return data[0].trim();
  if (Array.isArray(data[0])) {
    return (data as unknown[])
      .map((row) => (Array.isArray(row) ? String(row[0] ?? '') : ''))
      .join('')
      .trim();
  }
  return '';
}

async function fetchClients5Post(queryText: string): Promise<string> {
  const body = new URLSearchParams({ q: queryText }).toString();
  const res = await fetch(
    'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=pt',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: createTimeoutSignal(8500),
    },
  );
  if (!res.ok) throw new Error(`Translate C5 POST HTTP ${res.status}`);
  const data = (await res.json()) as unknown;
  return parseClients5Response(data);
}

async function fetchClients5Get(queryText: string): Promise<string> {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=pt&q=${encodeURIComponent(queryText)}`;
  const res = await fetch(url, { signal: createTimeoutSignal(8500) });
  if (!res.ok) throw new Error(`Translate C5 GET HTTP ${res.status}`);
  const data = (await res.json()) as unknown;
  return parseClients5Response(data);
}

function splitForMyMemory(text: string, maxLen = 430): string[] {
  if (text.length <= maxLen) return [text];
  const sentences = text.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (buf && buf.length + 1 + s.length > maxLen) {
      out.push(buf);
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
  }
  if (buf) out.push(buf);
  return out.flatMap((part) => {
    if (part.length <= maxLen) return [part];
    const chunks: string[] = [];
    for (let i = 0; i < part.length; i += maxLen) {
      chunks.push(part.slice(i, i + maxLen));
    }
    return chunks;
  });
}

async function fetchMyMemoryTranslate(queryText: string): Promise<string> {
  const parts = splitForMyMemory(queryText);
  const translatedParts: string[] = [];
  for (const part of parts) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(part)}&langpair=en|pt-BR&mt=1`;
    const res = await fetch(url, { signal: createTimeoutSignal(8500) });
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    const data = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const out = data.responseData?.translatedText?.trim() || '';
    if (!out || /MYMEMORY WARNING/i.test(out)) {
      throw new Error('MyMemory limit');
    }
    translatedParts.push(out);
  }
  return translatedParts.join(' ').trim();
}

function parseGoogleSingleResponse(data: unknown): string {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return '';
  return (data[0] as unknown[])
    .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
    .join('')
    .trim();
}

async function fetchGoogleSingleGet(queryText: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt&dt=t&q=${encodeURIComponent(queryText)}`;
  const res = await fetch(url, { signal: createTimeoutSignal(6000) });
  if (!res.ok) throw new Error(`Translate GTX HTTP ${res.status}`);
  const data = (await res.json()) as unknown;
  return parseGoogleSingleResponse(data);
}

async function fetchTranslateWithFallbacks(queryText: string, allowMyMemory = true): Promise<string> {
  const encodedLen = encodeURIComponent(queryText).length;

  // 1. Google clients5 POST (CORS liberado e sem limite de URL)
  try {
    const out = await fetchClients5Post(queryText);
    if (out) return out;
  } catch {
    // tenta GET
  }

  // 2. Google clients5 GET
  if (encodedLen <= 1650) {
    try {
      const out = await fetchClients5Get(queryText);
      if (out) return out;
    } catch {
      // tenta MyMemory
    }
  }

  // 3. MyMemory com mt=1 (tradução automática limpa e CORS liberado)
  if (allowMyMemory) {
    try {
      const out = await fetchMyMemoryTranslate(queryText);
      if (out) return out;
    } catch {
      // tenta fallback GTX
    }
  }

  // 4. Fallback secundário translate.googleapis.com
  if (encodedLen <= 1400) {
    try {
      const out = await fetchGoogleSingleGet(queryText);
      if (out) return out;
    } catch {
      // sem tradução disponível
    }
  }

  return '';
}

async function translateSingleUncached(clean: string): Promise<string> {
  const existing = inflightRequests.get(clean);
  if (existing) return existing;

  const task = (async () => {
    try {
      const translated = (await fetchTranslateWithFallbacks(clean, true)).trim();
      if (translated && translated.toLowerCase() !== clean.toLowerCase()) {
        memoryCache.set(clean, translated);
        schedulePersistCache();
        return translated;
      }
      return translated || clean;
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
    const joined = await fetchTranslateWithFallbacks(items.join(SEP_JOIN), false);
    if (joined) {
      const parts = joined.split(SEP_SPLIT_RE).map((p) => p.trim());
      if (parts.length === items.length && parts.every((p) => p.length > 0)) {
        parts.forEach((pt, idx) => {
          if (pt.toLowerCase() !== items[idx].toLowerCase()) {
            memoryCache.set(items[idx], pt);
          }
        });
        schedulePersistCache();
        return parts;
      }
    }
  } catch {
    // fallback sequencial controlado abaixo
  }

  const out: string[] = [];
  for (const item of items) {
    out.push(await translateSingleUncached(item));
  }
  return out;
}

/**
 * Traduz em lote uma lista de textos para Português (BR) com deduplicação, controle de concorrência e cache persistente.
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
        (currentChunk.length >= 10 || currentLen + addLen > 1200)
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

    // Limita concorrência a 2 blocos por vez para não sofrer bloqueio de requisições
    const chunkResults: string[][] = new Array(chunks.length);
    let nextIdx = 0;
    const workerCount = Math.min(2, chunks.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIdx < chunks.length) {
          const i = nextIdx++;
          chunkResults[i] = await translateChunk(chunks[i]);
        }
      }),
    );

    chunks.forEach((chunk, cIdx) => {
      const out = chunkResults[cIdx] ?? [];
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
