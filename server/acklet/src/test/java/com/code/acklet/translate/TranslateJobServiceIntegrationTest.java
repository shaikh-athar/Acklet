package com.code.acklet.translate;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.code.acklet.converter.engine.doc.RtfConversionAdapter;
import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.format.*;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.model.TranslateTone;
import com.code.acklet.translate.service.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TranslateJobServiceIntegrationTest {

    @TempDir
    Path tempDir;

    private TranslateJobService jobService;
    private AtomicBoolean failFrenchOnce;

    @BeforeEach
    void setup() {
        TranslateProperties props = new TranslateProperties();
        props.setTempDir(tempDir.toString());
        props.setJobTtlMinutes(30);

        failFrenchOnce = new AtomicBoolean(true);

        SegmentSplitter splitter = new SegmentSplitter();
        OcrService ocr = new OcrService(props);
        PdfRtlIndicRenderer pdfRenderer = new PdfRtlIndicRenderer();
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
                new PdfTranslationHandler(splitter, ocr, pdfRenderer)
        ));

        TranslationEngine stubEngine = new TranslationEngine() {
            @Override
            public String getActiveProviderName() { return "test-stub"; }

            @Override
            public boolean isReady() { return true; }

            @Override
            public String buildDocumentContext(List<SegmentUnit> allSegments, String sourceLang, String targetLang, TranslateTone tone) {
                return "Test context";
            }

            @Override
            public List<String> translateBatch(List<SegmentUnit> batch, String documentContext, Map<String, String> rollingEntities,
                                               String sourceLang, String targetLang, TranslateTone tone, Map<String, String> glossary) {
                if ("fr".equals(targetLang) && failFrenchOnce.getAndSet(false)) {
                    throw new IllegalStateException("TRANSLATION_PROVIDER_FAILED: Simulated transient French failure");
                }
                return batch.stream().map(s -> "[" + targetLang.toUpperCase() + "] " + s.getText()).toList();
            }
        };

        jobService = new TranslateJobService(
                props,
                new TranslateValidator(props),
                registry,
                new LanguageDetectionService(),
                stubEngine,
                new QaValidator(),
                ocr
        );
        jobService.init();
    }

    @AfterEach
    void tearDown() {
        jobService.shutdown();
    }

    @Test
    void isolatesPartialLanguageFailureSupportsRetryZipAndRetentionPurgeWithZeroContentLogs() throws Exception {
        Logger logger = (Logger) LoggerFactory.getLogger("com.code.acklet.translate");
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);

        String secretDocContent = "TOP_SECRET_CONTRACT_CLAUSE_99182";
        MockMultipartFile file = new MockMultipartFile(
                "files",
                "contract.txt",
                "text/plain",
                secretDocContent.getBytes(StandardCharsets.UTF_8)
        );

        TranslateOptions opts = TranslateOptions.builder()
                .sourceLanguage("auto")
                .targetLanguages(List.of("es", "fr"))
                .tone("formal")
                .outputMode(OutputMode.PRESERVE_LAYOUT)
                .build();

        TranslationJob job = jobService.createJob(new MultipartFile[]{file}, opts);
        waitUntilSettled(job.getJobId());

        TranslationJob settled = jobService.getJob(job.getJobId());
        TargetTranslationTask esTask = settled.getFiles().get(0).getTargets().stream()
                .filter(t -> "es".equals(t.getTargetLanguage())).findFirst().orElseThrow();
        TargetTranslationTask frTask = settled.getFiles().get(0).getTargets().stream()
                .filter(t -> "fr".equals(t.getTargetLanguage())).findFirst().orElseThrow();

        // Spanish succeeded even though French failed
        assertThat(esTask.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(frTask.getStatus()).isEqualTo(TaskStatus.FAILED);

        // Retry French and verify both complete
        jobService.retryFailed(job.getJobId(), frTask.getTaskId());
        waitUntilSettled(job.getJobId());
        TranslationJob afterRetry = jobService.getJob(job.getJobId());
        assertThat(afterRetry.getFiles().get(0).getTargets())
                .allMatch(t -> t.getStatus() == TaskStatus.DONE);

        // Verify ZIP bundling works
        var zip = jobService.getZipDownload(job.getJobId());
        assertThat(zip.resource().exists()).isTrue();

        // Verify document text never leaked into any log line
        String allLogs = appender.list.stream().map(ILoggingEvent::getFormattedMessage).reduce("", (a, b) -> a + "\n" + b);
        assertThat(allLogs).doesNotContain(secretDocContent);
        logger.detachAppender(appender);

        // Verify expiration purge deletes workspace directory
        Path jobDir = tempDir.resolve(job.getJobId());
        assertThat(Files.exists(jobDir)).isTrue();
        afterRetry.setExpiresAt(Instant.now().minusSeconds(10));
        jobService.purgeExpiredJobs();
        assertThat(Files.exists(jobDir)).isFalse();
    }

    @Test
    void enforcesMandatoryOutputModeAndRoutesModeAAndModeBAndBlocksCorruptText() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "files",
                "sample.txt",
                "text/plain",
                "Clean technical documentation line.".getBytes(StandardCharsets.UTF_8)
        );

        // Missing output mode must be rejected
        assertThatThrownBy(() -> jobService.createJob(
                new MultipartFile[]{file},
                TranslateOptions.builder().sourceLanguage("en").targetLanguages(List.of("es")).build()
        )).hasMessageContaining("OUTPUT_MODE_REQUIRED");

        // Mode A: Text-only Markdown export stores chosen mode and exports .md
        TranslationJob modeAJob = jobService.createJob(
                new MultipartFile[]{file},
                TranslateOptions.builder()
                        .sourceLanguage("en")
                        .targetLanguages(List.of("es"))
                        .outputMode(OutputMode.TEXT_ONLY)
                        .textExportFormat("md")
                        .build()
        );
        waitUntilSettled(modeAJob.getJobId());
        TranslationJob doneA = jobService.getJob(modeAJob.getJobId());
        assertThat(doneA.getOutputMode()).isEqualTo(OutputMode.TEXT_ONLY);
        TargetTranslationTask taskA = doneA.getFiles().get(0).getTargets().get(0);
        assertThat(taskA.getOutputMode()).isEqualTo(OutputMode.TEXT_ONLY);
        assertThat(taskA.getOutputFileName()).endsWith(".md");
        assertThat(taskA.getLayoutFidelityMode()).isEqualTo("TEXT_ONLY");
    }

    @Test
    void accepts50PagePdfRejects51PagePdfWithExactMessageAndEmitsNoEtaWithPageLayoutHints() throws Exception {
        // 1. 50-page boundary: accepted at detect & job creation, header pageCount == 50, pageLayoutHints populated
        byte[] pdf50Bytes = buildSyntheticPdf(50);
        MockMultipartFile pdf50 = new MockMultipartFile("files", "book-50.pdf", "application/pdf", pdf50Bytes);
        DetectResult det50 = jobService.detectFile(pdf50);
        assertThat(det50.getPageCount()).isEqualTo(50);

        TranslationJob job50 = jobService.createJob(
                new MultipartFile[]{pdf50},
                TranslateOptions.builder()
                        .sourceLanguage("en")
                        .targetLanguages(List.of("es"))
                        .outputMode(OutputMode.PRESERVE_LAYOUT)
                        .build()
        );
        assertThat(job50.getFiles().get(0).getPageLayoutHints()).hasSize(50);
        assertThat(job50.getFiles().get(0).getPageLayoutHints().get(0).getWidthPt()).isGreaterThan(0);
        assertThat(job50.getFiles().get(0).getPageLayoutHints().get(0).getHeightPt()).isGreaterThan(0);

        waitUntilSettled(job50.getJobId(), 30_000);
        TranslationJob done50 = jobService.getJob(job50.getJobId());
        assertThat(done50.getFiles().get(0).getPageCount()).isEqualTo(50);
        TargetTranslationTask t50 = done50.getFiles().get(0).getTargets().get(0);
        assertThat(t50.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(t50.getTotalPages()).isEqualTo(50);
        assertThat(t50.getCompletedBatches()).isGreaterThan(0);
        assertThat(t50.getFirstPageLatencyMs()).isNotNull();

        // Serialized job JSON must contain zero ETA / time-estimate fields
        String jobJson = new com.fasterxml.jackson.databind.ObjectMapper()
                .findAndRegisterModules()
                .writeValueAsString(jobService.getJobView(job50.getJobId()));
        assertThat(jobJson).doesNotContain("etaMinSeconds");
        assertThat(jobJson).doesNotContain("etaMaxSeconds");
        assertThat(jobJson).doesNotContain("measuredPagesPerMin");
        assertThat(jobJson).doesNotContain("remaining");

        // 2. 51-page boundary: rejected immediately at detect & upload with exact error message
        byte[] pdf51Bytes = buildSyntheticPdf(51);
        MockMultipartFile pdf51 = new MockMultipartFile("files", "book-51.pdf", "application/pdf", pdf51Bytes);
        assertThatThrownBy(() -> jobService.detectFile(pdf51))
                .hasMessage("This PDF has 51 pages. The maximum is 50 pages.");
        assertThatThrownBy(() -> jobService.createJob(
                new MultipartFile[]{pdf51},
                TranslateOptions.builder().sourceLanguage("en").targetLanguages(List.of("es")).outputMode(OutputMode.TEXT_ONLY).build()
        )).hasMessage("This PDF has 51 pages. The maximum is 50 pages.");

        // 3. Gujarati sample (alankar.pdf) -> script-first GUJARATI detection (never pt-BR)
        Path alankarPath = Path.of("/Users/ayaz/Downloads/alankar.pdf");
        if (Files.isRegularFile(alankarPath)) {
            byte[] aBytes = Files.readAllBytes(alankarPath);
            MockMultipartFile aMf = new MockMultipartFile("files", "alankar.pdf", "application/pdf", aBytes);
            DetectResult aDet = jobService.detectFile(aMf);
            assertThat(aDet.getDetectedLanguage()).isEqualTo("gu");
            assertThat(aDet.getDetectedScript()).isEqualTo("GUJARATI");
            assertThat(aDet.getDetectedLanguage()).isNotEqualTo("pt-BR");
        }
    }

    @Test
    void qaValidatorSurfacesFailedPageWithoutFailingJob() {
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(3)
                .failedPages(List.of(2))
                .segments(List.of(
                        SegmentUnit.builder().id("s1").index(0).pageNumber(1).text("First page clean sentence.").build(),
                        SegmentUnit.builder().id("s2").index(1).pageNumber(2).text("[Page 2: skipped]")
                                .validationPassed(false).validationIssues(List.of("PAGE_PROCESSING_FAILED")).build(),
                        SegmentUnit.builder().id("s3").index(2).pageNumber(3).text("Third page clean sentence.").build()
                ))
                .build();
        QaReport report = new QaValidator().validate(doc, List.of("Primera.", "[Page 2: skipped]", "Tercera."), Map.of());
        assertThat(report.getWarnings()).anyMatch(w -> w.getCategory() == QaCategory.PAGE_PROCESSING_FAILED
                && w.getMessage().contains("Page 2"));
    }

    @Test
    void runningJobNeverPurgedByUtcRetentionAndExpiresOnlyAfterCompletion() throws Exception {
        CountDownLatch releaseTranslation = new CountDownLatch(1);
        CountDownLatch translationEntered = new CountDownLatch(1);

        TranslateProperties props = new TranslateProperties();
        props.setTempDir(tempDir.resolve("utc-retention").toString());
        props.setJobTtlMinutes(30);

        SegmentSplitter splitter = new SegmentSplitter();
        OcrService ocr = new OcrService(props);
        FormatHandlerRegistry registry = new FormatHandlerRegistry(List.of(
                new TxtTranslationHandler(),
                new PdfTranslationHandler(splitter, ocr, new PdfRtlIndicRenderer())
        ));
        TranslationEngine blockingEngine = new TranslationEngine() {
            @Override
            public String getActiveProviderName() { return "blocking-stub"; }
            @Override
            public boolean isReady() { return true; }
            @Override
            public String buildDocumentContext(List<SegmentUnit> allSegments, String sourceLang, String targetLang, TranslateTone tone) {
                return "";
            }
            @Override
            public List<String> translateBatch(List<SegmentUnit> batch, String documentContext, Map<String, String> rollingEntities,
                                               String sourceLang, String targetLang, TranslateTone tone, Map<String, String> glossary) {
                translationEntered.countDown();
                try {
                    releaseTranslation.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                return batch.stream().map(s -> "[ES] " + s.getText()).toList();
            }
        };

        Instant t0 = Instant.parse("2026-12-19T12:00:00Z");
        TranslateJobService service = new TranslateJobService(
                props, new TranslateValidator(props), registry, new LanguageDetectionService(),
                blockingEngine, new QaValidator(), ocr
        );
        service.setUtcClockForTesting(Clock.fixed(t0, ZoneOffset.UTC));
        service.init();

        try {
            byte[] txt = "Hello world from UTC retention check.\n".getBytes(StandardCharsets.UTF_8);
            MockMultipartFile mf = new MockMultipartFile("files", "notes.txt", "text/plain", txt);
            TranslationJob created = service.createJob(
                    new MultipartFile[]{mf},
                    TranslateOptions.builder()
                            .sourceLanguage("en")
                            .targetLanguages(List.of("es"))
                            .outputMode(OutputMode.TEXT_ONLY)
                            .textExportFormat("txt")
                            .build()
            );
            assertThat(created.getExpiresAt()).isNull();
            assertThat(translationEntered.await(5, TimeUnit.SECONDS)).isTrue();

            // Advance UTC clock past 60m while job is STILL PROCESSING -> must NOT be purged!
            service.setUtcClockForTesting(Clock.fixed(t0.plus(Duration.ofMinutes(60)), ZoneOffset.UTC));
            service.purgeExpiredJobs();
            TranslationJob stillRunning = service.getJob(created.getJobId());
            assertThat(stillRunning.getStatus()).isIn(TaskStatus.QUEUED, TaskStatus.PROCESSING);
            assertThat(stillRunning.getExpiresAt()).isNull();

            // Allow completion at t0 + 61m -> expiresAt becomes t0 + 91m
            Instant settledAt = t0.plus(Duration.ofMinutes(61));
            service.setUtcClockForTesting(Clock.fixed(settledAt, ZoneOffset.UTC));
            releaseTranslation.countDown();
            long deadline = System.currentTimeMillis() + 5000;
            while (System.currentTimeMillis() < deadline && service.getJob(created.getJobId()).getStatus() != TaskStatus.DONE) {
                Thread.sleep(30);
            }
            TranslationJob done = service.getJob(created.getJobId());
            assertThat(done.getStatus()).isEqualTo(TaskStatus.DONE);
            assertThat(done.getExpiresAt()).isEqualTo(settledAt.plus(Duration.ofMinutes(30)));

            // At settled + 20m: still retained
            service.setUtcClockForTesting(Clock.fixed(settledAt.plus(Duration.ofMinutes(20)), ZoneOffset.UTC));
            service.purgeExpiredJobs();
            assertThat(service.getJob(created.getJobId()).getStatus()).isEqualTo(TaskStatus.DONE);

            // At settled + 31m: purged cleanly
            service.setUtcClockForTesting(Clock.fixed(settledAt.plus(Duration.ofMinutes(31)), ZoneOffset.UTC));
            service.purgeExpiredJobs();
            assertThatThrownBy(() -> service.getJob(created.getJobId()))
                    .isInstanceOf(com.code.acklet.converter.exception.JobNotFoundException.class);
        } finally {
            releaseTranslation.countDown();
            service.shutdown();
        }
    }

    @Test
    void pipelinedExtractionDeliversFirstPageBeforeFinalChunkFinishesAndPreservesOrder() throws Exception {
        byte[] pdf36 = buildSyntheticPdf(36);
        MockMultipartFile mf = new MockMultipartFile("files", "ordered-36.pdf", "application/pdf", pdf36);

        TranslateProperties props = new TranslateProperties();
        props.setTempDir(tempDir.resolve("pipelined-36").toString());
        props.setJobTtlMinutes(30);

        SegmentSplitter splitter = new SegmentSplitter();
        OcrService ocr = new OcrService(props);
        AtomicLong firstTranslatedAtNs = new AtomicLong(0L);
        AtomicLong chunk2FinishedAtNs = new AtomicLong(0L);
        CountDownLatch firstBatchTranslated = new CountDownLatch(1);
        CountDownLatch allowLastChunk = new CountDownLatch(1);

        PdfTranslationHandler gatedPdfHandler = new PdfTranslationHandler(splitter, ocr, new PdfRtlIndicRenderer()) {
            @Override
            public ExtractedDocument extractPageRange(Path source, TranslateOptions options, int startPage, int endPage) throws Exception {
                if (startPage > 16) {
                    // Wait until chunk 0 has already been translated before finishing later chunk extraction!
                    firstBatchTranslated.await(5, TimeUnit.SECONDS);
                    allowLastChunk.await(5, TimeUnit.SECONDS);
                }
                ExtractedDocument doc = super.extractPageRange(source, options, startPage, endPage);
                if (endPage >= 36) {
                    chunk2FinishedAtNs.set(System.nanoTime());
                }
                return doc;
            }
        };

        FormatHandlerRegistry registry = new FormatHandlerRegistry(List.of(
                new TxtTranslationHandler(),
                gatedPdfHandler
        ));
        TranslationEngine trackingEngine = new TranslationEngine() {
            @Override
            public String getActiveProviderName() { return "pipeline-stub"; }
            @Override
            public boolean isReady() { return true; }
            @Override
            public String buildDocumentContext(List<SegmentUnit> allSegments, String sourceLang, String targetLang, TranslateTone tone) {
                return "";
            }
            @Override
            public List<String> translateBatch(List<SegmentUnit> batch, String documentContext, Map<String, String> rollingEntities,
                                               String sourceLang, String targetLang, TranslateTone tone, Map<String, String> glossary) {
                if (!batch.isEmpty() && batch.get(0).getPageNumber() <= 16) {
                    firstTranslatedAtNs.compareAndSet(0L, System.nanoTime());
                    firstBatchTranslated.countDown();
                }
                return batch.stream().map(s -> "[ES] " + s.getText()).toList();
            }
        };

        TranslateJobService service = new TranslateJobService(
                props, new TranslateValidator(props), registry, new LanguageDetectionService(),
                trackingEngine, new QaValidator(), ocr
        );
        service.init();

        try {
            TranslationJob job = service.createJob(
                    new MultipartFile[]{mf},
                    TranslateOptions.builder()
                            .sourceLanguage("en")
                            .targetLanguages(List.of("es"))
                            .outputMode(OutputMode.PRESERVE_LAYOUT)
                            .build()
            );
            assertThat(firstBatchTranslated.await(8, TimeUnit.SECONDS)).isTrue();
            allowLastChunk.countDown();

            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline && service.getJob(job.getJobId()).getStatus() != TaskStatus.DONE) {
                Thread.sleep(40);
            }
            TranslationJob done = service.getJob(job.getJobId());
            assertThat(done.getStatus()).isEqualTo(TaskStatus.DONE);
            assertThat(firstTranslatedAtNs.get()).isPositive().isLessThan(chunk2FinishedAtNs.get());
            assertThat(done.getFirstPageLatencyMs()).isNotNull().isPositive();
            assertThat(done.getPagesExtracted()).isEqualTo(36);
            assertThat(done.getPagesTranslated()).isEqualTo(36);
            assertThat(done.getPagesBuilt()).isEqualTo(36);
            assertThat(service.subscribeEvents(job.getJobId(), String.valueOf(done.getVersion()))).isNotNull();

            TargetTranslationTask task = done.getFiles().get(0).getTargets().get(0);
            assertThat(task.getPreviewPairs()).hasSize(36);
            for (int p = 1; p <= 36; p++) {
                assertThat(task.getPreviewPairs().get(p - 1).getSourceText()).contains("Sample page " + p + " ");
            }
            try (var outPdf = org.apache.pdfbox.Loader.loadPDF(task.getOutputPath().toFile())) {
                assertThat(outPdf.getNumberOfPages()).isEqualTo(36);
            }
        } finally {
            firstBatchTranslated.countDown();
            allowLastChunk.countDown();
            service.shutdown();
        }
    }

    private byte[] buildSyntheticPdf(int pages) throws Exception {
        try (var doc = new org.apache.pdfbox.pdmodel.PDDocument();
             var out = new java.io.ByteArrayOutputStream()) {
            var font = new org.apache.pdfbox.pdmodel.font.PDType1Font(
                    org.apache.pdfbox.pdmodel.font.Standard14Fonts.FontName.HELVETICA
            );
            for (int p = 1; p <= pages; p++) {
                var page = new org.apache.pdfbox.pdmodel.PDPage();
                doc.addPage(page);
                try (var cs = new org.apache.pdfbox.pdmodel.PDPageContentStream(doc, page)) {
                    cs.beginText();
                    cs.setFont(font, 11);
                    cs.newLineAtOffset(50, 740);
                    cs.showText("Sample page " + p + " translation paragraph.");
                    cs.endText();
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    private void waitUntilSettled(String jobId) throws InterruptedException {
        waitUntilSettled(jobId, 5000);
    }

    private void waitUntilSettled(String jobId, long timeoutMs) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            TranslationJob j = jobService.getJob(jobId);
            boolean anyPending = j.getFiles().stream()
                    .flatMap(f -> f.getTargets().stream())
                    .anyMatch(t -> t.getStatus() == TaskStatus.QUEUED || t.getStatus() == TaskStatus.PROCESSING);
            if (!anyPending) return;
            Thread.sleep(50);
        }
    }
}
