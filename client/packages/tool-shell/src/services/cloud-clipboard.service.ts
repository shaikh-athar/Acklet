import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  CLOUD_AUTH_TOKEN_PROVIDER,
  buildCloudFetchInitAsync,
  inferMimeFromFilename,
  isCloudEntryAccepted,
  normalizeAcceptTokens
} from './cloud-accept-filter';

export interface AckletClipboardLocalRecord {
  code: string;
  wordCode?: string;
  ownerToken?: string;
  createdAt?: number;
  itemCount?: number;
  isEncrypted?: boolean;
  isActiveRoom?: boolean;
}

export interface AckletClipboardItemDto {
  id: string;
  shareCode: string;
  itemType: 'TEXT' | 'LINK' | 'IMAGE' | 'FILE' | string;
  textContent?: string;
  originalName?: string;
  sizeBytes: number;
  detectedMime?: string;
  createdAt?: string;
  downloadUrl?: string;
  isEncrypted?: boolean;
}

export interface AckletClipboardShareDto {
  code: string;
  title?: string;
  ownerDisplayName?: string;
  ownedByCurrentUser?: boolean;
  visibility?: 'PUBLIC_CODE' | 'PRIVATE' | string;
  hasPin?: boolean;
  items: AckletClipboardItemDto[];
  totalSizeBytes?: number;
  expiresAt?: string;
}

export interface AckletClipboardMetadataDto {
  code: string;
  title?: string;
  ownerDisplayName?: string;
  ownedByCurrentUser: boolean;
  visibility?: string;
  sourceType: string;
  status: 'ACTIVE' | 'EXPIRED' | 'PIN_REQUIRED' | 'UNAUTHORIZED' | 'NOT_FOUND' | 'DISCONNECTED' | string;
  hasPin: boolean;
  isEncrypted: boolean;
  itemCount: number;
  textCount: number;
  imageCount: number;
  fileCount: number;
  totalSizeBytes: number;
  expiresAt?: string;
}

export interface CloudClipboardImportOptions {
  title?: string;
  accept?: readonly string[];
  acceptExtensions?: readonly string[];
  multiple?: boolean;
}

export interface DeviceClipboardPreviewFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'text' | 'link';
  textPreview?: string;
  previewUrl?: string;
  supported: boolean;
  unsupportedReason?: string;
  file: File;
  selected: boolean;
}

interface ApiEnvelope<T> {
  success?: boolean;
  message?: string;
  data: T;
}

const ACTIVE_CODE_KEY = 'acklet_clipboard_active_code';
const RECENT_HISTORY_KEY = 'acklet_clipboard_recent_history';

@Injectable({ providedIn: 'root' })
export class CloudClipboardService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly getToken = inject(CLOUD_AUTH_TOKEN_PROVIDER, { optional: true });
  private readonly apiBase = '/api/v1/clipboard';

  readonly activeModal = signal<'import' | null>(null);
  readonly modalTitle = signal<string>('Import from Clipboard');
  readonly acceptFilters = signal<readonly string[]>([]);
  readonly multipleSelect = signal<boolean>(true);

  private pendingResolve: ((files: File[]) => void) | null = null;

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  isConfigured(): boolean {
    return true;
  }

  openImportPicker(options?: CloudClipboardImportOptions): Promise<File[]> {
    if (!this.isBrowser) return Promise.resolve([]);

    if (this.pendingResolve) {
      this.pendingResolve([]);
      this.pendingResolve = null;
    }

    const mergedAccept = normalizeAcceptTokens([
      ...(options?.accept ?? []),
      ...(options?.acceptExtensions ?? [])
    ]);

    this.modalTitle.set(options?.title || 'Import from Clipboard');
    this.acceptFilters.set(mergedAccept);
    this.multipleSelect.set(options?.multiple !== false);
    this.activeModal.set('import');

    return new Promise<File[]>((resolve) => {
      this.pendingResolve = resolve;
    });
  }

  completeImportSelection(files: File[]): void {
    const resolve = this.pendingResolve;
    this.pendingResolve = null;
    this.activeModal.set(null);
    if (resolve) resolve(files);
  }

  closeModal(): void {
    const resolve = this.pendingResolve;
    this.pendingResolve = null;
    this.activeModal.set(null);
    if (resolve) resolve([]);
  }

  /**
   * Synchronously reads local clipboard metadata (active room code + saved history).
   * Never performs network calls or background synchronization.
   */
  getLocalRecentClipboards(): { activeCode: string | null; records: AckletClipboardLocalRecord[] } {
    if (!this.isBrowser || typeof localStorage === 'undefined') {
      return { activeCode: null, records: [] };
    }

    let activeCode: string | null = null;
    try {
      const rawActive = (localStorage.getItem(ACTIVE_CODE_KEY) || '').trim().toLowerCase();
      if (rawActive) activeCode = rawActive;
    } catch {
      // ignore storage errors
    }

    let records: AckletClipboardLocalRecord[] = [];
    try {
      const raw = localStorage.getItem(RECENT_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          records = parsed
            .filter((r) => r && typeof r.code === 'string' && r.code.trim().length > 0)
            .map((r) => ({
              code: String(r.code).trim().toLowerCase(),
              wordCode: r.wordCode,
              ownerToken: r.ownerToken,
              createdAt: typeof r.createdAt === 'number' ? r.createdAt : undefined,
              itemCount: typeof r.itemCount === 'number' ? r.itemCount : undefined,
              isEncrypted: Boolean(r.isEncrypted),
              isActiveRoom: activeCode !== null && String(r.code).trim().toLowerCase() === activeCode
            }));
        }
      }
    } catch {
      records = [];
    }

    if (activeCode && !records.some((r) => r.code === activeCode)) {
      records.unshift({
        code: activeCode,
        isActiveRoom: true
      });
    } else if (activeCode) {
      records.sort((a, b) => (b.code === activeCode ? 1 : 0) - (a.code === activeCode ? 1 : 0));
    }

    return { activeCode, records };
  }

  findLocalOwnerToken(code: string): string | undefined {
    const clean = code.trim().toLowerCase();
    const { records } = this.getLocalRecentClipboards();
    return records.find((r) => r.code === clean)?.ownerToken;
  }

  async searchClipboards(query: string): Promise<AckletClipboardMetadataDto[]> {
    const q = query.trim();
    if (!q) return [];
    const ownerTok = this.findLocalOwnerToken(q);
    const init = await buildCloudFetchInitAsync(this.getToken, {
      method: 'GET',
      headers: ownerTok ? { 'X-Owner-Token': ownerTok } : undefined
    });
    const res = await fetch(`${this.apiBase}/shares/search?query=${encodeURIComponent(q)}`, init);
    const body = await this.parseJsonSafe<ApiEnvelope<AckletClipboardMetadataDto[]>>(res);
    if (!res.ok) {
      throw new Error(this.mapHttpError(res.status, body?.message, 'Could not search clipboards right now.'));
    }
    return body?.data || [];
  }

  async getShareMetadata(code: string, pin?: string, ownerToken?: string): Promise<AckletClipboardMetadataDto> {
    const clean = code.trim().toLowerCase();
    const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
    const tok = ownerToken || this.findLocalOwnerToken(clean);
    const init = await buildCloudFetchInitAsync(this.getToken, {
      method: 'GET',
      headers: tok ? { 'X-Owner-Token': tok } : undefined
    });
    const res = await fetch(`${this.apiBase}/shares/${encodeURIComponent(clean)}/metadata${qs}`, init);
    const body = await this.parseJsonSafe<ApiEnvelope<AckletClipboardMetadataDto>>(res);
    if (!res.ok) {
      throw new Error(this.mapHttpError(res.status, body?.message, `Could not check clipboard "${clean}".`));
    }
    if (!body?.data) {
      throw new Error(`Clipboard "${clean}" was not found.`);
    }
    return body.data;
  }

  async getShareContents(code: string, pin?: string, ownerToken?: string): Promise<AckletClipboardShareDto> {
    const clean = code.trim().toLowerCase();
    const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
    const tok = ownerToken || this.findLocalOwnerToken(clean);
    const init = await buildCloudFetchInitAsync(this.getToken, {
      method: 'GET',
      headers: tok ? { 'X-Owner-Token': tok } : undefined
    });
    const res = await fetch(`${this.apiBase}/shares/${encodeURIComponent(clean)}${qs}`, init);
    const body = await this.parseJsonSafe<ApiEnvelope<AckletClipboardShareDto>>(res);
    if (!res.ok) {
      throw new Error(this.mapHttpError(res.status, body?.message, `Could not load clipboard "${clean}".`));
    }
    if (!body?.data) {
      throw new Error(`Clipboard "${clean}" returned empty data.`);
    }
    return body.data;
  }

  async downloadClipboardItemAsFile(
    code: string,
    item: AckletClipboardItemDto,
    pin?: string,
    ownerToken?: string
  ): Promise<File> {
    if (item.itemType === 'TEXT' || item.itemType === 'LINK') {
      let plain = item.textContent || '';
      if (item.isEncrypted && plain) {
        plain = await this.tryDecryptText(plain, code);
      }
      const filename = item.originalName || `clipboard-${code}-note.txt`;
      return new File([plain], filename, { type: 'text/plain' });
    }

    const clean = code.trim().toLowerCase();
    const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
    const tok = ownerToken || this.findLocalOwnerToken(clean);
    const init = await buildCloudFetchInitAsync(this.getToken, {
      method: 'GET',
      headers: tok ? { 'X-Owner-Token': tok } : undefined
    });

    const url = `${this.apiBase}/shares/${encodeURIComponent(clean)}/items/${encodeURIComponent(item.id)}/download${qs}`;
    const res = await fetch(url, init);
    if (!res.ok) {
      throw new Error(this.mapHttpError(res.status, undefined, `Failed to download "${item.originalName || 'file'}".`));
    }

    const blob = await res.blob();
    const filename = item.originalName || `clipboard-${item.id}`;
    const mime =
      (item.detectedMime && item.detectedMime !== 'application/octet-stream' ? item.detectedMime : '') ||
      blob.type ||
      inferMimeFromFilename(filename);

    return new File([blob], filename, { type: mime });
  }

  isItemAcceptedByFilter(item: AckletClipboardItemDto, acceptTokens: readonly string[]): boolean {
    if (!acceptTokens || acceptTokens.length === 0) return true;
    const isText = item.itemType === 'TEXT' || item.itemType === 'LINK';
    const name = isText ? (item.originalName || 'note.txt') : (item.originalName || 'file');
    const mime = isText ? 'text/plain' : (item.detectedMime || inferMimeFromFilename(name));
    return isCloudEntryAccepted(
      {
        name,
        isFolder: false,
        mimeType: mime
      },
      acceptTokens
    );
  }

  /**
   * Explicitly reads ONLY the currently accessible OS device clipboard entry.
   */
  async readDeviceClipboardPreview(acceptTokens: readonly string[]): Promise<{
    status: 'ready' | 'empty' | 'permission_denied' | 'unsupported' | 'error';
    message: string;
    items: DeviceClipboardPreviewFile[];
  }> {
    if (!this.isBrowser || typeof navigator === 'undefined' || !navigator.clipboard) {
      return {
        status: 'unsupported',
        message: 'Browser clipboard reading requires HTTPS or localhost.',
        items: []
      };
    }

    const out: DeviceClipboardPreviewFile[] = [];
    const seen = new Set<string>();
    let idx = 0;

    try {
      if (typeof navigator.clipboard.read === 'function') {
        const clipItems = await navigator.clipboard.read();
        for (const clip of clipItems) {
          for (const type of clip.types) {
            if (type.startsWith('image/')) {
              const blob = await clip.getType(type);
              if (!blob || blob.size === 0) continue;
              const sig = `${type}|${blob.size}`;
              if (seen.has(sig)) continue;
              seen.add(sig);

              const ext = (type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
              const name = `clipboard-image-${Date.now()}.${ext}`;
              const file = new File([blob], name, { type });
              const supported = isCloudEntryAccepted(
                { name, isFolder: false, mimeType: type },
                acceptTokens
              );
              const previewUrl =
                typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
                  ? URL.createObjectURL(blob)
                  : undefined;

              out.push({
                id: `dev_${++idx}`,
                name,
                mimeType: type,
                sizeBytes: blob.size,
                kind: 'image',
                previewUrl,
                supported,
                unsupportedReason: supported ? undefined : `Format "${type}" is not accepted by this tool.`,
                file,
                selected: supported
              });
            }
          }

          if (clip.types.includes('text/plain')) {
            const textBlob = await clip.getType('text/plain');
            const text = await textBlob.text();
            if (text && text.trim()) {
              const name = `clipboard-text-${Date.now()}.txt`;
              const file = new File([text], name, { type: 'text/plain' });
              const supported = isCloudEntryAccepted(
                { name, isFolder: false, mimeType: 'text/plain' },
                acceptTokens
              );
              out.push({
                id: `dev_${++idx}`,
                name,
                mimeType: 'text/plain',
                sizeBytes: file.size,
                kind: /^https?:\/\//i.test(text.trim()) ? 'link' : 'text',
                textPreview: text,
                supported,
                unsupportedReason: supported ? undefined : 'Plain text is not accepted by this tool.',
                file,
                selected: supported
              });
            }
          }
        }
      }

      if (out.length === 0 && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          const name = `clipboard-text-${Date.now()}.txt`;
          const file = new File([text], name, { type: 'text/plain' });
          const supported = isCloudEntryAccepted(
            { name, isFolder: false, mimeType: 'text/plain' },
            acceptTokens
          );
          out.push({
            id: `dev_${++idx}`,
            name,
            mimeType: 'text/plain',
            sizeBytes: file.size,
            kind: /^https?:\/\//i.test(text.trim()) ? 'link' : 'text',
            textPreview: text,
            supported,
            unsupportedReason: supported ? undefined : 'Plain text is not accepted by this tool.',
            file,
            selected: supported
          });
        }
      }

      if (out.length === 0) {
        return {
          status: 'empty',
          message: 'Your device clipboard is empty. Copy a supported file/image, or choose an Online Clipboard room above.',
          items: []
        };
      }

      return {
        status: 'ready',
        message: `Found ${out.filter((i) => i.supported).length} supported item(s) in your device clipboard.`,
        items: out
      };
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || msg.includes('denied') || msg.includes('permission')) {
        return {
          status: 'permission_denied',
          message: 'Clipboard permission was denied. Allow clipboard access or import directly from your Acklet Online Clipboard above.',
          items: []
        };
      }
      return {
        status: 'error',
        message: 'Could not read your device clipboard. You can still import files from your Acklet Online Clipboard above.',
        items: []
      };
    }
  }

  private async tryDecryptText(encryptedJson: string, code: string): Promise<string> {
    try {
      const parsed = JSON.parse(encryptedJson) as { iv?: string; ciphertext?: string; ct?: string };
      const ivB64 = parsed.iv;
      const ctB64 = parsed.ciphertext || parsed.ct;
      if (!ivB64 || !ctB64 || typeof crypto === 'undefined' || !crypto.subtle) {
        return encryptedJson;
      }
      const enc = new TextEncoder();
      const rawCode = enc.encode(code.trim().toLowerCase());
      const digest = await crypto.subtle.digest('SHA-256', rawCode);
      const key = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['decrypt']);
      const iv = Uint8Array.from(atob(ivB64), (c) => c.charCodeAt(0));
      const ct = Uint8Array.from(atob(ctB64), (c) => c.charCodeAt(0));
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return new TextDecoder().decode(plainBuf);
    } catch {
      return encryptedJson;
    }
  }

  private async parseJsonSafe<T>(res: Response): Promise<T | null> {
    try {
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  private mapHttpError(status: number, serverMessage?: string, fallback = 'Request failed'): string {
    switch (status) {
      case 401:
        return serverMessage || 'Clipboard PIN required or session expired.';
      case 403:
        return serverMessage || 'You do not have permission to access this private clipboard.';
      case 404:
        return serverMessage || 'Clipboard not found or deleted.';
      case 410:
        return serverMessage || 'This clipboard has expired.';
      case 429:
        return 'Too many requests. Please wait a moment and try again.';
      default:
        return serverMessage || fallback;
    }
  }
}
