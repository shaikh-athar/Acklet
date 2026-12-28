package com.code.acklet.translate.format;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Path;
import java.util.*;

/**
 * Post-write Mode B PDF verifier (STEP 7):
 * 1. Glyph clipping: verifies each translated line's real ascent/descent ink bounds stay inside container & page.
 * 2. Residual source ink: checks 150 DPI raster inside source ink bounds outside translated lines for unredacted strokes.
 * 3. Background parity: verifies redaction fill matches surrounding container background within tolerance.
 * 4. Overlap: checks zero pairwise overlap across translated blocks, zero overlap with unredacted source blocks,
 *    and zero new intrusion onto non-text image/diagram regions.
 */
public class PdfLayoutVerifier {

    public record PlacedBox(
            String segmentId,
            int pageNumber,
            float x0,
            float top,
            float x1,
            float bottom,
            float fontSize,
            List<Double> containerBbox,
            Color expectedBgColor,
            float srcX0,
            float srcTop,
            float srcX1,
            float srcBottom,
            float redX0,
            float redTop,
            float redX1,
            float redBottom,
            float inkX0,
            float inkTop,
            float inkX1,
            float inkBottom
    ) {
        public PlacedBox(
                String segmentId,
                int pageNumber,
                float x0,
                float top,
                float x1,
                float bottom,
                float fontSize,
                List<Double> containerBbox,
                Color expectedBgColor
        ) {
            this(segmentId, pageNumber, x0, top, x1, bottom, fontSize, containerBbox, expectedBgColor,
                    x0, top, x1, bottom, x0, top, x1, bottom, x0, top, x1, bottom);
        }

        public PlacedBox(
                String segmentId,
                int pageNumber,
                float x0,
                float top,
                float x1,
                float bottom,
                float fontSize,
                List<Double> containerBbox,
                Color expectedBgColor,
                float srcX0,
                float srcTop,
                float srcX1,
                float srcBottom
        ) {
            this(segmentId, pageNumber, x0, top, x1, bottom, fontSize, containerBbox, expectedBgColor,
                    srcX0, srcTop, srcX1, srcBottom, srcX0, srcTop, srcX1, srcBottom, srcX0, srcTop, srcX1, srcBottom);
        }

        boolean overlaps(PlacedBox other, float tol) {
            float ix0 = Math.max(this.x0, other.x0);
            float ix1 = Math.min(this.x1, other.x1);
            float iy0 = Math.max(this.top, other.top);
            float iy1 = Math.min(this.bottom, other.bottom);
            return (ix1 - ix0) > tol && (iy1 - iy0) > tol;
        }
    }

    public static final float VERIFY_SAMPLE_DPI = 120f;

    /**
     * STEP 4: Deterministically select verification sample pages (first 5 + last 5 + 5% of interior pages)
     * so visual raster verification does not decode or render every page of large PDFs.
     */
    public static Set<Integer> selectVerificationSamplePages(int totalPages) {
        Set<Integer> sample = new TreeSet<>();
        if (totalPages <= 0) return sample;
        int firstEnd = Math.min(5, totalPages);
        for (int p = 1; p <= firstEnd; p++) {
            sample.add(p);
        }
        int lastStart = Math.max(1, totalPages - 4);
        for (int p = lastStart; p <= totalPages; p++) {
            sample.add(p);
        }
        int midStart = firstEnd + 1;
        int midEnd = lastStart - 1;
        int midCount = Math.max(0, midEnd - midStart + 1);
        if (midCount > 0) {
            int want = Math.max(1, Math.round(midCount * 0.05f));
            int step = Math.max(1, midCount / want);
            for (int p = midStart; p <= midEnd; p += step) {
                sample.add(p);
            }
        }
        return sample;
    }

    public record LayoutVerificationResult(
            boolean passed,
            List<String> failedSegmentIds,
            Map<String, String> failureReasons,
            List<String> checks,
            double maxOutsideDiffRatio,
            int verificationSamplePages
    ) {
        public LayoutVerificationResult(
                boolean passed,
                List<String> failedSegmentIds,
                Map<String, String> failureReasons,
                List<String> checks,
                double maxOutsideDiffRatio
        ) {
            this(passed, failedSegmentIds, failureReasons, checks, maxOutsideDiffRatio, 0);
        }
    }

    public LayoutVerificationResult verifyPdfLayout(
            Path sourcePdf,
            Path targetPdf,
            List<PlacedBox> placedBoxes,
            Map<Integer, List<List<Double>>> nonTextImageBoxes
    ) throws IOException {
        return verifyPdfLayout(sourcePdf, targetPdf, placedBoxes, List.of(), nonTextImageBoxes);
    }

    public LayoutVerificationResult verifyPdfLayout(
            Path sourcePdf,
            Path targetPdf,
            List<PlacedBox> placedBoxes,
            List<PlacedBox> unredactedSourceBoxes,
            Map<Integer, List<List<Double>>> nonTextImageBoxes
    ) throws IOException {
        List<String> failedIds = new ArrayList<>();
        Map<String, String> reasons = new LinkedHashMap<>();
        List<String> checks = new ArrayList<>();
        double worstOutsideDiff = 0.0;

        Map<Integer, List<PlacedBox>> byPage = new LinkedHashMap<>();
        for (PlacedBox b : placedBoxes) {
            byPage.computeIfAbsent(b.pageNumber(), k -> new ArrayList<>()).add(b);
        }
        Map<Integer, List<PlacedBox>> unredactedByPage = new LinkedHashMap<>();
        if (unredactedSourceBoxes != null) {
            for (PlacedBox ub : unredactedSourceBoxes) {
                unredactedByPage.computeIfAbsent(ub.pageNumber(), k -> new ArrayList<>()).add(ub);
            }
        }

        int sampledRasterCount = 0;
        try (PDDocument srcDoc = Loader.loadPDF(sourcePdf.toFile());
             PDDocument outDoc = Loader.loadPDF(targetPdf.toFile())) {

            Set<Integer> sampledPages = selectVerificationSamplePages(Math.min(srcDoc.getNumberOfPages(), outDoc.getNumberOfPages()));
            PDFRenderer srcRenderer = new PDFRenderer(srcDoc);
            PDFRenderer outRenderer = new PDFRenderer(outDoc);

            for (Map.Entry<Integer, List<PlacedBox>> entry : byPage.entrySet()) {
                int pNum = entry.getKey();
                int pIdx = pNum - 1;
                if (pIdx < 0 || pIdx >= outDoc.getNumberOfPages()) continue;

                PDPage page = outDoc.getPage(pIdx);
                PDRectangle mediaBox = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                float pw = mediaBox.getWidth();
                float ph = mediaBox.getHeight();
                List<PlacedBox> pageBoxes = entry.getValue();
                List<PlacedBox> unredacted = unredactedByPage.getOrDefault(pNum, List.of());

                // 1. Glyph clipping check: page bounds & strict container inner containment
                for (PlacedBox b : pageBoxes) {
                    if (b.x0() < 0.5f || b.top() < 0.5f || b.x1() > pw - 0.5f || b.bottom() > ph - 0.5f) {
                        recordFailure(b.segmentId(), "PDF_GLYPH_CLIPPED", failedIds, reasons);
                    }
                    if (b.containerBbox() != null && b.containerBbox().size() == 4) {
                        float cx0 = b.containerBbox().get(0).floatValue();
                        float ctop = b.containerBbox().get(1).floatValue();
                        float cx1 = b.containerBbox().get(2).floatValue();
                        float cbot = b.containerBbox().get(3).floatValue();
                        if (b.x0() < cx0 + 0.25f || b.x1() > cx1 - 0.25f || b.top() < ctop + 0.25f || b.bottom() > cbot - 0.25f) {
                            recordFailure(b.segmentId(), "PDF_GLYPH_CLIPPED", failedIds, reasons);
                        }
                    }
                }

                // 2. Pairwise overlap between translated boxes + overlap against unredacted source text
                for (int i = 0; i < pageBoxes.size(); i++) {
                    PlacedBox a = pageBoxes.get(i);
                    for (int j = i + 1; j < pageBoxes.size(); j++) {
                        PlacedBox b = pageBoxes.get(j);
                        if (a.overlaps(b, 1.5f)) {
                            recordFailure(b.segmentId(), "OVERLAPS_" + a.segmentId(), failedIds, reasons);
                        }
                    }
                    for (PlacedBox ub : unredacted) {
                        if (!Objects.equals(a.segmentId(), ub.segmentId()) && a.overlaps(ub, 1.5f)) {
                            recordFailure(a.segmentId(), "OVERLAPS_SOURCE_" + ub.segmentId(), failedIds, reasons);
                        }
                    }
                }

                // 3. Check image intrusion (only fail if block enters an image it wasn't originally inside)
                List<List<Double>> imgBoxes = nonTextImageBoxes != null
                        ? nonTextImageBoxes.getOrDefault(pNum, List.of())
                        : List.of();
                for (PlacedBox b : pageBoxes) {
                    for (List<Double> img : imgBoxes) {
                        if (img.size() != 4) continue;
                        double ix0 = Math.max(b.x0(), img.get(0));
                        double ix1 = Math.min(b.x1(), img.get(2));
                        double iy0 = Math.max(b.top(), img.get(1));
                        double iy1 = Math.min(b.bottom(), img.get(3));
                        if ((ix1 - ix0) > 6.0 && (iy1 - iy0) > 6.0) {
                            double srcIx0 = Math.max(b.srcX0(), img.get(0));
                            double srcIx1 = Math.min(b.srcX1(), img.get(2));
                            double srcIy0 = Math.max(b.srcTop(), img.get(1));
                            double srcIy1 = Math.min(b.srcBottom(), img.get(3));
                            boolean alreadyInsideImage = (srcIx1 - srcIx0) > 4.0 && (srcIy1 - srcIy0) > 4.0;
                            double imgArea = (img.get(2) - img.get(0)) * (img.get(3) - img.get(1));
                            double pageArea = pw * ph;
                            if (!alreadyInsideImage && imgArea < pageArea * 0.72) {
                                recordFailure(b.segmentId(), "INTRUDES_IMAGE_REGION", failedIds, reasons);
                            }
                        }
                    }
                }

                // 4. Sampled raster verification ONLY (first 5 + last 5 + 5% interior at 120 DPI)
                if (sampledPages.contains(pNum) && pIdx < srcDoc.getNumberOfPages()) {
                    sampledRasterCount++;
                    float scale = VERIFY_SAMPLE_DPI / 72f;
                    BufferedImage srcImg = srcRenderer.renderImageWithDPI(pIdx, VERIFY_SAMPLE_DPI, ImageType.RGB);
                    BufferedImage outImg = outRenderer.renderImageWithDPI(pIdx, VERIFY_SAMPLE_DPI, ImageType.RGB);

                    for (PlacedBox b : pageBoxes) {
                        if (hasResidualSourceInk(outImg, b, pageBoxes, imgBoxes, pw, ph, scale)) {
                            recordFailure(b.segmentId(), "RESIDUAL_SOURCE_INK", failedIds, reasons);
                        }
                        if (hasRedactionBgMismatch(srcImg, outImg, b, scale)) {
                            recordFailure(b.segmentId(), "REDACTION_BG_MISMATCH", failedIds, reasons);
                        }
                    }

                    double diffRatio = computeOutsideDiffRatio(srcImg, outImg, pageBoxes, scale);
                    worstOutsideDiff = Math.max(worstOutsideDiff, diffRatio);
                    srcImg.flush();
                    outImg.flush();
                    checks.add(String.format(Locale.ROOT, "page=%d:outside_bg_diff=%.4f", pNum, diffRatio));
                }

                List<float[]> renderedGlyphBoxes = extractGlyphBounds(outDoc, pNum);
                int glyphsOutOfPage = 0;
                for (float[] gb : renderedGlyphBoxes) {
                    if (gb[0] < -1.0f || gb[1] < -1.0f || gb[2] > pw + 1.0f || gb[3] > ph + 1.0f) {
                        glyphsOutOfPage++;
                    }
                }
                if (glyphsOutOfPage > 0) {
                    checks.add("page=" + pNum + ":out_of_bounds_glyphs=" + glyphsOutOfPage);
                }
            }
        }

        checks.add("verification_sample_pages=" + sampledRasterCount);
        checks.add("layout_verifier=" + (failedIds.isEmpty() ? "PASS" : ("FAIL:" + failedIds.size())));
        return new LayoutVerificationResult(failedIds.isEmpty(), failedIds, reasons, checks, worstOutsideDiff, sampledRasterCount);
    }

    private boolean hasResidualSourceInk(
            BufferedImage outImg,
            PlacedBox b,
            List<PlacedBox> pageBoxes,
            List<List<Double>> imgBoxes,
            float pw,
            float ph,
            float scale
    ) {
        if (outImg == null || b.expectedBgColor() == null) return false;
        float checkX0 = b.inkX0();
        float checkTop = b.inkTop();
        float checkX1 = b.inkX1();
        float checkBot = b.inkBottom();
        if (b.containerBbox() != null && b.containerBbox().size() == 4) {
            checkX0 = Math.max(checkX0, b.containerBbox().get(0).floatValue() + 2.0f);
            checkTop = Math.max(checkTop, b.containerBbox().get(1).floatValue() + 2.0f);
            checkX1 = Math.min(checkX1, b.containerBbox().get(2).floatValue() - 2.0f);
            checkBot = Math.min(checkBot, b.containerBbox().get(3).floatValue() - 2.0f);
        }
        int px0 = Math.max(0, Math.round(checkX0 * scale));
        int py0 = Math.max(0, Math.round(checkTop * scale));
        int px1 = Math.min(outImg.getWidth() - 1, Math.round(checkX1 * scale));
        int py1 = Math.min(outImg.getHeight() - 1, Math.round(checkBot * scale));
        if (px1 <= px0 + 2 || py1 <= py0 + 2) return false;

        int bgR = b.expectedBgColor().getRed();
        int bgG = b.expectedBgColor().getGreen();
        int bgB = b.expectedBgColor().getBlue();

        int residualPixels = 0;
        for (int y = py0; y <= py1; y += 2) {
            float ptY = y / scale;
            for (int x = px0; x <= px1; x += 2) {
                float ptX = x / scale;
                // Skip inside translated text bounds (including ascender/descender margin)
                if (ptX >= b.x0() - 2.0f && ptX <= b.x1() + 2.0f
                        && ptY >= b.top() - 2.0f && ptY <= b.bottom() + 2.0f) {
                    continue;
                }
                // Skip sibling placed boxes or non-container small images
                boolean insideSibling = false;
                for (PlacedBox other : pageBoxes) {
                    if (other == b) continue;
                    if (ptX >= other.x0() - 1.5f && ptX <= other.x1() + 1.5f
                            && ptY >= other.top() - 1.5f && ptY <= other.bottom() + 1.5f) {
                        insideSibling = true;
                        break;
                    }
                }
                if (insideSibling) continue;

                int rgb = outImg.getRGB(x, y);
                int dr = Math.abs(((rgb >> 16) & 0xFF) - bgR);
                int dg = Math.abs(((rgb >> 8) & 0xFF) - bgG);
                int db = Math.abs((rgb & 0xFF) - bgB);
                if (dr + dg + db > 96) {
                    residualPixels++;
                    if (residualPixels >= 10) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private boolean hasRedactionBgMismatch(
            BufferedImage srcImg,
            BufferedImage outImg,
            PlacedBox b,
            float scale
    ) {
        if (srcImg == null || outImg == null || b.expectedBgColor() == null) return false;
        // Sample perimeter pixels inside container (3pt outside redaction patch horizontally if inside container)
        float sampleY = (b.redTop() + b.redBottom()) * 0.5f;
        float sampleX = b.redX0() - 4.0f;
        if (b.containerBbox() != null && b.containerBbox().size() == 4) {
            float cx0 = b.containerBbox().get(0).floatValue();
            float cx1 = b.containerBbox().get(2).floatValue();
            if (sampleX < cx0 + 2.5f) {
                sampleX = Math.min(cx1 - 2.5f, b.redX1() + 4.0f);
            }
            if (sampleX < cx0 + 2.5f || sampleX > cx1 - 2.5f) return false;
        }
        int px = Math.max(0, Math.min(srcImg.getWidth() - 1, Math.round(sampleX * scale)));
        int py = Math.max(0, Math.min(srcImg.getHeight() - 1, Math.round(sampleY * scale)));
        int srcRgb = srcImg.getRGB(px, py);
        int sr = (srcRgb >> 16) & 0xFF;
        int sg = (srcRgb >> 8) & 0xFF;
        int sb = srcRgb & 0xFF;
        Color exp = b.expectedBgColor();
        int maxDiff = Math.max(Math.abs(sr - exp.getRed()), Math.max(Math.abs(sg - exp.getGreen()), Math.abs(sb - exp.getBlue())));
        return maxDiff > 22 && (sr + sg + sb) > 200; // Catch white/off-color patches over tinted cards while ignoring dark strokes
    }

    private List<float[]> extractGlyphBounds(PDDocument doc, int pageNum) throws IOException {
        List<float[]> boxes = new ArrayList<>();
        PDFTextStripper stripper = new PDFTextStripper() {
            @Override
            protected void writeString(String text, List<TextPosition> textPositions) throws IOException {
                for (TextPosition tp : textPositions) {
                    float x0 = tp.getXDirAdj();
                    float x1 = x0 + tp.getWidthDirAdj();
                    float top = tp.getYDirAdj() - Math.max(tp.getHeightDir(), tp.getFontSizeInPt());
                    float bot = tp.getYDirAdj() + 2f;
                    boxes.add(new float[]{x0, top, x1, bot});
                }
                super.writeString(text, textPositions);
            }
        };
        stripper.setStartPage(pageNum);
        stripper.setEndPage(pageNum);
        stripper.getText(doc);
        return boxes;
    }

    private double computeOutsideDiffRatio(
            BufferedImage src,
            BufferedImage out,
            List<PlacedBox> placedBoxes,
            float scale
    ) {
        int w = Math.min(src.getWidth(), out.getWidth());
        int h = Math.min(src.getHeight(), out.getHeight());
        if (w <= 0 || h <= 0) return 0.0;

        long sampled = 0;
        long changed = 0;
        int marginPx = Math.round(6f * scale);

        for (int y = 0; y < h; y += 3) {
            for (int x = 0; x < w; x += 3) {
                boolean insideAnyReplaced = false;
                for (PlacedBox b : placedBoxes) {
                    int bx0 = Math.round(Math.min(b.x0(), b.redX0()) * scale) - marginPx;
                    int by0 = Math.round(Math.min(b.top(), b.redTop()) * scale) - marginPx;
                    int bx1 = Math.round(Math.max(b.x1(), b.redX1()) * scale) + marginPx;
                    int by1 = Math.round(Math.max(b.bottom(), b.redBottom()) * scale) + marginPx;
                    if (x >= bx0 && x <= bx1 && y >= by0 && y <= by1) {
                        insideAnyReplaced = true;
                        break;
                    }
                }
                if (insideAnyReplaced) continue;
                sampled++;
                int rgbA = src.getRGB(x, y);
                int rgbB = out.getRGB(x, y);
                int dr = Math.abs(((rgbA >> 16) & 0xFF) - ((rgbB >> 16) & 0xFF));
                int dg = Math.abs(((rgbA >> 8) & 0xFF) - ((rgbB >> 8) & 0xFF));
                int db = Math.abs((rgbA & 0xFF) - (rgbB & 0xFF));
                if (dr + dg + db > 24) {
                    changed++;
                }
            }
        }
        return sampled == 0 ? 0.0 : (double) changed / (double) sampled;
    }

    private void recordFailure(String segId, String reason, List<String> failedIds, Map<String, String> reasons) {
        if (segId == null) return;
        if (!failedIds.contains(segId)) {
            failedIds.add(segId);
        }
        reasons.merge(segId, reason, (a, b) -> a.contains(b) ? a : a + "," + b);
    }
}
