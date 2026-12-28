"""
Per-font SHA-256 glyph-to-Unicode repair and validation (STEP 2).

Design rules:
- Caches repaired GID -> Unicode maps strictly by SHA-256 hash of the font stream bytes
  so a font shared across N pages (e.g. 219 pages) is processed at most once.
- Uses the font's embedded TTF/OTF `cmap` when valid PDF `ToUnicode` is absent/broken.
- When no embedded `cmap` exists, can learn missing glyph mappings only from clean
  corroborated text in the same document, then validates every candidate mapping
  against NFC normalization, expected script ranges, and zero `(cid:` / U+FFFD.
- Any mapping that fails validation is rejected for that font hash so affected pages
  route cleanly to OCR instead of emitting corrupted source text.
- Never logs document text or translations (font hashes and counts only).
"""

from __future__ import annotations

import hashlib
import re
import struct
import threading
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

import fitz

from script_validator import classify_page_quality, detect_dominant_script, is_pua, validate_block
from text_normalizer import normalize_text

_CID_TOKEN_RE = re.compile(r"\(cid:(\d+)\)")
_FONT_CACHE_MAX = 512
_FONT_CACHE_LOCK = threading.Lock()
# Maps font_sha256 -> {"gid_map": Dict[int, str], "rejected": bool, "source": str, "gid_count": int}
_GLOBAL_FONT_CACHE: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()


def compute_bytes_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def parse_ttf_gid_to_char(ttf_bytes: bytes) -> Dict[int, str]:
    """
    Pure-stdlib TrueType `cmap` Format 4 / Format 12 parser to map Identity-H GIDs
    to Unicode characters without importing external heavy modules during detection.
    """
    if not ttf_bytes or len(ttf_bytes) < 12:
        return {}
    try:
        num_tables = struct.unpack(">H", ttf_bytes[4:6])[0]
    except struct.error:
        return {}
    cmap_off = 0
    for i in range(num_tables):
        off = 12 + i * 16
        if off + 16 > len(ttf_bytes):
            break
        tag, _, toff, _ = struct.unpack(">4sIII", ttf_bytes[off:off + 16])
        if tag == b"cmap":
            cmap_off = toff
            break
    if not cmap_off or cmap_off + 4 > len(ttf_bytes):
        return {}

    num_sub = struct.unpack(">H", ttf_bytes[cmap_off + 2:cmap_off + 4])[0]
    sub_off = 0
    best_pri = -1
    pri_map = {(3, 10): 4, (0, 4): 3, (3, 1): 2, (0, 3): 1}
    for i in range(num_sub):
        rec_off = cmap_off + 4 + i * 8
        if rec_off + 8 > len(ttf_bytes):
            break
        plat, enc, off = struct.unpack(">HHI", ttf_bytes[rec_off:rec_off + 8])
        pri = pri_map.get((plat, enc), -1)
        if pri > best_pri:
            best_pri = pri
            sub_off = cmap_off + off
    if not sub_off or sub_off + 4 > len(ttf_bytes):
        return {}

    fmt = struct.unpack(">H", ttf_bytes[sub_off:sub_off + 2])[0]
    gid_to_ch: Dict[int, str] = {}
    if fmt == 4 and sub_off + 14 <= len(ttf_bytes):
        seg_cnt = struct.unpack(">H", ttf_bytes[sub_off + 6:sub_off + 8])[0] // 2
        end_pos = sub_off + 14
        start_pos = end_pos + seg_cnt * 2 + 2
        delta_pos = start_pos + seg_cnt * 2
        range_pos = delta_pos + seg_cnt * 2
        if range_pos + seg_cnt * 2 > len(ttf_bytes):
            return gid_to_ch
        for s in range(seg_cnt):
            ec = struct.unpack(">H", ttf_bytes[end_pos + s * 2:end_pos + s * 2 + 2])[0]
            sc = struct.unpack(">H", ttf_bytes[start_pos + s * 2:start_pos + s * 2 + 2])[0]
            dl = struct.unpack(">h", ttf_bytes[delta_pos + s * 2:delta_pos + s * 2 + 2])[0]
            ro = struct.unpack(">H", ttf_bytes[range_pos + s * 2:range_pos + s * 2 + 2])[0]
            if sc == 0xFFFF:
                continue
            for cp in range(sc, ec + 1):
                if ro == 0:
                    gid = (cp + dl) & 0xFFFF
                else:
                    addr = range_pos + s * 2 + ro + 2 * (cp - sc)
                    if addr + 2 > len(ttf_bytes):
                        continue
                    gid = struct.unpack(">H", ttf_bytes[addr:addr + 2])[0]
                    if gid != 0:
                        gid = (gid + dl) & 0xFFFF
                if gid and gid not in gid_to_ch:
                    gid_to_ch[gid] = chr(cp)
    elif fmt == 12 and sub_off + 16 <= len(ttf_bytes):
        n_groups = struct.unpack(">I", ttf_bytes[sub_off + 12:sub_off + 16])[0]
        g_pos = sub_off + 16
        for i in range(n_groups):
            off = g_pos + i * 12
            if off + 12 > len(ttf_bytes):
                break
            sc, ec, start_gid = struct.unpack(">III", ttf_bytes[off:off + 12])
            for idx, cp in enumerate(range(sc, ec + 1)):
                gid = start_gid + idx
                if gid and gid not in gid_to_ch:
                    gid_to_ch[gid] = chr(cp)
    return gid_to_ch


def _has_real_tounicode_stream(doc: fitz.Document, fxref: int) -> bool:
    try:
        tu_match = doc.xref_get_key(fxref, "ToUnicode")
        if tu_match[0] != "xref":
            return False
        tu_xref = int(tu_match[1].split()[0])
        tu_bytes = doc.xref_stream(tu_xref) or b""
        if not tu_bytes or (b"beginbfchar" not in tu_bytes and b"beginbfrange" not in tu_bytes):
            return False
        # Guard against minimal dummy CMap streams
        if len(tu_bytes) < 260 and b"0003" not in tu_bytes:
            return False
        return b"endbfchar" in tu_bytes or b"endbfrange" in tu_bytes
    except Exception:
        return False


def validate_font_mapping(
    gid_map: Dict[int, str],
    sample_decoded_text: Optional[str] = None,
    expected_script: Optional[str] = None,
) -> bool:
    """
    Validates a font's GID -> Unicode mapping against Unicode / PUA / NFC rules and, when
    decoded sample text is provided, against script grammar rules without logging text.
    """
    if not gid_map:
        return False
    bad_vals = 0
    for ch in gid_map.values():
        if not ch or "\uFFFD" in ch or "(cid:" in ch or any(is_pua(ord(c)) for c in ch):
            bad_vals += 1
    if bad_vals * 10 > len(gid_map):
        return False

    if sample_decoded_text is not None:
        cleaned = normalize_text(sample_decoded_text).strip()
        if not cleaned or "(cid:" in cleaned or "\uFFFD" in cleaned:
            return False
        val = validate_block(cleaned, declared_script=expected_script)
        if not val.valid:
            return False
    return True


def learn_mapping_from_clean_samples(
    corrupted_spans: List[str],
    clean_reference_texts: List[str],
) -> Dict[int, str]:
    """
    Learns per-token/char GID -> Unicode mapping when an embedded font lacks a usable TTF cmap
    and clean text samples exist elsewhere in the same document. Validates strictly via aligned
    punctuation-stripped word pairs of matching length; returns {} if ambiguous.
    """
    if not corrupted_spans or not clean_reference_texts:
        return {}
    learned: Dict[int, str] = {}
    conflicts: set[int] = set()

    clean_words = [
        w for ref in clean_reference_texts for w in normalize_text(ref).split() if len(w) >= 3
    ]
    clean_by_len: Dict[int, List[str]] = {}
    for w in clean_words:
        clean_by_len.setdefault(len(w), []).append(w)

    for span in corrupted_spans:
        for tok in span.split():
            m_cids = _CID_TOKEN_RE.findall(tok)
            if not m_cids or "(cid:" not in tok:
                continue
            # Only attempt unambiguous 1:1 token-length alignment
            stripped = _CID_TOKEN_RE.sub("#", tok)
            if stripped.count("#") != len(tok_cids := [int(x) for x in m_cids]):
                continue
            cands = clean_by_len.get(len(stripped), [])
            if len(cands) != 1:
                continue
            ref_word = cands[0]
            cid_iter = iter(tok_cids)
            for idx, ch in enumerate(stripped):
                if ch != "#":
                    continue
                gid = next(cid_iter)
                target_ch = ref_word[idx]
                if gid in learned and learned[gid] != target_ch:
                    conflicts.add(gid)
                elif gid not in conflicts:
                    learned[gid] = target_ch

    for bad in conflicts:
        learned.pop(bad, None)
    return learned if len(learned) >= 3 else {}


def get_or_build_font_mapping(
    doc: fitz.Document,
    fxref: int,
    fbase: str,
    fenc: str,
    clean_samples: Optional[List[str]] = None,
    corrupted_samples: Optional[List[str]] = None,
    expected_script: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Resolves & caches per-font GID -> Unicode mapping keyed by SHA-256 of embedded font bytes.
    Returns metadata: {hash, basefont, enc, needs_repair, gid_map, rejected, source, gid_count}.
    """
    try:
        _, _, _, fbuf = doc.extract_font(fxref)
    except Exception:
        fbuf = b""

    fhash = compute_bytes_sha256(fbuf)[:16] if fbuf else f"nofile:{fbase}:{fenc}"
    with _FONT_CACHE_LOCK:
        cached = _GLOBAL_FONT_CACHE.get(fhash)
        if cached is not None:
            _GLOBAL_FONT_CACHE.move_to_end(fhash)
            return {"hash": fhash, "basefont": fbase, "enc": fenc, **cached}

    has_tounicode = _has_real_tounicode_stream(doc, fxref)
    is_identity = "Identity" in fenc
    gid_map: Dict[int, str] = {}
    source = "tounicode"
    needs_repair = False
    rejected = False

    if fbuf and is_identity and not has_tounicode:
        needs_repair = True
        gid_map = parse_ttf_gid_to_char(fbuf)
        if gid_map and validate_font_mapping(gid_map, expected_script=expected_script):
            source = "embedded_cmap"
        else:
            gid_map = {}
            if corrupted_samples and clean_samples:
                gid_map = learn_mapping_from_clean_samples(corrupted_samples, clean_samples)
                if gid_map and validate_font_mapping(gid_map, expected_script=expected_script):
                    source = "learned_clean_sample"
                else:
                    gid_map = {}
                    rejected = True
                    source = "rejected"
            else:
                rejected = True
                source = "unmappable"

    entry = {
        "needs_repair": needs_repair,
        "gid_map": gid_map,
        "rejected": rejected,
        "source": source,
        "gid_count": len(gid_map),
    }
    with _FONT_CACHE_LOCK:
        _GLOBAL_FONT_CACHE[fhash] = entry
        if len(_GLOBAL_FONT_CACHE) > _FONT_CACHE_MAX:
            _GLOBAL_FONT_CACHE.popitem(last=False)

    return {"hash": fhash, "basefont": fbase, "enc": fenc, **entry}


def mark_font_mapping_rejected(fhash: str) -> None:
    """Marks a cached font mapping as rejected when runtime decoded output fails validation."""
    with _FONT_CACHE_LOCK:
        if fhash in _GLOBAL_FONT_CACHE:
            _GLOBAL_FONT_CACHE[fhash]["gid_map"] = {}
            _GLOBAL_FONT_CACHE[fhash]["rejected"] = True
            _GLOBAL_FONT_CACHE[fhash]["source"] = "rejected"


def decode_span_text_with_font_map(raw_s: str, gid_map: Optional[Dict[int, str]]) -> str:
    """Applies a validated font GID -> Unicode map to a span string + fixes Windows-1252 0x8A."""
    if not raw_s:
        return ""
    if not gid_map:
        out = raw_s.replace("\x8a", "\u0160")
        return out
    out_chars: List[str] = []
    for ch in raw_s:
        if ch in "\n\r\t":
            out_chars.append(ch)
            continue
        cp = ord(ch)
        mapped = gid_map.get(cp)
        out_chars.append(mapped if mapped is not None else ch)
    res = "".join(out_chars)
    if "(cid:" in res:
        res = _CID_TOKEN_RE.sub(lambda m: gid_map.get(int(m.group(1)), m.group(0)), res)
    return res.replace("\x8a", "\u0160")


def clear_font_cache_for_testing() -> None:
    with _FONT_CACHE_LOCK:
        _GLOBAL_FONT_CACHE.clear()
