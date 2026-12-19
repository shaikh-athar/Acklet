import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pdf_extractor import (  # noqa: E402
    _measure_block_ink_bounds_300dpi,
    extract_pdf_with_validation,
)


def _write_card_and_diagram_pdf(path: Path) -> None:
    """Builds a minimal PDF with a mint filled card containing text, a right column, and a vector diagram region."""
    stream_lines = [
        # Mint card at PDF y=[420..500] (top=[100..180] in 600pt height), x=[40..280]
        "0.8745 0.9255 0.9137 rg",
        "40 420 240 80 re f",
        # Card text & right-column text (small gap horizontally across card edge)
        "0 0 0 rg",
        "BT /F1 12 Tf 52 465 Td (Card left block) Tj ET",
        "BT /F1 12 Tf 295 465 Td (Right column block) Tj ET",
        # Vector diagram region at PDF y=[100..300] (top=[300..500]), x=[60..280] with 16 strokes
        "0.1 0.2 0.3 RG 1.5 w",
    ]
    for i in range(16):
        x = 70 + (i % 4) * 50
        y = 120 + (i // 4) * 40
        stream_lines.append(f"{x} {y} m {x + 35} {y + 24} l S")
    content = "\n".join(stream_lines).encode("ascii")

    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 600 600] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n",
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        f"5 0 obj << /Length {len(content)} >>\nstream\n".encode("ascii") + content + b"\nendstream\nendobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    path.write_bytes(bytes(pdf))


def test_ink_bounds_capture_detached_above_and_below_marks():
    # 600x400 PDF points at 300 DPI => 2500x1666 px (scale = 300 / 72 = 4.1667)
    pw, ph = 600.0, 400.0
    scale = 300.0 / 72.0
    img = Image.new("RGB", (int(pw * scale), int(ph * scale)), (255, 255, 255))
    draw = ImageDraw.Draw(img)

    # Simulate base glyph box in [100, 120, 220, 144], plus detached anusvara above at top=108..112
    # and detached below-base vowel mark at bottom=147..151 (pdfplumber bbox misses both).
    draw.rectangle(
        [int(102 * scale), int(121 * scale), int(218 * scale), int(143 * scale)],
        fill=(15, 23, 42),
    )
    draw.ellipse(
        [int(155 * scale), int(108 * scale), int(162 * scale), int(113 * scale)],
        fill=(15, 23, 42),
    )
    draw.rectangle(
        [int(150 * scale), int(146 * scale), int(164 * scale), int(151 * scale)],
        fill=(15, 23, 42),
    )

    blk = {
        "x0": 100.0,
        "top": 120.0,
        "x1": 220.0,
        "bottom": 144.0,
        "font_size": 18.0,
    }
    ctr = {"bbox": [60.0, 90.0, 320.0, 200.0]}
    ink = _measure_block_ink_bounds_300dpi(img, blk, [blk], ctr, pw, ph)

    assert ink[1] <= 107.0, f"Expected upper vowel/anusvara mark inside ink_bbox top, got {ink}"
    assert ink[3] >= 150.0, f"Expected lower virama/matra mark inside ink_bbox bottom, got {ink}"
    assert ink[0] >= ctr["bbox"][0] + 1.0
    assert ink[2] <= ctr["bbox"][2] - 1.0


def test_container_separation_and_vector_diagram_detection(tmp_path: Path):
    pdf_path = tmp_path / "card_and_diagram.pdf"
    _write_card_and_diagram_pdf(pdf_path)

    res = extract_pdf_with_validation(pdf_path)
    blocks = res["blocks"]
    assert len(blocks) >= 2, f"Card left block and right column must not merge across card boundary: {blocks}"

    card_blk = next(b for b in blocks if "Card left" in b["text"])
    right_blk = next(b for b in blocks if "Right column" in b["text"])
    assert card_blk["container_bbox"], "Card block must be assigned an enclosing container"
    assert card_blk["container_fill_rgb"] == [223, 236, 233] or (
        card_blk["container_fill_rgb"][1] > card_blk["container_fill_rgb"][0]
    )
    assert card_blk["ink_bbox"][2] <= card_blk["container_bbox"][2] - 1.0 + 0.05
    assert card_blk["bbox"][2] < right_blk["bbox"][0]

    diags = res["vectorDiagramRegions"]
    assert any("not translated (vector text)" in d["message"] for d in diags), (
        f"Expected vector diagram warning, got {diags}"
    )


def test_alankar_golden_ink_containers_and_shlesh_diagram_if_present():
    alankar = Path(
        "/Users/ayaz/.gemini/antigravity/brain/e8e9566f-d7a9-4c38-88a4-6095f280ef6b/scratch/alankar.pdf"
    )
    if not alankar.exists():
        return

    res = extract_pdf_with_validation(alankar)
    blocks = res["blocks"]

    # Page 1 title ink_bbox must capture vowel/anusvara marks above pdfplumber top (~67.8)
    p1_title = next(b for b in blocks if b["page"] == 1 and "અલંકારના" in b["text"])
    assert p1_title["ink_bbox"][1] < p1_title["bbox"][1] - 10.0

    # Page 4 mint card block must NOT merge with right-column વર્ણાનુપ્રાસ and must carry container bounds
    p4_sentence = next(b for b in blocks if b["page"] == 4 and "શબ્દાલંકારમાં" in b["text"])
    assert "વર્ણાન" not in p4_sentence["text"]
    assert p4_sentence["container_bbox"], "Page 4 card block must have container_bbox"
    assert p4_sentence["container_bbox"][2] < 470.0
    assert p4_sentence["ink_bbox"][0] >= p4_sentence["container_bbox"][0] + 0.9

    # Page 7 Shlesh diagram must either extract labels via OCR or emit vector text warning
    p7_diags = [d for d in res["vectorDiagramRegions"] if d["page"] == 7]
    p7_ocr_diag = [b for b in blocks if b["page"] == 7 and "VECTOR_DIAGRAM_OCR" in b.get("validation_issues", [])]
    assert (p7_diags and p7_diags[0]["message"] == "not translated (vector text)") or len(p7_ocr_diag) >= 1


def _write_multipage_text_pdf(path: Path, page_count: int) -> None:
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"",
        b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    kids = []
    next_id = 4
    for p in range(1, page_count + 1):
        stream = f"BT /F1 11 Tf 50 740 Td (Page {p} clean text segment.) Tj ET".encode("ascii")
        pid = next_id
        sid = next_id + 1
        next_id += 2
        kids.append(f"{pid} 0 R")
        objects.append(
            f"{pid} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {sid} 0 R >> endobj\n".encode("ascii")
        )
        objects.append(
            f"{sid} 0 obj << /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"\nendstream\nendobj\n"
        )
    objects[1] = f"2 0 obj << /Type /Pages /Kids [{' '.join(kids)}] /Count {page_count} >> endobj\n".encode("ascii")

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    path.write_bytes(bytes(pdf))


def test_500_page_accepted_501_page_rejected_and_single_page_failure_isolated(tmp_path: Path, monkeypatch):
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from nllb_ct2_provider import NllbCt2Provider
    from nllb_worker_server import create_handler
    from script_validator import validate_block

    # 1. CID fallback glyphs flagged reliably
    cid_val = validate_block("Machine Translated by Google (cid:1268)(cid:1310)")
    assert not cid_val.valid and cid_val.needs_ocr
    assert any(i.startswith("UNMAPPED_CID_GLYPHS") for i in cid_val.issues)

    # 2. 500-page PDF accepted; 501-page PDF rejected with exact STEP 2 message via /extract-pdf
    p500 = tmp_path / "p500.pdf"
    p501 = tmp_path / "p501.pdf"
    _write_multipage_text_pdf(p500, 500)
    _write_multipage_text_pdf(p501, 501)

    res500 = extract_pdf_with_validation(p500, batch_pages=25)
    assert res500["pageCount"] == 500
    assert len(res500["blocks"]) == 500
    assert res500["failedPages"] == []

    server = ThreadingHTTPServer(("127.0.0.1", 0), create_handler(NllbCt2Provider(model_path="/nonexistent")))
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/extract-pdf",
            data=json.dumps({"pdfPath": str(p501)}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        raised = None
        try:
            urllib.request.urlopen(req, timeout=10)
        except urllib.error.HTTPError as err:
            raised = json.loads(err.read().decode("utf-8"))
            assert err.code == 400
        assert raised is not None
        assert raised["message"] == "This PDF has 501 pages. The maximum is 500 pages."
    finally:
        server.shutdown()
        server.server_close()

    # 3. Per-page failure isolation keeps remaining pages running and records failedPages
    p3 = tmp_path / "p3.pdf"
    _write_multipage_text_pdf(p3, 3)
    import pdf_extractor

    orig_group = pdf_extractor._group_words_into_blocks
    calls = {"n": 0}

    def flaky_group(words, containers=None):
        calls["n"] += 1
        if calls["n"] == 2:
            raise RuntimeError("Simulated page 2 failure")
        return orig_group(words, containers)

    monkeypatch.setattr(pdf_extractor, "_group_words_into_blocks", flaky_group)
    res_iso = extract_pdf_with_validation(p3, batch_pages=1)
    assert res_iso["failedPages"] == [2]
    assert any(b["page"] == 1 and "Page 1" in b["text"] for b in res_iso["blocks"])
    # Never emit fake '[Page 2: ...]' placeholder text into blocks; record failure in pageResults instead
    assert not any(b["text"].startswith("[Page ") for b in res_iso["blocks"])
    assert any(pr["pageNumber"] == 2 and pr["status"] == "FAILED" and "Page extraction error" in pr["reason"] for pr in res_iso["pageResults"])
    assert any(b["page"] == 3 and "Page 3" in b["text"] for b in res_iso["blocks"])


def test_quality_gate_cid_placeholder_and_ocr_retry_chain(tmp_path: Path):
    from script_validator import BlockValidationResult, classify_page_quality, validate_block
    from text_normalizer import normalize_text
    from ocr_pipeline import OcrOutcome, OcrPipeline

    # 1. Quality gate rejects (cid:N), placeholder strings, and wrong script
    cls_cid, _, _ = classify_page_quality("અલંકાર (cid:1247)(cid:1285) છે.")
    assert cls_cid == "unusable"
    cls_ph, _, _ = classify_page_quality("[Page 2: skipped]")
    assert cls_ph == "unusable"
    cls_sentence_q, _, _ = classify_page_quality("શું થાય છે?આપણે જોઈએ.", expected_script="GUJARATI")
    assert cls_sentence_q == "clean"
    assert normalize_text("આવૃત્િત કેન્દ્િરત") == "આવૃત્તિ કેન્દ્રિત"

    # 2. OCR retry chain: 300 DPI fails validation, 400 DPI succeeds
    p_scan = tmp_path / "scanned_retry.pdf"
    # Reuse blank single-page PDF + non-white image box or minimal PDF page
    _write_multipage_text_pdf(p_scan, 1)

    class RetryOcrPipeline(OcrPipeline):
        def recognize_with_retries(self, render_at_dpi, detected_script="LATIN", user_approved_cloud_ocr=False, dpis=(300, 400)):
            attempts = [
                {"engine": "mock_a", "dpi": 300, "available": True, "valid": False, "confidence": 0.25, "issues": ["EMPTY"]},
                {"engine": "mock_b", "dpi": 400, "available": True, "valid": True, "confidence": 0.91, "issues": []},
            ]
            out = OcrOutcome(
                text="Recovered on higher DPI retry.",
                confidence=0.91,
                engine="mock_b",
                language_set="eng",
                available=True,
                validation=validate_block("Recovered on higher DPI retry."),
            )
            return out, attempts

    # Inject (cid:99) text layer by testing recognize_with_retries directly on OcrPipeline subclass
    called_dpis = []

    class RealRetryPipeline(OcrPipeline):
        def is_surya_available(self): return False
        def is_tesseract_available(self): return False
        def is_apple_vision_available(self, script_key=None): return True
        def recognize_image(self, image, detected_script="LATIN", user_approved_cloud_ocr=False):
            dpi = image.info.get("dpi_tag", 300)
            called_dpis.append(dpi)
            if dpi == 300:
                return OcrOutcome(text="\ufffd\ufffd bad", confidence=0.2, engine="apple_vision", language_set="en-US", available=True, validation=validate_block("\ufffd\ufffd bad"))
            return OcrOutcome(text="Clean 400 DPI English output.", confidence=0.93, engine="apple_vision", language_set="en-US", available=True, validation=validate_block("Clean 400 DPI English output."))

    def fake_render(dpi=300):
        im = Image.new("RGB", (200, 100), (255, 255, 255))
        im.info["dpi_tag"] = dpi
        return im

    best, att = RealRetryPipeline().recognize_with_retries(fake_render, detected_script="LATIN", dpis=(300, 400))
    assert called_dpis == [300, 400]
    assert len(att) == 2
    assert best.validation.valid is True
    assert "Clean 400 DPI" in best.text
