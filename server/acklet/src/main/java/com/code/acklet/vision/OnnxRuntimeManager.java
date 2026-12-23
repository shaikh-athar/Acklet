package com.code.acklet.vision;

import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
@RequiredArgsConstructor
public class OnnxRuntimeManager {

    private final VisionProperties properties;
    private volatile OrtEnvironment env;
    private final Map<String, OrtSession> sessions = new ConcurrentHashMap<>();

    public OrtEnvironment getEnvironment() {
        if (env == null) {
            synchronized (this) {
                if (env == null) {
                    env = OrtEnvironment.getEnvironment();
                }
            }
        }
        return env;
    }

    public boolean isModelAvailable(String modelFilename) {
        return Files.isRegularFile(properties.resolveModelPath(modelFilename));
    }

    public OrtSession getSession(String modelFilename) throws OrtException {
        OrtSession existing = sessions.get(modelFilename);
        if (existing != null) {
            return existing;
        }
        synchronized (this) {
            existing = sessions.get(modelFilename);
            if (existing != null) {
                return existing;
            }
            Path modelPath = properties.resolveModelPath(modelFilename);
            if (!Files.isRegularFile(modelPath)) {
                throw new IllegalStateException("ONNX model file not found: " + modelPath.toAbsolutePath());
            }
            OrtEnvironment environment = getEnvironment();
            OrtSession.SessionOptions opts = new OrtSession.SessionOptions();
            int threads = Math.min(8, Math.max(2, Runtime.getRuntime().availableProcessors()));
            opts.setIntraOpNumThreads(threads);
            opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            long t0 = System.nanoTime();
            OrtSession session = environment.createSession(modelPath.toString(), opts);
            long loadMs = (System.nanoTime() - t0) / 1_000_000;
            log.info("Loaded ONNX session '{}' in {} ms (threads={})", modelFilename, loadMs, threads);
            sessions.put(modelFilename, session);
            return session;
        }
    }

    @PreDestroy
    public void close() {
        for (OrtSession s : sessions.values()) {
            try {
                s.close();
            } catch (Exception e) {
                log.warn("Failed closing ONNX session: {}", e.getMessage());
            }
        }
        sessions.clear();
        if (env != null) {
            try {
                env.close();
            } catch (Exception e) {
                log.warn("Failed closing ORT environment: {}", e.getMessage());
            }
        }
    }
}
