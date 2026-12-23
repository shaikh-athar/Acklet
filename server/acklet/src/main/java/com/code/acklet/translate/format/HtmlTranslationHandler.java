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
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mode B full-fidelity HTML/XHTML handler keying text nodes by DOM path and optionally
 * translating alt/title attributes only when translateAttributes=true. Preserves script,
 * style, code, pre, svg, comments, CSS, URLs, and updates lang & rtl attributes.
 */
@Component
public class HtmlTranslationHandler implements FormatTranslationHandler {

    private static final Pattern TOKEN_PATTERN = Pattern.compile("(<![\\s\\S]*?-->|<[^>]+>|[^<]+)");
    private static final Set<String> SKIP_CONTENT_TAGS = Set.of("script", "style", "code", "pre", "svg", "textarea", "noscript");
    private static final Set<String> VOID_TAGS = Set.of("area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr");
    private static final Pattern HTML_TAG_OPEN = Pattern.compile("^<html\\b([^>]*)>", Pattern.CASE_INSENSITIVE);
    private static final Pattern IMG_TAG = Pattern.compile("<img\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern ATTR_TRANSLATABLE = Pattern.compile("(\\b(?:alt|title)\\s*=\\s*)(\"([^\"]*)\"|'([^']*)')", Pattern.CASE_INSENSITIVE);

    @Override
    public TranslateFormat format() {
        return TranslateFormat.HTML;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        String html = Files.readString(source, StandardCharsets.UTF_8);
        boolean translateAttrs = options != null && options.isTranslateAttributes();
        List<SegmentUnit> segments = new ArrayList<>();
        int imageCount = extractFromHtmlString(html, segments, 0, "HTML", "index.html", translateAttrs);
        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.HTML)
                .pageCount(1)
                .charCount(charCount)
                .imageCount(imageCount)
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
        String html = Files.readString(source, StandardCharsets.UTF_8);
        boolean bilingual = options != null && options.isBilingualOutput();
        boolean translateAttrs = options != null && options.isTranslateAttributes();
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);
        String rebuilt = rebuildHtmlByAddress(html, byAddress, targetLanguage, bilingual, translateAttrs, "index.html");
        Files.writeString(target, rebuilt, StandardCharsets.UTF_8);
    }

    public int extractFromHtmlString(String html, List<SegmentUnit> segments, int startIndex, String locationPrefix) {
        return extractFromHtmlString(html, segments, startIndex, locationPrefix, "index.html", false);
    }

    public int extractFromHtmlString(
            String html,
            List<SegmentUnit> segments,
            int startIndex,
            String locationPrefix,
            String entryPath,
            boolean translateAttrs
    ) {
        Matcher m = TOKEN_PATTERN.matcher(html);
        Deque<String> skipStack = new ArrayDeque<>();
        Deque<String> domStack = new ArrayDeque<>();
        Map<String, Integer> siblingCounters = new HashMap<>();
        int segIdx = startIndex;
        int imgCount = 0;

        while (m.find()) {
            String tok = m.group();
            if (tok.startsWith("<")) {
                if (IMG_TAG.matcher(tok).find()) imgCount++;
                String pathBefore = currentDomPath(domStack);
                updateStacks(tok, skipStack, domStack, siblingCounters);
                if (translateAttrs && skipStack.isEmpty() && !tok.startsWith("</") && !tok.startsWith("<!") && !tok.startsWith("<?")) {
                    String tagPath = VOID_TAGS.contains(extractTagName(tok)) || tok.endsWith("/>")
                            ? nextChildPreviewPath(pathBefore, extractTagName(tok), siblingCounters)
                            : currentDomPath(domStack);
                    Matcher am = ATTR_TRANSLATABLE.matcher(tok);
                    while (am.find()) {
                        String val = am.group(3) != null ? am.group(3) : am.group(4);
                        if (val != null && !val.isBlank() && val.codePoints().anyMatch(Character::isLetter)) {
                            String attrName = am.group(1).replace("=", "").trim().toLowerCase(Locale.ROOT);
                            String addr = "entry=" + entryPath + ";dom=" + tagPath + "/@" + attrName;
                            segments.add(SegmentUnit.builder()
                                    .id("seg-" + segIdx)
                                    .index(segIdx++)
                                    .nodeAddress(addr)
                                    .nodeKind("attr_" + attrName)
                                    .text(val.trim())
                                    .pageNumber(1)
                                    .locationHint(locationPrefix + " @" + attrName)
                                    .build());
                        }
                    }
                }
            } else if (skipStack.isEmpty()) {
                String trimmed = tok.trim();
                if (!trimmed.isEmpty() && trimmed.codePoints().anyMatch(Character::isLetter)) {
                    String parentPath = currentDomPath(domStack);
                    String textKey = parentPath + "/#text";
                    int textOrd = siblingCounters.merge(textKey, 1, Integer::sum);
                    String addr = "entry=" + entryPath + ";dom=" + textKey + "[" + textOrd + "]";
                    segments.add(SegmentUnit.builder()
                            .id("seg-" + segIdx)
                            .index(segIdx++)
                            .nodeAddress(addr)
                            .nodeKind("dom_text")
                            .text(trimmed)
                            .pageNumber(1)
                            .locationHint(locationPrefix)
                            .build());
                }
            }
        }
        return imgCount;
    }

    public String rebuildHtmlByAddress(
            String html,
            Map<String, String> byAddress,
            String targetLanguage,
            boolean bilingual,
            boolean translateAttrs,
            String entryPath
    ) {
        Matcher m = TOKEN_PATTERN.matcher(html);
        Deque<String> skipStack = new ArrayDeque<>();
        Deque<String> domStack = new ArrayDeque<>();
        Map<String, Integer> siblingCounters = new HashMap<>();
        StringBuilder out = new StringBuilder(html.length());
        boolean rtl = SupportedLanguages.isRtl(targetLanguage);

        while (m.find()) {
            String tok = m.group();
            if (tok.startsWith("<")) {
                String pathBefore = currentDomPath(domStack);
                updateStacks(tok, skipStack, domStack, siblingCounters);
                if (HTML_TAG_OPEN.matcher(tok).find()) {
                    tok = injectHtmlLangAndDir(tok, targetLanguage, rtl);
                } else if (translateAttrs && skipStack.isEmpty() && !tok.startsWith("</") && !tok.startsWith("<!") && !tok.startsWith("<?")) {
                    String tagPath = VOID_TAGS.contains(extractTagName(tok)) || tok.endsWith("/>")
                            ? currentVoidPath(pathBefore, extractTagName(tok), siblingCounters)
                            : currentDomPath(domStack);
                    tok = rewriteTagAttributes(tok, tagPath, byAddress, entryPath);
                }
                out.append(tok);
            } else if (skipStack.isEmpty()) {
                String trimmed = tok.trim();
                if (trimmed.isEmpty() || !trimmed.codePoints().anyMatch(Character::isLetter)) {
                    out.append(tok);
                } else {
                    String parentPath = currentDomPath(domStack);
                    String textKey = parentPath + "/#text";
                    int textOrd = siblingCounters.merge(textKey, 1, Integer::sum);
                    String addr = "entry=" + entryPath + ";dom=" + textKey + "[" + textOrd + "]";
                    String tgt = byAddress.get(addr);
                    if (tgt == null) {
                        out.append(tok);
                    } else {
                        String leadingWs = tok.substring(0, tok.indexOf(trimmed.charAt(0)));
                        int lastCharIdx = tok.lastIndexOf(trimmed.charAt(trimmed.length() - 1));
                        String trailingWs = tok.substring(lastCharIdx + 1);
                        String safeTgt = escapeHtmlText(tgt);
                        if (bilingual) {
                            out.append(leadingWs)
                                    .append(escapeHtmlText(trimmed))
                                    .append(" <span class=\"acklet-bilingual-target\"")
                                    .append(rtl ? " dir=\"rtl\"" : "")
                                    .append(">(").append(safeTgt).append(")</span>")
                                    .append(trailingWs);
                        } else {
                            out.append(leadingWs).append(safeTgt).append(trailingWs);
                        }
                    }
                }
            } else {
                out.append(tok);
            }
        }
        return out.toString();
    }

    private String rewriteTagAttributes(
            String tok,
            String tagPath,
            Map<String, String> byAddress,
            String entryPath
    ) {
        Matcher am = ATTR_TRANSLATABLE.matcher(tok);
        StringBuilder sb = new StringBuilder();
        while (am.find()) {
            String attrName = am.group(1).replace("=", "").trim().toLowerCase(Locale.ROOT);
            String addr = "entry=" + entryPath + ";dom=" + tagPath + "/@" + attrName;
            String tgt = byAddress.get(addr);
            if (tgt != null) {
                char quote = am.group(3) != null ? '"' : '\'';
                String repl = am.group(1) + quote + escapeHtmlAttr(tgt) + quote;
                am.appendReplacement(sb, Matcher.quoteReplacement(repl));
            }
        }
        am.appendTail(sb);
        return sb.toString();
    }

    private void updateStacks(
            String tagToken,
            Deque<String> skipStack,
            Deque<String> domStack,
            Map<String, Integer> counters
    ) {
        String lower = tagToken.toLowerCase(Locale.ROOT).trim();
        if (lower.startsWith("<!--") || lower.startsWith("<!") || lower.startsWith("<?")) {
            return;
        }
        String tagName = extractTagName(lower);
        if (lower.startsWith("</")) {
            if (!skipStack.isEmpty() && skipStack.peek().equals(tagName)) {
                skipStack.pop();
            }
            if (!domStack.isEmpty() && domStack.peek().startsWith(tagName + "[")) {
                domStack.pop();
            }
        } else {
            String parentPath = currentDomPath(domStack);
            int ord = counters.merge(parentPath + "/" + tagName, 1, Integer::sum);
            boolean selfClosing = lower.endsWith("/>") || VOID_TAGS.contains(tagName);
            if (!selfClosing) {
                domStack.push(tagName + "[" + ord + "]");
                if (SKIP_CONTENT_TAGS.contains(tagName)) {
                    skipStack.push(tagName);
                }
            }
        }
    }

    private String nextChildPreviewPath(String parentPath, String tagName, Map<String, Integer> counters) {
        int cur = counters.getOrDefault(parentPath + "/" + tagName, 1);
        return parentPath + "/" + tagName + "[" + cur + "]";
    }

    private String currentVoidPath(String parentPath, String tagName, Map<String, Integer> counters) {
        int cur = counters.getOrDefault(parentPath + "/" + tagName, 1);
        return parentPath + "/" + tagName + "[" + cur + "]";
    }

    private String currentDomPath(Deque<String> stack) {
        if (stack.isEmpty()) return "";
        List<String> parts = new ArrayList<>(stack);
        Collections.reverse(parts);
        return "/" + String.join("/", parts);
    }

    private String extractTagName(String tagToken) {
        String clean = tagToken.trim().toLowerCase(Locale.ROOT);
        if (clean.startsWith("</")) {
            return clean.replaceFirst("^</([a-z0-9:_-]+).*$", "$1");
        }
        return clean.replaceFirst("^<([a-z0-9:_-]+).*$", "$1");
    }

    private String injectHtmlLangAndDir(String htmlOpenTag, String targetLang, boolean rtl) {
        String updated = htmlOpenTag
                .replaceAll("\\s+lang=\"[^\"]*\"", "")
                .replaceAll("\\s+dir=\"[^\"]*\"", "");
        String attrs = " lang=\"" + escapeHtmlAttr(targetLang) + "\"" + (rtl ? " dir=\"rtl\"" : "");
        return updated.substring(0, updated.length() - 1) + attrs + ">";
    }

    private String escapeHtmlText(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private String escapeHtmlAttr(String s) {
        return s == null ? "" : s.replace("\"", "&quot;").replace("<", "").replace(">", "");
    }
}
