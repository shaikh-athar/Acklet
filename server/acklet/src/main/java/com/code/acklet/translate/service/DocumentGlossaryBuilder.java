package com.code.acklet.translate.service;

import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Builds a deterministic per-job glossary for proper names, honorific titles, and ISBNs
 * so transliteration and identifiers stay identical across every page of a document.
 * Never logs document text or glossary terms.
 */
@Component
public class DocumentGlossaryBuilder {

    private static final Pattern ISBN_PATTERN = Pattern.compile(
            "(?i)\\b(?:ISBN(?:-1[03])?[:\\s]*)?(?:97[89][-\\s]?)?(?:\\d[-\\s]?){9}[\\dXx]\\b"
    );

    // Gujarati honorific + 1-3 word proper name phrases (e.g. "ડૉ. સુધીર દીક્ષિત", "શ્રી રમેશ પટેલ")
    private static final Pattern GU_HONORIFIC_NAME_PATTERN = Pattern.compile(
            "(?:ડૉ\\.|ડો\\.|શ્રી|શ્રીમતી|પ્રો\\.|મી\\.|સુશ્રી)\\s+[\\u0A80-\\u0AFF]{2,}(?:\\s+[\\u0A80-\\u0AFF]{2,}){0,2}"
    );

    // Common Latin multi-word capitalized names/titles repeated at least twice
    private static final Pattern LATIN_PROPER_NAME_PATTERN = Pattern.compile(
            "\\b(?:Dr\\.|Mr\\.|Mrs\\.|Ms\\.|Prof\\.)\\s+[A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2}\\b|\\b[A-Z][a-z]{2,}(?:\\s+[A-Z][a-z]{2,}){1,2}\\b"
    );

    private static final Set<String> LATIN_STOP_STARTS = Set.of(
            "The", "This", "That", "When", "Where", "What", "Which", "While",
            "After", "Before", "Because", "However", "Chapter", "Page", "Table", "Figure"
    );

    /**
     * Merges user-supplied glossary entries with auto-extracted consistent job glossary entries.
     * User entries always take precedence over auto-discovered entries.
     */
    public Map<String, String> buildJobGlossary(
            List<SegmentUnit> segments,
            String sourceLang,
            String targetLang,
            Map<String, String> userGlossary
    ) {
        Map<String, String> merged = new LinkedHashMap<>();
        if (segments != null && !segments.isEmpty()) {
            String src = normalizeLang(sourceLang);
            String tgt = normalizeLang(targetLang);

            Map<String, Integer> latinCounts = new HashMap<>();
            Set<String> isbns = new LinkedHashSet<>();
            Set<String> guNames = new LinkedHashSet<>();

            for (SegmentUnit seg : segments) {
                String txt = seg.getText();
                if (txt == null || txt.isBlank()) continue;

                // 1. Lock ISBNs verbatim across all languages
                Matcher isbnM = ISBN_PATTERN.matcher(txt);
                while (isbnM.find()) {
                    String match = isbnM.group().trim();
                    if (digitsCount(match) >= 10) {
                        isbns.add(match);
                    }
                }

                // 2. Gujarati -> Hindi deterministic honorific/name transliteration
                if ("gu".equals(src) && "hi".equals(tgt)) {
                    Matcher guM = GU_HONORIFIC_NAME_PATTERN.matcher(txt);
                    while (guM.find()) {
                        String namePhrase = guM.group().trim().replaceAll("\\s+", " ");
                        if (namePhrase.length() >= 4) {
                            guNames.add(namePhrase);
                        }
                    }
                }

                // 3. Repeated Latin proper names / titles
                Matcher latM = LATIN_PROPER_NAME_PATTERN.matcher(txt);
                while (latM.find()) {
                    String phrase = latM.group().trim().replaceAll("\\s+", " ");
                    String firstWord = phrase.split("\\s+")[0];
                    if (!LATIN_STOP_STARTS.contains(firstWord)) {
                        latinCounts.merge(phrase, 1, Integer::sum);
                    }
                }
            }

            for (String isbn : isbns) {
                merged.putIfAbsent(isbn, isbn);
            }
            for (String guName : guNames) {
                String hiTranslit = transliterateGujaratiToDevanagari(guName);
                if (!hiTranslit.isBlank()) {
                    merged.putIfAbsent(guName, hiTranslit);
                }
            }
            if (!"gu".equals(src)) {
                for (Map.Entry<String, Integer> e : latinCounts.entrySet()) {
                    if (e.getValue() >= 2 || e.getKey().contains(".")) {
                        merged.putIfAbsent(e.getKey(), e.getKey());
                    }
                }
            }
        }

        // User-supplied glossary always overrides auto-extracted defaults
        if (userGlossary != null && !userGlossary.isEmpty()) {
            userGlossary.forEach((k, v) -> {
                if (k != null && !k.isBlank() && v != null && !v.isBlank()) {
                    merged.put(k.trim(), v.trim());
                }
            });
        }
        return merged;
    }

    /**
     * Deterministic Gujarati (U+0A80..U+0AFF) to Devanagari (U+0900..U+097F) transliteration
     * for proper names and honorifics so names never get mangled by neural MT.
     */
    public static String transliterateGujaratiToDevanagari(String input) {
        if (input == null || input.isEmpty()) return "";
        String normalized = input
                .replace("ડૉ.", "डॉ.")
                .replace("ડો.", "डॉ.")
                .replace("ઑ", "ऑ")
                .replace("ૉ", "ॉ");
        StringBuilder sb = new StringBuilder(normalized.length());
        normalized.codePoints().forEach(cp -> {
            if (cp >= 0x0A80 && cp <= 0x0AFF) {
                // Skip Gujarati-only codepoints with no exact Devanagari counterpart
                if (cp == 0x0AD0) {
                    sb.append('\u0950'); // OM
                } else if (cp == 0x0AF0) {
                    sb.append('\u0970'); // abbreviation sign
                } else if (cp >= 0x0AE6 && cp <= 0x0AEF) {
                    sb.appendCodePoint('0' + (cp - 0x0AE6));
                } else {
                    sb.appendCodePoint(cp - 0x0180);
                }
            } else {
                sb.appendCodePoint(cp);
            }
        });
        return sb.toString();
    }

    /**
     * Enforces locked glossary transliterations on already-translated output if MT slightly altered a locked name.
     */
    public String enforceGlossaryConsistency(String sourceText, String translatedText, Map<String, String> jobGlossary) {
        if (sourceText == null || translatedText == null || jobGlossary == null || jobGlossary.isEmpty()) {
            return translatedText == null ? "" : translatedText;
        }
        String out = translatedText;
        for (Map.Entry<String, String> e : jobGlossary.entrySet()) {
            String srcTerm = e.getKey();
            String tgtTerm = e.getValue();
            if (srcTerm == null || tgtTerm == null || srcTerm.isBlank() || tgtTerm.isBlank()) continue;
            if (!sourceText.contains(srcTerm)) continue;
            if (out.contains(tgtTerm)) continue;
            // If exact Gujarati source term leaked untranslated into Hindi output, replace it deterministically
            if (out.contains(srcTerm)) {
                out = out.replace(srcTerm, tgtTerm);
            }
        }
        return out;
    }

    private static int digitsCount(String s) {
        int c = 0;
        for (int i = 0; i < s.length(); i++) {
            if (Character.isDigit(s.charAt(i))) c++;
        }
        return c;
    }

    private static String normalizeLang(String lang) {
        if (lang == null || lang.isBlank()) return "auto";
        String lower = lang.trim().toLowerCase(Locale.ROOT);
        if (lower.startsWith("auto:")) {
            return lower.substring("auto:".length()).trim();
        }
        return lower;
    }
}
