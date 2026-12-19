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
import com.code.acklet.wmremover.WmRemoverJobDto.WmRemoverOptions;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.opencv.core.*;
import org.opencv.imgproc.Imgproc;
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
            String warning
    ) {}

    public ProcessedResult processSingle(
            byte[] inputBytes,
            byte[] userMaskBytes,
            List<DetectedRegion> userRegions,
            WmRemoverOptions options
    ) throws Exception {
        OpenCvBootstrap.ensureLoaded();
        long t0 = System.nanoTime();

        ImageIoHelper.DecodedImage decoded = ImageIoHelper.readAndNormalize(inputBytes, properties);
        BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(decoded.image(), decoded.iccProfile());
        int w = srgb.getWidth();
        int h = srgb.getHeight();

        Mat origBgr = ImageIoHelper.bufferedImageToBgrMat(srgb);
        Mat mask = new Mat(h, w, CvType.CV_8UC1, Scalar.all(0));
        Mat dilatedMask = new Mat();
        Mat outputBgr = origBgr.clone();

        try {
            List<DetectedRegion> regions = buildMask(origBgr, mask, userMaskBytes, userRegions, options);

            boolean hasMaskedPixels = Core.countNonZero(mask) > 0;
            String warning = null;
            String methodUsed = "none";

            if (hasMaskedPixels) {
                // Step 2: Dilate mask by a few pixels
                int dilatePx = Math.max(5, Math.min(11, Math.max(w, h) / 280));
                Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(dilatePx * 2 + 1, dilatePx * 2 + 1));
                Imgproc.dilate(mask, dilatedMask, k);
                k.release();

                if (isComplexTextureAroundMask(origBgr, dilatedMask)) {
                    warning = "Watermark covers complex texture — check zoomed side-by-side comparison before downloading.";
                }

                if (options.mode() == RemovalMode.SEMI_TRANSPARENT) {
                    applySingleImageBlendInversion(origBgr, outputBgr, dilatedMask);
                    methodUsed = "semi-transparent-invert+lama";
                    // Refine any residual high-contrast text/stroke via crop LaMa if needed
                    inpaintCropsWithLama(outputBgr, dilatedMask);
                } else {
                    inpaintCropsWithLama(outputBgr, dilatedMask);
                    methodUsed = "lama-crop-onnx";
                }
            } else {
                dilatedMask = mask.clone();
                warning = "No watermark mask detected or drawn. Use Brush or Rectangle tool to mark the watermark and re-run.";
            }

            BufferedImage outImg = ImageIoHelper.bgrMatToBufferedImage(outputBgr);
            String targetFmt = resolveOutputFormat(options.outputFormat(), decoded.format());
            float quality = "jpg".equals(targetFmt) ? 0.94f : ("webp".equals(targetFmt) ? 0.92f : 1.0f);

            byte[] resultBytes = ImageIoHelper.encode(outImg, targetFmt, quality);
            byte[] originalPng = ImageIoHelper.encode(srgb, "png", 1.0f);
            byte[] maskPng = encodeBinaryMaskPng(dilatedMask);
            long elapsedMs = (System.nanoTime() - t0) / 1_000_000;

            return new ProcessedResult(
                    originalPng, maskPng, resultBytes, targetFmt,
                    w, h, regions, elapsedMs, methodUsed, warning
            );
        } finally {
            origBgr.release();
            mask.release();
            dilatedMask.release();
            outputBgr.release();
        }
    }

    /**
     * Batch semi-transparent watermark removal: estimates shared watermark layer across images
     * of matching dimensions and inverts the alpha blend, preserving underlying photo detail.
     */
    public List<ProcessedResult> processBatch(
            List<byte[]> inputs,
            byte[] sharedMaskBytes,
            List<DetectedRegion> sharedRegions,
            WmRemoverOptions options
    ) throws Exception {
        if (options.mode() != RemovalMode.SEMI_TRANSPARENT || inputs.size() < 2) {
            List<ProcessedResult> results = new ArrayList<>(inputs.size());
            for (byte[] bytes : inputs) {
                results.add(processSingle(bytes, sharedMaskBytes, sharedRegions, options));
            }
            return results;
        }

        OpenCvBootstrap.ensureLoaded();
        List<ImageIoHelper.DecodedImage> decodedList = new ArrayList<>(inputs.size());
        for (byte[] bytes : inputs) {
            decodedList.add(ImageIoHelper.readAndNormalize(bytes, properties));
        }

        int refW = decodedList.get(0).width();
        int refH = decodedList.get(0).height();
        boolean sameDimensions = decodedList.stream().allMatch(d -> d.width() == refW && d.height() == refH);
        if (!sameDimensions) {
            // Different dimensions cannot share pixel-aligned static watermark; process individually
            List<ProcessedResult> results = new ArrayList<>(inputs.size());
            for (byte[] bytes : inputs) {
                results.add(processSingle(bytes, sharedMaskBytes, sharedRegions, options));
            }
            return results;
        }

        long t0 = System.nanoTime();
        List<Mat> bgrMats = new ArrayList<>(decodedList.size());
        Mat mask = new Mat(refH, refW, CvType.CV_8UC1, Scalar.all(0));
        Mat dilatedMask = new Mat();

        try {
            for (ImageIoHelper.DecodedImage dec : decodedList) {
                BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(dec.image(), dec.iccProfile());
                bgrMats.add(ImageIoHelper.bufferedImageToBgrMat(srgb));
            }

            List<DetectedRegion> regions = buildMask(bgrMats.get(0), mask, sharedMaskBytes, sharedRegions, options);
            if (Core.countNonZero(mask) == 0) {
                // Estimate common static watermark across batch if no explicit mask provided
                estimateCommonBatchMask(bgrMats, mask);
            }

            int dilatePx = 5;
            Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(dilatePx * 2 + 1, dilatePx * 2 + 1));
            Imgproc.dilate(mask, dilatedMask, k);
            k.release();

            // Estimate shared watermark residual & invert blend across all batch images
            List<Mat> cleanedMats = invertSharedSemiTransparentWatermark(bgrMats, dilatedMask);

            List<ProcessedResult> out = new ArrayList<>(inputs.size());
            byte[] maskPng = encodeBinaryMaskPng(dilatedMask);
            long perItemMs = Math.max(1L, ((System.nanoTime() - t0) / 1_000_000) / inputs.size());

            for (int i = 0; i < decodedList.size(); i++) {
                ImageIoHelper.DecodedImage dec = decodedList.get(i);
                BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(dec.image(), dec.iccProfile());
                BufferedImage cleanedImg = ImageIoHelper.bgrMatToBufferedImage(cleanedMats.get(i));
                cleanedMats.get(i).release();

                String targetFmt = resolveOutputFormat(options.outputFormat(), dec.format());
                float quality = "jpg".equals(targetFmt) ? 0.94f : ("webp".equals(targetFmt) ? 0.92f : 1.0f);
                byte[] resBytes = ImageIoHelper.encode(cleanedImg, targetFmt, quality);
                byte[] origPng = ImageIoHelper.encode(srgb, "png", 1.0f);

                out.add(new ProcessedResult(
                        origPng, maskPng, resBytes, targetFmt,
                        refW, refH, regions, perItemMs, "batch-alpha-invert", null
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
                    // White/bright painted pixels or high-alpha overlay pixels count as masked
                    boolean isMarked = (a > 20 && (r > 128 || g > 128 || b > 128)) || (r > 200 && g > 200 && b > 200);
                    bin[i] = isMarked ? (byte) 255 : (byte) 0;
                }
                maskOut.put(0, 0, bin);
            } finally {
                mMat.release();
                resizedMask.release();
            }
        }

        if (userRegions != null && !userRegions.isEmpty()) {
            for (DetectedRegion reg : userRegions) {
                int rx = Math.max(0, Math.min(w - 1, reg.x()));
                int ry = Math.max(0, Math.min(h - 1, reg.y()));
                int rw = Math.max(1, Math.min(w - rx, reg.width()));
                int rh = Math.max(1, Math.min(h - ry, reg.height()));
                Imgproc.rectangle(maskOut, new Rect(rx, ry, rw, rh), new Scalar(255), -1);
                used.add(new DetectedRegion(rx, ry, rw, rh, 1.0, reg.source() != null ? reg.source() : "manual"));
            }
        }

        if (Core.countNonZero(maskOut) == 0) {
            List<DetectedRegion> detected = detectService.detectWatermarks(
                    origBgr, null, options.useOcr(), options.sensitivity()
            );
            for (DetectedRegion reg : detected) {
                Imgproc.rectangle(maskOut, new Rect(reg.x(), reg.y(), reg.width(), reg.height()), new Scalar(255), -1);
                used.add(reg);
            }
        }
        return used;
    }

    /**
     * Pipeline steps 3-7: Crop padded regions around mask components, run LaMa ONNX at 512x512 on crops ONLY,
     * resize crop back to original crop size, and paste with feathered edges. Never resizes full image!
     */
    private void inpaintCropsWithLama(Mat imageBgr, Mat dilatedMask) throws Exception {
        int imgW = imageBgr.cols();
        int imgH = imageBgr.rows();

        List<Rect> cropRects = computeMergedCropRects(dilatedMask, imgW, imgH);
        if (cropRects.isEmpty()) return;

        OrtSession session = onnxManager.getSession(LAMA_MODEL);
        OrtEnvironment env = onnxManager.getEnvironment();

        for (Rect crop : cropRects) {
            // If crop is very large (> 960px), process overlapping sub-tiles so crop detail stays sharp
            List<Rect> subCrops = splitOversizedCrop(crop, 768, 96, imgW, imgH);
            for (Rect sc : subCrops) {
                Mat imgCrop = new Mat(imageBgr, sc);
                Mat maskCrop = new Mat(dilatedMask, sc);
                if (Core.countNonZero(maskCrop) == 0) continue;

                Mat inpaintedCrop = runLamaOnCrop(imgCrop, maskCrop, session, env);
                try {
                    featherPasteCrop(imageBgr, sc, inpaintedCrop, maskCrop);
                } finally {
                    inpaintedCrop.release();
                }
            }
        }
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

        // Merge boxes within 48px of each other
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

        // Expand each merged box with generous context padding (never resize full image!)
        List<Rect> padded = new ArrayList<>(boxes.size());
        for (Rect b : boxes) {
            int pad = Math.max(48, Math.round(Math.max(b.width, b.height) * 0.40f));
            int x1 = Math.max(0, b.x - pad);
            int y1 = Math.max(0, b.y - pad);
            int x2 = Math.min(imgW, b.x + b.width + pad);
            int y2 = Math.min(imgH, b.y + b.height + pad);
            // Make roughly square context up to 512+ if image allows for natural LaMa receptive field
            int cw = x2 - x1;
            int ch = y2 - y1;
            int targetSide = Math.max(Math.min(Math.max(imgW, imgH), 512), Math.max(cw, ch));
            if (cw < targetSide) {
                int extra = (targetSide - cw) / 2;
                x1 = Math.max(0, x1 - extra);
                x2 = Math.min(imgW, x1 + targetSide);
                x1 = Math.max(0, x2 - targetSide);
            }
            if (ch < targetSide) {
                int extra = (targetSide - ch) / 2;
                y1 = Math.max(0, y1 - extra);
                y2 = Math.min(imgH, y1 + targetSide);
                y1 = Math.max(0, y2 - targetSide);
            }
            padded.add(new Rect(x1, y1, x2 - x1, y2 - y1));
        }
        return padded;
    }

    private List<Rect> splitOversizedCrop(Rect crop, int tileSize, int overlap, int imgW, int imgH) {
        if (crop.width <= tileSize + 128 && crop.height <= tileSize + 128) {
            return List.of(crop);
        }
        List<Rect> tiles = new ArrayList<>();
        int step = tileSize - overlap;
        for (int y = crop.y; y < crop.y + crop.height; y += step) {
            int th = Math.min(tileSize, crop.y + crop.height - y);
            int ty = (th < tileSize && y > crop.y) ? Math.max(crop.y, crop.y + crop.height - tileSize) : y;
            th = Math.min(tileSize, imgH - ty);
            for (int x = crop.x; x < crop.x + crop.width; x += step) {
                int tw = Math.min(tileSize, crop.x + crop.width - x);
                int tx = (tw < tileSize && x > crop.x) ? Math.max(crop.x, crop.x + crop.width - tileSize) : x;
                tw = Math.min(tileSize, imgW - tx);
                tiles.add(new Rect(tx, ty, tw, th));
                if (tx + tw >= crop.x + crop.width) break;
            }
            if (ty + th >= crop.y + crop.height) break;
        }
        return tiles;
    }

    private Mat runLamaOnCrop(Mat cropBgr, Mat cropMask, OrtSession session, OrtEnvironment env) throws Exception {
        int origCw = cropBgr.cols();
        int origCh = cropBgr.rows();

        Mat resizedImg = new Mat();
        Mat resizedRgb = new Mat();
        Mat resizedMask = new Mat();
        try {
            Imgproc.resize(cropBgr, resizedImg, new Size(LAMA_RES, LAMA_RES), 0, 0, Imgproc.INTER_AREA);
            Imgproc.cvtColor(resizedImg, resizedRgb, Imgproc.COLOR_BGR2RGB);
            Imgproc.resize(cropMask, resizedMask, new Size(LAMA_RES, LAMA_RES), 0, 0, Imgproc.INTER_NEAREST);

            int hw = LAMA_RES * LAMA_RES;
            byte[] rgbBytes = new byte[hw * 3];
            byte[] maskBytes = new byte[hw];
            resizedRgb.get(0, 0, rgbBytes);
            resizedMask.get(0, 0, maskBytes);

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
                Mat outOrigSize = new Mat();
                Imgproc.resize(out512, outOrigSize, new Size(origCw, origCh), 0, 0, Imgproc.INTER_CUBIC);
                out512.release();
                return outOrigSize;
            }
        } finally {
            resizedImg.release();
            resizedRgb.release();
            resizedMask.release();
        }
    }

    /**
     * Step 6: Paste crop result back with feathered edges so no seam shows and unmasked pixels remain bit-exact.
     */
    private void featherPasteCrop(Mat targetFull, Rect cropRect, Mat inpaintedCrop, Mat maskCrop) {
        int cw = cropRect.width;
        int ch = cropRect.height;

        // Slightly expand mask only for soft feather boundary, keeping core 1.0
        Mat maskF = new Mat();
        Mat soft = new Mat();
        try {
            maskCrop.convertTo(maskF, CvType.CV_32FC1, 1.0 / 255.0);
            Imgproc.GaussianBlur(maskF, soft, new Size(9, 9), 2.2);
            // Boost core so inner masked region uses 100% inpainted output while boundary transitions smoothly
            float[] softArr = new float[cw * ch];
            byte[] hardArr = new byte[cw * ch];
            soft.get(0, 0, softArr);
            maskCrop.get(0, 0, hardArr);
            for (int i = 0; i < softArr.length; i++) {
                if ((hardArr[i] & 0xFF) > 127) {
                    softArr[i] = Math.max(0.85f, Math.min(1.0f, softArr[i] * 1.35f));
                }
            }

            Mat targetSub = new Mat(targetFull, cropRect);
            byte[] dstBytes = new byte[cw * ch * 3];
            byte[] srcBytes = new byte[cw * ch * 3];
            targetSub.get(0, 0, dstBytes);
            inpaintedCrop.get(0, 0, srcBytes);

            for (int i = 0; i < softArr.length; i++) {
                float a = softArr[i];
                if (a <= 0.005f) continue; // Keep unmasked pixel bit-exact
                int p = i * 3;
                for (int c = 0; c < 3; c++) {
                    float orig = dstBytes[p + c] & 0xFF;
                    float inp = srcBytes[p + c] & 0xFF;
                    dstBytes[p + c] = (byte) Math.max(0, Math.min(255, Math.round(orig * (1.0f - a) + inp * a)));
                }
            }
            targetSub.put(0, 0, dstBytes);
        } finally {
            maskF.release();
            soft.release();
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

        // Compute per-pixel median and high-pass watermark residual across images inside mask
        List<byte[]> allBytes = new ArrayList<>(n);
        for (Mat m : images) {
            byte[] buf = new byte[w * h * 3];
            m.get(0, 0, buf);
            allBytes.add(buf);
        }

        // Estimate background-free local watermark offset via temporal median minus local ring median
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

        // Smooth background estimate outside/across edges to isolate additive watermark delta
        Mat bgRef = new Mat();
        Imgproc.GaussianBlur(medianImg, bgRef, new Size(21, 21), 6.0);
        byte[] bgRefBuf = new byte[w * h * 3];
        bgRef.get(0, 0, bgRefBuf);
        bgRef.release();
        medianImg.release();

        // Compute per-pixel cross-image std-dev to estimate (1 - alpha):
        // Under I_k = (1 - alpha)*B_k + alpha*W, Std(I_k) = (1 - alpha)*Std(B_k)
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

    /**
     * Single-image semi-transparent watermark blend inversion prior to LaMa refinement.
     */
    private void applySingleImageBlendInversion(Mat origBgr, Mat outBgr, Mat dilatedMask) {
        Mat smooth = new Mat();
        Imgproc.GaussianBlur(origBgr, smooth, new Size(25, 25), 8.0);
        int w = origBgr.cols();
        int h = origBgr.rows();
        byte[] orig = new byte[w * h * 3];
        byte[] bg = new byte[w * h * 3];
        byte[] mask = new byte[w * h];
        origBgr.get(0, 0, orig);
        smooth.get(0, 0, bg);
        dilatedMask.get(0, 0, mask);
        smooth.release();

        for (int i = 0; i < w * h; i++) {
            if (mask[i] == 0) continue;
            int p = i * 3;
            for (int c = 0; c < 3; c++) {
                int o = orig[p + c] & 0xFF;
                int b = bg[p + c] & 0xFF;
                // Attenuate strong high-frequency watermark delta gently before crop LaMa pass
                int delta = o - b;
                int softened = o - Math.round(delta * 0.45f);
                orig[p + c] = (byte) Math.max(0, Math.min(255, softened));
            }
        }
        outBgr.put(0, 0, orig);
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
            return original;
        }
        String clean = requested.trim().toLowerCase();
        if ("jpeg".equals(clean)) return "jpg";
        if ("jpg".equals(clean) || "png".equals(clean) || "webp".equals(clean)) return clean;
        return original;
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
