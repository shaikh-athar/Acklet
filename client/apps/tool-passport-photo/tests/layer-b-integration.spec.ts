// apps/tool-passport-photo/tests/layer-b-integration.spec.ts
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import jpegDecode, { init as initJpegDecode } from '@jsquash/jpeg/decode.js';
import jpegEncode, { init as initJpegEncode } from '@jsquash/jpeg/encode.js';
import { PNG } from 'pngjs';

import { PASSPORT_PRESETS } from '../src/config/passport-presets.config';
import { CustomDimensionSpec, OutputFormat } from '../src/models/passport-photo.models';
import {
  MAX_WORKING_EDGE_PX,
  MAX_WORKING_PIXELS,
  PassportImageLoaderService
} from '../src/services/passport-image-loader.service';
import { PassportExportService } from '../src/services/passport-export.service';
import { createDefaultCropRect } from '../src/utils/crop-math.util';
import { resolveTargetPixelSpec } from '../src/utils/dimension.util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TESTS_DIR = __dirname;
const FIXTURES_DIR = path.join(TESTS_DIR, 'fixtures');
const VERIFY_SCRIPT = path.join(TESTS_DIR, 'verify_output.py');
const VENV_PYTHON = path.join(TESTS_DIR, '.venv', 'bin', 'python');
const PYTHON_BIN = fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : 'python3';

const CLIENT_NODE_MODULES = path.resolve(__dirname, '../../../node_modules');
const DEC_WASM_PATH = path.join(CLIENT_NODE_MODULES, '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm');
const ENC_WASM_PATH = path.join(CLIENT_NODE_MODULES, '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm');

interface PixelSurface {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

class NodePixelBitmap implements PixelSurface {
  constructor(
    public readonly width: number,
    public readonly height: number,
    public readonly data: Uint8ClampedArray
  ) {}
  close(): void {
    // no-op in Node
  }
}

function parseHexColor(color: string): [number, number, number, number] {
  const c = (color || '#FFFFFF').trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        255
      ];
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        255
      ];
    }
  }
  return [255, 255, 255, 255];
}

class NodePixelCanvas {
  private _width = 0;
  private _height = 0;
  public _pixels = new Uint8ClampedArray(0);

  get width(): number {
    return this._width;
  }
  set width(val: number) {
    this._width = Math.max(0, Math.floor(val));
    this._pixels = new Uint8ClampedArray(this._width * this._height * 4);
  }

  get height(): number {
    return this._height;
  }
  set height(val: number) {
    this._height = Math.max(0, Math.floor(val));
    this._pixels = new Uint8ClampedArray(this._width * this._height * 4);
  }

  get data(): Uint8ClampedArray {
    return this._pixels;
  }

  getContext(kind: string) {
    if (kind !== '2d') return null;
    const canvas = this;
    const ctx = {
      fillStyle: '#000000',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      fillRect(x: number, y: number, w: number, h: number) {
        const [r, g, b, a] = parseHexColor(ctx.fillStyle);
        const x0 = Math.max(0, Math.floor(x));
        const y0 = Math.max(0, Math.floor(y));
        const x1 = Math.min(canvas._width, Math.ceil(x + w));
        const y1 = Math.min(canvas._height, Math.ceil(y + h));
        const dst = canvas._pixels;
        for (let py = y0; py < y1; py++) {
          let row = (py * canvas._width + x0) * 4;
          for (let px = x0; px < x1; px++) {
            dst[row] = r;
            dst[row + 1] = g;
            dst[row + 2] = b;
            dst[row + 3] = a;
            row += 4;
          }
        }
      },
      drawImage(src: PixelSurface | NodePixelCanvas, ...args: number[]) {
        const srcData = src instanceof NodePixelCanvas ? src._pixels : src.data;
        const srcW = src.width;
        const srcH = src.height;
        if (srcW <= 0 || srcH <= 0 || canvas._width <= 0 || canvas._height <= 0) return;

        let sx = 0, sy = 0, sw = srcW, sh = srcH;
        let dx = 0, dy = 0, dw = srcW, dh = srcH;

        if (args.length === 2) {
          [dx, dy] = args;
        } else if (args.length === 4) {
          [dx, dy, dw, dh] = args;
        } else if (args.length === 8) {
          [sx, sy, sw, sh, dx, dy, dw, dh] = args;
        }

        const dst = canvas._pixels;
        const dstW = canvas._width;
        const dstH = canvas._height;
        const outX0 = Math.max(0, Math.floor(dx));
        const outY0 = Math.max(0, Math.floor(dy));
        const outX1 = Math.min(dstW, Math.ceil(dx + dw));
        const outY1 = Math.min(dstH, Math.ceil(dy + dh));
        const scaleX = sw / dw;
        const scaleY = sh / dh;

        for (let py = outY0; py < outY1; py++) {
          const fy = sy + (py - dy + 0.5) * scaleY - 0.5;
          const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)));
          const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
          const wy = Math.max(0, Math.min(1, fy - y0));
          const wy0 = 1 - wy;

          for (let px = outX0; px < outX1; px++) {
            const fx = sx + (px - dx + 0.5) * scaleX - 0.5;
            const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)));
            const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
            const wx = Math.max(0, Math.min(1, fx - x0));
            const wx0 = 1 - wx;

            const i00 = (y0 * srcW + x0) * 4;
            const i10 = (y0 * srcW + x1) * 4;
            const i01 = (y1 * srcW + x0) * 4;
            const i11 = (y1 * srcW + x1) * 4;

            const w00 = wx0 * wy0;
            const w10 = wx * wy0;
            const w01 = wx0 * wy;
            const w11 = wx * wy;

            const sr = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
            const sg = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
            const sb = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
            const sa = (srcData[i00 + 3] * w00 + srcData[i10 + 3] * w10 + srcData[i01 + 3] * w01 + srcData[i11 + 3] * w11) / 255;

            const di = (py * dstW + px) * 4;
            if (sa >= 0.999) {
              dst[di] = Math.round(sr);
              dst[di + 1] = Math.round(sg);
              dst[di + 2] = Math.round(sb);
              dst[di + 3] = 255;
            } else if (sa > 0.001) {
              const da = dst[di + 3] / 255;
              const outA = sa + da * (1 - sa);
              if (outA > 0) {
                dst[di] = Math.round((sr * sa + dst[di] * da * (1 - sa)) / outA);
                dst[di + 1] = Math.round((sg * sa + dst[di + 1] * da * (1 - sa)) / outA);
                dst[di + 2] = Math.round((sb * sa + dst[di + 2] * da * (1 - sa)) / outA);
                dst[di + 3] = Math.round(outA * 255);
              }
            }
          }
        }
      },
      getImageData(x: number, y: number, w: number, h: number) {
        const out = new Uint8ClampedArray(w * h * 4);
        for (let py = 0; py < h; py++) {
          const sy = y + py;
          if (sy < 0 || sy >= canvas._height) continue;
          for (let px = 0; px < w; px++) {
            const sx = x + px;
            if (sx < 0 || sx >= canvas._width) continue;
            const si = (sy * canvas._width + sx) * 4;
            const di = (py * w + px) * 4;
            out[di] = canvas._pixels[si];
            out[di + 1] = canvas._pixels[si + 1];
            out[di + 2] = canvas._pixels[si + 2];
            out[di + 3] = canvas._pixels[si + 3];
          }
        }
        return { width: w, height: h, data: out };
      }
    };
    return ctx;
  }

  toBlob(callback: (blob: Blob | null) => void, mimeType = 'image/png', quality = 0.92): void {
    const w = this._width;
    const h = this._height;
    const pixels = this._pixels;

    if (mimeType === 'image/png') {
      try {
        const png = new PNG({ width: w, height: h });
        png.data = Buffer.from(pixels);
        const buf = PNG.sync.write(png);
        callback(new Blob([new Uint8Array(buf)], { type: 'image/png' }));
      } catch {
        callback(null);
      }
      return;
    }

    const q = Math.max(1, Math.min(100, Math.round((quality ?? 0.92) * 100)));
    jpegEncode(
      { width: w, height: h, data: pixels, colorSpace: 'srgb' },
      { quality: q }
    )
      .then(ab => callback(new Blob([new Uint8Array(ab)], { type: 'image/jpeg' })))
      .catch(() => callback(null));
  }

  toDataURL(mimeType = 'image/jpeg'): string {
    return `data:${mimeType};base64,`;
  }
}

let decWasmModule: WebAssembly.Module;
let encWasmModule: WebAssembly.Module;
const objectUrlStore = new Map<string, Blob>();
let objectUrlCounter = 0;

async function decodeRealImageBytes(
  bytes: Uint8Array,
  applyExifOrientation: boolean
): Promise<NodePixelBitmap> {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    try {
      const img = await jpegDecode(ab, { preserveOrientation: applyExifOrientation });
      return new NodePixelBitmap(img.width, img.height, new Uint8ClampedArray(img.data));
    } catch (err) {
      // Re-init mozjpeg decoder in case Emscripten exit(1) terminated the module
      await initJpegDecode(decWasmModule);
      throw err;
    }
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const png = PNG.sync.read(Buffer.from(bytes));
    return new NodePixelBitmap(png.width, png.height, new Uint8ClampedArray(png.data));
  }

  throw new Error('Unsupported or corrupted image stream in Node decoder.');
}

function readFixtureAsFile(filename: string, mimeType: string): File {
  const fullPath = path.join(FIXTURES_DIR, filename);
  const buf = fs.readFileSync(fullPath);
  return new File([new Uint8Array(buf)], filename, { type: mimeType });
}

interface VerifyOracleJson {
  passed: boolean;
  file: string;
  preset: string;
  error?: string;
  checks: Array<{
    name: string;
    passed: boolean;
    expected: string;
    actual: string;
  }>;
}

function runVerifyOutputOracle(
  filePath: string,
  presetId: string,
  opts?: { format?: OutputFormat; dpi?: number; maxKb?: number }
): VerifyOracleJson {
  const args = [VERIFY_SCRIPT, filePath, '--preset', presetId, '--json'];
  if (opts?.format) args.push('--format', opts.format);
  if (opts?.dpi) args.push('--dpi', String(opts.dpi));
  if (opts?.maxKb) args.push('--max-kb', String(opts.maxKb));

  try {
    const stdout = execFileSync(PYTHON_BIN, args, { encoding: 'utf8' });
    return JSON.parse(stdout) as VerifyOracleJson;
  } catch (err: any) {
    if (err?.stdout) {
      return JSON.parse(String(err.stdout)) as VerifyOracleJson;
    }
    throw err;
  }
}

const DEFAULT_CUSTOM: CustomDimensionSpec = {
  width: 35,
  height: 45,
  unit: 'mm',
  dpi: 300,
  maxSizeKb: 300
};

describe('Layer B: Real Image Pipeline Integration (Node + @jsquash/jpeg + pngjs + verify_output.py)', () => {
  const origDocument = (globalThis as any).document;
  const origCreateImageBitmap = (globalThis as any).createImageBitmap;
  const origImage = (globalThis as any).Image;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  let tempDir: string;
  const loader = new PassportImageLoaderService();
  const exporter = new PassportExportService();

  beforeAll(async () => {
    decWasmModule = await WebAssembly.compile(fs.readFileSync(DEC_WASM_PATH));
    encWasmModule = await WebAssembly.compile(fs.readFileSync(ENC_WASM_PATH));
    await initJpegDecode(decWasmModule);
    await initJpegEncode(encWasmModule);

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'passport-photo-layer-b-'));

    (globalThis as any).document = {
      createElement: (tag: string) => {
        if (tag === 'canvas') return new NodePixelCanvas();
        throw new Error(`Unsupported element in Node canvas shim: ${tag}`);
      }
    };

    (globalThis as any).createImageBitmap = async (
      blobOrFile: Blob,
      options?: { imageOrientation?: 'from-image' | 'none' }
    ) => {
      const ab = await blobOrFile.arrayBuffer();
      const applyExif = options?.imageOrientation === 'from-image';
      return decodeRealImageBytes(new Uint8Array(ab), applyExif);
    };

    URL.createObjectURL = (blob: Blob) => {
      const url = `blob:node-test/${++objectUrlCounter}`;
      objectUrlStore.set(url, blob);
      return url;
    };

    URL.revokeObjectURL = (url: string) => {
      objectUrlStore.delete(url);
    };

    (globalThis as any).Image = class NodeFallbackImage {
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(url: string) {
        const blob = objectUrlStore.get(url);
        if (!blob) {
          queueMicrotask(() => this.onerror?.());
          return;
        }
        blob
          .arrayBuffer()
          .then(ab => decodeRealImageBytes(new Uint8Array(ab), true))
          .then(bmp => {
            this.naturalWidth = bmp.width;
            this.naturalHeight = bmp.height;
            queueMicrotask(() => this.onload?.());
          })
          .catch(() => queueMicrotask(() => this.onerror?.()));
      }
    };
  });

  afterEach(() => {
    objectUrlStore.clear();
  });

  afterAll(() => {
    (globalThis as any).document = origDocument;
    (globalThis as any).createImageBitmap = origCreateImageBitmap;
    (globalThis as any).Image = origImage;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('loads size fixtures (100x100, 800x600, 3000x4000, 8000x6000) with accurate bounds and memory-guard warnings', async () => {
    // 100x100 -> loads without memory downscale, triggers low-res condition (< 413 px target)
    const small = await loader.loadPhoto(readFixtureAsFile('size-100x100.png', 'image/png'));
    expect(small.originalWidth).toBe(100);
    expect(small.originalHeight).toBe(100);
    expect(small.workingWidth).toBe(100);
    expect(small.workingHeight).toBe(100);
    expect(small.wasDownscaledForMemory).toBe(false);
    const indiaSpec = resolveTargetPixelSpec(
      PASSPORT_PRESETS.find(p => p.id === 'india-passport')!,
      DEFAULT_CUSTOM
    );
    expect(small.workingWidth < indiaSpec.pixelWidth).toBe(true);

    // 800x600 -> standard fit, no downscale
    const std = await loader.loadPhoto(readFixtureAsFile('size-800x600.jpg', 'image/jpeg'));
    expect(std.originalWidth).toBe(800);
    expect(std.originalHeight).toBe(600);
    expect(std.workingWidth).toBe(800);
    expect(std.workingHeight).toBe(600);
    expect(std.wasDownscaledForMemory).toBe(false);

    // 3000x4000 -> exceeds 2800px / 8MP -> downscaled with warning flag
    const twelveMp = await loader.loadPhoto(readFixtureAsFile('size-3000x4000.png', 'image/png'));
    expect(twelveMp.originalWidth).toBe(3000);
    expect(twelveMp.originalHeight).toBe(4000);
    expect(twelveMp.wasDownscaledForMemory).toBe(true);
    expect(twelveMp.workingWidth).toBe(2100);
    expect(twelveMp.workingHeight).toBe(2800);
    expect(Math.max(twelveMp.workingWidth, twelveMp.workingHeight)).toBeLessThanOrEqual(MAX_WORKING_EDGE_PX);
    expect(twelveMp.workingWidth * twelveMp.workingHeight).toBeLessThanOrEqual(MAX_WORKING_PIXELS);

    // 8000x6000 -> 48MP downscaled with warning flag
    const huge = await loader.loadPhoto(readFixtureAsFile('size-8000x6000.png', 'image/png'));
    expect(huge.originalWidth).toBe(8000);
    expect(huge.originalHeight).toBe(6000);
    expect(huge.wasDownscaledForMemory).toBe(true);
    expect(huge.workingWidth).toBe(2800);
    expect(huge.workingHeight).toBe(2100);
    expect(huge.workingWidth * huge.workingHeight).toBeLessThanOrEqual(MAX_WORKING_PIXELS);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'normalizes EXIF orientation %i to upright with matching quadrant markers',
    async tag => {
      const file = readFixtureAsFile(`exif-orientation-${tag}.jpg`, 'image/jpeg');
      const loaded = await loader.loadPhoto(file);
      expect(loaded.exifOrientation).toBe(tag);
      expect(loaded.workingWidth).toBe(480);
      expect(loaded.workingHeight).toBe(360);

      const exported = await exporter.renderAndCompress({
        sourceCanvas: loaded.canvas,
        cropRect: { x: 0, y: 0, width: 480, height: 360 },
        pixelWidth: 480,
        pixelHeight: 360,
        dpi: 300,
        format: 'jpg',
        targetMaxKb: 300,
        backgroundColorHex: '#FFFFFF'
      });
      URL.revokeObjectURL(exported.objectUrl);

      // Decode raw exported JPEG bytes WITHOUT applying EXIF (output must already be upright)
      const outBytes = new Uint8Array(await exported.blob.arrayBuffer());
      const decoded = await jpegDecode(
        outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength),
        { preserveOrientation: false }
      );
      expect(decoded.width).toBe(480);
      expect(decoded.height).toBe(360);

      const sample = (x: number, y: number) => {
        const i = (y * decoded.width + x) * 4;
        return [decoded.data[i], decoded.data[i + 1], decoded.data[i + 2]] as const;
      };

      const expectNear = (actual: readonly [number, number, number], expected: [number, number, number]) => {
        expect(Math.abs(actual[0] - expected[0])).toBeLessThanOrEqual(12);
        expect(Math.abs(actual[1] - expected[1])).toBeLessThanOrEqual(12);
        expect(Math.abs(actual[2] - expected[2])).toBeLessThanOrEqual(12);
      };

      // Upright layout from generate_fixtures.py:
      // TL=Red(220,40,40) with white circle [36,36,108,108] centered at (72,72),
      // TR=Green(40,200,40), BL=Blue(40,80,220), BR=Yellow(235,215,40)
      expectNear(sample(72, 72), [255, 255, 255]);
      expectNear(sample(180, 120), [220, 40, 40]);
      expectNear(sample(360, 90), [40, 200, 40]);
      expectNear(sample(120, 270), [40, 80, 220]);
      expectNear(sample(360, 270), [235, 215, 40]);
    }
  );

  it('processes RGB JPG, RGBA transparent PNG (flattens to white), and Grayscale JPG/PNG cleanly', async () => {
    const indiaPreset = PASSPORT_PRESETS.find(p => p.id === 'india-passport')!;
    const spec = resolveTargetPixelSpec(indiaPreset, DEFAULT_CUSTOM);

    // 1. RGB JPG
    const rgbPhoto = await loader.loadPhoto(readFixtureAsFile('color-rgb.jpg', 'image/jpeg'));
    const rgbOut = await exporter.renderAndCompress({
      sourceCanvas: rgbPhoto.canvas,
      cropRect: createDefaultCropRect(rgbPhoto.workingWidth, rgbPhoto.workingHeight, spec.aspectRatio),
      pixelWidth: spec.pixelWidth,
      pixelHeight: spec.pixelHeight,
      dpi: spec.dpi,
      format: 'jpg',
      targetMaxKb: indiaPreset.defaultMaxSizeKb,
      backgroundColorHex: indiaPreset.backgroundColorHex
    });
    URL.revokeObjectURL(rgbOut.objectUrl);
    const rgbPath = path.join(tempDir, 'color-rgb-out.jpg');
    fs.writeFileSync(rgbPath, new Uint8Array(await rgbOut.blob.arrayBuffer()));
    expect(runVerifyOutputOracle(rgbPath, 'india-passport', { format: 'jpg', dpi: 300 }).passed).toBe(true);

    // 2. RGBA PNG with transparent corners -> flattens onto #FFFFFF for both JPG & PNG outputs
    const rgbaPhoto = await loader.loadPhoto(readFixtureAsFile('color-rgba-transparent.png', 'image/png'));
    for (const fmt of ['jpg', 'png'] as const) {
      const out = await exporter.renderAndCompress({
        sourceCanvas: rgbaPhoto.canvas,
        cropRect: createDefaultCropRect(rgbaPhoto.workingWidth, rgbaPhoto.workingHeight, spec.aspectRatio),
        pixelWidth: spec.pixelWidth,
        pixelHeight: spec.pixelHeight,
        dpi: spec.dpi,
        format: fmt,
        targetMaxKb: indiaPreset.defaultMaxSizeKb,
        backgroundColorHex: '#FFFFFF'
      });
      URL.revokeObjectURL(out.objectUrl);
      const outPath = path.join(tempDir, `color-rgba-flattened.${fmt}`);
      fs.writeFileSync(outPath, new Uint8Array(await out.blob.arrayBuffer()));
      const oracle = runVerifyOutputOracle(outPath, 'india-passport', { format: fmt, dpi: 300 });
      expect(oracle.passed).toBe(true);
    }

    // 3. Grayscale (L) JPG & PNG
    for (const [fname, mime] of [
      ['color-grayscale-l.jpg', 'image/jpeg'],
      ['color-grayscale-l.png', 'image/png']
    ] as const) {
      const grayPhoto = await loader.loadPhoto(readFixtureAsFile(fname, mime));
      const out = await exporter.renderAndCompress({
        sourceCanvas: grayPhoto.canvas,
        cropRect: createDefaultCropRect(grayPhoto.workingWidth, grayPhoto.workingHeight, spec.aspectRatio),
        pixelWidth: spec.pixelWidth,
        pixelHeight: spec.pixelHeight,
        dpi: spec.dpi,
        format: 'jpg',
        targetMaxKb: indiaPreset.defaultMaxSizeKb,
        backgroundColorHex: '#FFFFFF'
      });
      URL.revokeObjectURL(out.objectUrl);
      const outPath = path.join(tempDir, `${fname}.out.jpg`);
      fs.writeFileSync(outPath, new Uint8Array(await out.blob.arrayBuffer()));
      expect(runVerifyOutputOracle(outPath, 'india-passport', { format: 'jpg', dpi: 300 }).passed).toBe(true);
    }
  });

  it('loads and exports CMYK JPG cleanly into RGB passport output (expected to fail if Node/jsdom loader rejects CMYK)', async () => {
    const indiaPreset = PASSPORT_PRESETS.find(p => p.id === 'india-passport')!;
    const spec = resolveTargetPixelSpec(indiaPreset, DEFAULT_CUSTOM);
    const cmykPhoto = await loader.loadPhoto(readFixtureAsFile('color-cmyk.jpg', 'image/jpeg'));
    const out = await exporter.renderAndCompress({
      sourceCanvas: cmykPhoto.canvas,
      cropRect: createDefaultCropRect(cmykPhoto.workingWidth, cmykPhoto.workingHeight, spec.aspectRatio),
      pixelWidth: spec.pixelWidth,
      pixelHeight: spec.pixelHeight,
      dpi: spec.dpi,
      format: 'jpg',
      targetMaxKb: indiaPreset.defaultMaxSizeKb,
      backgroundColorHex: indiaPreset.backgroundColorHex
    });
    URL.revokeObjectURL(out.objectUrl);
    const outPath = path.join(tempDir, 'color-cmyk-out.jpg');
    fs.writeFileSync(outPath, new Uint8Array(await out.blob.arrayBuffer()));
    expect(runVerifyOutputOracle(outPath, 'india-passport', { format: 'jpg', dpi: 300 }).passed).toBe(true);
  });

  it('rejects corrupted, truncated, zero-byte, and unsupported fixture files with clean errors', async () => {
    await expect(
      loader.loadPhoto(readFixtureAsFile('invalid-zero-byte.jpg', 'image/jpeg'))
    ).rejects.toThrow(/empty \(0 bytes\)/i);

    await expect(
      loader.loadPhoto(readFixtureAsFile('invalid-unsupported.txt', 'text/plain'))
    ).rejects.toThrow(/Unsupported file type/i);

    await expect(
      loader.loadPhoto(readFixtureAsFile('invalid-corrupted.jpg', 'image/jpeg'))
    ).rejects.toThrow();

    await expect(
      loader.loadPhoto(readFixtureAsFile('invalid-corrupted.png', 'image/png'))
    ).rejects.toThrow();
  });

  it('exports all 34 built-in presets at 300 DPI and passes independent Pillow verify_output.py --json', async () => {
    // Use RGBA transparent-corner portrait so every preset's background (#FFFFFF or #F3F4F6)
    // is genuinely rendered at the output corners and checked within +-3/channel by Pillow.
    const sourcePhoto = await loader.loadPhoto(
      readFixtureAsFile('color-rgba-transparent.png', 'image/png')
    );
    const builtInPresets = PASSPORT_PRESETS.filter(p => p.id !== 'custom');
    expect(builtInPresets).toHaveLength(34);

    for (const preset of builtInPresets) {
      const spec = resolveTargetPixelSpec(preset, DEFAULT_CUSTOM, 300);
      const cropRect = createDefaultCropRect(
        sourcePhoto.workingWidth,
        sourcePhoto.workingHeight,
        spec.aspectRatio
      );

      const result = await exporter.renderAndCompress({
        sourceCanvas: sourcePhoto.canvas,
        cropRect,
        pixelWidth: spec.pixelWidth,
        pixelHeight: spec.pixelHeight,
        dpi: spec.dpi,
        format: 'jpg',
        targetMaxKb: preset.defaultMaxSizeKb,
        backgroundColorHex: preset.backgroundColorHex
      });
      URL.revokeObjectURL(result.objectUrl);

      expect(result.underTarget).toBe(true);
      const outPath = path.join(tempDir, `preset-${preset.id}.jpg`);
      fs.writeFileSync(outPath, new Uint8Array(await result.blob.arrayBuffer()));

      const oracle = runVerifyOutputOracle(outPath, preset.id, {
        format: 'jpg',
        dpi: 300,
        maxKb: preset.defaultMaxSizeKb
      });
      expect(oracle.passed, `Preset ${preset.id} failed oracle: ${JSON.stringify(oracle.checks)}`).toBe(true);
    }
  });

  it('scales output pixel dimensions and DPI metadata accurately across 72, 150, 300, and 600 DPI', async () => {
    const sourcePhoto = await loader.loadPhoto(readFixtureAsFile('color-rgb.jpg', 'image/jpeg'));
    const preset = PASSPORT_PRESETS.find(p => p.id === 'india-passport')!;
    const dpis = [72, 150, 300, 600] as const;

    for (const dpi of dpis) {
      for (const format of ['jpg', 'png'] as const) {
        const spec = resolveTargetPixelSpec(preset, DEFAULT_CUSTOM, dpi);
        const cropRect = createDefaultCropRect(
          sourcePhoto.workingWidth,
          sourcePhoto.workingHeight,
          spec.aspectRatio
        );
        const result = await exporter.renderAndCompress({
          sourceCanvas: sourcePhoto.canvas,
          cropRect,
          pixelWidth: spec.pixelWidth,
          pixelHeight: spec.pixelHeight,
          dpi,
          format,
          targetMaxKb: 2000,
          backgroundColorHex: preset.backgroundColorHex
        });
        URL.revokeObjectURL(result.objectUrl);

        const outPath = path.join(tempDir, `dpi-sweep-${dpi}.${format}`);
        fs.writeFileSync(outPath, new Uint8Array(await result.blob.arrayBuffer()));

        const oracle = runVerifyOutputOracle(outPath, 'india-passport', {
          format,
          dpi,
          maxKb: 2000
        });
        expect(oracle.passed, `DPI ${dpi} (${format}) failed: ${JSON.stringify(oracle.checks)}`).toBe(true);
      }
    }
  });

  it('is idempotent: processing the identical input twice yields identical SHA-256 bytes', async () => {
    const preset = PASSPORT_PRESETS.find(p => p.id === 'uk-passport')!;
    const spec = resolveTargetPixelSpec(preset, DEFAULT_CUSTOM, 300);

    for (const format of ['jpg', 'png'] as const) {
      const hashes: string[] = [];
      const buffers: Buffer[] = [];

      for (let run = 0; run < 2; run++) {
        const photo = await loader.loadPhoto(
          readFixtureAsFile('color-rgba-transparent.png', 'image/png')
        );
        const cropRect = createDefaultCropRect(photo.workingWidth, photo.workingHeight, spec.aspectRatio);
        const res = await exporter.renderAndCompress({
          sourceCanvas: photo.canvas,
          cropRect,
          pixelWidth: spec.pixelWidth,
          pixelHeight: spec.pixelHeight,
          dpi: 300,
          format,
          targetMaxKb: preset.defaultMaxSizeKb,
          backgroundColorHex: preset.backgroundColorHex
        });
        URL.revokeObjectURL(res.objectUrl);

        const buf = Buffer.from(await res.blob.arrayBuffer());
        buffers.push(buf);
        hashes.push(crypto.createHash('sha256').update(buf).digest('hex'));
      }

      expect(hashes[0]).toBe(hashes[1]);
      expect(buffers[0].equals(buffers[1])).toBe(true);
    }
  });
});
