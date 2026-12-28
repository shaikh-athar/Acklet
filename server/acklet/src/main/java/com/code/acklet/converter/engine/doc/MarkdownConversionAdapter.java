package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Adapter converting Markdown (.md / .markdown) files to PDF, DOCX, DOC, ODT, RTF, HTML, and TXT.
 * Parses headings, fenced code blocks, inline formatting, blockquotes, ordered/unordered nested lists,
 * aligned GFM pipe tables, hyperlinks, horizontal rules, and base64 data-URI images.
 */
@Component
public class MarkdownConversionAdapter extends BaseDocumentAdapter {

    private static final Set<String> TARGETS = Set.of("pdf", "docx", "odt", "rtf", "html", "txt", "pptx", "odp");
    private static final Pattern ATX_HEADING = Pattern.compile("^(#{1,6})\\s+(.+?)\\s*#*$");
    private static final Pattern FENCE_START = Pattern.compile("^(?:```|~~~)\\s*([a-zA-Z0-9_+-]*)\\s*$");
    private static final Pattern ORDERED_ITEM = Pattern.compile("^(\\s*)(\\d+)\\.\\s+(.+)$");
    private static final Pattern UNORDERED_ITEM = Pattern.compile("^(\\s*)[-*+]\\s+(.+)$");
    private static final Pattern HR_LINE = Pattern.compile("^\\s*(?:[-*_]\\s*){3,}$");
    private static final Pattern IMAGE_LINE = Pattern.compile("^\\s*!\\[([^\\]]*)\\]\\(([^)\\s]+)(?:\\s+\"[^\"]*\")?\\)\\s*$");
    private static final Pattern TABLE_SEP = Pattern.compile("^\\|?(?:\\s*:?-{2,}:?\\s*\\|)+\\s*:?-{2,}:?\\s*\\|?$");

    @Override
    public String getName() {
        return "markdown-adapter";
    }

    @Override
    protected String sourceFormat() {
        return "md";
    }

    @Override
    protected Set<String> targetFormats() {
        return TARGETS;
    }

    @Override
    public StructuredDocument parse(Path source, ConversionOptions options) throws Exception {
        String raw = TxtConversionAdapter.readTextSmart(source);
        if (raw.isBlank()) {
            throw new ConversionException("EMPTY_FILE: This Markdown file is empty.");
        }

        String[] lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
        List<DocBlock> blocks = new ArrayList<>();
        String docTitle = null;

        int i = 0;
        while (i < lines.length) {
            String line = lines[i];
            String trimmed = line.trim();

            if (trimmed.isEmpty()) {
                i++;
                continue;
            }

            // 1. Fenced code block
            Matcher fenceM = FENCE_START.matcher(trimmed);
            if (fenceM.matches()) {
                String lang = fenceM.group(1);
                String fenceToken = trimmed.startsWith("~~~") ? "~~~" : "```";
                StringBuilder code = new StringBuilder();
                i++;
                while (i < lines.length && !lines[i].trim().startsWith(fenceToken)) {
                    if (code.length() > 0) code.append('\n');
                    code.append(lines[i]);
                    i++;
                }
                i++; // consume closing fence
                blocks.add(new CodeBlock(code.toString(), lang));
                continue;
            }

            // 2. ATX Headings (# .. ######)
            Matcher hMatch = ATX_HEADING.matcher(trimmed);
            if (hMatch.matches()) {
                int lvl = Math.min(6, hMatch.group(1).length());
                String headingTxt = hMatch.group(2).trim();
                if (docTitle == null && lvl == 1) docTitle = stripMarkdownMarkers(headingTxt);
                blocks.add(new ParagraphBlock(
                        parseInline(headingTxt, StructuredDocument.defaultFontSizeForHeading(lvl), true),
                        lvl, false, false, 0, 0, "left", false, false
                ));
                i++;
                continue;
            }

            // 3. Setext heading (next line === or ---)
            if (i + 1 < lines.length && !trimmed.startsWith(">") && !trimmed.startsWith("|")) {
                String nextTrim = lines[i + 1].trim();
                if (nextTrim.matches("^={3,}$") || (nextTrim.matches("^-{3,}$") && !trimmed.isEmpty())) {
                    int lvl = nextTrim.startsWith("=") ? 1 : 2;
                    if (docTitle == null && lvl == 1) docTitle = stripMarkdownMarkers(trimmed);
                    blocks.add(new ParagraphBlock(
                            parseInline(trimmed, StructuredDocument.defaultFontSizeForHeading(lvl), true),
                            lvl, false, false, 0, 0, "left", false, false
                    ));
                    i += 2;
                    continue;
                }
            }

            // 4. Horizontal rule
            if (HR_LINE.matcher(trimmed).matches()) {
                blocks.add(new HorizontalRuleBlock());
                i++;
                continue;
            }

            // 5. Blockquote (coalesce consecutive > lines)
            if (trimmed.startsWith(">")) {
                StringBuilder q = new StringBuilder();
                while (i < lines.length && lines[i].trim().startsWith(">")) {
                    String part = lines[i].trim().substring(1).trim();
                    if (!part.isEmpty()) {
                        if (q.length() > 0) q.append(' ');
                        q.append(part);
                    }
                    i++;
                }
                if (q.length() > 0) {
                    blocks.add(new ParagraphBlock(
                            parseInline(q.toString(), StructuredDocument.BASE_FONT_SIZE, false),
                            0, false, false, 0, 0, "left", true, false
                    ));
                }
                continue;
            }

            // 6. GFM Pipe Table
            if (trimmed.contains("|") && i + 1 < lines.length && TABLE_SEP.matcher(lines[i + 1].trim()).matches()) {
                List<String> headers = splitTableRow(trimmed);
                List<String> alignments = parseTableAlignments(lines[i + 1].trim(), headers.size());
                List<List<String>> rows = new ArrayList<>();
                rows.add(headers);
                i += 2;
                while (i < lines.length && lines[i].trim().contains("|") && !lines[i].trim().isEmpty()) {
                    rows.add(splitTableRow(lines[i].trim()));
                    i++;
                }
                blocks.add(new TableBlock(rows, alignments, true));
                continue;
            }

            // 7. Standalone Image ![alt](data:image/...)
            Matcher imgM = IMAGE_LINE.matcher(line);
            if (imgM.matches()) {
                ImageBlock ib = tryDecodeDataUriImage(imgM.group(2), imgM.group(1));
                if (ib != null) {
                    blocks.add(ib);
                } else {
                    String fallbackAlt = imgM.group(1).isBlank() ? imgM.group(2) : imgM.group(1);
                    blocks.add(new ParagraphBlock(
                            List.of(new StyledRun(fallbackAlt, false, true, false, StructuredDocument.BASE_FONT_SIZE)),
                            0, false, false, 0, 0, "left", false, false
                    ));
                }
                i++;
                continue;
            }

            // 8. Lists (ordered & unordered with nesting depth)
            Matcher ordM = ORDERED_ITEM.matcher(line);
            if (ordM.matches()) {
                int depth = ordM.group(1).length() / 2;
                int num = 1;
                try { num = Integer.parseInt(ordM.group(2)); } catch (NumberFormatException ignored) {}
                blocks.add(new ParagraphBlock(
                        parseInline(ordM.group(3).trim(), StructuredDocument.BASE_FONT_SIZE, false),
                        0, true, true, num, depth, "left", false, false
                ));
                i++;
                continue;
            }
            Matcher unordM = UNORDERED_ITEM.matcher(line);
            if (unordM.matches()) {
                int depth = unordM.group(1).length() / 2;
                blocks.add(new ParagraphBlock(
                        parseInline(unordM.group(2).trim(), StructuredDocument.BASE_FONT_SIZE, false),
                        0, true, false, 0, depth, "left", false, false
                ));
                i++;
                continue;
            }

            // 9. Standard Paragraph (merge consecutive plain lines until blank line or block starter)
            StringBuilder para = new StringBuilder();
            while (i < lines.length) {
                String t = lines[i].trim();
                if (t.isEmpty() || FENCE_START.matcher(t).matches() || ATX_HEADING.matcher(t).matches()
                        || HR_LINE.matcher(t).matches() || t.startsWith(">")
                        || ORDERED_ITEM.matcher(lines[i]).matches() || UNORDERED_ITEM.matcher(lines[i]).matches()
                        || IMAGE_LINE.matcher(lines[i]).matches()) {
                    break;
                }
                if (t.contains("|") && i + 1 < lines.length && TABLE_SEP.matcher(lines[i + 1].trim()).matches()) {
                    break;
                }
                if (para.length() > 0) para.append(' ');
                para.append(t);
                i++;
            }
            if (para.length() > 0) {
                blocks.add(new ParagraphBlock(
                        parseInline(para.toString(), StructuredDocument.BASE_FONT_SIZE, false),
                        0, false, false, 0, 0, "left", false, false
                ));
            }
        }

        if (blocks.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't extract readable content from this Markdown file.");
        }
        return new StructuredDocument(new Metadata(docTitle, null, "en"), blocks);
    }

    private List<StyledRun> parseInline(String text, float fontSize, boolean defaultBold) {
        String sanitized = text.replaceAll("(?is)<script.*?</script>", "")
                .replaceAll("(?is)</?(?:iframe|object|embed)[^>]*>", "");
        List<StyledRun> runs = new ArrayList<>();
        int i = 0;
        int len = sanitized.length();
        StringBuilder buf = new StringBuilder();

        while (i < len) {
            char c = sanitized.charAt(i);
            if (c == '\\' && i + 1 < len) {
                buf.append(sanitized.charAt(i + 1));
                i += 2;
                continue;
            }
            // Inline image fallback inside text -> extract alt text cleanly
            if (c == '!' && i + 1 < len && sanitized.charAt(i + 1) == '[') {
                int closeBr = sanitized.indexOf(']', i + 2);
                if (closeBr > i && closeBr + 1 < len && sanitized.charAt(closeBr + 1) == '(') {
                    int closePar = sanitized.indexOf(')', closeBr + 2);
                    if (closePar > closeBr) {
                        flushPlain(buf, runs, defaultBold, fontSize);
                        String alt = sanitized.substring(i + 2, closeBr).trim();
                        if (!alt.isEmpty()) {
                            runs.add(new StyledRun(alt, defaultBold, true, false, false, false, null, fontSize));
                        }
                        i = closePar + 1;
                        continue;
                    }
                }
            }
            // Link [label](url)
            if (c == '[') {
                int closeBr = sanitized.indexOf(']', i + 1);
                if (closeBr > i && closeBr + 1 < len && sanitized.charAt(closeBr + 1) == '(') {
                    int closePar = sanitized.indexOf(')', closeBr + 2);
                    if (closePar > closeBr) {
                        flushPlain(buf, runs, defaultBold, fontSize);
                        String label = sanitized.substring(i + 1, closeBr);
                        String url = sanitized.substring(closeBr + 2, closePar).trim();
                        if (StructuredDocumentRenderer.isSafeHyperlink(url)) {
                            runs.add(new StyledRun(label, defaultBold, false, true, false, false, url, fontSize));
                        } else {
                            runs.add(new StyledRun(label, defaultBold, false, false, false, false, null, fontSize));
                        }
                        i = closePar + 1;
                        continue;
                    }
                }
            }
            // Inline code `code`
            if (c == '`') {
                int end = sanitized.indexOf('`', i + 1);
                if (end > i + 1) {
                    flushPlain(buf, runs, defaultBold, fontSize);
                    runs.add(new StyledRun(sanitized.substring(i + 1, end), defaultBold, false, false, false, true, null, fontSize));
                    i = end + 1;
                    continue;
                }
            }
            // ***bold italic*** or ___bold italic___
            if ((sanitized.startsWith("***", i) || sanitized.startsWith("___", i))) {
                String delim = sanitized.substring(i, i + 3);
                int end = sanitized.indexOf(delim, i + 3);
                if (end > i + 3) {
                    flushPlain(buf, runs, defaultBold, fontSize);
                    runs.add(new StyledRun(sanitized.substring(i + 3, end), true, true, false, false, false, null, fontSize));
                    i = end + 3;
                    continue;
                }
            }
            // **bold** or __bold__
            if ((sanitized.startsWith("**", i) || sanitized.startsWith("__", i))) {
                String delim = sanitized.substring(i, i + 2);
                int end = sanitized.indexOf(delim, i + 2);
                if (end > i + 2) {
                    flushPlain(buf, runs, defaultBold, fontSize);
                    runs.add(new StyledRun(sanitized.substring(i + 2, end), true, false, false, false, false, null, fontSize));
                    i = end + 2;
                    continue;
                }
            }
            // <u>underline</u>
            if (sanitized.regionMatches(true, i, "<u>", 0, 3)) {
                int end = sanitized.toLowerCase(Locale.ROOT).indexOf("</u>", i + 3);
                if (end > i + 3) {
                    flushPlain(buf, runs, defaultBold, fontSize);
                    runs.add(new StyledRun(sanitized.substring(i + 3, end), defaultBold, false, true, false, false, null, fontSize));
                    i = end + 4;
                    continue;
                }
            }
            // ~~strikethrough~~
            if (sanitized.startsWith("~~", i)) {
                int end = sanitized.indexOf("~~", i + 2);
                if (end > i + 2) {
                    flushPlain(buf, runs, defaultBold, fontSize);
                    runs.add(new StyledRun(sanitized.substring(i + 2, end), defaultBold, false, false, true, false, null, fontSize));
                    i = end + 2;
                    continue;
                }
            }
            // *italic* or _italic_ (avoid intra-word snake_case underscores)
            if (c == '*' || (c == '_' && (i == 0 || Character.isWhitespace(sanitized.charAt(i - 1))))) {
                int end = sanitized.indexOf(c, i + 1);
                if (end > i + 1 && !Character.isWhitespace(sanitized.charAt(i + 1))) {
                    flushPlain(buf, runs, defaultBold, fontSize);
                    runs.add(new StyledRun(sanitized.substring(i + 1, end), defaultBold, true, false, false, false, null, fontSize));
                    i = end + 1;
                    continue;
                }
            }
            buf.append(c);
            i++;
        }
        flushPlain(buf, runs, defaultBold, fontSize);
        return runs;
    }

    private void flushPlain(StringBuilder buf, List<StyledRun> runs, boolean bold, float fontSize) {
        if (buf.length() == 0) return;
        runs.add(new StyledRun(buf.toString(), bold, false, false, false, false, null, fontSize));
        buf.setLength(0);
    }

    private List<String> splitTableRow(String line) {
        String clean = line.trim();
        if (clean.startsWith("|")) clean = clean.substring(1);
        if (clean.endsWith("|")) clean = clean.substring(0, clean.length() - 1);
        String[] parts = clean.split("(?<!\\\\)\\|", -1);
        List<String> cells = new ArrayList<>();
        for (String p : parts) {
            cells.add(stripMarkdownMarkers(p.replace("\\|", "|").trim()));
        }
        return cells;
    }

    private List<String> parseTableAlignments(String sepLine, int cols) {
        List<String> raw = splitTableRow(sepLine);
        List<String> aligns = new ArrayList<>();
        for (int c = 0; c < cols; c++) {
            String token = c < raw.size() ? raw.get(c).trim() : "---";
            boolean left = token.startsWith(":");
            boolean right = token.endsWith(":");
            if (left && right) aligns.add("center");
            else if (right) aligns.add("right");
            else aligns.add("left");
        }
        return aligns;
    }

    private ImageBlock tryDecodeDataUriImage(String uri, String alt) {
        if (uri == null || !uri.toLowerCase(Locale.ROOT).startsWith("data:image/")) return null;
        int comma = uri.indexOf(',');
        if (comma < 0) return null;
        String meta = uri.substring(5, comma).toLowerCase(Locale.ROOT);
        if (!meta.contains(";base64")) return null;
        String mime = meta.substring(0, meta.indexOf(';'));
        try {
            byte[] decoded = Base64.getDecoder().decode(uri.substring(comma + 1).replaceAll("\\s+", ""));
            return StructuredDocument.buildNormalizedImage(decoded, mime, 0, 0, "center", alt);
        } catch (Exception ignored) {
            return null;
        }
    }

    private String stripMarkdownMarkers(String s) {
        return s.replaceAll("\\*\\*\\*|___", "")
                .replaceAll("\\*\\*|__|~~|`", "")
                .replaceAll("\\[([^\\]]+)\\]\\([^)]+\\)", "$1")
                .trim();
    }
}
