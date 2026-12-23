package com.code.acklet.translate;

import com.code.acklet.translate.format.IndicTextNormalizer;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.service.LanguageDetectionService;
import com.code.acklet.translate.service.QaValidator;
import com.code.acklet.translate.service.SentinelMasker;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class TranslatePipelineUnitTest {

    private final LanguageDetectionService detectionService = new LanguageDetectionService();
    private final SentinelMasker masker = new SentinelMasker();
    private final QaValidator qaValidator = new QaValidator();

    @Test
    void detectsEnglishArabicPersianHindiGujaratiAndMixedSegments() {
        assertThat(detectionService.detect("Acklet translates technical documents cleanly across formats.").languageCode())
                .isEqualTo("en");
        assertThat(detectionService.detect("مرحبا بكم في منصة الترجمة الفورية للمستندات.").languageCode())
                .isEqualTo("ar");
        assertThat(detectionService.detect("این سند ساختار اصلی خود را پس از ترجمه حفظ می‌کند.").languageCode())
                .isEqualTo("fa");
        assertThat(detectionService.detect("यह दस्तावेज़ हिंदी भाषा में अनुवाद के परीक्षण के लिए तैयार किया गया है।").languageCode())
                .isEqualTo("hi");
        assertThat(detectionService.detect("આ દસ્તાવેજ ગુજરાતી ભાષામાં અનુવાદ માટે તૈયાર કરવામાં આવ્યો છે.").languageCode())
                .isEqualTo("gu");

        List<SegmentUnit> mixed = List.of(
                SegmentUnit.builder().id("s0").index(0).text("Quarterly financial report for the engineering division.").build(),
                SegmentUnit.builder().id("s1").index(1).text("مرحبا بكم في التقرير المالي الربع سنوي للفريق الهندسي.").build(),
                SegmentUnit.builder().id("s2").index(2).text("यह दस्तावेज़ बहुभाषी अनुवाद परीक्षण के लिए तैयार किया गया है।").build()
        );
        var summary = detectionService.analyzeSegments(mixed);
        assertThat(summary.mixedLanguageDocument()).isTrue();
        assertThat(summary.breakdown().size()).isGreaterThanOrEqualTo(2);
    }

    @Test
    void glossaryLockAndCodeUrlMaskingSurviveRoundTrip() {
        String source = "Deploy Acklet Cloud using `mvn test` at https://acklet.com/docs for {userCount} users.";
        Map<String, String> glossary = Map.of("Acklet Cloud", "Acklet Nube");

        SentinelMasker.MaskedText masked = masker.mask(source, glossary);
        assertThat(masked.masked()).contains("⟦G");
        assertThat(masked.masked()).contains("⟦M");
        assertThat(masked.masked()).doesNotContain("https://acklet.com/docs");
        assertThat(masked.masked()).doesNotContain("`mvn test`");

        // Simulate translated sentence keeping sentinel tokens
        String translatedModelOutput = masked.masked().replace("Deploy", "Desplegar").replace("using", "usando");
        String restored = masker.unmask(translatedModelOutput, masked.tokenMap());

        assertThat(restored).contains("Acklet Nube");
        assertThat(restored).contains("`mvn test`");
        assertThat(restored).contains("https://acklet.com/docs");
        assertThat(restored).contains("{userCount}");
    }

    @Test
    void qaValidatorFlagsNumbersDatesPlaceholdersTagsListsOcrAndMedia() {
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(2)
                .imageCount(2)
                .layoutFidelityNotice("PDF output reflows.")
                .segments(List.of(
                        SegmentUnit.builder()
                                .id("seg-0")
                                .index(0)
                                .text("Pay $120 on 2026-12-31 for {accountId} with <b>bold</b>.")
                                .detectedLanguage("en")
                                .languageConfidence(0.42)
                                .ocrDerived(true)
                                .ocrConfidence(0.55)
                                .locationHint("Page 1 (OCR)")
                                .build(),
                        SegmentUnit.builder()
                                .id("seg-1")
                                .index(1)
                                .text("- First item\n- Second item")
                                .detectedLanguage("en")
                                .languageConfidence(0.95)
                                .locationHint("Page 2")
                                .build()
                ))
                .build();

        List<String> badTranslations = List.of(
                "Pague $99 el 2026-01-01 para otro campo sin etiquetas.",
                "- Solo un elemento"
        );

        QaReport report = qaValidator.validate(doc, badTranslations, Map.of("account", "cuenta"));
        assertThat(report.getWarningCount()).isGreaterThanOrEqualTo(7);
        assertThat(report.getLowConfidenceCount()).isEqualTo(1);
        assertThat(report.getOcrUncertainCount()).isEqualTo(1);
        assertThat(report.getUntranslatedMediaCount()).isEqualTo(2);
        assertThat(report.getMismatchCount()).isGreaterThanOrEqualTo(4);
        assertThat(report.getWarnings()).extracting(QaWarning::getCategory)
                .contains(
                        QaCategory.LAYOUT_FIDELITY_NOTICE,
                        QaCategory.UNTRANSLATED_MEDIA,
                        QaCategory.LOW_CONFIDENCE_LANGUAGE,
                        QaCategory.OCR_UNCERTAIN,
                        QaCategory.DATE_MISMATCH,
                        QaCategory.NUMBER_MISMATCH,
                        QaCategory.PLACEHOLDER_MISMATCH,
                        QaCategory.TAG_MISMATCH,
                        QaCategory.LIST_COUNT_MISMATCH
                );
    }

    @Test
    void indicNormalizerFixesVisualOrderGujaratiAndDevanagariMatras() {
        String garbledGujarati = "\u0ABF\u0AB5\u0AB7\u0AAF ... \u0ABF\u0AB5\u0AA6\u0ACD\u0AAF\u0ABE\u0AB0\u0ACD\u0AA5\u0AC0 ... \u0ABF\u0A82\u0AAC\u0AAC \u0AAE\u0ABE\u0A9F\u0AC7 \u0ABF\u0AB5\u0AB6\u0AC7\u0AB7";
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText(garbledGujarati))
                .isEqualTo("વિષય ... વિદ્યાર્થી ... બિંબ માટે વિશેષ");
    }

    @Test
    void mixedGujaratiAndEnglishPageDetectsAsGujaratiNotEnglish() {
        String mixedPage = "અલંકારના પ્રકારો વિષય : ગુજરાતી વ્યાકરણ વિદ્યાર્થી Shaikh Arshiya Fatima રોલ નંબર ૨૨ Sheth C N College";
        assertThat(detectionService.detect(mixedPage).languageCode()).isEqualTo("gu");
    }

    @Test
    void qaValidatorMatchesGujaratiNumeralsWithAsciiNumbers() {
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(1)
                .segments(List.of(
                        SegmentUnit.builder()
                                .id("seg-gu-num")
                                .index(0)
                                .text("રોલ નંબર ૨૨")
                                .detectedLanguage("gu")
                                .languageConfidence(0.99)
                                .locationHint("Page 1")
                                .build()
                ))
                .build();

        QaReport report = qaValidator.validate(doc, List.of("Roll No. 22"), Map.of());
        assertThat(report.getWarnings())
                .noneMatch(w -> w.getCategory() == QaCategory.NUMBER_MISMATCH);
    }

    @Test
    void indicNormalizerRepairsSpuriousSpacesAndSkiaCmapRephAndConjuncts() {
        String noisy = "અલ ંકાર ... આભ ૂષણો ... આકષર્શાક ... અથાર્શાલંકાર ... સજાર્શાય ... સૌંદયર્શા ... બતર્શાન ... દશાર્શાવતો ... પં\u0160\u0188તમાં ... ભ\u25CCાસતી ... દ્વિારા ... દર્શાવે";
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText(noisy))
                .isEqualTo("અલંકાર ... આભૂષણો ... આકર્ષક ... અર્થાલંકાર ... સર્જાય ... સૌંદર્ય ... બર્તન ... દર્શાવતો ... પંક્તિમાં ... ભાસતી ... દ્વારા ... દર્શાવે");
    }

    @Test
    void indicNormalizerMeasuresCorruptionRatio() {
        assertThat(IndicTextNormalizer.measureCorruptionRatio("અલંકારના પ્રકારો")).isEqualTo(0.0);
        assertThat(IndicTextNormalizer.measureCorruptionRatio("પં\u0160\u0188તમાં \uFFFD \uE001")).isGreaterThan(0.015);
    }

    @Test
    void numericSentinelMaskingSurvivesSpaceVariantsAndProtectsCodeUrls() {
        String src = "Run `mvn test` at https://acklet.com/docs for {userCount} with Acklet Cloud.";
        SentinelMasker.MaskedText masked = masker.maskNumeric(src, Map.of("Acklet Cloud", "Acklet Nube"), 8000);
        assertThat(masked.masked()).contains("[[8000]]", "[[8001]]", "[[8002]]", "[[8003]]");
        assertThat(masked.masked()).doesNotContain("mvn test", "https://acklet.com/docs", "{userCount}", "Acklet Cloud");

        String withSpaceJitter = masked.masked().replace("[[8000]]", "[[ 8000 ]]");
        String restored = masker.unmask(withSpaceJitter, masked.tokenMap());
        assertThat(restored).isEqualTo("Run `mvn test` at https://acklet.com/docs for {userCount} with Acklet Nube.");
    }

    @Test
    void goldenGujaratiProblemsNormalizeAndValidateCleanly() {
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText("અલકંાર")).isEqualTo("અલંકાર");
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText("અથાર્શાલકંાર")).isEqualTo("અર્થાલંકાર");
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText("ચદં્ર")).isEqualTo("ચંદ્ર");
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText("જેવુ,ં")).isEqualTo("જેવું,");

        var qVal = IndicTextNormalizer.validateBlock("શ?ંુ");
        assertThat(qVal.valid()).isFalse();
        assertThat(qVal.issues()).contains("SUSPICIOUS_QUESTION_MARK_IN_WORD");
    }

    @Test
    void canonicalRegistryExcludesRemovedLanguagesMapsUnderscoreFilenamesAndMatchesFixtures() throws Exception {
        Set<String> required = Set.of(
                "en", "hi", "ar", "es", "fr", "de", "pt-BR", "it", "nl", "ru", "uk",
                "pl", "tr", "fa", "id", "vi", "th", "ja", "ko", "zh-Hans", "zh-Hant", "sv", "gu"
        );
        Set<String> removed = Set.of(
                "bn", "mr", "ta", "te", "kn", "ml", "pa", "or", "as", "ne", "sd", "sa",
                "bg", "ca", "sk", "cs", "da", "no", "nb", "fi", "hu", "sw", "km", "lo",
                "my", "fil", "tl", "ms", "ro", "el", "he", "ur"
        );

        var all = com.code.acklet.translate.model.SupportedLanguages.all();
        assertThat(all).hasSize(required.size());
        Set<String> actualCodes = all.stream()
                .map(com.code.acklet.translate.model.SupportedLanguages.LanguageInfo::code)
                .collect(java.util.stream.Collectors.toSet());
        assertThat(actualCodes).isEqualTo(required);
        assertThat(actualCodes).doesNotContainAnyElementsOf(removed);

        // Popular quick chips: 6 languages
        Set<String> popularCodes = all.stream()
                .filter(com.code.acklet.translate.model.SupportedLanguages.LanguageInfo::popular)
                .map(com.code.acklet.translate.model.SupportedLanguages.LanguageInfo::code)
                .collect(java.util.stream.Collectors.toSet());
        assertThat(popularCodes).containsExactlyInAnyOrder("en", "hi", "ar", "es", "fr", "gu");

        // Every registry entry has unique ISO 639-3 + valid fields
        for (var info : all) {
            assertThat(info.iso639_3()).hasSize(3);
            assertThat(info.direction()).isIn("ltr", "rtl");
            assertThat(info.regionScope()).isIn("global", "regional");
            assertThat(info.qualityTier()).isIn("supported", "experimental", "unavailable");
        }

        // Underscore filename suffix formatting derived from canonical registry
        assertThat(com.code.acklet.translate.model.SupportedLanguages.filenameTag("hi")).isEqualTo("hin");
        assertThat(com.code.acklet.translate.model.SupportedLanguages.filenameTag("zh-Hans")).isEqualTo("zho_Hans");
        assertThat(com.code.acklet.translate.model.SupportedLanguages.filenameTag("pt-BR")).isEqualTo("por_BR");

        // Removed entries must not resolve
        for (String rem : removed) {
            assertThat(com.code.acklet.translate.model.SupportedLanguages.isSupported(rem))
                    .as("Removed code %s must not be supported", rem)
                    .isFalse();
        }

        // Aliases pt -> pt-BR, zh -> zh-Hans, zh-tw -> zh-Hant remain normalized
        assertThat(com.code.acklet.translate.model.SupportedLanguages.find("pt").map(com.code.acklet.translate.model.SupportedLanguages.LanguageInfo::code))
                .contains("pt-BR");
        assertThat(com.code.acklet.translate.model.SupportedLanguages.find("zh").map(com.code.acklet.translate.model.SupportedLanguages.LanguageInfo::code))
                .contains("zh-Hans");
        assertThat(com.code.acklet.translate.model.SupportedLanguages.find("zh-tw").map(com.code.acklet.translate.model.SupportedLanguages.LanguageInfo::code))
                .contains("zh-Hant");

        // Every supported/experimental entry must have a multilingual fixture row in manifest.json
        try (var stream = getClass().getClassLoader().getResourceAsStream("translate-fixtures/multilingual/manifest.json")) {
            assertThat(stream).isNotNull();
            var manifest = new com.fasterxml.jackson.databind.ObjectMapper().readTree(stream);
            Set<String> manifestCodes = new java.util.HashSet<>();
            for (var node : manifest) {
                if (node.has("code")) {
                    manifestCodes.add(node.get("code").asText());
                }
            }
            for (var info : all) {
                if (!"unavailable".equals(info.qualityTier())) {
                    assertThat(manifestCodes)
                            .as("Missing fixture manifest row for %s", info.code())
                            .contains(info.code());
                }
            }
        }
        // Checks Gujarati sentence-ending '?' followed by consonant is valid (not misflagged)
        assertThat(IndicTextNormalizer.validateBlock("શું થાય છે?આપણે જોઈએ.").valid()).isTrue();
        // Broken mid-syllable '?' before combining vowel mark is still flagged
        assertThat(IndicTextNormalizer.validateBlock("શ?ંુ").valid()).isFalse();
        // Conjunct pre-base i reordering: ત્િત -> ત્તિ
        assertThat(IndicTextNormalizer.normalizeExtractedPdfText("આવૃત્િત કેન્દ્િરત")).isEqualTo("આવૃત્તિ કેન્દ્રિત");

        // Script-first detection MUST never return pt-BR or non-Gujarati for Gujarati script & skips unusable placeholders/(cid:N)
        List<SegmentUnit> mixedCleanAndUnusable = List.of(
                SegmentUnit.builder().id("u1").index(0).pageNumber(1).text("[Page 1: skipped]").validationPassed(false).build(),
                SegmentUnit.builder().id("u2").index(1).pageNumber(2).text("(cid:1247)(cid:1285)").validationPassed(false).build(),
                SegmentUnit.builder().id("u3").index(2).pageNumber(3).text("Machine Translated by Google").validationPassed(true).build(),
                SegmentUnit.builder().id("c1").index(3).pageNumber(3).text("અલંકારના પ્રકારો: ગુજરાતી વ્યાકરણ અને કાવ્ય પરિચય.").validationPassed(true).build()
        );
        var sampleRes = detectionService.analyzeSampleSegments(mixedCleanAndUnusable, 0.78);
        assertThat(sampleRes.detectedScript()).isEqualTo("GUJARATI");
        assertThat(sampleRes.primaryLanguage()).isEqualTo("gu").isNotEqualTo("pt-BR");
        assertThat(sampleRes.candidateLanguages()).containsExactly("gu");
        assertThat(sampleRes.requiresUserSelection()).isFalse();
    }
}
