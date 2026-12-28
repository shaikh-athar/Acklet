package com.code.acklet.ai.provider;

import com.code.acklet.config.properties.AppProperties;
import dev.langchain4j.data.message.AiMessage;
import dev.langchain4j.data.message.ImageContent;
import dev.langchain4j.data.message.TextContent;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.model.googleai.GoogleAiGeminiChatModel;
import dev.langchain4j.model.output.Response;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Gemini AI provider for text generation, translation, and vision OCR.
 * Active only when app.ai.gemini.api-key is configured.
 */
@Slf4j
@Component
@Order(2)
@ConditionalOnProperty(name = "app.ai.gemini.api-key")
public class GeminiProvider implements AiProvider {

    private final GoogleAiGeminiChatModel model;
    private final AtomicBoolean available = new AtomicBoolean(true);

    public GeminiProvider(AppProperties appProperties) {
        String apiKey = appProperties.getAi().getGemini().getApiKey();
        String rawModel = appProperties.getAi().getGemini().getModel();
        String selectedModel = (rawModel != null && !rawModel.isBlank()) ? rawModel : "gemini-2.5-flash";

        if (apiKey == null || apiKey.isBlank()) {
            this.model = null;
            this.available.set(false);
            log.info("GeminiProvider initialized in disabled state (API key not configured).");
        } else {
            this.model = GoogleAiGeminiChatModel.builder()
                    .apiKey(apiKey)
                    .modelName(selectedModel)
                    .temperature(0.2)
                    .maxOutputTokens(8192)
                    .timeout(Duration.ofSeconds(90))
                    .build();
            log.info("GeminiProvider initialized with model: {}", selectedModel);
        }
    }

    @Override
    public String getProviderName() {
        return "gemini";
    }

    @Override
    public AiTaskType[] getSupportedTasks() {
        return AiTaskType.values();
    }

    @Override
    public String complete(String prompt, AiTaskType task) {
        if (model == null) {
            throw new AiProviderException("Gemini AI call failed: API key not configured");
        }
        try {
            String response = model.generate(prompt);
            available.set(true);
            return response;
        } catch (Exception e) {
            available.set(false);
            log.error("GeminiProvider failed for task {}: {}", task, e.getMessage());
            throw new AiProviderException("Gemini AI call failed: " + e.getMessage(), e);
        }
    }

    /**
     * Multimodal OCR helper for scanned document pages.
     * Never logs extracted text content.
     */
    public String extractTextFromImage(byte[] imageBytes, String mimeType) {
        if (model == null) {
            throw new AiProviderException("Gemini OCR call failed: API key not configured");
        }
        try {
            String b64 = Base64.getEncoder().encodeToString(imageBytes);
            UserMessage message = UserMessage.from(
                    TextContent.from("Transcribe all visible text in this scanned document page verbatim, preserving paragraph breaks and reading order. Output ONLY the transcribed text."),
                    ImageContent.from(b64, mimeType != null ? mimeType : "image/png")
            );
            Response<AiMessage> response = model.generate(message);
            available.set(true);
            return response != null && response.content() != null && response.content().text() != null
                    ? response.content().text()
                    : "";
        } catch (Exception e) {
            log.error("GeminiProvider OCR call failed: {}", e.getMessage());
            throw new AiProviderException("Gemini OCR call failed: " + e.getMessage(), e);
        }
    }

    @Override
    public boolean isAvailable() {
        return model != null && available.get();
    }
}
