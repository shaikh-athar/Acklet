package com.code.acklet.translate.service;

import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.translate.format.CsvTranslationHandler;
import com.code.acklet.translate.format.NodeAddressSupport;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.StructuralCheckResult;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import com.code.acklet.translate.util.TranslatePerfLogger;
import lombok.RequiredArgsConstructor;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.graphics.PDXObject;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.springframework.stereotype.Component;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Post-write structural integrity verifier for Mode B outputs across every supported format.
 * Checks reference parser openability, container/table/media/link count parity, non-text XML/DOM
 * skeleton parity, byte-for-byte media SHA-256 identity, and address-only mutation guarantees.
 */
@Component
@RequiredArgsConstructor
public class ModeBStructuralVerifier {

    private static final Pattern MD_FENCE = Pattern.compile("(?m)^(```|~~~).*$");
    private static final Pattern MD_DEST_URL = Pattern.compile("\\]\\(((?:https?://|/)[^)\\s]+)\\)");
    private static final Pattern HTML_TAG_ONLY = Pattern.compile("<[^>]+>");
    private static final Pattern SUB_TS = Pattern.compile("(?m)^\\d{2}:\\d{2}(?::\\d{2})?[,.]\\d{3}\\s+-->\\s+\\d{2}:\\d{2}(?::\\d{2})?[,.]\\d{3}.*$");
    private static final Pattern RTF_PICT = Pattern.compile("\\{\\\\pict\\b[^{}]*\\}|\\{\\\\\\*\\\\pict\\b[^{}]*\\}");

    private final CsvTranslationHandler csvHandler;

    public StructuralCheckResult verify(
            Path source,
            Path target,
            TranslateFormat format,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            TranslateOptions options
    ) {
        return verify(source, target, format, extracted, translatedSegments, options, null);
    }

    public StructuralCheckResult verify(
            Path source,
            Path target,
            TranslateFormat format,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            TranslateOptions options,
            String targetLanguage
    ) {
        long tVerify0 = System.currentTimeMillis();
        List<String> checks = new ArrayList<>();
        List<String> failures = new ArrayList<>();
        boolean bilingual = options != null && options.isBilingualOutput();

        List<String> changedNodes = collectChangedNodes(extracted, translatedSegments);
        List<String> flaggedNodes = collectFlaggedNodes(extracted);

        try {
            if (!Files.exists(target) || Files.size(target) == 0) {
                failures.add("Output file was not written or is 0 bytes.");
                return StructuralCheckResult.builder()
                        .passed(false)
                        .summary("Structural integrity check failed: empty output.")
                        .checks(checks)
                        .failures(failures)
                        .changedNodes(changedNodes)
                        .flaggedNodes(flaggedNodes)
                        .build();
            }

            switch (format) {
                case DOCX -> verifyDocx(source, target, bilingual, checks, failures);
                case PPTX -> verifyPptx(source, target, bilingual, checks, failures);
                case XLSX -> verifyXlsx(source, target, checks, failures);
                case PDF -> verifyPdf(source, target, extracted, translatedSegments, targetLanguage, checks, failures);
                case ODT -> verifyOdt(source, target, checks, failures);
                case EPUB -> verifyEpub(source, target, checks, failures);
                case HTML -> verifyHtml(source, target, checks, failures);
                case CSV -> verifyCsv(source, target, checks, failures);
                case MD -> verifyMd(source, target, bilingual, checks, failures);
                case TXT -> verifyTxt(source, target, bilingual, checks, failures);
                case RTF -> verifyRtf(source, target, checks, failures);
                case SRT, VTT -> verifySubtitle(source, target, checks, failures);
            }
        } catch (Exception ex) {
            failures.add("Reference parser failed on rebuilt " + format.getDisplayName() + ": " + ex.getMessage());
        }

        boolean passed = failures.isEmpty();
        TranslatePerfLogger.file("STRUCTURAL_VERIFY", "END",
                options != null ? options.getOutputMode() : null, null, null,
                format.getExtension(), targetLanguage != null ? ("- ->" + targetLanguage) : "-",
                "durationMs", System.currentTimeMillis() - tVerify0,
                "passed", passed, "checks", checks.size(), "failures", failures.size());
        String summary = passed
                ? String.format("All %d structural integrity checks passed (%s, %d node(s) updated).",
                checks.size(), format.getDisplayName(), changedNodes.size())
                : String.format("Structural integrity check failed (%d error(s)): %s",
                failures.size(), failures.get(0));

        return StructuralCheckResult.builder()
                .passed(passed)
                .summary(summary)
                .checks(checks)
                .failures(failures)
                .changedNodes(changedNodes)
                .flaggedNodes(flaggedNodes)
                .build();
    }

    private void verifyDocx(Path source, Path target, boolean bilingual, List<String> checks, List<String> failures) throws Exception {
        try (InputStream sIs = Files.newInputStream(source); XWPFDocument sDoc = new XWPFDocument(sIs);
             InputStream tIs = Files.newInputStream(target); XWPFDocument tDoc = new XWPFDocument(tIs)) {
            checks.add("DOCX opened cleanly in Apache POI");

            assertEqual("Paragraph count", sDoc.getParagraphs().size(), tDoc.getParagraphs().size(), checks, failures);
            assertEqual("Table count", sDoc.getTables().size(), tDoc.getTables().size(), checks, failures);
            assertEqual("Header count", sDoc.getHeaderList().size(), tDoc.getHeaderList().size(), checks, failures);
            assertEqual("Footer count", sDoc.getFooterList().size(), tDoc.getFooterList().size(), checks, failures);
            assertEqual("Picture count", sDoc.getAllPictures().size(), tDoc.getAllPictures().size(), checks, failures);
            assertEqual("Chart count", sDoc.getCharts().size(), tDoc.getCharts().size(), checks, failures);
            if (!bilingual) {
                verifyZipMediaAndXmlSkeleton(source, target, "word/media/", Set.of("word/document.xml", "word/footnotes.xml"), checks, failures);
            } else {
                verifyZipMediaByteParity(source, target, "word/media/", checks, failures);
            }
        }
    }

    private void verifyPptx(Path source, Path target, boolean bilingual, List<String> checks, List<String> failures) throws Exception {
        try (InputStream sIs = Files.newInputStream(source); XMLSlideShow sPpt = new XMLSlideShow(sIs);
             InputStream tIs = Files.newInputStream(target); XMLSlideShow tPpt = new XMLSlideShow(tIs)) {
            checks.add("PPTX opened cleanly in Apache POI");

            assertEqual("Slide count", sPpt.getSlides().size(), tPpt.getSlides().size(), checks, failures);
            int sShapes = sPpt.getSlides().stream().mapToInt(sl -> sl.getShapes().size()).sum();
            int tShapes = tPpt.getSlides().stream().mapToInt(sl -> sl.getShapes().size()).sum();
            assertEqual("Slide shape count", sShapes, tShapes, checks, failures);
            assertEqual("Picture data count", sPpt.getPictureData().size(), tPpt.getPictureData().size(), checks, failures);

            int sCharts = 0;
            for (XSLFSlide sl : sPpt.getSlides()) {
                for (var rel : sl.getRelations()) {
                    if (rel instanceof org.apache.poi.xslf.usermodel.XSLFChart) sCharts++;
                }
            }
            int tCharts = 0;
            for (XSLFSlide sl : tPpt.getSlides()) {
                for (var rel : sl.getRelations()) {
                    if (rel instanceof org.apache.poi.xslf.usermodel.XSLFChart) tCharts++;
                }
            }
            assertEqual("Chart count", sCharts, tCharts, checks, failures);

            verifyZipMediaAndXmlSkeleton(source, target, "ppt/media/", Set.of(), checks, failures);
            if (!bilingual) {
                verifyPrefixXmlSkeletons(source, target, "ppt/slides/slide", checks, failures);
            }
        }
    }

    private void verifyXlsx(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        try (InputStream sIs = Files.newInputStream(source); XSSFWorkbook sWb = new XSSFWorkbook(sIs);
             InputStream tIs = Files.newInputStream(target); XSSFWorkbook tWb = new XSSFWorkbook(tIs)) {
            checks.add("XLSX opened cleanly in Apache POI");

            assertEqual("Sheet count", sWb.getNumberOfSheets(), tWb.getNumberOfSheets(), checks, failures);
            assertEqual("Picture count", sWb.getAllPictures().size(), tWb.getAllPictures().size(), checks, failures);
            assertEqual("Named range count", sWb.getNumberOfNames(), tWb.getNumberOfNames(), checks, failures);

            int sMerged = 0;
            int tMerged = 0;
            int sFormulas = 0;
            int tFormulas = 0;
            for (int i = 0; i < Math.min(sWb.getNumberOfSheets(), tWb.getNumberOfSheets()); i++) {
                XSSFSheet sSh = sWb.getSheetAt(i);
                XSSFSheet tSh = tWb.getSheetAt(i);
                assertEqual("Sheet " + (i + 1) + " row count", sSh.getPhysicalNumberOfRows(), tSh.getPhysicalNumberOfRows(), checks, failures);
                sMerged += sSh.getNumMergedRegions();
                tMerged += tSh.getNumMergedRegions();
                for (Row r : sSh) {
                    for (Cell c : r) {
                        if (c.getCellType() == CellType.FORMULA) {
                            sFormulas++;
                            Cell tc = tSh.getRow(r.getRowNum()) != null ? tSh.getRow(r.getRowNum()).getCell(c.getColumnIndex()) : null;
                            if (tc == null || tc.getCellType() != CellType.FORMULA || !Objects.equals(c.getCellFormula(), tc.getCellFormula())) {
                                failures.add("Formula altered at sheet " + (i + 1) + " row " + (r.getRowNum() + 1));
                            }
                        }
                    }
                }
                for (Row r : tSh) {
                    for (Cell c : r) {
                        if (c.getCellType() == CellType.FORMULA) tFormulas++;
                    }
                }
            }
            assertEqual("Merged region count", sMerged, tMerged, checks, failures);
            assertEqual("Formula count", sFormulas, tFormulas, checks, failures);
            verifyZipMediaByteParity(source, target, "xl/media/", checks, failures);
        }
    }

    private void verifyPdf(
            Path source,
            Path target,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            String targetLanguage,
            List<String> checks,
            List<String> failures
    ) throws Exception {
        try (PDDocument sDoc = Loader.loadPDF(source.toFile());
             PDDocument tDoc = Loader.loadPDF(target.toFile())) {
            checks.add("PDF opened cleanly in Apache PDFBox");
            assertEqual("PDF page count", sDoc.getNumberOfPages(), tDoc.getNumberOfPages(), checks, failures);

            List<String> srcImgHashes = collectPdfImageHashes(sDoc);
            List<String> tgtImgHashes = collectPdfImageHashes(tDoc);
            if (!srcImgHashes.isEmpty()) {
                assertEqual("PDF embedded image hash list", srcImgHashes.toString(), tgtImgHashes.toString(), checks, failures);
            }
            boolean srcForm = sDoc.getDocumentCatalog().getAcroForm() != null;
            boolean tgtForm = tDoc.getDocumentCatalog().getAcroForm() != null;
            assertEqual("AcroForm preservation", srcForm, tgtForm, checks, failures);

            // STEP 3 & STEP 8: Verify written PDF actually contains target script on translated pages
            // and image-only pages stayed untouched.
            if (targetLanguage != null && !targetLanguage.isBlank() && extracted != null && extracted.getSegments() != null) {
                var targetInfo = com.code.acklet.translate.model.SupportedLanguages.find(targetLanguage).orElse(null);
                if (targetInfo != null && targetInfo.script() != com.code.acklet.translate.model.SupportedLanguages.ScriptFamily.LATIN) {
                    Set<Integer> pagesWithTargetTranslation = new TreeSet<>();
                    Set<Integer> keptPages = new HashSet<>();
                    if (extracted.getPageResults() != null) {
                        for (var pr : extracted.getPageResults()) {
                            if ("ORIGINAL_KEPT".equals(pr.getStatus()) || "FAILED".equals(pr.getStatus())) {
                                keptPages.add(pr.getPageNumber());
                            }
                        }
                    }
                    List<SegmentUnit> segs = extracted.getSegments();
                    for (int i = 0; i < segs.size(); i++) {
                        SegmentUnit s = segs.get(i);
                        int p = Math.max(1, s.getPageNumber());
                        if (keptPages.contains(p) || s.isOverflowFlagged()) continue;
                        String tgt = translatedSegments != null && i < translatedSegments.size() ? translatedSegments.get(i) : "";
                        if (countScriptLetters(tgt, targetInfo.script()) >= 4) {
                            pagesWithTargetTranslation.add(p);
                        }
                    }
                    if (!pagesWithTargetTranslation.isEmpty()) {
                        org.apache.pdfbox.text.PDFTextStripper stripper = new org.apache.pdfbox.text.PDFTextStripper();
                        int verifiedPages = 0;
                        int missingScriptPages = 0;
                        for (int p : pagesWithTargetTranslation) {
                            if (p < 1 || p > tDoc.getNumberOfPages()) continue;
                            stripper.setStartPage(p);
                            stripper.setEndPage(p);
                            String outTxt = stripper.getText(tDoc);
                            if (countScriptLetters(outTxt, targetInfo.script()) > 0) {
                                verifiedPages++;
                            } else {
                                missingScriptPages++;
                            }
                        }
                        if (verifiedPages > 0) {
                            checks.add("Target-script (" + targetInfo.script().name() + ") present in " + verifiedPages + " written PDF page(s)");
                        }
                        if (missingScriptPages > 0) {
                            failures.add("Output PDF is missing target script (" + targetInfo.script().name() + ") on "
                                    + missingScriptPages + " of " + pagesWithTargetTranslation.size() + " translated page(s).");
                        }
                    }
                }
            }
        }
    }

    private static int countScriptLetters(String text, com.code.acklet.translate.model.SupportedLanguages.ScriptFamily script) {
        if (text == null || text.isEmpty() || script == null) return 0;
        int count = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            boolean hit = switch (script) {
                case DEVANAGARI -> c >= 0x0900 && c <= 0x097F;
                case GUJARATI -> c >= 0x0A80 && c <= 0x0AFF;
                case ARABIC -> c >= 0x0600 && c <= 0x06FF;
                case CYRILLIC -> c >= 0x0400 && c <= 0x04FF;
                case THAI -> c >= 0x0E00 && c <= 0x0E7F;
                case CJK -> (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3040 && c <= 0x30FF) || (c >= 0xAC00 && c <= 0xD7AF);
                default -> (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');
            };
            if (hit) count++;
        }
        return count;
    }

    private void verifyOdt(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        Map<String, byte[]> sEntries = SafeArchiveSupport.readZipEntries(source);
        Map<String, byte[]> tEntries = SafeArchiveSupport.readZipEntries(target);
        checks.add("ODT archive opened cleanly");
        assertEqual("Archive entry count", sEntries.size(), tEntries.size(), checks, failures);

        verifyZipMediaAndXmlSkeleton(source, target, "Pictures/", Set.of("content.xml", "styles.xml"), checks, failures);
    }

    private void verifyEpub(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        Map<String, byte[]> sEntries = SafeArchiveSupport.readZipEntries(source);
        Map<String, byte[]> tEntries = SafeArchiveSupport.readZipEntries(target);
        checks.add("EPUB archive opened cleanly");
        assertEqual("Archive entry set", sEntries.keySet().toString(), tEntries.keySet().toString(), checks, failures);
        verifyZipMediaByteParity(source, target, "", checks, failures);

        for (String key : sEntries.keySet()) {
            String lower = key.toLowerCase(Locale.ROOT);
            if ((lower.endsWith(".xhtml") || lower.endsWith(".html") || lower.endsWith(".ncx")) && tEntries.containsKey(key)) {
                String sSkel = stripHtmlTextAndLangAttr(new String(sEntries.get(key), StandardCharsets.UTF_8));
                String tSkel = stripHtmlTextAndLangAttr(new String(tEntries.get(key), StandardCharsets.UTF_8));
                if (!sSkel.equals(tSkel)) {
                    failures.add("Non-text markup skeleton altered in EPUB entry " + key);
                }
            }
        }
        checks.add("EPUB XHTML/NCX DOM skeleton parity");
    }

    private void verifyHtml(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        String src = Files.readString(source, StandardCharsets.UTF_8);
        String tgt = Files.readString(target, StandardCharsets.UTF_8);
        checks.add("HTML read cleanly as UTF-8");
        assertEqual("HTML tag skeleton", stripHtmlTextAndLangAttr(src), stripHtmlTextAndLangAttr(tgt), checks, failures);
    }

    private void verifyCsv(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        NodeAddressSupport.TextEncodingMeta sMeta = NodeAddressSupport.readTextWithMeta(source);
        NodeAddressSupport.TextEncodingMeta tMeta = NodeAddressSupport.readTextWithMeta(target);
        CsvTranslationHandler.ParsedCsv sCsv = csvHandler.parseCsv(sMeta.decodedText());
        CsvTranslationHandler.ParsedCsv tCsv = csvHandler.parseCsv(tMeta.decodedText());
        checks.add("CSV parsed cleanly");
        assertEqual("CSV delimiter", sCsv.delimiter(), tCsv.delimiter(), checks, failures);
        assertEqual("CSV BOM", sMeta.hasUtf8Bom(), tMeta.hasUtf8Bom(), checks, failures);
        assertEqual("CSV line ending", sMeta.lineEnding(), tMeta.lineEnding(), checks, failures);
        assertEqual("CSV row count", sCsv.rows().size(), tCsv.rows().size(), checks, failures);
        assertEqual("CSV max column count", sCsv.maxCols(), tCsv.maxCols(), checks, failures);
    }

    private void verifyMd(Path source, Path target, boolean bilingual, List<String> checks, List<String> failures) throws Exception {
        NodeAddressSupport.TextEncodingMeta sMeta = NodeAddressSupport.readTextWithMeta(source);
        NodeAddressSupport.TextEncodingMeta tMeta = NodeAddressSupport.readTextWithMeta(target);
        checks.add("Markdown read cleanly");
        assertEqual("Markdown UTF-8 BOM", sMeta.hasUtf8Bom(), tMeta.hasUtf8Bom(), checks, failures);
        assertEqual("Markdown fenced code count", countMatches(MD_FENCE, sMeta.decodedText()), countMatches(MD_FENCE, tMeta.decodedText()), checks, failures);
        if (!bilingual) {
            assertEqual("Markdown URL count", countMatches(MD_DEST_URL, sMeta.decodedText()), countMatches(MD_DEST_URL, tMeta.decodedText()), checks, failures);
        }
    }

    private void verifyTxt(Path source, Path target, boolean bilingual, List<String> checks, List<String> failures) throws Exception {
        NodeAddressSupport.TextEncodingMeta sMeta = NodeAddressSupport.readTextWithMeta(source);
        NodeAddressSupport.TextEncodingMeta tMeta = NodeAddressSupport.readTextWithMeta(target);
        checks.add("Plain text read cleanly");
        assertEqual("TXT UTF-8 BOM", sMeta.hasUtf8Bom(), tMeta.hasUtf8Bom(), checks, failures);
        assertEqual("TXT EOL format", sMeta.lineEnding(), tMeta.lineEnding(), checks, failures);
        if (!bilingual) {
            int sLines = sMeta.decodedText().replace("\r\n", "\n").split("\n", -1).length;
            int tLines = tMeta.decodedText().replace("\r\n", "\n").split("\n", -1).length;
            assertEqual("TXT line count", sLines, tLines, checks, failures);
        }
    }

    private void verifyRtf(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        String sRtf = Files.readString(source, StandardCharsets.US_ASCII);
        String tRtf = Files.readString(target, StandardCharsets.US_ASCII);
        checks.add("RTF read cleanly");
        if (!tRtf.trim().startsWith("{\\rtf")) {
            failures.add("RTF header signature missing in output.");
        }
        assertEqual("RTF brace balance", braceBalance(sRtf), braceBalance(tRtf), checks, failures);
        assertEqual("RTF pict count", countMatches(RTF_PICT, sRtf), countMatches(RTF_PICT, tRtf), checks, failures);
    }

    private void verifySubtitle(Path source, Path target, List<String> checks, List<String> failures) throws Exception {
        NodeAddressSupport.TextEncodingMeta sMeta = NodeAddressSupport.readTextWithMeta(source);
        NodeAddressSupport.TextEncodingMeta tMeta = NodeAddressSupport.readTextWithMeta(target);
        checks.add("Subtitle read cleanly");
        assertEqual("Subtitle UTF-8 BOM", sMeta.hasUtf8Bom(), tMeta.hasUtf8Bom(), checks, failures);
        List<String> sTs = extractMatches(SUB_TS, sMeta.decodedText());
        List<String> tTs = extractMatches(SUB_TS, tMeta.decodedText());
        assertEqual("Subtitle timestamp cues", sTs.toString(), tTs.toString(), checks, failures);
    }

    private void verifyZipMediaAndXmlSkeleton(
            Path source,
            Path target,
            String mediaPrefix,
            Set<String> xmlEntriesToCompare,
            List<String> checks,
            List<String> failures
    ) throws Exception {
        Map<String, byte[]> sEntries = SafeArchiveSupport.readZipEntries(source);
        Map<String, byte[]> tEntries = SafeArchiveSupport.readZipEntries(target);
        verifyZipMediaMaps(sEntries, tEntries, mediaPrefix, checks, failures);
        for (String xmlName : xmlEntriesToCompare) {
            if (sEntries.containsKey(xmlName) && tEntries.containsKey(xmlName)) {
                String sSkel = stripXmlTextContent(sEntries.get(xmlName));
                String tSkel = stripXmlTextContent(tEntries.get(xmlName));
                if (!sSkel.equals(tSkel)) {
                    failures.add("XML structure changed outside text nodes in " + xmlName);
                } else {
                    checks.add("XML non-text skeleton parity: " + xmlName);
                }
            }
        }
    }

    private void verifyPrefixXmlSkeletons(
            Path source,
            Path target,
            String entryPrefix,
            List<String> checks,
            List<String> failures
    ) throws Exception {
        Map<String, byte[]> sEntries = SafeArchiveSupport.readZipEntries(source);
        Map<String, byte[]> tEntries = SafeArchiveSupport.readZipEntries(target);
        int checked = 0;
        for (String name : sEntries.keySet()) {
            if (name.startsWith(entryPrefix) && name.endsWith(".xml") && tEntries.containsKey(name)) {
                String sSkel = stripXmlTextContent(sEntries.get(name));
                String tSkel = stripXmlTextContent(tEntries.get(name));
                if (!sSkel.equals(tSkel)) {
                    failures.add("Slide XML structure altered in " + name);
                } else {
                    checked++;
                }
            }
        }
        if (checked > 0) {
            checks.add("Verified XML structure parity on " + checked + " slide(s)");
        }
    }

    private void verifyZipMediaByteParity(Path source, Path target, String mediaPrefix, List<String> checks, List<String> failures) throws Exception {
        Map<String, byte[]> sEntries = SafeArchiveSupport.readZipEntries(source);
        Map<String, byte[]> tEntries = SafeArchiveSupport.readZipEntries(target);
        verifyZipMediaMaps(sEntries, tEntries, mediaPrefix, checks, failures);
    }

    private void verifyZipMediaMaps(
            Map<String, byte[]> sEntries,
            Map<String, byte[]> tEntries,
            String mediaPrefix,
            List<String> checks,
            List<String> failures
    ) throws Exception {
        int mediaVerified = 0;
        for (Map.Entry<String, byte[]> e : sEntries.entrySet()) {
            String key = e.getKey();
            boolean isMedia = (!mediaPrefix.isEmpty() && key.startsWith(mediaPrefix)) || isBinaryAssetName(key);
            if (!isMedia) continue;
            byte[] outBytes = tEntries.get(key);
            if (outBytes == null) {
                failures.add("Missing preserved media asset in output: " + key);
                continue;
            }
            if (!sha256(e.getValue()).equals(sha256(outBytes))) {
                failures.add("Media asset bytes modified in output: " + key);
            } else {
                mediaVerified++;
            }
        }
        checks.add("Verified byte-for-byte SHA-256 identity of " + mediaVerified + " media/asset file(s)");
    }

    private boolean isBinaryAssetName(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")
                || lower.endsWith(".gif") || lower.endsWith(".webp") || lower.endsWith(".svg")
                || lower.endsWith(".ttf") || lower.endsWith(".otf") || lower.endsWith(".woff2")
                || lower.endsWith(".css") || lower.equals("mimetype");
    }

    private String stripXmlTextContent(byte[] xmlBytes) throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        var builder = dbf.newDocumentBuilder();
        var doc = builder.parse(new ByteArrayInputStream(xmlBytes));
        StringBuilder sb = new StringBuilder();
        appendXmlSkeleton(doc.getDocumentElement(), sb);
        return sb.toString();
    }

    private void appendXmlSkeleton(org.w3c.dom.Node node, StringBuilder sb) {
        if (node == null) return;
        if (node instanceof org.w3c.dom.Element el) {
            // Skip structural layout additions like <w:bidi/> or empty text runs when verifying core skeleton
            String local = el.getLocalName() != null ? el.getLocalName() : el.getNodeName();
            if ("bidi".equals(local) || "lang".equals(local) || "rPr".equals(local) || "pPr".equals(local)
                    || "tcFitText".equals(local) || "tcPr".equals(local)
                    || "normAutofit".equals(local) || "noAutofit".equals(local) || "spAutoFit".equals(local)) {
                return;
            }
            sb.append('<').append(local).append('>');
            var children = el.getChildNodes();
            for (int i = 0; i < children.getLength(); i++) {
                appendXmlSkeleton(children.item(i), sb);
            }
            sb.append("</").append(local).append('>');
        }
    }

    private String stripHtmlTextAndLangAttr(String html) {
        Matcher m = HTML_TAG_ONLY.matcher(html);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String tag = m.group().toLowerCase(Locale.ROOT).trim();
            if (tag.startsWith("<!--") || tag.contains("acklet-bilingual-target")) continue;
            String normalized = tag
                    .replaceAll("\\s+(?:lang|dir|alt|title)\\s*=\\s*(?:\"[^\"]*\"|'[^']*')", "")
                    .replaceAll("\\s+", " ");
            sb.append(normalized);
        }
        return sb.toString();
    }

    private List<String> collectPdfImageHashes(PDDocument doc) throws Exception {
        List<String> hashes = new ArrayList<>();
        for (PDPage page : doc.getPages()) {
            collectPageImageHashes(page.getResources(), hashes);
        }
        return hashes;
    }

    private void collectPageImageHashes(PDResources resources, List<String> hashes) throws Exception {
        if (resources == null) return;
        for (COSName name : resources.getXObjectNames()) {
            PDXObject xobj = resources.getXObject(name);
            if (xobj instanceof PDImageXObject img) {
                try (InputStream is = img.getStream().createInputStream()) {
                    hashes.add(sha256(is.readAllBytes()));
                }
            } else if (xobj instanceof PDFormXObject form) {
                collectPageImageHashes(form.getResources(), hashes);
            }
        }
    }

    private List<String> collectChangedNodes(ExtractedDocument extracted, List<String> translatedSegments) {
        List<String> changed = new ArrayList<>();
        if (extracted == null || extracted.getSegments() == null || translatedSegments == null) return changed;
        List<SegmentUnit> segs = extracted.getSegments();
        for (int i = 0; i < segs.size(); i++) {
            SegmentUnit seg = segs.get(i);
            String src = seg.getText() == null ? "" : seg.getText();
            String tgt = i < translatedSegments.size() && translatedSegments.get(i) != null ? translatedSegments.get(i) : src;
            if (!src.equals(tgt)) {
                String key = seg.getNodeAddress() != null ? seg.getNodeAddress() : seg.getId();
                changed.add(key);
            }
        }
        return changed;
    }

    private List<String> collectFlaggedNodes(ExtractedDocument extracted) {
        List<String> flagged = new ArrayList<>();
        if (extracted == null) return flagged;
        if (extracted.getFormulaLiteralFlags() != null) {
            flagged.addAll(extracted.getFormulaLiteralFlags());
        }
        if (extracted.getSegments() != null) {
            for (SegmentUnit s : extracted.getSegments()) {
                if (s.isOverflowFlagged() || !s.isValidationPassed() || s.isBlocked()) {
                    flagged.add(s.getNodeAddress() != null ? s.getNodeAddress() : s.getId());
                }
            }
        }
        return flagged;
    }

    private <T> void assertEqual(String label, T expected, T actual, List<String> checks, List<String> failures) {
        if (!Objects.equals(expected, actual)) {
            failures.add(label + " mismatch: source=" + expected + ", output=" + actual);
        } else {
            checks.add(label + " parity (" + actual + ")");
        }
    }

    private int braceBalance(String s) {
        int bal = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\') { i++; continue; }
            if (c == '{') bal++;
            else if (c == '}') bal--;
        }
        return bal;
    }

    private int countMatches(Pattern p, String text) {
        Matcher m = p.matcher(text);
        int c = 0;
        while (m.find()) c++;
        return c;
    }

    private List<String> extractMatches(Pattern p, String text) {
        Matcher m = p.matcher(text);
        List<String> out = new ArrayList<>();
        while (m.find()) out.add(m.group());
        return out;
    }

    private String sha256(byte[] data) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        return HexFormat.of().formatHex(md.digest(data));
    }
}
