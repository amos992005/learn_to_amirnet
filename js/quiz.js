/* =========================================================================
   quiz.js — shared multiple-choice runner for every daily-path quiz
   (chunk of 10 · end-of-day boss · cumulative rotation · daily exam set)

   Every quiz is freshly shuffled (Fisher–Yates) — question order, option
   order and distractors are rebuilt on each entry and each correction round.
   ========================================================================= */
import { el, pct, speak } from "./ui.js";
import { shuffle } from "./store.js";

/**
 * @param {HTMLElement} root
 * @param {{
 *   title:string, sub:string, questions:Array, onExit:Function,
 *   onCorrect?:Function, onWrong?:Function, onFinish:Function,
 *   mastery?:boolean, intro?:string, ctaLabel?:string
 * }} cfg
 */
export function quizRunner(root, cfg) {
  const { title, sub, onExit, onCorrect, onWrong, onFinish, mastery = true } = cfg;
  const base = cfg.questions.slice();          // immutable reference set
  let round = 1;
  let queue = cfg.questions.slice();           // questions in play this round
  let i = 0;
  const solved = new Set();                    // ids answered correctly (ever)
  const wrongIds = new Set();                  // ids missed in the current round
  let locked = false;

  const host = el("div", { class: "quiz-host" });
  root.append(host);

  function top() {
    return el("div", { class: "spread", style: "margin-bottom:12px" },
      el("div", { class: "row", style: "gap:10px" },
        el("button", { class: "icbtn", onclick: onExit, "aria-label": "יציאה" }, "←"),
        el("div", {},
          el("div", { style: "font-weight:800;font-size:15px" }, title),
          el("div", { class: "tiny dim" }, sub))),
      el("div", { class: "row", style: "gap:7px" },
        round > 1 ? el("span", { class: "pill yellow" }, `סבב תיקון ${round - 1}`) : null,
        el("span", { class: "pill brand" }, `${solved.size}/${base.length} נכונות`)));
  }

  function bar() {
    return el("div", { class: "quiz-bar" },
      el("div", { class: "bar" },
        el("i", { style: `width:${pct(solved.size, base.length)}%;background:linear-gradient(90deg,var(--brand),var(--accent))` })),
      el("div", { class: "row tiny dim", style: "justify-content:space-between;margin-top:5px" },
        el("span", { dir: "ltr", style: "unicode-bidi:isolate" }, `${solved.size} / ${base.length}`),
        el("span", {}, "מקש 1–4 לבחירה · 100% חובה כדי להתקדם")));
  }

  function draw() {
    host.innerHTML = "";
    const q = queue[i];
    if (!q) return endRound();
    locked = false;

    const opts = el("div", { class: "qopts" },
      q.options.map((text, k) => el("button", {
        class: "qopt", dataset: { k: String(k) },
        onclick: (e) => answer(e.currentTarget, k, q),
      },
        el("span", { class: "n" }, String(k + 1)),
        el("span", { class: "o he" }, text))));

    host.append(top(), bar(),
      el("div", { class: "flash-wrap" },
        el("div", { class: "flash", style: "min-height:auto;padding:26px 22px" },
          el("div", {},
            q.pos ? el("div", { class: "pos" }, q.pos) : null,
            el("div", { class: "w small" }, q.en),
            q.ex ? el("div", { class: "ex" }, q.ex) : null,
            el("div", { class: "row", style: "justify-content:center;margin-top:12px" },
              el("button", { class: "speak", "aria-label": "הקראה", onclick: () => speak(q.en) }, "🔊")))),
        opts));

    window.__quizKeys = (e) => {
      if (locked) return;
      const n = +e.key;
      if (n >= 1 && n <= 4) {
        const b = opts.querySelector(`[data-k="${n - 1}"]`);
        if (b) { e.preventDefault(); b.click(); }
      }
    };
  }

  function answer(btn, k, q) {
    if (locked) return;
    locked = true;
    const ok = k === q.ans;
    btn.classList.add(ok ? "correct" : "wrong");
    if (ok) {
      solved.add(q.id);
      onCorrect?.(q);
    } else {
      wrongIds.add(q.id);
      host.querySelector(`.qopts [data-k="${q.ans}"]`)?.classList.add("correct");
      onWrong?.(q);
    }
    window.__quizKeys = null;
    setTimeout(() => { i++; if (i >= queue.length) endRound(); else draw(); }, ok ? 430 : 1200);
  }

  function endRound() {
    window.__quizKeys = null;
    if (mastery && wrongIds.size) {
      const missed = queue.filter((q) => wrongIds.has(q.id));
      round++;
      wrongIds.clear();
      // fresh question objects => fresh option order
      queue = shuffle(missed).map((q) => ({ ...q, options: shuffle(q.options) }));
      for (const q of queue) {
        const he = q.he;
        q.ans = q.options.findIndex((o) => o === he);
      }
      i = 0;
      host.innerHTML = "";
      host.append(el("div", { class: "card", style: "text-align:center;max-width:640px;margin:0 auto" },
        el("div", { style: "font-size:40px;margin-bottom:6px" }, "🔁"),
        el("h2", { style: "margin:0 0 6px" }, "כמעט שם — סבב תיקון"),
        el("p", { class: "muted small", style: "margin:0 0 16px;line-height:1.8" },
          `${queue.length} מילים עדיין לא נשלטו. נחזור עליהן עכשיו עד 100% — זה מה שמבדיל בין "ראיתי" ל"ידעתי".`),
        el("button", { class: "btn primary", onclick: draw }, "המשך לסבב התיקון")));
      return;
    }
    const list = base.map((q) => ({ id: q.id, correct: solved.has(q.id) }));
    onFinish(list, { correct: solved.size, total: base.length });
  }

  draw();
  return { destroy() { window.__quizKeys = null; } };
}
