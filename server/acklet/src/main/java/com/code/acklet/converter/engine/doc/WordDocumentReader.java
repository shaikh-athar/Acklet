package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.openxml4j.opc.PackagePart;
import org.apache.poi.openxml4j.opc.PackageRelationship;
import org.apache.poi.openxml4j.opc.TargetMode;
import org.apache.poi.poifs.filesystem.DirectoryEntry;
import org.apache.poi.poifs.filesystem.DocumentEntry;
import org.apache.poi.poifs.filesystem.DocumentInputStream;
import org.apache.poi.poifs.filesystem.Entry;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.util.LittleEndian;
import org.apache.poi.xwpf.usermodel.*;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Rich parser converting DOCX and legacy DOC (OOXML, RTF-wrapped, HTML-saved, native textutil, or binary OLE2)
 * into the canonical {@link StructuredDocument} model while preserving headings, style inheritance,
 * bold/italic/underline/strikethrough/monospace/color formatting, hyperlinks, ordered & unordered lists,
 * blockquotes, code blocks, tables, and embedded images.
 */
@Slf4j
public final class WordDocumentReader {

    private static final Pattern HEADING_NAME_PATTERN = Pattern.compile(
            "(?:heading|titre|überschrift|uberschrift|encabezado|título|titulo|nagłówek|naglowek|заголовок)\\s*([1-6])",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern BULLET_PREFIX = Pattern.compile("^(?:[•◦▪▫●○\\-*]\\s+)");
    private static final Pattern ORDERED_PREFIX = Pattern.compile("^(\\d{1,3})[.)]\\s+(.+)$");
    private static final Pattern XML_BOOL_TAG_TEMPLATE = Pattern.compile("<w:([a-zA-Z0-9]+)(?:\\s+[^>]*)?/?>");
    private static final Pattern REL_ID_PATTERN = Pattern.compile("(?:r:embed|r:id|r:link|o:relid)=\"(rId[^\"]+)\"");
    private static final Pattern CHART_REL_PATTERN = Pattern.compile("<c:chart[^>]*?r:id=\"(rId[^\"]+)\"");
    private static final Pattern EXTENT_PATTERN = Pattern.compile("<wp:extent[^>]*?cx=\"(\\d+)\"[^>]*?cy=\"(\\d+)\"");

    private WordDocumentReader() {}

    public static StructuredDocument parse(
            Path source,
            String inputExt,
            RtfConversionAdapter rtfAdapter,
            HtmlConversionAdapter htmlAdapter,
            ConversionOptions options
    ) throws Exception {
        String ext = inputExt != null ? inputExt.toLowerCase(Locale.ROOT).trim() : "";
        boolean keepImages = options == null || options.isKeepImages();
        if ("docx".equals(ext)) {
            return parseDocx(source, keepImages);
        }
        if ("doc".equals(ext)) {
            return parseDoc(source, rtfAdapter, htmlAdapter, options);
        }
        throw new ConversionException("UNSUPPORTED_PAIR: Unsupported Word format: " + inputExt);
    }

    public static StructuredDocument parseDoc(
            Path source,
            RtfConversionAdapter rtfAdapter,
            HtmlConversionAdapter htmlAdapter,
            ConversionOptions options
    ) throws Exception {
        boolean keepImages = options == null || options.isKeepImages();
        byte[] header = readHeaderBytes(source, 8);
        if (isZipHeader(header)) {
            return parseDocx(source, keepImages);
        }
        if (isRtfHeader(header) && rtfAdapter != null) {
            return rtfAdapter.parse(source, options);
        }
        if (isHtmlPrefix(source) && htmlAdapter != null) {
            return htmlAdapter.parse(source, options);
        }
        if (isOle2Header(header)) {
            StructuredDocument richBinary = BinaryDocReader.parse(source, keepImages);
            if (richBinary != null && richBinary.hasContent()) {
                return richBinary;
            }

            List<ImageBlock> oleImages = keepImages ? extractOle2EmbeddedImages(source) : List.of();
            Path tmpRtf = Files.createTempFile("acklet-doc-conv-", ".rtf");
            try {
                if (rtfAdapter != null && convertDocWithNativeTextutilTo(source, tmpRtf, "rtf")) {
                    try {
                        StructuredDocument parsedRtf = rtfAdapter.parse(tmpRtf, options);
                        if (parsedRtf != null && parsedRtf.hasContent()) {
                            return (keepImages && !oleImages.isEmpty())
                                    ? mergeMissingImages(parsedRtf, oleImages)
                                    : parsedRtf;
                        }
                    } catch (Exception ex) {
                        log.debug("Falling back from textutil rtf: {}", ex.getMessage());
                    }
                }
            } finally {
                try {
                    Files.deleteIfExists(tmpRtf);
                } catch (IOException ignored) {}
            }

            Path tmpDocx = Files.createTempFile("acklet-doc-conv-", ".docx");
            try {
                if (convertDocWithNativeTextutil(source, tmpDocx)) {
                    try {
                        StructuredDocument parsed = parseDocx(tmpDocx, keepImages);
                        if (parsed != null && parsed.hasContent()) {
                            if (keepImages && !oleImages.isEmpty()) {
                                return mergeMissingImages(parsed, oleImages);
                            }
                            return parsed;
                        }
                    } catch (Exception ex) {
                        log.debug("Falling back from textutil docx to pure-Java OLE2 reader: {}", ex.getMessage());
                    }
                }
            } finally {
                try {
                    Files.deleteIfExists(tmpDocx);
                } catch (IOException ignored) {}
            }

            StructuredDocument oleDoc = readBinaryOle2Doc(source, oleImages);
            if (oleDoc != null && oleDoc.hasContent()) {
                return oleDoc;
            }
            throw new ConversionException("CORRUPTED_FILE: Could not extract readable content from this legacy .doc document.");
        }

        // UTF-8 plain text saved with .doc extension
        List<String> lines = Files.readAllLines(source, StandardCharsets.UTF_8);
        List<DocBlock> blocks = new ArrayList<>();
        for (String line : lines) {
            String t = line.trim();
            if (!t.isEmpty()) {
                blocks.add(new ParagraphBlock(
                        List.of(new StyledRun(t, false, false, false, StructuredDocument.BASE_FONT_SIZE)),
                        0, false, "left", false
                ));
            }
        }
        return new StructuredDocument(Metadata.EMPTY, blocks);
    }

    public static StructuredDocument parseDocx(Path source) throws IOException {
        return parseDocx(source, true);
    }

    public static StructuredDocument parseDocx(Path source, boolean keepImages) throws IOException {
        List<DocBlock> blocks = new ArrayList<>();
        Metadata metadata = Metadata.EMPTY;
        Map<String, Integer> orderedCounters = new HashMap<>();
        Set<String> seenImageHashes = new HashSet<>();

        try (InputStream is = Files.newInputStream(source);
             XWPFDocument docx = new XWPFDocument(is)) {
            try {
                var core = docx.getProperties().getCoreProperties();
                if (core != null) {
                    metadata = new Metadata(core.getTitle(), core.getCreator(), "en");
                }
            } catch (Exception ignored) {}

            XWPFStyles styles = docx.getStyles();
            String docDefaultRPrXml = extractDocDefaultRPrXml(docx);

            List<String> pendingCodeLines = new ArrayList<>();

            for (IBodyElement elem : docx.getBodyElements()) {
                if (elem instanceof XWPFParagraph p) {
                    boolean pageBreak = p.isPageBreak();
                    String align = resolveAlignment(p.getAlignment());

                    StyleChainInfo paraStyleInfo = resolveStyleChain(styles, p.getStyle(), docDefaultRPrXml);
                    String pPrRPrXml = extractParagraphPPrRPrXml(p);
                    int xmlOutlineLvl = resolveParagraphOutlineLevel(p, paraStyleInfo);
                    int explicitHeadingLevel = resolveHeadingLevelFromStyle(p.getStyle(), paraStyleInfo.styleName(), xmlOutlineLvl);
                    boolean blockquote = isBlockquoteStyle(p.getStyle(), paraStyleInfo.styleName());
                    boolean isCodeStyle = isCodeParagraphStyle(p.getStyle(), paraStyleInfo.styleName());

                    boolean isNumList = p.getNumID() != null;
                    boolean orderedList = false;
                    int listDepth = 0;
                    int listIndex = 0;
                    if (isNumList) {
                        BigInteger ilvl = p.getNumIlvl();
                        listDepth = ilvl != null ? Math.max(0, ilvl.intValue()) : 0;
                        String numFmt = p.getNumFmt();
                        orderedList = numFmt != null && !numFmt.equalsIgnoreCase("bullet");
                        if (orderedList) {
                            String counterKey = p.getNumID() + ":" + listDepth;
                            listIndex = orderedCounters.getOrDefault(counterKey, 0) + 1;
                            orderedCounters.put(counterKey, listIndex);
                        }
                    }

                    List<StyledRun> runs = new ArrayList<>();
                    List<ImageBlock> paragraphImages = new ArrayList<>();

                    for (XWPFRun run : p.getRuns()) {
                        try {
                            if (run.getCTR() != null && !run.getCTR().getBrList().isEmpty() && runs.isEmpty()) {
                                pageBreak = true;
                            }
                        } catch (Exception ignored) {}

                        String text = run.text();
                        if (text != null && !text.isEmpty()) {
                            String runStyleXml = extractStyleRPrXml(styles, run.getStyle());
                            String runRPrXml = extractRunRPrXml(run);

                            boolean bold = resolveBooleanProp("b", runRPrXml,
                                    resolveBooleanProp("b", runStyleXml,
                                            resolveBooleanProp("b", pPrRPrXml, paraStyleInfo.bold())));
                            if (!bold) {
                                try {
                                    bold = run.isBold();
                                } catch (Exception ignored) {}
                            }

                            boolean italic = resolveBooleanProp("i", runRPrXml,
                                    resolveBooleanProp("i", runStyleXml,
                                            resolveBooleanProp("i", pPrRPrXml, paraStyleInfo.italic())));
                            if (!italic) {
                                try {
                                    italic = run.isItalic();
                                } catch (Exception ignored) {}
                            }

                            boolean underline = resolveUnderlineProp(run, runRPrXml, runStyleXml, pPrRPrXml, paraStyleInfo.underline());
                            boolean strike = resolveBooleanProp("strike", runRPrXml,
                                    resolveBooleanProp("strike", runStyleXml,
                                            resolveBooleanProp("strike", pPrRPrXml, paraStyleInfo.strike())));
                            if (!strike) {
                                try {
                                    strike = run.isStrikeThrough() || run.isDoubleStrikeThrough();
                                } catch (Exception ignored) {}
                            }

                            String fontFamily = StructuredDocument.sanitizeFontFamily(
                                    resolveFontFamily(run, runRPrXml, pPrRPrXml, paraStyleInfo.fontFamily()));
                            boolean codeRun = isCodeStyle || isMonospaceFont(fontFamily);

                            float fontSizePt = resolveFontSizePt(run, runRPrXml, runStyleXml, pPrRPrXml,
                                    paraStyleInfo.fontSizePt(), explicitHeadingLevel);

                            String colorHex = resolveColorHex(run, runRPrXml, runStyleXml, pPrRPrXml, paraStyleInfo.colorHex());
                            String highlightHex = resolveHighlightHex(run, runRPrXml, runStyleXml, pPrRPrXml);

                            String linkUrl = null;
                            if (run instanceof XWPFHyperlinkRun hRun) {
                                try {
                                    XWPFHyperlink hl = hRun.getHyperlink(docx);
                                    if (hl != null && StructuredDocumentRenderer.isSafeHyperlink(hl.getURL())) {
                                        linkUrl = hl.getURL();
                                    }
                                } catch (Exception ignored) {}
                            }

                            runs.add(new StyledRun(text, bold, italic, underline, strike, codeRun, linkUrl,
                                    fontSizePt, colorHex, fontFamily, highlightHex));
                        }

                        if (keepImages) {
                            extractRunAndXmlPictures(docx, run, align, paragraphImages, seenImageHashes);
                        }
                    }
                    if (keepImages && p.getCTP() != null) {
                        extractFallbackPicturesFromXml(docx, p.getCTP().xmlText(), align, paragraphImages, seenImageHashes);
                    }

                    if (runs.isEmpty() && paragraphImages.isEmpty()) {
                        String fallbackText = p.getText();
                        if (fallbackText != null && !fallbackText.isEmpty()) {
                            runs.add(new StyledRun(
                                    fallbackText,
                                    explicitHeadingLevel > 0 || paraStyleInfo.bold(),
                                    paraStyleInfo.italic(),
                                    paraStyleInfo.underline(),
                                    paraStyleInfo.strike(),
                                    isCodeStyle,
                                    null,
                                    paraStyleInfo.fontSizePt() > 0 ? paraStyleInfo.fontSizePt() : defaultSizeForHeading(explicitHeadingLevel),
                                    paraStyleInfo.colorHex(),
                                    StructuredDocument.sanitizeFontFamily(paraStyleInfo.fontFamily()),
                                    null
                            ));
                        }
                    }

                    String plain = runsPlainText(runs).trim();
                    int headingLevel = explicitHeadingLevel;
                    if (headingLevel == 0 && !isNumList && !blockquote && !plain.isEmpty()) {
                        headingLevel = inferTypographicalHeadingLevel(runs, plain);
                    }

                    // Handle consecutive monospace code-styled paragraphs cleanly
                    boolean allMonospaceRuns = !runs.isEmpty() && runs.stream().allMatch(r -> r.code() || r.text().isBlank());
                    if ((isCodeStyle || (allMonospaceRuns && headingLevel == 0 && !isNumList && runs.size() <= 2)) && !plain.isEmpty() && isCodeStyle) {
                        pendingCodeLines.add(runsPlainText(runs));
                        continue;
                    } else if (!pendingCodeLines.isEmpty()) {
                        blocks.add(new CodeBlock(String.join("\n", pendingCodeLines), ""));
                        pendingCodeLines.clear();
                    }

                    // Normalize literal bullet / ordered prefixes emitted by converters like macOS textutil
                    if (!isNumList && headingLevel == 0 && !runs.isEmpty()) {
                        Matcher bm = BULLET_PREFIX.matcher(plain);
                        if (bm.find()) {
                            isNumList = true;
                            orderedList = false;
                            runs = stripPrefixFromRuns(runs, bm.group(0).length());
                            plain = runsPlainText(runs).trim();
                        } else {
                            Matcher om = ORDERED_PREFIX.matcher(plain);
                            if (om.matches()) {
                                int num = Integer.parseInt(om.group(1));
                                int stripLen = om.group(1).length() + 2; // "1. "
                                if (plain.charAt(om.group(1).length()) == ')') {
                                    stripLen = om.group(1).length() + 2;
                                }
                                isNumList = true;
                                orderedList = true;
                                listIndex = num;
                                runs = stripLeadingMatchedPrefix(runs, om.group(1));
                                plain = runsPlainText(runs).trim();
                            }
                        }
                    }

                    if (!runs.isEmpty() && !plain.isEmpty()) {
                        if (headingLevel > 0) {
                            List<StyledRun> headingRuns = normalizeHeadingRuns(runs, headingLevel);
                            blocks.add(new ParagraphBlock(headingRuns, headingLevel, false, false, 0, 0, align, false, pageBreak));
                        } else {
                            blocks.add(new ParagraphBlock(runs, 0, isNumList, orderedList, listIndex, listDepth, align, blockquote, pageBreak));
                        }
                    }
                    blocks.addAll(paragraphImages);

                } else if (elem instanceof XWPFTable table) {
                    if (!pendingCodeLines.isEmpty()) {
                        blocks.add(new CodeBlock(String.join("\n", pendingCodeLines), ""));
                        pendingCodeLines.clear();
                    }
                    extractTableAndCellImages(docx, table, keepImages, blocks, seenImageHashes);
                } else if (elem instanceof XWPFSDT sdt) {
                    if (!pendingCodeLines.isEmpty()) {
                        blocks.add(new CodeBlock(String.join("\n", pendingCodeLines), ""));
                        pendingCodeLines.clear();
                    }
                    String sdtText = sdt.getContent() != null ? sdt.getContent().getText() : null;
                    if (sdtText != null && !sdtText.isBlank()) {
                        for (String line : sdtText.split("\\R")) {
                            String trimmed = line.trim();
                            if (!trimmed.isEmpty()) {
                                blocks.add(new ParagraphBlock(
                                        List.of(new StyledRun(trimmed, false, false, false, StructuredDocument.BASE_FONT_SIZE)),
                                        0, false, "left", false
                                ));
                            }
                        }
                    }
                }
            }

            if (!pendingCodeLines.isEmpty()) {
                blocks.add(new CodeBlock(String.join("\n", pendingCodeLines), ""));
                pendingCodeLines.clear();
            }

            if (keepImages) {
                for (XWPFPictureData picData : docx.getAllPictures()) {
                    addPictureDataIfUnique(picData, 0, 0, "center", "Embedded document image", blocks, seenImageHashes);
                }
            }
        }
        return new StructuredDocument(metadata, blocks);
    }

    // -------------------------------------------------------------------------
    // OOXML Style & Heading Resolution Helpers
    // -------------------------------------------------------------------------

    private record StyleChainInfo(
            String styleName,
            boolean bold,
            boolean italic,
            boolean underline,
            boolean strike,
            float fontSizePt,
            String fontFamily,
            String colorHex
    ) {
        static final StyleChainInfo EMPTY = new StyleChainInfo("", false, false, false, false, 0f, null, null);
    }

    private static StyleChainInfo resolveStyleChain(XWPFStyles styles, String styleId, String docDefaultsXml) {
        boolean bold = resolveBooleanProp("b", docDefaultsXml, false);
        boolean italic = resolveBooleanProp("i", docDefaultsXml, false);
        boolean underline = false;
        boolean strike = resolveBooleanProp("strike", docDefaultsXml, false);
        float fontSizePt = extractFontSizeFromRPrXml(docDefaultsXml, 0f);
        String fontFamily = extractFontFamilyFromRPrXml(docDefaultsXml);
        String colorHex = extractColorFromRPrXml(docDefaultsXml);
        String styleName = "";

        if (styles == null || styleId == null || styleId.isBlank()) {
            return new StyleChainInfo(styleName, bold, italic, underline, strike, fontSizePt, fontFamily, colorHex);
        }

        List<XWPFStyle> chain = new ArrayList<>();
        Set<String> visited = new HashSet<>();
        String curId = styleId;
        while (curId != null && !curId.isBlank() && visited.add(curId) && chain.size() < 8) {
            XWPFStyle st = styles.getStyle(curId);
            if (st == null) break;
            chain.add(st);
            if (styleName.isEmpty() && st.getName() != null) {
                styleName = st.getName();
            }
            curId = st.getBasisStyleID();
        }

        // Apply from base style down to child style so overrides win
        for (int i = chain.size() - 1; i >= 0; i--) {
            XWPFStyle st = chain.get(i);
            String rPrXml = extractStyleDirectRPrXml(st);
            if (rPrXml == null || rPrXml.isEmpty()) continue;
            bold = resolveBooleanProp("b", rPrXml, bold);
            italic = resolveBooleanProp("i", rPrXml, italic);
            if (hasUnderlineXml(rPrXml)) underline = true;
            else if (hasExplicitUnderlineNoneXml(rPrXml)) underline = false;
            strike = resolveBooleanProp("strike", rPrXml, strike);
            float sz = extractFontSizeFromRPrXml(rPrXml, 0f);
            if (sz > 0f) fontSizePt = sz;
            String ff = extractFontFamilyFromRPrXml(rPrXml);
            if (ff != null) fontFamily = ff;
            String col = extractColorFromRPrXml(rPrXml);
            if (col != null) colorHex = col;
        }
        return new StyleChainInfo(styleName, bold, italic, underline, strike, fontSizePt, fontFamily, colorHex);
    }

    private static int resolveParagraphOutlineLevel(XWPFParagraph p, StyleChainInfo styleInfo) {
        try {
            if (p.getCTP() != null && p.getCTP().getPPr() != null && p.getCTP().getPPr().getOutlineLvl() != null) {
                int val = p.getCTP().getPPr().getOutlineLvl().getVal().intValue();
                if (val >= 0 && val <= 5) return val + 1;
            }
        } catch (Exception ignored) {}
        return 0;
    }

    private static int resolveHeadingLevelFromStyle(String styleId, String styleName, int outlineLvl) {
        for (String candidate : List.of(styleName != null ? styleName : "", styleId != null ? styleId : "")) {
            String lower = candidate.trim().toLowerCase(Locale.ROOT);
            if (lower.isEmpty()) continue;
            if (lower.equals("title") || lower.equals("document title")) return 1;
            if (lower.equals("subtitle")) return 2;
            Matcher m = HEADING_NAME_PATTERN.matcher(lower);
            if (m.find()) {
                return Integer.parseInt(m.group(1));
            }
            if (lower.matches("h([1-6])")) {
                return Integer.parseInt(lower.substring(1));
            }
            if (lower.startsWith("heading")) return 3;
        }
        if (outlineLvl >= 1 && outlineLvl <= 6) {
            return outlineLvl;
        }
        return 0;
    }

    private static int inferTypographicalHeadingLevel(List<StyledRun> runs, String plain) {
        if (runs == null || runs.isEmpty() || plain.length() > 140) return 0;
        if (plain.endsWith(".") && plain.length() > 60) return 0;

        float weightedSizeSum = 0f;
        int totalChars = 0;
        int boldChars = 0;
        float maxSize = 0f;
        for (StyledRun r : runs) {
            String t = r.text() != null ? r.text().trim() : "";
            if (t.isEmpty()) continue;
            int len = t.length();
            totalChars += len;
            if (r.bold()) boldChars += len;
            float sz = r.fontSizePt() > 0 ? r.fontSizePt() : StructuredDocument.BASE_FONT_SIZE;
            weightedSizeSum += sz * len;
            if (sz > maxSize) maxSize = sz;
        }
        if (totalChars == 0) return 0;
        float avgSize = weightedSizeSum / totalChars;
        boolean mostlyBold = (boldChars >= totalChars * 0.8);

        if (maxSize >= 18.0f && (mostlyBold || plain.length() <= 90)) return 1;
        if (avgSize >= 15.0f && (mostlyBold || plain.length() <= 80)) return 2;
        if (avgSize >= 12.5f && mostlyBold && plain.length() <= 90) return 3;
        return 0;
    }

    private static List<StyledRun> normalizeHeadingRuns(List<StyledRun> runs, int headingLevel) {
        float fallbackSz = defaultSizeForHeading(headingLevel);
        List<StyledRun> normalized = new ArrayList<>(runs.size());
        for (StyledRun sr : runs) {
            float sz = Math.max(sr.fontSizePt() > 0 ? sr.fontSizePt() : fallbackSz, fallbackSz);
            normalized.add(new StyledRun(
                    sr.text(),
                    true,
                    sr.italic(),
                    sr.underline(),
                    sr.strikethrough(),
                    sr.code(),
                    sr.linkUrl(),
                    sz,
                    sr.colorHex(),
                    sr.fontFamily(),
                    sr.highlightHex()
            ));
        }
        return normalized;
    }

    private static float defaultSizeForHeading(int headingLevel) {
        return switch (headingLevel) {
            case 1 -> 18.0f;
            case 2 -> 15.0f;
            case 3 -> 13.0f;
            case 4 -> 11.5f;
            case 5 -> 11.0f;
            case 6 -> 10.5f;
            default -> StructuredDocument.BASE_FONT_SIZE;
        };
    }

    private static boolean isBlockquoteStyle(String styleId, String styleName) {
        for (String s : List.of(styleId != null ? styleId : "", styleName != null ? styleName : "")) {
            String lower = s.toLowerCase(Locale.ROOT);
            if (lower.contains("quote")) return true;
        }
        return false;
    }

    private static boolean isCodeParagraphStyle(String styleId, String styleName) {
        for (String s : List.of(styleId != null ? styleId : "", styleName != null ? styleName : "")) {
            String lower = s.toLowerCase(Locale.ROOT);
            if (lower.contains("code") || lower.contains("preformatted")) return true;
        }
        return false;
    }

    private static String extractDocDefaultRPrXml(XWPFDocument docx) {
        try {
            if (docx.getStyle() != null && docx.getStyle().getDocDefaults() != null
                    && docx.getStyle().getDocDefaults().getRPrDefault() != null
                    && docx.getStyle().getDocDefaults().getRPrDefault().getRPr() != null) {
                return docx.getStyle().getDocDefaults().getRPrDefault().getRPr().xmlText();
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String extractParagraphPPrRPrXml(XWPFParagraph p) {
        try {
            if (p.getCTP() != null && p.getCTP().getPPr() != null && p.getCTP().getPPr().getRPr() != null) {
                return p.getCTP().getPPr().getRPr().xmlText();
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String extractStyleRPrXml(XWPFStyles styles, String styleId) {
        if (styles == null || styleId == null || styleId.isBlank()) return "";
        try {
            XWPFStyle st = styles.getStyle(styleId);
            return extractStyleDirectRPrXml(st);
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String extractStyleDirectRPrXml(XWPFStyle st) {
        if (st == null) return "";
        try {
            if (st.getCTStyle() != null && st.getCTStyle().getRPr() != null) {
                return st.getCTStyle().getRPr().xmlText();
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String extractRunRPrXml(XWPFRun run) {
        try {
            if (run.getCTR() != null && run.getCTR().getRPr() != null) {
                return run.getCTR().getRPr().xmlText();
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static boolean resolveBooleanProp(String tag, String xml, boolean fallback) {
        if (xml == null || xml.isEmpty()) return fallback;
        Matcher m = Pattern.compile("<w:" + Pattern.quote(tag) + "(?:\\s+[^>]*)?/?>").matcher(xml);
        if (!m.find()) return fallback;
        String fragment = m.group(0).toLowerCase(Locale.ROOT);
        if (fragment.contains("w:val=\"false\"") || fragment.contains("w:val=\"0\"") || fragment.contains("w:val=\"off\"")) {
            return false;
        }
        return true;
    }

    private static boolean resolveUnderlineProp(XWPFRun run, String runXml, String charStyleXml, String pPrXml, boolean paraDefault) {
        if (hasExplicitUnderlineNoneXml(runXml)) return false;
        if (hasUnderlineXml(runXml)) return true;
        try {
            if (run.getUnderline() != null && run.getUnderline() != UnderlinePatterns.NONE) return true;
        } catch (Exception ignored) {}
        if (hasExplicitUnderlineNoneXml(charStyleXml)) return false;
        if (hasUnderlineXml(charStyleXml)) return true;
        if (hasExplicitUnderlineNoneXml(pPrXml)) return false;
        if (hasUnderlineXml(pPrXml)) return true;
        return paraDefault;
    }

    private static boolean hasUnderlineXml(String xml) {
        if (xml == null || xml.isEmpty()) return false;
        Matcher m = Pattern.compile("<w:u\\b([^>]*)>").matcher(xml);
        if (!m.find()) return false;
        String attrs = m.group(1).toLowerCase(Locale.ROOT);
        return !attrs.contains("w:val=\"none\"") && !attrs.contains("w:val=\"false\"");
    }

    private static boolean hasExplicitUnderlineNoneXml(String xml) {
        if (xml == null || xml.isEmpty()) return false;
        Matcher m = Pattern.compile("<w:u\\b([^>]*)>").matcher(xml);
        if (!m.find()) return false;
        String attrs = m.group(1).toLowerCase(Locale.ROOT);
        return attrs.contains("w:val=\"none\"") || attrs.contains("w:val=\"false\"");
    }

    private static String resolveFontFamily(XWPFRun run, String runXml, String pPrXml, String paraDefault) {
        try {
            if (run.getFontFamily() != null && !run.getFontFamily().isBlank()) return run.getFontFamily();
        } catch (Exception ignored) {}
        String ff = extractFontFamilyFromRPrXml(runXml);
        if (ff != null) return ff;
        ff = extractFontFamilyFromRPrXml(pPrXml);
        if (ff != null) return ff;
        return paraDefault;
    }

    private static String extractFontFamilyFromRPrXml(String xml) {
        if (xml == null || xml.isEmpty()) return null;
        Matcher m = Pattern.compile("<w:rFonts\\b[^>]*w:(?:ascii|hAnsi|cs)=\"([^\"]+)\"").matcher(xml);
        return m.find() ? m.group(1) : null;
    }

    private static boolean isMonospaceFont(String fontFamily) {
        if (fontFamily == null) return false;
        String lower = fontFamily.toLowerCase(Locale.ROOT);
        return lower.contains("mono") || lower.contains("courier") || lower.contains("consolas")
                || lower.contains("menlo") || lower.contains("monaco") || lower.contains("fira code")
                || lower.contains("jetbrains");
    }

    private static float resolveFontSizePt(XWPFRun run, String runXml, String charStyleXml, String pPrXml,
                                           float paraDefaultPt, int explicitHeadingLevel) {
        try {
            Double fs = run.getFontSizeAsDouble();
            if (fs != null && fs > 0) return fs.floatValue();
        } catch (Exception ignored) {}
        float sz = extractFontSizeFromRPrXml(runXml, 0f);
        if (sz > 0f) return sz;
        sz = extractFontSizeFromRPrXml(charStyleXml, 0f);
        if (sz > 0f) return sz;
        sz = extractFontSizeFromRPrXml(pPrXml, 0f);
        if (sz > 0f) return sz;
        if (paraDefaultPt > 0f) return paraDefaultPt;
        return defaultSizeForHeading(explicitHeadingLevel);
    }

    private static float extractFontSizeFromRPrXml(String xml, float fallback) {
        if (xml == null || xml.isEmpty()) return fallback;
        Matcher m = Pattern.compile("<w:sz\\b[^>]*w:val=\"(\\d+)\"").matcher(xml);
        if (m.find()) {
            try {
                int halfPts = Integer.parseInt(m.group(1));
                if (halfPts > 0) return halfPts / 2.0f;
            } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    private static String resolveColorHex(XWPFRun run, String runXml, String charStyleXml, String pPrXml, String paraDefault) {
        try {
            String c = normalizeColorHex(run.getColor());
            if (c != null) return c;
        } catch (Exception ignored) {}
        String c = extractColorFromRPrXml(runXml);
        if (c != null) return c;
        c = extractColorFromRPrXml(charStyleXml);
        if (c != null) return c;
        c = extractColorFromRPrXml(pPrXml);
        if (c != null) return c;
        return paraDefault;
    }

    private static String extractColorFromRPrXml(String xml) {
        if (xml == null || xml.isEmpty()) return null;
        Matcher m = Pattern.compile("<w:color\\b[^>]*w:val=\"([0-9A-Fa-f]{6})\"").matcher(xml);
        return m.find() ? normalizeColorHex(m.group(1)) : null;
    }

    private static String normalizeColorHex(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String clean = raw.trim().replace("#", "").toUpperCase(Locale.ROOT);
        if ("AUTO".equals(clean) || "000000".equals(clean)) return null;
        return clean.matches("[0-9A-F]{6}") ? clean : null;
    }

    private static String resolveHighlightHex(XWPFRun run, String runXml, String charStyleXml, String pPrXml) {
        String h = extractHighlightFromXml(runXml);
        if (h != null) return h;
        try {
            if (run.getTextHightlightColor() != null) {
                String mapped = mapHighlightName(run.getTextHightlightColor().toString());
                if (mapped != null) return mapped;
            }
        } catch (Exception ignored) {}
        h = extractHighlightFromXml(charStyleXml);
        if (h != null) return h;
        return extractHighlightFromXml(pPrXml);
    }

    private static String extractHighlightFromXml(String xml) {
        if (xml == null || xml.isEmpty()) return null;
        Matcher hm = Pattern.compile("<(?:[a-zA-Z0-9]+:)?highlight\\b[^>]*\\b(?:[a-zA-Z0-9]+:)?val=\"([^\"]+)\"").matcher(xml);
        if (hm.find()) {
            String mapped = mapHighlightName(hm.group(1));
            if (mapped != null) return mapped;
        }
        Matcher sm = Pattern.compile("<(?:[a-zA-Z0-9]+:)?shd\\b[^>]*\\b(?:[a-zA-Z0-9]+:)?fill=\"([0-9A-Fa-f]{6})\"").matcher(xml);
        if (sm.find()) {
            String hex = sm.group(1).toUpperCase(Locale.ROOT);
            if (!"FFFFFF".equals(hex) && !"000000".equals(hex)) return hex;
        }
        return null;
    }

    private static String mapHighlightName(String name) {
        if (name == null || name.isBlank()) return null;
        return switch (name.trim().toLowerCase(Locale.ROOT)) {
            case "yellow" -> "FEF08A";
            case "green" -> "BBF7D0";
            case "cyan" -> "A5F3FC";
            case "magenta" -> "F5D0FE";
            case "blue" -> "BFDBFE";
            case "red" -> "FECACA";
            case "darkblue" -> "1E3A8A";
            case "darkcyan" -> "155E75";
            case "darkgreen" -> "166534";
            case "darkmagenta" -> "701A75";
            case "darkred" -> "991B1B";
            case "darkyellow" -> "FDE047";
            case "lightgray" -> "E2E8F0";
            case "darkgray" -> "94A3B8";
            default -> null;
        };
    }

    private static String resolveAlignment(ParagraphAlignment alignment) {
        if (alignment == null) return "left";
        return switch (alignment) {
            case CENTER -> "center";
            case RIGHT -> "right";
            case BOTH, DISTRIBUTE -> "justify";
            default -> "left";
        };
    }

    private static String runsPlainText(List<StyledRun> runs) {
        StringBuilder sb = new StringBuilder();
        for (StyledRun sr : runs) {
            if (sr.text() != null) sb.append(sr.text());
        }
        return sb.toString();
    }

    private static List<StyledRun> stripPrefixFromRuns(List<StyledRun> runs, int countToStrip) {
        int remaining = countToStrip;
        List<StyledRun> out = new ArrayList<>();
        for (StyledRun sr : runs) {
            String txt = sr.text() != null ? sr.text() : "";
            if (remaining > 0) {
                if (txt.length() <= remaining) {
                    remaining -= txt.length();
                    continue;
                }
                txt = txt.substring(remaining);
                remaining = 0;
            }
            if (!txt.isEmpty()) {
                out.add(new StyledRun(txt, sr.bold(), sr.italic(), sr.underline(), sr.strikethrough(),
                        sr.code(), sr.linkUrl(), sr.fontSizePt(), sr.colorHex(), sr.fontFamily(), sr.highlightHex()));
            }
        }
        return out;
    }

    private static List<StyledRun> stripLeadingMatchedPrefix(List<StyledRun> runs, String numberStr) {
        String plain = runsPlainText(runs).trim();
        Matcher m = Pattern.compile("^" + Pattern.quote(numberStr) + "[.)]\\s+").matcher(plain);
        if (m.find()) {
            int leadingWs = runsPlainText(runs).indexOf(plain);
            return stripPrefixFromRuns(runs, Math.max(0, leadingWs) + m.group(0).length());
        }
        return runs;
    }

    private static void extractRunAndXmlPictures(
            XWPFDocument docx,
            XWPFRun run,
            String align,
            List<ImageBlock> out,
            Set<String> seenImageHashes
    ) {
        if (run == null) return;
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
                addPictureDataIfUnique(picData, widthPt, heightPt, align, "Embedded document image", out, seenImageHashes);
            } catch (Exception ignored) {}
        }
        try {
            if (run.getCTR() != null) {
                extractFallbackPicturesFromXml(docx, run.getCTR().xmlText(), align, out, seenImageHashes);
            }
        } catch (Exception ignored) {}
    }

    private static void extractFallbackPicturesFromXml(
            XWPFDocument docx,
            String xml,
            String align,
            List<ImageBlock> out,
            Set<String> seenImageHashes
    ) {
        try {
            if (docx == null || xml == null || xml.isEmpty()) return;

            double chartWidthPt = 0;
            double chartHeightPt = 0;
            Matcher extM = EXTENT_PATTERN.matcher(xml);
            if (extM.find()) {
                try {
                    chartWidthPt = Long.parseLong(extM.group(1)) / 12700.0;
                    chartHeightPt = Long.parseLong(extM.group(2)) / 12700.0;
                } catch (Exception ignored) {}
            }

            Matcher cm = CHART_REL_PATTERN.matcher(xml);
            while (cm.find()) {
                String chartRId = cm.group(1);
                PackagePart chartPart = resolveRelatedPart(docx, chartRId);
                if (chartPart != null) {
                    try (InputStream cis = chartPart.getInputStream()) {
                        byte[] chartXmlBytes = cis.readAllBytes();
                        byte[] chartPng = OoxmlChartRasterizer.rasterizeChartXmlToPng(chartXmlBytes, chartWidthPt, chartHeightPt);
                        if (chartPng != null && chartPng.length > 16) {
                            addRawPictureIfUnique(chartPng, "image/png", chartWidthPt, chartHeightPt,
                                    align, "Embedded document chart", out, seenImageHashes);
                        }
                    } catch (Exception ignored) {}
                }
            }

            Matcher m = REL_ID_PATTERN.matcher(xml);
            while (m.find()) {
                String rId = m.group(1);
                var picData = docx.getPictureDataByID(rId);
                if (picData != null) {
                    addPictureDataIfUnique(picData, 0, 0, align, "Embedded document image", out, seenImageHashes);
                    continue;
                }
                PackagePart part = resolveRelatedPart(docx, rId);
                if (part != null && part.getContentType() != null
                        && part.getContentType().toLowerCase(Locale.ROOT).startsWith("image/")) {
                    try (InputStream ris = part.getInputStream()) {
                        addRawPictureIfUnique(ris.readAllBytes(), part.getContentType(), 0, 0,
                                align, "Embedded document image", out, seenImageHashes);
                    } catch (Exception ignored) {}
                }
            }
        } catch (Exception ignored) {}
    }

    private static PackagePart resolveRelatedPart(XWPFDocument docx, String rId) {
        try {
            PackagePart part = docx.getPartById(rId);
            if (part != null) return part;
            PackagePart pkgPart = docx.getPackagePart();
            if (pkgPart != null) {
                PackageRelationship rel = pkgPart.getRelationship(rId);
                if (rel != null && rel.getTargetMode() == TargetMode.INTERNAL) {
                    return pkgPart.getRelatedPart(rel);
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static void extractTableAndCellImages(
            XWPFDocument docx,
            XWPFTable table,
            boolean keepImages,
            List<DocBlock> blocks,
            Set<String> seenImageHashes
    ) {
        List<List<String>> rows = new ArrayList<>();
        List<List<TableCell>> richRows = new ArrayList<>();
        List<String> alignments = new ArrayList<>();
        List<ImageBlock> cellImages = new ArrayList<>();
        List<DocBlock> nestedBlocks = new ArrayList<>();
        boolean hasHeaderRow = true;

        XWPFStyles styles = null;
        try { styles = docx.getStyles(); } catch (Exception ignored) {}
        String docDefaultsXml = extractDocDefaultRPrXml(docx);

        List<Double> colWidthFractions = extractTableGridFractions(table);

        List<XWPFTableRow> xRows = table.getRows();
        for (int rIdx = 0; rIdx < xRows.size(); rIdx++) {
            XWPFTableRow row = xRows.get(rIdx);
            List<String> cells = new ArrayList<>();
            List<TableCell> richCells = new ArrayList<>();
            List<XWPFTableCell> xCells = row.getTableCells();
            for (int cIdx = 0; cIdx < xCells.size(); cIdx++) {
                XWPFTableCell cell = xCells.get(cIdx);
                String cellAlign = "left";
                if (!cell.getParagraphs().isEmpty()) {
                    cellAlign = resolveAlignment(cell.getParagraphs().get(0).getAlignment());
                }
                if (rIdx == 0) {
                    alignments.add(cellAlign);
                }

                String bgColorHex = null;
                try {
                    String rawBg = cell.getColor();
                    if (rawBg != null) {
                        String cleanBg = rawBg.trim().replace("#", "").toUpperCase(Locale.ROOT);
                        if (cleanBg.matches("[0-9A-F]{6}") && !"FFFFFF".equals(cleanBg) && !"AUTO".equalsIgnoreCase(cleanBg)) {
                            bgColorHex = cleanBg;
                        }
                    }
                } catch (Exception ignored) {}
                if (bgColorHex == null && rIdx == 0 && hasHeaderRow) {
                    bgColorHex = "F1F5F9";
                }

                List<StyledRun> cellRuns = extractCellRuns(docx, cell, styles, docDefaultsXml);
                if (rIdx == 0 && hasHeaderRow && !cellRuns.isEmpty() && cellRuns.stream().noneMatch(StyledRun::bold)) {
                    List<StyledRun> bolded = new ArrayList<>(cellRuns.size());
                    for (StyledRun sr : cellRuns) {
                        bolded.add(new StyledRun(sr.text(), true, sr.italic(), sr.underline(), sr.strikethrough(),
                                sr.code(), sr.linkUrl(), sr.fontSizePt(), sr.colorHex(), sr.fontFamily(), sr.highlightHex()));
                    }
                    cellRuns = bolded;
                }

                TableCell richCell = new TableCell(cellRuns, cellAlign, bgColorHex);
                String txt = !cellRuns.isEmpty() ? richCell.plainText() : (cell.getText() != null ? cell.getText().trim() : "");
                cells.add(txt);
                richCells.add(richCell);

                if (keepImages) {
                    for (XWPFParagraph cp : cell.getParagraphs()) {
                        String pAlign = resolveAlignment(cp.getAlignment());
                        for (XWPFRun run : cp.getRuns()) {
                            extractRunAndXmlPictures(docx, run, pAlign, cellImages, seenImageHashes);
                        }
                        if (cp.getCTP() != null) {
                            extractFallbackPicturesFromXml(docx, cp.getCTP().xmlText(), pAlign, cellImages, seenImageHashes);
                        }
                    }
                }
                for (XWPFTable nestedTable : cell.getTables()) {
                    extractTableAndCellImages(docx, nestedTable, keepImages, nestedBlocks, seenImageHashes);
                }
            }
            if (!cells.isEmpty()) {
                rows.add(cells);
                richRows.add(richCells);
            }
        }
        if (!rows.isEmpty()) {
            blocks.add(new TableBlock(rows, alignments, hasHeaderRow, richRows, colWidthFractions));
        }
        blocks.addAll(cellImages);
        blocks.addAll(nestedBlocks);
    }

    private static List<Double> extractTableGridFractions(XWPFTable table) {
        try {
            if (table.getCTTbl() == null || table.getCTTbl().getTblGrid() == null) return List.of();
            var cols = table.getCTTbl().getTblGrid().getGridColList();
            if (cols == null || cols.isEmpty()) return List.of();
            List<Double> raw = new ArrayList<>(cols.size());
            double sum = 0;
            for (var gc : cols) {
                Object wObj = gc.getW();
                double w = 0;
                if (wObj instanceof Number n) w = n.doubleValue();
                else if (wObj != null) {
                    try { w = Double.parseDouble(wObj.toString()); } catch (NumberFormatException ignored) {}
                }
                if (w <= 0) return List.of();
                raw.add(w);
                sum += w;
            }
            if (sum <= 0) return List.of();
            List<Double> fracs = new ArrayList<>(raw.size());
            for (double w : raw) fracs.add(w / sum);
            return fracs;
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private static List<StyledRun> extractCellRuns(XWPFDocument docx, XWPFTableCell cell, XWPFStyles styles, String docDefaultRPrXml) {
        List<StyledRun> out = new ArrayList<>();
        List<XWPFParagraph> paras = cell.getParagraphs();
        for (int pIdx = 0; pIdx < paras.size(); pIdx++) {
            XWPFParagraph cp = paras.get(pIdx);
            if (pIdx > 0 && !out.isEmpty()) {
                StyledRun last = out.get(out.size() - 1);
                out.add(new StyledRun(" ", last.bold(), last.italic(), last.underline(), last.strikethrough(),
                        last.code(), last.linkUrl(), last.fontSizePt(), last.colorHex(), last.fontFamily(), last.highlightHex()));
            }
            StyleChainInfo pStyle = resolveStyleChain(styles, cp.getStyle(), docDefaultRPrXml);
            String pPrXml = extractParagraphPPrRPrXml(cp);
            List<XWPFRun> pRuns = cp.getRuns();
            if (pRuns.isEmpty()) {
                String txt = cp.getText();
                if (txt != null && !txt.isBlank()) {
                    float sz = pStyle.fontSizePt() > 0 ? pStyle.fontSizePt() : 10.0f;
                    out.add(new StyledRun(txt.trim(), pStyle.bold(), pStyle.italic(), pStyle.underline(),
                            pStyle.strike(), false, null, sz, pStyle.colorHex(),
                            StructuredDocument.sanitizeFontFamily(pStyle.fontFamily()), null));
                }
                continue;
            }
            for (XWPFRun run : pRuns) {
                String txt = run.text();
                if (txt == null || txt.isEmpty()) continue;
                String rStyleXml = extractStyleRPrXml(styles, run.getStyle());
                String rPrXml = extractRunRPrXml(run);
                boolean bold = resolveBooleanProp("b", rPrXml, resolveBooleanProp("b", rStyleXml, resolveBooleanProp("b", pPrXml, pStyle.bold())));
                if (!bold) { try { bold = run.isBold(); } catch (Exception ignored) {} }
                boolean italic = resolveBooleanProp("i", rPrXml, resolveBooleanProp("i", rStyleXml, resolveBooleanProp("i", pPrXml, pStyle.italic())));
                if (!italic) { try { italic = run.isItalic(); } catch (Exception ignored) {} }
                boolean underline = resolveUnderlineProp(run, rPrXml, rStyleXml, pPrXml, pStyle.underline());
                boolean strike = resolveBooleanProp("strike", rPrXml, resolveBooleanProp("strike", rStyleXml, resolveBooleanProp("strike", pPrXml, pStyle.strike())));
                String fontFamily = StructuredDocument.sanitizeFontFamily(resolveFontFamily(run, rPrXml, pPrXml, pStyle.fontFamily()));
                boolean codeRun = isMonospaceFont(fontFamily);
                float fontSizePt = resolveFontSizePt(run, rPrXml, rStyleXml, pPrXml, pStyle.fontSizePt() > 0 ? pStyle.fontSizePt() : 10.0f, 0);
                String colorHex = resolveColorHex(run, rPrXml, rStyleXml, pPrXml, pStyle.colorHex());
                String highlightHex = resolveHighlightHex(run, rPrXml, rStyleXml, pPrXml);
                String linkUrl = null;
                if (run instanceof XWPFHyperlinkRun hRun) {
                    try {
                        XWPFHyperlink hl = hRun.getHyperlink(docx);
                        if (hl != null && StructuredDocumentRenderer.isSafeHyperlink(hl.getURL())) linkUrl = hl.getURL();
                    } catch (Exception ignored) {}
                }
                out.add(new StyledRun(txt, bold, italic, underline, strike, codeRun, linkUrl, fontSizePt, colorHex, fontFamily, highlightHex));
            }
        }
        return out;
    }

    private static void addPictureDataIfUnique(
            XWPFPictureData picData,
            double widthPt,
            double heightPt,
            String align,
            String altText,
            List<? super ImageBlock> out,
            Set<String> seenImageHashes
    ) {
        if (picData == null || picData.getData() == null || picData.getData().length == 0) return;
        String mime = picData.getPackagePart() != null && picData.getPackagePart().getContentType() != null
                ? picData.getPackagePart().getContentType()
                : null;
        addRawPictureIfUnique(picData.getData(), mime, widthPt, heightPt, align, altText, out, seenImageHashes);
    }

    private static void addRawPictureIfUnique(
            byte[] rawBytes,
            String mimeHint,
            double widthPt,
            double heightPt,
            String align,
            String altText,
            List<? super ImageBlock> out,
            Set<String> seenImageHashes
    ) {
        if (rawBytes == null || rawBytes.length == 0) return;
        String rawHash = sha256Hex(rawBytes);
        if (!seenImageHashes.add(rawHash)) return;
        ImageBlock ib = StructuredDocument.buildNormalizedImage(rawBytes, mimeHint, widthPt, heightPt, align, altText);
        if (ib != null) {
            seenImageHashes.add(sha256Hex(ib.imageBytes()));
            out.add(ib);
        }
    }

    private static StructuredDocument mergeMissingImages(StructuredDocument parsed, List<ImageBlock> extraImages) {
        Set<String> existingHashes = new HashSet<>();
        for (DocBlock b : parsed.blocks()) {
            if (b instanceof ImageBlock ib && ib.imageBytes() != null) {
                existingHashes.add(sha256Hex(ib.imageBytes()));
            }
        }
        List<DocBlock> combined = new ArrayList<>(parsed.blocks());
        boolean changed = false;
        for (ImageBlock extra : extraImages) {
            if (extra != null && extra.imageBytes() != null && existingHashes.add(sha256Hex(extra.imageBytes()))) {
                combined.add(extra);
                changed = true;
            }
        }
        return changed ? new StructuredDocument(parsed.metadata(), combined) : parsed;
    }

    // -------------------------------------------------------------------------
    // Legacy Binary OLE2 .doc Fallback & Image Extraction
    // -------------------------------------------------------------------------

    private static boolean convertDocWithNativeTextutil(Path source, Path targetDocx) {
        return convertDocWithNativeTextutilTo(source, targetDocx, "docx");
    }

    private static boolean convertDocWithNativeTextutilTo(Path source, Path targetFile, String format) {
        Path textutil = Path.of("/usr/bin/textutil");
        if (!Files.isExecutable(textutil)) {
            return false;
        }
        try {
            ProcessBuilder pb = new ProcessBuilder(
                    textutil.toString(),
                    "-convert", format,
                    "-output", targetFile.toAbsolutePath().toString(),
                    source.toAbsolutePath().toString()
            );
            pb.redirectErrorStream(true);
            Process proc = pb.start();
            boolean finished = proc.waitFor(25, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                return false;
            }
            if (proc.exitValue() == 0 && Files.exists(targetFile) && Files.size(targetFile) > 0) {
                byte[] outHdr = readHeaderBytes(targetFile, 5);
                return "docx".equals(format) ? isZipHeader(outHdr) : isRtfHeader(outHdr);
            }
        } catch (Exception e) {
            log.debug("textutil .doc conversion skipped/failed: {}", e.getMessage());
        }
        return false;
    }

    public static StructuredDocument readBinaryOle2Doc(Path source, List<ImageBlock> oleImages) {
        List<DocBlock> blocks = new ArrayList<>();
        try (InputStream is = Files.newInputStream(source);
             POIFSFileSystem fs = new POIFSFileSystem(is)) {
            var root = fs.getRoot();
            if (!root.hasEntry("WordDocument")) {
                return null;
            }
            byte[] wordDoc;
            try (InputStream wdis = fs.createDocumentInputStream("WordDocument")) {
                wordDoc = wdis.readAllBytes();
            }
            if (wordDoc.length < 100) return null;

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
            if (oleImages != null) {
                blocks.addAll(oleImages);
            }
        } catch (Exception e) {
            log.debug("Binary OLE2 .doc parsing failed: {}", e.getMessage());
        }
        return blocks.isEmpty() ? null : new StructuredDocument(Metadata.EMPTY, blocks);
    }

    private static String extractWordTextFromPieceTable(byte[] wordDoc, byte[] tableBytes, int fcClx, int lcbClx) {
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

    private static void appendOle2TextAsBlocks(String raw, List<DocBlock> blocks) {
        if (raw == null || raw.isBlank()) return;
        String[] paragraphs = raw.replace("\u0007\u0007", "\u0007\r").split("\\r\\n?|\\n");
        List<List<String>> pendingTable = new ArrayList<>();
        boolean inFieldCode = false;
        boolean nextPageBreak = false;

        for (String p : paragraphs) {
            StringBuilder clean = new StringBuilder();
            for (int i = 0; i < p.length(); i++) {
                char c = p.charAt(i);
                if (c == '\u000C') { nextPageBreak = true; continue; }
                if (c == '\u0013') { inFieldCode = true; continue; }
                if (c == '\u0014' || c == '\u0015') { inFieldCode = false; continue; }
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
                blocks.add(new TableBlock(new ArrayList<>(pendingTable)));
                pendingTable.clear();
            }
            String trimmed = line.replace("\u0007", "").trim();
            if (!trimmed.isEmpty()) {
                boolean heading = blocks.isEmpty() && trimmed.length() < 90;
                blocks.add(new ParagraphBlock(
                        List.of(new StyledRun(trimmed, heading, false, false, heading ? 16.0f : StructuredDocument.BASE_FONT_SIZE)),
                        heading ? 1 : 0, false, "left", nextPageBreak
                ));
                nextPageBreak = false;
            }
        }
        if (!pendingTable.isEmpty()) {
            blocks.add(new TableBlock(pendingTable));
        }
    }

    public static List<ImageBlock> extractOle2EmbeddedImages(Path source) {
        List<ImageBlock> imgs = new ArrayList<>();
        Set<String> seenHashes = new HashSet<>();
        long[] budgetRemaining = new long[]{64L * 1024 * 1024};
        try (InputStream is = Files.newInputStream(source);
             POIFSFileSystem fs = new POIFSFileSystem(is)) {
            collectOle2Images(fs.getRoot(), imgs, seenHashes, budgetRemaining);
        } catch (Exception ignored) {}
        return imgs;
    }

    private static void collectOle2Images(
            DirectoryEntry dir,
            List<ImageBlock> imgs,
            Set<String> seenHashes,
            long[] budgetRemaining
    ) {
        if (dir == null || budgetRemaining[0] <= 0) return;
        List<String> priorityNames = List.of("Pictures", "Data", "WordDocument", "1Table", "0Table");
        Set<String> visitedNames = new HashSet<>();

        for (String name : priorityNames) {
            if (budgetRemaining[0] <= 0) return;
            try {
                if (dir.hasEntry(name)) {
                    Entry entry = dir.getEntry(name);
                    visitedNames.add(name);
                    if (entry instanceof DocumentEntry docEntry) {
                        scanOle2DocumentEntry(docEntry, imgs, seenHashes, budgetRemaining);
                    }
                }
            } catch (Exception ignored) {}
        }

        for (Entry entry : dir) {
            if (budgetRemaining[0] <= 0) return;
            if (visitedNames.contains(entry.getName())) continue;
            if (entry instanceof DocumentEntry docEntry) {
                scanOle2DocumentEntry(docEntry, imgs, seenHashes, budgetRemaining);
            } else if (entry instanceof DirectoryEntry subDir) {
                collectOle2Images(subDir, imgs, seenHashes, budgetRemaining);
            }
        }
    }

    private static void scanOle2DocumentEntry(
            DocumentEntry docEntry,
            List<ImageBlock> imgs,
            Set<String> seenHashes,
            long[] budgetRemaining
    ) {
        int size = docEntry.getSize();
        if (size < 16 || size > budgetRemaining[0]) return;
        try (DocumentInputStream dis = new DocumentInputStream(docEntry)) {
            byte[] streamBytes = dis.readAllBytes();
            budgetRemaining[0] -= streamBytes.length;
            extractEmbeddedImagesFromStream(streamBytes, imgs, seenHashes);
        } catch (Exception ignored) {}
    }

    private static void extractEmbeddedImagesFromStream(byte[] data, List<ImageBlock> blocks, Set<String> seenHashes) {
        if (data == null || data.length < 16) return;
        for (int i = 0; i < data.length - 8; i++) {
            // 1. PNG (89 50 4E 47 0D 0A 1A 0A)
            if ((data[i] & 0xFF) == 0x89 && data[i + 1] == 'P' && data[i + 2] == 'N' && data[i + 3] == 'G'
                    && (data[i + 4] & 0xFF) == 0x0D && (data[i + 5] & 0xFF) == 0x0A
                    && (data[i + 6] & 0xFF) == 0x1A && (data[i + 7] & 0xFF) == 0x0A) {
                int end = findPngEndOffset(data, i);
                if (end > i + 16) {
                    byte[] slice = Arrays.copyOfRange(data, i, end);
                    if (tryAddOleImage(slice, "image/png", blocks, seenHashes)) {
                        i = end - 1;
                        continue;
                    }
                }
            }

            // 2. JPEG (FF D8 FF + valid SOF/APP/DQT/DHT/COM marker; EXIF APP1-aware)
            if ((data[i] & 0xFF) == 0xFF && (data[i + 1] & 0xFF) == 0xD8 && (data[i + 2] & 0xFF) == 0xFF
                    && isLikelyJpegSecondMarker(data[i + 3] & 0xFF)) {
                int end = findJpegEndOffset(data, i);
                if (end > i + 32) {
                    byte[] slice = Arrays.copyOfRange(data, i, end);
                    if (tryAddOleImage(slice, "image/jpeg", blocks, seenHashes)) {
                        i = end - 1;
                        continue;
                    }
                }
            }

            // 3. GIF (GIF87a / GIF89a)
            if (data[i] == 'G' && data[i + 1] == 'I' && data[i + 2] == 'F' && data[i + 3] == '8'
                    && (data[i + 4] == '7' || data[i + 4] == '9') && data[i + 5] == 'a') {
                int end = findGifEndOffset(data, i);
                if (end > i + 24) {
                    byte[] slice = Arrays.copyOfRange(data, i, end);
                    if (tryAddOleImage(slice, "image/gif", blocks, seenHashes)) {
                        i = end - 1;
                        continue;
                    }
                }
            }

            // 4. BMP ("BM" + validated header size & DIB size)
            if (data[i] == 'B' && data[i + 1] == 'M' && i + 54 <= data.length) {
                ByteBuffer bb = ByteBuffer.wrap(data, i, 18).slice().order(ByteOrder.LITTLE_ENDIAN);
                long fileSize = Integer.toUnsignedLong(bb.getInt(2));
                int reserved = bb.getInt(6);
                long pixelOffset = Integer.toUnsignedLong(bb.getInt(10));
                int dibSize = bb.getInt(14);
                if (reserved == 0
                        && fileSize > 54
                        && fileSize <= data.length - i
                        && fileSize <= 32_000_000L
                        && pixelOffset > 14
                        && pixelOffset < fileSize
                        && (dibSize == 40 || dibSize == 108 || dibSize == 124 || dibSize == 12)) {
                    byte[] slice = Arrays.copyOfRange(data, i, i + (int) fileSize);
                    if (tryAddOleImage(slice, "image/bmp", blocks, seenHashes)) {
                        i += (int) fileSize - 1;
                        continue;
                    }
                }
            }

            // 5. TIFF (II*\0 or MM\0*)
            boolean tiffLe = data[i] == 'I' && data[i + 1] == 'I' && data[i + 2] == 0x2A && data[i + 3] == 0x00;
            boolean tiffBe = data[i] == 'M' && data[i + 1] == 'M' && data[i + 2] == 0x00 && data[i + 3] == 0x2A;
            if ((tiffLe || tiffBe) && i + 64 <= data.length) {
                int ifdOff = ByteBuffer.wrap(data, i + 4, 4)
                        .order(tiffLe ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN)
                        .getInt();
                if (ifdOff >= 8 && ifdOff < 1_000_000) {
                    int maxLen = Math.min(data.length - i, 4_000_000);
                    byte[] slice = Arrays.copyOfRange(data, i, i + maxLen);
                    if (tryAddOleImage(slice, "image/tiff", blocks, seenHashes)) {
                        i += Math.min(maxLen - 1, ifdOff);
                        continue;
                    }
                }
            }

            // 6. Escher raw DIB BLIP (BITMAPINFOHEADER 28 00 00 00 preceded by Escher tag 0xFF)
            if ((data[i] & 0xFF) == 0x28 && data[i + 1] == 0 && data[i + 2] == 0 && data[i + 3] == 0
                    && i >= 17 && (data[i - 1] & 0xFF) == 0xFF && i + 44 <= data.length) {
                int dibLen = computeDibPayloadLength(data, i);
                if (dibLen > 40 && i + dibLen <= data.length) {
                    byte[] dibSlice = Arrays.copyOfRange(data, i, i + dibLen);
                    if (tryAddOleImage(dibSlice, "image/bmp", blocks, seenHashes)) {
                        i += dibLen - 1;
                        continue;
                    }
                }
            }

            // 7. Escher 0xF01A EMF metafile BLIP (zlib-compressed or uncompressed vector graphics/charts)
            if (data[i + 2] == 0x1A && (data[i + 3] & 0xFF) == 0xF0 && i + 58 <= data.length) {
                int vi = LittleEndian.getUShort(data, i);
                int inst = vi >> 4;
                int recLen = LittleEndian.getInt(data, i + 4);
                if (recLen > 50 && recLen <= 16_000_000 && i + 8 + recLen <= data.length
                        && (inst == 0x3D4 || inst == 0x3D5)) {
                    byte[] payload = Arrays.copyOfRange(data, i + 8, i + 8 + recLen);
                    byte[] emfBytes = EmfRasterizer.extractEmfFromEscherBlip(payload, inst);
                    if (emfBytes != null && tryAddOleImage(emfBytes, "image/x-emf", blocks, seenHashes)) {
                        i += 8 + recLen - 1;
                    }
                }
            }
        }
    }

    private static boolean tryAddOleImage(byte[] rawSlice, String mimeHint, List<ImageBlock> blocks, Set<String> seenHashes) {
        String rawHash = sha256Hex(rawSlice);
        if (seenHashes.contains(rawHash)) return true;
        ImageBlock ib = StructuredDocument.buildNormalizedImage(rawSlice, mimeHint, 0, 0, "center", "Embedded document image");
        if (ib == null) return false;
        seenHashes.add(rawHash);
        String normHash = sha256Hex(ib.imageBytes());
        if (seenHashes.add(normHash) || rawHash.equals(normHash)) {
            blocks.add(ib);
        }
        return true;
    }

    private static int findPngEndOffset(byte[] data, int start) {
        for (int j = start + 8; j <= data.length - 8; j++) {
            if (data[j] == 'I' && data[j + 1] == 'E' && data[j + 2] == 'N' && data[j + 3] == 'D') {
                return j + 8;
            }
        }
        return -1;
    }

    private static boolean isLikelyJpegSecondMarker(int marker) {
        return (marker >= 0xE0 && marker <= 0xEF)
                || marker == 0xDB || marker == 0xC0 || marker == 0xC2 || marker == 0xC4 || marker == 0xFE;
    }

    private static int findJpegEndOffset(byte[] data, int start) {
        // Walk JPEG segment headers properly so embedded EXIF APP1 thumbnails (which contain their own FF D9)
        // never cause premature truncation of the main JPEG image.
        int pos = start + 2;
        boolean reachedSos = false;
        while (pos < data.length - 1) {
            if ((data[pos] & 0xFF) != 0xFF) {
                break;
            }
            while (pos < data.length && (data[pos] & 0xFF) == 0xFF) {
                pos++;
            }
            if (pos >= data.length) break;
            int marker = data[pos++] & 0xFF;
            if (marker == 0xD9) {
                return pos;
            }
            if (marker == 0xD8 || marker == 0x00 || (marker >= 0xD0 && marker <= 0xD7)) {
                continue;
            }
            if (pos + 2 > data.length) break;
            int segLen = ((data[pos] & 0xFF) << 8) | (data[pos + 1] & 0xFF);
            if (segLen < 2 || pos + segLen > data.length) break;
            pos += segLen;
            if (marker == 0xDA) { // Start of Scan
                reachedSos = true;
                break;
            }
        }

        if (reachedSos) {
            for (int j = pos; j < data.length - 1; j++) {
                if ((data[j] & 0xFF) == 0xFF) {
                    int next = data[j + 1] & 0xFF;
                    if (next == 0x00 || (next >= 0xD0 && next <= 0xD7)) {
                        j++; // stuffed 0xFF or RSTn restart marker inside ECS
                        continue;
                    }
                    if (next == 0xD9) {
                        return j + 2;
                    }
                }
            }
        }

        // Malformed-segment fallback: pick the last candidate EOI that decodes via ImageIO
        int limit = Math.min(data.length, start + 16_000_000);
        int lastValidEnd = -1;
        for (int j = start + 4; j < limit - 1; j++) {
            if ((data[j] & 0xFF) == 0xFF && (data[j + 1] & 0xFF) == 0xD9) {
                int candidateEnd = j + 2;
                try {
                    BufferedImage test = ImageIO.read(new ByteArrayInputStream(data, start, candidateEnd - start));
                    if (test != null && test.getWidth() >= 2 && test.getHeight() >= 2) {
                        lastValidEnd = candidateEnd;
                    }
                } catch (Exception ignored) {}
            }
        }
        return lastValidEnd;
    }

    private static int findGifEndOffset(byte[] data, int start) {
        int limit = Math.min(data.length, start + 8_000_000);
        for (int j = start + 13; j < limit; j++) {
            if (data[j] == 0x3B) {
                int candidateEnd = j + 1;
                try {
                    BufferedImage test = ImageIO.read(new ByteArrayInputStream(data, start, candidateEnd - start));
                    if (test != null && test.getWidth() >= 2 && test.getHeight() >= 2) {
                        return candidateEnd;
                    }
                } catch (Exception ignored) {}
            }
        }
        return -1;
    }

    private static int computeDibPayloadLength(byte[] data, int offset) {
        if (offset + 40 > data.length) return -1;
        ByteBuffer hdr = ByteBuffer.wrap(data, offset, 40).slice().order(ByteOrder.LITTLE_ENDIAN);
        int hdrSize = hdr.getInt(0);
        int width = hdr.getInt(4);
        int height = Math.abs(hdr.getInt(8));
        int planes = Short.toUnsignedInt(hdr.getShort(12));
        int bpp = Short.toUnsignedInt(hdr.getShort(14));
        int compression = hdr.getInt(16);
        int imageSize = hdr.getInt(20);
        int clrUsed = hdr.getInt(32);
        if (hdrSize != 40 || planes != 1 || width < 2 || width > 16384 || height < 2 || height > 16384) {
            return -1;
        }
        if (bpp != 1 && bpp != 4 && bpp != 8 && bpp != 16 && bpp != 24 && bpp != 32) {
            return -1;
        }
        int paletteColors = clrUsed > 0 ? clrUsed : (bpp <= 8 ? (1 << bpp) : 0);
        int maskBytes = (compression == 3 && bpp > 8) ? 12 : 0;
        long stride = (((long) width * bpp + 31L) / 32L) * 4L;
        long pixelBytes = imageSize > 0 ? Integer.toUnsignedLong(imageSize) : stride * height;
        long total = 40L + paletteColors * 4L + maskBytes + pixelBytes;
        if (total <= 40 || total > 32_000_000L) return -1;
        return (int) Math.min(data.length - offset, total);
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception e) {
            return Integer.toHexString(Arrays.hashCode(bytes));
        }
    }

    private static byte[] readHeaderBytes(Path path, int count) throws IOException {
        byte[] buf = new byte[count];
        try (InputStream is = Files.newInputStream(path)) {
            int n = is.read(buf);
            return n <= 0 ? new byte[0] : Arrays.copyOf(buf, n);
        }
    }

    private static boolean isZipHeader(byte[] hdr) {
        return hdr.length >= 4 && hdr[0] == 0x50 && hdr[1] == 0x4B && hdr[2] == 0x03 && hdr[3] == 0x04;
    }

    private static boolean isRtfHeader(byte[] hdr) {
        return hdr.length >= 5 && hdr[0] == '{' && hdr[1] == '\\' && hdr[2] == 'r' && hdr[3] == 't' && hdr[4] == 'f';
    }

    private static boolean isOle2Header(byte[] hdr) {
        return hdr.length >= 4 && (hdr[0] & 0xFF) == 0xD0 && (hdr[1] & 0xFF) == 0xCF
                && (hdr[2] & 0xFF) == 0x11 && (hdr[3] & 0xFF) == 0xE0;
    }

    private static boolean isHtmlPrefix(Path path) {
        try {
            byte[] buf = readHeaderBytes(path, 256);
            String prefix = new String(buf, StandardCharsets.UTF_8).trim().toLowerCase(Locale.ROOT);
            return prefix.startsWith("<!doctype html") || prefix.startsWith("<html") || prefix.startsWith("<body") || prefix.startsWith("<p");
        } catch (Exception ignored) {
            return false;
        }
    }
}
