import test from 'node:test';
import assert from 'node:assert/strict';
import { formatUnreleasedLabel, isUnreleasedAnime } from './animeStatus';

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
