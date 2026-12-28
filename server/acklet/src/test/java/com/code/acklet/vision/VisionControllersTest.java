package com.code.acklet.vision;

import com.code.acklet.bgremover.BgRemoverController;
import com.code.acklet.bgremover.BgRemoverJobService;
import com.code.acklet.bgremover.BgRemoverPipeline;
import com.code.acklet.wmremover.WmRemoverController;
import com.code.acklet.wmremover.WmRemoverDetectService;
import com.code.acklet.wmremover.WmRemoverInpaintPipeline;
import com.code.acklet.wmremover.WmRemoverJobService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class VisionControllersTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private byte[] makePng(int w, int h, boolean drawText) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(80, 120, 160));
        g.fillRect(0, 0, w, h);
        g.setColor(new Color(220, 90, 50));
        g.fillOval(w / 4, h / 4, w / 2, h / 2);
        if (drawText) {
            g.setColor(Color.WHITE);
            g.setFont(new Font("SansSerif", Font.BOLD, 28));
            g.drawString("WATERMARK", w - 200, h - 30);
        }
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }

    @Test
    void backgroundRemoverEndpointsLifecycle() throws Exception {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager ort = new OnnxRuntimeManager(props);
        BgRemoverPipeline pipeline = new BgRemoverPipeline(ort, props);
        VisionCleanupScheduler scheduler = new VisionCleanupScheduler();
        BgRemoverJobService service = new BgRemoverJobService(props, pipeline, scheduler);
        service.init();

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new BgRemoverController(service, mapper)).build();

        MockMultipartFile file = new MockMultipartFile("images", "photo.png", "image/png", makePng(320, 240, false));
        MvcResult submitRes = mvc.perform(multipart("/api/background-remover/jobs")
                        .file(file)
                        .param("mode", "fast")
                        .param("model", "u2net")
                        .param("edgeCleanup", "15")
                        .param("bgType", "transparent"))
                .andExpect(status().isAccepted())
                .andReturn();

        JsonNode created = mapper.readTree(submitRes.getResponse().getContentAsString());
        String jobId = created.get("jobId").asText();
        assertNotNull(jobId);

        JsonNode polled = null;
        for (int i = 0; i < 60; i++) {
            MvcResult getRes = mvc.perform(get("/api/background-remover/jobs/" + jobId))
                    .andExpect(status().isOk())
                    .andReturn();
            polled = mapper.readTree(getRes.getResponse().getContentAsString());
            String status = polled.get("status").asText();
            if ("COMPLETED".equals(status) || "FAILED".equals(status)) break;
            Thread.sleep(150);
        }
        assertNotNull(polled);
        assertEquals("COMPLETED", polled.get("status").asText());
        String resultUrl = polled.get("items").get(0).get("resultUrl").asText();

        mvc.perform(get(resultUrl))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"));

        mvc.perform(delete("/api/background-remover/jobs/" + jobId))
                .andExpect(status().isNoContent());

        service.shutdown();
    }

    @Test
    void watermarkRemoverEndpointsLifecycle() throws Exception {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager ort = new OnnxRuntimeManager(props);
        WmRemoverDetectService detect = new WmRemoverDetectService(ort);
        WmRemoverInpaintPipeline pipeline = new WmRemoverInpaintPipeline(ort, detect, props);
        VisionCleanupScheduler scheduler = new VisionCleanupScheduler();
        WmRemoverJobService service = new WmRemoverJobService(props, detect, pipeline, scheduler);
        service.init();

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new WmRemoverController(service, mapper)).build();
        byte[] imgBytes = makePng(512, 384, true);

        MockMultipartFile detectFile = new MockMultipartFile("image", "wm.png", "image/png", imgBytes);
        MvcResult detRes = mvc.perform(multipart("/api/watermark-remover/detect")
                        .file(detectFile)
                        .param("useOcr", "true"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode detJson = mapper.readTree(detRes.getResponse().getContentAsString());
        assertEquals(512, detJson.get("imageWidth").asInt());

        MockMultipartFile jobFile = new MockMultipartFile("images", "wm.png", "image/png", imgBytes);
        MvcResult submitRes = mvc.perform(multipart("/api/watermark-remover/jobs")
                        .file(jobFile)
                        .param("regions", "[{\"x\":300,\"y\":320,\"width\":200,\"height\":55,\"confidence\":1.0,\"source\":\"manual\"}]")
                        .param("mode", "inpaint")
                        .param("outputFormat", "original"))
                .andExpect(status().isAccepted())
                .andReturn();

        String jobId = mapper.readTree(submitRes.getResponse().getContentAsString()).get("jobId").asText();

        JsonNode polled = null;
        for (int i = 0; i < 80; i++) {
            MvcResult getRes = mvc.perform(get("/api/watermark-remover/jobs/" + jobId))
                    .andExpect(status().isOk())
                    .andReturn();
            polled = mapper.readTree(getRes.getResponse().getContentAsString());
            String status = polled.get("status").asText();
            if ("COMPLETED".equals(status) || "FAILED".equals(status)) break;
            Thread.sleep(200);
        }
        assertNotNull(polled);
        assertEquals("COMPLETED", polled.get("status").asText());
        String resultUrl = polled.get("items").get(0).get("resultUrl").asText();

        mvc.perform(get(resultUrl))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"));

        mvc.perform(delete("/api/watermark-remover/jobs/" + jobId))
                .andExpect(status().isNoContent());

        service.shutdown();
    }
}
