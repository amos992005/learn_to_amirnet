import assert from "node:assert";
import { defaultState, migrateState, saveSession, getSession, sessionLabel, clearSession, KEY, BACKUP_KEY } from "../js/store.js";
import { stableWordId } from "../js/normalize.js";

// Mock localStorage
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

console.log("Running Task 1b + 3A fixture tests...");

// Fixture 1: Day 2 in progress (frozen day, deterministic ID migration, backup creation)
{
  mem.clear();
  const preMigration = {
    version: 3,
    imported: {
      "banana": { id: "i_old_random_1", en: "banana", he: "בננה" },
    },
    cards: {
      "w0001": { st: 3, reps: 5 },
      "i_old_random_1": { st: 1, reps: 2 },
    },
    path: {
      days: { 1: { done: true }, 2: { s1: true, at: 1700000000 } },
      chunks: { "1:0": true, "1:1": true, "1:2": true, "2:0": true },
      words: { "i_old_random_1": { cc: 1, mc: 0 } },
      cumul: { 2: ["i_old_random_1"] },
      plan: { days: [{ day: 1, ids: ["w0001"] }, { day: 2, ids: ["i_old_random_1"] }] },
    },
  };
  const rawPreMigration = JSON.stringify(preMigration);
  mem.set(KEY, rawPreMigration);

  const migrated = migrateState(JSON.parse(rawPreMigration), rawPreMigration);
  assert.strictEqual(migrated.version, 4, "Schema bumped to 4");
  assert.ok(mem.has(BACKUP_KEY), "Backup copy created before migration");
  assert.strictEqual(mem.get(BACKUP_KEY), rawPreMigration, "Backup copy matches pre-migration state");

  const expectedNewId = stableWordId("banana");
  assert.strictEqual(migrated.imported["banana"].id, expectedNewId, "Imported word got deterministic ID");
  assert.ok(migrated.cards[expectedNewId], "Cards remapped to deterministic ID");
  assert.strictEqual(migrated.cards[expectedNewId].st, 1);
  assert.ok(migrated.path.words[expectedNewId], "Path words remapped to deterministic ID");
  assert.deepStrictEqual(migrated.path.cumul[2], [expectedNewId], "Path cumul remapped");
  assert.deepStrictEqual(migrated.path.plan.days[1].ids, [expectedNewId], "Path plan remapped");

  console.log("✅ Fixture 1 (Day 2 in progress + migration + backup) passed");
}

// Fixture 2: Progress beyond Day 2 (Day 5 started)
{
  mem.clear();
  const preMigrationDay5 = {
    version: 3,
    cards: {},
    imported: {
      "customword": { id: "q_rand_99", en: "customword", he: "תרגום" },
    },
    path: {
      days: {
        1: { done: true },
        2: { done: true },
        3: { done: true },
        4: { done: true },
        5: { s1: true, at: 1700000000 },
      },
      chunks: { "5:0": true },
      words: {},
      cumul: {},
      plan: {
        days: [
          { day: 1, ids: ["w0001"] },
          { day: 2, ids: ["w0002"] },
          { day: 3, ids: ["w0003"] },
          { day: 4, ids: ["w0004"] },
          { day: 5, ids: ["q_rand_99"] },
        ],
      },
    },
  };
  mem.set(KEY, JSON.stringify(preMigrationDay5));

  const migrated = migrateState(preMigrationDay5, JSON.stringify(preMigrationDay5));
  assert.strictEqual(migrated.version, 4);
  assert.ok(migrated.path.days[5].s1, "Day 5 progress preserved");
  const expectedWordId = stableWordId("customword");
  assert.strictEqual(migrated.path.plan.days[4].ids[0], expectedWordId, "Day 5 plan word ID updated");
  console.log("✅ Fixture 2 (Progress beyond Day 2) passed");
}

// Fixture 3: Empty state
{
  mem.clear();
  const def = defaultState();
  assert.strictEqual(def.version, 4, "Default state is schema 4");
  assert.strictEqual(def.session, null, "Default session is null");
  assert.ok(def.settings, "Default settings present");
  console.log("✅ Fixture 3 (Empty state) passed");
}

// Fixture 4: Mid-chunk 2 Question 4 exact reload test
{
  clearSession();
  const sessionData = {
    type: "chunk",
    day: 3,
    idx: 1, // chunk 2 (0-indexed 1)
    phase: "quiz",
    round: 1,
    i: 3, // question 4 (0-indexed 3)
    qIndex: 3,
    total: 10,
    base: [
      { id: "w1", en: "apple", he: "תפוח", options: ["א", "ב", "תפוח", "ד"], ans: 2 },
      { id: "w2", en: "banana", he: "בננה", options: ["בננה", "ב", "ג", "ד"], ans: 0 },
      { id: "w3", en: "cherry", he: "דובדבן", options: ["א", "דובדבן", "ג", "ד"], ans: 1 },
      { id: "w4", en: "date", he: "תמר", options: ["א", "ב", "ג", "תמר"], ans: 3 },
    ],
    queue: [
      { id: "w1", en: "apple", he: "תפוח", options: ["א", "ב", "תפוח", "ד"], ans: 2 },
      { id: "w2", en: "banana", he: "בננה", options: ["בננה", "ב", "ג", "ד"], ans: 0 },
      { id: "w3", en: "cherry", he: "דובדבן", options: ["א", "דובדבן", "ג", "ד"], ans: 1 },
      { id: "w4", en: "date", he: "תמר", options: ["א", "ב", "ג", "תמר"], ans: 3 },
    ],
    solved: ["w1", "w2", "w3"],
    wrongIds: [],
  };

  saveSession(sessionData);
  const loaded = getSession();
  assert.deepStrictEqual(loaded.base, sessionData.base, "Frozen question order matches exactly");
  assert.strictEqual(loaded.i, 3, "Resumed at question 4");
  assert.strictEqual(loaded.round, 1, "Resumed at round 1");
  assert.deepStrictEqual(loaded.solved, ["w1", "w2", "w3"], "Solved answers preserved");

  const label = sessionLabel(loaded);
  assert.strictEqual(label, "יום 3 · שלב 1 · קבוצה 2 · שאלה 4/10", "Session label is precise");
  console.log("✅ Fixture 4 (Mid-chunk 2 Question 4 exact reload) passed: label = " + label);
}

// Fixture 5: Stage 3 Exam Set timer pause / resume
{
  clearSession();
  const examSession = {
    type: "exam",
    day: 1,
    total: 8,
    answers: { 1: 0, 2: 3 },
    remaining: 342,
    running: false, // paused
  };
  saveSession(examSession);
  const loaded = getSession();
  assert.strictEqual(loaded.type, "exam");
  assert.strictEqual(loaded.remaining, 342, "Timer remaining preserved exactly without ticking while away");
  assert.strictEqual(loaded.running, false, "Paused state preserved");
  assert.strictEqual(loaded.answers[2], 3, "Answers preserved");
  const label = sessionLabel(loaded);
  assert.strictEqual(label, "יום 1 · שלב 3 · סט יומי (2/8 נענו)");
  console.log("✅ Fixture 5 (Stage 3 Exam timer & answers resume) passed: label = " + label);
}

console.log("All Task 1b + 3A fixtures passed successfully!");
