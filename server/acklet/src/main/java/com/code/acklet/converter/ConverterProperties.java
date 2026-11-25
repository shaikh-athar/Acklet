package com.code.acklet.converter;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.io.File;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * Configuration properties for the file converter engine.
 */
@Data
@Configuration
@ConfigurationProperties(prefix = "app.converter")
public class ConverterProperties {

    /**
     * Whether the converter engine is enabled.
     */
    private boolean enabled = true;

    /**
     * Maximum upload file size in bytes (default: 50MB = 52428800 bytes).
     */
    private long maxFileSizeBytes = 52_428_800L;

    /**
     * Maximum number of files in a single batch conversion job (default: 20).
     */
    private int maxFileCount = 20;

    /**
     * Working directory for temporary upload and converted files.
     */
    private String tempDir = "";

    /**
     * Conversion execution timeout in seconds (default: 120s).
     */
    private int timeoutSeconds = 120;

    /**
     * Path to LibreOffice home directory or binary.
     * If blank, JODConverter automatically detects the system LibreOffice installation.
     */
    private String libreofficePath = "";

    /**
     * Threshold in bytes above which synchronous requests are converted asynchronously (default: 5MB).
     */
    private long asyncThresholdBytes = 5_242_880L;

    /**
     * Time-to-live for completed conversion jobs in minutes before cleanup (default: 60 minutes).
     */
    private int jobTtlMinutes = 60;

    /**
     * Cron expression for scheduled temporary file cleanup (default: every 15 minutes).
     */
    private String cleanupCron = "0 */15 * * * *";

    /**
     * Whether to use fallback document generation when LibreOffice daemon is not available locally.
     * Default: false for strict production and unit tests; enabled in dev application.properties.
     */
    private boolean devFallback = false;

    /**
     * Port numbers for the local office manager process pool.
     */
    private int[] portNumbers = new int[]{2002, 2003, 2004, 2005};

    /**
     * Process pool size for conversion instances.
     */
    private int poolSize = 4;

    /**
     * Minimum text/structural similarity threshold for Beta pairs (default: 0.85).
     */
    private double betaSimilarityThreshold = 0.85;

    /**
     * Online platform integration credentials & endpoints (Google Drive, Microsoft OneDrive).
     */
    private PlatformsProperties platforms = new PlatformsProperties();

    @Data
    public static class PlatformsProperties {
        private GooglePlatformProperties google = new GooglePlatformProperties();
        private MicrosoftPlatformProperties microsoft = new MicrosoftPlatformProperties();
    }

    @Data
    public static class GooglePlatformProperties {
        private String clientId = "";
        private String clientSecret = "";
        private String redirectUri = "http://localhost:8080/api/file-converter/platforms/google/callback";
        private String authBaseUrl = "https://accounts.google.com/o/oauth2/v2/auth";
        private String tokenUrl = "https://oauth2.googleapis.com/token";
        private String driveApiBaseUrl = "https://www.googleapis.com";

        public boolean isConfigured() {
            return clientId != null && !clientId.isBlank()
                    && clientSecret != null && !clientSecret.isBlank();
        }
    }

    @Data
    public static class MicrosoftPlatformProperties {
        private String clientId = "";
        private String clientSecret = "";
        private String tenantId = "common";
        private String redirectUri = "http://localhost:8080/api/file-converter/platforms/microsoft/callback";
        private String authBaseUrl = "https://login.microsoftonline.com";
        private String graphApiBaseUrl = "https://graph.microsoft.com/v1.0";

        public boolean isConfigured() {
            return clientId != null && !clientId.isBlank()
                    && clientSecret != null && !clientSecret.isBlank();
        }
    }

    /**
     * Resolves the effective working directory path.
     */
    public Path resolveTempDirectory() {
        if (tempDir != null && !tempDir.isBlank()) {
            return Paths.get(tempDir);
        }
        return Paths.get(System.getProperty("java.io.tmpdir"), "acklet-converter");
    }
}

