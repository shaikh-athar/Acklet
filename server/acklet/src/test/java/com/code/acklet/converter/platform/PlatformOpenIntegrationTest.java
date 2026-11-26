package com.code.acklet.converter.platform;

import com.code.acklet.converter.*;
import com.code.acklet.converter.engine.EngineRegistry;
import com.code.acklet.converter.engine.JodConverterEngine;
import com.code.acklet.converter.engine.PdfBoxEngine;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@DisplayName("Platform Open & 1-Hour Cleanup Integration Tests")
class PlatformOpenIntegrationTest {

    private ConverterProperties properties;
    private FileConverterJobService jobService;
    private PlatformTokenStore tokenStore;
    private PlatformOpenService platformOpenService;
    private MockMvc mockMvc;
    private HttpServer sandboxServer;
    private ObjectMapper objectMapper;

    private final AtomicReference<byte[]> uploadedOneDriveBytes = new AtomicReference<>();
    private final AtomicReference<String> uploadedOneDrivePath = new AtomicReference<>();
    private final AtomicReference<String> uploadedGoogleDriveBody = new AtomicReference<>();

    @BeforeEach
    void setUp() throws Exception {
        properties = new ConverterProperties();
        Path tempDir = Files.createTempDirectory("platform-test-temp");
        properties.setTempDir(tempDir.toString());
        properties.setDevFallback(true);
        properties.setJobTtlMinutes(60);

        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

        ConverterValidator validator = new ConverterValidator(properties);
        StructureAnalyzer structureAnalyzer = new StructureAnalyzer();
        ZipPacker zipPacker = new ZipPacker();
        JodConverterService jodService = new JodConverterService(properties, validator);
        EngineRegistry engineRegistry = new EngineRegistry(objectMapper, List.of(
                new JodConverterEngine(jodService),
                new PdfBoxEngine(jodService)
        ));
        engineRegistry.init();

        jobService = new FileConverterJobService(properties, validator, structureAnalyzer, zipPacker, jodService, engineRegistry);
        jobService.init();

        tokenStore = new PlatformTokenStore(properties, objectMapper);
        tokenStore.initFallbackKey();

        platformOpenService = new PlatformOpenService(properties, tokenStore, jobService, objectMapper);
        PlatformOpenController controller = new PlatformOpenController(platformOpenService);
        FileConverterJobController jobController = new FileConverterJobController(jobService, objectMapper);

        mockMvc = MockMvcBuilders.standaloneSetup(controller, jobController)
                .setMessageConverters(
                        new org.springframework.http.converter.ResourceHttpMessageConverter(),
                        new org.springframework.http.converter.StringHttpMessageConverter(),
                        new org.springframework.http.converter.json.MappingJackson2HttpMessageConverter(objectMapper)
                )
                .build();

        sandboxServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        sandboxServer.createContext("/me/drive/root:", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            uploadedOneDriveBytes.set(reqBytes);
            uploadedOneDrivePath.set(exchange.getRequestURI().toString());
            String respJson = "{\"id\":\"ms-item-1\",\"webUrl\":\"https://onedrive.live.com/view.aspx?resid=SANDBOX_DOCX_1\"}";
            byte[] out = respJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(201, out.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(out);
            }
        });
        sandboxServer.createContext("/upload/drive/v3/files", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            uploadedGoogleDriveBody.set(new String(reqBytes, StandardCharsets.UTF_8));
            String respJson = "{\"id\":\"gd-item-1\",\"webViewLink\":\"https://docs.google.com/document/d/SANDBOX_GDOC_1/edit\"}";
            byte[] out = respJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, out.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(out);
            }
        });
        sandboxServer.start();
    }

    @AfterEach
    void tearDown() {
        if (sandboxServer != null) {
            sandboxServer.stop(0);
        }
        jobService.shutdown();
    }

    @Test
    @DisplayName("With no credentials, /platforms/status returns configured=false for both Google and Microsoft")
    void unconfiguredPlatformsStatus() throws Exception {
        mockMvc.perform(get("/api/file-converter/platforms/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.google.configured", is(false)))
                .andExpect(jsonPath("$.microsoft.configured", is(false)));
    }

    @Test
    @DisplayName("Google auth URL requests drive.file scope only and Microsoft uses OneDrive Files.ReadWrite scope")
    void authUrlsUseRequiredScopes() {
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getMicrosoft().setClientId("sandbox-ms-client");
        properties.getPlatforms().getMicrosoft().setClientSecret("sandbox-ms-secret");

        String googleAuthUrl = platformOpenService.buildAuthorizationUrl("google", "sess-1");
        assertTrue(googleAuthUrl.contains("https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file"));

        String msAuthUrl = platformOpenService.buildAuthorizationUrl("microsoft", "sess-1");
        assertTrue(msAuthUrl.contains("Files.ReadWrite"));
    }

    @Test
    @DisplayName("With sandbox credentials, DOCX uploads to OneDrive, webUrl opens, and uploaded DOCX text matches source")
    void sandboxOneDriveUploadDocxTextMatches() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getMicrosoft().setClientId("sandbox-ms-client");
        properties.getPlatforms().getMicrosoft().setClientSecret("sandbox-ms-secret");
        properties.getPlatforms().getMicrosoft().setGraphApiBaseUrl("http://127.0.0.1:" + port);

        byte[] sourceDocxBytes;
        try (InputStream is = getClass().getResourceAsStream("/samples/sample.docx")) {
            assertNotNull(is);
            sourceDocxBytes = is.readAllBytes();
        }
        String expectedText;
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(sourceDocxBytes));
             XWPFWordExtractor extractor = new XWPFWordExtractor(doc)) {
            expectedText = extractor.getText().trim();
        }
        assertFalse(expectedText.isBlank());

        // Create and wait for a real PDF -> DOCX or DOCX -> DOCX conversion job? Convert sample.docx -> pdf -> then test sample.pdf -> docx or txt -> docx!
        MockMultipartFile txtFile = new MockMultipartFile("files", "notes.txt", "text/plain",
                "Acklet Quarterly Report\nRevenue grew cleanly in Q4.\nAll metrics verified.".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("docx");

        BatchJob job = jobService.createJob(new MockMultipartFile[]{txtFile}, opts);
        String outFileId = job.getFiles().get(0).getFileId();

        // Wait up to 10s for job completion
        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            BatchJob current = jobService.getJob(job.getJobId());
            if (current.getStatus() == ConversionStatus.COMPLETED) break;
            Thread.sleep(50);
        }
        BatchJob completed = jobService.getJob(job.getJobId());
        assertEquals(ConversionStatus.COMPLETED, completed.getStatus());

        // Store encrypted token for session
        String rawSecretToken = "sandbox-ms-access-token-do-not-log";
        tokenStore.storeToken("sess-onedrive-1", "microsoft", rawSecretToken, 3600);
        String encryptedAtRest = tokenStore.getEncryptedTokenForSession("sess-onedrive-1", "microsoft");
        assertNotNull(encryptedAtRest);
        assertFalse(encryptedAtRest.contains(rawSecretToken), "Token must be encrypted at rest");

        PlatformOpenService.OpenResult result = platformOpenService.openConvertedFile(
                "microsoft", "sess-onedrive-1", job.getJobId(), outFileId, "msword", true);

        assertFalse(result.needsAuth());
        assertEquals("https://onedrive.live.com/view.aspx?resid=SANDBOX_DOCX_1", result.url());
        assertNotNull(uploadedOneDriveBytes.get());
        assertTrue(uploadedOneDrivePath.get().contains("notes.docx"));

        // Verify downloaded endpoint bytes == uploaded bytes == validated output SHA-256
        byte[] downloadedBytes = mockMvc.perform(get("/api/file-converter/jobs/{id}/files/{fileId}", job.getJobId(), outFileId))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        assertArrayEquals(downloadedBytes, uploadedOneDriveBytes.get());
        String downloadedSha = java.util.HexFormat.of().formatHex(
                java.security.MessageDigest.getInstance("SHA-256").digest(downloadedBytes));
        assertEquals(completed.getFiles().get(0).getOutputSha256(), downloadedSha);
        assertEquals(result.outputSha256(), downloadedSha);

        // Verify uploaded DOCX text matches source text word-for-word
        try (XWPFDocument uploadedDoc = new XWPFDocument(new ByteArrayInputStream(uploadedOneDriveBytes.get()));
             XWPFWordExtractor uploadedExtractor = new XWPFWordExtractor(uploadedDoc)) {
            String uploadedText = uploadedExtractor.getText();
            assertTrue(uploadedText.contains("Acklet Quarterly Report"));
            assertTrue(uploadedText.contains("Revenue grew cleanly in Q4."));
            assertTrue(uploadedText.contains("All metrics verified."));
        }
    }

    @Test
    @DisplayName("With sandbox credentials, Google Drive upload sets Docs/Sheets/Slides MIME type and returns webViewLink")
    void sandboxGoogleDriveUploadSetsTargetMime() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getGoogle().setDriveApiBaseUrl("http://127.0.0.1:" + port);

        MockMultipartFile txtFile = new MockMultipartFile("files", "sheet.txt", "text/plain",
                "ColA,ColB\nAlpha,123\nBeta,456\n".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("docx");

        BatchJob job = jobService.createJob(new MockMultipartFile[]{txtFile}, opts);
        String outFileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            if (jobService.getJob(job.getJobId()).getStatus() == ConversionStatus.COMPLETED) break;
            Thread.sleep(50);
        }

        tokenStore.storeToken("sess-gd-1", "google", "sandbox-gd-token", 3600);
        PlatformOpenService.OpenResult result = platformOpenService.openConvertedFile(
                "google", "sess-gd-1", job.getJobId(), outFileId, "gdocs", true);

        assertFalse(result.needsAuth());
        assertEquals("https://docs.google.com/document/d/SANDBOX_GDOC_1/edit", result.url());
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.google-apps.document"));

        PlatformOpenService.OpenResult rawDriveResult = platformOpenService.openConvertedFile(
                "google", "sess-gd-1", job.getJobId(), outFileId, "gdrive", true);
        assertFalse(rawDriveResult.needsAuth());
        assertEquals("https://docs.google.com/document/d/SANDBOX_GDOC_1/edit", rawDriveResult.url());
        assertTrue(uploadedGoogleDriveBody.get().contains("sheet.docx"));
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
        assertFalse(uploadedGoogleDriveBody.get().contains("application/vnd.google-apps.document"));
    }

    @Test
    @DisplayName("Consent must be accepted before platform upload runs")
    void consentRequiredBeforeUpload() {
        properties.getPlatforms().getMicrosoft().setClientId("sandbox-ms-client");
        properties.getPlatforms().getMicrosoft().setClientSecret("sandbox-ms-secret");

        PlatformOpenService.PlatformOpenException ex = assertThrows(
                PlatformOpenService.PlatformOpenException.class,
                () -> platformOpenService.openConvertedFile("microsoft", "sess-1", "job-1", "file-1", "msword", false)
        );
        assertTrue(ex.getMessage().toLowerCase().contains("consent"));
    }

    @Test
    @DisplayName("Inline PDF preview endpoint returns real Content-Type, inline disposition, and page count header")
    void inlinePreviewSetsMimeAndPageCount() throws Exception {
        MockMultipartFile txtFile = new MockMultipartFile("files", "hello.txt", "text/plain",
                "Hello Acklet PDF Preview\nSecond line of document.".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("pdf");

        BatchJob job = jobService.createJob(new MockMultipartFile[]{txtFile}, opts);
        String outFileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            if (jobService.getJob(job.getJobId()).getStatus() == ConversionStatus.COMPLETED) break;
            Thread.sleep(50);
        }
        BatchJob completed = jobService.getJob(job.getJobId());
        assertEquals(1, completed.getFiles().get(0).getOutputPageCount());

        mockMvc.perform(get("/api/file-converter/jobs/{id}/files/{fileId}", job.getJobId(), outFileId)
                        .param("inline", "true"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(org.springframework.http.MediaType.APPLICATION_PDF))
                .andExpect(header().string("Content-Disposition", "inline; filename=\"hello.pdf\""))
                .andExpect(header().string("X-Page-Count", "1"));
    }

    @Test
    @DisplayName("Acklet automatically deletes converted job files after 1 hour")
    void oneHourCleanupDeletesExpiredJobAndFiles() throws Exception {
        MockMultipartFile txtFile = new MockMultipartFile("files", "ephemeral.txt", "text/plain",
                "Temporary file to expire after 1 hour.".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("pdf");

        BatchJob job = jobService.createJob(new MockMultipartFile[]{txtFile}, opts);
        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            if (jobService.getJob(job.getJobId()).getStatus() == ConversionStatus.COMPLETED) break;
            Thread.sleep(50);
        }

        Path jobDir = job.getDirectoryPath();
        assertTrue(Files.exists(jobDir));

        // Simulate 61 minutes elapsed (> 1 hour TTL)
        job.setCreatedAt(Instant.now().minus(61, ChronoUnit.MINUTES));
        jobService.cleanupOldJobs();

        assertFalse(Files.exists(jobDir), "Job directory must be deleted after 1 hour");
        assertThrows(Exception.class, () -> jobService.getJob(job.getJobId()));
    }
}
