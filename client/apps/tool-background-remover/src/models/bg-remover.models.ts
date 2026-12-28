// apps/tool-background-remover/src/models/bg-remover.models.ts

export type BgQualityMode = 'fast' | 'precise';
export type BgType = 'transparent' | 'color' | 'gradient' | 'image';
export type BgJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
export type BgPresetId = 'product' | 'passport' | 'brand' | 'plain' | null;
export type BgAspectRatio = 'original' | '1:1' | '4:5' | '16:9';
export type BgPassportSize = '35x45' | '50x70' | 'custom';
export type BgLogoPlacement = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
export type BgExecutionSource = 'browser' | 'server';

export interface BgBrandProfile {
  id: string;
  name: string;
  bgType: 'color' | 'gradient';
  bgValue: string;
  logoDataUrl: string | null;
  logoPlacement: BgLogoPlacement;
  createdAt: number;
}

export interface BgRenderSettings {
  preset: BgPresetId;
  bgType: BgType;
  bgValue: string;
  aspectRatio: BgAspectRatio;
  productSize: 1000 | 2000;
  productShadow: boolean;
  productShadowAmount: number;
  passportSize: BgPassportSize;
  passportWmm: number;
  passportHmm: number;
  passportDpi: 300 | 600;
  passportTargetKb: number | null;
  brandProfileId: string | null;
  brandLogoPlacement: BgLogoPlacement;
}

export interface BgInputFile {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  extension: string;
}

export interface BgJobItemResponse {
  fileId: string;
  originalFilename: string;
  width: number;
  height: number;
  status: BgJobStatus;
  resultUrl: string | null;
  originalUrl: string | null;
  foregroundUrl: string | null;
  processingMs: number;
  modelUsed: string | null;
  needsEdgeReview?: boolean;
  faceDetected?: boolean;
  faceCenterX?: number;
  faceCenterY?: number;
  warning: string | null;
  error: string | null;
}

export interface BgJobResponse {
  jobId: string;
  status: BgJobStatus;
  progress: number;
  totalFiles: number;
  completedFiles: number;
  failedFiles: number;
  mode: string;
  model: string;
  autoEdge?: boolean;
  edgeCleanup: number;
  defringe: boolean;
  bgType: string;
  bgValue: string;
  createdAt: string;
  expiresAt: string;
  zipUrl: string | null;
  items: BgJobItemResponse[];
  error: string | null;
}

export const BG_REMOVER_LIMITS = {
  maxFileSizeBytes: 25 * 1024 * 1024, // 25 MB
  maxDimensionPx: 8000,
  maxBatchFiles: 20,
  acceptedFormatsAttr: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
  acceptedExtensions: ['jpg', 'jpeg', 'png', 'webp'],
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;

export const SOLID_COLOR_PRESETS = [
  '#FFFFFF',
  '#F8FAFC',
  '#F3EDE2',
  '#E8F0FE',
  '#E6EFE9',
  '#1E293B',
  '#0F172A',
  '#2563EB',
] as const;

export const GRADIENT_PRESETS = [
  { id: 'daylight-mist', label: 'Daylight Mist', value: '135deg,#F8FAFC,#E0ECFF,#F3EDE2' },
  { id: 'coastal-calm', label: 'Coastal Calm', value: '135deg,#DBEAFE,#DCEFE6,#F5EFE6' },
  { id: 'nordic-sage', label: 'Nordic Sage', value: '135deg,#E2F1E7,#E0F2FE,#F4F3EE' },
  { id: 'warm-silk', label: 'Warm Silk', value: '135deg,#FBF5EC,#F3E8E2,#E8ECF4' },
  { id: 'lavender-cloud', label: 'Lavender Cloud', value: '135deg,#EEF2FF,#F3E8FF,#FCE7F3' },
  { id: 'soft-rosewater', label: 'Soft Rosewater', value: '135deg,#FDF2F4,#FDEEE4,#EFE9F4' },
  { id: 'pastel-horizon', label: 'Pastel Horizon', value: '135deg,#E0F2FE,#EDE9FE,#FEF3C7' },
  { id: 'executive-slate', label: 'Executive Slate', value: '135deg,#1E293B,#2D3A4F,#3B4254' },
  { id: 'twilight-studio', label: 'Twilight Studio', value: '135deg,#0F172A,#1E3A5F,#332D56' },
  { id: 'velvet-espresso', label: 'Velvet Espresso', value: '135deg,#18181B,#2B2523,#3D3635' },
] as const;
