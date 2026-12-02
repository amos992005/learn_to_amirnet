/* =========================================================================
   sw-register.js — Standalone PWA / Service Worker Lifecycle & Auto-Updater
   Independent of app modules — runs even if an application module fails.
   ========================================================================= */

(function () {
  // 1. Check for ?reset-cache=1 escape hatch
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("reset-cache") === "1") {
    (async () => {
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) await r.unregister();
        }
        if ("caches" in window) {
          const keys = await caches.keys();
          for (const k of keys) await caches.delete(k);
        }
      } catch (e) {
        console.warn("reset-cache failed:", e);
      }
      window.location.replace(window.location.pathname);
    })();
    return;
  }

  // 2. Request persistent storage where available
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // 3. Register Service Worker
  if (!("serviceWorker" in navigator)) return;

  let swReg = null;
  let updateBannerShown = false;

  function showUpdateBanner() {
    if (updateBannerShown) return;
    updateBannerShown = true;
    const banner = document.createElement("div");
    banner.className = "update-banner";
    banner.setAttribute(
      "style",
      "position:fixed;bottom:20px;inset-inline-start:50%;transform:translateX(-50%);background:linear-gradient(135deg,#0ea5e9,#6366f1);color:#fff;padding:12px 20px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,0.5);z-index:99999;display:flex;align-items:center;gap:12px;font-size:14px;font-weight:700"
    );
    banner.innerHTML = `
      <span>✨ גרסה חדשה זמינה!</span>
      <button class="btn sm" style="background:#fff;color:#0b1020;font-weight:800;border:0;padding:6px 14px;border-radius:8px;cursor:pointer">רענן עכשיו</button>
    `;

    banner.querySelector("button").onclick = () => {
      if (window.__amirnet && window.__amirnet.save) {
        window.__amirnet.save(true);
      }
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "SKIP_WAITING" });
      }
      setTimeout(() => window.location.reload(), 200);
    };

    document.body.appendChild(banner);
  }

  function handleUpdateReady() {
    if (updateBannerShown) return;
    // Check if user is in an active session
    let inSession = false;
    try {
      const raw = localStorage.getItem("amirnet134:v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.session) inSession = true;
      }
    } catch (e) {}

    if (!inSession) {
      showUpdateBanner();
    } else {
      showUpdateBanner();
    }
  }

  window.addEventListener("load", async () => {
    try {
      swReg = await navigator.serviceWorker.register("sw.js", { scope: "./" });
      swReg.update().catch(() => {});

      swReg.addEventListener("updatefound", () => {
        const newWorker = swReg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            handleUpdateReady();
          }
        });
      });
    } catch (err) {
      console.warn("SW registration error:", err);
    }

    // Controller change reload
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!refreshing) {
        refreshing = true;
        let inSession = false;
        try {
          const raw = localStorage.getItem("amirnet134:v1");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.session) inSession = true;
          }
        } catch (e) {}
        if (!inSession) {
          window.location.reload();
        }
      }
    });

    // Version.json fallback poller
    async function checkVersion() {
      try {
        if (swReg) swReg.update().catch(() => {});
        const res = await fetch("data/version.json?t=" + Date.now(), { cache: "no-store" });
        if (res.ok) {
          const info = await res.json();
          const currentStampEl = document.querySelector(".build-stamp");
          const currentText = currentStampEl ? currentStampEl.textContent : "";
          if (info && info.commit && currentText && !currentText.includes(info.commit)) {
            handleUpdateReady();
          }
        }
      } catch (e) {}
    }

    setInterval(checkVersion, 10 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkVersion();
    });
  });
})();
