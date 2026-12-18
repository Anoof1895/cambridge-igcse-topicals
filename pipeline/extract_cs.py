"""
Cambridge IGCSE Computer Science (0478) Question Extractor (Subpart-Split):
- High-performance PyMuPDF document parser for 2023-2028 syllabus papers:
  * Paper 1: Computer Systems (75 marks, 1h 45m, non-calculator, Topics 1-6)
  * Paper 2: Algorithms, Programming and Logic (75 marks, 1h 45m, non-calculator, Topics 7-10)
- Splits multi-part questions by top-level subpart (q01a, q01b, ...), keeping sub-subparts
  ((i), (ii), (iii)) grouped inside their parent subpart:
  * Populates `subpart`, `parent_question`, `paper_id`, and `hasStem` in dataset_cs.json
  * Automatically prepends shared question stems (context prose, pseudocode, tables, diagrams)
    above subparts (b), (c), ... with a subtle horizontal divider so every subpart is self-contained
  * Standalone questions without subparts (e.g. tick-box MCQs, 15-mark scenario) stay whole (q01, q10)
  * Accurately sums official right-margin mark brackets [n] (ignoring pseudocode array indexing)
  * Trims pure dotted-writing-line continuation pages after counting trailing [15] mark tags
  * Saves per-question/subpart text into pipeline/cs_subpart_texts.json for accurate Gemini classification
- Renders 2.0x high-DPI crops into output/0478/questions/
"""

import os
import re
import sys
import json
from typing import Dict, Any, List, Optional, Tuple
from PIL import Image, ImageDraw
import pymupdf as fitz

from pipeline.syllabus import classify_question
from pipeline.batch_scanner import parse_cambridge_filename

# Force UTF-8 on Windows console
if sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


PAGE_CONTENT_TOP = 55.0
PAGE_CONTENT_BOTTOM_MARGIN = 34.0
HEADER_SAFE_Y = 98.0
CONTINUATION_SAFE_TOP = 55.0

CTRL_CHAR_PAT = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
TOP_BARCODE_GLYPH_PAT = re.compile(r"^\s*,[\s,\x00-\x09\x0b\x0c\x0e-\x1f]+,\s*$")
BOTTOM_2D_BARCODE_PAT = re.compile(r"[ĬĭĥĦĪīĊċÅÆĠġ]")

BARCODE_HEADER_IGNORE_PAT = re.compile(
    r"(?:\*\s*0000|\bDFD\b|DO\s+NOT\s+WRITE\s+IN\s+THIS\s+MARGIN|Calculators\s+must\s+not\s+be\s+used)",
    re.IGNORECASE,
)

FOOTER_PAT = re.compile(
    r"(?:©\s*UCLES|©\s*Cambridge|Turn\s+over|\b0478/\d{2}/|DC\s*\([A-Z/]+\)|Permission\s+to\s+reproduce)",
    re.IGNORECASE,
)

COPYRIGHT_DISCLAIMER_PAT = re.compile(
    r"(?:Permission to reproduce items|Copyright Acknowledgements Booklet|Cambridge International Education is the name of our awarding body|Cambridge Assessment International Education is part|To avoid the issue of disclosure)",
    re.IGNORECASE,
)

TOTAL_BRACKET_PAT = re.compile(r"\[Total:\s*\d+\]", re.IGNORECASE)
# Right-margin official mark bracket (never immediately preceded by an identifier/array char)
RIGHT_MARK_BRACKET_PAT = re.compile(r"(?<![A-Za-z0-9_\]])\[(\d{1,2})\](?!\s*[A-Za-z0-9_\[])")
DOTTED_LINE_ONLY_PAT = re.compile(r"^[\s\.\u2026_…\-]*(?:\[\d{1,2}\])?[\s\.\u2026_…\-]*$")

CS_SUBPART_TEXTS_FILE = os.path.join(os.path.dirname(__file__), "cs_subpart_texts.json")


def is_tick_one_box_mcq(text: str, total_marks: int) -> bool:
    """
    Returns True if a 1-mark Computer Science question/subpart is a 4-option
    A/B/C/D 'Tick (✓) one box' multiple-choice question.
    """
    if total_marks != 1 or not text:
        return False
    if not re.search(r"tick\s*\([^)]*\)\s*one\s*box", text, re.I):
        return False
    return all(re.search(rf"(?:^|\n)\s*{ch}\s+", text) for ch in ("A", "B", "C", "D"))


def _update_subpart_text_cache(entries: Dict[str, str]) -> None:
    """Merges extracted per-subpart texts into pipeline/cs_subpart_texts.json for Gemini classification."""
    if not entries:
        return
    existing: Dict[str, str] = {}
    if os.path.exists(CS_SUBPART_TEXTS_FILE):
        try:
            with open(CS_SUBPART_TEXTS_FILE, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except Exception:
            existing = {}
    existing.update(entries)
    tmp_path = CS_SUBPART_TEXTS_FILE + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(existing, f, indent=2, ensure_ascii=False)
    if os.path.exists(CS_SUBPART_TEXTS_FILE):
        os.replace(tmp_path, CS_SUBPART_TEXTS_FILE)
    else:
        os.rename(tmp_path, CS_SUBPART_TEXTS_FILE)


def stitch_stem_and_subpart(stem_img: Image.Image, sub_img: Image.Image) -> Image.Image:
    """
    Stitches a shared question stem above a subpart image (b, c, ...)
    with a subtle dashed divider bar so students see the shared context clearly.
    """
    divider_h = 22
    total_w = max(stem_img.width, sub_img.width)
    total_h = stem_img.height + divider_h + sub_img.height
    out = Image.new("RGB", (total_w, total_h), (255, 255, 255))
    out.paste(stem_img, (0, 0))

    draw = ImageDraw.Draw(out)
    mid_y = stem_img.height + divider_h // 2
    x = 24
    while x < total_w - 24:
        draw.line([(x, mid_y), (min(x + 12, total_w - 24), mid_y)], fill=(203, 213, 225), width=2)
        x += 20

    out.paste(sub_img, (0, stem_img.height + divider_h))
    return out


def is_appendix_or_blank_page(page: fitz.Page) -> bool:
    txt = CTRL_CHAR_PAT.sub("", page.get_text()).strip()
    if len(txt) < 15:
        return True
    lower_txt = txt.lower()
    if "blank page" in lower_txt and len(txt) < 400:
        return True
    if "additional page" in lower_txt and "if you use" in lower_txt:
        return True
    if re.search(r"\[\d{1,2}\]", txt) or re.search(r"^\s*\d{1,2}\s+[A-Z(]", txt, re.M):
        return False
    sentinels = [
        "permission to reproduce",
        "copyright acknowledgements",
        "to avoid the issue of disclosure",
    ]
    return any(s in lower_txt for s in sentinels)


def get_footer_boundary(page: fitz.Page) -> float:
    """
    Finds the vertical y-coordinate where running footers begin using line-level spans.
    Strips '[Turn over]', page numbers, '0478/...' code lines, '© UCLES/Cambridge', and 2D barcodes.
    """
    rect = page.rect
    ph = rect.height
    max_allowed_y1 = ph - PAGE_CONTENT_BOTTOM_MARGIN
    cutoff_y = max_allowed_y1

    d = page.get_text("dict")
    for blk in d.get("blocks", []):
        for ln in blk.get("lines", []):
            lx0, ly0, lx1, ly1 = ln["bbox"]
            if ly0 <= ph * 0.85:
                continue
            raw_txt = "".join(s.get("text", "") for s in ln.get("spans", ""))
            txt = CTRL_CHAR_PAT.sub("", raw_txt).strip()
            if not txt:
                continue
            is_footer_line = (
                FOOTER_PAT.search(txt)
                or BARCODE_HEADER_IGNORE_PAT.search(txt)
                or BOTTOM_2D_BARCODE_PAT.search(raw_txt)
                or (ly0 > ph * 0.945 and rect.width * 0.40 < lx0 < rect.width * 0.60 and re.match(r"^\d{1,2}$", txt))
            )
            if is_footer_line:
                if re.fullmatch(r"\[?\s*Turn\s+over\s*\]?", txt, re.IGNORECASE):
                    cand = ly0 + 0.5
                elif BOTTOM_2D_BARCODE_PAT.search(raw_txt):
                    cand = ly0 - 0.5
                else:
                    cand = ly0 - 2.0
                if cand < cutoff_y:
                    cutoff_y = cand

    return min(max_allowed_y1, max(ph * 0.72, cutoff_y))


def is_dotted_writing_page(page: fitz.Page, y_min: float, y_max: float) -> bool:
    """
    Returns True if the slice [y_min, y_max] on a continuation page contains ONLY
    blank dotted writing lines (and optionally a trailing [15] mark tag), with no
    real question text, diagrams, or images.
    """
    rect = page.rect
    footer_y = get_footer_boundary(page)
    y_top = max(CONTINUATION_SAFE_TOP, y_min)
    y_bot = min(y_max, footer_y, rect.height - PAGE_CONTENT_BOTTOM_MARGIN)
    if y_bot <= y_top + 8.0:
        return True

    try:
        for img_info in page.get_image_info(xrefs=True):
            ibox = fitz.Rect(img_info["bbox"])
            if ibox.y0 >= HEADER_SAFE_Y and ibox.y0 >= y_top - 2.0 and ibox.y1 <= y_bot + 2.0:
                if ibox.width > 20.0 and ibox.height > 20.0:
                    return False
    except Exception:
        pass

    for dr in page.get_drawings():
        r = dr["rect"]
        if r.height > rect.height * 0.80:
            continue
        if r.y0 < HEADER_SAFE_Y or r.y0 >= y_bot or r.y1 <= y_top:
            continue
        if r.x1 <= 40.0 or r.x0 >= rect.width - 40.0:
            continue
        if r.height >= 12.0 and r.width >= 25.0:
            return False

    has_any_real_text = False
    d = page.get_text("dict")
    for blk in d.get("blocks", []):
        for ln in blk.get("lines", []):
            lx0, ly0, lx1, ly1 = ln["bbox"]
            if ly0 < y_top - 2.0 or ly0 >= y_bot:
                continue
            raw_txt = "".join(s.get("text", "") for s in ln.get("spans", ""))
            if ly1 <= 75.0 and TOP_BARCODE_GLYPH_PAT.match(raw_txt):
                continue
            if BOTTOM_2D_BARCODE_PAT.search(raw_txt) and ly0 > rect.height * 0.85:
                continue
            txt = CTRL_CHAR_PAT.sub("", raw_txt).strip()
            if not txt:
                continue
            if BARCODE_HEADER_IGNORE_PAT.search(txt) or FOOTER_PAT.search(txt) or COPYRIGHT_DISCLAIMER_PAT.search(txt):
                continue
            if ly1 <= 60.0 and re.match(r"^\d{1,2}$", txt):
                continue
            if DOTTED_LINE_ONLY_PAT.match(txt):
                continue
            has_any_real_text = True
            break
        if has_any_real_text:
            break

    return not has_any_real_text


class CSQPExtractor:
    def __init__(self, pdf_path: str, output_base_dir: str = "output/0478/questions", save_text_cache: bool = True):
        self.pdf_path = pdf_path
        self.meta = parse_cambridge_filename(pdf_path)
        if not self.meta:
            raise ValueError(f"Could not parse Cambridge filename metadata from: {pdf_path}")
        self.output_dir = output_base_dir
        self.save_text_cache = save_text_cache
        os.makedirs(self.output_dir, exist_ok=True)
        self.doc = fitz.open(pdf_path)

    def _has_real_content_above(self, page_idx: int, y_limit: float) -> bool:
        page = self.doc[page_idx]
        if y_limit <= PAGE_CONTENT_TOP + 8.0:
            return False
        for b in page.get_text("blocks"):
            if PAGE_CONTENT_TOP <= b[1] < y_limit - 6.0:
                raw = b[4]
                if b[3] <= 75.0 and TOP_BARCODE_GLYPH_PAT.match(raw):
                    continue
                txt = CTRL_CHAR_PAT.sub("", raw).strip()
                if not txt:
                    continue
                if BARCODE_HEADER_IGNORE_PAT.search(txt) or FOOTER_PAT.search(txt) or COPYRIGHT_DISCLAIMER_PAT.search(txt):
                    continue
                return True
        return False

    def _detect_top_level_subparts(
        self,
        q_num: int,
        start_p: int,
        start_y: float,
        q_ytop: float,
        full_end_p: int,
        full_end_y: float,
    ) -> List[Tuple[str, int, float, bool]]:
        """
        Detects sequential top-level subparts (a), (b), (c), ... inside a question span.
        Returns list of (letter, page_idx, y_top, is_inline_with_qnum).
        Strictly ignores sub-subparts (i), (ii), (iii) (indented at x0 ~ 95pt) and prose mentions.
        """
        subparts: List[Tuple[str, int, float, bool]] = []
        expected_ord = ord("a")

        for p in range(start_p, full_end_p + 1):
            page = self.doc[p]
            if p > start_p and is_appendix_or_blank_page(page):
                continue
            footer_lim = get_footer_boundary(page)
            y_lo = start_y - 4.0 if p == start_p else PAGE_CONTENT_TOP
            y_hi = min(full_end_y, footer_lim) if p == full_end_p else footer_lim

            d = page.get_text("dict")
            cand_lines: List[Tuple[float, float, bool, str]] = []
            for blk in d.get("blocks", []):
                if "lines" not in blk:
                    continue
                for ln in blk["lines"]:
                    lx0, ly0, lx1, ly1 = ln["bbox"]
                    if ly0 < y_lo or ly0 >= y_hi or lx0 > 82.0:
                        continue
                    raw_ltxt = "".join(s.get("text", "") for s in ln.get("spans", ""))
                    ltxt = CTRL_CHAR_PAT.sub("", raw_ltxt).strip()
                    if not ltxt:
                        continue
                    if BARCODE_HEADER_IGNORE_PAT.search(ltxt) or FOOTER_PAT.search(ltxt) or COPYRIGHT_DISCLAIMER_PAT.search(ltxt):
                        continue
                    first_sp = next(
                        (s for s in ln.get("spans", []) if CTRL_CHAR_PAT.sub("", s.get("text", "")).strip()),
                        None,
                    )
                    if not first_sp:
                        continue
                    sp_font = first_sp.get("font", "").lower()
                    is_bold = ("bold" in sp_font) or bool(first_sp.get("flags", 0) & 16) or ("allandnone" in sp_font)
                    sp_x0 = first_sp["bbox"][0]
                    cand_lines.append((ly0, sp_x0, is_bold, ltxt))

            cand_lines.sort(key=lambda x: (x[0], x[1]))
            for ly0, sp_x0, is_bold, ltxt in cand_lines:
                expected_char = chr(expected_ord)
                if not is_bold:
                    continue

                # Case A: Inline '(a)' on the question header line itself (e.g. '10 (a) Draw a flowchart...')
                if expected_char == "a" and p == start_p and abs(ly0 - q_ytop) < 8.0 and sp_x0 < 54.0:
                    if re.match(rf"^{q_num}\s+\(a\)(?:\s|$)", ltxt):
                        subparts.append(("a", p, ly0, True))
                        expected_ord += 1
                        continue

                # Case B: Standard top-level subpart '(a)', '(b)', ... at x0 ~ 72.3 (65..79pt)
                if 65.0 <= sp_x0 <= 79.0:
                    m_sub = re.match(r"^\(([a-z])\)(?:\s|$)", ltxt)
                    if m_sub and m_sub.group(1) == expected_char:
                        subparts.append((expected_char, p, ly0, False))
                        expected_ord += 1

        return subparts

    def _resolve_end_before(
        self, start_p: int, target_p: int, target_y: float
    ) -> Tuple[int, float]:
        """Computes the exact (end_p, end_y) immediately before (target_p, target_y)."""
        if target_p == start_p:
            return start_p, target_y - 4.0
        if self._has_real_content_above(target_p, target_y):
            return target_p, target_y - 4.0
        end_p = target_p - 1
        while end_p > start_p and is_appendix_or_blank_page(self.doc[end_p]):
            end_p -= 1
        return end_p, get_footer_boundary(self.doc[end_p])

    def _trim_trailing_dotted_pages(self, start_p: int, end_p: int, end_y: float) -> Tuple[int, float]:
        render_end_p = end_p
        render_end_y = end_y
        while render_end_p > start_p:
            if is_appendix_or_blank_page(self.doc[render_end_p]) or is_dotted_writing_page(
                self.doc[render_end_p], CONTINUATION_SAFE_TOP, render_end_y
            ):
                render_end_p -= 1
                render_end_y = get_footer_boundary(self.doc[render_end_p])
            else:
                break
        return render_end_p, render_end_y

    def extract_all(self) -> List[Dict[str, Any]]:
        year = self.meta["year"]
        num_pages = len(self.doc)
        results: List[Dict[str, Any]] = []
        subpart_texts_to_cache: Dict[str, str] = {}

        # 1. Discover primary numbered questions sequentially at the true left margin
        primary_qs: List[Tuple[int, int, float]] = []
        expected_q = 1
        header_pat = re.compile(r"^([1-9]|[1-2][0-9])(?:\s+|$)")

        for p_idx in range(1, num_pages):
            page = self.doc[p_idx]
            if is_appendix_or_blank_page(page):
                continue
            footer_lim = get_footer_boundary(page)
            d = page.get_text("dict")
            cand_blocks = []
            for blk in d.get("blocks", []):
                if "lines" not in blk:
                    continue
                bx0, by0, bx1, by1 = blk["bbox"]
                if bx0 >= 58.0 or by0 <= 55.0 or by0 >= footer_lim:
                    continue
                lines_txt = []
                first_sp = None
                for ln in blk["lines"]:
                    l_raw = "".join(s.get("text", "") for s in ln.get("spans", ""))
                    l_clean = CTRL_CHAR_PAT.sub("", l_raw).strip()
                    if l_clean:
                        lines_txt.append(l_clean)
                        if first_sp is None:
                            for s in ln.get("spans", []):
                                if CTRL_CHAR_PAT.sub("", s.get("text", "")).strip():
                                    first_sp = s
                                    break
                if not lines_txt or first_sp is None:
                    continue
                flat_txt = " ".join(lines_txt)
                if BARCODE_HEADER_IGNORE_PAT.search(flat_txt) or FOOTER_PAT.search(flat_txt) or COPYRIGHT_DISCLAIMER_PAT.search(flat_txt):
                    continue
                sp_font = first_sp.get("font", "").lower()
                is_bold = ("bold" in sp_font) or bool(first_sp.get("flags", 0) & 16) or ("allandnone" in sp_font)
                sp_x0 = first_sp["bbox"][0]
                cand_blocks.append((by0, sp_x0, is_bold, flat_txt))

            cand_blocks.sort(key=lambda item: (item[0], item[1]))
            for by0, sp_x0, is_bold, flat_txt in cand_blocks:
                if not is_bold or sp_x0 >= 54.0 or flat_txt.startswith("0"):
                    continue
                if re.match(r"^\d{1,2}\s*\(a\)\s*\(b\)", flat_txt):
                    continue
                m = header_pat.match(flat_txt)
                if m:
                    val = int(m.group(1))
                    if val == expected_q:
                        primary_qs.append((val, p_idx, by0))
                        expected_q += 1

        prev_end_info: Optional[Tuple[int, float]] = None

        for i, (q_num, q_pidx, q_ytop) in enumerate(primary_qs):
            next_q = primary_qs[i + 1] if i + 1 < len(primary_qs) else None
            start_p = q_pidx

            page_q_doc = self.doc[q_pidx]
            rect_q = page_q_doc.rect
            q_prev_bottom = PAGE_CONTENT_TOP
            if prev_end_info and prev_end_info[0] == q_pidx:
                q_prev_bottom = min(prev_end_info[1] + 4.0, q_ytop - 2.0)

            pre_drawings = [
                dr["rect"] for dr in page_q_doc.get_drawings()
                if dr["rect"].height < rect_q.height * 0.80
                and dr["rect"].x1 > 40.0 and dr["rect"].x0 < rect_q.width - 40.0
                and dr["rect"].y0 >= max(HEADER_SAFE_Y, q_prev_bottom - 2.0)
                and dr["rect"].y1 <= q_ytop + 4.0
                and dr["rect"].height >= 4.0 and dr["rect"].width > 10.0
            ]
            if pre_drawings:
                first_dr_y0 = min(r.y0 for r in pre_drawings)
                start_y = max(q_prev_bottom, max(PAGE_CONTENT_TOP, first_dr_y0 - 4.0))
            else:
                start_y = max(q_prev_bottom, max(PAGE_CONTENT_TOP, q_ytop - 4.0))

            if next_q:
                if next_q[1] == start_p:
                    full_end_p = start_p
                    full_end_y = max(start_y + 10.0, next_q[2] - 5.0)
                else:
                    full_end_p, full_end_y = self._resolve_end_before(start_p, next_q[1], next_q[2])
            else:
                full_end_p = num_pages - 1
                while full_end_p > start_p and is_appendix_or_blank_page(self.doc[full_end_p]):
                    full_end_p -= 1
                full_end_y = get_footer_boundary(self.doc[full_end_p])
                d_last = self.doc[full_end_p].get_text("dict")
                for blk in d_last.get("blocks", []):
                    for ln in blk.get("lines", []):
                        raw_ltxt = "".join(s.get("text", "") for s in ln.get("spans", ""))
                        ltxt = CTRL_CHAR_PAT.sub("", raw_ltxt).strip()
                        if COPYRIGHT_DISCLAIMER_PAT.search(ltxt) and ln["bbox"][1] > PAGE_CONTENT_TOP:
                            full_end_y = min(full_end_y, ln["bbox"][1] - 8.0)

            prev_end_info = (full_end_p, full_end_y)

            full_q_text = self._get_text_multi_page(start_p, start_y, full_end_p, full_end_y)
            if "removed from the question paper" in full_q_text.lower():
                continue

            ms_paper_id = self.meta["paper_id"].replace("_qp_", "_ms_")
            parent_q_id = f"{self.meta['paper_id']}_q{q_num:02d}"

            # Detect top-level subparts (a), (b), (c), ...
            subparts = self._detect_top_level_subparts(
                q_num=q_num,
                start_p=start_p,
                start_y=start_y,
                q_ytop=q_ytop,
                full_end_p=full_end_p,
                full_end_y=full_end_y,
            )

            # Case 1: Standalone question without subparts -> emit single whole-question record
            if len(subparts) == 0:
                total_marks = self._sum_official_marks(start_p, start_y, full_end_p, full_end_y)
                if total_marks <= 0:
                    total_marks = 6

                render_end_p, render_end_y = self._trim_trailing_dotted_pages(start_p, full_end_p, full_end_y)
                final_img = self._render_multi_page_crop(start_p, start_y, render_end_p, render_end_y)
                if not final_img:
                    continue

                q_text = self._get_text_multi_page(start_p, start_y, render_end_p, render_end_y)
                q_str = f"q{q_num:02d}"
                qid = f"{self.meta['paper_id']}_{q_str}"
                img_filename = f"{qid}.png"
                img_path = os.path.join(self.output_dir, img_filename)
                final_img.save(img_path, "PNG", optimize=True)

                topic, subtopic, is_obsolete = classify_question("0478", q_text, year=year)
                subpart_texts_to_cache[qid] = f"[Paper {self.meta['paper']}] {q_text}"[:1600]

                results.append({
                    "id": qid,
                    "paper_id": self.meta["paper_id"],
                    "subject": "0478",
                    "year": self.meta["year"],
                    "series": self.meta["series"],
                    "paper": self.meta["paper"],
                    "variant": self.meta["variant"],
                    "tier": self.meta["tier"],
                    "syllabus_era": self.meta["syllabus_era"],
                    "calculator_allowed": False,
                    "question_number": q_num,
                    "total_marks": total_marks,
                    "topic": topic,
                    "subtopic": subtopic,
                    "question_image_url": f"/output/0478/questions/{img_filename}",
                    "mark_scheme_image_url": f"/output/0478/mark_schemes/{ms_paper_id}_{q_str}.png",
                    "is_mcq": is_tick_one_box_mcq(q_text, total_marks),
                    "obsolete": is_obsolete,
                    "hasStem": False,
                })
                continue

            # Case 2: Multi-part question -> render shared stem (if any) and emit one record per subpart
            sub_a_letter, sub_a_p, sub_a_y, sub_a_inline = subparts[0]
            stem_img: Optional[Image.Image] = None
            stem_text = ""

            if not sub_a_inline and (sub_a_p > start_p or (sub_a_y - start_y) > 8.0):
                stem_end_p, stem_end_y = self._resolve_end_before(start_p, sub_a_p, sub_a_y)
                stem_end_p, stem_end_y = self._trim_trailing_dotted_pages(start_p, stem_end_p, stem_end_y)
                stem_img = self._render_multi_page_crop(start_p, start_y, stem_end_p, stem_end_y)
                stem_text = self._get_text_multi_page(start_p, start_y, stem_end_p, stem_end_y)

            all_sub_ids = [f"{self.meta['paper_id']}_q{q_num:02d}{sp[0]}" for sp in subparts]

            for sp_idx, (letter, sp_p, sp_y, is_inline) in enumerate(subparts):
                next_sub = subparts[sp_idx + 1] if sp_idx + 1 < len(subparts) else None

                if next_sub:
                    if next_sub[1] == sp_p:
                        sub_end_p = sp_p
                        sub_end_y = max(sp_y + 10.0, next_sub[2] - 4.0)
                    else:
                        sub_end_p, sub_end_y = self._resolve_end_before(sp_p, next_sub[1], next_sub[2])
                else:
                    sub_end_p = full_end_p
                    sub_end_y = full_end_y

                # Count marks strictly for this subpart (include stem range for first subpart just in case)
                if sp_idx == 0:
                    sub_marks = self._sum_official_marks(start_p, start_y, sub_end_p, sub_end_y)
                else:
                    sub_marks = self._sum_official_marks(sp_p, max(PAGE_CONTENT_TOP, sp_y - 2.0), sub_end_p, sub_end_y)
                if sub_marks <= 0:
                    sub_marks = 1

                # Trim trailing blank dotted-line pages
                render_start_p = start_p if sp_idx == 0 else sp_p
                render_start_y = start_y if sp_idx == 0 else max(PAGE_CONTENT_TOP, sp_y - 4.0)
                render_end_p, render_end_y = self._trim_trailing_dotted_pages(render_start_p, sub_end_p, sub_end_y)

                if sp_idx == 0:
                    # Seamless crop from question stem through end of subpart (a)
                    final_img = self._render_multi_page_crop(start_p, start_y, render_end_p, render_end_y)
                else:
                    sub_crop = self._render_multi_page_crop(sp_p, render_start_y, render_end_p, render_end_y)
                    if not sub_crop:
                        continue
                    if stem_img is not None:
                        final_img = stitch_stem_and_subpart(stem_img, sub_crop)
                    else:
                        final_img = sub_crop

                if not final_img:
                    continue

                sub_body_text = self._get_text_multi_page(sp_p, max(PAGE_CONTENT_TOP, sp_y - 2.0), render_end_p, render_end_y)
                combined_text = (f"Context stem: {stem_text}\nSubpart ({letter}): {sub_body_text}" if stem_text else sub_body_text).strip()

                q_str = f"q{q_num:02d}{letter}"
                qid = f"{self.meta['paper_id']}_{q_str}"
                img_filename = f"{qid}.png"
                img_path = os.path.join(self.output_dir, img_filename)
                final_img.save(img_path, "PNG", optimize=True)

                topic, subtopic, is_obsolete = classify_question("0478", combined_text, year=year)
                subpart_texts_to_cache[qid] = f"[Paper {self.meta['paper']}] {combined_text}"[:1600]

                results.append({
                    "id": qid,
                    "paper_id": self.meta["paper_id"],
                    "subject": "0478",
                    "year": self.meta["year"],
                    "series": self.meta["series"],
                    "paper": self.meta["paper"],
                    "variant": self.meta["variant"],
                    "tier": self.meta["tier"],
                    "syllabus_era": self.meta["syllabus_era"],
                    "calculator_allowed": False,
                    "question_number": q_num,
                    "subpart": letter,
                    "parent_question": parent_q_id,
                    "parent_question_id": parent_q_id,
                    "all_subparts": all_sub_ids,
                    "hasStem": stem_img is not None,
                    "total_marks": sub_marks,
                    "topic": topic,
                    "subtopic": subtopic,
                    "question_image_url": f"/output/0478/questions/{img_filename}",
                    "mark_scheme_image_url": f"/output/0478/mark_schemes/{ms_paper_id}_{q_str}.png",
                    "is_mcq": is_tick_one_box_mcq(sub_body_text, sub_marks),
                    "obsolete": is_obsolete,
                })

        if self.save_text_cache and subpart_texts_to_cache:
            _update_subpart_text_cache(subpart_texts_to_cache)

        return results

    def _sum_official_marks(self, p_start: int, y_start: float, p_end: int, y_end: float) -> int:
        """
        Sums official Cambridge right-margin mark brackets [n] across [p_start..p_end],
        ignoring pseudocode array indexing such as Array[1] and array column headers [6] [7] [8].
        """
        total = 0
        for p in range(p_start, p_end + 1):
            page = self.doc[p]
            if p > p_start and is_appendix_or_blank_page(page):
                continue
            rect = page.rect
            footer_y = get_footer_boundary(page)
            y0_lim = y_start - 2.0 if p == p_start else CONTINUATION_SAFE_TOP
            y1_lim = min(y_end + 2.0, footer_y) if p == p_end else footer_y

            d = page.get_text("dict")
            for blk in d.get("blocks", []):
                for ln in blk.get("lines", []):
                    lx0, ly0, lx1, ly1 = ln["bbox"]
                    if ly0 < y0_lim or ly0 >= y1_lim:
                        continue
                    raw_ltxt = "".join(s.get("text", "") for s in ln.get("spans", ""))
                    ltxt = CTRL_CHAR_PAT.sub("", raw_ltxt).strip()
                    if not ltxt or FOOTER_PAT.search(ltxt) or COPYRIGHT_DISCLAIMER_PAT.search(ltxt):
                        continue
                    m_tot = TOTAL_BRACKET_PAT.search(ltxt)
                    if m_tot:
                        num_m = re.search(r"\d+", m_tot.group(0))
                        if num_m:
                            return int(num_m.group(0))
                    # Official mark brackets sit at the right margin (lx1 > 85% page width, ~545pt on A4)
                    if lx1 >= rect.width * 0.85:
                        matches = RIGHT_MARK_BRACKET_PAT.findall(ltxt)
                        if matches:
                            val = int(matches[-1])
                            if 1 <= val <= 20:
                                total += val
        return total

    def _get_tight_content_bounds(
        self, page_idx: int, y_min: float, y_max: float, is_continuation: bool = False
    ) -> Optional[Tuple[float, float]]:
        page = self.doc[page_idx]
        rect = page.rect
        footer_y = get_footer_boundary(page)
        effective_top = CONTINUATION_SAFE_TOP
        y_top_limit = max(effective_top, (CONTINUATION_SAFE_TOP if is_continuation else y_min) - 4.0)
        y_bot_limit = min(y_max, footer_y, rect.height - PAGE_CONTENT_BOTTOM_MARGIN)

        p_dict = page.get_text("dict")
        page_lines = []
        for blk in p_dict.get("blocks", []):
            for ln in blk.get("lines", []):
                page_lines.append(ln)

        for ln in page_lines:
            lx0, ly0, lx1, ly1 = ln["bbox"]
            raw_txt = "".join(s.get("text", "") for s in ln.get("spans", ""))
            txt = CTRL_CHAR_PAT.sub("", raw_txt).strip()
            if not txt:
                continue
            if COPYRIGHT_DISCLAIMER_PAT.search(txt) and ly0 >= y_top_limit:
                y_bot_limit = min(y_bot_limit, max(y_top_limit + 10.0, ly0 - 8.0))

        if y_bot_limit <= y_top_limit + 8.0:
            return None

        elem_y0s: List[float] = []
        elem_y1s: List[float] = []
        barcode_bottom_y = effective_top

        for ln in page_lines:
            lx0, ly0, lx1, ly1 = ln["bbox"]
            raw_txt = "".join(s.get("text", "") for s in ln.get("spans", ""))
            if ly1 <= 75.0 and TOP_BARCODE_GLYPH_PAT.match(raw_txt):
                if ly1 > barcode_bottom_y:
                    barcode_bottom_y = ly1
                continue
            if BOTTOM_2D_BARCODE_PAT.search(raw_txt) and ly0 > rect.height * 0.85:
                continue
            if lx1 < 30.0 or lx0 > rect.width - 30.0:
                continue
            txt = CTRL_CHAR_PAT.sub("", raw_txt).strip()
            if not txt:
                continue
            if ly0 < effective_top or (ly1 <= 60.0 and re.match(r"^\d{1,2}$", txt)):
                continue
            if BARCODE_HEADER_IGNORE_PAT.search(txt) or FOOTER_PAT.search(txt) or COPYRIGHT_DISCLAIMER_PAT.search(txt):
                continue
            if "blank page" in txt.lower() and len(txt) < 40:
                continue
            if ly0 >= y_top_limit - 3.0 and ly0 < y_bot_limit - 1.0:
                elem_y0s.append(max(effective_top, ly0))
                elem_y1s.append(min(y_bot_limit, ly1))

        drawings = [d for d in page.get_drawings() if d["rect"].y0 >= HEADER_SAFE_Y]
        for dr in drawings:
            r = dr["rect"]
            if r.height > rect.height * 0.80:
                continue
            if r.y1 <= effective_top or r.y0 >= y_bot_limit:
                continue
            if r.x1 <= 40.0 or r.x0 >= rect.width - 40.0:
                continue
            if r.y0 >= y_top_limit - 2.0 and r.y1 <= y_bot_limit + 2.0:
                elem_y0s.append(max(effective_top, r.y0))
                elem_y1s.append(min(y_bot_limit, r.y1))

        try:
            for img_info in page.get_image_info(xrefs=True):
                ibox = fitz.Rect(img_info["bbox"])
                if ibox.y0 < HEADER_SAFE_Y:
                    continue
                if ibox.y1 <= effective_top or ibox.y0 >= y_bot_limit:
                    continue
                if ibox.x1 <= 40.0 or ibox.x0 >= rect.width - 40.0:
                    continue
                if ibox.y0 >= y_top_limit - 2.0 and ibox.y1 <= y_bot_limit + 2.0:
                    elem_y0s.append(max(effective_top, ibox.y0))
                    elem_y1s.append(min(y_bot_limit, ibox.y1))
        except Exception:
            pass

        if not elem_y0s:
            return None

        tight_y0 = max(
            effective_top,
            barcode_bottom_y + 0.5 if barcode_bottom_y > effective_top else effective_top,
            min(elem_y0s) - 4.0,
        )
        tight_y1 = min(y_bot_limit, max(elem_y1s) + 6.0)
        if tight_y1 <= tight_y0 + 8.0:
            return None
        return (tight_y0, tight_y1)

    def _render_page_crop(self, page_idx: int, y0: float, y1: float) -> Optional[Image.Image]:
        page = self.doc[page_idx]
        rect = page.rect
        footer_y = get_footer_boundary(page)
        y0_clamped = max(y0, PAGE_CONTENT_TOP)
        y1_clamped = min(y1, footer_y, rect.height - PAGE_CONTENT_BOTTOM_MARGIN)
        if y1_clamped <= y0_clamped + 8.0:
            return None
        x0 = max(36.0, rect.x0 + 36.0)
        x1 = min(rect.width - 36.0, rect.x1 - 36.0)
        crop_box = fitz.Rect(x0, y0_clamped, x1, y1_clamped)
        scale = 2.0 if rect.width < 700 else 1.5
        mat = fitz.Matrix(scale, scale)
        pix = page.get_pixmap(matrix=mat, clip=crop_box)
        return Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

    def _render_multi_page_crop(self, p_start: int, y_start: float, p_end: int, y_end: float) -> Optional[Image.Image]:
        slices: List[Image.Image] = []
        if p_start == p_end:
            bounds = self._get_tight_content_bounds(p_start, y_start, y_end, is_continuation=False)
            if bounds:
                im = self._render_page_crop(p_start, bounds[0], bounds[1])
                if im and im.height > 8:
                    slices.append(im)
        else:
            f1 = get_footer_boundary(self.doc[p_start])
            bounds1 = self._get_tight_content_bounds(p_start, y_start, f1, is_continuation=False)
            if bounds1:
                im1 = self._render_page_crop(p_start, bounds1[0], bounds1[1])
                if im1 and im1.height > 8:
                    slices.append(im1)
            for p in range(p_start + 1, p_end):
                if is_appendix_or_blank_page(self.doc[p]):
                    continue
                fm = get_footer_boundary(self.doc[p])
                if is_dotted_writing_page(self.doc[p], CONTINUATION_SAFE_TOP, fm):
                    continue
                bounds_m = self._get_tight_content_bounds(p, CONTINUATION_SAFE_TOP, fm, is_continuation=True)
                if bounds_m:
                    imm = self._render_page_crop(p, bounds_m[0], bounds_m[1])
                    if imm and imm.height > 8:
                        slices.append(imm)
            if y_end > CONTINUATION_SAFE_TOP + 8.0 and not is_appendix_or_blank_page(self.doc[p_end]):
                if not is_dotted_writing_page(self.doc[p_end], CONTINUATION_SAFE_TOP, y_end):
                    bounds_e = self._get_tight_content_bounds(p_end, CONTINUATION_SAFE_TOP, y_end, is_continuation=True)
                    if bounds_e:
                        iml = self._render_page_crop(p_end, bounds_e[0], bounds_e[1])
                        if iml and iml.height > 8:
                            slices.append(iml)

        if not slices:
            return None
        if len(slices) == 1:
            return slices[0]
        total_w = max(s.width for s in slices)
        total_h = sum(s.height for s in slices)
        out = Image.new("RGB", (total_w, total_h), (255, 255, 255))
        cy = 0
        for s in slices:
            out.paste(s, (0, cy))
            cy += s.height
        return out

    def _get_text_multi_page(self, p_start: int, y_start: float, p_end: int, y_end: float) -> str:
        parts = []
        if p_start == p_end:
            parts.append(self._get_text_in_rect(p_start, y_start, y_end))
        else:
            f1 = get_footer_boundary(self.doc[p_start])
            parts.append(self._get_text_in_rect(p_start, y_start, f1))
            for p in range(p_start + 1, p_end):
                if is_appendix_or_blank_page(self.doc[p]):
                    continue
                fm = get_footer_boundary(self.doc[p])
                parts.append(self._get_text_in_rect(p, CONTINUATION_SAFE_TOP, fm))
            if y_end > CONTINUATION_SAFE_TOP + 8.0 and not is_appendix_or_blank_page(self.doc[p_end]):
                parts.append(self._get_text_in_rect(p_end, CONTINUATION_SAFE_TOP, y_end))
        return "\n".join(parts).strip()

    def _get_text_in_rect(self, page_idx: int, y0: float, y1: float) -> str:
        page = self.doc[page_idx]
        rect = page.rect
        clip = fitz.Rect(rect.x0, y0, rect.x1, y1)
        return page.get_text(clip=clip)


def extract_cs_paper(pdf_path: str, output_dir: str = "output/0478/questions") -> List[Dict[str, Any]]:
    extractor = CSQPExtractor(pdf_path, output_dir)
    return extractor.extract_all()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        pdf_file = sys.argv[1]
        out_d = sys.argv[2] if len(sys.argv) > 2 else "output/0478/questions"
        res = extract_cs_paper(pdf_file, out_d)
        print(f"Extracted {len(res)} questions/subparts from {pdf_file} (sum={sum(q['total_marks'] for q in res)}m)")
        for q in res:
            sp = f"({q['subpart']})" if q.get("subpart") else ""
            print(f"  Q{q['question_number']:02d}{sp:<3} ({q['total_marks']:2d}m) stem={q.get('hasStem')} | {q['topic']} > {q['subtopic']}")
    else:
        print("Usage: python extract_cs.py <path_to_qp.pdf> [output_dir]")
