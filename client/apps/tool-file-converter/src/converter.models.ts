// apps/tool-file-converter/src/converter.models.ts

export type ConversionStatus = 'PENDING' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'DONE' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED';

export type FileItemStatus = 'queued' | 'uploading' | 'converting' | 'ready' | 'failed';

export interface StructureChip {
  type: 'headings' | 'tables' | 'columns' | 'images' | string;
  label: string;
  count: number;
  lowConfidence: boolean;
  confidenceLabel: string;
}

export interface StructureReviewItem {
  page: number;
  blockType: string;
  reason: string;
  snippet?: string;
  confidence: number;
}

export interface StructureReport {
  headingsCount: number;
  tablesCount: number;
  columnsCount: number;
  imagesCount: number;
  hasLowConfidence: boolean;
  chips?: StructureChip[];
  summary: string;
  fidelityLevel?: 'high' | 'medium' | 'low';
  fidelityReasons?: string[];
  recommendedTarget?: string;
  hasScannedPages?: boolean;
  reviewItems?: StructureReviewItem[];
}

export interface FileJobItem {
  fileId: string;
  outputFileId?: string;
  batchJobId?: string;
  originalFileName: string;
  sanitizedFileName: string;
  sourceFormat: string;
  targetFormat: string;
  sizeBytes: number;
  convertedSizeBytes?: number;
  outputSha256?: string;
  status: FileItemStatus;
  progress: number;
  errorCode?: string;
  errorMessage?: string;
  downloadUrl?: string;
  structureReport?: StructureReport;
  nativeFile?: File;
  isExpanded?: boolean;
  runtime?: 'server' | 'browser';
  tier?: 'stable' | 'beta';
  queue?: string;
  queueMessage?: string;
  customOptions?: Partial<ConversionOptions>;
  dimensions?: { width: number; height: number };
  pageCount?: number;
}

export interface ConversionTransforms {
  rotateAngle: number; // 0, 90, 180, 270
  flipH: boolean;
}

export interface ConversionOptions {
  targetFormat: string;
  fidelity: 'editable' | 'balanced' | 'exact';
  ocr: boolean;
  keepImages: boolean;
  pageRange: string;
  dpi?: number;
  quality?: number;
  resizeMode?: 'none' | 'maxWidth' | 'maxHeight' | 'custom';
  resizeDimension?: number;
  resizeWidth?: number;
  resizeHeight?: number;
  transforms?: ConversionTransforms;
  deliveryMode: 'individual' | 'zip';
  sheetSelection?: string;
  indentation?: string;
  flatten?: boolean;
  pageFit?: 'fit' | 'actual';
  audioBitrate?: '128' | '192' | '320';
  videoResolution?: '720p' | '1080p';
}

export interface RemoteFileJobItem {
  fileId: string;
  originalFileName: string;
  sanitizedFileName: string;
  sourceFormat: string;
  targetFormat: string;
  sizeBytes: number;
  convertedSizeBytes?: number;
  status: ConversionStatus;
  progress: number;
  errorCode?: string;
  errorMessage?: string;
  downloadUrl?: string;
  outputPageCount?: number;
  outputSha256?: string;
  structureReport?: StructureReport;
  runtime?: 'server' | 'browser';
  tier?: 'stable' | 'beta';
  queue?: string;
  queueMessage?: string;
}

export type PlatformProvider = 'google' | 'microsoft';
export type PlatformAppId = 'msword' | 'msexcel' | 'msppt' | 'gdocs' | 'gsheets' | 'gslides';
export type PlatformActionAppId = PlatformAppId | 'gdrive';
export type PlatformButtonState = 'idle' | 'preparing' | 'uploading' | 'ready_to_launch' | 'opening' | 'opened' | 'failed';

export interface PlatformStatusResponse {
  google: { configured: boolean; connected: boolean };
  microsoft: { configured: boolean; connected: boolean };
}

export interface BatchJob {
  jobId: string;
  version?: number;
  status: ConversionStatus;
  progress: number;
  files: RemoteFileJobItem[];
  options: ConversionOptions;
  zipDownloadUrl?: string;
  createdAt?: string;
  completedAt?: string;
}

export interface ConversionResult {
  jobId: string;
  originalFileName: string;
  sanitizedFileName: string;
  sourceFormat: string;
  targetFormat: string;
  status: ConversionStatus;
  downloadUrl?: string;
  sourceSizeBytes?: number;
  convertedSizeBytes?: number;
  durationMs?: number;
  errorMessage?: string;
  createdAt?: string;
  completedAt?: string;
}

export interface SupportedFormatItem {
  extension: string;
  name: string;
  mimeType: string;
  family: string;
  supportedTargets: string[];
}

export interface ConversionCapabilityFlags {
  ocr: boolean;
  pageRange: boolean;
  structureCheck: boolean;
  quality: boolean;
  layoutFidelity: boolean;
  resize: boolean;
  keepImages?: boolean;
  dpi?: boolean;
  tableFocus?: boolean;
}

export interface ConversionCapability {
  inputType: string;
  outputType: string;
  engine: string;
  phase: number;
  status: string;
  runtime?: 'server' | 'browser';
  tier?: 'stable' | 'beta' | 'not_offered';
  queue?: string | null;
  timeoutSec?: number;
  maxSizeMb: number;
  recommendationScore: number;
  usage?: number;
  limitDescription?: string;
  flags: ConversionCapabilityFlags;
}
