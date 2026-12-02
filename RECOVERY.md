# התאוששות מהמסך הריק — הוראות צעד‑אחר‑צעד

אם האפליקציה נטענת אבל רואים רק רקע ריק (בלי כרטיס היום, בלי תפריט צד) — זהו מצב מוכר.
**אל תמחקו שום דבר בדפדפן לפני שמייצאים גיבוי.** הנתונים שלכם שמורים ב‑`localStorage`;
ניקוי מטמון לא נוגע בהם, אבל `Clear site data` / "נקה נתוני אתר" **כן מוחק אותם**.

---

## קודם כל: ייצוא הנתונים (חשוב ביותר)

אם מופיעה תיבת האבחון („האפליקציה לא הצליחה לעלות"), הכפתור הירוק הראשון הוא
**„⬇ ייצוא הנתונים שלי (JSON)"** — לחצו עליו ושמרו את הקובץ.
אם התיבה לא מופיעה, ראו "ייצוא ידני" למטה.

---

## שלב 1 — טעינה נקייה מטמון (הכי בטוח)

1. פתחו את האתר ב**חלון פרטי/אנונימי** (Private / Incognito).
2. אם הוא נטען תקין — הבעיה היא במטמון/Service Worker של הפרופיל הרגיל. עברו לשלב 2.

## שלב 2 — ניקוי Service Worker ומטמון (בלי לפגוע בנתונים)

פתחו את כתובת האתר עם `?reset-cache=1` בסוף, למשל:

```
https://amos992005.github.io/learn_to_amirnet/?reset-cache=1
```

הדף יבטל את ה‑Service Worker, ימחק את ה‑caches ויטען מחדש. **ה‑localStorage נשמר.**

## שלב 3 — אם עדיין ריק: כפתור ההתאוששות

בתיבת האבחון, אחרי הייצוא, יש **„🧹 נקה מטמון ורענן (הנתונים נשמרים)"** — זה עושה בדיוק את שלב 2.

---

## מחשב שולחני (Chrome / Edge)

1. `F12` → לשונית **Application**.
2. **Storage → Local Storage** → `https://amos992005.github.io` → ודאו שהמפתח `amirnet134:v1` קיים.
3. **Application → Service Workers** → **Unregister**.
4. **Application → Cache Storage** → מחקו כל ערך שמתחיל ב‑`amirnet134-`.
5. רענון קשיח: `Ctrl+Shift+R` (`Cmd+Shift+R` ב‑Mac).

> ⚠️ אל תלחצו "Clear site data" — זה מוחק גם את `amirnet134:v1`.

## טלפון (Android Chrome / iOS Safari)

**Android Chrome**
1. הגדרות אתר: ⋮ → Settings → Site settings → Storage → מצאו את האתר.
2. **iOS Safari**: Settings → Safari → Advanced → Website Data → חפשו `amos992005.github.io`.
   מחקו **רק** אם ייצאתם גיבוי — זה מוחק גם את הנתונים.

אם האפליקציה מותקנת למסך הבית (PWA), הסירו והתקינו מחדש אחרי הניקוי.

---

## ייצוא ידני (אם הכפתור לא זמין)

בקונסולת הדפדפן (F12 → Console) הדביקו:

```js
copy(Object.fromEntries(Object.keys(localStorage)
  .filter(k => k.startsWith("amirnet134"))
  .map(k => [k, localStorage.getItem(k)])))
```

הנתונים הועתקו ללוח. שמרו בקובץ טקסט לפני כל פעולה הרסנית.
לשחזור: באותו מקום,

```js
(s => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)))(JSON.parse(...))
```

(הדביקו את ה‑JSON ששמרתם במקום ה‑`...`).

---

## מה **לא** לעשות

- ❌ "Clear site data" / "נקה נתוני אתר" — מוחק את ההתקדמות.
- ❌ מחיקת האפליקציה מהמסך הבית לפני ייצוא.
- ❌ `localStorage.clear()` בקונסולה.
- ❌ הסרת פרופיל הדפדפן.

## מה בטוח

- ✅ חלון פרטי/אנונימי (לא נוגע בפרופיל הרגיל).
- ✅ `?reset-cache=1` (מנקה caches בלבד).
- ✅ Unregister של Service Worker (לא נוגע ב‑localStorage).
- ✅ רענון קשיח.
