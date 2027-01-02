import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatEpisodeReleaseHint,
  formatUnreleasedLabel,
  isUnreleasedAnime,
  isUnreleasedEpisode,
} from './animeStatus';

test('isUnreleasedAnime detects Em breve and raw upcoming statuses', () => {
  assert.equal(isUnreleasedAnime({ status: 'Em breve', year: '2026' }, 2027), true);
  assert.equal(isUnreleasedAnime({ status: 'NOT_YET_RELEASED', year: '2027' }, 2027), true);
  assert.equal(isUnreleasedAnime({ status: 'upcoming', year: '' }, 2027), true);
  assert.equal(isUnreleasedAnime({ status: 'TBA', year: '' }, 2027), true);
});

test('isUnreleasedAnime detects future release years and ignores released items', () => {
  assert.equal(isUnreleasedAnime({ status: undefined, year: '2028' }, 2027), true);
  assert.equal(isUnreleasedAnime({ status: 'Simulcast', year: '2027' }, 2027), false);
  assert.equal(isUnreleasedAnime({ status: 'Finalizado', year: '2026' }, 2027), false);
  assert.equal(isUnreleasedAnime({ status: undefined, year: '2025' }, 2027), false);
});

test('formatUnreleasedLabel includes future year when available', () => {
  assert.equal(formatUnreleasedLabel({ status: 'Em breve', year: '2028' }, 2027), 'Em breve · 2028');
  assert.equal(formatUnreleasedLabel({ status: 'Em breve', year: '2027' }, 2027), 'Em breve');
});

test('isUnreleasedEpisode detects future airingAt, future released date, and nextAiringEpisode', () => {
  const nowMs = Date.UTC(2027, 0, 2, 12, 0, 0);
  const nowSec = Math.floor(nowMs / 1000);

  assert.equal(
    isUnreleasedEpisode(
      { season: 1, episode: 6, released: '2027-01-09', airingAt: nowSec + 3600 },
      null,
      nowMs,
    ),
    true,
  );
  assert.equal(
    isUnreleasedEpisode(
      { season: 1, episode: 6, released: '2027-01-09' },
      null,
      nowMs,
    ),
    true,
  );
  assert.equal(
    isUnreleasedEpisode(
      { season: 2, episode: 8, released: '' },
      {
        status: 'Simulcast',
        year: '2027',
        nextAiringEpisode: 8,
        seasonsInfo: [
          { season: 1, title: 'T1', episodeCount: 12 },
          { season: 2, title: 'T2', episodeCount: 12 },
        ],
      },
      nowMs,
    ),
    true,
  );
  assert.equal(
    isUnreleasedEpisode(
      { season: 1, episode: 8, released: '2025-01-10' },
      {
        status: 'Simulcast',
        year: '2027',
        nextAiringEpisode: 8,
        seasonsInfo: [
          { season: 1, title: 'T1', episodeCount: 12 },
          { season: 2, title: 'T2', episodeCount: 12 },
        ],
      },
      nowMs,
    ),
    false,
  );
});

test('formatEpisodeReleaseHint formats date and fallback cleanly', () => {
  const nowMs = Date.UTC(2027, 0, 2, 12, 0, 0);
  assert.equal(
    formatEpisodeReleaseHint({ released: '2027-01-09' }, nowMs),
    'Previsto para 09/01',
  );
  assert.equal(
    formatEpisodeReleaseHint({ released: '' }, nowMs),
    'Ainda não lançado',
  );
});
