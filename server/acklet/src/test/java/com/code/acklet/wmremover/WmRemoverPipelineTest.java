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
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class WmRemoverPipelineTest {

    private WmRemoverInpaintPipeline createPipeline() {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager manager = new OnnxRuntimeManager(props);
        WmRemoverDetectService detectService = new WmRemoverDetectService(manager);
        return new WmRemoverInpaintPipeline(manager, detectService, props);
    }

    private byte[] createWatermarkedImage(int w, int h, String fmt, Color bgColor, String text) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(bgColor);
        g.fillRect(0, 0, w, h);
        // Draw unmasked scene detail at top-left
        g.setColor(new Color(40, 110, 200));
        g.fillRect(20, 20, 80, 80);
        // Draw watermark text in bottom-right
        g.setColor(new Color(255, 255, 255, 220));
        g.setFont(new Font("SansSerif", Font.BOLD, 34));
        g.drawString(text, w - 240, h - 40);
        g.dispose();

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg".equals(fmt) ? "jpeg" : fmt, out);
        return out.toByteArray();
    }

    @Test
    void ocrDetectsTextWatermarkAndLamaCropPreservesUnmaskedPixels() throws Exception {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager manager = new OnnxRuntimeManager(props);
        WmRemoverDetectService detectService = new WmRemoverDetectService(manager);
        WmRemoverInpaintPipeline pipeline = new WmRemoverInpaintPipeline(manager, detectService, props);

        byte[] input = createWatermarkedImage(800, 600, "png", new Color(70, 95, 115), "SAMPLE MARK");
        ImageIoHelper.DecodedImage decoded = ImageIoHelper.readAndNormalize(input, props);
        Mat bgr = ImageIoHelper.bufferedImageToBgrMat(decoded.image());
        List<DetectedRegion> detected = detectService.detectWatermarks(bgr, null, true, Sensitivity.MEDIUM);
        bgr.release();

        assertFalse(detected.isEmpty(), "Expected OCR/edge detector to find watermark region");

        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.MEDIUM, true, "original");
        WmRemoverInpaintPipeline.ProcessedResult res = pipeline.processSingle(
                input,
                null,
                List.of(new DetectedRegion(540, 520, 240, 60, 1.0, "manual")),
                opts
        );

        assertEquals("png", res.outputFormat());
        assertEquals(800, res.width());
        assertEquals(600, res.height());
        assertEquals("lama-crop-onnx", res.methodUsed());

        BufferedImage origImg = ImageIO.read(new ByteArrayInputStream(input));
        BufferedImage cleanImg = ImageIO.read(new ByteArrayInputStream(res.resultBytes()));
        assertNotNull(cleanImg);
        // Top-left unmasked pixel must be bit-exact untouched
        assertEquals(origImg.getRGB(50, 50), cleanImg.getRGB(50, 50), "Unmasked pixel must remain bit-exact");
    }

    @Test
    void preservesOriginalJpgFormatAndSupportsBatchSemiTransparentInversion() throws Exception {
        WmRemoverInpaintPipeline pipeline = createPipeline();
        byte[] img1 = createWatermarkedImage(400, 300, "jpg", new Color(60, 80, 100), "ACKLET");
        byte[] img2 = createWatermarkedImage(400, 300, "jpg", new Color(110, 70, 90), "ACKLET");

        WmRemoverOptions opts = new WmRemoverOptions(RemovalMode.SEMI_TRANSPARENT, Sensitivity.MEDIUM, false, "original");
        List<WmRemoverInpaintPipeline.ProcessedResult> batch = pipeline.processBatch(
                List.of(img1, img2),
                null,
                List.of(new DetectedRegion(150, 220, 220, 60, 1.0, "manual")),
                opts
        );

        assertEquals(2, batch.size());
        assertEquals("jpg", batch.get(0).outputFormat());
        assertEquals("batch-alpha-invert", batch.get(0).methodUsed());
        assertEquals("jpg", ImageIoHelper.detectFormatByMagicBytes(batch.get(0).resultBytes()));
    }
}
