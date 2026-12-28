package com.code.acklet.translate.service;

import com.code.acklet.ai.provider.AiProviderException;
import com.code.acklet.ai.provider.AiTaskType;
import com.code.acklet.ai.provider.ProviderRouter;
import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateTone;
import com.code.acklet.translate.service.SentinelMasker.MaskedText;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * LLM-backed translation engine using Acklet's LangChain4j ProviderRouter (Gemini / Mistral).
 * Translates in context-aware batches with whole-document brief, rolling entity memory,
 * and SentinelMasker protection. Never logs document or segment content.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class LlmTranslationEngine implements TranslationEngine {

    private final ProviderRouter providerRouter;
    private final TranslateProperties properties;
    private final SentinelMasker masker;
    private final ObjectMapper objectMapper;

    @Override
    public String getActiveProviderName() {
        String active = providerRouter.activeProviderName(AiTaskType.TRANSLATION);
        if (!"none".equals(active)) {
            return active;
        }
        return properties.isDevFallback() ? "dev-fallback" : "none";
    }

    @Override
    public boolean isReady() {
        String active = providerRouter.activeProviderName(AiTaskType.TRANSLATION);
        return !"none".equals(active) || properties.isDevFallback();
    }

    @Override
    public String buildDocumentContext(
            List<SegmentUnit> allSegments,
            String sourceLang,
            String targetLang,
            TranslateTone tone
    ) {
        if (allSegments == null || allSegments.isEmpty()) {
            return "General document.";
        }
        if ("none".equals(providerRouter.activeProviderName(AiTaskType.TRANSLATION))) {
            return String.format("Document with %d segments (%s -> %s, tone=%s).",
                    allSegments.size(), sourceLang, targetLang, tone.getId());
        }

        // Sample up to 6,000 characters across start, middle, and end for whole-document context
        StringBuilder sample = new StringBuilder();
        int step = Math.max(1, allSegments.size() / 12);
        for (int i = 0; i < allSegments.size() && sample.length() < 6000; i += step) {
            String t = allSegments.get(i).getText();
            if (t != null && !t.isBlank()) {
                sample.append(t.trim()).append("\n");
            }
        }

        String srcName = SupportedLanguages.find(sourceLang).map(SupportedLanguages.LanguageInfo::name).orElse(sourceLang);
        String tgtName = SupportedLanguages.find(targetLang).map(SupportedLanguages.LanguageInfo::name).orElse(targetLang);

        String prompt = """
                Analyze this document excerpt to prepare a compact translation brief (%s -> %s, tone: %s).
                Summarize in 3 concise bullet points:
                1. Subject domain and document type.
                2. Pronoun/gender/voice conventions to keep consistent across sections.
                3. Key recurring entities or domain terms (do not translate URLs or code identifiers).
                Keep response under 120 words. Plain text only.

                Excerpt:
                %s
                """.formatted(srcName, tgtName, tone.getId(), sample.toString());

        try {
            return providerRouter.route(prompt, AiTaskType.TRANSLATION).trim();
        } catch (AiProviderException ex) {
            log.warn("Context brief generation skipped due to provider failure: {}", ex.getMessage());
            return String.format("Document (%s -> %s, %d segments).", srcName, tgtName, allSegments.size());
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

        List<MaskedText> maskedItems = new ArrayList<>(batch.size());
        for (SegmentUnit seg : batch) {
            maskedItems.add(masker.mask(seg.getText(), glossary));
        }

        String activeProvider = providerRouter.activeProviderName(AiTaskType.TRANSLATION);
        if ("none".equals(activeProvider)) {
            if (!properties.isDevFallback()) {
                throw new IllegalStateException("TRANSLATION_ENGINE_UNAVAILABLE: No AI translation provider API key is configured (set GEMINI_API_KEY or MISTRAL_API_KEY).");
            }
            return runDeterministicFallback(batch, maskedItems, targetLang, glossary);
        }

        String tgtName = SupportedLanguages.find(targetLang)
                .map(info -> info.name() + " (" + info.code() + ")")
                .orElse(targetLang);

        List<Map<String, String>> inputPayload = new ArrayList<>(batch.size());
        for (int i = 0; i < batch.size(); i++) {
            SegmentUnit seg = batch.get(i);
            String segLang = seg.getDetectedLanguage() != null ? seg.getDetectedLanguage() : sourceLang;
            Map<String, String> item = new LinkedHashMap<>();
            item.put("id", seg.getId());
            item.put("lang", segLang);
            item.put("text", maskedItems.get(i).masked());
            inputPayload.add(item);
        }

        String payloadJson;
        String entitiesJson;
        try {
            payloadJson = objectMapper.writeValueAsString(inputPayload);
            entitiesJson = objectMapper.writeValueAsString(rollingEntities == null ? Map.of() : rollingEntities);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to serialize translation batch payload", e);
        }

        String prompt = buildBatchPrompt(tgtName, tone, documentContext, entitiesJson, payloadJson, batch.size());

        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                String raw = providerRouter.route(prompt, AiTaskType.TRANSLATION);
                ParsedBatch parsed = parseBatchResponse(raw, batch);
                if (parsed.entities() != null && rollingEntities != null) {
                    parsed.entities().forEach((k, v) -> {
                        if (k != null && !k.isBlank() && v != null && !v.isBlank() && rollingEntities.size() < 60) {
                            rollingEntities.putIfAbsent(k, v);
                        }
                    });
                }
                List<String> restored = new ArrayList<>(batch.size());
                for (int i = 0; i < batch.size(); i++) {
                    String rawTranslated = parsed.translations().get(i);
                    String unmasked = masker.unmask(rawTranslated, maskedItems.get(i).tokenMap());
                    restored.add(masker.enforceGlossaryFallback(batch.get(i).getText(), unmasked, glossary));
                }
                return restored;
            } catch (AiProviderException ex) {
                if (attempt == 1) {
                    throw new IllegalStateException("TRANSLATION_PROVIDER_FAILED: " + ex.getMessage(), ex);
                }
            } catch (Exception parseEx) {
                log.warn("Malformed translation JSON on attempt {}, retrying batchId-count={}", attempt + 1, batch.size());
                if (attempt == 1) {
                    throw new IllegalStateException("TRANSLATION_PARSE_FAILED: Model returned invalid structured JSON.", parseEx);
                }
            }
        }
        throw new IllegalStateException("TRANSLATION_FAILED: Unexpected translation pipeline exit.");
    }

    private String buildBatchPrompt(
            String targetLanguageLabel,
            TranslateTone tone,
            String documentContext,
            String entitiesJson,
            String segmentsJson,
            int batchCount
    ) {
        return """
                You are an expert document translator. Translate each segment accurately into %s.
                Tone instruction: %s
                Document context: %s
                Consistent terminology memory so far (JSON): %s

                CRITICAL RULES:
                1. Preserve all sentinel tokens like ⟦M0⟧, ⟦G1⟧ verbatim and in the right grammatical position. Never translate, drop, or alter sentinel tokens.
                2. Keep all numbers, dates, currency amounts, and list markers faithful to the source.
                3. Each segment has its detected source language ("lang") — handle mixed-language segments naturally; if a segment is already in %s, refine or keep it naturally in %s.
                4. Return ONLY valid JSON with no markdown fences or commentary, matching this exact schema:
                   {"translations":[{"id":"<exact id>","text":"<translated text>"}],"entities":{"<source entity>":"<consistent target>"}}
                5. The "translations" array MUST contain the exact same IDs in the exact same order (%d items).

                Input segments JSON:
                %s
                """.formatted(
                targetLanguageLabel,
                tone.getPromptInstruction(),
                documentContext == null ? "" : documentContext,
                entitiesJson,
                targetLanguageLabel,
                targetLanguageLabel,
                batchCount,
                segmentsJson
        );
    }

    private record ParsedBatch(List<String> translations, Map<String, String> entities) {}

    private ParsedBatch parseBatchResponse(String rawResponse, List<SegmentUnit> batch) throws Exception {
        String cleaned = stripMarkdownFences(rawResponse);
        JsonNode root = objectMapper.readTree(cleaned);
        JsonNode arr = root.get("translations");
        if (arr == null || !arr.isArray()) {
            throw new IllegalArgumentException("Missing translations array");
        }

        Map<String, String> byId = new LinkedHashMap<>();
        for (JsonNode item : arr) {
            String id = item.path("id").asText("");
            String text = item.path("text").asText("");
            if (!id.isBlank()) {
                byId.put(id, text);
            }
        }

        List<String> ordered = new ArrayList<>(batch.size());
        for (int i = 0; i < batch.size(); i++) {
            SegmentUnit seg = batch.get(i);
            String translated = byId.get(seg.getId());
            if (translated == null && i < arr.size()) {
                translated = arr.get(i).path("text").asText(null);
            }
            if (translated == null) {
                throw new IllegalArgumentException("Missing translation for segment index " + i);
            }
            ordered.add(translated);
        }

        Map<String, String> entities = new LinkedHashMap<>();
        JsonNode entitiesNode = root.get("entities");
        if (entitiesNode != null && entitiesNode.isObject()) {
            entitiesNode.fields().forEachRemaining(e -> {
                if (e.getValue().isTextual()) {
                    entities.put(e.getKey(), e.getValue().asText());
                }
            });
        }
        return new ParsedBatch(ordered, entities);
    }

    private String stripMarkdownFences(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.startsWith("```")) {
            s = s.replaceFirst("^```[a-zA-Z0-9_-]*\\s*", "");
            s = s.replaceFirst("\\s*```$", "");
        }
        int firstBrace = s.indexOf('{');
        int lastBrace = s.lastIndexOf('}');
        if (firstBrace >= 0 && lastBrace > firstBrace) {
            return s.substring(firstBrace, lastBrace + 1);
        }
        return s;
    }

    private List<String> runDeterministicFallback(
            List<SegmentUnit> batch,
            List<MaskedText> maskedItems,
            String targetLang,
            Map<String, String> glossary
    ) {
        List<String> out = new ArrayList<>(batch.size());
        for (int i = 0; i < batch.size(); i++) {
            String unmasked = masker.unmask(maskedItems.get(i).masked(), maskedItems.get(i).tokenMap());
            unmasked = masker.enforceGlossaryFallback(batch.get(i).getText(), unmasked, glossary);
            out.add(unmasked);
        }
        return out;
    }
}
