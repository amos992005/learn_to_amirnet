/* =========================================================================
   store.js — single source of truth (localStorage) + SRS engine
   Amirnet 134
   ========================================================================= */
import { CORE_WORDS, CONNECTORS } from "../data/vocab.js";

const KEY = "amirnet134:v1";
const DAY = 86400000;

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

export function allCards() {
  const base = [...CORE, ...CONN];
  const extra = Object.values(state.imported || {}).map((c) => ({ ...c, deck: "imported" }));
  const seen = new Set(base.map((c) => normEn(c.en)));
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
