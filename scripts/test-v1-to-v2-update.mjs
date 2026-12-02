import assert from "node:assert";
import {
  migrateState,
  PRE_RESET_BACKUP_KEY,
  FRESH_START_MARKER,
  SCHEMA_VERSION,
  defaultState
} from "../js/store.js";

console.log("Running V1 -> V2 Update, Backup Integrity & Non-Reset Tests...");

// Memory storage
const mem = new Map();
global.localStorage = {
  getItem: (k) => mem.get(k) || null,
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

// 1. Initial State before Fresh Start (V1)
const legacyV1State = {
  version: 3,
  settings: {
    examDate: "2027-01-06",
    name: "Amir",
    sound: false,
    dailyQuota: 30
  },
  cards: { "legacy_c1": { st: 2, reps: 4 } },
  path: {
    days: { 1: { done: true } },
    chunks: { "1:0": true }
  }
};
const rawV1 = JSON.stringify(legacyV1State);

// Run migration on first load (Fresh Start trigger)
const migratedV2 = migrateState(legacyV1State, rawV1);

// Assert backup exists and marker is set
assert.strictEqual(mem.get(FRESH_START_MARKER), "1", "FRESH_START_MARKER must be set to '1'");
assert.ok(mem.has(PRE_RESET_BACKUP_KEY), "PRE_RESET_BACKUP_KEY must be created");
assert.strictEqual(mem.get(PRE_RESET_BACKUP_KEY), rawV1, "Backup must hold the exact legacy state payload");
assert.strictEqual(migratedV2.version, SCHEMA_VERSION, "Schema bumped to 5");
assert.strictEqual(migratedV2.settings.examDate, "2027-01-15", "Exam date reset to 2027-01-15");
assert.strictEqual(migratedV2.settings.dailyQuota, 40, "Daily quota reset to 40");
assert.strictEqual(migratedV2.settings.name, "Amir", "User name preserved");
assert.strictEqual(migratedV2.settings.sound, false, "Sound preference preserved");
assert.deepStrictEqual(migratedV2.cards, {}, "Cards reset clean");

console.log("✅ Step 1: V1 -> V2 Fresh Start successfully reset state, saved backup, and set marker");

// 2. User makes new progress in V2
migratedV2.cards["new_c1"] = { st: 3, reps: 1 };
migratedV2.path = { days: { 1: { s1: true } }, chunks: { "1:0": true } };
migratedV2.settings.examDate = "2027-02-01"; // User explicitly changed exam date AFTER reset

const rawV2WithProgress = JSON.stringify(migratedV2);
mem.set("amirnet134:v1", rawV2WithProgress);

// 3. App updates to future version (or page reloads / service worker updates)
// When migrateState runs again on subsequent visits:
const backupBefore = mem.get(PRE_RESET_BACKUP_KEY);
const markerBefore = mem.get(FRESH_START_MARKER);

const reloadedState = migrateState(migratedV2, rawV2WithProgress);

// Verification:
// A) Fresh Start DOES NOT run again
assert.strictEqual(mem.get(FRESH_START_MARKER), markerBefore, "Marker unchanged");
assert.strictEqual(mem.get(PRE_RESET_BACKUP_KEY), backupBefore, "Backup key NEVER overwritten or touched");
assert.strictEqual(reloadedState.cards["new_c1"].st, 3, "New cards progress preserved intact");
assert.deepStrictEqual(reloadedState.path, migratedV2.path, "Path progress preserved intact");
assert.strictEqual(reloadedState.settings.examDate, "2027-02-01", "User-customized exam date preserved intact");

console.log("✅ Step 2: Future reload/update NEVER re-runs Fresh Start and NEVER touches backup key");

console.log("All V1 -> V2 Update tests passed successfully!");
