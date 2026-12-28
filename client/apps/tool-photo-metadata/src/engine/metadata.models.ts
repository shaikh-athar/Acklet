// apps/tool-photo-metadata/src/engine/metadata.models.ts

export type SupportedImageFormat =
  | 'jpeg'
  | 'png'
  | 'apng'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'svg'
  | 'tiff'
  | 'avif'
  | 'heic'
  | 'jxl'
  | 'ico'
  | 'raw';

export type MetadataGroup =
  | 'Camera & Device'
  | 'Exposure'
  | 'Date & Time'
  | 'Image Info'
  | 'Location'
  | 'Software'
  | 'Other';

export const METADATA_GROUPS_ORDER: readonly MetadataGroup[] = [
  'Location',
  'Camera & Device',
  'Date & Time',
  'Exposure',
  'Image Info',
  'Software',
  'Other',
];

export type MetadataSource =
  | 'EXIF (IFD0)'
  | 'EXIF (Camera)'
  | 'EXIF (GPS)'
  | 'EXIF (Interop)'
  | 'EXIF (Thumbnail)'
  | 'XMP'
  | 'IPTC'
  | 'JPEG Segment'
  | 'PNG Chunk'
  | 'WebP Chunk'
  | 'GIF Extension'
  | 'BMP Header'
  | 'SVG Metadata'
  | 'TIFF IFD'
  | 'ISOBMFF Box'
  | 'JXL Box'
  | 'ICO Entry'
  | 'RAW Container'
  | 'ICC Profile';

export interface MetadataTag {
  id: string;
  tagId: string;
  label: string;
  value: string;
  rawValue?: string;
  group: MetadataGroup;
  source: MetadataSource;
  isHiddenMetadata: boolean;
  isLocation?: boolean;
  isDeviceSerial?: boolean;
}

export interface GpsCoordinates {
  latitude: number;
  longitude: number;
  altitude?: number;
  altitudeRef?: 'Above sea level' | 'Below sea level';
  latitudeDms: string;
  longitudeDms: string;
  timestamp?: string;
  openStreetMapUrl: string;
}

export interface SegmentInfo {
  name: string;
  sizeBytes: number;
  category: 'image' | 'metadata' | 'color-profile';
}

export interface ParsedMetadataResult {
  format: SupportedImageFormat;
  formatLabel?: string;
  isProprietaryRaw?: boolean;
  width: number;
  height: number;
  tags: MetadataTag[];
  hasHiddenMetadata: boolean;
  hasExif: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasComments: boolean;
  hasThumbnail: boolean;
  hasColorProfile: boolean;
  colorProfileName?: string;
  orientation?: number;
  gps: GpsCoordinates | null;
  hasDeviceSerial: boolean;
  segments: SegmentInfo[];
}

export type RemovalMode = 'all' | 'location-only';

export interface RemovalOptions {
  mode: RemovalMode;
  keepColorProfileAndOrientation: boolean;
}

export interface VerificationResult {
  passed: boolean;
  formatValid: boolean;
  exifPresent: boolean;
  xmpPresent: boolean;
  iptcPresent: boolean;
  gpsPresent: boolean;
  commentsPresent: boolean;
  errorMessage?: string;
  details: string;
}

export interface CleaningResult {
  cleanedBytes: Uint8Array;
  cleanedBlob: Blob;
  outputFileName: string;
  originalSize: number;
  cleanedSize: number;
  removedTags: MetadataTag[];
  retainedTags: MetadataTag[];
  summaryText: string;
  verification: VerificationResult;
}
