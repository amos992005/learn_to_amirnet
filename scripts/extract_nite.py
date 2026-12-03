#!/usr/bin/env python3
"""Column/row aware NITE PDF text extraction with blank + paragraph detection."""
import sys, re
import pymupdf

BLANK_GAP = 20.0
MAX_BLANK_GAP = 60.0

def clean(t):
    t = t.replace("\u00ad","").replace("\u200b","").replace("\u200e","").replace("\u200f","")
    t = t.replace("\ufb01","fi").replace("\ufb02","fl").replace("\ufb00","ff")
    t = t.replace("\ufb03","ffi").replace("\ufb04","ffl")
    return t.replace("\u00a0"," ").replace("\t"," ")

def rows(page):
    W, H = page.rect.width, page.rect.height
    raw = page.get_text("rawdict")
    segs = []
    for b in raw["blocks"]:
        if b.get("type") != 0: continue
        for ln in b["lines"]:
            txt = clean("".join(ch["c"] for sp in ln["spans"] for ch in sp["chars"]))
            if not txt.strip(): continue
            x0, y0, x1, y1 = ln["bbox"]
            segs.append({"x0": x0, "x1": x1, "y": y0, "text": re.sub(r"[ ]+", " ", txt).strip()})
    segs.sort(key=lambda s: (round(s["y"] / 2), s["x0"]))
    grouped, row = [], []
    for s in segs:
        if row and abs(s["y"] - row[0]["y"]) > 4.5:
            grouped.append(row); row = []
        row.append(s)
    if row: grouped.append(row)

    lines = []
    for r in grouped:
        r.sort(key=lambda s: s["x0"])
        buf, prev_end = "", None
        opt_line = bool(re.match(r"^\(\d\)", r[0]["text"]))
        for s in r:
            gap = None if prev_end is None else s["x0"] - prev_end
            if not opt_line and gap is not None and BLANK_GAP < gap <= MAX_BLANK_GAP:
                buf = buf.rstrip() + " ____"
            elif buf and not buf.endswith(" "):
                buf += " "
            buf += s["text"]
            prev_end = s["x1"]
        text = re.sub(r"[ ]+", " ", buf).strip()
        right = max(x["x1"] for x in r)
        y = r[0]["y"]
        if y < 40 or y > H - 26: continue
        if re.fullmatch(r"-?\s*\d{1,3}\s*-?", text) and r[0]["x0"] < 330: continue
        if re.fullmatch(r"\(\d{1,2}\)", text) and r[0]["x0"] < 120: continue
        if re.search(r"בחינה להתנסות", text): continue
        if re.fullmatch(r"Questions", text):
            text = "##QUESTIONS##"
        elif (re.search(r"[.!?\"']$", text) and right < W - 95 and len(text) > 25
              and not re.match(r"^\(\d\)", text)):
            text += " \u00b6"
        lines.append(text)
    return lines

def extract(pdf, out_path):
    doc = pymupdf.open(pdf)
    out = []
    for i, page in enumerate(doc):
        out.append(f"<<<PDFPAGE {i+1}>>>")
        out.extend(rows(page))
    open(out_path, "w", encoding="utf-8").write("\n".join(out))
    return len(out)

if __name__ == "__main__":
    print(f"{sys.argv[1]} -> {sys.argv[2]} ({extract(sys.argv[1], sys.argv[2])} lines)")
