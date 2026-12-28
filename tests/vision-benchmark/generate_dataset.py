#!/usr/bin/env python3
"""
Deterministic benchmark dataset generator (60 images per tool with ground truth):
- Background Remover (60): portrait (15), product (15), hair (15), text-heavy (15)
- Watermark Remover (60): corner-logo (15), text-watermark (15), semi-transparent (15), complex-texture (15)
"""
from __future__ import annotations

import json
import os
import random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_ROOT = Path(__file__).resolve().parent / "data"


def make_textured_bg(w: int, h: int, rng: random.Random, complex_tex: bool = False) -> Image.Image:
    arr = np.zeros((h, w, 3), dtype=np.float32)
    c1 = np.array([rng.randint(30, 210), rng.randint(30, 210), rng.randint(30, 210)], dtype=np.float32)
    c2 = np.array([rng.randint(30, 210), rng.randint(30, 210), rng.randint(30, 210)], dtype=np.float32)
    gy = np.linspace(0, 1, h)[:, None, None]
    arr[:] = c1 * (1 - gy) + c2 * gy
    if complex_tex:
        gx = np.linspace(0, 12 * np.pi, w)[None, :, None]
        gy2 = np.linspace(0, 12 * np.pi, h)[:, None, None]
        arr += 28.0 * np.sin(gx) * np.cos(gy2)
        noise = np.random.default_rng(rng.randint(0, 99999)).normal(0, 14, (h, w, 3))
        arr += noise
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, mode="RGB")


def generate_bg_dataset(count_per_cat: int = 15) -> list[dict]:
    bg_dir = OUT_ROOT / "bg-remover"
    (bg_dir / "inputs").mkdir(parents=True, exist_ok=True)
    (bg_dir / "gt_alpha").mkdir(parents=True, exist_ok=True)

    categories = ["portrait", "product", "hair", "text-heavy"]
    manifest = []
    rng = random.Random(42)

    for cat in categories:
        for i in range(count_per_cat):
            w, h = 512, 512
            bg = make_textured_bg(w, h, rng, complex_tex=(cat == "text-heavy"))
            fg = Image.new("RGB", (w, h), (0, 0, 0))
            alpha = Image.new("L", (w, h), 0)
            dfg = ImageDraw.Draw(fg)
            da = ImageDraw.Draw(alpha)

            fg_col = (rng.randint(40, 230), rng.randint(40, 230), rng.randint(40, 230))
            accent = (rng.randint(40, 230), rng.randint(40, 230), rng.randint(40, 230))

            if cat == "portrait":
                # Head + shoulders silhouette
                dfg.ellipse((190, 95, 322, 235), fill=fg_col)
                da.ellipse((190, 95, 322, 235), fill=255)
                dfg.pieslice((115, 225, 397, 540), 180, 360, fill=accent)
                da.pieslice((115, 225, 397, 540), 180, 360, fill=255)
            elif cat == "product":
                # Bottle/box product with sharp edges
                dfg.rounded_rectangle((176, 130, 336, 420), radius=24, fill=fg_col)
                da.rounded_rectangle((176, 130, 336, 420), radius=24, fill=255)
                dfg.rectangle((226, 80, 286, 134), fill=accent)
                da.rectangle((226, 80, 286, 134), fill=255)
            elif cat == "hair":
                # Core subject + fine stray hair strands at boundary
                dfg.ellipse((170, 140, 342, 340), fill=fg_col)
                da.ellipse((170, 140, 342, 340), fill=255)
                for s in range(36):
                    ang = (s / 36.0) * 2.0 * np.pi
                    x1 = int(256 + np.cos(ang) * 78)
                    y1 = int(240 + np.sin(ang) * 90)
                    x2 = int(256 + np.cos(ang) * rng.randint(120, 165))
                    y2 = int(240 + np.sin(ang) * rng.randint(130, 175))
                    dfg.line((x1, y1, x2, y2), fill=fg_col, width=2)
                    da.line((x1, y1, x2, y2), fill=200, width=2)
                alpha = alpha.filter(ImageFilter.GaussianBlur(0.6))
            else:
                # Text-heavy foreground poster/card
                dfg.rectangle((100, 110, 412, 402), fill=(245, 246, 250))
                da.rectangle((100, 110, 412, 402), fill=255)
                font = ImageFont.load_default()
                for row in range(6):
                    dfg.text((125, 135 + row * 40), f"ACKLET PRODUCT #{i:02d} SPEC", fill=(25, 35, 55), font=font)

            comp = Image.composite(fg, bg, alpha)
            sample_id = f"bg_{cat}_{i:02d}"
            in_path = bg_dir / "inputs" / f"{sample_id}.png"
            gt_path = bg_dir / "gt_alpha" / f"{sample_id}.png"
            comp.save(in_path)
            alpha.save(gt_path)
            manifest.append({"id": sample_id, "category": cat, "input": str(in_path), "gt_alpha": str(gt_path)})
    return manifest


def generate_wm_dataset(count_per_cat: int = 15) -> list[dict]:
    wm_dir = OUT_ROOT / "wm-remover"
    (wm_dir / "inputs").mkdir(parents=True, exist_ok=True)
    (wm_dir / "gt_clean").mkdir(parents=True, exist_ok=True)
    (wm_dir / "masks").mkdir(parents=True, exist_ok=True)

    categories = ["corner-logo", "text-watermark", "semi-transparent", "complex-texture"]
    manifest = []
    rng = random.Random(101)
    font = ImageFont.load_default()

    for cat in categories:
        for i in range(count_per_cat):
            w, h = 640, 480
            clean = make_textured_bg(w, h, rng, complex_tex=(cat == "complex-texture"))
            dc = ImageDraw.Draw(clean)
            # Draw clean scene object so PSNR/SSIM tests preservation
            dc.ellipse((90, 80, 260, 250), fill=(rng.randint(50, 200), rng.randint(50, 200), rng.randint(50, 200)))

            overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            mask = Image.new("L", (w, h), 0)
            do = ImageDraw.Draw(overlay)
            dm = ImageDraw.Draw(mask)

            if cat == "corner-logo":
                box = (w - 140, h - 70, w - 20, h - 20)
                do.rounded_rectangle(box, radius=8, fill=(255, 255, 255, 235))
                do.text((w - 125, h - 52), f"LOGO {i}", fill=(20, 40, 90, 255), font=font)
                dm.rectangle(box, fill=255)
            elif cat == "text-watermark":
                box = (w - 230, h - 55, w - 20, h - 18)
                do.text((w - 215, h - 44), "COPYRIGHT ACKLET", fill=(255, 255, 255, 230), font=font)
                dm.rectangle(box, fill=255)
            elif cat == "semi-transparent":
                box = (180, 190, 460, 260)
                do.rectangle(box, fill=(255, 255, 255, 110))
                do.text((220, 218), "WATERMARK PREVIEW", fill=(240, 240, 240, 150), font=font)
                dm.rectangle(box, fill=255)
            else:
                box = (200, 170, 420, 270)
                do.text((220, 210), "STOCK SAMPLE", fill=(255, 255, 255, 210), font=font)
                dm.rectangle(box, fill=255)

            watermarked = Image.alpha_composite(clean.convert("RGBA"), overlay).convert("RGB")
            sample_id = f"wm_{cat}_{i:02d}"
            in_path = wm_dir / "inputs" / f"{sample_id}.png"
            gt_path = wm_dir / "gt_clean" / f"{sample_id}.png"
            mask_path = wm_dir / "masks" / f"{sample_id}.png"
            watermarked.save(in_path)
            clean.save(gt_path)
            mask.save(mask_path)
            manifest.append({
                "id": sample_id,
                "category": cat,
                "input": str(in_path),
                "gt_clean": str(gt_path),
                "mask": str(mask_path),
            })
    return manifest


def main() -> None:
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    bg = generate_bg_dataset(15)
    wm = generate_wm_dataset(15)
    manifest = {"background_remover": bg, "watermark_remover": wm}
    (OUT_ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Generated {len(bg)} Background Remover images and {len(wm)} Watermark Remover images under {OUT_ROOT}")


if __name__ == "__main__":
    main()
