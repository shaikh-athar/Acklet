package com.code.acklet.translate.format;

import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Mode B full-fidelity RTF handler that patches raw translatable text spans in place inside the
 * original RTF token stream, keeping fonttbl, colortbl, stylesheets, embedded \pict images,
 * table definitions, margins, and formatting controls completely intact.
 */
@Component
public class RtfTranslationHandler implements FormatTranslationHandler {

    private static final Set<String> SKIP_GROUPS = Set.of(
            "fonttbl", "colortbl", "stylesheet", "info", "pict", "object",
            "fldinst", "listtable", "listoverridetable", "revtbl", "rsidtbl",
            "themedata", "colorschememapping", "latentstyles", "datastore", "xmlnstbl"
    );

    private static final Set<String> HEADER_FOOTER_GROUPS = Set.of(
            "header", "headerl", "headerr", "headerf",
            "footer", "footerl", "footerr", "footerf"
    );

    @Override
    public TranslateFormat format() {
        return TranslateFormat.RTF;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        String raw = Files.readString(source, StandardCharsets.US_ASCII);
        boolean includeHeadersFooters = options != null && options.isTranslateHeadersFooters();
        ScanResult scanned = scanRtfSpans(raw, includeHeadersFooters);

        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;
        for (RtfTextSpan span : scanned.spans()) {
            segments.add(SegmentUnit.builder()
                    .id("seg-" + segIdx)
                    .index(segIdx++)
                    .nodeAddress(span.address())
                    .nodeKind(span.kind())
                    .text(span.plainText())
                    .pageNumber(1)
                    .locationHint("RTF Block " + (span.spanIndex() + 1))
                    .build());
        }

        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.RTF)
                .pageCount(1)
                .charCount(charCount)
                .imageCount(scanned.pictCount())
                .segments(segments)
                .build();
        NodeAddressSupport.populateAddressMap(doc);
        return doc;
    }

    @Override
    public void rebuild(
            Path source,
            Path target,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            String targetLanguage,
            TranslateOptions options
    ) throws Exception {
        String raw = Files.readString(source, StandardCharsets.US_ASCII);
        boolean includeHeadersFooters = options != null && options.isTranslateHeadersFooters();
        boolean bilingual = options != null && options.isBilingualOutput();
        boolean rtl = SupportedLanguages.isRtl(targetLanguage);
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        ScanResult scanned = scanRtfSpans(raw, includeHeadersFooters);
        StringBuilder out = new StringBuilder(raw.length() + 512);
        int cursor = 0;
        for (RtfTextSpan span : scanned.spans()) {
            if (span.startOffset() > cursor) {
                out.append(raw, cursor, span.startOffset());
            }
            String tgt = byAddress.get(span.address());
            if (tgt == null) {
                out.append(raw, span.startOffset(), span.endOffset());
            } else {
                String replacement = bilingual
                        ? (escapeRtfUnicode(span.plainText()) + "\\line " + escapeRtfUnicode(tgt))
                        : escapeRtfUnicode(tgt);
                out.append(replacement);
            }
            cursor = span.endOffset();
        }
        if (cursor < raw.length()) {
            out.append(raw, cursor, raw.length());
        }

        String finalRtf = out.toString();
        if (rtl && !finalRtf.contains("\\rtldoc")) {
            int firstBr = finalRtf.indexOf("\\deff");
            int insertPos = firstBr > 0 ? finalRtf.indexOf('\n', firstBr) : -1;
            if (insertPos > 0) {
                finalRtf = finalRtf.substring(0, insertPos) + "\\rtldoc" + finalRtf.substring(insertPos);
            }
        }
        Files.writeString(target, finalRtf, StandardCharsets.US_ASCII);
    }

    private record RtfTextSpan(int spanIndex, int startOffset, int endOffset, String plainText, String address, String kind) {}
    private record ScanResult(List<RtfTextSpan> spans, int pictCount) {}
    private record GroupState(boolean ignorable, boolean skipGroup, boolean headerFooter, int ucSkip, String destName) {}

    private ScanResult scanRtfSpans(String rtf, boolean includeHeadersFooters) {
        List<RtfTextSpan> spans = new ArrayList<>();
        int pictCount = 0;
        Deque<GroupState> stack = new ArrayDeque<>();
        stack.push(new GroupState(false, false, false, 1, "root"));

        int len = rtf.length();
        int i = 0;
        int spanStart = -1;
        StringBuilder spanText = new StringBuilder();
        int ucSkipRemaining = 0;

        while (i < len) {
            char c = rtf.charAt(i);
            GroupState top = stack.peek();
            boolean skipping = top.skipGroup() || (!includeHeadersFooters && top.headerFooter());

            if (c == '{') {
                flushSpan(spans, spanStart, i, spanText, top.destName());
                spanStart = -1;
                spanText.setLength(0);
                stack.push(new GroupState(false, skipping, top.headerFooter(), top.ucSkip(), top.destName()));
                i++;
            } else if (c == '}') {
                flushSpan(spans, spanStart, i, spanText, top.destName());
                spanStart = -1;
                spanText.setLength(0);
                if (stack.size() > 1) stack.pop();
                i++;
            } else if (c == '\\') {
                if (i + 1 >= len) break;
                char next = rtf.charAt(i + 1);
                if (next == '\\' || next == '{' || next == '}') {
                    if (!skipping) {
                        if (spanStart < 0) spanStart = i;
                        spanText.append(next);
                    }
                    i += 2;
                } else if (next == '\'') {
                    if (i + 3 < len && !skipping && ucSkipRemaining == 0) {
                        try {
                            int byteVal = Integer.parseInt(rtf.substring(i + 2, i + 4), 16);
                            if (spanStart < 0) spanStart = i;
                            spanText.append((char) byteVal);
                        } catch (NumberFormatException ignored) {}
                    }
                    i += 4;
                    if (ucSkipRemaining > 0) ucSkipRemaining--;
                } else if (next == '*') {
                    // Mark destination as optional ignorable \*
                    GroupState cur = stack.pop();
                    stack.push(new GroupState(true, true, cur.headerFooter(), cur.ucSkip(), cur.destName()));
                    i += 2;
                } else if (next == '~') {
                    if (!skipping) {
                        if (spanStart < 0) spanStart = i;
                        spanText.append('\u00A0');
                    }
                    i += 2;
                } else if (next == '\r' || next == '\n') {
                    flushSpan(spans, spanStart, i, spanText, top.destName());
                    spanStart = -1;
                    spanText.setLength(0);
                    i += 2;
                } else if (Character.isLetter(next)) {
                    int wStart = i + 1;
                    int wEnd = wStart;
                    while (wEnd < len && Character.isLetter(rtf.charAt(wEnd))) wEnd++;
                    String word = rtf.substring(wStart, wEnd);

                    int pStart = wEnd;
                    if (pStart < len && (rtf.charAt(pStart) == '-' || Character.isDigit(rtf.charAt(pStart)))) {
                        pStart++;
                        while (pStart < len && Character.isDigit(rtf.charAt(pStart))) pStart++;
                    }
                    String paramStr = pStart > wEnd ? rtf.substring(wEnd, pStart) : "";
                    int afterWord = (pStart < len && rtf.charAt(pStart) == ' ') ? pStart + 1 : pStart;

                    if ("pict".equals(word)) pictCount++;
                    if (SKIP_GROUPS.contains(word) || (top.ignorable() && wStart < 30)) {
                        GroupState cur = stack.pop();
                        stack.push(new GroupState(cur.ignorable(), true, cur.headerFooter(), cur.ucSkip(), word));
                        spanStart = -1;
                        spanText.setLength(0);
                    } else if (HEADER_FOOTER_GROUPS.contains(word)) {
                        GroupState cur = stack.pop();
                        stack.push(new GroupState(cur.ignorable(), cur.skipGroup(), true, cur.ucSkip(), word));
                    } else if ("u".equals(word) && !paramStr.isEmpty() && !skipping) {
                        try {
                            int code = Integer.parseInt(paramStr);
                            char unicodeChar = (char) (code < 0 ? code + 65536 : code);
                            if (spanStart < 0) spanStart = i;
                            spanText.append(unicodeChar);
                            ucSkipRemaining = top.ucSkip();
                        } catch (NumberFormatException ignored) {}
                    } else if ("uc".equals(word) && !paramStr.isEmpty()) {
                        try {
                            int ucVal = Math.max(0, Integer.parseInt(paramStr));
                            GroupState cur = stack.pop();
                            stack.push(new GroupState(cur.ignorable(), cur.skipGroup(), cur.headerFooter(), ucVal, cur.destName()));
                        } catch (NumberFormatException ignored) {}
                    } else if ("par".equals(word) || "row".equals(word) || "cell".equals(word) || "tab".equals(word)) {
                        flushSpan(spans, spanStart, i, spanText, top.destName());
                        spanStart = -1;
                        spanText.setLength(0);
                    } else if ("line".equals(word) && !skipping) {
                        if (spanStart < 0) spanStart = i;
                        spanText.append('\n');
                    }
                    i = afterWord;
                } else {
                    i += 2;
                }
            } else if (c == '\r' || c == '\n') {
                i++;
            } else {
                if (ucSkipRemaining > 0) {
                    ucSkipRemaining--;
                } else if (!skipping) {
                    if (spanStart < 0) spanStart = i;
                    spanText.append(c);
                }
                i++;
            }
        }
        flushSpan(spans, spanStart, len, spanText, stack.peek().destName());
        return new ScanResult(spans, pictCount);
    }

    private void flushSpan(List<RtfTextSpan> spans, int start, int end, StringBuilder textBuf, String destName) {
        if (start < 0 || end <= start) return;
        String text = textBuf.toString();
        String trimmed = text.trim();
        if (trimmed.isEmpty() || !trimmed.codePoints().anyMatch(Character::isLetter)) return;
        // Narrow start/end to skip raw leading/trailing whitespace where literal ASCII matches
        int s = start;
        int e = end;
        int idx = spans.size();
        String addr = "dest=" + destName + ";span=" + idx + ";offset=" + s + ":" + e;
        String kind = HEADER_FOOTER_GROUPS.contains(destName) ? "header_footer" : "rtf_text";
        spans.add(new RtfTextSpan(idx, s, e, trimmed, addr, kind));
    }

    private String escapeRtfUnicode(String text) {
        if (text == null) return "";
        StringBuilder sb = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\\' || c == '{' || c == '}') {
                sb.append('\\').append(c);
            } else if (c == '\n') {
                sb.append("\\line ");
            } else if (c == '\r') {
                // skip
            } else if (c < 128) {
                sb.append(c);
            } else {
                sb.append("\\u").append((short) c).append('?');
            }
        }
        return sb.toString();
    }
}
