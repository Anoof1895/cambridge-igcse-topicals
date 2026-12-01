"""
Cambridge IGCSE Physics (0625) Question Extractor:
- High-performance PyMuPDF document parser for all paper types:
  * Papers 1 & 2: Multiple Choice (40 MCQs, 1 mark each)
  * Papers 3 & 4: Core & Extended Theory (structured questions, [Total: X])
  * Paper 6: Alternative to Practical (experimental, apparatus, graphs)
- Robust MCQ Question Boundary Slicing (Papers 1 & 2):
  * Discovers all 40 questions sequentially at the left margin
  * Top boundary (y0): starts slightly above detected question number
  * Bottom boundary (y1): clamped right above next question on same page,
    or clamped above running footer for the last question on the page
  * Width boundaries (x0, x1): clamped to standard paper text margins (40, width - 40)
  * Guard against single-line slivers (ensures y1 - y0 >= 60 points)
- Applies 2016-2022 obsolete topic filter:
  * Digital electronics & logic gates
  * Liquid manometers & barometers
  * Thermocouple & calibration comparisons
  * Specific latent heat (E = mL)
- Renders 2.0x high-DPI crops into output/0625/questions/
"""

import os
import re
import sys
from typing import Dict, Any, List, Optional, Tuple
from PIL import Image
import pymupdf as fitz

from pipeline.syllabus import classify_question, is_physics_question_obsolete
from pipeline.batch_scanner import parse_cambridge_filename

# Force UTF-8 on Windows console
if sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


def extract_mark_total(text: str) -> Optional[int]:
    """
    Extracts the total mark for a theory question from brackets like [Total: 8].
    """
    text = CTRL_CHAR_PAT.sub("", text or "")
    tot_match = re.search(r"\[Total:\s*(\d+)\]", text, re.I)
    if tot_match:
        try:
            return int(tot_match.group(1))
        except ValueError:
            pass

    sub_marks = re.findall(r"(?:^|\s)\[(\d{1,2})\](?:\s|$)", text)
    if sub_marks:
        try:
            total = sum(int(m) for m in sub_marks)
            if total > 0:
                return total
        except ValueError:
            pass

    return None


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
    r"(?:©\s*UCLES|©\s*Cambridge|Turn\s+over|\b0625/\d{2}/|DC\s*\([A-Z/]+\)|Permission\s+to\s+reproduce)",
    re.IGNORECASE,
)
COPYRIGHT_DISCLAIMER_PAT = re.compile(
    r"(?:Permission to reproduce items|Copyright Acknowledgements Booklet|Cambridge International Education is the name of our awarding body|Cambridge Assessment International Education is part)",
    re.IGNORECASE,
)
TOTAL_BRACKET_PAT = re.compile(r"\[Total:\s*\d+\]", re.IGNORECASE)
MARK_BRACKET_PAT = re.compile(r"\[(\d{1,2})\]")


def is_appendix_or_blank_page(page: fitz.Page) -> bool:
    txt = CTRL_CHAR_PAT.sub("", page.get_text()).strip()
    if len(txt) < 15:
        return True
    lower_txt = txt.lower()
    if "blank page" in lower_txt and len(txt) < 400:
        return True
    if "additional page" in lower_txt and "if you use" in lower_txt:
        return True
    # If the page contains question numbering or mark brackets, it is NOT an appendix!
    if re.search(r"\[\d{1,2}\]", txt) or re.search(r"^\s*\d{1,2}\s+[A-Z(]", txt, re.M):
        return False
    sentinels = [
        "notes for use in qualitative analysis",
        "qualitative analysis notes",
        "tests for gases",
        "tests for anions",
        "tests for aqueous cations",
        "the periodic table of elements",
        "permission to reproduce",
    ]
    return any(s in lower_txt for s in sentinels)


def get_footer_boundary(page: fitz.Page) -> float:
    """
    Finds the vertical y-coordinate where running footers begin using line-level spans.
    Strips '[Turn over]', page numbers, '0625/...' code lines, '© UCLES/Cambridge', and 2D barcodes,
    while preserving [Total: N] and mark lines up to y ~ 793pt on 2019-2025 A4 papers.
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
                # '[Turn over' on 2019-2023 papers has ~4pt empty ascent above '[' that slightly
                # overlaps [Total: N]'s descent bbox; +0.5pt keeps [Total: N] intact while 100%
                # excluding '[Turn over' glyphs.
                if re.fullmatch(r"\[?\s*Turn\s+over\s*\]?", txt, re.IGNORECASE):
                    cand = ly0 + 0.5
                elif BOTTOM_2D_BARCODE_PAT.search(raw_txt):
                    cand = ly0 - 0.5
                else:
                    cand = ly0 - 2.0
                if cand < cutoff_y:
                    cutoff_y = cand

    return min(max_allowed_y1, max(ph * 0.72, cutoff_y))


class PhysicsQPExtractor:
    def __init__(self, pdf_path: str, output_base_dir: str = "output/0625/questions"):
        self.pdf_path = pdf_path
        self.meta = parse_cambridge_filename(pdf_path)
        if not self.meta:
            raise ValueError(f"Could not parse Cambridge filename metadata from: {pdf_path}")
        self.output_dir = output_base_dir
        os.makedirs(self.output_dir, exist_ok=True)
        self.doc = fitz.open(pdf_path)

    def extract_all(self) -> List[Dict[str, Any]]:
        paper = self.meta["paper"]
        if paper in (1, 2):
            return self._extract_mcq_paper()
        else:
            return self._extract_theory_or_atp_paper()

    def _extract_mcq_paper(self) -> List[Dict[str, Any]]:
        """
        Extracts 40 multiple choice questions from Paper 1 or Paper 2.
        Slices each question strictly within its own boundaries without bleed
        from preceding or subsequent questions.
        """
        year = self.meta["year"]
        num_pages = len(self.doc)
        results: List[Dict[str, Any]] = []

        q_pat = re.compile(r"^([1-9]|[1-3][0-9]|40)(?:\s+|$|\.|\:)")

        # 1. Discover all 40 questions sequentially across pages 1 to num_pages - 1
        all_detected: List[Tuple[int, int, float]] = []  # (q_num, page_idx, y_top)
        expected = 1

        for p_idx in range(1, num_pages):
            page = self.doc[p_idx]
            page_txt = page.get_text()
            if "blank page" in page_txt.lower() and len(page_txt.strip().splitlines()) <= 3:
                continue

            pw = page.rect.width
            ph = page.rect.height
            d = page.get_text("dict")
            page_lines = []
            for b in d["blocks"]:
                if "lines" not in b:
                    continue
                for l in b["lines"]:
                    bbox = l["bbox"]
                    # Ignore running headers (top 6.5%) and running footers (bottom 9%)
                    if bbox[1] < ph * 0.065 or bbox[1] > ph * 0.91:
                        continue
                    # Must be positioned near the left margin (within 12% of page width)
                    if bbox[0] > pw * 0.12:
                        continue
                    line_txt = "".join(s["text"] for s in l["spans"]).strip()
                    page_lines.append((bbox[1], bbox[0], line_txt))

            page_lines.sort(key=lambda x: x[0])

            for y_top, x_left, line_txt in page_lines:
                m = q_pat.match(line_txt)
                if m:
                    val = int(m.group(1))
                    if val == expected:
                        all_detected.append((val, p_idx, y_top))
                        expected += 1
                        if expected > 40:
                            break
            if expected > 40:
                break

        # Group detected questions by page_idx
        page_qs_map: Dict[int, List[Tuple[int, float]]] = {}
        for q_num, p_idx, y_top in all_detected:
            if p_idx not in page_qs_map:
                page_qs_map[p_idx] = []
            page_qs_map[p_idx].append((q_num, y_top))

        # 2. Extract and crop each question with strict boundary slicing
        for p_idx, q_list in page_qs_map.items():
            page = self.doc[p_idx]
            rect = page.rect
            footer_y = get_footer_boundary(page)

            # Collect all content elements (text lines and drawings) on this page
            d = page.get_text("dict")
            elements: List[Tuple[float, float, float, float]] = []
            for b in d["blocks"]:
                if "lines" in b:
                    for l in b["lines"]:
                        elements.append(l["bbox"])
            for dr in page.get_drawings():
                r = dr["rect"]
                if r.y0 >= HEADER_SAFE_Y and r.y1 < footer_y + 10.0:
                    elements.append((r.x0, r.y0, r.x1, r.y1))

            for k in range(len(q_list)):
                q_num, y_top = q_list[k]
                y0 = max(PAGE_CONTENT_TOP, y_top - 4.0)

                # Bottom boundary:
                # If there is another question on the same page, clamp right above next question's top
                if k + 1 < len(q_list):
                    next_q_y_top = q_list[k + 1][1]
                    y1 = next_q_y_top - 6.0
                else:
                    # Last question on this page: find bottom of elements for this question
                    q_elements = [e for e in elements if e[1] >= y0 - 2.0 and e[3] <= footer_y + 5.0]
                    if q_elements:
                        max_elem_y1 = max(e[3] for e in q_elements)
                        y1 = min(footer_y, max(max_elem_y1 + 12.0, y0 + 60.0))
                    else:
                        y1 = footer_y

                # Clamp to PAGE_CONTENT_BOTTOM_MARGIN
                y1 = min(y1, rect.height - PAGE_CONTENT_BOTTOM_MARGIN)

                # Guard against single-line slivers
                if y1 - y0 < 60.0:
                    y1 = min(rect.height - PAGE_CONTENT_BOTTOM_MARGIN, y0 + 60.0)

                # Width boundaries: clamp to standard paper text margins
                x0 = max(36.0, rect.x0 + 36.0)
                x1 = min(rect.width - 36.0, rect.x1 - 36.0)

                # Render crop at 2.0x high DPI (1.5x for enlarged A3 sheets)
                crop_box = fitz.Rect(x0, y0, x1, y1)
                scale = 2.0 if rect.width < 700 else 1.5
                mat = fitz.Matrix(scale, scale)
                pix = page.get_pixmap(matrix=mat, clip=crop_box)
                img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

                q_str = f"q{q_num:02d}"
                qid = f"{self.meta['paper_id']}_{q_str}"
                img_filename = f"{qid}.png"
                img_path = os.path.join(self.output_dir, img_filename)
                # Extract text for classification
                clip_rect = fitz.Rect(rect.x0, y0, rect.x1, y1)
                q_text = page.get_text(clip=clip_rect).strip()
                if "removed from the question paper" in q_text.lower():
                    continue

                img.save(img_path, "PNG", optimize=True)
                topic, subtopic, is_obsolete = classify_question("0625", q_text, year=year)

                ms_paper_id = self.meta["paper_id"].replace("_qp_", "_ms_")
                ms_img_url = f"/output/0625/mark_schemes/{ms_paper_id}_{q_str}.png"
                qp_img_url = f"/output/0625/questions/{img_filename}"

                record: Dict[str, Any] = {
                    "id": qid,
                    "subject": "0625",
                    "year": self.meta["year"],
                    "series": self.meta["series"],
                    "paper": self.meta["paper"],
                    "variant": self.meta["variant"],
                    "tier": self.meta["tier"],
                    "syllabus_era": self.meta["syllabus_era"],
                    "calculator_allowed": True,
                    "question_number": q_num,
                    "total_marks": 1,
                    "topic": topic,
                    "subtopic": subtopic,
                    "question_image_url": qp_img_url,
                    "mark_scheme_image_url": ms_img_url,
                    "is_mcq": True,
                    "obsolete": is_obsolete,
                }
                results.append(record)

        # Sort results by question_number
        results.sort(key=lambda r: r["question_number"])
        return results

    def _extract_theory_or_atp_paper(self) -> List[Dict[str, Any]]:
        """
        Extracts structured theory (Paper 3, 4) or ATP (Paper 6) questions.
        Extracts each question as ONE unified question (Q01, Q02, ... Q11),
        preserving stems, apparatus diagrams, figures, and sub-parts intact.
        Clamps strictly after the official mark box [Total: X] (+8.0 pt) or page footer.
        """
        year = self.meta["year"]
        num_pages = len(self.doc)
        results: List[Dict[str, Any]] = []

        # Top-level question header detection using bold + left-margin verification
        # (prevents false matches on non-bold table/dichotomous-key rows like '2 (a) ... (b)')
        header_pat = re.compile(
            r"^(?:[Qq]uestion\s+)?(\d{1,2})(?:\s+(?=[A-Z]|A\b|An\b|The\b|Fig|\()|\s*\([a-zA-Z]\)|\s*$)"
        )
        primary_qs: List[Tuple[int, int, float]] = []
        expected_q = 1

        for p_idx in range(1, num_pages):
            page = self.doc[p_idx]
            if is_appendix_or_blank_page(page):
                continue
            footer_lim = get_footer_boundary(page)
            d = page.get_text("dict")
            # Build sorted blocks with bold metadata on first non-empty span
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
                # Must be bold (or 2025-2026 AllAndNone font) at the true left margin (x0 < 54.0);
                # dichotomous key table cells sit at x0 >= 55 and non-bold ArialMT.
                if not is_bold or sp_x0 >= 54.0:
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

            # Safe top y0 on start page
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

            # Determine end page and end y:
            # First scan the ENTIRE question span for an explicit [Total: N] line (never stop early on [6]!).
            search_end_p = next_q[1] if next_q else (num_pages - 1)
            found_total = None
            last_mark_fallback = None  # Used ONLY if no [Total: N] exists anywhere in this question (e.g. standalone P6 6/7m Q)
            for p in range(start_p, search_end_p + 1):
                if p > start_p and is_appendix_or_blank_page(self.doc[p]):
                    # Mid-question BLANK PAGE (facing-spread layout) before next_q -> skip, don't truncate!
                    if next_q is not None and p < next_q[1]:
                        continue
                    # Even for last question, check if a non-appendix question page follows a mid-question BLANK PAGE
                    has_later_q_page = any(
                        not is_appendix_or_blank_page(self.doc[q_p])
                        for q_p in range(p + 1, search_end_p + 1)
                    )
                    if has_later_q_page:
                        continue
                    search_end_p = p - 1
                    break
                footer_limit = get_footer_boundary(self.doc[p])
                p_dict = self.doc[p].get_text("dict")
                p_lines = []
                for blk in p_dict.get("blocks", []):
                    for ln in blk.get("lines", []):
                        p_lines.append(ln)
                p_lines.sort(key=lambda l: (l["bbox"][1], l["bbox"][0]))

                for ln in p_lines:
                    lx0, ly0, lx1, ly1 = ln["bbox"]
                    if p == start_p and ly0 < start_y - 2.0:
                        continue
                    if next_q and p == next_q[1] and ly0 >= next_q[2] - 2.0:
                        continue
                    if ly0 >= footer_limit:
                        continue
                    raw_ltxt = "".join(s.get("text", "") for s in ln.get("spans", ""))
                    ltxt = CTRL_CHAR_PAT.sub("", raw_ltxt).strip()
                    if not ltxt:
                        continue
                    if COPYRIGHT_DISCLAIMER_PAT.search(ltxt):
                        break
                    m_tot = TOTAL_BRACKET_PAT.search(ltxt)
                    if m_tot:
                        num_m = re.search(r"\d+", m_tot.group(0))
                        marks_val = int(num_m.group(0)) if num_m else 6
                        found_total = (p, min(footer_limit, ly1 + 6.0), marks_val)
                        break
                    # Track last individual mark bracket [n] as fallback for questions without [Total: N]
                    m_sub = MARK_BRACKET_PAT.search(ltxt)
                    if m_sub and (lx1 > self.doc[p].rect.width * 0.55 or ltxt.endswith(m_sub.group(0))):
                        last_mark_fallback = (p, min(footer_limit, ly1 + 8.0), int(m_sub.group(1)))
                if found_total:
                    break

            if found_total:
                end_p, end_y, total_marks = found_total
            else:
                if next_q:
                    if next_q[1] == start_p:
                        end_p = start_p
                        end_y = max(start_y + 10.0, next_q[2] - 5.0)
                    else:
                        page_next = self.doc[next_q[1]]
                        has_content_on_next = any(
                            PAGE_CONTENT_TOP <= b[1] < next_q[2] - 8.0
                            and not (b[3] <= 75.0 and TOP_BARCODE_GLYPH_PAT.match(b[4]))
                            and not BARCODE_HEADER_IGNORE_PAT.search(CTRL_CHAR_PAT.sub("", b[4]))
                            and CTRL_CHAR_PAT.sub("", b[4]).strip() != ""
                            for b in page_next.get_text("blocks")
                        )
                        if has_content_on_next:
                            end_p = next_q[1]
                            end_y = next_q[2] - 5.0
                        else:
                            end_p = next_q[1] - 1
                            end_y = get_footer_boundary(self.doc[end_p])
                elif last_mark_fallback is not None:
                    # Standalone last question with no [Total: N] (e.g. Paper 6 6/7-mark planning question):
                    # clamp cleanly after its last mark bracket [n] (ignoring any trailing blank/appendix pages).
                    end_p, end_y, _ = last_mark_fallback
                else:
                    end_p = search_end_p
                    while end_p > start_p:
                        if is_appendix_or_blank_page(self.doc[end_p]):
                            end_p -= 1
                        else:
                            break
                    end_y = get_footer_boundary(self.doc[end_p])

                q_text_tmp = self._get_text_multi_page(start_p, start_y, end_p, end_y)
                total_marks = extract_mark_total(q_text_tmp) or (last_mark_fallback[2] if last_mark_fallback else 6)

            prev_end_info = (end_p, end_y)

            final_img = self._render_multi_page_crop(start_p, start_y, end_p, end_y)
            if not final_img:
                continue

            q_text = self._get_text_multi_page(start_p, start_y, end_p, end_y)
            if "removed from the question paper" in q_text.lower():
                continue

            q_str = f"q{q_num:02d}"
            qid = f"{self.meta['paper_id']}_{q_str}"
            img_filename = f"{qid}.png"
            img_path = os.path.join(self.output_dir, img_filename)
            final_img.save(img_path, "PNG", optimize=True)

            topic, subtopic, is_obsolete = classify_question("0625", q_text, year=year)

            ms_paper_id = self.meta["paper_id"].replace("_qp_", "_ms_")
            ms_img_url = f"/output/0625/mark_schemes/{ms_paper_id}_{q_str}.png"
            qp_img_url = f"/output/0625/questions/{img_filename}"

            record: Dict[str, Any] = {
                "id": qid,
                "subject": "0625",
                "year": self.meta["year"],
                "series": self.meta["series"],
                "paper": self.meta["paper"],
                "variant": self.meta["variant"],
                "tier": self.meta["tier"],
                "syllabus_era": self.meta["syllabus_era"],
                "calculator_allowed": True,
                "question_number": q_num,
                "total_marks": total_marks,
                "topic": topic,
                "subtopic": subtopic,
                "question_image_url": qp_img_url,
                "mark_scheme_image_url": ms_img_url,
                "is_mcq": False,
                "obsolete": is_obsolete,
            }
            results.append(record)

        return results

    def _get_tight_content_bounds(
        self, page_idx: int, y_min: float, y_max: float, is_continuation: bool = False
    ) -> Optional[Tuple[float, float]]:
        """
        Finds the tight vertical bounds (y0, y1) of actual question content on page_idx
        within [y_min, y_max], ignoring barcodes, page numbers, margin text, and footers.
        Enforces HEADER_SAFE_Y = 98.0 for vector drawings and CONTINUATION_SAFE_TOP = 58.0 for text blocks
        across ALL pages to completely strip barcodes, candidate boxes, and running headers.
        """
        page = self.doc[page_idx]
        rect = page.rect
        footer_y = get_footer_boundary(page)
        effective_top = CONTINUATION_SAFE_TOP
        y_top_limit = max(effective_top, (CONTINUATION_SAFE_TOP if is_continuation else y_min) - 4.0)
        y_bot_limit = min(y_max, footer_y, rect.height - PAGE_CONTENT_BOTTOM_MARGIN)

        # Explicit Copyright Blacklist and [Total: X] clamp (line-level, control-char safe)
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
            if TOTAL_BRACKET_PAT.search(txt) and y_top_limit - 4.0 <= ly0 <= y_bot_limit + 4.0:
                y_bot_limit = min(y_bot_limit, ly1 + 6.0)

        if y_bot_limit <= y_top_limit + 8.0:
            return None

        elem_y0s: List[float] = []
        elem_y1s: List[float] = []
        barcode_bottom_y = effective_top

        # 1. Text lines (strip control chars before pattern checks; ignore only top barcode glyphs)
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

        # 2. Vector drawings - globally discard any drawing with rect.y0 < HEADER_SAFE_Y (98.0)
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

        # 3. Images - discard header barcodes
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

        tight_y0 = max(effective_top, barcode_bottom_y + 0.5 if barcode_bottom_y > effective_top else effective_top, min(elem_y0s) - 4.0)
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
            p1_has_total = False
            if bounds1:
                im1 = self._render_page_crop(p_start, bounds1[0], bounds1[1])
                if im1 and im1.height > 8:
                    slices.append(im1)
                p1_text = self._get_text_in_rect(p_start, bounds1[0], bounds1[1])
                if TOTAL_BRACKET_PAT.search(CTRL_CHAR_PAT.sub("", p1_text)):
                    p1_has_total = True
            if not p1_has_total:
                for p in range(p_start + 1, p_end):
                    if is_appendix_or_blank_page(self.doc[p]):
                        continue
                    fm = get_footer_boundary(self.doc[p])
                    bounds_m = self._get_tight_content_bounds(p, CONTINUATION_SAFE_TOP, fm, is_continuation=True)
                    if bounds_m:
                        imm = self._render_page_crop(p, bounds_m[0], bounds_m[1])
                        if imm and imm.height > 8:
                            slices.append(imm)
                        p_text = self._get_text_in_rect(p, bounds_m[0], bounds_m[1])
                        if TOTAL_BRACKET_PAT.search(CTRL_CHAR_PAT.sub("", p_text)):
                            p1_has_total = True
                            break
                if not p1_has_total and y_end > CONTINUATION_SAFE_TOP + 8.0:
                    if not is_appendix_or_blank_page(self.doc[p_end]):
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


def extract_physics_paper(pdf_path: str, output_dir: str = "output/0625/questions") -> List[Dict[str, Any]]:
    extractor = PhysicsQPExtractor(pdf_path, output_dir)
    return extractor.extract_all()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        pdf_file = sys.argv[1]
        out_d = sys.argv[2] if len(sys.argv) > 2 else "output/0625/questions"
        res = extract_physics_paper(pdf_file, out_d)
        print(f"Extracted {len(res)} questions from {pdf_file}")
    else:
        print("Usage: python extract_physics.py <path_to_qp.pdf> [output_dir]")
