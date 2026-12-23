package com.code.acklet.translate.service;

import com.code.acklet.ai.provider.GeminiProvider;
import com.code.acklet.translate.config.TranslateProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

/**
 * OCR provider for scanned PDF pages.
 * Prefers multimodal Gemini Vision when configured, falls back to local Tesseract CLI if installed,
 * and otherwise reports an uncertain OCR result so QA flags the page transparently.
 */
@Slf4j
@Service
public class OcrService {

    public record OcrPageResult(String text, double confidence, boolean engineAvailable) {}

    private final TranslateProperties properties;

    @Autowired(required = false)
    private GeminiProvider geminiProvider;

    private volatile Boolean tesseractAvailable;

    public OcrService(TranslateProperties properties) {
        this.properties = properties;
    }

    public boolean isOcrReady() {
        return (geminiProvider != null && geminiProvider.isAvailable()) || isTesseractInstalled();
    }

    public OcrPageResult recognizePageImage(BufferedImage image) {
        if (image == null) {
            return new OcrPageResult("", 0.0, isOcrReady());
        }
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(image, "png", baos);
            byte[] pngBytes = baos.toByteArray();

            if (geminiProvider != null && geminiProvider.isAvailable()) {
                try {
                    String extracted = geminiProvider.extractTextFromImage(pngBytes, "image/png");
                    if (extracted != null && !extracted.isBlank()) {
                        return new OcrPageResult(extracted.trim(), 0.88, true);
                    }
                } catch (Exception ex) {
                    log.warn("Gemini Vision OCR fallback failed: {}", ex.getMessage());
                }
            }

            if (isTesseractInstalled()) {
                return runTesseract(pngBytes);
            }

            return new OcrPageResult("", 0.0, false);
        } catch (Exception e) {
            log.warn("OCR image processing failed: {}", e.getMessage());
            return new OcrPageResult("", 0.0, isOcrReady());
        }
    }

    private boolean isTesseractInstalled() {
        Boolean cached = this.tesseractAvailable;
        if (cached != null) return cached;
        try {
            Process p = new ProcessBuilder(properties.getTesseractPath(), "--version")
                    .redirectErrorStream(true)
                    .start();
            boolean finished = p.waitFor(3, TimeUnit.SECONDS);
            boolean ok = finished && p.exitValue() == 0;
            this.tesseractAvailable = ok;
            return ok;
        } catch (Exception e) {
            this.tesseractAvailable = false;
            return false;
        }
    }

    private OcrPageResult runTesseract(byte[] pngBytes) {
        Path tmpImg = null;
        try {
            tmpImg = Files.createTempFile("acklet-ocr-", ".png");
            Files.write(tmpImg, pngBytes);
            Process p = new ProcessBuilder(properties.getTesseractPath(), tmpImg.toAbsolutePath().toString(), "stdout", "--psm", "3")
                    .redirectErrorStream(true)
                    .start();
            String output;
            try (InputStream is = p.getInputStream()) {
                output = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            }
            boolean finished = p.waitFor(30, TimeUnit.SECONDS);
            if (finished && p.exitValue() == 0) {
                String cleaned = output.trim();
                double conf = cleaned.isEmpty() ? 0.30 : 0.80;
                return new OcrPageResult(cleaned, conf, true);
            }
        } catch (Exception e) {
            log.warn("Tesseract CLI OCR failed: {}", e.getMessage());
        } finally {
            if (tmpImg != null) {
                try { Files.deleteIfExists(tmpImg); } catch (Exception ignored) {}
            }
        }
        return new OcrPageResult("", 0.0, true);
    }
}
