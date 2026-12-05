package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.ProgressListener;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import org.springframework.stereotype.Component;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.Charset;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Adapter converting Plain Text (.txt) files to PDF, DOCX, DOC, ODT, RTF, HTML, MD, SRT, and VTT.
 * Detects BOM and character encodings reliably, preserves Unicode / RTL / Devanagari / emojis,
 * and enforces strict timestamped cue parsing when exporting SRT or VTT subtitles.
 */
@Component
public class TxtConversionAdapter extends BaseDocumentAdapter {

    private static final Set<String> TARGETS = Set.of("pdf", "docx", "odt", "rtf", "html", "md", "pptx", "odp", "srt", "vtt");

    private static final Pattern RANGE_CUE_PATTERN = Pattern.compile(
            "^(\\d{1,2}:)?\\d{2}:\\d{2}[.,]\\d{3}\\s*-->\\s*(\\d{1,2}:)?\\d{2}:\\d{2}[.,]\\d{3}(?:\\s.*)?$"
    );
    private static final Pattern STAMP_LINE_PATTERN = Pattern.compile(
            "^\\s*(?:\\[|\\()?((?:\\d{1,2}:)?\\d{2}:\\d{2}(?:[.,]\\d{1,3})?)(?:\\]|\\))?\\s*(?:-|\\||:)?\\s+(.+)$"
    );

    private record SubtitleCue(String startTimeMsDot, String endTimeMsDot, List<String> lines) {}

    @Override
    public String getName() {
        return "txt-adapter";
    }

    @Override
    protected String sourceFormat() {
        return "txt";
    }

    @Override
    protected Set<String> targetFormats() {
        return TARGETS;
    }

    @Override
    protected boolean convertSpecialTarget(Path source, Path target, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        if ("srt".equals(outExt) || "vtt".equals(outExt)) {
            String raw = readTextSmart(source);
            List<SubtitleCue> cues = parseTimestampedSubtitles(raw);
            if (listener != null) listener.onProgress(65);
            if ("srt".equals(outExt)) {
                writeSrt(cues, target);
            } else {
                writeVtt(cues, target);
            }
            return true;
        }
        return false;
    }

    @Override
    public StructuredDocument parse(Path source, ConversionOptions options) throws Exception {
        String raw = readTextSmart(source);
        if (raw.isBlank()) {
            throw new ConversionException("EMPTY_FILE: This text file contains no readable content.");
        }

        String normalized = raw.replace("\r\n", "\n").replace("\r", "\n");
        String[] paragraphs = normalized.split("\\n\\s*\\n");
        List<DocBlock> blocks = new ArrayList<>();

        for (int idx = 0; idx < paragraphs.length; idx++) {
            String para = paragraphs[idx];
            String[] lines = para.split("\n");
            List<String> nonEmpty = new ArrayList<>();
            for (String l : lines) {
                String t = l.stripTrailing();
                if (!t.isBlank()) nonEmpty.add(t);
            }
            if (nonEmpty.isEmpty()) continue;

            if (idx == 0 && nonEmpty.size() == 1 && nonEmpty.get(0).trim().length() < 90) {
                String heading = nonEmpty.get(0).trim();
                blocks.add(new ParagraphBlock(
                        List.of(new StyledRun(heading, true, false, false, false, false, null, 15.0f)),
                        1, false, false, 0, 0, "left", false, false
                ));
                continue;
            }

            for (String line : nonEmpty) {
                String trimmed = line.trim();
                if (trimmed.startsWith("- ") || trimmed.startsWith("* ") || trimmed.startsWith("\u2022 ")) {
                    blocks.add(new ParagraphBlock(
                            List.of(new StyledRun(trimmed.substring(2).trim(), false, false, false, StructuredDocument.BASE_FONT_SIZE)),
                            0, true, false, 0, 0, "left", false, false
                    ));
                } else {
                    blocks.add(new ParagraphBlock(
                            List.of(new StyledRun(trimmed, false, false, false, StructuredDocument.BASE_FONT_SIZE)),
                            0, false, false, 0, 0, "left", false, false
                    ));
                }
            }
        }

        if (blocks.isEmpty()) {
            throw new ConversionException("EMPTY_FILE: This text file contains no readable content.");
        }

        String title = source.getFileName() != null ? source.getFileName().toString() : "Document";
        if (title.contains(".")) title = title.substring(0, title.lastIndexOf('.'));
        return new StructuredDocument(new Metadata(title, null, "en"), blocks);
    }

    public static String readTextSmart(Path source) throws IOException {
        byte[] bytes = Files.readAllBytes(source);
        if (bytes.length == 0) return "";
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
            return new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8);
        }
        if (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFE && (bytes[1] & 0xFF) == 0xFF) {
            return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE);
        }
        if (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xFE) {
            return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE);
        }
        try {
            CharBuffer decoded = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes));
            return decoded.toString();
        } catch (CharacterCodingException e) {
            return new String(bytes, Charset.forName("windows-1252"));
        }
    }

    /**
     * Parses explicit timestamped cues when present or generates sequential timed subtitle cues
     * automatically from plain text lines and sentences so any readable TXT converts cleanly to SRT/VTT.
     */
    private List<SubtitleCue> parseTimestampedSubtitles(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new ConversionException("EMPTY_FILE: This text file contains no readable content.");
        }
        String[] lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n");

        List<SubtitleCue> rangeCues = new ArrayList<>();
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (!RANGE_CUE_PATTERN.matcher(line).matches()) continue;

            String[] parts = line.split("\\s*-->\\s*");
            String startDot = normalizeTimestampToVtt(parts[0].trim());
            String endRaw = parts[1].trim().split("\\s+")[0];
            String endDot = normalizeTimestampToVtt(endRaw);
            List<String> cueLines = new ArrayList<>();
            int j = i + 1;
            while (j < lines.length && !lines[j].trim().isEmpty()) {
                cueLines.add(lines[j].trim());
                j++;
            }
            if (!cueLines.isEmpty()) {
                rangeCues.add(new SubtitleCue(startDot, endDot, cueLines));
            }
            i = j;
        }
        if (!rangeCues.isEmpty()) {
            return rangeCues;
        }

        // Parse explicit timestamped transcript lines like "[00:00:01] Text" or "00:00:05.200 - Text"
        record TimedLine(long startMs, String text) {}
        List<TimedLine> stamped = new ArrayList<>();
        for (String line : lines) {
            Matcher m = STAMP_LINE_PATTERN.matcher(line);
            if (m.find()) {
                long ms = parseTimestampMillis(m.group(1));
                String text = m.group(2).trim();
                if (ms >= 0 && !text.isEmpty()) {
                    stamped.add(new TimedLine(ms, text));
                }
            }
        }
        if (!stamped.isEmpty()) {
            List<SubtitleCue> derivedCues = new ArrayList<>();
            for (int i = 0; i < stamped.size(); i++) {
                long start = stamped.get(i).startMs();
                long end = (i + 1 < stamped.size() && stamped.get(i + 1).startMs() > start)
                        ? stamped.get(i + 1).startMs()
                        : start + 4000L;
                derivedCues.add(new SubtitleCue(formatMillisVtt(start), formatMillisVtt(end), List.of(stamped.get(i).text())));
            }
            return derivedCues;
        }

        return buildAutoTimedSubtitles(lines);
    }

    private List<SubtitleCue> buildAutoTimedSubtitles(String[] lines) {
        List<String> segments = new ArrayList<>();
        for (String rawLine : lines) {
            String trimmed = rawLine == null ? "" : rawLine.trim().replaceAll("\\s+", " ");
            if (trimmed.isEmpty()) continue;
            // Split long paragraphs along sentence boundaries before wrapping into subtitle chunks
            if (trimmed.length() > 84) {
                String[] sentences = trimmed.split("(?<=[.!?])\\s+");
                for (String s : sentences) {
                    String st = s.trim();
                    if (st.isEmpty()) continue;
                    if (st.length() <= 84) {
                        segments.add(st);
                    } else {
                        appendWrappedChunks(st, 84, segments);
                    }
                }
            } else {
                segments.add(trimmed);
            }
        }
        if (segments.isEmpty()) {
            throw new ConversionException("EMPTY_FILE: This text file contains no readable content.");
        }

        List<SubtitleCue> cues = new ArrayList<>(segments.size());
        long cursorMs = 0L;
        for (String seg : segments) {
            long durationMs = Math.max(2000L, Math.min(6000L, Math.round(seg.length() * 65.0)));
            List<String> wrapped = wrapSubtitleLines(seg, 42);
            cues.add(new SubtitleCue(formatMillisVtt(cursorMs), formatMillisVtt(cursorMs + durationMs), wrapped));
            cursorMs += durationMs;
        }
        return cues;
    }

    private static void appendWrappedChunks(String text, int maxChunkLen, List<String> out) {
        String[] words = text.split("\\s+");
        StringBuilder cur = new StringBuilder();
        for (String w : words) {
            if (cur.isEmpty()) {
                cur.append(w);
            } else if (cur.length() + 1 + w.length() <= maxChunkLen) {
                cur.append(' ').append(w);
            } else {
                out.add(cur.toString());
                cur.setLength(0);
                cur.append(w);
            }
        }
        if (!cur.isEmpty()) out.add(cur.toString());
    }

    private static List<String> wrapSubtitleLines(String text, int maxLineLen) {
        if (text.length() <= maxLineLen) return List.of(text);
        List<String> wrapped = new ArrayList<>(2);
        appendWrappedChunks(text, maxLineLen, wrapped);
        return wrapped;
    }

    private void writeSrt(List<SubtitleCue> cues, Path target) throws IOException {
        try (BufferedWriter w = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            int idx = 1;
            for (SubtitleCue cue : cues) {
                w.write(String.valueOf(idx++));
                w.newLine();
                w.write(cue.startTimeMsDot().replace('.', ',') + " --> " + cue.endTimeMsDot().replace('.', ','));
                w.newLine();
                for (String l : cue.lines()) {
                    w.write(l);
                    w.newLine();
                }
                w.newLine();
            }
        }
    }

    private void writeVtt(List<SubtitleCue> cues, Path target) throws IOException {
        try (BufferedWriter w = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            w.write("WEBVTT");
            w.newLine();
            w.newLine();
            for (SubtitleCue cue : cues) {
                w.write(cue.startTimeMsDot() + " --> " + cue.endTimeMsDot());
                w.newLine();
                for (String l : cue.lines()) {
                    w.write(l);
                    w.newLine();
                }
                w.newLine();
            }
        }
    }

    private String normalizeTimestampToVtt(String raw) {
        String dot = raw.replace(',', '.');
        if (dot.indexOf(':') == dot.lastIndexOf(':')) {
            return "00:" + dot;
        }
        return dot;
    }

    private long parseTimestampMillis(String raw) {
        String clean = raw.replace(',', '.').trim();
        String[] hms = clean.split(":");
        try {
            long hours = 0;
            long minutes;
            double seconds;
            if (hms.length == 3) {
                hours = Long.parseLong(hms[0]);
                minutes = Long.parseLong(hms[1]);
                seconds = Double.parseDouble(hms[2]);
            } else if (hms.length == 2) {
                minutes = Long.parseLong(hms[0]);
                seconds = Double.parseDouble(hms[1]);
            } else {
                return -1;
            }
            return (hours * 3600_000L) + (minutes * 60_000L) + Math.round(seconds * 1000.0);
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private String formatMillisVtt(long totalMs) {
        long ms = totalMs % 1000L;
        long totalSec = totalMs / 1000L;
        long sec = totalSec % 60L;
        long min = (totalSec / 60L) % 60L;
        long hr = totalSec / 3600L;
        return String.format(Locale.ROOT, "%02d:%02d:%02d.%03d", hr, min, sec, ms);
    }
}
