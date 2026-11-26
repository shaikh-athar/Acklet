package com.code.acklet.converter;

import lombok.Getter;

import java.util.*;

/**
 * Supported file formats and their valid conversion input/output pairs.
 * Canonical targets: pdf, docx, doc, odt, rtf, txt, md, html, xlsx, csv, pptx, jpg, png, webp, bmp, gif, tiff, svg, json, yaml, xml, srt, vtt, vcf, ods, odp
 */
@Getter
public enum ConversionFormat {

    // ── Word Processing Documents ──────────────────────────────
    DOCX("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Microsoft Word (.docx)", FormatFamily.DOCUMENT,
            Set.of("pdf", "odt", "rtf", "txt", "html", "md")),
    DOC("doc", "application/msword", "Microsoft Word 97-2004 (.doc)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "rtf", "txt", "html")),
    ODT("odt", "application/vnd.oasis.opendocument.text", "OpenDocument Text (.odt)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "doc", "rtf", "txt", "html")),
    RTF("rtf", "application/rtf", "Rich Text Format (.rtf)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "doc", "odt", "txt", "html")),
    TXT("txt", "text/plain", "Plain Text (.txt)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "html", "md")),
    MD("md", "text/markdown", "Markdown (.md)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "html", "txt")),
    HTML("html", "text/html", "HTML Document (.html)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "txt")),

    // ── Spreadsheets ──────────────────────────────────────────
    XLSX("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Microsoft Excel (.xlsx)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xls", "ods", "csv", "html")),
    XLS("xls", "application/vnd.ms-excel", "Microsoft Excel 97-2004 (.xls)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "ods", "csv", "html")),
    ODS("ods", "application/vnd.oasis.opendocument.spreadsheet", "OpenDocument Spreadsheet (.ods)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "xls", "csv", "html")),
    CSV("csv", "text/csv", "Comma-Separated Values (.csv)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "xls", "ods")),
    TSV("tsv", "text/tab-separated-values", "Tab-Separated Values (.tsv)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "xls", "ods", "csv")),

    // ── Presentations ─────────────────────────────────────────
    PPTX("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "Microsoft PowerPoint (.pptx)", FormatFamily.PRESENTATION,
            Set.of("pdf", "png", "jpg", "txt", "odt", "ppt", "odp")),
    PPT("ppt", "application/vnd.ms-powerpoint", "Microsoft PowerPoint 97-2004 (.ppt)", FormatFamily.PRESENTATION,
            Set.of("pdf", "pptx", "odp")),
    ODP("odp", "application/vnd.oasis.opendocument.presentation", "OpenDocument Presentation (.odp)", FormatFamily.PRESENTATION,
            Set.of("pdf", "pptx", "ppt")),

    // ── Graphics & Drawings ───────────────────────────────────
    ODG("odg", "application/vnd.oasis.opendocument.graphics", "OpenDocument Drawing (.odg)", FormatFamily.DRAWING,
            Set.of("pdf", "png", "svg")),

    // ── Output Targets & Media ────────────────────────────────
    PDF("pdf", "application/pdf", "Portable Document Format (.pdf)", FormatFamily.DOCUMENT,
            Set.of("docx", "doc", "odt", "rtf", "md", "html", "xlsx", "csv", "pptx", "txt", "png", "jpg", "webp")),
    PNG("png", "image/png", "PNG Image (.png)", FormatFamily.IMAGE,
            Set.of("jpg", "webp", "bmp", "pdf", "gif", "tiff", "ico")),
    JPG("jpg", "image/jpeg", "JPEG Image (.jpg)", FormatFamily.IMAGE,
            Set.of("png", "webp", "bmp", "pdf", "gif", "tiff", "ico")),
    WEBP("webp", "image/webp", "WebP Image (.webp)", FormatFamily.IMAGE,
            Set.of("png", "jpg", "pdf")),
    BMP("bmp", "image/bmp", "Bitmap Image (.bmp)", FormatFamily.IMAGE,
            Set.of("png", "jpg", "pdf")),
    GIF("gif", "image/gif", "GIF Image (.gif)", FormatFamily.IMAGE,
            Set.of("png", "jpg", "pdf")),
    TIFF("tiff", "image/tiff", "TIFF Image (.tiff)", FormatFamily.IMAGE,
            Set.of("png", "jpg", "pdf")),
    ICO("ico", "image/x-icon", "Icon (.ico)", FormatFamily.IMAGE,
            Set.of("png", "jpg", "pdf")),
    SVG("svg", "image/svg+xml", "Scalable Vector Graphics (.svg)", FormatFamily.IMAGE,
            Set.of("png", "pdf", "jpg")),

    // ── Structured Data ───────────────────────────────────────
    JSON("json", "application/json", "JSON Document (.json)", FormatFamily.DATA,
            Set.of("yaml", "xml", "csv")),
    YAML("yaml", "application/x-yaml", "YAML Document (.yaml)", FormatFamily.DATA,
            Set.of("json", "xml", "csv")),
    XML("xml", "application/xml", "XML Document (.xml)", FormatFamily.DATA,
            Set.of("json", "yaml", "csv")),

    // ── Subtitles & Contacts ──────────────────────────────────
    SRT("srt", "application/x-subrip", "SubRip Subtitle (.srt)", FormatFamily.SUBTITLE,
            Set.of("vtt", "txt")),
    VTT("vtt", "text/vtt", "WebVTT Subtitle (.vtt)", FormatFamily.SUBTITLE,
            Set.of("srt", "txt")),
    VCF("vcf", "text/vcard", "vCard (.vcf)", FormatFamily.DATA,
            Set.of("csv", "txt"));

    public enum FormatFamily {
        DOCUMENT,
        SPREADSHEET,
        PRESENTATION,
        DRAWING,
        IMAGE,
        DATA,
        SUBTITLE
    }

    private final String extension;
    private final String mimeType;
    private final String displayName;
    private final FormatFamily family;
    private final Set<String> targetExtensions;

    private static final Map<String, ConversionFormat> BY_EXTENSION = new HashMap<>();
    private static final Map<String, ConversionFormat> BY_MIME = new HashMap<>();

    static {
        for (ConversionFormat format : values()) {
            BY_EXTENSION.put(format.extension.toLowerCase(Locale.ROOT), format);
            BY_MIME.put(format.mimeType.toLowerCase(Locale.ROOT), format);
        }
        // Canonical Aliases
        BY_EXTENSION.put("jpeg", JPG);
        BY_EXTENSION.put("htm", HTML);
        BY_EXTENSION.put("markdown", MD);
        BY_EXTENSION.put("yml", YAML);
        BY_EXTENSION.put("tif", TIFF);
        BY_MIME.put("text/rtf", RTF);
        BY_MIME.put("image/jpg", JPG);
        BY_MIME.put("image/jpeg", JPG);
        BY_MIME.put("application/x-zip-compressed", DOCX);
    }

    ConversionFormat(String extension, String mimeType, String displayName, FormatFamily family, Set<String> targetExtensions) {
        this.extension = extension;
        this.mimeType = mimeType;
        this.displayName = displayName;
        this.family = family;
        this.targetExtensions = targetExtensions;
    }

    /**
     * Normalizes alias extensions to canonical extension strings.
     */
    public static String normalizeExtension(String ext) {
        if (ext == null || ext.isBlank()) return "";
        String clean = ext.trim().toLowerCase(Locale.ROOT);
        if (clean.startsWith(".")) clean = clean.substring(1);
        return switch (clean) {
            case "jpeg" -> "jpg";
            case "htm" -> "html";
            case "markdown" -> "md";
            case "yml" -> "yaml";
            case "tif" -> "tiff";
            default -> clean;
        };
    }

    /**
     * Resolves a format by file extension (e.g., "docx" or ".docx"), normalizing aliases.
     */
    public static Optional<ConversionFormat> fromExtension(String ext) {
        if (ext == null || ext.isBlank()) {
            return Optional.empty();
        }
        String cleanExt = normalizeExtension(ext);
        return Optional.ofNullable(BY_EXTENSION.get(cleanExt));
    }

    /**
     * Resolves a format by MIME type.
     */
    public static Optional<ConversionFormat> fromMimeType(String mimeType) {
        if (mimeType == null || mimeType.isBlank()) {
            return Optional.empty();
        }
        String cleanMime = mimeType.trim().toLowerCase(Locale.ROOT);
        int semicolonIdx = cleanMime.indexOf(';');
        if (semicolonIdx > 0) {
            cleanMime = cleanMime.substring(0, semicolonIdx).trim();
        }
        return Optional.ofNullable(BY_MIME.get(cleanMime));
    }

    /**
     * Checks if a conversion from source format to target format is supported.
     */
    public static boolean isConversionSupported(ConversionFormat source, ConversionFormat target) {
        if (source == null || target == null) {
            return false;
        }
        if (source == target) {
            return false;
        }
        return source.targetExtensions.contains(target.extension);
    }

    /**
     * Gets all valid output formats for a given source format.
     */
    public static List<ConversionFormat> getSupportedOutputs(ConversionFormat source) {
        if (source == null) {
            return Collections.emptyList();
        }
        List<ConversionFormat> outputs = new ArrayList<>();
        for (String targetExt : source.targetExtensions) {
            fromExtension(targetExt).ifPresent(outputs::add);
        }
        return Collections.unmodifiableList(outputs);
    }
}

