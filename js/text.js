/* =========================================================================
   text.js — the ONLY place that turns question text into DOM.

   Rule enforced here: escape first, then (and only then) turn the blank
   marker into styled HTML. Raw "<span>" strings can never reach the screen
   because every non-blank character is escaped before injection.
   ========================================================================= */
import { el } from "./ui.js";

const BLANK_RE = /_{2,}/g;
const BLANK_HTML = '<span class="blank"></span>';
const TAG_RE = /<[^>]*>/g;

/** Escape everything, then paint blanks. Safe for innerHTML. */
export function richText(text) {
  return String(text ?? "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
    .replace(BLANK_RE, BLANK_HTML);
}

/** A <div> whose content is guaranteed-safe rich question text. */
export function richNode(text, attrs = {}) {
  return el("div", { ...attrs, html: richText(text) });
}

/**
 * Plain text for text-to-speech: every tag is stripped and each blank becomes a
 * short audible pause, so the speaker never reads "<span style=...>" aloud.
 */
export function speakable(text) {
  return String(text ?? "")
    .replace(TAG_RE, "")
    .replace(BLANK_RE, " ... ")
    .replace(/\s+/g, " ")
    .trim();
}
