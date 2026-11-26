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

import javax.imageio.ImageIO;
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
        if (bytes == null || bytes.length == 0 || extension == null) {
            return;
        }
        String ext = extension.toLowerCase(Locale.ROOT);

        if (bytes.length >= 4) {
            boolean isPdfSig = (bytes[0] == 0x25 && bytes[1] == 0x50 && bytes[2] == 0x44 && bytes[3] == 0x46);
            if (isPdfSig && !"pdf".equals(ext)) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: File signature indicates PDF, but extension is '." + ext + "'.");
            }
            if ("pdf".equals(ext) && bytes.length >= 8 && !isPdfSig) {
                throw new InvalidFileException("SIGNATURE_MISMATCH: Invalid file signature for PDF document.");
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
            case "md", "txt", "csv", "json", "xml", "yaml", "yml", "html" -> {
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
                    if (nonEmptyRows >= 2) {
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
            List<String> lines = Files.readAllLines(outputPath, StandardCharsets.UTF_8).stream()
                    .map(String::trim)
                    .filter(l -> !l.isEmpty())
                    .toList();
            if (lines.size() < 2) {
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
        boolean hasPdfVisual = false;
        if ("pdf".equals(ext)) {
            try (PDDocument doc = Loader.loadPDF(outputPath.toFile())) {
                if (doc.getNumberOfPages() < 1) {
                    throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
                }
                hasPdfVisual = hasPdfVisualContent(doc);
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
                        break;
                    }
                }
            }
            if (!hasWordDocument) {
                throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
            }
            try (XWPFDocument docx = new XWPFDocument(Files.newInputStream(outputPath));
                 XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
                outText = extractor.getText();
            } catch (Exception e) {
                throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
            }
        } else if ("html".equals(ext)) {
            String rawHtml = Files.readString(outputPath, StandardCharsets.UTF_8);
            outText = rawHtml.replaceAll("<[^>]+>", " ");
        } else if ("md".equals(ext) || "txt".equals(ext)) {
            outText = Files.readString(outputPath, StandardCharsets.UTF_8);
        } else if ("rtf".equals(ext)) {
            String rawRtf = Files.readString(outputPath, StandardCharsets.UTF_8);
            outText = rawRtf.replaceAll("\\\\[a-zA-Z0-9]+ ?", " ").replace("{", "").replace("}", "");
        } else if ("odt".equals(ext)) {
            try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(outputPath))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    if ("content.xml".equals(entry.getName())) {
                        String contentXml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                        outText = contentXml.replaceAll("<[^>]+>", " ");
                        break;
                    }
                }
            } catch (Exception ignored) {}
        }

        if ((outText == null || outText.trim().isEmpty()) && !("pdf".equals(ext) && hasPdfVisual)) {
            throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
        }

        if (outText != null && (outText.contains("Local Development Mode") || outText.contains("Standard conversion pipelines active"))) {
            throw new ConversionFailedException("Synthetic placeholder detected in output.");
        }

        // Compare word retention against source (>= 80% required; visual presentation PDFs validated by slide rendering)
        if (sourcePath != null && Files.exists(sourcePath) && Files.size(sourcePath) > 0
                && !("pdf".equals(ext) && hasPdfVisual && isPresentationFile(sourcePath))) {
            String srcText = extractSourceText(sourcePath);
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
                Path textutil = Path.of("/usr/bin/textutil");
                if (Files.isExecutable(textutil)) {
                    Process proc = new ProcessBuilder(textutil.toString(), "-convert", "txt", "-stdout", sourcePath.toAbsolutePath().toString())
                            .redirectErrorStream(true).start();
                    if (proc.waitFor(10, java.util.concurrent.TimeUnit.SECONDS) && proc.exitValue() == 0) {
                        String txt = new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
                        if (!txt.isBlank()) return txt;
                    }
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
            } else if (name.endsWith(".html") || name.endsWith(".htm")) {
                String raw = Files.readString(sourcePath, StandardCharsets.UTF_8);
                return raw.replaceAll("<[^>]+>", " ");
            } else if (name.endsWith(".rtf")) {
                String rawRtf = Files.readString(sourcePath, StandardCharsets.ISO_8859_1);
                return rawRtf
                        .replaceAll("(?s)\\{\\\\\\*(?:\\\\.|[^{}])*\\}", " ")
                        .replaceAll("(?s)\\{\\\\(?:fonttbl|colortbl|stylesheet|info)(?:\\\\.|[^{}]|\\{[^{}]*\\})*\\}", " ")
                        .replaceAll("\\\\[a-zA-Z]+(-?\\d+)? ?", " ")
                        .replace("{", " ")
                        .replace("}", " ");
            } else {
                return Files.readString(sourcePath, StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            log.debug("Could not extract source text for retention calculation: {}", e.getMessage());
            return "";
        }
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

