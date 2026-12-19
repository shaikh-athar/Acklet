package com.code.acklet.wmremover;

import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.VisionCleanupScheduler;
import com.code.acklet.vision.VisionProperties;
import com.code.acklet.wmremover.WmRemoverJobDto.*;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.opencv.core.Mat;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Slf4j
@Service
@RequiredArgsConstructor
public class WmRemoverJobService implements VisionCleanupScheduler.ExpirableJobRegistry {

    private final VisionProperties properties;
    private final WmRemoverDetectService detectService;
    private final WmRemoverInpaintPipeline pipeline;
    private final VisionCleanupScheduler cleanupScheduler;

    private final Map<String, JobState> jobs = new ConcurrentHashMap<>();
    private ExecutorService executor;
    private Semaphore concurrencyGate;

    @PostConstruct
    public void init() {
        cleanupScheduler.register(this);
        int threads = Math.max(1, properties.getWorkerThreads());
        this.executor = Executors.newFixedThreadPool(threads, new ThreadFactory() {
            private final AtomicInteger n = new AtomicInteger(1);
            @Override
            public Thread newThread(Runnable r) {
                Thread t = new Thread(r, "acklet-wm-remover-" + n.getAndIncrement());
                t.setDaemon(true);
                return t;
            }
        });
        this.concurrencyGate = new Semaphore(Math.max(1, properties.getMaxConcurrentJobs()));
    }

    @PreDestroy
    public void shutdown() {
        if (executor != null) {
            executor.shutdownNow();
        }
    }

    public DetectResponse detect(MultipartFile image, MultipartFile template, boolean useOcr, Sensitivity sensitivity) throws IOException {
        if (image == null || image.isEmpty()) {
            throw new IllegalArgumentException("An image file is required for watermark detection.");
        }
        byte[] imgBytes = image.getBytes();
        ImageIoHelper.DecodedImage decoded = ImageIoHelper.readAndNormalize(imgBytes, properties);
        BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(decoded.image(), decoded.iccProfile());

        Mat imgMat = ImageIoHelper.bufferedImageToBgrMat(srgb);
        Mat tplMat = null;
        try {
            if (template != null && !template.isEmpty()) {
                ImageIoHelper.DecodedImage tplDec = ImageIoHelper.readAndNormalize(template.getBytes(), properties);
                BufferedImage tplSrgb = ImageIoHelper.toSrgbPreservingProfile(tplDec.image(), tplDec.iccProfile());
                tplMat = ImageIoHelper.bufferedImageToBgrMat(tplSrgb);
            }
            List<DetectedRegion> regions = detectService.detectWatermarks(imgMat, tplMat, useOcr, sensitivity);
            return new DetectResponse(decoded.width(), decoded.height(), regions);
        } finally {
            imgMat.release();
            if (tplMat != null) tplMat.release();
        }
    }

    public WmRemoverJobResponse createJob(
            List<MultipartFile> files,
            MultipartFile maskFile,
            List<DetectedRegion> regions,
            WmRemoverOptions options
    ) throws IOException {
        if (files == null || files.isEmpty()) {
            throw new IllegalArgumentException("At least one image is required.");
        }
        if (files.size() > properties.getMaxBatchFiles()) {
            throw new IllegalArgumentException("Maximum batch size is " + properties.getMaxBatchFiles() + " images.");
        }

        byte[] maskBytes = (maskFile != null && !maskFile.isEmpty()) ? maskFile.getBytes() : null;
        if (maskBytes != null) {
            ImageIoHelper.detectFormatByMagicBytes(maskBytes);
        }

        String jobId = UUID.randomUUID().toString();
        Path jobDir = properties.resolveTempDirectory().resolve("wm-" + jobId);
        Files.createDirectories(jobDir);

        Instant now = Instant.now();
        Instant expiresAt = now.plus(Duration.ofMinutes(properties.getRetentionMinutes()));

        List<ItemState> items = new ArrayList<>();
        List<byte[]> payloads = new ArrayList<>();
        for (int i = 0; i < files.size(); i++) {
            MultipartFile mf = files.get(i);
            byte[] bytes = mf.getBytes();
            if (bytes.length > properties.getMaxFileSizeBytes()) {
                VisionCleanupScheduler.deleteDirectoryQuietly(jobDir);
                throw new IllegalArgumentException("File '" + sanitizeFilename(mf.getOriginalFilename()) + "' exceeds max size.");
            }
            String fmt = ImageIoHelper.detectFormatByMagicBytes(bytes);
            String fileId = "f-" + (i + 1);
            items.add(new ItemState(fileId, sanitizeFilename(mf.getOriginalFilename()), fmt));
            payloads.add(bytes);
        }

        JobState state = new JobState(jobId, jobDir, options, maskBytes, regions, items, now, expiresAt);
        jobs.put(jobId, state);

        executor.submit(() -> executeJob(state, payloads));
        return toResponse(state);
    }

    private void executeJob(JobState state, List<byte[]> payloads) {
        boolean acquired = false;
        try {
            concurrencyGate.acquire();
            acquired = true;
            state.status = JobStatus.PROCESSING;

            if (state.options.mode() == RemovalMode.SEMI_TRANSPARENT && payloads.size() > 1) {
                try {
                    List<WmRemoverInpaintPipeline.ProcessedResult> batchRes = pipeline.processBatch(
                            payloads, state.maskBytes, state.regions, state.options
                    );
                    for (int i = 0; i < state.items.size(); i++) {
                        saveItemResult(state, state.items.get(i), batchRes.get(i));
                    }
                    payloads.clear();
                } catch (Exception e) {
                    log.warn("Batch semi-transparent processing failed for job={}: {}", state.jobId, e.getMessage());
                    for (ItemState item : state.items) {
                        item.status = JobStatus.FAILED;
                        item.error = e.getMessage();
                    }
                }
            } else {
                for (int i = 0; i < state.items.size(); i++) {
                    ItemState item = state.items.get(i);
                    byte[] bytes = payloads.get(i);
                    payloads.set(i, null);
                    item.status = JobStatus.PROCESSING;
                    try {
                        WmRemoverInpaintPipeline.ProcessedResult res = pipeline.processSingle(
                                bytes, state.maskBytes, state.regions, state.options
                        );
                        saveItemResult(state, item, res);
                    } catch (Exception e) {
                        log.warn("Watermark removal failed for job={} file={}: {}", state.jobId, item.fileId, e.getMessage());
                        item.status = JobStatus.FAILED;
                        item.error = e.getMessage() != null ? e.getMessage() : "Processing failed";
                    }
                }
            }

            if (state.items.size() > 1) {
                buildZipArchive(state);
            }

            long completed = state.items.stream().filter(it -> it.status == JobStatus.COMPLETED).count();
            state.status = (completed == 0) ? JobStatus.FAILED : JobStatus.COMPLETED;
            if (completed == 0) {
                state.error = state.items.stream().map(it -> it.error).filter(Objects::nonNull).findFirst().orElse("All items failed");
            }
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            state.status = JobStatus.FAILED;
            state.error = "Job interrupted";
        } catch (Exception e) {
            log.error("Watermark job {} crashed: {}", state.jobId, e.getMessage(), e);
            state.status = JobStatus.FAILED;
            state.error = e.getMessage();
        } finally {
            if (acquired) {
                concurrencyGate.release();
            }
        }
    }

    private void saveItemResult(JobState state, ItemState item, WmRemoverInpaintPipeline.ProcessedResult res) throws IOException {
        Path itemDir = state.jobDir.resolve(item.fileId);
        Files.createDirectories(itemDir);

        Path origPath = itemDir.resolve("original.png");
        Path maskPath = itemDir.resolve("mask.png");
        Path resultPath = itemDir.resolve("result." + res.outputFormat());

        Files.write(origPath, res.originalPng());
        Files.write(maskPath, res.maskPng());
        Files.write(resultPath, res.resultBytes());

        item.width = res.width();
        item.height = res.height();
        item.outputFormat = res.outputFormat();
        item.detectedRegions = res.regionsUsed();
        item.processingMs = res.processingMs();
        item.methodUsed = res.methodUsed();
        item.warning = res.warning();
        item.originalPath = origPath;
        item.maskPath = maskPath;
        item.resultPath = resultPath;
        item.status = JobStatus.COMPLETED;
    }

    public WmRemoverJobResponse getJob(String jobId) {
        return toResponse(requireJob(jobId));
    }

    public Resource getFileResource(String jobId, String fileId, String variant) {
        JobState state = requireJob(jobId);
        ItemState item = state.items.stream()
                .filter(it -> it.fileId.equals(fileId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("File not found in job: " + fileId));

        Path target = switch (variant == null ? "result" : variant.toLowerCase()) {
            case "original" -> item.originalPath;
            case "mask" -> item.maskPath;
            default -> item.resultPath;
        };
        if (target == null || !Files.isRegularFile(target)) {
            throw new ResourceNotFoundException("File output not available yet.");
        }
        return new FileSystemResource(target);
    }

    public String getOutputFormat(String jobId, String fileId, String variant) {
        if ("original".equalsIgnoreCase(variant) || "mask".equalsIgnoreCase(variant)) {
            return "png";
        }
        JobState state = requireJob(jobId);
        return state.items.stream()
                .filter(it -> it.fileId.equals(fileId))
                .map(it -> it.outputFormat)
                .findFirst()
                .orElse("png");
    }

    public String getDownloadFilename(String jobId, String fileId) {
        JobState state = requireJob(jobId);
        ItemState item = state.items.stream()
                .filter(it -> it.fileId.equals(fileId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("File not found: " + fileId));
        return stripExtension(item.originalFilename) + "-cleaned." + item.outputFormat;
    }

    public Resource getZipResource(String jobId) {
        JobState state = requireJob(jobId);
        if (state.zipPath == null || !Files.isRegularFile(state.zipPath)) {
            throw new ResourceNotFoundException("ZIP archive not available for job: " + jobId);
        }
        return new FileSystemResource(state.zipPath);
    }

    public void deleteJob(String jobId) {
        JobState removed = jobs.remove(jobId);
        if (removed != null) {
            VisionCleanupScheduler.deleteDirectoryQuietly(removed.jobDir);
        }
    }

    @Override
    public int purgeExpiredJobs() {
        Instant now = Instant.now();
        int purged = 0;
        for (Map.Entry<String, JobState> entry : jobs.entrySet()) {
            if (entry.getValue().expiresAt.isBefore(now)) {
                JobState removed = jobs.remove(entry.getKey());
                if (removed != null) {
                    VisionCleanupScheduler.deleteDirectoryQuietly(removed.jobDir);
                    purged++;
                }
            }
        }
        return purged;
    }

    private void buildZipArchive(JobState state) throws IOException {
        Path zipPath = state.jobDir.resolve("watermark-removed-batch.zip");
        Set<String> used = new HashSet<>();
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(zipPath))) {
            for (ItemState item : state.items) {
                if (item.status == JobStatus.COMPLETED && item.resultPath != null && Files.isRegularFile(item.resultPath)) {
                    String name = stripExtension(item.originalFilename) + "-cleaned." + item.outputFormat;
                    while (!used.add(name)) {
                        name = stripExtension(item.originalFilename) + "-" + item.fileId + "-cleaned." + item.outputFormat;
                    }
                    zos.putNextEntry(new ZipEntry(name));
                    Files.copy(item.resultPath, zos);
                    zos.closeEntry();
                }
            }
        }
        state.zipPath = zipPath;
    }

    private JobState requireJob(String jobId) {
        JobState state = jobs.get(jobId);
        if (state == null) {
            throw new ResourceNotFoundException("Watermark remover job not found or expired: " + jobId);
        }
        return state;
    }

    private WmRemoverJobResponse toResponse(JobState state) {
        int total = state.items.size();
        int done = 0;
        int failed = 0;
        List<WmRemoverItemResponse> list = new ArrayList<>(total);
        for (ItemState it : state.items) {
            if (it.status == JobStatus.COMPLETED) done++;
            if (it.status == JobStatus.FAILED) failed++;
            String base = "/api/watermark-remover/jobs/" + state.jobId + "/files/" + it.fileId;
            boolean ready = it.status == JobStatus.COMPLETED;
            list.add(new WmRemoverItemResponse(
                    it.fileId,
                    it.originalFilename,
                    it.width,
                    it.height,
                    it.outputFormat,
                    it.status,
                    ready ? base + "?variant=result" : null,
                    ready ? base + "?variant=original" : null,
                    ready ? base + "?variant=mask" : null,
                    it.detectedRegions,
                    it.processingMs,
                    it.methodUsed,
                    it.warning,
                    it.error
            ));
        }
        int progress = total == 0 ? 0 : Math.round(((done + failed) * 100.0f) / total);
        if (state.status == JobStatus.COMPLETED || state.status == JobStatus.FAILED) {
            progress = 100;
        }
        String zipUrl = (state.zipPath != null && Files.isRegularFile(state.zipPath))
                ? "/api/watermark-remover/jobs/" + state.jobId + "/zip"
                : null;

        return new WmRemoverJobResponse(
                state.jobId,
                state.status,
                progress,
                total,
                done,
                failed,
                state.options.mode().name().toLowerCase(),
                state.options.useOcr(),
                state.options.outputFormat(),
                state.createdAt,
                state.expiresAt,
                zipUrl,
                list,
                state.error
        );
    }

    private static String sanitizeFilename(String raw) {
        if (raw == null || raw.isBlank()) return "image.png";
        String name = Path.of(raw).getFileName().toString().replaceAll("[^a-zA-Z0-9._-]", "_");
        return name.isBlank() ? "image.png" : name;
    }

    private static String stripExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot > 0 ? filename.substring(0, dot) : filename;
    }

    private static final class JobState {
        final String jobId;
        final Path jobDir;
        final WmRemoverOptions options;
        final byte[] maskBytes;
        final List<DetectedRegion> regions;
        final List<ItemState> items;
        final Instant createdAt;
        final Instant expiresAt;
        volatile JobStatus status = JobStatus.QUEUED;
        volatile Path zipPath;
        volatile String error;

        JobState(String jobId, Path jobDir, WmRemoverOptions options, byte[] maskBytes,
                 List<DetectedRegion> regions, List<ItemState> items, Instant createdAt, Instant expiresAt) {
            this.jobId = jobId;
            this.jobDir = jobDir;
            this.options = options;
            this.maskBytes = maskBytes;
            this.regions = regions;
            this.items = items;
            this.createdAt = createdAt;
            this.expiresAt = expiresAt;
        }
    }

    private static final class ItemState {
        final String fileId;
        final String originalFilename;
        volatile String outputFormat;
        volatile JobStatus status = JobStatus.QUEUED;
        volatile int width;
        volatile int height;
        volatile List<DetectedRegion> detectedRegions = List.of();
        volatile long processingMs;
        volatile String methodUsed;
        volatile String warning;
        volatile String error;
        volatile Path originalPath;
        volatile Path maskPath;
        volatile Path resultPath;

        ItemState(String fileId, String originalFilename, String outputFormat) {
            this.fileId = fileId;
            this.originalFilename = originalFilename;
            this.outputFormat = outputFormat;
        }
    }
}
