package com.code.acklet.converter;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.generator.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * End-to-end integration tests for VCF -> CSV and VCF -> JSON using contacts_all_scenarios.vcf
 * (8 vCards across versions 2.1, 3.0, and 4.0).
 */
class VcfConversionIntegrationTest {

    @TempDir
    Path tempDir;

    private ParserEngine parserEngine;
    private ConverterValidator validator;
    private FileConverterJobService jobService;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() throws Exception {
        ConverterProperties properties = new ConverterProperties();
        properties.setTempDir(tempDir.toString());
        properties.setDevFallback(true);
        properties.setBetaSimilarityThreshold(0.85);

        parserEngine = new ParserEngine();
        validator = new ConverterValidator(properties);
        PdfStructureClient structureClient = new PdfStructureClient();
        StructureAnalyzer structureAnalyzer = new StructureAnalyzer(structureClient);
        ZipPacker zipPacker = new ZipPacker();
        JodConverterService jodService = new JodConverterService(properties, validator);
        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

        BaseStructureConversionEngine baseStructureEngine = new BaseStructureConversionEngine(
                structureClient, new DocxGenerator(), new MarkdownGenerator(), new HtmlGenerator(),
                new TxtGenerator(), new XlsxGenerator(), new CsvGenerator(), new PptxGenerator(),
                new DocGenerator(new DocxGenerator(), jodService), new PdfboxImageGenerator());

        EngineRegistry registry = new EngineRegistry(objectMapper, List.of(
                new TextDocumentEngine(), new JodConverterEngine(jodService), new PdfBoxEngine(jodService),
                new PoiCsvEngine(), new JacksonEngine(), new BatikEngine(), parserEngine, new ImageIoEngine(),
                new StructureEngines.StructureTxtEngine(baseStructureEngine)));
        registry.init();

        jobService = new FileConverterJobService(properties, validator, structureAnalyzer, zipPacker, jodService, registry);
        jobService.init();
    }

    @AfterEach
    void tearDown() {
        jobService.shutdown();
    }

    @Test
    @DisplayName("VCF -> CSV: contacts_all_scenarios.vcf converts all 8 vCards, decodes QP Rahul name, unfolds continuations, strips tel:, and logs warning for every dropped property")
    void contactsAllScenariosToCsvAndLogsEveryDroppedPropertyWarning() throws Exception {
        Path vcf = fixturePath("contacts_all_scenarios.vcf");
        Path expectedCsv = fixturePath("contacts_all_scenarios.expected.csv");
        Path actualCsv = tempDir.resolve("contacts_all_scenarios.csv");

        Logger parserLogger = (Logger) LoggerFactory.getLogger(ParserEngine.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        parserLogger.addAppender(appender);
        try {
            ParserEngine.VcfConversionReport report = parserEngine.convertVcfToCsvWithReport(vcf, actualCsv);
            assertEquals(8, report.contactCount(), "Must convert all 8 vCards");

            String actual = Files.readString(actualCsv, StandardCharsets.UTF_8);
            String expected = Files.readString(expectedCsv, StandardCharsets.UTF_8);
            assertEquals(expected, actual, "Actual CSV must match contacts_all_scenarios.expected.csv");

            validator.validateOutputWithContent(vcf, actualCsv, "csv");

            // Parse generated CSV with RFC 4180 parser to assert per-contact semantics
            List<java.util.Map<String, String>> records = parseRfc4180Csv(actual);
            assertEquals(8, records.size(), "CSV must contain exactly 8 data rows (one per contact)");
            for (var rec : records) {
                assertFalse(rec.get("Name").isBlank(), "No contact Name may be blank when FN or N exists");
            }

            // 1. Rahul: exact Quoted-Printable UTF-8 decoding + blank missing types in CSV
            var rahul = records.get(0);
            assertEquals("पटेल Rahul", rahul.get("Name"));
            assertEquals("", rahul.get("Email Types"));
            assertEquals("", rahul.get("Phone Types"));
            assertEquals("Gujarat FinTech / Core Banking", rahul.get("Organization"));

            // 2. Priya: tel: stripped, multi-value ; join + typed column, folded note keeping \n line break
            var priya = records.get(1);
            assertEquals("Priya Nair", priya.get("Name"));
            assertEquals("+91-80-4000-1111; +91-98450-22334", priya.get("Phone"));
            assertFalse(priya.get("Phone").contains("tel:"), "Priya's phones must not contain tel: URI prefix");
            assertEquals("work; cell", priya.get("Phone Types"));
            assertEquals("priya@work.example; priya@personal.example", priya.get("Email"));
            assertEquals("work; home", priya.get("Email Types"));
            assertEquals("First line for Priya\nSecond line continued across a real folded continuation line.", priya.get("Notes"));
            assertTrue(priya.get("Notes").contains("\n"), "Priya's note must keep its line break");

            // 3. Kavya: missing FN built from N, photo omitted & Has Photo=TRUE
            var kavya = records.get(2);
            assertEquals("Kavya Desai", kavya.get("Name"));
            assertEquals("TRUE", kavya.get("Has Photo"));
            assertFalse(actual.contains("/9j/4AAQSkZJRg"), "CSV must omit base64 PHOTO data");

            // 4. Aarav: internet transport label stripped, Apple _$!<Mobile>!$_ cleaned to Mobile
            var aarav = records.get(3);
            assertEquals("આરવ શાહ 🚀", aarav.get("Name"));
            assertEquals("", aarav.get("Email Types"), "INTERNET transport label must not become a contact type");
            assertEquals("Mobile", aarav.get("Phone Types"), "Apple _$!<Mobile>!$_ must normalize to Mobile");

            // 8. Folded Line: space and tab-folded continuation lines unfolded
            var folded = records.get(7);
            assertEquals("Folded Line", folded.get("Name"));
            assertEquals("Part one and tab-folded part two.", folded.get("Notes"));
            assertEquals("FALSE", folded.get("Has Photo"));

            // Verify EVERY dropped property produced a WARN log
            List<String> loggedWarns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertEquals(16, report.warnings().size(), "Expected 16 dropped-property warnings: " + report.warnings());
            assertEquals(16, loggedWarns.size(), "Every dropped property must log a WARN event: " + loggedWarns);
            for (String w : report.warnings()) {
                assertTrue(loggedWarns.contains(w), "Missing SLF4J WARN event: " + w);
            }
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("पटेल Rahul") && m.contains("'UID'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("पटेल Rahul") && m.contains("'TZ'")));
            for (String priyaProp : List.of("'NICKNAME'", "'GENDER'", "'ROLE'", "'GEO'", "'TZ'", "'UID'", "'REV'", "'ANNIVERSARY'")) {
                assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("Priya Nair") && m.contains(priyaProp)),
                        "Missing Priya WARN for " + priyaProp);
            }
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("Kavya Desai") && m.contains("PHOTO")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("Kavya Desai") && m.contains("'NICKNAME'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("ليلى") && m.contains("'GEO'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("Wei Zhang") && m.contains("'REV'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("Wei Zhang") && m.contains("'ROLE'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("Folded Line") && m.contains("'X-DEPARTMENT'")));
        } finally {
            parserLogger.detachAppender(appender);
            appender.stop();
        }
    }

    @Test
    @DisplayName("VCF -> JSON: contacts_all_scenarios.vcf keeps every property, structured N/ADR/ORG, ISO dates, photo meta, and UTF-8 scripts")
    void contactsAllScenariosToJsonAndPipeline() throws Exception {
        Path vcf = fixturePath("contacts_all_scenarios.vcf");
        Path expectedJson = fixturePath("contacts_all_scenarios.expected.json");
        Path actualJson = tempDir.resolve("contacts_all_scenarios.json");

        ParserEngine.VcfConversionReport report = parserEngine.convertVcfToJsonWithReport(vcf, actualJson);
        assertEquals(8, report.contactCount());

        String actual = Files.readString(actualJson, StandardCharsets.UTF_8);
        String expected = Files.readString(expectedJson, StandardCharsets.UTF_8);
        assertEquals(expected, actual, "Actual JSON must match contacts_all_scenarios.expected.json");

        validator.validateOutput(actualJson, "json");
        validator.validateOutputWithContent(vcf, actualJson, "json");

        JsonNode root = objectMapper.readTree(actual);
        assertTrue(root.isArray());
        assertEquals(8, root.size(), "JSON array must contain 8 contact objects");
        for (JsonNode c : root) {
            assertFalse(c.path("fn").asText().isBlank(), "No JSON contact fn may be blank");
        }

        // Verify Rahul QP + N structure + omitted missing types + dropped CSV fields preserved
        JsonNode rahul = root.get(0);
        assertEquals("पटेल Rahul", rahul.path("fn").asText());
        assertFalse(rahul.path("emails").get(0).has("type"), "Missing email type must be omitted in JSON, not 'other'");
        assertFalse(rahul.path("phones").get(0).has("type"), "Missing phone type must be omitted in JSON, not 'other'");
        assertEquals("पटेल", rahul.path("n").path("family").asText());
        assertEquals("Rahul", rahul.path("n").path("given").asText());
        assertEquals("1988-04-12", rahul.path("bday").asText());
        assertEquals("urn:uuid:rahul-001", rahul.path("uid").asText());
        assertEquals("+05:30", rahul.path("tz").asText());

        // Verify Priya typed arrays, ISO dates (including anniversary), nickname/gender/role, GEO, TZ, UID, folded note
        JsonNode priya = root.get(1);
        assertEquals("work", priya.path("emails").get(0).path("type").asText());
        assertEquals("priya@work.example", priya.path("emails").get(0).path("value").asText());
        assertEquals("+91-80-4000-1111", priya.path("phones").get(0).path("value").asText());
        assertEquals("+91-98450-22334", priya.path("phones").get(1).path("value").asText());
        assertEquals("2026-12-01T09:30:00Z", priya.path("rev").asText());
        assertEquals("2015-01-01", priya.path("anniversary").asText());
        assertEquals("Pree", priya.path("nickname").asText());
        assertEquals("F", priya.path("gender").asText());
        assertEquals("Staff Infrastructure Engineer", priya.path("role").asText());
        assertEquals(12.9716, priya.path("geo").path("latitude").asDouble(), 1e-6);
        assertEquals("Asia/Kolkata", priya.path("tz").asText());
        assertEquals("First line for Priya\nSecond line continued across a real folded continuation line.", priya.path("note").asText());

        // Verify Aarav transport label removal & Apple label cleaning
        JsonNode aarav = root.get(3);
        assertFalse(aarav.path("emails").get(0).has("type"), "INTERNET transport flag must be stripped");
        assertEquals("Mobile", aarav.path("phones").get(0).path("type").asText());

        // Verify Folded Line unfolding
        JsonNode folded = root.get(7);
        assertEquals("Folded Line", folded.path("fn").asText());
        assertEquals("Part one and tab-folded part two.", folded.path("note").asText());

        // Verify Kavya photo representation without raw base64 payload
        JsonNode kavya = root.get(2);
        assertEquals("Kavya Desai", kavya.path("fn").asText());
        assertEquals("base64", kavya.path("photo").path("encoding").asText());
        assertEquals("JPEG", kavya.path("photo").path("type").asText());
        assertTrue(kavya.path("photo").path("has_data").asBoolean());
        assertFalse(actual.contains("/9j/4AAQSkZJRg"), "JSON photo object must omit full base64 data");

        // Verify raw UTF-8 characters preserved (Gujarati, Hindi, Arabic, Chinese, emoji)
        assertTrue(actual.contains("આરવ શાહ 🚀"));
        assertTrue(actual.contains("नमस्ते दुनिया!"));
        assertTrue(actual.contains("ليلى المنصور 🌙"));
        assertTrue(actual.contains("张伟 (Wei Zhang)"));

        // Verify full FileConverterJobService batch execution for both vcf -> csv and vcf -> json
        byte[] vcfBytes = Files.readAllBytes(vcf);
        for (String tgt : List.of("csv", "json")) {
            MockMultipartFile mf = new MockMultipartFile("files", "contacts_all_scenarios.vcf", "text/vcard", vcfBytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat(tgt);
            BatchJob job = jobService.createJob(new MockMultipartFile[]{mf}, opts);

            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline) {
                var st = jobService.getJob(job.getJobId()).getStatus();
                if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
                Thread.sleep(25);
            }
            BatchJob done = jobService.getJob(job.getJobId());
            assertEquals(ConversionStatus.COMPLETED, done.getStatus(),
                    "Batch job failed for VCF -> " + tgt + ": " + done.getFiles().get(0).getErrorMessage());
        }
    }

    private Path fixturePath(String filename) {
        return Path.of("src/test/resources/fixtures/contacts", filename);
    }

    private static List<java.util.Map<String, String>> parseRfc4180Csv(String csv) {
        List<List<String>> rows = new java.util.ArrayList<>();
        List<String> row = new java.util.ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < csv.length(); i++) {
            char ch = csv.charAt(i);
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < csv.length() && csv.charAt(i + 1) == '"') {
                        cell.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    cell.append(ch);
                }
            } else {
                if (ch == '"') {
                    inQuotes = true;
                } else if (ch == ',') {
                    row.add(cell.toString());
                    cell.setLength(0);
                } else if (ch == '\n' || ch == '\r') {
                    if (ch == '\r' && i + 1 < csv.length() && csv.charAt(i + 1) == '\n') i++;
                    row.add(cell.toString());
                    cell.setLength(0);
                    if (!row.isEmpty()) rows.add(row);
                    row = new java.util.ArrayList<>();
                } else {
                    cell.append(ch);
                }
            }
        }
        if (cell.length() > 0 || !row.isEmpty()) {
            row.add(cell.toString());
            rows.add(row);
        }
        assertFalse(inQuotes, "Unclosed CSV quote detected");
        List<String> headers = rows.get(0);
        List<java.util.Map<String, String>> out = new java.util.ArrayList<>();
        for (int r = 1; r < rows.size(); r++) {
            var map = new java.util.LinkedHashMap<String, String>();
            for (int c = 0; c < headers.size(); c++) {
                map.put(headers.get(c), c < rows.get(r).size() ? rows.get(r).get(c) : "");
            }
            out.add(map);
        }
        return out;
    }
}
