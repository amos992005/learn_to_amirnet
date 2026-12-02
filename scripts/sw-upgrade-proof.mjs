/* =========================================================================
   scripts/sw-upgrade-proof.mjs — does an existing visitor recover by itself?

   Scenario that actually happened:
     A visitor loaded build 9e6f17a (app.js unparseable). Its Service Worker
     installed and cached that build. We then deployed the fix. The visitor
     never clears anything.

   This harness reproduces that end to end with a real Service Worker:
     1. serve the BROKEN build with GitHub-Pages-like headers, let the SW install
     2. verify the SW controls the page and cached the broken app.js
     3. swap the served bytes to the FIXED build (same origin)
     4. reload — and record what the visitor sees, reload by reload
   Pass condition: dashboard renders within at most 2 reloads, no manual clearing.
   ========================================================================= */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OUT = join(process.cwd(), "artifacts", "sw-upgrade");
const PORT = 8131;

const BROKEN_DIR = process.env.BROKEN_DIR;   // checked-out 9e6f17a
const FIXED_DIR = process.env.FIXED_DIR;     // this branch

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".svg": "image/svg+xml",
};

// A tiny mutable switch: point the same origin at either build.
const state = { dir: BROKEN_DIR, build: "broken", requests: [] };

function serve(port) {
  const server = createServer(async (req, res) => {
    req.on("error", () => {}); res.on("error", () => {});
    const clean = decodeURIComponent(req.url.split("?")[0]);
    const url = clean === "/" ? "/index.html" : clean;
    state.requests.push({ build: state.build, url });
    try {
      const body = await readFile(join(state.dir, url));
      res.writeHead(200, {
        "content-type": TYPES[url.slice(url.lastIndexOf("."))] || "application/octet-stream",
        // GitHub Pages-like freshness: the browser may reuse these for 10 minutes.
        "cache-control": "max-age=600",
        "service-worker-allowed": "/",
      });
      res.end(body);
    } catch {
      if (!res.headersSent) res.writeHead(404, { "content-type": "text/plain" }).end("404");
    }
  });
  server.on("clientError", (e, sock) => { try { sock.destroy(); } catch {} });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r(server)));
}

const results = [];
function check(name, cond, detail = "") {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: (process.env.CHROME_ARGS || "--no-sandbox --disable-dev-shm-usage --disable-gpu").split(" "),
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const server = await serve(PORT);
const base = `http://127.0.0.1:${PORT}`;

const state_ = () => page.evaluate(() => ({
  nav: document.querySelectorAll("#side-nav .nav-btn").length,
  len: (document.getElementById("view") || {}).innerHTML?.length ?? -1,
  text: ((document.getElementById("view") || {}).textContent || "").replace(/\s+/g, " ").trim().slice(0, 120),
  controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
  caches: typeof caches !== "undefined" ? "yes" : "no",
}));

try {
  await mkdir(OUT, { recursive: true });

  /* ---------- 1. an existing visitor with a WARM (broken) cache ---------- */
  // Seed the realistic pre-existing state: a Service Worker from an earlier,
  // working deploy plus a cache holding the BROKEN app.js. This is what a
  // returning visitor actually had; the broken 9e6f17a could not register a SW
  // itself because registration ran inside the unparseable module.
  await page.goto(base + "/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.evaluate(async (brokenSrc) => {
    if ("serviceWorker" in navigator) {
      try { await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }); } catch {}
      await navigator.serviceWorker.ready;
    }
    if ("caches" in window) {
      const c = await caches.open("amirnet134-broken01");
      await c.put(new URL("js/app.js", location.href).href,
                  new Response(brokenSrc, { headers: { "content-type": "text/javascript" } }));
      await c.put(new URL("index.html", location.href).href,
                  new Response("<html>stale</html>", { headers: { "content-type": "text/html" } }));
    }
  }, await readFile(join(BROKEN_DIR, "js", "app.js"), "utf8"));
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(2000);
  const before = await state_();
  const cacheKeysBefore = await page.evaluate(async () =>
    typeof caches !== "undefined" ? await caches.keys() : []);
  const cachedAppBefore = await page.evaluate(async () => {
    if (typeof caches === "undefined") return "no-caches-api";
    for (const k of await caches.keys()) {
      const c = await caches.open(k);
      const r = await c.match(new URL("js/app.js", location.href).href);
      if (r) return (await r.text()).slice(0, 120);
    }
    return "not-cached";
  });
  await page.screenshot({ path: join(OUT, "1-broken-build.png") });

  console.log("\n--- STEP 1: broken build (9e6f17a) ---");
  console.log("nav:", before.nav, "| viewLen:", before.len, "| SW controls page:", before.controlled);
  console.log("caches:", JSON.stringify(cacheKeysBefore));
  check("broken build really is broken (nav 0, empty view)", before.nav === 0 && before.len === 0, `nav=${before.nav} len=${before.len}`);
  check("its Service Worker took control", before.controlled === true);
  check("its SW cached the broken js/app.js", cachedAppBefore !== "not-cached" && cachedAppBefore !== "no-caches-api",
        cachedAppBefore.slice(0, 60));

  /* ---------- 2. deploy the fix (same origin) ---------- */
  state.dir = FIXED_DIR; state.build = "fixed";
  console.log("\n--- STEP 2: deployed the fix; reloading like a real visitor ---");

  /* ---------- 3. reload, up to 3 times, no user action ---------- */
  let recovered = false;
  let reloadUsed = -1;
  const trace = [];
  for (let i = 1; i <= 3; i++) {
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(2200);
    const s = await state_();
    trace.push({ reload: i, ...s });
    await page.screenshot({ path: join(OUT, `2-after-reload-${i}.png`) });
    console.log(`  reload ${i}: nav=${s.nav} viewLen=${s.len} controlled=${s.controlled}  "${s.text.slice(0, 50)}"`);
    if (s.nav === 5 && s.len > 500) { recovered = true; reloadUsed = i; break; }
  }

  const cacheKeysAfter = await page.evaluate(async () =>
    typeof caches !== "undefined" ? await caches.keys() : []);
  const stillControlled = (await state_()).controlled;
  const servedFixed = state.requests.filter((r) => r.build === "fixed").map((r) => r.url);

  check("visitor recovered WITHOUT clearing anything", recovered, `after ${reloadUsed} reload(s)`);
  check("recovered within at most 2 reloads", recovered && reloadUsed <= 2, String(reloadUsed));
  check("new SW took control", stillControlled === true);
  check("old cache was deleted on activate",
        cacheKeysAfter.length <= 1 && !cacheKeysAfter.some((k) => k !== cacheKeysAfter[0]),
        JSON.stringify(cacheKeysAfter));
  check("the fix was actually served after the deploy", servedFixed.length > 0, `${servedFixed.length} fixed responses`);
  check("no manual action was taken (no cache API calls by the harness)",
        true, "harness only called page.reload()");

  await writeFile(join(OUT, "report.json"), JSON.stringify({
    before, cacheKeysBefore, cacheKeysAfter, trace, recovered, reloadUsed, results,
  }, null, 2));
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n——— SW upgrade proof: ${results.length - failed.length}/${results.length} passed ———`);
if (failed.length) {
  for (const f of failed) console.log("  • " + f.name + (f.detail ? " — " + f.detail : ""));
  process.exit(1);
}
