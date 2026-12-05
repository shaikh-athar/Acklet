package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("JSON 9-Target Conversion Integration Tests")
class JsonConversionIntegrationTest {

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

    @Test
    @DisplayName("Registry, ConversionFormat, and capabilities expose all 9 JSON targets as tested")
    void allNineJsonTargetsExposedAsTested() {
        List<String> expected = List.of("csv", "geojson", "ics", "ods", "tsv", "vcf", "xlsx", "xml", "yaml");
        List<String> actual = engineRegistry.getTestedEntriesForInput("json").stream()
                .map(e -> e.getOutputType().toLowerCase(Locale.ROOT))
                .sorted()
                .toList();
        assertEquals(expected, actual);

        for (String target : expected) {
            ConversionFormat targetFmt = ConversionFormat.fromExtension(target).orElseThrow();
            assertTrue(ConversionFormat.isConversionSupported(ConversionFormat.JSON, targetFmt),
                    "ConversionFormat must support json -> " + target);
            ConversionEngine engine = engineRegistry.findEngineFor("json", target);
            assertNotNull(engine, "Engine must exist for json -> " + target);
            assertTrue(engine.supports("json", target));
        }
    }

    @Test
    @DisplayName("JSON -> CSV & TSV: handles nested flattening, delimiter/header escaping, and flatten=false")
    void jsonToCsvAndTsv() throws Exception {
        String sampleJson = """
                {
                  "records": [
                    { "id": 1, "name": "Alice, Jr.", "meta": { "city": "New York", "active": true }, "tags": ["a", "b"] },
                    { "id": 2, "name": "Bob \\"B\\"", "meta": { "city": "Austin", "active": false }, "tags": ["c"] }
                  ]
                }
                """;
        Path csvOut = runPipeline("records.json", sampleJson, "csv", new ConversionOptions());
        String csv = Files.readString(csvOut, StandardCharsets.UTF_8);
        assertTrue(csv.contains("id,name,meta.city,meta.active,tags"));
        assertTrue(csv.contains("\"Alice, Jr.\""));
        assertTrue(csv.contains("\"Bob \"\"B\"\"\""));
        assertTrue(csv.contains("New York"));
        assertTrue(csv.contains("a; b"));

        ConversionOptions unflatOpts = new ConversionOptions();
        unflatOpts.setFlatten(false);
        Path unflatCsv = runPipeline("records-raw.json", sampleJson, "csv", unflatOpts);
        String rawCsv = Files.readString(unflatCsv, StandardCharsets.UTF_8);
        assertTrue(rawCsv.contains("id,name,meta,tags"));
        assertTrue(rawCsv.contains("\"{\"\"city\"\":\"\"New York\"\",\"\"active\"\":true}\""));

        Path tsvOut = runPipeline("records.json", sampleJson, "tsv", new ConversionOptions());
        String tsv = Files.readString(tsvOut, StandardCharsets.UTF_8);
        String[] tsvLines = tsv.trim().split("\\r?\\n");
        assertEquals(3, tsvLines.length);
        assertTrue(tsvLines[0].contains("\tmeta.city\t"));
        assertTrue(tsvLines[1].contains("Alice, Jr.\tNew York"));
    }

    @Test
    @DisplayName("JSON -> XLSX & ODS: generates valid typed workbooks passing POI/ODF structural validation")
    void jsonToXlsxAndOds() throws Exception {
        String sampleJson = """
                [
                  { "sku": "A-100", "price": 19.95, "inStock": true },
                  { "sku": "B-200", "price": 42, "inStock": false }
                ]
                """;
        Path xlsxOut = runPipeline("catalog.json", sampleJson, "xlsx", new ConversionOptions());
        try (InputStream is = Files.newInputStream(xlsxOut);
             Workbook wb = WorkbookFactory.create(is)) {
            Sheet sheet = wb.getSheet("Data");
            assertNotNull(sheet);
            assertEquals("sku", sheet.getRow(0).getCell(0).getStringCellValue());
            assertEquals("price", sheet.getRow(0).getCell(1).getStringCellValue());
            assertEquals(CellType.NUMERIC, sheet.getRow(1).getCell(1).getCellType());
            assertEquals(19.95, sheet.getRow(1).getCell(1).getNumericCellValue(), 0.0001);
            assertEquals(CellType.BOOLEAN, sheet.getRow(1).getCell(2).getCellType());
            assertTrue(sheet.getRow(1).getCell(2).getBooleanCellValue());
        }

        Path odsOut = runPipeline("catalog.json", sampleJson, "ods", new ConversionOptions());
        String contentXml = null;
        boolean hasMimetype = false;
        boolean hasManifest = false;
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(odsOut))) {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                if ("mimetype".equals(e.getName())) {
                    hasMimetype = "application/vnd.oasis.opendocument.spreadsheet"
                            .equals(new String(zis.readAllBytes(), StandardCharsets.UTF_8));
                } else if ("META-INF/manifest.xml".equals(e.getName())) {
                    hasManifest = true;
                } else if ("content.xml".equals(e.getName())) {
                    contentXml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        assertTrue(hasMimetype);
        assertTrue(hasManifest);
        assertNotNull(contentXml);
        assertTrue(contentXml.contains("office:value-type=\"float\" office:value=\"19.95\""));
        assertTrue(contentXml.contains("office:value-type=\"boolean\" office:boolean-value=\"true\""));
    }

    @Test
    @DisplayName("JSON -> YAML & XML: produces valid YAML and well-formed XML (including root arrays and unsafe keys)")
    void jsonToYamlAndXml() throws Exception {
        String sampleJson = """
                [
                  { "1st item": "Alpha & Beta", "count": 3 },
                  { "1st item": "Gamma <Delta>", "count": 7 }
                ]
                """;
        Path yamlOut = runPipeline("items.json", sampleJson, "yaml", new ConversionOptions());
        JsonNode parsedYaml = new YAMLMapper().readTree(yamlOut.toFile());
        assertTrue(parsedYaml.isArray());
        assertEquals("Alpha & Beta", parsedYaml.get(0).get("1st item").asText());

        Path xmlOut = runPipeline("items.json", sampleJson, "xml", new ConversionOptions());
        String xmlText = Files.readString(xmlOut, StandardCharsets.UTF_8);
        assertTrue(xmlText.startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"));
        assertFalse(xmlText.contains("<ObjectNode"));

        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        var doc = dbf.newDocumentBuilder().parse(xmlOut.toFile());
        assertEquals("root", doc.getDocumentElement().getNodeName());
        assertEquals(2, doc.getElementsByTagName("item").getLength());
        assertEquals(2, doc.getElementsByTagName("n_1st_item").getLength());
    }

    @Test
    @DisplayName("JSON -> GeoJSON: produces RFC 7946 FeatureCollection and rejects coordinate-less payloads cleanly")
    void jsonToGeoJson() throws Exception {
        String geoInput = """
                {
                  "places": [
                    { "id": "nyc", "name": "Central Park", "lat": 40.785091, "lon": -73.968285, "altitude": 35, "borough": "Manhattan" },
                    { "id": "sf", "name": "Golden Gate", "location": { "latitude": 37.8199, "longitude": -122.4783 } }
                  ]
                }
                """;
        Path out = runPipeline("places.json", geoInput, "geojson", new ConversionOptions());
        JsonNode root = objectMapper.readTree(out.toFile());
        assertEquals("FeatureCollection", root.path("type").asText());
        assertEquals(2, root.path("features").size());

        JsonNode nyc = root.path("features").get(0);
        assertEquals("Feature", nyc.path("type").asText());
        assertEquals("nyc", nyc.path("id").asText());
        assertEquals("Point", nyc.path("geometry").path("type").asText());
        assertEquals(-73.968285, nyc.path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(40.785091, nyc.path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
        assertEquals(35.0, nyc.path("geometry").path("coordinates").get(2).asDouble(), 0.0001);
        assertEquals("Central Park", nyc.path("properties").path("name").asText());

        Path badSrc = tempDir.resolve("no-geo.json");
        Files.writeString(badSrc, "{\"message\":\"no coords\"}");
        Path badTarget = tempDir.resolve("bad.geojson");
        ConversionException ex = assertThrows(ConversionException.class,
                () -> engineRegistry.findEngineFor("json", "geojson").convert(badSrc, badTarget, "json", "geojson", new ConversionOptions(), null));
        assertTrue(ex.getMessage().contains("NO_GEO_COORDINATES"));
    }

    @Test
    @DisplayName("JSON -> ICS: emits RFC 5545 VCALENDAR with timed & all-day events and rejects date-less payloads")
    void jsonToIcs() throws Exception {
        String eventsJson = """
                {
                  "calendarName": "Product Roadmap",
                  "events": [
                    {
                      "id": "evt-1",
                      "summary": "Launch Review; Phase 2",
                      "start": "2026-12-01T15:30:00Z",
                      "end": "2026-12-01T16:45:00Z",
                      "location": "Room 4A, HQ",
                      "description": "Line 1\\nLine 2"
                    },
                    {
                      "id": "evt-2",
                      "title": "Holiday",
                      "start": { "date": "2026-12-25" }
                    }
                  ]
                }
                """;
        Path out = runPipeline("events.json", eventsJson, "ics", new ConversionOptions());
        String ics = Files.readString(out, StandardCharsets.UTF_8);
        assertTrue(ics.contains("BEGIN:VCALENDAR\r\n"));
        assertTrue(ics.contains("X-WR-CALNAME:Product Roadmap\r\n"));
        assertTrue(ics.contains("UID:evt-1@acklet.com\r\n"));
        assertTrue(ics.contains("DTSTART:20261201T153000Z\r\n"));
        assertTrue(ics.contains("DTEND:20261201T164500Z\r\n"));
        assertTrue(ics.contains("SUMMARY:Launch Review\\; Phase 2\r\n"));
        assertTrue(ics.contains("DTSTART;VALUE=DATE:20261225\r\n"));
        assertTrue(ics.contains("DTEND;VALUE=DATE:20261226\r\n"));
        assertTrue(ics.contains("END:VCALENDAR\r\n"));

        Path badSrc = tempDir.resolve("no-events.json");
        Files.writeString(badSrc, "{\"summary\":\"No dates here\"}");
        Path badTarget = tempDir.resolve("bad.ics");
        ConversionException ex = assertThrows(ConversionException.class,
                () -> engineRegistry.findEngineFor("json", "ics").convert(badSrc, badTarget, "json", "ics", new ConversionOptions(), null));
        assertTrue(ex.getMessage().contains("NO_CALENDAR_EVENTS"));
    }

    @Test
    @DisplayName("JSON -> VCF: emits vCard 3.0 entries and round-trips cleanly via ParserEngine")
    void jsonToVcf() throws Exception {
        String contactsJson = """
                [
                  {
                    "firstName": "Jane",
                    "lastName": "Doe",
                    "email": "jane.doe@example.com",
                    "phone": "+1-555-0100",
                    "org": "Acklet Labs",
                    "title": "Staff Engineer",
                    "address": { "street": "100 Main St", "city": "Austin", "state": "TX", "postalCode": "78701", "country": "USA" }
                  }
                ]
                """;
        Path out = runPipeline("contacts.json", contactsJson, "vcf", new ConversionOptions());
        String vcf = Files.readString(out, StandardCharsets.UTF_8);
        assertTrue(vcf.contains("BEGIN:VCARD\r\n"));
        assertTrue(vcf.contains("VERSION:3.0\r\n"));
        assertTrue(vcf.contains("FN:Jane Doe\r\n"));
        assertTrue(vcf.contains("N:Doe;Jane;;;\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET:jane.doe@example.com\r\n"));
        assertTrue(vcf.contains("TEL;TYPE=CELL:+1-555-0100\r\n"));
        assertTrue(vcf.contains("ORG:Acklet Labs\r\n"));
        assertTrue(vcf.contains("ADR;TYPE=HOME:;;100 Main St;Austin;TX;78701;USA\r\n"));
        assertTrue(vcf.contains("END:VCARD\r\n"));

        // Verify VCF output can be parsed back to CSV by ParserEngine
        Path roundTripCsv = tempDir.resolve("roundtrip.csv");
        engineRegistry.findEngineFor("vcf", "csv").convert(out, roundTripCsv, "vcf", "csv", new ConversionOptions(), null);
        String rt = Files.readString(roundTripCsv, StandardCharsets.UTF_8);
        assertTrue(rt.contains("Jane Doe"));
        assertTrue(rt.contains("jane.doe@example.com"));

        Path badSrc = tempDir.resolve("no-contacts.json");
        Files.writeString(badSrc, "[{\"foo\":123}]");
        Path badTarget = tempDir.resolve("bad.vcf");
        ConversionException ex = assertThrows(ConversionException.class,
                () -> engineRegistry.findEngineFor("json", "vcf").convert(badSrc, badTarget, "json", "vcf", new ConversionOptions(), null));
        assertTrue(ex.getMessage().contains("NO_CONTACT_FIELDS"));
    }

    @Test
    @DisplayName("Acklet recovery backup JSON converts cleanly to YAML, XML, CSV, TSV, XLSX, and ODS")
    void ackletRecoveryJsonConvertsCleanly() throws Exception {
        String recoveryJson = """
                {
                  "version": 1,
                  "exportedAt": 1793450000000,
                  "ownerToken": "tok_abc123",
                  "links": [
                    { "code": "docs", "targetUrl": "https://acklet.com/docs", "clicks": 14 },
                    { "code": "repo", "targetUrl": "https://github.com/acklet", "clicks": 32 }
                  ]
                }
                """;
        for (String fmt : List.of("yaml", "xml", "csv", "tsv", "xlsx", "ods")) {
            Path out = runPipeline("acklet-recovery-2026-10-31.json", recoveryJson, fmt, new ConversionOptions());
            assertTrue(Files.size(out) > 0, "Expected non-empty output for " + fmt);
        }
        Path csvOut = runPipeline("acklet-recovery-2026-10-31.json", recoveryJson, "csv", new ConversionOptions());
        String csv = Files.readString(csvOut, StandardCharsets.UTF_8);
        assertTrue(csv.contains("code,targetUrl,clicks"));
        assertTrue(csv.contains("docs,https://acklet.com/docs,14"));
    }

    private Path runPipeline(String filename, String jsonContent, String targetFormat, ConversionOptions options) throws Exception {
        options.setTargetFormat(targetFormat);
        MockMultipartFile file = new MockMultipartFile(
                "files",
                filename,
                "application/json",
                jsonContent.getBytes(StandardCharsets.UTF_8)
        );
        BatchJob job = jobService.createJob(new MockMultipartFile[]{file}, options);
        String fileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 10_000;
        BatchJob current = jobService.getJob(job.getJobId());
        while (current.getStatus() == ConversionStatus.PROCESSING && System.currentTimeMillis() < deadline) {
            Thread.sleep(25);
            current = jobService.getJob(job.getJobId());
        }
        FileJobItem item = jobService.getFileItem(job.getJobId(), fileId);
        assertEquals(ConversionStatus.DONE, item.getStatus(),
                "Expected DONE for json -> " + targetFormat + " but got " + item.getStatus() + ": " + item.getErrorMessage());
        assertNotNull(item.getOutputPath());
        assertTrue(Files.exists(item.getOutputPath()));
        assertTrue(Files.size(item.getOutputPath()) > 0);
        return item.getOutputPath();
    }
}
