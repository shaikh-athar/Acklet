package com.code.acklet.translate.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.InputStream;
import java.util.*;

/**
 * Canonical language registry loaded directly from {@code translate-languages.json}.
 * Never hardcodes language entries in writers or UI.
 */
public final class SupportedLanguages {

    public enum ScriptFamily {
        LATIN,
        ARABIC,
        DEVANAGARI,
        GUJARATI,
        CYRILLIC,
        THAI,
        CJK
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record RawLanguageEntry(
            String code,
            List<String> aliases,
            @JsonProperty("display_name") String displayName,
            @JsonProperty("native_name") String nativeName,
            @JsonProperty("iso_639_3") String iso639_3,
            String script,
            String direction,
            @JsonProperty("engine_codes") Map<String, String> engineCodes,
            String font,
            @JsonProperty("region_scope") String regionScope,
            boolean popular,
            @JsonProperty("quality_tier") String qualityTier,
            @JsonProperty("accuracy_threshold") Double accuracyThreshold
    ) {}

    public record LanguageInfo(
            String code,
            String name,
            String displayName,
            String nativeName,
            String iso639_3,
            ScriptFamily script,
            String direction,
            boolean rtl,
            Map<String, String> engineCodes,
            String font,
            String regionScope,
            boolean popular,
            String qualityTier,
            double accuracyThreshold,
            boolean experimental
    ) {
        public LanguageInfo(String code, String name, String nativeName, ScriptFamily script, boolean rtl, boolean popular) {
            this(
                    code,
                    name,
                    name,
                    nativeName,
                    code.length() >= 3 ? code.substring(0, 3).toLowerCase(Locale.ROOT) : code.toLowerCase(Locale.ROOT),
                    script,
                    rtl ? "rtl" : "ltr",
                    rtl,
                    Map.of(),
                    "NotoSans-Regular.ttf",
                    "global",
                    popular,
                    "supported",
                    0.80,
                    false
            );
        }
    }

    private static final List<LanguageInfo> CATALOG;
    private static final Map<String, LanguageInfo> BY_CODE;

    static {
        List<LanguageInfo> loaded = new ArrayList<>();
        Map<String, LanguageInfo> index = new LinkedHashMap<>();
        try (InputStream is = SupportedLanguages.class.getResourceAsStream("/translate-languages.json")) {
            if (is == null) {
                throw new IllegalStateException("Missing classpath resource: /translate-languages.json");
            }
            ObjectMapper mapper = new ObjectMapper();
            List<RawLanguageEntry> rawEntries = mapper.readValue(is, new TypeReference<>() {});
            for (RawLanguageEntry raw : rawEntries) {
                ScriptFamily family = ScriptFamily.valueOf(raw.script().trim().toUpperCase(Locale.ROOT));
                String dir = raw.direction() == null ? "ltr" : raw.direction().trim().toLowerCase(Locale.ROOT);
                boolean isRtl = "rtl".equals(dir);
                String tier = raw.qualityTier() == null ? "supported" : raw.qualityTier().trim().toLowerCase(Locale.ROOT);
                boolean isExp = "experimental".equals(tier);
                double thr = raw.accuracyThreshold() != null ? raw.accuracyThreshold() : (isExp ? 0.72 : 0.80);
                LanguageInfo info = new LanguageInfo(
                        raw.code(),
                        raw.displayName(),
                        raw.displayName(),
                        raw.nativeName(),
                        raw.iso639_3(),
                        family,
                        dir,
                        isRtl,
                        raw.engineCodes() != null ? Map.copyOf(raw.engineCodes()) : Map.of(),
                        raw.font(),
                        raw.regionScope() != null ? raw.regionScope() : "global",
                        raw.popular(),
                        tier,
                        thr,
                        isExp
                );
                loaded.add(info);
                index.put(raw.code().toLowerCase(Locale.ROOT), info);
                if (raw.aliases() != null) {
                    for (String alias : raw.aliases()) {
                        if (alias != null && !alias.isBlank()) {
                            index.putIfAbsent(alias.trim().toLowerCase(Locale.ROOT).replace('_', '-'), info);
                        }
                    }
                }
            }
        } catch (Exception e) {
            throw new ExceptionInInitializerError(e);
        }
        CATALOG = Collections.unmodifiableList(loaded);
        BY_CODE = Collections.unmodifiableMap(index);
    }

    private SupportedLanguages() {}

    public static List<LanguageInfo> all() {
        return CATALOG;
    }

    public static LanguageInfo defaultLanguage() {
        return find("en").orElseGet(() -> CATALOG.get(0));
    }

    public static Optional<LanguageInfo> find(String code) {
        if (code == null || code.isBlank()) {
            return Optional.empty();
        }
        String normalized = code.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        LanguageInfo exact = BY_CODE.get(normalized);
        if (exact != null) {
            return Optional.of(exact);
        }
        if (normalized.contains("-")) {
            String primary = normalized.substring(0, normalized.indexOf('-'));
            return Optional.ofNullable(BY_CODE.get(primary));
        }
        return Optional.empty();
    }

    public static boolean isSupported(String code) {
        return find(code).isPresent();
    }

    public static boolean isRtl(String code) {
        return find(code).map(LanguageInfo::rtl).orElse(false);
    }

    /**
     * Derives the underscore filename language tag directly from the registry's
     * {@code iso_639_3} plus any region/script subtag (e.g. hin, eng, zho_Hans, por_BR).
     */
    public static String filenameTag(String code) {
        if (code == null || code.isBlank()) return "out";
        Optional<LanguageInfo> resolved = find(code);
        String canonical = resolved.map(LanguageInfo::code).orElse(code.trim());
        String iso3 = resolved.map(LanguageInfo::iso639_3).orElse(canonical.toLowerCase(Locale.ROOT));
        String norm = canonical.trim().replace('-', '_');
        int us = norm.indexOf('_');
        if (us > 0 && us < norm.length() - 1) {
            String sub = norm.substring(us + 1);
            String formattedSub = sub.length() == 2
                    ? sub.toUpperCase(Locale.ROOT)
                    : Character.toUpperCase(sub.charAt(0)) + sub.substring(1).toLowerCase(Locale.ROOT);
            return iso3 + "_" + formattedSub;
        }
        return iso3;
    }

    /**
     * Returns catalog with configured accuracy threshold overrides applied so languages below
     * threshold are surfaced as experimental in the API and UI.
     */
    public static List<LanguageInfo> withThresholds(double defaultThreshold, Map<String, Double> perLangThresholds) {
        if (perLangThresholds == null || perLangThresholds.isEmpty()) {
            return CATALOG;
        }
        List<LanguageInfo> out = new ArrayList<>(CATALOG.size());
        for (LanguageInfo info : CATALOG) {
            double threshold = perLangThresholds.getOrDefault(info.code(), info.accuracyThreshold());
            boolean exp = "experimental".equals(info.qualityTier()) || threshold < defaultThreshold;
            String tier = exp && !"unavailable".equals(info.qualityTier()) ? "experimental" : info.qualityTier();
            out.add(new LanguageInfo(
                    info.code(), info.name(), info.displayName(), info.nativeName(), info.iso639_3(),
                    info.script(), info.direction(), info.rtl(), info.engineCodes(), info.font(),
                    info.regionScope(), info.popular(), tier, threshold, exp
            ));
        }
        return out;
    }

    /**
     * Suggests the top 3 target languages from popular, supported global registry entries.
     */
    public static List<String> top3Suggestions(String detectedSourceCode) {
        String src = find(detectedSourceCode).map(LanguageInfo::code).orElse("");
        List<String> picks = new ArrayList<>(3);
        for (LanguageInfo candidate : CATALOG) {
            if (candidate.popular() && !"unavailable".equals(candidate.qualityTier())
                    && "global".equals(candidate.regionScope())
                    && !candidate.code().equals(src)) {
                picks.add(candidate.code());
                if (picks.size() == 3) break;
            }
        }
        return picks;
    }
}
