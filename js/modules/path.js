/* =========================================================================
   path.js — Structured Daily Mastery Path (מסלול למידה יומי מובנה)

   Day N:
     Stage 1 · chunks of 10 → learn + memory game → 10/10 quiz → next chunk
             → End-of-Day Boss Quiz over all of today's words (100% required)
     Stage 2 · cumulative rotating quiz over previous days (count/mistake aware)
     Stage 3 · daily real-exam practice set (past_exams.js, 1-click word save)
     → celebration, Day N 100% complete, Day N+1 unlocked
   ========================================================================= */
import * as S from "../store.js";
import { el, pct, toast, speak, modal, fmtTime } from "../ui.js";
import { richNode, speakable } from "../text.js";
import { describe } from "../timing.js";
import { quizRunner } from "../quiz.js";

const KIND_HE = { sc: "השלמת משפטים", rs: "ניסוח מחדש", rc: "קטעי קריאה" };

/* ------------------------------------------------------------------ page */
export function render(root, go, params = {}) {
  const day = Math.max(1, +(params.day || S.currentDay()));
  const resume = !!params.resume;
  if (params.view === "chunk") return chunkStudy(root, go, { day, idx: +(params.idx || 0), resume });
  if (params.view === "boss") return bossQuiz(root, go, { day, resume });
  if (params.view === "cumulative") return cumulativeQuiz(root, go, { day, resume });
  if (params.view === "exam") return examSet(root, go, { day, resume });
  renderDay(root, go, day);
}

/* ---------------------------------------------------------- day overview */
export function renderDay(root, go, day) {
  const words = S.dayWords(day);
  const chunks = S.dayChunks(day);
  const meta = S.dayMeta(day);
  const max = S.maxPathDay();
  const cur = S.currentDay();
  const locked = day > cur;

  if (!words.length) {
    root.append(el("div", { class: "empty" },
      el("div", { class: "e" }, "🎉"),
      el("p", {}, `כל ${S.pathCards().length} הכרטיסים שלך כבר מחולקים ל-${max} ימים. הוסיפו מילים כדי לפתוח ימים חדשים.`),
      el("button", { class: "btn primary", onclick: () => go("vocab") }, "לאוצר המילים")));
    return;
  }

  if (locked) {
    root.append(el("div", { class: "card", style: "text-align:center;max-width:640px;margin:0 auto" },
      el("div", { style: "font-size:40px;margin-bottom:8px" }, "🔒"),
      el("h2", { style: "margin:0 0 8px" }, `יום ${day} עוד נעול`),
      el("p", { class: "muted small", style: "margin:0 0 16px;line-height:1.8" },
        `כדי לפתוח את יום ${day} צריך לסיים 100% את שלושת השלבים של יום ${cur}.`),
      el("button", { class: "btn primary", onclick: () => go("path", { day: cur }) }, `חזרה ליום ${cur}`)));
    return;
  }

  const doneChunks = chunks.filter((c) => c.done).length;
  const s1 = S.stage1Ready(day) || meta.s1;
  const pool = S.cumulativePool(day);
  const s2na = pool.length === 0;          // day 1 — nothing to rotate yet
  const s2 = meta.s2;                       // only a real pass counts as done
  const s3 = meta.s3;

  const head = el("div", { class: "spread", style: "margin-bottom:16px" },
    el("div", { class: "row", style: "gap:10px" },
      day > 1 ? el("button", { class: "icbtn", onclick: () => go("dashboard"), "aria-label": "חזרה" }, "←") : null,
      el("div", {},
        el("h2", { style: "margin:0;font-size:clamp(17px,2vw,21px);letter-spacing:-.2px" }, `יום ${day} · שלושה שלבים`),
        el("div", { class: "sub muted small" },
          `${words.length} מילים היום · ${chunks.length} קבוצות של ${S.CHUNK_SIZE} · EN → HE`))),
    el("div", { class: "row", style: "gap:8px" },
      el("span", { class: `pill ${S.isDayComplete(day) ? "green" : "brand"}` },
        S.isDayComplete(day) ? "✅ יום הושלם" : `יום ${day} מתוך ${max}`),
      el("button", { class: "btn sm", onclick: () => go("dashboard") }, "לוח הבקרה")));

  /* ---- stage strip ---- */
  const stages = el("div", { class: "stage-strip" },
    stageCard(1, "שלב 1 · לימוד בקבוצות של 10", s1, `${doneChunks}/${chunks.length} קבוצות הושלמו`,
      s1 ? "✅ הושלם" : `המשך מקבוצה ${Math.min(doneChunks + 1, chunks.length)}`, day, go),
    s2na
      ? stageCard(2, "שלב 2 · מבחן מצטבר מתחלף", false, "נפתח ביום 2 — אחרי יום ראשון שלם", "לא רלוונטי היום", day, go, true)
      : stageCard(2, "שלב 2 · מבחן מצטבר מתחלף", s2,
        `${Math.min(pool.length, S.getState().settings.cumulativeSize || 30)} מתוך ${pool.length} מילים שנלמדו`,
        s2 ? "✅ הושלם" : "פתח מבחן", day, go),
    stageCard(3, "שלב 3 · תרגול שאלות אמיתיות", s3, `סט יומי של ${S.dailyExamSet(day).n} שאלות`,
      s3 ? "✅ הושלם" : "פתח סט", day, go));

  /* ---- stage 1 detail: chunk grid ---- */
  const chunkGrid = el("div", { class: "chunk-grid" },
    chunks.map((c, k) => {
      const unlocked = k === 0 || chunks[k - 1].done;
      const isNext = !c.done && unlocked;
      return el("button", {
        class: `chunk ${c.done ? "done" : ""} ${isNext ? "next" : ""} ${!unlocked && !c.done ? "locked" : ""}`,
        disabled: !unlocked && !c.done,
        onclick: () => go("path", { day, view: "chunk", idx: c.idx }),
      },
        el("div", { class: "row", style: "gap:8px" },
          el("span", { class: "chunk-n" }, c.done ? "✅" : unlocked ? String(c.no) : "🔒"),
          el("div", {},
            el("div", { class: "t" }, `קבוצה ${c.no}`),
            el("div", { class: "c" }, `${c.cards.length} מילים · ${c.cards[0]?.en || ""} → ${c.cards[c.cards.length - 1]?.en || ""}`))),
        el("div", { class: "dots" }, c.cards.map((card) => {
          const st = S.stOf(card.id);
          return el("i", { class: st === 3 ? "g" : st === 2 ? "y" : st === 1 ? "r" : "" });
        })),
        el("div", { class: "c tiny" }, c.done ? "נשלט 10/10" : isNext ? "לחצו להתחלה" : "נפתח אחרי הקבוצה הקודמת"));
    }));

  const bossBtn = el("button", {
    class: `btn ${s1 ? "green" : ""}`,
    disabled: !S.stage1Ready(day) && !meta.s1,
    onclick: () => go("path", { day, view: "boss" }),
  }, meta.s1 ? "✅ מבחן מסכם הושלם — חזרה" : S.stage1Ready(day) ? "🏆 למבחן המסכם היומי" : `🔒 מבחן מסכם נפתח אחרי ${chunks.length} קבוצות`);

  const body = el("div", { class: "card", style: "margin-top:16px" },
    el("div", { class: "spread", style: "margin-bottom:12px" },
      el("h2", { class: "sec", style: "margin:0" }, "🧱 שלב 1 · לימוד ושינון בקבוצות של 10"),
      el("span", { class: "small muted" }, `${doneChunks} מתוך ${chunks.length} קבוצות`)),
    chunkGrid,
    el("div", { class: "row", style: "margin-top:16px" }, bossBtn,
      el("span", { class: "tiny dim" }, "כל מילה שנכשלה חוזרת בסבב תיקון עד 10/10.")));

  root.append(head, stages, body);

  if (S.isDayComplete(day)) root.append(celebrateInline(go, day));
}

function stageCard(n, title, done, sub, cta, day, go, na = false) {
  return el("button", {
    class: `stage ${done ? "done" : ""} ${na ? "na" : ""}`,
    disabled: na,
    onclick: () => {
      const firstOpen = S.dayChunks(day).find((c) => !c.done) || S.dayChunks(day)[0];
      if (n === 1) go("path", { day, view: "chunk", idx: firstOpen ? firstOpen.idx : 0 });
      else if (n === 2) go("path", { day, view: "cumulative" });
      else go("path", { day, view: "exam" });
    },
  },
    el("div", { class: "row", style: "gap:9px" },
      el("span", { class: "stage-badge" }, done ? "✓" : String(n)),
      el("div", {},
        el("div", { class: "t" }, title),
        el("div", { class: "c" }, sub))),
    el("div", { class: "stage-cta" }, cta));
}

/* ------------------------------------------------------- shared: exit bar */
function topBar(day, title, sub, go) {
  return el("div", { class: "spread", style: "margin-bottom:14px" },
    el("div", { class: "row", style: "gap:10px" },
      el("button", { class: "icbtn", onclick: () => go("path", { day }), "aria-label": "יציאה" }, "←"),
      el("div", {},
        el("div", { style: "font-weight:800;font-size:15px" }, title),
        el("div", { class: "tiny dim" }, sub))));
}

/* ------------------------------------------------ STAGE 1 · chunk learn */
function chunkStudy(root, go, { day, idx, resume = false }) {
  const chunk = S.dayChunks(day)[idx];
  if (!chunk) { renderDay(root, go, day); return; }
  const cards = chunk.cards;
  const existingSess = S.getSession();
  const isOurSess = existingSess && existingSess.type === "chunk" && existingSess.day === day && existingSess.idx === idx;
  let phase = (resume && isOurSess && existingSess.phase) ? existingSess.phase : "learn";   // learn | game | quiz
  const host = el("div", {});
  root.append(host);

  function shell(...nodes) {
    host.innerHTML = "";
    host.append(
      topBar(day, `שלב 1 · קבוצה ${chunk.no} של יום ${day}`,
        `${cards.length} מילים · ${cards[0].en} → ${cards[cards.length - 1].en}`, go),
      el("div", { class: "stepper" },
        step(1, "היכרות", phase === "learn"),
        step(2, "משחק זיכרון", phase === "game"),
        step(3, "בוחן 10/10", phase === "quiz")),
      ...nodes);
  }

  /* ---------- 1A · study + guided flashcards ---------- */
  function drawLearn() {
    phase = "learn";
    S.saveSession({ type: "chunk", day, idx, phase: "learn", total: cards.length });
    const rows = cards.map((c) => el("div", { class: "learn-row" },
      el("div", { class: "grow" },
        el("div", { class: "en-w" }, c.en),
        c.pos ? el("div", { class: "tiny dim" }, c.pos) : null),
      el("div", { class: "he-w" }, c.learn_display || (c.he + (c.he_extra ? ` (גם: ${c.he_extra})` : ""))),
      c.ex ? el("div", { class: "ex-en" }, c.ex) : null,
      el("button", { class: "speak", "aria-label": "הקראה", onclick: () => speak(c.en) }, "🔊")));
    shell(el("div", { class: "card" },
      el("div", { class: "spread", style: "margin-bottom:12px" },
        el("h2", { class: "sec", style: "margin:0" }, "📖 היכרות ושינון — 10 מילים"),
        el("button", { class: "btn sm ghost", onclick: () => window.speechSynthesis && cards.forEach((c, k) => setTimeout(() => speak(c.en), k * 1600)) }, "🔊 השמע הכל")),
      el("div", { class: "learn-list" }, rows),
      el("div", { class: "row", style: "margin-top:16px" },
        el("button", { class: "btn primary", onclick: drawGame }, "המשך למשחק הזיכרון →"))));
  }

  /* ---------- 1A2 · matching memory game (5 × 5) ---------- */
  function drawGame() {
    phase = "game";
    S.saveSession({ type: "chunk", day, idx, phase: "game", total: cards.length });
    const set = cards.slice(0, 5);
    const items = S.shuffle([
      ...set.map((c) => ({ key: c.id, side: "en", text: c.en, id: c.id })),
      ...set.map((c) => ({ key: c.id + "-he", side: "he", text: c.he, id: c.id })),
    ]);
    let first = null, matched = 0, mistakes = 0;
    const grid = el("div", { class: "match-grid" });
    const status = el("div", { class: "small muted", style: "margin-top:12px" }, "בחרו מילה באנגלית ואת התרגום שלה.");

    function redraw() {
      grid.innerHTML = "";
      items.forEach((it, k) => {
        const btn = el("button", {
          class: `match ${it.side} ${it.done ? "done" : ""} ${it.open ? "open" : ""}`,
          disabled: it.done,
          onclick: () => pick(k),
        }, it.text);
        grid.append(btn);
      });
    }
    function pick(k) {
      const it = items[k];
      if (it.done || it.open) return;
      if (it.side === "en" && first === null) { first = k; it.open = true; redraw(); speak(it.text); return; }
      if (!first) { first = k; it.open = true; redraw(); return; }
      const a = items[first];
      it.open = true; redraw();
      if (a.id === it.id && a.side !== it.side) {
        a.done = it.done = true; a.open = it.open = false; matched++;
        status.textContent = `✅ ${matched}/${set.length} זוגות`;
        if (matched === set.length) {
          status.textContent = `🎯 כל ${set.length} הזוגות נמצאו (${mistakes} טעויות). ממשיכים לבוחן!`;
          setTimeout(() => { status.append(el("div", { class: "row", style: "margin-top:12px" },
            el("button", { class: "btn primary", onclick: drawQuiz }, "לבוחן השליטה →"))); }, 350);
        }
      } else {
        mistakes++;
        status.textContent = `❌ לא תואם — נסו שוב (${mistakes} טעויות).`;
        setTimeout(() => { a.open = it.open = false; first = null; redraw(); }, 700);
      }
      first = matched === set.length ? null : first;
      if (a.done) first = null;
    }
    redraw();
    shell(el("div", { class: "card" },
      el("div", { class: "spread", style: "margin-bottom:10px" },
        el("h2", { class: "sec", style: "margin:0" }, "🧩 משחק זיכרון — התאימו 5 זוגות"),
        el("span", { class: "pill brand" }, "5 × 5")),
      grid, status,
      el("div", { class: "row", style: "margin-top:14px" },
        el("button", { class: "btn primary", onclick: drawQuiz }, "לבוחן השליטה →"),
        el("button", { class: "btn sm ghost", onclick: drawLearn }, "→ חזרה להיכרות"),
        el("span", { class: "tiny dim" }, "המשחק לא חובה — הבוחן הוא שקובע שליטה"))));
  }

  /* ---------- 1B · mastery quiz on the 10 ---------- */
  function drawQuiz() {
    phase = "quiz";
    host.innerHTML = "";
    const sess = S.getSession();
    const isResumed = sess && sess.type === "chunk" && sess.day === day && sess.idx === idx && sess.phase === "quiz";
    const qs = isResumed && sess.base ? sess.base : S.buildQuizQuestions(cards, { pool: S.dayWords(day) });
    quizRunner(host, {
      title: `בוחן שליטה · קבוצה ${chunk.no}`,
      sub: `${cards.length} מילים · סדר אקראי · חייב 100%`,
      questions: qs,
      sessionMeta: { type: "chunk", day, idx, phase: "quiz" },
      resumedState: isResumed ? sess : null,
      onExit: () => { S.clearSession(); drawLearn(); },
      onWrong: (q) => S.grade(q.id, 1, { fromQuiz: true }),
      onFinish: (results, agg) => {
        S.clearSession();
        if (agg.correct === agg.total) {
          S.markChunkDone(day, idx);
          chunkSuccess(agg, results);
        } else chunkSuccess(agg, results);
      },
    });
  }

  function chunkSuccess(agg) {
    const next = S.dayChunks(day).find((c) => !c.done);
    const allDone = S.stage1Ready(day);
    host.innerHTML = "";
    host.append(
      topBar(day, `קבוצה ${chunk.no} הושלמה`, "10/10 שליטה מלאה", go),
      el("div", { class: "card success", style: "text-align:center;max-width:640px;margin:0 auto" },
        el("div", { style: "font-size:46px" }, "🎯"),
        el("h2", { style: "margin:6px 0" }, `${agg.correct}/${agg.total} — שליטה מלאה!`),
        el("p", { class: "muted small", style: "margin:0 0 18px" },
          allDone ? "כל הקבוצות של היום נשלטו. הגיע הזמן למבחן המסכם." : `הקבוצה הבאה נפתחה: קבוצה ${chunk.no + 1}.`),
        el("div", { class: "row", style: "justify-content:center" },
          allDone
            ? el("button", { class: "btn primary", onclick: () => go("path", { day, view: "boss" }) }, "🏆 למבחן המסכם היומי")
            : el("button", { class: "btn primary", onclick: () => go("path", { day, view: "chunk", idx: chunk.idx + 1 }) }, `לקבוצה ${chunk.no + 1} →`),
          el("button", { class: "btn ghost", onclick: () => go("path", { day }) }, "חזרה ליום"))));
  }

  if (phase === "quiz") drawQuiz();
  else if (phase === "game") drawGame();
  else drawLearn();
}

/* ------------------------------------------------ STAGE 1C · boss quiz */
function bossQuiz(root, go, { day, resume = false }) {
  const words = S.dayWords(day);
  const sess = S.getSession();
  const isResumed = sess && sess.type === "boss" && sess.day === day;
  const qs = isResumed && sess.base ? sess.base : S.buildQuizQuestions(words, { pool: [] });
  const host = el("div", {});
  root.append(topBar(day, `🏆 מבחן מסכם · יום ${day}`, `כל ${words.length} המילים של היום · סדר אקראי · 100% חובה`, go), host);
  quizRunner(host, {
    title: "מבחן מסכם יומי",
    sub: `${words.length} מילים מעורבבות`,
    questions: qs,
    mastery: true,
    sessionMeta: { type: "boss", day },
    resumedState: isResumed ? sess : null,
    onExit: () => { S.clearSession(); go("path", { day }); },
    onWrong: (q) => S.grade(q.id, 1, { fromQuiz: true }),
    onFinish: (results, agg) => {
      S.clearSession();
      S.markStage(day, "s1", true);
      S.path().stats.bossQuizzes = (S.path().stats.bossQuizzes || 0) + 1;
      S.savePath();
      const pool = S.cumulativePool(day);
      const s2ok = pool.length === 0;
      const all = S.completeDayIfReady(day);
      host.innerHTML = "";
      host.append(el("div", { class: "card success", style: "text-align:center;max-width:680px;margin:0 auto" },
        el("div", { style: "font-size:46px" }, "🏆"),
        el("h2", { style: "margin:6px 0" }, `מבחן מסכם: ${agg.correct}/${agg.total}`),
        el("p", { class: "muted small", style: "margin:0 0 18px" },
          s2ok ? "שלב 1 הושלם. המשיכו לשלב 3 (תרגול שאלות אמיתיות)." : "שלב 1 הושלם. עכשיו שלב 2 — המבחן המצטבר המתחלף."),
        el("div", { class: "row", style: "justify-content:center" },
          s2ok
            ? el("button", { class: "btn primary", onclick: () => go("path", { day, view: "exam" }) }, "📝 לשלב 3 — שאלות אמיתיות")
            : el("button", { class: "btn primary", onclick: () => go("path", { day, view: "cumulative" }) }, "🔁 לשלב 2 — מבחן מצטבר"),
          el("button", { class: "btn ghost", onclick: () => go("path", { day }) }, "חזרה ליום"))));
      // No timed redirect. This was the second auto-eject: the boss-quiz summary
      // vanished after 2.6s if the quiz completed the day.
    },
  });
}

/* ------------------------------------------ STAGE 2 · cumulative rotation */
function cumulativeQuiz(root, go, { day, resume = false }) {
  const pool = S.cumulativePool(day);
  if (!pool.length) {
    root.append(el("div", { class: "empty" },
      el("div", { class: "e" }, "🌱"),
      el("p", {}, "זה היום הראשון — אין עדיין ימים קודמים לחזור עליהם."),
      el("button", { class: "btn primary", onclick: () => go("path", { day }) }, "חזרה ליום")));
    return;
  }
  const sess = S.getSession();
  const isResumed = sess && sess.type === "cumulative" && sess.day === day;
  const picked = S.cumulativeSelection(day);
  const qs = isResumed && sess.base ? sess.base : S.buildQuizQuestions(picked, { pool: S.pathCards() });
  const size = S.getState().settings.cumulativeSize || 30;
  const host = el("div", {});
  root.append(topBar(day, `🔁 מבחן מצטבר · יום ${day}`,
    `${picked.length} מתוך ${pool.length} מילים מימים 1–${day - 1} · בחירה מתחלפת לפי חשיפה`, go), host);
  quizRunner(host, {
    title: "מבחן מצטבר מתחלף",
    sub: `מכסת ${size} מילים · כל יום נבחרות אחרות`,
    questions: qs,
    mastery: true,
    sessionMeta: { type: "cumulative", day },
    resumedState: isResumed ? sess : null,
    onExit: () => { S.clearSession(); go("path", { day }); },
    onWrong: (q) => S.grade(q.id, 1, { fromQuiz: true }),
    onFinish: (results, agg) => {
      S.clearSession();
      S.recordCumulative(day, results);
      S.markStage(day, "s2", true);
      S.completeDayIfReady(day);
      const cov = S.cumulativeCoverage();
      host.innerHTML = "";
      host.append(el("div", { class: "card success", style: "text-align:center;max-width:680px;margin:0 auto" },
        el("div", { style: "font-size:46px" }, "🔁"),
        el("h2", { style: "margin:6px 0" }, `מבחן מצטבר: ${agg.correct}/${agg.total}`),
        el("p", { class: "muted small", style: "margin:0 0 6px" },
          `כוסו ${cov.tested} מתוך ${cov.learned} מילים שנלמדו עד כה. מחר ייבחרו מילים אחרות — כך כל המילים מסתובבות.`),
        el("div", { class: "row", style: "justify-content:center;margin-top:16px" },
          el("button", { class: "btn primary", onclick: () => go("path", { day, view: "exam" }) }, "📝 לשלב 3 — שאלות אמיתיות"),
          el("button", { class: "btn ghost", onclick: () => go("path", { day }) }, "חזרה ליום"))));
    },
  });
}

/* ------------------------------------------ STAGE 3 · daily real exam set */
function examSet(root, go, { day, resume = false }) {
  const set = S.dailyExamSet(day);
  const picks = set.parts.flatMap((p) => p.picks);
  if (!picks.length) {
    root.append(el("div", { class: "empty" }, el("p", {}, "לא נמצאו שאלות לסט היומי."),
      el("button", { class: "btn primary", onclick: () => go("path", { day }) }, "חזרה")));
    return;
  }
  const sess = S.getSession();
  const isResumed = sess && sess.type === "exam" && sess.day === day;
  const totalSecs = set.secs;
  let remaining = isResumed && typeof sess.remaining === "number" ? sess.remaining : totalSecs;
  let running = isResumed && typeof sess.running === "boolean" ? sess.running : true;
  let expired = remaining <= 0;
  let timer = null;
  const answers = isResumed && sess.answers ? { ...sess.answers } : {};
  const host = el("div", {});
  const timerEl = el("span", { class: "timer" }, fmtTime(remaining));
  const pauseBtn = el("button", { class: "btn sm ghost" }, running ? "⏸ השהה טיימר" : "▶ המשך טיימר");
  const statusEl = el("span", { class: "pill brand" }, `📝 ${describe(totalSecs).he}`);

  function persistExamSession() {
    S.saveSession({
      type: "exam",
      day,
      total: picks.length,
      answers,
      remaining,
      running,
    });
  }

  root.append(topBar(day, `📝 תרגול שאלות אמיתיות · יום ${day}`,
    `${picks.length} שאלות · ${describe(totalSecs).mmss} דקות · תחקור בסיום`, go), host);

  pauseBtn.addEventListener("click", () => {
    running = !running;
    pauseBtn.textContent = running ? "⏸ השהה טיימר" : "▶ המשך טיימר";
    persistExamSession();
    if (running) drawTimer(); else clearInterval(timer);
  });

  function draw() {
    host.innerHTML = "";
    const list = el("div", { class: "qlist" });
    const partsSeen = new Set();
    for (const p of set.parts) {
      if (!partsSeen.has(p.kind)) {
        partsSeen.add(p.kind);
        list.append(el("div", { class: "part-head" }, KIND_HE[p.kind] || p.kind));
      }
      let passageShown = null;
      for (const { q, examId, passage } of p.picks) {
        if (passage && passageShown !== passage.id) {
          passageShown = passage.id;
          list.append(el("div", { class: "card", style: "padding:16px" },
            el("div", { class: "pill brand", style: "margin-bottom:8px" }, `קטע ${passage.id} · שאלות ${passage.fromNo}–${passage.toNo}`),
            el("div", { class: "passage" }, passage.passage.split("\n\n").map((x) => el("p", {}, x)))));
        }
        list.append(qCard(q, examId));
      }
    }
    host.append(el("div", { class: "card", style: "margin-bottom:14px" },
      el("div", { class: "row", style: "justify-content:space-between" },
        el("div", { class: "row", style: "gap:8px" },
          ...set.parts.map((p) => el("span", { class: "pill brand" }, `${KIND_HE[p.kind]} ${p.picks.length}`))),
        el("div", { class: "row", style: "gap:10px" }, timerEl, pauseBtn, statusEl,
          el("button", { class: "btn sm primary", onclick: () => finish() }, "סיום ובדיקה")))),
      list);
    drawTimer();
  }

  function qCard(q, examId) {
    const node = el("div", { class: "qitem", dataset: { n: String(q.n) } },
      el("div", { class: "spread", style: "margin-bottom:8px" },
        el("div", { class: "row", style: "gap:8px" },
          el("span", { class: "pill" }, `${KIND_HE[q.kind] || ""} · ${q.n}`),
          el("span", { class: "tiny dim" }, examId.toUpperCase())),
        el("button", { class: "icbtn", title: "הקראה", onclick: () => speak(speakable(q.stem)) }, "🔊")),
      richNode(q.stem, { class: "stem" }),
      el("div", {}, q.options.map((opt, k) =>
        el("button", {
          class: `opt ${answers[q.n] === k ? "sel" : ""}`, onclick: (e) => select(e, q, k),
        }, el("span", { class: "n" }, String(k + 1)), el("span", { class: "o" }, opt)))),
      el("div", { class: "save-words" }));
    const unknown = S.unknownWords(q.stem, 4);
    if (unknown.length) {
      const bar = node.querySelector(".save-words");
      bar.append(el("span", { class: "tiny dim" }, "מילים לא מוכרות:"));
      for (const w of unknown) {
        bar.append(el("button", {
          class: "btn sm ghost", onclick: (e) => {
            const card = S.saveWord(w);
            if (card) { toast(`„${w}” נוספה לחפיסת 🔴`, "ok"); e.currentTarget.disabled = true; }
          },
        }, `➕ ${w}`));
      }
      bar.append(el("button", {
        class: "btn sm ghost", onclick: () => {
          const body = el("div", { class: "save-words" },
            (q.stem.match(/[A-Za-z][A-Za-z'-]{2,}/g) || []).slice(0, 24).map((w) =>
              el("button", { class: "btn sm ghost", onclick: (e) => { S.saveWord(w); e.currentTarget.disabled = true; toast(`„${w}” נשמרה`, "ok"); } }, w)));
          modal({ title: "בחרו מילים להוספה לחפיסת 🔴", body, actions: [{ label: "סגור", class: "ghost" }] });
        },
      }, "עוד…"));
    }
    return node;
  }

  function select(e, q, k) {
    answers[q.n] = k;
    const par = e.currentTarget.parentElement;
    par.querySelectorAll(".opt").forEach((o) => o.classList.remove("sel"));
    e.currentTarget.classList.add("sel");
    persistExamSession();
  }

  function drawTimer() {
    clearInterval(timer);
    timerEl.textContent = fmtTime(remaining);
    timerEl.className = "timer" + (remaining <= 0 ? " danger" : remaining < 60 ? " danger" : remaining < 180 ? " warn" : "");
    if (remaining <= 0) return;
    timer = setInterval(() => {
      if (!running) return;
      remaining = Math.max(0, remaining - 1);
      timerEl.textContent = fmtTime(remaining);
      timerEl.className = "timer" + (remaining === 0 ? " danger" : remaining < 60 ? " danger" : remaining < 180 ? " warn" : "");
      if (remaining === 0 && !expired) {
        // never eject the user: just flag it and keep the screen usable
        expired = true;
        clearInterval(timer);
        statusEl.textContent = "⏰ הזמן נגמר — אפשר עדיין לסיים ולקרוא תחקור";
        statusEl.className = "pill red";
        toast("הזמן נגמר — אפשר להמשיך לענות ולקרוא את התחקור", "err");
      }
    }, 1000);
  }

  function finish(auto = false) {
    clearInterval(timer); running = false;
    S.clearSession();
    let correct = 0;
    for (const { q } of picks) if (answers[q.n] === q.ans) correct++;
    S.recordDailyExam(day, correct);
    S.practiceStat(`day${day}`, correct);
    S.markStage(day, "s3", true);
    const all = S.completeDayIfReady(day);
    host.innerHTML = "";
    host.append(
      el("div", { class: "card", style: "text-align:center;max-width:680px;margin:0 auto" },
        el("div", { style: "font-size:46px" }, "📝"),
        el("h2", { style: "margin:6px 0" }, `${correct}/${picks.length} נכונות (${pct(correct, picks.length)}%)`),
        el("p", { class: "muted small", style: "margin:0 0 16px" },
          all ? "כל שלושת השלבים הושלמו — היום נסגר ב-100%!" : "הסט היומי הושלם. סגרו את שלבי היום כדי לפתוח את היום הבא."),
        el("div", { class: "row", style: "justify-content:center" },
          el("button", { class: "btn primary", onclick: () => reviewSet(picks, answers) }, "🔍 תחקור בעברית"),
          el("button", { class: "btn ghost", onclick: () => go("path", { day }) }, "חזרה ליום"))),
      reviewHost);
    // NO auto-navigation here. Finishing a set that also completes the day used
    // to `go("path")` after 2.2s, which threw the learner off the results screen
    // and the per-question review they had just asked for. The results screen is
    // now the final state: it stays until an explicit button is pressed.
    // The "day complete" news belongs to the day screen, not to a timed redirect.
  }

  const reviewHost = el("div", { class: "qlist", style: "margin-top:18px" });
  function reviewSet(list, ans) {
    reviewHost.innerHTML = "";
    reviewHost.append(el("h2", { class: "sec" }, "🔍 תחקור מלא"));
    for (const { q } of list) {
      const chosen = ans[q.n];
      const ok = chosen === q.ans;
      reviewHost.append(el("div", { class: "qitem" },
        el("div", { class: "spread", style: "margin-bottom:8px" },
          el("span", { class: "pill" }, `שאלה ${q.n}`),
          el("span", { class: `pill ${ok ? "green" : chosen === undefined ? "yellow" : "red"}` },
            ok ? "נכון" : chosen === undefined ? "לא נענה" : "שגוי")),
        el("div", { class: "stem" }, q.stem),
        el("div", {}, q.options.map((opt, k) => el("div", {
          class: `opt locked ${k === q.ans ? "correct" : k === chosen ? "wrong" : ""}`,
        }, el("span", { class: "n" }, String(k + 1)), el("span", { class: "o" }, opt)))),
        el("div", { class: "explain" }, q.explain)));
    }
    reviewHost.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  draw();
}

/* ------------------------------------------------------------ helpers */
function step(n, label, active) {
  return el("div", { class: `step ${active ? "on" : ""}` },
    el("span", { class: "n" }, String(n)), el("span", {}, label));
}

/**
 * The day-complete celebration.
 *
 * It is rendered IN PLACE. It used to be the other way round: finishing a set
 * or a boss quiz that completed the day fired `setTimeout(() => go("path"),…)`
 * and physically moved the learner here after 2.2-2.6s. That timeout is gone;
 * the results screen now stays put, and this card is what the day screen shows
 * when the learner gets there on their own.
 */
function celebrateInline(go, day) {
  const max = S.maxPathDay();
  const canNext = day + 1 <= max;
  return el("div", { class: "card success", id: "day-complete-card", style: "margin-top:16px;text-align:center" },
    el("div", { style: "font-size:44px" }, "🎉"),
    el("h2", { style: "margin:4px 0" }, `יום ${day} הושלם ב-100%`),
    el("p", { class: "muted small", style: "margin:0 0 16px" }, "כל שלושת השלבים סגורים. יום חדש נפתח."),
    el("div", { class: "row", style: "justify-content:center" },
      canNext
        ? el("button", { class: "btn primary", id: "btn-next-day", onclick: () => go("path", { day: day + 1 }) }, `ליום ${day + 1} →`)
        : null,
      el("button", { class: "btn ghost", onclick: () => go("dashboard") }, "לוח הבקרה")));
}

export { celebrateInline };
