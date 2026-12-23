package com.code.acklet.translate.format;

import com.code.acklet.translate.format.PdfRtlIndicRenderer.BoxRedactionResult;
import com.code.acklet.translate.format.PdfRtlIndicRenderer.BoxReplacementItem;
import com.code.acklet.translate.format.PdfRtlIndicRenderer.RenderedSegment;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.PageResultSummary;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import com.code.acklet.translate.model.TranslateModels.VectorDiagramWarning;
import com.code.acklet.translate.service.NllbCt2TranslationEngine;
import com.code.acklet.translate.service.OcrService;
import com.code.acklet.translate.util.TranslatePerfLogger;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.graphics.PDXObject;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Extracts validated PDF blocks via pdfplumber + fontTools CMap inspection + 300 DPI OCR
 * (via Python worker when active, cross-checked with Apache PDFBox), recording exact
 * [x0, top, x1, bottom] bounding boxes for Mode B in-place redaction & embedded Unicode insertion.
 */
@Component
public class PdfTranslationHandler implements FormatTranslationHandler {

    private static final Logger log = LoggerFactory.getLogger(PdfTranslationHandler.class);
    private static final Pattern INDIC_OR_ARABIC = Pattern.compile("[\u0600-\u0DFF]");
    private static final Pattern LIST_ITEM_PREFIX = Pattern.compile("^(?:[•●▪\\-*]\\s+|[\u0AE6-\u0AEF\u0966-\u096F0-9]+[.)]\\s+).*");
    private static final Pattern INLINE_BULLET_SPLIT = Pattern.compile("\\s+(?=[•●▪]\\s+)");

    private final SegmentSplitter splitter;
    private final OcrService ocrService;
    private final PdfRtlIndicRenderer pdfRenderer;
    private NllbCt2TranslationEngine nllbEngine;

    public PdfTranslationHandler(
            SegmentSplitter splitter,
            OcrService ocrService,
            PdfRtlIndicRenderer pdfRenderer
    ) {
        this.splitter = splitter;
        this.ocrService = ocrService;
        this.pdfRenderer = pdfRenderer;
    }

    @Autowired(required = false)
    public void setNllbEngine(NllbCt2TranslationEngine nllbEngine) {
        this.nllbEngine = nllbEngine;
    }

    @Override
    public TranslateFormat format() {
        return TranslateFormat.PDF;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        return extractInternal(source, options, null, null, null);
    }

    public ExtractedDocument extractSample(Path source, TranslateOptions options, int sampleMaxPages) throws Exception {
        return extractInternal(source, options, sampleMaxPages, null, null);
    }

    public ExtractedDocument extractPageRange(Path source, TranslateOptions options, int startPage, int endPage) throws Exception {
        return extractInternal(source, options, null, startPage, endPage);
    }

    /**
     * STEP 2 fast detection (< 1s): uses PyMuPDF worker (/detect-pdf) when active, otherwise
     * PDFBox text stripper over first 3-5 clean pages with ZERO OCR and ZERO pdfplumber/fontTools.
     */
    public ExtractedDocument detectFastSample(Path source, String sha256, int maxCleanPages) throws Exception {
        if (nllbEngine != null && nllbEngine.isWorkerReadyOrStartable()) {
            Map<String, Object> fastRes = nllbEngine.detectPdfFastWithWorker(source, sha256);
            if (fastRes != null && fastRes.containsKey("pageCount")) {
                int totalPages = fastRes.get("pageCount") instanceof Number n ? n.intValue() : 1;
                boolean needsMore = Boolean.TRUE.equals(fastRes.get("needsMoreText"));
                int charEst = fastRes.get("charCountEstimate") instanceof Number n ? n.intValue() : 0;
                int skipped = fastRes.get("skippedUnusablePages") instanceof Number n ? n.intValue() : 0;
                List<SegmentUnit> sampleSegs = new ArrayList<>();
                if (!needsMore && fastRes.get("sampleChunks") instanceof List<?> chunks) {
                    int idx = 0;
                    for (Object chObj : chunks) {
                        String raw = chObj == null ? "" : String.valueOf(chObj).trim();
                        if (raw.isEmpty()) continue;
                        for (String part : splitter.splitKeepingSentences(raw)) {
                            var val = IndicTextNormalizer.validateBlock(part);
                            sampleSegs.add(SegmentUnit.builder()
                                    .id("det-" + idx)
                                    .index(idx++)
                                    .pageNumber(idx)
                                    .text(part)
                                    .sourceMethod("TEXT_LAYER")
                                    .script(val.script())
                                    .extractionConfidence(val.confidence())
                                    .validationPassed(val.valid())
                                    .build());
                        }
                    }
                }
                return ExtractedDocument.builder()
                        .format(TranslateFormat.PDF)
                        .pageCount(totalPages)
                        .charCount(charEst)
                        .hasScannedPages(needsMore || skipped > 0)
                        .ocrUsed(false)
                        .unreliableBlockCount(skipped)
                        .segments(sampleSegs)
                        .build();
            }
        }

        // Fast fallback without worker: PDFBox text stripper over first clean pages, zero OCR
        try (PDDocument doc = Loader.loadPDF(source.toFile())) {
            int pages = doc.getNumberOfPages();
            int scanLimit = Math.min(pages, 40);
            List<SegmentUnit> sampleSegs = new ArrayList<>();
            int cleanPages = 0;
            int cleanChars = 0;
            int skipped = 0;
            int idx = 0;
            PDFTextStripper stripper = new PDFTextStripper();
            for (int p = 1; p <= scanLimit; p++) {
                stripper.setStartPage(p);
                stripper.setEndPage(p);
                String raw = IndicTextNormalizer.normalizeExtractedPdfText(stripper.getText(doc)).trim();
                String body = raw.replaceAll("(?i)Machine Translated by Google", "").trim();
                if (body.length() < 15 || body.contains("(cid:") || body.contains("\uFFFD")) {
                    skipped++;
                    continue;
                }
                var val = IndicTextNormalizer.validateBlock(body);
                if (!val.valid()) {
                    skipped++;
                    continue;
                }
                cleanPages++;
                cleanChars += raw.length();
                for (String part : splitter.splitKeepingSentences(body.length() > 2500 ? body.substring(0, 2500) : body)) {
                    var pVal = IndicTextNormalizer.validateBlock(part);
                    sampleSegs.add(SegmentUnit.builder()
                            .id("det-" + idx)
                            .index(idx++)
                            .pageNumber(p)
                            .text(part)
                            .sourceMethod("TEXT_LAYER")
                            .script(pVal.script())
                            .extractionConfidence(pVal.confidence())
                            .validationPassed(pVal.valid())
                            .build());
                }
                if (cleanPages >= maxCleanPages || (cleanPages >= 3 && cleanChars >= 240)) {
                    break;
                }
            }
            int scaledChars = cleanPages > 0 ? (int) Math.round((cleanChars / (double) cleanPages) * pages) : 0;
            return ExtractedDocument.builder()
                    .format(TranslateFormat.PDF)
                    .pageCount(pages)
                    .charCount(scaledChars)
                    .hasScannedPages(cleanPages == 0 || skipped > 0)
                    .ocrUsed(false)
                    .unreliableBlockCount(skipped)
                    .segments(sampleSegs)
                    .build();
        }
    }

    private ExtractedDocument extractInternal(
            Path source,
            TranslateOptions options,
            Integer sampleMaxPages,
            Integer startPageParam,
            Integer endPageParam
    ) throws Exception {
        List<SegmentUnit> segments = new ArrayList<>();
        List<PageResultSummary> pageResults = new ArrayList<>();
        int imageCount = 0;
        boolean hasScannedPages = false;
        boolean ocrUsed = false;
        double minOcrConf = 1.0;
        int segIdx = 0;

        boolean workerAvailable = nllbEngine != null && nllbEngine.isWorkerReadyOrStartable();
        if (workerAvailable) {
            // STEP 3: Avoid an extra PDFBox full parse on large PDFs — PyMuPDF worker reports pageCount & imageCount directly
            boolean approvedCloud = options != null && options.isUserApprovedCloudOcr();
            String expectedScript = null;
            if (options != null && options.getSourceLanguage() != null && !"auto".equalsIgnoreCase(options.getSourceLanguage())) {
                var info = SupportedLanguages.find(options.getSourceLanguage()).orElse(null);
                if (info != null) expectedScript = info.script().name().toUpperCase(Locale.ROOT);
            }
            Map<String, Object> workerRes = nllbEngine.extractPdfWithWorker(
                    source, null, approvedCloud, expectedScript, sampleMaxPages,
                    startPageParam, endPageParam);
            if (workerRes != null && workerRes.get("blocks") instanceof List<?> rawBlocks
                    && (!rawBlocks.isEmpty() || workerRes.get("pageResults") instanceof List<?>)) {
                int workerPages = workerRes.get("pageCount") instanceof Number n ? n.intValue() : 1;
                return buildFromWorkerBlocks(workerPages, 0, workerRes);
            }
        }

        try (PDDocument doc = Loader.loadPDF(source.toFile())) {
            int pages = doc.getNumberOfPages();
            int rangeStart = (startPageParam != null && startPageParam > 0) ? Math.min(pages, startPageParam) : 1;
            int rangeEnd = (sampleMaxPages != null && sampleMaxPages > 0)
                    ? Math.min(pages, sampleMaxPages)
                    : (endPageParam != null && endPageParam > 0 ? Math.min(pages, endPageParam) : pages);
            if (rangeEnd < rangeStart) {
                rangeEnd = rangeStart;
            }
            PDFRenderer renderer = new PDFRenderer(doc);
            List<String> pdfboxPages = new ArrayList<>(pages);
            List<String> rawPdfboxPages = new ArrayList<>(pages);
            List<List<RawBlockBox>> pdfboxPageBlocks = new ArrayList<>(pages);
            List<Integer> failedPages = new ArrayList<>();

            for (int p = 1; p <= pages; p++) {
                rawPdfboxPages.add("");
                pdfboxPages.add("");
                pdfboxPageBlocks.add(List.of());
            }

            for (int p = rangeStart; p <= rangeEnd; p++) {
                try {
                    PDPage page = doc.getPage(p - 1);
                    imageCount += countImages(page.getResources());

                    LayoutAwarePdfStripper logicalStripper = new LayoutAwarePdfStripper(false);
                    logicalStripper.setStartPage(p);
                    logicalStripper.setEndPage(p);
                    String rawLogical = logicalStripper.getText(doc);

                    String selectedText;
                    List<RawBlockBox> selectedBlocks;
                    if (rawLogical != null && INDIC_OR_ARABIC.matcher(rawLogical).find()) {
                        selectedText = rawLogical;
                        selectedBlocks = logicalStripper.getCapturedBlocks();
                    } else {
                        LayoutAwarePdfStripper posStripper = new LayoutAwarePdfStripper(true);
                        posStripper.setStartPage(p);
                        posStripper.setEndPage(p);
                        selectedText = posStripper.getText(doc);
                        selectedBlocks = posStripper.getCapturedBlocks();
                    }
                    rawPdfboxPages.set(p - 1, selectedText == null ? "" : selectedText);
                    pdfboxPages.set(p - 1, IndicTextNormalizer.normalizeExtractedPdfText(selectedText == null ? "" : selectedText).trim());
                    pdfboxPageBlocks.set(p - 1, selectedBlocks);
                } catch (Exception pageEx) {
                    if (!failedPages.contains(p)) {
                        failedPages.add(p);
                    }
                    rawPdfboxPages.set(p - 1, "");
                    pdfboxPages.set(p - 1, "");
                    pdfboxPageBlocks.set(p - 1, List.of());
                    pageResults.add(PageResultSummary.builder()
                            .pageNumber(p)
                            .classification("unusable")
                            .status("FAILED")
                            .reason("PAGE_PROCESSING_FAILED: " + pageEx.getClass().getSimpleName())
                            .sourceMethod("TEXT_LAYER")
                            .retryCount(0)
                            .build());
                }
            }

            // Standalone fallback (e.g. unit tests without Python worker): PDFBox + IndicTextNormalizer + OcrService
            for (int p = rangeStart; p <= rangeEnd; p++) {
                if (failedPages.contains(p)) continue;
                try {
                String trimmed = pdfboxPages.get(p - 1);
                boolean hasCidGarbage = trimmed.contains("(cid:");
                double corruption = IndicTextNormalizer.measureCorruptionRatio(trimmed);
                boolean shouldTryOcr = trimmed.length() < 15 || hasCidGarbage || (corruption > 0.015 && ocrService.isOcrReady());
                boolean usedOcrThisPage = false;

                if (shouldTryOcr) {
                    if (trimmed.length() < 15) {
                        hasScannedPages = true;
                    }
                    List<Map<String, Object>> attempts = new ArrayList<>();
                    BufferedImage img300 = renderer.renderImageWithDPI(p - 1, 300f, ImageType.RGB);
                    OcrService.OcrPageResult ocrRes = ocrService.recognizePageImage(img300);
                    String ocrNormalized = IndicTextNormalizer.normalizeExtractedPdfText(ocrRes.text() == null ? "" : ocrRes.text()).trim();
                    attempts.add(Map.of(
                            "engine", ocrRes.engineAvailable() ? "ocr" : "none",
                            "dpi", 300,
                            "available", ocrRes.engineAvailable(),
                            "confidence", ocrRes.confidence(),
                            "valid", !ocrNormalized.isBlank() && IndicTextNormalizer.validateBlock(ocrNormalized).valid()
                    ));
                    // Retry at 400 DPI when 300 DPI attempt failed validation or produced empty text while OCR is available
                    boolean firstValid = !ocrNormalized.isBlank() && IndicTextNormalizer.validateBlock(ocrNormalized).valid()
                            && !ocrNormalized.contains("(cid:");
                    if (!firstValid && ocrService.isOcrReady()) {
                        BufferedImage img400 = renderer.renderImageWithDPI(p - 1, 400f, ImageType.RGB);
                        OcrService.OcrPageResult retryRes = ocrService.recognizePageImage(img400);
                        String retryNorm = IndicTextNormalizer.normalizeExtractedPdfText(retryRes.text() == null ? "" : retryRes.text()).trim();
                        boolean retryValid = !retryNorm.isBlank() && IndicTextNormalizer.validateBlock(retryNorm).valid()
                                && !retryNorm.contains("(cid:");
                        attempts.add(Map.of(
                                "engine", retryRes.engineAvailable() ? "ocr_retry" : "none",
                                "dpi", 400,
                                "available", retryRes.engineAvailable(),
                                "confidence", retryRes.confidence(),
                                "valid", retryValid
                        ));
                        if (retryValid || retryRes.confidence() > ocrRes.confidence()) {
                            ocrRes = retryRes;
                            ocrNormalized = retryNorm;
                            firstValid = retryValid;
                        }
                    }

                    if (ocrRes.engineAvailable()) {
                        ocrUsed = true;
                        minOcrConf = Math.min(minOcrConf, ocrRes.confidence());
                    }

                    if (firstValid && (trimmed.length() < 15 || hasCidGarbage || IndicTextNormalizer.measureCorruptionRatio(ocrNormalized) < corruption)) {
                        usedOcrThisPage = true;
                        for (String para : ocrNormalized.split("\\r?\\n\\s*\\r?\\n")) {
                            for (String bulletPart : splitBlocksAndBullets(para)) {
                                for (String chunk : splitter.splitKeepingSentences(bulletPart)) {
                                    var val = IndicTextNormalizer.validateBlock(chunk);
                                    String segId = "seg-" + segIdx;
                                    segments.add(SegmentUnit.builder()
                                            .id(segId)
                                            .index(segIdx++)
                                            .nodeAddress("page=" + p + ";block=" + segId)
                                            .nodeKind("pdf_ocr_block")
                                            .text(chunk)
                                            .listItem(LIST_ITEM_PREFIX.matcher(chunk).matches())
                                            .ocrDerived(true)
                                            .ocrConfidence(ocrRes.confidence())
                                            .sourceMethod("OCR")
                                            .script(val.script())
                                            .extractionConfidence(ocrRes.confidence())
                                            .validationPassed(val.valid())
                                            .validationIssues(new ArrayList<>(val.issues()))
                                            .textLayerUnreliable(!val.valid())
                                            .pageNumber(p)
                                            .locationHint("Page " + p + " (OCR)")
                                            .build());
                                }
                            }
                        }
                        pageResults.add(PageResultSummary.builder()
                                .pageNumber(p)
                                .classification(trimmed.length() < 15 ? "needs_ocr" : "unusable")
                                .status(attempts.size() > 1 ? "TRANSLATED_AFTER_RETRY_PENDING" : "TRANSLATED_PENDING")
                                .reason("Recovered via OCR")
                                .sourceMethod("OCR")
                                .retryCount(Math.max(0, attempts.size() - 1))
                                .attempts(attempts)
                                .build());
                    } else if (trimmed.length() < 15 || hasCidGarbage || !ocrRes.engineAvailable()) {
                        // Never emit placeholder strings or broken (cid:N) text into output
                        failedPages.add(p);
                        pageResults.add(PageResultSummary.builder()
                                .pageNumber(p)
                                .classification(trimmed.length() < 15 ? "needs_ocr" : "unusable")
                                .status("ORIGINAL_KEPT")
                                .reason(hasCidGarbage ? "UNMAPPED_CID_GLYPHS; OCR unavailable or failed" : "SCANNED_PAGE_OCR_UNAVAILABLE")
                                .sourceMethod("OCR_FAILED")
                                .retryCount(Math.max(0, attempts.size() - 1))
                                .attempts(attempts)
                                .build());
                        usedOcrThisPage = true;
                    }
                }

                if (!usedOcrThisPage && !trimmed.isEmpty()) {
                    boolean flaggedCorruptFont = corruption > 0.015;
                    int emittedBefore = segments.size();
                    List<RawBlockBox> pageBoxes = pdfboxPageBlocks.get(p - 1);
                    if (!pageBoxes.isEmpty()) {
                        for (RawBlockBox rawBox : pageBoxes) {
                            String cleanPara = IndicTextNormalizer.normalizeExtractedPdfText(rawBox.text())
                                    .replaceAll("\\r?\\n", " ").replaceAll("\\s{2,}", " ").trim();
                            if (cleanPara.isEmpty() || cleanPara.contains("(cid:")) continue;
                            var val = IndicTextNormalizer.validateBlock(cleanPara);
                            double conf = flaggedCorruptFont ? Math.min(val.confidence(), Math.max(0.45, 1.0 - (corruption * 8.0))) : val.confidence();
                            boolean valid = val.valid() && !flaggedCorruptFont;
                            List<String> issues = new ArrayList<>(val.issues());
                            if (flaggedCorruptFont && !issues.contains("CORRUPTED_FONT_GLYPHS")) {
                                issues.add("CORRUPTED_FONT_GLYPHS");
                            }
                            if (flaggedCorruptFont) {
                                ocrUsed = true;
                                minOcrConf = Math.min(minOcrConf, conf);
                            }
                            String segId = "seg-" + segIdx;
                            List<Double> bbox = rawBox.toBboxList();
                            String bboxTag = String.format(Locale.ROOT, ";bbox=%.1f,%.1f,%.1f,%.1f",
                                    bbox.get(0), bbox.get(1), bbox.get(2), bbox.get(3));
                            segments.add(SegmentUnit.builder()
                                    .id(segId)
                                    .index(segIdx++)
                                    .nodeAddress("page=" + p + ";block=" + segId + bboxTag)
                                    .nodeKind("pdf_text_block")
                                    .text(cleanPara)
                                    .listItem(LIST_ITEM_PREFIX.matcher(cleanPara).matches())
                                    .ocrDerived(flaggedCorruptFont)
                                    .ocrConfidence(conf)
                                    .sourceMethod("TEXT_LAYER")
                                    .script(val.script())
                                    .extractionConfidence(conf)
                                    .validationPassed(valid)
                                    .validationIssues(issues)
                                    .textLayerUnreliable(!valid)
                                    .pageNumber(p)
                                    .locationHint("Page " + p)
                                    .bbox(bbox)
                                    .fontSize(rawBox.fontSize())
                                    .build());
                        }
                    } else {
                        String[] paragraphs = trimmed.split("\\r?\\n\\s*\\r?\\n");
                        for (String para : paragraphs) {
                            String cleanPara = para.replaceAll("\\r?\\n", " ").replaceAll("\\s{2,}", " ").trim();
                            if (cleanPara.isEmpty() || cleanPara.contains("(cid:")) continue;
                            for (String bulletPart : splitBlocksAndBullets(cleanPara)) {
                                for (String chunk : splitter.splitKeepingSentences(bulletPart)) {
                                    var val = IndicTextNormalizer.validateBlock(chunk);
                                    double conf = flaggedCorruptFont ? Math.min(val.confidence(), Math.max(0.45, 1.0 - (corruption * 8.0))) : val.confidence();
                                    boolean valid = val.valid() && !flaggedCorruptFont;
                                    List<String> issues = new ArrayList<>(val.issues());
                                    if (flaggedCorruptFont && !issues.contains("CORRUPTED_FONT_GLYPHS")) {
                                        issues.add("CORRUPTED_FONT_GLYPHS");
                                    }
                                    if (flaggedCorruptFont) {
                                        ocrUsed = true;
                                        minOcrConf = Math.min(minOcrConf, conf);
                                    }
                                    String segId = "seg-" + segIdx;
                                    segments.add(SegmentUnit.builder()
                                            .id(segId)
                                            .index(segIdx++)
                                            .nodeAddress("page=" + p + ";block=" + segId)
                                            .nodeKind("pdf_text_block")
                                            .text(chunk)
                                            .listItem(LIST_ITEM_PREFIX.matcher(chunk).matches())
                                            .ocrDerived(flaggedCorruptFont)
                                            .ocrConfidence(conf)
                                            .sourceMethod("TEXT_LAYER")
                                            .script(val.script())
                                            .extractionConfidence(conf)
                                            .validationPassed(valid)
                                            .validationIssues(issues)
                                            .textLayerUnreliable(!valid)
                                            .pageNumber(p)
                                            .locationHint("Page " + p)
                                            .build());
                                }
                            }
                        }
                    }
                    pageResults.add(PageResultSummary.builder()
                            .pageNumber(p)
                            .classification(segments.size() > emittedBefore ? "clean" : "unusable")
                            .status(segments.size() > emittedBefore ? "TRANSLATED_PENDING" : "ORIGINAL_KEPT")
                            .reason(segments.size() > emittedBefore ? "Clean text layer" : "No valid text blocks")
                            .sourceMethod("TEXT_LAYER")
                            .retryCount(0)
                            .build());
                }
                } catch (Exception pageEx) {
                    if (!failedPages.contains(p)) {
                        failedPages.add(p);
                    }
                    pageResults.add(PageResultSummary.builder()
                            .pageNumber(p)
                            .classification("unusable")
                            .status("FAILED")
                            .reason("PAGE_PROCESSING_FAILED: " + pageEx.getClass().getSimpleName())
                            .sourceMethod("TEXT_LAYER")
                            .retryCount(0)
                            .build());
                }
            }

            int totalChars = segments.stream().mapToInt(s -> s.getText() == null ? 0 : s.getText().length()).sum();
            int unreliable = (int) segments.stream().filter(s -> !s.isValidationPassed()).count();
            ExtractedDocument outDoc = ExtractedDocument.builder()
                    .format(TranslateFormat.PDF)
                    .pageCount(pages)
                    .charCount(totalChars)
                    .imageCount(imageCount)
                    .hasScannedPages(hasScannedPages)
                    .ocrUsed(ocrUsed)
                    .minOcrConfidence(ocrUsed ? minOcrConf : 1.0)
                    .unreliableBlockCount(unreliable)
                    .failedPages(failedPages)
                    .pageResults(pageResults)
                    .segments(segments)
                    .build();
            NodeAddressSupport.populateAddressMap(outDoc);
            return outDoc;
        }
    }

    @SuppressWarnings("unchecked")
    private ExtractedDocument buildFromWorkerBlocks(int pages, int pdfboxImageCount, Map<String, Object> workerRes) {
        List<?> rawBlocks = (List<?>) workerRes.get("blocks");
        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;
        boolean hasScanned = Boolean.TRUE.equals(workerRes.get("hasScannedPages"));
        boolean ocrUsed = Boolean.TRUE.equals(workerRes.get("ocrUsed"));
        int workerImages = workerRes.get("imageCount") instanceof Number n ? n.intValue() : 0;
        int images = Math.max(pdfboxImageCount, workerImages);
        double minOcrConf = 1.0;
        int unreliable = 0;

        Map<Integer, List<List<Double>>> pageImageBoxes = new LinkedHashMap<>();
        if (workerRes.get("pageImageBoxes") instanceof Map<?, ?> imgMap) {
            for (Map.Entry<?, ?> e : imgMap.entrySet()) {
                try {
                    int pNum = Integer.parseInt(String.valueOf(e.getKey()));
                    if (e.getValue() instanceof List<?> rectList) {
                        List<List<Double>> parsedRects = new ArrayList<>();
                        for (Object rObj : rectList) {
                            if (rObj instanceof List<?> coords && coords.size() == 4) {
                                parsedRects.add(List.of(
                                        ((Number) coords.get(0)).doubleValue(),
                                        ((Number) coords.get(1)).doubleValue(),
                                        ((Number) coords.get(2)).doubleValue(),
                                        ((Number) coords.get(3)).doubleValue()
                                ));
                            }
                        }
                        if (!parsedRects.isEmpty()) {
                            pageImageBoxes.put(pNum, parsedRects);
                        }
                    }
                } catch (Exception ignored) {}
            }
        }

        List<VectorDiagramWarning> vectorDiagramWarnings = new ArrayList<>();
        if (workerRes.get("vectorDiagramRegions") instanceof List<?> rawDiags) {
            for (Object dObj : rawDiags) {
                if (!(dObj instanceof Map<?, ?> dm)) continue;
                int pNum = dm.get("page") instanceof Number n ? n.intValue() : 1;
                List<Double> dBox = null;
                if (dm.get("bbox") instanceof List<?> coords && coords.size() == 4) {
                    dBox = List.of(
                            ((Number) coords.get(0)).doubleValue(),
                            ((Number) coords.get(1)).doubleValue(),
                            ((Number) coords.get(2)).doubleValue(),
                            ((Number) coords.get(3)).doubleValue()
                    );
                }
                String msg = dm.get("message") != null ? String.valueOf(dm.get("message")) : "not translated (vector text)";
                vectorDiagramWarnings.add(new VectorDiagramWarning(pNum, dBox, msg));
            }
        }

        for (Object obj : rawBlocks) {
            if (!(obj instanceof Map<?, ?> rawMap)) continue;
            Map<String, Object> blk = (Map<String, Object>) rawMap;
            String text = blk.get("text") != null ? String.valueOf(blk.get("text")).trim() : "";
            if (text.isEmpty()) continue;

            int pageNum = blk.get("page") instanceof Number n ? n.intValue() : 1;
            String method = blk.get("source_method") != null ? String.valueOf(blk.get("source_method")) : "TEXT_LAYER";
            String script = blk.get("script") != null ? String.valueOf(blk.get("script")) : "LATIN";
            double conf = blk.get("confidence") instanceof Number n ? n.doubleValue() : 1.0;
            boolean valid = !Boolean.FALSE.equals(blk.get("validation_passed"));
            boolean textLayerUnreliable = Boolean.TRUE.equals(blk.get("text_layer_unreliable"));
            double fontSize = blk.get("font_size") instanceof Number n ? n.doubleValue() : 11.0;

            List<String> issues = new ArrayList<>();
            if (blk.get("validation_issues") instanceof List<?> issList) {
                for (Object i : issList) {
                    if (i != null) issues.add(String.valueOf(i));
                }
            }

            List<Double> bbox = null;
            if (blk.get("bbox") instanceof List<?> bList && bList.size() == 4) {
                bbox = new ArrayList<>(4);
                for (Object b : bList) {
                    bbox.add(b instanceof Number n ? n.doubleValue() : 0.0);
                }
            }

            List<Double> inkBbox = null;
            if (blk.get("ink_bbox") instanceof List<?> ibList && ibList.size() == 4) {
                inkBbox = new ArrayList<>(4);
                for (Object ib : ibList) {
                    inkBbox.add(ib instanceof Number n ? n.doubleValue() : 0.0);
                }
            }

            List<Double> containerBbox = null;
            if (blk.get("container_bbox") instanceof List<?> cList && cList.size() == 4) {
                containerBbox = new ArrayList<>(4);
                for (Object cVal : cList) {
                    containerBbox.add(cVal instanceof Number n ? n.doubleValue() : 0.0);
                }
            }

            List<Integer> containerFillRgb = null;
            if (blk.get("container_fill_rgb") instanceof List<?> rgbList && rgbList.size() == 3) {
                containerFillRgb = List.of(
                        ((Number) rgbList.get(0)).intValue(),
                        ((Number) rgbList.get(1)).intValue(),
                        ((Number) rgbList.get(2)).intValue()
                );
            }

            String align = blk.get("align") != null ? String.valueOf(blk.get("align")) : "LEFT";
            String verticalAlign = blk.get("vertical_align") != null ? String.valueOf(blk.get("vertical_align")) : "TOP";
            int sourceLineCount = blk.get("source_line_count") instanceof Number n ? Math.max(1, n.intValue()) : 1;

            boolean isOcr = "OCR".equalsIgnoreCase(method);
            if (isOcr) minOcrConf = Math.min(minOcrConf, conf);
            if (!valid) unreliable++;

            List<String> chunks = splitter.splitKeepingSentences(text);
            String parentSegId = null;
            for (int c = 0; c < chunks.size(); c++) {
                String chunk = chunks.get(c);
                String segId = "seg-" + segIdx;
                if (c == 0) parentSegId = segId;
                List<Double> segBbox = c == 0 ? bbox : null;
                String bboxTag = segBbox != null
                        ? String.format(Locale.ROOT, ";bbox=%.1f,%.1f,%.1f,%.1f", segBbox.get(0), segBbox.get(1), segBbox.get(2), segBbox.get(3))
                        : (parentSegId != null ? ";partOf=" + parentSegId : "");
                segments.add(SegmentUnit.builder()
                        .id(segId)
                        .index(segIdx++)
                        .nodeAddress("page=" + pageNum + ";block=" + segId + bboxTag)
                        .nodeKind(isOcr ? "pdf_ocr_block" : "pdf_text_block")
                        .text(chunk)
                        .listItem(LIST_ITEM_PREFIX.matcher(chunk).matches())
                        .ocrDerived(isOcr)
                        .ocrConfidence(isOcr ? conf : 1.0)
                        .sourceMethod(method)
                        .script(script)
                        .extractionConfidence(conf)
                        .validationPassed(valid)
                        .validationIssues(new ArrayList<>(issues))
                        .textLayerUnreliable(textLayerUnreliable)
                        .pageNumber(pageNum)
                        .locationHint(isOcr ? ("Page " + pageNum + " (OCR)") : ("Page " + pageNum))
                        // Only attach the full bbox to the first chunk if paragraph was split
                        .bbox(segBbox)
                        .inkBbox(c == 0 ? inkBbox : null)
                        .fontSize(fontSize)
                        .align(align)
                        .verticalAlign(verticalAlign)
                        .containerBbox(c == 0 ? containerBbox : null)
                        .containerFillRgb(c == 0 ? containerFillRgb : null)
                        .sourceLineCount(c == 0 ? sourceLineCount : 1)
                        .build());
            }
        }

        int totalChars = segments.stream().mapToInt(s -> s.getText() == null ? 0 : s.getText().length()).sum();
        List<Integer> failedPages = new ArrayList<>();
        if (workerRes.get("failedPages") instanceof List<?> rawFailed) {
            for (Object fp : rawFailed) {
                if (fp instanceof Number n) {
                    failedPages.add(n.intValue());
                }
            }
        }
        List<PageResultSummary> parsedPageResults = new ArrayList<>();
        if (workerRes.get("pageResults") instanceof List<?> rawPr) {
            for (Object item : rawPr) {
                if (!(item instanceof Map<?, ?> pm)) continue;
                int pNum = pm.get("pageNumber") instanceof Number n ? n.intValue() : 1;
                String cls = pm.get("classification") != null ? String.valueOf(pm.get("classification")) : "clean";
                String status = pm.get("status") != null ? String.valueOf(pm.get("status")) : "TRANSLATED_PENDING";
                String reason = pm.get("reason") != null ? String.valueOf(pm.get("reason")) : "";
                String srcMeth = pm.get("sourceMethod") != null ? String.valueOf(pm.get("sourceMethod")) : "TEXT_LAYER";
                int retryCnt = pm.get("retryCount") instanceof Number n ? n.intValue() : 0;
                List<Map<String, Object>> attempts = new ArrayList<>();
                if (pm.get("attempts") instanceof List<?> rawAtt) {
                    for (Object a : rawAtt) {
                        if (a instanceof Map<?, ?> am) {
                            Map<String, Object> copy = new LinkedHashMap<>();
                            am.forEach((k, v) -> copy.put(String.valueOf(k), v));
                            attempts.add(copy);
                        }
                    }
                }
                parsedPageResults.add(PageResultSummary.builder()
                        .pageNumber(pNum)
                        .classification(cls)
                        .status(status)
                        .reason(reason)
                        .sourceMethod(srcMeth)
                        .retryCount(retryCnt)
                        .attempts(attempts)
                        .build());
                if (("ORIGINAL_KEPT".equals(status) || "FAILED".equals(status)) && !"blank".equalsIgnoreCase(cls) && !failedPages.contains(pNum)) {
                    failedPages.add(pNum);
                }
            }
        }
        Map<String, Object> fontMappingSummary = new LinkedHashMap<>();
        if (workerRes.get("fontMappingSummary") instanceof Map<?, ?> fms) {
            fms.forEach((k, v) -> fontMappingSummary.put(String.valueOf(k), v));
        }
        ExtractedDocument outDoc = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(pages)
                .charCount(totalChars)
                .imageCount(images)
                .hasScannedPages(hasScanned)
                .ocrUsed(ocrUsed)
                .minOcrConfidence(ocrUsed ? minOcrConf : 1.0)
                .unreliableBlockCount(unreliable)
                .failedPages(failedPages)
                .pageResults(parsedPageResults)
                .segments(segments)
                .pageImageBoxes(pageImageBoxes)
                .vectorDiagramWarnings(vectorDiagramWarnings)
                .fontMappingSummary(fontMappingSummary)
                .build();
        NodeAddressSupport.populateAddressMap(outDoc);
        return outDoc;
    }

    private List<String> splitBlocksAndBullets(String paragraph) {
        if (paragraph == null || paragraph.isBlank()) {
            return List.of();
        }
        String[] parts = INLINE_BULLET_SPLIT.split(paragraph.trim());
        List<String> out = new ArrayList<>(parts.length);
        for (String part : parts) {
            String p = part.trim();
            if (!p.isEmpty()) {
                out.add(p);
            }
        }
        return out;
    }

    private record RawBlockBox(String text, double x0, double top, double x1, double bottom, double fontSize) {
        List<Double> toBboxList() {
            return List.of(x0, top, x1, bottom);
        }
    }

    /**
     * Preserves visual layout boundaries (headings, cards, vertical spacing gaps, bullets)
     * as distinct layout blocks and captures exact [x0, top, x1, bottom] coordinates for Mode B redaction.
     */
    private static final class LayoutAwarePdfStripper extends PDFTextStripper {
        private final List<RawBlockBox> blocks = new ArrayList<>();
        private final StringBuilder curText = new StringBuilder();
        private double minX = Double.MAX_VALUE;
        private double minTop = Double.MAX_VALUE;
        private double maxX = 0.0;
        private double maxBottom = 0.0;
        private double maxFont = 11.0;
        private float lastBaselineY = -1f;
        private float lastFontSize = -1f;
        private boolean wroteLineContent = false;

        LayoutAwarePdfStripper(boolean sortByPosition) throws IOException {
            super();
            setSortByPosition(sortByPosition);
            setLineSeparator("\n");
            setParagraphStart("");
            setParagraphEnd("\n\n");
        }

        List<RawBlockBox> getCapturedBlocks() {
            flushBlock();
            return new ArrayList<>(blocks);
        }

        private void flushBlock() {
            String t = curText.toString().trim();
            if (!t.isEmpty() && minX < Double.MAX_VALUE && maxX > minX && maxBottom > minTop) {
                blocks.add(new RawBlockBox(t, minX, minTop, maxX, maxBottom, maxFont));
            }
            curText.setLength(0);
            minX = Double.MAX_VALUE;
            minTop = Double.MAX_VALUE;
            maxX = 0.0;
            maxBottom = 0.0;
            maxFont = 11.0;
        }

        @Override
        protected void startPage(PDPage page) throws IOException {
            super.startPage(page);
            blocks.clear();
            curText.setLength(0);
            minX = Double.MAX_VALUE;
            minTop = Double.MAX_VALUE;
            maxX = 0.0;
            maxBottom = 0.0;
            maxFont = 11.0;
            lastBaselineY = -1f;
            lastFontSize = -1f;
            wroteLineContent = false;
        }

        @Override
        protected void endPage(PDPage page) throws IOException {
            flushBlock();
            super.endPage(page);
        }

        @Override
        protected void writeString(String text, List<TextPosition> textPositions) throws IOException {
            if (textPositions != null && !textPositions.isEmpty() && text != null && !text.isBlank()) {
                TextPosition first = textPositions.get(0);
                float currentY = first.getYDirAdj();
                float currentSize = first.getFontSizeInPt() > 0 ? first.getFontSizeInPt() : Math.max(8f, first.getHeightDir() * 1.2f);
                String trimmed = text.trim();

                if (wroteLineContent && lastBaselineY >= 0f) {
                    float dy = Math.abs(currentY - lastBaselineY);
                    boolean verticalParagraphGap = dy > Math.max(10f, Math.max(lastFontSize, currentSize) * 1.55f);
                    boolean fontSizeShift = lastFontSize > 0f && Math.abs(currentSize - lastFontSize) >= 1.8f && dy > 2.0f;
                    boolean bulletStart = LIST_ITEM_PREFIX.matcher(trimmed).matches() && dy > 2.0f;
                    if (verticalParagraphGap || fontSizeShift || bulletStart) {
                        flushBlock();
                        writeLineSeparator();
                        writeLineSeparator();
                    }
                }

                if (!curText.isEmpty()) {
                    curText.append(' ');
                }
                curText.append(trimmed);
                for (TextPosition pos : textPositions) {
                    double sx0 = pos.getXDirAdj();
                    double sx1 = pos.getEndX() > sx0 ? pos.getEndX() : (sx0 + pos.getWidthDirAdj());
                    double fPt = pos.getFontSizeInPt() > 0 ? pos.getFontSizeInPt() : Math.max(8.0, pos.getHeightDir() * 1.15);
                    double sTop = Math.max(0.0, pos.getYDirAdj() - Math.max(pos.getHeightDir(), fPt));
                    double sBot = pos.getYDirAdj() + Math.max(2.0, pos.getHeightDir() * 0.35);
                    minX = Math.min(minX, sx0);
                    maxX = Math.max(maxX, sx1);
                    minTop = Math.min(minTop, sTop);
                    maxBottom = Math.max(maxBottom, sBot);
                    maxFont = Math.max(maxFont, fPt);
                }

                lastBaselineY = currentY;
                lastFontSize = currentSize;
                wroteLineContent = true;
            }
            super.writeString(text, textPositions);
        }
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
        boolean rtl = SupportedLanguages.isRtl(targetLanguage);
        boolean bilingual = options != null && options.isBilingualOutput();
        List<SegmentUnit> srcSegs = extracted.getSegments();

        if (!bilingual) {
            Set<Integer> keptPages = new HashSet<>();
            if (extracted.getPageResults() != null) {
                for (PageResultSummary pr : extracted.getPageResults()) {
                    if ("ORIGINAL_KEPT".equals(pr.getStatus()) || "FAILED".equals(pr.getStatus())) {
                        keptPages.add(pr.getPageNumber());
                    }
                }
            }
            List<BoxReplacementItem> items = new ArrayList<>();
            Map<String, SegmentUnit> byId = new HashMap<>();
            Map<String, StringBuilder> joinedTranslated = new LinkedHashMap<>();
            Map<String, StringBuilder> joinedOriginal = new LinkedHashMap<>();
            Map<String, List<String>> childSegmentIds = new HashMap<>();
            Map<String, SegmentUnit> parentSegmentById = new LinkedHashMap<>();
            // Group any truly unboxed segments (e.g. OCR scanned pages without per-line bboxes) into page bands
            Map<Integer, List<SegmentUnit>> unboxedByPage = new LinkedHashMap<>();
            Map<String, String> tgtById = new HashMap<>();

            for (int i = 0; i < srcSegs.size(); i++) {
                SegmentUnit src = srcSegs.get(i);
                byId.put(src.getId(), src);
                if (keptPages.contains(src.getPageNumber())) {
                    continue;
                }
                String tgt = i < translatedSegments.size() ? translatedSegments.get(i) : src.getText();
                tgtById.put(src.getId(), tgt);

                String parentId = extractPartOfParent(src.getNodeAddress());
                if (parentId != null && joinedTranslated.containsKey(parentId)) {
                    if (tgt != null && !tgt.isBlank()) {
                        joinedTranslated.get(parentId).append(" ").append(tgt.trim());
                    }
                    if (src.getText() != null && !src.getText().isBlank()) {
                        joinedOriginal.get(parentId).append(" ").append(src.getText().trim());
                    }
                    childSegmentIds.computeIfAbsent(parentId, k -> new ArrayList<>()).add(src.getId());
                } else if (src.getBbox() != null && src.getBbox().size() == 4) {
                    parentSegmentById.put(src.getId(), src);
                    joinedTranslated.put(src.getId(), new StringBuilder(tgt == null ? "" : tgt.trim()));
                    joinedOriginal.put(src.getId(), new StringBuilder(src.getText() == null ? "" : src.getText().trim()));
                } else {
                    unboxedByPage.computeIfAbsent(Math.max(1, src.getPageNumber()), k -> new ArrayList<>()).add(src);
                }
            }

            for (Map.Entry<String, SegmentUnit> entry : parentSegmentById.entrySet()) {
                SegmentUnit src = entry.getValue();
                items.add(new BoxReplacementItem(
                        src.getId(),
                        src.getPageNumber(),
                        src.getBbox(),
                        src.getInkBbox(),
                        src.getFontSize(),
                        joinedOriginal.get(src.getId()).toString(),
                        joinedTranslated.get(src.getId()).toString(),
                        rtl,
                        src.getAlign(),
                        src.getVerticalAlign(),
                        src.getContainerBbox(),
                        src.getContainerFillRgb(),
                        src.getSourceLineCount()
                ));
            }

            if (!unboxedByPage.isEmpty()) {
                try (PDDocument probe = Loader.loadPDF(source.toFile())) {
                    for (Map.Entry<Integer, List<SegmentUnit>> entry : unboxedByPage.entrySet()) {
                        int pNum = entry.getKey();
                        int pIdx = Math.min(Math.max(0, pNum - 1), Math.max(0, probe.getNumberOfPages() - 1));
                        var pageBox = probe.getPage(pIdx).getMediaBox();
                        double pageW = pageBox != null ? pageBox.getWidth() : 595.0;
                        double pageH = pageBox != null ? pageBox.getHeight() : 842.0;
                        List<SegmentUnit> segList = entry.getValue();
                        double bandH = Math.max(40.0, (pageH - 96.0) / Math.max(1, segList.size()));
                        for (int k = 0; k < segList.size(); k++) {
                            SegmentUnit s = segList.get(k);
                            double top = 48.0 + k * bandH;
                            double bot = Math.min(pageH - 40.0, top + bandH - 6.0);
                            items.add(new BoxReplacementItem(
                                    s.getId(),
                                    pNum,
                                    List.of(48.0, top, pageW - 48.0, bot),
                                    null,
                                    s.getFontSize(),
                                    s.getText(),
                                    tgtById.getOrDefault(s.getId(), s.getText()),
                                    rtl,
                                    s.getAlign(),
                                    s.getVerticalAlign(),
                                    null,
                                    null,
                                    Math.max(1, s.getSourceLineCount())
                            ));
                        }
                    }
                }
            }

            if (!items.isEmpty()) {
                long tBuild0 = System.currentTimeMillis();
                String workerUrl = nllbEngine != null ? nllbEngine.getActiveWorkerUrl() : null;
                BoxRedactionResult result = pdfRenderer.redactAndReplaceBoxes(
                        source,
                        target,
                        items,
                        targetLanguage,
                        extracted.getPageImageBoxes(),
                        workerUrl
                );
                TranslatePerfLogger.file("PDF_MODE_B_BUILD", "END",
                        options != null ? options.getOutputMode() : null, null, null, "pdf", "- ->" + targetLanguage,
                        "durationMs", System.currentTimeMillis() - tBuild0,
                        "pages", extracted.getPageCount(), "replaced", result.replacedCount(),
                        "overflow", result.overflowSegmentIds().size(),
                        "verifySamplePages", result.verificationSamplePages());
                extracted.setVerificationSamplePages(result.verificationSamplePages());
                Map<String, Object> fms = extracted.getFontMappingSummary();
                log.info(
                        "PDF Mode B rebuild complete: pages={} replaced={} overflow={} verifySamplePages={} fontSummary={}",
                        extracted.getPageCount(),
                        result.replacedCount(),
                        result.overflowSegmentIds().size(),
                        result.verificationSamplePages(),
                        fms != null ? fms : Map.of()
                );
                for (String overflowId : result.overflowSegmentIds()) {
                    String reasonCode = result.blockFailureReasons() != null
                            ? result.blockFailureReasons().getOrDefault(overflowId, "PDF_BOX_OVERFLOW")
                            : "PDF_BOX_OVERFLOW";
                    List<String> targetIds = new ArrayList<>();
                    targetIds.add(overflowId);
                    targetIds.addAll(childSegmentIds.getOrDefault(overflowId, List.of()));
                    for (String tid : targetIds) {
                        SegmentUnit s = byId.get(tid);
                        if (s != null) {
                            s.setOverflowFlagged(true);
                            if (!s.getValidationIssues().contains(reasonCode)) {
                                s.getValidationIssues().add(reasonCode);
                            }
                        }
                    }
                }
                return;
            }
        }

        List<RenderedSegment> renderList = new ArrayList<>();
        for (int i = 0; i < srcSegs.size(); i++) {
            SegmentUnit src = srcSegs.get(i);
            String tgt = i < translatedSegments.size() ? translatedSegments.get(i) : src.getText();
            boolean heading = src.getText() != null && src.getText().length() < 80 && !src.getText().endsWith(".");

            if (bilingual) {
                boolean srcRtl = SupportedLanguages.isRtl(src.getDetectedLanguage());
                renderList.add(new RenderedSegment(src.getText(), false, true, srcRtl));
            }
            renderList.add(new RenderedSegment(tgt, heading, false, rtl));
        }

        pdfRenderer.render(target, renderList, targetLanguage, "Translated Document (" + targetLanguage + ")");
    }

    private static String extractPartOfParent(String nodeAddress) {
        if (nodeAddress == null) return null;
        int idx = nodeAddress.indexOf(";partOf=");
        if (idx < 0) return null;
        String rest = nodeAddress.substring(idx + ";partOf=".length());
        int semi = rest.indexOf(';');
        return semi >= 0 ? rest.substring(0, semi) : rest;
    }

    private int countImages(PDResources resources) {
        if (resources == null) return 0;
        int count = 0;
        for (COSName name : resources.getXObjectNames()) {
            try {
                PDXObject obj = resources.getXObject(name);
                if (obj instanceof PDImageXObject) {
                    count++;
                } else if (obj instanceof PDFormXObject form) {
                    count += countImages(form.getResources());
                }
            } catch (Exception ignored) {}
        }
        return count;
    }
}
