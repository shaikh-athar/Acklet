package com.code.acklet.converter;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.converter.generator.*;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockMultipartFile;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Integration tests for ICS -> CSV, ICS -> JSON, and conversion matrix dropdown routing.
 */
class IcsConversionIntegrationTest {

    @TempDir
    Path tempDir;

    private ParserEngine parserEngine;
    private ConverterValidator validator;
    private FileConverterJobService jobService;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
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

        EngineRegistry engineRegistry = new EngineRegistry(objectMapper, List.of(
                new StructureEngines.StructureTxtEngine(baseStructureEngine), new PoiCsvEngine(), new JacksonEngine(), parserEngine));
        engineRegistry.init();

        jobService = new FileConverterJobService(properties, validator, structureAnalyzer, zipPacker, jodService, engineRegistry);
        jobService.init();
    }

    @AfterEach
    void tearDown() {
        jobService.shutdown();
    }

    @Test
    @DisplayName("ICS -> CSV matches expected golden output, enforces 21 columns, keeps embedded newlines/quotes, separates Due/End, and logs per-UID warnings")
    void icsToCsvMatchesGoldenAndLogsWarnings() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/calendar/calendar_all_scenarios.ics");
        Path expectedPath = Path.of("src/test/resources/fixtures/calendar/calendar_all_scenarios.expected.csv");
        Path output = tempDir.resolve("calendar_all_scenarios.csv");

        String rawIcs = Files.readString(input, StandardCharsets.UTF_8);
        assertTrue(rawIcs.contains("DESCRIPTION:Agenda item 1: Release readiness\\nAgenda item 2: Folded correctly \n and this continues"),
                "Test fixture must fold DESCRIPTION with a space at break and single leading space on continuation line");

        Logger logger = (Logger) LoggerFactory.getLogger(IcsConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            IcsConverter.IcsConversionReport report = IcsConverter.convertIcsToCsv(input, output);
            String actual = Files.readString(output, StandardCharsets.UTF_8).replace("\r\n", "\n");
            String expected = Files.readString(expectedPath, StandardCharsets.UTF_8).replace("\r\n", "\n");

            assertEquals(expected, actual);
            assertEquals(6, report.eventCount());
            assertEquals(1, report.todoCount());
            assertEquals(1, report.cancelledCount());
            assertEquals(1, report.overrideCount());

            // Verify new columns & formatting
            assertTrue(actual.startsWith("UID,Summary,Start,End,All-Day,Timezone,Location,Description,Status,Organizer,Attendees,Attendees Role,Attendees Status,Recurrence Rule,Recurrence ID,Exceptions,Alarm Trigger,Due,Priority,Percent Complete,DTSTAMP\n"));
            assertTrue(actual.contains("Q2 Launch, Review; Architecture & Ops"));
            assertTrue(actual.contains("Agenda item 1: Release readiness\nAgenda item 2: Folded correctly and this continues with \"\"quoted\"\" notes, C:\\docs\\plan and Unicode check."),
                    "CSV quoting must preserve embedded newlines and double-quote escaping");
            assertTrue(actual.contains("REQ-PARTICIPANT; ,ACCEPTED; "));
            assertTrue(actual.contains("-PT15M"));
            assertTrue(actual.contains("2026-06-10T09:00:00Z"));
            assertTrue(actual.contains("todo-release-005@acklet.example,Publish Release Notes,2026-06-20T10:00:00Z,,FALSE,UTC,,\"Verify CSV, JSON; and UTF-8 outputs.\",NEEDS-ACTION,,,,,,,,,2026-06-22T18:00:00Z,1,50,2026-06-19T09:00:00Z"),
                    "VTODO must keep End empty and populate Due, Priority, Percent Complete, and DTSTAMP");
            assertTrue(actual.contains("CANCELLED"));
            assertTrue(actual.contains("पटेल Rahul — ગુજરાતી தமிழ் हिंदी العربية 中文 🎉"));
            assertTrue(actual.contains("evt-empty-summary-004@acklet.example,,2026-06-14T08:00:00,,FALSE,,,Floating local time event with blank summary and no DTEND.,TENTATIVE"),
                    "Floating event row must leave Timezone empty in CSV even when calendar declares X-WR-TIMEZONE:Asia/Kolkata");

            List<String> warnMessages = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertFalse(warnMessages.isEmpty(), "Dropped ICS properties must log WARN");
            String joined = String.join(" | ", warnMessages);
            assertTrue(joined.contains("evt-sync-001@acklet.example") && joined.contains("CATEGORIES"));
            assertTrue(joined.contains("evt-sync-001@acklet.example") && joined.contains("X-CONFERENCE"));
            assertTrue(joined.contains("evt-sync-001@acklet.example") && joined.contains("VALARM.ACTION"));
            assertTrue(joined.contains("evt-sync-001@acklet.example") && joined.contains("VALARM.DESCRIPTION"));
            assertTrue(joined.contains("VTIMEZONE"));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("ICS -> JSON validates with Jackson, includes calendar metadata/VTIMEZONE, UTC offsets, floating/all-day rules, numeric VTODO fields, null empties, and RECURRENCE-ID linking")
    void icsToJsonMatchesGoldenAndValidatesStructure() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/calendar/calendar_all_scenarios.ics");
        Path expectedPath = Path.of("src/test/resources/fixtures/calendar/calendar_all_scenarios.expected.json");
        Path output = tempDir.resolve("calendar_all_scenarios.json");

        parserEngine.convert(input, output, "ics", "json", new ConversionOptions(), null);
        validator.validateOutputWithContent(input, output, "json");

        JsonNode actualNode = objectMapper.readTree(output.toFile());
        JsonNode expectedNode = objectMapper.readTree(expectedPath.toFile());
        assertEquals(expectedNode, actualNode);
        assertTrue(actualNode.isObject());

        // Top-level metadata & VTIMEZONE
        assertEquals("-//Acklet//Calendar Test Scenarios//EN", actualNode.get("prodid").asText());
        assertEquals("2.0", actualNode.get("version").asText());
        assertEquals("PUBLISH", actualNode.get("method").asText());
        assertEquals(1, actualNode.get("timezones").size());
        assertEquals("Asia/Kolkata", actualNode.get("timezones").get(0).get("tzid").asText());
        assertEquals("+0530", actualNode.get("timezones").get(0).get("standard").get(0).get("tzoffsetto").asText());

        JsonNode events = actualNode.get("events");
        assertTrue(events.isArray());
        assertEquals(7, events.size());

        // Event 0: Asia/Kolkata offset, folded description with space + quotes, attendees, alarm, categories, raw_properties
        JsonNode ev0 = events.get(0);
        assertEquals("Asia/Kolkata", ev0.get("timezone").asText());
        assertEquals("+05:30", ev0.get("utc_offset").asText());
        assertFalse(ev0.get("floating").asBoolean());
        assertTrue(ev0.get("description").asText().contains("correctly and this continues"));
        assertEquals("meet.acklet.example/q2", ev0.get("raw_properties").get("x-conference").asText());
        assertEquals("2026-05-20T08:00:00Z", ev0.get("dtstamp").asText());
        assertEquals("2026-05-20T08:00:00Z", ev0.get("raw_properties").get("dtstamp").asText());
        assertEquals("REQ-PARTICIPANT", ev0.get("attendees").get(0).get("role").asText());
        assertEquals("ACCEPTED", ev0.get("attendees").get(0).get("partstat").asText());
        assertTrue(ev0.get("attendees").get(1).get("role").isNull());

        // Event 1: All-day exclusive 2026-04-04 -> inclusive 2026-04-03
        JsonNode allday = events.get(1);
        assertTrue(allday.get("all_day").asBoolean());
        assertEquals("2026-04-03", allday.get("start").asText());
        assertEquals("2026-04-04", allday.get("end").asText());
        assertTrue(allday.get("end_exclusive").asBoolean());
        assertEquals("2026-04-03", allday.get("end_inclusive").asText());

        // Event 2 & 3: Recurring series + moved override linked bidirectionally by series_uid
        JsonNode recurring = events.get(2);
        JsonNode override = events.get(3);
        assertEquals("recurring-standup@acklet.example", recurring.get("uid").asText());
        assertEquals("recurring-standup@acklet.example", recurring.get("series_uid").asText());
        assertEquals("recurring-standup@acklet.example", override.get("uid").asText());
        assertEquals("recurring-standup@acklet.example", override.get("series_uid").asText());
        assertTrue(events.get(0).get("series_uid").isNull());
        assertEquals("2026-06-10T09:00:00Z", override.get("recurrence_id").asText());
        assertEquals("2026-06-10T09:00:00Z", override.get("original_start").asText());
        assertEquals("2026-06-10T11:00:00Z", override.get("moved_start").asText());
        assertEquals("FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5", recurring.get("rrule").asText());
        assertTrue(recurring.get("exdates").isArray());
        assertEquals(2, recurring.get("exdates").size());

        // Event 5: Floating local time, blank summary -> null, missing end -> null
        JsonNode floatingEv = events.get(5);
        assertTrue(floatingEv.get("floating").asBoolean());
        assertTrue(floatingEv.get("timezone").isNull());
        assertTrue(floatingEv.get("utc_offset").isNull());
        assertTrue(floatingEv.get("summary").isNull());
        assertTrue(floatingEv.get("end").isNull());

        // VTODO: due, numeric priority & percent_complete, null end
        JsonNode todo = events.get(6);
        assertEquals("VTODO", todo.get("type").asText());
        assertTrue(todo.get("end").isNull());
        assertEquals("2026-06-22T18:00:00Z", todo.get("due").asText());
        assertTrue(todo.get("priority").isNumber());
        assertEquals(1, todo.get("priority").asInt());
        assertTrue(todo.get("percent_complete").isNumber());
        assertEquals(50, todo.get("percent_complete").asInt());
    }

    @Test
    @DisplayName("ICS pipeline job succeeds end-to-end for CSV and JSON without UNSUPPORTED_PAIR errors")
    void icsEndToEndJobService() throws Exception {
        byte[] bytes = Files.readAllBytes(Path.of("src/test/resources/fixtures/calendar/calendar_all_scenarios.ics"));
        for (String target : List.of("csv", "json")) {
            MockMultipartFile mockFile = new MockMultipartFile("files", "calendar_all_scenarios.ics", "text/calendar", bytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat(target);
            BatchJob job = jobService.createJob(new MockMultipartFile[]{mockFile}, opts);

            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline) {
                var st = jobService.getJob(job.getJobId()).getStatus();
                if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
                Thread.sleep(25);
            }
            BatchJob done = jobService.getJob(job.getJobId());
            FileJobItem item = done.getFiles().get(0);
            assertEquals(ConversionStatus.COMPLETED, done.getStatus(), "ICS -> " + target + " failed: " + item.getErrorMessage());
            assertTrue(item.getConvertedSizeBytes() > 0);
        }
    }

    @Test
    @DisplayName("Invalid/empty ICS input throws descriptive error naming the file and reason")
    void invalidIcsNamesFileAndReason() throws Exception {
        Path badIcs = tempDir.resolve("broken_schedule.ics");
        Files.writeString(badIcs, "NOT A CALENDAR\nSUMMARY:Oops\n", StandardCharsets.UTF_8);

        ConversionException ex = assertThrows(ConversionException.class,
                () -> IcsConverter.convertIcsToCsv(badIcs, tempDir.resolve("out.csv")));
        assertTrue(ex.getMessage().contains("broken_schedule.ics"), ex.getMessage());
        assertTrue(ex.getMessage().contains("BEGIN:VCALENDAR"), ex.getMessage());

        Path emptyIcs = tempDir.resolve("empty_cal.ics");
        Files.writeString(emptyIcs, "BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR\n", StandardCharsets.UTF_8);
        ConversionException noEvt = assertThrows(ConversionException.class,
                () -> IcsConverter.convertIcsToJson(emptyIcs, tempDir.resolve("out.json"), objectMapper));
        assertTrue(noEvt.getMessage().contains("empty_cal.ics"), noEvt.getMessage());
        assertTrue(noEvt.getMessage().contains("VEVENT"), noEvt.getMessage());
    }

    @Test
    @DisplayName("Conversion registry and ConversionFormat expose exact 14-pair matrix outputs per input format")
    void matrixOutputsMatchSpecification() throws Exception {
        Map<String, Set<String>> expectedMatrix = Map.of(
                "srt", Set.of("vtt", "txt"),
                "vtt", Set.of("srt", "txt"),
                "vcf", Set.of("csv", "json"),
                "ics", Set.of("csv", "json"),
                "gpx", Set.of("geojson", "json", "csv"),
                "kml", Set.of("geojson", "json", "csv")
        );

        try (InputStream is = getClass().getResourceAsStream("/conversions.json")) {
            assertNotNull(is);
            List<Map<String, Object>> entries = objectMapper.readValue(is, new TypeReference<>() {});
            for (var entry : expectedMatrix.entrySet()) {
                String src = entry.getKey();
                Set<String> expectedTargets = entry.getValue();

                Set<String> registryTested = new HashSet<>();
                for (Map<String, Object> item : entries) {
                    if (src.equals(item.get("inputType")) && "tested".equals(item.get("status"))) {
                        registryTested.add(String.valueOf(item.get("outputType")));
                    }
                }
                assertEquals(expectedTargets, registryTested, "conversions.json tested targets mismatch for " + src);

                ConversionFormat fmt = ConversionFormat.fromExtension(src).orElseThrow();
                assertEquals(expectedTargets, fmt.getTargetExtensions(), "ConversionFormat targets mismatch for " + src);

                for (String tgt : expectedTargets) {
                    assertTrue(parserEngine.supports(src, tgt), "ParserEngine must support " + src + " -> " + tgt);
                }
            }
        }
    }
}
