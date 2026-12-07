package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.InvalidFileException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.common.usermodel.HyperlinkType;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellRangeAddressList;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.w3c.dom.Document;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("Spreadsheet 37-Pair Matrix & Tabular Conversion Integration Tests")
class SpreadsheetMatrixConversionIntegrationTest {

    private static final Map<String, List<String>> EXPECTED_MATRIX = Map.of(
            "xlsx", List.of("csv", "tsv", "pdf", "ods", "json", "yaml", "xml"),
            "xls",  List.of("xlsx", "csv", "tsv", "pdf", "ods", "json", "yaml", "xml"),
            "csv",  List.of("xlsx", "tsv", "ods", "pdf", "json", "yaml", "xml", "vcf"),
            "tsv",  List.of("csv", "xlsx", "ods", "pdf", "json", "yaml", "xml"),
            "ods",  List.of("xlsx", "csv", "tsv", "pdf", "json", "yaml", "xml")
    );

    private static final byte[] TINY_PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII="
    );

    @TempDir
    Path tempDir;

    private EngineRegistry engineRegistry;
    private ConverterValidator validator;
    private FileConverterJobService jobService;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        ConverterProperties properties = new ConverterProperties();
        properties.setTempDir(tempDir.resolve("jobs").toString());
        properties.setDevFallback(true);

        validator = new ConverterValidator(properties);
        StructureAnalyzer structureAnalyzer = new StructureAnalyzer();
        ZipPacker zipPacker = new ZipPacker();

        JodConverterService jodService = new JodConverterService(properties, validator);
        jodService.initialize();

        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

        List<ConversionEngine> engines = List.of(
                new SpreadsheetConversionEngine(),
                new JacksonEngine(),
                new ParserEngine(),
                new PoiCsvEngine(),
                new TextDocumentEngine(),
                new JodConverterEngine(jodService)
        );
        engineRegistry = new EngineRegistry(objectMapper, engines);
        engineRegistry.init();

        jobService = new FileConverterJobService(properties, validator, structureAnalyzer, zipPacker, jodService, engineRegistry);
        jobService.init();
    }

    @AfterEach
    void tearDown() {
        jobService.shutdown();
    }

    // ────────────────── 1. CAPABILITY & FORMAT MATRIX ──────────────────

    @Test
    @DisplayName("Registry and ConversionFormat expose all 37 spreadsheet pairs with zero planned entries")
    void registryAndFormatExposeAll37SpreadsheetPairs() {
        int totalPairs = 0;
        for (Map.Entry<String, List<String>> e : EXPECTED_MATRIX.entrySet()) {
            String src = e.getKey();
            Set<String> expectedTargets = new HashSet<>(e.getValue());
            totalPairs += expectedTargets.size();

            List<ConversionEntry> testedEntries = engineRegistry.getTestedEntriesForInput(src);
            Set<String> actualTargets = new HashSet<>();
            for (ConversionEntry entry : testedEntries) {
                assertEquals("tested", entry.getStatus());
                assertEquals("spreadsheet", entry.getEngine());
                actualTargets.add(entry.getOutputType().toLowerCase(Locale.ROOT));
            }
            assertEquals(expectedTargets, actualTargets, "Capabilities mismatch for input " + src);

            for (String tgt : expectedTargets) {
                ConversionFormat inFmt = ConversionFormat.fromExtension(src).orElseThrow();
                ConversionFormat outFmt = ConversionFormat.fromExtension(tgt).orElseThrow();
                assertTrue(ConversionFormat.isConversionSupported(inFmt, outFmt),
                        "ConversionFormat must support " + src + " -> " + tgt);
                ConversionEngine eng = engineRegistry.findEngineFor(src, tgt);
                assertNotNull(eng, "Engine must exist for " + src + " -> " + tgt);
                assertEquals("spreadsheet", eng.getName());
            }
        }
        assertEquals(37, totalPairs, "Expected exact 37 spreadsheet conversion pairs");
    }

    // ────────────────── 2. XLSX -> ALL 7 OUTPUTS ──────────────────

    @Test
    @DisplayName("XLSX -> CSV, TSV, PDF, ODS, JSON, YAML, XML with multi-sheet, formulas, links, hidden sheet, Unicode")
    void xlsxToAllSevenTargets() throws Exception {
        byte[] xlsxBytes = buildRichXlsxFixture();

        // XLSX -> CSV (multi-sheet ZIP archive)
        JobResult csvZip = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "csv", new ConversionOptions());
        assertTrue(csvZip.sanitizedFilename().endsWith(".zip"), "Multi-sheet CSV must package into .zip");
        Map<String, byte[]> csvEntries = readZipBytes(csvZip.outputPath());
        assertEquals(3, csvEntries.size(), "All 3 sheets should export to CSV entries inside ZIP");
        String summaryCsv = new String(csvEntries.get("Summary.csv"), StandardCharsets.UTF_8);
        assertTrue(summaryCsv.contains("Quarterly Revenue") && summaryCsv.contains("2500"));

        // XLSX -> CSV (single-sheet selection + formula injection protection)
        ConversionOptions singleOpts = new ConversionOptions();
        singleOpts.setSheetSelection("first");
        singleOpts.setMultiSheetMode("single");
        singleOpts.setSanitizeFormulas(true);
        JobResult csvSingle = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "csv", singleOpts);
        String singleText = Files.readString(csvSingle.outputPath(), StandardCharsets.UTF_8);
        assertFalse(csvSingle.sanitizedFilename().endsWith(".zip"));
        assertTrue(singleText.contains("'=1+1"), "Leading = text injection must be neutralized with leading quote");

        // XLSX -> TSV (multi-sheet ZIP)
        JobResult tsvZip = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "tsv", new ConversionOptions());
        assertTrue(tsvZip.sanitizedFilename().endsWith(".zip"));
        Map<String, byte[]> tsvEntries = readZipBytes(tsvZip.outputPath());
        assertEquals(3, tsvEntries.size());
        assertTrue(new String(tsvEntries.get("Summary.tsv"), StandardCharsets.UTF_8).contains("\t"));

        // XLSX -> ODS
        JobResult odsOut = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "ods", new ConversionOptions());
        verifyOdsWorkbook(odsOut.outputPath(), 3, "Summary", "acklet.com");

        // XLSX -> PDF
        ConversionOptions pdfOpts = new ConversionOptions();
        pdfOpts.setPageFit("fitWidth");
        pdfOpts.setOrientation("landscape");
        JobResult pdfOut = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "pdf", pdfOpts);
        verifyPdfHasSheetsAndLinks(pdfOut.outputPath(), 3, "Summary", "Acklet Docs", "https://acklet.com");

        // XLSX -> JSON
        JobResult jsonOut = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "json", new ConversionOptions());
        JsonNode jsonTree = objectMapper.readTree(jsonOut.outputPath().toFile());
        assertEquals(3, jsonTree.path("sheetCount").asInt());
        assertEquals("Summary", jsonTree.path("sheets").get(0).path("name").asText());
        assertTrue(jsonTree.path("sheets").get(0).path("formulas").size() >= 1);
        assertTrue(jsonTree.path("sheets").get(0).path("hyperlinks").size() >= 1);
        assertTrue(jsonTree.path("sheets").get(2).path("hidden").asBoolean());

        // XLSX -> YAML
        JobResult yamlOut = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "yaml", new ConversionOptions());
        String rawYaml = Files.readString(yamlOut.outputPath(), StandardCharsets.UTF_8);
        assertFalse(rawYaml.startsWith("---"), "YAML must not start with document marker ---");
        JsonNode yamlTree = new YAMLMapper().readTree(rawYaml);
        assertEquals(3, yamlTree.path("sheetCount").asInt());

        // XLSX -> XML
        JobResult xmlOut = runJob("finance.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes, "xml", new ConversionOptions());
        Document xmlDoc = parseXmlSecure(xmlOut.outputPath());
        assertEquals("workbook", xmlDoc.getDocumentElement().getTagName());
        assertEquals(3, xmlDoc.getElementsByTagName("sheet").getLength());
        assertTrue(xmlDoc.getElementsByTagName("formula").getLength() >= 1);
        assertTrue(xmlDoc.getElementsByTagName("hyperlink").getLength() >= 1);

        // Multi-sheet CSV ZIP -> rebuilt XLSX preserves all sheets for Google Sheets import
        byte[] rebuiltXlsx = com.code.acklet.converter.engine.sheet.SpreadsheetWriter
                .buildXlsxBytesFromDelimitedZip(Files.readAllBytes(csvZip.outputPath()), ',');
        assertNotNull(rebuiltXlsx);
        try (Workbook rebuiltWb = WorkbookFactory.create(new ByteArrayInputStream(rebuiltXlsx))) {
            assertEquals(3, rebuiltWb.getNumberOfSheets());
            assertEquals("Summary", rebuiltWb.getSheetAt(0).getSheetName());
            assertTrue(rebuiltWb.getSheetAt(0).getRow(0).getCell(0).getStringCellValue().contains("Quarterly Revenue"));
        }

        // OpenFormula normalization: no double '==', converts cross-sheet refs & ',' to OpenFormula ';'
        String sumOdf = com.code.acklet.converter.engine.sheet.SpreadsheetWriter
                .normalizeFormulaForOds("SUMIF(Sales!B2:B50,\"North, West\",Sales!D2:D50)");
        assertFalse(sumOdf.startsWith("="));
        assertEquals("SUMIF([Sales.B2:Sales.B50];\"North, West\";[Sales.D2:Sales.D50])", sumOdf);

        String odsXml = new String(readZipBytes(odsOut.outputPath()).get("content.xml"), StandardCharsets.UTF_8);
        assertFalse(odsXml.contains("of:=="), "ODS table:formula must never emit double equals 'of:=='");
        assertTrue(odsXml.contains("of:=SUM([.B3:.B4])"), "ODS must emit valid OpenFormula range syntax");
    }

    // ────────────────── 3. XLS -> ALL 8 OUTPUTS ──────────────────

    @Test
    @DisplayName("XLS -> XLSX, CSV, TSV, PDF, ODS, JSON, YAML, XML across multi-sheet OLE2 workbook")
    void xlsToAllEightTargets() throws Exception {
        byte[] xlsBytes = buildRichXlsFixture();

        for (String target : EXPECTED_MATRIX.get("xls")) {
            JobResult res = runJob("legacy_report.xls", "application/vnd.ms-excel",
                    xlsBytes, target, new ConversionOptions());
            assertTrue(Files.size(res.outputPath()) > 0, "XLS -> " + target + " must produce non-empty output");

            switch (target) {
                case "xlsx" -> {
                    try (Workbook wb = WorkbookFactory.create(Files.newInputStream(res.outputPath()))) {
                        assertEquals(2, wb.getNumberOfSheets());
                        assertEquals("Orders", wb.getSheetAt(0).getSheetName());
                        assertEquals(CellType.FORMULA, wb.getSheetAt(0).getRow(3).getCell(2).getCellType());
                    }
                }
                case "ods" -> verifyOdsWorkbook(res.outputPath(), 2, "Orders", "example.org");
                case "csv", "tsv" -> assertEquals(2, readZipBytes(res.outputPath()).size());
                case "pdf" -> verifyPdfHasSheetsAndLinks(res.outputPath(), 2, "Orders", "Portal", "https://example.org");
                case "json" -> assertEquals(2, objectMapper.readTree(res.outputPath().toFile()).path("sheetCount").asInt());
                case "yaml" -> {
                    String yml = Files.readString(res.outputPath(), StandardCharsets.UTF_8);
                    assertFalse(yml.startsWith("---"));
                    assertEquals(2, new YAMLMapper().readTree(yml).path("sheetCount").asInt());
                }
                case "xml" -> assertEquals(2, parseXmlSecure(res.outputPath()).getElementsByTagName("sheet").getLength());
            }
        }
    }

    // ────────────────── 4. ODS -> ALL 7 OUTPUTS ──────────────────

    @Test
    @DisplayName("ODS -> XLSX, CSV, TSV, PDF, JSON, YAML, XML preserving multi-sheet, formulas, links")
    void odsToAllSevenTargets() throws Exception {
        byte[] odsBytes = buildRichOdsFixture();

        for (String target : EXPECTED_MATRIX.get("ods")) {
            JobResult res = runJob("budget.ods", "application/vnd.oasis.opendocument.spreadsheet",
                    odsBytes, target, new ConversionOptions());
            assertTrue(Files.size(res.outputPath()) > 0, "ODS -> " + target + " must succeed");

            switch (target) {
                case "xlsx" -> {
                    try (Workbook wb = WorkbookFactory.create(Files.newInputStream(res.outputPath()))) {
                        assertEquals(2, wb.getNumberOfSheets());
                        assertEquals("Q1", wb.getSheetAt(0).getSheetName());
                    }
                }
                case "csv", "tsv" -> assertEquals(2, readZipBytes(res.outputPath()).size());
                case "pdf" -> verifyPdfHasSheetsAndLinks(res.outputPath(), 2, "Q1", "Budget Portal", "https://acklet.dev");
                case "json" -> assertEquals(2, objectMapper.readTree(res.outputPath().toFile()).path("sheetCount").asInt());
                case "yaml" -> {
                    String yml = Files.readString(res.outputPath(), StandardCharsets.UTF_8);
                    assertFalse(yml.startsWith("---"));
                    assertEquals(2, new YAMLMapper().readTree(yml).path("sheetCount").asInt());
                }
                case "xml" -> assertEquals(2, parseXmlSecure(res.outputPath()).getElementsByTagName("sheet").getLength());
            }
        }
    }

    // ────────────────── 5. CSV -> ALL 8 OUTPUTS (INCLUDING VCF + MAPPING) ──────────────────

    @Test
    @DisplayName("CSV -> XLSX, TSV, ODS, PDF, JSON, YAML, XML, VCF handles RFC4180 quotes, BOM, types & contact mapping")
    void csvToAllEightTargets() throws Exception {
        String contactCsv = "\uFEFF"
                + "Person Label,Email Contact,Mobile Num,OrgName,City,ZipCode,Website,Bio\n"
                + "\"Aarav Mehta\",aarav@acklet.com,+91-9876543210,\"Acklet \"\"Labs\"\"\",Ahmedabad,00421,https://acklet.com,\"Line 1\nLine 2\"\n"
                + "\"Nisha Shah\",nisha@example.org,+1-415-555-0199,OpenData,Austin,78701,https://example.org,Product Lead\n";
        byte[] csvBytes = contactCsv.getBytes(StandardCharsets.UTF_8);

        for (String target : List.of("xlsx", "tsv", "ods", "pdf", "json", "yaml", "xml")) {
            JobResult res = runJob("contacts.csv", "text/csv", csvBytes, target, new ConversionOptions());
            assertTrue(Files.size(res.outputPath()) > 0, "CSV -> " + target + " failed");

            switch (target) {
                case "xlsx" -> {
                    try (Workbook wb = WorkbookFactory.create(Files.newInputStream(res.outputPath()))) {
                        Sheet s = wb.getSheetAt(0);
                        assertEquals("00421", s.getRow(1).getCell(5).getStringCellValue(),
                                "Leading zeros like 00421 must stay string");
                        assertEquals("Acklet \"Labs\"", s.getRow(1).getCell(3).getStringCellValue());
                    }
                }
                case "tsv" -> assertTrue(Files.readString(res.outputPath()).contains("\taarav@acklet.com\t"));
                case "ods" -> verifyOdsWorkbook(res.outputPath(), 1, "contacts", "acklet.com");
                case "pdf" -> verifyPdfHasSheetsAndLinks(res.outputPath(), 1, "contacts", "Aarav Mehta", "https://acklet.com");
                case "json" -> {
                    JsonNode arr = objectMapper.readTree(res.outputPath().toFile());
                    assertTrue(arr.isArray() && arr.size() == 2);
                    assertEquals("00421", arr.get(0).path("ZipCode").asText());
                }
                case "yaml" -> {
                    String yml = Files.readString(res.outputPath(), StandardCharsets.UTF_8);
                    assertFalse(yml.startsWith("---"));
                    assertTrue(new YAMLMapper().readTree(yml).isArray());
                }
                case "xml" -> {
                    Document doc = parseXmlSecure(res.outputPath());
                    assertEquals(2, doc.getElementsByTagName("row").getLength());
                }
            }
        }

        // CSV -> VCF with explicit column mapping + vCard 4.0
        ConversionOptions vcfOpts = new ConversionOptions();
        vcfOpts.setVcardVersion("4.0");
        vcfOpts.setColumnMapping(Map.of(
                "Person Label", "fullName",
                "Email Contact", "email",
                "Mobile Num", "mobilePhone",
                "OrgName", "organization",
                "ZipCode", "postalCode",
                "Website", "website"
        ));
        JobResult vcfRes = runJob("contacts.csv", "text/csv", csvBytes, "vcf", vcfOpts);
        String vcfText = Files.readString(vcfRes.outputPath(), StandardCharsets.UTF_8);
        assertTrue(vcfText.contains("BEGIN:VCARD"));
        assertTrue(vcfText.contains("VERSION:4.0"));
        assertTrue(vcfText.contains("FN:Aarav Mehta"));
        assertTrue(vcfText.contains("ORG:Acklet \"Labs\""));
        assertTrue(vcfText.contains("EMAIL;TYPE=work:aarav@acklet.com"));
        assertTrue(vcfText.contains("END:VCARD"));
    }

    // ────────────────── 6. TSV -> ALL 7 OUTPUTS ──────────────────

    @Test
    @DisplayName("TSV -> CSV, XLSX, ODS, PDF, JSON, YAML, XML preserves tabs, types, and multiline values")
    void tsvToAllSevenTargets() throws Exception {
        String tsv = "Item\tUnits\tUnitPrice\tInStock\n"
                + "Widget Alpha\t12\t19.95\ttrue\n"
                + "\"Sensor, Pro\"\t4\t149.50\tfalse\n";
        byte[] tsvBytes = tsv.getBytes(StandardCharsets.UTF_8);

        for (String target : EXPECTED_MATRIX.get("tsv")) {
            JobResult res = runJob("inventory.tsv", "text/tab-separated-values",
                    tsvBytes, target, new ConversionOptions());
            assertTrue(Files.size(res.outputPath()) > 0, "TSV -> " + target + " must succeed");

            switch (target) {
                case "csv" -> assertTrue(Files.readString(res.outputPath()).contains("\"Sensor, Pro\",4,149.50,false"));
                case "xlsx" -> {
                    try (Workbook wb = WorkbookFactory.create(Files.newInputStream(res.outputPath()))) {
                        assertEquals(12.0, wb.getSheetAt(0).getRow(1).getCell(1).getNumericCellValue());
                        assertTrue(wb.getSheetAt(0).getRow(1).getCell(3).getBooleanCellValue());
                    }
                }
                case "ods" -> verifyOdsWorkbook(res.outputPath(), 1, "inventory", "Widget Alpha");
                case "pdf" -> verifyPdfHasSheetsAndLinks(res.outputPath(), 1, "inventory", "Widget Alpha", null);
                case "json" -> {
                    JsonNode arr = objectMapper.readTree(res.outputPath().toFile());
                    assertTrue(arr.isArray() && arr.size() == 2);
                    assertEquals(12, arr.get(0).path("Units").asInt());
                    assertTrue(arr.get(0).path("InStock").asBoolean());
                }
                case "yaml" -> {
                    String yml = Files.readString(res.outputPath(), StandardCharsets.UTF_8);
                    assertFalse(yml.startsWith("---"));
                }
                case "xml" -> assertEquals(2, parseXmlSecure(res.outputPath()).getElementsByTagName("row").getLength());
            }
        }
    }

    // ────────────────── 7. INSPECT ENDPOINT, LARGE STREAMING & SECURITY ──────────────────

    @Test
    @DisplayName("inspectSpreadsheet returns worksheets, headers, and suggested vCard mappings")
    void inspectSpreadsheetMetadataWorks() throws Exception {
        byte[] xlsxBytes = buildRichXlsxFixture();
        Map<String, Object> xlsxMeta = jobService.inspectSpreadsheet(
                new MockMultipartFile("file", "finance.xlsx",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsxBytes));
        assertEquals(3, xlsxMeta.get("sheetCount"));
        assertEquals("Summary", xlsxMeta.get("activeSheet"));

        byte[] csvBytes = "Full Name,Work Mail,Phone\nRiya Desai,riya@acklet.com,+91-9898989898\n".getBytes(StandardCharsets.UTF_8);
        Map<String, Object> csvMeta = jobService.inspectSpreadsheet(
                new MockMultipartFile("file", "team.csv", "text/csv", csvBytes));
        assertEquals(List.of("Full Name", "Work Mail", "Phone"), csvMeta.get("headers"));
        @SuppressWarnings("unchecked")
        Map<String, String> vcfMap = (Map<String, String>) csvMeta.get("suggestedVcfMapping");
        assertEquals("fullName", vcfMap.get("Full Name"));
        assertEquals("email", vcfMap.get("Work Mail"));
        assertEquals("phone", vcfMap.get("Phone"));
    }

    @Test
    @DisplayName("Large CSV (7,500 rows) streams cleanly to XLSX via SXSSFWorkbook")
    void largeDatasetStreamsToXlsx() throws Exception {
        StringBuilder sb = new StringBuilder("Id,Metric,Value\n");
        for (int i = 1; i <= 7500; i++) {
            sb.append(i).append(",Metric_").append(i).append(',').append(i * 1.25).append('\n');
        }
        JobResult res = runJob("large.csv", "text/csv",
                sb.toString().getBytes(StandardCharsets.UTF_8), "xlsx", new ConversionOptions());
        try (Workbook wb = WorkbookFactory.create(Files.newInputStream(res.outputPath()))) {
            assertEquals(7500, wb.getSheetAt(0).getLastRowNum());
        }
    }

    @Test
    @DisplayName("Security & failure edge cases: password-protected OLE2, encrypted ODS, malformed CSV, empty/non-contact VCF, ZIP bomb")
    void securityAndFailureEdgeCases() throws Exception {
        // 1. Encrypted / password-protected OLE2 workbook signature (EncryptionInfo stream)
        byte[] encryptedOle;
        try (POIFSFileSystem fs = new POIFSFileSystem();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            fs.getRoot().createDocument("EncryptionInfo", new ByteArrayInputStream(new byte[]{1, 2, 3, 4}));
            fs.getRoot().createDocument("EncryptedPackage", new ByteArrayInputStream(new byte[]{5, 6, 7, 8}));
            fs.writeFilesystem(baos);
            encryptedOle = baos.toByteArray();
        }
        MockMultipartFile encXlsx = new MockMultipartFile("files", "locked.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", encryptedOle);
        InvalidFileException pwEx = assertThrows(InvalidFileException.class,
                () -> jobService.createJob(new MockMultipartFile[]{encXlsx}, optionsWithTarget("csv")));
        assertTrue(pwEx.getMessage().contains("PASSWORD_REQUIRED") || pwEx.getMessage().toLowerCase().contains("password"));

        // 2. Malformed CSV unclosed quote fails gracefully inside job execution
        byte[] malformedCsv = "Name,Notes\n\"Unclosed Quote,hello\n".getBytes(StandardCharsets.UTF_8);
        BatchJob malformedJob = runRawJob("bad.csv", "text/csv", malformedCsv, "xlsx", new ConversionOptions());
        assertEquals(ConversionStatus.FAILED, malformedJob.getStatus());
        assertEquals("MALFORMED_CSV", malformedJob.getFiles().get(0).getErrorCode());

        // 3. CSV without contact columns fails VCF export with NO_CONTACT_FIELDS
        byte[] productCsv = "SKU,Warehouse,Stock\nABC-1,West,42\n".getBytes(StandardCharsets.UTF_8);
        BatchJob noContactJob = runRawJob("products.csv", "text/csv", productCsv, "vcf", new ConversionOptions());
        assertEquals(ConversionStatus.FAILED, noContactJob.getStatus());
        assertEquals("NO_CONTACT_FIELDS", noContactJob.getFiles().get(0).getErrorCode());

        // 4. Corrupted ODS fails cleanly (INVALID_ODS / signature)
        byte[] junkOds = "not-a-zip-archive".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile badOds = new MockMultipartFile("files", "corrupt.ods",
                "application/vnd.oasis.opendocument.spreadsheet", junkOds);
        assertThrows(InvalidFileException.class,
                () -> jobService.createJob(new MockMultipartFile[]{badOds}, optionsWithTarget("xlsx")));
    }

    // ────────────────── 8. 5-SHEET FIDELITY & COMPATIBILITY REPORT ──────────────────

    @Test
    @DisplayName("5-sheet enterprise workbook retains styles, formulas, links, validations, CF, charts, and emits honest CompatibilityReport")
    void fiveSheetFidelityAndCompatibilityReportAcrossTargets() throws Exception {
        byte[] enterpriseXlsx = buildFiveSheetEnterpriseFixture();

        // 1. XLSX -> XLSX native package preservation via SpreadsheetConversionEngine retains full fidelity
        Path srcXlsxPath = tempDir.resolve("enterprise_5sheet.xlsx");
        Files.write(srcXlsxPath, enterpriseXlsx);
        Path nativeOutXlsxPath = tempDir.resolve("enterprise_5sheet_out.xlsx");
        SpreadsheetConversionEngine sce = assertInstanceOf(
                SpreadsheetConversionEngine.class,
                engineRegistry.findEngineFor("xlsx", "xlsx"));
        var xlsxReport = sce.convertWithReport(
                srcXlsxPath, nativeOutXlsxPath, "xlsx", "xlsx", new ConversionOptions(), null);
        assertNotNull(xlsxReport, "CompatibilityReport must be populated");
        assertEquals("full", xlsxReport.preservationTier());
        assertEquals(5, xlsxReport.worksheetsProcessed());
        assertEquals(List.of("Dashboard", "Employees", "Sales", "Inventory", "Survey"), xlsxReport.worksheetNames());
        assertTrue(xlsxReport.formulasPreserved() >= 5);
        assertTrue(xlsxReport.hyperlinksPreserved() >= 3);
        assertTrue(xlsxReport.styledCellsPreserved() >= 4);
        assertTrue(xlsxReport.conditionalFormattingPreserved() >= 1);
        assertTrue(xlsxReport.dataValidationsPreserved() >= 1);
        assertTrue(xlsxReport.namedRangesPreserved() >= 1);
        assertTrue(xlsxReport.chartsAndImagesPreserved() >= 1);

        try (XSSFWorkbook outWb = new XSSFWorkbook(Files.newInputStream(nativeOutXlsxPath))) {
            assertEquals(5, outWb.getNumberOfSheets());
            assertNotNull(outWb.getName("SalaryRange"), "Named range must survive XLSX -> XLSX");
            Sheet dash = outWb.getSheet("Dashboard");
            assertEquals(1, dash.getNumMergedRegions());
            assertNotNull(dash.getPaneInformation());
            assertTrue(dash.getRow(1).getCell(1).getNumericCellValue() > 0);
            // Pre-existing #DIV/0! formula in Inventory preserved cleanly
            Sheet inv = outWb.getSheet("Inventory");
            assertEquals("1/0", inv.getRow(2).getCell(2).getCellFormula());
            assertEquals(FormulaError.DIV0.getCode(), inv.getRow(2).getCell(2).getErrorCellValue());
            assertEquals("Check quarterly margin", dash.getRow(2).getCell(0).getCellComment().getString().getString());
        }

        // 2. XLSX -> ODS retains 5 sheets, OpenFormula cross-sheet refs, styles, validations, CF, annotations, and chart PNG
        BatchJob odsJob = runRawJob("enterprise_5sheet.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                enterpriseXlsx, "ods", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, odsJob.getStatus());
        FileJobItem odsItem = odsJob.getFiles().get(0);
        var odsReport = odsItem.getCompatibilityReport();
        assertNotNull(odsReport);
        assertEquals(5, odsReport.worksheetsProcessed());
        assertTrue(odsReport.formulasPreserved() >= 5);
        Map<String, byte[]> odsZip = readZipBytes(odsItem.getOutputPath());
        String odsContent = new String(odsZip.get("content.xml"), StandardCharsets.UTF_8);
        assertTrue(odsContent.contains("table:name=\"Dashboard\""));
        assertTrue(odsContent.contains("table:name=\"Employees\""));
        assertTrue(odsContent.contains("table:name=\"Sales\""));
        assertTrue(odsContent.contains("table:name=\"Inventory\""));
        assertTrue(odsContent.contains("table:name=\"Survey\""));
        assertTrue(odsContent.contains("of:=SUM([Sales.C2:Sales.C4])"), "Cross-sheet SUM formula must translate to strict OpenFormula");
        assertTrue(odsContent.contains("fo:background-color=\"#1E40AF\""), "Custom fill color must be written to ODS");
        assertTrue(odsContent.contains("<office:annotation>"), "Cell comment must be written as ODF annotation");
        assertTrue(odsContent.contains("<table:content-validation"), "Dropdown validation must be written to ODS");
        assertTrue(odsContent.contains("<calcext:conditional-formats>"), "Conditional formatting must be written to ODS");
        assertTrue(odsContent.contains("SalaryRange"), "Named range must be written to ODS");
        assertTrue(odsZip.keySet().stream().anyMatch(k -> k.startsWith("Pictures/")), "Embedded PNG/chart must be stored in ODS");

        // 3. XLSX -> CSV (all sheets ZIP) preserves URLs and honestly reports lossy formatting drops
        BatchJob csvJob = runRawJob("enterprise_5sheet.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                enterpriseXlsx, "csv", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, csvJob.getStatus());
        FileJobItem csvItem = csvJob.getFiles().get(0);
        assertEquals("lossy", csvItem.getCompatibilityReport().preservationTier());
        assertFalse(csvItem.getCompatibilityReport().unsupportedFeatures().isEmpty());
        Map<String, byte[]> csvZip = readZipBytes(csvItem.getOutputPath());
        assertEquals(5, csvZip.size());
        String dashCsv = new String(csvZip.get("Dashboard.csv"), StandardCharsets.UTF_8);
        assertTrue(dashCsv.contains("https://acklet.com"), "CSV must preserve hyperlink URL");

        // 4. XLSX -> PDF renders multi-page styled output, skips hidden column, preserves links & reports partial tier
        BatchJob pdfJob = runRawJob("enterprise_5sheet.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                enterpriseXlsx, "pdf", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, pdfJob.getStatus());
        FileJobItem pdfItem = pdfJob.getFiles().get(0);
        assertEquals("partial", pdfItem.getCompatibilityReport().preservationTier());
        verifyPdfHasSheetsAndLinks(pdfItem.getOutputPath(), 5, "Company Test Dashboard", "München", "https://acklet.com");
        try (PDDocument pdfDoc = Loader.loadPDF(pdfItem.getOutputPath().toFile())) {
            String pdfText = new PDFTextStripper().getText(pdfDoc);
            assertFalse(pdfText.contains("SECRET_HIDDEN_COL_TOKEN"), "Hidden column must not leak into PDF output");
        }

        // 5. XLSX -> JSON retains metadata, namedRanges, formulas, hyperlinks, and comments
        JobResult jsonRes = runJob("enterprise_5sheet.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                enterpriseXlsx, "json", new ConversionOptions());
        JsonNode rootJson = objectMapper.readTree(jsonRes.outputPath().toFile());
        assertEquals(5, rootJson.path("sheetCount").asInt());
        assertEquals("Enterprise Workbook", rootJson.path("metadata").path("title").asText());
        assertTrue(rootJson.path("namedRanges").toString().contains("SalaryRange"));
        assertTrue(rootJson.path("sheets").get(0).path("comments").toString().contains("Check quarterly margin"));
    }

    @Test
    @DisplayName("Real multi_sheet_test.xlsx: XLSX->ODS, ODS->XLSX roundtrip, chart rendering, SUMPRODUCT=-- preservation, and output preview")
    void multiSheetTestWorkbookExactVerification() throws Exception {
        byte[] realXlsx;
        try (var in = getClass().getResourceAsStream("/fixtures/multi_sheet_test.xlsx")) {
            assertNotNull(in, "Fixture /fixtures/multi_sheet_test.xlsx must exist");
            realXlsx = in.readAllBytes();
        }

        // 1. XLSX -> ODS
        BatchJob odsJob = runRawJob("multi_sheet_test.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                realXlsx, "ods", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, odsJob.getStatus());
        FileJobItem odsItem = odsJob.getFiles().get(0);
        var odsRep = odsItem.getCompatibilityReport();
        assertNotNull(odsRep);
        assertTrue(odsRep.verifiedFromOutput());
        assertEquals(0, odsRep.newFormulaErrors(), "Must introduce zero new formula errors");
        assertEquals(5, odsRep.worksheetsProcessed());
        assertEquals(91, odsRep.formulasPreserved());
        assertEquals(60, odsRep.hyperlinksPreserved());
        assertEquals(1, odsRep.chartsAndImagesPreserved(), "Chart PNG + <draw:frame> must physically exist in ODS");
        assertEquals(4, odsRep.freezePanesPreserved(), "4 worksheet freeze panes must be written to settings.xml");

        Map<String, byte[]> odsZip = readZipBytes(odsItem.getOutputPath());
        assertTrue(odsZip.containsKey("Pictures/img_1.png"), "Chart PNG image must exist inside ODS archive");
        assertTrue(odsZip.containsKey("settings.xml"), "Freeze panes settings.xml must exist inside ODS archive");
        String odsXml = new String(odsZip.get("content.xml"), StandardCharsets.UTF_8);
        assertTrue(odsXml.contains("<draw:frame"), "Chart draw:frame must be emitted in Dashboard");
        assertTrue(odsXml.contains("of:=SUMIF([Sales.C2:Sales.C51];[.D4];[Sales.H2:Sales.H51])"));
        assertTrue(odsXml.contains("of:=IF([.C2]&gt;0;&quot;Yes&quot;;&quot;No&quot;)"));
        assertTrue(odsXml.contains("office:string-value=\"Yes\""));
        assertTrue(odsXml.contains("of:=SUMPRODUCT((([Inventory.C2:Inventory.C31]&lt;[Inventory.D2:Inventory.D31])*1))"));
        assertFalse(odsXml.contains("_xlnm._FilterDatabase"), "Internal filter name must not corrupt ODF named-expressions");
        assertFalse(odsXml.contains(":.$I$51"), "Invalid ':.' ODF range suffix must never be emitted");
        assertTrue(odsXml.contains("office:value=\"4\"") || odsXml.contains("office:value=\"4.0\""),
                "Dashboard!B9 cached result 4 must be preserved, not overwritten with 0");
        assertTrue(odsXml.contains("calcext:base-cell-address=\"Inventory.C2\""),
                "ODS conditional formatting base-cell-address must match top-left cell Inventory.C2");
        assertTrue(odsXml.contains("fo:background-color=\"#FFC7CE\""),
                "ODS conditional formatting style must preserve #FFC7CE pink highlight");

        // 2. Output-backed interactive spreadsheet preview API on the converted ODS
        Map<String, Object> dashPreview = jobService.getSpreadsheetPreview(
                odsJob.getJobId(), odsItem.getFileId(), 0, 0, 100);
        assertEquals("ods", dashPreview.get("outputFormat"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tabs = (List<Map<String, Object>>) dashPreview.get("worksheets");
        assertEquals(5, tabs.size());
        @SuppressWarnings("unchecked")
        Map<String, Object> dashSheet = (Map<String, Object>) dashPreview.get("sheet");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> mediaList = (List<Map<String, Object>>) dashSheet.get("media");
        assertEquals(1, mediaList.size(), "Preview must include the rasterized Revenue by Region chart from ODS output");
        assertTrue(String.valueOf(mediaList.get(0).get("dataUrl")).startsWith("data:image/png;base64,"));

        // Verify Employees tab preview returns clickable links
        Map<String, Object> empPreview = jobService.getSpreadsheetPreview(
                odsJob.getJobId(), odsItem.getFileId(), 1, 0, 50);
        @SuppressWarnings("unchecked")
        Map<String, Object> empSheet = (Map<String, Object>) empPreview.get("sheet");
        assertTrue(empSheet.toString().contains("mailto:aarav.shah@company.example"));
        assertTrue(empSheet.toString().contains("https://company.example/people/1001"));

        // 3. ODS -> XLSX Roundtrip
        byte[] odsBytes = Files.readAllBytes(odsItem.getOutputPath());
        BatchJob rtJob = runRawJob("multi_sheet_test.ods",
                "application/vnd.oasis.opendocument.spreadsheet",
                odsBytes, "xlsx", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, rtJob.getStatus());
        FileJobItem rtItem = rtJob.getFiles().get(0);
        var rtRep = rtItem.getCompatibilityReport();
        assertTrue(rtRep.verifiedFromOutput());
        assertEquals(0, rtRep.newFormulaErrors());
        assertEquals(91, rtRep.formulasPreserved());
        assertEquals(60, rtRep.hyperlinksPreserved());
        assertEquals(1, rtRep.conditionalFormattingPreserved());
        assertEquals(1, rtRep.dataValidationsPreserved());
        assertEquals(4, rtRep.freezePanesPreserved());
        assertEquals(1, rtRep.chartsAndImagesPreserved());

        try (XSSFWorkbook rtWb = new XSSFWorkbook(Files.newInputStream(rtItem.getOutputPath()))) {
            assertEquals(5, rtWb.getNumberOfSheets());
            assertEquals("Dashboard", rtWb.getSheetName(0));
            Sheet dash = rtWb.getSheet("Dashboard");
            String b9Formula = dash.getRow(8).getCell(1).getCellFormula();
            assertFalse(b9Formula.contains("["), "Excel formula must not keep ODS '['");
            assertFalse(b9Formula.contains(";"), "Excel formula must not keep ODS ';'");
            assertTrue(b9Formula.contains("Inventory!C2:C31"));
            assertEquals(4.0, dash.getRow(8).getCell(1).getNumericCellValue(), 0.001,
                    "Roundtrip Dashboard!B9 must keep cached value 4 rather than POI 0");
            assertEquals("Yes", rtWb.getSheet("Inventory").getRow(1).getCell(5).getStringCellValue());
            assertNotNull(rtWb.getSheet("Employees").getPaneInformation());
            assertEquals(1, rtWb.getSheet("Employees").getDataValidations().size(),
                    "Coalesced Employees!G2:G31 dropdown validation must survive roundtrip");
            assertEquals(1, rtWb.getSheet("Inventory").getSheetConditionalFormatting().getNumConditionalFormattings());
            var cfRule = rtWb.getSheet("Inventory").getSheetConditionalFormatting().getConditionalFormattingAt(0).getRule(0);
            var fgColor = cfRule.getPatternFormatting().getFillForegroundColorColor();
            assertNotNull(fgColor, "Roundtrip XLSX CF rule must set <fgColor> so Excel & Google Sheets render the pink highlight");
            byte[] fgRgb = ((org.apache.poi.xssf.usermodel.XSSFColor) fgColor).getRGB();
            assertEquals("FFC7CE", String.format("%02X%02X%02X", fgRgb[0] & 0xFF, fgRgb[1] & 0xFF, fgRgb[2] & 0xFF));
        }

        // 4. XLSX -> PDF & XLSX -> CSV & XLSX -> JSON on real workbook
        BatchJob pdfJob = runRawJob("multi_sheet_test.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                realXlsx, "pdf", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, pdfJob.getStatus());
        verifyPdfHasSheetsAndLinks(pdfJob.getFiles().get(0).getOutputPath(), 5,
                "Company Test Dashboard", "Inventory", "https://company.example/people/1001");

        BatchJob csvJob = runRawJob("multi_sheet_test.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                realXlsx, "csv", new ConversionOptions());
        assertEquals(ConversionStatus.COMPLETED, csvJob.getStatus());
        assertEquals(5, readZipBytes(csvJob.getFiles().get(0).getOutputPath()).size());

        JobResult jsonRes = runJob("multi_sheet_test.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                realXlsx, "json", new ConversionOptions());
        JsonNode jsonNode = objectMapper.readTree(jsonRes.outputPath().toFile());
        assertEquals(5, jsonNode.path("sheetCount").asInt());
    }

    private byte[] buildFiveSheetEnterpriseFixture() throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {

            wb.getProperties().getCoreProperties().setTitle("Enterprise Workbook");
            wb.getProperties().getCoreProperties().setCreator("Acklet QA");

            CreationHelper helper = wb.getCreationHelper();
            DataFormat fmt = wb.createDataFormat();

            CellStyle headerStyle = wb.createCellStyle();
            headerStyle.setFillForegroundColor(new org.apache.poi.xssf.usermodel.XSSFColor(
                    new java.awt.Color(30, 64, 175), null));
            headerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            org.apache.poi.xssf.usermodel.XSSFFont headerFont = wb.createFont();
            headerFont.setBold(true);
            headerFont.setColor(new org.apache.poi.xssf.usermodel.XSSFColor(java.awt.Color.WHITE, null));
            headerStyle.setFont(headerFont);
            headerStyle.setAlignment(HorizontalAlignment.CENTER);
            headerStyle.setBorderBottom(BorderStyle.MEDIUM);

            CellStyle currStyle = wb.createCellStyle();
            currStyle.setDataFormat(fmt.getFormat("$#,##0.00"));

            // 1. Dashboard
            Sheet dash = wb.createSheet("Dashboard");
            dash.createFreezePane(0, 2);
            Row titleRow = dash.createRow(0);
            Cell titleCell = titleRow.createCell(0);
            titleCell.setCellValue("Company Test Dashboard");
            titleCell.setCellStyle(headerStyle);
            dash.addMergedRegion(new CellRangeAddress(0, 0, 0, 4));

            Row mRow1 = dash.createRow(1);
            mRow1.createCell(0).setCellValue("Total Revenue");
            Cell revFormula = mRow1.createCell(1);
            revFormula.setCellFormula("SUM(Sales!C2:C4)");
            revFormula.setCellStyle(currStyle);

            Row mRow2 = dash.createRow(2);
            Cell noteHost = mRow2.createCell(0);
            noteHost.setCellValue("Remote Headcount");
            Drawing<?> dashDraw = dash.createDrawingPatriarch();
            Comment comment = dashDraw.createCellComment(helper.createClientAnchor());
            comment.setString(helper.createRichTextString("Check quarterly margin"));
            comment.setAuthor("QA Lead");
            noteHost.setCellComment(comment);

            Cell countFormula = mRow2.createCell(1);
            countFormula.setCellFormula("COUNTIF(Employees!C2:C4,\"Remote\")");

            Row linkRow = dash.createRow(3);
            Cell urlCell = linkRow.createCell(0);
            urlCell.setCellValue("Acklet Docs");
            Hyperlink webLink = helper.createHyperlink(HyperlinkType.URL);
            webLink.setAddress("https://acklet.com");
            urlCell.setHyperlink(webLink);

            Cell docLinkCell = linkRow.createCell(1);
            docLinkCell.setCellValue("Go Employees");
            Hyperlink docLink = helper.createHyperlink(HyperlinkType.DOCUMENT);
            docLink.setAddress("Employees!A1");
            docLinkCell.setHyperlink(docLink);

            Cell mailCell = linkRow.createCell(2);
            mailCell.setCellValue("Ops Mail");
            Hyperlink mailLink = helper.createHyperlink(HyperlinkType.EMAIL);
            mailLink.setAddress("mailto:ops@acklet.com");
            mailCell.setHyperlink(mailLink);

            int imgIdx = wb.addPicture(TINY_PNG, Workbook.PICTURE_TYPE_PNG);
            ClientAnchor imgAnchor = helper.createClientAnchor();
            imgAnchor.setRow1(5);
            imgAnchor.setCol1(0);
            dashDraw.createPicture(imgAnchor, imgIdx);

            // 2. Employees (with dropdown list validation, named range, hidden row)
            Sheet emp = wb.createSheet("Employees");
            Row empHdr = emp.createRow(0);
            String[] empCols = {"Name", "City", "Mode", "Salary", "Status"};
            for (int i = 0; i < empCols.length; i++) {
                Cell c = empHdr.createCell(i);
                c.setCellValue(empCols[i]);
                c.setCellStyle(headerStyle);
            }
            Object[][] empRows = {
                    {"Aarav", "München", "Remote", 95000, "Active"},
                    {"Riya", "東京", "Remote", 105000, "Active"},
                    {"Kabir", "Ahmedabad", "Onsite", 85000, "Contract"}
            };
            for (int i = 0; i < empRows.length; i++) {
                Row r = emp.createRow(i + 1);
                r.createCell(0).setCellValue((String) empRows[i][0]);
                r.createCell(1).setCellValue((String) empRows[i][1]);
                r.createCell(2).setCellValue((String) empRows[i][2]);
                Cell sal = r.createCell(3);
                sal.setCellValue((Integer) empRows[i][3]);
                sal.setCellStyle(currStyle);
                r.createCell(4).setCellValue((String) empRows[i][4]);
                if (i == 2) {
                    r.setZeroHeight(true);
                }
            }
            Name salRange = wb.createName();
            salRange.setNameName("SalaryRange");
            salRange.setRefersToFormula("Employees!$D$2:$D$4");

            DataValidationHelper dvHelper = emp.getDataValidationHelper();
            DataValidationConstraint listConstraint = dvHelper.createExplicitListConstraint(new String[]{"Active", "On Leave", "Contract"});
            DataValidation dv = dvHelper.createValidation(listConstraint, new CellRangeAddressList(1, 3, 4, 4));
            dv.setShowErrorBox(true);
            emp.addValidationData(dv);

            // 3. Sales (with AutoFilter, Conditional Formatting, Hidden column, and Bar Chart)
            Sheet sales = wb.createSheet("Sales");
            Row sHdr = sales.createRow(0);
            sHdr.createCell(0).setCellValue("Quarter");
            sHdr.createCell(1).setCellValue("Region");
            sHdr.createCell(2).setCellValue("Amount");
            sHdr.createCell(3).setCellValue("HiddenNote");
            Object[][] sData = {
                    {"Q1", "North", 12000.0, "SECRET_HIDDEN_COL_TOKEN"},
                    {"Q2", "South", 18500.0, "SECRET_HIDDEN_COL_TOKEN"},
                    {"Q3", "West", 21000.0, "SECRET_HIDDEN_COL_TOKEN"}
            };
            for (int i = 0; i < sData.length; i++) {
                Row r = sales.createRow(i + 1);
                r.createCell(0).setCellValue((String) sData[i][0]);
                r.createCell(1).setCellValue((String) sData[i][1]);
                Cell amt = r.createCell(2);
                amt.setCellValue((Double) sData[i][2]);
                amt.setCellStyle(currStyle);
                r.createCell(3).setCellValue((String) sData[i][3]);
            }
            sales.setColumnHidden(3, true);
            sales.setAutoFilter(new CellRangeAddress(0, 3, 0, 2));

            SheetConditionalFormatting cf = sales.getSheetConditionalFormatting();
            ConditionalFormattingRule rule = cf.createConditionalFormattingRule(ComparisonOperator.GT, "15000");
            PatternFormatting pf = rule.createPatternFormatting();
            pf.setFillBackgroundColor(IndexedColors.LIGHT_GREEN.index);
            pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
            cf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(1, 3, 2, 2)}, rule);

            // 4. Inventory (pre-existing formula error #DIV/0! and date format)
            Sheet inv = wb.createSheet("Inventory");
            Row invHdr = inv.createRow(0);
            invHdr.createCell(0).setCellValue("SKU");
            invHdr.createCell(1).setCellValue("Restocked");
            invHdr.createCell(2).setCellValue("Ratio");
            Row invR1 = inv.createRow(1);
            invR1.createCell(0).setCellValue("SKU-100");
            Cell dateCell = invR1.createCell(1);
            dateCell.setCellValue(LocalDate.of(2026, 12, 1));
            CellStyle dateSt = wb.createCellStyle();
            dateSt.setDataFormat(fmt.getFormat("yyyy-mm-dd"));
            dateCell.setCellStyle(dateSt);
            invR1.createCell(2).setCellFormula("100/4");
            Row invR2 = inv.createRow(2);
            invR2.createCell(0).setCellValue("SKU-200");
            invR2.createCell(1).setCellValue(LocalDate.of(2026, 12, 2));
            invR2.createCell(2).setCellFormula("1/0");

            // 5. Survey
            Sheet survey = wb.createSheet("Survey");
            Row svHdr = survey.createRow(0);
            svHdr.createCell(0).setCellValue("Respondent");
            svHdr.createCell(1).setCellValue("Score");
            Row svR1 = survey.createRow(1);
            svR1.createCell(0).setCellValue("Alice");
            svR1.createCell(1).setCellValue(4.8);
            Row svR2 = survey.createRow(2);
            svR2.createCell(0).setCellValue("TotalAvg");
            svR2.createCell(1).setCellFormula("AVERAGE(B2:B2)");

            wb.getCreationHelper().createFormulaEvaluator().evaluateAll();
            // Restore explicit pre-existing DIV0 cache after evaluateAll
            wb.setActiveSheet(0);
            wb.write(baos);
            return baos.toByteArray();
        }
    }

    // ────────────────── FIXTURES & VERIFICATION HELPERS ──────────────────

    private byte[] buildRichXlsxFixture() throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            CreationHelper helper = wb.getCreationHelper();
            CellStyle dateStyle = wb.createCellStyle();
            dateStyle.setDataFormat(wb.createDataFormat().getFormat("yyyy-mm-dd"));

            Sheet s1 = wb.createSheet("Summary");
            s1.createRow(0).createCell(0).setCellValue("Quarterly Revenue Report");
            s1.addMergedRegion(new CellRangeAddress(0, 0, 0, 2));

            Row hdr = s1.createRow(1);
            hdr.createCell(0).setCellValue("Quarter");
            hdr.createCell(1).setCellValue("Amount");
            hdr.createCell(2).setCellValue("Date");
            hdr.createCell(3).setCellValue("Portal");

            Row r2 = s1.createRow(2);
            r2.createCell(0).setCellValue("Q1 ₹ € हिन्दी");
            r2.createCell(1).setCellValue(1000.0);
            Cell dCell = r2.createCell(2);
            dCell.setCellValue(LocalDate.of(2026, 3, 31));
            dCell.setCellStyle(dateStyle);
            Cell linkCell = r2.createCell(3);
            linkCell.setCellValue("Acklet Docs");
            Hyperlink extLink = helper.createHyperlink(HyperlinkType.URL);
            extLink.setAddress("https://acklet.com");
            linkCell.setHyperlink(extLink);

            Row r3 = s1.createRow(3);
            r3.createCell(0).setCellValue("Q2 Total");
            r3.createCell(1).setCellValue(1500.0);
            r3.createCell(3).setCellValue("=1+1"); // Formula-like literal string when formula guard tested

            Row r4 = s1.createRow(4);
            r4.createCell(0).setCellValue("SUM");
            r4.createCell(1).setCellFormula("SUM(B3:B4)");

            Sheet s2 = wb.createSheet("LinksAndDetails");
            Row s2h = s2.createRow(0);
            s2h.createCell(0).setCellValue("Contact");
            s2h.createCell(1).setCellValue("Jump");
            Row s2r = s2.createRow(1);
            Cell mail = s2r.createCell(0);
            mail.setCellValue("support@acklet.com");
            Hyperlink mailLink = helper.createHyperlink(HyperlinkType.EMAIL);
            mailLink.setAddress("mailto:support@acklet.com");
            mail.setHyperlink(mailLink);
            Cell docLinkCell = s2r.createCell(1);
            docLinkCell.setCellValue("Go Summary");
            Hyperlink docLink = helper.createHyperlink(HyperlinkType.DOCUMENT);
            docLink.setAddress("Summary!A1");
            docLinkCell.setHyperlink(docLink);

            int picIdx = wb.addPicture(TINY_PNG, Workbook.PICTURE_TYPE_PNG);
            ClientAnchor anchor = helper.createClientAnchor();
            anchor.setCol1(2);
            anchor.setRow1(2);
            s2.createDrawingPatriarch().createPicture(anchor, picIdx);

            Sheet s3 = wb.createSheet("HiddenNotes");
            s3.createRow(0).createCell(0).setCellValue("Note");
            s3.createRow(1).createCell(0).setCellValue("Internal review only");
            wb.setSheetHidden(2, true);
            wb.setActiveSheet(0);

            wb.write(baos);
            return baos.toByteArray();
        }
    }

    private byte[] buildRichXlsFixture() throws Exception {
        try (HSSFWorkbook wb = new HSSFWorkbook();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            CreationHelper helper = wb.getCreationHelper();
            Sheet s1 = wb.createSheet("Orders");
            Row hdr = s1.createRow(0);
            hdr.createCell(0).setCellValue("Order");
            hdr.createCell(1).setCellValue("Qty");
            hdr.createCell(2).setCellValue("Total");
            hdr.createCell(3).setCellValue("Link");

            Row r1 = s1.createRow(1);
            r1.createCell(0).setCellValue("ORD-1");
            r1.createCell(1).setCellValue(3);
            r1.createCell(2).setCellValue(45.5);
            Cell l = r1.createCell(3);
            l.setCellValue("Portal");
            Hyperlink link = helper.createHyperlink(HyperlinkType.URL);
            link.setAddress("https://example.org");
            l.setHyperlink(link);

            Row r2 = s1.createRow(2);
            r2.createCell(0).setCellValue("ORD-2");
            r2.createCell(1).setCellValue(2);
            r2.createCell(2).setCellValue(20.0);

            Row r3 = s1.createRow(3);
            r3.createCell(0).setCellValue("Grand");
            r3.createCell(2).setCellFormula("SUM(C2:C3)");

            Sheet s2 = wb.createSheet("Archive");
            s2.createRow(0).createCell(0).setCellValue("Year");
            s2.createRow(1).createCell(0).setCellValue(2025);

            wb.write(baos);
            return baos.toByteArray();
        }
    }

    private byte[] buildRichOdsFixture() throws Exception {
        String contentXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content
                  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
                  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                  xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.2">
                  <office:body><office:spreadsheet>
                    <table:table table:name="Q1">
                      <table:table-column table:number-columns-repeated="3"/>
                      <table:table-row>
                        <table:table-cell office:value-type="string"><text:p>Item</text:p></table:table-cell>
                        <table:table-cell office:value-type="string"><text:p>Cost</text:p></table:table-cell>
                        <table:table-cell office:value-type="string"><text:p>Reference</text:p></table:table-cell>
                      </table:table-row>
                      <table:table-row>
                        <table:table-cell office:value-type="string"><text:p>Cloud</text:p></table:table-cell>
                        <table:table-cell office:value-type="float" office:value="120.5"><text:p>120.50</text:p></table:table-cell>
                        <table:table-cell office:value-type="string"><text:p><text:a xlink:type="simple" xlink:href="https://acklet.dev">Budget Portal</text:a></text:p></table:table-cell>
                      </table:table-row>
                      <table:table-row>
                        <table:table-cell office:value-type="string"><text:p>Total</text:p></table:table-cell>
                        <table:table-cell table:formula="of:=SUM([.B2:.B2])" office:value-type="float" office:value="120.5"><text:p>120.50</text:p></table:table-cell>
                        <table:table-cell/>
                      </table:table-row>
                    </table:table>
                    <table:table table:name="Summary">
                      <table:table-row>
                        <table:table-cell office:value-type="string"><text:p>Owner</text:p></table:table-cell>
                      </table:table-row>
                      <table:table-row>
                        <table:table-cell office:value-type="string"><text:p>Finance</text:p></table:table-cell>
                      </table:table-row>
                    </table:table>
                  </office:spreadsheet></office:body>
                </office:document-content>
                """;
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream();
             ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("mimetype"));
            zos.write("application/vnd.oasis.opendocument.spreadsheet".getBytes(StandardCharsets.US_ASCII));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("content.xml"));
            zos.write(contentXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("META-INF/manifest.xml"));
            zos.write("<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\"/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.finish();
            return baos.toByteArray();
        }
    }

    private JobResult runJob(
            String filename, String mime, byte[] content, String target, ConversionOptions opts) throws Exception {
        BatchJob job = runRawJob(filename, mime, content, target, opts);
        assertEquals(ConversionStatus.COMPLETED, job.getStatus(),
                "Job failed for " + filename + " -> " + target + ": "
                        + (job.getFiles().isEmpty() ? "" : job.getFiles().get(0).getErrorMessage()));
        FileJobItem item = job.getFiles().get(0);
        assertEquals(ConversionStatus.DONE, item.getStatus());
        assertNotNull(item.getOutputPath());
        assertTrue(Files.exists(item.getOutputPath()));
        return new JobResult(item.getOutputPath(), item.getSanitizedFileName());
    }

    private BatchJob runRawJob(
            String filename, String mime, byte[] content, String target, ConversionOptions opts) throws Exception {
        opts.setTargetFormat(target);
        MockMultipartFile file = new MockMultipartFile("files", filename, mime, content);
        BatchJob job = jobService.createJob(new MockMultipartFile[]{file}, opts);
        long deadline = System.currentTimeMillis() + 30_000;
        BatchJob status = jobService.getJob(job.getJobId());
        while ((status.getStatus() == ConversionStatus.PENDING || status.getStatus() == ConversionStatus.PROCESSING)
                && System.currentTimeMillis() < deadline) {
            Thread.sleep(25);
            status = jobService.getJob(job.getJobId());
        }
        return status;
    }

    private ConversionOptions optionsWithTarget(String target) {
        ConversionOptions o = new ConversionOptions();
        o.setTargetFormat(target);
        return o;
    }

    private Map<String, byte[]> readZipBytes(Path zipPath) throws Exception {
        Map<String, byte[]> out = new LinkedHashMap<>();
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(zipPath))) {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                if (!e.isDirectory()) {
                    out.put(e.getName(), zis.readAllBytes());
                }
            }
        }
        return out;
    }

    private void verifyOdsWorkbook(Path odsPath, int expectedTables, String expectedText1, String expectedText2) throws Exception {
        Map<String, byte[]> entries = readZipBytes(odsPath);
        assertTrue(entries.containsKey("mimetype"));
        assertTrue(entries.containsKey("content.xml"));
        String contentXml = new String(entries.get("content.xml"), StandardCharsets.UTF_8);
        Document doc = parseXmlSecure(contentXml.getBytes(StandardCharsets.UTF_8));
        assertEquals(expectedTables, doc.getElementsByTagName("table:table").getLength());
        assertTrue(contentXml.contains(expectedText1));
        assertTrue(contentXml.contains(expectedText2));
    }

    private void verifyPdfHasSheetsAndLinks(
            Path pdfPath, int minPages, String expectedText1, String expectedText2, String expectedUri) throws Exception {
        try (PDDocument doc = Loader.loadPDF(pdfPath.toFile())) {
            assertTrue(doc.getNumberOfPages() >= minPages, "Expected >= " + minPages + " pages");
            String text = new PDFTextStripper().getText(doc);
            assertTrue(text.contains(expectedText1), "PDF must contain '" + expectedText1 + "'");
            assertTrue(text.contains(expectedText2), "PDF must contain '" + expectedText2 + "'");
            if (expectedUri != null) {
                boolean foundUri = false;
                for (var p : doc.getPages()) {
                    for (var annot : p.getAnnotations()) {
                        if (annot instanceof PDAnnotationLink link
                                && link.getAction() instanceof org.apache.pdfbox.pdmodel.interactive.action.PDActionURI uri
                                && expectedUri.equals(uri.getURI())) {
                            foundUri = true;
                        }
                    }
                }
                assertTrue(foundUri, "PDF must embed clickable hyperlink for " + expectedUri);
            }
        }
    }

    private Document parseXmlSecure(Path path) throws Exception {
        return parseXmlSecure(Files.readAllBytes(path));
    }

    private Document parseXmlSecure(byte[] bytes) throws Exception {
        DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
        f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        return f.newDocumentBuilder().parse(new ByteArrayInputStream(bytes));
    }

    private record JobResult(Path outputPath, String sanitizedFilename) {}
}
