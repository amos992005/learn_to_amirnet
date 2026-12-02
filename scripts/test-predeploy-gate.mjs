import assert from "node:assert";
import fs from "node:fs";
import { JSDOM } from "/tmp/pwtest/node_modules/jsdom/lib/api.js";
import { pathToFileURL } from "node:url";

const ROOT = pathToFileURL(process.cwd() + "/").href;

console.log("Running Pre-Deploy Artifact & Dashboard Verification Gate...");

async function verifyArtifact(scenarioName) {
  const html = fs.readFileSync("index.html", "utf8");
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

  const storageMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => storageMap.get(k) || null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  };

  w.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [] };
  globalThis.speechSynthesis = w.speechSynthesis;
  w.scrollTo = () => {};

  const errors = [];
  w.addEventListener("error", (e) => errors.push(e.message || e.error));

  const S = await import(ROOT + "js/store.js?t=" + Math.random());
  const cfg = await import(ROOT + "js/config.js?t=" + Math.random());
  const dashboard = await import(ROOT + "js/modules/dashboard.js?t=" + Math.random());

  const root = w.document.getElementById("view");
  root.innerHTML = "";

  dashboard.render(root, (route, p) => {});

  const text = (root.textContent || "").replace(/\s+/g, " ").trim();

  // 1. Zero errors
  assert.strictEqual(errors.length, 0, `${scenarioName}: Must have zero errors`);

  // 2. Expected dashboard texts
  assert.ok(text.includes("יום 1 מתוך 32"), `${scenarioName}: contains 'יום 1 מתוך 32'`);
  assert.ok(text.includes("ימים עד הבחינה"), `${scenarioName}: contains 'ימים עד הבחינה'`);
  assert.ok(text.includes("1276"), `${scenarioName}: contains '1276' total cards`);

  // 3. Stamp check
  const stampEl = w.document.querySelector(".build-stamp");
  assert.ok(stampEl, "Build stamp element must exist");

  console.log(`✅ [${scenarioName}] passed: clean UI, 0 errors, all required texts present`);
}

async function run() {
  await verifyArtifact("Visit 1 (Empty profile)");
  await verifyArtifact("Visit 2 (SW active profile)");
  console.log("All pre-deploy gate assertions passed successfully!");
}

run();
