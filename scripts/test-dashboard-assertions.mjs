import assert from "node:assert";
import { JSDOM } from "/tmp/pwtest/node_modules/jsdom/lib/api.js";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const ROOT = pathToFileURL(process.cwd() + "/").href;

function assertCleanUI(node, label) {
  const content = node.innerHTML || node.textContent || "";
  const badPatterns = ["[object", "undefined", "NaN", "null"];
  for (const p of badPatterns) {
    if (content.includes(p)) {
      throw new Error(`Corrupted UI text found in [${label}]: contains "${p}"`);
    }
  }
}

async function testDashboard(scenarioName, seedStorage, targetDate, customNow) {
  const html = fs.readFileSync("index.html", "utf8");
  const storageMap = new Map();
  if (seedStorage) {
    for (const [k, v] of Object.entries(seedStorage)) {
      storageMap.set(k, typeof v === "string" ? v : JSON.stringify(v));
    }
  }

  const dom = new JSDOM(html, {
    url: "https://amos992005.github.io/learn_to_amirnet/",
    pretendToBeVisual: true
  });

  const w = dom.window;
  globalThis.window = w;
  globalThis.document = w.document;
  globalThis.HTMLElement = w.HTMLElement;
  globalThis.Node = w.Node;
  globalThis.MouseEvent = w.MouseEvent;
  globalThis.Event = w.Event;
  globalThis.HTMLInputElement = w.HTMLInputElement;

  globalThis.localStorage = {
    getItem: (k) => storageMap.get(k) || null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  };

  w.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [] };
  globalThis.speechSynthesis = w.speechSynthesis;
  w.scrollTo = () => {};

  const S = await import(ROOT + "js/store.js?t=" + Math.random());
  const cfg = await import(ROOT + "js/config.js?t=" + Math.random());
  const dashboard = await import(ROOT + "js/modules/dashboard.js?t=" + Math.random());

  const root = w.document.getElementById("view");
  root.innerHTML = "";

  dashboard.render(root, (route, p) => {});

  const text = (root.textContent || "").replace(/\s+/g, " ").trim();

  // 1. UI must not be empty
  assert.ok(root.children.length >= 5, `${scenarioName}: dashboard root has at least 5 main sections`);
  assert.ok(text.length > 500, `${scenarioName}: dashboard content text length is substantial`);

  // 2. Expected texts
  assert.ok(text.includes("יום 1 מתוך 32"), `${scenarioName}: contains 'יום 1 מתוך 32'`);
  assert.ok(text.includes("ימים עד הבחינה"), `${scenarioName}: contains 'ימים עד הבחינה'`);
  assert.ok(text.includes("1276"), `${scenarioName}: contains '1276' cards count in breakdown`);

  // 3. Clean UI assertions
  assertCleanUI(root, scenarioName);

  // 4. Injectable daysUntilExam verification
  const computedDays = cfg.daysUntilExam(targetDate || "2027-01-15", customNow || new Date("2026-12-02T12:00:00Z"));
  assert.strictEqual(computedDays, 44, `${scenarioName}: computed days-left equals exactly 44 days from 2026-12-02 to 2027-01-15`);
  assert.ok(text.includes("44 ימים עד הבחינה") || text.includes("44ימים עד הבחינה"), `${scenarioName}: shows 44 days countdown`);

  console.log(`✅ [${scenarioName}] passed: dashboard rendered clean with expected texts & 44 days remaining`);
}

async function run() {
  console.log("Running comprehensive Dashboard UI & Days-Left tests...");
  await testDashboard("Empty profile first visit", {});
  await testDashboard("Legacy state with old 35-day examDate", {
    "amirnet134:v1": {
      version: 3,
      settings: { examDate: "2027-01-06", dailyQuota: 30 },
      cards: { "c1": { st: 2 } }
    }
  });
  await testDashboard("Post Fresh Start state", {
    "amirnet134:v1": {
      version: 5,
      settings: { examDate: "2027-01-15", dailyQuota: 40 },
      cards: {}
    },
    "amirnet134:v1:fresh-start-v2": "1",
    "amirnet134:v1:backup-pre-reset": "{}"
  });
  await testDashboard("Mid-session state", {
    "amirnet134:v1": {
      version: 5,
      session: { type: "chunk", day: 1, idx: 0 },
      settings: { examDate: "2027-01-15", dailyQuota: 40 }
    },
    "amirnet134:v1:fresh-start-v2": "1"
  });

  // Verify custom date injection
  const cfg = await import(ROOT + "js/config.js");
  assert.strictEqual(cfg.daysUntilExam("2027-01-15", new Date("2026-12-02")), 44);
  assert.strictEqual(cfg.daysUntilExam("2027-01-15", new Date("2027-01-14")), 1);
  assert.strictEqual(cfg.daysUntilExam("2027-01-15", new Date("2027-01-15")), 0);
  assert.strictEqual(cfg.daysUntilExam("2027-01-15", new Date("2027-01-16")), 0);
  console.log("✅ Injectable daysUntilExam logic verified across multiple dates");
}

run();
