package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mode B Markdown handler preserving YAML front matter, fenced/indented code blocks,
 * inline code spans, URLs, file paths, link/image destinations, table dividers,
 * UTF-8 BOM, and original line endings while keying prose nodes by AST node address.
 */
@Component
public class MarkdownTranslationHandler implements FormatTranslationHandler {

    private static final Pattern MD_LINK_PATTERN = Pattern.compile("(!?\\[)([^\\]]*)(\\]\\((?:[^()\\s]+|\\([^()\\s]*\\))+\\))");
    private static final Pattern INLINE_CODE = Pattern.compile("`+[^`]+`+");
    private static final Pattern BARE_URL = Pattern.compile("https?://[^\\s)>\"]+");
    private static final Pattern FILE_PATH = Pattern.compile("(?<![A-Za-z0-9_:])(?:\\.{0,2}/[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)+|[A-Za-z]:\\\\[A-Za-z0-9._\\\\-]+)");
    private static final Pattern PREFIX_PATTERN = Pattern.compile("^(\\s*(?:#{1,6}\\s+|(?:[-*+]|\\d+[.)])\\s+|(?:>\\s+)+))(.*)$");

    @Override
    public TranslateFormat format() {
        return TranslateFormat.MD;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        List<MdUnit> units = parseUnits(meta.decodedText());
        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;

        for (MdUnit u : units) {
            if (!u.translatable()) continue;
            segments.add(SegmentUnit.builder()
                    .id("seg-" + segIdx)
                    .index(segIdx++)
                    .nodeAddress(u.address())
                    .nodeKind(u.astKind())
                    .text(u.prose())
                    .listItem("list_item".equals(u.astKind()))
                    .pageNumber(1)
                    .locationHint("Line " + u.lineNumber())
                    .build());
        }

        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.MD)
                .pageCount(1)
                .charCount(charCount)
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
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        boolean bilingual = options != null && options.isBilingualOutput();
        List<MdUnit> units = parseUnits(meta.decodedText());
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        StringBuilder out = new StringBuilder();
        for (int i = 0; i < units.size(); i++) {
            MdUnit u = units.get(i);
            if (!u.translatable()) {
                out.append(u.rawLine());
            } else {
                String tgt = byAddress.get(u.address());
                String restored = restoreProtected(tgt != null ? tgt : u.prose(), u.protectedTokens());
                String translatedLine = u.prefix() + restored;
                if (bilingual) {
                    out.append(u.rawLine()).append("\n> ").append(translatedLine.trim());
                } else {
                    out.append(translatedLine);
                }
            }
            if (i < units.size() - 1) {
                out.append("\n");
            }
        }
        if (meta.trailingNewline()) {
            out.append("\n");
        }
        NodeAddressSupport.writeTextWithMeta(target, out.toString(), meta);
    }

    private record MdUnit(
            int lineNumber,
            String address,
            String astKind,
            String rawLine,
            boolean translatable,
            String prefix,
            String prose,
            Map<String, String> protectedTokens
    ) {}

    private List<MdUnit> parseUnits(String raw) {
        String normalized = raw.replace("\r\n", "\n");
        if (normalized.endsWith("\n")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        String[] lines = normalized.split("\n", -1);
        List<MdUnit> units = new ArrayList<>(lines.length);

        boolean inFrontMatter = false;
        boolean inFence = false;
        String fenceDelimiter = null;

        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            String trimmed = line.trim();
            int lineNo = i + 1;

            if (i == 0 && "---".equals(trimmed)) {
                inFrontMatter = true;
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=frontmatter", "frontmatter", line, false, "", "", Map.of()));
                continue;
            }
            if (inFrontMatter) {
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=frontmatter", "frontmatter", line, false, "", "", Map.of()));
                if ("---".equals(trimmed) || "...".equals(trimmed)) {
                    inFrontMatter = false;
                }
                continue;
            }

            if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
                String delim = trimmed.substring(0, 3);
                if (!inFence) {
                    inFence = true;
                    fenceDelimiter = delim;
                } else if (delim.equals(fenceDelimiter)) {
                    inFence = false;
                    fenceDelimiter = null;
                }
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=code_fence", "code_fence", line, false, "", "", Map.of()));
                continue;
            }
            if (inFence) {
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=code_line", "code_line", line, false, "", "", Map.of()));
                continue;
            }

            if (trimmed.isEmpty() || trimmed.matches("^(?:[-*_]\\s*){3,}$") || line.startsWith("    ") || line.startsWith("\t")) {
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=skip", "skip", line, false, "", "", Map.of()));
                continue;
            }

            if (trimmed.startsWith("|") && trimmed.matches("^[|\\s:-]+$")) {
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=table_sep", "table_sep", line, false, "", "", Map.of()));
                continue;
            }

            String astKind = classifyAstKind(trimmed);
            String prefix = "";
            String body = line;
            Matcher pm = PREFIX_PATTERN.matcher(line);
            if (pm.matches()) {
                prefix = pm.group(1);
                body = pm.group(2);
            }

            if (body.isBlank()) {
                units.add(new MdUnit(lineNo, "line=" + lineNo + ";ast=blank", "blank", line, false, "", "", Map.of()));
                continue;
            }

            Map<String, String> protectedTokens = new LinkedHashMap<>();
            int[] tokenId = new int[]{7000};

            // 1. Protect link/image URL suffixes while leaving link label translatable
            body = maskWithRegex(body, MD_LINK_PATTERN, protectedTokens, tokenId, true);
            // 2. Protect inline code `...`
            body = maskWithRegex(body, INLINE_CODE, protectedTokens, tokenId, false);
            // 3. Protect bare URLs
            body = maskWithRegex(body, BARE_URL, protectedTokens, tokenId, false);
            // 4. Protect file paths
            body = maskWithRegex(body, FILE_PATH, protectedTokens, tokenId, false);

            String addr = "line=" + lineNo + ";ast=" + astKind + ";offset=" + prefix.length() + ":" + line.length();
            units.add(new MdUnit(lineNo, addr, astKind, line, true, prefix, body, protectedTokens));
        }
        return units;
    }

    private String classifyAstKind(String trimmed) {
        if (trimmed.startsWith("#")) return "heading";
        if (trimmed.startsWith(">")) return "blockquote";
        if (trimmed.startsWith("|")) return "table_row";
        if (trimmed.matches("^(?:[-*+]|\\d+[.)])\\s+.*")) return "list_item";
        return "paragraph";
    }

    private String maskWithRegex(
            String input,
            Pattern pattern,
            Map<String, String> map,
            int[] seq,
            boolean keepGroup1And2
    ) {
        Matcher m = pattern.matcher(input);
        StringBuilder sb = new StringBuilder(input.length());
        while (m.find()) {
            String token = "[[" + (seq[0]++) + "]]";
            if (keepGroup1And2) {
                map.put(token, m.group(3));
                String repl = m.group(1) + m.group(2) + token;
                m.appendReplacement(sb, Matcher.quoteReplacement(repl));
            } else {
                map.put(token, m.group());
                m.appendReplacement(sb, Matcher.quoteReplacement(token));
            }
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private String restoreProtected(String text, Map<String, String> tokens) {
        if (tokens == null || tokens.isEmpty() || text == null) return text;
        String res = text;
        for (Map.Entry<String, String> e : tokens.entrySet()) {
            String key = e.getKey();
            if (key.startsWith("[[") && key.endsWith("]]")) {
                String num = key.substring(2, key.length() - 2).trim();
                res = res.replaceAll("\\[\\s*\\[\\s*" + Pattern.quote(num) + "\\s*\\]\\s*\\]", Matcher.quoteReplacement(e.getValue()));
            } else {
                res = res.replace(key, e.getValue());
            }
        }
        return res;
    }
}
