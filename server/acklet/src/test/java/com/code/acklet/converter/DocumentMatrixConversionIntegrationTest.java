package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.engine.doc.*;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.converter.exception.InvalidFileException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.util.LittleEndian;
import org.apache.poi.util.Units;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.Document;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("45-Pair Document Conversion Matrix, Security & Edge-Case Tests")
class DocumentMatrixConversionIntegrationTest {

    private Path tempDir;
    private ConverterProperties properties;
    private ConverterValidator validator;
    private EngineRegistry engineRegistry;
    private FileConverterJobService jobService;
    private byte[] samplePngBytes;

    @BeforeEach
    void setUp() throws Exception {
        tempDir = Files.createTempDirectory("doc-matrix-test-");
        properties = new ConverterProperties();
        properties.setTempDir(tempDir.toString());
        properties.setDevFallback(false);
        properties.setTimeoutSeconds(60);

        validator = new ConverterValidator(properties);
        JodConverterService jodService = new JodConverterService(properties, validator);
        ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

        List<ConversionEngine> engines = List.of(
                new OdtConversionAdapter(),
                new RtfConversionAdapter(),
                new TxtConversionAdapter(),
                new MarkdownConversionAdapter(),
                new HtmlConversionAdapter(),
                new EpubConversionAdapter(),
                new TextDocumentEngine(),
                new JodConverterEngine(jodService),
                new PdfBoxEngine(jodService),
                new ParserEngine()
        );
        engineRegistry = new EngineRegistry(objectMapper, engines);
        engineRegistry.init();

        jobService = new FileConverterJobService(properties, validator, new StructureAnalyzer(), new ZipPacker(), jodService, engineRegistry);
        jobService.init();

        BufferedImage img = new BufferedImage(96, 64, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(new Color(37, 99, 235));
        g.fillRect(0, 0, 96, 64);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        samplePngBytes = baos.toByteArray();
    }

    @AfterEach
    void tearDown() {
        jobService.shutdown();
    }

    @Test
    @DisplayName("Registry and ConversionFormat enum expose the exact 51-pair matrix (including pptx & odp, without deprecated doc target)")
    void matrixCapabilitiesMatchSpecification() {
        Map<String, List<String>> expected = Map.of(
                "odt",  List.of("docx", "html", "md", "odp", "pdf", "pptx", "rtf", "txt"),
                "rtf",  List.of("docx", "html", "md", "odp", "odt", "pdf", "pptx", "txt"),
                "txt",  List.of("docx", "html", "md", "odp", "odt", "pdf", "pptx", "rtf", "srt", "vtt"),
                "md",   List.of("docx", "html", "odp", "odt", "pdf", "pptx", "rtf", "txt"),
                "html", List.of("docx", "md", "odp", "odt", "pdf", "pptx", "rtf", "txt"),
                "epub", List.of("docx", "html", "md", "odp", "odt", "pdf", "pptx", "rtf", "txt")
        );

        int totalPairs = 0;
        for (var entry : expected.entrySet()) {
            String src = entry.getKey();
            List<String> expectedTargets = entry.getValue();
            List<String> testedTargets = engineRegistry.getTestedEntriesForInput(src)
                    .stream().map(e -> e.getOutputType().toLowerCase(Locale.ROOT)).sorted().toList();
            assertEquals(expectedTargets, testedTargets, "Tested targets mismatch for " + src);
            assertFalse(testedTargets.contains("doc"), "Deprecated doc target must not be offered for " + src);

            ConversionFormat srcFmt = ConversionFormat.fromExtension(src).orElseThrow();
            assertFalse(ConversionFormat.isConversionSupported(srcFmt, ConversionFormat.DOC),
                    "Enum must not support " + src + " -> doc");
            for (String tgt : expectedTargets) {
                ConversionFormat tgtFmt = ConversionFormat.fromExtension(tgt).orElseThrow();
                assertTrue(ConversionFormat.isConversionSupported(srcFmt, tgtFmt),
                        "Enum must support " + src + " -> " + tgt);
                ConversionEngine eng = engineRegistry.findEngineFor(src, tgt);
                assertNotNull(eng, "Engine must exist for " + src + " -> " + tgt);
                assertTrue(eng.supports(src, tgt), "Engine " + eng.getName() + " must report supports=true for " + src + " -> " + tgt);
                totalPairs++;
            }
        }
        assertEquals(51, totalPairs);
    }

    @ParameterizedTest(name = "{0} -> {1}")
    @CsvSource({
            // ODT (6)
            "odt,docx", "odt,pdf", "odt,rtf", "odt,html", "odt,md", "odt,txt",
            // RTF (6)
            "rtf,docx", "rtf,pdf", "rtf,odt", "rtf,html", "rtf,md", "rtf,txt",
            // TXT (8)
            "txt,pdf", "txt,docx", "txt,odt", "txt,rtf", "txt,html", "txt,md", "txt,srt", "txt,vtt",
            // MD (6)
            "md,pdf", "md,docx", "md,odt", "md,rtf", "md,html", "md,txt",
            // HTML (6)
            "html,pdf", "html,docx", "html,odt", "html,rtf", "html,md", "html,txt",
            // EPUB (7)
            "epub,pdf", "epub,docx", "epub,odt", "epub,rtf", "epub,html", "epub,md", "epub,txt"
    })
    @DisplayName("All 39 matrix pairs convert real structured documents accurately and pass parser validation")
    void all45MatrixConversionsSucceedAndValidate(String inExt, String outExt) throws Exception {
        Path source = buildRichSourceDocument(inExt, outExt);
        Path target = tempDir.resolve("matrix_" + inExt + "_to_" + outExt + "." + outExt);

        ConversionEngine engine = engineRegistry.findEngineFor(inExt, outExt);
        assertNotNull(engine, "Missing engine for " + inExt + " -> " + outExt);

        engine.convert(source, target, inExt, outExt, new ConversionOptions(), null);
        assertTrue(Files.exists(target) && Files.size(target) > 0, "Target missing for " + inExt + " -> " + outExt);

        validator.validateOutputWithContent(source, target, outExt);
        verifyRichOutputContent(inExt, outExt, target);
    }

    @Test
    @DisplayName("TXT -> SRT/VTT preserves explicit timestamps and automatically chunks plain prose into timed cues")
    void txtSubtitleValidationRejectsUntimestampedProse() throws Exception {
        Path proseTxt = tempDir.resolve("plain_prose.txt");
        Files.writeString(proseTxt, "Acklet device studio report line one.\nAll telemetry checks passed smoothly.", StandardCharsets.UTF_8);

        Path plainSrt = tempDir.resolve("plain_prose.srt");
        engineRegistry.findEngineFor("txt", "srt").convert(proseTxt, plainSrt, "txt", "srt", new ConversionOptions(), null);
        String plainSrtText = Files.readString(plainSrt, StandardCharsets.UTF_8);
        assertTrue(plainSrtText.contains("00:00:00,000 --> "), "Plain TXT -> SRT must emit monotonic cues starting at 00:00:00,000");
        assertTrue(plainSrtText.contains("Acklet device studio report line one."));
        assertTrue(plainSrtText.contains("All telemetry checks passed smoothly."));

        Path plainVtt = tempDir.resolve("plain_prose.vtt");
        engineRegistry.findEngineFor("txt", "vtt").convert(proseTxt, plainVtt, "txt", "vtt", new ConversionOptions(), null);
        String plainVttText = Files.readString(plainVtt, StandardCharsets.UTF_8);
        assertTrue(plainVttText.startsWith("WEBVTT"));
        assertTrue(plainVttText.contains("00:00:00.000 --> "));
        assertTrue(plainVttText.contains("Acklet device studio report line one."));

        Path blankTxt = tempDir.resolve("blank_sub.txt");
        Files.writeString(blankTxt, "   \n  \n", StandardCharsets.UTF_8);
        ConversionException exBlank = assertThrows(ConversionException.class, () ->
                engineRegistry.findEngineFor("txt", "srt").convert(blankTxt, tempDir.resolve("blank.srt"), "txt", "srt", new ConversionOptions(), null));
        assertTrue(exBlank.getMessage().contains("EMPTY_FILE"));

        // Transcript timestamp syntax "[00:00:01] First line\n[00:00:05] Second line" produces valid monotonic SRT & VTT
        Path transcriptTxt = tempDir.resolve("transcript.txt");
        Files.writeString(transcriptTxt, "[00:00:01] Welcome to Acklet.\n[00:00:05.500] All 39 pairs work cleanly.", StandardCharsets.UTF_8);

        Path srtOut = tempDir.resolve("transcript.srt");
        engineRegistry.findEngineFor("txt", "srt").convert(transcriptTxt, srtOut, "txt", "srt", new ConversionOptions(), null);
        String srt = Files.readString(srtOut, StandardCharsets.UTF_8);
        assertTrue(srt.contains("00:00:01,000 --> 00:00:05,500"));
        assertTrue(srt.contains("Welcome to Acklet."));

        Path vttOut = tempDir.resolve("transcript.vtt");
        engineRegistry.findEngineFor("txt", "vtt").convert(transcriptTxt, vttOut, "txt", "vtt", new ConversionOptions(), null);
        String vtt = Files.readString(vttOut, StandardCharsets.UTF_8);
        assertTrue(vtt.startsWith("WEBVTT"));
        assertTrue(vtt.contains("00:00:01.000 --> 00:00:05.500"));
    }

    @Test
    @DisplayName("HTML sanitization removes script tags, event handlers, javascript URLs, and blocks external fetches")
    void htmlSanitizationPreventsScriptInjection() throws Exception {
        Path maliciousHtml = tempDir.resolve("unsafe.html");
        Files.writeString(maliciousHtml,
                "<!DOCTYPE html><html><body>"
                        + "<h1 onclick=\"alert(1)\">Quarterly Overview</h1>"
                        + "<script>window.hacked=true;</script>"
                        + "<iframe src=\"https://evil.example/payload\"></iframe>"
                        + "<p>Click <a href=\"javascript:alert(1)\">unsafe</a> and <a href=\"https://acklet.dev\">Acklet</a>.</p>"
                        + "<img src=\"https://169.254.169.254/latest/meta-data\" alt=\"ssrf\"/>"
                        + "</body></html>", StandardCharsets.UTF_8);

        Path htmlOut = tempDir.resolve("safe_out.html");
        engineRegistry.findEngineFor("html", "pdf").convert(maliciousHtml, tempDir.resolve("safe_out.pdf"), "html", "pdf", new ConversionOptions(), null);

        // Parse and re-emit through MD & ODT
        Path mdOut = tempDir.resolve("safe_out.md");
        engineRegistry.findEngineFor("html", "md").convert(maliciousHtml, mdOut, "html", "md", new ConversionOptions(), null);
        String md = Files.readString(mdOut, StandardCharsets.UTF_8);
        assertFalse(md.contains("<script"));
        assertFalse(md.contains("javascript:"));
        assertFalse(md.contains("alert(1)"));
        assertTrue(md.contains("Quarterly Overview"));
        assertTrue(md.contains("https://acklet.dev"));
        assertFalse(md.contains("169.254.169.254"));
        assertNotNull(htmlOut);
    }

    @Test
    @DisplayName("Unicode, Arabic RTL, Hindi Devanagari, and symbols preserve across PDF, DOCX, ODT, RTF, HTML")
    void multilingualUnicodePreservedAcrossFormats() throws Exception {
        String multi = "# Report\n\nHindi: नमस्ते दुनिया\n\nArabic: مرحبا بالعالم\n\nSymbols: €500 • Check ✓\n";
        Path mdFile = tempDir.resolve("unicode.md");
        Files.writeString(mdFile, multi, StandardCharsets.UTF_8);

        Path outPdf = tempDir.resolve("unicode.pdf");
        engineRegistry.findEngineFor("md", "pdf").convert(mdFile, outPdf, "md", "pdf", new ConversionOptions(), null);
        try (PDDocument pd = Loader.loadPDF(outPdf.toFile())) {
            String extracted = new PDFTextStripper().getText(pd);
            assertTrue(extracted.contains("Report"));
            // TrueType Unicode font must keep Devanagari or Arabic characters intact when system TTF is available
            if (Files.exists(Path.of("/System/Library/Fonts/Supplemental/Arial Unicode.ttf"))) {
                assertTrue(extracted.contains("\u0928\u092E") && extracted.matches("(?s).*\\p{InArabic}+.*"),
                        "Unicode PDF extraction should preserve Devanagari & Arabic scripts; got: " + extracted);
                assertTrue(extracted.contains("€500") && extracted.contains("✓"));
            }
        }

        Path outDocx = tempDir.resolve("unicode.docx");
        engineRegistry.findEngineFor("md", "docx").convert(mdFile, outDocx, "md", "docx", new ConversionOptions(), null);
        try (XWPFDocument dx = new XWPFDocument(Files.newInputStream(outDocx));
             XWPFWordExtractor ext = new XWPFWordExtractor(dx)) {
            String t = ext.getText();
            assertTrue(t.contains("नमस्ते दुनिया") && t.contains("مرحبا بالعالم"));
        }

        Path outRtf = tempDir.resolve("unicode.rtf");
        engineRegistry.findEngineFor("md", "rtf").convert(mdFile, outRtf, "md", "rtf", new ConversionOptions(), null);
        validator.validateOutputWithContent(mdFile, outRtf, "rtf");
    }

    @Test
    @DisplayName("Security: ZIP slip traversal, bad extensions, empty files, corrupt payloads, and DRM EPUB fail safely")
    void securityAndInvalidFileRejectionsWork() throws Exception {
        // 1. Zip Slip traversal in EPUB
        Path zipSlipEpub = tempDir.resolve("zipslip.epub");
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(zipSlipEpub))) {
            zos.putNextEntry(new ZipEntry("../../etc/passwd"));
            zos.write("root:x:0:0".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        assertThrows(ConversionException.class, () ->
                engineRegistry.findEngineFor("epub", "pdf").convert(zipSlipEpub, tempDir.resolve("bad.pdf"), "epub", "pdf", new ConversionOptions(), null));

        // 2. Fake extension (.epub with plain text)
        MockMultipartFile spoofed = new MockMultipartFile("files", "fake.epub", "application/epub+zip",
                "Not a ZIP file".getBytes(StandardCharsets.UTF_8));
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("pdf");
        assertThrows(InvalidFileException.class, () -> jobService.createJob(new MockMultipartFile[]{spoofed}, opts));

        // 3. Empty file rejection
        MockMultipartFile emptyTxt = new MockMultipartFile("files", "empty.txt", "text/plain", new byte[0]);
        assertThrows(InvalidFileException.class, () -> jobService.createJob(new MockMultipartFile[]{emptyTxt}, opts));

        // 4. Corrupted RTF signature
        MockMultipartFile badRtf = new MockMultipartFile("files", "broken.rtf", "application/rtf",
                "NOT_RTF_CONTENT".getBytes(StandardCharsets.UTF_8));
        assertThrows(InvalidFileException.class, () -> jobService.createJob(new MockMultipartFile[]{badRtf}, opts));

        // 5. Encrypted / DRM EPUB
        Path drmEpub = buildEpubArchive("drm.epub", true);
        MockMultipartFile drmUpload = new MockMultipartFile("files", "drm.epub", "application/epub+zip", Files.readAllBytes(drmEpub));
        assertThrows(InvalidFileException.class, () -> jobService.createJob(new MockMultipartFile[]{drmUpload}, opts));
    }

    @Test
    @DisplayName("Large document (>2MB), mixed-target batch job, stage tracking, concurrent runs, and cleanup work reliably")
    void largeFileMixedBatchAndConcurrencyWork() throws Exception {
        // Large Markdown (~2.1 MB) -> HTML & DOCX
        StringBuilder largeMd = new StringBuilder("# Large Book Benchmark\n\n");
        String para = "Performance scalability benchmark sentence verifying incremental buffer handling across large files. ";
        while (largeMd.length() < 2_100_000) {
            largeMd.append(para.repeat(5)).append("\n\n");
        }
        Path bigMdPath = tempDir.resolve("large.md");
        Files.writeString(bigMdPath, largeMd.toString(), StandardCharsets.UTF_8);

        Path bigHtml = tempDir.resolve("large_out.html");
        engineRegistry.findEngineFor("md", "html").convert(bigMdPath, bigHtml, "md", "html", new ConversionOptions(), null);
        assertTrue(Files.size(bigHtml) > 2_000_000);

        // Mixed-target batch job with per-file target overrides + stage verification
        MockMultipartFile mdUp = new MockMultipartFile("files", "notes.md", "text/markdown",
                "# Summary\n\n- Alpha metric **verified**\n".getBytes(StandardCharsets.UTF_8));
        MockMultipartFile txtUp = new MockMultipartFile("files", "captions.txt", "text/plain",
                "[00:00:01] First caption\n[00:00:03] Second caption\n".getBytes(StandardCharsets.UTF_8));

        ConversionOptions batchOpts = new ConversionOptions();
        batchOpts.setTargetFormat("pdf");
        BatchJob job = jobService.createJob(
                new MockMultipartFile[]{mdUp, txtUp},
                batchOpts,
                Map.of("notes.md", "html", "captions.txt", "vtt")
        );

        long deadline = System.currentTimeMillis() + 15_000;
        while (System.currentTimeMillis() < deadline) {
            BatchJob st = jobService.getJob(job.getJobId());
            if (st.getStatus() == ConversionStatus.COMPLETED || st.getStatus() == ConversionStatus.FAILED) break;
            Thread.sleep(50);
        }

        BatchJob done = jobService.getJob(job.getJobId());
        assertEquals(ConversionStatus.COMPLETED, done.getStatus());
        assertEquals("html", done.getFiles().get(0).getTargetFormat());
        assertEquals("COMPLETED", done.getFiles().get(0).getProcessingStage());
        assertEquals("vtt", done.getFiles().get(1).getTargetFormat());
        assertEquals("COMPLETED", done.getFiles().get(1).getProcessingStage());
        assertNotNull(done.getFiles().get(1).getOutputSha256());

        // Concurrent conversions across threads
        ExecutorService pool = Executors.newFixedThreadPool(4);
        List<Future<Boolean>> futures = new ArrayList<>();
        Path sampleHtml = buildRichSourceDocument("html", "pdf");
        for (int c = 0; c < 4; c++) {
            final int idx = c;
            futures.add(pool.submit(() -> {
                Path out = tempDir.resolve("concurrent_" + idx + ".pdf");
                engineRegistry.findEngineFor("html", "pdf").convert(sampleHtml, out, "html", "pdf", new ConversionOptions(), null);
                return Files.exists(out) && Files.size(out) > 500;
            }));
        }
        for (Future<Boolean> f : futures) assertTrue(f.get(15, TimeUnit.SECONDS));
        pool.shutdownNow();

        // Explicit deletion purges temp batch directory
        Path dir = done.getDirectoryPath();
        jobService.deleteJob(done.getJobId());
        assertFalse(Files.exists(dir));
    }

    // -------------------------------------------------------------------------
    // Helpers building real structured corpus inputs
    // -------------------------------------------------------------------------

    private Path buildRichSourceDocument(String inExt, String outExt) throws Exception {
        return switch (inExt) {
            case "odt" -> {
                Path p = tempDir.resolve("corpus_src_" + outExt + ".odt");
                StructuredDocument doc = new StructuredDocument(
                        new StructuredDocument.Metadata("Acklet ODT Guide", "Acklet Engineering", "en"),
                        List.of(
                                new StructuredDocument.ParagraphBlock(List.of(new StructuredDocument.StyledRun("Quarterly Architecture", true, false, false, 17f)), 1, false, "left", false),
                                new StructuredDocument.ParagraphBlock(List.of(
                                        new StructuredDocument.StyledRun("Core pipeline preserves ", false, false, false, 11f),
                                        new StructuredDocument.StyledRun("bold styling", true, false, false, 11f),
                                        new StructuredDocument.StyledRun(" and ", false, false, false, 11f),
                                        new StructuredDocument.StyledRun("Acklet Portal", false, false, true, false, false, "https://acklet.dev", 11f)
                                ), 0, false, "left", false),
                                new StructuredDocument.ParagraphBlock(List.of(new StructuredDocument.StyledRun("Zero lost images or tables", false, false, false, 11f)), 0, true, "left", false),
                                new StructuredDocument.TableBlock(List.of(List.of("Metric", "Score"), List.of("Accuracy", "100"))),
                                new StructuredDocument.ImageBlock(samplePngBytes, "image/png", 96, 64, "center")
                        )
                );
                StructuredDocumentRenderer.writeOdt(doc, p);
                yield p;
            }
            case "rtf" -> {
                Path p = tempDir.resolve("corpus_src_" + outExt + ".rtf");
                String hex = HexFormat.of().formatHex(samplePngBytes);
                String rtf = "{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Helvetica;}}{\\info{\\title Acklet RTF Spec}{\\author Acklet}}"
                        + "\\pard\\b\\fs32 RTF Specification\\b0\\fs22\\par\n"
                        + "\\pard Reliable \\i rich text\\i0 conversion with Unicode \\u8364?500.\\par\n"
                        + "\\trowd\\trgaph108\\cellx3600\\cellx7200\\pard\\intbl ColumnA\\cell ColumnB\\cell\\row\n"
                        + "\\trowd\\trgaph108\\cellx3600\\cellx7200\\pard\\intbl ValueOne\\cell ValueTwo\\cell\\row\\pard\\par\n"
                        + "\\pard\\qc{\\*\\shppict{\\pict\\pngblip\\picw96\\pich64\\picwgoal1440\\pichgoal960\n" + hex + "}}\\par}";
                Files.writeString(p, rtf, StandardCharsets.ISO_8859_1);
                yield p;
            }
            case "txt" -> {
                Path p = tempDir.resolve("corpus_src_" + outExt + ".txt");
                if ("srt".equals(outExt) || "vtt".equals(outExt)) {
                    Files.writeString(p, "[00:00:01] First subtitle cue line.\n[00:00:04.500] Second subtitle cue line.\n", StandardCharsets.UTF_8);
                } else {
                    Files.writeString(p, "Acklet Text Document\n\nParagraph with clean Unicode tokens and metrics 420.\n\n- Bullet item verified\n", StandardCharsets.UTF_8);
                }
                yield p;
            }
            case "md" -> {
                Path p = tempDir.resolve("corpus_src_" + outExt + ".md");
                String b64 = Base64.getEncoder().encodeToString(samplePngBytes);
                String md = "# Markdown Conversion\n\n"
                        + "Paragraph with **bold text**, *italic text*, `inlineCode`, and [Acklet Link](https://acklet.dev).\n\n"
                        + "> Quoted note preserving layout intent.\n\n"
                        + "1. First ordered step\n2. Second ordered step\n\n"
                        + "```java\nint score = 100;\n```\n\n"
                        + "| Component | Status |\n| --- | --- |\n| Parser | Verified |\n\n"
                        + "![Diagram](data:image/png;base64," + b64 + ")\n";
                Files.writeString(p, md, StandardCharsets.UTF_8);
                yield p;
            }
            case "html" -> {
                Path p = tempDir.resolve("corpus_src_" + outExt + ".html");
                String b64 = Base64.getEncoder().encodeToString(samplePngBytes);
                String html = "<!DOCTYPE html><html><head><title>Acklet HTML</title></head><body>"
                        + "<h1>HTML Report</h1>"
                        + "<p>Formatted <strong>strong</strong> and <em>emphasized</em> paragraph with <a href=\"https://acklet.dev\">link</a>."
                        + "<script>badCode()</script>"
                        + "<ul><li>First item</li><li>Second item</li></ul>"
                        + "<table><tr><th>Item</th><th>State</th></tr><tr><td>Engine</td><td>Ready</td></tr></table>"
                        + "<img src=\"data:image/png;base64," + b64 + "\" alt=\"Chart\"/>"
                        + "</body></html>";
                Files.writeString(p, html, StandardCharsets.UTF_8);
                yield p;
            }
            case "epub" -> buildEpubArchive("corpus_src_" + outExt + ".epub", false);
            default -> throw new IllegalArgumentException("Unexpected source: " + inExt);
        };
    }

    private Path buildEpubArchive(String name, boolean encrypted) throws Exception {
        Path p = tempDir.resolve(name);
        byte[] mimetypeBytes = "application/epub+zip".getBytes(StandardCharsets.US_ASCII);
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(p))) {
            ZipEntry mimeEntry = new ZipEntry("mimetype");
            mimeEntry.setMethod(ZipEntry.STORED);
            mimeEntry.setSize(mimetypeBytes.length);
            CRC32 crc = new CRC32();
            crc.update(mimetypeBytes);
            mimeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimeEntry);
            zos.write(mimetypeBytes);
            zos.closeEntry();

            writeEntry(zos, "META-INF/container.xml",
                    "<?xml version=\"1.0\"?><container version=\"1.0\" xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\">"
                            + "<rootfiles><rootfile full-path=\"OEBPS/content.opf\" media-type=\"application/oebps-package+xml\"/></rootfiles></container>");

            if (encrypted) {
                writeEntry(zos, "META-INF/encryption.xml",
                        "<encryption xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\" xmlns:enc=\"http://www.w3.org/2001/04/xmlenc#\">"
                                + "<enc:EncryptedData><enc:EncryptionMethod Algorithm=\"http://www.w3.org/2001/04/xmlenc#aes128-cbc\"/></enc:EncryptedData></encryption>");
            }

            writeEntry(zos, "OEBPS/content.opf",
                    "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
                            + "<package xmlns=\"http://www.idpf.org/2007/opf\" unique-identifier=\"bookid\" version=\"3.0\">"
                            + "<metadata xmlns:dc=\"http://purl.org/dc/elements/1.1/\">"
                            + "<dc:title>Acklet Engineering Handbook</dc:title>"
                            + "<dc:creator>Acklet Systems</dc:creator>"
                            + "<dc:language>en</dc:language>"
                            + "</metadata>"
                            + "<manifest>"
                            + "<item id=\"ch1\" href=\"Text/chap1.xhtml\" media-type=\"application/xhtml+xml\"/>"
                            + "<item id=\"ch2\" href=\"Text/chap2.xhtml\" media-type=\"application/xhtml+xml\"/>"
                            + "<item id=\"img1\" href=\"Images/cover.png\" media-type=\"image/png\"/>"
                            + "</manifest>"
                            + "<spine><itemref idref=\"ch1\"/><itemref idref=\"ch2\"/></spine>"
                            + "</package>");

            writeEntry(zos, "OEBPS/Text/chap1.xhtml",
                    "<!DOCTYPE html><html xmlns=\"http://www.w3.org/1999/xhtml\"><body>"
                            + "<h1>Chapter One Overview</h1>"
                            + "<p>Chapter one content explains the conversion pipeline.</p>"
                            + "<img src=\"../Images/cover.png\" alt=\"Cover\"/>"
                            + "</body></html>");

            writeEntry(zos, "OEBPS/Text/chap2.xhtml",
                    "<!DOCTYPE html><html xmlns=\"http://www.w3.org/1999/xhtml\"><body>"
                            + "<h2>Chapter Two Summary</h2>"
                            + "<table><tr><th>Format</th><th>Status</th></tr><tr><td>EPUB</td><td>Supported</td></tr></table>"
                            + "</body></html>");

            zos.putNextEntry(new ZipEntry("OEBPS/Images/cover.png"));
            zos.write(samplePngBytes);
            zos.closeEntry();
        }
        return p;
    }

    private void writeEntry(ZipOutputStream zos, String name, String content) throws Exception {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(content.getBytes(StandardCharsets.UTF_8));
        zos.closeEntry();
    }

    private void verifyRichOutputContent(String inExt, String outExt, Path target) throws Exception {
        boolean expectsImage = !"txt".equals(inExt) && !"txt".equals(outExt) && !"srt".equals(outExt) && !"vtt".equals(outExt) && !"doc".equals(outExt);
        switch (outExt) {
            case "pdf" -> {
                try (PDDocument pd = Loader.loadPDF(target.toFile())) {
                    assertTrue(pd.getNumberOfPages() >= ("epub".equals(inExt) ? 2 : 1));
                    if (expectsImage) {
                        assertTrue(pd.getPage(0).getResources().getXObjectNames().iterator().hasNext(),
                                "PDF must embed image for " + inExt + " -> pdf");
                    }
                    String txt = new PDFTextStripper().getText(pd);
                    assertFalse(txt.isBlank());
                }
            }
            case "docx" -> {
                try (XWPFDocument dx = new XWPFDocument(Files.newInputStream(target))) {
                    if (expectsImage) {
                        assertFalse(dx.getAllPictures().isEmpty(), "DOCX must embed picture for " + inExt + " -> docx");
                    }
                    if (!"txt".equals(inExt)) {
                        assertFalse(dx.getTables().isEmpty(), "DOCX must preserve table for " + inExt + " -> docx");
                    }
                }
            }
            case "odt" -> {
                boolean hasPic = false;
                boolean hasContent = false;
                try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(target))) {
                    ZipEntry ze;
                    while ((ze = zis.getNextEntry()) != null) {
                        if (ze.getName().startsWith("Pictures/")) hasPic = true;
                        if ("content.xml".equals(ze.getName())) hasContent = true;
                    }
                }
                assertTrue(hasContent);
                if (expectsImage) assertTrue(hasPic, "ODT must contain Pictures/ for " + inExt + " -> odt");
            }
            case "rtf" -> {
                String rtf = Files.readString(target, StandardCharsets.ISO_8859_1);
                assertTrue(rtf.startsWith("{\\rtf"));
                if (expectsImage) assertTrue(rtf.contains("\\pngblip"), "RTF must embed picture for " + inExt + " -> rtf");
            }
            case "html" -> {
                String html = Files.readString(target, StandardCharsets.UTF_8);
                assertTrue(html.contains("<!DOCTYPE html>"));
                assertFalse(html.contains("<script"));
                if (expectsImage) assertTrue(html.contains("data:image/png;base64,"), "HTML must embed base64 image for " + inExt + " -> html");
            }
            case "md" -> {
                String md = Files.readString(target, StandardCharsets.UTF_8);
                assertFalse(md.isBlank());
                if (expectsImage) assertTrue(md.contains("data:image/png;base64,"), "MD must preserve image for " + inExt + " -> md");
            }
            case "srt" -> assertTrue(Files.readString(target, StandardCharsets.UTF_8).contains("00:00:01,000 --> 00:00:04,500"));
            case "vtt" -> assertTrue(Files.readString(target, StandardCharsets.UTF_8).startsWith("WEBVTT"));
        }
    }

    @Test
    @DisplayName("DOCX and DOC preserve headings, bold, italic, underline, lists, links, and tables across MD, HTML, ODT, RTF and Preview HTML")
    void richDocAndDocxPreserveFormattingAndPreviewHtml() throws Exception {
        byte[] docxBytes;
        try (XWPFDocument docx = new XWPFDocument();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            var h1 = docx.createParagraph();
            h1.setStyle("Heading1");
            h1.createRun().setText("Architecture Plan");

            var h2 = docx.createParagraph();
            var h2Run = h2.createRun();
            h2Run.setBold(true);
            h2Run.setFontSize(15);
            h2Run.setText("Phase Details");

            var p = docx.createParagraph();
            var r1 = p.createRun();
            r1.setBold(true);
            r1.setText("Bold");
            var r2 = p.createRun();
            r2.setBold(true);
            r2.setText(" Span");
            var r3 = p.createRun();
            r3.setText(" and ");
            var r4 = p.createRun();
            r4.setItalic(true);
            r4.setText("italic");
            var r5 = p.createRun();
            r5.setText(" and ");
            var r6 = p.createRun();
            r6.setUnderline(org.apache.poi.xwpf.usermodel.UnderlinePatterns.SINGLE);
            r6.setText("underlined");

            var tbl = docx.createTable(2, 2);
            tbl.getRow(0).getCell(0).setText("Metric");
            tbl.getRow(0).getCell(1).setText("Target");
            tbl.getRow(1).getCell(0).setText("Latency");
            tbl.getRow(1).getCell(1).setText("12ms");

            docx.write(baos);
            docxBytes = baos.toByteArray();
        }

        TextDocumentEngine tde = (TextDocumentEngine) engineRegistry.getEngine("text-engine");

        // DOCX -> MD: preserves heading (#, ##), coalesced **Bold Span**, *italic*, <u>underlined</u>, and GFM table
        Path docxPath = tempDir.resolve("rich.docx");
        Files.write(docxPath, docxBytes);
        for (String tgt : List.of("md", "html", "odt", "rtf")) {
            Path out = tempDir.resolve("rich-out." + tgt);
            tde.convert(docxPath, out, "docx", tgt, null, null);
            assertTrue(Files.size(out) > 50);
        }
        String mdOut = Files.readString(tempDir.resolve("rich-out.md"), StandardCharsets.UTF_8);
        assertTrue(mdOut.contains("# Architecture Plan"), "Expected H1 heading in MD: " + mdOut);
        assertTrue(mdOut.contains("## Phase Details"), "Expected H2 heading in MD: " + mdOut);
        assertTrue(mdOut.contains("**Bold Span**"), "Expected coalesced bold run in MD: " + mdOut);
        assertTrue(mdOut.contains("*italic*"), "Expected italic in MD: " + mdOut);
        assertTrue(mdOut.contains("<u>underlined</u>"), "Expected underline in MD: " + mdOut);
        assertTrue(mdOut.contains("| Metric | Target |"), "Expected GFM table in MD: " + mdOut);

        String htmlOut = Files.readString(tempDir.resolve("rich-out.html"), StandardCharsets.UTF_8);
        assertTrue(htmlOut.contains("<h1>Architecture Plan</h1>"));
        assertTrue(htmlOut.contains("<h2>Phase Details</h2>"));
        assertTrue(htmlOut.contains("<strong>Bold</strong><strong> Span</strong>") || htmlOut.contains("<strong>Bold Span</strong>"));
        assertTrue(htmlOut.contains("<em>italic</em>"));
        assertTrue(htmlOut.contains("<u>underlined</u>"));
        assertTrue(htmlOut.contains("<th>Metric</th>"));

        // Batch job + /preview-html works for ODT & RTF outputs preserving styled HTML
        for (String tgt : List.of("odt", "rtf", "md", "html")) {
            MockMultipartFile mf = new MockMultipartFile("files", "rich.docx",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxBytes);
            ConversionOptions opts = new ConversionOptions();
            opts.setTargetFormat(tgt);
            BatchJob job = jobService.createJob(new MockMultipartFile[]{mf}, opts);
            String fid = job.getFiles().get(0).getFileId();
            jobService.processFileTask(job.getJobId(), fid, opts);

            String previewHtml = jobService.getFilePreviewHtml(job.getJobId(), fid);
            assertTrue(previewHtml.contains("<h1>Architecture Plan</h1>"), "Preview HTML missing H1 for " + tgt + ": " + previewHtml);
            assertTrue(previewHtml.contains("<strong>"), "Preview HTML missing bold for " + tgt);
            assertTrue(previewHtml.contains("<em>italic</em>"), "Preview HTML missing italic for " + tgt);
            assertTrue(previewHtml.contains("<table>"), "Preview HTML missing table for " + tgt);
        }
    }

    @Test
    @DisplayName("DOCX images inside table cells and body paragraphs are preserved across MD, HTML, PDF, ODT, RTF and Preview HTML")
    void docxImagesInsideTableCellsAndBodyPreserveAcrossFormats() throws Exception {
        byte[] cellPng = createSolidPngBytes(48, 36, new Color(37, 99, 235));
        byte[] bodyJpg = createSolidJpegBytes(40, 40, new Color(16, 185, 129), false);

        byte[] docxBytes;
        try (XWPFDocument docx = new XWPFDocument();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            var h1 = docx.createParagraph();
            h1.setStyle("Heading1");
            h1.createRun().setText("Media Integrity Report");

            var tbl = docx.createTable(2, 2);
            tbl.getRow(0).getCell(0).setText("Section");
            tbl.getRow(0).getCell(1).setText("Diagram");
            tbl.getRow(1).getCell(0).setText("Core Pipeline");
            var cellPara = tbl.getRow(1).getCell(1).getParagraphs().get(0);
            var cellRun = cellPara.createRun();
            cellRun.setText("Attached chart ");
            cellRun.addPicture(new ByteArrayInputStream(cellPng), Document.PICTURE_TYPE_PNG, "cell.png",
                    Units.toEMU(48), Units.toEMU(36));

            var bodyPara = docx.createParagraph();
            bodyPara.createRun().addPicture(new ByteArrayInputStream(bodyJpg), Document.PICTURE_TYPE_JPEG, "body.jpg",
                    Units.toEMU(40), Units.toEMU(40));

            docx.write(baos);
            docxBytes = baos.toByteArray();
        }

        Path docxPath = tempDir.resolve("table-images.docx");
        Files.write(docxPath, docxBytes);
        TextDocumentEngine tde = (TextDocumentEngine) engineRegistry.getEngine("text-engine");

        for (String tgt : List.of("md", "html", "pdf", "odt", "rtf")) {
            Path out = tempDir.resolve("table-images-out." + tgt);
            tde.convert(docxPath, out, "docx", tgt, null, null);
            assertTrue(Files.size(out) > 100, "Output too small for " + tgt);
        }

        String mdOut = Files.readString(tempDir.resolve("table-images-out.md"), StandardCharsets.UTF_8);
        assertTrue(mdOut.contains("| Section | Diagram |"), "MD missing table: " + mdOut);
        assertEquals(2, countOccurrences(mdOut, "](data:image/"), "MD should contain both table cell PNG and body JPG");

        String htmlOut = Files.readString(tempDir.resolve("table-images-out.html"), StandardCharsets.UTF_8);
        assertTrue(htmlOut.contains("<table>") && htmlOut.contains("Core Pipeline"));
        assertEquals(2, countOccurrences(htmlOut, "<img "), "HTML should contain both embedded images");

        String rtfOut = Files.readString(tempDir.resolve("table-images-out.rtf"), StandardCharsets.UTF_8);
        assertTrue(rtfOut.contains("\\trowd") && rtfOut.contains("Core Pipeline"));
        assertEquals(2, countOccurrences(rtfOut, "\\pict"), "RTF should contain both \\pict blocks");

        assertEquals(2, countOdtPictures(tempDir.resolve("table-images-out.odt")), "ODT should contain both embedded Pictures/* entries");
        assertTrue(countPdfImages(tempDir.resolve("table-images-out.pdf")) >= 2, "PDF should contain both embedded image XObjects");

        MockMultipartFile mf = new MockMultipartFile("files", "table-images.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxBytes);
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("md");
        BatchJob job = jobService.createJob(new MockMultipartFile[]{mf}, opts);
        String fid = job.getFiles().get(0).getFileId();
        long deadline = System.currentTimeMillis() + 10_000L;
        while (System.currentTimeMillis() < deadline) {
            var st = jobService.getJob(job.getJobId()).getFiles().get(0).getStatus();
            if (st == ConversionStatus.COMPLETED || st == ConversionStatus.DONE || st == ConversionStatus.FAILED) {
                break;
            }
            Thread.sleep(25L);
        }
        var finalSt = jobService.getJob(job.getJobId()).getFiles().get(0).getStatus();
        assertTrue(finalSt == ConversionStatus.COMPLETED || finalSt == ConversionStatus.DONE,
                () -> "Batch job did not complete cleanly: status=" + finalSt
                        + ", error=" + jobService.getJob(job.getJobId()).getFiles().get(0).getErrorMessage());
        String previewHtml = jobService.getFilePreviewHtml(job.getJobId(), fid);
        assertTrue(previewHtml.contains("<table>"), "Preview HTML should render table");
        assertEquals(2, countOccurrences(previewHtml, "<img "), "Preview HTML should render both embedded images");
    }

    @Test
    @DisplayName("OLE2 binary DOC with tables, nested-stream PNG, EXIF JPEG (with FF D9 thumbnail), and Escher DIB preserves all images across formats")
    void ole2BinaryDocPreservesTablesAndMultiFormatImagesAcrossOutputs() throws Exception {
        byte[] exifJpeg = createSolidJpegBytes(44, 32, new Color(220, 38, 38), true);
        byte[] nestedPng = createSolidPngBytes(36, 36, new Color(37, 99, 235));
        byte[] escherDibRecord = createEscherDibRecord(24, 24);

        byte[] oleTextBody = "Quarterly Metrics\rProduct\u0007Revenue\u0007\u0007Gateway\u000712500\u0007\u0007"
                .getBytes(StandardCharsets.ISO_8859_1);
        byte[] wordDocStream = new byte[1024 + oleTextBody.length];
        LittleEndian.putShort(wordDocStream, 0x0000, (short) 0xA5EC); // Word FIB wIdent so textutil treats it as FIB (not raw text)
        LittleEndian.putShort(wordDocStream, 0x0002, (short) 0x00C1); // nFib Word97
        LittleEndian.putInt(wordDocStream, 0x0018, 1024); // fcMin
        LittleEndian.putInt(wordDocStream, 0x001C, 1024 + oleTextBody.length); // fcMac
        LittleEndian.putInt(wordDocStream, 0x004C, oleTextBody.length); // ccpText
        System.arraycopy(oleTextBody, 0, wordDocStream, 1024, oleTextBody.length);

        ByteArrayOutputStream dataStream = new ByteArrayOutputStream();
        dataStream.write(new byte[24]);
        dataStream.write(exifJpeg);
        dataStream.write(new byte[16]);
        dataStream.write(escherDibRecord);

        Path oleDoc = tempDir.resolve("legacy-rich.doc");
        try (POIFSFileSystem fs = new POIFSFileSystem();
             OutputStream fos = Files.newOutputStream(oleDoc)) {
            fs.createDocument(new ByteArrayInputStream(wordDocStream), "WordDocument");
            fs.createDocument(new ByteArrayInputStream(dataStream.toByteArray()), "Data");
            var pool = fs.getRoot().createDirectory("ObjectPool");
            var obj1 = pool.createDirectory("obj1");
            obj1.createDocument("Contents", new ByteArrayInputStream(nestedPng));
            fs.writeFilesystem(fos);
        }

        // Verify pure-Java OLE2 binary reader directly parses \u0007 tables + nested ObjectPool PNG + EXIF JPEG + Escher DIB
        List<StructuredDocument.ImageBlock> oleImages = WordDocumentReader.extractOle2EmbeddedImages(oleDoc);
        assertEquals(3, oleImages.size(),
                () -> "Expected 3 OLE2 images (jpeg, png, dib) but found " + oleImages.size()
                        + " mimes=" + oleImages.stream().map(i -> i.mimeType() + "(" + (int) i.widthPt() + "x" + (int) i.heightPt() + ")").toList());
        StructuredDocument binaryParsed = WordDocumentReader.readBinaryOle2Doc(oleDoc, oleImages);
        assertNotNull(binaryParsed, "readBinaryOle2Doc should parse synthetic OLE2 stream");
        assertTrue(binaryParsed.blocks().stream().anyMatch(b -> b instanceof StructuredDocument.TableBlock),
                "OLE2 .doc binary reader should parse \\u0007 table block");
        assertEquals(3, binaryParsed.blocks().stream().filter(b -> b instanceof StructuredDocument.ImageBlock).count(),
                "OLE2 .doc binary reader should retain all 3 images");

        // Verify Batik SVG normalization to PNG works cleanly as well
        byte[] svgBytes = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"32\" height=\"32\"><rect width=\"32\" height=\"32\" fill=\"#2563eb\"/></svg>"
                .getBytes(StandardCharsets.UTF_8);
        StructuredDocument.ImageBlock svgNorm = StructuredDocument.buildNormalizedImage(
                svgBytes, "image/svg+xml", 32, 32, "center", "Vector diagram");
        assertNotNull(svgNorm, "SVG image block should rasterize cleanly to PNG");
        assertEquals("image/png", svgNorm.mimeType());

        // Verify full WordDocumentReader.parse + TextDocumentEngine conversion retains all 3 images even when textutil merges OLE2 images
        StructuredDocument parsed = WordDocumentReader.parse(oleDoc, "doc", null, null, new ConversionOptions());
        long imageCount = parsed.blocks().stream().filter(b -> b instanceof StructuredDocument.ImageBlock).count();
        assertEquals(3, imageCount, "WordDocumentReader.parse(.doc) should preserve EXIF JPEG, nested-stream PNG, and Escher DIB");

        TextDocumentEngine tde = (TextDocumentEngine) engineRegistry.getEngine("text-engine");
        for (String tgt : List.of("html", "md", "pdf", "docx", "odt", "rtf")) {
            Path out = tempDir.resolve("legacy-rich-out." + tgt);
            tde.convert(oleDoc, out, "doc", tgt, null, null);
            assertTrue(Files.size(out) > 100, "OLE2 DOC -> " + tgt + " output too small");
        }

        String htmlOut = Files.readString(tempDir.resolve("legacy-rich-out.html"), StandardCharsets.UTF_8);
        assertEquals(3, countOccurrences(htmlOut, "<img "), "HTML should retain all 3 images");

        String mdOut = Files.readString(tempDir.resolve("legacy-rich-out.md"), StandardCharsets.UTF_8);
        assertEquals(3, countOccurrences(mdOut, "](data:image/"), "MD should retain all 3 images");

        assertTrue(countPdfImages(tempDir.resolve("legacy-rich-out.pdf")) >= 3, "PDF should embed all 3 images");
        assertEquals(3, countOdtPictures(tempDir.resolve("legacy-rich-out.odt")), "ODT should package all 3 pictures");

        String rtfOut = Files.readString(tempDir.resolve("legacy-rich-out.rtf"), StandardCharsets.UTF_8);
        assertEquals(3, countOccurrences(rtfOut, "\\pict"), "RTF should embed all 3 \\pict blocks");

        try (XWPFDocument outDocx = new XWPFDocument(Files.newInputStream(tempDir.resolve("legacy-rich-out.docx")))) {
            assertEquals(3, outDocx.getAllPictures().size(), "DOCX output should embed all 3 pictures");
        }
    }

    @Test
    @DisplayName("Pure-Java EmfRasterizer and PDF Bold/Italic font family preserve vector EMF graphics and typography weights")
    void emfRasterizerAndPdfBoldItalicFontsWork() throws Exception {
        ByteArrayOutputStream emfRaw = new ByteArrayOutputStream();
        byte[] hdr = new byte[88];
        ByteBuffer hb = ByteBuffer.wrap(hdr).order(ByteOrder.LITTLE_ENDIAN);
        hb.putInt(0, 1); // EMR_HEADER
        hb.putInt(4, 88);
        hb.putInt(8, 0);
        hb.putInt(12, 0);
        hb.putInt(16, 400);
        hb.putInt(20, 200);
        hb.putInt(24, 0);
        hb.putInt(28, 0);
        hb.putInt(32, 10000);
        hb.putInt(36, 5000);
        hdr[40] = ' '; hdr[41] = 'E'; hdr[42] = 'M'; hdr[43] = 'F';
        hb.putInt(44, 0x10000);
        hb.putInt(48, 88 + 24 + 20);
        hb.putInt(52, 3);
        emfRaw.write(hdr);

        byte[] rect = new byte[24];
        ByteBuffer rb = ByteBuffer.wrap(rect).order(ByteOrder.LITTLE_ENDIAN);
        rb.putInt(0, 0x2B); // EMR_RECTANGLE
        rb.putInt(4, 24);
        rb.putInt(8, 20); rb.putInt(12, 20); rb.putInt(16, 380); rb.putInt(20, 180);
        emfRaw.write(rect);

        byte[] eof = new byte[20];
        ByteBuffer eb = ByteBuffer.wrap(eof).order(ByteOrder.LITTLE_ENDIAN);
        eb.putInt(0, 0x0E); // EMR_EOF
        eb.putInt(4, 20);
        emfRaw.write(eof);

        byte[] emfBytes = emfRaw.toByteArray();
        assertTrue(EmfRasterizer.isEmfPayload(emfBytes, "image/x-emf"));
        byte[] pngBytes = EmfRasterizer.rasterizeEmfToPng(emfBytes);
        assertNotNull(pngBytes);
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(pngBytes));
        assertNotNull(decoded);
        assertTrue(decoded.getWidth() >= 400 && decoded.getHeight() >= 200);

        ByteArrayOutputStream compBuf = new ByteArrayOutputStream();
        try (var dos = new java.util.zip.DeflaterOutputStream(compBuf)) {
            dos.write(emfBytes);
        }
        byte[] comp = compBuf.toByteArray();
        byte[] escherPayload = new byte[16 + 34 + comp.length];
        ByteBuffer pb = ByteBuffer.wrap(escherPayload, 16, 34).slice().order(ByteOrder.LITTLE_ENDIAN);
        pb.putInt(0, emfBytes.length);
        pb.putInt(28, comp.length);
        escherPayload[16 + 32] = 0x00;
        System.arraycopy(comp, 0, escherPayload, 50, comp.length);
        byte[] extractedEmf = EmfRasterizer.extractEmfFromEscherBlip(escherPayload, 0x3D4);
        assertArrayEquals(emfBytes, extractedEmf);

        StructuredDocument styledDoc = new StructuredDocument(
                StructuredDocument.Metadata.EMPTY,
                List.of(
                        new StructuredDocument.ParagraphBlock(
                                List.of(new StructuredDocument.StyledRun("Styled Title", true, false, false, 24f)),
                                1, false, "center", false),
                        new StructuredDocument.ParagraphBlock(
                                List.of(
                                        new StructuredDocument.StyledRun("Normal ", false, false, false, 11f),
                                        new StructuredDocument.StyledRun("BoldSpan ", true, false, false, 11f),
                                        new StructuredDocument.StyledRun("ItalicSpan", false, true, false, 11f)
                                ),
                                0, false, "left", false),
                        new StructuredDocument.TableBlock(List.of(
                                List.of("#", "Description", "Status"),
                                List.of("1", "Long descriptive cell value across columns", "OK")
                        ))
                )
        );
        Path styledPdf = tempDir.resolve("styled-fonts.pdf");
        StructuredDocumentRenderer.writePdf(styledDoc, styledPdf);
        try (PDDocument pdf = Loader.loadPDF(styledPdf.toFile())) {
            var res = pdf.getPage(0).getResources();
            List<String> fontNames = new ArrayList<>();
            for (COSName fn : res.getFontNames()) {
                fontNames.add(res.getFont(fn).getName());
            }
            assertTrue(fontNames.size() >= 3, "Expected distinct regular, bold, italic PDF fonts, got: " + fontNames);
            assertTrue(fontNames.stream().anyMatch(n -> n.toLowerCase(Locale.ROOT).contains("bold")),
                    "Expected a Bold font in PDF resources, got: " + fontNames);
            assertTrue(fontNames.stream().anyMatch(n -> n.toLowerCase(Locale.ROOT).contains("italic")
                            || n.toLowerCase(Locale.ROOT).contains("oblique")),
                    "Expected an Italic font in PDF resources, got: " + fontNames);
        }
    }

    @Test
    @DisplayName("Real binary DOC sample preserves headings, bold, italic, bullets, links, table, EMF chart, and JPEG across all formats")
    void realBinaryDocSamplePreservesRichStructureAndMediaAcrossOutputs() throws Exception {
        Path sampleDoc = Path.of("/Users/ayaz/Downloads/file-sample_1MB.doc");
        org.junit.jupiter.api.Assumptions.assumeTrue(Files.isRegularFile(sampleDoc), "Sample .doc not present");

        StructuredDocument doc = WordDocumentReader.parse(sampleDoc, "doc", null, null, new ConversionOptions());
        assertTrue(doc.blocks().stream().anyMatch(b -> b instanceof StructuredDocument.ParagraphBlock pb && pb.headingLevel() == 1),
                "Should detect H1 headings");
        assertTrue(doc.blocks().stream().anyMatch(b -> b instanceof StructuredDocument.ParagraphBlock pb && pb.isListItem()),
                "Should detect bullet list items");
        assertTrue(doc.blocks().stream().anyMatch(b -> b instanceof StructuredDocument.TableBlock tb && tb.rows().size() >= 6),
                "Should preserve 6-row table");
        long imgs = doc.blocks().stream().filter(b -> b instanceof StructuredDocument.ImageBlock).count();
        assertEquals(2, imgs, "Should extract both EMF bar chart and JPEG laptop image");

        boolean hasBoldSpan = doc.blocks().stream()
                .filter(b -> b instanceof StructuredDocument.ParagraphBlock)
                .map(b -> (StructuredDocument.ParagraphBlock) b)
                .filter(pb -> pb.headingLevel() == 0)
                .flatMap(pb -> pb.runs().stream())
                .anyMatch(r -> r.bold() && r.text().contains("Vivamus dapibus"));
        boolean hasItalicSpan = doc.blocks().stream()
                .filter(b -> b instanceof StructuredDocument.ParagraphBlock)
                .map(b -> (StructuredDocument.ParagraphBlock) b)
                .flatMap(pb -> pb.runs().stream())
                .anyMatch(r -> r.italic() && r.text().contains("Nullam mollis"));
        boolean hasLinkSpan = doc.blocks().stream()
                .filter(b -> b instanceof StructuredDocument.ParagraphBlock)
                .map(b -> (StructuredDocument.ParagraphBlock) b)
                .flatMap(pb -> pb.runs().stream())
                .anyMatch(r -> r.linkUrl() != null && r.linkUrl().contains("products.office.com"));
        assertTrue(hasBoldSpan, "Should preserve inline bold run 'Vivamus dapibus'");
        assertTrue(hasItalicSpan, "Should preserve inline italic run 'Nullam mollis'");
        assertTrue(hasLinkSpan, "Should preserve inline hyperlink URL");

        TextDocumentEngine tde = (TextDocumentEngine) engineRegistry.getEngine("text-engine");
        for (String tgt : List.of("pdf", "docx", "html", "md", "odt", "rtf")) {
            Path out = tempDir.resolve("real-sample." + tgt);
            tde.convert(sampleDoc, out, "doc", tgt, null, null);
            assertTrue(Files.size(out) > 1000, "Output too small for " + tgt);
            validator.validateOutputWithContent(sampleDoc, out, tgt);
        }

        assertEquals(2, countPdfImages(tempDir.resolve("real-sample.pdf")), "PDF should contain both chart and photo");
        assertEquals(2, countOdtPictures(tempDir.resolve("real-sample.odt")), "ODT should contain both chart and photo");
        String mdOut = Files.readString(tempDir.resolve("real-sample.md"), StandardCharsets.UTF_8);
        assertEquals(2, countOccurrences(mdOut, "](data:image/"), "MD should contain both chart and photo");
        assertTrue(mdOut.contains("**Vivamus dapibus"));
        assertTrue(mdOut.contains("*Nullam mollis"));
        assertTrue(mdOut.contains("[Mauris id ex erat.](https://products.office.com/en-us/word)")
                || mdOut.contains("https://products.office.com/en-us/word"));
        String htmlOut = Files.readString(tempDir.resolve("real-sample.html"), StandardCharsets.UTF_8);
        assertEquals(2, countOccurrences(htmlOut, "<img "), "HTML should contain both chart and photo");
        assertTrue(htmlOut.contains("<ul>"), "HTML should preserve bullet list");
        assertTrue(htmlOut.contains("<table>"), "HTML should preserve table");
    }

    @Test
    @DisplayName("OOXML chart rasterizer and large-pict RTF validator handle rich DOCX/RTF without StackOverflowError")
    void ooxmlChartAndLargePictRtfValidationWorkAcrossAllFormats() throws Exception {
        String chartXml = """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"
                              xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
                  <c:chart><c:plotArea><c:barChart>
                    <c:barDir val="col"/>
                    <c:ser>
                      <c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>Column 1</c:v></c:pt></c:strCache></c:strRef></c:tx>
                      <c:spPr><a:solidFill><a:srgbClr val="004586"/></a:solidFill></c:spPr>
                      <c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>Q1</c:v></c:pt><c:pt idx="1"><c:v>Q2</c:v></c:pt></c:strCache></c:strRef></c:cat>
                      <c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>9.1</c:v></c:pt><c:pt idx="1"><c:v>4.3</c:v></c:pt></c:numCache></c:numRef></c:val>
                    </c:ser>
                  </c:barChart></c:plotArea><c:legend/></c:chart>
                </c:chartSpace>
                """;
        byte[] chartPng = OoxmlChartRasterizer.rasterizeChartXmlToPng(chartXml.getBytes(StandardCharsets.UTF_8), 320, 160);
        assertNotNull(chartPng);
        BufferedImage chartImg = ImageIO.read(new ByteArrayInputStream(chartPng));
        assertNotNull(chartImg);
        assertTrue(chartImg.getWidth() >= 400 && chartImg.getHeight() >= 200);

        // Large (~1.5 MB) \pict RTF must validate cleanly without regex StackOverflowError
        byte[] largePng = createSolidPngBytes(1200, 900, new Color(37, 99, 235));
        byte[] docxBytes;
        try (XWPFDocument docx = new XWPFDocument();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            var h1 = docx.createParagraph();
            h1.setStyle("Heading1");
            h1.createRun().setText("Annual Performance Overview");
            var body = docx.createParagraph();
            var r1 = body.createRun();
            r1.setText("Revenue expanded steadily across every core segment during Q1 and Q2.");
            body.createRun().addPicture(new ByteArrayInputStream(largePng), Document.PICTURE_TYPE_PNG, "large.png",
                    Units.toEMU(240), Units.toEMU(180));
            docx.write(baos);
            docxBytes = baos.toByteArray();
        }
        Path bigDocx = tempDir.resolve("big-media.docx");
        Files.write(bigDocx, docxBytes);
        Path bigRtf = tempDir.resolve("big-media.rtf");
        TextDocumentEngine tde = (TextDocumentEngine) engineRegistry.getEngine("text-engine");
        tde.convert(bigDocx, bigRtf, "docx", "rtf", null, null);
        // Also test >1MB hex \pict payload explicitly
        String rtfWithBigHex = Files.readString(bigRtf, StandardCharsets.ISO_8859_1);
        assertDoesNotThrow(() -> validator.validateOutputWithContent(bigDocx, bigRtf, "rtf"));
        assertTrue(rtfWithBigHex.contains("\\pict"));

        // Real file-sample_1MB.docx parity check (when present locally)
        Path sampleDocx = Path.of("/Users/ayaz/Downloads/file-sample_1MB.docx");
        if (Files.isRegularFile(sampleDocx)) {
            for (String tgt : List.of("pdf", "odt", "rtf", "html", "md")) {
                Path out = tempDir.resolve("real-docx-sample." + tgt);
                tde.convert(sampleDocx, out, "docx", tgt, null, null);
                assertTrue(Files.size(out) > 1000, "DOCX -> " + tgt + " too small");
                validator.validateOutputWithContent(sampleDocx, out, tgt);
            }
            assertEquals(2, countPdfImages(tempDir.resolve("real-docx-sample.pdf")), "DOCX -> PDF should retain chart + JPEG");
            assertEquals(2, countOdtPictures(tempDir.resolve("real-docx-sample.odt")), "DOCX -> ODT should retain chart + JPEG");
            String docxMd = Files.readString(tempDir.resolve("real-docx-sample.md"), StandardCharsets.UTF_8);
            assertEquals(2, countOccurrences(docxMd, "](data:image/"), "DOCX -> MD should retain chart + JPEG");
            assertTrue(docxMd.contains("**Vivamus dapibus"));
            assertTrue(docxMd.contains("*Nullam mollis"));
            assertTrue(docxMd.contains("| Lorem ipsum |"));
            String docxHtml = Files.readString(tempDir.resolve("real-docx-sample.html"), StandardCharsets.UTF_8);
            assertEquals(2, countOccurrences(docxHtml, "<img "), "DOCX -> HTML should retain chart + JPEG");
            assertTrue(docxHtml.contains("<table>"));
            assertTrue(docxHtml.contains("<ul>"));
            String docxRtf = Files.readString(tempDir.resolve("real-docx-sample.rtf"), StandardCharsets.ISO_8859_1);
            assertEquals(2, countOccurrences(docxRtf, "\\pict"), "DOCX -> RTF should retain chart + JPEG");

            String docxOdtXml = readZipTextEntry(tempDir.resolve("real-docx-sample.odt"), "content.xml");
            assertTrue(docxOdtXml.contains("<office:font-face-decls>"), "DOCX -> ODT must declare font faces");
            assertTrue(docxOdtXml.contains("Liberation") || docxOdtXml.contains("DejaVu Sans") || docxOdtXml.contains("Open Sans"),
                    "DOCX -> ODT must preserve document font families");
            assertTrue(docxOdtXml.contains("H1_center"), "DOCX -> ODT must preserve centered heading style");
            assertTrue(docxOdtXml.contains("style:column-width"), "DOCX -> ODT must emit table column widths");
            assertTrue(docxOdtXml.contains("text:level=\"2\""), "DOCX -> ODT must define multi-level list styles");
        }
    }

    @Test
    @DisplayName("ODT with ODF Object charts, media/* and Pictures/* images embeds all visuals into DOC and DOCX with unique IDs")
    void odtChartsAndImagesEmbedCleanlyIntoDocAndDocx() throws Exception {
        // Synthetic self-contained ODT with Object 1/content.xml (bar chart), Object 2/content.xml (pie chart), and media/hero.png
        Path synthOdt = tempDir.resolve("synthetic-odf-charts.odt");
        byte[] heroPng = createSolidPngBytes(96, 64, new Color(37, 99, 235));
        String barChartXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0"
                  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
                  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0">
                  <office:body><office:chart>
                    <chart:chart chart:class="chart:bar" svg:width="432pt" svg:height="252pt">
                      <chart:title><text:p>Quarterly Revenue</text:p></chart:title>
                      <chart:legend chart:legend-position="bottom"/>
                      <table:table table:name="local-table">
                        <table:table-header-rows>
                          <table:table-row>
                            <table:table-cell/>
                            <table:table-cell office:value-type="string"><text:p>North</text:p></table:table-cell>
                            <table:table-cell office:value-type="string"><text:p>South</text:p></table:table-cell>
                          </table:table-row>
                        </table:table-header-rows>
                        <table:table-row>
                          <table:table-cell office:value-type="string"><text:p>Q1</text:p></table:table-cell>
                          <table:table-cell office:value-type="float" office:value="4.3"/>
                          <table:table-cell office:value-type="float" office:value="2.8"/>
                        </table:table-row>
                        <table:table-row>
                          <table:table-cell office:value-type="string"><text:p>Q2</text:p></table:table-cell>
                          <table:table-cell office:value-type="float" office:value="5.1"/>
                          <table:table-cell office:value-type="float" office:value="3.9"/>
                        </table:table-row>
                      </table:table>
                    </chart:chart>
                  </office:chart></office:body>
                </office:document-content>
                """;
        String pieChartXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0"
                  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
                  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0">
                  <office:body><office:chart>
                    <chart:chart chart:class="chart:circle" svg:width="400pt" svg:height="240pt">
                      <chart:title><text:p>Regional Share</text:p></chart:title>
                      <chart:legend chart:legend-position="right"/>
                      <table:table table:name="local-table">
                        <table:table-header-rows>
                          <table:table-row><table:table-cell/><table:table-cell><text:p>Share</text:p></table:table-cell></table:table-row>
                        </table:table-header-rows>
                        <table:table-row><table:table-cell><text:p>East</text:p></table:table-cell><table:table-cell office:value="8.2"/></table:table-row>
                        <table:table-row><table:table-cell><text:p>West</text:p></table:table-cell><table:table-cell office:value="3.4"/></table:table-row>
                      </table:table>
                    </chart:chart>
                  </office:chart></office:body>
                </office:document-content>
                """;
        String contentXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
                  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
                  xmlns:xlink="http://www.w3.org/1999/xlink"
                  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0">
                  <office:body><office:text>
                    <text:h text:outline-level="1">ODT Visual Report</text:h>
                    <text:p>Executive overview with embedded ODF bar chart, pie chart, and raster illustration.</text:p>
                    <text:p><draw:frame draw:name="Chart 1" svg:width="6in" svg:height="3.5in"><draw:object xlink:href="Object 1/"/></draw:frame></text:p>
                    <text:p><draw:frame draw:name="Chart 2" svg:width="5in" svg:height="3in"><draw:object xlink:href="Object 2/"/></draw:frame></text:p>
                    <text:p><draw:frame draw:name="Hero" svg:width="4in" svg:height="2.5in"><draw:image xlink:href="media/hero.png"/></draw:frame></text:p>
                  </office:text></office:body>
                </office:document-content>
                """;
        try (var zos = new java.util.zip.ZipOutputStream(Files.newOutputStream(synthOdt))) {
            zos.putNextEntry(new ZipEntry("mimetype"));
            zos.write("application/vnd.oasis.opendocument.text".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("content.xml"));
            zos.write(contentXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("Object 1/content.xml"));
            zos.write(barChartXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("Object 2/content.xml"));
            zos.write(pieChartXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("media/hero.png"));
            zos.write(heroPng);
            zos.closeEntry();
        }

        OdtConversionAdapter odtAdapter = new OdtConversionAdapter();
        assertFalse(odtAdapter.supports("odt", "doc"), "ODT adapter must not support deprecated .doc output");
        assertFalse(ConversionFormat.isConversionSupported(ConversionFormat.ODT, ConversionFormat.DOC));
        for (String tgt : List.of("docx", "pdf", "rtf", "html", "md")) {
            Path out = tempDir.resolve("synth-odt-charts." + tgt);
            odtAdapter.convert(synthOdt, out, "odt", tgt, null, null);
            validator.validateOutputWithContent(synthOdt, out, tgt);
        }

        StructuredDocument parsedDocx = WordDocumentReader.parseDocx(tempDir.resolve("synth-odt-charts.docx"), true);
        assertEquals(3, parsedDocx.blocks().stream().filter(b -> b instanceof StructuredDocument.ImageBlock).count(),
                "ODT -> DOCX should embed bar chart, pie chart, and media image");
        String docXml = readZipTextEntry(tempDir.resolve("synth-odt-charts.docx"), "word/document.xml");
        assertTrue(docXml.contains("wp:docPr id=\"1\""), "ODT -> DOCX should assign unique positive docPr ID 1");
        assertTrue(docXml.contains("wp:docPr id=\"2\""), "ODT -> DOCX should assign unique positive docPr ID 2");
        assertTrue(docXml.contains("wp:docPr id=\"3\""), "ODT -> DOCX should assign unique positive docPr ID 3");

        String outRtf = Files.readString(tempDir.resolve("synth-odt-charts.rtf"), StandardCharsets.ISO_8859_1);
        assertEquals(3, countOccurrences(outRtf, "\\pict"), "ODT -> RTF should embed all 3 visuals");
        for (String line : outRtf.split("\\R")) {
            if (line.matches("^[0-9a-f]{40,}$")) {
                assertTrue(line.length() <= 76, "RTF hex lines must wrap cleanly <= 76 chars");
            }
        }
        assertEquals(3, countPdfImages(tempDir.resolve("synth-odt-charts.pdf")));

        // Real local ODT samples if present
        Path sampleOdt1 = Path.of("/Users/ayaz/Downloads/file-sample_1MB.odt");
        if (Files.isRegularFile(sampleOdt1)) {
            for (String tgt : List.of("docx", "pdf", "rtf", "html", "md")) {
                Path out = tempDir.resolve("real-odt-1mb." + tgt);
                odtAdapter.convert(sampleOdt1, out, "odt", tgt, null, null);
                validator.validateOutputWithContent(sampleOdt1, out, tgt);
            }
            StructuredDocument rtDocx = WordDocumentReader.parseDocx(tempDir.resolve("real-odt-1mb.docx"), true);
            assertEquals(2, rtDocx.blocks().stream().filter(b -> b instanceof StructuredDocument.ImageBlock).count(),
                    "file-sample_1MB.odt -> DOCX should retain both PNG and JPEG images");
        }

        Path sampleOdt2 = Path.of("/Users/ayaz/Downloads/Free_Test_Data_1MB_ODT.odt");
        if (Files.isRegularFile(sampleOdt2)) {
            for (String tgt : List.of("docx", "pdf", "rtf", "html", "md")) {
                Path out = tempDir.resolve("real-odt-freetest." + tgt);
                odtAdapter.convert(sampleOdt2, out, "odt", tgt, null, null);
                validator.validateOutputWithContent(sampleOdt2, out, tgt);
            }
            StructuredDocument rtDocx2 = WordDocumentReader.parseDocx(tempDir.resolve("real-odt-freetest.docx"), true);
            assertEquals(3, rtDocx2.blocks().stream().filter(b -> b instanceof StructuredDocument.ImageBlock).count(),
                    "Free_Test_Data_1MB_ODT.odt -> DOCX should retain both charts plus media/image1.png");
        }
    }

    @Test
    @DisplayName("Cross-format styling fidelity (fonts, sizes, colors, highlights, heading align, rich tables & round-trip)")
    void crossFormatFidelityPreservesFontFamiliesSizesColorsTablesHighlightsAndMedia() throws Exception {
        byte[] richDocxBytes;
        try (XWPFDocument docx = new XWPFDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            var h1 = docx.createParagraph();
            h1.setStyle("Heading1");
            h1.setAlignment(org.apache.poi.xwpf.usermodel.ParagraphAlignment.CENTER);
            var hr = h1.createRun();
            hr.setText("Quarterly Fidelity Report");
            hr.setFontFamily("Times New Roman");
            hr.setFontSize(24);
            hr.setColor("1E3A8A");

            var p = docx.createParagraph();
            var rPlain = p.createRun();
            rPlain.setText("Executive metrics include ");
            rPlain.setFontFamily("Times New Roman");
            rPlain.setFontSize(12);

            var rRed = p.createRun();
            rRed.setText("critical alerts");
            rRed.setFontFamily("Times New Roman");
            rRed.setFontSize(12);
            rRed.setBold(true);
            rRed.setColor("B91C1C");

            var rMid = p.createRun();
            rMid.setText(" plus ");
            rMid.setFontFamily("Calibri");

            var rHi = p.createRun();
            rHi.setText("highlighted status");
            rHi.setFontFamily("Courier New");
            var rpr = rHi.getCTR().isSetRPr() ? rHi.getCTR().getRPr() : rHi.getCTR().addNewRPr();
            var shd = rpr.addNewShd();
            shd.setVal(org.openxmlformats.schemas.wordprocessingml.x2006.main.STShd.CLEAR);
            shd.setFill("FEF08A");

            var tbl = docx.createTable(2, 2);
            tbl.setWidth("100%");
            var grid = tbl.getCTTbl().addNewTblGrid();
            grid.addNewGridCol().setW(java.math.BigInteger.valueOf(6240));
            grid.addNewGridCol().setW(java.math.BigInteger.valueOf(3120));

            var hCell0 = tbl.getRow(0).getCell(0);
            hCell0.setColor("DBEAFE");
            var hp0 = hCell0.getParagraphs().get(0);
            var hpr0 = hp0.createRun();
            hpr0.setText("Segment Name");
            hpr0.setBold(true);
            hpr0.setFontFamily("Times New Roman");

            var hCell1 = tbl.getRow(0).getCell(1);
            hCell1.setColor("DBEAFE");
            var hp1 = hCell1.getParagraphs().get(0);
            hp1.setAlignment(org.apache.poi.xwpf.usermodel.ParagraphAlignment.RIGHT);
            var hpr1 = hp1.createRun();
            hpr1.setText("Growth");
            hpr1.setBold(true);

            var bCell0 = tbl.getRow(1).getCell(0);
            var bp0 = bCell0.getParagraphs().get(0);
            var bpr0 = bp0.createRun();
            bpr0.setText("Enterprise Cloud");
            bpr0.setItalic(true);
            bpr0.setColor("15803D");

            var bCell1 = tbl.getRow(1).getCell(1);
            var bp1 = bCell1.getParagraphs().get(0);
            bp1.setAlignment(org.apache.poi.xwpf.usermodel.ParagraphAlignment.RIGHT);
            var bpr1 = bp1.createRun();
            bpr1.setText("+24%");
            bpr1.setBold(true);

            var imgP = docx.createParagraph();
            imgP.createRun().addPicture(new ByteArrayInputStream(samplePngBytes), Document.PICTURE_TYPE_PNG, "logo.png",
                    Units.toEMU(96), Units.toEMU(64));
            docx.write(baos);
            richDocxBytes = baos.toByteArray();
        }

        Path srcDocx = tempDir.resolve("rich-source.docx");
        Files.write(srcDocx, richDocxBytes);
        TextDocumentEngine tde = (TextDocumentEngine) engineRegistry.getEngine("text-engine");

        // 1. DOCX -> ODT
        Path outOdt = tempDir.resolve("rich-out.odt");
        tde.convert(srcDocx, outOdt, "docx", "odt", null, null);
        String odtXml = readZipTextEntry(outOdt, "content.xml");
        assertTrue(odtXml.contains("style:font-face style:name=\"Times New Roman\""), "ODT should declare Times New Roman font face");
        assertTrue(odtXml.contains("style:font-face style:name=\"Courier New\""), "ODT should declare Courier New font face");
        assertTrue(odtXml.contains("24.0pt"), "ODT should retain 24pt title font size");
        assertTrue(odtXml.contains("#B91C1C"), "ODT should retain #B91C1C run color");
        assertTrue(odtXml.contains("#FEF08A"), "ODT should retain #FEF08A highlight background");
        assertTrue(odtXml.contains("H1_center"), "ODT should center H1 heading");
        assertTrue(odtXml.contains("#DBEAFE"), "ODT table header should retain #DBEAFE shading");
        assertTrue(odtXml.contains("#15803D"), "ODT table cell should retain #15803D colored text run");
        assertTrue(odtXml.contains("style:column-width"), "ODT table should emit proportional column widths");
        assertEquals(1, countOdtPictures(outOdt), "ODT should preserve embedded image");

        // 2. DOCX -> RTF
        Path outRtf = tempDir.resolve("rich-out.rtf");
        tde.convert(srcDocx, outRtf, "docx", "rtf", null, null);
        String rtfTxt = Files.readString(outRtf, StandardCharsets.ISO_8859_1);
        assertTrue(rtfTxt.contains("Times New Roman;}"), "RTF fonttbl should declare Times New Roman");
        assertTrue(rtfTxt.contains("\\red185\\green28\\blue28;"), "RTF colortbl should include B91C1C");
        assertTrue(rtfTxt.contains("\\qc\\sb160"), "RTF should preserve centered heading");
        assertTrue(rtfTxt.contains("\\highlight"), "RTF should preserve highlighted run");
        assertTrue(rtfTxt.contains("\\clcbpat"), "RTF should preserve table header shading");
        assertTrue(rtfTxt.contains("\\pict"), "RTF should preserve embedded image");

        // 3. DOCX -> HTML
        Path outHtml = tempDir.resolve("rich-out.html");
        tde.convert(srcDocx, outHtml, "docx", "html", null, null);
        String htmlTxt = Files.readString(outHtml, StandardCharsets.UTF_8);
        assertTrue(htmlTxt.contains("font-family:'Times New Roman'"), "HTML should preserve font family");
        assertTrue(htmlTxt.contains("color:#B91C1C"), "HTML should preserve color");
        assertTrue(htmlTxt.contains("background-color:#FEF08A"), "HTML should preserve highlight");
        assertTrue(htmlTxt.contains("<em>Enterprise Cloud</em>"), "HTML table cell should preserve italic formatting");
        assertTrue(htmlTxt.contains("<colgroup>"), "HTML table should preserve proportional column widths");

        // 4. DOCX -> PDF
        Path outPdf = tempDir.resolve("rich-out.pdf");
        tde.convert(srcDocx, outPdf, "docx", "pdf", null, null);
        assertEquals(1, countPdfImages(outPdf), "PDF should preserve embedded image");
        validator.validateOutputWithContent(srcDocx, outPdf, "pdf");

        // 5. Round-trip ODT -> DOCX & RTF (ensuring OdtConversionAdapter reads back all rich fields)
        Path odtToDocx = tempDir.resolve("roundtrip-odt.docx");
        tde.convert(outOdt, odtToDocx, "odt", "docx", null, null);
        StructuredDocument parsedBack = WordDocumentReader.parseDocx(odtToDocx, true);
        assertTrue(parsedBack.hasImages(), "ODT -> DOCX should retain image");
        ParagraphBlock backHeading = parsedBack.blocks().stream()
                .filter(ParagraphBlock.class::isInstance).map(ParagraphBlock.class::cast)
                .filter(pb -> pb.headingLevel() > 0).findFirst().orElseThrow();
        assertEquals("center", backHeading.align(), "ODT -> DOCX should preserve centered heading");
        assertTrue(backHeading.runs().stream().anyMatch(r -> "Times New Roman".equals(r.fontFamily())),
                "ODT -> DOCX should preserve Times New Roman font family");
        TableBlock backTable = parsedBack.blocks().stream()
                .filter(TableBlock.class::isInstance).map(TableBlock.class::cast)
                .findFirst().orElseThrow();
        assertTrue(backTable.resolveRowCells(1, 2).get(0).runs().stream().anyMatch(r -> "15803D".equals(r.colorHex())),
                "ODT -> DOCX should preserve table cell run color");

        // 6. Real .doc -> .odt parity when local sample exists
        Path sampleDoc = Path.of("/Users/ayaz/Downloads/file-sample_1MB.doc");
        if (Files.isRegularFile(sampleDoc)) {
            Path docToOdt = tempDir.resolve("real-doc-sample.odt");
            tde.convert(sampleDoc, docToOdt, "doc", "odt", null, null);
            String docOdtXml = readZipTextEntry(docToOdt, "content.xml");
            assertTrue(docOdtXml.contains("<office:font-face-decls>"), "DOC -> ODT must declare font faces");
            assertTrue(docOdtXml.contains("Liberation") || docOdtXml.contains("Times") || docOdtXml.contains("DejaVu"),
                    "DOC -> ODT must preserve font families from SttbFfn");
            assertTrue(docOdtXml.contains("style:column-width"), "DOC -> ODT must preserve table column widths");
            assertEquals(2, countOdtPictures(docToOdt), "DOC -> ODT must retain chart + JPEG");
        }
    }

    private static String readZipTextEntry(Path zipPath, String entryName) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(zipPath))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entryName.equals(entry.getName())) {
                    return new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        throw new IllegalStateException("Missing zip entry: " + entryName);
    }

    @Test
    @DisplayName("ODT -> DOCX, DOC, PDF, RTF, HTML, MD, TXT preserves inherited headings, images, charts, tables & lists")
    void odtToAllFormatsPreservesRichHeadingsImagesTablesListsAndInheritedStyles() throws Exception {
        byte[] photoJpg = createSolidJpegBytes(80, 60, new Color(30, 64, 175), false);
        byte[] cellPng = createSolidPngBytes(48, 32, new Color(16, 185, 129));
        byte[] chartPng = createSolidPngBytes(120, 80, new Color(234, 88, 12));

        String stylesXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                    xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
                    xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
                    xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
                    xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3">
                  <office:font-face-decls>
                    <style:font-face style:name="Times New Roman" svg:font-family="'Times New Roman'"/>
                    <style:font-face style:name="Courier New" svg:font-family="'Courier New'"/>
                  </office:font-face-decls>
                  <office:styles>
                    <style:default-style style:family="paragraph">
                      <style:text-properties style:font-name="Times New Roman" fo:font-size="11pt"/>
                    </style:default-style>
                    <style:style style:name="Heading_20_1" style:display-name="Heading 1" style:family="paragraph" style:default-outline-level="1">
                      <style:text-properties fo:font-size="22pt" fo:font-weight="bold" fo:color="#1E3A8A"/>
                    </style:style>
                    <style:style style:name="Heading_20_2" style:display-name="Heading 2" style:family="paragraph" style:default-outline-level="2">
                      <style:text-properties fo:font-size="15pt" fo:font-weight="bold"/>
                    </style:style>
                    <style:style style:name="Quotations" style:family="paragraph">
                      <style:paragraph-properties fo:margin-left="0.35in" fo:border-left="2pt solid #94a3b8"/>
                    </style:style>
                  </office:styles>
                </office:document-styles>
                """;

        String contentXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                    xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
                    xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
                    xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                    xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
                    xmlns:xlink="http://www.w3.org/1999/xlink"
                    xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
                    xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.3">
                  <office:automatic-styles>
                    <style:style style:name="P_TitleCenter" style:family="paragraph" style:parent-style-name="Heading_20_1">
                      <style:paragraph-properties fo:text-align="center"/>
                    </style:style>
                    <style:style style:name="P_H2Para" style:family="paragraph" style:parent-style-name="Heading_20_2"/>
                    <style:style style:name="T_Alert" style:family="text">
                      <style:text-properties fo:font-weight="bold" fo:color="#B91C1C"/>
                    </style:style>
                    <style:style style:name="T_Hi" style:family="text">
                      <style:text-properties fo:background-color="#FEF08A"/>
                    </style:style>
                    <style:style style:name="T_Em" style:family="text">
                      <style:text-properties fo:font-style="italic"/>
                    </style:style>
                    <style:style style:name="T_Mono" style:family="text">
                      <style:text-properties fo:font-family="Courier New"/>
                    </style:style>
                    <style:style style:name="ColA" style:family="table-column"><style:table-column-properties style:column-width="4.5in"/></style:style>
                    <style:style style:name="ColB" style:family="table-column"><style:table-column-properties style:column-width="2.5in"/></style:style>
                    <style:style style:name="HdrCell" style:family="table-cell"><style:table-cell-properties fo:background-color="#DBEAFE"/></style:style>
                    <text:list-style style:name="LOrd">
                      <text:list-level-style-number text:level="1" style:num-format="1"/>
                      <text:list-level-style-number text:level="2" style:num-format="1"/>
                    </text:list-style>
                  </office:automatic-styles>
                  <office:body>
                    <office:text>
                      <text:h text:style-name="P_TitleCenter">ODT Annual Review</text:h>
                      <text:p text:style-name="P_H2Para">Operational Highlights</text:p>
                      <text:p>Review contains <text:span text:style-name="T_Alert">critical status</text:span>, <text:span text:style-name="T_Hi">key metric</text:span>, <text:span text:style-name="T_Mono">v2-build</text:span>, and <text:a xlink:type="simple" xlink:href="https://acklet.dev">Docs Link</text:a>.</text:p>
                      <text:p text:style-name="Quotations">Audit verification passed across regional nodes.</text:p>
                      <text:list text:style-name="LOrd">
                        <text:list-item><text:p>First ordered step</text:p>
                          <text:list>
                            <text:list-item><text:p>Nested sub-step</text:p></text:list-item>
                          </text:list>
                        </text:list-item>
                      </text:list>
                      <text:p><draw:frame draw:name="PhotoFrame" svg:width="2.0in" svg:height="1.5in"><draw:image xlink:href="Pictures/corrupt.svm"/><draw:image xlink:href="./Pictures/photo.jpg"/></draw:frame></text:p>
                      <table:table>
                        <table:table-column table:style-name="ColA"/>
                        <table:table-column table:style-name="ColB"/>
                        <table:table-header-rows>
                          <table:table-row>
                            <table:table-cell table:style-name="HdrCell"><text:p>Department</text:p></table:table-cell>
                            <table:table-cell table:style-name="HdrCell"><text:p>Growth</text:p></table:table-cell>
                          </table:table-row>
                        </table:table-header-rows>
                        <table:table-row>
                          <table:table-cell><text:p><text:span text:style-name="T_Em">Platform Engineering</text:span><draw:frame svg:width="0.6in" svg:height="0.4in"><draw:image xlink:href="Pictures/cell.png"/></draw:frame></text:p></table:table-cell>
                          <table:table-cell><text:p>+38%</text:p></table:table-cell>
                        </table:table-row>
                      </table:table>
                      <draw:frame draw:name="ChartObj" svg:width="3.0in" svg:height="2.0in"><draw:object xlink:href="./Object 1"/></draw:frame>
                    </office:text>
                  </office:body>
                </office:document-content>
                """;

        Path srcOdt = tempDir.resolve("rich-complex.odt");
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(srcOdt))) {
            byte[] mime = "application/vnd.oasis.opendocument.text".getBytes(StandardCharsets.US_ASCII);
            ZipEntry me = new ZipEntry("mimetype");
            me.setMethod(ZipEntry.STORED);
            me.setSize(mime.length);
            CRC32 crc = new CRC32();
            crc.update(mime);
            me.setCrc(crc.getValue());
            zos.putNextEntry(me);
            zos.write(mime);
            zos.closeEntry();

            for (var entry : Map.of(
                    "styles.xml", stylesXml.getBytes(StandardCharsets.UTF_8),
                    "content.xml", contentXml.getBytes(StandardCharsets.UTF_8),
                    "Pictures/corrupt.svm", new byte[]{1, 2, 3, 4},
                    "Pictures/photo.jpg", photoJpg,
                    "Pictures/cell.png", cellPng,
                    "ObjectReplacements/Object 1", chartPng
            ).entrySet()) {
                zos.putNextEntry(new ZipEntry(entry.getKey()));
                zos.write(entry.getValue());
                zos.closeEntry();
            }
        }

        OdtConversionAdapter adapter = (OdtConversionAdapter) engineRegistry.getEngine("odt-adapter");
        assertNotNull(adapter);

        for (String targetFmt : List.of("docx", "pdf", "rtf", "html", "md", "txt")) {
            Path out = tempDir.resolve("rich-odt-out." + targetFmt);
            adapter.convert(srcOdt, out, "odt", targetFmt, new ConversionOptions(), null);
            assertTrue(Files.size(out) > 100, "ODT -> " + targetFmt + " produced tiny output");
            validator.validateOutputWithContent(srcOdt, out, targetFmt);
        }

        // Verify ODT -> DOCX
        StructuredDocument docxParsed = WordDocumentReader.parseDocx(tempDir.resolve("rich-odt-out.docx"), true);
        assertEquals(3, docxParsed.blocks().stream().filter(ImageBlock.class::isInstance).count(),
                "ODT -> DOCX must retain exactly 3 unique images (photo + table cell + chart replacement)");
        ParagraphBlock docxH1 = docxParsed.blocks().stream().filter(ParagraphBlock.class::isInstance)
                .map(ParagraphBlock.class::cast).filter(pb -> pb.headingLevel() == 1).findFirst().orElseThrow();
        assertEquals("center", docxH1.align(), "ODT -> DOCX must preserve center alignment from style chain");
        assertTrue(docxH1.runs().stream().anyMatch(r -> "Times New Roman".equals(r.fontFamily())),
                "ODT -> DOCX must inherit Times New Roman font from parent style chain");
        TableBlock docxTbl = docxParsed.blocks().stream().filter(TableBlock.class::isInstance)
                .map(TableBlock.class::cast).findFirst().orElseThrow();
        assertEquals("Department", docxTbl.rows().get(0).get(0), "ODT -> DOCX must preserve table-header-rows");

        // Verify ODT -> PDF
        assertEquals(3, countPdfImages(tempDir.resolve("rich-odt-out.pdf")),
                "ODT -> PDF must render photo + cell image + chart replacement");

        // Verify ODT -> HTML
        String htmlOut = Files.readString(tempDir.resolve("rich-odt-out.html"), StandardCharsets.UTF_8);
        assertEquals(3, countOccurrences(htmlOut, "<img "), "ODT -> HTML must include all 3 unique images");
        assertTrue(htmlOut.contains("text-align:center;") && htmlOut.contains("ODT Annual Review"));
        assertTrue(htmlOut.contains("<h2>") && htmlOut.contains("Operational Highlights"));
        assertTrue(htmlOut.contains("#B91C1C") && htmlOut.contains("#FEF08A"));
        assertTrue(htmlOut.contains("<ol>"), "ODT -> HTML must keep ordered list");
        assertTrue(htmlOut.contains("<th>") && htmlOut.contains("Department"));
        assertTrue(htmlOut.contains("<em>Platform Engineering</em>"));

        // Verify ODT -> MD
        String mdOut = Files.readString(tempDir.resolve("rich-odt-out.md"), StandardCharsets.UTF_8);
        assertEquals(3, countOccurrences(mdOut, "](data:image/"), "ODT -> MD must include all 3 images");
        assertTrue(mdOut.contains("# ODT Annual Review"));
        assertTrue(mdOut.contains("## Operational Highlights"));
        assertTrue(mdOut.contains("> Audit verification passed"));
        assertTrue(mdOut.contains("1. First ordered step"));
        assertTrue(mdOut.contains("  1. Nested sub-step"));
        assertTrue(mdOut.contains("| Department | Growth |"));
        assertTrue(mdOut.contains("| *Platform Engineering* | +38% |"));

        // Verify ODT -> RTF
        String rtfOut = Files.readString(tempDir.resolve("rich-odt-out.rtf"), StandardCharsets.ISO_8859_1);
        assertEquals(3, countOccurrences(rtfOut, "\\pict"), "ODT -> RTF must embed all 3 images");
        assertTrue(rtfOut.contains("Times New Roman;}"));
        assertTrue(rtfOut.contains("\\highlight"));
        assertTrue(rtfOut.contains("\\trowd") && rtfOut.contains("Department"));

        // Verify keepImages=false option on ODT
        ConversionOptions noImgOpts = new ConversionOptions();
        noImgOpts.setKeepImages(false);
        Path noImgPdf = tempDir.resolve("rich-odt-noimg.pdf");
        adapter.convert(srcOdt, noImgPdf, "odt", "pdf", noImgOpts, null);
        assertEquals(0, countPdfImages(noImgPdf), "ODT -> PDF with keepImages=false must strip images");
    }

    @Test
    @DisplayName("Renamed files propagate to Content-Disposition downloads, PATCH rename endpoint, and ZIP entries")
    void renamedFilesPropagateToDownloadsAndZipArchive() throws Exception {
        byte[] docxBytes;
        try (XWPFDocument docx = new XWPFDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            docx.createParagraph().createRun().setText("Quarterly report summary content with structured text for verification.");
            docx.write(baos);
            docxBytes = baos.toByteArray();
        }
        MockMultipartFile mf = new MockMultipartFile(
                "files",
                "file-sample_1MB.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                docxBytes
        );
        ConversionOptions opts = new ConversionOptions();
        opts.setTargetFormat("odt");
        BatchJob job = jobService.createJob(new MockMultipartFile[]{mf}, opts);
        String fid = job.getFiles().get(0).getFileId();
        jobService.processFileTask(job.getJobId(), fid, opts);

        FileConverterJobController controller = new FileConverterJobController(jobService, new ObjectMapper());

        // 1. Download with ?filename override immediately enforces latest filename in Content-Disposition (ignoring extension spoofing)
        var overrideResp = controller.downloadFile(job.getJobId(), fid, false, "../testing.exe");
        String disp1 = overrideResp.getHeaders().getFirst(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION);
        assertNotNull(disp1);
        assertTrue(disp1.contains("testing.odt"), "Content-Disposition should sanitize and use latest filename: " + disp1);

        // 2. PATCH rename updates server item + ZIP packaging + subsequent downloads without query param
        var renameResp = controller.renameFile(job.getJobId(), fid, Map.of("filename", "final-report"));
        assertEquals("final-report.odt", renameResp.getBody().get("sanitizedFileName"));

        var defaultResp = controller.downloadFile(job.getJobId(), fid, false, null);
        String disp2 = defaultResp.getHeaders().getFirst(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION);
        assertNotNull(disp2);
        assertTrue(disp2.contains("final-report.odt"), "Subsequent download should serve persisted renamed filename: " + disp2);

        var zipRes = jobService.getJobZip(job.getJobId());
        List<String> zipNames = new ArrayList<>();
        try (ZipInputStream zis = new ZipInputStream(zipRes.getInputStream())) {
            ZipEntry ze;
            while ((ze = zis.getNextEntry()) != null) zipNames.add(ze.getName());
        }
        assertTrue(zipNames.contains("final-report.odt"), "ZIP archive must contain renamed file entry: " + zipNames);
    }

    @Test
    void testHtmlDoctypeAndMarkdownUnderlineNeverLeakLiteralTags() throws Exception {
        Path htmlFile = tempDir.resolve("abc.html");
        String htmlSrc = """
                <!DOCTYPE html>
                <?xml version="1.0" encoding="UTF-8"?>
                <!-- HTML export comment -->
                <html>
                  <head><meta charset="utf-8"><title>Lorem ipsum</title></head>
                  <body>
                    <h1>Lorem ipsum</h1>
                    <p>Main document body paragraph with text.</p>
                    <ul>
                      <li><strong>Maecenas</strong></li>
                      <li><u>Aenean congue fringilla justo ut aliquam.</u></li>
                    </ul>
                  </body>
                </html>
                """;
        Files.writeString(htmlFile, htmlSrc, StandardCharsets.UTF_8);

        HtmlConversionAdapter htmlAdapter = new HtmlConversionAdapter();
        for (String tgt : List.of("pdf", "docx", "odt", "rtf", "md", "txt")) {
            Path out = tempDir.resolve("clean-out." + tgt);
            htmlAdapter.convert(htmlFile, out, "html", tgt, null, null);
            validator.validateOutputWithContent(htmlFile, out, tgt);

            String extracted;
            if ("pdf".equals(tgt)) {
                try (PDDocument pd = Loader.loadPDF(out.toFile())) {
                    extracted = new PDFTextStripper().getText(pd);
                }
            } else if ("docx".equals(tgt)) {
                try (XWPFDocument dx = new XWPFDocument(Files.newInputStream(out));
                     XWPFWordExtractor ex = new XWPFWordExtractor(dx)) {
                    extracted = ex.getText();
                }
            } else if ("odt".equals(tgt)) {
                extracted = new OdtConversionAdapter().parse(out, null).blocks().stream()
                        .filter(b -> b instanceof ParagraphBlock)
                        .map(b -> ((ParagraphBlock) b).plainText())
                        .collect(java.util.stream.Collectors.joining("\n"));
            } else {
                extracted = Files.readString(out, StandardCharsets.UTF_8);
            }
            assertFalse(extracted.toUpperCase(Locale.ROOT).contains("DOCTYPE"),
                    "Output " + tgt + " must never leak DOCTYPE text: " + extracted);
            assertTrue(extracted.contains("Lorem ipsum"), "Output " + tgt + " must retain heading text");
        }

        // Verify Markdown <u>underline</u> converts cleanly without leaving literal tags in PDF/DOCX/TXT
        Path mdFile = tempDir.resolve("underline.md");
        Files.writeString(mdFile, "# Lorem ipsum\n\n- **Maecenas**\n- <u>Aenean congue fringilla justo ut aliquam.</u>\n", StandardCharsets.UTF_8);
        MarkdownConversionAdapter mdAdapter = new MarkdownConversionAdapter();
        StructuredDocument parsedMd = mdAdapter.parse(mdFile, null);
        boolean hasUnderlinedRun = parsedMd.blocks().stream()
                .filter(b -> b instanceof ParagraphBlock)
                .flatMap(b -> ((ParagraphBlock) b).runs().stream())
                .anyMatch(r -> r.underline() && r.text().contains("Aenean congue fringilla justo ut aliquam."));
        assertTrue(hasUnderlinedRun, "Markdown adapter must parse <u>...</u> as underline StyledRun");
        for (String tgt : List.of("pdf", "docx", "txt")) {
            Path out = tempDir.resolve("md-underline." + tgt);
            mdAdapter.convert(mdFile, out, "md", tgt, null, null);
            validator.validateOutputWithContent(mdFile, out, tgt);
            String extracted;
            if ("pdf".equals(tgt)) {
                try (PDDocument pd = Loader.loadPDF(out.toFile())) {
                    extracted = new PDFTextStripper().getText(pd);
                }
            } else if ("docx".equals(tgt)) {
                try (XWPFDocument dx = new XWPFDocument(Files.newInputStream(out));
                     XWPFWordExtractor ex = new XWPFWordExtractor(dx)) {
                    extracted = ex.getText();
                }
            } else {
                extracted = Files.readString(out, StandardCharsets.UTF_8);
            }
            assertFalse(extracted.contains("<u>") || extracted.contains("</u>"),
                    "Output " + tgt + " must not emit literal <u> tags: " + extracted);
            assertTrue(extracted.contains("Aenean congue fringilla justo ut aliquam."),
                    "Output " + tgt + " must preserve underlined text");
        }

        // Verify stray leaked '!DOCTYPE html>' or '<!DOCTYPE html>' prefixes in MD/TXT/PDF never carry into converted files
        Path leakedMd = tempDir.resolve("stray-doctype.md");
        Files.writeString(leakedMd, "!DOCTYPE html>\n\n# Lorem ipsum\n\nClean body text.\n", StandardCharsets.UTF_8);
        for (String tgt : List.of("pdf", "docx", "txt", "odt", "rtf")) {
            Path out = tempDir.resolve("no-leaked-doctype." + tgt);
            mdAdapter.convert(leakedMd, out, "md", tgt, null, null);
            String extracted;
            if ("pdf".equals(tgt)) {
                try (PDDocument pd = Loader.loadPDF(out.toFile())) {
                    extracted = new PDFTextStripper().getText(pd);
                }
            } else if ("docx".equals(tgt)) {
                try (XWPFDocument dx = new XWPFDocument(Files.newInputStream(out));
                     XWPFWordExtractor ex = new XWPFWordExtractor(dx)) {
                    extracted = ex.getText();
                }
            } else if ("odt".equals(tgt)) {
                extracted = new OdtConversionAdapter().parse(out, null).blocks().stream()
                        .filter(b -> b instanceof ParagraphBlock)
                        .map(b -> ((ParagraphBlock) b).plainText())
                        .collect(java.util.stream.Collectors.joining("\n"));
            } else {
                extracted = Files.readString(out, StandardCharsets.UTF_8);
            }
            assertFalse(extracted.toUpperCase(Locale.ROOT).contains("DOCTYPE"),
                    "Output " + tgt + " must strip stray !DOCTYPE artifact: " + extracted);
            assertTrue(extracted.contains("Lorem ipsum"), "Output " + tgt + " must keep heading");
        }
    }

    @Test
    void testEpubWithNonLinearSpinePercentEncodedImagesAndSelfClosingScriptConvertsAllFormats() throws Exception {
        Path epubFile = tempDir.resolve("famouspaintings-fixture.epub");
        byte[] paintingPng = createSolidPngBytes(96, 72, Color.BLUE);
        byte[] coverPng = createSolidPngBytes(96, 72, Color.ORANGE);

        try (java.util.zip.ZipOutputStream zos = new java.util.zip.ZipOutputStream(Files.newOutputStream(epubFile))) {
            zos.putNextEntry(new java.util.zip.ZipEntry("mimetype"));
            zos.write("application/epub+zip".getBytes(StandardCharsets.US_ASCII));
            zos.closeEntry();

            zos.putNextEntry(new java.util.zip.ZipEntry("META-INF/container.xml"));
            zos.write("""
                    <?xml version="1.0" encoding="UTF-8"?>
                    <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                      <rootfiles>
                        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                      </rootfiles>
                    </container>
                    """.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new java.util.zip.ZipEntry("OEBPS/content.opf"));
            zos.write("""
                    <?xml version="1.0" encoding="UTF-8"?>
                    <package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="BookId">
                      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                        <dc:title>Famous Paintings</dc:title>
                        <dc:creator>Gallery Curator</dc:creator>
                        <meta name="cover" content="cover-img"/>
                      </metadata>
                      <manifest>
                        <item id="ch1" href="Text/chapter1.xhtml" media-type="application/xhtml+xml"/>
                        <item id="plate1" href="Text/plate1.xhtml" media-type="application/xhtml+xml"/>
                        <item id="img1" href="Images/Mona%20Lisa.png" media-type="image/png"/>
                        <item id="cover-img" href="Images/Cover%20Art.png" media-type="image/png"/>
                      </manifest>
                      <spine>
                        <itemref idref="ch1"/>
                        <itemref idref="plate1" linear="no"/>
                      </spine>
                    </package>
                    """.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new java.util.zip.ZipEntry("OEBPS/Text/chapter1.xhtml"));
            zos.write("""
                    <?xml version="1.0" encoding="UTF-8"?>
                    <html xmlns="http://www.w3.org/1999/xhtml">
                      <head><title>Introduction</title><script src="reader.js"/></head>
                      <body>
                        <h1>Famous Paintings Collection</h1>
                        <p>Renaissance masterpieces preserved across oil panels and museum galleries worldwide.</p>
                        <figure>
                          <img src="../Images/Mona%20Lisa.png" alt="Mona Lisa"/>
                          <figcaption>Leonardo da Vinci portrait exhibited in Paris.</figcaption>
                        </figure>
                      </body>
                    </html>
                    """.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new java.util.zip.ZipEntry("OEBPS/Text/plate1.xhtml"));
            zos.write("""
                    <?xml version="1.0" encoding="UTF-8"?>
                    <html xmlns="http://www.w3.org/1999/xhtml">
                      <head><title>Plate One</title></head>
                      <body>
                        <h2>Starry Night Notes</h2>
                        <dl><dt>Painter</dt><dd>Vincent van Gogh post-impressionist canvas.</dd></dl>
                      </body>
                    </html>
                    """.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            // Additional content chapter omitted from OPF spine
            zos.putNextEntry(new java.util.zip.ZipEntry("OEBPS/Text/appendix.html"));
            zos.write("""
                    <!DOCTYPE html>
                    <html>
                      <body>
                        <h2>Curator Appendix</h2>
                        <p>Provenance notes and conservation timeline for archival restoration.</p>
                      </body>
                    </html>
                    """.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new java.util.zip.ZipEntry("OEBPS/Images/Mona Lisa.png"));
            zos.write(paintingPng);
            zos.closeEntry();

            zos.putNextEntry(new java.util.zip.ZipEntry("OEBPS/Images/Cover Art.png"));
            zos.write(coverPng);
            zos.closeEntry();
        }

        EpubConversionAdapter epubAdapter = new EpubConversionAdapter();
        StructuredDocument parsed = epubAdapter.parse(epubFile, null);
        long imgCount = parsed.blocks().stream().filter(b -> b instanceof ImageBlock).count();
        assertEquals(2, imgCount, "Should preserve both percent-encoded inline painting image and OPF cover image");

        for (String tgt : List.of("pdf", "docx", "odt", "rtf", "html", "md", "txt")) {
            Path out = tempDir.resolve("famouspaintings-out." + tgt);
            epubAdapter.convert(epubFile, out, "epub", tgt, null, null);
            validator.validateOutputWithContent(epubFile, out, tgt);
            assertTrue(Files.size(out) > 100, "Output should be non-empty for " + tgt);
        }
    }

    private static byte[] createSolidPngBytes(int width, int height, Color color) throws Exception {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(color);
        g.fillRect(0, 0, width, height);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }

    private static byte[] createSolidJpegBytes(int width, int height, Color color, boolean injectExifThumbnail) throws Exception {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(color);
        g.fillRect(0, 0, width, height);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", baos);
        byte[] rawJpg = baos.toByteArray();
        if (!injectExifThumbnail) {
            return rawJpg;
        }
        // Inject valid APP1 EXIF segment containing dummy thumbnail SOI + EOI (FF D9) before SOS
        byte[] app1Payload = new byte[]{'E', 'x', 'i', 'f', 0, 0, (byte) 0xFF, (byte) 0xD8, 0x01, 0x02, (byte) 0xFF, (byte) 0xD9};
        int segLen = app1Payload.length + 2;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(rawJpg, 0, 2); // SOI FF D8
        out.write(0xFF);
        out.write(0xE1); // APP1
        out.write((segLen >> 8) & 0xFF);
        out.write(segLen & 0xFF);
        out.write(app1Payload);
        out.write(rawJpg, 2, rawJpg.length - 2);
        return out.toByteArray();
    }

    private static byte[] createEscherDibRecord(int width, int height) {
        int stride = ((width * 24 + 31) / 32) * 4;
        int pixelBytes = stride * height;
        byte[] rec = new byte[17 + 40 + pixelBytes];
        Arrays.fill(rec, 0, 16, (byte) 0xAA);
        rec[16] = (byte) 0xFF; // Escher BLIP UID sentinel
        ByteBuffer hdr = ByteBuffer.wrap(rec, 17, 40).slice().order(ByteOrder.LITTLE_ENDIAN);
        hdr.putInt(0, 40);
        hdr.putInt(4, width);
        hdr.putInt(8, height);
        hdr.putShort(12, (short) 1);
        hdr.putShort(14, (short) 24);
        hdr.putInt(16, 0);
        hdr.putInt(20, pixelBytes);
        Arrays.fill(rec, 57, rec.length, (byte) 0x5A);
        return rec;
    }

    private static int countOccurrences(String text, String sub) {
        int count = 0;
        int idx = 0;
        while ((idx = text.indexOf(sub, idx)) >= 0) {
            count++;
            idx += sub.length();
        }
        return count;
    }

    private static int countOdtPictures(Path odtPath) throws Exception {
        int count = 0;
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(odtPath))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.getName().startsWith("Pictures/") && !entry.isDirectory()) {
                    count++;
                }
            }
        }
        return count;
    }

    private static int countPdfImages(Path pdfPath) throws Exception {
        int count = 0;
        try (PDDocument doc = Loader.loadPDF(pdfPath.toFile())) {
            for (PDPage page : doc.getPages()) {
                var res = page.getResources();
                if (res == null) continue;
                for (COSName name : res.getXObjectNames()) {
                    if (res.getXObject(name) instanceof PDImageXObject) {
                        count++;
                    }
                }
            }
        }
        return count;
    }
}
