package com.code.acklet.converter;

import com.code.acklet.converter.exception.*;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.jodconverter.core.DocumentConverter;
import org.jodconverter.core.office.OfficeException;
import org.jodconverter.core.office.OfficeManager;
import org.jodconverter.core.office.OfficeUtils;
import org.jodconverter.local.LocalConverter;
import org.jodconverter.local.office.LocalOfficeManager;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

/**
 * Production implementation of {@link ConverterService} utilizing JODConverter and LibreOffice.
 */
@Slf4j
@Service
public class JodConverterService implements ConverterService, FileConverterEngine {

    private final ConverterProperties properties;
    private final ConverterValidator validator;

    private OfficeManager officeManager;
    private DocumentConverter customConverter; // For testing or custom converter injection
    private volatile boolean available = false;
    private volatile boolean officeReady = false;
    private int restartAttempts = 0;
    private static final int MAX_RESTARTS = 3;

    private final Map<String, ConversionJob> jobs = new ConcurrentHashMap<>();
    private final ExecutorService asyncExecutor = Executors.newFixedThreadPool(
            Math.max(2, Runtime.getRuntime().availableProcessors()),
            r -> {
                Thread t = new Thread(r, "acklet-converter-worker");
                t.setDaemon(true);
                return t;
            }
    );

    private static final String DOWNLOAD_BASE_URL = "/api/v1/converter/download";

    public JodConverterService(ConverterProperties properties, ConverterValidator validator) {
        this.properties = properties;
        this.validator = validator;
    }

    /**
     * Allows tests to supply a mock or custom DocumentConverter.
     */
    public void setCustomConverter(DocumentConverter customConverter) {
        this.customConverter = customConverter;
        this.available = (customConverter != null);
        this.officeReady = (customConverter != null);
    }

    @PostConstruct
    public void initialize() {
        if (!properties.isEnabled()) {
            log.info("File converter engine is disabled in configuration.");
            return;
        }

        try {
            // Ensure temp directory exists
            Files.createDirectories(properties.resolveTempDirectory());

            LocalOfficeManager.Builder builder = LocalOfficeManager.builder()
                    .portNumbers(properties.getPortNumbers())
                    .processTimeout((long) properties.getTimeoutSeconds() * 1000L);

            String officeHome = resolveOfficeHome();
            if (officeHome != null && !officeHome.isBlank()) {
                builder.officeHome(officeHome);
                log.info("Using configured Office home directory: {}", officeHome);
            }

            this.officeManager = builder.install().build();
            this.officeManager.start();
            this.available = true;
            this.officeReady = runSmokeTest();
            log.info("JODConverter LocalOfficeManager started successfully (officeReady: {}).", this.officeReady);
        } catch (OfficeException e) {
            this.available = false;
            this.officeReady = false;
            log.warn("LibreOffice daemon was not started: {}. Local file conversion is offline until LibreOffice is installed. Run within Docker for headless LibreOffice.", e.getMessage());
        } catch (Exception e) {
            this.available = false;
            this.officeReady = false;
            log.warn("Could not initialize LocalOfficeManager: {}. Running in mock/standby mode.", e.getMessage());
        }
    }

    private String resolveOfficeHome() {
        if (properties.getLibreofficePath() != null && !properties.getLibreofficePath().isBlank()) {
            File f = new File(properties.getLibreofficePath());
            if (f.exists()) return f.getAbsolutePath();
        }
        String envPath = System.getenv("LIBREOFFICE_PATH");
        if (envPath != null && !envPath.isBlank()) {
            File f = new File(envPath);
            if (f.exists()) return f.getAbsolutePath();
        }
        // Standard Linux path
        File linuxPath = new File("/usr/lib/libreoffice");
        if (linuxPath.exists()) return linuxPath.getAbsolutePath();

        // Standard macOS path
        File macPath = new File("/Applications/LibreOffice.app/Contents");
        if (macPath.exists()) return macPath.getAbsolutePath();
        File macPathMacOS = new File("/Applications/LibreOffice.app/Contents/MacOS");
        if (macPathMacOS.exists()) return macPathMacOS.getAbsolutePath();

        return null;
    }

    /**
     * Executes a 1-line DOCX to PDF conversion smoke test to verify LibreOffice responsiveness.
     */
    private boolean runSmokeTest() {
        if (customConverter != null) return true;
        if (officeManager == null || !officeManager.isRunning()) return false;

        Path smokeDocx = null;
        Path smokePdf = null;
        try {
            Path tempDir = properties.resolveTempDirectory();
            smokeDocx = Files.createTempFile(tempDir, "smoke-", ".docx");
            smokePdf = Files.createTempFile(tempDir, "smoke-", ".pdf");

            try (XWPFDocument doc = new XWPFDocument();
                 java.io.OutputStream out = Files.newOutputStream(smokeDocx)) {
                XWPFParagraph p = doc.createParagraph();
                p.createRun().setText("Smoke test");
                doc.write(out);
            }

            DocumentConverter converter = getConverter();
            converter.convert(smokeDocx.toFile()).to(smokePdf.toFile()).execute();
            byte[] bytes = Files.readAllBytes(smokePdf);
            boolean valid = bytes.length >= 4 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F';
            if (valid) {
                log.info("Office engine startup smoke test passed ({} bytes generated).", bytes.length);
                return true;
            } else {
                log.warn("Office engine startup smoke test produced invalid output (missing %PDF- header).");
                return false;
            }
        } catch (Exception e) {
            log.warn("Office engine startup smoke test failed: {}", e.getMessage());
            return false;
        } finally {
            try {
                if (smokeDocx != null) Files.deleteIfExists(smokeDocx);
                if (smokePdf != null) Files.deleteIfExists(smokePdf);
            } catch (IOException ignored) {}
        }
    }

    /**
     * Supervisor: attempts to restart office manager with exponential backoff if it crashed.
     */
    public synchronized boolean restartOfficeManagerIfNeeded() {
        if (customConverter != null) return true;
        if (officeManager != null && officeManager.isRunning() && officeReady) return true;
        if (restartAttempts >= MAX_RESTARTS) {
            log.warn("Office manager restart limit ({}) reached. Remaining offline.", MAX_RESTARTS);
            return false;
        }
        restartAttempts++;
        long backoffMs = (long) Math.pow(2, restartAttempts) * 1000L;
        log.info("Attempting office manager restart #{} with backoff {}ms...", restartAttempts, backoffMs);
        try {
            Thread.sleep(Math.min(backoffMs, 5000L));
            if (officeManager != null) {
                OfficeUtils.stopQuietly(officeManager);
            }
            initialize();
            return isOfficeReady();
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            log.warn("Failed restarting office manager: {}", e.getMessage());
            return false;
        }
    }

    public boolean isOfficeReady() {
        return (customConverter != null) || (available && officeReady && officeManager != null && officeManager.isRunning());
    }

    @PreDestroy
    public void shutdown() {
        asyncExecutor.shutdown();
        try {
            if (!asyncExecutor.awaitTermination(5, TimeUnit.SECONDS)) {
                asyncExecutor.shutdownNow();
            }
        } catch (InterruptedException e) {
            asyncExecutor.shutdownNow();
            Thread.currentThread().interrupt();
        }

        if (this.officeManager != null && this.officeManager.isRunning()) {
            log.info("Stopping JODConverter LocalOfficeManager...");
            OfficeUtils.stopQuietly(this.officeManager);
        }
    }

    @Override
    public boolean isAvailable() {
        return isOfficeReady() || properties.isDevFallback();
    }

    @Override
    public List<ConversionFormat> getSupportedSourceFormats() {
        return Arrays.stream(ConversionFormat.values())
                .filter(f -> !f.getTargetExtensions().isEmpty())
                .toList();
    }

    @Override
    public List<ConversionFormat> getSupportedTargetFormats(String sourceExtension) {
        return ConversionFormat.fromExtension(sourceExtension)
                .map(ConversionFormat::getSupportedOutputs)
                .orElse(Collections.emptyList());
    }

    @Override
    public void convert(Path sourceFile, Path targetFile, String targetFormat, ConversionOptions options) throws Exception {
        String fileName = sourceFile.getFileName().toString();
        String ext = fileName.contains(".") ? fileName.substring(fileName.lastIndexOf('.') + 1) : "";
        ConversionFormat sourceFormat = ConversionFormat.fromExtension(ext).orElse(ConversionFormat.DOCX);
        ConversionFormat resolvedTarget = ConversionFormat.fromExtension(targetFormat).orElse(ConversionFormat.PDF);

        ConversionJob tempJob = ConversionJob.builder()
                .id(UUID.randomUUID().toString())
                .originalFileName(fileName)
                .sanitizedBaseName(fileName.contains(".") ? fileName.substring(0, fileName.lastIndexOf('.')) : fileName)
                .sourceFormat(sourceFormat)
                .targetFormat(resolvedTarget)
                .sourcePath(sourceFile)
                .targetPath(targetFile)
                .status(ConversionStatus.PROCESSING)
                .createdAt(Instant.now())
                .build();

        executeConversion(tempJob);

        if (tempJob.getStatus() != ConversionStatus.COMPLETED) {
            throw new ConversionFailedException(tempJob.getErrorMessage() != null ? tempJob.getErrorMessage() : "Conversion failed");
        }
    }

    @Override
    public ConversionResult convert(MultipartFile file, String targetFormat, Boolean forceAsync) {
        ConversionFormat sourceFormat = validator.validateRequest(file, targetFormat);
        ConversionFormat resolvedTarget = ConversionFormat.fromExtension(targetFormat)
                .orElseThrow(() -> new UnsupportedFormatException("Unsupported target format: " + targetFormat));

        if (!isAvailable()) {
            throw new EngineUnavailableException(
                    "Document conversion engine is currently unavailable.");
        }

        String rawOriginalName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document";
        String sanitizedName = validator.sanitizeFilename(rawOriginalName);
        String baseName = sanitizedName.contains(".")
                ? sanitizedName.substring(0, sanitizedName.lastIndexOf('.'))
                : sanitizedName;

        String jobId = UUID.randomUUID().toString();
        Path jobDir = properties.resolveTempDirectory().resolve(jobId);

        try {
            Files.createDirectories(jobDir);
            Path sourcePath = jobDir.resolve("source." + sourceFormat.getExtension());
            Path targetPath = jobDir.resolve(baseName + "." + resolvedTarget.getExtension());

            // Save uploaded bytes
            file.transferTo(sourcePath.toFile());

            ConversionJob job = ConversionJob.builder()
                    .id(jobId)
                    .originalFileName(rawOriginalName)
                    .sanitizedBaseName(baseName)
                    .sourceFormat(sourceFormat)
                    .targetFormat(resolvedTarget)
                    .jobDirectory(jobDir)
                    .sourcePath(sourcePath)
                    .targetPath(targetPath)
                    .sourceSizeBytes(file.getSize())
                    .status(ConversionStatus.PENDING)
                    .createdAt(Instant.now())
                    .build();

            jobs.put(jobId, job);

            boolean shouldRunAsync = Boolean.TRUE.equals(forceAsync)
                    || (forceAsync == null && file.getSize() >= properties.getAsyncThresholdBytes());

            if (shouldRunAsync) {
                // Submit to background thread
                job.setStatus(ConversionStatus.PROCESSING);
                asyncExecutor.submit(() -> executeConversion(job));
                return job.toResult(DOWNLOAD_BASE_URL);
            } else {
                // Run synchronously
                job.setStatus(ConversionStatus.PROCESSING);
                executeConversion(job);
                return job.toResult(DOWNLOAD_BASE_URL);
            }
        } catch (IOException e) {
            cleanupDirectory(jobDir);
            jobs.remove(jobId);
            throw new ConversionFailedException("Failed to persist input file for conversion: " + e.getMessage(), e);
        }
    }

    private void executeConversion(ConversionJob job) {
        log.info("Starting conversion for job {}: {} -> {}", job.getId(), job.getSourceFormat(), job.getTargetFormat());
        CompletableFuture<Void> conversionTask = null;
        try {
            boolean isPdfToDocx = job.getSourceFormat() == ConversionFormat.PDF
                    && job.getTargetFormat() == ConversionFormat.DOCX;

            if (isPdfToDocx) {
                convertPdfToDocx(job.getSourcePath(), job.getTargetPath());
            } else if (customConverter != null || (officeManager != null && officeManager.isRunning())) {
                DocumentConverter converter = getConverter();

                conversionTask = CompletableFuture.runAsync(() -> {
                    try {
                        converter.convert(job.getSourcePath().toFile())
                                .to(job.getTargetPath().toFile())
                                .execute();
                    } catch (OfficeException e) {
                        throw new CompletionException(e);
                    }
                }, asyncExecutor);

                // Enforce timeout
                conversionTask.get(properties.getTimeoutSeconds(), TimeUnit.SECONDS);
            } else if (properties.isDevFallback()) {
                log.info("Conversion daemon offline; executing dev engine for job {}", job.getId());
                executeDevDocumentConversion(job);
            } else {
                throw new EngineUnavailableException("This conversion is not available right now. Choose another format.");
            }

            File convertedFile = job.getTargetPath().toFile();
            if (!convertedFile.exists() || convertedFile.length() == 0) {
                throw new ConversionFailedException("Converted output file is empty or was not generated.");
            }

            job.setConvertedSizeBytes(convertedFile.length());
            job.setStatus(ConversionStatus.COMPLETED);
            job.setCompletedAt(Instant.now());
            log.info("Successfully completed job {} in {}ms ({} bytes)",
                    job.getId(), job.getDurationMs(), job.getConvertedSizeBytes());

        } catch (TimeoutException e) {
            if (conversionTask != null) conversionTask.cancel(true);
            log.error("Conversion job {} timed out after {}s", job.getId(), properties.getTimeoutSeconds());
            job.setStatus(ConversionStatus.TIMED_OUT);
            job.setCompletedAt(Instant.now());
            job.setErrorMessage(String.format("Conversion timed out after %d seconds.", properties.getTimeoutSeconds()));
        } catch (InterruptedException e) {
            if (conversionTask != null) conversionTask.cancel(true);
            Thread.currentThread().interrupt();
            log.warn("Conversion job {} was interrupted", job.getId());
            job.setStatus(ConversionStatus.FAILED);
            job.setCompletedAt(Instant.now());
            job.setErrorMessage("Conversion was interrupted.");
        } catch (Exception e) {
            Throwable cause = (e instanceof CompletionException && e.getCause() != null) ? e.getCause() : e;
            log.error("Conversion job {} failed: {}", job.getId(), cause.getMessage());
            job.setStatus(ConversionStatus.FAILED);
            job.setCompletedAt(Instant.now());
            job.setErrorMessage("Conversion failed: " + cause.getMessage());
        }
    }

    private void executeDevDocumentConversion(ConversionJob job) throws Exception {
        String targetExt = job.getTargetFormat().getExtension().toLowerCase();
        String srcExt = job.getSourceFormat() != null ? job.getSourceFormat().getExtension().toLowerCase() : "";

        if (("pptx".equals(srcExt) || "docx".equals(srcExt) || "odt".equals(srcExt) || "rtf".equals(srcExt))
                && ("pdf".equals(targetExt) || "odt".equals(targetExt) || "rtf".equals(targetExt) || "txt".equals(targetExt))) {
            com.code.acklet.converter.engine.TextDocumentEngine textEngine = new com.code.acklet.converter.engine.TextDocumentEngine();
            if (textEngine.supports(srcExt, targetExt)) {
                textEngine.convert(job.getSourcePath(), job.getTargetPath(), srcExt, targetExt, null, null);
                return;
            }
        }

        String textContent = extractTextFromDocument(job.getSourcePath(), srcExt);
        if (textContent == null || textContent.isBlank()) {
            throw new ConversionFailedException("We couldn't read enough text from this file to convert it.");
        }

        if ("pdf".equals(targetExt)) {
            com.code.acklet.converter.engine.TextDocumentEngine textEngine = new com.code.acklet.converter.engine.TextDocumentEngine();
            Path tempTxt = Files.createTempFile("dev-conv-", ".txt");
            try {
                Files.writeString(tempTxt, textContent, java.nio.charset.StandardCharsets.UTF_8);
                textEngine.convertTextToPdf(tempTxt, job.getTargetPath());
            } finally {
                Files.deleteIfExists(tempTxt);
            }
        } else if ("docx".equals(targetExt)) {
            if ("pdf".equals(srcExt)) {
                convertPdfToDocx(job.getSourcePath(), job.getTargetPath());
                return;
            }
            try (org.apache.poi.xwpf.usermodel.XWPFDocument docx = new org.apache.poi.xwpf.usermodel.XWPFDocument();
                 java.io.OutputStream out = Files.newOutputStream(job.getTargetPath())) {
                String[] lines = textContent.split("\r?\n");
                for (String line : lines) {
                    if (!line.isBlank()) {
                        org.apache.poi.xwpf.usermodel.XWPFParagraph p = docx.createParagraph();
                        org.apache.poi.xwpf.usermodel.XWPFRun r = p.createRun();
                        r.setText(line);
                        r.setFontFamily("Calibri");
                        r.setFontSize(11);
                    }
                }
                docx.write(out);
            }
        } else {
            Files.writeString(job.getTargetPath(), textContent, java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    private String extractTextFromDocument(Path source, String ext) {
        try {
            if ("docx".equals(ext) || "doc".equals(ext)) {
                try (InputStream is = Files.newInputStream(source);
                     org.apache.poi.xwpf.usermodel.XWPFDocument docx = new org.apache.poi.xwpf.usermodel.XWPFDocument(is);
                     org.apache.poi.xwpf.extractor.XWPFWordExtractor extractor = new org.apache.poi.xwpf.extractor.XWPFWordExtractor(docx)) {
                    return extractor.getText();
                }
            } else if ("pptx".equals(ext) || "ppt".equals(ext)) {
                try (InputStream is = Files.newInputStream(source);
                     org.apache.poi.xslf.usermodel.XMLSlideShow ppt = new org.apache.poi.xslf.usermodel.XMLSlideShow(is)) {
                    StringBuilder sb = new StringBuilder();
                    for (var slide : ppt.getSlides()) {
                        for (var shape : slide.getShapes()) {
                            if (shape instanceof org.apache.poi.xslf.usermodel.XSLFTextShape ts) {
                                sb.append(ts.getText()).append("\n");
                            }
                        }
                    }
                    return sb.toString();
                }
            } else if ("xlsx".equals(ext) || "xls".equals(ext)) {
                try (InputStream is = Files.newInputStream(source);
                     org.apache.poi.ss.usermodel.Workbook wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(is)) {
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < wb.getNumberOfSheets(); i++) {
                        org.apache.poi.ss.usermodel.Sheet s = wb.getSheetAt(i);
                        for (org.apache.poi.ss.usermodel.Row r : s) {
                            for (org.apache.poi.ss.usermodel.Cell c : r) {
                                sb.append(c.toString()).append("\t");
                            }
                            sb.append("\n");
                        }
                    }
                    return sb.toString();
                }
            } else if ("odt".equals(ext)) {
                try (java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(Files.newInputStream(source))) {
                    java.util.zip.ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        if ("content.xml".equals(entry.getName()) || "word/document.xml".equals(entry.getName())) {
                            String xml = new String(zis.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                            return xml.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
                        }
                    }
                }
                return "";
            } else if ("rtf".equals(ext)) {
                String rtf = Files.readString(source, java.nio.charset.StandardCharsets.ISO_8859_1);
                return rtf.replaceAll("\\\\[a-zA-Z]+(-?\\d+)? ?", " ")
                        .replaceAll("[{}]", "")
                        .replaceAll("\\s+", " ").trim();
            } else {
                return Files.readString(source, java.nio.charset.StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            log.debug("Could not extract text from {}: {}", source, e.getMessage());
            return "";
        }
    }

    private void convertPdfToDocx(Path sourcePdf, Path targetDocx) throws IOException {
        try (org.apache.pdfbox.pdmodel.PDDocument pdfDoc = org.apache.pdfbox.Loader.loadPDF(sourcePdf.toFile());
             org.apache.poi.xwpf.usermodel.XWPFDocument docx = new org.apache.poi.xwpf.usermodel.XWPFDocument();
             java.io.OutputStream out = Files.newOutputStream(targetDocx)) {

            org.apache.pdfbox.text.PDFTextStripper textStripper = new org.apache.pdfbox.text.PDFTextStripper();
            textStripper.setSortByPosition(true);
            int numPages = pdfDoc.getNumberOfPages();

            for (int page = 1; page <= numPages; page++) {
                textStripper.setStartPage(page);
                textStripper.setEndPage(page);
                String pageText = textStripper.getText(pdfDoc);

                if (page > 1) {
                    org.apache.poi.xwpf.usermodel.XWPFParagraph pageBreakPara = docx.createParagraph();
                    pageBreakPara.setPageBreak(true);
                }

                if (pageText != null && !pageText.isBlank()) {
                    String[] lines = pageText.split("\r?\n");
                    for (String line : lines) {
                        String trimmed = line.trim();
                        if (!trimmed.isEmpty()) {
                            org.apache.poi.xwpf.usermodel.XWPFParagraph p = docx.createParagraph();
                            org.apache.poi.xwpf.usermodel.XWPFRun r = p.createRun();
                            r.setText(trimmed);
                            r.setFontFamily("Calibri");
                            r.setFontSize(11);
                        }
                    }
                }
            }

            docx.write(out);
        }
    }

    private DocumentConverter getConverter() {
        if (customConverter != null) {
            return customConverter;
        }
        if (officeManager == null || !officeManager.isRunning()) {
            throw new EngineUnavailableException("LibreOffice manager is not running.");
        }
        return LocalConverter.make(officeManager);
    }

    @Override
    public ConversionResult getJobStatus(String jobId) {
        ConversionJob job = jobs.get(jobId);
        if (job == null) {
            throw new JobNotFoundException("Conversion job with ID '" + jobId + "' was not found or has expired.");
        }
        return job.toResult(DOWNLOAD_BASE_URL);
    }

    @Override
    public Resource downloadConvertedFile(String jobId) {
        ConversionJob job = jobs.get(jobId);
        if (job == null) {
            throw new JobNotFoundException("Conversion job with ID '" + jobId + "' was not found or has expired.");
        }

        if (job.getStatus() != ConversionStatus.COMPLETED) {
            throw new ConversionFailedException("Conversion job is not completed yet (current status: " + job.getStatus() + ").");
        }

        Path targetPath = job.getTargetPath();
        if (targetPath == null || !Files.exists(targetPath)) {
            throw new JobNotFoundException("Converted file on disk no longer exists.");
        }

        return new FileSystemResource(targetPath);
    }

    @Override
    public String getConvertedFileName(String jobId) {
        ConversionJob job = jobs.get(jobId);
        if (job == null) {
            throw new JobNotFoundException("Conversion job with ID '" + jobId + "' was not found.");
        }
        return job.getSanitizedBaseName() + "." + job.getTargetFormat().getExtension();
    }

    @Override
    public String getConvertedContentType(String jobId) {
        ConversionJob job = jobs.get(jobId);
        if (job == null) {
            return "application/octet-stream";
        }
        return job.getTargetFormat().getMimeType();
    }

    @Override
    @Scheduled(cron = "${app.converter.cleanup-cron:0 */15 * * * *}")
    public void cleanupOldJobs() {
        Instant cutoff = Instant.now().minus(Duration.ofMinutes(properties.getJobTtlMinutes()));
        log.debug("Running scheduled file conversion cleanup for jobs completed before {}", cutoff);

        Iterator<Map.Entry<String, ConversionJob>> it = jobs.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, ConversionJob> entry = it.next();
            ConversionJob job = entry.getValue();

            boolean isOld = job.getCompletedAt() != null && job.getCompletedAt().isBefore(cutoff);
            boolean isAbandoned = job.getStatus() == ConversionStatus.PENDING && job.getCreatedAt().isBefore(cutoff);

            if (isOld || isAbandoned) {
                log.info("Cleaning up expired conversion job {}", job.getId());
                cleanupDirectory(job.getJobDirectory());
                it.remove();
            }
        }

        // Cleanup orphaned directories in tempDir
        Path baseTemp = properties.resolveTempDirectory();
        if (Files.exists(baseTemp)) {
            try (DirectoryStream<Path> stream = Files.newDirectoryStream(baseTemp)) {
                for (Path dir : stream) {
                    if (Files.isDirectory(dir) && !jobs.containsKey(dir.getFileName().toString())) {
                        try {
                            BasicFileAttributes attrs = Files.readAttributes(dir, BasicFileAttributes.class);
                            if (attrs.creationTime().toInstant().isBefore(cutoff)) {
                                cleanupDirectory(dir);
                            }
                        } catch (IOException ignored) {}
                    }
                }
            } catch (IOException e) {
                log.warn("Error scanning temp directory for orphaned files: {}", e.getMessage());
            }
        }
    }

    private void cleanupDirectory(Path dir) {
        if (dir == null || !Files.exists(dir)) {
            return;
        }
        try {
            Files.walkFileTree(dir, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                    Files.deleteIfExists(file);
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult postVisitDirectory(Path d, IOException exc) throws IOException {
                    Files.deleteIfExists(d);
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException e) {
            log.warn("Could not delete directory {}: {}", dir, e.getMessage());
        }
    }
}

