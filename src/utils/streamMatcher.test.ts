import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addonSupportsVideoId,
  assessStreamEpisodeMatch,
  buildEpisodeStreamTargetIds,
  filterAndRankStreamsForEpisode,
  getAddonStreamTimeoutMs,
  parseStreamEpisodeTags,
  selectStreamsForAutoPlay,
  shouldReplaceStreamCacheEntry,
} from './streamMatcher';
import type { EpisodeVideo, InstalledAddon, StreamItem } from '../types/nuvio';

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

test('buildEpisodeStreamTargetIds uses season-specific IDs for Season 2+ and never leaks Season 1 kitsu/metaId', () => {
  const idsWithAbs = buildEpisodeStreamTargetIds({
    type: 'series',
    metaId: 'anilist:97940',
    imdbId: 'tt7441658',
    rootIds: { anilistId: 97940, malId: 34572, kitsuId: 13209 },
    seasonIds: { anilistId: 195604, malId: 61967, kitsuId: 50024 },
    episode: { id: 'anilist:97940:2:2', season: 2, episode: 2, absoluteEpisode: 172 },
  });

  assert.ok(idsWithAbs.includes('tt7441658:2:2'));
  assert.ok(idsWithAbs.includes('kitsu:50024:2'));
  assert.ok(idsWithAbs.includes('anilist:195604:1:2'));
  assert.ok(idsWithAbs.includes('mal:61967:1:2'));
  assert.ok(idsWithAbs.includes('kitsu:13209:172'));
  assert.equal(idsWithAbs.includes('kitsu:13209:2'), false);
  assert.equal(idsWithAbs.includes('anilist:97940'), false);

  const idsWithoutAbs = buildEpisodeStreamTargetIds({
    type: 'series',
    metaId: 'anilist:97940',
    imdbId: 'tt7441658',
    rootIds: { anilistId: 97940, malId: 34572, kitsuId: 13209 },
    episode: { id: 'anilist:97940:3:2', season: 3, episode: 2, absoluteEpisode: 2 },
  });

  assert.equal(idsWithoutAbs.includes('kitsu:13209:2'), false);
  assert.equal(idsWithoutAbs.includes('anilist:97940'), false);
  assert.ok(idsWithoutAbs.includes('tt7441658:3:2'));
});

test('selectStreamsForAutoPlay never falls back to mismatched Season 1 streams on series episodes', () => {
  const s1Stream = makeStream('s1', 'Black Clover T01 EP02 DUB 1080p', 'FenixFlix');
  const s2Ep2: EpisodeVideo = {
    id: 'anilist:97940:2:2',
    season: 2,
    episode: 2,
    absoluteEpisode: 172,
    title: 'Ep 2',
    overview: '',
    released: '',
  };
  const detailed = filterAndRankStreamsForEpisode([s1Stream], s2Ep2);
  assert.equal(detailed.matched.length, 0);
  assert.equal(detailed.mismatched.length, 1);
  assert.deepEqual(selectStreamsForAutoPlay(detailed, 'series', true), []);
});

test('addonSupportsVideoId enforces manifest idPrefixes', () => {
  const m3uAddon: Pick<InstalledAddon, 'manifest'> = {
    manifest: {
      id: 'org.m3umux',
      name: 'M3U Mux',
      version: '1.0.0',
      resources: ['stream'],
      types: ['movie', 'series'],
      idPrefixes: ['tt', 'm3u'],
    },
  };
  assert.equal(addonSupportsVideoId(m3uAddon, 'series', 'tt7441658:2:2'), true);
  assert.equal(addonSupportsVideoId(m3uAddon, 'series', 'kitsu:50024:2'), false);
  assert.equal(addonSupportsVideoId(m3uAddon, 'series', 'anilist:195604:1:2'), false);
});

test('buildEpisodeStreamTargetIds uses imdbSeason when TVDB groups sequel under higher season', () => {
  const ids = buildEpisodeStreamTargetIds({
    type: 'series',
    metaId: 'anilist:21745',
    imdbId: 'tt1480925',
    rootIds: { anilistId: 21745, malId: 35247, kitsuId: 13268, imdbId: 'tt1480925', imdbSeason: 5 },
    episode: {
      id: 'anilist:21745:1:1',
      season: 1,
      episode: 1,
      absoluteEpisode: 1,
      imdbId: 'tt1480925',
      imdbSeason: 5,
      imdbEpisode: 1,
    },
  });

  assert.ok(ids.includes('tt1480925:5:1'));
  assert.ok(ids.includes('anilist:21745:1:1'));
  assert.ok(ids.includes('mal:35247:1:1'));
  assert.ok(ids.includes('kitsu:13268:1'));
  assert.equal(ids.includes('tt1480925:1:1'), false);
  assert.equal(ids.includes('kitsu:13268:62'), false);
});

test('filterAndRankStreamsForEpisode matches imdbSeason streams like T05 EP01 for Owarimonogatari 2nd Season', () => {
  const ep1: EpisodeVideo = {
    id: 'anilist:21745:1:1',
    season: 1,
    episode: 1,
    absoluteEpisode: 1,
    imdbId: 'tt1480925',
    imdbSeason: 5,
    imdbEpisode: 1,
    title: 'Mayoi Hell - Part 1',
    overview: '',
    released: '',
  };
  const streams = [
    makeStream('owari', 'FenixFlix 1080p', 'Owarimonogatari 2nd Season · T05 EP01 · Legendado'),
    makeStream('wrongSeason', 'FenixFlix 1080p', 'Tsukimonogatari · T03 EP01 · Legendado'),
  ];
  const res = filterAndRankStreamsForEpisode(streams, ep1);
  assert.equal(res.hasStrictMatches, true);
  assert.deepEqual(res.matched.map((s) => s.id), ['owari']);
  assert.deepEqual(res.mismatched.map((s) => s.id), ['wrongSeason']);
});

test('parseStreamEpisodeTags parses FrostStream middle-dot T01·E01 format cleanly', () => {
  const parsed = parseStreamEpisodeTags({
    title: 'FrostStream 720p',
    subtitle: '🎬 Naruto · 🥏 T01·E01 · 🍥 Otakulogia · 🌎 Português',
    url: 'https://froststream.cc/series/v1.abc',
  });
  assert.deepEqual(parsed.seasons, [1]);
  assert.deepEqual(parsed.episodes, [1]);
  assert.equal(parsed.hasExplicitSeason, true);
  assert.equal(parsed.hasExplicitEpisode, true);
});

test('shouldReplaceStreamCacheEntry prevents incomplete responses from overwriting fresh complete cache', () => {
  const now = 1_000_000;
  const full = {
    ts: now - 10_000,
    streams: [makeStream('a', 'FenixFlix 1080p'), makeStream('b', 'FrostStream 720p')],
    incomplete: false,
  };
  const partialTimeout = {
    ts: now,
    streams: [makeStream('a', 'FenixFlix 1080p')],
    incomplete: true,
  };
  assert.equal(shouldReplaceStreamCacheEntry(full, partialTimeout, now), false);

  const empty = { ts: now, streams: [], incomplete: true };
  assert.equal(shouldReplaceStreamCacheEntry(partialTimeout, empty, now), false);

  const freshComplete = {
    ts: now,
    streams: [makeStream('a', 'FenixFlix 1080p'), makeStream('b', 'FrostStream 720p')],
    incomplete: false,
  };
  assert.equal(shouldReplaceStreamCacheEntry(partialTimeout, freshComplete, now), true);
  assert.equal(shouldReplaceStreamCacheEntry(undefined, partialTimeout, now), true);
});

test('getAddonStreamTimeoutMs grants generous timeout for FrostStream cold starts', () => {
  assert.ok(getAddonStreamTimeoutMs('com.froststream') >= 25000);
  assert.ok(getAddonStreamTimeoutMs('com.fenixflix') < getAddonStreamTimeoutMs('com.froststream'));
});

