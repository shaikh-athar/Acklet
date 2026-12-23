package com.code.acklet.translate.format;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Multi-script Unicode normalization and block validation for extracted document text:
 * - Converts Arabic/Urdu Presentation Forms (FB50-FDFF, FE70-FEFF) to standard letters
 * - Preserves meaningful ZWJ/ZWNJ inside words while stripping orphaned boundary ZWJ/ZWNJ
 * - Reorders visual pre-base vowels, anusvara-before-matra, and anusvara-before-conjunct
 * - Validates NFC, Indic syllable grammar, PUA glyphs, U+FFFD, dotted circles, and mojibake
 */
public final class IndicTextNormalizer {

    public record ValidationResult(boolean valid, double confidence, String script, List<String> issues) {}

    private static final Pattern ORPHAN_ZWNJ_ZWJ = Pattern.compile(
            "(?:(?<=^)|(?<=[\\s,.;:!?()\"'\\-]))[\u200C\u200D]+|[\u200C\u200D]+(?=$|[\\s,.;:!?()\"'\\-])"
    );

    // Indic pre-base vowel signs visually placed before consonant clusters (only when NOT preceded by a consonant/virama)
    private static final Pattern GUJARATI_PREBASE_I = Pattern.compile(
            "(?<![\u0A95-\u0AB9\u0AF9\u0ACD])\u0ABF[ \\t]?([\u0A81\u0A82]?)([\u0A95-\u0AB9\u0AF9](?:\u0ACD[\u0A95-\u0AB9\u0AF9])*)"
    );
    private static final Pattern GUJARATI_CONJUNCT_I = Pattern.compile(
            "([\u0A95-\u0AB9\u0AF9]\u0ACD)\u0ABF([\u0A95-\u0AB9\u0AF9](?:\u0ACD[\u0A95-\u0AB9\u0AF9])*)"
    );
    private static final Pattern DEVANAGARI_PREBASE_I = Pattern.compile(
            "(?<![\u0915-\u0939\u0958-\u095F\u094D])\u093F[ \\t]?([\u0901\u0902]?)([\u0915-\u0939\u0958-\u095F](?:\u094D[\u0915-\u0939\u0958-\u095F])*)"
    );
    private static final Pattern DEVANAGARI_CONJUNCT_I = Pattern.compile(
            "([\u0915-\u0939\u0958-\u095F]\u094D)\u093F([\u0915-\u0939\u0958-\u095F](?:\u094D[\u0915-\u0939\u0958-\u095F])*)"
    );
    private static final Pattern GURMUKHI_PREBASE_I = Pattern.compile(
            "(?<![\u0A15-\u0A39\u0A59-\u0A5E\u0A4D])\u0A3F[ \\t]?([\u0A01\u0A02]?)([\u0A15-\u0A39\u0A59-\u0A5E](?:\u0A4D[\u0A15-\u0A39\u0A59-\u0A5E])*)"
    );
    private static final Pattern BENGALI_PREBASE = Pattern.compile(
            "(?<![\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1\u09CD])([\u09BF\u09C7\u09C8])[ \\t]?([\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1](?:\u09CD[\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1])*)"
    );
    private static final Pattern ODIA_PREBASE = Pattern.compile(
            "(?<![\u0B15-\u0B39\u0B5C-\u0B5F\u0B4D])([\u0B3F\u0B47\u0B48])[ \\t]?([\u0B15-\u0B39\u0B5C-\u0B5F](?:\u0B4D[\u0B15-\u0B39\u0B5C-\u0B5F])*)"
    );
    private static final Pattern TAMIL_PREBASE = Pattern.compile("(?<![\u0B95-\u0BB9\u0BCD])([\u0BC6\u0BC7\u0BC8])[ \\t]?([\u0B95-\u0BB9])");
    private static final Pattern MALAYALAM_PREBASE = Pattern.compile(
            "(?<![\u0D15-\u0D3A\u0D4D])([\u0D46\u0D47\u0D48])[ \\t]?([\u0D15-\u0D3A](?:\u0D4D[\u0D15-\u0D3A])*)"
    );

    // Horizontal space wrongly inserted before post-base combining marks / matras
    private static final Pattern SPACE_BEFORE_MARK = Pattern.compile(
            "[ \\t]+([\u0900-\u0903\u093A-\u093E\u0940-\u094F\u0951-\u0957" +
            "\u0981-\u0983\u09BC-\u09BE\u09C0-\u09C4\u09CB-\u09CD\u09D7" +
            "\u0A01-\u0A03\u0A3C-\u0A3E\u0A40-\u0A4D" +
            "\u0A81-\u0A83\u0ABC-\u0ABE\u0AC0-\u0ACD" +
            "\u0B01-\u0B03\u0B3C-\u0B3E\u0B40-\u0B4D" +
            "\u0B82-\u0B83\u0BBE-\u0BC2\u0BCD\u0BD7" +
            "\u0C00-\u0C04\u0C3E-\u0C4D" +
            "\u0C81-\u0C83\u0CBE-\u0CCD" +
            "\u0D01-\u0D03\u0D3E-\u0D43\u0D4D])"
    );

    private static final Pattern SPACE_AFTER_GUJ_VIRAMA = Pattern.compile("([\u0A95-\u0AB9]\u0ACD)[ \\t]+([\u0A95-\u0AB9])");
    private static final Pattern SPACE_AFTER_DEVA_VIRAMA = Pattern.compile("([\u0915-\u0939]\u094D)[ \\t]+([\u0915-\u0939])");

    // Syllable-order repair rules
    private static final Pattern ANUSVARA_MATRA_SWAP = Pattern.compile(
            "([\u0A81\u0A82\u0901\u0902\u0981\u0982\u0A01\u0A02\u0B01\u0B02\u0C81\u0C82\u0D01\u0D02])" +
            "([\u0ABE-\u0ACC\u093E-\u094C\u09BE-\u09CC\u0A3E-\u0A4C\u0B3E-\u0B4C\u0CBE-\u0CCC\u0D3E-\u0D4C])"
    );
    private static final Pattern ANUSVARA_BEFORE_CONJUNCT = Pattern.compile(
            "([\u0A85-\u0AB9][\u0ABE-\u0ACC]?)([\u0A95-\u0AB9])([\u0A81\u0A82])(\u0ACD[\u0A95-\u0AB9]|[\u0ABE-\u0ACC])" +
            "|([\u0905-\u0939][\u093E-\u094C]?)([\u0915-\u0939])([\u0901\u0902])(\u094D[\u0915-\u0939]|[\u093E-\u094C])"
    );
    private static final Pattern ANUSVARA_AFTER_PUNCT = Pattern.compile(
            "([\u0A85-\u0ACC\u0905-\u094C\u0985-\u09CC])([,;:])([\u0A81\u0A82\u0901\u0902\u0981\u0982])"
    );

    // Skia/Chromium Gujarati subset-font ToUnicode Reph & conjunct CMap artifacts
    private static final Pattern GUJ_DOUBLED_SHA_REPH = Pattern.compile("\u0AB6\u0ABE\u0AB0\u0ACD\u0AB6\u0ABE");
    private static final Pattern GUJ_DOUBLED_THA_REPH = Pattern.compile("\u0AA5\u0AB0\u0ACD\u0AA5([\u0ABF\u0AC0\u0ABE\u0A82]?)");
    private static final Pattern GUJ_TRAILING_REPH_SHA = Pattern.compile(
            "([\u0A96\u0A97\u0A98\u0A9A\u0A9B\u0A9C\u0A9D\u0A9F\u0AA0\u0AA1\u0AA2\u0AA3\u0AA4\u0AA5\u0AA7\u0AA8\u0AAB\u0AAC\u0AAD\u0AAF\u0AB2\u0AB5\u0AB7\u0AB9][\u0ABE\u0ABF\u0AC0\u0AC1\u0AC2\u0AC3\u0AC7\u0AC8\u0ACB\u0ACC]?)\u0AB0\u0ACD\u0AB6\u0ABE"
    );
    private static final Pattern GUJ_SKIA_KTI = Pattern.compile("\u0160\u0188\u0AA4");
    private static final Pattern GUJ_SKIA_KT = Pattern.compile("(?<=[\u0A80-\u0AFF])\u0160\u0188|\u0160\u0188(?=[\u0A80-\u0AFF])");
    private static final Pattern GUJ_SKIA_BHAR = Pattern.compile("\u0AAD\u023B\u0AC1\u0AB0");
    private static final Pattern GUJ_SKIA_YU = Pattern.compile("\u023B(?=\u0AC1\u0AB5)");

    // Validation patterns
    private static final Pattern CID_FALLBACK = Pattern.compile("\\(cid:\\d+\\)");
    private static final Pattern LAT_EXT_IN_INDIC = Pattern.compile("([\u0900-\u0E7F][\u0100-\u024F]|[\u0100-\u024F][\u0900-\u0E7F])");
    private static final Pattern SUSPICIOUS_Q = Pattern.compile(
            "[\u0370-\u052F\u0600-\u06FF\u0E00-\u0E7F]\\?[\u0370-\u052F\u0600-\u06FF\u0E00-\u0E7F]"
            + "|[\u094D\u0ACD]\\?[\u0900-\u0AFF]"
            + "|\\?[\u0900-\u0903\u093A-\u094F\u0A81-\u0A83\u0ABC-\u0ACD\u0ABE-\u0ACC]"
    );
    private static final Pattern ISOLATED_MARK = Pattern.compile(
            "(?:^|[\\s,.;:!?()\"'“”‘’\\-/—])" +
            "([\u0900-\u0903\u093A-\u094F\u0981-\u0983\u09BC-\u09CD\u0A01-\u0A03\u0A3C-\u0A4D" +
            "\u0A81-\u0A83\u0ABC-\u0ACD\u0ABE-\u0ACC\u0B01-\u0B03\u0B3C-\u0B4D\u0B82-\u0B83\u0BBE-\u0BCD" +
            "\u0C00-\u0C04\u0C3E-\u0C4D\u0C81-\u0C83\u0CBE-\u0CCD\u0D01-\u0D03\u0D3E-\u0D4D])"
    );

    private IndicTextNormalizer() {}

    public static String normalizeExtractedPdfText(String text) {
        if (text == null || text.isEmpty()) {
            return text == null ? "" : text;
        }
        String normalized = text.replace("\u25CC", "").replace("\u00AD", "").replace("\uFEFF", "");
        normalized = normalizeArabicPresentationForms(normalized);
        normalized = ORPHAN_ZWNJ_ZWJ.matcher(normalized).replaceAll("");
        normalized = Normalizer.normalize(normalized, Normalizer.Form.NFC);

        normalized = SPACE_BEFORE_MARK.matcher(normalized).replaceAll("$1");
        normalized = SPACE_AFTER_GUJ_VIRAMA.matcher(normalized).replaceAll("$1$2");
        normalized = SPACE_AFTER_DEVA_VIRAMA.matcher(normalized).replaceAll("$1$2");

        normalized = GUJARATI_CONJUNCT_I.matcher(normalized).replaceAll("$1$2\u0ABF");
        normalized = DEVANAGARI_CONJUNCT_I.matcher(normalized).replaceAll("$1$2\u093F");
        normalized = reorder(GUJARATI_PREBASE_I, normalized);
        normalized = reorder(DEVANAGARI_PREBASE_I, normalized);
        normalized = reorder(GURMUKHI_PREBASE_I, normalized);
        normalized = reorderTwoGroup(BENGALI_PREBASE, normalized);
        normalized = reorderTwoGroup(ODIA_PREBASE, normalized);
        normalized = reorderTwoGroup(TAMIL_PREBASE, normalized);
        normalized = reorderTwoGroup(MALAYALAM_PREBASE, normalized);

        normalized = ANUSVARA_AFTER_PUNCT.matcher(normalized).replaceAll("$1$3$2");
        normalized = repairAnusvaraBeforeConjunct(normalized);
        normalized = ANUSVARA_MATRA_SWAP.matcher(normalized).replaceAll("$2$1");

        normalized = SPACE_BEFORE_MARK.matcher(normalized).replaceAll("$1");
        normalized = normalized.replace("\u0ABF\u0ABE", "\u0ABE").replace("\u093F\u093E", "\u093E");

        normalized = GUJ_SKIA_KTI.matcher(normalized).replaceAll("\u0A95\u0ACD\u0AA4\u0ABF");
        normalized = GUJ_SKIA_KT.matcher(normalized).replaceAll("\u0A95\u0ACD\u0AA4");
        normalized = GUJ_SKIA_BHAR.matcher(normalized).replaceAll("\u0AAD\u0AB0");
        normalized = GUJ_SKIA_YU.matcher(normalized).replaceAll("\u0AAF");
        normalized = GUJ_DOUBLED_SHA_REPH.matcher(normalized).replaceAll("\u0AB0\u0ACD\u0AB6\u0ABE");
        normalized = GUJ_DOUBLED_THA_REPH.matcher(normalized).replaceAll("\u0AB0\u0ACD\u0AA5$1");
        normalized = GUJ_TRAILING_REPH_SHA.matcher(normalized).replaceAll("\u0AB0\u0ACD$1");

        return Normalizer.normalize(normalized, Normalizer.Form.NFC);
    }

    public static ValidationResult validateBlock(String text) {
        if (text == null || text.isBlank()) {
            return new ValidationResult(false, 0.0, "LATIN", List.of("EMPTY_BLOCK"));
        }
        String nfc = Normalizer.normalize(text, Normalizer.Form.NFC);
        List<String> issues = new ArrayList<>();
        double penalty = 0.0;
        if (!nfc.equals(text)) {
            issues.add("NOT_NFC_NORMALIZED");
            penalty += 0.05;
        }

        int pua = 0;
        int fffd = 0;
        int dotted = 0;
        int presForms = 0;
        for (int i = 0; i < nfc.length(); ) {
            int cp = nfc.codePointAt(i);
            i += Character.charCount(cp);
            if (cp == 0xFFFD) fffd++;
            else if (cp == 0x25CC) dotted++;
            else if ((cp >= 0xE000 && cp <= 0xF8FF) || (cp >= 0xF0000 && cp <= 0xFFFFD) || (cp >= 0x100000 && cp <= 0x10FFFD)) pua++;
            else if ((cp >= 0xFB50 && cp <= 0xFDFF) || (cp >= 0xFE70 && cp <= 0xFEFF)) presForms++;
        }

        if (CID_FALLBACK.matcher(nfc).find()) { issues.add("UNMAPPED_CID_GLYPHS"); penalty += 0.65; }
        if (fffd > 0) { issues.add("REPLACEMENT_CHAR_U_FFFD"); penalty += 0.40; }
        if (dotted > 0) { issues.add("DOTTED_CIRCLE_U_25CC"); penalty += 0.35; }
        if (pua > 0) { issues.add("PRIVATE_USE_AREA_GLYPHS"); penalty += 0.45; }
        if (presForms > 0) { issues.add("ARABIC_PRESENTATION_FORMS"); penalty += 0.15; }
        if (SUSPICIOUS_Q.matcher(nfc).find()) { issues.add("SUSPICIOUS_QUESTION_MARK_IN_WORD"); penalty += 0.35; }
        if (LAT_EXT_IN_INDIC.matcher(nfc).find()) { issues.add("CORRUPTED_LATIN_EXTENDED_MOJIBAKE"); penalty += 0.40; }
        if (ANUSVARA_MATRA_SWAP.matcher(nfc).find()) { issues.add("INVALID_SYLLABLE_ANUSVARA_BEFORE_VOWEL"); penalty += 0.40; }
        if (ANUSVARA_BEFORE_CONJUNCT.matcher(nfc).find()) { issues.add("INVALID_SYLLABLE_ANUSVARA_BEFORE_VIRAMA"); penalty += 0.40; }
        if (ISOLATED_MARK.matcher(nfc).find()) { issues.add("ISOLATED_COMBINING_MARK"); penalty += 0.35; }

        double confidence = Math.max(0.05, Math.round((1.0 - penalty) * 1000.0) / 1000.0);
        boolean valid = issues.stream().allMatch(iss -> iss.equals("NOT_NFC_NORMALIZED") || iss.equals("ARABIC_PRESENTATION_FORMS"));
        return new ValidationResult(valid, confidence, detectDominantScriptName(nfc), issues);
    }

    public static double measureCorruptionRatio(String text) {
        if (text == null || text.isBlank()) {
            return 0.0;
        }
        int nonSpace = 0;
        int corrupt = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (Character.isWhitespace(cp)) continue;
            nonSpace++;
            if (cp == 0xFFFD || cp == 0x25CC || (cp >= 0xE000 && cp <= 0xF8FF)) {
                corrupt++;
            }
        }
        Matcher m = LAT_EXT_IN_INDIC.matcher(text);
        while (m.find()) {
            corrupt++;
        }
        return nonSpace == 0 ? 0.0 : (double) corrupt / nonSpace;
    }

    private static String normalizeArabicPresentationForms(String text) {
        boolean hasPres = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= 0xFB50 && c <= 0xFDFF) || (c >= 0xFE70 && c <= 0xFEFF)) {
                hasPres = true;
                break;
            }
        }
        if (!hasPres) return text;
        StringBuilder sb = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= 0xFB50 && c <= 0xFDFF) || (c >= 0xFE70 && c <= 0xFEFF)) {
                sb.append(Normalizer.normalize(String.valueOf(c), Normalizer.Form.NFKC));
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    private static String repairAnusvaraBeforeConjunct(String text) {
        Matcher m = ANUSVARA_BEFORE_CONJUNCT.matcher(text);
        StringBuilder sb = new StringBuilder(text.length());
        while (m.find()) {
            String repl = m.group(1) != null
                    ? (m.group(1) + m.group(3) + m.group(2) + m.group(4))
                    : (m.group(5) + m.group(7) + m.group(6) + m.group(8));
            m.appendReplacement(sb, Matcher.quoteReplacement(repl));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private static String detectDominantScriptName(String text) {
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (!Character.isLetter(cp)) continue;
            Character.UnicodeScript s = Character.UnicodeScript.of(cp);
            if (s != Character.UnicodeScript.LATIN && s != Character.UnicodeScript.COMMON && s != Character.UnicodeScript.INHERITED) {
                return s.name();
            }
        }
        return "LATIN";
    }

    private static String reorder(Pattern p, String input) {
        Matcher m = p.matcher(input);
        StringBuilder sb = new StringBuilder(input.length());
        while (m.find()) {
            String anusvara = m.group(1);
            String cluster = m.group(2);
            char matra = m.group(0).charAt(0);
            m.appendReplacement(sb, Matcher.quoteReplacement(cluster + matra + anusvara));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private static String reorderTwoGroup(Pattern p, String input) {
        Matcher m = p.matcher(input);
        StringBuilder sb = new StringBuilder(input.length());
        while (m.find()) {
            m.appendReplacement(sb, Matcher.quoteReplacement(m.group(2) + m.group(1)));
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
