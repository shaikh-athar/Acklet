package com.code.acklet.vision;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.nio.file.Path;

@Data
@Configuration
@ConfigurationProperties(prefix = "app.vision")
public class VisionProperties {

    private long maxFileSizeBytes = 25L * 1024L * 1024L; // 25 MB
    private int maxDimensionPx = 8000;
    private long maxPixels = 64_000_000L;
    private int maxBatchFiles = 20;
    private int retentionMinutes = 5; // Safety fallback TTL; client deletes immediately upon fetch
    private int workerThreads = 2;
    private int maxConcurrentJobs = 4;
    private String modelsDir = "models";
    private String tempDir = "";

    public Path resolveTempDirectory() {
        if (tempDir != null && !tempDir.isBlank()) {
            return Path.of(tempDir);
        }
        return Path.of(System.getProperty("java.io.tmpdir"), "acklet-vision-jobs");
    }

    public Path resolveModelPath(String filename) {
        Path direct = Path.of(modelsDir, filename);
        if (direct.toFile().exists()) {
            return direct;
        }
        Path nested = Path.of("server", "acklet", modelsDir, filename);
        if (nested.toFile().exists()) {
            return nested;
        }
        return direct;
    }
}
