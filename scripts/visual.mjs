/* Headless screenshots of every screen (CI only — needs Chromium). */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const file = join(ROOT, p === "/" ? "index.html" : p);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(await readFile(file));
  } catch { res.writeHead(404).end("nf"); }
});
await new Promise((r) => server.listen(8099, "127.0.0.1", r));

const browser = await chromium.launch();
const errors = [];
async function shot(name, hash, { w = 1280, h = 900, act } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  try {
    await page.goto(`http://127.0.0.1:8099/#/${hash}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(450);
    if (act) await act(page);
  } catch (e) {
    errors.push(`${name}: action failed — ${e.message.split("\n")[0]}`);
  }
  try {
    await page.screenshot({ path: join(ROOT, "raw", `shot_${name}.png`) });
  } catch (e) { errors.push(`${name}: screenshot failed — ${e.message.split("\n")[0]}`); }
  await ctx.close();
}

await shot("dashboard", "dashboard");
await shot("vocab", "vocab");
await shot("triage", "study?mode=triage", { act: (p) => p.keyboard.press("Space").catch(() => {}) });
await shot("reflex", "study?mode=reflex", { act: async (p) => { await p.waitForTimeout(600); } });
await shot("exam", "exams?view=run&examId=amir-1am&sectionNo=1");
await shot("review", "exams?view=review&examId=amir-1am&sectionNo=1");
await shot("settings", "settings");
await shot("sim", "sim");
await shot("mobile", "study?mode=triage", { w: 390, h: 844 });
await shot("addword", "vocab", { act: async (p) => {
  await p.click("text=מילה ידנית");
  await p.waitForTimeout(400);
} });
await shot("path", "path?day=1");
await shot("stage3", "path?day=1&view=exam", { act: async (p) => { await p.waitForTimeout(500); } });
await shot("examdocs", "exams?view=run&examId=amir-4am&sectionNo=1");
await shot("chunklearn", "path?day=1&view=chunk&idx=0");
await shot("chunkquiz", "path?day=1&view=chunk&idx=0", { act: async (p) => {
  await p.click("text=המשך למשחק הזיכרון");
  await p.waitForTimeout(250);
  await p.click("text=לבוחן השליטה");
  await p.waitForTimeout(600);
} });
await shot("matchgame", "path?day=1&view=chunk&idx=0", { act: async (p) => {
  await p.click("text=המשך למשחק הזיכרון");
  await p.waitForTimeout(300);
  await p.click(".match.en >> nth=0");
  await p.waitForTimeout(300);
} });
await shot("pathmobile", "path?day=1", { w: 390, h: 844 });

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "ERRORS: none");
await browser.close();
server.close();
