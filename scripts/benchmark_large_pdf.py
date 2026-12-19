#!/usr/bin/env python3
"""
Benchmarks PDF extraction + NLLB-200 CPU translation + Mode A/B file throughput on:
1. 219-page real sample PDF ("Rich Dad Poor Dad By Sabsastaa (1).pdf")
2. 500-page synthetic text PDF
3. 500-page scanned (image-only) PDF (measured separately for 300 DPI raster + OCR gate)

Reports wall-clock time, peak RSS memory (MB), and pages per minute.
Never logs document or translated text.
"""

from __future__ import annotations

import os
import resource
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List

REPO_ROOT = Path(__file__).resolve().parent.parent
NLLB_DIR = REPO_ROOT / "backend" / "translate-nllb"
sys.path.insert(0, str(NLLB_DIR))

from PIL import Image, ImageDraw  # noqa: E402
import pypdfium2 as pdfium  # noqa: E402

from nllb_ct2_provider import NllbCt2Provider  # noqa: E402
from ocr_pipeline import OcrPipeline  # noqa: E402
from pdf_extractor import extract_pdf_with_validation  # noqa: E402
from provider_interface import TranslationRequest  # noqa: E402


RICH_DAD_PATH = Path("/Users/ayaz/Downloads/Rich Dad Poor Dad By Sabsastaa (1).pdf")


def build_text_pdf(dest: Path, page_count: int) -> None:
    doc = pdfium.PdfDocument.new()
    # Build minimal fast PDF using stdlib bytes (compact & standard)
    doc.close()
    content_tpl = (
        "BT /F1 11 Tf 48 760 Td (Chapter %d: Financial literacy builds lasting assets over time.) Tj "
        "0 -18 Td (Consistent cash flow compounds independently of salary growth.) Tj ET"
    )
    objects: List[bytes] = [b""]  # 1-indexed
    # 1: Catalog, 2: Pages, 3: Font
    kids_refs: List[str] = []
    objects.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
    objects.append(b"")  # placeholder for 2: Pages
    objects.append(b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n")

    next_id = 4
    for p in range(1, page_count + 1):
        stream = (content_tpl % p).encode("ascii")
        page_id = next_id
        stream_id = next_id + 1
        next_id += 2
        kids_refs.append(f"{page_id} 0 R")
        objects.append(
            f"{page_id} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {stream_id} 0 R >> endobj\n".encode("ascii")
        )
        objects.append(
            f"{stream_id} 0 obj << /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"\nendstream\nendobj\n"
        )

    objects[2] = f"2 0 obj << /Type /Pages /Kids [{' '.join(kids_refs)}] /Count {page_count} >> endobj\n".encode("ascii")

    pdf = bytearray(b"%PDF-1.4\n")
    offsets: List[int] = [0]
    for obj in objects[1:]:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(f"trailer << /Size {len(objects)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    dest.write_bytes(bytes(pdf))


def build_scanned_pdf(dest: Path, page_count: int) -> None:
    """Builds an image-only PDF with zero text operators to benchmark scanned-page 300 DPI + OCR path."""
    img = Image.new("RGB", (600, 800), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.text((40, 40), "Scanned Sample Document Page", fill=(10, 10, 10))
    d.rectangle([40, 80, 560, 110], outline=(30, 30, 30))

    raw_rgb = img.tobytes()
    img.close()
    # One shared Form/Image XObject referenced by all N pages to keep file under 25 MB cleanly
    objects: List[bytes] = [b""]
    kids_refs: List[str] = []
    objects.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
    objects.append(b"")  # placeholder for 2: Pages
    objects.append(
        f"3 0 obj << /Type /XObject /Subtype /Image /Width 600 /Height 800 "
        f"/ColorSpace /DeviceRGB /BitsPerComponent 8 /Length {len(raw_rgb)} >>\nstream\n".encode("ascii")
        + raw_rgb
        + b"\nendstream\nendobj\n"
    )
    stream = b"q 595 0 0 842 0 0 cm /Im0 Do Q"
    objects.append(
        f"4 0 obj << /Length {len(stream)} >>\nstream\n".encode("ascii") + stream + b"\nendstream\nendobj\n"
    )
    next_id = 5
    for _ in range(page_count):
        page_id = next_id
        next_id += 1
        kids_refs.append(f"{page_id} 0 R")
        objects.append(
            f"{page_id} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /XObject << /Im0 3 0 R >> >> /Contents 4 0 R >> endobj\n".encode("ascii")
        )
    objects[2] = f"2 0 obj << /Type /Pages /Kids [{' '.join(kids_refs)}] /Count {page_count} >> endobj\n".encode("ascii")

    pdf = bytearray(b"%PDF-1.4\n")
    offsets: List[int] = [0]
    for obj in objects[1:]:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(f"trailer << /Size {len(objects)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    dest.write_bytes(bytes(pdf))


def peak_rss_mb() -> float:
    val = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(val / (1024 * 1024), 1) if sys.platform == "darwin" else round(val / 1024, 1)


def main() -> int:
    print("[bench] loading OCR pipeline & NLLB-200 CPU model...", flush=True)
    ocr = OcrPipeline()
    provider = NllbCt2Provider()
    nllb_ready = provider.load_if_needed()
    print(f"[bench] nllb_ready={nllb_ready}", flush=True)

    results: List[Dict[str, Any]] = []
    with tempfile.TemporaryDirectory(prefix="acklet-500p-bench-") as tmp:
        tmp_dir = Path(tmp)

        # 1. Real 219-page PDF
        if RICH_DAD_PATH.is_file():
            print("[bench 1/3] extracting 219-page Rich Dad Poor Dad PDF...", flush=True)
            t0 = time.monotonic()
            ext = extract_pdf_with_validation(RICH_DAD_PATH, ocr_pipeline=ocr, batch_pages=25)
            ext_sec = time.monotonic() - t0
            pages = ext["pageCount"]
            blocks = ext["blocks"]
            sample_segs = [b["text"] for b in blocks if b["text"] and "(cid:" not in b["text"]][:48]
            trans_sec = 0.0
            if nllb_ready and sample_segs:
                print(f"[bench 1/3] translating {len(sample_segs)} sample segments...", flush=True)
                t1 = time.monotonic()
                _ = provider.translate_segments(
                    TranslationRequest(segments=sample_segs, source_language="en", target_language="es", timeout_seconds=1800)
                )
                trans_sec = time.monotonic() - t1
            row1 = {
                "name": "Rich Dad Poor Dad (219p real PDF)",
                "type": "text + CID",
                "pages": pages,
                "size_mb": round(RICH_DAD_PATH.stat().st_size / (1024 * 1024), 2),
                "extract_sec": round(ext_sec, 2),
                "extract_ppm": round(pages / (ext_sec / 60.0), 1),
                "blocks": len(blocks),
                "sample_trans_segs": len(sample_segs),
                "sample_trans_sec": round(trans_sec, 2),
                "peak_rss_mb": peak_rss_mb(),
            }
            print("[bench 1/3] DONE:", row1, flush=True)
            results.append(row1)

        # 2. 500-page Text PDF (full extraction + full 500-page NLLB translation)
        print("[bench 2/3] building & extracting 500-page text PDF...", flush=True)
        p500_text = tmp_dir / "text-500.pdf"
        build_text_pdf(p500_text, 500)
        t0 = time.monotonic()
        ext500 = extract_pdf_with_validation(p500_text, ocr_pipeline=ocr, batch_pages=25)
        ext500_sec = time.monotonic() - t0
        segs500 = [b["text"] for b in ext500["blocks"]]
        trans500_sec = 0.0
        if nllb_ready and segs500:
            print(f"[bench 2/3] translating {len(segs500)} segments across 500 pages...", flush=True)
            t1 = time.monotonic()
            _ = provider.translate_segments(
                TranslationRequest(segments=segs500, source_language="en", target_language="es", timeout_seconds=1800)
            )
            trans500_sec = time.monotonic() - t1
        total500_sec = ext500_sec + trans500_sec
        row2 = {
            "name": "Synthetic 500p Text PDF (end-to-end extract + NLLB translate)",
            "type": "text",
            "pages": ext500["pageCount"],
            "size_mb": round(p500_text.stat().st_size / (1024 * 1024), 2),
            "extract_sec": round(ext500_sec, 2),
            "trans_sec": round(trans500_sec, 2),
            "total_sec": round(total500_sec, 2),
            "total_ppm": round(500.0 / (total500_sec / 60.0), 1),
            "blocks": len(segs500),
            "peak_rss_mb": peak_rss_mb(),
        }
        print("[bench 2/3] DONE:", row2, flush=True)
        results.append(row2)

        # 3. 500-page Scanned PDF (300 DPI rasterization + OCR gate separately measured)
        print("[bench 3/3] extracting 500-page scanned PDF (300 DPI raster + OCR gate)...", flush=True)
        p500_scan = tmp_dir / "scanned-500.pdf"
        build_scanned_pdf(p500_scan, 500)
        t0 = time.monotonic()
        ext_scan = extract_pdf_with_validation(p500_scan, ocr_pipeline=ocr, batch_pages=25)
        scan_sec = time.monotonic() - t0
        row3 = {
            "name": f"Synthetic 500p Scanned PDF (300 DPI raster + OCR gate; local_ocr={ocr.is_tesseract_available() or ocr.is_surya_available()})",
            "type": "scanned",
            "pages": ext_scan["pageCount"],
            "size_mb": round(p500_scan.stat().st_size / (1024 * 1024), 2),
            "extract_sec": round(scan_sec, 2),
            "total_ppm": round(500.0 / (scan_sec / 60.0), 1),
            "unreliable_blocks": ext_scan["unreliableBlockCount"],
            "peak_rss_mb": peak_rss_mb(),
        }
        print("[bench 3/3] DONE:", row3, flush=True)
        results.append(row3)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
