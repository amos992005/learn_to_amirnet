import { BUILD_STAMP, daysUntilExam } from "../config.js";
/* =========================================================================
   Settings · backup · cross-device sync · plan
   ========================================================================= */
import * as S from "../store.js";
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
            onchange: (e) => {
              // Picking a date here is a deliberate choice: updateSettings() sets
              // examDateUserSet=true so no migration ever overwrites it again.
              S.updateSettings({ examDate: e.target.value });
              const n = daysUntilExam(e.target.value);
              toast(`תאריך הבחינה עודכן — ${n} ימים מהיום`, "ok");
              // re-render so the countdown reflects the new date immediately
              if (typeof window !== "undefined" && typeof window.__amirnetRerender === "function") {
                window.__amirnetRerender();
              }
            },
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
