package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Adapter converting Rich Text Format (.rtf) files to DOCX, DOC, PDF, ODT, HTML, MD, and TXT.
 * Parses ANSI codepage escapes, Unicode RTF control words, inline bold/italic/underline/strike,
 * alignment, lists, hyperlinks, tables, metadata, and embedded PNG/JPEG pictures.
 */
@Component
public class RtfConversionAdapter extends BaseDocumentAdapter {

    private static final Set<String> TARGETS = Set.of("docx", "pdf", "odt", "html", "md", "txt", "pptx", "odp");

    @Override
    public String getName() {
        return "rtf-adapter";
    }

    @Override
    protected String sourceFormat() {
        return "rtf";
    }

    @Override
    protected Set<String> targetFormats() {
        return TARGETS;
    }

    private static final class StyleState {
        boolean bold;
        boolean italic;
        boolean underline;
        boolean strike;
        int fontSizeHalfPt = 22;
        int fontIdx = 0;
        int cf = 0;
        int highlight = 0;

        StyleState copy() {
            StyleState s = new StyleState();
            s.bold = bold;
            s.italic = italic;
            s.underline = underline;
            s.strike = strike;
            s.fontSizeHalfPt = fontSizeHalfPt;
            s.fontIdx = fontIdx;
            s.cf = cf;
            s.highlight = highlight;
            return s;
        }
    }

    @Override
    public StructuredDocument parse(Path source, ConversionOptions options) throws Exception {
        byte[] rawBytes = Files.readAllBytes(source);
        if (rawBytes.length < 5) {
            throw new ConversionException("CORRUPTED_FILE: This file is not a valid RTF document.");
        }
        String rtf = new String(rawBytes, StandardCharsets.ISO_8859_1);
        if (!rtf.trim().startsWith("{\\rtf")) {
            throw new ConversionException("CORRUPTED_FILE: Invalid RTF header signature.");
        }

        Charset ansiCharset = resolveRtfCharset(rtf);
        Map<Integer, String> fontTable = parseRtfFontTable(rtf);
        List<String> colorTable = parseRtfColorTable(rtf);
        String title = extractInfoField(rtf, "title");
        String author = extractInfoField(rtf, "author");

        List<DocBlock> blocks = new ArrayList<>();
        List<StyledRun> currentRuns = new ArrayList<>();
        StringBuilder currentRunText = new StringBuilder();
        String currentAlign = "left";
        boolean isListItem = false;
        boolean nextPageBreak = false;

        List<String> currentRowCells = new ArrayList<>();
        List<TableCell> currentRichCells = new ArrayList<>();
        List<List<String>> tableRows = new ArrayList<>();
        List<List<TableCell>> tableRichRows = new ArrayList<>();
        List<Integer> currentRowCellX = new ArrayList<>();
        boolean inTable = false;

        Deque<StyleState> styleStack = new ArrayDeque<>();
        StyleState currentStyle = new StyleState();

        int skipDepth = -1;
        int pictDepth = -1;
        int fieldDepth = -1;
        StringBuilder pictHex = new StringBuilder();
        String pictMime = "image/png";
        StringBuilder fieldInst = new StringBuilder();
        StringBuilder fieldResult = new StringBuilder();
        boolean inFieldInst = false;
        boolean inFieldResult = false;
        int depth = 0;
        int len = rtf.length();

        ByteArrayOutputStream hexEscapeBuf = new ByteArrayOutputStream();

        for (int i = 0; i < len; i++) {
            char ch = rtf.charAt(i);
            if (ch == '{') {
                flushHexBuffer(hexEscapeBuf, ansiCharset, currentRunText);
                flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                styleStack.push(currentStyle.copy());
                depth++;
                if (skipDepth == -1 && pictDepth == -1) {
                    String ahead = rtf.substring(i + 1, Math.min(len, i + 32));
                    if (ahead.startsWith("\\pict")) {
                        pictDepth = depth;
                        pictHex.setLength(0);
                        pictMime = "image/png";
                    } else if (ahead.startsWith("\\field")) {
                        fieldDepth = depth;
                        fieldInst.setLength(0);
                        fieldResult.setLength(0);
                        inFieldInst = false;
                        inFieldResult = false;
                    } else if (fieldDepth != -1 && (ahead.startsWith("\\*\\fldinst") || ahead.startsWith("\\fldinst"))) {
                        inFieldInst = true;
                        inFieldResult = false;
                    } else if (fieldDepth != -1 && ahead.startsWith("\\fldrslt")) {
                        inFieldResult = true;
                        inFieldInst = false;
                    } else if (ahead.startsWith("\\*") && ahead.contains("\\shppict")) {
                        // Enter shppict so inner \pict is captured
                    } else if (ahead.startsWith("\\*") || ahead.startsWith("\\fonttbl") || ahead.startsWith("\\colortbl")
                            || ahead.startsWith("\\stylesheet") || ahead.startsWith("\\info")
                            || ahead.startsWith("\\nonshppict") || ahead.startsWith("\\object")
                            || ahead.startsWith("\\header") || ahead.startsWith("\\footer")) {
                        skipDepth = depth;
                    }
                }
                continue;
            }
            if (ch == '}') {
                flushHexBuffer(hexEscapeBuf, ansiCharset, currentRunText);
                if (fieldDepth != -1 && depth > fieldDepth) {
                    inFieldInst = false;
                    inFieldResult = false;
                }
                if (depth == fieldDepth) {
                    String linkUrl = extractHyperlinkUrl(fieldInst.toString());
                    String linkText = fieldResult.toString().trim();
                    if (!linkText.isEmpty()) {
                        flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                        String ff = fontTable.get(currentStyle.fontIdx);
                        String col = resolveColorFromTable(colorTable, currentStyle.cf, true);
                        String hi = resolveColorFromTable(colorTable, currentStyle.highlight, false);
                        currentRuns.add(new StyledRun(linkText, currentStyle.bold, currentStyle.italic,
                                linkUrl != null || currentStyle.underline, currentStyle.strike,
                                StructuredDocument.isMonospaceFont(ff), linkUrl,
                                Math.max(8f, currentStyle.fontSizeHalfPt / 2f), col, ff, hi));
                    }
                    fieldDepth = -1;
                    inFieldInst = false;
                    inFieldResult = false;
                }
                if (depth == pictDepth) {
                    if (pictHex.length() >= 32) {
                        try {
                            byte[] imgBytes = HexFormat.of().parseHex(pictHex.toString());
                            ImageBlock ib = StructuredDocument.buildNormalizedImage(imgBytes, pictMime, 0, 0, "center", "Embedded RTF image");
                            if (ib != null) {
                                flushPendingRtfTable(currentRowCells, currentRichCells, tableRows, tableRichRows, currentRowCellX, blocks);
                                flushParagraph(currentRuns, currentRunText, currentStyle, fontTable, colorTable, currentAlign, isListItem, nextPageBreak, blocks);
                                isListItem = false;
                                nextPageBreak = false;
                                blocks.add(ib);
                            }
                        } catch (Exception ignored) {}
                    }
                    pictHex.setLength(0);
                    pictDepth = -1;
                }
                if (depth == skipDepth) {
                    skipDepth = -1;
                }
                flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                if (!styleStack.isEmpty()) {
                    currentStyle = styleStack.pop();
                }
                depth = Math.max(0, depth - 1);
                continue;
            }
            if (pictDepth != -1) {
                if (ch == '\\' && i + 1 < len) {
                    Matcher pm = Pattern.compile("^\\\\([a-zA-Z]+)(-?\\d+)? ?").matcher(rtf.substring(i));
                    if (pm.find()) {
                        String word = pm.group(1);
                        if ("jpegblip".equals(word)) pictMime = "image/jpeg";
                        else if ("pngblip".equals(word)) pictMime = "image/png";
                        i += pm.group(0).length() - 1;
                    }
                } else if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
                    pictHex.append(ch);
                }
                continue;
            }
            if (skipDepth != -1 && !(fieldDepth != -1 && inFieldInst)) {
                continue;
            }
            if (ch == '\r' || ch == '\n') continue;

            if (fieldDepth != -1 && inFieldInst) {
                fieldInst.append(ch);
                continue;
            }

            if (ch == '\\' && i + 1 < len) {
                char next = rtf.charAt(i + 1);
                if (next == '\\' || next == '{' || next == '}') {
                    flushHexBuffer(hexEscapeBuf, ansiCharset, currentRunText);
                    appendTextTarget(next, inFieldResult, fieldResult, currentRunText);
                    i++;
                    continue;
                }
                if (next == '\'' && i + 3 < len) {
                    try {
                        int bVal = Integer.parseInt(rtf.substring(i + 2, i + 4), 16);
                        if (inFieldResult) {
                            fieldResult.append((char) bVal);
                        } else {
                            hexEscapeBuf.write(bVal);
                        }
                    } catch (NumberFormatException ignored) {}
                    i += 3;
                    continue;
                }
                flushHexBuffer(hexEscapeBuf, ansiCharset, currentRunText);
                if (next == '~') {
                    appendTextTarget(' ', inFieldResult, fieldResult, currentRunText);
                    i++;
                    continue;
                }
                if (next == '-' || next == '_') {
                    appendTextTarget('-', inFieldResult, fieldResult, currentRunText);
                    i++;
                    continue;
                }
                Matcher m = Pattern.compile("^\\\\([a-zA-Z]+)(-?\\d+)? ?").matcher(rtf.substring(i));
                if (m.find()) {
                    String word = m.group(1);
                    String param = m.group(2);
                    i += m.group(0).length() - 1;
                    switch (word) {
                        case "b" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            currentStyle.bold = !"0".equals(param);
                        }
                        case "i" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            currentStyle.italic = !"0".equals(param);
                        }
                        case "ul" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            currentStyle.underline = !"0".equals(param);
                        }
                        case "ulnone" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            currentStyle.underline = false;
                        }
                        case "strike" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            currentStyle.strike = !"0".equals(param);
                        }
                        case "f" -> {
                            if (param != null) {
                                try {
                                    flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                                    currentStyle.fontIdx = Integer.parseInt(param);
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        case "cf" -> {
                            if (param != null) {
                                try {
                                    flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                                    currentStyle.cf = Integer.parseInt(param);
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        case "highlight", "chcbpat", "cb" -> {
                            if (param != null) {
                                try {
                                    flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                                    currentStyle.highlight = Integer.parseInt(param);
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        case "fs" -> {
                            if (param != null) {
                                try {
                                    flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                                    currentStyle.fontSizeHalfPt = Math.max(14, Integer.parseInt(param));
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        case "plain" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            currentStyle.bold = false;
                            currentStyle.italic = false;
                            currentStyle.underline = false;
                            currentStyle.strike = false;
                            currentStyle.fontSizeHalfPt = 22;
                            currentStyle.cf = 0;
                            currentStyle.highlight = 0;
                        }
                        case "ql" -> currentAlign = "left";
                        case "qc" -> currentAlign = "center";
                        case "qr" -> currentAlign = "right";
                        case "qj" -> currentAlign = "justify";
                        case "page" -> nextPageBreak = true;
                        case "par", "line" -> {
                            if (inTable) {
                                flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                                appendSpaceIfNeeded(currentRunText);
                            } else {
                                if (!currentRuns.isEmpty() || !currentRunText.isEmpty() || !tableRows.isEmpty()) {
                                    flushPendingRtfTable(currentRowCells, currentRichCells, tableRows, tableRichRows, currentRowCellX, blocks);
                                }
                                flushParagraph(currentRuns, currentRunText, currentStyle, fontTable, colorTable, currentAlign, isListItem, nextPageBreak, blocks);
                                isListItem = false;
                                nextPageBreak = false;
                            }
                        }
                        case "tab" -> currentRunText.append("    ");
                        case "emdash" -> currentRunText.append('\u2014');
                        case "endash" -> currentRunText.append('\u2013');
                        case "bullet" -> {
                            if (currentRuns.isEmpty() && currentRunText.isEmpty()) isListItem = true;
                            else currentRunText.append("\u2022 ");
                        }
                        case "lquote", "rquote" -> currentRunText.append('\'');
                        case "ldblquote", "rdblquote" -> currentRunText.append('"');
                        case "trowd" -> {
                            if (!inTable && (!currentRuns.isEmpty() || !currentRunText.isEmpty())) {
                                flushParagraph(currentRuns, currentRunText, currentStyle, fontTable, colorTable, currentAlign, isListItem, nextPageBreak, blocks);
                                isListItem = false;
                                nextPageBreak = false;
                            }
                            currentRowCellX.clear();
                            inTable = true;
                        }
                        case "intbl" -> {
                            if (!inTable && (!currentRuns.isEmpty() || !currentRunText.isEmpty())) {
                                flushParagraph(currentRuns, currentRunText, currentStyle, fontTable, colorTable, currentAlign, isListItem, nextPageBreak, blocks);
                                isListItem = false;
                                nextPageBreak = false;
                            }
                            inTable = true;
                        }
                        case "cellx" -> {
                            if (param != null) {
                                try { currentRowCellX.add(Integer.parseInt(param)); } catch (NumberFormatException ignored) {}
                            }
                        }
                        case "cell" -> {
                            flushRun(currentRunText, currentStyle, currentRuns, fontTable, colorTable);
                            List<StyledRun> cellRuns = new ArrayList<>(currentRuns);
                            StringBuilder cellText = new StringBuilder();
                            for (StyledRun sr : cellRuns) cellText.append(sr.text());
                            currentRuns.clear();
                            currentRowCells.add(cellText.toString().trim());
                            currentRichCells.add(new TableCell(cellRuns, currentAlign, null));
                        }
                        case "row" -> {
                            if (!currentRowCells.isEmpty()) {
                                tableRows.add(new ArrayList<>(currentRowCells));
                                tableRichRows.add(new ArrayList<>(currentRichCells));
                                currentRowCells.clear();
                                currentRichCells.clear();
                            }
                            inTable = false;
                        }
                        case "pard" -> {
                            inTable = false;
                            currentAlign = "left";
                        }
                        case "u" -> {
                            if (param != null) {
                                try {
                                    int cp = Integer.parseInt(param);
                                    if (cp < 0) cp += 65536;
                                    appendTextTarget((char) cp, inFieldResult, fieldResult, currentRunText);
                                    if (i + 1 < len && rtf.charAt(i + 1) == '?') i++;
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        default -> {}
                    }
                    continue;
                }
            }

            flushHexBuffer(hexEscapeBuf, ansiCharset, currentRunText);
            appendTextTarget(ch, inFieldResult, fieldResult, currentRunText);
        }

        flushHexBuffer(hexEscapeBuf, ansiCharset, currentRunText);
        if (!currentRowCells.isEmpty()) {
            tableRows.add(currentRowCells);
            tableRichRows.add(currentRichCells);
        }
        if (!tableRows.isEmpty()) blocks.add(buildRtfTableBlock(tableRows, tableRichRows, currentRowCellX));
        flushParagraph(currentRuns, currentRunText, currentStyle, fontTable, colorTable, currentAlign, isListItem, nextPageBreak, blocks);

        if (blocks.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: No readable content found in this RTF document.");
        }
        return new StructuredDocument(new Metadata(title, author, "en"), blocks);
    }

    private void flushPendingRtfTable(
            List<String> currentRowCells, List<TableCell> currentRichCells,
            List<List<String>> tableRows, List<List<TableCell>> tableRichRows,
            List<Integer> currentRowCellX, List<DocBlock> blocks
    ) {
        if (!currentRowCells.isEmpty()) {
            tableRows.add(new ArrayList<>(currentRowCells));
            tableRichRows.add(new ArrayList<>(currentRichCells));
            currentRowCells.clear();
            currentRichCells.clear();
        }
        if (!tableRows.isEmpty()) {
            blocks.add(buildRtfTableBlock(tableRows, tableRichRows, currentRowCellX));
            tableRows.clear();
            tableRichRows.clear();
            currentRowCellX.clear();
        }
    }

    private TableBlock buildRtfTableBlock(List<List<String>> rows, List<List<TableCell>> richRows, List<Integer> cellX) {
        List<String> aligns = new ArrayList<>();
        if (!richRows.isEmpty()) {
            for (TableCell c : richRows.get(0)) aligns.add(c.align() != null ? c.align() : "left");
        }
        List<Double> fracs = List.of();
        if (!cellX.isEmpty()) {
            List<Double> raw = new ArrayList<>(cellX.size());
            double prev = 0;
            double sum = 0;
            for (int x : cellX) {
                double w = Math.max(120, x - prev);
                prev = x;
                raw.add(w);
                sum += w;
            }
            final double totalSum = sum;
            if (totalSum > 0) fracs = raw.stream().map(w -> w / totalSum).toList();
        }
        return new TableBlock(new ArrayList<>(rows), aligns, true, new ArrayList<>(richRows), fracs);
    }

    private Map<Integer, String> parseRtfFontTable(String rtf) {
        Map<Integer, String> map = new HashMap<>();
        int start = rtf.indexOf("{\\fonttbl");
        if (start < 0) return map;
        int depth = 0;
        int end = start;
        for (int i = start; i < Math.min(rtf.length(), start + 16384); i++) {
            char c = rtf.charAt(i);
            if (c == '{') depth++;
            else if (c == '}') {
                depth--;
                if (depth == 0) {
                    end = i + 1;
                    break;
                }
            }
        }
        String tbl = rtf.substring(start, end);
        Matcher m = Pattern.compile("\\{\\\\f(\\d+)(?:\\\\[a-zA-Z]+-?\\d*\\s*)+([^;{}]+);").matcher(tbl);
        while (m.find()) {
            try {
                int idx = Integer.parseInt(m.group(1));
                String name = StructuredDocument.sanitizeFontFamily(m.group(2));
                if (name != null) map.put(idx, name);
            } catch (NumberFormatException ignored) {}
        }
        return map;
    }

    private List<String> parseRtfColorTable(String rtf) {
        List<String> colors = new ArrayList<>();
        colors.add(null); // index 0 = auto
        int start = rtf.indexOf("{\\colortbl");
        if (start < 0) return colors;
        int depth = 0;
        int end = start;
        for (int i = start; i < Math.min(rtf.length(), start + 8192); i++) {
            char c = rtf.charAt(i);
            if (c == '{') depth++;
            else if (c == '}') {
                depth--;
                if (depth == 0) {
                    end = i + 1;
                    break;
                }
            }
        }
        String inner = rtf.substring(start + "{\\colortbl".length(), Math.max(start + 10, end - 1));
        String[] entries = inner.split(";", -1);
        for (int i = 0; i < entries.length - 1; i++) {
            String entry = entries[i].trim();
            if (entry.isEmpty()) {
                if (i > 0) colors.add(null);
                continue;
            }
            int r = extractRgbComp(entry, "red");
            int g = extractRgbComp(entry, "green");
            int b = extractRgbComp(entry, "blue");
            if (r >= 0 && g >= 0 && b >= 0) {
                colors.add(String.format("%02X%02X%02X", r, g, b));
            } else {
                colors.add(null);
            }
        }
        return colors;
    }

    private int extractRgbComp(String entry, String comp) {
        Matcher m = Pattern.compile("\\\\" + comp + "(\\d+)").matcher(entry);
        return m.find() ? Math.min(255, Math.max(0, Integer.parseInt(m.group(1)))) : -1;
    }

    private String resolveColorFromTable(List<String> colorTable, int idx, boolean ignoreBlack) {
        if (idx <= 0 || colorTable == null || idx >= colorTable.size()) return null;
        String hex = colorTable.get(idx);
        if (hex == null) return null;
        if (ignoreBlack && "000000".equalsIgnoreCase(hex)) return null;
        if (!ignoreBlack && "FFFFFF".equalsIgnoreCase(hex)) return null;
        return hex;
    }

    private void appendTextTarget(char ch, boolean inFieldResult, StringBuilder fieldResult, StringBuilder runText) {
        if (inFieldResult) fieldResult.append(ch);
        else runText.append(ch);
    }

    private void flushHexBuffer(ByteArrayOutputStream buf, Charset charset, StringBuilder out) {
        if (buf.size() > 0) {
            out.append(new String(buf.toByteArray(), charset));
            buf.reset();
        }
    }

    private void flushRun(StringBuilder runText, StyleState st, List<StyledRun> runs,
                          Map<Integer, String> fontTable, List<String> colorTable) {
        if (runText.length() == 0) return;
        float pt = Math.max(8.5f, st.fontSizeHalfPt / 2.0f);
        String rawFf = fontTable.get(st.fontIdx);
        String ff = (st.fontIdx == 0 && "Helvetica".equalsIgnoreCase(rawFf)) ? null : rawFf;
        String col = resolveColorFromTable(colorTable, st.cf, true);
        String hi = resolveColorFromTable(colorTable, st.highlight, false);
        runs.add(new StyledRun(runText.toString(), st.bold, st.italic, st.underline, st.strike,
                StructuredDocument.isMonospaceFont(rawFf), null, pt, col, ff, hi));
        runText.setLength(0);
    }

    private void flushParagraph(List<StyledRun> runs, StringBuilder runText, StyleState st,
                                Map<Integer, String> fontTable, List<String> colorTable,
                                String align, boolean isList, boolean pageBreak, List<DocBlock> blocks) {
        flushRun(runText, st, runs, fontTable, colorTable);
        if (runs.isEmpty()) return;
        String combined = runs.stream().map(StyledRun::text).reduce("", String::concat).trim();
        if (combined.isEmpty()) {
            runs.clear();
            return;
        }
        int headingLevel = 0;
        float maxPt = 0f;
        boolean allBold = true;
        for (StyledRun sr : runs) {
            maxPt = Math.max(maxPt, sr.fontSizePt());
            if (!sr.bold() && !sr.text().isBlank()) allBold = false;
        }
        if (maxPt >= 16f && combined.length() < 120) headingLevel = 1;
        else if ((maxPt >= 13.5f || (allBold && combined.length() < 80)) && blocks.isEmpty()) headingLevel = 2;

        blocks.add(new ParagraphBlock(new ArrayList<>(runs), headingLevel, isList, false, 0, 0, align, false, pageBreak));
        runs.clear();
    }

    private void appendSpaceIfNeeded(StringBuilder sb) {
        if (sb.length() > 0 && sb.charAt(sb.length() - 1) != ' ') sb.append(' ');
    }

    private Charset resolveRtfCharset(String rtf) {
        Matcher m = Pattern.compile("\\\\ansicpg(\\d+)").matcher(rtf.substring(0, Math.min(rtf.length(), 512)));
        if (m.find()) {
            String cp = m.group(1);
            if ("65001".equals(cp)) return StandardCharsets.UTF_8;
            try {
                return Charset.forName("windows-" + cp);
            } catch (Exception ignored) {}
        }
        return Charset.forName("windows-1252");
    }

    private String extractInfoField(String rtf, String field) {
        Matcher m = Pattern.compile("\\{\\\\" + field + "\\s+([^}]+)\\}").matcher(rtf.substring(0, Math.min(rtf.length(), 4096)));
        return m.find() ? m.group(1).trim() : null;
    }

    private String extractHyperlinkUrl(String fldInst) {
        if (fldInst == null || !fldInst.toUpperCase(Locale.ROOT).contains("HYPERLINK")) return null;
        Matcher q = Pattern.compile("HYPERLINK\\s+\"([^\"]+)\"", Pattern.CASE_INSENSITIVE).matcher(fldInst);
        if (q.find()) return q.group(1).trim();
        Matcher bare = Pattern.compile("HYPERLINK\\s+(\\S+)", Pattern.CASE_INSENSITIVE).matcher(fldInst);
        return bare.find() ? bare.group(1).trim() : null;
    }
}
