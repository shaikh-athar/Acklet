"""
NLLB-200 (distilled 600M) CTranslate2 int8 CPU translation provider.

Security & Privacy:
- Never logs document text, segments, glossary values, or translations.
- Enforces NLLB_COMMERCIAL_MODE non-commercial license guard (CC-BY-NC-4.0).
"""

from __future__ import annotations

import hashlib
import logging
import os
import queue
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
from perf_log import cpu_ms, log_text, rss_mb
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
        total_cores = os.cpu_count() or 4
        # Leave cores free for API/browser and avoid M1 E-core barrier slowdown (measured: 4-6 beat 8 by 21-27%)
        default_threads = max(4, total_cores - 2) if total_cores >= 8 else max(1, total_cores - 1)

        env_pool = os.environ.get("NLLB_POOL_SIZE", "").strip()
        # Single shared model copy by default prevents swap thrashing on 8 GB hosts;
        # inter_threads=2 enables lock-free concurrent translate_batch calls on shared weights.
        self.pool_size = max(1, min(4, int(env_pool) if env_pool else 1))

        if intra_threads is not None:
            self.intra_threads = max(1, int(intra_threads))
        elif env_threads:
            self.intra_threads = max(1, int(env_threads))
        else:
            # Leave cores free for API/browser and avoid M1 E-core barrier slowdown (measured: 6 beat 4 & 8 on 8-core M1)
            self.intra_threads = min(6, default_threads)

        env_inter = os.environ.get("NLLB_INTER_THREADS", "").strip()
        self.inter_threads = max(1, min(4, int(env_inter) if env_inter else 2))

        env_max_tok = os.environ.get("NLLB_MAX_SEGMENT_TOKENS", "").strip()
        self.max_segment_tokens = max(32, int(max_segment_tokens or (int(env_max_tok) if env_max_tok else 256)))

        env_batch = os.environ.get("NLLB_BATCH_SIZE", "").strip()
        # Tuned from STEP 1 batch_size sweep (16 outperformed 8, 24, and 32 on CPU int8)
        self.batch_size = max(1, min(64, int(batch_size or (int(env_batch) if env_batch else 16))))

        env_beam = os.environ.get("NLLB_BEAM_SIZE", "").strip()
        # Measured beam=1 (greedy) delivers 2.05-2.17x speedup over beam=4 with 100% target script parity
        self.beam_size = max(1, min(8, int(env_beam) if env_beam else 1))

        env_mult = os.environ.get("NLLB_MAX_NEW_TOKENS_MULT", "").strip()
        self.max_new_tokens_mult = max(1.2, min(4.0, float(env_mult) if env_mult else 1.8))

        if commercial_mode is None:
            self.commercial_mode = os.environ.get("NLLB_COMMERCIAL_MODE", "false").strip().lower() == "true"
        else:
            self.commercial_mode = commercial_mode

        if license_cleared is None:
            self.license_cleared = os.environ.get("NLLB_LICENSE_CLEARED", "false").strip().lower() == "true"
        else:
            self.license_cleared = license_cleared

        self.quantization = "int8"
        self._load_lock = threading.Lock()
        self._pool: queue.Queue = queue.Queue()
        self._translator: Optional[ctranslate2.Translator] = None
        self._tokenizer = None
        self._loaded_slots = 0
        self._load_error: Optional[str] = None
        self._last_success_iso: Optional[str] = None

    def engine_name(self) -> str:
        return "nllb_ct2"

    def is_model_present(self) -> bool:
        mp = Path(self.model_path)
        return (mp / "model.bin").is_file() and (
            (mp / "tokenizer.json").is_file() or (mp / "sentencepiece.bpe.model").is_file()
        )

    def _load_tokenizer(self):
        try:
            return NllbTokenizerFast.from_pretrained(self.model_path, local_files_only=True)
        except Exception:
            return AutoTokenizer.from_pretrained(self.model_path, local_files_only=True)

    def load_if_needed(self) -> bool:
        """Loads a pool of independent Translator + Tokenizer pairs once and reuses them without a global lock."""
        if self._loaded_slots > 0:
            return True
        with self._load_lock:
            if self._loaded_slots > 0:
                return True
            if not self.is_model_present():
                self._load_error = f"Converted NLLB model not found at {self.model_path}"
                return False
            try:
                logger.info(
                    "Loading NLLB CTranslate2 pool path=%s quantization=%s pool_size=%d intra_threads=%d beam_size=%d",
                    self.model_path,
                    self.quantization,
                    self.pool_size,
                    self.intra_threads,
                    self.beam_size,
                )
                for slot in range(self.pool_size):
                    tr = ctranslate2.Translator(
                        self.model_path,
                        device="cpu",
                        compute_type=self.quantization,
                        intra_threads=self.intra_threads,
                        inter_threads=self.inter_threads,
                    )
                    if slot == 0:
                        self._translator = tr
                        self._tokenizer = self._load_tokenizer()
                    # Put inter_threads lightweight tokenizer handles per Translator so concurrent jobs
                    # share the single weight copy with ZERO global lock around translate_batch.
                    for _ in range(max(1, self.inter_threads)):
                        self._pool.put((tr, self._load_tokenizer()))
                    self._loaded_slots += 1
                self._load_error = None
                logger.info("NLLB CTranslate2 pool loaded successfully (slots=%d).", self._loaded_slots)
                return True
            except Exception as exc:
                if self._loaded_slots > 0:
                    # Keep whatever slot(s) succeeded under tight memory
                    logger.warning("Loaded %d/%d NLLB pool slots: %s", self._loaded_slots, self.pool_size, exc)
                    self._load_error = None
                    return True
                self._load_error = str(exc)
                self._translator = None
                self._tokenizer = None
                logger.error("Failed to load NLLB model: %s", exc)
                return False

    def health(self) -> Dict[str, object]:
        loaded = self._loaded_slots > 0
        blocked = self.commercial_mode and not self.license_cleared
        return {
            "ready": loaded and not blocked,
            "engine": self.engine_name(),
            "modelLoaded": loaded,
            "modelPath": self.model_path,
            "quantization": self.quantization,
            "threadCount": self.intra_threads,
            "interThreads": self.inter_threads,
            "poolSize": self._loaded_slots,
            "beamSize": self.beam_size,
            "maxNewTokensMult": self.max_new_tokens_mult,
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

    def split_segment_by_tokens(self, text: str, src_nllb_code: str, max_tokens: int, tokenizer=None) -> List[str]:
        """Splits a segment exceeding max_tokens at sentence boundaries (or word boundaries)."""
        if not text or not text.strip():
            return [""]
        tok = tokenizer if tokenizer is not None else self._tokenizer
        tok.src_lang = src_nllb_code
        token_ids = tok.encode(text, add_special_tokens=False)
        if len(token_ids) <= max_tokens:
            return [text]

        sentences = [s.strip() for s in SENTENCE_SPLIT_RE.split(text) if s and s.strip()]
        if not sentences:
            sentences = [text]

        chunks: List[str] = []
        current: List[str] = []
        current_tokens = 0

        for sent in sentences:
            sent_tokens = len(tok.encode(sent, add_special_tokens=False))
            if sent_tokens > max_tokens:
                if current:
                    chunks.append(" ".join(current))
                    current = []
                    current_tokens = 0
                chunks.extend(self._split_by_words(sent, max_tokens, tok))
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

    def _split_by_words(self, sentence: str, max_tokens: int, tokenizer=None) -> List[str]:
        tok = tokenizer if tokenizer is not None else self._tokenizer
        words = sentence.split()
        if not words:
            return [sentence]
        out: List[str] = []
        buf: List[str] = []
        for word in words:
            candidate = " ".join(buf + [word])
            if buf and len(tok.encode(candidate, add_special_tokens=False)) > max_tokens:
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
        beam_size = max(1, int(request.beam_size or self.beam_size))
        max_new_mult = max(1.2, min(4.0, float(request.max_new_tokens_mult or self.max_new_tokens_mult)))
        deadline = time.monotonic() + max(5, request.timeout_seconds)

        # Acquire an independent (Translator, Tokenizer) slot from pool — NO global lock!
        remaining = max(1.0, deadline - time.monotonic())
        try:
            translator, tokenizer = self._pool.get(timeout=remaining)
        except queue.Empty:
            raise TranslationProviderError(
                "TIMEOUT",
                f"Translation timed out waiting for worker slot after {request.timeout_seconds}s.",
            )

        try:
            # 1. Mask glossary terms + split long segments at sentence boundaries
            t_prep0 = time.monotonic()
            c_prep0 = cpu_ms()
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
                parts = self.split_segment_by_tokens(masked, src_code, max_tok, tokenizer=tokenizer)
                start = len(chunk_texts)
                for part in parts:
                    chunk_texts.append(part)
                    chunk_masks.append(mask_map)
                segment_chunk_ranges.append((start, len(chunk_texts)))

            if not chunk_texts:
                return list(segments)

            # 2. Deduplicate identical chunks by SHA-256 hash so repeated headers/footers/labels translate once
            unique_hash_to_idx: Dict[str, int] = {}
            unique_chunks: List[str] = []
            chunk_to_unique: List[int] = []
            for txt in chunk_texts:
                digest = hashlib.sha256(txt.encode("utf-8")).hexdigest()
                u_idx = unique_hash_to_idx.get(digest)
                if u_idx is None:
                    u_idx = len(unique_chunks)
                    unique_hash_to_idx[digest] = u_idx
                    unique_chunks.append(txt)
                chunk_to_unique.append(u_idx)

            dedup_skipped = len(chunk_texts) - len(unique_chunks)
            # 3. Pre-tokenize unique chunks and sort by token length to minimize padding waste per batch
            tokenizer.src_lang = src_code
            tokenized_unique = [
                tokenizer.convert_ids_to_tokens(tokenizer.encode(txt))
                for txt in unique_chunks
            ]
            total_src_toks = sum(len(t) for t in tokenized_unique)
            total_chars = sum(len(s) for s in segments if s)
            lang_pair = f"{request.source_language}->{request.target_language}"
            log_text(
                "BATCH_PREP",
                "END",
                lang_pair=lang_pair,
                durationMs=int((time.monotonic() - t_prep0) * 1000),
                cpuMs=cpu_ms() - c_prep0,
                rssMb=rss_mb(),
                segments=len(segments),
                chunks=len(chunk_texts),
                uniqueSegments=len(unique_chunks),
                dedupSkipped=dedup_skipped,
                chars=total_chars,
                srcTokens=total_src_toks,
                batchSize=batch_size,
                beamSize=beam_size,
            )

            order_by_len = sorted(range(len(unique_chunks)), key=lambda idx: len(tokenized_unique[idx]))
            translated_unique: List[str] = [""] * len(unique_chunks)
            total_segments = len(segments)
            completed_unique = 0
            total_gen_toks = 0
            t_inf0 = time.monotonic()
            c_inf0 = cpu_ms()

            for batch_start in range(0, len(order_by_len), batch_size):
                if time.monotonic() > deadline:
                    raise TranslationProviderError(
                        "TIMEOUT",
                        f"Translation timed out after {request.timeout_seconds}s.",
                    )

                batch_end = min(len(order_by_len), batch_start + batch_size)
                batch_orig_indices = order_by_len[batch_start:batch_end]
                source_tokens = [tokenized_unique[idx] for idx in batch_orig_indices]
                max_src_len = max((len(t) for t in source_tokens), default=32)
                # Tight decoding cap proportional to longest sequence in length-bucketed batch
                batch_max_dec = min(max(256, max_tok * 2), max(48, int(max_src_len * max_new_mult) + 24))

                tb0 = time.monotonic()
                results = translator.translate_batch(
                    source_tokens,
                    target_prefix=[[tgt_code]] * len(source_tokens),
                    beam_size=beam_size,
                    repetition_penalty=1.15,
                    no_repeat_ngram_size=4,
                    max_decoding_length=batch_max_dec,
                )

                batch_gen = 0
                for offset, res in enumerate(results):
                    hyp = res.hypotheses[0] if res.hypotheses else []
                    # Drop leading target language token if returned in hypothesis
                    if hyp and hyp[0] == tgt_code:
                        hyp = hyp[1:]
                    batch_gen += len(hyp)
                    token_ids = tokenizer.convert_tokens_to_ids(hyp)
                    decoded = tokenizer.decode(token_ids, skip_special_tokens=True).strip()
                    translated_unique[batch_orig_indices[offset]] = decoded
                total_gen_toks += batch_gen
                tb_ms = max(1, int((time.monotonic() - tb0) * 1000))
                log_text(
                    "NLLB_BATCH",
                    "END",
                    lang_pair=lang_pair,
                    durationMs=tb_ms,
                    uniqueSegments=len(source_tokens),
                    maxSrcTokens=max_src_len,
                    genTokens=batch_gen,
                    segsPerSec=round(len(source_tokens) / (tb_ms / 1000.0), 2),
                )

                completed_unique = batch_end
                if on_progress:
                    approx_segs = min(total_segments, round((completed_unique / max(1, len(unique_chunks))) * total_segments))
                    on_progress(approx_segs, total_segments)

            inf_ms = max(1, int((time.monotonic() - t_inf0) * 1000))
            log_text(
                "NLLB_TRANSLATE",
                "END",
                lang_pair=lang_pair,
                durationMs=inf_ms,
                cpuMs=cpu_ms() - c_inf0,
                rssMb=rss_mb(),
                segments=len(segments),
                uniqueSegments=len(unique_chunks),
                dedupSkipped=dedup_skipped,
                srcTokens=total_src_toks,
                genTokens=total_gen_toks,
                segsPerSec=round(len(segments) / (inf_ms / 1000.0), 2),
            )

            # 4. Scatter deduplicated translations & restore glossary placeholders per original chunk
            translated_chunks = [
                restore_glossary_placeholders(translated_unique[chunk_to_unique[i]], chunk_masks[i])
                for i in range(len(chunk_texts))
            ]

            # 5. Rejoin split chunks in exact original segment order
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
        finally:
            self._pool.put((translator, tokenizer))
