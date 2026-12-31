import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessStreamEpisodeMatch,
  filterAndRankStreamsForEpisode,
  parseStreamEpisodeTags,
} from './streamMatcher';
import type { EpisodeVideo, StreamItem } from '../types/nuvio';

const makeStream = (id: string, title: string, subtitle = '', url?: string): StreamItem => ({
  id,
  addonId: 'fenix',
  addonName: 'FenixFlix',
  title,
  subtitle,
  url,
  quality: '1080p',
  isDirectPlayable: true,
});

const blackCloverS3E1: EpisodeVideo = {
  id: 'anilist:97940:3:1',
  season: 3,
  episode: 1,
  absoluteEpisode: 197,
  title: 'Episódio 1',
  overview: '',
  released: '',
};

test('parseStreamEpisodeTags parses T03 EP01 and absolute Ep. 197 cleanly', () => {
  const tags = parseStreamEpisodeTags({
    title: 'Black Clover T03 EP01 (Ep. 197) 1080p DUB',
    subtitle: 'FenixFlix · Full HD',
    url: 'https://cdn.example.com/black-clover/s03e01-1080p.mp4',
  });
  assert.deepEqual(tags.seasons, [3]);
  assert.ok(tags.episodes.includes(1));
  assert.ok(tags.absoluteEpisodes.includes(197));
  assert.equal(tags.hasExplicitSeason, true);
  assert.equal(tags.hasExplicitEpisode, true);
});

test('parseStreamEpisodeTags ignores resolution numbers like 1080p and year 2024', () => {
  const tags = parseStreamEpisodeTags({
    title: 'Frieren 2024 1080p x265 10bit',
    subtitle: 'AAC 2.0',
  });
  assert.deepEqual(tags.seasons, []);
  assert.deepEqual(tags.episodes, []);
  assert.deepEqual(tags.absoluteEpisodes, []);
});

test('filterAndRankStreamsForEpisode separates Black Clover T01 EP01 from T03 EP01 (Ep. 197)', () => {
  const streams = [
    makeStream('s1', 'Black Clover T01 EP01 DUB 1080p', 'FenixFlix'),
    makeStream('s2', 'Black Clover T01 EP01 LEG 1080p', 'FenixFlix'),
    makeStream('s3', 'Black Clover T03 EP01 (Ep. 197) LEG 1080p', 'FenixFlix'),
    makeStream('s4', 'Black Clover EP01 LEG 720p', 'OtherAddon'),
    makeStream('s5', 'Black Clover T03 EP02 LEG 1080p', 'FenixFlix'),
    makeStream('s6', 'Black Clover S03E01 1080p', 'OtherAddon'),
  ];

  const res = filterAndRankStreamsForEpisode(streams, blackCloverS3E1);
  assert.equal(res.hasStrictMatches, true);
  assert.deepEqual(
    res.matched.map((s) => s.id),
    ['s3', 's6'],
  );
  assert.deepEqual(
    res.mismatched.map((s) => s.id).sort(),
    ['s1', 's2', 's4', 's5'],
  );
});

test('assessStreamEpisodeMatch accepts exact absolute episode number without season tag', () => {
  const stream = makeStream('abs1', 'Black Clover Ep. 197 1080p LEG', 'FenixFlix');
  const assessment = assessStreamEpisodeMatch(stream, blackCloverS3E1);
  assert.equal(assessment.matchKind, 'exact_absolute_ep');
  assert.equal(assessment.isMismatch, false);
  assert.ok(assessment.score > 80);
});

test('filterAndRankStreamsForEpisode keeps season 1 untagged streams when no strict matches exist', () => {
  const ep1: EpisodeVideo = {
    id: 'anilist:1:1:1',
    season: 1,
    episode: 1,
    title: 'Ep 1',
    overview: '',
    released: '',
  };
  const streams = [
    makeStream('a', 'Anime S01E01 1080p'),
    makeStream('b', 'Anime S02E01 1080p'),
  ];
  const res = filterAndRankStreamsForEpisode(streams, ep1);
  assert.deepEqual(res.matched.map((s) => s.id), ['a']);
  assert.deepEqual(res.mismatched.map((s) => s.id), ['b']);
});
