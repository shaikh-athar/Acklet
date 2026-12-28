package com.code.acklet.translate.service;

import com.code.acklet.converter.exception.InvalidFileException;
import com.code.acklet.converter.exception.JobNotFoundException;
import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.format.FormatHandlerRegistry;
import com.code.acklet.translate.format.FormatTranslationHandler;
import com.code.acklet.translate.format.NodeAddressSupport;
import com.code.acklet.translate.format.PdfTranslationHandler;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.model.TranslateTone;
import com.code.acklet.translate.util.TranslatePerfLogger;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Asynchronous orchestration service for multi-file, multi-language translation jobs.
 * Never persists document content beyond the retention TTL and never logs document text.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TranslateJobService {

    private static final int BATCH_MAX_SEGMENTS = 12;
    private static final int BATCH_MAX_CHARS = 6000;
    private static final int MAX_PREVIEW_PAIRS = 2500;
    private static final int DETECT_SAMPLE_MAX_PAGES = 20;
    private static final int PIPELINE_CHUNK_PAGES = 16;
    private static final ObjectMapper STATE_MAPPER = JsonMapper.builder()
            .addModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build();

    private final TranslateProperties properties;
    private final TranslateValidator validator;
    private final FormatHandlerRegistry handlerRegistry;
    private final LanguageDetectionService detectionService;
    private final TranslationEngine translationEngine;
    private final QaValidator qaValidator;
    private final OcrService ocrService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ModeBStructuralVerifier modeBStructuralVerifier;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DocumentGlossaryBuilder documentGlossaryBuilder;

    private DocumentGlossaryBuilder glossaryBuilder() {
        return documentGlossaryBuilder != null ? documentGlossaryBuilder : new DocumentGlossaryBuilder();
    }

    private final Map<String, TranslationJob> activeJobs = new ConcurrentHashMap<>();
    private final Map<String, DetectResult> detectResultCache = new ConcurrentHashMap<>();
    private final Map<String, List<SseEmitter>> sseEmitters = new ConcurrentHashMap<>();
    private final Map<String, List<CompletableFuture<ExtractedDocument>>> pipelinedFileChunks = new ConcurrentHashMap<>();
    private final Map<String, CompletableFuture<ExtractedDocument>> pipelinedMergedDocs = new ConcurrentHashMap<>();
    private volatile Clock utcClock = Clock.systemUTC();
    private ExecutorService taskExecutor;

    public void setUtcClockForTesting(Clock clock) {
        this.utcClock = clock != null ? clock : Clock.systemUTC();
    }

    @PostConstruct
    public void init() {
        int threads = Math.max(6, properties.getMaxConcurrentTargetLanguages() + 2);
        this.taskExecutor = Executors.newFixedThreadPool(threads, new ThreadFactory() {
            private int n = 1;
            @Override
            public Thread newThread(Runnable r) {
                Thread t = new Thread(r, "acklet-translate-worker-" + (n++));
                t.setDaemon(true);
                return t;
            }
        });
        log.info("TranslateJobService initialized: ttl={}m, maxFiles={}, maxPages={}, provider={}",
                properties.getJobTtlMinutes(), properties.getMaxFileCount(), properties.getMaxPages(),
                translationEngine.getActiveProviderName());
    }

    @PreDestroy
    public void shutdown() {
        if (taskExecutor != null) {
            taskExecutor.shutdownNow();
        }
        // Persist job state to disk without deleting files so active/retained jobs survive restart.
        activeJobs.values().forEach(this::persistJobState);
        for (String jobId : new ArrayList<>(sseEmitters.keySet())) {
            closeEmitters(jobId);
        }
        pipelinedFileChunks.clear();
        pipelinedMergedDocs.clear();
        activeJobs.clear();
    }

    public CapabilitiesInfo getCapabilities() {
        List<SupportedLanguages.LanguageInfo> langs = SupportedLanguages.withThresholds(
                properties.getDefaultAccuracyThreshold(),
                properties.getAccuracyThresholds()
        );
        return CapabilitiesInfo.builder()
                .supportedFormats(TranslateFormat.allExtensions())
                .languages(langs)
                .tones(List.of("formal", "neutral", "casual"))
                .maxFileSizeBytes(properties.getMaxFileSizeBytes())
                .maxFileCount(properties.getMaxFileCount())
                .maxPages(properties.getMaxPages())
                .maxCharsPerJob(properties.getMaxCharsPerJob())
                .retentionMinutes(properties.getJobTtlMinutes())
                .estimatedCostPer1kCharsUsd(properties.getEstimatedCostPer1kCharsUsd())
                .activeProvider(translationEngine.getActiveProviderName())
                .ocrReady(ocrService.isOcrReady())
                .cloudOcrEnabled(properties.isEnableCloudOcr())
                .privacyStatement("Files are processed transiently without database storage. Cloud OCR stays off unless enabled and approved per job.")
                .build();
    }

    /**
     * Pre-flight file inspection and language detection (deletes temp file immediately after sampling).
     */
    public DetectResult detectFile(MultipartFile file) throws Exception {
        long detStart = System.currentTimeMillis();
        TranslateFormat format = validator.validateFile(file);
        String sanitized = validator.sanitizeFilename(file.getOriginalFilename());
        Path tempFile = Files.createTempFile("acklet-detect-", "." + format.getExtension());
        try {
            file.transferTo(tempFile);
            String sha256 = computeSha256(tempFile);
            DetectResult cached = detectResultCache.get(sha256);
            if (cached != null) {
                return DetectResult.builder()
                        .fileName(sanitized)
                        .format(cached.getFormat())
                        .detectedLanguage(cached.getDetectedLanguage())
                        .detectedLanguageName(cached.getDetectedLanguageName())
                        .detectedScript(cached.getDetectedScript())
                        .requiresUserSelection(cached.isRequiresUserSelection())
                        .needsMoreText(cached.isNeedsMoreText())
                        .cacheHit(true)
                        .detectionDurationMs(Math.max(1L, System.currentTimeMillis() - detStart))
                        .candidateLanguages(cached.getCandidateLanguages())
                        .samplePageCount(cached.getSamplePageCount())
                        .sampleBlockCount(cached.getSampleBlockCount())
                        .skippedUnusablePages(cached.getSkippedUnusablePages())
                        .confidence(cached.getConfidence())
                        .mixedLanguageDocument(cached.isMixedLanguageDocument())
                        .pageCount(cached.getPageCount())
                        .charCount(cached.getCharCount())
                        .segmentCount(cached.getSegmentCount())
                        .hasScannedPages(cached.isHasScannedPages())
                        .unreliableBlockCount(cached.getUnreliableBlockCount())
                        .blockedBlockCount(cached.getBlockedBlockCount())
                        .estimatedDurationMs(cached.getEstimatedDurationMs())
                        .estimatedCostUsd(cached.getEstimatedCostUsd())
                        .previewExcerpt(cached.getPreviewExcerpt())
                        .suggestedTargetLanguages(cached.getSuggestedTargetLanguages())
                        .segmentLanguages(cached.getSegmentLanguages())
                        .blockValidations(cached.getBlockValidations())
                        .build();
            }

            int totalPagesFast = 0;
            if (format == TranslateFormat.PDF) {
                totalPagesFast = countPdfPagesFast(tempFile);
                if (totalPagesFast > properties.getMaxPages()) {
                    throw new InvalidFileException(String.format(
                            "This PDF has %d pages. The maximum is %d pages.",
                            totalPagesFast, properties.getMaxPages()));
                }
            }
            FormatTranslationHandler handler = handlerRegistry.find(format)
                    .orElseThrow(() -> new InvalidFileException("No handler registered for format: " + format.getExtension()));

            ExtractedDocument extracted = (handler instanceof PdfTranslationHandler pdfHandler)
                    ? pdfHandler.detectFastSample(tempFile, sha256, 5)
                    : handler.extract(tempFile, new TranslateOptions());

            int actualPageCount = totalPagesFast > 0 ? totalPagesFast : extracted.getPageCount();
            if (actualPageCount > properties.getMaxPages()) {
                throw new InvalidFileException(format == TranslateFormat.PDF
                        ? String.format("This PDF has %d pages. The maximum is %d pages.",
                                actualPageCount, properties.getMaxPages())
                        : String.format("File \"%s\" has %d pages, exceeding the %d-page limit.",
                                sanitized, actualPageCount, properties.getMaxPages()));
            }

            boolean needsMore = extracted.getSegments().isEmpty();
            DetectResult result;
            if (needsMore) {
                result = DetectResult.builder()
                        .fileName(sanitized)
                        .format(format.getExtension())
                        .detectedLanguage("auto")
                        .detectedLanguageName("Needs more text")
                        .detectedScript("UNKNOWN")
                        .requiresUserSelection(true)
                        .needsMoreText(true)
                        .cacheHit(false)
                        .detectionDurationMs(Math.max(1L, System.currentTimeMillis() - detStart))
                        .candidateLanguages(List.of())
                        .samplePageCount(0)
                        .sampleBlockCount(0)
                        .skippedUnusablePages(extracted.getUnreliableBlockCount())
                        .confidence(0.0)
                        .mixedLanguageDocument(false)
                        .pageCount(actualPageCount)
                        .charCount(0)
                        .segmentCount(0)
                        .hasScannedPages(true)
                        .unreliableBlockCount(extracted.getUnreliableBlockCount())
                        .blockedBlockCount(0)
                        .estimatedDurationMs(0L)
                        .estimatedCostUsd(0.0)
                        .previewExcerpt("")
                        .suggestedTargetLanguages(SupportedLanguages.top3Suggestions("en"))
                        .segmentLanguages(List.of())
                        .blockValidations(List.of())
                        .build();
            } else {
                var sampleSummary = detectionService.analyzeSampleSegments(
                        extracted.getSegments(), properties.getDefaultAccuracyThreshold());
                String langName = SupportedLanguages.find(sampleSummary.primaryLanguage())
                        .map(SupportedLanguages.LanguageInfo::name)
                        .orElse(sampleSummary.primaryLanguage());

                int scaledChars = extracted.getCharCount();
                double estCost = Math.round(((scaledChars / 1000.0) * properties.getEstimatedCostPer1kCharsUsd()) * 10000.0) / 10000.0;
                String excerpt = buildPreviewExcerpt(extracted.getSegments());
                List<BlockValidationSummary> blockVals = buildBlockValidations(extracted.getSegments());
                int blockedBlocks = (int) extracted.getSegments().stream().filter(s -> !s.isValidationPassed()).count();

                result = DetectResult.builder()
                        .fileName(sanitized)
                        .format(format.getExtension())
                        .detectedLanguage(sampleSummary.primaryLanguage())
                        .detectedLanguageName(langName)
                        .detectedScript(sampleSummary.detectedScript())
                        .requiresUserSelection(sampleSummary.requiresUserSelection())
                        .needsMoreText(false)
                        .cacheHit(false)
                        .detectionDurationMs(Math.max(1L, System.currentTimeMillis() - detStart))
                        .candidateLanguages(sampleSummary.candidateLanguages())
                        .samplePageCount(sampleSummary.samplePageCount())
                        .sampleBlockCount(sampleSummary.sampleBlockCount())
                        .skippedUnusablePages(sampleSummary.skippedUnusablePages())
                        .confidence(sampleSummary.confidence())
                        .mixedLanguageDocument(sampleSummary.mixedLanguageDocument())
                        .pageCount(actualPageCount)
                        .charCount(scaledChars)
                        .segmentCount(extracted.getSegments().size())
                        .hasScannedPages(extracted.isHasScannedPages())
                        .unreliableBlockCount(extracted.getUnreliableBlockCount())
                        .blockedBlockCount(blockedBlocks)
                        .estimatedDurationMs(0L)
                        .estimatedCostUsd(estCost)
                        .previewExcerpt(excerpt)
                        .suggestedTargetLanguages(SupportedLanguages.top3Suggestions(sampleSummary.primaryLanguage()))
                        .segmentLanguages(sampleSummary.breakdown())
                        .blockValidations(blockVals)
                        .build();
            }
            if (detectResultCache.size() >= 256) {
                detectResultCache.clear();
            }
            detectResultCache.put(sha256, result);
            return result;
        } finally {
            try { Files.deleteIfExists(tempFile); } catch (Exception ignored) {}
        }
    }

    /**
     * Validates and queues an async translation job immediately (< 1s request time).
     * Extraction, quality gate, detection, OCR retries, translation, and build run asynchronously.
     */
    public TranslationJob createJob(MultipartFile[] files, TranslateOptions options) {
        if (files == null || files.length == 0) {
            throw new InvalidFileException("At least one file is required.");
        }
        if (files.length > properties.getMaxFileCount()) {
            throw new InvalidFileException(String.format("Batch limit exceeded: max %d files allowed (received %d).",
                    properties.getMaxFileCount(), files.length));
        }

        long activeRunning = activeJobs.values().stream()
                .filter(j -> j.getStatus() == TaskStatus.QUEUED || j.getStatus() == TaskStatus.PROCESSING)
                .count();
        if (activeRunning >= properties.getMaxConcurrentJobs()) {
            throw new IllegalStateException("Translation queue is currently at capacity (" + properties.getMaxConcurrentJobs() + " active jobs). Please retry shortly.");
        }

        TranslateOptions safeOptions = options != null ? options : new TranslateOptions();
        if (safeOptions.getOutputMode() == null) {
            throw new InvalidFileException("OUTPUT_MODE_REQUIRED: Select an output mode (Text-Only export or Preserve Format & Layout) before starting translation.");
        }
        OutputMode outputMode = safeOptions.getOutputMode();
        String textExportFmt = "md".equalsIgnoreCase(safeOptions.getTextExportFormat()) ? "md" : "txt";
        safeOptions.setTextExportFormat(textExportFmt);

        List<String> targets = sanitizeTargets(safeOptions.getTargetLanguages());
        if (targets.isEmpty()) {
            throw new InvalidFileException("Select at least one valid target language.");
        }
        safeOptions.setTargetLanguages(targets);

        String jobId = "tr-" + UUID.randomUUID().toString().substring(0, 12);
        Path jobDir = properties.resolveTempDirectory().resolve(jobId);
        try {
            Files.createDirectories(jobDir);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to initialize ephemeral job workspace.", e);
        }

        long uploadStartMs = System.currentTimeMillis();
        List<FileTranslationItem> fileItems = new ArrayList<>();
        int totalPagesAcrossJob = 0;

        try {
            for (int fIdx = 0; fIdx < files.length; fIdx++) {
                MultipartFile mf = files[fIdx];
                TranslateFormat format = validator.validateFile(mf);
                String sanitized = validator.sanitizeFilename(mf.getOriginalFilename());
                String fileId = "f-" + (fIdx + 1) + "-" + UUID.randomUUID().toString().substring(0, 6);
                Path sourcePath = jobDir.resolve("in-" + fileId + "-" + sanitized);
                mf.transferTo(sourcePath);

                int fastPages = 1;
                List<PageLayoutHint> pageHints = List.of();
                if (format == TranslateFormat.PDF) {
                    pageHints = scanPdfPageLayoutHints(sourcePath, properties.getMaxPages());
                    fastPages = Math.max(1, pageHints.size());
                }
                totalPagesAcrossJob += fastPages;

                List<TargetTranslationTask> targetTasks = new ArrayList<>();
                for (String tgtLang : targets) {
                    var langInfo = SupportedLanguages.find(tgtLang).orElseThrow();
                    String taskId = "t-" + fileId + "-" + tgtLang;
                    String outName = buildOutputFileName(sanitized, tgtLang, format, safeOptions);
                    String fidelityMode = resolveFidelityMode(format, outputMode);
                    String layoutWarn = resolveLayoutWarning(format, outputMode);
                    targetTasks.add(TargetTranslationTask.builder()
                            .taskId(taskId)
                            .targetLanguage(tgtLang)
                            .targetLanguageName(langInfo.name())
                            .rtl(langInfo.rtl())
                            .status(TaskStatus.QUEUED)
                            .progress(2)
                            .totalPages(fastPages)
                            .outputFileName(outName)
                            .outputMode(outputMode)
                            .textExportFormat(textExportFmt)
                            .layoutFidelityMode(fidelityMode)
                            .layoutWarning(layoutWarn)
                            .downloadUrl("/api/v1/translate/jobs/" + jobId + "/files/" + fileId + "/targets/" + taskId + "/download")
                            .outputPath(jobDir.resolve("out-" + taskId + "-" + outName))
                            .build());
                }

                String initialSrc = (safeOptions.getSourceLanguage() != null
                        && !safeOptions.getSourceLanguage().isBlank()
                        && !"auto".equalsIgnoreCase(safeOptions.getSourceLanguage()))
                        ? safeOptions.getSourceLanguage().toLowerCase(Locale.ROOT)
                        : "auto";

                fileItems.add(FileTranslationItem.builder()
                        .fileId(fileId)
                        .originalFileName(mf.getOriginalFilename())
                        .sanitizedFileName(sanitized)
                        .format(format.getExtension())
                        .fileSizeBytes(mf.getSize())
                        .pageCount(fastPages)
                        .detectedSourceLanguage(initialSrc)
                        .pageLayoutHints(pageHints)
                        .targets(targetTasks)
                        .sourcePath(sourcePath)
                        .build());
            }
        } catch (RuntimeException rex) {
            deleteDirectoryQuietly(jobDir);
            throw rex;
        } catch (Exception ex) {
            deleteDirectoryQuietly(jobDir);
            throw new InvalidFileException("Unable to inspect uploaded document: " + ex.getMessage());
        }

        Instant now = Instant.now(utcClock);
        Map<String, Long> stageMs = new LinkedHashMap<>();
        stageMs.put("UPLOAD", Math.max(1L, System.currentTimeMillis() - uploadStartMs));

        TranslationJob job = TranslationJob.builder()
                .jobId(jobId)
                .status(TaskStatus.QUEUED)
                .progress(2)
                .currentStage("PAGE_COUNT")
                .stageMessage(totalPagesAcrossJob >= 40
                        ? "Reading your document. This is a large file, so it will take a few minutes."
                        : "Queued for text quality inspection...")
                .currentPage(0)
                .totalPages(totalPagesAcrossJob)
                .pagesExtracted(0)
                .pagesTranslated(0)
                .pagesBuilt(0)
                .stageElapsedMs(stageMs)
                .options(safeOptions)
                .outputMode(outputMode)
                .textExportFormat(textExportFmt)
                .files(fileItems)
                .zipDownloadUrl("/api/v1/translate/jobs/" + jobId + "/download-zip")
                .retentionMinutes(properties.getJobTtlMinutes())
                .createdAt(now)
                .expiresAt(null)
                .directoryPath(jobDir)
                .zipPath(jobDir.resolve("translated-bundle-" + jobId + ".zip"))
                .build();

        activeJobs.put(jobId, job);
        persistJobState(job);
        log.info("Queued async translation jobId={} files={} targets={} pages={}",
                jobId, fileItems.size(), targets.size(), totalPagesAcrossJob);
        TranslatePerfLogger.file("UPLOAD", "END", outputMode, jobId, null,
                fileItems.get(0).getFormat(), "-",
                "durationMs", stageMs.get("UPLOAD"), "pages", totalPagesAcrossJob, "files", fileItems.size());

        taskExecutor.submit(() -> prepareAndRunJobAsync(job));
        return job;
    }

    private void prepareAndRunJobAsync(TranslationJob job) {
        TranslateOptions safeOptions = job.getOptions() != null ? job.getOptions() : new TranslateOptions();
        int totalCharsAcrossJob = 0;
        int totalPagesAcrossJob = 0;

        boolean usePdfPipelining = job.getFiles().size() == 1
                && "pdf".equalsIgnoreCase(job.getFiles().get(0).getFormat())
                && job.getFiles().get(0).getPageCount() > PIPELINE_CHUNK_PAGES
                && handlerRegistry.find(TranslateFormat.PDF).map(PdfTranslationHandler.class::isInstance).orElse(false);

        try {
            long pageCountStart = System.currentTimeMillis();
            synchronized (job) {
                job.setStatus(TaskStatus.PROCESSING);
                job.setExpiresAt(null);
                job.setCurrentStage("QUALITY_GATE");
                int tot = Math.max(1, job.getTotalPages());
                job.setStageMessage(tot >= 40
                        ? String.format("Checking text quality across %d pages. This may take a moment...", tot)
                        : "Inspecting document text and formatting...");
                job.setProgress(4);
                job.setVersion(job.getVersion() + 1);
            }
            emitSse(job);
            recordStageDuration(job, "PAGE_COUNT", pageCountStart);

            if (usePdfPipelining) {
                runPipelinedPdfProducer(job, job.getFiles().get(0), safeOptions);
                return;
            }

            for (FileTranslationItem item : job.getFiles()) {
                TranslateFormat format = TranslateFormat.fromExtension(item.getFormat())
                        .orElseThrow(() -> new InvalidFileException("Unsupported format: " + item.getFormat()));
                FormatTranslationHandler handler = handlerRegistry.find(format)
                        .orElseThrow(() -> new InvalidFileException("Unsupported format: " + format.getExtension()));

                long gateStart = System.currentTimeMillis();
                ExtractedDocument extracted = handler.extract(item.getSourcePath(), safeOptions);
                long extractMs = Math.max(1L, System.currentTimeMillis() - gateStart);
                synchronized (job) {
                    job.getStageElapsedMs().put(extracted.isOcrUsed() ? "OCR" : "QUALITY_GATE", extractMs);
                }
                TranslatePerfLogger.file(extracted.isOcrUsed() ? "OCR" : "EXTRACTION", "END",
                        job.getOutputMode(), job.getJobId(), null, item.getFormat(), "-",
                        "durationMs", extractMs, "pages", extracted.getPageCount(),
                        "segments", extracted.getSegments().size(), "ocrUsed", extracted.isOcrUsed());

                if (extracted.getPageCount() > properties.getMaxPages()) {
                    throw new InvalidFileException(format == TranslateFormat.PDF
                            ? String.format("This PDF has %d pages. The maximum is %d pages.",
                                    extracted.getPageCount(), properties.getMaxPages())
                            : String.format("File \"%s\" has %d pages, exceeding the %d-page limit.",
                                    item.getSanitizedFileName(), extracted.getPageCount(), properties.getMaxPages()));
                }
                if (extracted.getSegments().isEmpty()) {
                    throw new InvalidFileException("File \"" + item.getSanitizedFileName() + "\" contains no extractable text to translate.");
                }

                totalCharsAcrossJob += extracted.getCharCount();
                totalPagesAcrossJob += Math.max(1, extracted.getPageCount());
                if (totalCharsAcrossJob > properties.getMaxCharsPerJob()) {
                    throw new InvalidFileException(String.format(
                            "Total text across files exceeds the %d-character job limit.",
                            properties.getMaxCharsPerJob()));
                }

                long detStart = System.currentTimeMillis();
                synchronized (job) {
                    job.setPagesExtracted(totalPagesAcrossJob);
                    job.setCurrentStage("DETECTION");
                    job.setStageMessage("Detecting document script and language...");
                    job.setProgress(computeUnitProgressPercent(job));
                    job.setVersion(job.getVersion() + 1);
                }
                emitSse(job);

                var detection = detectionService.analyzeSampleSegments(
                        extracted.getSegments(), properties.getDefaultAccuracyThreshold());
                detectionService.analyzeSegments(extracted.getSegments());
                recordStageDuration(job, "DETECTION", detStart);
                TranslatePerfLogger.text("DETECTION", "END", job.getOutputMode(), job.getJobId(), null,
                        item.getFormat(), detection.primaryLanguage() + "->-",
                        "durationMs", System.currentTimeMillis() - detStart,
                        "confidence", Math.round(detection.confidence() * 1000.0) / 1000.0,
                        "mixed", detection.mixedLanguageDocument());

                String effectiveSource = (safeOptions.getSourceLanguage() != null
                        && !safeOptions.getSourceLanguage().isBlank()
                        && !"auto".equalsIgnoreCase(safeOptions.getSourceLanguage()))
                        ? safeOptions.getSourceLanguage().toLowerCase(Locale.ROOT)
                        : detection.primaryLanguage();

                synchronized (job) {
                    item.setExtracted(extracted);
                    item.setPageCount(extracted.getPageCount());
                    item.setCharCount(extracted.getCharCount());
                    item.setSegmentCount(extracted.getSegments().size());
                    item.setDetectedSourceLanguage(effectiveSource);
                    item.setDetectionConfidence(detection.confidence());
                    item.setMixedLanguage(detection.mixedLanguageDocument());
                    item.setHasScannedPages(extracted.isHasScannedPages());
                    item.setUnreliableBlockCount(extracted.getUnreliableBlockCount());
                    for (TargetTranslationTask task : item.getTargets()) {
                        task.setTotalPages(Math.max(1, extracted.getPageCount()));
                        task.setTotalSegments(extracted.getSegments().size());
                        if (extracted.getPageResults() != null && !extracted.getPageResults().isEmpty()) {
                            task.setPageResults(new ArrayList<>(extracted.getPageResults()));
                        }
                    }
                    job.setTotalPages(Math.max(job.getTotalPages(), totalPagesAcrossJob));
                    job.setPagesExtracted(totalPagesAcrossJob);
                    job.setCurrentStage("TRANSLATION");
                    job.setStageMessage("Reading page 1 of " + Math.max(1, totalPagesAcrossJob) + "...");
                    job.setProgress(computeUnitProgressPercent(job));
                    job.setVersion(job.getVersion() + 1);
                }
                persistJobState(job);
                emitSse(job);
            }
            dispatchPendingTasks(job);
        } catch (Exception ex) {
            cleanupPipelineFutures(job);
            String errCode = extractErrorCode(ex.getMessage());
            String errMsg = sanitizeErrorMessage(ex.getMessage());
            synchronized (job) {
                for (FileTranslationItem item : job.getFiles()) {
                    for (TargetTranslationTask task : item.getTargets()) {
                        if (task.getStatus() == TaskStatus.QUEUED || task.getStatus() == TaskStatus.PROCESSING) {
                            task.setStatus(TaskStatus.FAILED);
                            task.setProgress(100);
                            task.setErrorCode(errCode);
                            task.setErrorMessage(errMsg);
                            task.setCompletedAt(Instant.now(utcClock));
                        }
                    }
                }
                job.setCurrentStage("DONE");
                job.setStageMessage(errMsg);
                recomputeJobRollup(job);
            }
            persistJobState(job);
            emitSse(job);
        }
    }

    private void runPipelinedPdfProducer(TranslationJob job, FileTranslationItem item, TranslateOptions safeOptions) throws Exception {
        PdfTranslationHandler pdfHandler = (PdfTranslationHandler) handlerRegistry.find(TranslateFormat.PDF)
                .orElseThrow(() -> new InvalidFileException("PDF handler unavailable."));
        int totalPages = Math.max(1, item.getPageCount());
        List<int[]> ranges = new ArrayList<>();
        for (int s = 1; s <= totalPages; s += PIPELINE_CHUNK_PAGES) {
            ranges.add(new int[]{s, Math.min(totalPages, s + PIPELINE_CHUNK_PAGES - 1)});
        }
        List<CompletableFuture<ExtractedDocument>> futures = new ArrayList<>(ranges.size());
        for (int i = 0; i < ranges.size(); i++) {
            futures.add(new CompletableFuture<>());
        }
        CompletableFuture<ExtractedDocument> mergedFuture = new CompletableFuture<>();
        pipelinedFileChunks.put(item.getFileId(), futures);
        pipelinedMergedDocs.put(item.getFileId(), mergedFuture);

        List<ExtractedDocument> completedChunks = new ArrayList<>(Collections.nCopies(ranges.size(), null));
        try {
            boolean dispatchedConsumers = false;
            // Extract chunk 0 first to detect language once and begin translation immediately
            long c0Start = System.currentTimeMillis();
            ExtractedDocument firstChunk = pdfHandler.extractPageRange(item.getSourcePath(), safeOptions, ranges.get(0)[0], ranges.get(0)[1]);
            long c0Ms = Math.max(1L, System.currentTimeMillis() - c0Start);
            completedChunks.set(0, firstChunk);

            synchronized (job) {
                job.getStageElapsedMs().merge(firstChunk.isOcrUsed() ? "OCR" : "QUALITY_GATE", c0Ms, Long::sum);
                job.setPagesExtracted(ranges.get(0)[1]);
                job.setTotalPages(Math.max(job.getTotalPages(), totalPages));
            }

            // Cache detection once per file (never re-run detection inside extraction chunks)
            long detStart = System.currentTimeMillis();
            var detection = detectionService.analyzeSampleSegments(
                    firstChunk.getSegments(), properties.getDefaultAccuracyThreshold());
            recordStageDuration(job, "DETECTION", detStart);

            String effectiveSource = (safeOptions.getSourceLanguage() != null
                    && !safeOptions.getSourceLanguage().isBlank()
                    && !"auto".equalsIgnoreCase(safeOptions.getSourceLanguage()))
                    ? safeOptions.getSourceLanguage().toLowerCase(Locale.ROOT)
                    : detection.primaryLanguage();

            // Propagate resolved source language into chunk options so Python skips detect_pdf_fast inside extraction
            TranslateOptions chunkOpts = copyOptionsWithSource(safeOptions, effectiveSource);

            synchronized (job) {
                item.setDetectedSourceLanguage(effectiveSource);
                item.setDetectionConfidence(detection.confidence());
                item.setMixedLanguage(detection.mixedLanguageDocument());
                item.setHasScannedPages(firstChunk.isHasScannedPages());
                item.setUnreliableBlockCount(firstChunk.getUnreliableBlockCount());
                for (TargetTranslationTask task : item.getTargets()) {
                    task.setTotalPages(totalPages);
                }
                job.setCurrentStage("TRANSLATION");
                job.setCurrentPage(1);
                job.setStageMessage(String.format("Reading page %d of %d...", ranges.get(0)[1], totalPages));
                job.setProgress(computeUnitProgressPercent(job));
                job.setVersion(job.getVersion() + 1);
            }
            futures.get(0).complete(firstChunk);
            persistJobState(job);
            emitSse(job);
            dispatchPendingTasks(job);
            dispatchedConsumers = true;

            // Pipeline remaining chunks in a single full remaining-range call when large, avoiding repeated per-16p HTTP overhead
            int lastPersistedExtPage = ranges.get(0)[1];
            int nextGlobalSegIdx = firstChunk.getSegments() != null ? firstChunk.getSegments().size() : 0;
            if (ranges.size() > 1) {
                int remStart = ranges.get(1)[0];
                int remEnd = totalPages;
                long remT0 = System.currentTimeMillis();
                ExtractedDocument remDoc = pdfHandler.extractPageRange(item.getSourcePath(), chunkOpts, remStart, remEnd);
                long remMs = Math.max(1L, System.currentTimeMillis() - remT0);
                // CRITICAL: Renumber remDoc segment IDs globally (continuing from firstChunk.size()) so
                // remDoc's "seg-0..seg-N" NEVER overwrite firstChunk's "seg-0..seg-M" in SSE, previewPairs, or Mode B rebuild!
                renumberExtractedSegments(remDoc.getSegments(), nextGlobalSegIdx);
                Map<Integer, List<SegmentUnit>> segsByPage = new HashMap<>();
                for (SegmentUnit s : remDoc.getSegments()) {
                    segsByPage.computeIfAbsent(Math.max(1, s.getPageNumber()), k -> new ArrayList<>()).add(s);
                }
                Map<Integer, List<PageResultSummary>> prByPage = new HashMap<>();
                if (remDoc.getPageResults() != null) {
                    for (PageResultSummary pr : remDoc.getPageResults()) {
                        prByPage.computeIfAbsent(pr.getPageNumber(), k -> new ArrayList<>()).add(pr);
                    }
                }
                synchronized (job) {
                    job.getStageElapsedMs().merge(remDoc.isOcrUsed() ? "OCR" : "QUALITY_GATE", remMs, Long::sum);
                    if (remDoc.isHasScannedPages()) item.setHasScannedPages(true);
                    item.setUnreliableBlockCount(item.getUnreliableBlockCount() + remDoc.getUnreliableBlockCount());
                }
                for (int c = 1; c < ranges.size(); c++) {
                    int[] r = ranges.get(c);
                    List<SegmentUnit> cSegs = new ArrayList<>();
                    List<PageResultSummary> cPr = new ArrayList<>();
                    Map<Integer, List<List<Double>>> cImg = new LinkedHashMap<>();
                    int cChars = 0;
                    for (int p = r[0]; p <= r[1]; p++) {
                        List<SegmentUnit> ps = segsByPage.getOrDefault(p, List.of());
                        cSegs.addAll(ps);
                        for (SegmentUnit su : ps) cChars += (su.getText() == null ? 0 : su.getText().length());
                        cPr.addAll(prByPage.getOrDefault(p, List.of()));
                        if (remDoc.getPageImageBoxes() != null && remDoc.getPageImageBoxes().containsKey(p)) {
                            cImg.put(p, remDoc.getPageImageBoxes().get(p));
                        }
                    }
                    ExtractedDocument sliceDoc = ExtractedDocument.builder()
                            .format(TranslateFormat.PDF)
                            .pageCount(totalPages)
                            .charCount(cChars)
                            .segmentCount(cSegs.size())
                            .imageCount(c == 1 ? remDoc.getImageCount() : 0)
                            .hasScannedPages(c == 1 && remDoc.isHasScannedPages())
                            .ocrUsed(c == 1 && remDoc.isOcrUsed())
                            .minOcrConfidence(remDoc.getMinOcrConfidence())
                            .unreliableBlockCount(c == 1 ? remDoc.getUnreliableBlockCount() : 0)
                            .pageImageBoxes(cImg)
                            .vectorDiagramWarnings(c == 1 ? remDoc.getVectorDiagramWarnings() : List.of())
                            .failedPages(c == 1 ? remDoc.getFailedPages() : List.of())
                            .pageResults(cPr)
                            .fontMappingSummary(c == 1 ? remDoc.getFontMappingSummary() : Map.of())
                            .segments(cSegs)
                            .build();
                    completedChunks.set(c, sliceDoc);
                    futures.get(c).complete(sliceDoc);
                    synchronized (job) {
                        job.setPagesExtracted(r[1]);
                        job.setProgress(computeUnitProgressPercent(job));
                        job.setVersion(job.getVersion() + 1);
                    }
                    if (r[1] - lastPersistedExtPage >= Math.max(10, properties.getStatePersistEveryPages()) || c == ranges.size() - 1) {
                        lastPersistedExtPage = r[1];
                        persistJobState(job);
                    }
                    emitSse(job);
                }
            }

            ExtractedDocument mergedDoc = mergeExtractedChunks(completedChunks, totalPages);
            if (mergedDoc.getSegments().isEmpty()) {
                throw new InvalidFileException("File \"" + item.getSanitizedFileName() + "\" contains no extractable text to translate.");
            }
            if (mergedDoc.getCharCount() > properties.getMaxCharsPerJob()) {
                throw new InvalidFileException(String.format(
                        "Total text across files exceeds the %d-character job limit.",
                        properties.getMaxCharsPerJob()));
            }
            synchronized (job) {
                item.setExtracted(mergedDoc);
                item.setPageCount(mergedDoc.getPageCount());
                item.setCharCount(mergedDoc.getCharCount());
                item.setSegmentCount(mergedDoc.getSegments().size());
                item.setHasScannedPages(mergedDoc.isHasScannedPages());
                item.setUnreliableBlockCount(mergedDoc.getUnreliableBlockCount());
                job.setPagesExtracted(totalPages);
                job.setProgress(computeUnitProgressPercent(job));
            }
            mergedFuture.complete(mergedDoc);
            persistJobState(job);
            if (!dispatchedConsumers) {
                dispatchPendingTasks(job);
            }
        } catch (Exception ex) {
            for (CompletableFuture<ExtractedDocument> f : futures) {
                f.completeExceptionally(ex);
            }
            mergedFuture.completeExceptionally(ex);
            throw ex;
        }
    }

    private ExtractedDocument mergeExtractedChunks(List<ExtractedDocument> chunks, int totalPages) {
        List<SegmentUnit> allSegs = new ArrayList<>();
        List<PageResultSummary> allPageResults = new ArrayList<>();
        List<Integer> failedPages = new ArrayList<>();
        List<VectorDiagramWarning> diags = new ArrayList<>();
        Map<Integer, List<List<Double>>> imageBoxes = new LinkedHashMap<>();
        Set<String> mergedFontHashes = new LinkedHashSet<>();
        int maxUniqueFonts = 0;
        int maxRepairedFonts = 0;
        int maxRejectedFonts = 0;
        int mergedOcrPages = 0;
        int totalChars = 0;
        int totalImages = 0;
        boolean hasScanned = false;
        boolean ocrUsed = false;
        double minOcrConf = 1.0;
        int unreliable = 0;

        int globalIdx = 0;
        Set<String> seenIds = new HashSet<>();
        for (ExtractedDocument chunk : chunks) {
            if (chunk == null) continue;
            totalChars += chunk.getCharCount();
            totalImages += chunk.getImageCount();
            hasScanned = hasScanned || chunk.isHasScannedPages();
            ocrUsed = ocrUsed || chunk.isOcrUsed();
            if (chunk.isOcrUsed()) {
                minOcrConf = Math.min(minOcrConf, chunk.getMinOcrConfidence());
            }
            unreliable += chunk.getUnreliableBlockCount();
            if (chunk.getFailedPages() != null) failedPages.addAll(chunk.getFailedPages());
            if (chunk.getPageResults() != null) allPageResults.addAll(chunk.getPageResults());
            if (chunk.getVectorDiagramWarnings() != null) diags.addAll(chunk.getVectorDiagramWarnings());
            if (chunk.getPageImageBoxes() != null) imageBoxes.putAll(chunk.getPageImageBoxes());
            if (chunk.getFontMappingSummary() != null && !chunk.getFontMappingSummary().isEmpty()) {
                Map<String, Object> fms = chunk.getFontMappingSummary();
                if (fms.get("uniqueFonts") instanceof Number n) maxUniqueFonts = Math.max(maxUniqueFonts, n.intValue());
                if (fms.get("repairedFonts") instanceof Number n) maxRepairedFonts = Math.max(maxRepairedFonts, n.intValue());
                if (fms.get("rejectedFonts") instanceof Number n) maxRejectedFonts = Math.max(maxRejectedFonts, n.intValue());
                if (fms.get("ocrPages") instanceof Number n) mergedOcrPages += n.intValue();
                if (fms.get("fontHashes") instanceof List<?> hashes) {
                    for (Object h : hashes) {
                        if (h != null) mergedFontHashes.add(String.valueOf(h));
                    }
                }
            }
            if (chunk.getSegments() != null) {
                boolean hasCollision = false;
                for (SegmentUnit s : chunk.getSegments()) {
                    if (s.getId() == null || seenIds.contains(s.getId())) {
                        hasCollision = true;
                        break;
                    }
                }
                if (hasCollision) {
                    renumberExtractedSegments(chunk.getSegments(), globalIdx);
                }
                for (SegmentUnit s : chunk.getSegments()) {
                    s.setIndex(allSegs.size());
                    seenIds.add(s.getId());
                    allSegs.add(s);
                    globalIdx++;
                }
            }
        }
        allPageResults.sort(Comparator.comparingInt(PageResultSummary::getPageNumber));
        Map<String, Object> mergedFontSummary = new LinkedHashMap<>();
        int uniqueCount = !mergedFontHashes.isEmpty() ? mergedFontHashes.size() : maxUniqueFonts;
        if (uniqueCount > 0 || maxRepairedFonts > 0 || maxRejectedFonts > 0 || mergedOcrPages > 0) {
            mergedFontSummary.put("uniqueFonts", uniqueCount);
            mergedFontSummary.put("repairedFonts", maxRepairedFonts);
            mergedFontSummary.put("rejectedFonts", maxRejectedFonts);
            mergedFontSummary.put("ocrPages", mergedOcrPages);
            mergedFontSummary.put("fontHashes", new ArrayList<>(mergedFontHashes));
        }
        ExtractedDocument merged = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(totalPages)
                .charCount(totalChars)
                .segmentCount(allSegs.size())
                .imageCount(totalImages)
                .hasScannedPages(hasScanned)
                .ocrUsed(ocrUsed)
                .minOcrConfidence(ocrUsed ? minOcrConf : 1.0)
                .unreliableBlockCount(unreliable)
                .pageImageBoxes(imageBoxes)
                .vectorDiagramWarnings(diags)
                .failedPages(failedPages)
                .pageResults(allPageResults)
                .fontMappingSummary(mergedFontSummary)
                .segments(allSegs)
                .build();
        NodeAddressSupport.populateAddressMap(merged);
        return merged;
    }

    public TranslationJob getJob(String jobId) {
        TranslationJob job = activeJobs.get(jobId);
        if (job != null) {
            return job;
        }
        TranslationJob reloaded = tryReloadPersistedJob(jobId);
        if (reloaded != null) {
            if (activeJobs.putIfAbsent(jobId, reloaded) == null) {
                resumeInterruptedJobIfNeeded(reloaded);
            }
            return activeJobs.getOrDefault(jobId, reloaded);
        }
        throw new JobNotFoundException("Translation job not found or expired after retention window.");
    }

    private void resumeInterruptedJobIfNeeded(TranslationJob job) {
        boolean hasPending = false;
        synchronized (job) {
            for (FileTranslationItem item : job.getFiles()) {
                for (TargetTranslationTask task : item.getTargets()) {
                    if (task.getStatus() == TaskStatus.PROCESSING) {
                        task.setStatus(TaskStatus.QUEUED);
                    }
                    if (task.getStatus() == TaskStatus.QUEUED) {
                        hasPending = true;
                    }
                }
            }
            if (hasPending) {
                job.setStatus(TaskStatus.QUEUED);
                job.setExpiresAt(null);
            }
        }
        if (hasPending && taskExecutor != null) {
            boolean needsExtract = job.getFiles().stream().anyMatch(f -> f.getExtracted() == null);
            log.info("Resuming persisted translation jobId={} needsExtract={}", job.getJobId(), needsExtract);
            if (needsExtract) {
                taskExecutor.submit(() -> prepareAndRunJobAsync(job));
            } else {
                dispatchPendingTasks(job);
            }
        }
    }

    /**
     * Retries either all failed tasks in a job or a specific failed taskId.
     */
    public TranslationJob retryFailed(String jobId, String optionalTaskId) {
        TranslationJob job = getJob(jobId);
        int resetCount = 0;
        synchronized (job) {
            for (FileTranslationItem item : job.getFiles()) {
                for (TargetTranslationTask task : item.getTargets()) {
                    boolean match = optionalTaskId == null || optionalTaskId.isBlank() || optionalTaskId.equals(task.getTaskId());
                    if (match && task.getStatus() == TaskStatus.FAILED) {
                        task.setStatus(TaskStatus.QUEUED);
                        task.setProgress(0);
                        task.setErrorCode(null);
                        task.setErrorMessage(null);
                        task.setStartedAt(null);
                        task.setCompletedAt(null);
                        resetCount++;
                    }
                }
            }
            if (resetCount > 0) {
                recomputeJobRollup(job);
            }
        }
        if (resetCount > 0) {
            log.info("Retrying {} failed target task(s) in jobId={}", resetCount, jobId);
            persistJobState(job);
            emitSse(job);
            boolean needsExtract = job.getFiles().stream().anyMatch(f -> f.getExtracted() == null);
            if (needsExtract) {
                taskExecutor.submit(() -> prepareAndRunJobAsync(job));
            } else {
                dispatchPendingTasks(job);
            }
        }
        return job;
    }

    public SseEmitter subscribeEvents(String jobId) {
        return subscribeEvents(jobId, null);
    }

    public SseEmitter subscribeEvents(String jobId, String lastEventId) {
        TranslationJob job = getJob(jobId);
        long sseMs = Math.max(TimeUnit.MINUTES.toMillis(5), (properties.getTimeoutSeconds() + 60L) * 1000L);
        SseEmitter emitter = new SseEmitter(sseMs);
        sseEmitters.computeIfAbsent(jobId, k -> new CopyOnWriteArrayList<>()).add(emitter);
        emitter.onCompletion(() -> removeEmitter(jobId, emitter));
        emitter.onTimeout(() -> removeEmitter(jobId, emitter));
        emitter.onError(e -> removeEmitter(jobId, emitter));

        Long lastSeenVer = null;
        if (lastEventId != null && !lastEventId.isBlank()) {
            try {
                lastSeenVer = Long.parseLong(lastEventId.trim());
            } catch (NumberFormatException ignored) {
                lastSeenVer = null;
            }
        }
        try {
            boolean settled = isJobSettled(job);
            TranslationJob snapshot = toProgressSnapshot(job, !settled);
            if (lastSeenVer == null || job.getVersion() > lastSeenVer || settled) {
                emitter.send(SseEmitter.event()
                        .id(String.valueOf(job.getVersion()))
                        .name("job")
                        .data(snapshot));
            }
            if (settled) {
                emitter.complete();
            }
        } catch (IOException e) {
            removeEmitter(jobId, emitter);
        }
        return emitter;
    }

    public TranslationJob getJobView(String jobId) {
        TranslationJob job = getJob(jobId);
        return isJobSettled(job) ? job : toProgressSnapshot(job, true);
    }

    public Map<String, Object> getTaskPreview(String jobId, String fileId, String taskId, int offset, int limit) {
        TranslationJob job = getJob(jobId);
        FileTranslationItem file = job.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("File item not found."));
        TargetTranslationTask task = file.getTargets().stream()
                .filter(t -> t.getTaskId().equals(taskId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("Translation target not found."));
        List<PreviewPair> all = task.getPreviewPairs() != null ? task.getPreviewPairs() : List.of();
        int safeOffset = Math.max(0, Math.min(all.size(), offset));
        int safeLimit = Math.max(1, Math.min(MAX_PREVIEW_PAIRS, limit));
        int end = Math.min(all.size(), safeOffset + safeLimit);
        List<PreviewPair> slice = new ArrayList<>(all.subList(safeOffset, end));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("pairs", slice);
        payload.put("total", all.size());
        payload.put("offset", safeOffset);
        payload.put("limit", safeLimit);
        return payload;
    }

    public record DownloadPayload(Resource resource, String fileName, String contentType, String sha256) {}

    public DownloadPayload getTargetDownload(String jobId, String fileId, String taskId) throws Exception {
        TranslationJob job = getJob(jobId);
        FileTranslationItem file = job.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("File item not found."));
        TargetTranslationTask task = file.getTargets().stream()
                .filter(t -> t.getTaskId().equals(taskId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("Translation target not found."));

        if (task.getStatus() != TaskStatus.DONE || task.getOutputPath() == null || !Files.exists(task.getOutputPath())) {
            throw new IllegalStateException("Translated output is not ready for download.");
        }
        TranslateFormat fmt;
        if (task.getOutputMode() == OutputMode.TEXT_ONLY) {
            fmt = "md".equalsIgnoreCase(task.getTextExportFormat()) ? TranslateFormat.MD : TranslateFormat.TXT;
        } else {
            fmt = TranslateFormat.fromExtension(file.getFormat()).orElse(TranslateFormat.TXT);
        }
        Resource resource = new UrlResource(task.getOutputPath().toUri());
        return new DownloadPayload(resource, task.getOutputFileName(), fmt.getMimeType(), computeSha256(task.getOutputPath()));
    }

    public DownloadPayload getZipDownload(String jobId) throws Exception {
        TranslationJob job = getJob(jobId);
        Path zipPath = job.getZipPath();
        packageCompletedZip(job, zipPath);
        if (!Files.exists(zipPath)) {
            throw new IllegalStateException("No completed translation files are available to bundle.");
        }
        Resource resource = new UrlResource(zipPath.toUri());
        return new DownloadPayload(resource, "acklet-translations-" + jobId + ".zip", "application/zip", computeSha256(zipPath));
    }

    public void deleteJobNow(String jobId) {
        TranslationJob removed = activeJobs.remove(jobId);
        if (removed != null) {
            deleteJobFilesQuietly(removed);
            closeEmitters(jobId);
            log.info("Deleted translation job immediately jobId={}", jobId);
        }
    }

    @Scheduled(cron = "${app.translate.cleanup-cron:0 */5 * * * *}")
    public void purgeExpiredJobs() {
        Instant utcNow = Instant.now(utcClock);
        List<String> expired = new ArrayList<>();
        for (Map.Entry<String, TranslationJob> e : activeJobs.entrySet()) {
            TranslationJob job = e.getValue();
            // Running or queued jobs MUST NEVER be purged; retention starts only on completion/failure.
            if (!isJobSettled(job)) {
                continue;
            }
            if (job.getExpiresAt() != null && utcNow.isAfter(job.getExpiresAt())) {
                expired.add(e.getKey());
            }
        }
        for (String jobId : expired) {
            TranslationJob removed = activeJobs.remove(jobId);
            if (removed != null) {
                cleanupPipelineFutures(removed);
                deleteJobFilesQuietly(removed);
                closeEmitters(jobId);
                log.info("Purged expired settled translation jobId={}", jobId);
            }
        }

        // Sweep any expired settled job folders on disk that are no longer held in activeJobs (e.g. after restart)
        try {
            Path root = properties.resolveTempDirectory();
            if (Files.isDirectory(root)) {
                try (var dirs = Files.list(root)) {
                    dirs.filter(Files::isDirectory).forEach(dir -> {
                        String dirName = dir.getFileName().toString();
                        if (!dirName.startsWith("tr-") || activeJobs.containsKey(dirName)) {
                            return;
                        }
                        Path stateFile = dir.resolve("job-state.json");
                        if (!Files.isRegularFile(stateFile)) return;
                        try {
                            TranslationJob persisted = STATE_MAPPER.readValue(stateFile.toFile(), TranslationJob.class);
                            if (isJobSettled(persisted) && persisted.getExpiresAt() != null && utcNow.isAfter(persisted.getExpiresAt())) {
                                deleteDirectoryQuietly(dir);
                                log.info("Purged expired persisted translation dir jobId={}", dirName);
                            }
                        } catch (Exception ignored) {
                        }
                    });
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void dispatchPendingTasks(TranslationJob job) {
        for (FileTranslationItem item : job.getFiles()) {
            for (TargetTranslationTask task : item.getTargets()) {
                if (task.getStatus() == TaskStatus.QUEUED) {
                    taskExecutor.submit(() -> executeTargetTaskWithTimeout(job, item, task));
                }
            }
        }
    }

    private void executeTargetTaskWithTimeout(TranslationJob job, FileTranslationItem item, TargetTranslationTask task) {
        CompletableFuture<Void> future = CompletableFuture.runAsync(
                () -> executeTargetTask(job, item, task),
                taskExecutor
        );
        try {
            future.get(properties.getTimeoutSeconds(), TimeUnit.SECONDS);
        } catch (TimeoutException te) {
            future.cancel(true);
            markTaskFailed(job, task, "TIMEOUT", "Translation timed out after " + properties.getTimeoutSeconds() + "s. You can retry this language.");
        } catch (ExecutionException ee) {
            Throwable cause = ee.getCause() != null ? ee.getCause() : ee;
            String code = extractErrorCode(cause.getMessage());
            markTaskFailed(job, task, code, sanitizeErrorMessage(cause.getMessage()));
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            markTaskFailed(job, task, "CANCELLED", "Translation task was interrupted.");
        }
    }

    private void executeTargetTask(TranslationJob job, FileTranslationItem item, TargetTranslationTask task) {
        synchronized (job) {
            if (task.getStatus() != TaskStatus.QUEUED) return;
            task.setStatus(TaskStatus.PROCESSING);
            task.setProgress(Math.max(5, task.getProgress()));
            task.setStartedAt(Instant.now(utcClock));
            recomputeJobRollup(job);
        }
        emitSse(job);

        try {
            List<CompletableFuture<ExtractedDocument>> chunkFutures = pipelinedFileChunks.get(item.getFileId());
            boolean pipelined = chunkFutures != null && !chunkFutures.isEmpty();
            int totalPages = Math.max(1, item.getPageCount() > 0 ? item.getPageCount()
                    : (item.getExtracted() != null ? item.getExtracted().getPageCount() : 1));
            // Cross-page HTTP batching: send up to 64 segments per call so Python length-sorts & dedups efficiently
            // while still running CTranslate2 in optimal micro-batches of NLLB_BATCH_SIZE (16).
            int maxSegsPerBatch = "nllb_ct2".equals(translationEngine.getActiveProviderName())
                    ? Math.max(48, properties.getNllb().getBatchSize() * 4)
                    : BATCH_MAX_SEGMENTS;
            int maxCharsPerBatch = "nllb_ct2".equals(translationEngine.getActiveProviderName())
                    ? 48_000
                    : BATCH_MAX_CHARS;

            TranslateOptions opts = job.getOptions();
            TranslateTone tone = TranslateTone.fromString(opts.getTone());
            boolean autoSource = opts.getSourceLanguage() == null
                    || opts.getSourceLanguage().isBlank()
                    || "auto".equalsIgnoreCase(opts.getSourceLanguage());
            String targetLang = task.getTargetLanguage();

            List<SegmentUnit> allSegments = new ArrayList<>();
            List<String> allTranslated = new ArrayList<>();
            List<PreviewPair> rollingPreviews = new ArrayList<>();
            Map<Integer, List<PreviewPair>> pairsByPage = new LinkedHashMap<>();
            Map<String, String> rollingEntities = new LinkedHashMap<>();
            long jobCreatedMs = job.getCreatedAt() != null ? job.getCreatedAt().toEpochMilli() : System.currentTimeMillis();
            long translationStageStart = System.currentTimeMillis();
            AtomicInteger totalSegsSoFar = new AtomicInteger(0);
            AtomicInteger translatedSegsSoFar = new AtomicInteger(0);
            AtomicInteger completedBatches = new AtomicInteger(0);
            int lastEmittedCompletedPage = 0;
            int persistEveryPages = Math.max(1, Math.min(5, properties.getStatePersistEveryPages()));
            int lastPersistedPage = 0;
            String docContext = null;
            Map<String, String> jobGlossary = new LinkedHashMap<>();
            if (opts.getGlossary() != null) {
                jobGlossary.putAll(opts.getGlossary());
            }
            Set<Integer> pagesSentToTranslation = new TreeSet<>();
            Set<Integer> pagesTranslatedSet = new TreeSet<>();
            int autoFallbackBlocks = 0;

            int numChunks = pipelined ? chunkFutures.size() : 1;
            for (int c = 0; c < numChunks; c++) {
                ExtractedDocument chunkDoc = pipelined ? chunkFutures.get(c).get() : item.getExtracted();
                if (chunkDoc == null) {
                    throw new IllegalStateException("Missing extracted document chunk " + c);
                }
                if (pipelined) {
                    detectionService.analyzeSegments(chunkDoc.getSegments());
                }
                String sourceLang = (autoSource && item.isMixedLanguage())
                        ? ("auto:" + item.getDetectedSourceLanguage())
                        : item.getDetectedSourceLanguage();
                if (docContext == null) {
                    docContext = translationEngine.buildDocumentContext(chunkDoc.getSegments(), sourceLang, targetLang, tone);
                }
                // STEP 4: Build/update consistent per-job glossary (proper names, honorifics, ISBNs)
                Map<String, String> chunkGlossary = glossaryBuilder().buildJobGlossary(
                        chunkDoc.getSegments(), sourceLang, targetLang, opts.getGlossary()
                );
                chunkGlossary.forEach(jobGlossary::putIfAbsent);
                if (opts.getGlossary() != null) {
                    jobGlossary.putAll(opts.getGlossary());
                }

                List<SegmentUnit> chunkSegs = chunkDoc.getSegments();
                List<String> chunkOut = new ArrayList<>(Collections.nCopies(chunkSegs.size(), ""));
                List<SegmentUnit> translatable = new ArrayList<>();
                List<Integer> translatableIndices = new ArrayList<>();
                // STEP 1 & STEP 2: Never skip or drop any extracted block — user risk prompt removed.
                for (int idx = 0; idx < chunkSegs.size(); idx++) {
                    SegmentUnit seg = chunkSegs.get(idx);
                    seg.setBlocked(false);
                    translatable.add(seg);
                    translatableIndices.add(idx);
                    pagesSentToTranslation.add(Math.max(1, seg.getPageNumber()));
                }
                totalSegsSoFar.addAndGet(chunkSegs.size());

                int i = 0;
                while (i < translatable.size()) {
                    if (Thread.currentThread().isInterrupted()) {
                        throw new InterruptedException("Task cancelled");
                    }
                    List<SegmentUnit> batch = new ArrayList<>();
                    List<Integer> batchIndices = new ArrayList<>();
                    int batchChars = 0;
                    while (i < translatable.size() && batch.size() < maxSegsPerBatch) {
                        SegmentUnit seg = translatable.get(i);
                        int len = seg.getText() == null ? 0 : seg.getText().length();
                        if (!batch.isEmpty() && batchChars + len > maxCharsPerBatch) {
                            break;
                        }
                        batch.add(seg);
                        batchIndices.add(translatableIndices.get(i));
                        batchChars += len;
                        i++;
                    }

                    List<String> batchOut = translationEngine.translateBatch(
                            batch, docContext, rollingEntities, sourceLang, targetLang, tone, jobGlossary
                    );
                    TranslatePerfLogger.text("TRANSLATION_BATCH", "END", job.getOutputMode(), job.getJobId(),
                            task.getTaskId(), item.getFormat(), sourceLang + "->" + targetLang,
                            "segments", batch.size(), "chars", batchChars,
                            "pagesDone", Math.min(totalPages, maxBatchPage(batch)), "totalPages", totalPages);
                    int maxBatchPage = 0;
                    for (int b = 0; b < batchIndices.size(); b++) {
                        SegmentUnit srcSeg = batch.get(b);
                        String outTxt = b < batchOut.size() ? batchOut.get(b) : "";
                        // STEP 2 automatic 3-stage fallback for invalid-flagged or empty/untranslated segments
                        boolean needsFallback = !srcSeg.isValidationPassed()
                                || isUntranslatedWhenScriptDiffers(srcSeg.getText(), outTxt, sourceLang, targetLang);
                        if (needsFallback && !sourceLang.equalsIgnoreCase(targetLang)) {
                            String recovered = runAutomaticFallbackTranslation(
                                    srcSeg, outTxt, docContext, rollingEntities, sourceLang, targetLang, tone, jobGlossary
                            );
                            if (recovered != null && !recovered.isBlank()) {
                                outTxt = recovered;
                            }
                            if (srcSeg.getValidationIssues() == null) {
                                srcSeg.setValidationIssues(new ArrayList<>());
                            }
                            if (!srcSeg.getValidationIssues().contains("AUTO_FALLBACK_USED")) {
                                srcSeg.getValidationIssues().add("AUTO_FALLBACK_USED");
                            }
                            autoFallbackBlocks++;
                        }
                        outTxt = glossaryBuilder().enforceGlossaryConsistency(srcSeg.getText(), outTxt, jobGlossary);
                        chunkOut.set(batchIndices.get(b), outTxt);
                        int pNum = Math.max(1, srcSeg.getPageNumber());
                        maxBatchPage = Math.max(maxBatchPage, pNum);
                        pagesTranslatedSet.add(pNum);
                    }
                    int trNow = translatedSegsSoFar.addAndGet(batch.size());
                    int batchesNow = completedBatches.incrementAndGet();
                    int compPages = maxBatchPage > 0
                            ? Math.min(totalPages, maxBatchPage)
                            : Math.min(totalPages, Math.max(1, (int) Math.round((trNow * (double) totalPages) / Math.max(1, totalSegsSoFar.get()))));

                    long nowMs = System.currentTimeMillis();
                    recordFirstPageLatency(job, task, compPages, nowMs, jobCreatedMs);

                    // Group newly translated segments by page so SSE events carry only newly completed pages
                    Map<Integer, List<PreviewPair>> batchPairsByPage = new LinkedHashMap<>();
                    for (int b = 0; b < batchIndices.size() && rollingPreviews.size() < MAX_PREVIEW_PAIRS; b++) {
                        SegmentUnit srcSeg = batch.get(b);
                        String tgtTxt = chunkOut.get(batchIndices.get(b));
                        PreviewPair pair = buildSinglePreviewPair(srcSeg, tgtTxt, task.isRtl(), 1.0, false);
                        rollingPreviews.add(pair);
                        int pNum = Math.max(1, srcSeg.getPageNumber());
                        pairsByPage.computeIfAbsent(pNum, k -> new ArrayList<>()).add(pair);
                        batchPairsByPage.computeIfAbsent(pNum, k -> new ArrayList<>()).add(pair);
                    }

                    // STEP 6: Emit completed pages strictly in ascending contiguous order (hold page 4 until page 3 is ready)
                    int maxEligiblePage = (i >= translatable.size() && c == numChunks - 1)
                            ? totalPages
                            : Math.max(0, maxBatchPage - 1);
                    List<Integer> newlyReadyPages = new ArrayList<>();
                    while (lastEmittedCompletedPage < maxEligiblePage) {
                        int candidate = lastEmittedCompletedPage + 1;
                        if (pairsByPage.containsKey(candidate)) {
                            newlyReadyPages.add(candidate);
                            lastEmittedCompletedPage = candidate;
                        } else if (!pagesSentToTranslation.contains(candidate) && candidate < maxBatchPage) {
                            // Image-only / blank page with zero extracted blocks advances cleanly
                            lastEmittedCompletedPage = candidate;
                        } else {
                            break;
                        }
                    }

                    int estBatches = Math.max(batchesNow, (int) Math.ceil(totalSegsSoFar.get() / (double) maxSegsPerBatch));
                    int unitPct;
                    boolean shouldPersist = !newlyReadyPages.isEmpty()
                            || (compPages - lastPersistedPage) >= persistEveryPages
                            || compPages >= totalPages;

                    if (newlyReadyPages.isEmpty()) {
                        synchronized (job) {
                            job.setCurrentStage("TRANSLATION");
                            job.setCurrentPage(compPages);
                            job.setPagesTranslated(Math.max(job.getPagesTranslated(), lastEmittedCompletedPage));
                            job.setTotalPages(Math.max(job.getTotalPages(), totalPages));
                            task.setTotalSegments(Math.max(task.getTotalSegments(), totalSegsSoFar.get()));
                            job.setStageMessage(String.format("Translating page %d of %d…", Math.max(1, compPages), totalPages));
                            task.setPreviewPairs(new ArrayList<>(rollingPreviews));
                            unitPct = computeUnitProgressPercent(job);
                        }
                        updateTaskProgress(job, task, unitPct, trNow, lastEmittedCompletedPage, batchesNow, estBatches);
                    } else {
                        for (int readyPg : newlyReadyPages) {
                            List<PreviewPair> readyPairs = new ArrayList<>(pairsByPage.getOrDefault(readyPg, List.of()));
                            synchronized (job) {
                                job.setCurrentStage("TRANSLATION");
                                job.setCurrentPage(readyPg);
                                job.setPagesTranslated(Math.max(job.getPagesTranslated(), readyPg));
                                job.setTotalPages(Math.max(job.getTotalPages(), totalPages));
                                task.setTotalSegments(Math.max(task.getTotalSegments(), totalSegsSoFar.get()));
                                job.setStageMessage(String.format("Translating page %d of %d…", readyPg, totalPages));
                                task.setPreviewPairs(new ArrayList<>(rollingPreviews));
                                task.setLastCompletedPageNumber(readyPg);
                                task.setLastCompletedPagePairs(readyPairs);
                                unitPct = computeUnitProgressPercent(job);
                            }
                            updateTaskProgress(job, task, unitPct, trNow, readyPg, batchesNow, estBatches);
                            synchronized (job) {
                                task.setLastCompletedPagePairs(List.of());
                            }
                        }
                    }
                    if (shouldPersist) {
                        lastPersistedPage = compPages;
                        persistJobState(job);
                    }
                }

                for (int idx = 0; idx < chunkSegs.size(); idx++) {
                    allSegments.add(chunkSegs.get(idx));
                    allTranslated.add(chunkOut.get(idx));
                }
            }
            recordStageDuration(job, "TRANSLATION", translationStageStart);
            TranslatePerfLogger.text("TRANSLATION", "END", job.getOutputMode(), job.getJobId(),
                    task.getTaskId(), item.getFormat(), item.getDetectedSourceLanguage() + "->" + targetLang,
                    "durationMs", Math.max(1L, System.currentTimeMillis() - translationStageStart),
                    "pages", totalPages, "segments", allSegments.size(),
                    "fallbackBlocks", autoFallbackBlocks,
                    "pagesPerMin", Math.round((totalPages / Math.max(0.001, (System.currentTimeMillis() - translationStageStart) / 60000.0)) * 10.0) / 10.0);

            // STEP 1: Coverage invariant check (never silently drop translatable pages)
            if (!pagesSentToTranslation.isEmpty() && pagesTranslatedSet.size() < pagesSentToTranslation.size()) {
                Set<Integer> missing = new TreeSet<>(pagesSentToTranslation);
                missing.removeAll(pagesTranslatedSet);
                throw new IllegalStateException("PAGE_COVERAGE_MISMATCH: Missing translated pages " + missing);
            }
            log.info("Page coverage check jobId={} sourcePages={} sentPages={} translatedPages={} fallbackBlocks={}",
                    job.getJobId(), totalPages, pagesSentToTranslation.size(), pagesTranslatedSet.size(), autoFallbackBlocks);

            ExtractedDocument doc = pipelined
                    ? pipelinedMergedDocs.get(item.getFileId()).get()
                    : item.getExtracted();
            List<SegmentUnit> segments = doc.getSegments();
            for (int idx = 0; idx < Math.min(segments.size(), allSegments.size()); idx++) {
                segments.get(idx).setBlocked(allSegments.get(idx).isBlocked());
            }

            // Step 4 & 5: Render Mode A (text-only .txt/.md) or Mode B (preserve original format/layout)
            long buildStart = System.currentTimeMillis();
            synchronized (job) {
                job.setCurrentStage("PDF_BUILD");
                job.setStageMessage(String.format("Building your file, page %d of %d...", totalPages, totalPages));
                job.setVersion(job.getVersion() + 1);
            }
            emitSse(job);

            TranslateFormat format = TranslateFormat.fromExtension(item.getFormat()).orElseThrow();
            StructuralCheckResult integrity = null;
            if (task.getOutputMode() == OutputMode.TEXT_ONLY) {
                exportTextOnly(task.getOutputPath(), segments, allTranslated, task.getTextExportFormat(), opts.isBilingualOutput());
            } else {
                FormatTranslationHandler handler = handlerRegistry.find(format).orElseThrow();
                handler.rebuild(item.getSourcePath(), task.getOutputPath(), doc, allTranslated, targetLang, opts);
                recordStageDuration(job, "PDF_BUILD", buildStart);

                long verifyStart = System.currentTimeMillis();
                synchronized (job) {
                    job.setPagesBuilt(totalPages);
                    job.setCurrentStage("VERIFICATION");
                    job.setStageMessage(String.format("Checking translation quality, page %d of %d...", totalPages, totalPages));
                    job.setProgress(computeUnitProgressPercent(job));
                    job.setVersion(job.getVersion() + 1);
                }
                emitSse(job);

                ModeBStructuralVerifier verifier = modeBStructuralVerifier != null
                        ? modeBStructuralVerifier
                        : new ModeBStructuralVerifier(new com.code.acklet.translate.format.CsvTranslationHandler());
                integrity = verifier.verify(item.getSourcePath(), task.getOutputPath(), format, doc, allTranslated, opts, targetLang);
                synchronized (job) {
                    task.setStructuralIntegrity(integrity);
                }
                if (!integrity.isPassed()) {
                    throw new IllegalStateException("STRUCTURAL_INTEGRITY_FAILED: " + integrity.getSummary());
                }
                recordStageDuration(job, "VERIFICATION", verifyStart);
            }
            if (task.getOutputMode() == OutputMode.TEXT_ONLY) {
                recordStageDuration(job, "PDF_BUILD", buildStart);
            }
            synchronized (job) {
                job.setPagesBuilt(totalPages);
            }
            updateTaskProgress(job, task, 95, segments.size());

            // Step 6: QA structural validation (critical path); round-trip back-translation runs asynchronously after DONE
            long qaStart = System.currentTimeMillis();
            synchronized (job) {
                job.setCurrentStage("VERIFICATION");
                job.setStageMessage(String.format("Checking translation quality, page %d of %d...", totalPages, totalPages));
            }
            QaReport qa = qaValidator.validate(doc, allTranslated, opts.getGlossary());
            List<PreviewPair> previews = buildPreviews(segments, allTranslated, task.isRtl(), Map.of());
            recordStageDuration(job, "VERIFICATION", qaStart);

            long outBytes = Files.exists(task.getOutputPath()) ? Files.size(task.getOutputPath()) : 0L;

            synchronized (job) {
                task.setStatus(TaskStatus.DONE);
                task.setProgress(100);
                task.setCompletedSegments(segments.size());
                task.setCompletedPages(totalPages);
                task.setTotalSegments(segments.size());
                task.setTotalPages(totalPages);
                task.setOutputSizeBytes(outBytes);
                if (integrity != null) {
                    task.setStructuralIntegrity(integrity);
                }
                task.setQaReport(qa);
                task.setPartialOutput(qa.isPartialOutput());
                task.setTranslatedPageCount(qa.getTranslatedPageCount());
                task.setTranslatedAfterRetryCount(qa.getTranslatedAfterRetryCount());
                task.setOriginalKeptCount(qa.getOriginalKeptCount());
                task.setFailedPageCount(qa.getFailedPageCount());
                if (doc.getPageResults() != null && !doc.getPageResults().isEmpty()) {
                    List<PageResultSummary> finalized = new ArrayList<>(doc.getPageResults().size());
                    for (PageResultSummary pr : doc.getPageResults()) {
                        String finalStatus = switch (pr.getStatus()) {
                            case "TRANSLATED_PENDING" -> "TRANSLATED";
                            case "TRANSLATED_AFTER_RETRY_PENDING" -> "TRANSLATED_AFTER_RETRY";
                            default -> pr.getStatus();
                        };
                        finalized.add(PageResultSummary.builder()
                                .pageNumber(pr.getPageNumber())
                                .classification(pr.getClassification())
                                .status(finalStatus)
                                .reason(pr.getReason())
                                .sourceMethod(pr.getSourceMethod())
                                .retryCount(pr.getRetryCount())
                                .attempts(pr.getAttempts())
                                .build());
                    }
                    task.setPageResults(finalized);
                }
                task.setPreviewPairs(previews);
                task.setCompletedAt(Instant.now(utcClock));
                recomputeJobRollup(job);
            }
            persistJobState(job);
            emitSse(job);
            log.info("Completed translation taskId={} jobId={} target={} segments={} firstPageMs={} verifySamplePages={} warnings={}",
                    task.getTaskId(), job.getJobId(), targetLang, segments.size(), task.getFirstPageLatencyMs(),
                    doc.getVerificationSamplePages(), qa.getWarningCount());
            long totalJobWallMs = job.getCreatedAt() != null
                    ? Math.max(1L, System.currentTimeMillis() - job.getCreatedAt().toEpochMilli())
                    : 1L;
            TranslatePerfLogger.summary(
                    job.getOutputMode(),
                    job.getJobId(),
                    item.getFormat(),
                    item.getDetectedSourceLanguage() + "->" + targetLang,
                    totalJobWallMs,
                    null,
                    task.getFirstPageLatencyMs(),
                    job.getStageElapsedMs()
            );

            // Schedule advisory round-trip drift check strictly off the critical path
            if (properties.isRoundTripCheckEnabled() && taskExecutor != null) {
                final String detectedSrc = item.getDetectedSourceLanguage();
                taskExecutor.submit(() -> {
                    try {
                        Map<String, Double> driftScores = runRoundTripDriftSample(segments, allTranslated, detectedSrc, targetLang, qa);
                        if (!driftScores.isEmpty()) {
                            synchronized (job) {
                                List<PreviewPair> updated = buildPreviews(segments, allTranslated, task.isRtl(), driftScores);
                                task.setPreviewPairs(updated);
                                job.setVersion(job.getVersion() + 1);
                            }
                            persistJobState(job);
                        }
                    } catch (Exception ignored) {
                    }
                });
            }
        } catch (Exception ex) {
            throw new CompletionException(ex);
        }
    }

    private void recordFirstPageLatency(
            TranslationJob job,
            TargetTranslationTask task,
            int completedPages,
            long nowMs,
            long jobCreatedMs
    ) {
        if (completedPages >= 1 && task.getFirstPageLatencyMs() == null) {
            long firstMs = Math.max(1L, nowMs - jobCreatedMs);
            synchronized (job) {
                task.setFirstPageLatencyMs(firstMs);
                if (job.getFirstPageLatencyMs() == null) {
                    job.setFirstPageLatencyMs(firstMs);
                }
            }
        }
    }

    /**
     * Scans PDF page dimensions and image presence once at upload (also enforcing maxPages)
     * so real-time skeletons match each page's exact aspect ratio before translation finishes.
     * Never reads or logs document text.
     */
    private List<PageLayoutHint> scanPdfPageLayoutHints(Path pdfPath, int maxPages) throws IOException {
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdfPath.toFile())) {
            int pages = doc.getNumberOfPages();
            if (pages > maxPages) {
                throw new InvalidFileException(String.format(
                        "This PDF has %d pages. The maximum is %d pages.",
                        pages, maxPages));
            }
            List<PageLayoutHint> hints = new ArrayList<>(pages);
            for (int i = 0; i < pages; i++) {
                var page = doc.getPage(i);
                var box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                double w = box != null && box.getWidth() > 0 ? box.getWidth() : 595.0;
                double h = box != null && box.getHeight() > 0 ? box.getHeight() : 842.0;
                boolean hasImg = false;
                try {
                    var res = page.getResources();
                    if (res != null) {
                        for (var name : res.getXObjectNames()) {
                            if (res.getXObject(name) instanceof org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject) {
                                hasImg = true;
                                break;
                            }
                        }
                    }
                } catch (Exception ignored) {
                }
                List<PageBlockHint> blocks = new ArrayList<>();
                if (hasImg) {
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.08).w(0.84).h(0.32).image(true).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.46).w(0.62).h(0.04).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.54).w(0.80).h(0.03).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.60).w(0.76).h(0.03).image(false).build());
                } else {
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.09).w(0.55).h(0.045).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.18).w(0.84).h(0.03).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.24).w(0.78).h(0.03).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.30).w(0.82).h(0.03).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.40).w(0.72).h(0.03).image(false).build());
                    blocks.add(PageBlockHint.builder().x(0.08).y(0.46).w(0.80).h(0.03).image(false).build());
                }
                hints.add(PageLayoutHint.builder()
                        .pageNumber(i + 1)
                        .widthPt(Math.round(w * 10.0) / 10.0)
                        .heightPt(Math.round(h * 10.0) / 10.0)
                        .hasImage(hasImg)
                        .blocks(blocks)
                        .build());
            }
            return hints;
        }
    }

    private int computeUnitProgressPercent(TranslationJob job) {
        int tot = job.getTotalPages();
        if (tot <= 0) {
            return Math.max(2, job.getProgress());
        }
        double frac = (job.getPagesExtracted() + job.getPagesTranslated() + job.getPagesBuilt()) / (3.0 * tot);
        int pct = 2 + (int) Math.round(Math.min(1.0, Math.max(0.0, frac)) * 96.0);
        return Math.min(98, Math.max(2, pct));
    }

    private void cleanupPipelineFutures(TranslationJob job) {
        if (job == null || job.getFiles() == null) return;
        for (FileTranslationItem f : job.getFiles()) {
            pipelinedFileChunks.remove(f.getFileId());
            pipelinedMergedDocs.remove(f.getFileId());
        }
    }

    private boolean isJobSettled(TranslationJob job) {
        if (job == null) return true;
        if (job.getStatus() == TaskStatus.QUEUED || job.getStatus() == TaskStatus.PROCESSING) {
            return false;
        }
        if (job.getFiles() == null || job.getFiles().isEmpty()) {
            return true;
        }
        return job.getFiles().stream()
                .flatMap(f -> f.getTargets().stream())
                .noneMatch(t -> t.getStatus() == TaskStatus.QUEUED || t.getStatus() == TaskStatus.PROCESSING);
    }

    private void updateTaskProgress(TranslationJob job, TargetTranslationTask task, int pct, int completedSegments) {
        updateTaskProgress(job, task, pct, completedSegments, task.getCompletedPages(), task.getCompletedBatches(), task.getTotalBatches());
    }

    private void updateTaskProgress(
            TranslationJob job,
            TargetTranslationTask task,
            int pct,
            int completedSegments,
            int completedPages,
            int completedBatches,
            int totalBatches
    ) {
        synchronized (job) {
            task.setProgress(pct);
            task.setCompletedSegments(completedSegments);
            task.setCompletedPages(completedPages);
            task.setCompletedBatches(completedBatches);
            if (totalBatches > 0) {
                task.setTotalBatches(totalBatches);
            }
            recomputeJobRollup(job);
        }
        emitSse(job);
    }

    private int countPdfPagesFast(Path pdfPath) throws IOException {
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdfPath.toFile())) {
            return doc.getNumberOfPages();
        }
    }

    private void markTaskFailed(TranslationJob job, TargetTranslationTask task, String code, String message) {
        synchronized (job) {
            task.setStatus(TaskStatus.FAILED);
            task.setProgress(100);
            task.setErrorCode(code);
            task.setErrorMessage(message);
            task.setCompletedAt(Instant.now(utcClock));
            recomputeJobRollup(job);
        }
        persistJobState(job);
        emitSse(job);
        log.warn("Failed translation taskId={} jobId={} target={} code={}",
                task.getTaskId(), job.getJobId(), task.getTargetLanguage(), code);
    }

    private void recomputeJobRollup(TranslationJob job) {
        job.setVersion(job.getVersion() + 1);
        List<TargetTranslationTask> allTasks = job.getFiles().stream()
                .flatMap(f -> f.getTargets().stream())
                .toList();
        if (allTasks.isEmpty()) {
            Instant utcNow = Instant.now(utcClock);
            job.setStatus(TaskStatus.DONE);
            job.setProgress(100);
            job.setCompletedAt(utcNow);
            job.setExpiresAt(utcNow.plus(Duration.ofMinutes(properties.getJobTtlMinutes())));
            cleanupPipelineFutures(job);
            return;
        }

        boolean anyQueuedOrProcessing = allTasks.stream()
                .anyMatch(t -> t.getStatus() == TaskStatus.QUEUED || t.getStatus() == TaskStatus.PROCESSING);
        if (anyQueuedOrProcessing) {
            job.setStatus(TaskStatus.PROCESSING);
            job.setExpiresAt(null);
            if (job.getTotalPages() > 0 && (job.getPagesExtracted() > 0 || job.getPagesTranslated() > 0 || job.getPagesBuilt() > 0)) {
                job.setProgress(computeUnitProgressPercent(job));
            } else {
                int sumProgress = allTasks.stream().mapToInt(TargetTranslationTask::getProgress).sum();
                job.setProgress((int) Math.round(sumProgress / (double) allTasks.size()));
            }
            return;
        }

        boolean anyDone = allTasks.stream().anyMatch(t -> t.getStatus() == TaskStatus.DONE);
        boolean anyFailed = allTasks.stream().anyMatch(t -> t.getStatus() == TaskStatus.FAILED);
        Instant utcNow = Instant.now(utcClock);
        job.setCompletedAt(utcNow);
        job.setExpiresAt(utcNow.plus(Duration.ofMinutes(properties.getJobTtlMinutes())));
        job.setProgress(100);
        job.setCurrentStage("DONE");
        if (anyDone) {
            job.setStatus(TaskStatus.DONE);
            job.setStageMessage("Translation complete.");
        } else if (anyFailed) {
            job.setStatus(TaskStatus.FAILED);
            job.setStageMessage("Translation failed. Check warnings or retry.");
        }
        cleanupPipelineFutures(job);
    }

    private void recordStageDuration(TranslationJob job, String stage, long startMs) {
        long delta = Math.max(1L, System.currentTimeMillis() - startMs);
        synchronized (job) {
            if (job.getStageElapsedMs() == null) {
                job.setStageElapsedMs(new LinkedHashMap<>());
            }
            job.getStageElapsedMs().merge(stage, delta, Long::sum);
        }
    }

    private void persistJobState(TranslationJob job) {
        if (job == null || job.getDirectoryPath() == null) return;
        Path tmp = null;
        try {
            if (!Files.exists(job.getDirectoryPath())) return;
            Path stateFile = job.getDirectoryPath().resolve("job-state.json");
            tmp = Files.createTempFile(job.getDirectoryPath(), "job-state-", ".tmp");
            STATE_MAPPER.writeValue(tmp.toFile(), job);
            try {
                Files.move(tmp, stateFile,
                        java.nio.file.StandardCopyOption.ATOMIC_MOVE,
                        java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            } catch (java.nio.file.AtomicMoveNotSupportedException ignored) {
                Files.move(tmp, stateFile, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            tmp = null;
        } catch (Exception ex) {
            log.debug("Failed persisting job state for jobId={}: {}", job.getJobId(), ex.getMessage());
        } finally {
            if (tmp != null) {
                try { Files.deleteIfExists(tmp); } catch (Exception ignored) {}
            }
        }
    }

    private TranslateOptions copyOptionsWithSource(TranslateOptions orig, String resolvedSource) {
        return TranslateOptions.builder()
                .sourceLanguage(resolvedSource != null && !resolvedSource.isBlank() ? resolvedSource : orig.getSourceLanguage())
                .targetLanguages(orig.getTargetLanguages())
                .tone(orig.getTone())
                .outputMode(orig.getOutputMode())
                .textExportFormat(orig.getTextExportFormat())
                .preserveFormatting(orig.isPreserveFormatting())
                .translateHeadersFooters(orig.isTranslateHeadersFooters())
                .translateSpeakerNotes(orig.isTranslateSpeakerNotes())
                .translateChartText(orig.isTranslateChartText())
                .translateSheetNames(orig.isTranslateSheetNames())
                .translateAttributes(orig.isTranslateAttributes())
                .translateColumns(orig.getTranslateColumns())
                .bilingualOutput(orig.isBilingualOutput())
                .userApprovedCloudOcr(orig.isUserApprovedCloudOcr())
                .glossary(orig.getGlossary())
                .build();
    }

    private boolean isUntranslatedWhenScriptDiffers(String src, String tgt, String srcLang, String tgtLang) {
        if (src == null || src.isBlank()) return false;
        if (tgt == null || tgt.isBlank()) return true;
        String cleanSrc = srcLang == null ? "" : srcLang.replaceFirst("^auto:", "").trim().toLowerCase(Locale.ROOT);
        String cleanTgt = tgtLang == null ? "" : tgtLang.trim().toLowerCase(Locale.ROOT);
        if (cleanSrc.isEmpty() || cleanTgt.isEmpty() || cleanSrc.equals(cleanTgt)) return false;
        long srcLetters = src.codePoints().filter(Character::isLetter).count();
        if (srcLetters < 6) return false;
        return src.trim().equals(tgt.trim());
    }

    private String runAutomaticFallbackTranslation(
            SegmentUnit srcSeg,
            String initialOut,
            String docContext,
            Map<String, String> rollingEntities,
            String sourceLang,
            String targetLang,
            TranslateTone tone,
            Map<String, String> jobGlossary
    ) {
        String text = srcSeg.getText() == null ? "" : srcSeg.getText().trim();
        if (text.isEmpty()) return initialOut;
        try {
            // Fallback 1: Split safely at sentence boundaries and re-translate piece by piece
            String[] sentences = text.split("(?<=[.!?।۔])\\s+");
            if (sentences.length > 1) {
                List<SegmentUnit> parts = new ArrayList<>();
                for (int k = 0; k < sentences.length; k++) {
                    parts.add(SegmentUnit.builder()
                            .id(srcSeg.getId() + "-fb-" + k)
                            .index(k)
                            .pageNumber(srcSeg.getPageNumber())
                            .text(sentences[k])
                            .detectedLanguage(srcSeg.getDetectedLanguage())
                            .languageConfidence(srcSeg.getLanguageConfidence())
                            .build());
                }
                List<String> partOut = translationEngine.translateBatch(parts, docContext, rollingEntities, sourceLang, targetLang, tone, jobGlossary);
                String joined = String.join(" ", partOut).trim();
                if (!joined.isEmpty() && !joined.equals(text)) {
                    return joined;
                }
            }
            // Fallback 2: Retry with glossary/masking relaxed for failing token type
            List<String> relaxedOut = translationEngine.translateBatch(
                    List.of(srcSeg), docContext, rollingEntities, sourceLang, targetLang, tone, Map.of()
            );
            if (!relaxedOut.isEmpty() && relaxedOut.get(0) != null && !relaxedOut.get(0).isBlank()) {
                return relaxedOut.get(0).trim();
            }
        } catch (Exception ignored) {
            // Fallback 3: Keep initial translation safely without blocking the job
        }
        return initialOut;
    }

    /**
     * Produces a compact progress snapshot without heavy previewPairs / pageResults arrays
     * so SSE deltas and polling stay tiny during active translation jobs.
     */
    private TranslationJob toProgressSnapshot(TranslationJob job, boolean stripPageResults) {
        if (job == null) return null;
        synchronized (job) {
            List<FileTranslationItem> lightFiles = new ArrayList<>();
            if (job.getFiles() != null) {
                for (FileTranslationItem f : job.getFiles()) {
                    List<TargetTranslationTask> lightTargets = new ArrayList<>();
                    if (f.getTargets() != null) {
                        for (TargetTranslationTask t : f.getTargets()) {
                            lightTargets.add(TargetTranslationTask.builder()
                                    .taskId(t.getTaskId())
                                    .targetLanguage(t.getTargetLanguage())
                                    .targetLanguageName(t.getTargetLanguageName())
                                    .rtl(t.isRtl())
                                    .status(t.getStatus())
                                    .progress(t.getProgress())
                                    .completedSegments(t.getCompletedSegments())
                                    .totalSegments(t.getTotalSegments())
                                    .completedPages(t.getCompletedPages())
                                    .totalPages(t.getTotalPages())
                                    .completedBatches(t.getCompletedBatches())
                                    .totalBatches(t.getTotalBatches())
                                    .errorCode(t.getErrorCode())
                                    .errorMessage(t.getErrorMessage())
                                    .outputFileName(t.getOutputFileName())
                                    .outputSizeBytes(t.getOutputSizeBytes())
                                    .downloadUrl(t.getDownloadUrl())
                                    .outputMode(t.getOutputMode())
                                    .textExportFormat(t.getTextExportFormat())
                                    .layoutFidelityMode(t.getLayoutFidelityMode())
                                    .layoutWarning(t.getLayoutWarning())
                                    .structuralIntegrity(t.getStructuralIntegrity())
                                    .qaReport(stripPageResults ? null : t.getQaReport())
                                    .partialOutput(t.isPartialOutput())
                                    .translatedPageCount(t.getTranslatedPageCount())
                                    .translatedAfterRetryCount(t.getTranslatedAfterRetryCount())
                                    .originalKeptCount(t.getOriginalKeptCount())
                                    .failedPageCount(t.getFailedPageCount())
                                    .pageResults(stripPageResults ? List.of() : t.getPageResults())
                                    .firstPageLatencyMs(t.getFirstPageLatencyMs())
                                    .lastCompletedPageNumber(t.getLastCompletedPageNumber())
                                    .lastCompletedPagePairs(t.getLastCompletedPagePairs() != null ? new ArrayList<>(t.getLastCompletedPagePairs()) : List.of())
                                    .previewPairs(List.of())
                                    .startedAt(t.getStartedAt())
                                    .completedAt(t.getCompletedAt())
                                    .build());
                        }
                    }
                    lightFiles.add(FileTranslationItem.builder()
                            .fileId(f.getFileId())
                            .originalFileName(f.getOriginalFileName())
                            .sanitizedFileName(f.getSanitizedFileName())
                            .format(f.getFormat())
                            .fileSizeBytes(f.getFileSizeBytes())
                            .pageCount(f.getPageCount())
                            .charCount(f.getCharCount())
                            .segmentCount(f.getSegmentCount())
                            .detectedSourceLanguage(f.getDetectedSourceLanguage())
                            .detectionConfidence(f.getDetectionConfidence())
                            .mixedLanguage(f.isMixedLanguage())
                            .hasScannedPages(f.isHasScannedPages())
                            .unreliableBlockCount(f.getUnreliableBlockCount())
                            .pageLayoutHints(f.getPageLayoutHints() != null ? new ArrayList<>(f.getPageLayoutHints()) : List.of())
                            .targets(lightTargets)
                            .build());
                }
            }
            return TranslationJob.builder()
                    .jobId(job.getJobId())
                    .version(job.getVersion())
                    .status(job.getStatus())
                    .progress(job.getProgress())
                    .currentStage(job.getCurrentStage())
                    .stageMessage(job.getStageMessage())
                    .currentPage(job.getCurrentPage())
                    .totalPages(job.getTotalPages())
                    .pagesExtracted(job.getPagesExtracted())
                    .pagesTranslated(job.getPagesTranslated())
                    .pagesBuilt(job.getPagesBuilt())
                    .firstPageLatencyMs(job.getFirstPageLatencyMs())
                    .stageElapsedMs(job.getStageElapsedMs() != null ? new LinkedHashMap<>(job.getStageElapsedMs()) : new LinkedHashMap<>())
                    .options(job.getOptions())
                    .outputMode(job.getOutputMode())
                    .textExportFormat(job.getTextExportFormat())
                    .files(lightFiles)
                    .zipDownloadUrl(job.getZipDownloadUrl())
                    .retentionMinutes(job.getRetentionMinutes())
                    .createdAt(job.getCreatedAt())
                    .expiresAt(job.getExpiresAt())
                    .completedAt(job.getCompletedAt())
                    .build();
        }
    }

    private TranslationJob tryReloadPersistedJob(String jobId) {
        if (jobId == null || !jobId.matches("tr-[a-zA-Z0-9-]+")) {
            return null;
        }
        Path jobDir = properties.resolveTempDirectory().resolve(jobId);
        Path stateFile = jobDir.resolve("job-state.json");
        if (!Files.isRegularFile(stateFile)) {
            return null;
        }
        try {
            TranslationJob job = STATE_MAPPER.readValue(stateFile.toFile(), TranslationJob.class);
            Instant utcNow = Instant.now(utcClock);
            if (isJobSettled(job) && job.getExpiresAt() != null && utcNow.isAfter(job.getExpiresAt())) {
                deleteDirectoryQuietly(jobDir);
                return null;
            }
            job.setDirectoryPath(jobDir);
            job.setZipPath(jobDir.resolve("translated-bundle-" + jobId + ".zip"));
            if (job.getFiles() != null) {
                for (FileTranslationItem f : job.getFiles()) {
                    f.setSourcePath(jobDir.resolve("in-" + f.getFileId() + "-" + f.getSanitizedFileName()));
                    if (f.getTargets() != null) {
                        for (TargetTranslationTask t : f.getTargets()) {
                            t.setOutputPath(jobDir.resolve("out-" + t.getTaskId() + "-" + t.getOutputFileName()));
                        }
                    }
                }
            }
            return job;
        } catch (Exception ex) {
            log.warn("Unable to reload persisted job {}: {}", jobId, ex.getMessage());
            return null;
        }
    }

    private List<PreviewPair> buildPreviews(List<SegmentUnit> src, List<String> tgt, boolean rtl, Map<String, Double> driftScores) {
        int limit = Math.min(src.size(), MAX_PREVIEW_PAIRS);
        List<PreviewPair> pairs = new ArrayList<>(limit);
        for (int i = 0; i < limit; i++) {
            SegmentUnit s = src.get(i);
            String t = i < tgt.size() ? tgt.get(i) : "";
            double rtScore = driftScores != null ? driftScores.getOrDefault(s.getId(), 1.0) : 1.0;
            boolean drifted = driftScores != null && driftScores.containsKey(s.getId()) && rtScore < 0.20;
            pairs.add(buildSinglePreviewPair(s, t, rtl, rtScore, drifted));
        }
        return pairs;
    }

    private PreviewPair buildSinglePreviewPair(SegmentUnit s, String t, boolean rtl, double rtScore, boolean drifted) {
        return PreviewPair.builder()
                .segmentId(s.getId())
                .index(s.getIndex())
                .nodeAddress(s.getNodeAddress())
                .nodeKind(s.getNodeKind())
                .sourceText(s.getText())
                .translatedText(t)
                .detectedSourceLanguage(s.getDetectedLanguage())
                .sourceConfidence(s.getLanguageConfidence())
                .sourceMethod(s.getSourceMethod())
                .script(s.getScript())
                .extractionConfidence(s.getExtractionConfidence())
                .validationPassed(s.isValidationPassed())
                .validationIssues(s.getValidationIssues() != null ? new ArrayList<>(s.getValidationIssues()) : List.of())
                .blocked(s.isBlocked())
                .overflowFlagged(s.isOverflowFlagged())
                .roundTripDrift(drifted)
                .roundTripScore(rtScore)
                .locationHint(s.getLocationHint())
                .rtl(rtl)
                .build();
    }

    private void exportTextOnly(
            Path outputPath,
            List<SegmentUnit> segments,
            List<String> translatedSegments,
            String textFmt,
            boolean bilingual
    ) throws IOException {
        boolean markdown = "md".equalsIgnoreCase(textFmt);
        StringBuilder sb = new StringBuilder();
        int lastPage = -1;
        for (int i = 0; i < segments.size(); i++) {
            SegmentUnit seg = segments.get(i);
            String tgt = i < translatedSegments.size() ? translatedSegments.get(i) : "";
            if (markdown && seg.getPageNumber() > 0 && seg.getPageNumber() != lastPage) {
                lastPage = seg.getPageNumber();
                if (!sb.isEmpty()) sb.append("\n");
                sb.append("## Page ").append(lastPage).append("\n\n");
            }
            if (bilingual && seg.getText() != null && !seg.getText().isBlank()) {
                if (markdown) {
                    sb.append("> ").append(seg.getText().trim()).append("\n\n");
                } else {
                    sb.append(seg.getText().trim()).append("\n");
                }
            }
            sb.append(tgt != null ? tgt.trim() : "").append("\n\n");
        }
        Files.writeString(outputPath, sb.toString().trim() + "\n", java.nio.charset.StandardCharsets.UTF_8);
    }

    private void renumberExtractedSegments(List<SegmentUnit> segments, int startIndex) {
        if (segments == null || segments.isEmpty()) return;
        Map<String, String> oldToNew = new HashMap<>(segments.size() * 2);
        int idx = Math.max(0, startIndex);
        for (SegmentUnit s : segments) {
            String oldId = s.getId();
            String newId = "seg-" + idx;
            if (oldId != null && !oldId.isBlank()) {
                oldToNew.put(oldId, newId);
            }
            s.setId(newId);
            s.setIndex(idx);
            idx++;
        }
        for (SegmentUnit s : segments) {
            String addr = s.getNodeAddress();
            if (addr == null || addr.isBlank()) continue;
            // Rewrite ;block=<oldId> and ;partOf=<oldId> references to match globally unique IDs
            String updated = addr.replaceAll(";block=([^;]+)", ";block=" + s.getId());
            int pIdx = updated.indexOf(";partOf=");
            if (pIdx >= 0) {
                int semi = updated.indexOf(';', pIdx + 8);
                String oldParent = semi >= 0 ? updated.substring(pIdx + 8, semi) : updated.substring(pIdx + 8);
                String newParent = oldToNew.get(oldParent);
                if (newParent != null) {
                    updated = updated.substring(0, pIdx + 8) + newParent + (semi >= 0 ? updated.substring(semi) : "");
                }
            }
            s.setNodeAddress(updated);
        }
    }

    private static int maxBatchPage(List<SegmentUnit> batch) {
        int m = 0;
        for (SegmentUnit s : batch) {
            if (s.getPageNumber() > m) m = s.getPageNumber();
        }
        return m;
    }

    private Map<String, Double> runRoundTripDriftSample(
            List<SegmentUnit> segments,
            List<String> translatedSegments,
            String srcLang,
            String tgtLang,
            QaReport qa
    ) {
        Map<String, Double> scores = new LinkedHashMap<>();
        if (!properties.isRoundTripCheckEnabled() || srcLang == null || srcLang.equals(tgtLang) || segments.isEmpty()) {
            return scores;
        }
        try {
            List<SegmentUnit> sampleSegs = new ArrayList<>();
            List<String> originalSrcTexts = new ArrayList<>();
            for (int i = 0; i < segments.size() && sampleSegs.size() < 3; i++) {
                SegmentUnit s = segments.get(i);
                String t = i < translatedSegments.size() ? translatedSegments.get(i) : "";
                if (!s.isBlocked() && s.isValidationPassed() && s.getText() != null && s.getText().length() >= 18 && t != null && !t.isBlank()) {
                    sampleSegs.add(SegmentUnit.builder().id(s.getId()).index(s.getIndex()).text(t).detectedLanguage(tgtLang).build());
                    originalSrcTexts.add(s.getText());
                }
            }
            if (sampleSegs.isEmpty()) return scores;

            List<String> backTranslated = translationEngine.translateBatch(
                    sampleSegs, "", new LinkedHashMap<>(), tgtLang, srcLang, TranslateTone.NEUTRAL, Map.of()
            );
            for (int i = 0; i < sampleSegs.size() && i < backTranslated.size(); i++) {
                SegmentUnit seg = sampleSegs.get(i);
                String orig = originalSrcTexts.get(i);
                String back = backTranslated.get(i) == null ? "" : backTranslated.get(i);
                double sim = computeCharacterBigramSimilarity(orig, back);
                scores.put(seg.getId(), Math.round(sim * 1000.0) / 1000.0);
                if (sim < 0.20) {
                    qa.setDriftCount(qa.getDriftCount() + 1);
                    qa.getWarnings().add(QaWarning.builder()
                            .warningId("qa-drift-" + seg.getId())
                            .severity(QaSeverity.WARNING)
                            .category(QaCategory.ROUND_TRIP_DRIFT)
                            .segmentId(seg.getId())
                            .locationHint("Round-trip check")
                            .message(String.format("Round-trip check indicates possible meaning drift (similarity %.0f%%). Please review translated phrasing.", sim * 100.0))
                            .sourceSnippet(orig.length() > 120 ? orig.substring(0, 117) + "..." : orig)
                            .targetSnippet(back.length() > 120 ? back.substring(0, 117) + "..." : back)
                            .build());
                    qa.setWarningCount(qa.getWarnings().size());
                }
            }
        } catch (Exception ex) {
            // Round-trip check is advisory only — never fail the job
            log.debug("Round-trip check skipped: {}", ex.getMessage());
        }
        return scores;
    }

    private double computeCharacterBigramSimilarity(String a, String b) {
        String ca = java.text.Normalizer.normalize(a == null ? "" : a.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim(), java.text.Normalizer.Form.NFC);
        String cb = java.text.Normalizer.normalize(b == null ? "" : b.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim(), java.text.Normalizer.Form.NFC);
        if (ca.isEmpty() || cb.isEmpty()) return 0.0;
        if (ca.equals(cb)) return 1.0;
        if (ca.length() < 2 || cb.length() < 2) {
            return cb.contains(ca) || ca.contains(cb) ? 0.5 : 0.0;
        }
        Set<String> setA = new HashSet<>();
        for (int i = 0; i < ca.length() - 1; i++) setA.add(ca.substring(i, i + 2));
        Set<String> setB = new HashSet<>();
        for (int i = 0; i < cb.length() - 1; i++) setB.add(cb.substring(i, i + 2));
        int intersection = 0;
        for (String bg : setA) {
            if (setB.contains(bg)) intersection++;
        }
        return (2.0 * intersection) / (setA.size() + setB.size());
    }

    private List<BlockValidationSummary> buildBlockValidations(List<SegmentUnit> segments) {
        if (segments == null || segments.isEmpty()) return List.of();
        int limit = Math.min(segments.size(), MAX_PREVIEW_PAIRS);
        List<BlockValidationSummary> out = new ArrayList<>(limit);
        for (int i = 0; i < limit; i++) {
            SegmentUnit s = segments.get(i);
            String txt = s.getText() == null ? "" : s.getText().replaceAll("\\s+", " ").trim();
            out.add(BlockValidationSummary.builder()
                    .segmentId(s.getId())
                    .pageNumber(s.getPageNumber())
                    .sourceMethod(s.getSourceMethod())
                    .script(s.getScript())
                    .confidence(s.getExtractionConfidence())
                    .valid(s.isValidationPassed())
                    .issues(s.getValidationIssues() != null ? s.getValidationIssues() : List.of())
                    .snippet(txt.length() > 110 ? txt.substring(0, 107) + "..." : txt)
                    .build());
        }
        return out;
    }

    private String resolveFidelityMode(TranslateFormat format, OutputMode mode) {
        if (mode == OutputMode.TEXT_ONLY) return "TEXT_ONLY";
        return format.getModeBFidelityTier();
    }

    private String resolveLayoutWarning(TranslateFormat format, OutputMode mode) {
        return null;
    }

    private void packageCompletedZip(TranslationJob job, Path zipPath) throws IOException {
        Set<String> used = new HashSet<>();
        try (ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(zipPath)))) {
            for (FileTranslationItem item : job.getFiles()) {
                for (TargetTranslationTask task : item.getTargets()) {
                    if (task.getStatus() == TaskStatus.DONE && task.getOutputPath() != null && Files.exists(task.getOutputPath())) {
                        String name = task.getOutputFileName();
                        String candidate = name;
                        int n = 2;
                        while (used.contains(candidate.toLowerCase(Locale.ROOT))) {
                            int dot = name.lastIndexOf('.');
                            candidate = dot > 0 ? name.substring(0, dot) + " (" + (n++) + ")" + name.substring(dot) : name + " (" + (n++) + ")";
                        }
                        used.add(candidate.toLowerCase(Locale.ROOT));
                        zos.putNextEntry(new ZipEntry(candidate));
                        try (InputStream is = Files.newInputStream(task.getOutputPath())) {
                            is.transferTo(zos);
                        }
                        zos.closeEntry();
                    }
                }
            }
        }
    }

    private String buildPreviewExcerpt(List<SegmentUnit> segments) {
        if (segments == null || segments.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (SegmentUnit seg : segments) {
            if (seg.getText() == null || seg.getText().isBlank()) continue;
            if (!sb.isEmpty()) sb.append("\n\n");
            sb.append(seg.getText().trim());
            if (sb.length() >= 700) break;
        }
        String res = sb.toString();
        return res.length() > 750 ? res.substring(0, 747) + "..." : res;
    }

    private List<String> sanitizeTargets(List<String> raw) {
        if (raw == null) return List.of();
        LinkedHashSet<String> clean = new LinkedHashSet<>();
        for (String r : raw) {
            SupportedLanguages.find(r).ifPresent(info -> clean.add(info.code()));
        }
        return new ArrayList<>(clean);
    }

    private String buildOutputFileName(String sanitizedOriginal, String targetLang, TranslateFormat fmt, TranslateOptions opts) {
        int dot = sanitizedOriginal.lastIndexOf('.');
        String base = dot > 0 ? sanitizedOriginal.substring(0, dot) : sanitizedOriginal;
        String langTag = normalizeLanguageTagForFileName(targetLang);
        String suffix = opts.isBilingualOutput() ? ("_" + langTag + "_bilingual") : ("_" + langTag);
        String ext = opts.getOutputMode() == OutputMode.TEXT_ONLY
                ? ("md".equalsIgnoreCase(opts.getTextExportFormat()) ? "md" : "txt")
                : fmt.getExtension();
        return base + suffix + "." + ext;
    }

    private String normalizeLanguageTagForFileName(String code) {
        return SupportedLanguages.filenameTag(code);
    }

    private String extractErrorCode(String msg) {
        if (msg == null) return "TRANSLATION_FAILED";
        if (msg.contains("STRUCTURAL_INTEGRITY_FAILED")) return "STRUCTURAL_INTEGRITY_FAILED";
        if (msg.contains("NLLB_LICENSE_BLOCKED")) return "NLLB_LICENSE_BLOCKED";
        if (msg.contains("NLLB_MODEL_MISSING")) return "NLLB_MODEL_MISSING";
        if (msg.contains("TRANSLATION_ENGINE_UNAVAILABLE")) return "TRANSLATION_ENGINE_UNAVAILABLE";
        if (msg.contains("TRANSLATION_PROVIDER_FAILED")) return "TRANSLATION_PROVIDER_FAILED";
        if (msg.contains("TRANSLATION_PARSE_FAILED")) return "TRANSLATION_PARSE_FAILED";
        if (msg.contains("TIMEOUT")) return "TIMEOUT";
        return "TRANSLATION_FAILED";
    }

    private String sanitizeErrorMessage(String msg) {
        if (msg == null || msg.isBlank()) return "Translation failed for this language.";
        int colon = msg.indexOf(':');
        if (colon > 0 && colon < 40 && msg.substring(0, colon).matches("[A-Z0-9_]+")) {
            return msg.substring(colon + 1).trim();
        }
        return msg.length() > 220 ? msg.substring(0, 217) + "..." : msg;
    }

    private void emitSse(TranslationJob job) {
        List<SseEmitter> list = sseEmitters.get(job.getJobId());
        if (list == null || list.isEmpty()) return;
        boolean settled = isJobSettled(job);
        // Never emit heavy previewPairs over SSE — client fetches /preview once on DONE or Text view
        TranslationJob delta = toProgressSnapshot(job, !settled);
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event()
                        .id(String.valueOf(job.getVersion()))
                        .name("job")
                        .data(delta));
                if (settled) {
                    emitter.complete();
                }
            } catch (Exception e) {
                removeEmitter(job.getJobId(), emitter);
            }
        }
    }

    private void removeEmitter(String jobId, SseEmitter emitter) {
        List<SseEmitter> list = sseEmitters.get(jobId);
        if (list != null) {
            list.remove(emitter);
        }
    }

    private void closeEmitters(String jobId) {
        List<SseEmitter> list = sseEmitters.remove(jobId);
        if (list != null) {
            for (SseEmitter emitter : list) {
                try { emitter.complete(); } catch (Exception ignored) {}
            }
        }
    }

    private String computeSha256(Path path) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[8192];
        try (InputStream is = Files.newInputStream(path)) {
            int n;
            while ((n = is.read(buf)) > 0) {
                md.update(buf, 0, n);
            }
        }
        return HexFormat.of().formatHex(md.digest());
    }

    private void deleteJobFilesQuietly(TranslationJob job) {
        if (job != null && job.getDirectoryPath() != null) {
            deleteDirectoryQuietly(job.getDirectoryPath());
        }
    }

    private void deleteDirectoryQuietly(Path dir) {
        if (dir == null || !Files.exists(dir)) return;
        try (var walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try { Files.deleteIfExists(p); } catch (Exception ignored) {}
            });
        } catch (Exception ignored) {}
    }
}
