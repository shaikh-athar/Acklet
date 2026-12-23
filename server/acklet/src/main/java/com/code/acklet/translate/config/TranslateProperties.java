package com.code.acklet.translate.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * Configuration properties for the Translate Files tool.
 */
@Data
@Configuration
@ConfigurationProperties(prefix = "app.translate")
public class TranslateProperties {

    private boolean enabled = true;

    /** Default translation engine: nllb_ct2 (local CPU int8) or llm. */
    private String translationEngine = "nllb_ct2";

    /** Maximum file size in bytes (default: 25 MB). */
    private long maxFileSizeBytes = 26_214_400L;

    /** Maximum number of files per batch job. */
    private int maxFileCount = 10;

    /** Maximum page count per multi-page file (PDF/DOCX/PPTX/ODT/EPUB/XLSX). */
    private int maxPages = 50;

    /** Maximum extracted character count per job. */
    private int maxCharsPerJob = 10_000_000;

    /** Maximum concurrent translation jobs accepted at once. */
    private int maxConcurrentJobs = 4;

    /** Maximum target languages processed simultaneously per file. */
    private int maxConcurrentTargetLanguages = 8;

    /** Per-target translation timeout in seconds (default: 1800s / 30 min). */
    private int timeoutSeconds = 1800;

    /** Retention window in minutes before uploaded and generated files are purged. */
    private int jobTtlMinutes = 30;

    /** Persist job-state.json every N completed pages (plus stage changes and completion). */
    private int statePersistEveryPages = 10;

    /** Cron expression for purging expired jobs. */
    private String cleanupCron = "0 */5 * * * *";

    /** Working directory for ephemeral translation files. */
    private String tempDir = "";

    /** Estimated USD cost per 1,000 source characters (for pre-flight estimation). */
    private double estimatedCostPer1kCharsUsd = 0.0;

    /**
     * Enables deterministic local fallback translation ONLY when explicitly requested in dev/test.
     * Never falls back to paid external APIs.
     */
    private boolean devFallback = false;

    /** Optional path to tesseract binary if installed on host. */
    private String tesseractPath = "tesseract";

    /** Enables cloud OCR ONLY when true AND user explicitly approves per job. */
    private boolean enableCloudOcr = false;

    /** Runs source -> target -> source round-trip semantic drift check as non-blocking QA warning. */
    private boolean roundTripCheckEnabled = true;

    /** Maximum recommended characters per subtitle line before flagging in QA. */
    private int subtitleMaxLineLength = 42;

    /** Default accuracy threshold below which languages are marked experimental. */
    private double defaultAccuracyThreshold = 0.78;

    /** Optional per-language accuracy thresholds (e.g. app.translate.accuracy-thresholds.hi=0.82). */
    private java.util.Map<String, Double> accuracyThresholds = new java.util.LinkedHashMap<>();

    /** Configuration for local NLLB-200 CTranslate2 int8 CPU engine. */
    private NllbProperties nllb = new NllbProperties();

    @Data
    public static class NllbProperties {
        /** Path to converted CTranslate2 NLLB model directory. */
        private String modelPath = "models/nllb-600m-ct2";

        /** CPU intra-op threads; 0 defaults to Runtime.getRuntime().availableProcessors(). */
        private int threads = 0;

        /** Max tokenizer tokens per segment before sentence-boundary splitting. */
        private int maxSegmentTokens = 256;

        /** CPU batch size for translate_batch (16 optimal from CPU sweep). */
        private int batchSize = 16;

        /** CTranslate2 beam size (configurable via NLLB_BEAM_SIZE; default tuned from benchmark). */
        private int beamSize = 1;

        /** Number of separate CTranslate2 model instances (1 + inter_threads=2 shares weights cleanly on 8 GB RAM). */
        private int poolSize = 1;

        /** Max decoding token multiplier relative to longest source sequence in batch. */
        private double maxNewTokensMult = 2.0;

        /**
         * CC-BY-NC-4.0 license guard: when true, NLLB-200 is blocked unless licenseCleared=true.
         */
        private boolean commercialMode = false;

        /** Explicit license clearance flag when commercialMode=true. */
        private boolean licenseCleared = false;

        /** Optional pre-running NLLB loopback worker URL (e.g. http://127.0.0.1:8091). */
        private String workerUrl = "";

        /** Optional explicit path to Python interpreter inside backend/translate-nllb/.venv. */
        private String pythonExecutable = "";

        public int resolveThreads() {
            if (threads > 0) return threads;
            int cores = Runtime.getRuntime().availableProcessors();
            // On 8-core M1 (4 P + 4 E cores), 6 threads measured fastest (13.27s vs 13.97s@4 & 16.90s@8) while leaving 2 cores free
            return cores >= 8 ? Math.max(4, Math.min(6, cores - 2)) : Math.max(1, cores - 1);
        }
    }

    public Path resolveTempDirectory() {
        if (tempDir != null && !tempDir.isBlank()) {
            return Paths.get(tempDir);
        }
        return Paths.get(System.getProperty("java.io.tmpdir"), "acklet-translate");
    }
}
