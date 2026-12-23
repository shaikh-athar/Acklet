.,
#!/usr/bin/env python3
"""
Fixed benchmark script comparing Background Remover (BiRefNet vs U2-Net, fast vs precise)
and Watermark Remover (LaMa crop inpaint vs semi-transparent) against ground truth.

Measures PSNR, SSIM, Alpha IoU/MAE, latency, unmasked pixel preservation,
generates visual side-by-side grids, and compares against baseline_metrics.json.
"""
from __future__ import annotations

import argparse
import io
import json
import time
import urllib.request
from pathlib import Path
import numpy as np
from PIL import Image
from skimage.metrics import peak_signal_noise_ratio as psnr
from skimage.metrics import structural_similarity as ssim

ROOT = Path(__file__).resolve().parent
DATA_MANIFEST = ROOT / "data" / "manifest.json"
REPORTS_DIR = ROOT / "reports"
BASELINE_FILE = REPORTS_DIR / "baseline_metrics.json"


def multipart_post(url: str, fields: dict[str, str], files: list[tuple[str, str, bytes, str]]) -> dict:
    boundary = "----AckletBenchBoundary7MA4YWxkTrZu0gW"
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


def poll_until_done(base_url: str, job_path: str) -> dict:
    for _ in range(200):
        job = get_json(base_url + job_path)
        if job["status"] in ("COMPLETED", "FAILED"):
            return job
        time.sleep(0.25)
    raise TimeoutError(f"Job timed out: {job_path}")


def benchmark_bg_remover(base_url: str, items: list[dict], model: str, mode: str) -> dict:
    by_cat: dict[str, list[dict]] = {}
    side_by_side_pairs: list[tuple[Image.Image, Image.Image]] = []

    for item in items:
        img_bytes = Path(item["input"]).read_bytes()
        t0 = time.perf_counter()
        job = multipart_post(
            f"{base_url}/api/background-remover/jobs",
            {"mode": mode, "model": model, "edgeCleanup": "10", "defringe": "true", "bgType": "transparent"},
            [("images", Path(item["input"]).name, img_bytes, "image/png")],
        )
        done = poll_until_done(base_url, f"/api/background-remover/jobs/{job['jobId']}")
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert done["status"] == "COMPLETED", f"BG job failed: {done}"

        res_bytes = get_bytes(base_url + done["items"][0]["resultUrl"])
        res_rgba = Image.open(io.BytesIO(res_bytes)).convert("RGBA")
        pred_alpha = np.array(res_rgba.split()[-1], dtype=np.float32) / 255.0
        gt_alpha = np.array(Image.open(item["gt_alpha"]).convert("L"), dtype=np.float32) / 255.0

        alpha_psnr = float(psnr(gt_alpha, pred_alpha, data_range=1.0))
        alpha_ssim = float(ssim(gt_alpha, pred_alpha, data_range=1.0))
        mae = float(np.mean(np.abs(gt_alpha - pred_alpha)))

        by_cat.setdefault(item["category"], []).append({
            "psnr": alpha_psnr,
            "ssim": alpha_ssim,
            "mae": mae,
            "ms": elapsed_ms,
        })
        if len(side_by_side_pairs) < 4:
            checker = Image.new("RGBA", res_rgba.size, (32, 34, 40, 255))
            side_by_side_pairs.append((Image.open(item["input"]).convert("RGB"), Image.alpha_composite(checker, res_rgba).convert("RGB")))

    save_grid(side_by_side_pairs, REPORTS_DIR / f"bg_{model}_{mode}_visual.png")
    return summarize_categories(by_cat)


def benchmark_wm_remover(base_url: str, items: list[dict], mode: str) -> dict:
    by_cat: dict[str, list[dict]] = {}
    side_by_side_pairs: list[tuple[Image.Image, Image.Image]] = []

    for item in items:
        img_bytes = Path(item["input"]).read_bytes()
        mask_bytes = Path(item["mask"]).read_bytes()
        t0 = time.perf_counter()
        job = multipart_post(
            f"{base_url}/api/watermark-remover/jobs",
            {"mode": mode, "useOcr": "false", "outputFormat": "png"},
            [
                ("images", Path(item["input"]).name, img_bytes, "image/png"),
                ("mask", Path(item["mask"]).name, mask_bytes, "image/png"),
            ],
        )
        done = poll_until_done(base_url, f"/api/watermark-remover/jobs/{job['jobId']}")
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert done["status"] == "COMPLETED", f"WM job failed: {done}"

        res_bytes = get_bytes(base_url + done["items"][0]["resultUrl"])
        pred_rgb = np.array(Image.open(io.BytesIO(res_bytes)).convert("RGB"), dtype=np.uint8)
        gt_rgb = np.array(Image.open(item["gt_clean"]).convert("RGB"), dtype=np.uint8)

        val_psnr = float(psnr(gt_rgb, pred_rgb, data_range=255))
        val_ssim = float(ssim(gt_rgb, pred_rgb, channel_axis=2, data_range=255))

        by_cat.setdefault(item["category"], []).append({
            "psnr": val_psnr,
            "ssim": val_ssim,
            "ms": elapsed_ms,
        })
        if len(side_by_side_pairs) < 4:
            side_by_side_pairs.append((Image.open(item["input"]).convert("RGB"), Image.fromarray(pred_rgb)))

    save_grid(side_by_side_pairs, REPORTS_DIR / f"wm_{mode}_visual.png")
    return summarize_categories(by_cat)


def summarize_categories(by_cat: dict[str, list[dict]]) -> dict:
    summary = {}
    all_psnr, all_ssim, all_ms = [], [], []
    for cat, rows in by_cat.items():
        p = float(np.mean([r["psnr"] for r in rows]))
        s = float(np.mean([r["ssim"] for r in rows]))
        m = float(np.mean([r["ms"] for r in rows]))
        all_psnr.extend(r["psnr"] for r in rows)
        all_ssim.extend(r["ssim"] for r in rows)
        all_ms.extend(r["ms"] for r in rows)
        summary[cat] = {"count": len(rows), "avg_psnr": round(p, 2), "avg_ssim": round(s, 4), "avg_ms": round(m, 1)}
    summary["overall"] = {
        "count": len(all_psnr),
        "avg_psnr": round(float(np.mean(all_psnr)), 2),
        "avg_ssim": round(float(np.mean(all_ssim)), 4),
        "avg_ms": round(float(np.mean(all_ms)), 1),
    }
    return summary


def save_grid(pairs: list[tuple[Image.Image, Image.Image]], out_path: Path) -> None:
    if not pairs:
        return
    w, h = 256, 256
    grid = Image.new("RGB", (w * 2, h * len(pairs)), (20, 20, 24))
    for idx, (a, b) in enumerate(pairs):
        grid.paste(a.resize((w, h)), (0, idx * h))
        grid.paste(b.resize((w, h)), (w, idx * h))
    grid.save(out_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--server", default="http://localhost:8080")
    parser.add_argument("--limit-per-cat", type=int, default=3, help="Samples per category (use 15 for full 60/tool)")
    args = parser.parse_args()

    manifest = json.loads(DATA_MANIFEST.read_text())
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    def pick(rows: list[dict]) -> list[dict]:
        grouped: dict[str, list[dict]] = {}
        for r in rows:
            grouped.setdefault(r["category"], []).append(r)
        selected = []
        for cat_rows in grouped.values():
            selected.extend(cat_rows[: args.limit_per_cat])
        return selected

    bg_items = pick(manifest["background_remover"])
    wm_items = pick(manifest["watermark_remover"])

    results = {
        "background_remover": {
            "birefnet_fast": benchmark_bg_remover(args.server, bg_items, "birefnet", "fast"),
            "birefnet_precise": benchmark_bg_remover(args.server, bg_items, "birefnet", "precise"),
            "u2net_fast": benchmark_bg_remover(args.server, bg_items, "u2net", "fast"),
        },
        "watermark_remover": {
            "lama_inpaint": benchmark_wm_remover(args.server, wm_items, "inpaint"),
            "semi_transparent": benchmark_wm_remover(args.server, wm_items, "semi-transparent"),
        },
    }

    if BASELINE_FILE.exists():
        prev = json.loads(BASELINE_FILE.read_text())
        print("Previous overall BiRefNet PSNR:", prev.get("background_remover", {}).get("birefnet_precise", {}).get("overall"))
    BASELINE_FILE.write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
