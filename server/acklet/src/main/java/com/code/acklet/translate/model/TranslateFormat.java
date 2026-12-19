package com.code.acklet.translate.model;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Supported document formats for Translate Files.
 */
public enum TranslateFormat {
    PDF("pdf", "PDF", "application/pdf", Set.of("pdf"), true, "IN_PLACE_LAYOUT"),
    DOCX("docx", "DOCX", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Set.of("docx"), true, "FULL_FIDELITY"),
    PPTX("pptx", "PPTX", "application/vnd.openxmlformats-officedocument.presentationml.presentation", Set.of("pptx"), true, "FULL_FIDELITY"),
    XLSX("xlsx", "XLSX", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", Set.of("xlsx"), true, "FULL_FIDELITY"),
    MD("md", "Markdown", "text/markdown", Set.of("md", "markdown"), false, "FULL_FIDELITY"),
    TXT("txt", "Plain Text", "text/plain", Set.of("txt"), false, "FULL_FIDELITY"),
    RTF("rtf", "RTF", "application/rtf", Set.of("rtf"), false, "FULL_FIDELITY"),
    ODT("odt", "ODT", "application/vnd.oasis.opendocument.text", Set.of("odt"), true, "FULL_FIDELITY"),
    HTML("html", "HTML", "text/html", Set.of("html", "htm"), false, "FULL_FIDELITY"),
    EPUB("epub", "EPUB", "application/epub+zip", Set.of("epub"), true, "FULL_FIDELITY"),
    SRT("srt", "SRT", "application/x-subrip", Set.of("srt"), false, "FULL_FIDELITY"),
    VTT("vtt", "VTT", "text/vtt", Set.of("vtt"), false, "FULL_FIDELITY"),
    CSV("csv", "CSV", "text/csv", Set.of("csv"), false, "FULL_FIDELITY");

    private final String extension;
    private final String displayName;
    private final String mimeType;
    private final Set<String> aliases;
    private final boolean pagedOrArchived;
    private final String modeBFidelityTier;

    TranslateFormat(
            String extension,
            String displayName,
            String mimeType,
            Set<String> aliases,
            boolean pagedOrArchived,
            String modeBFidelityTier
    ) {
        this.extension = extension;
        this.displayName = displayName;
        this.mimeType = mimeType;
        this.aliases = aliases;
        this.pagedOrArchived = pagedOrArchived;
        this.modeBFidelityTier = modeBFidelityTier;
    }

    public String getModeBFidelityTier() {
        return modeBFidelityTier;
    }

    public String getExtension() {
        return extension;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getMimeType() {
        return mimeType;
    }

    public Set<String> getAliases() {
        return aliases;
    }

    public boolean isPagedOrArchived() {
        return pagedOrArchived;
    }

    public static Optional<TranslateFormat> fromFilename(String filename) {
        if (filename == null || !filename.contains(".")) {
            return Optional.empty();
        }
        String ext = filename.substring(filename.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT).trim();
        return fromExtension(ext);
    }

    public static Optional<TranslateFormat> fromExtension(String ext) {
        if (ext == null || ext.isBlank()) {
            return Optional.empty();
        }
        String normalized = ext.toLowerCase(Locale.ROOT).trim().replaceFirst("^\\.", "");
        return Arrays.stream(values())
                .filter(f -> f.aliases.contains(normalized))
                .findFirst();
    }

    public static List<String> allExtensions() {
        return Arrays.stream(values()).map(TranslateFormat::getExtension).toList();
    }
}
