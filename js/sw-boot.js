/* =========================================================================
   sw-boot.js — Service Worker registration and update checks.

   WHY THIS IS A SEPARATE CLASSIC SCRIPT (not part of app.js):
   During the 2026-12-02 outage, a SyntaxError in js/app.js meant the module
   never executed — so anything living inside it could not run, including the
   SW registration and update check. That is precisely backwards: the code
   responsible for *delivering a fix* was inside the code that was broken.
   A visitor with the broken build could never receive the repair.

   As a classic script it always runs, regardless of the app module's health.
   ========================================================================= */
(function () {
  "use strict";

  if (!("serviceWorker" in navigator)) return;

  var SW_URL = "sw.js";
  var UPDATE_INTERVAL_MS = 60 * 60 * 1000;   // hourly while the tab is open
  var reloading = false;

  /* ---- ?reset-cache=1 escape hatch (never touches localStorage) ---- */
  var params = new URLSearchParams(location.search);
  if (params.get("reset-cache") === "1") {
    (async function () {
      try {
        var regs = await navigator.serviceWorker.getRegistrations();
        for (var i = 0; i < regs.length; i++) await regs[i].unregister();
        if ("caches" in window) {
          var keys = await caches.keys();
          for (var j = 0; j < keys.length; j++) await caches.delete(keys[j]);
        }
      } catch (e) { /* best effort */ }
      location.replace(location.pathname + "?nocache=" + Date.now());
    })();
    return;
  }

  /* ---- when a new worker takes over, reload ONCE so the new asset wins ---- */
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  window.addEventListener("load", function () {
    navigator.serviceWorker.register(SW_URL, { scope: "./", updateViaCache: "none" })
      .then(function (reg) {
        window.__swReg = reg;

        // A waiting worker means a newer build is already staged: activate it.
        if (reg.waiting && navigator.serviceWorker.controller) {
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        }

        reg.addEventListener("updatefound", function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", function () {
            if (nw.state === "installed" && navigator.serviceWorker.controller) {
              // staged and ready — hand over, controllerchange reloads
              nw.postMessage({ type: "SKIP_WAITING" });
            }
          });
        });

        // Periodic + on-focus update checks
        setInterval(function () { reg.update().catch(function () {}); }, UPDATE_INTERVAL_MS);
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") reg.update().catch(function () {});
        });

        // Watchdog escape hatch: if boot health fails, force an update check.
        window.__amirnetForceUpdate = function () {
          return reg.update().catch(function () {});
        };
      })
      .catch(function (err) {
        console.warn("[sw] registration failed:", err && err.message);
      });
  });
})();
