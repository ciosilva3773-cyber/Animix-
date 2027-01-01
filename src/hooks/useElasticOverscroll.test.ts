import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeElasticPull,
  computeHeroElasticScale,
  getVerticalScrollEdges,
} from './useElasticOverscroll';

test('computeElasticPull returns 0 for zero or non-finite input', () => {
  assert.equal(computeElasticPull(0), 0);
  assert.equal(computeElasticPull(Number.NaN), 0);
  assert.equal(computeElasticPull(Number.POSITIVE_INFINITY), 0);
});

test('computeElasticPull stays strictly bounded and symmetric', () => {
  const smallPos = computeElasticPull(20, 14, 170);
  const largePos = computeElasticPull(5000, 14, 170);
  const largeNeg = computeElasticPull(-5000, 14, 170);

  assert.ok(smallPos > 0 && smallPos < 14);
  assert.ok(largePos > smallPos && largePos < 14);
  assert.equal(largeNeg, -largePos);
});

test('computeHeroElasticScale stays subtle and starts at 1', () => {
  assert.equal(computeHeroElasticScale(0), 1);
  assert.equal(computeHeroElasticScale(-10), 1);

  const mid = computeHeroElasticScale(14, 0.06);
  const max = computeHeroElasticScale(100, 0.06);
  assert.ok(mid > 1.02 && mid < 1.04);
  assert.equal(max, 1.06);
});

test('getVerticalScrollEdges detects top, middle, bottom, and short pages accurately', () => {
  assert.deepEqual(getVerticalScrollEdges(0, 800, 2000), { atTop: true, atBottom: false });
  assert.deepEqual(getVerticalScrollEdges(500, 800, 2000), { atTop: false, atBottom: false });
  assert.deepEqual(getVerticalScrollEdges(1200, 800, 2000), { atTop: false, atBottom: true });
  assert.deepEqual(getVerticalScrollEdges(0, 800, 600), { atTop: true, atBottom: true });
});
