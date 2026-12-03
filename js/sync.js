/* =========================================================================
   sync.js — cross-device sync client.

   DESIGN RULES (all of them exist because of a way this could destroy data):

   1. NO CREDENTIALS IN THE REPO OR THE BUILD.
      The project URL and anon key live only inside the link code the user
      pastes. Nothing here names a project.

   2. THE LINK CODE IS A BEARER SECRET.
      It contains the sync id, which is the only thing protecting the state.
      Treat it like a password. It never goes in a URL that gets shared,
      never in analytics, never in a commit.

   3. MERGE, NEVER OVERWRITE.
      A pull is merged field-by-field into local state. Nothing is replaced
      wholesale, so progress made on another device is never lost.

   4. AN EMPTY DEVICE CAN NEVER WIN.
      The dangerous sequence is: phone has real progress -> user connects the
      desktop first (empty) -> desktop pushes empty -> phone's state is gone.
      Three independent guards prevent it:
        a. the server rejects creating a remote from an empty state,
        b. the server rejects overwriting a non-empty remote with empty state,
        c. the client refuses to push at all when local state is empty/default
           unless the remote is already seeded — and an unseeded empty remote
           is never treated as "newer".

   5. BACK UP BEFORE THE FIRST MERGE.
      The first time we merge remote data into this device we snapshot the
      current localStorage under a timestamped backup key.

   6. OPTIMISTIC CONCURRENCY.
      Every push sends the version it was based on. A mismatch is a conflict,
      not an overwrite: we re-pull, re-merge, and retry.
   ========================================================================= */

const LINK_PREFIX = "amirnet134://link/";
const LS_KEY = "amirnet134:v1:sync";
const FIRST_MERGE_BACKUP = "amirnet134:v1:backup-pre-first-merge";

/* ------------------------------------------------------------- link code */

/**
 * Link code = base64url(JSON {v,u,k,s})
 *   v schema version of the code, u project url, k anon key, s 128-bit sync id
 * 128 bits = 16 random bytes, encoded base32-ish in hex (32 chars) so it fits
 * the server-side `^[A-Za-z0-9_-]{16,64}$` check.
 */
export function parseLinkCode(code) {
  const raw = String(code || "").trim();
  if (!raw) throw new SyncError("קוד הקישור ריק");

  let payload = raw;
  if (raw.startsWith(LINK_PREFIX)) payload = raw.slice(LINK_PREFIX.length);

  let obj;
  try {
    obj = JSON.parse(b64uDecode(payload));
  } catch {
    throw new SyncError("קוד הקישור אינו בפורמט תקין (לא ניתן לפענח)");
  }

  if (!obj || typeof obj !== "object") throw new SyncError("קוד הקישור אינו תקין");
  if (obj.v !== 1) throw new SyncError("גרסת קוד קישור לא נתמכת: " + obj.v);

  const url = String(obj.u || "").replace(/\/+$/, "");
  const key = String(obj.k || "");
  const syncId = String(obj.s || "");

  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    throw new SyncError("כתובת הפרויקט בקוד הקישור אינה תקינה");
  }
  if (!syncId.match(/^[A-Za-z0-9_-]{16,64}$/)) {
    throw new SyncError("מזהה הסנכרון בקוד הקישור אינו תקין");
  }
  if (!key) throw new SyncError("מפתח חסר בקוד הקישור");

  // Never accept a service_role key. This is the one key that bypasses RLS.
  const role = jwtRole(key);
  if (role === "service_role") {
    throw new SyncError("הקוד מכיל service_role — אסור להשתמש במפתח הזה בדפדפן. בקשו קוד קישור עם anon key.");
  }
  if (role && role !== "anon") {
    throw new SyncError("הקוד מכיל מפתח שאינו anon (" + role + ")");
  }

  return { url, key, syncId };
}

export function buildLinkCode({ url, key, syncId }) {
  return LINK_PREFIX + b64uEncode(JSON.stringify({ v: 1, u: url, k: key, s: syncId }));
}

/** Reads the `role` claim without verifying the signature (we only need to
 *  refuse service_role; the server does the real verification). */
export function jwtRole(token) {
  try {
    const part = String(token).split(".")[1];
    if (!part) return null;
    const json = JSON.parse(b64uDecode(part.replace(/-/g, "+").replace(/_/g, "/")));
    return json && json.role ? String(json.role) : null;
  } catch {
    return null;
  }
}

export class SyncError extends Error {
  constructor(message, code) { super(message); this.name = "SyncError"; this.code = code || "SYNC_ERROR"; }
}

/* ---------------------------------------------------------------- helpers */
function b64uEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64uDecode(s) {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b + "=".repeat((4 - (b.length % 4)) % 4);
  const bin = atob(pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/* ------------------------------------------------------------ connection */

export function loadConnection() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (!c || !c.url || !c.key || !c.syncId) return null;
    return c;
  } catch { return null; }
}

export function saveConnection(conn) {
  localStorage.setItem(LS_KEY, JSON.stringify({
    url: conn.url, key: conn.key, syncId: conn.syncId,
    version: conn.version ?? 0, lastSyncAt: conn.lastSyncAt || null,
  }));
}

export function clearConnection() {
  localStorage.removeItem(LS_KEY);
}

/* --------------------------------------------------------------- rpc */

async function rpc(conn, fn, body, { timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${conn.url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: conn.key,
        Authorization: "Bearer " + conn.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }

    if (!res.ok) {
      const msg = (data && (data.message || data.hint || data.error)) || res.statusText;
      if (/conflict|40001/i.test(msg)) throw new SyncError("התנגשות גרסאות — ננסה למזג מחדש", "CONFLICT");
      if (/invalid sync id/i.test(msg)) throw new SyncError("מזהה סנכרון לא תקין", "BAD_ID");
      if (/too large/i.test(msg)) throw new SyncError("הנתונים גדולים מדי לסנכרון", "TOO_LARGE");
      if (/refusing to/i.test(msg)) throw new SyncError("השרת סירב לדרוס נתונים קיימים בקובץ ריק", "REFUSED_EMPTY");
      throw new SyncError("שגיאת סנכרון: " + msg, "HTTP_" + res.status);
    }
    return data;
  } catch (e) {
    if (e.name === "AbortError") throw new SyncError("הסנכרון ארך יותר מדי זמן", "TIMEOUT");
    if (e instanceof SyncError) throw e;
    throw new SyncError("שגיאת רשת: " + (e.message || e), "NETWORK");
  } finally {
    clearTimeout(t);
  }
}

export async function pullRemote(conn, syncId) {
  const rows = await rpc(conn, "amirnet_pull", { p_sync_id: syncId || conn.syncId });
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

export async function pushRemote(conn, { baseVersion, state, syncId }) {
  const rows = await rpc(conn, "amirnet_push", {
    p_sync_id: syncId || conn.syncId,
    p_base_version: baseVersion,
    p_state: state,
  });
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

export async function remoteMeta(conn) {
  const rows = await rpc(conn, "amirnet_meta", { p_sync_id: conn.syncId });
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

/* --------------------------------------------------------------- merge */

/** True when a state carries no learner progress at all. */
export function isEmptyState(state) {
  if (!state || typeof state !== "object") return true;
  const cards = state.cards && typeof state.cards === "object" ? Object.keys(state.cards).length : 0;
  const imported = state.imported && typeof state.imported === "object" ? Object.keys(state.imported).length : 0;
  const exams = state.exams && typeof state.exams === "object" ? Object.keys(state.exams).length : 0;
  const practice = state.practice && typeof state.practice === "object" ? Object.keys(state.practice).length : 0;
  return cards === 0 && imported === 0 && exams === 0 && practice === 0;
}

/**
 * Merge two states. NEITHER side is destroyed.
 *
 * - cards: union by id; the record with the higher `st` wins, and on a tie the
 *   one with the later `lastAt`/`due` wins. That keeps "mastered" from being
 *   knocked back to "unseen" by a device that has not seen the card.
 * - imported: union; local entry wins on conflict (it is user-authored).
 * - stats/exams/practice/plan/flags: union; for numeric counters take the max,
 *   because counters are monotonic and taking a max never loses work.
 * - settings: local wins (device-local preferences), except examDate where a
 *   user-chosen date wins over a default.
 */
export function mergeStates(local, remote) {
  if (!remote) return local;
  if (!local) return remote;

  const out = { ...local };

  // ---- cards ----
  const cards = { ...(remote.cards || {}) };
  for (const [id, l] of Object.entries(local.cards || {})) {
    const r = cards[id];
    if (!r) { cards[id] = l; continue; }
    const ls = l.st || 0, rs = r.st || 0;
    if (ls > rs) cards[id] = l;
    else if (ls < rs) cards[id] = r;
    else cards[id] = (l.lastAt || 0) >= (r.lastAt || 0) ? l : r;
  }
  out.cards = cards;

  // ---- imported words ----
  out.imported = { ...(remote.imported || {}), ...(local.imported || {}) };

  // ---- exam results: union by id, never drop a sitting ----
  out.exams = { ...(remote.exams || {}), ...(local.exams || {}) };

  // ---- practice: union, max counters ----
  const practice = { ...(remote.practice || {}) };
  for (const [k, v] of Object.entries(local.practice || {})) {
    if (typeof v === "number" && typeof practice[k] === "number") practice[k] = Math.max(v, practice[k]);
    else practice[k] = v;
  }
  out.practice = practice;

  // ---- plan flags: union (a completed chunk stays completed) ----
  out.plan = { ...(remote.plan || {}), ...(local.plan || {}) };
  out.flags = { ...(remote.flags || {}), ...(local.flags || {}) };

  // ---- stats ----
  const stats = { ...(remote.stats || {}) };
  for (const [k, v] of Object.entries(local.stats || {})) {
    if (typeof v === "number" && typeof stats[k] === "number") stats[k] = Math.max(v, stats[k]);
    else if (v && typeof v === "object" && !Array.isArray(v)) stats[k] = { ...(stats[k] || {}), ...v };
    else stats[k] = v;
  }
  out.stats = stats;

  // ---- settings: local wins, but a user-chosen exam date beats a default ----
  const rs = remote.settings || {};
  const ls = local.settings || {};
  out.settings = { ...rs, ...ls };
  if (rs.examDateUserSet && !ls.examDateUserSet) {
    out.settings.examDate = rs.examDate;
    out.settings.examDateUserSet = true;
  }

  // keep the higher schema version so nothing is downgraded
  out.version = Math.max(local.version || 0, remote.version || 0);
  return out;
}

/* -------------------------------------------------------------- backup */

export function backupBeforeFirstMerge(localState) {
  try {
    if (localStorage.getItem(FIRST_MERGE_BACKUP)) return false;
    localStorage.setItem(FIRST_MERGE_BACKUP, JSON.stringify(localState));
    return true;
  } catch { return false; }
}

/* --------------------------------------------------------- sync engine */

/**
 * One full sync cycle: pull -> merge -> push (with conflict retry).
 *
 * `guard` is injected so this module stays testable without the store:
 *   { getState(), setState(next), isEmpty(state) }
 */
export async function syncNow(conn, guard, { maxAttempts = 3 } = {}) {
  const localState = guard.getState();
  const localEmpty = isEmptyState(localState);

  let remote = null;
  let version = conn.version || 0;

  try {
    remote = await pullRemote(conn);
  } catch (e) {
    if (e.code === "NETWORK" || e.code === "TIMEOUT") throw e;
    throw e;
  }

  // ---- first connect on this device ----
  if (!remote) {
    // No remote yet. An empty local device must NOT create the remote:
    // if it did, the phone would later merge into a remote that is "seeded"
    // but holds nothing, and the desktop would look authoritative.
    if (localEmpty) {
      throw new SyncError(
        "אין עדיין נתונים בענן, והמכשיר הזה ריק. התחברו קודם במכשיר שיש בו התקדמות (הטלפון).",
        "EMPTY_LOCAL_NO_REMOTE"
      );
    }
    backupBeforeFirstMerge(localState);
    const created = await pushRemote(conn, { baseVersion: 0, state: localState });
    return { action: "created", version: created?.version ?? 1, pushed: true, pulled: false };
  }

  version = remote.version;

  // ---- remote exists: merge, never overwrite ----
  const merged = mergeStates(localState, remote.state);
  const mergedIsEmpty = isEmptyState(merged);

  // Adopt the merged result locally only after backing up.
  backupBeforeFirstMerge(localState);
  guard.setState(merged);

  // If nothing changed, do not bump the version (avoids pointless pushes).
  const changed = JSON.stringify(stableStringify(merged)) !== JSON.stringify(stableStringify(remote.state || {}));

  // Never push emptiness over a seeded remote.
  if (mergedIsEmpty && remote.is_seeded) {
    return { action: "pulled-only", version, pushed: false, pulled: true, refusedEmptyPush: true };
  }
  if (!changed) {
    return { action: "noop", version, pushed: false, pulled: true };
  }

  // Push with conflict retry.
  let base = version;
  let state = merged;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await pushRemote(conn, { baseVersion: base, state });
      return { action: "merged", version: res?.version ?? base + 1, pushed: true, pulled: true };
    } catch (e) {
      if (e.code !== "CONFLICT" || attempt === maxAttempts) throw e;
      // Someone else pushed first: re-pull, re-merge, retry.
      const fresh = await pullRemote(conn);
      if (!fresh) throw e;
      base = fresh.version;
      state = mergeStates(guard.getState(), fresh.state);
      guard.setState(state);
    }
  }
  throw new SyncError("הסנכרון לא הצליח לאחר מספר ניסיונות", "RETRY_EXHAUSTED");
}

/** JSON with sorted keys, so equality checks are order-independent. */
export function stableStringify(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
}
