/* =========================================================================
   Exams — focused practice + full timed simulation + debriefing
   ========================================================================= */
import * as S from "../store.js";
import { EXAMS, ATTRIBUTION } from "../../data/past_exams.js";
import { el, toast, fmtTime, pct, speak, modal } from "../ui.js";
import { richNode, speakable } from "../text.js";
import { sectionSeconds, describe } from "../timing.js";

// share with dashboard without a circular import
if (typeof window !== "undefined") window.__EXAMS__ = EXAMS;

export function render(root, go, params = {}) {
  if (params.view === "run") return runSection(root, go, { ...params, resume: !!params.resume });
  if (params.view === "review") return reviewSection(root, go, params);
  renderHub(root, go);
}

/* ------------------------------------------------------------------ hub */
function renderHub(root, go) {
  const st = S.getState();
  const head = el("div", { class: "spread", style: "margin-bottom:16px" },
    el("div", {},
      el("h1", { style: "margin:0" }, "מבחני מאל\"ו אמיתיים"),
      el("div", { class: "sub muted small" }, "4 נוסחי בחינות רשמיות · 285 שאלות · תחקור בעברית לכל שאלה")),
    el("button", { class: "btn primary", onclick: () => go("sim") }, "⏱ סימולציה מלאה"));

  const cards = el("div", { class: "grid g2" },
    EXAMS.map((e) => {
      const total = e.sections.reduce((a, s) => a + sectionQ(s).length, 0);
      const done = e.sections.filter((s) => st.exams[e.id]?.[s.no]?.doneAt).length;
      const corr = e.sections.reduce((a, s) => a + (st.exams[e.id]?.[s.no]?.correct || 0), 0);
      const ans = e.sections.reduce((a, s) => a + (st.exams[e.id]?.[s.no]?.total || 0), 0);
      return el("div", { class: "card" },
        el("div", { class: "spread" },
          el("div", {},
            el("div", { style: "font-weight:800;font-size:15px" }, e.label),
            el("div", { class: "tiny dim" }, `${e.sections.length} פרקים · ${total} שאלות`)),
          done ? el("span", { class: "pill green" }, ans ? `${Math.round((corr / ans) * 100)}%` : "הושלם") : el("span", { class: "pill" }, "חדש")),
        el("div", { class: "row", style: "margin-top:12px;gap:8px" },
          e.sections.map((s) => {
            const p = st.exams[e.id]?.[s.no];
            return el("button", {
              class: `btn sm ${p?.doneAt ? "green" : ""}`,
              title: `${sectionQ(s).length} שאלות · ${describe(sectionSeconds(s)).he}`,
              onclick: () => go("exams", { view: "run", examId: e.id, sectionNo: s.no }),
            }, `פרק ${s.no} · ${describe(sectionSeconds(s)).mmss}${p?.doneAt ? " ✓" : ""}`);
          })),
        el("div", { class: "bar", style: "margin-top:12px" },
          el("i", { style: `width:${pct(done, e.sections.length)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })),
        el("div", { class: "row tiny dim", style: "margin-top:6px;justify-content:space-between" },
          el("span", {}, `${done}/${e.sections.length} פרקים`),
          el("a", { href: e.url, target: "_blank", rel: "noopener" }, "PDF המקורי ↗")));
    }));

  root.append(head, cards,
    el("div", { class: "card", style: "margin-top:16px" },
      el("h2", { class: "sec" }, "🎯 תרגול ממוקד לפי סוג שאלה"),
      el("div", { class: "grid g3" },
        focusCard("השלמת משפטים", "Sentence Completion", countAll("sc"), () => go("exams", { view: "run", examId: EXAMS[0].id, sectionNo: 1, only: "sc" })),
        focusCard("ניסוח מחדש", "Restatement", countAll("rs"), () => go("exams", { view: "run", examId: EXAMS[0].id, sectionNo: 1, only: "rs" })),
        focusCard("קטעי קריאה", "Reading Comprehension", countAll("rc"), () => go("exams", { view: "run", examId: EXAMS[0].id, sectionNo: 1, only: "rc" })))),
    el("p", { class: "tiny dim", style: "margin-top:16px;line-height:1.7;max-width:80ch" }, ATTRIBUTION));
}

function focusCard(he, en, n, onClick) {
  return el("button", { class: "unit", onclick: onClick },
    el("div", { class: "t" }, he), el("div", { class: "c en" }, en),
    el("div", { class: "p" }, el("span", { class: "pill brand" }, `${n} שאלות`)));
}

function countAll(kind) {
  let n = 0;
  for (const e of EXAMS) for (const s of e.sections) {
    if (kind === "sc") n += s.completions.length;
    if (kind === "rs") n += s.restatements.length;
    if (kind === "rc") n += s.texts.reduce((a, t) => a + t.questions.length, 0);
  }
  return n;
}

const sectionQ = (s) => [
  ...s.completions.map((q) => ({ ...q, kind: "sc" })),
  ...s.restatements.map((q) => ({ ...q, kind: "rs" })),
  ...s.texts.flatMap((t) => t.questions.map((q) => ({ ...q, kind: "rc", textId: t.id }))),
];

/* --------------------------------------------------------------- runner */
function runSection(root, go, { examId, sectionNo, only, timed = 0, resume = false }) {
  const exam = EXAMS.find((e) => e.id === examId);
  const section = exam.sections.find((s) => s.no === sectionNo);
  const qs = sectionQ(section).filter((q) => !only || q.kind === only);
  const sess = S.getSession();
  const isResumed = sess && sess.type === "official_exam" && sess.examId === examId && sess.sectionNo === sectionNo;
  const answers = isResumed && sess.answers ? { ...sess.answers } : {};
  const flags = new Set(isResumed && sess.flags ? sess.flags : []);
  const totalSecs = timed > 0 ? timed : sectionSeconds(section, only || null);
  let remainingSecs = isResumed && typeof sess.remainingSecs === "number" ? sess.remainingSecs : totalSecs;
  let deadline = Date.now() + remainingSecs * 1000;
  let tStart = isResumed && sess.tStart ? sess.tStart : Date.now();
  let tickTimer = null;

  function persistExamRun() {
    S.saveSession({
      type: "official_exam",
      examId,
      sectionNo,
      only,
      timed,
      total: qs.length,
      answers,
      flags: Array.from(flags),
      remainingSecs,
      tStart,
    });
  }

  const timerEl = el("span", { class: "timer" }, fmtTime(remainingSecs));

  const qnav = el("div", { class: "qnav" });
  const qContainer = el("div", { class: "qlist" });

  const passageCol = el("div", { class: "passage-col" });
  const layout = el("div", { class: only === "rc" ? "split" : "" });

  function drawNav() {
    qnav.innerHTML = "";
    qs.forEach((q, i) => {
      qnav.append(el("button", {
        class: `d ${answers[q.n] !== undefined ? "done" : ""} ${flags.has(q.n) ? "flag" : ""}`,
        onclick: () => document.getElementById(`q-${q.n}`)?.scrollIntoView({ behavior: "smooth", block: "center" }),
      }, String(q.n)));
    });
  }

  function drawQuestions() {
    qContainer.innerHTML = "";
    let lastText = null;
    for (const q of qs) {
      if (q.kind === "rc" && q.textId !== lastText) {
        lastText = q.textId;
        const t = section.texts.find((x) => x.id === q.textId);
        qContainer.append(el("div", { class: "passage-preview" },
          el("div", { class: "pill brand" }, `קטע ${t.id}`),
          el("div", { class: "passage", style: "margin-top:8px" },
            t.passage.split("\n\n").map((p) => el("p", {}, p)))));
      }
      const item = el("div", { class: "qitem", id: `q-${q.n}` },
        el("div", { class: "spread", style: "margin-bottom:8px" },
          el("span", { class: "pill" }, `שאלה ${q.n}`),
          el("button", { class: "icbtn", onclick: () => { flags.has(q.n) ? flags.delete(q.n) : flags.add(q.n); persistExamRun(); drawNav(); }, title: "סימון לחזרה" }, "🚩")),
        el("div", { class: "stem" }, q.stem),
        el("div", {}, q.options.map((opt, k) =>
          el("button", {
            class: `opt ${answers[q.n] === k ? "sel" : ""}`,
            onclick: (e) => {
              answers[q.n] = k;
              e.currentTarget.parentElement.querySelectorAll(".opt").forEach((o) => o.classList.remove("sel"));
              e.currentTarget.classList.add("sel");
              persistExamRun();
              drawNav();
            },
          }, el("span", { class: "n" }, String(k + 1)), el("span", { class: "o" }, opt)))));
      qContainer.append(item);
    }
  }

  function drawPassage() {
    if (only !== "rc") return;
    passageCol.innerHTML = "";
    for (const t of section.texts) {
      passageCol.append(el("div", { style: "margin-bottom:22px" },
        el("div", { class: "pill brand", style: "margin-bottom:8px" }, `קטע ${t.id} · שאלות ${t.fromNo}-${t.toNo}`),
        el("div", { class: "passage" }, t.passage.split("\n\n").map((p) => el("p", {}, p)))));
    }
  }

  function updateTimer() {
    if (!totalSecs) return;
    const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    remainingSecs = left;
    timerEl.textContent = fmtTime(left);
    timerEl.className = "timer" + (left < 60 ? " danger" : left < 300 ? " warn" : "");
    if (left <= 0) { clearInterval(tickTimer); submit(true); }
  }

  function submit(auto = false) {
    clearInterval(tickTimer);
    const answered = Object.keys(answers).length;
    if (!auto && answered < qs.length) {
      const missing = qs.length - answered;
      modal({
        title: "לסיים את הפרק?",
        body: el("p", { class: "muted" }, `נותרו ${missing} שאלות ללא מענה. שאלות ללא מענה נחשבות שגויות.`),
        actions: [
          { label: "המשך לענות", class: "ghost" },
          { label: "סיום ובדיקה", class: "primary", onClick: () => { finish(); return true; } },
        ],
      });
      return;
    }
    finish();
  }

  function finish() {
    clearInterval(tickTimer);
    S.clearSession();
    let correct = 0;
    for (const q of qs) if (answers[q.n] === q.ans) correct++;
    S.saveExamSection(examId, sectionNo, {
      answers, correct, total: qs.length, secs: Math.round((Date.now() - tStart) / 1000), only: only || null, timed: totalSecs,
    });
    go("exams", { view: "review", examId, sectionNo, only });
  }

  root.append(
    el("div", { class: "exam-top" },
      el("button", { class: "icbtn", onclick: () => go("exams"), title: "יציאה" }, "←"),
      el("div", { style: "font-weight:800" }, `${exam.label.split("—")[1] || exam.id} · פרק ${sectionNo}`),
      el("span", { class: "pill" }, `${qs.length} שאלות`),
      el("div", { style: "margin-inline-start:auto;display:flex;gap:10px;align-items:center" }, timerEl,
        el("button", { class: "btn sm primary", onclick: () => submit(false) }, "סיום ובדיקה"))),
    el("div", { style: "margin:12px 0" }, qnav),
    layout);
  layout.append(...(only === "rc" ? [passageCol] : []), qContainer);
  drawQuestions(); drawNav(); drawPassage();
  if (totalSecs) { tickTimer = setInterval(updateTimer, 500); updateTimer(); }
}

/* --------------------------------------------------------------- review */
function reviewSection(root, go, { examId, sectionNo, only }) {
  const exam = EXAMS.find((e) => e.id === examId);
  const section = exam.sections.find((s) => s.no === sectionNo);
  const prog = S.getState().exams?.[examId]?.[sectionNo] || {};
  const answers = prog.answers || {};
  const qs = sectionQ(section);
  let correct = 0;
  for (const q of qs) if (answers[q.n] === q.ans) correct++;
  const score = S.estimateScore(correct, qs.length);
  const ex = S.exemptionStatus(score);
  const isPracticeMode = !!(prog.only || only);  // single-question-type practice is not a full section

  const head = el("div", { class: "spread", style: "margin-bottom:14px" },
    el("div", { class: "row", style: "gap:10px" },
      el("button", { class: "icbtn", onclick: () => go("exams") }, "←"),
      el("div", {},
        el("div", { style: "font-weight:800" }, `תחקור · ${exam.label.split("—")[1] || exam.id} · פרק ${sectionNo}`),
        el("div", { class: "tiny dim" },
          `${correct}/${qs.length} נכונות (${pct(correct, qs.length)}%)` +
          (isPracticeMode ? " · תרגול ממוקד — ללא אומדן ציון" : ` · אומדן NITE ≈ ${score}`) +
          (prog.timed ? ` · זמן רשמי ${describe(prog.timed).mmss}` : "")))),
    el("div", { class: "row", style: "gap:8px" },
      isPracticeMode ? el("span", { class: "pill brand" }, "תרגול ממוקד") : el("span", { class: `pill ${ex.color}` }, ex.label),
      el("button", { class: "btn sm", onclick: () => go("exams", { view: "run", examId, sectionNo }) }, "נסה שוב")));

  const gauge = scoreGauge(score);

  const perKind = new Map();
  for (const q of qs) {
    const k = perKind.get(q.kind) || { c: 0, t: 0 };
    k.t++; if (answers[q.n] === q.ans) k.c++;
    perKind.set(q.kind, k);
  }
  const kindNames = { sc: "השלמת משפטים", rs: "ניסוח מחדש", rc: "קטעי קריאה" };
  const kindRow = el("div", { class: "grid g3", style: "margin:14px 0" },
    [...perKind.entries()].map(([k, v]) => el("div", { class: "stat" },
      el("div", { class: "k" }, kindNames[k]),
      el("div", { class: "v", style: "font-size:22px" }, `${v.c}/${v.t}`),
      el("div", { class: "bar", style: "margin-top:6px" },
        el("i", { style: `width:${pct(v.c, v.t)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })))));

  const list = el("div", { class: "qlist" });
  for (const q of qs) {
    const chosen = answers[q.n];
    const ok = chosen === q.ans;
    const item = el("div", { class: "qitem", style: ok ? "" : "border-color:rgba(239,68,68,.35)" },
      el("div", { class: "spread", style: "margin-bottom:8px" },
        el("div", { class: "row", style: "gap:8px" },
          el("span", { class: "pill" }, `שאלה ${q.n}`),
          el("span", { class: `pill ${ok ? "green" : chosen === undefined ? "yellow" : "red"}` },
            ok ? "נכון" : chosen === undefined ? "לא נענה" : "שגוי")),
        el("div", { class: "row", style: "gap:6px" },
          el("button", { class: "icbtn", title: "הקראה", onclick: () => speak(speakable(q.stem)) }, "🔊"),
          el("button", { class: "icbtn", title: "שמור מילה לחפיסת 🔴", onclick: () => saveWordFromStem(q.stem) }, "➕"))),
      richNode(q.stem, { class: "stem" }),
      el("div", {}, q.options.map((opt, k) => {
        let cls = "opt locked";
        if (k === q.ans) cls += " correct";
        else if (k === chosen) cls += " wrong";
        return el("div", { class: cls },
          el("span", { class: "n" }, String(k + 1)),
          el("span", { class: "o", html: richNode(opt).innerHTML }));
      })),
      el("div", { class: "explain" }, q.explain));
    list.append(item);
  }

  root.append(head,
    el("div", { class: "grid g2", style: "align-items:center" },
      el("div", { class: "card", style: "text-align:center" },
        isPracticeMode ? practiceGauge(correct, qs.length) : gauge,
        isPracticeMode ? el("p", { class: "tiny dim", style: "margin:6px 0 0" },
          "אומדן ציון NITE מחושב רק על פרק שלם — כאן זה אחוז דיוק בתרגול.") : null),
      el("div", { class: "card" },
        el("h2", { class: "sec" }, "🎯 מה לעשות עכשיו"),
        el("ul", { class: "small muted", style: "margin:0;padding-inline-start:18px;line-height:1.9" },
          el("li", {}, "לחצו על ➕ ליד משפט כדי להוסיף מילים לא מוכרות לחפיסת 🔴."),
          el("li", {}, "המילה הכי שימושית בכל שאלה היא מילת הקישור — חפשו אותה ראשונה."),
          el("li", {}, "בקטע קריאה: קראו את השאלה, את הפסקה שמכילה את הציטוט, ורק אז את התשובות."),
          el("li", {}, `אומדן פטור: 134+. האתר אומד כרגע ${score}.`)))),
    kindRow,
    el("h2", { class: "sec" }, "📋 תחקור מלא"),
    list);
}

function practiceGauge(correct, total) {
  const p = pct(correct, total);
  const wrap = el("div", { class: "gauge" });
  const r = 92, c = 2 * Math.PI * r;
  const col = p >= 80 ? "#22c55e" : p >= 60 ? "#f5b400" : "#ef4444";
  wrap.innerHTML = `
    <svg width="230" height="230" viewBox="0 0 230 230">
      <circle cx="115" cy="115" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="14"/>
      <circle cx="115" cy="115" r="${r}" fill="none" stroke="${col}" stroke-width="14"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}"/>
    </svg>
    <div class="val"><b style="color:${col}">${p}%</b><span>דיוק בתרגול · ${correct}/${total}</span></div>`;
  return wrap;
}

function saveWordFromStem(stem) {
  // pick the longest content word that isn't already in the bank
  const words = [...new Set((stem.match(/[A-Za-z][A-Za-z'-]{5,}/g) || []))];
  if (!words.length) { toast("לא נמצאה מילה לשמירה", "err"); return; }
  const body = el("div", {},
    el("p", { class: "small muted" }, "בחרו מילה להוספה לחפיסת 🔴 (המילים הארוכות ביותר מוצגות ראשונות):"),
    el("div", { class: "row" }, words.slice(0, 14).map((w) =>
      el("button", { class: "btn sm", onclick: (e) => {
        const card = S.saveWord(w);
        if (card) toast(`„${w}” נוספה לחפיסת 🔴`, "ok");
        e.currentTarget.disabled = true;
      } }, w))));
  modal({ title: "הוספת מילה לחפיסה", body, actions: [{ label: "סגור", class: "ghost" }] });
}

export function scoreGauge(score, { label = "אומדן NITE · פטור ב-134", big } = {}) {
  const r = 92, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, (score - 50) / 100));
  const col = score >= 134 ? "#22c55e" : score >= 120 ? "#f5b400" : "#ef4444";
  const wrap = el("div", { class: "gauge" });
  wrap.innerHTML = `
    <svg width="230" height="230" viewBox="0 0 230 230">
      <circle cx="115" cy="115" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="14"/>
      <circle cx="115" cy="115" r="${r}" fill="none" stroke="${col}" stroke-width="14"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/>
    </svg>
    <div class="val"><b style="color:${col}">${big ?? score}</b><span>${label}</span></div>`;
  return wrap;
}
