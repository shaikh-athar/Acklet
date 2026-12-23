"""
Approach C PDF pipeline regression tests (STEP 8):
- Shared Identity-H / `(cid:N)` font glyph repair cached once per SHA-256 font hash across pages.
- Invalid or unmappable font mappings are rejected and routed cleanly to OCR.
- Clean text-layer PDFs (and font-repaired PDFs) never invoke OCR or extraction rasterization (`get_pixmap == 0`).
- Fast PyMuPDF-only PDF language detection finishes < 1s with zero OCR / rasterization.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

import fitz
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import font_glyph_repair as fgr
import ocr_pipeline
import pdf_detector
import pdf_extractor


def _find_noto_gujarati() -> Path:
    candidates = [
        Path("/Users/ayaz/Acklet 3/server/acklet/src/main/resources/fonts/NotoSansGujarati-Regular.ttf"),
        Path("/Users/ayaz/Acklet 3/backend/translate-nllb/fonts/NotoSansGujarati-Regular.ttf"),
        Path("/System/Library/Fonts/Supplemental/GujaratiMT.ttc"),
    ]
    for c in candidates:
        if c.exists():
            return c
    pytest.skip("Gujarati TTF font not available in test environment")


def _strip_tounicode_from_pdf(pdf_path: Path) -> None:
    """Removes embedded /ToUnicode streams to simulate Identity-H PDFs with missing CMaps."""
    doc = fitz.open(str(pdf_path))
    try:
        for pno in range(len(doc)):
            for f in doc.get_page_fonts(pno):
                fxref = int(f[0])
                doc.xref_set_key(fxref, "ToUnicode", "null")
        tmp = pdf_path.with_suffix(".notouni.pdf")
        doc.save(str(tmp), garbage=3, deflate=True)
    finally:
        doc.close()
    tmp.replace(pdf_path)


def test_font_repair_caches_shared_font_once_and_skips_ocr_and_pixmap(tmp_path, monkeypatch):
    noto_gu = _find_noto_gujarati()
    pdf_path = tmp_path / "shared_gu_4p.pdf"

    doc = fitz.open()
    font_name = "NotoGuTest"
    for idx in range(4):
        page = doc.new_page()
        page.insert_font(fontname=font_name, fontfile=str(noto_gu))
        page.insert_text(
            (60, 100),
            f"અ ક ખ ગ ઘ ચ છ જ પ ફ બ ભ મ ય ર લ વ હ {idx + 1}",
            fontname=font_name,
            fontsize=13,
        )
    doc.save(str(pdf_path))
    doc.close()
    _strip_tounicode_from_pdf(pdf_path)

    with fgr._FONT_CACHE_LOCK:
        fgr._GLOBAL_FONT_CACHE.clear()

    pixmap_calls = 0
    ocr_calls = 0
    orig_get_pixmap = fitz.Page.get_pixmap

    def _counting_pixmap(self, *args, **kwargs):
        nonlocal pixmap_calls
        pixmap_calls += 1
        return orig_get_pixmap(self, *args, **kwargs)

    def _forbidden_ocr(*args, **kwargs):
        nonlocal ocr_calls
        ocr_calls += 1
        raise AssertionError("OCR should never run when font repair succeeds cleanly")

    monkeypatch.setattr(fitz.Page, "get_pixmap", _counting_pixmap)
    monkeypatch.setattr(ocr_pipeline.OcrPipeline, "recognize_with_retries", _forbidden_ocr)

    res = pdf_extractor.extract_pdf_with_validation(str(pdf_path), start_page=1, end_page=4)
    summary = res.get("fontMappingSummary", {})

    assert res["pageCount"] == 4
    assert len(res["blocks"]) >= 4
    assert summary.get("uniqueFonts", 0) == 1
    assert summary.get("repairedFonts", 0) == 1
    assert summary.get("rejectedFonts", 0) == 0
    assert summary.get("ocrPages", -1) == 0
    assert ocr_calls == 0
    assert pixmap_calls == 0
    joined = " ".join(b["text"] for b in res["blocks"])
    assert "(cid:" not in joined
    assert "\uFFFD" not in joined


def test_font_repair_rejects_invalid_mapping_and_routes_to_ocr(tmp_path, monkeypatch):
    # Unit-level validation rejects PUA / replacement / unresolved CID maps and invalid samples
    assert fgr.validate_font_mapping({1: "\uE001", 2: "\uFFFD", 3: "(cid:9)"}) is False
    assert fgr.validate_font_mapping({1: "અ", 2: "લ"}, sample_decoded_text="અ?લં\uFFFD", expected_script="GUJARATI") is False
    assert fgr.validate_font_mapping({}) is False

    # Construct a 2-page PDF with unusable CID/replacement text layer -> routes to OCR cleanly
    broken_pdf = tmp_path / "broken_glyphs_2p.pdf"
    doc = fitz.open()
    for _ in range(2):
        page = doc.new_page()
        page.insert_text(
            (56, 100),
            "(cid:12) (cid:13) (cid:14) \uFFFD\uFFFD ?",
            fontsize=12,
        )
    doc.save(str(broken_pdf))
    doc.close()

    ocr_invocations = 0

    def _fake_recognize_with_retries(self, render_fn, detected_script="LATIN", **kwargs):
        nonlocal ocr_invocations
        ocr_invocations += 1
        val = fgr.validate_block("This is clean recovered OCR text for page verification.", declared_script="LATIN")
        return ocr_pipeline.OcrOutcome(
            text="This is clean recovered OCR text for page verification.",
            confidence=0.95,
            engine="mock_ocr",
            language_set="en",
            available=True,
            validation=val,
            attempts=[{"attempt": 1, "engine": "mock_ocr", "dpi": 300, "confidence": 0.95, "passed": True}],
        ), [{"attempt": 1, "engine": "mock_ocr", "dpi": 300, "confidence": 0.95, "passed": True}]

    monkeypatch.setattr(ocr_pipeline.OcrPipeline, "recognize_with_retries", _fake_recognize_with_retries)

    with fgr._FONT_CACHE_LOCK:
        fgr._GLOBAL_FONT_CACHE.clear()

    res = pdf_extractor.extract_pdf_with_validation(str(broken_pdf))
    summary = res.get("fontMappingSummary", {})
    assert ocr_invocations == 2
    assert res.get("ocrUsed") is True
    assert summary.get("ocrPages", 0) == 2
    for blk in res.get("blocks", []):
        assert "(cid:" not in blk.get("text", "")
        assert "\uFFFD" not in blk.get("text", "")


def test_clean_text_layer_and_detection_never_run_ocr(tmp_path, monkeypatch):
    pdf_path = tmp_path / "clean_latin_30p.pdf"
    doc = fitz.open()
    for p in range(30):
        page = doc.new_page()
        page.insert_text(
            (56, 90),
            f"Page {p + 1}: Financial education helps families plan savings and budgets wisely every month.",
            fontsize=12,
        )
    doc.save(str(pdf_path))
    doc.close()

    pixmap_calls = 0
    ocr_calls = 0
    orig_get_pixmap = fitz.Page.get_pixmap

    def _counting_pixmap(self, *args, **kwargs):
        nonlocal pixmap_calls
        pixmap_calls += 1
        return orig_get_pixmap(self, *args, **kwargs)

    def _forbidden_ocr(*args, **kwargs):
        nonlocal ocr_calls
        ocr_calls += 1
        raise AssertionError("OCR should never run during clean text extraction or detection")

    monkeypatch.setattr(fitz.Page, "get_pixmap", _counting_pixmap)
    monkeypatch.setattr(ocr_pipeline.OcrPipeline, "recognize_with_retries", _forbidden_ocr)

    t0 = time.perf_counter()
    det = pdf_detector.detect_pdf_fast(str(pdf_path), max_clean_pages=5)
    det_ms = (time.perf_counter() - t0) * 1000.0
    assert det_ms < 1000.0
    assert det.get("detectedScript") == "LATIN"
    assert det.get("ocrUsed") is False
    assert ocr_calls == 0
    assert pixmap_calls == 0

    ext = pdf_extractor.extract_pdf_with_validation(str(pdf_path), start_page=1, end_page=10)
    assert len(ext["blocks"]) == 10
    assert ext.get("fontMappingSummary", {}).get("ocrPages", -1) == 0
    assert ocr_calls == 0
    assert pixmap_calls == 0
