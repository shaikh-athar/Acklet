#!/usr/bin/env python3
"""Independent Pillow-based verification oracle for tool-passport-photo outputs.

Checks pixel dimensions (from independent mm/in -> px math), DPI metadata in both axes,
file size <= max KB, image format (JPEG/PNG), and corner background pixels within +-3
per RGB channel against the preset's expected background color.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from PIL import Image, UnidentifiedImageError

CHANNEL_TOLERANCE = 3
DPI_TOLERANCE = 0.5


@dataclass(frozen=True)
class PresetSpec:
    id: str
    label: str
    width: float
    height: float
    unit: str  # "mm" | "cm" | "in" | "px"
    default_dpi: int
    default_max_kb: int
    background_hex: str


# Independent oracle table of all 34 built-in passport/ID/document presets.
PRESETS: dict[str, PresetSpec] = {
    p.id: p
    for p in [
        PresetSpec("india-passport", "India Passport", 35, 35, "mm", 300, 200, "#FFFFFF"),
        PresetSpec("india-oci-visa", "India OCI / e-Visa", 2, 2, "in", 300, 300, "#FFFFFF"),
        PresetSpec("india-pan-form", "India PAN Card Photo", 25, 35, "mm", 300, 50, "#FFFFFF"),
        PresetSpec("india-upsc-ssc", "India UPSC / SSC / NEET / JEE", 35, 45, "mm", 300, 50, "#FFFFFF"),
        PresetSpec("india-stamp", "India Stamp Size Photo", 20, 25, "mm", 300, 100, "#FFFFFF"),
        PresetSpec("india-signature", "India Form Signature Strip", 50, 20, "mm", 300, 30, "#FFFFFF"),
        PresetSpec("us-passport", "US Passport / Visa", 2, 2, "in", 300, 240, "#FFFFFF"),
        PresetSpec("us-dv-lottery", "US Green Card (DV Lottery)", 600, 600, "px", 300, 240, "#FFFFFF"),
        PresetSpec("uk-passport", "UK Passport", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("schengen-visa", "Schengen Visa", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("canada-passport", "Canada Passport", 50, 70, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("australia-passport", "Australia Passport", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("uae-visa", "UAE / Dubai Visa", 43, 55, "mm", 300, 300, "#FFFFFF"),
        PresetSpec("singapore-passport", "Singapore Passport / ICA", 35, 45, "mm", 300, 300, "#FFFFFF"),
        PresetSpec("malaysia-passport", "Malaysia Passport", 35, 50, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("indonesia-passport", "Indonesia Passport / KTP", 30, 40, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("vietnam-visa", "Vietnam / Thailand Visa", 40, 60, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("philippines-passport", "Philippines Passport / PRC", 35, 45, "mm", 300, 300, "#FFFFFF"),
        PresetSpec("hong-kong-passport", "Hong Kong Passport / ID", 40, 50, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("china-visa", "China Passport / Visa", 33, 48, "mm", 300, 240, "#FFFFFF"),
        PresetSpec("japan-passport", "Japan Passport / Visa", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("germany-passport", "Germany Passport / ID", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("france-passport", "France Passport / ID", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("ireland-passport", "Ireland Passport / Visa", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("south-korea-passport", "South Korea Passport", 35, 45, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("saudi-visa", "Saudi Arabia Visa", 2, 2, "in", 300, 300, "#FFFFFF"),
        PresetSpec("turkey-biometric", "Turkey Biometric / ID", 50, 60, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("pakistan-cnic-passport", "Pakistan Passport / CNIC", 35, 45, "mm", 300, 200, "#FFFFFF"),
        PresetSpec("bangladesh-passport", "Bangladesh e-Passport / NID", 40, 50, "mm", 300, 300, "#FFFFFF"),
        PresetSpec("new-zealand-passport", "New Zealand Passport", 35, 45, "mm", 300, 500, "#F3F4F6"),
        PresetSpec("brazil-visa", "Brazil Visa / Passport", 50, 70, "mm", 300, 500, "#FFFFFF"),
        PresetSpec("nigeria-passport", "Nigeria e-Passport / NIN", 35, 45, "mm", 300, 300, "#FFFFFF"),
        PresetSpec("south-africa-passport", "South Africa Passport / ID", 35, 45, "mm", 300, 300, "#FFFFFF"),
        PresetSpec("standard-id", "Driving License / National ID", 35, 45, "mm", 300, 300, "#F3F4F6"),
    ]
}


def normalize_preset_id(raw: str) -> str:
    return raw.strip().lower().replace("_", "-")


def unit_to_pixels(value: float, unit: str, dpi: int) -> int:
    if unit == "mm":
        exact = value / 25.4 * dpi
    elif unit == "cm":
        exact = (value * 10.0) / 25.4 * dpi
    elif unit == "in":
        exact = value * dpi
    elif unit == "px":
        exact = value
    else:
        raise ValueError(f"Unsupported unit: {unit}")
    return int(math.floor(exact + 0.5))


def parse_hex_rgb(hex_color: str) -> tuple[int, int, int]:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) != 6:
        raise ValueError(f"Invalid hex color: {hex_color}")
    return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))


def normalize_format(fmt: str | None) -> str | None:
    if fmt is None:
        return None
    f = fmt.strip().lower()
    if f in ("jpg", "jpeg"):
        return "JPEG"
    if f == "png":
        return "PNG"
    raise ValueError(f"Unsupported --format '{fmt}' (expected jpg or png)")


def verify_file(
    file_path: Path,
    preset: PresetSpec,
    expected_format: str | None,
    expected_dpi: int,
    max_kb: int,
) -> dict[str, Any]:
    expected_w = unit_to_pixels(preset.width, preset.unit, expected_dpi)
    expected_h = unit_to_pixels(preset.height, preset.unit, expected_dpi)
    expected_bg = parse_hex_rgb(preset.background_hex)
    max_bytes = max_kb * 1024

    checks: list[dict[str, Any]] = []

    if not file_path.exists() or not file_path.is_file():
        return {
            "passed": False,
            "file": str(file_path),
            "preset": preset.id,
            "error": f"File not found: {file_path}",
            "checks": [
                {
                    "name": "file_open",
                    "passed": False,
                    "expected": "existing readable image file",
                    "actual": "missing",
                }
            ],
        }

    size_bytes = file_path.stat().st_size
    size_kb = round(size_bytes / 1024.0, 2)

    try:
        with Image.open(file_path) as img:
            img.load()
            actual_format = img.format
            actual_w, actual_h = img.size
            dpi_info = img.info.get("dpi")
            mode = img.mode

            # 1. Format check
            inferred_format = expected_format
            if inferred_format is None:
                ext = file_path.suffix.lower()
                if ext in (".jpg", ".jpeg"):
                    inferred_format = "JPEG"
                elif ext == ".png":
                    inferred_format = "PNG"

            if inferred_format is not None:
                fmt_pass = actual_format == inferred_format
                fmt_expected = inferred_format
            else:
                fmt_pass = actual_format in ("JPEG", "PNG")
                fmt_expected = "JPEG or PNG"

            checks.append(
                {
                    "name": "format",
                    "passed": fmt_pass,
                    "expected": fmt_expected,
                    "actual": actual_format,
                }
            )

            # 2. Pixel dimensions check
            dim_pass = actual_w == expected_w and actual_h == expected_h
            checks.append(
                {
                    "name": "dimensions",
                    "passed": dim_pass,
                    "expected": f"{expected_w}x{expected_h}",
                    "actual": f"{actual_w}x{actual_h}",
                }
            )

            # 3. DPI check (both X and Y axes)
            if isinstance(dpi_info, (tuple, list)) and len(dpi_info) >= 2:
                dpi_x = float(dpi_info[0])
                dpi_y = float(dpi_info[1])
                dpi_pass = (
                    abs(dpi_x - expected_dpi) <= DPI_TOLERANCE
                    and abs(dpi_y - expected_dpi) <= DPI_TOLERANCE
                )
                dpi_actual = f"{round(dpi_x, 2)}x{round(dpi_y, 2)}"
            else:
                dpi_pass = False
                dpi_actual = "missing"

            checks.append(
                {
                    "name": "dpi",
                    "passed": dpi_pass,
                    "expected": f"{expected_dpi}x{expected_dpi}",
                    "actual": dpi_actual,
                }
            )

            # 4. File size <= max KB check
            size_pass = size_bytes <= max_bytes
            checks.append(
                {
                    "name": "file_size",
                    "passed": size_pass,
                    "expected": f"<= {max_kb} KB ({max_bytes} B)",
                    "actual": f"{size_kb} KB ({size_bytes} B)",
                }
            )

            # 5. Corner background pixels within +-3 per channel
            corners = [
                ("top_left", (0, 0)),
                ("top_right", (actual_w - 1, 0)),
                ("bottom_left", (0, actual_h - 1)),
                ("bottom_right", (actual_w - 1, actual_h - 1)),
            ]

            alpha_ok = True
            alpha_failures: list[str] = []
            if "A" in mode:
                rgba = img.convert("RGBA")
                for cname, (cx, cy) in corners:
                    _, _, _, a = rgba.getpixel((cx, cy))
                    if a < 252:
                        alpha_ok = False
                        alpha_failures.append(f"{cname}: alpha={a}")

            rgb = img.convert("RGB")
            corner_details: dict[str, list[int]] = {}
            max_channel_diff = 0
            corner_rgb_ok = True
            for cname, (cx, cy) in corners:
                px = rgb.getpixel((cx, cy))
                corner_details[cname] = list(px)
                diff = max(abs(px[i] - expected_bg[i]) for i in range(3))
                if diff > max_channel_diff:
                    max_channel_diff = diff
                if diff > CHANNEL_TOLERANCE:
                    corner_rgb_ok = False

            bg_pass = alpha_ok and corner_rgb_ok
            actual_bg_str = ", ".join(f"{k}={tuple(v)}" for k, v in corner_details.items())
            if alpha_failures:
                actual_bg_str = f"non-opaque alpha ({', '.join(alpha_failures)}); {actual_bg_str}"

            checks.append(
                {
                    "name": "corner_background",
                    "passed": bg_pass,
                    "expected": f"{preset.background_hex} {expected_bg} (+-{CHANNEL_TOLERANCE}/ch)",
                    "actual": actual_bg_str,
                    "max_channel_diff": max_channel_diff,
                    "corners": corner_details,
                }
            )

    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return {
            "passed": False,
            "file": str(file_path),
            "preset": preset.id,
            "error": f"Failed to decode image: {exc}",
            "checks": [
                {
                    "name": "image_decode",
                    "passed": False,
                    "expected": "valid JPEG or PNG image",
                    "actual": str(exc),
                }
            ],
        }

    overall_pass = all(c["passed"] for c in checks)
    return {
        "passed": overall_pass,
        "file": str(file_path),
        "preset": preset.id,
        "preset_label": preset.label,
        "expected_dpi": expected_dpi,
        "max_kb": max_kb,
        "checks": checks,
    }


def print_table(result: dict[str, Any]) -> None:
    status = "PASS" if result["passed"] else "FAIL"
    print(f"[{status}] {result['file']} (preset: {result['preset']})")
    if "error" in result and result["error"]:
        print(f"  Error: {result['error']}")
    print(f"  {'Check':<20} {'Status':<8} {'Expected':<34} {'Actual'}")
    print(f"  {'-' * 20} {'-' * 8} {'-' * 34} {'-' * 34}")
    for c in result["checks"]:
        c_status = "PASS" if c["passed"] else "FAIL"
        print(f"  {c['name']:<20} {c_status:<8} {str(c['expected']):<34} {c['actual']}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify rendered passport photo output against preset specifications."
    )
    parser.add_argument("file", type=Path, help="Path to the output image file to verify.")
    parser.add_argument(
        "--preset",
        required=True,
        help="Preset ID in snake_case or kebab-case (e.g., india_passport or india-passport).",
    )
    parser.add_argument(
        "--format",
        dest="fmt",
        default=None,
        help="Expected output format: jpg or png.",
    )
    parser.add_argument(
        "--dpi",
        type=int,
        default=None,
        help="Expected DPI in both axes (defaults to preset defaultDpi, usually 300).",
    )
    parser.add_argument(
        "--max-kb",
        type=int,
        default=None,
        help="Maximum allowed file size in KB (defaults to preset defaultMaxSizeKb).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit structured JSON output instead of a human-readable table.",
    )

    args = parser.parse_args(argv)

    norm_id = normalize_preset_id(args.preset)
    preset = PRESETS.get(norm_id)
    if preset is None:
        valid_ids = ", ".join(sorted(PRESETS.keys()))
        err_payload = {
            "passed": False,
            "file": str(args.file),
            "preset": args.preset,
            "error": f"Unknown preset '{args.preset}'. Valid presets: {valid_ids}",
            "checks": [],
        }
        if args.json:
            print(json.dumps(err_payload, indent=2))
        else:
            print(f"[FAIL] {err_payload['error']}", file=sys.stderr)
        return 1

    try:
        expected_format = normalize_format(args.fmt)
    except ValueError as exc:
        err_payload = {
            "passed": False,
            "file": str(args.file),
            "preset": preset.id,
            "error": str(exc),
            "checks": [],
        }
        if args.json:
            print(json.dumps(err_payload, indent=2))
        else:
            print(f"[FAIL] {exc}", file=sys.stderr)
        return 1

    expected_dpi = args.dpi if args.dpi is not None else preset.default_dpi
    max_kb = args.max_kb if args.max_kb is not None else preset.default_max_kb

    if expected_dpi <= 0 or max_kb <= 0:
        err_msg = "--dpi and --max-kb must be positive integers"
        err_payload = {
            "passed": False,
            "file": str(args.file),
            "preset": preset.id,
            "error": err_msg,
            "checks": [],
        }
        if args.json:
            print(json.dumps(err_payload, indent=2))
        else:
            print(f"[FAIL] {err_msg}", file=sys.stderr)
        return 1

    result = verify_file(args.file, preset, expected_format, expected_dpi, max_kb)

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print_table(result)

    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
