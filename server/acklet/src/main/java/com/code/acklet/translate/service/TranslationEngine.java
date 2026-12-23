package com.code.acklet.translate.service;

import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateTone;

import java.util.List;
import java.util.Map;

/**
 * Abstraction over local CTranslate2 (NLLB-200) or LLM translation engines.
 */
public interface TranslationEngine {

    /** Active provider identifier (e.g. "nllb_ct2", "gemini", "mistral", "none"). */
    String getActiveProviderName();

    /** Whether the configured engine is ready to serve requests. */
    boolean isReady();

    /** Structured health payload including modelLoaded, modelPath, quantization, threadCount, and last success. */
    default Map<String, Object> getHealthStatus() {
        return Map.of(
                "ready", isReady(),
                "engine", getActiveProviderName(),
                "modelLoaded", isReady()
        );
    }

    /**
     * Builds a compact context summary (topic, register, key entities) when supported by the engine.
     */
    String buildDocumentContext(List<SegmentUnit> allSegments, String sourceLang, String targetLang, TranslateTone tone);

    /**
     * Translates an ordered batch of segments.
     */
    List<String> translateBatch(
            List<SegmentUnit> batch,
            String documentContext,
            Map<String, String> rollingEntities,
            String sourceLang,
            String targetLang,
            TranslateTone tone,
            Map<String, String> glossary
    );
}
