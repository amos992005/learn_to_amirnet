#!/usr/bin/env python3
"""Parse NITE Amir/psychometric English sections (from extract_nite output) into JSON."""
import re, json, os, sys

def load(path):
    lines = open(path, encoding="utf-8").read().split("\n")
    return [l for l in lines if l is not None]

def parse_answers_from_pdf(pdf_path):
    """Exact NITE answer key via word geometry.

    Key page layout (reading LTR x):
        27 26 25 ... 2 1        <- row of question numbers, 27 leftmost
        3  4  1  ... 4 3        <- answers; the answer for Q1 is RIGHTMOST
    so answers[i] belongs to question n-1-i.  Each SECTION block is keyed
    separately because numbering restarts at 1 in every section.
    """
    import pymupdf
    doc = pymupdf.open(pdf_path)
    keys = []           # [{q: ans}, ...] in section order
    for page in doc:
        if "מפתח תשובות נכונות" not in page.get_text():
            continue
        rows = {}
        for w in page.get_text("words"):
            rows.setdefault(round(w[1] / 3), []).append((w[0], w[4]))
        sec, num_rows, ans_rows = None, [], []
        for y in sorted(rows):
            vals = [t[1] for t in sorted(rows[y])]
            if any("SECTION" == v for v in vals):
                if num_rows and ans_rows:
                    keys.append(_pair(num_rows, ans_rows))
                    num_rows, ans_rows = [], []
                continue
            if len(vals) < 8:
                continue
            if all(re.fullmatch(r"\d{1,2}", v) for v in vals) and max(int(v) for v in vals) >= 15:
                num_rows.append(vals)
            elif all(re.fullmatch(r"[1-4]", v) for v in vals):
                ans_rows.append(vals)
        if num_rows and ans_rows:
            keys.append(_pair(num_rows, ans_rows))
    return keys


def _pair(num_rows, ans_rows):
    out = {}
    for qs, ans in zip(num_rows, ans_rows):
        if len(qs) != len(ans):
            continue
        n = len(ans)
        for i, a in enumerate(ans):
            out[n - i] = int(a)
    return out


def parse_answers(lines):
    return {}

BLANK = "\u2402"          # temp sentinel, never appears in the PDFs

def per_section(sec_no, answers):
    """answers: {question_number_within_section: answer}"""
    return [answers.get(i) for i in range(1, 40)]


def joinw(parts):
    s = ""
    for p in parts:
        p = p.strip()
        if not p: continue
        if re.fullmatch(r"_+", p):
            p = BLANK
            if s and not s.endswith((" ", BLANK)):
                s += " "
            s += BLANK
            continue
        if not s:
            s = p
        elif s.endswith("-") and len(s) > 1 and not s.endswith(" -"):
            s = s[:-1] + p
        elif s.endswith(BLANK):
            s = s + p
        else:
            s = s + " " + p
    s = s.replace("\u00b6", " ")
    s = re.sub(r"Do not turn the page until you are instructed to do so!?", "", s)
    s = re.sub(r"turn the page", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = s.replace(BLANK, "____")
    s = re.sub(r"_{2,}\s*_+", "____", s)
    s = re.sub(r"\s*_{4,}\s*", " ____ ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s

def parse_questions(block_lines, start_no, kind):
    """Parse 'N. stem' + '(1)...(4)' items."""
    items, cur, buf = [], None, []
    for l in block_lines:
        s = l.strip()
        if not s: continue
        if re.match(r"^(This part consists|choose the answer|main idea of that sentence|"
                    r"which best expresses|choose the most appropriate|the response which)", s):
            continue
        if re.fullmatch(r"##QUESTIONS##", s): continue
        if s.startswith("<<<PDFPAGE"): continue
        if re.match(r"^(turn the page|Blank Page|NAME|שם משפחה)", s): continue
        if re.fullmatch(r"\d{2,3}", s): continue
        m = re.match(r"^(\d{1,2})\.(?!\d)\s*(.*)$", s)
        if m and (cur is None or any(cur["_opt"])) and int(m.group(1)) >= start_no:
            if cur:
                items.append(cur)
            cur = {"n": int(m.group(1)), "_stem": [m.group(2)], "_opt": [], "_cur": None, "kind": kind}
            continue
        if cur is not None and re.search(r"\([1-4]\)", s):
            if not cur["_opt"]:
                cur["_opt"] = [[], [], [], []]
            chunks = re.split(r"\s*(?=\([1-4]\))", s)
            for ch in chunks:
                mo = re.match(r"^\(([1-4])\)\s*(.*)$", ch.strip())
                if mo:
                    k = int(mo.group(1)) - 1
                    cur["_cur"] = k
                    cur["_opt"][k].append(mo.group(2))
                elif cur["_cur"] is not None and ch.strip():
                    cur["_opt"][cur["_cur"]].append(ch.strip())
            continue
        if cur is None:
            continue
        if cur["_opt"]:
            if cur["_cur"] is None:
                cur["_stem"].append(s)
            else:
                cur["_opt"][cur["_cur"]].append(s)
        else:
            cur["_stem"].append(s)
    if cur: items.append(cur)

    out = []
    for it in items:
        stem = joinw(it["_stem"])
        opts = [joinw(o) for o in it["_opt"]]
        opts = [o for o in opts if o]
        if not stem or len(opts) < 2:
            continue
        out.append({"n": it["n"], "kind": it["kind"], "stem": stem, "options": opts[:4]})
    return out

def parse_passage(lines):
    paras, para = [], []
    for l in lines:
        s = l.rstrip()
        if s.endswith("\u00b6"):
            s = s[:-1].strip()
            s = re.sub(r"^\(\d{1,2}\)\s*", "", s)
            if s: para.append(s)
            if para:
                paras.append(joinw(para)); para = []
        else:
            para.append(s)
    if para: paras.append(joinw(para))
    out = []
    for p in paras:
        p = re.sub(r"^(\(\d{1,2}\)\s*)+", "", p)
        p = re.sub(r"\s*\(\d{1,2}\)\s*", " ", p)
        p = re.sub(r"\s+", " ", p).strip()
        if len(p) > 40: out.append(p)
    return out

def parse_file(path, exam_id, label, source, year, link, pdf_path=None):
    lines = load(path)
    key_blocks = parse_answers_from_pdf(pdf_path) if pdf_path else []
    sec_starts = [(i, int(m.group(1))) for i, l in enumerate(lines)
                  for m in [re.match(r"^SECTION\s+([123])\b.*This section contains (\d+) questions", l)] if m]
    secs = []
    for si, (idx, no) in enumerate(sec_starts):
        end = sec_starts[si+1][0] if si+1 < len(sec_starts) else len(lines)
        secs.append((no, lines[idx:end]))
    result_secs = []
    for si, (sec_no, block) in enumerate(secs):
        # locate the three sub-parts
        def idx_of(pat, start=0):
            for i in range(start, len(block)):
                if re.search(pat, block[i]): return i
            return -1
        block = [l for l in block if not l.startswith("<<<PDFPAGE")]
        i_sc = idx_of(r"Sentence Completions\s*\(Questions")
        i_rs = idx_of(r"Restatements\s*\(Questions", i_sc + 1)
        i_rc = idx_of(r"^Reading Comprehension", i_rs + 1)
        if min(i_sc, i_rs, i_rc) < 0:
            print(f"  !! {exam_id} section {sec_no}: missing part markers {i_sc,i_rs,i_rc}")
            continue
        sc_q = parse_questions(block[i_sc+1:i_rs], 1, "sc")
        rs_q = parse_questions(block[i_rs+1:i_rc], 12, "rs")
        # reading: texts
        rest = block[i_rc:]
        texts = []
        tpos = [(i, m.group(1), int(m.group(2)), int(m.group(3)))
                for i, l in enumerate(rest)
                for m in [re.match(r"^Text (I{1,3})\s*\(Questions\s*(\d+)\s*-\s*(\d+)\)", l)] if m]
        for ti, (pos, roman, q1, q2) in enumerate(tpos):
            end = tpos[ti+1][0] if ti+1 < len(tpos) else len(rest)
            body = rest[pos+1:end]
            qi = next((i for i, l in enumerate(body) if re.search(r"##QUESTIONS##", l)), None)
            if qi is None:
                qi = next((i for i, l in enumerate(body) if re.match(r"^\d{1,2}\.", l) and int(re.match(r"^(\d+)", l).group(1)) == q1), len(body))
            passage = parse_passage(body[:qi])
            qs = parse_questions(body[qi+1:] if body[qi:qi+1] and "##QUESTIONS##" in body[qi] else body[qi:], q1, "rc")
            texts.append({"id": roman, "fromNo": q1, "toNo": q2, "passage": "\n\n".join(passage), "questions": qs})

        # answer assignment
        kb = key_blocks[sec_no - 1] if len(key_blocks) >= sec_no else {}
        ans = [kb.get(i) for i in range(1, 40)]
        flat = sc_q + rs_q + [q for t in texts for q in t["questions"]]
        # answers are indexed by question number within section
        for q in flat:
            i = q["n"] - 1
            q["answer"] = ans[i] if i < len(ans) else None
        result_secs.append({
            "no": sec_no,
            "completions": [{"n": q["n"], "sentence": q["stem"], "options": q["options"], "answer": q["answer"]} for q in sc_q],
            "restatements": [{"n": q["n"], "sentence": q["stem"], "options": q["options"], "answer": q["answer"]} for q in rs_q],
            "texts": texts,
        })
    return {"id": exam_id, "label": label, "source": source, "year": year, "url": link,
            "sections": result_secs}

if __name__ == "__main__":
    META = {
        1: ("amir-1am", "בחינת אמי\"ר להתנסות — 1AM (נוסח רשמי מאל\"ו)", 2018),
        3: ("amir-3am", "בחינת אמי\"ר להתנסות — 3AM (נוסח רשמי מאל\"ו)", 2020),
        4: ("amir-4am", "בחינת אמי\"ר להתנסות — 4AM (נוסח רשמי מאל\"ו)", 2021),
        5: ("amir-5am", "בחינת אמי\"ר להתנסות — 5AM (נוסח רשמי מאל\"ו)", 2022),
    }
    exams = []
    for n, (eid, label, year) in META.items():
        if not os.path.exists(f"raw/col_{n}.txt"): continue
        e = parse_file(f"raw/col_{n}.txt", eid, label, "NITE (מאל\"ו)", year,
                       f"https://www.nite.org.il/files/amir/amir_sample_test_{n}.pdf",
                       pdf_path=f"raw/sample_{n}.pdf")
        exams.append(e)
        tq = sum(len(s["completions"]) + len(s["restatements"]) + sum(len(t["questions"]) for t in s["texts"]) for s in e["sections"])
        miss = sum(1 for s in e["sections"] for q in s["completions"]+s["restatements"] if q["answer"] is None)
        print(f"{eid}: sections={len(e['sections'])} q={tq} missing_ans={miss}")
    json.dump(exams, open("raw/parsed.json", "w"), ensure_ascii=False, indent=1)
