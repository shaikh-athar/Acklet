package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.converter.queue.ConverterErrorMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("Semantic JSON -> ICS, GeoJSON, and VCF Conversion Tests")
class SemanticJsonConversionTest {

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

    // ── JSON -> ICS Tests ─────────────────────────────────────────────────────

    @Test
    @DisplayName("ICS: maps alternative synonyms, nested schedules, timezones, organizers, attendees, reminders, and extras")
    void icsAlternativeAndNestedMapping() throws Exception {
        String json = """
                {
                  "calendar_title": "Q4 Architecture Forum",
                  "payload": {
                    "schedule": {
                      "timezone": "America/New_York",
                      "sessions": [
                        {
                          "meeting_name": "Zero-Trust Review",
                          "begins_at": "2026-12-10T09:30:00",
                          "ends_at": "2026-12-10T10:45:00",
                          "venue": {
                            "name": "Boardroom Alpha",
                            "address": "350 Fifth Ave",
                            "city": "New York"
                          },
                          "meeting_purpose": "Finalize IAM policy and token rotation.",
                          "host_name": "Elena Rostova",
                          "host_email": "elena@acklet.com",
                          "participants": [
                            { "name": "Marcus Vance", "email": "marcus@acklet.com", "status": "accepted", "role": "chair" },
                            "dev@acklet.com"
                          ],
                          "reminder_minutes": 15,
                          "room_code": "NY-42B"
                        },
                        {
                          "event_title": "Ops Retro",
                          "scheduled_start": 1796990400,
                          "duration_minutes": 45,
                          "meeting_place": "Zoom Room 9",
                          "event_details": "Monthly incident postmortem",
                          "created_by": "Samir Patel",
                          "invitees": ["ops@acklet.com"],
                          "reminders": [{ "hours": 1, "method": "EMAIL", "message": "Prep metrics" }]
                        }
                      ]
                    }
                  }
                }
                """;
        Path out = runPipeline("forum.json", json, "ics");
        String ics = Files.readString(out, StandardCharsets.UTF_8);
        String unfoldedIcs = ics.replace("\r\n ", "");

        assertTrue(unfoldedIcs.contains("BEGIN:VCALENDAR\r\n"));
        assertTrue(unfoldedIcs.contains("SUMMARY:Zero-Trust Review\r\n"));
        assertTrue(unfoldedIcs.contains("DTSTART;TZID=America/New_York:20261210T093000\r\n"));
        assertTrue(unfoldedIcs.contains("DTEND;TZID=America/New_York:20261210T104500\r\n"));
        assertTrue(unfoldedIcs.contains("LOCATION:Boardroom Alpha\\, 350 Fifth Ave\\, New York\r\n"));
        assertTrue(unfoldedIcs.contains("DESCRIPTION:Finalize IAM policy and token rotation.\r\n"));
        assertTrue(unfoldedIcs.contains("ORGANIZER;CN=Elena Rostova:mailto:elena@acklet.com\r\n"));
        assertTrue(unfoldedIcs.contains("ATTENDEE;ROLE=CHAIR;PARTSTAT=ACCEPTED;CN=Marcus Vance:mailto:marcus@acklet.com\r\n"));
        assertTrue(unfoldedIcs.contains("ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:dev@acklet.com\r\n"));
        assertTrue(unfoldedIcs.contains("BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\n"));
        assertTrue(unfoldedIcs.contains("X-ACKLET-ROOM-CODE:NY-42B\r\n"));

        // Second event with Unix timestamp + duration
        assertTrue(unfoldedIcs.contains("SUMMARY:Ops Retro\r\n"));
        assertTrue(unfoldedIcs.contains("LOCATION:Zoom Room 9\r\n"));
        assertTrue(unfoldedIcs.contains("DESCRIPTION:Monthly incident postmortem\r\n"));
        assertTrue(unfoldedIcs.contains("ORGANIZER;CN=Samir Patel:mailto:samir.patel@acklet.invalid\r\n"));
        assertTrue(unfoldedIcs.contains("ACTION:EMAIL\r\nTRIGGER:-PT1H\r\n"));
        assertTrue(unfoldedIcs.contains("END:VCALENDAR\r\n"));
    }

    @Test
    @DisplayName("ICS: supports mixed naming conventions and split date/time inside deeply nested branches")
    void icsMixedConventionsAndSplitDate() throws Exception {
        String json = """
                [
                  { "subject": "Morning Standup", "event_date": "2026-12-03", "start_time": "09:00", "end_time": "09:20" },
                  { "meeting_name": "Release Cut", "scheduled_start": "2026-12-03T16:00:00Z", "scheduled_finish": "2026-12-03T17:00:00Z", "attendees": ["qa@acklet.com"] }
                ]
                """;
        Path out = runPipeline("mixed-events.json", json, "ics");
        String ics = Files.readString(out, StandardCharsets.UTF_8);

        assertTrue(ics.contains("SUMMARY:Morning Standup\r\n"));
        assertTrue(ics.contains("DTSTART:20261203T090000\r\n") || ics.contains("DTSTART:20261203T090000Z\r\n"));
        assertTrue(ics.contains("SUMMARY:Release Cut\r\n"));
        assertTrue(ics.contains("DTSTART:20261203T160000Z\r\n"));
        assertTrue(ics.contains("DTEND:20261203T170000Z\r\n"));
    }

    @Test
    @DisplayName("ICS: rejects ambiguous dates, missing required start time, inverted range, and non-calendar audit timestamps")
    void icsValidationAndAmbiguity() throws Exception {
        // 1. Ambiguous DD/MM vs MM/DD date
        ConversionException ambig = assertFailure("ambig-date.json",
                "{\"meeting_name\":\"Budget Call\",\"scheduled_start\":\"03/04/2026 10:00\"}", "ics");
        assertTrue(ambig.getMessage().contains("AMBIGUOUS_CALENDAR_DATE"));
        assertTrue(ambig.getMessage().contains("03/04/2026"));

        // 2. Event metadata present without required start date
        ConversionException missingStart = assertFailure("missing-start.json",
                "{\"event_title\":\"Strategy Sync\",\"venue_name\":\"Room 2\",\"participants\":[\"a@b.com\"]}", "ics");
        assertTrue(missingStart.getMessage().contains("INVALID_CALENDAR_EVENT"));
        assertTrue(missingStart.getMessage().contains("Strategy Sync"));

        // 3. End earlier than start
        ConversionException inverted = assertFailure("inverted-range.json",
                "{\"summary\":\"Broken Window\",\"begins_at\":\"2026-12-05T15:00:00Z\",\"ends_at\":\"2026-12-05T14:00:00Z\"}", "ics");
        assertTrue(inverted.getMessage().contains("INVALID_CALENDAR_EVENT"));

        // 4. Audit timestamps like exportedAt must NOT masquerade as calendar events
        ConversionException auditOnly = assertFailure("recovery.json",
                "{\"version\":1,\"exportedAt\":1793450000000,\"links\":[{\"code\":\"docs\",\"created_at\":\"2026-10-31T10:00:00Z\"}]}", "ics");
        assertTrue(auditOnly.getMessage().contains("NO_CALENDAR_EVENTS"));
    }

    // ── JSON -> GeoJSON Tests ─────────────────────────────────────────────────

    @Test
    @DisplayName("GeoJSON: detects alternative keys, nested coordinates, WKT, directional strings, and preserves sibling properties")
    void geoJsonAlternativeAndNestedMapping() throws Exception {
        String json = """
                {
                  "organization": {
                    "branches": [
                      {
                        "id": "branch-1",
                        "site_name": "Tokyo Hub",
                        "formatted_location": "1-1 Marunouchi, Chiyoda-ku, Tokyo",
                        "category": "HQ",
                        "geo": {
                          "lat_value": 35.6812,
                          "lng_value": 139.7671,
                          "elevation": 12
                        }
                      },
                      {
                        "location_title": "Manhattan Pier",
                        "street_address": "Pier 57, Hudson River",
                        "coordinates": {
                          "latitude_degrees": "40.7420° N",
                          "longitude_degrees": "74.0091° W"
                        }
                      },
                      {
                        "place_label": "Golden Gate Pavilion",
                        "position": [37.8199, -122.4783],
                        "full_address": "San Francisco, CA"
                      },
                      {
                        "name": "WKT Marker",
                        "point": "POINT(-0.1276 51.5072)"
                      }
                    ]
                  }
                }
                """;
        Path out = runPipeline("sites.json", json, "geojson");
        JsonNode root = objectMapper.readTree(out.toFile());
        assertEquals("FeatureCollection", root.path("type").asText());
        JsonNode features = root.path("features");
        assertEquals(4, features.size());

        // Feature 0: Tokyo
        JsonNode f0 = features.get(0);
        assertEquals("branch-1", f0.path("id").asText());
        assertEquals(139.7671, f0.path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(35.6812, f0.path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
        assertEquals(12.0, f0.path("geometry").path("coordinates").get(2).asDouble(), 0.0001);
        assertEquals("Tokyo Hub", f0.path("properties").path("site_name").asText());
        assertEquals("1-1 Marunouchi, Chiyoda-ku, Tokyo", f0.path("properties").path("formatted_location").asText());
        assertEquals("HQ", f0.path("properties").path("category").asText());

        // Feature 1: Directional decimal degree strings with N/W
        JsonNode f1 = features.get(1);
        assertEquals(-74.0091, f1.path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(40.7420, f1.path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
        assertEquals("Manhattan Pier", f1.path("properties").path("location_title").asText());

        // Feature 2: [-122.4783, 37.8199] safely disambiguated via |-122.4783| > 90
        JsonNode f2 = features.get(2);
        assertEquals(-122.4783, f2.path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(37.8199, f2.path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
        assertEquals("Golden Gate Pavilion", f2.path("properties").path("place_label").asText());

        // Feature 3: WKT POINT(lon lat)
        JsonNode f3 = features.get(3);
        assertEquals(-0.1276, f3.path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(51.5072, f3.path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
    }

    @Test
    @DisplayName("GeoJSON: rejects ambiguous unlabeled tuples inside [-90, 90], out-of-range coordinates, and single-axis records")
    void geoJsonValidationAndAmbiguity() throws Exception {
        // Unlabeled [40.71, -74.00] where BOTH lie within [-90, 90] -> must NOT guess
        ConversionException ambig = assertFailure("ambig-geo.json",
                "[{\"name\":\"Ambiguous Point\",\"position\":[40.7128,-74.0060]}]", "geojson");
        assertTrue(ambig.getMessage().contains("AMBIGUOUS_GEO_COORDINATES"));

        // Projected UTM / out-of-range latitude -> explicit error
        ConversionException oob = assertFailure("oob-geo.json",
                "[{\"site_name\":\"Broken\",\"northing\":4512345.0,\"easting\":585000.0}]", "geojson");
        assertTrue(oob.getMessage().contains("INVALID_GEO_COORDINATES"));

        // Latitude without longitude -> explicit error
        ConversionException half = assertFailure("half-geo.json",
                "[{\"site_name\":\"Half\",\"latitude_degrees\":48.8566}]", "geojson");
        assertTrue(half.getMessage().contains("INVALID_GEO_COORDINATES"));
    }

    // ── JSON -> VCF Tests ─────────────────────────────────────────────────────

    @Test
    @DisplayName("VCF: maps nested departments, alternative keys, multiple emails/phones/addresses, and round-trips")
    void vcfAlternativeNestedAndMultiValueMapping() throws Exception {
        String json = """
                {
                  "directory": {
                    "company_name": "Acklet Labs",
                    "departments": [
                      {
                        "department": "Platform Engineering",
                        "staff": [
                          {
                            "employee_full_name": "Dr. Priya Nair",
                            "given_name": "Priya",
                            "family_name": "Nair",
                            "prefix": "Dr.",
                            "work_email_address": "priya.nair@acklet.com",
                            "personal_email": "priya@home.org",
                            "office_phone_number": "+1-415-555-0199",
                            "mobile_contact": "+1-415-555-0122",
                            "designation": "Principal Architect",
                            "office_location": {
                              "street_address": "500 Market St",
                              "city": "San Francisco",
                              "state": "CA",
                              "postal_code": "94105",
                              "country": "USA"
                            },
                            "badge_id": "EMP-778"
                          }
                        ]
                      }
                    ]
                  }
                }
                """;
        Path out = runPipeline("directory.json", json, "vcf");
        String vcf = Files.readString(out, StandardCharsets.UTF_8);

        assertTrue(vcf.contains("BEGIN:VCARD\r\n"));
        assertTrue(vcf.contains("VERSION:3.0\r\n"));
        assertTrue(vcf.contains("FN:Dr. Priya Nair\r\n"));
        assertTrue(vcf.contains("N:Nair;Priya;;Dr.;\r\n"));
        assertTrue(vcf.contains("ORG:Acklet Labs;Platform Engineering\r\n"));
        assertTrue(vcf.contains("TITLE:Principal Architect\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET,WORK:priya.nair@acklet.com\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET,HOME:priya@home.org\r\n"));
        assertTrue(vcf.contains("TEL;TYPE=WORK,VOICE:+1-415-555-0199\r\n"));
        assertTrue(vcf.contains("TEL;TYPE=CELL:+1-415-555-0122\r\n"));
        assertTrue(vcf.contains("ADR;TYPE=WORK:;;500 Market St;San Francisco;CA;94105;USA\r\n"));
        assertTrue(vcf.contains("X-ACKLET-BADGE-ID:EMP-778\r\n"));
        assertTrue(vcf.contains("END:VCARD\r\n"));

        // Verify ParserEngine round-trips both emails & phones cleanly
        Path csvOut = tempDir.resolve("directory-roundtrip.csv");
        engineRegistry.findEngineFor("vcf", "csv").convert(out, csvOut, "vcf", "csv", new ConversionOptions(), null);
        String csv = Files.readString(csvOut, StandardCharsets.UTF_8);
        assertTrue(csv.contains("Dr. Priya Nair"));
        assertTrue(csv.contains("priya.nair@acklet.com; priya@home.org"));
        assertTrue(csv.contains("+1-415-555-0199; +1-415-555-0122"));
    }

    @Test
    @DisplayName("VCF: handles mixed conventions across multiple contacts and rejects malformed email / identity-less records")
    void vcfMixedConventionsAndValidation() throws Exception {
        String mixedJson = """
                [
                  {
                    "display_name": "Carlos Mendez",
                    "corporate_mail": "carlos@corp.io",
                    "contact_number": "+34 600 111 222",
                    "company": "Iberia Systems",
                    "job_title": "VP Product",
                    "work_address": "Paseo de la Castellana 10, Madrid"
                  },
                  {
                    "name": { "first": "Hana", "last": "Sato" },
                    "emails": [
                      { "type": "work", "value": "hana@studio.jp" },
                      { "type": "personal", "value": "hana@sato.jp" }
                    ],
                    "phones": [
                      { "type": "mobile", "number": "+81-90-1234-5678" }
                    ],
                    "street_address": "2-2-2 Shibuya",
                    "city": "Tokyo",
                    "postal_code": "150-0002",
                    "country": "Japan"
                  }
                ]
                """;
        Path out = runPipeline("mixed-contacts.json", mixedJson, "vcf");
        String vcf = Files.readString(out, StandardCharsets.UTF_8);

        assertEquals(2, vcf.split("BEGIN:VCARD", -1).length - 1);
        assertEquals(2, vcf.split("END:VCARD", -1).length - 1);
        assertTrue(vcf.contains("FN:Carlos Mendez\r\n"));
        assertTrue(vcf.contains("ADR;TYPE=WORK:;;Paseo de la Castellana 10\\, Madrid;;;;\r\n"));
        assertTrue(vcf.contains("FN:Hana Sato\r\n"));
        assertTrue(vcf.contains("N:Sato;Hana;;;\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET,WORK:hana@studio.jp\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET,HOME:hana@sato.jp\r\n"));
        assertTrue(vcf.contains("ADR;TYPE=HOME:;;2-2-2 Shibuya;Tokyo;;150-0002;Japan\r\n"));

        // Invalid email format rejected explicitly
        ConversionException badEmail = assertFailure("bad-email.json",
                "{\"employee_full_name\":\"Test User\",\"work_email_address\":\"not-an-email\"}", "vcf");
        assertTrue(badEmail.getMessage().contains("INVALID_CONTACT_RECORD"));

        // Batch item with contact metadata but missing identity -> rejected rather than silently dropped
        ConversionException missingId = assertFailure("missing-id.json",
                "[{\"full_name\":\"Alice\"},{\"designation\":\"Director\",\"work_address\":\"123 Wall St\"}]", "vcf");
        assertTrue(missingId.getMessage().contains("INVALID_CONTACT_RECORD"));
    }

    // ── Malformed JSON & Error Message Safety Tests ───────────────────────────

    @Test
    @DisplayName("Malformed and trailing-token JSON fails cleanly with line/column CORRUPTED_FILE message and safe mapper propagation")
    void malformedJsonAndErrorPropagation() throws Exception {
        ConversionException malformed = assertFailure("broken.json", "{\"summary\": \"Unclosed", "ics");
        assertTrue(malformed.getMessage().contains("CORRUPTED_FILE"));
        assertTrue(malformed.getMessage().contains("line"));
        assertFalse(malformed.getMessage().contains("fasterxml"));

        ConversionException trailing = assertFailure("trailing.json", "{\"lat\": 10, \"lon\": 20} garbage", "geojson");
        assertTrue(trailing.getMessage().contains("CORRUPTED_FILE"));

        ConversionException ambig = assertFailure("ambig.json",
                "{\"position\":[40.7128,-74.006]}", "geojson");
        String userMsg = ConverterErrorMapper.extractSafeUserMessage("AMBIGUOUS_GEO_COORDINATES", ambig);
        assertTrue(userMsg.contains("[40.7128, -74.006]"));
        assertFalse(userMsg.startsWith("AMBIGUOUS_GEO_COORDINATES:"));
    }

    // ── Cross-Domain & Random Keyword Value-Pattern Tests ─────────────────────

    @Test
    @DisplayName("JSON -> VCF: extracts organizer name, attendee emails, location, and metadata from calendar-structured JSON")
    void jsonCalendarPayloadToVcfExtractsAllContactsAndMetadata() throws Exception {
        String userJson = """
                {
                  "summary": "Acklet Calendar Conversion Test",
                  "start": "2026-12-05T10:30:00+05:30",
                  "end": "2026-12-05T11:30:00+05:30",
                  "location": "Conference Room 2, Ahmedabad",
                  "description": "Test whether Acklet detects calendar fields and preserves event details.",
                  "organizer": "Aarav Mehta",
                  "attendees": [
                    "nisha.shah@example.com",
                    "kabir.rao@example.com"
                  ],
                  "event_title": "Acklet Calendar Conversion Test",
                  "scheduled_start": "2026-12-05T10:30:00+05:30",
                  "scheduled_finish": "2026-12-05T11:30:00+05:30",
                  "venue_name": "Conference Room 2, Ahmedabad",
                  "meeting_purpose": "Test whether Acklet detects calendar fields and preserves event details."
                }
                """;
        Path out = runPipeline("calendar-to-vcf.json", userJson, "vcf");
        String vcf = Files.readString(out, StandardCharsets.UTF_8).replace("\r\n ", "");

        assertTrue(vcf.contains("BEGIN:VCARD\r\n"));
        assertTrue(vcf.contains("FN:Aarav Mehta\r\n"));
        assertTrue(vcf.contains("N:Mehta;Aarav;;;\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET:nisha.shah@example.com\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET:kabir.rao@example.com\r\n"));
        assertTrue(vcf.contains("ADR;TYPE=HOME:;;Conference Room 2\\, Ahmedabad;;;;\r\n"));
        assertTrue(vcf.contains("X-ACKLET-SUMMARY:Acklet Calendar Conversion Test\r\n"));
        assertTrue(vcf.contains("END:VCARD\r\n"));
    }

    @Test
    @DisplayName("JSON -> ICS, GeoJSON, VCF: value-pattern detection handles completely arbitrary/random JSON keys")
    void randomPersonalizedKeysAcrossAllThreeTargets() throws Exception {
        // 1. Random keys -> ICS
        String randomIcs = """
                {
                  "k_topic": "Design Architecture Workshop",
                  "k_t1": "2026-12-05T10:30:00Z",
                  "k_t2": "2026-12-05T12:00:00Z",
                  "k_invitee": ["nisha.shah@example.com"]
                }
                """;
        Path icsOut = runPipeline("random-ics.json", randomIcs, "ics");
        String ics = Files.readString(icsOut, StandardCharsets.UTF_8).replace("\r\n ", "");
        assertTrue(ics.contains("SUMMARY:Design Architecture Workshop\r\n"));
        assertTrue(ics.contains("DTSTART:20261205T103000Z\r\n"));
        assertTrue(ics.contains("DTEND:20261205T120000Z\r\n"));
        assertTrue(ics.contains("ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:nisha.shah@example.com\r\n"));

        // 2. Random keys -> GeoJSON (split directional strings + geo URI)
        String randomGeo = """
                [
                  { "field_title": "Sabarmati Front", "field_north": "23.0225° N", "field_east": "72.5714° E", "tag": "river" },
                  { "field_title": "Tower Geo URI", "field_uri": "geo:48.8584,2.2945" }
                ]
                """;
        Path geoOut = runPipeline("random-geo.json", randomGeo, "geojson");
        JsonNode geoRoot = objectMapper.readTree(geoOut.toFile());
        assertEquals(2, geoRoot.path("features").size());
        assertEquals(72.5714, geoRoot.path("features").get(0).path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(23.0225, geoRoot.path("features").get(0).path("geometry").path("coordinates").get(1).asDouble(), 0.0001);
        assertEquals(2.2945, geoRoot.path("features").get(1).path("geometry").path("coordinates").get(0).asDouble(), 0.0001);
        assertEquals(48.8584, geoRoot.path("features").get(1).path("geometry").path("coordinates").get(1).asDouble(), 0.0001);

        // 3. Random keys -> VCF
        String randomVcf = """
                {
                  "attr_alpha": "Riya Patel",
                  "attr_beta": "+91-98765-43210",
                  "attr_gamma": "riya.patel@acklet.com",
                  "attr_delta": "custom metadata note"
                }
                """;
        Path vcfOut = runPipeline("random-vcf.json", randomVcf, "vcf");
        String vcf = Files.readString(vcfOut, StandardCharsets.UTF_8).replace("\r\n ", "");
        assertTrue(vcf.contains("FN:Riya Patel\r\n"));
        assertTrue(vcf.contains("TEL;TYPE=CELL:+91-98765-43210\r\n"));
        assertTrue(vcf.contains("EMAIL;TYPE=INTERNET:riya.patel@acklet.com\r\n"));
        assertTrue(vcf.contains("X-ACKLET-ATTR-DELTA:custom metadata note\r\n"));
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private Path runPipeline(String filename, String jsonContent, String targetFormat) throws Exception {
        ConversionOptions options = new ConversionOptions();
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
                "Expected DONE for " + filename + " -> " + targetFormat + " but got " + item.getStatus() + ": " + item.getErrorMessage());
        assertNotNull(item.getOutputPath());
        assertTrue(Files.exists(item.getOutputPath()));
        assertTrue(Files.size(item.getOutputPath()) > 0);
        return item.getOutputPath();
    }

    private ConversionException assertFailure(String filename, String jsonContent, String targetFormat) throws Exception {
        Path src = tempDir.resolve(filename);
        Files.writeString(src, jsonContent, StandardCharsets.UTF_8);
        Path target = tempDir.resolve(filename + "." + targetFormat);
        ConversionEngine engine = engineRegistry.findEngineFor("json", targetFormat);
        assertNotNull(engine);
        return assertThrows(ConversionException.class,
                () -> engine.convert(src, target, "json", targetFormat, new ConversionOptions(), null));
    }
}
