package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.JodConverterService;
import com.code.acklet.converter.PageRangeParser;
import com.code.acklet.converter.engine.doc.StructuredDocument;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.engine.doc.StructuredDocumentRenderer;
import com.code.acklet.converter.exception.ConversionException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * PDFBox engine implementation for PDF to image/text/rtf/odt and raster to PDF conversions.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PdfBoxEngine implements ConversionEngine {

    private final JodConverterService jodConverterService;

    @Override
    public String getName() {
        return "pdfbox";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase().trim();
        String out = outputType.toLowerCase().trim();

        return ("pdf".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out) || "webp".equals(out) || "txt".equals(out) || "odt".equals(out) || "rtf".equals(out) || "odp".equals(out) || "pptx".equals(out)))
                || (ImageDocumentEngine.SUPPORTED_INPUTS.contains(in) && ImageDocumentEngine.SUPPORTED_OUTPUTS.contains(out))
                || (("pptx".equals(in) || "odp".equals(in)) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out)));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase().trim();
        String out = outExt.toLowerCase().trim();

        if (listener != null) listener.onProgress(15);

        if ("pdf".equals(in) && "txt".equals(out)) {
            convertPdfToText(source, target, options);
        } else if ("pdf".equals(in) && "rtf".equals(out)) {
            convertPdfToRtf(source, target, options);
        } else if ("pdf".equals(in) && "odt".equals(out)) {
            convertPdfToOdt(source, target, options);
        } else if ("pdf".equals(in) && "odp".equals(out)) {
            StructuredDocument doc = extractStructuredDocumentFromPdf(source, options);
            StructuredDocumentRenderer.writeOdp(doc, target);
        } else if ("pdf".equals(in) && "pptx".equals(out)) {
            StructuredDocument doc = extractStructuredDocumentFromPdf(source, options);
            StructuredDocumentRenderer.writePptx(doc, target);
        } else if ("pdf".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out) || "webp".equals(out))) {
            convertPdfToImage(source, target, out, options);
        } else if (ImageDocumentEngine.SUPPORTED_INPUTS.contains(in) && ImageDocumentEngine.SUPPORTED_OUTPUTS.contains(out)) {
            ImageDocumentEngine.convertMultiple(List.of(source), List.of(in), out, target, options);
        } else if ("pptx".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out))) {
            convertPptxToImage(source, target, out, options);
        } else if ("odp".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out))) {
            convertOdpToImage(source, target, out, options);
        } else {
            throw new ConversionException("UNSUPPORTED_PAIR: Unsupported conversion: " + in + " -> " + out);
        }

        if (listener != null) listener.onProgress(100);
    }

    private void convertPdfToText(Path sourcePdf, Path targetTxt, ConversionOptions options) throws Exception {
        try (PDDocument document = Loader.loadPDF(sourcePdf.toFile())) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);

            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                List<Integer> pages = PageRangeParser.parse(options.getPageRange(), document.getNumberOfPages());
                if (!pages.isEmpty()) {
                    stripper.setStartPage(pages.get(0));
                    stripper.setEndPage(pages.get(pages.size() - 1));
                }
            }

            String text = stripper.getText(document);
            if (text == null || text.trim().isEmpty()) {
                throw new ConversionException("NO_SELECTABLE_TEXT: This file has no selectable text, so this format can't be produced.");
            }
            text = text.replaceFirst("(?is)^\\s*(?:&lt;|<)?\\s*!DOCTYPE(?:\\s+[a-zA-Z0-9_-]+(?:\\s+[^>]*)?)?>\\s*(?:\\r?\\n)*", "");
            Files.writeString(targetTxt, text, StandardCharsets.UTF_8);
        } catch (ConversionException ce) {
            throw ce;
        } catch (org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
            throw new ConversionException("PASSWORD_REQUIRED: Password protected PDF");
        } catch (IOException e) {
            String m = e.getMessage() != null ? e.getMessage().toLowerCase() : "";
            if (m.contains("password") || m.contains("encrypted")) {
                throw new ConversionException("PASSWORD_REQUIRED: Password protected PDF");
            }
            throw new ConversionException("CORRUPTED_FILE: Could not read PDF: " + e.getMessage());
        }
    }

    private void convertPdfToImage(Path sourcePdf, Path targetImg, String format, ConversionOptions options) throws Exception {
        String imgFmt = "jpg".equalsIgnoreCase(format) || "jpeg".equalsIgnoreCase(format) ? "jpg"
                : ("webp".equalsIgnoreCase(format) ? "webp" : "png");

        int dpi = 150;
        if (options != null) {
            if (options.getDpi() != null && (options.getDpi() == 150 || options.getDpi() == 200 || options.getDpi() == 300)) {
                dpi = options.getDpi();
            } else if ("exact".equalsIgnoreCase(options.getFidelity())) {
                dpi = 300;
            } else if ("balanced".equalsIgnoreCase(options.getFidelity())) {
                dpi = 200;
            }
        }

        ImageType imageType = "jpg".equals(imgFmt) ? ImageType.RGB : ImageType.ARGB;

        try (PDDocument document = Loader.loadPDF(sourcePdf.toFile())) {
            PDFRenderer renderer = new PDFRenderer(document);
            int numPages = document.getNumberOfPages();

            String fileName = sourcePdf.getFileName().toString();
            String base = fileName.replaceFirst("^(in|out)-[a-zA-Z0-9]+-", "");
            if (base.contains(".")) {
                base = base.substring(0, base.lastIndexOf('.'));
            }
            if (base.isBlank()) {
                base = "document";
            }

            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                List<Integer> pages = PageRangeParser.parse(options.getPageRange(), numPages);
                if (pages.size() == 1) {
                    int pageIdx = Math.max(0, pages.get(0) - 1);
                    BufferedImage bim = renderer.renderImageWithDPI(pageIdx, dpi, imageType);
                    ImageIO.write(bim, imgFmt, targetImg.toFile());
                } else if (!pages.isEmpty()) {
                    try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(targetImg))) {
                        for (int p : pages) {
                            int pageIdx = Math.max(0, p - 1);
                            BufferedImage bim = renderer.renderImageWithDPI(pageIdx, dpi, imageType);
                            ByteArrayOutputStream baos = new ByteArrayOutputStream();
                            ImageIO.write(bim, imgFmt, baos);
                            byte[] bytes = baos.toByteArray();

                            String entryName = String.format("%s-page-%d.%s", base, p, imgFmt);
                            ZipEntry entry = new ZipEntry(entryName);
                            zos.putNextEntry(entry);
                            zos.write(bytes);
                            zos.closeEntry();
                        }
                    }
                } else {
                    BufferedImage bim = renderer.renderImageWithDPI(0, dpi, imageType);
                    ImageIO.write(bim, imgFmt, targetImg.toFile());
                }
            } else if (numPages == 1) {
                BufferedImage bim = renderer.renderImageWithDPI(0, dpi, imageType);
                ImageIO.write(bim, imgFmt, targetImg.toFile());
            } else {
                // Multi-page PDF: bundle into a zip archive with named images: <base>-page-1.jpg, <base>-page-2.jpg
                try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(targetImg))) {
                    for (int page = 0; page < numPages; page++) {
                        BufferedImage bim = renderer.renderImageWithDPI(page, dpi, imageType);
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        ImageIO.write(bim, imgFmt, baos);
                        byte[] bytes = baos.toByteArray();

                        String entryName = String.format("%s-page-%d.%s", base, page + 1, imgFmt);
                        ZipEntry entry = new ZipEntry(entryName);
                        zos.putNextEntry(entry);
                        zos.write(bytes);
                        zos.closeEntry();
                    }
                }
            }
        } catch (org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
            throw new ConversionException("PASSWORD_REQUIRED: Password protected PDF");
        } catch (IOException e) {
            String m = e.getMessage() != null ? e.getMessage().toLowerCase() : "";
            if (m.contains("password") || m.contains("encrypted")) {
                throw new ConversionException("PASSWORD_REQUIRED: Password protected PDF");
            }
            throw new ConversionException("CORRUPTED_FILE: Could not read PDF: " + e.getMessage());
        }
    }

    private void convertImageToPdf(Path sourceImg, Path targetPdf) throws IOException {
        BufferedImage bimg = ImageIO.read(sourceImg.toFile());
        if (bimg == null) {
            throw new IOException("CORRUPTED_FILE: Unable to read image file.");
        }

        try (PDDocument document = new PDDocument()) {
            PDRectangle rect = new PDRectangle(bimg.getWidth(), bimg.getHeight());
            PDPage page = new PDPage(rect);
            document.addPage(page);

            PDImageXObject pdImage = PDImageXObject.createFromFile(sourceImg.toAbsolutePath().toString(), document);
            try (PDPageContentStream contentStream = new PDPageContentStream(document, page)) {
                contentStream.drawImage(pdImage, 0, 0, bimg.getWidth(), bimg.getHeight());
            }

            document.save(targetPdf.toFile());
        }
    }

    private void convertPdfToRtf(Path sourcePdf, Path targetRtf, ConversionOptions options) throws Exception {
        StructuredDocument doc = extractStructuredDocumentFromPdf(sourcePdf, options);
        StructuredDocumentRenderer.writeRtf(doc, targetRtf);
    }

    private void convertPdfToOdt(Path sourcePdf, Path targetOdt, ConversionOptions options) throws Exception {
        StructuredDocument doc = extractStructuredDocumentFromPdf(sourcePdf, options);
        StructuredDocumentRenderer.writeOdt(doc, targetOdt);
    }

    private StructuredDocument extractStructuredDocumentFromPdf(Path sourcePdf, ConversionOptions options) throws Exception {
        try (PDDocument document = Loader.loadPDF(sourcePdf.toFile())) {
            int startPage = 1;
            int endPage = document.getNumberOfPages();
            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                List<Integer> pages = PageRangeParser.parse(options.getPageRange(), document.getNumberOfPages());
                if (!pages.isEmpty()) {
                    startPage = pages.get(0);
                    endPage = pages.get(pages.size() - 1);
                }
            }

            List<DocBlock> blocks = new java.util.ArrayList<>();
            long[] wordCounter = {0L};
            boolean[] imageFound = {false};
            boolean keepImages = options == null || options.isKeepImages();

            for (int pageNum = startPage; pageNum <= endPage; pageNum++) {
                final boolean[] firstBlockOnPage = {pageNum > startPage};
                final List<List<String>> pendingTableRows = new java.util.ArrayList<>();

                PDFTextStripper stripper = new PDFTextStripper() {
                    private final List<StyledRun> lineRuns = new java.util.ArrayList<>();

                    @Override
                    protected void writeString(String text, List<TextPosition> textPositions) throws IOException {
                        if (text == null || text.isEmpty() || textPositions == null || textPositions.isEmpty()) return;
                        for (int i = 0; i < textPositions.size(); i++) {
                            TextPosition tp = textPositions.get(i);
                            String u = tp.getUnicode();
                            if (u == null || u.isEmpty()) continue;
                            String rawFont = tp.getFont() != null && tp.getFont().getName() != null ? tp.getFont().getName() : "";
                            int plus = rawFont.indexOf('+');
                            String cleanFontName = plus >= 0 && plus + 1 < rawFont.length() ? rawFont.substring(plus + 1) : rawFont;
                            String lower = cleanFontName.toLowerCase(java.util.Locale.ROOT);
                            boolean bold = lower.contains("bold") || lower.contains("heavy") || lower.contains("black") || lower.contains("-bd");
                            boolean italic = lower.contains("italic") || lower.contains("oblique") || lower.contains("-it");
                            float sz = tp.getFontSizeInPt() > 5f && tp.getFontSizeInPt() <= 72f ? tp.getFontSizeInPt() : StructuredDocument.BASE_FONT_SIZE;
                            String baseFamily = cleanFontName.replaceAll("(?i)[-,]?(Bold|Italic|Oblique|Regular|Medium|SemiBold|Light|MT|PS).*$", "").trim();
                            String family = StructuredDocument.sanitizeFontFamily(baseFamily);
                            boolean code = StructuredDocument.isMonospaceFont(family);

                            if (!lineRuns.isEmpty()) {
                                StyledRun prev = lineRuns.get(lineRuns.size() - 1);
                                if (prev.bold() == bold && prev.italic() == italic && prev.code() == code
                                        && Math.abs(prev.fontSizePt() - sz) < 0.4f
                                        && java.util.Objects.equals(prev.fontFamily(), family)) {
                                    lineRuns.set(lineRuns.size() - 1, new StyledRun(
                                            prev.text() + u, bold, italic, false, false, code, null, sz, null, family, null));
                                    continue;
                                }
                            }
                            lineRuns.add(new StyledRun(u, bold, italic, false, false, code, null, sz, null, family, null));
                        }
                    }

                    @Override
                    protected void writeWordSeparator() throws IOException {
                        if (!lineRuns.isEmpty()) {
                            StyledRun prev = lineRuns.get(lineRuns.size() - 1);
                            String sep = getWordSeparator();
                            lineRuns.set(lineRuns.size() - 1, new StyledRun(
                                    prev.text() + sep, prev.bold(), prev.italic(), false, false, prev.code(), null,
                                    prev.fontSizePt(), null, prev.fontFamily(), null));
                        }
                    }

                    @Override
                    protected void writeLineSeparator() throws IOException {
                        flushLine();
                        super.writeLineSeparator();
                    }

                    @Override
                    protected void writeParagraphEnd() throws IOException {
                        flushLine();
                        super.writeParagraphEnd();
                    }

                    @Override
                    protected void endDocument(PDDocument pdf) throws IOException {
                        flushLine();
                        super.endDocument(pdf);
                    }

                    private void flushLine() {
                        if (lineRuns.isEmpty()) return;
                        String plain = lineRuns.stream().map(StyledRun::text).reduce("", String::concat).trim();
                        if (plain.isEmpty()) {
                            lineRuns.clear();
                            return;
                        }
                        if (plain.contains("\t") || plain.matches(".*\\s{3,}.*")) {
                            List<String> cells = Arrays.stream(plain.split("\t|\\s{3,}"))
                                    .map(String::trim)
                                    .filter(s -> !s.isEmpty())
                                    .toList();
                            if (cells.size() >= 2) {
                                pendingTableRows.add(cells);
                                wordCounter[0] += Arrays.stream(plain.split("[\\s\\p{Punct}]+"))
                                        .filter(w -> w.length() >= 2).count();
                                lineRuns.clear();
                                return;
                            }
                        }
                        flushPendingPdfTable(pendingTableRows, blocks);
                        wordCounter[0] += Arrays.stream(plain.split("[\\s\\p{Punct}]+"))
                                .filter(w -> w.length() >= 2).count();
                        float maxPt = 0f;
                        boolean allBold = true;
                        for (StyledRun sr : lineRuns) {
                            maxPt = Math.max(maxPt, sr.fontSizePt());
                            if (!sr.bold() && !sr.text().isBlank()) allBold = false;
                        }
                        int heading = 0;
                        boolean isList = plain.startsWith("\u2022 ") || plain.startsWith("- ") || plain.startsWith("* ");
                        if (!isList && plain.length() < 120) {
                            if (maxPt >= 18f) heading = 1;
                            else if (maxPt >= 14.5f) heading = 2;
                            else if (maxPt >= 12.5f && allBold) heading = 3;
                        }
                        boolean pb = firstBlockOnPage[0];
                        firstBlockOnPage[0] = false;
                        if (isList && plain.length() > 2) {
                            StyledRun first = lineRuns.get(0);
                            String stripped = first.text().replaceFirst("^\\s*[\\u2022\\-*]\\s+", "");
                            List<StyledRun> updated = new java.util.ArrayList<>(lineRuns);
                            updated.set(0, new StyledRun(stripped, first.bold(), first.italic(), first.underline(), first.strikethrough(),
                                    first.code(), first.linkUrl(), first.fontSizePt(), first.colorHex(), first.fontFamily(), first.highlightHex()));
                            blocks.add(new ParagraphBlock(updated, 0, true, "left", pb));
                        } else {
                            blocks.add(new ParagraphBlock(new java.util.ArrayList<>(lineRuns), heading, false, "left", pb));
                        }
                        lineRuns.clear();
                    }
                };
                stripper.setSortByPosition(true);
                stripper.setStartPage(pageNum);
                stripper.setEndPage(pageNum);
                stripper.getText(document);
                flushPendingPdfTable(pendingTableRows, blocks);

                if (keepImages) {
                    PDPage pdPage = document.getPage(pageNum - 1);
                    extractPdfResourcesImages(pdPage.getResources(), blocks, new java.util.HashSet<>(), imageFound);
                }
            }

            if (blocks.isEmpty() || wordCounter[0] == 0) {
                throw new ConversionException("NO_SELECTABLE_TEXT: This file has no selectable text, so this format can't be produced.");
            }
            String title = document.getDocumentInformation() != null ? document.getDocumentInformation().getTitle() : null;
            String author = document.getDocumentInformation() != null ? document.getDocumentInformation().getAuthor() : null;
            return new StructuredDocument(new Metadata(title, author, "en"), blocks);
        } catch (ConversionException ce) {
            throw ce;
        } catch (org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
            throw new ConversionException("PASSWORD_REQUIRED: Password protected PDF");
        } catch (IOException e) {
            String m = e.getMessage() != null ? e.getMessage().toLowerCase() : "";
            if (m.contains("password") || m.contains("encrypted")) {
                throw new ConversionException("PASSWORD_REQUIRED: Password protected PDF");
            }
            throw new ConversionException("CORRUPTED_FILE: Could not read PDF: " + e.getMessage());
        }
    }

    private static void flushPendingPdfTable(List<List<String>> rows, List<DocBlock> blocks) {
        if (!rows.isEmpty()) {
            blocks.add(new TableBlock(new java.util.ArrayList<>(rows)));
            rows.clear();
        }
    }

    private static void extractPdfResourcesImages(
            org.apache.pdfbox.pdmodel.PDResources resources,
            List<DocBlock> blocks,
            java.util.Set<org.apache.pdfbox.cos.COSName> visitedForms,
            boolean[] imageFound
    ) {
        if (resources == null) return;
        for (org.apache.pdfbox.cos.COSName name : resources.getXObjectNames()) {
            try {
                var xObj = resources.getXObject(name);
                if (xObj instanceof PDImageXObject imgObj) {
                    BufferedImage bim = imgObj.getImage();
                    if (bim != null && bim.getWidth() > 0 && bim.getHeight() > 0) {
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        ImageIO.write(bim, "png", baos);
                        byte[] pngBytes = baos.toByteArray();
                        if (pngBytes.length > 0) {
                            blocks.add(new ImageBlock(pngBytes, "image/png", bim.getWidth(), bim.getHeight(), "center"));
                            imageFound[0] = true;
                        }
                    }
                } else if (xObj instanceof org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject form && visitedForms.add(name)) {
                    extractPdfResourcesImages(form.getResources(), blocks, visitedForms, imageFound);
                }
            } catch (Exception ignored) {}
        }
    }

    private static long calculateCrc(byte[] bytes) {
        CRC32 crc = new CRC32();
        crc.update(bytes);
        return crc.getValue();
    }

    private void convertOdpToImage(Path sourceOdp, Path targetImg, String format, ConversionOptions options) throws Exception {
        if (jodConverterService != null && jodConverterService.isOfficeReady()) {
            Path tempPdf = Files.createTempFile("odp-to-pdf-", ".pdf");
            try {
                jodConverterService.convert(sourceOdp, tempPdf, "pdf", options);
                convertPdfToImage(tempPdf, targetImg, format, options);
                return;
            } finally {
                Files.deleteIfExists(tempPdf);
            }
        }
        com.code.acklet.converter.engine.doc.PresentationConversionAdapter.convertOdpToImage(sourceOdp, targetImg, format, options);
    }

    private void convertPptxToImage(Path sourcePptx, Path targetImg, String format, ConversionOptions options) throws Exception {
        if (jodConverterService != null && jodConverterService.isOfficeReady()) {
            Path tempPdf = Files.createTempFile("pptx-to-pdf-", ".pdf");
            try {
                jodConverterService.convert(sourcePptx, tempPdf, "pdf", options);
                convertPdfToImage(tempPdf, targetImg, format, options);
                return;
            } finally {
                Files.deleteIfExists(tempPdf);
            }
        }

        String imgFmt = ("jpg".equalsIgnoreCase(format) || "jpeg".equalsIgnoreCase(format)) ? "jpg" : "png";
        double dpi = 150.0;
        if (options != null && options.getDpi() != null && (options.getDpi() == 150 || options.getDpi() == 200 || options.getDpi() == 300)) {
            dpi = options.getDpi();
        } else if (options != null && "exact".equalsIgnoreCase(options.getFidelity())) {
            dpi = 200.0;
        }
        double scale = Math.max(1.5, dpi / 72.0);

        String fileName = sourcePptx.getFileName().toString();
        String base = fileName.replaceFirst("^(in|out)-[a-zA-Z0-9]+-", "");
        if (base.contains(".")) base = base.substring(0, base.lastIndexOf('.'));
        if (base.isBlank()) base = "presentation";

        try (var is = Files.newInputStream(sourcePptx);
             var ppt = new org.apache.poi.xslf.usermodel.XMLSlideShow(is)) {
            var allSlides = ppt.getSlides();
            if (allSlides.isEmpty()) {
                throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
            }

            List<Integer> selectedNums;
            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                selectedNums = PageRangeParser.parse(options.getPageRange(), allSlides.size());
                if (selectedNums.isEmpty()) {
                    selectedNums = new java.util.ArrayList<>();
                    for (int i = 1; i <= allSlides.size(); i++) selectedNums.add(i);
                }
            } else {
                selectedNums = new java.util.ArrayList<>();
                for (int i = 1; i <= allSlides.size(); i++) selectedNums.add(i);
            }

            var pgSize = ppt.getPageSize();
            int imgW = Math.max(1, (int) Math.round(((pgSize != null && pgSize.getWidth() > 0) ? pgSize.getWidth() : 960.0) * scale));
            int imgH = Math.max(1, (int) Math.round(((pgSize != null && pgSize.getHeight() > 0) ? pgSize.getHeight() : 540.0) * scale));
            int bufType = "jpg".equals(imgFmt) ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_INT_ARGB;

            if (selectedNums.size() == 1) {
                int slideIdx = Math.max(0, Math.min(allSlides.size() - 1, selectedNums.get(0) - 1));
                BufferedImage bim = renderSlideImage(allSlides.get(slideIdx), imgW, imgH, scale, bufType);
                ImageIO.write(bim, imgFmt, targetImg.toFile());
            } else {
                try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(targetImg))) {
                    for (int slideNum : selectedNums) {
                        int slideIdx = Math.max(0, Math.min(allSlides.size() - 1, slideNum - 1));
                        BufferedImage bim = renderSlideImage(allSlides.get(slideIdx), imgW, imgH, scale, bufType);
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        ImageIO.write(bim, imgFmt, baos);
                        zos.putNextEntry(new ZipEntry(String.format("%s-slide-%d.%s", base, slideNum, imgFmt)));
                        zos.write(baos.toByteArray());
                        zos.closeEntry();
                    }
                }
            }
        }
    }

    private BufferedImage renderSlideImage(org.apache.poi.xslf.usermodel.XSLFSlide slide, int width, int height, double scale, int bufType) {
        BufferedImage bim = new BufferedImage(width, height, bufType);
        java.awt.Graphics2D g = bim.createGraphics();
        try {
            g.setRenderingHint(java.awt.RenderingHints.KEY_ANTIALIASING, java.awt.RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(java.awt.RenderingHints.KEY_TEXT_ANTIALIASING, java.awt.RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setRenderingHint(java.awt.RenderingHints.KEY_RENDERING, java.awt.RenderingHints.VALUE_RENDER_QUALITY);
            g.setColor(java.awt.Color.WHITE);
            g.fillRect(0, 0, width, height);
            g.scale(scale, scale);
            slide.draw(g);
        } finally {
            g.dispose();
        }
        return bim;
    }
}
