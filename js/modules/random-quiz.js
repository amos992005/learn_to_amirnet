/* =========================================================================
   random-quiz.js — "Random 30" Quick Test & Replay Engine
   - Samples from learned words (completed days + completed chunks)
   - Multiple choice EN -> HE with plausible distractors
   - Fully resumable without mutating main path position or cumulative counters
   - Records attempt history & updates per-word stats
   ========================================================================= */
import * as S from "../store.js";
import { el, toast, modal } from "../ui.js";
import { quizRunner } from "../quiz.js";

export function render(root, go, params = {}) {
  const activeSess = S.getSession();
  if (params.resume && activeSess && activeSess.type === "replay") {
    runQuiz(root, go, null, activeSess);
    return;
  }

  renderSetup(root, go);
}

function renderSetup(root, go) {
  root.innerHTML = "";
  const learned = S.learnedWords();
  const mainSess = S.getSession();
  const hasSavedMain = mainSess && mainSess.type !== "replay";

  const host = el("div", { class: "card", style: "max-width:680px;margin:0 auto" });

  const head = el("div", { class: "spread", style: "margin-bottom:16px" },
    el("div", {},
      el("h1", { style: "margin:0;font-size:clamp(20px,2.2vw,26px)" }, "🎲 בוחן אקראי מהמילים שנלמדו"),
      el("div", { class: "sub muted small" }, "תרגול מהיר מכל המילים שכבר השלמתם במסלול היומי. אינו משנה את מיקומכם במסלול.")),
    el("button", { class: "btn sm", onclick: () => go("dashboard") }, "חזרה"));

  host.append(head);

  if (hasSavedMain) {
    host.append(el("div", { class: "pill brand", style: "display:inline-block;margin-bottom:14px" },
      `ℹ️ שיעור נוכחי נשמר ברקע (${S.sessionLabel(mainSess)})`));
  }

  if (learned.length < 10) {
    host.append(
      el("div", { style: "text-align:center;padding:30px 10px" },
        el("div", { style: "font-size:42px;margin-bottom:10px" }, "🌱"),
        el("h3", { style: "margin:0 0 8px" }, "עדיין אין מספיק מילים שנלמדו"),
        el("p", { class: "muted small", style: "line-height:1.8;max-width:48ch;margin:0 auto 16px" },
          "כדי להתחיל בוחן אקראי, יש להשלים לפחות קבוצה אחת (10 מילים) במסלול היומי."),
        el("button", { class: "btn primary", onclick: () => go("path", { day: S.currentDay() }) }, "למסלול היומי של היום")),
    );
    root.append(host);
    return;
  }

  // Configuration options
  let selectedSize = Math.min(30, learned.length);
  if (selectedSize < 30 && selectedSize > 10) selectedSize = 20;
  if (selectedSize < 20) selectedSize = 10;
  let prioritizeWeak = false;

  const sizeRow = el("div", { style: "margin-bottom:20px" },
    el("label", { class: "small bold", style: "display:block;margin-bottom:8px" }, "מספר שאלות:"),
    el("div", { class: "row", style: "gap:10px" },
      [10, 20, 30, 50].map((sz) => {
        const disabled = learned.length < sz && sz !== 10;
        const btn = el("button", {
          class: `btn sm ${sz === selectedSize ? "primary" : "ghost"}`,
          disabled,
          onclick: () => {
            selectedSize = sz;
            sizeRow.querySelectorAll("button").forEach((b) => b.classList.remove("primary"));
            sizeRow.querySelectorAll("button").forEach((b) => b.classList.add("ghost"));
            btn.classList.add("primary");
            btn.classList.remove("ghost");
          },
        }, `${sz} מילים${disabled ? ` (יש ${learned.length})` : ""}`);
        return btn;
      })));

  const weakRow = el("div", { style: "margin-bottom:24px" },
    el("label", { class: "row", style: "gap:8px;cursor:pointer;user-select:none" },
      el("input", {
        type: "checkbox",
        onchange: (e) => { prioritizeWeak = e.target.checked; },
      }),
      el("span", { class: "small" }, "תעדוף מילים קשות (שסומנו ב-🔴 או שנרשמו בהן טעויות קודמות)")));

  const startBtn = el("button", {
    class: "btn primary",
    style: "width:100%;font-size:16px;padding:12px;font-weight:700",
    onclick: () => {
      startQuiz(root, go, { count: selectedSize, prioritizeWeak, learned, savedMain: hasSavedMain ? mainSess : null });
    },
  }, `התחל בוחן אקראי (${Math.min(selectedSize, learned.length)} מילים) →`);

  host.append(sizeRow, weakRow, startBtn);
  root.append(host);
}

function startQuiz(root, go, { count, prioritizeWeak, learned, savedMain }) {
  let pool = learned.slice();

  if (prioritizeWeak) {
    const p = S.path();
    pool.sort((a, b) => {
      const stA = S.stOf(a.id);
      const stB = S.stOf(b.id);
      // Hard (st=1) first
      if (stA === 1 && stB !== 1) return -1;
      if (stB === 1 && stA !== 1) return 1;
      const mcA = p.words[a.id]?.mc || 0;
      const mcB = p.words[b.id]?.mc || 0;
      return mcB - mcA;
    });
  } else {
    pool = S.shuffle(pool);
  }

  const selectedCards = pool.slice(0, count);
  const questions = S.buildQuizQuestions(selectedCards);

  runQuiz(root, go, {
    cards: selectedCards,
    questions,
    savedMain,
    startTime: Date.now(),
  }, null);
}

function runQuiz(root, go, setupData, resumedSess) {
  root.innerHTML = "";
  const host = el("div", {});
  root.append(host);

  const isResumed = !!resumedSess;
  const questions = isResumed ? resumedSess.base : setupData.questions;
  const savedMain = isResumed ? resumedSess.savedMain : setupData.savedMain;
  const startTime = isResumed ? (resumedSess.startTime || Date.now()) : setupData.startTime;
  const mistakes = [];

  const runner = quizRunner(host, {
    title: "בוחן אקראי",
    sub: `${questions.length} שאלות מתוך כלל המילים שנלמדו`,
    questions,
    mastery: false, // Random test is a diagnostic replay: does not force correction rounds to 100%
    sessionMeta: {
      type: "replay",
      kind: "random",
      savedMain,
      startTime,
      total: questions.length,
    },
    resumedState: isResumed ? resumedSess : null,
    onWrong: (q) => {
      mistakes.push(q);
      S.recordWordResult(q.id, false);
    },
    onCorrect: (q) => {
      S.recordWordResult(q.id, true);
    },
    onExit: () => {
      // Clear replay session and restore main if existed
      S.clearSession();
      if (savedMain) {
        S.saveSession(savedMain);
      }
      go("dashboard");
    },
    onFinish: (results, score) => {
      S.clearSession();
      if (savedMain) {
        S.saveSession(savedMain);
      }

      const durationSecs = Math.round((Date.now() - startTime) / 1000);
      const wrongIds = results.filter((r) => !r.correct).map((r) => r.id);

      // Log attempt history without touching main path
      S.logAttempt({
        kind: "random",
        total: questions.length,
        correct: score.correct,
        wrongIds,
        durationSecs,
      });

      renderResults(root, go, {
        score,
        results,
        questions,
        wrongIds,
        savedMain,
      });
    },
  });
}

function renderResults(root, go, { score, results, questions, wrongIds, savedMain }) {
  root.innerHTML = "";
  const pctScore = Math.round((score.correct / score.total) * 100);
  const missedQuestions = questions.filter((q) => wrongIds.includes(q.id));

  const host = el("div", { class: "card", style: "max-width:680px;margin:0 auto;text-align:center" });

  const icon = pctScore >= 90 ? "🌟" : pctScore >= 70 ? "👍" : "💪";
  host.append(
    el("div", { style: "font-size:48px;margin-bottom:8px" }, icon),
    el("h1", { style: "margin:0 0 6px" }, `ציון: ${pctScore}% (${score.correct}/${score.total})`),
    el("p", { class: "muted small", style: "margin:0 0 20px" },
      pctScore >= 90 ? "שליטה מצוינת במילים שנלמדו!" : "חזרה טובה מאוד לחיזוק הזיכרון."),
  );

  if (missedQuestions.length) {
    const list = el("div", { class: "learn-list", style: "text-align:start;margin-bottom:20px" },
      el("h3", { style: "margin:0 0 10px;font-size:16px" }, `מילים שטעית בהן (${missedQuestions.length}):`),
      missedQuestions.map((q) => {
        const card = S.cardById(q.id);
        return el("div", { class: "learn-row", style: "background:rgba(239,68,68,0.06);border-color:rgba(239,68,68,0.2)" },
          el("div", { class: "grow" },
            el("div", { class: "en-w" }, q.en)),
          el("div", { class: "he-w" }, card?.learn_display || q.he),
          card?.he_extra ? el("div", { class: "tiny dim" }, `גם: ${card.he_extra}`) : null);
      }));
    host.append(list);
  }

  const actions = el("div", { class: "row", style: "justify-content:center;gap:10px;flex-wrap:wrap" });

  if (missedQuestions.length) {
    actions.append(el("button", {
      class: "btn ghost",
      onclick: () => {
        const missedCards = missedQuestions.map((q) => S.cardById(q.id)).filter(Boolean);
        const retryQs = S.buildQuizQuestions(missedCards);
        runQuiz(root, go, {
          cards: missedCards,
          questions: retryQs,
          savedMain,
          startTime: Date.now(),
        }, null);
      },
    }, `🔁 חזרה על ${missedQuestions.length} הטעויות`));
  }

  actions.append(el("button", {
    class: "btn primary",
    onclick: () => go("random"),
  }, "🎲 בוחן אקראי חדש"));

  if (savedMain) {
    actions.append(el("button", {
      class: "btn brand",
      onclick: () => go("dashboard"),
    }, `← חזרה למסלול (${S.sessionLabel(savedMain)})`));
  } else {
    actions.append(el("button", {
      class: "btn",
      onclick: () => go("dashboard"),
    }, "חזרה ללוח הבקרה"));
  }

  host.append(actions);
  root.append(host);
}
