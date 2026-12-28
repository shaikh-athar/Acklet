package com.code.acklet.translate.service;

import org.springframework.stereotype.Component;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Masks protected tokens (glossary terms, URLs, inline code, file paths, placeholders, inline tags)
 * into opaque sentinel markers before translation, then restores them deterministically.
 */
@Component
public class SentinelMasker {

    private static final Pattern INLINE_CODE = Pattern.compile("`[^`\\r\\n]+`");
    private static final Pattern URL_PATTERN = Pattern.compile("https?://[^\\s<>()\\[\\]\"']+|mailto:[^\\s<>()\\[\\]\"']+");
    private static final Pattern PLACEHOLDER_PATTERN = Pattern.compile("\\{\\{[^{}]+\\}\\}|\\$\\{[^{}]+\\}|\\{[0-9a-zA-Z_.:-]+\\}|%(?:\\d+\\$)?[sdfx]");
    private static final Pattern INLINE_TAG_PATTERN = Pattern.compile("</?[a-zA-Z][a-zA-Z0-9-]*(?:\\s+[^<>]*)?/?>");
    private static final Pattern FILE_PATH_PATTERN = Pattern.compile("(?<![\\w:])(?:[A-Za-z]:\\\\|~/|\\.{1,2}/|/)[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+|\\\\[A-Za-z0-9._-]+)+");

    public record MaskedText(String masked, Map<String, String> tokenMap) {}

    /**
     * Masks glossary terms (longest-first) and structural non-translatable spans.
     */
    public MaskedText mask(String input, Map<String, String> glossary) {
        return maskInternal(input, glossary, false, 0);
    }

    /**
     * Masks protected tokens and glossary terms using numeric double-bracket sentinels
     * (e.g. {@code [[8000]]}) that survive NLLB SentencePiece tokenization intact.
     */
    public MaskedText maskNumeric(String input, Map<String, String> glossary, int startCounter) {
        return maskInternal(input, glossary, true, startCounter);
    }

    private MaskedText maskInternal(String input, Map<String, String> glossary, boolean numericStyle, int startCounter) {
        if (input == null || input.isEmpty()) {
            return new MaskedText(input == null ? "" : input, Map.of());
        }
        Map<String, String> tokenMap = new LinkedHashMap<>();
        String current = input;
        int counter = startCounter;

        // 1. Mask inline code, URLs, file paths, tags, placeholders first (so glossary doesn't split code/URLs)
        List<Pattern> structuralPatterns = List.of(
                INLINE_CODE,
                URL_PATTERN,
                FILE_PATH_PATTERN,
                INLINE_TAG_PATTERN,
                PLACEHOLDER_PATTERN
        );

        for (Pattern p : structuralPatterns) {
            Matcher m = p.matcher(current);
            StringBuilder sb = new StringBuilder();
            while (m.find()) {
                String token = numericStyle ? ("[[" + (counter++) + "]]") : ("⟦M" + (counter++) + "⟧");
                tokenMap.put(token, m.group());
                m.appendReplacement(sb, Matcher.quoteReplacement(token));
            }
            m.appendTail(sb);
            current = sb.toString();
        }

        // 2. Apply glossary terms longest-first (locked exact target replacement)
        if (glossary != null && !glossary.isEmpty()) {
            List<Map.Entry<String, String>> entries = glossary.entrySet().stream()
                    .filter(e -> e.getKey() != null && !e.getKey().isBlank() && e.getValue() != null)
                    .sorted((a, b) -> Integer.compare(b.getKey().length(), a.getKey().length()))
                    .toList();

            for (Map.Entry<String, String> entry : entries) {
                String sourceTerm = entry.getKey().trim();
                String lockedTarget = entry.getValue().trim();
                if (sourceTerm.isEmpty() || lockedTarget.isEmpty()) continue;

                // Match whole phrase/word boundary when ASCII alphanumeric, else literal substring
                boolean asciiWord = sourceTerm.codePoints().allMatch(cp -> cp < 128 && (Character.isLetterOrDigit(cp) || cp == ' ' || cp == '-' || cp == '_'));
                String regex = asciiWord
                        ? "(?i)(?<![\\p{L}\\p{N}_⟦\\[])" + Pattern.quote(sourceTerm) + "(?![\\p{L}\\p{N}_⟧\\]])"
                        : Pattern.quote(sourceTerm);

                Matcher m = Pattern.compile(regex).matcher(current);
                StringBuilder sb = new StringBuilder();
                while (m.find()) {
                    String token = numericStyle ? ("[[" + (counter++) + "]]") : ("⟦G" + (counter++) + "⟧");
                    tokenMap.put(token, lockedTarget);
                    m.appendReplacement(sb, Matcher.quoteReplacement(token));
                }
                m.appendTail(sb);
                current = sb.toString();
            }
        }

        return new MaskedText(current, tokenMap);
    }

    /**
     * Restores sentinel tokens back to their exact locked or preserved strings.
     */
    public String unmask(String translated, Map<String, String> tokenMap) {
        if (translated == null || tokenMap == null || tokenMap.isEmpty()) {
            return translated == null ? "" : translated;
        }
        String result = translated;
        for (Map.Entry<String, String> entry : tokenMap.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if (key.startsWith("[[") && key.endsWith("]]")) {
                String num = key.substring(2, key.length() - 2).trim();
                result = result.replaceAll("\\[\\s*\\[\\s*" + Pattern.quote(num) + "\\s*\\]\\s*\\]", Matcher.quoteReplacement(val));
            } else {
                result = result.replace(key, val);
            }
        }
        return result;
    }

    /**
     * Also ensures any glossary source term that appeared in source text exists with its locked translation
     * in the target text if the model dropped or altered a sentinel.
     */
    public String enforceGlossaryFallback(String source, String target, Map<String, String> glossary) {
        if (target == null || glossary == null || glossary.isEmpty()) {
            return target;
        }
        String result = target;
        for (Map.Entry<String, String> entry : glossary.entrySet()) {
            String src = entry.getKey() == null ? "" : entry.getKey().trim();
            String locked = entry.getValue() == null ? "" : entry.getValue().trim();
            if (src.isEmpty() || locked.isEmpty()) continue;
            if (source != null && source.toLowerCase(Locale.ROOT).contains(src.toLowerCase(Locale.ROOT))) {
                // If model leaked raw source term instead of locked term, replace it
                if (!result.contains(locked) && !src.equalsIgnoreCase(locked)) {
                    result = result.replaceAll("(?i)\\b" + Pattern.quote(src) + "\\b", Matcher.quoteReplacement(locked));
                }
            }
        }
        return result;
    }
}
