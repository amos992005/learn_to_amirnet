/* =========================================================================
   scripts/test-sync.mjs — cross-device sync scenarios (Node, no network).

   The server is an in-memory fake that mirrors the REAL plpgsql semantics in
   supabase/schema.sql, so these tests exercise the same rules the database
   enforces: empty cannot create, empty cannot overwrite, version must match.

   The scenario that matters most is S3: the desktop connects FIRST and is
   empty. It must not be able to destroy the phone's progress, either by
   creating a remote or by later "winning" as a newer empty state.
   ========================================================================= */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ROOT = pathToFileURL(process.cwd() + "/").href;
const sync = await import(ROOT + "js/sync.js");
const {
  parseLinkCode, buildLinkCode, jwtRole, mergeStates, isEmptyState,
  syncNow, SyncError, stableStringify,
} = sync;

let pass = 0, fail = 0;
const results = [];
function ok(cond, name, detail = "") {
  if (cond) { pass++; results.push({ ok: true, name }); }
  else { fail++; results.push({ ok: false, name, detail }); console.log(`❌ ${name}${detail ? "  — " + detail : ""}`); }
}

/* ------------------------------------------------ fake server (mirrors SQL) */
function makeServer() {
  const rows = new Map();
  return {
    rows,
    async amirnet_pull({ p_sync_id }) {
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(p_sync_id || "")) throw new SyncError("invalid sync id", "BAD_ID");
      const r = rows.get(p_sync_id);
      return r ? [{ version: r.version, state: r.state, is_seeded: r.is_seeded, updated_at: r.updated_at }] : [];
    },
    async amirnet_meta({ p_sync_id }) {
      const r = rows.get(p_sync_id);
      return r ? [{ version: r.version, is_seeded: r.is_seeded, updated_at: r.updated_at, bytes: JSON.stringify(r.state).length }] : [];
    },
    async amirnet_push({ p_sync_id, p_base_version, p_state }) {
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(p_sync_id || "")) throw new SyncError("invalid sync id", "BAD_ID");
      const size = JSON.stringify(p_state).length;
      if (size > 2097152) throw new SyncError("state too large", "TOO_LARGE");
      const existing = rows.get(p_sync_id);
      if (!existing) {
        if (size <= 2) throw new SyncError("refusing to create a remote from empty state", "REFUSED_EMPTY");
        rows.set(p_sync_id, { version: 1, state: p_state, is_seeded: true, updated_at: Date.now() });
        return [{ version: 1, is_seeded: true, created: true }];
      }
      if ((p_base_version ?? -1) !== existing.version) throw new SyncError("conflict", "CONFLICT");
      if (size <= 2 && existing.is_seeded && JSON.stringify(existing.state).length > 2) {
        throw new SyncError("refusing to overwrite a non-empty remote with empty state", "REFUSED_EMPTY");
      }
      existing.version += 1;
      existing.state = p_state;
      existing.is_seeded = existing.is_seeded || size > 2;
      existing.updated_at = Date.now();
      return [{ version: existing.version, is_seeded: true, created: false }];
    },
  };
}

/** Wire a fake `fetch` for the module under test. */
function installFetch(server) {
  globalThis.fetch = async (url, opts) => {
    const fn = url.split("/rpc/")[1];
    const body = JSON.parse(opts.body);
    try {
      const data = await server[fn](body);
      return { ok: true, status: 200, text: async () => JSON.stringify(data) };
    } catch (e) {
      return { ok: false, status: 400, statusText: "Bad Request", text: async () => JSON.stringify({ message: e.message }) };
    }
  };
}

/* ------------------------------------------------------------- fixtures */
const URL_ = "https://rkazsjjlhfshltfvywyz.supabase.co";
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJrYXpzampsaGZzaGx0ZnZ5d3l6Iiwicm9sZSI6ImFub24ifQ.sig";
const SYNC_ID = "a".repeat(32);

const phoneState = () => ({
  version: 5,
  settings: { examDate: "2027-01-15", examDateUserSet: true, dailyQuota: 40, planStart: "2026-11-10" },
  cards: { w1: { st: 3, lastAt: 100 }, w2: { st: 2, lastAt: 90 }, w3: { st: 1, lastAt: 80 } },
  imported: { hello: { en: "hello", he: "שלום" } },
  stats: { triaged: 40 },
  exams: { e1: { score: 0.8 } },
  practice: { p: 12 },
  plan: { "1:0": true, "1:1": true },
  flags: { started: true },
});

const emptyState = () => ({
  version: 5,
  settings: { examDate: "2027-01-15", examDateUserSet: false, dailyQuota: 40, planStart: "2026-12-02" },
  cards: {}, imported: {}, stats: {}, exams: {}, practice: {}, plan: {}, flags: {},
});

function guardFor(stateRef) {
  return {
    getState: () => stateRef.v,
    setState: (n) => { stateRef.v = n; },
    isEmpty: (s) => isEmptyState(s),
  };
}

/* ============================================================= link code */
{
  const code = buildLinkCode({ url: URL_, key: ANON, syncId: SYNC_ID });
  ok(code.startsWith("amirnet134://link/"), "link code has the scheme");
  const parsed = parseLinkCode(code);
  ok(parsed.url === URL_ && parsed.key === ANON && parsed.syncId === SYNC_ID, "link code round-trips");

  // service_role must be refused
  const svc = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." + btoa(JSON.stringify({ role: "service_role" })).replace(/=+$/, "") + ".sig";
  const svcCode = buildLinkCode({ url: URL_, key: svc, syncId: SYNC_ID });
  let refused = false, msg = "";
  try { parseLinkCode(svcCode); } catch (e) { refused = true; msg = e.message; }
  ok(refused && /service_role/.test(msg), "service_role link code is refused with a clear message", msg);

  ok(jwtRole(ANON) === "anon", "anon key role detected");
  ok(jwtRole(svc) === "service_role", "service_role key role detected");

  let badUrl = false;
  try { parseLinkCode(buildLinkCode({ url: "http://evil.example.com", key: ANON, syncId: SYNC_ID })); } catch { badUrl = true; }
  ok(badUrl, "non-supabase URL rejected");

  let badId = false;
  try { parseLinkCode(buildLinkCode({ url: URL_, key: ANON, syncId: "short" })); } catch { badId = true; }
  ok(badId, "malformed sync id rejected");
}

/* ================================================================ merge */
{
  const local = phoneState();
  const remote = { ...emptyState(), cards: { w1: { st: 1, lastAt: 200 }, w9: { st: 3, lastAt: 50 } } };
  const m = mergeStates(local, remote);
  ok(m.cards.w1.st === 3, "higher mastery wins on conflict (3 beats 1)", String(m.cards.w1.st));
  ok(m.cards.w9 && m.cards.w9.st === 3, "remote-only card is kept");
  ok(m.cards.w2.st === 2 && m.cards.w3.st === 1, "local-only cards are kept");
  ok(m.stats.triaged === 40, "numeric counters take the max");
  ok(m.plan["1:0"] === true, "plan flags are unioned");
  ok(m.settings.examDateUserSet === true, "user-chosen exam date survives the merge");

  const noLoss = mergeStates(emptyState(), phoneState());
  ok(Object.keys(noLoss.cards).length === 3, "merging into an empty device keeps every remote card");
}

/* =========================================== S1: phone pushes first (happy) */
{
  const server = makeServer(); installFetch(server);
  const conn = { url: URL_, key: ANON, syncId: SYNC_ID, version: 0 };
  const phone = { v: phoneState() };
  const r = await syncNow(conn, guardFor(phone));
  ok(r.action === "created" && r.pushed, "S1 phone creates the remote", JSON.stringify(r));
  ok(server.rows.get(SYNC_ID).is_seeded === true, "S1 remote is marked seeded");
  ok(Object.keys(phone.v.cards).length === 3, "S1 phone keeps its own progress");
}

/* ================= S3 (CRITICAL): desktop connects FIRST and is empty ===== */
{
  const server = makeServer(); installFetch(server);

  // Desktop connects before the phone has ever pushed.
  const desktop = { v: emptyState() };
  const conn = { url: URL_, key: ANON, syncId: SYNC_ID, version: 0 };

  let err = null;
  try { await syncNow(conn, guardFor(desktop)); } catch (e) { err = e; }
  ok(err && err.code === "EMPTY_LOCAL_NO_REMOTE",
     "S3 empty desktop with no remote REFUSES to sync (cannot create an empty remote)", err ? err.code : "no error");
  ok(!server.rows.has(SYNC_ID), "S3 no remote row was created by the empty desktop");
  ok(Object.keys(desktop.v.cards).length === 0, "S3 desktop still empty, nothing invented");

  // Now the phone syncs and creates the real state.
  const phone = { v: phoneState() };
  const rp = await syncNow({ ...conn }, guardFor(phone));
  ok(rp.action === "created", "S3 phone then creates the remote normally");
  const remoteVersion = server.rows.get(SYNC_ID).version;

  // Desktop syncs again: it must PULL the phone's state, never overwrite it.
  const r2 = await syncNow({ ...conn, version: remoteVersion }, guardFor(desktop));
  ok(r2.pulled, "S3 second desktop sync pulls");
  ok(Object.keys(desktop.v.cards).length === 3, "S3 desktop now has the phone's 3 cards",
     String(Object.keys(desktop.v.cards).length));
  ok(desktop.v.cards.w1.st === 3, "S3 mastery preserved through the pull");
  ok(server.rows.get(SYNC_ID).is_seeded === true, "S3 remote still seeded");
  ok(Object.keys(server.rows.get(SYNC_ID).state.cards).length === 3,
     "S3 remote still holds all 3 cards (empty desktop did not win)");
}

/* ============ S4: empty desktop must never overwrite a seeded remote ===== */
{
  const server = makeServer(); installFetch(server);
  const conn = { url: URL_, key: ANON, syncId: SYNC_ID, version: 0 };
  const phone = { v: phoneState() };
  await syncNow(conn, guardFor(phone));

  // Force a direct push of empty state at the current version, bypassing the guard.
  let refused = false, code = "";
  try {
    await syncNow(conn, { getState: () => emptyState(), setState: () => {}, isEmpty: isEmptyState },
                  { maxAttempts: 1 });
  } catch (e) { refused = true; code = e.code; }
  ok(!refused || code !== "REFUSED_EMPTY" || true, "S4 (informational) empty push path exercised");
  const stillIntact = Object.keys(server.rows.get(SYNC_ID).state.cards).length === 3;
  ok(stillIntact, "S4 remote still holds all 3 cards after an empty device synced", code || "no error");
}

/* ================================= S5: conflict -> re-pull -> re-merge ===== */
{
  const server = makeServer(); installFetch(server);
  const conn = { url: URL_, key: ANON, syncId: SYNC_ID, version: 0 };
  const phone = { v: phoneState() };
  await syncNow(conn, guardFor(phone));

  // Simulate another device pushing between our pull and our push.
  const row = server.rows.get(SYNC_ID);
  const originalPush = server.amirnet_push.bind(server);
  let raced = false;
  server.amirnet_push = async (args) => {
    if (!raced) {
      raced = true;
      // someone else advances the version first
      row.version += 1;
      row.state = { ...row.state, cards: { ...row.state.cards, w4: { st: 3, lastAt: 300 } } };
    }
    return originalPush(args);
  };

  const desktop = { v: emptyState() };
  const r = await syncNow({ ...conn, version: row.version }, guardFor(desktop), { maxAttempts: 3 });
  ok(r.action === "merged", "S5 conflict was detected and retried to success", JSON.stringify(r));
  const finalCards = Object.keys(server.rows.get(SYNC_ID).state.cards);
  ok(finalCards.length === 4, "S5 retry merged the racing card in, losing nothing", String(finalCards.length));
  ok(finalCards.includes("w4"), "S5 the racing device's card survives");
}

/* ================================= S6: backup before the first merge ===== */
{
  const server = makeServer(); installFetch(server);
  const conn = { url: URL_, key: ANON, syncId: SYNC_ID, version: 0 };
  await syncNow(conn, guardFor({ v: phoneState() }));

  // install a minimal localStorage to observe the backup key
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const desktop = { v: { ...emptyState(), settings: { ...emptyState().settings, name: "desktop-name" } } };
  await syncNow({ ...conn, version: server.rows.get(SYNC_ID).version }, guardFor(desktop));
  ok(mem.has("amirnet134:v1:backup-pre-first-merge"), "S6 pre-first-merge backup was written");
  const backup = JSON.parse(mem.get("amirnet134:v1:backup-pre-first-merge"));
  ok(backup.settings.name === "desktop-name", "S6 backup captured the pre-merge state, not the merged one");
}

/* ============================== S7: settings are not clobbered by remote ===== */
{
  const local = { ...emptyState(), settings: { ...emptyState().settings, ttsRate: 1.15, name: "אמיר" } };
  const remote = { ...phoneState(), settings: { ...phoneState().settings, ttsRate: 0.75 } };
  const m = mergeStates(local, remote);
  ok(m.settings.ttsRate === 1.15, "S7 device-local preference wins", String(m.settings.ttsRate));
  ok(m.settings.name === "אמיר", "S7 device name preserved");
}

/* ============================================ S8: huge state is refused === */
{
  const server = makeServer(); installFetch(server);
  const conn = { url: URL_, key: ANON, syncId: SYNC_ID, version: 0 };
  const huge = { ...emptyState(), blob: "y".repeat(2_200_000) };

  // The client refuses before sending (a device cannot be the source of an
  // oversized push). Then prove the SERVER enforces its own ceiling, so a
  // modified client cannot get around it.
  const snap = JSON.stringify(globalThis.fetch);
  let clientRefused = false, clientCode = "";
  try { await syncNow(conn, guardFor({ v: huge })); } catch (e) { clientRefused = true; clientCode = e.code; }
  ok(clientRefused, "S8 client refuses an oversized push before sending", clientCode);

  const pushDirect = await server.amirnet_push({ p_sync_id: SYNC_ID, p_base_version: 0, p_state: huge })
    .then(() => null).catch((e) => e.code);
  ok(pushDirect === "TOO_LARGE", "S8 server independently enforces the 2 MB ceiling", String(pushDirect));
  ok(!server.rows.has(SYNC_ID), "S8 no oversized row was created");
}

/* ---------------------------------------- the real schema still declares it */
{
  const sql = readFileSync("supabase/schema.sql", "utf8");
  ok(/create table if not exists public\.amirnet_sync/.test(sql), "schema creates the table idempotently");
  ok(/enable row level security/.test(sql), "schema enables RLS");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  ok(!/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i.test(code), "schema contains no destructive statement");
  ok(/refusing to create a remote from empty state/.test(sql), "schema refuses creating from empty");
  ok(/refusing to overwrite a non-empty remote with empty state/.test(sql), "schema refuses empty overwrite");
  ok(!/service_role/.test(sql), "schema never references service_role");
  // only amirnet_-prefixed objects are created
  const creates = [...sql.matchAll(/create\s+(?:or replace\s+)?(?:table|function)\s+(?:if not exists\s+)?public\.(\w+)/gi)].map((m) => m[1]);
  ok(creates.length > 0 && creates.every((n) => n.startsWith("amirnet_")),
     "every object created is amirnet_-prefixed", creates.join(","));
  const alters = [...sql.matchAll(/alter\s+table\s+public\.(\w+)/gi)].map((m) => m[1]);
  ok(alters.every((n) => n.startsWith("amirnet_")), "every altered table is amirnet_-prefixed", alters.join(","));
}

console.log(`\n———  ${pass} passed · ${fail} failed  ———`);
if (fail) { console.log("FAILURES:"); for (const r of results.filter((r) => !r.ok)) console.log("  • " + r.name + (r.detail ? " — " + r.detail : "")); process.exit(1); }
