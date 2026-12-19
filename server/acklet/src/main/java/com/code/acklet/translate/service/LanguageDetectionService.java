package com.code.acklet.translate.service;

import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateModels.SegmentDetectionSummary;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.github.pemistahl.lingua.api.Language;
import com.github.pemistahl.lingua.api.LanguageDetector;
import com.github.pemistahl.lingua.api.LanguageDetectorBuilder;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Hybrid statistical (Lingua) + Unicode script language detector with per-segment support.
 * Never logs document or segment text.
 */
@Service
public class LanguageDetectionService {

    public record DetectionResult(String languageCode, double confidence, String script, List<String> candidates) {
        public DetectionResult(String languageCode, double confidence) {
            this(languageCode, confidence, detectScriptFamilyStatic(languageCode), List.of(languageCode));
        }
    }

    public record SampleDetectionSummary(
            String primaryLanguage,
            String detectedScript,
            double confidence,
            boolean requiresUserSelection,
            List<String> candidateLanguages,
            boolean mixedLanguageDocument,
            int samplePageCount,
            int sampleBlockCount,
            int skippedUnusablePages,
            List<SegmentDetectionSummary> breakdown
    ) {}

    public static final double DEFAULT_CONFIDENCE_THRESHOLD = 0.78;

    private static final Map<Language, String> ALL_LINGUA_CODES = Map.ofEntries(
            Map.entry(Language.ENGLISH, "en"),
            Map.entry(Language.SPANISH, "es"),
            Map.entry(Language.FRENCH, "fr"),
            Map.entry(Language.GERMAN, "de"),
            Map.entry(Language.PORTUGUESE, "pt-BR"),
            Map.entry(Language.ITALIAN, "it"),
            Map.entry(Language.DUTCH, "nl"),
            Map.entry(Language.POLISH, "pl"),
            Map.entry(Language.TURKISH, "tr"),
            Map.entry(Language.INDONESIAN, "id"),
            Map.entry(Language.VIETNAMESE, "vi"),
            Map.entry(Language.SWEDISH, "sv"),
            Map.entry(Language.RUSSIAN, "ru"),
            Map.entry(Language.UKRAINIAN, "uk"),
            Map.entry(Language.THAI, "th"),
            Map.entry(Language.ARABIC, "ar"),
            Map.entry(Language.PERSIAN, "fa"),
            Map.entry(Language.HINDI, "hi"),
            Map.entry(Language.GUJARATI, "gu"),
            Map.entry(Language.CHINESE, "zh-Hans"),
            Map.entry(Language.JAPANESE, "ja"),
            Map.entry(Language.KOREAN, "ko")
    );

    private static final Map<Language, String> LINGUA_TO_CODE;

    static {
        Map<Language, String> active = new EnumMap<>(Language.class);
        for (var e : ALL_LINGUA_CODES.entrySet()) {
            if (SupportedLanguages.isSupported(e.getValue())) {
                active.put(e.getKey(), e.getValue());
            }
        }
        LINGUA_TO_CODE = Collections.unmodifiableMap(active);
    }

    private volatile LanguageDetector detector;

    private LanguageDetector getDetector() {
        LanguageDetector d = this.detector;
        if (d == null) {
            synchronized (this) {
                d = this.detector;
                if (d == null) {
                    d = LanguageDetectorBuilder.fromLanguages(LINGUA_TO_CODE.keySet().toArray(new Language[0]))
                            .withMinimumRelativeDistance(0.05)
                            .build();
                    this.detector = d;
                }
            }
        }
        return d;
    }

    /**
     * Detects the language and calibrated confidence (0.0-1.0) of a single text snippet.
     * Strictly constrains candidates to the detected Unicode script family so non-Latin scripts
     * (e.g. Gujarati) can never be misclassified as unrelated Latin languages (e.g. pt-BR).
     */
    public DetectionResult detect(String text) {
        if (text == null || text.isBlank()) {
            return new DetectionResult("en", 0.0, "LATIN", List.of("en"));
        }
        String trimmed = text.trim();
        long letterCount = trimmed.codePoints().filter(Character::isLetter).count();
        if (letterCount < 3) {
            return new DetectionResult("en", 0.30, "LATIN", List.of("en"));
        }

        SupportedLanguages.ScriptFamily detectedFamily = detectDominantUnicodeScript(trimmed);
        String scriptName = detectedFamily.name();
        String scriptHint = detectScriptHint(trimmed);

        List<String> familyCandidates = getScriptCandidates(detectedFamily, trimmed);
        if (familyCandidates.size() == 1) {
            String only = familyCandidates.get(0);
            return new DetectionResult(only, 0.96, scriptName, List.of(only));
        }

        SortedMap<Language, Double> values = getDetector().computeLanguageConfidenceValues(trimmed);
        if (values == null || values.isEmpty()) {
            String fallback = scriptHint != null ? scriptHint : (familyCandidates.isEmpty() ? "en" : familyCandidates.get(0));
            return new DetectionResult(fallback, scriptHint != null ? 0.85 : 0.40, scriptName, familyCandidates.stream().limit(3).toList());
        }

        // Filter statistical scores strictly to languages belonging to the detected script family
        List<Map.Entry<String, Double>> matchingScores = new ArrayList<>();
        Set<String> seenCodes = new HashSet<>();
        for (Map.Entry<Language, Double> entry : values.entrySet()) {
            String code = LINGUA_TO_CODE.get(entry.getKey());
            if (code == null || !seenCodes.add(code)) continue;
            if (isCodeCompatibleWithScript(code, detectedFamily, trimmed)) {
                matchingScores.add(Map.entry(code, entry.getValue()));
            }
        }
        matchingScores.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));

        String mapped;
        double topScore;
        List<String> top3;
        if (!matchingScores.isEmpty()) {
            mapped = matchingScores.get(0).getKey();
            topScore = matchingScores.get(0).getValue();
            top3 = matchingScores.stream().map(Map.Entry::getKey).limit(3).toList();
            if (scriptHint != null && isSameScriptFamily(scriptHint, mapped) && topScore < 0.72) {
                topScore = Math.max(topScore, 0.84);
            }
        } else if (scriptHint != null) {
            mapped = scriptHint;
            topScore = 0.88;
            top3 = familyCandidates.stream().limit(3).toList();
        } else {
            mapped = familyCandidates.isEmpty() ? "en" : familyCandidates.get(0);
            topScore = 0.55;
            top3 = familyCandidates.stream().limit(3).toList();
        }

        double clamped = Math.max(0.0, Math.min(1.0, Math.round(topScore * 1000.0) / 1000.0));
        return new DetectionResult(mapped, clamped, scriptName, top3.isEmpty() ? List.of(mapped) : top3);
    }

    /**
     * Clean-page sampling per STEP 3:
     * Samples up to 5 clean pages or 60 clean blocks (extending up to 20 pages if sample < 25 letters),
     * skipping unusable/cid/placeholder blocks, determines dominant script first, and narrows candidates to <= 3.
     */
    public SampleDetectionSummary analyzeSampleSegments(List<SegmentUnit> segments, double confidenceThreshold) {
        if (segments == null || segments.isEmpty()) {
            return new SampleDetectionSummary("en", "LATIN", 0.0, true, List.of("en"), false, 0, 0, 0, List.of());
        }

        // First detect whether document body uses non-Latin so tiny recurring Latin headers like "Machine Translated by Google" don't skew sample
        StringBuilder nonWatermarkPreview = new StringBuilder();
        for (SegmentUnit s : segments) {
            String t = s.getText() == null ? "" : s.getText().trim();
            if (!t.equalsIgnoreCase("Machine Translated by Google") && s.isValidationPassed()) {
                nonWatermarkPreview.append(t).append(' ');
                if (nonWatermarkPreview.length() >= 1500) break;
            }
        }
        SupportedLanguages.ScriptFamily previewScript = detectDominantUnicodeScript(nonWatermarkPreview.toString());

        List<SegmentUnit> sampleSegs = new ArrayList<>();
        Set<Integer> cleanPages = new LinkedHashSet<>();
        Set<Integer> skippedUnusablePages = new LinkedHashSet<>();
        long sampleLetters = 0;

        for (SegmentUnit seg : segments) {
            String t = seg.getText() == null ? "" : seg.getText().trim();
            int pNum = Math.max(1, seg.getPageNumber());
            if (!seg.isValidationPassed() || t.isEmpty() || t.contains("(cid:") || t.contains("\uFFFD") || t.startsWith("[Page ")) {
                skippedUnusablePages.add(pNum);
                continue;
            }
            if (previewScript != SupportedLanguages.ScriptFamily.LATIN
                    && t.equalsIgnoreCase("Machine Translated by Google")) {
                continue;
            }
            long letters = t.codePoints().filter(Character::isLetter).count();
            if (letters < 3) {
                continue;
            }

            boolean enoughBaseSample = cleanPages.size() >= 5 || sampleSegs.size() >= 60;
            if (enoughBaseSample && sampleLetters >= 25) {
                break;
            }
            if (cleanPages.size() >= 20) {
                break;
            }
            sampleSegs.add(seg);
            cleanPages.add(pNum);
            sampleLetters += letters;
        }

        if (sampleSegs.isEmpty()) {
            return new SampleDetectionSummary("en", previewScript.name(), 0.0, true,
                    getScriptCandidates(previewScript, nonWatermarkPreview.toString()).stream().limit(3).toList(),
                    false, 0, 0, skippedUnusablePages.size(), List.of());
        }

        DocumentDetectionSummary docSum = analyzeSegments(sampleSegs);
        // Combined clean sample text for holistic script-constrained Lingua confidence & top-3 candidates
        StringBuilder combined = new StringBuilder();
        for (SegmentUnit s : sampleSegs) {
            combined.append(s.getText().trim()).append('\n');
            if (combined.length() >= 4000) break;
        }
        DetectionResult holistic = detect(combined.toString());
        SupportedLanguages.ScriptFamily scriptFam = detectDominantUnicodeScript(combined.toString());

        String primary = isCodeCompatibleWithScript(docSum.primaryLanguage(), scriptFam, combined.toString())
                ? docSum.primaryLanguage()
                : holistic.languageCode();
        double finalConf = Math.max(docSum.averageConfidence(), holistic.confidence());
        // If single unique language in script (e.g. GUJARATI -> gu), confidence from clean Gujarati text is high
        List<String> candidates = holistic.candidates() != null && !holistic.candidates().isEmpty()
                ? holistic.candidates()
                : List.of(primary);
        if (candidates.size() == 1 && candidates.get(0).equals(primary) && sampleLetters >= 15) {
            finalConf = Math.max(finalConf, 0.96);
        }
        double threshold = confidenceThreshold > 0 ? confidenceThreshold : DEFAULT_CONFIDENCE_THRESHOLD;
        boolean requiresChoice = finalConf < threshold || sampleLetters < 25;

        return new SampleDetectionSummary(
                primary,
                scriptFam.name(),
                Math.round(finalConf * 1000.0) / 1000.0,
                requiresChoice,
                candidates,
                docSum.mixedLanguageDocument(),
                cleanPages.size(),
                sampleSegs.size(),
                skippedUnusablePages.size(),
                docSum.breakdown()
        );
    }

    /**
     * Runs per-segment detection and determines the dominant document language and mixed-language flag.
     */
    public DocumentDetectionSummary analyzeSegments(List<SegmentUnit> segments) {
        if (segments == null || segments.isEmpty()) {
            return new DocumentDetectionSummary("en", 0.0, false, List.of());
        }

        Map<String, Integer> weightedCounts = new LinkedHashMap<>();
        Map<String, Integer> segCounts = new LinkedHashMap<>();
        Map<String, Double> confidenceSums = new LinkedHashMap<>();

        for (SegmentUnit seg : segments) {
            DetectionResult res = detect(seg.getText());
            seg.setDetectedLanguage(res.languageCode());
            seg.setLanguageConfidence(res.confidence());

            int weight = Math.max(1, seg.getText() != null ? seg.getText().trim().length() : 1);
            if (res.confidence() >= 0.45) {
                weightedCounts.merge(res.languageCode(), weight, Integer::sum);
            }
            segCounts.merge(res.languageCode(), 1, Integer::sum);
            confidenceSums.merge(res.languageCode(), res.confidence(), Double::sum);
        }

        String primaryLang = weightedCounts.entrySet().stream()
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElseGet(() -> segCounts.entrySet().stream()
                        .max(Map.Entry.comparingByValue())
                        .map(Map.Entry::getKey)
                        .orElse("en"));

        int meaningfulSegsWithOtherLang = 0;
        for (SegmentUnit seg : segments) {
            boolean isOther = !primaryLang.equals(seg.getDetectedLanguage())
                    && seg.getLanguageConfidence() >= 0.65
                    && seg.getText() != null
                    && seg.getText().codePoints().filter(Character::isLetter).count() >= 8;
            seg.setMixedLanguage(isOther);
            if (isOther) {
                meaningfulSegsWithOtherLang++;
            }
        }

        boolean mixedDoc = meaningfulSegsWithOtherLang > 0 && segCounts.size() > 1;

        double primaryAvgConf = segCounts.getOrDefault(primaryLang, 0) > 0
                ? confidenceSums.getOrDefault(primaryLang, 0.0) / segCounts.get(primaryLang)
                : 0.5;
        primaryAvgConf = Math.round(primaryAvgConf * 1000.0) / 1000.0;

        List<SegmentDetectionSummary> summaries = new ArrayList<>();
        for (Map.Entry<String, Integer> e : segCounts.entrySet()) {
            String code = e.getKey();
            int count = e.getValue();
            double avg = Math.round((confidenceSums.getOrDefault(code, 0.0) / count) * 1000.0) / 1000.0;
            String name = SupportedLanguages.find(code).map(SupportedLanguages.LanguageInfo::name).orElse(code);
            summaries.add(SegmentDetectionSummary.builder()
                    .language(code)
                    .languageName(name)
                    .segmentCount(count)
                    .averageConfidence(avg)
                    .build());
        }
        summaries.sort((a, b) -> Integer.compare(b.getSegmentCount(), a.getSegmentCount()));

        return new DocumentDetectionSummary(primaryLang, primaryAvgConf, mixedDoc, summaries);
    }

    public record DocumentDetectionSummary(
            String primaryLanguage,
            double averageConfidence,
            boolean mixedLanguageDocument,
            List<SegmentDetectionSummary> breakdown
    ) {}

    public SupportedLanguages.ScriptFamily detectDominantUnicodeScript(String text) {
        if (text == null || text.isBlank()) return SupportedLanguages.ScriptFamily.LATIN;
        int arabic = 0, devanagari = 0, gujarati = 0, cyrillic = 0, thai = 0, cjk = 0, latin = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (!Character.isLetter(cp)) continue;
            Character.UnicodeScript script = Character.UnicodeScript.of(cp);
            switch (script) {
                case ARABIC -> arabic++;
                case DEVANAGARI -> devanagari++;
                case GUJARATI -> gujarati++;
                case CYRILLIC -> cyrillic++;
                case THAI -> thai++;
                case HAN, HIRAGANA, KATAKANA, HANGUL -> cjk++;
                case LATIN -> latin++;
                default -> {}
            }
        }
        int maxNonLatin = Math.max(Math.max(Math.max(arabic, devanagari), Math.max(gujarati, cyrillic)), Math.max(thai, cjk));
        if (maxNonLatin == 0) return SupportedLanguages.ScriptFamily.LATIN;
        // Prefer specific non-Latin script if it represents >= 20% of alphabetic characters (handles bilingual watermarks/roll nos)
        int total = maxNonLatin + latin;
        if (maxNonLatin >= 3 && (maxNonLatin * 5 >= total || latin == 0)) {
            if (gujarati == maxNonLatin) return SupportedLanguages.ScriptFamily.GUJARATI;
            if (devanagari == maxNonLatin) return SupportedLanguages.ScriptFamily.DEVANAGARI;
            if (arabic == maxNonLatin) return SupportedLanguages.ScriptFamily.ARABIC;
            if (cyrillic == maxNonLatin) return SupportedLanguages.ScriptFamily.CYRILLIC;
            if (thai == maxNonLatin) return SupportedLanguages.ScriptFamily.THAI;
            if (cjk == maxNonLatin) return SupportedLanguages.ScriptFamily.CJK;
        }
        return latin >= maxNonLatin ? SupportedLanguages.ScriptFamily.LATIN : SupportedLanguages.ScriptFamily.GUJARATI;
    }

    private List<String> getScriptCandidates(SupportedLanguages.ScriptFamily family, String text) {
        if (family == SupportedLanguages.ScriptFamily.CJK && text != null) {
            boolean hasKana = text.codePoints().anyMatch(cp -> {
                var sc = Character.UnicodeScript.of(cp);
                return sc == Character.UnicodeScript.HIRAGANA || sc == Character.UnicodeScript.KATAKANA;
            });
            boolean hasHangul = text.codePoints().anyMatch(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HANGUL);
            if (hasKana && SupportedLanguages.isSupported("ja")) return List.of("ja");
            if (hasHangul && SupportedLanguages.isSupported("ko")) return List.of("ko");
        }
        return SupportedLanguages.all().stream()
                .filter(l -> l.script() == family)
                .map(SupportedLanguages.LanguageInfo::code)
                .toList();
    }

    private boolean isCodeCompatibleWithScript(String code, SupportedLanguages.ScriptFamily family, String text) {
        var info = SupportedLanguages.find(code).orElse(null);
        if (info == null) return false;
        if (info.script() != family) return false;
        if (family == SupportedLanguages.ScriptFamily.CJK && text != null) {
            boolean hasKana = text.codePoints().anyMatch(cp -> {
                var sc = Character.UnicodeScript.of(cp);
                return sc == Character.UnicodeScript.HIRAGANA || sc == Character.UnicodeScript.KATAKANA;
            });
            boolean hasHangul = text.codePoints().anyMatch(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HANGUL);
            if (hasKana && "ja".equals(code)) return true;
            if (hasHangul && "ko".equals(code)) return true;
            if (!hasKana && !hasHangul && ("zh-Hans".equals(code) || "zh-Hant".equals(code))) return true;
            return !hasKana && !hasHangul;
        }
        return true;
    }

    private static String detectScriptFamilyStatic(String code) {
        return SupportedLanguages.find(code).map(i -> i.script().name()).orElse("LATIN");
    }

    private String detectScriptHint(String text) {
        int arabic = 0, devanagari = 0, gujarati = 0, cyrillic = 0, thai = 0, cjk = 0, hangul = 0, kana = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            Character.UnicodeScript script = Character.UnicodeScript.of(cp);
            switch (script) {
                case ARABIC -> arabic++;
                case DEVANAGARI -> devanagari++;
                case GUJARATI -> gujarati++;
                case CYRILLIC -> cyrillic++;
                case THAI -> thai++;
                case HAN -> cjk++;
                case HIRAGANA, KATAKANA -> kana++;
                case HANGUL -> hangul++;
                default -> {}
            }
        }
        if (kana > 0 && SupportedLanguages.isSupported("ja")) return "ja";
        if (hangul > 0 && SupportedLanguages.isSupported("ko")) return "ko";
        if (cjk > 2 && SupportedLanguages.isSupported("zh-Hans")) return "zh-Hans";
        if (gujarati > 2 && SupportedLanguages.isSupported("gu")) return "gu";
        if (devanagari > 2 && SupportedLanguages.isSupported("hi")) return "hi";
        if (thai > 2 && SupportedLanguages.isSupported("th")) return "th";
        if (cyrillic > 2) {
            if (text.indexOf('\u0404') >= 0 || text.indexOf('\u0454') >= 0
                    || text.indexOf('\u0406') >= 0 || text.indexOf('\u0456') >= 0
                    || text.indexOf('\u0407') >= 0 || text.indexOf('\u0457') >= 0
                    || text.indexOf('\u0490') >= 0 || text.indexOf('\u0491') >= 0) {
                return "uk";
            }
            return "ru";
        }
        if (arabic > 2) {
            if (text.indexOf('\u067E') >= 0 || text.indexOf('\u0686') >= 0 || text.indexOf('\u0698') >= 0
                    || text.indexOf('\u06AF') >= 0 || text.indexOf('\u06CC') >= 0 || text.indexOf('\u06A9') >= 0) {
                return "fa";
            }
            return "ar";
        }
        return null;
    }

    private boolean isSameScriptFamily(String hint, String detected) {
        if (hint.equals(detected)) return true;
        if (Set.of("ar", "fa").contains(hint) && Set.of("ar", "fa").contains(detected)) return true;
        if (Set.of("ru", "uk").contains(hint) && Set.of("ru", "uk").contains(detected)) return true;
        if (Set.of("zh-Hans", "zh-Hant").contains(hint) && Set.of("zh-Hans", "zh-Hant").contains(detected)) return true;
        return false;
    }
}
