package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Security-hardened HTML/XHTML conversion adapter supporting HTML -> PDF, DOCX, DOC, ODT, RTF, MD, TXT.
 * Strips unsafe scripts, event handlers, iframes/objects/embeds, and blocks external SSRF image fetches
 * while gracefully recovering from malformed HTML tags and preserving formatting, tables, lists, links, and images.
 */
@Component
public class HtmlConversionAdapter extends BaseDocumentAdapter {

    private static final Set<String> TARGETS = Set.of("pdf", "docx", "odt", "rtf", "md", "txt", "pptx", "odp");
    private static final Set<String> VOID_TAGS = Set.of("br", "hr", "img", "image", "meta", "link", "input", "col", "source", "wbr");
    private static final Pattern TAG_OR_TEXT = Pattern.compile("(?is)<(/?)([a-zA-Z0-9:_-]+)([^>]*)>|([^<]+)");
    private static final Pattern NUMERIC_ENTITY = Pattern.compile("&#(x?[0-9a-fA-F]+);");

    @Override
    public String getName() {
        return "html-adapter";
    }

    @Override
    protected String sourceFormat() {
        return "html";
    }

    @Override
    protected Set<String> targetFormats() {
        return TARGETS;
    }

    @Override
    public StructuredDocument parse(Path source, ConversionOptions options) throws Exception {
        String raw = TxtConversionAdapter.readTextSmart(source);
        boolean keepImages = options == null || options.isKeepImages();
        return parseHtmlContent(raw, null, Collections.emptyMap(), keepImages);
    }

    /**
     * Parses HTML or XHTML safely, optionally resolving relative media against an archive entry map (used by EPUB).
     */
    public StructuredDocument parseHtmlContent(String rawHtml, String archiveBasePath, Map<String, byte[]> archiveEntries) {
        return parseHtmlContent(rawHtml, archiveBasePath, archiveEntries, true);
    }

    /**
     * Parses HTML or XHTML safely, optionally resolving relative media against an archive entry map (used by EPUB).
     */
    public StructuredDocument parseHtmlContent(String rawHtml, String archiveBasePath, Map<String, byte[]> archiveEntries, boolean keepImages) {
        if (rawHtml == null || rawHtml.isBlank()) {
            throw new ConversionException("EMPTY_FILE: This HTML document is empty.");
        }

        // Security sanitization: strip BOM, self-closing head/script/style/active tags, declarations, comments, and active subtrees
        String safe = rawHtml
                .replace("\uFEFF", "")
                .replaceAll("(?is)<!--.*?-->", "")
                .replaceAll("(?is)<!\\[CDATA\\[(.*?)\\]\\]>", "$1")
                .replaceAll("(?is)<!doctype\\b[^>]*>", "")
                .replaceAll("(?is)<[!?][^>]*>", "")
                .replaceAll("(?is)<(?:script|style|iframe|object|noscript|head)\\b[^>]*\\/\\s*>", "")
                .replaceAll("(?is)<script\\b[^>]*>.*?</script>", "")
                .replaceAll("(?is)<style\\b[^>]*>.*?</style>", "")
                .replaceAll("(?is)<iframe\\b[^>]*>.*?</iframe>", "")
                .replaceAll("(?is)<object\\b[^>]*>.*?</object>", "")
                .replaceAll("(?is)<embed\\b[^>]*/?>", "")
                .replaceAll("(?is)<noscript\\b[^>]*>.*?</noscript>", "")
                .replaceAll("(?is)<head\\b[^>]*>.*?</head>", extractTitleAndMetaPreserve(rawHtml));

        String title = extractTagInner(rawHtml, "title");
        String author = extractMetaContent(rawHtml, "author");

        List<DocBlock> blocks = new ArrayList<>();
        List<StyledRun> curRuns = new ArrayList<>();
        StringBuilder curText = new StringBuilder();

        int headingLevel = 0;
        boolean bold = false;
        boolean italic = false;
        boolean underline = false;
        boolean strike = false;
        boolean inlineCode = false;
        boolean inPre = false;
        boolean inBlockquote = false;
        String activeLink = null;
        String paraAlign = "left";
        String activeColorHex = null;
        String activeHighlightHex = null;
        String activeFontFamily = null;
        float activeFontSizePt = 0f;
        Deque<String[]> spanStyleStack = new ArrayDeque<>();

        Deque<Boolean> listTypeStack = new ArrayDeque<>(); // true = ordered (<ol>), false = unordered (<ul>)
        Deque<Integer> listCounterStack = new ArrayDeque<>();
        boolean inListItem = false;
        int currentListIndex = 0;
        boolean currentListOrdered = false;

        boolean inTable = false;
        List<List<String>> tableRows = new ArrayList<>();
        List<List<TableCell>> tableRichRows = new ArrayList<>();
        List<String> tableAligns = new ArrayList<>();
        List<String> currentRow = new ArrayList<>();
        List<TableCell> currentRichRow = new ArrayList<>();
        List<StyledRun> cellRuns = new ArrayList<>();
        String cellAlign = "left";
        String cellBgHex = null;
        boolean cellIsHeader = false;
        boolean inCell = false;

        StringBuilder preBuf = new StringBuilder();

        Matcher m = TAG_OR_TEXT.matcher(safe);
        while (m.find()) {
            String textPart = m.group(4);
            if (textPart != null) {
                String decoded = decodeEntities(textPart);
                if (inPre) {
                    preBuf.append(decoded);
                } else {
                    String collapsed = decoded.replace('\r', ' ').replace('\n', ' ').replaceAll("[ \\t]+", " ");
                    if (!collapsed.isEmpty()) {
                        if (curText.length() == 0 && collapsed.equals(" ")) continue;
                        if (curText.length() > 0 && curText.charAt(curText.length() - 1) == ' ' && collapsed.startsWith(" ")) {
                            collapsed = collapsed.substring(1);
                        }
                        curText.append(collapsed);
                    }
                }
                continue;
            }

            boolean closing = "/".equals(m.group(1));
            String rawTag = m.group(2).toLowerCase(Locale.ROOT);
            String tag = rawTag.contains(":") ? rawTag.substring(rawTag.indexOf(':') + 1) : rawTag;
            String attrs = sanitizeAttributes(m.group(3) != null ? m.group(3) : "");
            boolean selfClosing = attrs.trim().endsWith("/") || VOID_TAGS.contains(tag);

            if (tag.equals("title") || tag.equals("head") || tag.equals("meta") || tag.equals("link") || tag.equals("style")) {
                continue;
            }

            if (inPre && !("pre".equals(tag) && closing)) {
                if ("br".equals(tag)) preBuf.append('\n');
                continue;
            }

            switch (tag) {
                case "pre" -> {
                    if (!closing) {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        inPre = true;
                        preBuf.setLength(0);
                    } else {
                        inPre = false;
                        String code = preBuf.toString().stripTrailing();
                        if (!code.isBlank()) {
                            blocks.add(new CodeBlock(code, ""));
                        }
                        preBuf.setLength(0);
                    }
                }
                case "h1", "h2", "h3", "h4", "h5", "h6" -> {
                    if (!closing) {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        headingLevel = Math.min(6, Character.getNumericValue(tag.charAt(1)));
                        paraAlign = extractAlignFromAttr(attrs, "left");
                        String style = extractAttr(attrs, "style");
                        activeColorHex = extractCssColor(style, "color", activeColorHex);
                        activeFontFamily = extractCssFontFamily(style, activeFontFamily);
                        activeFontSizePt = extractCssFontSizePt(style, activeFontSizePt);
                    } else {
                        flushParagraphBlock(curRuns, curText, headingLevel, false, false, 0, 0,
                                paraAlign, false, true, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        headingLevel = 0;
                        paraAlign = "left";
                        activeColorHex = null;
                        activeFontFamily = null;
                        activeFontSizePt = 0f;
                    }
                }
                case "p", "div", "section", "article", "header", "footer",
                        "figure", "figcaption", "aside", "main", "nav",
                        "dl", "dt", "dd", "caption", "summary", "details", "address", "legend" -> {
                    if (inCell) {
                        if (closing && curText.length() > 0 && curText.charAt(curText.length() - 1) != ' ') curText.append(' ');
                        break;
                    }
                    if (!closing) {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        String aligned = extractAlignFromAttr(attrs, "");
                        if (!aligned.isEmpty()) paraAlign = aligned;
                        String style = extractAttr(attrs, "style");
                        if (style != null) {
                            activeColorHex = extractCssColor(style, "color", activeColorHex);
                            activeFontFamily = extractCssFontFamily(style, activeFontFamily);
                            activeFontSizePt = extractCssFontSizePt(style, activeFontSizePt);
                        }
                    } else {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        paraAlign = "left";
                        if ("p".equals(tag)) {
                            inListItem = false;
                            activeColorHex = null;
                            activeFontFamily = null;
                            activeFontSizePt = 0f;
                        }
                    }
                }
                case "span", "font" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    if (!closing) {
                        flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                                activeColorHex, activeFontFamily, activeHighlightHex);
                        spanStyleStack.push(new String[]{
                                activeColorHex, activeFontFamily, activeHighlightHex, String.valueOf(activeFontSizePt), String.valueOf(bold), String.valueOf(italic), String.valueOf(underline)
                        });
                        String style = extractAttr(attrs, "style");
                        if (style != null) {
                            String c = extractCssColor(style, "color", null);
                            if (c != null) activeColorHex = c;
                            String bg = extractCssColor(style, "background-color", extractCssColor(style, "background", null));
                            if (bg != null) activeHighlightHex = bg;
                            String ff = extractCssFontFamily(style, null);
                            if (ff != null) activeFontFamily = ff;
                            float sz = extractCssFontSizePt(style, 0f);
                            if (sz > 0f) activeFontSizePt = sz;
                            if (style.toLowerCase(Locale.ROOT).contains("font-weight") && (style.contains("bold") || style.contains("700"))) bold = true;
                            if (style.toLowerCase(Locale.ROOT).contains("font-style") && style.contains("italic")) italic = true;
                            if (style.toLowerCase(Locale.ROOT).contains("underline")) underline = true;
                        }
                        String face = extractAttr(attrs, "face");
                        if (face != null) activeFontFamily = StructuredDocument.sanitizeFontFamily(face);
                        String colorAttr = extractAttr(attrs, "color");
                        if (colorAttr != null) {
                            String parsed = parseCssColorValue(colorAttr);
                            if (parsed != null) activeColorHex = parsed;
                        }
                    } else {
                        flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                                activeColorHex, activeFontFamily, activeHighlightHex);
                        if (!spanStyleStack.isEmpty()) {
                            String[] prev = spanStyleStack.pop();
                            activeColorHex = prev[0];
                            activeFontFamily = prev[1];
                            activeHighlightHex = prev[2];
                            activeFontSizePt = Float.parseFloat(prev[3]);
                            bold = Boolean.parseBoolean(prev[4]);
                            italic = Boolean.parseBoolean(prev[5]);
                            underline = Boolean.parseBoolean(prev[6]);
                        }
                    }
                }
                case "mark" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt : StructuredDocument.BASE_FONT_SIZE;
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    activeHighlightHex = closing ? null : "FEF08A";
                }
                case "blockquote" -> {
                    if (!closing) {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        inBlockquote = true;
                    } else {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, true, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        inBlockquote = false;
                    }
                }
                case "ul", "ol" -> {
                    flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                            Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                            activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                    if (!closing) {
                        listTypeStack.push("ol".equals(tag));
                        listCounterStack.push(0);
                    } else {
                        if (!listTypeStack.isEmpty()) listTypeStack.pop();
                        if (!listCounterStack.isEmpty()) listCounterStack.pop();
                        inListItem = false;
                    }
                }
                case "li" -> {
                    if (!closing) {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        inListItem = true;
                        currentListOrdered = !listTypeStack.isEmpty() && listTypeStack.peek();
                        if (!listCounterStack.isEmpty()) {
                            currentListIndex = listCounterStack.pop() + 1;
                            listCounterStack.push(currentListIndex);
                        } else {
                            currentListIndex = 1;
                        }
                    } else {
                        flushParagraphBlock(curRuns, curText, headingLevel, true, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        inListItem = false;
                    }
                }
                case "br" -> curText.append(' ');
                case "hr" -> {
                    flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                            Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                            activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                    blocks.add(new HorizontalRuleBlock());
                }
                case "b", "strong" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    bold = !closing;
                }
                case "i", "em" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    italic = !closing;
                }
                case "u" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    underline = !closing;
                }
                case "s", "del", "strike" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    strike = !closing;
                }
                case "code", "kbd", "samp" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    inlineCode = !closing;
                }
                case "a" -> {
                    float fSz = activeFontSizePt > 0 ? activeFontSizePt
                            : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
                    flushRun(inCell ? cellRuns : curRuns, curText, bold, italic, underline, strike, inlineCode, activeLink, fSz,
                            activeColorHex, activeFontFamily, activeHighlightHex);
                    if (!closing) {
                        String href = extractAttr(attrs, "href");
                        activeLink = StructuredDocumentRenderer.isSafeHyperlink(href) ? href : null;
                    } else {
                        activeLink = null;
                    }
                }
                case "table" -> {
                    if (!closing) {
                        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                        inTable = true;
                        tableRows = new ArrayList<>();
                        tableRichRows = new ArrayList<>();
                        tableAligns = new ArrayList<>();
                    } else {
                        if (!currentRow.isEmpty()) {
                            tableRows.add(new ArrayList<>(currentRow));
                            tableRichRows.add(new ArrayList<>(currentRichRow));
                            currentRow.clear();
                            currentRichRow.clear();
                        }
                        if (!tableRows.isEmpty()) {
                            blocks.add(new TableBlock(tableRows, tableAligns, true, tableRichRows, List.of()));
                        }
                        inTable = false;
                        inCell = false;
                        tableRows = new ArrayList<>();
                        tableRichRows = new ArrayList<>();
                        tableAligns = new ArrayList<>();
                    }
                }
                case "tr" -> {
                    if (!inTable) inTable = true;
                    if (!closing) {
                        currentRow = new ArrayList<>();
                        currentRichRow = new ArrayList<>();
                    } else {
                        if (inCell) {
                            finalizeHtmlCell(curText, cellRuns, cellIsHeader, cellAlign, cellBgHex, bold, italic, underline, strike, inlineCode, activeLink,
                                    activeColorHex, activeFontFamily, activeHighlightHex, currentRow, currentRichRow, tableRows.isEmpty() ? tableAligns : null);
                            inCell = false;
                        }
                        if (!currentRow.isEmpty()) {
                            tableRows.add(new ArrayList<>(currentRow));
                            tableRichRows.add(new ArrayList<>(currentRichRow));
                            currentRow.clear();
                            currentRichRow.clear();
                        }
                    }
                }
                case "td", "th" -> {
                    if (!closing) {
                        inCell = true;
                        cellIsHeader = "th".equals(tag);
                        cellRuns = new ArrayList<>();
                        curText.setLength(0);
                        cellAlign = extractAlignFromAttr(attrs, "left");
                        String style = extractAttr(attrs, "style");
                        cellBgHex = extractCssColor(style, "background-color", extractCssColor(style, "background", cellIsHeader ? "F1F5F9" : null));
                    } else if (inCell) {
                        finalizeHtmlCell(curText, cellRuns, cellIsHeader, cellAlign, cellBgHex, bold, italic, underline, strike, inlineCode, activeLink,
                                activeColorHex, activeFontFamily, activeHighlightHex, currentRow, currentRichRow, tableRows.isEmpty() ? tableAligns : null);
                        inCell = false;
                    }
                }
                case "img", "image" -> {
                    if (keepImages && (!closing || selfClosing)) {
                        String src = extractAttr(attrs, "src");
                        if (src == null || src.isBlank()) src = extractAttr(attrs, "href");
                        String alt = extractAttr(attrs, "alt");
                        ImageBlock ib = resolveImage(src, alt, archiveBasePath, archiveEntries);
                        if (ib != null) {
                            flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                                    Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                                    activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);
                            blocks.add(ib);
                        }
                    }
                }
                default -> {}
            }
        }

        if (inPre && preBuf.length() > 0) {
            blocks.add(new CodeBlock(preBuf.toString().stripTrailing(), ""));
        }
        if (inCell) {
            finalizeHtmlCell(curText, cellRuns, cellIsHeader, cellAlign, cellBgHex, bold, italic, underline, strike, inlineCode, activeLink,
                    activeColorHex, activeFontFamily, activeHighlightHex, currentRow, currentRichRow, tableRows.isEmpty() ? tableAligns : null);
        }
        if (!currentRow.isEmpty()) {
            tableRows.add(currentRow);
            tableRichRows.add(currentRichRow);
        }
        if (!tableRows.isEmpty()) {
            blocks.add(new TableBlock(tableRows, tableAligns, true, tableRichRows, List.of()));
        }

        flushParagraphBlock(curRuns, curText, headingLevel, inListItem, currentListOrdered, currentListIndex,
                Math.max(0, listTypeStack.size() - 1), paraAlign, inBlockquote, bold, italic, underline, strike, inlineCode, activeLink,
                activeColorHex, activeFontFamily, activeHighlightHex, activeFontSizePt, blocks);

        return new StructuredDocument(new Metadata(title, author, "en"), blocks);
    }

    private void finalizeHtmlCell(
            StringBuilder curText, List<StyledRun> cellRuns, boolean cellIsHeader, String cellAlign, String cellBgHex,
            boolean bold, boolean italic, boolean underline, boolean strike, boolean code, String linkUrl,
            String colorHex, String fontFamily, String highlightHex,
            List<String> currentRow, List<TableCell> currentRichRow, List<String> headerAligns
    ) {
        flushRun(cellRuns, curText, bold || cellIsHeader, italic, underline, strike, code, linkUrl, 10.0f,
                colorHex, fontFamily, highlightHex);
        List<StyledRun> trimmed = new ArrayList<>();
        for (int i = 0; i < cellRuns.size(); i++) {
            StyledRun r = cellRuns.get(i);
            String t = r.text() != null ? r.text() : "";
            if (i == 0) t = t.stripLeading();
            if (i == cellRuns.size() - 1) t = t.stripTrailing();
            if (!t.isEmpty()) {
                trimmed.add(new StyledRun(t, r.bold() || cellIsHeader, r.italic(), r.underline(), r.strikethrough(),
                        r.code(), r.linkUrl(), r.fontSizePt(), r.colorHex(), r.fontFamily(), r.highlightHex()));
            }
        }
        TableCell tc = new TableCell(trimmed, cellAlign, cellBgHex);
        currentRow.add(tc.plainText());
        currentRichRow.add(tc);
        if (headerAligns != null) headerAligns.add(cellAlign != null ? cellAlign : "left");
        cellRuns.clear();
    }

    private void flushRun(List<StyledRun> runs, StringBuilder textBuf, boolean bold, boolean italic,
                          boolean underline, boolean strike, boolean code, String linkUrl, float fontSize,
                          String colorHex, String fontFamily, String highlightHex) {
        if (textBuf.length() == 0) return;
        String str = textBuf.toString();
        textBuf.setLength(0);
        if (!str.isEmpty()) {
            runs.add(new StyledRun(str, bold, italic, underline || linkUrl != null, strike, code, linkUrl, fontSize,
                    colorHex, fontFamily, highlightHex));
        }
    }

    private void flushParagraphBlock(
            List<StyledRun> runs, StringBuilder textBuf, int headingLevel, boolean isListItem, boolean ordered,
            int listIdx, int listDepth, String align, boolean quote, boolean bold, boolean italic,
            boolean underline, boolean strike, boolean code, String linkUrl,
            String colorHex, String fontFamily, String highlightHex, float explicitFontSizePt, List<DocBlock> blocks
    ) {
        float fontSize = explicitFontSizePt > 0 ? explicitFontSizePt
                : (headingLevel > 0 ? StructuredDocument.defaultFontSizeForHeading(headingLevel) : StructuredDocument.BASE_FONT_SIZE);
        flushRun(runs, textBuf, bold, italic, underline, strike, code, linkUrl, fontSize, colorHex, fontFamily, highlightHex);
        if (runs.isEmpty()) return;
        String combined = runs.stream().map(StyledRun::text).reduce("", String::concat).trim();
        if (combined.isEmpty()) {
            runs.clear();
            return;
        }

        List<StyledRun> normalized = new ArrayList<>();
        for (int idx = 0; idx < runs.size(); idx++) {
            StyledRun r = runs.get(idx);
            String t = r.text();
            if (idx == 0) t = t.stripLeading();
            if (idx == runs.size() - 1) t = t.stripTrailing();
            if (!t.isEmpty()) {
                normalized.add(new StyledRun(
                        t,
                        r.bold() || headingLevel > 0,
                        r.italic(),
                        r.underline(),
                        r.strikethrough(),
                        r.code(),
                        r.linkUrl(),
                        r.fontSizePt() > 0 ? r.fontSizePt() : fontSize,
                        r.colorHex(),
                        r.fontFamily(),
                        r.highlightHex()
                ));
            }
        }
        runs.clear();
        if (!normalized.isEmpty()) {
            blocks.add(new ParagraphBlock(
                    normalized,
                    headingLevel, isListItem, ordered, listIdx, listDepth, align != null ? align : "left", quote, false
            ));
        }
    }

    private String extractCssFontFamily(String style, String fallback) {
        if (style == null || style.isBlank()) return fallback;
        Matcher m = Pattern.compile("(?i)font-family\\s*:\\s*([^;]+)").matcher(style);
        if (m.find()) {
            String clean = StructuredDocument.sanitizeFontFamily(m.group(1));
            if (clean != null) return clean;
        }
        return fallback;
    }

    private float extractCssFontSizePt(String style, float fallback) {
        if (style == null || style.isBlank()) return fallback;
        Matcher m = Pattern.compile("(?i)font-size\\s*:\\s*([0-9.]+)\\s*(pt|px)").matcher(style);
        if (m.find()) {
            try {
                float v = Float.parseFloat(m.group(1));
                float pt = "px".equalsIgnoreCase(m.group(2)) ? v * 0.75f : v;
                if (pt >= 7f && pt <= 96f) return pt;
            } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    private String extractCssColor(String style, String propName, String fallback) {
        if (style == null || style.isBlank()) return fallback;
        Matcher m = Pattern.compile("(?i)(?:^|;)\\s*" + Pattern.quote(propName) + "\\s*:\\s*([^;]+)").matcher(style);
        if (m.find()) {
            String parsed = parseCssColorValue(m.group(1));
            if (parsed != null) return parsed;
        }
        return fallback;
    }

    private String parseCssColorValue(String val) {
        if (val == null || val.isBlank()) return null;
        String s = val.trim().toLowerCase(Locale.ROOT);
        if (s.startsWith("#")) {
            String hex = s.substring(1);
            if (hex.length() == 3) {
                hex = "" + hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
            }
            return StructuredDocument.normalizeHex6(hex);
        }
        Matcher rgb = Pattern.compile("rgb\\s*\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)").matcher(s);
        if (rgb.find()) {
            int r = Math.min(255, Integer.parseInt(rgb.group(1)));
            int g = Math.min(255, Integer.parseInt(rgb.group(2)));
            int b = Math.min(255, Integer.parseInt(rgb.group(3)));
            return String.format("%02X%02X%02X", r, g, b);
        }
        return switch (s) {
            case "red" -> "DC2626";
            case "crimson", "darkred" -> "991B1B";
            case "blue" -> "2563EB";
            case "navy", "darkblue" -> "1E3A8A";
            case "green" -> "16A34A";
            case "darkgreen" -> "166534";
            case "yellow" -> "FEF08A";
            case "orange" -> "EA580C";
            case "purple" -> "7C3AED";
            case "gray", "grey" -> "64748B";
            default -> null;
        };
    }

    private ImageBlock resolveImage(String src, String alt, String basePath, Map<String, byte[]> archiveEntries) {
        if (src == null || src.isBlank()) return null;
        String trimmed = src.trim();
        String lower = trimmed.toLowerCase(Locale.ROOT);
        if (lower.startsWith("data:image/")) {
            int comma = trimmed.indexOf(',');
            if (comma > 0 && trimmed.substring(0, comma).toLowerCase(Locale.ROOT).contains(";base64")) {
                String mime = trimmed.substring(5, trimmed.indexOf(';'));
                try {
                    byte[] raw = Base64.getDecoder().decode(trimmed.substring(comma + 1).replaceAll("\\s+", ""));
                    return StructuredDocument.buildNormalizedImage(raw, mime, 0, 0, "center", alt);
                } catch (Exception ignored) {}
            }
            return null;
        }
        // Strictly block remote HTTP(S) resource fetching (SSRF prevention)
        if (lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("javascript:")) {
            return null;
        }
        if (archiveEntries != null && !archiveEntries.isEmpty()) {
            String decodedTrimmed = decodePercentPreservingPlus(trimmed);
            byte[] data = lookupArchiveEntry(archiveEntries, SafeArchiveSupport.resolveRelativeEntryPath(basePath, decodedTrimmed));
            if (data == null && !decodedTrimmed.equals(trimmed)) {
                data = lookupArchiveEntry(archiveEntries, SafeArchiveSupport.resolveRelativeEntryPath(basePath, trimmed));
            }
            if (data == null) {
                String plainFileName = decodedTrimmed.contains("/")
                        ? decodedTrimmed.substring(decodedTrimmed.lastIndexOf('/') + 1)
                        : decodedTrimmed;
                if (!plainFileName.isBlank()) {
                    for (Map.Entry<String, byte[]> e : archiveEntries.entrySet()) {
                        String keyName = e.getKey().contains("/")
                                ? e.getKey().substring(e.getKey().lastIndexOf('/') + 1)
                                : e.getKey();
                        if (keyName.equalsIgnoreCase(plainFileName)) {
                            data = e.getValue();
                            break;
                        }
                    }
                }
            }
            if (data != null) {
                return StructuredDocument.buildNormalizedImage(data, null, 0, 0, "center", alt);
            }
        }
        return null;
    }

    private static byte[] lookupArchiveEntry(Map<String, byte[]> archiveEntries, String resolvedPath) {
        if (resolvedPath == null || resolvedPath.isEmpty()) return null;
        byte[] direct = archiveEntries.get(resolvedPath);
        if (direct != null) return direct;
        for (Map.Entry<String, byte[]> e : archiveEntries.entrySet()) {
            if (e.getKey().equalsIgnoreCase(resolvedPath)) {
                return e.getValue();
            }
        }
        return null;
    }

    public static String decodePercentPreservingPlus(String value) {
        if (value == null || !value.contains("%")) return value;
        ByteArrayOutputStream out = new ByteArrayOutputStream(value.length());
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '%' && i + 2 < value.length()) {
                int hi = Character.digit(value.charAt(i + 1), 16);
                int lo = Character.digit(value.charAt(i + 2), 16);
                if (hi >= 0 && lo >= 0) {
                    out.write((hi << 4) | lo);
                    i += 2;
                    continue;
                }
            }
            byte[] chBytes = String.valueOf(c).getBytes(StandardCharsets.UTF_8);
            out.write(chBytes, 0, chBytes.length);
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    private String sanitizeAttributes(String attrs) {
        return attrs.replaceAll("(?is)\\son[a-z]+\\s*=\\s*(?:\"[^\"]*\"|'[^']*'|\\S+)", "");
    }

    private String extractAttr(String attrs, String name) {
        Matcher m = Pattern.compile("(?is)(?:^|\\s)(?:[a-z]+:)?" + Pattern.quote(name) + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'>]+))").matcher(attrs);
        if (m.find()) {
            return m.group(1) != null ? m.group(1) : (m.group(2) != null ? m.group(2) : m.group(3));
        }
        return null;
    }

    private String extractAlignFromAttr(String attrs, String fallback) {
        String align = extractAttr(attrs, "align");
        if (align == null) {
            String style = extractAttr(attrs, "style");
            if (style != null) {
                Matcher m = Pattern.compile("(?i)text-align\\s*:\\s*(left|center|right|justify)").matcher(style);
                if (m.find()) align = m.group(1);
            }
        }
        if (align == null) return fallback;
        String lower = align.toLowerCase(Locale.ROOT).trim();
        return Set.of("left", "center", "right", "justify").contains(lower) ? lower : fallback;
    }

    private String extractTitleAndMetaPreserve(String rawHtml) {
        return "";
    }

    private String extractTagInner(String html, String tag) {
        Matcher m = Pattern.compile("(?is)<" + tag + "\\b[^>]*>(.*?)</" + tag + ">").matcher(html);
        return m.find() ? decodeEntities(m.group(1).replaceAll("<[^>]+>", "")).trim() : null;
    }

    private String extractMetaContent(String html, String name) {
        Matcher m = Pattern.compile("(?is)<meta\\b[^>]*name\\s*=\\s*[\"']" + Pattern.quote(name) + "[\"'][^>]*content\\s*=\\s*[\"']([^\"']*)[\"'][^>]*>").matcher(html);
        if (m.find()) return decodeEntities(m.group(1)).trim();
        return null;
    }

    public static String decodeEntities(String s) {
        if (s == null || s.isEmpty()) return "";
        String out = s.replace("&nbsp;", " ")
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&mdash;", "\u2014")
                .replace("&ndash;", "\u2013")
                .replace("&hellip;", "\u2026")
                .replace("&copy;", "\u00A9");
        Matcher num = NUMERIC_ENTITY.matcher(out);
        StringBuilder sb = new StringBuilder();
        while (num.find()) {
            String tok = num.group(1);
            String repl = "";
            try {
                int cp = tok.startsWith("x") || tok.startsWith("X")
                        ? Integer.parseInt(tok.substring(1), 16)
                        : Integer.parseInt(tok);
                if (Character.isValidCodePoint(cp)) repl = new String(Character.toChars(cp));
            } catch (Exception ignored) {}
            num.appendReplacement(sb, Matcher.quoteReplacement(repl));
        }
        num.appendTail(sb);
        return sb.toString();
    }
}
