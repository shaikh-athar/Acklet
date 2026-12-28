#!/usr/bin/env python3
"""
One-time idempotent setup script to download facebook/nllb-200-distilled-600M
and convert it to CTranslate2 int8 format under models/.

Reads HF_TOKEN from environment if set (never hardcoded).
Reads NLLB_MODEL_PATH from environment (default: models/nllb-600m-ct2).
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

MODEL_ID = "facebook/nllb-200-distilled-600M"


def resolve_repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def is_converted_model_present(output_dir: Path) -> bool:
    model_bin = output_dir / "model.bin"
    has_tokenizer = (output_dir / "tokenizer.json").is_file() or (output_dir / "sentencepiece.bpe.model").is_file()
    return model_bin.is_file() and model_bin.stat().st_size > 0 and has_tokenizer


def main() -> int:
    repo_root = resolve_repo_root()
    configured_path = os.environ.get("NLLB_MODEL_PATH", "").strip()
    if configured_path:
        output_dir = Path(configured_path)
        if not output_dir.is_absolute():
            output_dir = repo_root / output_dir
    else:
        output_dir = repo_root / "models" / "nllb-600m-ct2"

    if is_converted_model_present(output_dir):
        print(f"[convert_nllb] Converted model already exists at {output_dir}. Skipping.")
        return 0

    output_dir.parent.mkdir(parents=True, exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN") or None

    # Pre-fetch model and tokenizer into Hugging Face cache cleanly
    from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

    print(f"[convert_nllb] Downloading model and tokenizer for {MODEL_ID}...")
    token_kwargs = {"token": hf_token} if hf_token else {}
    AutoTokenizer.from_pretrained(MODEL_ID, **token_kwargs)
    AutoModelForSeq2SeqLM.from_pretrained(MODEL_ID, **token_kwargs)

    # Locate ct2-transformers-converter alongside the active Python interpreter
    converter_bin = Path(sys.executable).parent / "ct2-transformers-converter"
    if not converter_bin.exists():
        found = shutil.which("ct2-transformers-converter")
        converter_bin = Path(found) if found else converter_bin

    cmd = [
        str(converter_bin),
        "--model", MODEL_ID,
        "--output_dir", str(output_dir),
        "--quantization", "int8",
        "--copy_files", "tokenizer.json", "sentencepiece.bpe.model", "tokenizer_config.json", "special_tokens_map.json",
        "--force",
    ]

    env = os.environ.copy()
    if hf_token:
        env["HF_TOKEN"] = hf_token
        env["HUGGING_FACE_HUB_TOKEN"] = hf_token

    print(f"[convert_nllb] Running CTranslate2 int8 conversion -> {output_dir}")
    subprocess.run(cmd, env=env, check=True)

    if not is_converted_model_present(output_dir):
        print(f"[convert_nllb] ERROR: Expected converted artifacts missing in {output_dir}", file=sys.stderr)
        return 1

    print(f"[convert_nllb] Conversion complete: {output_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
