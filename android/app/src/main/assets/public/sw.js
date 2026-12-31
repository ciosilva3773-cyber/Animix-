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
    "revision": "ace9a370a4e086c912de0ba0d88c5eac"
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
    "revision": "d199b697bb3db5d0650a920e9c02a5d1"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "dd77463cb28ee2b0a66edac6eccfa72f"
  }, {
    "url": "assets/web-4OfPYzwi.js",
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
    "url": "assets/index-DAatyJx0.css",
    "revision": null
  }, {
    "url": "assets/index-BJp3mSlB.js",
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
    "url": "assets/aistudio/xperience-layout-profile_d15332e5.json",
    "revision": null
  }, {
    "url": "assets/aistudio/nuvio_redesign_prototype_85eeb59d.html",
    "revision": null
  }, {
    "url": "assets/aistudio/file_00000000f9d4920ebf0b1ba1de5dec3f_ced96e4f.png",
    "revision": null
  }, {
    "url": "assets/aistudio/file_0000000098b4920e81a3879a2456664b_0c8eb628.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261231-071340_512f6b7f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-184248_5ad5d6db.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-173204_3ca0cc99.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-135154_c8ed23c8.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-135148_5d50f42f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-135144_b7d6401e.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-104005_4d29dd6c.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-092520_67c08a04.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-090543_fb1ce061.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-090348_d4c243f7.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-084934_7b472960.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-083519_234d7e73.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-083512_b781cfaf.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-083456_0798e155.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-083448_8c7c8a3b.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-082004_ea5a60d4.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-081957_7b53abfa.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230-072928_7718c4f1.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-233006_d4215c5e.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-210535_71f423ba.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-210519_d69a36df.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-181753_52c2349b.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-181609_d5d43184.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-163411_0ee0ee68.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-163336_dfeaab6f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-152828_447e4c88.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-131853_222be0d1.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-110047_af6c1b5b.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-105933_816b7115.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-105814_2380b720.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-104047_2aa8e1bc.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-091439_e737c88c.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-091429_b5e98448.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-091125_72dcdaff.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-091104_9413a3b5.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-085941_59944f9a.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-083933_8020cd4f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-083649_d875929d.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-083137_dcef7928.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261229-073918_2008615e.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-231916_4af8d814.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-231913_aa69c3eb.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-231910_1a0877a6.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-230643_8b9e79da.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-224349_53a0ee3f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-221500_346576b2.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-210914_65099acf.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-200655_d2692c6c.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-193334_764ff68b.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-193222_fd0a7369.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-193200_55a6dcde.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-185657_e885105a.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-185654_9dc9b256.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-094632_4b3aa554.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-094628_4b90b41d.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-094246_83be0268.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-080603_bc1e1c1f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-080557_04dcea20.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-080515_5e9299d2.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-075236_afff9466.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-072957_0adeb80e.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-065017_2b2fef6a.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-064959_b5dde52e.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-064304_256367fe.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-064259_2ee442fd.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261228-064253_00240b34.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/1798636923485_15378090.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/1798597032097_73865f15.jpg",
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
    "revision": "ace9a370a4e086c912de0ba0d88c5eac"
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
