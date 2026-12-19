// apps/tool-watermark-remover/src/models/wm-remover.models.ts

export type WmRemovalMode = 'inpaint' | 'semi-transparent';
export type WmSensitivity = 'low' | 'medium' | 'high';
export type WmOutputFormat = 'original' | 'png' | 'jpg' | 'webp';
export type WmMaskTool = 'brush' | 'rect' | 'eraser';
export type WmJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface WmDetectedRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  source: 'ocr' | 'edge' | 'template' | 'manual';
}

export interface WmDetectResponse {
  imageWidth: number;
  imageHeight: number;
  regions: WmDetectedRegion[];
}

export interface WmInputFile {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  extension: string;
}

export interface WmJobItemResponse {
  fileId: string;
  originalFilename: string;
  width: number;
  height: number;
  outputFormat: string;
  status: WmJobStatus;
  resultUrl: string | null;
  originalUrl: string | null;
  maskUrl: string | null;
  detectedRegions: WmDetectedRegion[];
  processingMs: number;
  methodUsed: string | null;
  warning: string | null;
  error: string | null;
}

export interface WmJobResponse {
  jobId: string;
  status: WmJobStatus;
  progress: number;
  totalFiles: number;
  completedFiles: number;
  failedFiles: number;
  mode: string;
  useOcr: boolean;
  outputFormat: string;
  createdAt: string;
  expiresAt: string;
  zipUrl: string | null;
  items: WmJobItemResponse[];
  error: string | null;
}

export const WM_REMOVER_LIMITS = {
  maxFileSizeBytes: 25 * 1024 * 1024, // 25 MB
  maxDimensionPx: 8000,
  maxBatchFiles: 20,
  acceptedFormatsAttr: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
  acceptedExtensions: ['jpg', 'jpeg', 'png', 'webp'],
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;
