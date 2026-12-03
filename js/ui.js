/* =========================================================================
   ui.js — tiny DOM helpers, toasts, TTS, modals
   ========================================================================= */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];


export function appendChildren(parent, ...children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    parent.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return parent;
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k === "text") node.textContent = v;
    else if (k === "dataset") Object.assign(node.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ------------------------------------------------------------- toasts */
let toastHost;
export function toast(msg, kind = "") {
  if (!toastHost) {
    toastHost = el("div", { id: "toasts" });
    document.body.append(toastHost);
  }
  const t = el("div", { class: `toast ${kind}` }, msg);
  toastHost.append(t);
  setTimeout(() => { t.style.opacity = "0"; t.style.transform = "translateY(8px)"; t.style.transition = ".25s"; }, 2200);
  setTimeout(() => t.remove(), 2600);
}

/* ---------------------------------------------------------------- tts */
let voicesReady = false;
let cachedVoice = null;

export function pickVoice() {
  if (!("speechSynthesis" in window)) return null;
  const vs = speechSynthesis.getVoices();
  if (!vs.length) return null;
  const en = vs.filter((v) => /^en(-|_|$)/i.test(v.lang));
  const score = (v) => {
    let s = 0;
    if (/en[-_]US/i.test(v.lang)) s += 5;
    if (/en[-_]GB/i.test(v.lang)) s += 3;
    if (/Google|Microsoft (Aria|Jenny|Guy|Zira|David)|Samantha|Alex/i.test(v.name)) s += 4;
    if (v.localService) s += 1;
    return s;
  };
  en.sort((a, b) => score(b) - score(a));
  return en[0] || null;
}

export function initTTS() {
  if (!("speechSynthesis" in window)) return;
  const ready = () => { cachedVoice = pickVoice(); voicesReady = !!cachedVoice; };
  ready();
  speechSynthesis.addEventListener?.("voiceschanged", ready);
}

export function speak(text, { rate = 0.95 } = {}) {
  if (!("speechSynthesis" in window)) { toast("הדפדפן לא תומך בהקראת טקסט", "err"); return; }
  if (!cachedVoice && !voicesReady) cachedVoice = pickVoice();
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/_{2,}/g, "blank"));
    u.lang = (cachedVoice && cachedVoice.lang) || "en-US";
    if (cachedVoice) u.voice = cachedVoice;
    u.rate = rate;
    speechSynthesis.speak(u);
  } catch (e) { console.warn(e); }
}

/* -------------------------------------------------------------- modal */
export function modal({ title, body, actions = [], wide = false }) {
  const back = el("div", { class: "modal-back" });
  const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  const dlg = el("div", { class: "modal", role: "dialog", "aria-modal": "true", style: wide ? "width:min(920px,100%)" : "" },
    el("div", { class: "spread", style: "margin-bottom:12px" },
      el("h2", {}, title),
      el("button", { class: "icbtn", onclick: close, "aria-label": "סגירה" }, "✕")),
    body,
    actions.length ? el("div", { class: "row", style: "margin-top:16px;justify-content:flex-start" },
      actions.map((a) => el("button", { class: `btn ${a.class || ""} ${a.sm ? "sm" : ""}`, onclick: async () => {
        const r = a.onClick ? await a.onClick(close) : null;
        if (r !== false) close();
      } }, a.label))) : null);
  back.append(dlg);
  back.addEventListener("click", (e) => { if (e.target === back) close(); });
  document.body.append(back);
  return { close, back };
}

/* ------------------------------------------------------------ helpers */
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

export function fmtDate(iso, { withYear = false } = {}) {
  if (!iso) return "—";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString("he-IL", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function download(filename, text, mime = "application/json") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function speakButton(text, opts = {}, label = "🔊") {
  return el("button", {
    class: "speak", type: "button", "aria-label": "הקראה באנגלית",
    onclick: (e) => { e.stopPropagation(); speak(text, opts); },
  }, label);
}
