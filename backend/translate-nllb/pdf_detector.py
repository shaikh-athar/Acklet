"""
Fast PyMuPDF-only PDF detection module (< 1s target on 219-500 page PDFs).

Design rules (STEP 2):
- Uses ONLY PyMuPDF (`fitz`) + stdlib `struct`/`hashlib`. Never imports `pdfplumber` or `fontTools`.
- Never runs OCR during detection.
- Samples 3-5 clean pages; if no clean text is found, returns `needsMoreText=True`.
- Keeps a thread-safe SHA-256 result cache so repeated uploads return in milliseconds.
- Never logs document or sample text.
"""

from __future__ import annotations

import hashlib
import re
import threading
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any, Dict, List, Optional

import fitz

from font_glyph_repair import parse_ttf_gid_to_char
from perf_log import cpu_ms, log_text, rss_mb
from script_validator import classify_page_quality, detect_dominant_script
from text_normalizer import normalize_text

_WATERMARK_RE = re.compile(r"^\s*Machine Translated by Google\s*", re.IGNORECASE | re.MULTILINE)
_DETECTION_CACHE_MAX = 256
_detection_cache: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()
_cache_lock = threading.Lock()


def compute_file_sha256(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def decode_page_text_with_fitz_fonts(
    doc: fitz.Document,
    page_idx: int,
    raw_text: str,
    font_cache: Dict[int, Dict[int, str]],
) -> str:
    """
    When MuPDF outputs control chars or GID-shifted glyphs from an Identity-H font
    whose PDF ToUnicode CMap is empty, map GID codepoints using embedded TTF cmaps.
    """
    if not raw_text:
        return ""
    ctrl_count = sum(1 for ch in raw_text if ord(ch) < 32 and ch not in "\n\r\t")
    if ctrl_count == 0 and "(cid:" not in raw_text:
        # Check whether raw text already has recognizable non-Mojibake text
        body_check = _WATERMARK_RE.sub("", raw_text).strip()
        if not body_check:
            return raw_text
        p_cls, _, _ = classify_page_quality(normalize_text(body_check))
        if p_cls == "clean":
            # Guard against Cyrillic Supplement (U+0500..U+052F) false CJK/Cyrillic GID collisions (e.g. GID 1280..1327)
            cyr_sup = sum(1 for ch in body_check if 0x0500 <= ord(ch) <= 0x052F)
            if cyr_sup * 4 <= max(1, len(body_check)):
                return raw_text

    gid_map: Dict[int, str] = {}
    for f_info in doc.get_page_fonts(page_idx):
        xref = f_info[0]
        enc = str(f_info[5] or "")
        if "Identity" not in enc and "(cid:" not in raw_text:
            continue
        if xref in font_cache:
            gid_map.update(font_cache[xref])
            continue
        parsed: Dict[int, str] = {}
        try:
            _, ext, _, buf = doc.extract_font(xref)
            if buf and ext in ("ttf", "otf"):
                parsed = parse_ttf_gid_to_char(buf)
        except Exception:
            parsed = {}
        font_cache[xref] = parsed
        gid_map.update(parsed)

    if not gid_map:
        return raw_text
    out_chars: List[str] = []
    for ch in raw_text:
        o = ord(ch)
        if o in gid_map:
            out_chars.append(gid_map[o])
        elif o == 3:
            out_chars.append(" ")
        else:
            out_chars.append(ch)
    return "".join(out_chars)


def detect_pdf_fast(
    pdf_path: str | Path,
    file_sha256: Optional[str] = None,
    max_clean_pages: int = 5,
    max_scan_pages: int = 40,
) -> Dict[str, Any]:
    """
    Extracts 3-5 clean text pages via PyMuPDF ONLY (zero pdfplumber/fontTools/OCR)
    and returns fast script & sample text for downstream language identification.
    Caches results by SHA-256 hash so repeated uploads return in milliseconds.
    """
    t0 = time.perf_counter()
    path = Path(pdf_path)
    sha = file_sha256 or compute_file_sha256(path)

    with _cache_lock:
        cached = _detection_cache.get(sha)
        if cached is not None:
            _detection_cache.move_to_end(sha)
            out = dict(cached)
            out["cacheHit"] = True
            out["durationMs"] = max(1, int((time.perf_counter() - t0) * 1000))
            return out

    font_cache: Dict[int, Dict[int, str]] = {}
    sample_chunks: List[str] = []
    clean_pages = 0
    skipped_unusable = 0
    clean_letters = 0
    sample_chars = 0
    total_pages = 0

    doc = fitz.open(str(path))
    try:
        total_pages = len(doc)
        scan_limit = min(total_pages, max(max_scan_pages, max_clean_pages))
        for p_idx in range(scan_limit):
            raw = doc[p_idx].get_text("text") or ""
            decoded = decode_page_text_with_fitz_fonts(doc, p_idx, raw, font_cache)
            norm = normalize_text(decoded).strip()
            body = _WATERMARK_RE.sub("", norm).strip()
            if len(body) < 15:
                skipped_unusable += 1
                continue
            p_cls, val, _ = classify_page_quality(body)
            if p_cls != "clean" or not val.valid:
                skipped_unusable += 1
                continue

            letters = sum(1 for ch in body if ch.isalpha())
            if letters < 8:
                skipped_unusable += 1
                continue

            sample_chunks.append(body[:2500])
            clean_pages += 1
            clean_letters += letters
            sample_chars += len(norm)

            if clean_pages >= max_clean_pages or (clean_pages >= 3 and clean_letters >= 240):
                break
    finally:
        doc.close()

    combined = "\n\n".join(sample_chunks).strip()
    needs_more_text = clean_pages == 0 or clean_letters < 25
    detected_script = detect_dominant_script(combined) if combined and not needs_more_text else "UNKNOWN"
    avg_chars_per_page = (sample_chars / max(1, clean_pages)) if clean_pages > 0 else 0.0
    char_count_est = int(round(avg_chars_per_page * total_pages))

    dur_ms = max(1, int((time.perf_counter() - t0) * 1000))
    result = {
        "fileSha256": sha,
        "pageCount": total_pages,
        "samplePageCount": clean_pages,
        "skippedUnusablePages": skipped_unusable,
        "needsMoreText": needs_more_text,
        "detectedScript": detected_script,
        "sampleText": combined,
        "sampleChunks": sample_chunks,
        "charCountEstimate": char_count_est,
        "ocrUsed": False,
        "cacheHit": False,
        "durationMs": dur_ms,
    }
    log_text(
        "DETECTION",
        "END",
        file_ext="pdf",
        durationMs=dur_ms,
        cpuMs=cpu_ms(),
        rssMb=rss_mb(),
        pages=total_pages,
        samplePages=clean_pages,
        skippedPages=skipped_unusable,
        script=detected_script,
        cacheHit=False,
    )

    with _cache_lock:
        _detection_cache[sha] = dict(result)
        while len(_detection_cache) > _DETECTION_CACHE_MAX:
            _detection_cache.popitem(last=False)

    return result
