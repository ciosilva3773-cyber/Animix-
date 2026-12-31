import { MetaPreview } from '../types/nuvio';

export interface HeroArtworkCache {
  imdbId?: string;
  metahubBackground?: string;
  metahubPoster?: string;
  tvdbBackground?: string;
  tvdbPoster?: string;
  kitsuCover?: string;
  kitsuPoster?: string;
  logo?: string;
}

export interface HeroFullHdSources {
  src?: string;
  previewSrc?: string;
  fallbackSrcs: string[];
}

function normalizeUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function upgradeCandidateUrl(url?: string | null): string | undefined {
  const trimmed = normalizeUrl(url);
  if (!trimmed) return undefined;
  if (trimmed.includes('anilistcdn/media/anime/cover/')) {
    return trimmed.replace(/\/cover\/(?:small|medium)\//i, '/cover/large/');
  }
  if (trimmed.includes('media.kitsu.') && trimmed.includes('/poster_images/')) {
    return trimmed.replace(/\/(?:tiny|small|medium|large)\.jpg$/i, '/original.jpg');
  }
  if (trimmed.includes('media.kitsu.') && trimmed.includes('/cover_images/')) {
    return trimmed.replace(/\/(?:tiny|small|medium|large)\.(?:jpg|jpeg|png)$/i, '/original.jpg');
  }
  if (trimmed.includes('metahub.space/poster/')) {
    return trimmed.replace(/\/poster\/(?:small|medium)\//i, '/poster/large/');
  }
  if (trimmed.includes('metahub.space/background/')) {
    return trimmed.replace(/\/background\/(?:small|medium)\//i, '/background/large/');
  }
  return trimmed;
}

/**
 * Returns true if the URL looks like a dedicated widescreen backdrop/banner
 * rather than a small portrait cover reused as a fallback background.
 */
export function isLandscapeBannerUrl(url?: string | null): boolean {
  const trimmed = normalizeUrl(url);
  if (!trimmed) return false;
  if (/anilistcdn\/media\/anime\/cover\//i.test(trimmed)) return false;
  if (/media\.kitsu\..*\/poster_image/i.test(trimmed)) return false;
  if (/metahub\.space\/poster\//i.test(trimmed)) return false;
  if (/thetvdb\.com\/.*\/posters\//i.test(trimmed)) return false;
  return (
    /thetvdb\.com\/.*\/(?:backgrounds|fanart)\//i.test(trimmed) ||
    /metahub\.space\/background\//i.test(trimmed) ||
    /media\.kitsu\..*\/cover_image/i.test(trimmed) ||
    /anilistcdn\/media\/anime\/banner\//i.test(trimmed) ||
    /image\.tmdb\.org\/t\/p\/original\//i.test(trimmed) ||
    /\/(?:background|backdrop|fanart|banner)\//i.test(trimmed)
  );
}

/**
 * Prioritizes genuine Full HD (1920x1080+) hero artwork sources in order:
 * 1. TheTVDB Fanart (1920x1080, verified from api.ani.zip)
 * 2. Metahub background large (1920x1080, via IMDb ID)
 * 3. Kitsu original cover (up to 3072x984)
 * 4. Slide's own landscape banner (e.g. AniList bannerImage)
 * 5. High-res posters as safe fallback (Metahub 780x1170 -> TVDB 680x1000 -> Kitsu/AniList)
 */
export function resolveHeroFullHdSources(
  slide: Pick<MetaPreview, 'background' | 'posterHd' | 'poster'>,
  cachedArt?: HeroArtworkCache | null,
): HeroFullHdSources {
  const ordered: string[] = [];
  const push = (url?: string | null) => {
    const upgraded = upgradeCandidateUrl(url);
    if (upgraded && !ordered.includes(upgraded)) {
      ordered.push(upgraded);
    }
  };

  const slideBg = upgradeCandidateUrl(slide.background);
  const slidePoster = upgradeCandidateUrl(slide.posterHd || slide.poster);

  // 1. True Full HD 16:9 fanart/backgrounds
  push(cachedArt?.tvdbBackground);
  push(cachedArt?.metahubBackground);

  // 2. Slide's own landscape banner if it is actually a backdrop (not a cover fallback)
  if (slideBg && isLandscapeBannerUrl(slideBg)) {
    push(slideBg);
  }

  // 3. Kitsu ultra-wide original cover
  push(cachedArt?.kitsuCover);

  // 4. Non-standard background URL (if distinct from poster)
  if (slideBg && slideBg !== slidePoster) {
    push(slideBg);
  }

  // 5. Highest-resolution portrait posters as safe fallbacks
  push(cachedArt?.metahubPoster);
  push(cachedArt?.tvdbPoster);
  push(cachedArt?.kitsuPoster);
  push(slidePoster);
  push(slide.poster);

  const src = ordered[0];
  const fallbackSrcs = ordered.slice(1);
  // Instant preview uses already-known poster/bg while Full HD downloads
  const previewSrc =
    slidePoster && slidePoster !== src
      ? slidePoster
      : slideBg && slideBg !== src
        ? slideBg
        : undefined;

  return { src, previewSrc, fallbackSrcs };
}
