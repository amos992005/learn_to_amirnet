/* =========================================================================
   Amirnet 134 — Service Worker (Single-Build Cache-First with Safe Fallback)
   ========================================================================= */

// INJECTED_BY_BUILD: Build ID and Precache Assets List
const BUILD_ID = "9e6f17a";
const CACHE_NAME = "amirnet134-" + BUILD_ID;

const PRECACHE_ASSETS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "assets/styles.css",
  "assets/icon-192.svg",
  "assets/icon-512.svg",
  "assets/apple-touch-icon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/apple-touch-icon.png",
  "data/version.json",
  "data/build-info.js",
  "data/connectors.js",
  "data/quizlet-words.js",
  "data/past_exams.js",
  "data/translation-overrides.js",
  "data/translation-classification.json",
  "js/sw-register.js",
  "js/app.js",
  "js/store.js",
  "js/ui.js",
  "js/quiz.js",
  "js/config.js",
  "js/normalize.js",
  "js/text.js",
  "js/timing.js",
  "js/modules/dashboard.js",
  "js/modules/path.js",
  "js/modules/vocab.js",
  "js/modules/exam.js",
  "js/modules/sim.js",
  "js/modules/settings.js",
  "js/modules/addword.js",
  "js/modules/random-quiz.js"
];

// Install: precache all required assets
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Fetch and cache all assets individually so a single 404 does not fail entire installation
      await Promise.allSettled(
        PRECACHE_ASSETS.map(async (asset) => {
          try {
            const response = await fetch(asset, { cache: "no-cache" });
            if (response && response.ok) {
              await cache.put(asset, response);
            }
          } catch (e) {
            console.warn("Precache failed for asset:", asset, e);
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

// Activate: clean up older caches immediately
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key.startsWith("amirnet134-") && key !== CACHE_NAME) {
            console.log("Removing old cache:", key);
            return caches.delete(key);
          }
        })
      )
    ).then(() => self.clients.claim())
  );
});

// Fetch: Strategy
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Never cache Supabase, APIs, or cross-origin requests
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache API or sync endpoints
  if (url.pathname.includes("/api/") || url.pathname.includes("/rest/v1/")) {
    return;
  }

  // Version check (version.json): always network-first with cache fallback
  if (url.pathname.endsWith("version.json")) {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(() => caches.match(req))
    );
    return;
  }

  // HTML navigation requests: network-first with cache fallback
  if (req.mode === "navigate" || req.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(() => caches.match("./") || caches.match("index.html"))
    );
    return;
  }

  // Static assets (JS, CSS, data, images): Cache-first with network fallback
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok && req.method === "GET") {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      });
    })
  );
});

// Handle skipWaiting message from client
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
