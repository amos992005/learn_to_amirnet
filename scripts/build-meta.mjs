import fs from "node:fs";
import { execSync } from "node:child_process";

// 1. Get commit SHA and UTC timestamps
let commit = "dev";
try {
  commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
} catch (e) {
  if (process.env.GITHUB_SHA) commit = process.env.GITHUB_SHA.slice(0, 7);
}

const buildDate = new Date().toISOString();
const version = commit;

console.log(`Building build artifacts for commit ${commit} at ${buildDate}...`);

// 2. Generate data/version.json
const versionData = {
  version,
  commit,
  buildDate
};
fs.writeFileSync("data/version.json", JSON.stringify(versionData, null, 2) + "\n");
console.log("✅ Generated data/version.json");

// 3. Generate data/build-info.js
const buildInfoContent = `/* Auto-generated during build — do not edit */
export const BUILD_INFO = ${JSON.stringify(versionData, null, 2)};
`;
fs.writeFileSync("data/build-info.js", buildInfoContent);
console.log("✅ Generated data/build-info.js");

// 4. Update sw.js with BUILD_ID
const swTemplate = fs.readFileSync("sw.js", "utf8");
// Replace BUILD_ID placeholder or existing ID
const updatedSw = swTemplate.replace(
  /const BUILD_ID = [^;]+;/,
  `const BUILD_ID = ${JSON.stringify(commit)};`
);
fs.writeFileSync("sw.js", updatedSw);
console.log("✅ Injected BUILD_ID into sw.js");

// 5. Update index.html build stamp
const indexTemplate = fs.readFileSync("index.html", "utf8");
const dateOnly = buildDate.slice(0, 10);
const updatedIndex = indexTemplate.replace(
  /גרסה [a-f0-9]+ · \d{4}-\d{2}-\d{2}/g,
  `גרסה ${commit} · ${dateOnly}`
);
fs.writeFileSync("index.html", updatedIndex);
console.log("✅ Injected build stamp into index.html");
