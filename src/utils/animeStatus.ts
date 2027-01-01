import type { MetaPreview } from '../types/nuvio';

const UNRELEASED_STATUS_RE = /^(em\s*breve|not_yet_released|upcoming|unreleased|tba|to\s*be\s*announced)$/i;

/**
 * Identifica de forma estrita animes/filmes que ainda não foram lançados.
 */
export function isUnreleasedAnime(
  item: Pick<MetaPreview, 'status' | 'year'> | null | undefined,
  referenceYear = new Date().getFullYear(),
): boolean {
  if (!item) return false;
  const status = (item.status ?? '').trim();
  if (status && UNRELEASED_STATUS_RE.test(status)) {
    return true;
  }
  const parsedYear = Number(item.year);
  if (Number.isFinite(parsedYear) && parsedYear > referenceYear) {
    return true;
  }
  return false;
}

/**
 * Rótulo curto para selos em cartões e destaque.
 */
export function formatUnreleasedLabel(
  item: Pick<MetaPreview, 'status' | 'year'> | null | undefined,
  referenceYear = new Date().getFullYear(),
): string {
  const parsedYear = Number(item?.year);
  if (Number.isFinite(parsedYear) && parsedYear > referenceYear) {
    return `Em breve · ${parsedYear}`;
  }
  return 'Em breve';
}
