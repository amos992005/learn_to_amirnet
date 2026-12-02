/* =========================================================================
   config.js — plan-level configuration (single source of truth)

   Fresh Start Plan:
   - wordsPerDay = 40 from Day 1.
   - chunk size = 10.
   - examDate = 2027-01-15.
   - Frozen only when a day is actually started.
   ========================================================================= */

export const CONFIG = {
  // Stage-1 chunk size (words per learn/quiz group).
  chunkSize: 10,

  // Words per day: 40 words/day from day 1 (concludes on day 32 with 36 words).
  wordsPerDay: {
    default: 40,
    byDay: {},
  },

  // Exam target date
  examDate: "2027-01-15",

  // null = derive automatically from the generated day plan (e.g. 32).
  newWordsEndDay: null,

  // Full simulation days (defaults: around plan days 15, 25, 30 and final close to exam).
  simulationDays: [15, 25, 30, 32],

  // Extra reinforcement days
  reviewDays: [],
};

/* -------------------------------------------------------------------------
   Build stamp.

   `data/build-info.js` is generated at deploy time. It must be OPTIONAL:
   if the file is missing, broken, or cached oddly, the app still boots and
   simply shows a "dev build" stamp. A static top-level import would turn a
   missing file into a hard boot failure — the same class of bug as the
   stray-brace outage, where one module problem produced a blank screen.

   A classic inline script in index.html paints the stamp immediately (it is
   plain text there, so it survives even if every module fails). This module
   only refines it.
   ------------------------------------------------------------------------- */
export const BUILD_STAMP = { version: "dev", commit: "dev", date: "", source: "fallback" };

export const buildInfoReady = (async () => {
  try {
    const mod = await import("../data/build-info.js");
    const info = mod?.BUILD_INFO;
    if (info && (info.commit || info.version)) {
      BUILD_STAMP.version = info.version || "dev";
      BUILD_STAMP.commit = info.commit || "dev";
      BUILD_STAMP.date = (info.buildDate || "").slice(0, 10);
      BUILD_STAMP.source = "build-info.js";
    }
  } catch (err) {
    // Deliberately silent: a missing build-info must never surface as an error.
    console.info("[build] build-info.js unavailable — using fallback stamp");
    BUILD_STAMP.source = "fallback";
  }
  applyStampToDom();
  return BUILD_STAMP;
})();

function applyStampToDom() {
  if (typeof document === "undefined") return;
  const nodes = document.querySelectorAll(".build-stamp");
  if (!nodes.length) return;
  const text = BUILD_STAMP.commit === "dev"
    ? "גרסה dev · build-info חסר"
    : `גרסה ${BUILD_STAMP.commit} · ${BUILD_STAMP.date}`;
  for (const n of nodes) n.textContent = text;
}

/** Words assigned to `day` according to the configured schedule. */
export function wordsPerDayFor(day) {
  const n = CONFIG.wordsPerDay?.byDay?.[day];
  return Number.isFinite(n) ? n : (CONFIG.wordsPerDay?.default || 40);
}

/**
 * Calculate remaining calendar days from now (or provided Date/ISO) until examDate (2027-01-15).
 * Single helper for the application.
 */
export function daysUntilExam(targetDateStr = CONFIG.examDate, nowDate = new Date()) {
  if (!targetDateStr) return null;
  const target = new Date(targetDateStr + (targetDateStr.length === 10 ? "T00:00:00Z" : ""));
  const now = typeof nowDate === "string"
    ? new Date(nowDate + (nowDate.length === 10 ? "T00:00:00Z" : ""))
    : new Date(Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()));
  const diffTime = target.getTime() - now.getTime();
  return Math.max(0, Math.round(diffTime / (1000 * 60 * 60 * 24)));
}

/**
 * Derive milestones, buffer days, review days, sweep window, and simulations.
 */
export function derivePlanMilestones(newWordsEndDay = 32, targetDateStr = CONFIG.examDate) {
  const calDays = daysUntilExam(targetDateStr);
  // Default simulation days around 15, 25, 30, and final one near the end of curriculum / exam
  const simDays = [15, 25, 30, Math.max(31, newWordsEndDay)];

  // Review days between newWordsEndDay and exam:
  const bufferDays = calDays !== null ? Math.max(0, calDays - newWordsEndDay) : 0;
  const reviewDays = [newWordsEndDay + 1, newWordsEndDay + 2].filter((d) => !calDays || d <= calDays);
  const sweepWindow = {
    start: newWordsEndDay + 1,
    end: calDays !== null ? calDays : newWordsEndDay + 3,
  };

  return {
    calendarDaysRemaining: calDays,
    newWordsEndDay,
    bufferDays,
    simulationDays: simDays,
    reviewDays,
    sweepWindow,
  };
}

export default CONFIG;
