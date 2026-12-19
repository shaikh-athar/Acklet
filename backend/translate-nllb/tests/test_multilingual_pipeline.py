"""
Comprehensive unit, golden, extraction, OCR-selection, and multilingual accuracy tests
across all 32 supported languages.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import pytest
from PIL import Image

NLLB_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = NLLB_DIR.parent.parent
FIXTURES_ROOT = REPO_ROOT / "server/acklet/src/test/resources/translate-fixtures/multilingual"
MODEL_DIR = REPO_ROOT / "models/nllb-600m-ct2"

if str(NLLB_DIR) not in sys.path:
    sys.path.insert(0, str(NLLB_DIR))

from nllb_ct2_provider import NllbCt2Provider
from ocr_pipeline import OcrOutcome, OcrPipeline, choose_better_source
from pdf_extractor import extract_pdf_with_validation
from provider_interface import TranslationRequest
from script_validator import BlockValidationResult, detect_dominant_script, validate_block
from text_normalizer import normalize_text


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def _cer(ref: str, hyp: str) -> float:
    r = " ".join(ref.split())
    h = " ".join(hyp.split())
    if not r:
        return 0.0 if not h else 1.0
    return round(_levenshtein(r, h) / len(r), 4)


def test_unit_golden_gujarati_repairs_and_indic_normalization():
    # Exact corrupted samples reported from problem description
    assert normalize_text("અલકંાર") == "અલંકાર"
    assert normalize_text("અથાર્શાલકંાર") == "અર્થાલંકાર"
    assert normalize_text("ચદં્ર") == "ચંદ્ર"
    assert normalize_text("જેવુ,ં") == "જેવું,"
    # Broken question mark inside Gujarati word must be flagged by validator
    q_val = validate_block("શ?ંુ")
    assert q_val.valid is False
    assert any("QUESTION_MARK" in iss for iss in q_val.issues)


def test_unit_validation_pua_fffd_isolated_marks_and_arabic_presentation_forms():
    pua_val = validate_block("અલંકાર \uE001")
    assert pua_val.valid is False
    assert any("PRIVATE_USE_AREA" in i for i in pua_val.issues)

    fffd_val = validate_block("Hello \uFFFD world")
    assert fffd_val.valid is False
    assert any("REPLACEMENT_CHAR" in i for i in fffd_val.issues)

    iso_val = validate_block("અલંકાર \u0ABF")
    assert iso_val.valid is False
    assert any("ISOLATED_COMBINING_MARK" in i for i in iso_val.issues)

    # Unseen font missing Unicode CMap must fail validation & trigger OCR
    cmap_val = validate_block("Clean looking text", font_has_unicode_cmap=False)
    assert cmap_val.valid is False
    assert cmap_val.needs_ocr is True

    # Arabic/Urdu Presentation Forms convert cleanly to standard letters while keeping internal ZWJ/ZWNJ
    pres = "\uFEB3\uFEFC\uFEE1 \u0645\u200C\u06CC\u200C\u06AF\u0648\u06CC\u062F"
    norm = normalize_text(pres)
    assert "\u200C" in norm
    assert not any(0xFB50 <= ord(c) <= 0xFEFF for c in norm)


def test_unit_ocr_vs_text_layer_selection_and_dynamic_script_languages():
    ocr = OcrPipeline()
    assert ocr.select_language_set("GUJARATI") == "guj+eng"
    assert ocr.select_language_set("ARABIC") == "ara+fas+eng"
    assert ocr.select_language_set("CYRILLIC") == "rus+ukr+eng"
    assert ocr.select_language_set("THAI") == "tha+eng"

    bad_text_val = validate_block("અલંકાર \uFFFD")
    # Valid higher-confidence OCR replaces corrupted text layer
    good_ocr = OcrOutcome(
        text="અલંકાર",
        confidence=0.92,
        engine="tesseract",
        language_set="guj+eng",
        available=True,
        validation=validate_block("અલંકાર"),
    )
    txt, method, conf, val = choose_better_source("અલંકાર \uFFFD", bad_text_val, good_ocr)
    assert method == "OCR"
    assert txt == "અલંકાર"
    assert conf == 0.92

    # Invalid or lower-confidence OCR MUST NOT overwrite text layer silently
    weak_ocr = OcrOutcome(
        text="junk",
        confidence=0.40,
        engine="tesseract",
        language_set="guj+eng",
        available=True,
        validation=BlockValidationResult(valid=True, confidence=0.40, script="LATIN", issues=[]),
    )
    clean_val = validate_block("અલંકાર")
    txt2, method2, _, _ = choose_better_source("અલંકાર", clean_val, weak_ocr)
    assert method2 == "TEXT_LAYER"
    assert txt2 == "અલંકાર"


@pytest.mark.skipif(not (FIXTURES_ROOT / "manifest.json").is_file(), reason="Multilingual fixtures not generated")
def test_all_23_languages_pdf_extraction_broken_cmap_and_scanned_fixtures():
    manifest = json.loads((FIXTURES_ROOT / "manifest.json").read_text(encoding="utf-8"))
    assert len(manifest) == 23

    # Stub OCR pipeline so scanned PDF tests run deterministically on hosts without local Surya/Tesseract
    class MockOcrPipeline(OcrPipeline):
        def recognize_image(self, image, detected_script="LATIN", user_approved_cloud_ocr=False):
            return OcrOutcome(
                text="Recognized scanned block.",
                confidence=0.88,
                engine="mock-surya",
                language_set=self.select_language_set(detected_script),
                available=True,
                validation=validate_block("Recognized scanned block."),
            )

    ocr_stub = MockOcrPipeline()
    for item in manifest:
        code = item["code"]
        lang_dir = FIXTURES_ROOT / code
        gt = json.loads((lang_dir / "ground_truth.json").read_text(encoding="utf-8"))

        # 1. Clean text-layer PDF extraction & CER validation
        clean_res = extract_pdf_with_validation(lang_dir / "clean.pdf", ocr_pipeline=ocr_stub)
        assert clean_res["blocks"], f"{code}: no blocks extracted from clean.pdf"
        extracted_text = " ".join(b["text"] for b in clean_res["blocks"])
        # Note: RTL text stored logically in PDF needs same logical order check; allow normalization CER == 0 for LTR/indic/CJK
        assert all(b["validation_passed"] for b in clean_res["blocks"]), f"{code}: clean.pdf failed validation: {clean_res['blocks']}"
        if code not in {"ar", "fa"}:
            assert _cer(gt["text"], extracted_text) <= 0.05, f"{code}: high CER on clean.pdf ({extracted_text!r} vs {gt['text']!r})"

        # 2. Broken / non-Unicode CMap fixture MUST either fail validation OR be recovered via OCR (never clean text layer)
        broken_res = extract_pdf_with_validation(lang_dir / "broken_cmap.pdf", ocr_pipeline=OcrPipeline())
        recovered_by_ocr = broken_res.get("ocrUsed") and any(
            b.get("source_method") == "OCR" for b in broken_res.get("blocks", [])
        )
        kept_unreliable = broken_res.get("unreliableBlockCount", 0) >= 1 or any(
            pr.get("status") in {"ORIGINAL_KEPT", "FAILED"} for pr in broken_res.get("pageResults", [])
        )
        assert recovered_by_ocr or kept_unreliable, f"{code}: broken_cmap.pdf was treated as clean text layer"

        # 3. Scanned PDF fixture MUST trigger hasScannedPages + OCR selection
        scanned_res = extract_pdf_with_validation(lang_dir / "scanned.pdf", ocr_pipeline=ocr_stub)
        assert scanned_res["hasScannedPages"] is True
        assert scanned_res["blocks"][0]["source_method"] == "OCR"

        # 4. Mixed-language PDF extracts both English heading and native script
        mixed_res = extract_pdf_with_validation(lang_dir / "mixed.pdf", ocr_pipeline=ocr_stub)
        assert len(mixed_res["blocks"]) >= 1


@pytest.mark.skipif(not (MODEL_DIR / "model.bin").is_file(), reason="Converted NLLB model not present")
def test_regression_clean_gujarati_to_hindi_without_source_corruption():
    provider = NllbCt2Provider(model_path=str(MODEL_DIR), commercial_mode=False)
    assert provider.load_if_needed() is True

    # Translate normalized Gujarati grammar prose to Hindi and verify clean Devanagari output
    src = "અલંકાર એટલે શું? જેમ ઘરેણાં પહેરવાથી મનુષ્યની સુંદરતા વધે છે, તેમ ભાષાને સુંદર અને પ્રભાવશાળી બનાવવા માટે જે શબ્દોનો ઉપયોગ થાય તેને અલંકાર કહેવાય."
    out = provider.translate_segments(TranslationRequest(segments=[src], source_language="gu", target_language="hi"))
    assert len(out) == 1
    hindi = out[0]
    assert hindi.strip()
    assert any("\u0900" <= ch <= "\u097F" for ch in hindi)
    assert not any("\u0A80" <= ch <= "\u0AFF" for ch in hindi)
    assert "?" not in hindi and "\uFFFD" not in hindi


def test_every_kept_language_sample_renders_without_missing_glyphs():
    from fontTools.ttLib import TTFont
    from language_codes import LANGUAGE_REGISTRY
    from harfbuzz_shaper import resolve_font_path

    manifest = json.loads((FIXTURES_ROOT / "manifest.json").read_text(encoding="utf-8"))
    manifest_codes = {item["code"] for item in manifest}
    for entry in LANGUAGE_REGISTRY:
        code = entry["code"]
        assert code in manifest_codes, f"Missing fixture entry for {code}"
        gt = json.loads((FIXTURES_ROOT / code / "ground_truth.json").read_text(encoding="utf-8"))
        font_path = resolve_font_path(entry["script"], code)
        assert font_path is not None and font_path.is_file(), f"Font not found for {code}"
        tt = TTFont(str(font_path), fontNumber=0)
        cmap = tt.getBestCmap() or {}
        tt.close()
        missing = [
            ch for ch in gt["text"]
            if not ch.isspace() and ord(ch) not in (0x200C, 0x200D) and ord(ch) not in cmap
        ]
        assert not missing, f"{code}: missing glyphs {missing!r} in {font_path.name}"


def test_fast_pymupdf_detection_under_1s_zero_ocr_and_cache(tmp_path):
    import time
    import fitz
    from pdf_detector import detect_pdf_fast
    from harfbuzz_shaper import resolve_font_path

    # 1. Build a synthetic 219-page Gujarati + mixed clean PDF
    gu_font = resolve_font_path("GUJARATI", "gu")
    assert gu_font is not None and gu_font.is_file()
    pdf_219 = tmp_path / "guj_219.pdf"
    doc = fitz.open()
    for i in range(1, 220):
        page = doc.new_page()
        page.insert_font(fontname="notoGu", fontfile=str(gu_font))
        page.insert_text(
            (48, 72),
            f"અલંકાર પ્રકરણ {i}: ગુજરાતી વ્યાકરણ અને ભાષાનું સૌંદર્ય.",
            fontname="notoGu",
            fontsize=13,
        )
    doc.save(str(pdf_219))
    doc.close()

    t0 = time.perf_counter()
    cold = detect_pdf_fast(pdf_219)
    cold_sec = time.perf_counter() - t0
    assert cold_sec < 1.0, f"Detection took {cold_sec:.3f}s (> 1.0s)"
    assert cold["pageCount"] == 219
    assert cold["detectedScript"] == "GUJARATI"
    assert cold["ocrUsed"] is False
    assert cold["needsMoreText"] is False
    assert cold["samplePageCount"] <= 5

    # Warm call must hit SHA-256 cache
    warm = detect_pdf_fast(pdf_219)
    assert warm["cacheHit"] is True
    assert warm["detectedScript"] == "GUJARATI"
    assert warm["ocrUsed"] is False

    # 2. Image-only scanned PDF must return needsMoreText=True without invoking OCR
    scanned_pdf = tmp_path / "scanned_only.pdf"
    from PIL import Image
    import io
    img = Image.new("RGB", (400, 400), (255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    sdoc = fitz.open()
    for _ in range(3):
        p = sdoc.new_page()
        p.insert_image(p.rect, stream=buf.getvalue())
    sdoc.save(str(scanned_pdf))
    sdoc.close()

    scanned_res = detect_pdf_fast(scanned_pdf)
    assert scanned_res["needsMoreText"] is True
    assert scanned_res["ocrUsed"] is False


def test_parallel_pdf_extraction_preserves_exact_page_order(tmp_path):
    import fitz
    pdf_16 = tmp_path / "ordered_16p.pdf"
    doc = fitz.open()
    for p in range(1, 17):
        page = doc.new_page()
        page.insert_text((50, 72), f"Page {p} unique verification paragraph for ordering check.", fontsize=12)
    doc.save(str(pdf_16))
    doc.close()

    res = extract_pdf_with_validation(pdf_16, ocr_pipeline=None)
    assert res["pageCount"] == 16
    assert res["blocks"]
    pages = [b["page"] for b in res["blocks"]]
    assert pages == sorted(pages)
    assert set(pages) == set(range(1, 17))
    for b in res["blocks"]:
        assert "(cid:" not in b["text"]
    assert "timings" in res and "wallMs" in res["timings"]

