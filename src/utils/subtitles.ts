import { createTimeoutSignal } from '../services/translatePt';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

function parseTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  let hours = 0;
  let minutes = 0;
  let seconds = 0;

  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    seconds = Number(parts[2]);
  } else {
    minutes = Number(parts[0]);
    seconds = Number(parts[1]);
  }

  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds)
  ) {
    return null;
  }

  return hours * 3600 + minutes * 60 + seconds;
}

function cleanCueLine(line: string): string {
  return line
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<\/?(?:i|b|u|font|c|v|ruby|rt|lang)[^>]*>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

export function parseSubtitleText(raw: string): SubtitleCue[] {
  const normalized = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);

    if (lines.length === 0) continue;
    if (/^(?:WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx];
    const [startRaw, restRaw] = timingLine.split('-->');
    if (!startRaw || !restRaw) continue;

    const endToken = restRaw.trim().split(/\s+/)[0] ?? '';
    const start = parseTimestamp(startRaw);
    const end = parseTimestamp(endToken);
    if (start === null || end === null || end <= start) continue;

    const textLines = lines
      .slice(timingIdx + 1)
      .map(cleanCueLine)
      .filter(Boolean);

    if (textLines.length === 0) continue;
    cues.push({
      start,
      end,
      text: textLines.join('\n'),
    });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function getActiveSubtitleText(
  cues: SubtitleCue[],
  currentTime: number,
  offsetSeconds = 0,
): string | null {
  if (cues.length === 0) return null;
  const target = currentTime - offsetSeconds;
  const active: string[] = [];

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (cue.start > target) break;
    if (cue.end >= target) {
      active.push(cue.text);
    }
  }

  return active.length > 0 ? active.join('\n') : null;
}

export async function fetchAndParseSubtitleTrack(url: string): Promise<SubtitleCue[]> {
  const res = await fetch(url, { signal: createTimeoutSignal(9000) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ao baixar legenda`);
  }
  const buffer = await res.arrayBuffer();
  let text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  // Fallback comum para legendas PT-BR codificadas em Windows-1252 / ISO-8859-1
  if (text.includes('\uFFFD')) {
    try {
      text = new TextDecoder('windows-1252').decode(buffer);
    } catch {
      // mantém utf-8 caso windows-1252 não esteja disponível
    }
  }
  return parseSubtitleText(text);
}

const SUBTITLE_LANG_MAP: Record<string, string> = {
  pob: 'Português (BR)',
  'pt-br': 'Português (BR)',
  pt: 'Português',
  por: 'Português',
  eng: 'Inglês',
  en: 'Inglês',
  spa: 'Espanhol',
  es: 'Espanhol',
  jpn: 'Japonês',
  ja: 'Japonês',
  fre: 'Francês',
  fra: 'Francês',
  fr: 'Francês',
  ger: 'Alemão',
  deu: 'Alemão',
  de: 'Alemão',
  ita: 'Italiano',
  it: 'Italiano',
  lat: 'Espanhol (LatAm)',
};

export function formatSubtitleLang(lang?: string): string {
  if (!lang) return 'Desconhecido';
  const norm = lang.trim().toLowerCase();
  return SUBTITLE_LANG_MAP[norm] ?? lang.toUpperCase();
}

export function isPortugueseSubLang(lang?: string): boolean {
  if (!lang) return false;
  const norm = lang.trim().toLowerCase();
  return norm === 'pob' || norm === 'pt' || norm === 'pt-br' || norm === 'por' || norm.startsWith('pt-');
}
