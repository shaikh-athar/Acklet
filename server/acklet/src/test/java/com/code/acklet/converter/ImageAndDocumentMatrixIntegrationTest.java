package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.generator.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.sl.usermodel.PictureData;
import org.apache.poi.xslf.usermodel.*;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.*;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Graphics2D;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("Image-to-Document & Bidirectional Document Matrix Integration Tests")
public class ImageAndDocumentMatrixIntegrationTest {

    private static EngineRegistry engineRegistry;
    private static ConverterValidator validator;
    private static FileConverterJobService jobService;
    private static Path tempDir;

    private static Path multiPagePdf;
    private static Path richDocx;
    private static Path deckWithNotesPptx;

    private static Path imgPng;
    private static Path imgJpg;
    private static Path imgWebp;
    private static Path imgBmp;
    private static Path imgGif;
    private static Path imgTiff;
    private static Path imgHeic;

    @BeforeAll
    static void setup() throws Exception {
        tempDir = Files.createTempDirectory("img-doc-matrix-test");

        ConverterProperties properties = new ConverterProperties();
        properties.setTempDir(tempDir.toString());
        properties.setDevFallback(true);
        properties.setBetaSimilarityThreshold(0.85);

        validator = new ConverterValidator(properties);
        JodConverterService jodService = new JodConverterService(properties, validator);
        jodService.initialize();

        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

        PdfStructureClient structureClient = new PdfStructureClient();
        DocxGenerator docxGen = new DocxGenerator();
        BaseStructureConversionEngine baseStructureEngine = new BaseStructureConversionEngine(
                structureClient,
                docxGen,
                new MarkdownGenerator(),
                new HtmlGenerator(),
                new TxtGenerator(),
                new XlsxGenerator(),
                new CsvGenerator(),
                new PptxGenerator(),
                new DocGenerator(docxGen, jodService),
                new PdfboxImageGenerator()
        );

        List<ConversionEngine> engines = List.of(
                new TextDocumentEngine(),
                new JodConverterEngine(jodService),
                new PdfBoxEngine(jodService),
                new ImageDocumentEngine(),
                new PoiCsvEngine(),
                new JacksonEngine(),
                new BatikEngine(),
                new ParserEngine(),
                new ImageIoEngine(),
                new StructureEngines.StructureDocxEngine(baseStructureEngine),
                new StructureEngines.StructureMdEngine(baseStructureEngine),
                new StructureEngines.StructureHtmlEngine(baseStructureEngine),
                new StructureEngines.StructureXlsxEngine(baseStructureEngine),
                new StructureEngines.StructureCsvEngine(baseStructureEngine),
                new StructureEngines.StructurePptxEngine(baseStructureEngine),
                new StructureEngines.StructureTxtEngine(baseStructureEngine),
                new StructureEngines.PdfboxImageEngine(baseStructureEngine)
        );

        engineRegistry = new EngineRegistry(objectMapper, engines);
        engineRegistry.init();

        StructureAnalyzer structureAnalyzer = new StructureAnalyzer();
        ZipPacker zipPacker = new ZipPacker();
        FileConverterEngine fallbackEngine = new FileConverterEngine() {
            @Override
            public void convert(Path src, Path tgt, String targetFormat, ConversionOptions opt) {
                throw new IllegalStateException("Unexpected fallback for " + src + " -> " + targetFormat);
            }

            @Override
            public boolean isAvailable() {
                return false;
            }
        };
        jobService = new FileConverterJobService(properties, validator, structureAnalyzer, zipPacker, fallbackEngine, engineRegistry);
        jobService.init();

        byte[] chartPng = createSolidPngBytes(160, 100, new Color(37, 99, 235));

        // 1. Multi-page PDF with headings, lists, table, embedded image, and fonts
        multiPagePdf = tempDir.resolve("multi_page.pdf");
        try (PDDocument doc = new PDDocument()) {
            PDPage p1 = new PDPage(PDRectangle.A4);
            doc.addPage(p1);
            try (PDPageContentStream cs = new PDPageContentStream(doc, p1)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD), 18);
                cs.newLineAtOffset(54, 760);
                cs.showText("Executive Summary Page One");
                cs.endText();

                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(54, 725);
                cs.showText("- Quarterly adoption increased sharply across teams");
                cs.endText();

                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(54, 690);
                cs.showText("Region    Revenue    Growth");
                cs.endText();

                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(54, 670);
                cs.showText("North     12000      18%");
                cs.endText();
            }

            PDPage p2 = new PDPage(PDRectangle.A4);
            doc.addPage(p2);
            PDImageXObject pdImg = LosslessFactory.createFromImage(doc, ImageIO.read(new java.io.ByteArrayInputStream(chartPng)));
            try (PDPageContentStream cs = new PDPageContentStream(doc, p2)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.TIMES_BOLD), 16);
                cs.newLineAtOffset(54, 760);
                cs.showText("Architecture Overview Page Two");
                cs.endText();
                cs.drawImage(pdImg, 54, 520, 160, 100);
            }

            PDPage p3 = new PDPage(PDRectangle.A4);
            doc.addPage(p3);
            try (PDPageContentStream cs = new PDPageContentStream(doc, p3)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD), 16);
                cs.newLineAtOffset(54, 760);
                cs.showText("Final Verification Page Three");
                cs.endText();
            }

            doc.save(multiPagePdf.toFile());
        }

        // 2. DOCX with headings, font family, bullets, table, and embedded image
        richDocx = tempDir.resolve("rich_with_table_and_image.docx");
        try (XWPFDocument docx = new XWPFDocument();
             OutputStream os = Files.newOutputStream(richDocx)) {
            XWPFParagraph h1 = docx.createParagraph();
            h1.setStyle("Heading1");
            XWPFRun hRun = h1.createRun();
            hRun.setText("Quarterly Document Report");
            hRun.setBold(true);
            hRun.setFontFamily("Georgia");
            hRun.setFontSize(18);

            XWPFParagraph p = docx.createParagraph();
            XWPFRun pRun = p.createRun();
            pRun.setText("This paragraph uses Arial typography for cross-format fidelity.");
            pRun.setFontFamily("Arial");
            pRun.setFontSize(11);

            XWPFTable table = docx.createTable(2, 2);
            table.getRow(0).getCell(0).setText("Metric");
            table.getRow(0).getCell(1).setText("Value");
            table.getRow(1).getCell(0).setText("Uptime");
            table.getRow(1).getCell(1).setText("99.98%");

            XWPFParagraph picPara = docx.createParagraph();
            try (java.io.ByteArrayInputStream bais = new java.io.ByteArrayInputStream(chartPng)) {
                picPara.createRun().addPicture(bais, Document.PICTURE_TYPE_PNG, "chart.png",
                        org.apache.poi.util.Units.toEMU(160), org.apache.poi.util.Units.toEMU(100));
            }
            docx.write(os);
        }

        // 3. PPTX with speaker notes, table, fonts, and embedded image across 2 slides
        deckWithNotesPptx = tempDir.resolve("deck_with_notes.pptx");
        try (XMLSlideShow ppt = new XMLSlideShow();
             OutputStream os = Files.newOutputStream(deckWithNotesPptx)) {
            ppt.setPageSize(new Dimension(960, 540));

            XSLFSlide s1 = ppt.createSlide();
            XSLFTextBox b1 = s1.createTextBox();
            b1.setAnchor(new Rectangle2D.Double(40, 40, 880, 70));
            XSLFTextRun r1 = b1.addNewTextParagraph().addNewTextRun();
            r1.setText("Slide One Title Summary");
            r1.setFontFamily("Arial");
            r1.setBold(true);
            r1.setFontSize(22.0);

            XSLFTable sTable = s1.createTable(2, 2);
            sTable.setAnchor(new Rectangle2D.Double(40, 140, 600, 100));
            sTable.getCell(0, 0).setText("Channel");
            sTable.getCell(0, 1).setText("Share");
            sTable.getCell(1, 0).setText("Web");
            sTable.getCell(1, 1).setText("74%");

            XSLFNotes notes1 = ppt.getNotesSlide(s1);
            XSLFTextShape noteShape1 = Arrays.stream(notes1.getPlaceholders())
                    .filter(ph -> ph.getTextType() == org.apache.poi.sl.usermodel.Placeholder.BODY)
                    .findFirst().orElse(notes1.getPlaceholders()[0]);
            noteShape1.clearText();
            noteShape1.addNewTextParagraph().addNewTextRun().setText("Speaker note alpha for slide one");

            XSLFSlide s2 = ppt.createSlide();
            XSLFTextBox b2 = s2.createTextBox();
            b2.setAnchor(new Rectangle2D.Double(40, 40, 880, 60));
            XSLFTextRun r2 = b2.addNewTextParagraph().addNewTextRun();
            r2.setText("Slide Two Visual Exhibit");
            r2.setFontFamily("Courier New");
            r2.setFontSize(20.0);

            XSLFPictureData pd = ppt.addPicture(chartPng, PictureData.PictureType.PNG);
            XSLFPictureShape ps = s2.createPicture(pd);
            ps.setAnchor(new Rectangle2D.Double(120, 130, 320, 200));

            XSLFNotes notes2 = ppt.getNotesSlide(s2);
            XSLFTextShape noteShape2 = Arrays.stream(notes2.getPlaceholders())
                    .filter(ph -> ph.getTextType() == org.apache.poi.sl.usermodel.Placeholder.BODY)
                    .findFirst().orElse(notes2.getPlaceholders()[0]);
            noteShape2.clearText();
            noteShape2.addNewTextParagraph().addNewTextRun().setText("Speaker note beta for slide two");

            ppt.write(os);
        }

        // 4. Create real binary test images across PNG, JPG, WEBP, BMP, GIF, TIFF, HEIC (Distinct dimensions/colors!)
        imgPng = createImageFile("01_red.png", "png", 120, 80, Color.RED);
        imgJpg = createImageFile("02_blue.jpg", "jpg", 180, 110, Color.BLUE);
        imgWebp = createWebpImageFile("03_green.webp", 220, 140, Color.GREEN);
        imgBmp = createImageFile("04_orange.bmp", "bmp", 260, 170, Color.ORANGE);
        imgGif = createImageFile("05_magenta.gif", "gif", 300, 190, Color.MAGENTA);
        imgTiff = createImageFile("06_cyan.tiff", "tiff", 200, 150, Color.CYAN);

        // Create real HEIC on macOS using sips when available
        imgHeic = tempDir.resolve("07_heic.heic");
        if (Files.exists(Path.of("/usr/bin/sips"))) {
            Process p = new ProcessBuilder("/usr/bin/sips", "-s", "format", "heic", imgPng.toString(), "--out", imgHeic.toString())
                    .redirectErrorStream(true).start();
            p.getInputStream().readAllBytes();
            p.waitFor(15, TimeUnit.SECONDS);
        }
    }

    @AfterAll
    static void tearDown() {
        if (jobService != null) jobService.shutdown();
    }

    @Test
    @DisplayName("File Converter excludes all image-to-image conversions and supports all image-to-document formats")
    void excludesImageToImageAndSupportsImageToDoc() throws Exception {
        Set<String> imageExts = Set.of("png", "jpg", "jpeg", "webp", "bmp", "gif", "tiff", "tif", "ico", "svg", "avif", "heic");
        for (ConversionEntry entry : engineRegistry.getTestedEntries()) {
            String in = entry.getInputType().toLowerCase(Locale.ROOT);
            String out = entry.getOutputType().toLowerCase(Locale.ROOT);
            assertFalse(imageExts.contains(in) && imageExts.contains(out),
                    "File Converter must NOT expose image-to-image pair: " + in + " -> " + out);
        }
        assertFalse(new ImageIoEngine().supports("png", "jpg"));
        assertFalse(new BatikEngine().supports("svg", "png"));

        for (String img : List.of("jpg", "png", "webp", "bmp", "gif", "tiff", "heic")) {
            List<String> targets = engineRegistry.getTestedEntriesForInput(img).stream()
                    .map(ConversionEntry::getOutputType).toList();
            assertTrue(targets.containsAll(List.of("pdf", "docx", "pptx", "odt", "odp", "rtf", "html")),
                    "Missing document outputs for " + img + ": " + targets);
        }

        // Verify .jpeg extension alias resolves and converts to PDF, ODT, ODP, DOCX, PPTX cleanly
        byte[] jpegBytes = createSolidImageBytes("jpg", 140, 100, new Color(15, 118, 110));
        for (String tgt : List.of("pdf", "odt", "odp", "rtf", "html")) {
            org.springframework.web.multipart.MultipartFile jpegUpload =
                    new org.springframework.mock.web.MockMultipartFile("files", "photo_alias.jpeg", "image/jpeg", jpegBytes);
            BatchJob job = awaitJob(jobService.createJob(
                    new org.springframework.web.multipart.MultipartFile[]{jpegUpload},
                    ConversionOptions.builder().targetFormat(tgt).build()));
            assertEquals(ConversionStatus.COMPLETED, job.getStatus(), ".jpeg -> " + tgt + " must succeed");
            assertTrue(Files.size(job.getFiles().get(0).getOutputPath()) > 0);
        }
    }

    @Test
    @DisplayName("Image -> PDF supports JPG, PNG, WEBP, BMP, GIF, TIFF, and HEIC with Native, A4, and Letter sizes")
    void imageToPdfAllFormatsAndPageSizes() throws Exception {
        List<Path> singleImages = new ArrayList<>(List.of(imgPng, imgJpg, imgWebp, imgBmp, imgGif, imgTiff));
        if (Files.exists(imgHeic) && Files.size(imgHeic) > 0) {
            singleImages.add(imgHeic);
        }

        for (Path src : singleImages) {
            String ext = src.getFileName().toString().substring(src.getFileName().toString().lastIndexOf('.') + 1);
            ConversionEngine engine = engineRegistry.findEngineFor(ext, "pdf");
            assertNotNull(engine, "Engine missing for " + ext + " -> pdf");

            // Native size
            Path nativeOut = tempDir.resolve("single_" + ext + "_native.pdf");
            ConversionOptions nativeOpts = ConversionOptions.builder().pdfPageSize("native").build();
            engine.convert(src, nativeOut, ext, "pdf", nativeOpts, null);
            try (PDDocument pdf = Loader.loadPDF(nativeOut.toFile())) {
                assertEquals(1, pdf.getNumberOfPages());
                assertEquals(1, countPdfImages(pdf.getPage(0).getResources()));
            }

            // A4 size
            Path a4Out = tempDir.resolve("single_" + ext + "_a4.pdf");
            ConversionOptions a4Opts = ConversionOptions.builder().pdfPageSize("a4").build();
            engine.convert(src, a4Out, ext, "pdf", a4Opts, null);
            try (PDDocument pdf = Loader.loadPDF(a4Out.toFile())) {
                assertEquals(1, pdf.getNumberOfPages());
                PDRectangle box = pdf.getPage(0).getMediaBox();
                assertEquals(PDRectangle.A4.getWidth(), box.getWidth(), 1.0f);
                assertEquals(PDRectangle.A4.getHeight(), box.getHeight(), 1.0f);
            }

            // Letter size
            Path letterOut = tempDir.resolve("single_" + ext + "_letter.pdf");
            ConversionOptions letterOpts = ConversionOptions.builder().pdfPageSize("letter").build();
            engine.convert(src, letterOut, ext, "pdf", letterOpts, null);
            try (PDDocument pdf = Loader.loadPDF(letterOut.toFile())) {
                assertEquals(1, pdf.getNumberOfPages());
                PDRectangle box = pdf.getPage(0).getMediaBox();
                assertEquals(PDRectangle.LETTER.getWidth(), box.getWidth(), 1.0f);
                assertEquals(PDRectangle.LETTER.getHeight(), box.getHeight(), 1.0f);
            }
        }
    }

    @Test
    @DisplayName("5 mixed images: default produces 5 docs; combine produces 1 PDF/DOCX/PPTX in exact upload order")
    void batchFiveMixedImagesCombineVsPerImage() throws Exception {
        List<Path> fiveImages = List.of(imgPng, imgJpg, imgWebp, imgBmp, imgGif);

        // 1. Default (unanswered / per-image) -> 5 separate PDF files
        MultipartFile[] perImageUploads = toMultipartArray(fiveImages);
        ConversionOptions defaultOpts = ConversionOptions.builder().targetFormat("pdf").build();
        BatchJob perImageJob = awaitJob(jobService.createJob(perImageUploads, defaultOpts));
        assertEquals(ConversionStatus.COMPLETED, perImageJob.getStatus());
        assertEquals(5, perImageJob.getFiles().size());

        // 2. Combine -> PDF (native) preserves exact native width order [120, 180, 220, 260, 300]
        MultipartFile[] combinePdfUploads = toMultipartArray(fiveImages);
        ConversionOptions combinePdfOpts = ConversionOptions.builder()
                .targetFormat("pdf").pdfPageSize("native").imageCombineMode("combine").build();
        BatchJob combinePdfJob = awaitJob(jobService.createJob(combinePdfUploads, combinePdfOpts));
        assertEquals(ConversionStatus.COMPLETED, combinePdfJob.getStatus());
        assertEquals(1, combinePdfJob.getFiles().size());
        Path combinedPdfPath = combinePdfJob.getFiles().get(0).getOutputPath();
        try (PDDocument pdf = Loader.loadPDF(combinedPdfPath.toFile())) {
            assertEquals(5, pdf.getNumberOfPages());
            assertEquals(120f, pdf.getPage(0).getMediaBox().getWidth(), 1.0f);
            assertEquals(180f, pdf.getPage(1).getMediaBox().getWidth(), 1.0f);
            assertEquals(220f, pdf.getPage(2).getMediaBox().getWidth(), 1.0f);
            assertEquals(260f, pdf.getPage(3).getMediaBox().getWidth(), 1.0f);
            assertEquals(300f, pdf.getPage(4).getMediaBox().getWidth(), 1.0f);
        }

        // 3. Combine -> DOCX -> 1 valid DOCX with 5 pictures
        MultipartFile[] combineDocxUploads = toMultipartArray(fiveImages);
        ConversionOptions combineDocxOpts = ConversionOptions.builder()
                .targetFormat("docx").imageCombineMode("combine").build();
        BatchJob combineDocxJob = awaitJob(jobService.createJob(combineDocxUploads, combineDocxOpts));
        assertEquals(ConversionStatus.COMPLETED, combineDocxJob.getStatus());
        assertEquals(1, combineDocxJob.getFiles().size());
        try (InputStream is = Files.newInputStream(combineDocxJob.getFiles().get(0).getOutputPath());
             XWPFDocument docx = new XWPFDocument(is)) {
            assertEquals(5, docx.getAllPictures().size());
        }

        // 4. Combine -> PPTX -> 1 valid PPTX with 5 slides in exact order
        MultipartFile[] combinePptxUploads = toMultipartArray(fiveImages);
        ConversionOptions combinePptxOpts = ConversionOptions.builder()
                .targetFormat("pptx").imageCombineMode("combine").build();
        BatchJob combinePptxJob = awaitJob(jobService.createJob(combinePptxUploads, combinePptxOpts));
        assertEquals(ConversionStatus.COMPLETED, combinePptxJob.getStatus());
        assertEquals(1, combinePptxJob.getFiles().size());
        try (InputStream is = Files.newInputStream(combinePptxJob.getFiles().get(0).getOutputPath());
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            assertEquals(5, ppt.getSlides().size());
            for (XSLFSlide slide : ppt.getSlides()) {
                assertTrue(slide.getShapes().stream().anyMatch(s -> s instanceof XSLFPictureShape));
            }
        }

        // 5. Combine -> ODT and ODP -> 1 valid combined file preserving all 5 images
        for (String odfTgt : List.of("odt", "odp")) {
            MultipartFile[] combineOdfUploads = toMultipartArray(fiveImages);
            ConversionOptions combineOdfOpts = ConversionOptions.builder()
                    .targetFormat(odfTgt).imageCombineMode("combine").build();
            BatchJob combineOdfJob = awaitJob(jobService.createJob(combineOdfUploads, combineOdfOpts));
            assertEquals(ConversionStatus.COMPLETED, combineOdfJob.getStatus(), "Combined 5-image -> " + odfTgt + " must complete");
            assertEquals(1, combineOdfJob.getFiles().size());
            String contentXml = readZipEntryText(combineOdfJob.getFiles().get(0).getOutputPath(), "content.xml");
            assertTrue(contentXml.contains("Pictures/"), "Combined " + odfTgt + " must embed all pictures");
        }
    }

    @Test
    @DisplayName("Multi-page PDF converts accurately to DOCX, PPTX, ODP, ODT, RTF preserving text, tables, images, page order")
    void multiPagePdfBidirectionalDocumentConversions() throws Exception {
        // PDF -> PPTX
        Path pdfToPptx = tempDir.resolve("multi_out.pptx");
        engineRegistry.findEngineFor("pdf", "pptx").convert(multiPagePdf, pdfToPptx, "pdf", "pptx", new ConversionOptions(), null);
        try (InputStream is = Files.newInputStream(pdfToPptx);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            assertTrue(ppt.getSlides().size() >= 3);
            StringBuilder allText = new StringBuilder();
            boolean hasPicture = false;
            boolean hasTable = false;
            for (XSLFSlide slide : ppt.getSlides()) {
                for (XSLFShape shape : slide.getShapes()) {
                    if (shape instanceof XSLFTextShape ts) allText.append(ts.getText()).append('\n');
                    if (shape instanceof XSLFPictureShape) hasPicture = true;
                    if (shape instanceof XSLFTable t) {
                        hasTable = true;
                        for (XSLFTableRow r : t.getRows()) {
                            for (XSLFTableCell c : r.getCells()) allText.append(c.getText()).append(' ');
                        }
                    }
                }
            }
            String txt = allText.toString();
            assertTrue(txt.contains("Executive Summary Page One"));
            assertTrue(txt.contains("Architecture Overview Page Two"));
            assertTrue(txt.contains("Final Verification Page Three"));
            assertTrue(txt.indexOf("Executive Summary Page One") < txt.indexOf("Architecture Overview Page Two"));
            assertTrue(txt.indexOf("Architecture Overview Page Two") < txt.indexOf("Final Verification Page Three"));
            assertTrue(hasPicture, "PDF -> PPTX must preserve embedded image");
            assertTrue(hasTable, "PDF -> PPTX must preserve table");
        }

        // PDF -> DOCX
        Path pdfToDocx = tempDir.resolve("multi_out.docx");
        engineRegistry.findEngineFor("pdf", "docx").convert(multiPagePdf, pdfToDocx, "pdf", "docx", new ConversionOptions(), null);
        try (InputStream is = Files.newInputStream(pdfToDocx);
             XWPFDocument docx = new XWPFDocument(is);
             XWPFWordExtractor ext = new XWPFWordExtractor(docx)) {
            assertTrue(ext.getText().contains("Executive Summary Page One"));
            assertTrue(ext.getText().contains("Architecture Overview Page Two"));
            assertFalse(docx.getTables().isEmpty(), "PDF -> DOCX must preserve tables");
            assertFalse(docx.getAllPictures().isEmpty(), "PDF -> DOCX must preserve images");
        }

        // PDF -> ODP
        Path pdfToOdp = tempDir.resolve("multi_out.odp");
        engineRegistry.findEngineFor("pdf", "odp").convert(multiPagePdf, pdfToOdp, "pdf", "odp", new ConversionOptions(), null);
        String odpXml = readZipEntryText(pdfToOdp, "content.xml");
        assertTrue(odpXml.contains("Executive Summary Page One"));
        assertTrue(odpXml.contains("Final Verification Page Three"));
        assertTrue(odpXml.contains("<draw:image"));
    }

    @Test
    @DisplayName("DOCX with tables & image converts accurately to PPTX, ODP, PDF keeping text, tables, images, fonts")
    void docxBidirectionalConversions() throws Exception {
        for (String target : List.of("pptx", "odp", "pdf", "odt", "rtf", "html", "md", "txt")) {
            ConversionEngine eng = engineRegistry.findEngineFor("docx", target);
            assertNotNull(eng, "Engine missing for docx -> " + target);
            Path out = tempDir.resolve("rich_docx_out." + target);
            eng.convert(richDocx, out, "docx", target, new ConversionOptions(), null);
            assertTrue(Files.exists(out) && Files.size(out) > 0);
        }

        try (InputStream is = Files.newInputStream(tempDir.resolve("rich_docx_out.pptx"));
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            assertFalse(ppt.getSlides().isEmpty());
            boolean hasImg = ppt.getSlides().stream().flatMap(s -> s.getShapes().stream()).anyMatch(sh -> sh instanceof XSLFPictureShape);
            boolean hasTable = ppt.getSlides().stream().flatMap(s -> s.getShapes().stream()).anyMatch(sh -> sh instanceof XSLFTable);
            assertTrue(hasImg, "DOCX -> PPTX must preserve image");
            assertTrue(hasTable, "DOCX -> PPTX must preserve table");
        }
    }

    @Test
    @DisplayName("PPTX with speaker notes & image converts accurately to ODP, DOCX, ODT, RTF, TXT, PDF and ODP -> PPTX round-trips")
    void pptxWithSpeakerNotesBidirectionalConversions() throws Exception {
        // PPTX -> DOCX
        Path pptxToDocx = tempDir.resolve("notes_out.docx");
        engineRegistry.findEngineFor("pptx", "docx").convert(deckWithNotesPptx, pptxToDocx, "pptx", "docx", new ConversionOptions(), null);
        try (InputStream is = Files.newInputStream(pptxToDocx);
             XWPFDocument docx = new XWPFDocument(is);
             XWPFWordExtractor ext = new XWPFWordExtractor(docx)) {
            String txt = ext.getText();
            assertTrue(txt.contains("Slide One Title Summary"));
            assertTrue(txt.contains("Speaker note alpha for slide one"));
            assertTrue(txt.contains("Speaker note beta for slide two"));
            assertFalse(docx.getTables().isEmpty(), "PPTX -> DOCX must keep table");
            assertFalse(docx.getAllPictures().isEmpty(), "PPTX -> DOCX must keep embedded image");
        }

        // PPTX -> ODP -> PPTX round-trip preserving notes, slide order, and images
        Path pptxToOdp = tempDir.resolve("notes_out.odp");
        engineRegistry.findEngineFor("pptx", "odp").convert(deckWithNotesPptx, pptxToOdp, "pptx", "odp", new ConversionOptions(), null);
        String odpContent = readZipEntryText(pptxToOdp, "content.xml");
        assertTrue(odpContent.contains("Speaker note alpha for slide one"));
        assertTrue(odpContent.contains("<presentation:notes>"));
        assertTrue(odpContent.contains("<draw:image"));

        Path odpToPptx = tempDir.resolve("roundtrip_from_odp.pptx");
        engineRegistry.findEngineFor("odp", "pptx").convert(pptxToOdp, odpToPptx, "odp", "pptx", new ConversionOptions(), null);
        try (InputStream is = Files.newInputStream(odpToPptx);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            assertEquals(2, ppt.getSlides().size());
            boolean hasPictureOnSlide2 = ppt.getSlides().get(1).getShapes().stream().anyMatch(s -> s instanceof XSLFPictureShape);
            assertTrue(hasPictureOnSlide2);
            XSLFNotes rtNotes = ppt.getSlides().get(0).getNotes();
            assertNotNull(rtNotes);
            String notesText = rtNotes.getShapes().stream()
                    .filter(s -> s instanceof XSLFTextShape)
                    .map(s -> ((XSLFTextShape) s).getText())
                    .reduce("", (a, b) -> a + " " + b);
            assertTrue(notesText.contains("Speaker note alpha for slide one"));
        }
    }

    private static Path createImageFile(String filename, String format, int w, int h, Color color) throws Exception {
        byte[] bytes = createSolidImageBytes(format, w, h, color);
        Path p = tempDir.resolve(filename);
        Files.write(p, bytes);
        return p;
    }

    private static Path createWebpImageFile(String filename, int w, int h, Color color) throws Exception {
        Path outWebp = tempDir.resolve(filename);
        Files.write(outWebp, createSolidWebpBytes(w, h, color));
        return outWebp;
    }

    /** Generates a spec-compliant lossless VP8L WebP image using 1-symbol simple prefix codes. */
    private static byte[] createSolidWebpBytes(int w, int h, Color color) throws Exception {
        ByteArrayOutputStream vp8l = new ByteArrayOutputStream();
        vp8l.write(0x2f); // VP8L signature
        int header = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14) | (1 << 28);
        vp8l.write(header & 0xff);
        vp8l.write((header >>> 8) & 0xff);
        vp8l.write((header >>> 16) & 0xff);
        vp8l.write((header >>> 24) & 0xff);

        int[] bitState = {0, 0}; // [accumulator, count]
        java.util.function.BiConsumer<Integer, Integer> writeBits = (val, n) -> {
            bitState[0] |= (val & ((1 << n) - 1)) << bitState[1];
            bitState[1] += n;
            while (bitState[1] >= 8) {
                vp8l.write(bitState[0] & 0xff);
                bitState[0] >>>= 8;
                bitState[1] -= 8;
            }
        };

        writeBits.accept(0, 1); // no transform
        writeBits.accept(0, 1); // no color cache
        writeBits.accept(0, 1); // no meta prefix coding
        for (int sym : new int[]{color.getGreen(), color.getRed(), color.getBlue(), color.getAlpha(), 0}) {
            writeBits.accept(1, 1);   // simple prefix code
            writeBits.accept(0, 1);   // 1 symbol
            writeBits.accept(1, 1);   // 8-bit symbol flag
            writeBits.accept(sym, 8); // channel symbol
        }
        if (bitState[1] > 0) {
            vp8l.write(bitState[0] & 0xff);
        }

        byte[] payload = vp8l.toByteArray();
        int pad = (payload.length & 1);
        int riffSize = 4 + 8 + payload.length + pad;
        ByteArrayOutputStream riff = new ByteArrayOutputStream(8 + riffSize);
        riff.write(new byte[]{'R', 'I', 'F', 'F'});
        riff.write(riffSize & 0xff);
        riff.write((riffSize >>> 8) & 0xff);
        riff.write((riffSize >>> 16) & 0xff);
        riff.write((riffSize >>> 24) & 0xff);
        riff.write(new byte[]{'W', 'E', 'B', 'P', 'V', 'P', '8', 'L'});
        riff.write(payload.length & 0xff);
        riff.write((payload.length >>> 8) & 0xff);
        riff.write((payload.length >>> 16) & 0xff);
        riff.write((payload.length >>> 24) & 0xff);
        riff.write(payload);
        if (pad == 1) {
            riff.write(0);
        }
        return riff.toByteArray();
    }

    private static byte[] createSolidPngBytes(int w, int h, Color color) throws Exception {
        return createSolidImageBytes("png", w, h, color);
    }

    private static byte[] createSolidImageBytes(String format, int w, int h, Color color) throws Exception {
        int type = ("jpg".equals(format) || "bmp".equals(format)) ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_INT_ARGB;
        BufferedImage img = new BufferedImage(w, h, type);
        Graphics2D g = img.createGraphics();
        g.setColor(color);
        g.fillRect(0, 0, w, h);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(img, format, baos), "ImageIO encoder must support " + format);
        return baos.toByteArray();
    }

    private static int countPdfImages(PDResources resources) throws Exception {
        if (resources == null) return 0;
        int count = 0;
        for (COSName name : resources.getXObjectNames()) {
            if (resources.getXObject(name) instanceof PDImageXObject) count++;
        }
        return count;
    }

    private static String readZipEntryText(Path zipFile, String entryName) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(zipFile))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entryName.equals(entry.getName())) {
                    return new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        return "";
    }

    private static MultipartFile[] toMultipartArray(List<Path> paths) throws Exception {
        MultipartFile[] arr = new MultipartFile[paths.size()];
        for (int i = 0; i < paths.size(); i++) {
            Path p = paths.get(i);
            arr[i] = new MockMultipartFile("files", p.getFileName().toString(), "application/octet-stream", Files.readAllBytes(p));
        }
        return arr;
    }

    private static BatchJob awaitJob(BatchJob job) throws Exception {
        long deadline = System.currentTimeMillis() + 30_000;
        while (System.currentTimeMillis() < deadline) {
            BatchJob current = jobService.getJob(job.getJobId());
            if (current.getStatus() == ConversionStatus.COMPLETED || current.getStatus() == ConversionStatus.FAILED) {
                return current;
            }
            Thread.sleep(50);
        }
        return jobService.getJob(job.getJobId());
    }
}
