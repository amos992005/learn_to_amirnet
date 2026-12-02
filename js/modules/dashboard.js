/* =========================================================================
   Dashboard — 35-day command centre
   ========================================================================= */
import * as S from "../store.js";
import { el, pct, fmtDate, toast } from "../ui.js";
import { describe } from "../timing.js";
import { celebrateInline } from "./path.js";

export function render(root, go) {
  const st = S.getState();
  const counts = S.statusCounts();
  const due = S.dueCounts();
  const day = S.currentDay();
  const dayWords = S.dayWords(day);
  const chunks = S.dayChunks(day);
  const meta = S.dayMeta(day);
  const doneChunks = chunks.filter((c) => c.done).length;
  const progress = S.pathProgress();

  const examDate = st.settings.examDate;
  const daysLeft = Math.max(0, S.daysBetween(S.todayISO(), examDate));


  const examAgg = examTotals();
  const masteredPct = pct(counts.mastered, counts.total);

  /* -------- hero -------- */
  const hero = el("section", { class: "hero" },
    el("div", { class: "spread", style: "align-items:flex-start" },
      el("div", {},
        el("div", { class: "pill brand" }, `יום ${day} מתוך ${progress.max} · מסלול שליטה יומי`),
        el("div", { class: "count", style: "margin-top:10px" },
          el("b", {}, String(daysLeft)),
          el("span", {}, "ימים עד הבחינה")),
        el("p", { class: "muted small", style: "margin:8px 0 0;max-width:56ch" },
          `${dayWords.length} מילים היום · ${chunks.length} קבוצות של ${S.CHUNK_SIZE} · מבחן מסכם · מבחן מצטבר · ${S.dailyExamSet(day).n} שאלות אמיתיות`)),
      el("div", { class: "row", style: "gap:10px" },
        el("div", { class: "exam-mini" },
          el("div", { class: "k" }, "תאריך בחינה"),
          el("div", { class: "v" }, fmtDate(examDate))),
        el("div", { class: "exam-mini" },
          el("div", { class: "k" }, "קבוצות של 10 שהושלמו"),
          el("div", { class: "v" }, el("span", { dir: "ltr", style: "unicode-bidi:isolate" }, `${doneChunks} / ${chunks.length}`)),
          el("div", { class: "bar", style: "margin-top:7px;width:130px" },
            el("i", { style: `width:${pct(doneChunks, chunks.length)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })))),
    ),
    (() => {
      const activeSess = S.getSession();
      const continueLabel = S.sessionLabel(activeSess);

      const resumeAction = () => {
        if (!activeSess) return go("path", { day });
        if (activeSess.type === "chunk") {
          go("path", { day: activeSess.day, view: "chunk", idx: activeSess.idx, resume: 1 });
        } else if (activeSess.type === "boss") {
          go("path", { day: activeSess.day, view: "boss", resume: 1 });
        } else if (activeSess.type === "cumulative") {
          go("path", { day: activeSess.day, view: "cumulative", resume: 1 });
        } else if (activeSess.type === "exam") {
          go("path", { day: activeSess.day, view: "exam", resume: 1 });
        } else if (activeSess.type === "official_exam") {
          go("exams", { view: "run", examId: activeSess.examId, sectionNo: activeSess.sectionNo, resume: 1 });
        } else if (activeSess.type === "sim") {
          go("sim", { run: { examId: activeSess.examId, secs: activeSess.secs }, resume: 1 });
        } else if (activeSess.type === "replay") {
          go("random", { resume: 1 });
        } else {
          go("path", { day });
        }
      };

      return el("div", { class: "row", style: "margin-top:18px;flex-wrap:wrap;gap:10px" },
        activeSess && continueLabel
          ? el("button", {
              class: "btn primary",
              style: "background:linear-gradient(90deg,#0ea5e9,#6366f1);font-weight:700;box-shadow:0 0 14px rgba(14,165,233,0.35)",
              onclick: resumeAction,
            }, `▶ המשך: ${continueLabel}`)
          : el("button", { class: "btn primary", onclick: () => go("path", { day }) },
              meta.done ? "🎉 יום הושלם — חזרה" : doneChunks ? "▶ המשך את היום" : "▶ התחל את היום"),
        el("button", { class: "btn brand", onclick: () => go("random") }, "🎲 בוחן אקראי (30 מילים)"),
        el("button", { class: "btn", onclick: () => go("vocab") }, "📚 כל אוצר המילים"),
        el("button", { class: "btn", onclick: () => go("exams") }, `📝 מבחני מאל"ו (${examAgg.sectionsDone}/${examAgg.sectionsTotal})`));
    })(),
  );

  /* -------- today's three stages -------- */
  const pool = S.cumulativePool(day);
  const s1 = S.stage1Ready(day) || meta.s1;
  const s2 = meta.s2;
  const s2na = pool.length === 0;
  const s3 = meta.s3;
  const stageRow = el("div", { class: "stage-strip", style: "margin-top:16px" },
    stageTile(1, "שלב 1 · קבוצות של 10", `${doneChunks}/${chunks.length} קבוצות · מבחן מסכם ${meta.s1 ? "✅" : "ממתין"}`,
      s1, doneChunks === 0 ? "התחל" : "המשך", () => {
        const c = chunks.find((x) => !x.done) || chunks[0];
        go("path", { day, view: c.done ? "boss" : "chunk", idx: c.idx });
      }),
    stageTile(2, "שלב 2 · מבחן מצטבר מתחלף",
      s2na ? "נפתח ביום 2 — אחרי יום ראשון שלם" : `${Math.min(pool.length, st.settings.cumulativeSize || 30)} מתוך ${pool.length} מילים מימים קודמים`,
      s2, s2na ? "לא רלוונטי היום" : "פתח", () => go("path", { day, view: "cumulative" }), s2na),
    stageTile(3, "שלב 3 · שאלות אמיתיות", `${S.dailyExamSet(day).n} שאלות · ${describe(S.dailyExamSet(day).secs).mmss} דקות`, s3, "פתח", () => go("path", { day, view: "exam" })));

  /* -------- stat row -------- */
  const stats = el("div", { class: "grid g4", style: "margin-top:16px" },
    stat("🟢", "זוכר מעולה", counts.mastered, `${masteredPct}% מהמאגר`, "var(--green)"),
    stat("🟡", "לריענון", counts.refresh, `${due.refresh} לתרגול היום`, "var(--yellow)"),
    stat("🔴", "מילים קשות", counts.hard, `${due.hard} לתרגול היום`, "var(--red)"),
    stat("⚪", "טרם נראו", counts.unseen, `מתוך ${counts.total} כרטיסים`, "var(--dim)"),
  );

  /* -------- breakdown bar -------- */
  const breakdown = el("div", { class: "card", style: "margin-top:16px" },
    el("div", { class: "spread", style: "margin-bottom:10px" },
      el("h2", { class: "sec", style: "margin:0" }, "📊 מצב אוצר המילים"),
      el("span", { class: "small muted" }, `${counts.total} כרטיסים`)),
    el("div", { class: "stack" },
      seg(counts.mastered, counts.total, "var(--green)"),
      seg(counts.refresh, counts.total, "var(--yellow)"),
      seg(counts.hard, counts.total, "var(--red)"),
      seg(counts.unseen, counts.total, "rgba(255,255,255,.09)")),
    el("div", { class: "row small", style: "margin-top:10px;gap:16px" },
      leg("var(--green)", `מעולה ${counts.mastered}`),
      leg("var(--yellow)", `ריענון ${counts.refresh}`),
      leg("var(--red)", `קשה ${counts.hard}`),
      leg("rgba(255,255,255,.2)", `חדש ${counts.unseen}`)),
  );

  /* -------- queues -------- */
  const queues = el("div", { class: "grid g2", style: "margin-top:16px" },
    el("div", { class: "card" },
      el("h2", { class: "sec" }, "🔁 תור החזרות היום"),
      el("div", { class: "spread" },
        el("div", {},
          el("div", { class: "row", style: "gap:8px" },
            el("span", { class: "pill red" }, `🔴 ${due.hard}`),
            el("span", { class: "pill yellow" }, `🟡 ${due.refresh}`),
            el("span", { class: "pill green" }, `🟢 ${due.mastered}`)),
          el("p", { class: "small dim", style: "margin:10px 0 0" },
            due.total ? `${due.total} כרטיסים ממתינים. שינון קצר של 6–8 דקות יסגור אותם.` : "הכל סגור להיום 🎉 חזרו מחר.")),
        el("button", { class: "btn primary", disabled: !due.total, onclick: () => go("study", { mode: "srs", deck: "due" }) },
          due.total ? "התחל חזרות" : "אין חזרות")),
      el("div", { class: "row", style: "margin-top:12px" },
        el("button", { class: "btn sm", disabled: !counts.hard, onclick: () => go("study", { mode: "reflex", deck: "hard" }) }, "🔥 טריוויה על הקשות"),
        el("button", { class: "btn sm", disabled: !counts.refresh, onclick: () => go("study", { mode: "triage", deck: "refresh" }) }, "🟡 רענון מהיר"))),
    el("div", { class: "card" },
      el("h2", { class: "sec" }, "📝 מבחני מאל\"ו"),
      el("div", { class: "row", style: "gap:8px" },
        el("span", { class: "pill brand" }, `${examAgg.exams} בחינות`),
        el("span", { class: "pill" }, `${examAgg.questions} שאלות`),
        el("span", { class: "pill green" }, `${examAgg.sectionsDone} פרקים הושלמו`)),
      el("p", { class: "small dim", style: "margin:10px 0 0" },
        "שאלות אמיתיות מתוך נוסחי בחינות לדוגמה של מאל\"ו, כולל תחקור בעברית לכל שאלה."),
      el("div", { class: "row", style: "margin-top:12px" },
        el("button", { class: "btn sm primary", onclick: () => go("sim") }, "⏱ סימולציה"),
        el("button", { class: "btn sm", onclick: () => go("exams") }, "תרגול ממוקד"))),
  );

  /* -------- plan -------- */
  const planCard = el("div", { class: "card", style: "margin-top:16px" },
    el("div", { class: "spread", style: "margin-bottom:10px" },
      el("h2", { class: "sec", style: "margin:0" }, "🗓 ימי המסלול"),
      el("span", { class: "small muted" },
        `${S.pathCards().length} כרטיסים · ${S.maxPathDay()} ימים · ימים 1–2: ${S.quota(1)} · מיום 3: ${S.quota(3)}`)),
    el("div", { class: "plan" },
      S.dayAssignment().slice(Math.max(0, day - 2), day + 2).map((d) => pathDayRow(d.day))));

  root.append(hero, stageRow);
  if (S.isDayComplete(day)) root.append(celebrateInline(go, day));
  root.append(stats, breakdown, queues, planCard);
}

function stageTile(n, title, sub, done, cta, onClick, na = false) {
  return el("button", { class: `stage ${done ? "done" : ""} ${na ? "na" : ""}`, disabled: na, onclick: onClick },
    el("div", { class: "row", style: "gap:9px" },
      el("span", { class: "stage-badge" }, done ? "✓" : String(n)),
      el("div", {}, el("div", { class: "t" }, title), el("div", { class: "c" }, sub))),
    el("div", { class: "stage-cta" }, done ? "✅ הושלם" : cta));
}

function pathDayRow(dayNo) {
  const words = S.dayWords(dayNo);
  const chunks = S.dayChunks(dayNo);
  const doneChunks = chunks.filter((c) => c.done).length;
  const done = S.isDayComplete(dayNo);
  const isToday = dayNo === S.currentDay();
  const locked = dayNo > S.currentDay();
  return el("div", {
    class: `day ${isToday ? "today" : ""} ${done ? "done" : ""}`,
    style: `cursor:${locked ? "not-allowed" : "pointer"};${locked ? "opacity:.5" : ""}`,
    onclick: () => { if (!locked) window.__amirnet.go("path", { day: dayNo }); },
  },
    el("div", { class: "num" }, el("b", {}, String(dayNo)), el("span", {}, isToday ? "היום" : "יום")),
    el("div", { class: "grow" },
      el("div", { class: "t" }, `${words.length} מילים · ${chunks.length} קבוצות של ${S.CHUNK_SIZE}`),
      el("div", { class: "d" },
        `${doneChunks}/${chunks.length} קבוצות · מבחן מסכם ${S.dayMeta(dayNo).s1 ? "✅" : "—"} · ` +
        `מצטבר ${dayNo === 1 ? "—" : S.dayMeta(dayNo).s2 ? "✅" : "—"} · שאלות ${S.dayMeta(dayNo).s3 ? "✅" : "—"}`)),
    el("span", { class: `check ${done ? "on" : ""}` }, "✓"));
}

function stat(icon, label, value, desc, color) {
  return el("div", { class: "stat" },
    el("div", { class: "k" }, `${icon} ${label}`),
    el("div", { class: "v", style: `color:${color}` }, String(value)),
    el("div", { class: "d" }, desc));
}

const seg = (n, total, color) =>
  el("i", { style: `width:${pct(n, total)}%;background:${color}` });

const leg = (color, label) =>
  el("span", { class: "row", style: "gap:6px" },
    el("i", { style: `width:9px;height:9px;border-radius:3px;background:${color};display:inline-block` }), label);

function examTotals() {
  const exams = window.__EXAMS__ || [];
  const st = S.getState();
  let questions = 0, sectionsTotal = 0, sectionsDone = 0, correct = 0, answered = 0;
  for (const e of exams) {
    for (const s of e.sections) {
      sectionsTotal++;
      questions += s.completions.length + s.restatements.length + s.texts.reduce((a, t) => a + t.questions.length, 0);
      const prog = st.exams[e.id]?.[s.no];
      if (prog && prog.doneAt) {
        sectionsDone++;
        correct += prog.correct || 0;
        answered += prog.total || 0;
      }
    }
  }
  return { exams: exams.length, questions, sectionsTotal, sectionsDone, correct, answered };
}
