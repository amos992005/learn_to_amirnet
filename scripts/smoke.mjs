/* DOM smoke test: renders every route in jsdom and reports console errors. */
import { JSDOM } from "/tmp/pwtest/node_modules/jsdom/lib/api.js";

const BASE = "http://127.0.0.1:8080";
const routes = ["#/dashboard", "#/vocab", "#/exams", "#/sim", "#/settings",
                "#/study?mode=triage&deck=all", "#/study?mode=srs&deck=hard",
                "#/study?mode=reflex&deck=hard", "#/exams?view=run&examId=amir-1am&sectionNo=1"];

const errors = [];
const dom = await JSDOM.fromURL(`${BASE}/index.html`, {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
  virtualConsole: new (await import("/tmp/pwtest/node_modules/jsdom/lib/api.js")).VirtualConsole()
    .on("jsdomError", (e) => errors.push("jsdomError: " + e.message))
    .on("error", (...a) => errors.push("console.error: " + a.join(" "))),
});

const win = dom.window;
win.matchMedia = win.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));
win.scrollTo = () => {};
win.HTMLElement.prototype.scrollIntoView = () => {};

await new Promise((r) => setTimeout(r, 2500));

async function goto(hash) {
  win.location.hash = hash;
  await new Promise((r) => setTimeout(r, 900));
  const view = win.document.getElementById("view");
  return { html: view.innerHTML, txt: view.textContent.replace(/\s+/g, " ").trim() };
}

let pass = 0, fail = 0;
for (const r of routes) {
  const { txt, html } = await goto(r);
  const ok = html.length > 200 && !txt.includes("משהו השתבש");
  console.log(`${ok ? "✅" : "❌"} ${r}  (${html.length}b) ${txt.slice(0, 90)}`);
  ok ? pass++ : fail++;
}

// interaction tests
await goto("#/study?mode=triage&deck=all");
let doc = win.document;
const tri = [...doc.querySelectorAll(".tri")];
console.log(`${tri.length === 3 ? "✅" : "❌"} triage has 3 light buttons`);
const before = doc.querySelector(".flash .w")?.textContent;
tri[0]?.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 300));
const after = doc.querySelector(".flash .w")?.textContent;
console.log(`${before && after && before !== after ? "✅" : "❌"} triage advances (${before} → ${after})`);

// quiz check: reflection grade persisted
const st = win.__amirnet.state();
console.log(`${Object.keys(st.cards).length ? "✅" : "❌"} grades persisted (${Object.keys(st.cards).length} cards graded)`);

// exam run + answer + submit
await goto("#/exams?view=run&examId=amir-1am&sectionNo=1");
doc = win.document;
const opts = doc.querySelectorAll(".qitem .opt");
console.log(`${opts.length >= 100 ? "✅" : "❌"} exam rendered options (${opts.length})`);
opts[0]?.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 200));
console.log(`${doc.querySelector(".opt.sel") ? "✅" : "❌"} option selection works`);

// importer
await goto("#/vocab");
const impBtn = [...win.document.querySelectorAll("button")].find((b) => b.textContent.includes("Quizlet"));
impBtn?.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 300));
const ta = win.document.querySelector("#qtext");
console.log(`${ta ? "✅" : "❌"} importer modal opens`);
if (ta) {
  ta.value = "camouflage\tהסוואה\nbenevolent\tנדיב\nmitigate\tלהקל";
  ta.dispatchEvent(new win.Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  const importBtn = [...win.document.querySelectorAll(".modal .btn")].find((b) => b.textContent.includes("ייבוא עכשיו"));
  importBtn?.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 400));
  const after = win.__amirnet.state();
  console.log(`${Object.keys(after.imported).length ? "✅" : "❌"} quizlet import added ${Object.keys(after.imported).length} cards`);
}

console.log(`\nERRORS (${errors.length}):`);
[...new Set(errors)].slice(0, 10).forEach((e) => console.log("  ⚠", e.slice(0, 200)));
console.log(`\nRoutes: ${pass} pass / ${fail} fail`);
process.exit(fail || errors.length ? 1 : 0);
