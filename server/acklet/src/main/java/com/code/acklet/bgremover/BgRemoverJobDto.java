package com.code.acklet.bgremover;

import java.time.Instant;
import java.util.List;

public final class BgRemoverJobDto {

    private BgRemoverJobDto() {}

    public enum QualityMode {
        FAST,
        PRECISE;

        public static QualityMode from(String raw) {
            if (raw != null && raw.trim().equalsIgnoreCase("precise")) {
                return PRECISE;
            }
            return FAST;
        }
    }

    public enum ModelChoice {
        AUTO,
        BIREFNET,
        U2NET;

        public static ModelChoice from(String raw) {
            if (raw == null) return AUTO;
            return switch (raw.trim().toLowerCase()) {
                case "birefnet", "birefnet-lite" -> BIREFNET;
                case "u2net", "u2netp" -> U2NET;
                default -> AUTO;
            };
        }
    }

    public enum BgType {
        TRANSPARENT,
        COLOR,
        GRADIENT,
        IMAGE;

        public static BgType from(String raw) {
            if (raw == null) return TRANSPARENT;
            return switch (raw.trim().toLowerCase()) {
                case "color", "solid" -> COLOR;
                case "gradient" -> GRADIENT;
                case "image", "custom" -> IMAGE;
                default -> TRANSPARENT;
            };
        }
    }

    public enum JobStatus {
        QUEUED,
        PROCESSING,
        COMPLETED,
        FAILED
    }

    public record BgRemoverOptions(
            QualityMode mode,
            ModelChoice model,
            boolean autoEdge,
            int edgeCleanup,
            boolean defringe,
            BgType bgType,
            String bgValue
    ) {
        public BgRemoverOptions(
                QualityMode mode,
                ModelChoice model,
                int edgeCleanup,
                boolean defringe,
                BgType bgType,
                String bgValue
        ) {
            this(mode, model, false, edgeCleanup, defringe, bgType, bgValue);
        }
    }

    public record BgRemoverItemResponse(
            String fileId,
            String originalFilename,
            int width,
            int height,
            JobStatus status,
            String resultUrl,
            String originalUrl,
            String foregroundUrl,
            long processingMs,
            String modelUsed,
            boolean needsEdgeReview,
            boolean faceDetected,
            int faceCenterX,
            int faceCenterY,
            String warning,
            String error
    ) {}

    public record BgRemoverJobResponse(
            String jobId,
            JobStatus status,
            int progress,
            int totalFiles,
            int completedFiles,
            int failedFiles,
            String mode,
            String model,
            boolean autoEdge,
            int edgeCleanup,
            boolean defringe,
            String bgType,
            String bgValue,
            Instant createdAt,
            Instant expiresAt,
            String zipUrl,
            List<BgRemoverItemResponse> items,
            String error
    ) {}
}
