/* Post-deploy smoke test against the LIVE URL.
   Fails the workflow if the build stamp != deployed SHA, or the dashboard is empty. */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const URL_ = process.env.LIVE_URL || "https://amos992005.github.io/learn_to_amirnet/";
const EXPECTED = (process.env.EXPECTED_SHA || "").slice(0, 7);
const OUT = join(process.cwd(), "artifacts", "live-smoke");
await mkdir(OUT, { recursive: true });

const fail = [];
const ok = (cond, name, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fail.push(name + (detail ? ": " + detail : ""));
};

const browser = await chromium.launch();
const results = {};

for (const vp of [{ n: "desktop", w: 1280, h: 800 }, { n: "mobile", w: 390, h: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  // cache-bust once so we compare against the deployed bytes, not a CDN copy
  await page.goto(URL_ + "?smoke=" + Date.now(), { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(2500);

  const st = await page.evaluate(() => {
    const view = document.getElementById("view");
    const text = view ? (view.textContent || "").replace(/\s+/g, " ").trim() : "";
    return {
      navCount: document.querySelectorAll("#side-nav .nav-btn").length,
      viewLen: view ? view.innerHTML.length : -1,
      text: text.slice(0, 300),
      stamp: (document.querySelector(".build-stamp") || {}).textContent || "",
      watchdog: !!document.querySelector('[role="alertdialog"]'),
      verdict: text.match(/\[object|undefined|NaN|null/g) || [],
    };
  });

  await page.screenshot({ path: join(OUT, `live-${vp.n}.png`), fullPage: false });
  results[vp.n] = { ...st, errors };

  // Assert real DOM content, not just the stamp: a build stamp proves the HTML
  // was deployed, nothing about whether the app actually ran.
  ok(st.navCount === 5, `${vp.n}: nav items`, String(st.navCount));
  ok(st.viewLen > 500, `${vp.n}: dashboard painted`, String(st.viewLen));
  ok(/יום\s*\d+/.test(st.text), `${vp.n}: day card present`, st.text.slice(0, 50));
  ok(/\d+\s*ימים עד הבחינה/.test(st.text), `${vp.n}: exam countdown is a number`, (st.text.match(/\d+\s*ימים/) || [""])[0]);
  ok(!/NaN/.test(st.text), `${vp.n}: no NaN in dashboard text`);
  ok(st.viewLen > 500, `${vp.n}: view has real innerHTML`, String(st.viewLen));
  ok(!st.watchdog, `${vp.n}: no recovery panel`, String(st.watchdog));
  ok(st.verdict.length === 0, `${vp.n}: no [object]/undefined/NaN`, st.verdict.join(","));
  ok(errors.length === 0, `${vp.n}: no console/page errors`, errors.slice(0, 2).join(" | "));

  if (EXPECTED) {
    const stampSha = (st.stamp.match(/\b[0-9a-f]{7}\b/) || [])[0] || "";
    ok(stampSha === EXPECTED, `${vp.n}: build stamp == deployed SHA`, `${stampSha} vs ${EXPECTED}`);
  }
  await ctx.close();
}

await browser.close();
await writeFile(join(OUT, "report.json"), JSON.stringify({ url: URL_, expected: EXPECTED, results, fail }, null, 2));
if (fail.length) { console.log("SMOKE FAILURES:\n" + fail.map((f) => "  • " + f).join("\n")); process.exit(1); }
console.log("live smoke: all good");
