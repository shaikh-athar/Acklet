"""Script-aware text block validation enforcing Unicode NFC, syllable grammar, PUA checks, and glyph-integrity rules."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

SCRIPT_RANGES: Dict[str, Tuple[int, int]] = {
    "DEVANAGARI": (0x0900, 0x097F),
    "GUJARATI": (0x0A80, 0x0AFF),
    "THAI": (0x0E00, 0x0E7F),
    "ARABIC": (0x0600, 0x06FF),
    "CYRILLIC": (0x0400, 0x04FF),
    "CJK": (0x4E00, 0x9FFF),
    "JAPANESE": (0x3040, 0x30FF),
    "KOREAN": (0xAC00, 0xD7AF),
}

# Indic script dependent matras / viramas / anusvaras (Devanagari + Gujarati)
INDIC_VOWEL_SIGN_RE = re.compile(
    r"[\u093A-\u094C\u094E-\u094F\u0962-\u0963\u0ABE-\u0ACC]"
)
INDIC_VIRAMA_RE = re.compile(r"[\u094D\u0ACD]")
INDIC_ANUSVARA_VISARGA_RE = re.compile(r"[\u0901-\u0903\u0A81-\u0A83]")

# Invalid Indic syllable order patterns
RE_ANUSVARA_BEFORE_MATRA = re.compile(
    r"([\u0901-\u0903\u0A81-\u0A83])([\u093E-\u094C\u0ABE-\u0ACC])"
)
RE_ANUSVARA_BEFORE_VIRAMA = re.compile(
    r"[\u0901-\u0903\u0A81-\u0A83][\u094D\u0ACD]"
)
RE_ISOLATED_MARK = re.compile(
    r"(?:^|[\s,.;:!?()\"'“”‘’\-/—])"
    r"([\u0900-\u0903\u093A-\u094F\u0A81-\u0A83\u0ABC-\u0ACD\u0ABE-\u0ACC])"
)
RE_DOUBLED_MATRA = re.compile(r"([\u0ABF\u093F][\u0ABE\u093E])")
RE_CID_FALLBACK = re.compile(r"\(cid:\d+\)")
# Only flag '?' corrupted inside a word (after virama or before combining vowel marks, never sentence-final '?' before next word)
RE_SUSPICIOUS_Q = re.compile(
    r"[\u0400-\u04FF\u0600-\u06FF\u0E00-\u0E7F]\?[\u0400-\u04FF\u0600-\u06FF\u0E00-\u0E7F]"
    r"|[\u094D\u0ACD]\?[\u0900-\u0AFF]"
    r"|\?[\u0900-\u0903\u093A-\u094F\u0A81-\u0A83\u0ABC-\u0ACD\u0ABE-\u0ACC]"
)
RE_LATIN_EXT_IN_NON_LATIN = re.compile(r"[\u0900-\u0E7F][\u0100-\u024F]|[\u0100-\u024F][\u0900-\u0E7F]")
RE_DOUBLE_VIRAMA = re.compile(r"([\u094D\u0ACD])\1+")


@dataclass
class BlockValidationResult:
    valid: bool
    confidence: float
    script: str
    issues: List[str] = field(default_factory=list)
    needs_ocr: bool = False


def detect_dominant_script(text: str) -> str:
    if not text:
        return "LATIN"
    counts: Dict[str, int] = {}
    latin_count = 0
    for ch in text:
        if not ch.isalpha():
            continue
        cp = ord(ch)
        matched = False
        for script_name, (lo, hi) in SCRIPT_RANGES.items():
            if lo <= cp <= hi:
                counts[script_name] = counts.get(script_name, 0) + 1
                matched = True
                break
        if not matched and cp < 0x0250:
            latin_count += 1
    if not counts:
        return "LATIN"
    best_script, best_count = max(counts.items(), key=lambda kv: kv[1])
    if best_script in {"JAPANESE", "KOREAN", "CJK"} and best_script == "CJK" and counts.get("JAPANESE", 0) > 0:
        return "JAPANESE"
    # Prefer non-Latin script whenever at least 20% of alphabetic chars are non-Latin
    total_alpha = latin_count + sum(counts.values())
    if best_count >= 3 and (best_count * 4 >= total_alpha or latin_count == 0):
        return best_script if best_script not in {"JAPANESE", "KOREAN"} else best_script
    return "LATIN" if latin_count > best_count else best_script


def is_pua(cp: int) -> bool:
    return (0xE000 <= cp <= 0xF8FF) or (0xF0000 <= cp <= 0xFFFFD) or (0x100000 <= cp <= 0x10FFFD)


def validate_block(text: str, declared_script: Optional[str] = None, font_has_unicode_cmap: Optional[bool] = None) -> BlockValidationResult:
    """Validates extracted block text against script syllable grammar, PUA glyphs, replacement chars, and font CMap health."""
    if not text or not text.strip():
        return BlockValidationResult(valid=False, confidence=0.0, script=declared_script or "LATIN", issues=["EMPTY_BLOCK"], needs_ocr=True)

    issues: List[str] = []
    penalty = 0.0

    # 1. NFC check
    nfc = unicodedata.normalize("NFC", text)
    if nfc != text:
        issues.append("NOT_NFC_NORMALIZED")
        penalty += 0.05

    script = declared_script or detect_dominant_script(nfc)

    # 2. Replacement, control chars (C0/C1), dotted circle, PUA codepoints, and unmapped CID fallback tokens
    pua_count = sum(1 for ch in nfc if is_pua(ord(ch)))
    fffd_count = nfc.count("\uFFFD")
    ctrl_count = sum(1 for ch in nfc if (ord(ch) < 32 and ch not in "\n\r\t") or (0x0080 <= ord(ch) <= 0x009F))
    dotted_count = nfc.count("\u25CC")
    cid_count = len(RE_CID_FALLBACK.findall(nfc))

    if cid_count > 0:
        issues.append(f"UNMAPPED_CID_GLYPHS({cid_count})")
        penalty += min(0.85, 0.30 * cid_count)
    if fffd_count > 0:
        issues.append(f"REPLACEMENT_CHAR_U_FFFD({fffd_count})")
        penalty += min(0.6, 0.2 * fffd_count)
    if ctrl_count > 0:
        issues.append(f"CONTROL_CHAR_CORRUPTION({ctrl_count})")
        penalty += min(0.75, 0.35 * ctrl_count)
    if dotted_count > 0:
        issues.append(f"DOTTED_CIRCLE_U_25CC({dotted_count})")
        penalty += min(0.5, 0.15 * dotted_count)
    if pua_count > 0:
        issues.append(f"PRIVATE_USE_AREA_GLYPHS({pua_count})")
        penalty += min(0.7, 0.25 * pua_count)

    # 3. Font Unicode CMap missing
    if font_has_unicode_cmap is False:
        issues.append("MISSING_UNICODE_CMAP")
        penalty += 0.45

    # 4. Suspicious '?' embedded inside/adjacent to non-Latin letters (e.g. "શ?ંુ")
    if RE_SUSPICIOUS_Q.search(nfc):
        issues.append("SUSPICIOUS_QUESTION_MARK_IN_WORD")
        penalty += 0.35

    # 5. Latin-Extended mojibake fused into Indic/SE-Asian text
    if RE_LATIN_EXT_IN_NON_LATIN.search(nfc):
        issues.append("CORRUPTED_LATIN_EXTENDED_MOJIBAKE")
        penalty += 0.40

    # 6. Indic syllable / grapheme cluster grammar checks
    if RE_ANUSVARA_BEFORE_MATRA.search(nfc):
        issues.append("INVALID_SYLLABLE_ANUSVARA_BEFORE_VOWEL")
        penalty += 0.40
    if RE_ANUSVARA_BEFORE_VIRAMA.search(nfc):
        issues.append("INVALID_SYLLABLE_ANUSVARA_BEFORE_VIRAMA")
        penalty += 0.40
    if RE_ISOLATED_MARK.search(nfc):
        issues.append("ISOLATED_COMBINING_MARK")
        penalty += 0.35
    if RE_DOUBLED_MATRA.search(nfc):
        issues.append("INVALID_STACKED_VOWEL_SIGN")
        penalty += 0.35
    if RE_DOUBLE_VIRAMA.search(nfc):
        issues.append("CONSECUTIVE_VIRAMA")
        penalty += 0.30

    # 7. Check for Presentation Form characters in Arabic/Urdu
    if any(0xFB50 <= ord(c) <= 0xFDFF or 0xFE70 <= ord(c) <= 0xFEFF for c in nfc):
        issues.append("ARABIC_PRESENTATION_FORMS")
        penalty += 0.15

    # 8. Check Thai vowel placement before consonant/leading mark clusters (U+0E31/U+0E34-0E3A/U+0E47-0E4E after whitespace)
    if script == "THAI" and re.search(r"(?:^|\s)[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]", nfc):
        issues.append("ISOLATED_THAI_COMBINING_MARK")
        penalty += 0.35

    confidence = max(0.05, round(1.0 - penalty, 3))
    hard_fail_codes = {
        "UNMAPPED_CID_GLYPHS",
        "REPLACEMENT_CHAR_U_FFFD",
        "DOTTED_CIRCLE_U_25CC",
        "PRIVATE_USE_AREA_GLYPHS",
        "MISSING_UNICODE_CMAP",
        "SUSPICIOUS_QUESTION_MARK_IN_WORD",
        "CORRUPTED_LATIN_EXTENDED_MOJIBAKE",
        "INVALID_SYLLABLE_ANUSVARA_BEFORE_VOWEL",
        "INVALID_SYLLABLE_ANUSVARA_BEFORE_VIRAMA",
        "ISOLATED_COMBINING_MARK",
        "INVALID_STACKED_VOWEL_SIGN",
        "CONSECUTIVE_VIRAMA",
        "ISOLATED_THAI_COMBINING_MARK",
    }
    # If an otherwise clean page/block (>= 80% valid letters in a known non-Latin script, zero CID/FFFD/PUA/missing-cmap)
    # only has 1-2 stray control chars or a single stray Latin-extended glyph, keep it as usable with a soft warning
    # instead of discarding the entire page.
    severe_codes = {"UNMAPPED_CID_GLYPHS", "REPLACEMENT_CHAR_U_FFFD", "PRIVATE_USE_AREA_GLYPHS", "MISSING_UNICODE_CMAP"}
    has_severe = any(issue.split("(")[0] in severe_codes for issue in issues)
    soft_only_stray = (
        not has_severe
        and script in SCRIPT_RANGES
        and ctrl_count <= 2
        and len(RE_LATIN_EXT_IN_NON_LATIN.findall(nfc)) <= 1
        and all(
            issue.split("(")[0] in {"NOT_NFC_NORMALIZED", "CONTROL_CHAR_CORRUPTION", "CORRUPTED_LATIN_EXTENDED_MOJIBAKE"}
            for issue in issues
        )
    )
    if soft_only_stray:
        rng = SCRIPT_RANGES[script]
        alpha_chars = [c for c in nfc if c.isalpha()]
        in_script = sum(1 for c in alpha_chars if rng[0] <= ord(c) <= rng[1])
        if len(alpha_chars) >= 20 and (in_script / len(alpha_chars)) >= 0.85:
            return BlockValidationResult(
                valid=True,
                confidence=max(0.75, confidence),
                script=script,
                issues=issues,
                needs_ocr=False,
            )

    valid = not any(issue.split("(")[0] in hard_fail_codes for issue in issues)
    needs_ocr = not valid or confidence < 0.72

    return BlockValidationResult(
        valid=valid,
        confidence=confidence,
        script=script,
        issues=issues,
        needs_ocr=needs_ocr,
    )


RE_PLACEHOLDER_PAGE = re.compile(r"^\[Page\s+\d+:", re.IGNORECASE)


def classify_page_quality(
    text: str,
    expected_script: Optional[str] = None,
    font_has_unicode_cmap: Optional[bool] = None,
) -> Tuple[str, BlockValidationResult, str]:
    """
    STEP 1 per-page text quality gate.
    Returns (classification: 'clean' | 'needs_ocr' | 'unusable', validation_result, reason).
    Never classifies text containing (cid:N), U+FFFD, PUA, placeholders, or wrong-script majority as clean.
    """
    stripped = (text or "").strip()
    if len(stripped) < 15:
        val = validate_block(stripped, declared_script=expected_script, font_has_unicode_cmap=font_has_unicode_cmap)
        return "needs_ocr", val, "No readable text layer"

    if RE_PLACEHOLDER_PAGE.search(stripped):
        val = BlockValidationResult(valid=False, confidence=0.0, script=expected_script or "LATIN", issues=["PLACEHOLDER_TEXT"], needs_ocr=True)
        return "unusable", val, "Placeholder string rejected"

    val = validate_block(stripped, font_has_unicode_cmap=font_has_unicode_cmap)
    if any(i.split("(")[0] in {"UNMAPPED_CID_GLYPHS", "REPLACEMENT_CHAR_U_FFFD", "PRIVATE_USE_AREA_GLYPHS", "MISSING_UNICODE_CMAP"} for i in val.issues):
        return "unusable", val, ", ".join(val.issues[:3])

    if expected_script and val.script != expected_script:
        letters = [ch for ch in stripped if ch.isalpha()]
        if len(letters) >= 12:
            rng = SCRIPT_RANGES.get(expected_script)
            if rng:
                in_expected = sum(1 for ch in letters if rng[0] <= ord(ch) <= rng[1])
                if (in_expected / len(letters)) < 0.25:
                    bad_val = BlockValidationResult(
                        valid=False,
                        confidence=min(val.confidence, 0.35),
                        script=val.script,
                        issues=[*val.issues, f"SCRIPT_MISMATCH({val.script}!=expected:{expected_script})"],
                        needs_ocr=True,
                    )
                    return "unusable", bad_val, f"Text outside expected {expected_script} script"

    if not val.valid or val.needs_ocr:
        return "unusable", val, ", ".join(val.issues[:3]) or "Failed script validation"

    return "clean", val, "Clean text layer"
