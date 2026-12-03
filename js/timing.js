/* =========================================================================
   timing.js — the single source of truth for exam timing (SECONDS).

   Official Amirnet / NITE pacing used across every screen:
     · Sentence Completion .... 45 s per question
     · Restatement ............ 90 s per question
     · Reading Comprehension .. 900 s per passage (15 min for the passage + its 5 Qs)

   Everything is expressed in SECONDS. Callers format with fmtTime().
   ========================================================================= */

export const SECS_PER = { sc: 45, rs: 90, rc: 900 };

/** Questions that belong to a reading passage are timed per passage, not per question. */
const RC_QUESTIONS_PER_PASSAGE = 5;

/**
 * Seconds required for a list of questions.
 * RC is charged once per passage it belongs to (every 5 questions ≈ one passage).
 */
export function secsForQuestions(questions) {
  let secs = 0;
  let rcQuestions = 0;
  for (const q of questions || []) {
    const kind = q?.kind || "sc";
    if (kind === "rc") { rcQuestions++; continue; }
    secs += SECS_PER[kind] || SECS_PER.sc;
  }
  if (rcQuestions) {
    const passages = Math.max(1, Math.ceil(rcQuestions / RC_QUESTIONS_PER_PASSAGE));
    secs += passages * SECS_PER.rc;
  }
  return Math.max(60, Math.round(secs));
}

/** Seconds for a whole past-exam section (or a single-type focus set). */
export function sectionSeconds(section, only = null) {
  const questions = [];
  if (!only || only === "sc") questions.push(...(section.completions || []));
  if (!only || only === "rs") questions.push(...(section.restatements || []));
  if (!only || only === "rc") {
    for (const t of section.texts || []) {
      questions.push(...(t.questions || []).map((q) => ({ ...q, kind: "rc" })));
    }
  }
  return secsForQuestions(questions);
}

/** "4:30" + "4 דק׳ 30 שנ׳" style helpers for labels. */
export function describe(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  const mmss = `${m}:${String(s).padStart(2, "0")}`;
  const he = s ? `${m} דק׳ ${s} שנ׳` : `${m} דק׳`;
  return { mmss, he };
}
