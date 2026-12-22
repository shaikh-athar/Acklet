package com.code.acklet.wmremover;

import java.time.Instant;
import java.util.List;

public final class WmRemoverJobDto {

    private WmRemoverJobDto() {}

    public enum RemovalMode {
        INPAINT,
        SEMI_TRANSPARENT;

        public static RemovalMode from(String raw) {
            if (raw != null && (raw.trim().equalsIgnoreCase("semi-transparent") || raw.trim().equalsIgnoreCase("semi_transparent"))) {
                return SEMI_TRANSPARENT;
            }
            return INPAINT;
        }
    }

    public enum Sensitivity {
        LOW,
        MEDIUM,
        HIGH;

        public static Sensitivity from(String raw) {
            if (raw == null) return MEDIUM;
            return switch (raw.trim().toLowerCase()) {
                case "low" -> LOW;
                case "high" -> HIGH;
                default -> MEDIUM;
            };
        }
    }

    public enum JobStatus {
        PROCESSING,
        COMPLETED,
        FAILED
    }

    public record DetectedRegion(
            int x,
            int y,
            int width,
            int height,
            double confidence,
            String source // "ocr" | "edge" | "template" | "manual"
    ) {}

    public record DetectResponse(
            int imageWidth,
            int imageHeight,
            List<DetectedRegion> regions
    ) {}

    public record WmRemoverOptions(
            RemovalMode mode,
            Sensitivity sensitivity,
            boolean useOcr,
            String outputFormat // "original" | "png" | "jpg" | "webp"
    ) {}

    public record WmRemoverItemResponse(
            String fileId,
            String originalFilename,
            int width,
            int height,
            String outputFormat,
            JobStatus status,
            int progress,
            String resultUrl,
            String originalUrl,
            String maskUrl,
            List<DetectedRegion> detectedRegions,
            long processingMs,
            String methodUsed,
            boolean needsReview,
            String warning,
            String error
    ) {}

    public record WmRemoverJobResponse(
            String jobId,
            JobStatus status,
            int progress,
            int totalFiles,
            int completedFiles,
            int failedFiles,
            int qualityReviewCount,
            String mode,
            boolean useOcr,
            String outputFormat,
            Instant createdAt,
            Instant expiresAt,
            String zipUrl,
            List<WmRemoverItemResponse> items,
            String error
    ) {}
}
