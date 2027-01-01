/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7b16fee0'], (function (workbox) { 'use strict';

  self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    }
  });

  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "version.json",
    "revision": "be5537e5e1008f81a52ea18e6c636b0a"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "3a1cb95614683438eabab7ef710cc9c5"
  }, {
    "url": "pwa-512x512.png",
    "revision": "641fa7fbc81ffcbb91fa1d26de3dc490"
  }, {
    "url": "pwa-192x192.png",
    "revision": "4983ea1d9914771503d1e94288af2969"
  }, {
    "url": "index.html",
    "revision": "8ee28b07245178f16b946f26344174e1"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "dd77463cb28ee2b0a66edac6eccfa72f"
  }, {
    "url": "assets/web-CKFXZ57j.js",
    "revision": null
  }, {
    "url": "assets/sticker_anime_shock_1798452910039-BowYGfE7.jpg",
    "revision": null
  }, {
    "url": "assets/sticker_anime_popcorn_1798452910134-BUIxAsdk.jpg",
    "revision": null
  }, {
    "url": "assets/sticker_anime_laugh_1798452911465-BcghNH1r.jpg",
    "revision": null
  }, {
    "url": "assets/sticker_anime_hype_1798452910049-DOYnmFCh.jpg",
    "revision": null
  }, {
    "url": "assets/sticker_anime_cry_1798452910034-Dt6c1tJe.jpg",
    "revision": null
  }, {
    "url": "assets/sticker_anime_cinema_1798452910848-DeWw36Sw.jpg",
    "revision": null
  }, {
    "url": "assets/index-gnbDGzco.js",
    "revision": null
  }, {
    "url": "assets/index-BBaWpA3w.css",
    "revision": null
  }, {
    "url": "assets/ratings/rating_trakt.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_tmdb.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_rotten_tomatoes_rotten.svg",
    "revision": null
  }, {
    "url": "assets/ratings/rating_rotten_tomatoes_rotten.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_rotten_tomatoes_certified.svg",
    "revision": null
  }, {
    "url": "assets/ratings/rating_rotten_tomatoes_certified.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_rotten_tomatoes.svg",
    "revision": null
  }, {
    "url": "assets/ratings/rating_rotten_tomatoes.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_metacritic.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_mal.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_letterboxd.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_imdb.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_audience_verified_hot.svg",
    "revision": null
  }, {
    "url": "assets/ratings/rating_audience_verified_hot.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_audience_stale.svg",
    "revision": null
  }, {
    "url": "assets/ratings/rating_audience_stale.png",
    "revision": null
  }, {
    "url": "assets/ratings/rating_audience_score.svg",
    "revision": null
  }, {
    "url": "assets/ratings/rating_audience_score.png",
    "revision": null
  }, {
    "url": "assets/icons/trakt_tv_favicon.svg",
    "revision": null
  }, {
    "url": "assets/icons/trakt_logo_wordmark.svg",
    "revision": null
  }, {
    "url": "assets/icons/trailer_play_button.svg",
    "revision": null
  }, {
    "url": "assets/icons/simkl_logo_wordmark.svg",
    "revision": null
  }, {
    "url": "assets/icons/simkl_logo_glyph.svg",
    "revision": null
  }, {
    "url": "assets/icons/mdblist_logo.svg",
    "revision": null
  }, {
    "url": "assets/icons/library_add_plus.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_subtitles.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_source.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_play.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_pause.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_episodes.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_audio_filled.svg",
    "revision": null
  }, {
    "url": "assets/icons/ic_player_aspect_ratio.svg",
    "revision": null
  }, {
    "url": "assets/brand/launch_symbol.png",
    "revision": null
  }, {
    "url": "assets/brand/jellyfin_logo.png",
    "revision": null
  }, {
    "url": "assets/brand/introdb_favicon.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_rose_gold.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_original.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_graphite.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_gold.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_emerald.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_copper.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark_arctic_blue.png",
    "revision": null
  }, {
    "url": "assets/brand/app_logo_wordmark.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_rose_gold.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_original.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_graphite.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_gold.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_emerald.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_copper.png",
    "revision": null
  }, {
    "url": "assets/brand/app_icon_arctic_blue.png",
    "revision": null
  }, {
    "url": "assets/brand/animix-logo.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "dd77463cb28ee2b0a66edac6eccfa72f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "4983ea1d9914771503d1e94288af2969"
  }, {
    "url": "pwa-512x512.png",
    "revision": "641fa7fbc81ffcbb91fa1d26de3dc490"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "3a1cb95614683438eabab7ef710cc9c5"
  }, {
    "url": "version.json",
    "revision": "be5537e5e1008f81a52ea18e6c636b0a"
  }, {
    "url": "manifest.webmanifest",
    "revision": "d3e2abf65afa67d0983d266bb91d9a8f"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/auth\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
