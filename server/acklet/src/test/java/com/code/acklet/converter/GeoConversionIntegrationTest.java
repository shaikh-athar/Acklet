package com.code.acklet.converter;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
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
 * Integration tests for GPX and KML -> GeoJSON, JSON, and CSV conversions.
 */
class GeoConversionIntegrationTest {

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
    @DisplayName("GPX -> GeoJSON emits Point for single-point segments, aligned extensions with nulls, activity_type, metadata, point_names, and warnings")
    void gpxToGeoJson() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios.gpx");
        Path expectedPath = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios_gpx.expected.geojson");
        Path output = tempDir.resolve("geo_all_scenarios.geojson");

        Logger logger = (Logger) LoggerFactory.getLogger(GeoConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            GeoConverter.GeoConversionReport report = GeoConverter.convertGpxToGeoJson(input, output, objectMapper);
            validator.validateOutputWithContent(input, output, "geojson");

            JsonNode actual = objectMapper.readTree(output.toFile());
            JsonNode expected = objectMapper.readTree(expectedPath.toFile());
            assertEquals(expected, actual);
            assertEquals("FeatureCollection", actual.get("type").asText());
            assertEquals("1.1", actual.get("metadata").get("version").asText());
            assertEquals("Acklet GeoTest 1.0", actual.get("metadata").get("creator").asText());
            assertEquals(2, report.emptySegments());

            // Verify extreme bounds preserved & [lon, lat] order
            assertEquals(0.0, actual.get("features").get(1).get("geometry").get("coordinates").get(0).asDouble());
            assertEquals(90.0, actual.get("features").get(1).get("geometry").get("coordinates").get(1).asDouble());
            assertEquals(180.0, actual.get("features").get(2).get("geometry").get("coordinates").get(0).asDouble());

            // Route per-point names
            JsonNode routeFeat = actual.get("features").get(4);
            assertEquals("Sabarmati River Route", routeFeat.get("properties").get("name").asText());
            assertEquals(List.of("Bridge North", "Riverfront Gate"),
                    List.of(routeFeat.get("properties").get("point_names").get(0).asText(),
                            routeFeat.get("properties").get("point_names").get(1).asText()));

            // Track activity_type + aligned numeric heartrates & cadences
            JsonNode trkFeat = actual.get("features").get(5);
            assertEquals("running", trkFeat.get("properties").get("activity_type").asText());
            assertNull(trkFeat.get("properties").get("type"));
            assertEquals(4, trkFeat.get("properties").get("heartrates").size());
            assertTrue(trkFeat.get("properties").get("heartrates").get(0).isNumber());
            assertEquals(142, trkFeat.get("properties").get("heartrates").get(0).asInt());
            assertTrue(trkFeat.get("properties").get("heartrates").get(2).isNull());
            assertEquals(88, trkFeat.get("properties").get("cadences").get(0).asInt());
            assertTrue(trkFeat.get("properties").get("cadences").get(3).isNull());

            // Single-point segment emits Point (not a 2-point line)
            JsonNode singlePtFeat = actual.get("features").get(6);
            assertEquals("Point", singlePtFeat.get("geometry").get("type").asText());
            assertEquals(72.61, singlePtFeat.get("geometry").get("coordinates").get(0).asDouble());
            assertEquals(23.06, singlePtFeat.get("geometry").get("coordinates").get(1).asDouble());

            // Empty track has null geometry
            JsonNode emptyTrackFeat = actual.get("features").get(7);
            assertTrue(emptyTrackFeat.get("geometry").isNull());

            List<String> warns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertTrue(warns.stream().anyMatch(w -> w.contains("empty")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("1 point")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("no coordinate points")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("<ele>")));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("GPX -> JSON preserves namespace prefix, stores numeric hr/cad, and logs empty segment warnings")
    void gpxToJson() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios.gpx");
        Path expectedPath = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios_gpx.expected.json");
        Path output = tempDir.resolve("geo_all_scenarios.json");

        Logger logger = (Logger) LoggerFactory.getLogger(GeoConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            parserEngine.convert(input, output, "gpx", "json", new ConversionOptions(), null);
            validator.validateOutputWithContent(input, output, "json");

            JsonNode actual = objectMapper.readTree(output.toFile());
            assertEquals(objectMapper.readTree(expectedPath.toFile()), actual);

            JsonNode ext = actual.get("tracks").get(0).get("segments").get(0).get(0)
                    .get("extensions").get("gpxtpx:TrackPointExtension");
            assertNotNull(ext, "gpxtpx namespace prefix must be preserved");
            assertTrue(ext.get("gpxtpx:hr").isNumber());
            assertEquals(142, ext.get("gpxtpx:hr").asInt());
            assertTrue(ext.get("gpxtpx:cad").isNumber());
            assertEquals(88, ext.get("gpxtpx:cad").asInt());

            List<String> warns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertTrue(warns.stream().anyMatch(w -> w.contains("empty")));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("GPX -> CSV writes 13 columns (desc, sym, track_type, route_name, hr, cad, segment), blank empty-track row, and warns for dropped items")
    void gpxToCsv() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios.gpx");
        Path expectedPath = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios_gpx.expected.csv");
        Path output = tempDir.resolve("geo_all_scenarios_gpx.csv");

        Logger logger = (Logger) LoggerFactory.getLogger(GeoConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            parserEngine.convert(input, output, "gpx", "csv", new ConversionOptions(), null);
            String actualCsv = Files.readString(output, StandardCharsets.UTF_8).replace("\r\n", "\n");
            assertEquals(
                    Files.readString(expectedPath, StandardCharsets.UTF_8).replace("\r\n", "\n"),
                    actualCsv
            );
            assertTrue(actualCsv.startsWith("type,name,latitude,longitude,elevation,time,segment,route_name,track_type,desc,sym,heart_rate,cadence\n"));
            assertTrue(actualCsv.contains("Sabarmati River Route"));
            assertTrue(actualCsv.contains("हिंदी العربية 中文 start point,\"Flag, Blue\""));
            assertTrue(actualCsv.contains("track,Empty Trace Only,,,,,1,,,,,,"));

            List<String> warns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertTrue(warns.stream().anyMatch(w -> w.contains("skipped empty track segment")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("Empty Trace Only") && w.contains("blank coordinates")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("metadata") && w.contains("route.desc")));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("KML -> GeoJSON keeps no-geometry placemark with null geometry, keeps polygon holes, populates metadata.name and metadata.styles, and logs warning")
    void kmlToGeoJson() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios.kml");
        Path expectedPath = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios_kml.expected.geojson");
        Path output = tempDir.resolve("geo_all_scenarios_kml.geojson");

        Logger logger = (Logger) LoggerFactory.getLogger(GeoConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            GeoConverter.GeoConversionReport report = GeoConverter.convertKmlToGeoJson(input, output, objectMapper);
            validator.validateOutputWithContent(input, output, "geojson");

            JsonNode actual = objectMapper.readTree(output.toFile());
            assertEquals(objectMapper.readTree(expectedPath.toFile()), actual);
            assertEquals("Acklet KML Test Scenarios", actual.get("metadata").get("name").asText());
            assertNotNull(actual.get("metadata").get("styles").get("trailStyle"));
            assertEquals(5, actual.get("features").size(), "All 5 placemarks including no-geometry note must appear");
            assertEquals("Regions / Gujarat Heritage",
                    actual.get("features").get(0).get("properties").get("folder_path").asText());
            assertEquals(2, actual.get("features").get(2).get("geometry").get("coordinates").size(),
                    "Polygon must include outer ring + inner hole ring");
            assertEquals("Metadata Only Note", actual.get("features").get(4).get("properties").get("name").asText());
            assertTrue(actual.get("features").get(4).get("geometry").isNull());
            assertEquals(1, report.skippedNoGeometry());

            assertTrue(appender.list.stream().anyMatch(e -> e.getLevel() == Level.WARN
                    && e.getFormattedMessage().contains("Metadata Only Note")));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("KML -> JSON keeps metadata, stores each placemark once with folder_path (zero duplicates), preserves null-geometry placemark, and logs warning")
    void kmlToJson() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios.kml");
        Path expectedPath = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios_kml.expected.json");
        Path output = tempDir.resolve("geo_all_scenarios_kml.json");

        Logger logger = (Logger) LoggerFactory.getLogger(GeoConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            parserEngine.convert(input, output, "kml", "json", new ConversionOptions(), null);
            validator.validateOutputWithContent(input, output, "json");

            String jsonText = Files.readString(output, StandardCharsets.UTF_8);
            JsonNode actual = objectMapper.readTree(jsonText);
            assertEquals(objectMapper.readTree(expectedPath.toFile()), actual);
            assertEquals("Acklet KML Test Scenarios", actual.get("metadata").get("name").asText());
            assertNotNull(actual.get("metadata").get("styles").get("trailStyle"));
            assertEquals(5, actual.get("placemarks").size(), "All 5 placemarks must appear once in JSON placemarks list");
            assertEquals("Regions / Gujarat Heritage", actual.get("placemarks").get(0).get("folder_path").asText());
            assertNull(actual.get("folders").get(0).get("folders").get(0).get("placemarks"),
                    "Folder tree must not duplicate placemarks already stored in top-level placemarks");
            assertEquals(1, jsonText.split("पटेल Ashram Point", -1).length - 1,
                    "Styled placemark must appear exactly once in JSON output");
            assertEquals("Metadata Only Note", actual.get("placemarks").get(4).get("name").asText());
            assertTrue(actual.get("placemarks").get(4).get("geometry").isNull());
            assertTrue(appender.list.stream().anyMatch(e -> e.getLevel() == Level.WARN
                    && e.getFormattedMessage().contains("Metadata Only Note")));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("KML -> CSV exports 13 columns including holes, keeps no-geometry placemark row (5 rows matching GeoJSON/JSON), WKT GeometryCollection, and warns per dropped style")
    void kmlToCsv() throws Exception {
        Path input = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios.kml");
        Path expectedPath = Path.of("src/test/resources/fixtures/geo/geo_all_scenarios_kml.expected.csv");
        Path output = tempDir.resolve("geo_all_scenarios_kml.csv");

        Logger logger = (Logger) LoggerFactory.getLogger(GeoConverter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            parserEngine.convert(input, output, "kml", "csv", new ConversionOptions(), null);
            String actualCsv = Files.readString(output, StandardCharsets.UTF_8).replace("\r\n", "\n");
            assertEquals(
                    Files.readString(expectedPath, StandardCharsets.UTF_8).replace("\r\n", "\n"),
                    actualCsv
            );
            String[] csvLines = actualCsv.trim().split("\n");
            assertEquals(6, csvLines.length, "1 header + 5 placemark rows matching GeoJSON/JSON count");
            assertTrue(actualCsv.startsWith("type,name,longitude,latitude,coordinates,holes,description,folder_path,timestamp,timespan_begin,timespan_end,style_url,extended_data\n"));
            assertTrue(actualCsv.contains("GEOMETRYCOLLECTION (POINT (72.59 23.05), LINESTRING (72.59 23.05, 72.591 23.051))"));
            assertTrue(actualCsv.contains("72.5705,23.0205,50 72.5715,23.0205,50 72.5715,23.0215,50 72.5705,23.0215,50 72.5705,23.0205,50"),
                    "Polygon inner hole ring must be preserved in holes column");
            assertTrue(actualCsv.contains(",Metadata Only Note,,,,,Placemark without any geometry,,,,,,"),
                    "No-geometry placemark must appear as a CSV row with blank coordinate columns");

            List<String> warns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertTrue(warns.stream().anyMatch(w -> w.contains("Metadata Only Note")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("trailStyle")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("trailStyleMap")));
            assertTrue(warns.stream().anyMatch(w -> w.contains("Document.name") && w.contains("Document.description")));
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("GPX and KML end-to-end FileConverterJobService runs succeed for GeoJSON, JSON, and CSV")
    void geoEndToEndJobService() throws Exception {
        for (String ext : List.of("gpx", "kml")) {
            byte[] bytes = Files.readAllBytes(Path.of("src/test/resources/fixtures/geo/geo_all_scenarios." + ext));
            for (String target : List.of("geojson", "json", "csv")) {
                MockMultipartFile file = new MockMultipartFile("files", "geo_all_scenarios." + ext, "application/xml", bytes);
                ConversionOptions opts = new ConversionOptions();
                opts.setTargetFormat(target);
                BatchJob job = jobService.createJob(new MockMultipartFile[]{file}, opts);

                long deadline = System.currentTimeMillis() + 15_000;
                while (System.currentTimeMillis() < deadline) {
                    var st = jobService.getJob(job.getJobId()).getStatus();
                    if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
                    Thread.sleep(25);
                }
                BatchJob done = jobService.getJob(job.getJobId());
                FileJobItem item = done.getFiles().get(0);
                assertEquals(ConversionStatus.COMPLETED, done.getStatus(),
                        ext + " -> " + target + " failed: " + item.getErrorMessage());
                assertTrue(item.getConvertedSizeBytes() > 0);
            }
        }
    }

    @Test
    @DisplayName("Malformed or out-of-range GPX/KML inputs return descriptive errors naming the file and reason")
    void invalidGeoErrorsNameFileAndReason() throws Exception {
        Path badGpx = tempDir.resolve("bad_bounds.gpx");
        Files.writeString(badGpx, "<gpx version=\"1.1\"><wpt lat=\"95.5\" lon=\"10\"><name>Invalid</name></wpt></gpx>", StandardCharsets.UTF_8);

        ConversionException gpxEx = assertThrows(ConversionException.class,
                () -> GeoConverter.convertGpxToGeoJson(badGpx, tempDir.resolve("bad.geojson"), objectMapper));
        assertTrue(gpxEx.getMessage().contains("bad_bounds.gpx"), gpxEx.getMessage());
        assertTrue(gpxEx.getMessage().contains("out of bounds"), gpxEx.getMessage());

        Path malformedKml = tempDir.resolve("corrupt_map.kml");
        Files.writeString(malformedKml, "<kml><Document><Placemark><name>Unclosed", StandardCharsets.UTF_8);

        ConversionException kmlEx = assertThrows(ConversionException.class,
                () -> GeoConverter.convertKmlToGeoJson(malformedKml, tempDir.resolve("corrupt.geojson"), objectMapper));
        assertTrue(kmlEx.getMessage().contains("corrupt_map.kml"), kmlEx.getMessage());
        assertTrue(kmlEx.getMessage().contains("Malformed KML"), kmlEx.getMessage());
    }
}
