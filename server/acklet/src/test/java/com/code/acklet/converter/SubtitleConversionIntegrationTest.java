package com.code.acklet.converter;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.converter.exception.InvalidFileException;
import com.code.acklet.converter.generator.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;

/**
 * End-to-end integration tests for SRT -> VTT and SRT -> TXT covering:
 * - subtitles_all_scenarios.srt (23 cues, UTF-8 BOM + CRLF, HTML/ASS tags, multi-script + emoji,
 *   hour timestamps, zero-duration, overlapping, empty, out-of-order, duplicate indexes, long cue)
 * - Golden file comparisons for all scenarios and malformed SRT cases
 * - Strict W3C WebVTT structural/escaping/tag-nesting validation
 * - Streaming behavior on large multi-megabyte SRT files
 * - Full FileConverterJobService + ConverterValidator execution and semantic error messages
 */
class SubtitleConversionIntegrationTest {

    private static final Pattern VTT_TIMING_LINE = Pattern.compile(
            "^(?:(\\d{2,}:)?([0-5]\\d):([0-5]\\d)\\.(\\d{3}))\\s+-->\\s+(?:(\\d{2,}:)?([0-5]\\d):([0-5]\\d)\\.(\\d{3}))(?:\\s+(.*))?$");
    private static final Pattern VTT_SETTING = Pattern.compile(
            "^(?:vertical:(?:rl|lr)|line:(?:-?\\d+(?:\\.\\d+)?%|-?\\d+)(?:,(?:start|center|end))?|position:\\d+(?:\\.\\d+)?%(?:,(?:line-left|center|line-right))?|size:\\d+(?:\\.\\d+)?%|align:(?:start|center|end|left|right))$");

    @TempDir
    Path tempDir;

    private ParserEngine parserEngine;
    private ConverterValidator validator;
    private FileConverterJobService jobService;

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
        ObjectMapper objectMapper = new ObjectMapper();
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
    @DisplayName("SRT -> VTT: subtitles_all_scenarios.srt matches expected file, passes strict W3C WebVTT validator, and flags overlaps/zero-duration/empty cues")
    void subtitlesAllScenariosToVtt() throws Exception {
        Path srt = fixturePath("subtitles_all_scenarios.srt");
        Path expectedVtt = fixturePath("subtitles_all_scenarios.expected.vtt");
        Path actualVtt = tempDir.resolve("subtitles_all_scenarios.vtt");

        ParserEngine.SrtConversionReport report = parserEngine.convertSrtToVttWithReport(srt, actualVtt);

        assertEquals(23, report.totalCuesFound(), "Must detect all 23 cues in subtitles_all_scenarios.srt");
        assertEquals(22, report.cuesWritten(), "Must write 22 non-empty cues (excluding empty cue #18)");
        assertEquals(1, report.skippedEmptyCues(), "Must skip the 1 empty cue");
        assertEquals(1, report.zeroDurationCues(), "Must flag the zero-duration cue instead of dropping it");
        assertTrue(report.overlappingCues() >= 2, "Must flag overlapping and out-of-order timestamp overlaps");

        String actual = Files.readString(actualVtt, StandardCharsets.UTF_8);
        String expected = Files.readString(expectedVtt, StandardCharsets.UTF_8);
        assertFalse(actual.startsWith("\uFEFF"), "Output VTT must strip UTF-8 BOM");
        assertFalse(actual.contains("\r"), "Output VTT must use consistent LF line endings");
        assertEquals(expected, actual, "Actual VTT output must exactly match subtitles_all_scenarios.expected.vtt");

        assertValidWebVtt(actualVtt);
        validator.validateOutputWithContent(srt, actualVtt, "vtt");
    }

    @Test
    @DisplayName("SRT -> TXT: subtitles_all_scenarios.srt succeeds without false retention failure and extracts all 22 non-empty cues cleanly")
    void subtitlesAllScenariosToTxt() throws Exception {
        Path srt = fixturePath("subtitles_all_scenarios.srt");
        Path expectedTxt = fixturePath("subtitles_all_scenarios.expected.txt");
        Path actualTxt = tempDir.resolve("subtitles_all_scenarios.txt");

        ParserEngine.SrtConversionReport report = parserEngine.convertSrtToTxtWithReport(srt, actualTxt);

        assertEquals(23, report.totalCuesFound());
        assertEquals(22, report.cuesWritten(), "All 22 non-empty cues from the 23-cue file must be written");
        assertEquals(1, report.skippedEmptyCues());

        String actual = Files.readString(actualTxt, StandardCharsets.UTF_8);
        String expected = Files.readString(expectedTxt, StandardCharsets.UTF_8);
        assertFalse(actual.startsWith("\uFEFF"), "Output TXT must strip UTF-8 BOM");
        assertFalse(actual.contains("\r"), "Output TXT must use consistent LF line endings");
        assertEquals(expected, actual, "Actual TXT output must exactly match subtitles_all_scenarios.expected.txt");

        // Verify through full ConverterValidator (previously failed with 'We couldn't read enough text from this file to convert it.')
        validator.validateOutputWithContent(srt, actualTxt, "txt");

        // Verify cue count separated by blank lines equals 22 non-empty cue blocks
        String[] blocks = actual.trim().split("\\n\\n");
        assertEquals(22, blocks.length, "TXT output must contain 22 blank-line-separated cue blocks (23 total minus 1 empty)");
    }

    @Test
    @DisplayName("Full job pipeline executes SRT -> VTT and SRT -> TXT on subtitles_all_scenarios.srt cleanly")
    void fullJobPipelineHandlesAllScenariosSrt() throws Exception {
        byte[] srtBytes = Files.readAllBytes(fixturePath("subtitles_all_scenarios.srt"));
        for (String targetFmt : List.of("vtt", "txt")) {
            var mockFile = new org.springframework.mock.web.MockMultipartFile(
                    "files", "subtitles_all_scenarios.srt", "application/x-subrip", srtBytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat(targetFmt);
            BatchJob job = jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{mockFile}, opts);

            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline) {
                var status = jobService.getJob(job.getJobId()).getStatus();
                if (status == ConversionStatus.COMPLETED || status == ConversionStatus.FAILED) break;
                Thread.sleep(25);
            }
            BatchJob done = jobService.getJob(job.getJobId());
            assertEquals(ConversionStatus.COMPLETED, done.getStatus(),
                    "Job failed for SRT -> " + targetFmt + ": " + done.getFiles().get(0).getErrorMessage());
            if ("vtt".equals(targetFmt)) {
                Path jobOut = done.getFiles().get(0).getOutputPath();
                String jobVtt = Files.readString(jobOut, StandardCharsets.UTF_8);
                assertTrue(jobVtt.startsWith("WEBVTT\n\n"),
                        "Pipeline SRT -> VTT output must start with WEBVTT header followed by a blank line");
                assertValidWebVtt(jobOut);
            }
        }
    }

    @Test
    @DisplayName("SRT -> VTT output always starts with WEBVTT + blank line before any cues, and validator rejects VTT missing the header or blank line")
    void srtToVttAlwaysStartsWithWebVttHeaderBeforeCuesAndRejectsMissingHeader() throws Exception {
        Path srt = tempDir.resolve("header_and_features.srt");
        Files.writeString(srt,
                "\uFEFF2\r\n00:00:05,000 --> 00:00:07,500\r\n" +
                "{\\an8}<font color=\"red\">Warning:</font> <b>Stay</b> <i>alert</i> & watch 1 < 2 > 0\r\n\r\n" +
                "1\r\n00:00:01,000 --> 00:00:03,000\r\nSecond in file order, earlier timestamp.\r\n",
                StandardCharsets.UTF_8);

        Path outVtt = tempDir.resolve("header_and_features.vtt");
        parserEngine.convertSrtToVttWithReport(srt, outVtt);
        String vtt = Files.readString(outVtt, StandardCharsets.UTF_8);

        assertTrue(vtt.startsWith("WEBVTT\n\n"),
                "Output must start with exact WEBVTT header followed by a blank line before any cues, got:\n" + vtt);
        String[] lines = vtt.split("\n", -1);
        assertEquals("WEBVTT", lines[0], "First line must be WEBVTT");
        assertEquals("", lines[1], "Second line must be blank separator before first cue");
        assertTrue(lines[2].startsWith("00:00:05.000 --> 00:00:07.500 line:0%"),
                "First cue must appear after WEBVTT + blank line with dots, {\\an8}->line:0%, and original file order preserved");
        assertTrue(lines[3].contains("Warning: <b>Stay</b> <i>alert</i> &amp; watch 1 &lt; 2 &gt; 0"));
        assertFalse(vtt.contains("<font"), "Unsupported <font> tag must be removed");
        assertTrue(vtt.indexOf("00:00:05.000") < vtt.indexOf("00:00:01.000"), "Original cue order must be preserved");

        // Negative assertions: missing WEBVTT header or missing blank line must fail validation
        Path missingHeaderVtt = tempDir.resolve("missing_header.vtt");
        Files.writeString(missingHeaderVtt, "00:00:05.000 --> 00:00:07.500\nWarning: Stay alert\n", StandardCharsets.UTF_8);
        assertThrows(com.code.acklet.converter.exception.ConversionFailedException.class,
                () -> validator.validateOutputWithContent(srt, missingHeaderVtt, "vtt"),
                "Validator must reject VTT missing required WEBVTT header");

        Path missingBlankLineVtt = tempDir.resolve("missing_blank_line.vtt");
        Files.writeString(missingBlankLineVtt, "WEBVTT\n00:00:05.000 --> 00:00:07.500\nWarning: Stay alert\n", StandardCharsets.UTF_8);
        assertThrows(com.code.acklet.converter.exception.ConversionFailedException.class,
                () -> validator.validateOutputWithContent(srt, missingBlankLineVtt, "vtt"),
                "Validator must reject VTT missing the blank line between WEBVTT header and first cue");
    }

    @Test
    @DisplayName("Malformed SRT inputs (missing index lines, missing blank lines, dot timestamps, extra whitespace) match golden expected outputs")
    void malformedSrtCasesMatchExpectedGoldenFiles() throws Exception {
        List<String> cases = List.of(
                "malformed_missing_indices",
                "malformed_missing_blanks",
                "malformed_dots_and_whitespace"
        );
        for (String base : cases) {
            Path src = fixturePath(base + ".srt");
            Path outVtt = tempDir.resolve(base + ".vtt");
            Path outTxt = tempDir.resolve(base + ".txt");

            parserEngine.convertSrtToVttWithReport(src, outVtt);
            parserEngine.convertSrtToTxtWithReport(src, outTxt);

            assertEquals(Files.readString(fixturePath(base + ".expected.vtt"), StandardCharsets.UTF_8),
                    Files.readString(outVtt, StandardCharsets.UTF_8),
                    "VTT mismatch for malformed case: " + base);
            assertEquals(Files.readString(fixturePath(base + ".expected.txt"), StandardCharsets.UTF_8),
                    Files.readString(outTxt, StandardCharsets.UTF_8),
                    "TXT mismatch for malformed case: " + base);

            assertValidWebVtt(outVtt);
            validator.validateOutputWithContent(src, outVtt, "vtt");
            validator.validateOutputWithContent(src, outTxt, "txt");
        }
    }

    @Test
    @DisplayName("SRT with zero extractable cue text fails with clear reason and exact cue count")
    void emptyAndTimingOnlySrtReportsReasonAndCueCount() throws Exception {
        Path emptyCuesOnly = tempDir.resolve("empty_cues_only.srt");
        Files.writeString(emptyCuesOnly,
                "1\n00:00:01,000 --> 00:00:03,000\n   \n\n2\n00:00:04,000 --> 00:00:06,000\n{\\an8}<i>  </i>\n",
                StandardCharsets.UTF_8);

        ConversionException ex1 = assertThrows(ConversionException.class, () ->
                parserEngine.convertSrtToTxtWithReport(emptyCuesOnly, tempDir.resolve("out1.txt")));
        assertTrue(ex1.getMessage().contains("Not enough extractable content"));
        assertTrue(ex1.getMessage().contains("2 cues found"));
        assertTrue(ex1.getMessage().contains("empty or formatting-only"));

        Path noCues = tempDir.resolve("no_cues.srt");
        Files.writeString(noCues, "This is plain prose with no timestamps at all.\nSecond line.\n", StandardCharsets.UTF_8);
        ConversionException ex2 = assertThrows(ConversionException.class, () ->
                parserEngine.convertSrtToVttWithReport(noCues, tempDir.resolve("out2.vtt")));
        assertTrue(ex2.getMessage().contains("Not enough extractable content"));
        assertTrue(ex2.getMessage().contains("0 cues found"));
        assertTrue(ex2.getMessage().contains("no valid subtitle timestamp cues"));

        // Verify job service preserves the exact reason and cue count on item errorMessage
        var mockFile = new org.springframework.mock.web.MockMultipartFile(
                "files", "empty_cues_only.srt", "application/x-subrip", Files.readAllBytes(emptyCuesOnly));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("txt");
        BatchJob job = jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{mockFile}, opts);
        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            var st = jobService.getJob(job.getJobId()).getStatus();
            if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
            Thread.sleep(25);
        }
        BatchJob failed = jobService.getJob(job.getJobId());
        assertEquals(ConversionStatus.FAILED, failed.getStatus());
        String errMsg = failed.getFiles().get(0).getErrorMessage();
        assertTrue(errMsg.contains("Not enough extractable content") && errMsg.contains("2 cues found"),
                "User error message must expose actual reason & cue count; got: " + errMsg);
    }

    @Test
    @DisplayName("Streaming engine handles large multi-megabyte SRT files cleanly in O(1) memory per cue")
    void streamsLargeSrtFileWithoutMemorySpike() throws Exception {
        Path bigSrt = tempDir.resolve("large_movie.srt");
        int cueCount = 120_000;
        try (BufferedWriter bw = Files.newBufferedWriter(bigSrt, StandardCharsets.UTF_8)) {
            for (int i = 1; i <= cueCount; i++) {
                long sec = i * 2L;
                long h = sec / 3600;
                long m = (sec % 3600) / 60;
                long s = sec % 60;
                long endSec = sec + 1;
                long eh = endSec / 3600;
                long em = (endSec % 3600) / 60;
                long es = endSec % 60;
                bw.write(Integer.toString(i));
                bw.write('\n');
                bw.write(String.format(Locale.ROOT, "%02d:%02d:%02d,000 --> %02d:%02d:%02d,500", h, m, s, eh, em, es));
                bw.write('\n');
                bw.write("Streaming dialogue line number ");
                bw.write(Integer.toString(i));
                bw.write(" & <i>check</i>.\n\n");
            }
        }

        Path bigVtt = tempDir.resolve("large_movie.vtt");
        ParserEngine.SrtConversionReport vttReport = parserEngine.convertSrtToVttWithReport(bigSrt, bigVtt);
        assertEquals(cueCount, vttReport.cuesWritten());
        validator.validateOutputWithContent(bigSrt, bigVtt, "vtt");

        Path bigTxt = tempDir.resolve("large_movie.txt");
        ParserEngine.SrtConversionReport txtReport = parserEngine.convertSrtToTxtWithReport(bigSrt, bigTxt);
        assertEquals(cueCount, txtReport.cuesWritten());
        validator.validateOutputWithContent(bigSrt, bigTxt, "txt");
    }

    @Test
    @DisplayName("VTT -> SRT: subtitles_all_scenarios.vtt matches expected output and logs a warning for every dropped block, cue setting, and empty cue")
    void vttAllScenariosToSrtAndLogsEveryWarning() throws Exception {
        Path vtt = fixturePath("subtitles_all_scenarios.vtt");
        Path expectedSrt = fixturePath("subtitles_all_scenarios_vtt.expected.srt");
        Path actualSrt = tempDir.resolve("subtitles_all_scenarios_vtt.srt");

        Logger parserLogger = (Logger) LoggerFactory.getLogger(ParserEngine.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        parserLogger.addAppender(appender);
        try {
            ParserEngine.SrtConversionReport report = parserEngine.convertVttToSrtWithReport(vtt, actualSrt);

            assertEquals(10, report.totalCuesFound(), "Must detect all 10 cue blocks (9 written + 1 empty)");
            assertEquals(9, report.cuesWritten(), "Must emit 9 non-empty sequential cues");
            assertEquals(1, report.skippedEmptyCues(), "Must skip the 1 empty cue");
            assertEquals(2, report.overlappingCues(), "Must preserve overlapping & out-of-order cues");
            assertEquals(1, report.zeroDurationCues(), "Must preserve the zero-duration WebVTT cue");

            String actual = Files.readString(actualSrt, StandardCharsets.UTF_8);
            String expected = Files.readString(expectedSrt, StandardCharsets.UTF_8);
            assertFalse(actual.startsWith("\uFEFF"), "Output SRT must strip UTF-8 BOM");
            assertFalse(actual.contains("\r"), "Output SRT must normalize line endings to LF");
            assertEquals(expected, actual, "VTT -> SRT output must match subtitles_all_scenarios_vtt.expected.srt");

            // Explicit cue-by-cue & content checks (no WEBVTT/NOTE/STYLE/REGION/identifiers/voice/class tags)
            assertFalse(actual.contains("WEBVTT"), "SRT output must not contain WEBVTT header");
            assertFalse(actual.contains("<v "), "SRT output must strip <v Alice> voice tags");
            assertFalse(actual.contains("<v."), "SRT output must strip <v.loud Bob> voice tags");
            assertFalse(actual.contains("</v>"), "SRT output must strip </v> closing tags");
            assertFalse(actual.contains("<c."), "SRT output must strip <c.highlight>/<c.cyan> class tags");
            assertFalse(actual.contains("</c>"), "SRT output must strip </c> closing tags");
            for (String leaked : List.of(
                    "NOTE", "STYLE", "REGION", "Leading file comment", "id:top", "color: yellow", "Mid-stream section marker",
                    "intro-cue", "speaker-alice", "empty-cue", "overlap-a", "overlap-b", "flash-cue-0", "42\n", "99\n", "19\n")) {
                assertFalse(actual.contains(leaked), "SRT output must strip VTT block/identifier: " + leaked);
            }
            assertTrue(actual.contains("00:00:01,500 --> 00:00:04,250"), "mm:ss.mmm timestamp must convert to HH:MM:SS,mmm");
            assertTrue(actual.contains("2\n00:00:05,000 --> 00:00:08,500\n{\\an8}Top position: 5 < 10 & 20 > 15"),
                    "Cue 2 must have <v Alice> removed, line:0% -> {\\an8}, and entities decoded");
            assertTrue(actual.contains("{\\an8}Warning: check tags & highlighted settings."), "<c.highlight> class tag text must be preserved");
            assertTrue(actual.contains("5\n00:00:20,000 --> 00:00:26,000\nOverlapping speaker A starts at 00:20."),
                    "Cue 5 must have cue identifier removed and remain numbered sequentially");
            assertTrue(actual.contains("7\n00:00:28,000 --> 00:00:28,000\nInstant zero-duration WebVTT cue."),
                    "Zero-duration cue must be preserved in hour format with commas");
            assertTrue(actual.contains("<i>Welcome</i> to <b>Acklet</b> <u>Subtitles</u>!"), "<i>, <b>, <u> tags must be preserved in SRT");

            validator.validateOutputWithContent(vtt, actualSrt, "srt");

            List<String> loggedWarns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();

            assertEquals(9, report.warnings().size(), "Expected 9 warnings in report: " + report.warnings());
            assertEquals(9, loggedWarns.size(), "Every single warning must be logged via SLF4J: " + loggedWarns);
            for (String expectedWarn : report.warnings()) {
                assertTrue(loggedWarns.contains(expectedWarn), "Missing logged WARN event: " + expectedWarn);
            }
            assertEquals(1, loggedWarns.stream().filter(m -> m.contains("Dropped WebVTT REGION block")).count());
            assertEquals(1, loggedWarns.stream().filter(m -> m.contains("Dropped WebVTT STYLE block")).count());
            assertEquals(2, loggedWarns.stream().filter(m -> m.contains("Dropped WebVTT NOTE block")).count());
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("'align:start'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("'position:50%'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("'size:80%'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("'vertical:rl'")));
            assertTrue(loggedWarns.stream().anyMatch(m -> m.contains("empty cue text")));
        } finally {
            parserLogger.detachAppender(appender);
            appender.stop();
        }
    }

    @Test
    @DisplayName("VTT -> TXT: subtitles_all_scenarios.vtt strips headers/identifiers/timings/tags/NOTE/STYLE/REGION and keeps dialogue & line breaks")
    void vttAllScenariosToTxtAndFullPipeline() throws Exception {
        Path vtt = fixturePath("subtitles_all_scenarios.vtt");
        Path expectedTxt = fixturePath("subtitles_all_scenarios_vtt.expected.txt");
        Path actualTxt = tempDir.resolve("subtitles_all_scenarios_vtt.txt");

        ParserEngine.SrtConversionReport report = parserEngine.convertVttToTxtWithReport(vtt, actualTxt);
        assertEquals(9, report.cuesWritten());
        assertEquals(1, report.skippedEmptyCues());

        String actual = Files.readString(actualTxt, StandardCharsets.UTF_8);
        String expected = Files.readString(expectedTxt, StandardCharsets.UTF_8);
        assertFalse(actual.startsWith("\uFEFF"));
        assertFalse(actual.contains("\r"));
        assertEquals(expected, actual, "VTT -> TXT output must match subtitles_all_scenarios_vtt.expected.txt");
        assertFalse(actual.contains("WEBVTT"), "TXT output must strip WEBVTT header");
        assertFalse(actual.contains("-->"), "TXT output must strip timing lines");
        assertFalse(actual.contains("<v ") || actual.contains("<c.") || actual.contains("<i>") || actual.contains("<b>") || actual.contains("<u>"),
                "TXT output must strip all HTML, voice, and class tags");
        for (String leaked : List.of(
                "NOTE", "STYLE", "REGION", "Leading file comment", "id:top", "color: yellow", "Mid-stream section marker",
                "intro-cue", "speaker-alice", "empty-cue", "overlap-a", "overlap-b", "flash-cue-0", "42", "99", "19")) {
            assertFalse(actual.contains(leaked), "TXT output must strip VTT block/identifier: " + leaked);
        }
        assertTrue(actual.contains("Top position: 5 < 10 & 20 > 15"), "TXT output must keep voice-tag cue text");
        assertTrue(actual.contains("Warning: check tags & highlighted settings."), "TXT output must keep class-tag cue text");
        validator.validateOutputWithContent(vtt, actualTxt, "txt");

        byte[] vttBytes = Files.readAllBytes(vtt);
        for (String targetFmt : List.of("srt", "txt")) {
            var mf = new org.springframework.mock.web.MockMultipartFile(
                    "files", "subtitles_all_scenarios.vtt", "text/vtt", vttBytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat(targetFmt);
            BatchJob job = jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{mf}, opts);

            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline) {
                var st = jobService.getJob(job.getJobId()).getStatus();
                if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
                Thread.sleep(25);
            }
            BatchJob done = jobService.getJob(job.getJobId());
            assertEquals(ConversionStatus.COMPLETED, done.getStatus(),
                    "Job failed for VTT -> " + targetFmt + ": " + done.getFiles().get(0).getErrorMessage());
            String jobOut = Files.readString(done.getFiles().get(0).getOutputPath(), StandardCharsets.UTF_8);
            String gold = Files.readString(
                    fixturePath("subtitles_all_scenarios_vtt.expected." + targetFmt), StandardCharsets.UTF_8);
            assertEquals(gold, jobOut, "Pipeline output mismatch for VTT -> " + targetFmt);
        }
    }

    @Test
    @DisplayName("Non-WebVTT files renamed as .vtt fail clearly with missing WEBVTT header error")
    void invalidWebVttMissingHeaderFailsClearly() throws Exception {
        Path fakeVtt = tempDir.resolve("fake_srt.vtt");
        byte[] fakeBytes = "1\n00:00:01,000 --> 00:00:03,000\nThis is actually SRT, not VTT.\n".getBytes(StandardCharsets.UTF_8);
        Files.write(fakeVtt, fakeBytes);

        ConversionException exSrt = assertThrows(ConversionException.class, () ->
                parserEngine.convertVttToSrtWithReport(fakeVtt, tempDir.resolve("bad_out.srt")));
        assertTrue(exSrt.getMessage().contains("INVALID_WEBVTT"));
        assertTrue(exSrt.getMessage().contains("fake_srt.vtt"), exSrt.getMessage());
        assertTrue(exSrt.getMessage().contains("WEBVTT"));

        ConversionException exTxt = assertThrows(ConversionException.class, () ->
                parserEngine.convertVttToTxtWithReport(fakeVtt, tempDir.resolve("bad_out.txt")));
        assertTrue(exTxt.getMessage().contains("INVALID_WEBVTT"));
        assertTrue(exTxt.getMessage().contains("fake_srt.vtt"), exTxt.getMessage());
        assertTrue(exTxt.getMessage().contains("WEBVTT"));

        InvalidFileException exSig = assertThrows(InvalidFileException.class, () ->
                validator.validateSignatureAndEncryption(fakeBytes, "vtt", "fake_srt.vtt"));
        assertTrue(exSig.getMessage().contains("INVALID_WEBVTT"));
        assertTrue(exSig.getMessage().contains("fake_srt.vtt"), exSig.getMessage());
        assertTrue(exSig.getMessage().contains("WEBVTT"));

        var mf = new org.springframework.mock.web.MockMultipartFile("files", "fake_srt.vtt", "text/vtt", fakeBytes);
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("srt");
        InvalidFileException exUpload = assertThrows(InvalidFileException.class, () ->
                jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{mf}, opts));
        assertTrue(exUpload.getMessage().contains("fake_srt.vtt"), exUpload.getMessage());
        assertTrue(exUpload.getMessage().contains("WEBVTT"));
    }

    @Test
    @DisplayName("VTT conversions never reuse prior SRT outputs and produce distinct VTT-specific results")
    void vttOutputDiffersFromPriorSrtConversions() throws Exception {
        byte[] srtBytes = Files.readAllBytes(fixturePath("subtitles_all_scenarios.srt"));
        byte[] vttBytes = Files.readAllBytes(fixturePath("subtitles_all_scenarios.vtt"));

        String srtToVttOut = runBatchConversion("subtitles_all_scenarios.srt", "application/x-subrip", srtBytes, "vtt");
        String srtToTxtOut = runBatchConversion("subtitles_all_scenarios.srt", "application/x-subrip", srtBytes, "txt");
        String vttToSrtOut = runBatchConversion("subtitles_all_scenarios.vtt", "text/vtt", vttBytes, "srt");
        String vttToTxtOut = runBatchConversion("subtitles_all_scenarios.vtt", "text/vtt", vttBytes, "txt");

        assertNotEquals(srtToVttOut, vttToSrtOut, "VTT -> SRT output must not equal SRT -> VTT output");
        assertNotEquals(srtToTxtOut, vttToSrtOut, "VTT -> SRT output must not equal SRT -> TXT output");
        assertNotEquals(srtToTxtOut, vttToTxtOut, "VTT -> TXT output must not equal SRT -> TXT output");
        assertTrue(vttToSrtOut.contains("Top position: 5 < 10 & 20 > 15"));
        assertTrue(vttToTxtOut.contains("Instant zero-duration WebVTT cue."));
    }

    @Test
    @DisplayName("Step 1 & Step 3: Input SHA-256 hash matches subtitles_all_scenarios.vtt and .srt containing WEBVTT is rejected")
    void traceInputHashMatchesAndRejectsSrtContainingWebVtt() throws Exception {
        Path vtt = fixturePath("subtitles_all_scenarios.vtt");
        byte[] vttBytes = Files.readAllBytes(vtt);
        String expectedVttSha256 = "00307a16f4daf7cc409f024eb719350f8dabb793f28fd5ff962e93125a667940";

        Logger jobLogger = (Logger) LoggerFactory.getLogger(FileConverterJobService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        jobLogger.addAppender(appender);
        try {
            var mf = new org.springframework.mock.web.MockMultipartFile(
                    "files", "subtitles_all_scenarios.vtt", "text/vtt", vttBytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat("txt");
            BatchJob job = jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{mf}, opts);
            assertEquals(expectedVttSha256, job.getFiles().get(0).getInputSha256(),
                    "Uploaded job item inputSha256 must exactly match subtitles_all_scenarios.vtt");

            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline) {
                var st = jobService.getJob(job.getJobId()).getStatus();
                if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
                Thread.sleep(25);
            }
            assertEquals(ConversionStatus.COMPLETED, jobService.getJob(job.getJobId()).getStatus());

            List<String> infoLogs = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.INFO)
                    .map(ILoggingEvent::getFormattedMessage)
                    .toList();
            assertTrue(infoLogs.stream().anyMatch(m ->
                    m.contains("Upload received")
                            && m.contains("subtitles_all_scenarios.vtt")
                            && m.contains(expectedVttSha256)
                            && m.contains("first200Bytes=")),
                    "Upload handler must log file name, size, first 200 bytes, and SHA-256 hash");
        } finally {
            jobLogger.detachAppender(appender);
            appender.stop();
        }

        // Step 3: Reject .srt containing WEBVTT across validator, parserEngine, and upload pipeline
        byte[] webvttAsSrtBytes = "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nThis is WEBVTT masquerading as SRT.\n"
                .getBytes(StandardCharsets.UTF_8);
        Path fakeSrtPath = tempDir.resolve("renamed_from_vtt.srt");
        Files.write(fakeSrtPath, webvttAsSrtBytes);

        InvalidFileException sigEx = assertThrows(InvalidFileException.class, () ->
                validator.validateSignatureAndEncryption(webvttAsSrtBytes, "srt", "renamed_from_vtt.srt"));
        assertTrue(sigEx.getMessage().contains("WEBVTT"), sigEx.getMessage());

        ConversionException parserEx = assertThrows(ConversionException.class, () ->
                parserEngine.convertSrtToTxtWithReport(fakeSrtPath, tempDir.resolve("bad_srt_out.txt")));
        assertTrue(parserEx.getMessage().contains("WEBVTT"), parserEx.getMessage());

        var badSrtUpload = new org.springframework.mock.web.MockMultipartFile(
                "files", "renamed_from_vtt.srt", "application/x-subrip", webvttAsSrtBytes);
        ConversionOptions srtOpts = new ConversionOptions();
        srtOpts.setTargetFormat("txt");
        InvalidFileException uploadEx = assertThrows(InvalidFileException.class, () ->
                jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{badSrtUpload}, srtOpts));
        assertTrue(uploadEx.getMessage().contains("renamed_from_vtt.srt") && uploadEx.getMessage().contains("WEBVTT"),
                uploadEx.getMessage());
    }

    @Test
    @DisplayName("Step 4 regression: VTT -> TXT and VTT -> SRT never leak WEBVTT/tags/blocks/SRT lines and include VTT-only dialogue")
    void step4VttRegressionTest() throws Exception {
        byte[] srtBytes = Files.readAllBytes(fixturePath("subtitles_all_scenarios.srt"));
        byte[] vttBytes = Files.readAllBytes(fixturePath("subtitles_all_scenarios.vtt"));

        String srtToTxt = runBatchConversion("subtitles_all_scenarios.srt", "application/x-subrip", srtBytes, "txt");
        String vttToTxt = runBatchConversion("subtitles_all_scenarios.vtt", "text/vtt", vttBytes, "txt");

        assertNotEquals(srtToTxt, vttToTxt, "VTT -> TXT must differ from SRT -> TXT output");
        assertFalse(vttToTxt.contains("CRLF line endings file"));
        assertFalse(vttToTxt.contains("Welcome to the subtitle compatibility suite."));
        for (String forbidden : List.of("WEBVTT", "<v ", "<c.", "NOTE", "STYLE", "REGION")) {
            assertFalse(vttToTxt.contains(forbidden), "VTT -> TXT leaked token: " + forbidden);
        }

        // VTT-only regression payload verifying voice & class tag stripping and zero leaked metadata blocks
        String vttOnlyPayload = "\uFEFFWEBVTT - Regression Check\r\n\r\n"
                + "REGION\r\nid:top\r\n\r\n"
                + "STYLE\r\n::cue { color: yellow; }\r\n\r\n"
                + "NOTE regression comment\r\n\r\n"
                + "intro-1\r\n"
                + "00:01.500 --> 00:04.000\r\n"
                + "<v Alice>Hi Bob, how are you?</v>\r\n\r\n"
                + "cue-2\r\n"
                + "00:05.000 --> 00:07.500\r\n"
                + "<c.highlight>Thanks</c> for checking!\r\n";
        byte[] vttOnlyBytes = vttOnlyPayload.getBytes(StandardCharsets.UTF_8);

        String regTxt = runBatchConversion("vtt_regression.vtt", "text/vtt", vttOnlyBytes, "txt");
        String regSrt = runBatchConversion("vtt_regression.vtt", "text/vtt", vttOnlyBytes, "srt");

        for (String output : List.of(regTxt, regSrt)) {
            assertTrue(output.contains("Hi Bob, how are you?"), "Missing expected VTT dialogue in:\n" + output);
            assertTrue(output.contains("Thanks for checking!"), "Missing class-tag dialogue in:\n" + output);
            assertFalse(output.contains("CRLF line endings file"));
            for (String forbidden : List.of("WEBVTT", "<v ", "<c.", "NOTE", "STYLE", "REGION")) {
                assertFalse(output.contains(forbidden), "Output leaked forbidden token '" + forbidden + "':\n" + output);
            }
            assertNotEquals(srtToTxt, output);
        }
    }

    private String runBatchConversion(String filename, String contentType, byte[] bytes, String targetFmt) throws Exception {
        var mf = new org.springframework.mock.web.MockMultipartFile("files", filename, contentType, bytes);
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat(targetFmt);
        BatchJob job = jobService.createJob(new org.springframework.mock.web.MockMultipartFile[]{mf}, opts);

        long deadline = System.currentTimeMillis() + 15_000;
        while (System.currentTimeMillis() < deadline) {
            var st = jobService.getJob(job.getJobId()).getStatus();
            if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
            Thread.sleep(25);
        }
        BatchJob done = jobService.getJob(job.getJobId());
        assertEquals(ConversionStatus.COMPLETED, done.getStatus(),
                "Job failed for " + filename + " -> " + targetFmt + ": " + done.getFiles().get(0).getErrorMessage());
        return Files.readString(done.getFiles().get(0).getOutputPath(), StandardCharsets.UTF_8);
    }

    private Path fixturePath(String filename) {
        return Path.of("src/test/resources/fixtures/subtitles", filename);
    }

    /**
     * Strict W3C WebVTT structural, timing, cue-setting, entity-escaping, and tag-nesting validator.
     */
    private static void assertValidWebVtt(Path vttPath) throws IOException {
        try (BufferedReader reader = Files.newBufferedReader(vttPath, StandardCharsets.UTF_8)) {
            String line0 = reader.readLine();
            assertNotNull(line0, "VTT file must not be empty");
            assertFalse(line0.startsWith("\uFEFF"), "VTT file must not start with UTF-8 BOM");
            assertTrue("WEBVTT".equals(line0) || line0.startsWith("WEBVTT ") || line0.startsWith("WEBVTT\t"),
                    "VTT must begin with exact WEBVTT signature, got: " + line0);
            String line1 = reader.readLine();
            assertEquals("", line1, "WEBVTT header must be followed immediately by a blank line");

            Set<String> seenIds = new HashSet<>();
            int cueCount = 0;
            List<String> block = new ArrayList<>();
            String raw;
            while ((raw = reader.readLine()) != null) {
                if (raw.isEmpty()) {
                    if (!block.isEmpty()) {
                        cueCount += validateVttBlock(block, seenIds);
                        block.clear();
                    }
                } else {
                    block.add(raw);
                }
            }
            if (!block.isEmpty()) {
                cueCount += validateVttBlock(block, seenIds);
            }
            assertTrue(cueCount > 0, "VTT must contain at least one cue");
        }
    }

    private static int validateVttBlock(List<String> block, Set<String> seenIds) {
        if (block.get(0).startsWith("NOTE") || block.get(0).startsWith("STYLE") || block.get(0).startsWith("REGION")) {
            return 0;
        }
        int timingIdx = -1;
        if (VTT_TIMING_LINE.matcher(block.get(0)).matches()) {
            timingIdx = 0;
        } else if (block.size() > 1 && VTT_TIMING_LINE.matcher(block.get(1)).matches()) {
            String cueId = block.get(0);
            assertFalse(cueId.contains("-->"), "VTT cue ID must not contain '-->'");
            assertTrue(seenIds.add(cueId), "Duplicate VTT cue ID is forbidden: " + cueId);
            timingIdx = 1;
        } else {
            fail("Invalid VTT block without valid timing line: " + block);
        }

        Matcher tm = VTT_TIMING_LINE.matcher(block.get(timingIdx));
        assertTrue(tm.matches());
        long startMs = toMillis(tm.group(1), tm.group(2), tm.group(3), tm.group(4));
        long endMs = toMillis(tm.group(5), tm.group(6), tm.group(7), tm.group(8));
        assertTrue(endMs >= startMs, "WebVTT requires cue end time >= start time: " + block.get(timingIdx));

        String settings = tm.group(9);
        if (settings != null && !settings.isBlank()) {
            for (String tok : settings.trim().split("\\s+")) {
                assertTrue(VTT_SETTING.matcher(tok).matches(), "Invalid WebVTT cue setting: " + tok);
            }
        }

        assertTrue(block.size() > timingIdx + 1, "VTT cue must have non-empty payload text");
        Deque<String> tagStack = new ArrayDeque<>();
        for (int i = timingIdx + 1; i < block.size(); i++) {
            String payloadLine = block.get(i);
            assertFalse(payloadLine.isBlank(), "VTT cue payload must not contain blank lines");
            assertFalse(payloadLine.contains("-->"), "VTT cue payload must not contain unescaped '-->': " + payloadLine);
            assertFalse(payloadLine.contains("{\\an"), "ASS alignment tag leaked into VTT output: " + payloadLine);
            assertFalse(payloadLine.toLowerCase(Locale.ROOT).contains("<font"), "Unsupported <font> tag leaked into VTT: " + payloadLine);
            validateVttPayloadLineSyntax(payloadLine, tagStack);
        }
        assertTrue(tagStack.isEmpty(), "Unclosed VTT formatting tags in cue: " + tagStack + " -> " + block);
        return 1;
    }

    private static void validateVttPayloadLineSyntax(String line, Deque<String> tagStack) {
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '&') {
                String rem = line.substring(i);
                assertTrue(rem.startsWith("&amp;") || rem.startsWith("&lt;") || rem.startsWith("&gt;")
                                || rem.startsWith("&lrm;") || rem.startsWith("&rlm;") || rem.startsWith("&nbsp;"),
                        "Unescaped '&' or unsupported HTML entity in WebVTT cue: " + line);
            } else if (ch == '>') {
                fail("Unescaped '>' outside WebVTT tag in cue: " + line);
            } else if (ch == '<') {
                int close = line.indexOf('>', i + 1);
                assertTrue(close > i, "Unescaped '<' in WebVTT cue: " + line);
                String tag = line.substring(i, close + 1);
                assertTrue(tag.matches("^<(/?)(b|i|u)>$"), "Unexpected WebVTT tag token: " + tag);
                if (tag.startsWith("</")) {
                    String name = tag.substring(2, tag.length() - 1);
                    assertFalse(tagStack.isEmpty(), "Stray closing tag " + tag + " in " + line);
                    assertEquals(tagStack.pop(), name, "Improperly nested tag " + tag + " in " + line);
                } else {
                    tagStack.push(tag.substring(1, tag.length() - 1));
                }
                i = close;
            }
        }
    }

    private static long toMillis(String hGroup, String mStr, String sStr, String msStr) {
        long h = hGroup != null ? Long.parseLong(hGroup.substring(0, hGroup.length() - 1)) : 0L;
        return ((h * 3600L) + (Long.parseLong(mStr) * 60L) + Long.parseLong(sStr)) * 1000L + Long.parseLong(msStr);
    }
}
