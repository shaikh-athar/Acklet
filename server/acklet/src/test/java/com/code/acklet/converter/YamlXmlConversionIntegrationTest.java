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
import java.util.List;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("YAML & XML Full 12-Path Conversion Integration Tests")
class YamlXmlConversionIntegrationTest {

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
    @DisplayName("Registry, ConversionFormat, MIME resolution, and .yml alias expose all 18 YAML and XML paths")
    void exposesAllYamlAndXmlConversions() {
        List<String> expectedYamlTargets = List.of("csv", "geojson", "ics", "json", "ods", "tsv", "vcf", "xlsx", "xml");
        List<String> expectedXmlTargets = List.of("csv", "geojson", "ics", "json", "ods", "tsv", "vcf", "xlsx", "yaml");

        List<String> actualYaml = engineRegistry.getTestedEntriesForInput("yaml").stream()
                .map(e -> e.getOutputType().toLowerCase(Locale.ROOT)).sorted().toList();
        List<String> actualYmlAlias = engineRegistry.getTestedEntriesForInput("yml").stream()
                .map(e -> e.getOutputType().toLowerCase(Locale.ROOT)).sorted().toList();
        List<String> actualXml = engineRegistry.getTestedEntriesForInput("xml").stream()
                .map(e -> e.getOutputType().toLowerCase(Locale.ROOT)).sorted().toList();

        assertEquals(expectedYamlTargets, actualYaml);
        assertEquals(expectedYamlTargets, actualYmlAlias);
        assertEquals(expectedXmlTargets, actualXml);

        for (String out : expectedYamlTargets) {
            assertTrue(ConversionFormat.isConversionSupported(ConversionFormat.YAML, ConversionFormat.fromExtension(out).orElseThrow()));
            assertNotNull(engineRegistry.findEngineFor("yaml", out));
            assertNotNull(engineRegistry.findEngineFor("yml", out));
        }
        for (String out : expectedXmlTargets) {
            assertTrue(ConversionFormat.isConversionSupported(ConversionFormat.XML, ConversionFormat.fromExtension(out).orElseThrow()));
            assertNotNull(engineRegistry.findEngineFor("xml", out));
        }

        assertEquals(ConversionFormat.YAML, ConversionFormat.fromMimeType("application/yaml").orElseThrow());
        assertEquals(ConversionFormat.YAML, ConversionFormat.fromMimeType("text/yaml").orElseThrow());
        assertEquals(ConversionFormat.XML, ConversionFormat.fromMimeType("text/xml").orElseThrow());
        assertEquals(ConversionFormat.XML, ConversionFormat.fromMimeType("application/xml").orElseThrow());
    }

    @Test
    @DisplayName("YAML -> JSON, XML, CSV, TSV, XLSX, ODS: preserves types, nested objects, null/special chars, and .yml extension")
    void yamlToAllSixTargets() throws Exception {
        String yaml = """
                catalog:
                  - "@id": 101
                    title: "Sensor & Relay"
                    price: 24.5
                    active: true
                    notes: null
                    specs:
                      voltage: "5V"
                      tags: ["iot", "industrial"]
                  - "@id": 102
                    title: "Edge Gateway <Pro>"
                    price: 149.0
                    active: false
                    notes: "Café Stock"
                    specs:
                      voltage: "12V"
                      tags: ["edge"]
                """;

        // 1. YAML -> JSON
        Path jsonOut = runPipeline("inventory.yml", "text/yaml", yaml, "json", new ConversionOptions());
        JsonNode jsonTree = objectMapper.readTree(jsonOut.toFile());
        assertEquals(2, jsonTree.path("catalog").size());
        assertEquals("Sensor & Relay", jsonTree.path("catalog").get(0).path("title").asText());
        assertEquals(24.5, jsonTree.path("catalog").get(0).path("price").asDouble(), 0.001);
        assertTrue(jsonTree.path("catalog").get(0).path("active").asBoolean());
        assertTrue(jsonTree.path("catalog").get(0).path("notes").isNull());

        // 2. YAML -> XML (preserves attributes, escaping, and structure)
        Path xmlOut = runPipeline("inventory.yaml", "application/x-yaml", yaml, "xml", new ConversionOptions());
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        var doc = dbf.newDocumentBuilder().parse(xmlOut.toFile());
        assertEquals("catalog", doc.getDocumentElement().getTagName());
        assertEquals(2, doc.getDocumentElement().getElementsByTagName("voltage").getLength());

        // 3. YAML -> CSV & TSV
        Path csvOut = runPipeline("inventory.yaml", "text/yaml", yaml, "csv", new ConversionOptions());
        String csv = Files.readString(csvOut, StandardCharsets.UTF_8);
        assertTrue(csv.contains("@id,title,price,active,notes,specs.voltage,specs.tags"));
        assertTrue(csv.contains("iot; industrial"));
        assertTrue(csv.contains("Café Stock"));

        Path tsvOut = runPipeline("inventory.yaml", "text/yaml", yaml, "tsv", new ConversionOptions());
        String tsv = Files.readString(tsvOut, StandardCharsets.UTF_8);
        assertTrue(tsv.contains("\tspecs.voltage\t"));

        // 4. YAML -> XLSX & ODS
        Path xlsxOut = runPipeline("inventory.yaml", "text/yaml", yaml, "xlsx", new ConversionOptions());
        try (InputStream is = Files.newInputStream(xlsxOut);
             Workbook wb = WorkbookFactory.create(is)) {
            Sheet sheet = wb.getSheet("Data");
            assertNotNull(sheet);
            assertEquals(CellType.NUMERIC, sheet.getRow(1).getCell(2).getCellType());
            assertEquals(24.5, sheet.getRow(1).getCell(2).getNumericCellValue(), 0.001);
            assertEquals(CellType.BOOLEAN, sheet.getRow(1).getCell(3).getCellType());
            assertTrue(sheet.getRow(1).getCell(3).getBooleanCellValue());
        }

        Path odsOut = runPipeline("inventory.yaml", "text/yaml", yaml, "ods", new ConversionOptions());
        String contentXml = readOdsContentXml(odsOut);
        assertTrue(contentXml.contains("office:value-type=\"float\" office:value=\"24.5\""));
        assertTrue(contentXml.contains("office:value-type=\"boolean\" office:boolean-value=\"true\""));
    }

    @Test
    @DisplayName("XML -> JSON, YAML, CSV, TSV, XLSX, ODS: preserves repeated elements, attributes, namespaces, and scalars")
    void xmlToAllSixTargets() throws Exception {
        String xml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <ns:orders xmlns:ns="https://acklet.com/orders" version="2">
                  <ns:order ns:id="1" zip="02138" paid="true">
                    <ns:customer>Alice &amp; Co</ns:customer>
                    <ns:amount currency="USD">99.95</ns:amount>
                    <ns:tag>priority</ns:tag>
                    <ns:tag>b2b</ns:tag>
                    <ns:notes/>
                  </ns:order>
                  <ns:order ns:id="2" zip="10001" paid="false">
                    <ns:customer>Bob's Studio</ns:customer>
                    <ns:amount currency="EUR">150</ns:amount>
                    <ns:tag>retail</ns:tag>
                    <ns:notes>Handle with care</ns:notes>
                  </ns:order>
                </ns:orders>
                """;

        // 1. XML -> JSON (no silent overwrite of repeated <ns:order> or <ns:tag>, keeps zip "02138" as string!)
        Path jsonOut = runPipeline("orders.xml", "application/xml", xml, "json", new ConversionOptions());
        JsonNode jsonTree = objectMapper.readTree(jsonOut.toFile());
        JsonNode ordersNode = jsonTree.path("ns:orders");
        assertEquals(2, ordersNode.path("@version").asInt());
        assertEquals("https://acklet.com/orders", ordersNode.path("@xmlns:ns").asText());
        JsonNode list = ordersNode.path("ns:order");
        assertTrue(list.isArray());
        assertEquals(2, list.size());
        assertEquals("02138", list.get(0).path("@zip").asText());
        assertTrue(list.get(0).path("@paid").asBoolean());
        assertEquals(99.95, list.get(0).path("ns:amount").path("#text").asDouble(), 0.001);
        assertEquals("USD", list.get(0).path("ns:amount").path("@currency").asText());
        assertEquals(2, list.get(0).path("ns:tag").size());
        assertTrue(list.get(0).path("ns:notes").isNull());

        // 2. XML -> YAML
        Path yamlOut = runPipeline("orders.xml", "text/xml", xml, "yaml", new ConversionOptions());
        JsonNode yamlParsed = new YAMLMapper().readTree(yamlOut.toFile());
        assertEquals(2, yamlParsed.path("ns:orders").path("ns:order").size());
        assertEquals("Alice & Co", yamlParsed.path("ns:orders").path("ns:order").get(0).path("ns:customer").asText());

        // 3. XML -> CSV & TSV
        Path csvOut = runPipeline("orders.xml", "application/xml", xml, "csv", new ConversionOptions());
        String csv = Files.readString(csvOut, StandardCharsets.UTF_8);
        assertTrue(csv.contains("@ns:id,@paid,@zip,ns:customer,ns:amount.@currency,ns:amount.#text,ns:tag,ns:notes"));
        assertTrue(csv.contains("priority; b2b"));
        assertTrue(csv.contains("02138"));

        Path tsvOut = runPipeline("orders.xml", "application/xml", xml, "tsv", new ConversionOptions());
        String tsv = Files.readString(tsvOut, StandardCharsets.UTF_8);
        assertTrue(tsv.contains("\tns:customer\t"));
        assertTrue(tsv.contains("Bob's Studio"));

        // 4. XML -> XLSX & ODS
        Path xlsxOut = runPipeline("orders.xml", "application/xml", xml, "xlsx", new ConversionOptions());
        try (InputStream is = Files.newInputStream(xlsxOut);
             Workbook wb = WorkbookFactory.create(is)) {
            Sheet sheet = wb.getSheet("Data");
            assertNotNull(sheet);
            assertEquals(CellType.NUMERIC, sheet.getRow(1).getCell(5).getCellType());
            assertEquals(99.95, sheet.getRow(1).getCell(5).getNumericCellValue(), 0.001);
        }

        Path odsOut = runPipeline("orders.xml", "application/xml", xml, "ods", new ConversionOptions());
        String contentXml = readOdsContentXml(odsOut);
        assertTrue(contentXml.contains("Alice &amp; Co"));
        assertTrue(contentXml.contains("office:value-type=\"float\" office:value=\"99.95\""));
    }

    @Test
    @DisplayName("Round-trip YAML -> XML -> YAML and multi-document YAML preserve all records")
    void roundTripAndMultiDocYaml() throws Exception {
        String multiDocYaml = """
                ---
                id: 1
                service: auth
                ---
                id: 2
                service: billing
                """;
        Path jsonOut = runPipeline("multi.yaml", "text/yaml", multiDocYaml, "json", new ConversionOptions());
        JsonNode arr = objectMapper.readTree(jsonOut.toFile());
        assertTrue(arr.isArray());
        assertEquals(2, arr.size());
        assertEquals("billing", arr.get(1).path("service").asText());

        String roundTripXml = """
                <catalog env="prod">
                  <item id="1"><title>First</title><price currency="EUR">12.5</price></item>
                  <item id="2"><title>Second</title><price currency="USD">25.0</price></item>
                </catalog>
                """;
        Path yamlMid = runPipeline("catalog.xml", "application/xml", roundTripXml, "yaml", new ConversionOptions());
        String yamlText = Files.readString(yamlMid, StandardCharsets.UTF_8);
        assertFalse(yamlText.trim().startsWith("---"), "YAML output should not emit leading --- document start marker");
        Path xmlBack = runPipeline("catalog-mid.yaml", "text/yaml", yamlText, "xml", new ConversionOptions());

        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        var doc = dbf.newDocumentBuilder().parse(xmlBack.toFile());
        assertEquals("catalog", doc.getDocumentElement().getTagName());
        assertEquals("prod", doc.getDocumentElement().getAttribute("env"));
        assertEquals(2, doc.getDocumentElement().getElementsByTagName("item").getLength());
    }

    @Test
    @DisplayName("Large YAML (> 3.5 MB) succeeds while malformed/XXE/empty YAML & XML fail safely with CORRUPTED_FILE")
    void largeFilesAndMalformedValidation() throws Exception {
        // Build a 3.5+ MB YAML file exceeding SnakeYAML's default 3 MB codePointLimit
        StringBuilder largeYaml = new StringBuilder("records:\n");
        String pad = "abcdefghijklmnopqrstuvwxyz0123456789";
        for (int i = 0; i < 48_000; i++) {
            largeYaml.append("  - id: ").append(i).append("\n    payload: ").append(pad).append(pad).append('\n');
        }
        assertTrue(largeYaml.length() > 3_500_000);
        Path largeJson = runPipeline("large.yaml", "text/yaml", largeYaml.toString(), "json", new ConversionOptions());
        JsonNode root = objectMapper.readTree(largeJson.toFile());
        assertEquals(48_000, root.path("records").size());

        // Malformed YAML
        assertFailure("bad.yaml", "yaml", "json", "key: [unclosed");
        // Empty/comment YAML
        assertFailure("empty.yaml", "yaml", "csv", "# just comments\n");
        // Malformed XML
        assertFailure("bad.xml", "xml", "json", "<root><open></root>");
        // XXE DTD blocked
        assertFailure("xxe.xml", "xml", "json",
                "<?xml version=\"1.0\"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]><root>&xxe;</root>");
    }

    @Test
    @DisplayName("YAML/YML & XML -> ICS, GeoJSON, VCF permutations convert accurately across varying keywords and nesting")
    void yamlAndXmlSemanticToIcsGeoJsonVcf() throws Exception {
        // YAML -> ICS, GeoJSON, VCF (including .yml alias)
        String yamlEvent = """
                schedule_title: Product Launch
                sessions:
                  - meeting_name: Launch Briefing
                    begins_at: "2026-12-05T10:30:00+05:30"
                    ends_at: "2026-12-05T11:30:00+05:30"
                    venue_name: "Conference Room 2, Ahmedabad"
                    organizer: Aarav Mehta
                    attendees:
                      - nisha.shah@example.com
                      - kabir.rao@example.com
                """;
        Path yamlIcs = runPipeline("event.yml", "text/yaml", yamlEvent, "ics", new ConversionOptions());
        String yamlIcsTxt = Files.readString(yamlIcs, StandardCharsets.UTF_8).replace("\r\n ", "");
        assertTrue(yamlIcsTxt.contains("SUMMARY:Launch Briefing\r\n"));
        assertTrue(yamlIcsTxt.contains("ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:nisha.shah@example.com\r\n"));

        Path yamlVcf = runPipeline("event.yaml", "application/x-yaml", yamlEvent, "vcf", new ConversionOptions());
        String yamlVcfTxt = Files.readString(yamlVcf, StandardCharsets.UTF_8).replace("\r\n ", "");
        assertTrue(yamlVcfTxt.contains("FN:Aarav Mehta\r\n"));
        assertTrue(yamlVcfTxt.contains("EMAIL;TYPE=INTERNET:kabir.rao@example.com\r\n"));

        String yamlPlaces = """
                sites:
                  - site_name: Statue of Unity
                    geo_north: "21.8380° N"
                    geo_east: "73.7191° E"
                    state: Gujarat
                """;
        Path yamlGeo = runPipeline("sites.yaml", "text/yaml", yamlPlaces, "geojson", new ConversionOptions());
        JsonNode geoFromYaml = objectMapper.readTree(yamlGeo.toFile());
        assertEquals(73.7191, geoFromYaml.path("features").get(0).path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(21.8380, geoFromYaml.path("features").get(0).path("geometry").path("coordinates").get(1).asDouble(), 0.0001);

        // XML -> ICS, GeoJSON, VCF
        String xmlEvents = """
                <calendar>
                  <event id="ev-10">
                    <event_title>Architecture Council</event_title>
                    <scheduled_start>2026-12-08T09:00:00Z</scheduled_start>
                    <scheduled_finish>2026-12-08T10:30:00Z</scheduled_finish>
                    <location>HQ Auditorium</location>
                    <organizer>Priya Nair</organizer>
                    <attendees>dev@acklet.com</attendees>
                    <attendees>arch@acklet.com</attendees>
                  </event>
                </calendar>
                """;
        Path xmlIcs = runPipeline("council.xml", "application/xml", xmlEvents, "ics", new ConversionOptions());
        String xmlIcsTxt = Files.readString(xmlIcs, StandardCharsets.UTF_8).replace("\r\n ", "");
        assertTrue(xmlIcsTxt.contains("SUMMARY:Architecture Council\r\n"));
        assertTrue(xmlIcsTxt.contains("DTSTART:20261208T090000Z\r\n"));
        assertTrue(xmlIcsTxt.contains("ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:arch@acklet.com\r\n"));

        Path xmlVcf = runPipeline("council.xml", "text/xml", xmlEvents, "vcf", new ConversionOptions());
        String xmlVcfTxt = Files.readString(xmlVcf, StandardCharsets.UTF_8).replace("\r\n ", "");
        assertTrue(xmlVcfTxt.contains("FN:Priya Nair\r\n"));
        assertTrue(xmlVcfTxt.contains("EMAIL;TYPE=INTERNET:dev@acklet.com\r\n"));

        String xmlPlaces = """
                <markers>
                  <marker code="AHM">
                    <place_label>Sabarmati Ashram</place_label>
                    <lat_value>23.0607</lat_value>
                    <lng_value>72.5808</lng_value>
                    <formatted_location>Ahmedabad, India</formatted_location>
                  </marker>
                  <marker code="MUM">
                    <place_label>Gateway of India</place_label>
                    <point>POINT(72.8347 18.9220)</point>
                  </marker>
                </markers>
                """;
        Path xmlGeo = runPipeline("markers.xml", "application/xml", xmlPlaces, "geojson", new ConversionOptions());
        JsonNode geoFromXml = objectMapper.readTree(xmlGeo.toFile());
        assertEquals(2, geoFromXml.path("features").size());
        assertEquals(72.5808, geoFromXml.path("features").get(0).path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(23.0607, geoFromXml.path("features").get(0).path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
        assertEquals(72.8347, geoFromXml.path("features").get(1).path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(18.9220, geoFromXml.path("features").get(1).path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private Path runPipeline(String filename, String mime, String content, String targetFormat, ConversionOptions options) throws Exception {
        options.setTargetFormat(targetFormat);
        MockMultipartFile file = new MockMultipartFile(
                "files",
                filename,
                mime,
                content.getBytes(StandardCharsets.UTF_8)
        );
        BatchJob job = jobService.createJob(new MockMultipartFile[]{file}, options);
        String fileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 20_000;
        BatchJob current = jobService.getJob(job.getJobId());
        while (current.getStatus() == ConversionStatus.PROCESSING && System.currentTimeMillis() < deadline) {
            Thread.sleep(25);
            current = jobService.getJob(job.getJobId());
        }
        FileJobItem item = jobService.getFileItem(job.getJobId(), fileId);
        assertEquals(ConversionStatus.DONE, item.getStatus(),
                "Expected DONE for " + filename + " -> " + targetFormat + " but got " + item.getStatus() + ": " + item.getErrorMessage());
        assertNotNull(item.getOutputPath());
        assertTrue(Files.exists(item.getOutputPath()));
        assertTrue(Files.size(item.getOutputPath()) > 0);
        return item.getOutputPath();
    }

    private void assertFailure(String filename, String inExt, String targetFormat, String content) throws Exception {
        Path src = tempDir.resolve(filename);
        Files.writeString(src, content, StandardCharsets.UTF_8);
        Path target = tempDir.resolve(filename + "." + targetFormat);
        ConversionException ex = assertThrows(ConversionException.class,
                () -> engineRegistry.findEngineFor(inExt, targetFormat)
                        .convert(src, target, inExt, targetFormat, new ConversionOptions(), null));
        assertTrue(ex.getMessage().contains("CORRUPTED_FILE"));
    }

    private String readOdsContentXml(Path odsPath) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(odsPath))) {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                if ("content.xml".equals(e.getName())) {
                    return new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        fail("content.xml missing in ODS output");
        return "";
    }
}
