/* =========================================================================
   Dashboard — 35-day command centre
   ========================================================================= */
import * as S from "../store.js";
import { el, pct, fmtDate, toast } from "../ui.js";

export function render(root, go) {
  const st = S.getState();
  const counts = S.statusCounts();
  const due = S.dueCounts();
  const day = S.currentPlanDay();
  const plan = S.PLAN[day - 1] || S.PLAN[0];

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
        el("div", { class: "pill brand" }, `יום ${day} מתוך 35 · ${plan.title}`),
        el("div", { class: "count", style: "margin-top:10px" },
          el("b", {}, String(daysLeft)),
          el("span", {}, "ימים עד הבחינה")),
        el("p", { class: "muted small", style: "margin:8px 0 0;max-width:56ch" },
          plan.sub)),
      el("div", { class: "row", style: "gap:10px" },
        el("div", { class: "exam-mini" },
          el("div", { class: "k" }, "תאריך בחינה"),
          el("div", { class: "v" }, fmtDate(examDate))),
        el("div", { class: "exam-mini" },
          el("div", { class: "k" }, "יעד יומי"),
          el("div", { class: "v" }, el("span", { dir: "ltr", style: "unicode-bidi:isolate" }, `${todayCount} / ${goal}`)),
          el("div", { class: "bar", style: "margin-top:7px;width:130px" },
            el("i", { style: `width:${goalPct}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })))),
    ),
    el("div", { class: "row", style: "margin-top:18px" },
      el("button", { class: "btn primary", onclick: () => go("study", { mode: "triage", deck: "all" }) }, "⚡ התחל סינון בזק"),
      el("button", { class: "btn", onclick: () => go("vocab") }, "📚 אוצר מילים"),
      el("button", { class: "btn", onclick: () => go("exams") }, `📝 מבחנים (${examAgg.sectionsDone}/${examAgg.sectionsTotal})`)),
  );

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

  root.append(hero, stats, breakdown, queues, planCard);
}

function dayRow(d, current, st) {
  const done = !!st.plan?.[d.i];
  const isToday = d.i === current;
  return el("div", { class: `day ${isToday ? "today" : ""} ${done ? "done" : ""}` },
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
