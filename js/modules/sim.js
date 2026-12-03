/* =========================================================================
   Simulation — multi-section timed exam, NITE-style, with final debrief
   ========================================================================= */
import * as S from "../store.js";
import { EXAMS } from "../../data/past_exams.js";
import { el, fmtTime, pct, toast, modal, speak } from "../ui.js";
import { scoreGauge } from "./exam.js";
import { richNode, speakable } from "../text.js";
import { sectionSeconds, describe } from "../timing.js";

const sectionQ = (s) => [
  ...s.completions.map((q) => ({ ...q, kind: "sc" })),
  ...s.restatements.map((q) => ({ ...q, kind: "rs" })),
  ...s.texts.flatMap((t) => t.questions.map((q) => ({ ...q, kind: "rc", textId: t.id }))),
];

export function render(root, go, params = {}) {
  if (params.run) return runSim(root, go, params.run, !!params.resume);
  if (params.result) return showResult(root, go, params.result);
  picker(root, go);
}

/* --------------------------------------------------------------- picker */
function picker(root, go) {
  root.append(
    el("h1", { style: "margin:0 0 4px" }, "סימולציה בתנאי בחינה"),
    el("p", { class: "muted small", style: "margin:0 0 18px" },
      "25 דקות לפרק, 3 פרקים ברצף — בדיוק כמו באמי\"ר/אמירנט. בסיום: ציון אומדן 50–150 ותחקור מלא."),
    el("div", { class: "grid g2" },
      EXAMS.map((e) => {
        const total = e.sections.reduce((a, s) => a + sectionQ(s).length, 0);
        return el("div", { class: "card" },
          el("div", { style: "font-weight:800" }, e.label),
          el("div", { class: "tiny dim", style: "margin-top:2px" },
            `${e.sections.length} פרקים · ${total} שאלות · ${describe(examSecs(e)).he}`),
          el("div", { class: "row", style: "margin-top:12px" },
            el("button", { class: "btn primary", onclick: () => go("sim", { run: { examId: e.id, secs: examSecs(e) } }) }, "▶ התחל סימולציה"),
            el("button", { class: "btn sm ghost", onclick: () => go("sim", { run: { examId: e.id, secs: 0 } }) }, "מצב ללא טיימר")));
      })),
    el("div", { class: "card", style: "margin-top:16px" },
      el("h2", { class: "sec" }, "📌 כללי זהב לסימולציה"),
      el("ul", { class: "small muted", style: "margin:0;padding-inline-start:18px;line-height:1.9" },
        el("li", {}, "אל תחזרו לשאלה קודמת — באמירנט אין חזרה אחורה בין פרקים."),
        el("li", {}, "שאלה שלא יודעים: סמנו 🚩 ונחשו. תשובה ריקה = 0 נקודות."),
        el("li", {}, "קראו את השורה המצוטטת בקטע לפני שאתם מסתכלים על התשובות."),
        el("li", {}, "בהשלמת משפטים: חפשו קודם את מילת הקישור — היא מסגירה את התשובה."))));
}

/* ------------------------------------------------------------------ run */
/** Official pacing for a whole exam, summed per section (seconds). */
function examSecs(e) {
  return e.sections.reduce((a, s) => a + sectionSeconds(s), 0);
}

function runSim(root, go, { examId, secs }, resume = false) {
  const exam = EXAMS.find((e) => e.id === examId);
  const sections = exam.sections;
  const sess = S.getSession();
  const isResumed = sess && sess.type === "sim" && sess.examId === examId;
  let si = isResumed && typeof sess.si === "number" ? sess.si : 0;
  const all = isResumed && sess.all ? { ...sess.all } : {}; // sectionNo -> {answers, correct, total, secs}
  let tick = null;

  function persistSimState(extra = {}) {
    S.saveSession({
      type: "sim",
      examId,
      secs,
      si,
      totalSections: sections.length,
      all,
      ...extra,
    });
  }

  function startSection() {
    if (si >= sections.length) return finish();
    const section = sections[si];
    const qs = sectionQ(section);
    const currSess = S.getSession();
    const isSecResumed = currSess && currSess.type === "sim" && currSess.examId === examId && currSess.si === si && currSess.currAnswers;
    const answers = isSecResumed ? { ...currSess.currAnswers } : {};
    const t0 = isSecResumed && currSess.t0 ? currSess.t0 : Date.now();
    const secLen = secs ? (secs > 0 ? sectionSeconds(section) : 0) : 0;
    let secRemaining = isSecResumed && typeof currSess.secRemaining === "number" ? currSess.secRemaining : secLen;
    const deadline = secRemaining ? Date.now() + secRemaining * 1000 : 0;

    persistSimState({ currAnswers: answers, secRemaining, t0 });

    const timerEl = el("span", { class: "timer" }, secLen ? fmtTime(secRemaining) : "∞");
    const qnav = el("div", { class: "qnav" });
    const list = el("div", { class: "qlist" });
    const passageCol = el("div", { class: "passage-col" });
    const layout = el("div", { class: "split" });

    root.innerHTML = "";
    root.append(
      el("div", { class: "exam-top" },
        el("span", { class: "pill brand" }, `פרק ${si + 1}/${sections.length}`),
        el("div", { style: "font-weight:800" }, exam.label.split("—")[1] || exam.id),
        el("span", { class: "pill" }, `${qs.length} שאלות`),
        el("div", { style: "margin-inline-start:auto;display:flex;gap:10px;align-items:center" }, timerEl,
          el("button", { class: "btn sm primary", onclick: () => nextSection(true) }, "סיום פרק →"))),
      el("div", { class: "bar", style: "margin:10px 0" },
        el("i", { style: `width:${pct(si, sections.length)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })),
      qnav, layout);
    layout.append(passageCol, list);

    // passages
    for (const t of section.texts) {
      passageCol.append(el("div", { style: "margin-bottom:22px" },
        el("div", { class: "pill brand", style: "margin-bottom:8px" }, `קטע ${t.id}`),
        el("div", { class: "passage" }, t.passage.split("\n\n").map((p) => el("p", {}, p)))));
    }

    function drawNav() {
      qnav.innerHTML = "";
      qs.forEach((q) => qnav.append(el("button", {
        class: `d ${answers[q.n] !== undefined ? "done" : ""}`,
        onclick: () => document.getElementById(`sq-${q.n}`)?.scrollIntoView({ behavior: "smooth", block: "center" }),
      }, String(q.n))));
    }

    for (const q of qs) {
      list.append(el("div", { class: "qitem", id: `sq-${q.n}` },
        el("div", { class: "row", style: "margin-bottom:6px;gap:6px" },
          el("span", { class: "pill" }, `שאלה ${q.n}`),
          el("span", { class: "pill", style: "font-size:10px" }, { sc: "השלמה", rs: "ניסוח", rc: "קריאה" }[q.kind])),
        richNode(q.stem, { class: "stem" }),
        el("div", {}, q.options.map((opt, k) =>
          el("button", { class: `opt ${answers[q.n] === k ? "sel" : ""}`, onclick: (e) => {
            answers[q.n] = k;
            e.currentTarget.parentElement.querySelectorAll(".opt").forEach((o) => o.classList.remove("sel"));
            e.currentTarget.classList.add("sel");
            persistSimState({ currAnswers: answers, secRemaining, t0 });
            drawNav();
          } }, el("span", { class: "n" }, String(k + 1)), el("span", { class: "o" }, opt))))));
    }
    drawNav();

    if (secLen) {
      tick = setInterval(() => {
        const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
        timerEl.textContent = fmtTime(left);
        timerEl.className = "timer" + (left < 60 ? " danger" : left < 300 ? " warn" : "");
        if (left <= 0) nextSection(false);
      }, 500);
    }

    function nextSection(manual) {
      clearInterval(tick);
      let correct = 0;
      for (const q of qs) if (answers[q.n] === q.ans) correct++;
      all[section.no] = { answers, correct, total: qs.length, secs: Math.round((Date.now() - t0) / 1000) };
      S.saveExamSection(examId, section.no, { answers, correct, total: qs.length, secs: all[section.no].secs, timed: secs });
      si++;
      if (si >= sections.length) finish();
      else startSection();
    }

    window.__simNext = nextSection;
  }

  function finish() {
    clearInterval(tick);
    S.clearSession();
    const result = { examId, sections: all };
    go("sim", { result });
  }

  startSection();
}

/* --------------------------------------------------------------- result */
function showResult(root, go, { examId, sections }) {
  const exam = EXAMS.find((e) => e.id === examId);
  let correct = 0, total = 0;
  const rows = [];
  for (const s of exam.sections) {
    const r = sections[s.no] || {};
    correct += r.correct || 0;
    total += r.total || 0;
    rows.push({ no: s.no, ...r });
  }
  const score = S.estimateScore(correct, total);
  const ex = S.exemptionStatus(score);
  const p = pct(correct, total);
  const time = rows.reduce((a, r) => a + (r.secs || 0), 0);

  // error taxonomy
  const kinds = { sc: { c: 0, t: 0 }, rs: { c: 0, t: 0 }, rc: { c: 0, t: 0 } };
  for (const s of exam.sections) {
    const r = sections[s.no];
    if (!r) continue;
    for (const q of sectionQ(s)) {
      kinds[q.kind].t++;
      if (r.answers?.[q.n] === q.ans) kinds[q.kind].c++;
    }
  }

  root.append(
    el("h1", { style: "margin:0 0 4px" }, "תוצאות הסימולציה"),
    el("p", { class: "muted small", style: "margin:0 0 18px" }, exam.label),
    el("div", { class: "grid g2", style: "align-items:center" },
      el("div", { class: "card", style: "text-align:center" },
        scoreGauge(score),
        el("div", { class: "row", style: "justify-content:center;margin-top:8px" },
          el("span", { class: `pill ${ex.color}` }, ex.label))),
      el("div", {},
        el("div", { class: "grid g2" },
          el("div", { class: "stat" }, el("div", { class: "k" }, "תשובות נכונות"),
            el("div", { class: "v" }, `${correct}/${total}`), el("div", { class: "d" }, `${p}% דיוק`)),
          el("div", { class: "stat" }, el("div", { class: "k" }, "זמן כולל"),
            el("div", { class: "v" }, fmtTime(time)), el("div", { class: "d" }, "בכל הפרקים"))),
        el("div", { class: "card", style: "margin-top:12px" },
          el("h2", { class: "sec" }, "פירוט לפי סוג שאלה"),
          ["sc", "rs", "rc"].map((k) => el("div", { style: "margin-bottom:10px" },
            el("div", { class: "spread small" },
              el("span", {}, { sc: "השלמת משפטים", rs: "ניסוח מחדש", rc: "קטעי קריאה" }[k]),
              el("b", {}, `${kinds[k].c}/${kinds[k].t}`)),
            el("div", { class: "bar", style: "margin-top:4px" },
              el("i", { style: `width:${pct(kinds[k].c, kinds[k].t)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` }))))))),
    el("div", { class: "card", style: "margin-top:16px" },
      el("h2", { class: "sec" }, "🧭 תחקור — 3 המסקנות החשובות"),
      el("ul", { class: "small muted", style: "margin:0;padding-inline-start:18px;line-height:1.9" },
        el("li", {}, score >= 134
          ? "אתה בטווח הפטור. שמרו על קצב של סימולציה בשבוע עד הבחינה."
          : `חסרות כ-${Math.max(0, 134 - score)} נקודות לפטור. כל 5 נקודות ≈ 2 שאלות נוספות.`),
        el("li", {}, kinds.rc.t && pct(kinds.rc.c, kinds.rc.t) < 60
          ? "החולשה העיקרית: קטעי קריאה. תרגלו קריאה עם הדגשת מילות קישור (however, thus, whereas)."
          : "קטעי קריאה בסדר — המשיכו לתרגל קטע אחד ביום עם שעון."),
        el("li", {}, "המילים שנפלתם עליהן בסימולציה נשמרות אוטומטית לחפיסת 🔴 — פתחו טריוויה 4 שניות עכשיו.")),
      el("div", { class: "row", style: "margin-top:12px" },
        el("button", { class: "btn primary", onclick: () => go("study", { mode: "reflex", deck: "hard" }) }, "🔥 תרגל את המילים שנפלו"),
        el("button", { class: "btn", onclick: () => go("sim") }, "סימולציה נוספת"),
        el("button", { class: "btn ghost", onclick: () => go("exams") }, "לתחקור פרק-פרק"))),
    el("h2", { class: "sec", style: "margin-top:20px" }, "תחקור לפי פרק"),
    el("div", { class: "list" }, rows.map((r) =>
      el("div", { class: "li" },
        el("div", { class: "grow" }, el("div", { class: "t" }, `פרק ${r.no}`),
          el("div", { class: "s" }, `${r.correct || 0}/${r.total || 0} נכונות · ${fmtTime(r.secs || 0)}`)),
        el("div", { class: "bar", style: "width:110px" },
          el("i", { style: `width:${pct(r.correct || 0, r.total || 1)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })),
        el("button", { class: "btn sm", onclick: () => go("exams", { view: "review", examId, sectionNo: r.no }) }, "תחקור")))));
}
