# -*- coding: utf-8 -*-
"""Build the analog-circuits quiz bank from the two source files.

* The answer/explanation PDF gives every numbered question, answer and solution.
* The original DOCX gives the A/B/C/D options of the choice questions (the
  answer book only prints the correct option) and the original figures.

Outputs:
    data/questions.json
    data/questions.js
    assets/q/*              figures used by the quiz

Usage:
    python scripts/build_bank.py
    python scripts/build_bank.py <answers.pdf> <review.docx>
"""
from __future__ import annotations

import argparse
import html
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

import pymupdf
from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PDF = ROOT / "source" / "analog-circuits-questions-answers.pdf"
DEFAULT_DOCX = ROOT / "source" / "analog-circuits-review-questions.docx"
OUT_JSON = ROOT / "data" / "questions.json"
OUT_JS = ROOT / "data" / "questions.js"
OUT_ASSETS = ROOT / "assets" / "q"

CHAPTERS = [
    {
        "id": "ch1", "no": "01", "name": "半导体二极管、三极管",
        "eyebrow": "器件基础 · 二极管 / 三极管",
        "blurb": "二极管单向导电、稳压与光电特性；三极管的结构、电流关系与放大/饱和/截止判断。",
        "topics": ["二极管", "稳压二极管", "三极管", "工作状态"],
    },
    {
        "id": "ch2", "no": "02", "name": "整流、滤波与稳压电路",
        "eyebrow": "直流电源 · 整流 / 滤波",
        "blurb": "桥式整流、电容滤波、三端稳压器，以及直流稳压电源的四个组成部分。",
        "topics": ["桥式整流", "电容滤波", "78/79 稳压器", "直流电源"],
    },
    {
        "id": "ch3", "no": "03", "name": "基本放大电路",
        "eyebrow": "共射 · 共集 · 共基",
        "blurb": "三种基本放大组态、静态工作点、失真判断、多级耦合与输入输出电阻。",
        "topics": ["静态工作点", "三种组态", "失真判断", "多级放大"],
    },
    {
        "id": "ch4", "no": "04", "name": "反馈放大器",
        "eyebrow": "反馈类型 · 负反馈作用",
        "blurb": "瞬时极性法，电压/电流与串联/并联反馈的判别，负反馈对放大电路性能的影响。",
        "topics": ["反馈极性", "取样方式", "比较方式", "负反馈作用"],
    },
    {
        "id": "ch5", "no": "05", "name": "集成运算放大器",
        "eyebrow": "线性运算 · 电压比较",
        "blurb": "虚短、虚断，比例/加减/积分/微分运算，电压跟随器与电压比较器。",
        "topics": ["虚短虚断", "比例运算", "积分微分", "比较器"],
    },
    {
        "id": "ch6", "no": "06", "name": "功率放大器",
        "eyebrow": "甲类 · 乙类 · 甲乙类",
        "blurb": "OTL / OCL、最大输出功率、效率、管耗以及交越失真的产生与消除。",
        "topics": ["OTL/OCL", "乙类互补", "交越失真", "输出功率"],
    },
    {
        "id": "ch7", "no": "07", "name": "电子实验基础",
        "eyebrow": "仪器 · 测量",
        "blurb": "示波器、交流毫伏表、函数信号发生器和万用表的使用与读数换算。",
        "topics": ["示波器", "交流毫伏表", "信号发生器", "读数换算"],
    },
]

# The source PDF lists these as the sizes of the four sections in each chapter
# (0 means the chapter has no calculation section).  Used only as a sanity check.
CHAPTER_NAMES = [
    "半导体二极管、三极管", "整流、滤波与稳压电路", "基本放大电路", "反馈放大器",
    "集成运算放大器", "功率放大器", "电子实验基础",
]

SKIP_LINE_RES = [
    re.compile(r"^ANALOG ELECTRONICS"),
    re.compile(r"^\d{2} / 46$"),
    re.compile(r"^C H A P TE R"),
    re.compile(r"^— 全书完 —"),
    re.compile(r"^《模拟电路》复习题"),
    re.compile(r"^建议二刷"),
]


# ---------------------------------------------------------------------------
# 1.  Answer / explanation PDF
# ---------------------------------------------------------------------------

def _pdf_chapter_ranges(doc):
    toc = [row for row in doc.get_toc() if row[1].startswith("第")]
    out = []
    for i, (_, title, p1) in enumerate(toc):
        start = p1 - 1
        end = toc[i + 1][2] - 1 if i + 1 < len(toc) else len(doc)
        name = title.split(" ", 1)[1] if " " in title else title
        out.append((name, start, end))
    return out


def _pdf_lines(doc, start, end, chapter_name):
    items = []
    for pno in range(start, end):
        for raw in doc[pno].get_text().splitlines():
            s = raw.strip()
            if not s:
                continue
            if s == chapter_name:
                continue
            if any(r.search(s) for r in SKIP_LINE_RES):
                continue
            items.append((s, pno + 1))
    # drop the chapter intro before the first section heading
    for i, (s, _) in enumerate(items):
        if re.match(r"^[一二三四]、", s):
            return items[i:]
    return []


def _split_explain(lines):
    """Given lines that begin with 解析 (maybe glued), return explanation text."""
    if not lines:
        return ""
    first = lines[0]
    if first == "解析":
        return "\n".join(lines[1:]).strip()
    if first.startswith("解析"):
        return (first[2:].lstrip(" 　：:·.") + ("\n" + "\n".join(lines[1:]) if len(lines) > 1 else "")).strip()
    for i, s in enumerate(lines):
        if s == "解析" or s.startswith("解析"):
            return _split_explain(lines[i:])
    return "\n".join(lines).strip()


def _parse_pdf_question(lines, typ):
    if typ == "选择":
        ai = next((i for i, s in enumerate(lines) if s == "答案" or s.startswith("答案")), None)
        if ai is None:
            return None, "没有答案标记"
        stem = "\n".join(lines[:ai]).strip()
        rest = lines[ai + 1:]
        ei = next((j for j, s in enumerate(rest) if s == "解析" or s.startswith("解析")), None)
        if ei is None:
            ans_lines, expl_lines = rest, []
        else:
            ans_lines, expl_lines = rest[:ei], rest[ei:]
        ans_text = " ".join(x.strip() for x in ans_lines).strip()
        m = re.match(r"^([A-D])\s*[．.、:：]\s*(.*)$", ans_text, re.S)
        if not m:
            return None, "无法切出答案字母：" + ans_text[:80]
        return {
            "stem": stem, "answer": m.group(1),
            "answer_text": m.group(2).strip(), "analysis": _split_explain(expl_lines),
        }, None

    if typ == "判断":
        ai = next((i for i, s in enumerate(lines) if s in ("√", "×")), None)
        if ai is None:
            return None, "没有 √/×"
        return {
            "stem": "\n".join(lines[:ai]).strip(),
            "answer": lines[ai] == "√",
            "analysis": _split_explain(lines[ai + 1:]),
        }, None

    if typ == "填空":
        ai = next((i for i, s in enumerate(lines) if s == "答案" or s.startswith("答案")), None)
        if ai is None:
            return None, "没有答案标记"
        stem = "\n".join(lines[:ai]).strip()
        rest = lines[ai + 1:]
        ei = next((j for j, s in enumerate(rest) if s == "解析" or s.startswith("解析")), None)
        if ei is None:
            ans_lines, expl_lines = rest, []
        else:
            ans_lines, expl_lines = rest[:ei], rest[ei:]
        ans_text = " ".join(x.strip() for x in ans_lines).strip()
        return {
            "stem": stem, "answer_text": ans_text,
            "analysis": _split_explain(expl_lines),
        }, None

    return None, "分析计算题（本版不收录）"


def parse_pdf(pdf_path):
    doc = pymupdf.open(str(pdf_path))
    out = []
    for ci, (chapter_name, start, end) in enumerate(_pdf_chapter_ranges(doc)):
        lines = _pdf_lines(doc, start, end, chapter_name)
        i = 0
        while i < len(lines):
            m = re.match(r"^([一二三四])、\s*(.+)$", lines[i][0])
            if not m:
                i += 1
                continue
            secname = m.group(2).strip()
            i += 1
            if i >= len(lines):
                break
            cm = re.match(r"^(\d+)\s*题$", lines[i][0])
            if not cm:
                i += 1
                continue
            want = int(cm.group(1))
            i += 1
            qs = []
            cur = None
            while i < len(lines) and not re.match(r"^[一二三四]、", lines[i][0]):
                active_no = len(qs) + (1 if cur is None else 2)
                if lines[i][0] == f"{active_no:02d}":
                    if cur is not None:
                        qs.append(cur)
                    cur = {"num": active_no, "page": lines[i][1], "lines": []}
                elif cur is not None:
                    cur["lines"].append(lines[i][0])
                i += 1
            if cur is not None:
                qs.append(cur)
            if len(qs) != want:
                raise RuntimeError(f"{chapter_name} / {secname}: wanted {want}, got {len(qs)}")

            ctype = {"选择题": "choice", "判断题": "judge", "填空题": "fill",
                     "分析计算题": "calc"}.get(secname, secname)
            if ctype == "calc":
                continue
            for q in qs:
                data, err = _parse_pdf_question(q["lines"], secname[:2])
                if err:
                    raise RuntimeError(f"{chapter_name} {secname} {q['num']}: {err}")
                out.append({
                    "chapter": ci + 1,
                    "chapter_name": chapter_name,
                    "type": ctype,
                    "num": q["num"],
                    "page": q["page"],
                    **data,
                })
    return out


# ---------------------------------------------------------------------------
# 2.  Original DOCX: options + figures
# ---------------------------------------------------------------------------

def _docx_linear_with_markers(doc):
    """Return document-order text, with unique markers for each image placement."""
    parts = []
    shapes = []
    for child in doc.element.body.iterchildren():
        if child.tag == qn("w:p"):
            par = Paragraph(child, doc)
            text = par.text.replace("\t", " ")
            markers = []
            for blip in child.iter(qn("a:blip")):
                rid = blip.get(qn("r:embed"))
                idx = len(shapes)
                shapes.append({"idx": idx, "rid": rid})
                markers.append(f"⟦IMG:{idx}⟧")
            pieces = []
            if text.strip():
                pieces.append(text)
            pieces.extend(markers)
            if pieces:
                parts.append("\n".join(pieces))
        elif child.tag == qn("w:tbl"):
            table = Table(child, doc)
            for row in table.rows:
                seen = []
                for cell in row.cells:
                    t = cell.text.replace("\t", " ").strip()
                    if t and t not in seen:
                        seen.append(t)
                if seen:
                    parts.append(" \n".join(seen))
    text = "\n".join(parts)
    # split section headings that lost their leading newline in the Word file
    text = re.sub(r"(?<!^)(?=[一二三四]、\s*(?:选择题|判断题|填空题|分析计算题))", "\n", text)
    text = re.sub(r"\n{2,}", "\n", text)
    return text, shapes


def _clean_option(text, fix):
    text = fix(text)
    text = re.sub(r"\s+", " ", text).strip()
    # The answer field of the original Word file is sometimes glued to the last option.
    text = re.sub(r"\s*[（(]\s*[）)）]\s*$", "", text).strip()
    while text and text[-1] in "）)":
        if (text.count("（") + text.count("(")) < (text.count("）") + text.count(")")):
            text = text[:-1].rstrip()
        else:
            break
    text = text.rstrip("。；; ").strip()
    return text


def parse_docx(docx_path):
    doc = Document(str(docx_path))
    linear, shapes = _docx_linear_with_markers(doc)
    heads = list(re.finditer(r"(?m)^([一二三四])、\s*(选择题|判断题|填空题|分析计算题)\s*$", linear))
    if len(heads) != 27:
        raise RuntimeError(f"DOCX section count {len(heads)} != 27")

    out_choices = []
    out_images = defaultdict(list)  # (chapter, section, num) -> [shape_idx...]

    for hi, hm in enumerate(heads):
        end = heads[hi + 1].start() if hi + 1 < len(heads) else len(linear)
        segment = linear[hm.end():end]
        marks = list(re.finditer(r"(?m)^\s*(\d{1,2})\s*[.．]\s*", segment))
        blocks = []
        for i, m in enumerate(marks):
            body = segment[m.end(): marks[i + 1].start() if i + 1 < len(marks) else len(segment)].strip()
            blocks.append((int(m.group(1)), body))
        if [n for n, _ in blocks] != list(range(1, len(blocks) + 1)):
            raise RuntimeError(f"DOCX question numbering is not sequential in section {hi}")

        sec_choices = []
        chapter = 7 if hi >= 24 else hi // 4 + 1
        for num, body in blocks:
            imgs = [int(x) for x in re.findall(r"⟦IMG:(\d+)⟧", body)]
            clean = re.sub(r"\s*⟦IMG:\d+⟧\s*", " ", body).strip()
            if imgs:
                out_images[(chapter, hm.group(2), num)] = imgs
            if hm.group(2) != "选择题":
                continue
            options = []
            # option markers: A． / B. / C、 / D:  – avoid matches in formulas
            for m in re.finditer(r"(?<![A-Za-z0-9_])([A-D])\s*[．.、:：]\s*", clean):
                start = m.end()
                nxt = re.search(r"(?<![A-Za-z0-9_])([A-D])\s*[．.、:：]\s*", clean[start:])
                stop = start + nxt.start() if nxt else len(clean)
                options.append((m.group(1), clean[start:stop].strip()))
            sec_choices.append({"chapter": chapter, "num": num, "body": clean,
                                "options": options})
        out_choices.extend(sec_choices)

    return out_choices, out_images, shapes, doc


def _docx_part_name(doc, rid):
    return Path(str(doc.part.related_parts[rid].partname)).name


def _similarity(a, b):
    import difflib
    n = lambda s: re.sub(r"[\s，。；：、（）()《》<>【】\"'“”‘’？?！!—\-–~～＋+＝=]", "", s or "").lower()
    return difflib.SequenceMatcher(None, n(a), n(b)).ratio()


# ---------------------------------------------------------------------------
# 3.  Fill answers / text helpers
# ---------------------------------------------------------------------------

def split_top_level(s, sep):
    out, cur, depth = [], "", 0
    for ch in s:
        if ch in "（(":
            depth += 1
        elif ch in "）)":
            depth = max(0, depth - 1)
        if ch == sep and depth == 0:
            out.append(cur.strip())
            cur = ""
        else:
            cur += ch
    out.append(cur.strip())
    return [x for x in out if x]


FILL_OVERRIDES = {
    (1, 15): ["PNP", "NPN符号的发射极箭头向外", "PNP符号的发射极箭头向内（按题干依次对应NPN、PNP）"],
    (1, 16): ["NPN", "PNP符号的发射极箭头向内", "NPN符号的发射极箭头向外（按题干依次对应PNP、NPN）"],
    (1, 18): ["VC", "VB", "VE"],
    (3, 10): ["IBQ", "UCEQ（完整还常用ICQ，ICQ＝βIBQ）"],
}

SYMBOL_FIXES = {
    "\uf06d": "μ",  # Symbol-font mu in “5 μs” from the old Word file
    "\uf062": "β",
    "\uf0b1": "±",
    "\uf0c5": "⊕",
    "\u00a0": " ",
}


def fix_symbols(s):
    for a, b in SYMBOL_FIXES.items():
        s = s.replace(a, b)
    return s


def esc(s):
    return html.escape(s, quote=False)


def fill_blanks(q):
    """Return list of answer parts; the original numbering is already in q.num."""
    parts = split_top_level(q["answer_text"], "；")
    n = len(re.findall(r"_+", q["stem"]))
    if (q["chapter"], q["num"]) in FILL_OVERRIDES:
        parts = FILL_OVERRIDES[(q["chapter"], q["num"])]
    if len(parts) != n:
        raise RuntimeError(f"fill {q['chapter']}-{q['num']}: blanks {n} != answers {len(parts)}")
    return parts


# ---------------------------------------------------------------------------
# 4.  Build final bank
# ---------------------------------------------------------------------------

def build_bank(pdf_path, docx_path):
    pdf_qs = parse_pdf(pdf_path)
    docx_choices, docx_images, shapes, doc = parse_docx(docx_path)
    if len(pdf_qs) != 361 or Counter(q["type"] for q in pdf_qs) != {
        "choice": 150, "judge": 100, "fill": 111}:
        raise RuntimeError("Unexpected PDF question counts")

    # convert DOCX choice data into lookup by (chapter, number)
    choice_by_key = {(c["chapter"], c["num"]): c for c in docx_choices}
    # all 150 must line up with the PDF choice questions
    pdf_choice = [q for q in pdf_qs if q["type"] == "choice"]
    for q in pdf_choice:
        c = choice_by_key.get((q["chapter"], q["num"]))
        if c is None:
            raise RuntimeError(f"no DOCX options for choice {q['chapter']}-{q['num']}")
        labels = [o[0] for o in c["options"]]
        if q["answer"] not in labels:
            raise RuntimeError(f"answer letter missing in DOCX options: {q['chapter']}-{q['num']}")

    # map the shape index to the actual original image file name
    def image_name(shape_idx):
        rid = shapes[shape_idx]["rid"]
        return _docx_part_name(doc, rid)

    # Copy figures to the site.  We use the original file names (image1.jpg etc.).
    used_names = set()
    fig_map = {}  # (chapter, type, num) -> [filename]
    for (chapter, section, num), ids in docx_images.items():
        ctype = {"选择题": "choice", "判断题": "judge", "填空题": "fill",
                 "分析计算题": "calc"}.get(section)
        if ctype not in ("choice", "fill", "judge"):
            continue
        if not any(q["chapter"] == chapter and q["num"] == num and q["type"] == ctype for q in pdf_qs):
            continue  # calculation figures are intentionally not part of the quiz
        names = []
        for sid in ids:
            nm = image_name(sid)
            if nm not in names:
                names.append(nm)
            used_names.add(nm)
        fig_map[(chapter, ctype, num)] = names

    # The oscilloscope screen is shared by chapter 7 choices 3–6 ("同上图" / "同图").
    # All four questions refer to the same screenshot; the DOCX only anchors it
    # twice, so make the sharing explicit.
    shared7 = fig_map.get((7, "choice", 4))
    if shared7:
        for n in (3, 5):
            fig_map.setdefault((7, "choice", n), list(shared7))

    OUT_ASSETS.mkdir(parents=True, exist_ok=True)
    for old in OUT_ASSETS.glob("*"):
        if old.is_file():
            old.unlink()
    for nm in sorted(used_names):
        # find the part by its basename through any shape that points to it
        found = None
        for sh in shapes:
            if _docx_part_name(doc, sh["rid"]) == nm:
                found = sh["rid"]
                break
        if found is None:
            raise RuntimeError("image part not found: " + nm)
        (OUT_ASSETS / nm).write_bytes(doc.part.related_parts[found].blob)

    questions = []
    for q in pdf_qs:
        rec = {
            "id": f"ch{q['chapter']}-{q['type']}-{q['num']:02d}",
            "code": f"原题 {q['num']:02d}",
            "num": q["num"],
            "type": q["type"],
            "chapter": q["chapter"],
            "page": q["page"],
            "figures": [f"assets/q/{n}" for n in fig_map.get((q["chapter"], q["type"], q["num"]), [])],
        }
        stem = fix_symbols(re.sub(r"\s+", " ", q["stem"]).strip())
        if q["type"] == "choice":
            raw_opts = choice_by_key[(q["chapter"], q["num"])]["options"]
            opts = []
            for label, text in raw_opts:
                t = _clean_option(text, fix_symbols)
                opts.append({"label": label, "html": esc(t)})
            rec.update({
                "stem": esc(stem),
                "options": opts,
                "answer": q["answer"],
                "answerText": q["answer_text"],
                "analysis": q["analysis"],
            })
        elif q["type"] == "judge":
            rec.update({
                "stem": esc(stem),
                "answer": q["answer"],
                "answerText": "正确" if q["answer"] else "错误",
                "analysis": q["analysis"],
            })
        else:
            parts = fill_blanks(q)
            cnt = 0

            def repl(m):
                nonlocal cnt
                cnt += 1
                return (f'<span class="blank-slot" data-blank="{cnt}">'
                        f'{cnt}</span>')

            stem_html = re.sub(r"_+", repl, esc(stem))
            if cnt != len(parts):
                raise RuntimeError(f"HTML blank count mismatch {q['chapter']}-{q['num']}")
            rec.update({
                "stem": stem_html,
                "blanks": [esc(p) for p in parts],
                "analysis": q["analysis"],
            })
        questions.append(rec)

    # order: per chapter choice -> judge -> fill (original paper order)
    questions.sort(key=lambda r: (r["chapter"], {"choice": 0, "judge": 1, "fill": 2}[r["type"]], r["num"]))

    meta = {
        "title": "模拟电路 · 期末刷题台",
        "source": "《模拟电路》复习题（含答案与解析）",
        "note": "选择 / 填空 / 判断按 7 章整理，答案与解析按原书录入；不含 40 道分析计算题。",
        "excluded": 40,
    }
    return {"meta": meta, "chapters": CHAPTERS, "questions": questions}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", nargs="?", default=str(DEFAULT_PDF))
    ap.add_argument("docx", nargs="?", default=str(DEFAULT_DOCX))
    args = ap.parse_args()

    bank = build_bank(args.pdf, args.docx)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(bank, ensure_ascii=False, indent=2), encoding="utf-8")
    compact = json.dumps(bank, ensure_ascii=False, separators=(",", ":"))
    OUT_JS.write_text("window.ANALOG_BANK = " + compact + ";\n", encoding="utf-8")

    by_ch = Counter(q["chapter"] for q in bank["questions"])
    by_type = Counter(q["type"] for q in bank["questions"])
    print("questions:", len(bank["questions"]), by_type)
    print("by chapter:", dict(sorted(by_ch.items())))
    print("images used:", len(list(OUT_ASSETS.glob("*"))))
    print("wrote", OUT_JSON)
    print("wrote", OUT_JS)


if __name__ == "__main__":
    main()
