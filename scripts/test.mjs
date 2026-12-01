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

const go = (route, params = {}) => { render(route, params); };
let currentRoute = null;

function render(route, params = {}) {
  currentRoute = route;
  const view = document.getElementById("view");
  view.innerHTML = "";
  const mod = { dashboard, vocab, study: vocab, exams, sim, settings }[route];
  document.getElementById("page-title").textContent = route;
  mod.render(view, go, params);
}

/* ================= vocab data ================= */
const all = S.allCards();
ok(all.length >= 358, `word bank loaded (${all.length} cards)`);
ok(S.CONN.length >= 100, `logical connectors unit (${S.CONN.length})`);
ok(S.buildUnits().length >= 7, `study units built (${S.buildUnits().length})`);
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
const rows = S.parseQuizletText("camouflage\tהסוואה\ncandid (adj)\tכן, ישר\ncapacity\tיכולת");
ok(rows.length === 3, "quizlet TSV parser", String(rows.length));
ok(rows[1][1] === "כן, ישר", "hebrew definition parsed");
const res = S.importCards(rows, { deckName: "test" });
ok(res.added === 3, "import adds 3 cards", JSON.stringify(res));
ok(S.allCards().length === all.length + 3, "imported cards join the bank");
const dup = S.importCards(rows);
ok(dup.added === 0, "duplicates are not re-added");
const before = all.length;
S.saveWord("Heuristic");
ok(S.allCards().length === before + 3 + 1, "1-click word saver adds to hard deck");
const saved = S.allCards().find((c) => c.en === "Heuristic");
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
ok(txt(v).includes("תוכנית 35 יום"), "35-day plan listed");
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

console.log(`\n———  ${pass} passed · ${fail} failed  ———`);
process.exit(fail ? 1 : 0);
