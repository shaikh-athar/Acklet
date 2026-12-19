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
    private static final int ETA_WINDOW_PAGES = 12;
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
                if (format == TranslateFormat.PDF) {
                    fastPages = countPdfPagesFast(sourcePath);
                    if (fastPages > properties.getMaxPages()) {
                        throw new InvalidFileException(String.format(
                                "This PDF has %d pages. The maximum is %d pages.",
                                fastPages, properties.getMaxPages()));
                    }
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

        List<ExtractedDocument> completedChunks = new ArrayList<>(ranges.size());
        try {
            boolean dispatchedConsumers = false;
            for (int c = 0; c < ranges.size(); c++) {
                if (Thread.currentThread().isInterrupted()) {
                    throw new InterruptedException("Extraction cancelled");
                }
                int[] r = ranges.get(c);
                long chunkStart = System.currentTimeMillis();
                ExtractedDocument chunkDoc = pdfHandler.extractPageRange(item.getSourcePath(), safeOptions, r[0], r[1]);
                long chunkMs = Math.max(1L, System.currentTimeMillis() - chunkStart);
                completedChunks.add(chunkDoc);

                synchronized (job) {
                    job.getStageElapsedMs().merge(chunkDoc.isOcrUsed() ? "OCR" : "QUALITY_GATE", chunkMs, Long::sum);
                    job.setPagesExtracted(r[1]);
                    job.setTotalPages(Math.max(job.getTotalPages(), totalPages));
                }

                if (c == 0) {
                    long detStart = System.currentTimeMillis();
                    var detection = detectionService.analyzeSampleSegments(
                            chunkDoc.getSegments(), properties.getDefaultAccuracyThreshold());
                    detectionService.analyzeSegments(chunkDoc.getSegments());
                    recordStageDuration(job, "DETECTION", detStart);

                    String effectiveSource = (safeOptions.getSourceLanguage() != null
                            && !safeOptions.getSourceLanguage().isBlank()
                            && !"auto".equalsIgnoreCase(safeOptions.getSourceLanguage()))
                            ? safeOptions.getSourceLanguage().toLowerCase(Locale.ROOT)
                            : detection.primaryLanguage();

                    synchronized (job) {
                        item.setDetectedSourceLanguage(effectiveSource);
                        item.setDetectionConfidence(detection.confidence());
                        item.setMixedLanguage(detection.mixedLanguageDocument());
                        item.setHasScannedPages(chunkDoc.isHasScannedPages());
                        item.setUnreliableBlockCount(chunkDoc.getUnreliableBlockCount());
                        for (TargetTranslationTask task : item.getTargets()) {
                            task.setTotalPages(totalPages);
                        }
                        job.setCurrentStage("TRANSLATION");
                        job.setCurrentPage(1);
                        job.setStageMessage(String.format("Reading page %d of %d...", r[1], totalPages));
                        job.setProgress(computeUnitProgressPercent(job));
                        job.setVersion(job.getVersion() + 1);
                    }
                    futures.get(0).complete(chunkDoc);
                    persistJobState(job);
                    emitSse(job);
                    // Start translating chunk 0 immediately while chunks 1..K continue extracting
                    dispatchPendingTasks(job);
                    dispatchedConsumers = true;
                } else {
                    futures.get(c).complete(chunkDoc);
                    synchronized (job) {
                        if (chunkDoc.isHasScannedPages()) {
                            item.setHasScannedPages(true);
                        }
                        item.setUnreliableBlockCount(item.getUnreliableBlockCount() + chunkDoc.getUnreliableBlockCount());
                        job.setProgress(computeUnitProgressPercent(job));
                        job.setVersion(job.getVersion() + 1);
                    }
                    persistJobState(job);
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
                for (SegmentUnit s : chunk.getSegments()) {
                    s.setIndex(allSegs.size());
                    allSegs.add(s);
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
            if (lastSeenVer == null || job.getVersion() > lastSeenVer || settled) {
                emitter.send(SseEmitter.event()
                        .id(String.valueOf(job.getVersion()))
                        .name("job")
                        .data(job));
            }
            if (settled) {
                emitter.complete();
            }
        } catch (IOException e) {
            removeEmitter(jobId, emitter);
        }
        return emitter;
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
            int maxSegsPerBatch = "nllb_ct2".equals(translationEngine.getActiveProviderName())
                    ? Math.max(16, properties.getNllb().getBatchSize())
                    : BATCH_MAX_SEGMENTS;
            int maxCharsPerBatch = "nllb_ct2".equals(translationEngine.getActiveProviderName())
                    ? 24_000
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
            Map<String, String> rollingEntities = new LinkedHashMap<>();
            Deque<long[]> recentPageWindow = new ArrayDeque<>();
            long jobCreatedMs = job.getCreatedAt() != null ? job.getCreatedAt().toEpochMilli() : System.currentTimeMillis();
            long translationStageStart = System.currentTimeMillis();
            AtomicInteger totalSegsSoFar = new AtomicInteger(0);
            AtomicInteger translatedSegsSoFar = new AtomicInteger(0);
            AtomicInteger completedBatches = new AtomicInteger(0);
            String docContext = null;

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

                List<SegmentUnit> chunkSegs = chunkDoc.getSegments();
                List<String> chunkOut = new ArrayList<>(Collections.nCopies(chunkSegs.size(), ""));
                List<SegmentUnit> translatable = new ArrayList<>();
                List<Integer> translatableIndices = new ArrayList<>();
                for (int idx = 0; idx < chunkSegs.size(); idx++) {
                    SegmentUnit seg = chunkSegs.get(idx);
                    if (!seg.isValidationPassed() && !opts.isAcceptRiskyBlocks()) {
                        seg.setBlocked(true);
                        chunkOut.set(idx, seg.getText() == null ? "" : seg.getText());
                    } else {
                        seg.setBlocked(false);
                        translatable.add(seg);
                        translatableIndices.add(idx);
                    }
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
                            batch, docContext, rollingEntities, sourceLang, targetLang, tone, opts.getGlossary()
                    );
                    int maxBatchPage = 0;
                    for (int b = 0; b < batchIndices.size(); b++) {
                        String outTxt = b < batchOut.size() ? batchOut.get(b) : "";
                        chunkOut.set(batchIndices.get(b), outTxt);
                        maxBatchPage = Math.max(maxBatchPage, batch.get(b).getPageNumber());
                    }
                    int trNow = translatedSegsSoFar.addAndGet(batch.size());
                    int batchesNow = completedBatches.incrementAndGet();
                    int compPages = maxBatchPage > 0
                            ? Math.min(totalPages, maxBatchPage)
                            : Math.min(totalPages, Math.max(1, (int) Math.round((trNow * (double) totalPages) / Math.max(1, totalSegsSoFar.get()))));

                    long nowMs = System.currentTimeMillis();
                    recordPageFinishAndEstimate(job, task, compPages, totalPages, nowMs, jobCreatedMs, recentPageWindow);

                    // Persist partial previews incrementally so refresh keeps progress
                    for (int b = 0; b < batchIndices.size() && rollingPreviews.size() < MAX_PREVIEW_PAIRS; b++) {
                        SegmentUnit srcSeg = batch.get(b);
                        String tgtTxt = chunkOut.get(batchIndices.get(b));
                        rollingPreviews.add(buildSinglePreviewPair(srcSeg, tgtTxt, task.isRtl(), 1.0, false));
                    }

                    int estBatches = Math.max(batchesNow, (int) Math.ceil(totalSegsSoFar.get() / (double) maxSegsPerBatch));
                    int unitPct;
                    synchronized (job) {
                        job.setCurrentStage("TRANSLATION");
                        job.setCurrentPage(compPages);
                        job.setPagesTranslated(Math.max(job.getPagesTranslated(), compPages));
                        job.setTotalPages(Math.max(job.getTotalPages(), totalPages));
                        job.setStageMessage(String.format("Translating page %d of %d...", Math.max(1, compPages), totalPages));
                        task.setPreviewPairs(new ArrayList<>(rollingPreviews));
                        unitPct = computeUnitProgressPercent(job);
                    }
                    updateTaskProgress(job, task, unitPct, trNow, compPages, batchesNow, estBatches);
                    persistJobState(job);
                }

                for (int idx = 0; idx < chunkSegs.size(); idx++) {
                    allSegments.add(chunkSegs.get(idx));
                    allTranslated.add(chunkOut.get(idx));
                }
            }
            recordStageDuration(job, "TRANSLATION", translationStageStart);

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
                job.setEtaMinSeconds(null);
                job.setEtaMaxSeconds(null);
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
                integrity = verifier.verify(item.getSourcePath(), task.getOutputPath(), format, doc, allTranslated, opts);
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

            // Step 6: QA validation + non-blocking round-trip sample check
            long qaStart = System.currentTimeMillis();
            synchronized (job) {
                job.setCurrentStage("VERIFICATION");
                job.setStageMessage(String.format("Checking translation quality, page %d of %d...", totalPages, totalPages));
            }
            QaReport qa = qaValidator.validate(doc, allTranslated, opts.getGlossary());
            Map<String, Double> driftScores = runRoundTripDriftSample(segments, allTranslated, item.getDetectedSourceLanguage(), targetLang, qa);
            List<PreviewPair> previews = buildPreviews(segments, allTranslated, task.isRtl(), driftScores);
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
        } catch (Exception ex) {
            throw new CompletionException(ex);
        }
    }

    private void recordPageFinishAndEstimate(
            TranslationJob job,
            TargetTranslationTask task,
            int completedPages,
            int totalPages,
            long nowMs,
            long jobCreatedMs,
            Deque<long[]> recentWindow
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

        if (recentWindow.isEmpty() || completedPages > recentWindow.peekLast()[0]) {
            recentWindow.addLast(new long[]{completedPages, nowMs});
            while (recentWindow.size() > ETA_WINDOW_PAGES) {
                recentWindow.removeFirst();
            }
        }

        int minSamplePages = Math.min(6, Math.max(2, totalPages));
        double measuredPpm = 0.0;
        Integer etaMin = null;
        Integer etaMax = null;
        if (completedPages >= minSamplePages && completedPages < totalPages && recentWindow.size() >= 2) {
            long[] first = recentWindow.peekFirst();
            long[] last = recentWindow.peekLast();
            long dPages = last[0] - first[0];
            long dMs = Math.max(250L, last[1] - first[1]);
            if (dPages > 0) {
                double ppm = (dPages / (dMs / 60_000.0));
                measuredPpm = Math.round(ppm * 10.0) / 10.0;
                double secPerPage = (dMs / 1000.0) / dPages;
                double estRemSec = Math.max(1.0, secPerPage * (totalPages - completedPages));
                etaMin = Math.max(1, (int) Math.floor(estRemSec * 0.85));
                etaMax = Math.max(etaMin + 1, (int) Math.ceil(estRemSec * 1.20));
            }
        }
        synchronized (job) {
            if (measuredPpm > 0) {
                job.setMeasuredPagesPerMin(measuredPpm);
            }
            job.setEtaMinSeconds(etaMin);
            job.setEtaMaxSeconds(etaMax);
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
        job.setEtaMinSeconds(null);
        job.setEtaMaxSeconds(null);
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
        try {
            if (!Files.exists(job.getDirectoryPath())) return;
            Path stateFile = job.getDirectoryPath().resolve("job-state.json");
            STATE_MAPPER.writeValue(stateFile.toFile(), job);
        } catch (Exception ex) {
            log.debug("Failed persisting job state for jobId={}: {}", job.getJobId(), ex.getMessage());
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
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event()
                        .id(String.valueOf(job.getVersion()))
                        .name("job")
                        .data(job));
                if (isJobSettled(job)) {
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
