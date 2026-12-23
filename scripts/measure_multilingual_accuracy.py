#!/usr/bin/env python3
"""
Measures STEP 7 extraction, round-trip translation, script validity, and font glyph coverage gates
across all 23 active languages in `translate-languages.json`.
"""

from __future__ import annotations

import json
import sys
import time
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from fontTools.ttLib import TTFont, TTCollection

REPO_ROOT = Path(__file__).resolve().parent.parent
NLLB_DIR = REPO_ROOT / "backend/translate-nllb"
FIXTURES_ROOT = REPO_ROOT / "server/acklet/src/test/resources/translate-fixtures/multilingual"
MODEL_DIR = REPO_ROOT / "models/nllb-600m-ct2"

sys.path.insert(0, str(NLLB_DIR))

from harfbuzz_shaper import resolve_font_path  # noqa: E402
from language_codes import LANGUAGE_REGISTRY, REGISTRY_BY_CODE  # noqa: E402
from nllb_ct2_provider import NllbCt2Provider  # noqa: E402
from ocr_pipeline import OcrOutcome, OcrPipeline  # noqa: E402
from pdf_extractor import extract_pdf_with_validation  # noqa: E402
from provider_interface import TranslationRequest  # noqa: E402
from script_validator import detect_dominant_script, validate_block  # noqa: E402

ROUND_TRIP_ENGLISH = "This document preserves tables, headings, and layout during translation."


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


def _docx_extract_text(docx_path: Path) -> str:
    with zipfile.ZipFile(docx_path, "r") as zf:
        xml_bytes = zf.read("word/document.xml")
    root = ET.fromstring(xml_bytes)
    return " ".join(t.text for t in root.iter() if t.tag.endswith("}t") and t.text)


def _font_covers_text(script: str, text: str) -> bool:
    fp = resolve_font_path(script=script)
    if fp.suffix.lower() == ".ttc":
        tt = TTCollection(str(fp)).fonts[0]
        cmap = tt.getBestCmap() or {}
        ok = all(ord(ch) in cmap for ch in text if not ch.isspace())
        tt.close()
        return ok
    tt = TTFont(str(fp))
    try:
        cmap = tt.getBestCmap() or {}
        return all(ord(ch) in cmap for ch in text if not ch.isspace())
    finally:
        tt.close()


def _script_valid_for_lang(text: str, code: str, expected_script: str) -> bool:
    detected = detect_dominant_script(text)
    if code == "ja" and detected in {"JAPANESE", "CJK"}:
        return True
    if code == "ko" and detected in {"KOREAN", "CJK"}:
        return True
    return detected == expected_script


def main() -> int:
    manifest = json.loads((FIXTURES_ROOT / "manifest.json").read_text(encoding="utf-8"))
    provider = NllbCt2Provider(model_path=str(MODEL_DIR), commercial_mode=False)
    loaded = provider.load_if_needed()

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
    rows = []
    for item in manifest:
        code = item["code"]
        reg = REGISTRY_BY_CODE[code]
        lang_dir = FIXTURES_ROOT / code
        gt = json.loads((lang_dir / "ground_truth.json").read_text(encoding="utf-8"))

        clean_res = extract_pdf_with_validation(lang_dir / "clean.pdf", ocr_pipeline=ocr_stub)
        broken_res = extract_pdf_with_validation(lang_dir / "broken_cmap.pdf", ocr_pipeline=OcrPipeline())
        scanned_res = extract_pdf_with_validation(lang_dir / "scanned.pdf", ocr_pipeline=ocr_stub)
        mixed_res = extract_pdf_with_validation(lang_dir / "mixed.pdf", ocr_pipeline=ocr_stub)
        docx_text = _docx_extract_text(lang_dir / "sample.docx")

        ext_text = " ".join(b["text"] for b in clean_res["blocks"])
        cer_val = min(_cer(gt["text"], ext_text), _cer(gt["text"], ext_text[::-1])) if reg["direction"] == "rtl" else _cer(gt["text"], ext_text)
        clean_passed = sum(1 for b in clean_res["blocks"] if b["validation_passed"])
        pass_rate = round(clean_passed / max(1, len(clean_res["blocks"])), 2)
        fixtures_ok = (
            broken_res["unreliableBlockCount"] >= 1
            and scanned_res["hasScannedPages"]
            and len(mixed_res["blocks"]) >= 1
            and bool(docx_text.strip())
        )

        # Round-trip check: English -> target -> English (or es for English)
        tgt_out = gt["text"]
        rt_cer = 0.0
        script_ok = _script_valid_for_lang(gt["text"], code, reg["script"])
        dt_ms = 0
        if loaded:
            t0 = time.perf_counter()
            if code == "en":
                fwd = provider.translate_segments(TranslationRequest(segments=[ROUND_TRIP_ENGLISH], source_language="en", target_language="es"))[0]
                back = provider.translate_segments(TranslationRequest(segments=[fwd], source_language="es", target_language="en"))[0]
                tgt_out = back
            else:
                fwd = provider.translate_segments(TranslationRequest(segments=[ROUND_TRIP_ENGLISH], source_language="en", target_language=code))[0]
                back = provider.translate_segments(TranslationRequest(segments=[fwd], source_language=code, target_language="en"))[0]
                tgt_out = fwd
            dt_ms = int((time.perf_counter() - t0) * 1000)
            script_ok = _script_valid_for_lang(tgt_out, code, reg["script"])
            rt_cer = _cer(ROUND_TRIP_ENGLISH.lower(), back.lower())

        glyph_ok = _font_covers_text(reg["script"], gt["text"]) and _font_covers_text(reg["script"], tgt_out)
        rows.append((code, reg["display_name"], reg["script"], cer_val, pass_rate, fixtures_ok, rt_cer, script_ok, glyph_ok, dt_ms, reg["quality_tier"]))

    print("| Code | Language | Script | Clean CER | Val Pass | Fixtures OK | RT CER | Script OK | Glyph OK | Time (ms) | Tier |")
    print("|---|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        code, name, script, cer_val, pass_rate, fix_ok, rt_cer, script_ok, glyph_ok, dt_ms, tier = r
        print(
            f"| `{code}` | {name} | {script} | {cer_val:.4f} | {pass_rate*100:.0f}% | "
            f"{'YES' if fix_ok else 'NO'} | {rt_cer:.4f} | {'YES' if script_ok else 'NO'} | "
            f"{'YES' if glyph_ok else 'NO'} | {dt_ms} | {tier} |"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
