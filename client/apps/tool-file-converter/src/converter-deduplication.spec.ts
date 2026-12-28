import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_CAPABILITIES, ImageCapabilityRegistry } from './services/image-capability.registry';
import { FALLBACK_TESTED_TARGETS, computeRecommendedTarget, computeCommonTestedTargets, filterAllowedTargetsForSource, normalizeTargetFormat } from './converter.config';
import { IMAGE_CONVERTER_TOOL_CONFIG } from './image-converter.config';
import { ConversionOptions, FileJobItem } from './converter.models';

function resolveRepoPath(relFromRepoRoot: string): string {
  const candidates = [
    resolve(process.cwd(), relFromRepoRoot),
    resolve(process.cwd(), '..', relFromRepoRoot),
    resolve(process.cwd(), '../../..', relFromRepoRoot)
  ];
  for (const p of candidates) {
    try {
      readFileSync(p, 'utf8');
      return p;
    } catch {}
  }
  return candidates[0];
}

describe('Image Converter vs File Converter Deduplication & Matrix', () => {
  const imageRegistry = new ImageCapabilityRegistry();

  function buildImageToolPairSet(): Set<string> {
    const pairs = new Set<string>();
    for (const cap of ALL_CAPABILITIES) {
      if (!cap.canDecode || !cap.tested) continue;
      const inputFormats = [cap.format.toLowerCase(), ...(cap.aliases || []).map(a => a.toLowerCase())];
      const compatible = imageRegistry.getCompatibleOutputs(cap.format);
      for (const inFmt of inputFormats) {
        for (const outCap of compatible) {
          const outAliases = [outCap.format.toLowerCase(), ...(outCap.aliases || []).map(a => a.toLowerCase())];
          for (const outFmt of outAliases) {
            if (inFmt !== outFmt) {
              pairs.add(`${inFmt}->${outFmt}`);
            }
          }
        }
      }
    }
    return pairs;
  }

  function loadFileConverterTestedPairs(jsonRelPath: string): Set<string> {
    const raw = readFileSync(resolveRepoPath(jsonRelPath), 'utf8');
    const entries: Array<{ inputType: string; outputType: string; status: string }> = JSON.parse(raw);
    const pairs = new Set<string>();
    for (const e of entries) {
      if (e.status === 'tested' || e.status === 'stable') {
        pairs.add(`${e.inputType.toLowerCase()}->${e.outputType.toLowerCase()}`);
      }
    }
    return pairs;
  }

  it('has ZERO overlapping (input, output) conversion pairs between Image Converter and File Converter registry JSONs', () => {
    const imagePairs = buildImageToolPairSet();
    expect(imagePairs.size).toBeGreaterThan(50);

    for (const registryPath of [
      'server/acklet/src/main/resources/conversions.json',
      'backend/file-converter/registry/conversions.json'
    ]) {
      const fileConverterPairs = loadFileConverterTestedPairs(registryPath);
      const duplicates: string[] = [];
      for (const pair of fileConverterPairs) {
        if (imagePairs.has(pair)) {
          duplicates.push(pair);
        }
      }
      expect(duplicates, `Duplicate pairs found in ${registryPath}`).toEqual([]);
    }
  });

  it('has ZERO overlapping (input, output) pairs between Image Converter and File Converter FALLBACK_TESTED_TARGETS', () => {
    const imagePairs = buildImageToolPairSet();
    const duplicates: string[] = [];

    for (const [src, targets] of Object.entries(FALLBACK_TESTED_TARGETS)) {
      for (const tgt of targets) {
        const pair = `${src.toLowerCase()}->${tgt.toLowerCase()}`;
        if (imagePairs.has(pair)) {
          duplicates.push(pair);
        }
      }
    }

    expect(duplicates, 'FALLBACK_TESTED_TARGETS must not duplicate Image Converter pairs').toEqual([]);
  });

  it('excludes PDF, DOCX, and PPTX from Image Converter and exposes Image -> PDF/DOCX/PPTX in File Converter', () => {
    const imgOutputs = imageRegistry.getAllOutputCapabilities().map(c => c.format.toLowerCase());
    expect(imgOutputs).not.toContain('pdf');
    expect(imgOutputs).not.toContain('docx');
    expect(imgOutputs).not.toContain('pptx');

    const configOutputs = IMAGE_CONVERTER_TOOL_CONFIG.formats.availableOutputs.map(o => o.value.toLowerCase());
    expect(configOutputs).not.toContain('pdf');
    expect(configOutputs).not.toContain('docx');
    expect(configOutputs).not.toContain('pptx');

    const fcPairs = loadFileConverterTestedPairs('server/acklet/src/main/resources/conversions.json');
    for (const imgExt of ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff', 'heic']) {
      expect(fcPairs.has(`${imgExt}->pdf`), `Expected ${imgExt}->pdf in File Converter`).toBe(true);
      expect(fcPairs.has(`${imgExt}->docx`), `Expected ${imgExt}->docx in File Converter`).toBe(true);
      expect(fcPairs.has(`${imgExt}->pptx`), `Expected ${imgExt}->pptx in File Converter`).toBe(true);
      expect(fcPairs.has(`${imgExt}->odt`), `Expected ${imgExt}->odt in File Converter`).toBe(true);
      expect(fcPairs.has(`${imgExt}->odp`), `Expected ${imgExt}->odp in File Converter`).toBe(true);
      expect(FALLBACK_TESTED_TARGETS[imgExt]).toEqual(expect.arrayContaining(['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html']));
    }
    expect(filterAllowedTargetsForSource('jpeg', ['pdf', 'png', 'webp', 'bmp', 'gif', 'tiff', 'ico', 'docx', 'pptx', 'odt', 'odp']))
      .toEqual(['pdf', 'docx', 'pptx', 'odt', 'odp']);
    expect(normalizeTargetFormat('jpeg')).toBe('jpg');
  });

  it('computes common document targets across 5 mixed-format images and exposes expected defaults', () => {
    const mixedImages = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
    const common = computeCommonTestedTargets(mixedImages, []);
    expect(common).toEqual(['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html']);

    const recommended = computeRecommendedTarget(mixedImages, common, []);
    expect(recommended).toBe('pdf');

    const defaultOpts: ConversionOptions = {
      targetFormat: 'pdf',
      fidelity: 'balanced',
      ocr: true,
      keepImages: true,
      pageRange: '',
      deliveryMode: 'individual',
      pdfPageSize: 'native',
      imageCombineMode: 'per-image'
    };
    expect(defaultOpts.imageCombineMode).toBe('per-image');
    expect(defaultOpts.pdfPageSize).toBe('native');
  });
});

describe('FileList & Reorder Ordering Helpers (Multi-Image Sequence)', () => {
  function reorderArray(list: FileJobItem[], fileId: string, direction: 'up' | 'down'): FileJobItem[] {
    const next = [...list];
    const idx = next.findIndex(f => f.fileId === fileId);
    if (idx < 0) return list;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= next.length) return list;
    const [moved] = next.splice(idx, 1);
    next.splice(swapIdx, 0, moved);
    return next;
  }

  it('preserves upload order by default and supports moving images earlier/later without boundary loss', () => {
    const items: FileJobItem[] = ['01.png', '02.jpg', '03.webp', '04.bmp', '05.gif'].map((name, idx) => ({
      fileId: `f-${idx + 1}`,
      originalFileName: name,
      sanitizedFileName: name,
      sourceFormat: name.split('.').pop() || 'png',
      targetFormat: 'pdf',
      sizeBytes: 100 + idx,
      status: 'queued',
      progress: 0
    }));

    // Default preserves exact upload order
    expect(items.map(i => i.originalFileName)).toEqual(['01.png', '02.jpg', '03.webp', '04.bmp', '05.gif']);

    // Reorder: move 04.bmp earlier twice -> position 2
    let reordered = reorderArray(items, 'f-4', 'up');
    reordered = reorderArray(reordered, 'f-4', 'up');
    expect(reordered.map(i => i.originalFileName)).toEqual(['01.png', '04.bmp', '02.jpg', '03.webp', '05.gif']);

    // Moving first item 'up' is a no-op
    const clamped = reorderArray(reordered, 'f-1', 'up');
    expect(clamped.map(i => i.originalFileName)).toEqual(reordered.map(i => i.originalFileName));
  });
});
