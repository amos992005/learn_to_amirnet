/* =========================================================================
   store.js — single source of truth (localStorage) + SRS engine
   Amirnet 134
   ========================================================================= */
import { CONNECTORS } from "../data/connectors.js";
import { QUIZLET_WORDS, CSV_ORDER } from "../data/quizlet-words.js";
import { TRANSLATION_OVERRIDES } from "../data/translation-overrides.js";
import { EXAMS } from "../data/past_exams.js";
import { secsForQuestions } from "./timing.js";
import { CONFIG, wordsPerDayFor } from "./config.js";
import { normalize, stableWordId } from "./normalize.js";

export const KEY = "amirnet134:v1";
export const BACKUP_KEY = "amirnet134:v1:backup-pre-migration";
const DAY = 86400000;

// Schema version 4 introduces deterministic card IDs and serializable sessions
export const SCHEMA_VERSION = 5;
export const PRE_RESET_BACKUP_KEY = "amirnet134:v1:backup-pre-reset";
export const FRESH_START_MARKER = "amirnet134:v1:fresh-start-v2";
export const EXAM_DATE_BACKUP_KEY = "amirnet134:v1:backup-pre-examdate";
// Declared before load() runs: `let state = load()` executes during module init,
// so anything it touches must already be initialized (temporal dead zone).
export const LEGACY_EXAM_DATES = ["2027-01-06"];
export const LOAD_FAILURE_BACKUP_KEY = "amirnet134:v1:backup-load-failure";
let loadFailed = false;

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

export const normEn = (s) => normalize(s);

/* --------------------------------------------------------------- state */
export const defaultState = () => ({
  version: SCHEMA_VERSION,
  createdAt: Date.now(),
  settings: {
    examDate: CONFIG.examDate || "2027-01-15",
    examDateUserSet: false,   // true once the learner picks a date themselves
    planStart: todayISO(),
    dailyGoal: 60,
    reflexSeconds: 4,
    dailyQuota: 40,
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
  session: null,    // fully serializable active session for exact resume
  path: null,       // daily mastery path (see path engine below)
});

let state = load();

/**
 * One-time exam-date correction (idempotent, non-destructive).
 *
 * The old build hard-coded 2027-01-06. The learner's real target is 2027-01-15.
 * If they never picked a date themselves we move it once, keep a backup, and
 * flag it — after that we never touch it again. A deliberate choice always wins.
 */
export function applyExamDateFix(obj, rawString = null) {
  if (!obj || !obj.settings) return obj;
  const st = obj.settings;
  if (st.examDateUserSet) return obj;                    // learner chose: hands off
  if (!LEGACY_EXAM_DATES.includes(st.examDate)) return obj;
  try {
    if (typeof localStorage !== "undefined" && !localStorage.getItem(EXAM_DATE_BACKUP_KEY)) {
      localStorage.setItem(EXAM_DATE_BACKUP_KEY, rawString || JSON.stringify(obj));
    }
  } catch {}
  return {
    ...obj,
    settings: { ...st, examDate: CONFIG.examDate || "2027-01-15", examDateUserSet: false },
  };
}

/**
 * Migration helper: migrates pre-v4 states (deterministic IDs, backup copy).
 */
export function migrateState(rawObjIn, rawString = null) {
  let rawObj = rawObjIn;
  if (!rawObj || typeof rawObj !== "object") return defaultState();

  // Fresh Start V2 Migration:
  // If the device has not yet executed the Fresh Start reset:
  const isFreshDone = typeof localStorage !== "undefined" && localStorage.getItem(FRESH_START_MARKER);
  if (!isFreshDone) {
    if (typeof localStorage !== "undefined") {
      try {
        // Save copy to PRE_RESET_BACKUP_KEY (never overwrite or delete)
        if (!localStorage.getItem(PRE_RESET_BACKUP_KEY)) {
          const payload = rawString || JSON.stringify(rawObj);
          localStorage.setItem(PRE_RESET_BACKUP_KEY, payload);
        }
        localStorage.setItem(FRESH_START_MARKER, "1");
      } catch (e) {
        console.warn("Could not write fresh start backup", e);
      }
    }

    // Initialize clean state: keep only non-progress settings if present
    const clean = defaultState();
    if (rawObj.settings) {
      const preserved = { ...rawObj.settings };
      // Keep name, sound, ttsRate, etc. Ensure quota = 40, examDate resets to 2027-01-15
      clean.settings = {
        ...clean.settings,
        name: preserved.name || "",
        sound: preserved.sound !== undefined ? preserved.sound : true,
        ttsRate: preserved.ttsRate || 0.95,
        reflexSeconds: preserved.reflexSeconds || 4,
        dailyQuota: 40,
        examDate: CONFIG.examDate || "2027-01-15",
      };
    }
    return clean;
  }

  rawObj = applyExamDateFix(rawObj, rawString);

  // If already fresh start, normal schema bump/passthrough
  const s = {
    ...defaultState(),
    ...rawObj,
    settings: { ...defaultState().settings, ...(rawObj.settings || {}) },
    stats: { ...defaultState().stats, ...(rawObj.stats || {}) },
  };
  s.version = SCHEMA_VERSION;
  return s;
}

function load() {
  try {
    if (typeof localStorage === "undefined") return defaultState();
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed.version || parsed.version < SCHEMA_VERSION) {
      const migrated = migrateState(parsed, raw);
      const fixed = applyExamDateFix(migrated, raw);
      try { localStorage.setItem(KEY, JSON.stringify(fixed)); } catch {}
      return fixed;
    }
    // already current schema — still run the idempotent date correction
    const fixed = applyExamDateFix(parsed, raw);
    if (fixed !== parsed) { try { localStorage.setItem(KEY, JSON.stringify(fixed)); } catch {} }
    return {
      ...defaultState(), ...fixed,
      settings: { ...defaultState().settings, ...(fixed.settings || {}) },
      stats: { ...defaultState().stats, ...(fixed.stats || {}) },
    };
  } catch (e) {
    loadFailed = true;   // never write over the learner's real data from this boot
    console.error("state load failed — keeping the raw payload recoverable", e);
    // Do NOT silently start fresh on top of real data. Keep the raw string so the
    // watchdog / rescue export can hand it back, and return defaults for this run.
    try {
      const raw = localStorage.getItem(KEY);
      if (raw && !localStorage.getItem(LOAD_FAILURE_BACKUP_KEY)) {
        localStorage.setItem(LOAD_FAILURE_BACKUP_KEY, raw);
      }
    } catch {}
    return defaultState();
  }
}

let saveTimer = null;
export function save(immediate = false) {
  const write = () => {
    if (typeof localStorage === "undefined") return;
    // A boot that could not parse the stored state must never persist its
    // in-memory defaults over the real payload (would silently erase progress).
    if (loadFailed) { console.warn("save skipped: this boot failed to load state"); return; }
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn(e); }
  };
  if (immediate) { clearTimeout(saveTimer); write(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 180);
}

export const getState = () => state;

/**
 * Replace the whole state with a merged result (used by cross-device sync).
 *
 * Deliberately conservative: it refuses to accept an empty state when the
 * current one has progress. The sync layer already guarantees this, but the
 * store is the last line of defence — a bug upstream must not be able to
 * erase the learner's work through this door.
 */
export function replaceState(next) {
  if (!next || typeof next !== "object") return false;
  const countOf = (s) => Object.keys(s && s.cards && typeof s.cards === "object" ? s.cards : {}).length;
  if (countOf(next) === 0 && countOf(state) > 0) {
    console.warn("replaceState refused: incoming state has fewer cards than local");
    return false;
  }
  state = { ...defaultState(), ...next, version: Math.max(next.version || 0, state.version || 0) };
  save(true);
  emit("state");
  return true;
}


export function safeResetAll() {
  if (typeof localStorage !== "undefined") {
    try {
      const current = localStorage.getItem(KEY);
      if (current) {
        localStorage.setItem("amirnet134:v1:backup-user-reset-" + Date.now(), current);
      }
    } catch (e) {
      console.warn("Backup before reset failed", e);
    }
  }
  state = defaultState();
  save(true);
  emit("reset");
}

export function restorePreResetBackup() {
  if (typeof localStorage === "undefined") return false;
  const raw = localStorage.getItem(PRE_RESET_BACKUP_KEY);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    state = parsed;
    save(true);
    emit("reset");
    return true;
  } catch (e) {
    console.error("Failed to restore pre-reset backup", e);
    return false;
  }
}

export function hasPreResetBackup() {
  if (typeof localStorage === "undefined") return false;
  return !!localStorage.getItem(PRE_RESET_BACKUP_KEY);
}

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

/* ----------------------------------------------------------- session */
/**
 * Save active session (exact state, frozen question order, timer remaining, answers).
 */
export function saveSession(sessionObj) {
  state.session = sessionObj ? { ...sessionObj, savedAt: Date.now() } : null;
  save(true);
  emit("session", state.session);
}

export function clearSession() {
  state.session = null;
  save(true);
  emit("session", null);
}

export function getSession() {
  return state.session;
}

/**
 * Human-readable label for the prominent Continue button on the Home screen.
 * e.g. "Day 3 · Stage 1 · Chunk 2 · Question 4/10"
 */
export function sessionLabel(s = state.session) {
  if (!s) return null;
  if (s.type === "chunk") {
    return `יום ${s.day} · שלב 1 · קבוצה ${(s.idx ?? 0) + 1} · שאלה ${(s.qIndex ?? 0) + 1}/${s.total || 10}`;
  }
  if (s.type === "boss") {
    return `יום ${s.day} · שלב 1 · מבחן מסכם · שאלה ${(s.qIndex ?? 0) + 1}/${s.total || 30}`;
  }
  if (s.type === "cumulative") {
    return `יום ${s.day} · שלב 2 · מבחן מצטבר · שאלה ${(s.qIndex ?? 0) + 1}/${s.total || 30}`;
  }
  if (s.type === "exam") {
    const answered = Object.keys(s.answers || {}).length;
    return `יום ${s.day} · שלב 3 · סט יומי (${answered}/${s.total || 8} נענו)`;
  }
  if (s.type === "official_exam") {
    const answered = Object.keys(s.answers || {}).length;
    return `מבחן ${s.examId?.toUpperCase() || ""} · פרק ${s.sectionNo || 1} (${answered}/${s.total || 27} נענו)`;
  }
  if (s.type === "sim") {
    return `סימולציה · פרק ${(s.sectionIndex ?? 0) + 1}/${s.totalSections || 3}`;
  }
  if (s.type === "replay") {
    return `בוחן אקראי · שאלה ${(s.qIndex ?? 0) + 1}/${s.total || 30}`;
  }
  return "המשך תרגול פעיל";
}

/* --------------------------------------------------------------- decks */
const overrides = TRANSLATION_OVERRIDES || {};
const applyOverride = (w) => {
  const o = overrides[w.id];
  return o ? { ...w, he: o.he, ...(o.he_extra ? { he_extra: o.he_extra } : {}), ...(o.learn_display ? { learn_display: o.learn_display } : {}) } : w;
};

export const CONN = CONNECTORS.map((w) => ({ ...applyOverride(w), deck: "connectors" }));
export const QUIZLET = QUIZLET_WORDS.map((w) => ({ ...applyOverride(w), deck: "quizlet" }));
export const CORE = []; // Legacy core removed per Fresh Start

export function allCards() {
  // Static banks: connectors (108) + Quizlet CSV (1,168 unique non-connectors) = 1,276.
  // De-duplicate by normalized English so every term exists exactly once.
  const seen = new Set();
  const base = [];
  for (const c of [...CONN, ...QUIZLET]) {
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
  // Connectors unit (108)
  return [
    {
      id: "conn",
      title: "מילות קישור VIP",
      sub: `${CONN.length} מילות קישור אקדמיות`,
      cards: CONN,
      kind: "connectors",
    },
  ];
}

export function deckCards(kind) {
  const cards = allCards();
  if (kind === "hard") return cards.filter((c) => state.cards[c.id]?.st === 1);
  if (kind === "refresh") return cards.filter((c) => state.cards[c.id]?.st === 2);
  if (kind === "mastered") return cards.filter((c) => state.cards[c.id]?.st === 3);
  if (kind === "unseen") return cards.filter((c) => !state.cards[c.id]?.st);
  if (kind === "bonus") return bonusPoolCards();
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

export function reflexResult(id, correct) {
  const now = Date.now();
  const prev = state.cards[id] || {};
  const card = cardById(id) || {};
  state.stats.reviews = (state.stats.reviews || 0) + 1;
  if (correct) {
    state.stats.correct = (state.stats.correct || 0) + 1;
    grade(id, 3);
  } else {
    state.stats.wrong = (state.stats.wrong || 0) + 1;
    grade(id, 1);
  }
  touchDay();
  save();
}

export function dueCounts() {
  const now = Date.now();
  let hard = 0, refresh = 0;
  for (const c of Object.values(state.cards)) {
    if ((c.due || 0) <= now) {
      if (c.st === 1) hard++;
      else if (c.st === 2) refresh++;
    }
  }
  return { hard, refresh, total: hard + refresh };
}

export function dueCards() {
  const now = Date.now();
  const cards = allCards();
  return cards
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
      pool.filter((c) => normEn(c.he) !== normEn(card.he) && normEn(c.en) !== normEn(card.en) && (!card.he_extra || normEn(c.he) !== normEn(card.he_extra)))
    ).slice(0, 3);
    const options = shuffle([card, ...distractors]);
    return {
      id: card.id,
      en: card.en,
      he: card.he,
      he_extra: card.he_extra || null,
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
    if (card.he_extra) seen.add(normEn(card.he_extra)); // NEVER use he_extra as distractor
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
      id: card.id, en: card.en, he: card.he, he_extra: card.he_extra || null, ex: card.ex, pos: card.pos,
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
/** 1-click saver used during exam review with deterministic ID. */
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
  const newId = stableWordId(key);
  const card = {
    id: newId, en: clean, he: "(הוסיפו תרגום)", pos: "—",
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

/** Import parsed pairs with deterministic stableWordId. Returns {added, updated, skipped}. */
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
      id: stableWordId(key), en: String(rawEn).trim(), he, pos: "—", ex: "", exHe: "",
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
    const incoming = payload;
    const migrated = migrateState(incoming);
    state = migrated;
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
  for (const [en, he, id] of light.i || []) {
    const targetId = stableWordId(en);
    state.imported[normEn(en)] = { id: targetId, en, he, pos: "—", ex: "", exHe: "", src: "quizlet", deck: "imported" };
  }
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
   ========================================================================= */

export const CHUNK_SIZE = CONFIG.chunkSize;

/**
 * Canonical study order for the main path:
 * Days 1–2: exactly the 60 words (30/30) as originally studied.
 * Days 3+: the 1,175 unique CSV terms in original CSV order, with 108 connectors
 * spread evenly over days 3–15.
 *
 * Excluded from main path by default: the 146 legacy core words not in CSV
 * and outside days 1–2 (controlled by CONFIG.includeLegacyExtras).
 */
export function pathCards() {
  const byEn = (a, b) => a.en.localeCompare(b.en, "en");
  const connSet = new Set(CONN.map((c) => c.id));
  // 1,168 pure non-connector CSV terms in CSV order
  const csvPureIds = CSV_ORDER.filter((id) => !connSet.has(id));
  const cardMap = new Map(allCards().map((c) => [c.id, c]));

  // Connectors spread evenly across roughly the first 13 days:
  // Days 1..4: 9 connectors/day (36), Days 5..13: 8 connectors/day (72). Total = 108 connectors.
  const orderedCards = [];
  let csvIdx = 0, connIdx = 0;

  for (let d = 1; d <= 13; d++) {
    const connTake = (d <= 4) ? 9 : 8;
    const conns = CONN.slice(connIdx, connIdx + connTake);
    connIdx += connTake;
    const neededCsv = (CONFIG.wordsPerDay?.default || 40) - conns.length;
    const csvPart = csvPureIds.slice(csvIdx, csvIdx + neededCsv).map((id) => cardMap.get(id)).filter(Boolean);
    csvIdx += neededCsv;
    orderedCards.push(...conns, ...csvPart);
  }

  while (csvIdx < csvPureIds.length) {
    const card = cardMap.get(csvPureIds[csvIdx++]);
    if (card) orderedCards.push(card);
  }

  // User-imported cards come after the main curriculum
  const extra = Object.values(state.imported || {}).filter((c) => c.he && !/^\(/.test(c.he)).sort(byEn);
  orderedCards.push(...extra);

  return orderedCards;
}

export function bonusPoolCards() {
  return []; // Removed in Fresh Start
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
export function isDayFrozen(day) {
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
    if (day > 2000) break;
  }

  const newWordsEndDay = days.reduce((last, d) => (d.ids.length ? d.day : last), 0);
  p.plan = {
    version: 2,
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
    plan: null,
    chunks: {},
    days: {},
    words: {},
    cumul: {},
    exam: {},
    stats: { chunkQuizzes: 0, cumulativeQuizzes: 0, bossQuizzes: 0, examSets: 0 },
  };
}

export function path() {
  if (!state.path || typeof state.path !== "object") state.path = freshPath();
  const p = state.path;
  p.chunks = p.chunks || {}; p.days = p.days || {}; p.words = p.words || {};
  p.cumul = p.cumul || {}; p.exam = p.exam || {}; p.stats = p.stats || freshPath().stats;
  if (p.plan === undefined) p.plan = null;
  return p;
}

export function savePath() { save(true); emit("path"); }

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
  const p = path();
  const d = p.days[day] || {};
  const pool = cumulativePool(day);
  const s2Done = pool.length === 0 ? true : !!d.s2;
  const ready = !!d.s1 && s2Done && !!d.s3;
  if (ready && !d.done) {
    d.done = true;
    d.doneAt = Date.now();
    touchDay();
    savePath();
    emit("dayComplete", { day });
  }
  return ready;
}

export function currentDay() {
  const done = completedDays();
  const lastDone = done.length ? Math.max(...done) : 0;
  return Math.min(lastDone + 1, maxPathDay());
}

export const isDayUnlocked = (day) => day <= currentDay();
export const isDayComplete = (day) => !!path().days[day]?.done;
export const completedDays = () => Object.keys(path().days).filter((d) => path().days[d].done).map(Number).sort((a, b) => a - b);

/* --------------------------------------------------- stage 1: chunks */
export function dayChunks(day) {
  const words = dayWords(day);
  const chunks = [];
  for (let i = 0; i < words.length; i += CHUNK_SIZE) {
    const slice = words.slice(i, i + CHUNK_SIZE);
    const idx = i / CHUNK_SIZE;
    chunks.push({
      idx,
      no: idx + 1,
      total: Math.ceil(words.length / CHUNK_SIZE),
      cards: slice,
      done: chunkDone(day, idx),
    });
  }
  return chunks;
}

export function chunkDone(day, idx) { return !!path().chunks[`${day}:${idx}`]; }

export function markChunkDone(day, idx) {
  path().chunks[`${day}:${idx}`] = true;
  path().days[day] = path().days[day] || { at: Date.now() };
  path().stats.chunkQuizzes = (path().stats.chunkQuizzes || 0) + 1;
  const chunk = dayChunks(day)[idx];
  if (chunk) for (const c of chunk.cards) grade(c.id, 3, { fromQuiz: true });
  savePath();
}

export function unmarkChunk(day, idx) { delete path().chunks[`${day}:${idx}`]; savePath(); }

export function nextChunk(day) {
  return dayChunks(day).find((c) => !c.done) || null;
}

export const chunksDoneCount = (day) => dayChunks(day).filter((c) => c.done).length;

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


/**
 * Returns all words the user has learned so far:
 * Words from completed days + completed chunks (passed quiz) of current day.
 */
export function learnedWords() {
  const p = path();
  const learnedMap = new Map();

  // Completed days
  for (const d of completedDays()) {
    for (const card of dayWords(d)) {
      learnedMap.set(card.id, card);
    }
  }

  // Completed chunks of current day (or any day)
  for (const [key, done] of Object.entries(p.chunks || {})) {
    if (!done) continue;
    const [dayStr, idxStr] = key.split(":");
    const day = parseInt(dayStr, 10);
    const idx = parseInt(idxStr, 10);
    const chunks = dayChunks(day);
    if (chunks[idx]) {
      for (const card of chunks[idx].cards) {
        learnedMap.set(card.id, card);
      }
    }
  }

  return Array.from(learnedMap.values());
}

/**
 * Log an attempt (for replays, random quizzes, etc.) without mutating path/main position.
 */
export function logAttempt(entry) {
  state.attempts = state.attempts || [];
  state.attempts.push({
    id: uid(),
    date: Date.now(),
    ...entry,
  });
  save(true);
}

/* ------------------------------------------- stage 2: cumulative quiz */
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
  const sorted = learned.slice().sort((a, b) => {
    const A = score(a), B = score(b);
    if (A.cc !== B.cc) return A.cc - B.cc;
    if (A.mc !== B.mc) return B.mc - A.mc;
    return (p.words[a.id]?.at || 0) - (p.words[b.id]?.at || 0);
  });
  const take = sorted.slice(0, size);
  const lowest = take.length ? score(take[take.length - 1]).cc : 0;
  const low = take.filter((c) => score(c).cc === lowest);
  const rest = take.filter((c) => score(c).cc !== lowest);
  const picked = [...shuffle(low), ...rest].slice(0, size).map((c) => c.id);
  p.cumul[day] = picked;
  savePath();
  return picked.map((id) => cardById(id)).filter(Boolean);
}

export function recordCumulative(day, results) {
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
  [{ kind: "sc", n: 4 }, { kind: "rs", n: 4 }],
  [{ kind: "rc", n: 5 }],
  [{ kind: "sc", n: 3 }, { kind: "rs", n: 3 }],
  [{ kind: "sc", n: 5 }],
  [{ kind: "rc", n: 5 }],
  [{ kind: "rs", n: 5 }],
  [{ kind: "sc", n: 4 }, { kind: "rc", n: 5 }],
];

function sectionQuestions(section) {
  return [...(section.completions || []), ...(section.restatements || []),
          ...(section.texts || []).flatMap((t) => t.questions)];
}

export function difficultyOf(q, { sectionSize = 0 } = {}) {
  const n = q.n || 1;
  const tot = sectionSize || 27;
  const rel = (n - 1) / Math.max(1, tot - 1);
  const kindBias = { sc: 0.05, rs: 0.12, rc: 0.10 }[q.kind] || 0.05;
  const len = (q.stem || "").length + (q.options || []).join(" ").length;
  const lenBias = Math.min(0.18, len / 700);
  return Math.max(0.01, Math.min(0.99, +(rel * 0.70 + kindBias + lenBias).toFixed(3)));
}

function annotate(picks) {
  return picks.map((p) => ({
    ...p,
    difficulty: difficultyOf(p.q, { sectionSize: p.__sectionSize }),
  }));
}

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

  const take = (kind, n) => {
    const pool = bank.filter((x) => !used.has(keyOf(x)) && (!kind || x.q.kind === kind));
    if (!pool.length) return [];
    pool.sort((a, b) => b.difficulty - a.difficulty);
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
    if (out.length >= limit) break;
  }
  return out;
}

export function pathProgress() {
  const p = path();
  const max = maxPathDay();
  const current = currentDay();
  const done = completedDays().length;
  const learnedIds = [];
  for (const d of completedDays()) for (const c of dayWords(d)) learnedIds.push(c.id);
  return { max, done, current, learned: learnedIds.length, quota: quota(current) };
}

/* --------------------------------------------------------------- plan */
export const PLAN = buildPlan();

function buildPlan() {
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
  // a learner-chosen exam date must never be overwritten by a migration again
  if (patch && Object.prototype.hasOwnProperty.call(patch, "examDate")) patch = { ...patch, examDateUserSet: true };
  state.settings = { ...state.settings, ...patch };
  save(true);
  emit("settings", state.settings);
}

/* ------------------------------------------------------------- scoring */
export function estimateScore(correct, total) {
  if (!total) return 90;
  const p = correct / total;
  const raw = 50 + p * 100;
  return Math.round(Math.max(50, Math.min(150, raw)));
}

export function exemptionStatus(score) {
  if (score >= 134) return { label: "פטור מבחינת אנגלית", level: "pas", color: "green" };
  if (score >= 120) return { label: "מתקרב לפטור — עוד 14 נקודות", level: "near", color: "yellow" };
  if (score >= 100) return { label: "רמת בסיס — צריך שיפור", level: "base", color: "yellow" };
  return { label: "מתחת לסף — להתחיל מאוצר מילים", level: "low", color: "red" };
}
