package com.code.acklet.translate;

import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.controller.TranslateController;
import com.code.acklet.translate.format.*;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.service.*;
import com.code.acklet.converter.engine.doc.RtfConversionAdapter;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TranslateNllbEngineIntegrationTest {

    @TempDir
    Path tempDir;

    @Test
    void healthEndpointReportsModelMissingAndCommercialBlockWithoutPaidFallback() {
        TranslateProperties props = new TranslateProperties();
        props.setTranslationEngine("nllb_ct2");
        props.getNllb().setModelPath(tempDir.resolve("missing-nllb").toString());
        props.getNllb().setCommercialMode(false);

        NllbCt2TranslationEngine nllb = new NllbCt2TranslationEngine(props, new ObjectMapper());
        RoutingTranslationEngine router = new RoutingTranslationEngine(props, nllb, null);

        Map<String, Object> missingHealth = router.getHealthStatus();
        assertThat(missingHealth.get("engine")).isEqualTo("nllb_ct2");
        assertThat(missingHealth.get("modelLoaded")).isEqualTo(false);
        assertThat(missingHealth.get("ready")).isEqualTo(false);
        assertThat(missingHealth.get("quantization")).isEqualTo("int8");
        assertThat((Integer) missingHealth.get("threadCount")).isGreaterThanOrEqualTo(1);

        // Verify missing model fails cleanly and NEVER falls back to paid LLM
        assertThatThrownBy(() -> router.translateBatch(
                List.of(SegmentUnit.builder().id("s0").index(0).text("Hello").build()),
                "", Map.of(), "en", "es", com.code.acklet.translate.model.TranslateTone.NEUTRAL, Map.of()))
                .hasMessageContaining("NLLB_MODEL_MISSING");

        // Verify commercial mode blocks NLLB unless licenseCleared=true
        props.getNllb().setCommercialMode(true);
        props.getNllb().setLicenseCleared(false);
        Map<String, Object> blockedHealth = router.getHealthStatus();
        assertThat(blockedHealth.get("ready")).isEqualTo(false);
        assertThat(blockedHealth.get("commercialMode")).isEqualTo(true);
        assertThatThrownBy(() -> router.translateBatch(
                List.of(SegmentUnit.builder().id("s0").index(0).text("Hello").build()),
                "", Map.of(), "en", "es", com.code.acklet.translate.model.TranslateTone.NEUTRAL, Map.of()))
                .hasMessageContaining("NLLB_LICENSE_BLOCKED");
    }

    @Test
    void healthControllerExposesModelPresentAndEndToEndTranslationIfConvertedModelExists() throws Exception {
        Path repoModel = Path.of("").toAbsolutePath().getParent().getParent().resolve("models/nllb-600m-ct2").normalize();
        if (!java.nio.file.Files.isRegularFile(repoModel.resolve("model.bin"))) {
            return; // Model conversion test covered when models/nllb-600m-ct2 exists
        }

        TranslateProperties props = new TranslateProperties();
        props.setTempDir(tempDir.toString());
        props.setTranslationEngine("nllb_ct2");
        props.getNllb().setModelPath(repoModel.toString());

        ObjectMapper mapper = new ObjectMapper();
        NllbCt2TranslationEngine nllb = new NllbCt2TranslationEngine(props, mapper);
        RoutingTranslationEngine router = new RoutingTranslationEngine(props, nllb, null);

        try {
            SegmentSplitter splitter = new SegmentSplitter();
            OcrService ocr = new OcrService(props);
            HtmlTranslationHandler htmlHandler = new HtmlTranslationHandler();
            FormatHandlerRegistry registry = new FormatHandlerRegistry(List.of(
                    new TxtTranslationHandler(),
                    new MarkdownTranslationHandler(),
                    new CsvTranslationHandler(),
                    new XlsxTranslationHandler(),
                    htmlHandler,
                    new EpubTranslationHandler(htmlHandler),
                    new OdtTranslationHandler(),
                    new RtfTranslationHandler(),
                    new DocxTranslationHandler(),
                    new PptxTranslationHandler(),
                    buildPdfHandlerWithWorker(splitter, ocr, nllb)
            ));

            TranslateJobService jobService = new TranslateJobService(
                    props, new TranslateValidator(props), registry,
                    new LanguageDetectionService(), router, new QaValidator(), ocr
            );
            jobService.init();
            try {
                TranslateController controller = new TranslateController(jobService, router, mapper);
                var healthResp = controller.health();
                assertThat(healthResp.getBody()).isNotNull();
                assertThat(healthResp.getBody().getData().get("modelLoaded")).isEqualTo(true);
                assertThat(healthResp.getBody().getData().get("ready")).isEqualTo(true);
                assertThat(healthResp.getBody().getData().get("quantization")).isEqualTo("int8");

                MockMultipartFile gujFile = new MockMultipartFile(
                        "files", "gujarati.txt", "text/plain",
                        "આ એક ગુજરાતી વાક્ય છે. કિંમત 250 છે.".getBytes(StandardCharsets.UTF_8)
                );
                TranslationJob job = jobService.createJob(
                        new MultipartFile[]{gujFile},
                        TranslateOptions.builder().sourceLanguage("gu").targetLanguages(List.of("en")).outputMode(OutputMode.PRESERVE_LAYOUT).build()
                );

                long deadline = System.currentTimeMillis() + 60_000;
                while (System.currentTimeMillis() < deadline) {
                    TranslationJob curr = jobService.getJob(job.getJobId());
                    if (curr.getStatus() == TaskStatus.DONE || curr.getStatus() == TaskStatus.FAILED) break;
                    Thread.sleep(150);
                }

                TranslationJob done = jobService.getJob(job.getJobId());
                assertThat(done.getStatus()).isEqualTo(TaskStatus.DONE);
                TargetTranslationTask task = done.getFiles().get(0).getTargets().get(0);
                assertThat(task.getCompletedSegments()).isEqualTo(task.getTotalSegments());
                assertThat(task.getPreviewPairs().get(0).getTranslatedText()).matches(".*[A-Za-z]+.*");

                // Verify Markdown link targets, inline code, URLs, and mixed-language per-segment routing
                String mdContent = """
                        ---
                        slug: test-doc
                        ---
                        # Release Guide

                        Read [documentation](https://acklet.com/docs/v1_(latest)) and run `mvn test`.

                        यह दस्तावेज़ हिंदी भाषा में परीक्षण के लिए है।
                        """;
                MockMultipartFile mdFile = new MockMultipartFile(
                        "files", "guide.md", "text/markdown", mdContent.getBytes(StandardCharsets.UTF_8)
                );
                TranslationJob mdJob = jobService.createJob(
                        new MultipartFile[]{mdFile},
                        TranslateOptions.builder().sourceLanguage("auto").targetLanguages(List.of("es")).outputMode(OutputMode.PRESERVE_LAYOUT).build()
                );
                long mdDeadline = System.currentTimeMillis() + 60_000;
                while (System.currentTimeMillis() < mdDeadline) {
                    TranslationJob curr = jobService.getJob(mdJob.getJobId());
                    if (curr.getStatus() == TaskStatus.DONE || curr.getStatus() == TaskStatus.FAILED) break;
                    Thread.sleep(150);
                }
                TranslationJob mdDone = jobService.getJob(mdJob.getJobId());
                assertThat(mdDone.getStatus()).isEqualTo(TaskStatus.DONE);
                TargetTranslationTask mdTask = mdDone.getFiles().get(0).getTargets().get(0);
                String mdRebuilt = java.nio.file.Files.readString(mdTask.getOutputPath(), StandardCharsets.UTF_8);
                assertThat(mdRebuilt).contains("slug: test-doc");
                assertThat(mdRebuilt).contains("(https://acklet.com/docs/v1_(latest))");
                assertThat(mdRebuilt).contains("`mvn test`");
                assertThat(mdRebuilt).doesNotContain("[[7000]]", "[[8000]]");

                // End-to-end Python GID extraction + script-first Gujarati detection on 219-page Rich Dad Poor Dad & alankar.pdf
                java.nio.file.Path richDad = java.nio.file.Path.of("/Users/ayaz/Downloads/Rich Dad Poor Dad By Sabsastaa (1).pdf");
                if (java.nio.file.Files.isRegularFile(richDad)) {
                    byte[] rBytes = java.nio.file.Files.readAllBytes(richDad);
                    var rDet = jobService.detectFile(new MockMultipartFile("file", "rich-dad.pdf", "application/pdf", rBytes));
                    assertThat(rDet.getPageCount()).isEqualTo(219);
                    assertThat(rDet.getDetectedLanguage()).isEqualTo("gu");
                    assertThat(rDet.getDetectedScript()).isEqualTo("GUJARATI");
                    assertThat(rDet.getCandidateLanguages()).containsExactly("gu");
                }
            } finally {
                jobService.shutdown();
            }
        } finally {
            nllb.shutdown();
        }
    }

    private PdfTranslationHandler buildPdfHandlerWithWorker(
            SegmentSplitter splitter,
            OcrService ocr,
            NllbCt2TranslationEngine nllb
    ) {
        PdfTranslationHandler h = new PdfTranslationHandler(splitter, ocr, new PdfRtlIndicRenderer());
        h.setNllbEngine(nllb);
        return h;
    }
}
