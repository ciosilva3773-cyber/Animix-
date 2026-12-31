import type { EpisodeVideo } from '../types/nuvio';

export const DEFAULT_EPISODES_PAGE_SIZE = 20;

export function getInitialVisibleEpisodeCount(
  episodes: EpisodeVideo[],
  resumeEpisodeNumber?: number | null,
  pageSize: number = DEFAULT_EPISODES_PAGE_SIZE,
): number {
  if (episodes.length <= pageSize) return episodes.length;
  if (!resumeEpisodeNumber || resumeEpisodeNumber <= 0) return pageSize;

  const resumeIndex = episodes.findIndex(
    (ep) => ep.episode === resumeEpisodeNumber || ep.absoluteEpisode === resumeEpisodeNumber,
  );
  if (resumeIndex < 0 || resumeIndex < pageSize) return pageSize;

  const pagesNeeded = Math.ceil((resumeIndex + 1) / pageSize);
  return Math.min(episodes.length, pagesNeeded * pageSize);
}

export function getNextVisibleEpisodeCount(
  currentVisible: number,
  totalEpisodes: number,
  step: number = DEFAULT_EPISODES_PAGE_SIZE,
): number {
  if (totalEpisodes <= 0) return 0;
  return Math.min(totalEpisodes, Math.max(step, currentVisible + step));
}
