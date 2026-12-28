// packages/tool-shell/src/directives/drop-zone.directive.ts
import {
  Directive,
  HostListener,
  input,
  output,
  signal
} from '@angular/core';

export type DropZoneRejectionReason = 'invalid-type' | 'file-too-large' | 'too-many-files';

export interface DropZoneRejectedFile {
  file: File;
  reason: DropZoneRejectionReason;
  message: string;
}

export interface DropZoneValidationOptions {
  acceptedExtensions?: readonly string[];
  acceptedMimeTypes?: readonly string[];
  maxFileSizeBytes?: number;
  maxFiles?: number;
}

export interface DropZoneValidationResult {
  accepted: File[];
  rejected: DropZoneRejectedFile[];
}

/**
 * Validates selected or dropped files against accepted extensions, MIME types,
 * max file size, and batch file count.
 */
export function validateDropZoneFiles(
  files: readonly File[],
  options: DropZoneValidationOptions
): DropZoneValidationResult {
  const accepted: File[] = [];
  const rejected: DropZoneRejectedFile[] = [];

  const normalizedExts = (options.acceptedExtensions || [])
    .map(ext => ext.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);
  const normalizedMimes = (options.acceptedMimeTypes || [])
    .map(mime => mime.trim().toLowerCase())
    .filter(Boolean);
  const maxBytes = options.maxFileSizeBytes ?? 0;
  const maxFiles = options.maxFiles ?? 0;

  for (const file of files) {
    if (normalizedExts.length > 0 || normalizedMimes.length > 0) {
      const ext = file.name.includes('.')
        ? file.name.split('.').pop()?.toLowerCase() || ''
        : '';
      const mime = (file.type || '').toLowerCase();
      const matchesExt = normalizedExts.includes(ext);
      const matchesMime = normalizedMimes.some(allowed =>
        allowed.endsWith('/*')
          ? mime.startsWith(allowed.slice(0, -1))
          : mime === allowed
      );

      if (!matchesExt && !matchesMime) {
        rejected.push({
          file,
          reason: 'invalid-type',
          message: `"${file.name}" is not a supported file type.`
        });
        continue;
      }
    }

    if (maxBytes > 0 && file.size > maxBytes) {
      const limitMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
      rejected.push({
        file,
        reason: 'file-too-large',
        message: `"${file.name}" exceeds the ${limitMb} MB limit.`
      });
      continue;
    }

    if (maxFiles > 0 && accepted.length >= maxFiles) {
      rejected.push({
        file,
        reason: 'too-many-files',
        message: `You can add up to ${maxFiles} files per batch.`
      });
      continue;
    }

    accepted.push(file);
  }

  return { accepted, rejected };
}

export function isEditablePasteTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return Boolean(target.isContentEditable || target.closest('[contenteditable="true"], [contenteditable=""]'));
}

export function extractClipboardFiles(clipboardData: DataTransfer | null | undefined): File[] {
  if (!clipboardData) return [];
  if (clipboardData.files && clipboardData.files.length > 0) {
    return Array.from(clipboardData.files);
  }
  const extracted: File[] = [];
  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) extracted.push(f);
      }
    }
  }
  return extracted;
}

@Directive({
  selector: '[tsDropZone]',
  standalone: true,
  host: {
    '[class.is-drag-over]': 'isDragActive()'
  }
})
export class DropZoneDirective {
  readonly acceptedExtensions = input<readonly string[]>([]);
  readonly acceptedMimeTypes = input<readonly string[]>([]);
  readonly maxFileSizeBytes = input<number>(0);
  readonly maxFiles = input<number>(0);
  readonly enabled = input<boolean>(true);
  readonly acceptPaste = input<boolean>(false);

  readonly dragActiveChange = output<boolean>();
  readonly filesAccepted = output<File[]>();
  readonly filesRejected = output<DropZoneRejectedFile[]>();

  readonly isDragActive = signal<boolean>(false);
  private dragDepth = 0;

  @HostListener('dragenter', ['$event'])
  onDragEnter(event: DragEvent): void {
    if (!this.enabled()) return;
    if (!this.hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragDepth += 1;
    if (!this.isDragActive()) {
      this.isDragActive.set(true);
      this.dragActiveChange.emit(true);
    }
  }

  @HostListener('dragover', ['$event'])
  onDragOver(event: DragEvent): void {
    if (!this.enabled()) return;
    if (!this.hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!this.isDragActive()) {
      this.isDragActive.set(true);
      this.dragActiveChange.emit(true);
    }
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent): void {
    if (!this.enabled()) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0 && this.isDragActive()) {
      this.isDragActive.set(false);
      this.dragActiveChange.emit(false);
    }
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent): void {
    if (!this.enabled()) return;
    event.preventDefault();
    event.stopPropagation();
    this.resetDragState();

    const droppedFiles = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (droppedFiles.length === 0) return;

    this.processFiles(droppedFiles);
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    if (!this.enabled() || !this.acceptPaste()) return;
    if (isEditablePasteTarget(event.target)) return;

    const pastedFiles = extractClipboardFiles(event.clipboardData);
    if (pastedFiles.length === 0) return;

    event.preventDefault();
    this.processFiles(pastedFiles);
  }

  processFiles(files: readonly File[]): void {
    const result = validateDropZoneFiles(files, {
      acceptedExtensions: this.acceptedExtensions(),
      acceptedMimeTypes: this.acceptedMimeTypes(),
      maxFileSizeBytes: this.maxFileSizeBytes(),
      maxFiles: this.maxFiles()
    });

    if (result.rejected.length > 0) {
      this.filesRejected.emit(result.rejected);
    }
    if (result.accepted.length > 0) {
      this.filesAccepted.emit(result.accepted);
    }
  }

  resetDragState(): void {
    this.dragDepth = 0;
    if (this.isDragActive()) {
      this.isDragActive.set(false);
      this.dragActiveChange.emit(false);
    }
  }

  private hasFiles(event: DragEvent): boolean {
    const types = event.dataTransfer?.types;
    if (!types) return true;
    return Array.from(types).includes('Files');
  }
}
