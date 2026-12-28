package com.code.acklet.translate.format;

import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.apache.poi.sl.usermodel.Placeholder;
import org.apache.poi.sl.usermodel.TextParagraph;
import org.apache.poi.sl.usermodel.TextShape;
import org.apache.poi.xslf.usermodel.*;
import org.springframework.stereotype.Component;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import java.awt.geom.Rectangle2D;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Mode B full-fidelity PPTX writer keyed by (slideId, shapeId, paragraphIndex, runIndex).
 * Supports shapes, grouped shapes, tables, speaker notes (when enabled), and chart titles/axes
 * (when enabled, leaving chart numeric data untouched). Enables TextAutofit.NORMAL and flags
 * overflow candidates when long translations exceed shape bounds.
 */
@Component
public class PptxTranslationHandler implements FormatTranslationHandler {

    @Override
    public TranslateFormat format() {
        return TranslateFormat.PPTX;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        SafeArchiveSupport.readZipEntries(source);
        boolean includeHeadersFooters = options != null && options.isTranslateHeadersFooters();
        boolean includeNotes = options != null && options.isTranslateSpeakerNotes();
        boolean includeChartText = options != null && options.isTranslateChartText();

        List<SegmentUnit> segments = new ArrayList<>();
        int[] counters = new int[]{0, 0}; // [mediaCount, chartCount]
        int segIdx = 0;

        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {

            List<XSLFSlide> slides = ppt.getSlides();
            List<AddressedNode> nodes = collectNodes(slides, includeHeadersFooters, includeNotes, includeChartText, counters);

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
                        .pageNumber(node.slideNumber())
                        .locationHint(node.locationHint())
                        .build());
            }

            int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
            ExtractedDocument doc = ExtractedDocument.builder()
                    .format(TranslateFormat.PPTX)
                    .pageCount(Math.max(1, slides.size()))
                    .charCount(charCount)
                    .imageCount(counters[0])
                    .chartCount(counters[1])
                    .segments(segments)
                    .build();
            NodeAddressSupport.populateAddressMap(doc);
            return doc;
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
        boolean includeNotes = options != null && options.isTranslateSpeakerNotes();
        boolean includeChartText = options != null && options.isTranslateChartText();
        boolean bilingual = options != null && options.isBilingualOutput();
        boolean rtl = SupportedLanguages.isRtl(targetLanguage);
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {

            List<AddressedNode> nodes = collectNodes(
                    ppt.getSlides(), includeHeadersFooters, includeNotes, includeChartText, new int[]{0, 0}
            );
            for (AddressedNode node : nodes) {
                String tgt = byAddress.get(node.address());
                if (tgt == null) continue;
                boolean overflowed = node.applyTranslation(tgt, bilingual, rtl);
                if (overflowed) {
                    SegmentUnit seg = NodeAddressSupport.findSegmentByAddress(extracted, node.address());
                    if (seg != null) {
                        seg.setOverflowFlagged(true);
                        if (!seg.getValidationIssues().contains("PPTX_SHAPE_OVERFLOW")) {
                            seg.getValidationIssues().add("PPTX_SHAPE_OVERFLOW");
                        }
                    }
                }
            }

            try (OutputStream os = Files.newOutputStream(target)) {
                ppt.write(os);
            }
        }
    }

    private sealed interface AddressedNode permits SlideParagraphNode, ChartTextNode {
        String address();
        String kind();
        int slideNumber();
        String locationHint();
        String text();
        boolean listItem();
        boolean applyTranslation(String translatedText, boolean bilingual, boolean rtl);
    }

    private record SlideParagraphNode(
            String address,
            String kind,
            int slideNumber,
            String locationHint,
            XSLFTextShape parentShape,
            XSLFTextParagraph paragraph
    ) implements AddressedNode {
        @Override
        public String text() {
            return paragraph.getText();
        }

        @Override
        public boolean listItem() {
            return paragraph.isBullet();
        }

        @Override
        public boolean applyTranslation(String translatedText, boolean bilingual, boolean rtl) {
            String original = paragraph.getText();
            List<XSLFTextRun> runs = paragraph.getTextRuns();
            XSLFTextRun anchor = runs.isEmpty() ? paragraph.addNewTextRun() : runs.get(0);
            for (XSLFTextRun run : runs) {
                if (run != anchor) {
                    run.setText("");
                }
            }

            String finalTxt = bilingual ? ((original == null ? "" : original) + "\n" + translatedText) : translatedText;
            anchor.setText(finalTxt);

            if (rtl && !bilingual) {
                paragraph.setTextAlign(TextParagraph.TextAlign.RIGHT);
            }

            if (parentShape != null) {
                boolean overflowed = estimateShapeOverflow(parentShape, finalTxt);
                if (overflowed) {
                    try {
                        parentShape.setTextAutofit(TextShape.TextAutofit.NORMAL);
                    } catch (Exception ignored) {}
                }
                return overflowed;
            }
            return false;
        }
    }

    private record ChartTextNode(
            String address,
            String kind,
            int slideNumber,
            String locationHint,
            Element textElement
    ) implements AddressedNode {
        @Override
        public String text() {
            return textElement.getTextContent();
        }

        @Override
        public boolean listItem() {
            return false;
        }

        @Override
        public boolean applyTranslation(String translatedText, boolean bilingual, boolean rtl) {
            String orig = textElement.getTextContent();
            textElement.setTextContent(bilingual ? (orig + " / " + translatedText) : translatedText);
            return false;
        }
    }

    private List<AddressedNode> collectNodes(
            List<XSLFSlide> slides,
            boolean includeHeadersFooters,
            boolean includeNotes,
            boolean includeChartText,
            int[] counters
    ) {
        List<AddressedNode> out = new ArrayList<>();
        for (int i = 0; i < slides.size(); i++) {
            XSLFSlide slide = slides.get(i);
            int slideNum = i + 1;
            String slideId = "s" + slideNum;
            collectShapes(slide.getShapes(), slideNum, slideId, "Slide " + slideNum, includeHeadersFooters, counters, out);

            if (includeChartText && slide.getRelations() != null) {
                int chIdx = 0;
                for (var rel : slide.getRelations()) {
                    if (rel instanceof XSLFChart chart) {
                        collectChartTextNodes(chart, slideNum, slideId, chIdx++, out);
                    }
                }
            }

            if (includeNotes) {
                XSLFNotes notes = slide.getNotes();
                if (notes != null) {
                    collectShapes(notes.getShapes(), slideNum, slideId + "-notes", "Slide " + slideNum + " Notes",
                            includeHeadersFooters, new int[]{0, 0}, out);
                }
            }
        }
        return out;
    }

    private void collectShapes(
            List<XSLFShape> shapes,
            int slideNum,
            String slideId,
            String scope,
            boolean includeHeadersFooters,
            int[] counters,
            List<AddressedNode> out
    ) {
        if (shapes == null) return;
        String kindPrefix = scope.contains("Notes") ? "note" : "shape";
        for (XSLFShape shape : shapes) {
            if (shape instanceof XSLFPictureShape) {
                counters[0]++;
            } else if (shape instanceof XSLFGraphicFrame gf) {
                if (gf.hasChart()) {
                    counters[1]++;
                } else if (!(shape instanceof XSLFTable)) {
                    counters[0]++;
                }
            }

            if (shape instanceof XSLFTextShape textShape) {
                Placeholder ph = textShape.getPlaceholder();
                if (!includeHeadersFooters && ph != null && (ph == Placeholder.FOOTER
                        || ph == Placeholder.HEADER
                        || ph == Placeholder.SLIDE_NUMBER
                        || ph == Placeholder.DATETIME)) {
                    continue;
                }
                List<XSLFTextParagraph> paras = textShape.getTextParagraphs();
                for (int pIdx = 0; pIdx < paras.size(); pIdx++) {
                    XSLFTextParagraph p = paras.get(pIdx);
                    int runIdx = p.getTextRuns().isEmpty() ? 0 : 0;
                    String addr = "slide=" + slideId + ";shape=" + shape.getShapeId() + ";para=" + pIdx + ";run=" + runIdx + ";kind=" + kindPrefix;
                    out.add(new SlideParagraphNode(addr, kindPrefix, slideNum, scope, textShape, p));
                }
            } else if (shape instanceof XSLFTable table) {
                List<XSLFTableRow> rows = table.getRows();
                for (int r = 0; r < rows.size(); r++) {
                    List<XSLFTableCell> cells = rows.get(r).getCells();
                    for (int c = 0; c < cells.size(); c++) {
                        XSLFTableCell cell = cells.get(c);
                        List<XSLFTextParagraph> paras = cell.getTextParagraphs();
                        for (int pIdx = 0; pIdx < paras.size(); pIdx++) {
                            String addr = "slide=" + slideId + ";shape=" + shape.getShapeId()
                                    + ";cell=" + r + "/" + c + ";para=" + pIdx + ";run=0;kind=table";
                            out.add(new SlideParagraphNode(addr, "table", slideNum, scope + " Table", cell, paras.get(pIdx)));
                        }
                    }
                }
            } else if (shape instanceof XSLFGroupShape group) {
                collectShapes(group.getShapes(), slideNum, slideId, scope, includeHeadersFooters, counters, out);
            }
        }
    }

    private void collectChartTextNodes(XSLFChart chart, int slideNum, String slideId, int chartIdx, List<AddressedNode> out) {
        Node dom = chart.getCTChart().getDomNode();
        if (dom == null) return;
        List<Element> tNodes = new ArrayList<>();
        collectChartTitleTextElements(dom, tNodes, false);
        for (int i = 0; i < tNodes.size(); i++) {
            Element el = tNodes.get(i);
            if (el.getTextContent() == null || el.getTextContent().isBlank()) continue;
            String addr = "slide=" + slideId + ";chart=" + chartIdx + ";textNode=" + i + ";kind=chart_title";
            out.add(new ChartTextNode(addr, "chart_title", slideNum, "Slide " + slideNum + " Chart", el));
        }
    }

    /** Only traverse title (<c:title>) subtrees so numeric/series cache values stay untouched. */
    private void collectChartTitleTextElements(Node node, List<Element> out, boolean insideTitle) {
        NodeList children = node.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node ch = children.item(i);
            if (ch instanceof Element el) {
                String local = el.getLocalName() != null ? el.getLocalName() : el.getNodeName();
                boolean nowInside = insideTitle || "title".equals(local);
                if (insideTitle && "t".equals(local)) {
                    out.add(el);
                } else {
                    collectChartTitleTextElements(el, out, nowInside);
                }
            }
        }
    }

    private static boolean estimateShapeOverflow(XSLFTextShape shape, String fullText) {
        if (shape == null || fullText == null || fullText.isBlank()) return false;
        Rectangle2D anchor = shape.getAnchor();
        if (anchor == null || anchor.getWidth() <= 0 || anchor.getHeight() <= 0) return false;
        double minPt = 8.0;
        double charsPerLine = Math.max(8.0, anchor.getWidth() / (minPt * 0.52));
        double maxLines = Math.max(1.0, anchor.getHeight() / (minPt * 1.15));
        int estimatedLines = 0;
        for (String rawLine : fullText.split("\\r?\\n")) {
            estimatedLines += Math.max(1, (int) Math.ceil(rawLine.length() / charsPerLine));
        }
        return estimatedLines > maxLines * 1.15;
    }
}
