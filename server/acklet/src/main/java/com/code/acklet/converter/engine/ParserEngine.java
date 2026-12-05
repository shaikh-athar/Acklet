package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.core.util.Separators;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Component
public class ParserEngine implements ConversionEngine {

    private static final int MAX_STREAM_WARNINGS = 500;

    private static final Pattern SRT_TIMESTAMP_LINE = Pattern.compile(
            "^\\s*(\\d{1,4}:[0-5]\\d:[0-5]\\d|\\d{1,2}:[0-5]\\d)[,.](\\d{1,3})\\s*-->\\s*"
                    + "(\\d{1,4}:[0-5]\\d:[0-5]\\d|\\d{1,2}:[0-5]\\d)[,.](\\d{1,3})(?:\\s+(.*))?\\s*$");
    private static final Pattern NUMERIC_INDEX_LINE = Pattern.compile("^\\d+$");
    private static final Pattern ASS_TAG_PATTERN = Pattern.compile("\\{\\\\[^}]*\\}");
    private static final Pattern ASS_ALIGN_PATTERN = Pattern.compile("\\\\an([1-9])");
    private static final Pattern BR_TAG_PATTERN = Pattern.compile("(?i)<br\\s*/?>");
    private static final Pattern HTML_TAG_TOKEN_PATTERN = Pattern.compile("</?[a-zA-Z][a-zA-Z0-9-]*(?:\\s+[^<>]*)?>");
    private static final Pattern VTT_CUE_TAG_PATTERN = Pattern.compile(
            "<(/?)(?:([a-zA-Z][a-zA-Z0-9._-]*)(?:\\s+[^<>]*)?|\\d{1,4}:\\d{2}(?::\\d{2})?\\.\\d{3})>");
    private static final Pattern VTT_ENTITY_PATTERN = Pattern.compile(
            "&(amp|lt|gt|quot|apos|#39|nbsp|lrm|rlm);");
    private static final Pattern VTT_SUPPORTED_TAG_PATTERN = Pattern.compile("(?i)^<(/?)(b|i|u)(?:\\.[a-zA-Z0-9_-]+)*(?:\\s+[^>]*)?>$");
    private static final Pattern STRIPPED_HTML_TAG_PATTERN = Pattern.compile(
            "(?i)^</?(?:font|span|div|p|strong|em|s|strike|del|ins|sub|sup|small|big|center|a|c|v|ruby|rt|lang|u1|size|color)(?:\\s+[^>]*)?>$");
    private static final Pattern VTT_SETTING_TOKEN_PATTERN = Pattern.compile(
            "^(?:vertical:(?:rl|lr)|line:(?:-?\\d+(?:\\.\\d+)?%|-?\\d+)(?:,(?:start|center|end))?|position:\\d+(?:\\.\\d+)?%(?:,(?:line-left|center|line-right))?|size:\\d+(?:\\.\\d+)?%|align:(?:start|center|end|left|right))$");

    private static final ObjectMapper VCF_JSON_MAPPER = createVcfJsonMapper();

    private static ObjectMapper createVcfJsonMapper() {
        DefaultPrettyPrinter.Indenter indenter = new DefaultIndenter("  ", "\n");
        DefaultPrettyPrinter base = new DefaultPrettyPrinter()
                .withObjectIndenter(indenter)
                .withArrayIndenter(indenter)
                .withSeparators(Separators.createDefaultInstance()
                        .withObjectFieldValueSpacing(Separators.Spacing.AFTER));
        DefaultPrettyPrinter pp = new DefaultPrettyPrinter(base) {
            @Override
            public DefaultPrettyPrinter createInstance() {
                return this;
            }
            @Override
            public void writeEndArray(com.fasterxml.jackson.core.JsonGenerator g, int nrOfValues) throws IOException {
                if (!_arrayIndenter.isInline()) --_nesting;
                if (nrOfValues > 0) _arrayIndenter.writeIndentation(g, _nesting);
                g.writeRaw(']');
            }
        };
        return new ObjectMapper()
                .enable(SerializationFeature.INDENT_OUTPUT)
                .setDefaultPrettyPrinter(pp);
    }

    public record SrtConversionReport(
            int totalCuesFound,
            int cuesWritten,
            int skippedEmptyCues,
            int overlappingCues,
            int zeroDurationCues,
            int reversedCues,
            int malformedLinesSkipped,
            List<String> warnings) {}

    public record VcfConversionReport(
            int contactCount,
            List<String> warnings) {}

    private record ParsedTiming(
            String startFormatted,
            String endFormatted,
            long startMs,
            long endMs,
            String existingVttSettings) {}

    @FunctionalInterface
    private interface CueConsumer {
        void accept(ParsedTiming timing, List<String> rawLines) throws IOException;
    }

    @Override
    public String getName() {
        return "parser";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase().trim();
        String out = outputType.toLowerCase().trim();

        return ("srt".equals(in) && ("vtt".equals(out) || "txt".equals(out)))
                || ("vtt".equals(in) && ("srt".equals(out) || "txt".equals(out)))
                || ("vcf".equals(in) && ("csv".equals(out) || "json".equals(out)))
                || ("ics".equals(in) && ("csv".equals(out) || "json".equals(out)))
                || ("gpx".equals(in) && ("geojson".equals(out) || "json".equals(out) || "csv".equals(out)))
                || ("kml".equals(in) && ("geojson".equals(out) || "json".equals(out) || "csv".equals(out)));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase().trim();
        String out = outExt.toLowerCase().trim();

        if (listener != null) listener.onProgress(20);
        logConversionSourceTrace(source, in, out);

        if ("srt".equals(in) && "vtt".equals(out)) {
            convertSrtToVtt(source, target);
        } else if ("vtt".equals(in) && "srt".equals(out)) {
            convertVttToSrt(source, target);
        } else if ("srt".equals(in) && "txt".equals(out)) {
            convertSrtToTxt(source, target);
        } else if ("vtt".equals(in) && "txt".equals(out)) {
            convertVttToTxt(source, target);
        } else if ("vcf".equals(in) && "csv".equals(out)) {
            convertVcfToCsv(source, target);
        } else if ("vcf".equals(in) && "json".equals(out)) {
            convertVcfToJson(source, target);
        } else if ("ics".equals(in) && "csv".equals(out)) {
            IcsConverter.convertIcsToCsv(source, target);
        } else if ("ics".equals(in) && "json".equals(out)) {
            IcsConverter.convertIcsToJson(source, target, VCF_JSON_MAPPER);
        } else if ("gpx".equals(in) && "geojson".equals(out)) {
            GeoConverter.convertGpxToGeoJson(source, target, VCF_JSON_MAPPER);
        } else if ("gpx".equals(in) && "json".equals(out)) {
            GeoConverter.convertGpxToJson(source, target, VCF_JSON_MAPPER);
        } else if ("gpx".equals(in) && "csv".equals(out)) {
            GeoConverter.convertGpxToCsv(source, target);
        } else if ("kml".equals(in) && "geojson".equals(out)) {
            GeoConverter.convertKmlToGeoJson(source, target, VCF_JSON_MAPPER);
        } else if ("kml".equals(in) && "json".equals(out)) {
            GeoConverter.convertKmlToJson(source, target, VCF_JSON_MAPPER);
        } else if ("kml".equals(in) && "csv".equals(out)) {
            GeoConverter.convertKmlToCsv(source, target, VCF_JSON_MAPPER);
        } else {
            throw new ConversionException("UNSUPPORTED_PAIR: Unsupported parser pair: " + in + " -> " + out);
        }

        if (listener != null) listener.onProgress(100);
    }

    public IcsConverter.IcsConversionReport convertIcsToCsvWithReport(Path source, Path target) throws IOException {
        logConversionSourceTrace(source, "ics", "csv");
        return IcsConverter.convertIcsToCsv(source, target);
    }

    public GeoConverter.GeoConversionReport convertGpxWithReport(Path source, Path target, String targetFormat) throws IOException {
        String out = targetFormat == null ? "" : targetFormat.toLowerCase(Locale.ROOT);
        logConversionSourceTrace(source, "gpx", out);
        return switch (out) {
            case "geojson" -> GeoConverter.convertGpxToGeoJson(source, target, VCF_JSON_MAPPER);
            case "json" -> GeoConverter.convertGpxToJson(source, target, VCF_JSON_MAPPER);
            case "csv" -> GeoConverter.convertGpxToCsv(source, target);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported GPX target: " + targetFormat);
        };
    }

    public GeoConverter.GeoConversionReport convertKmlWithReport(Path source, Path target, String targetFormat) throws IOException {
        String out = targetFormat == null ? "" : targetFormat.toLowerCase(Locale.ROOT);
        logConversionSourceTrace(source, "kml", out);
        return switch (out) {
            case "geojson" -> GeoConverter.convertKmlToGeoJson(source, target, VCF_JSON_MAPPER);
            case "json" -> GeoConverter.convertKmlToJson(source, target, VCF_JSON_MAPPER);
            case "csv" -> GeoConverter.convertKmlToCsv(source, target, VCF_JSON_MAPPER);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported KML target: " + targetFormat);
        };
    }

    public SrtConversionReport convertSrtToVttWithReport(Path source, Path target) throws IOException {
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writer.write("WEBVTT\n\n");
            SrtConversionReport report = streamProcessSrt(source, true, writer);
            if (report.cuesWritten() == 0) {
                throw insufficientSubtitleContentException(report);
            }
            if (!report.warnings().isEmpty()) {
                log.warn("SRT -> VTT converted {} cues ({} empty skipped, {} overlapping, {} zero-duration): {}",
                        report.cuesWritten(), report.skippedEmptyCues(),
                        report.overlappingCues(), report.zeroDurationCues(), report.warnings());
            }
            return report;
        }
    }

    public SrtConversionReport convertSrtToTxtWithReport(Path source, Path target) throws IOException {
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            SrtConversionReport report = streamProcessSrt(source, false, writer);
            if (report.cuesWritten() == 0) {
                throw insufficientSubtitleContentException(report);
            }
            if (!report.warnings().isEmpty()) {
                log.info("SRT -> TXT extracted {} cues ({} empty skipped, {} malformed lines skipped)",
                        report.cuesWritten(), report.skippedEmptyCues(), report.malformedLinesSkipped());
            }
            return report;
        }
    }

    /**
     * Streams plain cue text from an SRT or VTT file up to {@code maxBytes} for content-retention validation.
     */
    public static String extractSubtitlePlainTextSample(Path source, String ext, int maxBytes) throws IOException {
        StringBuilder sb = new StringBuilder();
        boolean isVtt = "vtt".equalsIgnoreCase(ext);
        try (BufferedReader reader = Files.newBufferedReader(source, StandardCharsets.UTF_8)) {
            if (!isVtt) {
                int[] counts = new int[2];
                streamParseSrtLines(reader, (timing, lines) -> {
                    if (sb.length() >= maxBytes) return;
                    List<String> clean = cleanCueLinesForTxt(lines);
                    if (clean.isEmpty()) return;
                    if (counts[0] > 0) sb.append('\n');
                    for (String l : clean) {
                        if (sb.length() >= maxBytes) break;
                        sb.append(l).append('\n');
                    }
                    counts[0]++;
                }, new int[1]);
            } else {
                int[] counts = new int[1];
                streamParseVttLines(reader, (timing, lines) -> {
                    if (sb.length() >= maxBytes) return;
                    List<String> clean = cleanCueLinesForTxt(lines);
                    if (clean.isEmpty()) return;
                    if (counts[0] > 0) sb.append('\n');
                    for (String l : clean) {
                        if (sb.length() >= maxBytes) break;
                        sb.append(l).append('\n');
                    }
                    counts[0]++;
                }, null, false);
            }
        }
        return sb.toString();
    }

    private void convertSrtToVtt(Path source, Path target) throws IOException {
        convertSrtToVttWithReport(source, target);
    }

    private void convertSrtToTxt(Path source, Path target) throws IOException {
        convertSrtToTxtWithReport(source, target);
    }

    private ConversionException insufficientSubtitleContentException(SrtConversionReport report) {
        String reason = report.totalCuesFound() == 0
                ? "no valid subtitle timestamp cues were found"
                : ("all " + report.totalCuesFound() + " cues contained only empty or formatting-only text");
        return new ConversionException(
                "INSUFFICIENT_CONTENT: Not enough extractable content: " + reason
                        + " (" + report.totalCuesFound() + " cues found, "
                        + report.cuesWritten() + " non-empty cues).");
    }

    private SrtConversionReport streamProcessSrt(Path source, boolean toVtt, BufferedWriter writer) throws IOException {
        int[] stats = new int[6]; // [0]=totalCues, [1]=written, [2]=skippedEmpty, [3]=overlapping, [4]=zeroDur, [5]=reversed
        int[] malformedCount = new int[1];
        long[] prevEndMs = {-1L};
        List<String> warnings = new ArrayList<>();

        try (BufferedReader reader = Files.newBufferedReader(source, StandardCharsets.UTF_8)) {
            streamParseSrtLines(reader, (timing, rawLines) -> {
                stats[0]++;
                int cueNum = stats[0];
                if (toVtt) {
                    VttCueFormatted formatted = formatCueForVtt(rawLines);
                    if (formatted.lines().isEmpty()) {
                        stats[2]++;
                        addWarningBounded(warnings, "Cue #" + cueNum + " skipped: empty cue text.");
                        return;
                    }
                    if (timing.startMs() == timing.endMs()) {
                        stats[4]++;
                        addWarningBounded(warnings, "Cue #" + cueNum + " has zero duration (" + timing.startFormatted() + ").");
                    } else if (timing.endMs() < timing.startMs()) {
                        stats[5]++;
                        addWarningBounded(warnings, "Cue #" + cueNum + " has end time before start time (" + timing.startFormatted() + " --> " + timing.endFormatted() + ").");
                    }
                    if (prevEndMs[0] >= 0 && timing.startMs() < prevEndMs[0]) {
                        stats[3]++;
                        addWarningBounded(warnings, "Cue #" + cueNum + " overlaps previous cue at " + timing.startFormatted() + ".");
                    }
                    prevEndMs[0] = Math.max(prevEndMs[0], timing.endMs());

                    if (stats[1] > 0) {
                        writer.write('\n');
                    }
                    writer.write(timing.startFormatted());
                    writer.write(" --> ");
                    writer.write(timing.endFormatted());
                    String mergedSettings = mergeVttSettings(timing.existingVttSettings(), formatted.assSetting());
                    if (!mergedSettings.isEmpty()) {
                        writer.write(' ');
                        writer.write(mergedSettings);
                    }
                    writer.write('\n');
                    for (String l : formatted.lines()) {
                        writer.write(l);
                        writer.write('\n');
                    }
                    stats[1]++;
                } else {
                    List<String> cleanLines = cleanCueLinesForTxt(rawLines);
                    if (cleanLines.isEmpty()) {
                        stats[2]++;
                        addWarningBounded(warnings, "Cue #" + cueNum + " skipped: empty cue text.");
                        return;
                    }
                    if (timing.startMs() == timing.endMs()) {
                        stats[4]++;
                    }
                    if (prevEndMs[0] >= 0 && timing.startMs() < prevEndMs[0]) {
                        stats[3]++;
                    }
                    prevEndMs[0] = Math.max(prevEndMs[0], timing.endMs());

                    if (stats[1] > 0) {
                        writer.write('\n');
                    }
                    for (String l : cleanLines) {
                        writer.write(l);
                        writer.write('\n');
                    }
                    stats[1]++;
                }
            }, malformedCount);
        }

        return new SrtConversionReport(
                stats[0], stats[1], stats[2], stats[3], stats[4], stats[5], malformedCount[0], warnings);
    }

    private static void streamParseSrtLines(BufferedReader reader, CueConsumer consumer, int[] malformedLinesSkipped)
            throws IOException {
        boolean firstLine = true;
        boolean inCue = false;
        ParsedTiming curTiming = null;
        List<String> curLines = new ArrayList<>(4);
        String pendingNumeric = null;

        String rawLine;
        while ((rawLine = reader.readLine()) != null) {
            if (firstLine) {
                rawLine = stripBom(rawLine);
                firstLine = false;
            }
            String line = rawLine.endsWith("\r") ? rawLine.substring(0, rawLine.length() - 1) : rawLine;
            String trimmed = line.trim();
            if (line.contains("WEBVTT")) {
                throw new ConversionException(
                        "INVALID_SUBTITLE_FORMAT: Invalid SRT input: contains WEBVTT header/content instead of SRT.");
            }

            ParsedTiming timing = parseSrtTimestampLine(line);
            if (timing != null) {
                if (inCue) {
                    // Missing blank line before next cue; pendingNumeric belongs to next cue's index, so discard it
                    consumer.accept(curTiming, curLines);
                }
                pendingNumeric = null;
                inCue = true;
                curTiming = timing;
                curLines = new ArrayList<>(4);
                continue;
            }

            if (trimmed.isEmpty()) {
                if (inCue) {
                    if (pendingNumeric != null) {
                        curLines.add(pendingNumeric);
                        pendingNumeric = null;
                    }
                    consumer.accept(curTiming, curLines);
                    inCue = false;
                    curTiming = null;
                    curLines = new ArrayList<>(4);
                } else if (pendingNumeric != null) {
                    malformedLinesSkipped[0]++;
                    pendingNumeric = null;
                }
                continue;
            }

            if (NUMERIC_INDEX_LINE.matcher(trimmed).matches()) {
                if (pendingNumeric != null) {
                    if (inCue) {
                        curLines.add(pendingNumeric);
                    } else {
                        malformedLinesSkipped[0]++;
                    }
                }
                pendingNumeric = trimmed;
                continue;
            }

            if (inCue) {
                if (pendingNumeric != null) {
                    curLines.add(pendingNumeric);
                    pendingNumeric = null;
                }
                curLines.add(line);
            } else {
                if (pendingNumeric != null) {
                    malformedLinesSkipped[0]++;
                    pendingNumeric = null;
                }
                malformedLinesSkipped[0]++;
            }
        }

        if (inCue) {
            if (pendingNumeric != null) {
                curLines.add(pendingNumeric);
            }
            consumer.accept(curTiming, curLines);
        }
    }

    private static void logConversionSourceTrace(Path source, String inExt, String outExt) {
        if (source == null || !Files.exists(source)) return;
        try {
            long size = Files.size(source);
            byte[] head;
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            try (var is = Files.newInputStream(source)) {
                byte[] buf = new byte[16384];
                byte[] previewBuf = new byte[200];
                int previewLen = 0;
                int n;
                while ((n = is.read(buf)) > 0) {
                    md.update(buf, 0, n);
                    if (previewLen < previewBuf.length) {
                        int copy = Math.min(previewBuf.length - previewLen, n);
                        System.arraycopy(buf, 0, previewBuf, previewLen, copy);
                        previewLen += copy;
                    }
                }
                head = java.util.Arrays.copyOf(previewBuf, previewLen);
            }
            String sha256 = java.util.HexFormat.of().formatHex(md.digest());
            boolean hasBom = head.length >= 3 && (head[0] & 0xFF) == 0xEF && (head[1] & 0xFF) == 0xBB && (head[2] & 0xFF) == 0xBF;
            int offset = hasBom ? 3 : 0;
            String text = new String(head, offset, Math.max(0, head.length - offset), StandardCharsets.UTF_8)
                    .replace("\r", "\\r").replace("\n", "\\n").replace("\t", "\\t");
            log.info("ParserEngine {}->{}: file='{}', size={} bytes, sha256={}, first200Bytes=\"{}\"",
                    inExt, outExt, source.getFileName(), size, sha256, hasBom ? "[UTF8-BOM]" + text : text);
        } catch (Exception ignored) {
        }
    }

    private static String stripBom(String s) {
        if (s != null && !s.isEmpty() && s.charAt(0) == '\uFEFF') {
            int i = 0;
            while (i < s.length() && s.charAt(i) == '\uFEFF') {
                i++;
            }
            return s.substring(i);
        }
        return s;
    }

    private static ParsedTiming parseSrtTimestampLine(String line) {
        return parseTimestampLine(line, true);
    }

    private static ParsedTiming parseVttTimestampLine(String line) {
        return parseTimestampLine(line, false);
    }

    private static ParsedTiming parseTimestampLine(String line, boolean filterVttSettings) {
        if (line == null || !line.contains("-->")) {
            return null;
        }
        Matcher m = SRT_TIMESTAMP_LINE.matcher(line);
        if (!m.matches()) {
            return null;
        }
        String startHms = padHms(m.group(1));
        String startMsStr = padMillisRight(m.group(2));
        String endHms = padHms(m.group(3));
        String endMsStr = padMillisRight(m.group(4));

        long startMs = parseTotalMillis(startHms, startMsStr);
        long endMs = parseTotalMillis(endHms, endMsStr);
        String rawSettings = m.group(5) != null ? m.group(5).trim() : "";
        String settings = filterVttSettings ? filterValidVttSettings(rawSettings) : rawSettings;
        return new ParsedTiming(startHms + "." + startMsStr, endHms + "." + endMsStr, startMs, endMs, settings);
    }

    private static String padHms(String hms) {
        String[] parts = hms.split(":");
        if (parts.length == 2) {
            return "00:" + pad2(parts[0]) + ":" + parts[1];
        }
        return (parts[0].length() == 1 ? "0" + parts[0] : parts[0]) + ":" + parts[1] + ":" + parts[2];
    }

    private static String pad2(String s) {
        return s.length() == 1 ? "0" + s : s;
    }

    private static String padMillisRight(String ms) {
        if (ms.length() >= 3) return ms.substring(0, 3);
        if (ms.length() == 2) return ms + "0";
        if (ms.length() == 1) return ms + "00";
        return "000";
    }

    private static long parseTotalMillis(String hms, String msStr) {
        String[] parts = hms.split(":");
        long h = Long.parseLong(parts[0]);
        long m = Long.parseLong(parts[1]);
        long s = Long.parseLong(parts[2]);
        long ms = Long.parseLong(msStr);
        return ((h * 3600L) + (m * 60L) + s) * 1000L + ms;
    }

    private static String filterValidVttSettings(String rawExtra) {
        if (rawExtra == null || rawExtra.isBlank()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (String tok : rawExtra.trim().split("\\s+")) {
            if (VTT_SETTING_TOKEN_PATTERN.matcher(tok).matches()) {
                if (sb.length() > 0) sb.append(' ');
                sb.append(tok);
            }
        }
        return sb.toString();
    }

    private static String mergeVttSettings(String existing, String assSetting) {
        if (existing == null || existing.isBlank()) {
            return assSetting != null ? assSetting : "";
        }
        if (assSetting == null || assSetting.isBlank()) {
            return existing;
        }
        return existing + " " + assSetting;
    }

    private record VttCueFormatted(List<String> lines, String assSetting) {}

    private static VttCueFormatted formatCueForVtt(List<String> rawLines) {
        String assSetting = "";
        List<String> expanded = new ArrayList<>();
        for (String raw : rawLines) {
            if (assSetting.isEmpty()) {
                Matcher am = ASS_TAG_PATTERN.matcher(raw);
                while (am.find()) {
                    Matcher alignM = ASS_ALIGN_PATTERN.matcher(am.group());
                    if (alignM.find()) {
                        assSetting = mapAssAlignToVttSetting(Integer.parseInt(alignM.group(1)));
                        break;
                    }
                }
            }
            String noAss = ASS_TAG_PATTERN.matcher(raw).replaceAll("");
            String brSplit = BR_TAG_PATTERN.matcher(noAss).replaceAll("\n");
            for (String piece : brSplit.split("\n", -1)) {
                expanded.add(piece);
            }
        }

        List<String> outLines = new ArrayList<>(expanded.size());
        Deque<String> openTags = new ArrayDeque<>();
        for (String line : expanded) {
            String vttLine = formatVttLineWithTagStack(line, openTags);
            // WebVTT cues cannot contain blank separator lines; keep non-blank payload lines
            if (!vttLine.isBlank()) {
                outLines.add(vttLine);
            }
        }
        if (!outLines.isEmpty() && !openTags.isEmpty()) {
            StringBuilder closer = new StringBuilder();
            while (!openTags.isEmpty()) {
                closer.append("</").append(openTags.pop()).append('>');
            }
            int last = outLines.size() - 1;
            outLines.set(last, outLines.get(last) + closer);
        }
        return new VttCueFormatted(outLines, assSetting);
    }

    private static String mapAssAlignToVttSetting(int an) {
        return switch (an) {
            case 7 -> "line:0% align:start";
            case 8 -> "line:0%";
            case 9 -> "line:0% align:end";
            case 4 -> "line:50% align:start";
            case 5 -> "line:50%";
            case 6 -> "line:50% align:end";
            case 1 -> "align:start";
            case 3 -> "align:end";
            default -> "";
        };
    }

    private static String formatVttLineWithTagStack(String line, Deque<String> openTags) {
        if (line == null || line.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(line.length() + 16);
        Matcher m = HTML_TAG_TOKEN_PATTERN.matcher(line);
        int cursor = 0;
        while (m.find()) {
            String tok = m.group();
            Matcher supp = VTT_SUPPORTED_TAG_PATTERN.matcher(tok);
            if (supp.matches()) {
                sb.append(escapeVttPlainText(line.substring(cursor, m.start())));
                boolean closing = "/".equals(supp.group(1));
                String tag = supp.group(2).toLowerCase(Locale.ROOT);
                if (!closing) {
                    openTags.push(tag);
                    sb.append('<').append(tag).append('>');
                } else if (openTags.contains(tag)) {
                    while (!openTags.isEmpty()) {
                        String popped = openTags.pop();
                        sb.append("</").append(popped).append('>');
                        if (popped.equals(tag)) break;
                    }
                }
                cursor = m.end();
            } else if (STRIPPED_HTML_TAG_PATTERN.matcher(tok).matches()) {
                sb.append(escapeVttPlainText(line.substring(cursor, m.start())));
                cursor = m.end();
            }
        }
        sb.append(escapeVttPlainText(line.substring(cursor)));
        return sb.toString();
    }

    private static String escapeVttPlainText(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        String text = raw.replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&#39;", "'");
        StringBuilder sb = new StringBuilder(text.length() + 8);
        int len = text.length();
        for (int i = 0; i < len; i++) {
            char ch = text.charAt(i);
            if (ch == '&') {
                if (startsWithValidVttEntity(text, i)) {
                    sb.append('&');
                } else {
                    sb.append("&amp;");
                }
            } else if (ch == '<') {
                sb.append("&lt;");
            } else if (ch == '>') {
                sb.append("&gt;");
            } else {
                sb.append(ch);
            }
        }
        return sb.toString();
    }

    private static boolean startsWithValidVttEntity(String s, int pos) {
        String rem = s.substring(pos);
        return rem.startsWith("&amp;") || rem.startsWith("&lt;") || rem.startsWith("&gt;")
                || rem.startsWith("&lrm;") || rem.startsWith("&rlm;") || rem.startsWith("&nbsp;");
    }

    private static List<String> cleanCueLinesForTxt(List<String> rawLines) {
        List<String> out = new ArrayList<>(rawLines.size());
        for (String raw : rawLines) {
            String noAss = ASS_TAG_PATTERN.matcher(raw).replaceAll("");
            String brSplit = BR_TAG_PATTERN.matcher(noAss).replaceAll("\n");
            for (String piece : brSplit.split("\n", -1)) {
                String cleaned = cleanSingleLineForTxt(piece);
                if (!cleaned.isBlank()) {
                    out.add(cleaned);
                }
            }
        }
        return out;
    }

    private static String cleanSingleLineForTxt(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        String noAss = ASS_TAG_PATTERN.matcher(raw).replaceAll("");
        String noVttTags = VTT_CUE_TAG_PATTERN.matcher(noAss).replaceAll("");
        String noHtml = HTML_TAG_TOKEN_PATTERN.matcher(noVttTags).replaceAll("");
        return decodeBasicEntities(noHtml).trim();
    }

    private static String decodeBasicEntities(String s) {
        if (s == null || !s.contains("&")) {
            return s;
        }
        Matcher m = VTT_ENTITY_PATTERN.matcher(s);
        if (!m.find()) {
            return s;
        }
        StringBuilder sb = new StringBuilder(s.length());
        int cursor = 0;
        do {
            sb.append(s, cursor, m.start());
            sb.append(switch (m.group(1)) {
                case "amp" -> "&";
                case "lt" -> "<";
                case "gt" -> ">";
                case "quot" -> "\"";
                case "apos", "#39" -> "'";
                case "nbsp" -> " ";
                case "lrm" -> "\u200E";
                case "rlm" -> "\u200F";
                default -> m.group(0);
            });
            cursor = m.end();
        } while (m.find());
        sb.append(s, cursor, s.length());
        return sb.toString();
    }

    private static void addWarningBounded(List<String> warnings, String msg) {
        if (warnings.size() < MAX_STREAM_WARNINGS) {
            warnings.add(msg);
        }
    }

    public SrtConversionReport convertVttToSrtWithReport(Path source, Path target) throws IOException {
        try (BufferedReader reader = Files.newBufferedReader(source, StandardCharsets.UTF_8)) {
            SrtConversionReport report = streamProcessVtt(reader, source, target, true);
            if (report.cuesWritten() == 0) {
                Files.deleteIfExists(target);
                throw insufficientSubtitleContentException(report);
            }
            return report;
        }
    }

    public SrtConversionReport convertVttToTxtWithReport(Path source, Path target) throws IOException {
        try (BufferedReader reader = Files.newBufferedReader(source, StandardCharsets.UTF_8)) {
            SrtConversionReport report = streamProcessVtt(reader, source, target, false);
            if (report.cuesWritten() == 0) {
                Files.deleteIfExists(target);
                throw insufficientSubtitleContentException(report);
            }
            return report;
        }
    }

    private void convertVttToSrt(Path source, Path target) throws IOException {
        convertVttToSrtWithReport(source, target);
    }

    private void convertVttToTxt(Path source, Path target) throws IOException {
        convertVttToTxtWithReport(source, target);
    }

    private SrtConversionReport streamProcessVtt(BufferedReader reader, Path source, Path target, boolean toSrt)
            throws IOException {
        int[] stats = new int[6]; // [0]=totalCues, [1]=written, [2]=skippedEmpty, [3]=overlapping, [4]=zeroDur, [5]=reversed
        long[] prevEndMs = {-1L};
        List<String> warnings = new ArrayList<>();

        // Validate WEBVTT header on line 0 BEFORE creating output target
        String sourceName = (source != null && source.getFileName() != null)
                ? source.getFileName().toString()
                : "input.vtt";
        reader.mark(8192);
        String firstRaw = reader.readLine();
        if (firstRaw == null) {
            throw new ConversionException(
                    "INVALID_WEBVTT: Invalid WebVTT file '" + sourceName + "': missing required WEBVTT header.");
        }
        String firstClean = stripBom(firstRaw);
        if (firstClean.endsWith("\r")) {
            firstClean = firstClean.substring(0, firstClean.length() - 1);
        }
        if (!"WEBVTT".equals(firstClean) && !firstClean.startsWith("WEBVTT ") && !firstClean.startsWith("WEBVTT\t")) {
            throw new ConversionException(
                    "INVALID_WEBVTT: Invalid WebVTT file '" + sourceName + "': missing required WEBVTT header.");
        }
        reader.reset();

        int[] malformedSkipped = new int[1];
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            streamParseVttLines(reader, (timing, rawLines) -> {
                stats[0]++;
                int cueNum = stats[0];
                String startComma = timing.startFormatted().replace('.', ',');
                String endComma = timing.endFormatted().replace('.', ',');

                if (toSrt) {
                    boolean topAligned = false;
                    if (timing.existingVttSettings() != null && !timing.existingVttSettings().isBlank()) {
                        for (String tok : timing.existingVttSettings().trim().split("\\s+")) {
                            if ("line:0%".equalsIgnoreCase(tok)) {
                                topAligned = true;
                            } else {
                                String w = "Cue #" + cueNum + " (" + startComma + " --> " + endComma
                                        + "): dropped unsupported WebVTT cue setting '" + tok + "'.";
                                log.warn(w);
                                addWarningBounded(warnings, w);
                            }
                        }
                    }

                    List<String> srtLines = formatVttCueLinesForSrt(rawLines, topAligned);
                    if (srtLines.isEmpty()) {
                        stats[2]++;
                        String w = "Cue #" + cueNum + " (" + startComma + " --> " + endComma + ") skipped: empty cue text.";
                        log.warn(w);
                        addWarningBounded(warnings, w);
                        return;
                    }

                    if (timing.startMs() == timing.endMs()) {
                        stats[4]++;
                    } else if (timing.endMs() < timing.startMs()) {
                        stats[5]++;
                    }
                    if (prevEndMs[0] >= 0 && timing.startMs() < prevEndMs[0]) {
                        stats[3]++;
                    }
                    prevEndMs[0] = Math.max(prevEndMs[0], timing.endMs());

                    if (stats[1] > 0) {
                        writer.write('\n');
                    }
                    stats[1]++;
                    writer.write(String.valueOf(stats[1]));
                    writer.write('\n');
                    writer.write(startComma);
                    writer.write(" --> ");
                    writer.write(endComma);
                    writer.write('\n');
                    for (String l : srtLines) {
                        writer.write(l);
                        writer.write('\n');
                    }
                } else {
                    List<String> cleanLines = cleanCueLinesForTxt(rawLines);
                    if (cleanLines.isEmpty()) {
                        stats[2]++;
                        String w = "Cue #" + cueNum + " (" + startComma + " --> " + endComma + ") skipped: empty cue text.";
                        addWarningBounded(warnings, w);
                        return;
                    }
                    if (timing.startMs() == timing.endMs()) {
                        stats[4]++;
                    }
                    if (prevEndMs[0] >= 0 && timing.startMs() < prevEndMs[0]) {
                        stats[3]++;
                    }
                    prevEndMs[0] = Math.max(prevEndMs[0], timing.endMs());

                    if (stats[1] > 0) {
                        writer.write('\n');
                    }
                    for (String l : cleanLines) {
                        writer.write(l);
                        writer.write('\n');
                    }
                    stats[1]++;
                }
            }, msg -> {
                if (toSrt) {
                    log.warn(msg);
                    addWarningBounded(warnings, msg);
                }
            }, true, malformedSkipped, sourceName);
        }

        return new SrtConversionReport(
                stats[0], stats[1], stats[2], stats[3], stats[4], stats[5], malformedSkipped[0], warnings);
    }

    private static void streamParseVttLines(
            BufferedReader reader,
            CueConsumer consumer,
            java.util.function.Consumer<String> blockWarningConsumer,
            boolean strictHeader) throws IOException {
        streamParseVttLines(reader, consumer, blockWarningConsumer, strictHeader, new int[1], "input.vtt");
    }

    private static void streamParseVttLines(
            BufferedReader reader,
            CueConsumer consumer,
            java.util.function.Consumer<String> blockWarningConsumer,
            boolean strictHeader,
            int[] malformedLinesSkipped,
            String sourceName) throws IOException {
        String rawLine = reader.readLine();
        if (rawLine == null) {
            if (strictHeader) {
                throw new ConversionException(
                        "INVALID_WEBVTT: Invalid WebVTT file '" + sourceName + "': missing required WEBVTT header.");
            }
            return;
        }
        String firstClean = stripBom(rawLine.endsWith("\r") ? rawLine.substring(0, rawLine.length() - 1) : rawLine);
        if (!"WEBVTT".equals(firstClean) && !firstClean.startsWith("WEBVTT ") && !firstClean.startsWith("WEBVTT\t")) {
            if (strictHeader) {
                throw new ConversionException(
                        "INVALID_WEBVTT: Invalid WebVTT file '" + sourceName + "': missing required WEBVTT header.");
            }
            return;
        }

        boolean inHeader = true;
        String skipBlockType = null;
        boolean inCue = false;
        ParsedTiming curTiming = null;
        List<String> curLines = new ArrayList<>(4);
        String pendingCueId = null;
        int lineNum = 1;

        while ((rawLine = reader.readLine()) != null) {
            lineNum++;
            String line = rawLine.endsWith("\r") ? rawLine.substring(0, rawLine.length() - 1) : rawLine;
            String trimmed = line.trim();
            if (line.contains("WEBVTT")) {
                throw new ConversionException(
                        "INVALID_SUBTITLE_FORMAT: Invalid SRT input: contains WEBVTT header/content instead of SRT.");
            }

            if (inHeader) {
                if (trimmed.isEmpty()) {
                    inHeader = false;
                    continue;
                }
                ParsedTiming earlyTiming = parseVttTimestampLine(line);
                if (earlyTiming != null) {
                    inHeader = false;
                    inCue = true;
                    curTiming = earlyTiming;
                    curLines = new ArrayList<>(4);
                }
                continue;
            }

            if (skipBlockType != null) {
                if (trimmed.isEmpty()) {
                    skipBlockType = null;
                }
                continue;
            }

            if (!inCue) {
                if (trimmed.isEmpty()) {
                    if (pendingCueId != null) {
                        malformedLinesSkipped[0]++;
                        pendingCueId = null;
                    }
                    continue;
                }
                String blockKw = detectVttSkipBlockKeyword(trimmed);
                if (blockKw != null) {
                    if (pendingCueId != null) {
                        malformedLinesSkipped[0]++;
                        pendingCueId = null;
                    }
                    skipBlockType = blockKw;
                    if (blockWarningConsumer != null) {
                        blockWarningConsumer.accept("Dropped WebVTT " + blockKw + " block at line " + lineNum + ".");
                    }
                    continue;
                }
                ParsedTiming timing = parseVttTimestampLine(line);
                if (timing != null) {
                    pendingCueId = null;
                    inCue = true;
                    curTiming = timing;
                    curLines = new ArrayList<>(4);
                    continue;
                }
                if (pendingCueId != null) {
                    malformedLinesSkipped[0]++;
                }
                pendingCueId = trimmed;
            } else {
                if (trimmed.isEmpty()) {
                    consumer.accept(curTiming, curLines);
                    inCue = false;
                    curTiming = null;
                    curLines = new ArrayList<>(4);
                } else {
                    ParsedTiming nextTiming = parseVttTimestampLine(line);
                    if (nextTiming != null) {
                        consumer.accept(curTiming, curLines);
                        curTiming = nextTiming;
                        curLines = new ArrayList<>(4);
                    } else {
                        curLines.add(line);
                    }
                }
            }
        }

        if (inCue) {
            consumer.accept(curTiming, curLines);
        }
    }

    private static String detectVttSkipBlockKeyword(String trimmed) {
        if ("NOTE".equals(trimmed) || trimmed.startsWith("NOTE ") || trimmed.startsWith("NOTE\t")) {
            return "NOTE";
        }
        if ("STYLE".equals(trimmed) || trimmed.startsWith("STYLE ") || trimmed.startsWith("STYLE\t") || trimmed.startsWith("STYLE{")) {
            return "STYLE";
        }
        if ("REGION".equals(trimmed) || trimmed.startsWith("REGION ") || trimmed.startsWith("REGION\t")) {
            return "REGION";
        }
        return null;
    }

    private static List<String> formatVttCueLinesForSrt(List<String> rawLines, boolean topAligned) {
        List<String> expanded = new ArrayList<>(rawLines.size());
        for (String raw : rawLines) {
            String brSplit = BR_TAG_PATTERN.matcher(raw).replaceAll("\n");
            for (String piece : brSplit.split("\n", -1)) {
                expanded.add(piece);
            }
        }

        List<String> outLines = new ArrayList<>(expanded.size());
        Deque<String> openTags = new ArrayDeque<>();
        for (String line : expanded) {
            String formatted = formatVttLineForSrt(line, openTags).trim();
            if (!formatted.isEmpty()) {
                outLines.add(formatted);
            }
        }
        if (!outLines.isEmpty() && !openTags.isEmpty()) {
            StringBuilder closer = new StringBuilder();
            while (!openTags.isEmpty()) {
                closer.append("</").append(openTags.pop()).append('>');
            }
            int last = outLines.size() - 1;
            outLines.set(last, outLines.get(last) + closer);
        }
        if (topAligned && !outLines.isEmpty() && !outLines.get(0).startsWith("{\\an8}")) {
            outLines.set(0, "{\\an8}" + outLines.get(0));
        }
        return outLines;
    }

    private static String formatVttLineForSrt(String line, Deque<String> openTags) {
        if (line == null || line.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(line.length());
        Matcher m = VTT_CUE_TAG_PATTERN.matcher(line);
        int cursor = 0;
        while (m.find()) {
            sb.append(decodeBasicEntities(line.substring(cursor, m.start())));
            String tok = m.group();
            Matcher supp = VTT_SUPPORTED_TAG_PATTERN.matcher(tok);
            if (supp.matches()) {
                boolean closing = "/".equals(supp.group(1));
                String tag = supp.group(2).toLowerCase(Locale.ROOT);
                if (!closing) {
                    openTags.push(tag);
                    sb.append('<').append(tag).append('>');
                } else if (openTags.contains(tag)) {
                    while (!openTags.isEmpty()) {
                        String popped = openTags.pop();
                        sb.append("</").append(popped).append('>');
                        if (popped.equals(tag)) break;
                    }
                }
            }
            cursor = m.end();
        }
        sb.append(decodeBasicEntities(line.substring(cursor)));
        return sb.toString();
    }

    private static final Pattern COMPACT_ISO_DATE = Pattern.compile("^(\\d{4})(\\d{2})(\\d{2})$");
    private static final Pattern COMPACT_ISO_DATETIME = Pattern.compile(
            "^(\\d{4})(\\d{2})(\\d{2})T(\\d{2})(\\d{2})(\\d{2})(Z|[+-]\\d{2}:?\\d{2})?$");

    private record VcfTypedValue(String type, String value) {}
    private record VcfName(String family, String given, String additional, String prefix, String suffix) {}
    private record VcfOrg(String organization, List<String> units) {}
    private record VcfAdr(String type, String poBox, String extended, String street, String city, String region, String postalCode, String country) {}
    private record VcfPhoto(String encoding, String type, boolean hasData) {}

    private static final class VcfContact {
        String version;
        String fn = "";
        VcfName n;
        final List<VcfTypedValue> emails = new ArrayList<>();
        final List<VcfTypedValue> phones = new ArrayList<>();
        final List<String> titles = new ArrayList<>();
        VcfOrg org;
        final List<VcfAdr> adrs = new ArrayList<>();
        String bday = "";
        String rev = "";
        String anniversary = "";
        String uid = "";
        final List<VcfTypedValue> urls = new ArrayList<>();
        final List<String> categories = new ArrayList<>();
        String geoRaw = "";
        Double geoLat;
        Double geoLon;
        String tz = "";
        final List<String> notes = new ArrayList<>();
        VcfPhoto photo;
        final Map<String, List<VcfTypedValue>> extraProps = new LinkedHashMap<>();
        final List<String> csvDroppedProperties = new ArrayList<>();
        boolean hasAnyProperty;

        String resolvedName() {
            if (!fn.isBlank()) return fn;
            if (n != null) {
                List<String> parts = new ArrayList<>(5);
                if (!n.prefix().isBlank()) parts.add(n.prefix());
                if (!n.given().isBlank()) parts.add(n.given());
                if (!n.additional().isBlank()) parts.add(n.additional());
                if (!n.family().isBlank()) parts.add(n.family());
                if (!n.suffix().isBlank()) parts.add(n.suffix());
                return String.join(" ", parts).trim();
            }
            return "";
        }
    }

    public static String extractVcfPlainTextSample(Path source, int maxBytes) throws IOException {
        List<VcfContact> contacts = parseVcfFile(source);
        StringBuilder sb = new StringBuilder();
        for (VcfContact c : contacts) {
            if (sb.length() >= maxBytes) break;
            appendSampleWord(sb, c.resolvedName());
            for (VcfTypedValue e : c.emails) appendSampleWord(sb, e.value());
            for (VcfTypedValue p : c.phones) appendSampleWord(sb, p.value());
            for (String t : c.titles) appendSampleWord(sb, t);
            if (c.org != null) {
                appendSampleWord(sb, c.org.organization());
                for (String u : c.org.units()) appendSampleWord(sb, u);
            }
            for (VcfAdr a : c.adrs) {
                appendSampleWord(sb, a.street());
                appendSampleWord(sb, a.city());
                appendSampleWord(sb, a.region());
                appendSampleWord(sb, a.postalCode());
                appendSampleWord(sb, a.country());
            }
            for (VcfTypedValue u : c.urls) appendSampleWord(sb, u.value());
            for (String cat : c.categories) appendSampleWord(sb, cat);
            for (String note : c.notes) appendSampleWord(sb, note);
        }
        return sb.toString();
    }

    private static void appendSampleWord(StringBuilder sb, String s) {
        if (s != null && !s.isBlank()) {
            sb.append(s).append(' ');
        }
    }

    public VcfConversionReport convertVcfToCsvWithReport(Path source, Path target) throws IOException {
        List<VcfContact> contacts = parseVcfFile(source);
        if (contacts.isEmpty()) {
            throw new ConversionException("NO_CONTACT_FIELDS: No valid vCard contact records found in the uploaded VCF file.");
        }

        List<String> warnings = new ArrayList<>();
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writer.write("Name,Email,Email Types,Phone,Phone Types,Title,Organization,Address,Birthday,URL,Categories,Notes,Has Photo");
            writer.write('\n');

            for (int i = 0; i < contacts.size(); i++) {
                VcfContact c = contacts.get(i);
                int contactNum = i + 1;
                String resolvedName = c.resolvedName();

                String emailValues = c.emails.stream().map(VcfTypedValue::value).collect(java.util.stream.Collectors.joining("; "));
                String emailTypes = joinVcfTypes(c.emails);
                String phoneValues = c.phones.stream().map(VcfTypedValue::value).collect(java.util.stream.Collectors.joining("; "));
                String phoneTypes = joinVcfTypes(c.phones);
                String title = String.join("; ", c.titles);
                String org = formatVcfOrgForCsv(c.org);
                String address = c.adrs.stream().map(ParserEngine::formatVcfAdrForCsv)
                        .filter(s -> !s.isBlank())
                        .collect(java.util.stream.Collectors.joining("; "));
                String birthday = c.bday;
                String url = c.urls.stream().map(VcfTypedValue::value).collect(java.util.stream.Collectors.joining("; "));
                String categories = String.join(", ", c.categories);
                String notes = String.join("\n", c.notes);
                String hasPhoto = (c.photo != null && c.photo.hasData()) ? "TRUE" : "FALSE";

                for (String droppedProp : c.csvDroppedProperties) {
                    String label = !resolvedName.isBlank() ? resolvedName : ("Contact #" + contactNum);
                    String w = "Contact #" + contactNum + " (" + label + "): dropped property '" + droppedProp + "' not supported in CSV.";
                    log.warn(w);
                    addWarningBounded(warnings, w);
                }

                String[] row = {
                        resolvedName, emailValues, emailTypes, phoneValues, phoneTypes,
                        title, org, address, birthday, url, categories, notes, hasPhoto
                };
                for (int col = 0; col < row.length; col++) {
                    if (col > 0) writer.write(',');
                    writer.write(formatCsvCell(row[col]));
                }
                writer.write('\n');
            }
        }
        return new VcfConversionReport(contacts.size(), warnings);
    }

    public VcfConversionReport convertVcfToJsonWithReport(Path source, Path target) throws IOException {
        List<VcfContact> contacts = parseVcfFile(source);
        if (contacts.isEmpty()) {
            throw new ConversionException("NO_CONTACT_FIELDS: No valid vCard contact records found in the uploaded VCF file.");
        }

        List<Map<String, Object>> jsonContacts = new ArrayList<>(contacts.size());
        for (VcfContact c : contacts) {
            Map<String, Object> obj = new LinkedHashMap<>();
            if (c.version != null && !c.version.isBlank()) {
                obj.put("version", c.version);
            }
            obj.put("fn", c.resolvedName());

            if (c.n != null) {
                Map<String, Object> nObj = new LinkedHashMap<>();
                nObj.put("family", c.n.family());
                nObj.put("given", c.n.given());
                nObj.put("additional", c.n.additional());
                nObj.put("prefix", c.n.prefix());
                nObj.put("suffix", c.n.suffix());
                obj.put("n", nObj);
            }
            if (!c.emails.isEmpty()) {
                obj.put("emails", toTypedJsonList(c.emails));
            }
            if (!c.phones.isEmpty()) {
                obj.put("phones", toTypedJsonList(c.phones));
            }
            if (c.titles.size() == 1) {
                obj.put("title", c.titles.get(0));
            } else if (!c.titles.isEmpty()) {
                obj.put("title", c.titles);
            }
            if (c.org != null) {
                Map<String, Object> orgObj = new LinkedHashMap<>();
                orgObj.put("organization", c.org.organization());
                orgObj.put("units", c.org.units());
                obj.put("org", orgObj);
            }
            if (!c.adrs.isEmpty()) {
                List<Map<String, Object>> adrList = new ArrayList<>(c.adrs.size());
                for (VcfAdr a : c.adrs) {
                    Map<String, Object> aObj = new LinkedHashMap<>();
                    if (a.type() != null && !a.type().isBlank()) {
                        aObj.put("type", a.type());
                    }
                    aObj.put("poBox", a.poBox());
                    aObj.put("extended", a.extended());
                    aObj.put("street", a.street());
                    aObj.put("city", a.city());
                    aObj.put("region", a.region());
                    aObj.put("postalCode", a.postalCode());
                    aObj.put("country", a.country());
                    adrList.add(aObj);
                }
                obj.put("adr", adrList);
            }
            if (!c.bday.isBlank()) {
                obj.put("bday", c.bday);
            }
            if (!c.rev.isBlank()) {
                obj.put("rev", c.rev);
            }
            if (!c.anniversary.isBlank()) {
                obj.put("anniversary", c.anniversary);
            }
            if (!c.uid.isBlank()) {
                obj.put("uid", c.uid);
            }
            if (!c.urls.isEmpty()) {
                obj.put("urls", toTypedJsonList(c.urls));
            }
            if (!c.categories.isEmpty()) {
                obj.put("categories", c.categories);
            }
            if (c.geoLat != null && c.geoLon != null) {
                Map<String, Object> geoObj = new LinkedHashMap<>();
                geoObj.put("latitude", c.geoLat);
                geoObj.put("longitude", c.geoLon);
                obj.put("geo", geoObj);
            } else if (!c.geoRaw.isBlank()) {
                obj.put("geo", Map.of("raw", c.geoRaw));
            }
            if (!c.tz.isBlank()) {
                obj.put("tz", c.tz);
            }
            if (!c.notes.isEmpty()) {
                obj.put("note", String.join("\n", c.notes));
            }
            if (c.photo != null) {
                Map<String, Object> photoObj = new LinkedHashMap<>();
                photoObj.put("encoding", c.photo.encoding());
                photoObj.put("type", c.photo.type());
                photoObj.put("has_data", c.photo.hasData());
                obj.put("photo", photoObj);
            }
            for (var entry : c.extraProps.entrySet()) {
                List<VcfTypedValue> vals = entry.getValue();
                if (vals.size() == 1 && vals.get(0).type().isEmpty()) {
                    obj.put(entry.getKey(), vals.get(0).value());
                } else if (vals.size() == 1) {
                    obj.put(entry.getKey(), toTypedJsonList(vals));
                } else {
                    obj.put(entry.getKey(), toTypedJsonList(vals));
                }
            }
            jsonContacts.add(obj);
        }

        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writer.write(VCF_JSON_MAPPER.writeValueAsString(jsonContacts));
            writer.write('\n');
        }
        return new VcfConversionReport(contacts.size(), List.of());
    }

    private void convertVcfToCsv(Path source, Path target) throws IOException {
        convertVcfToCsvWithReport(source, target);
    }

    private void convertVcfToJson(Path source, Path target) throws IOException {
        convertVcfToJsonWithReport(source, target);
    }

    private static List<VcfContact> parseVcfFile(Path source) throws IOException {
        List<String> rawLines = new ArrayList<>();
        try (BufferedReader reader = Files.newBufferedReader(source, StandardCharsets.UTF_8)) {
            String line;
            boolean first = true;
            while ((line = reader.readLine()) != null) {
                if (first) {
                    line = stripBom(line);
                    first = false;
                }
                rawLines.add(line);
            }
        }
        List<String> lines = unfoldVcardLines(rawLines);
        List<VcfContact> contacts = new ArrayList<>();
        VcfContact current = null;
        Map<String, List<VcfTypedValue>> pendingGroupRefs = new LinkedHashMap<>();
        Map<String, String> pendingGroupLabels = new LinkedHashMap<>();

        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) continue;

            if (trimmed.equalsIgnoreCase("BEGIN:VCARD")) {
                current = new VcfContact();
                pendingGroupRefs.clear();
                pendingGroupLabels.clear();
                continue;
            }
            if (trimmed.equalsIgnoreCase("END:VCARD")) {
                if (current != null && current.hasAnyProperty) {
                    applyVcfGroupLabels(current, pendingGroupRefs, pendingGroupLabels);
                    contacts.add(current);
                }
                current = null;
                pendingGroupRefs.clear();
                pendingGroupLabels.clear();
                continue;
            }
            if (current == null) continue;

            int colonIdx = findFirstUnquotedColon(line);
            if (colonIdx <= 0) continue;

            String left = line.substring(0, colonIdx).trim();
            String rawValue = line.substring(colonIdx + 1);
            String[] leftParts = left.split(";");
            String rawProp = leftParts[0].trim();
            int dotIdx = rawProp.lastIndexOf('.');
            String groupName = dotIdx >= 0 ? rawProp.substring(0, dotIdx).trim().toLowerCase(Locale.ROOT) : "";
            String propName = (dotIdx >= 0 ? rawProp.substring(dotIdx + 1) : rawProp).toUpperCase(Locale.ROOT);

            boolean isQp = false;
            boolean isBase64 = false;
            Charset qpCharset = StandardCharsets.UTF_8;
            List<String> params = new ArrayList<>();
            for (int p = 1; p < leftParts.length; p++) {
                String param = leftParts[p].trim();
                if (param.isEmpty()) continue;
                params.add(param);
                String upper = param.toUpperCase(Locale.ROOT);
                if ("QUOTED-PRINTABLE".equals(upper) || upper.equals("ENCODING=QUOTED-PRINTABLE")) {
                    isQp = true;
                } else if ("BASE64".equals(upper) || "B".equals(upper) || upper.equals("ENCODING=BASE64") || upper.equals("ENCODING=B")) {
                    isBase64 = true;
                } else if (upper.startsWith("CHARSET=")) {
                    try {
                        qpCharset = Charset.forName(param.substring(8).replace("\"", "").trim());
                    } catch (Exception ignored) {
                        qpCharset = StandardCharsets.UTF_8;
                    }
                }
            }

            if ("VERSION".equals(propName)) {
                current.version = rawValue.trim();
                continue;
            }

            current.hasAnyProperty = true;
            String types = extractVcfParamTypes(propName, params);

            switch (propName) {
                case "FN" -> current.fn = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                case "N" -> {
                    List<String> comps = decodeVcfComponents(rawValue, ';', isQp, qpCharset);
                    String fam = comps.size() > 0 ? comps.get(0) : "";
                    String giv = comps.size() > 1 ? comps.get(1) : "";
                    String add = comps.size() > 2 ? comps.get(2) : "";
                    String pre = comps.size() > 3 ? comps.get(3) : "";
                    String suf = comps.size() > 4 ? comps.get(4) : "";
                    current.n = new VcfName(fam, giv, add, pre, suf);
                }
                case "EMAIL" -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    if (val.toLowerCase(Locale.ROOT).startsWith("mailto:")) {
                        val = val.substring(7).trim();
                    }
                    if (!val.isBlank()) {
                        VcfTypedValue entry = new VcfTypedValue(types, val);
                        current.emails.add(entry);
                        if (!groupName.isEmpty()) {
                            pendingGroupRefs.computeIfAbsent(groupName, k -> new ArrayList<>()).add(entry);
                        }
                    }
                }
                case "TEL" -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    if (val.toLowerCase(Locale.ROOT).startsWith("tel:")) {
                        val = val.substring(4).trim();
                    }
                    if (!val.isBlank()) {
                        VcfTypedValue entry = new VcfTypedValue(types, val);
                        current.phones.add(entry);
                        if (!groupName.isEmpty()) {
                            pendingGroupRefs.computeIfAbsent(groupName, k -> new ArrayList<>()).add(entry);
                        }
                    }
                }
                case "TITLE" -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    if (!val.isBlank()) current.titles.add(val);
                }
                case "ORG" -> {
                    List<String> comps = decodeVcfComponents(rawValue, ';', isQp, qpCharset);
                    List<String> nonEmpty = comps.stream().filter(s -> !s.isBlank()).toList();
                    if (!nonEmpty.isEmpty()) {
                        String primary = nonEmpty.get(0);
                        List<String> units = nonEmpty.size() > 1 ? nonEmpty.subList(1, nonEmpty.size()) : List.of();
                        current.org = new VcfOrg(primary, units);
                    }
                }
                case "ADR" -> {
                    List<String> comps = decodeVcfComponents(rawValue, ';', isQp, qpCharset);
                    String poBox = comps.size() > 0 ? comps.get(0) : "";
                    String ext = comps.size() > 1 ? comps.get(1) : "";
                    String street = comps.size() > 2 ? comps.get(2) : "";
                    String city = comps.size() > 3 ? comps.get(3) : "";
                    String region = comps.size() > 4 ? comps.get(4) : "";
                    String postal = comps.size() > 5 ? comps.get(5) : "";
                    String country = comps.size() > 6 ? comps.get(6) : "";
                    if (!poBox.isBlank() || !ext.isBlank() || !street.isBlank() || !city.isBlank()
                            || !region.isBlank() || !postal.isBlank() || !country.isBlank()) {
                        current.adrs.add(new VcfAdr(types, poBox, ext, street, city, region, postal, country));
                    }
                }
                case "BDAY" -> current.bday = normalizeVcardIsoDate(decodeVcfScalar(rawValue.trim(), isQp, qpCharset));
                case "REV" -> {
                    current.rev = normalizeVcardIsoDate(decodeVcfScalar(rawValue.trim(), isQp, qpCharset));
                    current.csvDroppedProperties.add("REV");
                }
                case "ANNIVERSARY" -> {
                    current.anniversary = normalizeVcardIsoDate(decodeVcfScalar(rawValue.trim(), isQp, qpCharset));
                    current.csvDroppedProperties.add("ANNIVERSARY");
                }
                case "UID" -> {
                    current.uid = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    current.csvDroppedProperties.add("UID");
                }
                case "URL" -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    if (!val.isBlank()) {
                        VcfTypedValue entry = new VcfTypedValue(types, val);
                        current.urls.add(entry);
                        if (!groupName.isEmpty()) {
                            pendingGroupRefs.computeIfAbsent(groupName, k -> new ArrayList<>()).add(entry);
                        }
                    }
                }
                case "X-ABLABEL" -> {
                    String cleaned = cleanAppleVcfLabel(decodeVcfScalar(rawValue.trim(), isQp, qpCharset));
                    if (!groupName.isEmpty() && !cleaned.isBlank()) {
                        pendingGroupLabels.put(groupName, cleaned);
                    } else if (!cleaned.isBlank()) {
                        current.extraProps.computeIfAbsent("x-ablabel", k -> new ArrayList<>())
                                .add(new VcfTypedValue(types, cleaned));
                        current.csvDroppedProperties.add("X-ABLABEL");
                    }
                }
                case "CATEGORIES" -> {
                    List<String> cats = decodeVcfComponents(rawValue, ',', isQp, qpCharset);
                    for (String cat : cats) {
                        if (!cat.isBlank()) current.categories.add(cat);
                    }
                }
                case "GEO" -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    current.geoRaw = val;
                    String coordText = val.toLowerCase(Locale.ROOT).startsWith("geo:") ? val.substring(4) : val;
                    String[] parts = coordText.contains(";") ? coordText.split(";") : coordText.split(",");
                    if (parts.length == 2) {
                        try {
                            current.geoLat = Double.parseDouble(parts[0].trim());
                            current.geoLon = Double.parseDouble(parts[1].trim());
                        } catch (NumberFormatException ignored) {}
                    }
                    current.csvDroppedProperties.add("GEO");
                }
                case "TZ" -> {
                    current.tz = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    current.csvDroppedProperties.add("TZ");
                }
                case "NOTE" -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    if (!val.isBlank()) current.notes.add(val);
                }
                case "PHOTO" -> {
                    String trimmedVal = rawValue.trim();
                    String enc = isBase64 || trimmedVal.toLowerCase(Locale.ROOT).contains(";base64,") ? "base64" : "uri";
                    String imgType = resolvePhotoType(params, trimmedVal);
                    boolean hasData = !trimmedVal.isBlank();
                    current.photo = new VcfPhoto(enc, imgType, hasData);
                    if (hasData) {
                        current.csvDroppedProperties.add("PHOTO (base64 data omitted)");
                    }
                }
                default -> {
                    String val = decodeVcfScalar(rawValue.trim(), isQp, qpCharset);
                    if (!val.isBlank()) {
                        current.extraProps.computeIfAbsent(propName.toLowerCase(Locale.ROOT), k -> new ArrayList<>())
                                .add(new VcfTypedValue(types, val));
                        current.csvDroppedProperties.add(propName);
                    }
                }
            }
        }
        return contacts;
    }

    private static List<String> unfoldVcardLines(List<String> rawLines) {
        List<String> unfolded = new ArrayList<>();
        for (String line : rawLines) {
            if (!unfolded.isEmpty() && !line.isEmpty() && (line.charAt(0) == ' ' || line.charAt(0) == '\t')) {
                int last = unfolded.size() - 1;
                unfolded.set(last, unfolded.get(last) + line.substring(1));
            } else if (!unfolded.isEmpty() && isQuotedPrintableSoftBreakContinuation(unfolded.get(unfolded.size() - 1), line)) {
                int last = unfolded.size() - 1;
                String prev = unfolded.get(last);
                unfolded.set(last, prev.substring(0, prev.length() - 1) + line);
            } else {
                unfolded.add(line);
            }
        }
        return unfolded;
    }

    private static boolean isQuotedPrintableSoftBreakContinuation(String prev, String currentLine) {
        if (!prev.endsWith("=")) return false;
        int colon = findFirstUnquotedColon(prev);
        if (colon <= 0) return false;
        String headerUpper = prev.substring(0, colon).toUpperCase(Locale.ROOT);
        if (!headerUpper.contains("QUOTED-PRINTABLE")) return false;
        String curUpper = currentLine.trim().toUpperCase(Locale.ROOT);
        return !curUpper.equals("END:VCARD") && !curUpper.equals("BEGIN:VCARD");
    }

    private static int findFirstUnquotedColon(String line) {
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') inQuotes = !inQuotes;
            else if (ch == ':' && !inQuotes) return i;
        }
        return -1;
    }

    private static List<String> decodeVcfComponents(String raw, char delim, boolean isQp, Charset charset) {
        List<String> rawComps = splitUnescaped(raw, delim);
        List<String> out = new ArrayList<>(rawComps.size());
        for (String comp : rawComps) {
            out.add(decodeVcfScalar(comp.trim(), isQp, charset));
        }
        return out;
    }

    private static List<String> splitUnescaped(String raw, char delim) {
        List<String> parts = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '\\' && i + 1 < raw.length()) {
                cur.append(ch).append(raw.charAt(i + 1));
                i++;
            } else if (ch == delim) {
                parts.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        parts.add(cur.toString());
        return parts;
    }

    private static String decodeVcfScalar(String raw, boolean isQp, Charset charset) {
        String s = isQp ? decodeQuotedPrintable(raw, charset) : raw;
        return unescapeVcf(s);
    }

    private static String decodeQuotedPrintable(String input, Charset charset) {
        if (input == null || !input.contains("=")) return input == null ? "" : input;
        ByteArrayOutputStream out = new ByteArrayOutputStream(input.length());
        int len = input.length();
        for (int i = 0; i < len; i++) {
            char ch = input.charAt(i);
            if (ch == '=') {
                if (i + 2 < len) {
                    int hi = Character.digit(input.charAt(i + 1), 16);
                    int lo = Character.digit(input.charAt(i + 2), 16);
                    if (hi >= 0 && lo >= 0) {
                        out.write((hi << 4) | lo);
                        i += 2;
                        continue;
                    }
                }
                if (i + 1 < len && (input.charAt(i + 1) == '\r' || input.charAt(i + 1) == '\n')) {
                    continue;
                }
                if (i == len - 1) {
                    continue;
                }
                out.write('=');
            } else if (ch < 0x80) {
                out.write(ch);
            } else {
                byte[] utf = String.valueOf(ch).getBytes(charset);
                out.writeBytes(utf);
            }
        }
        return out.toString(charset);
    }

    private static String unescapeVcf(String s) {
        if (s == null || !s.contains("\\")) return s == null ? "" : s;
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '\\' && i + 1 < s.length()) {
                char next = s.charAt(i + 1);
                switch (next) {
                    case 'n', 'N' -> sb.append('\n');
                    case ',', ';', ':', '\\' -> sb.append(next);
                    default -> sb.append(next);
                }
                i++;
            } else {
                sb.append(ch);
            }
        }
        return sb.toString();
    }

    private static void applyVcfGroupLabels(
            VcfContact contact,
            Map<String, List<VcfTypedValue>> groupRefs,
            Map<String, String> groupLabels) {
        if (groupLabels.isEmpty()) return;
        for (var entry : groupLabels.entrySet()) {
            String label = entry.getValue();
            List<VcfTypedValue> targets = groupRefs.get(entry.getKey());
            if (targets != null && !targets.isEmpty()) {
                for (VcfTypedValue tv : targets) {
                    if (tv.type().isBlank()) {
                        replaceGroupedTypedValue(contact.emails, tv, label);
                        replaceGroupedTypedValue(contact.phones, tv, label);
                        replaceGroupedTypedValue(contact.urls, tv, label);
                    }
                }
            }
        }
    }

    private static void replaceGroupedTypedValue(List<VcfTypedValue> list, VcfTypedValue target, String newType) {
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i) == target) {
                list.set(i, new VcfTypedValue(newType, target.value()));
            }
        }
    }

    private static String cleanAppleVcfLabel(String raw) {
        if (raw == null) return "";
        String t = raw.trim();
        if (t.startsWith("_$!<") && t.endsWith(">!$_") && t.length() > 8) {
            return t.substring(4, t.length() - 4).trim();
        }
        return t;
    }

    private static String extractVcfParamTypes(String propName, List<String> params) {
        boolean isPhoto = "PHOTO".equals(propName);
        Set<String> ignored = Set.of("INTERNET", "VOICE", "PREF", "UTF-8", "ISO-8859-1", "QUOTED-PRINTABLE", "BASE64", "8BIT", "7BIT", "BINARY", "B");
        LinkedHashSet<String> specific = new LinkedHashSet<>();

        for (String param : params) {
            String upper = param.toUpperCase(Locale.ROOT);
            if (upper.startsWith("TYPE=")) {
                for (String tok : param.substring(5).replace("\"", "").split(",")) {
                    String clean = cleanAppleVcfLabel(tok);
                    if (clean.isEmpty()) continue;
                    String cUpper = clean.toUpperCase(Locale.ROOT);
                    if (ignored.contains(cUpper)) continue;
                    boolean wasApple = !clean.equals(tok.trim());
                    specific.add(wasApple ? clean : (isPhoto ? cUpper : clean.toLowerCase(Locale.ROOT)));
                }
            } else if (!param.contains("=")) {
                String clean = cleanAppleVcfLabel(param);
                String cUpper = clean.toUpperCase(Locale.ROOT);
                if (!clean.isEmpty() && !ignored.contains(cUpper)) {
                    boolean wasApple = !clean.equals(param.trim());
                    specific.add(wasApple ? clean : (isPhoto ? cUpper : clean.toLowerCase(Locale.ROOT)));
                }
            }
        }
        return String.join(",", specific);
    }

    private static String resolvePhotoType(List<String> params, String rawValue) {
        for (String param : params) {
            String upper = param.toUpperCase(Locale.ROOT);
            if (upper.startsWith("MEDIATYPE=")) {
                String media = upper.substring(10).replace("\"", "").trim();
                int slash = media.indexOf('/');
                return (slash >= 0 ? media.substring(slash + 1) : media).toUpperCase(Locale.ROOT);
            }
        }
        String paramType = extractVcfParamTypes("PHOTO", params);
        if (!paramType.isBlank()) {
            return paramType.split(",")[0].toUpperCase(Locale.ROOT);
        }
        String lower = rawValue.toLowerCase(Locale.ROOT);
        if (lower.startsWith("data:image/")) {
            int semi = lower.indexOf(';', 11);
            int comma = lower.indexOf(',', 11);
            int end = semi >= 0 ? semi : comma;
            if (end > 11) {
                return rawValue.substring(11, end).toUpperCase(Locale.ROOT);
            }
        }
        return "UNKNOWN";
    }

    private static String normalizeVcardIsoDate(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String t = raw.trim();
        Matcher dm = COMPACT_ISO_DATE.matcher(t);
        if (dm.matches()) {
            return dm.group(1) + "-" + dm.group(2) + "-" + dm.group(3);
        }
        Matcher dtm = COMPACT_ISO_DATETIME.matcher(t);
        if (dtm.matches()) {
            String base = dtm.group(1) + "-" + dtm.group(2) + "-" + dtm.group(3)
                    + "T" + dtm.group(4) + ":" + dtm.group(5) + ":" + dtm.group(6);
            String tz = dtm.group(7);
            if (tz == null) return base;
            if (tz.length() == 5 && !tz.contains(":")) {
                tz = tz.substring(0, 3) + ":" + tz.substring(3);
            }
            return base + tz;
        }
        if (t.matches("^--\\d{4}$")) {
            return "--" + t.substring(2, 4) + "-" + t.substring(4, 6);
        }
        return t;
    }

    private static String joinVcfTypes(List<VcfTypedValue> items) {
        boolean anyTyped = items.stream().anyMatch(v -> !v.type().isBlank());
        if (!anyTyped) return "";
        return items.stream().map(VcfTypedValue::type).collect(java.util.stream.Collectors.joining("; "));
    }

    private static String formatVcfOrgForCsv(VcfOrg org) {
        if (org == null) return "";
        List<String> parts = new ArrayList<>();
        if (!org.organization().isBlank()) parts.add(org.organization());
        parts.addAll(org.units());
        return String.join(" / ", parts);
    }

    private static String formatVcfAdrForCsv(VcfAdr adr) {
        List<String> parts = new ArrayList<>(7);
        if (!adr.poBox().isBlank()) parts.add(adr.poBox());
        if (!adr.extended().isBlank()) parts.add(adr.extended());
        if (!adr.street().isBlank()) parts.add(adr.street());
        if (!adr.city().isBlank()) parts.add(adr.city());
        if (!adr.region().isBlank()) parts.add(adr.region());
        if (!adr.postalCode().isBlank()) parts.add(adr.postalCode());
        if (!adr.country().isBlank()) parts.add(adr.country());
        return String.join(", ", parts);
    }

    private static List<Map<String, String>> toTypedJsonList(List<VcfTypedValue> items) {
        List<Map<String, String>> list = new ArrayList<>(items.size());
        for (VcfTypedValue item : items) {
            Map<String, String> entry = new LinkedHashMap<>();
            if (item.type() != null && !item.type().isBlank()) {
                entry.put("type", item.type());
            }
            entry.put("value", item.value());
            list.add(entry);
        }
        return list;
    }

    private static String formatCsvCell(String s) {
        if (s == null || s.isEmpty()) return "";
        if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0 || s.indexOf('\r') >= 0) {
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }
}

