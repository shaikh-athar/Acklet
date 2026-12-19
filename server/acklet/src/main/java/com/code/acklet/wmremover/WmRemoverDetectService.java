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

    private final OnnxRuntimeManager onnxManager;

    public List<DetectedRegion> detectWatermarks(Mat bgrImage, Mat templateBgr, boolean useOcr, Sensitivity sensitivity) {
        OpenCvBootstrap.ensureLoaded();
        int origW = bgrImage.cols();
        int origH = bgrImage.rows();
        List<DetectedRegion> candidates = new ArrayList<>();

        if (templateBgr != null && !templateBgr.empty()) {
            candidates.addAll(detectByTemplate(bgrImage, templateBgr, sensitivity));
        }

        if (useOcr && onnxManager.isModelAvailable(PPOCR_DET_MODEL)) {
            try {
                candidates.addAll(detectTextWithOcrOnnx(bgrImage, sensitivity));
            } catch (Exception e) {
                log.warn("OCR text detection failed, falling back to edge detector: {}", e.getMessage());
            }
        }

        candidates.addAll(detectByCornerAndOverlayEdges(bgrImage, sensitivity));

        return mergeOverlappingRegions(candidates, origW, origH);
    }

    /**
     * Text watermark detection using PaddleOCR DBNet ONNX.
     */
    private List<DetectedRegion> detectTextWithOcrOnnx(Mat bgrImage, Sensitivity sensitivity) throws Exception {
        int origW = bgrImage.cols();
        int origH = bgrImage.rows();

        // Limit long side to 960 and round dimensions to multiple of 32
        int maxSide = 960;
        double scale = Math.min(1.0, (double) maxSide / Math.max(origW, origH));
        int targetW = Math.max(32, ((int) Math.round(origW * scale) / 32) * 32);
        int targetH = Math.max(32, ((int) Math.round(origH * scale) / 32) * 32);

        Mat resized = new Mat();
        Mat rgb = new Mat();
        try {
            Imgproc.resize(bgrImage, resized, new Size(targetW, targetH), 0, 0, Imgproc.INTER_LINEAR);
            Imgproc.cvtColor(resized, rgb, Imgproc.COLOR_BGR2RGB);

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
                float thresh = switch (sensitivity) {
                    case LOW -> 0.42f;
                    case HIGH -> 0.22f;
                    default -> 0.30f;
                };

                Mat binMask = new Mat(targetH, targetW, CvType.CV_8UC1);
                byte[] binData = new byte[hw];
                for (int y = 0; y < targetH; y++) {
                    float[] row = prob4d[0][0][y];
                    for (int x = 0; x < targetW; x++) {
                        binData[y * targetW + x] = row[x] >= thresh ? (byte) 255 : (byte) 0;
                    }
                }
                binMask.put(0, 0, binData);

                Mat dilKernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(7, 5));
                Mat dilated = new Mat();
                Imgproc.dilate(binMask, dilated, dilKernel);
                dilKernel.release();
                binMask.release();

                List<MatOfPoint> contours = new ArrayList<>();
                Mat hierarchy = new Mat();
                Imgproc.findContours(dilated, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE);
                hierarchy.release();
                dilated.release();

                List<DetectedRegion> out = new ArrayList<>();
                double sx = (double) origW / targetW;
                double sy = (double) origH / targetH;
                for (MatOfPoint c : contours) {
                    Rect r = Imgproc.boundingRect(c);
                    c.release();
                    if (r.width < 10 || r.height < 6) continue;
                    int x = Math.max(0, (int) Math.floor(r.x * sx) - 4);
                    int y = Math.max(0, (int) Math.floor(r.y * sy) - 4);
                    int w = Math.min(origW - x, (int) Math.ceil(r.width * sx) + 8);
                    int h = Math.min(origH - y, (int) Math.ceil(r.height * sy) + 8);
                    // Exclude massive boxes covering >45% of image unless clearly strip-shaped
                    double areaRatio = (double) (w * h) / (origW * (double) origH);
                    if (areaRatio > 0.45) continue;

                    double conf = scoreTextWatermarkBox(x, y, w, h, origW, origH);
                    out.add(new DetectedRegion(x, y, w, h, conf, "ocr"));
                }
                return out;
            }
        } finally {
            resized.release();
            rgb.release();
        }
    }

    /**
     * Template match for fixed logos/watermarks across images.
     */
    private List<DetectedRegion> detectByTemplate(Mat bgrImage, Mat templateBgr, Sensitivity sensitivity) {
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

            double minScore = switch (sensitivity) {
                case LOW -> 0.80;
                case HIGH -> 0.60;
                default -> 0.70;
            };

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
     * Detects high-frequency corner/strip logos and semi-transparent overlays using morphological gradient + Laplacian contrast.
     */
    private List<DetectedRegion> detectByCornerAndOverlayEdges(Mat bgrImage, Sensitivity sensitivity) {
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
        Mat bin = new Mat();
        try {
            Imgproc.resize(bgrImage, small, new Size(sw, sh), 0, 0, Imgproc.INTER_AREA);
            Imgproc.cvtColor(small, gray, Imgproc.COLOR_BGR2GRAY);

            Mat morphK = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(11, 11));
            Imgproc.morphologyEx(gray, topHat, Imgproc.MORPH_TOPHAT, morphK);
            Imgproc.morphologyEx(gray, blackHat, Imgproc.MORPH_BLACKHAT, morphK);
            morphK.release();

            Core.max(topHat, blackHat, combined);

            double threshVal = switch (sensitivity) {
                case LOW -> 62.0;
                case HIGH -> 34.0;
                default -> 46.0;
            };
            Imgproc.threshold(combined, bin, threshVal, 255, Imgproc.THRESH_BINARY);

            Mat closeK = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(15, 7));
            Imgproc.morphologyEx(bin, bin, Imgproc.MORPH_CLOSE, closeK);
            closeK.release();

            List<MatOfPoint> contours = new ArrayList<>();
            Mat hierarchy = new Mat();
            Imgproc.findContours(bin, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE);
            hierarchy.release();

            List<DetectedRegion> candidates = new ArrayList<>();
            double invX = (double) w / sw;
            double invY = (double) h / sh;

            for (MatOfPoint c : contours) {
                Rect r = Imgproc.boundingRect(c);
                c.release();
                if (r.width < 18 || r.height < 10) continue;

                double areaFrac = (double) (r.width * r.height) / (sw * (double) sh);
                if (areaFrac > 0.16) continue;

                // Focus edge heuristic on perimeter zones (corners / top / bottom watermark banners)
                boolean inPerimeter =
                        r.y < sh * 0.22 ||
                        (r.y + r.height) > sh * 0.78 ||
                        r.x < sw * 0.22 ||
                        (r.x + r.width) > sw * 0.78;
                if (!inPerimeter) continue;

                int x = Math.max(0, (int) Math.floor(r.x * invX) - 4);
                int y = Math.max(0, (int) Math.floor(r.y * invY) - 4);
                int rw = Math.min(w - x, (int) Math.ceil(r.width * invX) + 8);
                int rh = Math.min(h - y, (int) Math.ceil(r.height * invY) + 8);
                candidates.add(new DetectedRegion(x, y, rw, rh, 0.72, "edge"));
            }
            return candidates;
        } finally {
            small.release();
            gray.release();
            topHat.release();
            blackHat.release();
            combined.release();
            bin.release();
        }
    }

    private double scoreTextWatermarkBox(int x, int y, int w, int h, int imgW, int imgH) {
        double score = 0.76;
        boolean nearEdge = y < imgH * 0.20 || (y + h) > imgH * 0.80 || x < imgW * 0.20 || (x + w) > imgW * 0.80;
        if (nearEdge) score += 0.12;
        if (w > h * 2.5) score += 0.06;
        return Math.min(0.98, score);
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
