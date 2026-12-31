import test from 'node:test';
import assert from 'node:assert/strict';
import type { EpisodeVideo } from '../types/nuvio';
import {
  DEFAULT_EPISODES_PAGE_SIZE,
  getInitialVisibleEpisodeCount,
  getNextVisibleEpisodeCount,
} from './episodePagination';

function makeEpisodes(count: number): EpisodeVideo[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `ep-${idx + 1}`,
    title: `Episode ${idx + 1}`,
    overview: 'Summary',
    season: 1,
    episode: idx + 1,
  }));
}

test('returns full length when episodes fit within initial page size', () => {
  const eps = makeEpisodes(12);
  assert.equal(getInitialVisibleEpisodeCount(eps), 12);
});

test('caps initial visible episodes at page size for long-running series', () => {
  const eps = makeEpisodes(500);
  assert.equal(getInitialVisibleEpisodeCount(eps), DEFAULT_EPISODES_PAGE_SIZE);
  assert.equal(getInitialVisibleEpisodeCount(eps, 5), DEFAULT_EPISODES_PAGE_SIZE);
});

test('expands initial visible count to include resume episode when beyond first page', () => {
  const eps = makeEpisodes(220);
  assert.equal(getInitialVisibleEpisodeCount(eps, 45, 20), 60);
  assert.equal(getInitialVisibleEpisodeCount(eps, 20, 20), 20);
});

test('increments visible episode count up to total episodes', () => {
  assert.equal(getNextVisibleEpisodeCount(20, 220, 20), 40);
  assert.equal(getNextVisibleEpisodeCount(210, 220, 20), 220);
  assert.equal(getNextVisibleEpisodeCount(0, 0, 20), 0);
});
