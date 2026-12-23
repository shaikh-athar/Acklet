package com.code.acklet.translate.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Domain models and API DTOs for the Translate Files pipeline.
 */
public final class TranslateModels {

    private TranslateModels() {}

    public enum OutputMode {
        TEXT_ONLY,
        PRESERVE_LAYOUT
    }

    public enum TaskStatus {
        QUEUED,
        PROCESSING,
        DONE,
        FAILED
    }

    public enum QaSeverity {
        INFO,
        WARNING,
        CRITICAL
    }

    public enum QaCategory {
        LOW_CONFIDENCE_LANGUAGE,
        UNTRANSLATED_MEDIA,
        NUMBER_MISMATCH,
        DATE_MISMATCH,
        PLACEHOLDER_MISMATCH,
        TAG_MISMATCH,
        LIST_COUNT_MISMATCH,
        OCR_UNCERTAIN,
        LAYOUT_FIDELITY_NOTICE,
        GLOSSARY_UNMATCHED,
        BLOCK_VALIDATION_FAILED,
        ROUND_TRIP_DRIFT,
        PDF_BOX_OVERFLOW,
        PDF_BOX_OVERLAP,
        PDF_GLYPH_CLIPPED,
        RESIDUAL_SOURCE_INK,
        REDACTION_BG_MISMATCH,
        UNTRANSLATED_VECTOR_TEXT,
        DOCX_OVERFLOW,
        PPTX_SHAPE_OVERFLOW,
        XLSX_CELL_OVERFLOW,
        XLSX_FORMULA_TEXT_LITERAL,
        SUBTITLE_LINE_TOO_LONG,
        STRUCTURAL_INTEGRITY_FAILED,
        PAGE_PROCESSING_FAILED
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TranslateOptions {
        @Builder.Default
        private String sourceLanguage = "auto";
        @Builder.Default
        private List<String> targetLanguages = new ArrayList<>();
        @Builder.Default
        private String tone = "neutral";
        private OutputMode outputMode;
        @Builder.Default
        private String textExportFormat = "txt";
        @Builder.Default
        private boolean preserveFormatting = true;
        @Builder.Default
        private boolean translateHeadersFooters = false;
        @Builder.Default
        private boolean translateSpeakerNotes = false;
        @Builder.Default
        private boolean translateChartText = false;
        @Builder.Default
        private boolean translateSheetNames = false;
        @Builder.Default
        private boolean translateAttributes = false;
        @Builder.Default
        private List<Integer> translateColumns = new ArrayList<>();
        @Builder.Default
        private boolean bilingualOutput = false;
        @Builder.Default
        private boolean userApprovedCloudOcr = false;
        @Builder.Default
        private Map<String, String> glossary = new LinkedHashMap<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SegmentUnit {
        private String id;
        private int index;
        private String nodeAddress;
        @Builder.Default
        private String nodeKind = "text";
        private String text;
        private String detectedLanguage;
        private double languageConfidence;
        private boolean mixedLanguage;
        private boolean ocrDerived;
        private double ocrConfidence;
        @Builder.Default
        private String sourceMethod = "TEXT_LAYER"; // TEXT_LAYER | OCR
        @Builder.Default
        private String script = "LATIN";
        @Builder.Default
        private double extractionConfidence = 1.0;
        @Builder.Default
        private boolean validationPassed = true;
        @Builder.Default
        private List<String> validationIssues = new ArrayList<>();
        private boolean textLayerUnreliable;
        private boolean blocked;
        private boolean overflowFlagged;
        private boolean listItem;
        private int pageNumber;
        private String locationHint;
        private List<Double> bbox; // [x0, top, x1, bottom] in PDF points
        private List<Double> inkBbox; // 300 DPI measured ink bounds [x0, top, x1, bottom]
        @Builder.Default
        private double fontSize = 11.0;
        @Builder.Default
        private String align = "LEFT";
        @Builder.Default
        private String verticalAlign = "TOP";
        private List<Double> containerBbox; // Enclosing card/column/cell [x0, top, x1, bottom]
        private List<Integer> containerFillRgb; // Container background/fill RGB
        @Builder.Default
        private int sourceLineCount = 1;
    }

    public record VectorDiagramWarning(int pageNumber, List<Double> bbox, String message) {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PageBlockHint {
        private double x; // 0..1 fraction of page width
        private double y; // 0..1 fraction of page height
        private double w; // 0..1 fraction of page width
        private double h; // 0..1 fraction of page height
        private boolean image;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PageLayoutHint {
        private int pageNumber;
        @Builder.Default
        private double widthPt = 595.0;
        @Builder.Default
        private double heightPt = 842.0;
        private boolean hasImage;
        @Builder.Default
        private List<PageBlockHint> blocks = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PageResultSummary {
        private int pageNumber;
        private String classification; // clean | needs_ocr | unusable | blank
        private String status; // TRANSLATED | TRANSLATED_AFTER_RETRY | ORIGINAL_KEPT | FAILED
        private String reason;
        private String sourceMethod;
        private int retryCount;
        @Builder.Default
        private List<Map<String, Object>> attempts = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StructuralMetrics {
        private int containerCount; // pages, slides, sheets, or chapters
        private int paragraphCount;
        private int tableCount;
        private int imageCount;
        private int chartCount;
        private int linkCount;
        private int rowCount;
        private int columnCount;
        @Builder.Default
        private Map<String, String> mediaSha256 = new LinkedHashMap<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StructuralCheckResult {
        private boolean passed;
        private String summary;
        @Builder.Default
        private List<String> checks = new ArrayList<>();
        @Builder.Default
        private List<String> failures = new ArrayList<>();
        @Builder.Default
        private List<String> changedNodes = new ArrayList<>();
        @Builder.Default
        private List<String> flaggedNodes = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ExtractedDocument {
        private TranslateFormat format;
        private int pageCount;
        private int charCount;
        private int segmentCount;
        private int imageCount;
        private int chartCount;
        private boolean hasScannedPages;
        private boolean ocrUsed;
        private double minOcrConfidence;
        private int unreliableBlockCount;
        private String layoutFidelityNotice;
        @Builder.Default
        private Map<Integer, List<List<Double>>> pageImageBoxes = new LinkedHashMap<>();
        @Builder.Default
        private List<VectorDiagramWarning> vectorDiagramWarnings = new ArrayList<>();
        @Builder.Default
        private Map<String, String> addressMap = new LinkedHashMap<>();
        @Builder.Default
        private List<String> formulaLiteralFlags = new ArrayList<>();
        @Builder.Default
        private List<Integer> failedPages = new ArrayList<>();
        @Builder.Default
        private List<PageResultSummary> pageResults = new ArrayList<>();
        private StructuralMetrics structuralMetrics;
        @Builder.Default
        private Map<String, Object> fontMappingSummary = new LinkedHashMap<>();
        @Builder.Default
        private int verificationSamplePages = 0;
        @Builder.Default
        private List<SegmentUnit> segments = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SegmentDetectionSummary {
        private String language;
        private String languageName;
        private int segmentCount;
        private double averageConfidence;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class BlockValidationSummary {
        private String segmentId;
        private int pageNumber;
        private String sourceMethod;
        private String script;
        private double confidence;
        private boolean valid;
        @Builder.Default
        private List<String> issues = new ArrayList<>();
        private String snippet;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DetectResult {
        private String fileName;
        private String format;
        private String detectedLanguage;
        private String detectedLanguageName;
        private String detectedScript;
        private boolean requiresUserSelection;
        private boolean needsMoreText;
        private boolean cacheHit;
        private long detectionDurationMs;
        @Builder.Default
        private List<String> candidateLanguages = new ArrayList<>();
        private int samplePageCount;
        private int sampleBlockCount;
        private int skippedUnusablePages;
        private double confidence;
        private boolean mixedLanguageDocument;
        private int pageCount;
        private int charCount;
        private int segmentCount;
        private boolean hasScannedPages;
        private int unreliableBlockCount;
        private int blockedBlockCount;
        private long estimatedDurationMs;
        private double estimatedCostUsd;
        private String previewExcerpt;
        @Builder.Default
        private List<String> suggestedTargetLanguages = new ArrayList<>();
        @Builder.Default
        private List<SegmentDetectionSummary> segmentLanguages = new ArrayList<>();
        @Builder.Default
        private List<BlockValidationSummary> blockValidations = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PreviewPair {
        private String segmentId;
        private int index;
        private String nodeAddress;
        private String nodeKind;
        private String sourceText;
        private String translatedText;
        private String detectedSourceLanguage;
        private double sourceConfidence;
        private String sourceMethod;
        private String script;
        private double extractionConfidence;
        private boolean validationPassed;
        @Builder.Default
        private List<String> validationIssues = new ArrayList<>();
        private boolean blocked;
        private boolean overflowFlagged;
        private boolean roundTripDrift;
        private double roundTripScore;
        private String locationHint;
        private boolean rtl;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class QaWarning {
        private String warningId;
        private QaSeverity severity;
        private QaCategory category;
        private String segmentId;
        private String locationHint;
        private String message;
        private String sourceSnippet;
        private String targetSnippet;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class QaReport {
        private int totalSegments;
        private int warningCount;
        private int lowConfidenceCount;
        private int mismatchCount;
        private int ocrUncertainCount;
        private int untranslatedMediaCount;
        private int blockedCount;
        private int autoFallbackCount;
        private int sourcePagesCount;
        private int pagesSentCount;
        private int pagesWrittenCount;
        private int driftCount;
        private int boxOverflowCount;
        private int translatedPageCount;
        private int translatedAfterRetryCount;
        private int originalKeptCount;
        private int failedPageCount;
        private boolean partialOutput;
        private String layoutFidelityNotice;
        @Builder.Default
        private Map<String, Object> fontMappingSummary = new LinkedHashMap<>();
        private int verificationSamplePages;
        @Builder.Default
        private List<QaWarning> warnings = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TargetTranslationTask {
        private String taskId;
        private String targetLanguage;
        private String targetLanguageName;
        private boolean rtl;
        @Builder.Default
        private TaskStatus status = TaskStatus.QUEUED;
        @Builder.Default
        private int progress = 0;
        @Builder.Default
        private int completedSegments = 0;
        @Builder.Default
        private int totalSegments = 0;
        @Builder.Default
        private int completedPages = 0;
        @Builder.Default
        private int totalPages = 0;
        @Builder.Default
        private int completedBatches = 0;
        @Builder.Default
        private int totalBatches = 0;
        private String errorCode;
        private String errorMessage;
        private String outputFileName;
        private long outputSizeBytes;
        private String downloadUrl;
        private OutputMode outputMode;
        private String textExportFormat;
        private String layoutFidelityMode; // FULL_FIDELITY | IN_PLACE_LAYOUT | TEXT_ONLY
        private String layoutWarning;
        private StructuralCheckResult structuralIntegrity;
        private QaReport qaReport;
        private boolean partialOutput;
        private int translatedPageCount;
        private int translatedAfterRetryCount;
        private int originalKeptCount;
        private int failedPageCount;
        @Builder.Default
        private List<PageResultSummary> pageResults = new ArrayList<>();
        private Long firstPageLatencyMs;
        private Integer lastCompletedPageNumber;
        @Builder.Default
        private List<PreviewPair> lastCompletedPagePairs = new ArrayList<>();
        @Builder.Default
        private List<PreviewPair> previewPairs = new ArrayList<>();
        private Instant startedAt;
        private Instant completedAt;
        @JsonIgnore
        private Path outputPath;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FileTranslationItem {
        private String fileId;
        private String originalFileName;
        private String sanitizedFileName;
        private String format;
        private long fileSizeBytes;
        private int pageCount;
        private int charCount;
        private int segmentCount;
        private String detectedSourceLanguage;
        private double detectionConfidence;
        private boolean mixedLanguage;
        private boolean hasScannedPages;
        private int unreliableBlockCount;
        @Builder.Default
        private List<TargetTranslationTask> targets = new ArrayList<>();
        @Builder.Default
        private List<PageLayoutHint> pageLayoutHints = new ArrayList<>();
        @JsonIgnore
        private Path sourcePath;
        @JsonIgnore
        private ExtractedDocument extracted;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TranslationJob {
        private String jobId;
        @Builder.Default
        private long version = 1;
        @Builder.Default
        private TaskStatus status = TaskStatus.QUEUED;
        @Builder.Default
        private int progress = 0;
        @Builder.Default
        private String currentStage = "UPLOAD";
        private String stageMessage;
        @Builder.Default
        private int currentPage = 0;
        @Builder.Default
        private int totalPages = 0;
        @Builder.Default
        private int pagesExtracted = 0;
        @Builder.Default
        private int pagesTranslated = 0;
        @Builder.Default
        private int pagesBuilt = 0;
        private Long firstPageLatencyMs;
        @Builder.Default
        private Map<String, Long> stageElapsedMs = new LinkedHashMap<>();
        private TranslateOptions options;
        private OutputMode outputMode;
        private String textExportFormat;
        @Builder.Default
        private List<FileTranslationItem> files = new ArrayList<>();
        private String zipDownloadUrl;
        private int retentionMinutes;
        private Instant createdAt;
        private Instant expiresAt;
        private Instant completedAt;
        @JsonIgnore
        private Path directoryPath;
        @JsonIgnore
        private Path zipPath;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CapabilitiesInfo {
        private List<String> supportedFormats;
        private List<SupportedLanguages.LanguageInfo> languages;
        private List<String> tones;
        private long maxFileSizeBytes;
        private int maxFileCount;
        private int maxPages;
        private int maxCharsPerJob;
        private int retentionMinutes;
        private double estimatedCostPer1kCharsUsd;
        private String activeProvider;
        private boolean ocrReady;
        private boolean cloudOcrEnabled;
        private String privacyStatement;
    }
}
