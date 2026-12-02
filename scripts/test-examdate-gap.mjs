import assert from "node:assert";
import {
  migrateState,
  PRE_RESET_BACKUP_KEY,
  FRESH_START_MARKER,
  SCHEMA_VERSION,
  defaultState
} from "../js/store.js";

console.log("Running Schema V6 examDate gap migration tests...");

const mem = new Map();
global.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

// 1. Existing phone state: freshStartV2 marker exists, schema version is 5, stored examDate is 2027-01-06 (stale 35 days)
{
  mem.clear();
  mem.set(FRESH_START_MARKER, "1");
  const existingBackup = JSON.stringify({ version: 3, cards: { legacy: true } });
  mem.set(PRE_RESET_BACKUP_KEY, existingBackup);

  const phoneState = {
    version: 5,
    settings: {
      examDate: "2027-01-06", // Produced by stale 35-day default formula
      examDateUserSet: false,
      dailyQuota: 40,
      name: "Amir"
    },
    cards: { "c1": { st: 2 } },
    path: { days: { 1: { s1: true } } }
  };

  const migrated = migrateState(phoneState, JSON.stringify(phoneState));

  // Assertions:
  assert.strictEqual(migrated.version, 6, "Schema bumped to 6");
  assert.strictEqual(migrated.settings.examDate, "2027-01-15", "Stale 2027-01-06 auto-corrected to 2027-01-15");
  assert.strictEqual(migrated.settings.name, "Amir", "User settings preserved");
  assert.deepStrictEqual(migrated.cards, phoneState.cards, "Progress not wiped");
  assert.deepStrictEqual(migrated.path, phoneState.path, "Path progress not wiped");
  assert.strictEqual(mem.get(PRE_RESET_BACKUP_KEY), existingBackup, "Backup key untouched");
  assert.strictEqual(mem.get(FRESH_START_MARKER), "1", "Marker untouched");

  console.log("✅ Case 1: Phone with marker and stale examDate 2027-01-06 updated to 2027-01-15 without resetting progress");
}

// 2. State where user EXPLICITLY set the date: examDateUserSet = true
{
  mem.clear();
  mem.set(FRESH_START_MARKER, "1");
  const userSetState = {
    version: 5,
    settings: {
      examDate: "2027-02-20",
      examDateUserSet: true,
      dailyQuota: 40
    },
    cards: { "c1": { st: 3 } }
  };

  const migrated = migrateState(userSetState, JSON.stringify(userSetState));
  assert.strictEqual(migrated.settings.examDate, "2027-02-20", "User-explicit examDate is preserved");
  assert.strictEqual(migrated.settings.examDateUserSet, true, "examDateUserSet remains true");

  console.log("✅ Case 2: User-explicit examDate preserved intact");
}

console.log("All Schema V6 examDate gap migration tests passed!");
