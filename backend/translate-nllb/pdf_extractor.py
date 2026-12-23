"""
Multi-layer PDF extractor (Approach C):
1. Fast PyMuPDF (`fitz`) word/block & real font metric extraction (bbox, ascent, descent)
2. Per-font SHA-256 glyph-to-Unicode repair (`font_glyph_repair`) with validation & rejection
3. Script-aware validation & Unicode normalization
4. Vector/image container & diagram detection natively from PDF streams (ZERO rasterization during extraction)
5. Selective OCR ONLY on pages with no text layer or unmappable/rejected fonts

Never logs document text.
"""

from __future__ import annotations

import concurrent.futures
import io
import os
import re
import threading
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import fitz
import pypdfium2 as pdfium
from fontTools.ttLib import TTFont
from pdfminer.pdftypes import resolve1
from PIL import Image

from font_glyph_repair import (
    decode_span_text_with_font_map,
    get_or_build_font_mapping,
    mark_font_mapping_rejected,
)
from ocr_pipeline import (
    DEFAULT_OCR_JOB_BUDGET_S,
    DEFAULT_OCR_PAGE_BUDGET_S,
    OcrOutcome,
    OcrPipeline,
    choose_better_source,
)
from pdf_detector import detect_pdf_fast
from perf_log import cpu_ms, log_file, rss_mb
from script_validator import (
    BlockValidationResult,
    classify_page_quality,
    detect_dominant_script,
    validate_block,
)
from text_normalizer import normalize_text

_CID_TOKEN_RE = re.compile(r"\(cid:(\d+)\)")


@dataclass
class ExtractedBlock:
    page: int
    index: int
    text: str
    raw_text: str
    source_method: str  # "TEXT_LAYER" or "OCR"
    script: str
    confidence: float
    validation_passed: bool
    validation_issues: List[str] = field(default_factory=list)
    text_layer_unreliable: bool = False
    bbox: List[float] = field(default_factory=list)  # [x0, top, x1, bottom] in PDF points
    ink_bbox: List[float] = field(default_factory=list)  # 300 DPI measured ink bounds [x0, top, x1, bottom]
    font_size: float = 11.0
    align: str = "LEFT"
    vertical_align: str = "TOP"
    container_bbox: List[float] = field(default_factory=list)
    container_fill_rgb: List[int] = field(default_factory=list)
    source_line_count: int = 1


def inspect_font_unicode_cmap(font_dict: Any, sample_text: str) -> Optional[bool]:
    """
    Uses fontTools to inspect embedded TrueType/OpenType font streams for a valid Unicode cmap.
    Falls back to ToUnicode stream inspection on CFF/CID fonts.
    Returns None if font stream cannot be inspected (non-embedded standard font), True/False otherwise.
    """
    try:
        resolved = resolve1(font_dict)
        if not isinstance(resolved, dict):
            return None

        # 1. Check PDF font ToUnicode CMap first — subsetted PDFs often strip internal TTF cmap and rely on ToUnicode
        has_real_tounicode: Optional[bool] = None
        if "ToUnicode" in resolved:
            to_unicode = resolve1(resolved["ToUnicode"])
            data = to_unicode.get_data() if hasattr(to_unicode, "get_data") else b""
            if data and (b"beginbfchar" in data or b"beginbfrange" in data):
                return True
            has_real_tounicode = False

        # 2. Inspect embedded TTF/OTF via fontTools TTFont
        desc = resolve1(resolved.get("FontDescriptor"))
        if not isinstance(desc, dict) and "DescendantFonts" in resolved:
            descendants = resolve1(resolved.get("DescendantFonts"))
            if isinstance(descendants, list) and descendants:
                first_desc = resolve1(descendants[0])
                if isinstance(first_desc, dict):
                    desc = resolve1(first_desc.get("FontDescriptor"))

        if isinstance(desc, dict):
            for key in ("FontFile2", "FontFile3"):
                if key in desc:
                    font_stream = resolve1(desc[key])
                    raw_bytes = font_stream.get_data() if hasattr(font_stream, "get_data") else None
                    if raw_bytes and key == "FontFile2":
                        try:
                            tt = TTFont(io.BytesIO(raw_bytes), lazy=True)
                            cmap = tt.getBestCmap()
                            if cmap:
                                alpha_cps = [ord(ch) for ch in sample_text if ch.isalpha()]
                                if not alpha_cps or sum(1 for cp in alpha_cps if cp in cmap) > 0:
                                    return True
                        except Exception:
                            pass

        if has_real_tounicode is False:
            return False

        encoding = resolve1(resolved.get("Encoding"))
        if encoding is not None:
            enc_str = str(encoding)
            if "Identity-H" in enc_str or "Identity-V" in enc_str:
                return False
        return None
    except Exception:
        return None


def _resolve_page_resources(page: Any) -> Optional[Dict[str, Any]]:
    page_obj = getattr(page, "page_obj", None)
    if page_obj is None:
        return None
    raw_res = (
        getattr(page_obj, "resources", None)
        or getattr(page_obj, "Resources", None)
        or (getattr(page_obj, "attrs", None) or {}).get("Resources")
    )
    resolved = resolve1(raw_res)
    return resolved if isinstance(resolved, dict) else None


def _page_font_unicode_status(page: Any, sample_text: str) -> Dict[str, Optional[bool]]:
    status: Dict[str, Optional[bool]] = {}
    try:
        resources = _resolve_page_resources(page)
        if not isinstance(resources, dict):
            return status
        fonts = resolve1(resources.get("Font"))
        if not isinstance(fonts, dict):
            return status
        for fname, fobj in fonts.items():
            key = str(fname)
            status[key] = inspect_font_unicode_cmap(fobj, sample_text)
    except Exception:
        pass
    return status


def _word_container_index(word: Dict[str, Any], containers: List[Dict[str, Any]]) -> int:
    cx = (float(word["x0"]) + float(word["x1"])) * 0.5
    cy = (float(word["top"]) + float(word["bottom"])) * 0.5
    wh = max(4.0, float(word["bottom"]) - float(word["top"]))
    best_idx = -1
    best_area = float("inf")
    for idx, c in enumerate(containers):
        cx0, ctop, cx1, cbot = c["bbox"]
        # Match by horizontal & vertical containment (allow slight horizontal overrun of card tail like trailing word)
        if ctop - 4.0 <= cy <= cbot + 4.0 and (cx0 - 4.0 <= cx <= cx1 + 26.0 or cx0 - 4.0 <= float(word["x0"]) <= cx1 + 4.0):
            if (cbot - ctop) + 4.0 < wh:
                continue
            # Require at least partial x overlap unless this is just a short trailing tail word
            overlaps_card = float(word["x0"]) < cx1 + 2.0 or len((word.get("text") or "").strip()) <= 4
            if not overlaps_card:
                continue
            area = (cx1 - cx0) * (cbot - ctop)
            if area < best_area:
                best_area = area
                best_idx = idx
    return best_idx


def _group_words_into_blocks(
    words: List[Dict[str, Any]],
    containers: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Groups pdfplumber words into visual layout blocks without merging across distinct cards or columns."""
    if not words:
        return []
    containers = containers or []

    # Sort lines visually top-to-bottom (bucketed by baseline), left-to-right
    raw_rows: List[List[Dict[str, Any]]] = []
    sorted_words = sorted(words, key=lambda w: (round(float(w["top"]) / 3.0), float(w["x0"])))

    for w in sorted_words:
        w["_cid"] = _word_container_index(w, containers)
        if not raw_rows:
            raw_rows.append([w])
            continue
        prev_line = raw_rows[-1]
        prev_top = float(prev_line[0]["top"])
        prev_h = max(6.0, float(prev_line[0]["bottom"]) - prev_top)
        tol = max(6.0, prev_h * 0.48)
        if abs(float(w["top"]) - prev_top) <= tol:
            prev_line.append(w)
        else:
            raw_rows.append([w])

    # Split wide horizontal gaps or container boundary crossings within the same vertical band
    lines: List[List[Dict[str, Any]]] = []
    for row in raw_rows:
        row.sort(key=lambda w: float(w["x0"]))
        current: List[Dict[str, Any]] = []
        for w in row:
            if not current:
                current.append(w)
                continue
            prev_w = current[-1]
            avg_h = max(6.0, float(prev_w["bottom"]) - float(prev_w["top"]))
            h_gap = float(w["x0"]) - float(prev_w["x1"])
            is_trailing_punct = (w.get("text") or "").strip() in {"?", "!", ".", ":", "।", ",", ";"}
            crosses_container = (prev_w.get("_cid", -1) != w.get("_cid", -1)) and not is_trailing_punct
            if crosses_container or (h_gap > max(24.0, avg_h * 2.2) and not is_trailing_punct):
                lines.append(current)
                current = [w]
            else:
                current.append(w)
        if current:
            lines.append(current)

    # Merge adjacent lines inside the same column & container; split on vertical gap, container boundary, or bullet
    blocks: List[Dict[str, Any]] = []
    for line in lines:
        line_text = " ".join(w["text"] for w in line if w.get("text"))
        if not line_text.strip():
            continue
        x0 = min(float(w["x0"]) for w in line)
        x1 = max(float(w["x1"]) for w in line)
        top = min(float(w["top"]) for w in line)
        bottom = max(float(w["bottom"]) for w in line)
        heights = [max(6.0, float(w["bottom"]) - float(w["top"])) for w in line]
        font_size = round(sum(heights) / len(heights), 1)
        is_bullet = line_text.lstrip().startswith(("•", "●", "▪", "-", "*"))
        # Dominant container id across line words
        line_cid = next((w.get("_cid", -1) for w in line if w.get("_cid", -1) >= 0), -1)

        line_box = (x0, top, x1, bottom)
        matched = None
        for candidate in reversed(blocks):
            if candidate.get("container_idx", -1) != line_cid:
                continue
            v_gap = top - candidate["bottom"]
            if v_gap < -2.0 or v_gap > candidate["line_height"] * 1.15:
                continue
            same_col = abs(x0 - candidate["x0"]) <= max(64.0, font_size * 5.0) and abs(x1 - candidate["x1"]) <= 160.0
            horiz_overlap = min(x1, candidate["x1"]) > max(x0, candidate["x0"]) - 12.0
            size_shift = abs(font_size - candidate["font_size"]) >= 2.0
            if same_col and horiz_overlap and not size_shift and not is_bullet:
                matched = candidate
                break

        if matched is not None:
            matched["text"] = f"{matched['text']} {line_text}"
            matched["x0"] = min(matched["x0"], x0)
            matched["x1"] = max(matched["x1"], x1)
            matched["bottom"] = max(matched["bottom"], bottom)
            matched["lines"].append(line_box)
            matched["ascent_em"] = max(float(matched.get("ascent_em", 0.88)), max((float(w.get("ascent_em", 0.88)) for w in line), default=0.88))
            matched["descent_em"] = min(float(matched.get("descent_em", -0.22)), min((float(w.get("descent_em", -0.22)) for w in line), default=-0.22))
        else:
            blocks.append({
                "text": line_text,
                "x0": x0, "top": top, "x1": x1, "bottom": bottom,
                "font_size": font_size,
                "line_height": font_size,
                "lines": [line_box],
                "container_idx": line_cid,
                "ascent_em": max((float(w.get("ascent_em", 0.88)) for w in line), default=0.88),
                "descent_em": min((float(w.get("descent_em", -0.22)) for w in line), default=-0.22),
            })
    return blocks


def _parse_pdf_color(raw: Any) -> Optional[List[int]]:
    if isinstance(raw, (list, tuple)):
        if len(raw) >= 3:
            return [int(round(max(0.0, min(1.0, float(raw[i]))) * 255)) for i in range(3)]
        if len(raw) == 1:
            g = int(round(max(0.0, min(1.0, float(raw[0]))) * 255))
            return [g, g, g]
    if isinstance(raw, (int, float)):
        g = int(round(max(0.0, min(1.0, float(raw))) * 255))
        return [g, g, g]
    return None


def _sample_raster_fill_rgb(img: Any, bbox: List[float], scale: float) -> Optional[List[int]]:
    if img is None:
        return None
    x0, top, x1, bottom = bbox
    px0 = max(0, int((x0 + 4.0) * scale))
    py0 = max(0, int((top + 4.0) * scale))
    px1 = min(img.width - 1, int((x1 - 4.0) * scale))
    py1 = min(img.height - 1, int((bottom - 4.0) * scale))
    if px1 <= px0 + 4 or py1 <= py0 + 4:
        return None
    samples: List[Tuple[int, int, int]] = []
    pix = img.load()
    # Sample perimeter strips just inside container edges (avoiding text typically near center)
    step_x = max(1, (px1 - px0) // 12)
    step_y = max(1, (py1 - py0) // 8)
    for x in range(px0, px1 + 1, step_x):
        for y in (py0 + 2, max(py0, py1 - 2)):
            r, g, b = pix[x, y][:3]
            samples.append((r, g, b))
    for y in range(py0, py1 + 1, step_y):
        for x in (px0 + 2, max(px0, px1 - 2)):
            r, g, b = pix[x, y][:3]
            samples.append((r, g, b))
    if not samples:
        return None
    samples.sort(key=lambda t: t[0] + t[1] + t[2])
    # 75th percentile light background color inside container
    pick = samples[(len(samples) * 3) // 4]
    return [pick[0], pick[1], pick[2]]


def _extract_page_containers(
    page: Any,
    words: List[Dict[str, Any]],
    get_300dpi_image: Any,
) -> tuple[list[Dict[str, Any]], list[list[float]]]:
    """Extract painted cards/table cells/stroked borders and non-text image bounding boxes from a PDF page."""
    pw = float(getattr(page, "width", 595.0) or 595.0)
    ph = float(getattr(page, "height", 842.0) or 842.0)
    page_area = pw * ph
    scale = 300.0 / 72.0

    containers: list[Dict[str, Any]] = []
    seen_rects: list[tuple[float, float, float, float]] = []

    for coll_name in ("curves", "rects"):
        for item in getattr(page, coll_name, None) or []:
            try:
                x0 = float(item.get("x0", 0.0))
                top = float(item.get("top", 0.0))
                x1 = float(item.get("x1", 0.0))
                bottom = float(item.get("bottom", 0.0))
            except Exception:
                continue
            w, h = x1 - x0, bottom - top
            is_fill = bool(item.get("fill"))
            is_stroke = bool(item.get("stroke"))
            if not (is_fill or is_stroke):
                continue
            if w < 44.0 or h < 22.0 or (w * h) >= page_area * 0.88:
                continue

            bbox = [round(x0, 2), round(top, 2), round(x1, 2), round(bottom, 2)]
            parsed_nsc = _parse_pdf_color(item.get("non_stroking_color"))
            fill_rgb: Optional[List[int]] = None

            if is_stroke and not is_fill:
                img = get_300dpi_image()
                fill_rgb = _sample_raster_fill_rgb(img, bbox, scale)
            elif parsed_nsc is not None and (parsed_nsc[0] + parsed_nsc[1] + parsed_nsc[2]) > 24:
                # Explicitly non-black painted fill (e.g. mint/tinted card or light card)
                fill_rgb = parsed_nsc
            else:
                # Chromium/Skia emits non_stroking_color=(0,0,0) on invisible clip rects as well as dark shapes;
                # keep only if actual raster pixels inside match a real border/dark card (not invisible clip)
                if not is_stroke:
                    img = get_300dpi_image()
                    actual = _sample_raster_fill_rgb(img, bbox, scale)
                    if actual is None or (actual[0] + actual[1] + actual[2]) > 140:
                        continue
                    fill_rgb = actual

            dup = any(
                abs(x0 - sx0) < 3.0 and abs(top - stop) < 3.0 and abs(x1 - sx1) < 3.0 and abs(bottom - sbot) < 3.0
                for sx0, stop, sx1, sbot in seen_rects
            )
            if not dup:
                seen_rects.append((x0, top, x1, bottom))
                containers.append({"bbox": bbox, "fillRgb": fill_rgb, "kind": "vector"})

    image_boxes: list[list[float]] = []
    for img_obj in getattr(page, "images", None) or []:
        try:
            x0 = float(img_obj.get("x0", 0.0))
            top = float(img_obj.get("top", 0.0))
            x1 = float(img_obj.get("x1", 0.0))
            bottom = float(img_obj.get("bottom", 0.0))
        except Exception:
            continue
        if x1 <= x0 or bottom <= top:
            continue
        w, h = x1 - x0, bottom - top
        bbox = [round(x0, 2), round(top, 2), round(x1, 2), round(bottom, 2)]
        image_boxes.append(bbox)

        # Detect rendered card-frame images (like Page 2 white cards) enclosing extracted text words
        enclosed_words = sum(
            1 for w_obj in words
            if x0 + 2.0 <= (float(w_obj["x0"]) + float(w_obj["x1"])) * 0.5 <= x1 - 2.0
            and top + 2.0 <= (float(w_obj["top"]) + float(w_obj["bottom"])) * 0.5 <= bottom - 2.0
        )
        if enclosed_words >= 1 and w >= 56.0 and h >= 28.0 and (w * h) < page_area * 0.75:
            img = get_300dpi_image()
            fill_rgb = _sample_raster_fill_rgb(img, bbox, scale)
            dup = any(
                abs(x0 - sx0) < 3.0 and abs(top - stop) < 3.0 and abs(x1 - sx1) < 3.0 and abs(bottom - sbot) < 3.0
                for sx0, stop, sx1, sbot in seen_rects
            )
            if not dup:
                seen_rects.append((x0, top, x1, bottom))
                containers.append({"bbox": bbox, "fillRgb": fill_rgb, "kind": "card_image"})

    return containers, image_boxes


def _detect_vector_diagram_regions(
    page: Any,
    words: List[Dict[str, Any]],
    image_boxes: List[List[float]],
    containers: List[Dict[str, Any]],
    get_300dpi_image: Any,
    page_num: int,
    ocr: OcrPipeline,
    user_approved_cloud_ocr: bool,
) -> List[Dict[str, Any]]:
    """Detect diagram images or vector-path glyph groups containing untranslated labels."""
    pw = float(getattr(page, "width", 595.0) or 595.0)
    ph = float(getattr(page, "height", 842.0) or 842.0)
    page_area = pw * ph
    scale = 300.0 / 72.0
    regions: List[Dict[str, Any]] = []
    container_bboxes = [c["bbox"] for c in containers]

    # 1. Inspect large non-container diagram images containing light diagram canvas + dark crisp label strokes
    for im in image_boxes:
        x0, top, x1, bottom = im
        w, h = x1 - x0, bottom - top
        if w < 110.0 or h < 110.0 or (w * h) > page_area * 0.65:
            continue
        if any(abs(x0 - cb[0]) < 3.0 and abs(top - cb[1]) < 3.0 for cb in container_bboxes):
            continue
        inside_words = sum(
            1 for w_obj in words
            if x0 <= (float(w_obj["x0"]) + float(w_obj["x1"])) * 0.5 <= x1
            and top <= (float(w_obj["top"]) + float(w_obj["bottom"])) * 0.5 <= bottom
        )
        if inside_words > 0:
            continue
        pil = get_300dpi_image()
        px0, py0 = max(0, int(x0 * scale)), max(0, int(top * scale))
        px1, py1 = min(pil.width, int(x1 * scale)), min(pil.height, int(bottom * scale))
        if px1 <= px0 + 20 or py1 <= py0 + 20:
            continue
        crop = pil.crop((px0, py0, px1, py1))
        cw, ch = crop.size
        pix = crop.load()
        sampled = 0
        bright_bg = 0
        dark_stroke = 0
        step_x = max(1, cw // 90)
        step_y = max(1, ch // 90)
        for yy in range(0, ch, step_y):
            for xx in range(0, cw, step_x):
                r, g, b = pix[xx, yy][:3]
                sampled += 1
                if r > 236 and g > 236 and b > 236:
                    bright_bg += 1
                elif r < 90 and g < 90 and b < 90:
                    dark_stroke += 1
        if sampled == 0:
            continue
        bg_ratio = bright_bg / float(sampled)
        stroke_ratio = dark_stroke / float(sampled)
        if bg_ratio >= 0.55 and 0.008 <= stroke_ratio <= 0.22:
            ocr_out = ocr.recognize_image(crop, detected_script="LATIN", user_approved_cloud_ocr=user_approved_cloud_ocr)
            regions.append({
                "page": page_num,
                "bbox": im,
                "ocrAvailable": bool(ocr_out.available),
                "ocrText": ocr_out.text.strip() if ocr_out.available and ocr_out.text else "",
                "message": "not translated (vector text)",
            })

    # 2. Detect vector-path glyph stroke clusters (outlined PDF fonts saved as tiny curves/lines without chars)
    word_boxes = [
        (float(w["x0"]), float(w["top"]), float(w["x1"]), float(w["bottom"]))
        for w in words
    ]
    small_strokes = []
    for c in list(getattr(page, "curves", None) or []) + list(getattr(page, "lines", None) or []):
        cx0, ctop, cx1, cbot = float(c["x0"]), float(c["top"]), float(c["x1"]), float(c["bottom"])
        cw, ch = cx1 - cx0, cbot - ctop
        if max(cw, ch) < 1.0 or cw > 45.0 or ch > 45.0:
            continue
        # Exclude simple underlines/dividers sitting directly on extracted text
        midx, midy = (cx0 + cx1) * 0.5, (ctop + cbot) * 0.5
        if any(wx0 <= midx <= wx1 and wtop <= midy <= wbot for wx0, wtop, wx1, wbot in word_boxes):
            continue
        small_strokes.append((cx0, ctop, cx1, cbot))

    if len(small_strokes) >= 8:
        sx0 = min(s[0] for s in small_strokes)
        stop = min(s[1] for s in small_strokes)
        sx1 = max(s[2] for s in small_strokes)
        sbot = max(s[3] for s in small_strokes)
        if not any(abs(sx0 - r["bbox"][0]) < 15.0 and abs(stop - r["bbox"][1]) < 15.0 for r in regions):
            regions.append({
                "page": page_num,
                "bbox": [round(sx0, 2), round(stop, 2), round(sx1, 2), round(sbot, 2)],
                "ocrAvailable": False,
                "ocrText": "",
                "message": "not translated (vector text)",
            })

    return regions


def _measure_block_ink_bounds_300dpi(
    img: Any,
    blk: Dict[str, Any],
    all_blocks: List[Dict[str, Any]],
    container: Optional[Dict[str, Any]],
    page_w: float,
    page_h: float,
) -> List[float]:
    """Measure real ink bounds at 300 DPI expanded by font ascent/descent to capture vowel signs, anusvara, and nukta."""
    x0, top, x1, bottom = float(blk["x0"]), float(blk["top"]), float(blk["x1"]), float(blk["bottom"])
    font_size = max(6.0, float(blk.get("font_size") or 11.0))
    if img is None:
        return [round(x0, 2), round(top, 2), round(x1, 2), round(bottom, 2)]

    scale = img.width / max(1.0, page_w)
    upper_limit = max(2.0, top - max(9.0, font_size * 0.95))
    lower_limit = min(page_h - 2.0, bottom + max(6.0, font_size * 0.42))
    left_limit = max(2.0, x0 - max(4.0, font_size * 0.30))
    right_limit = min(page_w - 2.0, x1 + max(4.0, font_size * 0.30))

    if container is not None:
        cx0, ctop, cx1, cbot = container["bbox"]
        upper_limit = max(upper_limit, ctop + 1.0)
        lower_limit = min(lower_limit, cbot - 1.0)
        left_limit = max(left_limit, cx0 + 1.0)
        # Preserve original slight card tail if source word already reached past right edge, otherwise inset 1pt inside card
        right_limit = min(right_limit, max(x1 + 1.5, cx1 - 1.0))

    # Clamp strictly away from neighbor blocks:
    # Above: Skia/Chromium pdfplumber `top` often sits below true ascenders while `other.bottom` is accurate,
    # so stop just below `other.bottom + 1.2pt` instead of midpointing against depressed `top`.
    for other in all_blocks:
        if other is blk:
            continue
        ox0, otop, ox1, obot = float(other["x0"]), float(other["top"]), float(other["x1"]), float(other["bottom"])
        overlap_w = max(0.0, min(x1, ox1) - max(x0, ox0))
        blk_w = max(1.0, x1 - x0)
        if overlap_w > 2.0:
            if obot <= top + 1.5:
                # If a short trailing line above covers < 40% of this block's width (e.g. 'બને છે.' above heading),
                # give upper ascenders/matras on the right room to clear without clipping against obot.
                margin = -1.5 if overlap_w < blk_w * 0.40 else 0.5
                upper_limit = max(upper_limit, min(top, obot + margin))
            if otop >= bottom - 1.5:
                lower_limit = min(lower_limit, max(bottom, min(bottom + 2.5, (bottom + otop) * 0.5 - 1.0)))
        if min(bottom, obot) > max(top, otop) + 1.5:
            if ox1 <= x0 + 1.5:
                left_limit = max(left_limit, (ox1 + x0) * 0.5 + 1.0)
            if ox0 >= x1 - 1.5:
                right_limit = min(right_limit, (x1 + ox0) * 0.5 - 1.0)

    bg_rgb = container.get("fillRgb") if container and container.get("fillRgb") else None
    pix = img.load()

    if not bg_rgb:
        sample_rgbs: List[Tuple[int, int, int]] = []
        sx0 = max(0, int(left_limit * scale))
        sx1 = min(img.width - 1, int(right_limit * scale))
        sy_top = max(0, int(upper_limit * scale))
        sy_bot = min(img.height - 1, int(lower_limit * scale))
        for xx in range(sx0, sx1 + 1, max(2, (sx1 - sx0) // 16)):
            sample_rgbs.append(pix[xx, sy_top][:3])
            sample_rgbs.append(pix[xx, sy_bot][:3])
        if sample_rgbs:
            sample_rgbs.sort(key=lambda t: t[0] + t[1] + t[2])
            bg_rgb = list(sample_rgbs[(len(sample_rgbs) * 3) // 4])
        else:
            bg_rgb = [255, 255, 255]

    bg_r, bg_g, bg_b = bg_rgb[0], bg_rgb[1], bg_rgb[2]

    px0 = max(0, int(left_limit * scale))
    px1 = min(img.width - 1, int(right_limit * scale))
    y_start = max(0, int(upper_limit * scale))
    y_end = min(img.height - 1, int(lower_limit * scale))
    if px1 <= px0 or y_end <= y_start:
        return [round(x0, 2), round(top, 2), round(x1, 2), round(bottom, 2)]

    box_w_px = max(1, px1 - px0)

    def row_ink_x_span(yy: int) -> Optional[Tuple[int, int, int]]:
        first_x: Optional[int] = None
        last_x: Optional[int] = None
        ink_cnt = 0
        for xx in range(px0, px1 + 1):
            r, g, b = pix[xx, yy][:3]
            if abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) > 28:
                if first_x is None:
                    first_x = xx
                last_x = xx
                ink_cnt += 1
        return (first_x, last_x, ink_cnt) if first_x is not None and last_x is not None else None

    top_px_ref = min(y_end, max(y_start, int((top + 1.0) * scale)))
    bot_px_ref = min(y_end, max(y_start, int((bottom - 1.0) * scale)))

    ink_top_px = int(top * scale)
    ink_bot_px = int(bottom * scale)
    ink_left_px = int(x0 * scale)
    ink_right_px = int(x1 * scale)

    # Scan across [top..bottom] first to expand horizontal ink bounds of every line
    for yy in range(top_px_ref, bot_px_ref + 1):
        span = row_ink_x_span(yy)
        if span is not None:
            ink_left_px = min(ink_left_px, span[0])
            ink_right_px = max(ink_right_px, span[1])

    # Scan continuously upward to upper_limit across blank gaps (captures detached high anusvara/repha/vowel marks)
    # and stop immediately if a horizontal divider rule (>= 82% dense solid line across width) is encountered.
    for yy in range(top_px_ref, y_start - 1, -1):
        span = row_ink_x_span(yy)
        if span is not None:
            if span[2] >= box_w_px * 0.82 and (yy < top_px_ref - int(2.0 * scale)):
                break
            ink_top_px = min(ink_top_px, yy)
            ink_left_px = min(ink_left_px, span[0])
            ink_right_px = max(ink_right_px, span[1])

    # Scan downward to lower_limit, stopping if a horizontal divider rule is encountered
    for yy in range(bot_px_ref, y_end + 1):
        span = row_ink_x_span(yy)
        if span is not None:
            if span[2] >= box_w_px * 0.82 and (yy > bot_px_ref + int(2.0 * scale)):
                break
            ink_bot_px = max(ink_bot_px, yy)
            ink_left_px = min(ink_left_px, span[0])
            ink_right_px = max(ink_right_px, span[1])

    out_x0 = max(left_limit, (ink_left_px / scale) - 1.5)
    out_top = max(upper_limit, (ink_top_px / scale) - 2.0)
    out_x1 = min(right_limit, (ink_right_px / scale) + 1.5)
    out_bot = min(lower_limit, (ink_bot_px / scale) + 1.5)
    return [round(out_x0, 2), round(out_top, 2), round(max(out_x0 + 6.0, out_x1), 2), round(max(out_top + 6.0, out_bot), 2)]


def _extract_page_gid_map(page: Any, font_cache: Dict[int, Dict[int, str]]) -> Dict[int, str]:
    """
    Builds a GID -> Unicode lookup map from embedded FontFile2 streams for Identity-H CID fonts
    whose PDF ToUnicode CMap is missing or empty. Cached per PDF font object ID.
    """
    merged: Dict[int, str] = {}
    try:
        resources = _resolve_page_resources(page)
        if not isinstance(resources, dict):
            return merged
        fonts = resolve1(resources.get("Font"))
        if not isinstance(fonts, dict):
            return merged
        for fobj in fonts.values():
            raw_id = getattr(fobj, "objid", None)
            if isinstance(raw_id, int) and raw_id in font_cache:
                merged.update(font_cache[raw_id])
                continue
            resolved = resolve1(fobj)
            if not isinstance(resolved, dict):
                continue
            # Check if ToUnicode already has real entries; only build FontFile2 GID fallback if needed
            has_real_tounicode = False
            if "ToUnicode" in resolved:
                tu = resolve1(resolved["ToUnicode"])
                data = tu.get_data() if hasattr(tu, "get_data") else b""
                if data and (b"beginbfchar" in data or b"beginbfrange" in data):
                    has_real_tounicode = True
            if has_real_tounicode:
                if isinstance(raw_id, int):
                    font_cache[raw_id] = {}
                continue
            desc = resolve1(resolved.get("FontDescriptor"))
            cid_to_gid_map = None
            if not isinstance(desc, dict) and "DescendantFonts" in resolved:
                descendants = resolve1(resolved.get("DescendantFonts"))
                if isinstance(descendants, list) and descendants:
                    d0 = resolve1(descendants[0])
                    if isinstance(d0, dict):
                        desc = resolve1(d0.get("FontDescriptor"))
                        cid_to_gid_map = d0.get("CIDToGIDMap")
            # Only Identity-H / None CIDToGIDMap maps CID == GID directly
            if cid_to_gid_map is not None and "Identity" not in str(cid_to_gid_map):
                continue
            per_font: Dict[int, str] = {}
            if isinstance(desc, dict) and "FontFile2" in desc:
                try:
                    raw_bytes = resolve1(desc["FontFile2"]).get_data()
                    if raw_bytes:
                        tt = TTFont(io.BytesIO(raw_bytes), lazy=True)
                        cmap = tt.getBestCmap() or {}
                        rev_cmap = {name: chr(cp) for cp, name in cmap.items()}
                        for gid, gname in enumerate(tt.getGlyphOrder()):
                            ch = rev_cmap.get(gname)
                            if ch:
                                per_font[gid] = ch
                        tt.close()
                except Exception:
                    pass
            if isinstance(raw_id, int):
                font_cache[raw_id] = per_font
            merged.update(per_font)
    except Exception:
        pass
    return merged


def _decode_cid_tokens_with_gid_map(text: str, gid_map: Dict[int, str]) -> str:
    if not text or "(cid:" not in text or not gid_map:
        return text
    return _CID_TOKEN_RE.sub(
        lambda m: gid_map.get(int(m.group(1)), m.group(0)),
        text,
    )


def _is_mostly_blank_image(img: Any) -> bool:
    """Quick luminance check on downsampled page raster to distinguish empty divider pages from scanned pages."""
    try:
        small = img.convert("L").resize((120, 160))
        pixels = list(small.getdata())
        small.close()
        non_white = sum(1 for v in pixels if v < 245)
        return (non_white / max(1, len(pixels))) < 0.002
    except Exception:
        return False


_EXTRACT_POOL: Optional[concurrent.futures.ProcessPoolExecutor] = None
_EXTRACT_POOL_LOCK = threading.Lock()
_ORIG_GROUP_WORDS_FN = None


def _get_extract_pool(max_workers: Optional[int] = None) -> concurrent.futures.ProcessPoolExecutor:
    global _EXTRACT_POOL
    workers = max_workers if max_workers and max_workers > 0 else max(1, (os.cpu_count() or 4) - 1)
    with _EXTRACT_POOL_LOCK:
        if _EXTRACT_POOL is None:
            _EXTRACT_POOL = concurrent.futures.ProcessPoolExecutor(max_workers=workers)
        return _EXTRACT_POOL


def _compute_text_layer_ink_bounds(
    blk: Dict[str, Any],
    all_blocks: List[Dict[str, Any]],
    container: Optional[Dict[str, Any]],
    page_w: float,
    page_h: float,
) -> List[float]:
    """
    STEP 4: Compute ink bounds analytically from PyMuPDF text-dict bbox + font ascent/descent
    (zero page rasterization), capturing detached Indic vowel signs/anusvara safely away from neighbors.
    """
    x0, top, x1, bottom = float(blk["x0"]), float(blk["top"]), float(blk["x1"]), float(blk["bottom"])
    fs = max(6.0, float(blk.get("font_size") or 11.0))
    asc = max(0.85, float(blk.get("ascent_em") or 0.92))
    desc = abs(min(-0.22, float(blk.get("descent_em") or -0.24)))

    extra_top = max(3.5, fs * max(0.38, asc - 0.52))
    extra_bot = max(2.5, fs * max(0.24, desc))
    ink_x0 = max(1.0, x0 - max(2.0, fs * 0.16))
    ink_top = max(1.0, top - extra_top)
    ink_x1 = min(page_w - 1.0, x1 + max(2.0, fs * 0.16))
    ink_bot = min(page_h - 1.0, bottom + extra_bot)

    if container is not None:
        cx0, ctop, cx1, cbot = container["bbox"]
        ink_x0 = max(ink_x0, cx0 + 1.0)
        ink_top = max(ink_top, ctop + 1.0)
        ink_x1 = min(ink_x1, max(x1 + 1.5, cx1 - 1.0))
        ink_bot = min(ink_bot, cbot - 1.0)

    for other in all_blocks:
        if other is blk:
            continue
        ox0, otop, ox1, obot = float(other["x0"]), float(other["top"]), float(other["x1"]), float(other["bottom"])
        overlap_w = max(0.0, min(x1, ox1) - max(x0, ox0))
        blk_w = max(1.0, x1 - x0)
        if overlap_w > 2.0:
            if obot <= top + 1.5:
                margin = -1.5 if overlap_w < blk_w * 0.40 else 0.5
                ink_top = max(ink_top, min(top, obot + margin))
            if otop >= bottom - 1.5:
                ink_bot = min(ink_bot, max(bottom, (bottom + otop) * 0.5 - 1.0))
        if min(bottom, obot) > max(top, otop) + 1.5:
            if ox1 <= x0 + 1.5:
                ink_x0 = max(ink_x0, (ox1 + x0) * 0.5 + 1.0)
            if ox0 >= x1 - 1.5:
                ink_x1 = min(ink_x1, (x1 + ox0) * 0.5 - 1.0)

    return [
        round(ink_x0, 2),
        round(ink_top, 2),
        round(max(ink_x0 + 6.0, ink_x1), 2),
        round(max(ink_top + 6.0, ink_bot), 2),
    ]


def _extract_fitz_page_containers(
    page: fitz.Page,
    words: List[Dict[str, Any]],
    page_num: int,
) -> Tuple[List[Dict[str, Any]], List[List[float]], List[Dict[str, Any]]]:
    """Extract containers (filled/stroked rects), image rects, and vector diagram clusters WITHOUT rasterization."""
    pw = float(page.rect.width or 595.0)
    ph = float(page.rect.height or 842.0)
    page_area = pw * ph

    containers: List[Dict[str, Any]] = []
    seen_rects: List[Tuple[float, float, float, float]] = []
    small_strokes: List[Tuple[float, float, float, float]] = []
    word_boxes = [(float(w["x0"]), float(w["top"]), float(w["x1"]), float(w["bottom"])) for w in words]

    try:
        drawings = page.get_drawings() or []
    except Exception:
        drawings = []

    for d in drawings:
        rect = d.get("rect")
        if rect is None:
            continue
        x0, top, x1, bottom = float(rect.x0), float(rect.y0), float(rect.x1), float(rect.y1)
        w, h = x1 - x0, bottom - top
        dtype = str(d.get("type") or "")
        if "clip" in dtype:
            continue

        # Detect vector glyph strokes (diagram labels saved as tiny paths)
        if 1.0 <= max(w, h) and w <= 45.0 and h <= 45.0:
            midx, midy = (x0 + x1) * 0.5, (top + bottom) * 0.5
            if not any(wx0 <= midx <= wx1 and wtop <= midy <= wbot for wx0, wtop, wx1, wbot in word_boxes):
                small_strokes.append((x0, top, x1, bottom))
        for item in d.get("items") or []:
            if item and item[0] in ("l", "c") and len(item) >= 3:
                try:
                    pts = [p for p in item[1:] if hasattr(p, "x")]
                    if len(pts) >= 2:
                        sx0 = min(p.x for p in pts)
                        sy0 = min(p.y for p in pts)
                        sx1 = max(p.x for p in pts)
                        sy1 = max(p.y for p in pts)
                        sw, sh = sx1 - sx0, sy1 - sy0
                        if 1.0 <= max(sw, sh) and sw <= 45.0 and sh <= 45.0:
                            mx, my = (sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5
                            if not any(wx0 <= mx <= wx1 and wtop <= my <= wbot for wx0, wtop, wx1, wbot in word_boxes):
                                small_strokes.append((sx0, sy0, sx1, sy1))
                except Exception:
                    pass

        if w < 44.0 or h < 22.0 or (w * h) >= page_area * 0.88:
            continue
        parsed_fill = _parse_pdf_color(d.get("fill"))
        parsed_stroke = _parse_pdf_color(d.get("color"))
        if parsed_fill is None and parsed_stroke is None:
            continue
        if parsed_fill is not None and (parsed_fill[0] + parsed_fill[1] + parsed_fill[2]) <= 24 and parsed_stroke is None:
            continue
        fill_rgb = parsed_fill if parsed_fill is not None else [255, 255, 255]
        dup = any(
            abs(x0 - sx0) < 3.0 and abs(top - stop) < 3.0 and abs(x1 - sx1) < 3.0 and abs(bottom - sbot) < 3.0
            for sx0, stop, sx1, sbot in seen_rects
        )
        if not dup:
            seen_rects.append((x0, top, x1, bottom))
            containers.append({
                "bbox": [round(x0, 2), round(top, 2), round(x1, 2), round(bottom, 2)],
                "fillRgb": fill_rgb,
                "kind": "vector",
            })

    # Embedded image bounding boxes via transform matrices ONLY (zero image decoding!)
    image_boxes: List[List[float]] = []
    try:
        page_imgs = page.get_images(full=True) or []
    except Exception:
        page_imgs = []
    for img_info in page_imgs:
        xref = img_info[0]
        try:
            rects = page.get_image_rects(xref)
        except Exception:
            rects = []
        for r in rects:
            x0, top, x1, bottom = float(r.x0), float(r.y0), float(r.x1), float(r.y1)
            if x1 <= x0 or bottom <= top:
                continue
            w, h = x1 - x0, bottom - top
            bbox = [round(x0, 2), round(top, 2), round(x1, 2), round(bottom, 2)]
            image_boxes.append(bbox)
            enclosed = sum(
                1 for w_obj in words
                if x0 + 2.0 <= (float(w_obj["x0"]) + float(w_obj["x1"])) * 0.5 <= x1 - 2.0
                and top + 2.0 <= (float(w_obj["top"]) + float(w_obj["bottom"])) * 0.5 <= bottom - 2.0
            )
            if enclosed >= 1 and w >= 56.0 and h >= 28.0 and (w * h) < page_area * 0.75:
                dup = any(
                    abs(x0 - sx0) < 3.0 and abs(top - stop) < 3.0 and abs(x1 - sx1) < 3.0 and abs(bottom - sbot) < 3.0
                    for sx0, stop, sx1, sbot in seen_rects
                )
                if not dup:
                    seen_rects.append((x0, top, x1, bottom))
                    containers.append({"bbox": bbox, "fillRgb": [255, 255, 255], "kind": "card_image"})

    vector_regions: List[Dict[str, Any]] = []
    if len(small_strokes) >= 8:
        sx0 = min(s[0] for s in small_strokes)
        stop = min(s[1] for s in small_strokes)
        sx1 = max(s[2] for s in small_strokes)
        sbot = max(s[3] for s in small_strokes)
        vector_regions.append({
            "page": page_num,
            "bbox": [round(sx0, 2), round(stop, 2), round(sx1, 2), round(sbot, 2)],
            "ocrAvailable": False,
            "ocrText": "",
            "message": "not translated (vector text)",
        })

    return containers, image_boxes, vector_regions


def _norm_font_key(name: str) -> str:
    return re.sub(r"[\s\-_]+", "", (name or "").split("+", 1)[-1]).lower()


def _extract_fitz_words_for_page(
    doc: fitz.Document,
    page: fitz.Page,
    p_idx: int,
    font_meta_by_hash: Dict[str, Dict[str, Any]],
    expected_script: Optional[str] = None,
    clean_samples: Optional[List[str]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, Any]], bool]:
    """
    Extracts word boxes + font metrics from PyMuPDF text dict and resolves per-font SHA-256 glyph maps.
    Returns (words, font_entries_on_page_by_hash, has_rejected_or_unmappable_font).
    """
    page_font_maps_by_name: Dict[str, Dict[int, str]] = {}
    page_fonts_by_hash: Dict[str, Dict[str, Any]] = {}
    has_unmappable = False

    # Inspect embedded fonts once per unique font SHA-256 hash
    for f in doc.get_page_fonts(p_idx):
        fxref, fbase, fenc = f[0], str(f[3] or ""), str(f[5] or "")
        info = get_or_build_font_mapping(
            doc, fxref, fbase, fenc,
            clean_samples=clean_samples,
            expected_script=expected_script,
        )
        fhash = info["hash"]
        page_fonts_by_hash[fhash] = info
        font_meta_by_hash[fhash] = {
            "hash": fhash,
            "source": info["source"],
            "needsRepair": bool(info["needs_repair"]),
            "repaired": bool(info["needs_repair"] and not info["rejected"] and info["gid_count"] > 0),
            "rejected": bool(info["rejected"]),
            "gidCount": int(info["gid_count"]),
        }
        if info["rejected"] and not info["hash"].startswith("nofile:"):
            has_unmappable = True
        elif info["gid_map"]:
            short = fbase.split("+", 1)[-1]
            page_font_maps_by_name[fbase] = info["gid_map"]
            page_font_maps_by_name[short] = info["gid_map"]
            page_font_maps_by_name[_norm_font_key(fbase)] = info["gid_map"]

    td = page.get_text("dict")
    words: List[Dict[str, Any]] = []
    for blk in td.get("blocks", []):
        if blk.get("type") != 0:
            continue
        for ln in blk.get("lines", []):
            for sp in ln.get("spans", []):
                raw_s = sp.get("text") or ""
                if not raw_s:
                    continue
                sp_font = str(sp.get("font") or "")
                sp_map = (
                    page_font_maps_by_name.get(sp_font)
                    or page_font_maps_by_name.get(sp_font.split("+", 1)[-1])
                    or page_font_maps_by_name.get(_norm_font_key(sp_font))
                )
                decoded = decode_span_text_with_font_map(raw_s, sp_map)
                if not decoded or not decoded.strip():
                    continue
                bb = sp.get("bbox")
                if not bb or len(bb) != 4:
                    continue
                sx0, stop, sx1, sbot = float(bb[0]), float(bb[1]), float(bb[2]), float(bb[3])
                span_w = max(1.0, sx1 - sx0)
                fs = float(sp.get("size") or max(6.0, sbot - stop))
                asc = float(sp.get("ascender") or 0.88)
                desc = float(sp.get("descender") or -0.22)
                total_len = max(1, len(decoded))

                # Split span into space-delimited word tokens preserving proportional horizontal bounds
                for m in re.finditer(r"\S+", decoded):
                    w_txt = m.group(0)
                    wx0 = sx0 + (m.start() / total_len) * span_w
                    wx1 = sx0 + (m.end() / total_len) * span_w
                    words.append({
                        "text": w_txt,
                        "x0": wx0,
                        "top": stop,
                        "x1": max(wx0 + 1.0, wx1),
                        "bottom": max(stop + 4.0, sbot),
                        "font_size": fs,
                        "ascent_em": asc,
                        "descent_em": desc,
                    })

    # If unmappable Identity-H font emitted (cid:N) on this page AND clean samples exist, retry learning
    if has_unmappable and clean_samples:
        cid_spans = [w["text"] for w in words if "(cid:" in w["text"]]
        if cid_spans:
            for f in doc.get_page_fonts(p_idx):
                fxref, fbase, fenc = f[0], str(f[3] or ""), str(f[5] or "")
                learned = get_or_build_font_mapping(
                    doc, fxref, fbase, fenc,
                    clean_samples=clean_samples,
                    corrupted_samples=cid_spans,
                    expected_script=expected_script,
                )
                if learned["gid_map"] and not learned["rejected"]:
                    page_font_maps_by_name[fbase] = learned["gid_map"]
                    page_font_maps_by_name[fbase.split("+", 1)[-1]] = learned["gid_map"]
                    page_font_maps_by_name[_norm_font_key(fbase)] = learned["gid_map"]
                    font_meta_by_hash[learned["hash"]] = {
                        "hash": learned["hash"],
                        "source": learned["source"],
                        "needsRepair": True,
                        "repaired": True,
                        "rejected": False,
                        "gidCount": int(learned["gid_count"]),
                    }
                    has_unmappable = False
                    for w in words:
                        w["text"] = decode_span_text_with_font_map(w["text"], learned["gid_map"])

    return words, page_fonts_by_hash, has_unmappable


def _extract_pages_range_inline(
    pdf_path: str | Path,
    first_idx: int,
    last_idx: int,
    total_page_count: int,
    ocr: OcrPipeline,
    pdfbox_page_texts: Optional[List[str]] = None,
    user_approved_cloud_ocr: bool = False,
    expected_script: Optional[str] = None,
    progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ocr_job_deadline_mono: Optional[float] = None,
    ocr_page_budget_seconds: float = DEFAULT_OCR_PAGE_BUDGET_S,
) -> Dict[str, Any]:
    global _ORIG_GROUP_WORDS_FN
    if _ORIG_GROUP_WORDS_FN is None:
        _ORIG_GROUP_WORDS_FN = _group_words_into_blocks
    path = Path(pdf_path)
    out_blocks: List[Dict[str, Any]] = []
    image_count = 0
    ocr_used = False
    has_scanned_pages = False
    unreliable_count = 0
    block_idx = 0
    page_non_text_boxes: Dict[str, List[List[float]]] = {}
    vector_diagram_regions: List[Dict[str, Any]] = []
    failed_pages: List[int] = []
    page_results: List[Dict[str, Any]] = []
    font_meta_by_hash: Dict[str, Dict[str, Any]] = {}
    inferred_doc_script: Optional[str] = expected_script.upper() if expected_script else None
    clean_samples: List[str] = []

    ocr_wall = 0.0
    t_slice_start = time.perf_counter()

    doc = fitz.open(str(path))
    try:
        for p_idx in range(first_idx, last_idx):
            page_num = p_idx + 1
            if progress_callback is not None:
                try:
                    progress_callback(page_num, total_page_count, "QUALITY_GATE")
                except Exception:
                    pass

            rendered_by_dpi: Dict[int, Image.Image] = {}

            def render_at_dpi(dpi: int = 300, idx: int = p_idx, rcache: Dict[int, Image.Image] = rendered_by_dpi) -> Image.Image:
                if dpi not in rcache:
                    pix = doc[idx].get_pixmap(dpi=dpi, alpha=False)
                    rcache[dpi] = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                return rcache[dpi]

            try:
                page = doc[p_idx]
                pw = float(page.rect.width or 595.0)
                ph = float(page.rect.height or 842.0)
                page_imgs = page.get_images(full=True) or []
                image_count += len(page_imgs)

                words, page_fonts_by_hash, font_unmappable = _extract_fitz_words_for_page(
                    doc, page, p_idx, font_meta_by_hash,
                    expected_script=inferred_doc_script,
                    clean_samples=clean_samples if clean_samples else None,
                )
                page_containers, page_img_boxes, page_diag_regions = _extract_fitz_page_containers(page, words, page_num)
                if page_img_boxes:
                    page_non_text_boxes[str(page_num)] = page_img_boxes
                grouped = _group_words_into_blocks(words, page_containers)

                page_norm_texts = [normalize_text(b["text"]) for b in grouped if b.get("text")]
                page_norm_join = " ".join(page_norm_texts)
                body_for_gate = re.sub(r"^\s*Machine Translated by Google\s*", "", page_norm_join, flags=re.IGNORECASE).strip()

                p_class, p_val, p_reason = classify_page_quality(
                    body_for_gate,
                    expected_script=inferred_doc_script,
                    font_has_unicode_cmap=(False if (font_unmappable and len(body_for_gate) >= 15) else None),
                )

                # If repaired fonts still yielded unusable/garbled text, reject their SHA-256 mappings and route page to OCR
                if p_class == "unusable":
                    for fhash, finfo in page_fonts_by_hash.items():
                        if finfo.get("needs_repair") and not finfo.get("rejected"):
                            mark_font_mapping_rejected(fhash)
                            if fhash in font_meta_by_hash:
                                font_meta_by_hash[fhash]["rejected"] = True
                                font_meta_by_hash[fhash]["repaired"] = False
                                font_meta_by_hash[fhash]["source"] = "rejected"

                if p_class == "clean" and inferred_doc_script is None and len(body_for_gate) >= 40:
                    dom = detect_dominant_script(body_for_gate)
                    if dom != "LATIN" or len([c for c in body_for_gate if c.isalpha()]) >= 40:
                        inferred_doc_script = dom
                if p_class == "clean" and len(body_for_gate) >= 30 and len(clean_samples) < 25:
                    clean_samples.append(body_for_gate[:1500])

                # STEP 3: OCR ONLY on pages with no text layer or unmappable/rejected fonts
                if p_class in ("needs_ocr", "unusable"):
                    has_scanned_pages = True
                    # Fast blank check without rasterizing when page has no images and no drawings
                    if p_class == "needs_ocr" and not page_imgs and len(page.get_drawings() or []) <= 1:
                        page_results.append({
                            "pageNumber": page_num,
                            "classification": "blank",
                            "status": "ORIGINAL_KEPT",
                            "reason": "Blank page (no readable text or visual content)",
                            "sourceMethod": "NONE",
                            "retryCount": 0,
                            "attempts": [],
                        })
                        continue

                    t_ocr0 = time.perf_counter()
                    img300 = render_at_dpi(300)
                    if p_class == "needs_ocr" and _is_mostly_blank_image(img300):
                        ocr_wall += time.perf_counter() - t_ocr0
                        page_results.append({
                            "pageNumber": page_num,
                            "classification": "blank",
                            "status": "ORIGINAL_KEPT",
                            "reason": "Blank page (no readable text or visual content)",
                            "sourceMethod": "NONE",
                            "retryCount": 0,
                            "attempts": [],
                        })
                        continue

                    pdfbox_fallback = (
                        normalize_text(pdfbox_page_texts[p_idx].strip())
                        if pdfbox_page_texts and p_idx < len(pdfbox_page_texts) and pdfbox_page_texts[p_idx]
                        else ""
                    )
                    pb_script = detect_dominant_script(pdfbox_fallback) if pdfbox_fallback else (inferred_doc_script or p_val.script or "LATIN")
                    ocr_res, ocr_attempts = ocr.recognize_with_retries(
                        render_at_dpi,
                        detected_script=pb_script,
                        user_approved_cloud_ocr=user_approved_cloud_ocr,
                        dpis=(300, 400),
                        page_budget_seconds=ocr_page_budget_seconds,
                        job_deadline_mono=ocr_job_deadline_mono,
                    )
                    if (
                        p_class == "needs_ocr"
                        and not ocr_res.text.strip()
                        and pb_script not in {"LATIN"}
                        and len(page_imgs) > 0
                        and ocr.is_apple_vision_available("LATIN")
                    ):
                        latin_res, latin_attempts = ocr.recognize_with_retries(
                            render_at_dpi,
                            detected_script="LATIN",
                            user_approved_cloud_ocr=False,
                            dpis=(300,),
                            page_budget_seconds=min(4.0, ocr_page_budget_seconds),
                            job_deadline_mono=ocr_job_deadline_mono,
                        )
                        ocr_attempts.extend(latin_attempts)
                        if latin_res.text.strip() and latin_res.validation.valid and latin_res.confidence >= 0.72:
                            ocr_res = latin_res
                    ocr_wall += time.perf_counter() - t_ocr0

                    if ocr_res.available:
                        ocr_used = True
                    if ocr_res.text.strip() and ocr_res.validation.valid:
                        ocr_class, _, ocr_gate_reason = classify_page_quality(
                            ocr_res.text,
                            expected_script=None if ocr_res.engine == "apple_vision" and pb_script not in {"LATIN"} else inferred_doc_script,
                        )
                        if ocr_class == "clean":
                            used_retry = len(ocr_attempts) > 1 or any(a.get("dpi", 300) > 300 for a in ocr_attempts)
                            for para in [p.strip() for p in ocr_res.text.split("\n\n") if p.strip()]:
                                val = validate_block(para)
                                out_blocks.append(asdict(ExtractedBlock(
                                    page=page_num,
                                    index=block_idx,
                                    text=para,
                                    raw_text=para,
                                    source_method="OCR",
                                    script=val.script,
                                    confidence=ocr_res.confidence,
                                    validation_passed=True,
                                    validation_issues=["RECOVERED_BY_OCR"] if used_retry else [],
                                    text_layer_unreliable=False,
                                    bbox=[0.0, 0.0, pw, ph],
                                    ink_bbox=[0.0, 0.0, pw, ph],
                                    font_size=11.0,
                                )))
                                block_idx += 1
                            page_results.append({
                                "pageNumber": page_num,
                                "classification": p_class,
                                "status": "TRANSLATED_AFTER_RETRY_PENDING" if used_retry else "TRANSLATED_PENDING",
                                "reason": f"Recovered via {ocr_res.engine} OCR",
                                "sourceMethod": "OCR",
                                "retryCount": max(0, len(ocr_attempts) - 1),
                                "attempts": ocr_attempts,
                            })
                            continue
                        p_reason = ocr_gate_reason or p_reason

                    unreliable_count += 1
                    fail_reason = p_reason
                    if ocr_attempts:
                        eng_list = ", ".join(f"{a.get('engine')}@{a.get('dpi')}dpi" for a in ocr_attempts)
                        fail_reason = f"{p_reason}; OCR failed validation/unavailable ({eng_list})"
                    page_results.append({
                        "pageNumber": page_num,
                        "classification": p_class,
                        "status": "ORIGINAL_KEPT",
                        "reason": fail_reason,
                        "sourceMethod": "OCR_FAILED",
                        "retryCount": max(0, len(ocr_attempts) - 1),
                        "attempts": ocr_attempts,
                    })
                    continue

                if page_diag_regions:
                    vector_diagram_regions.extend(page_diag_regions)

                can_run_ocr = (
                    ocr.is_surya_available()
                    or ocr.is_tesseract_available()
                    or ocr.is_apple_vision_available()
                    or (ocr.enable_cloud_ocr and user_approved_cloud_ocr)
                )
                page_emitted = 0
                for blk in grouped:
                    raw = blk["text"]
                    norm = normalize_text(raw)
                    if re.match(r"^Machine Translated by Google$", norm.strip(), flags=re.IGNORECASE):
                        continue
                    norm = re.sub(r"\s*Machine Translated by Google\s*", " ", norm, flags=re.IGNORECASE).strip()
                    if not norm:
                        continue
                    if "(cid:" in norm or "\uFFFD" in norm:
                        unreliable_count += 1
                        continue
                    val = validate_block(norm)
                    chosen_text = norm
                    chosen_val = val
                    source_method = "TEXT_LAYER"
                    confidence = val.confidence

                    # Only rasterize/OCR individual block if its text layer fails validation
                    if (val.needs_ocr or not val.valid) and can_run_ocr:
                        t_ocr_blk = time.perf_counter()
                        img = render_at_dpi(300)
                        scale = 300.0 / 72.0
                        crop_box = (
                            max(0, int(blk["x0"] * scale) - 8),
                            max(0, int(blk["top"] * scale) - 8),
                            min(img.width, int(blk["x1"] * scale) + 8),
                            min(img.height, int(blk["bottom"] * scale) + 8),
                        )
                        crop = img.crop(crop_box) if crop_box[2] > crop_box[0] + 10 and crop_box[3] > crop_box[1] + 10 else img
                        ocr_out: OcrOutcome = ocr.recognize_image(
                            crop,
                            detected_script=val.script,
                            user_approved_cloud_ocr=user_approved_cloud_ocr,
                        )
                        ocr_wall += time.perf_counter() - t_ocr_blk
                        if ocr_out.available:
                            ocr_used = True
                        chosen_text, source_method, confidence, chosen_val = choose_better_source(norm, val, ocr_out)

                    if not chosen_val.valid:
                        unreliable_count += 1
                        continue

                    issues = list(chosen_val.issues)
                    cid = blk.get("container_idx", -1)
                    assigned_container = page_containers[cid] if isinstance(cid, int) and 0 <= cid < len(page_containers) else None
                    blk_container = assigned_container["bbox"] if assigned_container else []
                    blk_fill_rgb = assigned_container.get("fillRgb") or [] if assigned_container else []

                    blk_align = "LEFT"
                    blk_valign = "TOP"
                    bx0, btop, bx1, bbot = blk["x0"], blk["top"], blk["x1"], blk["bottom"]
                    if blk_container:
                        cx0, ctop, cx1, cbot = blk_container
                        cw, ch = cx1 - cx0, cbot - ctop
                        left_margin, right_margin = bx0 - cx0, cx1 - bx1
                        if abs(left_margin - right_margin) <= max(10.0, cw * 0.08) and (bx1 - bx0) < cw * 0.88:
                            blk_align = "CENTER"
                        elif right_margin <= 14.0 and left_margin > right_margin * 2.5 and (bx1 - bx0) < cw * 0.75:
                            blk_align = "RIGHT"
                        if abs((btop - ctop) - (cbot - bbot)) <= max(8.0, ch * 0.14) and (bbot - btop) < ch * 0.65:
                            blk_valign = "MIDDLE"
                    elif abs(bx0 - (pw - bx1)) <= 16.0 and (bx1 - bx0) < pw * 0.75:
                        blk_align = "CENTER"

                    fs = float(blk.get("font_size") or 11.0)
                    # STEP 4: Analytic ink bounds directly from text-layer bbox & ascent/descent (ZERO rasterization!)
                    ink_bbox = _compute_text_layer_ink_bounds(blk, grouped, assigned_container, pw, ph)

                    out_blocks.append(asdict(ExtractedBlock(
                        page=page_num,
                        index=block_idx,
                        text=chosen_text,
                        raw_text=raw,
                        source_method=source_method,
                        script=chosen_val.script,
                        confidence=confidence,
                        validation_passed=chosen_val.valid,
                        validation_issues=issues,
                        text_layer_unreliable=not chosen_val.valid,
                        bbox=[round(bx0, 2), round(btop, 2), round(bx1, 2), round(bbot, 2)],
                        ink_bbox=ink_bbox,
                        font_size=fs,
                        align=blk_align,
                        vertical_align=blk_valign,
                        container_bbox=blk_container,
                        container_fill_rgb=blk_fill_rgb,
                        source_line_count=len(blk.get("lines") or [1]),
                    )))
                    block_idx += 1
                    page_emitted += 1

                page_results.append({
                    "pageNumber": page_num,
                    "classification": "clean" if page_emitted > 0 else "unusable",
                    "status": "TRANSLATED_PENDING" if page_emitted > 0 else "ORIGINAL_KEPT",
                    "reason": "Clean text layer" if page_emitted > 0 else "All blocks failed quality gate",
                    "sourceMethod": "TEXT_LAYER",
                    "retryCount": 0,
                    "attempts": [],
                })
            except Exception as page_exc:
                failed_pages.append(page_num)
                unreliable_count += 1
                page_results.append({
                    "pageNumber": page_num,
                    "classification": "unusable",
                    "status": "FAILED",
                    "reason": f"Page extraction error ({type(page_exc).__name__})",
                    "sourceMethod": "NONE",
                    "retryCount": 0,
                    "attempts": [],
                })
            finally:
                for pil_img in rendered_by_dpi.values():
                    try:
                        pil_img.close()
                    except Exception:
                        pass
    finally:
        doc.close()

    total_wall = time.perf_counter() - t_slice_start
    extract_wall = max(0.0, total_wall - ocr_wall)
    font_summary = {
        "uniqueFonts": len(font_meta_by_hash),
        "repairedFonts": sum(1 for v in font_meta_by_hash.values() if v.get("repaired")),
        "rejectedFonts": sum(1 for v in font_meta_by_hash.values() if v.get("rejected")),
        "ocrPages": sum(1 for pr in page_results if pr.get("sourceMethod") in ("OCR", "OCR_FAILED")),
        "fontHashes": list(font_meta_by_hash.keys())[:16],
    }
    return {
        "pageCount": total_page_count,
        "imageCount": image_count,
        "hasScannedPages": has_scanned_pages,
        "ocrUsed": ocr_used,
        "unreliableBlockCount": unreliable_count,
        "failedPages": failed_pages,
        "pageResults": page_results,
        "blocks": out_blocks,
        "pageImageBoxes": page_non_text_boxes,
        "vectorDiagramRegions": vector_diagram_regions,
        "fontMetaByHash": font_meta_by_hash,
        "fontMappingSummary": font_summary,
        "timings": {
            "extractWallMs": int(extract_wall * 1000),
            "ocrWallMs": int(ocr_wall * 1000),
        },
    }


def _parallel_worker_task(args: Tuple[Any, ...]) -> Dict[str, Any]:
    (
        pdf_path,
        first_idx,
        last_idx,
        total_page_count,
        user_approved_cloud_ocr,
        expected_script,
        ocr_job_budget_seconds,
        ocr_page_budget_seconds,
    ) = args
    ocr = OcrPipeline()
    deadline = time.monotonic() + max(5.0, ocr_job_budget_seconds) if ocr_job_budget_seconds else None
    return _extract_pages_range_inline(
        pdf_path=pdf_path,
        first_idx=first_idx,
        last_idx=last_idx,
        total_page_count=total_page_count,
        ocr=ocr,
        pdfbox_page_texts=None,
        user_approved_cloud_ocr=user_approved_cloud_ocr,
        expected_script=expected_script,
        progress_callback=None,
        ocr_job_deadline_mono=deadline,
        ocr_page_budget_seconds=ocr_page_budget_seconds,
    )


def extract_pdf_with_validation(
    pdf_path: str | Path,
    ocr_pipeline: Optional[OcrPipeline] = None,
    pdfbox_page_texts: Optional[List[str]] = None,
    user_approved_cloud_ocr: bool = False,
    batch_pages: int = 25,
    expected_script: Optional[str] = None,
    sample_max_pages: Optional[int] = None,
    start_page: Optional[int] = None,
    end_page: Optional[int] = None,
    progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ocr_job_budget_seconds: float = DEFAULT_OCR_JOB_BUDGET_S,
    ocr_page_budget_seconds: float = DEFAULT_OCR_PAGE_BUDGET_S,
    max_pages: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Parallel page-range PDF extractor with STEP 1 quality gate, selective OCR retries & budgets,
    FontFile2 GID fallback, analytic text-layer bounds, and exact input page ordering [1..N].
    Opens the PDF once via PyMuPDF for page count, limiting, and extraction.
    """
    global _ORIG_GROUP_WORDS_FN
    if _ORIG_GROUP_WORDS_FN is None:
        _ORIG_GROUP_WORDS_FN = _group_words_into_blocks

    t0 = time.perf_counter()
    c0 = time.process_time()
    path = Path(pdf_path)

    with fitz.open(str(path)) as probe_doc:
        total_page_count = len(probe_doc)
    if max_pages is not None and total_page_count > max_pages:
        return {"pageCount": total_page_count, "pageLimitExceeded": True}

    target_limit = min(total_page_count, sample_max_pages) if (sample_max_pages and sample_max_pages > 0) else total_page_count
    first_idx = max(0, (start_page or 1) - 1)
    last_idx = min(target_limit if start_page is None and end_page is None else total_page_count, end_page or target_limit)
    span = max(0, last_idx - first_idx)

    inferred_script = expected_script.upper() if expected_script else None
    if inferred_script is None and span >= 6:
        try:
            fast = detect_pdf_fast(path)
            if not fast.get("needsMoreText") and fast.get("detectedScript") and fast["detectedScript"] != "UNKNOWN":
                inferred_script = str(fast["detectedScript"]).upper()
        except Exception:
            pass

    can_parallelize = (
        span >= 6
        and _group_words_into_blocks is _ORIG_GROUP_WORDS_FN
        and ocr_pipeline is None
        and pdfbox_page_texts is None
        and progress_callback is None
    )

    if not can_parallelize:
        ocr = ocr_pipeline or OcrPipeline()
        deadline = time.monotonic() + max(5.0, ocr_job_budget_seconds) if ocr_job_budget_seconds else None
        res = _extract_pages_range_inline(
            pdf_path=path,
            first_idx=first_idx,
            last_idx=last_idx,
            total_page_count=total_page_count,
            ocr=ocr,
            pdfbox_page_texts=pdfbox_page_texts,
            user_approved_cloud_ocr=user_approved_cloud_ocr,
            expected_script=inferred_script,
            progress_callback=progress_callback,
            ocr_job_deadline_mono=deadline,
            ocr_page_budget_seconds=ocr_page_budget_seconds,
        )
        res["timings"]["wallMs"] = int((time.perf_counter() - t0) * 1000)
        res["timings"]["cpuMs"] = int((time.process_time() - c0) * 1000)
        return res

    max_workers = max(1, (os.cpu_count() or 4) - 1)
    # Create ordered slices so all cores participate evenly while merging strictly in page order [first_idx..last_idx)
    slice_size = max(2, min(8, (span + max_workers - 1) // max_workers))
    per_worker_budget = max(8.0, ocr_job_budget_seconds / max(1, min(max_workers, (span + slice_size - 1) // slice_size)))
    tasks = []
    for cur in range(first_idx, last_idx, slice_size):
        nxt = min(last_idx, cur + slice_size)
        tasks.append((
            str(path),
            cur,
            nxt,
            total_page_count,
            user_approved_cloud_ocr,
            inferred_script,
            per_worker_budget,
            ocr_page_budget_seconds,
        ))

    pool = _get_extract_pool(max_workers)
    chunk_outputs = list(pool.map(_parallel_worker_task, tasks))

    merged_blocks: List[Dict[str, Any]] = []
    merged_results: List[Dict[str, Any]] = []
    merged_failed: List[int] = []
    merged_img_boxes: Dict[str, List[List[float]]] = {}
    merged_diags: List[Dict[str, Any]] = []
    merged_font_meta: Dict[str, Dict[str, Any]] = {}
    total_images = 0
    any_ocr = False
    any_scanned = False
    total_unreliable = 0
    total_ocr_ms = 0

    for chunk in chunk_outputs:
        total_images += chunk.get("imageCount", 0)
        any_ocr = any_ocr or bool(chunk.get("ocrUsed"))
        any_scanned = any_scanned or bool(chunk.get("hasScannedPages"))
        total_unreliable += chunk.get("unreliableBlockCount", 0)
        merged_failed.extend(chunk.get("failedPages") or [])
        merged_results.extend(chunk.get("pageResults") or [])
        merged_diags.extend(chunk.get("vectorDiagramRegions") or [])
        merged_img_boxes.update(chunk.get("pageImageBoxes") or {})
        for fh, fm in (chunk.get("fontMetaByHash") or {}).items():
            prev = merged_font_meta.get(fh)
            if prev is None:
                merged_font_meta[fh] = dict(fm)
            else:
                prev["rejected"] = bool(prev.get("rejected") or fm.get("rejected"))
                prev["repaired"] = bool((prev.get("repaired") or fm.get("repaired")) and not prev["rejected"])
        total_ocr_ms += (chunk.get("timings") or {}).get("ocrWallMs", 0)
        for blk in chunk.get("blocks") or []:
            blk["index"] = len(merged_blocks)
            merged_blocks.append(blk)

    wall_ms = int((time.perf_counter() - t0) * 1000)
    total_cpu_ms = int((time.process_time() - c0) * 1000)
    font_summary = {
        "uniqueFonts": len(merged_font_meta),
        "repairedFonts": sum(1 for v in merged_font_meta.values() if v.get("repaired")),
        "rejectedFonts": sum(1 for v in merged_font_meta.values() if v.get("rejected")),
        "ocrPages": sum(1 for pr in merged_results if pr.get("sourceMethod") in ("OCR", "OCR_FAILED")),
        "fontHashes": list(merged_font_meta.keys())[:16],
    }
    log_file(
        "EXTRACT_POOL",
        "END",
        file_ext="pdf",
        durationMs=wall_ms,
        cpuMs=total_cpu_ms,
        rssMb=rss_mb(),
        pages=span,
        totalPages=total_page_count,
        blocks=len(merged_blocks),
        ocrPages=font_summary["ocrPages"],
        uniqueFonts=font_summary["uniqueFonts"],
        repairedFonts=font_summary["repairedFonts"],
        workers=min(max_workers, len(tasks)),
        pagesPerMin=round(span / max(0.001, wall_ms / 60000.0), 1),
    )
    return {
        "pageCount": total_page_count,
        "imageCount": total_images,
        "hasScannedPages": any_scanned,
        "ocrUsed": any_ocr,
        "unreliableBlockCount": total_unreliable,
        "failedPages": merged_failed,
        "pageResults": merged_results,
        "blocks": merged_blocks,
        "pageImageBoxes": merged_img_boxes,
        "vectorDiagramRegions": merged_diags,
        "fontMappingSummary": font_summary,
        "timings": {
            "wallMs": wall_ms,
            "cpuMs": total_cpu_ms,
            "extractWallMs": max(0, wall_ms - (total_ocr_ms // max(1, min(max_workers, len(tasks))))),
            "ocrWallMs": total_ocr_ms,
            "workers": min(max_workers, len(tasks)),
        },
    }
