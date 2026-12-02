/* =========================================================================
   csv.mjs — small dependency-free RFC-4180 CSV toolkit.

   Handles: quoted fields, escaped quotes (""), commas/tabs/semicolons,
   CRLF/LF/CR line endings, newlines inside quoted fields and a UTF-8 BOM.
   Used by build-quizlet.mjs and verify-vocab.mjs.
   ========================================================================= */

/** Remove a leading UTF-8 BOM if present. */
export function stripBOM(text) {
  return String(text).replace(/^﻿/, "");
}

/** Parse delimited text into an array of rows (arrays of fields). */
export function parseCSV(input, delimiter = ",") {
  const text = stripBOM(input);
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  const pushField = () => { row.push(field); field = ""; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; } // escaped quote
        inQuotes = false; i++; continue;
      }
      field += ch; i++; continue;
    }

    if (ch === '"') { inQuotes = true; i++; continue; }
    if (ch === delimiter) { pushField(); i++; continue; }
    if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      pushRow(); i++; continue;
    }
    if (ch === "\n") { pushRow(); i++; continue; }
    field += ch; i++;
  }

  // Trailing field/row (ignore a completely empty trailing line).
  if (field.length || row.length) pushRow();
  return rows;
}

/** True when every row has the same number of columns (>= 2). */
function rectangular(rows) {
  if (!rows.length) return false;
  const n = rows[0].length;
  return n >= 2 && rows.every((r) => r.length === n);
}

/**
 * Detect the delimiter from a sample. A real parser is run for each candidate;
 * the winner is the one that produces the most consistent 2+ column rows.
 */
export function detectDelimiter(input) {
  const sample = stripBOM(input).slice(0, 16384);
  const candidates = [",", "\t", ";"];
  let best = { delimiter: ",", score: -1, rows: 0, cols: 0 };

  for (const delimiter of candidates) {
    const rows = parseCSV(sample, delimiter).filter((r) => r.some((c) => c.trim() !== ""));
    if (!rows.length) continue;
    const counts = rows.map((r) => r.length);
    const twoCol = counts.filter((n) => n === 2).length;
    const consistent = rectangular(rows) ? rows.length : 0;
    const score = consistent * 100000 + twoCol * 1000 + rows.length;
    if (score > best.score) {
      best = { delimiter, score, rows: rows.length, cols: counts[0] || 0 };
    }
  }
  return best;
}

const HEADER_TERMS = new Set([
  "term", "english", "word", "front", "phrase", "vocabulary", "en",
  "english term", "english word", "question", "prompt",
]);
const HEADER_DEFS = new Set([
  "definition", "hebrew", "meaning", "back", "translation", "he",
  "hebrew definition", "answer", "hebrew translation",
]);

export const normalize = (s) =>
  String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** Heuristic header detection for a 2-column term/definition export. */
export function looksLikeHeader(row) {
  if (!row || row.length < 2) return false;
  const a = normalize(row[0]);
  const b = normalize(row[1]);
  return HEADER_TERMS.has(a) || HEADER_DEFS.has(b);
}

export function delimiterName(d) {
  return d === "\t" ? "TAB" : d === ";" ? "semicolon" : "comma";
}

/** Full format report used by the build and verify scripts. */
export function inspectCSV(input) {
  const raw = String(input);
  const hadBOM = raw.charCodeAt(0) === 0xfeff;
  const text = stripBOM(raw);
  const det = detectDelimiter(text);
  const rows = parseCSV(text, det.delimiter).filter((r) => r.some((c) => c.trim() !== ""));
  const header = looksLikeHeader(rows[0]);
  const dataRows = header ? rows.slice(1) : rows;
  const colCounts = {};
  for (const r of rows) colCounts[r.length] = (colCounts[r.length] || 0) + 1;
  let multiline = 0;
  for (const r of dataRows) for (const c of r) if (/[\r\n]/.test(c)) multiline++;

  return {
    hadBOM,
    delimiter: det.delimiter,
    delimiterName: delimiterName(det.delimiter),
    header,
    rows: dataRows,
    allRows: rows,
    totalRows: rows.length,
    dataRowCount: dataRows.length,
    colCounts,
    multilineFields: multiline,
    emptyRows: 0,
  };
}