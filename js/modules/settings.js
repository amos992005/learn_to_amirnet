import { BUILD_STAMP } from "../config.js";
/* =========================================================================
   Settings · backup · cross-device sync · plan
   ========================================================================= */
import * as S from "../store.js";
import * as SYNC from "../sync.js";
import { el, toast, modal, download, fmtDate } from "../ui.js";

export function render(root, go) {
  const st = S.getState();
  const s = st.settings;

  root.append(
    el("h1", { style: "margin:0 0 4px" }, "גיבוי וסנכרון"),
    el("p", { class: "muted small", style: "margin:0 0 18px" },
      "כל ההתקדמות נשמרת אוטומטית במכשיר הזה (localStorage). העבירו בין מחשב לנייד בקוד או בקובץ."),

    /* ---- sync ---- */
    el("div", { class: "grid g2" },
      el("div", { class: "card" },
        el("h2", { class: "sec" }, "🔗 קוד סנכרון (העתק-הדבק)"),
        el("p", { class: "small dim", style: "margin:0 0 10px" }, "מעתיקים את הקוד במחשב ומדביקים בטלפון — הכל עובר."),
        el("div", { class: "field" },
          el("label", {}, "הקוד שלך"),
          (() => {
            const ta = el("textarea", { class: "inp", readonly: true, style: "min-height:90px;font-size:10px" });
            ta.value = S.exportCode();
            return ta;
          })()),
        el("div", { class: "row" },
          el("button", { class: "btn sm primary", onclick: async () => {
            try { await navigator.clipboard.writeText(S.exportCode()); toast("הקוד הועתק", "ok"); }
            catch { toast("לא ניתן להעתיק אוטומטית — סמנו והעתיקו ידנית", "err"); }
          } }, "📋 העתק קוד"),
          el("button", { class: "btn sm", onclick: () => pasteCodeModal() }, "📥 הדבק קוד")),
        el("p", { class: "tiny dim", style: "margin-top:8px" },
          `כרטיסים: ${Object.keys(st.cards).length} · מיובאים: ${Object.keys(st.imported).length} · מבחנים שהושלמו: ${Object.keys(st.exams).length}`)),
      el("div", { class: "card", id: "card-cross-device-sync" },
        el("h2", { class: "sec" }, "📱 סנכרון בין מכשירים"),
        (() => {
          const body = el("div", {});
          const conn = SYNC.loadConnection();

          const statusChip = (text, kind) => el("span", {
            style: "display:inline-block;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;" +
              (kind === "ok" ? "background:rgba(34,197,94,.15);color:#4ade80;border:1px solid rgba(34,197,94,.4)"
               : kind === "err" ? "background:rgba(239,68,68,.15);color:#f87171;border:1px solid rgba(239,68,68,.4)"
               : "background:rgba(148,163,184,.15);color:#94a3b8;border:1px solid rgba(148,163,184,.35)")
          }, text);

          // Re-renders ONLY this card (not the whole route), so an inline
          // connect/disconnect never disturbs the rest of the settings page.
          const renderRouteLocal = () => {
            const c = SYNC.loadConnection();
            if (c) renderConnected(c); else renderDisconnected();
          };

          // ---------- not connected ----------
          const renderDisconnected = () => {
            body.innerHTML = "";
            const ta = el("textarea", {
              class: "inp", placeholder: "הדביקו כאן את קוד הקישור (amirnet134://link/…)",
              style: "min-height:80px;font-size:11px;direction:ltr;text-align:left",
            });
            body.append(
              el("p", { class: "small dim", style: "margin:0 0 10px" },
                "קוד הקישור מכיל את כתובת הפרויקט, מפתח anon ומזהה סנכרון אקראי. ",
                el("b", {}, "התייחסו אליו כמו לסיסמה"), " — אל תדביקו אותו במקום ציבורי."),
              ta,
              el("div", { class: "row", style: "margin-top:8px" },
                el("button", { class: "btn sm primary", onclick: async () => {
                  try {
                    const parsed = SYNC.parseLinkCode(ta.value);
                    SYNC.saveConnection({ ...parsed, version: 0 });
                    toast("התחברנו — מסנכרן…", "ok");
                    renderRouteLocal();
                  } catch (e) {
                    toast(e.message || "קוד קישור לא תקין", "err");
                  }
                } }, "🔌 התחבר"))
            );
          };

          // ---------- connected ----------
          const renderConnected = (c) => {
            body.innerHTML = "";
            const linkCode = SYNC.buildLinkCode({ url: c.url, key: c.key, syncId: c.syncId });
            body.append(
              el("div", { style: "margin-bottom:10px" }, statusChip("מחובר", "ok")),
              el("p", { class: "small dim", style: "margin:0 0 10px" },
                c.lastSyncAt ? "סונכרן לאחרונה: " + new Date(c.lastSyncAt).toLocaleString("he-IL") : "טרם סונכרן במכשיר הזה",
                " · גרסה בענן: ", el("b", {}, String(c.version || 0))),
              el("div", { class: "row", style: "flex-wrap:wrap;gap:8px" },
                el("button", { class: "btn sm primary", onclick: async (ev) => {
                  const btn = ev.target;
                  btn.disabled = true;
                  btn.textContent = "מסנכרן…";
                  try {
                    const res = await SYNC.syncNow(SYNC.loadConnection(), {
                      getState: S.getState, setState: S.replaceState, isEmpty: SYNC.isEmptyState,
                    });
                    const cur = SYNC.loadConnection();
                    SYNC.saveConnection({ ...cur, version: res.version, lastSyncAt: Date.now() });
                    toast(res.pushed ? `סונכרן (גרסה ${res.version})` : `נמשך מהענן (גרסה ${res.version})`, "ok");
                    renderRouteLocal();
                  } catch (e) {
                    toast(e.message || "הסנכרון נכשל", "err");
                    btn.disabled = false;
                    btn.textContent = "🔄 סנכרן עכשיו";
                  }
                } }, "🔄 סנכרן עכשיו"),
                el("button", { class: "btn sm", onclick: async () => {
                  try { await navigator.clipboard.writeText(linkCode); toast("קוד הקישור הועתק — הוסיפו מכשיר נוסף", "ok"); }
                  catch { toast("לא ניתן להעתיק — פתחו את הקוד ושמרו אותו", "err"); }
                } }, "📋 העתק קוד קישור"),
                el("button", { class: "btn sm", onclick: () => {
                  // export JSON stays available even when sync is misbehaving
                  download("amirnet134-" + new Date().toISOString().slice(0, 10) + ".json", S.exportJSON());
                } }, "⬇ ייצוא JSON"),
                el("button", { class: "btn sm", style: "background:#3f1d1d;border-color:#7f1d1d;color:#ffc4c4", onclick: () => {
                  modal({
                    title: "להתנתק מהסנכרון?",
                    body: el("p", { class: "small" }, "ההתנתקות מסירה את קוד הקישור מהמכשיר הזה בלבד. הנתונים בענן ובמכשיר נשארים."),
                    actions: [
                      { label: "ביטול", kind: "" },
                      { label: "התנתק", kind: "primary", onClick: () => { SYNC.clearConnection(); toast("התנתקת מהסנכרון", "ok"); renderRouteLocal(); } },
                    ],
                  });
                } }, "🔌 התנתק")
              ),
              el("details", { style: "margin-top:10px" },
                el("summary", { class: "tiny dim", style: "cursor:pointer" }, "הצג את קוד הקישור"),
                el("textarea", { class: "inp", readonly: true, style: "margin-top:6px;min-height:70px;font-size:10px;direction:ltr;text-align:left" },
                  linkCode))
            );
          };

          renderRouteLocal();
          return body;
        })()),

      el("div", { class: "card" },
        el("h2", { class: "sec" }, "💾 קובץ גיבוי"),
        el("p", { class: "small dim", style: "margin:0 0 10px" }, "קובץ JSON מלא — כולל כל המילים שיובאו מ-Quizlet."),
        el("div", { class: "row" },
          el("button", { class: "btn sm primary", onclick: () => {
            download(`amirnet134-${S.todayISO()}.json`, S.exportJSON());
            toast("הגיבוי הורד", "ok");
          } }, "⬇ הורד גיבוי"),
          el("button", { class: "btn sm", onclick: () => restoreFile() }, "⬆ שחזר מגיבוי")),
        el("div", { class: "explain", style: "margin-top:12px" },
          "טיפ: שלחו לעצמכם את הקובץ ב-WhatsApp/Drive, ואז פתחו אותו בטלפון ובחרו „שחזר מגיבוי”.")),

      /* ---- exam date ---- */
      el("div", { class: "card" },
        el("h2", { class: "sec" }, "🎯 הגדרות תוכנית"),
        el("div", { class: "grid g2" },
          field("תאריך הבחינה", el("input", {
            class: "inp", type: "date", value: s.examDate,
            onchange: (e) => { S.updateSettings({ examDate: e.target.value }); toast("תאריך הבחינה עודכן", "ok"); },
          })),
          field("קצב המסלול (js/config.js)", el("div", { class: "inp", style: "line-height:1.7" },
            `ימים 1–2: ${S.quota(1)} מילים · מיום 3: ${S.quota(3)} מילים · קבוצה: ${S.CHUNK_SIZE}`)),
          field("גודל המבחן המצטבר (20–50)", el("select", {
            class: "inp",
            onchange: (e) => { S.updateSettings({ cumulativeSize: +e.target.value }); toast("גודל המבחן המצטבר עודכן", "ok"); },
          }, [20, 25, 30, 40, 50].map((n) => el("option", { value: n, selected: (s.cumulativeSize || 30) === n }, `${n} מילים`)))),
          field("שניות בטריוויה", el("select", {
            class: "inp", onchange: (e) => S.updateSettings({ reflexSeconds: +e.target.value }),
          }, [3, 4, 5, 6].map((n) => el("option", { value: n, selected: s.reflexSeconds === n }, `${n} שניות`)))),
          field("מהירות הקראה", el("select", {
            class: "inp", onchange: (e) => S.updateSettings({ ttsRate: +e.target.value }),
          }, [0.75, 0.9, 1.0, 1.15].map((n) => el("option", { value: n, selected: Math.abs(s.ttsRate - n) < .01 }, `${n}×`))))),
        el("div", { class: "explain", style: "margin-top:4px" },
          `כרגע ${S.pathCards().length} כרטיסים ÷ ${S.quota()} מילים = ${S.maxPathDay()} ימי לימוד. ` +
          `ייבוא סט Quizlet 505425269 (1,183 כרטיסים) יאריך אוטומטית את המסלול ל-${Math.ceil(1183 / S.quota())} ימים. ` +
          `רוצים בדיוק 35 יום? בחרו ${Math.max(10, Math.ceil(S.pathCards().length / 35 / 10) * 10)} מילים ליום.`),
        el("div", { class: "row", style: "margin-top:12px" },
          el("button", { class: "btn sm", onclick: () => {
            const d = new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10);
            S.updateSettings({ examDate: d, planStart: S.todayISO() });
            toast(`התוכנית אופסה ל-35 יום (${fmtDate(d)})`, "ok");
            go("dashboard");
          } }, "↻ אפס ל-35 יום מהיום"))),

      /* ---- danger ---- */
      el("div", { class: "card" },
        el("h2", { class: "sec" }, "🧹 ניהול נתונים ואיפוס"),
        el("p", { class: "small dim", style: "margin:0 0 10px" }, "איפוס ההתקדמות שומר עותק גיבוי מקומי בטוח לפני הביצוע."),
        el("div", { class: "row", style: "gap:10px;flex-wrap:wrap" },
          el("button", { class: "btn sm red", onclick: () => {
            modal({
              title: "איפוס כל ההתקדמות?",
              body: el("div", {},
                el("p", { class: "muted" }, "איפוס זה יחזיר את האפליקציה ליום 1 נקי (ללא התקדמות, ללא מילים מסומנות וללא מבחנים)."),
                el("p", { class: "small dim" }, "לפני האיפוס יישמר גיבוי מקומי אוטומטי, כך שתוכלו לשחזר בכל עת.")),
              actions: [
                { label: "ביטול", class: "ghost" },
                { label: "המשך לאישור סופי", class: "red", onClick: () => {
                  setTimeout(() => {
                    modal({
                      title: "אישור סופי: האם לאפס הכל?",
                      body: el("p", { style: "color:var(--red);font-weight:600" }, "שימו לב: כל ההתקדמות מהמכשיר תאופס ליום 1. האם לבצע כעת?"),
                      actions: [
                        { label: "ביטול", class: "ghost" },
                        { label: "כן, אפס עכשיו", class: "red", onClick: () => {
                          S.safeResetAll();
                          toast("האפליקציה אופסה ליום 1 (עותק גיבוי נשמר)", "ok");
                          go("dashboard");
                        } },
                      ],
                    });
                  }, 120);
                } },
              ],
            });
          } }, "⚠️ איפוס כל ההתקדמות (Fresh Start)"),
          S.hasPreResetBackup()
            ? el("button", { class: "btn sm ghost", onclick: () => {
                modal({
                  title: "שחזור גיבוי טרום-איפוס (Pre-Reset Backup)?",
                  body: el("p", { class: "muted" }, "פעולה זו תשחזר את מצב הנתונים כפי שהיה לפני האיפוס האחרון."),
                  actions: [
                    { label: "ביטול", class: "ghost" },
                    { label: "שחזר כעת", class: "brand", onClick: () => {
                      const ok = S.restorePreResetBackup();
                      if (ok) {
                        toast("הגיבוי שוחזר בהצלחה", "ok");
                        go("dashboard");
                      } else {
                        toast("לא נמצא גיבוי טרום-איפוס תקין", "warn");
                      }
                    } },
                  ],
                });
              } }, "↺ שחזור גיבוי טרום-איפוס")
            : null))),
  );

  /* ---- plan ---- */
  const planCard = el("div", { class: "card", style: "margin-top:16px" },
    el("div", { class: "spread" },
      el("h2", { class: "sec", style: "margin:0" }, "🗓 ימי המסלול"),
      el("span", { class: "pill brand" }, `יום ${S.currentDay()} היום`)),
    el("div", { class: "plan", style: "margin-top:12px" },
      S.PLAN.map((d) => {
        const done = S.isDayComplete(d.i);
        const cur = d.i === S.currentDay();
        return el("div", { class: `day ${cur ? "today" : ""} ${done ? "done" : ""}`, style: "cursor:pointer",
          onclick: () => go("path", { day: d.i }) },
          el("div", { class: "num" }, el("b", {}, String(d.i)), el("span", {}, cur ? "היום" : "יום")),
          el("div", { class: "grow" }, el("div", { class: "t" }, d.title), el("div", { class: "d" }, d.sub)),
          el("span", { class: `check ${done ? "on" : ""}` }, "✓"));
      })));
  root.append(planCard);

  /* ---- about ---- */
  root.append(el("div", { class: "card", style: "margin-top:16px" },
    el("div", { class: "spread" },
      el("h2", { class: "sec", style: "margin:0" }, "ℹ️ על הנתונים"),
      el("span", { class: "pill ghost tiny" }, `גרסה: ${BUILD_STAMP.commit} (${BUILD_STAMP.date})`)),
    el("ul", { class: "small muted", style: "margin:0;padding-inline-start:18px;line-height:1.9" },
      el("li", {}, `אוצר מילים: ${S.CONN.length} מילות קישור אקדמיות + ${S.QUIZLET.length} מילות Quizlet = ${S.allCards().length} מילים ייחודיות במסלול הראשי.`),
      el("li", {}, `המסלול היומי: ${S.quota(1)} מילים ליום (${S.maxPathDay()} ימים). סיום לימוד מילים חדשות ביום ${S.maxPathDay()}.`),
      el("li", {}, "סט Quizlet 505425269 (1,183 שורות, 1,175 מילים ייחודיות) מוזג לתוך המאגר; כפילויות וסתירות תורגמו מדווחות."),
      el("li", {}, "285 שאלות אמיתיות מ-4 נוסחי בחינות אמי\"ר רשמיות של מאל\"ו, עם תחקור בעברית."),
      el("li", {}, "השאלות הן מתוך נוסחי בחינות לדוגמה של המרכז הארצי לבחינות ולהערכה (מאל\"ו), בעל זכויות היוצרים. השימוש נעשה באחריות המשתמש בלבד."))));
}

function field(label, input) {
  return el("div", { class: "field" }, el("label", {}, label), input);
}

function pasteCodeModal() {
  const ta = el("textarea", { class: "inp", placeholder: "הדביקו כאן את קוד הסנכרון…" });
  modal({
    title: "הדבקת קוד סנכרון",
    body: el("div", {}, el("p", { class: "small muted" }, "הפעולה תחליף את הנתונים הנוכחיים במכשיר הזה."), ta),
    actions: [
      { label: "ביטול", class: "ghost" },
      { label: "ייבא", class: "primary", onClick: () => {
        try {
          const r = S.importCode(ta.value);
          toast(`נטענו ${r.cards} כרטיסים ו-${r.imported} מיובאים`, "ok");
          location.hash = "#/dashboard"; location.reload();
        } catch (e) { toast("קוד לא תקין", "err"); return false; }
      } },
    ],
  });
}

function restoreFile() {
  const input = el("input", { type: "file", accept: ".json", style: "display:none" });
  input.addEventListener("change", async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const r = S.importJSON(JSON.parse(await f.text()));
      toast(r.restored ? "הגיבוי שוחזר בהצלחה" : `יובאו ${r.added} כרטיסים`, "ok");
      setTimeout(() => location.reload(), 600);
    } catch (e) { toast("קובץ לא תקין", "err"); }
  });
  document.body.append(input);
  input.click();
}
