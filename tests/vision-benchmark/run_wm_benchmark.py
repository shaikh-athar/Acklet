#!/usr/bin/env python3
"""
Runs Watermark Remover 50-image benchmark:
1. Detection test (sensitivity=high, useOcr=true): reports false positives on 30 clean images & hits/misses on 20 watermarked images.
2. Removal test: measures outside-mask exact pixel diff (on lossless PNG inputs), ROI PSNR & SSIM,
   and saves zoomed before/after side-by-side grids + JSON report into tests/vision-benchmark/reports/.
"""
from __future__ import annotations

import argparse
import io
import json
import time
import urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from skimage.metrics import peak_signal_noise_ratio as psnr
from skimage.metrics import structural_similarity as ssim

ROOT = Path(__file__).resolve().parent
MANIFEST_PATH = ROOT / "data" / "wm-remover-50" / "manifest.json"
REPORTS_DIR = ROOT / "reports"


def multipart_post(url: str, fields: dict[str, str], files: list[tuple[str, str, bytes, str]]) -> dict:
    boundary = "----AckletWmBenchBoundary9876"
    body = bytearray()
    for k, v in fields.items():
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    for field, fname, fbytes, mime in files:
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{field}"; filename="{fname}"\r\n'.encode())
        body.extend(f"Content-Type: {mime}\r\n\r\n".encode())
        body.extend(fbytes)
        body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode())

    req = urllib.request.Request(
        url,
        data=bytes(body),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_json(url: str) -> dict:
    with urllib.request.urlopen(url, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_bytes(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as resp:
        return resp.read()


def poll_until_done(base_url: str, job_id: str) -> dict:
    for _ in range(240):
        job = get_json(f"{base_url}/api/watermark-remover/jobs/{job_id}")
        if job["status"] in ("COMPLETED", "FAILED"):
            return job
        time.sleep(0.2)
    raise TimeoutError(f"Job timed out: {job_id}")


def box_iou(a: list[int], b: list[int]) -> float:
    ax1, ay1, aw, ah = a
    bx1, by1, bw, bh = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax1 + aw, bx1 + bw), min(ay1 + ah, by1 + bh)
    iw, ih = max(0, ix2 - ix1), max(0, iy2 - iy1)
    inter = iw * ih
    if inter == 0:
        return 0.0
    return inter / float(aw * ah + bw * bh - inter)


def boxes_overlap_ratio(gt: list[int], preds: list[dict]) -> float:
    gx1, gy1, gw, gh = gt
    mask_gt = np.zeros((max(gy1 + gh, 1), max(gx1 + gw, 1)), dtype=bool)
    mask_gt[gy1 : gy1 + gh, gx1 : gx1 + gw] = True
    for p in preds:
        px1, py1, pw, ph = int(p["x"]), int(p["y"]), int(p["width"]), int(p["height"])
        ix1, iy1 = max(gx1, px1), max(gy1, py1)
        ix2, iy2 = min(gx1 + gw, px1 + pw), min(gy1 + gh, py1 + ph)
        if ix2 > ix1 and iy2 > iy1:
            mask_gt[iy1:iy2, ix1:ix2] = False
    uncovered = int(mask_gt.sum())
    return 1.0 - uncovered / max(1, gw * gh)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--server", default="http://localhost:18080")
    parser.add_argument("--tag", default="baseline")
    parser.add_argument("--mode", choices=["detect-only", "full"], default="full")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text())
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    fp_cases = []
    miss_cases = []
    detect_rows = []

    for item in manifest:
        img_bytes = Path(item["input"]).read_bytes()
        mime = "image/jpeg" if item["format"] == "jpg" else "image/png"
        resp = multipart_post(
            f"{args.server}/api/watermark-remover/detect",
            {"useOcr": "true", "sensitivity": "high"},
            [("image", Path(item["input"]).name, img_bytes, mime)],
        )
        regions = resp.get("regions", [])
        if not item["has_watermark"]:
            if len(regions) > 0:
                fp_cases.append({"id": item["id"], "category": item["category"], "regions": regions})
            detect_rows.append({"id": item["id"], "has_watermark": False, "detected_count": len(regions)})
        else:
            cov = boxes_overlap_ratio(item["gt_box"], regions) if regions else 0.0
            if cov < 0.55:
                miss_cases.append({"id": item["id"], "category": item["category"], "coverage": round(cov, 3), "regions": regions})
            detect_rows.append({
                "id": item["id"],
                "has_watermark": True,
                "detected_count": len(regions),
                "gt_coverage": round(cov, 3),
            })

    det_summary = {
        "total_images": len(manifest),
        "clean_images": sum(1 for x in manifest if not x["has_watermark"]),
        "watermarked_images": sum(1 for x in manifest if x["has_watermark"]),
        "false_positive_images": len(fp_cases),
        "false_positive_regions": sum(len(x["regions"]) for x in fp_cases),
        "missed_watermarks": len(miss_cases),
        "fp_details": fp_cases,
        "miss_details": miss_cases,
    }

    rem_summary = {}
    zoom_pairs: list[tuple[Image.Image, Image.Image]] = []
    sea_rock_sky_pairs: list[tuple[str, Image.Image, Image.Image]] = []
    if args.mode == "full":
        roi_psnrs, roi_ssims, full_psnrs, full_ssims, ms_list = [], [], [], [], []
        max_outside_diffs_png = []
        pos_items = [x for x in manifest if x["has_watermark"]]
        for idx, item in enumerate(pos_items):
            img_bytes = Path(item["input"]).read_bytes()
            mask_bytes = Path(item["gt_mask"]).read_bytes()
            mime = "image/jpeg" if item["format"] == "jpg" else "image/png"
            t0 = time.perf_counter()
            job = multipart_post(
                f"{args.server}/api/watermark-remover/jobs",
                {"mode": "inpaint", "useOcr": "false", "sensitivity": "high", "outputFormat": item["format"]},
                [
                    ("images", Path(item["input"]).name, img_bytes, mime),
                    ("mask", Path(item["gt_mask"]).name, mask_bytes, "image/png"),
                ],
            )
            done = poll_until_done(args.server, job["jobId"])
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            assert done["status"] == "COMPLETED", f"Job failed for {item['id']}: {done}"

            res_bytes = get_bytes(args.server + done["items"][0]["resultUrl"])
            mask_used_bytes = get_bytes(args.server + done["items"][0]["maskUrl"])

            in_rgb = np.array(Image.open(io.BytesIO(img_bytes)).convert("RGB"), dtype=np.uint8)
            pred_rgb = np.array(Image.open(io.BytesIO(res_bytes)).convert("RGB"), dtype=np.uint8)
            gt_rgb = np.array(Image.open(item["gt_clean"]).convert("RGB"), dtype=np.uint8)
            mask_used = np.array(Image.open(io.BytesIO(mask_used_bytes)).convert("L"), dtype=np.uint8)

            # Check bit-exactness outside mask on lossless PNG inputs
            if item["format"] == "png":
                outside = mask_used == 0
                diff_out = int(np.max(np.abs(in_rgb[outside].astype(np.int16) - pred_rgb[outside].astype(np.int16)))) if np.any(outside) else 0
                max_outside_diffs_png.append(diff_out)

            # Compute ROI PSNR & SSIM around watermark box (+24px context)
            gx, gy, gw, gh = item["gt_box"]
            H, W = gt_rgb.shape[:2]
            rx1, ry1 = max(0, gx - 24), max(0, gy - 24)
            rx2, ry2 = min(W, gx + gw + 24), min(H, gy + gh + 24)
            crop_gt = gt_rgb[ry1:ry2, rx1:rx2]
            crop_pred = pred_rgb[ry1:ry2, rx1:rx2]
            crop_in = in_rgb[ry1:ry2, rx1:rx2]

            roi_psnrs.append(float(psnr(crop_gt, crop_pred, data_range=255)))
            roi_ssims.append(float(ssim(crop_gt, crop_pred, channel_axis=2, win_size=min(7, crop_gt.shape[0], crop_gt.shape[1]), data_range=255)))
            full_psnrs.append(float(psnr(gt_rgb, pred_rgb, data_range=255)))
            full_ssims.append(float(ssim(gt_rgb, pred_rgb, channel_axis=2, data_range=255)))
            ms_list.append(elapsed_ms)

            if idx in (0, 1, 2, 4, 8, 10):
                zoom_pairs.append((Image.fromarray(crop_in), Image.fromarray(crop_pred)))

            if item["id"] in ("pos_rocks_00", "pos_sea_02", "pos_sky_01"):
                sea_rock_sky_pairs.append((item["id"], Image.fromarray(crop_in), Image.fromarray(crop_pred)))

        if zoom_pairs:
            zw, zh = 360, 160
            grid = Image.new("RGB", (zw * 2 + 12, zh * len(zoom_pairs)), (20, 22, 28))
            for i, (a, b) in enumerate(zoom_pairs):
                grid.paste(a.resize((zw, zh), Image.Resampling.LANCZOS), (0, i * zh))
                grid.paste(b.resize((zw, zh), Image.Resampling.LANCZOS), (zw + 12, i * zh))
            grid.save(REPORTS_DIR / f"wm_50_{args.tag}_zoomed.png")

        # Also test real sea/rock + sky photo if present
        coastal_path = Path("/Users/ayaz/.gemini/antigravity/brain/41f6d19d-4cad-449d-a16f-09e6992bff40/.user_uploaded/media_1797941156901_8b6fb808.jpg")
        if coastal_path.exists():
            c_bytes = coastal_path.read_bytes()
            c_job = multipart_post(
                f"{args.server}/api/watermark-remover/jobs",
                {"mode": "inpaint", "useOcr": "true", "sensitivity": "high", "outputFormat": "jpg"},
                [("images", coastal_path.name, c_bytes, "image/jpeg")],
            )
            c_done = poll_until_done(args.server, c_job["jobId"])
            if c_done["status"] == "COMPLETED":
                c_res = get_bytes(args.server + c_done["items"][0]["resultUrl"])
                c_in = np.array(Image.open(io.BytesIO(c_bytes)).convert("RGB"))
                c_pred = np.array(Image.open(io.BytesIO(c_res)).convert("RGB"))
                ch, cw = c_in.shape[:2]
                y1, y2 = int(ch * 0.35), int(ch * 0.62)
                x1, x2 = int(cw * 0.22), int(cw * 0.80)
                sea_rock_sky_pairs.append(("coastal_real", Image.fromarray(c_in[y1:y2, x1:x2]), Image.fromarray(c_pred[y1:y2, x1:x2])))

        if sea_rock_sky_pairs:
            zw, zh = 460, 200
            grid2 = Image.new("RGB", (zw * 2 + 16, zh * len(sea_rock_sky_pairs)), (20, 22, 28))
            draw2 = ImageDraw.Draw(grid2)
            for i, (label, a, b) in enumerate(sea_rock_sky_pairs):
                grid2.paste(a.resize((zw, zh), Image.Resampling.LANCZOS), (0, i * zh))
                grid2.paste(b.resize((zw, zh), Image.Resampling.LANCZOS), (zw + 16, i * zh))
                draw2.text((8, i * zh + 6), f"{label} ORIG", fill=(255, 255, 0))
                draw2.text((zw + 24, i * zh + 6), f"{label} {args.tag}", fill=(120, 255, 160))
            grid2.save(REPORTS_DIR / f"wm_50_{args.tag}_sea_rock_sky_zoomed.png")

        rem_summary = {
            "count": len(pos_items),
            "avg_roi_psnr": round(float(np.mean(roi_psnrs)), 2),
            "avg_roi_ssim": round(float(np.mean(roi_ssims)), 4),
            "avg_full_psnr": round(float(np.mean(full_psnrs)), 2),
            "avg_full_ssim": round(float(np.mean(full_ssims)), 4),
            "max_outside_mask_diff_png": max(max_outside_diffs_png) if max_outside_diffs_png else None,
            "avg_ms": round(float(np.mean(ms_list)), 1),
        }

    report = {"tag": args.tag, "detection": det_summary, "removal": rem_summary}
    out_file = REPORTS_DIR / f"wm_50_{args.tag}.json"
    out_file.write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

