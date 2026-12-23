"""
Structured, privacy-safe performance & timing logger separating [FILE] and [TEXT] channels.
Never logs raw document text, extracted paragraphs, glossary values, or translations.
"""

from __future__ import annotations

import logging
import os
import resource
import sys
import time
from typing import Any, Optional

FILE_LOG = logging.getLogger("acklet.translate.file")
TEXT_LOG = logging.getLogger("acklet.translate.text")

VERBOSE = os.environ.get("TRANSLATE_TIMING_VERBOSE", "false").strip().lower() == "true"


def rss_mb() -> float:
    val = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(val / (1024 * 1024), 1) if sys.platform == "darwin" else round(val / 1024, 1)


def cpu_ms() -> int:
    r = resource.getrusage(resource.RUSAGE_SELF)
    return int((r.ru_utime + r.ru_stime) * 1000)


def mode_tag(mode: Optional[str]) -> str:
    if not mode:
        return "UNKNOWN"
    u = mode.upper()
    if u in ("TEXT_ONLY", "TEXT_EXPORT"):
        return "TEXT_EXPORT"
    if u in ("PRESERVE_LAYOUT", "PRESERVE_FILE"):
        return "PRESERVE_FILE"
    return "UNKNOWN"


def _emit(
    logger: logging.Logger,
    channel: str,
    stage: str,
    event: str,
    *,
    mode: Optional[str] = None,
    job_id: Optional[str] = None,
    task_id: Optional[str] = None,
    file_ext: Optional[str] = None,
    lang_pair: Optional[str] = None,
    **fields: Any,
) -> None:
    if not logger.isEnabledFor(logging.INFO):
        return
    parts = [
        f"[TRANSLATE][{channel}][PY]",
        f"mode={mode_tag(mode)}",
        f"jobId={job_id or '-'}",
        f"taskId={task_id or '-'}",
        f"fileExt={file_ext or '-'}",
        f"langPair={lang_pair or '-'}",
        f"stage={stage}",
        f"event={event}",
    ]
    for k, v in fields.items():
        if v is None:
            continue
        if isinstance(v, float):
            parts.append(f"{k}={v:.2f}")
        else:
            parts.append(f"{k}={v}")
    logger.info(" ".join(parts))


def log_file(stage: str, event: str, **kwargs: Any) -> None:
    _emit(FILE_LOG, "FILE", stage, event, **kwargs)


def log_text(stage: str, event: str, **kwargs: Any) -> None:
    _emit(TEXT_LOG, "TEXT", stage, event, **kwargs)


def now_ms() -> int:
    return int(time.monotonic() * 1000)
