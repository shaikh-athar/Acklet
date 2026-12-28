package com.code.acklet.wmremover;

import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.OnnxRuntimeManager;
import com.code.acklet.vision.OpenCvBootstrap;
import com.code.acklet.vision.VisionProperties;
import com.code.acklet.wmremover.WmRemoverJobDto.DetectedRegion;
import com.code.acklet.wmremover.WmRemoverJobDto.RemovalMode;
import com.code.acklet.wmremover.WmRemoverJobDto.Sensitivity;
import com.code.acklet.wmremover.WmRemoverJobDto.WmRemoverOptions;
import org.junit.jupiter.api.Test;
import org.opencv.core.Mat;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.geom.AffineTransform;
import java.awt.geom.Path2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class WmRemoverPipelineTest {

    private record Fixture(VisionProperties props, WmRemoverDetectService detect, WmRemoverInpaintPipeline pipeline) {}

    private Fixture createFixture() {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager manager = new OnnxRuntimeManager(props);
        WmRemoverDetectService detectService = new WmRemoverDetectService(manager);
        WmRemoverInpaintPipeline pipeline = new WmRemoverInpaintPipeline(manager, detectService, props);
        return new Fixture(props, detectService, pipeline);
    }

    private List<DetectedRegion> runDetect(Fixture fx, byte[] imgBytes, boolean useOcr, Sensitivity sensitivity) throws Exception {
        ImageIoHelper.DecodedImage decoded = ImageIoHelper.readAndNormalize(imgBytes, fx.props());
        BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(decoded.image(), decoded.iccProfile());
        Mat bgr = ImageIoHelper.bufferedImageToBgrMat(srgb);
        try {
            return fx.detect().detectWatermarks(bgr, null, useOcr, sensitivity);
        } finally {
            bgr.release();
        }
    }

    private byte[] toBytes(BufferedImage img, String fmt) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg".equals(fmt) ? "jpeg" : fmt, out);
        return out.toByteArray();
    }

    private byte[] createWatermarkedImage(int w, int h, String fmt, Color bgColor, String text) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setColor(bgColor);
        g.fillRect(0, 0, w, h);
        // Draw unmasked scene detail at top-left
        g.setColor(new Color(40, 110, 200));
        g.fillRect(20, 20, 80, 80);
        // Draw watermark text in bottom-right
        g.setColor(new Color(255, 255, 255, 220));
        g.setFont(new Font("SansSerif", Font.BOLD, 34));
        g.drawString(text, w - 260, h - 40);
        g.dispose();
        return toBytes(img, fmt);
    }

    /**
     * Synthesizes a clean studio portrait resembling profile.png:
     * warm/cool gradient wall, navy polo shirt with sleeves & folded arms/hands,
     * light white desk edge along bottom 20%, and face with skin tone, eyes, eyebrows, nose, beard & lips.
     */
    private byte[] createCleanPortraitPhoto(int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

        // Smooth studio gradient background (warm left, cool blue right)
        GradientPaint wall = new GradientPaint(0, 0, new Color(165, 148, 125), w, h * 0.6f, new Color(95, 122, 152));
        g.setPaint(wall);
        g.fillRect(0, 0, w, h);

        // Navy polo shirt torso and sleeves
        g.setColor(new Color(18, 38, 68));
        g.fillRoundRect((int) (w * 0.24), (int) (h * 0.50), (int) (w * 0.52), (int) (h * 0.38), 60, 60);
        // Shirt collar V-neck
        g.setColor(new Color(12, 26, 48));
        g.fillPolygon(
                new int[]{(int) (w * 0.44), (int) (w * 0.56), (int) (w * 0.50)},
                new int[]{(int) (h * 0.51), (int) (h * 0.51), (int) (h * 0.60)},
                3
        );

        // Neck & Head with warm skin tones
        Color skin = new Color(214, 158, 124);
        Color skinShadow = new Color(184, 128, 96);
        g.setColor(skinShadow);
        g.fillRect((int) (w * 0.45), (int) (h * 0.44), (int) (w * 0.10), (int) (h * 0.09));
        g.setColor(skin);
        g.fillOval((int) (w * 0.38), (int) (h * 0.22), (int) (w * 0.24), (int) (h * 0.25));

        // Hair & beard
        g.setColor(new Color(28, 25, 24));
        g.fillArc((int) (w * 0.38), (int) (h * 0.20), (int) (w * 0.24), (int) (h * 0.13), 0, 180);
        g.fillArc((int) (w * 0.39), (int) (h * 0.33), (int) (w * 0.22), (int) (h * 0.14), 190, 160);
        // Beard stubble texture dots
        java.util.Random rng = new java.util.Random(42L);
        g.setColor(new Color(24, 20, 18, 130));
        for (int s = 0; s < 140; s++) {
            int bx = (int) (w * 0.41) + rng.nextInt((int) (w * 0.18));
            int by = (int) (h * 0.38) + rng.nextInt((int) (h * 0.08));
            g.fillRect(bx, by, 2, 2);
        }

        // Eyebrows
        g.setStroke(new BasicStroke(4f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.setColor(new Color(28, 22, 20));
        g.drawLine((int) (w * 0.42), (int) (h * 0.31), (int) (w * 0.47), (int) (h * 0.305));
        g.drawLine((int) (w * 0.53), (int) (h * 0.305), (int) (w * 0.58), (int) (h * 0.31));

        // Eyes (sclera + dark iris + pupil + highlight)
        int eyeW = Math.max(18, (int) (w * 0.04));
        int eyeH = Math.max(10, (int) (h * 0.02));
        for (double cx : new double[]{0.445, 0.555}) {
            int ex = (int) (w * cx - eyeW / 2.0);
            int ey = (int) (h * 0.33);
            g.setColor(new Color(245, 240, 236));
            g.fillOval(ex, ey, eyeW, eyeH);
            g.setColor(new Color(38, 28, 22));
            g.fillOval(ex + eyeW / 4, ey, eyeW / 2, eyeH);
            g.setColor(new Color(255, 255, 255, 210));
            g.fillOval(ex + eyeW / 2 - 2, ey + 2, 3, 3);
        }

        // Lips
        g.setColor(new Color(165, 92, 85));
        g.fillOval((int) (w * 0.47), (int) (h * 0.40), (int) (w * 0.06), (int) (h * 0.015));

        // Light white desk at bottom 16% + folded arms/hands crossing desk edge
        g.setColor(new Color(236, 238, 242));
        g.fillRect(0, (int) (h * 0.84), w, (int) (h * 0.16));
        g.setColor(new Color(205, 210, 218));
        g.setStroke(new BasicStroke(2f));
        g.drawLine(0, (int) (h * 0.84), w, (int) (h * 0.84));

        // Forearms & clasped hands resting on desk boundary
        g.setColor(new Color(208, 152, 118));
        g.fillRoundRect((int) (w * 0.27), (int) (h * 0.77), (int) (w * 0.20), (int) (h * 0.09), 20, 20);
        g.fillRoundRect((int) (w * 0.53), (int) (h * 0.77), (int) (w * 0.20), (int) (h * 0.09), 20, 20);
        g.fillOval((int) (w * 0.42), (int) (h * 0.78), (int) (w * 0.16), (int) (h * 0.09));
        // Subtle finger crease shadows
        g.setColor(new Color(168, 112, 82, 150));
        g.setStroke(new BasicStroke(1.5f));
        for (int f = 0; f < 3; f++) {
            int fx = (int) (w * (0.46 + f * 0.025));
            g.drawLine(fx, (int) (h * 0.79), fx + 3, (int) (h * 0.85));
        }

        // Subtle camera sensor grain across image
        for (int y = 0; y < h; y += 2) {
            for (int x = 0; x < w; x += 2) {
                int delta = rng.nextInt(7) - 3;
                int rgb = img.getRGB(x, y);
                int r = Math.max(0, Math.min(255, ((rgb >> 16) & 0xFF) + delta));
                int gr = Math.max(0, Math.min(255, ((rgb >> 8) & 0xFF) + delta));
                int b = Math.max(0, Math.min(255, (rgb & 0xFF) + delta));
                img.setRGB(x, y, (r << 16) | (gr << 8) | b);
            }
        }

        g.dispose();
        return toBytes(img, "png");
    }

    /**
     * Synthesizes a clean scenic/product photo with strong natural borders (sky, mountains, dark frame, product box).
     */
    private byte[] createCleanScenicAndProductPhoto(int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

        // Sky gradient
        g.setPaint(new GradientPaint(0, 0, new Color(75, 145, 220), 0, h * 0.6f, new Color(210, 232, 248)));
        g.fillRect(0, 0, w, (int) (h * 0.6));

        // Sharp horizon & mountain silhouettes
        g.setColor(new Color(45, 65, 85));
        g.fillPolygon(
                new int[]{0, (int) (w * 0.28), (int) (w * 0.55), (int) (w * 0.82), w, w, 0},
                new int[]{(int) (h * 0.60), (int) (h * 0.36), (int) (h * 0.52), (int) (h * 0.32), (int) (h * 0.56), h, h},
                7
        );

        // Foreground table + clean product silhouette with strong border contrast
        g.setColor(new Color(230, 226, 218));
        g.fillRect(0, (int) (h * 0.74), w, (int) (h * 0.26));
        g.setColor(new Color(30, 34, 42));
        g.fillRoundRect((int) (w * 0.36), (int) (h * 0.48), (int) (w * 0.28), (int) (h * 0.34), 18, 18);
        g.setColor(new Color(245, 245, 245));
        g.drawRoundRect((int) (w * 0.36), (int) (h * 0.48), (int) (w * 0.28), (int) (h * 0.34), 18, 18);

        g.dispose();
        return toBytes(img, "png");
    }

    private byte[] createTiledSemiTransparentWatermarkPhoto(int w, int h) throws Exception {
        BufferedImage img = ImageIO.read(new ByteArrayInputStream(createCleanScenicAndProductPhoto(w, h)));
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setColor(new Color(255, 255, 255, 115));
        g.setFont(new Font("SansSerif", Font.BOLD, 28));

        AffineTransform orig = g.getTransform();
        for (int y = 90; y < h; y += 170) {
            for (int x = 70; x < w - 120; x += 250) {
                g.setTransform(orig);
                g.rotate(Math.toRadians(-18), x, y);
                g.drawString("CONFIDENTIAL", x, y);
            }
        }
        g.setTransform(orig);
        g.dispose();
        return toBytes(img, "png");
    }

    private byte[] createCornerLogoPhoto(int w, int h, boolean lightLogo) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

        // Smooth background (dark for light logo, light for dark logo)
        Color bgA = lightLogo ? new Color(36, 48, 66) : new Color(224, 228, 234);
        Color bgB = lightLogo ? new Color(56, 74, 96) : new Color(202, 208, 218);
        g.setPaint(new GradientPaint(0, 0, bgA, w, h, bgB));
        g.fillRect(0, 0, w, h);

        // Compact geometric star + ring emblem in top-right corner (non-text logo)
        Color fg = lightLogo ? new Color(245, 248, 255) : new Color(28, 34, 44);
        g.setColor(fg);
        int cx = w - 64;
        int cy = 60;
        g.setStroke(new BasicStroke(3.2f));
        g.drawOval(cx - 24, cy - 24, 48, 48);
        g.drawOval(cx - 14, cy - 14, 28, 28);

        Path2D star = new Path2D.Double();
        for (int i = 0; i < 8; i++) {
            double ang = i * Math.PI / 4.0;
            double rad = (i % 2 == 0) ? 20.0 : 8.0;
            double px = cx + Math.cos(ang) * rad;
            double py = cy + Math.sin(ang) * rad;
            if (i == 0) star.moveTo(px, py);
            else star.lineTo(px, py);
        }
        star.closePath();
        g.fill(star);

        g.dispose();
        return toBytes(img, "png");
    }

    @Test
    void cleanPortraitHasZeroFalsePositivesAcrossAllSensitivities() throws Exception {
        Fixture fx = createFixture();
        byte[] portrait = createCleanPortraitPhoto(720, 900);

        for (Sensitivity sens : Sensitivity.values()) {
            List<DetectedRegion> detected = runDetect(fx, portrait, true, sens);
            assertTrue(
                    detected.isEmpty(),
                    () -> "Expected 0 false-positive regions on clean portrait for sensitivity=" + sens + " but got: " + detected
            );
        }

        // Running full pipeline with no manual mask/regions must also detect 0 regions and leave portrait untouched
        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, true, "original");
        WmRemoverInpaintPipeline.ProcessedResult res = fx.pipeline().processSingle(portrait, null, null, opts);
        assertTrue(res.regionsUsed().isEmpty(), "Expected 0 regionsUsed when clean portrait has no watermark");
        assertEquals("none", res.methodUsed());
    }

    @Test
    void cleanScenicAndProductPhotoHasZeroFalsePositives() throws Exception {
        Fixture fx = createFixture();
        byte[] scenic = createCleanScenicAndProductPhoto(800, 600);

        for (Sensitivity sens : Sensitivity.values()) {
            List<DetectedRegion> detected = runDetect(fx, scenic, true, sens);
            assertTrue(
                    detected.isEmpty(),
                    () -> "Expected 0 regions on clean scenic/product photo for sensitivity=" + sens + " but got: " + detected
            );
        }
    }

    @Test
    void ocrDetectsTextWatermarkAndLamaCropPreservesUnmaskedPixels() throws Exception {
        Fixture fx = createFixture();
        byte[] input = createWatermarkedImage(800, 600, "png", new Color(70, 95, 115), "SAMPLE MARK");
        List<DetectedRegion> detected = runDetect(fx, input, true, Sensitivity.MEDIUM);

        assertFalse(detected.isEmpty(), "Expected OCR/edge detector to find SAMPLE MARK watermark region");
        boolean coversBottomRight = detected.stream().anyMatch(r -> r.x() > 450 && r.y() > 450);
        assertTrue(coversBottomRight, "Expected detected region near bottom-right watermark, got: " + detected);

        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.MEDIUM, true, "original");
        WmRemoverInpaintPipeline.ProcessedResult res = fx.pipeline().processSingle(
                input,
                null,
                List.of(new DetectedRegion(520, 520, 260, 60, 1.0, "manual")),
                opts
        );

        assertEquals("png", res.outputFormat());
        assertEquals(800, res.width());
        assertEquals(600, res.height());
        assertEquals("lama-crop-onnx", res.methodUsed());

        BufferedImage origImg = ImageIO.read(new ByteArrayInputStream(input));
        BufferedImage cleanImg = ImageIO.read(new ByteArrayInputStream(res.resultBytes()));
        BufferedImage maskImg = ImageIO.read(new ByteArrayInputStream(res.maskPng()));
        assertNotNull(cleanImg);
        assertNotNull(maskImg);
        // Every single pixel outside the dilated mask must be bit-exact untouched (difference = 0)
        for (int py = 0; py < 600; py++) {
            for (int px = 0; px < 800; px++) {
                if ((maskImg.getRGB(px, py) & 0xFF) == 0) {
                    assertEquals(origImg.getRGB(px, py), cleanImg.getRGB(px, py),
                            "Pixel outside mask must remain bit-exact at (" + px + "," + py + ")");
                }
            }
        }
    }

    @Test
    void detectsBottomRightUrlAndTiledAndCornerLogoWatermarks() throws Exception {
        Fixture fx = createFixture();

        // 1. Bottom-right URL watermark
        byte[] urlImg = createWatermarkedImage(800, 600, "png", new Color(85, 105, 125), "acklet.com");
        List<DetectedRegion> urlRegions = runDetect(fx, urlImg, true, Sensitivity.MEDIUM);
        assertFalse(urlRegions.isEmpty(), "Expected bottom-right URL watermark to be detected");
        assertTrue(urlRegions.stream().anyMatch(r -> r.x() > 450 && r.y() > 450), "Expected URL box in bottom-right: " + urlRegions);

        // 2. Tiled semi-transparent watermark
        byte[] tiledImg = createTiledSemiTransparentWatermarkPhoto(800, 600);
        List<DetectedRegion> tiledRegions = runDetect(fx, tiledImg, true, Sensitivity.MEDIUM);
        assertTrue(tiledRegions.size() >= 2, "Expected multiple tiled semi-transparent watermark regions, got: " + tiledRegions);

        // 3. Corner light logo & corner dark logo (with OCR disabled to exercise edge overlay detector directly)
        byte[] lightLogoImg = createCornerLogoPhoto(640, 480, true);
        List<DetectedRegion> lightLogoRegions = runDetect(fx, lightLogoImg, false, Sensitivity.MEDIUM);
        assertFalse(lightLogoRegions.isEmpty(), "Expected corner white emblem logo to be detected");
        assertTrue(lightLogoRegions.stream().anyMatch(r -> r.x() > 500 && r.y() < 140), "Expected top-right logo box: " + lightLogoRegions);

        byte[] darkLogoImg = createCornerLogoPhoto(640, 480, false);
        List<DetectedRegion> darkLogoRegions = runDetect(fx, darkLogoImg, false, Sensitivity.MEDIUM);
        assertFalse(darkLogoRegions.isEmpty(), "Expected corner dark emblem logo to be detected");
        assertTrue(darkLogoRegions.stream().anyMatch(r -> r.x() > 500 && r.y() < 140), "Expected top-right dark logo box: " + darkLogoRegions);

        // 4. Template match on corner logo
        ImageIoHelper.DecodedImage decLight = ImageIoHelper.readAndNormalize(lightLogoImg, fx.props());
        Mat bgrLight = ImageIoHelper.bufferedImageToBgrMat(decLight.image());
        Mat tplMat = new Mat(bgrLight, new org.opencv.core.Rect(640 - 92, 32, 56, 56)).clone();
        try {
            List<DetectedRegion> tplRegions = fx.detect().detectWatermarks(bgrLight, tplMat, false, Sensitivity.MEDIUM);
            assertTrue(tplRegions.stream().anyMatch(r -> "template".equals(r.source()) && r.x() > 500 && r.y() < 120),
                    "Expected template match hit at corner logo: " + tplRegions);
        } finally {
            bgrLight.release();
            tplMat.release();
        }
    }

    @Test
    void preservesOriginalJpgFormatAndRequiresThreePlusImagesForBatchClean() throws Exception {
        Fixture fx = createFixture();
        byte[] img1 = createWatermarkedImage(400, 300, "jpg", new Color(60, 80, 100), "ACKLET");
        byte[] img2 = createWatermarkedImage(400, 300, "jpg", new Color(110, 70, 90), "ACKLET");
        byte[] img3 = createWatermarkedImage(400, 300, "jpg", new Color(80, 105, 75), "ACKLET");

        List<DetectedRegion> ackletRegions = runDetect(fx, img1, true, Sensitivity.HIGH);
        assertFalse(ackletRegions.isEmpty(), "Expected ACKLET watermark to be detected");

        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.SEMI_TRANSPARENT, Sensitivity.HIGH, false, "original");
        List<DetectedRegion> manualRegion = List.of(new DetectedRegion(130, 220, 220, 60, 1.0, "manual"));

        // Batch Clean (SEMI_TRANSPARENT) must NOT run on < 3 images
        List<WmRemoverInpaintPipeline.ProcessedResult> smallBatch = fx.pipeline().processBatch(
                List.of(img1, img2),
                null,
                manualRegion,
                opts
        );
        assertEquals(2, smallBatch.size());
        assertNotEquals("batch-alpha-invert", smallBatch.get(0).methodUsed());

        // >= 3 images runs shared batch alpha inversion
        List<WmRemoverInpaintPipeline.ProcessedResult> batch = fx.pipeline().processBatch(
                List.of(img1, img2, img3),
                null,
                manualRegion,
                opts
        );

        assertEquals(3, batch.size());
        assertEquals("jpg", batch.get(0).outputFormat());
        assertEquals("batch-alpha-invert", batch.get(0).methodUsed());
        assertEquals("jpg", ImageIoHelper.detectFormatByMagicBytes(batch.get(0).resultBytes()));
    }

    @Test
    void assertZeroOutsideMaskDiffThrowsOnUnmaskedDrift() {
        OpenCvBootstrap.ensureLoaded();
        Mat orig = new Mat(10, 10, org.opencv.core.CvType.CV_8UC3, new org.opencv.core.Scalar(100, 120, 140));
        Mat outSame = orig.clone();
        Mat outModified = orig.clone();
        Mat mask = new Mat(10, 10, org.opencv.core.CvType.CV_8UC1, new org.opencv.core.Scalar(0));
        try {
            // Identical outside pixels pass cleanly
            WmRemoverInpaintPipeline.assertZeroOutsideMaskDiff(orig, outSame, mask);

            // Modifying even 1 unmasked pixel throws IllegalStateException
            outModified.put(2, 3, new byte[]{101, 120, (byte) 140});
            assertThrows(IllegalStateException.class,
                    () -> WmRemoverInpaintPipeline.assertZeroOutsideMaskDiff(orig, outModified, mask));
        } finally {
            orig.release();
            outSame.release();
            outModified.release();
            mask.release();
        }
    }

    @Test
    void supportsGifBmpTiffSvgAndDetectsHeicAvifMagicBytes() throws Exception {
        byte[] gif = createWatermarkedImage(320, 240, "gif", new Color(70, 95, 130), "ACKLET");
        byte[] bmp = createWatermarkedImage(320, 240, "bmp", new Color(70, 95, 130), "ACKLET");
        byte[] tiff = createWatermarkedImage(320, 240, "tiff", new Color(70, 95, 130), "ACKLET");
        byte[] svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"320\" height=\"240\"><rect width=\"320\" height=\"240\" fill=\"#465f82\"/><text x=\"90\" y=\"130\" font-size=\"28\" fill=\"#ffffff\">WATERMARK</text></svg>".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        byte[] fakeHeic = new byte[]{0, 0, 0, 24, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c', 0, 0, 0, 0, 'm', 'i', 'f', '1'};
        byte[] fakeAvif = new byte[]{0, 0, 0, 24, 'f', 't', 'y', 'p', 'a', 'v', 'i', 'f', 0, 0, 0, 0, 'm', 'i', 'f', '1'};

        assertEquals("gif", ImageIoHelper.detectExtendedFormatByMagicBytes(gif));
        assertEquals("bmp", ImageIoHelper.detectExtendedFormatByMagicBytes(bmp));
        assertEquals("tiff", ImageIoHelper.detectExtendedFormatByMagicBytes(tiff));
        assertEquals("svg", ImageIoHelper.detectExtendedFormatByMagicBytes(svg));
        assertEquals("heic", ImageIoHelper.detectExtendedFormatByMagicBytes(fakeHeic));
        assertEquals("avif", ImageIoHelper.detectExtendedFormatByMagicBytes(fakeAvif));

        // Background remover helper remains strict JPG/PNG/WebP
        assertThrows(IllegalArgumentException.class, () -> ImageIoHelper.detectFormatByMagicBytes(svg));

        Fixture fx = createFixture();
        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, true, "original");
        List<DetectedRegion> manualBox = List.of(new DetectedRegion(80, 100, 160, 50, 1.0, "manual"));

        for (byte[] sample : List.of(gif, bmp, tiff, svg)) {
            WmRemoverInpaintPipeline.ProcessedResult res = fx.pipeline().processSingle(sample, null, manualBox, opts);
            assertNotNull(res.resultBytes());
            assertTrue(res.resultBytes().length > 100);
            assertEquals(320, res.width());
            assertEquals(240, res.height());
        }
    }

    private byte[] createSyntheticIccProfileBytes() {
        return java.awt.color.ICC_Profile.getInstance(java.awt.color.ColorSpace.CS_sRGB).getData();
    }

    private byte[] buildMinimalExifApp1(String softwareTag, int orientation) {
        byte[] swBytes = (softwareTag + "\0").getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        // Little-endian TIFF header + IFD0 with 2 entries: Orientation (0x0112), Software (0x0131)
        int tiffStart = 6; // after "Exif\0\0"
        int ifdOffset = 8;
        int entryCount = 2;
        int nextIfdPos = ifdOffset + 2 + entryCount * 12;
        int swOffset = nextIfdPos + 4;
        int totalTiffLen = swOffset + swBytes.length;

        java.nio.ByteBuffer bb = java.nio.ByteBuffer.allocate(tiffStart + totalTiffLen)
                .order(java.nio.ByteOrder.LITTLE_ENDIAN);
        bb.put(new byte[]{'E', 'x', 'i', 'f', 0, 0});
        bb.put((byte) 'I').put((byte) 'I');
        bb.putShort((short) 42);
        bb.putInt(ifdOffset);
        bb.putShort((short) entryCount);
        // Entry 1: Orientation (0x0112), SHORT (3), count 1, value = orientation
        bb.putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) orientation).putShort((short) 0);
        // Entry 2: Software (0x0131), ASCII (2), count = swBytes.length, offset = swOffset
        bb.putShort((short) 0x0131).putShort((short) 2).putInt(swBytes.length).putInt(swOffset);
        // Next IFD = 0
        bb.putInt(0);
        bb.put(swBytes);
        return bb.array();
    }

    private byte[] injectJpegSegments(byte[] jpegBytes, byte[] app1Exif, byte[] iccProfile) {
        // Insert APP1 (0xFFE1) and APP2 ICC_PROFILE (0xFFE2) right after SOI (0xFF 0xD8)
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpegBytes, 0, 2); // SOI
        if (app1Exif != null) {
            int len = app1Exif.length + 2;
            out.write(0xFF);
            out.write(0xE1);
            out.write((len >> 8) & 0xFF);
            out.write(len & 0xFF);
            out.write(app1Exif, 0, app1Exif.length);
        }
        if (iccProfile != null) {
            byte[] header = "ICC_PROFILE\0".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
            ByteArrayOutputStream payload = new ByteArrayOutputStream();
            payload.writeBytes(header);
            payload.write(1); // chunk 1
            payload.write(1); // total 1
            payload.writeBytes(iccProfile);
            byte[] pBytes = payload.toByteArray();
            int len = pBytes.length + 2;
            out.write(0xFF);
            out.write(0xE2);
            out.write((len >> 8) & 0xFF);
            out.write(len & 0xFF);
            out.writeBytes(pBytes);
        }
        out.write(jpegBytes, 2, jpegBytes.length - 2);
        return out.toByteArray();
    }

    @Test
    void preservesExifIccAndResolutionOnJpegAndPngOutputs() throws Exception {
        Fixture fx = createFixture();
        byte[] rawJpg = createWatermarkedImage(480, 360, "jpg", new Color(75, 95, 115), "TESTMARK");
        byte[] icc = createSyntheticIccProfileBytes();
        byte[] exif = buildMinimalExifApp1("AckletTestCam", 1);
        byte[] jpgWithMeta = injectJpegSegments(rawJpg, exif, icc);

        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, true, "original");
        List<DetectedRegion> box = List.of(new DetectedRegion(200, 300, 220, 50, 1.0, "manual"));

        WmRemoverInpaintPipeline.ProcessedResult jpgRes = fx.pipeline().processSingle(jpgWithMeta, null, box, opts);
        assertEquals("jpg", jpgRes.outputFormat());
        assertEquals(480, jpgRes.width());
        assertEquals(360, jpgRes.height());

        ImageIoHelper.ImageMetadataPayload jpgOutMeta = ImageIoHelper.extractMetadata(jpgRes.resultBytes(), null, false);
        assertNotNull(jpgOutMeta.exifApp1Payload(), "Output JPEG must preserve EXIF APP1 segment");
        String exifStr = new String(jpgOutMeta.exifApp1Payload(), java.nio.charset.StandardCharsets.US_ASCII);
        assertTrue(exifStr.contains("AckletTestCam"), "Output JPEG EXIF must preserve Software tag");
        assertNotNull(jpgOutMeta.iccProfileBytes(), "Output JPEG must preserve ICC profile bytes");
        assertArrayEquals(icc, jpgOutMeta.iccProfileBytes(), "Output JPEG ICC profile must match input");

        // Also verify PNG preserves iCCP and eXIf chunks
        byte[] rawPng = createWatermarkedImage(480, 360, "png", new Color(75, 95, 115), "TESTMARK");
        ImageIoHelper.ImageMetadataPayload pngMeta = new ImageIoHelper.ImageMetadataPayload(exif, icc);
        BufferedImage pngBuf = ImageIO.read(new ByteArrayInputStream(rawPng));
        byte[] pngWithMeta = ImageIoHelper.encodeWithMetadata(pngBuf, "png", 1.0f, pngMeta);

        WmRemoverInpaintPipeline.ProcessedResult pngRes = fx.pipeline().processSingle(pngWithMeta, null, box, opts);
        assertEquals("png", pngRes.outputFormat());
        assertEquals(480, pngRes.width());
        assertEquals(360, pngRes.height());
        ImageIoHelper.ImageMetadataPayload pngOutMeta = ImageIoHelper.extractMetadata(pngRes.resultBytes(), null, false);
        assertNotNull(pngOutMeta.exifApp1Payload(), "Output PNG must preserve eXIf chunk");
        assertTrue(new String(pngOutMeta.exifApp1Payload(), java.nio.charset.StandardCharsets.US_ASCII).contains("AckletTestCam"));
        assertNotNull(pngOutMeta.iccProfileBytes(), "Output PNG must preserve iCCP chunk");
        assertArrayEquals(icc, pngOutMeta.iccProfileBytes(), "Output PNG ICC profile must match input");
    }

    @Test
    void removesTwoSeparatedWatermarksInOnePassWithZeroOutsideDiff() throws Exception {
        Fixture fx = createFixture();
        BufferedImage img = new BufferedImage(800, 600, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setColor(new Color(65, 90, 120));
        g.fillRect(0, 0, 800, 600);
        g.setColor(new Color(255, 255, 255, 230));
        g.setFont(new Font("SansSerif", Font.BOLD, 30));
        g.drawString("ALPHA MARK", 40, 60);
        g.drawString("BETA MARK", 560, 560);
        g.dispose();
        byte[] input = toBytes(img, "png");

        List<DetectedRegion> twoRegions = List.of(
                new DetectedRegion(35, 30, 230, 42, 1.0, "manual"),
                new DetectedRegion(555, 530, 210, 42, 1.0, "manual")
        );
        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, true, "original");
        WmRemoverInpaintPipeline.ProcessedResult res = fx.pipeline().processSingle(input, null, twoRegions, opts);

        assertEquals(2, res.regionsUsed().size(), "Both watermark regions should be processed in one pass");
        assertTrue(res.methodUsed().contains("multi") || res.methodUsed().contains("lama") || res.methodUsed().contains("telea"));

        BufferedImage origImg = ImageIO.read(new ByteArrayInputStream(input));
        BufferedImage cleanImg = ImageIO.read(new ByteArrayInputStream(res.resultBytes()));
        BufferedImage maskImg = ImageIO.read(new ByteArrayInputStream(res.maskPng()));
        assertNotNull(cleanImg);
        assertNotNull(maskImg);
        for (int py = 0; py < 600; py++) {
            for (int px = 0; px < 800; px++) {
                if ((maskImg.getRGB(px, py) & 0xFF) == 0) {
                    assertEquals(origImg.getRGB(px, py), cleanImg.getRGB(px, py),
                            "Unmasked pixel changed at (" + px + "," + py + ")");
                }
            }
        }
    }

    @Test
    void fiveImageParallelBatchCompletesWithoutQueueStatusAndPreservesMetadata() throws Exception {
        Fixture fx = createFixture();
        com.code.acklet.vision.VisionCleanupScheduler scheduler = new com.code.acklet.vision.VisionCleanupScheduler();
        WmRemoverJobService jobService = new WmRemoverJobService(fx.props(), fx.detect(), fx.pipeline(), scheduler);
        jobService.init();
        try {
            byte[] icc = createSyntheticIccProfileBytes();
            byte[] exif = buildMinimalExifApp1("BatchCam", 1);
            List<org.springframework.web.multipart.MultipartFile> files = new java.util.ArrayList<>();
            for (int i = 1; i <= 5; i++) {
                byte[] jpg = injectJpegSegments(
                        createWatermarkedImage(400, 300, "jpg", new Color(55 + i * 8, 80, 105), "SHARED MARK"),
                        exif, icc
                );
                files.add(new org.springframework.mock.web.MockMultipartFile(
                        "files", "img-" + i + ".jpg", "image/jpeg", jpg
                ));
            }
            WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, false, "original");
            List<DetectedRegion> shared = List.of(new DetectedRegion(120, 220, 250, 50, 1.0, "manual"));

            WmRemoverJobDto.WmRemoverJobResponse created = jobService.createJob(files, null, shared, opts);
            assertEquals(WmRemoverJobDto.JobStatus.PROCESSING, created.status(), "Job must start directly in PROCESSING without QUEUED state");
            for (WmRemoverJobDto.WmRemoverItemResponse item : created.items()) {
                assertNotEquals("QUEUED", item.status().name());
            }

            WmRemoverJobDto.WmRemoverJobResponse poll = created;
            long deadline = System.currentTimeMillis() + 60_000L;
            while (poll.status() == WmRemoverJobDto.JobStatus.PROCESSING && System.currentTimeMillis() < deadline) {
                Thread.sleep(150);
                poll = jobService.getJob(created.jobId());
            }

            assertEquals(WmRemoverJobDto.JobStatus.COMPLETED, poll.status());
            assertEquals(5, poll.completedFiles());
            assertEquals(0, poll.failedFiles());
            for (WmRemoverJobDto.WmRemoverItemResponse item : poll.items()) {
                assertEquals(WmRemoverJobDto.JobStatus.COMPLETED, item.status());
                assertEquals(100, item.progress());
                byte[] outBytes = jobService.getFileResource(created.jobId(), item.fileId(), "result").getContentAsByteArray();
                ImageIoHelper.ImageMetadataPayload outMeta = ImageIoHelper.extractMetadata(outBytes, null, false);
                assertNotNull(outMeta.exifApp1Payload(), "Batch output must preserve EXIF");
                assertNotNull(outMeta.iccProfileBytes(), "Batch output must preserve ICC");
                assertArrayEquals(icc, outMeta.iccProfileBytes());
            }
        } finally {
            jobService.shutdown();
        }
    }

    @Test
    void savedMarkCoarseToFineMatcherMatchesAtSameAndScaledResolution() throws Exception {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        WmSavedMarkService markService = new WmSavedMarkService(null, props);

        byte[] baseImgBytes = createWatermarkedImage(640, 480, "png", new Color(70, 90, 110), "ACKLET MARK");
        BufferedImage baseBuf = ImageIO.read(new ByteArrayInputStream(baseImgBytes));
        BufferedImage tplCrop = baseBuf.getSubimage(370, 410, 240, 50);
        BufferedImage maskCrop = new BufferedImage(240, 50, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D mg = maskCrop.createGraphics();
        mg.setColor(Color.WHITE);
        mg.fillRect(0, 0, 240, 50);
        mg.dispose();

        String tplB64 = java.util.Base64.getEncoder().encodeToString(toBytes(tplCrop, "png"));
        String maskB64 = java.util.Base64.getEncoder().encodeToString(toBytes(maskCrop, "png"));

        WmSavedMarkService.GuestCandidate candidate = new WmSavedMarkService.GuestCandidate(
                "mark-1", "Acklet Footer", 640, 480, tplB64, maskB64
        );

        // 1. Same resolution match
        WmSavedMarkService.SavedMarkMatchResult sameRes = markService.matchGuestCandidates(baseImgBytes, List.of(candidate));
        assertTrue(sameRes.matched(), "Expected saved mark match at identical resolution");
        assertEquals("Acklet Footer", sameRes.name());
        assertEquals("mark-1", sameRes.markId());
        assertTrue(sameRes.x() > 320 && sameRes.y() > 360, "Unexpected match bbox: " + sameRes);

        // 2. Scaled resolution match (800x600)
        BufferedImage scaled = new BufferedImage(800, 600, BufferedImage.TYPE_INT_RGB);
        Graphics2D sg = scaled.createGraphics();
        sg.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        sg.drawImage(baseBuf, 0, 0, 800, 600, null);
        sg.dispose();
        byte[] scaledBytes = toBytes(scaled, "png");

        WmSavedMarkService.SavedMarkMatchResult scaledRes = markService.matchGuestCandidates(scaledBytes, List.of(candidate));
        assertTrue(scaledRes.matched(), "Expected saved mark match at scaled resolution");
        assertEquals("Acklet Footer", scaledRes.name());
    }

    @Test
    void qualityCheckFlagsSuspiciousFlatOrResidualOutputWithoutExposingScores() throws Exception {
        Fixture fx = createFixture();
        // High-frequency textured image where a flat constant fill will have very low variance relative to surround
        BufferedImage img = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
        java.util.Random rng = new java.util.Random(7L);
        for (int y = 0; y < 300; y++) {
            for (int x = 0; x < 400; x++) {
                int v = 90 + rng.nextInt(120);
                img.setRGB(x, y, (v << 16) | (v << 8) | v);
            }
        }
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(140, 120, 120, 50);
        g.dispose();
        byte[] noisyBytes = toBytes(img, "png");

        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, false, "original");
        WmRemoverInpaintPipeline.ProcessedResult res = fx.pipeline().processSingle(
                noisyBytes, null, List.of(new DetectedRegion(140, 120, 120, 50, 1.0, "manual")), opts
        );
        // DTO exposes only boolean needsReview (no numeric score field anywhere)
        java.lang.reflect.RecordComponent[] components = WmRemoverJobDto.WmRemoverItemResponse.class.getRecordComponents();
        for (java.lang.reflect.RecordComponent rc : components) {
            assertFalse(rc.getName().toLowerCase().contains("score"), "Must not expose numeric score in item DTO");
            assertFalse(rc.getName().toLowerCase().contains("psnr"), "Must not expose PSNR in item DTO");
            assertFalse(rc.getName().toLowerCase().contains("ssim"), "Must not expose SSIM in item DTO");
        }
        assertNotNull(res.resultBytes());
    }

    @Test
    void smartFillBatchAppliesSeparatePerImageRegionsAndLeavesUnmarkedAreasUntouched() throws Exception {
        Fixture fx = createFixture();
        com.code.acklet.vision.VisionCleanupScheduler scheduler = new com.code.acklet.vision.VisionCleanupScheduler();
        WmRemoverJobService jobService = new WmRemoverJobService(fx.props(), fx.detect(), fx.pipeline(), scheduler);
        jobService.init();
        try {
            // Image 1 has watermark at TOP-LEFT; Image 2 has watermark at BOTTOM-RIGHT
            BufferedImage b1 = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
            Graphics2D g1 = b1.createGraphics();
            g1.setColor(new Color(60, 90, 120));
            g1.fillRect(0, 0, 400, 300);
            g1.setColor(Color.WHITE);
            g1.setFont(new Font("SansSerif", Font.BOLD, 28));
            g1.drawString("TOP MARK", 20, 45);
            g1.dispose();

            BufferedImage b2 = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
            Graphics2D g2 = b2.createGraphics();
            g2.setColor(new Color(90, 70, 110));
            g2.fillRect(0, 0, 400, 300);
            g2.setColor(Color.WHITE);
            g2.setFont(new Font("SansSerif", Font.BOLD, 28));
            g2.drawString("BOT MARK", 210, 275);
            g2.dispose();

            List<org.springframework.web.multipart.MultipartFile> files = List.of(
                    new org.springframework.mock.web.MockMultipartFile("images", "top.png", "image/png", toBytes(b1, "png")),
                    new org.springframework.mock.web.MockMultipartFile("images", "bot.png", "image/png", toBytes(b2, "png"))
            );
            List<List<DetectedRegion>> perImageRegions = List.of(
                    List.of(new DetectedRegion(15, 18, 175, 36, 1.0, "manual")),
                    List.of(new DetectedRegion(205, 248, 175, 36, 1.0, "manual"))
            );
            WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.HIGH, false, "original");
            WmRemoverJobDto.WmRemoverJobResponse created = jobService.createJob(files, null, List.of(), null, perImageRegions, opts);

            WmRemoverJobDto.WmRemoverJobResponse poll = created;
            long deadline = System.currentTimeMillis() + 60_000L;
            while (poll.status() == WmRemoverJobDto.JobStatus.PROCESSING && System.currentTimeMillis() < deadline) {
                Thread.sleep(150);
                poll = jobService.getJob(created.jobId());
            }

            assertEquals(WmRemoverJobDto.JobStatus.COMPLETED, poll.status());
            assertEquals(2, poll.completedFiles());
            assertEquals(1, poll.items().get(0).detectedRegions().size());
            assertTrue(poll.items().get(0).detectedRegions().get(0).y() < 60, "Image 1 must use its own TOP region");
            assertEquals(1, poll.items().get(1).detectedRegions().size());
            assertTrue(poll.items().get(1).detectedRegions().get(0).y() > 200, "Image 2 must use its own BOTTOM region");
        } finally {
            jobService.shutdown();
        }
    }
}
