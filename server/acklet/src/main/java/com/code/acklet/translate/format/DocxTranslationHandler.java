package com.code.acklet.translate.format;

import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.apache.poi.xwpf.usermodel.*;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTLanguage;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTRPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTcPr;
import org.springframework.stereotype.Component;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Mode B full-fidelity DOCX writer keyed by exact (part, tableCellPath, paraIndex, runIndex)
 * addresses. Keeps run formatting (font, size, bold, color) from the first text run in each
 * paragraph, preserves tables/headers/footers/footnotes/comments/text-boxes/images/sections,
 * skips headers & footers unless enabled, and updates document language metadata.
 */
@Component
public class DocxTranslationHandler implements FormatTranslationHandler {

    @Override
    public TranslateFormat format() {
        return TranslateFormat.DOCX;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        SafeArchiveSupport.readZipEntries(source);
        boolean includeHeadersFooters = options != null && options.isTranslateHeadersFooters();

        List<SegmentUnit> segments = new ArrayList<>();
        int imageCount;
        int chartCount;
        int estimatedPages = 1;
        int segIdx = 0;

        try (InputStream is = Files.newInputStream(source);
             XWPFDocument doc = new XWPFDocument(is)) {

            imageCount = doc.getAllPictures() != null ? doc.getAllPictures().size() : 0;
            chartCount = doc.getCharts() != null ? doc.getCharts().size() : 0;
            try {
                if (doc.getProperties() != null && doc.getProperties().getExtendedProperties() != null) {
                    int pages = doc.getProperties().getExtendedProperties().getUnderlyingProperties().getPages();
                    if (pages > 0) estimatedPages = pages;
                }
            } catch (Exception ignored) {}

            List<AddressedNode> nodes = collectAddressedNodes(doc, includeHeadersFooters);
            for (AddressedNode node : nodes) {
                String text = node.text();
                if (text == null || text.isBlank()) continue;
                segments.add(SegmentUnit.builder()
                        .id("seg-" + segIdx)
                        .index(segIdx++)
                        .nodeAddress(node.address())
                        .nodeKind(node.kind())
                        .text(text)
                        .listItem(node.listItem())
                        .pageNumber(1)
                        .locationHint(node.locationHint())
                        .build());
            }

            if (estimatedPages == 1 && !segments.isEmpty()) {
                int totalChars = segments.stream().mapToInt(s -> s.getText().length()).sum();
                estimatedPages = Math.max(1, (int) Math.ceil(totalChars / 1800.0));
            }

            int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
            ExtractedDocument outDoc = ExtractedDocument.builder()
                    .format(TranslateFormat.DOCX)
                    .pageCount(estimatedPages)
                    .charCount(charCount)
                    .imageCount(imageCount)
                    .chartCount(chartCount)
                    .segments(segments)
                    .build();
            NodeAddressSupport.populateAddressMap(outDoc);
            return outDoc;
        }
    }

    @Override
    public void rebuild(
            Path source,
            Path target,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            String targetLanguage,
            TranslateOptions options
    ) throws Exception {
        boolean includeHeadersFooters = options != null && options.isTranslateHeadersFooters();
        boolean bilingual = options != null && options.isBilingualOutput();
        boolean rtl = SupportedLanguages.isRtl(targetLanguage);
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        try (InputStream is = Files.newInputStream(source);
             XWPFDocument doc = new XWPFDocument(is)) {

            List<AddressedNode> nodes = collectAddressedNodes(doc, includeHeadersFooters);
            for (AddressedNode node : nodes) {
                String tgt = byAddress.get(node.address());
                if (tgt == null) continue;
                boolean overflowed = node.applyTranslation(tgt, bilingual, rtl);
                if (overflowed) {
                    SegmentUnit seg = NodeAddressSupport.findSegmentByAddress(extracted, node.address());
                    if (seg != null) {
                        seg.setOverflowFlagged(true);
                        if (!seg.getValidationIssues().contains("DOCX_OVERFLOW")) {
                            seg.getValidationIssues().add("DOCX_OVERFLOW");
                        }
                    }
                }
            }

            updateDocumentLanguage(doc, targetLanguage);

            try (OutputStream os = Files.newOutputStream(target)) {
                doc.write(os);
            }
        }
    }

    private void updateDocumentLanguage(XWPFDocument doc, String targetLanguage) {
        if (targetLanguage == null || targetLanguage.isBlank()) return;
        try {
            if (doc.getProperties() != null && doc.getProperties().getCoreProperties() != null) {
                doc.getProperties().getCoreProperties().getUnderlyingProperties().setLanguageProperty(targetLanguage);
            }
        } catch (Exception ignored) {}
        try {
            boolean rtl = SupportedLanguages.isRtl(targetLanguage);
            for (XWPFParagraph p : doc.getParagraphs()) {
                for (XWPFRun run : p.getRuns()) {
                    CTRPr rPr = run.getCTR().isSetRPr() ? run.getCTR().getRPr() : run.getCTR().addNewRPr();
                    CTLanguage lang = rPr.sizeOfLangArray() > 0 ? rPr.getLangArray(0) : rPr.addNewLang();
                    lang.setVal(targetLanguage);
                    if (rtl) {
                        lang.setBidi(targetLanguage);
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private sealed interface AddressedNode permits ParagraphNode, TextboxParagraphNode {
        String address();
        String kind();
        String locationHint();
        String text();
        boolean listItem();
        boolean applyTranslation(String translatedText, boolean bilingual, boolean rtl);
    }

    private record ParagraphNode(
            String address,
            String kind,
            String locationHint,
            XWPFParagraph paragraph,
            boolean listItem
    ) implements AddressedNode {
        @Override
        public String text() {
            return paragraph.getText();
        }

        @Override
        public boolean applyTranslation(String translatedText, boolean bilingual, boolean rtl) {
            String originalText = paragraph.getText();
            List<XWPFRun> runs = paragraph.getRuns();

            // Pick the FIRST non-picture run so first run's font/size/bold/color survive verbatim
            XWPFRun firstTextRun = null;
            for (XWPFRun run : runs) {
                if (hasEmbeddedDrawingOrPicture(run)) continue;
                firstTextRun = run;
                break;
            }

            for (XWPFRun run : runs) {
                if (hasEmbeddedDrawingOrPicture(run) || run == firstTextRun) continue;
                clearRunText(run);
            }

            if (firstTextRun == null) {
                firstTextRun = paragraph.createRun();
            }

            String finalTxt = translatedText;
            if (bilingual) {
                setRunSingleText(firstTextRun, originalText == null ? "" : originalText);
                XWPFRun brRun = paragraph.createRun();
                brRun.addBreak();
                XWPFRun tgtRun = paragraph.createRun();
                copyRunStyle(firstTextRun, tgtRun);
                setRunSingleText(tgtRun, translatedText);
                finalTxt = (originalText == null ? "" : originalText) + "\n" + translatedText;
            } else {
                setRunSingleText(firstTextRun, translatedText);
            }

            if (rtl && !bilingual) {
                CTPPr pPr = paragraph.getCTP().isSetPPr() ? paragraph.getCTP().getPPr() : paragraph.getCTP().addNewPPr();
                if (!pPr.isSetBidi()) {
                    pPr.addNewBidi();
                }
            }

            return checkAndAutofitCellOverflow(paragraph, firstTextRun, originalText, finalTxt);
        }
    }

    private record TextboxParagraphNode(
            String address,
            String locationHint,
            Element pElement
    ) implements AddressedNode {
        @Override
        public String kind() {
            return "textbox";
        }

        @Override
        public boolean listItem() {
            return false;
        }

        @Override
        public String text() {
            List<Element> tNodes = collectWordTextElements(pElement);
            StringBuilder sb = new StringBuilder();
            for (Element t : tNodes) {
                sb.append(t.getTextContent());
            }
            return sb.toString();
        }

        @Override
        public boolean applyTranslation(String translatedText, boolean bilingual, boolean rtl) {
            List<Element> tNodes = collectWordTextElements(pElement);
            if (tNodes.isEmpty()) return false;
            String orig = text();
            String finalTxt = bilingual ? (orig + "\n" + translatedText) : translatedText;
            tNodes.get(0).setTextContent(finalTxt);
            for (int i = 1; i < tNodes.size(); i++) {
                tNodes.get(i).setTextContent("");
            }
            return checkTextboxOverflow(pElement, orig, finalTxt);
        }
    }

    private List<AddressedNode> collectAddressedNodes(XWPFDocument doc, boolean includeHeadersFooters) {
        List<AddressedNode> out = new ArrayList<>();
        int[] counters = new int[]{0, 0}; // [paraIdx, tableIdx]
        collectBodyElements("word/document.xml", doc.getBodyElements(), "Body", counters, out);

        if (doc.getFootnotes() != null) {
            int fnIdx = 1;
            for (XWPFFootnote footnote : doc.getFootnotes()) {
                collectBodyElements("word/footnotes.xml#fn" + fnIdx, footnote.getBodyElements(), "Footnote " + fnIdx, new int[]{0, 0}, out);
                fnIdx++;
            }
        }

        if (doc.getComments() != null) {
            int cIdx = 1;
            for (XWPFComment comment : doc.getComments()) {
                int pIdx = 0;
                for (XWPFParagraph cp : comment.getParagraphs()) {
                    if (cp.getText() != null && !cp.getText().isBlank()) {
                        int runIdx = firstTextRunIndex(cp);
                        String addr = "part=word/comments.xml;comment=" + cIdx + ";para=" + pIdx + ";run=" + runIdx;
                        out.add(new ParagraphNode(addr, "comment", "Comment " + cIdx, cp, cp.getNumID() != null));
                    }
                    pIdx++;
                }
                cIdx++;
            }
        }

        if (includeHeadersFooters) {
            int hIdx = 1;
            for (XWPFHeader header : doc.getHeaderList()) {
                collectBodyElements("word/header" + hIdx + ".xml", header.getBodyElements(), "Header " + hIdx, new int[]{0, 0}, out);
                hIdx++;
            }
            int fIdx = 1;
            for (XWPFFooter footer : doc.getFooterList()) {
                collectBodyElements("word/footer" + fIdx + ".xml", footer.getBodyElements(), "Footer " + fIdx, new int[]{0, 0}, out);
                fIdx++;
            }
        }
        return out;
    }

    private void collectBodyElements(
            String partName,
            List<IBodyElement> elements,
            String scope,
            int[] counters,
            List<AddressedNode> out
    ) {
        if (elements == null) return;
        for (IBodyElement el : elements) {
            if (el instanceof XWPFParagraph p) {
                int pIdx = counters[0]++;
                if (p.getText() != null && !p.getText().isBlank()) {
                    int runIdx = firstTextRunIndex(p);
                    String addr = "part=" + partName + ";para=" + pIdx + ";run=" + runIdx;
                    String kind = partName.contains("header") ? "header"
                            : (partName.contains("footer") ? "footer"
                            : (partName.contains("footnote") ? "footnote" : "paragraph"));
                    out.add(new ParagraphNode(addr, kind, scope, p, p.getNumID() != null));
                }
                collectTextBoxParagraphs(partName, pIdx, p, scope, out);
            } else if (el instanceof XWPFTable table) {
                int tblIdx = counters[1]++;
                collectTable(partName, tblIdx, table, scope + " Table", out);
            }
        }
    }

    private void collectTable(String partName, int tblIdx, XWPFTable table, String scope, List<AddressedNode> out) {
        List<XWPFTableRow> rows = table.getRows();
        for (int r = 0; r < rows.size(); r++) {
            List<XWPFTableCell> cells = rows.get(r).getTableCells();
            for (int c = 0; c < cells.size(); c++) {
                String cellPath = tblIdx + "/" + r + "/" + c;
                int pIdx = 0;
                for (XWPFParagraph p : cells.get(c).getParagraphs()) {
                    if (p.getText() != null && !p.getText().isBlank()) {
                        int runIdx = firstTextRunIndex(p);
                        String addr = "part=" + partName + ";table=" + cellPath + ";para=" + pIdx + ";run=" + runIdx;
                        out.add(new ParagraphNode(addr, "table_cell", scope, p, p.getNumID() != null));
                    }
                    collectTextBoxParagraphs(partName + ";table=" + cellPath, pIdx, p, scope + " Textbox", out);
                    pIdx++;
                }
            }
        }
    }

    private void collectTextBoxParagraphs(
            String partPrefix,
            int parentParaIdx,
            XWPFParagraph parentPara,
            String scope,
            List<AddressedNode> out
    ) {
        Node dom = parentPara.getCTP().getDomNode();
        if (dom == null) return;
        List<Element> tbParas = new ArrayList<>();
        findDescendantElements(dom, "txbxContent", "p", tbParas);
        int tbIdx = 0;
        for (Element tbPara : tbParas) {
            List<Element> tNodes = collectWordTextElements(tbPara);
            StringBuilder txt = new StringBuilder();
            for (Element t : tNodes) txt.append(t.getTextContent());
            if (!txt.toString().isBlank()) {
                String addr = "part=" + partPrefix + ";para=" + parentParaIdx + ";txbxPara=" + tbIdx;
                out.add(new TextboxParagraphNode(addr, scope + " TextBox", tbPara));
            }
            tbIdx++;
        }
    }

    private static void findDescendantElements(Node node, String containerLocal, String targetLocal, List<Element> out) {
        NodeList children = node.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node ch = children.item(i);
            if (ch instanceof Element el) {
                String local = el.getLocalName() != null ? el.getLocalName() : el.getNodeName();
                if (containerLocal.equals(local)) {
                    collectDirectDescendantLocal(el, targetLocal, out);
                } else {
                    findDescendantElements(el, containerLocal, targetLocal, out);
                }
            }
        }
    }

    private static void collectDirectDescendantLocal(Node node, String targetLocal, List<Element> out) {
        NodeList children = node.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node ch = children.item(i);
            if (ch instanceof Element el) {
                String local = el.getLocalName() != null ? el.getLocalName() : el.getNodeName();
                if (targetLocal.equals(local)) {
                    out.add(el);
                } else {
                    collectDirectDescendantLocal(el, targetLocal, out);
                }
            }
        }
    }

    private static List<Element> collectWordTextElements(Element pElement) {
        List<Element> out = new ArrayList<>();
        collectDirectDescendantLocal(pElement, "t", out);
        return out;
    }

    private static int firstTextRunIndex(XWPFParagraph p) {
        List<XWPFRun> runs = p.getRuns();
        for (int i = 0; i < runs.size(); i++) {
            if (!hasEmbeddedDrawingOrPicture(runs.get(i))) {
                return i;
            }
        }
        return 0;
    }

    private static boolean hasEmbeddedDrawingOrPicture(XWPFRun run) {
        if (run.getEmbeddedPictures() != null && !run.getEmbeddedPictures().isEmpty()) return true;
        return run.getCTR().sizeOfDrawingArray() > 0 || run.getCTR().sizeOfPictArray() > 0;
    }

    private static void clearRunText(XWPFRun run) {
        int textPos = run.getCTR().sizeOfTArray();
        for (int i = textPos - 1; i >= 0; i--) {
            run.setText("", i);
        }
    }

    private static void setRunSingleText(XWPFRun run, String value) {
        run.setText(value, 0);
        int posCount = run.getCTR().sizeOfTArray();
        for (int i = posCount - 1; i >= 1; i--) {
            run.setText("", i);
        }
    }

    private static boolean checkAndAutofitCellOverflow(
            XWPFParagraph paragraph,
            XWPFRun run,
            String origText,
            String finalTxt
    ) {
        if (!(paragraph.getBody() instanceof XWPFTableCell cell) || finalTxt == null || finalTxt.isBlank()) {
            return false;
        }
        double cellWidthPt = 120.0;
        try {
            if (cell.getWidthType() == TableWidthType.DXA && cell.getWidth() > 0) {
                cellWidthPt = cell.getWidth() / 20.0;
            } else if (cell.getWidthDecimal() > 0) {
                cellWidthPt = cell.getWidthDecimal() / 20.0;
            }
        } catch (Exception ignored) {}

        double fontPt = run != null && run.getFontSizeAsDouble() != null ? run.getFontSizeAsDouble() : 11.0;
        double origLen = origText == null ? 0 : origText.length();
        double charsPerLine = Math.max(4.0, cellWidthPt / (fontPt * 0.52));
        double origLines = Math.max(1.0, Math.ceil(Math.max(1.0, origLen) / charsPerLine));
        double newLines = Math.ceil(finalTxt.length() / charsPerLine);

        boolean hadFit = cell.getCTTc() != null && cell.getCTTc().isSetTcPr() && cell.getCTTc().getTcPr().isSetTcFitText();
        if (newLines > origLines * 1.45 || (finalTxt.length() > charsPerLine * 1.25 && finalTxt.length() > Math.max(20.0, origLen * 1.6))) {
            // Apply tcFitText / modest font shrink to preserve table alignment
            try {
                CTTcPr tcPr = cell.getCTTc().isSetTcPr() ? cell.getCTTc().getTcPr() : cell.getCTTc().addNewTcPr();
                if (!tcPr.isSetTcFitText()) {
                    tcPr.addNewTcFitText();
                }
                if (run != null && fontPt > 8.5) {
                    run.setFontSize(Math.max(8.0, Math.round(fontPt * 0.82 * 2.0) / 2.0));
                }
            } catch (Exception ignored) {}

            double shrunkFontPt = run != null && run.getFontSizeAsDouble() != null ? run.getFontSizeAsDouble() : Math.max(8.0, fontPt * 0.82);
            double shrunkCharsPerLine = Math.max(4.0, cellWidthPt / (shrunkFontPt * 0.52));
            double shrunkLines = Math.ceil(finalTxt.length() / shrunkCharsPerLine);
            return hadFit || shrunkLines > Math.max(2.0, origLines * 1.6);
        }
        return false;
    }

    private static boolean checkTextboxOverflow(Element pElement, String orig, String finalTxt) {
        if (finalTxt == null || finalTxt.isBlank()) return false;
        Node cur = pElement;
        while (cur != null) {
            if (cur instanceof Element el) {
                NodeList exts = el.getElementsByTagNameNS("*", "extent");
                if (exts.getLength() == 0) exts = el.getElementsByTagNameNS("*", "ext");
                if (exts.getLength() > 0 && exts.item(0) instanceof Element ext) {
                    try {
                        double cx = Double.parseDouble(ext.getAttribute("cx")) / 12700.0;
                        double cy = Double.parseDouble(ext.getAttribute("cy")) / 12700.0;
                        if (cx > 10 && cy > 8) {
                            double cap = Math.max(8.0, (cx / 5.5) * Math.max(1.0, cy / 13.5));
                            return finalTxt.length() > cap * 1.15;
                        }
                    } catch (Exception ignored) {}
                }
            }
            cur = cur.getParentNode();
        }
        return orig != null && !orig.isEmpty() && finalTxt.length() > Math.max(80, orig.length() * 2.4);
    }

    private static void copyRunStyle(XWPFRun src, XWPFRun tgt) {
        if (src.getFontFamily() != null) tgt.setFontFamily(src.getFontFamily());
        if (src.getFontSizeAsDouble() != null) tgt.setFontSize(src.getFontSizeAsDouble());
        tgt.setBold(src.isBold());
        tgt.setItalic(src.isItalic());
        if (src.getColor() != null) tgt.setColor(src.getColor());
    }
}
