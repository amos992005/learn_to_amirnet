import assert from "node:assert";
import { stableWordId } from "../js/normalize.js";
import {
  migrateState,
  PRE_RESET_BACKUP_KEY,
  FRESH_START_MARKER,
  SCHEMA_VERSION,
  defaultState,
  safeResetAll,
  restorePreResetBackup,
  hasPreResetBackup,
} from "../js/store.js";

console.log("Running Fresh Start V2 Migration Fixtures...");

// In-memory localStorage mock
const mem = new Map();
global.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

// Fixture A: Old state with progress -> reset gives clean day-1 state, backup exists, marker set
{
  mem.clear();
  const oldState = {
    version: 3,
    imported: { apple: { id: "i123", en: "apple", he: "תפוח" } },
    cards: { i123: { st: 2, reps: 5 } },
    path: {
      days: { 1: { done: true }, 2: { s1: true } },
      chunks: { "1:0": true, "1:1": true, "1:2": true },
      words: { i123: { cc: 3, mc: 1 } },
    },
    settings: { name: "Amir", sound: false },
  };
  const rawOld = JSON.stringify(oldState);

  const migrated = migrateState(oldState, rawOld);

  assert.strictEqual(migrated.version, SCHEMA_VERSION, "Schema bumped to current version");
  assert.ok(mem.has(PRE_RESET_BACKUP_KEY), "Backup copy saved to PRE_RESET_BACKUP_KEY");
  assert.strictEqual(mem.get(PRE_RESET_BACKUP_KEY), rawOld, "Backup content matches pre-reset state");
  assert.strictEqual(mem.get(FRESH_START_MARKER), "1", "Fresh start marker recorded");

  // Clean day-1 state
  assert.deepStrictEqual(migrated.cards, {}, "Cards clean");
  assert.deepStrictEqual(migrated.imported, {}, "Imported clean");
  assert.strictEqual(migrated.session, null, "Session is null");
  assert.strictEqual(migrated.settings.name, "Amir", "Non-progress setting preserved");
  assert.strictEqual(migrated.settings.sound, false, "Sound setting preserved");
  assert.strictEqual(migrated.settings.dailyQuota, 40, "Daily quota is 40");

  console.log("✅ Fixture A (Old state with progress -> clean Day 1 + backup created) passed");
}

// Fixture B: Already-reset state -> no second reset
{
  // FRESH_START_MARKER is now set in mem
  const currentState = {
    version: SCHEMA_VERSION,
    cards: { c001: { st: 3, reps: 1 } },
    settings: { name: "Amir", sound: false, examDate: "2027-01-15", examDateUserSet: false },
    path: { days: { 1: { s1: true } } },
  };
  const rawCurrent = JSON.stringify(currentState);

  const migratedAgain = migrateState(currentState, rawCurrent);
  assert.strictEqual(migratedAgain.version, SCHEMA_VERSION);
  assert.deepStrictEqual(migratedAgain.cards, currentState.cards, "Progress not wiped on subsequent load");
  assert.deepStrictEqual(migratedAgain.path, currentState.path, "Path not wiped on subsequent load");

  console.log("✅ Fixture B (Already-reset state -> preserved without second wipe) passed");
}

// Fixture C: Empty state -> clean start
{
  mem.clear();
  const emptyMigrated = migrateState(null, null);
  assert.strictEqual(emptyMigrated.version, SCHEMA_VERSION);
  assert.strictEqual(emptyMigrated.session, null);
  assert.deepStrictEqual(emptyMigrated.cards, {});

  console.log("✅ Fixture C (Empty state -> clean start) passed");
}

console.log("All Fresh Start migration fixtures passed successfully!");
