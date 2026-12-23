package com.code.acklet.translate.service;

import com.code.acklet.translate.model.TranslateModels.*;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic post-translation QA validator checking numbers, dates, placeholders,
 * inline tags, list counts, low-confidence language detection, OCR uncertainty,
 * and untranslated media.
 */
@Component
public class QaValidator {

    private static final String DIGIT_CLASS = "[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u0AE6-\\u0AEF]";
    private static final Pattern NUMBER_PATTERN = Pattern.compile(
            "(?<![\\p{L}0-9.])" + DIGIT_CLASS + "+(?:[.,]" + DIGIT_CLASS + "+)*%?(?![\\p{L}0-9.])"
    );
    private static final Pattern DATE_PATTERN = Pattern.compile("\\b(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})\\b");
    private static final Pattern PLACEHOLDER_PATTERN = Pattern.compile("\\{\\{[^{}]+\\}\\}|\\$\\{[^{}]+\\}|\\{[0-9a-zA-Z_.:-]+\\}|%(?:\\d+\\$)?[sdfx]");
    private static final Pattern TAG_PATTERN = Pattern.compile("</?[a-zA-Z][a-zA-Z0-9-]*(?:\\s+[^<>]*)?/?>");
    private static final Pattern LIST_LINE_PATTERN = Pattern.compile("(?m)^(?:\\s*(?:[-*•]|\\d+[.)])\\s+)");

    public QaReport validate(
            ExtractedDocument doc,
            List<String> translatedSegments,
            Map<String, String> glossary
    ) {
        List<QaWarning> warnings = new ArrayList<>();
        int lowConf = 0;
        int mismatches = 0;
        int ocrUncertain = 0;
        int blockedCount = 0;
        int autoFallbackCount = 0;
        int driftCount = 0;
        int boxOverflowCount = 0;
        int untranslatedMedia = doc.getImageCount() + doc.getChartCount();

        if (doc.getLayoutFidelityNotice() != null && !doc.getLayoutFidelityNotice().isBlank()) {
            warnings.add(QaWarning.builder()
                    .warningId("qa-layout-notice")
                    .severity(QaSeverity.INFO)
                    .category(QaCategory.LAYOUT_FIDELITY_NOTICE)
                    .locationHint("Document")
                    .message(doc.getLayoutFidelityNotice())
                    .build());
        }

        if (untranslatedMedia > 0) {
            warnings.add(QaWarning.builder()
                    .warningId("qa-untranslated-media")
                    .severity(QaSeverity.WARNING)
                    .category(QaCategory.UNTRANSLATED_MEDIA)
                    .locationHint("Embedded Media")
                    .message(String.format("%d embedded image(s)/chart(s) were preserved as-is; text inside raster graphics or charts was not translated.", untranslatedMedia))
                    .build());
        }

        if (doc.getFormulaLiteralFlags() != null && !doc.getFormulaLiteralFlags().isEmpty()) {
            for (int fIdx = 0; fIdx < doc.getFormulaLiteralFlags().size(); fIdx++) {
                String flag = doc.getFormulaLiteralFlags().get(fIdx);
                warnings.add(QaWarning.builder()
                        .warningId("qa-formula-" + fIdx)
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.XLSX_FORMULA_TEXT_LITERAL)
                        .locationHint("Workbook Formula")
                        .message("Formula kept unchanged; contains quoted text literal that may need manual localization: " + truncate(flag))
                        .build());
            }
        }

        if (doc.getVectorDiagramWarnings() != null && !doc.getVectorDiagramWarnings().isEmpty()) {
            for (int vIdx = 0; vIdx < doc.getVectorDiagramWarnings().size(); vIdx++) {
                VectorDiagramWarning vw = doc.getVectorDiagramWarnings().get(vIdx);
                warnings.add(QaWarning.builder()
                        .warningId("qa-vector-" + vIdx)
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.UNTRANSLATED_VECTOR_TEXT)
                        .locationHint("Page " + vw.pageNumber() + " Diagram")
                        .message("Page " + vw.pageNumber() + ": diagram or outlined vector text labels — "
                                + (vw.message() != null ? vw.message() : "not translated (vector text)") + ".")
                        .build());
            }
        }

        if (doc.getFailedPages() != null && !doc.getFailedPages().isEmpty()) {
            for (Integer fp : doc.getFailedPages()) {
                warnings.add(QaWarning.builder()
                        .warningId("qa-failed-page-" + fp)
                        .severity(QaSeverity.CRITICAL)
                        .category(QaCategory.PAGE_PROCESSING_FAILED)
                        .locationHint("Page " + fp)
                        .message("Page " + fp + " failed during PDF processing and was kept intact so the rest of the job could finish.")
                        .build());
            }
        }

        int translatedPages = 0;
        int retriedPages = 0;
        int keptPages = 0;
        int failedPagesCount = 0;
        if (doc.getPageResults() != null && !doc.getPageResults().isEmpty()) {
            for (PageResultSummary pr : doc.getPageResults()) {
                String st = pr.getStatus() == null ? "" : pr.getStatus();
                if (st.startsWith("TRANSLATED_AFTER_RETRY")) {
                    retriedPages++;
                } else if (st.startsWith("TRANSLATED")) {
                    translatedPages++;
                } else if ("FAILED".equals(st)) {
                    failedPagesCount++;
                } else if ("ORIGINAL_KEPT".equals(st) && !"blank".equalsIgnoreCase(pr.getClassification())) {
                    keptPages++;
                    if (pr.getAttempts() != null && !pr.getAttempts().isEmpty()) {
                        warnings.add(QaWarning.builder()
                                .warningId("qa-ocr-kept-" + pr.getPageNumber())
                                .severity(QaSeverity.WARNING)
                                .category(QaCategory.OCR_UNCERTAIN)
                                .locationHint("Page " + pr.getPageNumber())
                                .message("Page " + pr.getPageNumber() + " kept in original form after "
                                        + pr.getAttempts().size() + " OCR/validation attempt(s): "
                                        + (pr.getReason() != null ? pr.getReason() : "unreadable text layer"))
                                .build());
                    }
                }
            }
        } else {
            translatedPages = Math.max(0, doc.getPageCount() - (doc.getFailedPages() != null ? doc.getFailedPages().size() : 0));
            failedPagesCount = doc.getFailedPages() != null ? doc.getFailedPages().size() : 0;
        }
        boolean partialOutput = keptPages > 0 || failedPagesCount > 0;

        List<SegmentUnit> segments = doc.getSegments();
        for (int i = 0; i < segments.size(); i++) {
            SegmentUnit seg = segments.get(i);
            String src = seg.getText() == null ? "" : seg.getText();
            String tgt = i < translatedSegments.size() && translatedSegments.get(i) != null ? translatedSegments.get(i) : "";
            String hint = seg.getLocationHint() != null ? seg.getLocationHint() : ("Segment " + (i + 1));

            // 1. Low-confidence language detection
            long letterCount = src.codePoints().filter(Character::isLetter).count();
            if (letterCount >= 12 && seg.getLanguageConfidence() < 0.65) {
                lowConf++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-lang-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.LOW_CONFIDENCE_LANGUAGE)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message(String.format("Low language detection confidence (%.0f%%) for segment.", seg.getLanguageConfidence() * 100.0))
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 2. Extraction validation / automatic fallback summary (non-blocking)
            if (seg.getValidationIssues() != null && seg.getValidationIssues().contains("AUTO_FALLBACK_USED")) {
                autoFallbackCount++;
            } else if (!seg.isValidationPassed() || seg.isBlocked()) {
                blockedCount++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-val-" + seg.getId())
                        .severity(QaSeverity.INFO)
                        .category(QaCategory.BLOCK_VALIDATION_FAILED)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message("Resolved automatically with validation fallback: "
                                + String.join(", ", seg.getValidationIssues()))
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 2b. PDF/DOCX/PPTX/XLSX bounding-box & layout checks & page failures
            if (seg.getValidationIssues().contains("PAGE_PROCESSING_FAILED")) {
                warnings.add(QaWarning.builder()
                        .warningId("qa-page-fail-" + seg.getId())
                        .severity(QaSeverity.CRITICAL)
                        .category(QaCategory.PAGE_PROCESSING_FAILED)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message("Page " + Math.max(1, seg.getPageNumber()) + " encountered a processing error and was kept intact.")
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }
            if (seg.isOverflowFlagged()
                    || seg.getValidationIssues().contains("PDF_BOX_OVERFLOW")
                    || seg.getValidationIssues().contains("PDF_BOX_OVERLAP")
                    || seg.getValidationIssues().contains("PDF_GLYPH_CLIPPED")
                    || seg.getValidationIssues().contains("RESIDUAL_SOURCE_INK")
                    || seg.getValidationIssues().contains("REDACTION_BG_MISMATCH")
                    || seg.getValidationIssues().contains("DOCX_OVERFLOW")
                    || seg.getValidationIssues().contains("PPTX_SHAPE_OVERFLOW")
                    || seg.getValidationIssues().contains("XLSX_CELL_OVERFLOW")) {
                boxOverflowCount++;
                QaCategory cat = QaCategory.PDF_BOX_OVERFLOW;
                String msg = "Translated text exceeded the bounding box even at minimum 6 pt size; placed at minimum size without clipping.";
                if (seg.getValidationIssues().contains("RESIDUAL_SOURCE_INK")) {
                    cat = QaCategory.RESIDUAL_SOURCE_INK;
                    msg = "Residual source glyph ink remained after redaction expansion inside container bounds.";
                } else if (seg.getValidationIssues().contains("REDACTION_BG_MISMATCH")) {
                    cat = QaCategory.REDACTION_BG_MISMATCH;
                    msg = "Redaction patch background diverged from container background color beyond tolerance.";
                } else if (seg.getValidationIssues().contains("PDF_GLYPH_CLIPPED")) {
                    cat = QaCategory.PDF_GLYPH_CLIPPED;
                    msg = "Translated line ascent or descent reached near container edge at minimum font size.";
                } else if (seg.getValidationIssues().contains("PDF_BOX_OVERLAP")) {
                    cat = QaCategory.PDF_BOX_OVERLAP;
                    msg = "Translated PDF text block could not be placed without overlapping an adjacent block; original text was preserved.";
                } else if (seg.getValidationIssues().contains("PPTX_SHAPE_OVERFLOW")) {
                    cat = QaCategory.PPTX_SHAPE_OVERFLOW;
                    msg = "Translated slide text exceeded the shape bounds even with autofit enabled; verify text fit.";
                } else if (seg.getValidationIssues().contains("DOCX_OVERFLOW")) {
                    cat = QaCategory.DOCX_OVERFLOW;
                    msg = "Translated DOCX table cell or text box text exceeded container capacity even after shrink-to-fit.";
                } else if (seg.getValidationIssues().contains("XLSX_CELL_OVERFLOW")) {
                    cat = QaCategory.XLSX_CELL_OVERFLOW;
                    msg = "Translated cell text exceeds column width; column widths were preserved so manual column resize may be needed.";
                }
                warnings.add(QaWarning.builder()
                        .warningId("qa-overflow-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(cat)
                        .segmentId(seg.getId())
                        .locationHint(seg.getNodeAddress() != null ? seg.getNodeAddress() : hint)
                        .message(msg)
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 2b2. Subtitle cue line length check (SRT / VTT)
            if ("subtitle_cue".equals(seg.getNodeKind()) && !tgt.isBlank()) {
                int maxLineLen = 42;
                boolean tooLong = false;
                for (String subLine : tgt.split("\\r?\\n")) {
                    if (subLine.length() > maxLineLen) {
                        tooLong = true;
                        break;
                    }
                }
                if (tooLong) {
                    warnings.add(QaWarning.builder()
                            .warningId("qa-sublen-" + seg.getId())
                            .severity(QaSeverity.WARNING)
                            .category(QaCategory.SUBTITLE_LINE_TOO_LONG)
                            .segmentId(seg.getId())
                            .locationHint(hint)
                            .message("Translated subtitle line exceeds " + maxLineLen + " characters.")
                            .sourceSnippet(truncate(src))
                            .targetSnippet(truncate(tgt))
                            .build());
                }
            }

            // 2c. OCR uncertainty
            if (seg.isOcrDerived() && seg.getOcrConfidence() < 0.75) {
                ocrUncertain++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-ocr-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.OCR_UNCERTAIN)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message(seg.getOcrConfidence() <= 0.01
                                ? "Scanned page OCR could not verify text cleanly; please review extracted output."
                                : String.format("OCR text confidence is %.0f%%; verify spelling in source scan.", seg.getOcrConfidence() * 100.0))
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 3. Date parity
            List<String> srcDates = extractMatches(DATE_PATTERN, src);
            List<String> tgtDates = extractMatches(DATE_PATTERN, tgt);
            if (!srcDates.equals(tgtDates)) {
                mismatches++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-date-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.DATE_MISMATCH)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message("Date value mismatch between source and translation: expected " + srcDates + ", found " + tgtDates + ".")
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 4. Number parity (normalize decimal comma/period)
            List<String> srcNums = normalizeNumbers(extractMatches(NUMBER_PATTERN, src));
            List<String> tgtNums = normalizeNumbers(extractMatches(NUMBER_PATTERN, tgt));
            if (!srcNums.equals(tgtNums)) {
                mismatches++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-num-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.NUMBER_MISMATCH)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message("Numeric token mismatch: source numbers " + srcNums + " differ from translated " + tgtNums + ".")
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 5. Placeholder parity
            List<String> srcPh = extractMatches(PLACEHOLDER_PATTERN, src);
            List<String> tgtPh = extractMatches(PLACEHOLDER_PATTERN, tgt);
            if (!srcPh.equals(tgtPh)) {
                mismatches++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-ph-" + seg.getId())
                        .severity(QaSeverity.CRITICAL)
                        .category(QaCategory.PLACEHOLDER_MISMATCH)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message("Placeholder mismatch: expected " + srcPh + ", found " + tgtPh + ".")
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 6. Inline HTML/XML tag parity
            List<String> srcTags = extractTagNames(src);
            List<String> tgtTags = extractTagNames(tgt);
            if (!srcTags.equals(tgtTags)) {
                mismatches++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-tag-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.TAG_MISMATCH)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message("Inline markup tag count/order changed between source and translation.")
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 7. Multi-line list item count parity
            int srcListCount = countMatches(LIST_LINE_PATTERN, src);
            int tgtListCount = countMatches(LIST_LINE_PATTERN, tgt);
            if (srcListCount > 0 && srcListCount != tgtListCount) {
                mismatches++;
                warnings.add(QaWarning.builder()
                        .warningId("qa-list-" + seg.getId())
                        .severity(QaSeverity.WARNING)
                        .category(QaCategory.LIST_COUNT_MISMATCH)
                        .segmentId(seg.getId())
                        .locationHint(hint)
                        .message(String.format("List item count mismatch: source has %d item(s), translation has %d.", srcListCount, tgtListCount))
                        .sourceSnippet(truncate(src))
                        .targetSnippet(truncate(tgt))
                        .build());
            }

            // 8. Glossary verification
            if (glossary != null && !glossary.isEmpty()) {
                for (Map.Entry<String, String> g : glossary.entrySet()) {
                    String term = g.getKey();
                    String locked = g.getValue();
                    if (term != null && !term.isBlank() && locked != null && !locked.isBlank()
                            && src.toLowerCase(Locale.ROOT).contains(term.toLowerCase(Locale.ROOT))
                            && !tgt.contains(locked)) {
                        mismatches++;
                        warnings.add(QaWarning.builder()
                                .warningId("qa-gloss-" + seg.getId() + "-" + Math.abs(term.hashCode()))
                                .severity(QaSeverity.WARNING)
                                .category(QaCategory.GLOSSARY_UNMATCHED)
                                .segmentId(seg.getId())
                                .locationHint(hint)
                                .message("Glossary term locked translation was not detected verbatim in output.")
                                .sourceSnippet(truncate(src))
                                .targetSnippet(truncate(tgt))
                                .build());
                    }
                }
            }
        }

        return QaReport.builder()
                .totalSegments(segments.size())
                .warningCount(warnings.size())
                .lowConfidenceCount(lowConf)
                .mismatchCount(mismatches)
                .ocrUncertainCount(ocrUncertain)
                .untranslatedMediaCount(untranslatedMedia)
                .blockedCount(blockedCount)
                .autoFallbackCount(autoFallbackCount)
                .sourcePagesCount(doc.getPageCount())
                .pagesSentCount(doc.getPageCount())
                .pagesWrittenCount(doc.getPageCount())
                .driftCount(driftCount)
                .boxOverflowCount(boxOverflowCount)
                .translatedPageCount(translatedPages)
                .translatedAfterRetryCount(retriedPages)
                .originalKeptCount(keptPages)
                .failedPageCount(failedPagesCount)
                .partialOutput(partialOutput)
                .layoutFidelityNotice(doc.getLayoutFidelityNotice())
                .fontMappingSummary(doc.getFontMappingSummary() != null ? doc.getFontMappingSummary() : Map.of())
                .verificationSamplePages(doc.getVerificationSamplePages())
                .warnings(warnings)
                .build();
    }

    private List<String> extractMatches(Pattern p, String text) {
        List<String> out = new ArrayList<>();
        Matcher m = p.matcher(text);
        while (m.find()) {
            out.add(m.group());
        }
        return out;
    }

    private List<String> normalizeNumbers(List<String> raw) {
        return raw.stream()
                .map(s -> normalizeArabicDigits(s).replace(",", "."))
                .toList();
    }

    private String normalizeArabicDigits(String input) {
        StringBuilder sb = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            // Eastern Arabic-Indic digits ٠-٩ and Extended Arabic-Indic ۰-۹ and Devanagari ०-९ and Gujarati ૦-૯
            if (c >= '\u0660' && c <= '\u0669') {
                sb.append((char) ('0' + (c - '\u0660')));
            } else if (c >= '\u06F0' && c <= '\u06F9') {
                sb.append((char) ('0' + (c - '\u06F0')));
            } else if (c >= '\u0966' && c <= '\u096F') {
                sb.append((char) ('0' + (c - '\u0966')));
            } else if (c >= '\u0AE6' && c <= '\u0AEF') {
                sb.append((char) ('0' + (c - '\u0AE6')));
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    private List<String> extractTagNames(String text) {
        List<String> tags = new ArrayList<>();
        Matcher m = TAG_PATTERN.matcher(text);
        while (m.find()) {
            String full = m.group();
            String cleaned = full.replaceAll("^<\\s*(/?[a-zA-Z0-9-]+).*$", "$1").toLowerCase(Locale.ROOT);
            tags.add(cleaned);
        }
        return tags;
    }

    private int countMatches(Pattern p, String text) {
        int count = 0;
        Matcher m = p.matcher(text);
        while (m.find()) count++;
        return count;
    }

    private String truncate(String s) {
        if (s == null) return "";
        String single = s.replaceAll("\\s+", " ").trim();
        return single.length() > 140 ? single.substring(0, 137) + "..." : single;
    }
}
