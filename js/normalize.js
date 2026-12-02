/* =========================================================================
   normalize.js — canonical normalization and deterministic ID derivation.

   Single source of truth for:
     - English term normalization (store, verify-vocab, builder, CSV parser)
     - Deterministic card ID derivation: stable 32-bit FNV-1a hash formatted as
       "v" + 8 hex chars (prefix "v" matches CSV ID scheme and distinguishes
       from legacy "wXXXX" / "cXXX" while avoiding random "i..." / "q...").
   ========================================================================= */

/**
 * Standardize an English term: trim, lowercase, collapse whitespace, strip
 * directional formatting marks (LRM/RLM).
 */
export function normalize(s) {
  return String(s ?? "")
    .replace(/[\u200e\u200f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Deterministic, platform-independent 32-bit FNV-1a content hash.
 * Produces an 8-character hex string prefixed with 'v' (e.g. "v10bc2abf").
 */
export function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Deterministic card ID for any term.
 */
export function stableWordId(term) {
  const norm = normalize(term);
  return "v" + fnv1aHex(norm);
}
