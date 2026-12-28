package com.code.acklet.translate.service;

import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateTone;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Config-driven translation engine router (defaults to {@code nllb_ct2}).
 * Never silently falls back to paid external LLM APIs when NLLB is selected.
 */
@Primary
@Service
@RequiredArgsConstructor
public class RoutingTranslationEngine implements TranslationEngine {

    private final TranslateProperties properties;
    private final NllbCt2TranslationEngine nllbEngine;
    private final LlmTranslationEngine llmEngine;

    private TranslationEngine activeDelegate() {
        String configured = properties.getTranslationEngine();
        if (configured != null && "llm".equalsIgnoreCase(configured.trim())) {
            return llmEngine;
        }
        return nllbEngine;
    }

    @Override
    public String getActiveProviderName() {
        return activeDelegate().getActiveProviderName();
    }

    @Override
    public boolean isReady() {
        return activeDelegate().isReady();
    }

    @Override
    public Map<String, Object> getHealthStatus() {
        return activeDelegate().getHealthStatus();
    }

    @Override
    public String buildDocumentContext(List<SegmentUnit> allSegments, String sourceLang, String targetLang, TranslateTone tone) {
        return activeDelegate().buildDocumentContext(allSegments, sourceLang, targetLang, tone);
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
        return activeDelegate().translateBatch(batch, documentContext, rollingEntities, sourceLang, targetLang, tone, glossary);
    }
}
