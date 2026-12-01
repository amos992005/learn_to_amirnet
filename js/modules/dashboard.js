/* =========================================================================
   Dashboard — 35-day command centre
   ========================================================================= */
import * as S from "../store.js";
import { el, pct, fmtDate, toast } from "../ui.js";
import { celebrateInline } from "./path.js";

export function render(root, go) {
  const st = S.getState();
  const counts = S.statusCounts();
  const due = S.dueCounts();
  const day = S.currentDay();
  const plan = S.PLAN[Math.min(day, S.PLAN.length) - 1] || S.PLAN[0];
  const dayWords = S.dayWords(day);
  const chunks = S.dayChunks(day);
  const meta = S.dayMeta(day);
  const doneChunks = chunks.filter((c) => c.done).length;
  const progress = S.pathProgress();

  const examDate = st.settings.examDate;
  const daysLeft = Math.max(0, S.daysBetween(S.todayISO(), examDate));
  const today = S.todayISO();
  const todayCount = st.stats.byDay?.[today] || 0;
  const goal = st.settings.dailyGoal || 60;
  const goalPct = pct(todayCount, goal);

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
    el("div", { class: "row", style: "margin-top:18px" },
      el("button", { class: "btn primary", onclick: () => go("path", { day }) },
        meta.done ? "🎉 יום הושלם — חזרה" : doneChunks ? "▶ המשך את היום" : "▶ התחל את היום"),
      el("button", { class: "btn", onclick: () => go("vocab") }, "📚 כל אוצר המילים"),
      el("button", { class: "btn", onclick: () => go("exams") }, `📝 מבחני מאל"ו (${examAgg.sectionsDone}/${examAgg.sectionsTotal})`)),
  );

  /* -------- today's three stages -------- */
  const pool = S.cumulativePool(day);
  const s1 = S.stage1Ready(day) || meta.s1;
  const s2 = meta.s2 || pool.length === 0;
  const s3 = meta.s3;
  const stageRow = el("div", { class: "stage-strip", style: "margin-top:16px" },
    stageTile(1, "שלב 1 · קבוצות של 10", `${doneChunks}/${chunks.length} קבוצות · מבחן מסכם ${meta.s1 ? "✅" : "ממתין"}`,
      s1, doneChunks === 0 ? "התחל" : "המשך", () => {
        const c = chunks.find((x) => !x.done) || chunks[0];
        go("path", { day, view: c.done ? "boss" : "chunk", idx: c.idx });
      }),
    stageTile(2, "שלב 2 · מבחן מצטבר מתחלף", pool.length ? `${Math.min(pool.length, st.settings.cumulativeSize || 30)} מתוך ${pool.length} מילים מימים קודמים` : "נפתח ביום 2", s2, "פתח", () => go("path", { day, view: "cumulative" })),
    stageTile(3, "שלב 3 · שאלות אמיתיות", `${S.dailyExamSet(day).n} שאלות · ${S.dailyExamSet(day).minutes} דקות`, s3, "פתח", () => go("path", { day, view: "exam" })));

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
      el("h2", { class: "sec", style: "margin:0" }, "🗓 תוכנית 35 יום"),
      el("button", { class: "btn sm ghost", onclick: () => go("plan") }, "לתוכנית המלאה")),
    el("div", { class: "plan" }, S.PLAN.slice(Math.max(0, day - 2), Math.min(35, day + 2)).map((d) => dayRow(d, day, st))),
  );

  root.append(hero, stageRow);
  if (S.isDayComplete(day)) root.append(celebrateInline(go, day));
  root.append(stats, breakdown, queues, planCard);
}

function stageTile(n, title, sub, done, cta, onClick) {
  return el("button", { class: `stage ${done ? "done" : ""}`, onclick: onClick },
    el("div", { class: "row", style: "gap:9px" },
      el("span", { class: "stage-badge" }, done ? "✓" : String(n)),
      el("div", {}, el("div", { class: "t" }, title), el("div", { class: "c" }, sub))),
    el("div", { class: "stage-cta" }, done ? "✅ הושלם" : cta));
}

function dayRow(d, current, st) {
  const done = !!st.plan?.[d.i] || S.isDayComplete(d.i);
  const isToday = d.i === current;
  return el("div", { class: `day ${isToday ? "today" : ""} ${done ? "done" : ""}`, style: "cursor:pointer",
    onclick: () => window.__amirnet.go("path", { day: d.i }) },
    el("div", { class: "num" }, el("b", {}, String(d.i)), el("span", {}, isToday ? "היום" : "יום")),
    el("div", { class: "grow" }, el("div", { class: "t" }, d.title), el("div", { class: "d" }, d.sub)),
    el("span", { class: "check" }, "✓"));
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
