/* =========================================================================
   store.js — single source of truth (localStorage) + SRS engine
   Amirnet 134
   ========================================================================= */
import { CORE_WORDS, CONNECTORS } from "../data/vocab.js";
import { QUIZLET_WORDS } from "../data/quizlet-words.js";
import { EXAMS } from "../data/past_exams.js";
import { secsForQuestions } from "./timing.js";
import { CONFIG, wordsPerDayFor } from "./config.js";

const KEY = "amirnet134:v1";
const DAY = 86400000;

// Bumped whenever the persisted shape changes (migrations land in Task 3).
export const SCHEMA_VERSION = 3;

/* ---------------------------------------------------------------- utils */
export const todayISO = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

export const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const normEn = (s) =>
  (s || "").toString().trim().toLowerCase().replace(/\s+/g, " ").replace(/[.,;:!?]+$/, "");

/* --------------------------------------------------------------- state */
const defaultState = () => ({
  version: 1,
  createdAt: Date.now(),
  settings: {
    examDate: new Date(Date.now() + 35 * DAY).toISOString().slice(0, 10),
    planStart: todayISO(),
    dailyGoal: 60,
    reflexSeconds: 4,
    dailyQuota: 30,
    cumulativeSize: 30,
    sound: true,
    ttsRate: 0.95,
    name: "",
  },
  cards: {},        // id -> { st, due, ivl, reps, lapses, lastAt, seenAt, src, en, he, pos, ex, exHe }
  imported: {},     // normKey -> card  (Quizlet / manual)
  stats: { triaged: 0, reviews: 0, correct: 0, wrong: 0, byDay: {} },
  exams: {},        // examId -> { sectionNo: {answers:{}, score, total, doneAt, secs} }
  practice: {},     // kind -> {attempts, correct}
  plan: {},         // dayIndex -> true
  flags: {},        // examId:sectionNo -> {questionNo:true}
  lastSession: null,
  path: null,       // daily mastery path (see path engine below)
});

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return { ...defaultState(), ...parsed,
             settings: { ...defaultState().settings, ...(parsed.settings || {}) },
             stats: { ...defaultState().stats, ...(parsed.stats || {}) } };
  } catch (e) {
    console.warn("state load failed", e);
    return defaultState();
  }
}

let saveTimer = null;
export function save(immediate = false) {
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn(e); } };
  if (immediate) { clearTimeout(saveTimer); write(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 180);
}

export const getState = () => state;

export function resetAll() {
  state = defaultState();
  save(true);
  emit("reset");
}

/* ------------------------------------------------------------ event bus */
const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt)?.delete(fn);
}
export function emit(evt, payload) {
  (listeners.get(evt) || []).forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } });
  (listeners.get("*") || []).forEach((fn) => { try { fn(evt, payload); } catch (e) { console.error(e); } });
}

/* --------------------------------------------------------------- decks */
export const CORE = CORE_WORDS.map((w) => ({ ...w, deck: "core" }));
export const CONN = CONNECTORS.map((w) => ({ ...w, deck: "connectors" }));
export const QUIZLET = QUIZLET_WORDS.map((w) => ({ ...w, deck: "quizlet" }));

export function allCards() {
  // Static banks first (core -> connectors -> Quizlet CSV), then user imports.
  // De-duplicate by normalized English so every term exists exactly once.
  const seen = new Set();
  const base = [];
  for (const c of [...CORE, ...CONN, ...QUIZLET]) {
    const key = normEn(c.en);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    base.push(c);
  }
  const extra = Object.values(state.imported || {}).map((c) => ({ ...c, deck: "imported" }));
  return base.concat(extra.filter((c) => c.en && !seen.has(normEn(c.en))));
}

export const cardById = (id) => allCards().find((c) => c.id === id);

export const stOf = (id) => (state.cards[id] || {}).st || 0;   // 0 unseen,1 hard,2 refresh,3 mastered

export const statusCounts = () => {
  const cards = allCards();
  const c = { total: cards.length, unseen: 0, hard: 0, refresh: 0, mastered: 0 };
  for (const card of cards) {
    const s = state.cards[card.id]?.st || 0;
    if (s === 1) c.hard++;
    else if (s === 2) c.refresh++;
    else if (s === 3) c.mastered++;
    else c.unseen++;
  }
  return c;
};

/* --------------------------------------------------------------- units */
export const UNIT_SIZE = 40;

export function buildUnits() {
  const units = [];
  const core = CORE;
  for (let i = 0; i < core.length; i += UNIT_SIZE) {
    const slice = core.slice(i, i + UNIT_SIZE);
    units.push({
      id: `u${i / UNIT_SIZE + 1}`,
      title: `יחידה ${i / UNIT_SIZE + 1}`,
      sub: `${slice.length} מילות NITE · ${slice[0].en} → ${slice[slice.length - 1].en}`,
      cards: slice,
      kind: "core",
    });
  }
  units.push({
    id: "conn", title: "מילות קישור VIP", sub: `${CONN.length} מילות קישור אקדמיות`,
    cards: CONN, kind: "connectors",
  });
  return units;
}

export function deckCards(kind) {
  const cards = allCards();
  if (kind === "hard") return cards.filter((c) => state.cards[c.id]?.st === 1);
  if (kind === "refresh") return cards.filter((c) => state.cards[c.id]?.st === 2);
  if (kind === "mastered") return cards.filter((c) => state.cards[c.id]?.st === 3);
  if (kind === "unseen") return cards.filter((c) => !state.cards[c.id]?.st);
  if (kind === "all") return cards;
  const u = buildUnits().find((x) => x.id === kind);
  return u ? u.cards : cards;
}

/* ---------------------------------------------------------------- SRS */
// Learner model: 3 states. 🟢 mastered = archived (long leash), 🟡 refresh = light SRS, 🔴 hard = intensive SRS.
const SRS = {
  1: { steps: [1, 2, 4, 7, 12], label: "שינון אינטנסיבי" },
  2: { steps: [2, 5, 10, 21], label: "רענון" },
  3: { steps: [14, 30, 60, 120], label: "מאומת" },
};

export function grade(id, st, { fromQuiz = false } = {}) {
  const now = Date.now();
  const prev = state.cards[id] || {};
  const card = cardById(id) || {};
  const next = {
    ...prev,
    en: card.en, he: card.he, pos: card.pos, ex: card.ex, exHe: card.exHe, src: card.src || "core",
    st,
    seenAt: prev.seenAt || now,
    lastAt: now,
    reps: (prev.reps || 0) + 1,
  };
  if (!prev.seenAt) state.stats.triaged = (state.stats.triaged || 0) + 1;

  if (st === 3) {
    next.lapses = prev.lapses || 0;
    next.ivl = prev.ivl && prev.st >= 3 ? Math.min(prev.ivl * 2, 240) : SRS[3].steps[0];
    next.due = now + next.ivl * DAY;
  } else if (st === 2) {
    next.ivl = SRS[2].steps[Math.min((prev.st === 2 ? (prev.reps || 0) : 0), SRS[2].steps.length - 1)];
    next.due = now + next.ivl * DAY;
  } else {
    // hard: intensive — due again today / very soon
    next.lapses = (prev.lapses || 0) + (fromQuiz ? 1 : 0);
    next.ivl = fromQuiz ? 0 : SRS[1].steps[0];
    next.due = fromQuiz ? now : now + 0.6 * DAY;
  }
  state.cards[id] = next;
  touchDay();
  save();
  emit("cards", { id, st });
  return next;
}

/** Quiz result -> automatic traffic light. */
export function reflexResult(id, correct) {
  const prevSt = stOf(id);
  if (correct) {
    state.stats.correct = (state.stats.correct || 0) + 1;
    if (prevSt === 1) {
      // promoting out of intensive on a correct reflex answer
      return grade(id, 2);
    }
    return grade(id, Math.max(prevSt, 2));
  }
  state.stats.wrong = (state.stats.wrong || 0) + 1;
  return grade(id, 1, { fromQuiz: true });
}

export function dueCounts() {
  const now = Date.now();
  const res = { hard: 0, refresh: 0, mastered: 0, total: 0 };
  for (const c of allCards()) {
    const s = state.cards[c.id];
    if (!s) continue;
    if ((s.due || 0) <= now) {
      res.total++;
      if (s.st === 1) res.hard++;
      else if (s.st === 2) res.refresh++;
      else if (s.st === 3) res.mastered++;
    }
  }
  return res;
}

export function dueCards() {
  const now = Date.now();
  return allCards()
    .filter((c) => { const s = state.cards[c.id]; return s && (s.due || 0) <= now; })
    .sort((a, b) => (state.cards[a.id].due || 0) - (state.cards[b.id].due || 0));
}

function touchDay() {
  const d = todayISO();
  state.stats.byDay = state.stats.byDay || {};
  state.stats.byDay[d] = (state.stats.byDay[d] || 0) + 1;
}

/* --------------------------------------------------------- quiz builders */
export function buildReflexQuestions(cards, n = 12) {
  const pool = allCards();
  return shuffle(cards).slice(0, n).map((card) => {
    const distractors = shuffle(
      pool.filter((c) => normEn(c.he) !== normEn(card.he) && normEn(c.en) !== normEn(card.en))
    ).slice(0, 3);
    const options = shuffle([card, ...distractors]);
    return {
      id: card.id,
      en: card.en,
      he: card.he,
      options: options.map((o) => o.he),
      ans: options.findIndex((o) => normEn(o.he) === normEn(card.he)),
    };
  });
}

/** Build EN→HE multiple-choice questions: shuffled questions + shuffled distinct options. */
export function buildQuizQuestions(cards, { pool = null } = {}) {
  const src = pool && pool.length >= 8 ? pool : allCards();
  const usedHe = new Set();
  return shuffle(cards).map((card) => {
    const seen = new Set([normEn(card.he)]);
    usedHe.forEach((h) => { if (seen.size < 3) seen.add(h); });
    const candidates = shuffle(src.filter((c) => !seen.has(normEn(c.he)) && normEn(c.en) !== normEn(card.en)));
    const distractors = [];
    for (const d of candidates) {
      if (distractors.length >= 3) break;
      if (seen.has(normEn(d.he))) continue;
      seen.add(normEn(d.he));
      distractors.push(d);
    }
    const opts = shuffle([card, ...distractors]);
    return {
      id: card.id, en: card.en, he: card.he, ex: card.ex, pos: card.pos,
      options: opts.map((o) => o.he),
      ans: opts.findIndex((o) => o.id === card.id),
    };
  });
}

/* -------------------------------------------------------------- exams */
export function examProgress(examId) {
  return state.exams[examId] || {};
}

export function saveExamSection(examId, sectionNo, payload) {
  state.exams[examId] = state.exams[examId] || {};
  const prev = state.exams[examId][sectionNo] || {};
  state.exams[examId][sectionNo] = {
    ...prev, ...payload, doneAt: Date.now(),
  };
  touchDay();
  save();
  emit("exams", { examId, sectionNo });
}

export function practiceStat(kind, correct) {
  state.practice[kind] = state.practice[kind] || { attempts: 0, correct: 0 };
  state.practice[kind].attempts++;
  if (correct) state.practice[kind].correct++;
  touchDay();
  save();
}

/* -------------------------------------------------------- word saving */
/** 1-click saver used during exam review. */
export function saveWord(en) {
  const clean = (en || "").trim().replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, "");
  if (!clean || clean.length < 2) return null;
  const key = normEn(clean);
  const existing = allCards().find((c) => normEn(c.en) === key);
  if (existing) {
    grade(existing.id, 1);
    existing.__isNew = false;
    return existing;
  }
  const card = {
    id: "i" + uid(), en: clean, he: "(הוסיפו תרגום)", pos: "—",
    ex: "", exHe: "", src: "saved", deck: "imported", addedAt: Date.now(),
  };
  state.imported[key] = card;
  grade(card.id, 1);
  emit("cards", { id: card.id, st: 1 });
  return card;
}

/* -------------------------------------------------------------- import */
/** Parse Quizlet "export" text: term<TAB>definition, or custom delimiter, one pair per line. */
export function parseQuizletText(text, { delimiter = "\t" } = {}) {
  const rows = [];
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  for (const raw of lines) {
    const line = raw.replace(/\u200e|\u200f/g, "").trim();
    if (!line) continue;
    let parts;
    if (delimiter === "auto") {
      // Quizlet export uses TAB; fall back to common separators
      if (line.includes("\t")) parts = line.split("\t");
      else if (line.includes(" | ")) parts = line.split(" | ");
      else if (/^\s*[^,]+,\s*\S/.test(line)) parts = [line.slice(0, line.indexOf(",")), line.slice(line.indexOf(",") + 1)];
      else parts = line.split(/\s{3,}/);
    } else {
      parts = line.split(delimiter);
    }
    if (parts.length < 2) continue;
    const en = parts[0].trim();
    const he = parts.slice(1).join(delimiter === "\t" ? "\t" : "$").trim();
    if (!en || !he) continue;
    rows.push([en, he]);
  }
  return rows;
}

/** Import parsed pairs. Returns {added, updated, skipped}. */
export function importCards(rows, { deckName = "Quizlet" } = {}) {
  let added = 0, updated = 0, skipped = 0;
  const existing = new Map(allCards().map((c) => [normEn(c.en), c]));
  for (const [rawEn, rawHe] of rows) {
    const key = normEn(rawEn);
    if (!key) { skipped++; continue; }
    const he = String(rawHe).trim();
    if (existing.has(key)) {
      const c = existing.get(key);
      if (c.deck === "imported") { state.imported[key].he = he; updated++; }
      else { skipped++; }
      continue;
    }
    const card = {
      id: "q" + uid(), en: String(rawEn).trim(), he, pos: "—", ex: "", exHe: "",
      src: "quizlet", deck: "imported", tag: deckName, addedAt: Date.now(),
    };
    state.imported[key] = card;
    existing.set(key, card);
    added++;
  }
  save(true);
  emit("cards", { imported: added });
  return { added, updated, skipped };
}

export function importJSON(payload) {
  if (!payload || typeof payload !== "object") throw new Error("קובץ לא תקין");
  if (payload.settings || payload.cards || payload.imported) {
    // full backup restore
    const incoming = payload;
    state = {
      ...defaultState(),
      ...incoming,
      settings: { ...defaultState().settings, ...(incoming.settings || {}) },
      stats: { ...defaultState().stats, ...(incoming.stats || {}) },
      cards: { ...(incoming.cards || {}) },
      imported: { ...(incoming.imported || {}) },
    };
    save(true);
    emit("reset");
    return { restored: true };
  }
  if (Array.isArray(payload.cards)) {
    const rows = payload.cards.map((c) => [c.term || c.en || c.word, c.definition || c.he || c.meaning])
      .filter((r) => r[0] && r[1]);
    return importCards(rows, { deckName: payload.title || "JSON import" });
  }
  throw new Error("לא נמצאו כרטיסים בקובץ");
}

export function exportJSON() {
  return JSON.stringify({ ...state, exportedAt: Date.now(), app: "amirnet134" }, null, 1);
}

/** Compact share code (base64 of a trimmed export). */
export function exportCode() {
  const light = {
    v: 1, s: state.settings,
    c: Object.fromEntries(Object.entries(state.cards).map(([k, v]) => [k, [v.st, v.due, v.ivl || 0, v.reps || 0]])),
    i: Object.values(state.imported).map((c) => [c.en, c.he, c.id]),
    st: state.stats, ex: state.exams, pl: state.plan,
  };
  const json = JSON.stringify(light);
  return btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code) {
  const json = decodeURIComponent(escape(atob(String(code).trim())));
  const light = JSON.parse(json);
  if (!light || light.v !== 1) throw new Error("קוד לא תקין");
  state.settings = { ...state.settings, ...(light.s || {}) };
  state.stats = light.st || state.stats;
  state.exams = light.ex || {};
  state.plan = light.pl || {};
  state.imported = {};
  for (const [en, he, id] of light.i || []) state.imported[normEn(en)] = { id, en, he, pos: "—", ex: "", exHe: "", src: "quizlet", deck: "imported" };
  state.cards = {};
  for (const [id, [st, due, ivl, reps]] of Object.entries(light.c || {})) {
    state.cards[id] = { st, due, ivl, reps };
  }
  save(true);
  emit("reset");
  return { cards: Object.keys(state.cards).length, imported: Object.keys(state.imported).length };
}

/* =========================================================================
   DAILY MASTERY PATH ENGINE
   -------------------------------------------------------------------------
   Day N  ->  explicit day plan (30 words on days 1–2, 40 from day 3)
   Stage 1: chunks of 10 -> learn -> 10/10 quiz -> next chunk -> end-of-day boss
   Stage 2: cumulative rotating quiz over previous days (count/mistake aware)
   Stage 3: daily real-exam practice set from data/past_exams.js
   ========================================================================= */

export const CHUNK_SIZE = CONFIG.chunkSize;

/**
 * Canonical study order.
 *
 * The first 358 entries keep the legacy ordering (core A–Z, then connectors
 * A–Z) so days 1–2 — already studied — never change. New Quizlet CSV words
 * come next, then user-imported cards. IDs, not array positions, are stored
 * in the day plan.
 */
export function pathCards() {
  const byEn = (a, b) => a.en.localeCompare(b.en, "en");
  const cards = allCards();
  const core = cards.filter((c) => c.deck === "core").sort(byEn);
  const conn = cards.filter((c) => c.deck === "connectors").sort(byEn);
  const quizlet = cards.filter((c) => c.deck === "quizlet").sort(byEn);
  const extra = cards.filter((c) => c.deck === "imported" && c.he && !/^\(/.test(c.he)).sort(byEn);
  return [...core, ...conn, ...quizlet, ...extra];
}

/**
 * The pre-CSV study order (core A–Z, connectors A–Z, imports A–Z).
 * Used only to migrate a learner's existing progress into the new plan.
 */
function legacyPathCards() {
  const byEn = (a, b) => a.en.localeCompare(b.en, "en");
  const cards = allCards();
  const core = cards.filter((c) => c.deck === "core").sort(byEn);
  const conn = cards.filter((c) => c.deck === "connectors").sort(byEn);
  const extra = cards.filter((c) => c.deck === "imported" && c.he && !/^\(/.test(c.he)).sort(byEn);
  return [...core, ...conn, ...extra];
}

/** The old fixed quota, used only to reconstruct pre-migration day plans. */
function legacyQuota() {
  const q = Math.round((state.settings.dailyQuota || 30) / CHUNK_SIZE) * CHUNK_SIZE;
  return Math.max(10, Math.min(100, q));
}

/** Configured words for `day` (30 on days 1–2, 40 from day 3 by default). */
export function quota(day = 1) {
  const q = Math.round(wordsPerDayFor(day) / CHUNK_SIZE) * CHUNK_SIZE;
  return Math.max(CHUNK_SIZE, Math.min(200, q));
}

/**
 * A day is frozen once it can no longer be re-planned safely:
 * days 1–2 are always pinned (already studied), plus any day with progress.
 */
function isDayFrozen(day) {
  if (day <= 2) return true;
  const p = path();
  const d = p.days[day];
  if (d && (d.done || d.s1 || d.s2 || d.s3 || d.at)) return true;
  return Object.keys(p.chunks).some((k) => k.startsWith(`${day}:`));
}

/**
 * Build the explicit day plan. Frozen days keep their exact ID lists; all
 * remaining cards are distributed over the future days by config quota.
 */
function buildDayPlan() {
  const p = path();
  const orderedIds = pathCards().map((c) => c.id);
  const oldDays = p.plan && Array.isArray(p.plan.days) ? p.plan.days : null;
  const frozen = new Map();

  if (oldDays) {
    for (const d of oldDays) {
      if (isDayFrozen(d.day)) frozen.set(d.day, d.ids.slice());
    }
  } else {
    // First run / migration from the pre-CSV app. Reconstruct the old plan
    // (legacy order + fixed legacy quota) and freeze every day that already
    // has progress, so no completed day changes even if it was beyond day 2.
    const legacyIds = legacyPathCards().map((c) => c.id);
    const lq = legacyQuota();
    const legacyDays = [];
    for (let i = 0; i < legacyIds.length; i += lq) {
      legacyDays.push({ day: legacyDays.length + 1, ids: legacyIds.slice(i, i + lq) });
    }
    for (const d of legacyDays) {
      if (d.day <= 2 || isDayFrozen(d.day)) frozen.set(d.day, d.ids.slice());
    }
    // A brand-new learner still gets the configured days 1–2 (30 + 30).
    if (!frozen.has(1)) frozen.set(1, orderedIds.slice(0, quota(1)));
    if (!frozen.has(2)) {
      const q1 = quota(1), q2 = quota(2);
      frozen.set(2, orderedIds.slice(q1, q1 + q2));
    }
  }

  const reserved = new Set([...frozen.values()].flat());
  const pool = orderedIds.filter((id) => !reserved.has(id));
  const maxFrozen = Math.max(0, ...frozen.keys());
  const days = [];
  let i = 0, day = 1;

  while (day <= maxFrozen || i < pool.length) {
    if (frozen.has(day)) {
      days.push({ day, ids: frozen.get(day) });
    } else {
      const q = quota(day);
      days.push({ day, ids: pool.slice(i, i + q) });
      i += q;
    }
    day++;
    if (day > 2000) break; // safety valve
  }

  const newWordsEndDay = days.reduce((last, d) => (d.ids.length ? d.day : last), 0);
  p.plan = {
    version: 1,
    days,
    generatedAt: Date.now(),
    newWordsEndDay: CONFIG.newWordsEndDay || newWordsEndDay,
  };
  return p.plan;
}

/** Return the stored plan, rebuilding only when new cards need a home. */
function ensurePlan() {
  const p = path();
  if (p.plan && Array.isArray(p.plan.days) && p.plan.days.length) {
    const assigned = new Set(p.plan.days.flatMap((d) => d.ids));
    const complete = pathCards().every((c) => assigned.has(c.id));
    if (complete) return p.plan;
  }
  return buildDayPlan();
}

/** Day 1..N -> { day, ids }. The explicit, stable-ID day plan. */
export function dayAssignment() {
  return ensurePlan().days.map((d) => ({ day: d.day, ids: d.ids.slice() }));
}

export const maxPathDay = () => Math.max(1, ensurePlan().days.length);

export function dayWords(day) {
  const a = ensurePlan().days.find((d) => d.day === day);
  return a ? a.ids.map((id) => cardById(id)).filter(Boolean) : [];
}

/* ------------------------------------------------------------- state */
function freshPath() {
  return {
    version: 3,
    quota: quota(1),
    plan: null,     // { version, days:[{day,ids}], generatedAt, newWordsEndDay }
    chunks: {},   // "day:chunkIdx" -> true (quiz passed 10/10)
    days: {},     // day -> { s1, s2, s3, done, at }
    words: {},    // id -> { cc: cumulativeQuizCount, mc: mistakeCount, last: "ok"|"miss", at }
    cumul: {},    // day -> [ids] frozen selection for that day
    exam: {},     // day -> { examId, sectionNo, parts:[...] }
    stats: { chunkQuizzes: 0, cumulativeQuizzes: 0, bossQuizzes: 0, examSets: 0 },
  };
}

export function path() {
  if (!state.path || typeof state.path !== "object") state.path = freshPath();
  const p = state.path;
  // migrate / repair light shapes
  p.chunks = p.chunks || {}; p.days = p.days || {}; p.words = p.words || {};
  p.cumul = p.cumul || {}; p.exam = p.exam || {}; p.stats = p.stats || freshPath().stats;
  if (p.plan === undefined) p.plan = null;
  return p;
}

export function savePath() { save(true); emit("path"); }

/**
 * Called when config or the bank changed: re-plan FUTURE days only.
 * Frozen days (1–2 and anything with progress) keep their exact word IDs.
 */
export function shiftPath() {
  const p = path();
  p.quota = quota(1);
  buildDayPlan();
  for (const key of Object.keys(p.cumul)) if (!isDayFrozen(+key)) delete p.cumul[key];
  for (const key of Object.keys(p.exam)) if (!isDayFrozen(+key)) delete p.exam[key];
  savePath();
}

export function dayMeta(day) {
  const p = path();
  const d = p.days[day] || {};
  return {
    day,
    s1: !!d.s1, s2: !!d.s2, s3: !!d.s3, done: !!d.done,
    startedAt: d.at || null,
  };
}

export function markStage(day, stage, value = true) {
  const p = path();
  p.days[day] = p.days[day] || {};
  p.days[day][stage] = value;
  if (stage === "s1" && value) p.days[day].s1At = Date.now();
  if (stage === "s2" && value) p.days[day].s2At = Date.now();
  if (stage === "s3" && value) p.days[day].s3At = Date.now();
  savePath();
  return p.days[day];
}

/** All three stages done -> day complete -> next day unlocks. */
export function completeDayIfReady(day) {
  const m = dayMeta(day);
  const s2ok = m.s2 || cumulativePool(day).length === 0;   // day 1 has nothing to rotate
  if (m.s1 && s2ok && m.s3 && !m.done) {
    path().days[day].done = true;
    path().days[day].doneAt = Date.now();
    state.plan = state.plan || {};
    state.plan[day] = true;
    savePath();
    emit("plan");
    return true;
  }
  return false;
}

/** First day that is not 100% complete (capped by available days). */
export function currentDay() {
  const max = maxPathDay();
  const p = path();
  for (let d = 1; d <= max; d++) if (!p.days[d]?.done) return d;
  return max;
}

export const isDayUnlocked = (day) => day <= currentDay();
export const isDayComplete = (day) => !!path().days[day]?.done;
export const completedDays = () => Object.keys(path().days).filter((d) => path().days[d].done).map(Number).sort((a, b) => a - b);

/* --------------------------------------------------- stage 1: chunks */
export function dayChunks(day) {
  const words = dayWords(day);
  const p = path();
  const out = [];
  for (let i = 0; i < words.length; i += CHUNK_SIZE) {
    const idx = i / CHUNK_SIZE;
    const cards = words.slice(i, i + CHUNK_SIZE);
    out.push({
      idx, no: idx + 1, day, cards,
      key: `${day}:${idx}`,
      done: !!p.chunks[`${day}:${idx}`],
    });
  }
  return out;
}

export function chunkDone(day, idx) { return !!path().chunks[`${day}:${idx}`]; }

export function markChunkDone(day, idx) {
  path().chunks[`${day}:${idx}`] = true;
  path().stats.chunkQuizzes = (path().stats.chunkQuizzes || 0) + 1;
  for (const c of (dayChunks(day)[idx]?.cards || [])) grade(c.id, 3);
  savePath();
}

export function unmarkChunk(day, idx) { delete path().chunks[`${day}:${idx}`]; savePath(); }

/** Next chunk to study in a day, or null when the day's chunks are all done. */
export function nextChunk(day) {
  const cs = dayChunks(day);
  return cs.find((c) => !c.done) || null;
}

export const chunksDoneCount = (day) => dayChunks(day).filter((c) => c.done).length;

/** Stage 1 is complete when every chunk is ✅ (or the day has no words). */
export function stage1Ready(day) {
  const cs = dayChunks(day);
  return cs.length > 0 && cs.every((c) => c.done);
}

export function recordWordResult(id, correct) {
  const p = path();
  p.words[id] = p.words[id] || { cc: 0, mc: 0, last: null, at: 0 };
  const w = p.words[id];
  if (correct) reflexResult(id, true); else { reflexResult(id, false); w.mc = (w.mc || 0) + 1; }
  w.last = correct ? "ok" : "miss";
  w.at = Date.now();
  savePath();
}

/* ------------------------------------------- stage 2: cumulative quiz */
/** Every card from days completed strictly before `day`. */
export function cumulativePool(day) {
  const out = [];
  for (const d of completedDays()) {
    if (d >= day) continue;
    for (const c of dayWords(d)) out.push(c);
  }
  return out;
}

export function cumulativeSelection(day) {
  const p = path();
  if (p.cumul[day]) return p.cumul[day].map((id) => cardById(id)).filter(Boolean);
  const size = Math.max(10, Math.min(50, state.settings.cumulativeSize || 30));
  const learned = cumulativePool(day);
  if (!learned.length) return [];
  const score = (c) => {
    const w = p.words[c.id] || {};
    return { cc: w.cc || 0, mc: w.mc || 0 };
  };
  // tier 1: least cumulative exposures · tier 2: more mistakes · tier 3: longest since seen
  const sorted = learned.slice().sort((a, b) => {
    const A = score(a), B = score(b);
    if (A.cc !== B.cc) return A.cc - B.cc;
    if (A.mc !== B.mc) return B.mc - A.mc;
    return (p.words[a.id]?.at || 0) - (p.words[b.id]?.at || 0);
  });
  const take = sorted.slice(0, size);
  // slight randomization inside the lowest tier only
  const lowest = take.length ? score(take[take.length - 1]).cc : 0;
  const low = take.filter((c) => score(c).cc === lowest);
  const rest = take.filter((c) => score(c).cc !== lowest);
  const picked = [...shuffle(low), ...rest].slice(0, size).map((c) => c.id);
  p.cumul[day] = picked;
  savePath();
  return picked.map((id) => cardById(id)).filter(Boolean);
}

export function recordCumulative(day, results) {
  // results: [{ id, correct }]
  const p = path();
  for (const r of results) {
    if (!r || !r.id) continue;
    p.words[r.id] = p.words[r.id] || { cc: 0, mc: 0, last: null, at: 0 };
    p.words[r.id].cc = (p.words[r.id].cc || 0) + 1;
    p.words[r.id].last = r.correct ? "ok" : "miss";
    p.words[r.id].at = Date.now();
    if (!r.correct) p.words[r.id].mc = (p.words[r.id].mc || 0) + 1;
  }
  p.stats.cumulativeQuizzes = (p.stats.cumulativeQuizzes || 0) + 1;
  savePath();
}

export function cumulativeCoverage() {
  const p = path();
  const learned = [];
  for (const d of completedDays()) for (const c of dayWords(d)) learned.push(c.id);
  const seen = learned.filter((id) => (p.words[id]?.cc || 0) > 0).length;
  return { learned: learned.length, tested: seen };
}

/* --------------------------------------------- stage 3: daily exam set */
const KIND_PLAN = [
  [{ kind: "sc", n: 4 }, { kind: "rs", n: 4 }],   // 8 — the classic mini-section
  [{ kind: "rc", n: 5 }],                          // 5 — one unseen passage
  [{ kind: "sc", n: 3 }, { kind: "rs", n: 3 }],    // 6
  [{ kind: "sc", n: 5 }],                          // 5
  [{ kind: "rc", n: 5 }],                          // 5
  [{ kind: "rs", n: 5 }],                          // 5
  [{ kind: "sc", n: 4 }, { kind: "rc", n: 5 }],    // 9
];

function sectionQuestions(section) {
  return [...(section.completions || []), ...(section.restatements || []),
          ...(section.texts || []).flatMap((t) => t.questions || [])];
}

/* ------------------------------------------- question difficulty (134+) */
/**
 * NITE writes each section easy → hard, so a question's position inside its
 * section is the most reliable difficulty signal we hold. Vocabulary abstractness
 * adds a secondary nudge: a stem built from tricky academic words is harder than
 * a homely one at the same position.
 */
const HARD_WORDS = new Set([
  "ambiguous","arbitrary","assumption","coherent","compelling","comprehensive","consequently",
  "contradict","controversial","conventional","cumulative","decisive","demonstrate","derive",
  "diminish","discrepancy","distinctive","elaborate","empirical","equivocal","explicit",
  "facilitate","fundamental","hypothesis","implication","implicit","inconsistent","inevitable",
  "infer","inherent","justify","nevertheless","notwithstanding","objective","paradox",
  "plausible","predominant","presumably","profound","prominent","proponents","refute",
  "reinforce","reluctant","scrutiny","significant","subsequent","substantial","sufficient",
  "undermine","unprecedented","valid","whereas","albeit","nonetheless","inevitably",
]);

/** 0..1 — higher is harder. Section-relative position dominates. */
export function difficultyOf(q, { sectionSize = 0 } = {}) {
  const size = sectionSize || q.__sectionSize || 20;
  const pos = Math.max(0, Math.min(1, (q.n - 1) / Math.max(1, size - 1)));
  const words = String(q.stem || "").toLowerCase().match(/[a-z][a-z'-]+/g) || [];
  const hard = words.filter((w) => HARD_WORDS.has(w)).length;
  const vocab = Math.min(1, hard / 2);
  // RC questions sit at the end of a section and are inherently heavier
  const kindBump = q.kind === "rc" ? 0.12 : q.kind === "rs" ? 0.05 : 0;
  return Math.min(1, 0.65 * pos + 0.28 * vocab + kindBump);
}

/** Annotate a question set with difficulty and a section size. */
function annotate(set) {
  const counts = {};
  for (const x of set) counts[`${x.examId}:${x.sectionNo}`] = (counts[`${x.examId}:${x.sectionNo}`] || 0) + 1;
  return set.map((x) => ({
    ...x,
    difficulty: +difficultyOf(x.q, { sectionSize: counts[`${x.examId}:${x.sectionNo}`] }).toFixed(3),
  }));
}

/** Every sc/rs/rc question in the bank, difficulty-annotated. */
export function questionBank() {
  const all = [];
  for (const ex of EXAMS) for (const s of ex.sections) {
    const size = (s.completions?.length || 0) + (s.restatements?.length || 0) + (s.texts || []).reduce((a, t) => a + t.questions.length, 0);
    for (const t of s.texts || []) for (const q of t.questions) all.push({ examId: ex.id, sectionNo: s.no, q: { ...q, kind: "rc" }, passage: t });
    for (const q of s.completions) all.push({ examId: ex.id, sectionNo: s.no, q: { ...q, kind: "sc" } });
    for (const q of s.restatements) all.push({ examId: ex.id, sectionNo: s.no, q: { ...q, kind: "rs" } });
    for (const x of all) if (x.examId === ex.id && x.sectionNo === s.no && !x.__sized) { x.__sized = true; x.__sectionSize = size; }
  }
  return annotate(all);
}

/** Whole-bank difficulty percentile for a question id-like key. */
export function difficultyBand(d) {
  if (d >= 0.66) return "hard";
  if (d >= 0.38) return "medium";
  return "easy";
}

export function dailyExamSet(day) {
  const p = path();
  if (p.exam[day]) return p.exam[day];
  const plan = KIND_PLAN[(day - 1) % KIND_PLAN.length];
  const wanted = plan.map((pt) => ({ ...pt }));

  const bank = questionBank();
  const used = new Set();
  const keyOf = (x) => `${x.examId}:${x.sectionNo}:${x.q.n}`;

  // Target 134+: never lead with warm-up questions. Sort each pool hardest-first,
  // then take a random slice of the top ~60% so sets vary from day to day.
  const take = (kind, n) => {
    const pool = bank.filter((x) => !used.has(keyOf(x)) && (!kind || x.q.kind === kind));
    if (!pool.length) return [];
    pool.sort((a, b) => b.difficulty - a.difficulty);
    // median split: the top half of the pool by difficulty. A window of
    // max(2·n, 40%) keeps daily sets varied without ever dipping into warm-ups.
    const cut = Math.max(n, Math.ceil(pool.length * 0.22));
    const out = [];
    for (const x of shuffle(pool.slice(0, cut))) {
      if (out.length === n) break;
      if (used.has(keyOf(x))) continue;
      used.add(keyOf(x));
      out.push(x);
    }
    return out;
  };

  const parts = [];
  for (const pt of wanted) parts.push({ kind: pt.kind, picks: take(pt.kind, pt.n) });

  // top up from any question type when a kind is scarce (5AM has only 1 restatement)
  let short = wanted.reduce((a, pt) => a + pt.n, 0) - parts.reduce((a, x) => a + x.picks.length, 0);
  while (short > 0) {
    const extra = take(null, 1);
    if (!extra.length) break;
    parts.push({ kind: extra[0].q.kind, picks: extra });
    short--;
  }
  const kept = parts.filter((x) => x.picks.length);

  const picks = kept.flatMap((x) => x.picks);
  const set = {
    day, parts: kept,
    examId: picks[0]?.examId || EXAMS[0].id,
    sectionNo: picks[0]?.sectionNo || 1,
    n: picks.length,
    secs: secsForQuestions(picks.map((x) => x.q)),
    avgDifficulty: +(picks.reduce((a, x) => a + x.difficulty, 0) / Math.max(1, picks.length)).toFixed(2),
  };
  p.exam[day] = set;
  savePath();
  return set;
}

export function recordDailyExam(day, correct) {
  const p = path();
  p.stats.examSets = (p.stats.examSets || 0) + 1;
  p.days[day] = p.days[day] || {};
  p.days[day].examCorrect = correct;
  savePath();
}

/** Longest English word in a stem that is not already in the bank (for 1-click add). */
export function unknownWords(text, limit = 6) {
  const bank = new Set(allCards().map((c) => normEn(c.en)));
  const seen = new Set();
  const out = [];
  for (const raw of String(text || "").match(/[A-Za-z][A-Za-z'-]{3,}/g) || []) {
    const w = raw.replace(/^[-']+|[-']+$/g, "");
    const k = normEn(w);
    if (bank.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out.sort((a, b) => b.length - a.length).slice(0, limit);
}

/** Overall progress for the dashboard. */
export function pathProgress() {
  const max = maxPathDay();
  const done = completedDays().length;
  const learnedIds = [];
  for (const d of completedDays()) for (const c of dayWords(d)) learnedIds.push(c.id);
  const current = currentDay();
  return { max, done, current, learned: learnedIds.length, quota: quota(current) };
}

/* --------------------------------------------------------------- plan */
export const PLAN = buildPlan();

function buildPlan() {
  // 35-day ladder: triage front-loaded, SRS daily, exams from day 8
  const days = [];
  for (let i = 1; i <= 35; i++) {
    let title, sub, kind;
    if (i <= 6) { title = `סינון ${i * 60} מילים ראשונות`; sub = "רמזור בזק + 15 דק׳ כרטיסיות"; kind = "triage"; }
    else if (i <= 10) { title = "השלמת המשך הסינון"; sub = "רמזור + טריוויה 4 שניות"; kind = "triage"; }
    else if (i <= 17) { title = "מילות קישור VIP"; sub = "יחידת קישורים + השלמת משפטים"; kind = "connectors"; }
    else if (i <= 24) { title = "תרגול אמי\"ר אמיתי"; sub = "פרק שלם + תחקור מלא"; kind = "exam"; }
    else if (i <= 30) { title = "סימולציה בתנאי בחינה"; sub = "3 פרקים ברצף, 25 דק׳ לפרק"; kind = "sim"; }
    else if (i <= 34) { title = "חזרה ממוקדת 🔴"; sub = "חפיסת המילים הקשות + טריוויה"; kind = "hard"; }
    else { title = "יום לפני הבחינה"; sub = "עוברים על 🟡 בלבד. שינה טובה."; kind = "rest"; }
    if (i === 8 || i === 15 || i === 22) sub = "פרק ניסיון מלא + תחקור (בלי לחץ זמן)";
    if (i === 31 || i === 33) sub = "סימולציה מלאה עם ציון אומדן";
    days.push({ i, title, sub, kind });
  }
  return days;
}

export function togglePlanDay(i) {
  state.plan = state.plan || {};
  if (state.plan[i]) delete state.plan[i]; else state.plan[i] = true;
  save(); emit("plan");
}

export function currentPlanDay() {
  const start = state.settings.planStart || todayISO();
  const d = daysBetween(start, todayISO()) + 1;
  return Math.max(1, Math.min(35, d));
}

/* ------------------------------------------------------------ settings */
export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  save(true);
  emit("settings", state.settings);
}

/* ------------------------------------------------------------- scoring */
/** Rough NITE-style estimate (50–150) from percent-correct. */
export function estimateScore(correct, total) {
  if (!total) return 90;
  const p = correct / total;
  // calibration anchored on typical NITE English raw-score conversion
  const raw = 50 + p * 100;
  return Math.round(Math.max(50, Math.min(150, raw)));
}

export function exemptionStatus(score) {
  if (score >= 134) return { label: "פטור מבחינת אנגלית", level: "pas", color: "green" };
  if (score >= 120) return { label: "מתקרב לפטור — עוד 14 נקודות", level: "near", color: "yellow" };
  if (score >= 100) return { label: "רמת בסיס — צריך שיפור", level: "base", color: "yellow" };
  return { label: "מתחת לסף — להתחיל מאוצר מילים", level: "low", color: "red" };
}
