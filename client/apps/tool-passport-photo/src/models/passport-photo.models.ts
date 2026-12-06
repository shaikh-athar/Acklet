// apps/tool-passport-photo/src/models/passport-photo.models.ts

export type DimensionUnit = 'mm' | 'cm' | 'in' | 'px';

export type OutputFormat = 'jpg' | 'png';

export type PresetId =
  | 'india-passport'
  | 'india-oci-visa'
  | 'india-pan-form'
  | 'india-upsc-ssc'
  | 'india-stamp'
  | 'india-signature'
  | 'us-passport'
  | 'us-dv-lottery'
  | 'uk-passport'
  | 'schengen-visa'
  | 'canada-passport'
  | 'australia-passport'
  | 'uae-visa'
  | 'singapore-passport'
  | 'malaysia-passport'
  | 'indonesia-passport'
  | 'vietnam-visa'
  | 'philippines-passport'
  | 'hong-kong-passport'
  | 'china-visa'
  | 'japan-passport'
  | 'germany-passport'
  | 'france-passport'
  | 'ireland-passport'
  | 'south-korea-passport'
  | 'saudi-visa'
  | 'turkey-biometric'
  | 'pakistan-cnic-passport'
  | 'bangladesh-passport'
  | 'new-zealand-passport'
  | 'brazil-visa'
  | 'nigeria-passport'
  | 'south-africa-passport'
  | 'standard-id'
  | 'custom';

export interface PassportPreset {
  id: PresetId;
  label: string;
  subtitle: string;
  shortLabel: string;
  countryOrRegion: string;
  keywords?: string;
  width: number;
  height: number;
  unit: DimensionUnit;
  defaultDpi: number;
  defaultMaxSizeKb: number;
  backgroundHint: 'white' | 'light' | 'any';
  backgroundLabel: string;
  backgroundColorHex: string;
  hideFaceGuideDefault?: boolean;
  notes?: string;
}

export interface CustomDimensionSpec {
  width: number;
  height: number;
  unit: DimensionUnit;
  dpi: number;
  maxSizeKb: number;
}

export interface TargetPixelSpec {
  pixelWidth: number;
  pixelHeight: number;
  aspectRatio: number;
  dpi: number;
  physicalLabel: string;
}

/**
 * Normalized crop rectangle in rotated-source-image coordinates (0..1 range
 * relative to the rotated working image width/height, OR pixel coordinates on working image).
 * Storing in working-canvas pixel coordinates keeps zoom/pan/crop exact and deterministic.
 */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LoadedPhoto {
  fileName: string;
  mimeType: string;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
  workingWidth: number;
  workingHeight: number;
  wasDownscaledForMemory: boolean;
  exifOrientation: number;
  canvas: HTMLCanvasElement;
  previewDataUrl: string;
}

export interface RenderedOutputResult {
  blob: Blob;
  objectUrl: string;
  sizeBytes: number;
  pixelWidth: number;
  pixelHeight: number;
  dpi: number;
  format: OutputFormat;
  qualityUsed: number;
  targetMaxBytes: number;
  underTarget: boolean;
  warningMessage: string | null;
}
