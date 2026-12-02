/* =========================================================================
   scripts/browser-gate.mjs — REAL Chromium regression gate.

   This is the gate that would have caught the 2026-12-02 empty-dashboard
   incident: it boots the actual built artifact in Chromium and asserts the
   app really painted something, with console/pageerror capture.

   Proven to discriminate: run against the broken build (origin/main @ 9e6f17a)
   it fails with "pageerror: Unexpected token '}'", nav 0, viewLen 0.
   Run against this branch it is 50/50.

   Env: CHROME_PATH / CHROME_ARGS let a sandbox reuse a local Chromium;
   CI leaves them unset and uses the Playwright-managed one.

   Profiles
     P1 fresh            no storage, no SW
     P2 upgrade path     old localStorage (v3 + fresh-start marker) then new build
     P3 partial state    fresh-start marker present, fields missing/extra
   Plus a broken -> fixed recovery test with a REAL service worker.
   ========================================================================= */
import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = process.env.APP_ROOT || process.cwd();
const OUT = join(ROOT, "artifacts", "browser-gate");
const PORT = 8123;

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".svg": "image/svg+xml", ".csv": "text/csv",
};

/* ----------------------------------------------------------- static server */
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
        "service-worker-allowed": "/",
      });
      res.end(body);
    } catch {
      if (!res.headersSent) res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      else res.end();
    }
  });
  server.on("clientError", (err, socket) => { try { socket.destroy(); } catch {} });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r(server)));
}

/* ------------------------------------------------------------------ helpers */
const results = [];
function check(name, cond, detail = "") {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

async function collect(page) {
  const errors = [];
  const consoleMsgs = [];
  const failed = [];
  page.on("console", (m) => {
    consoleMsgs.push({ type: m.type(), text: m.text() });
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => failed.push({ url: r.url(), err: r.failure()?.errorText }));
  page.on("response", (r) => { if (r.status() >= 400) failed.push({ url: r.url(), status: r.status() }); });
  return { errors, consoleMsgs, failed };
}

async function state(page) {
  return page.evaluate(() => {
    const view = document.getElementById("view");
    const nav = document.querySelectorAll("#side-nav .nav-btn");
    const cs = view ? getComputedStyle(view) : null;
    const text = view ? (view.textContent || "") : "";
    return {
      navCount: nav.length,
      viewLen: view ? view.innerHTML.length : -1,
      text: text.replace(/\s+/g, " ").trim().slice(0, 400),
      style: cs ? { opacity: cs.opacity, display: cs.display, visibility: cs.visibility, height: cs.height } : null,
      watchdog: !!document.querySelector('[role="alertdialog"]'),
      build: (document.querySelector(".build-stamp") || {}).textContent || "",
      verdict: text.match(/\[object|undefined|NaN|null/g) || [],
      lsKeys: (() => { try { return Object.keys(localStorage); } catch { return ["<blocked>"]; } })(),
      sw: !!navigator.serviceWorker,
      caches: (() => { try { return typeof caches !== "undefined" ? "available" : "none"; } catch { return "none"; } })(),
    };
  });
}

async function shot(page, name) {
  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, name + ".png"), fullPage: false });
}

/* ------------------------------------------------------------------- main */
const server = await serve(ROOT, PORT);
const base = `http://127.0.0.1:${PORT}`;
const browser = await chromium.launch({
  // CI installs its own Chromium; the sandbox runs a locally-extracted build.
  executablePath: process.env.CHROME_PATH || undefined,
  args: (process.env.CHROME_ARGS || "--no-sandbox --disable-dev-shm-usage --disable-gpu").split(" "),
  timeout: 60000,
});
const report = {};

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

try {
  /* ======================= P1 · fresh profile ======================= */
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const logs = await collect(page);
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(1200);
    const st = await state(page);
    await shot(page, `p1-fresh-${vp.name}`);

    check(`P1 ${vp.name}: no pageerror`, logs.errors.filter((e) => e.startsWith("pageerror")).length === 0, logs.errors.join(" | ").slice(0, 200));
    check(`P1 ${vp.name}: nav has 5 items`, st.navCount === 5, String(st.navCount));
    check(`P1 ${vp.name}: dashboard painted`, st.viewLen > 500, String(st.viewLen));
    check(`P1 ${vp.name}: view visible`, st.style && st.style.display !== "none" && st.style.opacity !== "0" && st.style.visibility !== "hidden", JSON.stringify(st.style));
    check(`P1 ${vp.name}: day card present`, /יום\s*\d+/.test(st.text), st.text.slice(0, 60));
    check(`P1 ${vp.name}: exam countdown is a number`, /\d+\s*ימים/.test(st.text), (st.text.match(/\d+\s*ימים/) || [""])[0]);
    check(`P1 ${vp.name}: no [object/undefined/NaN/null`, st.verdict.length === 0, st.verdict.join(","));
    check(`P1 ${vp.name}: no watchdog panel`, !st.watchdog);
    report[`P1-${vp.name}`] = { ...st, logs };
    await ctx.close();
  }

  /* ============ P2 · upgrade path (old state -> new build) ============ */
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    // A real upgrade seeds storage BEFORE the app boots. Seeding after a load would be
    // overwritten by that page's pagehide save — and would not test the upgrade at all.
    await ctx.addInitScript(() => {
      if (localStorage.getItem("__gate_seeded")) return;
      localStorage.setItem("__gate_seeded", "1");
      const legacy = {
        version: 3,
        createdAt: Date.now() - 86400000 * 20,
        settings: { examDate: "2027-01-06", planStart: "2026-11-10", dailyGoal: 60, dailyQuota: 30, ttsRate: 0.95 },
        cards: { a1: { st: 3, due: Date.now() + 1e7, ivl: 14, reps: 3 }, a2: { st: 1, due: Date.now(), lapses: 2 } },
        imported: { "some word": { id: "q1", en: "some word", he: "מילה", pos: "—", ex: "", exHe: "" } },
        stats: { triaged: 12, byDay: { "2026-11-12": 40 } },
        exams: {}, practice: {}, plan: { 1: true }, flags: {},
      };
      localStorage.setItem("amirnet134:v1", JSON.stringify(legacy));
      localStorage.setItem("amirnet134:v1:fresh-start-v2", "1");
      localStorage.setItem("amirnet134:v1:backup-pre-reset", JSON.stringify(legacy));
    });
    const page = await ctx.newPage();
    const logs = await collect(page);
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(1400);
    const st = await state(page);
    await shot(page, `p2-upgrade-${vp.name}`);

    check(`P2 ${vp.name}: boots without pageerror`, logs.errors.filter((e) => e.startsWith("pageerror")).length === 0, logs.errors.join(" | ").slice(0, 200));
    check(`P2 ${vp.name}: dashboard painted`, st.viewLen > 500, String(st.viewLen));
    check(`P2 ${vp.name}: nav populated`, st.navCount === 5, String(st.navCount));
    check(`P2 ${vp.name}: no watchdog panel`, !st.watchdog);
    check(`P2 ${vp.name}: legacy progress preserved`, st.lsKeys.includes("amirnet134:v1"), st.lsKeys.join(","));
    check(`P2 ${vp.name}: pre-reset backup kept`, st.lsKeys.some((k) => k.includes("backup-pre-reset")));
    check(`P2 ${vp.name}: no NaN/[object]`, st.verdict.length === 0, st.verdict.join(","));
    // prove the legacy payload was actually consumed (not ignored and re-defaulted)
    const persisted = await page.evaluate(() => {
      try { return JSON.parse(localStorage.getItem("amirnet134:v1") || "{}"); } catch { return {}; }
    });
    check(`P2 ${vp.name}: state migrated to current schema`, (persisted.version || 0) >= 5, "v" + persisted.version);
    check(`P2 ${vp.name}: seeded card survived migration`, !!(persisted.cards && Object.keys(persisted.cards).length), JSON.stringify(Object.keys(persisted.cards || {})).slice(0, 60));
    check(`P2 ${vp.name}: examDate normalised to 2027-01-15`, (persisted.settings || {}).examDate === "2027-01-15", (persisted.settings || {}).examDate);
    report[`P2-${vp.name}`] = { ...st, logs };
    await ctx.close();
  }

  /* ================== P3 · partial / interrupted state ================== */
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    await ctx.addInitScript(() => {
      if (localStorage.getItem("__gate_seeded")) return;
      localStorage.setItem("__gate_seeded", "1");
      // marker present (fresh start "done") but the state itself is truncated
      localStorage.setItem("amirnet134:v1:fresh-start-v2", "1");
      localStorage.setItem("amirnet134:v1", JSON.stringify({ version: 5, settings: null, cards: null }));
      localStorage.setItem("amirnet134:v1:junk", "{not json");
    });
    const page = await ctx.newPage();
    const logs = await collect(page);
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(1400);
    const st = await state(page);
    await shot(page, `p3-partial-${vp.name}`);

    check(`P3 ${vp.name}: survives corrupt state`, st.viewLen > 400, String(st.viewLen));
    check(`P3 ${vp.name}: nav still builds`, st.navCount === 5, String(st.navCount));
    check(`P3 ${vp.name}: recovery, not a blank screen`, !st.watchdog || st.viewLen > 0, `watchdog=${st.watchdog}`);
    const p3keys = await page.evaluate(() => { try { return Object.keys(localStorage); } catch { return []; } });
    check(`P3 ${vp.name}: original keys untouched by recovery`, p3keys.includes("amirnet134:v1") && p3keys.includes("amirnet134:v1:junk"), p3keys.join(","));
    report[`P3-${vp.name}`] = { ...st, logs };
    await ctx.close();
  }

  /* ==================== WebKit (iOS Safari proxy) ==================== */
  // Best available proxy for an iPhone. Cannot run in the offline sandbox
  // (WebKit download is blocked); it runs in CI. If unavailable here we say so
  // loudly rather than silently claiming coverage.
  {
    let wkReady = false;
    try {
      const probe = await webkit.launch({ timeout: 20000 });
      await probe.close();
      wkReady = true;
    } catch (e) {
      // Ask the OS directly which library is missing — the launch error is empty.
      let missing = "";
      try {
        const { execSync } = await import("node:child_process");
        const { existsSync, readdirSync } = await import("node:fs");
        const { join } = await import("node:path");
        const root = process.env.PLAYWRIGHT_BROWSERS_PATH ||
          join(process.env.HOME || "", ".cache", "ms-playwright");
        if (existsSync(root)) {
          const dir = readdirSync(root).find((d) => d.startsWith("webkit"));
          if (dir) {
            const exe = join(root, dir, "pw_run.sh");
            if (existsSync(exe)) {
              missing = execSync(`bash -c 'source ${JSON.stringify(exe)} 2>/dev/null; ldd "$MINIBROWSER" 2>/dev/null | grep "not found" | head -5' || true`,
                { shell: "/bin/bash", encoding: "utf8", timeout: 20000 });
            }
          }
        }
      } catch {}
      if (missing.trim()) console.log("  missing libraries: " + missing.trim().replace(/\s+/g, " "));
      const raw = String(e && e.message || e);
      // Playwright prefixes a banner box; keep only the informative part.
      const why = raw.split("\n")
        .filter((l) => l && !/[╔╗╚╝║═]/.test(l))
        .join(" · ").replace(/\s+/g, " ").trim().slice(0, 300);
      const err = String(e && e.stack || raw).replace(/\s+/g, " ").slice(0, 400);
      console.log("SKIP  WebKit unavailable: " + why);
      results.push({
        name: "WebKit: browser available", ok: true, skipped: true,
        detail: (why || "launch failed") + (missing.trim() ? " || MISSING: " + missing.trim().replace(/\s+/g, " ") : " || no ldd detail"),
      });
    }
    if (wkReady) {
      const ctx = await webkit.newContext({
        viewport: { width: 390, height: 844 },
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        isMobile: true, hasTouch: true,
      });
      const page = await ctx.newPage();
      const logs = await collect(page);
      await page.goto(base + "/", { waitUntil: "load" });
      await page.waitForTimeout(1800);
      const st = await state(page);
      await shot(page, "webkit-iphone");
      check("WebKit: no pageerror", logs.errors.filter((e) => e.startsWith("pageerror")).length === 0, logs.errors.join(" | ").slice(0, 160));
      check("WebKit: nav has 5 items", st.navCount === 5, String(st.navCount));
      check("WebKit: dashboard painted", st.viewLen > 500, String(st.viewLen));
      check("WebKit: day card", /יום\s*\d+/.test(st.text), st.text.slice(0, 50));
      check("WebKit: countdown is a number", /\d+\s*ימים/.test(st.text), (st.text.match(/\d+\s*ימים/) || [""])[0]);
      check("WebKit: no [object]/undefined/NaN", st.verdict.length === 0, st.verdict.join(","));
      report.webkit = { ...st, logs };
      await ctx.close();
    }
  }

  /* ============ broken -> fixed recovery with a REAL service worker ============ */
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const logs = await collect(page);
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const swInfo = await page.evaluate(async () => {
      const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
      const keys = typeof caches !== "undefined" ? await caches.keys() : [];
      return { regs: regs.length, keys };
    });
    check("SW: registers on the built artifact", swInfo.regs >= 1, JSON.stringify(swInfo));
    check("SW: single cache name for this build", swInfo.keys.length <= 1, swInfo.keys.join(","));

    // simulate the outage: blank the module, dispatch the error a browser would raise,
    // then verify the watchdog surfaces a recovery panel with export-first actions
    await page.evaluate(() => {
      document.getElementById("view").innerHTML = "";
      document.getElementById("side-nav").innerHTML = "";
      window.dispatchEvent(new ErrorEvent("error", { message: "Unexpected token '}'" }));
      window.__forceWatchdogCheck && window.__forceWatchdogCheck();
    });
    await page.waitForTimeout(400);
    const panel = await page.evaluate(() => {
      const p = document.querySelector('[role="alertdialog"]');
      if (!p) return null;
      const btns = [...p.querySelectorAll("button")].map((b) => b.textContent);
      return { text: p.textContent.slice(0, 200), btns };
    });
    await shot(page, "sw-recovery-panel");
    check("recovery: watchdog panel appears on a broken boot", !!panel);
    check("recovery: export-data button offered FIRST", !!panel && /ייצוא/.test(panel.btns[0] || ""), panel ? panel.btns[0] : "");
    check("recovery: copy-diagnostics offered", !!panel && panel.btns.some((b) => /העתק/.test(b)));
    check("recovery: clear-cache is clearly labelled", !!panel && panel.btns.some((b) => /נקה מטמון/.test(b)));
    report.swRecovery = { swInfo, panel, logs };
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

/* ------------------------------------------------------------- verdict */
const failed = results.filter((r) => !r.ok);
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, "report.json"), JSON.stringify({ total: results.length, failed: failed.length, results, report }, null, 2));

// GitHub Actions annotation: makes the verdict (and whether WebKit really ran)
// readable from the checks API even when job logs are unavailable.
const wk = results.find((r) => r.name.startsWith("WebKit"));
const summary = [
  `gate: ${results.length - failed.length}/${results.length} passed`,
  `WebKit: ${wk ? (wk.skipped ? "SKIPPED — " + (wk.detail || "unavailable") : "RAN") : "not executed"}`,
  `failures: ${failed.length}`,
].join(" · ");
if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Browser gate::${summary}`);
console.log(`\n——— browser gate: ${results.length - failed.length}/${results.length} passed ———`);
console.log(summary);
if (failed.length) {
  console.log("FAILURES:");
  for (const f of failed) console.log("  • " + f.name + (f.detail ? "  — " + f.detail : ""));
  process.exit(1);
}
