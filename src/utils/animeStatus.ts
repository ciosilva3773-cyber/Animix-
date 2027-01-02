import type { EpisodeVideo, MetaPreview } from '../types/nuvio';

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

/**
 * Identifica se um episódio individual ainda não foi lançado.
 */
export function isUnreleasedEpisode(
  episode: Pick<EpisodeVideo, 'season' | 'episode' | 'released' | 'airingAt' | 'notYetAired'> | null | undefined,
  meta?: Pick<MetaPreview, 'status' | 'year' | 'nextAiringEpisode' | 'seasonsInfo'> | null,
  nowMs = Date.now(),
): boolean {
  if (!episode) return false;
  if (episode.notYetAired) return true;
  if (typeof episode.airingAt === 'number' && episode.airingAt * 1000 > nowMs) {
    return true;
  }

  const released = (episode.released ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(released)) {
    const todayIso = new Date(nowMs).toISOString().slice(0, 10);
    if (released > todayIso) return true;
  } else if (/^\d{4}$/.test(released)) {
    const year = Number(released);
    if (Number.isFinite(year) && year > new Date(nowMs).getFullYear()) return true;
  }

  if (meta) {
    if (isUnreleasedAnime(meta, new Date(nowMs).getFullYear())) return true;
    if (typeof meta.nextAiringEpisode === 'number' && meta.nextAiringEpisode > 0) {
      const seasons = meta.seasonsInfo ?? [];
      const latestSeason = seasons.length > 0 ? seasons[seasons.length - 1].season : undefined;
      const inLatestSeason = latestSeason === undefined || episode.season === latestSeason;
      if (inLatestSeason && episode.episode >= meta.nextAiringEpisode) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Texto curto de aviso com data/hora prevista para episódio não lançado.
 */
export function formatEpisodeReleaseHint(
  episode: Pick<EpisodeVideo, 'released' | 'airingAt'> | null | undefined,
  nowMs = Date.now(),
): string {
  if (episode?.airingAt && episode.airingAt * 1000 > nowMs) {
    const dt = new Date(episode.airingAt * 1000);
    const datePart = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const timePart = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Estreia em ${datePart} · ${timePart}`;
  }

  const released = (episode?.released ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(released)) {
    const todayIso = new Date(nowMs).toISOString().slice(0, 10);
    if (released > todayIso) {
      const [, mm, dd] = released.split('-');
      return `Previsto para ${dd}/${mm}`;
    }
  } else if (/^\d{4}$/.test(released)) {
    const year = Number(released);
    if (Number.isFinite(year) && year > new Date(nowMs).getFullYear()) {
      return `Previsto para ${year}`;
    }
  }

  return 'Ainda não lançado';
}
