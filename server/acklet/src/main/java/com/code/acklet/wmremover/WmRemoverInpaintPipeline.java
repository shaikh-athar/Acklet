package com.code.acklet.wmremover;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.OnnxRuntimeManager;
import com.code.acklet.vision.OpenCvBootstrap;
import com.code.acklet.vision.VisionProperties;
import com.code.acklet.wmremover.WmRemoverJobDto.DetectedRegion;
import com.code.acklet.wmremover.WmRemoverJobDto.RemovalMode;
import com.code.acklet.wmremover.WmRemoverJobDto.Sensitivity;
import com.code.acklet.wmremover.WmRemoverJobDto.WmRemoverOptions;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.opencv.core.*;
import org.opencv.imgproc.Imgproc;
import org.opencv.photo.Photo;
import org.springframework.stereotype.Component;

import java.awt.image.BufferedImage;
import java.nio.FloatBuffer;
import java.util.*;

@Slf4j
@Component
@RequiredArgsConstructor
public class WmRemoverInpaintPipeline {

    public static final String LAMA_MODEL = "lama.onnx";
    private static final int LAMA_RES = 512;
    private static final int FULL_RES_DILATE_PX = 2; // Fix 1: Limit dilation to 2 px at full resolution
    private static final float FEATHER_EDGE_PX = 1.5f; // Fix 1: Limit feathering to 1-2 px at mask edge
    private static final double TELEA_STROKE_LIMIT_PX = 3.2;
    private static final float JPG_QUALITY = 0.96f; // Fix 4: >= 95 to avoid visible compression loss

    private final OnnxRuntimeManager onnxManager;
    private final WmRemoverDetectService detectService;
    private final VisionProperties properties;

    public record ProcessedResult(
            byte[] originalPng,
            byte[] maskPng,
            byte[] resultBytes,
            String outputFormat,
            int width,
            int height,
            List<DetectedRegion> regionsUsed,
            long processingMs,
            String methodUsed,
            boolean needsReview,
            String warning
    ) {}

    private record QualityCheckResult(
            boolean needsReview,
            boolean flatFill,
            boolean textureMismatch,
            boolean visibleMarkResidual
    ) {}

    public ProcessedResult processSingle(
            byte[] inputBytes,
            byte[] userMaskBytes,
            List<DetectedRegion> userRegions,
            WmRemoverOptions options
    ) throws Exception {
        OpenCvBootstrap.ensureLoaded();
        long t0 = System.nanoTime();

        ImageIoHelper.DecodedImage decoded = ImageIoHelper.readAndNormalizeExtended(inputBytes, properties);
        ImageIoHelper.ImageMetadataPayload meta = ImageIoHelper.extractMetadata(
                inputBytes, decoded.iccProfile(), decoded.hadExifOrientation()
        );
        BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(decoded.image(), decoded.iccProfile());
        int w = srgb.getWidth();
        int h = srgb.getHeight();

        Mat origBgr = ImageIoHelper.bufferedImageToBgrMat(srgb);
        Mat baseMask = new Mat(h, w, CvType.CV_8UC1, Scalar.all(0));
        Mat dilatedMask = new Mat(h, w, CvType.CV_8UC1, Scalar.all(0));
        Mat outputBgr = origBgr.clone();

        try {
            List<DetectedRegion> regions = buildMask(origBgr, baseMask, userMaskBytes, userRegions, options);

            boolean hasMaskedPixels = Core.countNonZero(baseMask) > 0;
            String warning = null;
            boolean needsReview = false;
            String methodUsed = "none";

            if (hasMaskedPixels) {
                // Fix 1: Dilate glyph mask by strictly 2 px at full resolution
                dilateMaskBounded(baseMask, dilatedMask, FULL_RES_DILATE_PX);

                // Multiple watermarks default: process each confirmed region separately against clean origBgr
                // then composite all regions into outputBgr and verify zero diff outside combined mask.
                if (regions.size() > 1) {
                    methodUsed = runSmartFillPerRegion(origBgr, outputBgr, baseMask, dilatedMask, regions);
                } else {
                    methodUsed = runSmartFillCrops(origBgr, outputBgr, baseMask, dilatedMask);
                }

                // Automatic post-fill quality check: retry with tighter mask if filled area collapsed to flat color
                if (hasFlatFillCollapse(origBgr, outputBgr, dilatedMask)) {
                    Mat tighterMask = new Mat();
                    Mat retryBgr = origBgr.clone();
                    try {
                        buildTighterRetryMask(baseMask, dilatedMask, tighterMask);
                        if (Core.countNonZero(tighterMask) > 0) {
                            String retryMethod = runSmartFillCrops(origBgr, retryBgr, baseMask, tighterMask);
                            if (measureFillLaplacianStd(retryBgr, tighterMask) > measureFillLaplacianStd(outputBgr, dilatedMask)) {
                                retryBgr.copyTo(outputBgr);
                                tighterMask.copyTo(dilatedMask);
                                methodUsed = retryMethod + "+retry";
                            }
                        }
                    } finally {
                        tighterMask.release();
                        retryBgr.release();
                    }
                }

                // Fix 2 (Option B): Match filled color in LAB to surrounding 8-16 px ring (skip thin hairline strokes)
                if (!"telea-thin-stroke".equals(methodUsed)) {
                    applyColorMatchLabRing(origBgr, outputBgr, dilatedMask);
                }

                // Fix 4: Re-copy original pixels outside combined mask byte-for-byte and assert diff == 0
                copyOriginalOutsideMask(origBgr, outputBgr, dilatedMask);
                assertZeroOutsideMaskDiff(origBgr, outputBgr, dilatedMask);

                // Run result quality check (flat fill, texture mismatch, visible residual mark) — log metrics internally only
                QualityCheckResult qc = evaluateResultQuality(origBgr, outputBgr, baseMask, dilatedMask);
                needsReview = qc.needsReview();
            } else {
                warning = "No watermark mask detected or drawn. Use Brush or Rectangle tool to mark the watermark and re-run.";
            }

            BufferedImage outImg = ImageIoHelper.bgrMatToBufferedImage(outputBgr);
            String targetFmt = resolveOutputFormat(options.outputFormat(), decoded.format());
            float quality = "jpg".equals(targetFmt) ? JPG_QUALITY : ("webp".equals(targetFmt) ? 0.94f : 1.0f);

            byte[] resultBytes = ImageIoHelper.encodeWithMetadata(outImg, targetFmt, quality, meta);
            byte[] originalPng = ImageIoHelper.encode(srgb, "png", 1.0f);
            byte[] maskPng = encodeBinaryMaskPng(dilatedMask);
            long elapsedMs = (System.nanoTime() - t0) / 1_000_000;

            return new ProcessedResult(
                    originalPng, maskPng, resultBytes, targetFmt,
                    w, h, regions, elapsedMs, methodUsed, needsReview, warning
            );
        } finally {
            origBgr.release();
            baseMask.release();
            dilatedMask.release();
            outputBgr.release();
        }
    }

    /**
     * Batch Clean (SEMI_TRANSPARENT): requires 3 or more images with matching dimensions;
     * estimates the shared overlay from all images and inverts the blend. Falls back to Smart Fill for < 3 images.
     */
    public List<ProcessedResult> processBatch(
            List<byte[]> inputs,
            byte[] sharedMaskBytes,
            List<DetectedRegion> sharedRegions,
            WmRemoverOptions options
    ) throws Exception {
        if (options.mode() != RemovalMode.SEMI_TRANSPARENT || inputs.size() < 3) {
            List<ProcessedResult> results = new ArrayList<>(inputs.size());
            for (byte[] bytes : inputs) {
                results.add(processSingle(bytes, sharedMaskBytes, sharedRegions, options));
            }
            return results;
        }

        OpenCvBootstrap.ensureLoaded();
        List<ImageIoHelper.DecodedImage> decodedList = new ArrayList<>(inputs.size());
        for (byte[] bytes : inputs) {
            decodedList.add(ImageIoHelper.readAndNormalizeExtended(bytes, properties));
        }

        int refW = decodedList.get(0).width();
        int refH = decodedList.get(0).height();
        boolean sameDimensions = decodedList.stream().allMatch(d -> d.width() == refW && d.height() == refH);
        if (!sameDimensions) {
            List<ProcessedResult> results = new ArrayList<>(inputs.size());
            for (byte[] bytes : inputs) {
                results.add(processSingle(bytes, sharedMaskBytes, sharedRegions, options));
            }
            return results;
        }

        long t0 = System.nanoTime();
        List<Mat> bgrMats = new ArrayList<>(decodedList.size());
        Mat mask = new Mat(refH, refW, CvType.CV_8UC1, Scalar.all(0));
        Mat dilatedMask = new Mat(refH, refW, CvType.CV_8UC1, Scalar.all(0));

        try {
            for (ImageIoHelper.DecodedImage dec : decodedList) {
                BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(dec.image(), dec.iccProfile());
                bgrMats.add(ImageIoHelper.bufferedImageToBgrMat(srgb));
            }

            List<DetectedRegion> regions = buildMask(bgrMats.get(0), mask, sharedMaskBytes, sharedRegions, options);
            if (Core.countNonZero(mask) == 0) {
                estimateCommonBatchMask(bgrMats, mask);
            }

            dilateMaskBounded(mask, dilatedMask, FULL_RES_DILATE_PX);

            List<Mat> cleanedMats = invertSharedSemiTransparentWatermark(bgrMats, dilatedMask);

            List<ProcessedResult> out = new ArrayList<>(inputs.size());
            byte[] maskPng = encodeBinaryMaskPng(dilatedMask);
            long perItemMs = Math.max(1L, ((System.nanoTime() - t0) / 1_000_000) / inputs.size());

            for (int i = 0; i < decodedList.size(); i++) {
                copyOriginalOutsideMask(bgrMats.get(i), cleanedMats.get(i), dilatedMask);
                assertZeroOutsideMaskDiff(bgrMats.get(i), cleanedMats.get(i), dilatedMask);
                ImageIoHelper.DecodedImage dec = decodedList.get(i);
                ImageIoHelper.ImageMetadataPayload meta = ImageIoHelper.extractMetadata(
                        inputs.get(i), dec.iccProfile(), dec.hadExifOrientation()
                );
                QualityCheckResult qc = evaluateResultQuality(bgrMats.get(i), cleanedMats.get(i), mask, dilatedMask);
                BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(dec.image(), dec.iccProfile());
                BufferedImage cleanedImg = ImageIoHelper.bgrMatToBufferedImage(cleanedMats.get(i));
                cleanedMats.get(i).release();

                String targetFmt = resolveOutputFormat(options.outputFormat(), dec.format());
                float quality = "jpg".equals(targetFmt) ? JPG_QUALITY : ("webp".equals(targetFmt) ? 0.94f : 1.0f);
                byte[] resBytes = ImageIoHelper.encodeWithMetadata(cleanedImg, targetFmt, quality, meta);
                byte[] origPng = ImageIoHelper.encode(srgb, "png", 1.0f);

                out.add(new ProcessedResult(
                        origPng, maskPng, resBytes, targetFmt,
                        refW, refH, regions, perItemMs, "batch-alpha-invert", qc.needsReview(), null
                ));
            }
            return out;
        } finally {
            for (Mat m : bgrMats) m.release();
            mask.release();
            dilatedMask.release();
        }
    }

    private List<DetectedRegion> buildMask(
            Mat origBgr,
            Mat maskOut,
            byte[] userMaskBytes,
            List<DetectedRegion> userRegions,
            WmRemoverOptions options
    ) throws Exception {
        int w = origBgr.cols();
        int h = origBgr.rows();
        List<DetectedRegion> used = new ArrayList<>();

        if (userMaskBytes != null && userMaskBytes.length > 0) {
            ImageIoHelper.DecodedImage decodedMask = ImageIoHelper.readAndNormalize(userMaskBytes, properties);
            Mat mMat = ImageIoHelper.bufferedImageToBgraMat(decodedMask.image());
            Mat resizedMask = new Mat();
            try {
                if (mMat.cols() != w || mMat.rows() != h) {
                    Imgproc.resize(mMat, resizedMask, new Size(w, h), 0, 0, Imgproc.INTER_NEAREST);
                } else {
                    mMat.copyTo(resizedMask);
                }
                byte[] rgba = new byte[w * h * 4];
                byte[] bin = new byte[w * h];
                resizedMask.get(0, 0, rgba);
                for (int i = 0; i < w * h; i++) {
                    int b = rgba[i * 4] & 0xFF;
                    int g = rgba[i * 4 + 1] & 0xFF;
                    int r = rgba[i * 4 + 2] & 0xFF;
                    int a = rgba[i * 4 + 3] & 0xFF;
                    boolean isMarked = (a > 20 && (r > 128 || g > 128 || b > 128)) || (r > 200 && g > 200 && b > 200);
                    bin[i] = isMarked ? (byte) 255 : (byte) 0;
                }
                maskOut.put(0, 0, bin);
            } finally {
                mMat.release();
                resizedMask.release();
            }
        }

        // Convert detected or manual box regions into pixel-level glyph masks rather than filling solid rectangles
        Mat gray = new Mat();
        try {
            Imgproc.cvtColor(origBgr, gray, Imgproc.COLOR_BGR2GRAY);
            List<DetectedRegion> boxesToMask = new ArrayList<>();
            if (userRegions != null && !userRegions.isEmpty()) {
                for (DetectedRegion reg : userRegions) {
                    int rx = Math.max(0, Math.min(w - 1, reg.x()));
                    int ry = Math.max(0, Math.min(h - 1, reg.y()));
                    int rw = Math.max(1, Math.min(w - rx, reg.width()));
                    int rh = Math.max(1, Math.min(h - ry, reg.height()));
                    DetectedRegion norm = new DetectedRegion(rx, ry, rw, rh, reg.confidence() > 0 ? reg.confidence() : 1.0,
                            reg.source() != null ? reg.source() : "manual");
                    boxesToMask.add(norm);
                    used.add(norm);
                }
            } else if (Core.countNonZero(maskOut) == 0) {
                List<DetectedRegion> detected = detectService.detectWatermarks(
                        origBgr, null, options.useOcr(), Sensitivity.HIGH
                );
                boxesToMask.addAll(detected);
                used.addAll(detected);
            }

            // Extract exact glyph pixels per detected/manual box and combine with any manual brush/rect mask
            if (!boxesToMask.isEmpty()) {
                for (DetectedRegion reg : boxesToMask) {
                    Rect r = new Rect(reg.x(), reg.y(), reg.width(), reg.height());
                    Mat glyphSub = WmRemoverDetectService.extractGlyphMaskInsideBox(origBgr, gray, r, true);
                    Mat dstSub = new Mat(maskOut, r);
                    try {
                        if (Core.countNonZero(glyphSub) >= 4) {
                            Core.bitwise_or(dstSub, glyphSub, dstSub);
                        } else if ("manual".equals(reg.source())) {
                            // Manual box with uniform opaque patch where median subtraction yields empty: honor user's box
                            Imgproc.rectangle(maskOut, r, new Scalar(255), -1);
                        }
                    } finally {
                        glyphSub.release();
                        dstSub.release();
                    }
                }
            }
        } finally {
            gray.release();
        }
        return used;
    }

    private void dilateMaskBounded(Mat srcMask, Mat dstMask, int radiusPx) {
        int r = Math.max(1, Math.min(2, radiusPx));
        Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(r * 2 + 1, r * 2 + 1));
        Imgproc.dilate(srcMask, dstMask, k);
        k.release();
    }

    private void buildTighterRetryMask(Mat baseMask, Mat dilatedMask, Mat outTighter) {
        // Retry with minimal 1px dilation from baseMask, or 1px erosion of dilatedMask if baseMask already large
        Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(3, 3));
        try {
            Mat candidate = new Mat();
            Imgproc.dilate(baseMask, candidate, k);
            if (Core.countNonZero(candidate) < Core.countNonZero(dilatedMask)) {
                candidate.copyTo(outTighter);
            } else {
                Imgproc.erode(dilatedMask, outTighter, k);
            }
            candidate.release();
        } finally {
            k.release();
        }
    }

    /**
     * Crop-based inpainting pipeline:
     * - Crops around each mask component with >= 2x mask size padding
     * - Uses OpenCV Telea for thin strokes (< ~6px), and LaMa ONNX on crops for everything else
     * - Reflect-pads crops smaller than 512x512 without aspect distortion
     * - Composites with 2-3px inner-edge feather ONLY; leaves every outside pixel bit-exact untouched
     */
    /**
     * Processes each confirmed watermark region separately with its own padded crop and local mask,
     * compositing every region cleanly into {@code outputBgr} against unmodified {@code origBgr}.
     * Remaining manual brush strokes outside region boxes are filled in a final pass.
     */
    private String runSmartFillPerRegion(
            Mat origBgr,
            Mat outputBgr,
            Mat baseMask,
            Mat dilatedMask,
            List<DetectedRegion> regions
    ) throws Exception {
        int imgW = origBgr.cols();
        int imgH = origBgr.rows();
        Mat covered = new Mat(imgH, imgW, CvType.CV_8UC1, Scalar.all(0));
        Set<String> methods = new LinkedHashSet<>();
        try {
            for (DetectedRegion reg : regions) {
                int rx = Math.max(0, Math.min(imgW - 1, reg.x()));
                int ry = Math.max(0, Math.min(imgH - 1, reg.y()));
                int rw = Math.max(1, Math.min(imgW - rx, reg.width()));
                int rh = Math.max(1, Math.min(imgH - ry, reg.height()));
                Rect box = new Rect(rx, ry, rw, rh);

                Mat regBase = new Mat(imgH, imgW, CvType.CV_8UC1, Scalar.all(0));
                Mat regDilated = new Mat(imgH, imgW, CvType.CV_8UC1, Scalar.all(0));
                Mat regOut = origBgr.clone();
                try {
                    Mat baseSub = new Mat(baseMask, box);
                    Mat regBaseSub = new Mat(regBase, box);
                    baseSub.copyTo(regBaseSub);
                    baseSub.release();
                    regBaseSub.release();

                    if (Core.countNonZero(regBase) == 0) continue;

                    dilateMaskBounded(regBase, regDilated, FULL_RES_DILATE_PX);
                    String m = runSmartFillCrops(origBgr, regOut, regBase, regDilated);
                    if (!"none".equals(m)) {
                        methods.add(m);
                        regOut.copyTo(outputBgr, regDilated);
                        Core.bitwise_or(covered, regDilated, covered);
                    }
                } finally {
                    regBase.release();
                    regDilated.release();
                    regOut.release();
                }
            }

            // Fill any manual brush pixels drawn outside confirmed region boxes
            Mat leftover = new Mat();
            Mat leftoverOut = origBgr.clone();
            try {
                Core.subtract(dilatedMask, covered, leftover);
                if (Core.countNonZero(leftover) > 0) {
                    String m = runSmartFillCrops(origBgr, leftoverOut, baseMask, leftover);
                    if (!"none".equals(m)) {
                        methods.add(m);
                        leftoverOut.copyTo(outputBgr, leftover);
                    }
                }
            } finally {
                leftover.release();
                leftoverOut.release();
            }
        } finally {
            covered.release();
        }
        return methods.isEmpty() ? "none" : String.join("+", methods);
    }

    private String runSmartFillCrops(Mat origBgr, Mat outputBgr, Mat baseMask, Mat dilatedMask) throws Exception {
        int imgW = origBgr.cols();
        int imgH = origBgr.rows();

        List<Rect> cropRects = computeMergedCropRects(dilatedMask, imgW, imgH);
        if (cropRects.isEmpty()) return "none";

        OrtSession session = onnxManager.isModelAvailable(LAMA_MODEL) ? onnxManager.getSession(LAMA_MODEL) : null;
        OrtEnvironment env = session != null ? onnxManager.getEnvironment() : null;

        boolean usedTelea = false;
        boolean usedLama = false;

        for (Rect crop : cropRects) {
            List<Rect> subCrops = splitOversizedCropIfFit(crop, dilatedMask, imgW, imgH);
            if (subCrops.size() == 1) {
                Rect sc = subCrops.get(0);
                Mat imgCrop = new Mat(origBgr, sc);
                Mat baseCrop = new Mat(baseMask, sc);
                Mat maskCrop = new Mat(dilatedMask, sc);
                if (Core.countNonZero(maskCrop) == 0) continue;

                double strokeWidthPx = estimateMaxStrokeWidthPx(baseCrop);
                Mat inpaintedCrop;
                if (strokeWidthPx > 0 && strokeWidthPx < TELEA_STROKE_LIMIT_PX
                        && !isComplexTextureAroundMask(imgCrop, maskCrop)) {
                    inpaintedCrop = runTeleaOnCrop(imgCrop, maskCrop);
                    usedTelea = true;
                } else if (session != null && env != null) {
                    inpaintedCrop = runLamaOnCrop(imgCrop, maskCrop, session, env);
                    usedLama = true;
                } else {
                    inpaintedCrop = runTeleaOnCrop(imgCrop, maskCrop);
                    usedTelea = true;
                }

                try {
                    featherPasteCropExactOutside(outputBgr, sc, inpaintedCrop, maskCrop);
                } finally {
                    inpaintedCrop.release();
                }
            } else {
                // Overlapping native 1:1 512x512 patches: read strictly from unmodified origBgr, blend overlaps smoothly
                int unionX1 = subCrops.stream().mapToInt(r -> r.x).min().orElse(0);
                int unionY1 = subCrops.stream().mapToInt(r -> r.y).min().orElse(0);
                int unionX2 = subCrops.stream().mapToInt(r -> r.x + r.width).max().orElse(imgW);
                int unionY2 = subCrops.stream().mapToInt(r -> r.y + r.height).max().orElse(imgH);
                Rect unionRect = new Rect(unionX1, unionY1, unionX2 - unionX1, unionY2 - unionY1);
                int uw = unionRect.width;
                int uh = unionRect.height;

                float[] accBgr = new float[uw * uh * 3];
                float[] accWeight = new float[uw * uh];

                for (Rect sc : subCrops) {
                    Mat imgCrop = new Mat(origBgr, sc);
                    Mat maskCrop = new Mat(dilatedMask, sc);
                    if (Core.countNonZero(maskCrop) == 0) continue;

                    Mat tileOut;
                    if (session != null && env != null) {
                        tileOut = runLamaOnCrop(imgCrop, maskCrop, session, env);
                        usedLama = true;
                    } else {
                        tileOut = runTeleaOnCrop(imgCrop, maskCrop);
                        usedTelea = true;
                    }

                    try {
                        int tw = sc.width;
                        int th = sc.height;
                        byte[] tileBytes = new byte[tw * th * 3];
                        tileOut.get(0, 0, tileBytes);

                        // Raised-cosine / border-distance weight fades over 96px overlap without degrading center sharpness
                        double ramp = Math.min(96.0, Math.min(tw, th) / 3.0);
                        int ox = sc.x - unionX1;
                        int oy = sc.y - unionY1;

                        for (int y = 0; y < th; y++) {
                            double wy = Math.min(1.0, Math.min(y + 1, th - y) / ramp);
                            for (int x = 0; x < tw; x++) {
                                double wx = Math.min(1.0, Math.min(x + 1, tw - x) / ramp);
                                float wgt = (float) Math.max(0.02, wx * wy);
                                int srcIdx = (y * tw + x) * 3;
                                int dstPx = (oy + y) * uw + (ox + x);
                                accWeight[dstPx] += wgt;
                                accBgr[dstPx * 3] += (tileBytes[srcIdx] & 0xFF) * wgt;
                                accBgr[dstPx * 3 + 1] += (tileBytes[srcIdx + 1] & 0xFF) * wgt;
                                accBgr[dstPx * 3 + 2] += (tileBytes[srcIdx + 2] & 0xFF) * wgt;
                            }
                        }
                    } finally {
                        tileOut.release();
                    }
                }

                Mat mergedUnion = new Mat(uh, uw, CvType.CV_8UC3);
                byte[] mergedBytes = new byte[uw * uh * 3];
                byte[] origUnionBytes = new byte[uw * uh * 3];
                Mat origUnionSub = new Mat(origBgr, unionRect);
                origUnionSub.get(0, 0, origUnionBytes);
                origUnionSub.release();

                for (int i = 0; i < uw * uh; i++) {
                    float wt = accWeight[i];
                    int p = i * 3;
                    if (wt > 0f) {
                        mergedBytes[p] = (byte) Math.max(0, Math.min(255, Math.round(accBgr[p] / wt)));
                        mergedBytes[p + 1] = (byte) Math.max(0, Math.min(255, Math.round(accBgr[p + 1] / wt)));
                        mergedBytes[p + 2] = (byte) Math.max(0, Math.min(255, Math.round(accBgr[p + 2] / wt)));
                    } else {
                        mergedBytes[p] = origUnionBytes[p];
                        mergedBytes[p + 1] = origUnionBytes[p + 1];
                        mergedBytes[p + 2] = origUnionBytes[p + 2];
                    }
                }
                mergedUnion.put(0, 0, mergedBytes);
                Mat unionMask = new Mat(dilatedMask, unionRect);
                try {
                    featherPasteCropExactOutside(outputBgr, unionRect, mergedUnion, unionMask);
                } finally {
                    mergedUnion.release();
                    unionMask.release();
                }
            }
        }

        if (usedLama && usedTelea) return "telea+lama-crop-onnx";
        if (usedTelea) return "telea-thin-stroke";
        return usedLama ? "lama-crop-onnx" : "none";
    }

    private double estimateMaxStrokeWidthPx(Mat maskCrop) {
        if (Core.countNonZero(maskCrop) == 0) return 0.0;
        Mat dist = new Mat();
        try {
            Imgproc.distanceTransform(maskCrop, dist, Imgproc.DIST_L2, 3);
            Core.MinMaxLocResult mm = Core.minMaxLoc(dist);
            return mm.maxVal * 2.0;
        } finally {
            dist.release();
        }
    }

    private Mat runTeleaOnCrop(Mat imgCrop, Mat maskCrop) {
        Mat out = new Mat();
        Photo.inpaint(imgCrop, maskCrop, out, 3.5, Photo.INPAINT_TELEA);
        return out;
    }

    private List<Rect> computeMergedCropRects(Mat mask, int imgW, int imgH) {
        List<MatOfPoint> contours = new ArrayList<>();
        Mat hierarchy = new Mat();
        Imgproc.findContours(mask.clone(), contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE);
        hierarchy.release();

        List<Rect> boxes = new ArrayList<>();
        for (MatOfPoint c : contours) {
            Rect r = Imgproc.boundingRect(c);
            c.release();
            if (r.width > 0 && r.height > 0) {
                boxes.add(r);
            }
        }
        if (boxes.isEmpty()) return Collections.emptyList();

        // Merge nearby boxes belonging to the same word/watermark strip (wait: gap <= 48px)
        boolean changed = true;
        while (changed) {
            changed = false;
            for (int i = 0; i < boxes.size(); i++) {
                for (int j = i + 1; j < boxes.size(); j++) {
                    Rect a = boxes.get(i);
                    Rect b = boxes.get(j);
                    if (rectsClose(a, b, 48)) {
                        int x1 = Math.min(a.x, b.x);
                        int y1 = Math.min(a.y, b.y);
                        int x2 = Math.max(a.x + a.width, b.x + b.width);
                        int y2 = Math.max(a.y + a.height, b.y + b.height);
                        boxes.set(i, new Rect(x1, y1, x2 - x1, y2 - y1));
                        boxes.remove(j);
                        changed = true;
                        break;
                    }
                }
                if (changed) break;
            }
        }

        // Pad around each mask by at least 2x the mask size (clamped cleanly to image bounds)
        List<Rect> padded = new ArrayList<>(boxes.size());
        for (Rect b : boxes) {
            int padX = Math.max(64, b.width * 2);
            int padY = Math.max(64, b.height * 2);
            int x1 = Math.max(0, b.x - padX);
            int y1 = Math.max(0, b.y - padY);
            int x2 = Math.min(imgW, b.x + b.width + padX);
            int y2 = Math.min(imgH, b.y + b.height + padY);
            padded.add(new Rect(x1, y1, x2 - x1, y2 - y1));
        }
        return padded;
    }

    /**
     * Splits wide banners/regions (>512px) into overlapping 512x512 tiles along their span so LaMa runs at 1:1
     * resolution whenever individual strokes fit, preserving full texture detail.
     */
    private List<Rect> splitOversizedCropIfFit(Rect crop, Mat dilatedMask, int imgW, int imgH) {
        if (crop.width <= LAMA_RES && crop.height <= LAMA_RES) {
            return List.of(crop);
        }

        // Locate mask bounding box inside crop so tiles stay centered around the mask with >= 2x context
        Mat subMask = new Mat(dilatedMask, crop);
        Rect maskTight = Imgproc.boundingRect(subMask);
        subMask.release();
        int mx1 = crop.x + maskTight.x;
        int my1 = crop.y + maskTight.y;
        int mx2 = mx1 + maskTight.width;
        int my2 = my1 + maskTight.height;

        // If the entire mask fits well inside a single 512x512 window with >= 2x vertical/horizontal context where possible:
        if (maskTight.width <= LAMA_RES - 128 && maskTight.height <= LAMA_RES - 128) {
            int tw = Math.min(imgW, Math.min(crop.width, LAMA_RES));
            int th = Math.min(imgH, Math.min(crop.height, LAMA_RES));
            int tx = Math.max(0, Math.min(imgW - tw, (mx1 + mx2) / 2 - tw / 2));
            int ty = Math.max(0, Math.min(imgH - th, (my1 + my2) / 2 - th / 2));
            return List.of(new Rect(tx, ty, tw, th));
        }

        // Tile across the mask's span at 512x512 with generous overlap so 1:1 LaMa runs on every banner section
        int tileW = Math.min(imgW, LAMA_RES);
        int tileH = Math.min(imgH, LAMA_RES);
        int spanX1 = Math.max(0, mx1 - 64);
        int spanY1 = Math.max(0, my1 - 64);
        int spanX2 = Math.min(imgW, mx2 + 64);
        int spanY2 = Math.min(imgH, my2 + 64);

        List<Rect> tiles = new ArrayList<>();
        int stepX = Math.max(128, tileW - 192);
        int stepY = Math.max(128, tileH - 192);

        for (int y = Math.max(0, (my1 + my2) / 2 - tileH / 2); ; ) {
            int ty = Math.max(0, Math.min(imgH - tileH, y));
            if (maskTight.height <= tileH - 64) {
                // Single centered vertical band keeps full top+bottom context
                for (int x = spanX1; ; x += stepX) {
                    int tx = Math.max(0, Math.min(imgW - tileW, x));
                    tiles.add(new Rect(tx, ty, tileW, tileH));
                    if (tx + tileW >= spanX2 || tx + tileW >= imgW) break;
                }
                break;
            } else {
                for (int x = spanX1; ; x += stepX) {
                    int tx = Math.max(0, Math.min(imgW - tileW, x));
                    tiles.add(new Rect(tx, ty, tileW, tileH));
                    if (tx + tileW >= spanX2 || tx + tileW >= imgW) break;
                }
                if (ty + tileH >= spanY2 || ty + tileH >= imgH) break;
                y = ty + stepY;
            }
        }
        return tiles.isEmpty() ? List.of(crop) : tiles;
    }

    /**
     * Runs LaMa ONNX strictly on the crop:
     * - If crop <= 512x512, pads around it with reflection border (1:1 scale, ZERO stretching/blur).
     * - If crop > 512 in either axis, downscales uniformly preserving aspect ratio + reflect-pads shorter side,
     *   runs LaMa at 512x512, crops away padding, and resizes ONLY the crop back to original crop size.
     */
    private Mat runLamaOnCrop(Mat cropBgr, Mat cropMask, OrtSession session, OrtEnvironment env) throws Exception {
        int origCw = cropBgr.cols();
        int origCh = cropBgr.rows();

        double scale = (origCw > LAMA_RES || origCh > LAMA_RES)
                ? (double) LAMA_RES / Math.max(origCw, origCh)
                : 1.0;
        int scaledW = Math.max(1, Math.min(LAMA_RES, (int) Math.round(origCw * scale)));
        int scaledH = Math.max(1, Math.min(LAMA_RES, (int) Math.round(origCh * scale)));

        Mat scaledBgr = new Mat();
        Mat scaledMask = new Mat();
        Mat paddedBgr = new Mat();
        Mat paddedRgb = new Mat();
        Mat paddedMask = new Mat();

        try {
            if (scaledW != origCw || scaledH != origCh) {
                Imgproc.resize(cropBgr, scaledBgr, new Size(scaledW, scaledH), 0, 0, Imgproc.INTER_AREA);
                Imgproc.resize(cropMask, scaledMask, new Size(scaledW, scaledH), 0, 0, Imgproc.INTER_NEAREST);
            } else {
                cropBgr.copyTo(scaledBgr);
                cropMask.copyTo(scaledMask);
            }

            int padTop = (LAMA_RES - scaledH) / 2;
            int padBot = LAMA_RES - scaledH - padTop;
            int padLeft = (LAMA_RES - scaledW) / 2;
            int padRight = LAMA_RES - scaledW - padLeft;

            Core.copyMakeBorder(scaledBgr, paddedBgr, padTop, padBot, padLeft, padRight, Core.BORDER_REFLECT_101);
            Core.copyMakeBorder(scaledMask, paddedMask, padTop, padBot, padLeft, padRight, Core.BORDER_CONSTANT, Scalar.all(0));
            Imgproc.cvtColor(paddedBgr, paddedRgb, Imgproc.COLOR_BGR2RGB);

            int hw = LAMA_RES * LAMA_RES;
            byte[] rgbBytes = new byte[hw * 3];
            byte[] maskBytes = new byte[hw];
            paddedRgb.get(0, 0, rgbBytes);
            paddedMask.get(0, 0, maskBytes);

            float[] imgTensor = new float[3 * hw];
            float[] maskTensor = new float[hw];
            for (int i = 0; i < hw; i++) {
                int s = i * 3;
                imgTensor[i] = (rgbBytes[s] & 0xFF) / 255.0f;
                imgTensor[hw + i] = (rgbBytes[s + 1] & 0xFF) / 255.0f;
                imgTensor[2 * hw + i] = (rgbBytes[s + 2] & 0xFF) / 255.0f;
                maskTensor[i] = (maskBytes[i] & 0xFF) > 127 ? 1.0f : 0.0f;
            }

            long[] imgShape = new long[]{1, 3, LAMA_RES, LAMA_RES};
            long[] maskShape = new long[]{1, 1, LAMA_RES, LAMA_RES};

            try (OnnxTensor imgT = OnnxTensor.createTensor(env, FloatBuffer.wrap(imgTensor), imgShape);
                 OnnxTensor maskT = OnnxTensor.createTensor(env, FloatBuffer.wrap(maskTensor), maskShape);
                 OrtSession.Result res = session.run(Map.of("image", imgT, "mask", maskT))) {

                float[][][][] out4d = (float[][][][]) res.get(0).getValue();
                byte[] outBgr512 = new byte[hw * 3];
                for (int y = 0; y < LAMA_RES; y++) {
                    for (int x = 0; x < LAMA_RES; x++) {
                        int idx = (y * LAMA_RES + x) * 3;
                        float r = out4d[0][0][y][x];
                        float g = out4d[0][1][y][x];
                        float b = out4d[0][2][y][x];
                        outBgr512[idx] = (byte) Math.max(0, Math.min(255, Math.round(b)));
                        outBgr512[idx + 1] = (byte) Math.max(0, Math.min(255, Math.round(g)));
                        outBgr512[idx + 2] = (byte) Math.max(0, Math.min(255, Math.round(r)));
                    }
                }

                Mat out512 = new Mat(LAMA_RES, LAMA_RES, CvType.CV_8UC3);
                out512.put(0, 0, outBgr512);
                Mat unpadded = new Mat(out512, new Rect(padLeft, padTop, scaledW, scaledH));
                Mat outOrigSize = new Mat();
                if (scaledW != origCw || scaledH != origCh) {
                    // Fix 1: Resize result back with Lanczos4, not bilinear
                    Imgproc.resize(unpadded, outOrigSize, new Size(origCw, origCh), 0, 0, Imgproc.INTER_LANCZOS4);
                } else {
                    unpadded.copyTo(outOrigSize);
                }
                unpadded.release();
                out512.release();
                return outOrigSize;
            }
        } finally {
            scaledBgr.release();
            scaledMask.release();
            paddedBgr.release();
            paddedRgb.release();
            paddedMask.release();
        }
    }

    /**
     * Composites with 1-2px feather strictly at the inner mask edge (FEATHER_EDGE_PX),
     * keeping every pixel outside the mask bit-exact unchanged (diff = 0).
     */
    private void featherPasteCropExactOutside(Mat targetFull, Rect cropRect, Mat inpaintedCrop, Mat maskCrop) {
        int cw = cropRect.width;
        int ch = cropRect.height;

        Mat distIn = new Mat();
        try {
            Imgproc.distanceTransform(maskCrop, distIn, Imgproc.DIST_L2, 3);
            float[] distArr = new float[cw * ch];
            byte[] hardArr = new byte[cw * ch];
            distIn.get(0, 0, distArr);
            maskCrop.get(0, 0, hardArr);

            Mat targetSub = new Mat(targetFull, cropRect);
            byte[] dstBytes = new byte[cw * ch * 3];
            byte[] srcBytes = new byte[cw * ch * 3];
            targetSub.get(0, 0, dstBytes);
            inpaintedCrop.get(0, 0, srcBytes);

            for (int i = 0; i < hardArr.length; i++) {
                // Fix 4: Outside mask pixels remain bit-exact unchanged (difference = 0)
                if ((hardArr[i] & 0xFF) == 0) continue;

                float d = distArr[i];
                float alpha;
                if (d >= FEATHER_EDGE_PX) {
                    alpha = 1.0f;
                } else {
                    float t = Math.max(0.35f, Math.min(1.0f, d / FEATHER_EDGE_PX));
                    alpha = t * t * (3.0f - 2.0f * t);
                }

                int p = i * 3;
                for (int c = 0; c < 3; c++) {
                    float orig = dstBytes[p + c] & 0xFF;
                    float inp = srcBytes[p + c] & 0xFF;
                    dstBytes[p + c] = (byte) Math.max(0, Math.min(255, Math.round(orig * (1.0f - alpha) + inp * alpha)));
                }
            }
            targetSub.put(0, 0, dstBytes);
        } finally {
            distIn.release();
        }
    }

    /**
     * Fix 2 Option B: Converts the filled region and an 8-16 px surrounding unmasked ring to LAB,
     * and shifts each pixel's LAB value smoothly toward the local ring mean and std per channel.
     * Local normalized convolution over the 8-16 px unmasked ring preserves gradients (sky/sea) and avoids
     * mixing multi-surface borders (e.g. bright horizon touching dark rock).
     */
    private void applyColorMatchLabRing(Mat origBgr, Mat filledBgr, Mat dilatedMask) {
        int imgW = origBgr.cols();
        int imgH = origBgr.rows();
        List<Rect> comps = extractConnectedMaskBoxes(dilatedMask, imgW, imgH, 20);

        Mat kOuter = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(29, 29)); // 14 px outer ring (within 8-16 px)
        Mat kInner = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(3, 3));
        try {
            for (Rect box : comps) {
                Mat fillCrop = new Mat(filledBgr, box);
                Mat origCrop = new Mat(origBgr, box);
                Mat maskCrop = new Mat(dilatedMask, box);

                Mat fillLab = new Mat();
                Mat origLab = new Mat();
                Mat outerDil = new Mat();
                Mat innerDil = new Mat();
                Mat ringMask = new Mat();
                Mat cleanRingMask = new Mat();
                Mat nonMaskGlobal = new Mat();

                Mat ringMask32 = new Mat();
                Mat fillMask32 = new Mat();
                Mat origLab32 = new Mat();
                Mat fillLab32 = new Mat();
                Mat ringNum = new Mat();
                Mat ringDen = new Mat();
                Mat fillNum = new Mat();
                Mat fillDen = new Mat();
                Mat origSq32 = new Mat();
                Mat fillSq32 = new Mat();
                Mat ringSqNum = new Mat();
                Mat fillSqNum = new Mat();
                Mat dist = new Mat();
                Mat adjustedBgr = new Mat();

                try {
                    Core.bitwise_not(maskCrop, nonMaskGlobal);
                    Imgproc.dilate(maskCrop, outerDil, kOuter);
                    Imgproc.dilate(maskCrop, innerDil, kInner);
                    Core.subtract(outerDil, innerDil, ringMask);
                    Core.bitwise_and(ringMask, nonMaskGlobal, cleanRingMask);

                    if (Core.countNonZero(maskCrop) < 8 || Core.countNonZero(cleanRingMask) < 24) {
                        continue;
                    }

                    Imgproc.cvtColor(fillCrop, fillLab, Imgproc.COLOR_BGR2Lab);
                    Imgproc.cvtColor(origCrop, origLab, Imgproc.COLOR_BGR2Lab);

                    origLab.convertTo(origLab32, CvType.CV_32FC3);
                    fillLab.convertTo(fillLab32, CvType.CV_32FC3);
                    cleanRingMask.convertTo(ringMask32, CvType.CV_32FC1, 1.0 / 255.0);
                    maskCrop.convertTo(fillMask32, CvType.CV_32FC1, 1.0 / 255.0);

                    Mat ringMask3 = new Mat();
                    Mat fillMask3 = new Mat();
                    Core.merge(List.of(ringMask32, ringMask32, ringMask32), ringMask3);
                    Core.merge(List.of(fillMask32, fillMask32, fillMask32), fillMask3);

                    Mat ringWeighted = new Mat();
                    Mat fillWeighted = new Mat();
                    Core.multiply(origLab32, ringMask3, ringWeighted);
                    Core.multiply(fillLab32, fillMask3, fillWeighted);

                    Mat ringSqWeighted = new Mat();
                    Mat fillSqWeighted = new Mat();
                    Core.multiply(origLab32, origLab32, origSq32);
                    Core.multiply(fillLab32, fillLab32, fillSq32);
                    Core.multiply(origSq32, ringMask3, ringSqWeighted);
                    Core.multiply(fillSq32, fillMask3, fillSqWeighted);

                    Size kLocal = new Size(33, 33);
                    double sigma = 9.0;
                    Imgproc.GaussianBlur(ringWeighted, ringNum, kLocal, sigma);
                    Imgproc.GaussianBlur(ringMask32, ringDen, kLocal, sigma);
                    Imgproc.GaussianBlur(fillWeighted, fillNum, kLocal, sigma);
                    Imgproc.GaussianBlur(fillMask32, fillDen, kLocal, sigma);
                    Imgproc.GaussianBlur(ringSqWeighted, ringSqNum, kLocal, sigma);
                    Imgproc.GaussianBlur(fillSqWeighted, fillSqNum, kLocal, sigma);

                    ringMask3.release();
                    fillMask3.release();
                    ringWeighted.release();
                    fillWeighted.release();
                    ringSqWeighted.release();
                    fillSqWeighted.release();

                    int cw = box.width;
                    int ch = box.height;
                    int n = cw * ch;
                    float[] fLab = new float[n * 3];
                    float[] rMeanArr = new float[n * 3];
                    float[] rDenArr = new float[n];
                    float[] fMeanArr = new float[n * 3];
                    float[] fDenArr = new float[n];
                    float[] rSqArr = new float[n * 3];
                    float[] fSqArr = new float[n * 3];
                    float[] dArr = new float[n];
                    byte[] mBytes = new byte[n];

                    fillLab32.get(0, 0, fLab);
                    ringNum.get(0, 0, rMeanArr);
                    ringDen.get(0, 0, rDenArr);
                    fillNum.get(0, 0, fMeanArr);
                    fillDen.get(0, 0, fDenArr);
                    ringSqNum.get(0, 0, rSqArr);
                    fillSqNum.get(0, 0, fSqArr);
                    maskCrop.get(0, 0, mBytes);
                    Imgproc.distanceTransform(maskCrop, dist, Imgproc.DIST_L2, 3);
                    dist.get(0, 0, dArr);

                    byte[] adjLabBytes = new byte[n * 3];
                    fillLab.get(0, 0, adjLabBytes);

                    for (int i = 0; i < n; i++) {
                        if ((mBytes[i] & 0xFF) == 0) continue;
                        float rd = rDenArr[i];
                        float fd = fDenArr[i];
                        if (rd < 0.04f || fd < 0.02f) continue;

                        int p = i * 3;
                        float edgeBlend = Math.min(1.0f, dArr[i] / 2.0f) * 0.72f;
                        for (int c = 0; c < 3; c++) {
                            double rm = rMeanArr[p + c] / rd;
                            double fm = fMeanArr[p + c] / fd;
                            double rVar = Math.max(0.0, (rSqArr[p + c] / rd) - rm * rm);
                            double fVar = Math.max(0.0, (fSqArr[p + c] / fd) - fm * fm);
                            double rStd = Math.sqrt(rVar);
                            double fStd = Math.sqrt(fVar);

                            // Only shift when fill genuinely drifts in L/chroma (> deadband), preserving natural waves & gradients
                            double deadband = (c == 0) ? 10.5 : 5.5;
                            double meanDiff = rm - fm;
                            double effMeanShift = Math.abs(meanDiff) <= deadband
                                    ? 0.0
                                    : Math.signum(meanDiff) * (Math.abs(meanDiff) - deadband);
                            double bimodalDamp = (rStd > 26.0) ? Math.max(0.20, 26.0 / rStd) : 1.0;
                            double stdDelta = Math.abs(rStd - fStd);
                            double scale = (fStd < 2.0 || rStd < 2.0 || rStd > 24.0 || stdDelta <= 6.0 || Math.abs(meanDiff) <= deadband)
                                    ? 1.0
                                    : Math.max(0.88, Math.min(1.15, rStd / fStd));

                            double val = fLab[p + c];
                            double target = (val - fm) * scale + fm + effMeanShift * bimodalDamp;
                            double delta = Math.max(-14.0, Math.min(14.0, target - val));
                            double outVal = val + delta * edgeBlend;
                            adjLabBytes[p + c] = (byte) Math.max(0, Math.min(255, Math.round(outVal)));
                        }
                    }

                    fillLab.put(0, 0, adjLabBytes);
                    Imgproc.cvtColor(fillLab, adjustedBgr, Imgproc.COLOR_Lab2BGR);
                    adjustedBgr.copyTo(fillCrop, maskCrop);
                } finally {
                    fillLab.release();
                    origLab.release();
                    outerDil.release();
                    innerDil.release();
                    ringMask.release();
                    cleanRingMask.release();
                    nonMaskGlobal.release();
                    ringMask32.release();
                    fillMask32.release();
                    origLab32.release();
                    fillLab32.release();
                    ringNum.release();
                    ringDen.release();
                    fillNum.release();
                    fillDen.release();
                    origSq32.release();
                    fillSq32.release();
                    ringSqNum.release();
                    fillSqNum.release();
                    dist.release();
                    adjustedBgr.release();
                }
            }
        } finally {
            kOuter.release();
            kInner.release();
        }
    }

    private List<Rect> extractConnectedMaskBoxes(Mat mask, int imgW, int imgH, int padPx) {
        List<MatOfPoint> contours = new ArrayList<>();
        Mat hierarchy = new Mat();
        Imgproc.findContours(mask.clone(), contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE);
        hierarchy.release();

        List<Rect> boxes = new ArrayList<>(contours.size());
        for (MatOfPoint c : contours) {
            Rect r = Imgproc.boundingRect(c);
            c.release();
            if (r.width <= 0 || r.height <= 0) continue;
            int x1 = Math.max(0, r.x - padPx);
            int y1 = Math.max(0, r.y - padPx);
            int x2 = Math.min(imgW, r.x + r.width + padPx);
            int y2 = Math.min(imgH, r.y + r.height + padPx);
            boxes.add(new Rect(x1, y1, x2 - x1, y2 - y1));
        }
        return boxes;
    }

    /**
     * Fix 4: Copies original pixels for every pixel outside the mask byte-for-byte.
     */
    private void copyOriginalOutsideMask(Mat origBgr, Mat outputBgr, Mat mask) {
        int total = origBgr.rows() * origBgr.cols();
        byte[] origBytes = new byte[total * 3];
        byte[] outBytes = new byte[total * 3];
        byte[] mBytes = new byte[total];
        origBgr.get(0, 0, origBytes);
        outputBgr.get(0, 0, outBytes);
        mask.get(0, 0, mBytes);

        for (int i = 0; i < total; i++) {
            if ((mBytes[i] & 0xFF) == 0) {
                int p = i * 3;
                outBytes[p] = origBytes[p];
                outBytes[p + 1] = origBytes[p + 1];
                outBytes[p + 2] = origBytes[p + 2];
            }
        }
        outputBgr.put(0, 0, outBytes);
    }

    /**
     * Fix 4: Asserts byte-for-byte zero difference for all pixels outside the mask; fails the job on any drift.
     */
    static void assertZeroOutsideMaskDiff(Mat origBgr, Mat outputBgr, Mat mask) {
        int total = origBgr.rows() * origBgr.cols();
        byte[] origBytes = new byte[total * 3];
        byte[] outBytes = new byte[total * 3];
        byte[] mBytes = new byte[total];
        origBgr.get(0, 0, origBytes);
        outputBgr.get(0, 0, outBytes);
        mask.get(0, 0, mBytes);

        long diffPixels = 0;
        int maxDiff = 0;
        for (int i = 0; i < total; i++) {
            if ((mBytes[i] & 0xFF) != 0) continue;
            int p = i * 3;
            for (int c = 0; c < 3; c++) {
                int d = Math.abs((origBytes[p + c] & 0xFF) - (outBytes[p + c] & 0xFF));
                if (d > 0) {
                    diffPixels++;
                    if (d > maxDiff) maxDiff = d;
                    break;
                }
            }
        }
        if (diffPixels > 0) {
            log.error("Outside-mask pixel integrity check failed: diffPixels={}, maxDiff={}", diffPixels, maxDiff);
            throw new IllegalStateException("Outside-mask pixels modified (diffPixels=" + diffPixels + ", maxDiff=" + maxDiff + ")");
        }
    }

    /**
     * Checks whether the filled area collapsed into a flat patch or has much lower variance
     * than the immediate surrounding unmasked texture.
     */
    /**
     * Evaluates post-removal quality across three checks:
     * 1. Flat fill collapse (variance drops sharply inside mask vs surround)
     * 2. Texture mismatch (high-frequency Laplacian energy diverges from surround ring)
     * 3. Visible residual mark (original watermark edge contrast remains inside mask)
     * Logs numerical metrics strictly internally; returns boolean needsReview only to UI.
     */
    private QualityCheckResult evaluateResultQuality(Mat origBgr, Mat filledBgr, Mat baseMask, Mat dilatedMask) {
        Mat outerMask = new Mat();
        Mat ringMask = new Mat();
        Mat origGray = new Mat();
        Mat fillGray = new Mat();
        Mat origGrad = new Mat();
        Mat fillGrad = new Mat();
        Mat gx = new Mat();
        Mat gy = new Mat();
        Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(25, 25));
        try {
            if (Core.countNonZero(dilatedMask) < 16) {
                return new QualityCheckResult(false, false, false, false);
            }
            Imgproc.dilate(dilatedMask, outerMask, k);
            Core.subtract(outerMask, dilatedMask, ringMask);
            if (Core.countNonZero(ringMask) < 16) {
                return new QualityCheckResult(false, false, false, false);
            }

            double ringStd = measureGrayStd(origBgr, ringMask);
            double fillStd = measureGrayStd(filledBgr, dilatedMask);
            double ringLap = measureFillLaplacianStd(origBgr, ringMask);
            double fillLap = measureFillLaplacianStd(filledBgr, dilatedMask);

            boolean flatFill = (ringStd >= 10.0 || ringLap >= 8.0) && (
                    fillStd < 2.8
                            || (ringStd >= 12.0 && fillStd < ringStd * 0.22)
                            || (ringLap >= 12.0 && fillLap < ringLap * 0.16)
            );
            double lapRatio = ringLap > 0.5 ? (fillLap / ringLap) : 1.0;
            boolean textureMismatch = ringLap >= 10.0 && (lapRatio < 0.25 || lapRatio > 3.2);

            // Check visible residual mark along the original mask stroke boundary
            Imgproc.cvtColor(origBgr, origGray, Imgproc.COLOR_BGR2GRAY);
            Imgproc.cvtColor(filledBgr, fillGray, Imgproc.COLOR_BGR2GRAY);

            Imgproc.Sobel(origGray, gx, CvType.CV_32F, 1, 0, 3);
            Imgproc.Sobel(origGray, gy, CvType.CV_32F, 0, 1, 3);
            Core.magnitude(gx, gy, origGrad);

            Imgproc.Sobel(fillGray, gx, CvType.CV_32F, 1, 0, 3);
            Imgproc.Sobel(fillGray, gy, CvType.CV_32F, 0, 1, 3);
            Core.magnitude(gx, gy, fillGrad);

            double origEdgeMean = Core.mean(origGrad, baseMask).val[0];
            double fillEdgeMean = Core.mean(fillGrad, baseMask).val[0];
            double residualRatio = origEdgeMean > 1.0 ? (fillEdgeMean / origEdgeMean) : 0.0;
            boolean visibleMarkResidual = origEdgeMean > 22.0 && residualRatio > 0.58;

            boolean needsReview = flatFill || textureMismatch || visibleMarkResidual;
            log.info("WM quality check: needsReview={} flatFill={} textureMismatch={} visibleResidual={} "
                            + "fillStd={} ringStd={} fillLap={} ringLap={} lapRatio={} origEdge={} fillEdge={} residualRatio={}",
                    needsReview, flatFill, textureMismatch, visibleMarkResidual,
                    String.format(Locale.ROOT, "%.2f", fillStd),
                    String.format(Locale.ROOT, "%.2f", ringStd),
                    String.format(Locale.ROOT, "%.2f", fillLap),
                    String.format(Locale.ROOT, "%.2f", ringLap),
                    String.format(Locale.ROOT, "%.2f", lapRatio),
                    String.format(Locale.ROOT, "%.2f", origEdgeMean),
                    String.format(Locale.ROOT, "%.2f", fillEdgeMean),
                    String.format(Locale.ROOT, "%.2f", residualRatio));
            return new QualityCheckResult(needsReview, flatFill, textureMismatch, visibleMarkResidual);
        } finally {
            outerMask.release();
            ringMask.release();
            origGray.release();
            fillGray.release();
            origGrad.release();
            fillGrad.release();
            gx.release();
            gy.release();
            k.release();
        }
    }

    private boolean hasFlatFillCollapse(Mat origBgr, Mat filledBgr, Mat mask) {
        Mat outerMask = new Mat();
        Mat ringMask = new Mat();
        Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(21, 21));
        try {
            Imgproc.dilate(mask, outerMask, k);
            Core.subtract(outerMask, mask, ringMask);
            if (Core.countNonZero(ringMask) < 16 || Core.countNonZero(mask) < 16) {
                return false;
            }

            double ringStd = measureGrayStd(origBgr, ringMask);
            double ringLap = measureFillLaplacianStd(origBgr, ringMask);
            double fillStd = measureGrayStd(filledBgr, mask);
            double fillLap = measureFillLaplacianStd(filledBgr, mask);

            if (ringStd < 10.0 && ringLap < 8.0) {
                return false; // Smooth sky/gradient surround legitimately fills smoothly
            }
            return fillStd < 2.8
                    || (ringStd >= 12.0 && fillStd < ringStd * 0.22)
                    || (ringLap >= 12.0 && fillLap < ringLap * 0.16);
        } finally {
            outerMask.release();
            ringMask.release();
            k.release();
        }
    }

    private double measureGrayStd(Mat bgr, Mat mask) {
        Mat gray = new Mat();
        MatOfDouble mean = new MatOfDouble();
        MatOfDouble std = new MatOfDouble();
        try {
            Imgproc.cvtColor(bgr, gray, Imgproc.COLOR_BGR2GRAY);
            Core.meanStdDev(gray, mean, std, mask);
            double[] s = std.toArray();
            return s.length > 0 ? s[0] : 0.0;
        } finally {
            gray.release();
            mean.release();
            std.release();
        }
    }

    private double measureFillLaplacianStd(Mat bgr, Mat mask) {
        Mat gray = new Mat();
        Mat lap = new Mat();
        MatOfDouble mean = new MatOfDouble();
        MatOfDouble std = new MatOfDouble();
        try {
            Imgproc.cvtColor(bgr, gray, Imgproc.COLOR_BGR2GRAY);
            Imgproc.Laplacian(gray, lap, CvType.CV_64F);
            Core.meanStdDev(lap, mean, std, mask);
            double[] s = std.toArray();
            return s.length > 0 ? s[0] : 0.0;
        } finally {
            gray.release();
            lap.release();
            mean.release();
            std.release();
        }
    }

    /**
     * Batch semi-transparent watermark layer estimator and alpha-blend inversion.
     */
    private List<Mat> invertSharedSemiTransparentWatermark(List<Mat> images, Mat dilatedMask) {
        int n = images.size();
        int h = images.get(0).rows();
        int w = images.get(0).cols();
        byte[] maskBytes = new byte[w * h];
        dilatedMask.get(0, 0, maskBytes);

        List<byte[]> allBytes = new ArrayList<>(n);
        for (Mat m : images) {
            byte[] buf = new byte[w * h * 3];
            m.get(0, 0, buf);
            allBytes.add(buf);
        }

        Mat medianImg = new Mat(h, w, CvType.CV_8UC3);
        byte[] medianBuf = new byte[w * h * 3];
        int[] samples = new int[n];
        for (int p = 0; p < w * h * 3; p++) {
            for (int k = 0; k < n; k++) {
                samples[k] = allBytes.get(k)[p] & 0xFF;
            }
            Arrays.sort(samples);
            medianBuf[p] = (byte) samples[n / 2];
        }
        medianImg.put(0, 0, medianBuf);

        Mat bgRef = new Mat();
        Imgproc.GaussianBlur(medianImg, bgRef, new Size(21, 21), 6.0);
        byte[] bgRefBuf = new byte[w * h * 3];
        bgRef.get(0, 0, bgRefBuf);
        bgRef.release();
        medianImg.release();

        double unmaskedStdSum = 0;
        int unmaskedCount = 0;
        for (int i = 0; i < w * h; i += 4) {
            if (maskBytes[i] == 0) {
                int p = i * 3;
                double mean = 0;
                for (int k = 0; k < n; k++) mean += (allBytes.get(k)[p] & 0xFF);
                mean /= n;
                double var = 0;
                for (int k = 0; k < n; k++) {
                    double d = (allBytes.get(k)[p] & 0xFF) - mean;
                    var += d * d;
                }
                unmaskedStdSum += Math.sqrt(var / n);
                unmaskedCount++;
            }
        }
        double refBgStd = Math.max(12.0, unmaskedCount > 0 ? unmaskedStdSum / unmaskedCount : 30.0);

        List<Mat> outputs = new ArrayList<>(n);
        for (int k = 0; k < n; k++) {
            byte[] src = allBytes.get(k);
            byte[] out = Arrays.copyOf(src, src.length);

            for (int i = 0; i < w * h; i++) {
                if (maskBytes[i] == 0) continue;
                int p = i * 3;
                for (int c = 0; c < 3; c++) {
                    double mean = 0;
                    for (int j = 0; j < n; j++) mean += (allBytes.get(j)[p + c] & 0xFF);
                    mean /= n;
                    double var = 0;
                    for (int j = 0; j < n; j++) {
                        double d = (allBytes.get(j)[p + c] & 0xFF) - mean;
                        var += d * d;
                    }
                    double localStd = Math.sqrt(var / n);
                    double oneMinusAlpha = Math.max(0.20, Math.min(1.0, localStd / refBgStd));
                    double alphaW = (medianBuf[p + c] & 0xFF) - (bgRefBuf[p + c] & 0xFF) * oneMinusAlpha;

                    double obs = src[p + c] & 0xFF;
                    double est = (obs - alphaW) / oneMinusAlpha;
                    out[p + c] = (byte) Math.max(0, Math.min(255, Math.round(est)));
                }
            }
            Mat outMat = new Mat(h, w, CvType.CV_8UC3);
            outMat.put(0, 0, out);
            outputs.add(outMat);
        }
        return outputs;
    }

    private void estimateCommonBatchMask(List<Mat> images, Mat outMask) {
        int n = images.size();
        int h = images.get(0).rows();
        int w = images.get(0).cols();
        Mat sumGrad = new Mat(h, w, CvType.CV_32FC1, Scalar.all(0));
        Mat gray = new Mat();
        Mat lap = new Mat();
        Mat absLap = new Mat();
        try {
            for (Mat img : images) {
                Imgproc.cvtColor(img, gray, Imgproc.COLOR_BGR2GRAY);
                Imgproc.Laplacian(gray, lap, CvType.CV_32F, 3);
                Core.absdiff(lap, Scalar.all(0), absLap);
                Core.add(sumGrad, absLap, sumGrad);
            }
            Core.divide(sumGrad, Scalar.all(n), sumGrad);
            Imgproc.threshold(sumGrad, outMask, 22.0, 255, Imgproc.THRESH_BINARY);
            outMask.convertTo(outMask, CvType.CV_8UC1);
        } finally {
            sumGrad.release();
            gray.release();
            lap.release();
            absLap.release();
        }
    }

    private boolean isComplexTextureAroundMask(Mat bgr, Mat mask) {
        Mat gray = new Mat();
        Mat lap = new Mat();
        MatOfDouble mean = new MatOfDouble();
        MatOfDouble std = new MatOfDouble();
        try {
            Imgproc.cvtColor(bgr, gray, Imgproc.COLOR_BGR2GRAY);
            Imgproc.Laplacian(gray, lap, CvType.CV_64F);
            Core.meanStdDev(lap, mean, std, mask);
            double[] s = std.toArray();
            return s.length > 0 && s[0] > 32.0;
        } finally {
            gray.release();
            lap.release();
            mean.release();
            std.release();
        }
    }

    private boolean rectsClose(Rect a, Rect b, int gap) {
        return (a.x - gap) < (b.x + b.width) && (a.x + a.width + gap) > b.x
                && (a.y - gap) < (b.y + b.height) && (a.y + a.height + gap) > b.y;
    }

    private String resolveOutputFormat(String requested, String original) {
        if (requested == null || requested.isBlank() || "original".equalsIgnoreCase(requested)) {
            if (original == null) return "png";
            String norm = original.trim().toLowerCase();
            if ("jpeg".equals(norm)) return "jpg";
            if ("jpg".equals(norm) || "png".equals(norm) || "webp".equals(norm)
                    || "gif".equals(norm) || "bmp".equals(norm) || "tiff".equals(norm)) {
                return norm;
            }
            // Vector/read-only container inputs (heic, avif, svg) encode cleanly as lossless PNG
            return "png";
        }
        String clean = requested.trim().toLowerCase();
        if ("jpeg".equals(clean)) return "jpg";
        if ("jpg".equals(clean) || "png".equals(clean) || "webp".equals(clean)) return clean;
        return resolveOutputFormat("original", original);
    }

    private byte[] encodeBinaryMaskPng(Mat maskGray) throws Exception {
        Mat bgr = new Mat();
        try {
            Imgproc.cvtColor(maskGray, bgr, Imgproc.COLOR_GRAY2BGR);
            BufferedImage img = ImageIoHelper.bgrMatToBufferedImage(bgr);
            return ImageIoHelper.encode(img, "png", 1.0f);
        } finally {
            bgr.release();
        }
    }
}
