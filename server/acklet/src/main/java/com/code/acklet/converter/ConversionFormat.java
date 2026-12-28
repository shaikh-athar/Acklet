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
            Set.of("pdf", "odt", "rtf", "txt", "html", "md", "pptx", "odp")),
    DOC("doc", "application/msword", "Microsoft Word 97-2004 (.doc)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "rtf", "txt", "html", "md", "pptx", "odp")),
    ODT("odt", "application/vnd.oasis.opendocument.text", "OpenDocument Text (.odt)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "rtf", "txt", "html", "md", "pptx", "odp")),
    RTF("rtf", "application/rtf", "Rich Text Format (.rtf)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "txt", "html", "md", "pptx", "odp")),
    TXT("txt", "text/plain", "Plain Text (.txt)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "rtf", "html", "md", "pptx", "odp", "srt", "vtt")),
    MD("md", "text/markdown", "Markdown (.md)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "rtf", "html", "txt", "pptx", "odp")),
    HTML("html", "text/html", "HTML Document (.html)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "rtf", "md", "txt", "pptx", "odp")),
    EPUB("epub", "application/epub+zip", "EPUB eBook (.epub)", FormatFamily.DOCUMENT,
            Set.of("pdf", "docx", "odt", "rtf", "html", "md", "txt", "pptx", "odp")),

    // ── Spreadsheets ──────────────────────────────────────────
    XLSX("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Microsoft Excel (.xlsx)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xls", "ods", "csv", "tsv", "json", "yaml", "xml", "html")),
    XLS("xls", "application/vnd.ms-excel", "Microsoft Excel 97-2004 (.xls)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "ods", "csv", "tsv", "json", "yaml", "xml", "html")),
    ODS("ods", "application/vnd.oasis.opendocument.spreadsheet", "OpenDocument Spreadsheet (.ods)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "xls", "csv", "tsv", "json", "yaml", "xml", "html")),
    CSV("csv", "text/csv", "Comma-Separated Values (.csv)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "xls", "ods", "tsv", "json", "yaml", "xml", "vcf")),
    TSV("tsv", "text/tab-separated-values", "Tab-Separated Values (.tsv)", FormatFamily.SPREADSHEET,
            Set.of("pdf", "xlsx", "xls", "ods", "csv", "json", "yaml", "xml")),

    // ── Presentations ─────────────────────────────────────────
    PPTX("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "Microsoft PowerPoint (.pptx)", FormatFamily.PRESENTATION,
            Set.of("pdf", "png", "jpg", "txt", "odt", "odp", "docx", "rtf", "md", "html")),
    PPT("ppt", "application/vnd.ms-powerpoint", "Microsoft PowerPoint 97-2004 (.ppt)", FormatFamily.PRESENTATION,
            Set.of("pdf", "pptx", "odp", "docx", "odt", "rtf", "txt", "md", "html")),
    ODP("odp", "application/vnd.oasis.opendocument.presentation", "OpenDocument Presentation (.odp)", FormatFamily.PRESENTATION,
            Set.of("pdf", "jpg", "png", "txt", "pptx", "docx", "odt", "rtf", "md", "html")),

    // ── Graphics & Drawings ───────────────────────────────────
    ODG("odg", "application/vnd.oasis.opendocument.graphics", "OpenDocument Drawing (.odg)", FormatFamily.DRAWING,
            Set.of("pdf", "png", "svg")),

    // ── Output Targets & Media (Image -> Document only; image-to-image belongs to Image Converter) ──
    PDF("pdf", "application/pdf", "Portable Document Format (.pdf)", FormatFamily.DOCUMENT,
            Set.of("docx", "odt", "rtf", "md", "html", "xlsx", "csv", "pptx", "odp", "txt", "png", "jpg", "webp")),
    PNG("png", "image/png", "PNG Image (.png)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    JPG("jpg", "image/jpeg", "JPEG Image (.jpg)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    WEBP("webp", "image/webp", "WebP Image (.webp)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    BMP("bmp", "image/bmp", "Bitmap Image (.bmp)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    GIF("gif", "image/gif", "GIF Image (.gif)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    TIFF("tiff", "image/tiff", "TIFF Image (.tiff)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    HEIC("heic", "image/heic", "HEIC Image (.heic)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
    SVG("svg", "image/svg+xml", "Scalable Vector Graphics (.svg)", FormatFamily.IMAGE,
            Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),

    // ── Structured Data ───────────────────────────────────────
    JSON("json", "application/json", "JSON Document (.json)", FormatFamily.DATA,
            Set.of("csv", "tsv", "xlsx", "ods", "yaml", "xml", "geojson", "ics", "vcf")),
    GEOJSON("geojson", "application/geo+json", "GeoJSON (.geojson)", FormatFamily.DATA,
            Set.of("json", "csv")),
    GPX("gpx", "application/gpx+xml", "GPS Exchange Format (.gpx)", FormatFamily.DATA,
            Set.of("geojson", "json", "csv")),
    KML("kml", "application/vnd.google-earth.kml+xml", "Keyhole Markup Language (.kml)", FormatFamily.DATA,
            Set.of("geojson", "json", "csv")),
    ICS("ics", "text/calendar", "iCalendar (.ics)", FormatFamily.DATA,
            Set.of("json", "csv")),
    YAML("yaml", "application/x-yaml", "YAML Document (.yaml)", FormatFamily.DATA,
            Set.of("json", "csv", "tsv", "xlsx", "ods", "xml", "geojson", "ics", "vcf")),
    XML("xml", "application/xml", "XML Document (.xml)", FormatFamily.DATA,
            Set.of("json", "yaml", "csv", "tsv", "xlsx", "ods", "geojson", "ics", "vcf")),

    // ── Subtitles & Contacts ──────────────────────────────────
    SRT("srt", "application/x-subrip", "SubRip Subtitle (.srt)", FormatFamily.SUBTITLE,
            Set.of("vtt", "txt")),
    VTT("vtt", "text/vtt", "WebVTT Subtitle (.vtt)", FormatFamily.SUBTITLE,
            Set.of("srt", "txt")),
    VCF("vcf", "text/vcard", "vCard (.vcf)", FormatFamily.DATA,
            Set.of("csv", "json"));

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
        BY_EXTENSION.put("heif", HEIC);
        BY_MIME.put("text/rtf", RTF);
        BY_MIME.put("text/yaml", YAML);
        BY_MIME.put("application/yaml", YAML);
        BY_MIME.put("text/x-yaml", YAML);
        BY_MIME.put("text/xml", XML);
        BY_MIME.put("application/csv", CSV);
        BY_MIME.put("text/comma-separated-values", CSV);
        BY_MIME.put("application/x-csv", CSV);
        BY_MIME.put("application/tab-separated-values", TSV);
        BY_MIME.put("application/msexcel", XLS);
        BY_MIME.put("application/x-msexcel", XLS);
        BY_MIME.put("application/x-excel", XLS);
        BY_MIME.put("application/x-dos_ms_excel", XLS);
        BY_MIME.put("application/x-vnd.oasis.opendocument.spreadsheet", ODS);
        BY_MIME.put("image/jpg", JPG);
        BY_MIME.put("image/jpeg", JPG);
        BY_MIME.put("image/heif", HEIC);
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
            case "heif" -> "heic";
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

