package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.JodConverterService;
import com.code.acklet.converter.PageRangeParser;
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

        return ("pdf".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out) || "webp".equals(out) || "txt".equals(out) || "odt".equals(out) || "rtf".equals(out)))
                || (("png".equals(in) || "jpg".equals(in) || "jpeg".equals(in) || "webp".equals(in) || "bmp".equals(in) || "tiff".equals(in)) && "pdf".equals(out))
                || ("pptx".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out)));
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
        } else if ("pdf".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out) || "webp".equals(out))) {
            convertPdfToImage(source, target, out, options);
        } else if (("png".equals(in) || "jpg".equals(in) || "jpeg".equals(in) || "webp".equals(in) || "bmp".equals(in) || "tiff".equals(in)) && "pdf".equals(out)) {
            convertImageToPdf(source, target);
        } else if ("pptx".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out))) {
            convertPptxToImage(source, target, out, options);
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
        try (PDDocument document = Loader.loadPDF(sourcePdf.toFile())) {
            PdfTextExtractor extractor = new PdfTextExtractor();
            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                List<Integer> pages = PageRangeParser.parse(options.getPageRange(), document.getNumberOfPages());
                if (!pages.isEmpty()) {
                    extractor.setStartPage(pages.get(0));
                    extractor.setEndPage(pages.get(pages.size() - 1));
                }
            }

            List<String> paragraphs = extractor.extractParagraphs(document);
            long wordCount = paragraphs.stream()
                    .flatMap(p -> Arrays.stream(p.split("[\\s\\p{Punct}]+")))
                    .filter(w -> w.length() >= 2)
                    .count();

            if (paragraphs.isEmpty() || wordCount == 0) {
                throw new ConversionException("NO_SELECTABLE_TEXT: This file has no selectable text, so this format can't be produced.");
            }

            StringBuilder rtf = new StringBuilder();
            rtf.append("{\\rtf1\\ansi\\deff0\n");
            rtf.append("{\\fonttbl{\\f0\\fnil\\fcharset0 Arial;}}\n");
            rtf.append("\\viewkind4\\uc1\\pard\\f0\\fs22\n");

            for (String para : paragraphs) {
                StringBuilder lineBuilder = new StringBuilder();
                for (int i = 0; i < para.length(); i++) {
                    char c = para.charAt(i);
                    if (c == '\\') {
                        lineBuilder.append("\\\\");
                    } else if (c == '{') {
                        lineBuilder.append("\\{");
                    } else if (c == '}') {
                        lineBuilder.append("\\}");
                    } else if (c > 127) {
                        lineBuilder.append("\\u").append((int) c).append('?');
                    } else {
                        lineBuilder.append(c);
                    }
                }
                rtf.append(lineBuilder).append("\\par\n");
            }
            rtf.append("}");

            Files.writeString(targetRtf, rtf.toString(), StandardCharsets.UTF_8);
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

    private void convertPdfToOdt(Path sourcePdf, Path targetOdt, ConversionOptions options) throws Exception {
        try (PDDocument document = Loader.loadPDF(sourcePdf.toFile())) {
            PdfTextExtractor extractor = new PdfTextExtractor();
            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                List<Integer> pages = PageRangeParser.parse(options.getPageRange(), document.getNumberOfPages());
                if (!pages.isEmpty()) {
                    extractor.setStartPage(pages.get(0));
                    extractor.setEndPage(pages.get(pages.size() - 1));
                }
            }

            List<String> paragraphs = extractor.extractParagraphs(document);
            long wordCount = paragraphs.stream()
                    .flatMap(p -> Arrays.stream(p.split("[\\s\\p{Punct}]+")))
                    .filter(w -> w.length() >= 2)
                    .count();

            if (paragraphs.isEmpty() || wordCount == 0) {
                throw new ConversionException("NO_SELECTABLE_TEXT: This file has no selectable text, so this format can't be produced.");
            }

            StringBuilder contentXml = new StringBuilder();
            contentXml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
            contentXml.append("<office:document-content xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" office:version=\"1.3\">\n");
            contentXml.append("  <office:body>\n    <office:text>\n");
            for (String para : paragraphs) {
                String escaped = para.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;");
                contentXml.append("      <text:p>").append(escaped).append("</text:p>\n");
            }
            contentXml.append("    </office:text>\n  </office:body>\n</office:document-content>");

            String manifestXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                    + "<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.3\">\n"
                    + "  <manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.3\" manifest:media-type=\"application/vnd.oasis.opendocument.text\"/>\n"
                    + "  <manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\n"
                    + "</manifest:manifest>";

            byte[] mimetypeBytes = "application/vnd.oasis.opendocument.text".getBytes(StandardCharsets.US_ASCII);

            try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(targetOdt))) {
                ZipEntry mimeEntry = new ZipEntry("mimetype");
                mimeEntry.setMethod(ZipEntry.STORED);
                mimeEntry.setSize(mimetypeBytes.length);
                mimeEntry.setCrc(calculateCrc(mimetypeBytes));
                zos.putNextEntry(mimeEntry);
                zos.write(mimetypeBytes);
                zos.closeEntry();

                ZipEntry manifestEntry = new ZipEntry("META-INF/manifest.xml");
                zos.putNextEntry(manifestEntry);
                zos.write(manifestXml.getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();

                ZipEntry contentEntry = new ZipEntry("content.xml");
                zos.putNextEntry(contentEntry);
                zos.write(contentXml.toString().getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }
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

    private static long calculateCrc(byte[] bytes) {
        CRC32 crc = new CRC32();
        crc.update(bytes);
        return crc.getValue();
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
