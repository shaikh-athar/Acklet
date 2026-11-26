package com.code.acklet.converter;

import com.code.acklet.converter.engine.ConversionEngine;
import com.code.acklet.converter.engine.ConversionEntry;
import com.code.acklet.converter.engine.EngineRegistry;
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
        for (MultipartFile file : files) {
            if (file == null || file.isEmpty() || file.getSize() == 0) {
                throw new InvalidFileException("We couldn't read this file. Check that it opens on your device.");
            }
            String rawName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document";
            String sanitized = validator.sanitizeFilename(rawName);
            String ext = validator.extractExtension(sanitized);

            List<String> testedTargets = engineRegistry.getTestedEntriesForInput(ext)
                    .stream()
                    .map(com.code.acklet.converter.engine.ConversionEntry::getOutputType)
                    .distinct()
                    .toList();

            if (!testedTargets.contains(globalTarget)) {
                java.util.Optional<com.code.acklet.converter.engine.ConversionEntry> entryOpt = engineRegistry.findEntry(ext, globalTarget);
                if (entryOpt.isPresent()) {
                    String eng = entryOpt.get().getEngine();
                    if ("jodconverter".equalsIgnoreCase(eng) || "office-to-pdf".equalsIgnoreCase(eng) || "office-doc".equalsIgnoreCase(eng)) {
                        throw new UnsupportedFormatException(ext, globalTarget, "This format is not available right now. Try again soon.", testedTargets);
                    }
                }
                throw new UnsupportedFormatException(ext, globalTarget, "This conversion is not available right now. Choose another format.", testedTargets);
            }
        }

        String jobId = UUID.randomUUID().toString();
        Path jobDir = properties.resolveTempDirectory().resolve("batch-" + jobId);
        try {
            Files.createDirectories(jobDir);
        } catch (IOException e) {
            throw new ConversionFailedException("Could not initialize batch storage directory", e);
        }

        List<FileJobItem> jobFiles = new ArrayList<>();
        for (MultipartFile file : files) {
            if (file == null || file.isEmpty() || file.getSize() == 0) {
                throw new InvalidFileException("We couldn't read this file. Check that it opens on your device.");
            }

            ConversionFormat sourceFormat = validator.validateRequest(file, globalTarget);
            String rawName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document." + sourceFormat.getExtension();
            String sanitized = validator.sanitizeFilename(rawName);
            String fileId = UUID.randomUUID().toString().substring(0, 8);

            Path sourcePath = jobDir.resolve("in-" + fileId + "-" + sanitized);
            try {
                file.transferTo(sourcePath);
            } catch (IOException e) {
                throw new ConversionFailedException("Failed to stage uploaded file: " + rawName, e);
            }

            // Perform structural analysis on input file
            byte[] previewBytes;
            try {
                previewBytes = Files.readAllBytes(sourcePath);
            } catch (IOException e) {
                previewBytes = new byte[0];
            }
            if (previewBytes.length == 0) {
                throw new InvalidFileException("We couldn't read this file. Check that it opens on your device.");
            }

            // Perform signature and security check
            validator.validateSignatureAndEncryption(previewBytes, sourceFormat.getExtension());

            String inputSha256;
            try {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                inputSha256 = HexFormat.of().formatHex(md.digest(previewBytes));
            } catch (NoSuchAlgorithmException e) {
                inputSha256 = "";
            }

            StructureReport report = structureAnalyzer.analyze(previewBytes, sanitized, sourceFormat.getExtension());

            String baseName = sanitized.contains(".") ? sanitized.substring(0, sanitized.lastIndexOf('.')) : sanitized;
            String outFileName = baseName + "." + globalTarget;
            Path outputPath = jobDir.resolve("out-" + fileId + "-" + outFileName);

            var entryOpt = engineRegistry != null ? engineRegistry.findEntry(sourceFormat.getExtension(), globalTarget) : Optional.<ConversionEntry>empty();
            String tier = entryOpt.isPresent() && entryOpt.get().getTier() != null ? entryOpt.get().getTier() : "stable";
            String runtime = entryOpt.isPresent() && entryOpt.get().getRuntime() != null ? entryOpt.get().getRuntime() : "server";

            FileJobItem item = FileJobItem.builder()
                    .fileId(fileId)
                    .originalFileName(rawName)
                    .sanitizedFileName(outFileName)
                    .sourceFormat(sourceFormat.getExtension())
                    .targetFormat(globalTarget)
                    .sizeBytes(file.getSize())
                    .inputSha256(inputSha256)
                    .status(ConversionStatus.PENDING)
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

        if (jobFiles.isEmpty()) {
            throw new InvalidFileException("All uploaded files were empty or invalid.");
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
        if (messageProducer != null) {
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
            if (item.getStatus() == ConversionStatus.CANCELLED) {
                cancelled++;
                continue;
            }
            item.setStatus(ConversionStatus.PROCESSING);
            item.setProgress(20);
            String taskKey = batchJob.getJobId() + ":" + item.getFileId();
            runningTaskThreads.put(taskKey, Thread.currentThread());

            try {
                ConversionEngine engine = engineRegistry != null
                        ? engineRegistry.findEngineFor(item.getSourceFormat(), item.getTargetFormat())
                        : null;

                if (engine != null) {
                    engine.convert(
                            item.getSourcePath(),
                            item.getOutputPath(),
                            item.getSourceFormat(),
                            item.getTargetFormat(),
                            batchJob.getOptions(),
                            percent -> {
                                if (item.getStatus() != ConversionStatus.CANCELLED) {
                                    item.setProgress(percent);
                                }
                            }
                    );
                } else {
                    item.setProgress(50);
                    converterEngine.convert(
                            item.getSourcePath(),
                            item.getOutputPath(),
                            item.getTargetFormat(),
                            batchJob.getOptions()
                    );
                }

                if (item.getStatus() == ConversionStatus.CANCELLED || Thread.currentThread().isInterrupted()) {
                    Thread.interrupted();
                    cleanupItemOutput(item);
                    cancelled++;
                    continue;
                }

                if (Files.exists(item.getOutputPath())) {
                    item.setConvertedSizeBytes(Files.size(item.getOutputPath()));
                    // Multi-page image output is packaged into a ZIP archive
                    byte[] sig = new byte[4];
                    try (InputStream is = Files.newInputStream(item.getOutputPath())) {
                        int read = is.read(sig);
                        if (read == 4 && sig[0] == 0x50 && sig[1] == 0x4B && sig[2] == 0x03 && sig[3] == 0x04 && ("jpg".equals(item.getTargetFormat()) || "png".equals(item.getTargetFormat()))) {
                            String base = item.getOriginalFileName();
                            if (base != null && base.contains(".")) base = base.substring(0, base.lastIndexOf('.'));
                            if (base == null || base.isBlank()) base = "document";
                            item.setSanitizedFileName(base + ".zip");
                        }
                    } catch (Exception ignored) {}
                }
                validator.validateOutputWithContent(item.getSourcePath(), item.getOutputPath(), item.getTargetFormat());
                if ("pdf".equalsIgnoreCase(item.getTargetFormat())) {
                    item.setOutputPageCount(resolvePdfPageCount(item.getOutputPath()));
                }
                try {
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    item.setOutputSha256(HexFormat.of().formatHex(md.digest(Files.readAllBytes(item.getOutputPath()))));
                } catch (Exception ignored) {}
                if (item.getStatus() == ConversionStatus.CANCELLED) {
                    cleanupItemOutput(item);
                    cancelled++;
                    continue;
                }
                item.setProgress(100);
                item.setStatus(ConversionStatus.DONE);
                completed++;
            } catch (Exception e) {
                if (item.getStatus() == ConversionStatus.CANCELLED) {
                    Thread.interrupted();
                    cleanupItemOutput(item);
                    cancelled++;
                    continue;
                }
                log.error("Conversion failed for file in batch {}: {}", batchJob.getJobId(), e.getMessage());
                cleanupItemOutput(item);
                item.setConvertedSizeBytes(0);
                item.setOutputSha256(null);
                applyFailureDetails(item, e);
            } finally {
                runningTaskThreads.remove(taskKey);
            }

            int overallProgress = (int) (((double) (i + 1) / total) * 100);
            batchJob.setProgress(overallProgress);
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

    public Object getFileStructureModel(String jobId, String fileId) {
        FileJobItem item = getFileItem(jobId, fileId);
        if (item == null) {
            throw new JobNotFoundException("File not found in job: " + fileId);
        }
        return item.getDocumentModel() != null ? item.getDocumentModel() : item.getStructureReport();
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

        if (!Files.exists(item.getSourcePath()) || Files.size(item.getSourcePath()) == 0) {
            item.setStatus(ConversionStatus.FAILED);
            item.setErrorMessage("We couldn't read this file. Check that it opens on your device.");
            broadcastJobUpdate(batchJob);
            throw new ConversionFailedException("We couldn't read this file. Check that it opens on your device.");
        }

        long inputBytes = Files.size(item.getSourcePath());
        String currentInputSha;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            currentInputSha = HexFormat.of().formatHex(md.digest(Files.readAllBytes(item.getSourcePath())));
        } catch (Exception e) {
            currentInputSha = "";
        }

        if (item.getInputSha256() != null && !item.getInputSha256().isBlank() && !currentInputSha.equalsIgnoreCase(item.getInputSha256())) {
            log.error("Input SHA-256 mismatch for file {} in job {}: expected={}, actual={}",
                    fileId, jobId, item.getInputSha256(), currentInputSha);
            item.setStatus(ConversionStatus.FAILED);
            item.setErrorMessage("We couldn't read this file. Check that it opens on your device.");
            broadcastJobUpdate(batchJob);
            throw new ConversionFailedException("We couldn't read this file. Check that it opens on your device.");
        }

        if (item.getStatus() == ConversionStatus.CANCELLED) {
            cleanupItemOutput(item);
            return;
        }

        log.info("Starting conversion task: job={}, file={}, inputBytes={}, inputSha256={}, target={}",
                jobId, fileId, inputBytes, currentInputSha, item.getTargetFormat());

        long startMs = System.currentTimeMillis();
        item.setStatus(ConversionStatus.PROCESSING);
        item.setProgress(30);
        broadcastJobUpdate(batchJob);

        String taskKey = jobId + ":" + fileId;
        runningTaskThreads.put(taskKey, Thread.currentThread());
        try {
            ConversionEngine engine = engineRegistry != null
                    ? engineRegistry.findEngineFor(item.getSourceFormat(), item.getTargetFormat())
                    : null;

            if (engine != null) {
                engine.convert(
                        item.getSourcePath(),
                        item.getOutputPath(),
                        item.getSourceFormat(),
                        item.getTargetFormat(),
                        options != null ? options : batchJob.getOptions(),
                        percent -> {
                            if (item.getStatus() != ConversionStatus.CANCELLED) {
                                item.setProgress(percent);
                                broadcastJobUpdate(batchJob);
                            }
                        }
                );
            } else {
                item.setProgress(50);
                converterEngine.convert(
                        item.getSourcePath(),
                        item.getOutputPath(),
                        item.getTargetFormat(),
                        options != null ? options : batchJob.getOptions()
                );
            }

            if (item.getStatus() == ConversionStatus.CANCELLED || Thread.currentThread().isInterrupted()) {
                Thread.interrupted();
                cleanupItemOutput(item);
                updateBatchTerminalState(batchJob);
                broadcastJobUpdate(batchJob);
                return;
            }
        } finally {
            runningTaskThreads.remove(taskKey);
        }

        try {
            if (Files.exists(item.getOutputPath())) {
                byte[] sig = new byte[4];
                try (InputStream is = Files.newInputStream(item.getOutputPath())) {
                    int read = is.read(sig);
                    if (read == 4 && sig[0] == 0x50 && sig[1] == 0x4B && sig[2] == 0x03 && sig[3] == 0x04 && ("jpg".equals(item.getTargetFormat()) || "png".equals(item.getTargetFormat()))) {
                        String base = item.getOriginalFileName();
                        if (base != null && base.contains(".")) base = base.substring(0, base.lastIndexOf('.'));
                        if (base == null || base.isBlank()) base = "document";
                        item.setSanitizedFileName(base + ".zip");
                    }
                } catch (Exception ignored) {}
            }
            validator.validateOutputWithContent(item.getSourcePath(), item.getOutputPath(), item.getTargetFormat());
            if ("pdf".equalsIgnoreCase(item.getTargetFormat())) {
                item.setOutputPageCount(resolvePdfPageCount(item.getOutputPath()));
            }
            long outSize = Files.exists(item.getOutputPath()) ? Files.size(item.getOutputPath()) : 0;
            item.setConvertedSizeBytes(outSize);

            String outSha256;
            try {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                outSha256 = HexFormat.of().formatHex(md.digest(Files.readAllBytes(item.getOutputPath())));
            } catch (Exception e) {
                outSha256 = "";
            }
            item.setOutputSha256(outSha256);

            if (item.getStatus() == ConversionStatus.CANCELLED) {
                cleanupItemOutput(item);
                updateBatchTerminalState(batchJob);
                broadcastJobUpdate(batchJob);
                return;
            }

            long duration = System.currentTimeMillis() - startMs;
            item.setProgress(100);
            item.setStatus(ConversionStatus.DONE);
            log.info("Finished conversion task: job={}, file={}, outputBytes={}, outputSha256={}, duration={}ms",
                    jobId, fileId, outSize, outSha256, duration);
        } catch (Exception e) {
            if (item.getStatus() == ConversionStatus.CANCELLED) {
                Thread.interrupted();
                cleanupItemOutput(item);
                updateBatchTerminalState(batchJob);
                broadcastJobUpdate(batchJob);
                return;
            }
            log.warn("Output validation failed for file {} in job {}: {}", fileId, jobId, e.getMessage());
            cleanupItemOutput(item);
            item.setConvertedSizeBytes(0);
            item.setOutputSha256(null);
            applyFailureDetails(item, e);
            log.info("Status FAILED written: job={}, file={}", jobId, fileId);
        }

        updateBatchTerminalState(batchJob);
        broadcastJobUpdate(batchJob);
    }

    private void applyFailureDetails(FileJobItem item, Exception e) {
        item.setStatus(ConversionStatus.FAILED);
        String rawMsg = e.getMessage() != null ? e.getMessage() : "";
        String lower = rawMsg.toLowerCase(Locale.ROOT);
        String errCode = "TEMPORARY_FAILURE";
        String userMsg = "We couldn't finish this file. Try again.";
        if (lower.contains("find a table") || lower.contains("put in a spreadsheet")) {
            errCode = "NO_TABLE_FOUND";
            userMsg = "We couldn't find a table in this file, so there is nothing to put in a spreadsheet.";
        } else if (lower.contains("no selectable text")) {
            errCode = "NO_SELECTABLE_TEXT";
            userMsg = "This file has no selectable text, so this format can't be produced.";
        } else if (rawMsg.contains("UNSUPPORTED_PAIR")) {
            errCode = "UNSUPPORTED_PAIR";
            userMsg = "This format isn't available for this file yet. Choose another format.";
        } else if (lower.contains("enough text") || lower.contains("enough content") || lower.contains("at least one slide")) {
            errCode = "INSUFFICIENT_CONTENT";
            userMsg = rawMsg;
        } else if (lower.contains("password") || lower.contains("encrypt")) {
            errCode = "PASSWORD_PROTECTED";
            userMsg = "This file is password protected.";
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
}

