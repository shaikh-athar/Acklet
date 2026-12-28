"""HarfBuzz OpenType text shaping for PDF glyph emission and text measurement.

Uses uharfbuzz + fontTools with the bundled static Noto Sans TTF files in
``server/acklet/src/main/resources/fonts`` (or an explicit font path) so that
Indic conjuncts/matras, Arabic/Urdu ligatures, and Latin/Cyrillic/Greek/Thai
text shape cleanly without relying on OS fallback AAT tables.
"""

from __future__ import annotations

import os
import time
from functools import lru_cache
from pathlib import Path
from typing import Any

import uharfbuzz as hb
from fontTools.ttLib import TTFont

from perf_log import cpu_ms, log_file, rss_mb

REPO_ROOT = Path(__file__).resolve().parents[2]
BUNDLED_FONTS_DIR = REPO_ROOT / "server" / "acklet" / "src" / "main" / "resources" / "fonts"

SCRIPT_FONT_FILES: dict[str, str] = {
    "deva": "NotoSansDevanagari-Regular.ttf",
    "devanagari": "NotoSansDevanagari-Regular.ttf",
    "gujr": "NotoSansGujarati-Regular.ttf",
    "gujarati": "NotoSansGujarati-Regular.ttf",
    "arab": "NotoSansArabic-Regular.ttf",
    "arabic": "NotoSansArabic-Regular.ttf",
    "thai": "NotoSansThai-Regular.ttf",
    "latn": "NotoSans-Regular.ttf",
    "latin": "NotoSans-Regular.ttf",
    "cyrl": "NotoSans-Regular.ttf",
    "cyrillic": "NotoSans-Regular.ttf",
    "cjk": "NotoSansCJK-Regular.ttc",
    "hani": "NotoSansCJK-Regular.ttc",
    "jpan": "NotoSansCJK-Regular.ttc",
    "kore": "NotoSansCJK-Regular.ttc",
}

CJK_SYSTEM_FALLBACKS: tuple[str, ...] = (
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/System/Library/Fonts/Supplemental/AppleGothic.ttf",
)

RTL_SCRIPTS = {"arab", "arabic"}


def resolve_font_path(script: str | None = None, font_path: str | None = None) -> Path:
    """Resolve an existing static font file for the requested script."""
    if font_path:
        candidate = Path(font_path)
        if candidate.is_file():
            return candidate
    key = (script or "latn").strip().lower()
    fname = SCRIPT_FONT_FILES.get(key, "NotoSans-Regular.ttf")
    bundled = BUNDLED_FONTS_DIR / fname
    if bundled.is_file():
        return bundled
    if key in {"cjk", "hani", "jpan", "kore"} or fname == "NotoSansCJK-Regular.ttc":
        for sys_path in CJK_SYSTEM_FALLBACKS:
            p = Path(sys_path)
            if p.is_file():
                return p
    fallback = BUNDLED_FONTS_DIR / "NotoSans-Regular.ttf"
    if fallback.is_file():
        return fallback
    raise FileNotFoundError(f"Bundled Noto font not found for script={script!r} in {BUNDLED_FONTS_DIR}")


@lru_cache(maxsize=24)
def _load_hb_resources(resolved_path: str) -> tuple[hb.Face, int, int, int, list[str]]:
    blob = hb.Blob.from_file_path(resolved_path)
    face = hb.Face(blob)
    upem = int(face.upem) or 1000
    tt = TTFont(resolved_path)
    try:
        glyph_order = tt.getGlyphOrder()
        hhea = tt["hhea"] if "hhea" in tt else None
        ascent = int(hhea.ascent) if hhea is not None else int(upem * 0.85)
        descent = int(hhea.descent) if hhea is not None else -int(upem * 0.25)
    finally:
        tt.close()
    return face, upem, ascent, descent, glyph_order


def shape_text_run(
    text: str,
    script: str | None = None,
    direction: str | None = None,
    language: str | None = None,
    font_path: str | None = None,
) -> dict[str, Any]:
    """Shape a single line/run with HarfBuzz and return glyph IDs and metrics.

    All returned metrics are in font design units alongside ``upem`` so callers
    can scale cleanly to any PDF font size (``val * font_size / upem``).
    """
    resolved = str(resolve_font_path(script=script, font_path=font_path))
    face, upem, ascent, descent, glyph_order = _load_hb_resources(resolved)
    hb_font = hb.Font(face)

    buf = hb.Buffer()
    buf.add_str(text or "")
    buf.guess_segment_properties()

    script_key = (script or "").strip().lower()
    if direction:
        buf.direction = "rtl" if direction.lower() == "rtl" else "ltr"
    elif script_key in RTL_SCRIPTS:
        buf.direction = "rtl"
    if language:
        buf.language = language

    hb.shape(hb_font, buf, {"kern": True, "liga": True})
    infos = buf.glyph_infos
    positions = buf.glyph_positions

    glyphs: list[dict[str, Any]] = []
    total_ax = 0
    for info, pos in zip(infos, positions):
        gid = int(info.codepoint)
        gname = glyph_order[gid] if 0 <= gid < len(glyph_order) else f"gid{gid}"
        glyphs.append(
            {
                "gid": gid,
                "name": gname,
                "cluster": int(info.cluster),
                "ax": int(pos.x_advance),
                "ay": int(pos.y_advance),
                "dx": int(pos.x_offset),
                "dy": int(pos.y_offset),
            }
        )
        total_ax += int(pos.x_advance)

    return {
        "fontPath": resolved,
        "fontName": os.path.basename(resolved),
        "upem": upem,
        "ascent": ascent,
        "descent": descent,
        "totalAdvance": total_ax,
        "widthEm": total_ax / float(upem),
        "ascentEm": ascent / float(upem),
        "descentEm": descent / float(upem),
        "direction": buf.direction,
        "glyphs": glyphs,
    }


def shape_batch(requests: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Shape a batch of text requests in one IPC call."""
    t0 = time.monotonic()
    c0 = cpu_ms()
    results: list[dict[str, Any]] = []
    for item in requests:
        results.append(
            shape_text_run(
                text=str(item.get("text") or ""),
                script=item.get("script"),
                direction=item.get("direction"),
                language=item.get("language"),
                font_path=item.get("fontPath"),
            )
        )
    log_file(
        "HARFBUZZ_SHAPE",
        "END",
        file_ext="pdf",
        durationMs=int((time.monotonic() - t0) * 1000),
        cpuMs=cpu_ms() - c0,
        rssMb=rss_mb(),
        runs=len(results),
    )
    return results
