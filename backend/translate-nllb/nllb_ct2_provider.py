"""
NLLB-200 (distilled 600M) CTranslate2 int8 CPU translation provider.

Security & Privacy:
- Never logs document text, segments, glossary values, or translations.
- Enforces NLLB_COMMERCIAL_MODE non-commercial license guard (CC-BY-NC-4.0).
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

import ctranslate2
from transformers import AutoTokenizer, NllbTokenizerFast

from language_codes import resolve_nllb_code
from provider_interface import TranslationProvider, TranslationProviderError, TranslationRequest

logger = logging.getLogger("acklet.translate.nllb")

SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।۔])\s+|\n+|\s+(?=[•●▪]\s+)")


def normalize_script_digits(text: str) -> str:
    """Normalizes non-ASCII decimal digits (e.g. Gujarati/Devanagari/Arabic) to ASCII digits for stable NLLB decoding."""
    if not text or text.isascii():
        return text
    out_chars: List[str] = []
    changed = False
    for ch in text:
        if ord(ch) > 127 and unicodedata.category(ch) == "Nd":
            out_chars.append(str(unicodedata.digit(ch)))
            changed = True
        else:
            out_chars.append(ch)
    return "".join(out_chars) if changed else text


def apply_glossary_placeholders(text: str, glossary: Dict[str, str]) -> Tuple[str, Dict[str, str]]:
    """
    Replaces locked glossary source terms (longest-first) with deterministic token-safe placeholders.
    Returns (masked_text, placeholder -> locked_target_term).
    """
    if not text or not glossary:
        return text, {}

    token_map: Dict[str, str] = {}
    current = text
    counter = 0

    sorted_items = sorted(
        [(k.strip(), v.strip()) for k, v in glossary.items() if k and k.strip() and v and v.strip()],
        key=lambda kv: len(kv[0]),
        reverse=True,
    )

    for src_term, tgt_term in sorted_items:
        ascii_word = all(ord(ch) < 128 and (ch.isalnum() or ch in " -_") for ch in src_term)
        pattern = (
            re.compile(rf"(?i)(?<![\w\d_]){re.escape(src_term)}(?![\w\d_])")
            if ascii_word
            else re.compile(re.escape(src_term))
        )

        def _repl(_match: re.Match[str]) -> str:
            nonlocal counter
            # Numeric-bracket tag preserves well across NLLB SentencePiece tokenization
            token = f"[[{9000 + counter}]]"
            counter += 1
            token_map[token] = tgt_term
            return token

        current = pattern.sub(_repl, current)

    return current, token_map


def restore_glossary_placeholders(translated: str, token_map: Dict[str, str]) -> str:
    """Restores glossary placeholders back to their exact locked target strings."""
    if not translated or not token_map:
        return translated or ""
    result = translated
    for token, locked in token_map.items():
        # Handle slight spacing variants around brackets that seq2seq models may introduce
        num = token.strip("[]")
        result = re.sub(rf"\[\s*\[\s*{re.escape(num)}\s*\]\s*\]", lambda _m: locked, result)
    return result


class NllbCt2Provider(TranslationProvider):
    """CTranslate2 int8 CPU translator backed by facebook/nllb-200-distilled-600M."""

    def __init__(
        self,
        model_path: Optional[str] = None,
        intra_threads: Optional[int] = None,
        max_segment_tokens: Optional[int] = None,
        commercial_mode: Optional[bool] = None,
        license_cleared: Optional[bool] = None,
        batch_size: Optional[int] = None,
    ) -> None:
        repo_root = Path(__file__).resolve().parent.parent.parent
        raw_path = model_path if model_path is not None else os.environ.get("NLLB_MODEL_PATH", "models/nllb-600m-ct2")
        p = Path(raw_path)
        self.model_path = str(p if p.is_absolute() else (repo_root / p))

        env_threads = os.environ.get("NLLB_THREADS", "").strip()
        default_threads = os.cpu_count() or 4
        self.intra_threads = max(1, int(intra_threads or (int(env_threads) if env_threads else default_threads)))

        env_max_tok = os.environ.get("NLLB_MAX_SEGMENT_TOKENS", "").strip()
        self.max_segment_tokens = max(32, int(max_segment_tokens or (int(env_max_tok) if env_max_tok else 256)))

        env_batch = os.environ.get("NLLB_BATCH_SIZE", "").strip()
        # Tuned from STEP 1 batch_size sweep (16 outperformed 8, 24, and 32 on CPU int8)
        self.batch_size = max(1, min(64, int(batch_size or (int(env_batch) if env_batch else 16))))

        if commercial_mode is None:
            self.commercial_mode = os.environ.get("NLLB_COMMERCIAL_MODE", "false").strip().lower() == "true"
        else:
            self.commercial_mode = commercial_mode

        if license_cleared is None:
            self.license_cleared = os.environ.get("NLLB_LICENSE_CLEARED", "false").strip().lower() == "true"
        else:
            self.license_cleared = license_cleared

        self.quantization = "int8"
        self._lock = threading.Lock()
        self._translator: Optional[ctranslate2.Translator] = None
        self._tokenizer = None
        self._load_error: Optional[str] = None
        self._last_success_iso: Optional[str] = None

    def engine_name(self) -> str:
        return "nllb_ct2"

    def is_model_present(self) -> bool:
        mp = Path(self.model_path)
        return (mp / "model.bin").is_file() and (
            (mp / "tokenizer.json").is_file() or (mp / "sentencepiece.bpe.model").is_file()
        )

    def load_if_needed(self) -> bool:
        """Loads CTranslate2 Translator and Transformers tokenizer once and reuses them."""
        if self._translator is not None and self._tokenizer is not None:
            return True
        with self._lock:
            if self._translator is not None and self._tokenizer is not None:
                return True
            if not self.is_model_present():
                self._load_error = f"Converted NLLB model not found at {self.model_path}"
                return False
            try:
                logger.info(
                    "Loading NLLB CTranslate2 model path=%s quantization=%s intra_threads=%d",
                    self.model_path,
                    self.quantization,
                    self.intra_threads,
                )
                self._translator = ctranslate2.Translator(
                    self.model_path,
                    device="cpu",
                    compute_type=self.quantization,
                    intra_threads=self.intra_threads,
                    inter_threads=1,
                )
                try:
                    self._tokenizer = NllbTokenizerFast.from_pretrained(self.model_path, local_files_only=True)
                except Exception:
                    self._tokenizer = AutoTokenizer.from_pretrained(self.model_path, local_files_only=True)
                self._load_error = None
                logger.info("NLLB CTranslate2 model loaded successfully.")
                return True
            except Exception as exc:
                self._load_error = str(exc)
                self._translator = None
                self._tokenizer = None
                logger.error("Failed to load NLLB model: %s", exc)
                return False

    def health(self) -> Dict[str, object]:
        loaded = self._translator is not None and self._tokenizer is not None
        blocked = self.commercial_mode and not self.license_cleared
        return {
            "ready": loaded and not blocked,
            "engine": self.engine_name(),
            "modelLoaded": loaded,
            "modelPath": self.model_path,
            "quantization": self.quantization,
            "threadCount": self.intra_threads,
            "maxSegmentTokens": self.max_segment_tokens,
            "commercialMode": self.commercial_mode,
            "licenseCleared": self.license_cleared,
            "lastSuccessfulTranslationAt": self._last_success_iso,
            "error": (
                "NLLB-200 (CC-BY-NC-4.0) is blocked in commercial mode without license clearance."
                if blocked
                else self._load_error
            ),
        }

    def split_segment_by_tokens(self, text: str, src_nllb_code: str, max_tokens: int) -> List[str]:
        """Splits a segment exceeding max_tokens at sentence boundaries (or word boundaries)."""
        if not text or not text.strip():
            return [""]
        self._tokenizer.src_lang = src_nllb_code
        token_ids = self._tokenizer.encode(text, add_special_tokens=False)
        if len(token_ids) <= max_tokens:
            return [text]

        sentences = [s.strip() for s in SENTENCE_SPLIT_RE.split(text) if s and s.strip()]
        if not sentences:
            sentences = [text]

        chunks: List[str] = []
        current: List[str] = []
        current_tokens = 0

        for sent in sentences:
            sent_tokens = len(self._tokenizer.encode(sent, add_special_tokens=False))
            if sent_tokens > max_tokens:
                if current:
                    chunks.append(" ".join(current))
                    current = []
                    current_tokens = 0
                chunks.extend(self._split_by_words(sent, max_tokens))
                continue

            if current and (current_tokens + sent_tokens > max_tokens):
                chunks.append(" ".join(current))
                current = [sent]
                current_tokens = sent_tokens
            else:
                current.append(sent)
                current_tokens += sent_tokens

        if current:
            chunks.append(" ".join(current))
        return chunks or [text]

    def _split_by_words(self, sentence: str, max_tokens: int) -> List[str]:
        words = sentence.split()
        if not words:
            return [sentence]
        out: List[str] = []
        buf: List[str] = []
        for word in words:
            candidate = " ".join(buf + [word])
            if buf and len(self._tokenizer.encode(candidate, add_special_tokens=False)) > max_tokens:
                out.append(" ".join(buf))
                buf = [word]
            else:
                buf.append(word)
        if buf:
            out.append(" ".join(buf))
        return out

    def translate_segments(
        self,
        request: TranslationRequest,
        on_progress: Optional[Callable[[int, int], None]] = None,
    ) -> List[str]:
        if self.commercial_mode and not self.license_cleared:
            raise TranslationProviderError(
                "NLLB_LICENSE_BLOCKED",
                "NLLB-200 is licensed under CC-BY-NC-4.0 (non-commercial). Set NLLB_COMMERCIAL_MODE=false or provide license clearance.",
            )

        if not self.load_if_needed():
            raise TranslationProviderError(
                "NLLB_MODEL_MISSING",
                self._load_error or f"NLLB CTranslate2 model not found at {self.model_path}. Run scripts/convert_nllb.py first.",
            )

        src_code = resolve_nllb_code(request.source_language)
        tgt_code = resolve_nllb_code(request.target_language)
        segments = request.segments or []
        if not segments:
            return []

        if src_code == tgt_code:
            if on_progress:
                on_progress(len(segments), len(segments))
            return list(segments)

        max_tok = max(32, request.max_segment_tokens or self.max_segment_tokens)
        batch_size = max(1, request.batch_size or self.batch_size)
        deadline = time.monotonic() + max(5, request.timeout_seconds)

        # 1. Mask glossary terms + split long segments at sentence boundaries
        # Track mapping: chunk -> parent segment index
        chunk_texts: List[str] = []
        chunk_masks: List[Dict[str, str]] = []
        segment_chunk_ranges: List[Tuple[int, int]] = []

        for seg in segments:
            if not seg or not seg.strip():
                start = len(chunk_texts)
                segment_chunk_ranges.append((start, start))
                continue
            masked, mask_map = apply_glossary_placeholders(seg, request.glossary)
            masked = normalize_script_digits(masked)
            with self._lock:
                parts = self.split_segment_by_tokens(masked, src_code, max_tok)
            start = len(chunk_texts)
            for part in parts:
                chunk_texts.append(part)
                chunk_masks.append(mask_map)
            segment_chunk_ranges.append((start, len(chunk_texts)))

        if not chunk_texts:
            return list(segments)

        # 2. Pre-tokenize all chunks and sort by token length to minimize padding waste per batch,
        # then scatter decoded results back into exact original index order.
        with self._lock:
            self._tokenizer.src_lang = src_code
            tokenized_all = [
                self._tokenizer.convert_ids_to_tokens(self._tokenizer.encode(txt))
                for txt in chunk_texts
            ]

        order_by_len = sorted(range(len(chunk_texts)), key=lambda idx: len(tokenized_all[idx]))
        translated_chunks: List[str] = [""] * len(chunk_texts)
        total_segments = len(segments)
        completed_chunks = 0

        for batch_start in range(0, len(order_by_len), batch_size):
            if time.monotonic() > deadline:
                raise TranslationProviderError(
                    "TIMEOUT",
                    f"Translation timed out after {request.timeout_seconds}s.",
                )

            batch_end = min(len(order_by_len), batch_start + batch_size)
            batch_orig_indices = order_by_len[batch_start:batch_end]
            source_tokens = [tokenized_all[idx] for idx in batch_orig_indices]
            max_src_len = max((len(t) for t in source_tokens), default=32)
            # Tight decoding cap proportional to longest sequence in length-bucketed batch
            batch_max_dec = min(max(256, max_tok * 2), max(48, max_src_len * 3 + 24))

            with self._lock:
                results = self._translator.translate_batch(
                    source_tokens,
                    target_prefix=[[tgt_code]] * len(source_tokens),
                    beam_size=4,
                    repetition_penalty=1.15,
                    no_repeat_ngram_size=4,
                    max_decoding_length=batch_max_dec,
                )

                for offset, res in enumerate(results):
                    hyp = res.hypotheses[0] if res.hypotheses else []
                    # Drop leading target language token if returned in hypothesis
                    if hyp and hyp[0] == tgt_code:
                        hyp = hyp[1:]
                    token_ids = self._tokenizer.convert_tokens_to_ids(hyp)
                    decoded = self._tokenizer.decode(token_ids, skip_special_tokens=True).strip()
                    orig_idx = batch_orig_indices[offset]
                    translated_chunks[orig_idx] = restore_glossary_placeholders(decoded, chunk_masks[orig_idx])

            completed_chunks = batch_end
            if on_progress:
                approx_segs = min(total_segments, round((completed_chunks / len(chunk_texts)) * total_segments))
                on_progress(approx_segs, total_segments)

        # 3. Rejoin split chunks in exact original segment order
        outputs: List[str] = []
        for idx, (start, end) in enumerate(segment_chunk_ranges):
            if start == end:
                outputs.append(segments[idx])
            else:
                outputs.append(" ".join(translated_chunks[start:end]).strip())

        self._last_success_iso = datetime.now(timezone.utc).isoformat()
        if on_progress:
            on_progress(total_segments, total_segments)
        return outputs
