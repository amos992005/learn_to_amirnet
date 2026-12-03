#!/usr/bin/env node
/**
 * Regression test for the Pages deploy artifact.
 *
 * Why this exists: the deploy job failed for three merges in a row because a
 * `node_modules` *symlink* got committed (`.gitignore` had `node_modules/`,
 * which does not match a symlink). `actions/upload-pages-artifact` runs
 *
 *   tar --dereference --hard-dereference --directory . -cvf artifact.tar .
 *
 * and `--dereference` on a dangling symlink makes tar exit 1, so the upload
 * step failed and nothing ever deployed. Node-only tests never noticed
 * because nothing they did looked at the archive step.
 *
 * This test re-creates that exact tar invocation against the working tree and
 * fails loudly if it cannot. It needs no browser and no network.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let pass = 0;
const failures = [];

function check(name, fn) {
  try {
    const detail = fn();
    pass++;
    console.log(`  ok   ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${e.message}`);
  }
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

const tmp = mkdtempSync(join(tmpdir(), "pages-artifact-"));

console.log("Pages deploy artifact");

check("no tracked symlinks anywhere in the repo", () => {
  const out = git("ls-files", "-s")
    .split("\n")
    .filter(Boolean)
    .filter((line) => line.startsWith("120000 "))
    .map((line) => line.split("\t")[1]);
  if (out.length) {
    throw new Error(
      `tracked symlink(s) ${out.join(", ")} — upload-pages-artifact runs tar ` +
        `with --dereference, which exits 1 on a dangling link. Untrack it and ` +
        `add the bare name (no trailing slash) to .gitignore.`,
    );
  }
  return "0 symlinks";
});

check("node_modules is not tracked", () => {
  const tracked = git("ls-files", "--", "node_modules").trim();
  if (tracked) throw new Error(`still tracked: ${tracked.split("\n")[0]}`);
  return "untracked";
});

check("git actually ignores a node_modules symlink (not just a directory)", () => {
  // `node_modules/` (trailing slash) does NOT match a symlink. Ask git itself
  // rather than grepping the file, so this keeps working if the rule is
  // written differently but correctly.
  const res = spawnSync("git", ["check-ignore", "-q", "--no-index", "node_modules"], { encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(
      "`git check-ignore node_modules` says NOT ignored — a symlink named " +
        "node_modules would be committed again. Use a bare `node_modules` line.",
    );
  }
  return "ignored";
});

check("dev screenshots are untracked so they cannot ship", () => {
  const tracked = git("ls-files", "--", "raw", "artifacts").trim();
  if (tracked) throw new Error(`still tracked: ${tracked.split("\n").length} file(s)`);
  return "not tracked";
});

// Build a pristine copy of exactly what CI checks out: `git archive` of HEAD.
// Using the working tree would be misleading — a developer's local
// node_modules (ignored, untracked) is not present on the runner.
const pristine = mkdtempSync(join(tmpdir(), "pages-checkout-"));
execFileSync("bash", ["-c", `git archive HEAD | tar -x -C ${JSON.stringify(pristine)}`], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const pristineTar = join(tmp, "pristine.tar");

function tarPristine() {
  return spawnSync(
    "tar",
    [
      "--dereference",
      "--hard-dereference",
      "--directory", pristine,
      "-cvf", pristineTar,
      "--exclude=.git",
      "--exclude=.github",
      ".",
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
}

check("pristine checkout survives the exact tar command the action runs", () => {
  const res = tarPristine();
  if (res.status !== 0) {
    const errs = (res.stderr || "").split("\n").filter((l) => l.startsWith("tar:")).slice(0, 5);
    throw new Error(`tar exited ${res.status}\n       ${errs.join("\n       ")}`);
  }
  return `exit 0, ${(res.stdout || "").split("\n").filter(Boolean).length} entries`;
});

check("dev screenshots are not in the artifact", () => {
  const listed = spawnSync("tar", ["-tf", pristineTar], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout || "";
  const leaked = ["raw/", "artifacts/"].filter((d) => listed.split("\n").some((l) => l.startsWith(`./${d}`)));
  if (leaked.length) throw new Error(`shipped: ${leaked.join(", ")}`);
  return "raw/ + artifacts/ absent";
});

check("required Pages files are in the artifact", () => {
  const listed = spawnSync("tar", ["-tf", pristineTar], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout || "";
  const have = new Set(listed.split("\n"));
  const missing = ["./.nojekyll", "./index.html", "./sw.js", "./data/build-info.js"].filter((f) => !have.has(f));
  if (missing.length) throw new Error(`missing from archive: ${missing.join(", ")}`);
  return ".nojekyll, index.html, sw.js, data/build-info.js";
});

rmSync(tmp, { recursive: true, force: true });
rmSync(pristine, { recursive: true, force: true });

console.log(`\n${pass} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
