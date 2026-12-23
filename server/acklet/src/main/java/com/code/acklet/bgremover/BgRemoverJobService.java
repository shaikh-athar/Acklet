package com.code.acklet.bgremover;

import com.code.acklet.bgremover.BgRemoverJobDto.*;
import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.VisionCleanupScheduler;
import com.code.acklet.vision.VisionProperties;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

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
public class BgRemoverJobService implements VisionCleanupScheduler.ExpirableJobRegistry {

    private final VisionProperties properties;
    private final BgRemoverPipeline pipeline;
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
                Thread t = new Thread(r, "acklet-bg-remover-" + n.getAndIncrement());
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

    public BgRemoverJobResponse createJob(List<MultipartFile> files, MultipartFile bgImage, BgRemoverOptions options) throws IOException {
        return createJob(files, bgImage, null, null, null, options);
    }

    public BgRemoverJobResponse createJob(List<MultipartFile> files, MultipartFile bgImage, MultipartFile maskFile, BgRemoverOptions options) throws IOException {
        return createJob(files, bgImage, maskFile, null, null, options);
    }

    public BgRemoverJobResponse createJob(
            List<MultipartFile> files,
            MultipartFile bgImage,
            MultipartFile maskFile,
            List<MultipartFile> perImageMaskFiles,
            List<BgRemoverOptions> perImageOptions,
            BgRemoverOptions options
    ) throws IOException {
        if (files == null || files.isEmpty()) {
            throw new IllegalArgumentException("At least one image is required.");
        }
        if (files.size() > properties.getMaxBatchFiles()) {
            throw new IllegalArgumentException("Maximum batch size is " + properties.getMaxBatchFiles() + " images.");
        }

        byte[] bgImageBytes = (bgImage != null && !bgImage.isEmpty()) ? bgImage.getBytes() : null;
        if (bgImageBytes != null) {
            ImageIoHelper.detectFormatByMagicBytes(bgImageBytes);
        }
        byte[] customMaskBytes = (maskFile != null && !maskFile.isEmpty()) ? maskFile.getBytes() : null;
        if (customMaskBytes != null) {
            ImageIoHelper.detectFormatByMagicBytes(customMaskBytes);
        }

        List<byte[]> perImageMasks = null;
        if (perImageMaskFiles != null) {
            perImageMasks = new ArrayList<>(files.size());
            for (int i = 0; i < files.size(); i++) {
                MultipartFile mf = i < perImageMaskFiles.size() ? perImageMaskFiles.get(i) : null;
                byte[] mb = (mf != null && !mf.isEmpty()) ? mf.getBytes() : null;
                if (mb != null) ImageIoHelper.detectFormatByMagicBytes(mb);
                perImageMasks.add(mb);
            }
        }

        String jobId = UUID.randomUUID().toString();
        Path jobDir = properties.resolveTempDirectory().resolve("bg-" + jobId);
        Files.createDirectories(jobDir);

        Instant now = Instant.now();
        Instant expiresAt = now.plus(Duration.ofMinutes(properties.getRetentionMinutes()));

        List<ItemState> items = new ArrayList<>();
        List<byte[]> rawPayloads = new ArrayList<>();

        for (int i = 0; i < files.size(); i++) {
            MultipartFile mf = files.get(i);
            byte[] bytes = mf.getBytes();
            if (bytes.length > properties.getMaxFileSizeBytes()) {
                VisionCleanupScheduler.deleteDirectoryQuietly(jobDir);
                throw new IllegalArgumentException("File '" + sanitizeFilename(mf.getOriginalFilename()) + "' exceeds max size.");
            }
            ImageIoHelper.detectFormatByMagicBytes(bytes);
            String fileId = "f-" + (i + 1);
            items.add(new ItemState(fileId, sanitizeFilename(mf.getOriginalFilename())));
            rawPayloads.add(bytes);
        }

        JobState state = new JobState(jobId, jobDir, options, bgImageBytes, customMaskBytes, perImageMasks, perImageOptions, items, now, expiresAt);
        jobs.put(jobId, state);

        executor.submit(() -> executeJob(state, rawPayloads));
        return toResponse(state);
    }

    private void executeJob(JobState state, List<byte[]> rawPayloads) {
        boolean acquired = false;
        try {
            concurrencyGate.acquire();
            acquired = true;
            state.status = JobStatus.PROCESSING;

            int count = state.items.size();
            for (int i = 0; i < count; i++) {
                ItemState item = state.items.get(i);
                byte[] inputBytes = rawPayloads.get(i);
                rawPayloads.set(i, null); // Release raw upload bytes from heap ASAP
                item.status = JobStatus.PROCESSING;
                try {
                    final byte[] itemMask = (state.perImageMasks != null && i < state.perImageMasks.size())
                            ? state.perImageMasks.get(i)
                            : state.customMaskBytes;
                    final BgRemoverOptions itemOpts = (state.perImageOptions != null && i < state.perImageOptions.size() && state.perImageOptions.get(i) != null)
                            ? state.perImageOptions.get(i)
                            : state.options;
                    BgRemoverPipeline.ProcessedImages res = pipeline.process(inputBytes, state.bgImageBytes, itemMask, itemOpts);
                    Path itemDir = state.jobDir.resolve(item.fileId);
                    Files.createDirectories(itemDir);

                    Path origPath = itemDir.resolve("original.png");
                    Path fgPath = itemDir.resolve("foreground.png");
                    Path resultPath = itemDir.resolve("result.png");

                    Files.write(origPath, res.originalPng());
                    Files.write(fgPath, res.foregroundPng());
                    Files.write(resultPath, res.resultPng());

                    item.width = res.width();
                    item.height = res.height();
                    item.modelUsed = res.modelUsed();
                    item.processingMs = res.processingMs();
                    item.needsEdgeReview = res.needsEdgeReview();
                    item.faceDetected = res.faceDetected();
                    item.faceCenterX = res.faceCenterX();
                    item.faceCenterY = res.faceCenterY();
                    item.warning = res.warning();
                    item.originalPath = origPath;
                    item.foregroundPath = fgPath;
                    item.resultPath = resultPath;
                    item.status = JobStatus.COMPLETED;
                } catch (Exception e) {
                    log.warn("Background removal failed for job={} file={}: {}", state.jobId, item.fileId, e.getMessage());
                    item.status = JobStatus.FAILED;
                    item.error = e.getMessage() != null ? e.getMessage() : "Processing failed";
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
            log.error("Background remover job {} crashed: {}", state.jobId, e.getMessage(), e);
            state.status = JobStatus.FAILED;
            state.error = e.getMessage();
        } finally {
            if (acquired) {
                concurrencyGate.release();
            }
        }
    }

    public BgRemoverJobResponse recompositeJob(String jobId, BgType bgType, String bgValue, MultipartFile bgImage) throws IOException {
        JobState state = requireJob(jobId);
        if (state.status != JobStatus.COMPLETED) {
            throw new IllegalStateException("Job is not completed yet.");
        }
        byte[] bgBytes = (bgImage != null && !bgImage.isEmpty()) ? bgImage.getBytes() : state.bgImageBytes;
        if (bgBytes != null) {
            ImageIoHelper.detectFormatByMagicBytes(bgBytes);
        }

        state.options = new BgRemoverOptions(
                state.options.mode(),
                state.options.model(),
                state.options.autoEdge(),
                state.options.edgeCleanup(),
                state.options.defringe(),
                bgType,
                bgValue
        );
        if (bgImage != null && !bgImage.isEmpty()) {
            state.bgImageBytes = bgBytes;
        }

        for (ItemState item : state.items) {
            if (item.status == JobStatus.COMPLETED && item.foregroundPath != null && Files.exists(item.foregroundPath)) {
                byte[] fgBytes = Files.readAllBytes(item.foregroundPath);
                byte[] newResult = (bgType == BgType.TRANSPARENT)
                        ? fgBytes
                        : pipeline.recomposite(fgBytes, bgBytes, bgType, bgValue);
                Files.write(item.resultPath, newResult);
            }
        }

        if (state.items.size() > 1) {
            buildZipArchive(state);
        }
        return toResponse(state);
    }

    public BgRemoverJobResponse getJob(String jobId) {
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
            case "foreground", "fg" -> item.foregroundPath;
            default -> item.resultPath;
        };

        if (target == null || !Files.isRegularFile(target)) {
            throw new ResourceNotFoundException("File output not available yet.");
        }
        return new FileSystemResource(target);
    }

    public String getDownloadFilename(String jobId, String fileId) {
        JobState state = requireJob(jobId);
        ItemState item = state.items.stream()
                .filter(it -> it.fileId.equals(fileId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("File not found: " + fileId));
        String base = stripExtension(item.originalFilename);
        return base + "-no-bg.png";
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
        Path zipPath = state.jobDir.resolve("background-removed-batch.zip");
        Set<String> usedNames = new HashSet<>();
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(zipPath))) {
            for (ItemState item : state.items) {
                if (item.status == JobStatus.COMPLETED && item.resultPath != null && Files.isRegularFile(item.resultPath)) {
                    String name = stripExtension(item.originalFilename) + "-no-bg.png";
                    while (!usedNames.add(name)) {
                        name = stripExtension(item.originalFilename) + "-" + item.fileId + "-no-bg.png";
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
            throw new ResourceNotFoundException("Background remover job not found or expired: " + jobId);
        }
        return state;
    }

    private BgRemoverJobResponse toResponse(JobState state) {
        int total = state.items.size();
        int done = 0;
        int failed = 0;
        List<BgRemoverItemResponse> itemResponses = new ArrayList<>(total);
        for (ItemState it : state.items) {
            if (it.status == JobStatus.COMPLETED) done++;
            if (it.status == JobStatus.FAILED) failed++;

            String baseFileUrl = "/api/background-remover/jobs/" + state.jobId + "/files/" + it.fileId;
            boolean ready = it.status == JobStatus.COMPLETED;
            itemResponses.add(new BgRemoverItemResponse(
                    it.fileId,
                    it.originalFilename,
                    it.width,
                    it.height,
                    it.status,
                    ready ? baseFileUrl + "?variant=result" : null,
                    ready ? baseFileUrl + "?variant=original" : null,
                    ready ? baseFileUrl + "?variant=foreground" : null,
                    it.processingMs,
                    it.modelUsed,
                    it.needsEdgeReview,
                    it.faceDetected,
                    it.faceCenterX,
                    it.faceCenterY,
                    it.warning,
                    it.error
            ));
        }
        int progress = total == 0 ? 0 : Math.round(((done + failed) * 100.0f) / total);
        if (state.status == JobStatus.COMPLETED || state.status == JobStatus.FAILED) {
            progress = 100;
        }
        String zipUrl = (state.zipPath != null && Files.isRegularFile(state.zipPath))
                ? "/api/background-remover/jobs/" + state.jobId + "/zip"
                : null;

        return new BgRemoverJobResponse(
                state.jobId,
                state.status,
                progress,
                total,
                done,
                failed,
                state.options.mode().name().toLowerCase(),
                state.options.model().name().toLowerCase(),
                state.options.autoEdge(),
                state.options.edgeCleanup(),
                state.options.defringe(),
                state.options.bgType().name().toLowerCase(),
                state.options.bgValue(),
                state.createdAt,
                state.expiresAt,
                zipUrl,
                itemResponses,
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
        volatile BgRemoverOptions options;
        volatile byte[] bgImageBytes;
        volatile byte[] customMaskBytes;
        final List<byte[]> perImageMasks;
        final List<BgRemoverOptions> perImageOptions;
        final List<ItemState> items;
        final Instant createdAt;
        final Instant expiresAt;
        volatile JobStatus status = JobStatus.QUEUED;
        volatile Path zipPath;
        volatile String error;

        JobState(String jobId, Path jobDir, BgRemoverOptions options, byte[] bgImageBytes,
                 byte[] customMaskBytes, List<byte[]> perImageMasks, List<BgRemoverOptions> perImageOptions,
                 List<ItemState> items, Instant createdAt, Instant expiresAt) {
            this.jobId = jobId;
            this.jobDir = jobDir;
            this.options = options;
            this.bgImageBytes = bgImageBytes;
            this.customMaskBytes = customMaskBytes;
            this.perImageMasks = perImageMasks;
            this.perImageOptions = perImageOptions;
            this.items = items;
            this.createdAt = createdAt;
            this.expiresAt = expiresAt;
        }
    }

    private static final class ItemState {
        final String fileId;
        final String originalFilename;
        volatile JobStatus status = JobStatus.QUEUED;
        volatile int width;
        volatile int height;
        volatile long processingMs;
        volatile String modelUsed;
        volatile boolean needsEdgeReview;
        volatile boolean faceDetected;
        volatile int faceCenterX;
        volatile int faceCenterY;
        volatile String warning;
        volatile String error;
        volatile Path originalPath;
        volatile Path foregroundPath;
        volatile Path resultPath;

        ItemState(String fileId, String originalFilename) {
            this.fileId = fileId;
            this.originalFilename = originalFilename;
        }
    }
}
