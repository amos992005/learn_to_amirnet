/* =========================================================================
   Vocabulary Reactivation Engine
   Modes: triage (רמזור) · srs (כרטיסיות) · reflex (4s) · importer
   ========================================================================= */
import * as S from "../store.js";
import { el, toast, speak, speakButton, pct, modal, appendChildren } from "../ui.js";
import { shuffle } from "../store.js";
import { addWordModal } from "./addword.js";

export function render(root, go, params = {}) {
  if (params.mode) startSession(root, go, params);
  else renderPicker(root, go);
}

/* ------------------------------------------------------------- picker */
function renderPicker(root, go) {
  const counts = S.statusCounts();
  const due = S.dueCounts();
  const allWords = S.allCards();
  const days = S.dayAssignment();
  const curDay = S.currentDay();

  // Create word-to-day lookup map
  const wordDayMap = new Map();
  days.forEach((d) => {
    d.ids.forEach((id) => wordDayMap.set(id, d.day));
  });

  const head = el("div", { class: "spread", style: "margin-bottom:16px" },
    el("div", {},
      el("h1", { style: "margin:0" }, "אוצר מילים · EN → HE"),
      el("div", { class: "sub muted small" }, "זיהוי פסיבי בלבד — אנגלית בפרונט, עברית בתשובה. בדיוק כמו באמירנט.")),
    el("div", { class: "row", style: "gap:8px" },
      el("button", { class: "btn sm", onclick: () => addWordModal() }, "➕ מילה ידנית"),
      el("button", { class: "btn", onclick: () => importerModal() }, "⬇ ייבוא מ-Quizlet")));

  // Top Statistics Bar
  const statsBar = el("div", { class: "card", style: "margin-bottom:18px;padding:14px 18px" },
    el("div", { class: "spread", style: "flex-wrap:wrap;gap:12px" },
      el("div", { class: "row", style: "gap:18px;flex-wrap:wrap" },
        el("div", {}, el("span", { class: "tiny dim", style: "display:block" }, "סה״כ במסלול"), el("b", { style: "font-size:18px" }, "1,276 מילים")),
        el("div", {}, el("span", { class: "tiny dim", style: "display:block" }, "מילות קישור VIP"), el("b", { style: "font-size:18px;color:var(--brand)" }, "108")),
        el("div", {}, el("span", { class: "tiny dim", style: "display:block" }, "סט Quizlet מקורי"), el("b", { style: "font-size:18px;color:var(--green)" }, "1,175")),
      ),
      el("div", { class: "row", style: "gap:10px" },
        el("span", { class: "pill green" }, `🟢 ${counts.mastered} נשלטות`),
        el("span", { class: "pill yellow" }, `🟡 ${counts.refresh} לריענון`),
        el("span", { class: "pill red" }, `🔴 ${counts.hard} קשות`),
      )));

  const quick = el("div", { class: "grid g3", style: "margin-bottom:18px" },
    quickCard("🎯", "המשך את המסלול היומי", (() => { const d = S.currentDay(); return `יום ${d} · ${S.dayWords(d).length} מילים · ${S.dayChunks(d).length} קבוצות`; })(), () => go("path", { day: S.currentDay() }), "primary"),
    quickCard("⚡", "סינון בזק · רמזור", `${counts.unseen} מילים חדשות`, () => go("study", { mode: "triage", deck: "all" }), ""),
    quickCard("🔁", "חזרות היום", `${due.total} כרטיסים ממתינים`, () => go("study", { mode: "srs", deck: "due" }), due.total ? "" : "disabled"),
    quickCard("🔥", "טריוויה 4 שניות", `${counts.hard} מילים קשות`, () => go("study", { mode: "reflex", deck: "hard" }), counts.hard ? "" : "disabled"));

  // Search Box Section
  let searchQuery = "";
  const searchInput = el("input", {
    type: "search",
    class: "inp",
    placeholder: "🔍 חיפוש מילה באנגלית, בעברית, יום מתוכנן או מקור...",
    style: "width:100%;padding:10px 14px;font-size:15px;margin-bottom:10px",
  });
  const searchResultsDiv = el("div", { class: "learn-list", style: "margin-bottom:24px" });

  function renderSearchResults() {
    searchResultsDiv.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      searchResultsDiv.style.display = "none";
      return;
    }
    searchResultsDiv.style.display = "block";
    const matches = allWords.filter((w) => {
      const enMatch = (w.en || "").toLowerCase().includes(q);
      const heMatch = (w.he || "").includes(q);
      const extraMatch = (w.he_extra || "").includes(q);
      return enMatch || heMatch || extraMatch;
    }).slice(0, 50);

    if (!matches.length) {
      searchResultsDiv.append(el("div", { class: "card muted small", style: "text-align:center" }, "לא נמצאו מילים תואמות"));
      return;
    }

    searchResultsDiv.replaceChildren();
    const countHeader = el("div", { class: "small dim", style: "margin-bottom:8px" }, `נמצאו ${matches.length} תוצאות:`);
    searchResultsDiv.append(countHeader);

    for (const c of matches) {
      const assignedDay = wordDayMap.get(c.id);
      const poolLabel = c.deck === "connectors" ? "מילת קישור VIP" : (c.deck === "quizlet" ? "סט Quizlet" : "מיובא/ידני");
      const poolBadgeClass = c.deck === "connectors" ? "pill brand" : "pill green";
      
      const row = el("div", { class: "learn-row", style: "align-items:center" },
        el("div", { class: "grow" },
          el("div", { class: "en-w" }, c.en),
          el("div", { class: "tiny dim" }, c.learn_display || (c.he + (c.he_extra ? ` (also: ${c.he_extra})` : "")))),
        el("div", { class: "row", style: "gap:8px" },
          assignedDay ? el("span", { class: "pill ghost" }, `יום ${assignedDay}`) : null,
          el("span", { class: poolBadgeClass }, poolLabel),
          el("button", { class: "speak", "aria-label": "הקראה", onclick: () => speak(c.en) }, "🔊")));
      searchResultsDiv.append(row);
    }
  }

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderSearchResults();
  });

  const searchCard = el("div", { class: "card", style: "margin-bottom:20px" },
    el("h2", { class: "sec", style: "margin:0 0 10px" }, "🔍 חיפוש מילים במאגר"),
    searchInput,
    searchResultsDiv);

  /* --- study days (daily mastery path) --- */
  const dayGrid = el("div", { class: "chunk-grid", style: "margin-bottom:24px" },
    days.map((d) => {
      const words = S.dayWords(d.day);
      const done = S.isDayComplete(d.day);
      const isCur = d.day === curDay;
      const chunksDone = S.chunksDoneCount(d.day);
      return el("button", {
        class: `chunk ${done ? "done" : ""} ${isCur ? "next" : ""} ${d.day > curDay ? "locked" : ""}`,
        onclick: () => go("path", { day: d.day }),
      },
        el("div", { class: "row", style: "gap:8px" },
          el("span", { class: "chunk-n" }, done ? "✅" : isCur ? "▶" : String(d.day)),
          el("div", {},
            el("div", { class: "t" }, `יום ${d.day}`),
            el("div", { class: "c" }, `${words.length} מילים · ${Math.ceil(words.length / 10)} קבוצות`))),
        el("div", { class: "bar" }, el("i", { style: `width:${pct(chunksDone, Math.ceil(words.length / 10))}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })),
        el("div", { class: "c tiny" }, done ? "100% הושלם" : `${chunksDone}/${Math.ceil(words.length / 10)} קבוצות · ${words[0]?.en || ""}`));
    }));

  const special = el("div", { class: "units", style: "margin-bottom:18px" },
    specUnit("🔴", "חפיסת מילים קשות", counts.hard, () => go("study", { mode: "srs", deck: "hard" }), "hard"),
    specUnit("🟡", "חפיסת רענון", counts.refresh, () => go("study", { mode: "triage", deck: "refresh" }), "ref"),
    specUnit("🟢", "מאומת — לסקירה", counts.mastered, () => go("study", { mode: "triage", deck: "mastered" }), ""),
    specUnit("➕", "הוספה ידנית / ייבוא", Object.keys(S.getState().imported).length, () => addWordModal(), ""));

  root.append(
    head,
    statsBar,
    quick,
    searchCard,
    el("h2", { class: "sec" }, `🎯 סט Quizlet ומילות קישור — מסלול יומי (${days.length} ימים · ${allWords.length} מילים)`),
    dayGrid,
    special
  );
}
function quickCard(icon, title, sub, onClick, variant) {
  return el("button", {
    class: "card flat unit", style: "text-align:start", onclick: onClick,
    disabled: variant === "disabled",
  },
    el("div", { class: "row", style: "gap:10px" },
      el("span", { style: "font-size:24px" }, icon),
      el("div", {}, el("div", { class: "t" }, title), el("div", { class: "c" }, sub))));
}

function specUnit(icon, title, n, onClick, variant) {
  return el("button", { class: `unit special ${variant}`, onclick: onClick },
    el("div", { class: "row", style: "gap:9px" },
      el("span", { style: "font-size:19px" }, icon),
      el("div", {}, el("div", { class: "t" }, title), el("div", { class: "c" }, `${n} כרטיסים`))));
}

function unitStatus(cards) {
  const c = { mastered: 0, refresh: 0, hard: 0, unseen: 0 };
  for (const card of cards) {
    const st = S.stOf(card.id);
    if (st === 3) c.mastered++; else if (st === 2) c.refresh++; else if (st === 1) c.hard++; else c.unseen++;
  }
  return c;
}

/* ---------------------------------------------------------- session */
function startSession(root, go, params) {
  const { mode = "triage", deck = "all" } = params;
  let cards = deck === "due" ? S.dueCards() : S.deckCards(deck);
  cards = cards.filter((c) => c.en && c.he);
  if (!cards.length) {
    root.append(el("div", { class: "empty" },
      el("div", { class: "e" }, "🗂"),
      el("p", {}, "אין כרטיסים בחפיסה הזו עדיין."),
      el("button", { class: "btn primary", onclick: () => go("vocab") }, "חזרה לבחירת חפיסה")));
    return;
  }
  if (mode === "triage") triageMode(root, go, cards, deck);
  else if (mode === "srs") srsMode(root, go, cards, deck);
  else reflexMode(root, go, cards, deck);
}

function sessionTop(title, sub, onExit, extra) {
  return el("div", { class: "spread", style: "margin-bottom:14px" },
    el("div", { class: "row", style: "gap:10px" },
      el("button", { class: "icbtn", onclick: onExit, "aria-label": "יציאה" }, "←"),
      el("div", {}, el("div", { style: "font-weight:800;font-size:15px" }, title),
        el("div", { class: "tiny dim" }, sub))),
    el("div", { class: "row", style: "gap:8px" }, extra || null));
}

function progressLine(i, total) {
  return el("div", { style: "width:min(100%,560px)" },
    el("div", { class: "bar" }, el("i", { style: `width:${pct(i, total)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })),
    el("div", { class: "row tiny dim", style: "justify-content:space-between;margin-top:5px" },
      el("span", { dir: "ltr", style: "unicode-bidi:isolate" }, `${i} / ${total}`), el("span", {}, "רווח = הצג משמעות · 1/2/3 = רמזור")));
}

/* ------------------------------------------------------------- TRIAGE */
function triageMode(root, go, cards, deck) {
  let i = 0, revealed = false;
  const counts = { 3: 0, 2: 0, 1: 0 };
  const exit = () => { finish(); go("vocab"); };

  const box = el("div", {});
  root.append(box);

  function draw() {
    box.innerHTML = "";
    if (i >= cards.length) return finish();
    const card = cards[i];
    const st = S.stOf(card.id);
    const flash = el("div", { class: "flash", style: "cursor:pointer" },
      el("div", { class: "pos" }, `${card.pos || ""}${st ? " · " + ["", "🔴", "🟡", "🟢"][st] : ""}`),
      el("div", {},
        el("div", { class: `w ${card.en.length > 18 ? "small" : ""}` }, card.en),
        revealed
          ? el("div", {},
              el("div", { class: "h" }, card.he),
              card.ex ? el("div", { class: "ex" }, card.ex) : null)
          : el("div", { class: "small dim", style: "margin-top:14px" }, "לחצו להצגת המשמעות (רווח)")));

    const tri = el("div", { class: "triage-grid" },
      triBtn("g", "🟢", "זוכר מעולה", "1", () => gradeAndNext(3)),
      triBtn("y", "🟡", "מוכר — לריענון", "2", () => gradeAndNext(2)),
      triBtn("r", "🔴", "לא זוכר — לשינון", "3", () => gradeAndNext(1)));

    flash.addEventListener("click", () => { revealed = true; draw(); });

    box.append(
      sessionTop("סינון בזק · רמזור", `${deckLabel(deck)} · ${cards.length} כרטיסים`, exit,
        el("div", { class: "row", style: "gap:7px" },
        el("span", { class: "pill green" }, `🟢 ${counts[3]}`),
        el("span", { class: "pill yellow" }, `🟡 ${counts[2]}`),
        el("span", { class: "pill red" }, `🔴 ${counts[1]}`))),
      progressLine(i, cards.length),
      el("div", { class: "flash-wrap" }, flash,
        el("div", { class: "row", style: "gap:10px" },
          speakButton(card.en),
          el("button", { class: "btn sm ghost", onclick: () => { revealed = true; draw(); } }, "הצג משמעות"),
          el("button", { class: "btn sm ghost", onclick: () => addWordModal() }, "➕ מילה"))),
      tri);
    window.__triageKeys = (e) => {
      if (["1", "2", "3"].includes(e.key)) { e.preventDefault(); gradeAndNext({ 1: 3, 2: 2, 3: 1 }[e.key]); }
      else if (e.key === " ") { e.preventDefault(); revealed = true; draw(); }
    };
  }

  function gradeAndNext(st) {
    const card = cards[i];
    S.grade(card.id, st);
    counts[st]++;
    i++; revealed = false;
    draw();
  }

  function finish() {
    window.__triageKeys = null;
    const n = counts[3] + counts[2] + counts[1];
    if (!n) return;
    box.append(el("div", { class: "card", style: "text-align:center;margin-top:16px" },
      el("div", { style: "font-size:34px" }, "✅"),
      el("h2", {}, `סיימת ${n} כרטיסים`),
      el("div", { class: "row", style: "justify-content:center;margin:12px 0" },
        el("span", { class: "pill green" }, `🟢 ${counts[3]}`),
        el("span", { class: "pill yellow" }, `🟡 ${counts[2]}`),
        el("span", { class: "pill red" }, `🔴 ${counts[1]}`)),
      el("div", { class: "row", style: "justify-content:center" },
        counts[1] ? el("button", { class: "btn red", onclick: () => go("study", { mode: "reflex", deck: "hard" }) }, "🔥 תרגל את הקשות עכשיו") : null,
        el("button", { class: "btn", onclick: () => go("vocab") }, "חזרה לאוצר מילים"))));
  }

  draw();
}

function triBtn(kind, icon, label, key, onClick) {
  return el("button", { class: `tri ${kind}`, onclick: onClick },
    el("span", { class: "ic" }, icon),
    el("span", {}, label),
    el("span", { class: "k" }, `מקש ${key}`));
}

/* ---------------------------------------------------------------- SRS */
function srsMode(root, go, cards, deck) {
  let i = 0, flipped = false, stats = { again: 0, good: 0 };
  const box = el("div", {});
  root.append(box);
  const exit = () => go("vocab");

  function draw() {
    box.innerHTML = "";
    if (i >= cards.length) return finish();
    const card = cards[i];
    const st = S.stOf(card.id);

    const flash = el("div", { class: `flash ${flipped ? "flipped" : ""}`, style: "cursor:pointer" },
      el("div", { class: "pos" }, `${card.pos || ""}${st ? " · " + ["", "🔴", "🟡", "🟢"][st] : ""}`),
      el("div", {},
        flipped
          ? el("div", {},
              el("div", { class: "w small", style: "opacity:.55" }, card.en),
              el("div", { class: "h", style: "margin-top:8px" }, card.he),
              card.ex ? el("div", { class: "ex" }, card.ex) : null,
              el("div", { class: "small dim", style: "margin-top:8px" }, "איך זכרת?"))
          : el("div", {},
              el("div", { class: `w ${card.en.length > 18 ? "small" : ""}` }, card.en),
              el("div", { class: "small dim", style: "margin-top:14px" }, "לחצו / רווח כדי להפוך"))));

    flash.addEventListener("click", () => { flipped = true; draw(); });

    const rate = el("div", { class: "triage-grid" },
      triBtn("r", "🔴", "לא זכרתי", "1", () => rate_(1)),
      triBtn("y", "🟡", "כמעט", "2", () => rate_(2)),
      triBtn("g", "🟢", "זכרתי", "3", () => rate_(3)));

    box.append(
      sessionTop("כרטיסיות שינון · SRS", `${deckLabel(deck)} · ${cards.length} כרטיסים`, exit),
      progressLine(i, cards.length),
      el("div", { class: "flash-wrap" }, flash,
        el("div", { class: "row", style: "gap:10px" }, speakButton(card.en))),
      flipped ? rate : el("button", { class: "btn primary", onclick: () => { flipped = true; draw(); } }, "הפוך כרטיס"));
    rate.style.display = flipped ? "grid" : "none";
    window.__triageKeys = (e) => {
      if (e.key === " ") { e.preventDefault(); flipped = true; draw(); }
      if (flipped && ["1", "2", "3"].includes(e.key)) { e.preventDefault(); rate_({ 1: 1, 2: 2, 3: 3 }[e.key]); }
    };
  }

  function rate_(st) {
    const card = cards[i];
    S.grade(card.id, st);
    if (st === 1) { stats.again++; cards.push(card); }   // requeue hard ones in-session
    else stats.good++;
    i++; flipped = false;
    draw();
  }

  function finish() {
    window.__triageKeys = null;
    box.append(el("div", { class: "card", style: "text-align:center" },
      el("div", { style: "font-size:34px" }, "🎉"),
      el("h2", {}, "כל הכרטיסים בחפיסה עברו"),
      el("p", { class: "muted small" }, `חזרות מוצלחות: ${stats.good} · הוחזרו לחזרה: ${stats.again}`),
      el("button", { class: "btn primary", onclick: () => go("vocab") }, "חזרה לאוצר מילים")));
  }

  draw();
}

/* ------------------------------------------------------------- REFLEX */
function reflexMode(root, go, cards, deck) {
  const qs = S.buildReflexQuestions(cards, Math.min(cards.length, 15));
  let i = 0, score = 0, streak = 0;
  let timer = null, raf = null, t0 = 0, limit = 4000;
  const box = el("div", {});
  root.append(box);
  const exit = () => { clearTimers(); go("vocab"); };

  function clearTimers() { clearTimeout(timer); cancelAnimationFrame(raf); }

  function draw() {
    clearTimers();
    box.innerHTML = "";
    if (i >= qs.length) return finish();
    const q = qs[i];
    limit = (S.getState().settings.reflexSeconds || 4) * 1000;

    const bar = el("i", { style: "width:100%" });
    const timerEl = el("span", { class: "pill brand" }, `${(limit / 1000).toFixed(0)}s`);
    const opts = el("div", { class: "qopts" },
      q.options.map((opt, idx) =>
        el("button", { class: "qopt", onclick: (e) => answer(idx, e.currentTarget) },
          el("span", { class: "n" }, "1234"[idx]),
          el("span", {}, opt))));

    box.append(
      sessionTop("טריוויה מהירה · 4 שניות", `${deckLabel(deck)} · ${qs.length} שאלות`, exit,
        el("span", { class: "pill" }, `ניקוד ${score}`),
        streak > 1 ? el("span", { class: "pill yellow" }, `🔥 ${streak}`) : null),
      progressLine(i, qs.length),
      el("div", { class: "flash-wrap" },
        el("div", { class: "flash", style: "min-height:190px;cursor:default" },
          el("div", { class: "pos" }, "בחרו את המשמעות"),
          el("div", { class: `w ${q.en.length > 18 ? "small" : ""}` }, q.en)),
        opts,
        el("div", { class: "row", style: "width:min(100%,560px);gap:10px" },
          speakButton(q.en), timerEl),
        el("div", { class: "timerbar" }, bar)));

    // countdown
    t0 = performance.now();
    const tick = (now) => {
      const left = Math.max(0, limit - (now - t0));
      bar.style.width = (left / limit) * 100 + "%";
      if (left <= 0) { answer(-1, null); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    window.__reflexKeys = (e) => {
      const k = ["1", "2", "3", "4"].indexOf(e.key);
      if (k >= 0) { e.preventDefault(); const btn = opts.children[k]; answer(k, btn); }
    };
  }

  function answer(idx, btn) {
    clearTimers();
    window.__reflexKeys = null;
    const q = qs[i];
    const correct = idx === q.ans;
    S.reflexResult(q.id, correct);
    if (correct) { score += 10 + streak * 2; streak++; }
    else { streak = 0; S.grade(q.id, 1, { fromQuiz: true }); }
    [...box.querySelectorAll(".qopt")].forEach((b, k) => {
      b.classList.add("locked");
      b.style.pointerEvents = "none";
      if (k === q.ans) b.classList.add("correct");
      if (k === idx && !correct) b.classList.add("wrong");
    });
    if (idx === -1) toast("⏰ נגמר הזמן — המילה עברה ל🔴", "err");
    else if (!correct) toast(`❌ נכון: ${q.he}`, "err");
    i++;
    setTimeout(draw, correct ? 650 : 1100);
  }

  function finish() {
    const total = qs.length;
    window.__reflexKeys = null;
    const correct = Math.round(score ? score : 0);
    box.append(el("div", { class: "card", style: "text-align:center" },
      el("div", { style: "font-size:34px" }, "⚡"),
      el("h2", {}, "סוף הסבב"),
      el("p", { class: "muted" }, `ניקוד: ${score} · כל טעות או איחור עברו לחפיסת 🔴`),
      el("div", { class: "row", style: "justify-content:center" },
        el("button", { class: "btn primary", onclick: () => go("study", { mode: "reflex", deck: "hard" }) }, "סבב נוסף על הקשות"),
        el("button", { class: "btn", onclick: () => go("vocab") }, "חזרה"))));
  }

  draw();
}

/* ---------------------------------------------------------- IMPORTER */
export function importerModal() {
  const textarea = el("textarea", {
    class: "inp", id: "qtext",
    placeholder: "camouflage\tהסוואה\ncandid (adj)\tכן, ישר\nCapacity\tיכולת, תכולה, תוקף",
  });
  const delim = el("select", { class: "inp" },
    el("option", { value: "\t" }, "Tab (ברירת מחדל של Quizlet)"),
    el("option", { value: "auto" }, "זיהוי אוטומטי"),
    el("option", { value: "," }, "פסיק"),
    el("option", { value: ";" }, "נקודה-פסיק"),
    el("option", { value: "|" }, "קו אנכי |"));
  const preview = el("div", { class: "small muted", style: "margin-top:8px" }, "הדביקו טקסט כדי לראות תצוגה מקדימה");
  const fileInput = el("input", { type: "file", accept: ".json,.txt,.csv", style: "display:none" });

  const readPreview = () => {
    const rows = S.parseQuizletText(textarea.value, { delimiter: delim.value });
    if (!rows.length) { preview.textContent = "לא זוהו שורות בפורמט term<TAB>definition"; return; }
    preview.innerHTML = `<b>${rows.length}</b> כרטיסים זוהו. דוגמאות: ` +
      rows.slice(0, 3).map((r) => `<span class="en" style="display:inline-block;background:rgba(0,0,0,.25);padding:1px 6px;border-radius:6px;margin:2px">${r[0]} → ${r[1]}</span>`).join("");
  };
  textarea.addEventListener("input", readPreview);
  delim.addEventListener("change", readPreview);

  const body = el("div", {},
    el("p", { class: "small muted", style: "margin:0 0 14px" },
      "ב-Quizlet: פתחו את הסט ← ", el("b", {}, "Export"), " ← בחרו ", el("b", {}, "Tab"), " ← העתיקו הכל ← הדביקו כאן. הכל נשמר אוטומטית במכשיר."),
    el("div", { class: "field" }, el("label", {}, "טקסט המיוצא מ-Quizlet"), textarea),
    el("div", { class: "row", style: "gap:10px;margin-bottom:10px" },
      el("div", { style: "flex:1;min-width:180px" }, el("div", { class: "tiny dim" }, "מפריד"), delim),
      el("button", { class: "btn sm", onclick: () => fileInput.click() }, "📂 העלה קובץ JSON/TXT")),
    fileInput,
    preview,
    el("div", { class: "explain", style: "margin-top:14px" },
      "הסט המקורי (505425269) כולל 1,183 כרטיסים. אם האימפורט האוטומטי חסום מהדפדפן — הייצוא הזה הוא הפתרון ב-10 שניות."));

  fileInput.addEventListener("change", async () => {
    const f = fileInput.files[0];
    if (!f) return;
    const txt = await f.text();
    if (f.name.endsWith(".json")) {
      try {
        const r = S.importJSON(JSON.parse(txt));
        toast(`יובאו ${r.added ?? 0} כרטיסים`, "ok");
      } catch (e) { toast("קובץ JSON לא תקין", "err"); }
    } else { textarea.value = txt; readPreview(); }
  });

  const { close } = uiModal("ייבוא כרטיסים מ-Quizlet", body, [
    { label: "ייבוא עכשיו", class: "primary", onClick: () => {
      const rows = S.parseQuizletText(textarea.value, { delimiter: delim.value });
      if (!rows.length) { toast("אין כרטיסים לייבוא", "err"); return false; }
      const r = S.importCards(rows, { deckName: "Quizlet" });
      toast(`נוספו ${r.added} · עודכנו ${r.updated} · דולגו ${r.skipped}`, "ok");
    }},
  ]);
  return close;
}

const uiModal = (title, body, actions) => modal({ title, body, actions, wide: true });

function deckLabel(deck) {
  if (deck === "all") return "כל המילים";
  if (deck === "due") return "חזרות היום";
  if (deck === "hard") return "מילים קשות 🔴";
  if (deck === "refresh") return "רענון 🟡";
  if (deck === "mastered") return "מאומת 🟢";
  const u = S.buildUnits().find((x) => x.id === deck);
  return u ? u.title : deck;
}
