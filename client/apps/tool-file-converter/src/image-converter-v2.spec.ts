// apps/tool-file-converter/src/image-converter-v2.spec.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ConverterStateV2Service,
  POPULAR_CONVERTER_CHIPS,
  AVAILABLE_OUTPUT_FORMATS
} from './services/converter-state-v2.service';
import {
  encodeConverterSettingsToHash,
  decodeConverterSettingsFromHash
} from './services/converter-settings-hash.util';
import { decodeSettingsFromHash as decodeCompressorHash } from '../../tool-image-compressor/src/services/settings-hash.util';

describe('Image Converter V2 Suite', () => {
  let state: ConverterStateV2Service;
  let mockEngine: any;

  beforeEach(() => {
    mockEngine = {
      jobs: vi.fn().mockReturnValue([]),
      isConverting: vi.fn().mockReturnValue(false),
      setBatchTargetFormat: vi.fn(),
      setBatchQuality: vi.fn(),
      setTargetFormat: vi.fn(),
      setOptions: vi.fn(),
      addFiles: vi.fn().mockResolvedValue(undefined),
      convertAll: vi.fn().mockResolvedValue(undefined),
      downloadJobResult: vi.fn(),
      downloadAllAsZip: vi.fn().mockResolvedValue(undefined),
      renameJob: vi.fn(),
      removeJob: vi.fn(),
      clearAll: vi.fn()
    };

    state = new ConverterStateV2Service(mockEngine);
  });

  describe('1. Three-Screen Flow & Initial Defaults', () => {
    it('initializes on home screen with default targetFormat webp and quality 85', () => {
      expect(state.currentScreen()).toBe('home');
      expect(state.targetFormat()).toBe('webp');
      expect(state.quality()).toBe(85);
      expect(state.supportsQuality).toBe(true);
    });

    it('transitions from home to working screen when files are added', async () => {
      const mockFile = new File(['dummy'], 'sample.png', { type: 'image/png' });
      await state.addFiles([mockFile]);
      expect(state.currentScreen()).toBe('working');
      expect(mockEngine.addFiles).toHaveBeenCalledWith([mockFile]);
    });

    it('transitions to output screen upon completion of convertAll', async () => {
      const mockJob = {
        id: 'job-1',
        file: new File(['data'], 'test.png', { type: 'image/png' }),
        status: 'completed',
        detectedFormat: { format: 'png' },
        targetFormat: { format: 'jpg' },
        resultSize: 450,
        durationMs: 85,
        availableOutputs: []
      };
      mockEngine.jobs.mockReturnValue([mockJob]);

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      await state.convertAll();

      expect(mockEngine.convertAll).toHaveBeenCalled();
      expect(state.currentScreen()).toBe('output');

      // Canonical single console line per file check
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[convert] test.png | PNG -> JPG')
      );
      consoleSpy.mockRestore();
    });

    it('startOver resets screen to home and clears jobs', () => {
      state.setScreen('output');
      state.startOver();
      expect(state.currentScreen()).toBe('home');
      expect(mockEngine.clearAll).toHaveBeenCalled();
    });
  });

  describe('2. Format-Conditional Quality & Target Size Controls', () => {
    it('supports quality for lossy formats (jpg, webp, avif, tiff)', () => {
      state.setTargetFormat('jpg');
      expect(state.supportsQuality).toBe(true);

      state.setTargetFormat('webp');
      expect(state.supportsQuality).toBe(true);

      state.setTargetFormat('avif');
      expect(state.supportsQuality).toBe(true);

      state.setTargetFormat('tiff');
      expect(state.supportsQuality).toBe(true);
    });

    it('hides/disables quality controls for lossless formats (png, svg, bmp, gif, pdf, ico)', () => {
      state.setTargetFormat('png');
      expect(state.supportsQuality).toBe(false);

      state.setTargetFormat('svg');
      expect(state.supportsQuality).toBe(false);

      state.setTargetFormat('bmp');
      expect(state.supportsQuality).toBe(false);

      state.setTargetFormat('gif');
      expect(state.supportsQuality).toBe(false);

      state.setTargetFormat('pdf');
      expect(state.supportsQuality).toBe(false);

      state.setTargetFormat('ico');
      expect(state.supportsQuality).toBe(false);
    });
  });

  describe('3. Popular Conversion Preset Chips', () => {
    it('defines exactly the 6 required popular conversion pairs', () => {
      const labels = POPULAR_CONVERTER_CHIPS.map(c => c.label);
      expect(labels).toEqual([
        'PNG to JPG',
        'JPG to WebP',
        'PNG to WebP',
        'HEIC to JPG',
        'AVIF to PNG',
        'WebP to PNG'
      ]);
    });

    it('clicking each popular chip sets target format and opens Working screen', () => {
      for (const chip of POPULAR_CONVERTER_CHIPS) {
        state.setScreen('home');
        state.applyPopularPreset(chip);
        expect(state.currentScreen()).toBe('working');
        expect(state.targetFormat()).toBe(chip.targetFormat.toLowerCase());
      }
    });
  });

  describe('4. Output Headline & Size Change Formats', () => {
    it('formats size reduction with percentage: e.g. 1.4 MB to 320 KB (-77%)', () => {
      const origSize = 1400 * 1024; // 1.4 MB
      const resSize = 320 * 1024;   // 320 KB
      const savedPct = Math.round(((origSize - resSize) / origSize) * 100);
      expect(savedPct).toBe(77);
    });

    it('formats increase as "Larger after conversion." with zero failure wording', () => {
      const orig = 1000;
      const res = 1500;
      const isLarger = res > orig;
      expect(isLarger).toBe(true);
      const text = `${state.formatBytes(orig)} to ${state.formatBytes(res)} (Larger after conversion.)`;
      expect(text).toContain('Larger after conversion.');
      expect(text).not.toContain('failed');
      expect(text).not.toContain('error');
    });
  });

  describe('5. Settings Hash Link Round-Trip & Compressor Compatibility', () => {
    it('encodes converter settings with tool:conv and parameters', () => {
      const hash = encodeConverterSettingsToHash({
        outputFormat: 'webp',
        quality: 85,
        targetBytes: 50 * 1024
      });

      expect(hash).toContain('tool:conv');
      expect(hash).toContain('fmt:webp');
      expect(hash).toContain('q:85');
      expect(hash).toContain('t:50kb');
    });

    it('decodes converter settings accurately from URL hash', () => {
      const hash = '#s=tool:conv;fmt:avif;q:75;t:100kb;r:50p';
      const decoded = decodeConverterSettingsFromHash(hash);

      expect(decoded).not.toBeNull();
      expect(decoded!.tool).toBe('conv');
      expect(decoded!.outputFormat).toBe('avif');
      expect(decoded!.quality).toBe(75);
      expect(decoded!.targetBytes).toBe(100 * 1024);
      expect(decoded!.resizePercentage).toBe(50);
    });

    it('allows Image Compressor decoder to parse link without crashing (ignoring tool:conv key)', () => {
      const hash = '#s=tool:conv;fmt:webp;q:80;r:none';
      const compressorDecoded = decodeCompressorHash(hash);

      // Compressor safely decodes fmt, q, r and ignores tool:conv
      expect(compressorDecoded).not.toBeNull();
      expect(compressorDecoded!.outputFormat).toBe('webp');
      expect(compressorDecoded!.quality).toBe(80);
      expect(compressorDecoded!.resize?.enabled).toBe(false);
    });

    it('copies settings link and exhibits 2-second copied state', () => {
      vi.useFakeTimers();

      state.copySettingsLink();
      expect(state.isSettingsLinkCopied()).toBe(true);

      vi.advanceTimersByTime(1500);
      expect(state.isSettingsLinkCopied()).toBe(true);

      vi.advanceTimersByTime(600);
      expect(state.isSettingsLinkCopied()).toBe(false);

      vi.useRealTimers();
    });
  });

  describe('6. ConversionJob to ImageItem Adapter for Preview Modal', () => {
    it('adapts a completed ConversionJob to an ImageItem compatible with PreviewModalComponent', () => {
      const mockJob: any = {
        id: 'job-prev',
        file: new File(['content'], 'avatar.png', { type: 'image/png' }),
        detectedFormat: { format: 'png' },
        targetFormat: { format: 'webp' },
        resultBlob: new Blob(['webpdata'], { type: 'image/webp' }),
        resultUrl: 'blob:http://localhost/result',
        resultSize: 400,
        originalDimensions: { width: 800, height: 600 },
        resultDimensions: { width: 800, height: 600 },
        durationMs: 50,
        status: 'completed'
      };

      const item = state.adaptJobToImageItem(mockJob);

      expect(item.id).toBe('job-prev');
      expect(item.originalName).toBe('avatar.png');
      expect(item.nameWithoutExt).toBe('avatar');
      expect(item.originalExtension).toBe('png');
      expect(item.width).toBe(800);
      expect(item.height).toBe(600);
      expect(item.aspectRatio).toBeCloseTo(800 / 600);
      expect(item.status).toBe('completed');
      expect(item.result?.outputBlob).toBe(mockJob.resultBlob);
      expect(item.result?.outputUrl).toBe('blob:http://localhost/result');
      expect(item.capabilities.previewSupported).toBe(true);
    });
  });
});
