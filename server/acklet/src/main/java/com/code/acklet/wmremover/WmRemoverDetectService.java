package com.code.acklet.wmremover;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import com.code.acklet.vision.OnnxRuntimeManager;
import com.code.acklet.vision.OpenCvBootstrap;
import com.code.acklet.wmremover.WmRemoverJobDto.DetectedRegion;
import com.code.acklet.wmremover.WmRemoverJobDto.Sensitivity;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.opencv.core.*;
import org.opencv.imgproc.Imgproc;
import org.springframework.stereotype.Component;

import java.nio.FloatBuffer;
import java.util.*;

@Slf4j
@Component
@RequiredArgsConstructor
public class WmRemoverDetectService {

    public static final String PPOCR_DET_MODEL = "ppocr-det.onnx";

    private static final float[] MEAN = {0.485f, 0.456f, 0.406f};
    private static final float[] STD = {0.229f, 0.224f, 0.225f};

    // Precision thresholds (sensitivity kept fixed at High internally)
    private static final float DBNET_PROB_THRESH = 0.34f;
    private static final double MIN_OCR_PEAK_PROB = 0.56;
    private static final double MIN_OCR_CONFIDENCE = 0.85;
    private static final double MIN_EDGE_CONFIDENCE = 0.72;

    private final OnnxRuntimeManager onnxManager;

    private record RoiMetrics(
            int rw,
            int rh,
            double skinRatio,
            double surroundSkinRatio,
            double p90Lap,
            double surroundP90Lap,
            double dirBalance,
            double coherence,
            double fgRatio,
            int compCount,
            int charComps,
            double charHeightCv,
            double hAvgTrans,
            int hMaxTrans,
            double vAvgTrans,
            int vMaxTrans,
            double polarityDominance,
            double fgMeanLum,
            double bgMeanLum,
            double bgStd,
            double fgMaxChannelDiff,
            double deltaMean,
            double deltaCv,
            double surroundStepDiff
    ) {}

    private record TightGlyphResult(
            int x,
            int y,
            int w,
            int h,
            RoiMetrics metrics
    ) {}

    private record EdgeCandidate(
            int x,
            int y,
            int w,
            int h,
            int rawW,
            int rawH,
            double confidence,
            boolean inPerimeter
    ) {}

    public List<DetectedRegion> detectWatermarks(Mat bgrImage, Mat templateBgr, boolean useOcr, Sensitivity _ignoredSensitivity) {
        OpenCvBootstrap.ensureLoaded();
        int origW = bgrImage.cols();
        int origH = bgrImage.rows();
        List<DetectedRegion> candidates = new ArrayList<>();

        if (templateBgr != null && !templateBgr.empty()) {
            candidates.addAll(detectByTemplate(bgrImage, templateBgr));
        }

        if (useOcr && onnxManager.isModelAvailable(PPOCR_DET_MODEL)) {
            try {
                candidates.addAll(detectTextWithOcrOnnx(bgrImage));
            } catch (Exception e) {
                log.warn("OCR text detection failed, skipping OCR pass: {}", e.getMessage());
            }
        }

        candidates.addAll(detectByCornerAndOverlayEdges(bgrImage));

        return mergeOverlappingRegions(candidates, origW, origH);
    }

    /**
     * Estimates local background via median filter inside a padded region and extracts
     * glyph-shaped pixel mask for a box (shared by detection tightening and removal masking).
     */
    public static Mat extractGlyphMaskInsideBox(Mat bgrFull, Mat grayFull, Rect box) {
        return extractGlyphMaskInsideBox(bgrFull, grayFull, box, false);
    }

    /**
     * Hysteresis-aware pixel-level glyph extractor:
     * When {@code forRemovalMask} is true, includes anti-aliased faint overlay fringe pixels adjacent to core strokes
     * so semi-transparent letters (even over bright clouds) leave zero residual outline.
     */
    public static Mat extractGlyphMaskInsideBox(Mat bgrFull, Mat grayFull, Rect box, boolean forRemovalMask) {
        int imgW = bgrFull.cols();
        int imgH = bgrFull.rows();
        int bx = Math.max(0, Math.min(imgW - 1, box.x));
        int by = Math.max(0, Math.min(imgH - 1, box.y));
        int bw = Math.max(1, Math.min(imgW - bx, box.width));
        int bh = Math.max(1, Math.min(imgH - by, box.height));

        int pad = Math.max(16, Math.min(64, Math.max(16, Math.min(bw, bh))));
        int px1 = Math.max(0, bx - pad);
        int py1 = Math.max(0, by - pad);
        int px2 = Math.min(imgW, bx + bw + pad);
        int py2 = Math.min(imgH, by + bh + pad);
        int pw = px2 - px1;
        int ph = py2 - py1;

        Mat graySub = new Mat(grayFull, new Rect(px1, py1, pw, ph));
        Mat smallGray = new Mat();
        Mat medSmall = new Mat();
        Mat medFull = new Mat();
        try {
            // Downscale for median filter speed while keeping local cloud contrast & wide stroke erasure balanced
            int spanH = Math.max(12, Math.min(bw, bh));
            double ds = Math.min(1.0, 20.0 / spanH);
            int sw = Math.max(24, (int) Math.round(pw * ds));
            int sh = Math.max(24, (int) Math.round(ph * ds));
            if (sw != pw || sh != ph) {
                Imgproc.resize(graySub, smallGray, new Size(sw, sh), 0, 0, Imgproc.INTER_AREA);
            } else {
                graySub.copyTo(smallGray);
            }

            int ksize = Math.min(25, ((Math.min(sw, sh) - 1) | 1));
            ksize = Math.max(9, (ksize % 2 == 0) ? ksize - 1 : ksize);
            ksize = Math.min(ksize, Math.max(3, ((Math.min(sw, sh) - 1) | 1)));

            Imgproc.medianBlur(smallGray, medSmall, ksize);
            if (sw != pw || sh != ph) {
                Imgproc.resize(medSmall, medFull, new Size(pw, ph), 0, 0, Imgproc.INTER_LINEAR);
            } else {
                medSmall.copyTo(medFull);
            }

            int ox = bx - px1;
            int oy = by - py1;
            Mat roiGray = new Mat(graySub, new Rect(ox, oy, bw, bh));
            Mat roiBg = new Mat(medFull, new Rect(ox, oy, bw, bh));
            Mat bgrSub = new Mat(bgrFull, new Rect(bx, by, bw, bh));

            int n = bw * bh;
            byte[] gArr = new byte[n];
            byte[] bArr = new byte[n];
            byte[] bgrArr = new byte[n * 3];
            roiGray.get(0, 0, gArr);
            roiBg.get(0, 0, bArr);
            bgrSub.get(0, 0, bgrArr);

            roiGray.release();
            roiBg.release();
            bgrSub.release();

            // Estimate robust quiet background MAD around 0-delta
            int[] absDiffs = new int[n];
            for (int i = 0; i < n; i++) {
                absDiffs[i] = Math.abs((gArr[i] & 0xFF) - (bArr[i] & 0xFF));
            }
            int[] sortedAbs = absDiffs.clone();
            Arrays.sort(sortedAbs);
            int p35 = sortedAbs[Math.min(n - 1, (int) (n * 0.35))];
            double cThresh = forRemovalMask
                    ? Math.max(7.0, Math.min(18.0, p35 * 1.9 + 4.0))
                    : Math.max(9.0, Math.min(24.0, p35 * 2.4 + 5.0));

            byte[] lightBin = new byte[n];
            byte[] darkBin = new byte[n];
            int lightCount = 0;
            int darkCount = 0;
            double lightDeltaSum = 0;
            double darkDeltaSum = 0;

            for (int i = 0; i < n; i++) {
                int diff = (gArr[i] & 0xFF) - (bArr[i] & 0xFF);
                if (diff >= cThresh) {
                    lightBin[i] = (byte) 255;
                    lightCount++;
                    lightDeltaSum += diff;
                } else if (-diff >= cThresh) {
                    darkBin[i] = (byte) 255;
                    darkCount++;
                    darkDeltaSum += -diff;
                } else {
                    // Check chroma difference for color watermarks on isoluminant gray backgrounds
                    int p = i * 3;
                    int cb = bgrArr[p] & 0xFF;
                    int cg = bgrArr[p + 1] & 0xFF;
                    int cr = bgrArr[p + 2] & 0xFF;
                    int maxC = Math.max(cb, Math.max(cg, cr));
                    int minC = Math.min(cb, Math.min(cg, cr));
                    if (maxC - minC >= 38 && Math.abs(diff) >= 4.0) {
                        if (diff >= 0) {
                            lightBin[i] = (byte) 255;
                            lightCount++;
                            lightDeltaSum += (maxC - minC) * 0.5;
                        } else {
                            darkBin[i] = (byte) 255;
                            darkCount++;
                            darkDeltaSum += (maxC - minC) * 0.5;
                        }
                    }
                }
            }

            boolean pickLight = (lightCount * (lightCount > 0 ? (lightDeltaSum / lightCount) : 0))
                    >= (darkCount * (darkCount > 0 ? (darkDeltaSum / darkCount) : 0));
            byte[] chosen = pickLight ? lightBin : darkBin;

            Mat outMask = new Mat(bh, bw, CvType.CV_8UC1);
            outMask.put(0, 0, chosen);

            // Clean single-pixel noise speckles without closing letters into a solid block
            Mat labels = new Mat();
            Mat stats = new Mat();
            Mat centroids = new Mat();
            try {
                int numComp = Imgproc.connectedComponentsWithStats(outMask, labels, stats, centroids, 8, CvType.CV_32S);
                int[] labelArr = new int[n];
                labels.get(0, 0, labelArr);
                boolean[] keepComp = new boolean[numComp];
                int minCompArea = Math.max(4, (bw * bh) / 1600);
                int[] row = new int[5];
                for (int c = 1; c < numComp; c++) {
                    stats.get(c, 0, row);
                    int area = row[Imgproc.CC_STAT_AREA];
                    int cw = row[Imgproc.CC_STAT_WIDTH];
                    int ch = row[Imgproc.CC_STAT_HEIGHT];
                    // Reject tiny isolated noise dots and full-width horizontal horizon stripes
                    if (area >= minCompArea && !(cw > bw * 0.88 && ch <= Math.max(4, bh * 0.14))) {
                        keepComp[c] = true;
                    }
                }
                for (int i = 0; i < n; i++) {
                    int lbl = labelArr[i];
                    chosen[i] = (lbl > 0 && lbl < numComp && keepComp[lbl]) ? (byte) 255 : (byte) 0;
                }
                outMask.put(0, 0, chosen);
            } finally {
                labels.release();
                stats.release();
                centroids.release();
            }
            return outMask;
        } finally {
            graySub.release();
            smallGray.release();
            medSmall.release();
            medFull.release();
        }
    }

    /**
     * Text watermark detection using PaddleOCR DBNet ONNX (fixed High internal sensitivity),
     * strict glyph/uniform-tone/texture filtering, native-document rejection, and tight glyph-box trimming.
     */
    private List<DetectedRegion> detectTextWithOcrOnnx(Mat bgrImage) throws Exception {
        int origW = bgrImage.cols();
        int origH = bgrImage.rows();

        int maxSide = 960;
        double scale = Math.min(1.0, (double) maxSide / Math.max(origW, origH));
        int targetW = Math.max(32, ((int) Math.round(origW * scale) / 32) * 32);
        int targetH = Math.max(32, ((int) Math.round(origH * scale) / 32) * 32);

        Mat resized = new Mat();
        Mat rgb = new Mat();
        Mat origGray = new Mat();
        try {
            Imgproc.resize(bgrImage, resized, new Size(targetW, targetH), 0, 0, Imgproc.INTER_LINEAR);
            Imgproc.cvtColor(resized, rgb, Imgproc.COLOR_BGR2RGB);
            Imgproc.cvtColor(bgrImage, origGray, Imgproc.COLOR_BGR2GRAY);

            int hw = targetW * targetH;
            byte[] bytes = new byte[hw * 3];
            rgb.get(0, 0, bytes);
            float[] chw = new float[3 * hw];
            for (int i = 0; i < hw; i++) {
                int base = i * 3;
                chw[i] = ((bytes[base] & 0xFF) / 255.0f - MEAN[0]) / STD[0];
                chw[hw + i] = ((bytes[base + 1] & 0xFF) / 255.0f - MEAN[1]) / STD[1];
                chw[2 * hw + i] = ((bytes[base + 2] & 0xFF) / 255.0f - MEAN[2]) / STD[2];
            }

            OrtSession session = onnxManager.getSession(PPOCR_DET_MODEL);
            OrtEnvironment env = onnxManager.getEnvironment();
            String inputName = session.getInputNames().iterator().next();
            long[] shape = new long[]{1, 3, targetH, targetW};

            try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(chw), shape);
                 OrtSession.Result result = session.run(Map.of(inputName, tensor))) {
                float[][][][] prob4d = (float[][][][]) result.get(0).getValue();

                Mat binMask = new Mat(targetH, targetW, CvType.CV_8UC1);
                byte[] binData = new byte[hw];
                for (int y = 0; y < targetH; y++) {
                    float[] row = prob4d[0][0][y];
                    for (int x = 0; x < targetW; x++) {
                        binData[y * targetW + x] = row[x] >= DBNET_PROB_THRESH ? (byte) 255 : (byte) 0;
                    }
                }
                binMask.put(0, 0, binData);

                Mat dilKernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(5, 3));
                Mat dilated = new Mat();
                Imgproc.dilate(binMask, dilated, dilKernel);
                dilKernel.release();
                binMask.release();

                List<MatOfPoint> contours = new ArrayList<>();
                Mat hierarchy = new Mat();
                Imgproc.findContours(dilated, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE);
                hierarchy.release();
                dilated.release();

                List<DetectedRegion> rawAccepted = new ArrayList<>();
                List<RoiMetrics> acceptedMetrics = new ArrayList<>();
                double sx = (double) origW / targetW;
                double sy = (double) origH / targetH;

                for (MatOfPoint c : contours) {
                    Rect r = Imgproc.boundingRect(c);
                    c.release();
                    if (r.width < 10 || r.height < 6) continue;

                    double maxProb = 0.0;
                    double activeSum = 0.0;
                    int activeCount = 0;
                    int rxEnd = Math.min(targetW, r.x + r.width);
                    int ryEnd = Math.min(targetH, r.y + r.height);
                    for (int py = Math.max(0, r.y); py < ryEnd; py++) {
                        float[] row = prob4d[0][0][py];
                        for (int px = Math.max(0, r.x); px < rxEnd; px++) {
                            float p = row[px];
                            if (p > maxProb) maxProb = p;
                            if (p >= DBNET_PROB_THRESH) {
                                activeSum += p;
                                activeCount++;
                            }
                        }
                    }
                    if (activeCount < 8 || maxProb < MIN_OCR_PEAK_PROB) continue;
                    double activeMeanProb = activeSum / activeCount;

                    int x0 = Math.max(0, (int) Math.floor(r.x * sx) - 4);
                    int y0 = Math.max(0, (int) Math.floor(r.y * sy) - 3);
                    int w0 = Math.min(origW - x0, (int) Math.ceil(r.width * sx) + 8);
                    int h0 = Math.min(origH - y0, (int) Math.ceil(r.height * sy) + 6);
                    if (w0 < 14 || h0 < 8) continue;

                    double areaRatio = (double) (w0 * h0) / (origW * (double) origH);
                    if (areaRatio > 0.45 && w0 <= h0 * 3.5 && h0 <= w0 * 3.5) continue;

                    // Tighten candidate box strictly to verified glyph pixel clusters (also splits stray rock cliffs)
                    List<TightGlyphResult> tightClusters = tightenBoxToGlyphs(bgrImage, origGray, x0, y0, w0, h0);
                    for (TightGlyphResult tg : tightClusters) {
                        if (!isGenuineTextWatermark(tg.x(), tg.y(), tg.w(), tg.h(), origW, origH, tg.metrics(), maxProb)) {
                            continue;
                        }
                        double conf = scoreTextWatermarkBox(tg.x(), tg.y(), tg.w(), tg.h(), origW, origH, maxProb, activeMeanProb, tg.metrics());
                        if (conf >= MIN_OCR_CONFIDENCE) {
                            rawAccepted.add(new DetectedRegion(tg.x(), tg.y(), tg.w(), tg.h(), conf, "ocr"));
                            acceptedMetrics.add(tg.metrics());
                        }
                    }
                }

                // Filter out aligned multi-line native document body text (not overlaid watermarks)
                return filterOutNativeDocumentParagraphs(rawAccepted, acceptedMetrics, origW, origH);
            }
        } finally {
            resized.release();
            rgb.release();
            origGray.release();
        }
    }

    /**
     * Tightens an OCR box to the actual foreground glyph pixels and splits wide gaps
     * so adjacent non-watermark rocks/edges are not merged into the watermark box.
     */
    private List<TightGlyphResult> tightenBoxToGlyphs(Mat bgrFull, Mat grayFull, int x0, int y0, int w0, int h0) {
        int imgW = bgrFull.cols();
        int imgH = bgrFull.rows();
        // Horizontal pad recovers edge-clipped glyphs like 'C'; downward bias recovers descenders (p, y, g, q) clipped by DBNet
        int probePadX = Math.max(8, Math.min(115, h0));
        int probePadTop = Math.max(4, Math.min(24, h0 / 4));
        int probePadBot = Math.max(6, Math.min(36, (int) Math.round(h0 * 0.45)));
        int px = Math.max(0, x0 - probePadX);
        int py = Math.max(0, y0 - probePadTop);
        int pw = Math.min(imgW - px, w0 + (x0 - px) + probePadX);
        int ph = Math.min(imgH - py, h0 + (y0 - py) + probePadBot);

        Mat glyphMask = extractGlyphMaskInsideBox(bgrFull, grayFull, new Rect(px, py, pw, ph));
        Mat labels = new Mat();
        Mat stats = new Mat();
        Mat centroids = new Mat();
        try {
            int n = Imgproc.connectedComponentsWithStats(glyphMask, labels, stats, centroids, 8, CvType.CV_32S);
            record GlyphBox(int x, int y, int w, int h, int area, double meanLum) {}
            List<GlyphBox> comps = new ArrayList<>();

            byte[] grayArr = new byte[pw * ph];
            Mat graySub = new Mat(grayFull, new Rect(px, py, pw, ph));
            graySub.get(0, 0, grayArr);
            graySub.release();
            int[] labelArr = new int[pw * ph];
            labels.get(0, 0, labelArr);

            int minGlyphH = Math.max(6, (int) Math.round(h0 * 0.22));
            int[] row = new int[5];
            for (int c = 1; c < n; c++) {
                stats.get(c, 0, row);
                int cx = row[Imgproc.CC_STAT_LEFT];
                int cy = row[Imgproc.CC_STAT_TOP];
                int cw = row[Imgproc.CC_STAT_WIDTH];
                int ch = row[Imgproc.CC_STAT_HEIGHT];
                int area = row[Imgproc.CC_STAT_AREA];
                if (ch < minGlyphH && area < minGlyphH * minGlyphH) continue;
                if (area < 6) continue;
                // Compute component mean luminance for tone uniformity clustering
                double sum = 0;
                int cnt = 0;
                for (int yy = cy; yy < cy + ch; yy++) {
                    for (int xx = cx; xx < cx + cw; xx++) {
                        int idx = yy * pw + xx;
                        if (labelArr[idx] == c) {
                            sum += (grayArr[idx] & 0xFF);
                            cnt++;
                        }
                    }
                }
                double meanLum = cnt > 0 ? sum / cnt : 128.0;
                comps.add(new GlyphBox(px + cx, py + cy, cw, ch, area, meanLum));
            }

            if (comps.size() < 2) {
                RoiMetrics fallbackM = analyzeCandidateRoi(bgrFull, grayFull, x0, y0, w0, h0);
                return List.of(new TightGlyphResult(x0, y0, w0, h0, fallbackM));
            }

            // Focus on components inside original OCR box first to anchor dominant glyph height & tone
            List<GlyphBox> coreComps = comps.stream()
                    .filter(g -> g.x() + g.w() > x0 && g.x() < x0 + w0 && g.h() >= minGlyphH)
                    .sorted(Comparator.comparingInt(GlyphBox::h))
                    .toList();
            if (coreComps.isEmpty()) coreComps = comps;

            double medianH = coreComps.get(coreComps.size() / 2).h();
            List<GlyphBox> sortedByLum = coreComps.stream().sorted(Comparator.comparingDouble(GlyphBox::meanLum)).toList();
            double medianLum = sortedByLum.get(sortedByLum.size() / 2).meanLum();

            // Keep components consistent with glyph height and overlay tone, sorted left-to-right
            List<GlyphBox> valid = new ArrayList<>();
            for (GlyphBox g : comps) {
                boolean nearOriginal = (g.x() + g.w() >= x0 - 10 && g.x() <= x0 + w0 + 10)
                        || (g.y() + g.h() >= y0 - 8 && g.y() <= y0 + h0 + 8 && Math.abs(g.h() - medianH) <= medianH * 0.42);
                if (!nearOriginal) continue;
                boolean plausibleH = g.h() >= Math.max(5, medianH * 0.35) && g.h() <= Math.max(h0, medianH * 1.65);
                boolean toneAligned = Math.abs(g.meanLum() - medianLum) <= 78.0;
                if (plausibleH && toneAligned) {
                    valid.add(g);
                }
            }
            if (valid.size() < 2) {
                RoiMetrics fallbackM = analyzeCandidateRoi(bgrFull, grayFull, x0, y0, w0, h0);
                return List.of(new TightGlyphResult(x0, y0, w0, h0, fallbackM));
            }

            valid.sort(Comparator.comparingInt(GlyphBox::x));
            int maxGap = Math.max(24, (int) Math.round(medianH * 1.55));
            List<List<GlyphBox>> clusters = new ArrayList<>();
            List<GlyphBox> current = new ArrayList<>();
            int clusterRight = valid.get(0).x() + valid.get(0).w();
            for (GlyphBox g : valid) {
                if (!current.isEmpty() && g.x() - clusterRight > maxGap) {
                    clusters.add(current);
                    current = new ArrayList<>();
                }
                current.add(g);
                clusterRight = Math.max(clusterRight, g.x() + g.w());
            }
            if (!current.isEmpty()) clusters.add(current);

            List<TightGlyphResult> results = new ArrayList<>();
            int pad = 2;
            for (List<GlyphBox> cl : clusters) {
                if (cl.size() < 2) continue;
                int minX = Integer.MAX_VALUE, minY = Integer.MAX_VALUE, maxX = 0, maxY = 0;
                for (GlyphBox g : cl) {
                    minX = Math.min(minX, g.x());
                    minY = Math.min(minY, g.y());
                    maxX = Math.max(maxX, g.x() + g.w());
                    maxY = Math.max(maxY, g.y() + g.h());
                }
                int tx = Math.max(0, minX - pad);
                int ty = Math.max(0, minY - pad);
                int tw = Math.min(imgW - tx, (maxX - tx) + pad);
                int th = Math.min(imgH - ty, (maxY - ty) + pad);
                if (tw < 14 || th < 8) continue;
                RoiMetrics metrics = analyzeCandidateRoi(bgrFull, grayFull, tx, ty, tw, th);
                results.add(new TightGlyphResult(tx, ty, tw, th, metrics));
            }
            return results;
        } finally {
            glyphMask.release();
            labels.release();
            stats.release();
            centroids.release();
        }
    }

    /**
     * All Part 1 precision filters for OCR watermark candidates:
     * 1) Text geometry (aspect ratio, char height, repeated strokes, char height uniformity)
     * 2) Consistent color/brightness difference from local background (uniform overlay tone)
     * 3) Random high-frequency texture rejection (rocks/clouds/sea foam)
     * 4) Portrait skin/facial protection
     */
    private boolean isGenuineTextWatermark(
            int x, int y, int w, int h, int imgW, int imgH, RoiMetrics m, double maxProb
    ) {
        // 1. Plausible text geometry
        double aspect = w >= h ? (double) w / h : (double) h / w;
        if (aspect < 1.15) return false;
        int minTextH = Math.max(9, (int) Math.round(imgH * 0.014));
        int maxTextH = Math.max(36, (int) Math.round(imgH * 0.42));
        int spanH = w >= h ? h : w;
        if (spanH < minTextH || spanH > maxTextH) return false;

        if (m.p90Lap() < 24.0) return false;
        int maxTrans = Math.max(m.hMaxTrans(), m.vMaxTrans());
        double primaryAvgTrans = (m.rh() > m.rw() * 1.35) ? m.vAvgTrans() : m.hAvgTrans();
        if (maxTrans < 5 || m.charComps() < 2 || (primaryAvgTrans < 2.6 && m.charComps() < 3)) {
            return false;
        }
        // Reject single monotonic step-edges
        if (m.coherence() > 0.65 && m.charComps() < 3) {
            return false;
        }

        // 2. Consistent brightness/color delta vs local background (real overlays have single dominant polarity)
        double lapLift = m.p90Lap() / Math.max(4.0, m.surroundP90Lap());
        boolean crispHighContrastTextOverRipples = maxProb >= 0.88 && lapLift >= 2.5
                && m.charComps() >= 4 && m.charHeightCv() <= 0.35
                && m.deltaMean() >= 25.0 && m.deltaCv() <= 0.45 && m.polarityDominance() >= 0.52;
        if (m.polarityDominance() < 0.60 && !crispHighContrastTextOverRipples) {
            return false;
        }
        if (m.deltaMean() < 9.0) {
            return false;
        }

        // 3. Reject random high-frequency background textures (rocks, stormy sea spray, patchy clouds)
        boolean heavilyTexturedSurround = m.surroundP90Lap() >= 20.0;
        if (heavilyTexturedSurround && lapLift < 1.50 && m.polarityDominance() < 0.72) {
            return false;
        }
        if (m.charHeightCv() > 0.56 && m.polarityDominance() < 0.74) {
            return false;
        }
        if (m.deltaCv() > 0.78 && m.polarityDominance() < 0.72 && heavilyTexturedSurround) {
            return false;
        }

        // 4. Portrait / skin-tone protection
        if (m.skinRatio() >= 0.20 || m.surroundSkinRatio() >= 0.28) {
            boolean tooNoisyForText = m.compCount() > m.charComps() * 2 + 3;
            if (maxProb < 0.72 || maxTrans < 8 || m.charComps() < 3 || tooNoisyForText
                    || m.p90Lap() < 48.0 || m.coherence() > 0.48) {
                return false;
            }
        }
        return true;
    }

    /**
     * Suppresses aligned multi-line opaque dark body paragraphs printed on plain clean white paper
     * (native document pages without overlay watermarks), while preserving colored or semi-transparent
     * watermarks stamped over documents.
     */
    private List<DetectedRegion> filterOutNativeDocumentParagraphs(
            List<DetectedRegion> regions, List<RoiMetrics> metricsList, int imgW, int imgH
    ) {
        if (regions.size() < 4) return regions;

        List<Integer> docLineIdx = new ArrayList<>();
        for (int i = 0; i < regions.size(); i++) {
            DetectedRegion r = regions.get(i);
            RoiMetrics m = metricsList.get(i);
            boolean opaqueDarkOnCleanPaper =
                    m.bgMeanLum() > 205.0
                    && m.fgMeanLum() < m.bgMeanLum() - 35.0
                    && m.bgStd() < 16.0
                    && m.fgMaxChannelDiff() < 35.0
                    && r.height() <= imgH * 0.12
                    && r.width() >= r.height() * 2.5;
            if (opaqueDarkOnCleanPaper) {
                docLineIdx.add(i);
            }
        }

        if (docLineIdx.size() < 4) return regions;

        // Confirm left/column alignment and similar line height across stacked document body rows
        List<Integer> aligned = new ArrayList<>();
        for (int idx : docLineIdx) {
            DetectedRegion a = regions.get(idx);
            int matches = 0;
            for (int otherIdx : docLineIdx) {
                if (idx == otherIdx) continue;
                DetectedRegion b = regions.get(otherIdx);
                boolean similarH = Math.abs(a.height() - b.height()) <= Math.max(8, a.height() * 0.45);
                boolean leftAligned = Math.abs(a.x() - b.x()) <= Math.max(24, imgW * 0.05);
                if (similarH && leftAligned) matches++;
            }
            if (matches >= 2) aligned.add(idx);
        }

        if (aligned.size() < 4) return regions;
        Set<Integer> drop = new HashSet<>(aligned);
        List<DetectedRegion> filtered = new ArrayList<>(regions.size());
        for (int i = 0; i < regions.size(); i++) {
            if (!drop.contains(i)) filtered.add(regions.get(i));
        }
        return filtered;
    }

    /**
     * Template match for fixed logos/watermarks across images.
     */
    private List<DetectedRegion> detectByTemplate(Mat bgrImage, Mat templateBgr) {
        if (templateBgr.cols() >= bgrImage.cols() || templateBgr.rows() >= bgrImage.rows()) {
            return Collections.emptyList();
        }
        Mat grayImg = new Mat();
        Mat grayTpl = new Mat();
        Mat res = new Mat();
        try {
            Imgproc.cvtColor(bgrImage, grayImg, Imgproc.COLOR_BGR2GRAY);
            Imgproc.cvtColor(templateBgr, grayTpl, Imgproc.COLOR_BGR2GRAY);
            Imgproc.matchTemplate(grayImg, grayTpl, res, Imgproc.TM_CCOEFF_NORMED);

            double minScore = 0.72;
            List<DetectedRegion> hits = new ArrayList<>();
            int rw = res.cols();
            int rh = res.rows();
            float[] scores = new float[rw * rh];
            res.get(0, 0, scores);
            for (int y = 0; y < rh; y++) {
                for (int x = 0; x < rw; x++) {
                    float sc = scores[y * rw + x];
                    if (sc >= minScore) {
                        hits.add(new DetectedRegion(x, y, templateBgr.cols(), templateBgr.rows(), sc, "template"));
                    }
                }
            }
            return hits;
        } finally {
            grayImg.release();
            grayTpl.release();
            res.release();
        }
    }

    /**
     * Detects high-uniformity corner/tiled overlay marks when OCR does not capture them (e.g., graphic stamps),
     * strictly rejecting rocks, ocean waves, clouds, foliage, and clothing/desk boundaries.
     */
    private List<DetectedRegion> detectByCornerAndOverlayEdges(Mat bgrImage) {
        int w = bgrImage.cols();
        int h = bgrImage.rows();
        int maxWork = 720;
        double scale = Math.min(1.0, (double) maxWork / Math.max(w, h));
        int sw = Math.max(64, (int) Math.round(w * scale));
        int sh = Math.max(64, (int) Math.round(h * scale));

        Mat small = new Mat();
        Mat gray = new Mat();
        Mat topHat = new Mat();
        Mat blackHat = new Mat();
        Mat combined = new Mat();
        Mat rawBin = new Mat();
        Mat closedBin = new Mat();
        try {
            Imgproc.resize(bgrImage, small, new Size(sw, sh), 0, 0, Imgproc.INTER_AREA);
            Imgproc.cvtColor(small, gray, Imgproc.COLOR_BGR2GRAY);

            Mat morphK = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(9, 9));
            Imgproc.morphologyEx(gray, topHat, Imgproc.MORPH_TOPHAT, morphK);
            Imgproc.morphologyEx(gray, blackHat, Imgproc.MORPH_BLACKHAT, morphK);
            morphK.release();

            Core.max(topHat, blackHat, combined);
            Imgproc.threshold(combined, rawBin, 36.0, 255, Imgproc.THRESH_BINARY);

            Mat closeK = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(11, 5));
            Imgproc.morphologyEx(rawBin, closedBin, Imgproc.MORPH_CLOSE, closeK);
            closeK.release();

            List<MatOfPoint> contours = new ArrayList<>();
            Mat hierarchy = new Mat();
            Imgproc.findContours(closedBin, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE);
            hierarchy.release();

            List<EdgeCandidate> validCandidates = new ArrayList<>();
            double invX = (double) w / sw;
            double invY = (double) h / sh;

            for (MatOfPoint c : contours) {
                Rect r = Imgproc.boundingRect(c);
                c.release();
                if (r.width < 18 || r.height < 10) continue;

                double areaFrac = (double) (r.width * r.height) / (sw * (double) sh);
                if (areaFrac > 0.12 || r.width > sw * 0.55 || r.height > sh * 0.25) continue;

                Mat rawSub = new Mat(rawBin, r);
                try {
                    int rawFg = Core.countNonZero(rawSub);
                    double rawFgRatio = (double) rawFg / (r.width * (double) r.height);
                    if (rawFgRatio < 0.06 || rawFgRatio > 0.80) continue;

                    int rawComps = countSignificantComponents(rawSub, 3);
                    if (rawComps == 0) continue;

                    RoiMetrics m = analyzeCandidateRoi(small, gray, r.x, r.y, r.width, r.height);
                    int effectiveComps = Math.max(rawComps, m.compCount());
                    if (!isGenuineOverlayMark(m, effectiveComps, r.width, r.height)) {
                        continue;
                    }

                    double conf = scoreEdgeOverlayBox(m, effectiveComps);
                    if (conf < MIN_EDGE_CONFIDENCE) continue;

                    boolean inPerimeter =
                            r.y < sh * 0.20 ||
                            (r.y + r.height) > sh * 0.80 ||
                            r.x < sw * 0.20 ||
                            (r.x + r.width) > sw * 0.80;

                    int x = Math.max(0, (int) Math.floor(r.x * invX) - 2);
                    int y = Math.max(0, (int) Math.floor(r.y * invY) - 2);
                    int rw = Math.min(w - x, (int) Math.ceil(r.width * invX) + 4);
                    int rh = Math.min(h - y, (int) Math.ceil(r.height * invY) + 4);
                    validCandidates.add(new EdgeCandidate(x, y, rw, rh, r.width, r.height, conf, inPerimeter));
                } finally {
                    rawSub.release();
                }
            }

            List<DetectedRegion> out = new ArrayList<>();
            for (int i = 0; i < validCandidates.size(); i++) {
                EdgeCandidate cand = validCandidates.get(i);
                if (cand.inPerimeter() || hasTiledSiblings(cand, validCandidates, i)) {
                    out.add(new DetectedRegion(cand.x(), cand.y(), cand.w(), cand.h(), cand.confidence(), "edge"));
                }
            }
            return out;
        } finally {
            small.release();
            gray.release();
            topHat.release();
            blackHat.release();
            combined.release();
            rawBin.release();
            closedBin.release();
        }
    }

    /**
     * Strict overlay-edge verification: rejects random rock/cloud/wave texture, bidirectional noise,
     * step edges, and skin regions; admits only uniform-tone multi-stroke marks or crisp emblems.
     */
    private boolean isGenuineOverlayMark(RoiMetrics m, int effectiveComps, int boxW, int boxH) {
        if (m.p90Lap() < 34.0 || m.fgRatio() < 0.05 || m.fgRatio() > 0.68) {
            return false;
        }
        if (m.coherence() > 0.42 || m.dirBalance() < 0.26) {
            return false;
        }
        int maxTrans = Math.max(m.hMaxTrans(), m.vMaxTrans());
        if (maxTrans < 5) {
            return false;
        }

        // Real overlays stand out cleanly on ONE polarity against a smoother surround
        if (m.polarityDominance() < 0.68) {
            return false;
        }
        if (m.deltaMean() < 16.0 || m.deltaCv() > 0.66) {
            return false;
        }
        double lapLift = m.p90Lap() / Math.max(4.0, m.surroundP90Lap());
        // If surrounding area already has rock/foliage texture, require clear glyph lift and uniform height
        if (m.surroundP90Lap() >= 18.0 && (lapLift < 1.85 || m.charHeightCv() > 0.42 || m.polarityDominance() < 0.76)) {
            return false;
        }
        if (m.bgStd() > 36.0 && lapLift < 2.0) {
            return false;
        }

        boolean isMultiComponent = effectiveComps >= 3 && m.charComps() >= 2
                && Math.max(m.hAvgTrans(), m.vAvgTrans()) >= 2.8 && m.charHeightCv() <= 0.48;
        boolean isCompactEmblem = effectiveComps >= 1 && boxW <= 96 && boxH <= 96
                && m.dirBalance() >= 0.44 && m.hMaxTrans() >= 4 && m.vMaxTrans() >= 4
                && m.coherence() <= 0.30 && (m.surroundP90Lap() < 16.0 || lapLift >= 2.1);
        if (!isMultiComponent && !isCompactEmblem) {
            return false;
        }

        if (m.surroundStepDiff() > 55.0 && m.coherence() > 0.32) {
            return false;
        }
        if (m.skinRatio() >= 0.20 || m.surroundSkinRatio() >= 0.25) {
            if (!(m.charComps() >= 5 && maxTrans >= 10 && m.coherence() < 0.25 && m.p90Lap() >= 80.0)) {
                return false;
            }
        }
        return true;
    }

    private boolean hasTiledSiblings(EdgeCandidate cand, List<EdgeCandidate> all, int selfIdx) {
        int matches = 0;
        for (int j = 0; j < all.size(); j++) {
            if (j == selfIdx) continue;
            EdgeCandidate other = all.get(j);
            int maxW = Math.max(cand.rawW(), other.rawW());
            int maxH = Math.max(cand.rawH(), other.rawH());
            boolean sameScale = Math.abs(cand.rawW() - other.rawW()) <= Math.max(8, maxW * 0.22)
                    && Math.abs(cand.rawH() - other.rawH()) <= Math.max(6, maxH * 0.22);
            if (sameScale) {
                matches++;
                if (matches >= 2) return true;
            }
        }
        return false;
    }

    private RoiMetrics analyzeCandidateRoi(Mat bgrFull, Mat grayFull, int x, int y, int w, int h) {
        Rect roiRect = new Rect(x, y, w, h);
        Mat bgrSub = new Mat(bgrFull, roiRect);
        Mat graySub = new Mat(grayFull, roiRect);

        int maxSide = Math.max(w, h);
        int rw = maxSide > 240 ? Math.max(8, (int) Math.round(w * (240.0 / maxSide))) : w;
        int rh = maxSide > 240 ? Math.max(8, (int) Math.round(h * (240.0 / maxSide))) : h;

        Mat bgrRoi = new Mat();
        Mat grayRoi = new Mat();
        Mat ycrcb = new Mat();
        Mat gx = new Mat();
        Mat gy = new Mat();
        Mat gradMag = new Mat();
        Mat lap = new Mat();
        Mat medianBg = new Mat();
        try {
            if (rw != w || rh != h) {
                Imgproc.resize(bgrSub, bgrRoi, new Size(rw, rh), 0, 0, Imgproc.INTER_AREA);
                Imgproc.resize(graySub, grayRoi, new Size(rw, rh), 0, 0, Imgproc.INTER_AREA);
            } else {
                bgrSub.copyTo(bgrRoi);
                graySub.copyTo(grayRoi);
            }

            Imgproc.cvtColor(bgrRoi, ycrcb, Imgproc.COLOR_BGR2YCrCb);
            int totalPx = rw * rh;
            byte[] ycrcbBytes = new byte[totalPx * 3];
            ycrcb.get(0, 0, ycrcbBytes);
            int skinCount = 0;
            for (int i = 0; i < totalPx; i++) {
                int p = i * 3;
                int yVal = ycrcbBytes[p] & 0xFF;
                int cr = ycrcbBytes[p + 1] & 0xFF;
                int cb = ycrcbBytes[p + 2] & 0xFF;
                if (yVal > 45 && cr >= 133 && cr <= 175 && cb >= 75 && cb <= 130) {
                    skinCount++;
                }
            }
            double skinRatio = (double) skinCount / totalPx;

            Imgproc.Sobel(grayRoi, gx, CvType.CV_32F, 1, 0, 3);
            Imgproc.Sobel(grayRoi, gy, CvType.CV_32F, 0, 1, 3);
            Core.multiply(gx, Scalar.all(0.25), gx);
            Core.multiply(gy, Scalar.all(0.25), gy);
            Core.magnitude(gx, gy, gradMag);
            Imgproc.Laplacian(grayRoi, lap, CvType.CV_32F, 3);

            float[] gxArr = new float[totalPx];
            float[] gyArr = new float[totalPx];
            float[] magArr = new float[totalPx];
            float[] lapArr = new float[totalPx];
            gx.get(0, 0, gxArr);
            gy.get(0, 0, gyArr);
            gradMag.get(0, 0, magArr);
            lap.get(0, 0, lapArr);

            double sumAbsGx = 0, sumAbsGy = 0, sumGx = 0, sumGy = 0, sumMag = 0;
            float[] absLap = new float[totalPx];
            for (int i = 0; i < totalPx; i++) {
                absLap[i] = Math.abs(lapArr[i]);
                float mg = magArr[i];
                if (mg >= 10.0f) {
                    sumAbsGx += Math.abs(gxArr[i]);
                    sumAbsGy += Math.abs(gyArr[i]);
                    sumGx += gxArr[i];
                    sumGy += gyArr[i];
                    sumMag += mg;
                }
            }
            Arrays.sort(absLap);
            double p90Lap = absLap[Math.min(totalPx - 1, (int) (totalPx * 0.90))];
            double dirBalance = Math.min(sumAbsGx, sumAbsGy) / (Math.max(sumAbsGx, sumAbsGy) + 1e-5);
            double coherence = Math.hypot(sumGx, sumGy) / (sumMag + 1e-5);

            // Padded median background subtraction sized >= 1.5x glyph span so interior glyph counters stay on true bg
            int gPadX = Math.max(16, Math.min(64, Math.min(w, h)));
            int gPadY = Math.max(16, Math.min(64, Math.min(w, h)));
            int gx1 = Math.max(0, x - gPadX);
            int gy1 = Math.max(0, y - gPadY);
            int gx2 = Math.min(grayFull.cols(), x + w + gPadX);
            int gy2 = Math.min(grayFull.rows(), y + h + gPadY);
            Mat padGray = new Mat(grayFull, new Rect(gx1, gy1, gx2 - gx1, gy2 - gy1));
            int padW = gx2 - gx1;
            int padH = gy2 - gy1;
            double medScale = Math.min(1.0, 16.0 / Math.max(12, Math.min(w, h)));
            int spw = Math.max(24, (int) Math.round(padW * medScale));
            int sph = Math.max(24, (int) Math.round(padH * medScale));
            Mat padScaled = new Mat();
            Mat padMed = new Mat();
            Mat padMedUpscaled = new Mat();
            try {
                if (spw != padW || sph != padH) {
                    Imgproc.resize(padGray, padScaled, new Size(spw, sph), 0, 0, Imgproc.INTER_AREA);
                } else {
                    padGray.copyTo(padScaled);
                }
                int medK = Math.min(25, ((Math.min(spw, sph) - 1) | 1));
                medK = Math.max(9, (medK % 2 == 0) ? medK - 1 : medK);
                medK = Math.min(medK, Math.max(3, ((Math.min(spw, sph) - 1) | 1)));
                Imgproc.medianBlur(padScaled, padMed, medK);
                if (spw != padW || sph != padH) {
                    Imgproc.resize(padMed, padMedUpscaled, new Size(padW, padH), 0, 0, Imgproc.INTER_LINEAR);
                } else {
                    padMed.copyTo(padMedUpscaled);
                }
                Mat medRoiSub = new Mat(padMedUpscaled, new Rect(x - gx1, y - gy1, w, h));
                if (rw != w || rh != h) {
                    Imgproc.resize(medRoiSub, medianBg, new Size(rw, rh), 0, 0, Imgproc.INTER_AREA);
                } else {
                    medRoiSub.copyTo(medianBg);
                }
                medRoiSub.release();
            } finally {
                padGray.release();
                padScaled.release();
                padMed.release();
                padMedUpscaled.release();
            }

            byte[] grayBytes = new byte[totalPx];
            byte[] bgBytes = new byte[totalPx];
            byte[] bgrBytes = new byte[totalPx * 3];
            grayRoi.get(0, 0, grayBytes);
            medianBg.get(0, 0, bgBytes);
            bgrRoi.get(0, 0, bgrBytes);

            int[] absD = new int[totalPx];
            for (int i = 0; i < totalPx; i++) {
                absD[i] = Math.abs((grayBytes[i] & 0xFF) - (bgBytes[i] & 0xFF));
            }
            int[] sortedD = absD.clone();
            Arrays.sort(sortedD);
            int p35 = sortedD[Math.min(totalPx - 1, (int) (totalPx * 0.35))];
            double cThresh = Math.max(8.0, Math.min(22.0, p35 * 2.4 + 4.0));

            byte[] lightBin = new byte[totalPx];
            byte[] darkBin = new byte[totalPx];
            int lightFg = 0, darkFg = 0;
            double lightMass = 0, darkMass = 0;
            for (int i = 0; i < totalPx; i++) {
                int diff = (grayBytes[i] & 0xFF) - (bgBytes[i] & 0xFF);
                if (diff >= cThresh) {
                    lightBin[i] = (byte) 255;
                    lightFg++;
                    lightMass += diff;
                } else if (-diff >= cThresh) {
                    darkBin[i] = (byte) 255;
                    darkFg++;
                    darkMass += -diff;
                }
            }

            StrokeStats lightStats = evaluateStrokePolarity(lightBin, rw, rh, lightFg);
            StrokeStats darkStats = evaluateStrokePolarity(darkBin, rw, rh, darkFg);
            boolean pickLight = (lightMass > darkMass * 1.15 && lightStats.score() > 0)
                    || (darkMass <= lightMass * 1.15 && lightStats.score() >= darkStats.score());
            StrokeStats best = pickLight ? lightStats : darkStats;
            byte[] bestBin = pickLight ? lightBin : darkBin;
            int bestFg = pickLight ? lightFg : darkFg;
            int otherFg = pickLight ? darkFg : lightFg;

            double polarityDominance = (bestFg + otherFg) > 0
                    ? (double) bestFg / (bestFg + otherFg)
                    : 0.5;

            double fgLumSum = 0, bgLumSum = 0, deltaSum = 0, chDiffSum = 0;
            int fgCnt = 0, bgCnt = 0;
            for (int i = 0; i < totalPx; i++) {
                int lum = grayBytes[i] & 0xFF;
                if ((bestBin[i] & 0xFF) > 0) {
                    fgLumSum += lum;
                    deltaSum += absD[i];
                    int p = i * 3;
                    int cb = bgrBytes[p] & 0xFF;
                    int cg = bgrBytes[p + 1] & 0xFF;
                    int cr = bgrBytes[p + 2] & 0xFF;
                    chDiffSum += Math.max(cb, Math.max(cg, cr)) - Math.min(cb, Math.min(cg, cr));
                    fgCnt++;
                } else if (absD[i] < cThresh) {
                    bgLumSum += lum;
                    bgCnt++;
                }
            }
            double fgMeanLum = fgCnt > 0 ? fgLumSum / fgCnt : 128.0;
            double bgMeanLum = bgCnt > 0 ? bgLumSum / bgCnt : 128.0;
            double deltaMean = fgCnt > 0 ? deltaSum / fgCnt : 0.0;
            double fgMaxChannelDiff = fgCnt > 0 ? chDiffSum / fgCnt : 0.0;

            double deltaVarSum = 0, bgVarSum = 0;
            for (int i = 0; i < totalPx; i++) {
                if ((bestBin[i] & 0xFF) > 0) {
                    double d = absD[i] - deltaMean;
                    deltaVarSum += d * d;
                } else if (absD[i] < cThresh) {
                    double d = (grayBytes[i] & 0xFF) - bgMeanLum;
                    bgVarSum += d * d;
                }
            }
            double deltaStd = fgCnt > 0 ? Math.sqrt(deltaVarSum / fgCnt) : 0.0;
            double deltaCv = deltaMean > 1.0 ? deltaStd / deltaMean : 1.0;
            double bgStd = bgCnt > 0 ? Math.sqrt(bgVarSum / bgCnt) : 0.0;

            double surroundP90Lap = computeSurroundP90Lap(grayFull, x, y, w, h);
            double surroundStepDiff = computeSurroundStepDiff(grayFull, x, y, w, h);
            double surroundSkinRatio = computeSurroundSkinRatio(bgrFull, x, y, w, h);

            return new RoiMetrics(
                    rw, rh, skinRatio, surroundSkinRatio, p90Lap, surroundP90Lap,
                    dirBalance, coherence,
                    best.fgRatio(), best.compCount(), best.charComps(), best.charHeightCv(),
                    best.hAvgTrans(), best.hMaxTrans(),
                    best.vAvgTrans(), best.vMaxTrans(),
                    polarityDominance, fgMeanLum, bgMeanLum, bgStd, fgMaxChannelDiff,
                    deltaMean, deltaCv, surroundStepDiff
            );
        } finally {
            bgrSub.release();
            graySub.release();
            bgrRoi.release();
            grayRoi.release();
            ycrcb.release();
            gx.release();
            gy.release();
            gradMag.release();
            lap.release();
            medianBg.release();
        }
    }

    private record StrokeStats(
            double fgRatio,
            int compCount,
            int charComps,
            double charHeightCv,
            double hAvgTrans,
            int hMaxTrans,
            double vAvgTrans,
            int vMaxTrans,
            double score
    ) {}

    private StrokeStats evaluateStrokePolarity(byte[] bin, int rw, int rh, int fgCount) {
        double fgRatio = (double) fgCount / (rw * rh);
        if (fgCount < 6 || fgRatio > 0.70) {
            return new StrokeStats(fgRatio, 0, 0, 1.0, 0, 0, 0, 0, 0);
        }

        int hMax = 0;
        double hSum = 0;
        int hSamples = Math.min(7, Math.max(3, rh - 2));
        for (int s = 0; s < hSamples; s++) {
            int y = Math.min(rh - 1, Math.max(0, (int) Math.round(rh * (0.15 + 0.70 * s / Math.max(1, hSamples - 1)))));
            int trans = 0;
            boolean prev = (bin[y * rw] & 0xFF) > 0;
            for (int x = 1; x < rw; x++) {
                boolean cur = (bin[y * rw + x] & 0xFF) > 0;
                if (cur != prev) {
                    trans++;
                    prev = cur;
                }
            }
            hSum += trans;
            if (trans > hMax) hMax = trans;
        }
        double hAvg = hSum / hSamples;

        int vMax = 0;
        double vSum = 0;
        int vSamples = Math.min(7, Math.max(3, rw - 2));
        for (int s = 0; s < vSamples; s++) {
            int x = Math.min(rw - 1, Math.max(0, (int) Math.round(rw * (0.15 + 0.70 * s / Math.max(1, vSamples - 1)))));
            int trans = 0;
            boolean prev = (bin[x] & 0xFF) > 0;
            for (int y = 1; y < rh; y++) {
                boolean cur = (bin[y * rw + x] & 0xFF) > 0;
                if (cur != prev) {
                    trans++;
                    prev = cur;
                }
            }
            vSum += trans;
            if (trans > vMax) vMax = trans;
        }
        double vAvg = vSum / vSamples;

        Mat mask = new Mat(rh, rw, CvType.CV_8UC1);
        mask.put(0, 0, bin);
        boolean verticalText = rh > rw * 1.35;
        int minCharSpan = Math.max(5, (int) Math.round((verticalText ? rw : rh) * 0.28));
        double[] statsOut = countStrokeComponents(mask, 3, minCharSpan, verticalText);
        int compCount = (int) statsOut[0];
        int charComps = (int) statsOut[1];
        double heightCv = statsOut[2];
        mask.release();

        double fillPenalty = (fgRatio < 0.04 || fgRatio > 0.60) ? 0.4 : 1.0;
        double score = (Math.max(hMax, vMax) * 1.5 + charComps * 2.5 + compCount * 0.5 + Math.max(hAvg, vAvg)) * fillPenalty;
        return new StrokeStats(fgRatio, compCount, charComps, heightCv, hAvg, hMax, vAvg, vMax, score);
    }

    private int countSignificantComponents(Mat binMask, int minArea) {
        return (int) countStrokeComponents(binMask, minArea, 1, false)[0];
    }

    private double[] countStrokeComponents(Mat binMask, int minArea, int minCharSpan, boolean verticalText) {
        Mat labels = new Mat();
        Mat stats = new Mat();
        Mat centroids = new Mat();
        try {
            int n = Imgproc.connectedComponentsWithStats(binMask, labels, stats, centroids, 8, CvType.CV_32S);
            int totalCount = 0;
            List<Double> spans = new ArrayList<>();
            int[] row = new int[5];
            for (int i = 1; i < n; i++) {
                stats.get(i, 0, row);
                int area = row[Imgproc.CC_STAT_AREA];
                int compH = row[Imgproc.CC_STAT_HEIGHT];
                int compW = row[Imgproc.CC_STAT_WIDTH];
                if (area >= minArea) {
                    totalCount++;
                    int primarySpan = verticalText ? compW : compH;
                    if (area >= 6 && primarySpan >= minCharSpan) {
                        spans.add((double) primarySpan);
                    }
                }
            }
            double cv = 0.0;
            if (spans.size() >= 2) {
                double mean = spans.stream().mapToDouble(Double::doubleValue).average().orElse(1.0);
                double var = spans.stream().mapToDouble(s -> (s - mean) * (s - mean)).average().orElse(0.0);
                cv = mean > 0 ? Math.sqrt(var) / mean : 0.0;
            }
            return new double[]{totalCount, spans.size(), cv};
        } finally {
            labels.release();
            stats.release();
            centroids.release();
        }
    }

    private double computeSurroundP90Lap(Mat grayFull, int x, int y, int w, int h) {
        int imgW = grayFull.cols();
        int imgH = grayFull.rows();
        int pad = Math.max(8, Math.min(20, Math.min(w, h) / 2));
        int ox1 = Math.max(0, x - pad);
        int oy1 = Math.max(0, y - pad);
        int ox2 = Math.min(imgW, x + w + pad);
        int oy2 = Math.min(imgH, y + h + pad);
        int ow = ox2 - ox1;
        int oh = oy2 - oy1;
        if (ow <= w && oh <= h) return 0.0;

        Mat sub = new Mat(grayFull, new Rect(ox1, oy1, ow, oh));
        Mat lap = new Mat();
        try {
            Imgproc.Laplacian(sub, lap, CvType.CV_32F, 3);
            float[] lapArr = new float[ow * oh];
            lap.get(0, 0, lapArr);
            int ix1 = x - ox1, iy1 = y - oy1, ix2 = ix1 + w, iy2 = iy1 + h;
            float[] ring = new float[ow * oh];
            int count = 0;
            for (int py = 0; py < oh; py++) {
                for (int px = 0; px < ow; px++) {
                    if (px >= ix1 && px < ix2 && py >= iy1 && py < iy2) continue;
                    ring[count++] = Math.abs(lapArr[py * ow + px]);
                }
            }
            if (count == 0) return 0.0;
            Arrays.sort(ring, 0, count);
            return ring[Math.min(count - 1, (int) (count * 0.90))];
        } finally {
            sub.release();
            lap.release();
        }
    }

    private double computeSurroundSkinRatio(Mat bgrFull, int x, int y, int w, int h) {
        int imgW = bgrFull.cols();
        int imgH = bgrFull.rows();
        int pad = Math.max(10, Math.min(24, Math.max(w, h) / 2));
        int ox1 = Math.max(0, x - pad);
        int oy1 = Math.max(0, y - pad);
        int ox2 = Math.min(imgW, x + w + pad);
        int oy2 = Math.min(imgH, y + h + pad);
        int ow = ox2 - ox1;
        int oh = oy2 - oy1;
        if (ow <= w && oh <= h) return 0.0;

        Mat sub = new Mat(bgrFull, new Rect(ox1, oy1, ow, oh));
        Mat ycrcb = new Mat();
        try {
            Imgproc.cvtColor(sub, ycrcb, Imgproc.COLOR_BGR2YCrCb);
            byte[] buf = new byte[ow * oh * 3];
            ycrcb.get(0, 0, buf);
            int outerPx = 0;
            int skinPx = 0;
            int ix1 = x - ox1, iy1 = y - oy1, ix2 = ix1 + w, iy2 = iy1 + h;
            for (int py = 0; py < oh; py++) {
                for (int px = 0; px < ow; px++) {
                    if (px >= ix1 && px < ix2 && py >= iy1 && py < iy2) continue;
                    outerPx++;
                    int p = (py * ow + px) * 3;
                    int yVal = buf[p] & 0xFF;
                    int cr = buf[p + 1] & 0xFF;
                    int cb = buf[p + 2] & 0xFF;
                    if (yVal > 45 && cr >= 133 && cr <= 175 && cb >= 75 && cb <= 130) {
                        skinPx++;
                    }
                }
            }
            return outerPx > 0 ? (double) skinPx / outerPx : 0.0;
        } finally {
            sub.release();
            ycrcb.release();
        }
    }

    private double computeSurroundStepDiff(Mat grayFull, int x, int y, int w, int h) {
        int imgW = grayFull.cols();
        int imgH = grayFull.rows();
        int margin = 5;
        double maxDiff = 0.0;

        if (y >= margin && y + h + margin <= imgH) {
            double topMean = meanGrayRect(grayFull, x, y - margin, w, margin);
            double botMean = meanGrayRect(grayFull, x, y + h, w, margin);
            maxDiff = Math.max(maxDiff, Math.abs(topMean - botMean));
        }
        if (x >= margin && x + w + margin <= imgW) {
            double leftMean = meanGrayRect(grayFull, x - margin, y, margin, h);
            double rightMean = meanGrayRect(grayFull, x + w, y, margin, h);
            maxDiff = Math.max(maxDiff, Math.abs(leftMean - rightMean));
        }
        return maxDiff;
    }

    private double meanGrayRect(Mat gray, int x, int y, int w, int h) {
        Mat sub = new Mat(gray, new Rect(x, y, Math.max(1, w), Math.max(1, h)));
        Scalar mean = Core.mean(sub);
        sub.release();
        return mean.val[0];
    }

    private double scoreTextWatermarkBox(
            int x, int y, int w, int h, int imgW, int imgH,
            double maxProb, double activeMeanProb, RoiMetrics m
    ) {
        double probScore = 0.55 * maxProb + 0.45 * activeMeanProb;
        int maxTrans = Math.max(m.hMaxTrans(), m.vMaxTrans());
        double strokeScore = 0.55 * Math.min(1.0, maxTrans / 10.0) + 0.45 * Math.min(1.0, m.charComps() / 4.0);
        double toneScore = Math.min(1.0, m.polarityDominance() / 0.85) * 0.6 + Math.min(1.0, m.deltaMean() / 24.0) * 0.4;
        double edgeScore = Math.min(1.0, m.p90Lap() / 75.0);

        double conf = 0.46 * probScore + 0.24 * strokeScore + 0.16 * toneScore + 0.14 * edgeScore;
        boolean nearEdge = y < imgH * 0.20 || (y + h) > imgH * 0.80 || x < imgW * 0.20 || (x + w) > imgW * 0.80;
        if (nearEdge) conf += 0.04;
        if (w > h * 2.5) conf += 0.03;
        if (m.skinRatio() >= 0.20 || m.surroundSkinRatio() >= 0.28) conf -= 0.10;
        // Boost genuinely crisp high-DBNet overlay text cleanly into >= 0.85 range
        if (maxProb >= 0.72 && m.polarityDominance() >= 0.72 && m.charComps() >= 3) {
            conf = Math.max(conf, 0.72 + 0.27 * probScore);
        }
        return Math.max(0.0, Math.min(0.99, conf));
    }

    private double scoreEdgeOverlayBox(RoiMetrics m, int effectiveComps) {
        int maxTrans = Math.max(m.hMaxTrans(), m.vMaxTrans());
        int minTrans = Math.min(m.hMaxTrans(), m.vMaxTrans());
        double emblemSymBonus = (minTrans >= 4 && m.dirBalance() >= 0.45 && m.coherence() <= 0.30) ? 0.55 : 0.0;
        double compFactor = Math.max(Math.min(1.0, effectiveComps / 5.0), emblemSymBonus);
        double strokeScore = 0.55 * Math.min(1.0, maxTrans / 12.0) + 0.45 * compFactor;
        double edgeScore = Math.min(1.0, m.p90Lap() / 80.0);
        double toneScore = Math.min(1.0, m.polarityDominance() / 0.88);
        double symmetryScore = 0.50 * Math.min(1.0, m.dirBalance() / 0.55) + 0.50 * Math.max(0.0, 1.0 - m.coherence() / 0.60);

        double conf = 0.32 * strokeScore + 0.24 * edgeScore + 0.24 * toneScore + 0.20 * symmetryScore;
        return Math.max(0.0, Math.min(0.96, conf));
    }

    private List<DetectedRegion> mergeOverlappingRegions(List<DetectedRegion> input, int imgW, int imgH) {
        if (input.isEmpty()) return input;
        List<DetectedRegion> sorted = new ArrayList<>(input);
        sorted.sort(Comparator.comparingDouble(DetectedRegion::confidence).reversed());

        List<DetectedRegion> merged = new ArrayList<>();
        for (DetectedRegion cur : sorted) {
            boolean absorbed = false;
            for (int i = 0; i < merged.size(); i++) {
                DetectedRegion ex = merged.get(i);
                if (boxesOverlapOrNear(ex, cur, 12)) {
                    int nx = Math.max(0, Math.min(ex.x(), cur.x()));
                    int ny = Math.max(0, Math.min(ex.y(), cur.y()));
                    int nx2 = Math.min(imgW, Math.max(ex.x() + ex.width(), cur.x() + cur.width()));
                    int ny2 = Math.min(imgH, Math.max(ex.y() + ex.height(), cur.y() + cur.height()));
                    double conf = Math.max(ex.confidence(), cur.confidence());
                    String src = "ocr".equals(ex.source()) || "ocr".equals(cur.source()) ? "ocr" : ex.source();
                    merged.set(i, new DetectedRegion(nx, ny, nx2 - nx, ny2 - ny, conf, src));
                    absorbed = true;
                    break;
                }
            }
            if (!absorbed) {
                merged.add(cur);
            }
        }
        return merged.size() > 24 ? merged.subList(0, 24) : merged;
    }

    private boolean boxesOverlapOrNear(DetectedRegion a, DetectedRegion b, int pad) {
        int ax1 = a.x() - pad, ay1 = a.y() - pad, ax2 = a.x() + a.width() + pad, ay2 = a.y() + a.height() + pad;
        int bx1 = b.x(), by1 = b.y(), bx2 = b.x() + b.width(), by2 = b.y() + b.height();
        return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
    }
}
