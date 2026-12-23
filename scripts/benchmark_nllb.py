#!/usr/bin/env python3
"""
CPU Benchmark for NLLB-200 (distilled 600M, CTranslate2 int8).
Translates three 5-page sample documents (~1,500 words each):
  1. Gujarati -> English
  2. English -> Hindi
  3. Mixed-language (English + Gujarati + Hindi + Arabic) -> Hindi
Measures wall-clock time, peak RSS memory, and words/second.
"""

from __future__ import annotations

import os
import platform
import resource
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "backend" / "translate-nllb"))

from nllb_ct2_provider import NllbCt2Provider
from provider_interface import TranslationRequest


def peak_rss_mb() -> float:
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    # macOS reports bytes, Linux reports KiB
    if platform.system() == "Darwin":
        return rss / (1024 * 1024)
    return rss / 1024


def build_five_page_gujarati() -> list[str]:
    base_paras = [
        "આ પાંચ પાનાનો નાણાકીય અહેવાલ 2026 ના ચોથા ક્વાર્ટરની કામગીરી અને આવકની વૃદ્ધિ દર્શાવે છે.",
        "કંપનીએ યુરોપ અને એશિયામાં નવી ક્લાઉડ સેવાઓ શરૂ કરી છે અને ગ્રાહકોની સંખ્યામાં 35 ટકા વધારો થયો છે.",
        "દરેક અપલોડ કરેલી ફાઇલ પ્રક્રિયા પૂર્ણ થયા પછી આપમેળે કાઢી નાખવામાં આવે છે જેથી ડેટાની સુરક્ષા જળવાઈ રહે.",
        "ઈજનેરી ટીમે દસ્તાવેજ અનુવાદની ગુણવત્તા ચકાસવા માટે નંબર, તારીખ અને ફોર્મેટિંગની તપાસ ઉમેરી છે.",
        "આગામી વર્ષ માટે ઉત્પાદન યોજનામાં વધુ ભાષાઓ અને ઝડપી બેચ પ્રોસેસિંગનો સમાવેશ કરવામાં આવશે.",
    ]
    # 5 pages * ~300 words/page (~1,500-1,800 words across 100 segments)
    return [base_paras[i % len(base_paras)] + f" વિભાગ {i + 1}." for i in range(100)]


def build_five_page_english() -> list[str]:
    base_paras = [
        "This five-page engineering specification outlines the asynchronous document translation pipeline and quality assurance checks for 2026.",
        "Uploaded files are segmented along paragraph and sentence boundaries so formatting, tables, and embedded code blocks remain intact.",
        "Locked glossary terms are substituted before inference and restored verbatim after translation to enforce domain terminology consistency.",
        "Every completed target language undergoes deterministic verification for numbers, dates, placeholders, markup tags, and list item counts.",
        "Temporary files and extracted text segments are stored in an isolated ephemeral workspace and purged automatically after retention expires.",
    ]
    return [base_paras[i % len(base_paras)] + f" Section {i + 1}." for i in range(100)]


def build_five_page_mixed() -> list[str]:
    pool = [
        ("en", "Quarterly compliance summary for international engineering teams operating across multiple regions in 2026."),
        ("gu", "આ વિભાગમાં ગુજરાતી ભાષાના દસ્તાવેજો માટે ગોપનીયતા અને સુરક્ષા નિયમોનું વર્ણન કરવામાં આવ્યું છે."),
        ("hi", "यह अनुभाग स्वचालित गुणवत्ता जांच और संख्या सत्यापन प्रक्रिया का विवरण प्रस्तुत करता है।"),
        ("ar", "يوضح هذا القسم آلية حذف الملفات المؤقتة تلقائيا بعد انتهاء مدة الاحتفاظ المحددة."),
    ]
    return [pool[i % len(pool)] for i in range(100)]


def run_bench(provider: NllbCt2Provider, label: str, segments: list[str], src: str, tgt: str) -> dict:
    word_count = sum(len(s.split()) for s in segments)
    t0 = time.perf_counter()
    out = provider.translate_segments(
        TranslationRequest(segments=segments, source_language=src, target_language=tgt, batch_size=24)
    )
    elapsed = time.perf_counter() - t0
    wps = word_count / elapsed if elapsed > 0 else 0.0
    assert len(out) == len(segments)
    return {
        "label": label,
        "segments": len(segments),
        "words": word_count,
        "seconds": round(elapsed, 2),
        "words_per_sec": round(wps, 2),
        "peak_rss_mb": round(peak_rss_mb(), 1),
    }


def main() -> int:
    provider = NllbCt2Provider()
    t_load0 = time.perf_counter()
    loaded = provider.load_if_needed()
    load_sec = round(time.perf_counter() - t_load0, 2)
    if not loaded:
        print("ERROR: Converted NLLB model not found. Run scripts/convert_nllb.py first.", file=sys.stderr)
        return 1

    print(f"Model loaded in {load_sec}s | threads={provider.intra_threads} | quantization={provider.quantization}")

    gu_res = run_bench(provider, "5-page Gujarati -> English", build_five_page_gujarati(), "gu", "en")
    en_res = run_bench(provider, "5-page English -> Hindi", build_five_page_english(), "en", "hi")

    # Mixed-language 5-page benchmark (translate per detected segment language into English)
    mixed_items = build_five_page_mixed()
    mixed_words = sum(len(txt.split()) for _, txt in mixed_items)
    t0 = time.perf_counter()
    for lang, txt in mixed_items:
        provider.translate_segments(TranslationRequest(segments=[txt], source_language=lang, target_language="en"))
    mixed_elapsed = time.perf_counter() - t0
    mixed_res = {
        "label": "5-page Mixed (en/gu/hi/ar) -> English",
        "segments": len(mixed_items),
        "words": mixed_words,
        "seconds": round(mixed_elapsed, 2),
        "words_per_sec": round(mixed_words / mixed_elapsed, 2),
        "peak_rss_mb": round(peak_rss_mb(), 1),
    }

    for r in (gu_res, en_res, mixed_res):
        print(
            f"{r['label']}: {r['seconds']}s | {r['words']} words | {r['words_per_sec']} words/s | peak RSS {r['peak_rss_mb']} MB"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
