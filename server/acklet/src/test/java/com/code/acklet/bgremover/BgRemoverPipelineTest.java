package com.code.acklet.bgremover;

import com.code.acklet.bgremover.BgRemoverJobDto.*;
import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.OnnxRuntimeManager;
import com.code.acklet.vision.OpenCvBootstrap;
import com.code.acklet.vision.VisionProperties;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class BgRemoverPipelineTest {

    private BgRemoverPipeline createPipeline() {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager manager = new OnnxRuntimeManager(props);
        return new BgRemoverPipeline(manager, props);
    }

    private byte[] createSamplePngBytes(int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(235, 240, 248));
        g.fillRect(0, 0, w, h);
        g.setColor(new Color(30, 80, 180));
        g.fillOval(w / 4, h / 4, w / 2, h / 2);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    void rejectsNonImageFileEvenWithImageExtension() {
        byte[] fakeJpg = "not actually a jpeg".getBytes(StandardCharsets.UTF_8);
        assertThrows(IllegalArgumentException.class, () -> ImageIoHelper.detectFormatByMagicBytes(fakeJpg));
    }

    @Test
    void removesBackgroundWithBiRefNetPreciseAndCustomBackground() throws Exception {
        BgRemoverPipeline pipeline = createPipeline();
        byte[] input = createSamplePngBytes(480, 360);

        BgRemoverOptions opts = new BgRemoverOptions(
                QualityMode.PRECISE,
                ModelChoice.BIREFNET,
                20,
                true,
                BgType.TRANSPARENT,
                ""
        );
        BgRemoverPipeline.ProcessedImages res = pipeline.process(input, null, opts);
        assertEquals(480, res.width());
        assertEquals(360, res.height());
        assertEquals(BgRemoverPipeline.BIREFNET_MODEL, res.modelUsed());
        assertTrue(res.processingMs() > 0);

        BufferedImage outImg = ImageIO.read(new ByteArrayInputStream(res.resultPng()));
        assertNotNull(outImg);
        assertEquals(480, outImg.getWidth());
        assertEquals(360, outImg.getHeight());
        assertTrue(outImg.getColorModel().hasAlpha());

        // Also test recomposite onto solid color
        byte[] solid = pipeline.recomposite(res.foregroundPng(), null, BgType.COLOR, "#2563EB");
        BufferedImage solidImg = ImageIO.read(new ByteArrayInputStream(solid));
        assertEquals(480, solidImg.getWidth());
        assertEquals(360, solidImg.getHeight());
    }

    @Test
    void removesBackgroundWithU2NetFallback() throws Exception {
        BgRemoverPipeline pipeline = createPipeline();
        byte[] input = createSamplePngBytes(320, 240);

        BgRemoverOptions opts = new BgRemoverOptions(
                QualityMode.FAST,
                ModelChoice.U2NET,
                10,
                true,
                BgType.GRADIENT,
                "135deg,#2563EB,#7C3AED"
        );
        BgRemoverPipeline.ProcessedImages res = pipeline.process(input, null, opts);
        assertEquals(BgRemoverPipeline.U2NET_MODEL, res.modelUsed());
        assertEquals(320, res.width());
        assertEquals(240, res.height());
        BufferedImage outImg = ImageIO.read(new ByteArrayInputStream(res.resultPng()));
        assertNotNull(outImg);
    }
}
