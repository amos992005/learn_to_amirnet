/* =========================================================================
   app.js — router + shell
   ========================================================================= */
import * as S from "./store.js";
import { el, $$, initTTS, toast } from "./ui.js";
import * as dashboard from "./modules/dashboard.js";
import * as path from "./modules/path.js";
import * as vocab from "./modules/vocab.js";
import * as exam from "./modules/exam.js";
import * as sim from "./modules/sim.js";
import * as settings from "./modules/settings.js";
import * as randomQuiz from "./modules/random-quiz.js";
import { BUILD_STAMP } from "./config.js";

const ROUTES = {
  dashboard: { title: "לוח בקרה", icon: "🏠", mod: dashboard },
  path: { title: "מסלול יומי", icon: "🎯", mod: path, navTo: "dashboard" },
  random: { title: "בוחן אקראי", icon: "🎲", mod: randomQuiz, navTo: "dashboard" },
  vocab: { title: "אוצר מילים", icon: "📚", mod: vocab },
  study: { title: "תרגול", icon: "⚡", mod: vocab, navTo: "vocab" },
  exams: { title: "מבחני מאל\"ו", icon: "📝", mod: exam },
  sim: { title: "סימולציה", icon: "⏱", mod: sim },
  settings: { title: "גיבוי וסנכרון", icon: "⚙️", mod: settings },
};

const main = document.getElementById("view");
const sideNav = document.getElementById("side-nav");
const mobileNav = document.getElementById("mobile-nav");
const h1 = document.getElementById("page-title");
const sub = document.getElementById("page-sub");

if (!main) {
  // allow import in headless tests without the page shell
  console.warn("app shell not found — skipping boot");
} else {
  boot();
}

function boot() {
  // never let PWA plumbing abort the boot
  try { Promise.resolve(initPWA()).catch(function (e) { console.warn("initPWA failed:", e); }); }
  catch (e) { console.warn("initPWA threw:", e); }
initTTS();

/* ---------------------------------------------------------------- router */
function parseHash() {
  const raw = (location.hash || "#/dashboard").replace(/^#\/?/, "");
  const [route, qs] = raw.split("?");
  const params = {};
  if (qs) new URLSearchParams(qs).forEach((v, k) => { params[k] = v; });
  return { route: ROUTES[route] ? route : "dashboard", params };
}

function go(route, params = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    q.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  location.hash = `#/${route}${q.toString() ? "?" + q.toString() : ""}`;
}

function coerce(params) {
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === "string" && (v.startsWith("{") || v.startsWith("["))) {
      try { out[k] = JSON.parse(v); } catch { out[k] = v; }
    } else if (k === "sectionNo" || k === "timed") out[k] = +v;
    else out[k] = v;
  }
  return out;
}

function renderRoute() {
  const { route, params } = parseHash();
  const cfg = ROUTES[route];
  clearKeyboard();
  main.innerHTML = "";
  main.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: "instant" });

  h1.textContent = cfg.title;
  sub.textContent = SUBTITLES[route] || "";
  document.title = `${cfg.title} · Amirnet 134`;

  // nav highlight
  const activeKey = cfg.navTo || route;
  $$("[data-nav]").forEach((b) => b.classList.toggle("active", b.dataset.nav === activeKey));

  try {
    cfg.mod.render(main, go, coerce(params));
  } catch (err) {
    console.error("Render error in route [" + route + "]:", err);
    renderErrorBoundary(main, err, () => renderRoute());
  }
}

function renderErrorBoundary(container, err, retryFn) {
  container.innerHTML = "";
  const errMessage = err?.stack || err?.message || String(err);
  
  const copyDiagBtn = el("button", {
    class: "btn sm",
    onclick: async () => {
      const diag = `Amirnet 134 Error Report:
Route: ${location.hash}
Date: ${new Date().toISOString()}
UserAgent: ${navigator.userAgent}
Error: ${errMessage}`;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(diag);
          toast("פרטי השגיאה הועתקו ללוח", "ok");
        } else {
          prompt("העתק פרטי שגיאה:", diag);
        }
      } catch (e) {
        prompt("העתק פרטי שגיאה:", diag);
      }
    }
  }, "📋 העתק פרטי שגיאה (Copy diagnostics)");

  const reloadBtn = el("button", {
    class: "btn sm primary",
    onclick: () => {
      if (typeof retryFn === "function") retryFn();
      else window.location.reload();
    }
  }, "🔄 נסה שוב (Reload)");

  const resetCacheBtn = el("button", {
    class: "btn sm",
    style: "background:#334155;color:#fff",
    onclick: async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) await r.unregister();
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          for (const k of keys) await caches.delete(k);
        }
      } catch (e) {}
      window.location.replace(window.location.pathname + "?v=" + Date.now());
    }
  }, "🧹 איפוס מטמון (Reset app cache - keeps data)");

  const panel = el("div", {
    class: "card error-boundary",
    style: "max-width:680px;margin:30px auto;border:2px solid #ef4444;background:#18101a;padding:24px;border-radius:16px;box-shadow:0 12px 30px rgba(239,68,68,0.2)"
  },
    el("div", { class: "row", style: "gap:10px;margin-bottom:12px;color:#f87171;font-weight:800;font-size:18px" },
      el("span", {}, "⚠️"),
      el("span", {}, "שגיאה בטעינת המסך")),
    el("p", { class: "small", style: "color:#fca5a5;line-height:1.6;margin:0 0 16px" },
      "אירעה שגיאה בעיבוד הנתונים במסך זה. הנתונים שלכם שמורים. ניתן לנסות לטעון מחדש או לאפס את מטמון האפליקציה."),
    el("pre", {
      style: "background:#09050d;border:1px solid #3b111a;color:#fca5a5;padding:12px;border-radius:8px;font-size:12px;overflow-x:auto;direction:ltr;text-align:left;max-height:180px;margin:0 0 16px"
    }, errMessage),
    el("div", { class: "row", style: "gap:10px;flex-wrap:wrap" },
      reloadBtn,
      copyDiagBtn,
      resetCacheBtn)
  );

  container.append(panel);
}

const SUBTITLES = {
  dashboard: "המסלול היומי שלך לפטור ב-134",
  vocab: "EN → HE · זיהוי פסיבי בלבד",
  study: "",
  path: "3 שלבים ביום · קבוצות של 10 · 100% לפני שמתקדמים",
  exams: "4 נוסחי בחינות רשמיות · 285 שאלות",
  sim: "בתנאי בחינה אמיתיים",
  settings: "קוד סנכרון, גיבוי, הגדרות",
};

/* ------------------------------------------------------------- keyboard */
function clearKeyboard() {
  window.__triageKeys = null;
  window.__reflexKeys = null;
  window.__quizKeys = null;
}

document.addEventListener("keydown", (e) => {
  if (e.target.matches?.("input,textarea,select")) return;
  if (window.__quizKeys) return window.__quizKeys(e);
  if (window.__triageKeys) return window.__triageKeys(e);
  if (window.__reflexKeys) return window.__reflexKeys(e);
  // global shortcuts
  if (e.key === "g") { window.__gPressed = true; setTimeout(() => { window.__gPressed = false; }, 700); return; }
  if (window.__gPressed) {
    const map = { h: "dashboard", d: "path", v: "vocab", e: "exams", s: "sim" };
    if (map[e.key]) { e.preventDefault(); window.__gPressed = false; go(map[e.key]); }
  }
});

/* ----------------------------------------------------------------- boot */
function buildNav() {
  const items = ["dashboard", "vocab", "exams", "sim", "settings"];
  // the daily path lives inside the dashboard tab (its own route, same nav slot)
  sideNav.innerHTML = "";
  mobileNav.innerHTML = "";
  for (const key of items) {
    const r = ROUTES[key];
    sideNav.append(el("button", {
      class: "nav-btn", dataset: { nav: key }, onclick: () => go(key),
    }, el("span", { class: "ic" }, r.icon), el("span", {}, r.title)));
    mobileNav.append(el("button", {
      dataset: { nav: key }, onclick: () => go(key),
    }, el("span", { class: "ic" }, r.icon), el("span", {}, r.title)));
  }
}

function refreshBadges() {
  const due = S.dueCounts();
  const btn = sideNav.querySelector('[data-nav="vocab"]');
  if (!btn) return;
  btn.querySelector(".badge-n")?.remove();
  const hard = S.statusCounts().hard;
  if (due.total) btn.append(el("span", { class: "badge-n" }, String(due.total)));
}

buildNav();
renderRoute();
refreshBadges();

// tell the watchdog this boot is genuinely healthy
if (typeof window.__amirnetAlive === "function") window.__amirnetAlive();

window.addEventListener("hashchange", () => { renderRoute(); refreshBadges(); });
S.on("cards", refreshBadges);
S.on("exams", refreshBadges);
S.on("reset", () => { renderRoute(); refreshBadges(); });

// Flush pending writes immediately when switching tabs or closing the window
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    S.save(true);
  }
});
window.addEventListener("pagehide", () => {
  S.save(true);
});

// expose a few helpers for debugging in the console
window.__amirnet = { go, reset: S.resetAll, state: S.getState, exportCode: S.exportCode, importCards: S.importCards, path: S.path };
}

/* ------------------------------------------------------------- PWA & Auto-Update */
async function initPWA() {
  // 1. Check for ?reset-cache=1 escape hatch
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("reset-cache") === "1") {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const r of regs) await r.unregister();
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        for (const k of keys) await caches.delete(k);
      }
      // Strip query param and reload cleanly
      window.location.replace(window.location.pathname);
      return;
    } catch (e) {
      console.warn("reset-cache failed:", e);
    }
  }

  // 2. Request persistent storage where available (helps protect against iOS ITP)
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // 3. Register Service Worker (relative path for subpath compatibility)
  let swReg = null;
  if ('serviceWorker' in navigator) {
    try {
      swReg = await navigator.serviceWorker.register("sw.js", { scope: "./" });
      
      // Check for updates on startup
      swReg.update().catch(() => {});

      // On update found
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

    // When a new service worker takes control, reload at most once — and never
    // while the learner is reading something. A reload used to be possible on
    // the results/review screen (session is cleared the moment a set is
    // finished), which looked like the app "throwing them home". A results
    // screen is not a session, so getSession() could not see it. We now refuse
    // to reload on any results/review/day-complete screen and just offer the
    // banner instead.
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      if (S.getSession()) return;                     // mid-drill: never
      if (document.querySelector(".qlist, #day-complete-card, .card.success")) {
        showUpdateBanner();                           // let the learner choose
        return;
      }
      window.location.reload();
    });
  }

  // 4. Fallback version check via version.json
  async function checkVersion() {
    try {
      if (swReg) swReg.update().catch(() => {});
      const res = await fetch("data/version.json?t=" + Date.now(), { cache: "no-store" });
      if (res.ok) {
        const info = await res.json();
        // If current commit is known and differs from remote
        if (info && info.commit && BUILD_STAMP && BUILD_STAMP.commit &&
            info.commit !== BUILD_STAMP.commit && BUILD_STAMP.commit !== "dev") {
          handleUpdateReady();
        }
      }
    } catch (e) {}
  }

  // Periodic check every 10 minutes
  setInterval(checkVersion, 10 * 60 * 1000);

  // Check on tab visible
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      checkVersion();
    }
  });
}

let updateBannerShown = false;
function handleUpdateReady() {
  if (updateBannerShown) return;
  const sess = S.getSession();

  // If NOT in active session, auto-reload once on next idle/visibility
  if (!sess) {
    // If user is just looking at dashboard/vocab, prompt or auto-apply gracefully
    showUpdateBanner();
  } else {
    // In active session: flush session immediately, show banner to let user decide
    S.save(true);
    showUpdateBanner();
  }
}

function showUpdateBanner() {
  if (updateBannerShown) return;
  updateBannerShown = true;
  const banner = el("div", {
    class: "update-banner",
    style: "position:fixed;bottom:20px;inset-inline-start:50%;transform:translateX(-50%);background:linear-gradient(135deg,#0ea5e9,#6366f1);color:#fff;padding:12px 20px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,0.5);z-index:99999;display:flex;align-items:center;gap:12px;font-size:14px;font-weight:700"
  },
    el("span", {}, "✨ גרסה חדשה זמינה!"),
    el("button", {
      class: "btn sm",
      style: "background:#fff;color:#0b1020;font-weight:800;border:0;padding:6px 14px",
      onclick: () => {
        S.save(true);
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: "SKIP_WAITING" });
        }
        setTimeout(() => window.location.reload(), 200);
      }
    }, "רענן עכשיו")
  );
  document.body.append(banner);
}
