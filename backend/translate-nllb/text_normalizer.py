"""Cross-script Unicode normalization before validation & translation (NFC, Indic repha/matra/nukta order, ZWJ/ZWNJ, Arabic presentation forms)."""

from __future__ import annotations

import re
import unicodedata

# Strip invisible PDF noise without deleting meaningful ZWJ (U+200D) / ZWNJ (U+200C) inside words
RE_PDF_NOISE = re.compile(r"[\u25CC\u00AD\uFEFF]")
RE_ORPHAN_ZWNJ_ZWJ = re.compile(r"(?:(?<=^)|(?<=[\s,.;:!?()\"'\-]))[\u200C\u200D]+|[\u200C\u200D]+(?=$|[\s,.;:!?()\"'\-])")

# Pre-base vowel signs visually placed before consonant clusters ONLY when not preceded by a consonant/virama
RE_GUJ_PREBASE_I = re.compile(r"(?<![\u0A95-\u0AB9\u0AF9\u0ACD])\u0ABF[ \t]?([\u0A81\u0A82]?)([\u0A95-\u0AB9\u0AF9](?:\u0ACD[\u0A95-\u0AB9\u0AF9])*)")
RE_GUJ_CONJUNCT_I = re.compile(r"([\u0A95-\u0AB9\u0AF9]\u0ACD)\u0ABF([\u0A95-\u0AB9\u0AF9](?:\u0ACD[\u0A95-\u0AB9\u0AF9])*)")
RE_DEVA_PREBASE_I = re.compile(r"(?<![\u0915-\u0939\u0958-\u095F\u094D])\u093F[ \t]?([\u0901\u0902]?)([\u0915-\u0939\u0958-\u095F](?:\u094D[\u0915-\u0939\u0958-\u095F])*)")
RE_DEVA_CONJUNCT_I = re.compile(r"([\u0915-\u0939\u0958-\u095F]\u094D)\u093F([\u0915-\u0939\u0958-\u095F](?:\u094D[\u0915-\u0939\u0958-\u095F])*)")
RE_BENG_PREBASE = re.compile(r"(?<![\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1\u09CD])([\u09BF\u09C7\u09C8])[ \t]?([\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1](?:\u09CD[\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1])*)")
RE_GURU_PREBASE_I = re.compile(r"(?<![\u0A15-\u0A39\u0A59-\u0A5E\u0A4D])\u0A3F[ \t]?([\u0A01\u0A02]?)([\u0A15-\u0A39\u0A59-\u0A5E](?:\u0A4D[\u0A15-\u0A39\u0A59-\u0A5E])*)")
RE_ORYA_PREBASE = re.compile(r"(?<![\u0B15-\u0B39\u0B5C-\u0B5F\u0B4D])([\u0B3F\u0B47\u0B48])[ \t]?([\u0B15-\u0B39\u0B5C-\u0B5F](?:\u0B4D[\u0B15-\u0B39\u0B5C-\u0B5F])*)")
RE_TAML_PREBASE = re.compile(r"(?<![\u0B95-\u0BB9\u0BCD])([\u0BC6\u0BC7\u0BC8])[ \t]?([\u0B95-\u0BB9])")
RE_MLYM_PREBASE = re.compile(r"(?<![\u0D15-\u0D3A\u0D4D])([\u0D46\u0D47\u0D48])[ \t]?([\u0D15-\u0D3A](?:\u0D4D[\u0D15-\u0D3A])*)")

# Horizontal space inserted wrongly before post-base combining marks / matras (keeps space before pre-base i!)
RE_SPACE_BEFORE_POST_MARK = re.compile(
    r"[ \t]+([\u0900-\u0903\u093A-\u093E\u0940-\u094F\u0951-\u0957"
    r"\u0981-\u0983\u09BC-\u09BE\u09C0-\u09C4\u09CB-\u09CD\u09D7"
    r"\u0A01-\u0A03\u0A3C-\u0A3E\u0A40-\u0A4D"
    r"\u0A81-\u0A83\u0ABC-\u0ABE\u0AC0-\u0ACD"
    r"\u0B01-\u0B03\u0B3C-\u0B3E\u0B40-\u0B4D"
    r"\u0B82-\u0B83\u0BBE-\u0BC2\u0BCD\u0BD7"
    r"\u0C00-\u0C04\u0C3E-\u0C4D"
    r"\u0C81-\u0C83\u0CBE-\u0CCD"
    r"\u0D01-\u0D03\u0D3E-\u0D43\u0D4D])"
)

# Anusvara erroneously ordered BEFORE dependent vowel matra on the same consonant
RE_ANUSVARA_MATRA_SWAP = re.compile(
    r"([\u0A81\u0A82\u0901\u0902\u0981\u0982\u0A01\u0A02\u0B01\u0B02\u0C81\u0C82\u0D01\u0D02])"
    r"([\u0ABE-\u0ACC\u093E-\u094C\u09BE-\u09CC\u0A3E-\u0A4C\u0B3E-\u0B4C\u0CBE-\u0CCC\u0D3E-\u0D4C])"
)

# Anusvara erroneously sorted after next consonant before virama conjunct or vowel sign (e.g. ચદં્ર -> ચંદ્ર, અલકંાર -> અલંકાર)
RE_ANUSVARA_BEFORE_CONJUNCT = re.compile(
    r"([\u0A85-\u0AB9][\u0ABE-\u0ACC]?)([\u0A95-\u0AB9])([\u0A81\u0A82])(\u0ACD[\u0A95-\u0AB9]|[\u0ABE-\u0ACC])"
    r"|([\u0905-\u0939][\u093E-\u094C]?)([\u0915-\u0939])([\u0901\u0902])(\u094D[\u0915-\u0939]|[\u093E-\u094C])"
)

# Anusvara separated from preceding Indic syllable by comma/semicolon (e.g. જેવુ,ં -> જેવું,)
RE_ANUSVARA_AFTER_PUNCT = re.compile(
    r"([\u0A85-\u0ACC\u0905-\u094C\u0985-\u09CC])([,;:])([\u0A81\u0A82\u0901\u0902\u0981\u0982])"
)

# Gujarati Skia/HarfBuzz Reph & CMap fixes
RE_GUJ_DOUBLED_SHA_REPH = re.compile(r"\u0AB6\u0ABE\u0AB0\u0ACD\u0AB6\u0ABE")
RE_GUJ_DOUBLED_THA_REPH = re.compile(r"\u0AA5\u0AB0\u0ACD\u0AA5([\u0ABF\u0AC0\u0ABE\u0A82]?)")
RE_GUJ_TRAILING_REPH_SHA = re.compile(
    r"([\u0A96\u0A97\u0A98\u0A9A\u0A9B\u0A9C\u0A9D\u0A9F\u0AA0\u0AA1\u0AA2\u0AA3\u0AA4\u0AA5\u0AA7\u0AA8\u0AAB\u0AAC\u0AAD\u0AAF\u0AB2\u0AB5\u0AB7\u0AB9][\u0ABE\u0ABF\u0AC0\u0AC1\u0AC2\u0AC3\u0AC7\u0AC8\u0ACB\u0ACC]?)\u0AB0\u0ACD\u0AB6\u0ABE"
)
RE_GUJ_SKIA_KTI = re.compile(r"\u0160\u0188\u0AA4")
RE_GUJ_SKIA_KT = re.compile(r"(?<=[\u0A80-\u0AFF])\u0160\u0188|\u0160\u0188(?=[\u0A80-\u0AFF])")
RE_GUJ_SKIA_YU = re.compile(r"\u023B(?=\u0AC1\u0AB5)")

# Stray space right after virama between two consonants
RE_SPACE_AFTER_VIRAMA = re.compile(
    r"([\u0915-\u0939]\u094D)[ \t]+([\u0915-\u0939])"
    r"|([\u0A95-\u0AB9]\u0ACD)[ \t]+([\u0A95-\u0AB9])"
    r"|([\u0995-\u09B9]\u09CD)[ \t]+([\u0995-\u09B9])"
)


def _normalize_arabic_presentation_forms(text: str) -> str:
    """Converts Arabic/Urdu Presentation Forms-A/B (FB50-FDFF, FE70-FEFF) to standard Arabic letters."""
    if not any(0xFB50 <= ord(c) <= 0xFDFF or 0xFE70 <= ord(c) <= 0xFEFF for c in text):
        return text
    out = []
    for ch in text:
        cp = ord(ch)
        if 0xFB50 <= cp <= 0xFDFF or 0xFE70 <= cp <= 0xFEFF:
            out.append(unicodedata.normalize("NFKC", ch))
        else:
            out.append(ch)
    return "".join(out)


def _reorder_prebase(pattern: re.Pattern[str], text: str, has_group2: bool = True) -> str:
    if has_group2:
        def _repl(m: re.Match[str]) -> str:
            matra = m.group(0)[0]
            anusvara = m.group(1)
            cluster = m.group(2)
            return f"{cluster}{matra}{anusvara}"
        return pattern.sub(_repl, text)
    return pattern.sub(lambda m: f"{m.group(2)}{m.group(1)}", text)


def normalize_text(text: str) -> str:
    """Normalizes extracted document text across Latin, Indic, Arabic/Urdu, SE Asian, and CJK scripts."""
    if not text:
        return ""

    # 1. Strip PDF noise, normalize Windows-1252 C1 0x8A -> U+0160, & convert Arabic Presentation Forms
    current = RE_PDF_NOISE.sub("", text.replace("\x8a", "\u0160"))
    current = _normalize_arabic_presentation_forms(current)

    # 2. Keep meaningful ZWJ/ZWNJ inside words; drop orphaned edge/whitespace ZWJ/ZWNJ
    current = RE_ORPHAN_ZWNJ_ZWJ.sub("", current)

    # 3. Initial NFC (also composes Nukta pairs to canonical precomposed codepoints where defined)
    current = unicodedata.normalize("NFC", current)

    # 4. Clean horizontal space before post-base combining marks and after virama
    current = RE_SPACE_BEFORE_POST_MARK.sub(r"\1", current)
    current = RE_SPACE_AFTER_VIRAMA.sub(lambda m: next(
        f"{m.group(i)}{m.group(i+1)}" for i in (1, 3, 5) if m.group(i) is not None
    ), current)

    # 5. Reorder visual-order pre-base vowel signs across Indic scripts
    current = RE_GUJ_CONJUNCT_I.sub(r"\1\2" + "\u0ABF", current)
    current = RE_DEVA_CONJUNCT_I.sub(r"\1\2" + "\u093F", current)
    current = _reorder_prebase(RE_GUJ_PREBASE_I, current, has_group2=True)
    current = _reorder_prebase(RE_DEVA_PREBASE_I, current, has_group2=True)
    current = _reorder_prebase(RE_GURU_PREBASE_I, current, has_group2=True)
    current = _reorder_prebase(RE_BENG_PREBASE, current, has_group2=False)
    current = _reorder_prebase(RE_ORYA_PREBASE, current, has_group2=False)
    current = _reorder_prebase(RE_TAML_PREBASE, current, has_group2=False)
    current = _reorder_prebase(RE_MLYM_PREBASE, current, has_group2=False)

    # 6. Fix anusvara erroneously ordered BEFORE dependent vowel matra, before conjunct virama, or after punctuation
    current = RE_ANUSVARA_AFTER_PUNCT.sub(r"\1\3\2", current)
    current = RE_ANUSVARA_BEFORE_CONJUNCT.sub(lambda m: (
        f"{m.group(1)}{m.group(3)}{m.group(2)}{m.group(4)}"
        if m.group(1) is not None
        else f"{m.group(5)}{m.group(7)}{m.group(6)}{m.group(8)}"
    ), current)
    current = RE_ANUSVARA_MATRA_SWAP.sub(r"\2\1", current)

    # 7. Fix invalid doubled 'િા'/'िा' and clean post-base mark spaces again
    current = RE_SPACE_BEFORE_POST_MARK.sub(r"\1", current)
    current = current.replace("\u0ABF\u0ABE", "\u0ABE").replace("\u093F\u093E", "\u093E")

    # 8. Repair Skia/HarfBuzz Gujarati Reph & CMap artifacts
    current = RE_GUJ_SKIA_KTI.sub("\u0A95\u0ACD\u0AA4\u0ABF", current)
    current = RE_GUJ_SKIA_KT.sub("\u0A95\u0ACD\u0AA4", current)
    current = RE_GUJ_SKIA_YU.sub("\u0AAF", current)
    current = RE_GUJ_DOUBLED_SHA_REPH.sub("\u0AB0\u0ACD\u0AB6\u0ABE", current)
    current = RE_GUJ_DOUBLED_THA_REPH.sub("\u0AB0\u0ACD\u0AA5\\1", current)
    current = RE_GUJ_TRAILING_REPH_SHA.sub("\u0AB0\u0ACD\\1", current)

    return unicodedata.normalize("NFC", current)
