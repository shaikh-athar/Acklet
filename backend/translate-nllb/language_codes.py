"""Canonical language registry loader reading from server/acklet/src/main/resources/translate-languages.json."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parents[2]
REGISTRY_PATH = REPO_ROOT / "server" / "acklet" / "src" / "main" / "resources" / "translate-languages.json"

with REGISTRY_PATH.open("r", encoding="utf-8") as _fh:
    LANGUAGE_REGISTRY: List[Dict[str, Any]] = json.load(_fh)

REGISTRY_BY_CODE: Dict[str, Dict[str, Any]] = {}
UI_TO_NLLB_CODE: Dict[str, str] = {}
UI_NAME_TO_CODE: Dict[str, str] = {}
UI_TO_ISO_639_3: Dict[str, str] = {}
DEFAULT_LANGUAGE_THRESHOLDS: Dict[str, float] = {}

for _entry in LANGUAGE_REGISTRY:
    _code = _entry["code"]
    _nllb = _entry["engine_codes"]["nllb"]
    REGISTRY_BY_CODE[_code] = _entry
    REGISTRY_BY_CODE[_code.lower()] = _entry
    UI_TO_NLLB_CODE[_code] = _nllb
    UI_TO_NLLB_CODE[_code.lower()] = _nllb
    UI_NAME_TO_CODE[_entry["display_name"].strip().lower()] = _nllb
    UI_TO_ISO_639_3[_code] = _entry["iso_639_3"]
    DEFAULT_LANGUAGE_THRESHOLDS[_code] = float(_entry.get("accuracy_threshold", 0.80))

    for _alias in _entry.get("aliases", []):
        _a = _alias.strip().lower()
        REGISTRY_BY_CODE[_a] = _entry
        UI_TO_NLLB_CODE[_a] = _nllb
        UI_TO_ISO_639_3[_a] = _entry["iso_639_3"]

# Script family -> dynamic Tesseract language set
SCRIPT_TO_TESSERACT: Dict[str, str] = {
    "GUJARATI": "guj+eng",
    "DEVANAGARI": "hin+eng",
    "ARABIC": "ara+fas+eng",
    "CYRILLIC": "rus+ukr+eng",
    "THAI": "tha+eng",
    "CJK": "chi_sim+chi_tra+jpn+kor+eng",
    "LATIN": "eng+fra+deu+spa+por+ita+nld+pol+tur+ind+vie+swe",
}

NLLB_CODE_SET = {entry["engine_codes"]["nllb"] for entry in LANGUAGE_REGISTRY}


def get_registry_entry(lang: Optional[str]) -> Optional[Dict[str, Any]]:
    if not lang or not lang.strip():
        return None
    norm = lang.strip().lower().replace("_", "-")
    if norm in REGISTRY_BY_CODE:
        return REGISTRY_BY_CODE[norm]
    primary = norm.split("-", 1)[0]
    return REGISTRY_BY_CODE.get(primary)


def resolve_nllb_code(lang: Optional[str]) -> str:
    """Resolves a BCP-47 tag, alias, display name, or NLLB Flores-200 tag from the registry."""
    if not lang or not lang.strip():
        raise ValueError("Language code must not be empty.")
    raw = lang.strip()
    if raw in NLLB_CODE_SET:
        return raw
    lower = raw.lower().replace("_", "-")
    if lower in UI_TO_NLLB_CODE:
        return UI_TO_NLLB_CODE[lower]
    if "-" in lower and lower.split("-", 1)[0] in UI_TO_NLLB_CODE:
        return UI_TO_NLLB_CODE[lower.split("-", 1)[0]]
    if lower in UI_NAME_TO_CODE:
        return UI_NAME_TO_CODE[lower]
    raise ValueError(f"Unsupported language identifier for NLLB-200: {raw}")
