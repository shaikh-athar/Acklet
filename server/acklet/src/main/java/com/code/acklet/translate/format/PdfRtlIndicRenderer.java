package com.code.acklet.translate.format;

import com.code.acklet.translate.format.HarfBuzzPdfShaper.ShapeQuery;
import com.code.acklet.translate.format.HarfBuzzPdfShaper.ShapedGlyph;
import com.code.acklet.translate.format.HarfBuzzPdfShaper.ShapedRun;
import com.code.acklet.translate.format.PdfLayoutVerifier.LayoutVerificationResult;
import com.code.acklet.translate.format.PdfLayoutVerifier.PlacedBox;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.SupportedLanguages.ScriptFamily;
import com.code.acklet.translate.util.TranslatePerfLogger;
import com.ibm.icu.text.ArabicShaping;
import com.ibm.icu.text.ArabicShapingException;
import com.ibm.icu.text.Bidi;
import lombok.extern.slf4j.Slf4j;
import org.apache.fontbox.ttf.TrueTypeCollection;
import org.apache.fontbox.ttf.TrueTypeFont;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.util.Matrix;
import org.springframework.stereotype.Component;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Renders translated PDFs with HarfBuzz-shaped OpenType glyph placement, subsetted Noto Unicode fonts,
 * background-sampled redaction, alignment preservation, overlap prevention, and post-write verification.
 */
@Slf4j
@Component
public class PdfRtlIndicRenderer {

    private static final float MARGIN = 52f;
    private static final float BODY_FONT_SIZE = 11f;
    private static final float HEADING_FONT_SIZE = 14.5f;
    private static final float LINE_LEADING = 16.5f;
    private static final float BOX_PADDING = 2.0f;
    private static final float MIN_FIT_FONT_SIZE = 6.0f;

    public record BoxReplacementItem(
            String segmentId,
            int pageNumber,
            List<Double> bbox,
            List<Double> inkBbox,
            double fontSize,
            String originalText,
            String translatedText,
            boolean rtl,
            String align,
            String verticalAlign,
            List<Double> containerBbox,
            List<Integer> containerFillRgb,
            int sourceLineCount
    ) {
        public BoxReplacementItem(
                String segmentId,
                int pageNumber,
                List<Double> bbox,
                double fontSize,
                String originalText,
                String translatedText,
                boolean rtl,
                String align,
                String verticalAlign,
                List<Double> containerBbox,
                int sourceLineCount
        ) {
            this(segmentId, pageNumber, bbox, null, fontSize, originalText, translatedText, rtl,
                    align, verticalAlign, containerBbox, null, sourceLineCount);
        }

        public BoxReplacementItem(
                String segmentId,
                int pageNumber,
                List<Double> bbox,
                double fontSize,
                String originalText,
                String translatedText,
                boolean rtl
        ) {
            this(segmentId, pageNumber, bbox, null, fontSize, originalText, translatedText, rtl,
                    "LEFT", "TOP", null, null, 1);
        }
    }

    public record BoxRedactionResult(
            List<String> overflowSegmentIds,
            int replacedCount,
            Map<String, String> blockFailureReasons,
            int verificationSamplePages
    ) {
        public BoxRedactionResult(List<String> overflowSegmentIds, int replacedCount) {
            this(overflowSegmentIds, replacedCount, Map.of(), 0);
        }

        public BoxRedactionResult(
                List<String> overflowSegmentIds,
                int replacedCount,
                Map<String, String> blockFailureReasons
        ) {
            this(overflowSegmentIds, replacedCount, blockFailureReasons, 0);
        }
    }

    private record ScriptSegment(String text, ScriptFamily script, boolean rtl) {}

    private static final class FitPlan {
        final BoxReplacementItem item;
        float redX0;
        float redTop;
        float redX1;
        float redBottom;
        final float inkX0;
        final float inkTop;
        final float inkX1;
        final float inkBottom;
        final float drawX0;
        final float drawTop;
        final float drawX1;
        final float drawBottom;
        final float[] tailRedRect; // Optional [x0, top, x1, bot] when source tail extended outside container
        final Color tailBgColor;
        float fontSize;
        float leading;
        float ascentEm;
        float descentEm;
        List<String> lines;
        final Color bgColor;
        final Color inkColor;
        final String align;
        final String verticalAlign;
        boolean overflowAtMinSize;

        FitPlan(
                BoxReplacementItem item,
                float redX0, float redTop, float redX1, float redBottom,
                float inkX0, float inkTop, float inkX1, float inkBottom,
                float drawX0, float drawTop, float drawX1, float drawBottom,
                float[] tailRedRect, Color tailBgColor,
                float fontSize, float leading, float ascentEm, float descentEm,
                List<String> lines, Color bgColor, Color inkColor,
                String align, String verticalAlign, boolean overflowAtMinSize
        ) {
            this.item = item;
            this.redX0 = redX0;
            this.redTop = redTop;
            this.redX1 = redX1;
            this.redBottom = redBottom;
            this.inkX0 = inkX0;
            this.inkTop = inkTop;
            this.inkX1 = inkX1;
            this.inkBottom = inkBottom;
            this.drawX0 = drawX0;
            this.drawTop = drawTop;
            this.drawX1 = drawX1;
            this.drawBottom = drawBottom;
            this.tailRedRect = tailRedRect;
            this.tailBgColor = tailBgColor;
            this.fontSize = fontSize;
            this.leading = leading;
            this.ascentEm = ascentEm;
            this.descentEm = descentEm;
            this.lines = lines;
            this.bgColor = bgColor;
            this.inkColor = inkColor;
            this.align = align;
            this.verticalAlign = verticalAlign;
            this.overflowAtMinSize = overflowAtMinSize;
        }
    }

    private final HarfBuzzPdfShaper shaper = new HarfBuzzPdfShaper();
    private final PdfLayoutVerifier layoutVerifier = new PdfLayoutVerifier();
    private final Map<PDFont, Map<Integer, Boolean>> encodeCache = Collections.synchronizedMap(new IdentityHashMap<>());

    /**
     * Backward-compatible 4-arg entry point for in-place Mode B box replacement.
     */
    public BoxRedactionResult redactAndReplaceBoxes(
            Path sourcePdf,
            Path targetPdf,
            List<BoxReplacementItem> items,
            String targetLanguage
    ) throws Exception {
        return redactAndReplaceBoxes(sourcePdf, targetPdf, items, targetLanguage, Map.of(), null);
    }

    /**
     * Mode B in-place PDF writer with HarfBuzz OpenType shaping, surrounding-pixel background color sampling,
     * container/alignment preservation, overlap collision resolution, and post-write layout verification.
     */
    public BoxRedactionResult redactAndReplaceBoxes(
            Path sourcePdf,
            Path targetPdf,
            List<BoxReplacementItem> items,
            String targetLanguage,
            Map<Integer, List<List<Double>>> nonTextImageBoxes,
            String workerBaseUrl
    ) throws Exception {
        SupportedLanguages.LanguageInfo langInfo = SupportedLanguages.find(targetLanguage)
                .orElseGet(SupportedLanguages::defaultLanguage);

        Map<String, Float> maxSizeOverrides = new HashMap<>();
        Set<String> forcedSkipIds = new HashSet<>();
        Map<String, String> failureReasons = new LinkedHashMap<>();

        try (PDDocument probe = Loader.loadPDF(sourcePdf.toFile())) {
            int docPages = probe.getNumberOfPages();
            if (docPages > 40) {
                return executeBatchedLargePdfRedactionPass(
                        sourcePdf, targetPdf, items, langInfo, nonTextImageBoxes, workerBaseUrl, failureReasons
                );
            }
        }

        BoxRedactionResult lastResult = executeRedactionPass(
                sourcePdf, targetPdf, items, langInfo, nonTextImageBoxes, workerBaseUrl,
                maxSizeOverrides, forcedSkipIds, failureReasons
        );

        return lastResult;
    }

    /**
     * Memory-bounded, page-batched Mode B PDF redaction & insertion for large PDFs (> 40 pages).
     * Isolates per-page exceptions so a single corrupt/unrenderable page does not crash the job.
     */
    private BoxRedactionResult executeBatchedLargePdfRedactionPass(
            Path sourcePdf,
            Path targetPdf,
            List<BoxReplacementItem> items,
            SupportedLanguages.LanguageInfo langInfo,
            Map<Integer, List<List<Double>>> nonTextImageBoxes,
            String workerBaseUrl,
            Map<String, String> failureReasons
    ) throws Exception {
        List<String> overflowIds = new ArrayList<>();
        List<PlacedBox> placedBoxes = new ArrayList<>();
        List<PlacedBox> unredactedBoxes = new ArrayList<>();
        int replaced = 0;
        Map<String, Map<Integer, String>> toUnicodeOverridesByFont = new LinkedHashMap<>();

        try (PDDocument doc = Loader.loadPDF(sourcePdf.toFile())) {
            List<TrueTypeCollection> openCollections = new ArrayList<>();
            Map<String, PDType0Font> ttfFontCache = new LinkedHashMap<>();
            Map<PDType0Font, Set<Integer>> usedGlyphIds = new IdentityHashMap<>();
            try {
                FontBundle fonts = loadEmbeddedFonts(doc, langInfo.script(), openCollections);
                PDFRenderer srcRenderer = null;
                Map<Integer, List<BoxReplacementItem>> byPage = new LinkedHashMap<>();
                for (BoxReplacementItem item : items) {
                    if (item.bbox() == null || item.bbox().size() != 4) continue;
                    byPage.computeIfAbsent(item.pageNumber(), k -> new ArrayList<>()).add(item);
                }

                List<Map.Entry<Integer, List<BoxReplacementItem>>> pageEntries = new ArrayList<>(byPage.entrySet());
                final int batchPages = 25;
                for (int bStart = 0; bStart < pageEntries.size(); bStart += batchPages) {
                    int bEnd = Math.min(pageEntries.size(), bStart + batchPages);
                    List<Map.Entry<Integer, List<BoxReplacementItem>>> slice = pageEntries.subList(bStart, bEnd);
                    List<BoxReplacementItem> batchItems = new ArrayList<>();
                    for (var e : slice) batchItems.addAll(e.getValue());
                    Map<String, ShapedRun> wordShapeCache = preShapeWords(batchItems, langInfo, workerBaseUrl);
                    List<FitPlan> batchPlans = new ArrayList<>();
                    Map<Integer, List<FitPlan>> batchPlansByPage = new LinkedHashMap<>();

                    for (var entry : slice) {
                        int pageNum = entry.getKey();
                        int pageIdx = pageNum - 1;
                        if (pageIdx < 0 || pageIdx >= doc.getNumberOfPages()) continue;
                        List<BoxReplacementItem> pageItems = entry.getValue();
                        try {
                            PDPage page = doc.getPage(pageIdx);
                            PDRectangle mediaBox = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                            float pageHeight = mediaBox.getHeight();
                            float pageWidth = mediaBox.getWidth();
                            boolean needsRaster = pageItems.stream().anyMatch(it ->
                                    it.containerFillRgb() == null && it.containerBbox() != null && !it.containerBbox().isEmpty());
                            if (needsRaster && srcRenderer == null) {
                                srcRenderer = new PDFRenderer(doc);
                            }
                            BufferedImage pageRaster = needsRaster ? srcRenderer.renderImageWithDPI(pageIdx, 100f, ImageType.RGB) : null;
                            List<List<Double>> pageImgs = nonTextImageBoxes != null
                                    ? nonTextImageBoxes.getOrDefault(pageNum, List.of())
                                    : List.of();
                            List<PlacedBox> unredacted = new ArrayList<>();
                            List<FitPlan> pagePlans = new ArrayList<>();

                            for (BoxReplacementItem item : pageItems) {
                                String id = item.segmentId();
                                String txt = item.translatedText();
                                if (txt == null || txt.isBlank()) {
                                    unredacted.add(toUnredactedPlacedBox(item));
                                    continue;
                                }
                                FitPlan plan = computeInitialFitPlan(
                                        item, langInfo, pageItems, pageImgs, pageWidth, pageHeight,
                                        pageRaster, fonts, wordShapeCache, null
                                );
                                if (plan == null) {
                                    if (id != null) {
                                        overflowIds.add(id);
                                        failureReasons.putIfAbsent(id, "PDF_BOX_OVERFLOW");
                                    }
                                    unredacted.add(toUnredactedPlacedBox(item));
                                } else {
                                    if (plan.overflowAtMinSize && id != null && !overflowIds.contains(id)) {
                                        overflowIds.add(id);
                                        failureReasons.putIfAbsent(id, "PDF_BOX_OVERFLOW");
                                    }
                                    pagePlans.add(plan);
                                }
                            }
                            if (pageRaster != null) {
                                pageRaster.flush();
                            }
                            unredactedBoxes.addAll(unredacted);
                            List<FitPlan> resolved = resolvePageOverlaps(
                                    pagePlans, unredacted, pageItems, pageImgs, pageWidth, pageHeight,
                                    langInfo, fonts, wordShapeCache, overflowIds, failureReasons
                            );
                            batchPlansByPage.put(pageNum, resolved);
                            batchPlans.addAll(resolved);
                        } catch (Exception pageEx) {
                            // Isolate per-page failure: leave page intact and flag segments
                            for (BoxReplacementItem item : pageItems) {
                                if (item.segmentId() != null) {
                                    if (!overflowIds.contains(item.segmentId())) {
                                        overflowIds.add(item.segmentId());
                                    }
                                    failureReasons.putIfAbsent(item.segmentId(), "PAGE_PROCESSING_FAILED");
                                }
                            }
                        }
                    }

                    Map<String, ShapedRun> lineShapeCache = preShapeWinningLines(batchPlans, langInfo, workerBaseUrl);
                    for (var entry : batchPlansByPage.entrySet()) {
                        int pageNum = entry.getKey();
                        int pageIdx = pageNum - 1;
                        PDPage page = doc.getPage(pageIdx);
                        PDRectangle mediaBox = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                        float pageHeight = mediaBox.getHeight();
                        float pageWidth = mediaBox.getWidth();
                        try (PDPageContentStream cs = new PDPageContentStream(
                                doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                            for (FitPlan plan : entry.getValue()) {
                                drawRedactionPatches(cs, plan, pageWidth, pageHeight);
                            }
                            for (FitPlan plan : entry.getValue()) {
                                float innerLeft = plan.drawX0 + BOX_PADDING;
                                float innerRight = Math.max(innerLeft + 8f, plan.drawX1 - BOX_PADDING);
                                float innerTop = plan.drawTop + BOX_PADDING;
                                float innerBottom = Math.max(innerTop + 8f, plan.drawBottom - BOX_PADDING);
                                float innerW = innerRight - innerLeft;
                                float innerH = innerBottom - innerTop;
                                float[] metrics = resolveLineAscentDescent(plan.lines, langInfo, lineShapeCache, plan.ascentEm, plan.descentEm);
                                float ascEm = metrics[0];
                                float descEm = metrics[1];
                                float firstGlyphH = (ascEm - descEm) * plan.fontSize;
                                float totalTextH = plan.lines.size() <= 1
                                        ? firstGlyphH
                                        : firstGlyphH + (plan.lines.size() - 1) * plan.leading;
                                float topOffset = switch (plan.verticalAlign.toUpperCase(Locale.ROOT)) {
                                    case "MIDDLE" -> innerTop + Math.max(0f, (innerH - totalTextH) / 2f);
                                    case "BOTTOM" -> Math.max(innerTop, innerBottom - totalTextH);
                                    default -> innerTop;
                                };
                                float baselineY = pageHeight - topOffset - (ascEm * plan.fontSize);
                                float textMinX = innerRight;
                                float textMaxX = innerLeft;
                                float textMinTop = topOffset;
                                float textMaxBot = topOffset + firstGlyphH;
                                for (String line : plan.lines) {
                                    float lineW = measureLineWidth(line, langInfo, fonts, plan.fontSize, lineShapeCache);
                                    float startX = switch (plan.align.toUpperCase(Locale.ROOT)) {
                                        case "CENTER" -> innerLeft + Math.max(0f, (innerW - lineW) / 2f);
                                        case "RIGHT" -> Math.max(innerLeft, innerRight - lineW);
                                        default -> plan.item.rtl() ? Math.max(innerLeft, innerRight - lineW) : innerLeft;
                                    };
                                    textMinX = Math.min(textMinX, startX);
                                    textMaxX = Math.max(textMaxX, Math.min(innerRight, startX + lineW));
                                    float curLineBot = (pageHeight - baselineY) - (descEm * plan.fontSize);
                                    textMaxBot = Math.max(textMaxBot, curLineBot);
                                    drawShapedOrFallbackLine(
                                            doc, cs, line, langInfo, fonts, plan.fontSize,
                                            startX, baselineY, plan.inkColor,
                                            lineShapeCache, ttfFontCache, usedGlyphIds, toUnicodeOverridesByFont
                                    );
                                    baselineY -= plan.leading;
                                }
                                replaced++;
                                float placedLeft = textMinX <= textMaxX ? textMinX : innerLeft;
                                float placedRight = textMaxX > textMinX ? textMaxX : innerLeft + 4f;
                                float placedBottom = Math.max(topOffset + 6f, textMaxBot);
                                placedBoxes.add(new PlacedBox(
                                        plan.item.segmentId(),
                                        pageNum,
                                        placedLeft,
                                        textMinTop,
                                        placedRight,
                                        placedBottom,
                                        plan.fontSize,
                                        plan.item.containerBbox(),
                                        plan.bgColor,
                                        plan.item.bbox().get(0).floatValue(),
                                        plan.item.bbox().get(1).floatValue(),
                                        plan.item.bbox().get(2).floatValue(),
                                        plan.item.bbox().get(3).floatValue(),
                                        plan.redX0,
                                        plan.redTop,
                                        plan.redX1,
                                        plan.redBottom,
                                        plan.inkX0,
                                        plan.inkTop,
                                        plan.inkX1,
                                        plan.inkBottom
                                ));
                            }
                        } catch (Exception pageDrawEx) {
                            for (FitPlan plan : entry.getValue()) {
                                String id = plan.item.segmentId();
                                if (id != null) {
                                    if (!overflowIds.contains(id)) overflowIds.add(id);
                                    failureReasons.putIfAbsent(id, "PAGE_PROCESSING_FAILED");
                                }
                            }
                        }
                    }
                }

                for (Map.Entry<PDType0Font, Set<Integer>> subEntry : usedGlyphIds.entrySet()) {
                    if (!subEntry.getValue().isEmpty()) {
                        try {
                            subEntry.getKey().addGlyphsToSubset(subEntry.getValue());
                        } catch (Exception ex) {
                            log.debug("Subset registration warning: {}", ex.getMessage());
                        }
                    }
                }
                doc.save(targetPdf.toFile());
            } finally {
                for (TrueTypeCollection ttc : openCollections) {
                    try { ttc.close(); } catch (Exception ignored) {}
                }
            }
        }
        long tSave0 = System.currentTimeMillis();
        if (!toUnicodeOverridesByFont.isEmpty()) {
            patchSavedPdfToUnicodeCMaps(targetPdf, toUnicodeOverridesByFont);
        }
        TranslatePerfLogger.file("PDF_TOUNICODE_PATCH", "END", null, null, null, "pdf", "- ->" + langInfo.code(),
                "durationMs", System.currentTimeMillis() - tSave0,
                "fonts", toUnicodeOverridesByFont.size());
        long tVer0 = System.currentTimeMillis();
        LayoutVerificationResult verification = layoutVerifier.verifyPdfLayout(
                sourcePdf, targetPdf, placedBoxes, unredactedBoxes, nonTextImageBoxes
        );
        TranslatePerfLogger.file("PDF_LAYOUT_VERIFY", "END", null, null, null, "pdf", "- ->" + langInfo.code(),
                "durationMs", System.currentTimeMillis() - tVer0,
                "samplePages", verification.verificationSamplePages(),
                "passed", verification.passed());
        if (!verification.passed()) {
            for (String fid : verification.failedSegmentIds()) {
                if (!overflowIds.contains(fid)) {
                    overflowIds.add(fid);
                }
                failureReasons.put(fid, verification.failureReasons().getOrDefault(fid, "PDF_LAYOUT_VERIFICATION_FAILED"));
            }
        }
        return new BoxRedactionResult(overflowIds, replaced, failureReasons, verification.verificationSamplePages());
    }

    private BoxRedactionResult executeRedactionPass(
            Path sourcePdf,
            Path targetPdf,
            List<BoxReplacementItem> items,
            SupportedLanguages.LanguageInfo langInfo,
            Map<Integer, List<List<Double>>> nonTextImageBoxes,
            String workerBaseUrl,
            Map<String, Float> maxSizeOverrides,
            Set<String> forcedSkipIds,
            Map<String, String> failureReasons
    ) throws Exception {
        List<String> overflowIds = new ArrayList<>();
        List<PlacedBox> placedBoxes = new ArrayList<>();
        List<PlacedBox> unredactedBoxes = new ArrayList<>();
        int replaced = 0;
        int lastVerifySamplePages = 0;

        for (int attempt = 1; attempt <= 2; attempt++) {
            overflowIds.clear();
            placedBoxes.clear();
            unredactedBoxes.clear();
            replaced = 0;
            Map<String, Map<Integer, String>> toUnicodeOverridesByFont = new LinkedHashMap<>();

            try (PDDocument doc = Loader.loadPDF(sourcePdf.toFile())) {
                List<TrueTypeCollection> openCollections = new ArrayList<>();
                Map<String, PDType0Font> ttfFontCache = new LinkedHashMap<>();
                Map<PDType0Font, Set<Integer>> usedGlyphIds = new IdentityHashMap<>();
                try {
                    FontBundle fonts = loadEmbeddedFonts(doc, langInfo.script(), openCollections);
                    PDFRenderer srcRenderer = null;
                    Map<Integer, List<BoxReplacementItem>> byPage = new LinkedHashMap<>();
                    for (BoxReplacementItem item : items) {
                        if (item.bbox() == null || item.bbox().size() != 4) continue;
                        byPage.computeIfAbsent(item.pageNumber(), k -> new ArrayList<>()).add(item);
                    }

                    Map<String, ShapedRun> wordShapeCache = preShapeWords(items, langInfo, workerBaseUrl);
                    List<FitPlan> allPlans = new ArrayList<>();
                    Map<Integer, List<FitPlan>> plansByPage = new LinkedHashMap<>();

                    for (Map.Entry<Integer, List<BoxReplacementItem>> entry : byPage.entrySet()) {
                        int pageNum = entry.getKey();
                        int pageIdx = pageNum - 1;
                        if (pageIdx < 0 || pageIdx >= doc.getNumberOfPages()) continue;

                        PDPage page = doc.getPage(pageIdx);
                        PDRectangle mediaBox = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                        float pageHeight = mediaBox.getHeight();
                        float pageWidth = mediaBox.getWidth();
                        List<BoxReplacementItem> pageItems = entry.getValue();
                        boolean needsRaster = pageItems.stream().anyMatch(it -> it.containerFillRgb() == null);
                        if (needsRaster && srcRenderer == null) {
                            srcRenderer = new PDFRenderer(doc);
                        }
                        BufferedImage pageRaster = needsRaster ? srcRenderer.renderImageWithDPI(pageIdx, 100f, ImageType.RGB) : null;
                        List<List<Double>> pageImgs = nonTextImageBoxes != null
                                ? nonTextImageBoxes.getOrDefault(pageNum, List.of())
                                : List.of();

                        List<FitPlan> pagePlans = new ArrayList<>();
                        for (BoxReplacementItem item : pageItems) {
                            String id = item.segmentId();
                            String txt = item.translatedText();
                            if (txt == null || txt.isBlank()) {
                                unredactedBoxes.add(toUnredactedPlacedBox(item));
                                continue;
                            }
                            if (forcedSkipIds.contains(id)) {
                                if (id != null && !overflowIds.contains(id)) {
                                    overflowIds.add(id);
                                    failureReasons.putIfAbsent(id, "PDF_BOX_OVERFLOW");
                                }
                                unredactedBoxes.add(toUnredactedPlacedBox(item));
                                continue;
                            }

                            FitPlan plan = computeInitialFitPlan(
                                    item, langInfo, pageItems, pageImgs, pageWidth, pageHeight,
                                    pageRaster, fonts, wordShapeCache, maxSizeOverrides.get(id)
                            );
                            if (plan == null) {
                                if (id != null) {
                                    overflowIds.add(id);
                                    failureReasons.putIfAbsent(id, "PDF_BOX_OVERFLOW");
                                }
                                unredactedBoxes.add(toUnredactedPlacedBox(item));
                            } else {
                                if (plan.overflowAtMinSize && id != null && !overflowIds.contains(id)) {
                                    overflowIds.add(id);
                                    failureReasons.putIfAbsent(id, "PDF_BOX_OVERFLOW");
                                }
                                pagePlans.add(plan);
                            }
                        }

                        // Resolve pairwise overlaps & unredacted source overlaps before writing
                        List<FitPlan> resolved = resolvePageOverlaps(
                                pagePlans, unredactedBoxes, pageItems, pageImgs, pageWidth, pageHeight,
                                langInfo, fonts, wordShapeCache, overflowIds, failureReasons
                        );
                        plansByPage.put(pageNum, resolved);
                        allPlans.addAll(resolved);
                    }

                    // STEP 3: Sampled residual-ink check (120 DPI on first 5 + last 5 + 5% middle pages only)
                    Set<Integer> verifySamplePages = PdfLayoutVerifier.selectVerificationSamplePages(doc.getNumberOfPages());
                    refineRedactionsWithSampledResidualCheck(
                            sourcePdf, plansByPage, byPage, nonTextImageBoxes, verifySamplePages, overflowIds, failureReasons
                    );

                    // Batch-shape all winning wrapped lines in one IPC call for exact GSUB/GPOS positions
                    Map<String, ShapedRun> lineShapeCache = preShapeWinningLines(allPlans, langInfo, workerBaseUrl);

                    for (Map.Entry<Integer, List<FitPlan>> entry : plansByPage.entrySet()) {
                        int pageNum = entry.getKey();
                        int pageIdx = pageNum - 1;
                        PDPage page = doc.getPage(pageIdx);
                        PDRectangle mediaBox = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                        float pageHeight = mediaBox.getHeight();
                        float pageWidth = mediaBox.getWidth();

                        try (PDPageContentStream cs = new PDPageContentStream(
                                doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                            // Pass 1: Draw all redaction patches first so slight boundary expansion never erases neighbor translations
                            for (FitPlan plan : entry.getValue()) {
                                drawRedactionPatches(cs, plan, pageWidth, pageHeight);
                            }

                            // Pass 2: Draw all translated shaped text lines cleanly on top
                            for (FitPlan plan : entry.getValue()) {

                                float innerLeft = plan.drawX0 + BOX_PADDING;
                                float innerRight = Math.max(innerLeft + 8f, plan.drawX1 - BOX_PADDING);
                                float innerTop = plan.drawTop + BOX_PADDING;
                                float innerBottom = Math.max(innerTop + 8f, plan.drawBottom - BOX_PADDING);
                                float innerW = innerRight - innerLeft;
                                float innerH = innerBottom - innerTop;

                                float[] metrics = resolveLineAscentDescent(plan.lines, langInfo, lineShapeCache, plan.ascentEm, plan.descentEm);
                                float ascEm = metrics[0];
                                float descEm = metrics[1];
                                float firstGlyphH = (ascEm - descEm) * plan.fontSize;
                                float totalTextH = plan.lines.size() <= 1
                                        ? firstGlyphH
                                        : firstGlyphH + (plan.lines.size() - 1) * plan.leading;

                                float topOffset = switch (plan.verticalAlign.toUpperCase(Locale.ROOT)) {
                                    case "MIDDLE" -> innerTop + Math.max(0f, (innerH - totalTextH) / 2f);
                                    case "BOTTOM" -> Math.max(innerTop, innerBottom - totalTextH);
                                    default -> innerTop;
                                };

                                // STEP 4: Place first line so its ASCENT starts cleanly inside usableTop
                                float baselineY = pageHeight - topOffset - (ascEm * plan.fontSize);
                                float textMinX = innerRight;
                                float textMaxX = innerLeft;
                                float textMinTop = topOffset;
                                float textMaxBot = topOffset + firstGlyphH;

                                for (int lIdx = 0; lIdx < plan.lines.size(); lIdx++) {
                                    String line = plan.lines.get(lIdx);
                                    float lineW = measureLineWidth(line, langInfo, fonts, plan.fontSize, lineShapeCache);
                                    float startX = switch (plan.align.toUpperCase(Locale.ROOT)) {
                                        case "CENTER" -> innerLeft + Math.max(0f, (innerW - lineW) / 2f);
                                        case "RIGHT" -> Math.max(innerLeft, innerRight - lineW);
                                        default -> plan.item.rtl()
                                                ? Math.max(innerLeft, innerRight - lineW)
                                                : innerLeft;
                                    };
                                    textMinX = Math.min(textMinX, startX);
                                    textMaxX = Math.max(textMaxX, Math.min(innerRight, startX + lineW));
                                    float curLineBot = (pageHeight - baselineY) - (descEm * plan.fontSize);
                                    textMaxBot = Math.max(textMaxBot, curLineBot);

                                    drawShapedOrFallbackLine(
                                            doc, cs, line, langInfo, fonts, plan.fontSize,
                                            startX, baselineY, plan.inkColor,
                                            lineShapeCache, ttfFontCache, usedGlyphIds, toUnicodeOverridesByFont
                                    );
                                    baselineY -= plan.leading;
                                }

                                replaced++;
                                float placedLeft = textMinX <= textMaxX ? textMinX : innerLeft;
                                float placedRight = textMaxX > textMinX ? textMaxX : innerLeft + 4f;
                                float placedBottom = Math.max(topOffset + 6f, textMaxBot);
                                placedBoxes.add(new PlacedBox(
                                        plan.item.segmentId(),
                                        pageNum,
                                        placedLeft,
                                        textMinTop,
                                        placedRight,
                                        placedBottom,
                                        plan.fontSize,
                                        plan.item.containerBbox(),
                                        plan.bgColor,
                                        plan.item.bbox().get(0).floatValue(),
                                        plan.item.bbox().get(1).floatValue(),
                                        plan.item.bbox().get(2).floatValue(),
                                        plan.item.bbox().get(3).floatValue(),
                                        plan.redX0,
                                        plan.redTop,
                                        plan.redX1,
                                        plan.redBottom,
                                        plan.inkX0,
                                        plan.inkTop,
                                        plan.inkX1,
                                        plan.inkBottom
                                ));
                            }
                        }
                    }

                    for (Map.Entry<PDType0Font, Set<Integer>> subEntry : usedGlyphIds.entrySet()) {
                        if (!subEntry.getValue().isEmpty()) {
                            try {
                                subEntry.getKey().addGlyphsToSubset(subEntry.getValue());
                            } catch (Exception ex) {
                                log.debug("Subset registration warning: {}", ex.getMessage());
                            }
                        }
                    }
                    doc.save(targetPdf.toFile());
                } finally {
                    for (TrueTypeCollection ttc : openCollections) {
                        try { ttc.close(); } catch (Exception ignored) {}
                    }
                }
            }

            if (!toUnicodeOverridesByFont.isEmpty()) {
                patchSavedPdfToUnicodeCMaps(targetPdf, toUnicodeOverridesByFont);
            }

            LayoutVerificationResult verification = layoutVerifier.verifyPdfLayout(
                    sourcePdf, targetPdf, placedBoxes, unredactedBoxes, nonTextImageBoxes
            );
            lastVerifySamplePages = verification.verificationSamplePages();
            if (verification.passed() || attempt == 2) {
                if (!verification.passed()) {
                    for (String fid : verification.failedSegmentIds()) {
                        if (!overflowIds.contains(fid)) {
                            overflowIds.add(fid);
                        }
                        failureReasons.put(fid, verification.failureReasons().getOrDefault(fid, "PDF_LAYOUT_VERIFICATION_FAILED"));
                    }
                }
                break;
            }

            for (String fid : verification.failedSegmentIds()) {
                Float curMax = maxSizeOverrides.getOrDefault(fid, 12.0f);
                float nextMax = Math.max(MIN_FIT_FONT_SIZE, curMax - 1.5f);
                maxSizeOverrides.put(fid, nextMax);
                failureReasons.put(fid, verification.failureReasons().getOrDefault(fid, "PDF_LAYOUT_VERIFICATION_FAILED"));
            }
        }

        return new BoxRedactionResult(overflowIds, replaced, failureReasons, lastVerifySamplePages);
    }

    private PlacedBox toUnredactedPlacedBox(BoxReplacementItem item) {
        List<Double> ref = item.inkBbox() != null && item.inkBbox().size() == 4 ? item.inkBbox() : item.bbox();
        float x0 = ref.get(0).floatValue();
        float top = ref.get(1).floatValue();
        float x1 = ref.get(2).floatValue();
        float bot = ref.get(3).floatValue();
        return new PlacedBox(
                item.segmentId(), item.pageNumber(), x0, top, x1, bot,
                (float) item.fontSize(), item.containerBbox(), Color.WHITE
        );
    }

    private void drawRedactionPatches(PDPageContentStream cs, FitPlan plan, float pageWidth, float pageHeight) throws IOException {
        float rx = Math.max(0.5f, plan.redX0);
        float ry = Math.max(0.5f, pageHeight - plan.redBottom);
        float rw = Math.min(pageWidth - rx - 0.5f, plan.redX1 - plan.redX0);
        float rh = Math.min(pageHeight - ry - 0.5f, plan.redBottom - plan.redTop);
        if (rw > 0.5f && rh > 0.5f) {
            cs.setNonStrokingColor(plan.bgColor);
            cs.addRect(rx, ry, rw, rh);
            cs.fill();
        }
        if (plan.tailRedRect != null && plan.tailBgColor != null) {
            float tx0 = Math.max(0.5f, plan.tailRedRect[0]);
            float ty = Math.max(0.5f, pageHeight - plan.tailRedRect[3]);
            float tw = Math.min(pageWidth - tx0 - 0.5f, plan.tailRedRect[2] - plan.tailRedRect[0]);
            float th = Math.min(pageHeight - ty - 0.5f, plan.tailRedRect[3] - plan.tailRedRect[1]);
            if (tw > 0.5f && th > 0.5f) {
                cs.setNonStrokingColor(plan.tailBgColor);
                cs.addRect(tx0, ty, tw, th);
                cs.fill();
            }
        }
    }

    private void refineRedactionsWithSampledResidualCheck(
            Path sourcePdf,
            Map<Integer, List<FitPlan>> plansByPage,
            Map<Integer, List<BoxReplacementItem>> allItemsByPage,
            Map<Integer, List<List<Double>>> nonTextImageBoxes,
            Set<Integer> samplePages,
            List<String> overflowIds,
            Map<String, String> failureReasons
    ) {
        if (plansByPage.isEmpty()) return;
        for (int pass = 1; pass <= 3; pass++) {
            boolean anyExpanded = false;
            try (PDDocument redDoc = Loader.loadPDF(sourcePdf.toFile())) {
                for (Map.Entry<Integer, List<FitPlan>> entry : plansByPage.entrySet()) {
                    if (samplePages != null && !samplePages.contains(entry.getKey())) continue;
                    int pageIdx = entry.getKey() - 1;
                    if (pageIdx < 0 || pageIdx >= redDoc.getNumberOfPages()) continue;
                    PDPage page = redDoc.getPage(pageIdx);
                    PDRectangle mb = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                    try (PDPageContentStream cs = new PDPageContentStream(redDoc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                        for (FitPlan plan : entry.getValue()) {
                            drawRedactionPatches(cs, plan, mb.getWidth(), mb.getHeight());
                        }
                    }
                }

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                redDoc.save(baos);
                try (PDDocument verifyRed = Loader.loadPDF(baos.toByteArray())) {
                    PDFRenderer renderer = new PDFRenderer(verifyRed);
                    float dpi = PdfLayoutVerifier.VERIFY_SAMPLE_DPI;
                    float scale = dpi / 72f;
                    for (Map.Entry<Integer, List<FitPlan>> entry : plansByPage.entrySet()) {
                        int pNum = entry.getKey();
                        if (samplePages != null && !samplePages.contains(pNum)) continue;
                        int pIdx = pNum - 1;
                        if (pIdx < 0 || pIdx >= verifyRed.getNumberOfPages()) continue;
                        PDRectangle mb = verifyRed.getPage(pIdx).getCropBox() != null
                                ? verifyRed.getPage(pIdx).getCropBox()
                                : verifyRed.getPage(pIdx).getMediaBox();
                        float pageW = mb.getWidth();
                        float pageH = mb.getHeight();
                        BufferedImage redRaster = renderer.renderImageWithDPI(pIdx, dpi, ImageType.RGB);
                        List<BoxReplacementItem> pageItems = allItemsByPage.getOrDefault(pNum, List.of());
                        List<List<Double>> pageImgs = nonTextImageBoxes != null ? nonTextImageBoxes.getOrDefault(pNum, List.of()) : List.of();

                        for (FitPlan plan : entry.getValue()) {
                            boolean[] sideResidual = detectResidualSides(redRaster, plan, scale, pageW, pageH);
                            boolean grew = false;
                            if (sideResidual[0] && canExpandSide(plan, -1, 0, pageItems, pageImgs, pageW, pageH)) {
                                plan.redX0 -= 1.0f;
                                grew = true;
                            }
                            if (sideResidual[1] && canExpandSide(plan, 0, -1, pageItems, pageImgs, pageW, pageH)) {
                                plan.redTop -= 1.0f;
                                grew = true;
                            }
                            if (sideResidual[2] && canExpandSide(plan, 1, 0, pageItems, pageImgs, pageW, pageH)) {
                                plan.redX1 += 1.0f;
                                grew = true;
                            }
                            if (sideResidual[3] && canExpandSide(plan, 0, 1, pageItems, pageImgs, pageW, pageH)) {
                                plan.redBottom += 1.0f;
                                grew = true;
                            }
                            if (grew) {
                                anyExpanded = true;
                            } else if (pass == 3 && (sideResidual[0] || sideResidual[1] || sideResidual[2] || sideResidual[3])) {
                                String id = plan.item.segmentId();
                                if (id != null) {
                                    if (!overflowIds.contains(id)) overflowIds.add(id);
                                    failureReasons.putIfAbsent(id, "RESIDUAL_SOURCE_INK");
                                }
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                log.debug("Redaction residual check skipped on pass {}: {}", pass, ex.getMessage());
                break;
            }
            if (!anyExpanded) break;
        }
    }

    private boolean[] detectResidualSides(BufferedImage raster, FitPlan plan, float scale, float pageW, float pageH) {
        boolean[] sides = new boolean[4]; // left, top, right, bottom
        if (raster == null || plan.bgColor == null) return sides;
        int rw = raster.getWidth();
        int rh = raster.getHeight();
        int bgR = plan.bgColor.getRed();
        int bgG = plan.bgColor.getGreen();
        int bgB = plan.bgColor.getBlue();

        float probePad = 1.5f;
        float minX = Math.max(1f, Math.min(plan.redX0, plan.inkX0) - probePad);
        float minY = Math.max(1f, Math.min(plan.redTop, plan.inkTop) - probePad);
        float maxX = Math.min(pageW - 1f, Math.max(plan.redX1, plan.inkX1) + probePad);
        float maxY = Math.min(pageH - 1f, Math.max(plan.redBottom, plan.inkBottom) + probePad);

        if (plan.item.containerBbox() != null && plan.item.containerBbox().size() == 4) {
            minX = Math.max(minX, plan.item.containerBbox().get(0).floatValue() + 2.0f);
            minY = Math.max(minY, plan.item.containerBbox().get(1).floatValue() + 2.0f);
            maxX = Math.min(maxX, plan.item.containerBbox().get(2).floatValue() - 2.0f);
            maxY = Math.min(maxY, plan.item.containerBbox().get(3).floatValue() - 2.0f);
        }

        int px0 = Math.max(0, Math.round(minX * scale));
        int px1 = Math.min(rw - 1, Math.round(maxX * scale));
        int py0 = Math.max(0, Math.round(minY * scale));
        int py1 = Math.min(rh - 1, Math.round(maxY * scale));
        int rx0 = Math.max(0, Math.round(plan.redX0 * scale));
        int rx1 = Math.min(rw - 1, Math.round(plan.redX1 * scale));
        int ry0 = Math.max(0, Math.round(plan.redTop * scale));
        int ry1 = Math.min(rh - 1, Math.round(plan.redBottom * scale));

        int bandPx = Math.max(2, Math.round(1.5f * scale));
        // Left & Right strips just outside redX0 / redX1
        sides[0] = countInkPixels(raster, px0, py0, Math.max(px0, rx0 - 1), py1, bgR, bgG, bgB) >= 3;
        sides[2] = countInkPixels(raster, Math.min(px1, rx1 + 1), py0, px1, py1, bgR, bgG, bgB) >= 3;
        // Top & Bottom strips just outside redTop / redBottom
        sides[1] = countInkPixels(raster, rx0, Math.max(py0, ry0 - bandPx), rx1, Math.max(py0, ry0 - 1), bgR, bgG, bgB) >= 3;
        sides[3] = countInkPixels(raster, rx0, Math.min(py1, ry1 + 1), rx1, Math.min(py1, ry1 + bandPx), bgR, bgG, bgB) >= 3;
        return sides;
    }

    private int countInkPixels(BufferedImage raster, int x0, int y0, int x1, int y1, int bgR, int bgG, int bgB) {
        if (x1 < x0 || y1 < y0) return 0;
        int count = 0;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                int rgb = raster.getRGB(x, y);
                int dr = Math.abs(((rgb >> 16) & 0xFF) - bgR);
                int dg = Math.abs(((rgb >> 8) & 0xFF) - bgG);
                int db = Math.abs((rgb & 0xFF) - bgB);
                if (dr + dg + db > 105) {
                    count++;
                    if (count >= 6) return count;
                }
            }
        }
        return count;
    }

    private boolean canExpandSide(
            FitPlan plan,
            int dx,
            int dy,
            List<BoxReplacementItem> pageItems,
            List<List<Double>> pageImgs,
            float pageW,
            float pageH
    ) {
        float nx0 = dx < 0 ? plan.redX0 - 1f : plan.redX0;
        float ntop = dy < 0 ? plan.redTop - 1f : plan.redTop;
        float nx1 = dx > 0 ? plan.redX1 + 1f : plan.redX1;
        float nbot = dy > 0 ? plan.redBottom + 1f : plan.redBottom;
        if (nx0 < 1f || ntop < 1f || nx1 > pageW - 1f || nbot > pageH - 1f) return false;
        if (plan.item.containerBbox() != null && plan.item.containerBbox().size() == 4) {
            float cx0 = plan.item.containerBbox().get(0).floatValue() + 1.0f;
            float ctop = plan.item.containerBbox().get(1).floatValue() + 1.0f;
            float cx1 = plan.item.containerBbox().get(2).floatValue() - 1.0f;
            float cbot = plan.item.containerBbox().get(3).floatValue() - 1.0f;
            if (nx0 < cx0 || ntop < ctop || nx1 > cx1 || nbot > cbot) return false;
        }
        for (BoxReplacementItem other : pageItems) {
            if (other == plan.item || other.bbox() == null || other.bbox().size() != 4) continue;
            // Only strictly block expansion into neighbors that stay unredacted (blank translation);
            // redacted translated neighbors will be drawn cleanly in Pass 2 after all redactions complete.
            if (other.translatedText() != null && !other.translatedText().isBlank()) continue;
            float ox0 = other.bbox().get(0).floatValue();
            float otop = other.bbox().get(1).floatValue();
            float ox1 = other.bbox().get(2).floatValue();
            float obot = other.bbox().get(3).floatValue();
            if (Math.min(nx1, ox1) > Math.max(nx0, ox0) + 1f && Math.min(nbot, obot) > Math.max(ntop, otop) + 1f) {
                return false;
            }
        }
        float pageArea = pageW * pageH;
        for (List<Double> img : pageImgs) {
            if (img.size() != 4) continue;
            double imgArea = (img.get(2) - img.get(0)) * (img.get(3) - img.get(1));
            boolean srcWasInside = plan.inkX0 >= img.get(0) - 2 && plan.inkX1 <= img.get(2) + 2
                    && plan.inkTop >= img.get(1) - 2 && plan.inkBottom <= img.get(3) + 2;
            if (!srcWasInside && imgArea < pageArea * 0.72) {
                if (Math.min(nx1, img.get(2)) > Math.max(nx0, img.get(0)) + 1f
                        && Math.min(nbot, img.get(3)) > Math.max(ntop, img.get(1)) + 1f) {
                    return false;
                }
            }
        }
        return true;
    }

    private FitPlan computeInitialFitPlan(
            BoxReplacementItem item,
            SupportedLanguages.LanguageInfo langInfo,
            List<BoxReplacementItem> pageItems,
            List<List<Double>> pageImgs,
            float pageWidth,
            float pageHeight,
            BufferedImage pageRaster,
            FontBundle fonts,
            Map<String, ShapedRun> wordShapeCache,
            Float maxSizeOverride
    ) {
        float srcX0 = Math.max(2f, item.bbox().get(0).floatValue());
        float srcTop = Math.max(2f, item.bbox().get(1).floatValue());
        float srcX1 = Math.min(pageWidth - 2f, item.bbox().get(2).floatValue());
        float srcBottom = Math.min(pageHeight - 2f, item.bbox().get(3).floatValue());
        float sourceSize = (float) Math.max(MIN_FIT_FONT_SIZE, Math.min(48.0, item.fontSize() > 0 ? item.fontSize() : BODY_FONT_SIZE));

        float[] fontVert = resolveDefaultAscentDescent(wordShapeCache);
        float ascentEm = fontVert[0];
        float descentEm = fontVert[1];

        // Determine container background or inside-container background first (STEP 2)
        Color bgColor;
        if (item.containerFillRgb() != null && item.containerFillRgb().size() == 3) {
            bgColor = new Color(
                    Math.max(0, Math.min(255, item.containerFillRgb().get(0))),
                    Math.max(0, Math.min(255, item.containerFillRgb().get(1))),
                    Math.max(0, Math.min(255, item.containerFillRgb().get(2)))
            );
        } else if (item.containerBbox() != null && item.containerBbox().size() == 4) {
            bgColor = sampleBackgroundInsideContainer(
                    pageRaster, pageWidth, pageHeight, item.containerBbox(),
                    srcX0, srcTop, srcX1, srcBottom, pageItems, pageImgs
            );
        } else {
            bgColor = sampleSurroundingBackground(
                    pageRaster, pageWidth, pageHeight,
                    srcX0, Math.max(2f, srcTop - Math.max(8f, sourceSize * 0.65f)), srcX1, srcBottom,
                    pageItems, pageImgs
            );
        }

        // STEP 1: Prefer pre-measured 300 DPI ink_bbox stored on the block; else measure from 150 DPI raster
        float inkX0, inkTop, inkX1, inkBottom;
        if (item.inkBbox() != null && item.inkBbox().size() == 4) {
            inkX0 = Math.max(1f, item.inkBbox().get(0).floatValue());
            inkTop = Math.max(1f, item.inkBbox().get(1).floatValue());
            inkX1 = Math.min(pageWidth - 1f, item.inkBbox().get(2).floatValue());
            inkBottom = Math.min(pageHeight - 1f, item.inkBbox().get(3).floatValue());
        } else {
            float[] snapped = snapRedactionToRasterInk(
                    pageRaster, pageWidth, pageHeight,
                    srcX0, srcTop, srcX1, srcBottom, sourceSize, pageItems, bgColor
            );
            inkX0 = snapped[0];
            inkTop = snapped[1];
            inkX1 = snapped[2];
            inkBottom = snapped[3];
        }

        // STEP 2: Clip redaction to container's inner edge inset by 1pt; capture outer tail if source overflowed card
        float redX0 = inkX0;
        float redTop = inkTop;
        float redX1 = inkX1;
        float redBottom = inkBottom;
        float[] tailRedRect = null;
        Color tailBgColor = null;

        if (item.containerBbox() != null && item.containerBbox().size() == 4) {
            float cInX0 = Math.max(1f, item.containerBbox().get(0).floatValue() + 1.0f);
            float cInTop = Math.max(1f, item.containerBbox().get(1).floatValue() + 1.0f);
            float cInX1 = Math.min(pageWidth - 1f, item.containerBbox().get(2).floatValue() - 1.0f);
            float cInBot = Math.min(pageHeight - 1f, item.containerBbox().get(3).floatValue() - 1.0f);
            boolean hasRightSpilloverTail = inkX1 > item.containerBbox().get(2).floatValue() + 0.5f;
            if (hasRightSpilloverTail) {
                float cx1Raw = item.containerBbox().get(2).floatValue();
                // Wipe right up to container edge inside and outside so zero sliver of source tail remains
                cInX1 = Math.min(pageWidth - 1f, cx1Raw - 0.1f);
                tailRedRect = new float[]{cx1Raw, redTop, Math.min(pageWidth - 1f, inkX1 + 1.5f), redBottom};
                tailBgColor = sampleSurroundingBackground(
                        pageRaster, pageWidth, pageHeight,
                        cx1Raw + 1.5f, redTop, inkX1, redBottom, pageItems, pageImgs
                );
            }
            redX0 = Math.max(cInX0, redX0);
            redTop = Math.max(cInTop, redTop);
            redX1 = Math.min(cInX1, redX1);
            redBottom = Math.min(cInBot, redBottom);
        }

        // STEP 4: Usable area bounds inside container (with 2pt padding on each side) & neighbor isolation
        String align = item.align() != null ? item.align().toUpperCase(Locale.ROOT) : "LEFT";
        String verticalAlign = item.verticalAlign() != null ? item.verticalAlign().toUpperCase(Locale.ROOT) : "TOP";
        float drawX0 = Math.min(srcX0, redX0);
        float drawTop = Math.min(srcTop, redTop);
        float drawX1 = Math.max(srcX1, redX1);
        float drawBottom = Math.max(srcBottom, redBottom);

        if (item.containerBbox() != null && item.containerBbox().size() == 4) {
            float cx0 = Math.max(2f, item.containerBbox().get(0).floatValue() + 1.5f);
            float ctop = Math.max(2f, item.containerBbox().get(1).floatValue() + 1.5f);
            float cx1 = Math.min(pageWidth - 2f, item.containerBbox().get(2).floatValue() - 1.5f);
            float cbot = Math.min(pageHeight - 2f, item.containerBbox().get(3).floatValue() - 1.5f);
            drawX0 = Math.max(cx0, drawX0);
            drawX1 = "CENTER".equals(align) ? cx1 : Math.min(cx1, Math.max(drawX1, cx1));
            if ("CENTER".equals(align)) {
                drawX0 = cx0;
            }
            drawTop = Math.max(ctop, drawTop);
            drawBottom = Math.min(cbot, Math.max(drawBottom, cbot));

            // Respect strictly-below sibling inside the SAME container so row 1 doesn't overlap row 2
            for (BoxReplacementItem other : pageItems) {
                if (other == item || other.bbox() == null || other.bbox().size() != 4) continue;
                float oy0 = other.bbox().get(1).floatValue();
                float oy1 = other.bbox().get(3).floatValue();
                float ox0 = other.bbox().get(0).floatValue();
                float ox1 = other.bbox().get(2).floatValue();
                if (Math.min(drawX1, ox1) > Math.max(drawX0, ox0) + 2f && oy0 >= srcBottom - 1.5f) {
                    drawBottom = Math.min(drawBottom, oy0 - 2.0f);
                }
                if (Math.min(drawBottom, oy1) > Math.max(drawTop, oy0) + 1.0f) {
                    if (ox0 >= srcX1 - 2f) {
                        drawX1 = Math.min(drawX1, ox0 - 3f);
                    } else if (ox1 <= srcX0 + 2f) {
                        drawX0 = Math.max(drawX0, ox1 + 3f);
                    }
                }
            }
        } else {
            for (BoxReplacementItem other : pageItems) {
                if (other == item || other.bbox() == null || other.bbox().size() != 4) continue;
                float oy0 = other.bbox().get(1).floatValue();
                float oy1 = other.bbox().get(3).floatValue();
                boolean verticalOverlap = Math.min(drawBottom, oy1) > Math.max(drawTop, oy0) + 1.0f;
                if (!verticalOverlap) continue;
                float ox0 = other.bbox().get(0).floatValue();
                float ox1 = other.bbox().get(2).floatValue();
                if (ox0 >= srcX1 - 2f) {
                    drawX1 = Math.min(drawX1, ox0 - 3f);
                } else if (ox1 <= srcX0 + 2f) {
                    drawX0 = Math.max(drawX0, ox1 + 3f);
                }
            }
        }

        // Prevent horizontal draw expansion into non-container small images/icons
        float pageArea = pageWidth * pageHeight;
        for (List<Double> img : pageImgs) {
            if (img.size() != 4) continue;
            double imgArea = (img.get(2) - img.get(0)) * (img.get(3) - img.get(1));
            if (imgArea >= pageArea * 0.70) continue;
            boolean srcWasInside = srcX0 >= img.get(0) - 2 && srcX1 <= img.get(2) + 2
                    && srcTop >= img.get(1) - 2 && srcBottom <= img.get(3) + 2;
            if (srcWasInside) continue;
            if (Math.min(drawBottom, img.get(3).floatValue()) > Math.max(drawTop, img.get(1).floatValue()) + 1f) {
                float ix0 = img.get(0).floatValue();
                float ix1 = img.get(2).floatValue();
                if (ix0 >= srcX1 - 2f) drawX1 = Math.min(drawX1, ix0 - 3f);
                else if (ix1 <= srcX0 + 2f) drawX0 = Math.max(drawX0, ix1 + 3f);
            }
        }

        float boxW = Math.max(16f, drawX1 - drawX0);
        float boxH = Math.max(10f, drawBottom - drawTop);
        float innerW = Math.max(12f, boxW - (BOX_PADDING * 2f));
        float innerH = Math.max(8f, boxH - (BOX_PADDING * 2f));

        float startSize = maxSizeOverride != null ? Math.min(sourceSize, maxSizeOverride) : sourceSize;
        String logicalText = item.translatedText().trim();
        FitCandidate best = findLargestFittingSize(
                logicalText, langInfo, fonts, wordShapeCache,
                startSize, MIN_FIT_FONT_SIZE, innerW, innerH, Math.max(1, item.sourceLineCount()),
                ascentEm, descentEm
        );

        Color inkColor = sampleForegroundInk(
                pageRaster, pageWidth, pageHeight, redX0, redTop, redX1, redBottom, bgColor
        );

        return new FitPlan(
                item,
                redX0, redTop, redX1, redBottom,
                inkX0, inkTop, inkX1, inkBottom,
                drawX0, drawTop, drawX1, drawBottom,
                tailRedRect, tailBgColor,
                best.fontSize(), best.leading(), ascentEm, descentEm,
                best.lines(), bgColor, inkColor, align, verticalAlign, best.overflowAtMinSize()
        );
    }

    private float[] resolveDefaultAscentDescent(Map<String, ShapedRun> cache) {
        if (cache != null) {
            for (ShapedRun r : cache.values()) {
                if (r != null && r.ascentEm() > 0.4) {
                    return new float[]{(float) r.ascentEm(), (float) r.descentEm()};
                }
            }
        }
        return new float[]{0.92f, -0.26f};
    }

    private float[] resolveLineAscentDescent(
            List<String> lines,
            SupportedLanguages.LanguageInfo langInfo,
            Map<String, ShapedRun> cache,
            float fallbackAsc,
            float fallbackDesc
    ) {
        float maxAsc = fallbackAsc;
        float minDesc = fallbackDesc;
        if (cache != null && lines != null) {
            for (String line : lines) {
                for (ScriptSegment seg : splitIntoScriptRuns(line, langInfo)) {
                    String key = new ShapeQuery(
                            seg.text(),
                            HarfBuzzPdfShaper.toHarfBuzzScript(seg.script()),
                            seg.rtl() ? "rtl" : "ltr",
                            langInfo.code()
                    ).cacheKey();
                    ShapedRun r = cache.get(key);
                    if (r != null && r.ascentEm() > 0.4) {
                        maxAsc = Math.max(maxAsc, (float) r.ascentEm());
                        minDesc = Math.min(minDesc, (float) r.descentEm());
                    }
                }
            }
        }
        return new float[]{maxAsc, minDesc};
    }

    private record FitCandidate(float fontSize, float leading, List<String> lines, boolean overflowAtMinSize) {}

    private FitCandidate findLargestFittingSize(
            String text,
            SupportedLanguages.LanguageInfo langInfo,
            FontBundle fonts,
            Map<String, ShapedRun> wordShapeCache,
            float startSize,
            float minSize,
            float innerW,
            float innerH,
            int sourceLineCount,
            float ascentEm,
            float descentEm
    ) {
        FitCandidate multiLineFit = null;
        for (float sz = startSize; sz >= minSize - 0.01f; sz -= 0.5f) {
            float testSz = Math.max(minSize, sz);
            List<String> lines = wrapWithWordBoundaries(text, langInfo, fonts, wordShapeCache, testSz, innerW);
            float glyphHeight = (ascentEm - descentEm) * testSz;
            float leading = Math.max(testSz * 1.15f, glyphHeight * 1.04f);
            float neededH = lines.size() <= 1 ? glyphHeight : (glyphHeight + (lines.size() - 1) * leading);
            if (neededH <= innerH + 0.5f) {
                if (lines.size() <= sourceLineCount) {
                    return new FitCandidate(testSz, leading, lines, false);
                }
                if (multiLineFit == null) {
                    multiLineFit = new FitCandidate(testSz, leading, lines, false);
                }
            }
        }
        if (multiLineFit != null) {
            return multiLineFit;
        }
        // STEP 4: Does not fit even at 6pt minimum size -> keep at 6pt, clip nothing, and flag overflow!
        List<String> minLines = wrapWithWordBoundaries(text, langInfo, fonts, wordShapeCache, minSize, innerW);
        float glyphH = (ascentEm - descentEm) * minSize;
        float leading = Math.max(minSize * 1.15f, glyphH * 1.04f);
        return new FitCandidate(minSize, leading, minLines, true);
    }

    private Color sampleBackgroundInsideContainer(
            BufferedImage raster,
            float pageW,
            float pageH,
            List<Double> containerBbox,
            float srcX0,
            float srcTop,
            float srcX1,
            float srcBottom,
            List<BoxReplacementItem> pageItems,
            List<List<Double>> pageImgs
    ) {
        if (raster == null) return Color.WHITE;
        float scale = raster.getWidth() / Math.max(1f, pageW);
        float cx0 = Math.max(2f, containerBbox.get(0).floatValue() + 2f);
        float ctop = Math.max(2f, containerBbox.get(1).floatValue() + 2f);
        float cx1 = Math.min(pageW - 2f, containerBbox.get(2).floatValue() - 2f);
        float cbot = Math.min(pageH - 2f, containerBbox.get(3).floatValue() - 2f);

        List<Integer> samples = new ArrayList<>(48);
        int px0 = Math.round(cx0 * scale);
        int py0 = Math.round(ctop * scale);
        int px1 = Math.min(raster.getWidth() - 1, Math.round(cx1 * scale));
        int py1 = Math.min(raster.getHeight() - 1, Math.round(cbot * scale));
        int stepX = Math.max(2, (px1 - px0) / 14);
        int stepY = Math.max(2, (py1 - py0) / 8);

        for (int y = py0; y <= py1; y += stepY) {
            for (int x = px0; x <= px1; x += stepX) {
                addSampleIfOutsideTextAndSmallImgs(samples, raster, x, y, scale, pageW, pageH,
                        srcX0, srcTop, srcX1, srcBottom, pageItems, pageImgs);
            }
        }
        if (samples.isEmpty()) {
            return sampleSurroundingBackground(raster, pageW, pageH, srcX0, srcTop, srcX1, srcBottom, pageItems, pageImgs);
        }
        samples.sort(Comparator.comparingInt(rgb -> ((rgb >> 16) & 0xFF) + ((rgb >> 8) & 0xFF) + (rgb & 0xFF)));
        int picked = samples.get((samples.size() * 3) / 4);
        return new Color((picked >> 16) & 0xFF, (picked >> 8) & 0xFF, picked & 0xFF);
    }

    private List<FitPlan> resolvePageOverlaps(
            List<FitPlan> plans,
            List<PlacedBox> unredactedBoxes,
            List<BoxReplacementItem> pageItems,
            List<List<Double>> pageImgs,
            float pageWidth,
            float pageHeight,
            SupportedLanguages.LanguageInfo langInfo,
            FontBundle fonts,
            Map<String, ShapedRun> wordShapeCache,
            List<String> overflowIds,
            Map<String, String> failureReasons
    ) {
        List<FitPlan> mutable = new ArrayList<>(plans);
        for (int round = 0; round < 5; round++) {
            boolean changed = false;
            for (int i = 0; i < mutable.size(); i++) {
                FitPlan a = mutable.get(i);
                if (a == null) continue;
                float aBot = a.drawTop + BOX_PADDING + ((a.ascentEm - a.descentEm) * a.fontSize) + Math.max(0, a.lines.size() - 1) * a.leading;

                for (int j = i + 1; j < mutable.size(); j++) {
                    FitPlan b = mutable.get(j);
                    if (b == null) continue;
                    float bBot = b.drawTop + BOX_PADDING + ((b.ascentEm - b.descentEm) * b.fontSize) + Math.max(0, b.lines.size() - 1) * b.leading;

                    boolean hOver = Math.min(a.drawX1, b.drawX1) > Math.max(a.drawX0, b.drawX0) + 1.5f;
                    boolean vOver = Math.min(aBot, bBot) > Math.max(a.drawTop, b.drawTop) + 1.5f;
                    if (hOver && vOver) {
                        int victim = a.fontSize >= b.fontSize ? i : j;
                        FitPlan vp = mutable.get(victim);
                        float shrunk = vp.fontSize - 1.0f;
                        if (shrunk < MIN_FIT_FONT_SIZE) {
                            if (vp.item.segmentId() != null) {
                                if (!overflowIds.contains(vp.item.segmentId())) overflowIds.add(vp.item.segmentId());
                                failureReasons.put(vp.item.segmentId(), "PDF_BOX_OVERLAP");
                            }
                            vp.overflowAtMinSize = true;
                        } else {
                            FitCandidate reFit = findLargestFittingSize(
                                    vp.item.translatedText().trim(), langInfo, fonts, wordShapeCache,
                                    shrunk, MIN_FIT_FONT_SIZE,
                                    Math.max(12f, vp.drawX1 - vp.drawX0 - BOX_PADDING * 2f),
                                    Math.max(8f, vp.drawBottom - vp.drawTop - BOX_PADDING * 2f),
                                    Math.max(1, vp.item.sourceLineCount()),
                                    vp.ascentEm, vp.descentEm
                            );
                            vp.fontSize = reFit.fontSize();
                            vp.leading = reFit.leading();
                            vp.lines = reFit.lines();
                            vp.overflowAtMinSize = vp.overflowAtMinSize || reFit.overflowAtMinSize();
                            changed = true;
                        }
                    }
                }
            }
            if (!changed) break;
        }
        return mutable;
    }

    private Map<String, ShapedRun> preShapeWords(
            List<BoxReplacementItem> items,
            SupportedLanguages.LanguageInfo langInfo,
            String workerBaseUrl
    ) {
        if (!shaper.isHarfBuzzAvailable(workerBaseUrl)) {
            return Map.of();
        }
        if ((langInfo.script() == ScriptFamily.LATIN || langInfo.script() == ScriptFamily.CYRILLIC)
                && (workerBaseUrl == null || workerBaseUrl.isBlank() || items.size() > 400)) {
            return Map.of();
        }
        List<ShapeQuery> queries = new ArrayList<>();
        for (BoxReplacementItem item : items) {
            if (item.translatedText() == null || item.translatedText().isBlank()) continue;
            String[] words = item.translatedText().trim().split("\\s+");
            for (String w : words) {
                for (ScriptSegment seg : splitIntoScriptRuns(w, langInfo)) {
                    queries.add(new ShapeQuery(
                            seg.text(),
                            HarfBuzzPdfShaper.toHarfBuzzScript(seg.script()),
                            seg.rtl() ? "rtl" : "ltr",
                            langInfo.code()
                    ));
                }
            }
        }
        queries.add(new ShapeQuery(" ", HarfBuzzPdfShaper.toHarfBuzzScript(langInfo.script()), langInfo.rtl() ? "rtl" : "ltr", langInfo.code()));
        queries.add(new ShapeQuery(" ", "latn", "ltr", "en"));
        return shaper.shapeUnique(queries, workerBaseUrl);
    }

    private Map<String, ShapedRun> preShapeWinningLines(
            List<FitPlan> plans,
            SupportedLanguages.LanguageInfo langInfo,
            String workerBaseUrl
    ) {
        if (!shaper.isHarfBuzzAvailable(workerBaseUrl)) {
            return Map.of();
        }
        if ((langInfo.script() == ScriptFamily.LATIN || langInfo.script() == ScriptFamily.CYRILLIC)
                && (workerBaseUrl == null || workerBaseUrl.isBlank() || plans.size() > 400)) {
            return Map.of();
        }
        List<ShapeQuery> queries = new ArrayList<>();
        for (FitPlan p : plans) {
            for (String line : p.lines) {
                for (ScriptSegment seg : splitIntoScriptRuns(line, langInfo)) {
                    queries.add(new ShapeQuery(
                            seg.text(),
                            HarfBuzzPdfShaper.toHarfBuzzScript(seg.script()),
                            seg.rtl() ? "rtl" : "ltr",
                            langInfo.code()
                    ));
                }
            }
        }
        return shaper.shapeUnique(queries, workerBaseUrl);
    }

    private List<ScriptSegment> splitIntoScriptRuns(String text, SupportedLanguages.LanguageInfo langInfo) {
        List<ScriptSegment> segments = new ArrayList<>();
        if (text == null || text.isEmpty()) return segments;

        ScriptFamily curScript = null;
        StringBuilder buf = new StringBuilder();
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            int count = Character.charCount(cp);
            String ch = text.substring(i, i + count);
            i += count;

            ScriptFamily detected = (Character.isWhitespace(cp) || (!Character.isLetterOrDigit(cp)))
                    ? (curScript != null ? curScript : langInfo.script())
                    : HarfBuzzPdfShaper.detectCodePointScript(cp, langInfo.script());

            // Digits keep primary script so numbers shape naturally inline unless already inside a Latin span
            if (Character.isDigit(cp) && curScript != null) {
                detected = curScript;
            }
            if (curScript != null && detected != curScript && !buf.isEmpty()) {
                segments.add(new ScriptSegment(buf.toString(), curScript, curScript == ScriptFamily.ARABIC));
                buf.setLength(0);
            }
            curScript = detected;
            buf.append(ch);
        }
        if (curScript != null && !buf.isEmpty()) {
            segments.add(new ScriptSegment(buf.toString(), curScript, curScript == ScriptFamily.ARABIC));
        }
        return segments;
    }

    private float measureLineWidth(
            String text,
            SupportedLanguages.LanguageInfo langInfo,
            FontBundle fonts,
            float fontSize,
            Map<String, ShapedRun> shapeCache
    ) {
        if (text == null || text.isEmpty()) return 0f;
        float total = 0f;
        for (ScriptSegment seg : splitIntoScriptRuns(text, langInfo)) {
            if (seg.script() != ScriptFamily.CJK) {
                String key = new ShapeQuery(
                        seg.text(),
                        HarfBuzzPdfShaper.toHarfBuzzScript(seg.script()),
                        seg.rtl() ? "rtl" : "ltr",
                        langInfo.code()
                ).cacheKey();
                ShapedRun shaped = shapeCache.get(key);
                if (shaped != null && shaped.upem() > 0) {
                    total += (float) shaped.measureWidthPt(fontSize);
                    continue;
                }
            }
            total += measureWidth(seg.text(), fonts, fontSize);
        }
        return total;
    }

    private List<String> wrapWithWordBoundaries(
            String text,
            SupportedLanguages.LanguageInfo langInfo,
            FontBundle fonts,
            Map<String, ShapedRun> wordShapeCache,
            float fontSize,
            float maxWidth
    ) {
        if (text == null || text.isBlank()) return List.of("");
        List<String> lines = new ArrayList<>();
        float spaceW = Math.max(fontSize * 0.25f, measureLineWidth(" ", langInfo, fonts, fontSize, wordShapeCache));

        String[] words = text.trim().split("\\s+");
        StringBuilder cur = new StringBuilder();
        float curW = 0f;

        for (String word : words) {
            float wordW = measureLineWidth(word, langInfo, fonts, fontSize, wordShapeCache);
            float projected = cur.isEmpty() ? wordW : (curW + spaceW + wordW);
            if (projected <= maxWidth) {
                if (cur.isEmpty()) {
                    cur.append(word);
                    curW = wordW;
                } else {
                    cur.append(' ').append(word);
                    curW += spaceW + wordW;
                }
            } else {
                if (!cur.isEmpty()) {
                    lines.add(cur.toString());
                    cur.setLength(0);
                    curW = 0f;
                }
                if (wordW <= maxWidth) {
                    cur.append(word);
                    curW = wordW;
                } else if (word.length() > 8 && wordW > maxWidth * 1.1f) {
                    // Break ultra-long unspaced tokens/URLs cleanly at codepoint boundaries
                    StringBuilder chunk = new StringBuilder();
                    float chunkW = 0f;
                    for (int i = 0; i < word.length(); ) {
                        int cp = word.codePointAt(i);
                        int cc = Character.charCount(cp);
                        String ch = word.substring(i, i + cc);
                        i += cc;
                        float cw = measureWidth(ch, fonts, fontSize);
                        if (chunkW + cw > maxWidth && !chunk.isEmpty()) {
                            lines.add(chunk.toString());
                            chunk.setLength(0);
                            chunkW = 0f;
                        }
                        chunk.append(ch);
                        chunkW += cw;
                    }
                    if (!chunk.isEmpty()) {
                        cur.append(chunk);
                        curW = chunkW;
                    }
                } else {
                    cur.append(word);
                    curW = wordW;
                }
            }
        }
        if (!cur.isEmpty()) {
            lines.add(cur.toString());
        }
        return lines;
    }

    private void drawShapedOrFallbackLine(
            PDDocument doc,
            PDPageContentStream cs,
            String logicalLine,
            SupportedLanguages.LanguageInfo langInfo,
            FontBundle fonts,
            float fontSize,
            float startX,
            float baselineY,
            Color inkColor,
            Map<String, ShapedRun> lineShapeCache,
            Map<String, PDType0Font> ttfFontCache,
            Map<PDType0Font, Set<Integer>> usedGlyphIds,
            Map<String, Map<Integer, String>> toUnicodeOverridesByFont
    ) throws IOException {
        if (logicalLine == null || logicalLine.isEmpty()) return;

        // Emit PDF /Span ActualText wrapper so search/copy/extract returns exact Unicode text
        byte[] utf16 = ("\uFEFF" + logicalLine).getBytes(StandardCharsets.UTF_16BE);
        StringBuilder hexActual = new StringBuilder(utf16.length * 2);
        for (byte b : utf16) {
            hexActual.append(String.format("%02X", b));
        }
        cs.appendRawCommands("/Span << /ActualText <" + hexActual + "> >> BDC\n");

        List<ScriptSegment> scriptRuns = splitIntoScriptRuns(logicalLine, langInfo);
        if (langInfo.rtl() && scriptRuns.size() > 1) {
            Collections.reverse(scriptRuns);
        }

        cs.beginText();
        cs.setNonStrokingColor(inkColor);

        float penX = startX;
        for (ScriptSegment seg : scriptRuns) {
            ShapedRun shaped = null;
            if (seg.script() != ScriptFamily.CJK) {
                String key = new ShapeQuery(
                        seg.text(),
                        HarfBuzzPdfShaper.toHarfBuzzScript(seg.script()),
                        seg.rtl() ? "rtl" : "ltr",
                        langInfo.code()
                ).cacheKey();
                shaped = lineShapeCache.get(key);
            }

            if (shaped != null && !shaped.glyphs().isEmpty() && !shaped.fontPath().isBlank()) {
                PDType0Font hbFont = getOrLoadTtfFont(doc, shaped.fontPath(), ttfFontCache);
                if (hbFont != null) {
                    cs.setFont(hbFont, fontSize);
                    float scale = fontSize / Math.max(1, shaped.upem());
                    Set<Integer> gidSet = usedGlyphIds.computeIfAbsent(hbFont, k -> new HashSet<>());
                    String fontKey = hbFont.getName() != null ? hbFont.getName() : "NotoSansDevanagari";
                    Map<Integer, String> glyphUniMap = toUnicodeOverridesByFont
                            .computeIfAbsent(fontKey, k -> new LinkedHashMap<>());
                    recordClusterToUnicode(seg.text(), shaped.glyphs(), hbFont, glyphUniMap);
                    // Batch consecutive glyphs with zero baseline/x-offset adjustment into a single TJ/Tj run
                    // while preserving exact HarfBuzz positioning whenever dx != 0 or dy != 0.
                    StringBuilder tjRun = new StringBuilder();
                    float runStartX = penX;
                    boolean runOpen = false;
                    float expectedPenX = penX;
                    for (ShapedGlyph g : shaped.glyphs()) {
                        byte[] encoded = hbFont.encodeGlyphId(g.gid());
                        gidSet.add(g.gid());
                        boolean exactZeroOffset = Math.abs(g.dx()) < 0.01f && Math.abs(g.dy()) < 0.01f;
                        boolean contiguousX = Math.abs(penX - expectedPenX) < 0.05f;
                        if (exactZeroOffset && runOpen && contiguousX) {
                            tjRun.append(bytesToHex(encoded));
                        } else {
                            if (runOpen && tjRun.length() > 0) {
                                cs.setTextMatrix(Matrix.getTranslateInstance(runStartX, baselineY));
                                cs.appendRawCommands("<" + tjRun + "> Tj\n");
                                tjRun.setLength(0);
                                runOpen = false;
                            }
                            if (exactZeroOffset) {
                                runStartX = penX;
                                tjRun.append(bytesToHex(encoded));
                                runOpen = true;
                            } else {
                                float gx = penX + (g.dx() * scale);
                                float gy = baselineY + (g.dy() * scale);
                                cs.setTextMatrix(Matrix.getTranslateInstance(gx, gy));
                                cs.appendRawCommands("<" + bytesToHex(encoded) + "> Tj\n");
                            }
                        }
                        float adv = g.ax() * scale;
                        penX += adv;
                        if (exactZeroOffset) {
                            expectedPenX = penX;
                        }
                    }
                    if (runOpen && tjRun.length() > 0) {
                        cs.setTextMatrix(Matrix.getTranslateInstance(runStartX, baselineY));
                        cs.appendRawCommands("<" + tjRun + "> Tj\n");
                    }
                    continue;
                }
            }

            // Fallback path (CJK or when HarfBuzz TTF isn't available)
            String visual = seg.rtl() ? shapeAndReorderRtl(seg.text()) : seg.text();
            for (FontRun run : splitByEncodableFont(visual, fonts)) {
                cs.setTextMatrix(Matrix.getTranslateInstance(penX, baselineY));
                cs.setFont(run.font(), fontSize);
                String safe = sanitizeUnsupportedChars(run.font(), run.text());
                try {
                    cs.showText(safe);
                } catch (IllegalArgumentException ignored) {}
                penX += measureWidth(safe, fonts, fontSize);
            }
        }

        cs.endText();
        cs.appendRawCommands("EMC\n");
    }

    private PDType0Font getOrLoadTtfFont(PDDocument doc, String fontPath, Map<String, PDType0Font> cache) {
        if (cache.containsKey(fontPath)) {
            return cache.get(fontPath);
        }
        try {
            Path p = Path.of(fontPath);
            if (!Files.isRegularFile(p)) return null;
            try (InputStream is = Files.newInputStream(p)) {
                PDType0Font font = PDType0Font.load(doc, is, true);
                cache.put(fontPath, font);
                return font;
            }
        } catch (Exception ex) {
            log.debug("Unable to load HarfBuzz TTF {}: {}", fontPath, ex.getMessage());
            cache.put(fontPath, null);
            return null;
        }
    }

    private void recordClusterToUnicode(
            String text,
            List<ShapedGlyph> glyphs,
            PDType0Font font,
            Map<Integer, String> glyphUniMap
    ) {
        if (text == null || text.isEmpty() || glyphs == null || glyphs.isEmpty()) return;
        byte[] utf8 = text.getBytes(StandardCharsets.UTF_8);
        // HarfBuzz clusters may be byte or char indices depending on API; compute sorted distinct cluster offsets cleanly
        TreeSet<Integer> starts = new TreeSet<>();
        for (ShapedGlyph g : glyphs) {
            if (g.cluster() >= 0 && g.cluster() < text.length()) {
                starts.add(g.cluster());
            }
        }
        Map<Integer, List<ShapedGlyph>> byCluster = new LinkedHashMap<>();
        for (ShapedGlyph g : glyphs) {
            byCluster.computeIfAbsent(g.cluster(), k -> new ArrayList<>()).add(g);
        }
        for (Map.Entry<Integer, List<ShapedGlyph>> entry : byCluster.entrySet()) {
            int cStart = entry.getKey();
            Integer next = starts.higher(cStart);
            int cEnd = next != null ? next : text.length();
            if (cStart < 0 || cStart >= cEnd || cEnd > text.length()) continue;
            String slice = text.substring(cStart, cEnd);
            List<ShapedGlyph> cg = entry.getValue();
            if (cg.size() == 1) {
                int gid = cg.get(0).gid();
                // Single conjunct/ligature glyph representing a multi-char cluster -> map GID directly to cluster string
                if (gid > 0 && font.toUnicode(gid) == null && slice.length() <= 6) {
                    glyphUniMap.putIfAbsent(gid, slice);
                }
            } else {
                for (ShapedGlyph g : cg) {
                    if (g.gid() > 0 && font.toUnicode(g.gid()) == null) {
                        // Prefer known marks (reph, nukta, halant, vowel signs) cleanly when multiple glyphs share one cluster
                        if (g.name() != null && g.name().contains("reph")) {
                            glyphUniMap.putIfAbsent(g.gid(), "\u0930\u094D");
                        }
                    }
                }
            }
        }
        // Keep utf8 array check silent if unused
        if (utf8.length == 0) glyphUniMap.clear();
    }

    private void patchSavedPdfToUnicodeCMaps(
            Path pdfPath,
            Map<String, Map<Integer, String>> overridesByBaseFont
    ) throws IOException {
        boolean anyOverride = overridesByBaseFont.values().stream().anyMatch(m -> !m.isEmpty());
        if (!anyOverride) return;

        try (PDDocument savedDoc = Loader.loadPDF(pdfPath.toFile())) {
            boolean modified = false;
            Set<COSStream> patchedStreams = Collections.newSetFromMap(new IdentityHashMap<>());
            for (PDPage page : savedDoc.getPages()) {
                var resources = page.getResources();
                if (resources == null) continue;
                for (COSName fname : resources.getFontNames()) {
                    PDFont font = resources.getFont(fname);
                    if (!(font instanceof PDType0Font t0)) continue;
                    String base = t0.getBaseFont();
                    Map<Integer, String> extras = findMatchingOverrides(base, overridesByBaseFont);
                    if (extras == null || extras.isEmpty()) continue;
                    COSStream existing = t0.getCOSObject().getCOSStream(COSName.TO_UNICODE);
                    if (existing == null || !patchedStreams.add(existing)) continue;
                    String cmapText;
                    try (InputStream is = existing.createInputStream()) {
                        cmapText = new String(is.readAllBytes(), StandardCharsets.ISO_8859_1);
                    }
                    StringBuilder bfEntries = new StringBuilder();
                    int added = 0;
                    for (Map.Entry<Integer, String> e : extras.entrySet()) {
                        String hexCid = String.format("<%04X>", e.getKey());
                        if (cmapText.contains(hexCid + " <")) continue;
                        byte[] u16 = e.getValue().getBytes(StandardCharsets.UTF_16BE);
                        bfEntries.append(hexCid).append(" <").append(bytesToHex(u16)).append(">\n");
                        added++;
                    }
                    if (added > 0) {
                        String insertion = added + " beginbfchar\n" + bfEntries + "endbfchar\n";
                        int endIdx = cmapText.lastIndexOf("endcmap");
                        String updated = endIdx >= 0
                                ? cmapText.substring(0, endIdx) + insertion + cmapText.substring(endIdx)
                                : cmapText + "\n" + insertion;
                        try (var out = existing.createOutputStream(COSName.FLATE_DECODE)) {
                            out.write(updated.getBytes(StandardCharsets.ISO_8859_1));
                        }
                        modified = true;
                    }
                }
            }
            if (modified) {
                Path tmp = Files.createTempFile(pdfPath.getParent(), "tounicode-", ".pdf");
                try {
                    savedDoc.save(tmp.toFile());
                    Files.move(tmp, pdfPath, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                } finally {
                    Files.deleteIfExists(tmp);
                }
            }
        }
    }

    private Map<Integer, String> findMatchingOverrides(String baseFont, Map<String, Map<Integer, String>> map) {
        if (baseFont == null) return null;
        for (Map.Entry<String, Map<Integer, String>> e : map.entrySet()) {
            String key = e.getKey();
            if (key == null) continue;
            if (baseFont.equals(key) || baseFont.endsWith("+" + key) || key.endsWith("+" + baseFont) || baseFont.contains(key)) {
                return e.getValue();
            }
        }
        return null;
    }

    private float[] snapRedactionToRasterInk(
            BufferedImage raster,
            float pageW,
            float pageH,
            float srcX0,
            float srcTop,
            float srcX1,
            float srcBottom,
            float srcFontSize,
            List<BoxReplacementItem> pageItems,
            Color bg
    ) {
        if (raster == null) {
            return new float[]{srcX0, srcTop, srcX1, srcBottom};
        }
        float scale = raster.getWidth() / Math.max(1f, pageW);
        int rw = raster.getWidth();
        int rh = raster.getHeight();

        // Clamp upper search limit below any strictly-above horizontally overlapping neighbor
        float upperLimitPt = Math.max(2f, srcTop - Math.max(10f, srcFontSize * 0.90f));
        float lowerLimitPt = Math.min(pageH - 2f, srcBottom + Math.max(5f, srcFontSize * 0.30f));
        for (BoxReplacementItem other : pageItems) {
            if (other.bbox() == null || other.bbox().size() != 4) continue;
            double ox0 = other.bbox().get(0);
            double otop = other.bbox().get(1);
            double ox1 = other.bbox().get(2);
            double obot = other.bbox().get(3);
            boolean hOverlap = Math.min(srcX1, (float) ox1) > Math.max(srcX0, (float) ox0) + 2f;
            if (!hOverlap) continue;
            if (obot <= srcTop + 1.5f) {
                float mid = ((float) obot + srcTop) * 0.5f;
                upperLimitPt = Math.max(upperLimitPt, Math.min(srcTop, mid + 1.0f));
            }
            if (otop >= srcBottom - 1.5f) {
                float mid = (srcBottom + (float) otop) * 0.5f;
                lowerLimitPt = Math.min(lowerLimitPt, Math.max(srcBottom, mid - 1.0f));
            }
        }

        int px0 = Math.max(0, Math.round((srcX0 - 3f) * scale));
        int px1 = Math.min(rw - 1, Math.round((srcX1 + 3f) * scale));
        int yStart = Math.max(0, Math.round(upperLimitPt * scale));
        int yEnd = Math.min(rh - 1, Math.round(lowerLimitPt * scale));
        int seedY = Math.min(yEnd, Math.max(yStart, Math.round((srcTop + Math.min(srcFontSize * 0.35f, (srcBottom - srcTop) * 0.5f)) * scale)));

        // Expand upward & downward from seedY while foreground ink strokes continue cleanly
        int blankStopPx = Math.max(8, Math.round(4.5f * scale));
        int gap = 0;
        int inkTopPx = Math.round(srcTop * scale);
        boolean seenInkUp = false;
        for (int y = seedY; y >= yStart; y--) {
            if (rowHasInk(raster, px0, px1, y, bg)) {
                inkTopPx = Math.min(inkTopPx, y);
                gap = 0;
                seenInkUp = true;
            } else if (seenInkUp) {
                gap++;
                if (gap > blankStopPx) break;
            }
        }

        int inkBotPx = Math.round(srcBottom * scale);
        gap = 0;
        boolean seenInkDown = false;
        for (int y = Math.min(seedY, Math.round(srcBottom * scale)); y <= yEnd; y++) {
            if (rowHasInk(raster, px0, px1, y, bg)) {
                inkBotPx = Math.max(inkBotPx, y);
                gap = 0;
                seenInkDown = true;
            } else if (seenInkDown) {
                gap++;
                if (gap > blankStopPx) break;
            }
        }

        float newTop = Math.max(upperLimitPt, Math.min(srcTop, (inkTopPx / scale) - 2.0f));
        float newBot = Math.min(lowerLimitPt, Math.max(srcBottom, (inkBotPx / scale) + 1.5f));
        return new float[]{srcX0, newTop, srcX1, Math.max(newTop + 8f, newBot)};
    }

    private boolean rowHasInk(BufferedImage raster, int px0, int px1, int y, Color bg) {
        int step = Math.max(1, (px1 - px0) / 80);
        int bgR = bg.getRed();
        int bgG = bg.getGreen();
        int bgB = bg.getBlue();
        for (int x = px0; x <= px1; x += step) {
            int rgb = raster.getRGB(x, y);
            int dist = Math.abs(((rgb >> 16) & 0xFF) - bgR)
                    + Math.abs(((rgb >> 8) & 0xFF) - bgG)
                    + Math.abs((rgb & 0xFF) - bgB);
            if (dist > 30) {
                return true;
            }
        }
        return false;
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02X", b));
        }
        return sb.toString();
    }

    private Color sampleSurroundingBackground(
            BufferedImage raster,
            float pageW,
            float pageH,
            float x0,
            float top,
            float x1,
            float bottom,
            List<BoxReplacementItem> pageItems,
            List<List<Double>> pageImgs
    ) {
        if (raster == null) return Color.WHITE;
        float scale = raster.getWidth() / Math.max(1f, pageW);
        int rw = raster.getWidth();
        int rh = raster.getHeight();
        int px0 = Math.max(0, Math.round(x0 * scale));
        int py0 = Math.max(0, Math.round(top * scale));
        int px1 = Math.min(rw - 1, Math.round(x1 * scale));
        int py1 = Math.min(rh - 1, Math.round(bottom * scale));

        List<Integer> samples = new ArrayList<>(64);
        int pad = 4;
        for (int offset = 2; offset <= pad; offset++) {
            // Top & bottom border strips just outside glyph box
            for (int x = Math.max(0, px0 - 2); x <= Math.min(rw - 1, px1 + 2); x += Math.max(2, (px1 - px0) / 14)) {
                addSampleIfOutsideTextAndSmallImgs(samples, raster, x, py0 - offset, scale, pageW, pageH, x0, top, x1, bottom, pageItems, pageImgs);
                addSampleIfOutsideTextAndSmallImgs(samples, raster, x, py1 + offset, scale, pageW, pageH, x0, top, x1, bottom, pageItems, pageImgs);
            }
            // Left & right strips
            for (int y = Math.max(0, py0); y <= Math.min(rh - 1, py1); y += Math.max(2, (py1 - py0) / 6)) {
                addSampleIfOutsideTextAndSmallImgs(samples, raster, px0 - offset, y, scale, pageW, pageH, x0, top, x1, bottom, pageItems, pageImgs);
                addSampleIfOutsideTextAndSmallImgs(samples, raster, px1 + offset, y, scale, pageW, pageH, x0, top, x1, bottom, pageItems, pageImgs);
            }
        }
        if (samples.isEmpty()) {
            return Color.WHITE;
        }
        samples.sort(Comparator.comparingInt(rgb -> ((rgb >> 16) & 0xFF) + ((rgb >> 8) & 0xFF) + (rgb & 0xFF)));
        // Use median background sample so stroke pixels don't skew fill color
        int picked = samples.get(samples.size() / 2);
        return new Color((picked >> 16) & 0xFF, (picked >> 8) & 0xFF, picked & 0xFF);
    }

    private void addSampleIfOutsideTextAndSmallImgs(
            List<Integer> samples,
            BufferedImage raster,
            int px,
            int py,
            float scale,
            float pageW,
            float pageH,
            float selfX0,
            float selfTop,
            float selfX1,
            float selfBot,
            List<BoxReplacementItem> pageItems,
            List<List<Double>> pageImgs
    ) {
        if (px < 0 || py < 0 || px >= raster.getWidth() || py >= raster.getHeight()) return;
        float ptX = px / Math.max(0.1f, scale);
        float ptY = py / Math.max(0.1f, scale);
        for (BoxReplacementItem other : pageItems) {
            if (other.bbox() == null || other.bbox().size() != 4) continue;
            if (ptX >= other.bbox().get(0) - 1 && ptX <= other.bbox().get(2) + 1
                    && ptY >= other.bbox().get(1) - 1 && ptY <= other.bbox().get(3) + 1) {
                return;
            }
        }
        float pageArea = pageW * pageH;
        for (List<Double> img : pageImgs) {
            if (img.size() != 4) continue;
            double area = (img.get(2) - img.get(0)) * (img.get(3) - img.get(1));
            if (area < pageArea * 0.72
                    && ptX >= img.get(0) && ptX <= img.get(2)
                    && ptY >= img.get(1) && ptY <= img.get(3)) {
                return;
            }
        }
        samples.add(raster.getRGB(px, py));
    }

    private Color sampleForegroundInk(
            BufferedImage raster,
            float pageW,
            float pageH,
            float x0,
            float top,
            float x1,
            float bottom,
            Color bg
    ) {
        if (raster == null) return new Color(15, 23, 42);
        float scale = raster.getWidth() / Math.max(1f, pageW);
        int rw = raster.getWidth();
        int rh = raster.getHeight();
        int px0 = Math.max(0, Math.round(x0 * scale));
        int py0 = Math.max(0, Math.round(top * scale));
        int px1 = Math.min(rw - 1, Math.round(x1 * scale));
        int py1 = Math.min(rh - 1, Math.round(bottom * scale));

        int bgLuma = (bg.getRed() * 299 + bg.getGreen() * 587 + bg.getBlue() * 114) / 1000;
        List<int[]> contrasting = new ArrayList<>();
        int stepX = Math.max(1, (px1 - px0) / 28);
        int stepY = Math.max(1, (py1 - py0) / 12);
        for (int y = py0; y <= py1; y += stepY) {
            for (int x = px0; x <= px1; x += stepX) {
                int rgb = raster.getRGB(x, y);
                int r = (rgb >> 16) & 0xFF;
                int g = (rgb >> 8) & 0xFF;
                int b = rgb & 0xFF;
                int dist = Math.abs(r - bg.getRed()) + Math.abs(g - bg.getGreen()) + Math.abs(b - bg.getBlue());
                if (dist > 60) {
                    int luma = (r * 299 + g * 587 + b * 114) / 1000;
                    contrasting.add(new int[]{r, g, b, luma});
                }
            }
        }
        if (contrasting.size() < 3) {
            return bgLuma < 128 ? new Color(248, 250, 252) : new Color(15, 23, 42);
        }
        contrasting.sort(Comparator.comparingInt(a -> a[3]));
        int[] chosen = bgLuma >= 128
                ? contrasting.get(Math.min(contrasting.size() - 1, contrasting.size() / 6))
                : contrasting.get(Math.max(0, (contrasting.size() * 5) / 6));
        return new Color(chosen[0], chosen[1], chosen[2]);
    }

    // ---------- Standalone / Mode A regenerated PDF renderer (kept compatible) ----------

    public record RenderedSegment(String text, boolean heading, boolean bilingualSource, boolean rtl) {}

    public void render(
            Path targetPdf,
            List<RenderedSegment> segments,
            String targetLanguage,
            String title
    ) throws Exception {
        SupportedLanguages.LanguageInfo langInfo = SupportedLanguages.find(targetLanguage)
                .orElseGet(SupportedLanguages::defaultLanguage);

        try (PDDocument doc = new PDDocument()) {
            if (title != null && !title.isBlank()) {
                doc.getDocumentInformation().setTitle(title);
            }

            List<TrueTypeCollection> openCollections = new ArrayList<>();
            try {
                FontBundle fonts = loadEmbeddedFonts(doc, langInfo.script(), openCollections);

                PageCursor cursor = startNewPage(doc);
                for (RenderedSegment seg : segments) {
                    if (seg.text() == null || seg.text().isBlank()) continue;

                    float fontSize = seg.heading() ? HEADING_FONT_SIZE : (seg.bilingualSource() ? 9.5f : BODY_FONT_SIZE);
                    float leading = seg.heading() ? 20f : (seg.bilingualSource() ? 13.5f : LINE_LEADING);
                    Color textColor = seg.bilingualSource() ? new Color(100, 116, 139) : new Color(15, 23, 42);

                    String[] rawLines = seg.text().split("\\r?\\n");
                    float maxWidth = PDRectangle.A4.getWidth() - (2 * MARGIN);

                    for (String rawLine : rawLines) {
                        List<String> wrapped = wrapLogicalLine(rawLine, fonts, fontSize, maxWidth);
                        for (String logicalLine : wrapped) {
                            if (cursor.y - leading < MARGIN) {
                                cursor.stream.close();
                                cursor = startNewPage(doc);
                            }

                            String shapedVisual = seg.rtl() ? shapeAndReorderRtl(logicalLine) : logicalLine;
                            drawMixedRunLine(cursor.stream, shapedVisual, fonts, fontSize, cursor.y, seg.rtl(), PDRectangle.A4.getWidth(), textColor);
                            cursor.y -= leading;
                        }
                    }
                    cursor.y -= seg.bilingualSource() ? 4f : 8f;
                }
                cursor.stream.close();
                doc.save(targetPdf.toFile());
            } finally {
                for (TrueTypeCollection ttc : openCollections) {
                    try { ttc.close(); } catch (Exception ignored) {}
                }
            }
        }
    }

    private static final class PageCursor {
        PDPageContentStream stream;
        float y;
        PageCursor(PDPageContentStream stream, float y) {
            this.stream = stream;
            this.y = y;
        }
    }

    private PageCursor startNewPage(PDDocument doc) throws IOException {
        PDPage page = new PDPage(PDRectangle.A4);
        doc.addPage(page);
        PDPageContentStream cs = new PDPageContentStream(doc, page);
        return new PageCursor(cs, PDRectangle.A4.getHeight() - MARGIN);
    }

    private record FontBundle(PDFont primary, PDFont fallbackLatin) {}

    private FontBundle loadEmbeddedFonts(
            PDDocument doc,
            ScriptFamily script,
            List<TrueTypeCollection> openCollections
    ) {
        PDFont latinFont = loadFirstFont(doc, openCollections, List.of(
                "classpath:fonts/NotoSans-Regular.ttf",
                "/System/Library/Fonts/Supplemental/Arial.ttf",
                "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
        ));
        if (latinFont == null) {
            latinFont = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        }

        List<String> scriptCandidates = switch (script) {
            case ARABIC -> List.of(
                    "classpath:fonts/NotoSansArabic-Regular.ttf",
                    "/System/Library/Fonts/GeezaPro.ttc",
                    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                    "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf",
                    "/System/Library/Fonts/SFArabic.ttf"
            );
            case DEVANAGARI -> List.of(
                    "classpath:fonts/NotoSansDevanagari-Regular.ttf",
                    "/System/Library/Fonts/Kohinoor.ttc",
                    "/System/Library/Fonts/Supplemental/DevanagariMT.ttc",
                    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                    "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf"
            );
            case GUJARATI -> List.of(
                    "classpath:fonts/NotoSansGujarati-Regular.ttf",
                    "/System/Library/Fonts/KohinoorGujarati.ttc",
                    "/System/Library/Fonts/Supplemental/GujaratiMT.ttc",
                    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                    "/usr/share/fonts/truetype/noto/NotoSansGujarati-Regular.ttf"
            );
            case THAI -> List.of(
                    "classpath:fonts/NotoSansThai-Regular.ttf",
                    "/System/Library/Fonts/Thonburi.ttc",
                    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
            );
            case CJK -> List.of(
                    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
                    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                    "/System/Library/Fonts/Hiragino Sans GB.ttc",
                    "/System/Library/Fonts/Supplemental/AppleGothic.ttf"
            );
            case CYRILLIC -> List.of(
                    "classpath:fonts/NotoSans-Regular.ttf",
                    "/System/Library/Fonts/Supplemental/Arial.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
            );
            case LATIN -> List.of(
                    "classpath:fonts/NotoSans-Regular.ttf",
                    "/System/Library/Fonts/Supplemental/Arial.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
            );
        };

        PDFont primary = loadFirstFont(doc, openCollections, scriptCandidates);
        if (primary == null) {
            primary = latinFont;
        }
        return new FontBundle(primary, latinFont);
    }

    private PDFont loadFirstFont(PDDocument doc, List<TrueTypeCollection> openCollections, List<String> candidates) {
        for (String candidate : candidates) {
            try {
                if (candidate.startsWith("classpath:")) {
                    String resPath = candidate.substring("classpath:".length());
                    try (InputStream is = getClass().getClassLoader().getResourceAsStream(resPath)) {
                        if (is != null) {
                            return PDType0Font.load(doc, is, true);
                        }
                    }
                } else {
                    Path p = Path.of(candidate);
                    if (!Files.exists(p)) continue;
                    if (candidate.toLowerCase(Locale.ROOT).endsWith(".ttc")) {
                        TrueTypeCollection ttc = new TrueTypeCollection(p.toFile());
                        openCollections.add(ttc);
                        List<TrueTypeFont> found = new ArrayList<>();
                        ttc.processAllFonts(ttf -> {
                            if (isSubsettableTrueType(ttf)) {
                                found.add(ttf);
                            }
                        });
                        if (!found.isEmpty()) {
                            return PDType0Font.load(doc, found.get(0), true);
                        }
                    } else {
                        try (TrueTypeFont ttf = new org.apache.fontbox.ttf.TTFParser().parse(new org.apache.pdfbox.io.RandomAccessReadBufferedFile(p.toFile()))) {
                            if (!isSubsettableTrueType(ttf)) {
                                continue;
                            }
                        }
                        return PDType0Font.load(doc, p.toFile());
                    }
                }
            } catch (Exception ex) {
                log.debug("Skipping font candidate {}: {}", candidate, ex.getMessage());
            }
        }
        return null;
    }

    private boolean isSubsettableTrueType(TrueTypeFont ttf) {
        if (ttf == null || ttf instanceof org.apache.fontbox.ttf.OpenTypeFont) {
            return false;
        }
        return ttf.getTableMap().containsKey("glyf");
    }

    private List<String> wrapLogicalLine(String line, FontBundle fonts, float fontSize, float maxWidth) {
        if (line == null || line.isBlank()) {
            return List.of("");
        }
        List<String> wrapped = new ArrayList<>();
        String[] words = line.trim().split("\\s+");
        StringBuilder current = new StringBuilder();
        for (String word : words) {
            String candidate = current.isEmpty() ? word : current + " " + word;
            if (measureWidth(candidate, fonts, fontSize) <= maxWidth) {
                current.setLength(0);
                current.append(candidate);
            } else {
                if (!current.isEmpty()) {
                    wrapped.add(current.toString());
                    current.setLength(0);
                }
                if (measureWidth(word, fonts, fontSize) <= maxWidth) {
                    current.append(word);
                } else {
                    StringBuilder chunk = new StringBuilder();
                    for (int i = 0; i < word.length(); i++) {
                        char c = word.charAt(i);
                        if (measureWidth(chunk.toString() + c, fonts, fontSize) > maxWidth && !chunk.isEmpty()) {
                            wrapped.add(chunk.toString());
                            chunk.setLength(0);
                        }
                        chunk.append(c);
                    }
                    if (!chunk.isEmpty()) current.append(chunk);
                }
            }
        }
        if (!current.isEmpty()) {
            wrapped.add(current.toString());
        }
        return wrapped;
    }

    String shapeAndReorderRtl(String logicalText) {
        if (logicalText == null || logicalText.isEmpty()) return "";
        try {
            ArabicShaping shaping = new ArabicShaping(ArabicShaping.LETTERS_SHAPE | ArabicShaping.TEXT_DIRECTION_LOGICAL);
            String shaped = shaping.shape(logicalText);
            Bidi bidi = new Bidi(shaped, Bidi.DIRECTION_RIGHT_TO_LEFT);
            return bidi.writeReordered(Bidi.DO_MIRRORING);
        } catch (ArabicShapingException e) {
            Bidi bidi = new Bidi(logicalText, Bidi.DIRECTION_RIGHT_TO_LEFT);
            return bidi.writeReordered(Bidi.DO_MIRRORING);
        }
    }

    private float measureWidth(String text, FontBundle fonts, float fontSize) {
        float width = 0f;
        for (FontRun run : splitByEncodableFont(text, fonts)) {
            String safe = sanitizeUnsupportedChars(run.font(), run.text());
            try {
                width += (run.font().getStringWidth(safe) / 1000f) * fontSize;
            } catch (Exception e) {
                width += safe.length() * fontSize * 0.5f;
            }
        }
        return width;
    }

    private void drawMixedRunLine(
            PDPageContentStream cs,
            String text,
            FontBundle fonts,
            float fontSize,
            float y,
            boolean rtl,
            float pageWidth,
            Color color
    ) throws IOException {
        float totalWidth = measureWidth(text, fonts, fontSize);
        float startX = rtl ? Math.max(MARGIN, pageWidth - MARGIN - totalWidth) : MARGIN;

        cs.beginText();
        cs.setNonStrokingColor(color);
        cs.newLineAtOffset(startX, y);
        for (FontRun run : splitByEncodableFont(text, fonts)) {
            cs.setFont(run.font(), fontSize);
            try {
                cs.showText(run.text());
            } catch (IllegalArgumentException ex) {
                cs.showText(sanitizeUnsupportedChars(run.font(), run.text()));
            }
        }
        cs.endText();
    }

    private record FontRun(PDFont font, String text) {}

    private List<FontRun> splitByEncodableFont(String text, FontBundle fonts) {
        if (text == null || text.isEmpty()) return List.of();
        if (fonts.primary() == fonts.fallbackLatin()) {
            return List.of(new FontRun(fonts.primary(), text));
        }
        List<FontRun> runs = new ArrayList<>();
        PDFont currentFont = null;
        StringBuilder buf = new StringBuilder();
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            int charCount = Character.charCount(cp);
            String ch = text.substring(i, i + charCount);
            i += charCount;

            PDFont chosen = canEncodeCodePoint(fonts.primary(), cp, ch)
                    ? fonts.primary()
                    : (canEncodeCodePoint(fonts.fallbackLatin(), cp, ch) ? fonts.fallbackLatin() : fonts.primary());
            if (currentFont != null && chosen != currentFont && !buf.isEmpty()) {
                runs.add(new FontRun(currentFont, buf.toString()));
                buf.setLength(0);
            }
            currentFont = chosen;
            buf.append(ch);
        }
        if (currentFont != null && !buf.isEmpty()) {
            runs.add(new FontRun(currentFont, buf.toString()));
        }
        return runs;
    }

    private boolean canEncodeCodePoint(PDFont font, int cp, String ch) {
        if (font == null) return false;
        Map<Integer, Boolean> perFont = encodeCache.computeIfAbsent(font, k -> new java.util.concurrent.ConcurrentHashMap<>());
        Boolean cached = perFont.get(cp);
        if (cached != null) return cached;
        boolean ok;
        try {
            font.encode(ch);
            ok = true;
        } catch (Exception e) {
            ok = false;
        }
        perFont.put(cp, ok);
        return ok;
    }

    private boolean canEncode(PDFont font, String s) {
        if (s == null || s.isEmpty()) return true;
        if (s.codePointCount(0, s.length()) == 1) {
            return canEncodeCodePoint(font, s.codePointAt(0), s);
        }
        try {
            font.encode(s);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private String sanitizeUnsupportedChars(PDFont font, String text) {
        StringBuilder sb = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            int count = Character.charCount(cp);
            String ch = text.substring(i, i + count);
            i += count;
            sb.append(canEncodeCodePoint(font, cp, ch) ? ch : " ");
        }
        return sb.toString();
    }
}
