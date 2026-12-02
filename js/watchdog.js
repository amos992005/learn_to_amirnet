/* =========================================================================
   watchdog.js — boot health check that survives a broken module graph.

   WHY THIS IS A CLASSIC SCRIPT, NOT A MODULE:
   The 2026-12-02 outage was a *SyntaxError* in js/app.js. A module that fails
   to parse never executes a single line — so no try/catch inside the app, and
   no module-based error boundary, can possibly catch it. The only thing that
   can observe that failure is a classic (non-module) script that runs first.

   It therefore:
     1. registers window.onerror / unhandledrejection before any module loads,
     2. waits for a boot deadline,
     3. asserts the nav and main content actually exist,
     4. renders a recovery panel (export data FIRST, clear cache LAST).
   ========================================================================= */
(function () {
  "use strict";

  var BOOT_DEADLINE_MS = 6000;   // how long a healthy boot may take
  var problems = [];
  var shown = false;
  var booted = false;

  function stamp() {
    var el = document.querySelector(".build-stamp");
    return (el && el.textContent.replace(/^.*?גרסה\s*/, "").trim()) || "unknown";
  }

  function record(kind, detail) {
    problems.push({ kind: kind, detail: String(detail || "").slice(0, 1200), at: new Date().toISOString() });
    if (problems.length > 12) problems.shift();
  }

  /* ---- 1. catch everything, including module parse failures ---- */
  window.addEventListener("error", function (e) {
    // resource (script/link) load failures arrive here with no e.error
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) {
      record("resource", (e.target.src || e.target.href));
      return;
    }
    var where = e && e.filename ? " @ " + e.filename + ":" + e.lineno + ":" + e.colno : "";
    record("error", (e && (e.message || (e.error && e.error.message))) + where);
  }, true);

  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    record("unhandledrejection", (r && (r.stack || r.message)) || r);
  });

  /* ---- 2. let the app tell us it is alive ---- */
  window.__amirnetAlive = function () { booted = true; };

  /* ---- 3. the health check ---- */
  function health() {
    var nav = document.querySelectorAll("#side-nav .nav-btn");
    var view = document.getElementById("view");
    var text = view ? (view.textContent || "").replace(/\s+/g, " ").trim() : "";
    return {
      navCount: nav.length,
      viewLen: view ? view.innerHTML.length : -1,
      hasContent: text.length > 40,
      hasShell: !!document.querySelector(".shell"),
    };
  }

  function isHealthy(h) {
    return h.hasShell && h.navCount > 0 && h.hasContent;
  }

  function check() {
    if (shown) return;
    var h = health();
    if (booted && isHealthy(h)) return;
    if (!problems.length && isHealthy(h)) return;
    show({
      title: h.navCount === 0 && !h.hasContent
        ? "האפליקציה לא הצליחה לעלות"
        : "האפליקציה עלתה חלקית",
      health: h,
    });
  }

  /* ---- 4. the recovery panel ---- */
  function show(opts) {
    if (shown) return;
    shown = true;
    var h = opts.health || health();
    var diag = {
      build: stamp(),
      url: location.href,
      title: opts.title,
      health: h,
      userAgent: navigator.userAgent,
      problems: problems,
      localStorageKeys: (function () {
        try { return Object.keys(localStorage).map(function (k) {
          return { key: k, bytes: (localStorage.getItem(k) || "").length };
        }); } catch (e) { return ["<unavailable>"]; }
      })(),
      serviceWorkers: "see console",
      at: new Date().toISOString(),
    };

    var back = document.createElement("div");
    back.setAttribute("role", "alertdialog");
    back.setAttribute("aria-modal", "true");
    back.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(4,8,18,.94);" +
      "padding:18px;overflow:auto;direction:rtl;font-family:Assistant,system-ui,sans-serif;color:#eaf0ff";

    var box = document.createElement("div");
    box.style.cssText = "max-width:720px;margin:24px auto;background:#151f3d;border:2px solid #ef4444;" +
      "border-radius:16px;padding:22px;box-shadow:0 30px 80px rgba(0,0,0,.6)";

    function h2(t) { var n = document.createElement("div"); n.textContent = t; n.style.cssText = "font-weight:800;font-size:19px;margin:0 0 8px"; return n; }
    function p(t, style) { var n = document.createElement("div"); n.textContent = t; n.style.cssText = "font-size:13px;line-height:1.7;color:#9aa8cc;margin:0 0 14px;" + (style || ""); return n; }
    function btn(label, style, fn) {
      var b = document.createElement("button");
      b.textContent = label;
      b.style.cssText = "padding:10px 16px;border-radius:11px;font-weight:700;font-size:13.5px;cursor:pointer;border:1px solid #33406e;background:#1b2750;color:#eaf0ff;margin:0 0 8px 8px;" + (style || "");
      b.onclick = fn;
      return b;
    }

    var rows = document.createElement("div");
    rows.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px";
    rows.appendChild((function () {
      var s = document.createElement("span");
      s.textContent = "גרסה " + diag.build;
      s.style.cssText = "font-size:12px;background:#1b2750;border:1px solid #33406e;border-radius:99px;padding:4px 11px";
      return s;
    })());

    var pre = document.createElement("pre");
    pre.textContent = JSON.stringify(diag, null, 1);
    pre.style.cssText = "background:#09050d;border:1px solid #3b111a;color:#fca5a5;padding:12px;" +
      "border-radius:8px;font-size:11.5px;overflow:auto;max-height:190px;direction:ltr;text-align:left;margin:0 0 16px";

    // Order matters: get the learner's data OUT first, destructive actions last.
    var actions = document.createElement("div");
    actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0";

    actions.appendChild(btn("⬇ ייצוא הנתונים שלי (JSON)", "background:#16a34a;border-color:#16a34a;color:#04210f;font-weight:800", function () {
      var payload = {};
      try {
        Object.keys(localStorage).forEach(function (k) {
          if (k.indexOf("amirnet134") === 0) payload[k] = localStorage.getItem(k);
        });
      } catch (e) {}
      var blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), build: diag.build, keys: payload }, null, 1)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "amirnet134-rescue-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a); a.click(); a.remove();
    }));

    actions.appendChild(btn("📋 העתק אבחון", "", function () {
      var t = JSON.stringify(diag, null, 1);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t);
      else { window.prompt("העתק את האבחון:", t); }
    }));

    actions.appendChild(btn("🔄 רענון רגיל", "", function () {
      location.reload();
    }));

    // Destructive: clearly labelled and separated visually.
    var sep = document.createElement("div");
    sep.style.cssText = "border-top:1px solid #33406e;margin:12px 0;padding-top:12px";
    sep.appendChild(p("רק אם הייצוא נשמר אצלכם — ניקוי מטמון יוריד את קובצי האפליקציה הישנים מהדפדפן. הנתונים ב-localStorage נשמרים.", "color:#6b7aa5"));
    sep.appendChild(btn("🧹 נקה מטמון ורענן (הנתונים נשמרים)", "background:#3f1d1d;border-color:#7f1d1d;color:#ffc4c4", async function () {
      try {
        if ("serviceWorker" in navigator) {
          var regs = await navigator.serviceWorker.getRegistrations();
          for (var i = 0; i < regs.length; i++) await regs[i].unregister();
        }
        if ("caches" in window) {
          var keys = await caches.keys();
          for (var j = 0; j < keys.length; j++) await caches.delete(keys[j]);
        }
      } catch (e) {}
      location.replace(location.pathname + "?nocache=" + Date.now());
    }));

    box.appendChild(h2("⚠️ " + opts.title));
    box.appendChild(p("הנתונים שלכם שמורים בדפדפן. לפניכם אבחון ופעולות התאוששות — הייצוא ראשון, הניקוי אחרון.", "color:#fca5a5"));
    box.appendChild(rows);
    box.appendChild(pre);
    box.appendChild(actions);
    box.appendChild(sep);
    back.appendChild(box);

    // keep the shell visible underneath for screenshots/proof
    document.body.appendChild(back);
    console.error("[watchdog] boot health check failed", diag);
  }

  /* ---- 5. schedule the deadline ---- */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { setTimeout(check, BOOT_DEADLINE_MS); });
  } else {
    setTimeout(check, BOOT_DEADLINE_MS);
  }

  // expose for CI assertions and for the boot deadline
  window.__amirnetHealth = health;
  window.__forceWatchdogCheck = check;
  window.__watchdogDiagnostics = function () { return { problems: problems, health: health(), build: stamp() }; };
})();
