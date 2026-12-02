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
    console.error(err);
    main.append(el("div", { class: "card" },
      el("h2", {}, "משהו השתבש"),
      el("p", { class: "muted small" }, String(err.message)),
      el("button", { class: "btn primary", onclick: () => go("dashboard") }, "חזרה ללוח הבקרה")));
  }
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
