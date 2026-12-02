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

  // Bonus pool: the 146 legacy core words not in the CSV and not in days 1–2.
  // Default false: visible in Vocabulary, studiable manually, but excluded
  // from daily path, cumulative pool, and final Mastery Sweep.
  includeLegacyExtras: false,

  // Placeholder — the learner fills this in (also editable in Settings).
  // Empty means "keep the app's rolling 35-day default".
  examDate: "",

  // null = derive automatically from the generated day plan.
  newWordsEndDay: null,

  // Full simulation days (used by the simulation planner).
  // Default positions: around 15, 25, 33, 37, derived from the day plan.
  simulationDays: [15, 25, 33, 37],

  // Extra reinforcement days (used by later review planners).
  reviewDays: [],
};

/** Words assigned to `day` according to the configured schedule. */
export function wordsPerDayFor(day) {
  const n = CONFIG.wordsPerDay?.byDay?.[day];
  return Number.isFinite(n) ? n : (CONFIG.wordsPerDay?.default || 40);
}

/**
 * Derive simulation days, review days, and sweep days dynamically from the
 * final plan length (maxDay) and optional examDate.
 */
export function derivePlanMilestones(maxDay = 35) {
  const total = Math.max(30, maxDay);
  // Default target positions proportionally scaled around 15, 25, 33, 37:
  const sim1 = Math.round(total * (15 / 37));
  const sim2 = Math.round(total * (25 / 37));
  const sim3 = Math.max(sim2 + 2, total - 4);
  const sim4 = total;
  return {
    simulationDays: [sim1, sim2, sim3, sim4],
    reviewDays: [Math.round(total * 0.5), Math.max(1, total - 2)],
    finalSweepDays: [Math.max(1, total - 1), total],
  };
}

export default CONFIG;
