import type { ClipboardItem } from '../services/clipboard-api.service';

export type ClipboardManagerMode = 'import' | 'export';
export type ClipboardImportSourceTab = 'device' | 'search' | 'recent';
export type ClipboardExportDestination = 'device_clipboard' | 'device_download' | 'remote_clipboard';
export type TextConflictPolicy = 'SKIP' | 'APPEND' | 'REPLACE';
export type FileConflictPolicy = 'SKIP' | 'RENAME';

export interface DeviceClipboardCandidate {
  id: string;
  kind: 'text' | 'link' | 'image' | 'file';
  label: string;
  filename?: string;
  mimeType: string;
  formatLabel: string;
  sizeBytes: number;
  supported: boolean;
  unsupportedReason?: string;
  textContent?: string;
  previewUrl?: string;
  detectedUrls?: string[];
  file?: File;
  duplicateReason?: string;
  selected: boolean;
  importStatus?: 'idle' | 'importing' | 'done' | 'skipped' | 'error';
  importProgress?: number;
  importMessage?: string;
}

export type DeviceClipboardReadStatus =
  | 'idle'
  | 'reading'
  | 'ready'
  | 'empty'
  | 'permission_denied'
  | 'unsupported'
  | 'insecure_context'
  | 'unsupported_content'
  | 'error';

export interface DeviceClipboardReadResult {
  status: DeviceClipboardReadStatus;
  message: string;
  candidates: DeviceClipboardCandidate[];
  readAt: number;
}

export interface ClipboardSearchMetadata {
  code: string;
  wordCode?: string;
  title?: string;
  ownerDisplayName?: string;
  ownedByCurrentUser: boolean;
  visibility?: 'PUBLIC_CODE' | 'PRIVATE';
  sourceType: 'ACKLET' | 'AIRVAULT';
  status: 'ACTIVE' | 'EXPIRED' | 'PIN_REQUIRED' | 'UNAUTHORIZED' | 'NOT_FOUND' | 'DISCONNECTED';
  hasPin: boolean;
  isEncrypted: boolean;
  itemCount: number;
  textCount: number;
  imageCount: number;
  fileCount: number;
  totalSizeBytes: number;
  maxTotalShareSizeBytes: number;
  remainingBytes: number;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
}

export interface RemoteImportCandidate {
  id: string;
  item: ClipboardItem;
  kind: 'text' | 'link' | 'image' | 'file';
  name: string;
  mimeType: string;
  sizeBytes: number;
  supported: boolean;
  unsupportedReason?: string;
  duplicateReason?: string;
  decryptedPreviewText?: string;
  selected: boolean;
  status: 'idle' | 'importing' | 'imported' | 'skipped' | 'failed';
  message?: string;
}

export interface ClipboardExportableItem {
  id: string;
  kind: 'text' | 'image' | 'file';
  name: string;
  mimeType: string;
  sizeBytes: number;
  isEncrypted: boolean;
  textContent?: string;
  item?: ClipboardItem;
  selected: boolean;
  compatibleWithDeviceClipboard: boolean;
  compatibilityNote?: string;
  status: 'idle' | 'exporting' | 'exported' | 'skipped' | 'failed';
  message?: string;
}

export interface ClipboardTransferRequest {
  sourceCode?: string;
  sourcePin?: string;
  targetCode?: string;
  targetPin?: string;
  createTargetIfMissing?: boolean;
  targetTitle?: string;
  targetVisibility?: 'PUBLIC_CODE' | 'PRIVATE';
  itemIds: string[];
  textConflictMode?: TextConflictPolicy;
  fileConflictMode?: FileConflictPolicy;
}

export interface ClipboardTransferItemResult {
  sourceItemId: string;
  targetItemId?: string;
  name?: string;
  itemType?: string;
  status: 'IMPORTED' | 'EXPORTED' | 'SKIPPED_DUPLICATE' | 'CONFLICT' | 'FAILED';
  message?: string;
  item?: ClipboardItem;
}

export interface ClipboardTransferResponse {
  sourceCode: string;
  targetCode: string;
  targetCreated: boolean;
  succeededCount: number;
  skippedCount: number;
  failedCount: number;
  results: ClipboardTransferItemResult[];
}
