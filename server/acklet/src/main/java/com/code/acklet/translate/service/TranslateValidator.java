package com.code.acklet.translate.service;

import com.code.acklet.converter.exception.InvalidFileException;
import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.model.TranslateFormat;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Validates uploaded files against size, extension, magic-byte signature, and security rules.
 */
@Component
@RequiredArgsConstructor
public class TranslateValidator {

    private static final Pattern ILLEGAL_CHARS = Pattern.compile("[\\\\/:*?\"<>|;`$&]");
    private static final Set<String> SENSITIVE_FILENAMES = Set.of(".env", ".gitignore", ".gitattributes", ".ds_store", "thumbs.db");

    private final TranslateProperties properties;

    public TranslateFormat validateFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidFileException("Uploaded file cannot be empty.");
        }
        if (file.getSize() > properties.getMaxFileSizeBytes()) {
            long mb = Math.max(1, properties.getMaxFileSizeBytes() / (1024 * 1024));
            throw new InvalidFileException(String.format(
                    "File \"%s\" exceeds the maximum allowed size of %d MB.",
                    sanitizeFilename(file.getOriginalFilename()), mb));
        }

        String rawName = file.getOriginalFilename();
        if (rawName == null || rawName.isBlank()) {
            throw new InvalidFileException("Uploaded file must have a valid filename.");
        }
        String lowerName = rawName.trim().toLowerCase(Locale.ROOT);
        if (SENSITIVE_FILENAMES.contains(lowerName) || lowerName.startsWith(".env.")
                || lowerName.endsWith(".pem") || lowerName.endsWith(".key") || lowerName.endsWith(".p12")) {
            throw new InvalidFileException("System or credential files are blocked for security.");
        }

        TranslateFormat format = TranslateFormat.fromFilename(rawName)
                .orElseThrow(() -> new InvalidFileException(
                        "Unsupported file format for \"" + sanitizeFilename(rawName) + "\". Supported: PDF, DOCX, PPTX, XLSX, MD, TXT, RTF, ODT, HTML, EPUB, SRT, VTT, CSV."));

        verifyMagicBytes(file, format);
        return format;
    }

    public String sanitizeFilename(String originalName) {
        if (originalName == null || originalName.isBlank()) {
            return "document";
        }
        String base = originalName.replace("\\", "/");
        if (base.contains("/")) {
            base = base.substring(base.lastIndexOf('/') + 1);
        }
        base = base.replaceAll("\\.{2,}", ".");
        base = ILLEGAL_CHARS.matcher(base).replaceAll("_").trim();
        if (base.isEmpty()) return "document";
        return base.length() > 140 ? base.substring(0, 140) : base;
    }

    private void verifyMagicBytes(MultipartFile file, TranslateFormat format) {
        byte[] head = new byte[16];
        int read;
        try (InputStream is = file.getInputStream()) {
            read = is.read(head);
        } catch (IOException e) {
            throw new InvalidFileException("Unable to read uploaded file bytes.");
        }
        if (read <= 0) {
            throw new InvalidFileException("Uploaded file is empty.");
        }

        switch (format) {
            case PDF -> {
                String sig = new String(head, 0, Math.min(read, 5), StandardCharsets.US_ASCII);
                if (!sig.startsWith("%PDF")) {
                    throw new InvalidFileException("File does not have a valid PDF signature (%PDF).");
                }
            }
            case DOCX, PPTX, XLSX, ODT, EPUB -> {
                if (read < 4 || head[0] != 'P' || head[1] != 'K') {
                    throw new InvalidFileException("File does not have a valid " + format.getDisplayName() + " archive signature.");
                }
            }
            case RTF -> {
                String sig = new String(head, 0, Math.min(read, 6), StandardCharsets.US_ASCII).trim();
                if (!sig.startsWith("{\\rtf")) {
                    throw new InvalidFileException("File does not have a valid RTF signature ({\\rtf).");
                }
            }
            default -> {
                // Text-based formats (MD, TXT, HTML, SRT, VTT, CSV)
            }
        }
    }
}
