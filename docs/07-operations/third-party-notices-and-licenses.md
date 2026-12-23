---
title: "Third-Party Notices & Commercial Licensing Audit"
type: operations
status: done
created: 2026-11-13
last_updated: 2026-12-17
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/operations-moc]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-converter/README]]"
depends_on:
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[01-overview/tech-stack]]"
tags:
  - acklet
  - operations
  - licensing
  - compliance
  - codecs
---

# Third-Party Notices & Commercial Licensing Audit

## 1. Basic Information
- **Summary:** Consolidated commercial license compliance audit covering Acklet's cleanroom Pure-TypeScript image codecs, browser/WASM runtime dependencies, rejected copyleft encoders, and security decompression guards.
- **Purpose:** Enforces [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] across [[01-overview/tech-stack]] so Acklet remains 100% free of viral GPL/AGPL/LGPL copyleft obligations.
- **Scope:** Frontend image compression/conversion codecs, runtime npm packages, and candidate library evaluations.
- **Entry Point / URL:** [[00-index/operations-moc]] and [client/package.json](../../client/package.json).

## 2. Advanced Information

### 2.1 Encoder Copyleft Blocker Audit (Absorbed from `licenses.md`)
Acklet prohibits bundling GPL/AGPL/LGPL binaries in client distributions:

| Library / Encoder | Purpose / Format | License | Commercial SaaS Safe? | Acklet Strategy |
|---|---|---|---|---|
| **libimagequant** | Lossy PNG quantization | **GPLv3 / Commercial** | **NO (Copyleft Blocker)** | **Rejected** — bundling WASM would force GPLv3 disclosure of the client app. Replaced with cleanroom `WuColorQuantizer`. |
| **gifsicle** | Lossy GIF optimization | **GPLv2** | **NO (Copyleft Blocker)** | **Rejected** — replaced with MIT/cleanroom GIF encoding. |
| **libheif-js** | HEIC/HEIF decoding | **LGPL-3.0** | **NO (Copyleft Risk)** | **Rejected** — rely on native ISO BMFF parsing / `ImageBitmap`. |
| **Xiaolin Wu Quantizer** (`WuColorQuantizer`) | Lossy PNG quantization | **Public Domain / MIT** | **YES** | Native TypeScript implementation + serpentine Floyd-Steinberg dithering (`SSIM >= 0.99` flat graphics, `>= 0.94` UI screenshots). |
| **MozJPEG** (`@jsquash/jpeg`) | Progressive JPEG | **Apache-2.0 / BSD-3 / zlib** | **YES** | Approved WASM codec (`^1.6.0`). |
| **OxiPNG** (`@jsquash/oxipng`) | Lossless PNG deflate | **Apache-2.0 / MIT** | **YES** | Approved WASM codec (`^2.3.0`). |
| **libwebp** (`@jsquash/webp`) | WebP encoding | **Apache-2.0 / BSD-3** | **YES** | Approved WASM codec (`^1.5.0`). |
| **SVGO / pako / image-q** | SVG / Deflate / Quant | **MIT** | **YES** | Permissive; safe for commercial SaaS. |

### 2.2 Cleanroom Pure TypeScript Internal Codecs (`client/apps/tool-file-converter/src/services/image-codecs/`)
Custom-engineered cleanroom TypeScript codecs (MIT-equivalent, zero external dependencies):
- **Modern & Raster:** `QoiCodec` (`QOI`), `BmpCodec` (`BMP`), `TiffCodec` (`TIFF`/`TIF`, PackBits/LZW), `TgaCodec` (`TGA`), `PcxCodec` (`PCX`), `NetpbmCodec` (`PPM`/`PNM`/`PGM`/`PBM`), `DdsCodec` (`DDS`), `GifCodec` (`GIF89a`), `PdfCodec` (`PDF 1.4` single-page container).
- **Icons & Cursors:** `IcoCodec` (`ICO`), `IcnsCodec` (`ICNS`), `CurCodec` (`CUR`).
- **Artwork, HDR & Scientific:** `PsdCodec` (`PSD`/`PSB`), `HdrCodec` (`HDR`), `FitsCodec` (`FITS`/`FIT`), `ExrCodec` (`EXR`), `CorelCodec` (`CDR`/`CMX`/`CPT`), `XcfCodec` (`XCF`), `OraCodec` (`ORA`), `WmfEmfCodec` (`WMF`/`EMF`), `SvgzCodec` (`SVGZ` via `DecompressionStream`), `XbmXpmCodec` (`XBM`/`XPM`), `RawCameraCodec` (`RAW`/`DNG`/`CR2`/`CR3`/`NEF`/`ARW`/`RAF`/`ORF`/`RW2`/`PEF` embedded raster extraction).

### 2.3 Key Platform & Browser Runtime Dependencies (`client/package.json`)
- `@angular/*` (`^22.0.0`, MIT), `@angular/cdk` (`^22.1.2`, MIT), `@spartan-ng/brain` (`^1.3.1`, MIT), `@lucide/angular` (`^1.61.0`, ISC), `jszip` (`^3.10.1`, MIT / dual GPLv3 — used strictly under **MIT**), `pdf-lib` (`^1.17.1`, MIT), `pdfjs-dist` (`^6.5.438`, Apache-2.0), `@ffmpeg/ffmpeg` (`^0.12.15`, MIT), `bwip-js` (`^4.11.4`, MIT), `qr-code-styling` (`^1.9.2`, MIT), `jsqr` (`^1.4.0`, Apache-2.0).

### 2.4 Security & Decompression Safeguards
- **Max File Size:** 50 MB per file enforced by [image-validation.service.ts](../../client/apps/tool-file-converter/src/services/image-validation.service.ts) (25 MB / 8000 px on Background Remover & Watermark Remover).
- **Decompression Bomb Protection:** `MAX_PIXEL_COUNT = 100_000_000` (100 MP) and max edge 16,384 px (64 MP / 8000 px in Vision tools).
- **Magic-Byte Inspection:** Rejects executable binaries (`MZ`, `ELF`, Mach-O) before decoding.

### 2.5 Server ONNX & Computer Vision Stack (`server/acklet/pom.xml`, `server/acklet/models/LICENSES.md`)
- **Microsoft ONNX Runtime (`1.32.0`, MIT)** — Java inference engine.
- **OpenCV (`org.openpnp:opencv:4.9.0-0`, Apache-2.0)** — Image preprocessing, Joint Guided Filter alpha matting, mask morphology, and feathered crop blending.
- **BiRefNet-lite (`ZhengPeng7/BiRefNet_lite`, MIT)** & **U2-Netp (`xuebinqin/U-2-Net`, Apache-2.0)** — Background segmentation.
- **LaMa (`saic-mdal/lama`, Apache-2.0)** & **PaddleOCR DBNet (`PP-OCRv3`, Apache-2.0)** — Crop inpainting and text watermark detection.

## 3. Goals
- Keep 100% of Acklet client and server dependencies under permissive licenses (MIT, Apache-2.0, BSD, ISC).
- Prevent accidental introduction of GPL/AGPL/LGPL WASM binaries during feature spikes ([[04-decisions/ADR-005-pdf-password-qpdf-wasm]]).

## 4. What We Have Done
- `2026-11-13` — Completed initial third-party notices and encoder license audits.
- `2026-12-09` — Merged `08-archive/operations/licenses.md` into `third-party-notices-and-licenses.md`, updated Angular/codec versions from `client/package.json`, fixed relative path to `image-validation.service.ts`, linked [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] and [[00-index/operations-moc]], and applied Master Template.

## 5. What Remains
- Audit newly proposed dependencies (e.g., `@mssio/qpdf-wasm` Apache-2.0) upon promotion from spike to `client/package.json`.

## 6. What We Need To Do
- Generate a machine-readable `THIRD-PARTY-NOTICES.txt` bundle artifact if Acklet ships desktop/CLI wrappers in the future.

## 7. What Can We Enhance
- Add an automated license allowlist check inside `scripts/verify.mjs` or CI.

## 8. Future Plans
- Track `@jsquash/avif` (`Apache-2.0`) and `@jsquash/jxl` (`Apache-2.0`) browser readiness for future progressive lazy loading.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-11-13 | Initial Third-Party Notices & Encoder Licenses docs created | Commercial SaaS compliance audit | `docs/07-operations/third-party-notices-and-licenses.md` | Restore Nov-13 docs |
| 2026-12-09 | Merged `licenses.md`, synced versions with `client/package.json`, fixed links, applied Master Template | Phase 2/3 docs vault restructuring | `docs/07-operations/third-party-notices-and-licenses.md` | Restore `docs/08-archive/operations/licenses.md` |
