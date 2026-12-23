#!/usr/bin/env python3
"""
scripts/translate_drafts_nllb.py
Resumable, batched local NLLB-200-distilled-600M translator for Acklet draft locales.

- Seeds from existing client/public/assets/i18n/<lang>.json if present.
- Translates only missing or still-untranslated English values (preserving glossary tokens & {{placeholders}}).
- Saves atomic checkpoints to <scratch_dir>/i18n-translate-checkpoint.json every batch.
- Writes identical key trees to BOTH:
    locales/draft/<lang>.json
    client/public/assets/i18n/draft/<lang>.json
  plus locales/draft/status.json recording `reviewed: false` for human-review tracking.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

REPO_ROOT = Path(__file__).resolve().parent.parent
EN_JSON_PATH = REPO_ROOT / "client" / "public" / "assets" / "i18n" / "en.json"
LEGACY_I18N_DIR = REPO_ROOT / "client" / "i18n-drafts" / "legacy-seed"
DRAFT_ROOT_DIR = REPO_ROOT / "locales" / "draft"
DRAFT_ASSETS_DIR = REPO_ROOT / "client" / "public" / "assets" / "i18n" / "draft"

NLLB_MODEL_ID = "facebook/nllb-200-distilled-600M"

NLLB_LANG_MAP = {
    "es": "spa_Latn",
    "fr": "fra_Latn",
    "de": "deu_Latn",
    "it": "ita_Latn",
    "pt": "por_Latn",
    "ja": "jpn_Jpan",
    "ru": "rus_Cyrl",
    "ko": "kor_Hang",
    "zh-CN": "zho_Hans",
    "zh-TW": "zho_Hant",
    "ar": "arb_Arab",
    "bg": "bul_Cyrl",
    "ca": "cat_Latn",
    "nl": "nld_Latn",
    "el": "ell_Grek",
    "hi": "hin_Deva",
    "id": "ind_Latn",
    "ms": "zsm_Latn",
    "pl": "pol_Latn",
    "sv": "swe_Latn",
    "th": "tha_Thai",
    "tr": "tur_Latn",
    "uk": "ukr_Cyrl",
    "vi": "vie_Latn",
    "sw": "swh_Latn",
}

GLOSSARY_EXACT = {
    "Acklet", "DataLens", "PDF", "PNG", "JPG", "JPEG", "WebP", "AVIF", "TIFF", "BMP", "GIF", "SVG", "SVGZ", "ICO", "ICNS",
    "APNG", "HEIC", "HEIF", "PSD", "RAW", "DNG", "EXR", "TGA", "QOI", "JXL", "DDS", "HDR",
    "MP3", "WAV", "OGG", "OPUS", "Opus", "M4A", "M4R", "WMA", "FLAC", "AIFF", "ALAC", "Vorbis", "AAC",
    "ZIP", "JSON", "YAML", "XML", "CSV", "TSV", "MD", "SQL", "HTML", "CSS", "TOML", "Markdown", "RTF",
    "DOCX", "XLSX", "PPTX", "ODT", "ODS", "ODP", "EPUB", "TXT", "GPX", "GeoJSON", "ICS",
    "QR", "DPI", "PPI", "SSIM", "PSNR", "KB", "MB", "GB", "MS", "FPS", "Hz", "kHz", "kbps", "Mbps", "ms", "px", "mm", "dBFS", "RMS",
    "RGB", "RGBA", "HSL", "HSLA", "HSV", "HEX", "OKLCH", "CMYK", "LAB", "sRGB", "ICC", "WCAG", "AA", "AAA",
    "EXIF", "XMP", "IPTC", "GPS", "UTC", "GMT", "IST", "DST", "IANA",
    "EST", "EDT", "CST", "CDT", "MST", "MDT", "PST", "PDT", "AKST", "AKDT", "HST", "HAST", "AST",
    "BST", "JST", "CET", "CEST", "EET", "EEST", "WET", "AEST", "AEDT", "ACST", "ACDT", "AWST",
    "SGT", "GST", "PKT", "ICT", "KST", "HKT", "WIB", "NPT", "TRT", "MSK", "IRST", "PHT", "MYT",
    "NZST", "NZDT", "BRT", "BRST", "ART", "COT", "PET", "CLST", "NST", "SAST", "CAT", "EAT", "WAT", "AM", "PM",
    "1D", "2D", "A4", "AI", "SaaS", "OLED", "UHD", "QHD", "HD", "SD", "4K", "2K", "1080p", "720p", "480p", "4G", "5G", "High-DPI", "Retina",
    "Code 128", "Code 39", "Code 93", "EAN-13", "EAN-8", "UPC-A", "UPC-E", "ITF-14", "ITF",
    "Codabar", "PDF417", "Aztec", "Data Matrix", "GS1 DataBar", "GS1", "Interleaved 2 of 5", "MSI", "Pharmacode", "ISBN", "ISSN", "ISMN",
    "URL", "URLs", "URI", "HTTP", "HTTPS", "HTTP 302", "API", "REST", "OAuth", "JWT", "UUID", "DNS", "IP", "IPv4", "IPv6", "ISP", "ASN", "VPN", "SSL", "TLS", "CORS", "UTM",
    "ASCII", "Base64", "UTF-8", "Regex", "WebRTC", "Wi-Fi", "vCard", "cURL", "JSONPath", "ONNX", "OCR", "WebGL", "WASM", "BiRefNet", "U2-Net", "LaMa", "IndexedDB",
    "WPA", "WPA2", "WPA3", "EAP", "RFC", "SSID", "MMS", "SMS", "iCal", "CC", "BCC", "mDNS", "FHIR", "GSAP",
    "OTP", "TTL", "Word", "Excel", "PowerPoint", "FinTech", "macOS", "DevTools", "Git", "VS Code",
    "TypeScript", "Python", "Java", "Rust", "Swift", "Kotlin", "PHP", "Ruby", "Dart", "JavaScript",
    "Google", "Apple", "Outlook", "iPhone", "Google Chrome", "Chrome", "Google Drive", "OneDrive", "Dropbox",
    "GitHub", "GitLab", "Discord", "WhatsApp", "Instagram", "LinkedIn", "YouTube", "Bitcoin", "X", "Twitter",
    "Google Meet", "MS Teams", "Teams", "Cisco Webex", "Mail.tm", "OpenGraph", "Lordicon",
    "OK", "ID", "N/A", "UI", "A-Z", "Ctrl", "Cmd", "Esc", "F11",
    "Cmd/Ctrl + K", "Ctrl+V", "Cmd+V", "Ctrl+B", "Cmd+B", "Ctrl+I", "Cmd+I", "Ctrl+U", "Cmd+U", "Ctrl+F", "Cmd+F", "Ctrl+Z", "Cmd+Z", "Ctrl+Shift+Z", "Cmd+Shift+Z",
}

def decode_entities(s: str) -> str:
    if "&" not in s:
        return s
    return html.unescape(s).replace("&rarr;", "→")

PLACEHOLDER_RX = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")
SENTINEL_RX = re.compile(
    r"(?:(?:__|_|-\s+|·\s*)\s*P\s*(\d+)\s*_*|(?<![A-Za-z0-9])P\s*(\d+)\s*__+|(?<![A-Za-z0-9])P(\d+)(?![A-Za-z0-9]))"
)
SENTINEL_LEAK_RX = re.compile(
    r"(?:__|_|-\s*|·\s*)P\d+__|__\s*P\d+|__P\d+|(?<![A-Za-z0-9])P\d+__+"
)
FRAMING_LEAK_RX = re.compile(
    r"(?:option\s*name|nom\s*de\s*l'option|optionsname|nombre\s*de\s*(?:la\s*)?opci[oó]n|"
    r"имя\s*параметра|название\s*(?:опции|параметра)|オプション名|选项名称|選項名稱|옵션\s*이름|اسم\s*الخيار|ชื่อตัวเลือก)",
    re.IGNORECASE,
)


def flatten_tree(obj: Any, prefix: str = "") -> list[tuple[str, str]]:
    items: list[tuple[str, str]] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            p = f"{prefix}.{k}" if prefix else str(k)
            items.extend(flatten_tree(v, p))
    elif isinstance(obj, list):
        for idx, v in enumerate(obj):
            p = f"{prefix}[{idx}]"
            items.extend(flatten_tree(v, p))
    elif isinstance(obj, str):
        items.append((prefix, obj))
    return items


def build_from_flat(template: Any, flat_map: dict[str, str], prefix: str = "") -> Any:
    if isinstance(template, dict):
        return {
            k: build_from_flat(v, flat_map, f"{prefix}.{k}" if prefix else str(k))
            for k, v in template.items()
        }
    if isinstance(template, list):
        return [
            build_from_flat(v, flat_map, f"{prefix}[{idx}]")
            for idx, v in enumerate(template)
        ]
    if isinstance(template, str):
        return flat_map.get(prefix, template)
    return template


def extract_placeholders(s: str) -> list[str]:
    return sorted(set(PLACEHOLDER_RX.findall(s or "")))


def is_glossary_only(val: str) -> bool:
    s = val.strip()
    if not s or not re.search(r"[A-Za-z]", s):
        return True
    if s in GLOSSARY_EXACT:
        return True
    # Pure placeholder string or symbol+placeholder
    without_ph = PLACEHOLDER_RX.sub("", s).strip()
    if not re.search(r"[A-Za-z]", without_ph):
        return True
    # Email addresses and URLs stay verbatim
    if re.fullmatch(r"[\w.+-]+@[\w-]+\.[\w.-]+", s) or re.fullmatch(r"https?://\S+", s):
        return True
    # Dotted file extensions like .jpg, .png, .pdf
    if re.fullmatch(r"\.[a-z0-9]{1,6}(?:\s*[,/|·]\s*\.[a-z0-9]{1,6})*", s, re.IGNORECASE):
        return True
    # Compounds where every token is an approved GLOSSARY_EXACT term (e.g. "JPG / PNG", "PDF / ZIP")
    parts = [p.strip() for p in re.split(r"\s*(?:/|·|\||→|->|,)\s*", s) if p.strip()]
    if len(parts) > 1 and all(p in GLOSSARY_EXACT or not re.search(r"[A-Za-z]", p) for p in parts):
        return True
    return False


def protect_placeholders(text: str) -> tuple[str, list[str]]:
    params: list[str] = []

    def _repl(m: re.Match[str]) -> str:
        params.append(m.group(1))
        return f" __P{len(params) - 1}__ "

    masked = PLACEHOLDER_RX.sub(_repl, text)
    # Also protect literal Acklet brand token in text so NLLB won't mangled-transliterate it weirdly unless needed
    return masked, params


def restore_placeholders(translated: str, expected_params: list[str]) -> str:
    def _repl(m: re.Match[str]) -> str:
        raw_idx = m.group(1) or m.group(2) or m.group(3)
        idx = int(raw_idx)
        if 0 <= idx < len(expected_params):
            return f"{{{{{expected_params[idx]}}}}}"
        return m.group(0)

    out = SENTINEL_RX.sub(_repl, translated)
    # Guarantee placeholder parity even if NLLB dropped or altered a sentinel token
    present = set(PLACEHOLDER_RX.findall(out))
    missing = [p for p in expected_params if p not in present]
    if missing:
        for p in missing:
            out = f"{out} {{{{{p}}}}}"
    out = re.sub(r"\s{2,}", " ", out).strip()
    return out if out else " ".join(f"{{{{{p}}}}}" for p in expected_params)


def translate_batch(
    model: Any,
    tokenizer: Any,
    device: str,
    texts: list[str],
    target_lang_nllb: str,
) -> list[str]:
    protected: list[str] = []
    param_lists: list[list[str]] = []
    for t in texts:
        p_txt, params = protect_placeholders(t)
        protected.append(p_txt)
        param_lists.append(params)

    tokenizer.src_lang = "eng_Latn"
    encoded = tokenizer(
        protected,
        return_tensors="pt",
        padding=True,
        truncation=True,
        max_length=192,
    ).to(device)

    forced_bos_token_id = tokenizer.convert_tokens_to_ids(target_lang_nllb)
    src_len = int(encoded["input_ids"].shape[1])
    dynamic_max = min(128, max(14, int(src_len * 1.5) + 6))
    with torch.inference_mode():
        generated = model.generate(
            **encoded,
            forced_bos_token_id=forced_bos_token_id,
            max_new_tokens=dynamic_max,
            num_beams=1,
            do_sample=False,
        )
    decoded = tokenizer.batch_decode(generated, skip_special_tokens=True)
    results = [restore_placeholders(dec, params) for dec, params in zip(decoded, param_lists)]

    # For non-Latin scripts, if a bare single word returned identical ASCII English, retry once with UI label framing
    non_latin_script = not target_lang_nllb.endswith("_Latn")
    if non_latin_script:
        retry_indices = [
            i for i, (src_t, out_t) in enumerate(zip(texts, results))
            if out_t.strip().lower() == src_t.strip().lower()
            and not is_glossary_only(src_t)
            and len(src_t.strip()) <= 32
            and not any(ch in src_t for ch in (":", "：", "|", "—", '"', "'"))
        ]
        if retry_indices:
            framed = [f'Option name: "{texts[i]}"' for i in retry_indices]
            enc2 = tokenizer(framed, return_tensors="pt", padding=True, truncation=True, max_length=64).to(device)
            with torch.inference_mode():
                gen2 = model.generate(
                    **enc2,
                    forced_bos_token_id=forced_bos_token_id,
                    max_new_tokens=48,
                    num_beams=1,
                    do_sample=False,
                )
            dec2 = tokenizer.batch_decode(gen2, skip_special_tokens=True)
            for idx_pos, raw_out in zip(retry_indices, dec2):
                src_t = texts[idx_pos].strip()
                cleaned = raw_out.strip()
                if ":" in cleaned or "：" in cleaned:
                    cleaned = re.split(r"[:：]", cleaned, maxsplit=1)[1].strip()
                if '"' not in src_t and "'" not in src_t:
                    q_match = re.search(r'["“«「『]([^"”»」』]+)["”»」』]', cleaned)
                    if q_match:
                        cleaned = q_match.group(1).strip()
                cleaned = cleaned.strip('"\'“”«»「」『』।. ')
                if (
                    cleaned
                    and cleaned.lower() != src_t.lower()
                    and not (FRAMING_LEAK_RX.search(cleaned) and not FRAMING_LEAK_RX.search(src_t))
                ):
                    results[idx_pos] = cleaned or results[idx_pos]

    return results


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--langs", default="", help="Comma-separated locale subset (default: all 25)")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument(
        "--checkpoint",
        default=str(REPO_ROOT / ".i18n-nllb-checkpoint.json"),
        help="Path to resumable checkpoint JSON",
    )
    parser.add_argument("--force", action="store_true", help="Re-translate even existing identical keys")
    args = parser.parse_args()

    en_tree = json.loads(EN_JSON_PATH.read_text(encoding="utf-8"))
    en_flat_list = [(k, decode_entities(v)) for k, v in flatten_tree(en_tree)]
    en_flat = dict(en_flat_list)
    print(f"[nllb-draft] Loaded en.json: {len(en_flat)} leaf string entries", flush=True)

    target_codes = (
        [c.strip() for c in args.langs.split(",") if c.strip()]
        if args.langs
        else list(NLLB_LANG_MAP.keys())
    )

    ckpt_path = Path(args.checkpoint)
    checkpoint: dict[str, dict[str, str]] = {}
    if ckpt_path.exists():
        try:
            checkpoint = json.loads(ckpt_path.read_text(encoding="utf-8"))
            print(f"[nllb-draft] Resumed checkpoint from {ckpt_path} ({len(checkpoint)} locales)", flush=True)
        except Exception:
            checkpoint = {}

    # Identify if any locale actually needs inference before loading model weights
    pending_by_lang: dict[str, list[tuple[str, str]]] = {}
    flat_state_by_lang: dict[str, dict[str, str]] = {}

    for code in target_codes:
        if code not in NLLB_LANG_MAP:
            print(f"[nllb-draft] Skipping unknown locale '{code}'", file=sys.stderr)
            continue
        merged_flat: dict[str, str] = {}

        # Seed from existing draft, then legacy JSON, then checkpoint
        for seed_path in (
            DRAFT_ASSETS_DIR / f"{code}.json",
            LEGACY_I18N_DIR / f"{code}.json",
        ):
            if seed_path.exists():
                try:
                    seeded = dict(flatten_tree(json.loads(seed_path.read_text(encoding="utf-8"))))
                    for k, v in seeded.items():
                        if k in en_flat and isinstance(v, str) and v.strip():
                            clean_v = decode_entities(v)
                            # Keep seed only if placeholder set matches en
                            if extract_placeholders(clean_v) == extract_placeholders(en_flat[k]):
                                merged_flat[k] = clean_v
                except Exception:
                    pass

        for k, v in checkpoint.get(code, {}).items():
            if k in en_flat and isinstance(v, str) and v.strip():
                merged_flat[k] = decode_entities(v)

        lang_ckpt_path = ckpt_path.with_name(f"{ckpt_path.stem}.{code}.json")
        if lang_ckpt_path.exists():
            try:
                for k, v in json.loads(lang_ckpt_path.read_text(encoding="utf-8")).items():
                    if k in en_flat and isinstance(v, str) and v.strip():
                        merged_flat[k] = decode_entities(v)
            except Exception:
                pass

        todo: list[tuple[str, str]] = []
        for key, en_val in en_flat_list:
            existing = merged_flat.get(key)
            if is_glossary_only(en_val):
                merged_flat[key] = en_val
                continue
            has_artifact = bool(
                existing
                and (
                    SENTINEL_LEAK_RX.search(existing)
                    or FRAMING_LEAK_RX.search(existing) and not FRAMING_LEAK_RX.search(en_val)
                    or ("&" in existing and re.search(r"&[a-zA-Z0-9#]+;", existing) and not re.search(r"&[a-zA-Z0-9#]+;", en_val))
                )
            )
            needs_tx = (
                args.force
                or not existing
                or has_artifact
                or existing.strip() == en_val.strip()
            )
            if needs_tx:
                merged_flat.pop(key, None)
                todo.append((key, en_val))

        flat_state_by_lang[code] = merged_flat
        pending_by_lang[code] = todo

    total_todo = sum(len(v) for v in pending_by_lang.values())
    print(f"[nllb-draft] Total strings queued for NLLB inference: {total_todo}", flush=True)

    if total_todo > 0:
        device = "mps" if torch.backends.mps.is_available() else "cpu"
        dtype = torch.float16 if device == "mps" else torch.float32
        print(f"[nllb-draft] Loading local {NLLB_MODEL_ID} on device={device} dtype={dtype}...", flush=True)
        t0 = time.time()
        tokenizer = AutoTokenizer.from_pretrained(NLLB_MODEL_ID, local_files_only=True)
        model = AutoModelForSeq2SeqLM.from_pretrained(
            NLLB_MODEL_ID, local_files_only=True, torch_dtype=dtype
        ).to(device)
        model.eval()
        print(f"[nllb-draft] Model ready in {time.time() - t0:.1f}s", flush=True)

        # Build deduplicated translation cache keyed by (code, en_val) within this run so identical UI labels translate once per language!
        for code in target_codes:
            todo = pending_by_lang.get(code, [])
            if not todo:
                continue
            nllb_code = NLLB_LANG_MAP[code]
            merged_flat = flat_state_by_lang[code]
            ckpt_lang = checkpoint.get(code, {})
            lang_ckpt_path = ckpt_path.with_name(f"{ckpt_path.stem}.{code}.json")
            ckpt_lang.update({k: v for k, v in merged_flat.items() if k in en_flat})

            unique_texts = list(dict.fromkeys(en_val for _, en_val in todo))
            # Prefer shortest strings first for padding efficiency
            unique_texts.sort(key=len)
            print(f"[nllb-draft] [{code}] Translating {len(todo)} keys ({len(unique_texts)} unique strings) -> {nllb_code}", flush=True)

            max_bs = max(1, args.batch_size)
            en_val_to_keys: dict[str, list[str]] = {}
            for k, en_val in todo:
                en_val_to_keys.setdefault(en_val, []).append(k)

            idx = 0
            last_log = 0
            batch_count = 0
            while idx < len(unique_texts):
                first_len = len(unique_texts[idx])
                eff_max_bs = 24 if first_len > 160 else (48 if first_len > 80 else max_bs)
                chunk: list[str] = []
                char_sum = 0
                while idx + len(chunk) < len(unique_texts) and len(chunk) < eff_max_bs:
                    cand = unique_texts[idx + len(chunk)]
                    cand_len = max(16, len(cand))
                    if chunk and char_sum + cand_len > 3800:
                        break
                    chunk.append(cand)
                    char_sum += cand_len

                translated_chunk = translate_batch(model, tokenizer, device, chunk, nllb_code)
                for src_txt, out_txt in zip(chunk, translated_chunk):
                    safe_out = out_txt.strip() if out_txt and out_txt.strip() else src_txt
                    for k in en_val_to_keys.get(src_txt, ()):
                        merged_flat[k] = safe_out
                        ckpt_lang[k] = safe_out

                idx += len(chunk)
                batch_count += 1
                if batch_count % 48 == 0 or idx == len(unique_texts):
                    tmp_ckpt = lang_ckpt_path.with_suffix(".tmp")
                    tmp_ckpt.write_text(json.dumps(ckpt_lang, ensure_ascii=False), encoding="utf-8")
                    tmp_ckpt.replace(lang_ckpt_path)
                    if device == "mps":
                        torch.mps.empty_cache()
                if idx - last_log >= 512 or idx == len(unique_texts):
                    last_log = idx
                    print(f"  [{code}] {idx}/{len(unique_texts)} unique strings done (last batch={len(chunk)}, maxlen={len(chunk[-1])})", flush=True)

            # Write this completed language immediately
            DRAFT_ROOT_DIR.mkdir(parents=True, exist_ok=True)
            DRAFT_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
            final_tree = build_from_flat(en_tree, merged_flat)
            payload = json.dumps(final_tree, ensure_ascii=False, indent=2) + "\n"
            (DRAFT_ROOT_DIR / f"{code}.json").write_text(payload, encoding="utf-8")
            (DRAFT_ASSETS_DIR / f"{code}.json").write_text(payload, encoding="utf-8")

    # Write final draft files cleanly for all requested languages
    DRAFT_ROOT_DIR.mkdir(parents=True, exist_ok=True)
    DRAFT_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    status_path = DRAFT_ROOT_DIR / "status.json"
    existing_langs: dict[str, Any] = {}
    if status_path.exists():
        try:
            existing_langs = json.loads(status_path.read_text(encoding="utf-8")).get("languages", {})
        except Exception:
            existing_langs = {}
    status_meta = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "model": NLLB_MODEL_ID,
        "totalKeys": len(en_flat),
        "languages": existing_langs,
    }

    for code in target_codes:
        if code not in flat_state_by_lang:
            continue
        final_tree = build_from_flat(en_tree, flat_state_by_lang[code])
        payload = json.dumps(final_tree, ensure_ascii=False, indent=2) + "\n"
        (DRAFT_ROOT_DIR / f"{code}.json").write_text(payload, encoding="utf-8")
        (DRAFT_ASSETS_DIR / f"{code}.json").write_text(payload, encoding="utf-8")
        status_meta["languages"][code] = {
            "reviewed": False,
            "draft": True,
            "totalKeys": len(en_flat),
            "pendingQueuedThisRun": len(pending_by_lang.get(code, [])),
        }

    (DRAFT_ROOT_DIR / "status.json").write_text(
        json.dumps(status_meta, indent=2) + "\n", encoding="utf-8"
    )
    print(f"[nllb-draft] Wrote {len(status_meta['languages'])} draft files to {DRAFT_ROOT_DIR} and {DRAFT_ASSETS_DIR}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
