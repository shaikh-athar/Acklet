package com.code.acklet.translate.service;

import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateTone;
import com.code.acklet.translate.util.TranslatePerfLogger;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * Java adapter for the local NLLB-200 CTranslate2 int8 CPU provider.
 * Manages a persistent loopback Python worker process so the Translator and Tokenizer
 * remain loaded once across jobs. Never logs document text or translations.
 */
@Slf4j
@Service("nllbCt2TranslationEngine")
@RequiredArgsConstructor
public class NllbCt2TranslationEngine implements TranslationEngine {

    private final TranslateProperties properties;
    private final ObjectMapper objectMapper;
    private final SentinelMasker masker = new SentinelMasker();

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    private final Object processLock = new Object();
    private Process workerProcess;
    private volatile String activeBaseUrl;
    private volatile Instant lastSuccessfulTranslationAt;

    @PreDestroy
    public void shutdown() {
        synchronized (processLock) {
            if (workerProcess != null) {
                workerProcess.destroyForcibly();
                workerProcess = null;
            }
            activeBaseUrl = null;
        }
    }

    @Override
    public String getActiveProviderName() {
        return "nllb_ct2";
    }

    @Override
    public boolean isReady() {
        Object ready = getHealthStatus().get("ready");
        return Boolean.TRUE.equals(ready);
    }

    @Override
    public Map<String, Object> getHealthStatus() {
        var nllb = properties.getNllb();
        Path resolvedModel = resolveRepoPath(nllb.getModelPath());
        boolean modelPresent = isModelFilesPresent(resolvedModel);
        boolean blocked = nllb.isCommercialMode() && !nllb.isLicenseCleared();

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("engine", "nllb_ct2");
        status.put("modelPath", resolvedModel.toString());
        status.put("quantization", "int8");
        status.put("threadCount", nllb.resolveThreads());
        status.put("maxSegmentTokens", nllb.getMaxSegmentTokens());
        status.put("commercialMode", nllb.isCommercialMode());
        status.put("licenseCleared", nllb.isLicenseCleared());
        status.put("lastSuccessfulTranslationAt",
                lastSuccessfulTranslationAt != null ? lastSuccessfulTranslationAt.toString() : null);

        if (blocked) {
            status.put("ready", false);
            status.put("modelLoaded", false);
            status.put("error", "NLLB-200 is licensed under CC-BY-NC-4.0 (non-commercial). Translation is blocked while NLLB_COMMERCIAL_MODE=true without license clearance.");
            return status;
        }

        if (!modelPresent && (nllb.getWorkerUrl() == null || nllb.getWorkerUrl().isBlank())) {
            status.put("ready", false);
            status.put("modelLoaded", false);
            status.put("error", "Converted NLLB model not found at " + resolvedModel + ". Run scripts/convert_nllb.py.");
            return status;
        }

        // Probe or start persistent loopback worker when model exists
        try {
            String baseUrl = ensureWorkerRunning(resolvedModel);
            HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/health"))
                    .timeout(Duration.ofSeconds(10))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            Map<String, Object> workerHealth = objectMapper.readValue(resp.body(), new TypeReference<>() {});
            status.putAll(workerHealth);
            if (lastSuccessfulTranslationAt != null && workerHealth.get("lastSuccessfulTranslationAt") == null) {
                status.put("lastSuccessfulTranslationAt", lastSuccessfulTranslationAt.toString());
            }
            return status;
        } catch (Exception ex) {
            status.put("ready", false);
            status.put("modelLoaded", false);
            status.put("error", "NLLB worker unavailable: " + ex.getMessage());
            return status;
        }
    }

    @Override
    public String buildDocumentContext(
            List<SegmentUnit> allSegments,
            String sourceLang,
            String targetLang,
            TranslateTone tone
    ) {
        // NLLB-200 uses src_lang + target_prefix directly without extra prompt summarization overhead
        return "";
    }

    public boolean isWorkerReadyOrStartable() {
        var nllb = properties.getNllb();
        if (nllb.getWorkerUrl() != null && !nllb.getWorkerUrl().isBlank()) return true;
        return isModelFilesPresent(resolveRepoPath(nllb.getModelPath()));
    }

    public String getActiveWorkerUrl() {
        String configuredUrl = properties.getNllb().getWorkerUrl();
        if (configuredUrl != null && !configuredUrl.isBlank()) {
            return configuredUrl.replaceAll("/+$", "");
        }
        synchronized (processLock) {
            if (workerProcess != null && workerProcess.isAlive() && activeBaseUrl != null) {
                return activeBaseUrl;
            }
        }
        return null;
    }

    /**
     * Calls the persistent Python PDF extractor (pdfplumber + fontTools Unicode CMap check +
     * 300 DPI pypdfium2 OCR fallback). Returns null if the worker cannot be started.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> detectPdfFastWithWorker(Path pdfPath, String fileSha256) {
        if (!isWorkerReadyOrStartable()) {
            return null;
        }
        try {
            String baseUrl = ensureWorkerRunning(resolveRepoPath(properties.getNllb().getModelPath()));
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("pdfPath", pdfPath.toAbsolutePath().toString());
            if (fileSha256 != null && !fileSha256.isBlank()) {
                payload.put("fileSha256", fileSha256);
            }
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/detect-pdf"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 400) {
                return null;
            }
            return objectMapper.readValue(resp.body(), new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("Fast PyMuPDF worker detection unavailable: {}", ex.getMessage());
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> extractPdfWithWorker(Path pdfPath, List<String> pdfboxPageTexts, boolean userApprovedCloudOcr) {
        return extractPdfWithWorker(pdfPath, pdfboxPageTexts, userApprovedCloudOcr, null, null);
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> extractPdfWithWorker(
            Path pdfPath,
            List<String> pdfboxPageTexts,
            boolean userApprovedCloudOcr,
            String expectedScript,
            Integer sampleMaxPages
    ) {
        return extractPdfWithWorker(pdfPath, pdfboxPageTexts, userApprovedCloudOcr, expectedScript, sampleMaxPages, null, null);
    }

    public Map<String, Object> extractPdfWithWorker(
            Path pdfPath,
            List<String> pdfboxPageTexts,
            boolean userApprovedCloudOcr,
            String expectedScript,
            Integer sampleMaxPages,
            Integer startPage,
            Integer endPage
    ) {
        if (!isWorkerReadyOrStartable()) {
            return null;
        }
        try {
            String baseUrl = ensureWorkerRunning(resolveRepoPath(properties.getNllb().getModelPath()));
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("pdfPath", pdfPath.toAbsolutePath().toString());
            if (pdfboxPageTexts != null) {
                payload.put("pdfboxPageTexts", pdfboxPageTexts);
            }
            payload.put("userApprovedCloudOcr", userApprovedCloudOcr && properties.isEnableCloudOcr());
            if (expectedScript != null && !expectedScript.isBlank()) {
                payload.put("expectedScript", expectedScript);
            }
            if (sampleMaxPages != null && sampleMaxPages > 0) {
                payload.put("sampleMaxPages", sampleMaxPages);
            }
            if (startPage != null && startPage > 0) {
                payload.put("startPage", startPage);
            }
            if (endPage != null && endPage > 0) {
                payload.put("endPage", endPage);
            }

            String json = objectMapper.writeValueAsString(payload);
            HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/extract-pdf"))
                    .timeout(Duration.ofSeconds(Math.max(60, properties.getTimeoutSeconds())))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 400) {
                return null;
            }
            return objectMapper.readValue(resp.body(), new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("Python pdfplumber/fontTools extraction unavailable, falling back to PDFBox: {}", ex.getMessage());
            return null;
        }
    }

    @Override
    public List<String> translateBatch(
            List<SegmentUnit> batch,
            String documentContext,
            Map<String, String> rollingEntities,
            String sourceLang,
            String targetLang,
            TranslateTone tone,
            Map<String, String> glossary
    ) {
        if (batch == null || batch.isEmpty()) {
            return List.of();
        }
        var nllb = properties.getNllb();
        if (nllb.isCommercialMode() && !nllb.isLicenseCleared()) {
            throw new IllegalStateException(
                    "NLLB_LICENSE_BLOCKED: NLLB-200 is non-commercial (CC-BY-NC-4.0). Commercial mode is enabled without license clearance.");
        }

        Path resolvedModel = resolveRepoPath(nllb.getModelPath());
        String baseUrl;
        try {
            baseUrl = ensureWorkerRunning(resolvedModel);
        } catch (Exception ex) {
            throw new IllegalStateException("NLLB_MODEL_MISSING: " + ex.getMessage(), ex);
        }

        // Mask structural tokens (code, URLs, paths, tags, placeholders) and locked glossary terms
        // using NLLB-safe numeric brackets [[8000]]+ so SentencePiece never drops sentinels.
        List<SentinelMasker.MaskedText> maskedItems = new ArrayList<>(batch.size());
        for (SegmentUnit seg : batch) {
            maskedItems.add(masker.maskNumeric(seg.getText() == null ? "" : seg.getText(), glossary, 8000));
        }

        boolean autoMixed = sourceLang != null && sourceLang.toLowerCase(Locale.ROOT).startsWith("auto");
        String fallbackSrc = "en";
        if (sourceLang != null && !sourceLang.isBlank()) {
            if (sourceLang.toLowerCase(Locale.ROOT).startsWith("auto:")) {
                String tail = sourceLang.substring("auto:".length()).trim();
                if (!tail.isBlank()) fallbackSrc = tail;
            } else if (!"auto".equalsIgnoreCase(sourceLang)) {
                fallbackSrc = sourceLang;
            }
        } else if (batch.get(0).getDetectedLanguage() != null) {
            fallbackSrc = batch.get(0).getDetectedLanguage();
        }

        // Group segment indices by source language (single group for uniform documents,
        // per-segment detected language for mixed-language documents)
        Map<String, List<Integer>> groupsBySrc = new LinkedHashMap<>();
        for (int idx = 0; idx < batch.size(); idx++) {
            SegmentUnit seg = batch.get(idx);
            String segSrc = fallbackSrc;
            if (autoMixed && seg.getDetectedLanguage() != null && !seg.getDetectedLanguage().isBlank()
                    && seg.getLanguageConfidence() >= 0.72) {
                segSrc = seg.getDetectedLanguage();
            }
            groupsBySrc.computeIfAbsent(segSrc, k -> new ArrayList<>()).add(idx);
        }

        String[] rawOut = new String[batch.size()];
        try {
            for (Map.Entry<String, List<Integer>> group : groupsBySrc.entrySet()) {
                String effectiveSrc = group.getKey();
                List<Integer> indices = group.getValue();
                List<String> segmentTexts = new ArrayList<>(indices.size());
                for (int idx : indices) {
                    segmentTexts.add(maskedItems.get(idx).masked());
                }

                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("segments", segmentTexts);
                payload.put("sourceLanguage", effectiveSrc);
                payload.put("targetLanguage", targetLang);
                payload.put("glossary", Map.of());
                payload.put("maxSegmentTokens", nllb.getMaxSegmentTokens());
                payload.put("batchSize", nllb.getBatchSize());
                payload.put("beamSize", Math.max(1, nllb.getBeamSize()));
                payload.put("maxNewTokensMult", nllb.getMaxNewTokensMult());
                payload.put("timeoutSeconds", properties.getTimeoutSeconds());

                String json = objectMapper.writeValueAsString(payload);
                HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/translate"))
                        .timeout(Duration.ofSeconds(Math.max(30, properties.getTimeoutSeconds())))
                        .header("Content-Type", "application/json; charset=utf-8")
                        .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                        .build();

                long tReq0 = System.currentTimeMillis();
                HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                long reqMs = System.currentTimeMillis() - tReq0;
                TranslatePerfLogger.text("WORKER_TRANSLATE_HTTP", "END", null, null, null, null,
                        effectiveSrc + "->" + targetLang,
                        "durationMs", reqMs, "segments", segmentTexts.size(), "status", resp.statusCode());
                Map<String, Object> body = objectMapper.readValue(resp.body(), new TypeReference<>() {});
                if (resp.statusCode() >= 400) {
                    String code = String.valueOf(body.getOrDefault("code", "TRANSLATION_FAILED"));
                    String msg = String.valueOf(body.getOrDefault("message", "NLLB translation failed."));
                    throw new IllegalStateException(code + ": " + msg);
                }

                Object rawList = body.get("translations");
                if (!(rawList instanceof List<?> list) || list.size() != indices.size()) {
                    throw new IllegalStateException("TRANSLATION_FAILED: Mismatched translation batch size from NLLB worker.");
                }
                for (int k = 0; k < indices.size(); k++) {
                    Object item = list.get(k);
                    rawOut[indices.get(k)] = item == null ? "" : String.valueOf(item);
                }
            }

            List<String> out = new ArrayList<>(batch.size());
            for (int idx = 0; idx < batch.size(); idx++) {
                String unmasked = masker.unmask(rawOut[idx], maskedItems.get(idx).tokenMap());
                out.add(masker.enforceGlossaryFallback(batch.get(idx).getText(), unmasked, glossary));
            }
            lastSuccessfulTranslationAt = Instant.now();
            return out;
        } catch (IllegalStateException ise) {
            throw ise;
        } catch (Exception ex) {
            throw new IllegalStateException("TRANSLATION_FAILED: NLLB worker request failed: " + ex.getMessage(), ex);
        }
    }

    private String ensureWorkerRunning(Path resolvedModel) throws Exception {
        String configuredUrl = properties.getNllb().getWorkerUrl();
        if (configuredUrl != null && !configuredUrl.isBlank()) {
            return configuredUrl.replaceAll("/+$", "");
        }

        synchronized (processLock) {
            if (workerProcess != null && workerProcess.isAlive() && activeBaseUrl != null) {
                return activeBaseUrl;
            }
            if (!isModelFilesPresent(resolvedModel)) {
                throw new IllegalStateException("Converted NLLB model not found at " + resolvedModel + ". Run scripts/convert_nllb.py.");
            }

            Path workerDir = resolveRepoPath("backend/translate-nllb");
            Path serverScript = workerDir.resolve("nllb_worker_server.py");
            if (!Files.exists(serverScript)) {
                throw new IllegalStateException("NLLB worker script missing at " + serverScript);
            }

            String pythonBin = resolvePythonExecutable(workerDir);
            ProcessBuilder pb = new ProcessBuilder(
                    pythonBin,
                    serverScript.toAbsolutePath().toString(),
                    "--host", "127.0.0.1",
                    "--port", "0"
            );
            pb.directory(workerDir.toFile());
            pb.redirectErrorStream(false);

            Map<String, String> env = pb.environment();
            env.put("NLLB_MODEL_PATH", resolvedModel.toAbsolutePath().toString());
            env.put("NLLB_THREADS", String.valueOf(properties.getNllb().resolveThreads()));
            env.put("NLLB_MAX_SEGMENT_TOKENS", String.valueOf(properties.getNllb().getMaxSegmentTokens()));
            env.put("NLLB_BATCH_SIZE", String.valueOf(properties.getNllb().getBatchSize()));
            env.put("NLLB_BEAM_SIZE", String.valueOf(Math.max(1, properties.getNllb().getBeamSize())));
            env.put("NLLB_POOL_SIZE", String.valueOf(Math.max(1, properties.getNllb().getPoolSize())));
            env.put("NLLB_MAX_NEW_TOKENS_MULT", String.valueOf(properties.getNllb().getMaxNewTokensMult()));
            env.put("NLLB_COMMERCIAL_MODE", String.valueOf(properties.getNllb().isCommercialMode()));
            env.put("NLLB_LICENSE_CLEARED", String.valueOf(properties.getNllb().isLicenseCleared()));

            workerProcess = pb.start();
            final Process spawned = workerProcess;
            Thread stderrForwarder = new Thread(() -> {
                try (BufferedReader errReader = new BufferedReader(
                        new InputStreamReader(spawned.getErrorStream(), StandardCharsets.UTF_8))) {
                    String errLine;
                    while ((errLine = errReader.readLine()) != null) {
                        TranslatePerfLogger.forwardPythonLine(errLine);
                    }
                } catch (Exception ignored) {
                }
            }, "acklet-nllb-stderr-log");
            stderrForwarder.setDaemon(true);
            stderrForwarder.start();
            BufferedReader reader = new BufferedReader(new InputStreamReader(workerProcess.getInputStream(), StandardCharsets.UTF_8));
            long deadline = System.currentTimeMillis() + TimeUnit.SECONDS.toMillis(45);
            while (System.currentTimeMillis() < deadline) {
                if (!workerProcess.isAlive()) {
                    throw new IllegalStateException("NLLB worker exited unexpectedly with code " + workerProcess.exitValue());
                }
                if (reader.ready()) {
                    String line = reader.readLine();
                    if (line != null && line.startsWith("READY port=")) {
                        String port = line.substring("READY port=".length()).trim();
                        activeBaseUrl = "http://127.0.0.1:" + port;
                        log.info("Started persistent NLLB CTranslate2 worker on {} (threads={})",
                                activeBaseUrl, properties.getNllb().resolveThreads());
                        return activeBaseUrl;
                    }
                }
                Thread.sleep(50);
            }
            workerProcess.destroyForcibly();
            workerProcess = null;
            throw new IllegalStateException("Timed out waiting for NLLB worker startup.");
        }
    }

    private String resolvePythonExecutable(Path workerDir) {
        String configured = properties.getNllb().getPythonExecutable();
        if (configured != null && !configured.isBlank()) {
            return configured;
        }
        Path venvPy = workerDir.resolve(".venv/bin/python");
        if (Files.isExecutable(venvPy)) {
            return venvPy.toAbsolutePath().toString();
        }
        return "python3";
    }

    private boolean isModelFilesPresent(Path modelDir) {
        if (modelDir == null || !Files.isDirectory(modelDir)) return false;
        boolean hasBin = Files.isRegularFile(modelDir.resolve("model.bin"));
        boolean hasTok = Files.isRegularFile(modelDir.resolve("tokenizer.json"))
                || Files.isRegularFile(modelDir.resolve("sentencepiece.bpe.model"));
        return hasBin && hasTok;
    }

    private Path resolveRepoPath(String rawPath) {
        Path p = Path.of(rawPath);
        if (p.isAbsolute()) return p.normalize();
        Path cwd = Path.of("").toAbsolutePath();
        // Check CWD, parent, and grandparent (for server/acklet test runs)
        List<Path> roots = List.of(cwd, cwd.getParent(), cwd.getParent() != null ? cwd.getParent().getParent() : cwd);
        for (Path root : roots) {
            if (root == null) continue;
            Path candidate = root.resolve(p).normalize();
            if (Files.exists(candidate)) {
                return candidate;
            }
        }
        // Default relative to repo root if running inside server/acklet
        if (cwd.endsWith("acklet") && cwd.getParent() != null && cwd.getParent().endsWith("server") && cwd.getParent().getParent() != null) {
            return cwd.getParent().getParent().resolve(p).normalize();
        }
        return cwd.resolve(p).normalize();
    }
}
