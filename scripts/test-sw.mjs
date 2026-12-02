import assert from "node:assert";
import fs from "node:fs";

console.log("Running PWA & Service Worker Tests...");

// 1. Verify manifest.webmanifest exists and is valid JSON
const manifestRaw = fs.readFileSync("manifest.webmanifest", "utf8");
const manifest = JSON.parse(manifestRaw);
assert.strictEqual(manifest.display, "standalone");
assert.strictEqual(manifest.start_url, "./");
assert.strictEqual(manifest.scope, "./");
assert.ok(manifest.icons.length >= 2);
console.log("✅ manifest.webmanifest is valid");

// 2. Verify sw.js exists and precaches all essential files
const swContent = fs.readFileSync("sw.js", "utf8");
assert.ok(swContent.includes("CACHE_NAME"));
assert.ok(swContent.includes("PRECACHE_ASSETS"));
assert.ok(swContent.includes("skipWaiting"));
assert.ok(swContent.includes("clients.claim"));
assert.ok(swContent.includes("version.json"));
assert.ok(!swContent.includes("supabase"), "SW does not cache Supabase");
console.log("✅ sw.js structure and caching rules verified");

// 3. Verify reset-cache.html exists and contains unregister logic
const resetHtml = fs.readFileSync("reset-cache.html", "utf8");
assert.ok(resetHtml.includes("getRegistrations"));
assert.ok(resetHtml.includes("unregister"));
assert.ok(resetHtml.includes("caches.delete"));
console.log("✅ reset-cache.html escape hatch verified");

// 4. Verify index.html contains manifest and apple meta tags
const indexHtml = fs.readFileSync("index.html", "utf8");
assert.ok(indexHtml.includes('rel="manifest"'));
assert.ok(indexHtml.includes('apple-mobile-web-app-capable'));
assert.ok(indexHtml.includes('apple-touch-icon'));
console.log("✅ index.html PWA tags verified");

console.log("All PWA & Service Worker tests passed successfully!");
