package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.batik.transcoder.TranscoderInput;
import org.apache.batik.transcoder.TranscoderOutput;
import org.apache.batik.transcoder.image.PNGTranscoder;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.poi.sl.usermodel.PictureData;
import org.apache.poi.util.Units;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFPictureData;
import org.apache.poi.xslf.usermodel.XSLFPictureShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xwpf.usermodel.Document;
import org.apache.poi.xwpf.usermodel.ParagraphAlignment;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPageSz;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTSectPr;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.Dimension;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Converts raster and vector images (JPG, PNG, WEBP, BMP, GIF, TIFF, HEIC, SVG)
 * into single- or multi-page document containers (PDF, DOCX, PPTX).
 */
@Slf4j
@Component
public class ImageDocumentEngine implements ConversionEngine {

    public static final Set<String> SUPPORTED_INPUTS = Set.of(
            "png", "jpg", "jpeg", "webp", "bmp", "gif", "tiff", "tif", "heic", "heif", "svg"
    );
    public static final Set<String> SUPPORTED_OUTPUTS = Set.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html");

    private static final float PAGE_MARGIN_PT = 24.0f;
    private static final double DOCX_MAX_W_PT = 468.0;
    private static final double DOCX_MAX_H_PT = 640.0;
    private static final int PPTX_SLIDE_W_PT = 960;
    private static final int PPTX_SLIDE_H_PT = 540;
    private static final double PPTX_MARGIN_PT = 24.0;

    @Override
    public String getName() {
        return "image-doc";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = com.code.acklet.converter.ConversionFormat.normalizeExtension(inputType);
        String out = com.code.acklet.converter.ConversionFormat.normalizeExtension(outputType);
        return SUPPORTED_INPUTS.contains(in) && SUPPORTED_OUTPUTS.contains(out);
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        if (listener != null) listener.onProgress(15);
        convertMultiple(List.of(source), List.of(inExt != null ? inExt : extractExt(source)), outExt, target, options);
        if (listener != null) listener.onProgress(100);
    }

    /**
     * Converts one or more ordered source images into a single PDF, DOCX, or PPTX document.
     */
    public static void convertMultiple(
            List<Path> sources,
            List<String> extensions,
            String outExt,
            Path target,
            ConversionOptions options
    ) throws Exception {
        if (sources == null || sources.isEmpty()) {
            throw new ConversionException("EMPTY_FILE: No images were provided for conversion.");
        }
        String out = com.code.acklet.converter.ConversionFormat.normalizeExtension(outExt);
        switch (out) {
            case "pdf" -> convertImagesToPdf(sources, extensions, target, options);
            case "docx" -> convertImagesToDocx(sources, extensions, target, options);
            case "pptx" -> convertImagesToPptx(sources, extensions, target, options);
            case "odt", "odp", "rtf", "html" -> convertImagesToStructuredDocument(sources, extensions, out, target);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported image document target: " + outExt);
        }
    }

    private static void convertImagesToPdf(
            List<Path> sources,
            List<String> extensions,
            Path targetPdf,
            ConversionOptions options
    ) throws Exception {
        String pageSizeMode = options != null && options.getPdfPageSize() != null
                ? options.getPdfPageSize().toLowerCase(Locale.ROOT).trim()
                : "native";

        try (PDDocument document = new PDDocument()) {
            for (int i = 0; i < sources.size(); i++) {
                Path src = sources.get(i);
                String ext = (extensions != null && i < extensions.size() && extensions.get(i) != null)
                        ? extensions.get(i)
                        : extractExt(src);
                BufferedImage bimg = decodeImage(src, ext);

                PDRectangle pageRect = resolvePdfPageRect(pageSizeMode, bimg.getWidth(), bimg.getHeight());
                PDPage page = new PDPage(pageRect);
                document.addPage(page);

                PDImageXObject pdImage = LosslessFactory.createFromImage(document, bimg);
                try (PDPageContentStream cs = new PDPageContentStream(document, page)) {
                    if ("native".equals(pageSizeMode)) {
                        cs.drawImage(pdImage, 0, 0, pageRect.getWidth(), pageRect.getHeight());
                    } else {
                        float availW = Math.max(1f, pageRect.getWidth() - (2f * PAGE_MARGIN_PT));
                        float availH = Math.max(1f, pageRect.getHeight() - (2f * PAGE_MARGIN_PT));
                        double scale = Math.min(availW / (double) bimg.getWidth(), availH / (double) bimg.getHeight());
                        float drawW = (float) (bimg.getWidth() * scale);
                        float drawH = (float) (bimg.getHeight() * scale);
                        float x = (pageRect.getWidth() - drawW) / 2f;
                        float y = (pageRect.getHeight() - drawH) / 2f;
                        cs.drawImage(pdImage, x, y, drawW, drawH);
                    }
                }
            }
            document.save(targetPdf.toFile());
        }
    }

    private static PDRectangle resolvePdfPageRect(String mode, int imgW, int imgH) {
        return switch (mode) {
            case "a4" -> PDRectangle.A4;
            case "letter" -> PDRectangle.LETTER;
            default -> new PDRectangle(Math.max(1, imgW), Math.max(1, imgH));
        };
    }

    private static void convertImagesToDocx(
            List<Path> sources,
            List<String> extensions,
            Path targetDocx,
            ConversionOptions options
    ) throws Exception {
        String pageSizeMode = options != null && options.getPdfPageSize() != null
                ? options.getPdfPageSize().toLowerCase(Locale.ROOT).trim()
                : "native";

        try (XWPFDocument docx = new XWPFDocument();
             OutputStream out = Files.newOutputStream(targetDocx)) {

            if ("a4".equals(pageSizeMode) || "letter".equals(pageSizeMode)) {
                CTSectPr sectPr = docx.getDocument().getBody().isSetSectPr()
                        ? docx.getDocument().getBody().getSectPr()
                        : docx.getDocument().getBody().addNewSectPr();
                CTPageSz pgSz = sectPr.isSetPgSz() ? sectPr.getPgSz() : sectPr.addNewPgSz();
                if ("a4".equals(pageSizeMode)) {
                    pgSz.setW(BigInteger.valueOf(11906));
                    pgSz.setH(BigInteger.valueOf(16838));
                } else {
                    pgSz.setW(BigInteger.valueOf(12240));
                    pgSz.setH(BigInteger.valueOf(15840));
                }
            }

            for (int i = 0; i < sources.size(); i++) {
                Path src = sources.get(i);
                String ext = (extensions != null && i < extensions.size() && extensions.get(i) != null)
                        ? extensions.get(i)
                        : extractExt(src);
                BufferedImage bimg = decodeImage(src, ext);
                byte[] pngBytes = encodeAsPng(bimg);

                XWPFParagraph p = docx.createParagraph();
                p.setAlignment(ParagraphAlignment.CENTER);
                if (i > 0) {
                    p.setPageBreak(true);
                }

                double scale = Math.min(
                        DOCX_MAX_W_PT / Math.max(1.0, bimg.getWidth()),
                        DOCX_MAX_H_PT / Math.max(1.0, bimg.getHeight())
                );
                // Keep reasonable minimum/proportional display size without upscaling tiny thumbnails wildly
                scale = Math.min(scale, 1.0);
                double drawW = Math.max(24.0, bimg.getWidth() * scale);
                double drawH = Math.max(24.0, bimg.getHeight() * scale);
                if (drawW < 180.0 && drawH < 180.0) {
                    double upScale = Math.min(DOCX_MAX_W_PT / Math.max(1.0, bimg.getWidth()),
                            DOCX_MAX_H_PT / Math.max(1.0, bimg.getHeight()));
                    drawW = Math.max(drawW, Math.min(320.0, bimg.getWidth() * upScale));
                    drawH = drawW * (bimg.getHeight() / (double) Math.max(1, bimg.getWidth()));
                }

                XWPFRun run = p.createRun();
                String filename = src.getFileName() != null ? src.getFileName().toString() : ("image-" + (i + 1) + ".png");
                try (ByteArrayInputStream bais = new ByteArrayInputStream(pngBytes)) {
                    run.addPicture(
                            bais,
                            Document.PICTURE_TYPE_PNG,
                            filename,
                            Units.toEMU(drawW),
                            Units.toEMU(drawH)
                    );
                }
            }

            docx.write(out);
        }
    }

    private static void convertImagesToPptx(
            List<Path> sources,
            List<String> extensions,
            Path targetPptx,
            ConversionOptions options
    ) throws Exception {
        try (XMLSlideShow ppt = new XMLSlideShow();
             OutputStream out = Files.newOutputStream(targetPptx)) {
            ppt.setPageSize(new Dimension(PPTX_SLIDE_W_PT, PPTX_SLIDE_H_PT));

            double availW = PPTX_SLIDE_W_PT - (2.0 * PPTX_MARGIN_PT);
            double availH = PPTX_SLIDE_H_PT - (2.0 * PPTX_MARGIN_PT);

            for (int i = 0; i < sources.size(); i++) {
                Path src = sources.get(i);
                String ext = (extensions != null && i < extensions.size() && extensions.get(i) != null)
                        ? extensions.get(i)
                        : extractExt(src);
                BufferedImage bimg = decodeImage(src, ext);
                byte[] pngBytes = encodeAsPng(bimg);

                XSLFSlide slide = ppt.createSlide();
                XSLFPictureData picData = ppt.addPicture(pngBytes, PictureData.PictureType.PNG);
                XSLFPictureShape picShape = slide.createPicture(picData);

                double scale = Math.min(availW / Math.max(1.0, bimg.getWidth()), availH / Math.max(1.0, bimg.getHeight()));
                double drawW = Math.max(1.0, bimg.getWidth() * scale);
                double drawH = Math.max(1.0, bimg.getHeight() * scale);
                double x = (PPTX_SLIDE_W_PT - drawW) / 2.0;
                double y = (PPTX_SLIDE_H_PT - drawH) / 2.0;
                picShape.setAnchor(new Rectangle2D.Double(x, y, drawW, drawH));
            }

            ppt.write(out);
        }
    }

    private static void convertImagesToStructuredDocument(
            List<Path> sources,
            List<String> extensions,
            String outFormat,
            Path target
    ) throws Exception {
        List<com.code.acklet.converter.engine.doc.StructuredDocument.DocBlock> blocks = new java.util.ArrayList<>();
        for (int i = 0; i < sources.size(); i++) {
            Path src = sources.get(i);
            String ext = (extensions != null && i < extensions.size() && extensions.get(i) != null)
                    ? extensions.get(i)
                    : extractExt(src);
            BufferedImage bimg = decodeImage(src, ext);
            byte[] pngBytes = encodeAsPng(bimg);
            if (i > 0 && ("odt".equals(outFormat) || "odp".equals(outFormat) || "rtf".equals(outFormat))) {
                blocks.add(new com.code.acklet.converter.engine.doc.StructuredDocument.ParagraphBlock(
                        List.of(), 0, false, "center", true));
            }
            String alt = src.getFileName() != null ? src.getFileName().toString() : ("Image " + (i + 1));
            blocks.add(new com.code.acklet.converter.engine.doc.StructuredDocument.ImageBlock(
                    pngBytes,
                    "image/png",
                    Math.max(24.0, bimg.getWidth()),
                    Math.max(24.0, bimg.getHeight()),
                    "center",
                    alt
            ));
        }

        String rawName = sources.get(0).getFileName() != null ? sources.get(0).getFileName().toString() : "images";
        int dot = rawName.lastIndexOf('.');
        String baseName = dot > 0 ? rawName.substring(0, dot) : rawName;
        var metadata = new com.code.acklet.converter.engine.doc.StructuredDocument.Metadata(
                baseName, null, "en");
        var structured = new com.code.acklet.converter.engine.doc.StructuredDocument(metadata, blocks);
        com.code.acklet.converter.engine.doc.StructuredDocumentRenderer.render(structured, outFormat, target, baseName);
    }

    public static BufferedImage decodeImage(Path source, String ext) throws Exception {
        String norm = com.code.acklet.converter.ConversionFormat.normalizeExtension(
                ext != null ? ext : extractExt(source));
        if ("svg".equals(norm)) {
            BufferedImage svgImg = decodeSvg(source);
            if (svgImg != null) return svgImg;
        }

        if (!"heic".equals(norm)) {
            try {
                BufferedImage img = ImageIO.read(source.toFile());
                if (img != null && img.getWidth() > 0 && img.getHeight() > 0) {
                    return img;
                }
            } catch (IOException e) {
                log.debug("Standard ImageIO.read failed for {}: {}", source.getFileName(), e.getMessage());
            }
        }

        BufferedImage transcoded = decodeViaSystemTools(source);
        if (transcoded != null && transcoded.getWidth() > 0 && transcoded.getHeight() > 0) {
            return transcoded;
        }
        throw new ConversionException("CORRUPTED_FILE: Unable to decode image file: " + (source.getFileName() != null ? source.getFileName() : norm));
    }

    private static BufferedImage decodeSvg(Path source) {
        try (InputStream in = Files.newInputStream(source);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PNGTranscoder transcoder = new PNGTranscoder();
            transcoder.addTranscodingHint(PNGTranscoder.KEY_WIDTH, 1200f);
            transcoder.transcode(new TranscoderInput(in), new TranscoderOutput(baos));
            return ImageIO.read(new ByteArrayInputStream(baos.toByteArray()));
        } catch (Exception e) {
            log.debug("SVG rasterization failed for {}: {}", source.getFileName(), e.getMessage());
            return null;
        }
    }

    private static BufferedImage decodeViaSystemTools(Path source) {
        Path tmpPng = null;
        try {
            tmpPng = Files.createTempFile("acklet-img-decode-", ".png");
            String srcStr = source.toAbsolutePath().toString();
            String dstStr = tmpPng.toAbsolutePath().toString();
            String homeFfmpeg = Path.of(System.getProperty("user.home", ""), ".local", "bin", "ffmpeg").toString();

            List<List<String>> candidates = new java.util.ArrayList<>(List.of(
                    List.of("/usr/bin/sips", "-s", "format", "png", srcStr, "--out", dstStr),
                    List.of("heif-convert", srcStr, dstStr),
                    List.of("/opt/homebrew/bin/heif-convert", srcStr, dstStr),
                    List.of("dwebp", srcStr, "-o", dstStr),
                    List.of("/opt/homebrew/bin/dwebp", srcStr, "-o", dstStr),
                    List.of("ffmpeg", "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of(homeFfmpeg, "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of("/opt/homebrew/bin/ffmpeg", "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of("/usr/local/bin/ffmpeg", "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of("magick", srcStr, dstStr)
            ));

            for (List<String> cmd : candidates) {
                if (runCommand(cmd) && Files.exists(tmpPng) && Files.size(tmpPng) > 0) {
                    BufferedImage img = ImageIO.read(tmpPng.toFile());
                    if (img != null && img.getWidth() > 0 && img.getHeight() > 0) {
                        return img;
                    }
                }
            }
        } catch (Exception e) {
            log.debug("CLI image fallback failed: {}", e.getMessage());
        } finally {
            if (tmpPng != null) {
                try {
                    Files.deleteIfExists(tmpPng);
                } catch (IOException ignored) {}
            }
        }
        return null;
    }

    private static boolean runCommand(List<String> command) {
        try {
            ProcessBuilder pb = new ProcessBuilder(command);
            pb.redirectErrorStream(true);
            Process p = pb.start();
            p.getInputStream().readAllBytes();
            boolean finished = p.waitFor(20, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                return false;
            }
            return p.exitValue() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    private static byte[] encodeAsPng(BufferedImage bimg) throws IOException {
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            if (!ImageIO.write(bimg, "png", baos)) {
                BufferedImage rgb = new BufferedImage(bimg.getWidth(), bimg.getHeight(), BufferedImage.TYPE_INT_RGB);
                rgb.getGraphics().drawImage(bimg, 0, 0, null);
                ImageIO.write(rgb, "png", baos);
            }
            return baos.toByteArray();
        }
    }

    private static String extractExt(Path p) {
        if (p == null || p.getFileName() == null) return "";
        String name = p.getFileName().toString();
        int dot = name.lastIndexOf('.');
        return (dot >= 0 && dot < name.length() - 1) ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
    }
}
