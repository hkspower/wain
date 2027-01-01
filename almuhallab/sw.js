/* النوخذة service worker — precache the app shell. Page navigations are network-first, so a deployed
   page reaches the visitor at once, and after three silent seconds the copy on the device is shown;
   other same-origin files are served from cache and refreshed in the background. */
"use strict";

const CACHE = "nokhatha-v55";
const ASSETS = [
  "./",
  "index.html",
  "en/",
  "404.html",
  "nokhatha.html",
  "nokha1.html",
  "nizam.html",
  "safi.html",
  "xbrl.html",
  "delivery.html",
  "%D8%AA%D8%B5%D9%85%D9%8A%D9%85-%D9%85%D9%88%D8%A7%D9%82%D8%B9/",
  "%D8%AA%D8%B7%D8%A8%D9%8A%D9%82%D8%A7%D8%AA-%D8%A7%D9%84%D8%AC%D9%88%D8%A7%D9%84/",
  "%D9%85%D9%88%D8%B8%D9%81-%D8%B0%D9%83%D8%A7%D8%A1-%D8%A7%D8%B5%D8%B7%D9%86%D8%A7%D8%B9%D9%8A/",
  "%D8%AA%D8%B5%D9%85%D9%8A%D9%85-%D8%B4%D8%B9%D8%A7%D8%B1/",
  "manifest.webmanifest",
  "icon.svg",
  "logo.svg",
  "favicon.svg",
  "almuhallab-code.svg",
  "work/sporta.webp",
  "work/wain.webp",
  "work/night-racers.webp",
  "work/q-arena.webp",
  "work/saud-the-fighter.webp",
  "work/saud-anime.webp",
  "fonts/alexandria-arabic.woff2",
  "fonts/alexandria-latin.woff2",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // One entry that cannot be fetched (a page behind sign-in answers 401) must not
      // stop the rest. addAll() rejects the whole install on any single failure, and
      // the service worker then never activated on the live site.
      return Promise.all(ASSETS.map(function (url) {
        return fetch(url, { cache: "reload" }).then(function (res) {
          if (res && res.ok) return cache.put(url, res);
        }).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    // A file the install could not fetch (a signal that drops half way) is carried over from the
    // copy before it: the old copy was deleted here, and the tools no longer opened offline.
    caches.open(CACHE).then(function (fresh) {
      return Promise.all(ASSETS.map(function (url) {
        return fresh.match(url).then(function (hit) {
          return hit || caches.match(url).then(function (old) { if (old) return fresh.put(url, old); });
        });
      }));
    }).catch(function () {}).then(function () {
      return caches.keys();
    }).then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The console stands behind a password on the server: it is asked for there, and never kept here.
  if (/\/admin(\.html|\/.*)?$/.test(url.pathname)) return;

  // Page navigations go to the network first. The cache answers only when the network cannot, so a
  // page that was just deployed is what the visitor sees. (Cache-first here kept returning the last
  // copy seen, until a second visit.)
  if (req.mode === "navigate") {
    const kept = function () { return caches.match(req, { ignoreSearch: true }); };
    const live = fetch(req, { cache: "reload" }).then(function (res) {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    });
    event.respondWith(new Promise(function (done) {
      // A signal that is there and lets nothing through: the app stood blank for as long as the
      // request hung, with its page on the device. After three seconds that page is shown, and
      // the request goes on behind it to bring the next one.
      setTimeout(function () { kept().then(function (hit) { if (hit) done(hit); }); }, 3000);
      live.then(done, function () {
        // Offline: the page itself if it was cached, then the same address with its .html
        // (/nokhatha is a rewrite on the server, and there is no server), otherwise the app shell.
        kept().then(function (hit) {
          return hit || caches.match(url.pathname.replace(/\/$/, "") + ".html");
        }).then(function (hit) { return hit || caches.match("index.html"); }).then(done);
      });
    }));
    event.waitUntil(live.catch(function () {}));
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      // Stale-while-revalidate: serve the cache immediately, refresh it in the background.
      const refresh = fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || refresh;
    })
  );
});
