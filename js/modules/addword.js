/* Manual card creation + quick word capture (EN → HE only). */
import * as S from "../store.js";
import { el, toast, modal, speak } from "../ui.js";

export function addWordModal(onDone) {
  const en = el("input", { class: "inp", placeholder: "e.g. notwithstanding", autocomplete: "off" });
  const he = el("input", { class: "inp he-input", placeholder: "למרות, על אף" });
  const ex = el("input", { class: "inp", placeholder: "optional example sentence" });
  const pos = el("select", { class: "inp he-input" },
    ["—", "פועל", "שם עצם", "תואר", "תואר הפועל", "מילת קישור", "צירוף"].map((p) => el("option", {}, p)));
  const st = el("select", { class: "inp he-input" },
    [el("option", { value: "1", selected: true }, "🔴 שינון אינטנסיבי"),
     el("option", { value: "2" }, "🟡 רענון"),
     el("option", { value: "3" }, "🟢 זוכר מעולה")]);

  const submit = () => {
    const e = en.value.trim(), h = he.value.trim();
    if (!e || !h) { toast("צריך גם מילה באנגלית וגם תרגום", "err"); return false; }
    const card = { en: e, he: h, pos: pos.value, ex: ex.value.trim(), exHe: "", src: "manual" };
    const res = S.importCards([[e, h]], { deckName: "manual" });
    const all = S.allCards();
    const created = all.find((c) => c.en.toLowerCase() === e.toLowerCase());
    if (created) {
      const meta = S.getState().imported[S.normEn(e)];
      if (meta) Object.assign(meta, { pos: pos.value || "—", ex: card.ex });
      S.grade(created.id, +st.value);
      S.save(true);
    }
    toast(res.added ? `„${e}” נוספה ל-${["", "🔴", "🟡", "🟢"][+st.value]}` : `„${e}” קיימת — הדירוג עודכן`, "ok");
    onDone?.();
  };

  modal({
    title: "הוספת מילה ידנית",
    body: el("div", {},
      el("p", { class: "small muted", style: "margin:0 0 14px" }, "אנגלית בפרונט, עברית בתרגום — בדיוק כמו בכל האפליקציה."),
      el("div", { class: "grid g2" },
        el("div", { class: "field" }, el("label", {}, "מילה / ביטוי באנגלית"), en),
        el("div", { class: "field" }, el("label", {}, "תרגום לעברית"), he)),
      el("div", { class: "grid g2" },
        el("div", { class: "field" }, el("label", {}, "חלק דיבר"), pos),
        el("div", { class: "field" }, el("label", {}, "רמזור התחלתי"), st)),
      el("div", { class: "field" }, el("label", {}, "משפט דוגמה (אופציונלי)"), ex),
      el("button", { class: "btn sm ghost", onclick: () => speak(en.value) }, "🔊 השמע")),
    actions: [
      { label: "ביטול", class: "ghost" },
      { label: "הוסף כרטיס", class: "primary", onClick: submit },
    ],
  });
}
