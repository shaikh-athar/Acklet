export type TranslateTone = 'formal' | 'neutral' | 'casual';
export type OutputMode = 'TEXT_ONLY' | 'PRESERVE_LAYOUT';
export type TranslateTaskStatus = 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
export type QaSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export type QualityTier = 'supported' | 'experimental' | 'unavailable';
export type RegionScope = 'global' | 'regional';

export interface LanguageInfo {
  code: string;
  name: string;
  displayName?: string;
  nativeName: string;
  iso639_3?: string;
  script: string;
  direction?: 'ltr' | 'rtl';
  rtl: boolean;
  engineCodes?: Record<string, string>;
  font?: string;
  regionScope?: RegionScope;
  popular: boolean;
  qualityTier?: QualityTier;
  accuracyThreshold?: number;
  experimental?: boolean;
}

export interface CapabilitiesInfo {
  supportedFormats: string[];
  languages: LanguageInfo[];
  tones: TranslateTone[];
  maxFileSizeBytes: number;
  maxFileCount: number;
  maxPages: number;
  maxCharsPerJob: number;
  retentionMinutes: number;
  estimatedCostPer1kCharsUsd: number;
  activeProvider: string;
  ocrReady: boolean;
  cloudOcrEnabled?: boolean;
  privacyStatement: string;
}

export interface SegmentDetectionSummary {
  language: string;
  languageName: string;
  segmentCount: number;
  averageConfidence: number;
}

export interface BlockValidationSummary {
  segmentId: string;
  pageNumber: number;
  sourceMethod: string;
  script: string;
  confidence: number;
  valid: boolean;
  issues: string[];
  snippet: string;
}

export interface DetectResult {
  fileName: string;
  format: string;
  detectedLanguage: string;
  detectedLanguageName: string;
  detectedScript?: string;
  requiresUserSelection?: boolean;
  needsMoreText?: boolean;
  cacheHit?: boolean;
  detectionDurationMs?: number;
  candidateLanguages?: string[];
  samplePageCount?: number;
  sampleBlockCount?: number;
  skippedUnusablePages?: number;
  confidence: number;
  mixedLanguageDocument: boolean;
  pageCount: number;
  charCount: number;
  segmentCount: number;
  hasScannedPages: boolean;
  unreliableBlockCount?: number;
  blockedBlockCount?: number;
  estimatedDurationMs: number;
  estimatedCostUsd: number;
  previewExcerpt?: string;
  suggestedTargetLanguages: string[];
  segmentLanguages: SegmentDetectionSummary[];
  blockValidations?: BlockValidationSummary[];
}

export interface TranslateOptionsPayload {
  sourceLanguage: string;
  targetLanguages: string[];
  tone: TranslateTone;
  outputMode: OutputMode;
  textExportFormat: 'txt' | 'md';
  preserveFormatting: boolean;
  translateHeadersFooters: boolean;
  translateSpeakerNotes?: boolean;
  translateChartText?: boolean;
  translateSheetNames?: boolean;
  translateAttributes?: boolean;
  bilingualOutput: boolean;
  userApprovedCloudOcr: boolean;
  glossary: Record<string, string>;
}

export interface StructuralCheckResult {
  passed: boolean;
  summary: string;
  checks: string[];
  failures: string[];
  changedNodes: string[];
  flaggedNodes: string[];
}

export interface PreviewPair {
  segmentId: string;
  index: number;
  nodeAddress?: string;
  nodeKind?: string;
  sourceText: string;
  translatedText: string;
  detectedSourceLanguage: string;
  sourceConfidence: number;
  sourceMethod?: string;
  script?: string;
  extractionConfidence?: number;
  validationPassed?: boolean;
  validationIssues?: string[];
  blocked?: boolean;
  overflowFlagged?: boolean;
  roundTripDrift?: boolean;
  roundTripScore?: number;
  locationHint: string;
  rtl: boolean;
}

export interface QaWarning {
  warningId: string;
  severity: QaSeverity;
  category: string;
  segmentId?: string;
  locationHint?: string;
  message: string;
  sourceSnippet?: string;
  targetSnippet?: string;
}

export interface QaReport {
  totalSegments: number;
  warningCount: number;
  lowConfidenceCount: number;
  mismatchCount: number;
  ocrUncertainCount: number;
  untranslatedMediaCount: number;
  blockedCount?: number;
  autoFallbackCount?: number;
  sourcePagesCount?: number;
  pagesSentCount?: number;
  pagesWrittenCount?: number;
  driftCount?: number;
  boxOverflowCount?: number;
  translatedPageCount?: number;
  translatedAfterRetryCount?: number;
  originalKeptCount?: number;
  failedPageCount?: number;
  partialOutput?: boolean;
  layoutFidelityNotice?: string;
  warnings: QaWarning[];
}

export interface PageBlockHint {
  x: number;
  y: number;
  w: number;
  h: number;
  image: boolean;
}

export interface PageLayoutHint {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  hasImage: boolean;
  blocks: PageBlockHint[];
}

export interface PageResultSummary {
  pageNumber: number;
  classification: string;
  status: string;
  reason?: string;
  sourceMethod?: string;
  retryCount: number;
  attempts?: Array<Record<string, unknown>>;
}

export interface TargetTranslationTask {
  taskId: string;
  targetLanguage: string;
  targetLanguageName: string;
  rtl: boolean;
  status: TranslateTaskStatus;
  progress: number;
  completedSegments?: number;
  totalSegments?: number;
  completedPages?: number;
  totalPages?: number;
  completedBatches?: number;
  totalBatches?: number;
  errorCode?: string;
  errorMessage?: string;
  outputFileName?: string;
  outputSizeBytes: number;
  downloadUrl?: string;
  outputMode?: OutputMode;
  textExportFormat?: string;
  layoutFidelityMode?: string;
  layoutWarning?: string;
  structuralIntegrity?: StructuralCheckResult;
  qaReport?: QaReport;
  partialOutput?: boolean;
  translatedPageCount?: number;
  translatedAfterRetryCount?: number;
  originalKeptCount?: number;
  failedPageCount?: number;
  pageResults?: PageResultSummary[];
  lastCompletedPageNumber?: number;
  lastCompletedPagePairs?: PreviewPair[];
  previewPairs: PreviewPair[];
  firstPageLatencyMs?: number;
  startedAt?: string;
  completedAt?: string;
}

export interface FileTranslationItem {
  fileId: string;
  originalFileName: string;
  sanitizedFileName: string;
  format: string;
  fileSizeBytes: number;
  pageCount: number;
  charCount: number;
  segmentCount?: number;
  detectedSourceLanguage: string;
  detectionConfidence: number;
  mixedLanguage: boolean;
  hasScannedPages: boolean;
  unreliableBlockCount?: number;
  pageLayoutHints?: PageLayoutHint[];
  targets: TargetTranslationTask[];
}

export interface TranslationJob {
  jobId: string;
  version: number;
  status: TranslateTaskStatus;
  progress: number;
  currentStage?: string;
  stageMessage?: string;
  currentPage?: number;
  totalPages?: number;
  pagesExtracted?: number;
  pagesTranslated?: number;
  pagesBuilt?: number;
  firstPageLatencyMs?: number;
  stageElapsedMs?: Record<string, number>;
  options: TranslateOptionsPayload;
  outputMode?: OutputMode;
  textExportFormat?: string;
  files: FileTranslationItem[];
  zipDownloadUrl?: string;
  retentionMinutes: number;
  createdAt: string;
  expiresAt?: string;
  completedAt?: string;
}

export interface QueuedLocalFile {
  localId: string;
  file: File;
  format: string;
  detecting: boolean;
  detection?: DetectResult;
  validationError?: string;
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
}

export interface ApiResponseEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
  timestamp: string;
}
