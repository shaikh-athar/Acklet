package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("PDF Engine Fixes Integration Tests (Phase 1, 2, 3, and 7)")
public class PdfFixesIntegrationTest {

    private static EngineRegistry engineRegistry;
    private static ConverterValidator validator;
    private static Path tempDir;
    private static Path singlePagePdf;
    private static Path multiPagePdf;
    private static Path scannedPdf;
    private static Path sampleDocx;
    private static Path sampleTxt;

    @BeforeAll
    static void setup() throws Exception {
        tempDir = Files.createTempDirectory("pdf-fixes-test");

        ConverterProperties properties = new ConverterProperties();
        properties.setTempDir(tempDir.toString());
        properties.setDevFallback(true);
        properties.setBetaSimilarityThreshold(0.85);

        validator = new ConverterValidator(properties);
        JodConverterService jodService = new JodConverterService(properties, validator);
        jodService.initialize();

        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

        List<ConversionEngine> engines = List.of(
                new TextDocumentEngine(),
                new JodConverterEngine(jodService),
                new PdfBoxEngine(jodService),
                new PoiCsvEngine(),
                new JacksonEngine(),
                new BatikEngine(),
                new ParserEngine(),
                new ImageIoEngine()
        );

        engineRegistry = new EngineRegistry(objectMapper, engines);
        engineRegistry.init();

        // 1. Single-page PDF
        singlePagePdf = tempDir.resolve("single_page.pdf");
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD), 14);
                cs.newLineAtOffset(50, 700);
                cs.showText("Single Page Document for PDF Transformation Testing");
                cs.endText();
            }
            doc.save(singlePagePdf.toFile());
        }

        // 2. Multi-page PDF
        Path corpusPdf = Paths.get("../../tests/corpus/sample.pdf").toAbsolutePath().normalize();
        if (!Files.exists(corpusPdf)) {
            corpusPdf = Paths.get("tests/corpus/sample.pdf").toAbsolutePath().normalize();
        }
        if (Files.exists(corpusPdf)) {
            multiPagePdf = corpusPdf;
        } else {
            multiPagePdf = tempDir.resolve("multi_page.pdf");
            try (PDDocument doc = new PDDocument()) {
                PDPage p1 = new PDPage(PDRectangle.A4);
                doc.addPage(p1);
                try (PDPageContentStream cs = new PDPageContentStream(doc, p1)) {
                    cs.beginText();
                    cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                    cs.newLineAtOffset(50, 700);
                    cs.showText("Page One Content Text");
                    cs.endText();
                }
                PDPage p2 = new PDPage(PDRectangle.A4);
                doc.addPage(p2);
                try (PDPageContentStream cs = new PDPageContentStream(doc, p2)) {
                    cs.beginText();
                    cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                    cs.newLineAtOffset(50, 700);
                    cs.showText("Page Two Content Text");
                    cs.endText();
                }
                doc.save(multiPagePdf.toFile());
            }
        }

        // 3. Scanned PDF (image only)
        Path corpusScan = Paths.get("../../tests/corpus/scanned_sample.pdf").toAbsolutePath().normalize();
        if (!Files.exists(corpusScan)) {
            corpusScan = Paths.get("tests/corpus/scanned_sample.pdf").toAbsolutePath().normalize();
        }
        scannedPdf = corpusScan;

        // 4. Sample Docx
        sampleDocx = tempDir.resolve("sample.docx");
        try (XWPFDocument doc = new XWPFDocument(); OutputStream out = Files.newOutputStream(sampleDocx)) {
            doc.createParagraph().createRun().setText("Sample Word document body content for regression testing.");
            doc.write(out);
        }

        // 5. Sample Txt
        sampleTxt = tempDir.resolve("sample.txt");
        Files.writeString(sampleTxt, "Sample plain text content for conversion regression verification.", StandardCharsets.UTF_8);
    }

    @Test
    @DisplayName("Phase 1: Target alias normalization - jpg and jpeg produce identical output and bytes")
    void testJpgAndJpegAliasParity() throws Exception {
        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "jpg");
        assertNotNull(engine, "Engine for pdf -> jpg must be found");

        Path outJpg = tempDir.resolve("alias_test_jpg.jpg");
        Path outJpeg = tempDir.resolve("alias_test_jpeg.jpg");

        ConversionOptions opt1 = new ConversionOptions();
        opt1.setTargetFormat("jpg");
        opt1.setDpi(150);

        ConversionOptions opt2 = new ConversionOptions();
        opt2.setTargetFormat("jpeg");
        opt2.setDpi(150);

        engine.convert(singlePagePdf, outJpg, "pdf", "jpg", opt1, null);
        engine.convert(singlePagePdf, outJpeg, "pdf", "jpeg", opt2, null);

        assertTrue(Files.exists(outJpg) && Files.size(outJpg) > 0);
        assertTrue(Files.exists(outJpeg) && Files.size(outJpeg) > 0);

        byte[] bytesJpg = Files.readAllBytes(outJpg);
        byte[] bytesJpeg = Files.readAllBytes(outJpeg);

        String shaJpg = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytesJpg));
        String shaJpeg = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytesJpeg));

        assertEquals(shaJpg, shaJpeg, "pdf -> jpg and pdf -> jpeg must produce identical bytes");
    }

    @Test
    @DisplayName("Phase 2: PDF -> JPG 1-page produces decodable JPG")
    void testPdfToJpgSinglePage() throws Exception {
        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "jpg");
        assertNotNull(engine);

        Path target = tempDir.resolve("single_page_result.jpg");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("jpg");
        options.setDpi(150);

        engine.convert(singlePagePdf, target, "pdf", "jpg", options, null);

        assertTrue(Files.exists(target));
        assertTrue(Files.size(target) > 0);

        // Validate with ImageIO
        BufferedImage img = ImageIO.read(target.toFile());
        assertNotNull(img, "JPG must decode properly with ImageIO");
        assertTrue(img.getWidth() > 0 && img.getHeight() > 0, "Dimensions must be positive");

        validator.validateOutputWithContent(singlePagePdf, target, "jpg");
    }

    @Test
    @DisplayName("Phase 2: PDF -> JPG 2-page produces ZIP with 2 decodable JPGs named <base>-page-N.jpg")
    void testPdfToJpgMultiPageZip() throws Exception {
        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "jpg");
        assertNotNull(engine);

        Path targetZip = tempDir.resolve("multi_page_result.zip");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("jpg");
        options.setDpi(150);

        engine.convert(multiPagePdf, targetZip, "pdf", "jpg", options, null);

        assertTrue(Files.exists(targetZip));
        assertTrue(Files.size(targetZip) > 0);

        // Inspect ZIP entries
        int entryCount = 0;
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(targetZip))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory()) continue;
                entryCount++;
                assertTrue(entry.getName().endsWith(".jpg"), "Entry must end with .jpg: " + entry.getName());
                assertTrue(entry.getName().contains("-page-"), "Entry must follow <base>-page-N.jpg: " + entry.getName());

                byte[] entryBytes = zis.readAllBytes();
                BufferedImage img = ImageIO.read(new ByteArrayInputStream(entryBytes));
                assertNotNull(img, "Entry image must decode: " + entry.getName());
                assertTrue(img.getWidth() > 0 && img.getHeight() > 0);
            }
        }

        assertEquals(2, entryCount, "2-page PDF must produce exactly 2 JPG entries in ZIP");
        validator.validateOutputWithContent(multiPagePdf, targetZip, "jpg");
    }

    @Test
    @DisplayName("Phase 3: PDF -> RTF starts with {\\rtf1 and retains >= 80% words")
    void testPdfToRtfWordRetention() throws Exception {
        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "rtf");
        assertNotNull(engine);

        Path targetRtf = tempDir.resolve("test_out.rtf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("rtf");

        engine.convert(multiPagePdf, targetRtf, "pdf", "rtf", options, null);

        assertTrue(Files.exists(targetRtf) && Files.size(targetRtf) > 0);
        String rtfContent = Files.readString(targetRtf, StandardCharsets.UTF_8);

        assertTrue(rtfContent.startsWith("{\\rtf1"), "RTF must start with {\\rtf1");
        validator.validateOutputWithContent(multiPagePdf, targetRtf, "rtf");
    }

    @Test
    @DisplayName("Phase 3: PDF -> ODT mimetype first and stored, retains >= 80% words")
    void testPdfToOdtPackageCompliance() throws Exception {
        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "odt");
        assertNotNull(engine);

        Path targetOdt = tempDir.resolve("test_out.odt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("odt");

        engine.convert(multiPagePdf, targetOdt, "pdf", "odt", options, null);

        assertTrue(Files.exists(targetOdt) && Files.size(targetOdt) > 0);

        // Verify ODT ZIP package structure: mimetype MUST be first and STORED
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(targetOdt))) {
            ZipEntry first = zis.getNextEntry();
            assertNotNull(first, "First entry must exist");
            assertEquals("mimetype", first.getName(), "First zip entry in ODT must be 'mimetype'");
            assertEquals(ZipEntry.STORED, first.getMethod(), "mimetype entry must be STORED (uncompressed)");

            byte[] mimeBytes = zis.readAllBytes();
            assertEquals("application/vnd.oasis.opendocument.text", new String(mimeBytes, StandardCharsets.US_ASCII));
        }

        validator.validateOutputWithContent(multiPagePdf, targetOdt, "odt");
    }

    @Test
    @DisplayName("Phase 3: Scanned PDF (image only) rejected with exact error message and NO output file")
    void testScannedPdfRejection() {
        if (!Files.exists(scannedPdf)) return;

        ConversionEngine engineRtf = engineRegistry.findEngineFor("pdf", "rtf");
        assertNotNull(engineRtf);

        Path targetRtf = tempDir.resolve("scanned_out.rtf");
        ConversionException exRtf = assertThrows(ConversionException.class, () ->
                engineRtf.convert(scannedPdf, targetRtf, "pdf", "rtf", new ConversionOptions(), null)
        );

        assertTrue(exRtf.getMessage().contains("This file has no selectable text, so this format can't be produced."),
                "Error message must match specification: " + exRtf.getMessage());
        assertFalse(Files.exists(targetRtf), "No downloadable file should be produced on failure");

        ConversionEngine engineOdt = engineRegistry.findEngineFor("pdf", "odt");
        assertNotNull(engineOdt);

        Path targetOdt = tempDir.resolve("scanned_out.odt");
        ConversionException exOdt = assertThrows(ConversionException.class, () ->
                engineOdt.convert(scannedPdf, targetOdt, "pdf", "odt", new ConversionOptions(), null)
        );

        assertTrue(exOdt.getMessage().contains("This file has no selectable text, so this format can't be produced."),
                "Error message must match specification: " + exOdt.getMessage());
        assertFalse(Files.exists(targetOdt), "No downloadable file should be produced on failure");
    }

    @Test
    @DisplayName("Phase 7 Regression: TXT -> PDF, DOCX -> PDF, and TXT -> DOCX still pass")
    void testRegressions() throws Exception {
        // 1. TXT -> PDF
        ConversionEngine txtPdfEngine = engineRegistry.findEngineFor("txt", "pdf");
        assertNotNull(txtPdfEngine);
        Path outPdf = tempDir.resolve("reg_txt.pdf");
        txtPdfEngine.convert(sampleTxt, outPdf, "txt", "pdf", new ConversionOptions(), null);
        assertTrue(Files.exists(outPdf) && Files.size(outPdf) > 0);
        validator.validateOutputWithContent(sampleTxt, outPdf, "pdf");

        // 2. DOCX -> PDF
        ConversionEngine docxPdfEngine = engineRegistry.findEngineFor("docx", "pdf");
        assertNotNull(docxPdfEngine);
        Path outDocxPdf = tempDir.resolve("reg_docx.pdf");
        docxPdfEngine.convert(sampleDocx, outDocxPdf, "docx", "pdf", new ConversionOptions(), null);
        assertTrue(Files.exists(outDocxPdf) && Files.size(outDocxPdf) > 0);
        validator.validateOutputWithContent(sampleDocx, outDocxPdf, "pdf");

        // 3. TXT -> DOCX
        ConversionEngine txtDocxEngine = engineRegistry.findEngineFor("txt", "docx");
        assertNotNull(txtDocxEngine);
        Path outDocx = tempDir.resolve("reg_txt.docx");
        txtDocxEngine.convert(sampleTxt, outDocx, "txt", "docx", new ConversionOptions(), null);
        assertTrue(Files.exists(outDocx) && Files.size(outDocx) > 0);
        validator.validateOutputWithContent(sampleTxt, outDocx, "docx");
    }
}
