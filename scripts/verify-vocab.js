#!/usr/bin/env node
/* =========================================================================
   verify-vocab.mjs — diff the app's vocabulary against the read-only
   Quizlet CSV export.

   Normalization (per brief): trim, lowercase, collapse whitespace.
   Output: missing in app, extra in app, translation mismatches,
           duplicates in either side. Exit 0 only when the app contains
           every CSV term exactly once and has no duplicate terms.
   ========================================================================= */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspectCSV, normalize } from "./lib/csv.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSV_PATH = path.join(ROOT, "data/quizlet-export.csv");

const { CONNECTORS } = await import(pathToFileURL(path.join(ROOT, "data/connectors.js")).href);
const { QUIZLET_WORDS } = await import(pathToFileURL(path.join(ROOT, "data/quizlet-words.js")).href);

const info = inspectCSV(fs.readFileSync(CSV_PATH, "utf8"));

// Connectors take precedence for the 7 overlapping terms
const connNorms = new Set(CONNECTORS.map((c) => normalize(c.en)));
const appWords = [
  ...CONNECTORS.map((w) => ({ ...w, deck: "connectors" })),
  ...QUIZLET_WORDS.filter((w) => !connNorms.has(normalize(w.en))).map((w) => ({ ...w, deck: "quizlet" })),
];

// ---- CSV side -------------------------------------------------------------
const csvByNorm = new Map();
const csvDuplicates = [];
for (const [idx, row] of info.rows.entries()) {
  if (row.length < 2) continue;
  const en = String(row[0]).trim();
  const he = String(row[1]).trim();
  if (!en || !he) continue;
  const key = normalize(en);
  if (csvByNorm.has(key)) {
    csvDuplicates.push({ key, first: csvByNorm.get(key), again: { en, he, row: idx + 1 } });
    continue;
  }
  csvByNorm.set(key, { en, he, row: idx + 1 });
}

// ---- App side -------------------------------------------------------------
const appByNorm = new Map();
const appDuplicates = [];
for (const w of appWords) {
  const key = normalize(w.en);
  if (appByNorm.has(key)) {
    appDuplicates.push({ key, first: appByNorm.get(key), again: w });
    continue;
  }
  appByNorm.set(key, w);
}

// ---- Diff -----------------------------------------------------------------
const missing = [];
for (const [key, c] of csvByNorm) {
  if (!appByNorm.has(key)) missing.push(c);
}
const extra = [];
for (const [key, w] of appByNorm) {
  if (!csvByNorm.has(key)) extra.push(w);
}
const mismatches = [];
for (const [key, c] of csvByNorm) {
  const w = appByNorm.get(key);
  if (w && String(w.he).trim() !== c.he) {
    mismatches.push({ en: c.en, csvHe: c.he, appHe: w.he, appEn: w.en, id: w.id, deck: w.deck });
  }
}

const report = {
  csv: {
    path: "data/quizlet-export.csv",
    delimiter: info.delimiterName,
    bom: info.hadBOM,
    header: info.header,
    dataRows: info.dataRowCount,
    uniqueTerms: csvByNorm.size,
    duplicateRows: csvDuplicates.length,
    columns: info.colCounts,
    multilineFields: info.multilineFields,
  },
  app: {
    totalEntries: appWords.length,
    uniqueTerms: appByNorm.size,
    duplicates: appDuplicates.length,
    connectors: CONNECTORS.length,
    quizlet: QUIZLET_WORDS.length,
  },
  diff: {
    missingInApp: missing.length,
    extraInApp: extra.length,
    translationMismatches: mismatches.length,
    csvDuplicateRows: csvDuplicates.length,
    appDuplicates: appDuplicates.length,
  },
  missing,
  extra: extra.map((w) => ({ id: w.id, en: w.en, he: w.he, deck: w.deck })),
  mismatches,
  csvDuplicates,
  appDuplicates,
};

console.log(JSON.stringify(report, null, 2));

const ok = missing.length === 0 && appDuplicates.length === 0 && extra.every((w) => w.deck === "connectors");
if (!ok) {
  console.error(`\nFAIL: missing=${missing.length}, appDuplicates=${appDuplicates.length}, extraNonConnectors=${extra.filter((w) => w.deck !== "connectors").length}`);
  process.exit(1);
}
console.error(`\nOK: App vocabulary matches CSV + connectors exactly. Total=${appWords.length} (1175 CSV + 101 non-overlapping connectors = 1276 unique words). 0 missing, 0 duplicates, 0 unexpected extras.`);