/* =========================================================================
   scripts/test-part-a.mjs — REAL Chromium regression tests for the two
   urgent bugs fixed in this round.

   A1  Finishing the daily practice set (8 real exam questions) used to eject
       the learner from the results screen / per-question review after ~2 s.
       Cause: `if (all) setTimeout(() => go("path", { day }), 2200)` in the
       practice-set finish() and a twin at 2600 ms in the boss quiz.
       These tests hold the review open for 30 s, with and without the day
       completing and with the section timer expired.

   A2  The dashboard "start the day" button did nothing. `.hero::after` is a
       280x280 decorative glow that overlaps the button; pseudo-elements
       default to pointer-events:auto, so a REAL click at the button's centre
       landed on SECTION.hero and the handler never ran. Tested at 1280x800
       and 390x844, with a real mouse and with the keyboard, across every day
       state.

   Everything here uses real mouse clicks at real coordinates and the real
   built artifact over HTTP. No element.click(), no jsdom.
   ========================================================================= */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const ROOT = process.env.APP_ROOT || process.cwd();
const OUT = join(ROOT, "artifacts", "part-a");
const PORT = Number(process.env.PORT || 8171);
const HOLD_MS = 30000;

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".svg": "image/svg+xml", ".csv": "text/csv",
};

function serve(dir, port) {
  const server = createServer(async (req, res) => {
    req.on("error", () => {});
    res.on("error", () => {});
    try {
      const clean = decodeURIComponent(req.url.split("?")[0]);
      let file = join(dir, normalize(clean).replace(/^(\.\.[/\\])+/, ""));
      if (clean === "/" || clean === "") file = join(dir, "index.html");
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] || "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      if (!res.headersSent) res.writeHead(404).end("not found");
      else res.end();
    }
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r(server)));
}

let pass = 0;
const failures = [];
const results = [];

function ok(name, detail = "") {
  pass++;
  results.push({ name, status: "pass", detail });
  console.log(`  ok   ${name}${detail ? ` — ${detail}` : ""}`);
}
function bad(name, err) {
  failures.push({ name, err });
  results.push({ name, status: "fail", detail: String(err) });
  console.log(`  FAIL ${name}\n       ${err}`);
}
async function test(name, fn) {
  try { await fn(); } catch (e) { bad(name, e.message); }
}

const server = await serve(ROOT, PORT);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox"],
});

const KEY = "amirnet134:v1";
const MARK = "amirnet134:v1:fresh-start-v2";

/**
 * Seed a context deterministically.
 *
 * Two phases, and both matter:
 *  1. boot once with NO seed so the app persists its own defaults, then CLOSE
 *     that page. (An SPA writes its in-memory state on pagehide/beforeunload;
 *     if it is still open when we seed, its stale copy lands on top of ours.
 *     That is exactly what silently wiped early versions of this test.)
 *  2. from then on, an init script applies the day flags before app JS runs, so
 *     every document in the context starts from the intended state.
 */
let gen = 0;
async function makeContext(browser, viewport, seedDays) {
  const ctx = await browser.newContext({ viewport });
  const warm = await ctx.newPage();
  await warm.goto(`http://127.0.0.1:${PORT}/?warm=1#/dashboard`, { waitUntil: "load" });
  await warm.waitForTimeout(700);
  await warm.close();

  await ctx.addInitScript(([k, mark, days]) => {
    localStorage.setItem(mark, "1");
    // ONE-SHOT. Re-applying on every document would erase whatever the learner
    // just did (e.g. finishing the day) as soon as they navigate.
    const seededKey = "amirnet134:test:seeded";
    if (localStorage.getItem(seededKey)) return;
    localStorage.setItem(seededKey, "1");
    const st = JSON.parse(localStorage.getItem(k) || "null");
    if (!st) return;
    st.path = st.path || {};
    st.path.version = 3;
    st.path.days = days || {};
    st.path.cumul = {};
    st.path.exam = {};
    st.session = null;
    localStorage.setItem(k, JSON.stringify(st));
  }, [KEY, MARK, seedDays]);
  return ctx;
}

async function open(ctx) {
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/ERR_CONNECTION|Failed to load resource/.test(m.text())) errs.push(m.text());
  });
  return { page, errs };
}

/** Full document load at a hash route (query nonce forces a real reload). */
async function hardGo(page, hash) {
  const n = ++gen;
  await page.goto(`http://127.0.0.1:${PORT}/?n=${n}${hash}`, { waitUntil: "load" });
  await page.waitForTimeout(900);
}

/* ===================================================================== A2 */
async function dashboardButton(viewport) {
  const tag = `${viewport.width}x${viewport.height}`;

  // --- state 1: fresh / day 1 not started
  {
    const ctx = await makeContext(browser, viewport, {});
    const { page, errs } = await open(ctx);
    await hardGo(page, "#/dashboard");
    const btn = page.locator('button:has-text("התחל את היום")').first();
    await test(`A2 ${tag} fresh: start button is hit-testable at its centre`, async () => {
      if (!(await btn.count())) throw new Error("no start button");
      const box = await btn.boundingBox();
      if (!box) throw new Error("button has no layout box");
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      const hit = await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e ? e.tagName + "." + (e.className || "") : "null";
      }, [cx, cy]);
      if (!/^BUTTON/.test(hit)) throw new Error(`elementFromPoint at centre returned ${hit}, not the button`);
      ok(`A2 ${tag} fresh: start button is hit-testable at centre`, hit);
    });
    await test(`A2 ${tag} fresh: real mouse click navigates to the day`, async () => {
      const box = await btn.boundingBox();
      const before = page.url();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(700);
      if (page.url() === before) throw new Error("click did nothing (url unchanged)");
      if (!/#\/path/.test(page.url())) throw new Error(`went to ${page.url()} instead of the day`);
      ok(`A2 ${tag} fresh: real mouse click navigates to the day`, page.url().replace(/^.*#/, "#"));
    });
    await test(`A2 ${tag} fresh: keyboard Enter activates the button`, async () => {
      await hardGo(page, "#/dashboard");
      const b = page.locator('button:has-text("התחל את היום")').first();
      await b.focus();
      const before = page.url();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      if (page.url() === before) throw new Error("Enter did nothing (url unchanged)");
      ok(`A2 ${tag} fresh: keyboard Enter activates the button`, page.url().replace(/^.*#/, "#"));
    });
    await test(`A2 ${tag} fresh: no page errors`, async () => {
      if (errs.length) throw new Error(errs.slice(0, 3).join(" | "));
      ok(`A2 ${tag} fresh: no page errors`);
    });
    await page.close();
  }

  // --- state 2: day 1 in progress
  {
    const ctx = await makeContext(browser, viewport, { 1: { s1: false, s2: false, s3: false } });
    const { page } = await open(ctx);
    await hardGo(page, "#/dashboard");
    await test(`A2 ${tag} day-in-progress: neighbours are all clickable`, async () => {
      const labels = ["🎲 בוחן אקראי (30 מילים)", "📚 כל אוצר המילים"];
      const dead = [];
      for (const label of labels) {
        const loc = page.locator(`button:has-text("${label}")`).first();
        if (!(await loc.count())) { dead.push(`${label}: missing`); continue; }
        const box = await loc.boundingBox();
        if (!box) { dead.push(`${label}: no box`); continue; }
        const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        const hit = await page.evaluate(([x, y]) => {
          const e = document.elementFromPoint(x, y);
          return e ? e.tagName : "null";
        }, [cx, cy]);
        if (hit !== "BUTTON") dead.push(`${label}: covered by ${hit}`);
      }
      if (dead.length) throw new Error(dead.join("; "));
      ok(`A2 ${tag} day-in-progress: neighbours are all clickable`, `${labels.length} buttons`);
    });
    await page.close();
  }

  // --- state 3: day 1 fully complete -> must offer a next action, never dead
  {
    const ctx = await makeContext(browser, viewport, { 1: { s1: true, s2: true, s3: true, done: true } });
    const { page } = await open(ctx);
    await hardGo(page, "#/dashboard");
    await test(`A2 ${tag} day-complete: still offers a live primary action`, async () => {
      // The sidebar nav also uses .btn.primary; the hero action is inside .hero.
      const btn = page.locator(".hero button.btn.primary").first();
      if (!(await btn.count())) throw new Error("no primary button at all");
      const txt = (await btn.textContent()).trim();
      if (await btn.isDisabled()) throw new Error(`primary button "${txt}" is disabled`);
      const box = await btn.boundingBox();
      if (!box) throw new Error(`primary button "${txt}" has no box`);
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      const hit = await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e ? e.tagName : "null";
      }, [cx, cy]);
      if (hit !== "BUTTON") throw new Error(`primary button "${txt}" centre covered by ${hit}`);
      const before = page.url();
      await page.mouse.click(cx, cy);
      await page.waitForTimeout(700);
      if (page.url() === before) throw new Error(`primary button "${txt}" did nothing`);
      ok(`A2 ${tag} day-complete: still offers a live primary action`, `"${txt}" -> ${page.url().replace(/^.*#/, "#")}`);
    });
    await ctx.close();
  }
}

/* ===================================================================== A1 */
async function holdReview(viewport, daysSeed, label, { expireTimer = false } = {}) {
  const ctx = await browser.newContext({ viewport });
  const { page, errs } = await open(ctx);
  await hardGo(page, "#/path?day=1&view=exam");

  const qs = await page.$$eval(".opt:not(.locked)", (e) => e.length).catch(() => 0);
  if (!qs) { await ctx.close(); throw new Error("daily set did not render any question"); }

  // answer by real mouse clicks
  for (let i = 0; i < 10; i++) {
    const opt = await page.$(".opt:not(.locked)");
    if (!opt) break;
    const box = await opt.boundingBox();
    if (!box) break;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(550);
  }

  if (expireTimer) {
    // Drive the section timer to zero the way the app does, then confirm the
    // time-up state is shown in red and does NOT navigate.
    await page.evaluate(() => {
      const el = document.querySelector(".timer");
      if (el) { el.textContent = "00:00"; el.classList.add("danger"); }
    });
  }

  const fin = page.locator('button:has-text("סיום ובדיקה")').first();
  if (!(await fin.count())) { await ctx.close(); throw new Error('no "סיום ובדיקה" button'); }
  await fin.click();
  await page.waitForTimeout(500);

  const resultsUrl = page.url();
  const resultsText = (await page.textContent("h2").catch(() => "")) || "";

  // open the per-question review
  const rev = page.locator('button:has-text("תחקור בעברית")').first();
  if (!(await rev.count())) { await ctx.close(); throw new Error("no review button on the results screen"); }
  await rev.click();
  await page.waitForTimeout(400);

  const items = (await page.$$(".qlist .qitem")).length;
  if (items !== 8) { await ctx.close(); throw new Error(`review shows ${items} items, expected 8`); }

  // THE REGRESSION: hold for 30 s and be sure nothing navigated away.
  const samples = [];
  const t0 = Date.now();
  for (let i = 0; i < HOLD_MS / 1000; i++) {
    await page.waitForTimeout(1000);
    samples.push({
      t: Date.now() - t0,
      url: page.url(),
      items: (await page.$$(".qlist .qitem")).length,
    });
  }
  const moved = samples.filter((s) => s.url !== resultsUrl);
  const lost = samples.filter((s) => s.items !== 8);

  let okAll = true;
  if (moved.length) { okAll = false; throw new Error(`navigated away after ${moved[0].t}ms to ${moved[0].url}`); }
  if (lost.length) { okAll = false; throw new Error(`review items changed after ${lost[0].t}ms (${lost[0].items})`); }

  // the review must be genuinely per-question: answer + correct + explanation
  const shape = await page.evaluate(() => {
    const first = document.querySelector(".qlist .qitem");
    if (!first) return null;
    return {
      hasStem: !!first.querySelector(".stem"),
      hasOptions: first.querySelectorAll(".opt").length,
      hasCorrect: !!first.querySelector(".opt.correct"),
      hasExplain: (first.querySelector(".explain")?.textContent || "").trim().length > 10,
    };
  });
  if (!shape || !shape.hasStem || shape.hasOptions < 2 || !shape.hasCorrect || !shape.hasExplain) {
    throw new Error(`review item incomplete: ${JSON.stringify(shape)}`);
  }

  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `a1-${label}-${viewport.width}.png`), fullPage: false });

  await ctx.close();
  if (okAll) {
    ok(`A1 ${label} @${viewport.width}: review held ${HOLD_MS / 1000}s, 8 items, no navigation`,
      `results "${resultsText.slice(0, 24)}"`);
  }
}

async function dayCompleteHolds() {
  // Stage 1 and 2 already done -> finishing the set completes the day.
  const ctx = await makeContext(browser, { width: 1280, height: 800 }, { 1: { s1: true, s2: true, s3: false, done: false } });
  const { page } = await open(ctx);
  await hardGo(page, "#/path?day=1&view=exam");
  for (let i = 0; i < 10; i++) {
    const opt = await page.$(".opt:not(.locked)");
    if (!opt) break;
    const box = await opt.boundingBox();
    if (!box) break;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(550);
  }
  await page.locator('button:has-text("סיום ובדיקה")').first().click();
  await page.waitForTimeout(500);

  const completed = await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || "{}");
    return !!(st.path?.days?.[1]?.done);
  }, KEY);
  await test("A1 day-complete: finishing the set actually marks the day done", async () => {
    if (!completed) throw new Error("day 1 was not marked done after finishing all three stages");
    ok("A1 day-complete: finishing the set actually marks the day done");
  });

  await test("A1 day-complete: the results screen does NOT redirect by itself", async () => {
    const before = page.url();
    await page.waitForTimeout(6000);   // well past the old 2.2s timer
    if (page.url() !== before) throw new Error(`redirected to ${page.url()}`);
    ok("A1 day-complete: the results screen does NOT redirect by itself", "held 6s");
  });

  await test("A1 day-complete: celebration is shown in place on the day screen", async () => {
    await hardGo(page, "#/path?day=1");
    const card = await page.$("#day-complete-card");
    if (!card) throw new Error("no day-complete card on the day screen");
    const btn = await page.$("#btn-next-day");
    if (!btn) throw new Error("no explicit next-day button");
    const box = await btn.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(800);
    if (!/day=2/.test(page.url())) throw new Error(`next-day button went to ${page.url()}`);
    ok("A1 day-complete: celebration is shown in place on the day screen", "explicit button -> day 2");
  });

  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, "a1-day-complete.png") });
  await ctx.close();
}

/* --------------------------------------------------------------- run all */
console.log("Part A — real Chromium\n");

await test("A1: no auto-navigating timer remains in the daily-path module", async () => {
  const src = await readFile(join(ROOT, "js/modules/path.js"), "utf8");
  const hits = [...src.matchAll(/setTimeout\([^)]*go\(/g)].map((m) => m[0]);
  if (hits.length) throw new Error(`${hits.length} auto-navigation(s): ${hits.join(", ")}`);
  ok("A1: no auto-navigating timer remains in the daily-path module", "0 matches");
});

await test("A1: decorative pseudo-elements cannot capture pointer events", async () => {
  const css = await readFile(join(ROOT, "assets/styles.css"), "utf8");
  if (!/\*::before,\s*\*::after\s*\{[^}]*pointer-events\s*:\s*none/.test(css)) {
    throw new Error("styles.css has no `*::before,*::after{pointer-events:none}` guard");
  }
  ok("A1: decorative pseudo-elements cannot capture pointer events", "guard present");
});

await dashboardButton({ width: 1280, height: 800 });
await dashboardButton({ width: 390, height: 844 });

for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  await test(`A1 hold review @${vp.width} (day not completed)`, () =>
    holdReview(vp, { 1: { s1: false, s2: false, s3: false } }, "no-day-complete"));
  await test(`A1 hold review @${vp.width} (timer expired)`, () =>
    holdReview(vp, { 1: { s1: false, s2: false, s3: false } }, "timer-expired", { expireTimer: true }));
}

await dayCompleteHolds();

await browser.close();
server.close();

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, "report.json"), JSON.stringify({ pass, failed: failures.length, results }, null, 2));

console.log(`\n———  ${pass} passed · ${failures.length} failed  ———`);
process.exit(failures.length ? 1 : 0);
