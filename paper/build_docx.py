"""Builds the Word version of the paper from the HTML source and the PDF figures.
Run after the PDF is built:
    python -m pip install python-docx beautifulsoup4 pymupdf
    python paper/build_docx.py
Outputs paper/Metacognitive_AI_Tutor_Paper.docx
"""
import os
import re
import subprocess
import sys

from bs4 import BeautifulSoup, NavigableString, Tag
import pymupdf
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(HERE, "Metacognitive_AI_Tutor_Paper.html")
PDF = os.path.join(HERE, "Metacognitive_AI_Tutor_Paper.pdf")
DOCX = os.path.join(HERE, "Metacognitive_AI_Tutor_Paper.docx")
FIG1 = os.path.join(HERE, "fig1_architecture.png")
FIG2 = os.path.join(HERE, "fig2_results.png")

SERIF = "Times New Roman"


# ---------- 1. Crop the two figures from the PDF at high resolution ----------

def crop_figures():
    pdf = pymupdf.open(PDF)

    page = pdf[0]
    words = page.get_text("words")
    top = next(w for w in words if w[4].startswith("Presentation"))
    cap = max((w for w in words if w[4] == "Fig."), key=lambda w: w[1])
    clip = pymupdf.Rect(30, top[1] - 16, page.rect.width - 30, cap[1] - 4)
    page.get_pixmap(matrix=pymupdf.Matrix(4, 4), clip=clip).save(FIG1)

    page = pdf[3]
    words = page.get_text("words")
    cap = max((w for w in words if w[4] == "Fig."), key=lambda w: w[1])
    half = page.rect.width / 2
    # The chart starts at the In-course bar below the table; the table also has that word.
    start = max((w for w in words if w[4].startswith("In-course") and w[0] > half and w[1] < cap[1]), key=lambda w: w[1])
    chart = [w for w in words if w[0] > half and start[1] - 2 <= w[1] < cap[1]]
    x0 = min(w[0] for w in chart) - 2
    x1 = max(w[2] for w in chart) + 2
    y0 = start[1] - 3
    y1 = cap[1] - 3
    page.get_pixmap(matrix=pymupdf.Matrix(4, 4), clip=pymupdf.Rect(x0, y0, x1, y1)).save(FIG2)
    pdf.close()


# ---------- 2. Small docx helpers ----------

def set_cell_border(cell, **kwargs):
    tcPr = cell._tc.get_or_add_tcPr()
    borders = tcPr.first_child_found_in("w:tcBorders")
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tcPr.append(borders)
    for edge in ("top", "bottom", "left", "right"):
        if edge in kwargs:
            edge_data = kwargs.get(edge)
            tag = f"w:{edge}"
            el = borders.find(qn(tag))
            if el is None:
                el = OxmlElement(tag)
                borders.append(el)
            for key in ("sz", "val", "color", "space"):
                if key in edge_data:
                    el.set(qn(f"w:{key}"), str(edge_data[key]))


def set_cell_margins(table, left=60, right=60):
    tblPr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for side, val in (("top", 10), ("left", left), ("bottom", 10), ("right", right)):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), str(val))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tblPr.append(mar)


def set_table_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge, sz in (("top", 12), ("bottom", 12), ("left", 0), ("right", 0), ("insideH", 0), ("insideV", 0)):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single" if sz else "none")
        el.set(qn("w:sz"), str(sz))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "111111")
        borders.append(el)
    tblPr.append(borders)


def set_columns(section, num, space=340):
    sectPr = section._sectPr
    cols = sectPr.xpath("./w:cols")
    if cols:
        el = cols[0]
    else:
        el = OxmlElement("w:cols")
        sectPr.append(el)
    el.set(qn("w:num"), str(num))
    el.set(qn("w:space"), str(space))


def set_margins(section):
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(1.25)
    section.bottom_margin = Cm(1.35)
    section.left_margin = Cm(1.25)
    section.right_margin = Cm(1.25)


def fmt(par, size=9.6, align=WD_ALIGN_PARAGRAPH.JUSTIFY, before=0, after=2.6, indent=0.0, hanging=0.0, line=1.06, keep=False, italic=False, bold=False):
    pf = par.paragraph_format
    pf.alignment = align
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    pf.line_spacing = line
    pf.first_line_indent = Cm(indent) if indent else None
    if hanging:
        pf.left_indent = Cm(hanging)
        pf.first_line_indent = Cm(-hanging)
    pf.keep_with_next = keep
    pf.widow_control = True
    return par


def add_inline(par, node, size, bold=False, italic=False, mono=False):
    if isinstance(node, NavigableString):
        text = re.sub(r"\s+", " ", str(node))
        if not text.strip():
            return
        run = par.add_run(text)
        run.font.size = Pt(size)
        run.font.name = "Consolas" if mono else SERIF
        run.bold = bold
        run.italic = italic
        return
    if not isinstance(node, Tag):
        return
    name = node.name
    b = bold or name in ("b", "strong")
    i = italic or name in ("em", "i")
    m = mono or name == "code"
    sub = name == "sub"
    work = node
    if sub:
        # Subscript text such as L0: small lowered run.
        text = node.get_text()
        run = par.add_run(text)
        run.font.size = Pt(size - 1)
        run.font.name = "Consolas" if m else SERIF
        run.font.subscript = True
        run.bold = b
        run.italic = i
        return
    for child in work.children:
        add_inline(par, child, size, b, i, m)


# ---------- 3. Build the document ----------

def build():
    crop_figures()
    soup = BeautifulSoup(open(HTML, encoding="utf-8").read(), "html.parser")
    doc = Document()

    style = doc.styles["Normal"]
    style.font.name = SERIF
    style.font.size = Pt(9.6)
    style.element.rPr.rFonts.set(qn("w:eastAsia"), SERIF)
    style.paragraph_format.space_after = Pt(0)

    sec0 = doc.sections[0]
    set_margins(sec0)
    set_columns(sec0, 1)

    # Title
    p = doc.add_paragraph()
    fmt(p, size=18, align=WD_ALIGN_PARAGRAPH.CENTER, after=6, line=1.02)
    r = p.add_run(soup.h1.get_text(" ", strip=True))
    r.font.size = Pt(18)
    r.font.name = SERIF

    # Authors
    for author in soup.select(".author"):
        p = doc.add_paragraph()
        fmt(p, size=10.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=0, line=1.02)
        nm = author.select_one(".name")
        r = p.add_run(nm.get_text(strip=True))
        r.italic = True
        r.font.size = Pt(11)
        r.font.name = SERIF
        for aff in author.select(".aff"):
            p = doc.add_paragraph()
            fmt(p, size=9, align=WD_ALIGN_PARAGRAPH.CENTER, after=0, line=1.02)
            r = p.add_run(aff.get_text(strip=True))
            r.font.size = Pt(9)
            r.font.name = SERIF
        mail = author.select_one(".mail")
        if mail:
            p = doc.add_paragraph()
            fmt(p, size=8.6, align=WD_ALIGN_PARAGRAPH.CENTER, after=4, line=1.02)
            r = p.add_run(mail.get_text(strip=True))
            r.font.size = Pt(8.6)
            r.font.name = "Consolas"

    # Abstract and index terms
    for src in soup.select(".abstract-box p"):
        p = doc.add_paragraph()
        fmt(p, size=9, after=3, line=1.06)
        lab = src.select_one(".lab")
        if lab:
            r = p.add_run(lab.get_text() + " ")
            r.bold = True
            r.italic = True
            r.font.size = Pt(9)
            r.font.name = SERIF
            lab.extract()
        add_inline(p, src, 9)

    # Figure 1 full width, as in the PDF
    p = doc.add_paragraph()
    fmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, before=4, after=2, keep=True)
    p.add_run().add_picture(FIG1, width=Cm(17.5))
    p = doc.add_paragraph()
    fmt(p, size=8.2, align=WD_ALIGN_PARAGRAPH.CENTER, after=6, line=1.0)
    cap = soup.select_one("figcaption")
    add_inline(p, cap, 8.2)

    # Body in two columns
    sec1 = doc.add_section(WD_SECTION.CONTINUOUS)
    set_margins(sec1)
    set_columns(sec1, 2)

    cols = soup.select_one(".cols")
    pending_caption = None
    figure_no = 1
    after_heading = False

    for node in cols.children:
        if not isinstance(node, Tag):
            continue
        cls = node.get("class") or []
        if node.name == "h2":
            p = doc.add_paragraph()
            fmt(p, size=9.4, align=WD_ALIGN_PARAGRAPH.CENTER, before=7, after=2.5, line=1.0, keep=True)
            r = p.add_run(node.get_text(" ", strip=True).upper())
            r.font.size = Pt(9.4)
            r.font.name = SERIF
            after_heading = True
        elif node.name == "h3":
            p = doc.add_paragraph()
            fmt(p, size=9.4, align=WD_ALIGN_PARAGRAPH.LEFT, before=4, after=1.5, line=1.0, keep=True)
            add_inline(p, node, 9.4, italic=True)
            after_heading = True
        elif node.name == "p":
            p = doc.add_paragraph()
            fmt(p, size=9.6, after=2.4, indent=0 if after_heading else 0.32, line=1.05)
            add_inline(p, node, 9.6)
            after_heading = False
        elif node.name == "div" and "eq" in cls:
            p = doc.add_paragraph()
            fmt(p, size=9.4, align=WD_ALIGN_PARAGRAPH.CENTER, before=1, after=3, line=1.0)
            add_inline(p, node, 9.4)
            after_heading = False
        elif node.name == "ol" and "tight" in cls:
            for i, li in enumerate(node.find_all("li", recursive=False), 1):
                p = doc.add_paragraph()
                fmt(p, size=9.6, after=1.8, line=1.05, hanging=0.55)
                r = p.add_run(f"{i}.\t")
                r.font.size = Pt(9.6)
                r.font.name = SERIF
                add_inline(p, li, 9.6)
            after_heading = False
        elif node.name == "div" and "tcap" in cls:
            pending_caption = node.get_text(" ", strip=True)
        elif node.name == "table":
            if pending_caption:
                p = doc.add_paragraph()
                fmt(p, size=8.1, align=WD_ALIGN_PARAGRAPH.CENTER, before=5, after=2, line=1.0, keep=True)
                r = p.add_run(pending_caption)
                r.font.size = Pt(8.1)
                r.font.name = SERIF
                pending_caption = None
            rows = node.find_all("tr")
            n_cols = max(len(r.find_all(["th", "td"])) for r in rows)
            table = doc.add_table(rows=len(rows), cols=n_cols)
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            table.autofit = False
            set_table_borders(table)
            # Fixed column widths: every column fits its longest word, the rest is shared by text length.
            set_cell_margins(table)
            grid = [[c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])] for tr in rows]
            total_w = 8.25
            base, extra = [], []
            for ci in range(n_cols):
                cell_texts = [r[ci] if ci < len(r) else "" for r in grid]
                longest = max(len(t) for t in cell_texts)
                longest_word = max((max((len(w) for w in t.split()), default=0)) for t in cell_texts)
                need = min(4.6, 0.175 * longest_word + 0.30)
                want = min(6.0, 0.155 * min(longest, 36) + 0.30)
                base.append(need)
                extra.append(max(0.0, want - need))
            spare = max(0.0, total_w - sum(base))
            extra_sum = sum(extra) or 1.0
            widths = [Cm(min(total_w, b + spare * (e / extra_sum))) for b, e in zip(base, extra)]
            for ci, w in enumerate(widths):
                table.columns[ci].width = w
            for ri, tr in enumerate(rows):
                cells = tr.find_all(["th", "td"])
                # A row never splits across pages, and every row but the last stays with the next one.
                trPr = table.rows[ri]._tr.get_or_add_trPr()
                cant = OxmlElement("w:cantSplit")
                trPr.append(cant)
                for ci, cell_src in enumerate(cells):
                    cell = table.cell(ri, ci)
                    cell.width = widths[ci]
                    par = cell.paragraphs[0]
                    txt = cell_src.get_text(" ", strip=True)
                    is_head = cell_src.name == "th"
                    align = WD_ALIGN_PARAGRAPH.RIGHT if "num" in (cell_src.get("class") or []) and not is_head and re.match(r"^[\d.]+$", txt) else WD_ALIGN_PARAGRAPH.LEFT
                    fmt(par, size=8, align=align, after=0.5, line=1.0, keep=ri < len(rows) - 1)
                    run = par.add_run(txt)
                    run.font.size = Pt(8)
                    run.font.name = SERIF
                    run.bold = is_head or txt in ("All questions", "35", "34", "97.1")
                    if is_head:
                        set_cell_border(cell, bottom={"sz": 8, "val": "single", "color": "111111"})
            # small space after the table
            p = doc.add_paragraph()
            fmt(p, size=2, after=0, line=1.0)
            after_heading = False
        elif node.name == "figure":
            p = doc.add_paragraph()
            fmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, before=4, after=2, line=1.0, keep=True)
            p.add_run().add_picture(FIG2 if figure_no == 1 else None, width=Cm(8.7))
            figure_no += 1
            figcap = node.select_one("figcaption")
            if figcap:
                p = doc.add_paragraph()
                fmt(p, size=8.2, align=WD_ALIGN_PARAGRAPH.CENTER, after=4, line=1.0)
                add_inline(p, figcap, 8.2)
            after_heading = False
        elif node.name == "div" and "refs" in cls:
            for rp in node.find_all("p", recursive=False):
                p = doc.add_paragraph()
                fmt(p, size=8.3, after=1.6, line=1.04, hanging=0.45)
                add_inline(p, rp, 8.3)
            after_heading = False

    doc.save(DOCX)
    print("saved", DOCX, os.path.getsize(DOCX), "bytes")


if __name__ == "__main__":
    build()
