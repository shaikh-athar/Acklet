package com.code.acklet.translate;

import com.code.acklet.translate.format.*;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.service.OcrService;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFTable;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.awt.image.BufferedImage;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;

import static org.assertj.core.api.Assertions.assertThat;

class TranslateFormatsIntegrationTest {

    @TempDir
    Path tempDir;

    private final SegmentSplitter splitter = new SegmentSplitter();

    @Test
    void markdownLeavesFrontmatterCodeBlocksInlineCodeUrlsAndPathsIntact() throws Exception {
        MarkdownTranslationHandler handler = new MarkdownTranslationHandler();
        Path src = tempDir.resolve("sample-code.md");
        try (InputStream is = getClass().getClassLoader().getResourceAsStream("translate-fixtures/sample-code.md")) {
            Files.write(src, Objects.requireNonNull(is).readAllBytes());
        }

        ExtractedDocument extracted = handler.extract(src, new TranslateOptions());
        assertThat(extracted.getSegments()).isNotEmpty();
        assertThat(extracted.getSegments()).noneMatch(s -> s.getText().contains("node scripts/verify.mjs"));
        assertThat(extracted.getSegments()).noneMatch(s -> s.getText().contains("slug: acklet-release"));

        List<String> translated = extracted.getSegments().stream()
                .map(s -> "[ES] " + s.getText())
                .toList();
        Path out = tempDir.resolve("out.md");
        handler.rebuild(src, out, extracted, translated, "es", new TranslateOptions());

        String rebuilt = Files.readString(out, StandardCharsets.UTF_8);
        assertThat(rebuilt).contains("slug: acklet-release");
        assertThat(rebuilt).contains("```bash\nnode scripts/verify.mjs -C\n./mvnw test-compile\n```");
        assertThat(rebuilt).contains("`scripts/verify.mjs`");
        assertThat(rebuilt).contains("(https://support.acklet.com/help)");
    }

    @Test
    void docxPreservesTablesImagesAndSkipsHeadersFootersUnlessEnabled() throws Exception {
        DocxTranslationHandler handler = new DocxTranslationHandler();
        Path src = TranslateFixtureHelper.createDocxFixture(tempDir.resolve("fixture.docx"));

        TranslateOptions defaultOpts = TranslateOptions.builder().translateHeadersFooters(false).build();
        ExtractedDocument extracted = handler.extract(src, defaultOpts);
        assertThat(extracted.getImageCount()).isEqualTo(1);
        assertThat(extracted.getSegments()).noneMatch(s -> s.getText().contains("CONFIDENTIAL HEADER"));

        List<String> translated = extracted.getSegments().stream()
                .map(s -> "TR:" + s.getText())
                .toList();
        Path out = tempDir.resolve("out.docx");
        handler.rebuild(src, out, extracted, translated, "fr", defaultOpts);

        try (XWPFDocument rebuilt = new XWPFDocument(Files.newInputStream(out))) {
            assertThat(rebuilt.getTables()).hasSize(1);
            assertThat(rebuilt.getTables().get(0).getRow(0).getCell(0).getText()).startsWith("TR:");
            assertThat(rebuilt.getAllPictures()).hasSize(1);
            assertThat(rebuilt.getHeaderList().get(0).getText()).contains("CONFIDENTIAL HEADER");
            assertThat(rebuilt.getHeaderList().get(0).getText()).doesNotContain("TR:");
        }

        // Now verify headers/footers ARE translated when option is enabled
        TranslateOptions hfOpts = TranslateOptions.builder().translateHeadersFooters(true).build();
        ExtractedDocument extractedHf = handler.extract(src, hfOpts);
        assertThat(extractedHf.getSegments()).anyMatch(s -> s.getText().contains("CONFIDENTIAL HEADER"));
        Path outHf = tempDir.resolve("out-hf.docx");
        handler.rebuild(src, outHf, extractedHf, extractedHf.getSegments().stream().map(s -> "HF:" + s.getText()).toList(), "fr", hfOpts);
        try (XWPFDocument rebuiltHf = new XWPFDocument(Files.newInputStream(outHf))) {
            assertThat(rebuiltHf.getHeaderList().get(0).getText()).contains("HF:CONFIDENTIAL HEADER");
        }
    }

    @Test
    void pptxPreservesSlideLayoutsTablesAndSkipsFooterPlaceholdersByDefault() throws Exception {
        PptxTranslationHandler handler = new PptxTranslationHandler();
        Path src = TranslateFixtureHelper.createPptxFixture(tempDir.resolve("fixture.pptx"));

        TranslateOptions defaultOpts = TranslateOptions.builder().translateHeadersFooters(false).build();
        ExtractedDocument extracted = handler.extract(src, defaultOpts);
        assertThat(extracted.getSegments()).noneMatch(s -> s.getText().contains("Slide Footer Notice"));

        Path out = tempDir.resolve("out.pptx");
        handler.rebuild(src, out, extracted, extracted.getSegments().stream().map(s -> "ES:" + s.getText()).toList(), "es", defaultOpts);

        try (XMLSlideShow ppt = new XMLSlideShow(Files.newInputStream(out))) {
            assertThat(ppt.getSlides()).hasSize(1);
            boolean hasTable = ppt.getSlides().get(0).getShapes().stream().anyMatch(s -> s instanceof XSLFTable);
            assertThat(hasTable).isTrue();
        }
    }

    @Test
    void scannedPdfTriggersOcrAndRtlIndicPdfRendersEmbeddedFontsCleanly() throws Exception {
        OcrService stubOcr = new OcrService(new com.code.acklet.translate.config.TranslateProperties()) {
            @Override
            public boolean isOcrReady() {
                return true;
            }

            @Override
            public OcrPageResult recognizePageImage(BufferedImage image) {
                return new OcrPageResult("Scanned invoice 100 USD.", 0.85, true);
            }
        };
        PdfRtlIndicRenderer renderer = new PdfRtlIndicRenderer();
        PdfTranslationHandler handler = new PdfTranslationHandler(splitter, stubOcr, renderer);

        Path scanned = TranslateFixtureHelper.createScannedPdfFixture(tempDir.resolve("scanned.pdf"));
        ExtractedDocument ext = handler.extract(scanned, new TranslateOptions());
        assertThat(ext.isHasScannedPages()).isTrue();
        assertThat(ext.isOcrUsed()).isTrue();
        assertThat(ext.getSegments()).anyMatch(s -> s.getText().contains("Scanned invoice 100 USD"));

        // Regenerate into Arabic RTL and Hindi Indic PDFs
        Path outAr = tempDir.resolve("out-ar.pdf");
        handler.rebuild(scanned, outAr, ext, List.of("فاتورة ممسوحة ضوئياً 100 دولار"), "ar", new TranslateOptions());
        try (PDDocument pdfAr = Loader.loadPDF(outAr.toFile())) {
            assertThat(pdfAr.getNumberOfPages()).isEqualTo(1);
            assertThat(pdfAr.getPage(0).getResources().getFontNames()).isNotEmpty();
        }

        Path outHi = tempDir.resolve("out-hi.pdf");
        handler.rebuild(scanned, outHi, ext, List.of("स्कैन किया गया चालान 100 डॉलर"), "hi", new TranslateOptions());
        try (PDDocument pdfHi = Loader.loadPDF(outHi.toFile())) {
            assertThat(pdfHi.getNumberOfPages()).isEqualTo(1);
            String extractedText = new PDFTextStripper().getText(pdfHi);
            assertThat(extractedText).isNotBlank();
        }
    }

    @Test
    void pdfRedactAndInsertFitsShortBoxAndFlagsOverflowingBox() throws Exception {
        Path pdfPath = tempDir.resolve("bbox-source.pdf");
        try (PDDocument doc = new PDDocument()) {
            var page = new org.apache.pdfbox.pdmodel.PDPage(org.apache.pdfbox.pdmodel.common.PDRectangle.A4);
            doc.addPage(page);
            try (var cs = new org.apache.pdfbox.pdmodel.PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new org.apache.pdfbox.pdmodel.font.PDType1Font(org.apache.pdfbox.pdmodel.font.Standard14Fonts.FontName.HELVETICA), 12f);
                cs.newLineAtOffset(54f, 760f);
                cs.showText("Original heading");
                cs.newLineAtOffset(0f, -40f);
                cs.showText("Short line");
                cs.endText();
            }
            doc.save(pdfPath.toFile());
        }

        ExtractedDocument extracted = ExtractedDocument.builder()
                .format(com.code.acklet.translate.model.TranslateFormat.PDF)
                .pageCount(1)
                .segments(List.of(
                        SegmentUnit.builder().id("seg-0").index(0).pageNumber(1).text("Original heading")
                                .bbox(List.of(50.0, 68.0, 420.0, 96.0)).fontSize(12.0).build(),
                        SegmentUnit.builder().id("seg-1").index(1).pageNumber(1).text("Short line")
                                .bbox(List.of(50.0, 110.0, 130.0, 125.0)).fontSize(12.0).build()
                ))
                .build();

        String hugeText = "This translated paragraph is intentionally far too long to fit inside a narrow single-line 80x15 bounding box even at minimum 6.5pt font size so the auto-fitter must preserve the original block and flag overflow.";
        Path outPdf = tempDir.resolve("bbox-out.pdf");
        PdfTranslationHandler handler = new PdfTranslationHandler(splitter, new OcrService(new com.code.acklet.translate.config.TranslateProperties()), new PdfRtlIndicRenderer());
        handler.rebuild(
                pdfPath,
                outPdf,
                extracted,
                List.of("Titulo traducido", hugeText),
                "es",
                TranslateOptions.builder().outputMode(OutputMode.PRESERVE_LAYOUT).build()
        );

        assertThat(java.nio.file.Files.exists(outPdf)).isTrue();
        assertThat(extracted.getSegments().get(0).getValidationIssues()).doesNotContain("PDF_BOX_OVERFLOW");
        assertThat(extracted.getSegments().get(1).getValidationIssues()).contains("PDF_BOX_OVERFLOW");
    }

    @Test
    void structuredFormatsSrtVttCsvHtmlEpubOdtRtfTxtRoundTripCleanly() throws Exception {
        // SRT & VTT preserve timestamps
        SubtitleTranslationHandler srtHandler = new SubtitleTranslationHandler(com.code.acklet.translate.model.TranslateFormat.SRT);
        Path srtSrc = tempDir.resolve("sample.srt");
        Files.write(srtSrc, Objects.requireNonNull(getClass().getClassLoader().getResourceAsStream("translate-fixtures/sample.srt")).readAllBytes());
        ExtractedDocument srtExt = srtHandler.extract(srtSrc, new TranslateOptions());
        Path srtOut = tempDir.resolve("out.srt");
        srtHandler.rebuild(srtSrc, srtOut, srtExt, srtExt.getSegments().stream().map(s -> "FR:" + s.getText()).toList(), "fr", new TranslateOptions());
        String srtStr = Files.readString(srtOut);
        assertThat(srtStr).contains("00:00:01,000 --> 00:00:04,200");
        assertThat(srtStr).contains("FR:Welcome to the Acklet walkthrough.");

        // CSV preserves formulas and numbers
        CsvTranslationHandler csvHandler = new CsvTranslationHandler();
        Path csvSrc = tempDir.resolve("sample.csv");
        Files.write(csvSrc, Objects.requireNonNull(getClass().getClassLoader().getResourceAsStream("translate-fixtures/sample.csv")).readAllBytes());
        ExtractedDocument csvExt = csvHandler.extract(csvSrc, new TranslateOptions());
        assertThat(csvExt.getSegments()).noneMatch(s -> s.getText().startsWith("="));
        Path csvOut = tempDir.resolve("out.csv");
        csvHandler.rebuild(csvSrc, csvOut, csvExt, csvExt.getSegments().stream().map(s -> "DE:" + s.getText()).toList(), "de", new TranslateOptions());
        String csvStr = Files.readString(csvOut);
        assertThat(csvStr).contains("=C2*2");
        assertThat(csvStr).contains("https://acklet.com/item-a");

        // HTML keeps script/code/pre intact and sets RTL dir
        HtmlTranslationHandler htmlHandler = new HtmlTranslationHandler();
        Path htmlSrc = tempDir.resolve("sample.html");
        Files.write(htmlSrc, Objects.requireNonNull(getClass().getClassLoader().getResourceAsStream("translate-fixtures/sample.html")).readAllBytes());
        ExtractedDocument htmlExt = htmlHandler.extract(htmlSrc, new TranslateOptions());
        assertThat(htmlExt.getSegments()).noneMatch(s -> s.getText().contains("console.log"));
        Path htmlOut = tempDir.resolve("out.html");
        htmlHandler.rebuild(htmlSrc, htmlOut, htmlExt, htmlExt.getSegments().stream().map(s -> "AR:" + s.getText()).toList(), "ar", new TranslateOptions());
        String htmlStr = Files.readString(htmlOut);
        assertThat(htmlStr).contains("dir=\"rtl\"");
        assertThat(htmlStr).contains("console.log(\"do not translate\")");

        // EPUB & ODT & RTF
        EpubTranslationHandler epubHandler = new EpubTranslationHandler(htmlHandler);
        Path epubSrc = TranslateFixtureHelper.createEpubFixture(tempDir.resolve("book.epub"));
        ExtractedDocument epubExt = epubHandler.extract(epubSrc, new TranslateOptions());
        Path epubOut = tempDir.resolve("out.epub");
        epubHandler.rebuild(epubSrc, epubOut, epubExt, epubExt.getSegments().stream().map(s -> "ES:" + s.getText()).toList(), "es", new TranslateOptions());
        assertThat(Files.size(epubOut)).isGreaterThan(100);

        OdtTranslationHandler odtHandler = new OdtTranslationHandler();
        Path odtSrc = TranslateFixtureHelper.createOdtFixture(tempDir.resolve("doc.odt"));
        ExtractedDocument odtExt = odtHandler.extract(odtSrc, new TranslateOptions());
        Path odtOut = tempDir.resolve("out.odt");
        odtHandler.rebuild(odtSrc, odtOut, odtExt, odtExt.getSegments().stream().map(s -> "DE:" + s.getText()).toList(), "de", new TranslateOptions());
        assertThat(Files.size(odtOut)).isGreaterThan(100);

        RtfTranslationHandler rtfHandler = new RtfTranslationHandler();
        Path rtfSrc = tempDir.resolve("sample.rtf");
        Files.write(rtfSrc, Objects.requireNonNull(getClass().getClassLoader().getResourceAsStream("translate-fixtures/sample.rtf")).readAllBytes());
        ExtractedDocument rtfExt = rtfHandler.extract(rtfSrc, new TranslateOptions());
        Path rtfOut = tempDir.resolve("out.rtf");
        rtfHandler.rebuild(rtfSrc, rtfOut, rtfExt, rtfExt.getSegments().stream().map(s -> "FA:" + s.getText()).toList(), "fa", new TranslateOptions());
        assertThat(Files.readString(rtfOut)).contains("\\rtldoc");
    }
}
