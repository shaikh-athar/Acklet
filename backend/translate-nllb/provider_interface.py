"""Shared provider interface for local and pluggable translation engines."""

import os
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional


DEFAULT_TIMEOUT_SECONDS = int(os.environ.get("TRANSLATE_TIMEOUT_SECONDS", "1800"))


class TranslationProviderError(RuntimeError):
    """Structured error carrying machine-readable error code."""

    def __init__(self, code: str, message: str):
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message


@dataclass
class TranslationRequest:
    segments: List[str]
    source_language: str
    target_language: str
    glossary: Dict[str, str] = field(default_factory=dict)
    max_segment_tokens: int = 256
    batch_size: int = 16
    beam_size: Optional[int] = None
    max_new_tokens_mult: Optional[float] = None
    timeout_seconds: int = DEFAULT_TIMEOUT_SECONDS


class TranslationProvider(ABC):
    """Contract shared across NLLB and alternative translation engines."""

    @abstractmethod
    def engine_name(self) -> str:
        ...

    @abstractmethod
    def health(self) -> Dict[str, object]:
        ...

    @abstractmethod
    def translate_segments(
        self,
        request: TranslationRequest,
        on_progress: Optional[Callable[[int, int], None]] = None,
    ) -> List[str]:
        ...
