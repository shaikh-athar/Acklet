package com.code.acklet.translate.util;

import com.code.acklet.translate.model.TranslateModels.OutputMode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.*;

/**
 * Structured, privacy-safe performance & timing logger separating [FILE] and [TEXT] channels.
 * Never logs raw document text, extracted paragraphs, glossary values, or translations.
 */
public final class TranslatePerfLogger {

    public static final Logger FILE_LOG = LoggerFactory.getLogger("acklet.translate.file");
    public static final Logger TEXT_LOG = LoggerFactory.getLogger("acklet.translate.text");
    public static final Logger SUMMARY_LOG = LoggerFactory.getLogger("acklet.translate.summary");

    private static final boolean VERBOSE =
            "true".equalsIgnoreCase(System.getenv("TRANSLATE_TIMING_VERBOSE"));

    private static final Set<String> FILE_STAGE_KEYS = Set.of(
            "UPLOAD", "PAGE_COUNT", "EXTRACTION", "QUALITY_GATE", "OCR", "PDF_BUILD", "FILE_BUILD", "VERIFICATION"
    );

    private TranslatePerfLogger() {}

    public static boolean isVerbose() {
        return VERBOSE;
    }

    public static String modeTag(OutputMode mode) {
        if (mode == OutputMode.TEXT_ONLY) return "TEXT_EXPORT";
        if (mode == OutputMode.PRESERVE_LAYOUT) return "PRESERVE_FILE";
        return "UNKNOWN";
    }

    public static void file(
            String stage,
            String event,
            OutputMode mode,
            String jobId,
            String taskId,
            String fileExt,
            String langPair,
            Object... kv
    ) {
        if (!FILE_LOG.isInfoEnabled()) return;
        FILE_LOG.info(format("FILE", stage, event, modeTag(mode), jobId, taskId, fileExt, langPair, kv));
    }

    public static void text(
            String stage,
            String event,
            OutputMode mode,
            String jobId,
            String taskId,
            String fileExt,
            String langPair,
            Object... kv
    ) {
        if (!TEXT_LOG.isInfoEnabled()) return;
        TEXT_LOG.info(format("TEXT", stage, event, modeTag(mode), jobId, taskId, fileExt, langPair, kv));
    }

    public static void forwardPythonLine(String rawLine) {
        if (rawLine == null || rawLine.isBlank()) return;
        if (rawLine.contains("[TRANSLATE][FILE]")) {
            FILE_LOG.info(rawLine);
        } else if (rawLine.contains("[TRANSLATE][TEXT]")) {
            TEXT_LOG.info(rawLine);
        } else if (rawLine.contains("[TRANSLATE][SUMMARY]")) {
            SUMMARY_LOG.info(rawLine);
        }
    }

    public static void summary(
            OutputMode mode,
            String jobId,
            String fileExt,
            String langPair,
            long totalWallMs,
            Long firstSseMs,
            Long firstPageMs,
            Map<String, Long> stageElapsedMs
    ) {
        if (!SUMMARY_LOG.isInfoEnabled()) return;
        long fileMs = 0;
        long textMs = 0;
        long sumMs = 0;
        Map<String, Long> safeStages = stageElapsedMs != null ? stageElapsedMs : Map.of();
        for (Map.Entry<String, Long> e : safeStages.entrySet()) {
            long ms = e.getValue() != null ? e.getValue() : 0L;
            sumMs += ms;
            if (FILE_STAGE_KEYS.contains(e.getKey().toUpperCase(Locale.ROOT))) {
                fileMs += ms;
            } else {
                textMs += ms;
            }
        }
        long denom = Math.max(1L, sumMs);
        StringBuilder sb = new StringBuilder();
        sb.append("[TRANSLATE][SUMMARY][BE]")
                .append(" mode=").append(modeTag(mode))
                .append(" jobId=").append(safe(jobId))
                .append(" fileExt=").append(safe(fileExt))
                .append(" langPair=").append(safe(langPair))
                .append(" totalMs=").append(totalWallMs)
                .append(" fileMs=").append(fileMs)
                .append(" textMs=").append(textMs)
                .append(" firstSseMs=").append(firstSseMs != null ? firstSseMs : -1)
                .append(" firstPageMs=").append(firstPageMs != null ? firstPageMs : -1);
        for (Map.Entry<String, Long> e : safeStages.entrySet()) {
            long ms = e.getValue() != null ? e.getValue() : 0L;
            double pct = Math.round((ms * 1000.0) / denom) / 10.0;
            sb.append(" | ").append(e.getKey().toLowerCase(Locale.ROOT))
                    .append('=').append(ms).append("ms(").append(pct).append("%)");
        }
        SUMMARY_LOG.info(sb.toString());
    }

    private static String format(
            String channel,
            String stage,
            String event,
            String mode,
            String jobId,
            String taskId,
            String fileExt,
            String langPair,
            Object... kv
    ) {
        StringBuilder sb = new StringBuilder(160);
        sb.append("[TRANSLATE][").append(channel).append("][BE]")
                .append(" mode=").append(mode)
                .append(" jobId=").append(safe(jobId))
                .append(" taskId=").append(safe(taskId))
                .append(" fileExt=").append(safe(fileExt))
                .append(" langPair=").append(safe(langPair))
                .append(" stage=").append(safe(stage))
                .append(" event=").append(safe(event));
        if (kv != null) {
            for (int i = 0; i + 1 < kv.length; i += 2) {
                Object k = kv[i];
                Object v = kv[i + 1];
                if (k == null || v == null) continue;
                sb.append(' ').append(k).append('=').append(v);
            }
        }
        return sb.toString();
    }

    private static String safe(String v) {
        return (v == null || v.isBlank()) ? "-" : v;
    }
}
