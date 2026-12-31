import assert from 'node:assert/strict';
import test from 'node:test';
import { isLandscapeBannerUrl, resolveHeroFullHdSources } from './heroArtwork';

test('isLandscapeBannerUrl distinguishes backdrops from portrait covers', () => {
  assert.equal(
    isLandscapeBannerUrl('https://artworks.thetvdb.com/banners/v4/series/424536/backgrounds/64e6cbe29d9c0.jpg'),
    true,
  );
  assert.equal(
    isLandscapeBannerUrl('https://images.metahub.space/background/large/tt22248376/img'),
    true,
  );
  assert.equal(
    isLandscapeBannerUrl('https://media.kitsu.app/anime/46474/cover_image/883c308356a4db76a9c0af900ada96ed.jpg'),
    true,
  );
  assert.equal(
    isLandscapeBannerUrl('https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg'),
    true,
  );
  assert.equal(
    isLandscapeBannerUrl('https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg'),
    false,
  );
  assert.equal(
    isLandscapeBannerUrl('https://images.metahub.space/poster/large/tt5607616/img'),
    false,
  );
});

test('resolveHeroFullHdSources prioritizes TVDB and Metahub 1920x1080 backdrops over posters', () => {
  const result = resolveHeroFullHdSources(
    {
      poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx113415-LHBAeoZDIsnF.jpg',
      posterHd: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
      background: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
    },
    {
      tvdbBackground: 'https://artworks.thetvdb.com/banners/v4/series/377543/backgrounds/609cba7794bab.jpg',
      metahubBackground: 'https://images.metahub.space/background/large/tt12343534/img',
      metahubPoster: 'https://images.metahub.space/poster/large/tt12343534/img',
      kitsuPoster: 'https://media.kitsu.app/anime/42765/poster_image/orig.jpg',
    },
  );

  assert.equal(
    result.src,
    'https://artworks.thetvdb.com/banners/v4/series/377543/backgrounds/609cba7794bab.jpg',
  );
  assert.equal(
    result.previewSrc,
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
  );
  assert.equal(
    result.fallbackSrcs[0],
    'https://images.metahub.space/background/large/tt12343534/img',
  );
  assert.equal(
    result.fallbackSrcs.includes('https://images.metahub.space/poster/large/tt12343534/img'),
    true,
  );
});

test('resolveHeroFullHdSources falls back to AniList bannerImage before portrait posters', () => {
  const result = resolveHeroFullHdSources(
    {
      poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg',
      background: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587.jpg',
    },
    null,
  );

  assert.equal(result.src, 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587.jpg');
  assert.equal(result.fallbackSrcs[0], 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg');
});
