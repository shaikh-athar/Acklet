package com.code.acklet.translate;

import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.format.*;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.service.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.awt.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Comprehensive Mode B ("same file, translated text") integration tests covering
 * all 13 formats, node-addressed mapping, structural integrity checks, overflow handling,
 * script-family regression, RTL bidi directionality, round-trip parity, and Mode A vs Mode B routing.
 */
class ModeBAllFormatsIntegrationTest {

    @TempDir
    Path tempDir;

    private final SegmentSplitter splitter = new SegmentSplitter();
    private final CsvTranslationHandler csvHandler = new CsvTranslationHandler();
    private final DocxTranslationHandler docxHandler = new DocxTranslationHandler();
    private final PptxTranslationHandler pptxHandler = new PptxTranslationHandler();
    private final XlsxTranslationHandler xlsxHandler = new XlsxTranslationHandler();
    private final MarkdownTranslationHandler mdHandler = new MarkdownTranslationHandler();
    private final TxtTranslationHandler txtHandler = new TxtTranslationHandler();
    private final RtfTranslationHandler rtfHandler = new RtfTranslationHandler();
    private final HtmlTranslationHandler htmlHandler = new HtmlTranslationHandler();
    private final EpubTranslationHandler epubHandler = new EpubTranslationHandler(htmlHandler);
    private final OdtTranslationHandler odtHandler = new OdtTranslationHandler();
    private final SubtitleTranslationHandler srtHandler = new SubtitleTranslationHandler(TranslateFormat.SRT);
    private final SubtitleTranslationHandler vttHandler = new SubtitleTranslationHandler(TranslateFormat.VTT);
    private final PdfTranslationHandler pdfHandler = new PdfTranslationHandler(splitter, new OcrService(new TranslateProperties()), new PdfRtlIndicRenderer());
    private final ModeBStructuralVerifier verifier = new ModeBStructuralVerifier(csvHandler);
    private final QaValidator qaValidator = new QaValidator();

    @Test
    void modeBFidelityTierAndGoldenStructuralIntegrityAcrossAll13Formats() throws Exception {
        for (TranslateFormat fmt : TranslateFormat.values()) {
            assertThat(fmt.getModeBFidelityTier()).isIn("FULL_FIDELITY", "IN_PLACE_LAYOUT");
        }
        assertThat(TranslateFormat.PDF.getModeBFidelityTier()).isEqualTo("IN_PLACE_LAYOUT");
        assertThat(TranslateFormat.XLSX.getModeBFidelityTier()).isEqualTo("FULL_FIDELITY");

        TranslateOptions opts = TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build();

        // 1. DOCX
        verifyFormatGolden(TranslateFixtureHelper.createDocxFixture(tempDir.resolve("g.docx")),
                tempDir.resolve("g-out.docx"), docxHandler, "es", opts);

        // 2. PPTX (skip notes by default; enable when requested)
        Path pptSrc = TranslateFixtureHelper.createPptxFixture(tempDir.resolve("g.pptx"));
        verifyFormatGolden(pptSrc, tempDir.resolve("g-out.pptx"), pptxHandler, "fr", opts);

        // 3. XLSX (preserves formulas, merged regions, images, flags formula literal)
        Path xlsxSrc = TranslateFixtureHelper.createXlsxFixture(tempDir.resolve("g.xlsx"));
        ExtractedDocument xlsxExt = verifyFormatGolden(xlsxSrc, tempDir.resolve("g-out.xlsx"), xlsxHandler, "de", opts);
        assertThat(xlsxExt.getFormulaLiteralFlags()).hasSize(1);
        assertThat(xlsxExt.getSegments()).noneMatch(s -> "SKU-1001".equals(s.getText()));
        try (XSSFWorkbook outWb = new XSSFWorkbook(Files.newInputStream(tempDir.resolve("g-out.xlsx")))) {
            var formulaCell = outWb.getSheetAt(0).getRow(1).getCell(2);
            assertThat(formulaCell.getCellType()).isEqualTo(CellType.FORMULA);
            assertThat(formulaCell.getCellFormula()).contains("High Growth");
        }
        QaReport xlsxQa = qaValidator.validate(xlsxExt, xlsxExt.getSegments().stream().map(s -> "DE:" + s.getText()).toList(), Map.of());
        assertThat(xlsxQa.getWarnings()).anyMatch(w -> w.getCategory() == QaCategory.XLSX_FORMULA_TEXT_LITERAL);

        // 4. CSV (keeps semicolon delimiter, BOM, CRLF, SKU codes, and formulas)
        Path csvSrc = tempDir.resolve("g.csv");
        Files.writeString(csvSrc, "\uFEFFid;name;amount;formula\r\nSKU-42;Alpha Report;100;=C2*2\r\n", StandardCharsets.UTF_8);
        ExtractedDocument csvExt = verifyFormatGolden(csvSrc, tempDir.resolve("g-out.csv"), csvHandler, "fr", opts);
        assertThat(csvExt.getSegments()).noneMatch(s -> s.getText().contains("SKU-42"));
        String csvOut = Files.readString(tempDir.resolve("g-out.csv"), StandardCharsets.UTF_8);
        assertThat(csvOut).contains(";").contains("SKU-42").contains("=C2*2");

        // 5. PDF (Mode B in-place redaction with PDFBox bounding boxes — never a flat text transcript)
        Path pdfSrc = TranslateFixtureHelper.createDigitalPdfFixture(tempDir.resolve("g.pdf"));
        ExtractedDocument pdfExt = verifyFormatGolden(pdfSrc, tempDir.resolve("g-out.pdf"), pdfHandler, "es", opts);
        assertThat(pdfExt.getSegments()).allSatisfy(s -> assertThat(s.getBbox()).hasSize(4));
        byte[] pdfMagic = Files.readAllBytes(tempDir.resolve("g-out.pdf"));
        assertThat(new String(pdfMagic, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

        // 6. MD
        Path mdSrc = tempDir.resolve("g.md");
        Files.writeString(mdSrc, "---\ntitle: Doc\n---\n\n# Heading\n\nSee [Acklet Docs](https://acklet.com/docs) and `mvn test` at ./scripts/run.sh.\n", StandardCharsets.UTF_8);
        verifyFormatGolden(mdSrc, tempDir.resolve("g-out.md"), mdHandler, "de", opts);
        assertThat(Files.readString(tempDir.resolve("g-out.md"))).contains("https://acklet.com/docs", "`mvn test`", "./scripts/run.sh");

        // 7. TXT (keeps UTF-8 BOM, CRLF, blank line, leading spaces)
        Path txtSrc = tempDir.resolve("g.txt");
        Files.writeString(txtSrc, "\uFEFF  Indented heading\r\n\r\n    Body line one.\r\n", StandardCharsets.UTF_8);
        verifyFormatGolden(txtSrc, tempDir.resolve("g-out.txt"), txtHandler, "es", opts);
        String txtOut = Files.readString(tempDir.resolve("g-out.txt"), StandardCharsets.UTF_8);
        assertThat(txtOut).startsWith("\uFEFF  ").contains("\r\n\r\n    ");

        // 8. RTF (in-place patch preserves header and \pict image)
        Path rtfSrc = TranslateFixtureHelper.createRichRtfFixture(tempDir.resolve("g.rtf"));
        ExtractedDocument rtfExt = verifyFormatGolden(rtfSrc, tempDir.resolve("g-out.rtf"), rtfHandler, "fr", opts);
        assertThat(rtfExt.getSegments()).noneMatch(s -> s.getText().contains("Header Secret Notice"));
        assertThat(Files.readString(tempDir.resolve("g-out.rtf"), StandardCharsets.US_ASCII))
                .contains("\\pict\\pngblip", "Header Secret Notice");

        // 9. HTML (attribute translation gated behind translateAttributes)
        Path htmlSrc = tempDir.resolve("g.html");
        Files.writeString(htmlSrc, "<html lang=\"en\"><body><p>Welcome <a href=\"https://acklet.com\">here</a>.</p><img src=\"a.png\" alt=\"Chart Graphic\"/><script>const x='ok';</script></body></html>", StandardCharsets.UTF_8);
        ExtractedDocument htmlNoAttr = verifyFormatGolden(htmlSrc, tempDir.resolve("g-out.html"), htmlHandler, "es", opts);
        assertThat(htmlNoAttr.getSegments()).noneMatch(s -> s.getText().equals("Chart Graphic"));

        // 10. EPUB & ODT & SRT & VTT
        verifyFormatGolden(TranslateFixtureHelper.createEpubFixture(tempDir.resolve("g.epub")),
                tempDir.resolve("g-out.epub"), epubHandler, "fr", opts);
        verifyFormatGolden(TranslateFixtureHelper.createOdtFixture(tempDir.resolve("g.odt")),
                tempDir.resolve("g-out.odt"), odtHandler, "de", opts);

        Path srtSrc = tempDir.resolve("g.srt");
        Files.writeString(srtSrc, "1\n00:00:01,000 --> 00:00:03,000\nHello world\n", StandardCharsets.UTF_8);
        verifyFormatGolden(srtSrc, tempDir.resolve("g-out.srt"), srtHandler, "es", opts);

        Path vttSrc = tempDir.resolve("g.vtt");
        Files.writeString(vttSrc, "WEBVTT\n\nNOTE ignore\n\n00:01.000 --> 00:04.000 align:start\nHello caption\n", StandardCharsets.UTF_8);
        verifyFormatGolden(vttSrc, tempDir.resolve("g-out.vtt"), vttHandler, "fr", opts);
        assertThat(Files.readString(tempDir.resolve("g-out.vtt"))).startsWith("WEBVTT").contains("NOTE ignore", "align:start");
    }

    @Test
    void pptxShapeAndPdfAndDocxCellOverflowPathsWorkAndFlaggedCleanly() throws Exception {
        // 1. PPTX narrow shape overflow + autofit check
        Path pptSrc = tempDir.resolve("narrow.pptx");
        try (XMLSlideShow ppt = new XMLSlideShow()) {
            var slide = ppt.createSlide();
            var box = slide.createTextBox();
            box.setAnchor(new Rectangle(20, 20, 90, 20));
            box.addNewTextParagraph().addNewTextRun().setText("Short text");
            ppt.write(Files.newOutputStream(pptSrc));
        }
        ExtractedDocument pptExt = pptxHandler.extract(pptSrc, TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        String huge = "This intentionally massive translated string exceeds a small 90x20 PowerPoint shape bounding box even when shrunk to minimum readable size.";
        Path pptOut = tempDir.resolve("narrow-out.pptx");
        pptxHandler.rebuild(pptSrc, pptOut, pptExt, List.of(huge), "es", TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        assertThat(pptExt.getSegments().get(0).isOverflowFlagged()).isTrue();
        assertThat(pptExt.getSegments().get(0).getValidationIssues()).contains("PPTX_SHAPE_OVERFLOW");
        try (XMLSlideShow pptCheck = new XMLSlideShow(Files.newInputStream(pptOut))) {
            XSLFTextShape shape = (XSLFTextShape) pptCheck.getSlides().get(0).getShapes().get(0);
            assertThat(shape.getTextAutofit().name()).isEqualTo("NORMAL");
        }

        // 2. DOCX table cell long text preserves table integrity and flags DOCX_OVERFLOW
        Path docxSrc = TranslateFixtureHelper.createDocxFixture(tempDir.resolve("cell-overflow.docx"));
        ExtractedDocument docxExt = docxHandler.extract(docxSrc, TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        List<String> longCellTgt = docxExt.getSegments().stream()
                .map(s -> "table_cell".equals(s.getNodeKind()) ? huge + " " + huge : "TR:" + s.getText())
                .toList();
        Path docxOut = tempDir.resolve("cell-overflow-out.docx");
        docxHandler.rebuild(docxSrc, docxOut, docxExt, longCellTgt, "fr", TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        assertThat(verifier.verify(docxSrc, docxOut, TranslateFormat.DOCX, docxExt, longCellTgt,
                TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build()).isPassed()).isTrue();
        assertThat(docxExt.getSegments().stream().anyMatch(s -> s.isOverflowFlagged() && s.getValidationIssues().contains("DOCX_OVERFLOW"))).isTrue();

        // 3. PDF narrow box overflow flags PDF_BOX_OVERFLOW
        Path pdfSrc = tempDir.resolve("narrow.pdf");
        try (PDDocument d = new PDDocument()) {
            PDPage p = new PDPage();
            d.addPage(p);
            try (PDPageContentStream cs = new PDPageContentStream(d, p)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(40, 720);
                cs.showText("Tiny");
                cs.endText();
            }
            d.save(pdfSrc.toFile());
        }
        ExtractedDocument pdfExt = ExtractedDocument.builder()
                .format(TranslateFormat.PDF).pageCount(1)
                .segments(List.of(SegmentUnit.builder().id("seg-0").index(0).nodeAddress("page=1;block=seg-0")
                        .pageNumber(1).text("Tiny").bbox(List.of(40.0, 65.0, 90.0, 80.0)).fontSize(11.0).build()))
                .build();
        pdfHandler.rebuild(pdfSrc, tempDir.resolve("narrow-out.pdf"), pdfExt, List.of(huge), "es",
                TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        assertThat(pdfExt.getSegments().get(0).isOverflowFlagged()).isTrue();
    }

    @Test
    void rtlUrduArabicAndRoundTripAndAllScriptFamiliesPassStructuralIntegrity() throws Exception {
        Path docxSrc = TranslateFixtureHelper.createDocxFixture(tempDir.resolve("rtl-rt.docx"));
        TranslateOptions opts = TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build();

        // Representative languages across every script family in SupportedLanguages
        List<String> samples = List.of("en", "es", "hi", "gu", "fa", "ar", "ru", "ja", "th");
        for (String lang : samples) {
            ExtractedDocument ext = docxHandler.extract(docxSrc, opts);
            String marker = switch (lang) {
                case "fa" -> "متن فارسی \u200F ";
                case "ar" -> "النص العربي \u200F ";
                case "hi" -> "हिंदी पाठ ";
                case "gu" -> "ગુજરાતી લખાણ ";
                default -> lang.toUpperCase(Locale.ROOT) + " text ";
            };
            List<String> tgts = ext.getSegments().stream().map(s -> marker + s.getText()).toList();
            Path out = tempDir.resolve("out-" + lang + ".docx");
            docxHandler.rebuild(docxSrc, out, ext, tgts, lang, opts);
            StructuralCheckResult res = verifier.verify(docxSrc, out, TranslateFormat.DOCX, ext, tgts, opts);
            assertThat(res.isPassed()).as("Mode B integrity for lang=" + lang).isTrue();

            if (SupportedLanguages.isRtl(lang)) {
                try (XWPFDocument d = new XWPFDocument(Files.newInputStream(out))) {
                    assertThat(d.getParagraphs().get(0).getCTP().getPPr().isSetBidi()).isTrue();
                    assertThat(d.getParagraphs().get(0).getText()).contains("\u200F");
                }
            }

            // Round-trip from rebuilt output back into source language
            ExtractedDocument rtExt = docxHandler.extract(out, opts);
            List<String> back = rtExt.getSegments().stream().map(s -> "EN:" + s.getText()).toList();
            Path rtOut = tempDir.resolve("rt-" + lang + ".docx");
            docxHandler.rebuild(out, rtOut, rtExt, back, "en", opts);
            assertThat(verifier.verify(out, rtOut, TranslateFormat.DOCX, rtExt, back, opts).isPassed()).isTrue();
        }
    }

    @Test
    void structuralVerifierFailsWhenMediaDeletedAndModeAvsModeBProduceDistinctOutputs() throws Exception {
        Path docxSrc = TranslateFixtureHelper.createDocxFixture(tempDir.resolve("src.docx"));
        ExtractedDocument ext = docxHandler.extract(docxSrc, TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        List<String> tgts = ext.getSegments().stream().map(s -> "ES:" + s.getText()).toList();

        // Tamper comparison: compare multi-image source against empty TXT-like DOCX missing media
        Path otherDocx = tempDir.resolve("no-media.docx");
        try (XWPFDocument d = new XWPFDocument()) {
            d.createParagraph().createRun().setText("Only text");
            d.write(Files.newOutputStream(otherDocx));
        }
        StructuralCheckResult failRes = verifier.verify(docxSrc, otherDocx, TranslateFormat.DOCX, ext, tgts,
                TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        assertThat(failRes.isPassed()).isFalse();
        assertThat(failRes.getFailures()).isNotEmpty();

        // Mode selection test: verify Mode A produces .txt while Mode B produces .docx via TranslateJobService
        TranslateProperties props = new TranslateProperties();
        props.setJobTtlMinutes(5);
        FormatHandlerRegistry registry = new FormatHandlerRegistry(List.of(docxHandler, txtHandler));
        TranslationEngine stub = new TranslationEngine() {
            @Override
            public String getActiveProviderName() { return "stub"; }
            @Override
            public boolean isReady() { return true; }
            @Override
            public String buildDocumentContext(List<SegmentUnit> segments, String s, String t, com.code.acklet.translate.model.TranslateTone tone) { return ""; }
            @Override
            public List<String> translateBatch(List<SegmentUnit> segments, String ctx, Map<String, String> rolling, String s, String t, com.code.acklet.translate.model.TranslateTone tone, Map<String, String> glossary) {
                return segments.stream().map(seg -> "[T] " + seg.getText()).toList();
            }
        };
        TranslateJobService svc = new TranslateJobService(props, new TranslateValidator(props), registry,
                new LanguageDetectionService(), stub, qaValidator, new OcrService(props));
        svc.init();
        try {
            byte[] bytes = Files.readAllBytes(docxSrc);
            var mfA = new org.springframework.mock.web.MockMultipartFile("files", "doc.docx",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes);
            TranslationJob jobA = svc.createJob(new org.springframework.mock.web.MockMultipartFile[]{mfA},
                    TranslateOptions.builder().sourceLanguage("en").targetLanguages(List.of("es")).outputMode(OutputMode.TEXT_ONLY).build());
            TranslationJob jobB = svc.createJob(new org.springframework.mock.web.MockMultipartFile[]{mfA},
                    TranslateOptions.builder().sourceLanguage("en").targetLanguages(List.of("es")).outputMode(OutputMode.PRESERVE_LAYOUT).build());

            long deadline = System.currentTimeMillis() + 5000;
            while (System.currentTimeMillis() < deadline && (jobA.getStatus() != TaskStatus.DONE || jobB.getStatus() != TaskStatus.DONE)) {
                Thread.sleep(50);
                jobA = svc.getJob(jobA.getJobId());
                jobB = svc.getJob(jobB.getJobId());
            }
            assertThat(jobA.getFiles().get(0).getTargets().get(0).getOutputFileName()).isEqualTo("doc_spa.txt");
            assertThat(jobB.getFiles().get(0).getTargets().get(0).getOutputFileName()).isEqualTo("doc_spa.docx");
            assertThat(jobB.getFiles().get(0).getTargets().get(0).getStructuralIntegrity()).isNotNull();
            assertThat(jobB.getFiles().get(0).getTargets().get(0).getStructuralIntegrity().isPassed()).isTrue();
        } finally {
            svc.shutdown();
        }
    }

    @Test
    void devanagariHarfBuzzPdfShapingSampledRedactionAndOverlapControl() throws Exception {
        // Build a PDF with a slate-mint tinted card background (226, 236, 231) and dark text
        Path coloredSrc = tempDir.resolve("alankar_sample.pdf");
        try (PDDocument d = new PDDocument()) {
            PDPage page = new PDPage(new org.apache.pdfbox.pdmodel.common.PDRectangle(600, 320));
            d.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(d, page)) {
                // Mint card at top=[40..220], left=[40..540] (PDF y=[100..280])
                cs.setNonStrokingColor(new Color(226, 236, 231));
                cs.addRect(40, 100, 500, 180);
                cs.fill();
                cs.beginText();
                cs.setNonStrokingColor(new Color(15, 23, 42));
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 13);
                cs.newLineAtOffset(60, 240);
                cs.showText("Title block placeholder");
                cs.newLineAtOffset(0, -45);
                cs.showText("Second card block");
                cs.endText();
            }
            d.save(coloredSrc.toFile());
        }

        PdfRtlIndicRenderer renderer = new PdfRtlIndicRenderer();
        Path coloredOut = tempDir.resolve("alankar_sample_hi.pdf");
        List<PdfRtlIndicRenderer.BoxReplacementItem> items = List.of(
                new PdfRtlIndicRenderer.BoxReplacementItem(
                        "seg-0", 1, List.of(56.0, 62.0, 480.0, 92.0), 13.0,
                        "Title block placeholder", "शब्दालंकार अर्थालंकार", false,
                        "CENTER", "TOP", List.of(40.0, 40.0, 540.0, 220.0), 1
                ),
                new PdfRtlIndicRenderer.BoxReplacementItem(
                        "seg-1", 1, List.of(56.0, 108.0, 480.0, 145.0), 12.0,
                        "Second card block", "रोल नंबर नबम्र", false,
                        "LEFT", "TOP", List.of(40.0, 40.0, 540.0, 220.0), 1
                )
        );
        var res = renderer.redactAndReplaceBoxes(coloredSrc, coloredOut, items, "hi", Map.of(), null);
        assertThat(res.replacedCount()).isEqualTo(2);
        assertThat(res.overflowSegmentIds()).isEmpty();

        // Verify ActualText + ToUnicode extraction & redaction background preserved mint tint (not white)
        try (PDDocument outDoc = Loader.loadPDF(coloredOut.toFile())) {
            String extractedText = new org.apache.pdfbox.text.PDFTextStripper().getText(outDoc);
            assertThat(extractedText).contains("शब्दालंकार").contains("रोल नंबर").contains("नबम्र");
            assertThat(extractedText).doesNotContain("Í").doesNotContain("µ").doesNotContain("Ė");

            var mcExtractor = new org.apache.pdfbox.text.PDFMarkedContentExtractor();
            mcExtractor.processPage(outDoc.getPage(0));
            String actualTexts = mcExtractor.getMarkedContents().stream()
                    .map(mc -> mc.getActualText())
                    .filter(Objects::nonNull)
                    .reduce("", (a, b) -> a + "\n" + b);
            assertThat(actualTexts).contains("शब्दालंकार").contains("अर्थालंकार").contains("रोल नंबर").contains("नबम्र");

            var pdfImg = new org.apache.pdfbox.rendering.PDFRenderer(outDoc).renderImageWithDPI(0, 150f);
            float scale = 150f / 72f;
            // Sample a cleared spot inside seg-0 card edge where old text sat -> must stay close to mint (226, 236, 231), NOT pure white (255,255,255)
            int rgb = pdfImg.getRGB(Math.round(62 * scale), Math.round(66 * scale));
            Color sampled = new Color(rgb);
            assertThat(sampled.getRed()).isBetween(205, 240);
            assertThat(sampled.getGreen()).isBetween(215, 248);
        }

        // Multi-language zero-overlap regression on PDF across script families (registry-driven)
        for (String lang : SupportedLanguages.all().stream().map(SupportedLanguages.LanguageInfo::code).toList()) {
            List<PdfRtlIndicRenderer.BoxReplacementItem> langItems = List.of(
                    new PdfRtlIndicRenderer.BoxReplacementItem("l0", 1, List.of(56.0, 62.0, 480.0, 92.0), 12.0,
                            "Roll No", lang + " Roll No", SupportedLanguages.isRtl(lang)),
                    new PdfRtlIndicRenderer.BoxReplacementItem("l1", 1, List.of(56.0, 108.0, 480.0, 145.0), 12.0,
                            "Title", lang + " Sample Block", SupportedLanguages.isRtl(lang))
            );
            Path langOut = tempDir.resolve("tinted_" + lang + ".pdf");
            var langRes = renderer.redactAndReplaceBoxes(coloredSrc, langOut, langItems, lang, Map.of(), null);
            assertThat(langRes.overflowSegmentIds()).as("No overlap/overflow for lang=" + lang).isEmpty();
        }
    }

    @Test
    void xlsxNarrowColumnOverflowFlagsQaAndSubtagFilenamesUseUnderscores() throws Exception {
        Path xlsxSrc = tempDir.resolve("narrow-col.xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            var sheet = wb.createSheet("Data");
            sheet.setColumnWidth(0, 8 * 256); // 8 chars wide
            var row = sheet.createRow(0);
            row.createCell(0).setCellValue("ID");
            wb.write(Files.newOutputStream(xlsxSrc));
        }
        ExtractedDocument xlsxExt = xlsxHandler.extract(xlsxSrc, TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        List<String> longCell = List.of("Identifier Description Exceeding Eight Chars");
        Path xlsxOut = tempDir.resolve("narrow-col-out.xlsx");
        xlsxHandler.rebuild(xlsxSrc, xlsxOut, xlsxExt, longCell, "es", TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build());
        assertThat(xlsxExt.getSegments().get(0).isOverflowFlagged()).isTrue();
        assertThat(xlsxExt.getSegments().get(0).getValidationIssues()).contains("XLSX_CELL_OVERFLOW");
        try (XSSFWorkbook checkWb = new XSSFWorkbook(Files.newInputStream(xlsxOut))) {
            assertThat(checkWb.getSheetAt(0).getColumnWidth(0)).isEqualTo(8 * 256);
        }
        QaReport qa = qaValidator.validate(xlsxExt, longCell, Map.of());
        assertThat(qa.getWarnings()).anyMatch(w -> w.getCategory() == QaCategory.XLSX_CELL_OVERFLOW);
    }

    @Test
    void pdfVerifierDetectsClippingResidualInkBgMismatchAndPassesAllScriptsCleanly() throws Exception {
        Path cardSrc = tempDir.resolve("card_verifier_src.pdf");
        try (PDDocument d = new PDDocument()) {
            PDPage page = new PDPage(new org.apache.pdfbox.pdmodel.common.PDRectangle(600, 320));
            d.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(d, page)) {
                cs.setNonStrokingColor(new Color(226, 236, 231));
                cs.addRect(40, 100, 500, 180);
                cs.fill();
                cs.beginText();
                cs.setNonStrokingColor(new Color(15, 23, 42));
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 13);
                cs.newLineAtOffset(60, 240);
                cs.showText("Source Header Block");
                cs.newLineAtOffset(0, -45);
                cs.showText("Source Body Block");
                cs.endText();
            }
            d.save(cardSrc.toFile());
        }

        // 1. Negative test: verifier must catch glyph clipping, wrong redaction background, and pairwise overlap
        PdfLayoutVerifier pdfVerifier = new PdfLayoutVerifier();
        var clipViolation = new PdfLayoutVerifier.PlacedBox(
                "clip-seg", 1, 56f, 60f, 552f, 95f, 12f,
                List.of(40.0, 40.0, 540.0, 220.0), new Color(226, 236, 231),
                56f, 60f, 180f, 82f, 56f, 60f, 180f, 82f, 56f, 60f, 180f, 82f
        );
        var bgViolation = new PdfLayoutVerifier.PlacedBox(
                "bg-seg", 1, 56f, 110f, 180f, 132f, 12f,
                List.of(40.0, 40.0, 540.0, 220.0), new Color(255, 255, 255), // wrong white bg over mint card (226, 236, 231)
                56f, 110f, 180f, 132f, 56f, 110f, 180f, 132f, 56f, 110f, 180f, 132f
        );
        var overlapPeer = new PdfLayoutVerifier.PlacedBox(
                "overlap-seg", 1, 60f, 70f, 200f, 100f, 12f,
                List.of(40.0, 40.0, 540.0, 220.0), new Color(226, 236, 231)
        );
        var negRes = pdfVerifier.verifyPdfLayout(cardSrc, cardSrc, List.of(clipViolation, bgViolation, overlapPeer), Map.of());
        assertThat(negRes.passed()).isFalse();
        assertThat(negRes.failureReasons().get("clip-seg")).contains("PDF_GLYPH_CLIPPED");
        assertThat(negRes.failureReasons().get("bg-seg")).contains("REDACTION_BG_MISMATCH");
        assertThat(negRes.failureReasons().get("overlap-seg")).contains("OVERLAPS_clip-seg");

        // 2. Negative test: unredacted source stroke inside source ink bbox outside placed box -> RESIDUAL_SOURCE_INK
        var unredactedInkCheck = new PdfLayoutVerifier.PlacedBox(
                "res-seg", 1, 58f, 62f, 90f, 78f, 11f,
                List.of(40.0, 40.0, 540.0, 220.0), new Color(226, 236, 231),
                58f, 62f, 220f, 86f, 58f, 62f, 95f, 82f, 58f, 62f, 220f, 86f
        );
        var resInk = pdfVerifier.verifyPdfLayout(cardSrc, cardSrc, List.of(unredactedInkCheck), Map.of());
        assertThat(resInk.failureReasons().get("res-seg")).contains("RESIDUAL_SOURCE_INK");

        // 3. Container clipping & verifier-clean regression across every language in the canonical registry
        PdfRtlIndicRenderer renderer = new PdfRtlIndicRenderer();
        for (String lang : SupportedLanguages.all().stream().map(SupportedLanguages.LanguageInfo::code).toList()) {
            List<PdfRtlIndicRenderer.BoxReplacementItem> langItems = List.of(
                    new PdfRtlIndicRenderer.BoxReplacementItem(
                            "s0", 1, List.of(58.0, 66.0, 260.0, 84.0), List.of(55.0, 58.0, 262.0, 86.0),
                            13.0, "Source Header Block", lang + " Header", SupportedLanguages.isRtl(lang),
                            "LEFT", "TOP", List.of(40.0, 40.0, 540.0, 220.0), List.of(226, 236, 231), 1
                    ),
                    new PdfRtlIndicRenderer.BoxReplacementItem(
                            "s1", 1, List.of(58.0, 110.0, 260.0, 128.0), List.of(55.0, 102.0, 262.0, 130.0),
                            13.0, "Source Body Block", lang + " Body", SupportedLanguages.isRtl(lang),
                            "LEFT", "TOP", List.of(40.0, 40.0, 540.0, 220.0), List.of(226, 236, 231), 1
                    )
            );
            Path langOut = tempDir.resolve("verified_" + lang + ".pdf");
            var res = renderer.redactAndReplaceBoxes(cardSrc, langOut, langItems, lang, Map.of(), null);
            assertThat(res.replacedCount()).as("Replaced count for " + lang).isEqualTo(2);
            assertThat(res.overflowSegmentIds()).as("No overflow/verifier failures for " + lang).isEmpty();
        }
    }

    @Test
    void vectorDiagramWarningAndLayoutCategoriesSurfaceInQaReport() {
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .segments(List.of(
                        SegmentUnit.builder()
                                .id("seg-0")
                                .index(0)
                                .text("અલંકાર")
                                .locationHint("Page 1")
                                .validationPassed(true)
                                .overflowFlagged(true)
                                .validationIssues(List.of("RESIDUAL_SOURCE_INK"))
                                .build(),
                        SegmentUnit.builder()
                                .id("seg-1")
                                .index(1)
                                .text("વ્યાખ્યા")
                                .locationHint("Page 2")
                                .validationPassed(true)
                                .overflowFlagged(true)
                                .validationIssues(List.of("PDF_GLYPH_CLIPPED"))
                                .build(),
                        SegmentUnit.builder()
                                .id("seg-2")
                                .index(2)
                                .text("ઉદાહરણ")
                                .locationHint("Page 3")
                                .validationPassed(true)
                                .overflowFlagged(true)
                                .validationIssues(List.of("REDACTION_BG_MISMATCH"))
                                .build()
                ))
                .vectorDiagramWarnings(List.of(
                        new VectorDiagramWarning(7, List.of(52.0, 75.0, 470.0, 494.0), "not translated (vector text)")
                ))
                .build();

        QaReport report = qaValidator.validate(doc, List.of("अलंकार", "परिभाषा", "उदाहरण"), Map.of());
        assertThat(report.getWarnings())
                .anyMatch(w -> w.getCategory() == QaCategory.UNTRANSLATED_VECTOR_TEXT
                        && w.getLocationHint().contains("Page 7")
                        && w.getMessage().contains("not translated (vector text)"));
        assertThat(report.getWarnings()).anyMatch(w -> w.getCategory() == QaCategory.RESIDUAL_SOURCE_INK);
        assertThat(report.getWarnings()).anyMatch(w -> w.getCategory() == QaCategory.PDF_GLYPH_CLIPPED);
        assertThat(report.getWarnings()).anyMatch(w -> w.getCategory() == QaCategory.REDACTION_BG_MISMATCH);
    }

    @Test
    void approachCSampledVerificationImageByteParityAndPageOrderPreserved() throws Exception {
        Path src = tempDir.resolve("approach-c-42p.pdf");
        Path out = tempDir.resolve("approach-c-42p_es.pdf");

        try (PDDocument doc = new PDDocument()) {
            var img = new java.awt.image.BufferedImage(24, 24, java.awt.image.BufferedImage.TYPE_INT_RGB);
            var g = img.createGraphics();
            g.setColor(new Color(20, 110, 210));
            g.fillRect(0, 0, 24, 24);
            g.dispose();
            var pdImg = org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory.createFromImage(doc, img);
            var font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

            for (int p = 1; p <= 42; p++) {
                PDPage page = new PDPage();
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    if (p == 1) {
                        cs.drawImage(pdImg, 60f, 520f, 72f, 72f);
                    }
                    cs.beginText();
                    cs.setFont(font, 12f);
                    cs.newLineAtOffset(60f, 700f);
                    cs.showText("Source block page " + p);
                    cs.endText();
                }
            }
            doc.save(src.toFile());
        }

        TranslateOptions opts = TranslateOptions.builder()
                .sourceLanguage("en")
                .outputMode(OutputMode.PRESERVE_LAYOUT)
                .build();
        ExtractedDocument ext = pdfHandler.extract(src, opts);
        assertThat(ext.getPageCount()).isEqualTo(42);
        assertThat(ext.getSegments()).hasSizeGreaterThanOrEqualTo(42);

        List<String> tgts = ext.getSegments().stream()
                .map(s -> "Translated block p" + s.getPageNumber() + " ok")
                .toList();
        pdfHandler.rebuild(src, out, ext, tgts, "es", opts);

        assertThat(ext.getVerificationSamplePages()).isBetween(10, 20);
        StructuralCheckResult integrity = verifier.verify(src, out, TranslateFormat.PDF, ext, tgts, opts);
        assertThat(integrity.isPassed())
                .as("Image bytes and page count must remain identical: " + integrity.getFailures())
                .isTrue();

        try (PDDocument outDoc = Loader.loadPDF(out.toFile())) {
            assertThat(outDoc.getNumberOfPages()).isEqualTo(42);
            var stripper = new org.apache.pdfbox.text.PDFTextStripper();
            stripper.setSuppressDuplicateOverlappingText(false);
            var mcExtractor = new org.apache.pdfbox.text.PDFMarkedContentExtractor();
            mcExtractor.processPage(outDoc.getPage(0));
            String actualP1 = mcExtractor.getMarkedContents().stream()
                    .map(mc -> mc.getActualText())
                    .filter(Objects::nonNull)
                    .reduce("", (a, b) -> a + "\n" + b);
            assertThat(actualP1).as("ActualText on p1 vs targets=" + tgts.get(0)).contains("Translated block p1 ok");
            for (int p = 1; p <= 42; p++) {
                stripper.setStartPage(p);
                stripper.setEndPage(p);
                String pageTxt = stripper.getText(outDoc);
                assertThat(pageTxt)
                        .as("Page order preserved at page " + p + " (targets[0]=" + tgts.get(0) + ", actualP1=" + actualP1 + ")")
                        .contains("Translated block p" + p + " ok");
                assertThat(pageTxt).doesNotContain("(cid:");
                assertThat(pageTxt).doesNotContain("[Page ");
            }
        }
    }

    private ExtractedDocument verifyFormatGolden(
            Path src,
            Path out,
            FormatTranslationHandler handler,
            String targetLang,
            TranslateOptions opts
    ) throws Exception {
        ExtractedDocument ext = handler.extract(src, opts);
        assertThat(ext.getSegments()).as("Extracted segments for " + handler.format()).isNotEmpty();
        assertThat(ext.getAddressMap()).hasSameSizeAs(ext.getSegments());

        List<String> tgts = ext.getSegments().stream()
                .map(s -> "[" + targetLang.toUpperCase(Locale.ROOT) + "] " + s.getText())
                .toList();
        handler.rebuild(src, out, ext, tgts, targetLang, opts);
        StructuralCheckResult res = verifier.verify(src, out, handler.format(), ext, tgts, opts);
        assertThat(res.isPassed())
                .as("Structural integrity for " + handler.format() + ": " + res.getFailures())
                .isTrue();
        return ext;
    }
}
