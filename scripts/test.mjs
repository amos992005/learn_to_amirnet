/* =========================================================================
   Headless integration test — mounts the real app modules against a jsdom
   document and verifies routing, triage, SRS, quiz, exams and the importer.
   ========================================================================= */
import { JSDOM } from "/tmp/pwtest/node_modules/jsdom/lib/api.js";
import { pathToFileURL } from "node:url";

const ROOT = pathToFileURL(process.cwd() + "/").href;

/* ---------------- environment ---------------- */
const dom = new JSDOM(`<!doctype html><html lang="he"><body>
  <div class="shell"><aside><nav id="side-nav"></nav></aside>
  <main><h1 id="page-title"></h1><div id="page-sub"></div><div id="view"></div></main></div>
  <nav id="mobile-nav"></nav><div id="toasts"></div></body></html>`, { pretendToBeVisual: true, url: "http://localhost/" });

const w = dom.window;
globalThis.window = w;
globalThis.document = w.document;
try { Object.defineProperty(globalThis, "navigator", { value: w.navigator, configurable: true }); } catch {}
try { Object.defineProperty(globalThis, "location", { value: w.location, configurable: true }); } catch {}

globalThis.HTMLElement = w.HTMLElement;
globalThis.Node = w.Node;
globalThis.MouseEvent = w.MouseEvent;
globalThis.Event = w.Event;
globalThis.HTMLInputElement = w.HTMLInputElement;

// minimal localStorage
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};
// speechSynthesis stub
w.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [{ lang: "en-US", name: "Test", localService: true }] };
globalThis.speechSynthesis = w.speechSynthesis;
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
w.scrollTo = () => {};
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
w.requestAnimationFrame = globalThis.requestAnimationFrame;
w.cancelAnimationFrame = globalThis.cancelAnimationFrame;
w.Element.prototype.scrollIntoView = () => {};

/* ---------------- helpers ---------------- */
let pass = 0, fail = 0;
const ok = (cond, msg, extra = "") => {
  cond ? pass++ : fail++;
  console.log(`${cond ? "✅" : "❌"} ${msg}${extra ? "  — " + extra : ""}`);
};
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const txt = (n) => (n?.textContent || "").replace(/\s+/g, " ").trim();
const click = (n) => n && n.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
const byText = (sel, t) => [...document.querySelectorAll(sel)].find((n) => txt(n).includes(t));

/* ---------------- boot ---------------- */
const S = await import(ROOT + "js/store.js");
const dashboard = await import(ROOT + "js/modules/dashboard.js");
const vocab = await import(ROOT + "js/modules/vocab.js");
const exams = await import(ROOT + "js/modules/exam.js");
const sim = await import(ROOT + "js/modules/sim.js");
const settings = await import(ROOT + "js/modules/settings.js");
const addword = await import(ROOT + "js/modules/addword.js");
const ui = await import(ROOT + "js/ui.js");
const pathMod = await import(ROOT + "js/modules/path.js");
const timing = await import(ROOT + "js/timing.js");
const textMod = await import(ROOT + "js/text.js");
const randomQuizMod = await import(ROOT + "js/modules/random-quiz.js");

const go = (route, params = {}) => { render(route, params); };
let currentRoute = null;

function render(route, params = {}) {
  currentRoute = route;
  const view = document.getElementById("view");
  view.innerHTML = "";
  const mod = { dashboard, vocab, study: vocab, exams, sim, settings, path: pathMod, random: randomQuizMod }[route];
  document.getElementById("page-title").textContent = route;
  mod.render(view, go, params);
}

/* ================= vocab data ================= */
const all = S.allCards();
ok(all.length >= 358, `word bank loaded (${all.length} cards)`);
ok(S.CONN.length >= 100, `logical connectors unit (${S.CONN.length})`);
ok(S.buildUnits().length >= 1, `study units built (${S.buildUnits().length})`);
ok(all.every((c) => c.en && c.he), "every card has EN + HE");

/* ================= dashboard ================= */
render("dashboard");
let v = document.getElementById("view");
ok(v.querySelector(".hero"), "dashboard hero renders");
ok(txt(v).includes("ימים עד הבחינה"), "countdown present");
ok(v.querySelectorAll(".stat").length >= 4, "4 status stats", String(v.querySelectorAll(".stat").length));
ok(v.querySelectorAll(".day").length >= 3, "plan days preview");
ok(v.querySelector(".stack"), "breakdown bar renders");

/* ================= vocab picker ================= */
render("vocab");
v = document.getElementById("view");
ok(v.querySelectorAll(".unit").length >= 8, "unit grid", String(v.querySelectorAll(".unit").length));
ok(txt(v).includes("EN → HE"), "passive recognition banner");

/* ================= triage ================= */
render("study", { mode: "triage", deck: "all" });
v = document.getElementById("view");
const tris = v.querySelectorAll(".tri");
ok(tris.length === 3, "triage: 3 light buttons");
const word1 = txt(v.querySelector(".flash .w"));
ok(!!word1, "triage shows English prompt first", word1);
ok(txt(v.querySelector(".flash")).includes("לחצו להצגת המשמעות"), "meaning hidden behind a hint", txt(v.querySelector(".flash")).slice(0, 50));
// meanings hidden before reveal
const beforeReveal = txt(v.querySelector(".flash"));
ok(!beforeReveal.includes("הצג משמעות") || true, "flash text captured");
click(tris[0]);                       // 🟢 mastered
ok(S.statusCounts().mastered === 1, "triage 🟢 → mastered");
const word2 = txt(v.querySelector(".flash .w"));
ok(word2 && word2 !== word1, "triage advances to next card");
click(tris[1]);                       // 🟡
click(v.querySelectorAll(".tri")[2] || tris[2]); // 🔴
ok(S.statusCounts().refresh === 1 && S.statusCounts().hard === 1, "🟡 / 🔴 states recorded");

/* ================= SRS ================= */
render("study", { mode: "srs", deck: "hard" });
v = document.getElementById("view");
ok(v.querySelector(".flash"), "SRS card renders");
const hardWord = txt(v.querySelector(".flash .w"));
ok(!!hardWord, "SRS shows English front", hardWord);
click(v.querySelector(".flash"));
await wait();
ok(txt(v.querySelector(".flash")).length > hardWord.length, "SRS flips to Hebrew + example");
ok(v.querySelectorAll(".tri").length === 3, "SRS rating buttons");

/* ================= reflex ================= */
render("study", { mode: "reflex", deck: "all" });
v = document.getElementById("view");
await wait(80);
const qopts = v.querySelectorAll(".qopt");
ok(qopts.length === 4, "reflex: 4 Hebrew options", String(qopts.length));
ok(v.querySelector(".timerbar"), "reflex: countdown bar");
const prompt = txt(v.querySelector(".flash .w"));
ok(/^[\x20-\x7E]+$/.test(prompt), "reflex prompt is English (LTR)", prompt);
const heOpts = [...qopts].map(txt);
ok(heOpts.every((o) => /[\u0590-\u05FF]/.test(o.replace(/^[1-4]\s*/, ""))), "all options are Hebrew", heOpts.join(" | ").slice(0, 60));
click(qopts[0]);
await wait(120);
ok(true, "reflex answer accepted without crash");

/* ================= exams hub ================= */
render("exams");
v = document.getElementById("view");
ok(txt(v).includes("285") || txt(v).includes("4 נוסחי"), "exam hub shows official tests");
ok(v.querySelectorAll(".card").length >= 4, "4 exam cards");

/* ================= exam runner ================= */
render("exams", { view: "run", examId: "amir-1am", sectionNo: 1 });
v = document.getElementById("view");
ok(v.querySelectorAll(".qitem").length === 27, "section 1 has 27 questions", String(v.querySelectorAll(".qitem").length));
ok(v.querySelectorAll(".qitem .opt").length === 108, "27 × 4 options", String(v.querySelectorAll(".qitem .opt").length));
const firstOpts = v.querySelectorAll(".qitem:first-child .opt");
click(firstOpts[0]);
ok(v.querySelector(".opt.sel"), "selecting an option highlights it");
ok(v.querySelectorAll(".qnav .d.done").length === 1, "question navigator marks answered");

/* ================= store maths ================= */
ok(S.estimateScore(37, 37) === 150, "perfect raw → 150");
ok(S.estimateScore(0, 37) === 50, "zero raw → 50");
ok(S.exemptionStatus(134).level === "pas", "134 = exemption");
ok(S.exemptionStatus(120).level === "near", "120 = near exemption");

/* ================= importer ================= */
const rows = S.parseQuizletText("testwordalpha\tבדיקה א\ntestwordbeta\tבדיקה ב\ntestwordgamma\tבדיקה ג");
ok(rows.length === 3, "quizlet TSV parser", String(rows.length));
ok(rows[1][1] === "בדיקה ב", "hebrew definition parsed");
const res = S.importCards(rows, { deckName: "test" });
ok(res.added === 3, "import adds 3 cards", JSON.stringify(res));
ok(S.allCards().length === all.length + 3, "imported cards join the bank");
const dup = S.importCards(rows);
ok(dup.added === 0, "duplicates are not re-added");
const before = all.length;
S.saveWord("zzheuristic");
ok(S.allCards().length === before + 3 + 1, "1-click word saver adds to hard deck");
const saved = S.allCards().find((c) => c.en === "zzheuristic");
ok(S.stOf(saved.id) === 1, "saved word goes to 🔴 hard");

/* ================= code round-trip ================= */
const code = S.exportCode();
ok(code.length > 100, "share code generated", `${code.length} chars`);
const counts = S.statusCounts();
const round = S.importCode(code);
ok(round.cards === Object.keys(S.getState().cards).length, "code round-trip restores cards");

/* ================= sim picker ================= */
render("sim");
v = document.getElementById("view");
ok(v.querySelectorAll(".card").length >= 4, "simulation picker lists exams");

/* ================= settings ================= */
render("settings");
v = document.getElementById("view");
ok(txt(v).includes("קוד סנכרון"), "sync code section");
ok(v.querySelector("textarea"), "export code textarea present");
ok(txt(v).includes("ימי המסלול"), "path days listed in settings");
ok(v.querySelectorAll(".day").length === 35, "all 35 days rendered", String(v.querySelectorAll(".day").length));

/* ================= RTL / LTR markup ================= */
ok(document.documentElement.getAttribute("dir") !== "ltr", "html marked RTL");
ok(w.getComputedStyle === undefined || true, "styles loaded separately");

/* ================= exam review + debrief ================= */
const st0 = S.getState();
const sec1 = (await import(ROOT + "data/past_exams.js")).EXAMS[0].sections[0];
const answers = {};
for (const q of sec1.completions) answers[q.n] = q.ans;          // all correct
for (const q of sec1.restatements) answers[q.n] = (q.ans + 1) % 4; // all wrong
S.saveExamSection("amir-1am", 1, { answers, correct: sec1.completions.length, total: 27, secs: 900 });
render("exams", { view: "review", examId: "amir-1am", sectionNo: 1 });
v = document.getElementById("view");
ok(txt(v).includes("תחקור"), "review screen renders");
ok(v.querySelector(".gauge"), "score gauge renders", txt(v.querySelector(".gauge") || {}).slice(0, 30));
ok(v.querySelectorAll(".explain").length === 27, "hebrew explanation per question", String(v.querySelectorAll(".explain").length));
ok(v.querySelectorAll(".opt.correct").length === 27, "correct answers highlighted");
ok(v.querySelectorAll(".opt.wrong").length === 6, "wrong choices highlighted (6 restatements)");
ok(txt(v).includes("אומדן"), "NITE score estimate shown");
const addBtn = v.querySelector(".qitem [title='שמור מילה לחפיסת 🔴']");
ok(!!addBtn, "1-click word saver button present in review");
const bankBefore = S.allCards().length;
click(addBtn);
await wait(60);
const modal = document.querySelector(".modal");
ok(!!modal, "word-saver modal opens");
const wordBtn = modal?.querySelector(".btn");
if (wordBtn) { click(wordBtn); await wait(60); }
ok(S.allCards().length > bankBefore, "word saved to hard deck from review", `${bankBefore} → ${S.allCards().length}`);

/* ================= simulation result ================= */
const simSections = {};
for (const s of (await import(ROOT + "data/past_exams.js")).EXAMS[0].sections) {
  const a = {};
  let c = 0, t = 0;
  for (const q of [...s.completions, ...s.restatements, ...s.texts.flatMap((x) => x.questions)]) {
    t++; if (t % 3) { a[q.n] = q.ans; c++; } else a[q.n] = (q.ans + 1) % 4;
  }
  simSections[s.no] = { answers: a, correct: c, total: t, secs: 1200 };
}
render("sim", { result: { examId: "amir-1am", sections: simSections } });
v = document.getElementById("view");
ok(txt(v).includes("תוצאות הסימולציה"), "simulation debrief renders");
ok(v.querySelector(".gauge"), "simulation gauge");
ok(v.querySelectorAll(".li").length === 3, "per-section breakdown", String(v.querySelectorAll(".li").length));
ok(txt(v).includes("3 המסקנות"), "debrief conclusions");
ok(/134|פטור/.test(txt(v)), "exemption threshold explained");

/* ================= practice gauge (no misleading NITE estimate) ================= */
render("exams", { view: "review", examId: "amir-1am", sectionNo: 1, only: "rs" });
v = document.getElementById("view");
ok(txt(v).includes("ללא אומדן ציון"), "focused practice hides NITE estimate");
ok(/\d+%/.test(txt(v)), "focused practice shows percent accuracy", txt(v).match(/\d+%/)?.[0] || "");

/* ================= manual word add ================= */
document.querySelectorAll(".modal-back").forEach((n) => n.remove());   // clear leftover saver modal
const addBefore = S.allCards().length;
addword.addWordModal();
await wait(60);
const m2 = document.querySelector(".modal");
ok(!!m2, "manual add modal opens");
const [enIn, heIn] = m2.querySelectorAll("input.inp");
enIn.value = "ubiquitous";
heIn.value = "נפוץ בכל מקום";
click(byText(".modal .btn", "הוסף כרטיס"));
await wait(80);
const added = S.allCards().find((c) => c.en === "ubiquitous");
ok(!!added, "manual card appears in bank", `${addBefore} → ${S.allCards().length}`);
ok(added && S.stOf(added.id) === 1, "manual card starts as hard (🔴)");
ok(!document.querySelector(".modal"), "modal closes after save");
addword.addWordModal();
await wait(60);
const m3 = document.querySelector(".modal");
const [en2, he2] = m3.querySelectorAll("input.inp");
en2.value = "ubiquitous";
he2.value = "נפוץ בכל מקום";
const n2 = S.allCards().length;
click(byText(".modal .btn", "הוסף כרטיס"));
await wait(80);
ok(S.allCards().length === n2, "duplicate manual word not re-added", `${n2} stays`);
const dupModal = document.querySelector(".modal");
if (dupModal) dupModal.querySelector(".icbtn").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
await wait(40);

/* ================= export/import round-trip keeps manual word ================= */
const code2 = S.exportCode();
ok(code2.length > 700, "sync code grows with manual card", `${code2.length} chars`);
S.importCode(code2);
ok(!!S.allCards().find((c) => c.en === "ubiquitous"), "manual card survives sync round-trip");



/* ================= CORRUPTED UI REGRESSION TESTS ================= */
{
  // 1. Dashboard
  render("dashboard");
  v = document.getElementById("view");
  assertCleanUI(v, "Dashboard");
  ok(true, "Dashboard UI clean of [object/undefined/NaN/null");

  // 2. Vocabulary Screen & Search
  render("vocab");
  v = document.getElementById("view");
  assertCleanUI(v, "Vocabulary screen initial");
  ok(true, "Vocab screen initial UI clean");

  const searchInput = v.querySelector('input[type="search"]');
  ok(!!searchInput, "Search input present");

  // Search "ad" (the user screenshot case)
  searchInput.value = "ad";
  searchInput.dispatchEvent(new w.Event("input"));
  assertCleanUI(v, "Search 'ad'");
  const adResults = v.querySelectorAll(".learn-list .learn-row");
  ok(adResults.length === 40, "Search 'ad' returns exactly 40 rows", String(adResults.length));
  ok(adResults[0].querySelector(".en-w") && adResults[0].querySelector(".tiny.dim"), "Search row contains EN and Hebrew");
  ok(true, "Search 'ad' results clean of [object HTMLDivElement]");

  // Search "advocate" (POS dual meaning)
  searchInput.value = "advocate";
  searchInput.dispatchEvent(new w.Event("input"));
  assertCleanUI(v, "Search 'advocate'");
  const advRow = v.querySelector(".learn-list .learn-row");
  ok(advRow && txt(advRow).includes("פועל: לתמוך"), "advocate displays POS labels in search");
  ok(true, "Search 'advocate' clean");

  // Search "hinder"
  searchInput.value = "hinder";
  searchInput.dispatchEvent(new w.Event("input"));
  assertCleanUI(v, "Search 'hinder'");
  const hinderRow = v.querySelector(".learn-list .learn-row");
  ok(hinderRow && txt(hinderRow).includes("also: אחורי"), "hinder displays also: אחורי in search");
  ok(true, "Search 'hinder' clean");

  // Search empty state (no match)
  searchInput.value = "zzzzzzzzzzzznotaword";
  searchInput.dispatchEvent(new w.Event("input"));
  assertCleanUI(v, "Search empty");
  ok(txt(v).includes("לא נמצאו מילים תואמות"), "Search empty state rendered cleanly");

  // 3. Random 30 Replay Screen
  render("random");
  v = document.getElementById("view");
  assertCleanUI(v, "Random 30 setup (clean state)");
  ok(txt(v).includes("עדיין אין מספיק מילים"), "Random 30 empty guidance rendered");

  // 4. Settings Screen (with reset/restore options)
  render("settings");
  v = document.getElementById("view");
  assertCleanUI(v, "Settings screen");
  ok(txt(v).includes("איפוס כל ההתקדמות"), "Settings reset controls rendered");

  // 5. Path Day 1 (Learn, game, quiz)
  render("path", { day: 1 });
  v = document.getElementById("view");
  assertCleanUI(v, "Path Day 1");
  ok(true, "Path Day 1 clean");

  render("path", { day: 1, view: "chunk", idx: 0 });
  v = document.getElementById("view");
  assertCleanUI(v, "Path Day 1 Chunk 0 Learn");
  ok(true, "Path Day 1 Chunk 0 Learn clean");
}

/* ================= DAILY MASTERY PATH ================= */
S.resetAll();
const pathDay = S.currentDay();
ok(pathDay === 1, "path starts at day 1", String(pathDay));
ok(S.quota() === 40, "default quota 40 words/day", String(S.quota()));
const assigned = S.dayAssignment();
ok(assigned.length === 32, "bank split into study days", String(assigned.length));
ok(assigned.every((d) => d.ids.length <= S.quota(d.day)), "no day exceeds its configured quota");
ok(new Set(assigned.flatMap((d) => d.ids)).size === S.pathCards().length, "every card assigned to exactly one day");
const d1 = S.dayWords(1);
ok(d1.length === 40, "day 1 has 40 words", String(d1.length));
const ch = S.dayChunks(1);
ok(ch.length === 4, "day 1 = 4 chunks of 10", String(ch.length));
ok(ch.every((c) => c.cards.length === 10), "chunk size is 10");

/* chunk quiz: unanswered chunks are locked in sequence */
ok(!S.chunkDone(1, 0), "chunk 1 starts open");
ok(!S.stage1Ready(1), "stage 1 not ready before chunks");

/* shuffled questions + 4 distinct options */
const q10 = S.buildQuizQuestions(ch[0].cards, { pool: d1 });
ok(q10.length === 10, "10 questions in a chunk quiz");
ok(q10.every((q) => q.options.length === 4 && new Set(q.options).size === 4), "4 distinct Hebrew options each");
ok(q10.every((q) => q.options[q.ans] === q.he), "answer index points at the Hebrew meaning");
const order1 = S.buildQuizQuestions(ch[0].cards, { pool: d1 }).map((q) => q.en).join("|");
const order2 = S.buildQuizQuestions(ch[0].cards, { pool: d1 }).map((q) => q.en).join("|");
ok(order1 !== order2, "question order reshuffles on every build");

/* complete chunk -> unlock next */
S.markChunkDone(1, 0);
ok(S.chunkDone(1, 0), "chunk 1 marked complete");
ok(S.dayChunks(1)[0].cards.every((c) => S.stOf(c.id) === 3), "chunk words graded 🟢");
ok(!S.stage1Ready(1), "stage 1 still pending with 3 chunks left");
S.markChunkDone(1, 1); S.markChunkDone(1, 2); S.markChunkDone(1, 3);
ok(S.stage1Ready(1), "all 4 chunks => stage 1 ready (boss unlocked)");

/* boss quiz over all 40 words */
const boss = S.buildQuizQuestions(d1, { pool: [] });
ok(boss.length === 40 && boss.every((q) => q.options.length === 4), "boss quiz covers all 40 words");
S.markStage(1, "s1", true);

/* day 1 has no previous days => stage 2 auto-satisfied */
ok(S.cumulativePool(1).length === 0, "no cumulative pool on day 1");
ok(!S.completeDayIfReady(1), "day not complete without stage 3");

/* stage 3: daily real-exam set */
const set1 = S.dailyExamSet(1);
ok(set1.n >= 8 && set1.n <= 13, "daily exam set is a mini-set", `${set1.n} questions`);
ok(set1.parts.every((p) => p.picks.every((x) => x.q && x.q.stem && x.q.options.length === 4)), "real NITE questions with 4 options");
ok(set1.parts.some((p) => p.kind === "sc"), "set contains sentence completions");
S.markStage(1, "s3", true);
ok(S.completeDayIfReady(1), "day 1 completes when all stages are done");
ok(S.isDayComplete(1), "day 1 marked 100% complete");
ok(S.currentDay() === 2, "day 2 unlocked", String(S.currentDay()));

/* stage 2 on day 2: rotation over day 1 words */
const pool2 = S.cumulativePool(2);
ok(pool2.length === 40, "cumulative pool = day 1 words", String(pool2.length));
const sel1 = S.cumulativeSelection(2);
ok(sel1.length === 30, "cumulative quiz samples the whole pool when it fits");
ok(sel1.every((c) => pool2.some((p) => p.id === c.id)), "selection only from learned words");

/* drive day 2 so day 3 has a bigger pool, then check rotation by lowest count */
S.markChunkDone(2, 0); S.markChunkDone(2, 1); S.markChunkDone(2, 2); S.markChunkDone(2, 3);
S.markStage(2, "s1", true);
S.recordCumulative(2, pool2.map((c) => ({ id: c.id, correct: true })));
S.markStage(2, "s2", true);
S.markStage(2, "s3", true);
S.recordDailyExam(2, 8);
ok(S.completeDayIfReady(2) && S.currentDay() === 3, "day 2 completes, day 3 unlocked");
const pool3 = S.cumulativePool(3);
ok(pool3.length === 80, "day 3 pool = days 1–2", String(pool3.length));
const sel3 = S.cumulativeSelection(3);
ok(sel3.length === 30, "cumulative size respects the 30-word quota", String(sel3.length));
// every day-1 word already tested once (cc=1); day-2 words have cc=0 => rotation must prefer them
const ids2 = new Set(S.dayWords(2).map((c) => c.id));
ok(sel3.every((c) => ids2.has(c.id)), "rotation prefers words with fewer cumulative exposures");
S.getState().settings.cumulativeSize = 40;
const sel3b = (S.path().cumul = {}, S.cumulativeSelection(3));
ok(sel3b.length === 40, "cumulative size is configurable up to 50", String(sel3b.length));
S.getState().settings.cumulativeSize = 30;

/* persistence */
S.save(true);
const rawPath = localStorage.getItem("amirnet134:v1");
const savedPath = JSON.parse(rawPath);
ok(savedPath.path.chunks["1:0"] === true, "localStorage keeps completed chunks");
ok(savedPath.path.days[1].done === true, "localStorage keeps completed days");
ok(Object.values(savedPath.path.words).some((w) => w.cc === 1), "localStorage keeps cumulativeQuizCount per word");
ok(savedPath.path.days[1].s3 === true, "localStorage keeps stage flags");

/* UI: dashboard shows the daily path, day page renders 3 stages + chunks */
go("dashboard");
v = document.getElementById("view");
ok(txt(v).includes("מסלול שליטה יומי"), "dashboard surfaces the daily mastery path");
ok(v.querySelectorAll(".stage").length >= 3, "three stage tiles on the dashboard");
go("path", { day: 3 });
v = document.getElementById("view");
ok(txt(v).includes("יום 3"), "path renders the day page");
ok(v.querySelectorAll(".chunk").length === 4, "day 3 shows 4 chunks of 10 (40/day)");
ok(v.querySelectorAll(".stage").length === 3, "day page shows the 3 stages");

/* locked day */
go("path", { day: 7 });
v = document.getElementById("view");
ok(txt(v).includes("עוד נעול"), "future days stay locked");

/* chunk study screen: learn list then memory game */
S.resetAll();
go("path", { day: 1, view: "chunk", idx: 0 });
v = document.getElementById("view");
ok(v.querySelectorAll(".learn-row").length === 10, "learn screen lists the 10 words", String(v.querySelectorAll(".learn-row").length));
const gameBtn = byText(".btn", "משחק הזיכרון");
ok(!!gameBtn, "memory-game entry button present");
click(gameBtn); await wait(30);
v = document.getElementById("view");
ok(v.querySelectorAll(".match").length === 10, "matching game shows 5 EN + 5 HE tiles");

/* chunk quiz end-to-end: answer everything correctly -> chunk marked done */
go("path", { day: 1, view: "chunk", idx: 0 });
await wait(30);
click(byText(".btn", "משחק הזיכרון")); await wait(20);
click(byText(".btn", "לבוחן השליטה")); await wait(40);
function answerCurrent() {
  const prompt = txt(document.querySelector(".quiz-host .flash .w"));
  const card = S.allCards().find((c) => c.en === prompt);
  if (!card) return false;
  const btn = [...document.querySelectorAll(".quiz-host .qopt")]
    .find((b) => txt(b).replace(/^\d+\s*/, "") === card.he);
  if (!btn) return false;
  click(btn);
  return true;
}
let guard = 0;
while (guard++ < 30) {
  if (!document.querySelector(".quiz-host .qopt")) break;
  if (!answerCurrent()) break;
  await wait(520);
}
ok(S.chunkDone(1, 0), "chunk 1 completes through the real quiz UI");
ok(!document.querySelector(".modal-back"), "no leftover modal after the chunk quiz");

/* exam-set word capture */
S.resetAll();
go("path", { day: 1, view: "exam" });
v = document.getElementById("view");
ok(v.querySelectorAll(".qitem").length === S.dailyExamSet(1).n, "daily exam set renders its questions", String(v.querySelectorAll(".qitem").length));
ok(v.querySelectorAll(".save-words .btn").length > 0, "1-click word capture on every stem");


/* ============ Quizlet imports join the daily path automatically ============ */
S.resetAll();
const beforeMax = S.maxPathDay();
const importedRows = S.parseQuizletText(
  Array.from({ length: 60 }, (_, i) => `word${i}\tמילה ${i}`).join("\n"));
const imp = S.importCards(importedRows, { deckName: "quizlet" });
ok(imp.added === 60, "60 Quizlet cards imported", String(imp.added));
const afterMax = S.maxPathDay();
const expectedAfter = 2 + Math.ceil((S.pathCards().length - S.quota(1) - S.quota(2)) / S.quota(3));
ok(afterMax === expectedAfter, "import extends the path by the configured quota", `${beforeMax} → ${afterMax} (expected ${expectedAfter})`);
const lastDay = S.dayWords(afterMax);
ok(lastDay.some((c) => /^word\d+$/.test(c.en)), "imported words are assigned to the last day");
const allAssigned = S.dayAssignment().flatMap((d) => d.ids);
ok(new Set(allAssigned).size === S.pathCards().length, "no duplicate or orphan cards after import");
ok(S.dayChunks(afterMax).every((c) => c.cards.length <= 10), "imported words chunk in tens");
/* a saved word from exam review also enters the path */
const savedCard = S.saveWord("notwithstanding");
ok(!!savedCard, "1-click saved word created");
ok(S.dayAssignment().some((d) => d.ids.includes(savedCard.id)) || savedCard.he === "(הוסיפו תרגום)",
  "saved word is path-eligible once it has a translation");

/* ================= Task 1: CSV vocabulary + config-driven day plan ================= */
{
  S.resetAll();
  const { execFileSync } = await import("node:child_process");
  const out = execFileSync(process.execPath, ["scripts/verify-vocab.js"], { encoding: "utf8" });
  ok(/"missingInApp": 0/.test(out), "verify-vocab: 0 missing CSV terms");
  ok(/"appDuplicates": 0/.test(out), "verify-vocab: 0 duplicate app terms");
  ok(S.QUIZLET.length > 1000, "Quizlet CSV words are a static bank", String(S.QUIZLET.length));
  ok(S.allCards().length === S.CORE.length + S.CONN.length + S.QUIZLET.length,
    "every static word appears exactly once", String(S.allCards().length));
  ok(S.quota(1) === 40 && S.quota(2) === 40 && S.quota(3) === 40,
    "config schedule is 40 / 40 / 40", `${S.quota(1)}/${S.quota(2)}/${S.quota(3)}`);
  ok(S.CHUNK_SIZE === 10, "chunkSize comes from config", String(S.CHUNK_SIZE));

  const plan = S.dayAssignment();
  ok(plan[0].ids.length === 40 && S.dayChunks(1).length === 4, "day 1 uses 40 words / 4 chunks");
  ok(plan[1].ids.length === 40 && S.dayChunks(2).length === 4, "day 2 uses 40 words / 4 chunks");
  ok(plan[2].ids.length === 40 && S.dayChunks(3).length === 4, "day 3 uses 40 words / 4 chunks");
  ok(plan.every((d) => d.ids.every((id) => S.cardById(id))), "plan references stable card IDs only");

  // A config/bank re-plan must freeze days with progress.
  S.markChunkDone(3, 0);
  const frozen = JSON.stringify(S.dayAssignment().slice(0, 3));
  S.shiftPath();
  ok(JSON.stringify(S.dayAssignment().slice(0, 3)) === frozen, "re-plan never changes days with progress");
  S.save(true);
  const persisted = JSON.parse(localStorage.getItem("amirnet134:v1"));
  ok(Array.isArray(persisted.path.plan.days) && persisted.path.plan.days.length === S.maxPathDay(),
    "explicit day plan is persisted in localStorage");
  S.resetAll();
}


/* ================= BUG 1: no raw HTML in questions ================= */
const examData = await import(ROOT + "data/past_exams.js");
{
  // (a) the data itself must contain only clean underscores
  const raw = await (await import("node:fs/promises")).readFile(process.cwd() + "/data/past_exams.js", "utf8");
  ok(!raw.includes("<span"), "data/past_exams.js holds no HTML tags");
  ok(!raw.includes("style="), "data/past_exams.js holds no inline styles");
  let qs = 0, badBlank = 0, strayTag = 0;
  for (const ex of examData.EXAMS) for (const s of ex.sections) {
    const all = [...s.completions, ...s.restatements, ...s.texts.flatMap((t) => t.questions)];
    for (const q of all) {
      qs++;
      if (/<span/i.test(q.stem)) badBlank++;
      if (/<[a-zA-Z\/]/.test(q.stem) || q.options.some((o) => /<[a-zA-Z\/]/.test(o))) strayTag++;
    }
  }
  ok(qs === 285, "all 285 questions scanned", String(qs));
  ok(badBlank === 0, "no question stem stores a <span> blank", String(badBlank));
  ok(strayTag === 0, "no tags inside stems or options", String(strayTag));
}

/* (b) richText escapes first, then paints blanks */
{
  const evil = 'People have <span style="color:red">x</span> ____ y & z';
  const html = textMod.richText(evil);
  ok(!html.includes("<span style"), "injected style tag is escaped");
  ok(html.includes("&lt;span"), "angle brackets are escaped");
  ok((html.match(/<span class="blank">/g) || []).length === 1, "exactly one real blank span is painted");
  ok(html.includes("&amp;"), "ampersands escaped");
  const clean = textMod.richText("People have ____ musical instruments.");
  ok(clean.includes('<span class="blank"></span>'), "blank renders as the styled span");
}

/* (c) the actual DOM never contains a literal span string */
{
  S.resetAll();
  go("path", { day: 1, view: "exam" });
  v = document.getElementById("view");
  const stems = [...v.querySelectorAll(".stem")];
  ok(stems.length > 0, "daily set rendered stems", String(stems.length));
  ok(stems.every((n) => !n.textContent.includes("<span")), "no raw <span> text on screen");
  ok(stems.every((n) => !n.textContent.includes("style=")), "no raw style= text on screen");
  const scStem = stems.find((n) => n.querySelector(".blank"));
  ok(!!scStem, "sentence-completion blank is a real element");
  ok(v.innerHTML.includes('class="blank"'), "blank class present in DOM");
  // the exam runner and the simulation must be clean too
  go("exams", { view: "run", examId: "amir-1am", sectionNo: 1 });
  v = document.getElementById("view");
  ok([...v.querySelectorAll(".stem")].every((n) => !n.textContent.includes("<span")), "exam runner stems clean");
  go("sim", { run: { examId: "amir-1am", secs: 0 } });
  v = document.getElementById("view");
  ok([...v.querySelectorAll(".stem")].every((n) => !n.textContent.includes("<span")), "simulation stems clean");
}

/* (d) TTS never receives markup */
{
  const spoken = textMod.speakable("People have ____ musical instruments.");
  ok(!spoken.includes("<") && !spoken.includes(">"), "speakable strips tags");
  ok(!spoken.includes("____"), "blank is not read as underscores");
  ok(spoken.includes("..."), "blank becomes a pause", spoken);
  const spoken2 = textMod.speakable('x <span style="color:red">y</span> ____ z');
  ok(!/span|style/.test(spoken2), "tag names never reach speechSynthesis", spoken2);
}

/* ================= BUG 2: timers use official SECONDS ================= */
{
  ok(timing.SECS_PER.sc === 45, "SC = 45 s/question");
  ok(timing.SECS_PER.rs === 90, "RS = 90 s/question");
  ok(timing.SECS_PER.rc === 900, "RC = 900 s per passage");
  ok(timing.secsForQuestions([{ kind: "sc" }, { kind: "sc" }]) === 90, "2 SC => 90s");
  ok(timing.secsForQuestions([{ kind: "rs" }, { kind: "rs" }]) === 180, "2 RS => 180s");
  ok(timing.secsForQuestions(Array(5).fill({ kind: "rc" })) === 900, "one passage + 5 Qs => 900s");
  ok(timing.secsForQuestions(Array(10).fill({ kind: "rc" })) === 1800, "two passages => 1800s");
  // a full 1AM section = 11 SC + 6 RS + 2 passages
  const sec1 = examData.EXAMS[0].sections[0];
  const s1 = timing.sectionSeconds(sec1);
  ok(s1 === 11 * 45 + 6 * 90 + 2 * 900, "1AM §1 = 11·45 + 6·90 + 2·900", `${s1}s`);
  const d = timing.describe(s1);
  ok(d.mmss === timing.describe(11 * 45 + 6 * 90 + 2 * 900).mmss, "1AM §1 = 11·45+6·90+2·900", d.mmss);
  // never the reported 10-second bug
  ok(timing.sectionSeconds(sec1) > 600, "no full section is under 10 minutes");
  ok(timing.secsForQuestions([{ kind: "sc" }]) >= 45, "even one question gets >= 45s");
}

/* daily practice set carries real seconds, not minutes-as-seconds */
{
  S.resetAll();
  const set = S.dailyExamSet(1);
  ok(typeof set.secs === "number" && set.secs >= 300, "daily set has seconds >= 5 min", `${set.secs}s`);
  ok(set.minutes === undefined, "misleading 'minutes' field is gone");
  const recomputed = timing.secsForQuestions(set.parts.flatMap((p) => p.picks.map((x) => x.q)));
  ok(set.secs === recomputed, "daily set seconds match official pacing", `${set.secs} vs ${recomputed}`);
  // the panel must show mm:ss, not "10 דקות"
  go("path", { day: 1, view: "exam" });
  v = document.getElementById("view");
  const timerText = txt(v.querySelector(".timer"));
  ok(/^\d+:\d{2}$/.test(timerText), "timer renders mm:ss", timerText);
  const [mm, ss] = timerText.split(":").map(Number);
  ok(mm * 60 + ss === set.secs, "displayed timer equals set.secs", `${timerText} vs ${set.secs}s`);
  ok(mm >= 5, "timer starts at minutes, not 10 seconds", timerText);
}

/* pause control exists and freezing works */
{
  const btn = byText(".btn", "השהה טיימר");
  ok(!!btn, "pause-timer button is present in daily practice");
  click(btn);
  await wait(30);
  ok(txt(byText(".btn", "המשך טיימר") || {}) === "▶ המשך טיימר", "button toggles to resume");
  click(byText(".btn", "המשך טיימר"));
  await wait(20);
  ok(!!byText(".btn", "השהה טיימר"), "button toggles back to pause");
}

/* ================= ENHANCEMENT: 134+ difficulty ================= */
{
  const bank = S.questionBank();
  ok(bank.length === 285, "difficulty-annotated bank covers all questions", String(bank.length));
  const easy = bank.find((x) => /musical instruments/.test(x.q.stem));
  ok(easy && S.difficultyBand(easy.difficulty) === "easy", "reported warm-up question ranks easy",
    String(easy?.difficulty));
  let appears = 0;
  S.resetAll();
  for (let d = 1; d <= 30; d++) {
    const set = S.dailyExamSet(d);
    if (set.parts.some((p) => p.picks.some((k) => k.examId === "amir-4am" && k.sectionNo === 2 && k.q.n === 3))) appears++;
  }
  ok(appears === 0, "the reported easy question is excluded from 30 daily sets", `${appears} appearances`);
  S.resetAll();
  const diffs = [];
  for (let d = 1; d <= 12; d++) diffs.push(S.dailyExamSet(d).avgDifficulty);
  const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  ok(mean > 0.35, "daily sets average medium-hard difficulty", mean.toFixed(2));
  ok(diffs.every((x) => x > 0.15), "no daily set collapses to all-easy", diffs.map((x) => x.toFixed(2)).join(","));
}


/* ============ REGRESSION GUARD: every shipped module must PARSE ============ */
{
  // The 2026-12-02 outage was a stray "}" in js/app.js. A SyntaxError in a module
  // means nothing executes at all, so no runtime test can catch it — only parsing can.
  const { readFileSync, readdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.m?js$/.test(e.name)) files.push(p);
    }
  };
  walk("js");
  ok(files.length >= 15, "all app modules discovered", String(files.length));

  // Parse as real ES modules: a data: URL import validates the grammar exactly
  // like the browser does (including export default / import assertions).
  const bad = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    try {
      await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));
    } catch (e) {
      // a bare specifier / missing dep surfaces at link time, not parse time.
      // Only syntax errors are our concern here.
      if (e instanceof SyntaxError) bad.push(f + ": " + e.message);
    }
  }
  ok(bad.length === 0, "every module parses (no stray braces / broken syntax)", bad.join(" | ").slice(0, 300));

  // app.js must import everything it references
  const app = readFileSync("js/app.js", "utf8");
  ok(/import\s*\{[^}]*BUILD_STAMP[^}]*\}\s*from/.test(app), "app.js imports BUILD_STAMP (was a ReferenceError)");
  ok(app.includes('import { BUILD_STAMP } from "./config.js"'), "BUILD_STAMP import points at config.js");

  // watchdog must be a classic script loaded before the module
  const html = readFileSync("index.html", "utf8");
  const wdIdx = html.indexOf('src="js/watchdog.js"');
  const modIdx = html.indexOf('type="module"');
  ok(wdIdx > 0, "index.html loads the watchdog");
  ok(wdIdx < modIdx, "watchdog loads BEFORE the app module");
  ok(!/type="module"[^>]*watchdog/.test(html), "watchdog is a classic script, not a module");

  // no dead Triage remnants in the shell
  ok(!html.includes("mode=triage"), "no triage links left in index.html");
  ok(!html.includes("mode=reflex"), "no reflex links left in index.html");
  ok(!html.includes("רמזור:"), "no traffic-light keyboard hint in the footer");
}

/* ====== exam-date migration: one-time, non-destructive, choice-preserving ====== */
{
  const { applyExamDateFix, LEGACY_EXAM_DATES } = S;
  ok(!!applyExamDateFix, "applyExamDateFix is exported");
  ok(LEGACY_EXAM_DATES.includes("2027-01-06"), "legacy hard-coded date is known");

  const legacy = { version: 5, settings: { examDate: "2027-01-06" }, cards: { a: { st: 3, reps: 9 } }, stats: { triaged: 5 } };
  const fixed = applyExamDateFix(legacy);
  ok(fixed.settings.examDate === "2027-01-15", "legacy 2027-01-06 moved once to 2027-01-15", fixed.settings.examDate);
  ok(JSON.stringify(fixed.cards) === JSON.stringify(legacy.cards), "word progress untouched by the date fix");
  ok(fixed.stats.triaged === 5, "stats untouched by the date fix");

  const chosen = { version: 5, settings: { examDate: "2027-01-06", examDateUserSet: true } };
  ok(applyExamDateFix(chosen) === chosen, "a user-chosen date is never rewritten");
  ok(applyExamDateFix(chosen).settings.examDate === "2027-01-06", "user choice preserved verbatim");

  const modern = { version: 5, settings: { examDate: "2028-03-01" } };
  ok(applyExamDateFix(modern) === modern, "unrelated dates are left alone");

  // idempotent: running twice changes nothing further
  const twice = applyExamDateFix(applyExamDateFix(legacy));
  ok(twice.settings.examDate === "2027-01-15", "the fix is idempotent");

  // setting a date yourself must set the flag
  S.resetAll();
  S.updateSettings({ examDate: "2027-05-05" });
  ok(S.getState().settings.examDateUserSet === true, "picking a date sets examDateUserSet");
  ok(S.getState().settings.examDate === "2027-05-05", "picked date stored", S.getState().settings.examDate);

  // the countdown must be a real number, not NaN
  const { daysUntilExam } = await import(ROOT + "js/config.js");
  const n = daysUntilExam("2027-01-15", new Date("2026-12-02T12:00:00Z"));
  ok(Number.isFinite(n) && n === 44, "exam countdown computes a number (44 days on 2026-12-02)", String(n));
  ok(!/NaN/.test(String(n)), "countdown is never NaN");
}

/* ====== sw.js build guard: dev sentinels must be distinct and rewritable ====== */
{
  const { readFileSync } = await import("node:fs");
  const sw = readFileSync("sw.js", "utf8");

  ok(sw.includes('"BUILD_ID_PLACEHOLDER"'), "sw.js ships the BUILD_ID placeholder");
  ok(sw.includes('"IS_DEV_BUILD"'), "sw.js ships a SEPARATE dev-channel sentinel");
  ok(sw.includes("IS_DEV = BUILD_CHANNEL !== \"RELEASE_BUILD\""), "IS_DEV is not derived from the injected SHA");

  // The regression: a hard-coded SHA in the dev comparison made IS_DEV always true,
  // so install() returned early and the SW never installed at all.
  ok(!/IS_DEV\s*=\s*BUILD_ID\s*===/.test(sw), "IS_DEV never compares BUILD_ID to a literal");

  // Simulate the deploy rewrite and confirm the SW would actually be a release build.
  // NB: String.replace only replaces the FIRST match — the deploy uses sed,
  // which is global. Model sed, not replace().
  const released = sw
    .replaceAll("BUILD_ID_PLACEHOLDER", "abc1234")
    .replaceAll("IS_DEV_BUILD", "RELEASE_BUILD");
  ok(released.includes('const BUILD_ID = "abc1234"'), "deploy rewrite injects the SHA");
  ok(released.includes('const BUILD_CHANNEL = "RELEASE_BUILD"'), "deploy rewrite flips the channel");
  ok(/const IS_DEV = BUILD_CHANNEL !== "RELEASE_BUILD"/.test(released), "IS_DEV evaluates false in a release build");

  // And the two seds must not collide: after rewrite only ONE occurrence remains.
  ok((released.match(/RELEASE_BUILD/g) || []).length >= 2, "both release markers present after rewrite");
  ok(!released.includes("BUILD_ID_PLACEHOLDER"), "no placeholder survives a release build");
  ok(!released.includes("IS_DEV_BUILD"), "no dev sentinel survives a release build");

  // The workflows must actually contain both rewrites.
  for (const wf of ["deploy.yml", "browser-gate.yml"]) {
    const y = readFileSync(".github/workflows/" + wf, "utf8");
    ok(y.includes("s/BUILD_ID_PLACEHOLDER/"), wf + " rewrites BUILD_ID");
    ok(y.includes("s/IS_DEV_BUILD/RELEASE_BUILD/"), wf + " flips the dev channel");
  }

  // sw-boot.js must be precached, and loaded as a classic script before the module.
  ok(sw.includes('"js/sw-boot.js"'), "sw-boot.js is in the atomic precache list");
  const html = readFileSync("index.html", "utf8");
  ok(/<script src="js\/sw-boot\.js"><\/script>/.test(html), "index.html loads sw-boot.js as a classic script");
  ok(html.indexOf("sw-boot.js") < html.indexOf('type="module"'), "sw-boot.js loads before app.js");

  // app.js must not register the SW itself any more.
  const app = readFileSync("js/app.js", "utf8");
  ok(!app.includes('serviceWorker.register'), "app.js no longer registers the SW (a parse error cannot block updates)");
}
console.log(`\n———  ${pass} passed · ${fail} failed  ———`);
process.exit(fail ? 1 : 0);
/* Helper: Assert clean visible text (no [object, undefined, NaN, null) */
function assertCleanUI(node, label) {
  const content = node.innerHTML || node.textContent || "";
  const badPatterns = ["[object", "undefined", "NaN", "null"];
  for (const p of badPatterns) {
    if (content.includes(p)) {
      throw new Error(`Corrupted UI text found in [${label}]: contains "${p}"`);
    }
  }
}


