#!/usr/bin/env python3
"""Deterministic test fixture generator for tool-passport-photo.

Generates compact, reproducible test images across sizes, EXIF orientations (1-8),
color modes (RGB, RGBA with transparent corners, Grayscale L, CMYK), and invalid/corrupted
inputs while keeping total fixture size well under 200 KB.
"""

from __future__ import annotations

import argparse
import io
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

SEED = 42
FIXTURES_DIR = Path(__file__).resolve().parent


def draw_synthetic_portrait(img: Image.Image, fg_head: tuple[int, ...], fg_body: tuple[int, ...]) -> None:
    """Draw a minimal centered head-and-shoulders silhouette leaving clean background corners."""
    w, h = img.size
    draw = ImageDraw.Draw(img)
    cx, cy = w // 2, h // 2
    head_r = max(12, min(w, h) // 7)
    # Shoulders ellipse at bottom-center (stays inside central 60% width so corners stay pure bg)
    sw = max(20, min(w, h) // 4)
    sh = max(16, min(w, h) // 5)
    draw.ellipse(
        [cx - sw, cy + head_r // 2, cx + sw, cy + head_r // 2 + sh * 2],
        fill=fg_body,
    )
    # Head circle
    draw.ellipse(
        [cx - head_r, cy - head_r - head_r // 3, cx + head_r, cy + head_r - head_r // 3],
        fill=fg_head,
    )


def make_upright_exif_reference(width: int = 480, height: int = 360) -> Image.Image:
    """Create an asymmetric 4-quadrant reference image for unambiguous EXIF orientation checks.

    Upright layout:
      Top-Left:     Red   (220, 40, 40) with white circle marker
      Top-Right:    Green (40, 200, 40)
      Bottom-Left:  Blue  (40, 80, 220)
      Bottom-Right: Yellow (235, 215, 40)
    """
    img = Image.new("RGB", (width, height), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    hw, hh = width // 2, height // 2
    draw.rectangle([0, 0, hw - 1, hh - 1], fill=(220, 40, 40))
    draw.rectangle([hw, 0, width - 1, hh - 1], fill=(40, 200, 40))
    draw.rectangle([0, hh, hw - 1, height - 1], fill=(40, 80, 220))
    draw.rectangle([hw, hh, width - 1, height - 1], fill=(235, 215, 40))
    # Asymmetric white marker inside top-left quadrant
    m = max(8, min(hw, hh) // 5)
    draw.ellipse([m, m, m * 3, m * 3], fill=(255, 255, 255))
    return img


def generate_sizes(out_dir: Path) -> list[Path]:
    created: list[Path] = []

    # 1. 100x100 (too small)
    im_100 = Image.new("RGB", (100, 100), (255, 255, 255))
    draw_synthetic_portrait(im_100, (190, 140, 110), (45, 70, 120))
    p = out_dir / "size-100x100.png"
    im_100.save(p, format="PNG", optimize=True, compress_level=9)
    created.append(p)

    # 2. 800x600 standard RGB JPEG
    im_800 = Image.new("RGB", (800, 600), (255, 255, 255))
    draw_synthetic_portrait(im_800, (190, 140, 110), (45, 70, 120))
    p = out_dir / "size-800x600.jpg"
    im_800.save(p, format="JPEG", quality=85, optimize=True)
    created.append(p)

    # 3. 3000x4000 (12MP portrait, palette PNG for tiny footprint)
    im_3x4 = Image.new("RGB", (3000, 4000), (255, 255, 255))
    draw_synthetic_portrait(im_3x4, (190, 140, 110), (45, 70, 120))
    p = out_dir / "size-3000x4000.png"
    im_3x4.convert("P", palette=Image.Palette.ADAPTIVE, colors=16).save(
        p, format="PNG", optimize=True, compress_level=9
    )
    created.append(p)

    # 4. 8000x6000 (48MP memory-guard trigger, palette PNG with minimal marker for tiny footprint)
    im_8x6 = Image.new("RGB", (8000, 6000), (255, 255, 255))
    draw_8x6 = ImageDraw.Draw(im_8x6)
    draw_8x6.rectangle([3960, 2960, 4040, 3040], fill=(45, 70, 120))
    p = out_dir / "size-8000x6000.png"
    im_8x6.convert("P", palette=Image.Palette.ADAPTIVE, colors=4).save(
        p, format="PNG", optimize=True, compress_level=9
    )
    created.append(p)

    # 5. 12MP synthetic photo (4000x3000 JPEG) for perf tests
    im_12mp = Image.new("RGB", (4000, 3000), (255, 255, 255))
    draw_synthetic_portrait(im_12mp, (190, 140, 110), (45, 70, 120))
    p = out_dir / "perf-12mp-4000x3000.jpg"
    im_12mp.save(p, format="JPEG", quality=45, optimize=True)
    created.append(p)

    return created


def generate_exif_orientations(out_dir: Path) -> list[Path]:
    created: list[Path] = []
    upright = make_upright_exif_reference(480, 360)

    inverse_ops = {
        1: lambda im: im,
        2: lambda im: im.transpose(Image.Transpose.FLIP_LEFT_RIGHT),
        3: lambda im: im.transpose(Image.Transpose.ROTATE_180),
        4: lambda im: im.transpose(Image.Transpose.FLIP_TOP_BOTTOM),
        5: lambda im: im.transpose(Image.Transpose.TRANSPOSE),
        6: lambda im: im.transpose(Image.Transpose.ROTATE_90),
        7: lambda im: im.transpose(Image.Transpose.TRANSVERSE),
        8: lambda im: im.transpose(Image.Transpose.ROTATE_270),
    }

    for tag, transform in inverse_ops.items():
        stored = transform(upright)
        exif = Image.Exif()
        exif[0x0112] = tag
        p = out_dir / f"exif-orientation-{tag}.jpg"
        stored.save(p, format="JPEG", quality=90, optimize=True, exif=exif)

        # Self-verify round-trip with Pillow exif_transpose
        with Image.open(p) as check:
            transposed = ImageOps.exif_transpose(check)
            assert transposed.size == upright.size, f"EXIF {tag} size mismatch"
            for cx, cy in [(120, 90), (360, 90), (120, 270), (360, 270)]:
                diff = max(abs(a - b) for a, b in zip(upright.getpixel((cx, cy)), transposed.getpixel((cx, cy))))
                assert diff <= 5, f"EXIF {tag} quadrant color mismatch at {(cx, cy)}"
        created.append(p)

    return created


def generate_color_modes(out_dir: Path) -> list[Path]:
    created: list[Path] = []

    # RGB JPG
    im_rgb = Image.new("RGB", (600, 600), (255, 255, 255))
    draw_synthetic_portrait(im_rgb, (190, 140, 110), (45, 70, 120))
    p = out_dir / "color-rgb.jpg"
    im_rgb.save(p, format="JPEG", quality=85, optimize=True)
    created.append(p)

    # RGBA PNG with transparent corners (outer margin transparent, center opaque)
    im_rgba = Image.new("RGBA", (600, 600), (0, 0, 0, 0))
    draw_rgba = ImageDraw.Draw(im_rgba)
    # Opaque central portrait subject
    draw_rgba.ellipse([160, 310, 440, 560], fill=(45, 70, 120, 255))
    draw_rgba.ellipse([215, 130, 385, 300], fill=(190, 140, 110, 255))
    p = out_dir / "color-rgba-transparent.png"
    im_rgba.save(p, format="PNG", optimize=True, compress_level=9)
    created.append(p)

    # Grayscale (L) JPG & PNG
    im_l = Image.new("L", (600, 600), 255)
    draw_l = ImageDraw.Draw(im_l)
    draw_l.ellipse([160, 310, 440, 560], fill=65)
    draw_l.ellipse([215, 130, 385, 300], fill=145)
    p_l_jpg = out_dir / "color-grayscale-l.jpg"
    im_l.save(p_l_jpg, format="JPEG", quality=85, optimize=True)
    created.append(p_l_jpg)

    p_l_png = out_dir / "color-grayscale-l.png"
    im_l.save(p_l_png, format="PNG", optimize=True, compress_level=9)
    created.append(p_l_png)

    # CMYK JPG (white in CMYK is (0, 0, 0, 0))
    im_cmyk = Image.new("CMYK", (480, 480), (0, 0, 0, 0))
    draw_cmyk = ImageDraw.Draw(im_cmyk)
    draw_cmyk.ellipse([128, 248, 352, 448], fill=(180, 120, 0, 40))
    draw_cmyk.ellipse([172, 104, 308, 240], fill=(0, 80, 110, 20))
    p_cmyk = out_dir / "color-cmyk.jpg"
    im_cmyk.save(p_cmyk, format="JPEG", quality=80, optimize=True)
    created.append(p_cmyk)

    return created


def generate_invalid_fixtures(out_dir: Path) -> list[Path]:
    created: list[Path] = []

    # 1. Zero-byte file
    p_empty = out_dir / "invalid-zero-byte.jpg"
    p_empty.write_bytes(b"")
    created.append(p_empty)

    # 2. Unsupported .txt file
    p_txt = out_dir / "invalid-unsupported.txt"
    p_txt.write_text("This is not an image file.\n", encoding="utf-8")
    created.append(p_txt)

    # 3. Truncated / corrupted JPG (valid SOI + partial APP0, truncated before EOI)
    sample_jpg = io.BytesIO()
    Image.new("RGB", (64, 64), (255, 255, 255)).save(sample_jpg, format="JPEG")
    raw_jpg = sample_jpg.getvalue()
    p_bad_jpg = out_dir / "invalid-corrupted.jpg"
    p_bad_jpg.write_bytes(raw_jpg[:48] + bytes([random.randint(0, 255) for _ in range(16)]))
    created.append(p_bad_jpg)

    # 4. Truncated / corrupted PNG (valid PNG magic + truncated/garbled chunk)
    sample_png = io.BytesIO()
    Image.new("RGB", (64, 64), (255, 255, 255)).save(sample_png, format="PNG")
    raw_png = sample_png.getvalue()
    p_bad_png = out_dir / "invalid-corrupted.png"
    p_bad_png.write_bytes(raw_png[:24] + b"\xff\x00\xde\xad\xbe\xef")
    created.append(p_bad_png)

    return created


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate deterministic fixtures for tool-passport-photo.")
    parser.add_argument("--out-dir", type=Path, default=FIXTURES_DIR, help="Output directory for fixtures.")
    args = parser.parse_args()

    random.seed(SEED)
    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    files: list[Path] = []
    files.extend(generate_sizes(out_dir))
    files.extend(generate_exif_orientations(out_dir))
    files.extend(generate_color_modes(out_dir))
    files.extend(generate_invalid_fixtures(out_dir))

    total_bytes = sum(f.stat().st_size for f in files)
    print(f"Generated {len(files)} fixture files in {out_dir} (total: {total_bytes:,} bytes / {total_bytes / 1024:.2f} KB):")
    for f in sorted(files):
        print(f"  {f.name:<32} {f.stat().st_size:>8,} bytes")

    if total_bytes >= 200 * 1024:
        print(f"WARNING: Total fixture size {total_bytes} bytes exceeds 200 KB budget!")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
