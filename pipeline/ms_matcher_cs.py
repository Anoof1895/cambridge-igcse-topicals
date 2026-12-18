"""
Cambridge IGCSE Computer Science (0478) Mark Scheme Matcher & Cropper (Subpart-Split):
- Papers 1 & 2 (Computer Systems & Algorithms, Programming and Logic):
  * De-rotates landscape mark scheme pages cleanly
  * Parses official Cambridge IGCSE 3-column 'Question | Answer | Marks' tables
  * Splits multi-part questions by top-level subpart:
      - e.g. 1(a), 1(a)(i), 1(a)(ii) -> output/0478/mark_schemes/{ms_paper_id}_q01a.png
      - e.g. 1(b)                     -> output/0478/mark_schemes/{ms_paper_id}_q01b.png
  * Standalone whole questions (e.g. 1, 9, 10 scenario) -> output/0478/mark_schemes/{ms_paper_id}_q10.png
  * Captures Paper 2's trailing AO2 & AO3 level-of-response marking grids for the
    15-mark scenario question and stitches them onto the final question's MS crop
"""

import os
import re
import sys
from typing import Dict, Any, List, Optional, Tuple
from PIL import Image
import pymupdf as fitz
from pipeline.batch_scanner import parse_cambridge_filename

# Force UTF-8 on Windows console
if sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


PREAMBLE_BLACKLIST = (
    "generic marking principles",
    "general marking principles",
    "generic marking principle",
    "annotation of scripts",
    "annotations guidance for centres",
    "acronyms and shorthand",
    "specific instructions for marking",
    "mark scheme notes",
    "presentation of mark scheme",
)

FOOTER_HEADER_REGEX = re.compile(
    r"(?:©\s*UCLES|©\s*Cambridge|Page\s+\d+\s+of\s+\d+|Cambridge\s+IGCSE.*Mark\s+Scheme|PUBLISHED|\b0478/\d{2}(?:/|\b))",
    re.IGNORECASE,
)


def is_appendix_or_blank_page(page: fitz.Page) -> bool:
    txt = page.get_text().strip()
    if len(txt) < 15 or ("blank page" in txt.lower() and len(txt.splitlines()) <= 5):
        return True
    lower_txt = txt.lower()
    sentinels = [
        "permission to reproduce",
        "generic marking principles",
        "general marking principles",
    ]
    return any(s in lower_txt for s in sentinels)


def is_ao_rubric_page(page: fitz.Page) -> bool:
    """
    Detects Paper 2's trailing AO2 / AO3 level-of-response marking grid pages
    for the 15-mark scenario question (which lack a 'Question | Answer | Marks' header).
    """
    lower_txt = page.get_text().lower()
    if any(p in lower_txt for p in PREAMBLE_BLACKLIST):
        return False
    return (
        "marking instructions in italics" in lower_txt
        or "ao2:" in lower_txt
        or "ao3:" in lower_txt
    )


def get_footer_boundary(page: fitz.Page) -> float:
    ph = page.rect.height
    cutoff_y = ph - 36.0

    for b in page.get_text("blocks"):
        if b[1] > ph * 0.85:
            txt = b[4].strip()
            if FOOTER_HEADER_REGEX.search(txt) or (b[1] > ph * 0.90 and re.match(r"^\d{1,2}$", txt)):
                if b[1] < cutoff_y:
                    cutoff_y = b[1] - 4.0

    return max(ph * 0.78, cutoff_y)


class MSMatcherCS:
    def __init__(self, ms_pdf_path: str, output_base_dir: str = "output/0478/mark_schemes"):
        self.ms_path = ms_pdf_path
        self.output_dir = output_base_dir
        os.makedirs(self.output_dir, exist_ok=True)
        self.doc = fitz.open(ms_pdf_path)
        for p in self.doc:
            if p.rotation != 0:
                p.remove_rotation()
        self.basename = os.path.basename(ms_pdf_path)
        meta = parse_cambridge_filename(ms_pdf_path)
        if meta:
            self.ms_paper_id = meta["paper_id"]
            self.paper = meta["paper"]
        else:
            self.ms_paper_id = os.path.splitext(self.basename)[0]
            m = re.search(r"_ms_([1-6])[1-3]", self.ms_paper_id, re.I)
            self.paper = int(m.group(1)) if m else 1

    def _find_rubric_headers(self, page_idx: int) -> List[Tuple[float, float]]:
        page = self.doc[page_idx]
        page_txt_lower = page.get_text().lower()
        if "blank page" in page_txt_lower and len(page_txt_lower.strip().splitlines()) <= 3:
            return []

        for phrase in PREAMBLE_BLACKLIST:
            if phrase in page_txt_lower:
                return []

        blocks = sorted(page.get_text("blocks"), key=lambda b: (b[1], b[0]))
        h_lines = [
            dr["rect"] for dr in page.get_drawings()
            if dr["rect"].height < 6.0 and dr["rect"].width > 30.0
        ]
        headers: List[Tuple[float, float]] = []

        for b in blocks:
            if b[1] < 45.0 or b[1] > page.rect.height * 0.85:
                continue
            txt = b[4].strip()
            if FOOTER_HEADER_REGEX.search(txt) or len(txt.split()) > 10:
                continue
            words = set(re.findall(r"[a-z]+", txt.lower()))
            has_q = bool(words & {"question", "qu", "questions"})
            has_a = bool(words & {"answer", "answers"})
            has_m = bool(words & {"marks", "mark"})
            if has_q and has_a and has_m:
                top_lines = [r for r in h_lines if b[1] - 14.0 <= r.y0 <= b[1] + 1.0]
                h_top = min((r.y0 for r in top_lines), default=b[1] - 2.0)
                bot_lines = [r for r in h_lines if b[3] - 1.0 <= r.y1 <= b[3] + 14.0]
                h_bot = max((r.y1 for r in bot_lines), default=b[3] + 2.0)
                headers.append((h_top, h_bot))

        for b in blocks:
            if b[1] < 45.0 or b[1] > page.rect.height * 0.85:
                continue
            txt = b[4].strip()
            if FOOTER_HEADER_REGEX.search(txt) or len(txt.split()) > 6:
                continue
            words = set(re.findall(r"[a-z]+", txt.lower()))
            if words & {"question", "qu", "questions"}:
                row_blocks = [
                    ob for ob in blocks
                    if abs(ob[1] - b[1]) < 12.0 and not FOOTER_HEADER_REGEX.search(ob[4])
                ]
                row_words = set()
                for rb in row_blocks:
                    row_words.update(re.findall(r"[a-z]+", rb[4].lower()))
                if (row_words & {"answer", "answers"}) and (row_words & {"marks", "mark"}):
                    r_top = min(rb[1] for rb in row_blocks)
                    r_bot = max(rb[3] for rb in row_blocks)
                    top_lines = [r for r in h_lines if r_top - 14.0 <= r.y0 <= r_top + 1.0]
                    h_top = min((r.y0 for r in top_lines), default=r_top - 2.0)
                    bot_lines = [r for r in h_lines if r_bot - 1.0 <= r.y1 <= r_bot + 14.0]
                    h_bot = max((r.y1 for r in bot_lines), default=r_bot + 2.0)
                    if not any(abs(h[0] - h_top) < 10.0 for h in headers):
                        headers.append((h_top, h_bot))

        headers.sort(key=lambda h: h[0])
        return headers

    def _get_tight_bounds(
        self,
        page_idx: int,
        y_min: float,
        y_max: float,
        is_last_on_page: bool = False,
    ) -> Optional[Tuple[float, float]]:
        page = self.doc[page_idx]
        footer_y = get_footer_boundary(page)
        y_limit = min(y_max, footer_y)
        if y_limit <= y_min + 4.0:
            return None

        h_lines = [
            dr["rect"] for dr in page.get_drawings()
            if dr["rect"].height < 6.0 and dr["rect"].width > 30.0
        ]

        gridlines_above = [r for r in h_lines if y_min - 16.0 <= r.y0 <= y_min + 0.5]
        if gridlines_above:
            best_top = max(gridlines_above, key=lambda r: r.y0)
            start_y0 = max(45.0, best_top.y0 - 2.0)
        else:
            start_y0 = max(45.0, y_min - 3.0)

        if is_last_on_page:
            table_bottom_lines = [r for r in h_lines if y_min <= r.y0 <= y_limit + 0.5]
            if table_bottom_lines:
                bottom_line = max(table_bottom_lines, key=lambda r: r.y1)
                end_y1 = min(y_limit, bottom_line.y1 + 2.0)
            else:
                blocks = page.get_text("blocks")
                row_blocks = [
                    b for b in blocks
                    if b[1] >= start_y0 - 2.0 and b[3] <= y_limit + 0.5 and not FOOTER_HEADER_REGEX.search(b[4])
                ]
                row_drawings = [
                    dr["rect"] for dr in page.get_drawings()
                    if dr["rect"].y0 >= start_y0 - 2.0 and dr["rect"].y1 <= y_limit + 0.5 and dr["rect"].width > 10.0
                ]
                max_b = max((b[3] for b in row_blocks), default=start_y0)
                max_d = max((r.y1 for r in row_drawings), default=start_y0)
                end_y1 = min(y_limit, max(max_b, max_d) + 8.0)
        else:
            gridlines_below = [r for r in h_lines if y_limit - 8.0 <= r.y1 <= y_limit + 4.0]
            if gridlines_below:
                best_bottom = min(gridlines_below, key=lambda r: r.y1)
                end_y1 = min(y_limit, best_bottom.y1 + 1.0)
            else:
                end_y1 = min(y_limit, y_limit - 2.0)

        if end_y1 - start_y0 < 12.0:
            return None

        return (start_y0, end_y1)

    def match_and_crop_all(self) -> Tuple[Dict[Any, str], Dict[int, str]]:
        table_started = False
        raw_entries: List[Dict[str, Any]] = []
        page_rubric_headers: Dict[int, List[Tuple[float, float]]] = {}
        ao_rubric_pages: List[int] = []

        for p_idx in range(len(self.doc)):
            headers = self._find_rubric_headers(p_idx)
            page = self.doc[p_idx]
            footer_y = get_footer_boundary(page)

            if not table_started:
                if not headers:
                    continue
                table_started = True
                scan_y_min = headers[0][1] - 6.0
            else:
                if is_appendix_or_blank_page(page):
                    continue
                if not headers and is_ao_rubric_page(page):
                    ao_rubric_pages.append(p_idx)
                    continue
                scan_y_min = headers[0][1] - 6.0 if headers else 50.0

            page_rubric_headers[p_idx] = headers
            blocks = page.get_text("blocks")

            for b in blocks:
                if b[0] > 105.0 or b[1] < scan_y_min or b[3] > footer_y:
                    continue
                txt = b[4].strip()
                if not txt or FOOTER_HEADER_REGEX.search(txt):
                    continue

                # Discard blocks whose vertical center lies inside a rubric table header
                in_header = False
                b_mid = (b[1] + b[3]) / 2.0
                for h_top, h_bot in headers:
                    if h_top <= b_mid <= h_bot:
                        in_header = True
                        break
                if in_header:
                    continue

                first_line = txt.splitlines()[0].strip()
                # Match question numbers 1-20 with optional top-level subpart e.g. '1(a)', '13(a)(i)', '10'
                m = re.match(r"^(20|1[0-9]|[1-9])(?:\s*\(([a-z])\)|\.|\:|\s|$)?", first_line, re.IGNORECASE)
                if m:
                    if re.match(r"^\d+\s+mark", first_line, re.IGNORECASE):
                        continue
                    q_num = int(m.group(1))
                    raw_sub = m.group(2).lower() if m.group(2) else None
                    raw_entries.append({
                        "q_num": q_num,
                        "sub": raw_sub,
                        "p_idx": p_idx,
                        "y_top": b[1],
                        "y_bot": b[3],
                    })

        raw_entries.sort(key=lambda e: (e["p_idx"], e["y_top"]))

        filtered_entries = []
        prev_q = 0
        for e in raw_entries:
            if e["q_num"] < prev_q and abs(e["q_num"] - prev_q) > 2:
                continue
            filtered_entries.append(e)
            prev_q = max(prev_q, e["q_num"])

        entry_spans = []
        for i, entry in enumerate(filtered_entries):
            p_idx = entry["p_idx"]
            y_top = entry["y_top"]
            page_headers = page_rubric_headers.get(p_idx, [])
            footer_y = get_footer_boundary(self.doc[p_idx])

            has_next_on_page = (i + 1 < len(filtered_entries) and filtered_entries[i + 1]["p_idx"] == p_idx)
            next_y = filtered_entries[i + 1]["y_top"] if has_next_on_page else footer_y

            intermediate_headers = [h for h in page_headers if y_top < h[0] < next_y]

            if intermediate_headers:
                y_max = intermediate_headers[0][0] - 2.0
                is_last = True
            elif has_next_on_page:
                y_max = next_y
                is_last = False
            else:
                y_max = footer_y
                is_last = True

            bounds = self._get_tight_bounds(p_idx, y_top, y_max, is_last_on_page=is_last)
            if bounds:
                entry_spans.append({
                    "entry": entry,
                    "slices": [(p_idx, bounds[0], bounds[1])],
                })

        # Group strictly by subpart key (q01a, q01b, ...) when a top-level letter exists,
        # otherwise by whole-question key (q01, q10, ...).
        grouped_by_key: Dict[str, List[Tuple[int, float, float]]] = {}
        max_q_num = 0
        last_key_for_max_q: Optional[str] = None

        for item in entry_spans:
            e = item["entry"]
            q_num = e["q_num"]
            sub = e["sub"]
            key_str = f"q{q_num:02d}{sub}" if sub else f"q{q_num:02d}"

            if q_num >= max_q_num:
                max_q_num = q_num
                last_key_for_max_q = key_str

            if key_str not in grouped_by_key:
                grouped_by_key[key_str] = []
            grouped_by_key[key_str].extend(item["slices"])

        # Attach Paper 2 AO2/AO3 level-of-response rubric pages to the final scenario question
        if ao_rubric_pages and last_key_for_max_q and last_key_for_max_q in grouped_by_key:
            for ao_p in ao_rubric_pages:
                page = self.doc[ao_p]
                footer_y = get_footer_boundary(page)
                ao_bounds = self._get_tight_bounds(ao_p, 52.0, footer_y, is_last_on_page=True)
                if ao_bounds:
                    grouped_by_key[last_key_for_max_q].append((ao_p, ao_bounds[0], ao_bounds[1]))

        crops: Dict[Any, str] = {}
        mcq_answers: Dict[Any, str] = {}
        for key_str, slice_coords in grouped_by_key.items():
            slices = []
            for p_idx, y0, y1 in slice_coords:
                crop = self._render_page_crop(p_idx, y0, y1)
                if crop and crop.height >= 12:
                    slices.append(crop)

            if not slices:
                continue

            # Extract single-letter MCQ key (A/B/C/D) if this row is a 1-mark tick-one-box answer
            if len(slice_coords) == 1:
                sp_idx, sy0, sy1 = slice_coords[0]
                pg = self.doc[sp_idx]
                row_txt = pg.get_text(clip=fitz.Rect(pg.rect.x0 + 100.0, sy0, pg.rect.width - 70.0, sy1)).strip()
                row_lines = [l.strip() for l in row_txt.splitlines() if l.strip()]
                for rl in row_lines:
                    if re.fullmatch(r"[A-D]", rl):
                        mcq_answers[key_str] = rl
                        break
                    m_ans = re.match(r"^([A-D])(?:\s|$)", rl)
                    if m_ans and rl != "Any" and not rl.startswith("Accept"):
                        mcq_answers[key_str] = m_ans.group(1)
                        break

            if len(slices) == 1:
                final_img = slices[0]
            else:
                max_w = max(s.width for s in slices)
                tot_h = sum(s.height for s in slices)
                final_img = Image.new("RGB", (max_w, tot_h), (255, 255, 255))
                curr_y = 0
                for s in slices:
                    final_img.paste(s, (0, curr_y))
                    curr_y += s.height

            out_filename = f"{self.ms_paper_id}_{key_str}.png"
            out_path = os.path.join(self.output_dir, out_filename)
            final_img.save(out_path, "PNG", optimize=True)
            crops[key_str] = out_path

            # For standalone whole questions (no subpart letter), also register integer key
            m_whole = re.fullmatch(r"q(\d{2})", key_str)
            if m_whole:
                q_int = int(m_whole.group(1))
                crops[q_int] = out_path
                if key_str in mcq_answers:
                    mcq_answers[q_int] = mcq_answers[key_str]

        return crops, mcq_answers

    def _render_page_crop(self, page_idx: int, y0: float, y1: float) -> Optional[Image.Image]:
        page = self.doc[page_idx]
        rect = page.rect
        y0_clamped = max(48.0, y0)
        y1_clamped = min(rect.height - 40.0, y1)
        if y1_clamped <= y0_clamped + 8.0:
            return None
        crop_box = fitz.Rect(max(30.0, rect.x0 + 20.0), y0_clamped, min(rect.x1 - 20.0, rect.width - 25.0), y1_clamped)
        mat = fitz.Matrix(2.0, 2.0)
        pix = page.get_pixmap(matrix=mat, clip=crop_box)
        return Image.frombytes("RGB", [pix.width, pix.height], pix.samples)


def match_cs_mark_scheme(ms_pdf_path: str, output_dir: str = "output/0478/mark_schemes") -> Tuple[Dict[Any, str], Dict[int, str]]:
    matcher = MSMatcherCS(ms_pdf_path, output_dir)
    return matcher.match_and_crop_all()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        ms_file = sys.argv[1]
        out_d = sys.argv[2] if len(sys.argv) > 2 else "output/0478/mark_schemes"
        crops, _ = match_cs_mark_scheme(ms_file, out_d)
        str_keys = sorted(k for k in crops if isinstance(k, str))
        print(f"Matched {len(str_keys)} MS crops {str_keys} from {ms_file}")
    else:
        print("Usage: python ms_matcher_cs.py <path_to_ms.pdf> [output_dir]")
