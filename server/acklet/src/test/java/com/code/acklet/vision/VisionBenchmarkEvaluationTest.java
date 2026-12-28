package com.code.acklet.vision;

import com.code.acklet.bgremover.BgRemoverJobDto.*;
import com.code.acklet.bgremover.BgRemoverPipeline;
import com.code.acklet.wmremover.WmRemoverDetectService;
import com.code.acklet.wmremover.WmRemoverInpaintPipeline;
import com.code.acklet.wmremover.WmRemoverJobDto.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

class VisionBenchmarkEvaluationTest {

    @Test
    @EnabledIfSystemProperty(named = "vision.benchmark", matches = "true")
    void runLocalPipelineBenchmark() throws Exception {
        OpenCvBootstrap.ensureLoaded();
        VisionProperties props = new VisionProperties();
        props.setModelsDir("models");
        OnnxRuntimeManager ort = new OnnxRuntimeManager(props);
        BgRemoverPipeline bgPipeline = new BgRemoverPipeline(ort, props);
        WmRemoverDetectService detectService = new WmRemoverDetectService(ort);
        WmRemoverInpaintPipeline wmPipeline = new WmRemoverInpaintPipeline(ort, detectService, props);

        Path benchRoot = Path.of("../../tests/vision-benchmark/data").normalize();
        Path manifestPath = benchRoot.resolve("manifest.json");
        ObjectMapper mapper = new ObjectMapper();
        JsonNode manifest = mapper.readTree(manifestPath.toFile());

        Path bgOutDir = benchRoot.resolve("bg-remover/preds");
        Path wmOutDir = benchRoot.resolve("wm-remover/preds");
        Files.createDirectories(bgOutDir);
        Files.createDirectories(wmOutDir);

        // Evaluate 2 samples per category per model (8 per variant = 24 BG runs + 8 WM runs)
        Map<String, Integer> bgCounts = new HashMap<>();
        for (JsonNode item : manifest.get("background_remover")) {
            String cat = item.get("category").asText();
            int c = bgCounts.getOrDefault(cat, 0);
            if (c >= 2) continue;
            bgCounts.put(cat, c + 1);

            String id = item.get("id").asText();
            byte[] inputBytes = Files.readAllBytes(Path.of(item.get("input").asText()));

            for (ModelChoice model : List.of(ModelChoice.BIREFNET, ModelChoice.U2NET)) {
                QualityMode mode = model == ModelChoice.BIREFNET ? QualityMode.PRECISE : QualityMode.FAST;
                BgRemoverPipeline.ProcessedImages res = bgPipeline.process(
                        inputBytes, null, new BgRemoverOptions(mode, model, 10, true, BgType.TRANSPARENT, "")
                );
                String tag = model.name().toLowerCase() + "_" + mode.name().toLowerCase();
                Files.write(bgOutDir.resolve(id + "__" + tag + ".png"), res.resultPng());
            }
        }

        Map<String, Integer> wmCounts = new HashMap<>();
        for (JsonNode item : manifest.get("watermark_remover")) {
            String cat = item.get("category").asText();
            int c = wmCounts.getOrDefault(cat, 0);
            if (c >= 2) continue;
            wmCounts.put(cat, c + 1);

            String id = item.get("id").asText();
            byte[] inputBytes = Files.readAllBytes(Path.of(item.get("input").asText()));
            byte[] maskBytes = Files.readAllBytes(Path.of(item.get("mask").asText()));

            WmRemoverInpaintPipeline.ProcessedResult res = wmPipeline.processSingle(
                    inputBytes, maskBytes, List.of(),
                    new WmRemoverOptions(RemovalMode.INPAINT, Sensitivity.MEDIUM, false, "png")
            );
            Files.write(wmOutDir.resolve(id + "__inpaint.png"), res.resultBytes());
        }
        System.out.println("Benchmark predictions exported to " + benchRoot);
    }
}
