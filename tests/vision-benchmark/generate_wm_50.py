#!/usr/bin/env python3
"""
Deterministic 50-image benchmark generator for Watermark Remover accuracy & removal quality:
- 30 no-watermark negative images across: sky (6), sea (6), rocks (6), portraits (6), product (3), text-heavy (3)
- 20 watermarked positive images across: coastal sunset, sky, sea, rocks, portrait, product
  covering thin (<6px) & thick (>=6px) strokes, opaque & semi-transparent overlays, corner URLs, and center stamps.
"""
from __future__ import annotations

import json
import random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_ROOT = Path(__file__).resolve().parent / "data" / "wm-remover-50"

FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FONT_BLACK = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
FONT_REG = "/System/Library/Fonts/Helvetica.ttc"


def load_font(path: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def make_sky_scene(w: int, h: int, rng: random.Random) -> Image.Image:
    y = np.linspace(0, 1, h)[:, None, None]
    x = np.linspace(0, 1, w)[None, :, None]
    top = np.array([rng.randint(35, 90), rng.randint(55, 130), rng.randint(120, 210)], dtype=np.float32)
    bot = np.array([rng.randint(185, 248), rng.randint(135, 200), rng.randint(160, 230)], dtype=np.float32)
    arr = top * (1 - y) + bot * y
    # Multi-octave smooth cloud wisps
    cloud = (
        np.sin(x * 7.0 + rng.uniform(0, 6)) * np.cos(y * 5.0 + rng.uniform(0, 6)) * 22.0
        + np.sin(x * 19.0 + y * 13.0) * 10.0
    )
    arr = np.clip(arr + cloud, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB").filter(ImageFilter.GaussianBlur(1.4))
    return img


def make_sea_scene(w: int, h: int, rng: random.Random) -> Image.Image:
    horizon = int(h * rng.uniform(0.36, 0.52))
    sky = np.array(make_sky_scene(w, horizon, rng), dtype=np.float32)
    sea_h = h - horizon
    yy = np.linspace(0, 1, sea_h)[:, None, None]
    xx = np.linspace(0, 1, w)[None, :, None]
    deep = np.array([rng.randint(25, 75), rng.randint(60, 125), rng.randint(105, 165)], dtype=np.float32)
    near = np.array([rng.randint(85, 155), rng.randint(125, 185), rng.randint(175, 220)], dtype=np.float32)
    sea = deep * (1 - yy) + near * yy
    ripples = np.sin(yy * (45 + yy * 35) + np.sin(xx * 18.0) * 2.5) * (8.0 + 14.0 * yy)
    sea = np.clip(sea + ripples, 0, 255)
    combined = np.vstack([sky, sea]).astype(np.uint8)
    return Image.fromarray(combined, mode="RGB")


def make_rocks_scene(w: int, h: int, rng: random.Random) -> Image.Image:
    base = np.array(make_sea_scene(w, h, rng), dtype=np.float32)
    np_rng = np.random.default_rng(rng.randint(1, 99999))
    # Craggy rocky headland on right and rocky foreground band across bottom (matches coastal rock texture)
    yy, xx = np.mgrid[0:h, 0:w]
    cliff_profile = h * (0.48 + 0.14 * np.sin(xx / 95.0 + 1.2) - 0.18 * np.maximum(0, (xx - w * 0.42) / (w * 0.58)))
    bottom_rocks = h * (0.80 - 0.08 * np.sin(xx / 60.0 + 0.4))
    rock_mask = (yy >= cliff_profile) | (yy >= bottom_rocks)

    coarse = np_rng.normal(0, 28, (h // 4, w // 4, 1)).astype(np.float32)
    coarse_full = np.array(Image.fromarray(np.clip(coarse[:, :, 0] + 128, 0, 255).astype(np.uint8)).resize((w, h), Image.BILINEAR), dtype=np.float32) - 128.0
    fine = np_rng.normal(0, 14, (h, w)).astype(np.float32)
    rock_shade = 58.0 + coarse_full * 0.9 + fine
    for c, tint in enumerate((0.92, 0.88, 0.94)):
        base[:, :, c] = np.where(rock_mask, np.clip(rock_shade * tint, 12, 165), base[:, :, c])
    return Image.fromarray(base.astype(np.uint8), mode="RGB")


def make_portrait_scene(w: int, h: int, rng: random.Random) -> Image.Image:
    bg = np.zeros((h, w, 3), dtype=np.float32)
    c1 = np.array([115.0, 118.0, 124.0])
    c2 = np.array([175.0, 165.0, 152.0])
    gx = np.linspace(0, 1, w)[None, :, None]
    bg[:] = c1 * (1 - gx) + c2 * gx
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(img)

    cx, cy = w // 2, int(h * 0.42)
    skin = (rng.randint(185, 225), rng.randint(138, 175), rng.randint(108, 145))
    shirt = (rng.randint(15, 45), rng.randint(55, 95), rng.randint(105, 160))
    desk_y = int(h * 0.78)

    # Torso / shirt + arms
    d.pieslice((cx - 140, cy + 75, cx + 140, h + 80), 180, 360, fill=shirt)
    # White/light desk foreground
    d.rectangle((0, desk_y, w, h), fill=(228, 229, 232))
    # Folded hands overlapping desk
    d.ellipse((cx - 48, desk_y - 24, cx + 48, desk_y + 28), fill=skin)
    # Head + hair + eyes/brows/mouth
    d.ellipse((cx - 56, cy - 72, cx + 56, cy + 72), fill=skin)
    d.chord((cx - 58, cy - 78, cx + 58, cy + 10), 180, 360, fill=(24, 24, 28))
    d.ellipse((cx - 26, cy - 12, cx - 12, cy - 2), fill=(30, 26, 24))
    d.ellipse((cx + 12, cy - 12, cx + 26, cy - 2), fill=(30, 26, 24))
    d.arc((cx - 32, cy - 24, cx - 8, cy - 12), 180, 360, fill=(32, 26, 24), width=3)
    d.arc((cx + 8, cy - 24, cx + 32, cy - 12), 180, 360, fill=(32, 26, 24), width=3)
    d.arc((cx - 18, cy + 20, cx + 18, cy + 36), 10, 170, fill=(130, 62, 62), width=3)
    return img.filter(ImageFilter.GaussianBlur(0.4))


def make_product_scene(w: int, h: int, rng: random.Random) -> Image.Image:
    y = np.linspace(0, 1, h)[:, None, None]
    arr = np.broadcast_to(np.clip(236.0 - y * 36.0, 0, 255), (h, w, 3)).astype(np.uint8)
    img = Image.fromarray(arr)
    d = ImageDraw.Draw(img)
    col = (rng.randint(35, 95), rng.randint(85, 165), rng.randint(155, 225))
    bx1, by1, bx2, by2 = w // 2 - 90, h // 2 - 140, w // 2 + 90, h // 2 + 150
    d.rounded_rectangle((bx1, by1, bx2, by2), radius=24, fill=col, outline=(255, 255, 255), width=3)
    d.rectangle((w // 2 - 34, by1 - 44, w // 2 + 34, by1 + 4), fill=(32, 36, 44))
    d.rounded_rectangle((bx1 + 22, by1 + 55, bx2 - 22, by2 - 55), radius=12, fill=(246, 248, 252))
    return img


def make_text_heavy_scene(w: int, h: int, rng: random.Random) -> Image.Image:
    img = Image.new("RGB", (w, h), (246, 247, 250))
    d = ImageDraw.Draw(img)
    d.rectangle((48, 40, w - 48, h - 40), fill=(255, 255, 255), outline=(215, 220, 230), width=2)
    f_hdr = load_font(FONT_BOLD, 24)
    f_body = load_font(FONT_REG, 15)
    d.text((78, 72), "Annual Technical Specification Report", fill=(24, 30, 42), font=f_hdr)
    lines = [
        "1. Measurements recorded under calibrated studio lighting across all test panels.",
        "2. Luminance stability remains within 1.2 percent across full dynamic range sweeps.",
        "3. Compression quality factor set to preserve fine typography and tabular contours.",
        "4. Natural scene regions contain sky gradients, sea ripples, and coastal cliff stone.",
        "5. Reference verification checks boundary continuity and pixel exactness outside mask.",
        "6. Automated inspection flags only intentional semi-transparent or corner marks.",
        "7. Paragraph body spacing follows standard editorial column margins without overlay.",
        "8. Document footer shows revision identifier and calibration summary table.",
    ]
    for idx, line in enumerate(lines):
        d.text((78, 128 + idx * 38), line, fill=(55, 65, 81), font=f_body)
    return img


def render_watermark(
    clean: Image.Image,
    text: str,
    font_size: int,
    pos: str,
    rgba: tuple[int, int, int, int],
    bold: bool = True,
) -> tuple[Image.Image, Image.Image, list[int]]:
    w, h = clean.size
    font = load_font(FONT_BLACK if bold and font_size >= 40 else (FONT_BOLD if bold else FONT_REG), font_size)
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    mask = Image.new("L", (w, h), 0)
    do = ImageDraw.Draw(overlay)
    dm = ImageDraw.Draw(mask)

    tb = do.textbbox((0, 0), text, font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    if pos == "center":
        tx, ty = (w - tw) // 2 - tb[0], (h - th) // 2 - tb[1]
    elif pos == "bottom-right":
        tx, ty = w - tw - 28 - tb[0], h - th - 24 - tb[1]
    elif pos == "bottom-left":
        tx, ty = 28 - tb[0], h - th - 24 - tb[1]
    elif pos == "top-right":
        tx, ty = w - tw - 28 - tb[0], 24 - tb[1]
    else:
        tx, ty = (w - tw) // 2 - tb[0], int(h * 0.65) - tb[1]

    do.text((tx, ty), text, fill=rgba, font=font)
    dm.text((tx, ty), text, fill=255, font=font)

    actual = overlay.getbbox() or (0, 0, 1, 1)
    gx1, gy1, gx2, gy2 = actual
    watermarked = Image.alpha_composite(clean.convert("RGBA"), overlay).convert("RGB")
    return watermarked, mask, [gx1, gy1, gx2 - gx1, gy2 - gy1]


def main() -> None:
    (OUT_ROOT / "inputs").mkdir(parents=True, exist_ok=True)
    (OUT_ROOT / "gt_clean").mkdir(parents=True, exist_ok=True)
    (OUT_ROOT / "gt_masks").mkdir(parents=True, exist_ok=True)

    rng = random.Random(2026)
    manifest: list[dict] = []

    neg_specs = (
        [("sky", make_sky_scene)] * 6
        + [("sea", make_sea_scene)] * 6
        + [("rocks", make_rocks_scene)] * 6
        + [("portraits", make_portrait_scene)] * 6
        + [("product", make_product_scene)] * 3
        + [("text-heavy", make_text_heavy_scene)] * 3
    )

    for idx, (cat, fn) in enumerate(neg_specs):
        w, h = 800, 560
        img = fn(w, h, rng)
        fmt = "jpg" if idx % 3 == 0 else "png"
        sample_id = f"neg_{cat}_{idx:02d}"
        in_path = OUT_ROOT / "inputs" / f"{sample_id}.{fmt}"
        gt_path = OUT_ROOT / "gt_clean" / f"{sample_id}.png"
        if fmt == "jpg":
            img.save(in_path, quality=95)
        else:
            img.save(in_path)
        img.save(gt_path)
        manifest.append({
            "id": sample_id,
            "category": cat,
            "has_watermark": False,
            "format": fmt,
            "input": str(in_path),
            "gt_clean": str(gt_path),
        })

    wm_configs = [
        ("rocks", "Copyright", 58, "center", (255, 255, 255, 165), True),
        ("sky", "Copyright", 52, "center", (255, 255, 255, 175), True),
        ("sea", "WATERMARK", 46, "center", (255, 255, 255, 155), True),
        ("rocks", "SAMPLE PHOTO", 42, "bottom-center", (255, 255, 255, 185), True),
        ("portraits", "PREVIEW", 48, "center", (255, 255, 255, 145), True),
        ("portraits", "acklet.com", 24, "bottom-right", (255, 255, 255, 220), True),
        ("sky", "© ACKLET STUDIO", 22, "bottom-right", (255, 255, 255, 225), False),
        ("sea", "DO NOT COPY", 34, "center", (255, 255, 255, 180), True),
        ("product", "DRAFT ONLY", 40, "center", (30, 40, 55, 140), True),
        ("product", "CONFIDENTIAL", 26, "top-right", (220, 45, 45, 200), True),
        ("rocks", "Copyright 2026", 32, "bottom-left", (255, 255, 255, 210), True),
        ("sky", "PROOF", 62, "center", (255, 255, 255, 130), True),
        ("sea", "stockpreview.io", 20, "bottom-right", (255, 255, 255, 230), False),
        ("portraits", "WATERMARK", 38, "bottom-center", (255, 255, 255, 190), True),
        ("rocks", "NO REUSE", 44, "center", (245, 245, 245, 165), True),
        ("sky", "SAMPLE", 50, "center", (24, 32, 48, 135), True),
        ("sea", "COPYRIGHT", 44, "center", (255, 255, 255, 160), True),
        ("product", "acklet.com", 20, "bottom-left", (35, 45, 65, 220), False),
        ("portraits", "DEMO IMAGE", 36, "top-right", (255, 255, 255, 215), True),
        ("rocks", "PREVIEW", 54, "center", (255, 255, 255, 150), True),
    ]

    scene_fns = {
        "sky": make_sky_scene,
        "sea": make_sea_scene,
        "rocks": make_rocks_scene,
        "portraits": make_portrait_scene,
        "product": make_product_scene,
    }

    for idx, (cat, text, fsize, pos, col, bold) in enumerate(wm_configs):
        w, h = 800, 560
        clean = scene_fns[cat](w, h, rng)
        watermarked, mask, box = render_watermark(clean, text, fsize, pos, col, bold=bold)
        fmt = "jpg" if idx % 3 == 0 else "png"
        sample_id = f"pos_{cat}_{idx:02d}"
        in_path = OUT_ROOT / "inputs" / f"{sample_id}.{fmt}"
        gt_path = OUT_ROOT / "gt_clean" / f"{sample_id}.png"
        mask_path = OUT_ROOT / "gt_masks" / f"{sample_id}.png"
        if fmt == "jpg":
            watermarked.save(in_path, quality=96)
        else:
            watermarked.save(in_path)
        clean.save(gt_path)
        mask.save(mask_path)
        manifest.append({
            "id": sample_id,
            "category": cat,
            "has_watermark": True,
            "format": fmt,
            "text": text,
            "font_size": fsize,
            "gt_box": box,
            "input": str(in_path),
            "gt_clean": str(gt_path),
            "gt_mask": str(mask_path),
        })

    (OUT_ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Generated {len(manifest)} watermark benchmark images under {OUT_ROOT}")


if __name__ == "__main__":
    main()
