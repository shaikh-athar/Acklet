package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.PageRangeParser;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.graphics.state.RenderingMode;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.sl.usermodel.PictureData;
import org.apache.poi.util.LittleEndian;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFGroupShape;
import org.apache.poi.xslf.usermodel.XSLFNotes;
import org.apache.poi.xslf.usermodel.XSLFPictureData;
import org.apache.poi.xslf.usermodel.XSLFPictureShape;
import org.apache.poi.xslf.usermodel.XSLFShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTable;
import org.apache.poi.xslf.usermodel.XSLFTableCell;
import org.apache.poi.xslf.usermodel.XSLFTableRow;
import org.apache.poi.xslf.usermodel.XSLFTextParagraph;
import org.apache.poi.xslf.usermodel.XSLFTextRun;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xslf.usermodel.XSLFTextBox;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Pure-Java presentation conversion adapter supporting legacy binary PowerPoint (.ppt -> .pdf)
 * and OpenDocument Presentation (.odp -> .pdf, .jpg, .png, .txt) with positioned slide frames,
 * styled typography, lists, tables, embedded images (including EMF/WMF BLIPs), searchable PDF
 * overlays, and multi-slide ZIP image exports.
 */
@Slf4j
public final class PresentationConversionAdapter {

    private static final double DEFAULT_SLIDE_W_PT = 793.7;
    private static final double DEFAULT_SLIDE_H_PT = 595.3;
    private static final Pattern LEN_PATTERN = Pattern.compile("(-?[0-9]+(?:\\.[0-9]+)?)\\s*(cm|mm|in|pt|px|%)?", Pattern.CASE_INSENSITIVE);
    private static final Charset CP1252 = Charset.forName("windows-1252");

    private static final List<Color> DEFAULT_PPT_SCHEME = List.of(
            Color.WHITE,
            new Color(15, 23, 42),
            new Color(128, 128, 128),
            new Color(15, 23, 42),
            new Color(187, 224, 227),
            new Color(51, 51, 153),
            new Color(0, 153, 153),
            new Color(153, 204, 0)
    );

    public record SlideDeck(double widthPt, double heightPt, List<SlidePage> slides) {}

    public record SlidePage(
            int index,
            Color backgroundColor,
            BufferedImage backgroundImage,
            List<SlideElement> elements,
            List<String> plainTextLines,
            List<String> notesLines
    ) {
        public SlidePage(
                int index,
                Color backgroundColor,
                BufferedImage backgroundImage,
                List<SlideElement> elements,
                List<String> plainTextLines
        ) {
            this(index, backgroundColor, backgroundImage, elements, plainTextLines, List.of());
        }
    }

    public sealed interface SlideElement permits SlideTextBox, SlidePicture, SlideTable, SlideLine {}

    public record SlideTextBox(
            double x,
            double y,
            double w,
            double h,
            Color fillColor,
            Color borderColor,
            float borderWidthPt,
            boolean ellipse,
            List<SlideParagraph> paragraphs,
            String verticalAlign,
            double padLeftPt,
            double padTopPt,
            double padRightPt,
            double padBottomPt,
            float lineSpacingRatio
    ) implements SlideElement {
        public SlideTextBox(
                double x,
                double y,
                double w,
                double h,
                Color fillColor,
                Color borderColor,
                float borderWidthPt,
                boolean ellipse,
                List<SlideParagraph> paragraphs
        ) {
            this(x, y, w, h, fillColor, borderColor, borderWidthPt, ellipse, paragraphs,
                    "top", 5.0, 4.0, 5.0, 4.0, 1.12f);
        }
    }

    public record SlideParagraph(
            String align,
            boolean bullet,
            String bulletChar,
            int indentLevel,
            List<SlideRun> runs
    ) {}

    public record SlideRun(
            String text,
            String fontFamily,
            float fontSizePt,
            boolean bold,
            boolean italic,
            boolean underline,
            Color color
    ) {}

    public record SlidePicture(double x, double y, double w, double h, BufferedImage image) implements SlideElement {}

    public record SlideTable(
            double x,
            double y,
            double w,
            double h,
            List<List<SlideTableCell>> rows,
            double[] colWidthsPt,
            double[] rowHeightsPt
    ) implements SlideElement {
        public SlideTable(double x, double y, double w, double h, List<List<SlideTableCell>> rows) {
            this(x, y, w, h, rows, null, null);
        }
    }

    public record SlideTableCell(String text, Color fillColor, Color borderColor, Color textColor, boolean bold, float fontSizePt) {}

    public record SlideLine(double x1, double y1, double x2, double y2, Color strokeColor, float strokeWidthPt) implements SlideElement {}

    private PresentationConversionAdapter() {}

    // ── Public Entry Points ──────────────────────────────────────────────────

    public static SlideDeck parsePresentation(Path source, String ext) throws Exception {
        String norm = ext != null ? ext.toLowerCase(Locale.ROOT).trim() : "";
        if ("odp".equals(norm)) {
            return parseOdp(source);
        }
        if ("ppt".equals(norm)) {
            return parsePpt(source);
        }
        throw new ConversionException("UNSUPPORTED_PAIR: Unsupported presentation input format: " + ext);
    }

    public static void convertPpt(Path source, Path target, String outExt, ConversionOptions options) throws Exception {
        String out = outExt != null ? outExt.toLowerCase(Locale.ROOT).trim() : "";
        SlideDeck deck = parsePpt(source);
        switch (out) {
            case "pdf" -> convertToPdf(deck, target, options);
            case "pptx" -> convertDeckToPptx(deck, target, options);
            case "txt" -> convertToTxt(deck, target, options);
            case "png", "jpg", "jpeg" -> convertToImages(deck, source, target, out, options);
            case "odp", "docx", "odt", "rtf", "html", "md" -> {
                StructuredDocument doc = deckToStructuredDocument(deck, options);
                String baseName = source.getFileName() != null ? source.getFileName().toString() : "presentation";
                if (baseName.contains(".")) baseName = baseName.substring(0, baseName.lastIndexOf('.'));
                StructuredDocumentRenderer.render(doc, out, target, baseName);
            }
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported PPT conversion target: " + outExt);
        }
    }

    public static void convertPptToPdf(Path source, Path target, ConversionOptions options) throws Exception {
        SlideDeck deck = parsePpt(source);
        convertToPdf(deck, target, options);
    }

    public static void convertOdp(Path source, Path target, String outExt, ConversionOptions options) throws Exception {
        String out = outExt != null ? outExt.toLowerCase(Locale.ROOT).trim() : "";
        SlideDeck deck = parseOdp(source);
        switch (out) {
            case "pdf" -> convertToPdf(deck, target, options);
            case "pptx" -> convertDeckToPptx(deck, target, options);
            case "png", "jpg", "jpeg" -> convertToImages(deck, source, target, out, options);
            case "txt" -> convertToTxt(deck, target, options);
            case "docx", "odt", "rtf", "html", "md" -> {
                StructuredDocument doc = deckToStructuredDocument(deck, options);
                String baseName = source.getFileName() != null ? source.getFileName().toString() : "presentation";
                if (baseName.contains(".")) baseName = baseName.substring(0, baseName.lastIndexOf('.'));
                StructuredDocumentRenderer.render(doc, out, target, baseName);
            }
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported ODP conversion target: " + outExt);
        }
    }

    public static void convertOdpToImage(Path source, Path target, String format, ConversionOptions options) throws Exception {
        SlideDeck deck = parseOdp(source);
        convertToImages(deck, source, target, format, options);
    }

    public static String extractPlainText(Path source, String ext) throws Exception {
        SlideDeck deck = parsePresentation(source, ext);
        StringBuilder sb = new StringBuilder();
        for (SlidePage page : deck.slides()) {
            for (String line : page.plainTextLines()) {
                if (line != null && !line.isBlank()) {
                    sb.append(line.trim()).append('\n');
                }
            }
            if (page.notesLines() != null && !page.notesLines().isEmpty()) {
                for (String n : page.notesLines()) {
                    if (n != null && !n.isBlank()) {
                        sb.append(n.trim()).append('\n');
                    }
                }
            }
            sb.append('\n');
        }
        return sb.toString().trim();
    }

    public static void convertToPdf(SlideDeck deck, Path target, ConversionOptions options) throws Exception {
        List<SlidePage> selected = selectSlides(deck, options);
        if (selected.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
        }

        float slideW = (float) Math.max(120.0, deck.widthPt());
        float slideH = (float) Math.max(90.0, deck.heightPt());
        double scale = selected.size() > 30 ? 2.0 : 2.5;
        int imgW = Math.max(1, (int) Math.round(slideW * scale));
        int imgH = Math.max(1, (int) Math.round(slideH * scale));

        try (PDDocument doc = new PDDocument()) {
            PDFont font = resolvePdfFont(doc);
            for (SlidePage slide : selected) {
                PDPage page = new PDPage(new PDRectangle(slideW, slideH));
                doc.addPage(page);

                BufferedImage bim = renderSlideImage(slide, slideW, slideH, imgW, imgH, scale, BufferedImage.TYPE_INT_RGB);
                PDImageXObject pdImage = LosslessFactory.createFromImage(doc, bim);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.drawImage(pdImage, 0, 0, slideW, slideH);
                    try {
                        drawSearchableOverlay(cs, slide, slideW, slideH, font);
                    } catch (Throwable ignored) {}
                }
            }
            doc.save(target.toFile());
        }
    }

    public static void convertToImages(SlideDeck deck, Path source, Path target, String format, ConversionOptions options) throws Exception {
        List<SlidePage> selected = selectSlides(deck, options);
        if (selected.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
        }

        String imgFmt = ("jpg".equalsIgnoreCase(format) || "jpeg".equalsIgnoreCase(format)) ? "jpg" : "png";
        double dpi = 150.0;
        if (options != null && options.getDpi() != null && (options.getDpi() == 150 || options.getDpi() == 200 || options.getDpi() == 300)) {
            dpi = options.getDpi();
        } else if (options != null && "exact".equalsIgnoreCase(options.getFidelity())) {
            dpi = 200.0;
        }
        double scale = Math.max(1.5, dpi / 72.0);
        int quality = (options != null && "exact".equalsIgnoreCase(options.getFidelity())) ? 95 : 90;

        float slideW = (float) Math.max(120.0, deck.widthPt());
        float slideH = (float) Math.max(90.0, deck.heightPt());
        int imgW = Math.max(1, (int) Math.round(slideW * scale));
        int imgH = Math.max(1, (int) Math.round(slideH * scale));
        int bufType = "jpg".equals(imgFmt) ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_INT_ARGB;

        if (selected.size() == 1) {
            BufferedImage bim = renderSlideImage(selected.get(0), slideW, slideH, imgW, imgH, scale, bufType);
            byte[] encoded = encodeImage(bim, imgFmt, quality);
            Files.write(target, encoded);
            return;
        }

        String fileName = source.getFileName().toString().replaceFirst("^(in|out)-[a-zA-Z0-9]+-", "");
        String base = fileName.contains(".") ? fileName.substring(0, fileName.lastIndexOf('.')) : fileName;
        if (base.isBlank()) base = "presentation";

        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
            for (SlidePage slide : selected) {
                BufferedImage bim = renderSlideImage(slide, slideW, slideH, imgW, imgH, scale, bufType);
                byte[] encoded = encodeImage(bim, imgFmt, quality);
                zos.putNextEntry(new ZipEntry(String.format(Locale.ROOT, "%s-slide-%d.%s", base, slide.index(), imgFmt)));
                zos.write(encoded);
                zos.closeEntry();
            }
        }
    }

    public static void convertToTxt(SlideDeck deck, Path target, ConversionOptions options) throws IOException {
        List<SlidePage> selected = selectSlides(deck, options);
        if (selected.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
        }
        StringBuilder sb = new StringBuilder();
        for (SlidePage slide : selected) {
            boolean slideHasText = false;
            for (String line : slide.plainTextLines()) {
                if (line != null && !line.isBlank()) {
                    sb.append(line.trim()).append('\n');
                    slideHasText = true;
                }
            }
            if (slide.notesLines() != null && !slide.notesLines().isEmpty()) {
                for (String note : slide.notesLines()) {
                    if (note != null && !note.isBlank()) {
                        sb.append("Notes: ").append(note.trim()).append('\n');
                        slideHasText = true;
                    }
                }
            }
            if (slideHasText) {
                sb.append('\n');
            }
        }
        String text = sb.toString().trim();
        if (text.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't read enough text from this file to convert it.");
        }
        Files.writeString(target, text + "\n", StandardCharsets.UTF_8);
    }

    private static List<SlidePage> selectSlides(SlideDeck deck, ConversionOptions options) {
        List<SlidePage> all = deck.slides();
        if (all.isEmpty()) return List.of();
        if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
            List<Integer> nums = PageRangeParser.parse(options.getPageRange(), all.size());
            if (!nums.isEmpty()) {
                List<SlidePage> picked = new ArrayList<>();
                for (int n : nums) {
                    if (n >= 1 && n <= all.size()) {
                        picked.add(all.get(n - 1));
                    }
                }
                if (!picked.isEmpty()) return picked;
            }
        }
        return all;
    }

    // ── ODP Parser ───────────────────────────────────────────────────────────

    private static final class OdpStyle {
        String parentName;
        Color fillColor;
        boolean explicitNoFill;
        Color strokeColor;
        boolean explicitNoStroke;
        float strokeWidthPt = 0f;
        String fontFamily;
        Float fontSizePt;
        Boolean bold;
        Boolean italic;
        Boolean underline;
        Color textColor;
        String textAlign;
        String verticalAlign;
        Double padTopPt;
        Double padBottomPt;
        Double padLeftPt;
        Double padRightPt;
        Double colWidthPt;
        Double rowHeightPt;
        Float lineSpacingRatio;
        Boolean bgObjectsVisible;
        Color cellBorderColor;
        boolean explicitNoCellBorder;
    }

    public static SlideDeck parseOdp(Path source) throws Exception {
        byte[] prefix = readPrefix(source, 8);
        if (prefix.length < 4 || prefix[0] != 0x50 || prefix[1] != 0x4B) {
            throw new ConversionException("CORRUPTED_FILE: OpenDocument Presentation must be a valid .odp archive.");
        }

        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);
        byte[] contentBytes = entries.get("content.xml");
        if ((contentBytes == null || contentBytes.length == 0) && entries.containsKey("ppt/presentation.xml")) {
            return parseXmlSlideShowFallback(source);
        }
        if (contentBytes == null || contentBytes.length == 0) {
            throw new ConversionException("CORRUPTED_FILE: OpenDocument content.xml is missing.");
        }

        Document contentDoc = parseSecureXml(contentBytes);
        Document stylesDoc = entries.containsKey("styles.xml") ? parseSecureXml(entries.get("styles.xml")) : null;

        Map<String, OdpStyle> styles = new HashMap<>();
        Map<String, String> masterStyleNames = new HashMap<>();
        Map<String, Element> masterPages = new LinkedHashMap<>();
        double[] pageDims = new double[]{DEFAULT_SLIDE_W_PT, DEFAULT_SLIDE_H_PT};
        boolean[] hasPresentationLayout = new boolean[]{false};

        if (stylesDoc != null) {
            collectOdpStyles(stylesDoc, styles, masterStyleNames, masterPages, pageDims, hasPresentationLayout);
        }
        collectOdpStyles(contentDoc, styles, masterStyleNames, masterPages, pageDims, hasPresentationLayout);

        Map<String, byte[]> mediaFiles = indexMediaEntries(entries);
        List<Element> drawPages = collectDrawPages(contentDoc);
        if (drawPages.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: This ODP presentation contains no slides.");
        }

        double slideW = pageDims[0] > 60 ? pageDims[0] : DEFAULT_SLIDE_W_PT;
        double slideH = pageDims[1] > 60 ? pageDims[1] : DEFAULT_SLIDE_H_PT;

        // Pre-parse master page visual background elements (excluding placeholders & speaker notes)
        Map<String, List<SlideElement>> masterElementCache = new HashMap<>();
        Element defaultMasterEl = masterPages.isEmpty() ? null : masterPages.values().iterator().next();

        List<SlidePage> slides = new ArrayList<>();
        int slideIdx = 1;
        for (Element pageEl : drawPages) {
            String masterName = attr(pageEl, "draw:master-page-name");
            String pageStyleName = firstNonBlank(
                    attr(pageEl, "draw:style-name"),
                    masterStyleNames.get(masterName)
            );
            OdpStyle pageStyle = resolveOdpStyle(pageStyleName, styles);
            Color bgColor = (pageStyle != null && !pageStyle.explicitNoFill && pageStyle.fillColor != null)
                    ? pageStyle.fillColor
                    : Color.WHITE;

            List<SlideElement> elements = new ArrayList<>();
            List<String> plainTextLines = new ArrayList<>();

            boolean showBgObjects = pageStyle == null || pageStyle.bgObjectsVisible == null || pageStyle.bgObjectsVisible;
            if (showBgObjects) {
                Element masterEl = (masterName != null && masterPages.containsKey(masterName))
                        ? masterPages.get(masterName)
                        : defaultMasterEl;
                if (masterEl != null) {
                    String cacheKey = masterName != null ? masterName : "__default__";
                    List<SlideElement> masterEls = masterElementCache.computeIfAbsent(cacheKey, ignored -> {
                        List<SlideElement> mList = new ArrayList<>();
                        collectOdpPageChildren(masterEl, mList, null, styles, entries, mediaFiles, slideW, slideH, true);
                        return mList;
                    });
                    elements.addAll(masterEls);
                }
            }

            List<String> notesLines = collectOdpNotesLines(pageEl);
            collectOdpPageChildren(pageEl, elements, plainTextLines, styles, entries, mediaFiles, slideW, slideH, false);

            slides.add(new SlidePage(slideIdx++, bgColor, null, elements, plainTextLines, notesLines));
        }

        boolean hasAnyContent = slides.stream().anyMatch(s -> !s.elements().isEmpty() || !s.plainTextLines().isEmpty());
        if (!hasAnyContent) {
            throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't read enough content from this ODP file.");
        }

        return new SlideDeck(slideW, slideH, slides);
    }

    private static void collectOdpStyles(
            Document doc,
            Map<String, OdpStyle> styles,
            Map<String, String> masterStyleNames,
            Map<String, Element> masterPages,
            double[] pageDims,
            boolean[] hasPresentationLayout
    ) {
        Map<String, double[]> pageLayouts = new HashMap<>();
        NodeList layoutNodes = doc.getElementsByTagName("*");
        for (int i = 0; i < layoutNodes.getLength(); i++) {
            Node n = layoutNodes.item(i);
            if (!(n instanceof Element el)) continue;
            String local = localName(el);
            if ("page-layout".equals(local)) {
                String layoutName = attr(el, "style:name");
                NodeList kids = el.getChildNodes();
                for (int k = 0; k < kids.getLength(); k++) {
                    if (kids.item(k) instanceof Element kel && "page-layout-properties".equals(localName(kel))) {
                        double pw = parseLengthPt(attr(kel, "fo:page-width"), 0);
                        double ph = parseLengthPt(attr(kel, "fo:page-height"), 0);
                        if (pw > 60 && ph > 60) {
                            if (layoutName != null) pageLayouts.put(layoutName, new double[]{pw, ph});
                            String orient = attr(kel, "style:print-orientation");
                            if (!hasPresentationLayout[0] && "landscape".equalsIgnoreCase(orient)) {
                                pageDims[0] = pw;
                                pageDims[1] = ph;
                            }
                        }
                    }
                }
            } else if ("master-page".equals(local)) {
                String mName = attr(el, "style:name");
                String mStyle = attr(el, "draw:style-name");
                String plName = attr(el, "style:page-layout-name");
                if (mName != null && !mName.isBlank()) {
                    masterPages.put(mName, el);
                    if (mStyle != null && !mStyle.isBlank()) {
                        masterStyleNames.put(mName, mStyle);
                    }
                }
                if (plName != null && pageLayouts.containsKey(plName)) {
                    double[] dims = pageLayouts.get(plName);
                    pageDims[0] = dims[0];
                    pageDims[1] = dims[1];
                    hasPresentationLayout[0] = true;
                }
            } else if ("default-style".equals(local) || "style".equals(local)) {
                boolean isDefault = "default-style".equals(local);
                String family = attr(el, "style:family");
                String name = isDefault
                        ? (family != null ? "__default_" + family.toLowerCase(Locale.ROOT) : null)
                        : attr(el, "style:name");
                if (name == null || name.isBlank()) continue;
                OdpStyle st = styles.computeIfAbsent(name, ignored -> new OdpStyle());
                String parent = attr(el, "style:parent-style-name");
                if (parent != null && !parent.isBlank()) {
                    st.parentName = parent;
                } else if (!isDefault && family != null && !family.isBlank()) {
                    st.parentName = "__default_" + family.toLowerCase(Locale.ROOT);
                }

                NodeList props = el.getChildNodes();
                for (int k = 0; k < props.getLength(); k++) {
                    if (!(props.item(k) instanceof Element pel)) continue;
                    String pLocal = localName(pel);
                    if ("drawing-page-properties".equals(pLocal) || "graphic-properties".equals(pLocal)) {
                        String bgVis = attr(pel, "presentation:background-objects-visible");
                        if (bgVis != null) st.bgObjectsVisible = !"false".equalsIgnoreCase(bgVis);

                        String fillMode = attr(pel, "draw:fill");
                        if ("none".equalsIgnoreCase(fillMode)) {
                            st.explicitNoFill = true;
                        } else {
                            Color fc = firstColor(attr(pel, "draw:fill-color"), attr(pel, "fo:background-color"));
                            if (fc != null) {
                                st.fillColor = fc;
                                st.explicitNoFill = false;
                            }
                        }

                        String strokeMode = attr(pel, "draw:stroke");
                        if ("none".equalsIgnoreCase(strokeMode)) {
                            st.explicitNoStroke = true;
                            st.strokeColor = null;
                            st.strokeWidthPt = 0f;
                        } else {
                            if ("solid".equalsIgnoreCase(strokeMode) || "dash".equalsIgnoreCase(strokeMode)) {
                                st.explicitNoStroke = false;
                            }
                            Color sc = parseHexColor(attr(pel, "svg:stroke-color"));
                            if (sc != null) {
                                st.strokeColor = sc;
                                st.explicitNoStroke = false;
                            }
                            double sw = parseLengthPt(attr(pel, "svg:stroke-width"), -1);
                            if (sw >= 0) st.strokeWidthPt = (float) sw;
                        }

                        String vAlign = attr(pel, "draw:textarea-vertical-align");
                        if (vAlign != null && !vAlign.isBlank()) {
                            st.verticalAlign = switch (vAlign.toLowerCase(Locale.ROOT)) {
                                case "middle", "center" -> "middle";
                                case "bottom" -> "bottom";
                                default -> "top";
                            };
                        }
                        double pt = parseLengthPt(attr(pel, "fo:padding-top"), -1);
                        double pb = parseLengthPt(attr(pel, "fo:padding-bottom"), -1);
                        double pl = parseLengthPt(attr(pel, "fo:padding-left"), -1);
                        double pr = parseLengthPt(attr(pel, "fo:padding-right"), -1);
                        if (pt >= 0) st.padTopPt = pt;
                        if (pb >= 0) st.padBottomPt = pb;
                        if (pl >= 0) st.padLeftPt = pl;
                        if (pr >= 0) st.padRightPt = pr;
                    } else if ("table-column-properties".equals(pLocal)) {
                        double cw = parseLengthPt(attr(pel, "style:column-width"), -1);
                        if (cw > 0) st.colWidthPt = cw;
                    } else if ("table-row-properties".equals(pLocal)) {
                        double rh = parseLengthPt(firstNonBlank(attr(pel, "style:row-height"), attr(pel, "style:min-row-height")), -1);
                        if (rh > 0) st.rowHeightPt = rh;
                    } else if ("table-cell-properties".equals(pLocal)) {
                        Color bgc = parseHexColor(attr(pel, "fo:background-color"));
                        if (bgc != null) {
                            st.fillColor = bgc;
                            st.explicitNoFill = false;
                        }
                        String bdr = attr(pel, "fo:border");
                        if ("none".equalsIgnoreCase(bdr)) {
                            st.explicitNoCellBorder = true;
                        } else if (bdr != null && bdr.contains("#")) {
                            Color bc = parseHexColor(bdr.substring(bdr.indexOf('#')));
                            if (bc != null) st.cellBorderColor = bc;
                        }
                    } else if ("text-properties".equals(pLocal)) {
                        String ff = firstNonBlank(attr(pel, "fo:font-family"), attr(pel, "style:font-name"));
                        if (ff != null) st.fontFamily = ff.replace("'", "").replaceAll("[0-9]+$", "");
                        double fs = parseLengthPt(attr(pel, "fo:font-size"), -1);
                        if (fs > 2 && fs < 240) st.fontSizePt = (float) fs;
                        String fw = attr(pel, "fo:font-weight");
                        if (fw != null) st.bold = "bold".equalsIgnoreCase(fw) || "700".equals(fw) || "800".equals(fw);
                        String fsStyle = attr(pel, "fo:font-style");
                        if (fsStyle != null) st.italic = "italic".equalsIgnoreCase(fsStyle) || "oblique".equalsIgnoreCase(fsStyle);
                        String ul = attr(pel, "style:text-underline-style");
                        if (ul != null) st.underline = !"none".equalsIgnoreCase(ul);
                        Color tc = parseHexColor(attr(pel, "fo:color"));
                        if (tc != null) st.textColor = tc;
                    } else if ("paragraph-properties".equals(pLocal)) {
                        String align = attr(pel, "fo:text-align");
                        if (align != null) {
                            st.textAlign = switch (align.toLowerCase(Locale.ROOT)) {
                                case "center" -> "center";
                                case "end", "right" -> "right";
                                default -> "left";
                            };
                        }
                        String lh = attr(pel, "fo:line-height");
                        if (lh != null && lh.endsWith("%")) {
                            try {
                                float pct = Float.parseFloat(lh.substring(0, lh.length() - 1).trim());
                                if (pct >= 70 && pct <= 250) st.lineSpacingRatio = pct / 100f;
                            } catch (Exception ignored) {}
                        }
                        String pb = attr(pel, "fo:border");
                        if ("none".equalsIgnoreCase(pb)) st.explicitNoCellBorder = true;
                    }
                }
            }
        }
    }

    private static OdpStyle resolveOdpStyle(String name, Map<String, OdpStyle> styles) {
        if (name == null || !styles.containsKey(name)) return null;
        List<OdpStyle> chain = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        String cur = name;
        while (cur != null && seen.add(cur)) {
            OdpStyle st = styles.get(cur);
            if (st == null) break;
            chain.add(st);
            cur = st.parentName;
        }
        Collections.reverse(chain);
        OdpStyle merged = new OdpStyle();
        for (OdpStyle s : chain) {
            if (s.explicitNoFill) {
                merged.explicitNoFill = true;
                merged.fillColor = null;
            } else if (s.fillColor != null) {
                merged.explicitNoFill = false;
                merged.fillColor = s.fillColor;
            }
            if (s.explicitNoStroke) {
                merged.explicitNoStroke = true;
                merged.strokeColor = null;
                merged.strokeWidthPt = 0f;
            } else {
                if (s.strokeColor != null) {
                    merged.explicitNoStroke = false;
                    merged.strokeColor = s.strokeColor;
                }
                if (s.strokeWidthPt > 0) merged.strokeWidthPt = s.strokeWidthPt;
            }
            if (s.fontFamily != null) merged.fontFamily = s.fontFamily;
            if (s.fontSizePt != null) merged.fontSizePt = s.fontSizePt;
            if (s.bold != null) merged.bold = s.bold;
            if (s.italic != null) merged.italic = s.italic;
            if (s.underline != null) merged.underline = s.underline;
            if (s.textColor != null) merged.textColor = s.textColor;
            if (s.textAlign != null) merged.textAlign = s.textAlign;
            if (s.verticalAlign != null) merged.verticalAlign = s.verticalAlign;
            if (s.padTopPt != null) merged.padTopPt = s.padTopPt;
            if (s.padBottomPt != null) merged.padBottomPt = s.padBottomPt;
            if (s.padLeftPt != null) merged.padLeftPt = s.padLeftPt;
            if (s.padRightPt != null) merged.padRightPt = s.padRightPt;
            if (s.colWidthPt != null) merged.colWidthPt = s.colWidthPt;
            if (s.rowHeightPt != null) merged.rowHeightPt = s.rowHeightPt;
            if (s.lineSpacingRatio != null) merged.lineSpacingRatio = s.lineSpacingRatio;
            if (s.bgObjectsVisible != null) merged.bgObjectsVisible = s.bgObjectsVisible;
            if (s.explicitNoCellBorder) merged.explicitNoCellBorder = true;
            if (s.cellBorderColor != null) {
                merged.cellBorderColor = s.cellBorderColor;
                merged.explicitNoCellBorder = false;
            }
        }
        return merged;
    }

    private static List<Element> collectDrawPages(Document doc) {
        List<Element> pages = new ArrayList<>();
        NodeList nodes = doc.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            if (nodes.item(i) instanceof Element el && "page".equals(localName(el))) {
                pages.add(el);
            }
        }
        return pages;
    }

    private static void collectOdpPageChildren(
            Element container,
            List<SlideElement> elements,
            List<String> plainTextLines,
            Map<String, OdpStyle> styles,
            Map<String, byte[]> entries,
            Map<String, byte[]> mediaFiles,
            double slideW,
            double slideH,
            boolean isMasterLayer
    ) {
        NodeList kids = container.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            if (!(kids.item(i) instanceof Element el)) continue;
            String local = localName(el);
            if ("notes".equals(local) || "forms".equals(local) || "page-thumbnail".equals(local) || "par".equals(local)) continue;
            if (isMasterLayer && "true".equalsIgnoreCase(attr(el, "presentation:placeholder"))) continue;

            if ("g".equals(local)) {
                collectOdpPageChildren(el, elements, plainTextLines, styles, entries, mediaFiles, slideW, slideH, isMasterLayer);
                continue;
            }

            if ("line".equals(local)) {
                double x1 = parseLengthPt(attr(el, "svg:x1"), 0);
                double y1 = parseLengthPt(attr(el, "svg:y1"), 0);
                double x2 = parseLengthPt(attr(el, "svg:x2"), 0);
                double y2 = parseLengthPt(attr(el, "svg:y2"), 0);
                OdpStyle lineStyle = resolveOdpStyle(attr(el, "draw:style-name"), styles);
                Color stroke = (lineStyle != null && !lineStyle.explicitNoStroke && lineStyle.strokeColor != null)
                        ? lineStyle.strokeColor : new Color(52, 101, 164);
                float strokeW = (lineStyle != null && lineStyle.strokeWidthPt > 0) ? lineStyle.strokeWidthPt : 0.75f;
                elements.add(new SlideLine(x1, y1, x2, y2, stroke, strokeW));
                continue;
            }

            double x = parseLengthPt(attr(el, "svg:x"), 36.0);
            double y = parseLengthPt(attr(el, "svg:y"), 36.0);
            double w = parseLengthPt(attr(el, "svg:width"), slideW - 72.0);
            double h = parseLengthPt(attr(el, "svg:height"), 60.0);

            String presClass = attr(el, "presentation:class");
            String styleName = firstNonBlank(attr(el, "draw:style-name"), attr(el, "presentation:style-name"));
            OdpStyle boxStyle = resolveOdpStyle(styleName, styles);
            OdpStyle boxTextStyle = resolveOdpStyle(attr(el, "draw:text-style-name"), styles);

            if ("frame".equals(local)) {
                Element objectEl = firstDirectChild(el, "object");
                Element imageEl = firstDirectChild(el, "image");
                Element tableEl = firstDirectChild(el, "table");
                Element textBoxEl = firstDirectChild(el, "text-box");

                if (objectEl != null) {
                    BufferedImage objBim = resolveOdpObjectChart(objectEl, entries, w, h, plainTextLines);
                    if (objBim != null) {
                        elements.add(new SlidePicture(x, y, Math.max(12, w), Math.max(12, h), objBim));
                        continue;
                    }
                }

                if (objectEl != null) {
                    BufferedImage objBim = resolveOdpObjectChart(objectEl, entries, w, h, plainTextLines);
                    if (objBim != null) {
                        elements.add(new SlidePicture(x, y, Math.max(12, w), Math.max(12, h), objBim));
                        continue;
                    }
                }

                if (tableEl != null) {
                    SlideTable table = parseOdpTable(tableEl, x, y, w, h, boxStyle, styles, plainTextLines);
                    if (table != null) elements.add(table);
                    continue;
                }

                if (imageEl != null) {
                    BufferedImage bim = resolveOdpImage(imageEl, mediaFiles);
                    if (bim != null) {
                        elements.add(new SlidePicture(x, y, Math.max(12, w), Math.max(12, h), bim));
                    }
                    if (textBoxEl == null) continue;
                }

                Element textSource = textBoxEl != null ? textBoxEl : el;
                if (isMasterLayer && isMasterPlaceholderField(textSource)) continue;

                List<SlideParagraph> paras = new ArrayList<>();
                boolean isTitle = "title".equalsIgnoreCase(presClass) || "subtitle".equalsIgnoreCase(presClass);
                float defaultFontPt = "title".equalsIgnoreCase(presClass) ? 32f : ("subtitle".equalsIgnoreCase(presClass) ? 18f : 15f);
                collectOdpTextParagraphs(textSource, paras, plainTextLines, styles, boxStyle, boxTextStyle, defaultFontPt, isTitle && "title".equalsIgnoreCase(presClass), 0, false);

                if (!paras.isEmpty()) {
                    elements.add(buildOdpTextBox(x, y, Math.max(40, w), Math.max(20, h), boxStyle, boxTextStyle, false, paras, isTitle ? "middle" : null));
                }
            } else if ("custom-shape".equals(local) || "rect".equals(local) || "ellipse".equals(local) || "circle".equals(local)) {
                boolean isEllipse = "ellipse".equals(local) || "circle".equals(local);
                List<SlideParagraph> paras = new ArrayList<>();
                collectOdpTextParagraphs(el, paras, plainTextLines, styles, boxStyle, boxTextStyle, 15f, false, 0, false);
                Color fill = (boxStyle != null && !boxStyle.explicitNoFill) ? boxStyle.fillColor : null;
                Color stroke = (boxStyle != null && !boxStyle.explicitNoStroke) ? boxStyle.strokeColor : null;
                if (fill != null || stroke != null || !paras.isEmpty()) {
                    boolean looksLikeTitleBox = h <= 90 && !paras.isEmpty();
                    elements.add(buildOdpTextBox(x, y, Math.max(12, w), Math.max(12, h), boxStyle, boxTextStyle, isEllipse, paras, looksLikeTitleBox ? "middle" : null));
                }
            }
        }
    }

    private static SlideTextBox buildOdpTextBox(
            double x, double y, double w, double h,
            OdpStyle boxStyle, OdpStyle boxTextStyle,
            boolean ellipse, List<SlideParagraph> paras, String fallbackVAlign
    ) {
        Color fill = (boxStyle != null && !boxStyle.explicitNoFill) ? boxStyle.fillColor : null;
        Color stroke = (boxStyle != null && !boxStyle.explicitNoStroke) ? boxStyle.strokeColor : null;
        float strokeW = stroke != null ? (boxStyle.strokeWidthPt > 0 ? boxStyle.strokeWidthPt : 0.75f) : 0f;
        String vAlign = firstNonBlank(boxStyle != null ? boxStyle.verticalAlign : null, fallbackVAlign, "top");
        double pl = boxStyle != null && boxStyle.padLeftPt != null ? boxStyle.padLeftPt : 2.0;
        double pr = boxStyle != null && boxStyle.padRightPt != null ? boxStyle.padRightPt : 2.0;
        double pt = boxStyle != null && boxStyle.padTopPt != null ? boxStyle.padTopPt : 1.0;
        double pb = boxStyle != null && boxStyle.padBottomPt != null ? boxStyle.padBottomPt : 1.0;
        float ls = boxTextStyle != null && boxTextStyle.lineSpacingRatio != null ? boxTextStyle.lineSpacingRatio : 1.08f;
        return new SlideTextBox(x, y, w, h, fill, stroke, strokeW, ellipse, paras, vAlign, pl, pt, pr, pb, ls);
    }

    private static boolean isMasterPlaceholderField(Element container) {
        String txt = container.getTextContent() != null ? container.getTextContent().trim() : "";
        if ("<number>".equals(txt) || "<date/time>".equals(txt)) return true;
        NodeList nodes = container.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            if (nodes.item(i) instanceof Element el) {
                String ln = localName(el);
                if ("header".equals(ln) || "footer".equals(ln) || "date-time".equals(ln) || "page-number".equals(ln)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static BufferedImage resolveOdpObjectChart(
            Element objectEl,
            Map<String, byte[]> entries,
            double widthPt,
            double heightPt,
            List<String> plainTextLines
    ) {
        String href = firstNonBlank(attr(objectEl, "xlink:href"), attr(objectEl, "href"));
        if (href == null || href.isBlank()) return null;
        String norm = href.replace('\\', '/').replaceFirst("^\\./", "").replaceFirst("/+$", "");
        String target = norm + "/content.xml";
        byte[] chartBytes = entries.get(target);
        if (chartBytes == null) {
            for (Map.Entry<String, byte[]> e : entries.entrySet()) {
                if (e.getKey().equalsIgnoreCase(target)) {
                    chartBytes = e.getValue();
                    break;
                }
            }
        }
        if (chartBytes == null || chartBytes.length == 0) return null;

        if (plainTextLines != null) {
            extractOdpChartTextSummary(chartBytes, plainTextLines);
        }

        byte[] png = OoxmlChartRasterizer.rasterizeOdfChartXmlToPng(chartBytes, widthPt, heightPt);
        if (png == null || png.length == 0) return null;
        try {
            return ImageIO.read(new ByteArrayInputStream(png));
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void extractOdpChartTextSummary(byte[] chartBytes, List<String> plainTextLines) {
        try {
            Document doc = parseSecureXml(chartBytes);
            NodeList all = doc.getElementsByTagName("*");
            for (int i = 0; i < all.getLength(); i++) {
                if (!(all.item(i) instanceof Element el)) continue;
                String local = localName(el);
                if ("title".equals(local)) {
                    String titleTxt = el.getTextContent() != null ? el.getTextContent().replaceAll("\\s+", " ").trim() : "";
                    if (!titleTxt.isEmpty()) {
                        plainTextLines.add(titleTxt);
                    }
                } else if ("table-row".equals(local)) {
                    List<String> vals = new ArrayList<>();
                    NodeList cells = el.getChildNodes();
                    for (int c = 0; c < cells.getLength(); c++) {
                        if (cells.item(c) instanceof Element cel && "table-cell".equals(localName(cel))) {
                            String t = cel.getTextContent() != null ? cel.getTextContent().replaceAll("\\s+", " ").trim() : "";
                            vals.add(t);
                        }
                    }
                    String joined = vals.stream().filter(s -> !s.isEmpty()).collect(java.util.stream.Collectors.joining(" | "));
                    if (!joined.isBlank()) {
                        plainTextLines.add(joined);
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private static void collectOdpTextParagraphs(
            Element container,
            List<SlideParagraph> out,
            List<String> plainTextLines,
            Map<String, OdpStyle> styles,
            OdpStyle boxStyle,
            OdpStyle boxTextStyle,
            float defaultSizePt,
            boolean defaultBold,
            int listDepth,
            boolean inList
    ) {
        NodeList kids = container.getChildNodes();
        boolean seenContent = false;
        for (int i = 0; i < kids.getLength(); i++) {
            if (!(kids.item(i) instanceof Element el)) continue;
            String local = localName(el);
            if ("list".equals(local)) {
                NodeList items = el.getChildNodes();
                for (int k = 0; k < items.getLength(); k++) {
                    if (items.item(k) instanceof Element li && ("list-item".equals(localName(li)) || "list-header".equals(localName(li)))) {
                        collectOdpTextParagraphs(li, out, plainTextLines, styles, boxStyle, boxTextStyle, defaultSizePt, defaultBold, listDepth + 1, true);
                    }
                }
            } else if ("p".equals(local) || "h".equals(local)) {
                OdpStyle pStyle = resolveOdpStyle(attr(el, "text:style-name"), styles);
                String align = firstNonBlank(
                        pStyle != null ? pStyle.textAlign : null,
                        boxTextStyle != null ? boxTextStyle.textAlign : null,
                        boxStyle != null ? boxStyle.textAlign : null,
                        "left"
                );

                float baseSz = (pStyle != null && pStyle.fontSizePt != null) ? pStyle.fontSizePt
                        : (boxTextStyle != null && boxTextStyle.fontSizePt != null ? boxTextStyle.fontSizePt
                        : (boxStyle != null && boxStyle.fontSizePt != null ? boxStyle.fontSizePt : defaultSizePt));
                boolean baseBold = (pStyle != null && pStyle.bold != null) ? pStyle.bold
                        : (boxTextStyle != null && boxTextStyle.bold != null ? boxTextStyle.bold
                        : (boxStyle != null && boxStyle.bold != null ? boxStyle.bold : (defaultBold || "h".equals(local))));
                boolean baseItalic = (pStyle != null && pStyle.italic != null) ? pStyle.italic
                        : (boxTextStyle != null && boxTextStyle.italic != null ? boxTextStyle.italic
                        : (boxStyle != null && boxStyle.italic != null && boxStyle.italic));
                boolean baseUnderline = (pStyle != null && pStyle.underline != null) ? pStyle.underline
                        : (boxTextStyle != null && boxTextStyle.underline != null ? boxTextStyle.underline
                        : (boxStyle != null && boxStyle.underline != null && boxStyle.underline));
                Color baseColor = (pStyle != null && pStyle.textColor != null) ? pStyle.textColor
                        : (boxTextStyle != null && boxTextStyle.textColor != null ? boxTextStyle.textColor
                        : (boxStyle != null && boxStyle.textColor != null ? boxStyle.textColor : new Color(15, 23, 42)));
                String baseFont = firstNonBlank(
                        pStyle != null ? pStyle.fontFamily : null,
                        boxTextStyle != null ? boxTextStyle.fontFamily : null,
                        boxStyle != null ? boxStyle.fontFamily : null
                );
                if (baseFont == null) baseFont = "SansSerif";

                List<SlideRun> runs = new ArrayList<>();
                collectOdpInlineRuns(el, runs, styles, baseFont, baseSz, baseBold, baseItalic, baseUnderline, baseColor);

                StringBuilder lineSb = new StringBuilder();
                for (SlideRun r : runs) lineSb.append(r.text());
                String lineText = lineSb.toString().replaceAll("\\s+", " ").trim();
                if (!lineText.isEmpty()) {
                    seenContent = true;
                    if (plainTextLines != null) {
                        plainTextLines.add(inList ? ("• " + lineText) : lineText);
                    }
                    out.add(new SlideParagraph(align, inList, "•", Math.max(0, listDepth - 1), runs));
                } else if (seenContent) {
                    // Preserve empty paragraph gap (e.g. blank <text:p/> separating paragraphs)
                    float spacerSz = !runs.isEmpty() ? runs.get(0).fontSizePt() : baseSz;
                    out.add(new SlideParagraph("left", false, "", 0, List.of(
                            new SlideRun("", baseFont, Math.max(6f, spacerSz * 0.7f), false, false, false, baseColor))));
                }
            }
        }
    }

    private static void collectOdpInlineRuns(
            Node node,
            List<SlideRun> runs,
            Map<String, OdpStyle> styles,
            String fontFamily,
            float sizePt,
            boolean bold,
            boolean italic,
            boolean underline,
            Color color
    ) {
        NodeList kids = node.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            Node child = kids.item(i);
            if (child.getNodeType() == Node.TEXT_NODE || child.getNodeType() == Node.CDATA_SECTION_NODE) {
                String txt = child.getTextContent();
                if (txt != null && !txt.isEmpty()) {
                    runs.add(new SlideRun(txt, fontFamily, sizePt, bold, italic, underline, color));
                }
            } else if (child instanceof Element el) {
                String local = localName(el);
                if ("s".equals(local)) {
                    int count = 1;
                    try {
                        String c = attr(el, "text:c");
                        if (c != null) count = Math.max(1, Math.min(16, Integer.parseInt(c)));
                    } catch (Exception ignored) {}
                    runs.add(new SlideRun(" ".repeat(count), fontFamily, sizePt, bold, italic, underline, color));
                } else if ("tab".equals(local)) {
                    runs.add(new SlideRun("  ", fontFamily, sizePt, bold, italic, underline, color));
                } else if ("line-break".equals(local)) {
                    runs.add(new SlideRun("\n", fontFamily, sizePt, bold, italic, underline, color));
                } else {
                    OdpStyle sp = "span".equals(local) ? resolveOdpStyle(attr(el, "text:style-name"), styles) : null;
                    String ff = sp != null && sp.fontFamily != null ? sp.fontFamily : fontFamily;
                    float sz = sp != null && sp.fontSizePt != null ? sp.fontSizePt : sizePt;
                    boolean b = sp != null && sp.bold != null ? sp.bold : bold;
                    boolean it = sp != null && sp.italic != null ? sp.italic : italic;
                    boolean ul = sp != null && sp.underline != null ? sp.underline : underline;
                    Color c = sp != null && sp.textColor != null ? sp.textColor : color;
                    boolean hadChildren = el.hasChildNodes();
                    collectOdpInlineRuns(el, runs, styles, ff, sz, b, it, ul, c);
                    if (!hadChildren && "span".equals(local)) {
                        runs.add(new SlideRun("", ff, sz, b, it, ul, c));
                    }
                }
            }
        }
    }

    private static SlideTable parseOdpTable(
            Element tableEl,
            double x,
            double y,
            double w,
            double h,
            OdpStyle frameStyle,
            Map<String, OdpStyle> styles,
            List<String> plainTextLines
    ) {
        List<Double> colWidths = new ArrayList<>();
        List<Double> rowHeights = new ArrayList<>();
        List<List<SlideTableCell>> rows = new ArrayList<>();

        Color frameFill = (frameStyle != null && !frameStyle.explicitNoFill) ? frameStyle.fillColor : null;
        Color frameBorder = (frameStyle != null && !frameStyle.explicitNoStroke && frameStyle.strokeColor != null)
                ? frameStyle.strokeColor : new Color(52, 101, 164);

        List<Element> tableNodes = new ArrayList<>();
        collectOdpTableDirectParts(tableEl, tableNodes);
        int rIdx = 0;
        for (Element el : tableNodes) {
            String local = localName(el);
            if ("table-column".equals(local)) {
                OdpStyle colStyle = resolveOdpStyle(attr(el, "table:style-name"), styles);
                double cw = (colStyle != null && colStyle.colWidthPt != null) ? colStyle.colWidthPt : 0.0;
                int rep = parseRepeatCount(attr(el, "table:number-columns-repeated"), 32);
                for (int r = 0; r < rep; r++) colWidths.add(cw);
                continue;
            }
            if (!"table-row".equals(local)) continue;

            OdpStyle rowStyle = resolveOdpStyle(attr(el, "table:style-name"), styles);
            OdpStyle rowDefaultCellStyle = resolveOdpStyle(attr(el, "table:default-cell-style-name"), styles);
            double rh = (rowStyle != null && rowStyle.rowHeightPt != null) ? rowStyle.rowHeightPt : 0.0;

            List<SlideTableCell> rowCells = new ArrayList<>();
            List<String> txtCols = new ArrayList<>();
            NodeList cellNodes = el.getChildNodes();
            for (int c = 0; c < cellNodes.getLength(); c++) {
                if (!(cellNodes.item(c) instanceof Element cellEl)) continue;
                String cl = localName(cellEl);
                if (!"table-cell".equals(cl) && !"covered-table-cell".equals(cl)) continue;

                OdpStyle cs = resolveOdpStyle(attr(cellEl, "table:style-name"), styles);
                if (cs == null) cs = rowDefaultCellStyle;

                // Resolve inner paragraph/span typography for cell
                List<SlideParagraph> cellParas = new ArrayList<>();
                collectOdpTextParagraphs(cellEl, cellParas, null, styles, cs, null, 13f, false, 0, false);
                StringBuilder textSb = new StringBuilder();
                boolean cellBold = false;
                float cellSizePt = 13f;
                Color cellTextColor = new Color(15, 23, 42);
                for (SlideParagraph cp : cellParas) {
                    for (SlideRun cr : cp.runs()) {
                        if (!cr.text().isEmpty()) {
                            if (textSb.length() > 0 && cr == cp.runs().get(0)) textSb.append(' ');
                            textSb.append(cr.text());
                            cellBold = cellBold || cr.bold();
                            cellSizePt = cr.fontSizePt();
                            if (cr.color() != null) cellTextColor = cr.color();
                        }
                    }
                }
                String cellText = textSb.toString().replaceAll("\\s+", " ").trim();
                if (cellText.isEmpty()) {
                    cellText = cellEl.getTextContent() != null ? cellEl.getTextContent().replaceAll("\\s+", " ").trim() : "";
                }

                Color fill;
                if (cs != null && !cs.explicitNoFill && cs.fillColor != null) {
                    fill = cs.fillColor;
                } else if (frameFill != null) {
                    fill = frameFill;
                } else {
                    fill = rIdx == 0 ? new Color(226, 232, 240) : Color.WHITE;
                }
                Color border = (cs != null && cs.cellBorderColor != null) ? cs.cellBorderColor
                        : (frameFill != null ? frameBorder : new Color(203, 213, 225));
                if (cs != null && cs.textColor != null) cellTextColor = cs.textColor;

                int rep = parseRepeatCount(attr(cellEl, "table:number-columns-repeated"), 32);
                for (int r = 0; r < rep; r++) {
                    rowCells.add(new SlideTableCell(cellText, fill, border, cellTextColor, cellBold, cellSizePt));
                    txtCols.add(cellText);
                }
            }
            if (!rowCells.isEmpty()) {
                rows.add(rowCells);
                rowHeights.add(rh);
                boolean rowHasText = txtCols.stream().anyMatch(s -> s != null && !s.isBlank());
                if (rowHasText && plainTextLines != null) {
                    String joined = String.join(" | ", txtCols).trim();
                    plainTextLines.add(joined);
                }
                rIdx++;
            }
        }
        double[] cwArr = colWidths.stream().anyMatch(v -> v > 0) ? colWidths.stream().mapToDouble(Double::doubleValue).toArray() : null;
        double[] rhArr = rowHeights.stream().anyMatch(v -> v > 0) ? rowHeights.stream().mapToDouble(Double::doubleValue).toArray() : null;
        return rows.isEmpty() ? null : new SlideTable(x, y, Math.max(80, w), Math.max(30, h), rows, cwArr, rhArr);
    }

    private static void collectOdpTableDirectParts(Element container, List<Element> out) {
        NodeList children = container.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            if (!(children.item(i) instanceof Element el)) continue;
            String local = localName(el);
            if ("table-header-rows".equals(local) || "table-rows".equals(local)
                    || "table-header-columns".equals(local) || "table-columns".equals(local)) {
                collectOdpTableDirectParts(el, out);
            } else {
                out.add(el);
            }
        }
    }

    private static int parseRepeatCount(String raw, int maxRep) {
        if (raw == null || raw.isBlank()) return 1;
        try {
            return Math.max(1, Math.min(maxRep, Integer.parseInt(raw.trim())));
        } catch (Exception ignored) {
            return 1;
        }
    }

    private static BufferedImage resolveOdpImage(Element imageEl, Map<String, byte[]> mediaFiles) {
        String href = firstNonBlank(attr(imageEl, "xlink:href"), attr(imageEl, "href"));
        if (href == null || href.isBlank()) return null;
        String norm = href.replace('\\', '/').replaceFirst("^\\./", "");
        try {
            norm = URLDecoder.decode(norm, StandardCharsets.UTF_8);
        } catch (Exception ignored) {}
        byte[] bytes = mediaFiles.get(norm);
        if (bytes == null) bytes = mediaFiles.get(norm.toLowerCase(Locale.ROOT));
        if (bytes == null && norm.contains("/")) {
            String base = norm.substring(norm.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
            bytes = mediaFiles.get(base);
        }
        if (bytes == null || bytes.length == 0) return null;
        return decodeRasterOrEmfImage(bytes, norm);
    }

    // ── Legacy Binary OLE2 PPT Parser ([MS-PPT]) ─────────────────────────────

    public static SlideDeck parsePpt(Path source) throws Exception {
        byte[] prefix = readPrefix(source, 8);
        if (prefix.length >= 4 && prefix[0] == 0x50 && prefix[1] == 0x4B) {
            return parseXmlSlideShowFallback(source);
        }

        try (InputStream is = Files.newInputStream(source);
             POIFSFileSystem fs = new POIFSFileSystem(is)) {
            var root = fs.getRoot();
            if (root.hasEntry("EncryptedSummary") || root.hasEntry("Encryption")) {
                throw new ConversionException("PASSWORD_REQUIRED: This PowerPoint presentation is password protected.");
            }
            if (!root.hasEntry("PowerPoint Document")) {
                throw new ConversionException("CORRUPTED_FILE: Invalid PowerPoint (.ppt) binary stream.");
            }

            byte[] pptDoc;
            try (InputStream docIs = fs.createDocumentInputStream("PowerPoint Document")) {
                pptDoc = docIs.readAllBytes();
            }
            if (pptDoc.length < 32) {
                throw new ConversionException("CORRUPTED_FILE: PowerPoint stream is truncated.");
            }

            byte[] currentUser = new byte[0];
            if (root.hasEntry("Current User")) {
                try (InputStream cuIs = fs.createDocumentInputStream("Current User")) {
                    currentUser = cuIs.readAllBytes();
                } catch (Exception ignored) {}
            }

            byte[] pictures = new byte[0];
            if (root.hasEntry("Pictures")) {
                try (InputStream picIs = fs.createDocumentInputStream("Pictures")) {
                    pictures = picIs.readAllBytes();
                } catch (Exception ignored) {}
            }

            Map<Integer, Integer> persistOffsets = new HashMap<>();
            int docPersistId = resolvePptPersistDirectory(pptDoc, currentUser, persistOffsets);

            int docOffset = persistOffsets.getOrDefault(docPersistId, -1);
            if (docOffset < 0) {
                docOffset = findFirstRecordOffset(pptDoc, 1000);
            }

            double slideW = 720.0;
            double slideH = 540.0;
            Map<Integer, Integer> bStoreOffsets = new HashMap<>(); // 1-based pib -> foDelay in Pictures
            List<Integer> slidePersistIds = new ArrayList<>();
            Map<Integer, List<SlideListTextEntry>> listFallbackTexts = new LinkedHashMap<>();
            Map<Integer, MasterTheme> masterThemes = new HashMap<>();
            List<String> fontNames = new ArrayList<>();

            if (docOffset >= 0 && docOffset + 8 <= pptDoc.length) {
                Rec docRec = readRecHeader(pptDoc, docOffset);
                if (docRec != null && docRec.type == 1000) {
                    int docEnd = Math.min(pptDoc.length, docOffset + 8 + docRec.len);
                    List<Rec> docChildren = readChildren(pptDoc, docOffset + 8, docEnd);
                    for (Rec child : docChildren) {
                        if (child.type == 1001 && child.len >= 8) {
                            int cx = LittleEndian.getInt(pptDoc, child.dataStart);
                            int cy = LittleEndian.getInt(pptDoc, child.dataStart + 4);
                            double wPt = cx / 8.0;
                            double hPt = cy / 8.0;
                            if (wPt >= 120 && wPt <= 2500 && hPt >= 90 && hPt <= 2500) {
                                slideW = wPt;
                                slideH = hPt;
                            }
                        } else if (child.type == 1010) { // Environment -> FontCollection (2005)
                            parsePptEnvironmentFonts(pptDoc, child.dataStart, child.dataEnd, fontNames);
                        } else if (child.type == 1035) { // PPDrawingGroup
                            parsePptDrawingGroupBStore(pptDoc, child.dataStart, child.dataEnd, bStoreOffsets);
                        } else if (child.type == 4080 && child.inst == 0) {
                            parseSlideListWithText(pptDoc, child.dataStart, child.dataEnd, slidePersistIds, listFallbackTexts);
                        }
                    }
                    // Parse masters AFTER bStoreOffsets and fontNames are collected
                    for (Rec child : docChildren) {
                        if (child.type == 4080 && child.inst == 1) {
                            parseMasterPersistList(pptDoc, child.dataStart, child.dataEnd, persistOffsets, masterThemes, pictures, bStoreOffsets, fontNames);
                        }
                    }
                }
            }

            // Fallback master parsing if masters exist in persistOffsets or sequential stream
            if (masterThemes.isEmpty()) {
                for (int off : findAllRecordOffsets(pptDoc, 1016)) {
                    MasterTheme mt = parseMasterContainer(pptDoc, off, pictures, bStoreOffsets, fontNames);
                    if (mt != null) masterThemes.put(0, mt);
                }
            }

            List<SlidePage> slides = new ArrayList<>();
            if (!slidePersistIds.isEmpty()) {
                int idx = 1;
                for (int pid : slidePersistIds) {
                    Integer sOff = persistOffsets.get(pid);
                    if (sOff != null && sOff >= 0 && sOff + 8 <= pptDoc.length) {
                        SlidePage sp = parsePptSlideContainer(
                                idx, pptDoc, sOff, slideW, slideH, pictures, bStoreOffsets,
                                masterThemes, listFallbackTexts.get(pid)
                        );
                        if (sp != null) {
                            slides.add(sp);
                            idx++;
                        }
                    }
                }
            }

            if (slides.isEmpty()) {
                int idx = 1;
                for (int sOff : findAllRecordOffsets(pptDoc, 1006)) {
                    SlidePage sp = parsePptSlideContainer(idx, pptDoc, sOff, slideW, slideH, pictures, bStoreOffsets, masterThemes, null);
                    if (sp != null) {
                        slides.add(sp);
                        idx++;
                    }
                }
            }

            if (slides.isEmpty() && !listFallbackTexts.isEmpty()) {
                int idx = 1;
                for (List<SlideListTextEntry> entries : listFallbackTexts.values()) {
                    SlidePage sp = buildFallbackTextSlide(idx++, slideW, slideH, Color.WHITE, entries);
                    if (sp != null) slides.add(sp);
                }
            }

            if (slides.isEmpty()) {
                throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't extract any readable slides from this .ppt file.");
            }

            return new SlideDeck(slideW, slideH, slides);
        }
    }

    private record Rec(int ver, int inst, int type, int len, int offset, int dataStart, int dataEnd) {
        boolean isContainer() { return ver == 0xF; }
    }

    private record MasterTheme(
            Color bgColor,
            List<Color> schemeColors,
            List<SlideElement> masterElements,
            Map<Integer, Float> masterFontSizes,
            List<String> fontNames
    ) {}

    private static void parsePptEnvironmentFonts(byte[] pptDoc, int start, int end, List<String> fontNames) {
        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 2005) { // FontCollectionContainer
                for (Rec f : readChildren(pptDoc, r.dataStart, r.dataEnd)) {
                    if (f.type == 4023 && f.len >= 64) { // FontEntityAtom (64-byte UTF-16LE name)
                        String raw = new String(pptDoc, f.dataStart, Math.min(64, f.len), StandardCharsets.UTF_16LE);
                        int nul = raw.indexOf('\0');
                        String clean = (nul >= 0 ? raw.substring(0, nul) : raw).trim();
                        fontNames.add(clean.isEmpty() ? "SansSerif" : clean);
                    }
                }
            }
        }
    }

    private static Rec readRecHeader(byte[] data, int off) {
        if (off < 0 || off + 8 > data.length) return null;
        int vi = LittleEndian.getUShort(data, off);
        int ver = vi & 0x0F;
        int inst = (vi >>> 4) & 0x0FFF;
        int type = LittleEndian.getUShort(data, off + 2);
        int len = LittleEndian.getInt(data, off + 4);
        if (len < 0 || off + 8L + len > data.length) return null;
        return new Rec(ver, inst, type, len, off, off + 8, off + 8 + len);
    }

    private static List<Rec> readChildren(byte[] data, int start, int end) {
        List<Rec> out = new ArrayList<>();
        int pos = Math.max(0, start);
        int lim = Math.min(data.length, end);
        while (pos + 8 <= lim) {
            Rec r = readRecHeader(data, pos);
            if (r == null || r.dataEnd > lim) break;
            out.add(r);
            pos = r.dataEnd;
        }
        return out;
    }

    private static int findFirstRecordOffset(byte[] data, int recType) {
        int pos = 0;
        while (pos + 8 <= data.length) {
            Rec r = readRecHeader(data, pos);
            if (r == null) break;
            if (r.type == recType) return pos;
            pos = r.dataEnd;
        }
        return -1;
    }

    private static List<Integer> findAllRecordOffsets(byte[] data, int recType) {
        List<Integer> offs = new ArrayList<>();
        int pos = 0;
        while (pos + 8 <= data.length) {
            Rec r = readRecHeader(data, pos);
            if (r == null) break;
            if (r.type == recType) offs.add(pos);
            pos = r.dataEnd;
        }
        return offs;
    }

    private static int resolvePptPersistDirectory(byte[] pptDoc, byte[] currentUser, Map<Integer, Integer> persistOffsets) {
        if (currentUser == null || currentUser.length < 24) return 1;
        Rec cuRec = readRecHeader(currentUser, 0);
        if (cuRec == null || cuRec.type != 4086 || cuRec.len < 24) return 1;
        // CurrentUserAtom: +0 size, +4 headerToken, +8 offsetToCurrentEdit
        int offsetToCurrentEdit = LittleEndian.getInt(currentUser, cuRec.dataStart + 8);
        if (offsetToCurrentEdit < 0 || offsetToCurrentEdit + 8 > pptDoc.length) return 1;

        List<Integer> userEditOffsets = new ArrayList<>();
        Set<Integer> visited = new HashSet<>();
        int cur = offsetToCurrentEdit;
        int docPersistId = 1;
        boolean first = true;
        while (cur >= 0 && cur + 8 <= pptDoc.length && visited.add(cur)) {
            Rec ue = readRecHeader(pptDoc, cur);
            if (ue == null || ue.type != 4085 || ue.len < 24) break;
            if (first) {
                docPersistId = LittleEndian.getInt(pptDoc, ue.dataStart + 16);
                first = false;
            }
            userEditOffsets.add(cur);
            int lastEdit = LittleEndian.getInt(pptDoc, ue.dataStart + 8);
            if (lastEdit == 0 || lastEdit == cur) break;
            cur = lastEdit;
        }

        // Apply oldest-to-newest so latest incremental edits overwrite earlier offsets cleanly
        Collections.reverse(userEditOffsets);
        for (int ueOff : userEditOffsets) {
            Rec ue = readRecHeader(pptDoc, ueOff);
            if (ue == null || ue.len < 20) continue;
            int pdOff = LittleEndian.getInt(pptDoc, ue.dataStart + 12);
            if (pdOff < 0 || pdOff + 8 > pptDoc.length) continue;
            Rec pdRec = readRecHeader(pptDoc, pdOff);
            if (pdRec == null || pdRec.type != 6002) continue;
            int p = pdRec.dataStart;
            while (p + 4 <= pdRec.dataEnd) {
                long hdr = LittleEndian.getUInt(pptDoc, p);
                p += 4;
                int startId = (int) (hdr & 0x000FFFFFL);
                int cPersist = (int) ((hdr >>> 20) & 0x0FFFL);
                for (int i = 0; i < cPersist && p + 4 <= pdRec.dataEnd; i++) {
                    int streamOffset = LittleEndian.getInt(pptDoc, p);
                    p += 4;
                    if (streamOffset >= 0 && streamOffset < pptDoc.length) {
                        persistOffsets.put(startId + i, streamOffset);
                    }
                }
            }
        }
        return docPersistId;
    }

    private static void parsePptDrawingGroupBStore(byte[] pptDoc, int start, int end, Map<Integer, Integer> bStoreOffsets) {
        int pibIndex = 1;
        int pos = start;
        while (pos + 8 <= end) {
            Rec r = readRecHeader(pptDoc, pos);
            if (r == null) break;
            if (r.type == 0xF007 && r.len >= 36) { // EscherFBSE
                int foDelay = LittleEndian.getInt(pptDoc, r.dataStart + 28);
                bStoreOffsets.put(pibIndex++, foDelay);
            }
            pos = r.isContainer() ? r.dataStart : r.dataEnd;
        }
    }

    private record SlideListTextEntry(int textType, String rawText, Rec styleAtom) {}

    private static void parseSlideListWithText(
            byte[] pptDoc,
            int start,
            int end,
            List<Integer> slidePersistIds,
            Map<Integer, List<SlideListTextEntry>> fallbackTexts
    ) {
        Integer currentPid = null;
        int currentTextType = 4;
        String pendingText = null;
        Rec pendingStyle = null;

        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 1011 && r.len >= 4) { // SlidePersistAtom
                if (currentPid != null && pendingText != null && !pendingText.isBlank()) {
                    fallbackTexts.computeIfAbsent(currentPid, ignored -> new ArrayList<>())
                            .add(new SlideListTextEntry(currentTextType, pendingText, pendingStyle));
                }
                int psrRef = LittleEndian.getInt(pptDoc, r.dataStart);
                slidePersistIds.add(psrRef);
                currentPid = psrRef;
                currentTextType = 4;
                pendingText = null;
                pendingStyle = null;
            } else if (currentPid != null && r.type == 3999 && r.len >= 4) {
                if (pendingText != null && !pendingText.isBlank()) {
                    fallbackTexts.computeIfAbsent(currentPid, ignored -> new ArrayList<>())
                            .add(new SlideListTextEntry(currentTextType, pendingText, pendingStyle));
                }
                currentTextType = LittleEndian.getInt(pptDoc, r.dataStart);
                pendingText = null;
                pendingStyle = null;
            } else if (currentPid != null && (r.type == 4000 || r.type == 4008)) {
                pendingText = decodePptTextAtom(pptDoc, r);
            } else if (currentPid != null && r.type == 4001) {
                pendingStyle = r;
            }
        }
        if (currentPid != null && pendingText != null && !pendingText.isBlank()) {
            fallbackTexts.computeIfAbsent(currentPid, ignored -> new ArrayList<>())
                    .add(new SlideListTextEntry(currentTextType, pendingText, pendingStyle));
        }
    }

    private static void parseMasterPersistList(
            byte[] pptDoc,
            int start,
            int end,
            Map<Integer, Integer> persistOffsets,
            Map<Integer, MasterTheme> themes,
            byte[] pictures,
            Map<Integer, Integer> bStoreOffsets,
            List<String> fontNames
    ) {
        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 1011 && r.len >= 16) {
                int psrRef = LittleEndian.getInt(pptDoc, r.dataStart);
                int slideId = LittleEndian.getInt(pptDoc, r.dataStart + 12);
                Integer off = persistOffsets.get(psrRef);
                if (off != null && off >= 0 && off + 8 <= pptDoc.length) {
                    MasterTheme mt = parseMasterContainer(pptDoc, off, pictures, bStoreOffsets, fontNames);
                    if (mt != null) {
                        themes.put(slideId, mt);
                        themes.putIfAbsent(0, mt);
                    }
                }
            }
        }
    }

    private static MasterTheme parseMasterContainer(
            byte[] pptDoc,
            int off,
            byte[] pictures,
            Map<Integer, Integer> bStoreOffsets,
            List<String> fontNames
    ) {
        Rec m = readRecHeader(pptDoc, off);
        if (m == null || (m.type != 1016 && m.type != 1006)) return null;
        List<Color> scheme = DEFAULT_PPT_SCHEME;
        Color bg = Color.WHITE;
        List<SlideElement> masterElements = new ArrayList<>();
        Map<Integer, Float> masterFontSizes = new HashMap<>();

        List<Rec> mChildren = readChildren(pptDoc, m.dataStart, m.dataEnd);
        for (Rec child : mChildren) {
            if (child.type == 2032 && child.len >= 32) {
                scheme = parseColorSchemeAtom(pptDoc, child.dataStart);
            } else if (child.type == 4003 && child.len >= 6) { // TxMasterStyleAtom
                float sz = parseMasterStyleFirstLevelFontSize(pptDoc, child);
                if (sz > 0) masterFontSizes.put(child.inst, sz);
            }
        }
        MasterTheme baseTheme = new MasterTheme(bg, scheme, List.of(), masterFontSizes, fontNames);
        for (Rec child : mChildren) {
            if (child.type == 1036) {
                Color[] bgOut = new Color[]{bg};
                collectPptDrawingShapes(pptDoc, child.dataStart, child.dataEnd, pictures, bStoreOffsets, baseTheme, scheme, bgOut, masterElements, null, null, true);
                bg = bgOut[0];
            }
        }
        return new MasterTheme(bg, scheme, masterElements, masterFontSizes, fontNames);
    }

    private static float parseMasterStyleFirstLevelFontSize(byte[] data, Rec r) {
        try {
            int pos = r.dataStart + 2; // skip cLevels (uint16)
            int end = r.dataEnd;
            if (pos + 4 > end) return -1f;
            int pMask = LittleEndian.getInt(data, pos);
            pos += 4;
            if ((pMask & 0x000F) != 0) pos += 2;
            if ((pMask & 0x0080) != 0) pos += 2;
            if ((pMask & 0x0010) != 0) pos += 2;
            if ((pMask & 0x0040) != 0) pos += 2;
            if ((pMask & 0x0020) != 0) pos += 4;
            if ((pMask & 0x0800) != 0) pos += 2;
            if ((pMask & 0x1000) != 0) pos += 2;
            if ((pMask & 0x2000) != 0) pos += 2;
            if ((pMask & 0x4000) != 0) pos += 2;
            if ((pMask & 0x0100) != 0) pos += 2;
            if ((pMask & 0x0400) != 0) pos += 2;
            if ((pMask & 0x8000) != 0) pos += 2;
            if ((pMask & 0x00100000) != 0 && pos + 2 <= end) {
                int tabCount = LittleEndian.getUShort(data, pos);
                pos += 2 + Math.max(0, Math.min(32, tabCount)) * 4;
            }
            if ((pMask & 0x00010000) != 0) pos += 2;
            if ((pMask & 0x000E0000) != 0) pos += 2;
            if ((pMask & 0x00200000) != 0) pos += 2;
            if (pos + 4 > end) return -1f;
            int cMask = LittleEndian.getInt(data, pos);
            pos += 4;
            if ((cMask & 0xFFFF) != 0) pos += 2;
            if ((cMask & 0x00010000) != 0) pos += 2;
            if ((cMask & 0x00200000) != 0) pos += 2;
            if ((cMask & 0x00400000) != 0) pos += 2;
            if ((cMask & 0x00800000) != 0) pos += 2;
            if ((cMask & 0x00020000) != 0 && pos + 2 <= end) {
                int sz = LittleEndian.getUShort(data, pos);
                if (sz >= 6 && sz <= 144) return sz;
            }
        } catch (Exception ignored) {}
        return -1f;
    }

    private static SlidePage parsePptSlideContainer(
            int index,
            byte[] pptDoc,
            int offset,
            double slideW,
            double slideH,
            byte[] pictures,
            Map<Integer, Integer> bStoreOffsets,
            Map<Integer, MasterTheme> masterThemes,
            List<SlideListTextEntry> fallbackEntries
    ) {
        Rec slideRec = readRecHeader(pptDoc, offset);
        if (slideRec == null || slideRec.type != 1006) return null;

        int masterId = 0;
        boolean followMasterObjects = true;
        boolean followMasterBg = true;
        List<Color> scheme = DEFAULT_PPT_SCHEME;
        List<SlideElement> elements = new ArrayList<>();
        List<String> plainTextLines = new ArrayList<>();
        Color[] bgColor = new Color[]{Color.WHITE};
        boolean foundOwnScheme = false;

        List<Rec> children = readChildren(pptDoc, slideRec.dataStart, slideRec.dataEnd);
        for (Rec ch : children) {
            if (ch.type == 1007 && ch.len >= 24) { // SlideAtom: +12 masterIdRef, +16 notesIdRef, +20 flags
                masterId = LittleEndian.getInt(pptDoc, ch.dataStart + 12);
                int flags = LittleEndian.getUShort(pptDoc, ch.dataStart + 20);
                followMasterObjects = (flags & 0x0001) != 0;
                followMasterBg = (flags & 0x0004) != 0;
            } else if (ch.type == 2032 && ch.len >= 32) {
                scheme = parseColorSchemeAtom(pptDoc, ch.dataStart);
                foundOwnScheme = true;
            }
        }

        MasterTheme master = masterThemes.getOrDefault(masterId, masterThemes.get(0));
        if (!foundOwnScheme && master != null) {
            scheme = master.schemeColors();
        }
        if (followMasterBg && master != null && master.bgColor() != null) {
            bgColor[0] = master.bgColor();
        }
        if (followMasterObjects && master != null && master.masterElements() != null) {
            elements.addAll(master.masterElements());
        }

        for (Rec ch : children) {
            if (ch.type == 1036) { // PPDrawing
                collectPptDrawingShapes(pptDoc, ch.dataStart, ch.dataEnd, pictures, bStoreOffsets, master, scheme, bgColor, elements, plainTextLines, fallbackEntries, false);
            }
        }

        if (plainTextLines.isEmpty() && fallbackEntries != null && !fallbackEntries.isEmpty()) {
            SlidePage fb = buildFallbackTextSlide(index, slideW, slideH, bgColor[0], fallbackEntries);
            if (fb != null) {
                elements.addAll(fb.elements());
                plainTextLines.addAll(fb.plainTextLines());
            }
        }

        return new SlidePage(index, bgColor[0], null, elements, plainTextLines);
    }

    private static SlidePage buildFallbackTextSlide(
            int index,
            double slideW,
            double slideH,
            Color bg,
            List<SlideListTextEntry> entries
    ) {
        List<SlideParagraph> paras = new ArrayList<>();
        List<String> lines = new ArrayList<>();
        for (SlideListTextEntry entry : entries) {
            if (entry.rawText() == null || entry.rawText().isBlank()) continue;
            float sz = (entry.textType() == 0 || entry.textType() == 6) ? 26f : 16f;
            boolean bold = (entry.textType() == 0 || entry.textType() == 6);
            String align = (entry.textType() == 0 || entry.textType() == 6) ? "center" : "left";
            boolean bullet = entry.textType() == 1 || entry.textType() == 5;
            String normalized = entry.rawText().replace("\r\n", "\n").replace('\r', '\n').replace('\u000B', '\n');
            for (String ln : normalized.split("\\n")) {
                String t = ln.trim();
                if (!t.isEmpty()) {
                    lines.add(bullet ? ("• " + t) : t);
                    paras.add(new SlideParagraph(align, bullet, "•", 0,
                            List.of(new SlideRun(t, "SansSerif", sz, bold, false, false, new Color(15, 23, 42)))));
                }
            }
        }
        if (paras.isEmpty()) return null;
        return new SlidePage(index, bg, null,
                List.of(new SlideTextBox(48, 48, Math.max(120, slideW - 96), Math.max(80, slideH - 96), null, null, 0f, false, paras)),
                lines);
    }

    private static List<Color> parseColorSchemeAtom(byte[] data, int start) {
        List<Color> colors = new ArrayList<>(8);
        for (int i = 0; i < 8; i++) {
            int p = start + i * 4;
            int r = data[p] & 0xFF;
            int g = data[p + 1] & 0xFF;
            int b = data[p + 2] & 0xFF;
            colors.add(new Color(r, g, b));
        }
        return colors;
    }

    private static void collectPptDrawingShapes(
            byte[] pptDoc,
            int start,
            int end,
            byte[] pictures,
            Map<Integer, Integer> bStoreOffsets,
            MasterTheme master,
            List<Color> scheme,
            Color[] bgColor,
            List<SlideElement> elements,
            List<String> plainTextLines,
            List<SlideListTextEntry> fallbackEntries,
            boolean isMasterLayer
    ) {
        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 0xF002) { // EscherDgContainer
                collectPptDrawingShapes(pptDoc, r.dataStart, r.dataEnd, pictures, bStoreOffsets, master, scheme, bgColor, elements, plainTextLines, fallbackEntries, isMasterLayer);
            } else if (r.type == 0xF003) { // EscherSpgrContainer
                walkPptShapeGroup(pptDoc, r.dataStart, r.dataEnd, null, null, pictures, bStoreOffsets, master, scheme, bgColor, elements, plainTextLines, fallbackEntries, isMasterLayer);
            } else if (r.type == 0xF004) { // EscherSpContainer directly inside DgContainer (e.g., background)
                parseSinglePptShape(pptDoc, r.dataStart, r.dataEnd, null, null, pictures, bStoreOffsets, master, scheme, bgColor, elements, plainTextLines, fallbackEntries, isMasterLayer);
            }
        }
    }

    private static void walkPptShapeGroup(
            byte[] pptDoc,
            int start,
            int end,
            Rectangle2D.Double parentSrcRect,
            Rectangle2D.Double parentDstRect,
            byte[] pictures,
            Map<Integer, Integer> bStoreOffsets,
            MasterTheme master,
            List<Color> scheme,
            Color[] bgColor,
            List<SlideElement> elements,
            List<String> plainTextLines,
            List<SlideListTextEntry> fallbackEntries,
            boolean isMasterLayer
    ) {
        List<Rec> kids = readChildren(pptDoc, start, end);
        Rectangle2D.Double groupSrcRect = null;
        Rectangle2D.Double groupDstRect = null;

        for (int i = 0; i < kids.size(); i++) {
            Rec kid = kids.get(i);
            if (kid.type == 0xF004) { // EscherSpContainer
                if (i == 0 && hasSpgrAtom(pptDoc, kid.dataStart, kid.dataEnd)) {
                    groupSrcRect = readSpgrAtomRect(pptDoc, kid.dataStart, kid.dataEnd);
                    Rectangle2D.Double anchor = readAnchorRect(pptDoc, kid.dataStart, kid.dataEnd);
                    if (anchor != null && parentSrcRect != null && parentDstRect != null) {
                        anchor = mapRect(anchor, parentSrcRect, parentDstRect);
                    }
                    groupDstRect = anchor;
                } else {
                    Rectangle2D.Double effSrc = groupSrcRect != null ? groupSrcRect : parentSrcRect;
                    Rectangle2D.Double effDst = groupDstRect != null ? groupDstRect : parentDstRect;
                    parseSinglePptShape(pptDoc, kid.dataStart, kid.dataEnd, effSrc, effDst, pictures, bStoreOffsets, master, scheme, bgColor, elements, plainTextLines, fallbackEntries, isMasterLayer);
                }
            } else if (kid.type == 0xF003) { // Nested group
                walkPptShapeGroup(
                        pptDoc,
                        kid.dataStart,
                        kid.dataEnd,
                        groupSrcRect != null ? groupSrcRect : parentSrcRect,
                        groupDstRect != null ? groupDstRect : parentDstRect,
                        pictures,
                        bStoreOffsets,
                        master,
                        scheme,
                        bgColor,
                        elements,
                        plainTextLines,
                        fallbackEntries,
                        isMasterLayer
                );
            }
        }
    }

    private static void parseSinglePptShape(
            byte[] pptDoc,
            int start,
            int end,
            Rectangle2D.Double parentSrc,
            Rectangle2D.Double parentDst,
            byte[] pictures,
            Map<Integer, Integer> bStoreOffsets,
            MasterTheme master,
            List<Color> scheme,
            Color[] bgColor,
            List<SlideElement> elements,
            List<String> plainTextLines,
            List<SlideListTextEntry> fallbackEntries,
            boolean isMasterLayer
    ) {
        int shapeFlags = 0;
        int shapeType = 0;
        Rectangle2D.Double anchor = null;
        boolean anchorWasChild = false;
        Map<Integer, Integer> props = new HashMap<>();
        Rec textBoxRec = null;
        Rec clientDataRec = null;

        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 0xF00A && r.len >= 8) { // SpAtom
                shapeType = r.inst;
                shapeFlags = LittleEndian.getInt(pptDoc, r.dataStart + 4);
            } else if (r.type == 0xF010 || r.type == 0xF00F) { // ClientAnchor or ChildAnchor
                Rectangle2D.Double parsed = decodeAnchor(pptDoc, r);
                if (parsed != null) {
                    anchor = parsed;
                    anchorWasChild = (r.type == 0xF00F);
                }
            } else if (r.type == 0xF00B || r.type == 0xF122) { // OptAtom / TertiaryOptAtom
                parseEscherOpt(pptDoc, r, props);
            } else if (r.type == 0xF00D) { // ClientTextbox
                textBoxRec = r;
            } else if (r.type == 0xF011) { // ClientData
                clientDataRec = r;
            }
        }

        // MS-ODRAW OfficeArtFSP: bit 3 (0x0008) is fDeleted (bit 5 = 0x0020 is fHaveMaster)
        if ((shapeFlags & 0x0008) != 0) return;

        // Skip master placeholder frames so boilerplate prompts do not stamp onto content slides
        if (isMasterLayer && clientDataRec != null && hasPptPlaceholderAtom(pptDoc, clientDataRec)) {
            return;
        }

        // Resolve fill & stroke from EscherOptAtom
        boolean explicitNoFill = false;
        boolean explicitHasFill = false;
        if (props.containsKey(0x01BF)) {
            int v = props.get(0x01BF);
            if ((v & 0x00100000) != 0) {
                if ((v & 0x00000010) == 0) explicitNoFill = true;
                else explicitHasFill = true;
            }
        }
        Color fillColor = (!explicitNoFill && props.containsKey(0x0181))
                ? resolveEscherColor(props.get(0x0181), scheme)
                : (explicitHasFill && !explicitNoFill ? Color.WHITE : null);

        boolean fBackground = (shapeFlags & 0x0400) != 0;
        if (fBackground) {
            if (bgColor != null && fillColor != null) {
                bgColor[0] = fillColor;
            }
            Integer bgPib = props.get(0x0104);
            if (bgPib != null && bgPib > 0 && pictures != null && pictures.length > 0 && elements != null) {
                BufferedImage pic = resolvePptPicture(pictures, bStoreOffsets, bgPib);
                if (pic != null) {
                    elements.add(new SlidePicture(0, 0, pic.getWidth(), pic.getHeight(), pic));
                }
            }
            return;
        }

        if (elements == null) return;

        if (anchor != null && parentSrc != null && parentDst != null) {
            anchor = mapRect(anchor, parentSrc, parentDst);
        } else if (anchor != null && anchorWasChild && parentSrc == null) {
            // Top-level ChildAnchor in 576 DPI master units -> convert to 72 DPI points
            anchor = new Rectangle2D.Double(anchor.getX() / 8.0, anchor.getY() / 8.0, anchor.getWidth() / 8.0, anchor.getHeight() / 8.0);
        }
        if (anchor == null) {
            anchor = new Rectangle2D.Double(48, 48, 624, 360);
        }
        double x = anchor.getX();
        double y = anchor.getY();
        double rawW = anchor.getWidth();
        double rawH = anchor.getHeight();

        boolean explicitNoLine = false;
        boolean explicitHasLine = false;
        if (props.containsKey(0x01FF)) {
            int v = props.get(0x01FF);
            if ((v & 0x00080000) != 0) {
                if ((v & 0x00000008) == 0) explicitNoLine = true;
                else explicitHasLine = true;
            }
        }
        Color strokeColor = (!explicitNoLine && (explicitHasLine || shapeType == 20) && props.containsKey(0x01C0))
                ? resolveEscherColor(props.get(0x01C0), scheme)
                : ((!explicitNoLine && explicitHasLine) ? new Color(15, 23, 42) : null);
        float lineWidthPt = 1.0f;
        if (props.containsKey(0x01CB)) {
            int emu = props.get(0x01CB);
            if (emu > 0) {
                float pt = emu / 12700f;
                lineWidthPt = Math.max(0.6f, Math.min(8.0f, pt));
            }
        }

        // Straight lines / table border gridlines (msosptLine = 20 or 32-39 connectors with zero extent)
        if (shapeType == 20) {
            if (strokeColor != null && !explicitNoLine) {
                boolean flipH = (shapeFlags & 0x0040) != 0;
                boolean flipV = (shapeFlags & 0x0080) != 0;
                double x1 = flipH ? x + rawW : x;
                double y1 = flipV ? y + rawH : y;
                double x2 = flipH ? x : x + rawW;
                double y2 = flipV ? y : y + rawH;
                elements.add(new SlideLine(x1, y1, x2, y2, strokeColor, lineWidthPt));
            }
            return;
        }

        double w = Math.max(4.0, rawW);
        double h = Math.max(4.0, rawH);

        Integer pib = props.get(0x0104);
        if (pib != null && pib > 0 && pictures != null && pictures.length > 0) {
            BufferedImage pic = resolvePptPicture(pictures, bStoreOffsets, pib);
            if (pic != null) {
                elements.add(new SlidePicture(x, y, w, h, pic));
            }
        }

        List<SlideParagraph> paras = new ArrayList<>();
        String[] textMetaOut = new String[]{"top", "1.08"}; // [verticalAlign, lineSpacing]
        if (textBoxRec != null) {
            extractPptTextBoxParagraphs(pptDoc, textBoxRec.dataStart, textBoxRec.dataEnd, master, scheme, paras, plainTextLines, fallbackEntries, textMetaOut);
        }

        boolean isEllipse = shapeType == 3;
        if (fillColor != null || strokeColor != null || !paras.isEmpty()) {
            String vAlign = textMetaOut[0];
            if ("top".equals(vAlign) && props.containsKey(0x0087)) {
                int anchorText = props.get(0x0087);
                if (anchorText == 1 || anchorText == 4) vAlign = "middle";
                else if (anchorText == 2 || anchorText == 5) vAlign = "bottom";
            }
            double padL = emuToPtOr(props.get(0x0081), 3.0);
            double padT = emuToPtOr(props.get(0x0082), 2.0);
            double padR = emuToPtOr(props.get(0x0083), 3.0);
            double padB = emuToPtOr(props.get(0x0084), 2.0);
            float ls = 1.08f;
            try { ls = Float.parseFloat(textMetaOut[1]); } catch (Exception ignored) {}
            elements.add(new SlideTextBox(x, y, w, h, fillColor, strokeColor, strokeColor != null ? lineWidthPt : 0f, isEllipse, paras,
                    vAlign, padL, padT, padR, padB, ls));
        }
    }

    private static boolean hasPptPlaceholderAtom(byte[] pptDoc, Rec clientDataRec) {
        for (Rec r : readChildren(pptDoc, clientDataRec.dataStart, clientDataRec.dataEnd)) {
            if (r.type == 3011) { // OEPlaceholderAtom
                return true;
            }
        }
        return false;
    }

    private static double emuToPtOr(Integer emu, double fallback) {
        if (emu == null || emu < 0) return fallback;
        double pt = emu / 12700.0;
        return (pt >= 0 && pt <= 72) ? pt : fallback;
    }

    private static boolean hasSpgrAtom(byte[] pptDoc, int start, int end) {
        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 0xF009) return true;
        }
        return false;
    }

    private static Rectangle2D.Double readSpgrAtomRect(byte[] pptDoc, int start, int end) {
        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 0xF009 && r.len >= 16) {
                int left = LittleEndian.getInt(pptDoc, r.dataStart);
                int top = LittleEndian.getInt(pptDoc, r.dataStart + 4);
                int right = LittleEndian.getInt(pptDoc, r.dataStart + 8);
                int bottom = LittleEndian.getInt(pptDoc, r.dataStart + 12);
                if (right > left && bottom > top) {
                    return new Rectangle2D.Double(left, top, right - left, bottom - top);
                }
            }
        }
        return null;
    }

    private static Rectangle2D.Double readAnchorRect(byte[] pptDoc, int start, int end) {
        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 0xF010 || r.type == 0xF00F) {
                Rectangle2D.Double rect = decodeAnchor(pptDoc, r);
                if (rect != null) return rect;
            }
        }
        return null;
    }

    private static Rectangle2D.Double decodeAnchor(byte[] data, Rec r) {
        if (r.type == 0xF010 && r.len == 8) {
            // MS-PPT SmallRect: top, left, right, bottom (in 576 DPI master units; 1pt = 8 units)
            short top = LittleEndian.getShort(data, r.dataStart);
            short left = LittleEndian.getShort(data, r.dataStart + 2);
            short right = LittleEndian.getShort(data, r.dataStart + 4);
            short bottom = LittleEndian.getShort(data, r.dataStart + 6);
            double x = Math.min(left, right) / 8.0;
            double y = Math.min(top, bottom) / 8.0;
            double w = Math.abs(right - left) / 8.0;
            double h = Math.abs(bottom - top) / 8.0;
            return new Rectangle2D.Double(x, y, w, h);
        }
        if ((r.type == 0xF010 || r.type == 0xF00F) && r.len == 16) {
            int a = LittleEndian.getInt(data, r.dataStart);
            int b = LittleEndian.getInt(data, r.dataStart + 4);
            int c = LittleEndian.getInt(data, r.dataStart + 8);
            int d = LittleEndian.getInt(data, r.dataStart + 12);
            if (r.type == 0xF010) {
                // top, left, right, bottom
                return new Rectangle2D.Double(
                        Math.min(b, c) / 8.0,
                        Math.min(a, d) / 8.0,
                        Math.abs(c - b) / 8.0,
                        Math.abs(d - a) / 8.0
                );
            }
            // ChildAnchor in group coordinate space: left, top, right, bottom
            return new Rectangle2D.Double(
                    Math.min(a, c),
                    Math.min(b, d),
                    Math.abs(c - a),
                    Math.abs(d - b)
            );
        }
        return null;
    }

    private static Rectangle2D.Double mapRect(Rectangle2D.Double child, Rectangle2D.Double src, Rectangle2D.Double dst) {
        if (src.getWidth() <= 0 || src.getHeight() <= 0) return child;
        double sx = dst.getWidth() / src.getWidth();
        double sy = dst.getHeight() / src.getHeight();
        return new Rectangle2D.Double(
                dst.getX() + (child.getX() - src.getX()) * sx,
                dst.getY() + (child.getY() - src.getY()) * sy,
                child.getWidth() * sx,
                child.getHeight() * sy
        );
    }

    private static void parseEscherOpt(byte[] data, Rec r, Map<Integer, Integer> props) {
        int count = r.inst;
        int pos = r.dataStart;
        for (int i = 0; i < count && pos + 6 <= r.dataEnd; i++) {
            int pid = LittleEndian.getUShort(data, pos);
            int propId = pid & 0x3FFF;
            int val = LittleEndian.getInt(data, pos + 2);
            props.put(propId, val);
            pos += 6;
        }
    }

    private static Color resolveEscherColor(int col, List<Color> scheme) {
        int flag = (col >>> 24) & 0xFF;
        if (flag == 0x08) {
            int idx = col & 0xFF;
            if (scheme != null && idx >= 0 && idx < scheme.size()) {
                return scheme.get(idx);
            }
            return new Color(15, 23, 42);
        }
        int r = col & 0xFF;
        int g = (col >>> 8) & 0xFF;
        int b = (col >>> 16) & 0xFF;
        return new Color(r, g, b);
    }

    private static BufferedImage resolvePptPicture(byte[] pictures, Map<Integer, Integer> bStoreOffsets, int pib) {
        Integer off = bStoreOffsets.get(pib);
        if (off != null && off >= 0 && off + 8 < pictures.length) {
            StructuredDocument.ImageBlock img = BinaryDocReader.decodeEscherBlipAtOffset(pictures, off);
            BufferedImage bim = toBufferedImage(img);
            if (bim != null) return bim;
        }
        // Fallback sequential scan by 1-based index
        int pos = 0;
        int cur = 1;
        while (pos + 8 <= pictures.length) {
            Rec rec = readRecHeader(pictures, pos);
            if (rec == null) break;
            if (cur == pib) {
                return toBufferedImage(BinaryDocReader.decodeEscherBlipAtOffset(pictures, pos));
            }
            cur++;
            pos = rec.dataEnd;
        }
        return null;
    }

    private static BufferedImage toBufferedImage(StructuredDocument.ImageBlock img) {
        if (img == null || img.imageBytes() == null || img.imageBytes().length == 0) return null;
        return decodeRasterOrEmfImage(img.imageBytes(), img.mimeType());
    }

    private static void extractPptTextBoxParagraphs(
            byte[] pptDoc,
            int start,
            int end,
            MasterTheme master,
            List<Color> scheme,
            List<SlideParagraph> out,
            List<String> plainTextLines,
            List<SlideListTextEntry> fallbackEntries,
            String[] textMetaOut
    ) {
        int textType = 4; // body by default
        String rawText = null;
        Rec styleAtom = null;
        int outlineRefIdx = -1;

        for (Rec r : readChildren(pptDoc, start, end)) {
            if (r.type == 3999 && r.len >= 4) { // TextHeaderAtom
                textType = LittleEndian.getInt(pptDoc, r.dataStart);
            } else if (r.type == 3998 && r.len >= 4) { // OutlineTextRefAtom
                outlineRefIdx = LittleEndian.getInt(pptDoc, r.dataStart);
            } else if (r.type == 4000 || r.type == 4008) { // TextCharsAtom / TextBytesAtom
                rawText = decodePptTextAtom(pptDoc, r);
            } else if (r.type == 4001) { // StyleTextPropAtom
                styleAtom = r;
            }
        }

        if ((rawText == null || rawText.trim().isEmpty()) && outlineRefIdx >= 0 && fallbackEntries != null && outlineRefIdx < fallbackEntries.size()) {
            SlideListTextEntry ref = fallbackEntries.get(outlineRefIdx);
            rawText = ref.rawText();
            textType = ref.textType();
            if (styleAtom == null) styleAtom = ref.styleAtom();
        }

        if (rawText == null || rawText.trim().isEmpty()) return;

        boolean isTitle = textType == 0 || textType == 6;
        if (textMetaOut != null && isTitle) {
            textMetaOut[0] = "middle";
        }
        float defaultSize = isTitle ? 36f : (textType == 5 ? 18f : 15f);
        if (master != null && master.masterFontSizes() != null && master.masterFontSizes().containsKey(textType)) {
            float mSz = master.masterFontSizes().get(textType);
            if (mSz >= 8f && mSz <= 96f) defaultSize = mSz;
        }
        boolean defaultBold = isTitle;
        String defaultAlign = "left";
        String defaultFont = (master != null && master.fontNames() != null && master.fontNames().size() > 1)
                ? master.fontNames().get(1)
                : "SansSerif";

        String normalized = rawText.replace("\r\n", "\n").replace('\r', '\n').replace('\u000B', '\n');
        int len = normalized.length();

        // Parse StyleTextPropAtom character/paragraph properties carefully if present
        List<int[]> paraStyleRanges = new ArrayList<>(); // [charCount, indent, align, bullet, lineSpacing]
        List<Object[]> charStyleRanges = new ArrayList<>(); // [charCount, fontSizePt, bold, italic, underline, Color, fontRef]
        if (styleAtom != null) {
            parseStyleTextPropAtom(pptDoc, styleAtom, len, scheme, defaultSize, defaultBold, paraStyleRanges, charStyleRanges);
        }

        if (textMetaOut != null && !paraStyleRanges.isEmpty() && paraStyleRanges.get(0).length >= 5 && paraStyleRanges.get(0)[4] > 60) {
            int lsPct = paraStyleRanges.get(0)[4];
            if (lsPct >= 70 && lsPct <= 220) {
                textMetaOut[1] = String.valueOf(lsPct / 100f);
            }
        }

        int charOffset = 0;
        String[] lines = normalized.split("\n", -1);
        boolean seenNonEmpty = false;
        for (int li = 0; li < lines.length; li++) {
            String line = lines[li];
            String trimmed = line.trim();
            int endOffset = charOffset + line.length();
            if (!trimmed.isEmpty()) {
                seenNonEmpty = true;
                int pAlignCode = -1;
                boolean bullet = textType == 1 || textType == 5;
                int indent = 0;
                int pCursor = 0;
                for (int[] pr : paraStyleRanges) {
                    if (charOffset >= pCursor && charOffset < pCursor + pr[0]) {
                        indent = pr[1];
                        if (pr[2] >= 0) pAlignCode = pr[2];
                        if (pr[3] >= 0) bullet = pr[3] == 1;
                        break;
                    }
                    pCursor += pr[0];
                }
                String align = pAlignCode == 1 ? "center" : (pAlignCode == 2 ? "right" : (pAlignCode == 0 ? "left" : defaultAlign));
                if (isTitle) bullet = false;

                float sz = defaultSize;
                boolean bold = defaultBold;
                boolean italic = false;
                boolean underline = false;
                Color col = new Color(15, 23, 42);
                String runFont = defaultFont;
                int cCursor = 0;
                for (Object[] cr : charStyleRanges) {
                    int spanLen = (Integer) cr[0];
                    if (charOffset >= cCursor && charOffset < cCursor + spanLen) {
                        sz = (Float) cr[1];
                        bold = (Boolean) cr[2];
                        italic = (Boolean) cr[3];
                        underline = (Boolean) cr[4];
                        col = (Color) cr[5];
                        int fRef = (Integer) cr[6];
                        if (master != null && master.fontNames() != null && fRef >= 0 && fRef < master.fontNames().size()) {
                            runFont = master.fontNames().get(fRef);
                        }
                        break;
                    }
                    cCursor += spanLen;
                }

                if (plainTextLines != null) {
                    plainTextLines.add(bullet ? ("• " + trimmed) : trimmed);
                }
                out.add(new SlideParagraph(
                        align, bullet, "•", indent,
                        List.of(new SlideRun(trimmed, runFont, sz, bold, italic, underline, col))
                ));
            } else if (seenNonEmpty && li < lines.length - 1) {
                // Preserve intentional blank paragraph spacing between non-empty paragraphs
                out.add(new SlideParagraph("left", false, "", 0,
                        List.of(new SlideRun("", defaultFont, Math.max(6f, defaultSize * 0.7f), false, false, false, Color.BLACK))));
            }
            charOffset = endOffset + 1;
        }
    }

    private static void parseStyleTextPropAtom(
            byte[] data,
            Rec r,
            int textLen,
            List<Color> scheme,
            float defaultSize,
            boolean defaultBold,
            List<int[]> paraOut,
            List<Object[]> charOut
    ) {
        try {
            int pos = r.dataStart;
            int end = r.dataEnd;
            int covered = 0;
            // Paragraph props cover textLen + 1 characters in MS-PPT
            while (covered <= textLen && pos + 6 <= end) {
                int count = LittleEndian.getInt(data, pos);
                pos += 4;
                if (count <= 0) break;
                int indent = LittleEndian.getUShort(data, pos);
                pos += 2;
                if (pos + 4 > end) break;
                int mask = LittleEndian.getInt(data, pos);
                pos += 4;

                int bullet = -1;
                if ((mask & 0x000F) != 0 && pos + 2 <= end) { // bullet flags
                    int bf = LittleEndian.getUShort(data, pos);
                    pos += 2;
                    bullet = (bf & 0x0001) != 0 ? 1 : 0;
                }
                if ((mask & 0x0080) != 0 && pos + 2 <= end) pos += 2; // bulletChar
                if ((mask & 0x0010) != 0 && pos + 2 <= end) pos += 2; // bulletFont
                if ((mask & 0x0040) != 0 && pos + 2 <= end) pos += 2; // bulletSize
                if ((mask & 0x0020) != 0 && pos + 4 <= end) pos += 4; // bulletColor
                int align = -1;
                if ((mask & 0x0800) != 0 && pos + 2 <= end) { // alignment
                    align = LittleEndian.getUShort(data, pos);
                    pos += 2;
                }
                int lineSpacing = -1;
                if ((mask & 0x1000) != 0 && pos + 2 <= end) { // lineSpacing
                    lineSpacing = LittleEndian.getShort(data, pos);
                    pos += 2;
                }
                if ((mask & 0x2000) != 0 && pos + 2 <= end) pos += 2; // spaceBefore
                if ((mask & 0x4000) != 0 && pos + 2 <= end) pos += 2; // spaceAfter
                if ((mask & 0x0100) != 0 && pos + 2 <= end) pos += 2; // leftMargin
                if ((mask & 0x0400) != 0 && pos + 2 <= end) pos += 2; // indent
                if ((mask & 0x8000) != 0 && pos + 2 <= end) pos += 2; // defaultTabSize
                if ((mask & 0x00100000) != 0 && pos + 2 <= end) {
                    int tabCount = LittleEndian.getUShort(data, pos);
                    pos += 2 + Math.max(0, Math.min(32, tabCount)) * 4;
                }
                if ((mask & 0x00010000) != 0 && pos + 2 <= end) pos += 2; // fontAlign
                if ((mask & 0x000E0000) != 0 && pos + 2 <= end) pos += 2; // wrapFlags
                if ((mask & 0x00200000) != 0 && pos + 2 <= end) pos += 2; // textDirection

                paraOut.add(new int[]{count, Math.min(5, indent), align, bullet, lineSpacing});
                covered += count;
            }

            covered = 0;
            while (covered <= textLen && pos + 8 <= end) {
                int count = LittleEndian.getInt(data, pos);
                pos += 4;
                if (count <= 0) break;
                int mask = LittleEndian.getInt(data, pos);
                pos += 4;

                boolean bold = defaultBold;
                boolean italic = false;
                boolean underline = false;
                float sizePt = defaultSize;
                Color color = new Color(15, 23, 42);
                int fontRef = -1;

                if ((mask & 0xFFFF) != 0 && pos + 2 <= end) {
                    int cf = LittleEndian.getUShort(data, pos);
                    pos += 2;
                    if ((mask & 0x0001) != 0) bold = (cf & 0x0001) != 0;
                    if ((mask & 0x0002) != 0) italic = (cf & 0x0002) != 0;
                    if ((mask & 0x0004) != 0) underline = (cf & 0x0004) != 0;
                }
                if ((mask & 0x00010000) != 0 && pos + 2 <= end) {
                    fontRef = LittleEndian.getUShort(data, pos);
                    pos += 2;
                }
                if ((mask & 0x00200000) != 0 && pos + 2 <= end) pos += 2; // oldEAFontRef
                if ((mask & 0x00400000) != 0 && pos + 2 <= end) pos += 2; // ansiFontRef
                if ((mask & 0x00800000) != 0 && pos + 2 <= end) pos += 2; // symbolFontRef
                if ((mask & 0x00020000) != 0 && pos + 2 <= end) {
                    int sz = LittleEndian.getUShort(data, pos);
                    pos += 2;
                    if (sz >= 4 && sz <= 200) sizePt = sz;
                }
                if ((mask & 0x00040000) != 0 && pos + 4 <= end) {
                    int c = LittleEndian.getInt(data, pos);
                    pos += 4;
                    color = resolveEscherColor(c, scheme);
                }
                if ((mask & 0x00080000) != 0 && pos + 2 <= end) pos += 2; // position

                charOut.add(new Object[]{count, sizePt, bold, italic, underline, color, fontRef});
                covered += count;
            }
        } catch (Exception ignored) {
            // Best-effort style extraction; raw text already preserved cleanly
        }
    }

    private static String decodePptTextAtom(byte[] data, Rec r) {
        if (r.len <= 0) return "";
        if (r.type == 4000) { // TextCharsAtom: UTF-16LE
            return new String(data, r.dataStart, r.len & ~1, StandardCharsets.UTF_16LE);
        }
        return new String(data, r.dataStart, r.len, CP1252);
    }

    // ── OOXML PPTX Fallback (for renamed files) ──────────────────────────────

    private static SlideDeck parseXmlSlideShowFallback(Path source) throws Exception {
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            Dimension pg = ppt.getPageSize();
            double w = pg != null && pg.getWidth() > 0 ? pg.getWidth() : 960.0;
            double h = pg != null && pg.getHeight() > 0 ? pg.getHeight() : 540.0;
            List<SlidePage> slides = new ArrayList<>();
            int idx = 1;
            for (XSLFSlide slide : ppt.getSlides()) {
                List<SlideElement> els = new ArrayList<>();
                List<String> txtLines = new ArrayList<>();
                for (XSLFShape shape : slide.getShapes()) {
                    if (shape instanceof XSLFPictureShape pic && pic.getPictureData() != null) {
                        Rectangle2D a = pic.getAnchor();
                        BufferedImage bim = decodeRasterOrEmfImage(pic.getPictureData().getData(), pic.getPictureData().getContentType());
                        if (bim != null && a != null) {
                            els.add(new SlidePicture(a.getX(), a.getY(), a.getWidth(), a.getHeight(), bim));
                        }
                    } else if (shape instanceof XSLFTextShape ts) {
                        Rectangle2D a = ts.getAnchor();
                        List<SlideParagraph> paras = new ArrayList<>();
                        for (XSLFTextParagraph tp : ts.getTextParagraphs()) {
                            String t = tp.getText() != null ? tp.getText().trim() : "";
                            if (!t.isEmpty()) {
                                txtLines.add(t);
                                paras.add(new SlideParagraph("left", tp.isBullet(), "•", Math.max(0, tp.getIndentLevel()),
                                        List.of(new SlideRun(t, "SansSerif", 15f, false, false, false, new Color(15, 23, 42)))));
                            }
                        }
                        if (a != null && !paras.isEmpty()) {
                            els.add(new SlideTextBox(a.getX(), a.getY(), a.getWidth(), a.getHeight(), ts.getFillColor(), null, 0f, false, paras));
                        }
                    } else if (shape instanceof XSLFTable table && table.getAnchor() != null) {
                        Rectangle2D a = table.getAnchor();
                        List<List<SlideTableCell>> tRows = new ArrayList<>();
                        int rIdx = 0;
                        for (XSLFTableRow row : table.getRows()) {
                            List<SlideTableCell> tCells = new ArrayList<>();
                            List<String> rowTxt = new ArrayList<>();
                            for (XSLFTableCell cell : row.getCells()) {
                                String ct = cell.getText() != null ? cell.getText().trim() : "";
                                rowTxt.add(ct);
                                tCells.add(new SlideTableCell(ct, rIdx == 0 ? new Color(226, 232, 240) : Color.WHITE,
                                        new Color(203, 213, 225), new Color(15, 23, 42), rIdx == 0, 11f));
                            }
                            tRows.add(tCells);
                            String joined = String.join(" | ", rowTxt).trim();
                            if (!joined.isEmpty()) txtLines.add(joined);
                            rIdx++;
                        }
                        if (!tRows.isEmpty()) {
                            els.add(new SlideTable(a.getX(), a.getY(), a.getWidth(), a.getHeight(), tRows));
                        }
                    }
                }
                slides.add(new SlidePage(idx++, Color.WHITE, null, els, txtLines));
            }
            return new SlideDeck(w, h, slides);
        }
    }

    // ── Java2D Visual Slide Renderer & Searchable PDF Overlay ───────────────

    private static BufferedImage renderSlideImage(
            SlidePage slide,
            float slideW,
            float slideH,
            int imgW,
            int imgH,
            double scale,
            int bufType
    ) {
        BufferedImage bim = new BufferedImage(imgW, imgH, bufType);
        Graphics2D g = bim.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_ON);

            g.setColor(slide.backgroundColor() != null ? slide.backgroundColor() : Color.WHITE);
            g.fillRect(0, 0, imgW, imgH);
            g.scale(scale, scale);

            if (slide.backgroundImage() != null) {
                g.drawImage(slide.backgroundImage(), 0, 0, Math.round(slideW), Math.round(slideH), null);
            }

            for (SlideElement el : slide.elements()) {
                if (el instanceof SlidePicture pic) {
                    drawPictureElement(g, pic);
                } else if (el instanceof SlideTextBox box) {
                    drawTextBoxElement(g, box, slide.backgroundColor());
                } else if (el instanceof SlideTable table) {
                    drawTableElement(g, table);
                } else if (el instanceof SlideLine line) {
                    g.setColor(line.strokeColor() != null ? line.strokeColor() : new Color(52, 101, 164));
                    g.setStroke(new BasicStroke(Math.max(0.5f, line.strokeWidthPt()), BasicStroke.CAP_SQUARE, BasicStroke.JOIN_MITER));
                    g.drawLine(
                            (int) Math.round(line.x1()),
                            (int) Math.round(line.y1()),
                            (int) Math.round(line.x2()),
                            (int) Math.round(line.y2())
                    );
                }
            }
        } finally {
            g.dispose();
        }
        return bim;
    }

    private static void drawPictureElement(Graphics2D g, SlidePicture pic) {
        if (pic.image() == null) return;
        g.drawImage(
                pic.image(),
                (int) Math.round(pic.x()),
                (int) Math.round(pic.y()),
                Math.max(1, (int) Math.round(pic.w())),
                Math.max(1, (int) Math.round(pic.h())),
                null
        );
    }

    private record PreparedParaLayout(
            SlideParagraph para,
            Font font,
            FontMetrics fm,
            Color color,
            List<String> lines,
            float lineH,
            boolean spacer
    ) {}

    private static void drawTextBoxElement(Graphics2D g, SlideTextBox box, Color slideBg) {
        int bx = (int) Math.round(box.x());
        int by = (int) Math.round(box.y());
        int bw = Math.max(1, (int) Math.round(box.w()));
        int bh = Math.max(1, (int) Math.round(box.h()));

        if (box.fillColor() != null) {
            g.setColor(box.fillColor());
            if (box.ellipse()) g.fillOval(bx, by, bw, bh);
            else g.fillRect(bx, by, bw, bh);
        }
        if (box.borderColor() != null && box.borderWidthPt() > 0) {
            g.setColor(box.borderColor());
            g.setStroke(new BasicStroke(box.borderWidthPt()));
            if (box.ellipse()) g.drawOval(bx, by, bw, bh);
            else g.drawRect(bx, by, bw, bh);
        }

        if (box.paragraphs().isEmpty()) return;
        double padL = Math.max(0.0, Math.min(24.0, box.padLeftPt()));
        double padR = Math.max(0.0, Math.min(24.0, box.padRightPt()));
        double padT = Math.max(0.0, Math.min(24.0, box.padTopPt()));
        double padB = Math.max(0.0, Math.min(24.0, box.padBottomPt()));
        double usableW = Math.max(24.0, box.w() - padL - padR);
        float lsFactor = box.lineSpacingRatio() > 0.6f ? box.lineSpacingRatio() : 1.08f;

        List<PreparedParaLayout> layouts = new ArrayList<>();
        double totalHeight = 0.0;
        for (SlideParagraph para : box.paragraphs()) {
            double indentPx = para.indentLevel() * 14.0 + (para.bullet() ? 14.0 : 0.0);
            double lineAvailW = Math.max(20.0, usableW - indentPx);

            SlideRun primaryRun = para.runs().isEmpty()
                    ? new SlideRun("", "SansSerif", 14f, false, false, false, new Color(15, 23, 42))
                    : para.runs().get(0);
            float sz = Math.max(8f, Math.min(72f, primaryRun.fontSizePt()));
            int style = (primaryRun.bold() ? Font.BOLD : 0) | (primaryRun.italic() ? Font.ITALIC : 0);
            Font font = new Font(primaryRun.fontFamily() != null ? primaryRun.fontFamily() : "SansSerif", style, Math.round(sz));
            g.setFont(font);
            FontMetrics fm = g.getFontMetrics();
            Color effColor = ensureReadableContrast(primaryRun.color(), box.fillColor() != null ? box.fillColor() : slideBg);

            StringBuilder full = new StringBuilder();
            for (SlideRun r : para.runs()) full.append(r.text());
            String fullStr = full.toString();
            if (fullStr.isBlank()) {
                float gapH = Math.max(6f, sz * 1.15f);
                layouts.add(new PreparedParaLayout(para, font, fm, effColor, List.of(), gapH, true));
                totalHeight += gapH;
                continue;
            }

            List<String> wrapped = wrapTextLines(fullStr, fm, lineAvailW);
            float lineH = Math.max(sz * 1.05f, fm.getHeight() * lsFactor);
            layouts.add(new PreparedParaLayout(para, font, fm, effColor, wrapped, lineH, false));
            totalHeight += wrapped.size() * lineH;
        }

        double availH = Math.max(12.0, box.h() - padT - padB);
        double curY;
        if ("middle".equals(box.verticalAlign()) && totalHeight < availH) {
            curY = box.y() + padT + (availH - totalHeight) / 2.0;
        } else if ("bottom".equals(box.verticalAlign()) && totalHeight < availH) {
            curY = box.y() + box.h() - padB - totalHeight;
        } else {
            curY = box.y() + padT;
        }
        double maxY = box.y() + box.h() - padB;

        for (PreparedParaLayout pl : layouts) {
            if (pl.spacer()) {
                curY += pl.lineH();
                if (curY > maxY) break;
                continue;
            }
            SlideParagraph para = pl.para();
            double indentPx = para.indentLevel() * 14.0 + (para.bullet() ? 14.0 : 0.0);
            double lineAvailW = Math.max(20.0, usableW - indentPx);
            g.setFont(pl.font());
            g.setColor(pl.color());
            SlideRun primaryRun = para.runs().isEmpty() ? null : para.runs().get(0);

            for (int li = 0; li < pl.lines().size(); li++) {
                if (curY + pl.fm().getAscent() > maxY + pl.lineH() * 0.65) break;
                String line = pl.lines().get(li);
                int drawX;
                int strW = pl.fm().stringWidth(line);
                if ("center".equals(para.align())) {
                    drawX = (int) Math.round(box.x() + padL + indentPx + Math.max(0, (lineAvailW - strW) / 2.0));
                } else if ("right".equals(para.align())) {
                    drawX = (int) Math.round(box.x() + padL + usableW - strW);
                } else {
                    drawX = (int) Math.round(box.x() + padL + indentPx);
                }
                int baseY = (int) Math.round(curY + pl.fm().getAscent());

                if (li == 0 && para.bullet()) {
                    g.drawString(para.bulletChar(), (int) Math.round(box.x() + padL + para.indentLevel() * 14.0), baseY);
                }
                g.drawString(line, drawX, baseY);
                if (primaryRun != null && primaryRun.underline()) {
                    g.drawLine(drawX, baseY + 2, drawX + strW, baseY + 2);
                }
                curY += pl.lineH();
            }
            if (curY > maxY) break;
        }
    }

    private static void drawTableElement(Graphics2D g, SlideTable table) {
        List<List<SlideTableCell>> rows = table.rows();
        if (rows.isEmpty()) return;
        int rowCount = rows.size();
        int colCount = rows.stream().mapToInt(List::size).max().orElse(1);

        double[] colW = new double[colCount];
        if (table.colWidthsPt() != null && table.colWidthsPt().length >= colCount) {
            double sum = 0;
            for (int c = 0; c < colCount; c++) sum += Math.max(1.0, table.colWidthsPt()[c]);
            double scale = sum > 0 ? (table.w() / sum) : 1.0;
            for (int c = 0; c < colCount; c++) colW[c] = Math.max(8.0, table.colWidthsPt()[c] * scale);
        } else {
            Arrays.fill(colW, table.w() / Math.max(1, colCount));
        }

        double[] rowH = new double[rowCount];
        if (table.rowHeightsPt() != null && table.rowHeightsPt().length >= rowCount) {
            double sum = 0;
            for (int r = 0; r < rowCount; r++) sum += Math.max(1.0, table.rowHeightsPt()[r]);
            double scale = sum > 0 ? (table.h() / sum) : 1.0;
            for (int r = 0; r < rowCount; r++) rowH[r] = Math.max(8.0, table.rowHeightsPt()[r] * scale);
        } else {
            Arrays.fill(rowH, table.h() / Math.max(1, rowCount));
        }

        double curY = table.y();
        for (int r = 0; r < rowCount; r++) {
            List<SlideTableCell> cells = rows.get(r);
            double curX = table.x();
            int h = Math.max(1, (int) Math.round(rowH[r]));
            int y = (int) Math.round(curY);
            for (int c = 0; c < colCount; c++) {
                int x = (int) Math.round(curX);
                int w = Math.max(1, (int) Math.round(colW[c]));
                SlideTableCell cell = c < cells.size() ? cells.get(c) : null;

                Color fill = cell != null && cell.fillColor() != null ? cell.fillColor() : Color.WHITE;
                g.setColor(fill);
                g.fillRect(x, y, w, h);

                g.setColor(cell != null && cell.borderColor() != null ? cell.borderColor() : new Color(203, 213, 225));
                g.setStroke(new BasicStroke(0.75f));
                g.drawRect(x, y, w, h);

                if (cell != null && !cell.text().isEmpty()) {
                    Font font = new Font("SansSerif", cell.bold() ? Font.BOLD : Font.PLAIN, Math.round(cell.fontSizePt()));
                    g.setFont(font);
                    FontMetrics fm = g.getFontMetrics();
                    g.setColor(ensureReadableContrast(cell.textColor(), fill));
                    List<String> lines = wrapTextLines(cell.text(), fm, Math.max(16, w - 10));
                    int ty = y + 4 + fm.getAscent();
                    for (String ln : lines) {
                        if (ty > y + h - 2) break;
                        g.drawString(ln, x + 5, ty);
                        ty += fm.getHeight();
                    }
                }
                curX += colW[c];
            }
            curY += rowH[r];
        }
    }

    private static Color ensureReadableContrast(Color fg, Color bg) {
        if (fg == null) fg = new Color(15, 23, 42);
        if (bg == null) return fg;
        double diff = Math.abs(luminance(fg) - luminance(bg));
        if (diff < 0.25) {
            return luminance(bg) < 0.45 ? Color.WHITE : new Color(15, 23, 42);
        }
        return fg;
    }

    private static double luminance(Color c) {
        return (0.299 * c.getRed() + 0.587 * c.getGreen() + 0.114 * c.getBlue()) / 255.0;
    }

    private static List<String> wrapTextLines(String text, FontMetrics fm, double maxWidth) {
        List<String> out = new ArrayList<>();
        if (text == null || text.isBlank()) return out;
        String clean = text.replaceAll("\\s+", " ").trim();
        String[] words = clean.split(" ");
        StringBuilder cur = new StringBuilder();
        for (String w : words) {
            String candidate = cur.length() == 0 ? w : (cur + " " + w);
            if (fm.stringWidth(candidate) <= maxWidth || cur.length() == 0) {
                if (cur.length() > 0) cur.append(' ');
                cur.append(w);
            } else {
                out.add(cur.toString());
                cur.setLength(0);
                cur.append(w);
            }
        }
        if (cur.length() > 0) out.add(cur.toString());
        return out;
    }

    private static void drawSearchableOverlay(PDPageContentStream cs, SlidePage slide, float slideW, float slideH, PDFont font) throws IOException {
        cs.setRenderingMode(RenderingMode.NEITHER);
        cs.setNonStrokingColor(Color.BLACK);
        float fallbackY = slideH - 36f;

        for (SlideElement el : slide.elements()) {
            if (el instanceof SlideTextBox box) {
                float x = Math.max(12f, Math.min(slideW - 24f, (float) box.x()));
                float y = Math.max(16f, Math.min(slideH - 16f, slideH - (float) box.y() - 14f));
                for (SlideParagraph p : box.paragraphs()) {
                    StringBuilder sb = new StringBuilder();
                    for (SlideRun r : p.runs()) sb.append(r.text());
                    String txt = sanitizePdfText(font, sb.toString());
                    if (!txt.isEmpty()) {
                        cs.setFont(font, 11f);
                        cs.beginText();
                        cs.newLineAtOffset(x, Math.max(12f, y));
                        cs.showText(txt);
                        cs.endText();
                        y -= 14f;
                        fallbackY -= 14f;
                    }
                }
            } else if (el instanceof SlideTable table) {
                float x = Math.max(12f, Math.min(slideW - 24f, (float) table.x()));
                float y = Math.max(16f, Math.min(slideH - 16f, slideH - (float) table.y() - 14f));
                for (List<SlideTableCell> row : table.rows()) {
                    List<String> cols = row.stream().map(SlideTableCell::text).filter(t -> !t.isEmpty()).toList();
                    String txt = sanitizePdfText(font, String.join(" | ", cols));
                    if (!txt.isEmpty()) {
                        cs.setFont(font, 10f);
                        cs.beginText();
                        cs.newLineAtOffset(x, Math.max(12f, y));
                        cs.showText(txt);
                        cs.endText();
                        y -= 13f;
                        fallbackY -= 13f;
                    }
                }
            }
        }
        cs.setRenderingMode(RenderingMode.FILL);
    }

    private static PDFont resolvePdfFont(PDDocument doc) {
        String[] paths = {
                "/Library/Fonts/Arial Unicode.ttf",
                "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                "/System/Library/Fonts/Supplemental/Arial.ttf",
                "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
        };
        for (String p : paths) {
            File f = new File(p);
            if (f.isFile()) {
                try {
                    return PDType0Font.load(doc, f);
                } catch (Exception ignored) {}
            }
        }
        return new PDType1Font(Standard14Fonts.FontName.HELVETICA);
    }

    private static String sanitizePdfText(PDFont font, String s) {
        if (s == null || s.isBlank()) return "";
        String clean = s.replace('\t', ' ').replaceAll("\\s+", " ").trim();
        if (font instanceof PDType0Font) return clean;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < clean.length(); i++) {
            char ch = clean.charAt(i);
            sb.append((ch >= 32 && ch <= 126) ? ch : ' ');
        }
        return sb.toString().trim();
    }

    private static byte[] encodeImage(BufferedImage bim, String imgFmt, int qualityPercent) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        if ("jpg".equalsIgnoreCase(imgFmt) || "jpeg".equalsIgnoreCase(imgFmt)) {
            Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpeg");
            if (writers.hasNext()) {
                ImageWriter writer = writers.next();
                try (ImageOutputStream ios = ImageIO.createImageOutputStream(baos)) {
                    writer.setOutput(ios);
                    ImageWriteParam param = writer.getDefaultWriteParam();
                    if (param.canWriteCompressed()) {
                        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                        param.setCompressionQuality(Math.max(0.1f, Math.min(1.0f, qualityPercent / 100.0f)));
                    }
                    writer.write(null, new IIOImage(bim, null, null), param);
                    return baos.toByteArray();
                } finally {
                    writer.dispose();
                }
            }
        }
        ImageIO.write(bim, "png", baos);
        return baos.toByteArray();
    }

    // ── Shared XML / Image / Utility Helpers ─────────────────────────────────

    private static BufferedImage decodeRasterOrEmfImage(byte[] bytes, String hint) {
        if (bytes == null || bytes.length == 0) return null;
        try {
            if (EmfRasterizer.isEmfPayload(bytes, hint)) {
                byte[] png = EmfRasterizer.rasterizeEmfToPng(bytes);
                if (png != null && png.length > 0) {
                    return ImageIO.read(new ByteArrayInputStream(png));
                }
            }
            BufferedImage direct = ImageIO.read(new ByteArrayInputStream(bytes));
            if (direct != null) return direct;
            StructuredDocument.ImageBlock normalized = StructuredDocument.buildNormalizedImage(bytes, hint, 0, 0, "center", "slide");
            if (normalized != null && normalized.imageBytes() != null) {
                return ImageIO.read(new ByteArrayInputStream(normalized.imageBytes()));
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static Document parseSecureXml(byte[] bytes) throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setExpandEntityReferences(false);
        DocumentBuilder builder = dbf.newDocumentBuilder();
        return builder.parse(new ByteArrayInputStream(bytes));
    }

    private static Map<String, byte[]> indexMediaEntries(Map<String, byte[]> entries) {
        Map<String, byte[]> media = new LinkedHashMap<>();
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            String key = e.getKey().replace('\\', '/').replaceFirst("^\\./", "");
            if (key.startsWith("Pictures/") || key.startsWith("media/")) {
                media.put(key, e.getValue());
                media.put(key.toLowerCase(Locale.ROOT), e.getValue());
                String base = key.substring(key.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
                media.putIfAbsent(base, e.getValue());
            }
        }
        return media;
    }

    private static String localName(Element el) {
        return el.getLocalName() != null ? el.getLocalName() : el.getTagName();
    }

    private static String attr(Element el, String qualified) {
        if (el.hasAttribute(qualified)) return el.getAttribute(qualified);
        int idx = qualified.indexOf(':');
        if (idx >= 0) {
            String local = qualified.substring(idx + 1);
            var attrs = el.getAttributes();
            for (int i = 0; i < attrs.getLength(); i++) {
                Node a = attrs.item(i);
                String name = a.getNodeName();
                if (local.equals(name) || name.endsWith(":" + local)) {
                    return a.getNodeValue();
                }
            }
        }
        return null;
    }

    private static Element firstDirectChild(Element parent, String targetLocal) {
        NodeList kids = parent.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            if (kids.item(i) instanceof Element el && targetLocal.equals(localName(el))) {
                return el;
            }
        }
        return null;
    }

    private static String firstNonBlank(String... values) {
        if (values == null) return null;
        for (String v : values) {
            if (v != null && !v.isBlank()) return v.trim();
        }
        return null;
    }

    private static double parseLengthPt(String raw, double fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        Matcher m = LEN_PATTERN.matcher(raw.trim());
        if (!m.matches()) return fallback;
        double val = Double.parseDouble(m.group(1));
        String unit = m.group(2) != null ? m.group(2).toLowerCase(Locale.ROOT) : "pt";
        return switch (unit) {
            case "cm" -> val * 72.0 / 2.54;
            case "mm" -> val * 72.0 / 25.4;
            case "in" -> val * 72.0;
            case "px" -> val * 0.75;
            default -> val;
        };
    }

    private static Color firstColor(String... raw) {
        for (String s : raw) {
            Color c = parseHexColor(s);
            if (c != null) return c;
        }
        return null;
    }

    private static Color parseHexColor(String s) {
        if (s == null) return null;
        String clean = s.trim();
        if (clean.startsWith("#")) clean = clean.substring(1);
        if (clean.length() != 6) return null;
        try {
            return new Color(Integer.parseInt(clean, 16));
        } catch (Exception e) {
            return null;
        }
    }

    private static byte[] readPrefix(Path source, int n) throws IOException {
        try (InputStream is = Files.newInputStream(source)) {
            return is.readNBytes(n);
        }
    }

    // ── Cross-Format Presentation Converters (ODP/PPT <-> PPTX/ODP/DOCX) ────

    private static List<String> collectOdpNotesLines(Element pageEl) {
        List<String> notes = new ArrayList<>();
        NodeList kids = pageEl.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            if (!(kids.item(i) instanceof Element el) || !"notes".equals(localName(el))) continue;
            NodeList pNodes = el.getElementsByTagName("*");
            for (int j = 0; j < pNodes.getLength(); j++) {
                if (pNodes.item(j) instanceof Element pEl && "p".equals(localName(pEl))) {
                    String txt = pEl.getTextContent() != null ? pEl.getTextContent().trim() : "";
                    if (!txt.isEmpty() && !"<number>".equals(txt) && !"<date/time>".equals(txt)) {
                        notes.add(txt);
                    }
                }
            }
        }
        return notes;
    }

    public static void convertDeckToPptx(SlideDeck deck, Path target, ConversionOptions options) throws Exception {
        List<SlidePage> selected = selectSlides(deck, options);
        if (selected.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
        }
        double w = Math.max(120.0, deck.widthPt());
        double h = Math.max(90.0, deck.heightPt());

        try (XMLSlideShow ppt = new XMLSlideShow();
             java.io.OutputStream out = Files.newOutputStream(target)) {
            ppt.setPageSize(new Dimension((int) Math.round(w), (int) Math.round(h)));

            for (SlidePage page : selected) {
                XSLFSlide slide = ppt.createSlide();
                if (page.backgroundColor() != null) {
                    slide.getBackground().setFillColor(page.backgroundColor());
                }

                for (SlideElement el : page.elements()) {
                    if (el instanceof SlideTextBox tb) {
                        XSLFTextBox box = slide.createTextBox();
                        box.setAnchor(new Rectangle2D.Double(tb.x(), tb.y(), Math.max(24.0, tb.w()), Math.max(20.0, tb.h())));
                        if (tb.fillColor() != null) box.setFillColor(tb.fillColor());
                        if (tb.borderColor() != null) {
                            box.setLineColor(tb.borderColor());
                            box.setLineWidth(tb.borderWidthPt() > 0 ? tb.borderWidthPt() : 0.75);
                        }
                        if (tb.paragraphs() != null) {
                            for (SlideParagraph sp : tb.paragraphs()) {
                                XSLFTextParagraph p = box.addNewTextParagraph();
                                if (sp.bullet()) {
                                    p.setBullet(true);
                                    p.setIndentLevel(Math.min(4, Math.max(0, sp.indentLevel())));
                                }
                                if (sp.align() != null) {
                                    switch (sp.align().toLowerCase(Locale.ROOT)) {
                                        case "center" -> p.setTextAlign(org.apache.poi.sl.usermodel.TextParagraph.TextAlign.CENTER);
                                        case "right" -> p.setTextAlign(org.apache.poi.sl.usermodel.TextParagraph.TextAlign.RIGHT);
                                        case "justify" -> p.setTextAlign(org.apache.poi.sl.usermodel.TextParagraph.TextAlign.JUSTIFY);
                                        default -> {}
                                    }
                                }
                                if (sp.runs() != null) {
                                    for (SlideRun sr : sp.runs()) {
                                        XSLFTextRun tr = p.addNewTextRun();
                                        tr.setText(sr.text() != null ? sr.text() : "");
                                        tr.setBold(sr.bold());
                                        tr.setItalic(sr.italic());
                                        tr.setUnderlined(sr.underline());
                                        tr.setFontSize((double) Math.max(8f, Math.min(72f, sr.fontSizePt() > 0 ? sr.fontSizePt() : 14f)));
                                        if (sr.fontFamily() != null && !sr.fontFamily().isBlank()) {
                                            tr.setFontFamily(sr.fontFamily());
                                        }
                                        if (sr.color() != null) {
                                            tr.setFontColor(sr.color());
                                        }
                                    }
                                }
                            }
                        }
                    } else if (el instanceof SlidePicture pic && pic.image() != null) {
                        byte[] pngBytes = encodeImage(pic.image(), "png", 95);
                        XSLFPictureData pd = ppt.addPicture(pngBytes, PictureData.PictureType.PNG);
                        XSLFPictureShape shape = slide.createPicture(pd);
                        shape.setAnchor(new Rectangle2D.Double(pic.x(), pic.y(), Math.max(12.0, pic.w()), Math.max(12.0, pic.h())));
                    } else if (el instanceof SlideTable st && st.rows() != null && !st.rows().isEmpty()) {
                        int numRows = st.rows().size();
                        int numCols = Math.max(1, st.rows().stream().mapToInt(List::size).max().orElse(1));
                        XSLFTable table = slide.createTable(numRows, numCols);
                        table.setAnchor(new Rectangle2D.Double(st.x(), st.y(), Math.max(60.0, st.w()), Math.max(24.0, st.h())));
                        for (int r = 0; r < numRows; r++) {
                            List<SlideTableCell> row = st.rows().get(r);
                            for (int c = 0; c < numCols; c++) {
                                XSLFTableCell cell = table.getCell(r, c);
                                if (cell == null) continue;
                                SlideTableCell stc = c < row.size() ? row.get(c) : null;
                                cell.setText(stc != null && stc.text() != null ? stc.text() : "");
                                if (stc != null && stc.fillColor() != null) cell.setFillColor(stc.fillColor());
                            }
                        }
                    }
                }

                if (page.notesLines() != null && !page.notesLines().isEmpty()) {
                    try {
                        XSLFNotes notesSlide = ppt.getNotesSlide(slide);
                        if (notesSlide != null) {
                            XSLFTextShape noteBody = null;
                            for (XSLFTextShape ph : notesSlide.getPlaceholders()) {
                                if (ph.getTextType() == org.apache.poi.sl.usermodel.Placeholder.BODY) {
                                    noteBody = ph;
                                    break;
                                }
                            }
                            if (noteBody == null && notesSlide.getPlaceholders().length > 0) {
                                noteBody = notesSlide.getPlaceholders()[0];
                            }
                            if (noteBody != null) {
                                noteBody.clearText();
                                for (String nLine : page.notesLines()) {
                                    XSLFTextParagraph np = noteBody.addNewTextParagraph();
                                    XSLFTextRun nr = np.addNewTextRun();
                                    nr.setText(nLine);
                                }
                            }
                        }
                    } catch (Exception ignored) {}
                }
            }
            ppt.write(out);
        }
    }

    public static void convertPptxToOdp(Path source, Path target, ConversionOptions options) throws Exception {
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            List<XSLFSlide> all = ppt.getSlides();
            List<XSLFSlide> selected = new ArrayList<>();
            if (options != null && options.getPageRange() != null && !options.getPageRange().isBlank()) {
                for (int p : PageRangeParser.parse(options.getPageRange(), all.size())) {
                    if (p >= 1 && p <= all.size()) selected.add(all.get(p - 1));
                }
            }
            if (selected.isEmpty()) selected.addAll(all);
            if (selected.isEmpty()) {
                throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
            }

            Dimension pg = ppt.getPageSize();
            double slideW = (pg != null && pg.getWidth() > 0) ? pg.getWidth() : 960.0;
            double slideH = (pg != null && pg.getHeight() > 0) ? pg.getHeight() : 540.0;

            Map<String, byte[]> mediaEntries = new LinkedHashMap<>();
            StringBuilder autoStyles = new StringBuilder();
            StringBuilder bodyXml = new StringBuilder();
            autoStyles.append("<style:style style:name=\"dp1\" style:family=\"drawing-page\"><style:drawing-page-properties presentation:display-footer=\"false\" presentation:display-page-number=\"false\"/></style:style>");
            autoStyles.append("<style:style style:name=\"grText\" style:family=\"graphic\"><style:graphic-properties draw:stroke=\"none\" draw:fill=\"none\"/></style:style>");
            autoStyles.append("<style:style style:name=\"grImg\" style:family=\"graphic\"><style:graphic-properties draw:stroke=\"none\" draw:fill=\"none\"/></style:style>");

            int styleSeq = 1;
            int picSeq = 1;
            for (int idx = 0; idx < selected.size(); idx++) {
                XSLFSlide slide = selected.get(idx);
                String dpStyle = "dp1";
                Color bg = slide.getBackground() != null ? slide.getBackground().getFillColor() : null;
                if (bg != null) {
                    dpStyle = "dpBg" + (idx + 1);
                    autoStyles.append("<style:style style:name=\"").append(dpStyle)
                            .append("\" style:family=\"drawing-page\"><style:drawing-page-properties draw:fill=\"solid\" draw:fill-color=\"")
                            .append(toHexColor(bg)).append("\"/></style:style>");
                }
                bodyXml.append("<draw:page draw:name=\"page").append(idx + 1).append("\" draw:style-name=\"")
                        .append(dpStyle).append("\" draw:master-page-name=\"Default\">");

                for (XSLFShape shape : slide.getShapes()) {
                    Rectangle2D anchor = shape.getAnchor();
                    double sx = anchor != null ? anchor.getX() : 40.0;
                    double sy = anchor != null ? anchor.getY() : 40.0;
                    double sw = anchor != null && anchor.getWidth() > 0 ? anchor.getWidth() : slideW - 80.0;
                    double sh = anchor != null && anchor.getHeight() > 0 ? anchor.getHeight() : 60.0;

                    if (shape instanceof XSLFTextShape ts) {
                        bodyXml.append("<draw:frame draw:style-name=\"grText\" svg:x=\"").append(ptToCm(sx))
                                .append("\" svg:y=\"").append(ptToCm(sy))
                                .append("\" svg:width=\"").append(ptToCm(sw))
                                .append("\" svg:height=\"").append(ptToCm(sh)).append("\"><draw:text-box>");
                        for (XSLFTextParagraph tp : ts.getTextParagraphs()) {
                            String txt = tp.getText();
                            if ((txt == null || txt.isBlank()) && tp.getTextRuns().isEmpty()) continue;
                            bodyXml.append("<text:p>");
                            if (tp.isBullet()) bodyXml.append("\u2022 ");
                            for (XSLFTextRun tr : tp.getTextRuns()) {
                                String raw = tr.getRawText();
                                if (raw == null || raw.isEmpty()) continue;
                                String tsName = "T" + (styleSeq++);
                                Double fs = tr.getFontSize();
                                double pt = (fs != null && fs > 0) ? fs : 14.0;
                                autoStyles.append("<style:style style:name=\"").append(tsName).append("\" style:family=\"text\"><style:text-properties fo:font-size=\"")
                                        .append(String.format(Locale.ROOT, "%.1fpt", pt)).append('"');
                                if (tr.getFontFamily() != null && !tr.getFontFamily().isBlank()) {
                                    autoStyles.append(" fo:font-family=\"").append(StructuredDocumentRenderer.escapeXml(tr.getFontFamily())).append('"');
                                }
                                if (tr.isBold()) autoStyles.append(" fo:font-weight=\"bold\"");
                                if (tr.isItalic()) autoStyles.append(" fo:font-style=\"italic\"");
                                if (tr.isUnderlined()) autoStyles.append(" style:text-underline-style=\"solid\"");
                                autoStyles.append("/></style:style>");
                                bodyXml.append("<text:span text:style-name=\"").append(tsName).append("\">")
                                        .append(StructuredDocumentRenderer.escapeXml(raw)).append("</text:span>");
                            }
                            bodyXml.append("</text:p>");
                        }
                        bodyXml.append("</draw:text-box></draw:frame>");
                    } else if (shape instanceof XSLFTable table) {
                        int numCols = Math.max(1, table.getNumberOfColumns());
                        bodyXml.append("<draw:frame svg:x=\"").append(ptToCm(sx))
                                .append("\" svg:y=\"").append(ptToCm(sy))
                                .append("\" svg:width=\"").append(ptToCm(sw))
                                .append("\" svg:height=\"").append(ptToCm(sh)).append("\"><table:table>");
                        for (int c = 0; c < numCols; c++) bodyXml.append("<table:table-column/>");
                        for (XSLFTableRow row : table.getRows()) {
                            bodyXml.append("<table:table-row>");
                            for (XSLFTableCell cell : row.getCells()) {
                                String cText = cell.getText() != null ? cell.getText() : "";
                                bodyXml.append("<table:table-cell><text:p>")
                                        .append(StructuredDocumentRenderer.escapeXml(cText)).append("</text:p></table:table-cell>");
                            }
                            bodyXml.append("</table:table-row>");
                        }
                        bodyXml.append("</table:table></draw:frame>");
                    } else if (shape instanceof XSLFPictureShape pic) {
                        try {
                            XSLFPictureData pData = pic.getPictureData();
                            if (pData != null && pData.getData() != null && pData.getData().length > 0) {
                                BufferedImage bimg = ImageIO.read(new ByteArrayInputStream(pData.getData()));
                                if (bimg != null) {
                                    byte[] pngBytes = encodeImage(bimg, "png", 95);
                                    String picPath = "Pictures/img-" + (picSeq++) + ".png";
                                    mediaEntries.put(picPath, pngBytes);
                                    bodyXml.append("<draw:frame draw:style-name=\"grImg\" svg:x=\"").append(ptToCm(sx))
                                            .append("\" svg:y=\"").append(ptToCm(sy))
                                            .append("\" svg:width=\"").append(ptToCm(sw))
                                            .append("\" svg:height=\"").append(ptToCm(sh))
                                            .append("\"><draw:image xlink:href=\"").append(picPath)
                                            .append("\" xlink:type=\"simple\" xlink:show=\"embed\" xlink:actuate=\"onLoad\"/></draw:frame>");
                                }
                            }
                        } catch (Exception ignored) {}
                    }
                }

                XSLFNotes notes = slide.getNotes();
                if (notes != null) {
                    List<String> noteParagraphs = new ArrayList<>();
                    for (XSLFShape nShapeRaw : notes.getShapes()) {
                        if (!(nShapeRaw instanceof XSLFTextShape nShape)) continue;
                        for (XSLFTextParagraph np : nShape.getTextParagraphs()) {
                            String nt = np.getText();
                            if (nt != null && !nt.isBlank() && !nt.trim().matches("^\\d+$")) {
                                noteParagraphs.add(nt.trim());
                            }
                        }
                    }
                    if (!noteParagraphs.isEmpty()) {
                        bodyXml.append("<presentation:notes><draw:frame svg:x=\"1.5cm\" svg:y=\"12cm\" svg:width=\"18cm\" svg:height=\"10cm\"><draw:text-box>");
                        for (String npTxt : noteParagraphs) {
                            bodyXml.append("<text:p>").append(StructuredDocumentRenderer.escapeXml(npTxt)).append("</text:p>");
                        }
                        bodyXml.append("</draw:text-box></draw:frame></presentation:notes>");
                    }
                }
                bodyXml.append("</draw:page>");
            }

            String wCm = ptToCm(slideW);
            String hCm = ptToCm(slideH);
            String stylesXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                    + "<office:document-styles xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                    + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" "
                    + "xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" office:version=\"1.2\">"
                    + "<office:automatic-styles><style:page-layout style:name=\"PM1\">"
                    + "<style:page-layout-properties fo:page-width=\"" + wCm + "\" fo:page-height=\"" + hCm + "\" style:print-orientation=\"landscape\"/>"
                    + "</style:page-layout></office:automatic-styles>"
                    + "<office:master-styles><style:master-page style:name=\"Default\" style:page-layout-name=\"PM1\"/></office:master-styles>"
                    + "</office:document-styles>";

            String contentXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                    + "<office:document-content xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                    + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" "
                    + "xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" "
                    + "xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" "
                    + "xmlns:draw=\"urn:oasis:names:tc:opendocument:xmlns:drawing:1.0\" "
                    + "xmlns:presentation=\"urn:oasis:names:tc:opendocument:xmlns:presentation:1.0\" "
                    + "xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" "
                    + "xmlns:svg=\"urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0\" "
                    + "xmlns:xlink=\"http://www.w3.org/1999/xlink\" office:version=\"1.2\">"
                    + "<office:automatic-styles>" + autoStyles + "</office:automatic-styles>"
                    + "<office:body><office:presentation>" + bodyXml + "</office:presentation></office:body></office:document-content>";

            StringBuilder manifest = new StringBuilder();
            manifest.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                    .append("<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.2\">\n")
                    .append("  <manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.2\" manifest:media-type=\"application/vnd.oasis.opendocument.presentation\"/>\n")
                    .append("  <manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\n")
                    .append("  <manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/>\n");
            for (String picEntry : mediaEntries.keySet()) {
                manifest.append("  <manifest:file-entry manifest:full-path=\"").append(StructuredDocumentRenderer.escapeXml(picEntry))
                        .append("\" manifest:media-type=\"image/png\"/>\n");
            }
            manifest.append("</manifest:manifest>\n");

            byte[] mimeBytes = "application/vnd.oasis.opendocument.presentation".getBytes(StandardCharsets.US_ASCII);
            try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
                ZipEntry mimeEntry = new ZipEntry("mimetype");
                mimeEntry.setMethod(ZipEntry.STORED);
                mimeEntry.setSize(mimeBytes.length);
                mimeEntry.setCompressedSize(mimeBytes.length);
                java.util.zip.CRC32 crc = new java.util.zip.CRC32();
                crc.update(mimeBytes);
                mimeEntry.setCrc(crc.getValue());
                zos.putNextEntry(mimeEntry);
                zos.write(mimeBytes);
                zos.closeEntry();

                writeOdpEntry(zos, "META-INF/manifest.xml", manifest.toString().getBytes(StandardCharsets.UTF_8));
                writeOdpEntry(zos, "styles.xml", stylesXml.getBytes(StandardCharsets.UTF_8));
                writeOdpEntry(zos, "content.xml", contentXml.getBytes(StandardCharsets.UTF_8));
                for (Map.Entry<String, byte[]> img : mediaEntries.entrySet()) {
                    writeOdpEntry(zos, img.getKey(), img.getValue());
                }
            }
        }
    }

    public static StructuredDocument deckToStructuredDocument(SlideDeck deck, ConversionOptions options) throws Exception {
        List<SlidePage> selected = selectSlides(deck, options);
        List<StructuredDocument.DocBlock> blocks = new ArrayList<>();
        boolean keepImages = options == null || options.isKeepImages();

        for (int idx = 0; idx < selected.size(); idx++) {
            SlidePage page = selected.get(idx);
            boolean needPageBreak = idx > 0;
            boolean emittedHeading = false;

            for (SlideElement el : page.elements()) {
                if (el instanceof SlideTextBox tb && tb.paragraphs() != null) {
                    for (SlideParagraph sp : tb.paragraphs()) {
                        if (sp.runs() == null || sp.runs().isEmpty()) continue;
                        List<StructuredDocument.StyledRun> runs = new ArrayList<>();
                        float maxPt = 0f;
                        for (SlideRun sr : sp.runs()) {
                            if (sr.text() == null || sr.text().isEmpty()) continue;
                            float sz = sr.fontSizePt() > 0 ? sr.fontSizePt() : 11f;
                            maxPt = Math.max(maxPt, sz);
                            String hex = sr.color() != null ? String.format("%02x%02x%02x", sr.color().getRed(), sr.color().getGreen(), sr.color().getBlue()) : null;
                            runs.add(new StructuredDocument.StyledRun(sr.text(), sr.bold(), sr.italic(), sr.underline(), false, false, null, Math.min(20f, Math.max(9f, sz)), hex, sr.fontFamily(), null));
                        }
                        if (!runs.isEmpty()) {
                            int heading = (!emittedHeading && !sp.bullet()) ? 1 : (maxPt >= 18f && !sp.bullet() ? 2 : 0);
                            emittedHeading = true;
                            blocks.add(new StructuredDocument.ParagraphBlock(runs, heading, sp.bullet(), false, 0, sp.indentLevel(), sp.align() != null ? sp.align() : "left", false, needPageBreak));
                            needPageBreak = false;
                        }
                    }
                } else if (el instanceof SlideTable st && st.rows() != null && !st.rows().isEmpty()) {
                    List<List<String>> rows = new ArrayList<>();
                    for (List<SlideTableCell> row : st.rows()) {
                        List<String> cells = new ArrayList<>();
                        for (SlideTableCell cell : row) cells.add(cell.text() != null ? cell.text() : "");
                        rows.add(cells);
                    }
                    blocks.add(new StructuredDocument.TableBlock(rows));
                    needPageBreak = false;
                } else if (keepImages && el instanceof SlidePicture pic && pic.image() != null) {
                    byte[] png = encodeImage(pic.image(), "png", 95);
                    blocks.add(new StructuredDocument.ImageBlock(png, "image/png", pic.w(), pic.h(), "center"));
                    needPageBreak = false;
                }
            }

            if (page.notesLines() != null && !page.notesLines().isEmpty()) {
                for (String nLine : page.notesLines()) {
                    if (nLine == null || nLine.isBlank()) continue;
                    blocks.add(new StructuredDocument.ParagraphBlock(
                            List.of(new StructuredDocument.StyledRun("Speaker Notes: " + nLine.trim(), false, true, false, 10.5f)),
                            0, false, "left", needPageBreak
                    ));
                    needPageBreak = false;
                }
            }
        }
        return new StructuredDocument(StructuredDocument.Metadata.EMPTY, blocks);
    }

    private static String ptToCm(double pt) {
        return String.format(Locale.ROOT, "%.3fcm", pt * 2.54 / 72.0);
    }

    private static String toHexColor(Color c) {
        return String.format(Locale.ROOT, "#%02x%02x%02x", c.getRed(), c.getGreen(), c.getBlue());
    }

    private static void writeOdpEntry(ZipOutputStream zos, String name, byte[] data) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(data);
        zos.closeEntry();
    }
}
