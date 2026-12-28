#!/usr/bin/env python3
"""
Lightweight loopback HTTP server keeping NllbCt2Provider loaded once across translation jobs.
Zero external web framework dependencies (uses Python stdlib ThreadingHTTPServer).
Never logs document or translation text.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Optional

from harfbuzz_shaper import shape_batch
from nllb_ct2_provider import NllbCt2Provider
from ocr_pipeline import OcrPipeline
from pdf_detector import detect_pdf_fast
from pdf_extractor import extract_pdf_with_validation
from perf_log import cpu_ms, log_file, log_text, rss_mb
from provider_interface import TranslationProviderError, TranslationRequest
from script_validator import validate_block
from text_normalizer import normalize_text

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s - %(message)s",
)
logger = logging.getLogger("acklet.translate.nllb.server")


DEFAULT_TIMEOUT_SECONDS = int(os.environ.get("TRANSLATE_TIMEOUT_SECONDS", "1800"))
MAX_PDF_PAGES = int(os.environ.get("MAX_PDF_PAGES", "50"))


def create_handler(provider: NllbCt2Provider, ocr_pipeline: Optional[OcrPipeline] = None):
    ocr_pipeline = ocr_pipeline or OcrPipeline()
    class NllbRequestHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:
            # Suppress default stderr HTTP logging to avoid leaking query metadata
            return

        def _send_json(self, status_code: int, payload: Dict[str, Any]) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            if self.path == "/health":
                health = provider.health()
                health["ocr"] = ocr_pipeline.health()
                status = 200 if health.get("ready") else 503
                self._send_json(status, health)
                return
            self._send_json(404, {"error": "NOT_FOUND"})

        def do_POST(self) -> None:
            if self.path == "/detect-pdf":
                try:
                    content_length = int(self.headers.get("Content-Length", "0"))
                    data = json.loads(self.rfile.read(content_length).decode("utf-8"))
                    pdf_path = data.get("pdfPath") or ""
                    file_sha = data.get("fileSha256")
                    result = detect_pdf_fast(pdf_path, file_sha256=file_sha)
                    if result.get("pageCount", 0) > MAX_PDF_PAGES:
                        self._send_json(
                            400,
                            {
                                "code": "PDF_PAGE_LIMIT_EXCEEDED",
                                "message": f"This PDF has {result['pageCount']} pages. The maximum is {MAX_PDF_PAGES} pages.",
                            },
                        )
                        return
                    self._send_json(200, result)
                except Exception as exc:
                    logger.error("Fast PDF detection failed: %s", exc)
                    self._send_json(500, {"code": "PDF_DETECT_FAILED", "message": str(exc)})
                return

            if self.path == "/extract-pdf":
                try:
                    content_length = int(self.headers.get("Content-Length", "0"))
                    data = json.loads(self.rfile.read(content_length).decode("utf-8"))
                    pdf_path = data.get("pdfPath") or ""
                    pdfbox_pages = data.get("pdfboxPageTexts")
                    approved_cloud = bool(data.get("userApprovedCloudOcr", False))
                    expected_script = data.get("expectedScript")
                    sample_max_pages = data.get("sampleMaxPages")
                    if sample_max_pages is not None:
                        sample_max_pages = int(sample_max_pages)
                    start_page = data.get("startPage")
                    end_page = data.get("endPage")
                    if start_page is not None:
                        start_page = int(start_page)
                    if end_page is not None:
                        end_page = int(end_page)
                    t_ext0 = time.monotonic()
                    c_ext0 = cpu_ms()
                    log_file("PY_EXTRACT_PDF", "START", file_ext="pdf", startPage=start_page, endPage=end_page)
                    result = extract_pdf_with_validation(
                        pdf_path,
                        ocr_pipeline=None,
                        pdfbox_page_texts=pdfbox_pages or None,
                        user_approved_cloud_ocr=approved_cloud,
                        expected_script=expected_script,
                        sample_max_pages=sample_max_pages,
                        start_page=start_page,
                        end_page=end_page,
                        max_pages=MAX_PDF_PAGES,
                    )
                    log_file(
                        "PY_EXTRACT_PDF",
                        "END",
                        file_ext="pdf",
                        durationMs=int((time.monotonic() - t_ext0) * 1000),
                        cpuMs=cpu_ms() - c_ext0,
                        rssMb=rss_mb(),
                        pages=result.get("pageCount"),
                        blocks=len(result.get("blocks") or []),
                        ocrUsed=bool(result.get("ocrUsed")),
                    )
                    if result.get("pageLimitExceeded"):
                        self._send_json(
                            400,
                            {
                                "code": "PDF_PAGE_LIMIT_EXCEEDED",
                                "message": f"This PDF has {result['pageCount']} pages. The maximum is {MAX_PDF_PAGES} pages.",
                            },
                        )
                        return
                    self._send_json(200, result)
                except Exception as exc:
                    logger.error("PDF extraction failed: %s", exc)
                    self._send_json(500, {"code": "PDF_EXTRACT_FAILED", "message": str(exc)})
                return

            if self.path == "/validate-blocks":
                try:
                    content_length = int(self.headers.get("Content-Length", "0"))
                    data = json.loads(self.rfile.read(content_length).decode("utf-8"))
                    texts = data.get("segments") or []
                    results = []
                    for t in texts:
                        norm = normalize_text(t or "")
                        val = validate_block(norm)
                        results.append({
                            "normalized": norm,
                            "valid": val.valid,
                            "confidence": val.confidence,
                            "script": val.script,
                            "issues": val.issues,
                            "needsOcr": val.needs_ocr,
                        })
                    self._send_json(200, {"blocks": results})
                except Exception as exc:
                    self._send_json(500, {"code": "VALIDATION_FAILED", "message": str(exc)})
                return

            if self.path == "/shape-text":
                try:
                    content_length = int(self.headers.get("Content-Length", "0"))
                    data = json.loads(self.rfile.read(content_length).decode("utf-8"))
                    items = data.get("items") or []
                    self._send_json(200, {"runs": shape_batch(items)})
                except Exception as exc:
                    self._send_json(500, {"code": "SHAPE_FAILED", "message": str(exc)})
                return

            if self.path != "/translate":
                self._send_json(404, {"error": "NOT_FOUND"})
                return

            try:
                content_length = int(self.headers.get("Content-Length", "0"))
                raw_body = self.rfile.read(content_length)
                data = json.loads(raw_body.decode("utf-8"))
            except Exception:
                self._send_json(400, {"code": "INVALID_JSON", "message": "Invalid JSON request body."})
                return

            t0 = time.monotonic()
            try:
                req = TranslationRequest(
                    segments=data.get("segments") or [],
                    source_language=data.get("sourceLanguage") or "en",
                    target_language=data.get("targetLanguage") or "es",
                    glossary=data.get("glossary") or {},
                    max_segment_tokens=int(data.get("maxSegmentTokens") or provider.max_segment_tokens),
                    batch_size=int(data.get("batchSize") or provider.batch_size),
                    beam_size=int(data["beamSize"]) if data.get("beamSize") is not None else provider.beam_size,
                    max_new_tokens_mult=float(data["maxNewTokensMult"]) if data.get("maxNewTokensMult") is not None else provider.max_new_tokens_mult,
                    timeout_seconds=int(data.get("timeoutSeconds") or DEFAULT_TIMEOUT_SECONDS),
                )
                translations = provider.translate_segments(req)
                elapsed_ms = int((time.monotonic() - t0) * 1000)
                log_text(
                    "HTTP_TRANSLATE",
                    "END",
                    lang_pair=f"{req.source_language}->{req.target_language}",
                    durationMs=elapsed_ms,
                    rssMb=rss_mb(),
                    segments=len(translations),
                )
                self._send_json(200, {
                    "translations": translations,
                    "segmentCount": len(translations),
                    "durationMs": elapsed_ms,
                })
            except TranslationProviderError as pex:
                http_code = 403 if pex.code == "NLLB_LICENSE_BLOCKED" else (504 if pex.code == "TIMEOUT" else 503)
                self._send_json(http_code, {"code": pex.code, "message": pex.message})
            except ValueError as vex:
                self._send_json(400, {"code": "INVALID_LANGUAGE", "message": str(vex)})
            except Exception as exc:
                logger.error("Unexpected translation error: %s", exc)
                self._send_json(500, {"code": "TRANSLATION_FAILED", "message": str(exc)})

    return NllbRequestHandler


def main() -> int:
    parser = argparse.ArgumentParser(description="Acklet NLLB-200 CTranslate2 CPU worker server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("NLLB_WORKER_PORT", "8091")))
    parser.add_argument("--preload", action="store_true", default=True)
    args = parser.parse_args()

    # Run translation worker at lower OS priority so API and browser remain responsive
    try:
        if hasattr(os, "nice"):
            os.nice(10)
    except Exception:
        pass

    provider = NllbCt2Provider()
    ocr_pipeline = OcrPipeline()
    if args.preload:
        provider.load_if_needed()

    server = ThreadingHTTPServer((args.host, args.port), create_handler(provider, ocr_pipeline))
    actual_port = server.server_address[1]
    print(f"READY port={actual_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
