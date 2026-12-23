package com.code.acklet.translate;

import com.code.acklet.translate.config.TranslateProperties;
import com.code.acklet.translate.format.*;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.model.TranslateTone;
import com.code.acklet.translate.service.*;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class TranslateCoverageAndGlossaryTest {

    @TempDir
    Path tempDir;

    @Test
    void documentGlossaryLocksGujaratiDoctorNameAndIsbnConsistentlyAcrossPages() {
        DocumentGlossaryBuilder builder = new DocumentGlossaryBuilder();
        List<SegmentUnit> segments = List.of(
                SegmentUnit.builder().id("s1").pageNumber(2).text("અનુવાદ ડૉ. સુધીર દીક્ષિત").build(),
                SegmentUnit.builder().id("s2").pageNumber(15).text("ISBN 978-93-5543-012-3 — ડૉ. સુધીર દીક્ષિત").build()
        );
        Map<String, String> glossary = builder.buildJobGlossary(segments, "gu", "hi", Map.of());

        assertTrue(glossary.containsKey("ડૉ. સુધીર દીક્ષિત"));
        assertEquals("डॉ. सुधीर दीक्षित", glossary.get("ડૉ. સુધીર દીક્ષિત"));
        assertTrue(glossary.containsKey("978-93-5543-012-3") || glossary.containsKey("ISBN 978-93-5543-012-3"));

        // Verify enforceGlossaryConsistency replaces leaked Gujarati source term deterministically
        String enforced = builder.enforceGlossaryConsistency(
                "અનુવાદ ડૉ. સુધીર દીક્ષિત",
                "अनुवाद ડૉ. સુધીર દીક્ષિત",
                glossary
        );
        assertEquals("अनुवाद डॉ. सुधीर दीक्षित", enforced);
        assertFalse(enforced.contains("ડૉ."));

        // User-supplied glossary overrides auto-discovered default
        Map<String, String> withUser = builder.buildJobGlossary(
                segments, "gu", "hi", Map.of("ડૉ. સુધીર દીક્ષિત", "डॉक्टर सुधीर दीक्षित")
        );
        assertEquals("डॉक्टर सुधीर दीक्षित", withUser.get("ડૉ. સુધીર દીક્ષિત"));
    }

    @Test
    void fiftyPagePdfTranslatesEveryPageAndResolvesFlaggedBlocksAutomaticallyWithoutUserPrompt() throws Exception {
        // Build a 50-page synthetic PDF
        Path pdf50 = tempDir.resolve("sample50.pdf");
        try (PDDocument doc = new PDDocument()) {
            PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            for (int p = 1; p <= 50; p++) {
                PDPage page = new PDPage();
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.beginText();
                    cs.setFont(font, 12);
                    cs.newLineAtOffset(56, 740);
                    cs.showText("Page " + p + " sample sentence for full coverage validation.");
                    cs.endText();
                }
            }
            doc.save(pdf50.toFile());
        }

        TranslateProperties props = new TranslateProperties();
        props.setTempDir(tempDir.resolve("work").toString());
        props.setMaxPages(500);
        props.setRoundTripCheckEnabled(false);

        SegmentSplitter splitter = new SegmentSplitter();
        OcrService ocr = new OcrService(props);
        PdfRtlIndicRenderer renderer = new PdfRtlIndicRenderer();
        PdfTranslationHandler pdfHandler = new PdfTranslationHandler(splitter, ocr, renderer);
        FormatHandlerRegistry registry = new FormatHandlerRegistry(List.of(pdfHandler));
        TranslateValidator validator = new TranslateValidator(props);
        LanguageDetectionService detection = new LanguageDetectionService();
        QaValidator qaValidator = new QaValidator();

        // Stub engine returning Spanish text for every segment (including flagged blocks!)
        TranslationEngine stub = new TranslationEngine() {
            @Override
            public String getActiveProviderName() { return "stub-coverage"; }
            @Override
            public boolean isReady() { return true; }
            @Override
            public Map<String, Object> getHealthStatus() { return Map.of("ready", true); }
            @Override
            public String buildDocumentContext(List<SegmentUnit> all, String src, String tgt, TranslateTone tone) { return ""; }
            @Override
            public List<String> translateBatch(
                    List<SegmentUnit> batch, String ctx, Map<String, String> rolling,
                    String src, String tgt, TranslateTone tone, Map<String, String> glossary
            ) {
                List<String> out = new ArrayList<>(batch.size());
                for (SegmentUnit s : batch) {
                    out.add("Texto traducido pagina " + s.getPageNumber());
                }
                return out;
            }
        };

        TranslateJobService service = new TranslateJobService(
                props, validator, registry, detection, stub, qaValidator, ocr
        );
        service.init();
        try {
            MultipartFile mf = new MockMultipartFile("files", "sample50.pdf", "application/pdf", Files.readAllBytes(pdf50));
            TranslateOptions opts = TranslateOptions.builder()
                    .sourceLanguage("en")
                    .targetLanguages(List.of("es"))
                    .outputMode(OutputMode.PRESERVE_LAYOUT)
                    .build();
            TranslationJob job = service.createJob(new MultipartFile[]{mf}, opts);

            long deadline = System.currentTimeMillis() + TimeUnit.SECONDS.toMillis(60);
            while (System.currentTimeMillis() < deadline) {
                TranslationJob cur = service.getJob(job.getJobId());
                if (cur.getStatus() == TaskStatus.DONE || cur.getStatus() == TaskStatus.FAILED) {
                    break;
                }
                Thread.sleep(100);
            }

            TranslationJob done = service.getJob(job.getJobId());
            assertEquals(TaskStatus.DONE, done.getStatus());
            TargetTranslationTask task = done.getFiles().get(0).getTargets().get(0);
            assertEquals(50, task.getTotalPages());
            assertEquals(50, task.getCompletedPages());
            assertEquals(0, task.getFailedPageCount());
            assertTrue(task.getPreviewPairs().size() >= 50);

            // Confirm pages 3 and 4 are explicitly present and sorted ascending
            Set<Integer> pagesSeen = new TreeSet<>();
            int lastPg = 0;
            for (PreviewPair pp : task.getPreviewPairs()) {
                int pg = Integer.parseInt(pp.getLocationHint().replaceAll("\\D+", ""));
                assertTrue(pg >= lastPg, "Preview pairs must be ordered ascending");
                lastPg = pg;
                pagesSeen.add(pg);
            }
            assertTrue(pagesSeen.contains(3), "Page 3 must be present in Text view");
            assertTrue(pagesSeen.contains(4), "Page 4 must be present in Text view");
            assertEquals(50, pagesSeen.size(), "All 50 pages must appear in preview");
        } finally {
            service.shutdown();
        }
    }

    @Test
    void modeBVerifierFlagsHindiPdfWithMissingDevanagariOutput() throws Exception {
        Path src = tempDir.resolve("src_gu.pdf");
        Path badOut = tempDir.resolve("bad_hi.pdf");
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                cs.newLineAtOffset(56, 740);
                cs.showText("Original text unchanged");
                cs.endText();
            }
            doc.save(src.toFile());
            doc.save(badOut.toFile());
        }

        ExtractedDocument extracted = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(1)
                .segments(List.of(
                        SegmentUnit.builder().id("seg-0").pageNumber(1).text("અનુવાદ ડૉ. સુધીર દીક્ષિત").build()
                ))
                .build();

        ModeBStructuralVerifier verifier = new ModeBStructuralVerifier(new CsvTranslationHandler());
        StructuralCheckResult res = verifier.verify(
                src, badOut, TranslateFormat.PDF, extracted,
                List.of("अनुवाद डॉ. सुधीर दीक्षित"),
                new TranslateOptions(), "hi"
        );
        assertFalse(res.isPassed(), "Verifier must fail Hindi PDF that lacks Devanagari text");
        assertTrue(res.getFailures().stream().anyMatch(f -> f.contains("DEVANAGARI")));
    }

    @Test
    void chunkedExtractionRenumberingPreventsSegmentIdCollisionsAcrossChunks() throws Exception {
        List<SegmentUnit> chunk1 = new ArrayList<>();
        for (int i = 0; i < 16; i++) {
            int page = i + 1;
            chunk1.add(SegmentUnit.builder()
                    .id("seg-" + i)
                    .index(i)
                    .pageNumber(page)
                    .nodeAddress("page=" + page + ";block=seg-" + i + ";bbox=10,10,100,20")
                    .text("Chunk 1 page " + page)
                    .build());
        }
        // Second chunk restarts IDs at seg-0 (just like separate Python extractPageRange calls!)
        List<SegmentUnit> chunk2 = new ArrayList<>();
        for (int i = 0; i < 34; i++) {
            int page = 17 + i;
            String partOf = (i == 1) ? ";partOf=seg-0" : "";
            chunk2.add(SegmentUnit.builder()
                    .id("seg-" + i)
                    .index(i)
                    .pageNumber(page)
                    .nodeAddress("page=" + page + ";block=seg-" + i + partOf + ";bbox=10,10,100,20")
                    .text("Chunk 2 page " + page)
                    .build());
        }

        TranslateProperties props = new TranslateProperties();
        TranslateJobService service = new TranslateJobService(
                props, new TranslateValidator(props), new FormatHandlerRegistry(List.of()),
                new LanguageDetectionService(), null, new QaValidator(), new OcrService(props)
        );
        var renumber = TranslateJobService.class.getDeclaredMethod("renumberExtractedSegments", List.class, int.class);
        renumber.setAccessible(true);
        renumber.invoke(service, chunk2, chunk1.size());
        assertEquals("seg-16", chunk2.get(0).getId());
        assertTrue(chunk2.get(0).getNodeAddress().contains(";block=seg-16"),
                "nodeAddress block ref must be rewritten to seg-16");
        assertTrue(chunk2.get(1).getNodeAddress().contains(";partOf=seg-16"),
                "nodeAddress partOf ref must be rewritten to parent's new ID seg-16");

        ExtractedDocument doc1 = ExtractedDocument.builder()
                .format(TranslateFormat.PDF).pageCount(50).segments(chunk1).build();
        ExtractedDocument doc2 = ExtractedDocument.builder()
                .format(TranslateFormat.PDF).pageCount(50).segments(chunk2).build();
        // Also pass a raw un-renumbered duplicate chunk to verify mergeExtractedChunks collision guard
        List<SegmentUnit> rawDup = new ArrayList<>(List.of(
                SegmentUnit.builder().id("seg-0").index(0).pageNumber(51)
                        .nodeAddress("page=51;block=seg-0").text("Dup").build()
        ));
        ExtractedDocument docDup = ExtractedDocument.builder()
                .format(TranslateFormat.PDF).pageCount(51).segments(rawDup).build();

        var merge = TranslateJobService.class.getDeclaredMethod("mergeExtractedChunks", List.class, int.class);
        merge.setAccessible(true);
        ExtractedDocument merged = (ExtractedDocument) merge.invoke(service, List.of(doc1, doc2, docDup), 51);
        assertEquals(51, merged.getSegments().size());
        Set<String> uniqueIds = new HashSet<>();
        for (SegmentUnit s : merged.getSegments()) {
            assertTrue(uniqueIds.add(s.getId()), "Duplicate segmentId detected: " + s.getId());
        }
        assertEquals("seg-0", merged.getSegments().get(0).getId());
        assertEquals("seg-16", merged.getSegments().get(16).getId());
        assertEquals("seg-50", merged.getSegments().get(50).getId());
    }

    @Test
    void modeBVerifierFailsWhenOnlySubsetOfPagesMissingTargetScript() throws Exception {
        Path src = tempDir.resolve("src_2p.pdf");
        Path partialOut = tempDir.resolve("partial_hi_2p.pdf");
        Path fontPath = Path.of(System.getProperty("user.dir"),
                "..", "..", "backend", "translate-nllb", "fonts", "NotoSansDevanagari-Regular.ttf");
        // Build source 2-page PDF and partial output PDF (page 1 has Devanagari, page 2 is still Latin!)
        try (PDDocument sDoc = new PDDocument()) {
            PDType1Font helv = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            for (int p = 1; p <= 2; p++) {
                PDPage page = new PDPage();
                sDoc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(sDoc, page)) {
                    cs.beginText();
                    cs.setFont(helv, 12);
                    cs.newLineAtOffset(56, 740);
                    cs.showText("Source text page " + p);
                    cs.endText();
                }
            }
            sDoc.save(src.toFile());
        }
        // Check if NotoSansDevanagari font exists in resources or python backend
        Path resolvedFont = null;
        for (String candidate : List.of(
                "src/main/resources/fonts/NotoSansDevanagari-Regular.ttf",
                "../../backend/translate-nllb/fonts/NotoSansDevanagari-Regular.ttf")) {
            Path cp = Path.of(candidate);
            if (Files.exists(cp)) {
                resolvedFont = cp;
                break;
            }
        }
        if (resolvedFont == null && Files.exists(fontPath)) {
            resolvedFont = fontPath;
        }
        org.junit.jupiter.api.Assumptions.assumeTrue(resolvedFont != null, "NotoSansDevanagari font not present");
        try (PDDocument tDoc = new PDDocument()) {
            PDPage p1 = new PDPage();
            tDoc.addPage(p1);
            var devFont = org.apache.pdfbox.pdmodel.font.PDType0Font.load(tDoc, resolvedFont.toFile());
            try (PDPageContentStream cs = new PDPageContentStream(tDoc, p1)) {
                cs.beginText();
                cs.setFont(devFont, 12);
                cs.newLineAtOffset(56, 740);
                cs.showText("अनुवाद हिंदी पाठ");
                cs.endText();
            }
            PDPage p2 = new PDPage();
            tDoc.addPage(p2);
            try (PDPageContentStream cs = new PDPageContentStream(tDoc, p2)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                cs.newLineAtOffset(56, 740);
                cs.showText("Untranslated source page 2");
                cs.endText();
            }
            tDoc.save(partialOut.toFile());
        }

        ExtractedDocument extracted = ExtractedDocument.builder()
                .format(TranslateFormat.PDF)
                .pageCount(2)
                .segments(List.of(
                        SegmentUnit.builder().id("seg-0").pageNumber(1).text("Source text page 1").build(),
                        SegmentUnit.builder().id("seg-1").pageNumber(2).text("Source text page 2").build()
                ))
                .build();

        ModeBStructuralVerifier verifier = new ModeBStructuralVerifier(new CsvTranslationHandler());
        StructuralCheckResult res = verifier.verify(
                src, partialOut, TranslateFormat.PDF, extracted,
                List.of("अनुवाद हिंदी पाठ पृष्ठ एक", "अनुवाद हिंदी पाठ पृष्ठ दो"),
                new TranslateOptions(), "hi"
        );
        assertFalse(res.isPassed(), "Verifier must fail when 1 of 2 translated pages lacks Devanagari");
        assertTrue(res.getFailures().stream().anyMatch(f -> f.contains("1 of 2")),
                "Failure message should report exact missing page count: " + res.getFailures());
    }
}
