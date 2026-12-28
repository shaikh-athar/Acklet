package com.code.acklet.converter.platform;

import com.code.acklet.converter.*;
import com.code.acklet.converter.engine.EngineRegistry;
import com.code.acklet.converter.engine.JodConverterEngine;
import com.code.acklet.converter.engine.PdfBoxEngine;
import com.code.acklet.converter.engine.SpreadsheetConversionEngine;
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

    private final AtomicReference<String> uploadedGoogleDriveBody = new AtomicReference<>();
    private final AtomicReference<String> uploadedGoogleAuthHeader = new AtomicReference<>();
    private final AtomicReference<String> lastTokenRequestBody = new AtomicReference<>();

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
                new SpreadsheetConversionEngine(),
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
        sandboxServer.createContext("/drive/v3/files", exchange -> {
            String respJson = "GET".equalsIgnoreCase(exchange.getRequestMethod())
                    ? "{\"files\":[]}"
                    : "{\"id\":\"gd-folder-1\",\"name\":\"Acklet\"}";
            byte[] out = respJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, out.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(out);
            }
        });
        sandboxServer.createContext("/upload/drive/v3/files", exchange -> {
            uploadedGoogleAuthHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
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
        sandboxServer.createContext("/oauth2/token", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            lastTokenRequestBody.set(reqBody);
            String respJson;
            if (reqBody.contains("grant_type=refresh_token")) {
                respJson = "{\"access_token\":\"refreshed-google-access-token\",\"expires_in\":3600,\"token_type\":\"Bearer\"}";
            } else {
                respJson = "{\"access_token\":\"initial-google-access-token\",\"refresh_token\":\"sandbox-google-refresh-token\",\"expires_in\":3600,\"token_type\":\"Bearer\"}";
            }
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
    @DisplayName("With no credentials, /platforms/status returns configured=false for Google and rejects Microsoft")
    void unconfiguredPlatformsStatus() throws Exception {
        mockMvc.perform(get("/api/file-converter/platforms/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.google.configured", is(false)))
                .andExpect(jsonPath("$.microsoft").doesNotExist());

        assertThrows(PlatformOpenService.PlatformOpenException.class,
                () -> platformOpenService.buildAuthorizationUrl("microsoft", "sess-1"));
    }

    @Test
    @DisplayName("Google auth URL requests drive.file scope only")
    void authUrlsUseRequiredScopes() {
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");

        String googleAuthUrl = platformOpenService.buildAuthorizationUrl("google", "sess-1");
        assertTrue(googleAuthUrl.contains("https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file"));
        assertTrue(googleAuthUrl.contains("access_type=offline"));
    }

    @Test
    @DisplayName("With sandbox credentials, token encrypts at rest and DOCX uploads to Google Drive Acklet folder")
    void sandboxOneDriveUploadDocxTextMatches() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getGoogle().setDriveApiBaseUrl("http://127.0.0.1:" + port);

        MockMultipartFile txtFile = new MockMultipartFile("files", "notes.txt", "text/plain",
                "Acklet Quarterly Report\nRevenue grew cleanly in Q4.\nAll metrics verified.".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("docx");

        BatchJob job = jobService.createJob(new MockMultipartFile[]{txtFile}, opts);
        String outFileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            BatchJob current = jobService.getJob(job.getJobId());
            if (current.getStatus() == ConversionStatus.COMPLETED) break;
            Thread.sleep(50);
        }
        BatchJob completed = jobService.getJob(job.getJobId());
        assertEquals(ConversionStatus.COMPLETED, completed.getStatus());

        String rawSecretToken = "sandbox-gd-access-token-do-not-log";
        tokenStore.storeToken("sess-gd-enc-1", "google", rawSecretToken, 3600);
        String encryptedAtRest = tokenStore.getEncryptedTokenForSession("sess-gd-enc-1", "google");
        assertNotNull(encryptedAtRest);
        assertFalse(encryptedAtRest.contains(rawSecretToken), "Token must be encrypted at rest");

        PlatformOpenService.OpenResult result = platformOpenService.openConvertedFile(
                "google", "sess-gd-enc-1", job.getJobId(), outFileId, "gdocs", true);

        assertFalse(result.needsAuth());
        assertEquals("https://docs.google.com/document/d/SANDBOX_GDOC_1/edit", result.url());

        byte[] downloadedBytes = mockMvc.perform(get("/api/file-converter/jobs/{id}/files/{fileId}", job.getJobId(), outFileId))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        String downloadedSha = java.util.HexFormat.of().formatHex(
                java.security.MessageDigest.getInstance("SHA-256").digest(downloadedBytes));
        assertEquals(completed.getFiles().get(0).getOutputSha256(), downloadedSha);
        assertEquals(result.outputSha256(), downloadedSha);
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
        assertTrue(uploadedGoogleDriveBody.get().contains("\"parents\":[\"gd-folder-1\"]"));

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
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");

        PlatformOpenService.PlatformOpenException ex = assertThrows(
                PlatformOpenService.PlatformOpenException.class,
                () -> platformOpenService.openConvertedFile("google", "sess-1", "job-1", "file-1", "gdocs", false)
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

    @Test
    @DisplayName("Google OAuth session persists for 7 days and silently refreshes expired access tokens without re-login")
    void sevenDaySessionPersistsRefreshTokenAndSilentlyRefreshesExpiredAccessToken() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getGoogle().setTokenUrl("http://127.0.0.1:" + port + "/oauth2/token");
        properties.getPlatforms().getGoogle().setDriveApiBaseUrl("http://127.0.0.1:" + port);

        // Session cookie is issued with 7-day Max-Age (604800 seconds)
        String setCookieHeader = mockMvc.perform(get("/api/file-converter/platforms/status"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getHeader("Set-Cookie");
        assertNotNull(setCookieHeader);
        assertTrue(setCookieHeader.contains("ACKLET_FC_SESSION="));
        assertTrue(setCookieHeader.contains("Max-Age=604800"));

        // First OAuth login exchanges code for access + refresh token stored for 7 days
        String authUrl = platformOpenService.buildAuthorizationUrl("google", "sess-7d");
        String stateParam = authUrl.substring(authUrl.indexOf("state=") + 6);
        String callbackSessionId = platformOpenService.handleOAuthCallback("google", "auth-code-1", stateParam);
        assertEquals("sess-7d", callbackSessionId);
        assertTrue(tokenStore.hasValidToken("sess-7d", "google"));

        PlatformTokenStore.TokenRecord initialRecord = tokenStore.getTokenRecord("sess-7d", "google");
        assertNotNull(initialRecord);
        assertEquals("initial-google-access-token", initialRecord.accessToken());
        assertEquals("sandbox-google-refresh-token", initialRecord.refreshToken());
        assertTrue(initialRecord.sessionExpiresAt().isAfter(Instant.now().plus(6, ChronoUnit.DAYS)));

        // Simulate expired 1-hour access token on a subsequent conversion later in the week
        tokenStore.expireAccessTokenForTesting("sess-7d", "google");
        assertTrue(tokenStore.hasValidToken("sess-7d", "google"),
                "Session with valid refresh_token must remain connected during 7-day window");

        MockMultipartFile txtFile = new MockMultipartFile("files", "weekly.txt", "text/plain",
                "Weekly silent refresh test.".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("docx");
        BatchJob job = jobService.createJob(new MockMultipartFile[]{txtFile}, opts);
        String outFileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            if (jobService.getJob(job.getJobId()).getStatus() == ConversionStatus.COMPLETED) break;
            Thread.sleep(50);
        }

        PlatformOpenService.OpenResult result = platformOpenService.openConvertedFile(
                "google", "sess-7d", job.getJobId(), outFileId, "gdocs", true);

        assertFalse(result.needsAuth(), "Expired access token must be silently refreshed instead of asking user to sign in again");
        assertEquals("https://docs.google.com/document/d/SANDBOX_GDOC_1/edit", result.url());
        assertTrue(lastTokenRequestBody.get().contains("grant_type=refresh_token"));
        assertTrue(lastTokenRequestBody.get().contains("refresh_token=sandbox-google-refresh-token"));
        assertEquals("Bearer refreshed-google-access-token", uploadedGoogleAuthHeader.get());

        PlatformTokenStore.TokenRecord refreshedRecord = tokenStore.getTokenRecord("sess-7d", "google");
        assertNotNull(refreshedRecord);
        assertEquals("refreshed-google-access-token", refreshedRecord.accessToken());
        assertEquals("sandbox-google-refresh-token", refreshedRecord.refreshToken(),
                "Refresh token must be preserved when Google omits it on refresh responses");
    }

    @Test
    @DisplayName("Opening converted ODS in Google Sheets bridges to native XLSX without formula parse errors while preserving raw download SHA-256")
    void openingConvertedOdsInGoogleSheetsBridgesCleanlyFromActualOdsOutput() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getGoogle().setDriveApiBaseUrl("http://127.0.0.1:" + port);

        byte[] xlsxBytes = Files.readAllBytes(Path.of("src/test/resources/fixtures/multi_sheet_test.xlsx"));
        MockMultipartFile xlsxFile = new MockMultipartFile(
                "files",
                "multi_sheet_test.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes);
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("ods");

        BatchJob job = jobService.createJob(new MockMultipartFile[]{xlsxFile}, opts);
        String outFileId = job.getFiles().get(0).getFileId();

        long deadline = System.currentTimeMillis() + 45_000;
        while (System.currentTimeMillis() < deadline) {
            var st = jobService.getJob(job.getJobId()).getStatus();
            if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
            Thread.sleep(50);
        }
        BatchJob completed = jobService.getJob(job.getJobId());
        assertEquals(ConversionStatus.COMPLETED, completed.getStatus());

        var report = completed.getFiles().get(0).getCompatibilityReport();
        assertNotNull(report);
        assertNotEquals("validation_failed", report.preservationTier(),
                "Empty inlineStr cells must not trigger false validation_failed errors: " + report.dataIntegrityIssues());
        assertTrue(report.dataIntegrityIssues().isEmpty(), "Unexpected data issues: " + report.dataIntegrityIssues());

        byte[] downloadedOds = mockMvc.perform(get("/api/file-converter/jobs/{id}/files/{fileId}", job.getJobId(), outFileId))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        try (var zf = new java.util.zip.ZipFile(completed.getFiles().get(0).getOutputPath().toFile())) {
            String contentXml = new String(zf.getInputStream(zf.getEntry("content.xml")).readAllBytes(), StandardCharsets.UTF_8);
            assertTrue(contentXml.contains("xmlns:of=\"urn:oasis:names:tc:opendocument:xmlns:of:1.2\""),
                    "Generated ODS must declare OpenFormula xmlns:of namespace");
        }

        tokenStore.storeToken("sess-ods-gs-1", "google", "sandbox-gd-token", 3600);
        PlatformOpenService.OpenResult gsResult = platformOpenService.openConvertedFile(
                "google", "sess-ods-gs-1", job.getJobId(), outFileId, "gsheets", true);
        assertFalse(gsResult.needsAuth());
        String downloadedSha = java.util.HexFormat.of().formatHex(
                java.security.MessageDigest.getInstance("SHA-256").digest(downloadedOds));
        assertEquals(downloadedSha, gsResult.outputSha256());
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.google-apps.spreadsheet"));
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
                "Google Sheets import must receive native XLSX rebuilt from the converted ODS output");

        PlatformOpenService.OpenResult driveResult = platformOpenService.openConvertedFile(
                "google", "sess-ods-gs-1", job.getJobId(), outFileId, "gdrive", true);
        assertFalse(driveResult.needsAuth());
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.oasis.opendocument.spreadsheet"),
                "Raw Save to Google Drive must preserve the exact ODS file format");
    }

    @Test
    @DisplayName("XLS -> CSV and XLS -> TSV preserve clean emails/URLs on download and restore clickable hyperlinks, types, headers, and widths in Open in Google Sheets")
    void xlsToCsvAndTsvPreserveLinksTypesAndSheetsInOpenAndDownload() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getGoogle().setDriveApiBaseUrl("http://127.0.0.1:" + port);

        byte[] xlsBytes;
        try (var hwb = new org.apache.poi.hssf.usermodel.HSSFWorkbook();
             var baos = new java.io.ByteArrayOutputStream()) {
            var helper = hwb.getCreationHelper();
            var hdrFont = hwb.createFont();
            hdrFont.setBold(true);
            hdrFont.setFontName("Calibri");
            var hdrStyle = hwb.createCellStyle();
            hdrStyle.setFont(hdrFont);

            var numStyle = hwb.createCellStyle();
            numStyle.setDataFormat(hwb.createDataFormat().getFormat("#,##0"));
            var moneyStyle = hwb.createCellStyle();
            moneyStyle.setDataFormat(hwb.createDataFormat().getFormat("$#,##0.00"));
            var dateStyle = hwb.createCellStyle();
            dateStyle.setDataFormat(hwb.createDataFormat().getFormat("yyyy-mm-dd"));

            var dash = hwb.createSheet("Dashboard");
            dash.createRow(0).createCell(0).setCellValue("Company Test Dashboard");
            var mHdr = dash.createRow(2);
            mHdr.createCell(0).setCellValue("Region");
            mHdr.createCell(1).setCellValue("Revenue (USD)");
            var mRow = dash.createRow(3);
            mRow.createCell(0).setCellValue("North");
            var rev = mRow.createCell(1);
            rev.setCellValue(226855.22);
            rev.setCellStyle(moneyStyle);

            var emp = hwb.createSheet("Employees");
            String[] headers = {"Emp ID", "Name", "Email", "Joined", "Salary (INR)", "Profile Link", "Portal"};
            var r0 = emp.createRow(0);
            for (int c = 0; c < headers.length; c++) {
                var cell = r0.createCell(c);
                cell.setCellValue(headers[c]);
                cell.setCellStyle(hdrStyle);
            }
            var r1 = emp.createRow(1);
            r1.createCell(0).setCellValue("E1001");
            r1.createCell(1).setCellValue("Aarav Shah");

            var emailCell = r1.createCell(2);
            emailCell.setCellValue("aarav.shah@company.example");
            var mailLink = helper.createHyperlink(org.apache.poi.common.usermodel.HyperlinkType.EMAIL);
            mailLink.setAddress("mailto:aarav.shah@company.example");
            emailCell.setHyperlink(mailLink);

            var joinedCell = r1.createCell(3);
            joinedCell.setCellValue(java.time.LocalDate.of(2020, 9, 9));
            joinedCell.setCellStyle(dateStyle);

            var salCell = r1.createCell(4);
            salCell.setCellValue(2106009);
            salCell.setCellStyle(numStyle);

            var profCell = r1.createCell(5);
            profCell.setCellValue("https://company.example/people/1001");
            var urlLink = helper.createHyperlink(org.apache.poi.common.usermodel.HyperlinkType.URL);
            urlLink.setAddress("https://company.example/people/1001");
            profCell.setHyperlink(urlLink);

            var portalCell = r1.createCell(6);
            portalCell.setCellValue("Portal");
            var pLink = helper.createHyperlink(org.apache.poi.common.usermodel.HyperlinkType.URL);
            pLink.setAddress("https://acklet.dev");
            portalCell.setHyperlink(pLink);

            hwb.write(baos);
            xlsBytes = baos.toByteArray();
        }

        tokenStore.storeToken("sess-xls-delim", "google", "sandbox-gd-token", 3600);

        for (String tgt : List.of("csv", "tsv")) {
            MockMultipartFile xlsFile = new MockMultipartFile("files", "multi_sheet_test.xls", "application/vnd.ms-excel", xlsBytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat(tgt);

            BatchJob job = jobService.createJob(new MockMultipartFile[]{xlsFile}, opts);
            String outFileId = job.getFiles().get(0).getFileId();

            long deadline = System.currentTimeMillis() + 30_000;
            while (System.currentTimeMillis() < deadline) {
                var st = jobService.getJob(job.getJobId()).getStatus();
                if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
                Thread.sleep(50);
            }
            BatchJob completed = jobService.getJob(job.getJobId());
            assertEquals(ConversionStatus.COMPLETED, completed.getStatus());

            byte[] downloadedZip = mockMvc.perform(get("/api/file-converter/jobs/{id}/files/{fileId}", job.getJobId(), outFileId))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsByteArray();

            try (var zf = new java.util.zip.ZipFile(completed.getFiles().get(0).getOutputPath().toFile())) {
                String empTxt = new String(zf.getInputStream(zf.getEntry("Employees." + tgt)).readAllBytes(), StandardCharsets.UTF_8);
                assertTrue(empTxt.contains("aarav.shah@company.example"));
                assertFalse(empTxt.contains("(mailto:aarav.shah@company.example)"),
                        "Email cell must not duplicate mailto target in " + tgt.toUpperCase());
                assertTrue(empTxt.contains("https://company.example/people/1001"));
                assertTrue(empTxt.contains("Portal (https://acklet.dev)"));
            }

            // Rebuilt XLSX used by Open in Google Sheets & Preview must restore clickable hyperlinks, types, headers, and widths
            char delim = "tsv".equals(tgt) ? '\t' : ',';
            byte[] rebuiltXlsx = com.code.acklet.converter.engine.sheet.SpreadsheetWriter
                    .buildXlsxBytesFromDelimitedZip(downloadedZip, delim);
            assertNotNull(rebuiltXlsx);
            try (var outWb = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(rebuiltXlsx))) {
                assertEquals(2, outWb.getNumberOfSheets());
                var outDash = outWb.getSheet("Dashboard");
                assertEquals(226855.22, outDash.getRow(3).getCell(1).getNumericCellValue(), 0.01);

                var outEmp = outWb.getSheet("Employees");
                assertTrue(outEmp.getRow(0).getCell(0).getCellStyle().getFont().getBold());
                assertEquals("Calibri", outEmp.getRow(0).getCell(0).getCellStyle().getFont().getFontName());
                assertNotNull(outEmp.getPaneInformation(), "Tabular CSV/TSV sheet must freeze header row");

                var outEmail = outEmp.getRow(1).getCell(2);
                assertNotNull(outEmail.getHyperlink(), "Email column must restore clickable mailto link");
                assertEquals("mailto:aarav.shah@company.example", outEmail.getHyperlink().getAddress());

                var outSal = outEmp.getRow(1).getCell(4);
                assertEquals(org.apache.poi.ss.usermodel.CellType.NUMERIC, outSal.getCellType());
                assertEquals(2106009.0, outSal.getNumericCellValue(), 0.01);

                var outProf = outEmp.getRow(1).getCell(5);
                assertNotNull(outProf.getHyperlink(), "Profile Link URL must restore clickable hyperlink");
                assertEquals("https://company.example/people/1001", outProf.getHyperlink().getAddress());

                var outPortal = outEmp.getRow(1).getCell(6);
                assertEquals("Portal", outPortal.getStringCellValue());
                assertNotNull(outPortal.getHyperlink(), "Labeled link must restore clickable hyperlink");
                assertEquals("https://acklet.dev", outPortal.getHyperlink().getAddress());
            }

            // Open in Google Sheets uploads native XLSX matching the downloaded archive checksum
            PlatformOpenService.OpenResult gsResult = platformOpenService.openConvertedFile(
                    "google", "sess-xls-delim", job.getJobId(), outFileId, "gsheets", true);
            assertFalse(gsResult.needsAuth());
            String downloadedSha = java.util.HexFormat.of().formatHex(
                    java.security.MessageDigest.getInstance("SHA-256").digest(downloadedZip));
            assertEquals(downloadedSha, gsResult.outputSha256());
            assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.google-apps.spreadsheet"));
            assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        }

        // Single-sheet XLS -> CSV -> Open in Google Sheets also converts to XLSX with hyperlinks intact
        MockMultipartFile singleXls = new MockMultipartFile("files", "single.xls", "application/vnd.ms-excel", xlsBytes);
        ConversionOptions singleOpts = new ConversionOptions();
        singleOpts.setTargetFormat("csv");
        singleOpts.setSheetSelection("Employees");
        BatchJob singleJob = jobService.createJob(new MockMultipartFile[]{singleXls}, singleOpts);
        String singleFileId = singleJob.getFiles().get(0).getFileId();
        long singleDeadline = System.currentTimeMillis() + 30_000;
        while (System.currentTimeMillis() < singleDeadline) {
            var st = jobService.getJob(singleJob.getJobId()).getStatus();
            if (st == ConversionStatus.COMPLETED || st == ConversionStatus.FAILED) break;
            Thread.sleep(50);
        }
        assertEquals(ConversionStatus.COMPLETED, jobService.getJob(singleJob.getJobId()).getStatus());
        PlatformOpenService.OpenResult singleGs = platformOpenService.openConvertedFile(
                "google", "sess-xls-delim", singleJob.getJobId(), singleFileId, "gsheets", true);
        assertFalse(singleGs.needsAuth());
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
                "Single-sheet CSV opened in Google Sheets must also convert to XLSX to retain hyperlinks and formatting");
    }

    @Test
    void openUploadedBytesConvertsPptxToGoogleSlidesAndHandlesAuthAndEmptyFile() throws Exception {
        int port = sandboxServer.getAddress().getPort();
        properties.getPlatforms().getGoogle().setClientId("sandbox-g-client");
        properties.getPlatforms().getGoogle().setClientSecret("sandbox-g-secret");
        properties.getPlatforms().getGoogle().setDriveApiBaseUrl("http://127.0.0.1:" + port);

        byte[] pptxBytes = "fake-translated-pptx-bytes".getBytes(java.nio.charset.StandardCharsets.UTF_8);

        // Unauthenticated session asks for OAuth popup URL
        PlatformOpenService.OpenResult unauth = platformOpenService.openUploadedBytes(
                "google", "sess-new-upload", "gslides", "alankar_test_eng.pptx", null, pptxBytes, true);
        assertTrue(unauth.needsAuth());
        assertNotNull(unauth.authUrl());

        // Empty payload is rejected cleanly
        assertThrows(PlatformOpenService.PlatformOpenException.class, () ->
                platformOpenService.openUploadedBytes(
                        "google", "sess-new-upload", "gslides", "empty.pptx", null, new byte[0], true));

        // Authenticated session uploads directly and converts to Google Slides
        tokenStore.storeToken("sess-authed-upload", "google", "tok-upload", 3600L, "");
        PlatformOpenService.OpenResult ok = platformOpenService.openUploadedBytes(
                "google", "sess-authed-upload", "gslides", "alankar_test_eng.pptx", null, pptxBytes, true);
        assertFalse(ok.needsAuth());
        assertNotNull(ok.url());
        assertTrue(uploadedGoogleDriveBody.get().contains("application/vnd.google-apps.presentation"));
        assertTrue(uploadedGoogleDriveBody.get().contains("alankar_test_eng"));
    }
}
