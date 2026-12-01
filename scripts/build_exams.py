#!/usr/bin/env python3
"""data/past_exams.js from parsed official NITE Amir sample tests + Hebrew notes."""
import json, re

ATTRIB = ("השאלות הן מתוך נוסחי בחינות לדוגמה של המרכז הארצי לבחינות ולהערכה (מאל\"ו), "
          "בעל זכויות היוצרים. השימוש בחומרים נעשה באחריות המשתמש בלבד, ומאל\"ו אינו אחראי "
          "לדיוק או לנכונות של כל שינוי שייעשה או תוספת שתיעשה, אם תיעשה, כמו פתרונות "
          "או הסברים לשאלות.")

# Hebrew strategy tips keyed by question "signature" (first words of stem / answer cue)
def explain_sc(q, section_i):
    ans = q["options"][q["answer"] - 1]
    stem = q["sentence"]
    he = f"התשובה הנכונה היא „{ans}”. "
    # detect connector-type questions
    if "____" in stem:
        before = stem.split("____")[0].strip().split()
        if len(before) <= 3 and ans.lower() in {
            "since","before","while","whenever","although","though","unless","until","as",
            "because","if","whether","once","than","but","for","since","despite","whereas"}:
            return he + ("שאלת מילת קישור: קראו את שני חלקי המשפט וזהו את היחס הלוגי ביניהם "
                         "(ניגוד / סיבה / תנאי / זמן). מילת החיבור שנבחרה יוצרת את היחס המתאים.")
    return he + ("שאלת השלמת משפט – קודם זהו את סוג המילה החסרה (שם עצם / פועל / תואר / תואר הפועל) "
                 "לפי המבנה הדקדוקי, ורק אחר כך בחרו את המשמעות המתאימה ביותר להקשר.")

def build(exams, vocab_words):
    out = []
    bank = set(w["en"].lower() for w in vocab_words)
    for e in exams:
        sections = []
        for s in e["sections"]:
            def pack(q, kind):
                ans_idx = q["answer"] - 1
                d = {"n": q["n"], "kind": kind, "stem": q["sentence"], "options": q["options"],
                     "ans": ans_idx, "explain": explain_sc(q, s["no"])}
                # mark options that are pure logical connectors (high-yield)
                toks = [q["sentence"]] + q["options"]
                d["keywords"] = [t for t in re.findall(r"[A-Za-z][A-Za-z'-]{5,}", q["sentence"])][:6]
                return d
            comp = [pack(q, "sc") for q in s["completions"]]
            rest = [pack(q, "rs") for q in s["restatements"]]
            for r in rest:
                r["explain"] = (f"התשובה הנכונה היא „{r['options'][r['ans']]}”. "
                                "בשאלת ניסוח מחדש – פסלו קודם כל תשובה שמוסיפה מידע, משנה את "
                                "מידת הוודאות (Most/All/Only) או הופכת סיבה לתוצאה. התשובה הנכונה "
                                "היא זו שמשמעותה זהה למשפט המקורי.")
            texts = []
            for t in s["texts"]:
                qs = []
                for q in t["questions"]:
                    qs.append({"n": q["n"], "stem": q["stem"], "options": q["options"],
                               "ans": q["answer"] - 1,
                               "explain": (f"התשובה הנכונה היא „{q['options'][q['answer']-1]}”. "
                                           "תמיד חזרו לקטע ובדקו את השורה המצוטטת; שימו לב למילות "
                                           "ההסתייגות (however, although, only) – לרוב התשובה "
                                           "מבוססת על היחס שמילת קישור כזו יוצרת."),
                               "keywords": re.findall(r"[A-Za-z][A-Za-z'-]{5,}", q["stem"])[:6]})
                texts.append({"id": t["id"], "fromNo": t["fromNo"], "toNo": t["toNo"],
                              "passage": t["passage"], "questions": qs})
            sections.append({"no": s["no"], "completions": comp, "restatements": rest, "texts": texts})
        out.append({"id": e["id"], "label": e["label"], "year": e["year"], "url": e["url"],
                    "sections": sections})
    return out

if __name__ == "__main__":
    exams = json.load(open("raw/parsed.json"))
    vocab = json.load(open("raw/vocab.json"))
    data = build(exams, vocab["words"] + vocab["connectors"])
    json.dump({"attribution": ATTRIB, "exams": data}, open("raw/exams.json", "w"),
              ensure_ascii=False, indent=1)
    n = sum(len(s["completions"]) + len(s["restatements"]) + sum(len(t["questions"]) for t in s["texts"])
            for e in data for s in e["sections"])
    print("exams:", len(data), "questions:", n)
