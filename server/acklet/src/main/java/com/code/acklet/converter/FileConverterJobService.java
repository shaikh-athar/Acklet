package com.code.acklet.converter;

import com.code.acklet.converter.engine.ConversionEngine;
import com.code.acklet.converter.engine.ConversionEntry;
import com.code.acklet.converter.engine.EngineRegistry;
import com.code.acklet.converter.engine.ProgressListener;
import com.code.acklet.converter.engine.SpreadsheetConversionEngine;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook;
import com.code.acklet.converter.exception.*;
import com.code.acklet.converter.queue.ConversionMessageProducer;
import com.code.acklet.converter.queue.ConversionTaskMessage;
import com.code.acklet.converter.queue.ConverterErrorMapper;
import com.code.acklet.converter.queue.ConverterQueueConstants;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.File;
import java.io.InputStream;
import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

/**
 * Service orchestrating multi-file batch document conversions, structure inspections,
 * asynchronous queue progression, and ZIP archive packaging.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class FileConverterJobService {

    private final ConverterProperties properties;
    private final ConverterValidator validator;
    private final StructureAnalyzer structureAnalyzer;
    private final ZipPacker zipPacker;
    private final FileConverterEngine converterEngine;
    private final EngineRegistry engineRegistry;

    @Autowired(required = false)
    private ConversionMessageProducer messageProducer;

    private final Map<String, BatchJob> activeJobs = new ConcurrentHashMap<>();
    private final Map<String, List<SseEmitter>> sseEmitters = new ConcurrentHashMap<>();
    private final Map<String, Thread> runningTaskThreads = new ConcurrentHashMap<>();
    private ExecutorService jobExecutor;

    @PostConstruct
    public void init() {
        this.jobExecutor = Executors.newFixedThreadPool(
                Math.max(2, Runtime.getRuntime().availableProcessors()),
                new ThreadFactory() {
                    private int count = 1;
                    @Override
                    public Thread newThread(Runnable r) {
                        Thread t = new Thread(r, "acklet-batch-worker-" + count++);
                        t.setDaemon(true);
                        return t;
                    }
                }
        );
        log.info("Initialized FileConverterJobService with TTL {}m and storage {}",
                properties.getJobTtlMinutes(), properties.resolveTempDirectory());
    }

    @PreDestroy
    public void shutdown() {
        if (jobExecutor != null) {
            jobExecutor.shutdown();
            try {
                if (!jobExecutor.awaitTermination(5, TimeUnit.SECONDS)) {
                    jobExecutor.shutdownNow();
                }
            } catch (InterruptedException e) {
                jobExecutor.shutdownNow();
                Thread.currentThread().interrupt();
            }
        }
    }

    public boolean isOfficeReady() {
        return converterEngine != null && converterEngine.isOfficeReady();
    }

    /**
     * Creates and enqueues a new multi-file batch conversion job.
     */
    public BatchJob createJob(MultipartFile[] files, ConversionOptions options) {
        return createJob(files, options, Collections.emptyMap());
    }

    /**
     * Creates and enqueues a new multi-file batch conversion job with optional per-file target format overrides.
     */
    public BatchJob createJob(MultipartFile[] files, ConversionOptions options, Map<String, String> fileTargets) {
        if (files == null || files.length == 0) {
            throw new InvalidFileException("No files were uploaded for conversion.");
        }
        if (files.length > properties.getMaxFileCount()) {
            throw new InvalidFileException(String.format("Batch exceeds limit of %d files (received %d).",
                    properties.getMaxFileCount(), files.length));
        }

        ConversionOptions effectiveOptions = options != null ? options : new ConversionOptions();
        String globalTarget = (effectiveOptions.getTargetFormat() != null && !effectiveOptions.getTargetFormat().isBlank())
                ? ConversionFormat.normalizeExtension(effectiveOptions.getTargetFormat())
                : "pdf";

        // Validate page range format if provided
        if (effectiveOptions.getPageRange() != null && !effectiveOptions.getPageRange().isBlank()) {
            if (!PageRangeParser.isValid(effectiveOptions.getPageRange())) {
                throw new InvalidFileException("Invalid page range: '" + effectiveOptions.getPageRange() + "'. Format e.g. '1-3, 5'.");
            }
        }

        // Validate all input file pairs against tested entries in registry before staging
        for (int idx = 0; idx < files.length; idx++) {
            MultipartFile file = files[idx];
            if (file == null || file.isEmpty() || file.getSize() == 0) {
                throw new InvalidFileException("We couldn't read this file. Check that it opens on your device.");
            }
            String rawName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document";
            String sanitized = validator.sanitizeFilename(rawName);
            String ext = validator.extractExtension(sanitized);
            String itemTarget = resolveItemTarget(rawName, idx, fileTargets, globalTarget);

            List<String> testedTargets = engineRegistry.getTestedEntriesForInput(ext)
                    .stream()
                    .map(com.code.acklet.converter.engine.ConversionEntry::getOutputType)
                    .distinct()
                    .toList();

            if (!testedTargets.contains(itemTarget)) {
                java.util.Optional<com.code.acklet.converter.engine.ConversionEntry> entryOpt = engineRegistry.findEntry(ext, itemTarget);
                if (entryOpt.isPresent()) {
                    String eng = entryOpt.get().getEngine();
                    if ("jodconverter".equalsIgnoreCase(eng) || "office-to-pdf".equalsIgnoreCase(eng) || "office-doc".equalsIgnoreCase(eng)) {
                        throw new UnsupportedFormatException(ext, itemTarget, "This format is not available right now. Try again soon.", testedTargets);
                    }
                }
                throw new UnsupportedFormatException(ext, itemTarget, "This conversion is not available right now. Choose another format.", testedTargets);
            }
        }

        String jobId = UUID.randomUUID().toString();
        Path jobDir = properties.resolveTempDirectory().resolve("batch-" + jobId);
        try {
            Files.createDirectories(jobDir);
            if (Files.getFileStore(jobDir).getUsableSpace() < 50L * 1024L * 1024L) {
                throw new ConversionFailedException("Insufficient temporary storage space available to process conversion.");
            }
        } catch (ConversionFailedException e) {
            throw e;
        } catch (IOException e) {
            throw new ConversionFailedException("Could not initialize batch storage directory", e);
        }

        List<FileJobItem> jobFiles = new ArrayList<>();
        try {
            for (int idx = 0; idx < files.length; idx++) {
                MultipartFile file = files[idx];
                if (file == null || file.isEmpty() || file.getSize() == 0) {
                    throw new InvalidFileException("We couldn't read this file. Check that it opens on your device.");
                }

                String rawName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document";
                String itemTarget = resolveItemTarget(rawName, idx, fileTargets, globalTarget);
                ConversionFormat sourceFormat = validator.validateRequest(file, itemTarget);
                String sanitized = validator.sanitizeFilename(rawName);
                String fileId = UUID.randomUUID().toString().substring(0, 8);

                Path sourcePath = jobDir.resolve("in-" + fileId + "-" + sanitized);
                try {
                    file.transferTo(sourcePath);
                } catch (IOException e) {
                    throw new ConversionFailedException("Failed to stage uploaded file: " + rawName, e);
                }

                long stagedSize = Files.size(sourcePath);
                if (stagedSize == 0) {
                    throw new InvalidFileException("We couldn't read this file. Check that it opens on your device.");
                }

                // Read bounded header/prefix for signature & structure checks without loading large 50MB payloads into heap
                byte[] sampleBytes = readBoundedPrefix(sourcePath, 4 * 1024 * 1024);
                String inputSha256 = computeSha256Streaming(sourcePath);
                String headPreview = formatBytesPreview(sampleBytes, 200);
                log.info("Upload received by converter [job={} fileId={}]: file='{}', ext='{}', target='{}', size={} bytes, sha256={}, first200Bytes=\"{}\"",
                        jobId, fileId, rawName, sourceFormat.getExtension(), itemTarget, stagedSize, inputSha256, headPreview);
                validator.validateSignatureAndEncryption(sampleBytes, sourceFormat.getExtension(), rawName);

                StructureReport report = stagedSize <= 10L * 1024L * 1024L
                        ? structureAnalyzer.analyze(Files.readAllBytes(sourcePath), sanitized, sourceFormat.getExtension())
                        : structureAnalyzer.analyze(sampleBytes, sanitized, sourceFormat.getExtension());

                String baseName = sanitized.contains(".") ? sanitized.substring(0, sanitized.lastIndexOf('.')) : sanitized;
                String outFileName = baseName + "." + itemTarget;
                Path outputPath = jobDir.resolve("out-" + fileId + "-" + outFileName);

                var entryOpt = engineRegistry != null ? engineRegistry.findEntry(sourceFormat.getExtension(), itemTarget) : Optional.<ConversionEntry>empty();
                String tier = entryOpt.isPresent() && entryOpt.get().getTier() != null ? entryOpt.get().getTier() : "stable";
                String runtime = entryOpt.isPresent() && entryOpt.get().getRuntime() != null ? entryOpt.get().getRuntime() : "server";

                FileJobItem item = FileJobItem.builder()
                        .fileId(fileId)
                        .originalFileName(rawName)
                        .sanitizedFileName(outFileName)
                        .sourceFormat(sourceFormat.getExtension())
                        .targetFormat(itemTarget)
                        .sizeBytes(stagedSize)
                        .inputSha256(inputSha256)
                        .status(ConversionStatus.PENDING)
                        .processingStage("VALIDATING")
                        .progress(0)
                        .attempts(1)
                        .tier(tier)
                        .runtime(runtime)
                        .downloadUrl("/api/file-converter/jobs/" + jobId + "/files/" + fileId)
                        .structureReport(report)
                        .fidelityLevel(report != null ? report.getFidelityLevel() : "high")
                        .fidelityReasons(report != null ? report.getFidelityReasons() : new ArrayList<>())
                        .sourcePath(sourcePath)
                        .outputPath(outputPath)
                        .build();

                jobFiles.add(item);
            }
        } catch (RuntimeException ex) {
            deleteDirectoryQuietly(jobDir.toFile());
            throw ex;
        } catch (IOException ex) {
            deleteDirectoryQuietly(jobDir.toFile());
            throw new ConversionFailedException("Failed to stage uploaded files: " + ex.getMessage(), ex);
        }

        if (jobFiles.isEmpty()) {
            throw new InvalidFileException("All uploaded files were empty or invalid.");
        }

        boolean hasCombinedItem = false;
        String combineMode = effectiveOptions.getImageCombineMode() != null
                ? effectiveOptions.getImageCombineMode().trim()
                : "per-image";
        if ("combine".equalsIgnoreCase(combineMode) && jobFiles.size() > 1) {
            jobFiles = collapseCombinedImageItems(jobFiles, jobDir, jobId);
            hasCombinedItem = jobFiles.stream().anyMatch(it -> it.getCombinedSourcePaths() != null && it.getCombinedSourcePaths().size() > 1);
        }

        BatchJob batchJob = BatchJob.builder()
                .jobId(jobId)
                .status(ConversionStatus.PROCESSING)
                .progress(0)
                .files(jobFiles)
                .options(effectiveOptions)
                .zipDownloadUrl("/api/file-converter/jobs/" + jobId + "/zip")
                .createdAt(Instant.now())
                .directoryPath(jobDir)
                .build();

        activeJobs.put(jobId, batchJob);

        // Dispatch via RabbitMQ if available, otherwise graceful dev fallback
        boolean dispatchedToRabbit = false;
        if (messageProducer != null && !hasCombinedItem) {
            // Backpressure check: if office queue depth > 20, throttle with 503
            for (FileJobItem item : jobFiles) {
                String queue = resolveQueueForPair(item.getSourceFormat(), item.getTargetFormat());
                if (ConverterQueueConstants.QUEUE_OFFICE.equals(queue)) {
                    int depth = messageProducer.getQueueDepth(ConverterQueueConstants.QUEUE_OFFICE);
                    if (depth > 20) {
                        log.warn("Office conversion queue depth ({}) exceeded threshold (20), triggering backpressure", depth);
                        throw new QueueUnavailableException("QUEUE_UNAVAILABLE", "Conversion queue is full. Please try again in 30 seconds.");
                    }
                }
            }

            boolean allConfirmed = true;
            for (FileJobItem item : jobFiles) {
                String queue = resolveQueueForPair(item.getSourceFormat(), item.getTargetFormat());
                ConversionTaskMessage taskMessage = ConversionTaskMessage.builder()
                        .jobId(jobId)
                        .fileId(item.getFileId())
                        .inputType(item.getSourceFormat())
                        .outputType(item.getTargetFormat())
                        .options(effectiveOptions)
                        .queue(queue)
                        .attempt(1)
                        .build();

                boolean confirmed = messageProducer.publishTask(taskMessage);
                if (!confirmed) {
                    allConfirmed = false;
                    break;
                }
            }
            if (allConfirmed) {
                dispatchedToRabbit = true;
                log.info("Batch job {} queued across RabbitMQ queues", jobId);
            } else if (!properties.isDevFallback()) {
                throw new QueueUnavailableException("QUEUE_UNAVAILABLE", "Conversion queue is temporarily unavailable. Please try again shortly.");
            }
        }

        if (!dispatchedToRabbit) {
            jobExecutor.submit(() -> executeBatch(batchJob));
        }

        broadcastJobUpdate(batchJob);
        return batchJob;
    }

    /**
     * Executes conversion sequentially or concurrently across items in a batch.
     */
    private void executeBatch(BatchJob batchJob) {
        log.info("Starting batch conversion job {} ({} files, target: {})",
                batchJob.getJobId(), batchJob.getFiles().size(), batchJob.getOptions().getTargetFormat());

        int total = batchJob.getFiles().size();
        int completed = 0;
        int cancelled = 0;

        for (int i = 0; i < total; i++) {
            FileJobItem item = batchJob.getFiles().get(i);
            synchronized (item) {
                if (item.getStatus() == ConversionStatus.CANCELLED) {
                    cancelled++;
                    continue;
                }
                if (item.getStatus() == ConversionStatus.DONE) {
                    completed++;
                    continue;
                }
                item.setStatus(ConversionStatus.PROCESSING);
                item.setProcessingStage("EXTRACTING");
                item.setProgress(20);
                String taskKey = batchJob.getJobId() + ":" + item.getFileId();
                runningTaskThreads.put(taskKey, Thread.currentThread());

                try {
                    verifyAndLogSourceInput("executeBatch", batchJob.getJobId(), item);
                    if (item.getCombinedSourcePaths() != null && item.getCombinedSourcePaths().size() > 1) {
                        item.setProcessingStage("CONVERTING");
                        item.setProgress(50);
                        com.code.acklet.converter.engine.ImageDocumentEngine.convertMultiple(
                                item.getCombinedSourcePaths(),
                                item.getCombinedSourceFormats(),
                                item.getTargetFormat(),
                                item.getOutputPath(),
                                batchJob.getOptions()
                        );
                    } else {
                        ConversionEngine engine = engineRegistry != null
                                ? engineRegistry.findEngineFor(item.getSourceFormat(), item.getTargetFormat())
                                : null;

                        if (engine != null) {
                            executeEngineConversion(batchJob, item, engine, batchJob.getOptions());
                        } else {
                            item.setProcessingStage("CONVERTING");
                            item.setProgress(50);
                            converterEngine.convert(
                                    item.getSourcePath(),
                                    item.getOutputPath(),
                                    item.getTargetFormat(),
                                    batchJob.getOptions()
                            );
                        }
                    }

                    if (item.getStatus() == ConversionStatus.CANCELLED || Thread.currentThread().isInterrupted()) {
                        Thread.interrupted();
                        cleanupItemOutput(item);
                        item.setProcessingStage("CANCELLED");
                        cancelled++;
                        continue;
                    }

                    item.setProcessingStage("VALIDATING_OUTPUT");
                    broadcastJobUpdate(batchJob);
                    if (Files.exists(item.getOutputPath())) {
                        item.setConvertedSizeBytes(Files.size(item.getOutputPath()));
                        renameZipOutputIfNeeded(item);
                    }
                    validator.validateOutputWithContent(item.getSourcePath(), item.getOutputPath(), item.getTargetFormat());
                    if ("pdf".equalsIgnoreCase(item.getTargetFormat())) {
                        item.setOutputPageCount(resolvePdfPageCount(item.getOutputPath()));
                    }
                    item.setOutputSha256(computeSha256Streaming(item.getOutputPath()));
                    if (item.getStatus() == ConversionStatus.CANCELLED) {
                        cleanupItemOutput(item);
                        item.setProcessingStage("CANCELLED");
                        cancelled++;
                        continue;
                    }
                    item.setProcessingStage("COMPLETED");
                    item.setProgress(100);
                    item.setStatus(ConversionStatus.DONE);
                    completed++;
                } catch (Exception e) {
                    if (item.getStatus() == ConversionStatus.CANCELLED) {
                        Thread.interrupted();
                        cleanupItemOutput(item);
                        item.setProcessingStage("CANCELLED");
                        cancelled++;
                        continue;
                    }
                    log.error("Conversion failed for file in batch {}: {}", batchJob.getJobId(), e.getMessage());
                    cleanupItemOutput(item);
                    item.setConvertedSizeBytes(0);
                    item.setOutputSha256(null);
                    item.setProcessingStage("FAILED");
                    applyFailureDetails(item, e);
                } finally {
                    runningTaskThreads.remove(taskKey);
                }

                int overallProgress = (int) (((double) (i + 1) / total) * 100);
                batchJob.setProgress(overallProgress);
            }
        }

        if (cancelled == total) {
            batchJob.setStatus(ConversionStatus.CANCELLED);
        } else if (completed > 0) {
            batchJob.setStatus(ConversionStatus.COMPLETED);
        } else {
            batchJob.setStatus(ConversionStatus.FAILED);
        }
        batchJob.setCompletedAt(Instant.now());
        log.info("Finished batch conversion job {} with status {}", batchJob.getJobId(), batchJob.getStatus());
    }

    /**
     * Retrieves status and structure report for an active batch job.
     */
    public BatchJob getJob(String jobId) {
        BatchJob job = activeJobs.get(jobId);
        if (job == null) {
            throw new JobNotFoundException("Conversion job not found or expired: " + jobId);
        }
        return job;
    }

    /**
     * Streams an individual converted file for download.
     */
    public Resource getConvertedFile(String jobId, String fileId) {
        BatchJob job = getJob(jobId);
        FileJobItem item = job.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("File not found in job: " + fileId));

        if ((item.getStatus() != ConversionStatus.COMPLETED && item.getStatus() != ConversionStatus.DONE)
                || item.getOutputPath() == null
                || !Files.exists(item.getOutputPath())
                || item.getConvertedSizeBytes() == 0) {
            throw new ConversionFailedException("File is not ready for download. Status: " + item.getStatus());
        }

        try {
            Resource resource = new UrlResource(item.getOutputPath().toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ConversionFailedException("Converted file is missing or unreadable on disk.");
            }
            return resource;
        } catch (MalformedURLException e) {
            throw new ConversionFailedException("Could not read file URL: " + item.getOutputPath(), e);
        }
    }

    public FileJobItem getFileItem(String jobId, String fileId) {
        BatchJob job = getJob(jobId);
        return job.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElse(null);
    }

    /**
     * Updates the download/display filename for a converted file item and invalidates any cached batch ZIP.
     */
    public FileJobItem renameFile(String jobId, String fileId, String requestedFilename) {
        BatchJob job = getJob(jobId);
        FileJobItem item = job.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("File not found in job: " + fileId));

        String cleanName = sanitizeDownloadFilename(requestedFilename, item, null);
        item.setSanitizedFileName(cleanName);
        if (item.getOriginalFileName() != null) {
            String origExt = item.getOriginalFileName().contains(".")
                    ? item.getOriginalFileName().substring(item.getOriginalFileName().lastIndexOf('.'))
                    : "";
            String base = cleanName.contains(".") ? cleanName.substring(0, cleanName.lastIndexOf('.')) : cleanName;
            item.setOriginalFileName(base + origExt);
        }
        if (job.getZipPath() != null) {
            try {
                Files.deleteIfExists(job.getZipPath());
            } catch (IOException ignored) {}
            job.setZipPath(null);
        }
        return item;
    }

    /**
     * Resolves and strictly sanitizes the filename used for Content-Disposition downloads.
     */
    public String resolveDownloadFilename(FileJobItem fileItem, Resource resource, String requestedFilename) {
        if (requestedFilename != null && !requestedFilename.isBlank()) {
            return sanitizeDownloadFilename(requestedFilename, fileItem, resource);
        }
        if (fileItem != null && fileItem.getSanitizedFileName() != null && !fileItem.getSanitizedFileName().isBlank()) {
            return fileItem.getSanitizedFileName().replaceFirst("^(out|in)-[a-zA-Z0-9]+-", "");
        }
        if (resource != null && resource.getFilename() != null) {
            return resource.getFilename().replaceFirst("^(out|in)-[a-zA-Z0-9]+-", "");
        }
        return "converted-document";
    }

    private String sanitizeDownloadFilename(String rawName, FileJobItem item, Resource resource) {
        String cleaned = rawName != null ? rawName.replace("\\", "/") : "";
        int slash = cleaned.lastIndexOf('/');
        if (slash >= 0) cleaned = cleaned.substring(slash + 1);
        cleaned = cleaned.replace("..", "")
                .replaceAll("[\\r\\n\\t\\u0000-\u001F\"';<>|:*?]", "")
                .trim();
        String base = cleaned.contains(".") ? cleaned.substring(0, cleaned.lastIndexOf('.')).trim() : cleaned;
        if (base.isEmpty()) base = "converted-document";

        String ext = "";
        if (item != null && item.getSanitizedFileName() != null && item.getSanitizedFileName().toLowerCase(Locale.ROOT).endsWith(".zip")) {
            ext = "zip";
        } else if (resource != null && resource.getFilename() != null && resource.getFilename().toLowerCase(Locale.ROOT).endsWith(".zip")) {
            ext = "zip";
        } else if (item != null && item.getTargetFormat() != null && !item.getTargetFormat().isBlank()) {
            ext = item.getTargetFormat().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        } else if (cleaned.contains(".")) {
            ext = cleaned.substring(cleaned.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        }
        return ext.isEmpty() ? base : (base + "." + ext);
    }

    public Object getFileStructureModel(String jobId, String fileId) {
        FileJobItem item = getFileItem(jobId, fileId);
        if (item == null) {
            throw new JobNotFoundException("File not found in job: " + fileId);
        }
        return item.getDocumentModel() != null ? item.getDocumentModel() : item.getStructureReport();
    }

    /**
     * Renders a sanitized HTML preview for rich formatted documents (ODT, RTF, DOCX, DOC, EPUB, MD, HTML).
     */
    public String getFilePreviewHtml(String jobId, String fileId) {
        BatchJob job = getJob(jobId);
        FileJobItem item = job.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("File not found in job: " + fileId));

        if ((item.getStatus() != ConversionStatus.COMPLETED && item.getStatus() != ConversionStatus.DONE)
                || item.getOutputPath() == null
                || !Files.exists(item.getOutputPath())) {
            throw new ConversionFailedException("File is not ready for preview.");
        }

        String targetExt = item.getTargetFormat() != null ? item.getTargetFormat().toLowerCase(Locale.ROOT).trim() : "";
        String baseName = item.getSanitizedFileName() != null ? item.getSanitizedFileName() : "Document";
        if (baseName.contains(".")) baseName = baseName.substring(0, baseName.lastIndexOf('.'));

        try {
            ConversionEngine textEng = engineRegistry != null ? engineRegistry.getEngine("text-engine") : null;
            if (textEng instanceof com.code.acklet.converter.engine.TextDocumentEngine tde) {
                var structured = tde.parseToStructuredDocument(item.getOutputPath(), targetExt, job.getOptions());
                return com.code.acklet.converter.engine.doc.StructuredDocumentRenderer.renderToHtmlString(structured, baseName);
            }
            if ("html".equals(targetExt) || "htm".equals(targetExt)) {
                return Files.readString(item.getOutputPath(), java.nio.charset.StandardCharsets.UTF_8);
            }
            throw new ConversionFailedException("Rich HTML preview is unavailable for format: " + targetExt);
        } catch (ConversionException ce) {
            throw ce;
        } catch (Exception e) {
            throw new ConversionFailedException("Failed to build document preview: " + e.getMessage(), e);
        }
    }

    /**
     * Packages and streams a ZIP archive containing all converted files.
     */
    public Resource getJobZip(String jobId) {
        BatchJob job = getJob(jobId);
        Path zipPath = job.getDirectoryPath().resolve(jobId + "-converted.zip");

        if (job.getZipPath() == null || !Files.exists(zipPath)) {
            try {
                zipPacker.packageZip(zipPath, job.getFiles());
                job.setZipPath(zipPath);
            } catch (IOException e) {
                throw new ConversionFailedException("Failed to create ZIP package: " + e.getMessage(), e);
            }
        }

        try {
            Resource resource = new UrlResource(zipPath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ConversionFailedException("Generated ZIP file is unreadable.");
            }
            return resource;
        } catch (MalformedURLException e) {
            throw new ConversionFailedException("Could not read ZIP URL", e);
        }
    }

    /**
     * Immediately purges job files and metadata, interrupting any running workers for this job.
     */
    public void deleteJob(String jobId) {
        BatchJob job = activeJobs.remove(jobId);
        if (job != null) {
            for (FileJobItem item : job.getFiles()) {
                item.setStatus(ConversionStatus.CANCELLED);
                Thread t = runningTaskThreads.remove(jobId + ":" + item.getFileId());
                if (t != null) {
                    t.interrupt();
                }
            }
            if (job.getDirectoryPath() != null) {
                deleteDirectoryQuietly(job.getDirectoryPath().toFile());
            }
            log.info("Deleted batch conversion job {} on request", jobId);
        }
    }

    /**
     * Cancels conversion of an individual file inside a batch job and interrupts its active worker if running.
     */
    public void cancelFile(String jobId, String fileId) {
        BatchJob batchJob = activeJobs.get(jobId);
        if (batchJob == null) return;

        FileJobItem target = batchJob.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElse(null);

        if (target == null) return;

        target.setStatus(ConversionStatus.CANCELLED);
        target.setProgress(0);
        target.setConvertedSizeBytes(0);
        target.setOutputSha256(null);

        Thread activeThread = runningTaskThreads.remove(jobId + ":" + fileId);
        if (activeThread != null) {
            activeThread.interrupt();
        }
        cleanupItemOutput(target);

        boolean allCancelled = batchJob.getFiles().stream()
                .allMatch(f -> f.getStatus() == ConversionStatus.CANCELLED);
        if (allCancelled) {
            batchJob.setStatus(ConversionStatus.CANCELLED);
            batchJob.setCompletedAt(Instant.now());
            broadcastJobUpdate(batchJob);
            activeJobs.remove(jobId);
            if (batchJob.getDirectoryPath() != null) {
                deleteDirectoryQuietly(batchJob.getDirectoryPath().toFile());
            }
            log.info("Cancelled last file {} in job {}; job purged.", fileId, jobId);
            return;
        }

        updateBatchTerminalState(batchJob);
        broadcastJobUpdate(batchJob);
        log.info("Cancelled file {} in job {}.", fileId, jobId);
    }

    private void cleanupItemOutput(FileJobItem item) {
        try {
            if (item != null && item.getOutputPath() != null) {
                Files.deleteIfExists(item.getOutputPath());
            }
        } catch (IOException ignored) {}
    }

    private void updateBatchTerminalState(BatchJob batchJob) {
        long completedCount = batchJob.getFiles().stream()
                .filter(f -> f.getStatus() == ConversionStatus.DONE || f.getStatus() == ConversionStatus.COMPLETED)
                .count();
        long failedCount = batchJob.getFiles().stream()
                .filter(f -> f.getStatus() == ConversionStatus.FAILED)
                .count();
        long cancelledCount = batchJob.getFiles().stream()
                .filter(f -> f.getStatus() == ConversionStatus.CANCELLED)
                .count();
        int total = batchJob.getFiles().size();
        long finishedCount = completedCount + failedCount + cancelledCount;

        batchJob.setProgress((int) (((double) finishedCount / Math.max(1, total)) * 100));
        if (finishedCount >= total) {
            if (cancelledCount == total) {
                batchJob.setStatus(ConversionStatus.CANCELLED);
            } else {
                batchJob.setStatus(completedCount > 0 ? ConversionStatus.COMPLETED : ConversionStatus.FAILED);
            }
            batchJob.setCompletedAt(Instant.now());
        }
    }

    /**
     * Inspects an uploaded spreadsheet (XLSX, XLS, ODS, CSV, TSV) to expose worksheet names,
     * active sheet, header columns, sample rows, and suggested vCard mappings for UI controls.
     */
    public Map<String, Object> inspectSpreadsheet(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidFileException("Cannot inspect empty file.");
        }
        String rawName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "sheet.xlsx";
        String sanitized = validator.sanitizeFilename(rawName);
        String ext = ConversionFormat.normalizeExtension(validator.extractExtension(sanitized));
        if (!Set.of("xlsx", "xls", "ods", "csv", "tsv").contains(ext)) {
            throw new InvalidFileException("UNSUPPORTED_FORMAT: Spreadsheet inspection supports XLSX, XLS, ODS, CSV, and TSV.");
        }

        Path tempFile = null;
        try {
            validator.validateSignatureAndEncryption(file.getBytes(), ext);
            tempFile = Files.createTempFile("acklet-inspect-", "." + ext);
            Files.write(tempFile, file.getBytes());

            var workbook = com.code.acklet.converter.engine.sheet.SpreadsheetReader.read(
                    tempFile, ext, new ConversionOptions());

            List<Map<String, Object>> sheets = new ArrayList<>();
            String activeSheet = "";
            for (var s : workbook.sheets()) {
                if (s.active()) {
                    activeSheet = s.name();
                }
                Map<String, Object> sInfo = new LinkedHashMap<>();
                sInfo.put("index", s.index() + 1);
                sInfo.put("name", s.name());
                sInfo.put("hidden", s.hidden() || s.veryHidden());
                sInfo.put("active", s.active());
                sInfo.put("rowCount", s.rows().size());
                sInfo.put("columnCount", s.maxColumnCount());
                sheets.add(sInfo);
            }

            var primary = workbook.firstNonEmptyOrFirst();
            List<String> headers = primary != null ? primary.disambiguatedHeaders() : List.of();
            List<List<String>> sampleRows = new ArrayList<>();
            if (primary != null) {
                int maxSamples = Math.min(primary.rows().size(), 4);
                for (int r = 1; r < maxSamples; r++) {
                    var row = primary.rows().get(r);
                    List<String> rowVals = new ArrayList<>(headers.size());
                    for (int c = 0; c < headers.size(); c++) {
                        var cell = row.cellAt(c);
                        rowVals.add(cell != null ? cell.displayText() : "");
                    }
                    sampleRows.add(rowVals);
                }
            }
            Map<String, String> suggestedVcf = primary != null
                    ? com.code.acklet.converter.engine.sheet.SpreadsheetWriter.suggestVcfColumnMapping(primary)
                    : Map.of();

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("sourceFormat", ext);
            result.put("sheetCount", workbook.sheets().size());
            result.put("activeSheet", activeSheet);
            result.put("sheets", sheets);
            result.put("headers", headers);
            result.put("sampleRows", sampleRows);
            result.put("suggestedVcfMapping", suggestedVcf);
            if (workbook.detectedDelimiter() != null) {
                result.put("detectedDelimiter", workbook.detectedDelimiter());
            }
            return result;
        } catch (ConversionException ce) {
            throw ce;
        } catch (Exception ex) {
            throw new InvalidFileException("INVALID_SPREADSHEET: Could not inspect spreadsheet: " + ex.getMessage());
        } finally {
            if (tempFile != null) {
                try {
                    Files.deleteIfExists(tempFile);
                } catch (IOException ignored) {
                }
            }
        }
    }

    /**
     * Reads the actual generated spreadsheet output file ({@code XLSX}, {@code XLS}, {@code ODS},
     * {@code CSV}, {@code TSV}, or multi-sheet CSV/TSV {@code ZIP}) for interactive in-app preview.
     * Never substitutes the original input file.
     */
    public Map<String, Object> getSpreadsheetPreview(
            String jobId, String fileId, Integer sheetIndexParam, int offset, int limit) {
        FileJobItem item = getFileItem(jobId, fileId);
        Path outputPath = item.getOutputPath();
        if (outputPath == null || !Files.exists(outputPath)) {
            throw new InvalidFileException("OUTPUT_NOT_FOUND: Converted output file is not available.");
        }
        String targetFmt = ConversionFormat.normalizeExtension(item.getTargetFormat());
        if (!Set.of("xlsx", "xls", "ods", "csv", "tsv").contains(targetFmt)) {
            throw new InvalidFileException("UNSUPPORTED_PREVIEW: Output format '" + targetFmt + "' is not a spreadsheet preview target.");
        }

        int safeOffset = Math.max(0, offset);
        int safeLimit = Math.min(250, Math.max(10, limit));

        try {
            com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.WorkbookData wb;
            byte[] header = new byte[4];
            boolean isZipArchive = false;
            try (InputStream is = Files.newInputStream(outputPath)) {
                int r = is.read(header);
                isZipArchive = r == 4 && header[0] == 0x50 && header[1] == 0x4B && header[2] == 0x03 && header[3] == 0x04;
            }
            if (isZipArchive && ("csv".equals(targetFmt) || "tsv".equals(targetFmt))) {
                char delim = "tsv".equals(targetFmt) ? '\t' : ',';
                byte[] zipBytes = Files.readAllBytes(outputPath);
                byte[] xlsxBytes = com.code.acklet.converter.engine.sheet.SpreadsheetWriter
                        .buildXlsxBytesFromDelimitedZip(zipBytes, delim);
                if (xlsxBytes == null) {
                    throw new InvalidFileException("EMPTY_ARCHIVE: Converted spreadsheet archive contains no worksheets.");
                }
                Path tmp = Files.createTempFile("acklet-prev-", ".xlsx");
                try {
                    Files.write(tmp, xlsxBytes);
                    wb = com.code.acklet.converter.engine.sheet.SpreadsheetReader.read(
                            tmp, "xlsx", new ConversionOptions());
                } finally {
                    Files.deleteIfExists(tmp);
                }
            } else {
                wb = com.code.acklet.converter.engine.sheet.SpreadsheetReader.read(
                        outputPath, targetFmt, new ConversionOptions());
            }

            List<com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.SheetData> sheets = wb.sheets();
            if (sheets.isEmpty()) {
                throw new InvalidFileException("EMPTY_WORKBOOK: Output workbook contains no worksheets.");
            }

            int activeIdx = 0;
            if (sheetIndexParam != null && sheetIndexParam >= 0 && sheetIndexParam < sheets.size()) {
                activeIdx = sheetIndexParam;
            } else {
                for (int i = 0; i < sheets.size(); i++) {
                    if (sheets.get(i).active()) {
                        activeIdx = i;
                        break;
                    }
                }
            }

            List<Map<String, Object>> tabsMeta = new ArrayList<>(sheets.size());
            for (int i = 0; i < sheets.size(); i++) {
                var s = sheets.get(i);
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("index", i);
                m.put("name", s.name());
                m.put("hidden", s.hidden() || s.veryHidden());
                m.put("active", s.active());
                if (s.tabColorHex() != null) m.put("tabColorHex", s.tabColorHex());
                m.put("totalRows", s.rows().size());
                m.put("totalColumns", Math.max(1, s.maxColumnCount()));
                m.put("chartCount", s.chartCount() + s.images().size());
                tabsMeta.add(m);
            }

            var selected = sheets.get(activeIdx);
            int maxCols = Math.max(1, selected.maxColumnCount());
            List<String> colHeaders = new ArrayList<>(maxCols);
            List<Integer> colWidthsPx = new ArrayList<>(maxCols);
            List<Boolean> hiddenCols = new ArrayList<>(maxCols);
            for (int c = 0; c < maxCols; c++) {
                colHeaders.add(com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.toColumnLetters(c));
                colWidthsPx.add(selected.columnWidthsPx() != null && c < selected.columnWidthsPx().size()
                        ? selected.columnWidthsPx().get(c) : 96);
                hiddenCols.add(selected.isColumnHidden(c));
            }

            // Build sparse row map so blank gap rows preserve accurate row numbers
            int lastRowNum = selected.rows().isEmpty() ? -1 : selected.rows().get(selected.rows().size() - 1).rowIndex();
            int totalGridRows = Math.max(0, lastRowNum + 1);
            Map<Integer, com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.RowData> rowMap = new HashMap<>();
            for (var rd : selected.rows()) {
                rowMap.put(rd.rowIndex(), rd);
            }

            int windowEnd = Math.min(totalGridRows, safeOffset + safeLimit);
            List<Map<String, Object>> rowsOut = new ArrayList<>();
            for (int r = safeOffset; r < windowEnd; r++) {
                var rd = rowMap.get(r);
                Map<String, Object> rMap = new LinkedHashMap<>();
                rMap.put("rowIndex", r);
                rMap.put("rowNumber", r + 1);
                rMap.put("hidden", rd != null && rd.hidden());
                if (rd != null && rd.heightPt() > 0f) {
                    rMap.put("heightPt", rd.heightPt());
                }
                List<Map<String, Object>> cellsOut = new ArrayList<>(maxCols);
                for (int c = 0; c < maxCols; c++) {
                    var cd = rd != null ? rd.cellAt(c) : null;
                    Map<String, Object> cMap = new LinkedHashMap<>();
                    cMap.put("col", c);
                    cMap.put("ref", com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.toCellReference(r, c));
                    if (cd != null && !cd.isEmpty()) {
                        cMap.put("displayText", cd.displayText());
                        cMap.put("kind", cd.kind().name());
                        if (cd.hasFormula()) cMap.put("formula", "=" + cd.formula());
                        if (cd.errorValue() != null) cMap.put("errorValue", cd.errorValue());
                        if (cd.preExistingError()) cMap.put("preExistingError", true);
                        if (cd.formulaWarning() != null) cMap.put("formulaWarning", cd.formulaWarning());
                        if (cd.hyperlink() != null && cd.hyperlink().isPresent()) {
                            cMap.put("hyperlinkTarget", cd.hyperlink().target());
                            cMap.put("hyperlinkKind", cd.hyperlink().kind().name());
                        }
                        if (cd.commentText() != null && !cd.commentText().isBlank()) {
                            cMap.put("commentText", cd.commentText());
                            if (cd.commentAuthor() != null) cMap.put("commentAuthor", cd.commentAuthor());
                        }
                        var st = cd.style();
                        if (st != null) {
                            if (st.bgColorHex() != null) cMap.put("bgColorHex", st.bgColorHex());
                            if (st.fontColorHex() != null) cMap.put("fontColorHex", st.fontColorHex());
                            if (st.bold() || cd.bold()) cMap.put("bold", true);
                            if (st.italic()) cMap.put("italic", true);
                            if (st.underline()) cMap.put("underline", true);
                            if (st.hAlign() != null) cMap.put("hAlign", st.hAlign());
                            if (st.borderTop() != null) cMap.put("borderTop", true);
                            if (st.borderRight() != null) cMap.put("borderRight", true);
                            if (st.borderBottom() != null) cMap.put("borderBottom", true);
                            if (st.borderLeft() != null) cMap.put("borderLeft", true);
                        } else if (cd.bold()) {
                            cMap.put("bold", true);
                        }
                    } else {
                        cMap.put("displayText", "");
                        cMap.put("kind", "EMPTY");
                    }
                    cellsOut.add(cMap);
                }
                rMap.put("cells", cellsOut);
                rowsOut.add(rMap);
            }

            List<Map<String, Object>> mergedOut = new ArrayList<>();
            for (var mr : selected.mergedRegions()) {
                mergedOut.add(Map.of(
                        "firstRow", mr.firstRow(),
                        "firstCol", mr.firstCol(),
                        "lastRow", mr.lastRow(),
                        "lastCol", mr.lastCol()));
            }

            List<Map<String, Object>> mediaOut = new ArrayList<>();
            for (var img : selected.images()) {
                if (img.data() != null && img.data().length > 0) {
                    String mime = img.mimeType() != null ? img.mimeType() : "image/png";
                    String b64 = Base64.getEncoder().encodeToString(img.data());
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("title", img.title() != null ? img.title() : (img.fromChart() ? "Chart Snapshot" : "Embedded Image"));
                    m.put("fromChart", img.fromChart());
                    m.put("mimeType", mime);
                    m.put("dataUrl", "data:" + mime + ";base64," + b64);
                    mediaOut.add(m);
                }
            }

            Map<String, Object> sheetPayload = new LinkedHashMap<>();
            sheetPayload.put("index", activeIdx);
            sheetPayload.put("name", selected.name());
            sheetPayload.put("rightToLeft", selected.rightToLeft());
            var disc = selected.discovery();
            if (disc.layoutType() != null) {
                sheetPayload.put("layoutType", disc.layoutType());
            }
            if (disc.usedRange() != null) {
                sheetPayload.put("usedRange", disc.usedRange());
            }
            sheetPayload.put("totalRows", totalGridRows);
            sheetPayload.put("totalColumns", maxCols);
            sheetPayload.put("offset", safeOffset);
            sheetPayload.put("limit", safeLimit);
            sheetPayload.put("columnHeaders", colHeaders);
            sheetPayload.put("columnWidthsPx", colWidthsPx);
            sheetPayload.put("hiddenColumns", hiddenCols);
            sheetPayload.put("freezeRows", selected.freezePane() != null ? selected.freezePane().freezeRows() : 0);
            sheetPayload.put("freezeCols", selected.freezePane() != null ? selected.freezePane().freezeCols() : 0);
            if (selected.autoFilterRange() != null) {
                sheetPayload.put("autoFilterRange", selected.autoFilterRange());
            }
            sheetPayload.put("mergedRegions", mergedOut);
            sheetPayload.put("rows", rowsOut);
            sheetPayload.put("media", mediaOut);

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("outputFormat", targetFmt);
            response.put("fileName", item.getSanitizedFileName());
            response.put("activeSheetIndex", activeIdx);
            response.put("worksheets", tabsMeta);
            response.put("sheet", sheetPayload);
            return response;
        } catch (ConversionException ce) {
            throw ce;
        } catch (Exception ex) {
            throw new InvalidFileException("PREVIEW_UNAVAILABLE: Unable to render converted spreadsheet preview (" + ex.getMessage() + ").");
        }
    }

    private void executeEngineConversion(
            BatchJob batchJob,
            FileJobItem item,
            ConversionEngine engine,
            ConversionOptions options) throws Exception {
        ProgressListener listener = percent -> {
            if (item.getStatus() != ConversionStatus.CANCELLED) {
                item.setProgress(percent);
                item.setProcessingStage(percent >= 55 ? "CONVERTING" : "EXTRACTING");
                broadcastJobUpdate(batchJob);
            }
        };
        if (engine instanceof SpreadsheetConversionEngine sce) {
            SpreadsheetWorkbook.CompatibilityReport report = sce.convertWithReport(
                    item.getSourcePath(),
                    item.getOutputPath(),
                    item.getSourceFormat(),
                    item.getTargetFormat(),
                    options,
                    listener);
            item.setCompatibilityReport(report);
            if (report != null) {
                log.info("Spreadsheet conversion summary [{} -> {}] file='{}' tier={} sheets={} rows={} cols={} formulas={}/{} links={} styled={} cf={}/{} dv={}/{} charts={} deps={} cycles={} integrityIssues={} formulaIssues={} warnings={}",
                        report.sourceFormat(), report.targetFormat(), item.getSanitizedFileName(),
                        report.preservationTier(), report.worksheetsProcessed(), report.rowsProcessed(), report.columnsProcessed(),
                        report.formulasPreserved(), report.formulasRecalculated(), report.hyperlinksPreserved(),
                        report.styledCellsPreserved(), report.conditionalFormattingPreserved(), report.conditionalFormattingDropped(),
                        report.dataValidationsPreserved(), report.dataValidationsDropped(), report.chartsAndImagesPreserved(),
                        report.formulaDependencyEdges(),
                        report.circularDependencyChains() != null ? report.circularDependencyChains().size() : 0,
                        report.dataIntegrityIssues() != null ? report.dataIntegrityIssues().size() : 0,
                        report.formulaCompatibilityIssues() != null ? report.formulaCompatibilityIssues().size() : 0,
                        report.warningsCount());
                if (report.dataIntegrityIssues() != null && !report.dataIntegrityIssues().isEmpty()) {
                    log.debug("Spreadsheet integrity details [{}]: {}", item.getSanitizedFileName(), report.dataIntegrityIssues());
                }
                if (report.formulaCompatibilityIssues() != null && !report.formulaCompatibilityIssues().isEmpty()) {
                    log.debug("Spreadsheet formula compatibility details [{}]: {}", item.getSanitizedFileName(), report.formulaCompatibilityIssues());
                }
                if (report.warnings() != null && !report.warnings().isEmpty()) {
                    log.debug("Spreadsheet warnings [{}]: {}", item.getSanitizedFileName(), report.warnings());
                }
                String level = switch (report.preservationTier() != null ? report.preservationTier() : "partial") {
                    case "full" -> "high";
                    case "lossy" -> "low";
                    default -> "medium";
                };
                item.setFidelityLevel(level);
                if (report.warnings() != null && !report.warnings().isEmpty()) {
                    List<String> reasons = item.getFidelityReasons() != null
                            ? new ArrayList<>(item.getFidelityReasons())
                            : new ArrayList<>();
                    for (String w : report.warnings()) {
                        if (w != null && !reasons.contains(w)) {
                            reasons.add(w);
                        }
                    }
                    item.setFidelityReasons(reasons);
                }
            }
        } else if (engine instanceof com.code.acklet.converter.engine.ParserEngine parser
                && "vcf".equalsIgnoreCase(item.getSourceFormat())
                && "csv".equalsIgnoreCase(item.getTargetFormat())) {
            com.code.acklet.converter.engine.ParserEngine.VcfConversionReport report =
                    parser.convertVcfToCsvWithReport(item.getSourcePath(), item.getOutputPath());
            if (report.warnings() != null && !report.warnings().isEmpty()) {
                List<String> reasons = item.getFidelityReasons() != null
                        ? new ArrayList<>(item.getFidelityReasons())
                        : new ArrayList<>();
                for (String w : report.warnings()) {
                    if (w != null && !reasons.contains(w)) reasons.add(w);
                }
                item.setFidelityReasons(reasons);
            }
        } else if (engine instanceof com.code.acklet.converter.engine.ParserEngine parser
                && "ics".equalsIgnoreCase(item.getSourceFormat())
                && "csv".equalsIgnoreCase(item.getTargetFormat())) {
            com.code.acklet.converter.engine.IcsConverter.IcsConversionReport report =
                    parser.convertIcsToCsvWithReport(item.getSourcePath(), item.getOutputPath());
            if (report.warnings() != null && !report.warnings().isEmpty()) {
                List<String> reasons = item.getFidelityReasons() != null
                        ? new ArrayList<>(item.getFidelityReasons())
                        : new ArrayList<>();
                for (String w : report.warnings()) {
                    if (w != null && !reasons.contains(w)) reasons.add(w);
                }
                item.setFidelityReasons(reasons);
            }
        } else if (engine instanceof com.code.acklet.converter.engine.ParserEngine parser
                && ("gpx".equalsIgnoreCase(item.getSourceFormat()) || "kml".equalsIgnoreCase(item.getSourceFormat()))
                && java.util.Set.of("geojson", "json", "csv").contains(
                        item.getTargetFormat() == null ? "" : item.getTargetFormat().toLowerCase(Locale.ROOT))) {
            com.code.acklet.converter.engine.GeoConverter.GeoConversionReport report =
                    "gpx".equalsIgnoreCase(item.getSourceFormat())
                            ? parser.convertGpxWithReport(item.getSourcePath(), item.getOutputPath(), item.getTargetFormat())
                            : parser.convertKmlWithReport(item.getSourcePath(), item.getOutputPath(), item.getTargetFormat());
            if (report.warnings() != null && !report.warnings().isEmpty()) {
                List<String> reasons = item.getFidelityReasons() != null
                        ? new ArrayList<>(item.getFidelityReasons())
                        : new ArrayList<>();
                for (String w : report.warnings()) {
                    if (w != null && !reasons.contains(w)) reasons.add(w);
                }
                item.setFidelityReasons(reasons);
            }
        } else {
            engine.convert(
                    item.getSourcePath(),
                    item.getOutputPath(),
                    item.getSourceFormat(),
                    item.getTargetFormat(),
                    options,
                    listener);
        }
    }

    private void renameZipOutputIfNeeded(FileJobItem item) {
        if (item == null || item.getOutputPath() == null || !Files.exists(item.getOutputPath())) {
            return;
        }
        String targetFmt = item.getTargetFormat() != null ? item.getTargetFormat().toLowerCase(Locale.ROOT) : "";
        if (!Set.of("jpg", "png", "csv", "tsv").contains(targetFmt)) {
            return;
        }
        byte[] sig = new byte[4];
        try (InputStream is = Files.newInputStream(item.getOutputPath())) {
            int read = is.read(sig);
            if (read == 4 && sig[0] == 0x50 && sig[1] == 0x4B && sig[2] == 0x03 && sig[3] == 0x04) {
                String base = item.getOriginalFileName();
                if (base != null && base.contains(".")) {
                    base = base.substring(0, base.lastIndexOf('.'));
                }
                if (base == null || base.isBlank()) {
                    base = "document";
                }
                item.setSanitizedFileName(base + ".zip");
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * Standalone document structure inspection.
     */
    public StructureReport analyzeSingleFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidFileException("Cannot analyze empty file.");
        }
        String name = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document";
        String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1) : "";
        try {
            return structureAnalyzer.analyze(file.getBytes(), name, ext);
        } catch (IOException e) {
            throw new ConversionFailedException("Could not inspect document bytes: " + e.getMessage(), e);
        }
    }

    public List<ConversionEntry> getCapabilities() {
        return engineRegistry != null ? engineRegistry.getTestedEntries() : Collections.emptyList();
    }

    /**
     * Executes conversion task dispatched from RabbitMQ worker for a specific file in a job.
     */
    public void processFileTask(String jobId, String fileId, ConversionOptions options) throws Exception {
        BatchJob batchJob = getJob(jobId);
        FileJobItem item = batchJob.getFiles().stream()
                .filter(f -> f.getFileId().equals(fileId))
                .findFirst()
                .orElseThrow(() -> new JobNotFoundException("File not found in job: " + fileId));

        synchronized (item) {
            if (item.getStatus() == ConversionStatus.DONE) {
                return;
            }
            if (item.getStatus() == ConversionStatus.CANCELLED) {
                item.setProcessingStage("CANCELLED");
                cleanupItemOutput(item);
                return;
            }

            if (!Files.exists(item.getSourcePath()) || Files.size(item.getSourcePath()) == 0) {
                item.setStatus(ConversionStatus.FAILED);
                item.setErrorMessage("We couldn't read this file. Check that it opens on your device.");
                broadcastJobUpdate(batchJob);
                throw new ConversionFailedException("We couldn't read this file. Check that it opens on your device.");
            }

            verifyAndLogSourceInput("processFileTask", jobId, item);
            if (item.getStatus() == ConversionStatus.CANCELLED) {
                item.setProcessingStage("CANCELLED");
                cleanupItemOutput(item);
                return;
            }

            long startMs = System.currentTimeMillis();
            item.setStatus(ConversionStatus.PROCESSING);
            item.setProcessingStage("EXTRACTING");
            item.setProgress(30);
            broadcastJobUpdate(batchJob);

            String taskKey = jobId + ":" + fileId;
            ConversionOptions effectiveOpts = options != null ? options : batchJob.getOptions();
            int timeoutSeconds = Math.max(5, properties.getTimeoutSeconds());
            ConversionEngine engine = engineRegistry != null
                    ? engineRegistry.findEngineFor(item.getSourceFormat(), item.getTargetFormat())
                    : null;

            ExecutorService taskRunner = jobExecutor != null ? jobExecutor : ForkJoinPool.commonPool();
            CompletableFuture<Void> conversionFuture = CompletableFuture.runAsync(() -> {
                runningTaskThreads.put(taskKey, Thread.currentThread());
                try {
                    if (engine != null) {
                        executeEngineConversion(batchJob, item, engine, effectiveOpts);
                    } else {
                        item.setProcessingStage("CONVERTING");
                        item.setProgress(50);
                        converterEngine.convert(
                                item.getSourcePath(),
                                item.getOutputPath(),
                                item.getTargetFormat(),
                                effectiveOpts
                        );
                    }
                } catch (Exception ex) {
                    throw new CompletionException(ex);
                } finally {
                    runningTaskThreads.remove(taskKey);
                }
            }, taskRunner);

            try {
                conversionFuture.get(timeoutSeconds, TimeUnit.SECONDS);

                if (item.getStatus() == ConversionStatus.CANCELLED || Thread.currentThread().isInterrupted()) {
                    Thread.interrupted();
                    item.setProcessingStage("CANCELLED");
                    cleanupItemOutput(item);
                    updateBatchTerminalState(batchJob);
                    broadcastJobUpdate(batchJob);
                    return;
                }
            } catch (TimeoutException te) {
                conversionFuture.cancel(true);
                throw new ConversionTimeoutException("TIMEOUT: Conversion timed out after " + timeoutSeconds + " seconds.");
            } catch (InterruptedException ie) {
                conversionFuture.cancel(true);
                Thread.currentThread().interrupt();
                if (item.getStatus() == ConversionStatus.CANCELLED) {
                    item.setProcessingStage("CANCELLED");
                    cleanupItemOutput(item);
                    updateBatchTerminalState(batchJob);
                    broadcastJobUpdate(batchJob);
                    return;
                }
                throw ie;
            } catch (ExecutionException ee) {
                Throwable cause = ee.getCause();
                if (cause instanceof Exception ex) {
                    throw ex;
                }
                if (cause instanceof Error err) {
                    throw err;
                }
                throw new ConversionFailedException("Conversion failed: " + ee.getMessage(), ee);
            } finally {
                runningTaskThreads.remove(taskKey);
            }

            try {
                item.setProcessingStage("VALIDATING_OUTPUT");
                broadcastJobUpdate(batchJob);
                if (Files.exists(item.getOutputPath())) {
                    renameZipOutputIfNeeded(item);
                }
                validator.validateOutputWithContent(item.getSourcePath(), item.getOutputPath(), item.getTargetFormat());
                if ("pdf".equalsIgnoreCase(item.getTargetFormat())) {
                    item.setOutputPageCount(resolvePdfPageCount(item.getOutputPath()));
                }
                long outSize = Files.exists(item.getOutputPath()) ? Files.size(item.getOutputPath()) : 0;
                item.setConvertedSizeBytes(outSize);

                String outSha256 = computeSha256Streaming(item.getOutputPath());
                item.setOutputSha256(outSha256);

                if (item.getStatus() == ConversionStatus.CANCELLED) {
                    item.setProcessingStage("CANCELLED");
                    cleanupItemOutput(item);
                    updateBatchTerminalState(batchJob);
                    broadcastJobUpdate(batchJob);
                    return;
                }

                long duration = System.currentTimeMillis() - startMs;
                item.setProcessingStage("COMPLETED");
                item.setProgress(100);
                item.setStatus(ConversionStatus.DONE);
                log.info("Finished conversion task: job={}, file={}, outputBytes={}, outputSha256={}, duration={}ms",
                        jobId, fileId, outSize, outSha256, duration);
            } catch (Exception e) {
                if (item.getStatus() == ConversionStatus.CANCELLED) {
                    Thread.interrupted();
                    item.setProcessingStage("CANCELLED");
                    cleanupItemOutput(item);
                    updateBatchTerminalState(batchJob);
                    broadcastJobUpdate(batchJob);
                    return;
                }
                log.warn("Output validation failed for file {} in job {}: {}", fileId, jobId, e.getMessage());
                cleanupItemOutput(item);
                item.setConvertedSizeBytes(0);
                item.setOutputSha256(null);
                item.setProcessingStage("FAILED");
                applyFailureDetails(item, e);
                log.info("Status FAILED written: job={}, file={}", jobId, fileId);
            }

            updateBatchTerminalState(batchJob);
            broadcastJobUpdate(batchJob);
        }
    }

    private void applyFailureDetails(FileJobItem item, Exception e) {
        item.setStatus(ConversionStatus.FAILED);
        String rawMsg = e.getMessage() != null ? e.getMessage() : "";
        String lower = rawMsg.toLowerCase(Locale.ROOT);
        String errCode = "TEMPORARY_FAILURE";
        String userMsg = "We couldn't finish this file. Try again.";
        if (rawMsg.contains("INVALID_WEBVTT")) {
            errCode = "INVALID_WEBVTT";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("INVALID_SUBTITLE_FORMAT")) {
            errCode = "INVALID_SUBTITLE_FORMAT";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("NO_SUBTITLE_TIMESTAMPS") || lower.contains("valid timestamps")) {
            errCode = "NO_SUBTITLE_TIMESTAMPS";
            userMsg = "No valid timestamps found in this text file. Add timestamps like 00:00:01,000 --> 00:00:04,000 before converting to SRT or VTT.";
        } else if (rawMsg.contains("AMBIGUOUS_GEO_COORDINATES")) {
            errCode = "AMBIGUOUS_GEO_COORDINATES";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("INVALID_GEO_COORDINATES")) {
            errCode = "INVALID_GEO_COORDINATES";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("NO_GEO_COORDINATES")) {
            errCode = "NO_GEO_COORDINATES";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("AMBIGUOUS_CALENDAR_DATE")) {
            errCode = "AMBIGUOUS_CALENDAR_DATE";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("INVALID_CALENDAR_EVENT")) {
            errCode = "INVALID_CALENDAR_EVENT";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("NO_CALENDAR_EVENTS")) {
            errCode = "NO_CALENDAR_EVENTS";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("INVALID_CONTACT_RECORD")) {
            errCode = "INVALID_CONTACT_RECORD";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (rawMsg.contains("NO_CONTACT_FIELDS") || rawMsg.contains("NO_CONTACT_DATA")) {
            errCode = "NO_CONTACT_FIELDS";
            userMsg = ConverterErrorMapper.extractSafeUserMessage("NO_CONTACT_FIELDS", e);
        } else if (rawMsg.contains("MALFORMED_CSV") || rawMsg.contains("INVALID_SPREADSHEET")
                || rawMsg.contains("INVALID_ODS") || rawMsg.contains("EMPTY_FILE")
                || rawMsg.contains("EMPTY_WORKBOOK") || rawMsg.contains("NO_SHEETS_SELECTED")) {
            int colon = rawMsg.indexOf(':');
            errCode = colon > 0 ? rawMsg.substring(0, colon).trim() : "INVALID_SPREADSHEET";
            userMsg = colon > 0 ? rawMsg.substring(colon + 1).trim() : rawMsg;
        } else if (lower.contains("find a table") || lower.contains("put in a spreadsheet")) {
            errCode = "NO_TABLE_FOUND";
            userMsg = "We couldn't find a table in this file, so there is nothing to put in a spreadsheet.";
        } else if (lower.contains("no selectable text")) {
            errCode = "NO_SELECTABLE_TEXT";
            userMsg = "This file has no selectable text, so this format can't be produced.";
        } else if (rawMsg.contains("UNSUPPORTED_PAIR")) {
            errCode = "UNSUPPORTED_PAIR";
            userMsg = "This format isn't available for this file yet. Choose another format.";
        } else if (rawMsg.contains("INSUFFICIENT_CONTENT") || lower.contains("not enough extractable content")
                || lower.contains("enough text") || lower.contains("enough content") || lower.contains("at least one slide")) {
            errCode = "INSUFFICIENT_CONTENT";
            userMsg = rawMsg.toUpperCase(Locale.ROOT).startsWith("INSUFFICIENT_CONTENT:")
                    ? ConverterErrorMapper.extractSafeUserMessage("INSUFFICIENT_CONTENT", e)
                    : rawMsg;
        } else if (lower.contains("password") || lower.contains("encrypt")) {
            errCode = "PASSWORD_PROTECTED";
            userMsg = "This file is password protected.";
        } else if (rawMsg.contains("CORRUPTED_FILE")) {
            errCode = "CORRUPTED_FILE";
            userMsg = ConverterErrorMapper.extractSafeUserMessage(errCode, e);
        } else if (lower.contains("corrupt") || lower.contains("damaged")) {
            errCode = "CORRUPTED_FILE";
            userMsg = "This file is corrupted or unreadable.";
        } else if (rawMsg.startsWith("We couldn't")) {
            userMsg = rawMsg;
        } else if (e instanceof ConversionFailedException || e instanceof InvalidFileException) {
            if (!rawMsg.isBlank()) {
                userMsg = rawMsg;
            }
        }
        item.setErrorCode(errCode);
        item.setErrorMessage(userMsg);
    }

    public void recordFileAttempt(String jobId, String fileId, int attempt, String errorCode) {
        BatchJob batchJob = activeJobs.get(jobId);
        if (batchJob != null) {
            batchJob.getFiles().stream()
                    .filter(f -> f.getFileId().equals(fileId))
                    .findFirst()
                    .ifPresent(item -> {
                        if (item.getStatus() == ConversionStatus.CANCELLED) return;
                        item.setAttempts(attempt);
                        item.setErrorCode(errorCode);
                        item.setErrorMessage(ConverterErrorMapper.toUserMessage(errorCode));
                        item.setStatus(ConversionStatus.PROCESSING);
                        broadcastJobUpdate(batchJob);
                    });
        }
    }

    public void markFileFailed(String jobId, String fileId, String errorCode, String userMessage) {
        BatchJob batchJob = activeJobs.get(jobId);
        if (batchJob != null) {
            batchJob.getFiles().stream()
                    .filter(f -> f.getFileId().equals(fileId))
                    .findFirst()
                    .ifPresent(item -> {
                        if (item.getStatus() == ConversionStatus.CANCELLED) return;
                        item.setStatus(ConversionStatus.FAILED);
                        item.setErrorCode(errorCode);
                        item.setErrorMessage(userMessage);
                    });

            updateBatchTerminalState(batchJob);
            broadcastJobUpdate(batchJob);
        }
    }

    public String resolveQueueForPair(String inputFormat, String outputFormat) {
        if (engineRegistry != null) {
            var entry = engineRegistry.findEntry(inputFormat, outputFormat);
            if (entry.isPresent() && entry.get().getQueue() != null) {
                return entry.get().getQueue();
            }
        }
        String in = inputFormat.toLowerCase();
        String out = outputFormat.toLowerCase();
        if ("pdf".equals(in)) {
            if ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out)) {
                return ConverterQueueConstants.QUEUE_PDF;
            }
            if ("txt".equals(out)) {
                return ConverterQueueConstants.QUEUE_PDF;
            }
        }
        if (List.of("png", "jpg", "jpeg", "webp", "bmp", "gif", "tiff").contains(in)) {
            return ConverterQueueConstants.QUEUE_IMAGE;
        }
        if ("txt".equals(out) || "csv".equals(out)) {
            return ConverterQueueConstants.QUEUE_TEXT;
        }
        return ConverterQueueConstants.QUEUE_OFFICE;
    }

    /**
     * Subscribes a client to Server-Sent Events (SSE) for real-time progress updates.
     */
    public SseEmitter subscribeEvents(String jobId) {
        SseEmitter emitter = new SseEmitter(180_000L);
        sseEmitters.computeIfAbsent(jobId, k -> new CopyOnWriteArrayList<>()).add(emitter);
        emitter.onCompletion(() -> removeEmitter(jobId, emitter));
        emitter.onTimeout(() -> removeEmitter(jobId, emitter));
        emitter.onError(e -> removeEmitter(jobId, emitter));

        BatchJob job = activeJobs.get(jobId);
        if (job != null) {
            try {
                emitter.send(SseEmitter.event().name("status").data(job));
            } catch (IOException ignored) {}
        }
        return emitter;
    }

    private void removeEmitter(String jobId, SseEmitter emitter) {
        List<SseEmitter> list = sseEmitters.get(jobId);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                sseEmitters.remove(jobId);
            }
        }
    }

    public void broadcastJobUpdate(BatchJob job) {
        if (job != null) {
            job.setVersion(job.getVersion() + 1);
            List<SseEmitter> emitters = sseEmitters.get(job.getJobId());
            if (emitters != null) {
                for (SseEmitter emitter : emitters) {
                    try {
                        emitter.send(SseEmitter.event().name("status").data(job));
                        emitter.send(SseEmitter.event().name("progress").data(job));
                    } catch (Exception e) {
                        removeEmitter(job.getJobId(), emitter);
                    }
                }
            }
        }
    }

    /**
     * Sends periodic heartbeats every 15 seconds to keep SSE connections alive.
     */
    @Scheduled(fixedRate = 15000)
    public void sendSseHeartbeats() {
        for (Map.Entry<String, List<SseEmitter>> entry : sseEmitters.entrySet()) {
            for (SseEmitter emitter : entry.getValue()) {
                try {
                    emitter.send(SseEmitter.event().comment("heartbeat"));
                } catch (Exception e) {
                    removeEmitter(entry.getKey(), emitter);
                }
            }
        }
    }

    /**
     * Scheduled cleanup job purging expired directories older than the configured TTL (1 hour).
     */
    @Scheduled(cron = "${app.converter.cleanup-cron:0 */15 * * * *}")
    public void cleanupOldJobs() {
        Instant threshold = Instant.now().minus(Duration.ofMinutes(properties.getJobTtlMinutes()));
        log.debug("Running scheduled batch cleanup. Purging jobs created before {}", threshold);

        activeJobs.entrySet().removeIf(entry -> {
            BatchJob job = entry.getValue();
            if (job.getCreatedAt().isBefore(threshold)) {
                if (job.getDirectoryPath() != null) {
                    deleteDirectoryQuietly(job.getDirectoryPath().toFile());
                }
                log.info("Purged expired conversion job {}", entry.getKey());
                return true;
            }
            return false;
        });

        // Also clean orphaned batch directories on filesystem
        Path baseTemp = properties.resolveTempDirectory();
        if (Files.exists(baseTemp)) {
            File[] dirs = baseTemp.toFile().listFiles(File::isDirectory);
            if (dirs != null) {
                long cutoffEpoch = threshold.toEpochMilli();
                for (File dir : dirs) {
                    if (dir.getName().startsWith("batch-") && dir.lastModified() < cutoffEpoch) {
                        deleteDirectoryQuietly(dir);
                    }
                }
            }
        }
    }

    private Integer resolvePdfPageCount(Path pdfPath) {
        if (pdfPath == null || !Files.exists(pdfPath)) return null;
        try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(pdfPath.toFile())) {
            return doc.getNumberOfPages();
        } catch (Exception ignored) {
            return null;
        }
    }

    private void deleteDirectoryQuietly(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.isDirectory()) {
                    deleteDirectoryQuietly(f);
                } else {
                    f.delete();
                }
            }
        }
        dir.delete();
    }

    private String resolveItemTarget(String rawName, int idx, Map<String, String> fileTargets, String fallbackTarget) {
        if (fileTargets != null && !fileTargets.isEmpty()) {
            String byName = rawName != null ? fileTargets.get(rawName) : null;
            if (byName != null && !byName.isBlank()) {
                return ConversionFormat.normalizeExtension(byName);
            }
            String byIndex = fileTargets.get(String.valueOf(idx));
            if (byIndex != null && !byIndex.isBlank()) {
                return ConversionFormat.normalizeExtension(byIndex);
            }
        }
        return fallbackTarget;
    }

    private byte[] readBoundedPrefix(Path path, int maxBytes) throws IOException {
        try (InputStream is = Files.newInputStream(path)) {
            return is.readNBytes(maxBytes);
        }
    }

    private void verifyAndLogSourceInput(String stage, String jobId, FileJobItem item) throws IOException {
        if (item == null || item.getSourcePath() == null || !Files.exists(item.getSourcePath())) {
            throw new ConversionFailedException("We couldn't read this file. Check that it opens on your device.");
        }
        long inputBytes = Files.size(item.getSourcePath());
        String currentInputSha = computeSha256Streaming(item.getSourcePath());
        if (item.getInputSha256() != null && !item.getInputSha256().isBlank() && !currentInputSha.equalsIgnoreCase(item.getInputSha256())) {
            log.error("Input SHA-256 mismatch at {} for file {} in job {}: expected={}, actual={}",
                    stage, item.getFileId(), jobId, item.getInputSha256(), currentInputSha);
            item.setStatus(ConversionStatus.FAILED);
            item.setProcessingStage("FAILED");
            item.setErrorMessage("We couldn't read this file. Check that it opens on your device.");
            throw new ConversionFailedException("We couldn't read this file. Check that it opens on your device.");
        }
        byte[] head = readBoundedPrefix(item.getSourcePath(), 200);
        log.info("Converter input verified [{}] job={}, fileId={}, file='{}', format={}->{}, size={} bytes, sha256={}, first200Bytes=\"{}\"",
                stage, jobId, item.getFileId(), item.getOriginalFileName(),
                item.getSourceFormat(), item.getTargetFormat(), inputBytes, currentInputSha, formatBytesPreview(head, 200));
    }

    private String formatBytesPreview(byte[] bytes, int maxBytes) {
        if (bytes == null || bytes.length == 0) {
            return "";
        }
        int len = Math.min(bytes.length, maxBytes);
        boolean hasBom = len >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF;
        int offset = hasBom ? 3 : 0;
        String text = new String(bytes, offset, Math.max(0, len - offset), java.nio.charset.StandardCharsets.UTF_8)
                .replace("\r", "\\r")
                .replace("\n", "\\n")
                .replace("\t", "\\t");
        return hasBom ? "[UTF8-BOM]" + text : text;
    }

    private String computeSha256Streaming(Path path) {
        if (path == null || !Files.exists(path)) return "";
        try (InputStream is = Files.newInputStream(path)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) {
                md.update(buf, 0, n);
            }
            return HexFormat.of().formatHex(md.digest());
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * Combines multiple ordered image items targeting the same document format (pdf, docx, or pptx)
     * into a single multi-page/multi-slide output item while keeping non-image or differently targeted
     * items intact in upload order.
     */
    private List<FileJobItem> collapseCombinedImageItems(List<FileJobItem> jobFiles, Path jobDir, String jobId) {
        Map<String, List<FileJobItem>> imageGroups = new LinkedHashMap<>();
        for (FileJobItem item : jobFiles) {
            String src = ConversionFormat.normalizeExtension(item.getSourceFormat());
            String tgt = ConversionFormat.normalizeExtension(item.getTargetFormat());
            if (com.code.acklet.converter.engine.ImageDocumentEngine.SUPPORTED_INPUTS.contains(src)
                    && com.code.acklet.converter.engine.ImageDocumentEngine.SUPPORTED_OUTPUTS.contains(tgt)) {
                imageGroups.computeIfAbsent(tgt, k -> new ArrayList<>()).add(item);
            }
        }

        Set<String> mergedTargets = new HashSet<>();
        for (Map.Entry<String, List<FileJobItem>> e : imageGroups.entrySet()) {
            if (e.getValue().size() > 1) {
                mergedTargets.add(e.getKey());
            }
        }
        if (mergedTargets.isEmpty()) {
            return jobFiles;
        }

        List<FileJobItem> collapsed = new ArrayList<>();
        Set<String> emittedTargets = new HashSet<>();
        for (FileJobItem item : jobFiles) {
            String src = ConversionFormat.normalizeExtension(item.getSourceFormat());
            String tgt = ConversionFormat.normalizeExtension(item.getTargetFormat());
            if (com.code.acklet.converter.engine.ImageDocumentEngine.SUPPORTED_INPUTS.contains(src)
                    && mergedTargets.contains(tgt)) {
                if (emittedTargets.add(tgt)) {
                    List<FileJobItem> group = imageGroups.get(tgt);
                    log.info("Combining {} ordered images into combined-images.{} for job {}", group.size(), tgt, jobId);
                    FileJobItem first = group.get(0);
                    String combinedId = UUID.randomUUID().toString().substring(0, 8);
                    String combinedName = "combined-images." + tgt;
                    Path combinedOutputPath = jobDir.resolve("out-" + combinedId + "-" + combinedName);

                    List<Path> paths = new ArrayList<>(group.size());
                    List<String> formats = new ArrayList<>(group.size());
                    long totalBytes = 0L;
                    for (FileJobItem gItem : group) {
                        paths.add(gItem.getSourcePath());
                        formats.add(gItem.getSourceFormat());
                        totalBytes += gItem.getSizeBytes();
                    }

                    collapsed.add(FileJobItem.builder()
                            .fileId(combinedId)
                            .originalFileName(combinedName)
                            .sanitizedFileName(combinedName)
                            .sourceFormat(first.getSourceFormat())
                            .targetFormat(tgt)
                            .sizeBytes(totalBytes)
                            .inputSha256(first.getInputSha256())
                            .status(ConversionStatus.PENDING)
                            .processingStage("VALIDATING")
                            .progress(0)
                            .attempts(1)
                            .tier("stable")
                            .runtime("server")
                            .downloadUrl("/api/file-converter/jobs/" + jobId + "/files/" + combinedId)
                            .fidelityLevel("high")
                            .fidelityReasons(new ArrayList<>(List.of("Combined " + group.size() + " images in exact order")))
                            .sourcePath(first.getSourcePath())
                            .combinedSourcePaths(paths)
                            .combinedSourceFormats(formats)
                            .outputPath(combinedOutputPath)
                            .build());
                }
            } else {
                collapsed.add(item);
            }
        }
        return collapsed;
    }
}

