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

export interface SpreadsheetSheetMeta {
  index: number;
  name: string;
  hidden: boolean;
  active: boolean;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetInspection {
  sourceFormat: string;
  sheetCount: number;
  activeSheet?: string;
  sheets: SpreadsheetSheetMeta[];
  headers: string[];
  sampleRows: string[][];
  suggestedVcfMapping: Record<string, string>;
  detectedDelimiter?: string;
}

export interface SpreadsheetFeatureComparison {
  feature: string;
  sourceCount: number;
  outputCount: number;
  preservedCount: number;
  lostCount: number;
  status: 'Fully preserved' | 'Partially preserved' | 'Not supported' | 'Validation failed' | string;
  detail?: string;
}

export interface SpreadsheetCompatibilityReport {
  sourceFormat: string;
  targetFormat: string;
  preservationTier: 'full' | 'partial' | 'lossy' | 'validation_failed' | string;
  worksheetsProcessed: number;
  worksheetNames: string[];
  rowsProcessed: number;
  columnsProcessed: number;
  formulasPreserved: number;
  formulasRecalculated: number;
  cachedFallbacksUsed?: number;
  preExistingErrors: number;
  newFormulaErrors?: number;
  hyperlinksPreserved: number;
  styledCellsPreserved: number;
  conditionalFormattingPreserved: number;
  conditionalFormattingDropped: number;
  dataValidationsPreserved: number;
  dataValidationsDropped: number;
  mergedRegionsPreserved: number;
  namedRangesPreserved: number;
  chartsAndImagesPreserved: number;
  freezePanesPreserved?: number;
  verifiedFromOutput?: boolean;
  unsupportedFeaturesCount: number;
  warningsCount: number;
  errorsCount: number;
  fullyPreservedFeatures: string[];
  partiallyPreservedFeatures: string[];
  unsupportedFeatures: string[];
  warnings: string[];
  featureComparisons?: SpreadsheetFeatureComparison[];
  dataIntegrityIssues?: string[];
  formulaCompatibilityIssues?: string[];
  formulaDependencyEdges?: number;
  circularDependencyChains?: string[];
}

export interface SpreadsheetPreviewTabMeta {
  index: number;
  name: string;
  hidden: boolean;
  active: boolean;
  tabColorHex?: string;
  totalRows: number;
  totalColumns: number;
  chartCount: number;
}

export interface SpreadsheetPreviewCell {
  col: number;
  ref: string;
  displayText: string;
  kind: string;
  formula?: string;
  errorValue?: string;
  preExistingError?: boolean;
  formulaWarning?: string;
  hyperlinkTarget?: string;
  hyperlinkKind?: 'NONE' | 'URL' | 'EMAIL' | 'DOCUMENT' | 'FILE' | string;
  commentText?: string;
  commentAuthor?: string;
  bgColorHex?: string;
  fontColorHex?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  hAlign?: string;
  borderTop?: boolean;
  borderRight?: boolean;
  borderBottom?: boolean;
  borderLeft?: boolean;
}

export interface SpreadsheetPreviewRow {
  rowIndex: number;
  rowNumber: number;
  hidden: boolean;
  heightPt?: number;
  cells: SpreadsheetPreviewCell[];
}

export interface SpreadsheetPreviewMergedRegion {
  firstRow: number;
  firstCol: number;
  lastRow: number;
  lastCol: number;
}

export interface SpreadsheetPreviewMedia {
  title: string;
  fromChart: boolean;
  mimeType: string;
  dataUrl: string;
}

export interface SpreadsheetPreviewPayload {
  outputFormat: string;
  fileName: string;
  activeSheetIndex: number;
  worksheets: SpreadsheetPreviewTabMeta[];
  sheet: {
    index: number;
    name: string;
    rightToLeft?: boolean;
    layoutType?: string;
    usedRange?: string;
    totalRows: number;
    totalColumns: number;
    offset: number;
    limit: number;
    columnHeaders: string[];
    columnWidthsPx: number[];
    hiddenColumns: boolean[];
    freezeRows: number;
    freezeCols: number;
    autoFilterRange?: string;
    mergedRegions: SpreadsheetPreviewMergedRegion[];
    rows: SpreadsheetPreviewRow[];
    media: SpreadsheetPreviewMedia[];
  };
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
  inputSha256?: string;
  inputPreview200?: string;
  outputSha256?: string;
  status: FileItemStatus;
  processingStage?: string;
  progress: number;
  errorCode?: string;
  errorMessage?: string;
  downloadUrl?: string;
  structureReport?: StructureReport;
  compatibilityReport?: SpreadsheetCompatibilityReport;
  spreadsheetMeta?: SpreadsheetInspection;
  archiveSheetNames?: string[];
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
  multiSheetMode?: 'zip' | 'single';
  sanitizeFormulas?: boolean;
  delimiter?: string;
  indentation?: string;
  flatten?: boolean;
  pageFit?: 'auto' | 'fit' | 'fitWidth' | 'onePage' | 'actual';
  orientation?: 'auto' | 'portrait' | 'landscape';
  vcardVersion?: '3.0' | '4.0';
  columnMapping?: Record<string, string>;
  audioBitrate?: '128' | '192' | '320';
  videoResolution?: '720p' | '1080p';
  pdfPageSize?: 'native' | 'a4' | 'letter';
  imageCombineMode?: 'per-image' | 'combine';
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
  processingStage?: string;
  progress: number;
  errorCode?: string;
  errorMessage?: string;
  downloadUrl?: string;
  outputPageCount?: number;
  inputSha256?: string;
  outputSha256?: string;
  structureReport?: StructureReport;
  compatibilityReport?: SpreadsheetCompatibilityReport;
  fidelityLevel?: string;
  fidelityReasons?: string[];
  runtime?: 'server' | 'browser';
  tier?: 'stable' | 'beta';
  queue?: string;
  queueMessage?: string;
}

export type PlatformProvider = 'google';
export type PlatformAppId = 'gdocs' | 'gsheets' | 'gslides';
export type PlatformActionAppId = PlatformAppId | 'gdrive';
export type PlatformButtonState = 'idle' | 'preparing' | 'uploading' | 'ready_to_launch' | 'opening' | 'opened' | 'failed';

export interface PlatformStatusResponse {
  google: { configured: boolean; connected: boolean };
}

export interface BatchJob {
  jobId: string;
  version?: number;
  status: ConversionStatus;
  processingStage?: string;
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
