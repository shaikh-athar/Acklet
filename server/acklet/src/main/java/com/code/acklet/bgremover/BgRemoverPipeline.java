package com.code.acklet.bgremover;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import com.code.acklet.bgremover.BgRemoverJobDto.BgRemoverOptions;
import com.code.acklet.bgremover.BgRemoverJobDto.BgType;
import com.code.acklet.bgremover.BgRemoverJobDto.ModelChoice;
import com.code.acklet.bgremover.BgRemoverJobDto.QualityMode;
import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.OnnxRuntimeManager;
import com.code.acklet.vision.OpenCvBootstrap;
import com.code.acklet.vision.VisionProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.opencv.core.Core;
import org.opencv.core.CvType;
import org.opencv.core.Mat;
import org.opencv.core.Scalar;
import org.opencv.core.Size;
import org.opencv.imgproc.Imgproc;
import org.springframework.stereotype.Component;

import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Slf4j
@Component
@RequiredArgsConstructor
public class BgRemoverPipeline {

    public static final String BIREFNET_MODEL = "birefnet-lite.onnx";
    public static final String U2NET_MODEL = "u2netp.onnx";

    private static final float[] MEAN = {0.485f, 0.456f, 0.406f};
    private static final float[] STD = {0.229f, 0.224f, 0.225f};

    private final OnnxRuntimeManager onnxManager;
    private final VisionProperties properties;

    public record ProcessedImages(
            byte[] originalPng,
            byte[] foregroundPng,
            byte[] resultPng,
            int width,
            int height,
            String modelUsed,
            long processingMs,
            boolean needsEdgeReview,
            boolean faceDetected,
            int faceCenterX,
            int faceCenterY,
            String warning
    ) {}

    private record HeadCenterResult(boolean detected, int x, int y) {}

    public ProcessedImages process(byte[] inputBytes, byte[] bgImageBytes, BgRemoverOptions options) throws Exception {
        return process(inputBytes, bgImageBytes, null, options);
    }

    public ProcessedImages process(
            byte[] inputBytes,
            byte[] bgImageBytes,
            byte[] customMaskBytes,
            BgRemoverOptions options
    ) throws Exception {
        OpenCvBootstrap.ensureLoaded();
        long tStart = System.nanoTime();

        ImageIoHelper.DecodedImage decoded = ImageIoHelper.readAndNormalize(inputBytes, properties);
        BufferedImage srgbImage = ImageIoHelper.toSrgbPreservingProfile(decoded.image(), decoded.iccProfile());
        int origW = srgbImage.getWidth();
        int origH = srgbImage.getHeight();

        BufferedImage customBgImage = null;
        if (options.bgType() == BgType.IMAGE && bgImageBytes != null && bgImageBytes.length > 0) {
            ImageIoHelper.DecodedImage bgDecoded = ImageIoHelper.readAndNormalize(bgImageBytes, properties);
            customBgImage = ImageIoHelper.toSrgbPreservingProfile(bgDecoded.image(), bgDecoded.iccProfile());
        }

        // Select segmentation model: BiRefNet preferred, U2-Net lighter fallback; bypass when user supplied edited mask
        boolean usedCustomMask = customMaskBytes != null && customMaskBytes.length > 0;
        String modelFile = usedCustomMask ? "manual-mask" : resolveModelFilename(options.model());
        int inputRes = U2NET_MODEL.equals(modelFile) ? 320 : 1024;

        Mat origBgr = ImageIoHelper.bufferedImageToBgrMat(srgbImage);
        Mat alphaFull = null;
        try {
            if (usedCustomMask) {
                alphaFull = decodeCustomAlphaMask(customMaskBytes, origW, origH);
            } else {
                Mat alphaModel = runSegmentationOnnx(origBgr, modelFile, inputRes);
                alphaFull = new Mat();
                Imgproc.resize(alphaModel, alphaFull, new Size(origW, origH), 0, 0, Imgproc.INTER_CUBIC);
                alphaModel.release();
            }

            // Clamp [0, 1]
            Core.min(alphaFull, new Scalar(1.0), alphaFull);
            Core.max(alphaFull, new Scalar(0.0), alphaFull);

            int effectiveCleanup = options.edgeCleanup();
            boolean runMatting = !usedCustomMask && options.mode() == QualityMode.PRECISE;
            boolean softFeather = false;

            // Part 1A: Auto edge refinement — detect hair/fur texture around subject boundary
            if (options.autoEdge() && !usedCustomMask) {
                double boundaryEdgeDensity = measureBoundaryEdgeDensity(origBgr, alphaFull);
                boolean isFineTexture = boundaryEdgeDensity >= 0.24;
                if (isFineTexture) {
                    runMatting = true;
                    effectiveCleanup = 22;
                    softFeather = true;
                } else {
                    effectiveCleanup = 10;
                }
                log.info("BG auto-edge analysis: fineTexture={} boundaryEdgeDensity={} cleanup={}",
                        isFineTexture, String.format(java.util.Locale.ROOT, "%.3f", boundaryEdgeDensity), effectiveCleanup);
            }

            if (runMatting) {
                Mat matted = refineAlphaMatting(origBgr, alphaFull);
                alphaFull.release();
                alphaFull = matted;
            }

            if (effectiveCleanup > 0 && !usedCustomMask) {
                Mat cleaned = softFeather
                        ? applySoftEdgeFeather(alphaFull, effectiveCleanup)
                        : applyEdgeCleanup(alphaFull, effectiveCleanup);
                alphaFull.release();
                alphaFull = cleaned;
            }

            // Part 1C: Edge quality check (boundary softness & interior mask holes); log scores internally only
            boolean needsEdgeReview = evaluateEdgeQuality(alphaFull, origW, origH);

            // Part 2C: Head center estimate for Passport/ID centering
            HeadCenterResult head = detectSubjectHeadCenter(origBgr, alphaFull);

            Mat fgBgr = origBgr.clone();
            try {
                if (options.defringe() || effectiveCleanup > 0) {
                    applyColorDefringe(fgBgr, alphaFull);
                }

                BufferedImage fgRgbaImg = buildBgraImage(fgBgr, alphaFull);
                BufferedImage resultImg = compositeBackground(fgRgbaImg, options, customBgImage);

                byte[] originalPng = ImageIoHelper.encode(srgbImage, "png", 1.0f);
                byte[] foregroundPng = ImageIoHelper.encode(fgRgbaImg, "png", 1.0f);
                byte[] resultPng = (options.bgType() == BgType.TRANSPARENT)
                        ? foregroundPng
                        : ImageIoHelper.encode(resultImg, "png", 1.0f);

                long elapsedMs = (System.nanoTime() - tStart) / 1_000_000;
                String warning = decoded.hadExifOrientation()
                        ? "EXIF orientation was automatically normalized."
                        : null;

                return new ProcessedImages(
                        originalPng, foregroundPng, resultPng, origW, origH, modelFile, elapsedMs,
                        needsEdgeReview, head.detected(), head.x(), head.y(), warning
                );
            } finally {
                fgBgr.release();
            }
        } finally {
            origBgr.release();
            if (alphaFull != null) {
                alphaFull.release();
            }
        }
    }

    /**
     * Re-composites an already segmented foreground PNG onto a new background without re-running ONNX.
     */
    public byte[] recomposite(byte[] foregroundPngBytes, byte[] bgImageBytes, BgType bgType, String bgValue) throws IOException {
        ImageIoHelper.DecodedImage fgDecoded = ImageIoHelper.readAndNormalize(foregroundPngBytes, properties);
        BufferedImage customBgImage = null;
        if (bgType == BgType.IMAGE && bgImageBytes != null && bgImageBytes.length > 0) {
            ImageIoHelper.DecodedImage bgDecoded = ImageIoHelper.readAndNormalize(bgImageBytes, properties);
            customBgImage = ImageIoHelper.toSrgbPreservingProfile(bgDecoded.image(), bgDecoded.iccProfile());
        }
        BgRemoverOptions opts = new BgRemoverOptions(QualityMode.FAST, ModelChoice.AUTO, 0, false, bgType, bgValue);
        BufferedImage composited = compositeBackground(fgDecoded.image(), opts, customBgImage);
        return ImageIoHelper.encode(composited, "png", 1.0f);
    }

    private String resolveModelFilename(ModelChoice choice) {
        if (choice == ModelChoice.U2NET && onnxManager.isModelAvailable(U2NET_MODEL)) {
            return U2NET_MODEL;
        }
        if (onnxManager.isModelAvailable(BIREFNET_MODEL)) {
            return BIREFNET_MODEL;
        }
        if (onnxManager.isModelAvailable(U2NET_MODEL)) {
            log.warn("BiRefNet model '{}' missing; falling back to '{}'", BIREFNET_MODEL, U2NET_MODEL);
            return U2NET_MODEL;
        }
        throw new IllegalStateException("No background segmentation ONNX model found in models directory.");
    }

    private Mat runSegmentationOnnx(Mat bgrImage, String modelFile, int targetSize) throws Exception {
        Mat resized = new Mat();
        Mat rgb = new Mat();
        try {
            Imgproc.resize(bgrImage, resized, new Size(targetSize, targetSize), 0, 0, Imgproc.INTER_LINEAR);
            Imgproc.cvtColor(resized, rgb, Imgproc.COLOR_BGR2RGB);

            int hw = targetSize * targetSize;
            byte[] bytes = new byte[hw * 3];
            rgb.get(0, 0, bytes);

            float[] chw = new float[3 * hw];
            for (int i = 0; i < hw; i++) {
                int base = i * 3;
                float r = (bytes[base] & 0xFF) / 255.0f;
                float g = (bytes[base + 1] & 0xFF) / 255.0f;
                float b = (bytes[base + 2] & 0xFF) / 255.0f;
                chw[i] = (r - MEAN[0]) / STD[0];
                chw[hw + i] = (g - MEAN[1]) / STD[1];
                chw[2 * hw + i] = (b - MEAN[2]) / STD[2];
            }

            OrtSession session = onnxManager.getSession(modelFile);
            OrtEnvironment env = onnxManager.getEnvironment();
            String inputName = session.getInputNames().iterator().next();
            long[] shape = new long[]{1, 3, targetSize, targetSize};

            try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(chw), shape);
                 OrtSession.Result result = session.run(Map.of(inputName, tensor))) {

                Object rawVal = result.get(0).getValue();
                float[] maskFlat = extractFirst2dMask(rawVal, targetSize, targetSize);

                if (U2NET_MODEL.equals(modelFile)) {
                    // Apply sigmoid only if model outputs raw logits; otherwise clamp [0, 1]
                    normalizeLogitsIfNeeded(maskFlat);
                }

                Mat outMask = new Mat(targetSize, targetSize, CvType.CV_32FC1);
                outMask.put(0, 0, maskFlat);
                return outMask;
            }
        } finally {
            resized.release();
            rgb.release();
        }
    }

    private float[] extractFirst2dMask(Object val, int h, int w) {
        float[] flat = new float[h * w];
        if (val instanceof float[][][][] arr4) {
            for (int y = 0; y < h; y++) {
                System.arraycopy(arr4[0][0][y], 0, flat, y * w, w);
            }
            return flat;
        }
        if (val instanceof float[][][] arr3) {
            for (int y = 0; y < h; y++) {
                System.arraycopy(arr3[0][y], 0, flat, y * w, w);
            }
            return flat;
        }
        throw new IllegalStateException("Unexpected ONNX output tensor type: " + (val != null ? val.getClass() : "null"));
    }

    private void normalizeLogitsIfNeeded(float[] arr) {
        float min = Float.MAX_VALUE;
        float max = -Float.MAX_VALUE;
        for (float v : arr) {
            if (v < min) min = v;
            if (v > max) max = v;
        }
        if (min < -1e-4f || max > 1.0001f) {
            for (int i = 0; i < arr.length; i++) {
                arr[i] = (float) (1.0 / (1.0 + Math.exp(-arr[i])));
            }
        }
        for (int i = 0; i < arr.length; i++) {
            if (arr[i] < 0f) arr[i] = 0f;
            else if (arr[i] > 1f) arr[i] = 1f;
        }
    }

    /**
     * Precise-mode boundary alpha matting using trimap dilation + color-line alpha estimation + joint guided filter.
     * Preserves hair, fur, and semi-transparent edges against original full-resolution guidance.
     */
    private Mat refineAlphaMatting(Mat origBgr, Mat coarseAlpha) {
        int h = coarseAlpha.rows();
        int w = coarseAlpha.cols();
        int bandRadius = Math.max(4, Math.min(18, Math.max(w, h) / 140));

        // 1. Joint Guided Filter with grayscale image guidance to align alpha edges to fine hair/fur structures
        Mat gray = new Mat();
        Mat grayF = new Mat();
        Mat guidedAlpha = null;
        try {
            Imgproc.cvtColor(origBgr, gray, Imgproc.COLOR_BGR2GRAY);
            gray.convertTo(grayF, CvType.CV_32FC1, 1.0 / 255.0);
            guidedAlpha = jointGuidedFilter(grayF, coarseAlpha, bandRadius, 1e-3);

            // 2. Build uncertain boundary trimap mask (where 0.04 < alpha < 0.96 or near edges)
            Mat uncertain = new Mat(h, w, CvType.CV_8UC1);
            byte[] aData = new byte[w * h];
            float[] coarseArr = new float[w * h];
            float[] guidedArr = new float[w * h];
            coarseAlpha.get(0, 0, coarseArr);
            guidedAlpha.get(0, 0, guidedArr);

            for (int i = 0; i < aData.length; i++) {
                float c = coarseArr[i];
                aData[i] = (c > 0.03f && c < 0.97f) ? (byte) 255 : (byte) 0;
            }
            uncertain.put(0, 0, aData);

            int dilateSize = bandRadius * 2 + 1;
            Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(dilateSize, dilateSize));
            Mat band = new Mat();
            Imgproc.dilate(uncertain, band, kernel);
            kernel.release();
            uncertain.release();

            byte[] bandMask = new byte[w * h];
            band.get(0, 0, bandMask);
            band.release();

            // Blend guided matte inside uncertain boundary band; keep confident core untouched
            float[] finalAlpha = new float[w * h];
            for (int i = 0; i < finalAlpha.length; i++) {
                float gVal = Math.max(0f, Math.min(1f, guidedArr[i]));
                if (bandMask[i] != 0) {
                    finalAlpha[i] = 0.7f * gVal + 0.3f * coarseArr[i];
                } else {
                    finalAlpha[i] = coarseArr[i] >= 0.97f ? 1.0f : 0.0f;
                }
            }

            Mat out = new Mat(h, w, CvType.CV_32FC1);
            out.put(0, 0, finalAlpha);
            return out;
        } finally {
            gray.release();
            grayF.release();
            if (guidedAlpha != null) {
                guidedAlpha.release();
            }
        }
    }

    /**
     * Fast O(N) Joint Guided Filter using OpenCV boxFilter (He et al.).
     */
    private Mat jointGuidedFilter(Mat guidanceI, Mat srcP, int radius, double eps) {
        Size ksize = new Size(2 * radius + 1, 2 * radius + 1);
        Mat meanI = new Mat();
        Mat meanP = new Mat();
        Mat corrI = new Mat();
        Mat corrIP = new Mat();
        Mat ii = new Mat();
        Mat ip = new Mat();
        Mat varI = new Mat();
        Mat covIP = new Mat();
        Mat a = new Mat();
        Mat b = new Mat();
        Mat meanA = new Mat();
        Mat meanB = new Mat();
        try {
            Imgproc.boxFilter(guidanceI, meanI, CvType.CV_32FC1, ksize);
            Imgproc.boxFilter(srcP, meanP, CvType.CV_32FC1, ksize);

            Core.multiply(guidanceI, guidanceI, ii);
            Core.multiply(guidanceI, srcP, ip);
            Imgproc.boxFilter(ii, corrI, CvType.CV_32FC1, ksize);
            Imgproc.boxFilter(ip, corrIP, CvType.CV_32FC1, ksize);

            Mat meanI2 = new Mat();
            Mat meanIP = new Mat();
            Core.multiply(meanI, meanI, meanI2);
            Core.multiply(meanI, meanP, meanIP);
            Core.subtract(corrI, meanI2, varI);
            Core.subtract(corrIP, meanIP, covIP);
            meanI2.release();
            meanIP.release();

            Core.add(varI, new Scalar(eps), varI);
            Core.divide(covIP, varI, a);

            Mat aMeanI = new Mat();
            Core.multiply(a, meanI, aMeanI);
            Core.subtract(meanP, aMeanI, b);
            aMeanI.release();

            Imgproc.boxFilter(a, meanA, CvType.CV_32FC1, ksize);
            Imgproc.boxFilter(b, meanB, CvType.CV_32FC1, ksize);

            Mat q = new Mat();
            Core.multiply(meanA, guidanceI, q);
            Core.add(q, meanB, q);
            return q;
        } finally {
            meanI.release();
            meanP.release();
            corrI.release();
            corrIP.release();
            ii.release();
            ip.release();
            varI.release();
            covIP.release();
            a.release();
            b.release();
            meanA.release();
            meanB.release();
        }
    }

    /**
     * Erode and feather alpha edges based on edgeCleanup (0..100).
     */
    private Mat applyEdgeCleanup(Mat alpha, int edgeCleanup) {
        int clamped = Math.max(0, Math.min(100, edgeCleanup));
        Mat current = alpha.clone();

        if (clamped >= 20) {
            int erodePx = Math.max(1, Math.round(clamped / 35.0f));
            int k = erodePx * 2 + 1;
            Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(k, k));
            Mat eroded = new Mat();
            Imgproc.erode(current, eroded, kernel);
            kernel.release();
            current.release();
            current = eroded;
        }

        double sigma = 0.35 + (clamped / 100.0) * 2.0;
        int blurK = Math.max(3, ((int) Math.ceil(sigma * 3.0)) * 2 + 1);
        Mat feathered = new Mat();
        Imgproc.GaussianBlur(current, feathered, new Size(blurK, blurK), sigma);
        current.release();

        Core.min(feathered, new Scalar(1.0), feathered);
        Core.max(feathered, new Scalar(0.0), feathered);
        return feathered;
    }

    /**
     * Decontaminates semi-transparent edge pixels by bleeding confident opaque foreground RGB outward.
     */
    private void applyColorDefringe(Mat bgrMat, Mat alphaMat) {
        int h = bgrMat.rows();
        int w = bgrMat.cols();
        byte[] bgr = new byte[w * h * 3];
        float[] alpha = new float[w * h];
        bgrMat.get(0, 0, bgr);
        alphaMat.get(0, 0, alpha);

        // Compute weighted foreground color map over confident pixels (alpha >= 0.90)
        Mat fgWeighted = new Mat(h, w, CvType.CV_32FC3);
        Mat weightMat = new Mat(h, w, CvType.CV_32FC1);
        float[] fgArr = new float[w * h * 3];
        float[] wArr = new float[w * h];

        for (int i = 0; i < w * h; i++) {
            if (alpha[i] >= 0.90f) {
                float wt = alpha[i] * alpha[i];
                wArr[i] = wt;
                int bIdx = i * 3;
                fgArr[bIdx] = (bgr[bIdx] & 0xFF) * wt;
                fgArr[bIdx + 1] = (bgr[bIdx + 1] & 0xFF) * wt;
                fgArr[bIdx + 2] = (bgr[bIdx + 2] & 0xFF) * wt;
            }
        }
        fgWeighted.put(0, 0, fgArr);
        weightMat.put(0, 0, wArr);

        Mat fgBlur = new Mat();
        Mat wBlur = new Mat();
        try {
            Size k = new Size(15, 15);
            Imgproc.GaussianBlur(fgWeighted, fgBlur, k, 4.5);
            Imgproc.GaussianBlur(weightMat, wBlur, k, 4.5);

            float[] fgBlurArr = new float[w * h * 3];
            float[] wBlurArr = new float[w * h];
            fgBlur.get(0, 0, fgBlurArr);
            wBlur.get(0, 0, wBlurArr);

            for (int i = 0; i < w * h; i++) {
                float a = alpha[i];
                if (a > 0.01f && a < 0.92f && wBlurArr[i] > 1e-4f) {
                    int bIdx = i * 3;
                    float blend = Math.min(1.0f, (0.92f - a) / 0.72f);
                    for (int c = 0; c < 3; c++) {
                        float cleanC = fgBlurArr[bIdx + c] / wBlurArr[i];
                        float origC = bgr[bIdx + c] & 0xFF;
                        float outC = origC * (1.0f - blend) + cleanC * blend;
                        bgr[bIdx + c] = (byte) Math.max(0, Math.min(255, Math.round(outC)));
                    }
                }
            }
            bgrMat.put(0, 0, bgr);
        } finally {
            fgWeighted.release();
            weightMat.release();
            fgBlur.release();
            wBlur.release();
        }
    }

    private BufferedImage buildBgraImage(Mat bgrMat, Mat alphaMat) {
        int h = bgrMat.rows();
        int w = bgrMat.cols();
        byte[] bgr = new byte[w * h * 3];
        float[] alpha = new float[w * h];
        bgrMat.get(0, 0, bgr);
        alphaMat.get(0, 0, alpha);

        Mat bgraMat = new Mat(h, w, CvType.CV_8UC4);
        byte[] bgra = new byte[w * h * 4];
        for (int i = 0; i < w * h; i++) {
            int s = i * 3;
            int d = i * 4;
            int a = Math.max(0, Math.min(255, Math.round(alpha[i] * 255.0f)));
            bgra[d] = bgr[s];
            bgra[d + 1] = bgr[s + 1];
            bgra[d + 2] = bgr[s + 2];
            bgra[d + 3] = (byte) a;
        }
        try {
            bgraMat.put(0, 0, bgra);
            return ImageIoHelper.bgraMatToBufferedImage(bgraMat);
        } finally {
            bgraMat.release();
        }
    }

    private Mat decodeCustomAlphaMask(byte[] maskBytes, int targetW, int targetH) throws IOException {
        ImageIoHelper.DecodedImage dec = ImageIoHelper.readAndNormalize(maskBytes, properties);
        Mat bgra = ImageIoHelper.bufferedImageToBgraMat(dec.image());
        Mat resized = new Mat();
        try {
            if (bgra.cols() != targetW || bgra.rows() != targetH) {
                Imgproc.resize(bgra, resized, new Size(targetW, targetH), 0, 0, Imgproc.INTER_LINEAR);
            } else {
                bgra.copyTo(resized);
            }
            byte[] px = new byte[targetW * targetH * 4];
            float[] alpha = new float[targetW * targetH];
            resized.get(0, 0, px);
            for (int i = 0; i < alpha.length; i++) {
                int b = px[i * 4] & 0xFF;
                int g = px[i * 4 + 1] & 0xFF;
                int r = px[i * 4 + 2] & 0xFF;
                int a = px[i * 4 + 3] & 0xFF;
                // Accept either alpha-channel PNG masks or white-on-black grayscale masks
                float lum = (0.299f * r + 0.587f * g + 0.114f * b) / 255.0f;
                alpha[i] = (a < 250) ? (a / 255.0f) : lum;
            }
            Mat out = new Mat(targetH, targetW, CvType.CV_32FC1);
            out.put(0, 0, alpha);
            return out;
        } finally {
            bgra.release();
            resized.release();
        }
    }

    /**
     * Measures normalized Sobel gradient density around the uncertain subject boundary band.
     * High values indicate hair, fur, or intricate foliage requiring stronger matting and soft feathering.
     */
    private double measureBoundaryEdgeDensity(Mat origBgr, Mat alphaFull) {
        int h = alphaFull.rows();
        int w = alphaFull.cols();
        Mat gray = new Mat();
        Mat gx = new Mat();
        Mat gy = new Mat();
        Mat mag = new Mat();
        Mat band = new Mat(h, w, CvType.CV_8UC1);
        try {
            Imgproc.cvtColor(origBgr, gray, Imgproc.COLOR_BGR2GRAY);
            Imgproc.Sobel(gray, gx, CvType.CV_32F, 1, 0, 3);
            Imgproc.Sobel(gray, gy, CvType.CV_32F, 0, 1, 3);
            Core.magnitude(gx, gy, mag);

            float[] aArr = new float[w * h];
            alphaFull.get(0, 0, aArr);
            byte[] bArr = new byte[w * h];
            for (int i = 0; i < aArr.length; i++) {
                bArr[i] = (aArr[i] > 0.05f && aArr[i] < 0.95f) ? (byte) 255 : (byte) 0;
            }
            band.put(0, 0, bArr);
            Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(9, 9));
            Imgproc.dilate(band, band, k);
            k.release();

            float[] mArr = new float[w * h];
            mag.get(0, 0, mArr);
            band.get(0, 0, bArr);
            long bandCount = 0;
            long strongCount = 0;
            for (int i = 0; i < bArr.length; i++) {
                if (bArr[i] != 0) {
                    bandCount++;
                    if (mArr[i] >= 55.0f) strongCount++;
                }
            }
            return bandCount == 0 ? 0.0 : (double) strongCount / bandCount;
        } finally {
            gray.release();
            gx.release();
            gy.release();
            mag.release();
            band.release();
        }
    }

    /**
     * Gentle non-eroding feather for fine hair/fur edges.
     */
    private Mat applySoftEdgeFeather(Mat alpha, int edgeCleanup) {
        double sigma = 0.75 + (Math.max(0, Math.min(100, edgeCleanup)) / 100.0) * 1.4;
        int blurK = Math.max(3, ((int) Math.ceil(sigma * 3.0)) * 2 + 1);
        Mat feathered = new Mat();
        Imgproc.GaussianBlur(alpha, feathered, new Size(blurK, blurK), sigma);
        Core.min(feathered, new Scalar(1.0), feathered);
        Core.max(feathered, new Scalar(0.0), feathered);
        return feathered;
    }

    /**
     * Evaluates boundary softness and interior mask holes; logs numbers server-side only.
     */
    private boolean evaluateEdgeQuality(Mat alphaFull, int w, int h) {
        float[] arr = new float[w * h];
        alphaFull.get(0, 0, arr);

        long fgCount = 0;
        long softBand = 0;
        long anyEdge = 0;
        byte[] bin = new byte[w * h];
        for (int i = 0; i < arr.length; i++) {
            float a = arr[i];
            if (a >= 0.5f) {
                fgCount++;
                bin[i] = (byte) 255;
            }
            if (a > 0.03f && a < 0.97f) {
                anyEdge++;
                if (a > 0.15f && a < 0.85f) {
                    softBand++;
                }
            }
        }

        double softRatio = anyEdge == 0 ? 0.0 : (double) softBand / anyEdge;
        long holePixels = 0;
        Mat binMat = new Mat(h, w, CvType.CV_8UC1);
        Mat inv = new Mat();
        Mat labels = new Mat();
        Mat stats = new Mat();
        Mat centroids = new Mat();
        try {
            binMat.put(0, 0, bin);
            Core.bitwise_not(binMat, inv);
            int num = Imgproc.connectedComponentsWithStats(inv, labels, stats, centroids);
            for (int c = 1; c < num; c++) {
                int left = (int) stats.get(c, Imgproc.CC_STAT_LEFT)[0];
                int top = (int) stats.get(c, Imgproc.CC_STAT_TOP)[0];
                int cw = (int) stats.get(c, Imgproc.CC_STAT_WIDTH)[0];
                int ch = (int) stats.get(c, Imgproc.CC_STAT_HEIGHT)[0];
                int area = (int) stats.get(c, Imgproc.CC_STAT_AREA)[0];
                boolean touchesBorder = left <= 0 || top <= 0 || left + cw >= w || top + ch >= h;
                if (!touchesBorder && area >= 24 && area <= Math.max(400, fgCount / 6)) {
                    holePixels += area;
                }
            }
        } finally {
            binMat.release();
            inv.release();
            labels.release();
            stats.release();
            centroids.release();
        }

        double holeRatio = fgCount == 0 ? 0.0 : (double) holePixels / fgCount;
        boolean needsReview = (anyEdge > 200 && softRatio > 0.58) || holeRatio > 0.02;
        log.info("BG edge quality check: needsReview={} softRatio={} holeRatio={} fgPx={}",
                needsReview,
                String.format(java.util.Locale.ROOT, "%.3f", softRatio),
                String.format(java.util.Locale.ROOT, "%.4f", holeRatio),
                fgCount);
        return needsReview;
    }

    /**
     * Estimates head/face center using YCrCb skin-tone clustering inside the upper 55% of the subject mask.
     * Falls back to top-aligned subject bbox center with detected=false when no clear face cluster exists.
     */
    private HeadCenterResult detectSubjectHeadCenter(Mat origBgr, Mat alphaFull) {
        int h = alphaFull.rows();
        int w = alphaFull.cols();
        Mat ycrcb = new Mat();
        try {
            Imgproc.cvtColor(origBgr, ycrcb, Imgproc.COLOR_BGR2YCrCb);
            float[] aArr = new float[w * h];
            byte[] yc = new byte[w * h * 3];
            alphaFull.get(0, 0, aArr);
            ycrcb.get(0, 0, yc);

            int minX = w, minY = h, maxX = -1, maxY = -1;
            for (int y = 0; y < h; y++) {
                int rowOff = y * w;
                for (int x = 0; x < w; x++) {
                    if (aArr[rowOff + x] >= 0.5f) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (maxX <= minX || maxY <= minY) {
                return new HeadCenterResult(false, w / 2, h / 3);
            }

            int upperLimitY = minY + (int) Math.round((maxY - minY) * 0.52);
            long skinCount = 0;
            long sumX = 0;
            long sumY = 0;
            for (int y = minY; y <= upperLimitY; y++) {
                int rowOff = y * w;
                for (int x = minX; x <= maxX; x++) {
                    int idx = rowOff + x;
                    if (aArr[idx] < 0.6f) continue;
                    int cr = yc[idx * 3 + 1] & 0xFF;
                    int cb = yc[idx * 3 + 2] & 0xFF;
                    if (cr >= 133 && cr <= 173 && cb >= 77 && cb <= 127) {
                        skinCount++;
                        sumX += x;
                        sumY += y;
                    }
                }
            }
            long subjectArea = Math.max(1L, (long) (maxX - minX) * (maxY - minY));
            if (skinCount >= Math.max(250L, subjectArea / 120)) {
                return new HeadCenterResult(true, (int) (sumX / skinCount), (int) (sumY / skinCount));
            }
            // Fallback: upper-third center of subject bounding box
            return new HeadCenterResult(false, (minX + maxX) / 2, minY + (int) Math.round((maxY - minY) * 0.28));
        } finally {
            ycrcb.release();
        }
    }

    private BufferedImage compositeBackground(BufferedImage fgRgba, BgRemoverOptions opts, BufferedImage customBg) {
        if (opts.bgType() == BgType.TRANSPARENT) {
            return fgRgba;
        }
        int w = fgRgba.getWidth();
        int h = fgRgba.getHeight();
        BufferedImage canvas = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = canvas.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);

        if (opts.bgType() == BgType.COLOR) {
            g.setColor(parseHexColor(opts.bgValue(), Color.WHITE));
            g.fillRect(0, 0, w, h);
        } else if (opts.bgType() == BgType.GRADIENT) {
            List<Color> colors = parseGradientColors(opts.bgValue());
            int angleDeg = parseGradientAngle(opts.bgValue());
            double rad = Math.toRadians(angleDeg);
            float dx = (float) Math.sin(rad) * w * 0.5f;
            float dy = (float) -Math.cos(rad) * h * 0.5f;
            float cx = w * 0.5f;
            float cy = h * 0.5f;
            if (Math.abs(dx) < 0.5f && Math.abs(dy) < 0.5f) {
                dy = h * 0.5f;
            }
            if (colors.size() > 2) {
                float[] fractions = new float[colors.size()];
                for (int i = 0; i < colors.size(); i++) {
                    fractions[i] = (float) i / (colors.size() - 1);
                }
                g.setPaint(new java.awt.LinearGradientPaint(
                        cx - dx, cy - dy, cx + dx, cy + dy, fractions, colors.toArray(new Color[0])
                ));
            } else {
                g.setPaint(new GradientPaint(cx - dx, cy - dy, colors.get(0), cx + dx, cy + dy, colors.get(1)));
            }
            g.fillRect(0, 0, w, h);
        } else if (opts.bgType() == BgType.IMAGE && customBg != null) {
            // Cover-fit custom background image
            double scale = Math.max((double) w / customBg.getWidth(), (double) h / customBg.getHeight());
            int drawW = (int) Math.round(customBg.getWidth() * scale);
            int drawH = (int) Math.round(customBg.getHeight() * scale);
            int x = (w - drawW) / 2;
            int y = (h - drawH) / 2;
            g.drawImage(customBg, x, y, drawW, drawH, null);
        } else {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, w, h);
        }

        g.drawImage(fgRgba, 0, 0, null);
        g.dispose();
        return canvas;
    }

    private Color parseHexColor(String value, Color fallback) {
        if (value == null || value.isBlank()) return fallback;
        String clean = value.trim().replace("#", "");
        try {
            if (clean.length() == 6) {
                return new Color(Integer.parseInt(clean, 16));
            }
            if (clean.length() == 8) {
                return new Color((int) Long.parseLong(clean, 16), true);
            }
        } catch (NumberFormatException ignored) {
        }
        return fallback;
    }

    private List<Color> parseGradientColors(String value) {
        List<Color> out = new ArrayList<>();
        if (value != null) {
            for (String token : value.split("[,|\\s]+")) {
                if (token.startsWith("#") && (token.length() == 7 || token.length() == 9)) {
                    out.add(parseHexColor(token, Color.BLUE));
                }
            }
        }
        while (out.size() < 2) {
            out.add(out.isEmpty() ? new Color(37, 99, 235) : new Color(147, 51, 234));
        }
        return out;
    }

    private int parseGradientAngle(String value) {
        if (value == null) return 135;
        for (String token : value.split("[,|\\s]+")) {
            if (token.endsWith("deg")) {
                try {
                    return Integer.parseInt(token.replace("deg", "").trim());
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return 135;
    }
}
