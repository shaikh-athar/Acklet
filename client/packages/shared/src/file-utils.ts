// packages/shared/src/file-utils.ts

export interface ZipDownloadItem {
  filename: string;
  blob: Blob;
  folder?: string;
}

export interface PageRangeParseResult {
  valid: boolean;
  pages: number[];
  groups: number[][];
  error?: string;
}

/**
 * Formats a byte count into a human-readable file size string.
 */
export function formatBytes(bytes?: number, decimals = 1): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

/**
 * Generates a stable deduplication key for a File object.
 */
export function getFileFingerprint(file: Pick<File, 'name' | 'size' | 'lastModified'>): string {
  return `${file.name}__${file.size}__${file.lastModified}`;
}

/**
 * Validates that a file is non-empty and within the allowed byte limit.
 */
export function validateFileSize(
  file: Pick<File, 'name' | 'size'>,
  maxBytes: number
): { valid: boolean; error?: string } {
  if (file.size <= 0) {
    return { valid: false, error: `"${file.name}" is empty (0 bytes).` };
  }
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(maxBytes, 0)} limit.`
    };
  }
  return { valid: true };
}

/**
 * Inspects the initial bytes of a file for the `%PDF-` magic signature.
 */
export function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const searchLimit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i <= searchLimit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Parses and validates 1-based page range expressions (e.g. "1-3, 5, 8-10")
 * against a document's total page count.
 */
export function parsePageRanges(rangeExpr: string, maxPages: number): PageRangeParseResult {
  const clean = (rangeExpr ?? '').trim();
  if (!clean) {
    return { valid: false, pages: [], groups: [], error: 'Enter page numbers or ranges (e.g., 1-3, 5).' };
  }
  if (maxPages < 1) {
    return { valid: false, pages: [], groups: [], error: 'Document has no pages.' };
  }
  if (clean.startsWith(',') || clean.endsWith(',')) {
    return { valid: false, pages: [], groups: [], error: 'Page range cannot start or end with a comma.' };
  }

  const parts = clean.split(',');
  const pages: number[] = [];
  const groups: number[][] = [];
  const seen = new Set<number>();

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) {
      return { valid: false, pages: [], groups: [], error: 'Remove empty commas in the page range.' };
    }

    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) {
      return {
        valid: false,
        pages: [],
        groups: [],
        error: `Invalid range "${part}". Use numbers or ranges like "1-3, 5".`
      };
    }

    const start = parseInt(match[1], 10);
    const end = match[2] ? parseInt(match[2], 10) : start;

    if (start < 1 || end < 1) {
      return { valid: false, pages: [], groups: [], error: 'Page numbers must be 1 or greater.' };
    }
    if (end < start) {
      return {
        valid: false,
        pages: [],
        groups: [],
        error: `Invalid range "${part}": start page must be less than or equal to end page.`
      };
    }
    if (start > maxPages || end > maxPages) {
      return {
        valid: false,
        pages: [],
        groups: [],
        error: `Page ${Math.max(start, end)} exceeds the document's ${maxPages} ${maxPages === 1 ? 'page' : 'pages'}.`
      };
    }

    const group: number[] = [];
    for (let p = start; p <= end; p++) {
      group.push(p);
      if (!seen.has(p)) {
        seen.add(p);
        pages.push(p);
      }
    }
    groups.push(group);
  }

  return { valid: true, pages, groups };
}

/**
 * Formats a sorted or unsorted list of 1-based page numbers into a compact
 * range string (e.g., [1, 2, 3, 5, 8, 9] -> "1-3, 5, 8-9").
 */
export function formatPageSelection(pages: number[]): string {
  const uniqueSorted = [...new Set(pages.filter((p) => Number.isInteger(p) && p >= 1))].sort(
    (a, b) => a - b
  );
  if (uniqueSorted.length === 0) return '';

  const parts: string[] = [];
  let start = uniqueSorted[0];
  let end = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i++) {
    const curr = uniqueSorted[i];
    if (curr === end + 1) {
      end = curr;
    } else {
      parts.push(start === end ? `${start}` : `${start}-${end}`);
      start = curr;
      end = curr;
    }
  }
  parts.push(start === end ? `${start}` : `${start}-${end}`);
  return parts.join(', ');
}

/**
 * Triggers a browser download for a Blob and revokes the temporary object URL.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.style.display = 'none';
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/**
 * Packages multiple Blobs into an in-memory ZIP Blob with filename deduplication.
 */
export async function createZipBlob(items: ZipDownloadItem[]): Promise<Blob | null> {
  const validItems = items.filter((it) => it && it.blob && it.blob.size > 0);
  if (validItems.length === 0) return null;

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const seenNames = new Map<string, number>();

  for (const item of validItems) {
    let name = (item.filename || 'file').replace(/[\\/:*?"<>|]/g, '_');
    if (seenNames.has(name)) {
      const count = seenNames.get(name)! + 1;
      seenNames.set(name, count);
      const dotIdx = name.lastIndexOf('.');
      name = dotIdx !== -1
        ? `${name.substring(0, dotIdx)} (${count})${name.substring(dotIdx)}`
        : `${name} (${count})`;
    } else {
      seenNames.set(name, 0);
    }

    const path = item.folder ? `${item.folder}/${name}` : name;
    zip.file(path, item.blob);
  }

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
}

/**
 * Creates a ZIP archive from items and downloads it.
 */
export async function downloadZip(
  items: ZipDownloadItem[],
  zipFilename = 'acklet-files.zip'
): Promise<void> {
  const zipBlob = await createZipBlob(items);
  if (zipBlob) {
    downloadBlob(zipBlob, zipFilename);
  }
}
