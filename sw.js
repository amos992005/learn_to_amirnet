/* =========================================================================
   Amirnet 134 — Service Worker
   -------------------------------------------------------------------------
   Versioning rules (learned from the 2026-12-02 outage):
     1. ONE cache name, derived from the injected build id. Never a mix.
     2. The shell is cached ATOMICALLY: if any required file fails to fetch,
        the whole install is rejected and nothing is written. A half-cached
        app shell is what produces "old app.js + new index.html".
     3. On activate every other amirnet cache is deleted.
     4. Network-first for navigation, so a new deploy is picked up on reload;
        cache-first only as an offline fallback.
   ========================================================================= */

// Two DISTINCT sentinels, rewritten by the deploy workflow:
//   s/BUILD_ID_PLACEHOLDER/<sha>/        -> the cache version
//   s/IS_DEV_BUILD/RELEASE_BUILD/        -> flips the dev guard off
// They must stay distinct. A build once shipped with the injected SHA also used
// as the dev comparison, so IS_DEV was permanently true and the Service Worker
// silently never installed — the very fallback meant to deliver fixes.
const BUILD_ID = "BUILD_ID_PLACEHOLDER";
const BUILD_CHANNEL = "IS_DEV_BUILD";
const CACHE_NAME = "amirnet134-" + BUILD_ID;
const IS_DEV = BUILD_CHANNEL !== "RELEASE_BUILD";   // dev until the deploy flips it

// Files that MUST all be present for a coherent app. If one fails, install fails.
const PRECACHE_ASSETS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "assets/styles.css",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/apple-touch-icon.png",
  "data/connectors.js",
  "data/quizlet-words.js",
  "data/past_exams.js",
  "data/translation-overrides.js",
  "data/translation-classification.json",
  "js/app.js",
  "js/config.js",
  "js/watchdog.js",
  "js/sw-boot.js",
  "js/store.js",
  "js/ui.js",
  "js/quiz.js",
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
  "js/modules/random-quiz.js",
];

self.addEventListener("install", (event) => {
  // In dev (no injected build id) do not precache at all — better no SW than a wrong one.
  if (IS_DEV) return;
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // all-or-nothing: a single failure rejects install() and nothing is kept.
      // cache:"reload" bypasses the HTTP disk cache, otherwise this re-caches the
      // exact stale bytes the browser already had and the "update" is a no-op.
      await Promise.all(PRECACHE_ASSETS.map((url) =>
        fetch(new Request(url, { cache: "reload" })).then((res) => {
          if (!res.ok) throw new Error("precache failed: " + url + " (" + res.status + ")");
          return cache.put(url, res);
        })
      ));
    }).then(() => self.skipWaiting())
      .catch((err) => {
        // leave no partial cache behind
        return caches.delete(CACHE_NAME).then(() => { throw err; });
      })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.indexOf("amirnet134-") === 0 && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;               // never touch cross-origin
  if (url.pathname.includes("/api/") || url.pathname.includes("/rest/v1/")) return;

  // version.json / build-info: always network, never serve stale metadata
  if (url.pathname.endsWith("version.json") || url.pathname.endsWith("build-info.js")) {
    event.respondWith(fetch(req, { cache: "no-store" }).catch(() => caches.match(req)));
    return;
  }

  // Navigations: network first so a fresh deploy wins, offline falls back to shell
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match("./") || caches.match("index.html")))
    );
    return;
  }

  // Static assets: NETWORK FIRST, cache as the offline fallback only.
  //
  // Why not cache-first: with a broken file cached, a returning visitor kept the
  // broken app.js indefinitely. Proof (real Chromium, warm cache): the server was
  // never even asked for js/app.js — caches.match() answered from the stale entry,
  // and even after the new worker deleted that cache the HTTP disk cache
  // (max-age=600) still returned the old bytes. Network-first makes a deploy win
  // on the very next load, which is what a recovery path must guarantee.
  event.respondWith(
    fetch(new Request(req, { cache: "no-cache" }))
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || Response.error()))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data && event.data.type === "GET_BUILD") {
    event.source && event.source.postMessage({ type: "BUILD", build: BUILD_ID });
  }
});
