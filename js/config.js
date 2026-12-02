/* =========================================================================
   config.js — plan-level configuration (single source of truth)

   Changing these values re-plans FUTURE days only. Days 1–2 and any day with
   progress are frozen by the plan engine in store.js and never change.
   ========================================================================= */

export const CONFIG = {
  // Stage-1 chunk size (words per learn/quiz group).
  chunkSize: 10,

  // Words per day. Days 1–2 are pinned to 30 because they were already studied.
  // From day 3 onward the daily quota is 40.
  wordsPerDay: {
    default: 40,
    byDay: { 1: 30, 2: 30 },
  },

  // Placeholder — the learner fills this in (also editable in Settings).
  // Empty means "keep the app's rolling 35-day default".
  examDate: "",

  // null = derive automatically from the generated day plan.
  newWordsEndDay: null,

  // Full simulation days (used by the simulation planner).
  simulationDays: [15, 25, 33, 37],

  // Extra reinforcement days (used by later review planners).
  reviewDays: [],
};

/** Words assigned to `day` according to the configured schedule. */
export function wordsPerDayFor(day) {
  const n = CONFIG.wordsPerDay.byDay?.[day];
  return Number.isFinite(n) ? n : CONFIG.wordsPerDay.default;
}

export default CONFIG;