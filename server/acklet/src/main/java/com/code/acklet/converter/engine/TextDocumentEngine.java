package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.PageRangeParser;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.graphics.state.RenderingMode;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.util.LittleEndian;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFGroupShape;
import org.apache.poi.xslf.usermodel.XSLFPictureShape;
import org.apache.poi.xslf.usermodel.XSLFShape;
import org.apache.poi.xslf.usermodel.XSLFSimpleShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTable;
import org.apache.poi.xslf.usermodel.XSLFTableCell;
import org.apache.poi.xslf.usermodel.XSLFTableRow;
import org.apache.poi.xslf.usermodel.XSLFTextParagraph;
import org.apache.poi.xslf.usermodel.XSLFTextRun;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.ParagraphAlignment;
import org.apache.poi.xwpf.usermodel.UnderlinePatterns;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFPicture;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.imageio.ImageIO;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

@Slf4j
@Component
public class TextDocumentEngine implements ConversionEngine {

    private static final Set<String> DOCX_FAMILY_TARGETS = Set.of("pdf", "docx", "odt", "rtf", "txt", "md", "html");
    private static final float PAGE_MARGIN = 54.0f;
    private static final float BASE_FONT_SIZE = 11.0f;
    private static final float BASE_LEADING = 15.0f;

    private record StyledRun(String text, boolean bold, boolean italic, boolean underline, float fontSizePt) {}

    private record DocParagraph(
            List<StyledRun> runs,
            int headingLevel,
            boolean isListItem,
            String align,
            boolean pageBreakBefore
    ) {
        String plainText() {
            StringBuilder sb = new StringBuilder();
            for (StyledRun r : runs) {
                sb.append(r.text());
            }
            return sb.toString();
        }
    }

    private record DocTable(List<List<String>> rows) {}

    private record DocImage(byte[] imageBytes, String mimeType, double widthPt, double heightPt, String align) {}

    private sealed interface DocBlock permits ParagraphBlock, TableBlock, ImageBlock {}

    private record ParagraphBlock(DocParagraph paragraph) implements DocBlock {}

    private record TableBlock(DocTable table) implements DocBlock {}

    private record ImageBlock(DocImage image) implements DocBlock {}

    @Override
    public String getName() {
        return "text-engine";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase(Locale.ROOT).trim();
        String out = outputType.toLowerCase(Locale.ROOT).trim();
        if (in.equals(out)) return false;

        if ("docx".equals(in) || "doc".equals(in) || "odt".equals(in) || "rtf".equals(in)) {
            return DOCX_FAMILY_TARGETS.contains(out);
        }
        return ("txt".equals(in) && ("pdf".equals(out) || "docx".equals(out) || "html".equals(out) || "md".equals(out)))
                || ("md".equals(in) && ("pdf".equals(out) || "docx".equals(out) || "html".equals(out) || "txt".equals(out)))
                || ("html".equals(in) && ("txt".equals(out) || "md".equals(out) || "pdf".equals(out)))
                || (("csv".equals(in) || "tsv".equals(in)) && "pdf".equals(out))
                || ("pptx".equals(in) && ("pdf".equals(out) || "txt".equals(out) || "odt".equals(out)));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase(Locale.ROOT).trim();
        String out = outExt.toLowerCase(Locale.ROOT).trim();

        if (listener != null) listener.onProgress(20);

        if ("docx".equals(in) || "doc".equals(in) || "odt".equals(in) || "rtf".equals(in)) {
            convertStructuredOfficeDocument(source, target, in, out, listener);
            if (listener != null) listener.onProgress(100);
            return;
        }

        if ("pptx".equals(in)) {
            if ("pdf".equals(out)) {
                convertPptxToPdf(source, target, options);
            } else if ("odt".equals(out)) {
                List<DocBlock> blocks = readPptxBlocks(source, options);
                if (blocks.isEmpty()) {
                    throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't read enough content from this file to convert it.");
                }
                writeBlocksToOdt(blocks, target);
            } else if ("txt".equals(out)) {
                convertPptxToTxt(source, target, options);
            } else {
                throw new ConversionException("UNSUPPORTED_PAIR: Unsupported presentation conversion pair: " + in + " -> " + out);
            }
            if (listener != null) listener.onProgress(100);
            return;
        }

        if (("csv".equals(in) || "tsv".equals(in)) && "pdf".equals(out)) {
            convertDelimitedToPdf(source, target, "tsv".equals(in) ? '\t' : ',');
            if (listener != null) listener.onProgress(100);
            return;
        }

        if ("pdf".equals(out)) {
            if ("html".equals(in)) {
                convertHtmlToPdf(source, target);
            } else {
                convertTextToPdf(source, target);
            }
        } else if ("docx".equals(out)) {
            convertTextToDocx(source, target);
        } else if ("html".equals(out)) {
            convertTextToHtml(source, target);
        } else if ("md".equals(out)) {
            convertTextToMd(source, target, in);
        } else if ("txt".equals(out)) {
            convertTextToTxt(source, target, in);
        } else {
            throw new ConversionException("UNSUPPORTED_PAIR: Unsupported text conversion pair: " + in + " -> " + out);
        }

        if (listener != null) listener.onProgress(100);
    }

    private void convertStructuredOfficeDocument(Path source, Path target, String in, String out, ProgressListener listener) throws Exception {
        if ("doc".equals(in) && "docx".equals(out)) {
            byte[] header = readHeaderBytes(source, 8);
            if (isZipHeader(header)) {
                Files.copy(source, target, StandardCopyOption.REPLACE_EXISTING);
                if (listener != null) listener.onProgress(95);
                return;
            }
            if (isOle2Header(header) && convertDocWithNativeTextutil(source, target)) {
                if (listener != null) listener.onProgress(95);
                return;
            }
        }

        List<DocBlock> blocks = switch (in) {
            case "docx" -> readDocxBlocks(source);
            case "doc" -> readDocBlocks(source);
            case "odt" -> readOdtBlocks(source);
            case "rtf" -> readRtfBlocks(source);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported input format: " + in);
        };

        if (listener != null) listener.onProgress(55);

        String baseName = source.getFileName().toString();
        if (baseName.contains(".")) {
            baseName = baseName.substring(0, baseName.lastIndexOf('.'));
        }

        switch (out) {
            case "pdf" -> writeBlocksToPdf(blocks, target);
            case "odt" -> writeBlocksToOdt(blocks, target);
            case "rtf" -> writeBlocksToRtf(blocks, target);
            case "docx" -> writeBlocksToDocx(blocks, target);
            case "html" -> writeBlocksToHtml(blocks, baseName, target);
            case "md" -> writeBlocksToMd(blocks, target);
            case "txt" -> writeBlocksToTxt(blocks, source, in, target);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported target format: " + out);
        }
    }

    // -------------------------------------------------------------------------
    // Structured Readers (DOCX, ODT, RTF -> List<DocBlock>)
    // -------------------------------------------------------------------------

    private List<DocBlock> readDocxBlocks(Path source) throws IOException {
        List<DocBlock> blocks = new ArrayList<>();
        try (InputStream is = Files.newInputStream(source);
             XWPFDocument docx = new XWPFDocument(is)) {
            for (IBodyElement elem : docx.getBodyElements()) {
                if (elem instanceof XWPFParagraph p) {
                    int headingLevel = resolveDocxHeadingLevel(p);
                    boolean pageBreak = p.isPageBreak();
                    boolean isList = p.getNumID() != null;
                    String align = resolveAlignment(p.getAlignment());

                    List<StyledRun> runs = new ArrayList<>();
                    List<DocImage> paragraphImages = new ArrayList<>();
                    for (XWPFRun run : p.getRuns()) {
                        if (!run.getCTR().getBrList().isEmpty() && runs.isEmpty()) {
                            pageBreak = true;
                        }
                        String text = run.text();
                        if (text != null && !text.isEmpty()) {
                            Double fs = run.getFontSizeAsDouble();
                            float sizePt = (fs != null && fs > 0)
                                    ? fs.floatValue()
                                    : defaultSizeForHeading(headingLevel);
                            runs.add(new StyledRun(
                                    text,
                                    run.isBold() || headingLevel > 0,
                                    run.isItalic(),
                                    run.getUnderline() != null && run.getUnderline() != UnderlinePatterns.NONE,
                                    sizePt
                            ));
                        }
                        for (XWPFPicture pic : run.getEmbeddedPictures()) {
                            try {
                                var picData = pic.getPictureData();
                                if (picData == null || picData.getData() == null || picData.getData().length == 0) continue;
                                double widthPt = 0;
                                double heightPt = 0;
                                try {
                                    var ext = pic.getCTPicture().getSpPr().getXfrm().getExt();
                                    if (ext != null) {
                                        widthPt = ext.getCx() / 12700.0;
                                        heightPt = ext.getCy() / 12700.0;
                                    }
                                } catch (Exception ignored) {}
                                if (widthPt <= 0 || heightPt <= 0) {
                                    BufferedImage bi = ImageIO.read(new ByteArrayInputStream(picData.getData()));
                                    if (bi != null && bi.getWidth() > 0 && bi.getHeight() > 0) {
                                        widthPt = bi.getWidth() * 0.75;
                                        heightPt = bi.getHeight() * 0.75;
                                    }
                                }
                                String mime = picData.getPackagePart() != null && picData.getPackagePart().getContentType() != null
                                        ? picData.getPackagePart().getContentType()
                                        : "image/png";
                                paragraphImages.add(new DocImage(picData.getData(), mime, widthPt, heightPt, align));
                            } catch (Exception ignored) {}
                        }
                    }

                    if (runs.isEmpty() && paragraphImages.isEmpty()) {
                        String fallbackText = p.getText();
                        if (fallbackText != null && !fallbackText.isEmpty()) {
                            runs.add(new StyledRun(fallbackText, headingLevel > 0, false, false, defaultSizeForHeading(headingLevel)));
                        }
                    }

                    if (!runs.isEmpty() || paragraphImages.isEmpty()) {
                        blocks.add(new ParagraphBlock(new DocParagraph(runs, headingLevel, isList, align, pageBreak)));
                    }
                    for (DocImage img : paragraphImages) {
                        blocks.add(new ImageBlock(img));
                    }
                } else if (elem instanceof XWPFTable table) {
                    List<List<String>> rows = new ArrayList<>();
                    for (XWPFTableRow row : table.getRows()) {
                        List<String> cells = new ArrayList<>();
                        for (XWPFTableCell cell : row.getTableCells()) {
                            String txt = cell.getText();
                            cells.add(txt != null ? txt.trim() : "");
                        }
                        if (!cells.isEmpty()) {
                            rows.add(cells);
                        }
                    }
                    if (!rows.isEmpty()) {
                        blocks.add(new TableBlock(new DocTable(rows)));
                    }
                }
            }
        }
        return blocks;
    }

    private int resolveDocxHeadingLevel(XWPFParagraph p) {
        String style = p.getStyle();
        if (style == null) return 0;
        String lower = style.toLowerCase(Locale.ROOT);
        if (lower.contains("title") || lower.equals("heading1") || lower.equals("heading 1")) return 1;
        if (lower.equals("heading2") || lower.equals("heading 2")) return 2;
        if (lower.startsWith("heading")) return 3;
        return 0;
    }

    private float defaultSizeForHeading(int headingLevel) {
        return switch (headingLevel) {
            case 1 -> 17.0f;
            case 2 -> 14.0f;
            case 3 -> 12.5f;
            default -> BASE_FONT_SIZE;
        };
    }

    private String resolveAlignment(ParagraphAlignment alignment) {
        if (alignment == null) return "left";
        return switch (alignment) {
            case CENTER -> "center";
            case RIGHT -> "right";
            case BOTH, DISTRIBUTE -> "justify";
            default -> "left";
        };
    }

    private List<DocBlock> readOdtBlocks(Path source) throws Exception {
        byte[] contentXmlBytes = null;
        boolean hasWordDocXml = false;
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(source))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("content.xml".equals(entry.getName())) {
                    contentXmlBytes = zis.readAllBytes();
                    break;
                }
                if ("word/document.xml".equals(entry.getName())) {
                    hasWordDocXml = true;
                }
            }
        }
        if (contentXmlBytes == null || contentXmlBytes.length == 0) {
            if (hasWordDocXml) {
                return readDocxBlocks(source);
            }
            throw new ConversionException("CORRUPTED_FILE: OpenDocument content.xml is missing.");
        }

        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        DocumentBuilder builder = dbf.newDocumentBuilder();
        Document xmlDoc = builder.parse(new ByteArrayInputStream(contentXmlBytes));

        List<DocBlock> blocks = new ArrayList<>();
        NodeList bodyList = xmlDoc.getElementsByTagName("*");
        Element officeText = null;
        for (int i = 0; i < bodyList.getLength(); i++) {
            Node n = bodyList.item(i);
            if (n instanceof Element el && "text".equals(el.getLocalName())
                    && el.getParentNode() instanceof Element parent && "body".equals(parent.getLocalName())) {
                officeText = el;
                break;
            }
        }

        if (officeText == null) return blocks;
        collectOdtChildren(officeText, blocks, false);
        return blocks;
    }

    private void collectOdtChildren(Element container, List<DocBlock> blocks, boolean inList) {
        NodeList children = container.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (!(node instanceof Element el)) continue;
            String local = el.getLocalName();
            if ("h".equals(local)) {
                int level = 1;
                String lvlAttr = el.getAttribute("text:outline-level");
                if (lvlAttr != null && !lvlAttr.isBlank()) {
                    try {
                        level = Math.max(1, Math.min(3, Integer.parseInt(lvlAttr.trim())));
                    } catch (NumberFormatException ignored) {}
                }
                String txt = normalizeXmlText(el.getTextContent());
                if (!txt.isEmpty()) {
                    blocks.add(new ParagraphBlock(new DocParagraph(
                            List.of(new StyledRun(txt, true, false, false, defaultSizeForHeading(level))),
                            level, false, "left", false
                    )));
                }
            } else if ("p".equals(local)) {
                String txt = normalizeXmlText(el.getTextContent());
                List<StyledRun> runs = txt.isEmpty()
                        ? List.of()
                        : List.of(new StyledRun(txt, false, false, false, BASE_FONT_SIZE));
                blocks.add(new ParagraphBlock(new DocParagraph(runs, 0, inList, "left", false)));
            } else if ("list".equals(local) || "list-item".equals(local)) {
                collectOdtChildren(el, blocks, true);
            } else if ("table".equals(local)) {
                List<List<String>> rows = new ArrayList<>();
                NodeList rowNodes = el.getChildNodes();
                for (int r = 0; r < rowNodes.getLength(); r++) {
                    if (rowNodes.item(r) instanceof Element rowEl && "table-row".equals(rowEl.getLocalName())) {
                        List<String> cells = new ArrayList<>();
                        NodeList cellNodes = rowEl.getChildNodes();
                        for (int c = 0; c < cellNodes.getLength(); c++) {
                            if (cellNodes.item(c) instanceof Element cellEl && "table-cell".equals(cellEl.getLocalName())) {
                                cells.add(normalizeXmlText(cellEl.getTextContent()));
                            }
                        }
                        if (!cells.isEmpty()) {
                            rows.add(cells);
                        }
                    }
                }
                if (!rows.isEmpty()) {
                    blocks.add(new TableBlock(new DocTable(rows)));
                }
            }
        }
    }

    private String normalizeXmlText(String raw) {
        return raw == null ? "" : raw.replace('\u00A0', ' ').replaceAll("\\s+", " ").trim();
    }

    private List<DocBlock> readRtfBlocks(Path source) throws IOException {
        String rtf = Files.readString(source, StandardCharsets.ISO_8859_1);
        List<DocBlock> blocks = new ArrayList<>();
        StringBuilder currentPara = new StringBuilder();
        List<String> currentRowCells = new ArrayList<>();
        List<List<String>> tableRows = new ArrayList<>();
        boolean inTable = false;

        // Track group depth for header/destination skipping (fonttbl, colortbl, stylesheet, info, pict, \* ...)
        int skipDepth = -1;
        int depth = 0;
        int len = rtf.length();

        for (int i = 0; i < len; i++) {
            char ch = rtf.charAt(i);
            if (ch == '{') {
                depth++;
                if (skipDepth == -1) {
                    String ahead = rtf.substring(i + 1, Math.min(len, i + 24));
                    if (ahead.startsWith("\\*") || ahead.startsWith("\\fonttbl") || ahead.startsWith("\\colortbl")
                            || ahead.startsWith("\\stylesheet") || ahead.startsWith("\\info")
                            || ahead.startsWith("\\pict") || ahead.startsWith("\\object")
                            || ahead.startsWith("\\header") || ahead.startsWith("\\footer")) {
                        skipDepth = depth;
                    }
                }
                continue;
            }
            if (ch == '}') {
                if (depth == skipDepth) {
                    skipDepth = -1;
                }
                depth = Math.max(0, depth - 1);
                continue;
            }
            if (skipDepth != -1) {
                continue;
            }
            if (ch == '\r' || ch == '\n') {
                continue;
            }
            if (ch == '\\' && i + 1 < len) {
                char next = rtf.charAt(i + 1);
                if (next == '\\' || next == '{' || next == '}') {
                    currentPara.append(next);
                    i++;
                    continue;
                }
                if (next == '\'' && i + 3 < len) {
                    String hex = rtf.substring(i + 2, i + 4);
                    try {
                        int code = Integer.parseInt(hex, 16);
                        currentPara.append((char) code);
                    } catch (NumberFormatException ignored) {}
                    i += 3;
                    continue;
                }
                if (next == '~') {
                    currentPara.append(' ');
                    i++;
                    continue;
                }
                if (next == '-' || next == '_') {
                    currentPara.append('-');
                    i++;
                    continue;
                }
                Matcher m = Pattern.compile("^\\\\([a-zA-Z]+)(-?\\d+)? ?").matcher(rtf.substring(i));
                if (m.find()) {
                    String word = m.group(1);
                    String param = m.group(2);
                    i += m.group(0).length() - 1;
                    switch (word) {
                        case "par", "line" -> {
                            if (inTable) {
                                currentPara.append(' ');
                            } else {
                                flushRtfParagraph(currentPara, blocks);
                            }
                        }
                        case "tab" -> currentPara.append("    ");
                        case "emdash" -> currentPara.append("--");
                        case "endash" -> currentPara.append("-");
                        case "bullet" -> currentPara.append("* ");
                        case "lquote", "rquote" -> currentPara.append('\'');
                        case "ldblquote", "rdblquote" -> currentPara.append('"');
                        case "trowd", "intbl" -> {
                            if (!inTable && currentPara.length() > 0) {
                                flushRtfParagraph(currentPara, blocks);
                            }
                            inTable = true;
                        }
                        case "cell" -> {
                            currentRowCells.add(currentPara.toString().trim());
                            currentPara.setLength(0);
                        }
                        case "row" -> {
                            if (!currentRowCells.isEmpty()) {
                                tableRows.add(new ArrayList<>(currentRowCells));
                                currentRowCells.clear();
                            }
                            inTable = false;
                        }
                        case "pard" -> {
                            if (inTable && !currentRowCells.isEmpty()) {
                                tableRows.add(new ArrayList<>(currentRowCells));
                                currentRowCells.clear();
                                inTable = false;
                            }
                            if (!tableRows.isEmpty()) {
                                blocks.add(new TableBlock(new DocTable(new ArrayList<>(tableRows))));
                                tableRows.clear();
                            }
                        }
                        case "u" -> {
                            if (param != null) {
                                try {
                                    int cp = Integer.parseInt(param);
                                    if (cp < 0) cp += 65536;
                                    currentPara.append((char) cp);
                                    if (i + 1 < len && rtf.charAt(i + 1) == '?') {
                                        i++;
                                    }
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        default -> {}
                    }
                    continue;
                }
            }
            currentPara.append(ch);
        }

        if (!currentRowCells.isEmpty()) {
            tableRows.add(currentRowCells);
        }
        if (!tableRows.isEmpty()) {
            blocks.add(new TableBlock(new DocTable(tableRows)));
        }
        flushRtfParagraph(currentPara, blocks);
        return blocks;
    }

    private void flushRtfParagraph(StringBuilder currentPara, List<DocBlock> blocks) {
        String text = currentPara.toString().replaceAll("\\s+", " ").trim();
        currentPara.setLength(0);
        if (!text.isEmpty()) {
            blocks.add(new ParagraphBlock(new DocParagraph(
                    List.of(new StyledRun(text, false, false, false, BASE_FONT_SIZE)),
                    0, false, "left", false
            )));
        }
    }

    // -------------------------------------------------------------------------
    // Legacy .doc Reader (OOXML / RTF / HTML / macOS textutil / Pure-Java OLE2)
    // -------------------------------------------------------------------------

    private byte[] readHeaderBytes(Path source, int count) throws IOException {
        try (InputStream is = Files.newInputStream(source)) {
            return is.readNBytes(count);
        }
    }

    private boolean isZipHeader(byte[] h) {
        return h != null && h.length >= 4 && h[0] == 0x50 && h[1] == 0x4B && h[2] == 0x03 && h[3] == 0x04;
    }

    private boolean isOle2Header(byte[] h) {
        return h != null && h.length >= 8
                && (h[0] & 0xFF) == 0xD0 && (h[1] & 0xFF) == 0xCF
                && (h[2] & 0xFF) == 0x11 && (h[3] & 0xFF) == 0xE0;
    }

    private boolean isRtfHeader(byte[] h) {
        if (h == null || h.length < 5) return false;
        String s = new String(h, 0, 5, StandardCharsets.US_ASCII);
        return s.startsWith("{\\rtf");
    }

    private boolean isHtmlPrefix(Path source) {
        try (InputStream is = Files.newInputStream(source)) {
            String prefix = new String(is.readNBytes(256), StandardCharsets.UTF_8).trim().toLowerCase(Locale.ROOT);
            return prefix.startsWith("<!doctype html") || prefix.startsWith("<html")
                    || prefix.startsWith("<body") || prefix.contains("<html");
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean convertDocWithNativeTextutil(Path source, Path targetDocx) {
        Path textutil = Path.of("/usr/bin/textutil");
        if (!Files.isExecutable(textutil)) {
            return false;
        }
        try {
            ProcessBuilder pb = new ProcessBuilder(
                    textutil.toString(),
                    "-convert", "docx",
                    "-output", targetDocx.toAbsolutePath().toString(),
                    source.toAbsolutePath().toString()
            );
            pb.redirectErrorStream(true);
            Process proc = pb.start();
            boolean finished = proc.waitFor(25, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                return false;
            }
            if (proc.exitValue() == 0 && Files.exists(targetDocx) && Files.size(targetDocx) > 0) {
                byte[] outHdr = readHeaderBytes(targetDocx, 4);
                if (isZipHeader(outHdr)) {
                    normalizeDocxOpcCoreProps(targetDocx);
                    return true;
                }
            }
        } catch (Exception e) {
            log.debug("textutil .doc conversion skipped/failed: {}", e.getMessage());
        }
        return false;
    }

    /**
     * Ensures docProps/core.xml (when emitted by macOS textutil without xsi:type on dcterms dates)
     * complies with strict OPC core-properties validation in Apache POI / Word.
     */
    private void normalizeDocxOpcCoreProps(Path docxPath) throws IOException {
        Path tmp = Files.createTempFile("acklet-opc-fix-", ".docx");
        boolean updated = false;
        try {
            try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(docxPath));
                 ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(tmp))) {
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    byte[] data = zis.readAllBytes();
                    if ("docProps/core.xml".equals(entry.getName())) {
                        String xml = new String(data, StandardCharsets.UTF_8);
                        if ((xml.contains("dcterms:created") || xml.contains("dcterms:modified"))
                                && !xml.contains("xsi:type")) {
                            if (!xml.contains("xmlns:xsi=")) {
                                xml = xml.replaceFirst(
                                        "<cp:coreProperties\\b",
                                        "<cp:coreProperties xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\""
                                );
                            }
                            xml = xml.replaceAll("<dcterms:created(?=[\\s>])", "<dcterms:created xsi:type=\"dcterms:W3CDTF\"");
                            xml = xml.replaceAll("<dcterms:modified(?=[\\s>])", "<dcterms:modified xsi:type=\"dcterms:W3CDTF\"");
                            data = xml.getBytes(StandardCharsets.UTF_8);
                            updated = true;
                        }
                    }
                    ZipEntry outEntry = new ZipEntry(entry.getName());
                    zos.putNextEntry(outEntry);
                    zos.write(data);
                    zos.closeEntry();
                }
            }
            if (updated) {
                Files.move(tmp, docxPath, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private List<DocBlock> readDocBlocks(Path source) throws Exception {
        byte[] header = readHeaderBytes(source, 8);
        if (isZipHeader(header)) {
            return readDocxBlocks(source);
        }
        if (isRtfHeader(header)) {
            return readRtfBlocks(source);
        }
        if (isHtmlPrefix(source)) {
            return readHtmlBlocks(source);
        }
        if (isOle2Header(header)) {
            Path tmpDocx = Files.createTempFile("acklet-doc-conv-", ".docx");
            try {
                if (convertDocWithNativeTextutil(source, tmpDocx)) {
                    try {
                        List<DocBlock> blocks = readDocxBlocks(tmpDocx);
                        if (!blocks.isEmpty()) {
                            return blocks;
                        }
                    } catch (Exception poiEx) {
                        log.debug("Falling back from textutil docx to pure-Java OLE2 reader: {}", poiEx.getMessage());
                    }
                }
            } finally {
                Files.deleteIfExists(tmpDocx);
            }
            List<DocBlock> oleBlocks = readBinaryOle2DocBlocks(source);
            if (!oleBlocks.isEmpty()) {
                return oleBlocks;
            }
            throw new ConversionException("CORRUPTED_FILE: Could not extract readable content from this legacy .doc document.");
        }

        // Plain-text / UTF-8 fallback if a text file was saved with .doc extension
        List<String> lines = Files.readAllLines(source, StandardCharsets.UTF_8);
        List<DocBlock> blocks = new ArrayList<>();
        for (String line : lines) {
            String t = line.trim();
            if (!t.isEmpty()) {
                blocks.add(new ParagraphBlock(new DocParagraph(
                        List.of(new StyledRun(t, false, false, false, BASE_FONT_SIZE)),
                        0, false, "left", false
                )));
            }
        }
        return blocks;
    }

    private List<DocBlock> readHtmlBlocks(Path source) throws IOException {
        String html = Files.readString(source, StandardCharsets.UTF_8);
        List<DocBlock> blocks = new ArrayList<>();
        String body = html.replaceAll("(?s)<style.*?</style>", "")
                .replaceAll("(?s)<script.*?</script>", "");

        Pattern blockPat = Pattern.compile("(?is)<(h[1-3]|p|li|tr)[^>]*>(.*?)</\\1>");
        Matcher m = blockPat.matcher(body);
        List<List<String>> pendingTable = new ArrayList<>();

        while (m.find()) {
            String tag = m.group(1).toLowerCase(Locale.ROOT);
            String inner = m.group(2);
            if ("tr".equals(tag)) {
                List<String> cells = new ArrayList<>();
                Matcher cm = Pattern.compile("(?is)<(?:td|th)[^>]*>(.*?)</(?:td|th)>").matcher(inner);
                while (cm.find()) {
                    cells.add(stripHtmlEntities(cm.group(1).replaceAll("<[^>]+>", " ")).replaceAll("\\s+", " ").trim());
                }
                if (!cells.isEmpty()) pendingTable.add(cells);
                continue;
            }
            if (!pendingTable.isEmpty()) {
                blocks.add(new TableBlock(new DocTable(new ArrayList<>(pendingTable))));
                pendingTable.clear();
            }
            String txt = stripHtmlEntities(inner.replaceAll("(?i)<br\\s*/?>", "\n").replaceAll("<[^>]+>", " "))
                    .replaceAll("[ \\t\\x0B\\f\\r]+", " ").trim();
            if (!txt.isEmpty()) {
                int heading = tag.startsWith("h") ? Character.getNumericValue(tag.charAt(1)) : 0;
                boolean listItem = "li".equals(tag);
                float fontSize = defaultSizeForHeading(heading);
                blocks.add(new ParagraphBlock(new DocParagraph(
                        List.of(new StyledRun(txt, heading > 0, false, false, fontSize)),
                        heading, listItem, "left", false
                )));
            }
        }
        if (!pendingTable.isEmpty()) {
            blocks.add(new TableBlock(new DocTable(pendingTable)));
        }
        return blocks;
    }

    private String stripHtmlEntities(String s) {
        return s.replace("&nbsp;", " ")
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'");
    }

    private List<DocBlock> readBinaryOle2DocBlocks(Path source) {
        List<DocBlock> blocks = new ArrayList<>();
        try (InputStream is = Files.newInputStream(source);
             POIFSFileSystem fs = new POIFSFileSystem(is)) {
            var root = fs.getRoot();
            if (!root.hasEntry("WordDocument")) {
                return blocks;
            }
            byte[] wordDoc;
            try (InputStream wdis = fs.createDocumentInputStream("WordDocument")) {
                wordDoc = wdis.readAllBytes();
            }
            if (wordDoc.length < 100) return blocks;

            int flags = LittleEndian.getUShort(wordDoc, 0x000A);
            String tableName = ((flags & 0x0200) != 0) ? "1Table" : "0Table";
            int fcMin = wordDoc.length > 0x001C ? LittleEndian.getInt(wordDoc, 0x0018) : 0;
            int fcMac = wordDoc.length > 0x0020 ? LittleEndian.getInt(wordDoc, 0x001C) : 0;
            int fcClx = wordDoc.length > 0x01AA ? LittleEndian.getInt(wordDoc, 0x01A2) : 0;
            int lcbClx = wordDoc.length > 0x01AE ? LittleEndian.getInt(wordDoc, 0x01A6) : 0;

            StringBuilder extracted = new StringBuilder();
            if (lcbClx > 0 && root.hasEntry(tableName)) {
                byte[] tableBytes;
                try (InputStream tis = fs.createDocumentInputStream(tableName)) {
                    tableBytes = tis.readAllBytes();
                }
                extracted.append(extractWordTextFromPieceTable(wordDoc, tableBytes, fcClx, lcbClx));
            }
            if (extracted.isEmpty() && fcMin >= 0 && fcMac > fcMin && fcMac <= wordDoc.length) {
                extracted.append(new String(wordDoc, fcMin, fcMac - fcMin, StandardCharsets.ISO_8859_1));
            }

            appendOle2TextAsBlocks(extracted.toString(), blocks);

            for (String picStream : List.of("Pictures", "Data")) {
                if (root.hasEntry(picStream)) {
                    try (InputStream pis = fs.createDocumentInputStream(picStream)) {
                        extractEmbeddedImagesFromStream(pis.readAllBytes(), blocks);
                    } catch (Exception ignored) {}
                }
            }
        } catch (Exception e) {
            log.debug("Binary OLE2 .doc parsing failed: {}", e.getMessage());
        }
        return blocks;
    }

    private String extractWordTextFromPieceTable(byte[] wordDoc, byte[] tableBytes, int fcClx, int lcbClx) {
        if (fcClx < 0 || fcClx + lcbClx > tableBytes.length) return "";
        int pos = fcClx;
        int end = fcClx + lcbClx;
        while (pos < end && tableBytes[pos] == 1) {
            if (pos + 3 > end) return "";
            int grpprlLen = LittleEndian.getUShort(tableBytes, pos + 1);
            pos += 3 + grpprlLen;
        }
        if (pos + 5 > end || tableBytes[pos] != 2) return "";
        int pcdtSize = LittleEndian.getInt(tableBytes, pos + 1);
        int plcStart = pos + 5;
        if (pcdtSize <= 4 || plcStart + pcdtSize > tableBytes.length) return "";

        int n = (pcdtSize - 4) / 12;
        if (n <= 0) return "";
        int[] cps = new int[n + 1];
        for (int i = 0; i <= n; i++) {
            cps[i] = LittleEndian.getInt(tableBytes, plcStart + i * 4);
        }

        int pcdBase = plcStart + (n + 1) * 4;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) {
            int charCount = cps[i + 1] - cps[i];
            if (charCount <= 0) continue;
            int pcdOffset = pcdBase + i * 8;
            if (pcdOffset + 8 > tableBytes.length) break;
            int fcRaw = LittleEndian.getInt(tableBytes, pcdOffset + 2);
            boolean compressed = (fcRaw & 0x40000000) != 0;
            int fc = fcRaw & ~0x40000000;
            if (compressed) {
                int byteStart = fc / 2;
                int byteLen = Math.min(charCount, Math.max(0, wordDoc.length - byteStart));
                if (byteStart >= 0 && byteLen > 0) {
                    sb.append(new String(wordDoc, byteStart, byteLen, StandardCharsets.ISO_8859_1));
                }
            } else {
                int byteLen = Math.min(charCount * 2, Math.max(0, wordDoc.length - fc));
                if (fc >= 0 && byteLen > 1) {
                    sb.append(new String(wordDoc, fc, byteLen & ~1, StandardCharsets.UTF_16LE));
                }
            }
        }
        return sb.toString();
    }

    private void appendOle2TextAsBlocks(String raw, List<DocBlock> blocks) {
        if (raw == null || raw.isBlank()) return;
        String[] paragraphs = raw.split("\\r\\n?|\\n");
        List<List<String>> pendingTable = new ArrayList<>();
        boolean inFieldCode = false;

        for (String p : paragraphs) {
            StringBuilder clean = new StringBuilder();
            for (int i = 0; i < p.length(); i++) {
                char c = p.charAt(i);
                if (c == '\u0013') { inFieldCode = true; continue; }
                if (c == '\u0014') { inFieldCode = false; continue; }
                if (c == '\u0015') { inFieldCode = false; continue; }
                if (inFieldCode) continue;
                if (c == '\u0007' || c == '\t' || c >= 32) {
                    clean.append(c);
                }
            }
            String line = clean.toString();
            if (line.indexOf('\u0007') >= 0) {
                String[] rawCells = line.split("\\u0007", -1);
                List<String> cells = new ArrayList<>();
                for (int i = 0; i < rawCells.length; i++) {
                    String cellTxt = rawCells[i].trim();
                    if (i == rawCells.length - 1 && cellTxt.isEmpty()) continue;
                    cells.add(cellTxt);
                }
                if (cells.size() >= 2) {
                    pendingTable.add(cells);
                    continue;
                }
                line = String.join(" ", cells);
            }
            if (!pendingTable.isEmpty()) {
                blocks.add(new TableBlock(new DocTable(new ArrayList<>(pendingTable))));
                pendingTable.clear();
            }
            String trimmed = line.replace("\u0007", "").trim();
            if (!trimmed.isEmpty()) {
                boolean heading = blocks.isEmpty() && trimmed.length() < 90;
                blocks.add(new ParagraphBlock(new DocParagraph(
                        List.of(new StyledRun(trimmed, heading, false, false, heading ? 16.0f : BASE_FONT_SIZE)),
                        heading ? 1 : 0, false, "left", false
                )));
            }
        }
        if (!pendingTable.isEmpty()) {
            blocks.add(new TableBlock(new DocTable(pendingTable)));
        }
    }

    private void extractEmbeddedImagesFromStream(byte[] data, List<DocBlock> blocks) {
        if (data == null || data.length < 16) return;
        for (int i = 0; i < data.length - 8; i++) {
            boolean isPng = (data[i] & 0xFF) == 0x89 && data[i + 1] == 0x50 && data[i + 2] == 0x4E && data[i + 3] == 0x47;
            if (isPng) {
                for (int j = i + 8; j <= data.length - 12; j++) {
                    if (data[j] == 0x49 && data[j + 1] == 0x45 && data[j + 2] == 0x4E && data[j + 3] == 0x44) {
                        int end = Math.min(data.length, j + 8);
                        byte[] imgBytes = java.util.Arrays.copyOfRange(data, i, end);
                        try {
                            BufferedImage bi = ImageIO.read(new ByteArrayInputStream(imgBytes));
                            if (bi != null && bi.getWidth() > 4 && bi.getHeight() > 4) {
                                blocks.add(new ImageBlock(new DocImage(imgBytes, "image/png", bi.getWidth() * 0.75, bi.getHeight() * 0.75, "center")));
                            }
                        } catch (Exception ignored) {}
                        i = end;
                        break;
                    }
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // Structured Writers (List<DocBlock> -> PDF / ODT / RTF / DOCX / HTML / MD / TXT)
    // -------------------------------------------------------------------------

    private void writeBlocksToPdf(List<DocBlock> blocks, Path target) throws IOException {
        writeBlocksToPdfWithSize(blocks, target, PDRectangle.LETTER);
    }

    private void writeBlocksToPdfWithSize(List<DocBlock> blocks, Path target, PDRectangle pageSize) throws IOException {
        try (PDDocument document = new PDDocument()) {
            PDFont regularFont = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDFont boldFont = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDFont italicFont = new PDType1Font(Standard14Fonts.FontName.HELVETICA_OBLIQUE);
            PDFont boldItalicFont = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD_OBLIQUE);

            float pageWidth = pageSize.getWidth();
            float pageHeight = pageSize.getHeight();
            float printableWidth = pageWidth - (2 * PAGE_MARGIN);

            PdfPageCursor cursor = new PdfPageCursor(document, pageSize, pageHeight - PAGE_MARGIN);
            cursor.openNewPage();

            try {
                for (DocBlock block : blocks) {
                    if (block instanceof ParagraphBlock pb) {
                        DocParagraph para = pb.paragraph();
                        if (para.pageBreakBefore() && cursor.y < pageHeight - PAGE_MARGIN - 5) {
                            cursor.openNewPage();
                        }
                        String plain = para.plainText();
                        if (plain.isBlank()) {
                            cursor.y -= BASE_LEADING * 0.5f;
                            if (cursor.y < PAGE_MARGIN + BASE_LEADING) {
                                cursor.openNewPage();
                            }
                            continue;
                        }

                        if (para.headingLevel() > 0 && cursor.y < pageHeight - PAGE_MARGIN - 10) {
                            cursor.y -= 6.0f;
                        }

                        List<List<StyledRun>> lines = layoutRunsIntoLines(
                                para,
                                regularFont, boldFont, italicFont, boldItalicFont,
                                printableWidth - (para.isListItem() ? 14.0f : 0.0f)
                        );

                        for (int li = 0; li < lines.size(); li++) {
                            List<StyledRun> lineRuns = lines.get(li);
                            float maxLineFontSize = BASE_FONT_SIZE;
                            float lineTotalWidth = 0f;
                            for (StyledRun sr : lineRuns) {
                                maxLineFontSize = Math.max(maxLineFontSize, sr.fontSizePt());
                                PDFont f = pickFont(sr, regularFont, boldFont, italicFont, boldItalicFont);
                                lineTotalWidth += f.getStringWidth(sanitizeForType1(sr.text())) / 1000f * sr.fontSizePt();
                            }
                            float lineStep = Math.max(BASE_LEADING, maxLineFontSize * 1.35f);

                            if (cursor.y < PAGE_MARGIN + lineStep) {
                                cursor.openNewPage();
                            }

                            float startX = PAGE_MARGIN + (para.isListItem() ? 14.0f : 0.0f);
                            if ("center".equals(para.align())) {
                                startX = Math.max(PAGE_MARGIN, (pageWidth - lineTotalWidth) / 2.0f);
                            } else if ("right".equals(para.align())) {
                                startX = Math.max(PAGE_MARGIN, pageWidth - PAGE_MARGIN - lineTotalWidth);
                            }

                            if (para.isListItem() && li == 0) {
                                cursor.stream.setFont(regularFont, BASE_FONT_SIZE);
                                cursor.stream.setNonStrokingColor(Color.DARK_GRAY);
                                cursor.stream.beginText();
                                cursor.stream.newLineAtOffset(PAGE_MARGIN + 2.0f, cursor.y);
                                cursor.stream.showText("-");
                                cursor.stream.endText();
                            }

                            float drawX = startX;
                            for (StyledRun sr : lineRuns) {
                                PDFont f = pickFont(sr, regularFont, boldFont, italicFont, boldItalicFont);
                                String safe = sanitizeForType1(sr.text());
                                if (safe.isEmpty()) continue;

                                cursor.stream.setFont(f, sr.fontSizePt());
                                cursor.stream.setNonStrokingColor(Color.BLACK);
                                cursor.stream.beginText();
                                cursor.stream.newLineAtOffset(drawX, cursor.y);
                                cursor.stream.showText(safe);
                                cursor.stream.endText();

                                float w = f.getStringWidth(safe) / 1000f * sr.fontSizePt();
                                if (sr.underline() && !safe.isBlank()) {
                                    cursor.stream.setStrokingColor(Color.BLACK);
                                    cursor.stream.setLineWidth(0.5f);
                                    cursor.stream.moveTo(drawX, cursor.y - 1.5f);
                                    cursor.stream.lineTo(drawX + w, cursor.y - 1.5f);
                                    cursor.stream.stroke();
                                }
                                drawX += w;
                            }
                            cursor.y -= lineStep;
                        }
                        cursor.y -= (para.headingLevel() > 0 ? 5.0f : 4.0f);
                    } else if (block instanceof TableBlock tb) {
                        drawTableToPdf(tb.table(), cursor, regularFont, boldFont, printableWidth, pageHeight);
                    } else if (block instanceof ImageBlock ib) {
                        drawImageToPdf(document, ib.image(), cursor, printableWidth, pageWidth, pageHeight);
                    }
                }
            } finally {
                cursor.closeCurrentStream();
            }

            document.save(target.toFile());
        }
    }

    private void drawTableToPdf(
            DocTable table,
            PdfPageCursor cursor,
            PDFont regularFont,
            PDFont boldFont,
            float printableWidth,
            float pageHeight
    ) throws IOException {
        List<List<String>> rows = table.rows();
        if (rows.isEmpty()) return;

        int colCount = rows.stream().mapToInt(List::size).max().orElse(1);
        float colWidth = printableWidth / Math.max(1, colCount);
        float cellPadding = 5.0f;
        float fontSize = 9.5f;
        float rowLineHeight = 13.0f;

        cursor.y -= 4.0f;
        for (int rIdx = 0; rIdx < rows.size(); rIdx++) {
            List<String> row = rows.get(rIdx);
            PDFont cellFont = rIdx == 0 ? boldFont : regularFont;
            List<List<String>> wrappedCells = new ArrayList<>();
            int maxLines = 1;
            for (int cIdx = 0; cIdx < colCount; cIdx++) {
                String val = cIdx < row.size() ? row.get(cIdx) : "";
                List<String> lines = wrapLines(List.of(val), cellFont, fontSize, Math.max(24f, colWidth - (2 * cellPadding)));
                if (lines.isEmpty()) lines = List.of("");
                maxLines = Math.max(maxLines, lines.size());
                wrappedCells.add(lines);
            }

            float rowHeight = (maxLines * rowLineHeight) + (2 * cellPadding);
            if (cursor.y - rowHeight < PAGE_MARGIN) {
                cursor.openNewPage();
            }

            float topY = cursor.y;
            float bottomY = topY - rowHeight;

            if (rIdx == 0) {
                cursor.stream.setNonStrokingColor(new Color(241, 245, 249));
                cursor.stream.addRect(PAGE_MARGIN, bottomY, printableWidth, rowHeight);
                cursor.stream.fill();
            }

            cursor.stream.setStrokingColor(new Color(203, 213, 225));
            cursor.stream.setLineWidth(0.6f);
            cursor.stream.addRect(PAGE_MARGIN, bottomY, printableWidth, rowHeight);
            cursor.stream.stroke();

            for (int cIdx = 0; cIdx < colCount; cIdx++) {
                float cellX = PAGE_MARGIN + (cIdx * colWidth);
                if (cIdx > 0) {
                    cursor.stream.moveTo(cellX, bottomY);
                    cursor.stream.lineTo(cellX, topY);
                    cursor.stream.stroke();
                }

                List<String> lines = wrappedCells.get(cIdx);
                float textY = topY - cellPadding - fontSize;
                cursor.stream.setNonStrokingColor(Color.BLACK);
                cursor.stream.setFont(cellFont, fontSize);
                for (String line : lines) {
                    String safe = sanitizeForType1(line);
                    if (!safe.isEmpty()) {
                        cursor.stream.beginText();
                        cursor.stream.newLineAtOffset(cellX + cellPadding, textY);
                        cursor.stream.showText(safe);
                        cursor.stream.endText();
                    }
                    textY -= rowLineHeight;
                }
            }

            cursor.y = bottomY;
        }
        cursor.y -= 8.0f;
    }

    private void drawImageToPdf(
            PDDocument document,
            DocImage img,
            PdfPageCursor cursor,
            float printableWidth,
            float pageWidth,
            float pageHeight
    ) throws IOException {
        if (img.imageBytes() == null || img.imageBytes().length == 0) return;

        PDImageXObject pdImg;
        try {
            pdImg = PDImageXObject.createFromByteArray(document, img.imageBytes(), "embedded");
        } catch (Exception e) {
            BufferedImage bi = ImageIO.read(new ByteArrayInputStream(img.imageBytes()));
            if (bi == null) return;
            pdImg = LosslessFactory.createFromImage(document, bi);
        }

        double rawW = img.widthPt() > 0 ? img.widthPt() : pdImg.getWidth() * 0.75;
        double rawH = img.heightPt() > 0 ? img.heightPt() : pdImg.getHeight() * 0.75;
        float maxH = pageHeight - (2 * PAGE_MARGIN);
        double scale = Math.min(1.0, Math.min(printableWidth / Math.max(1.0, rawW), maxH / Math.max(1.0, rawH)));
        float drawW = Math.max(16f, (float) (rawW * scale));
        float drawH = Math.max(16f, (float) (rawH * scale));

        if (cursor.y - drawH < PAGE_MARGIN) {
            cursor.openNewPage();
        }

        float drawX = PAGE_MARGIN;
        if ("center".equals(img.align())) {
            drawX = Math.max(PAGE_MARGIN, (pageWidth - drawW) / 2.0f);
        } else if ("right".equals(img.align())) {
            drawX = Math.max(PAGE_MARGIN, pageWidth - PAGE_MARGIN - drawW);
        }

        float bottomY = cursor.y - drawH;
        cursor.stream.drawImage(pdImg, drawX, bottomY, drawW, drawH);
        cursor.y = bottomY - 8.0f;
    }

    private PDFont pickFont(StyledRun sr, PDFont regular, PDFont bold, PDFont italic, PDFont boldItalic) {
        if (sr.bold() && sr.italic()) return boldItalic;
        if (sr.bold()) return bold;
        if (sr.italic()) return italic;
        return regular;
    }

    private List<List<StyledRun>> layoutRunsIntoLines(
            DocParagraph para,
            PDFont regular,
            PDFont bold,
            PDFont italic,
            PDFont boldItalic,
            float maxWidth
    ) throws IOException {
        List<List<StyledRun>> lines = new ArrayList<>();
        List<StyledRun> currentLine = new ArrayList<>();
        float currentWidth = 0f;

        for (StyledRun run : para.runs()) {
            PDFont font = pickFont(run, regular, bold, italic, boldItalic);
            String[] segments = run.text().split("(?<=\\s)|(?=\\s)");
            for (String seg : segments) {
                if (seg.isEmpty()) continue;
                String safe = sanitizeForType1(seg);
                float segWidth = font.getStringWidth(safe) / 1000f * run.fontSizePt();

                if (currentWidth + segWidth > maxWidth && !currentLine.isEmpty() && !seg.isBlank()) {
                    lines.add(currentLine);
                    currentLine = new ArrayList<>();
                    currentWidth = 0f;
                }
                if (currentLine.isEmpty() && seg.isBlank()) {
                    continue;
                }
                currentLine.add(new StyledRun(seg, run.bold(), run.italic(), run.underline(), run.fontSizePt()));
                currentWidth += segWidth;
            }
        }
        if (!currentLine.isEmpty()) {
            lines.add(currentLine);
        }
        return lines;
    }

    private static final class PdfPageCursor {
        private final PDDocument document;
        private final PDRectangle pageSize;
        private final float topY;
        private PDPageContentStream stream;
        private float y;

        PdfPageCursor(PDDocument document, PDRectangle pageSize, float topY) {
            this.document = document;
            this.pageSize = pageSize;
            this.topY = topY;
            this.y = topY;
        }

        void openNewPage() throws IOException {
            closeCurrentStream();
            PDPage page = new PDPage(pageSize);
            document.addPage(page);
            stream = new PDPageContentStream(document, page);
            y = topY;
        }

        void closeCurrentStream() throws IOException {
            if (stream != null) {
                stream.close();
                stream = null;
            }
        }
    }

    private void writeBlocksToOdt(List<DocBlock> blocks, Path target) throws IOException {
        StringBuilder contentXml = new StringBuilder();
        contentXml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<office:document-content xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" ")
                .append("xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" ")
                .append("xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" ")
                .append("xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" ")
                .append("xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" ")
                .append("office:version=\"1.3\">\n")
                .append("  <office:automatic-styles>\n")
                .append("    <style:style style:name=\"TBold\" style:family=\"text\"><style:text-properties fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"TItalic\" style:family=\"text\"><style:text-properties fo:font-style=\"italic\"/></style:style>\n")
                .append("    <style:style style:name=\"TBoldItalic\" style:family=\"text\"><style:text-properties fo:font-weight=\"bold\" fo:font-style=\"italic\"/></style:style>\n")
                .append("    <style:style style:name=\"H1\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"17pt\" fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"H2\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"14pt\" fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"H3\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"12pt\" fo:font-weight=\"bold\"/></style:style>\n")
                .append("  </office:automatic-styles>\n")
                .append("  <office:body>\n    <office:text>\n");

        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                DocParagraph para = pb.paragraph();
                StringBuilder inner = new StringBuilder();
                if (para.isListItem()) {
                    inner.append("\u2022 ");
                }
                for (StyledRun sr : para.runs()) {
                    String esc = escapeXml(sr.text());
                    if (para.headingLevel() > 0) {
                        inner.append(esc);
                    } else if (sr.bold() && sr.italic()) {
                        inner.append("<text:span text:style-name=\"TBoldItalic\">").append(esc).append("</text:span>");
                    } else if (sr.bold()) {
                        inner.append("<text:span text:style-name=\"TBold\">").append(esc).append("</text:span>");
                    } else if (sr.italic()) {
                        inner.append("<text:span text:style-name=\"TItalic\">").append(esc).append("</text:span>");
                    } else {
                        inner.append(esc);
                    }
                }
                if (para.headingLevel() > 0) {
                    int lvl = Math.max(1, Math.min(3, para.headingLevel()));
                    contentXml.append("      <text:h text:style-name=\"H").append(lvl)
                            .append("\" text:outline-level=\"").append(lvl).append("\">")
                            .append(inner).append("</text:h>\n");
                } else {
                    contentXml.append("      <text:p>").append(inner).append("</text:p>\n");
                }
            } else if (block instanceof TableBlock tb) {
                List<List<String>> rows = tb.table().rows();
                int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                contentXml.append("      <table:table>\n");
                contentXml.append("        <table:table-column table:number-columns-repeated=\"").append(cols).append("\"/>\n");
                for (List<String> row : rows) {
                    contentXml.append("        <table:table-row>\n");
                    for (int c = 0; c < cols; c++) {
                        String val = c < row.size() ? row.get(c) : "";
                        contentXml.append("          <table:table-cell office:value-type=\"string\"><text:p>")
                                .append(escapeXml(val))
                                .append("</text:p></table:table-cell>\n");
                    }
                    contentXml.append("        </table:table-row>\n");
                }
                contentXml.append("      </table:table>\n");
            }
        }
        contentXml.append("    </office:text>\n  </office:body>\n</office:document-content>");

        String stylesXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<office:document-styles xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" office:version=\"1.3\">\n"
                + "  <office:styles><style:style style:name=\"Standard\" style:family=\"paragraph\"/></office:styles>\n"
                + "</office:document-styles>";

        String manifestXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.3\">\n"
                + "  <manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.3\" manifest:media-type=\"application/vnd.oasis.opendocument.text\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\n"
                + "</manifest:manifest>";

        byte[] mimetypeBytes = "application/vnd.oasis.opendocument.text".getBytes(StandardCharsets.US_ASCII);

        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
            ZipEntry mimeEntry = new ZipEntry("mimetype");
            mimeEntry.setMethod(ZipEntry.STORED);
            mimeEntry.setSize(mimetypeBytes.length);
            CRC32 crc = new CRC32();
            crc.update(mimetypeBytes);
            mimeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimeEntry);
            zos.write(mimetypeBytes);
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("META-INF/manifest.xml"));
            zos.write(manifestXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("styles.xml"));
            zos.write(stylesXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("content.xml"));
            zos.write(contentXml.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
    }

    private void writeBlocksToRtf(List<DocBlock> blocks, Path target) throws IOException {
        StringBuilder rtf = new StringBuilder();
        rtf.append("{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1\n")
                .append("{\\fonttbl{\\f0\\fswiss\\fcharset0 Helvetica;}}\n")
                .append("\\viewkind4\\pard\\f0\\fs22\n");

        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                DocParagraph para = pb.paragraph();
                if (para.pageBreakBefore()) {
                    rtf.append("\\page ");
                }
                String alignCmd = switch (para.align()) {
                    case "center" -> "\\qc";
                    case "right" -> "\\qr";
                    case "justify" -> "\\qj";
                    default -> "\\ql";
                };
                rtf.append("\\pard").append(alignCmd);
                if (para.isListItem()) {
                    rtf.append("\\li360 \\u8226? ");
                }
                for (StyledRun sr : para.runs()) {
                    int halfPts = Math.max(14, Math.round(sr.fontSizePt() * 2.0f));
                    rtf.append("{");
                    if (sr.bold()) rtf.append("\\b");
                    if (sr.italic()) rtf.append("\\i");
                    if (sr.underline()) rtf.append("\\ul");
                    rtf.append("\\fs").append(halfPts).append(' ');
                    appendRtfEscaped(rtf, sr.text());
                    rtf.append("}");
                }
                rtf.append("\\par\n");
            } else if (block instanceof TableBlock tb) {
                List<List<String>> rows = tb.table().rows();
                int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                int colTwips = Math.max(1440, 9360 / Math.max(1, cols));
                for (List<String> row : rows) {
                    rtf.append("\\trowd\\trgaph108");
                    for (int c = 1; c <= cols; c++) {
                        rtf.append("\\cellx").append(c * colTwips);
                    }
                    rtf.append("\n");
                    for (int c = 0; c < cols; c++) {
                        String val = c < row.size() ? row.get(c) : "";
                        rtf.append("\\pard\\intbl ");
                        appendRtfEscaped(rtf, val);
                        rtf.append("\\cell\n");
                    }
                    rtf.append("\\row\n");
                }
                rtf.append("\\pard\\par\n");
            }
        }
        rtf.append("}");
        Files.writeString(target, rtf.toString(), StandardCharsets.UTF_8);
    }

    private void appendRtfEscaped(StringBuilder sb, String text) {
        if (text == null) return;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\\') {
                sb.append("\\\\");
            } else if (c == '{') {
                sb.append("\\{");
            } else if (c == '}') {
                sb.append("\\}");
            } else if (c == '\t') {
                sb.append("\\tab ");
            } else if (c == '\n') {
                sb.append("\\line ");
            } else if (c > 127) {
                sb.append("\\u").append((int) c).append('?');
            } else {
                sb.append(c);
            }
        }
    }

    private void writeBlocksToDocx(List<DocBlock> blocks, Path target) throws IOException {
        try (XWPFDocument docx = new XWPFDocument();
             OutputStream out = Files.newOutputStream(target)) {
            for (DocBlock block : blocks) {
                if (block instanceof ParagraphBlock pb) {
                    DocParagraph para = pb.paragraph();
                    XWPFParagraph p = docx.createParagraph();
                    if (para.pageBreakBefore()) {
                        p.setPageBreak(true);
                    }
                    if ("center".equals(para.align())) p.setAlignment(ParagraphAlignment.CENTER);
                    else if ("right".equals(para.align())) p.setAlignment(ParagraphAlignment.RIGHT);
                    else if ("justify".equals(para.align())) p.setAlignment(ParagraphAlignment.BOTH);

                    if (para.isListItem()) {
                        XWPFRun bulletRun = p.createRun();
                        bulletRun.setText("\u2022 ");
                        bulletRun.setFontFamily("Calibri");
                        bulletRun.setFontSize(11);
                    }
                    for (StyledRun sr : para.runs()) {
                        XWPFRun r = p.createRun();
                        r.setText(sr.text());
                        r.setBold(sr.bold());
                        r.setItalic(sr.italic());
                        if (sr.underline()) r.setUnderline(UnderlinePatterns.SINGLE);
                        r.setFontFamily("Calibri");
                        r.setFontSize(Math.round(sr.fontSizePt()));
                    }
                } else if (block instanceof TableBlock tb) {
                    List<List<String>> rows = tb.table().rows();
                    int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                    XWPFTable table = docx.createTable(rows.size(), cols);
                    for (int r = 0; r < rows.size(); r++) {
                        List<String> rowVals = rows.get(r);
                        XWPFTableRow tableRow = table.getRow(r);
                        for (int c = 0; c < cols; c++) {
                            String val = c < rowVals.size() ? rowVals.get(c) : "";
                            tableRow.getCell(c).setText(val);
                        }
                    }
                }
            }
            docx.write(out);
        }
    }

    private void writeBlocksToHtml(List<DocBlock> blocks, String baseName, Path target) throws IOException {
        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
                .append("  <meta charset=\"utf-8\">\n")
                .append("  <title>").append(escapeHtml(baseName)).append("</title>\n")
                .append("</head>\n<body>\n");

        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                DocParagraph para = pb.paragraph();
                String text = para.plainText();
                if (text.isBlank()) continue;
                if (para.headingLevel() > 0) {
                    int lvl = Math.max(1, Math.min(3, para.headingLevel()));
                    html.append("  <h").append(lvl).append(">").append(escapeHtml(text))
                            .append("</h").append(lvl).append(">\n");
                } else if (para.isListItem()) {
                    html.append("  <p>&bull; ").append(escapeHtml(text)).append("</p>\n");
                } else {
                    html.append("  <p>").append(escapeHtml(text)).append("</p>\n");
                }
            } else if (block instanceof TableBlock tb) {
                html.append("  <table border=\"1\" cellpadding=\"6\" cellspacing=\"0\">\n");
                for (List<String> row : tb.table().rows()) {
                    html.append("    <tr>");
                    for (String cell : row) {
                        html.append("<td>").append(escapeHtml(cell)).append("</td>");
                    }
                    html.append("</tr>\n");
                }
                html.append("  </table>\n");
            } else if (block instanceof ImageBlock ib) {
                DocImage img = ib.image();
                String b64 = Base64.getEncoder().encodeToString(img.imageBytes());
                html.append("  <p><img src=\"data:").append(escapeHtml(img.mimeType()))
                        .append(";base64,").append(b64)
                        .append("\" style=\"max-width:100%;height:auto;\" alt=\"Embedded document image\" /></p>\n");
            }
        }
        html.append("</body>\n</html>\n");
        Files.writeString(target, html.toString(), StandardCharsets.UTF_8);
    }

    private void writeBlocksToMd(List<DocBlock> blocks, Path target) throws IOException {
        StringBuilder sb = new StringBuilder();
        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                DocParagraph para = pb.paragraph();
                String text = para.plainText().trim();
                if (text.isEmpty()) continue;
                if (para.headingLevel() > 0) {
                    sb.append("#".repeat(Math.min(3, para.headingLevel()))).append(' ').append(text).append("\n\n");
                } else if (para.isListItem()) {
                    sb.append("- ").append(text).append("\n");
                } else {
                    sb.append(text).append("\n\n");
                }
            } else if (block instanceof TableBlock tb) {
                List<List<String>> rows = tb.table().rows();
                for (int r = 0; r < rows.size(); r++) {
                    sb.append("| ").append(String.join(" | ", rows.get(r))).append(" |\n");
                    if (r == 0) {
                        sb.append("| ").append("--- | ".repeat(rows.get(r).size()).trim()).append("\n");
                    }
                }
                sb.append("\n");
            }
        }
        Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
    }

    private void writeBlocksToTxt(List<DocBlock> blocks, Path source, String in, Path target) throws IOException {
        if ("docx".equals(in)) {
            convertDocxToTxt(source, target);
            return;
        }
        StringBuilder sb = new StringBuilder();
        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                String text = pb.paragraph().plainText().trim();
                if (!text.isEmpty()) {
                    sb.append(text).append("\n");
                }
            } else if (block instanceof TableBlock tb) {
                for (List<String> row : tb.table().rows()) {
                    sb.append(String.join("\t", row)).append("\n");
                }
            }
        }
        Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
    }

    // -------------------------------------------------------------------------
    // Legacy & Plain Text Helpers
    // -------------------------------------------------------------------------

    private void convertHtmlToPdf(Path source, Path target) throws IOException {
        String html = Files.readString(source, StandardCharsets.UTF_8);
        String clean = html.replaceAll("(?s)<style.*?</style>", "")
                .replaceAll("(?s)<script.*?</script>", "")
                .replaceAll("(?i)<br\\s*/?>", "\n")
                .replaceAll("(?i)</p>", "\n")
                .replaceAll("(?i)</h1>|</h2>|</h3>", "\n")
                .replaceAll("<[^>]+>", " ")
                .replaceAll("&nbsp;", " ")
                .replaceAll("&amp;", "&")
                .replaceAll("&lt;", "<")
                .replaceAll("&gt;", ">")
                .replaceAll("&quot;", "\"")
                .replaceAll("&#39;", "'")
                .replaceAll("\\s+", " ").trim();
        Path tempTxt = Files.createTempFile("html-to-pdf-", ".txt");
        try {
            Files.writeString(tempTxt, clean, StandardCharsets.UTF_8);
            convertTextToPdf(tempTxt, target);
        } finally {
            Files.deleteIfExists(tempTxt);
        }
    }

    public void convertTextToPdf(Path source, Path target) throws IOException {
        List<String> rawLines = Files.readAllLines(source, StandardCharsets.UTF_8);

        try (PDDocument document = new PDDocument()) {
            PDFont font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            float fontSize = 11.0f;
            float leading = 14.0f;
            float margin = PAGE_MARGIN;
            float pageWidth = PDRectangle.LETTER.getWidth();
            float pageHeight = PDRectangle.LETTER.getHeight();
            float printableWidth = pageWidth - (2 * margin);

            List<String> wrappedLines = wrapLines(rawLines, font, fontSize, printableWidth);

            PDPage page = new PDPage(PDRectangle.LETTER);
            document.addPage(page);

            PDPageContentStream stream = new PDPageContentStream(document, page);
            stream.setFont(font, fontSize);
            stream.beginText();
            float y = pageHeight - margin;
            stream.newLineAtOffset(margin, y);

            for (String line : wrappedLines) {
                if (y < margin + leading) {
                    stream.endText();
                    stream.close();

                    page = new PDPage(PDRectangle.LETTER);
                    document.addPage(page);
                    stream = new PDPageContentStream(document, page);
                    stream.setFont(font, fontSize);
                    stream.beginText();
                    y = pageHeight - margin;
                    stream.newLineAtOffset(margin, y);
                }

                String safeText = sanitizeForType1(line);
                stream.showText(safeText);
                stream.newLineAtOffset(0, -leading);
                y -= leading;
            }

            stream.endText();
            stream.close();

            document.save(target.toFile());
        }
    }

    public List<String> wrapLines(List<String> rawLines, PDFont font, float fontSize, float maxWidth) throws IOException {
        List<String> result = new ArrayList<>();
        for (String paragraph : rawLines) {
            String trimmed = paragraph.trim();
            if (trimmed.isEmpty()) {
                result.add("");
                continue;
            }
            String[] words = trimmed.split("\\s+");
            StringBuilder currentLine = new StringBuilder();

            for (String word : words) {
                String testLine = currentLine.length() == 0 ? word : currentLine + " " + word;
                float width = font.getStringWidth(sanitizeForType1(testLine)) / 1000f * fontSize;
                if (width > maxWidth && currentLine.length() > 0) {
                    result.add(currentLine.toString());
                    currentLine = new StringBuilder(word);
                } else {
                    currentLine = new StringBuilder(testLine);
                }
            }
            if (currentLine.length() > 0) {
                result.add(currentLine.toString());
            }
        }
        return result;
    }

    public String sanitizeForType1(String text) {
        if (text == null) return "";
        StringBuilder sb = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (c >= 32 && c <= 126) {
                sb.append(c);
            } else if (c == '\t') {
                sb.append("    ");
            } else if (c >= 160 && c <= 255) {
                sb.append(c);
            } else {
                sb.append(' ');
            }
        }
        return sb.toString();
    }

    private void convertTextToDocx(Path source, Path target) throws IOException {
        List<String> lines = Files.readAllLines(source, StandardCharsets.UTF_8);
        try (XWPFDocument docx = new XWPFDocument();
             OutputStream out = Files.newOutputStream(target)) {

            for (String line : lines) {
                XWPFParagraph p = docx.createParagraph();
                if (!line.isBlank()) {
                    XWPFRun r = p.createRun();
                    r.setFontFamily("Calibri");
                    r.setFontSize(11);
                    r.setText(line);
                }
            }
            docx.write(out);
        }
    }

    private void convertDocxToTxt(Path source, Path target) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XWPFDocument docx = new XWPFDocument(is);
             XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
            String text = extractor.getText();
            Files.writeString(target, text != null ? text : "", StandardCharsets.UTF_8);
        }
    }

    private List<XSLFSlide> resolveSelectedSlides(XMLSlideShow ppt, ConversionOptions options) {
        List<XSLFSlide> allSlides = ppt.getSlides();
        if (options == null || options.getPageRange() == null || options.getPageRange().isBlank()) {
            return allSlides;
        }
        List<Integer> pages = PageRangeParser.parse(options.getPageRange(), allSlides.size());
        if (pages.isEmpty()) {
            return allSlides;
        }
        List<XSLFSlide> selected = new ArrayList<>();
        for (int p : pages) {
            if (p >= 1 && p <= allSlides.size()) {
                selected.add(allSlides.get(p - 1));
            }
        }
        return selected.isEmpty() ? allSlides : selected;
    }

    private void collectPptxShapeBlocks(XSLFShape shape, List<DocBlock> blocks, boolean[] state) {
        // state[0] = pageBreak, state[1] = emittedHeading
        if (shape instanceof XSLFTextShape ts) {
            for (XSLFTextParagraph tp : ts.getTextParagraphs()) {
                List<StyledRun> runs = new ArrayList<>();
                for (XSLFTextRun tr : tp.getTextRuns()) {
                    String txt = tr.getRawText();
                    if (txt != null && !txt.isEmpty()) {
                        Double fs = tr.getFontSize();
                        float sizePt = (fs != null && fs > 0) ? fs.floatValue() : BASE_FONT_SIZE;
                        runs.add(new StyledRun(txt, tr.isBold(), tr.isItalic(), tr.isUnderlined(), Math.min(20f, Math.max(9f, sizePt))));
                    }
                }
                if (runs.isEmpty()) {
                    String raw = tp.getText();
                    if (raw != null && !raw.isBlank()) {
                        runs.add(new StyledRun(raw.trim(), !state[1], false, false, !state[1] ? 16.0f : BASE_FONT_SIZE));
                    }
                }
                if (!runs.isEmpty()) {
                    int headingLevel = (!state[1]) ? 1 : 0;
                    state[1] = true;
                    blocks.add(new ParagraphBlock(new DocParagraph(
                            runs, headingLevel, tp.isBullet(), "left", state[0]
                    )));
                    state[0] = false;
                }
            }
        } else if (shape instanceof XSLFTable table) {
            List<List<String>> rows = new ArrayList<>();
            for (XSLFTableRow row : table.getRows()) {
                List<String> cells = new ArrayList<>();
                for (XSLFTableCell cell : row.getCells()) {
                    String t = cell.getText();
                    cells.add(t != null ? t.trim() : "");
                }
                if (!cells.isEmpty()) {
                    rows.add(cells);
                }
            }
            if (!rows.isEmpty()) {
                blocks.add(new TableBlock(new DocTable(rows)));
                state[0] = false;
            }
        } else if (shape instanceof XSLFGroupShape group) {
            for (XSLFShape child : group.getShapes()) {
                collectPptxShapeBlocks(child, blocks, state);
            }
        } else if (shape instanceof XSLFPictureShape pic) {
            try {
                var picData = pic.getPictureData();
                if (picData != null && picData.getData() != null && picData.getData().length > 0) {
                    Rectangle2D anchor = pic.getAnchor();
                    double w = anchor != null && anchor.getWidth() > 0 ? anchor.getWidth() : 320.0;
                    double h = anchor != null && anchor.getHeight() > 0 ? anchor.getHeight() : 180.0;
                    String mime = picData.getContentType() != null ? picData.getContentType() : "image/png";
                    blocks.add(new ImageBlock(new DocImage(picData.getData(), mime, w, h, "center")));
                    state[0] = false;
                }
            } catch (Exception ignored) {}
        }
    }

    private List<DocBlock> readPptxBlocks(Path source, ConversionOptions options) throws IOException {
        List<DocBlock> blocks = new ArrayList<>();
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            List<XSLFSlide> slides = resolveSelectedSlides(ppt, options);
            for (int idx = 0; idx < slides.size(); idx++) {
                XSLFSlide slide = slides.get(idx);
                boolean[] state = new boolean[]{idx > 0, false};
                for (XSLFShape shape : slide.getShapes()) {
                    collectPptxShapeBlocks(shape, blocks, state);
                }
            }
        }
        return blocks;
    }

    private void convertPptxToPdf(Path source, Path target, ConversionOptions options) throws Exception {
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is);
             PDDocument document = new PDDocument()) {
            List<XSLFSlide> slides = resolveSelectedSlides(ppt, options);
            if (slides.isEmpty()) {
                throw new ConversionException("INSUFFICIENT_CONTENT: This presentation has no slides to convert.");
            }

            Dimension pgSize = ppt.getPageSize();
            float slideW = (pgSize != null && pgSize.getWidth() > 0) ? (float) pgSize.getWidth() : 960.0f;
            float slideH = (pgSize != null && pgSize.getHeight() > 0) ? (float) pgSize.getHeight() : 540.0f;
            PDFont font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            double scale = slides.size() > 30 ? 2.0 : 2.5;
            int imgW = Math.max(1, (int) Math.round(slideW * scale));
            int imgH = Math.max(1, (int) Math.round(slideH * scale));

            for (XSLFSlide slide : slides) {
                PDPage page = new PDPage(new PDRectangle(slideW, slideH));
                document.addPage(page);

                BufferedImage bim = new BufferedImage(imgW, imgH, BufferedImage.TYPE_INT_RGB);
                Graphics2D g = bim.createGraphics();
                boolean renderedRaster = false;
                try {
                    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
                    g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                    g.setRenderingHint(RenderingHints.KEY_ALPHA_INTERPOLATION, RenderingHints.VALUE_ALPHA_INTERPOLATION_QUALITY);
                    g.setRenderingHint(RenderingHints.KEY_COLOR_RENDERING, RenderingHints.VALUE_COLOR_RENDER_QUALITY);
                    g.setRenderingHint(RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_ON);
                    g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);

                    Color bgColor = resolveSlideBackgroundColor(slide);
                    g.setColor(bgColor != null ? bgColor : Color.WHITE);
                    g.fillRect(0, 0, imgW, imgH);
                    g.scale(scale, scale);

                    try {
                        slide.draw(g);
                        renderedRaster = true;
                    } catch (Throwable fullDrawErr) {
                        log.debug("Full slide.draw failed, using per-shape composite fallback: {}", fullDrawErr.getMessage());
                        g.setColor(bgColor != null ? bgColor : Color.WHITE);
                        g.fillRect(0, 0, Math.round(slideW), Math.round(slideH));
                        renderSlideShapesIndividually(g, slide.getShapes());
                        renderedRaster = true;
                    }
                } finally {
                    g.dispose();
                }

                if (renderedRaster) {
                    PDImageXObject pdImage = LosslessFactory.createFromImage(document, bim);
                    try (PDPageContentStream cs = new PDPageContentStream(document, page)) {
                        cs.drawImage(pdImage, 0, 0, slideW, slideH);
                        try {
                            drawSlideTextOverlay(cs, slide, slideW, slideH, font, true);
                        } catch (Throwable overlayErr) {
                            log.debug("Skipping searchable text overlay on slide due to font encoding: {}", overlayErr.getMessage());
                        }
                    }
                } else {
                    try (PDPageContentStream cs = new PDPageContentStream(document, page)) {
                        cs.setNonStrokingColor(Color.WHITE);
                        cs.addRect(0, 0, slideW, slideH);
                        cs.fill();
                        try {
                            drawSlideTextOverlay(cs, slide, slideW, slideH, font, false);
                        } catch (Throwable ignored) {}
                    }
                }
            }

            document.save(target.toFile());
        }
    }

    private Color resolveSlideBackgroundColor(XSLFSlide slide) {
        try {
            if (slide.getBackground() != null && slide.getBackground().getFillColor() != null) {
                return slide.getBackground().getFillColor();
            }
            if (slide.getSlideMaster() != null && slide.getSlideMaster().getBackground() != null
                    && slide.getSlideMaster().getBackground().getFillColor() != null) {
                return slide.getSlideMaster().getBackground().getFillColor();
            }
        } catch (Exception ignored) {}
        return Color.WHITE;
    }

    private void renderSlideShapesIndividually(Graphics2D g, List<XSLFShape> shapes) {
        if (shapes == null) return;
        for (XSLFShape shape : shapes) {
            try {
                if (shape instanceof XSLFGroupShape group) {
                    try {
                        group.draw(g, group.getAnchor());
                    } catch (Throwable groupErr) {
                        renderSlideShapesIndividually(g, group.getShapes());
                    }
                    continue;
                }
                shape.draw(g, shape.getAnchor());
            } catch (Throwable shapeErr) {
                drawSingleShapeFallback(g, shape);
            }
        }
    }

    private void drawSingleShapeFallback(Graphics2D g, XSLFShape shape) {
        try {
            if (shape instanceof XSLFPictureShape pic) {
                Rectangle2D anchor = pic.getAnchor();
                var data = pic.getPictureData();
                if (anchor != null && data != null && data.getData() != null) {
                    BufferedImage picImg = ImageIO.read(new ByteArrayInputStream(data.getData()));
                    if (picImg != null) {
                        g.drawImage(picImg,
                                (int) Math.round(anchor.getX()),
                                (int) Math.round(anchor.getY()),
                                Math.max(1, (int) Math.round(anchor.getWidth())),
                                Math.max(1, (int) Math.round(anchor.getHeight())),
                                null);
                    }
                }
            } else if (shape instanceof XSLFTable table) {
                Rectangle2D anchor = table.getAnchor();
                if (anchor == null) return;
                List<XSLFTableRow> rows = table.getRows();
                if (rows.isEmpty()) return;
                int rowCount = rows.size();
                int colCount = rows.stream().mapToInt(r -> r.getCells().size()).max().orElse(1);
                double cellW = anchor.getWidth() / Math.max(1, colCount);
                double cellH = anchor.getHeight() / Math.max(1, rowCount);
                g.setFont(new Font("SansSerif", Font.PLAIN, 11));
                for (int r = 0; r < rowCount; r++) {
                    List<XSLFTableCell> cells = rows.get(r).getCells();
                    for (int c = 0; c < colCount; c++) {
                        int x = (int) Math.round(anchor.getX() + c * cellW);
                        int y = (int) Math.round(anchor.getY() + r * cellH);
                        int w = Math.max(1, (int) Math.round(cellW));
                        int h = Math.max(1, (int) Math.round(cellH));
                        if (r == 0) {
                            g.setColor(new Color(241, 245, 249));
                            g.fillRect(x, y, w, h);
                        }
                        g.setColor(new Color(203, 213, 225));
                        g.setStroke(new BasicStroke(0.8f));
                        g.drawRect(x, y, w, h);
                        String txt = c < cells.size() && cells.get(c).getText() != null ? cells.get(c).getText().trim() : "";
                        if (!txt.isEmpty()) {
                            g.setColor(Color.DARK_GRAY);
                            g.drawString(txt, x + 5, y + Math.min(h - 4, 15));
                        }
                    }
                }
            } else if (shape instanceof XSLFTextShape ts) {
                Rectangle2D anchor = ts.getAnchor();
                if (anchor == null) return;
                try {
                    if (ts.getFillColor() != null) {
                        g.setColor(ts.getFillColor());
                        g.fillRect((int) anchor.getX(), (int) anchor.getY(),
                                Math.max(1, (int) anchor.getWidth()), Math.max(1, (int) anchor.getHeight()));
                    }
                } catch (Exception ignored) {}
                int y = (int) Math.round(anchor.getY() + 18);
                int maxY = (int) Math.round(anchor.getY() + anchor.getHeight());
                int x = (int) Math.round(anchor.getX() + 6);
                for (XSLFTextParagraph tp : ts.getTextParagraphs()) {
                    String t = tp.getText();
                    if (t == null || t.isBlank()) continue;
                    g.setColor(new Color(15, 23, 42));
                    g.setFont(new Font("SansSerif", Font.PLAIN, 13));
                    g.drawString(t.trim(), x, y);
                    y += 18;
                    if (y > maxY) break;
                }
            } else if (shape instanceof XSLFSimpleShape simple) {
                Rectangle2D anchor = simple.getAnchor();
                if (anchor != null && simple.getFillColor() != null) {
                    g.setColor(simple.getFillColor());
                    g.fillRect((int) anchor.getX(), (int) anchor.getY(),
                            Math.max(1, (int) anchor.getWidth()), Math.max(1, (int) anchor.getHeight()));
                }
            }
        } catch (Throwable ignored) {}
    }

    private void drawSlideTextOverlay(PDPageContentStream cs, XSLFSlide slide, float slideW, float slideH, PDFont font, boolean invisibleOverlay) throws IOException {
        cs.setRenderingMode(invisibleOverlay ? RenderingMode.NEITHER : RenderingMode.FILL);
        cs.setNonStrokingColor(Color.BLACK);
        float[] fallbackY = new float[]{slideH - 42.0f};
        drawSlideShapesTextOverlay(cs, slide.getShapes(), slideW, slideH, font, fallbackY);
        cs.setRenderingMode(RenderingMode.FILL);
    }

    private void drawSlideShapesTextOverlay(PDPageContentStream cs, List<XSLFShape> shapes, float slideW, float slideH, PDFont font, float[] fallbackY) throws IOException {
        if (shapes == null) return;
        for (XSLFShape shape : shapes) {
            if (shape instanceof XSLFGroupShape group) {
                drawSlideShapesTextOverlay(cs, group.getShapes(), slideW, slideH, font, fallbackY);
            } else if (shape instanceof XSLFTextShape ts) {
                Rectangle2D anchor = ts.getAnchor();
                float x = (anchor != null) ? (float) anchor.getX() : 36.0f;
                float y = (anchor != null) ? (slideH - (float) anchor.getY() - 14.0f) : fallbackY[0];
                for (XSLFTextParagraph tp : ts.getTextParagraphs()) {
                    String safe = sanitizeForType1(tp.getText() != null ? tp.getText().trim() : "");
                    if (!safe.isEmpty()) {
                        float drawY = Math.max(16.0f, Math.min(slideH - 16.0f, y));
                        float drawX = Math.max(16.0f, Math.min(slideW - 24.0f, x));
                        cs.setFont(font, 11.0f);
                        cs.beginText();
                        cs.newLineAtOffset(drawX, drawY);
                        cs.showText(safe);
                        cs.endText();
                        y -= 15.0f;
                        fallbackY[0] -= 15.0f;
                    }
                }
            } else if (shape instanceof XSLFTable table) {
                Rectangle2D anchor = table.getAnchor();
                float x = (anchor != null) ? (float) anchor.getX() : 36.0f;
                float y = (anchor != null) ? (slideH - (float) anchor.getY() - 14.0f) : fallbackY[0];
                for (XSLFTableRow row : table.getRows()) {
                    StringBuilder rowTxt = new StringBuilder();
                    for (XSLFTableCell cell : row.getCells()) {
                        String ct = cell.getText();
                        if (ct != null && !ct.isBlank()) {
                            if (rowTxt.length() > 0) rowTxt.append(" | ");
                            rowTxt.append(ct.trim());
                        }
                    }
                    String safe = sanitizeForType1(rowTxt.toString());
                    if (!safe.isEmpty()) {
                        float drawY = Math.max(16.0f, Math.min(slideH - 16.0f, y));
                        float drawX = Math.max(16.0f, Math.min(slideW - 24.0f, x));
                        cs.setFont(font, 10.0f);
                        cs.beginText();
                        cs.newLineAtOffset(drawX, drawY);
                        cs.showText(safe);
                        cs.endText();
                        y -= 14.0f;
                        fallbackY[0] -= 14.0f;
                    }
                }
            }
        }
    }

    private void convertDelimitedToPdf(Path source, Path target, char delimiter) throws Exception {
        String raw = Files.readString(source, StandardCharsets.UTF_8);
        if (raw.startsWith("\uFEFF")) {
            raw = raw.substring(1);
        }
        String[] lines = raw.split("\\r?\\n");
        List<List<String>> rows = new ArrayList<>();
        int maxCols = 0;

        for (String line : lines) {
            if (line.trim().isEmpty()) continue;
            List<String> cells = splitCsvLine(line, delimiter);
            if (!cells.isEmpty()) {
                maxCols = Math.max(maxCols, cells.size());
                rows.add(cells);
            }
        }

        if (rows.isEmpty()) {
            throw new ConversionException("NO_TABLE_FOUND: We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
        }

        PDRectangle pageSize = maxCols > 5
                ? new PDRectangle(PDRectangle.LETTER.getHeight(), PDRectangle.LETTER.getWidth())
                : PDRectangle.LETTER;

        String title = source.getFileName().toString();
        if (title.contains(".")) title = title.substring(0, title.lastIndexOf('.'));

        List<DocBlock> blocks = List.of(
                new ParagraphBlock(new DocParagraph(
                        List.of(new StyledRun(title, true, false, false, 14.0f)),
                        2, false, "left", false
                )),
                new TableBlock(new DocTable(rows))
        );
        writeBlocksToPdfWithSize(blocks, target, pageSize);
    }

    private List<String> splitCsvLine(String line, char delimiter) {
        List<String> cells = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;

        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cur.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (c == delimiter && !inQuotes) {
                cells.add(cur.toString().trim());
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        cells.add(cur.toString().trim());
        return cells;
    }

    private void appendPptxTxt(List<XSLFShape> shapes, StringBuilder sb) {
        if (shapes == null) return;
        for (XSLFShape shape : shapes) {
            if (shape instanceof XSLFTextShape ts) {
                String t = ts.getText();
                if (t != null && !t.isBlank()) {
                    sb.append(t.trim()).append("\n");
                }
            } else if (shape instanceof XSLFTable table) {
                for (XSLFTableRow row : table.getRows()) {
                    List<String> cells = new ArrayList<>();
                    for (XSLFTableCell cell : row.getCells()) {
                        String ct = cell.getText();
                        cells.add(ct != null ? ct.trim() : "");
                    }
                    sb.append(String.join("\t", cells)).append("\n");
                }
            } else if (shape instanceof XSLFGroupShape group) {
                appendPptxTxt(group.getShapes(), sb);
            }
        }
    }

    private void convertPptxToTxt(Path source, Path target, ConversionOptions options) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            StringBuilder sb = new StringBuilder();
            for (XSLFSlide slide : resolveSelectedSlides(ppt, options)) {
                appendPptxTxt(slide.getShapes(), sb);
                sb.append("\n");
            }
            Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
        }
    }

    private void convertTextToHtml(Path source, Path target) throws IOException {
        List<String> lines = Files.readAllLines(source, StandardCharsets.UTF_8);
        String fileName = source.getFileName().toString();
        String baseName = fileName.contains(".") ? fileName.substring(0, fileName.lastIndexOf('.')) : fileName;

        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
                .append("  <meta charset=\"utf-8\">\n")
                .append("  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n")
                .append("  <title>").append(escapeHtml(baseName)).append("</title>\n")
                .append("</head>\n<body>\n");

        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            if (trimmed.startsWith("# ")) {
                html.append("  <h1>").append(escapeHtml(trimmed.substring(2))).append("</h1>\n");
            } else if (trimmed.startsWith("## ")) {
                html.append("  <h2>").append(escapeHtml(trimmed.substring(3))).append("</h2>\n");
            } else if (trimmed.startsWith("### ")) {
                html.append("  <h3>").append(escapeHtml(trimmed.substring(4))).append("</h3>\n");
            } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                html.append("  <ul><li>").append(escapeHtml(trimmed.substring(2))).append("</li></ul>\n");
            } else {
                html.append("  <p>").append(escapeHtml(trimmed)).append("</p>\n");
            }
        }
        html.append("</body>\n</html>\n");

        Files.writeString(target, html.toString(), StandardCharsets.UTF_8);
    }

    private void convertTextToMd(Path source, Path target, String inExt) throws IOException {
        if ("html".equals(inExt)) {
            String html = Files.readString(source, StandardCharsets.UTF_8);
            String clean = html.replaceAll("(?s)<style.*?</style>", "")
                    .replaceAll("(?s)<script.*?</script>", "")
                    .replaceAll("<h1>(.*?)</h1>", "# $1\n\n")
                    .replaceAll("<h2>(.*?)</h2>", "## $1\n\n")
                    .replaceAll("<h3>(.*?)</h3>", "### $1\n\n")
                    .replaceAll("<p>(.*?)</p>", "$1\n\n")
                    .replaceAll("<li>(.*?)</li>", "- $1\n")
                    .replaceAll("<[^>]+>", " ")
                    .replaceAll("&nbsp;", " ")
                    .replaceAll("&amp;", "&")
                    .replaceAll("&lt;", "<")
                    .replaceAll("&gt;", ">")
                    .replaceAll("&quot;", "\"")
                    .replaceAll("\\n{3,}", "\n\n").trim();
            Files.writeString(target, clean + "\n", StandardCharsets.UTF_8);
        } else {
            String content = Files.readString(source, StandardCharsets.UTF_8);
            Files.writeString(target, content, StandardCharsets.UTF_8);
        }
    }

    private void convertTextToTxt(Path source, Path target, String inExt) throws IOException {
        if ("html".equals(inExt)) {
            String html = Files.readString(source, StandardCharsets.UTF_8);
            String clean = html.replaceAll("(?s)<style.*?</style>", "")
                    .replaceAll("(?s)<script.*?</script>", "")
                    .replaceAll("<[^>]+>", " ")
                    .replaceAll("&nbsp;", " ")
                    .replaceAll("&amp;", "&")
                    .replaceAll("&lt;", "<")
                    .replaceAll("&gt;", ">")
                    .replaceAll("&quot;", "\"")
                    .replaceAll("\\s+", " ").trim();
            Files.writeString(target, clean + "\n", StandardCharsets.UTF_8);
        } else {
            String content = Files.readString(source, StandardCharsets.UTF_8);
            Files.writeString(target, content, StandardCharsets.UTF_8);
        }
    }

    private String escapeHtml(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }

    private String escapeXml(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&apos;");
    }
}
