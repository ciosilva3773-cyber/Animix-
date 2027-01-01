export interface SeasonRelationMedia {
  id?: number | null;
  type?: string | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  title?: { english?: string | null; romaji?: string | null; native?: string | null } | null;
}

export const SERIES_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);
export const UNRELEASED_OR_CANCELLED_STATUSES = new Set(['NOT_YET_RELEASED', 'CANCELLED']);
const STANDALONE_SERIES_EPISODE_THRESHOLD = 45;
const STANDALONE_SEQUEL_TOKEN_REGEX =
  /\b(?:shippuuden|shippuden|next generations|clear card|100 years quest|after story|flowers|daima|gt|super|z|thousand year blood war|blood war|four knights|re|ex|gx|5d s|zexal|arc v|vrains|sevens|go rush|horizons|journeys|boruto|yashahime|zero|0)\b/i;

/**
 * Extrai o número da temporada de títulos em PT-BR, EN e Romaji:
 * - "Kusuriya no Hitorigoto 3rd Season" -> 3
 * - "Jujutsu Kaisen 2nd Season" -> 2
 * - "Re:ZERO -Starting Life in Another World- Season 3" -> 3
 * - "Mob Psycho 100 III" -> 3
 * - "Overlord IV" -> 4
 * - "Boku no Hero Academia 7th Season" -> 7
 * - "2ª Temporada" / "Temporada 3" -> 2, 3
 * - "Part 3" / "Parte 2" / "Cour 2" -> 3, 2, 2
 */
export function parseAnimeSeasonFromTitle(title?: string | null): number | null {
  if (!title) return null;
  const t = title.trim();
  if (t.length < 2) return null;

  // 1. Ordinal em inglês: "3rd Season", "2nd Season", "1st Season", "4th Season", "3rd Cour", "2nd Part"
  const ordMatch = /\b(\d+)(?:st|nd|rd|th)\s+(?:season|cour|part)\b/i.exec(t);
  if (ordMatch) {
    const s = Number(ordMatch[1]);
    if (s > 0 && s <= 30) return s;
  }

  // 2. Prefixo explícito: "Season 3", "Season 03", "Temporada 2", "Part 3", "Parte 2", "Cour 2", "S3"
  const prefixMatch = /\b(?:season|temporada|part|parte|cour)\s*0*(\d+)\b/i.exec(t);
  if (prefixMatch) {
    const s = Number(prefixMatch[1]);
    if (s > 0 && s <= 30) return s;
  }

  // 3. Ordinal em português: "2ª Temporada", "3ª Temporada", "2a Temporada"
  const ptOrdMatch = /\b(\d+)\s*(?:ª|a)\s*temporada\b/i.exec(t);
  if (ptOrdMatch) {
    const s = Number(ptOrdMatch[1]);
    if (s > 0 && s <= 30) return s;
  }

  // 4. Numerais romanos isolados no final do título ou após pontuação: "Mob Psycho 100 III", "Overlord IV"
  const romanMatch = /(?:[:\-–]\s*|\s+)(VI|V|IV|III|II)\s*$/i.exec(t);
  if (romanMatch) {
    const roman = romanMatch[1].toUpperCase();
    const map: Record<string, number> = { II: 2, III: 3, IV: 4, V: 5, VI: 6 };
    if (map[roman]) return map[roman];
  }

  // 5. Ordinais por extenso em inglês
  if (/\bsecond\s+season\b/i.test(t)) return 2;
  if (/\bthird\s+season\b/i.test(t)) return 3;
  if (/\bfourth\s+season\b/i.test(t)) return 4;
  if (/\bfifth\s+season\b/i.test(t)) return 5;
  if (/\bsixth\s+season\b/i.test(t)) return 6;

  // 6. Número isolado no fim do título (ex.: "One Punch Man 2", "Noragami 2")
  const trailingNum = /\s+([2-9])\s*$/i.exec(t);
  if (trailingNum) {
    return Number(trailingNum[1]);
  }

  return null;
}

export function stripSeasonSuffix(raw: string): string {
  let cleaned = raw.trim();
  for (let i = 0; i < 4; i++) {
    const next = cleaned
      .replace(/\s*\((?:TV|ONA|OVA|Special|Sequel|Part\s*\d+)\)\s*$/i, '')
      .replace(
        /\s*(?:[:\-–]\s*)?(?:\d+(?:st|nd|rd|th)\s+Season|Season\s+\d+|(?:Second|Third|Fourth|Fifth|Sixth)\s+Season|S\d+\b|Book\s+\d+|\d+ª\s+Temporada|Temporada\s+\d+|The\s+Final\s+Season|Final\s+Season|Temporada\s+Final|The\s+Final\s+Chapters|Final\s+Chapters|Part\s+(?:\d+|I{1,3}|IV|V)|Parte\s+\d+|Cour\s+\d+|\d+(?:st|nd|rd|th)\s+Cour)\b.*$/i,
        '',
      )
      .replace(/\s*(?:[:\-–]\s*)?(?:Enchousen|Kanketsu-hen|Kashin-tan|Zoku|Kan)\b.*$/i, '')
      .replace(/\s*(?:[:\-–]\s*)?(?:II|III|IV|V|VI|VII|VIII|R2)\s*$/, '')
      .replace(/\s+[2-9]\s*$/, '')
      .replace(/[:\-–\s]+$/, '')
      .trim();
    if (next === cleaned || next.length < 2) break;
    cleaned = next;
  }
  return cleaned.length >= 2 ? cleaned : raw.trim();
}

export function normalizeSeriesKey(value: string): string {
  return stripSeasonSuffix(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function sharesSeriesStem(
  a?: SeasonRelationMedia | null,
  b?: SeasonRelationMedia | null,
): boolean {
  const keysA = [a?.title?.english, a?.title?.romaji]
    .filter((t): t is string => Boolean(t && t.trim()))
    .map((t) => normalizeSeriesKey(t))
    .filter((k) => k.length >= 2);
  const keysB = [b?.title?.english, b?.title?.romaji]
    .filter((t): t is string => Boolean(t && t.trim()))
    .map((t) => normalizeSeriesKey(t))
    .filter((k) => k.length >= 2);

  if (keysA.some((ka) => keysB.some((kb) => ka === kb))) {
    return true;
  }

  // Séries longas (>= 45 eps) com títulos base diferentes (ex.: Naruto vs Shippuden, DB vs DBZ/DBS, Bleach vs TYBW) são séries distintas
  const epA = typeof a?.episodes === 'number' ? a.episodes : 0;
  const epB = typeof b?.episodes === 'number' ? b.episodes : 0;
  if (epA >= STANDALONE_SERIES_EPISODE_THRESHOLD || epB >= STANDALONE_SERIES_EPISODE_THRESHOLD) {
    return false;
  }

  return keysA.some((ka) =>
    keysB.some((kb) => {
      if (ka.length < 4 || kb.length < 4) return false;
      const shorter = ka.length <= kb.length ? ka : kb;
      const longer = ka.length <= kb.length ? kb : ka;
      if (!longer.startsWith(`${shorter} `)) return false;

      const tail = longer.slice(shorter.length + 1).trim();
      if (!tail) return true;
      if (STANDALONE_SEQUEL_TOKEN_REGEX.test(tail)) return false;

      const shorterWords = shorter.split(' ').filter(Boolean).length;
      const explicitArcTail = /\b(?:arc|hen|chapter|chapters|season|part|cour)\b/i.test(tail);
      return shorterWords >= 2 || explicitArcTail;
    }),
  );
}

export function getMediaYear(m?: SeasonRelationMedia | null): number | null {
  const y = m?.startDate?.year || m?.seasonYear;
  return typeof y === 'number' && y > 1900 ? y : null;
}

/**
 * Evita que prequels/spin-offs cronológicos lançados depois (ex.: MONSTERS 2024 vs One Piece 1999),
 * séries sucessoras independentes (ex.: Naruto vs Naruto Shippuden vs Boruto, Dragon Ball vs DBZ vs DBS),
 * ou continuações ainda não lançadas (NOT_YET_RELEASED) sejam mesclados ou redirecionados.
 */
export function isCompatibleSeasonRelation(
  anchor: SeasonRelationMedia,
  candidate: SeasonRelationMedia | null | undefined,
  relationType?: string | null,
): boolean {
  if (!candidate?.id || candidate.type !== 'ANIME') return false;
  if (!candidate.format || !SERIES_FORMATS.has(candidate.format)) return false;
  if (relationType !== 'PREQUEL' && relationType !== 'SEQUEL') return false;
  if (candidate.status && UNRELEASED_OR_CANCELLED_STATUSES.has(candidate.status)) {
    return false;
  }

  if (!sharesSeriesStem(anchor, candidate)) {
    return false;
  }

  const anchorYear = getMediaYear(anchor);
  const candYear = getMediaYear(candidate);
  if (anchorYear && candYear) {
    if (relationType === 'PREQUEL' && candYear > anchorYear) return false;
    if (relationType === 'SEQUEL' && candYear < anchorYear) return false;
  }

  return true;
}

/**
 * Mantém apenas temporadas já iniciadas/lançadas quando a série já tem episódios no ar,
 * impedindo temporadas fantasmas ("Final Season" anunciada sem estreia) com 12 episódios fictícios.
 */
export function filterReleasedSeasons<T extends { status?: string | null }>(
  seasons: T[],
): { seasons: T[]; hasUnreleasedOnly: boolean } {
  if (seasons.length === 0) {
    return { seasons: [], hasUnreleasedOnly: false };
  }
  const released = seasons.filter(
    (s) => !s.status || !UNRELEASED_OR_CANCELLED_STATUSES.has(s.status),
  );
  if (released.length > 0) {
    return { seasons: released, hasUnreleasedOnly: false };
  }
  return { seasons, hasUnreleasedOnly: true };
}
