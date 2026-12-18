"""
Cambridge IGCSE Automated Extraction Auditor (v2 — Full Top-Clipping & Bottom-Truncation Audit)

Audits all generated questions across 0580 (Math), 0625 (Physics), 0620 (Chemistry), and 0610 (Biology):

Legacy visual/asset checks:
  1. Missing Assets Check: Verify every question in dataset JSON has valid, readable QP and MS PNG files on disk.
  2. Height Outlier Check: Flag runaway page stitching based on paper type and mark count.
  3. Barcode Leak Detection: Analyze the top 60px of each question image for vertical barcode striping.
  4. Banned Text Check: Verify no cropped question captures BLANK PAGE / Qualitative Analysis / Periodic Table.

Deep PDF-vs-Crop & MS Parity Checks (all non-MCQ / theory / ATP / Math questions):
  (a) Leading Question-Number Check (TOP_CLIP_NO_QNUM):
      Verify the top of the first cropped region contains the bold/left-margin question number `Q`.
  (b) First & Last Sub-Part Parity Check (MISSING_FIRST_SUBPART, MISSING_LAST_SUBPART):
      Parse sub-part labels from the official Mark Scheme PDF and verify both opening and closing
      sub-parts appear inside the cropped QP region.
  (c) [Total: N] Terminator Check (MISSING_TOTAL_TAG):
      Flag any Science theory/ATP question whose source PDF contains [Total: N] for that question
      but whose cropped QP region does not contain [Total:.
  (d) QP-vs-MS Mark Sum Check (MARK_SUM_MISMATCH):
      Compare the sum of [n] mark tags inside the cropped QP region against dataset total_marks,
      source [Total: N], and Mark Scheme total marks.
  (e) Unclaimed PDF Text Check (UNCLAIMED_TEXT_ABOVE, UNCLAIMED_TEXT_BELOW, UNCLAIMED_TEXT_MID):
      Flag any non-blank, non-boilerplate PDF text sitting above start_y, below end_y, or dropped
      on continuation pages of a question.
  (f) Disk PNG Height Parity Check (STALE_PNG_TRUNCATED / STALE_PNG_MISMATCH):
      Compare actual PNG height on disk against the current extractor's simulated crop height
      to catch stale pre-patch extractions on disk.

Outputs:
  - Summary ASCII table, grouped root-cause breakdown with exact question IDs in terminal
  - Structured JSON report: pipeline/audit_summary.json
  - Compact, interactive HTML report: pipeline/audit_report.html
"""

import os
import re
import sys
import json
import time
import argparse
from collections import defaultdict
from typing import Dict, Any, List, Optional, Tuple
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
from PIL import Image

try:
    import pymupdf as fitz
except ImportError:
    try:
        import fitz
    except ImportError:
        fitz = None

# Force UTF-8 stdout encoding on Windows
if sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


SUBJECT_NAMES = {
    "0580": "Mathematics",
    "0625": "Physics",
    "0620": "Chemistry",
    "0610": "Biology",
    "0478": "Computer Science",
}

DATASET_PATHS = {
    "0580": [
        "frontend/public/dataset_math.json",
        "frontend/public/dataset_mathematics.json",
    ],
    "0625": [
        "frontend/public/dataset_physics.json",
    ],
    "0620": [
        "frontend/public/dataset_chemistry.json",
        "frontend/public/dataset_chem.json",
    ],
    "0610": [
        "frontend/public/dataset_biology.json",
        "frontend/public/dataset_bio.json",
    ],
    "0478": [
        "frontend/public/dataset_cs.json",
    ],
}

BANNED_SENTINELS = [
    "blank page",
    "notes for use in qualitative analysis",
    "qualitative analysis notes",
    "the periodic table",
]

CTRL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
TOTAL_BRACKET_RE = re.compile(r"\[Total:\s*(\d+)\]", re.IGNORECASE)
BOILERPLATE_RE = re.compile(
    r"(?:"
    r"^\*\s*0000\d+\s*\*$"
    r"|^DFD$"
    r"|DO\s+NOT\s+WRITE\s+IN\s+THIS\s+MARGIN"
    r"|©\s*UCLES|©\s*Cambridge"
    r"|^\[?\s*Turn\s+over\s*\]?$"
    r"|\b0(?:478|580|610|620|625)/\d{2}/"
    r"|DC\s*\([A-Z/]+\)"
    r"|Permission\s+to\s+reproduce"
    r"|Copyright\s+Acknowledgements"
    r"|Cambridge\s+International\s+Education\s+is\s+the\s+name"
    r"|Cambridge\s+Assessment\s+International\s+Education\s+is\s+part"
    r"|This\s+document\s+consists\s+of\s+\d+\s+printed\s+page"
    r"|To\s+avoid\s+the\s+issue\s+of\s+disclosure"
    r"|BLANK\s+PAGE"
    r"|Additional\s+Page"
    r"|If\s+you\s+use\s+the\s+following\s+lined\s+page"
    r"|If\s+you\s+use\s+this\s+page"
    r"|Question\s+\d+\s+is\s+printed\s+on\s+the\s+next\s+page"
    r"|Question\s+\d+\s+starts\s+on\s+the\s+next\s+page"
    r"|Calculators\s+must\s+not\s+be\s+used"
    r"|The\s+Periodic\s+Table\s+of\s+Elements"
    r"|Notes\s+for\s+use\s+in\s+qualitative\s+analysis"
    r"|Qualitative\s+analysis\s+notes"
    r"|READ\s+THESE\s+INSTRUCTIONS"
    r")",
    re.IGNORECASE,
)

# Barcode glyph line emitted by 2024-2026 Cambridge PDFs at top y~54..70 (e.g. ',\x01\x01\x01\x01\t\x01...')
TOP_BARCODE_GLYPH_RE = re.compile(r"^[\s,\x00-\x1f]+$")


def clean_ctrl(text: str) -> str:
    return CTRL_CHAR_RE.sub("", text or "")


def resolve_existing_path(rel_url: Optional[str], search_dirs: List[str]) -> Optional[str]:
    """Resolves relative URL to an existing local file path."""
    if not rel_url:
        return None
    clean = rel_url.lstrip("/").replace("/", os.sep).replace("\\", os.sep)
    for d in search_dirs:
        cand = os.path.join(d, clean)
        if os.path.exists(cand) and os.path.getsize(cand) > 0:
            return os.path.abspath(cand)
        if clean.startswith(f"output{os.sep}"):
            sub = clean[len(f"output{os.sep}"):]
            cand2 = os.path.join(d, sub)
            if os.path.exists(cand2) and os.path.getsize(cand2) > 0:
                return os.path.abspath(cand2)
    return None


def detect_barcode_striping(im: Image.Image) -> Tuple[bool, int, int]:
    """Analyzes the top 60px of a question image for vertical barcode striping."""
    w, h = im.size
    crop_h = min(60, h)
    if crop_h < 20 or w < 200:
        return False, 0, 0

    crop = im.crop((0, 0, w, crop_h)).convert("L")
    raw = crop.tobytes()

    for y0 in range(0, min(35, crop_h - 18), 3):
        solid = bytearray(w)
        for x in range(w):
            ok = True
            for dy in range(0, 18, 3):
                if raw[(y0 + dy) * w + x] >= 120:
                    ok = False
                    break
            if ok:
                solid[x] = 1

        for win_start in range(0, w - 250, 40):
            sub = solid[win_start:win_start + 300]
            num_bars = sum(sub)
            if num_bars >= 40:
                trans = 0
                for i in range(len(sub) - 1):
                    if sub[i] != sub[i + 1]:
                        trans += 1
                if trans >= 45:
                    return True, num_bars, trans

    return False, 0, 0


# ---------------------------------------------------------------------------
# Mark Scheme Parser (rotation-aware, works across 0580 / 0610 / 0620 / 0625)
# ---------------------------------------------------------------------------

def parse_ms_structure(ms_path: str) -> Tuple[Dict[int, List[str]], Dict[int, int]]:
    """
    Parses a Cambridge Mark Scheme PDF table (handling rotated landscape pages).
    Returns:
      q_subparts: {q_num: ['(a)', '(a)(i)', ..., '(e)(ii)']} in order of appearance
      q_marks:    {q_num: total_marks_from_ms}
    """
    q_subparts: Dict[int, List[str]] = {}
    q_marks: Dict[int, int] = {}
    if not fitz or not ms_path or not os.path.exists(ms_path):
        return q_subparts, q_marks

    try:
        doc = fitz.open(ms_path)
    except Exception:
        return q_subparts, q_marks

    table_started = False
    q_col_x: Optional[Tuple[float, float]] = None
    m_col_x: Optional[Tuple[float, float]] = None
    max_q_seen = 0
    last_q_active: Optional[int] = None

    try:
        for p_idx in range(len(doc)):
            page = doc[p_idx]
            rot_m = page.rotation_matrix
            pw, ph = page.rect.width, page.rect.height
            raw_words = page.get_text("words")
            words = []
            for w in raw_words:
                r = fitz.Rect(w[0], w[1], w[2], w[3]) * rot_m
                words.append((r.x0, r.y0, r.x1, r.y1, w[4].strip()))

            if not table_started:
                wtexts = {w[4] for w in words}
                if "Question" in wtexts and "Answer" in wtexts and ("Marks" in wtexts or "Mark" in wtexts):
                    table_started = True
            if not table_started:
                continue

            # Detect column headers on this page (pick leftmost 'Marks' to avoid 'Partial Marks')
            header_y_positions = []
            marks_cands = []
            for x0, y0, x1, y1, txt in words:
                if txt == "Question" and y0 < ph * 0.85 and x0 < pw * 0.25:
                    q_col_x = (x0 - 14.0, x1 + 10.0)
                    header_y_positions.append(y1)
                elif txt in ("Marks", "Mark") and y0 < ph * 0.85 and x0 > pw * 0.35:
                    marks_cands.append((x0, x1, y1))
            if marks_cands:
                # Leftmost 'Marks' header is the actual Marks column (not 'Partial Marks')
                marks_cands.sort(key=lambda c: c[0])
                mx0_h, mx1_h, _ = marks_cands[0]
                m_col_x = (mx0_h - 4.0, mx1_h + 6.0)
            if not q_col_x or not m_col_x:
                continue

            min_data_y = max(50.0, min(header_y_positions) + 2.0) if header_y_positions else 50.0
            max_data_y = ph - 42.0

            # Collect Question column candidates FIRST, sort by y0, THEN apply sequential guard
            raw_q_cands: List[Tuple[float, int, str]] = []
            for x0, y0, x1, y1, txt in words:
                if not (q_col_x[0] <= x0 <= q_col_x[1] and min_data_y <= y0 <= max_data_y):
                    continue
                if txt.lower() in ("question", "page", "published", "answer", "marks", "guidance"):
                    continue
                m = re.match(r"^(\d{1,2})((?:\([a-z]+\)|\([ivx]+\))*)$", txt, re.I)
                if not m:
                    continue
                q_num = int(m.group(1))
                sub = (m.group(2) or "").lower()
                if q_num < 1 or q_num > 40:
                    continue
                raw_q_cands.append((y0, q_num, sub))

            raw_q_cands.sort(key=lambda r: r[0])
            prev_page_last_q = last_q_active

            q_rows: List[Tuple[float, int, str]] = []
            for y0, q_num, sub in raw_q_cands:
                if max_q_seen == 0:
                    if q_num > 2:
                        continue
                else:
                    if q_num > max_q_seen + 2:
                        continue
                    if not sub and q_num != max_q_seen + 1 and q_num != last_q_active:
                        continue
                q_rows.append((y0, q_num, sub))
                if q_num > max_q_seen:
                    max_q_seen = q_num
                last_q_active = q_num

            # Collect Marks column entries strictly within m_col_x
            mark_words: List[Tuple[float, int]] = []
            for x0, y0, x1, y1, txt in words:
                if m_col_x[0] <= x0 <= m_col_x[1] and max(62.0, min_data_y) <= y0 <= max_data_y:
                    if re.match(r"^\d{1,2}$", txt):
                        val = int(txt)
                        if 1 <= val <= 20:
                            mark_words.append((y0, val))
            mark_words.sort(key=lambda r: r[0])

            # Assign continuation marks at top of page (above first q_row) to prev_page_last_q
            if prev_page_last_q is not None:
                first_ry = q_rows[0][0] - 5.0 if q_rows else max_data_y
                top_m = sum(val for my, val in mark_words if my < first_ry)
                if top_m > 0:
                    q_marks[prev_page_last_q] = q_marks.get(prev_page_last_q, 0) + top_m
            for idx, (ry, q_num, sub) in enumerate(q_rows):
                q_subparts.setdefault(q_num, [])
                q_marks.setdefault(q_num, 0)
                if sub and sub not in q_subparts[q_num]:
                    q_subparts[q_num].append(sub)
                next_ry = q_rows[idx + 1][0] - 4.0 if idx + 1 < len(q_rows) else max_data_y
                row_m = sum(val for my, val in mark_words if ry - 5.0 <= my < next_ry)
                q_marks[q_num] += row_m
    finally:
        doc.close()

    return q_subparts, q_marks


# ---------------------------------------------------------------------------
# Exact Extractor Coordinate Simulators (zero-render, exact crop boxes)
# ---------------------------------------------------------------------------

def simulate_science_theory_paper(subject: str, qp_path: str) -> Dict[int, Dict[str, Any]]:
    """
    Runs the EXACT coordinate logic of extract_{biology,chemistry,physics}.py
    on a Paper 3/4/6 PDF without rendering PNGs, returning per-question slice boxes.
    """
    if subject == "0610":
        from pipeline import extract_biology as mod
        ext = mod.BiologyQPExtractor(qp_path, output_base_dir="scratch/_audit_noop")
    elif subject == "0620":
        from pipeline import extract_chemistry as mod
        ext = mod.ChemistryQPExtractor(qp_path, output_base_dir="scratch/_audit_noop")
    else:
        from pipeline import extract_physics as mod
        ext = mod.PhysicsQPExtractor(qp_path, output_base_dir="scratch/_audit_noop")

    doc = ext.doc
    num_pages = len(doc)
    out: Dict[int, Dict[str, Any]] = {}

    try:
        header_pat = re.compile(
            r"^(?:[Qq]uestion\s+)?(\d{1,2})(?:\s+(?=[A-Z]|A\b|An\b|The\b|Fig|\()|\s*\([a-zA-Z]\)|\s*$)"
        )
        primary_qs: List[Tuple[int, int, float]] = []
        expected_q = 1

        for p_idx in range(1, num_pages):
            page = doc[p_idx]
            if mod.is_appendix_or_blank_page(page):
                continue
            footer_lim = mod.get_footer_boundary(page)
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
                    l_clean = mod.CTRL_CHAR_PAT.sub("", l_raw).strip()
                    if l_clean:
                        lines_txt.append(l_clean)
                        if first_sp is None:
                            for s in ln.get("spans", []):
                                if mod.CTRL_CHAR_PAT.sub("", s.get("text", "")).strip():
                                    first_sp = s
                                    break
                if not lines_txt or first_sp is None:
                    continue
                flat_txt = " ".join(lines_txt)
                if mod.BARCODE_HEADER_IGNORE_PAT.search(flat_txt) or mod.FOOTER_PAT.search(flat_txt) or mod.COPYRIGHT_DISCLAIMER_PAT.search(flat_txt):
                    continue
                sp_font = first_sp.get("font", "").lower()
                is_bold = ("bold" in sp_font) or bool(first_sp.get("flags", 0) & 16) or ("allandnone" in sp_font)
                sp_x0 = first_sp["bbox"][0]
                cand_blocks.append((by0, sp_x0, is_bold, flat_txt))

            cand_blocks.sort(key=lambda item: (item[0], item[1]))
            for by0, sp_x0, is_bold, flat_txt in cand_blocks:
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
            page_q_doc = doc[q_pidx]
            rect_q = page_q_doc.rect
            q_prev_bottom = mod.PAGE_CONTENT_TOP
            if prev_end_info and prev_end_info[0] == q_pidx:
                q_prev_bottom = min(prev_end_info[1] + 4.0, q_ytop - 2.0)

            pre_drawings = [
                dr["rect"] for dr in page_q_doc.get_drawings()
                if dr["rect"].height < rect_q.height * 0.80
                and dr["rect"].x1 > 40.0 and dr["rect"].x0 < rect_q.width - 40.0
                and dr["rect"].y0 >= max(mod.HEADER_SAFE_Y, q_prev_bottom - 2.0)
                and dr["rect"].y1 <= q_ytop + 4.0
                and dr["rect"].height >= 4.0 and dr["rect"].width > 10.0
            ]
            if pre_drawings:
                first_dr_y0 = min(r.y0 for r in pre_drawings)
                start_y = max(q_prev_bottom, max(mod.PAGE_CONTENT_TOP, first_dr_y0 - 4.0))
            else:
                start_y = max(q_prev_bottom, max(mod.PAGE_CONTENT_TOP, q_ytop - 4.0))

            search_end_p = next_q[1] if next_q else (num_pages - 1)
            found_total = None
            last_mark_fallback = None
            for p in range(start_p, search_end_p + 1):
                if p > start_p and mod.is_appendix_or_blank_page(doc[p]):
                    if next_q is not None and p < next_q[1]:
                        continue
                    has_later_q_page = any(
                        not mod.is_appendix_or_blank_page(doc[q_p])
                        for q_p in range(p + 1, search_end_p + 1)
                    )
                    if has_later_q_page:
                        continue
                    search_end_p = p - 1
                    break
                footer_limit = mod.get_footer_boundary(doc[p])
                p_dict = doc[p].get_text("dict")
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
                    ltxt = mod.CTRL_CHAR_PAT.sub("", raw_ltxt).strip()
                    if not ltxt:
                        continue
                    if mod.COPYRIGHT_DISCLAIMER_PAT.search(ltxt):
                        break
                    m_tot = mod.TOTAL_BRACKET_PAT.search(ltxt)
                    if m_tot:
                        num_m = re.search(r"\d+", m_tot.group(0))
                        marks_val = int(num_m.group(0)) if num_m else 6
                        found_total = (p, min(footer_limit, ly1 + 6.0), marks_val)
                        break
                    m_sub = mod.MARK_BRACKET_PAT.search(ltxt)
                    if m_sub and (lx1 > doc[p].rect.width * 0.55 or ltxt.endswith(m_sub.group(0))):
                        last_mark_fallback = (p, min(footer_limit, ly1 + 8.0), int(m_sub.group(1)))
                if found_total:
                    break

            if found_total:
                end_p, end_y, _ = found_total
            else:
                if next_q:
                    if next_q[1] == start_p:
                        end_p = start_p
                        end_y = max(start_y + 10.0, next_q[2] - 5.0)
                    else:
                        page_next = doc[next_q[1]]
                        has_content_on_next = any(
                            mod.PAGE_CONTENT_TOP <= b[1] < next_q[2] - 8.0
                            and not (b[3] <= 75.0 and mod.TOP_BARCODE_GLYPH_PAT.match(b[4]))
                            and not mod.BARCODE_HEADER_IGNORE_PAT.search(mod.CTRL_CHAR_PAT.sub("", b[4]))
                            and mod.CTRL_CHAR_PAT.sub("", b[4]).strip() != ""
                            for b in page_next.get_text("blocks")
                        )
                        if has_content_on_next:
                            end_p = next_q[1]
                            end_y = next_q[2] - 5.0
                        else:
                            end_p = next_q[1] - 1
                            end_y = mod.get_footer_boundary(doc[end_p])
                elif last_mark_fallback is not None:
                    end_p, end_y, _ = last_mark_fallback
                else:
                    end_p = search_end_p
                    while end_p > start_p:
                        if mod.is_appendix_or_blank_page(doc[end_p]):
                            end_p -= 1
                        else:
                            break
                    end_y = mod.get_footer_boundary(doc[end_p])

            prev_end_info = (end_p, end_y)

            slices: List[Tuple[int, float, float]] = []

            def _clamp_slice(p_i: int, bnds: Optional[Tuple[float, float]]) -> Optional[Tuple[int, float, float]]:
                if not bnds:
                    return None
                pg = doc[p_i]
                fy = mod.get_footer_boundary(pg)
                y0c = max(bnds[0], mod.PAGE_CONTENT_TOP)
                y1c = min(bnds[1], fy, pg.rect.height - mod.PAGE_CONTENT_BOTTOM_MARGIN)
                if y1c <= y0c + 8.0:
                    return None
                scale = 2.0 if pg.rect.width < 700 else 1.5
                if int(round((y1c - y0c) * scale)) <= 8:
                    return None
                return (p_i, y0c, y1c)

            if start_p == end_p:
                bnds = ext._get_tight_content_bounds(start_p, start_y, end_y, is_continuation=False)
                sl = _clamp_slice(start_p, bnds)
                if sl:
                    slices.append(sl)
            else:
                f1 = mod.get_footer_boundary(doc[start_p])
                bounds1 = ext._get_tight_content_bounds(start_p, start_y, f1, is_continuation=False)
                p1_has_total = False
                if bounds1:
                    sl1 = _clamp_slice(start_p, bounds1)
                    if sl1:
                        slices.append(sl1)
                    p1_text = ext._get_text_in_rect(start_p, bounds1[0], bounds1[1])
                    if mod.TOTAL_BRACKET_PAT.search(mod.CTRL_CHAR_PAT.sub("", p1_text)):
                        p1_has_total = True
                if not p1_has_total:
                    for p in range(start_p + 1, end_p):
                        if mod.is_appendix_or_blank_page(doc[p]):
                            continue
                        fm = mod.get_footer_boundary(doc[p])
                        bounds_m = ext._get_tight_content_bounds(p, mod.CONTINUATION_SAFE_TOP, fm, is_continuation=True)
                        if bounds_m:
                            slm = _clamp_slice(p, bounds_m)
                            if slm:
                                slices.append(slm)
                            p_text = ext._get_text_in_rect(p, bounds_m[0], bounds_m[1])
                            if mod.TOTAL_BRACKET_PAT.search(mod.CTRL_CHAR_PAT.sub("", p_text)):
                                p1_has_total = True
                                break
                    if not p1_has_total and end_y > mod.CONTINUATION_SAFE_TOP + 8.0:
                        if not mod.is_appendix_or_blank_page(doc[end_p]):
                            bounds_e = ext._get_tight_content_bounds(end_p, mod.CONTINUATION_SAFE_TOP, end_y, is_continuation=True)
                            sle = _clamp_slice(end_p, bounds_e)
                            if sle:
                                slices.append(sle)

            exp_h = 0
            for p_i, y0c, y1c in slices:
                pg = doc[p_i]
                scale = 2.0 if pg.rect.width < 700 else 1.5
                exp_h += int(round((y1c - y0c) * scale))

            out[q_num] = {
                "slices": slices,
                "expected_height_px": exp_h,
                "q_pidx": q_pidx,
                "q_ytop": q_ytop,
                "start_y": start_y,
                "end_p": end_p,
                "end_y": end_y,
                "next_q": next_q,
                "stopped_by_bracket6_search": False,
                "stopped_by_bracket6_render": False,
            }
    finally:
        doc.close()

    return out


def simulate_cs_paper(qp_path: str) -> Dict[int, Dict[str, Any]]:
    """
    Runs the EXACT coordinate logic of extract_cs.py without rendering PNGs.
    """
    from pipeline import extract_cs as mod
    ext = mod.CSQPExtractor(qp_path, output_base_dir="scratch/_audit_noop")
    doc = ext.doc
    num_pages = len(doc)
    out: Dict[int, Dict[str, Any]] = {}

    try:
        header_pat = re.compile(r"^([1-9]|[1-2][0-9])(?:\s+|$)")
        primary_qs: List[Tuple[int, int, float]] = []
        expected_q = 1

        for p_idx in range(1, num_pages):
            page = doc[p_idx]
            if mod.is_appendix_or_blank_page(page):
                continue
            footer_lim = mod.get_footer_boundary(page)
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
                    l_clean = mod.CTRL_CHAR_PAT.sub("", l_raw).strip()
                    if l_clean:
                        lines_txt.append(l_clean)
                        if first_sp is None:
                            for s in ln.get("spans", []):
                                if mod.CTRL_CHAR_PAT.sub("", s.get("text", "")).strip():
                                    first_sp = s
                                    break
                if not lines_txt or first_sp is None:
                    continue
                flat_txt = " ".join(lines_txt)
                if mod.BARCODE_HEADER_IGNORE_PAT.search(flat_txt) or mod.FOOTER_PAT.search(flat_txt) or mod.COPYRIGHT_DISCLAIMER_PAT.search(flat_txt):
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

            page_q_doc = doc[q_pidx]
            rect_q = page_q_doc.rect
            q_prev_bottom = mod.PAGE_CONTENT_TOP
            if prev_end_info and prev_end_info[0] == q_pidx:
                q_prev_bottom = min(prev_end_info[1] + 4.0, q_ytop - 2.0)

            pre_drawings = [
                dr["rect"] for dr in page_q_doc.get_drawings()
                if dr["rect"].height < rect_q.height * 0.80
                and dr["rect"].x1 > 40.0 and dr["rect"].x0 < rect_q.width - 40.0
                and dr["rect"].y0 >= max(mod.HEADER_SAFE_Y, q_prev_bottom - 2.0)
                and dr["rect"].y1 <= q_ytop + 4.0
                and dr["rect"].height >= 4.0 and dr["rect"].width > 10.0
            ]
            if pre_drawings:
                first_dr_y0 = min(r.y0 for r in pre_drawings)
                start_y = max(q_prev_bottom, max(mod.PAGE_CONTENT_TOP, first_dr_y0 - 4.0))
            else:
                start_y = max(q_prev_bottom, max(mod.PAGE_CONTENT_TOP, q_ytop - 4.0))

            if next_q:
                if next_q[1] == start_p:
                    full_end_p = start_p
                    full_end_y = max(start_y + 10.0, next_q[2] - 5.0)
                else:
                    page_next = doc[next_q[1]]
                    has_content_on_next = any(
                        mod.PAGE_CONTENT_TOP <= b[1] < next_q[2] - 8.0
                        and not (b[3] <= 75.0 and mod.TOP_BARCODE_GLYPH_PAT.match(b[4]))
                        and not mod.BARCODE_HEADER_IGNORE_PAT.search(mod.CTRL_CHAR_PAT.sub("", b[4]))
                        and not mod.FOOTER_PAT.search(mod.CTRL_CHAR_PAT.sub("", b[4]))
                        and mod.CTRL_CHAR_PAT.sub("", b[4]).strip() != ""
                        for b in page_next.get_text("blocks")
                    )
                    if has_content_on_next:
                        full_end_p = next_q[1]
                        full_end_y = next_q[2] - 5.0
                    else:
                        full_end_p = next_q[1] - 1
                        while full_end_p > start_p and mod.is_appendix_or_blank_page(doc[full_end_p]):
                            full_end_p -= 1
                        full_end_y = mod.get_footer_boundary(doc[full_end_p])
            else:
                full_end_p = num_pages - 1
                while full_end_p > start_p and mod.is_appendix_or_blank_page(doc[full_end_p]):
                    full_end_p -= 1
                full_end_y = mod.get_footer_boundary(doc[full_end_p])
                d_last = doc[full_end_p].get_text("dict")
                for blk in d_last.get("blocks", []):
                    for ln in blk.get("lines", []):
                        raw_ltxt = "".join(s.get("text", "") for s in ln.get("spans", ""))
                        ltxt = mod.CTRL_CHAR_PAT.sub("", raw_ltxt).strip()
                        if mod.COPYRIGHT_DISCLAIMER_PAT.search(ltxt) and ln["bbox"][1] > mod.PAGE_CONTENT_TOP:
                            full_end_y = min(full_end_y, ln["bbox"][1] - 8.0)

            render_end_p = full_end_p
            render_end_y = full_end_y
            while render_end_p > start_p:
                if mod.is_appendix_or_blank_page(doc[render_end_p]) or mod.is_dotted_writing_page(
                    doc[render_end_p], mod.CONTINUATION_SAFE_TOP, render_end_y
                ):
                    render_end_p -= 1
                    render_end_y = mod.get_footer_boundary(doc[render_end_p])
                else:
                    break

            prev_end_info = (full_end_p, full_end_y)

            slices: List[Tuple[int, float, float]] = []

            def _clamp_slice(p_i: int, bnds: Optional[Tuple[float, float]]) -> Optional[Tuple[int, float, float]]:
                if not bnds:
                    return None
                pg = doc[p_i]
                fy = mod.get_footer_boundary(pg)
                y0c = max(bnds[0], mod.PAGE_CONTENT_TOP)
                y1c = min(bnds[1], fy, pg.rect.height - mod.PAGE_CONTENT_BOTTOM_MARGIN)
                if y1c <= y0c + 8.0:
                    return None
                scale = 2.0 if pg.rect.width < 700 else 1.5
                if int(round((y1c - y0c) * scale)) <= 8:
                    return None
                return (p_i, y0c, y1c)

            if start_p == render_end_p:
                bnds = ext._get_tight_content_bounds(start_p, start_y, render_end_y, is_continuation=False)
                sl = _clamp_slice(start_p, bnds)
                if sl:
                    slices.append(sl)
            else:
                f1 = mod.get_footer_boundary(doc[start_p])
                bounds1 = ext._get_tight_content_bounds(start_p, start_y, f1, is_continuation=False)
                sl1 = _clamp_slice(start_p, bounds1)
                if sl1:
                    slices.append(sl1)
                for p in range(start_p + 1, render_end_p):
                    if mod.is_appendix_or_blank_page(doc[p]):
                        continue
                    fm = mod.get_footer_boundary(doc[p])
                    if mod.is_dotted_writing_page(doc[p], mod.CONTINUATION_SAFE_TOP, fm):
                        continue
                    bounds_m = ext._get_tight_content_bounds(p, mod.CONTINUATION_SAFE_TOP, fm, is_continuation=True)
                    slm = _clamp_slice(p, bounds_m)
                    if slm:
                        slices.append(slm)
                if render_end_y > mod.CONTINUATION_SAFE_TOP + 8.0 and not mod.is_appendix_or_blank_page(doc[render_end_p]):
                    if not mod.is_dotted_writing_page(doc[render_end_p], mod.CONTINUATION_SAFE_TOP, render_end_y):
                        bounds_e = ext._get_tight_content_bounds(render_end_p, mod.CONTINUATION_SAFE_TOP, render_end_y, is_continuation=True)
                        sle = _clamp_slice(render_end_p, bounds_e)
                        if sle:
                            slices.append(sle)

            exp_h = 0
            for p_i, y0c, y1c in slices:
                pg = doc[p_i]
                scale = 2.0 if pg.rect.width < 700 else 1.5
                exp_h += int(round((y1c - y0c) * scale))

            out[q_num] = {
                "slices": slices,
                "expected_height_px": exp_h,
                "q_pidx": q_pidx,
                "q_ytop": q_ytop,
                "start_y": start_y,
                "end_p": render_end_p,
                "end_y": render_end_y,
                "next_q": next_q,
                "stopped_by_bracket6_search": False,
                "stopped_by_bracket6_render": False,
            }
    finally:
        doc.close()

    return out


def simulate_math_paper(qp_path: str) -> Dict[int, Dict[str, Any]]:
    """
    Runs the EXACT coordinate logic of extract_math.py without rendering PNGs.
    """
    from pipeline import extract_math as mod
    ext = mod.MathQPExtractor(qp_path, output_base_dir="scratch/_audit_noop")
    doc = ext.doc
    year = ext.meta["year"]
    num_pages = len(doc)
    out: Dict[int, Dict[str, Any]] = {}

    try:
        start_page = 1
        for p_idx in range(min(4, num_pages)):
            txt = doc[p_idx].get_text()
            if mod.is_formula_or_cover_page(p_idx, txt, year):
                start_page = p_idx + 1
            else:
                break

        question_occurrences: List[Tuple[int, int, float, str]] = []
        current_q = 0

        for p_idx in range(start_page, num_pages):
            page = doc[p_idx]
            if mod.is_appendix_or_blank_page(page):
                continue
            ph = page.rect.height
            text_dict = page.get_text("dict")
            lines = []
            for block in text_dict.get("blocks", []):
                for line in block.get("lines", []):
                    lines.append(line)
            lines.sort(key=lambda l: (l["bbox"][1], l["bbox"][0]))

            for line in lines:
                line_full_txt = mod.CTRL_CHAR_PAT.sub("", "".join(s.get("text", "") for s in line.get("spans", []))).strip()
                if not line_full_txt:
                    continue
                if re.search(r"is printed on the next page|\[Turn over|\bTurn over\b", line_full_txt, re.IGNORECASE):
                    continue
                target_q = current_q + 1
                first_span = next((s for s in line.get("spans", []) if mod.CTRL_CHAR_PAT.sub("", s.get("text", "")).strip()), None)
                if not first_span:
                    continue
                x0, y0, x1, y1 = first_span["bbox"]
                if 30.0 <= x0 < 64.0 and 50.0 <= y0 <= ph - 50.0:
                    txt = mod.CTRL_CHAR_PAT.sub("", first_span["text"]).strip()
                    m = re.match(rf"^{target_q}(?:\b|\s*\([a-z]\))", txt)
                    if m:
                        font = first_span["font"].lower()
                        is_bold = "bold" in font or bool(first_span.get("flags", 0) & 16) or "allandnone" in font
                        if is_bold:
                            current_q = target_q
                            question_occurrences.append((target_q, p_idx, y0, txt))

        def _clamp_math(p_i: int, bnds: Optional[Tuple[float, float]], is_cont: bool) -> Optional[Tuple[int, float, float]]:
            if not bnds:
                return None
            pg = doc[p_i]
            fy = mod.get_footer_boundary(pg)
            min_top = mod.CONTINUATION_SAFE_TOP if is_cont else mod.PAGE_CONTENT_TOP
            y0c = max(bnds[0], min_top)
            y1c = min(bnds[1], fy, pg.rect.height - mod.PAGE_CONTENT_BOTTOM_MARGIN)
            if y1c <= y0c + 8.0:
                return None
            return (p_i, y0c, y1c)

        for i, (q_num, p_start, y_start, _) in enumerate(question_occurrences):
            is_last = (i == len(question_occurrences) - 1)
            next_q = question_occurrences[i + 1] if not is_last else None
            prev_q = question_occurrences[i - 1] if i > 0 else None

            page_start_doc = doc[p_start]
            rect_start = page_start_doc.rect
            q_prev_bottom = mod.PAGE_CONTENT_TOP
            if prev_q and prev_q[1] == p_start:
                prev_y_top = prev_q[2]
                last_mark_prev = None
                for lx0, ly0, lx1, ly1, _, ltxt in mod._iter_page_lines(page_start_doc):
                    if prev_y_top <= ly0 < y_start - 2.0 and ly1 < y_start + 2.0:
                        if re.search(r"\[(?:\d{1,2}|Total:\s*\d+)\]", ltxt):
                            if last_mark_prev is None or ly1 > last_mark_prev:
                                last_mark_prev = ly1
                if last_mark_prev is not None:
                    q_prev_bottom = min(last_mark_prev + 4.0, y_start - 2.0)
                else:
                    q_prev_bottom = min(prev_y_top + 16.0, y_start - 2.0)

            pre_drawings = [
                dr["rect"] for dr in page_start_doc.get_drawings()
                if dr["rect"].height < rect_start.height * 0.80
                and dr["rect"].x1 > 40.0 and dr["rect"].x0 < rect_start.width - 40.0
                and dr["rect"].y0 >= max(mod.HEADER_SAFE_Y, q_prev_bottom - 2.0)
                and dr["rect"].y1 <= y_start + 4.0
                and dr["rect"].height >= 4.0 and dr["rect"].width > 10.0
            ]
            if pre_drawings:
                first_dr_y0 = min(r.y0 for r in pre_drawings)
                effective_y_start = max(q_prev_bottom, max(mod.PAGE_CONTENT_TOP, first_dr_y0 - 4.0))
            else:
                effective_y_start = max(q_prev_bottom, max(mod.PAGE_CONTENT_TOP, y_start - 5.0))

            slices: List[Tuple[int, float, float]] = []

            if next_q and next_q[1] == p_start:
                page = doc[p_start]
                footer_y = mod.get_footer_boundary(page)
                y_end = min(next_q[2] - 5.0, footer_y)
                bnds = ext._get_tight_content_bounds(p_start, effective_y_start, y_end, is_continuation=False, next_q_num=next_q[0])
                sl = _clamp_math(p_start, bnds, False)
                if sl:
                    slices.append(sl)
            elif is_last:
                page_last = doc[p_start]
                footer_yl = mod.get_footer_boundary(page_last)
                bnds = ext._get_tight_content_bounds(p_start, effective_y_start, footer_yl, is_continuation=False, next_q_num=None)
                sl = _clamp_math(p_start, bnds, False)
                if sl:
                    slices.append(sl)
                curr_p = p_start + 1
                while curr_p < num_pages:
                    if mod.is_appendix_or_blank_page(doc[curr_p]):
                        break
                    page_cont = doc[curr_p]
                    footer_cont = mod.get_footer_boundary(page_cont)
                    bnds_c = ext._get_tight_content_bounds(curr_p, mod.CONTINUATION_SAFE_TOP, footer_cont, is_continuation=True, next_q_num=None)
                    if bnds_c and (bnds_c[1] - bnds_c[0] >= 12.0):
                        slc = _clamp_math(curr_p, bnds_c, True)
                        if slc:
                            slices.append(slc)
                    else:
                        break
                    curr_p += 1
            else:
                page_first = doc[p_start]
                footer_y1 = mod.get_footer_boundary(page_first)
                bnds1 = ext._get_tight_content_bounds(p_start, effective_y_start, footer_y1, is_continuation=False, next_q_num=None)
                sl1 = _clamp_math(p_start, bnds1, False)
                if sl1:
                    slices.append(sl1)

                p_end = next_q[1] if next_q else (p_start + 1)
                if not next_q and p_end < num_pages and mod.is_appendix_or_blank_page(doc[p_end]):
                    p_end = p_start
                for mid_p in range(p_start + 1, p_end):
                    if mid_p >= num_pages:
                        break
                    if mod.is_appendix_or_blank_page(doc[mid_p]):
                        continue
                    page_mid = doc[mid_p]
                    footer_ym = mod.get_footer_boundary(page_mid)
                    bnds_m = ext._get_tight_content_bounds(mid_p, mod.CONTINUATION_SAFE_TOP, footer_ym, is_continuation=True, next_q_num=None)
                    slm = _clamp_math(mid_p, bnds_m, True)
                    if slm:
                        slices.append(slm)
                if next_q and next_q[1] == p_end and p_end > p_start and p_end < num_pages:
                    y_end_last = next_q[2] - 5.0
                    if y_end_last > mod.CONTINUATION_SAFE_TOP + 12.0:
                        bnds_e = ext._get_tight_content_bounds(p_end, mod.CONTINUATION_SAFE_TOP, y_end_last, is_continuation=True, next_q_num=next_q[0])
                        if bnds_e and (bnds_e[1] - bnds_e[0] >= 12.0):
                            sle = _clamp_math(p_end, bnds_e, True)
                            if sle:
                                slices.append(sle)

            exp_h = 0
            for p_i, y0c, y1c in slices:
                pg = doc[p_i]
                scale = 2.0 if pg.rect.width < 700 else 1.5
                exp_h += int(round((y1c - y0c) * scale))

            out[q_num] = {
                "slices": slices,
                "expected_height_px": exp_h,
                "q_pidx": p_start,
                "q_ytop": y_start,
                "start_y": effective_y_start,
                "end_p": slices[-1][0] if slices else p_start,
                "end_y": slices[-1][2] if slices else effective_y_start,
                "next_q": next_q,
                "stopped_by_bracket6_search": False,
                "stopped_by_bracket6_render": False,
                "start_page_content": start_page,
            }
    finally:
        doc.close()

    return out


# ---------------------------------------------------------------------------
# Deep Paper-Level Content Checks (a)-(e)
# ---------------------------------------------------------------------------

def _is_boilerplate_block(page: Any, b: Tuple[float, float, float, float, str, int, int]) -> bool:
    """Returns True if a PDF text block is header/footer/barcode/margin/appendix boilerplate."""
    pw, ph = page.rect.width, page.rect.height
    x0, y0, x1, y1, raw = b[0], b[1], b[2], b[3], b[4]

    # Top barcode glyph line (y < 75, only commas/tabs/control chars)
    if y1 <= 75.0 and TOP_BARCODE_GLYPH_RE.match(raw):
        return True
    # Vertical side margins ("DO NOT WRITE IN THIS MARGIN")
    if x1 < 30.0 or x0 > pw - 30.0:
        return True
    # Top page header / page number / scanner ID
    if y1 <= 56.0:
        return True
    # Bottom running footer / 2D barcode below actual footer (content can go up to ~794 on 842pt A4; 2D barcode starts ~792.9)
    if y0 >= ph - 48.0:
        return True
    if y0 >= ph * 0.88 and re.search(r"[ĬĭĥĦĪīĊċÅÆĠġõÕ]", raw):
        return True
    # Legacy PUA barcode font (e.g. \uf02a\uf038...)
    if re.fullmatch(r"[\uf000-\uf8ff\s]+", raw):
        return True

    txt = clean_ctrl(raw).strip()
    if not txt:
        return True
    # Only dots / answer lines / whitespace / punctuation (not substantive prompt text)
    if re.fullmatch(r"[\.\s_\-–—•]+", txt):
        return True
    # Single page number near top or bottom
    if (y1 <= 62.0 or y0 >= ph - 60.0) and re.fullmatch(r"\d{1,2}", txt):
        return True
    if BOILERPLATE_RE.search(txt):
        return True
    return False


def _is_page_appendix_or_blank(page: Any) -> bool:
    txt = clean_ctrl(page.get_text()).strip()
    low = txt.lower()
    if len(txt) < 20:
        return True
    if "blank page" in low and len(txt) < 400:
        return True
    if "additional page" in low and "if you use" in low:
        return True
    if "the periodic table of elements" in low or ("the periodic table" in low and "lanthanoids" in low):
        return True
    if ("notes for use in qualitative analysis" in low or "qualitative analysis notes" in low) and "tests for anions" in low:
        return True
    if "permission to reproduce items" in low and not re.search(r"\[\d{1,2}\]", txt) and not re.search(r"^\s*\(a\)", txt, re.M):
        return True
    if "formula sheet" in low or ("area of trapezium" in low and "volume of cone" in low):
        return True
    return False


def _extract_qp_slice_marks(doc: Any, slices: List[Tuple[int, float, float]]) -> Tuple[int, Optional[int]]:
    """
    Sums individual [n] mark brackets inside the exact rendered slices,
    and returns (sum_submarks, total_bracket_val_or_None).
    Uses right-aligned / end-of-line [n] detection so prose brackets aren't miscounted.
    """
    sub_sum = 0
    total_val: Optional[int] = None
    for p_i, y0, y1 in slices:
        page = doc[p_i]
        pw = page.rect.width
        clip = fitz.Rect(36.0, max(0.0, y0 - 1.5), pw - 36.0, min(page.rect.height, y1 + 1.5))
        d = page.get_text("dict", clip=clip)
        for blk in d.get("blocks", []):
            for line in blk.get("lines", []):
                line_txt = clean_ctrl("".join(s.get("text", "") for s in line.get("spans", []))).strip()
                if not line_txt:
                    continue
                mt = TOTAL_BRACKET_RE.search(line_txt)
                if mt:
                    total_val = int(mt.group(1))
                    continue
                # Find individual [n] mark tags — usually right-aligned (span x0 > 380) or at end of line
                for sp in line.get("spans", []):
                    stxt = clean_ctrl(sp.get("text", "")).strip()
                    if not stxt or "[" not in stxt:
                        continue
                    sx0 = sp["bbox"][0]
                    # Accept if right side of page OR at end of line preceded by dots/spaces/word
                    for m in re.finditer(r"\[(\d{1,2})\]", stxt):
                        val = int(m.group(1))
                        if 1 <= val <= 15:
                            if sx0 >= pw * 0.55 or line_txt.endswith(m.group(0)) or re.search(r"(?:\.{3,}|\s)\[" + str(val) + r"\]\s*$", line_txt):
                                sub_sum += val
    return sub_sum, total_val


def _check_leading_qnum(doc: Any, q_num: int, slices: List[Tuple[int, float, float]], q_ytop: float) -> Tuple[bool, str]:
    """
    Check (a): Verify the top of slices[0] actually contains the bold/left-margin question number `q_num`.
    """
    if not slices:
        return False, "No rendered slices produced"

    p0, y0, y1 = slices[0]
    page = doc[p0]
    pw = page.rect.width

    # Quick check: if slices[0].y0 starts well below detected q_ytop (+8pt), the question number was clipped!
    clip = fitz.Rect(36.0, max(0.0, y0 - 2.0), pw - 36.0, min(y1, y0 + 220.0))
    d = page.get_text("dict", clip=clip)

    found_q_line_y: Optional[float] = None
    first_left_text_y: Optional[float] = None
    q_re = re.compile(rf"^{q_num}(?:\b|\s|$|\()")

    lines = []
    for blk in d.get("blocks", []):
        for line in blk.get("lines", []):
            lines.append(line)
    lines.sort(key=lambda l: (l["bbox"][1], l["bbox"][0]))

    for line in lines:
        lx0, ly0, lx1, ly1 = line["bbox"]
        ltxt = clean_ctrl("".join(s.get("text", "") for s in line.get("spans", []))).strip()
        if not ltxt or re.fullmatch(r"[\.\s_\-–—]+", ltxt):
            continue
        if lx0 < 78.0:
            if first_left_text_y is None:
                first_left_text_y = ly0
            if q_re.match(ltxt):
                # Verify bold or far-left margin (x0 < 56)
                first_span = next((s for s in line.get("spans", []) if clean_ctrl(s.get("text", "")).strip()), None)
                is_bold = False
                if first_span:
                    font = first_span.get("font", "").lower()
                    is_bold = ("bold" in font) or bool(first_span.get("flags", 0) & 16) or (first_span["bbox"][0] < 56.0)
                if is_bold:
                    found_q_line_y = ly0
                    break

    if found_q_line_y is None:
        return False, f"Bold/left-margin Q{q_num} not found in top of first slice (p.{p0 + 1} y0={y0:.1f}, raw_q_ytop={q_ytop:.1f})"
    if first_left_text_y is not None and found_q_line_y > first_left_text_y + 45.0:
        return False, f"Q{q_num} found far below slice top (first_text_y={first_left_text_y:.1f}, q_y={found_q_line_y:.1f})"
    return True, ""


def _split_subpart_tokens(sub: str) -> Tuple[Optional[str], Optional[str]]:
    """Splits '(a)(ii)' -> ('(a)', '(ii)'), '(c)' -> ('(c)', None), '(ii)' -> (None, '(ii)')."""
    parts = re.findall(r"\([a-z]+\)", sub.lower())
    letter = None
    roman = None
    roman_set = {"(i)", "(ii)", "(iii)", "(iv)", "(v)", "(vi)", "(vii)", "(viii)", "(ix)", "(x)"}
    for pt in parts:
        if pt in roman_set and letter is not None:
            roman = pt
        elif len(pt) == 3 and pt[1].isalpha() and letter is None:
            letter = pt
        elif pt in roman_set and roman is None:
            roman = pt
    return letter, roman


def _check_subpart_parity(cropped_text: str, ms_subs: List[str]) -> Tuple[Optional[str], Optional[str]]:
    """
    Check (b): Verify opening sub-part and closing sub-part from MS appear in cropped_text.
    Returns (missing_first_msg_or_None, missing_last_msg_or_None).
    """
    if not ms_subs:
        return None, None

    clean_t = clean_ctrl(cropped_text).lower()
    # Normalize whitespace so '(a)  (i)' or '(a)\n(i)' matches cleanly
    norm_t = re.sub(r"\s+", " ", clean_t)

    # Opening sub-part
    first_sub = ms_subs[0]
    first_letter, first_roman = _split_subpart_tokens(first_sub)
    miss_first = None
    if first_letter:
        # Must appear as standalone label e.g. '(a)'
        if re.search(rf"(?:^|\s|\d){re.escape(first_letter)}(?:\s|$|\()", norm_t) is None:
            miss_first = f"Opening MS sub-part '{first_sub}' (label {first_letter}) missing from cropped QP"
        elif first_roman and re.search(rf"(?:^|\s|\)){re.escape(first_roman)}(?:\s|$)", norm_t) is None:
            miss_first = f"Opening MS sub-part '{first_sub}' (roman {first_roman}) missing from cropped QP"

    # Closing sub-part
    last_sub = ms_subs[-1]
    last_letter, last_roman = _split_subpart_tokens(last_sub)
    miss_last = None
    if last_letter:
        m_last_l = list(re.finditer(rf"(?:^|\s|\d){re.escape(last_letter)}(?:\s|$|\()", norm_t))
        if not m_last_l:
            miss_last = f"Closing MS sub-part '{last_sub}' (label {last_letter}) missing from cropped QP"
        elif last_roman:
            # Check that last_roman appears AFTER ANY occurrence of last_letter (avoid false fail when
            # closing prompt cross-references e.g. 'your answer in (b)(i)' after '(ii)')
            found_after = any(
                re.search(rf"(?:^|\s|\)){re.escape(last_roman)}(?:\s|$)", norm_t[m.start():]) is not None
                for m in m_last_l
            )
            if not found_after:
                miss_last = f"Closing MS sub-part '{last_sub}' (roman {last_roman} after {last_letter}) missing from cropped QP"

    return miss_first, miss_last


def audit_paper_deep(
    subject: str,
    paper_id: str,
    paper_num: int,
    qp_path: str,
    ms_path: Optional[str],
    paper_questions: List[Dict[str, Any]],
) -> Dict[int, Dict[str, Any]]:
    """
    Performs checks (a)-(e) + root-cause diagnosis on all questions of a single non-MCQ paper.
    Returns {q_num: {"issues": [...], "expected_height_px": int, "root_causes": [...]}}.
    """
    per_q: Dict[int, Dict[str, Any]] = {}
    if not fitz or not qp_path or not os.path.exists(qp_path):
        return per_q

    is_science = subject in ("0610", "0620", "0625")
    if is_science and paper_num in (1, 2):
        return per_q  # MCQ papers handled separately

    # 1. Simulate exact extractor crop coordinates
    if is_science:
        sim = simulate_science_theory_paper(subject, qp_path)
    elif subject == "0478":
        sim = simulate_cs_paper(qp_path)
    else:
        sim = simulate_math_paper(qp_path)

    # 2. Parse official Mark Scheme structure
    ms_subparts, ms_marks = parse_ms_structure(ms_path) if ms_path else ({}, {})
    # Check if MS total looks coherent (sanity check for mark sum comparisons)
    ms_paper_sum = sum(ms_marks.values())

    doc = fitz.open(qp_path)
    num_pages = len(doc)

    try:
        # Map dataset records by question_number
        ds_by_q = {int(q.get("question_number") or 0): q for q in paper_questions}
        all_q_nums = sorted(set(sim.keys()) | set(ds_by_q.keys()))

        # Build claimed intervals per page across all extracted questions
        claimed_by_page: Dict[int, List[Tuple[float, float, int]]] = defaultdict(list)
        for qn, info in sim.items():
            for p_i, y0, y1 in info["slices"]:
                claimed_by_page[p_i].append((y0, y1, qn))
        for p_i in claimed_by_page:
            claimed_by_page[p_i].sort()

        # Pre-check each question
        for q_num in all_q_nums:
            issues: List[Dict[str, str]] = []
            root_causes: List[str] = []
            ds_q = ds_by_q.get(q_num)
            info = sim.get(q_num)

            if not info or not info["slices"]:
                if ds_q:
                    issues.append({
                        "code": "TOP_CLIP_NO_QNUM",
                        "category": "Top Clip",
                        "message": f"Current extractor failed to detect/slice Q{q_num} in source PDF",
                    })
                    root_causes.append("MISSED_Q_DETECTION")
                per_q[q_num] = {"issues": issues, "expected_height_px": 0, "root_causes": root_causes}
                continue

            slices = info["slices"]
            exp_h = info["expected_height_px"]

            # Extract cropped text strictly inside rendered slices
            slice_texts = []
            for p_i, y0, y1 in slices:
                pg = doc[p_i]
                clip = fitz.Rect(36.0, y0, pg.rect.width - 36.0, y1)
                slice_texts.append(pg.get_text(clip=clip))
            cropped_text = "\n".join(slice_texts)
            cropped_clean = clean_ctrl(cropped_text)

            # Check if control chars (\x07/\x08/\x1f) exist on this question's pages in source PDF
            # AND were dropped by BARCODE_HEADER_IGNORE_PAT!
            has_ctrl_drop_above = False
            has_ctrl_drop_below = False
            has_ctrl_drop_mid = False

            # (a) Leading question-number check
            ok_qnum, qnum_msg = _check_leading_qnum(doc, q_num, slices, info["q_ytop"])
            if not ok_qnum:
                issues.append({
                    "code": "TOP_CLIP_NO_QNUM",
                    "category": "Top Clip",
                    "message": qnum_msg,
                })

            # (b) First & last sub-part parity check (from MS)
            subs = ms_subparts.get(q_num, [])
            miss_first, miss_last = _check_subpart_parity(cropped_clean, subs)
            if miss_first:
                issues.append({
                    "code": "MISSING_FIRST_SUBPART",
                    "category": "Top Clip",
                    "message": miss_first,
                })
            if miss_last:
                issues.append({
                    "code": "MISSING_LAST_SUBPART",
                    "category": "Bottom Truncation",
                    "message": miss_last,
                })

            # Determine full true PDF range for this question (up to next_q or end of paper before appendix/blank)
            next_q = info["next_q"]
            raw_p_start = info["q_pidx"]
            raw_p_end = next_q[1] if next_q else (num_pages - 1)
            source_q_text_parts = []
            for p_i in range(raw_p_start, raw_p_end + 1):
                if p_i > raw_p_start and _is_page_appendix_or_blank(doc[p_i]):
                    if next_q is not None and p_i < next_q[1]:
                        continue
                    has_later = any(not _is_page_appendix_or_blank(doc[qp]) for qp in range(p_i + 1, raw_p_end + 1))
                    if has_later:
                        continue
                    break
                pg = doc[p_i]
                ry0 = max(55.0, info["q_ytop"] - 4.0) if p_i == raw_p_start else 55.0
                ry1 = (next_q[2] - 4.0) if (next_q and p_i == next_q[1]) else (pg.rect.height - 44.0)
                if ry1 > ry0 + 5.0:
                    source_q_text_parts.append(pg.get_text(clip=fitz.Rect(36.0, ry0, pg.rect.width - 36.0, ry1)))
            source_q_clean = clean_ctrl("\n".join(source_q_text_parts))
            src_tot_m = TOTAL_BRACKET_RE.search(source_q_clean)
            src_total_val = int(src_tot_m.group(1)) if src_tot_m else None

            # (c) [Total: N] terminator check (Science theory/ATP only)
            qp_sub_sum, crop_total_val = _extract_qp_slice_marks(doc, slices)
            if is_science:
                has_total_in_crop = bool(TOTAL_BRACKET_RE.search(cropped_clean))
                if not has_total_in_crop:
                    # Only flag if [Total: actually exists in the source PDF for this question,
                    # OR if it's a multi-part / Paper 3/4 question (Paper 6 single-part 6/7m questions omit [Total:]).
                    if src_total_val is not None or paper_num in (3, 4):
                        issues.append({
                            "code": "MISSING_TOTAL_TAG",
                            "category": "Bottom Truncation",
                            "message": f"[Total: {src_total_val or '?'}] missing from cropped QP (source has [Total: {src_total_val}])",
                        })

            # (d) QP-vs-MS / dataset mark sum check
            ds_marks = int(ds_q.get("total_marks") or 0) if ds_q else 0
            ms_q_marks = ms_marks.get(q_num, 0)
            # Determine best ground-truth total marks
            gt_marks = src_total_val if src_total_val is not None else (ms_q_marks if ms_q_marks > 0 else ds_marks)

            # Flag if cropped QP mark sum is clearly less than ground truth (missing marks!)
            # or if dataset total_marks disagrees with source [Total: N]
            mark_mismatch_msgs = []
            if src_total_val is not None and ds_marks > 0 and ds_marks != src_total_val:
                mark_mismatch_msgs.append(f"dataset total_marks={ds_marks} != source [Total: {src_total_val}]")
            if gt_marks > 0 and qp_sub_sum > 0 and qp_sub_sum != gt_marks:
                # For Math 0580, some questions have no [Total:], rely on MS if MS parsed cleanly
                if is_science or (ms_q_marks > 0 and ms_paper_sum >= 40 and qp_sub_sum < ms_q_marks):
                    mark_mismatch_msgs.append(
                        f"cropped QP sum [{qp_sub_sum}] != expected {gt_marks} (source_total={src_total_val}, ms={ms_q_marks}, ds={ds_marks})"
                    )
            elif gt_marks > 0 and qp_sub_sum == 0 and is_science:
                mark_mismatch_msgs.append(f"cropped QP has 0 mark tags vs expected {gt_marks}")

            if mark_mismatch_msgs:
                issues.append({
                    "code": "MARK_SUM_MISMATCH",
                    "category": "Mark Mismatch",
                    "message": "; ".join(mark_mismatch_msgs),
                })

            # Banned text & running footer-leak check inside ACTUAL rendered slices
            for p_i, y0, y1 in slices:
                pg = doc[p_i]
                pg_clip_raw = pg.get_text(clip=fitz.Rect(36.0, y0, pg.rect.width - 36.0, y1))
                pg_clip_txt = clean_ctrl(pg_clip_raw).lower()
                if "blank page" in pg_clip_txt and len(pg_clip_txt.strip()) <= 120:
                    issues.append({"code": "BANNED_TEXT", "category": "Banned Text", "message": f"Captured 'blank page' inside crop on p.{p_i + 1}"})
                elif "the periodic table of elements" in pg_clip_txt or ("the periodic table" in pg_clip_txt and "lanthanoids" in pg_clip_txt):
                    issues.append({"code": "BANNED_TEXT", "category": "Banned Text", "message": f"Captured Periodic Table appendix inside crop on p.{p_i + 1}"})
                elif "notes for use in qualitative analysis" in pg_clip_txt and "tests for anions" in pg_clip_txt:
                    issues.append({"code": "BANNED_TEXT", "category": "Banned Text", "message": f"Captured Qualitative Analysis Notes appendix inside crop on p.{p_i + 1}"})
                # Safeguard #1: verify ZERO running footers leaked into the bottom of the crop!
                if re.search(r"©\s*ucles|©\s*cambridge|\b0(?:580|610|620|625)/\d{2}/|\[turn\s+over", pg_clip_txt):
                    issues.append({"code": "FOOTER_LEAK", "category": "Footer Leak", "message": f"Running footer leaked into crop on p.{p_i + 1} (y1={y1:.1f})"})
                if y1 > pg.rect.height * 0.85 and re.search(r"[ĬĭĥĦĪīĊċÅÆĠġ]", pg_clip_raw):
                    issues.append({"code": "FOOTER_LEAK", "category": "Footer Leak", "message": f"2D bottom barcode leaked into crop on p.{p_i + 1} (y1={y1:.1f})"})

            # Root-cause attribution from simulator flags
            if info["stopped_by_bracket6_search"]:
                root_causes.append("PREMATURE_BRACKET_6_SEARCH")
            if info["stopped_by_bracket6_render"]:
                root_causes.append("PREMATURE_BRACKET_6_RENDER")

            per_q[q_num] = {
                "issues": issues,
                "expected_height_px": exp_h,
                "root_causes": root_causes,
                "slices": slices,
                "q_pidx": info["q_pidx"],
                "q_ytop": info["q_ytop"],
                "next_q": next_q,
                "has_ctrl_drop": False,
                "has_bottom_margin_62_clip": False,
                "is_last_math": (not is_science and next_q is None),
            }

        # (e) Unclaimed PDF Text Check across all non-appendix content pages
        content_start_page = 1
        if not is_science and sim:
            content_start_page = next(iter(sim.values())).get("start_page_content", 1)

        # Build ordered question spans to attribute unclaimed blocks accurately
        ordered_qs = sorted(q for q in sim.keys() if sim[q]["slices"])
        for p_idx in range(content_start_page, num_pages):
            page = doc[p_idx]
            if _is_page_appendix_or_blank(page):
                continue
            claimed = claimed_by_page.get(p_idx, [])

            for b in page.get_text("blocks"):
                if _is_boilerplate_block(page, b):
                    continue
                bx0, by0, bx1, by1, raw_txt = b[0], b[1], b[2], b[3], b[4]
                b_mid = 0.5 * (by0 + by1)

                # Check if covered by any claimed slice on this page (with 3pt tolerance)
                covered = False
                for cy0, cy1, _ in claimed:
                    if (by0 >= cy0 - 4.0 and by1 <= cy1 + 4.0) or (cy0 - 2.0 <= b_mid <= cy1 + 2.0):
                        covered = True
                        break
                if covered:
                    continue

                clean_snippet = clean_ctrl(raw_txt).strip().replace("\n", " ")[:70]
                has_ctrl = bool(CTRL_CHAR_RE.search(raw_txt))

                # Attribute this unclaimed block to the owning question
                owner_q: Optional[int] = None
                position: str = "BELOW"  # ABOVE, BELOW, or MID

                if claimed:
                    # Check if above the first slice on this page
                    first_cy0, _, first_qn = claimed[0]
                    last_cy0, last_cy1, last_qn = claimed[-1]
                    if b_mid < first_cy0:
                        # If first_qn STARTS on this page, it's ABOVE first_qn; else it's MID (continuation top clipped!)
                        owner_q = first_qn
                        position = "ABOVE" if sim[first_qn]["q_pidx"] == p_idx else "MID"
                    elif b_mid > last_cy1:
                        owner_q = last_qn
                        position = "BELOW"
                    else:
                        # Between two slices on the same page
                        for ci in range(len(claimed) - 1):
                            _, c1_y1, q1 = claimed[ci]
                            c2_y0, _, q2 = claimed[ci + 1]
                            if c1_y1 < b_mid < c2_y0:
                                # Closer to q2 if q2's raw q_ytop <= b_mid
                                if sim[q2]["q_pidx"] == p_idx and by0 >= sim[q2]["q_ytop"] - 6.0:
                                    owner_q = q2
                                    position = "ABOVE"
                                else:
                                    owner_q = q1
                                    position = "BELOW"
                                break
                else:
                    # Entire non-blank page was unclaimed! Attribute to the last question that started BEFORE this page
                    prior_qs = [qn for qn in ordered_qs if sim[qn]["q_pidx"] < p_idx]
                    if prior_qs:
                        owner_q = prior_qs[-1]
                        position = "BELOW"
                    elif ordered_qs:
                        owner_q = ordered_qs[0]
                        position = "ABOVE"

                if owner_q is not None and owner_q in per_q:
                    code = f"UNCLAIMED_TEXT_{position}"
                    cat = "Top Clip" if position == "ABOVE" else ("Mid-Page Clip" if position == "MID" else "Bottom Truncation")
                    # Deduplicate per (question, code, page) so we don't emit 20 issues for 20 lines on one dropped page
                    existing = [iss for iss in per_q[owner_q]["issues"] if iss["code"] == code and f"p.{p_idx + 1}" in iss["message"]]
                    if not existing:
                        per_q[owner_q]["issues"].append({
                            "code": code,
                            "category": cat,
                            "message": f"Unclaimed text on p.{p_idx + 1} (y={by0:.1f}..{by1:.1f}{', ctrl-char' if has_ctrl else ''}): {clean_snippet!r}",
                        })
                    if has_ctrl:
                        per_q[owner_q]["has_ctrl_drop"] = True
                    if by0 >= page.rect.height - 72.0 and by1 <= page.rect.height - 40.0:
                        per_q[owner_q]["has_bottom_margin_62_clip"] = True

        # Finalize root-cause tags for each question
        for qn, entry in per_q.items():
            if not entry["issues"]:
                continue
            codes = {iss["code"] for iss in entry["issues"]}
            rc = entry["root_causes"]
            if entry.get("has_ctrl_drop"):
                rc.append("CTRL_CHAR_FILTER_CLIP")
            if entry.get("has_bottom_margin_62_clip"):
                rc.append("BOTTOM_MARGIN_62_CLIP")
            if "FOOTER_LEAK" in codes:
                rc.append("FOOTER_LEAK")
            if entry.get("is_last_math") and ("UNCLAIMED_TEXT_BELOW" in codes or "MISSING_LAST_SUBPART" in codes):
                rc.append("MATH_TERMINAL_CONT_DROP")
            if not rc:
                if "TOP_CLIP_NO_QNUM" in codes or "MISSING_FIRST_SUBPART" in codes or "UNCLAIMED_TEXT_ABOVE" in codes:
                    rc.append("OTHER_TOP_CLIP")
                elif "MISSING_LAST_SUBPART" in codes or "MISSING_TOTAL_TAG" in codes or "UNCLAIMED_TEXT_BELOW" in codes:
                    rc.append("OTHER_BOTTOM_TRUNCATION")
                elif "UNCLAIMED_TEXT_MID" in codes:
                    rc.append("OTHER_MID_CLIP")
                elif "MARK_SUM_MISMATCH" in codes:
                    rc.append("MARK_SUM_ONLY")
                elif "BANNED_TEXT" in codes:
                    rc.append("BANNED_TEXT_LEAK")
    finally:
        doc.close()

    return per_q


# ---------------------------------------------------------------------------
# Per-Question Audit Merger & Subject Orchestrator
# ---------------------------------------------------------------------------

def audit_question_record(
    q: Dict[str, Any],
    deep_info: Optional[Dict[str, Any]],
    search_dirs: List[str],
    max_height: int = 4800,
) -> Dict[str, Any]:
    qid = q.get("id", "unknown_id")
    subject = str(q.get("subject", ""))
    year = q.get("year")
    series = q.get("series", "")
    paper = q.get("paper")
    variant = q.get("variant")
    q_num = int(q.get("question_number") or q.get("questionNumber") or 1)
    marks = q.get("total_marks") or q.get("marks") or 1

    qp_rel = q.get("question_image_url")
    ms_rel = q.get("mark_scheme_image_url")

    qp_path = resolve_existing_path(qp_rel, search_dirs)
    ms_path = resolve_existing_path(ms_rel, search_dirs)

    issues: List[Dict[str, str]] = []
    root_causes: List[str] = list(deep_info.get("root_causes", [])) if deep_info else []
    width, height = 0, 0

    if not qp_path:
        issues.append({
            "code": "MISSING_QP",
            "category": "Missing Asset",
            "message": f"Question paper image missing on disk: {qp_rel}",
        })
    if not ms_path:
        issues.append({
            "code": "MISSING_MS",
            "category": "Missing Asset",
            "message": f"Mark scheme image missing on disk: {ms_rel}",
        })

    if qp_path:
        try:
            with Image.open(qp_path) as im:
                width, height = im.size
                is_paper_6 = (paper == 6 or "qp_6" in str(qid))
                has_high_marks = isinstance(marks, (int, float)) and marks >= 8
                max_allowed = 9600 if is_paper_6 else (6400 if has_high_marks else max_height)

                if height > max_allowed:
                    issues.append({
                        "code": "HEIGHT_OUTLIER",
                        "category": "Height Outlier",
                        "message": f"Image height {height}px exceeds {max_allowed}px limit",
                    })
                elif not (is_paper_6 or has_high_marks) and height > 3200 and (isinstance(marks, (int, float)) and marks < 6):
                    issues.append({
                        "code": "HEIGHT_OUTLIER",
                        "category": "Height Outlier",
                        "message": f"Low-mark runaway stitching: {marks}m question has height {height}px (> 3200px)",
                    })

                has_barcode, num_bars, trans = detect_barcode_striping(im)
                if has_barcode:
                    issues.append({
                        "code": "BARCODE_LEAK",
                        "category": "Barcode Leak",
                        "message": f"Barcode pattern detected in top 60px ({num_bars} bars, {trans} transitions)",
                    })

                # Check (f): Stale disk PNG height parity vs current extractor
                if deep_info and deep_info.get("expected_height_px", 0) > 0:
                    exp_h = deep_info["expected_height_px"]
                    diff = height - exp_h
                    if abs(diff) > 40:
                        code = "STALE_PNG_TRUNCATED" if diff < -40 else "STALE_PNG_MISMATCH"
                        issues.append({
                            "code": code,
                            "category": "Stale Disk PNG",
                            "message": f"Disk PNG height {height}px differs from current extractor {exp_h}px (delta {diff:+d}px)",
                        })
                        if code == "STALE_PNG_TRUNCATED" and "STALE_DISK_PNG_TRUNCATED" not in root_causes:
                            root_causes.append("STALE_DISK_PNG_TRUNCATED")
                        elif "STALE_DISK_PNG_MISMATCH" not in root_causes:
                            root_causes.append("STALE_DISK_PNG_MISMATCH")
        except Exception as e:
            issues.append({
                "code": "CORRUPT_QP",
                "category": "Corrupt Asset",
                "message": f"Failed to open/decode QP image: {e}",
            })

    if deep_info:
        issues.extend(deep_info.get("issues", []))

    return {
        "id": qid,
        "subject": subject,
        "year": year,
        "series": series,
        "paper": paper,
        "variant": variant,
        "q_num": q_num,
        "marks": marks,
        "qp_rel": qp_rel,
        "ms_rel": ms_rel,
        "qp_path": qp_path,
        "ms_path": ms_path,
        "width": width,
        "height": height,
        "issues": issues,
        "root_causes": sorted(set(root_causes)),
        "clean": len(issues) == 0,
    }


def find_dataset_file(subject: str) -> Optional[str]:
    for c in DATASET_PATHS.get(subject, []):
        if os.path.exists(c) and os.path.getsize(c) > 0:
            return c
    return None


def discover_raw_paper_pairs(subject: str) -> Dict[str, Dict[str, Any]]:
    try:
        from pipeline.batch_scanner import discover_paper_pairs
        pairs = discover_paper_pairs("pipeline/raw_papers", subject)
        return {p["meta"]["paper_id"]: p for p in pairs if "paper_id" in p.get("meta", {})}
    except Exception:
        return {}


def _paper_worker_proc(task):
    subject, pid, p_num, qp_p, ms_p, p_qs = task
    res = audit_paper_deep(subject, pid, p_num, qp_p, ms_p, p_qs)
    return pid, res


def audit_subject(
    subject: str,
    search_dirs: List[str],
    max_height: int = 4800,
    max_workers: int = 8,
    skip_deep: bool = False,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    ds_file = find_dataset_file(subject)
    if not ds_file:
        print(f"[{subject}] No dataset JSON found on disk. Skipping.", flush=True)
        return [], {}

    with open(ds_file, "r", encoding="utf-8") as f:
        questions: List[Dict[str, Any]] = json.load(f)

    raw_pairs = discover_raw_paper_pairs(subject)

    # Group questions by paper_id for fast per-paper PDF + MS analysis
    by_paper: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for q in questions:
        pid = q.get("id", "").rsplit("_", 1)[0]
        by_paper[pid].append(q)

    # Run deep paper-level checks using ProcessPoolExecutor (PyMuPDF is NOT thread-safe!)
    deep_by_qid: Dict[str, Dict[str, Any]] = {}
    if not skip_deep:
        paper_tasks = []
        for pid, p_qs in by_paper.items():
            pair = raw_pairs.get(pid)
            if not pair:
                continue
            p_num = int(pair["meta"]["paper"])
            if subject in ("0610", "0620", "0625") and p_num in (1, 2):
                continue
            paper_tasks.append((subject, pid, p_num, pair.get("qp_path"), pair.get("ms_path"), p_qs))

        print(f"  [{subject}] Deep-auditing {len(paper_tasks)} non-MCQ papers ({len(questions)} total Qs)...", flush=True)
        proc_workers = max(1, min(max_workers, os.cpu_count() or 4))
        if proc_workers > 1 and len(paper_tasks) > 4:
            with ProcessPoolExecutor(max_workers=proc_workers) as pool:
                for pid, res_map in pool.map(_paper_worker_proc, paper_tasks, chunksize=4):
                    for qn, info in res_map.items():
                        deep_by_qid[f"{pid}_q{qn:02d}"] = info
        else:
            for task in paper_tasks:
                pid, res_map = _paper_worker_proc(task)
                for qn, info in res_map.items():
                    deep_by_qid[f"{pid}_q{qn:02d}"] = info

    stats = {
        "total": len(questions),
        "clean": 0,
        "flagged": 0,
        "top_clip": 0,
        "bottom_trunc": 0,
        "mid_clip": 0,
        "mark_mismatch": 0,
        "stale_png": 0,
        "height": 0,
        "barcode": 0,
        "banned": 0,
        "missing": 0,
    }

    def _q_worker(q: Dict[str, Any]) -> Dict[str, Any]:
        return audit_question_record(q, deep_by_qid.get(q.get("id", "")), search_dirs, max_height)

    results: List[Dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        for res in pool.map(_q_worker, questions):
            results.append(res)
            if res["clean"]:
                stats["clean"] += 1
            else:
                stats["flagged"] += 1
                codes = {iss["code"] for iss in res["issues"]}
                if codes & {"TOP_CLIP_NO_QNUM", "MISSING_FIRST_SUBPART", "UNCLAIMED_TEXT_ABOVE"}:
                    stats["top_clip"] += 1
                if codes & {"MISSING_LAST_SUBPART", "MISSING_TOTAL_TAG", "UNCLAIMED_TEXT_BELOW"}:
                    stats["bottom_trunc"] += 1
                if "UNCLAIMED_TEXT_MID" in codes:
                    stats["mid_clip"] += 1
                if "MARK_SUM_MISMATCH" in codes:
                    stats["mark_mismatch"] += 1
                if codes & {"STALE_PNG_TRUNCATED", "STALE_PNG_MISMATCH"}:
                    stats["stale_png"] += 1
                if "HEIGHT_OUTLIER" in codes:
                    stats["height"] += 1
                if "BARCODE_LEAK" in codes:
                    stats["barcode"] += 1
                if "BANNED_TEXT" in codes:
                    stats["banned"] += 1
                if codes & {"MISSING_QP", "MISSING_MS", "CORRUPT_QP"}:
                    stats["missing"] += 1

    return results, stats


def print_ascii_summary(
    stats_by_subject: Dict[str, Dict[str, int]],
    all_results: List[Dict[str, Any]],
):
    header = (
        f"{'Subj':<5} | {'Name':<11} | {'Total':>6} | {'Clean':>6} | {'Flag':>5} | "
        f"{'TopClip':>7} | {'BotTrnc':>7} | {'MidClip':>7} | {'MarkMis':>7} | {'Stale':>5} | {'Legacy':>6}"
    )
    divider = "-" * len(header)
    dbl = "=" * len(header)

    print(f"\n{dbl}")
    print("        CAMBRIDGE IGCSE EXTRACTION INTEGRITY AUDITOR (TOP-CLIP + BOTTOM-TRUNCATION)")
    print(f"{dbl}")
    print(header)
    print(divider)

    totals = defaultdict(int)
    for subj, s in stats_by_subject.items():
        if not s:
            continue
        legacy = s["height"] + s["barcode"] + s["banned"] + s["missing"]
        for k, v in s.items():
            totals[k] += v
        totals["legacy"] += legacy
        print(
            f"{subj:<5} | {SUBJECT_NAMES.get(subj, subj):<11} | {s['total']:>6,d} | {s['clean']:>6,d} | "
            f"{s['flagged']:>5,d} | {s['top_clip']:>7,d} | {s['bottom_trunc']:>7,d} | "
            f"{s['mid_clip']:>7,d} | {s['mark_mismatch']:>7,d} | {s['stale_png']:>5,d} | {legacy:>6,d}"
        )

    print(divider)
    print(
        f"{'ALL':<5} | {'Total':<11} | {totals['total']:>6,d} | {totals['clean']:>6,d} | "
        f"{totals['flagged']:>5,d} | {totals['top_clip']:>7,d} | {totals['bottom_trunc']:>7,d} | "
        f"{totals['mid_clip']:>7,d} | {totals['mark_mismatch']:>7,d} | {totals['stale_png']:>5,d} | {totals['legacy']:>6,d}"
    )
    print(f"{dbl}\n")

    # Group flagged questions by subject and root-cause pattern
    flagged = [r for r in all_results if not r["clean"]]
    by_subj_rc: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for r in flagged:
        rc_key = "+".join(r["root_causes"]) if r["root_causes"] else "LEGACY_ONLY"
        by_subj_rc[r["subject"]][rc_key].append(r)

    for subj in ["0610", "0620", "0625", "0580", "0478"]:
        if subj not in by_subj_rc:
            continue
        subj_total_flag = sum(len(v) for v in by_subj_rc[subj].values())
        print(f"=== {subj} ({SUBJECT_NAMES[subj]}) — {subj_total_flag} flagged questions ===")
        for rc_key, items in sorted(by_subj_rc[subj].items(), key=lambda kv: -len(kv[1])):
            qids = [it["id"] for it in items]
            preview = ", ".join(qids[:15]) + (f" ... (+{len(qids) - 15} more)" if len(qids) > 15 else "")
            print(f"  [{rc_key}] ({len(items)} Qs): {preview}")
        print()


def generate_html_report(
    all_results: List[Dict[str, Any]],
    stats_by_subject: Dict[str, Dict[str, int]],
    output_path: str,
):
    total_checked = len(all_results)
    flagged_records = [r for r in all_results if not r["clean"]]
    total_flagged = len(flagged_records)
    total_clean = total_checked - total_flagged
    pass_pct = round((total_clean / total_checked * 100), 2) if total_checked > 0 else 100.0

    # Cap HTML cards at 400 so browser remains snappy if hundreds are flagged pre-fix
    display_records = flagged_records[:400]
    cards_html = []
    for r in display_records:
        issue_badges = []
        for iss in r["issues"]:
            cat = iss["category"]
            color = "bg-rose-500/20 text-rose-300 border-rose-500/30"
            if "Top" in cat:
                color = "bg-orange-500/20 text-orange-300 border-orange-500/30"
            elif "Bottom" in cat or "Mid" in cat:
                color = "bg-red-500/20 text-red-300 border-red-500/30"
            elif "Mark" in cat:
                color = "bg-amber-500/20 text-amber-300 border-amber-500/30"
            elif "Stale" in cat:
                color = "bg-sky-500/20 text-sky-300 border-sky-500/30"
            msg_esc = iss["message"].replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            issue_badges.append(
                f'<span class="px-2 py-0.5 rounded text-[11px] font-mono font-semibold border {color}">'
                f'{iss["code"]}: {msg_esc}</span>'
            )

        qp_img_src = r["qp_rel"] or ""
        if qp_img_src.startswith("/"):
            qp_img_src = f"../frontend/public{qp_img_src}"

        rc_label = " + ".join(r["root_causes"]) if r["root_causes"] else "LEGACY"
        cards_html.append(f"""
        <div class="card p-4 rounded-xl border border-white/10 bg-slate-900/90 shadow-lg flex flex-col gap-2"
             data-categories="{' '.join(i['code'] for i in r['issues'])}">
          <div class="flex items-center justify-between">
            <span class="font-mono font-bold text-sm text-cyan-400">{r['id']}</span>
            <span class="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
              {r['width']}x{r['height']}px • {r['marks']}m • {rc_label}
            </span>
          </div>
          <div class="flex flex-wrap gap-1.5">{" ".join(issue_badges)}</div>
          <div class="relative bg-black/40 rounded-lg overflow-hidden border border-white/5 flex items-center justify-center min-h-[120px] max-h-[260px]">
            <img src="{qp_img_src}" alt="{r['id']}" loading="lazy" class="max-h-[260px] w-auto object-contain cursor-pointer" onclick="openModal('{qp_img_src}')"/>
          </div>
        </div>
        """)

    cards_joined = "\n".join(cards_html) if cards_html else (
        '<div class="col-span-full py-16 text-center text-emerald-400 font-bold">100% Clean! Zero extraction issues detected.</div>'
    )

    stats_rows = []
    for subj, s in stats_by_subject.items():
        if not s:
            continue
        stats_rows.append(f"""
          <tr class="border-b border-white/5 text-xs font-mono">
            <td class="py-2 px-3 font-bold text-white">{subj} ({SUBJECT_NAMES.get(subj, subj)})</td>
            <td class="py-2 px-3 text-right text-slate-300">{s['total']:,}</td>
            <td class="py-2 px-3 text-right text-emerald-400 font-bold">{s['clean']:,}</td>
            <td class="py-2 px-3 text-right text-rose-400 font-bold">{s['flagged']:,}</td>
            <td class="py-2 px-3 text-right text-orange-400">{s['top_clip']:,}</td>
            <td class="py-2 px-3 text-right text-red-400">{s['bottom_trunc']:,}</td>
            <td class="py-2 px-3 text-right text-yellow-400">{s['mid_clip']:,}</td>
            <td class="py-2 px-3 text-right text-amber-400">{s['mark_mismatch']:,}</td>
            <td class="py-2 px-3 text-right text-sky-400">{s['stale_png']:,}</td>
          </tr>
        """)

    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Cambridge IGCSE Extraction Audit Report</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>body {{ background: #0B0E14; color: #E2E8F0; font-family: ui-sans-serif, system-ui, sans-serif; }}</style>
</head>
<body class="min-h-screen p-6">
  <div class="max-w-7xl mx-auto space-y-6">
    <div class="p-6 rounded-2xl border border-white/10 bg-slate-900/80 flex justify-between items-center">
      <div>
        <h1 class="text-2xl font-black text-white">Cambridge IGCSE Extraction Auditor (v2)</h1>
        <p class="text-xs text-slate-400 mt-1">Top-Clipping, Bottom-Truncation, MS Sub-Part Parity, Mark Sum &amp; Unclaimed Text Audit • {time.strftime('%Y-%m-%d %H:%M:%S')}</p>
      </div>
      <div class="text-right font-mono">
        <div class="text-xs text-slate-400">Clean Rate</div>
        <div class="text-2xl font-bold {'text-emerald-400' if pass_pct >= 99.5 else 'text-amber-400'}">{pass_pct}% ({total_clean:,}/{total_checked:,})</div>
      </div>
    </div>
    <div class="rounded-xl border border-white/10 bg-slate-900/70 overflow-x-auto">
      <table class="w-full text-left">
        <thead>
          <tr class="border-b border-white/10 text-[11px] font-mono uppercase text-slate-400">
            <th class="py-2 px-3">Subject</th><th class="py-2 px-3 text-right">Checked</th><th class="py-2 px-3 text-right">Clean</th>
            <th class="py-2 px-3 text-right">Flagged</th><th class="py-2 px-3 text-right">TopClip</th><th class="py-2 px-3 text-right">BotTrunc</th>
            <th class="py-2 px-3 text-right">MidClip</th><th class="py-2 px-3 text-right">MarkMis</th><th class="py-2 px-3 text-right">StalePNG</th>
          </tr>
        </thead>
        <tbody>{"".join(stats_rows)}</tbody>
      </table>
    </div>
    <div class="text-xs text-slate-400 font-mono">Showing {len(display_records)} of {total_flagged} flagged cards (full details in pipeline/audit_summary.json).</div>
    <div id="cardsGrid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{cards_joined}</div>
  </div>
  <div id="imageModal" class="fixed inset-0 z-50 bg-black/80 hidden flex items-center justify-center p-4" onclick="this.classList.add('hidden')">
    <img id="modalImg" src="" class="max-h-[90vh] max-w-[90vw] rounded-lg"/>
  </div>
  <script>function openModal(src){{document.getElementById('modalImg').src=src;document.getElementById('imageModal').classList.remove('hidden');}}</script>
</body>
</html>"""

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(html_content)


def main():
    parser = argparse.ArgumentParser(description="Cambridge IGCSE Extraction Integrity Auditor (v2)")
    parser.add_argument("--subject", choices=["0580", "0625", "0620", "0610", "0478", "all"], default="all")
    parser.add_argument("--report", default="pipeline/audit_report.html")
    parser.add_argument("--json_out", default="pipeline/audit_summary.json")
    parser.add_argument("--max_height", type=int, default=4800)
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--skip_deep", action="store_true", help="Skip deep PDF/MS checks (fast asset-only mode)")
    args = parser.parse_args()

    subjects = ["0610", "0620", "0625", "0580", "0478"] if args.subject == "all" else [args.subject]
    search_dirs = [".", "output", "frontend/public", "frontend"]

    print(f"Starting Cambridge IGCSE Deep Extraction Audit across: {', '.join(subjects)}")
    t0 = time.time()

    all_results: List[Dict[str, Any]] = []
    stats_by_subject: Dict[str, Dict[str, int]] = {}

    for subj in subjects:
        res, st = audit_subject(subj, search_dirs, args.max_height, args.workers, skip_deep=args.skip_deep)
        all_results.extend(res)
        stats_by_subject[subj] = st

    elapsed = round(time.time() - t0, 2)
    print_ascii_summary(stats_by_subject, all_results)
    print(f"Audit completed in {elapsed}s.")

    # Save structured JSON summary of all flagged questions
    flagged_export = [
        {
            "id": r["id"],
            "subject": r["subject"],
            "year": r["year"],
            "series": r["series"],
            "paper": r["paper"],
            "variant": r["variant"],
            "q_num": r["q_num"],
            "marks": r["marks"],
            "height": r["height"],
            "root_causes": r["root_causes"],
            "issues": r["issues"],
        }
        for r in all_results if not r["clean"]
    ]
    with open(args.json_out, "w", encoding="utf-8") as f:
        json.dump({"stats": stats_by_subject, "flagged": flagged_export}, f, indent=2)
    print(f"JSON summary written: {os.path.abspath(args.json_out)}")

    generate_html_report(all_results, stats_by_subject, args.report)
    print(f"Visual audit report generated: {os.path.abspath(args.report)}")


if __name__ == "__main__":
    main()
