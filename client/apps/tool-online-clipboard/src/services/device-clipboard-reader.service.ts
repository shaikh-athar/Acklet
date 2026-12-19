import { Injectable, inject } from '@angular/core';
import { ToolI18nService } from '@acklet/tool-shell';
import { CLIPBOARD_CONFIG } from '../clipboard.config';
import type {
  ClipboardExportableItem,
  DeviceClipboardCandidate,
  DeviceClipboardReadResult
} from '../models/clipboard-manager.models';
import type { ClipboardItem } from './clipboard-api.service';

const SUPPORTED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/bmp',
  'image/avif'
]);

const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'com', 'msi', 'dll', 'vbs', 'ps1', 'scr', 'jar', 'app'
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'text/plain': 'txt',
  'text/html': 'html',
  'application/pdf': 'pdf',
  'application/json': 'json'
};

export interface DeviceReadExistingContext {
  existingText?: string;
  existingFiles?: ClipboardItem[];
}

export interface DeviceClipboardCapabilities {
  isSecureContext: boolean;
  canReadItems: boolean;
  canReadText: boolean;
  canWriteText: boolean;
  canWriteImages: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class DeviceClipboardReaderService {
  private readonly i18n: ToolI18nService | null = (() => {
    try {
      return inject(ToolI18nService, { optional: true });
    } catch {
      return null;
    }
  })();

  private t(key: string, fallback: string, params?: Record<string, string | number>): string {
    if (this.i18n) {
      return this.i18n.t(key, params);
    }
    if (!params) return fallback;
    return fallback.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) =>
      params[k] !== undefined ? String(params[k]) : ''
    );
  }

  private plural(
    count: number,
    prefix: string,
    fallbackOne: string,
    fallbackOther: string,
    params?: Record<string, string | number>
  ): string {
    if (this.i18n) {
      return this.i18n.plural(count, prefix, params);
    }
    const tpl = count === 1 ? fallbackOne : fallbackOther;
    const merged: Record<string, string | number> = { ...params, count };
    return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) =>
      merged[k] !== undefined ? String(merged[k]) : ''
    );
  }

  getCapabilities(): DeviceClipboardCapabilities {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return {
        isSecureContext: false,
        canReadItems: false,
        canReadText: false,
        canWriteText: false,
        canWriteImages: false
      };
    }

    const secure = Boolean(window.isSecureContext);
    const clip = navigator.clipboard;
    return {
      isSecureContext: secure,
      canReadItems: Boolean(clip && typeof clip.read === 'function'),
      canReadText: Boolean(clip && typeof clip.readText === 'function'),
      canWriteText: Boolean(clip && typeof clip.writeText === 'function'),
      canWriteImages: Boolean(clip && typeof clip.write === 'function' && typeof ClipboardItem !== 'undefined')
    };
  }

  /**
   * Explicitly reads ONLY the currently accessible OS clipboard entry after user interaction.
   * Never claims access to historical OS clipboard entries.
   */
  async readDeviceClipboard(context: DeviceReadExistingContext = {}): Promise<DeviceClipboardReadResult> {
    const caps = this.getCapabilities();
    if (!caps.isSecureContext && typeof navigator !== 'undefined' && !navigator.clipboard) {
      return {
        status: 'insecure_context',
        message: this.t('clipboard.device.insecureContext', 'Browser clipboard access requires HTTPS or localhost.'),
        candidates: [],
        readAt: Date.now()
      };
    }

    if (typeof navigator === 'undefined' || !navigator.clipboard || (!caps.canReadItems && !caps.canReadText)) {
      return {
        status: 'unsupported',
        message: this.t(
          'clipboard.device.unsupportedBrowser',
          'Direct clipboard reading is not supported in this browser. You can still paste directly with Ctrl+V / Cmd+V.'
        ),
        candidates: [],
        readAt: Date.now()
      };
    }

    const candidates: DeviceClipboardCandidate[] = [];
    const seenBlobSignatures = new Set<string>();
    let sawUnsupportedOnly = false;
    let idCounter = 0;

    try {
      if (caps.canReadItems) {
        const clipItems = await navigator.clipboard.read();
        for (const item of clipItems) {
          const types = Array.from(item.types || []);
          if (types.length === 0) continue;

          // Prioritize image / rich representations when available
          const imageTypes = types.filter((t) => t.toLowerCase().startsWith('image/'));
          for (const mimeRaw of imageTypes) {
            const mime = mimeRaw.toLowerCase();
            try {
              const blob = await item.getType(mimeRaw);
              if (!blob || blob.size === 0) continue;
              const sig = `${mime}|${blob.size}`;
              if (seenBlobSignatures.has(sig)) continue;
              seenBlobSignatures.add(sig);

              const ext = MIME_TO_EXT[mime] || mime.split('/')[1]?.replace(/[^a-z0-9]/g, '') || 'png';
              const filename = this.buildClipFilename('Clipboard-image', ext);
              const file = new File([blob], filename, { type: mime });
              const supportedMime = SUPPORTED_IMAGE_MIMES.has(mime);
              const tooLarge = file.size > CLIPBOARD_CONFIG.maxFileSizeBytes;
              const duplicate = this.findFileDuplicateReason(filename, file.size, context.existingFiles);
              const previewUrl = supportedMime && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
                ? URL.createObjectURL(blob)
                : undefined;

              candidates.push({
                id: `dev_${++idCounter}`,
                kind: 'image',
                label: filename,
                filename,
                mimeType: mime,
                formatLabel: this.t('clipboard.device.imageFormat', '{{ext}} Image', { ext: ext.toUpperCase() }),
                sizeBytes: file.size,
                supported: supportedMime && !tooLarge,
                unsupportedReason: !supportedMime
                  ? this.t('clipboard.device.unsupportedImage', 'Image format "{{mime}}" is not supported.', { mime })
                  : tooLarge
                    ? this.t('clipboard.device.exceedsFileLimit', 'Exceeds the 200 MB single-file limit.')
                    : undefined,
                previewUrl,
                file,
                duplicateReason: duplicate,
                selected: supportedMime && !tooLarge && !duplicate,
                importStatus: 'idle',
                importProgress: 0
              });
            } catch {
              sawUnsupportedOnly = true;
            }
          }

          // Text representation (prefer text/plain; fallback to stripped text/html if plain absent)
          if (types.includes('text/plain')) {
            try {
              const textBlob = await item.getType('text/plain');
              const text = await textBlob.text();
              if (text && text.length > 0) {
                const candidate = this.buildTextCandidate(++idCounter, text, 'text/plain', context.existingText);
                candidates.push(candidate);
              }
            } catch {
              // ignore individual representation error
            }
          } else if (types.includes('text/html') && imageTypes.length === 0) {
            try {
              const htmlBlob = await item.getType('text/html');
              const rawHtml = await htmlBlob.text();
              const plain = this.stripHtmlSafely(rawHtml);
              if (plain.trim()) {
                const candidate = this.buildTextCandidate(++idCounter, plain, 'text/plain', context.existingText);
                candidates.push(candidate);
              }
            } catch {
              sawUnsupportedOnly = true;
            }
          }

          // Surface remaining explicitly unsupported non-standard MIME entries if nothing supported came from this item
          const hasSupportedFromItem = imageTypes.length > 0 || types.includes('text/plain') || types.includes('text/html');
          if (!hasSupportedFromItem) {
            sawUnsupportedOnly = true;
            const firstMime = types[0] || 'application/octet-stream';
            let sizeBytes = 0;
            try {
              const b = await item.getType(firstMime);
              sizeBytes = b.size;
            } catch {
              // unavailable
            }
            candidates.push({
              id: `dev_${++idCounter}`,
              kind: 'file',
              label: this.t('clipboard.device.dataLabel', 'Clipboard data ({{mime}})', { mime: firstMime }),
              mimeType: firstMime,
              formatLabel: firstMime,
              sizeBytes,
              supported: false,
              unsupportedReason: this.t(
                'clipboard.device.unsupportedFormat',
                'Format "{{mime}}" is not supported by Online Clipboard.',
                { mime: firstMime }
              ),
              selected: false,
              importStatus: 'idle'
            });
          }
        }
      }

      // Fallback / supplement via readText() if read() yielded nothing
      if (candidates.length === 0 && caps.canReadText) {
        const text = await navigator.clipboard.readText();
        if (text && text.length > 0) {
          candidates.push(this.buildTextCandidate(++idCounter, text, 'text/plain', context.existingText));
        }
      }

      if (candidates.length === 0) {
        return {
          status: sawUnsupportedOnly ? 'unsupported_content' : 'empty',
          message: sawUnsupportedOnly
            ? this.t(
                'clipboard.device.unsupportedOnly',
                'Your system clipboard contains a format that browsers cannot expose safely here.'
              )
            : this.t(
                'clipboard.device.empty',
                'Your system clipboard is currently empty. Copy text, links, or an image and click Read Again.'
              ),
          candidates: [],
          readAt: Date.now()
        };
      }

      const supportedCount = candidates.filter((c) => c.supported).length;
      if (supportedCount === 0) {
        return {
          status: 'unsupported_content',
          message: this.t(
            'clipboard.device.allUnsupported',
            'Detected clipboard data is not in a supported format or exceeds limits.'
          ),
          candidates,
          readAt: Date.now()
        };
      }

      return {
        status: 'ready',
        message: this.plural(
          supportedCount,
          'clipboard.device.foundSupportedPlural',
          'Found {{count}} supported item currently in your device clipboard.',
          'Found {{count}} supported items currently in your device clipboard.'
        ),
        candidates,
        readAt: Date.now()
      };
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || msg.includes('denied') || msg.includes('permission')) {
        return {
          status: 'permission_denied',
          message: this.t(
            'clipboard.device.permissionDenied',
            'Clipboard permission was denied. Allow clipboard access in your browser address bar, or press Ctrl+V / Cmd+V directly.'
          ),
          candidates: [],
          readAt: Date.now()
        };
      }
      if (!caps.isSecureContext) {
        return {
          status: 'insecure_context',
          message: this.t('clipboard.device.insecureRead', 'Clipboard reading requires HTTPS or localhost.'),
          candidates: [],
          readAt: Date.now()
        };
      }
      return {
        status: 'error',
        message: this.t(
          'clipboard.device.readError',
          'Could not read the system clipboard. Click "Read Clipboard" again or paste with Ctrl+V / Cmd+V.'
        ),
        candidates: [],
        readAt: Date.now()
      };
    }
  }

  /**
   * Exports a single text or image item cleanly into the user's device clipboard.
   */
  async writeToDeviceClipboard(item: ClipboardExportableItem, resolvedBlob?: Blob): Promise<{ ok: boolean; message: string }> {
    const caps = this.getCapabilities();
    if (!caps.isSecureContext && typeof navigator !== 'undefined' && !navigator.clipboard) {
      return {
        ok: false,
        message: this.t('clipboard.device.insecureWrite', 'Writing to the device clipboard requires HTTPS or localhost.')
      };
    }

    if (item.kind === 'text') {
      if (!caps.canWriteText) {
        return {
          ok: false,
          message: this.t('clipboard.device.writeTextUnsupported', 'Browser does not support writing text to clipboard.')
        };
      }
      const text = item.textContent || '';
      if (!text.trim()) {
        return { ok: false, message: this.t('clipboard.device.textEmpty', 'Selected text item is empty.') };
      }
      try {
        await navigator.clipboard.writeText(text);
        return { ok: true, message: this.t('clipboard.device.textCopied', 'Text copied to your device clipboard.') };
      } catch {
        return {
          ok: false,
          message: this.t('clipboard.device.writeTextDenied', 'Permission denied while writing text to your device clipboard.')
        };
      }
    }

    if (item.kind === 'image') {
      if (!caps.canWriteImages) {
        return {
          ok: false,
          message: this.t(
            'clipboard.device.writeImageUnsupported',
            'This browser does not support writing images directly to the clipboard. Download the image instead.'
          )
        };
      }
      if (!resolvedBlob || resolvedBlob.size === 0) {
        return {
          ok: false,
          message: this.t('clipboard.device.imageLoadFailed', 'Image payload could not be loaded for clipboard copy.')
        };
      }
      try {
        const pngBlob = resolvedBlob.type === 'image/png'
          ? resolvedBlob
          : await this.convertImageBlobToPng(resolvedBlob);
        const clipItem = new ClipboardItem({ 'image/png': pngBlob });
        await navigator.clipboard.write([clipItem]);
        return {
          ok: true,
          message: this.t('clipboard.device.imageCopied', '"{{name}}" copied to your device clipboard.', { name: item.name })
        };
      } catch {
        return {
          ok: false,
          message: this.t(
            'clipboard.device.writeImageBlocked',
            'Browser blocked writing this image to clipboard. Try downloading it to your device instead.'
          )
        };
      }
    }

    return {
      ok: false,
      message: this.t(
        'clipboard.device.binaryUnsupported',
        'Binary files cannot be placed onto the browser clipboard. Choose "Download to Device" or send to another Acklet clipboard.'
      )
    };
  }

  revokeCandidatePreviews(candidates: DeviceClipboardCandidate[]): void {
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
    for (const c of candidates) {
      if (c.previewUrl) {
        try {
          URL.revokeObjectURL(c.previewUrl);
        } catch {
          // ignore
        }
      }
    }
  }

  detectUrls(text: string): string[] {
    if (!text) return [];
    const matches = text.match(/\bhttps?:\/\/[^\s<>"'{}|\\^`[\]]+/gi) || [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (let u of matches) {
      u = u.replace(/[.,;:!?)]+$/, '');
      try {
        const parsed = new URL(u);
        if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !seen.has(u)) {
          seen.add(u);
          out.push(u);
        }
      } catch {
        // ignore invalid URL
      }
    }
    return out;
  }

  isExtensionAllowed(filename: string): boolean {
    const ext = filename.split('.').pop()?.toLowerCase().trim() || '';
    return !ext || !DANGEROUS_EXTENSIONS.has(ext);
  }

  private buildTextCandidate(
    index: number,
    text: string,
    mimeType: string,
    existingText?: string
  ): DeviceClipboardCandidate {
    const sizeBytes = new Blob([text]).size;
    const urls = this.detectUrls(text);
    const isSingleUrl = urls.length === 1 && text.trim() === urls[0];
    const tooLarge = sizeBytes > CLIPBOARD_CONFIG.maxTextSizeBytes;
    const isEmpty = text.trim().length === 0;
    const normalizedExisting = (existingText || '').trim();
    const isDuplicate = normalizedExisting.length > 0 && normalizedExisting === text.trim();

    return {
      id: `dev_${index}`,
      kind: isSingleUrl ? 'link' : 'text',
      label: isSingleUrl
        ? urls[0]
        : this.t('clipboard.device.copiedTextBytes', 'Copied text ({{bytes}} bytes)', {
            bytes: this.i18n ? this.i18n.formatNumber(sizeBytes) : sizeBytes.toLocaleString()
          }),
      filename: this.buildClipFilename('Clipboard-text', 'txt'),
      mimeType,
      formatLabel: isSingleUrl
        ? this.t('clipboard.device.urlLink', 'URL Link')
        : this.t('clipboard.device.plainText', 'Plain Text'),
      sizeBytes,
      supported: !tooLarge && !isEmpty,
      unsupportedReason: tooLarge ? this.t('clipboard.device.textExceedsLimit', 'Text exceeds the 50 MB clipboard text limit.') : undefined,
      textContent: text,
      detectedUrls: urls,
      duplicateReason: isDuplicate ? this.t('clipboard.device.duplicateText', 'Identical text is already in this clipboard.') : undefined,
      selected: !tooLarge && !isEmpty && !isDuplicate,
      importStatus: 'idle',
      importProgress: 0
    };
  }

  private findFileDuplicateReason(filename: string, sizeBytes: number, existingFiles?: ClipboardItem[]): string | undefined {
    if (!existingFiles || existingFiles.length === 0) return undefined;
    const match = existingFiles.find(
      (f) => f.originalName?.toLowerCase() === filename.toLowerCase() && f.sizeBytes === sizeBytes
    );
    return match ? this.t('clipboard.device.duplicateFile', 'A file with the same name and size already exists.') : undefined;
  }

  private buildClipFilename(prefix: string, ext: string): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    return `${prefix}-${stamp}.${ext}`;
  }

  private stripHtmlSafely(html: string): string {
    if (typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return doc.body?.textContent || '';
      } catch {
        // fallback below
      }
    }
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private async convertImageBlobToPng(blob: Blob): Promise<Blob> {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      throw new Error('Canvas image conversion unavailable');
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 1;
      canvas.height = img.naturalHeight || img.height || 1;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D context unavailable');
      ctx.drawImage(img, 0, 0);
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((out) => {
          if (out) resolve(out);
          else reject(new Error('PNG encode failed'));
        }, 'image/png');
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
