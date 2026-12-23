"""Unit and integration tests for NLLB-200 CTranslate2 provider, language codes, and HTTP worker."""

from __future__ import annotations

import json
import sys
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from language_codes import (
    LANGUAGE_REGISTRY,
    NLLB_CODE_SET,
    REGISTRY_BY_CODE,
    UI_TO_NLLB_CODE,
    resolve_nllb_code,
)
from nllb_ct2_provider import (
    NllbCt2Provider,
    apply_glossary_placeholders,
    restore_glossary_placeholders,
)
from nllb_worker_server import create_handler
from provider_interface import TranslationProviderError, TranslationRequest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent.parent
MODEL_DIR = REPO_ROOT / "models" / "nllb-600m-ct2"


def has_latin(text: str) -> bool:
    return any("a" <= ch.lower() <= "z" for ch in text)


def has_devanagari(text: str) -> bool:
    return any("\u0900" <= ch <= "\u097F" for ch in text)


def has_arabic_script(text: str) -> bool:
    return any("\u0600" <= ch <= "\u06FF" for ch in text)


def has_gujarati(text: str) -> bool:
    return any("\u0A80" <= ch <= "\u0AFF" for ch in text)


def test_language_code_mapping_covers_required_codes():
    assert resolve_nllb_code("gu") == "guj_Gujr"
    assert resolve_nllb_code("Gujarati") == "guj_Gujr"
    assert resolve_nllb_code("hi") == "hin_Deva"
    assert resolve_nllb_code("Hindi") == "hin_Deva"
    assert resolve_nllb_code("ar") == "arb_Arab"
    assert resolve_nllb_code("Arabic") == "arb_Arab"
    assert resolve_nllb_code("en") == "eng_Latn"
    assert resolve_nllb_code("English") == "eng_Latn"
    assert resolve_nllb_code("pt-BR") == "por_Latn"
    assert resolve_nllb_code("pt") == "por_Latn"
    assert resolve_nllb_code("uk") == "ukr_Cyrl"
    assert resolve_nllb_code("id") == "ind_Latn"
    assert resolve_nllb_code("sv") == "swe_Latn"
    assert resolve_nllb_code("zh-Hans") == "zho_Hans"
    assert resolve_nllb_code("zh-Hant") == "zho_Hant"
    with pytest.raises(ValueError):
        resolve_nllb_code("ur")
    with pytest.raises(ValueError):
        resolve_nllb_code("bn")
    with pytest.raises(ValueError):
        resolve_nllb_code("unknown_xyz")


def test_glossary_placeholder_round_trip():
    src = "Deploy Acklet Gateway and Acklet Studio today."
    glossary = {"Acklet Gateway": "Acklet Puerta", "Acklet Studio": "Acklet Estudio"}
    masked, token_map = apply_glossary_placeholders(src, glossary)
    assert "Acklet Gateway" not in masked
    assert "Acklet Studio" not in masked
    assert len(token_map) == 2

    # Simulate minor spacing introduced by seq2seq decoder around brackets
    simulated_output = masked.replace("Deploy", "Implementar").replace("[[", "[ [ ")
    restored = restore_glossary_placeholders(simulated_output, token_map)
    assert "Acklet Puerta" in restored
    assert "Acklet Estudio" in restored


def test_commercial_mode_blocks_nllb_without_clearance(tmp_path):
    provider = NllbCt2Provider(model_path=str(tmp_path / "missing"), commercial_mode=True, license_cleared=False)
    health = provider.health()
    assert health["ready"] is False
    assert health["commercialMode"] is True
    with pytest.raises(TranslationProviderError) as exc:
        provider.translate_segments(TranslationRequest(segments=["Hello"], source_language="en", target_language="es"))
    assert exc.value.code == "NLLB_LICENSE_BLOCKED"


def test_health_endpoint_with_missing_model(tmp_path):
    provider = NllbCt2Provider(model_path=str(tmp_path / "nonexistent"), commercial_mode=False)
    server = ThreadingHTTPServer(("127.0.0.1", 0), create_handler(provider))
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        with pytest.raises(urllib.error.HTTPError) as err:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=5)
        assert err.value.code == 503
        payload = json.loads(err.value.read().decode("utf-8"))
        assert payload["modelLoaded"] is False
        assert payload["quantization"] == "int8"
    finally:
        server.shutdown()
        server.server_close()


def test_registry_fields_removal_exclusions_and_font_coverage():
    from language_codes import LANGUAGE_REGISTRY, REGISTRY_BY_CODE, resolve_nllb_code
    from harfbuzz_shaper import resolve_font_path

    removed_codes = {
        "bn", "mr", "ta", "te", "kn", "ml", "pa", "or", "as", "ne", "sd", "sa",
        "bg", "ca", "sk", "cs", "da", "no", "nb", "fi", "hu", "sw", "km", "lo",
        "my", "fil", "tl", "ms", "ro", "el", "he", "ur",
    }
    required_codes = {
        "en", "hi", "ar", "es", "fr", "de", "pt-BR", "it", "nl", "ru", "uk",
        "pl", "tr", "fa", "id", "vi", "th", "ja", "ko", "zh-Hans", "zh-Hant", "sv", "gu",
    }
    assert len(LANGUAGE_REGISTRY) == len(required_codes)
    codes = [entry["code"] for entry in LANGUAGE_REGISTRY]
    assert len(codes) == len(set(codes))
    assert set(codes) == required_codes
    assert not (set(codes) & removed_codes)
    popular = {entry["code"] for entry in LANGUAGE_REGISTRY if entry.get("popular")}
    assert popular == {"en", "hi", "ar", "es", "fr", "gu"}

    for entry in LANGUAGE_REGISTRY:
        assert len(entry["iso_639_3"]) == 3
        assert entry["direction"] in {"ltr", "rtl"}
        assert entry["quality_tier"] in {"supported", "experimental", "unavailable"}
        assert resolve_nllb_code(entry["code"]) == entry["engine_codes"]["nllb"]
        font_path = resolve_font_path(entry["script"], entry["code"])
        assert font_path is not None and font_path.is_file(), f"Missing font for {entry['code']} ({entry['script']})"

    # Alias checks
    assert resolve_nllb_code("pt") == "por_Latn"
    assert resolve_nllb_code("zh") == "zho_Hans"
    assert resolve_nllb_code("zh-tw") == "zho_Hant"


@pytest.mark.skipif(not (MODEL_DIR / "model.bin").is_file(), reason="Converted NLLB model not present")
def test_all_mapped_nllb_codes_exist_in_tokenizer_vocab():
    from transformers import NllbTokenizerFast

    tok = NllbTokenizerFast.from_pretrained(str(MODEL_DIR), local_files_only=True)
    unk = tok.unk_token_id
    for ui_code, nllb_code in UI_TO_NLLB_CODE.items():
        tok_id = tok.convert_tokens_to_ids(nllb_code)
        assert tok_id != unk, f"NLLB code {nllb_code} for {ui_code} missing from tokenizer vocab"


@pytest.mark.skipif(not (MODEL_DIR / "model.bin").is_file(), reason="Converted NLLB model not present")
def test_segment_splitting_and_ordered_rejoining():
    provider = NllbCt2Provider(model_path=str(MODEL_DIR), max_segment_tokens=20, commercial_mode=False)
    assert provider.load_if_needed() is True
    long_text = (
        "First sentence explains how Acklet processes multi-page documents securely. "
        "Second sentence confirms every uploaded file is automatically deleted after processing. "
        "Third sentence verifies ordered chunk reassembly on CPU."
    )
    chunks = provider.split_segment_by_tokens(long_text, "eng_Latn", 20)
    assert len(chunks) >= 2

    out = provider.translate_segments(
        TranslationRequest(segments=[long_text], source_language="en", target_language="es", max_segment_tokens=20)
    )
    assert len(out) == 1
    assert len(out[0]) > 20
    assert has_latin(out[0])


@pytest.mark.skipif(not (MODEL_DIR / "model.bin").is_file(), reason="Converted NLLB model not present")
def test_bidirectional_gujarati_hindi_urdu_script_assertions_and_health():
    provider = NllbCt2Provider(model_path=str(MODEL_DIR), commercial_mode=False)
    assert provider.load_if_needed() is True

    # Gujarati -> English (Latin)
    gu_to_en = provider.translate_segments(
        TranslationRequest(segments=["આ એક ગુજરાતી વાક્ય છે."], source_language="gu", target_language="en")
    )
    assert len(gu_to_en) == 1 and gu_to_en[0].strip()
    assert has_latin(gu_to_en[0])

    # English -> Gujarati (Gujarati script)
    en_to_gu = provider.translate_segments(
        TranslationRequest(segments=["This is a test sentence for document translation."], source_language="en", target_language="gu")
    )
    assert len(en_to_gu) == 1 and en_to_gu[0].strip()
    assert has_gujarati(en_to_gu[0])

    # English -> Hindi (Devanagari script)
    en_to_hi = provider.translate_segments(
        TranslationRequest(segments=["Please review the quarterly report before Friday."], source_language="en", target_language="hi")
    )
    assert len(en_to_hi) == 1 and en_to_hi[0].strip()
    assert has_devanagari(en_to_hi[0])

    # English -> Arabic (Arabic script)
    en_to_ar = provider.translate_segments(
        TranslationRequest(segments=["All uploaded documents are deleted automatically."], source_language="en", target_language="ar")
    )
    assert len(en_to_ar) == 1 and en_to_ar[0].strip()
    assert has_arabic_script(en_to_ar[0])

    # Health endpoint with model loaded
    server = ThreadingHTTPServer(("127.0.0.1", 0), create_handler(provider))
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=5) as resp:
            assert resp.status == 200
            data = json.loads(resp.read().decode("utf-8"))
            assert data["modelLoaded"] is True
            assert data["quantization"] == "int8"
            assert data["threadCount"] >= 1
            assert data["lastSuccessfulTranslationAt"] is not None
    finally:
        server.shutdown()
        server.server_close()


def test_registry_fields_removal_exclusions_and_font_coverage():
    from language_codes import LANGUAGE_REGISTRY, REGISTRY_BY_CODE, resolve_nllb_code
    from harfbuzz_shaper import resolve_font_path

    removed_codes = {
        "bn", "mr", "ta", "te", "kn", "ml", "pa", "or", "as", "ne", "sd", "sa",
        "bg", "ca", "sk", "cs", "da", "no", "nb", "fi", "hu", "sw", "km", "lo",
        "my", "fil", "tl", "ms", "ro", "el", "he", "ur",
    }
    required_codes = {
        "en", "hi", "ar", "es", "fr", "de", "pt-BR", "it", "nl", "ru", "uk",
        "pl", "tr", "fa", "id", "vi", "th", "ja", "ko", "zh-Hans", "zh-Hant", "sv", "gu",
    }
    assert len(LANGUAGE_REGISTRY) == len(required_codes)
    codes = [entry["code"] for entry in LANGUAGE_REGISTRY]
    assert len(codes) == len(set(codes))
    assert set(codes) == required_codes
    assert not (set(codes) & removed_codes)
    popular = {entry["code"] for entry in LANGUAGE_REGISTRY if entry.get("popular")}
    assert popular == {"en", "hi", "ar", "es", "fr", "gu"}

    for entry in LANGUAGE_REGISTRY:
        assert len(entry["iso_639_3"]) == 3
        assert entry["direction"] in {"ltr", "rtl"}
        assert entry["quality_tier"] in {"supported", "experimental", "unavailable"}
        assert resolve_nllb_code(entry["code"]) == entry["engine_codes"]["nllb"]
        font_path = resolve_font_path(entry["script"], entry["code"])
        assert font_path is not None and font_path.is_file(), f"Missing font for {entry['code']} ({entry['script']})"

    # Alias checks
    assert resolve_nllb_code("pt") == "por_Latn"
    assert resolve_nllb_code("zh") == "zho_Hans"
    assert resolve_nllb_code("zh-tw") == "zho_Hant"
