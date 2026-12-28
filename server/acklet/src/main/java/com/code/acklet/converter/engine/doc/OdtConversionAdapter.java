package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Adapter converting OpenDocument Text (.odt) files to DOCX, DOC, PDF, RTF, HTML, MD, and TXT.
 * Preserves metadata, full parent-style inheritance, headings, inline typography/colors/highlights,
 * hyperlinks, nested ordered/unordered lists, tables (including table-header-rows, shading, column widths,
 * and cell images/nested tables), blockquotes, code blocks, charts/object replacements, and embedded images.
 */
@Component
public class OdtConversionAdapter extends BaseDocumentAdapter {

    private static final Set<String> TARGETS = Set.of("docx", "pdf", "rtf", "html", "md", "txt", "pptx", "odp");
    private static final Pattern HEADING_NAME_PATTERN = Pattern.compile(
            "(?:heading|titre|überschrift|encabezado)[_\\s-]*(?:20[_\\s-]*)?([1-6])",
            Pattern.CASE_INSENSITIVE
    );

    @Override
    public String getName() {
        return "odt-adapter";
    }

    @Override
    protected String sourceFormat() {
        return "odt";
    }

    @Override
    protected Set<String> targetFormats() {
        return TARGETS;
    }

    @Override
    public StructuredDocument parse(Path source, ConversionOptions options) throws Exception {
        boolean keepImages = options == null || options.isKeepImages();
        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);
        byte[] contentXmlBytes = entries.get("content.xml");
        if ((contentXmlBytes == null || contentXmlBytes.length == 0) && entries.containsKey("word/document.xml")) {
            return WordDocumentReader.parseDocx(source, keepImages);
        }
        if (contentXmlBytes == null || contentXmlBytes.length == 0) {
            throw new ConversionException("CORRUPTED_FILE: OpenDocument content.xml is missing.");
        }

        Document contentDoc = parseSecureXml(contentXmlBytes);
        Metadata metadata = parseMetadata(entries.get("meta.xml"));

        StyleRegistry registry = new StyleRegistry();
        parseStylesXml(entries.get("styles.xml"), registry);
        parseStylesFromDocument(contentDoc, registry);

        Map<String, byte[]> mediaFiles = indexMediaEntries(entries);

        Element officeText = findOfficeText(contentDoc);
        if (officeText == null) {
            throw new ConversionException("INSUFFICIENT_CONTENT: No readable text body found in ODT document.");
        }

        List<DocBlock> blocks = new ArrayList<>();
        Set<String> seenImageHashes = new HashSet<>();
        boolean[] pendingPageBreak = new boolean[]{false};
        List<String> pendingCodeLines = new ArrayList<>();

        collectChildren(
                officeText, blocks, false, false, 0, new int[]{0},
                registry, mediaFiles, seenImageHashes, keepImages, pendingPageBreak, pendingCodeLines
        );
        flushPendingCodeBlock(pendingCodeLines, blocks);

        if (keepImages && !mediaFiles.isEmpty()) {
            for (Map.Entry<String, byte[]> e : mediaFiles.entrySet()) {
                String path = e.getKey().toLowerCase(Locale.ROOT);
                if (!(path.startsWith("pictures/") || path.startsWith("media/"))) continue;
                ImageBlock ib = StructuredDocument.buildNormalizedImage(e.getValue(), null, 0, 0, "center", e.getKey());
                if (ib != null && seenImageHashes.add(StructuredDocument.sha256Hex(ib.imageBytes()))) {
                    blocks.add(ib);
                }
            }
        }

        if (blocks.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: This ODT file has no extractable content.");
        }
        return new StructuredDocument(metadata, blocks);
    }

    // -------------------------------------------------------------------------
    // Style Registry & Parent-Chain Inheritance
    // -------------------------------------------------------------------------

    private static final class RawStyle {
        String name;
        String family;
        String parentStyleName;
        String displayName;
        String listStyleName;
        int defaultOutlineLevel;
        Boolean bold;
        Boolean italic;
        Boolean underline;
        Boolean strike;
        Float fontSizePt;
        String colorHex;
        String fontFamily;
        String highlightHex;
        String align;
        Double marginLeftIn;
        boolean hasLeftBorder;
        boolean hasBottomBorder;
        boolean pageBreakBefore;
        boolean pageBreakAfter;
        String cellBgHex;
        Double colWidthPt;
        String graphicHPos;
    }

    private record EffectiveStyle(
            boolean bold,
            boolean italic,
            boolean underline,
            boolean strike,
            boolean code,
            float fontSizePt,
            String colorHex,
            String fontFamily,
            String highlightHex,
            String align,
            boolean blockquote,
            boolean horizontalRuleBorder,
            boolean pageBreakBefore,
            boolean pageBreakAfter,
            int outlineLevel,
            String listStyleName,
            String resolvedStyleNames,
            String cellBgHex
    ) {}

    private static final class StyleRegistry {
        final Map<String, String> fontFaces = new HashMap<>();
        final Map<String, RawStyle> defaultStylesByFamily = new HashMap<>();
        final Map<String, RawStyle> stylesByName = new LinkedHashMap<>();
        final Map<String, List<Boolean>> listLevelsOrdered = new HashMap<>();
        final Set<String> orderedListStyles = new HashSet<>();

        EffectiveStyle resolve(String styleName, String defaultFamily) {
            List<RawStyle> chain = new ArrayList<>();
            RawStyle baseDefault = defaultFamily != null ? defaultStylesByFamily.get(defaultFamily) : null;
            if (baseDefault != null) chain.add(baseDefault);

            if (styleName != null && !styleName.isBlank()) {
                List<RawStyle> specific = new ArrayList<>();
                Set<String> seen = new HashSet<>();
                String cur = styleName;
                while (cur != null && !cur.isBlank() && seen.add(cur) && specific.size() < 12) {
                    RawStyle rs = stylesByName.get(cur);
                    if (rs == null) break;
                    specific.add(rs);
                    cur = rs.parentStyleName;
                }
                Collections.reverse(specific);
                chain.addAll(specific);
            }

            boolean bold = false;
            boolean italic = false;
            boolean underline = false;
            boolean strike = false;
            float fontSizePt = 0f;
            String colorHex = null;
            String fontFamily = null;
            String highlightHex = null;
            String align = "left";
            double marginLeftIn = 0;
            boolean hasLeftBorder = false;
            boolean hasBottomBorder = false;
            boolean pageBreakBefore = false;
            boolean pageBreakAfter = false;
            int outlineLevel = 0;
            String listStyleName = null;
            String cellBgHex = null;
            StringBuilder names = new StringBuilder();
            if (styleName != null) names.append(styleName);

            for (RawStyle s : chain) {
                if (s.name != null) names.append('|').append(s.name);
                if (s.displayName != null) names.append('|').append(s.displayName);
                if (s.bold != null) bold = s.bold;
                if (s.italic != null) italic = s.italic;
                if (s.underline != null) underline = s.underline;
                if (s.strike != null) strike = s.strike;
                if (s.fontSizePt != null && s.fontSizePt > 0f) fontSizePt = s.fontSizePt;
                if (s.colorHex != null) colorHex = s.colorHex;
                if (s.fontFamily != null) fontFamily = s.fontFamily;
                if (s.highlightHex != null) highlightHex = s.highlightHex;
                if (s.align != null) align = s.align;
                if (s.marginLeftIn != null) marginLeftIn = s.marginLeftIn;
                if (s.hasLeftBorder) hasLeftBorder = true;
                if (s.hasBottomBorder) hasBottomBorder = true;
                if (s.pageBreakBefore) pageBreakBefore = true;
                if (s.pageBreakAfter) pageBreakAfter = true;
                if (s.defaultOutlineLevel > 0) outlineLevel = s.defaultOutlineLevel;
                if (s.listStyleName != null) listStyleName = s.listStyleName;
                if (s.cellBgHex != null) cellBgHex = s.cellBgHex;
            }

            String nameStr = names.toString().toLowerCase(Locale.ROOT);
            boolean codeStyle = StructuredDocument.isMonospaceFont(fontFamily)
                    || nameStr.contains("preformatted") || nameStr.contains("source_20_text")
                    || nameStr.contains("code");
            boolean quoteStyle = nameStr.contains("quotation") || nameStr.contains("blockquote")
                    || (hasLeftBorder && marginLeftIn >= 0.2);

            return new EffectiveStyle(
                    bold, italic, underline, strike, codeStyle, fontSizePt, colorHex, fontFamily,
                    highlightHex, align, quoteStyle, hasBottomBorder, pageBreakBefore, pageBreakAfter,
                    outlineLevel, listStyleName, names.toString(), cellBgHex
            );
        }

        boolean isListOrdered(String listStyleName, int depth, boolean fallbackOrdered) {
            if (listStyleName == null || listStyleName.isBlank()) return fallbackOrdered;
            List<Boolean> lvls = listLevelsOrdered.get(listStyleName);
            if (lvls != null && !lvls.isEmpty()) {
                int idx = Math.min(Math.max(0, depth), lvls.size() - 1);
                if (lvls.get(idx) != null) return lvls.get(idx);
            }
            return orderedListStyles.contains(listStyleName);
        }
    }

    private Document parseSecureXml(byte[] xmlBytes) throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setExpandEntityReferences(false);
        DocumentBuilder builder = dbf.newDocumentBuilder();
        return builder.parse(new ByteArrayInputStream(xmlBytes));
    }

    private Metadata parseMetadata(byte[] metaBytes) {
        if (metaBytes == null || metaBytes.length == 0) return Metadata.EMPTY;
        try {
            Document doc = parseSecureXml(metaBytes);
            String title = firstElementText(doc, "title");
            String author = firstElementText(doc, "creator");
            if (author == null) author = firstElementText(doc, "initial-creator");
            String lang = firstElementText(doc, "language");
            return new Metadata(title, author, lang != null ? lang : "en");
        } catch (Exception ignored) {
            return Metadata.EMPTY;
        }
    }

    private String firstElementText(Document doc, String localName) {
        NodeList list = doc.getElementsByTagName("*");
        for (int i = 0; i < list.getLength(); i++) {
            if (list.item(i) instanceof Element el && localName.equals(el.getLocalName())) {
                String txt = el.getTextContent() != null ? el.getTextContent().trim() : "";
                if (!txt.isEmpty()) return txt;
            }
        }
        return null;
    }

    private void parseStylesXml(byte[] stylesBytes, StyleRegistry registry) {
        if (stylesBytes == null || stylesBytes.length == 0) return;
        try {
            Document doc = parseSecureXml(stylesBytes);
            parseStylesFromDocument(doc, registry);
        } catch (Exception ignored) {}
    }

    private void parseStylesFromDocument(Document doc, StyleRegistry registry) {
        NodeList nodes = doc.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            if (!(nodes.item(i) instanceof Element el)) continue;
            String local = el.getLocalName();
            if ("font-face".equals(local)) {
                String fname = getAttr(el, "name");
                String svgFf = getAttr(el, "font-family");
                String clean = StructuredDocument.sanitizeFontFamily(svgFf != null ? svgFf : fname);
                if (fname != null && clean != null) {
                    registry.fontFaces.put(fname, clean);
                }
            } else if ("style".equals(local) || "default-style".equals(local)) {
                boolean isDefault = "default-style".equals(local);
                String name = getAttr(el, "name");
                String family = getAttr(el, "family");
                if (!isDefault && (name == null || name.isBlank())) continue;

                RawStyle rs = isDefault
                        ? registry.defaultStylesByFamily.computeIfAbsent(family != null ? family : "paragraph", k -> new RawStyle())
                        : registry.stylesByName.computeIfAbsent(name, k -> new RawStyle());
                rs.name = name;
                rs.family = family;
                String parent = getAttr(el, "parent-style-name");
                if (parent != null && !parent.isBlank()) rs.parentStyleName = parent;
                String disp = getAttr(el, "display-name");
                if (disp != null && !disp.isBlank()) rs.displayName = disp;
                String listName = getAttr(el, "list-style-name");
                if (listName != null && !listName.isBlank()) rs.listStyleName = listName;
                String outLvl = getAttr(el, "default-outline-level");
                if (outLvl != null && !outLvl.isBlank()) {
                    try {
                        rs.defaultOutlineLevel = Math.max(1, Math.min(6, Integer.parseInt(outLvl.trim())));
                    } catch (NumberFormatException ignored) {}
                }

                NodeList children = el.getChildNodes();
                for (int j = 0; j < children.getLength(); j++) {
                    if (!(children.item(j) instanceof Element child)) continue;
                    String childLocal = child.getLocalName();
                    if ("text-properties".equals(childLocal)) {
                        String weight = getAttr(child, "font-weight");
                        if ("bold".equalsIgnoreCase(weight) || "700".equals(weight)) rs.bold = Boolean.TRUE;
                        else if ("normal".equalsIgnoreCase(weight) || "400".equals(weight)) rs.bold = Boolean.FALSE;

                        String style = getAttr(child, "font-style");
                        if ("italic".equalsIgnoreCase(style) || "oblique".equalsIgnoreCase(style)) rs.italic = Boolean.TRUE;
                        else if ("normal".equalsIgnoreCase(style)) rs.italic = Boolean.FALSE;

                        String ul = getAttr(child, "text-underline-style");
                        if ("none".equalsIgnoreCase(ul)) rs.underline = Boolean.FALSE;
                        else if (ul != null && !ul.isBlank()) rs.underline = Boolean.TRUE;

                        String st = getAttr(child, "text-line-through-style");
                        if ("none".equalsIgnoreCase(st)) rs.strike = Boolean.FALSE;
                        else if (st != null && !st.isBlank()) rs.strike = Boolean.TRUE;

                        String ffAttr = getAttr(child, "font-family");
                        String fnAttr = getAttr(child, "font-name");
                        String ff = StructuredDocument.sanitizeFontFamily(
                                ffAttr != null ? ffAttr : (fnAttr != null ? registry.fontFaces.getOrDefault(fnAttr, fnAttr) : null));
                        if (ff != null) rs.fontFamily = ff;

                        float fSize = parseOdtFontSizePt(getAttr(child, "font-size"));
                        if (fSize > 0f) rs.fontSizePt = fSize;

                        String colorHex = normalizeOdtHex(getAttr(child, "color"), true);
                        if (colorHex != null) rs.colorHex = colorHex;

                        String bgHex = normalizeOdtHex(getAttr(child, "background-color"), false);
                        if (bgHex != null) rs.highlightHex = bgHex;
                    } else if ("paragraph-properties".equals(childLocal)) {
                        String align = getAttr(child, "text-align");
                        if (align != null) {
                            if ("end".equals(align) || "right".equals(align)) rs.align = "right";
                            else if ("center".equals(align)) rs.align = "center";
                            else if ("justify".equals(align)) rs.align = "justify";
                            else if ("start".equals(align) || "left".equals(align)) rs.align = "left";
                        }
                        double ml = parseOdtLengthPt(getAttr(child, "margin-left")) / 72.0;
                        if (ml > 0) rs.marginLeftIn = ml;
                        String bLeft = getAttr(child, "border-left");
                        if (bLeft != null && !bLeft.equalsIgnoreCase("none") && !bLeft.isBlank()) rs.hasLeftBorder = true;
                        String bBot = getAttr(child, "border-bottom");
                        if (bBot != null && !bBot.equalsIgnoreCase("none") && !bBot.isBlank()) rs.hasBottomBorder = true;
                        if ("page".equalsIgnoreCase(getAttr(child, "break-before"))) rs.pageBreakBefore = true;
                        if ("page".equalsIgnoreCase(getAttr(child, "break-after"))) rs.pageBreakAfter = true;
                    } else if ("table-cell-properties".equals(childLocal)) {
                        String bgHex = normalizeOdtHex(getAttr(child, "background-color"), false);
                        if (bgHex != null) rs.cellBgHex = bgHex;
                    } else if ("table-column-properties".equals(childLocal)) {
                        double colW = parseOdtLengthPt(getAttr(child, "column-width"));
                        if (colW > 0) rs.colWidthPt = colW;
                    } else if ("graphic-properties".equals(childLocal)) {
                        String hPos = getAttr(child, "horizontal-pos");
                        if ("center".equalsIgnoreCase(hPos) || "left".equalsIgnoreCase(hPos) || "right".equalsIgnoreCase(hPos)) {
                            rs.graphicHPos = hPos.toLowerCase(Locale.ROOT);
                        }
                    }
                }
            } else if ("list-style".equals(local)) {
                String name = getAttr(el, "name");
                if (name != null) {
                    List<Boolean> levelFlags = new ArrayList<>();
                    NodeList lvl = el.getChildNodes();
                    for (int j = 0; j < lvl.getLength(); j++) {
                        if (!(lvl.item(j) instanceof Element sub)) continue;
                        String sl = sub.getLocalName();
                        if ("list-level-style-number".equals(sl)) {
                            registry.orderedListStyles.add(name);
                            int level = parseIntAttr(sub, "level", levelFlags.size() + 1);
                            while (levelFlags.size() < level) levelFlags.add(null);
                            levelFlags.set(level - 1, Boolean.TRUE);
                        } else if ("list-level-style-bullet".equals(sl)) {
                            int level = parseIntAttr(sub, "level", levelFlags.size() + 1);
                            while (levelFlags.size() < level) levelFlags.add(null);
                            levelFlags.set(level - 1, Boolean.FALSE);
                        }
                    }
                    if (!levelFlags.isEmpty()) registry.listLevelsOrdered.put(name, levelFlags);
                }
            }
        }
    }

    private Map<String, byte[]> indexMediaEntries(Map<String, byte[]> entries) {
        Map<String, byte[]> media = new LinkedHashMap<>();
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            if (e.getValue() == null || e.getValue().length == 0) continue;
            String normalized = normalizeArchivePath(e.getKey());
            String lower = normalized.toLowerCase(Locale.ROOT);
            if (lower.startsWith("pictures/") || lower.startsWith("media/")
                    || lower.startsWith("objectreplacements/")
                    || (!"content.xml".equals(lower) && lower.endsWith("/content.xml"))) {
                media.put(normalized, e.getValue());
            }
        }
        return media;
    }

    private String normalizeArchivePath(String raw) {
        if (raw == null) return "";
        String p = raw.replace('\\', '/').trim();
        while (p.startsWith("./")) p = p.substring(2);
        if (p.startsWith("/")) p = p.substring(1);
        while (p.endsWith("/")) p = p.substring(0, p.length() - 1);
        return p;
    }

    private byte[] lookupMediaBytes(String href, Map<String, byte[]> mediaFiles) {
        if (href == null || href.isBlank() || mediaFiles.isEmpty()) return null;
        String clean = normalizeArchivePath(href);
        byte[] direct = mediaFiles.get(clean);
        if (direct != null) return direct;
        String decoded = clean;
        try { decoded = URLDecoder.decode(clean, StandardCharsets.UTF_8); } catch (Exception ignored) {}
        if (!decoded.equals(clean)) {
            direct = mediaFiles.get(decoded);
            if (direct != null) return direct;
        }
        // Handle <draw:object xlink:href="./Object 1"/> -> ObjectReplacements/Object 1
        String objRep = "ObjectReplacements/" + decoded;
        direct = mediaFiles.get(objRep);
        if (direct != null) return direct;

        for (Map.Entry<String, byte[]> e : mediaFiles.entrySet()) {
            if (e.getKey().equalsIgnoreCase(clean) || e.getKey().equalsIgnoreCase(decoded) || e.getKey().equalsIgnoreCase(objRep)) {
                return e.getValue();
            }
        }
        return null;
    }

    private Element findOfficeText(Document doc) {
        NodeList list = doc.getElementsByTagName("*");
        for (int i = 0; i < list.getLength(); i++) {
            Node n = list.item(i);
            if (n instanceof Element el && "text".equals(el.getLocalName())
                    && el.getParentNode() instanceof Element parent && "body".equals(parent.getLocalName())) {
                return el;
            }
        }
        return null;
    }

    // -------------------------------------------------------------------------
    // Recursive ODT Content Walker
    // -------------------------------------------------------------------------

    private void collectChildren(
            Element container, List<DocBlock> blocks, boolean inList, boolean orderedList, int depth, int[] listCounter,
            StyleRegistry registry, Map<String, byte[]> mediaFiles, Set<String> seenImageHashes, boolean keepImages,
            boolean[] pendingPageBreak, List<String> pendingCodeLines
    ) {
        NodeList children = container.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (!(node instanceof Element el)) continue;
            String local = el.getLocalName();

            if ("soft-page-break".equals(local)) {
                pendingPageBreak[0] = true;
                continue;
            }

            if ("h".equals(local)) {
                flushPendingCodeBlock(pendingCodeLines, blocks);
                String styleName = getAttr(el, "style-name");
                EffectiveStyle hStyle = registry.resolve(styleName, "paragraph");
                int level = resolveHeadingLevel(el, hStyle);
                float hSize = hStyle.fontSizePt() > 0f ? hStyle.fontSizePt() : StructuredDocument.defaultFontSizeForHeading(level);
                boolean defaultBold = !"Heading".equalsIgnoreCase(styleName) ? true : hStyle.bold();

                List<StyledRun> runs = new ArrayList<>();
                List<ImageBlock> inlineImgs = new ArrayList<>();
                collectInlineRuns(el, runs, inlineImgs, hSize,
                        defaultBold, hStyle.italic(), hStyle.underline(), hStyle.strike(), hStyle.code(), null,
                        hStyle.colorHex(), hStyle.fontFamily(), hStyle.highlightHex(),
                        hStyle.align(), registry, mediaFiles, seenImageHashes, keepImages);
                boolean pbBefore = pendingPageBreak[0] || hStyle.pageBreakBefore();
                pendingPageBreak[0] = hStyle.pageBreakAfter();
                if (!runs.isEmpty()) {
                    blocks.add(new ParagraphBlock(runs, level, false, false, 0, 0, hStyle.align(), false, pbBefore));
                }
                blocks.addAll(inlineImgs);
            } else if ("p".equals(local) || "numbered-paragraph".equals(local)) {
                if ("numbered-paragraph".equals(local)) {
                    for (int k = 0; k < el.getChildNodes().getLength(); k++) {
                        if (el.getChildNodes().item(k) instanceof Element sub && "p".equals(sub.getLocalName())) {
                            el = sub;
                            break;
                        }
                    }
                }
                String styleName = getAttr(el, "style-name");
                EffectiveStyle pStyle = registry.resolve(styleName, "paragraph");
                float pSize = pStyle.fontSizePt() > 0f ? pStyle.fontSizePt() : StructuredDocument.BASE_FONT_SIZE;

                List<StyledRun> runs = new ArrayList<>();
                List<ImageBlock> inlineImgs = new ArrayList<>();
                collectInlineRuns(el, runs, inlineImgs, pSize,
                        pStyle.bold(), pStyle.italic(), pStyle.underline(), pStyle.strike(), pStyle.code(), null,
                        pStyle.colorHex(), pStyle.fontFamily(), pStyle.highlightHex(),
                        pStyle.align(), registry, mediaFiles, seenImageHashes, keepImages);

                String plain = runsPlainText(runs).trim();
                boolean pbBefore = pendingPageBreak[0] || pStyle.pageBreakBefore();
                pendingPageBreak[0] = pStyle.pageBreakAfter();

                if (plain.isEmpty() && pStyle.horizontalRuleBorder() && inlineImgs.isEmpty()) {
                    flushPendingCodeBlock(pendingCodeLines, blocks);
                    blocks.add(new HorizontalRuleBlock());
                    continue;
                }

                // Code block grouping for Preformatted / all-monospace paragraphs
                boolean allMono = !runs.isEmpty() && runs.stream().allMatch(r -> r.code() || r.text().isBlank());
                if ((pStyle.code() || allMono) && !inList && inlineImgs.isEmpty() && !plain.isEmpty()) {
                    pendingCodeLines.add(runsPlainText(runs));
                    continue;
                }
                flushPendingCodeBlock(pendingCodeLines, blocks);

                boolean paraInList = inList;
                boolean paraOrdered = orderedList;
                int paraDepth = depth;
                if (!paraInList && pStyle.listStyleName() != null) {
                    paraInList = true;
                    paraOrdered = registry.isListOrdered(pStyle.listStyleName(), 0, false);
                    paraDepth = 0;
                }

                int headingLvl = 0;
                if (!paraInList && !pStyle.blockquote()) {
                    if (pStyle.outlineLevel() > 0) {
                        headingLvl = pStyle.outlineLevel();
                    } else {
                        headingLvl = inferHeadingLevelFromNames(styleName, pStyle.resolvedStyleNames());
                    }
                    if (headingLvl == 0 && !plain.isEmpty()) {
                        headingLvl = inferTypographicalHeadingLevel(runs, plain);
                    }
                }

                if (headingLvl > 0) {
                    List<StyledRun> hRuns = normalizeHeadingRuns(runs, headingLvl);
                    blocks.add(new ParagraphBlock(hRuns, headingLvl, false, false, 0, 0, pStyle.align(), false, pbBefore));
                } else {
                    int idx = paraInList ? (++listCounter[0]) : 0;
                    if (!plain.isEmpty() || (inlineImgs.isEmpty() && !runs.isEmpty()) || pbBefore) {
                        blocks.add(new ParagraphBlock(runs, 0, paraInList, paraOrdered, idx, paraDepth, pStyle.align(), pStyle.blockquote(), pbBefore));
                    }
                }
                blocks.addAll(inlineImgs);
            } else if ("list".equals(local)) {
                flushPendingCodeBlock(pendingCodeLines, blocks);
                String listStyleName = getAttr(el, "style-name");
                int nextDepth = depth + (inList ? 1 : 0);
                boolean isOrdered = registry.isListOrdered(listStyleName, nextDepth, inList ? orderedList : false);
                int[] subCounter = new int[]{0};
                collectChildren(el, blocks, true, isOrdered, nextDepth, subCounter,
                        registry, mediaFiles, seenImageHashes, keepImages, pendingPageBreak, pendingCodeLines);
            } else if ("list-item".equals(local)) {
                collectChildren(el, blocks, true, orderedList, depth, listCounter,
                        registry, mediaFiles, seenImageHashes, keepImages, pendingPageBreak, pendingCodeLines);
            } else if ("frame".equals(local) || "image".equals(local) || "object".equals(local)) {
                flushPendingCodeBlock(pendingCodeLines, blocks);
                Element textBox = findDirectChild(el, "text-box");
                if (textBox != null) {
                    collectChildren(textBox, blocks, inList, orderedList, depth, listCounter,
                            registry, mediaFiles, seenImageHashes, keepImages, pendingPageBreak, pendingCodeLines);
                } else if (keepImages) {
                    extractImagesAndTextBoxes(el, blocks, "center", registry, mediaFiles, seenImageHashes);
                }
            } else if ("table".equals(local)) {
                flushPendingCodeBlock(pendingCodeLines, blocks);
                parseOdtTable(el, blocks, registry, mediaFiles, seenImageHashes, keepImages);
            } else {
                collectChildren(el, blocks, inList, orderedList, depth, listCounter,
                        registry, mediaFiles, seenImageHashes, keepImages, pendingPageBreak, pendingCodeLines);
            }
        }
    }

    private void parseOdtTable(
            Element tableEl, List<DocBlock> blocks, StyleRegistry registry,
            Map<String, byte[]> mediaFiles, Set<String> seenImageHashes, boolean keepImages
    ) {
        List<List<String>> rows = new ArrayList<>();
        List<List<TableCell>> richRows = new ArrayList<>();
        List<String> alignments = new ArrayList<>();
        List<Double> colWidthPts = new ArrayList<>();
        List<ImageBlock> tableImages = new ArrayList<>();
        List<DocBlock> nestedBlocks = new ArrayList<>();
        int explicitHeaderRows = 0;

        List<Element> tableRowElements = new ArrayList<>();
        List<Boolean> rowIsHeaderFlags = new ArrayList<>();

        NodeList tableNodes = tableEl.getChildNodes();
        for (int i = 0; i < tableNodes.getLength(); i++) {
            if (!(tableNodes.item(i) instanceof Element childEl)) continue;
            String childLocal = childEl.getLocalName();
            if ("table-column".equals(childLocal)) {
                String cStyle = getAttr(childEl, "style-name");
                int repeat = Math.min(32, Math.max(1, parseIntAttr(childEl, "number-columns-repeated", 1)));
                RawStyle raw = cStyle != null ? registry.stylesByName.get(cStyle) : null;
                double cw = (raw != null && raw.colWidthPt != null) ? raw.colWidthPt : 0.0;
                if (cw > 0) {
                    for (int k = 0; k < repeat; k++) colWidthPts.add(cw);
                }
            } else if ("table-header-rows".equals(childLocal)) {
                NodeList hdrNodes = childEl.getChildNodes();
                for (int h = 0; h < hdrNodes.getLength(); h++) {
                    if (hdrNodes.item(h) instanceof Element hr && "table-row".equals(hr.getLocalName())) {
                        tableRowElements.add(hr);
                        rowIsHeaderFlags.add(Boolean.TRUE);
                        explicitHeaderRows++;
                    }
                }
            } else if ("table-row-group".equals(childLocal) || "table-rows".equals(childLocal)) {
                NodeList grpNodes = childEl.getChildNodes();
                for (int g = 0; g < grpNodes.getLength(); g++) {
                    if (grpNodes.item(g) instanceof Element gr && "table-row".equals(gr.getLocalName())) {
                        tableRowElements.add(gr);
                        rowIsHeaderFlags.add(Boolean.FALSE);
                    }
                }
            } else if ("table-row".equals(childLocal)) {
                tableRowElements.add(childEl);
                rowIsHeaderFlags.add(Boolean.FALSE);
            }
        }

        for (int r = 0; r < tableRowElements.size(); r++) {
            Element rowEl = tableRowElements.get(r);
            boolean isExplicitHdr = Boolean.TRUE.equals(rowIsHeaderFlags.get(r));
            List<String> cells = new ArrayList<>();
            List<TableCell> richCells = new ArrayList<>();
            NodeList cellNodes = rowEl.getChildNodes();

            for (int c = 0; c < cellNodes.getLength(); c++) {
                if (!(cellNodes.item(c) instanceof Element cellEl)) continue;
                String cellLocal = cellEl.getLocalName();
                if (!"table-cell".equals(cellLocal) && !"covered-table-cell".equals(cellLocal)) continue;

                int repeat = parseIntAttr(cellEl, "number-columns-repeated", 1);
                String cStyle = getAttr(cellEl, "style-name");
                EffectiveStyle cs = registry.resolve(cStyle, "table-cell");
                List<StyledRun> cellRuns = new ArrayList<>();
                String cellAlign = "left";
                boolean firstP = true;

                NodeList cellChildren = cellEl.getChildNodes();
                for (int pc = 0; pc < cellChildren.getLength(); pc++) {
                    if (!(cellChildren.item(pc) instanceof Element celChild)) continue;
                    String cl = celChild.getLocalName();
                    if ("p".equals(cl) || "h".equals(cl)) {
                        String psName = getAttr(celChild, "style-name");
                        EffectiveStyle ps = registry.resolve(psName, "paragraph");
                        if (firstP) {
                            cellAlign = !"left".equals(ps.align()) ? ps.align() : cs.align();
                            firstP = false;
                        } else if (!cellRuns.isEmpty()) {
                            cellRuns.add(new StyledRun(" ", false, false, false, 10.0f));
                        }
                        float sz = ps.fontSizePt() > 0f ? ps.fontSizePt() : (cs.fontSizePt() > 0f ? cs.fontSizePt() : 10.0f);
                        collectInlineRuns(celChild, cellRuns, tableImages, sz,
                                ps.bold() || cs.bold(), ps.italic() || cs.italic(),
                                ps.underline() || cs.underline(), ps.strike() || cs.strike(),
                                ps.code() || cs.code(), null,
                                ps.colorHex() != null ? ps.colorHex() : cs.colorHex(),
                                ps.fontFamily() != null ? ps.fontFamily() : cs.fontFamily(),
                                ps.highlightHex() != null ? ps.highlightHex() : cs.highlightHex(),
                                cellAlign, registry, mediaFiles, seenImageHashes, keepImages);
                    } else if ("frame".equals(cl) || "image".equals(cl) || "object".equals(cl)) {
                        if (keepImages) {
                            extractImagesAndTextBoxes(celChild, tableImages, "center", registry, mediaFiles, seenImageHashes);
                        }
                    } else if ("table".equals(cl)) {
                        parseOdtTable(celChild, nestedBlocks, registry, mediaFiles, seenImageHashes, keepImages);
                    } else if ("list".equals(cl)) {
                        collectChildren(celChild, nestedBlocks, true, false, 0, new int[]{0},
                                registry, mediaFiles, seenImageHashes, keepImages, new boolean[]{false}, new ArrayList<>());
                    }
                }

                String plain = !cellRuns.isEmpty() ? runsPlainText(cellRuns).trim() : normalizeXmlText(cellEl.getTextContent());
                // Skip giant empty column-repeat fillers commonly emitted by LibreOffice Calc/Writer
                if (plain.isEmpty() && repeat > 8 && c == cellNodes.getLength() - 1) continue;
                int boundedRepeat = Math.min(16, Math.max(1, repeat));
                boolean isHdrRow = (explicitHeaderRows > 0) ? isExplicitHdr : (r == 0);
                String bgHex = cs.cellBgHex() != null ? cs.cellBgHex() : (isHdrRow ? "F1F5F9" : null);
                if (isHdrRow && !cellRuns.isEmpty() && cellRuns.stream().noneMatch(StyledRun::bold)) {
                    cellRuns = cellRuns.stream()
                            .map(sr -> new StyledRun(sr.text(), true, sr.italic(), sr.underline(), sr.strikethrough(),
                                    sr.code(), sr.linkUrl(), sr.fontSizePt(), sr.colorHex(), sr.fontFamily(), sr.highlightHex()))
                            .toList();
                }

                TableCell tc = new TableCell(cellRuns, cellAlign, bgHex);
                for (int rep = 0; rep < boundedRepeat; rep++) {
                    cells.add(plain);
                    richCells.add(tc);
                    if (rows.isEmpty()) alignments.add(cellAlign);
                }
            }
            if (!cells.isEmpty() && cells.stream().anyMatch(s -> !s.isEmpty())) {
                rows.add(cells);
                richRows.add(richCells);
            }
        }

        List<Double> fracs = List.of();
        int maxCols = rows.stream().mapToInt(List::size).max().orElse(0);
        if (maxCols > 0 && colWidthPts.size() >= maxCols) {
            List<Double> sliced = colWidthPts.subList(0, maxCols);
            double totalW = sliced.stream().mapToDouble(Double::doubleValue).sum();
            if (totalW > 0) fracs = sliced.stream().map(w -> w / totalW).toList();
        }
        if (!rows.isEmpty()) {
            boolean hasHdr = explicitHeaderRows > 0 || rows.size() > 1;
            blocks.add(new TableBlock(rows, alignments, hasHdr, richRows, fracs));
        }
        blocks.addAll(tableImages);
        blocks.addAll(nestedBlocks);
    }

    private void collectInlineRuns(
            Node parent, List<StyledRun> runs, List<? super ImageBlock> imgs, float fontSize,
            boolean bold, boolean italic, boolean underline, boolean strike, boolean code, String linkUrl,
            String colorHex, String fontFamily, String highlightHex, String enclosingAlign,
            StyleRegistry registry, Map<String, byte[]> mediaFiles, Set<String> seenImageHashes, boolean keepImages
    ) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.TEXT_NODE) {
                String txt = child.getNodeValue();
                if (txt != null && !txt.isEmpty()) {
                    runs.add(new StyledRun(txt.replace('\u00A0', ' '), bold, italic, underline, strike, code, linkUrl,
                            fontSize, colorHex, fontFamily, highlightHex));
                }
            } else if (child instanceof Element el) {
                String local = el.getLocalName();
                if ("s".equals(local)) {
                    int count = Math.max(1, parseIntAttr(el, "c", 1));
                    runs.add(new StyledRun(" ".repeat(count), bold, italic, underline, strike, code, linkUrl,
                            fontSize, colorHex, fontFamily, highlightHex));
                } else if ("tab".equals(local)) {
                    runs.add(new StyledRun("\t", bold, italic, underline, strike, code, linkUrl,
                            fontSize, colorHex, fontFamily, highlightHex));
                } else if ("line-break".equals(local)) {
                    runs.add(new StyledRun(" ", bold, italic, underline, strike, code, linkUrl,
                            fontSize, colorHex, fontFamily, highlightHex));
                } else if ("frame".equals(local) || "image".equals(local) || "object".equals(local)) {
                    if (keepImages) {
                        List<DocBlock> tmp = new ArrayList<>();
                        extractImagesAndTextBoxes(el, tmp, enclosingAlign != null ? enclosingAlign : "center", registry, mediaFiles, seenImageHashes);
                        for (DocBlock b : tmp) {
                            if (b instanceof ImageBlock ib) imgs.add(ib);
                        }
                    }
                } else if ("a".equals(local)) {
                    String href = el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
                    if (href == null || href.isBlank()) href = getAttr(el, "href");
                    collectInlineRuns(el, runs, imgs, fontSize, bold, italic, true, strike, code, href,
                            colorHex, fontFamily, highlightHex, enclosingAlign, registry, mediaFiles, seenImageHashes, keepImages);
                } else if ("span".equals(local)) {
                    String sName = getAttr(el, "style-name");
                    RawStyle direct = sName != null ? registry.stylesByName.get(sName) : null;
                    EffectiveStyle st = sName != null ? registry.resolve(sName, "text") : null;
                    boolean childBold = (direct != null && direct.bold != null) ? direct.bold : (bold || (st != null && st.bold()));
                    boolean childItalic = (direct != null && direct.italic != null) ? direct.italic : (italic || (st != null && st.italic()));
                    boolean childUl = (direct != null && direct.underline != null) ? direct.underline : (underline || (st != null && st.underline()));
                    boolean childSt = (direct != null && direct.strike != null) ? direct.strike : (strike || (st != null && st.strike()));
                    collectInlineRuns(el, runs, imgs,
                            (st != null && st.fontSizePt() > 0f) ? st.fontSizePt() : fontSize,
                            childBold, childItalic, childUl, childSt,
                            code || (st != null && st.code()),
                            linkUrl,
                            (st != null && st.colorHex() != null) ? st.colorHex() : colorHex,
                            (st != null && st.fontFamily() != null) ? st.fontFamily() : fontFamily,
                            (st != null && st.highlightHex() != null) ? st.highlightHex() : highlightHex,
                            enclosingAlign, registry, mediaFiles, seenImageHashes, keepImages);
                } else {
                    collectInlineRuns(el, runs, imgs, fontSize, bold, italic, underline, strike, code, linkUrl,
                            colorHex, fontFamily, highlightHex, enclosingAlign, registry, mediaFiles, seenImageHashes, keepImages);
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // Frame / Image / Chart Extraction
    // -------------------------------------------------------------------------

    private void extractImagesAndTextBoxes(
            Element root, List<? super ImageBlock> outImages, String defaultAlign,
            StyleRegistry registry, Map<String, byte[]> mediaFiles, Set<String> seenImageHashes
    ) {
        if ("image".equals(root.getLocalName()) || "object".equals(root.getLocalName())) {
            ImageBlock ib = decodeImageElement(root, 0, 0, defaultAlign, null, mediaFiles, seenImageHashes);
            if (ib != null) outImages.add(ib);
            return;
        }
        if ("frame".equals(root.getLocalName())) {
            double widthPt = parseOdtLengthPt(getAttr(root, "width"));
            double heightPt = parseOdtLengthPt(getAttr(root, "height"));
            String fStyleName = getAttr(root, "style-name");
            RawStyle fRaw = fStyleName != null ? registry.stylesByName.get(fStyleName) : null;
            String align = (fRaw != null && fRaw.graphicHPos != null) ? fRaw.graphicHPos
                    : (defaultAlign != null ? defaultAlign : "center");
            String altText = extractFrameAltText(root);

            // Pick best single rasterizable image/object replacement inside a frame to prevent multi-representation duplicates
            List<Element> candidates = new ArrayList<>();
            NodeList all = root.getElementsByTagName("*");
            for (int i = 0; i < all.getLength(); i++) {
                if (all.item(i) instanceof Element sub && ("image".equals(sub.getLocalName()) || "object".equals(sub.getLocalName()))) {
                    candidates.add(sub);
                }
            }
            // Prefer standard raster images (png/jpg/webp/bmp/svg) before object replacements
            candidates.sort(Comparator.comparingInt(el -> {
                String href = getXlinkHref(el);
                String low = href != null ? href.toLowerCase(Locale.ROOT) : "";
                if (low.endsWith(".png") || low.endsWith(".jpg") || low.endsWith(".jpeg")) return 0;
                if (low.endsWith(".svg") || low.endsWith(".webp") || low.endsWith(".gif") || low.endsWith(".bmp")) return 1;
                if ("image".equals(el.getLocalName())) return 2;
                return 3;
            }));
            for (Element cand : candidates) {
                ImageBlock ib = decodeImageElement(cand, widthPt, heightPt, align, altText, mediaFiles, seenImageHashes);
                if (ib != null) {
                    outImages.add(ib);
                    return;
                }
            }
            return;
        }
        NodeList kids = root.getElementsByTagName("*");
        for (int i = 0; i < kids.getLength(); i++) {
            if (kids.item(i) instanceof Element sub && "frame".equals(sub.getLocalName())) {
                extractImagesAndTextBoxes(sub, outImages, defaultAlign, registry, mediaFiles, seenImageHashes);
            }
        }
    }

    private ImageBlock decodeImageElement(
            Element imgEl, double widthPt, double heightPt, String align, String altText,
            Map<String, byte[]> mediaFiles, Set<String> seenImageHashes
    ) {
        String href = getXlinkHref(imgEl);
        byte[] data = href != null ? lookupMediaBytes(href, mediaFiles) : null;
        String mimeHint = null;
        if (data == null && "object".equals(imgEl.getLocalName()) && href != null && !href.isBlank()) {
            String cleanHref = normalizeArchivePath(href);
            try { cleanHref = URLDecoder.decode(cleanHref, StandardCharsets.UTF_8); } catch (Exception ignored) {}
            byte[] objXml = lookupMediaBytes(cleanHref + "/content.xml", mediaFiles);
            if (objXml != null) {
                data = OoxmlChartRasterizer.rasterizeOdfChartXmlToPng(objXml, widthPt, heightPt);
                mimeHint = "image/png";
            }
        }
        if (data == null) {
            data = extractInlineBinaryData(imgEl);
        }
        if (data == null || data.length < 12) return null;
        String label = altText != null && !altText.isBlank() ? altText : (href != null ? href : "Embedded ODT image");
        ImageBlock ib = StructuredDocument.buildNormalizedImage(data, mimeHint, widthPt, heightPt, align, label);
        if (ib != null && seenImageHashes.add(StructuredDocument.sha256Hex(ib.imageBytes()))) {
            return ib;
        }
        return null;
    }

    private byte[] extractInlineBinaryData(Element el) {
        NodeList kids = el.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            if (kids.item(i) instanceof Element sub && "binary-data".equals(sub.getLocalName())) {
                String b64 = sub.getTextContent();
                if (b64 != null && !b64.isBlank()) {
                    try {
                        return Base64.getDecoder().decode(b64.replaceAll("\\s+", ""));
                    } catch (IllegalArgumentException ignored) {}
                }
            }
        }
        return null;
    }

    private String extractFrameAltText(Element frame) {
        NodeList kids = frame.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            if (kids.item(i) instanceof Element sub && ("title".equals(sub.getLocalName()) || "desc".equals(sub.getLocalName()))) {
                String txt = sub.getTextContent() != null ? sub.getTextContent().trim() : "";
                if (!txt.isEmpty()) return txt;
            }
        }
        String name = getAttr(frame, "name");
        return name != null && !name.isBlank() ? name : null;
    }

    private String getXlinkHref(Element el) {
        String href = el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
        if (href == null || href.isBlank()) href = getAttr(el, "href");
        return href;
    }

    // -------------------------------------------------------------------------
    // Heading & Run Normalization Helpers
    // -------------------------------------------------------------------------

    private int resolveHeadingLevel(Element hEl, EffectiveStyle hStyle) {
        String lvlAttr = getAttr(hEl, "outline-level");
        if (lvlAttr != null && !lvlAttr.isBlank()) {
            try {
                return Math.max(1, Math.min(6, Integer.parseInt(lvlAttr.trim())));
            } catch (NumberFormatException ignored) {}
        }
        if (hStyle.outlineLevel() > 0) return hStyle.outlineLevel();
        int fromName = inferHeadingLevelFromNames(getAttr(hEl, "style-name"), hStyle.resolvedStyleNames());
        return fromName > 0 ? fromName : 1;
    }

    private int inferHeadingLevelFromNames(String styleName, String resolvedNames) {
        for (String cand : List.of(styleName != null ? styleName : "", resolvedNames != null ? resolvedNames : "")) {
            String lower = cand.toLowerCase(Locale.ROOT);
            if (lower.contains("|title|") || lower.equals("title") || lower.contains("document_20_title")) return 1;
            if (lower.contains("|subtitle|") || lower.equals("subtitle")) return 2;
            Matcher m = HEADING_NAME_PATTERN.matcher(lower);
            if (m.find()) return Math.max(1, Math.min(6, Integer.parseInt(m.group(1))));
        }
        return 0;
    }

    private int inferTypographicalHeadingLevel(List<StyledRun> runs, String plain) {
        if (runs == null || runs.isEmpty() || plain.length() > 140) return 0;
        if (plain.endsWith(".") && plain.length() > 60) return 0;
        float weightedSum = 0f;
        int chars = 0;
        int boldChars = 0;
        float maxPt = 0f;
        for (StyledRun r : runs) {
            String t = r.text() != null ? r.text().trim() : "";
            if (t.isEmpty()) continue;
            chars += t.length();
            if (r.bold()) boldChars += t.length();
            float sz = r.fontSizePt() > 0 ? r.fontSizePt() : StructuredDocument.BASE_FONT_SIZE;
            weightedSum += sz * t.length();
            maxPt = Math.max(maxPt, sz);
        }
        if (chars == 0) return 0;
        float avgPt = weightedSum / chars;
        boolean mostlyBold = boldChars >= chars * 0.8;
        if (maxPt >= 18.0f && (mostlyBold || plain.length() <= 90)) return 1;
        if (avgPt >= 15.0f && (mostlyBold || plain.length() <= 80)) return 2;
        if (avgPt >= 12.5f && mostlyBold && plain.length() <= 90) return 3;
        return 0;
    }

    private List<StyledRun> normalizeHeadingRuns(List<StyledRun> runs, int headingLevel) {
        float fallbackSz = StructuredDocument.defaultFontSizeForHeading(headingLevel);
        List<StyledRun> out = new ArrayList<>(runs.size());
        for (StyledRun sr : runs) {
            float sz = Math.max(sr.fontSizePt() > 0 ? sr.fontSizePt() : fallbackSz, fallbackSz);
            out.add(new StyledRun(sr.text(), true, sr.italic(), sr.underline(), sr.strikethrough(),
                    sr.code(), sr.linkUrl(), sz, sr.colorHex(), sr.fontFamily(), sr.highlightHex()));
        }
        return out;
    }

    private void flushPendingCodeBlock(List<String> pendingCodeLines, List<DocBlock> blocks) {
        if (!pendingCodeLines.isEmpty()) {
            blocks.add(new CodeBlock(String.join("\n", pendingCodeLines), ""));
            pendingCodeLines.clear();
        }
    }

    private String runsPlainText(List<StyledRun> runs) {
        StringBuilder sb = new StringBuilder();
        for (StyledRun sr : runs) {
            if (sr.text() != null) sb.append(sr.text());
        }
        return sb.toString();
    }

    private float parseOdtFontSizePt(String raw) {
        if (raw == null || raw.isBlank()) return 0f;
        String s = raw.trim().toLowerCase(Locale.ROOT);
        try {
            if (s.endsWith("pt")) return Float.parseFloat(s.substring(0, s.length() - 2).trim());
            if (s.endsWith("in")) return Float.parseFloat(s.substring(0, s.length() - 2).trim()) * 72f;
            if (s.endsWith("cm")) return Float.parseFloat(s.substring(0, s.length() - 2).trim()) * 28.3465f;
        } catch (NumberFormatException ignored) {}
        return 0f;
    }

    private double parseOdtLengthPt(String raw) {
        if (raw == null || raw.isBlank()) return 0;
        String s = raw.trim().toLowerCase(Locale.ROOT);
        try {
            if (s.endsWith("pt")) return Double.parseDouble(s.substring(0, s.length() - 2).trim());
            if (s.endsWith("in")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 72.0;
            if (s.endsWith("cm")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 28.3465;
            if (s.endsWith("mm")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 2.83465;
            if (s.endsWith("px")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 0.75;
        } catch (NumberFormatException ignored) {}
        return 0;
    }

    private String normalizeOdtHex(String raw, boolean ignoreBlack) {
        if (raw == null || raw.isBlank()) return null;
        String clean = raw.trim().replace("#", "").toUpperCase(Locale.ROOT);
        if ("TRANSPARENT".equals(clean) || "FFFFFF".equals(clean)) return null;
        if (ignoreBlack && "000000".equals(clean)) return null;
        return clean.matches("[0-9A-F]{6}") ? clean : null;
    }

    private int parseIntAttr(Element el, String localName, int fallback) {
        String v = getAttr(el, localName);
        if (v == null || v.isBlank()) return fallback;
        try { return Integer.parseInt(v.trim()); } catch (NumberFormatException ignored) { return fallback; }
    }

    private Element findDirectChild(Element parent, String localName) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            if (children.item(i) instanceof Element child && localName.equals(child.getLocalName())) {
                return child;
            }
        }
        return null;
    }

    private String getAttr(Element el, String localName) {
        var attrs = el.getAttributes();
        for (int i = 0; i < attrs.getLength(); i++) {
            Node a = attrs.item(i);
            String n = a.getLocalName() != null ? a.getLocalName() : a.getNodeName();
            if (localName.equals(n) || n.endsWith(":" + localName)) {
                return a.getNodeValue();
            }
        }
        return null;
    }

    private String normalizeXmlText(String raw) {
        return raw == null ? "" : raw.replace('\u00A0', ' ').replaceAll("\\s+", " ").trim();
    }
}
