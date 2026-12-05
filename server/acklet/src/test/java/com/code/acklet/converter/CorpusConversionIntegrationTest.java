package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.converter.exception.ConversionFailedException;
import com.code.acklet.converter.generator.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTextBox;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import java.awt.Rectangle;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("Real Corpus Conversion Integration Tests")
class CorpusConversionIntegrationTest {

    private static Path tempDir;
    private static Path samplePdfPath;
    private static Path sampleDocxPath;
    private static Path sampleXlsxPath;
    private static Path samplePptxPath;
    private static Path sampleDocPath;
    private static Path sampleOdtPath;
    private static Path sampleRtfPath;
    private static Path sampleTxtPath;
    private static Path sampleHtmlPath;
    private static Path sampleMdPath;
    private static Path sampleXlsPath;
    private static Path sampleCsvPath;
    private static Path sampleTsvPath;
    private static Path sampleOdsPath;
    private static Path sampleJsonPath;
    private static Path sampleYamlPath;
    private static Path sampleXmlPath;
    private static Path samplePptPath;
    private static Path sampleOdpPath;
    private static Path samplePngPath;
    private static Path sampleSvgPath;
    private static Path sampleSrtPath;
    private static Path sampleVttPath;
    private static Path sampleVcfPath;
    private static Path sampleProtectedPdfPath;
    private static Path sampleCorruptPdfPath;

    private ConverterProperties properties;
    private FileConverterJobService jobService;
    private EngineRegistry engineRegistry;
    private ConverterValidator validator;

    @BeforeAll
    static void initCorpusFiles() throws Exception {
        tempDir = Files.createTempDirectory("corpus-test-temp");

        // 1. Prepare sample.pdf
        samplePdfPath = tempDir.resolve("sample.pdf");
        Path corpusPdf = Paths.get("../../tests/corpus/sample.pdf");
        if (Files.exists(corpusPdf)) {
            Files.copy(corpusPdf, samplePdfPath);
        } else {
            Files.writeString(samplePdfPath, "%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj\n3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R>> endobj\n4 0 obj <</Length 44>> stream\nBT /F1 12 Tf 50 700 Td (Sample Corpus Report Document) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000216 00000 n \ntrailer <</Size 5 /Root 1 0 R>>\nstartxref\n310\n%%EOF");
        }

        // 2. Prepare sample.docx
        sampleDocxPath = tempDir.resolve("sample.docx");
        Path corpusDocx = Paths.get("../../tests/corpus/sample.docx");
        if (Files.exists(corpusDocx)) {
            Files.copy(corpusDocx, sampleDocxPath);
        } else {
            try (XWPFDocument doc = new XWPFDocument(); OutputStream out = Files.newOutputStream(sampleDocxPath)) {
                doc.createParagraph().createRun().setText("Sample Corpus Word Document Content");
                doc.write(out);
            }
        }

        // 3. Prepare sample.xlsx
        sampleXlsxPath = tempDir.resolve("sample.xlsx");
        Path corpusXlsx = Paths.get("../../tests/corpus/sample.xlsx");
        if (Files.exists(corpusXlsx)) {
            Files.copy(corpusXlsx, sampleXlsxPath);
        } else {
            try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(sampleXlsxPath)) {
                var sheet = wb.createSheet("Data");
                var row = sheet.createRow(0);
                row.createCell(0).setCellValue("Region");
                row.createCell(1).setCellValue("Revenue");
                var row2 = sheet.createRow(1);
                row2.createCell(0).setCellValue("North");
                row2.createCell(1).setCellValue(45000);
                wb.write(out);
            }
        }

        // 4. Prepare sample.pptx
        samplePptxPath = tempDir.resolve("sample.pptx");
        Path corpusPptx = Paths.get("../../tests/corpus/sample.pptx");
        if (Files.exists(corpusPptx)) {
            Files.copy(corpusPptx, samplePptxPath);
        } else {
            try (XMLSlideShow ppt = new XMLSlideShow(); OutputStream out = Files.newOutputStream(samplePptxPath)) {
                XSLFSlide slide = ppt.createSlide();
                XSLFTextBox title = slide.createTextBox();
                title.setAnchor(new Rectangle(50, 50, 500, 40));
                title.addNewTextParagraph().addNewTextRun().setText("Quarterly Performance Review");

                XSLFTextBox body = slide.createTextBox();
                body.setAnchor(new Rectangle(50, 100, 500, 150));
                body.addNewTextParagraph().addNewTextRun().setText("Document transformation throughput exceeded service targets.");
                ppt.write(out);
            }
        }

        // 5. Additional Document & Text samples
        sampleDocPath = tempDir.resolve("sample.doc");
        Files.copy(sampleDocxPath, sampleDocPath);

        sampleOdtPath = tempDir.resolve("sample.odt");
        Files.copy(sampleDocxPath, sampleOdtPath);

        sampleRtfPath = tempDir.resolve("sample.rtf");
        Files.writeString(sampleRtfPath, "{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Calibri;}}\\f0\\fs24 Acklet Document Transformation\\par This is a sample RTF document.\\par}");

        sampleTxtPath = tempDir.resolve("sample.txt");
        Files.writeString(sampleTxtPath, "Acklet Document Transformation\n\nThis is a sample plain text document used for automated conversion testing.\nIt contains numbers 12345 and benchmarks.");

        sampleHtmlPath = tempDir.resolve("sample.html");
        Files.writeString(sampleHtmlPath, "<!DOCTYPE html><html><head><title>Acklet</title></head><body><h1>Acklet Document Transformation</h1><p>Test paragraph content for conversion.</p></body></html>");

        sampleMdPath = tempDir.resolve("sample.md");
        Files.writeString(sampleMdPath, "# Acklet Document Transformation\n\nThis is a sample Markdown document for conversion tests.\n");

        // 6. Tabular & Structured samples
        sampleXlsPath = tempDir.resolve("sample.xls");
        Files.copy(sampleXlsxPath, sampleXlsPath);

        sampleCsvPath = tempDir.resolve("sample.csv");
        Files.writeString(sampleCsvPath, "Region,Revenue,Units,Status\nNorth,45000,120,Active\nSouth,38000,95,Active\nEast,52000,150,Pending\nWest,29000,70,Active\n");

        sampleTsvPath = tempDir.resolve("sample.tsv");
        Files.writeString(sampleTsvPath, "Region\tRevenue\tUnits\tStatus\nNorth\t45000\t120\tActive\nSouth\t38000\t95\tActive\nEast\t52000\t150\tPending\nWest\t29000\t70\tActive\n");

        sampleOdsPath = tempDir.resolve("sample.ods");
        Files.copy(sampleXlsxPath, sampleOdsPath);

        sampleJsonPath = tempDir.resolve("sample.json");
        Files.writeString(sampleJsonPath, "[{\"id\":1,\"name\":\"Acklet Platform\",\"user\":{\"role\":\"admin\",\"team\":\"Engineering\"},\"tags\":[\"core\",\"verified\"]},{\"id\":2,\"name\":\"File Converter\",\"user\":{\"role\":\"worker\",\"team\":\"Operations\"},\"tags\":[\"queue\",\"active\"]}]");

        sampleYamlPath = tempDir.resolve("sample.yaml");
        Files.writeString(sampleYamlPath, "- id: 1\n  name: Acklet Platform\n  user:\n    role: admin\n    team: Engineering\n  tags:\n    - core\n    - verified\n- id: 2\n  name: File Converter\n  user:\n    role: worker\n    team: Operations\n  tags:\n    - queue\n    - active\n");

        sampleXmlPath = tempDir.resolve("sample.xml");
        Files.writeString(sampleXmlPath, "<?xml version=\"1.0\" encoding=\"UTF-8\"?><root><item><id>1</id><name>Acklet Platform</name><role>admin</role></item><item><id>2</id><name>File Converter</name><role>worker</role></item></root>");

        // 7. Presentation & Image samples
        samplePptPath = tempDir.resolve("sample.ppt");
        Files.copy(samplePptxPath, samplePptPath);

        sampleOdpPath = tempDir.resolve("sample.odp");
        Files.copy(samplePptxPath, sampleOdpPath);

        samplePngPath = tempDir.resolve("sample.png");
        Path corpusPng = Paths.get("../../tests/corpus/diagram_01.png");
        if (Files.exists(corpusPng)) {
            Files.copy(corpusPng, samplePngPath);
        } else {
            byte[] minimalPng = new byte[] { (byte)0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, (byte)0xC4, (byte)0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, (byte)0x9C, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, (byte)0xB4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, (byte)0xAE, 0x42, 0x60, (byte)0x82 };
            Files.write(samplePngPath, minimalPng);
        }

        sampleSvgPath = tempDir.resolve("sample.svg");
        Files.writeString(sampleSvgPath, "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"200\" height=\"100\"><rect width=\"200\" height=\"100\" fill=\"#2563EB\"/><text x=\"20\" y=\"55\" fill=\"#FFFFFF\" font-size=\"18\">Acklet SVG</text></svg>");

        // 8. Subtitles & Contacts
        sampleSrtPath = tempDir.resolve("sample.srt");
        Files.writeString(sampleSrtPath, "1\n00:00:01,000 --> 00:00:04,000\nWelcome to Acklet File Converter.\n\n2\n00:00:05,000 --> 00:00:08,500\nFast, clean, and reliable conversions.\n");

        sampleVttPath = tempDir.resolve("sample.vtt");
        Files.writeString(sampleVttPath, "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nWelcome to Acklet File Converter.\n\n2\n00:00:05.000 --> 00:00:08.500\nFast, clean, and reliable conversions.\n");

        sampleVcfPath = tempDir.resolve("sample.vcf");
        Files.writeString(sampleVcfPath, "BEGIN:VCARD\nVERSION:3.0\nFN:Acklet Support\nEMAIL:support@acklet.com\nTEL:+1-555-0199\nORG:Acklet Tools\nNOTE:Primary support contact\nEND:VCARD\n");

        // 9. Error Testing files (Protected & Corrupt)
        sampleProtectedPdfPath = tempDir.resolve("sample_protected.pdf");
        try (PDDocument doc = new PDDocument()) {
            doc.addPage(new PDPage());
            StandardProtectionPolicy spp = new StandardProtectionPolicy("owner123", "user123", new AccessPermission());
            doc.protect(spp);
            doc.save(sampleProtectedPdfPath.toFile());
        }

        sampleCorruptPdfPath = tempDir.resolve("sample_corrupt.pdf");
        Files.writeString(sampleCorruptPdfPath, "%PDF-corrupt-data-broken-bytes\0\0\0\n");
    }

    @BeforeEach
    void setUp() throws Exception {
        properties = new ConverterProperties();
        properties.setTempDir(tempDir.toString());
        properties.setDevFallback(true);
        properties.setBetaSimilarityThreshold(0.85);

        validator = new ConverterValidator(properties);
        PdfStructureClient structureClient = new PdfStructureClient();
        StructureAnalyzer structureAnalyzer = new StructureAnalyzer(structureClient);
        ZipPacker zipPacker = new ZipPacker();
        JodConverterService jodService = new JodConverterService(properties, validator);

        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

        DocxGenerator docxGen = new DocxGenerator();
        DocGenerator docGen = new DocGenerator(docxGen, jodService);

        BaseStructureConversionEngine baseStructureEngine = new BaseStructureConversionEngine(
                structureClient,
                docxGen,
                new MarkdownGenerator(),
                new HtmlGenerator(),
                new TxtGenerator(),
                new XlsxGenerator(),
                new CsvGenerator(),
                new PptxGenerator(),
                docGen,
                new PdfboxImageGenerator()
        );

        List<ConversionEngine> engines = List.of(
                new TextDocumentEngine(),
                new JodConverterEngine(jodService),
                new PdfBoxEngine(jodService),
                new PoiCsvEngine(),
                new JacksonEngine(),
                new BatikEngine(),
                new ParserEngine(),
                new ImageIoEngine(),
                new StructureEngines.StructureTxtEngine(baseStructureEngine),
                new StructureEngines.StructureDocxEngine(baseStructureEngine),
                new StructureEngines.StructureMdEngine(baseStructureEngine),
                new StructureEngines.StructureHtmlEngine(baseStructureEngine),
                new StructureEngines.StructureXlsxEngine(baseStructureEngine),
                new StructureEngines.StructureCsvEngine(baseStructureEngine),
                new StructureEngines.StructurePptxEngine(baseStructureEngine),
                new StructureEngines.OfficeDocEngine(baseStructureEngine, jodService)
        );

        engineRegistry = new EngineRegistry(objectMapper, engines);
        engineRegistry.init();

        jobService = new FileConverterJobService(properties, validator, structureAnalyzer, zipPacker, jodService, engineRegistry);
        jobService.init();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Phase 2: Stable Document Conversions
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("DOCX -> PDF: Conversion outputs valid vector PDF with magic bytes")
    void testDocxToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_docx_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("docx", "pdf");
        assertNotNull(engine);
        engine.convert(sampleDocxPath, target, "docx", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"), "Output must start with %PDF");
    }

    @Test
    @DisplayName("DOC -> PDF: Conversion outputs valid PDF")
    void testDocToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_doc_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("doc", "pdf");
        assertNotNull(engine);
        engine.convert(sampleDocPath, target, "doc", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("DOC -> DOCX: Conversion outputs valid OpenXML DOCX")
    void testDocToDocxConversion() throws Exception {
        Path target = tempDir.resolve("out_doc_to_docx.docx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("docx");

        ConversionEngine engine = engineRegistry.findEngineFor("doc", "docx");
        assertNotNull(engine);
        engine.convert(sampleDocPath, target, "doc", "docx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        assertEquals((byte) 0x50, output[0]);
        assertEquals((byte) 0x4B, output[1]);
    }

    @Test
    @DisplayName("ODT -> PDF: Conversion outputs valid PDF")
    void testOdtToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_odt_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("odt", "pdf");
        assertNotNull(engine);
        engine.convert(sampleOdtPath, target, "odt", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("ODT -> DOCX: Conversion outputs valid OpenXML DOCX")
    void testOdtToDocxConversion() throws Exception {
        Path target = tempDir.resolve("out_odt_to_docx.docx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("docx");

        ConversionEngine engine = engineRegistry.findEngineFor("odt", "docx");
        assertNotNull(engine);
        engine.convert(sampleOdtPath, target, "odt", "docx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        assertEquals((byte) 0x50, output[0]);
        assertEquals((byte) 0x4B, output[1]);
    }

    @Test
    @DisplayName("RTF -> PDF: Conversion outputs valid PDF")
    void testRtfToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_rtf_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("rtf", "pdf");
        assertNotNull(engine);
        engine.convert(sampleRtfPath, target, "rtf", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("RTF -> DOCX: Conversion outputs valid OpenXML DOCX")
    void testRtfToDocxConversion() throws Exception {
        Path target = tempDir.resolve("out_rtf_to_docx.docx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("docx");

        ConversionEngine engine = engineRegistry.findEngineFor("rtf", "docx");
        assertNotNull(engine);
        engine.convert(sampleRtfPath, target, "rtf", "docx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        assertEquals((byte) 0x50, output[0]);
        assertEquals((byte) 0x4B, output[1]);
    }

    @Test
    @DisplayName("RTF -> TXT: Conversion outputs clean plain text")
    void testRtfToTxtConversion() throws Exception {
        Path target = tempDir.resolve("out_rtf_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("rtf", "txt");
        assertNotNull(engine);
        engine.convert(sampleRtfPath, target, "rtf", "txt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String text = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(text.contains("Acklet") || text.contains("Transformation"));
    }

    @Test
    @DisplayName("TXT -> PDF: Conversion outputs valid PDF")
    void testTxtToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_txt_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("txt", "pdf");
        assertNotNull(engine);
        engine.convert(sampleTxtPath, target, "txt", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("TXT -> DOCX: Conversion outputs valid OpenXML DOCX")
    void testTxtToDocxConversion() throws Exception {
        Path target = tempDir.resolve("out_txt_to_docx.docx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("docx");

        ConversionEngine engine = engineRegistry.findEngineFor("txt", "docx");
        assertNotNull(engine);
        engine.convert(sampleTxtPath, target, "txt", "docx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        assertEquals((byte) 0x50, output[0]);
        assertEquals((byte) 0x4B, output[1]);
    }

    @Test
    @DisplayName("TXT -> HTML: Conversion outputs valid HTML document")
    void testTxtToHtmlConversion() throws Exception {
        Path target = tempDir.resolve("out_txt_to_html.html");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("html");

        ConversionEngine engine = engineRegistry.findEngineFor("txt", "html");
        assertNotNull(engine);
        engine.convert(sampleTxtPath, target, "txt", "html", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String html = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(html.contains("<html") || html.contains("<!DOCTYPE html>"));
    }

    @Test
    @DisplayName("HTML -> PDF: Conversion outputs valid PDF")
    void testHtmlToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_html_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("html", "pdf");
        assertNotNull(engine);
        engine.convert(sampleHtmlPath, target, "html", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("HTML -> TXT: Conversion strips HTML markup and leaves clean text")
    void testHtmlToTxtConversion() throws Exception {
        Path target = tempDir.resolve("out_html_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("html", "txt");
        assertNotNull(engine);
        engine.convert(sampleHtmlPath, target, "html", "txt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String text = Files.readString(target, StandardCharsets.UTF_8);
        assertFalse(text.contains("<h1>"), "Markup tags must be stripped");
        assertTrue(text.contains("Acklet") || text.contains("Transformation"));
    }

    @Test
    @DisplayName("DOCX -> TXT: Conversion extracts paragraphs and clean text")
    void testDocxToTxtConversion() throws Exception {
        Path target = tempDir.resolve("out_docx_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("docx", "txt");
        assertNotNull(engine);
        engine.convert(sampleDocxPath, target, "docx", "txt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String text = Files.readString(target, StandardCharsets.UTF_8);
        assertFalse(text.isBlank());
    }

    @Test
    @DisplayName("DOCX -> HTML: Conversion outputs structured HTML document")
    void testDocxToHtmlConversion() throws Exception {
        Path target = tempDir.resolve("out_docx_to_html.html");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("html");

        ConversionEngine engine = engineRegistry.findEngineFor("docx", "html");
        assertNotNull(engine);
        engine.convert(sampleDocxPath, target, "docx", "html", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String html = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(html.contains("<html") || html.contains("<p"));
    }

    @Test
    @DisplayName("DOCX -> MD: Beta conversion outputs Markdown headings and text")
    void testDocxToMdBetaConversion() throws Exception {
        Path target = tempDir.resolve("out_docx_to_md.md");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("md");

        ConversionEngine engine = engineRegistry.findEngineFor("docx", "md");
        assertNotNull(engine);
        engine.convert(sampleDocxPath, target, "docx", "md", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String md = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(md.contains("#") || md.contains("Acklet") || md.contains("Document"));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Phase 3: Stable Spreadsheet and Data Conversions
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("XLSX -> CSV: Conversion outputs valid CSV rows with comma delimiter")
    void testXlsxToCsvConversion() throws Exception {
        Path target = tempDir.resolve("out_xlsx_to_csv.csv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("csv");

        ConversionEngine engine = engineRegistry.findEngineFor("xlsx", "csv");
        assertNotNull(engine);
        engine.convert(sampleXlsxPath, target, "xlsx", "csv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String csv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(csv.contains(",") || csv.contains("\n"));
    }

    @Test
    @DisplayName("XLS -> CSV: Conversion outputs valid CSV rows")
    void testXlsToCsvConversion() throws Exception {
        Path target = tempDir.resolve("out_xls_to_csv.csv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("csv");

        ConversionEngine engine = engineRegistry.findEngineFor("xls", "csv");
        assertNotNull(engine);
        engine.convert(sampleXlsPath, target, "xls", "csv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String csv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(csv.contains(",") || csv.contains("\n"));
    }

    @Test
    @DisplayName("XLSX -> XLSX: Cleanup copy produces valid OpenXML spreadsheet")
    void testXlsxToXlsxConversion() throws Exception {
        Path target = tempDir.resolve("out_xlsx_to_xlsx.xlsx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("xlsx");

        ConversionEngine engine = engineRegistry.findEngineFor("xlsx", "xlsx");
        assertNotNull(engine);
        engine.convert(sampleXlsxPath, target, "xlsx", "xlsx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        assertEquals((byte) 0x50, output[0]);
        assertEquals((byte) 0x4B, output[1]);
    }

    @Test
    @DisplayName("CSV -> XLSX: Conversion produces structured spreadsheet with table rows")
    void testCsvToXlsxConversion() throws Exception {
        Path target = tempDir.resolve("out_csv_to_xlsx.xlsx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("xlsx");

        ConversionEngine engine = engineRegistry.findEngineFor("csv", "xlsx");
        assertNotNull(engine);
        engine.convert(sampleCsvPath, target, "csv", "xlsx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        try (XSSFWorkbook wb = new XSSFWorkbook(Files.newInputStream(target))) {
            var sheet = wb.getSheetAt(0);
            assertTrue(sheet.getPhysicalNumberOfRows() >= 3, "Output spreadsheet must contain at least 3 rows");
        }
    }

    @Test
    @DisplayName("TSV -> XLSX: Conversion produces structured spreadsheet from tab delimiters")
    void testTsvToXlsxConversion() throws Exception {
        Path target = tempDir.resolve("out_tsv_to_xlsx.xlsx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("xlsx");

        ConversionEngine engine = engineRegistry.findEngineFor("tsv", "xlsx");
        assertNotNull(engine);
        engine.convert(sampleTsvPath, target, "tsv", "xlsx", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        try (XSSFWorkbook wb = new XSSFWorkbook(Files.newInputStream(target))) {
            var sheet = wb.getSheetAt(0);
            assertTrue(sheet.getPhysicalNumberOfRows() >= 3);
        }
    }

    @Test
    @DisplayName("CSV -> TSV: Conversion translates comma delimiters to tabs")
    void testCsvToTsvConversion() throws Exception {
        Path target = tempDir.resolve("out_csv_to_tsv.tsv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("tsv");

        ConversionEngine engine = engineRegistry.findEngineFor("csv", "tsv");
        assertNotNull(engine);
        engine.convert(sampleCsvPath, target, "csv", "tsv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String tsv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(tsv.contains("\t"), "Output must contain tab delimiters");
    }

    @Test
    @DisplayName("TSV -> CSV: Conversion translates tab delimiters to commas")
    void testTsvToCsvConversion() throws Exception {
        Path target = tempDir.resolve("out_tsv_to_csv.csv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("csv");

        ConversionEngine engine = engineRegistry.findEngineFor("tsv", "csv");
        assertNotNull(engine);
        engine.convert(sampleTsvPath, target, "tsv", "csv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String csv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(csv.contains(","), "Output must contain comma delimiters");
    }

    @Test
    @DisplayName("XLSX -> PDF: Conversion outputs valid PDF report")
    void testXlsxToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_xlsx_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("xlsx", "pdf");
        assertNotNull(engine);
        engine.convert(sampleXlsxPath, target, "xlsx", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("CSV -> PDF: Conversion outputs valid PDF table document")
    void testCsvToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_csv_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("csv", "pdf");
        assertNotNull(engine);
        engine.convert(sampleCsvPath, target, "csv", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("JSON -> YAML: Conversion produces clean YAML document")
    void testJsonToYamlConversion() throws Exception {
        Path target = tempDir.resolve("out_json_to_yaml.yaml");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("yaml");

        ConversionEngine engine = engineRegistry.findEngineFor("json", "yaml");
        assertNotNull(engine);
        engine.convert(sampleJsonPath, target, "json", "yaml", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String yaml = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(yaml.contains("name:") || yaml.contains("id:"));
    }

    @Test
    @DisplayName("YAML -> JSON: Conversion parses YAML and outputs valid JSON")
    void testYamlToJsonConversion() throws Exception {
        Path target = tempDir.resolve("out_yaml_to_json.json");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("json");

        ConversionEngine engine = engineRegistry.findEngineFor("yaml", "json");
        assertNotNull(engine);
        engine.convert(sampleYamlPath, target, "yaml", "json", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        ObjectMapper mapper = new ObjectMapper();
        JsonNode parsed = mapper.readTree(target.toFile());
        assertTrue(parsed.isArray() && parsed.size() >= 2);
    }

    @Test
    @DisplayName("JSON -> XML: Conversion produces structured XML tags")
    void testJsonToXmlConversion() throws Exception {
        Path target = tempDir.resolve("out_json_to_xml.xml");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("xml");

        ConversionEngine engine = engineRegistry.findEngineFor("json", "xml");
        assertNotNull(engine);
        engine.convert(sampleJsonPath, target, "json", "xml", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String xml = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(xml.contains("<") && xml.contains(">"));
    }

    @Test
    @DisplayName("XML -> JSON: Conversion parses XML and outputs valid JSON")
    void testXmlToJsonConversion() throws Exception {
        Path target = tempDir.resolve("out_xml_to_json.json");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("json");

        ConversionEngine engine = engineRegistry.findEngineFor("xml", "json");
        assertNotNull(engine);
        engine.convert(sampleXmlPath, target, "xml", "json", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        ObjectMapper mapper = new ObjectMapper();
        JsonNode parsed = mapper.readTree(target.toFile());
        assertNotNull(parsed);
    }

    @Test
    @DisplayName("JSON -> CSV: Flattening flattens nested objects into dot-notation columns and arrays into semicolons")
    void testJsonToCsvFlattenedConversion() throws Exception {
        Path target = tempDir.resolve("out_json_to_csv_flat.csv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("csv");
        options.setFlatten(true);

        ConversionEngine engine = engineRegistry.findEngineFor("json", "csv");
        assertNotNull(engine);
        engine.convert(sampleJsonPath, target, "json", "csv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String csv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(csv.contains("user.role") || csv.contains("user.team"), "Nested fields must use dot notation");
        assertTrue(csv.contains(";"), "Array elements must be joined with semicolons");
    }

    @Test
    @DisplayName("YAML -> CSV: Conversion produces valid tabular CSV")
    void testYamlToCsvConversion() throws Exception {
        Path target = tempDir.resolve("out_yaml_to_csv.csv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("csv");

        ConversionEngine engine = engineRegistry.findEngineFor("yaml", "csv");
        assertNotNull(engine);
        engine.convert(sampleYamlPath, target, "yaml", "csv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String csv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(csv.contains(",") || csv.contains("\n"));
    }

    @Test
    @DisplayName("CSV -> JSON: Conversion parses CSV rows into JSON objects")
    void testCsvToJsonConversion() throws Exception {
        Path target = tempDir.resolve("out_csv_to_json.json");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("json");

        ConversionEngine engine = engineRegistry.findEngineFor("csv", "json");
        assertNotNull(engine);
        engine.convert(sampleCsvPath, target, "csv", "json", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        ObjectMapper mapper = new ObjectMapper();
        JsonNode parsed = mapper.readTree(target.toFile());
        assertTrue(parsed.isArray() && parsed.size() >= 3);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Phase 4: Stable Presentation and Image Conversions
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("PPTX -> PDF: Conversion outputs valid PDF presentation")
    void testPptxToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_pptx_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("pptx", "pdf");
        assertNotNull(engine);
        engine.convert(samplePptxPath, target, "pptx", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("PPT -> PDF: Conversion outputs valid PDF presentation")
    void testPptToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_ppt_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("ppt", "pdf");
        assertNotNull(engine);
        engine.convert(samplePptPath, target, "ppt", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("PPTX -> TXT: Extraction extracts slide titles and text")
    void testPptxToTxtBetaConversion() throws Exception {
        Path target = tempDir.resolve("out_pptx_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("pptx", "txt");
        assertNotNull(engine);
        engine.convert(samplePptxPath, target, "pptx", "txt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String text = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(text.contains("Performance") || text.contains("Review") || text.contains("Quarterly") || text.contains("Report"));
    }

    @Test
    @DisplayName("PDF -> PNG: Rasterization outputs valid PNG with magic bytes")
    void testPdfToPngImageConversion() throws Exception {
        Path target = tempDir.resolve("out_pdf_to_png.png");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("png");
        options.setDpi(150);

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "png");
        assertNotNull(engine);
        engine.convert(samplePdfPath, target, "pdf", "png", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] bytes = Files.readAllBytes(target);
        if (bytes[0] == 0x50 && bytes[1] == 0x4B) {
            try (java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(Files.newInputStream(target))) {
                java.util.zip.ZipEntry entry = zis.getNextEntry();
                assertNotNull(entry);
                assertTrue(entry.getName().endsWith(".png"));
                byte[] entryBytes = zis.readAllBytes();
                assertEquals((byte)0x89, entryBytes[0]);
                assertEquals((byte)0x50, entryBytes[1]);
                assertEquals((byte)0x4E, entryBytes[2]);
                assertEquals((byte)0x47, entryBytes[3]);
            }
        } else {
            assertEquals((byte)0x89, bytes[0]);
            assertEquals((byte)0x50, bytes[1]);
            assertEquals((byte)0x4E, bytes[2]);
            assertEquals((byte)0x47, bytes[3]);
        }
    }

    @Test
    @DisplayName("PDF -> JPG: Rasterization outputs valid JPEG with magic bytes")
    void testPdfToJpgImageConversion() throws Exception {
        Path target = tempDir.resolve("out_pdf_to_jpg.jpg");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("jpg");
        options.setDpi(150);

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "jpg");
        assertNotNull(engine);
        engine.convert(samplePdfPath, target, "pdf", "jpg", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] bytes = Files.readAllBytes(target);
        if (bytes[0] == 0x50 && bytes[1] == 0x4B) {
            try (java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(Files.newInputStream(target))) {
                java.util.zip.ZipEntry entry = zis.getNextEntry();
                assertNotNull(entry);
                assertTrue(entry.getName().endsWith(".jpg"));
                byte[] entryBytes = zis.readAllBytes();
                assertEquals((byte)0xFF, entryBytes[0]);
                assertEquals((byte)0xD8, entryBytes[1]);
            }
        } else {
            assertEquals((byte)0xFF, bytes[0]);
            assertEquals((byte)0xD8, bytes[1]);
        }
    }

    @Test
    @DisplayName("PNG -> PDF: Vector wrap produces valid PDF document")
    void testImageToPdfConversion() throws Exception {
        Path target = tempDir.resolve("out_png_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("png", "pdf");
        assertNotNull(engine);
        engine.convert(samplePngPath, target, "png", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] output = Files.readAllBytes(target);
        String header = new String(output, 0, Math.min(8, output.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    @Test
    @DisplayName("SVG -> PDF supported by File Converter while SVG -> PNG is owned exclusively by Image Converter")
    void testSvgToPngRasterConversion() throws Exception {
        assertNull(engineRegistry.findEngineFor("svg", "png"),
                "Image-to-image svg->png must remain excluded from File Converter");

        Path target = tempDir.resolve("out_svg_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("svg", "pdf");
        assertNotNull(engine);
        engine.convert(sampleSvgPath, target, "svg", "pdf", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        byte[] bytes = Files.readAllBytes(target);
        String header = new String(bytes, 0, Math.min(8, bytes.length), StandardCharsets.ISO_8859_1);
        assertTrue(header.startsWith("%PDF"));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Phase 5: Stable Subtitles and Contacts
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("SRT -> VTT: Conversion preserves cues and converts comma to period timestamps")
    void testSrtToVttConversion() throws Exception {
        Path target = tempDir.resolve("out_srt_to_vtt.vtt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("vtt");

        ConversionEngine engine = engineRegistry.findEngineFor("srt", "vtt");
        assertNotNull(engine);
        engine.convert(sampleSrtPath, target, "srt", "vtt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String vtt = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(vtt.startsWith("WEBVTT\n\n") || vtt.startsWith("WEBVTT\r\n\r\n"),
                "VTT must start with WEBVTT header followed by a blank line before any cues");
        assertTrue(vtt.contains("-->"));
    }

    @Test
    @DisplayName("VTT -> SRT: Conversion preserves cues and converts period to comma timestamps")
    void testVttToSrtConversion() throws Exception {
        Path target = tempDir.resolve("out_vtt_to_srt.srt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("srt");

        ConversionEngine engine = engineRegistry.findEngineFor("vtt", "srt");
        assertNotNull(engine);
        engine.convert(sampleVttPath, target, "vtt", "srt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String srt = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(srt.contains("1\n00:") || srt.contains("1\r\n00:"));
        assertTrue(srt.contains(","));
    }

    @Test
    @DisplayName("SRT -> TXT: Dialogue extraction strips timing and cue indices")
    void testSrtToTxtConversion() throws Exception {
        Path target = tempDir.resolve("out_srt_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("srt", "txt");
        assertNotNull(engine);
        engine.convert(sampleSrtPath, target, "srt", "txt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String text = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(text.contains("Welcome to Acklet File Converter."));
        assertFalse(text.contains("-->"), "Timestamp markers must be stripped");
    }

    @Test
    @DisplayName("VTT -> TXT: Dialogue extraction strips WEBVTT header and timestamps")
    void testVttToTxtConversion() throws Exception {
        Path target = tempDir.resolve("out_vtt_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("vtt", "txt");
        assertNotNull(engine);
        engine.convert(sampleVttPath, target, "vtt", "txt", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String text = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(text.contains("Welcome to Acklet File Converter."));
        assertFalse(text.contains("WEBVTT"), "Header must be stripped");
        assertFalse(text.contains("-->"), "Timestamp markers must be stripped");
    }

    @Test
    @DisplayName("VCF -> CSV: vCard parser outputs Name, Email, Phone, Organization, Notes columns")
    void testVcfToCsvConversion() throws Exception {
        Path target = tempDir.resolve("out_vcf_to_csv.csv");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("csv");

        ConversionEngine engine = engineRegistry.findEngineFor("vcf", "csv");
        assertNotNull(engine);
        engine.convert(sampleVcfPath, target, "vcf", "csv", options, null);

        assertTrue(Files.exists(target) && Files.size(target) > 0);
        String csv = Files.readString(target, StandardCharsets.UTF_8);
        assertTrue(csv.contains("Name,Email,Email Types,Phone,Phone Types,Title,Organization,Address,Birthday,URL,Categories,Notes,Has Photo"),
                "CSV must contain standard expanded headers");
        assertTrue(csv.contains("support@acklet.com"), "Contact record must be extracted");
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Phase 6 & Phase 8: Beta Structural Conversions & Error Acceptance
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("PDF -> DOCX: Beta structural conversion outputs valid OpenXML Word document")
    void testPdfToDocxBetaConversion() throws Exception {
        Path targetDocx = tempDir.resolve("out_pdf_to_docx.docx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("docx");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "docx");
        assertNotNull(engine, "Engine for pdf -> docx must be registered");
        engine.convert(samplePdfPath, targetDocx, "pdf", "docx", options, null);

        assertTrue(Files.exists(targetDocx), "Target DOCX must exist");
        assertTrue(Files.size(targetDocx) > 0, "Target DOCX must be non-empty");

        byte[] docxBytes = Files.readAllBytes(targetDocx);
        assertEquals((byte) 0x50, docxBytes[0], "Docx byte 0 must be P");
        assertEquals((byte) 0x4B, docxBytes[1], "Docx byte 1 must be K");

        try (XWPFDocument doc = new XWPFDocument(Files.newInputStream(targetDocx))) {
            assertFalse(doc.getParagraphs().isEmpty(), "DOCX must contain at least one paragraph");
        }
    }

    @Test
    @DisplayName("PDF -> MD: Real corpus conversion extracts structured Markdown headings and text")
    void testPdfToMdConversion() throws Exception {
        Path targetMd = tempDir.resolve("out_pdf_to_md.md");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("md");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "md");
        assertNotNull(engine, "Engine for pdf -> md must be registered");
        engine.convert(samplePdfPath, targetMd, "pdf", "md", options, null);

        assertTrue(Files.exists(targetMd), "Target MD must exist");
        assertTrue(Files.size(targetMd) > 0, "Target MD must be non-empty");

        String mdText = Files.readString(targetMd);
        assertFalse(mdText.isBlank(), "Markdown output must not be blank");
    }

    @Test
    @DisplayName("PDF -> TXT: Real corpus conversion extracts text and satisfies similarity threshold")
    void testPdfToTxtConversion() throws Exception {
        byte[] pdfBytes = Files.readAllBytes(samplePdfPath);
        assertTrue(pdfBytes.length > 0, "Input PDF must not be empty");

        String referenceText;
        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
            PDFTextStripper stripper = new PDFTextStripper();
            referenceText = stripper.getText(doc).trim();
        }

        Path targetTxt = tempDir.resolve("out_pdf_to_txt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "txt");
        assertNotNull(engine, "Engine for pdf -> txt must be registered");

        engine.convert(samplePdfPath, targetTxt, "pdf", "txt", options, null);

        assertTrue(Files.exists(targetTxt), "Target TXT file must exist");
        assertTrue(Files.size(targetTxt) > 0, "Target TXT file must be non-empty");

        String outputText = Files.readString(targetTxt, StandardCharsets.UTF_8).trim();
        assertFalse(outputText.isEmpty(), "Extracted text must not be empty");

        double similarity = calculateWordOverlapSimilarity(referenceText, outputText);
        assertTrue(similarity >= properties.getBetaSimilarityThreshold(),
                String.format("PDF->TXT similarity %.2f must meet or exceed threshold %.2f", similarity, properties.getBetaSimilarityThreshold()));
    }

    @Test
    @DisplayName("Error Test: Password-protected PDF throws PASSWORD_REQUIRED without leaking stack traces")
    void testPasswordProtectedPdfError() {
        Path targetTxt = tempDir.resolve("out_protected.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "txt");
        assertNotNull(engine);

        ConversionException ex = assertThrows(ConversionException.class, () -> {
            engine.convert(sampleProtectedPdfPath, targetTxt, "pdf", "txt", options, null);
        });

        assertTrue(ex.getMessage().contains("PASSWORD_REQUIRED"),
                "Exception message must contain canonical error code PASSWORD_REQUIRED: " + ex.getMessage());
    }

    @Test
    @DisplayName("Error Test: Corrupted file throws CORRUPTED_FILE without leaking stack traces")
    void testCorruptedFileError() {
        Path targetTxt = tempDir.resolve("out_corrupt.txt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("txt");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "txt");
        assertNotNull(engine);

        ConversionException ex = assertThrows(ConversionException.class, () -> {
            engine.convert(sampleCorruptPdfPath, targetTxt, "pdf", "txt", options, null);
        });

        assertTrue(ex.getMessage().contains("CORRUPTED_FILE"),
                "Exception message must contain canonical error code CORRUPTED_FILE: " + ex.getMessage());
    }

    @Test
    @DisplayName("Registry Integrity: Asserts tested pairs have working engines and planned pairs are withheld")
    void testRegistryIntegrity() {
        List<ConversionEntry> tested = engineRegistry.getTestedEntries();
        assertFalse(tested.isEmpty(), "Registry must contain tested pairs");

        assertTrue(tested.stream().anyMatch(e -> "pdf".equalsIgnoreCase(e.getInputType()) && "txt".equalsIgnoreCase(e.getOutputType())));
        assertTrue(tested.stream().anyMatch(e -> "docx".equalsIgnoreCase(e.getInputType()) && "pdf".equalsIgnoreCase(e.getOutputType())));
        assertTrue(tested.stream().anyMatch(e -> "xlsx".equalsIgnoreCase(e.getInputType()) && "csv".equalsIgnoreCase(e.getOutputType())));
        assertTrue(tested.stream().anyMatch(e -> "pptx".equalsIgnoreCase(e.getInputType()) && "pdf".equalsIgnoreCase(e.getOutputType())));

        List<ConversionEntry> all = engineRegistry.getAllEntries();
        List<ConversionEntry> planned = all.stream()
                .filter(e -> "planned".equalsIgnoreCase(e.getStatus()))
                .toList();

        assertFalse(planned.isEmpty(), "Registry must maintain planned entries for future phases");
        for (ConversionEntry p : planned) {
            assertFalse(tested.contains(p), "Planned entry " + p.getInputType() + "->" + p.getOutputType() + " must never appear in tested list");
        }
    }

    @Test
    @DisplayName("Empty PDF to XLSX -> job FAILED, message 'We couldn't find a table in this file, so there is nothing to put in a spreadsheet.', no file produced")
    void testEmptyPdfToXlsxConversionFailsWithoutFile() throws Exception {
        MockMultipartFile mockFile = new MockMultipartFile(
                "files",
                "notable.pdf",
                "application/pdf",
                Files.readAllBytes(samplePdfPath)
        );

        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("xlsx");

        BatchJob job = jobService.createJob(new MultipartFile[]{mockFile}, options);

        long start = System.currentTimeMillis();
        while (job.getStatus() == ConversionStatus.PROCESSING && System.currentTimeMillis() - start < 5000) {
            Thread.sleep(100);
        }

        FileJobItem item = job.getFiles().get(0);
        assertEquals(ConversionStatus.FAILED, item.getStatus(), "Job item status must be FAILED");
        assertEquals("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.",
                item.getErrorMessage(), "Error message must match spreadsheet specification");
        assertFalse(Files.exists(item.getOutputPath()), "No output file should be produced on failure");
        assertThrows(ConversionFailedException.class, () -> jobService.getConvertedFile(job.getJobId(), item.getFileId()));
    }

    @Test
    @DisplayName("PDF with a real table to XLSX -> output has 1 table with table rows")
    void testPdfWithRealTableToXlsxOutputHasTable() throws Exception {
        Path tablePdf = tempDir.resolve("table_sample.pdf");
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (var content = new org.apache.pdfbox.pdmodel.PDPageContentStream(doc, page)) {
                content.beginText();
                content.setFont(new org.apache.pdfbox.pdmodel.font.PDType1Font(org.apache.pdfbox.pdmodel.font.Standard14Fonts.FontName.HELVETICA_BOLD), 12);
                content.newLineAtOffset(50, 700);
                content.showText("Item    Quantity    Price");
                content.newLineAtOffset(0, -20);
                content.showText("Apples    50    $25.00");
                content.newLineAtOffset(0, -20);
                content.showText("Oranges    30    $18.00");
                content.endText();
            }
            doc.save(tablePdf.toFile());
        }

        Path targetXlsx = tempDir.resolve("table_sample.xlsx");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("xlsx");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "xlsx");
        assertNotNull(engine, "Engine for pdf -> xlsx must be present");

        engine.convert(tablePdf, targetXlsx, "pdf", "xlsx", options, null);
        assertTrue(Files.exists(targetXlsx), "Converted XLSX must exist");
        assertTrue(Files.size(targetXlsx) > 0, "Converted XLSX must be non-empty");

        try (InputStream is = Files.newInputStream(targetXlsx);
             Workbook wb = new XSSFWorkbook(is)) {
            assertEquals(1, wb.getNumberOfSheets(), "Workbook must have 1 table sheet");
            Sheet sheet = wb.getSheetAt(0);
            assertTrue(sheet.getPhysicalNumberOfRows() >= 3, "Table sheet must contain header and data rows");
        }
    }

    @Test
    @DisplayName("DOCX with text to PDF -> output has >= 80% of words")
    void testDocxWithTextToPdfRetention() throws Exception {
        Path targetPdf = tempDir.resolve("docx_to_pdf.pdf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("pdf");

        ConversionEngine engine = engineRegistry.findEngineFor("docx", "pdf");
        assertNotNull(engine, "Engine for docx -> pdf must be present");

        engine.convert(sampleDocxPath, targetPdf, "docx", "pdf", options, null);
        assertTrue(Files.exists(targetPdf), "Target PDF must exist");
        assertTrue(Files.size(targetPdf) > 0, "Target PDF must be non-empty");

        validator.validateOutputWithContent(sampleDocxPath, targetPdf, "pdf");

        try (PDDocument doc = Loader.loadPDF(targetPdf.toFile())) {
            String pdfText = new PDFTextStripper().getText(doc);
            String docxText = "";
            try (XWPFDocument d = new XWPFDocument(Files.newInputStream(sampleDocxPath));
                 var extractor = new org.apache.poi.xwpf.extractor.XWPFWordExtractor(d)) {
                docxText = extractor.getText();
            }
            double similarity = calculateWordOverlapSimilarity(docxText, pdfText);
            assertTrue(similarity >= 0.80, "DOCX to PDF word retention must be >= 80%");
        }
    }

    private double calculateWordOverlapSimilarity(String source, String converted) {
        if (source == null || source.isBlank() || converted == null || converted.isBlank()) {
            return 1.0;
        }
        Set<String> sourceWords = new HashSet<>(Arrays.asList(source.toLowerCase().split("\\W+")));
        Set<String> convertedWords = new HashSet<>(Arrays.asList(converted.toLowerCase().split("\\W+")));

        sourceWords.removeIf(String::isBlank);
        convertedWords.removeIf(String::isBlank);

        if (sourceWords.isEmpty()) return 1.0;

        Set<String> intersection = new HashSet<>(sourceWords);
        intersection.retainAll(convertedWords);

        return (double) intersection.size() / (double) sourceWords.size();
    }

    @Test
    @DisplayName("PDF -> ODT: PDFBox text extraction outputs valid OpenDocument text archive")
    void testPdfToOdtConversion() throws Exception {
        Path targetOdt = tempDir.resolve("out_pdf_to_odt.odt");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("odt");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "odt");
        assertNotNull(engine, "Engine for pdf -> odt must be found");
        engine.convert(samplePdfPath, targetOdt, "pdf", "odt", options, null);

        assertTrue(Files.exists(targetOdt), "Target ODT must exist");
        assertTrue(Files.size(targetOdt) > 0, "Target ODT must be non-empty");

        validator.validateOutputWithContent(samplePdfPath, targetOdt, "odt");
    }

    @Test
    @DisplayName("PDF -> RTF: PDFBox text extraction outputs valid RTF document")
    void testPdfToRtfConversion() throws Exception {
        Path targetRtf = tempDir.resolve("out_pdf_to_rtf.rtf");
        ConversionOptions options = new ConversionOptions();
        options.setTargetFormat("rtf");

        ConversionEngine engine = engineRegistry.findEngineFor("pdf", "rtf");
        assertNotNull(engine, "Engine for pdf -> rtf must be found");
        engine.convert(samplePdfPath, targetRtf, "pdf", "rtf", options, null);

        assertTrue(Files.exists(targetRtf), "Target RTF must exist");
        assertTrue(Files.size(targetRtf) > 0, "Target RTF must be non-empty");

        validator.validateOutputWithContent(samplePdfPath, targetRtf, "rtf");
    }

    @Test
    @DisplayName("Canonical target aliases map to canonical format constants")
    void testTargetAliasNormalization() {
        assertEquals("jpg", ConversionFormat.normalizeExtension("jpeg"));
        assertEquals("html", ConversionFormat.normalizeExtension("htm"));
        assertEquals("md", ConversionFormat.normalizeExtension("markdown"));
        assertEquals("yaml", ConversionFormat.normalizeExtension("yml"));
        assertEquals("tiff", ConversionFormat.normalizeExtension("tif"));
        assertEquals(ConversionFormat.JPG, ConversionFormat.fromExtension("jpeg").orElseThrow());
        assertEquals(ConversionFormat.HTML, ConversionFormat.fromExtension("htm").orElseThrow());
    }

    @Test
    @DisplayName("Scanned pages detection and OCR reporting")
    void testOcrModeDetection() throws Exception {
        byte[] pdfBytes = Files.readAllBytes(samplePdfPath);
        PdfStructureClient client = new PdfStructureClient();
        var model = client.extractStructure(pdfBytes, false, 0.85);
        assertNotNull(model);
        assertEquals("Text read from the file", model.getTextExtractionMode());
        assertFalse(model.isHasScannedPages());
    }

    @Test
    @DisplayName("DOCX -> PDF, ODT, RTF: tested in registry and convert cleanly via pure Java without LibreOffice")
    void testDocxToPdfOdtAndRtfPureJava() throws Exception {
        List<String> docxTargets = engineRegistry.getTestedEntriesForInput("docx")
                .stream()
                .map(ConversionEntry::getOutputType)
                .toList();
        assertTrue(docxTargets.containsAll(List.of("pdf", "odt", "rtf", "txt", "md", "html")),
                "DOCX tested targets must include pdf, odt, rtf, txt, md, html; got " + docxTargets);

        // Build a rich DOCX with heading, styled runs, list item, and table
        Path richDocx = tempDir.resolve("rich_source.docx");
        try (var docx = new org.apache.poi.xwpf.usermodel.XWPFDocument();
             var out = Files.newOutputStream(richDocx)) {
            var h1 = docx.createParagraph();
            h1.setStyle("Heading1");
            var hr = h1.createRun();
            hr.setText("Quarterly Summary Report");
            hr.setBold(true);

            var p1 = docx.createParagraph();
            var r1 = p1.createRun();
            r1.setText("Revenue grew strongly across every active region this quarter.");
            var r2 = p1.createRun();
            r2.setText(" Highlights below.");
            r2.setItalic(true);

            var tbl = docx.createTable(2, 2);
            tbl.getRow(0).getCell(0).setText("Region");
            tbl.getRow(0).getCell(1).setText("Growth");
            tbl.getRow(1).getCell(0).setText("North");
            tbl.getRow(1).getCell(1).setText("24 percent");
            docx.write(out);
        }

        // Disable devFallback to verify pure-Java TextDocumentEngine runs cleanly even when devFallback=false and LibreOffice is offline
        properties.setDevFallback(false);
        try {
            ConversionEngine pdfEngine = engineRegistry.findEngineFor("docx", "pdf");
            assertNotNull(pdfEngine, "Engine for docx -> pdf must exist without LibreOffice");
            assertEquals("text-engine", pdfEngine.getName());
            Path outPdf = tempDir.resolve("rich_out.pdf");
            pdfEngine.convert(richDocx, outPdf, "docx", "pdf", new ConversionOptions(), null);
            validator.validateOutputWithContent(richDocx, outPdf, "pdf");

            ConversionEngine odtEngine = engineRegistry.findEngineFor("docx", "odt");
            assertNotNull(odtEngine, "Engine for docx -> odt must exist");
            Path outOdt = tempDir.resolve("rich_out.odt");
            odtEngine.convert(richDocx, outOdt, "docx", "odt", new ConversionOptions(), null);
            validator.validateOutputWithContent(richDocx, outOdt, "odt");

            ConversionEngine rtfEngine = engineRegistry.findEngineFor("docx", "rtf");
            assertNotNull(rtfEngine, "Engine for docx -> rtf must exist");
            Path outRtf = tempDir.resolve("rich_out.rtf");
            rtfEngine.convert(richDocx, outRtf, "docx", "rtf", new ConversionOptions(), null);
            validator.validateOutputWithContent(richDocx, outRtf, "rtf");

            // Also verify ODT -> RTF and RTF -> ODT conversions
            Path odtToRtf = tempDir.resolve("odt_to_rtf.rtf");
            engineRegistry.findEngineFor("odt", "rtf").convert(outOdt, odtToRtf, "odt", "rtf", new ConversionOptions(), null);
            validator.validateOutputWithContent(outOdt, odtToRtf, "rtf");

            Path rtfToOdt = tempDir.resolve("rtf_to_odt.odt");
            engineRegistry.findEngineFor("rtf", "odt").convert(outRtf, rtfToOdt, "rtf", "odt", new ConversionOptions(), null);
            validator.validateOutputWithContent(outRtf, rtfToOdt, "odt");
        } finally {
            properties.setDevFallback(true);
        }
    }

    @Test
    @DisplayName("Cancelling a file stops conversion and marks job CANCELLED without failing")
    void testCancelFileStopsJobCleanly() throws Exception {
        byte[] docxBytes = Files.readAllBytes(sampleDocxPath);
        MockMultipartFile f1 = new MockMultipartFile("files", "one.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxBytes);
        MockMultipartFile f2 = new MockMultipartFile("files", "two.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxBytes);

        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("pdf");
        BatchJob job = jobService.createJob(new MultipartFile[]{f1, f2}, opts);

        String cancelId = job.getFiles().get(0).getFileId();
        jobService.cancelFile(job.getJobId(), cancelId);

        assertEquals(ConversionStatus.CANCELLED, job.getFiles().get(0).getStatus());
        long start = System.currentTimeMillis();
        while (job.getStatus() == ConversionStatus.PROCESSING && System.currentTimeMillis() - start < 5000) {
            Thread.sleep(50);
        }
        assertEquals(ConversionStatus.CANCELLED, job.getFiles().get(0).getStatus());
        assertEquals(ConversionStatus.DONE, job.getFiles().get(1).getStatus());
        assertEquals(ConversionStatus.COMPLETED, job.getStatus());
    }

    @Test
    @DisplayName("DOCX -> DOC removed; PPTX -> PDF/PNG/JPG/TXT/ODT and CSV -> PDF work cleanly via pure Java without LibreOffice")
    void testDocxDocRemovedAndPptxCsvToPdfPureJava() throws Exception {
        List<String> docxTargets = engineRegistry.getTestedEntriesForInput("docx")
                .stream()
                .map(ConversionEntry::getOutputType)
                .toList();
        assertFalse(docxTargets.contains("doc"), "DOCX must not offer deprecated .doc target");
        assertFalse(ConversionFormat.isConversionSupported(ConversionFormat.DOCX, ConversionFormat.DOC));
        for (ConversionFormat srcFmt : List.of(ConversionFormat.ODT, ConversionFormat.RTF, ConversionFormat.TXT,
                ConversionFormat.MD, ConversionFormat.HTML, ConversionFormat.EPUB, ConversionFormat.PDF)) {
            assertFalse(ConversionFormat.isConversionSupported(srcFmt, ConversionFormat.DOC),
                    srcFmt.getExtension() + " must not offer deprecated .doc target");
            assertFalse(engineRegistry.getTestedEntriesForInput(srcFmt.getExtension()).stream()
                    .map(ConversionEntry::getOutputType).toList().contains("doc"),
                    "Registry must not expose .doc target for " + srcFmt.getExtension());
        }

        List<String> pptxTargets = engineRegistry.getTestedEntriesForInput("pptx")
                .stream()
                .map(ConversionEntry::getOutputType)
                .toList();
        assertTrue(pptxTargets.containsAll(List.of("pdf", "png", "jpg", "txt", "odt")),
                "PPTX must offer pdf, png, jpg, txt, odt; got " + pptxTargets);

        // Build rich multi-slide PPTX
        Path richPptx = tempDir.resolve("rich_slides.pptx");
        try (var ppt = new org.apache.poi.xslf.usermodel.XMLSlideShow();
             var out = Files.newOutputStream(richPptx)) {
            var s1 = ppt.createSlide();
            var titleBox = s1.createTextBox();
            titleBox.setAnchor(new java.awt.Rectangle(40, 40, 600, 60));
            titleBox.setText("Acklet Platform Architecture");

            var s2 = ppt.createSlide();
            var bodyBox = s2.createTextBox();
            bodyBox.setAnchor(new java.awt.Rectangle(40, 40, 600, 120));
            bodyBox.setText("Reliable document and presentation pipeline without external daemon");
            ppt.write(out);
        }

        properties.setDevFallback(false);
        try {
            Path pptxPdf = tempDir.resolve("slides_out.pdf");
            engineRegistry.findEngineFor("pptx", "pdf").convert(richPptx, pptxPdf, "pptx", "pdf", new ConversionOptions(), null);
            validator.validateOutputWithContent(richPptx, pptxPdf, "pdf");

            Path pptxPng = tempDir.resolve("slides_out.png");
            engineRegistry.findEngineFor("pptx", "png").convert(richPptx, pptxPng, "pptx", "png", new ConversionOptions(), null);
            validator.validateOutputWithContent(richPptx, pptxPng, "png");

            Path pptxJpg = tempDir.resolve("slides_out.jpg");
            engineRegistry.findEngineFor("pptx", "jpg").convert(richPptx, pptxJpg, "pptx", "jpg", new ConversionOptions(), null);
            validator.validateOutputWithContent(richPptx, pptxJpg, "jpg");

            Path pptxTxt = tempDir.resolve("slides_out.txt");
            engineRegistry.findEngineFor("pptx", "txt").convert(richPptx, pptxTxt, "pptx", "txt", new ConversionOptions(), null);
            validator.validateOutputWithContent(richPptx, pptxTxt, "txt");

            Path pptxOdt = tempDir.resolve("slides_out.odt");
            engineRegistry.findEngineFor("pptx", "odt").convert(richPptx, pptxOdt, "pptx", "odt", new ConversionOptions(), null);
            validator.validateOutputWithContent(richPptx, pptxOdt, "odt");

            // CSV -> PDF
            Path sampleCsv = tempDir.resolve("metrics.csv");
            Files.writeString(sampleCsv, "Department,Revenue,Growth,Status\nEngineering,125000,18%,Active\nProduct,98000,22%,Active\n", StandardCharsets.UTF_8);
            Path csvPdf = tempDir.resolve("metrics.pdf");
            ConversionEngine csvPdfEngine = engineRegistry.findEngineFor("csv", "pdf");
            assertNotNull(csvPdfEngine, "Engine for csv -> pdf must exist");
            assertEquals("text-engine", csvPdfEngine.getName());
            csvPdfEngine.convert(sampleCsv, csvPdf, "csv", "pdf", new ConversionOptions(), null);
            validator.validateOutputWithContent(sampleCsv, csvPdf, "pdf");
        } finally {
            properties.setDevFallback(true);
        }
    }

    @Test
    @DisplayName("PPTX with image-only slides & grouped shapes -> PDF renders visuals and passes validation")
    void testVisualAndGroupedPptxAndDocxWithImageToPdf() throws Exception {
        java.awt.image.BufferedImage img = new java.awt.image.BufferedImage(120, 80, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(new java.awt.Color(37, 99, 235));
        g.fillRect(0, 0, 120, 80);
        g.dispose();
        java.io.ByteArrayOutputStream pngBaos = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(img, "png", pngBaos);
        byte[] pngBytes = pngBaos.toByteArray();

        Path visualPptx = tempDir.resolve("visual_only_slides.pptx");
        try (org.apache.poi.xslf.usermodel.XMLSlideShow ppt = new org.apache.poi.xslf.usermodel.XMLSlideShow();
             var out = Files.newOutputStream(visualPptx)) {
            var s1 = ppt.createSlide();
            var picData = ppt.addPicture(pngBytes, org.apache.poi.sl.usermodel.PictureData.PictureType.PNG);
            var pic = s1.createPicture(picData);
            pic.setAnchor(new java.awt.Rectangle(40, 40, 240, 160));
            var grp = s1.createGroup();
            grp.setAnchor(new java.awt.Rectangle(300, 40, 260, 140));
            ppt.write(out);
        }

        Path docxWithImg = tempDir.resolve("with_embedded_image.docx");
        try (org.apache.poi.xwpf.usermodel.XWPFDocument docx = new org.apache.poi.xwpf.usermodel.XWPFDocument();
             var out = Files.newOutputStream(docxWithImg)) {
            var p = docx.createParagraph();
            var run = p.createRun();
            run.setText("Acklet Visual Architecture Document");
            run.addPicture(new java.io.ByteArrayInputStream(pngBytes),
                    org.apache.poi.xwpf.usermodel.Document.PICTURE_TYPE_PNG, "arch.png",
                    org.apache.poi.util.Units.toEMU(120), org.apache.poi.util.Units.toEMU(80));
            docx.write(out);
        }

        properties.setDevFallback(false);
        try {
            Path visualPdf = tempDir.resolve("visual_slides_out.pdf");
            engineRegistry.findEngineFor("pptx", "pdf").convert(visualPptx, visualPdf, "pptx", "pdf", new ConversionOptions(), null);
            validator.validateOutputWithContent(visualPptx, visualPdf, "pdf");
            try (var pd = org.apache.pdfbox.Loader.loadPDF(visualPdf.toFile())) {
                assertEquals(1, pd.getNumberOfPages());
                assertTrue(pd.getPage(0).getResources().getXObjectNames().iterator().hasNext(),
                        "Rendered visual PPTX slide must embed visual XObject in PDF");
            }

            Path docxImgPdf = tempDir.resolve("docx_with_image_out.pdf");
            engineRegistry.findEngineFor("docx", "pdf").convert(docxWithImg, docxImgPdf, "docx", "pdf", new ConversionOptions(), null);
            validator.validateOutputWithContent(docxWithImg, docxImgPdf, "pdf");
            try (var pd = org.apache.pdfbox.Loader.loadPDF(docxImgPdf.toFile())) {
                assertTrue(pd.getPage(0).getResources().getXObjectNames().iterator().hasNext(),
                        "Converted DOCX -> PDF must preserve embedded image XObject");
            }

            // Legacy binary / RTF / HTML .doc -> PDF, DOCX, ODT, RTF, HTML, MD, TXT
            List<String> docTargets = engineRegistry.getTestedEntriesForInput("doc")
                    .stream()
                    .map(ConversionEntry::getOutputType)
                    .toList();
            assertTrue(docTargets.containsAll(List.of("pdf", "docx", "odt", "rtf", "html", "md", "txt")),
                    "DOC must expose pdf, docx, odt, rtf, html, md, txt; got " + docTargets);
            for (ConversionFormat tgt : List.of(ConversionFormat.PDF, ConversionFormat.DOCX, ConversionFormat.ODT,
                    ConversionFormat.RTF, ConversionFormat.HTML, ConversionFormat.MD, ConversionFormat.TXT)) {
                assertTrue(ConversionFormat.isConversionSupported(ConversionFormat.DOC, tgt),
                        "DOC -> " + tgt.getExtension() + " must be supported");
            }

            // Build rich .doc with heading, bold/italic text, table, and embedded PNG image
            String pngHex = java.util.HexFormat.of().formatHex(pngBytes);
            Path richImgDoc = tempDir.resolve("rich_with_image.doc");
            String rtfDocPayload = "{\\rtf1\\ansi\\deff0\n"
                    + "{\\fonttbl{\\f0\\fswiss Helvetica;}}\n"
                    + "\\pard\\b\\fs32 Acklet Quarterly Review\\b0\\fs22\\par\n"
                    + "\\pard Revenue grew with \\i consistent execution\\i0 across all regions.\\par\n"
                    + "\\trowd\\trgaph108\\cellx3600\\cellx7200\n"
                    + "\\pard\\intbl Region\\cell Amount\\cell\\row\n"
                    + "\\trowd\\trgaph108\\cellx3600\\cellx7200\n"
                    + "\\pard\\intbl North America\\cell 420000\\cell\\row\n"
                    + "\\pard\\par\n"
                    + "\\pard\\qc{\\*\\shppict{\\pict\\pngblip\\picw120\\pich80\\picwgoal1800\\pichgoal1200\n"
                    + pngHex + "}}\\par\n"
                    + "}";
            Files.writeString(richImgDoc, rtfDocPayload, StandardCharsets.ISO_8859_1);

            for (String targetFmt : List.of("pdf", "docx", "odt", "rtf", "html", "md", "txt")) {
                Path outPath = tempDir.resolve("rich_doc_out." + targetFmt);
                ConversionEngine eng = engineRegistry.findEngineFor("doc", targetFmt);
                assertNotNull(eng, "Engine must exist for doc -> " + targetFmt);
                eng.convert(richImgDoc, outPath, "doc", targetFmt, new ConversionOptions(), null);
                validator.validateOutputWithContent(richImgDoc, outPath, targetFmt);

                switch (targetFmt) {
                    case "pdf" -> {
                        try (var pd = org.apache.pdfbox.Loader.loadPDF(outPath.toFile())) {
                            assertTrue(pd.getPage(0).getResources().getXObjectNames().iterator().hasNext(),
                                    "DOC -> PDF must preserve embedded image");
                        }
                    }
                    case "docx" -> {
                        try (var dx = new org.apache.poi.xwpf.usermodel.XWPFDocument(Files.newInputStream(outPath))) {
                            assertFalse(dx.getAllPictures().isEmpty(), "DOC -> DOCX must preserve embedded image");
                            assertFalse(dx.getTables().isEmpty(), "DOC -> DOCX must preserve table");
                        }
                    }
                    case "odt" -> {
                        boolean hasPic = false;
                        boolean hasTable = false;
                        try (var zis = new java.util.zip.ZipInputStream(Files.newInputStream(outPath))) {
                            java.util.zip.ZipEntry ze;
                            while ((ze = zis.getNextEntry()) != null) {
                                if (ze.getName().startsWith("Pictures/")) hasPic = true;
                                if ("content.xml".equals(ze.getName())) {
                                    String xml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                                    hasTable = xml.contains("<table:table") && xml.contains("<draw:image");
                                }
                            }
                        }
                        assertTrue(hasPic && hasTable, "DOC -> ODT must preserve embedded Pictures/ image and table");
                    }
                    case "rtf" -> {
                        String rtfOut = Files.readString(outPath, StandardCharsets.ISO_8859_1);
                        assertTrue(rtfOut.contains("\\pngblip") && rtfOut.contains("\\trowd"),
                                "DOC -> RTF must preserve embedded picture and table");
                    }
                    case "html" -> {
                        String htmlOut = Files.readString(outPath, StandardCharsets.UTF_8);
                        assertTrue(htmlOut.contains("data:image/png;base64,") && htmlOut.contains("<table>"),
                                "DOC -> HTML must preserve embedded image and table");
                    }
                    case "md" -> {
                        String mdOut = Files.readString(outPath, StandardCharsets.UTF_8);
                        assertTrue(mdOut.contains("data:image/png;base64,") && mdOut.contains("| Region | Amount |"),
                                "DOC -> MD must preserve embedded image and Markdown table");
                    }
                    case "txt" -> {
                        String txtOut = Files.readString(outPath, StandardCharsets.UTF_8);
                        assertTrue(txtOut.contains("Acklet Quarterly Review") && txtOut.contains("North America"),
                                "DOC -> TXT must preserve paragraphs and table content");
                    }
                }
            }

            Path textutil = Path.of("/usr/bin/textutil");
            if (Files.isExecutable(textutil)) {
                Path realBinaryDoc = tempDir.resolve("legacy_word97.doc");
                Process p = new ProcessBuilder(
                        textutil.toString(), "-convert", "doc",
                        "-output", realBinaryDoc.toString(),
                        sampleDocxPath.toString()
                ).start();
                assertEquals(0, p.waitFor());
                assertTrue(Files.exists(realBinaryDoc) && Files.size(realBinaryDoc) > 0);

                for (String targetFmt : List.of("pdf", "docx", "odt", "rtf", "html", "md", "txt")) {
                    Path outPath = tempDir.resolve("legacy_doc_out." + targetFmt);
                    ConversionEngine docEng = engineRegistry.findEngineFor("doc", targetFmt);
                    assertNotNull(docEng);
                    docEng.convert(realBinaryDoc, outPath, "doc", targetFmt, new ConversionOptions(), null);
                    validator.validateOutputWithContent(realBinaryDoc, outPath, targetFmt);
                }
            }
        } finally {
            properties.setDevFallback(true);
        }
    }
}
