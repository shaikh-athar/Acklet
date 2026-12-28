import { logFilePerf } from './translate-perf-log.util';

export const SUPPORTED_TRANSLATE_EXTENSIONS = [
  'pdf', 'docx', 'pptx', 'xlsx', 'md', 'markdown', 'txt', 'rtf', 'odt', 'html', 'htm', 'epub', 'srt', 'vtt', 'csv'
] as const;

export const DEFAULT_LIMITS = {
  maxFileSizeBytes: 26_214_400, // 25 MB
  maxFileCount: 10,
  maxPages: 50,
};

export interface FilePrecheckResult {
  valid: boolean;
  extension: string;
  estimatedPages: number;
  error?: string;
}

export function extractFileExtension(filename: string): string {
  if (!filename || !filename.includes('.')) return '';
  const ext = filename.split('.').pop()?.toLowerCase().trim() ?? '';
  if (ext === 'markdown') return 'md';
  if (ext === 'htm') return 'html';
  return ext;
}

export function estimatePdfPageCountFromBytes(bytes: Uint8Array): number {
  try {
    // Scan full PDF byte buffer for both leaf /Page dictionaries and root /Pages /Count
    const decoder = new TextDecoder('latin1');
    const text = decoder.decode(bytes);
    const leafMatches = text.match(/\/Type\s*\/Page\b(?!s)/g);
    const leafCount = leafMatches ? leafMatches.length : 0;

    let rootCount = 0;
    const countMatches = text.matchAll(/\/Type\s*\/Pages\b[\s\S]{0,400}?\/Count\s+(\d+)/g);
    for (const m of countMatches) {
      const parsed = Number.parseInt(m[1], 10);
      if (Number.isFinite(parsed) && parsed > rootCount) {
        rootCount = parsed;
      }
    }
    const revMatches = text.matchAll(/\/Count\s+(\d+)[\s\S]{0,400}?\/Type\s*\/Pages\b/g);
    for (const m of revMatches) {
      const parsed = Number.parseInt(m[1], 10);
      if (Number.isFinite(parsed) && parsed > rootCount) {
        rootCount = parsed;
      }
    }

    const best = Math.max(leafCount, rootCount);
    if (best > 0) {
      return best;
    }
  } catch {
    // Fallback to 1 if unreadable
  }
  return 1;
}

async function countPdfPagesAccurate(file: File): Promise<{ validHeader: boolean; pages: number }> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const fullBytes = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder('ascii').decode(fullBytes.slice(0, 5));
  if (!header.startsWith('%PDF')) {
    return { validHeader: false, pages: 0 };
  }
  if (typeof window !== 'undefined') {
    try {
      const pdfjs = await import('pdfjs-dist');
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';
      }
      const loadingTask = pdfjs.getDocument({ data: fullBytes });
      const doc = await loadingTask.promise;
      const numPages = doc.numPages;
      await loadingTask.destroy();
      if (numPages > 0) {
        logFilePerf('PAGE_COUNT', 'END', {
          fileExt: 'pdf',
          durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
          pages: numPages,
          sizeBytes: file.size,
        });
        return { validHeader: true, pages: numPages };
      }
    } catch {
      // Fallback to byte-level object count below
    }
  }
  const est = estimatePdfPageCountFromBytes(fullBytes);
  logFilePerf('PAGE_COUNT', 'END', {
    fileExt: 'pdf',
    durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
    pages: est,
    fallback: true,
    sizeBytes: file.size,
  });
  return { validHeader: true, pages: est };
}

export async function precheckFileBeforeUpload(
  file: File,
  limits: { maxFileSizeBytes: number; maxPages: number } = DEFAULT_LIMITS
): Promise<FilePrecheckResult> {
  const ext = extractFileExtension(file.name);
  if (!ext || !(SUPPORTED_TRANSLATE_EXTENSIONS as readonly string[]).includes(file.name.split('.').pop()?.toLowerCase().trim() ?? '')) {
    return {
      valid: false,
      extension: ext,
      estimatedPages: 0,
      error: `"${file.name}" is not a supported format. Supported: PDF, DOCX, PPTX, XLSX, MD, TXT, RTF, ODT, HTML, EPUB, SRT, VTT, CSV.`,
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      extension: ext,
      estimatedPages: 0,
      error: `"${file.name}" is empty (0 bytes).`,
    };
  }

  if (file.size > limits.maxFileSizeBytes) {
    const maxMb = Math.max(1, Math.round(limits.maxFileSizeBytes / (1024 * 1024)));
    return {
      valid: false,
      extension: ext,
      estimatedPages: 0,
      error: `"${file.name}" exceeds the ${maxMb} MB file size limit.`,
    };
  }

  let estimatedPages = 1;
  if (ext === 'pdf') {
    try {
      const counted = await countPdfPagesAccurate(file);
      if (!counted.validHeader) {
        return {
          valid: false,
          extension: ext,
          estimatedPages: 0,
          error: `"${file.name}" does not appear to be a valid PDF file.`,
        };
      }
      estimatedPages = counted.pages;
      if (estimatedPages > limits.maxPages) {
        return {
          valid: false,
          extension: ext,
          estimatedPages,
          error: `This PDF has ${estimatedPages} pages. The maximum is ${limits.maxPages} pages.`,
        };
      }
    } catch {
      estimatedPages = 1;
    }
  }

  return { valid: true, extension: ext, estimatedPages };
}

export function parseGlossaryCsv(csvText: string): Array<{ source: string; target: string }> {
  if (!csvText || !csvText.trim()) return [];
  const lines = csvText.replace(/\r\n/g, '\n').split('\n');
  const results: Array<{ source: string; target: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cells = splitCsvLine(line);
    if (cells.length < 2) continue;
    const src = cells[0].trim();
    const tgt = cells[1].trim();
    if (!src || !tgt) continue;
    // Skip optional header row
    if (i === 0 && /^(source|term|original|from)$/i.test(src) && /^(target|translation|locked|to)$/i.test(tgt)) {
      continue;
    }
    results.push({ source: src, target: tgt });
  }
  return results;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}
