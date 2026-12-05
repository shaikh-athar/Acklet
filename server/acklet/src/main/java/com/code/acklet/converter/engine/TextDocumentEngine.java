package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.PageRangeParser;
import com.code.acklet.converter.engine.doc.EpubConversionAdapter;
import com.code.acklet.converter.engine.doc.HtmlConversionAdapter;
import com.code.acklet.converter.engine.doc.MarkdownConversionAdapter;
import com.code.acklet.converter.engine.doc.OdtConversionAdapter;
import com.code.acklet.converter.engine.doc.PresentationConversionAdapter;
import com.code.acklet.converter.engine.doc.RtfConversionAdapter;
import com.code.acklet.converter.engine.doc.StructuredDocument;
import com.code.acklet.converter.engine.doc.StructuredDocumentRenderer;
import com.code.acklet.converter.engine.doc.TxtConversionAdapter;
import com.code.acklet.converter.engine.doc.WordDocumentReader;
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
import org.apache.poi.util.Units;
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
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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

    private static final Set<String> DOCX_FAMILY_TARGETS = Set.of("pdf", "docx", "odt", "rtf", "txt", "md", "html", "pptx", "odp");
    private static final Set<String> PPTX_TEXT_FAMILY_TARGETS = Set.of("pdf", "txt", "odt", "docx", "rtf", "md", "html", "odp");
    private static final Set<String> PRESENTATION_FLOW_TARGETS = Set.of("pdf", "pptx", "odp", "docx", "odt", "rtf", "txt", "md", "html");
    private static final float PAGE_MARGIN = 54.0f;
    private static final float BASE_FONT_SIZE = 11.0f;
    private static final float BASE_LEADING = 15.0f;

    private final OdtConversionAdapter odtAdapter = new OdtConversionAdapter();
    private final RtfConversionAdapter rtfAdapter = new RtfConversionAdapter();
    private final TxtConversionAdapter txtAdapter = new TxtConversionAdapter();
    private final MarkdownConversionAdapter markdownAdapter = new MarkdownConversionAdapter();
    private final HtmlConversionAdapter htmlAdapter = new HtmlConversionAdapter();
    private final EpubConversionAdapter epubAdapter = new EpubConversionAdapter();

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

        if ("odt".equals(in)) return odtAdapter.supports(in, out);
        if ("rtf".equals(in)) return rtfAdapter.supports(in, out);
        if ("txt".equals(in)) return txtAdapter.supports(in, out);
        if ("md".equals(in)) return markdownAdapter.supports(in, out);
        if ("html".equals(in)) return htmlAdapter.supports(in, out);
        if ("epub".equals(in)) return epubAdapter.supports(in, out);

        if ("docx".equals(in) || "doc".equals(in)) {
            return DOCX_FAMILY_TARGETS.contains(out);
        }
        return (("csv".equals(in) || "tsv".equals(in)) && "pdf".equals(out))
                || ("pptx".equals(in) && PPTX_TEXT_FAMILY_TARGETS.contains(out))
                || ("ppt".equals(in) && PRESENTATION_FLOW_TARGETS.contains(out))
                || ("odp".equals(in) && PRESENTATION_FLOW_TARGETS.contains(out));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase(Locale.ROOT).trim();
        String out = outExt.toLowerCase(Locale.ROOT).trim();

        switch (in) {
            case "odt" -> { odtAdapter.convert(source, target, in, out, options, listener); return; }
            case "rtf" -> { rtfAdapter.convert(source, target, in, out, options, listener); return; }
            case "txt" -> { txtAdapter.convert(source, target, in, out, options, listener); return; }
            case "md" -> { markdownAdapter.convert(source, target, in, out, options, listener); return; }
            case "html" -> { htmlAdapter.convert(source, target, in, out, options, listener); return; }
            case "epub" -> { epubAdapter.convert(source, target, in, out, options, listener); return; }
            default -> {}
        }

        if (listener != null) listener.onProgress(20);

        if ("docx".equals(in) || "doc".equals(in)) {
            convertStructuredOfficeDocument(source, target, in, out, options, listener);
            if (listener != null) listener.onProgress(100);
            return;
        }

        if ("pptx".equals(in)) {
            if ("pdf".equals(out)) {
                convertPptxToPdf(source, target, options);
            } else if ("odp".equals(out)) {
                PresentationConversionAdapter.convertPptxToOdp(source, target, options);
            } else if ("txt".equals(out)) {
                convertPptxToTxt(source, target, options);
            } else if (Set.of("odt", "docx", "rtf", "md", "html").contains(out)) {
                StructuredDocument doc = readPptxAsStructuredDocument(source, options);
                if (!doc.hasContent()) {
                    throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't read enough content from this file to convert it.");
                }
                String baseName = source.getFileName() != null ? source.getFileName().toString() : "presentation";
                if (baseName.contains(".")) baseName = baseName.substring(0, baseName.lastIndexOf('.'));
                StructuredDocumentRenderer.render(doc, out, target, baseName);
            } else {
                throw new ConversionException("UNSUPPORTED_PAIR: Unsupported presentation conversion pair: " + in + " -> " + out);
            }
            if (listener != null) listener.onProgress(100);
            return;
        }

        if ("ppt".equals(in)) {
            PresentationConversionAdapter.convertPpt(source, target, out, options);
            if (listener != null) listener.onProgress(100);
            return;
        }

        if ("odp".equals(in)) {
            PresentationConversionAdapter.convertOdp(source, target, out, options);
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

    public StructuredDocument parseToStructuredDocument(Path source, String inExt, ConversionOptions options) throws Exception {
        String in = inExt != null ? inExt.toLowerCase(Locale.ROOT).trim() : "";
        return switch (in) {
            case "docx", "doc" -> WordDocumentReader.parse(source, in, rtfAdapter, htmlAdapter, options);
            case "odt" -> odtAdapter.parse(source, options);
            case "rtf" -> rtfAdapter.parse(source, options);
            case "html", "htm" -> htmlAdapter.parse(source, options);
            case "md", "markdown" -> markdownAdapter.parse(source, options);
            case "epub" -> epubAdapter.parse(source, options);
            case "txt" -> txtAdapter.parse(source, options);
            case "pptx" -> readPptxAsStructuredDocument(source, options);
            case "odp" -> PresentationConversionAdapter.deckToStructuredDocument(PresentationConversionAdapter.parseOdp(source), options);
            case "ppt" -> PresentationConversionAdapter.deckToStructuredDocument(PresentationConversionAdapter.parsePpt(source), options);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported preview/document input format: " + inExt);
        };
    }

    private void convertStructuredOfficeDocument(Path source, Path target, String in, String out, ConversionOptions options, ProgressListener listener) throws Exception {
        StructuredDocument doc = WordDocumentReader.parse(source, in, rtfAdapter, htmlAdapter, options);
        if (listener != null) listener.onProgress(55);

        String baseName = source.getFileName().toString();
        if (baseName.contains(".")) {
            baseName = baseName.substring(0, baseName.lastIndexOf('.'));
        }

        if ("txt".equals(out) && "docx".equals(in)) {
            try {
                convertDocxToTxt(source, target);
                return;
            } catch (Exception ignored) {
                // Fall back cleanly to structured TXT renderer
            }
        }
        StructuredDocumentRenderer.render(doc, out, target, baseName);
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
                        int beforePicCount = paragraphImages.size();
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
                        if (paragraphImages.size() == beforePicCount) {
                            extractFallbackPicturesFromRunXml(docx, run, align, paragraphImages);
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

    private void extractFallbackPicturesFromRunXml(XWPFDocument docx, XWPFRun run, String align, List<DocImage> out) {
        try {
            String xml = run.getCTR().xmlText();
            if (xml == null || xml.isEmpty()) return;
            Matcher m = Pattern.compile("(?:r:embed|r:id)=\"(rId[^\"]+)\"").matcher(xml);
            while (m.find()) {
                var picData = docx.getPictureDataByID(m.group(1));
                if (picData != null && picData.getData() != null && picData.getData().length > 0) {
                    String mime = picData.getPackagePart() != null && picData.getPackagePart().getContentType() != null
                            ? picData.getPackagePart().getContentType()
                            : null;
                    DocImage img = buildDocImageFromBytes(picData.getData(), mime, 0, 0, align);
                    if (img != null) {
                        out.add(img);
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private boolean docxContainsAnyPictures(Path docxPath) {
        try (InputStream is = Files.newInputStream(docxPath);
             XWPFDocument docx = new XWPFDocument(is)) {
            return docx.getAllPictures() != null && !docx.getAllPictures().isEmpty();
        } catch (Exception ignored) {
            return false;
        }
    }

    private void appendMissingImagesToDocx(Path docxPath, List<DocImage> images) {
        if (images == null || images.isEmpty()) return;
        Path tmp = null;
        try {
            tmp = Files.createTempFile("acklet-docx-img-", ".docx");
            try (InputStream is = Files.newInputStream(docxPath);
                 XWPFDocument docx = new XWPFDocument(is);
                 OutputStream out = Files.newOutputStream(tmp)) {
                int idx = 1;
                for (DocImage img : images) {
                    addImageParagraphToDocx(docx, img, idx++);
                }
                docx.write(out);
            }
            Files.move(tmp, docxPath, StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            log.debug("Failed to append OLE2 images to DOCX: {}", e.getMessage());
        } finally {
            if (tmp != null) {
                try { Files.deleteIfExists(tmp); } catch (IOException ignored) {}
            }
        }
    }

    private List<DocBlock> readOdtBlocks(Path source) throws Exception {
        byte[] contentXmlBytes = null;
        boolean hasWordDocXml = false;
        Map<String, byte[]> mediaFiles = new HashMap<>();
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(source))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("content.xml".equals(entry.getName())) {
                    contentXmlBytes = zis.readAllBytes();
                } else if ("word/document.xml".equals(entry.getName())) {
                    hasWordDocXml = true;
                } else if (!entry.isDirectory() && entry.getName().startsWith("Pictures/")) {
                    mediaFiles.put(entry.getName(), zis.readAllBytes());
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
        collectOdtChildren(officeText, blocks, false, mediaFiles);
        return blocks;
    }

    private void collectOdtChildren(Element container, List<DocBlock> blocks, boolean inList, Map<String, byte[]> mediaFiles) {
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
                if (!txt.isEmpty()) {
                    blocks.add(new ParagraphBlock(new DocParagraph(
                            List.of(new StyledRun(txt, false, false, false, BASE_FONT_SIZE)),
                            0, inList, "left", false
                    )));
                }
                extractOdtImagesFromElement(el, blocks, mediaFiles);
            } else if ("frame".equals(local) || "image".equals(local)) {
                extractOdtImagesFromElement(el, blocks, mediaFiles);
            } else if ("list".equals(local) || "list-item".equals(local)) {
                collectOdtChildren(el, blocks, true, mediaFiles);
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

    private void extractOdtImagesFromElement(Element root, List<DocBlock> blocks, Map<String, byte[]> mediaFiles) {
        if (mediaFiles == null || mediaFiles.isEmpty()) return;
        if ("image".equals(root.getLocalName())) {
            appendOdtImageElement(root, blocks, mediaFiles);
            return;
        }
        NodeList imgs = root.getElementsByTagName("*");
        for (int i = 0; i < imgs.getLength(); i++) {
            if (imgs.item(i) instanceof Element imgEl && "image".equals(imgEl.getLocalName())) {
                appendOdtImageElement(imgEl, blocks, mediaFiles);
            }
        }
    }

    private void appendOdtImageElement(Element imgEl, List<DocBlock> blocks, Map<String, byte[]> mediaFiles) {
        String href = imgEl.getAttributeNS("http://www.w3.org/1999/xlink", "href");
        if (href == null || href.isBlank()) {
            href = imgEl.getAttribute("xlink:href");
        }
        if (href != null && mediaFiles.containsKey(href)) {
            DocImage img = buildDocImageFromBytes(mediaFiles.get(href), null, 0, 0, "center");
            if (img != null) {
                blocks.add(new ImageBlock(img));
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

        // Track group depth for header/destination skipping (fonttbl, colortbl, stylesheet, info, object, \*, nonshppict ...)
        // Capture \pict hex streams to preserve embedded RTF images across conversions.
        int skipDepth = -1;
        int pictDepth = -1;
        int depth = 0;
        StringBuilder pictHex = new StringBuilder();
        String pictMime = "image/png";
        int len = rtf.length();

        for (int i = 0; i < len; i++) {
            char ch = rtf.charAt(i);
            if (ch == '{') {
                depth++;
                if (skipDepth == -1 && pictDepth == -1) {
                    String ahead = rtf.substring(i + 1, Math.min(len, i + 28));
                    if (ahead.startsWith("\\pict")) {
                        pictDepth = depth;
                        pictHex.setLength(0);
                        pictMime = "image/png";
                    } else if (ahead.startsWith("\\*") && ahead.contains("\\shppict")) {
                        // Allow entering \shppict so inner \pict is captured
                    } else if (ahead.startsWith("\\*") || ahead.startsWith("\\fonttbl") || ahead.startsWith("\\colortbl")
                            || ahead.startsWith("\\stylesheet") || ahead.startsWith("\\info")
                            || ahead.startsWith("\\nonshppict") || ahead.startsWith("\\object")
                            || ahead.startsWith("\\header") || ahead.startsWith("\\footer")) {
                        skipDepth = depth;
                    }
                }
                continue;
            }
            if (ch == '}') {
                if (depth == pictDepth) {
                    if (pictHex.length() >= 32) {
                        try {
                            byte[] imgBytes = HexFormat.of().parseHex(pictHex.toString());
                            DocImage img = buildDocImageFromBytes(imgBytes, pictMime, 0, 0, "center");
                            if (img != null) {
                                flushRtfParagraph(currentPara, blocks);
                                blocks.add(new ImageBlock(img));
                            }
                        } catch (Exception ignored) {}
                    }
                    pictHex.setLength(0);
                    pictDepth = -1;
                }
                if (depth == skipDepth) {
                    skipDepth = -1;
                }
                depth = Math.max(0, depth - 1);
                continue;
            }
            if (pictDepth != -1) {
                if (ch == '\\' && i + 1 < len) {
                    Matcher pm = Pattern.compile("^\\\\([a-zA-Z]+)(-?\\d+)? ?").matcher(rtf.substring(i));
                    if (pm.find()) {
                        String word = pm.group(1);
                        if ("jpegblip".equals(word)) pictMime = "image/jpeg";
                        else if ("pngblip".equals(word)) pictMime = "image/png";
                        i += pm.group(0).length() - 1;
                    }
                } else if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
                    pictHex.append(ch);
                }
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
            List<DocImage> oleImages = extractOle2EmbeddedImages(source);
            try {
                if (convertDocWithNativeTextutil(source, tmpDocx)) {
                    try {
                        List<DocBlock> blocks = readDocxBlocks(tmpDocx);
                        if (!blocks.isEmpty()) {
                            boolean hasImages = blocks.stream().anyMatch(ImageBlock.class::isInstance);
                            if (!hasImages && !oleImages.isEmpty()) {
                                List<DocBlock> combined = new ArrayList<>(blocks);
                                for (DocImage img : oleImages) {
                                    combined.add(new ImageBlock(img));
                                }
                                return combined;
                            }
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

        Pattern blockPat = Pattern.compile("(?is)<(h[1-6]|p|li|tr|img)\\b([^>]*)>(.*?)</\\1>|<img\\b([^>]*?)/?>");
        Matcher m = blockPat.matcher(body);
        List<List<String>> pendingTable = new ArrayList<>();

        while (m.find()) {
            String tag = m.group(1) != null ? m.group(1).toLowerCase(Locale.ROOT) : "img";
            String attrs = m.group(1) != null ? m.group(2) : m.group(4);
            String inner = m.group(3) != null ? m.group(3) : "";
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
            if ("img".equals(tag)) {
                if (attrs != null) {
                    Matcher dataSrc = Pattern.compile("(?i)src\\s*=\\s*[\"']data:(image/[a-z0-9+.-]+);base64,([^\"']+)[\"']").matcher(attrs);
                    if (dataSrc.find()) {
                        try {
                            byte[] imgBytes = Base64.getDecoder().decode(dataSrc.group(2).replaceAll("\\s+", ""));
                            DocImage img = buildDocImageFromBytes(imgBytes, dataSrc.group(1), 0, 0, "center");
                            if (img != null) {
                                blocks.add(new ImageBlock(img));
                            }
                        } catch (Exception ignored) {}
                    }
                }
                continue;
            }
            String txt = stripHtmlEntities(inner.replaceAll("(?i)<br\\s*/?>", "\n").replaceAll("<[^>]+>", " "))
                    .replaceAll("[ \\t\\x0B\\f\\r]+", " ").trim();
            if (!txt.isEmpty()) {
                int heading = tag.startsWith("h") ? Math.min(3, Character.getNumericValue(tag.charAt(1))) : 0;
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
        String[] paragraphs = raw.replace("\u0007\u0007", "\u0007\r")
                .split("\\r\\n?|\\n");
        List<List<String>> pendingTable = new ArrayList<>();
        boolean inFieldCode = false;
        boolean nextPageBreak = false;

        for (String p : paragraphs) {
            StringBuilder clean = new StringBuilder();
            for (int i = 0; i < p.length(); i++) {
                char c = p.charAt(i);
                if (c == '\u000C') { nextPageBreak = true; continue; }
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
                        heading ? 1 : 0, false, "left", nextPageBreak
                )));
                nextPageBreak = false;
            }
        }
        if (!pendingTable.isEmpty()) {
            blocks.add(new TableBlock(new DocTable(pendingTable)));
        }
    }

    private List<DocImage> extractOle2EmbeddedImages(Path source) {
        List<DocBlock> collected = new ArrayList<>();
        try (InputStream is = Files.newInputStream(source);
             POIFSFileSystem fs = new POIFSFileSystem(is)) {
            var root = fs.getRoot();
            for (String picStream : List.of("Pictures", "Data")) {
                if (root.hasEntry(picStream)) {
                    try (InputStream pis = fs.createDocumentInputStream(picStream)) {
                        extractEmbeddedImagesFromStream(pis.readAllBytes(), collected);
                    } catch (Exception ignored) {}
                }
            }
        } catch (Exception ignored) {}
        List<DocImage> imgs = new ArrayList<>();
        for (DocBlock b : collected) {
            if (b instanceof ImageBlock ib) {
                imgs.add(ib.image());
            }
        }
        return imgs;
    }

    private void extractEmbeddedImagesFromStream(byte[] data, List<DocBlock> blocks) {
        if (data == null || data.length < 16) return;
        Set<String> seenHashes = new HashSet<>();
        for (DocBlock b : blocks) {
            if (b instanceof ImageBlock ib) {
                seenHashes.add(sha256Hex(ib.image().imageBytes()));
            }
        }
        for (int i = 0; i < data.length - 8; i++) {
            boolean isPng = (data[i] & 0xFF) == 0x89 && data[i + 1] == 0x50 && data[i + 2] == 0x4E && data[i + 3] == 0x47;
            if (isPng) {
                for (int j = i + 8; j <= data.length - 12; j++) {
                    if (data[j] == 0x49 && data[j + 1] == 0x45 && data[j + 2] == 0x4E && data[j + 3] == 0x44) {
                        int end = Math.min(data.length, j + 8);
                        byte[] imgBytes = java.util.Arrays.copyOfRange(data, i, end);
                        DocImage img = buildDocImageFromBytes(imgBytes, "image/png", 0, 0, "center");
                        if (img != null && seenHashes.add(sha256Hex(imgBytes))) {
                            blocks.add(new ImageBlock(img));
                        }
                        i = end;
                        break;
                    }
                }
                continue;
            }
            boolean isJpeg = (data[i] & 0xFF) == 0xFF && (data[i + 1] & 0xFF) == 0xD8 && (data[i + 2] & 0xFF) == 0xFF;
            if (isJpeg) {
                int maxEnd = Math.min(data.length, i + 10 * 1024 * 1024);
                for (int j = i + 16; j < maxEnd - 1; j++) {
                    if ((data[j] & 0xFF) == 0xFF && (data[j + 1] & 0xFF) == 0xD9) {
                        int end = j + 2;
                        byte[] imgBytes = java.util.Arrays.copyOfRange(data, i, end);
                        DocImage img = buildDocImageFromBytes(imgBytes, "image/jpeg", 0, 0, "center");
                        if (img != null && seenHashes.add(sha256Hex(imgBytes))) {
                            blocks.add(new ImageBlock(img));
                            i = end;
                            break;
                        }
                    }
                }
            }
        }
    }

    private DocImage buildDocImageFromBytes(byte[] rawBytes, String mimeHint, double widthPt, double heightPt, String align) {
        if (rawBytes == null || rawBytes.length < 16) return null;
        try {
            BufferedImage bi = ImageIO.read(new ByteArrayInputStream(rawBytes));
            if (bi == null || bi.getWidth() <= 4 || bi.getHeight() <= 4) {
                return null;
            }
            double w = widthPt > 0 ? widthPt : bi.getWidth() * 0.75;
            double h = heightPt > 0 ? heightPt : bi.getHeight() * 0.75;
            boolean isJpeg = (rawBytes[0] & 0xFF) == 0xFF && (rawBytes[1] & 0xFF) == 0xD8;
            boolean isPng = (rawBytes[0] & 0xFF) == 0x89 && rawBytes[1] == 0x50;
            String mime = mimeHint;
            byte[] finalBytes = rawBytes;
            if (isJpeg) {
                mime = "image/jpeg";
            } else if (isPng) {
                mime = "image/png";
            } else {
                ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
                ImageIO.write(bi, "png", pngOut);
                finalBytes = pngOut.toByteArray();
                mime = "image/png";
            }
            return new DocImage(finalBytes, mime, w, h, align != null ? align : "center");
        } catch (Exception ignored) {
            return null;
        }
    }

    private String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception ignored) {
            return String.valueOf(java.util.Arrays.hashCode(bytes));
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
        Map<String, byte[]> mediaFiles = new LinkedHashMap<>();
        Map<String, String> mediaMimes = new LinkedHashMap<>();

        StringBuilder contentXml = new StringBuilder();
        contentXml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<office:document-content xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" ")
                .append("xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" ")
                .append("xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" ")
                .append("xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" ")
                .append("xmlns:draw=\"urn:oasis:names:tc:opendocument:xmlns:drawing:1.0\" ")
                .append("xmlns:xlink=\"http://www.w3.org/1999/xlink\" ")
                .append("xmlns:svg=\"urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0\" ")
                .append("xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" ")
                .append("office:version=\"1.3\">\n")
                .append("  <office:automatic-styles>\n")
                .append("    <style:style style:name=\"TBold\" style:family=\"text\"><style:text-properties fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"TItalic\" style:family=\"text\"><style:text-properties fo:font-style=\"italic\"/></style:style>\n")
                .append("    <style:style style:name=\"TBoldItalic\" style:family=\"text\"><style:text-properties fo:font-weight=\"bold\" fo:font-style=\"italic\"/></style:style>\n")
                .append("    <style:style style:name=\"TUnderline\" style:family=\"text\"><style:text-properties style:text-underline-style=\"solid\" style:text-underline-width=\"auto\"/></style:style>\n")
                .append("    <style:style style:name=\"PCenter\" style:family=\"paragraph\"><style:paragraph-properties fo:text-align=\"center\"/></style:style>\n")
                .append("    <style:style style:name=\"PRight\" style:family=\"paragraph\"><style:paragraph-properties fo:text-align=\"end\"/></style:style>\n")
                .append("    <style:style style:name=\"PJustify\" style:family=\"paragraph\"><style:paragraph-properties fo:text-align=\"justify\"/></style:style>\n")
                .append("    <style:style style:name=\"H1\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"17pt\" fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"H2\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"14pt\" fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"H3\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"12pt\" fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"fr1\" style:family=\"graphic\" style:parent-style-name=\"Graphics\"><style:graphic-properties style:run-through=\"foreground\" style:wrap=\"none\"/></style:style>\n")
                .append("    <style:style style:name=\"TCell\" style:family=\"table-cell\"><style:table-cell-properties fo:border=\"0.5pt solid #cbd5e1\" fo:padding=\"4pt\"/></style:style>\n")
                .append("  </office:automatic-styles>\n")
                .append("  <office:body>\n    <office:text>\n");

        int imageSeq = 1;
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
                    } else if (sr.underline()) {
                        inner.append("<text:span text:style-name=\"TUnderline\">").append(esc).append("</text:span>");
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
                    String pStyle = switch (para.align()) {
                        case "center" -> " text:style-name=\"PCenter\"";
                        case "right" -> " text:style-name=\"PRight\"";
                        case "justify" -> " text:style-name=\"PJustify\"";
                        default -> "";
                    };
                    contentXml.append("      <text:p").append(pStyle).append(">").append(inner).append("</text:p>\n");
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
                        contentXml.append("          <table:table-cell table:style-name=\"TCell\" office:value-type=\"string\"><text:p>")
                                .append(escapeXml(val))
                                .append("</text:p></table:table-cell>\n");
                    }
                    contentXml.append("        </table:table-row>\n");
                }
                contentXml.append("      </table:table>\n");
            } else if (block instanceof ImageBlock ib) {
                DocImage norm = buildDocImageFromBytes(ib.image().imageBytes(), ib.image().mimeType(),
                        ib.image().widthPt(), ib.image().heightPt(), ib.image().align());
                if (norm == null) continue;
                boolean isJpeg = "image/jpeg".equalsIgnoreCase(norm.mimeType());
                String ext = isJpeg ? "jpg" : "png";
                String relPath = "Pictures/img_" + imageSeq + "." + ext;
                mediaFiles.put(relPath, norm.imageBytes());
                mediaMimes.put(relPath, norm.mimeType());

                double scale = Math.min(1.0, 468.0 / Math.max(1.0, norm.widthPt()));
                double drawWIn = Math.max(0.25, (norm.widthPt() * scale) / 72.0);
                double drawHIn = Math.max(0.25, (norm.heightPt() * scale) / 72.0);
                String pStyle = "left".equals(norm.align()) ? "" : " text:style-name=\"PCenter\"";
                contentXml.append("      <text:p").append(pStyle).append(">")
                        .append("<draw:frame draw:style-name=\"fr1\" draw:name=\"Image").append(imageSeq)
                        .append("\" text:anchor-type=\"as-char\" svg:width=\"").append(String.format(Locale.ROOT, "%.3fin", drawWIn))
                        .append("\" svg:height=\"").append(String.format(Locale.ROOT, "%.3fin", drawHIn)).append("\">")
                        .append("<draw:image xlink:href=\"").append(relPath)
                        .append("\" xlink:type=\"simple\" xlink:show=\"embed\" xlink:actuate=\"onLoad\"/>")
                        .append("</draw:frame></text:p>\n");
                imageSeq++;
            }
        }
        contentXml.append("    </office:text>\n  </office:body>\n</office:document-content>");

        String stylesXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<office:document-styles xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" office:version=\"1.3\">\n"
                + "  <office:styles><style:style style:name=\"Standard\" style:family=\"paragraph\"/></office:styles>\n"
                + "</office:document-styles>";

        StringBuilder manifestXml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.3\">\n"
                + "  <manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.3\" manifest:media-type=\"application/vnd.oasis.opendocument.text\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\n");
        for (Map.Entry<String, String> me : mediaMimes.entrySet()) {
            manifestXml.append("  <manifest:file-entry manifest:full-path=\"")
                    .append(escapeXml(me.getKey()))
                    .append("\" manifest:media-type=\"")
                    .append(escapeXml(me.getValue()))
                    .append("\"/>\n");
        }
        manifestXml.append("</manifest:manifest>");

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
            zos.write(manifestXml.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("styles.xml"));
            zos.write(stylesXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("content.xml"));
            zos.write(contentXml.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            for (Map.Entry<String, byte[]> mf : mediaFiles.entrySet()) {
                zos.putNextEntry(new ZipEntry(mf.getKey()));
                zos.write(mf.getValue());
                zos.closeEntry();
            }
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
                if (para.headingLevel() > 0) {
                    rtf.append("\\sb120\\sa80 ");
                }
                if (para.isListItem()) {
                    rtf.append("\\li360 \\u8226? ");
                }
                for (StyledRun sr : para.runs()) {
                    int halfPts = Math.max(14, Math.round(sr.fontSizePt() * 2.0f));
                    rtf.append("{");
                    if (sr.bold() || para.headingLevel() > 0) rtf.append("\\b");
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
                        rtf.append("\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs");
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
            } else if (block instanceof ImageBlock ib) {
                DocImage norm = buildDocImageFromBytes(ib.image().imageBytes(), ib.image().mimeType(),
                        ib.image().widthPt(), ib.image().heightPt(), ib.image().align());
                if (norm == null) continue;
                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(norm.imageBytes()));
                if (bi == null) continue;
                String blip = "image/jpeg".equalsIgnoreCase(norm.mimeType()) ? "\\jpegblip" : "\\pngblip";
                double scale = Math.min(1.0, 468.0 / Math.max(1.0, norm.widthPt()));
                int wTwips = Math.max(360, (int) Math.round(norm.widthPt() * scale * 20.0));
                int hTwips = Math.max(360, (int) Math.round(norm.heightPt() * scale * 20.0));
                String alignCmd = "right".equals(norm.align()) ? "\\qr" : ("left".equals(norm.align()) ? "\\ql" : "\\qc");
                rtf.append("\\pard").append(alignCmd).append("{\\*\\shppict{\\pict").append(blip)
                        .append("\\picw").append(bi.getWidth())
                        .append("\\pich").append(bi.getHeight())
                        .append("\\picwgoal").append(wTwips)
                        .append("\\pichgoal").append(hTwips).append("\n")
                        .append(HexFormat.of().formatHex(norm.imageBytes()))
                        .append("}}\\par\n");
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
            int imageIdx = 1;
            for (DocBlock block : blocks) {
                if (block instanceof ParagraphBlock pb) {
                    DocParagraph para = pb.paragraph();
                    XWPFParagraph p = docx.createParagraph();
                    if (para.pageBreakBefore()) {
                        p.setPageBreak(true);
                    }
                    if (para.headingLevel() > 0) {
                        p.setSpacingBefore(120);
                        p.setSpacingAfter(80);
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
                        r.setBold(sr.bold() || para.headingLevel() > 0);
                        r.setItalic(sr.italic());
                        if (sr.underline()) r.setUnderline(UnderlinePatterns.SINGLE);
                        r.setFontFamily("Calibri");
                        r.setFontSize(Math.round(sr.fontSizePt()));
                    }
                } else if (block instanceof TableBlock tb) {
                    List<List<String>> rows = tb.table().rows();
                    int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                    XWPFTable table = docx.createTable(rows.size(), cols);
                    table.setInsideHBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setInsideVBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setTopBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setBottomBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setLeftBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setRightBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    for (int r = 0; r < rows.size(); r++) {
                        List<String> rowVals = rows.get(r);
                        XWPFTableRow tableRow = table.getRow(r);
                        for (int c = 0; c < cols; c++) {
                            String val = c < rowVals.size() ? rowVals.get(c) : "";
                            XWPFTableCell cell = tableRow.getCell(c);
                            cell.setText(val);
                            if (r == 0) {
                                cell.setColor("F1F5F9");
                            }
                        }
                    }
                } else if (block instanceof ImageBlock ib) {
                    addImageParagraphToDocx(docx, ib.image(), imageIdx++);
                }
            }
            docx.write(out);
        }
    }

    private void addImageParagraphToDocx(XWPFDocument docx, DocImage rawImg, int imageIdx) {
        DocImage norm = buildDocImageFromBytes(rawImg.imageBytes(), rawImg.mimeType(),
                rawImg.widthPt(), rawImg.heightPt(), rawImg.align());
        if (norm == null) return;
        try {
            XWPFParagraph p = docx.createParagraph();
            if ("right".equals(norm.align())) p.setAlignment(ParagraphAlignment.RIGHT);
            else if ("left".equals(norm.align())) p.setAlignment(ParagraphAlignment.LEFT);
            else p.setAlignment(ParagraphAlignment.CENTER);

            double scale = Math.min(1.0, 468.0 / Math.max(1.0, norm.widthPt()));
            double drawW = Math.max(18.0, norm.widthPt() * scale);
            double drawH = Math.max(18.0, norm.heightPt() * scale);
            boolean isJpeg = "image/jpeg".equalsIgnoreCase(norm.mimeType());
            int picType = isJpeg
                    ? org.apache.poi.xwpf.usermodel.Document.PICTURE_TYPE_JPEG
                    : org.apache.poi.xwpf.usermodel.Document.PICTURE_TYPE_PNG;
            String ext = isJpeg ? "jpg" : "png";
            XWPFRun run = p.createRun();
            run.addPicture(new ByteArrayInputStream(norm.imageBytes()), picType,
                    "image_" + imageIdx + "." + ext, Units.toEMU(drawW), Units.toEMU(drawH));
        } catch (Exception e) {
            log.debug("Failed to embed image into DOCX: {}", e.getMessage());
        }
    }

    private void writeBlocksToHtml(List<DocBlock> blocks, String baseName, Path target) throws IOException {
        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
                .append("  <meta charset=\"utf-8\">\n")
                .append("  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n")
                .append("  <title>").append(escapeHtml(baseName)).append("</title>\n")
                .append("  <style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;max-width:860px;margin:2rem auto;padding:0 1.25rem;color:#0f172a;}h1,h2,h3{margin:1.25em 0 .5em;}table{border-collapse:collapse;width:100%;margin:1rem 0;}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;}tr:first-child td{background:#f1f5f9;font-weight:600;}img{max-width:100%;height:auto;border-radius:4px;}</style>\n")
                .append("</head>\n<body>\n");

        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                DocParagraph para = pb.paragraph();
                if (para.plainText().isBlank()) continue;
                StringBuilder inner = new StringBuilder();
                if (para.isListItem()) inner.append("&bull; ");
                for (StyledRun sr : para.runs()) {
                    String esc = escapeHtml(sr.text());
                    if (para.headingLevel() > 0) {
                        inner.append(esc);
                    } else {
                        String wrapped = esc;
                        if (sr.underline()) wrapped = "<u>" + wrapped + "</u>";
                        if (sr.italic()) wrapped = "<em>" + wrapped + "</em>";
                        if (sr.bold()) wrapped = "<strong>" + wrapped + "</strong>";
                        inner.append(wrapped);
                    }
                }
                String styleAttr = !"left".equals(para.align()) ? " style=\"text-align:" + escapeHtml(para.align()) + ";\"" : "";
                if (para.headingLevel() > 0) {
                    int lvl = Math.max(1, Math.min(3, para.headingLevel()));
                    html.append("  <h").append(lvl).append(styleAttr).append(">").append(inner)
                            .append("</h").append(lvl).append(">\n");
                } else {
                    html.append("  <p").append(styleAttr).append(">").append(inner).append("</p>\n");
                }
            } else if (block instanceof TableBlock tb) {
                html.append("  <table>\n");
                for (List<String> row : tb.table().rows()) {
                    html.append("    <tr>");
                    for (String cell : row) {
                        html.append("<td>").append(escapeHtml(cell)).append("</td>");
                    }
                    html.append("</tr>\n");
                }
                html.append("  </table>\n");
            } else if (block instanceof ImageBlock ib) {
                DocImage norm = buildDocImageFromBytes(ib.image().imageBytes(), ib.image().mimeType(),
                        ib.image().widthPt(), ib.image().heightPt(), ib.image().align());
                if (norm == null) continue;
                String b64 = Base64.getEncoder().encodeToString(norm.imageBytes());
                String alignCss = "center".equals(norm.align()) ? "text-align:center;" : ("right".equals(norm.align()) ? "text-align:right;" : "");
                html.append("  <p style=\"").append(alignCss).append("\"><img src=\"data:").append(escapeHtml(norm.mimeType()))
                        .append(";base64,").append(b64)
                        .append("\" alt=\"Embedded document image\" /></p>\n");
            }
        }
        html.append("</body>\n</html>\n");
        Files.writeString(target, html.toString(), StandardCharsets.UTF_8);
    }

    private void writeBlocksToMd(List<DocBlock> blocks, Path target) throws IOException {
        StringBuilder sb = new StringBuilder();
        int imageIdx = 1;
        for (DocBlock block : blocks) {
            if (block instanceof ParagraphBlock pb) {
                DocParagraph para = pb.paragraph();
                String plain = para.plainText().trim();
                if (plain.isEmpty()) continue;
                if (para.headingLevel() > 0) {
                    sb.append("#".repeat(Math.min(3, para.headingLevel()))).append(' ').append(plain).append("\n\n");
                } else {
                    StringBuilder formatted = new StringBuilder();
                    for (StyledRun sr : para.runs()) {
                        formatted.append(formatMarkdownRun(sr));
                    }
                    String rendered = formatted.toString().trim();
                    if (para.isListItem()) {
                        sb.append("- ").append(rendered).append("\n");
                    } else {
                        sb.append(rendered).append("\n\n");
                    }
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
            } else if (block instanceof ImageBlock ib) {
                DocImage norm = buildDocImageFromBytes(ib.image().imageBytes(), ib.image().mimeType(),
                        ib.image().widthPt(), ib.image().heightPt(), ib.image().align());
                if (norm == null) continue;
                String b64 = Base64.getEncoder().encodeToString(norm.imageBytes());
                sb.append("![Embedded image ").append(imageIdx++).append("](data:")
                        .append(norm.mimeType()).append(";base64,").append(b64).append(")\n\n");
            }
        }
        Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
    }

    private String formatMarkdownRun(StyledRun sr) {
        String txt = sr.text();
        if (txt == null || txt.isBlank() || (!sr.bold() && !sr.italic())) {
            return txt != null ? txt : "";
        }
        int start = 0;
        while (start < txt.length() && Character.isWhitespace(txt.charAt(start))) start++;
        int end = txt.length();
        while (end > start && Character.isWhitespace(txt.charAt(end - 1))) end--;
        String prefix = txt.substring(0, start);
        String core = txt.substring(start, end);
        String suffix = txt.substring(end);
        String marker = (sr.bold() && sr.italic()) ? "***" : (sr.bold() ? "**" : "*");
        return prefix + marker + core + marker + suffix;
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
        String clean = html.replace("\uFEFF", "")
                .replaceAll("(?is)<!--.*?-->", "")
                .replaceAll("(?is)<[!?][^>]*>", "")
                .replaceAll("(?is)<head\\b[^>]*>.*?</head>", "")
                .replaceAll("(?s)<style.*?</style>", "")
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

    private StructuredDocument readPptxAsStructuredDocument(Path source, ConversionOptions options) throws IOException {
        List<StructuredDocument.DocBlock> blocks = new ArrayList<>();
        boolean keepImages = options == null || options.isKeepImages();
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            List<XSLFSlide> slides = resolveSelectedSlides(ppt, options);
            for (int idx = 0; idx < slides.size(); idx++) {
                XSLFSlide slide = slides.get(idx);
                boolean[] state = new boolean[]{idx > 0, false};
                collectPptxStructuredShapeBlocks(slide.getShapes(), blocks, state, keepImages);

                org.apache.poi.xslf.usermodel.XSLFNotes notes = slide.getNotes();
                if (notes != null) {
                    for (XSLFShape nShapeRaw : notes.getShapes()) {
                        if (!(nShapeRaw instanceof XSLFTextShape nShape)) continue;
                        for (XSLFTextParagraph np : nShape.getTextParagraphs()) {
                            String nt = np.getText();
                            if (nt != null && !nt.isBlank() && !nt.trim().matches("^\\d+$")) {
                                blocks.add(new StructuredDocument.ParagraphBlock(
                                        List.of(new StructuredDocument.StyledRun(
                                                "Speaker Notes: " + nt.trim(), false, true, false, StructuredDocument.BASE_FONT_SIZE
                                        )),
                                        0, false, "left", state[0]
                                ));
                                state[0] = false;
                            }
                        }
                    }
                }
            }
        }
        return new StructuredDocument(StructuredDocument.Metadata.EMPTY, blocks);
    }

    private void collectPptxStructuredShapeBlocks(
            List<XSLFShape> shapes,
            List<StructuredDocument.DocBlock> blocks,
            boolean[] state,
            boolean keepImages
    ) {
        if (shapes == null) return;
        for (XSLFShape shape : shapes) {
            if (shape instanceof XSLFTextShape ts) {
                for (XSLFTextParagraph tp : ts.getTextParagraphs()) {
                    List<StructuredDocument.StyledRun> runs = new ArrayList<>();
                    for (XSLFTextRun tr : tp.getTextRuns()) {
                        String txt = tr.getRawText();
                        if (txt != null && !txt.isEmpty()) {
                            Double fs = tr.getFontSize();
                            float sizePt = (fs != null && fs > 0) ? fs.floatValue() : StructuredDocument.BASE_FONT_SIZE;
                            String fontFam = StructuredDocument.sanitizeFontFamily(tr.getFontFamily());
                            runs.add(new StructuredDocument.StyledRun(
                                    txt, tr.isBold(), tr.isItalic(), tr.isUnderlined(), false, false, null,
                                    Math.min(20f, Math.max(9f, sizePt)), null, fontFam, null
                            ));
                        }
                    }
                    if (runs.isEmpty()) {
                        String raw = tp.getText();
                        if (raw != null && !raw.isBlank()) {
                            runs.add(new StructuredDocument.StyledRun(
                                    raw.trim(), !state[1], false, false, !state[1] ? 16.0f : StructuredDocument.BASE_FONT_SIZE
                            ));
                        }
                    }
                    if (!runs.isEmpty()) {
                        int headingLevel = (!state[1] && !tp.isBullet()) ? 1 : 0;
                        state[1] = true;
                        blocks.add(new StructuredDocument.ParagraphBlock(
                                runs, headingLevel, tp.isBullet(), false, 0, Math.max(0, tp.getIndentLevel()),
                                "left", false, state[0]
                        ));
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
                    if (!cells.isEmpty()) rows.add(cells);
                }
                if (!rows.isEmpty()) {
                    blocks.add(new StructuredDocument.TableBlock(rows));
                    state[0] = false;
                }
            } else if (shape instanceof XSLFGroupShape group) {
                collectPptxStructuredShapeBlocks(group.getShapes(), blocks, state, keepImages);
            } else if (keepImages && shape instanceof XSLFPictureShape pic) {
                try {
                    var picData = pic.getPictureData();
                    if (picData != null && picData.getData() != null && picData.getData().length > 0) {
                        Rectangle2D anchor = pic.getAnchor();
                        double w = anchor != null && anchor.getWidth() > 0 ? anchor.getWidth() : 320.0;
                        double h = anchor != null && anchor.getHeight() > 0 ? anchor.getHeight() : 180.0;
                        String mime = picData.getContentType() != null ? picData.getContentType() : "image/png";
                        blocks.add(new StructuredDocument.ImageBlock(picData.getData(), mime, w, h, "center"));
                        state[0] = false;
                    }
                } catch (Exception ignored) {}
            }
        }
    }

    private void convertPptxToTxt(Path source, Path target, ConversionOptions options) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            StringBuilder sb = new StringBuilder();
            for (XSLFSlide slide : resolveSelectedSlides(ppt, options)) {
                appendPptxTxt(slide.getShapes(), sb);
                org.apache.poi.xslf.usermodel.XSLFNotes notes = slide.getNotes();
                if (notes != null) {
                    for (XSLFShape nShapeRaw : notes.getShapes()) {
                        if (!(nShapeRaw instanceof XSLFTextShape nShape)) continue;
                        for (XSLFTextParagraph np : nShape.getTextParagraphs()) {
                            String nt = np.getText();
                            if (nt != null && !nt.isBlank() && !nt.trim().matches("^\\d+$")) {
                                sb.append("Notes: ").append(nt.trim()).append("\n");
                            }
                        }
                    }
                }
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
