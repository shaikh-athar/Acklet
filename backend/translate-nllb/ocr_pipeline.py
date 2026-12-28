"""
OCR pipeline adapter for scanned PDFs and broken-font PDF blocks.

Priority order:
1. Surya OCR (local, when installed under Python 3.10+ runtime)
2. Tesseract CLI (local, dynamically selecting language packs from detected script)
3. Apple Vision OCR (local macOS VNRecognizeTextRequest via /usr/bin/swift, zero external API)
4. Cloud OCR (strictly disabled unless ENABLE_CLOUD_OCR=true AND user_approved_cloud_ocr=True)

Never logs extracted text or translations.
"""

from __future__ import annotations

import hashlib
import io
import os
import shutil
import subprocess
import sys
import tempfile
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

DEFAULT_OCR_PAGE_BUDGET_S = float(os.environ.get("OCR_PAGE_BUDGET_SECONDS", "8.0"))
DEFAULT_OCR_JOB_BUDGET_S = float(os.environ.get("OCR_JOB_BUDGET_SECONDS", "90.0"))

from PIL import Image

from language_codes import SCRIPT_TO_TESSERACT
from perf_log import cpu_ms, log_file, rss_mb
from script_validator import BlockValidationResult, validate_block
from text_normalizer import normalize_text


SCRIPT_TO_APPLE_VISION: Dict[str, List[str]] = {
    "LATIN": ["en-US", "fr-FR", "es-ES", "de-DE", "pt-BR", "it-IT", "nl-NL", "pl-PL", "tr-TR", "id-ID", "sv-SE"],
    "ARABIC": ["ar-SA"],
    "CYRILLIC": ["ru-RU", "uk-UA"],
    "THAI": ["th-TH"],
    "CJK": ["zh-Hans", "zh-Hant"],
    "JAPANESE": ["ja-JP"],
    "KOREAN": ["ko-KR"],
}

_APPLE_VISION_SWIFT = """import Vision
import Foundation
let args = CommandLine.arguments
if args.count < 2 { exit(2) }
let url = URL(fileURLWithPath: args[1])
let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.usesLanguageCorrection = true
if args.count >= 3 && !args[2].isEmpty {
    req.recognitionLanguages = args[2].components(separatedBy: ",")
}
let handler = VNImageRequestHandler(url: url, options: [:])
try handler.perform([req])
let lines = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }
print(lines.joined(separator: "\\n"))
"""


@dataclass
class OcrOutcome:
    text: str
    confidence: float
    engine: str
    language_set: str
    available: bool
    validation: BlockValidationResult
    attempts: List[Dict[str, Any]] = field(default_factory=list)


class OcrPipeline:
    """Unified script-aware OCR pipeline with validation gating."""

    def __init__(
        self,
        tesseract_path: Optional[str] = None,
        enable_cloud_ocr: Optional[bool] = None,
        cloud_ocr_fn: Optional[Callable[[bytes, str], OcrOutcome]] = None,
    ) -> None:
        self.tesseract_path = tesseract_path or os.environ.get("TESSERACT_PATH", "tesseract")
        if enable_cloud_ocr is None:
            self.enable_cloud_ocr = os.environ.get("ENABLE_CLOUD_OCR", "false").strip().lower() == "true"
        else:
            self.enable_cloud_ocr = enable_cloud_ocr
        self._cloud_ocr_fn = cloud_ocr_fn
        self._surya_checked = False
        self._surya_available = False
        self._surya_models: Any = None
        self._apple_vision_bin: Optional[Path] = None
        self._apple_vision_checked = False
        self._ocr_cache: "OrderedDict[str, OcrOutcome]" = OrderedDict()
        self._cache_lock = threading.Lock()
        self._cache_max_entries = 2000

    def is_surya_available(self) -> bool:
        if self._surya_checked:
            return self._surya_available
        self._surya_checked = True
        if sys.version_info < (3, 10):
            self._surya_available = False
            return False
        try:
            import surya  # type: ignore  # noqa: F401
            self._surya_available = True
        except Exception:
            self._surya_available = False
        return self._surya_available

    def is_tesseract_available(self) -> bool:
        return bool(shutil.which(self.tesseract_path))

    def is_apple_vision_available(self, script: Optional[str] = None) -> bool:
        if sys.platform != "darwin":
            return False
        if script and script.upper() not in SCRIPT_TO_APPLE_VISION:
            return False
        return bool(shutil.which("swift"))

    def select_language_set(self, detected_script: str) -> str:
        """Selects OCR language codes dynamically based on detected script."""
        script_key = (detected_script or "LATIN").upper()
        return SCRIPT_TO_TESSERACT.get(script_key, "eng")

    def health(self) -> Dict[str, Any]:
        return {
            "suryaAvailable": self.is_surya_available(),
            "suryaReason": None if sys.version_info >= (3, 10) else f"Requires Python >= 3.10 (host Python {sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro})",
            "tesseractAvailable": self.is_tesseract_available(),
            "appleVisionAvailable": self.is_apple_vision_available(),
            "cloudOcrEnabled": self.enable_cloud_ocr,
            "anyLocalOcrReady": self.is_surya_available() or self.is_tesseract_available() or self.is_apple_vision_available(),
        }

    def recognize_image(
        self,
        image: Image.Image,
        detected_script: str = "LATIN",
        user_approved_cloud_ocr: bool = False,
        dpi: int = 300,
    ) -> OcrOutcome:
        lang_set = self.select_language_set(detected_script)
        script_key = (detected_script or "LATIN").upper()
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        img_bytes = buf.getvalue()
        img_hash = hashlib.sha256(img_bytes).hexdigest()[:16]
        cache_key = f"{img_hash}:{script_key}:{dpi}:{int(bool(user_approved_cloud_ocr))}"
        if cache_key in self._ocr_cache:
            return self._ocr_cache[cache_key]

        engines = self._candidate_engines(script_key, user_approved_cloud_ocr)
        best: Optional[OcrOutcome] = None
        attempts: List[Dict[str, Any]] = []
        for eng_name in engines:
            out = self._run_engine(eng_name, image, img_bytes, script_key, lang_set)
            attempts.append({
                "engine": eng_name,
                "dpi": dpi,
                "available": bool(out and out.available),
                "valid": bool(out and out.validation.valid and out.text.strip()),
                "confidence": out.confidence if out else 0.0,
                "issues": (out.validation.issues if out else ["ENGINE_UNAVAILABLE"]),
            })
            if out and out.available and out.text.strip() and out.validation.valid:
                out.attempts = attempts
                self._ocr_cache[cache_key] = out
                return out
            if out and out.available and (best is None or out.confidence > best.confidence):
                best = out

        if best is not None:
            best.attempts = attempts
            self._ocr_cache[cache_key] = best
            return best

        empty_val = validate_block("", declared_script=detected_script)
        res = OcrOutcome(
            text="",
            confidence=0.0,
            engine="none",
            language_set=lang_set,
            available=False,
            validation=empty_val,
            attempts=attempts,
        )
        return res

    def recognize_with_retries(
        self,
        render_at_dpi: Callable[[int], Image.Image],
        detected_script: str = "LATIN",
        user_approved_cloud_ocr: bool = False,
        dpis: Tuple[int, ...] = (300, 400),
        page_budget_seconds: float = DEFAULT_OCR_PAGE_BUDGET_S,
        job_deadline_mono: Optional[float] = None,
    ) -> Tuple[OcrOutcome, List[Dict[str, Any]]]:
        """
        Runs ONE primary OCR engine at 300 DPI, invoking fallback engines and 400 DPI retry
        ONLY when validation fails. Enforces per-page and per-job OCR time budgets and
        caches results by page image content SHA-256 hash.
        """
        script_key = (detected_script or "LATIN").upper()
        lang_set = self.select_language_set(script_key)
        all_attempts: List[Dict[str, Any]] = []
        best: Optional[OcrOutcome] = None

        now_mono = time.monotonic()
        if job_deadline_mono is not None and now_mono >= job_deadline_mono:
            all_attempts.append({
                "engine": "budget",
                "dpi": dpis[0] if dpis else 300,
                "available": False,
                "valid": False,
                "confidence": 0.0,
                "issues": ["OCR_JOB_BUDGET_EXCEEDED"],
            })
            empty_val = validate_block("", declared_script=detected_script)
            return OcrOutcome(
                text="",
                confidence=0.0,
                engine="budget",
                language_set=lang_set,
                available=False,
                validation=empty_val,
                attempts=all_attempts,
            ), all_attempts

        page_deadline = now_mono + max(0.5, page_budget_seconds)
        if job_deadline_mono is not None:
            page_deadline = min(page_deadline, job_deadline_mono)

        has_custom_recognize = type(self).recognize_image is not OcrPipeline.recognize_image

        for dpi in dpis:
            if time.monotonic() >= page_deadline:
                all_attempts.append({
                    "engine": "budget",
                    "dpi": dpi,
                    "available": False,
                    "valid": False,
                    "confidence": 0.0,
                    "issues": ["OCR_PAGE_BUDGET_EXCEEDED"],
                })
                break

            img = render_at_dpi(dpi)
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            img_bytes = buf.getvalue()
            img_hash = hashlib.sha256(img_bytes).hexdigest()

            if has_custom_recognize:
                out = self.recognize_image(
                    img,
                    detected_script=detected_script,
                    user_approved_cloud_ocr=user_approved_cloud_ocr,
                )
                attempt = {
                    "engine": out.engine if out else "custom",
                    "dpi": dpi,
                    "available": bool(out and out.available),
                    "valid": bool(out and out.validation.valid and out.text.strip()),
                    "confidence": out.confidence if out else 0.0,
                    "issues": (out.validation.issues if out else ["ENGINE_UNAVAILABLE"]),
                }
                all_attempts.append(attempt)
                if out and out.available and out.text.strip() and out.validation.valid:
                    out.attempts = all_attempts
                    return out, all_attempts
                if out and out.available and (best is None or out.confidence > best.confidence):
                    best = out
                continue

            engines = self._candidate_engines(script_key, user_approved_cloud_ocr)
            for eng_name in engines:
                rem = page_deadline - time.monotonic()
                if rem <= 0.15:
                    issue = "OCR_JOB_BUDGET_EXCEEDED" if (job_deadline_mono is not None and time.monotonic() >= job_deadline_mono) else "OCR_PAGE_BUDGET_EXCEEDED"
                    all_attempts.append({
                        "engine": eng_name,
                        "dpi": dpi,
                        "available": False,
                        "valid": False,
                        "confidence": 0.0,
                        "issues": [issue],
                    })
                    break

                cache_key = f"{img_hash}:{script_key}:{eng_name}"
                with self._cache_lock:
                    out = self._ocr_cache.get(cache_key)
                    if out is not None:
                        self._ocr_cache.move_to_end(cache_key)
                cache_hit = out is not None
                t_ocr0 = time.monotonic()
                c_ocr0 = cpu_ms()
                if out is None:
                    out = self._run_engine(eng_name, img, img_bytes, script_key, lang_set, timeout_seconds=max(1.0, min(30.0, rem)))
                    if out is not None:
                        with self._cache_lock:
                            self._ocr_cache[cache_key] = out
                            while len(self._ocr_cache) > self._cache_max_entries:
                                self._ocr_cache.popitem(last=False)
                log_file(
                    "OCR_ENGINE",
                    "END",
                    file_ext="pdf",
                    durationMs=int((time.monotonic() - t_ocr0) * 1000),
                    cpuMs=cpu_ms() - c_ocr0,
                    rssMb=rss_mb(),
                    engine=eng_name,
                    dpi=dpi,
                    script=script_key,
                    cacheHit=cache_hit,
                    valid=bool(out and out.validation.valid),
                    confidence=round(out.confidence, 3) if out else 0.0,
                )
                attempt = {
                    "engine": eng_name,
                    "dpi": dpi,
                    "available": bool(out and out.available),
                    "valid": bool(out and out.validation.valid and out.text.strip()),
                    "confidence": out.confidence if out else 0.0,
                    "issues": (out.validation.issues if out else ["ENGINE_UNAVAILABLE"]),
                }
                all_attempts.append(attempt)
                if out and out.available and out.text.strip() and out.validation.valid:
                    out.attempts = all_attempts
                    return out, all_attempts
                if out and out.available and (best is None or out.confidence > best.confidence):
                    best = out

            # No local OCR engine exists for this script on host — no need to re-rasterize at higher DPI
            if not engines:
                all_attempts.append({
                    "engine": "none",
                    "dpi": dpi,
                    "available": False,
                    "valid": False,
                    "confidence": 0.0,
                    "issues": [f"NO_OCR_ENGINE_FOR_SCRIPT({script_key})"],
                })
                break

        if best is not None:
            best.attempts = all_attempts
            return best, all_attempts
        empty_val = validate_block("", declared_script=detected_script)
        return OcrOutcome(
            text="",
            confidence=0.0,
            engine="none",
            language_set=lang_set,
            available=False,
            validation=empty_val,
            attempts=all_attempts,
        ), all_attempts

    def _candidate_engines(self, script_key: str, user_approved_cloud_ocr: bool) -> List[str]:
        engines: List[str] = []
        if self.is_surya_available():
            engines.append("surya")
        if self.is_tesseract_available():
            engines.append("tesseract")
        if self.is_apple_vision_available(script_key):
            engines.append("apple_vision")
        if self.enable_cloud_ocr and user_approved_cloud_ocr and self._cloud_ocr_fn is not None:
            engines.append("cloud_ocr")
        return engines

    def _run_engine(
        self,
        engine_name: str,
        image: Image.Image,
        img_bytes: bytes,
        script_key: str,
        lang_set: str,
        timeout_seconds: float = 30.0,
    ) -> Optional[OcrOutcome]:
        if engine_name == "surya":
            return self._run_surya(image, script_key, lang_set)
        if engine_name == "tesseract":
            return self._run_tesseract(image, script_key, lang_set)
        if engine_name == "apple_vision":
            return self._run_apple_vision(img_bytes, script_key, timeout_seconds=timeout_seconds)
        if engine_name == "cloud_ocr" and self._cloud_ocr_fn is not None:
            return self._cloud_ocr_fn(img_bytes, script_key)
        return None

    def _run_apple_vision(self, img_bytes: bytes, script_key: str, timeout_seconds: float = 30.0) -> Optional[OcrOutcome]:
        langs = SCRIPT_TO_APPLE_VISION.get(script_key)
        if not langs:
            return None
        tmp_img: Optional[Path] = None
        try:
            bin_path = self._ensure_vision_binary()
            if bin_path is None:
                return None
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
                tmp_img = Path(tf.name)
            tmp_img.write_bytes(img_bytes)
            proc = subprocess.run(
                [str(bin_path), str(tmp_img), ",".join(langs)],
                capture_output=True,
                text=True,
                timeout=max(1.0, timeout_seconds),
            )
            if proc.returncode == 0:
                norm = normalize_text(proc.stdout.strip())
                val = validate_block(norm, declared_script=script_key)
                conf = round(val.confidence * (0.90 if norm else 0.20), 3)
                return OcrOutcome(
                    text=norm,
                    confidence=conf,
                    engine="apple_vision",
                    language_set=",".join(langs),
                    available=True,
                    validation=val,
                )
            return None
        except Exception:
            return None
        finally:
            if tmp_img is not None and tmp_img.exists():
                try:
                    tmp_img.unlink()
                except Exception:
                    pass

    def _ensure_vision_binary(self) -> Optional[Path]:
        if self._apple_vision_checked:
            return self._apple_vision_bin
        self._apple_vision_checked = True
        cache_dir = Path(tempfile.gettempdir()) / "acklet-ocr-bin"
        bin_path = cache_dir / "vision_ocr"
        if bin_path.is_file() and os.access(bin_path, os.X_OK):
            self._apple_vision_bin = bin_path
            return bin_path
        swift_bin = shutil.which("swiftc") or shutil.which("swift")
        if not swift_bin:
            return None
        try:
            cache_dir.mkdir(parents=True, exist_ok=True)
            src_path = cache_dir / "vision_ocr.swift"
            src_path.write_text(_APPLE_VISION_SWIFT, encoding="utf-8")
            swiftc = shutil.which("swiftc")
            if swiftc:
                proc = subprocess.run([swiftc, "-O", str(src_path), "-o", str(bin_path)], capture_output=True, timeout=45)
                if proc.returncode == 0 and bin_path.is_file():
                    self._apple_vision_bin = bin_path
                    return bin_path
        except Exception:
            pass
        return None

    def _run_surya(self, image: Image.Image, script: str, lang_set: str) -> Optional[OcrOutcome]:
        try:
            from surya.ocr import run_ocr  # type: ignore
            from surya.model.detection.model import load_model as load_det_model, load_processor as load_det_proc  # type: ignore
            from surya.model.recognition.model import load_model as load_rec_model  # type: ignore
            from surya.model.recognition.processor import load_processor as load_rec_proc  # type: ignore

            if self._surya_models is None:
                self._surya_models = (
                    load_det_model(),
                    load_det_proc(),
                    load_rec_model(),
                    load_rec_proc(),
                )
            det_m, det_p, rec_m, rec_p = self._surya_models
            preds = run_ocr([image], [lang_set.split("+")], det_m, det_p, rec_m, rec_p)
            lines = [line.text for page_pred in preds for line in getattr(page_pred, "text_lines", []) if getattr(line, "text", "")]
            raw = "\n".join(lines).strip()
            norm = normalize_text(raw)
            val = validate_block(norm, declared_script=script)
            conf = min(0.95, val.confidence) if norm else 0.0
            return OcrOutcome(
                text=norm,
                confidence=conf,
                engine="surya",
                language_set=lang_set,
                available=True,
                validation=val,
            )
        except Exception:
            return None

    def _run_tesseract(self, image: Image.Image, script: str, lang_set: str) -> Optional[OcrOutcome]:
        tmp_path: Optional[Path] = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
                tmp_path = Path(tf.name)
            image.save(tmp_path, format="PNG")

            # Use requested script traineddata; if missing, retry cleanly with default eng
            for langs in (lang_set, "eng"):
                proc = subprocess.run(
                    [self.tesseract_path, str(tmp_path), "stdout", "-l", langs, "--psm", "3"],
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                if proc.returncode == 0:
                    norm = normalize_text(proc.stdout.strip())
                    val = validate_block(norm, declared_script=script)
                    conf = round(val.confidence * (0.90 if norm else 0.25), 3)
                    return OcrOutcome(
                        text=norm,
                        confidence=conf,
                        engine="tesseract",
                        language_set=langs,
                        available=True,
                        validation=val,
                    )
            return None
        except Exception:
            return None
        finally:
            if tmp_path is not None and tmp_path.exists():
                try:
                    tmp_path.unlink()
                except Exception:
                    pass


def choose_better_source(
    text_layer_text: str,
    text_layer_val: BlockValidationResult,
    ocr_outcome: Optional[OcrOutcome],
) -> tuple[str, str, float, BlockValidationResult]:
    """
    Applies STEP 2 selection rule:
    Use OCR output ONLY when it passes validation AND its confidence beats the text layer.
    Otherwise retain text layer and preserve its validation status.
    Returns (selected_text, source_method, confidence, validation_result).
    """
    if (
        ocr_outcome is not None
        and ocr_outcome.available
        and ocr_outcome.text.strip()
        and ocr_outcome.validation.valid
        and ocr_outcome.confidence > text_layer_val.confidence
    ):
        return ocr_outcome.text, "OCR", ocr_outcome.confidence, ocr_outcome.validation

    method = "TEXT_LAYER" if text_layer_text.strip() else ("OCR" if (ocr_outcome and ocr_outcome.text.strip()) else "TEXT_LAYER")
    if method == "OCR" and ocr_outcome is not None:
        return ocr_outcome.text, "OCR", ocr_outcome.confidence, ocr_outcome.validation
    return text_layer_text, "TEXT_LAYER", text_layer_val.confidence, text_layer_val
