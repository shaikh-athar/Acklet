package com.code.acklet.converter;

import com.code.acklet.converter.exception.ConversionFailedException;
import com.code.acklet.converter.exception.InvalidFileException;
import com.code.acklet.converter.exception.UnsupportedFormatException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFShape;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xslf.usermodel.XSLFPictureShape;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.image.BufferedImage;

/**
 * Validates file payloads, verifies MIME types and extensions, and sanitizes filenames.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ConverterValidator {

    private final ConverterProperties properties;

    private static final Pattern ILLEGAL_CHARS = Pattern.compile("[\\\\/:*?\"<>|;`$&]");
    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\x00-\\x1F\\x7F]");
    private static final Pattern MULTI_DOTS = Pattern.compile("\\.{2,}");
    private static final int MAX_BASE_NAME_LENGTH = 100;

    /**
     * Validates an incoming conversion request.
     *
     * @param file         the uploaded multipart file
     * @param targetFormat the desired target format string
     * @return the resolved source format
     */
    public ConversionFormat validateRequest(MultipartFile file, String targetFormat) {
        if (file == null || file.isEmpty()) {
            throw new InvalidFileException("Uploaded file cannot be null or empty.");
        }

        // 1. File size check
        if (file.getSize() > properties.getMaxFileSizeBytes()) {
            throw new InvalidFileException(String.format(
                    "File size (%d bytes) exceeds the configured maximum allowed size (%d bytes).",
                    file.getSize(), properties.getMaxFileSizeBytes()));
        }

        // 2. Filename validation & extension extraction
        String originalName = file.getOriginalFilename();
        if (originalName == null || originalName.isBlank()) {
            throw new InvalidFileException("Uploaded file must have a valid filename with an extension.");
        }

        String sanitized = sanitizeFilename(originalName);
        String extension = extractExtension(sanitized);
        if (extension.isBlank()) {
            throw new InvalidFileException("Uploaded file must have an extension (e.g., .docx, .xlsx, .pdf).");
        }

        // 3. Source format check
        ConversionFormat sourceFormat = ConversionFormat.fromExtension(extension)
                .orElseThrow(() -> new UnsupportedFormatException(
                        String.format("Unsupported source file format: '.%s'.", extension)));

        // 4. Target format check
        if (targetFormat == null || targetFormat.isBlank()) {
            throw new UnsupportedFormatException("Target format must be specified.");
        }

        ConversionFormat resolvedTarget = ConversionFormat.fromExtension(targetFormat)
                .orElseThrow(() -> new UnsupportedFormatException(
                        String.format("Unsupported target format: '%s'.", targetFormat)));

        if (!ConversionFormat.isConversionSupported(sourceFormat, resolvedTarget)) {
            throw new UnsupportedFormatException(
                    sourceFormat.getExtension(),
                    resolvedTarget.getExtension(),
                    null,
                    new java.util.ArrayList<>(sourceFormat.getTargetExtensions())
            );
        }

        return sourceFormat;
    }

    /**
     * Sanitizes a filename, preventing path traversal and illegal filesystem characters.
     *
     * @param rawName the raw filename from the client
     * @return safe, sanitized filename
     */
    public String sanitizeFilename(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return "document";
        }

        // Extract base name only (strip directories if path was sent)
        String name = rawName.trim();
        int lastSlash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (lastSlash >= 0 && lastSlash < name.length() - 1) {
            name = name.substring(lastSlash + 1);
        }

        // Remove control characters and path traversal
        name = CONTROL_CHARS.matcher(name).replaceAll("");
        name = MULTI_DOTS.matcher(name).replaceAll(".");
        name = ILLEGAL_CHARS.matcher(name).replaceAll("_");

        // Split base and extension
        int lastDot = name.lastIndexOf('.');
        String baseName;
        String ext = "";

        if (lastDot >= 0) {
            baseName = name.substring(0, lastDot).trim();
            ext = name.substring(lastDot).trim().toLowerCase(Locale.ROOT);
        } else {
            baseName = name.trim();
        }

        // Strip leading/trailing dots, spaces, and underscores
        while (baseName.startsWith(".") || baseName.startsWith(" ") || baseName.startsWith("_")) {
            baseName = baseName.substring(1);
        }
        while (baseName.endsWith(".") || baseName.endsWith(" ") || baseName.endsWith("_")) {
            baseName = baseName.substring(0, baseName.length() - 1);
        }

        if (baseName.isBlank()) {
            baseName = "document";
        }

        if (baseName.length() > MAX_BASE_NAME_LENGTH) {
            baseName = baseName.substring(0, MAX_BASE_NAME_LENGTH);
        }

        return baseName + ext;
    }

    /**
     * Extracts extension without the leading dot.
     */
    public String extractExtension(String filename) {
        if (filename == null) {
            return "";
        }
        int lastDot = filename.lastIndexOf('.');
        if (lastDot >= 0 && lastDot < filename.length() - 1) {
            return filename.substring(lastDot + 1).toLowerCase(Locale.ROOT);
        }
        return "";
    }

    /**
     * Validates file signature (magic bytes) against declared extension and rejects encrypted payloads.
     */
    public void validateSignatureAndEncryption(byte[] bytes, String extension) {
        validateSignatureAndEncryption(bytes, extension, null);
    }

    public void validateSignatureAndEncryption(byte[] bytes, String extension, String originalFileName) {
        if (bytes == null || bytes.length == 0 || extension == null) {
            return;
        }
        String ext = extension.toLowerCase(Locale.ROOT);

        if (bytes.length >= 4) {
            boolean isZipSig = (bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04);
            boolean isOleSig = bytes.length >= 8
                    && (bytes[0] & 0xFF) == 0xD0 && (bytes[1] & 0xFF) == 0xCF
                    && (bytes[2] & 0xFF) == 0x11 && (bytes[3] & 0xFF) == 0xE0;
            boolean isPdfSig = (bytes[0] == 0x25 && bytes[1] == 0x50 && bytes[2] == 0x44 && bytes[3] == 0x46);
            if (isPdfSig && !"pdf".equals(ext)) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: File signature indicates PDF, but extension is '." + ext + "'.");
            }
            if ("pdf".equals(ext) && bytes.length >= 8 && !isPdfSig) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: Invalid file signature for PDF document.");
            }
            if (isOleSig && ("xlsx".equals(ext) || "xls".equals(ext))) {
                try (org.apache.poi.poifs.filesystem.POIFSFileSystem fs =
                             new org.apache.poi.poifs.filesystem.POIFSFileSystem(new ByteArrayInputStream(bytes))) {
                    var root = fs.getRoot();
                    if (root.hasEntry("EncryptionInfo") || root.hasEntry("EncryptedPackage")) {
                        throw new InvalidFileException("PASSWORD_REQUIRED: This file is password protected or encrypted.");
                    }
                } catch (InvalidFileException ife) {
                    throw ife;
                } catch (Exception ignored) {
                }
            }
            if (("epub".equals(ext) || "odt".equals(ext) || "docx".equals(ext) || "ods".equals(ext)) && bytes.length >= 4 && !isZipSig) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: File signature does not match '." + ext + "' archive format.");
            }
            if ("ods".equals(ext) && isZipSig) {
                try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        if ("META-INF/manifest.xml".equals(entry.getName())) {
                            String xml = new String(zis.readNBytes(32768), StandardCharsets.UTF_8);
                            if (xml.contains("encryption-data")) {
                                throw new InvalidFileException("PASSWORD_REQUIRED: This ODS workbook is password protected or encrypted.");
                            }
                            break;
                        }
                    }
                } catch (InvalidFileException ife) {
                    throw ife;
                } catch (Exception ignored) {
                }
            }

            boolean isPngSig = (bytes[0] == (byte) 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47);
            if (isPngSig && !"png".equals(ext)) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: File signature indicates PNG, but extension is '." + ext + "'.");
            }

            boolean isJpgSig = (bytes[0] == (byte) 0xFF && bytes[1] == (byte) 0xD8 && bytes[2] == (byte) 0xFF);
            if (isJpgSig && !("jpg".equals(ext) || "jpeg".equals(ext))) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: File signature indicates JPEG, but extension is '." + ext + "'.");
            }
        }

        if ("vtt".equals(ext)) {
            int offset = (bytes.length >= 3
                    && (bytes[0] & 0xFF) == 0xEF
                    && (bytes[1] & 0xFF) == 0xBB
                    && (bytes[2] & 0xFF) == 0xBF) ? 3 : 0;
            String head = new String(bytes, offset, Math.min(bytes.length - offset, 256), StandardCharsets.UTF_8);
            int nl = head.indexOf('\n');
            String line0 = nl >= 0 ? head.substring(0, nl) : head;
            if (line0.endsWith("\r")) {
                line0 = line0.substring(0, line0.length() - 1);
            }
            if (!"WEBVTT".equals(line0) && !line0.startsWith("WEBVTT ") && !line0.startsWith("WEBVTT\t")) {
                String label = (originalFileName != null && !originalFileName.isBlank())
                        ? originalFileName
                        : ("input." + ext);
                throw new InvalidFileException(
                        "INVALID_WEBVTT: Invalid WebVTT file '" + label + "': missing required WEBVTT header.");
            }
        }

        if ("srt".equals(ext)) {
            int offset = (bytes.length >= 3
                    && (bytes[0] & 0xFF) == 0xEF
                    && (bytes[1] & 0xFF) == 0xBB
                    && (bytes[2] & 0xFF) == 0xBF) ? 3 : 0;
            String text = new String(bytes, offset, Math.min(bytes.length - offset, 65536), StandardCharsets.UTF_8);
            if (text.contains("WEBVTT")) {
                String label = (originalFileName != null && !originalFileName.isBlank())
                        ? originalFileName
                        : "input.srt";
                throw new InvalidFileException(
                        "INVALID_SUBTITLE_FORMAT: Invalid SRT file '" + label + "': contains WEBVTT instead of SRT.");
            }
        }

        if ("rtf".equals(ext)) {
            String prefix = new String(bytes, 0, Math.min(bytes.length, 32), StandardCharsets.ISO_8859_1).trim();
            if (!prefix.startsWith("{\\rtf")) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: Invalid file signature for RTF document.");
            }
        }

        if ("epub".equals(ext)) {
            try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    if ("META-INF/encryption.xml".equalsIgnoreCase(entry.getName())) {
                        String encXml = new String(zis.readNBytes(32768), StandardCharsets.UTF_8);
                        if (encXml.contains("EncryptedData") && !encXml.contains("idpf.org/2008/embedding")) {
                            throw new InvalidFileException("ENCRYPTED_FILE: Encrypted or DRM-protected EPUB files are not supported.");
                        }
                    }
                }
            } catch (InvalidFileException e) {
                throw e;
            } catch (Exception ignored) {}
        }

        if ("pdf".equals(ext)) {
            try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(bytes)) {
                if (doc.isEncrypted()) {
                    throw new InvalidFileException("ENCRYPTED_PDF: Password-protected or encrypted PDF documents are not supported.");
                }
            } catch (InvalidFileException e) {
                throw e;
            } catch (Exception ignored) {
            }
        }
    }

    /**
     * Validates that an output file was generated properly and matches the target format specifications.
     */
    public void validateOutput(Path outputPath, String targetFormat) throws IOException {
        if (outputPath == null || !Files.exists(outputPath)) {
            throw new ConversionFailedException("Output file was not generated.");
        }
        long size = Files.size(outputPath);
        if (size == 0) {
            throw new ConversionFailedException("Generated output file is empty.");
        }
        String ext = targetFormat != null ? targetFormat.toLowerCase(Locale.ROOT) : "";
        byte[] bytes = Files.readAllBytes(outputPath);

        switch (ext) {
            case "pdf" -> {
                if (bytes.length < 4 || bytes[0] != 0x25 || bytes[1] != 0x50 || bytes[2] != 0x44 || bytes[3] != 0x46) {
                    throw new ConversionFailedException("Generated PDF file has an invalid file signature.");
                }
            }
            case "doc" -> {
                boolean isOle = bytes.length >= 4 && (bytes[0] & 0xFF) == 0xD0 && (bytes[1] & 0xFF) == 0xCF;
                boolean isZip = bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B;
                boolean isRtf = new String(bytes, 0, Math.min(bytes.length, 16), StandardCharsets.ISO_8859_1).trim().startsWith("{\\rtf");
                if (!isOle && !isZip && !isRtf) {
                    throw new ConversionFailedException("Generated DOC file has an invalid format signature.");
                }
            }
            case "docx", "xlsx", "pptx", "odt", "odp", "ods" -> {
                if (bytes.length < 4 || bytes[0] != 0x50 || bytes[1] != 0x4B || bytes[2] != 0x03 || bytes[3] != 0x04) {
                    throw new ConversionFailedException("Generated " + ext.toUpperCase(Locale.ROOT) + " file is not a valid OpenXML/ZIP archive.");
                }
                try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                    ZipEntry entry = zis.getNextEntry();
                    if (entry == null) {
                        throw new ConversionFailedException("Generated archive is corrupt or empty.");
                    }
                } catch (Exception e) {
                    throw new ConversionFailedException("Failed to verify generated archive structure: " + e.getMessage(), e);
                }
            }
            case "csv", "tsv" -> {
                if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04) {
                    // Multi-sheet CSV/TSV ZIP archive
                    try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                        ZipEntry entry;
                        int count = 0;
                        while ((entry = zis.getNextEntry()) != null) {
                            if (!entry.isDirectory()) count++;
                        }
                        if (count == 0) {
                            throw new ConversionFailedException("Generated multi-sheet archive is empty.");
                        }
                    } catch (ConversionFailedException cfe) {
                        throw cfe;
                    } catch (Exception e) {
                        throw new ConversionFailedException("Failed to verify generated multi-sheet archive: " + e.getMessage(), e);
                    }
                } else {
                    String text = new String(bytes, StandardCharsets.UTF_8);
                    if (text.trim().isEmpty()) {
                        throw new ConversionFailedException("Generated text output is empty.");
                    }
                }
            }
            case "md", "txt", "json", "geojson", "xml", "yaml", "yml", "html", "srt", "vtt", "ics", "vcf", "gpx", "kml" -> {
                try {
                    String text = new String(bytes, StandardCharsets.UTF_8);
                    if (text.trim().isEmpty()) {
                        throw new ConversionFailedException("Generated text output is empty.");
                    }
                } catch (Exception e) {
                    throw new ConversionFailedException("Generated file does not contain valid UTF-8 text.", e);
                }
            }
            case "png" -> {
                if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04) {
                    // Multi-page ZIP archive for image sequence
                    try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                        ZipEntry entry;
                        int count = 0;
                        while ((entry = zis.getNextEntry()) != null) {
                            if (!entry.isDirectory()) count++;
                        }
                        if (count == 0) throw new ConversionFailedException("Generated image archive is empty.");
                    } catch (ConversionFailedException cfe) {
                        throw cfe;
                    } catch (Exception e) {
                        throw new ConversionFailedException("Failed to verify generated image archive: " + e.getMessage(), e);
                    }
                } else if (bytes.length < 8 || bytes[0] != (byte) 0x89 || bytes[1] != 0x50 || bytes[2] != 0x4E || bytes[3] != 0x47) {
                    throw new ConversionFailedException("Generated PNG has invalid signature.");
                }
            }
            case "jpg", "jpeg" -> {
                if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04) {
                    // Multi-page ZIP archive for image sequence
                    try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                        ZipEntry entry;
                        int count = 0;
                        while ((entry = zis.getNextEntry()) != null) {
                            if (!entry.isDirectory()) count++;
                        }
                        if (count == 0) throw new ConversionFailedException("Generated image archive is empty.");
                    } catch (ConversionFailedException cfe) {
                        throw cfe;
                    } catch (Exception e) {
                        throw new ConversionFailedException("Failed to verify generated image archive: " + e.getMessage(), e);
                    }
                } else if (bytes.length < 3 || bytes[0] != (byte) 0xFF || bytes[1] != (byte) 0xD8 || bytes[2] != (byte) 0xFF) {
                    throw new ConversionFailedException("Generated JPEG has invalid signature.");
                }
            }
        }
    }

    public void validateOutputWithContent(Path sourcePath, Path outputPath, String targetFormat) throws IOException {
        validateOutput(outputPath, targetFormat);

        String ext = targetFormat != null ? targetFormat.toLowerCase(Locale.ROOT) : "";

        String srcExt = sourcePath != null && sourcePath.getFileName() != null
                ? extractExtension(sourcePath.getFileName().toString())
                : "";
        boolean spreadsheetSource = Set.of("xlsx", "xls", "ods", "csv", "tsv").contains(srcExt);
        int minRows = spreadsheetSource ? 1 : 2;

        // 1. Spreadsheet output verification (XLSX, CSV, ODS, TSV)
        if ("xlsx".equals(ext) || "xls".equals(ext)) {
            boolean hasDataRow = false;
            try (InputStream is = Files.newInputStream(outputPath);
                 Workbook wb = WorkbookFactory.create(is)) {
                for (int i = 0; i < wb.getNumberOfSheets(); i++) {
                    Sheet sheet = wb.getSheetAt(i);
                    int nonEmptyRows = 0;
                    for (Row row : sheet) {
                        boolean rowHasCell = false;
                        for (Cell cell : row) {
                            if (cell != null && !cell.toString().trim().isEmpty()) {
                                rowHasCell = true;
                                break;
                            }
                        }
                        if (rowHasCell) nonEmptyRows++;
                    }
                    if (nonEmptyRows >= minRows) {
                        hasDataRow = true;
                        break;
                    }
                }
            } catch (Exception e) {
                throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
            }
            if (!hasDataRow) {
                throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
            }
            return;
        } else if ("csv".equals(ext) || "tsv".equals(ext)) {
            byte[] bytes = Files.readAllBytes(outputPath);
            if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04) {
                int entryCount = 0;
                try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        if (!entry.isDirectory() && (entry.getName().endsWith(".csv") || entry.getName().endsWith(".tsv"))) {
                            entryCount++;
                        }
                    }
                } catch (Exception e) {
                    throw new ConversionFailedException("Failed to inspect multi-sheet delimited archive: " + e.getMessage(), e);
                }
                if (entryCount == 0) {
                    throw new ConversionFailedException("Multi-sheet archive contains no delimited sheet files.");
                }
                return;
            }
            List<String> lines = Arrays.stream(new String(bytes, StandardCharsets.UTF_8).split("\\r?\\n"))
                    .map(String::trim)
                    .filter(l -> !l.isEmpty())
                    .toList();
            if (lines.size() < minRows) {
                throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
            }
            return;
        } else if ("ods".equals(ext)) {
            boolean hasDataRow = false;
            try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(outputPath))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    if ("content.xml".equals(entry.getName())) {
                        String xml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                        int rowMatches = xml.split("<table:table-row").length - 1;
                        if (rowMatches >= 2) {
                            hasDataRow = true;
                        }
                        break;
                    }
                }
            } catch (Exception ignored) {}
            if (!hasDataRow) {
                throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
            }
            return;
        }

        // 1b. Structured Data / Calendar / Contact output verification
        if ("json".equals(ext) || "geojson".equals(ext)) {
            try {
                JsonNode root = new ObjectMapper().readTree(outputPath.toFile());
                if (root == null || root.isMissingNode() || root.isNull()) {
                    throw new ConversionFailedException("Generated " + ext.toUpperCase(Locale.ROOT) + " output is empty.");
                }
                if ("geojson".equals(ext)) {
                    String type = root.path("type").asText("");
                    if ("FeatureCollection".equals(type)) {
                        JsonNode features = root.get("features");
                        if (features == null || !features.isArray() || features.isEmpty()) {
                            throw new ConversionFailedException("NO_GEO_COORDINATES: Generated GeoJSON has no features.");
                        }
                        for (int i = 0; i < features.size(); i++) {
                            JsonNode feat = features.get(i);
                            if (!"Feature".equals(feat.path("type").asText("")) || !feat.has("geometry") || !feat.has("properties")) {
                                throw new ConversionFailedException("INVALID_GEO_COORDINATES: GeoJSON feature #" + (i + 1) + " is missing required type, geometry, or properties.");
                            }
                        }
                    } else if (!Set.of("Feature", "Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection").contains(type)) {
                        throw new ConversionFailedException("NO_GEO_COORDINATES: Generated GeoJSON does not declare a valid GeoJSON type.");
                    }
                }
            } catch (ConversionFailedException e) {
                throw e;
            } catch (Exception e) {
                throw new ConversionFailedException("Generated " + ext.toUpperCase(Locale.ROOT) + " is not valid JSON: " + e.getMessage(), e);
            }
            return;
        } else if ("yaml".equals(ext) || "yml".equals(ext)) {
            String rawYaml = Files.readString(outputPath, StandardCharsets.UTF_8);
            if (rawYaml.trim().isEmpty()) {
                throw new ConversionFailedException("Generated YAML output is empty.");
            }
            try {
                org.yaml.snakeyaml.LoaderOptions lo = new org.yaml.snakeyaml.LoaderOptions();
                lo.setCodePointLimit(64 * 1024 * 1024);
                var yamlFactory = com.fasterxml.jackson.dataformat.yaml.YAMLFactory.builder().loaderOptions(lo).build();
                JsonNode parsedYaml = new com.fasterxml.jackson.dataformat.yaml.YAMLMapper(yamlFactory).readTree(rawYaml);
                if (parsedYaml == null || parsedYaml.isMissingNode() || parsedYaml.isNull()) {
                    throw new ConversionFailedException("Generated YAML output contains no structured data.");
                }
            } catch (ConversionFailedException cfe) {
                throw cfe;
            } catch (Exception e) {
                throw new ConversionFailedException("Generated YAML output is malformed: " + e.getMessage(), e);
            }
            return;
        } else if ("xml".equals(ext)) {
            try {
                DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
                dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
                dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
                dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
                dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
                dbf.setExpandEntityReferences(false);
                try (InputStream is = Files.newInputStream(outputPath)) {
                    dbf.newDocumentBuilder().parse(is);
                }
            } catch (Exception e) {
                throw new ConversionFailedException("Generated XML output is malformed: " + e.getMessage(), e);
            }
            return;
        } else if ("ics".equals(ext)) {
            String rawIcs = Files.readString(outputPath, StandardCharsets.UTF_8);
            if (!rawIcs.contains("BEGIN:VCALENDAR") || !rawIcs.contains("END:VCALENDAR")
                    || !rawIcs.contains("VERSION:2.0")
                    || (!rawIcs.contains("BEGIN:VEVENT") && !rawIcs.contains("BEGIN:VTODO"))) {
                throw new ConversionFailedException("NO_CALENDAR_EVENTS: Generated iCalendar file is missing RFC 5545 headers or VEVENT/VTODO blocks.");
            }
            if (!rawIcs.contains("DTSTART") || !rawIcs.contains("UID:") || !rawIcs.contains("DTSTAMP:")) {
                throw new ConversionFailedException("INVALID_CALENDAR_EVENT: Generated iCalendar file is missing required UID, DTSTAMP, or DTSTART properties.");
            }
            int beginEvents = rawIcs.split("BEGIN:VEVENT", -1).length - 1;
            int endEvents = rawIcs.split("END:VEVENT", -1).length - 1;
            int beginAlarms = rawIcs.split("BEGIN:VALARM", -1).length - 1;
            int endAlarms = rawIcs.split("END:VALARM", -1).length - 1;
            if (beginEvents != endEvents || beginAlarms != endAlarms) {
                throw new ConversionFailedException("INVALID_CALENDAR_EVENT: Generated iCalendar file has unbalanced VEVENT or VALARM blocks.");
            }
            return;
        } else if ("vcf".equals(ext)) {
            String rawVcf = Files.readString(outputPath, StandardCharsets.UTF_8);
            boolean hasValidVersion = rawVcf.contains("VERSION:3.0") || rawVcf.contains("VERSION:4.0");
            if (!rawVcf.contains("BEGIN:VCARD") || !rawVcf.contains("END:VCARD") || !hasValidVersion) {
                throw new ConversionFailedException("NO_CONTACT_FIELDS: Generated vCard file is missing required BEGIN:VCARD / VERSION / END:VCARD structure.");
            }
            int beginCards = rawVcf.split("BEGIN:VCARD", -1).length - 1;
            int endCards = rawVcf.split("END:VCARD", -1).length - 1;
            int fnCount = rawVcf.split("FN:", -1).length - 1;
            if (beginCards != endCards || fnCount < beginCards) {
                throw new ConversionFailedException("INVALID_CONTACT_RECORD: Generated vCard file has unbalanced blocks or missing FN property.");
            }
            return;
        }

        // 2. Presentation output verification (PPTX, ODP, PPT)
        if ("pptx".equals(ext) || "ppt".equals(ext)) {
            boolean hasSlideContent = false;
            try (InputStream is = Files.newInputStream(outputPath);
                 XMLSlideShow ppt = new XMLSlideShow(is)) {
                if (ppt.getSlides().isEmpty()) {
                    throw new ConversionFailedException("We couldn't read enough content from this file to convert it.");
                }
                for (var slide : ppt.getSlides()) {
                    for (var shape : slide.getShapes()) {
                        if (shape instanceof XSLFTextShape ts && !ts.getText().trim().isEmpty()) {
                            hasSlideContent = true;
                            break;
                        }
                        if (shape instanceof XSLFPictureShape) {
                            hasSlideContent = true;
                            break;
                        }
                    }
                    if (hasSlideContent) break;
                }
            } catch (ConversionFailedException e) {
                throw e;
            } catch (Exception e) {
                throw new ConversionFailedException("We couldn't read enough content from this file to convert it.");
            }
            if (!hasSlideContent) {
                throw new ConversionFailedException("We couldn't read enough content from this file to convert it.");
            }
            return;
        } else if ("odp".equals(ext)) {
            boolean hasPage = false;
            try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(outputPath))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    if ("content.xml".equals(entry.getName())) {
                        String xml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                        hasPage = xml.contains("<draw:page") && (xml.contains("<text:p") || xml.contains("<draw:image"));
                        break;
                    }
                }
            } catch (Exception ignored) {}
            if (!hasPage) {
                throw new ConversionFailedException("We couldn't read enough content from this file to convert it.");
            }
            return;
        }

        // 3. Image output verification (PNG, JPG, JPEG, WEBP, BMP, GIF, TIFF, ICO)
        if (List.of("png", "jpg", "jpeg", "webp", "bmp", "gif", "tiff", "ico").contains(ext)) {
            byte[] header = new byte[4];
            try (InputStream is = Files.newInputStream(outputPath)) {
                is.read(header);
            } catch (Exception ignored) {}

            boolean isZip = header[0] == 0x50 && header[1] == 0x4B && header[2] == 0x03 && header[3] == 0x04;
            if (isZip) {
                int entryCount = 0;
                try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(outputPath))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        if (entry.isDirectory()) continue;
                        entryCount++;
                        byte[] entryBytes = zis.readAllBytes();
                        BufferedImage img = ImageIO.read(new ByteArrayInputStream(entryBytes));
                        if (img == null || img.getWidth() <= 0 || img.getHeight() <= 0) {
                            throw new ConversionFailedException("We couldn't finish this file. Try again in a moment.");
                        }
                    }
                } catch (ConversionFailedException e) {
                    throw e;
                } catch (Exception e) {
                    throw new ConversionFailedException("We couldn't finish this file. Try again in a moment.");
                }
                if (entryCount == 0) {
                    throw new ConversionFailedException("We couldn't finish this file. Try again in a moment.");
                }
            } else {
                try {
                    BufferedImage img = ImageIO.read(outputPath.toFile());
                    if (img == null || img.getWidth() <= 0 || img.getHeight() <= 0) {
                        throw new ConversionFailedException("We couldn't finish this file. Try again in a moment.");
                    }
                } catch (ConversionFailedException e) {
                    throw e;
                } catch (Exception e) {
                    throw new ConversionFailedException("We couldn't finish this file. Try again in a moment.");
                }
            }
            return;
        }

        // 4. Document output verification (DOCX, DOC, ODT, RTF, HTML, MD, TXT, PDF)
        String outText = "";
        boolean hasVisualContent = false;
        if ("pdf".equals(ext)) {
            try (PDDocument doc = Loader.loadPDF(outputPath.toFile())) {
                if (doc.getNumberOfPages() < 1) {
                    throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
                }
                hasVisualContent = hasPdfVisualContent(doc);
                PDFTextStripper stripper = new PDFTextStripper();
                outText = stripper.getText(doc);
            } catch (ConversionFailedException e) {
                throw e;
            } catch (Exception e) {
                throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
            }
        } else if ("docx".equals(ext)) {
            boolean hasWordDocument = false;
            try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(outputPath))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    if ("word/document.xml".equals(entry.getName())) {
                        hasWordDocument = true;
                    } else if (entry.getName().startsWith("word/media/")) {
                        hasVisualContent = true;
                    }
                }
            }
            if (!hasWordDocument) {
                throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
            }
            try (XWPFDocument docx = new XWPFDocument(Files.newInputStream(outputPath));
                 XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
                outText = extractor.getText();
                if (!docx.getAllPictures().isEmpty()) {
                    hasVisualContent = true;
                }
            } catch (Exception e) {
                throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
            }
        } else if ("doc".equals(ext)) {
            byte[] bytes = Files.readAllBytes(outputPath);
            if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B) {
                try (XWPFDocument docx = new XWPFDocument(new ByteArrayInputStream(bytes));
                     XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
                    outText = extractor.getText();
                    if (!docx.getAllPictures().isEmpty()) hasVisualContent = true;
                } catch (Exception ignored) {}
            } else if (new String(bytes, 0, Math.min(bytes.length, 16), StandardCharsets.ISO_8859_1).trim().startsWith("{\\rtf")) {
                String rawRtf = new String(bytes, StandardCharsets.ISO_8859_1);
                hasVisualContent = rawRtf.contains("\\pict");
                outText = stripRtfControlText(rawRtf);
            } else {
                outText = extractSourceText(outputPath);
                if (outText.isBlank()) {
                    try {
                        hasVisualContent = bytes.length > 2048;
                    } catch (Exception ignored) {}
                }
            }
        } else if ("html".equals(ext)) {
            String rawHtml = Files.readString(outputPath, StandardCharsets.UTF_8);
            hasVisualContent = rawHtml.contains("<img ");
            outText = com.code.acklet.converter.engine.doc.HtmlConversionAdapter.decodeEntities(
                    rawHtml.replaceAll("(?is)<style.*?</style>", " ")
                            .replaceAll("(?is)<script.*?</script>", " ")
                            .replaceAll("<[^>]+>", " "));
        } else if ("md".equals(ext)) {
            String rawMd = Files.readString(outputPath, StandardCharsets.UTF_8);
            hasVisualContent = rawMd.contains("![") && rawMd.contains("](data:image/");
            outText = rawMd;
        } else if ("srt".equals(ext)) {
            if (!fileContainsTokenStreaming(outputPath, "-->")) {
                throw new ConversionFailedException("Generated SRT file is missing subtitle timestamp cues.");
            }
            outText = com.code.acklet.converter.engine.ParserEngine
                    .extractSubtitlePlainTextSample(outputPath, "srt", 20 * 1024 * 1024);
        } else if ("vtt".equals(ext)) {
            if (!isValidVttHeaderAndCueStreaming(outputPath)) {
                throw new ConversionFailedException("Generated VTT file is missing WEBVTT header or timestamp cues.");
            }
            outText = com.code.acklet.converter.engine.ParserEngine
                    .extractSubtitlePlainTextSample(outputPath, "vtt", 20 * 1024 * 1024);
        } else if ("txt".equals(ext)) {
            outText = readBoundedUtf8Sample(outputPath, 20 * 1024 * 1024);
        } else if ("rtf".equals(ext)) {
            String rawRtf = Files.readString(outputPath, StandardCharsets.ISO_8859_1);
            hasVisualContent = rawRtf.contains("\\pict");
            outText = stripRtfControlText(rawRtf);
        } else if ("odt".equals(ext)) {
            try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(outputPath))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    if ("content.xml".equals(entry.getName())) {
                        String contentXml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                        if (contentXml.contains("<draw:image")) {
                            hasVisualContent = true;
                        }
                        outText = contentXml.replaceAll("<[^>]+>", " ");
                    } else if (entry.getName().startsWith("Pictures/")) {
                        hasVisualContent = true;
                    }
                }
            } catch (Exception ignored) {}
        }

        if ((outText == null || outText.trim().isEmpty()) && !hasVisualContent) {
            throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
        }

        if (outText != null && (outText.contains("Local Development Mode") || outText.contains("Standard conversion pipelines active"))) {
            throw new ConversionFailedException("Synthetic placeholder detected in output.");
        }

        // Compare word retention against source (>= 80% required; visual presentation PDFs validated by slide rendering)
        if (sourcePath != null && Files.exists(sourcePath) && Files.size(sourcePath) > 0
                && !("pdf".equals(ext) && hasVisualContent && isPresentationFile(sourcePath))) {
            String srcText = extractSourceText(sourcePath);
            if (("srt".equals(ext) || "vtt".equals(ext)) && sourcePath.getFileName() != null) {
                String srcLower = sourcePath.getFileName().toString().toLowerCase(Locale.ROOT);
                if (!srcLower.endsWith(".srt") && !srcLower.endsWith(".vtt")) {
                    srcText = srcText
                            .replaceAll("(?m)^\\s*(?:\\d{1,4}:)?[0-5]\\d:[0-5]\\d(?:[.,]\\d{1,3})?\\s*-->.*$", " ")
                            .replaceAll("\\[\\s*\\d{1,4}:\\d{2}(?::\\d{2})?(?:[.,]\\d{1,3})?(?:\\s*(?:-|-->)\\s*\\d{1,4}:\\d{2}(?::\\d{2})?(?:[.,]\\d{1,3})?)?\\s*\\]", " ");
                }
            }
            List<String> srcWords = extractWords(srcText);

            if (srcWords.size() >= 5) {
                Set<String> outWords = new HashSet<>(extractWords(outText));
                long matched = srcWords.stream().filter(outWords::contains).count();
                double retention = (double) matched / srcWords.size();
                log.info("Output word retention for {}: {}/{} ({}%)",
                        outputPath.getFileName(), matched, srcWords.size(), String.format(Locale.ROOT, "%.1f", retention * 100));

                if (retention < 0.80) {
                    log.warn("Word retention {}% is below required 80%", String.format(Locale.ROOT, "%.1f", retention * 100));
                    throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
                }
            }
        }
    }

    private boolean isPresentationFile(Path path) {
        if (path == null || path.getFileName() == null) return false;
        String name = path.getFileName().toString().toLowerCase(Locale.ROOT);
        return name.endsWith(".pptx") || name.endsWith(".ppt") || name.endsWith(".odp");
    }

    private boolean hasPdfVisualContent(PDDocument doc) {
        try {
            for (var page : doc.getPages()) {
                var resources = page.getResources();
                if (resources != null && resources.getXObjectNames().iterator().hasNext()) {
                    return true;
                }
                if (page.hasContents()) {
                    try (InputStream is = page.getContents()) {
                        byte[] buf = is.readNBytes(64);
                        if (buf.length > 24) {
                            return true;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void appendPptxShapeText(org.apache.poi.xslf.usermodel.XSLFShape shape, StringBuilder sb) {
        if (shape instanceof XSLFTextShape ts && ts.getText() != null) {
            sb.append(ts.getText()).append(" ");
        } else if (shape instanceof org.apache.poi.xslf.usermodel.XSLFTable table) {
            for (var row : table.getRows()) {
                for (var cell : row.getCells()) {
                    if (cell.getText() != null) sb.append(cell.getText()).append(" ");
                }
            }
        } else if (shape instanceof org.apache.poi.xslf.usermodel.XSLFGroupShape group) {
            for (var child : group.getShapes()) {
                appendPptxShapeText(child, sb);
            }
        }
    }

    private String extractSourceText(Path sourcePath) {
        String name = sourcePath.getFileName().toString().toLowerCase(Locale.ROOT);
        try {
            if (name.endsWith(".pdf")) {
                try (PDDocument doc = Loader.loadPDF(sourcePath.toFile())) {
                    return new PDFTextStripper().getText(doc);
                }
            } else if (name.endsWith(".docx")) {
                try (XWPFDocument docx = new XWPFDocument(Files.newInputStream(sourcePath));
                     XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
                    return extractor.getText();
                }
            } else if (name.endsWith(".doc")) {
                byte[] bytes = Files.readAllBytes(sourcePath);
                if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B) {
                    try (XWPFDocument docx = new XWPFDocument(new ByteArrayInputStream(bytes));
                         XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
                        return extractor.getText();
                    }
                }
                if (bytes.length >= 5 && new String(bytes, 0, 5, StandardCharsets.US_ASCII).startsWith("{\\rtf")) {
                    return stripRtfControlText(new String(bytes, StandardCharsets.ISO_8859_1));
                }
                Path textutil = Path.of("/usr/bin/textutil");
                if (Files.isExecutable(textutil)) {
                    Process proc = new ProcessBuilder(textutil.toString(), "-convert", "txt", "-stdout", sourcePath.toAbsolutePath().toString())
                            .redirectErrorStream(true).start();
                    if (proc.waitFor(10, java.util.concurrent.TimeUnit.SECONDS) && proc.exitValue() == 0) {
                        String txt = new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
                        if (!txt.isBlank()) return txt;
                    }
                }
                String utfPrefix = new String(bytes, 0, Math.min(256, bytes.length), StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
                if (utfPrefix.contains("<html") || utfPrefix.contains("<!doctype html")) {
                    return new String(bytes, StandardCharsets.UTF_8).replaceAll("<[^>]+>", " ");
                }
                return "";
            } else if (name.endsWith(".pptx")) {
                try (XMLSlideShow ppt = new XMLSlideShow(Files.newInputStream(sourcePath))) {
                    StringBuilder sb = new StringBuilder();
                    for (var slide : ppt.getSlides()) {
                        for (var shape : slide.getShapes()) {
                            appendPptxShapeText(shape, sb);
                        }
                    }
                    return sb.toString().trim();
                }
            } else if (name.endsWith(".ppt")) {
                return com.code.acklet.converter.engine.doc.PresentationConversionAdapter.extractPlainText(sourcePath, "ppt");
            } else if (name.endsWith(".odp")) {
                return com.code.acklet.converter.engine.doc.PresentationConversionAdapter.extractPlainText(sourcePath, "odp");
            } else if (name.endsWith(".odt")) {
                try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(sourcePath))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        if ("content.xml".equals(entry.getName()) || "word/document.xml".equals(entry.getName())) {
                            String xml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                            return xml.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
                        }
                    }
                }
                return "";
            } else if (name.endsWith(".epub")) {
                StringBuilder sb = new StringBuilder();
                var entries = com.code.acklet.converter.engine.doc.SafeArchiveSupport.readZipEntries(sourcePath);
                for (var e : entries.entrySet()) {
                    String k = e.getKey().toLowerCase(Locale.ROOT);
                    if ((k.endsWith(".xhtml") || k.endsWith(".html") || k.endsWith(".htm"))
                            && !k.endsWith("nav.xhtml") && !k.endsWith("toc.xhtml")) {
                        String raw = new String(e.getValue(), StandardCharsets.UTF_8);
                        sb.append(' ').append(com.code.acklet.converter.engine.doc.HtmlConversionAdapter.decodeEntities(
                                raw.replaceAll("(?is)<head.*?</head>", " ")
                                        .replaceAll("(?is)<script.*?</script>", " ")
                                        .replaceAll("(?is)<style.*?</style>", " ")
                                        .replaceAll("<[^>]+>", " ")));
                    }
                }
                return sb.toString().trim();
            } else if (name.endsWith(".html") || name.endsWith(".htm")) {
                String raw = com.code.acklet.converter.engine.doc.TxtConversionAdapter.readTextSmart(sourcePath);
                return com.code.acklet.converter.engine.doc.HtmlConversionAdapter.decodeEntities(
                        raw.replaceAll("(?is)<!--.*?-->", " ")
                                .replaceAll("(?is)<[!?][^>]*>", " ")
                                .replaceAll("(?is)<head.*?</head>", " ")
                                .replaceAll("(?is)<script.*?</script>", " ")
                                .replaceAll("(?is)<style.*?</style>", " ")
                                .replaceAll("<[^>]+>", " "));
            } else if (name.endsWith(".md") || name.endsWith(".markdown")) {
                String raw = com.code.acklet.converter.engine.doc.TxtConversionAdapter.readTextSmart(sourcePath);
                return raw.replaceAll("!\\[([^\\]]*)\\]\\([^)]+\\)", "$1")
                        .replaceAll("\\[([^\\]]+)\\]\\([^)]+\\)", "$1");
            } else if (name.endsWith(".rtf")) {
                return stripRtfControlText(Files.readString(sourcePath, StandardCharsets.ISO_8859_1));
            } else if (name.endsWith(".srt")) {
                return com.code.acklet.converter.engine.ParserEngine
                        .extractSubtitlePlainTextSample(sourcePath, "srt", 20 * 1024 * 1024);
            } else if (name.endsWith(".vtt")) {
                return com.code.acklet.converter.engine.ParserEngine
                        .extractSubtitlePlainTextSample(sourcePath, "vtt", 20 * 1024 * 1024);
            } else if (name.endsWith(".vcf")) {
                return com.code.acklet.converter.engine.ParserEngine
                        .extractVcfPlainTextSample(sourcePath, 20 * 1024 * 1024);
            } else if (name.endsWith(".ics")) {
                return com.code.acklet.converter.engine.IcsConverter
                        .extractIcsPlainTextSample(sourcePath, 20 * 1024 * 1024);
            } else if (name.endsWith(".gpx")) {
                return com.code.acklet.converter.engine.GeoConverter
                        .extractGpxPlainTextSample(sourcePath, 20 * 1024 * 1024);
            } else if (name.endsWith(".kml")) {
                return com.code.acklet.converter.engine.GeoConverter
                        .extractKmlPlainTextSample(sourcePath, 20 * 1024 * 1024);
            } else if (name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg")
                    || name.endsWith(".webp") || name.endsWith(".bmp") || name.endsWith(".gif")
                    || name.endsWith(".tiff") || name.endsWith(".tif") || name.endsWith(".heic")
                    || name.endsWith(".ico") || name.endsWith(".svg")) {
                return "";
            } else if (name.endsWith(".txt")) {
                return com.code.acklet.converter.engine.doc.TxtConversionAdapter.readTextSmart(sourcePath);
            } else {
                return Files.readString(sourcePath, StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            log.debug("Could not extract source text for retention calculation: {}", e.getMessage());
            return "";
        }
    }

    private boolean fileContainsTokenStreaming(Path path, String token) throws IOException {
        try (java.io.BufferedReader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.contains(token)) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean isValidVttHeaderAndCueStreaming(Path path) throws IOException {
        boolean sawBlankAfterHeader = false;
        boolean sawCue = false;
        try (java.io.BufferedReader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
            String firstLine = reader.readLine();
            if (firstLine == null || firstLine.startsWith("\uFEFF")) {
                return false;
            }
            if (!"WEBVTT".equals(firstLine) && !firstLine.startsWith("WEBVTT ") && !firstLine.startsWith("WEBVTT\t")) {
                return false;
            }
            String line;
            while ((line = reader.readLine()) != null) {
                String clean = line.trim();
                if (!sawBlankAfterHeader) {
                    if (clean.contains("-->")) {
                        return false;
                    }
                    if (clean.isEmpty()) {
                        sawBlankAfterHeader = true;
                    }
                    continue;
                }
                if (clean.contains("-->")) {
                    sawCue = true;
                    break;
                }
            }
        }
        return sawBlankAfterHeader && sawCue;
    }

    private String readBoundedUtf8Sample(Path path, int maxChars) throws IOException {
        StringBuilder sb = new StringBuilder();
        try (java.io.BufferedReader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
            char[] buf = new char[8192];
            int n;
            while (sb.length() < maxChars && (n = reader.read(buf, 0, Math.min(buf.length, maxChars - sb.length()))) > 0) {
                sb.append(buf, 0, n);
            }
        }
        return sb.toString();
    }

    private String stripRtfControlText(String rawRtf) {
        if (rawRtf == null || rawRtf.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(Math.min(rawRtf.length(), 65536));
        int len = rawRtf.length();
        int depth = 0;
        int skipDepth = -1;
        for (int i = 0; i < len; i++) {
            char ch = rawRtf.charAt(i);
            if (ch == '{') {
                depth++;
                if (skipDepth == -1) {
                    int probeEnd = Math.min(len, i + 24);
                    String ahead = rawRtf.substring(i + 1, probeEnd);
                    if ((ahead.startsWith("\\*") && !ahead.startsWith("\\*\\shppict") && !ahead.startsWith("\\*\\fldrslt"))
                            || ahead.startsWith("\\fonttbl") || ahead.startsWith("\\colortbl")
                            || ahead.startsWith("\\stylesheet") || ahead.startsWith("\\info")
                            || ahead.startsWith("\\pict") || ahead.startsWith("\\object")
                            || ahead.startsWith("\\header") || ahead.startsWith("\\footer")) {
                        skipDepth = depth;
                    }
                }
                continue;
            }
            if (ch == '}') {
                if (depth == skipDepth) {
                    skipDepth = -1;
                }
                depth = Math.max(0, depth - 1);
                sb.append(' ');
                continue;
            }
            if (skipDepth != -1) continue;
            if (ch == '\r' || ch == '\n') continue;
            if (ch == '\\' && i + 1 < len) {
                char next = rawRtf.charAt(i + 1);
                if (next == '\\' || next == '{' || next == '}') {
                    sb.append(next);
                    i++;
                    continue;
                }
                if (next == '~' || next == '_' || next == '-') {
                    sb.append(next == '~' ? ' ' : '-');
                    i++;
                    continue;
                }
                if (next == '\'') {
                    if (i + 3 < len) {
                        try {
                            int b = Integer.parseInt(rawRtf.substring(i + 2, i + 4), 16);
                            sb.append((char) b);
                            i += 3;
                            continue;
                        } catch (Exception ignored) {}
                    }
                    i++;
                    continue;
                }
                if (next == 'u' && i + 2 < len && (Character.isDigit(rawRtf.charAt(i + 2)) || rawRtf.charAt(i + 2) == '-')) {
                    int j = i + 2;
                    if (rawRtf.charAt(j) == '-') j++;
                    while (j < len && Character.isDigit(rawRtf.charAt(j))) j++;
                    try {
                        int cp = Integer.parseInt(rawRtf.substring(i + 2, j));
                        if (cp < 0) cp += 65536;
                        sb.append((char) cp);
                    } catch (Exception ignored) {}
                    if (j < len && rawRtf.charAt(j) == '?') j++;
                    else if (j < len && rawRtf.charAt(j) == ' ') j++;
                    i = j - 1;
                    continue;
                }
                if (Character.isLetter(next)) {
                    int j = i + 1;
                    while (j < len && Character.isLetter(rawRtf.charAt(j))) j++;
                    String ctrl = rawRtf.substring(i + 1, j);
                    if (j < len && rawRtf.charAt(j) == '-') j++;
                    while (j < len && Character.isDigit(rawRtf.charAt(j))) j++;
                    if (j < len && rawRtf.charAt(j) == ' ') j++;
                    if ("par".equals(ctrl) || "line".equals(ctrl) || "tab".equals(ctrl) || "cell".equals(ctrl) || "row".equals(ctrl)) {
                        sb.append(' ');
                    }
                    i = j - 1;
                    continue;
                }
                i++;
                continue;
            }
            sb.append(ch);
        }
        return sb.toString();
    }

    private List<String> extractWords(String text) {
        if (text == null || text.isBlank()) return Collections.emptyList();
        String[] tokens = text.toLowerCase(Locale.ROOT).split("[\\s\\p{Punct}]+");
        List<String> words = new ArrayList<>();
        for (String t : tokens) {
            if (t.length() >= 2) {
                words.add(t);
            }
        }
        return words;
    }
}

