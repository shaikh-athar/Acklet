package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.poi.sl.usermodel.PictureData;
import org.apache.poi.util.Units;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFPictureData;
import org.apache.poi.xslf.usermodel.XSLFPictureShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTable;
import org.apache.poi.xslf.usermodel.XSLFTableCell;
import org.apache.poi.xslf.usermodel.XSLFTextBox;
import org.apache.poi.xslf.usermodel.XSLFTextParagraph;
import org.apache.poi.xslf.usermodel.XSLFTextRun;
import org.apache.poi.xwpf.usermodel.*;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.*;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Shared high-fidelity output renderer converting StructuredDocument into
 * PDF, DOCX, ODT, RTF, HTML, MD, or TXT.
 */
@Slf4j
public final class StructuredDocumentRenderer {

    private static final float PAGE_MARGIN = 54.0f;
    private static final float BASE_LEADING = 15.0f;

    private record FontFamilyPaths(String regular, String bold, String italic, String boldItalic) {}

    private static final List<FontFamilyPaths> STYLED_TTF_FAMILIES = List.of(
            new FontFamilyPaths(
                    "/System/Library/Fonts/Supplemental/Arial.ttf",
                    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
                    "/System/Library/Fonts/Supplemental/Arial Italic.ttf",
                    "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf"
            ),
            new FontFamilyPaths(
                    "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
                    "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf",
                    "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf",
                    "/System/Library/Fonts/Supplemental/Times New Roman Bold Italic.ttf"
            ),
            new FontFamilyPaths(
                    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf"
            ),
            new FontFamilyPaths(
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf"
            )
    );

    private static final List<FontFamilyPaths> SERIF_TTF_FAMILIES = List.of(
            new FontFamilyPaths(
                    "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
                    "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf",
                    "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf",
                    "/System/Library/Fonts/Supplemental/Times New Roman Bold Italic.ttf"
            ),
            new FontFamilyPaths(
                    "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf",
                    "/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf"
            ),
            new FontFamilyPaths(
                    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-BoldItalic.ttf"
            )
    );

    private static final List<String> UNICODE_TTF_CANDIDATES = List.of(
            "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
            "/Library/Fonts/Arial Unicode.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/usr/share/fonts/truetype/freefont/FreeSans.ttf"
    );

    private static final List<String> MONO_TTF_CANDIDATES = List.of(
            "/System/Library/Fonts/SFNSMono.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"
    );

    private static final java.util.regex.Pattern STRAY_DOCTYPE_BLOCK = java.util.regex.Pattern.compile(
            "(?is)^\\s*(?:&lt;|<)?\\s*!DOCTYPE(?:\\s+[a-zA-Z0-9_-]+(?:\\s+[^>]*)?)?>\\s*$"
    );
    private static final java.util.regex.Pattern STRAY_DOCTYPE_PREFIX = java.util.regex.Pattern.compile(
            "(?is)^\\s*(?:&lt;|<)?\\s*!DOCTYPE(?:\\s+[a-zA-Z0-9_-]+(?:\\s+[^>]*)?)?>\\s+"
    );

    private StructuredDocumentRenderer() {}

    public static StructuredDocument stripStrayDoctypeArtifacts(StructuredDocument doc) {
        if (doc == null || doc.blocks() == null || doc.blocks().isEmpty()) {
            return doc;
        }
        List<DocBlock> cleaned = new ArrayList<>(doc.blocks().size());
        boolean inspectingLeading = true;
        for (DocBlock block : doc.blocks()) {
            if (inspectingLeading && block instanceof ParagraphBlock pb) {
                String plain = pb.plainText() != null ? pb.plainText().trim() : "";
                boolean hasInlineCode = pb.runs() != null && pb.runs().stream().anyMatch(StyledRun::code);
                if (!hasInlineCode && !plain.isEmpty() && STRAY_DOCTYPE_BLOCK.matcher(plain).matches()) {
                    continue;
                }
                if (!hasInlineCode && !plain.isEmpty() && STRAY_DOCTYPE_PREFIX.matcher(plain).find()
                        && pb.runs() != null && !pb.runs().isEmpty()) {
                    List<StyledRun> updatedRuns = new ArrayList<>(pb.runs().size());
                    boolean stripped = false;
                    for (StyledRun sr : pb.runs()) {
                        if (!stripped && sr.text() != null && !sr.code()) {
                            String nextText = STRAY_DOCTYPE_PREFIX.matcher(sr.text()).replaceFirst("");
                            stripped = true;
                            if (!nextText.isEmpty()) {
                                updatedRuns.add(new StyledRun(
                                        nextText, sr.bold(), sr.italic(), sr.underline(), sr.strikethrough(),
                                        sr.code(), sr.linkUrl(), sr.fontSizePt(), sr.colorHex(), sr.fontFamily(), sr.highlightHex()
                                ));
                            }
                        } else {
                            updatedRuns.add(sr);
                        }
                    }
                    if (!updatedRuns.isEmpty()) {
                        cleaned.add(new ParagraphBlock(
                                updatedRuns, pb.headingLevel(), pb.isListItem(), pb.orderedList(),
                                pb.listIndex(), pb.listDepth(), pb.align(), pb.blockquote(), pb.pageBreakBefore()
                        ));
                    }
                    inspectingLeading = false;
                    continue;
                }
                if (!plain.isEmpty()) {
                    inspectingLeading = false;
                }
            } else if (!(block instanceof HorizontalRuleBlock)) {
                inspectingLeading = false;
            }
            cleaned.add(block);
        }
        return new StructuredDocument(doc.metadata(), cleaned);
    }

    public static void render(StructuredDocument doc, String outExt, Path target, String baseName) throws Exception {
        doc = stripStrayDoctypeArtifacts(doc);
        if (doc == null || !doc.hasContent()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't read enough content from this file to convert it.");
        }
        String fmt = outExt.toLowerCase(Locale.ROOT).trim();
        switch (fmt) {
            case "pdf" -> writePdf(doc, target);
            case "docx" -> writeDocx(doc, target);
            case "odt" -> writeOdt(doc, target);
            case "rtf" -> writeRtf(doc, target);
            case "html" -> writeHtml(doc, baseName, target);
            case "md" -> writeMd(doc, target);
            case "txt" -> writeTxt(doc, target);
            case "pptx" -> writePptx(doc, target);
            case "odp" -> writeOdp(doc, target);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported target format: " + outExt);
        }
    }

    // =========================================================================
    // PDF Renderer (Unicode PDType0Font + Script Fallback + Code/Quotes/Tables/Images)
    // =========================================================================

    public static void writePdf(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        try (PDDocument pdf = new PDDocument()) {
            applyPdfMetadata(pdf, doc.metadata());

            PDFont[] family = resolvePdfFontFamily(pdf, doc);
            PDFont[] serifFamily = resolvePdfSerifFamily(pdf, doc, family);
            PDFont regular = family[0];
            PDFont bold = family[1];
            PDFont italic = family[2];
            PDFont boldItalic = family[3];
            PDFont mono = resolveMonoFont(pdf);

            PDRectangle pageSize = PDRectangle.LETTER;
            float pageW = pageSize.getWidth();
            float pageH = pageSize.getHeight();
            float printableW = pageW - (2 * PAGE_MARGIN);

            PdfCursor cursor = new PdfCursor(pdf, pageSize, pageH - PAGE_MARGIN);
            cursor.openNewPage();

            try {
                for (DocBlock block : doc.blocks()) {
                    if (Thread.currentThread().isInterrupted()) {
                        throw new ConversionException("CANCELLED: Conversion cancelled.");
                    }
                    if (block instanceof ParagraphBlock pb) {
                        renderPdfParagraph(pb, cursor, family, serifFamily, mono, printableW, pageW, pageH);
                    } else if (block instanceof CodeBlock cb) {
                        renderPdfCodeBlock(cb, cursor, mono, printableW, pageH);
                    } else if (block instanceof TableBlock tb) {
                        renderPdfTable(tb, cursor, family, serifFamily, mono, printableW, pageH);
                    } else if (block instanceof ImageBlock ib) {
                        renderPdfImage(pdf, ib, cursor, printableW, pageW, pageH);
                    } else if (block instanceof HorizontalRuleBlock) {
                        if (cursor.y < PAGE_MARGIN + 20) cursor.openNewPage();
                        cursor.y -= 6f;
                        cursor.stream.setStrokingColor(new Color(203, 213, 225));
                        cursor.stream.setLineWidth(0.8f);
                        cursor.stream.moveTo(PAGE_MARGIN, cursor.y);
                        cursor.stream.lineTo(pageW - PAGE_MARGIN, cursor.y);
                        cursor.stream.stroke();
                        cursor.y -= 10f;
                    }
                }
            } finally {
                cursor.closeCurrentStream();
            }

            pdf.save(target.toFile());
        }
    }

    private static void applyPdfMetadata(PDDocument pdf, Metadata md) {
        if (md == null) return;
        PDDocumentInformation info = pdf.getDocumentInformation();
        if (md.title() != null && !md.title().isBlank()) info.setTitle(md.title());
        if (md.author() != null && !md.author().isBlank()) info.setAuthor(md.author());
    }

    private static PDFont[] resolvePdfFontFamily(PDDocument doc, StructuredDocument structuredDoc) {
        for (FontFamilyPaths fam : STYLED_TTF_FAMILIES) {
            try {
                File regFile = new File(fam.regular());
                if (regFile.isFile() && regFile.canRead()) {
                    PDType0Font reg = PDType0Font.load(doc, regFile);
                    if (canEncodeDocument(reg, structuredDoc)) {
                        PDFont bold = loadTtfOrFallback(doc, fam.bold(), reg);
                        PDFont italic = loadTtfOrFallback(doc, fam.italic(), reg);
                        PDFont boldItalic = loadTtfOrFallback(doc, fam.boldItalic(), bold);
                        return new PDFont[]{reg, bold, italic, boldItalic};
                    }
                }
            } catch (Exception ignored) {}
        }
        PDFont regular = resolveUnicodeFont(doc);
        boolean usingUnicode = (regular instanceof PDType0Font);
        PDFont bold = usingUnicode ? regular : new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        PDFont italic = usingUnicode ? regular : new PDType1Font(Standard14Fonts.FontName.HELVETICA_OBLIQUE);
        PDFont boldItalic = usingUnicode ? regular : new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD_OBLIQUE);
        return new PDFont[]{regular, bold, italic, boldItalic};
    }

    private static PDFont[] resolvePdfSerifFamily(PDDocument doc, StructuredDocument structuredDoc, PDFont[] sansFallback) {
        for (FontFamilyPaths fam : SERIF_TTF_FAMILIES) {
            try {
                File regFile = new File(fam.regular());
                if (regFile.isFile() && regFile.canRead()) {
                    PDType0Font reg = PDType0Font.load(doc, regFile);
                    if (canEncodeDocument(reg, structuredDoc)) {
                        PDFont bold = loadTtfOrFallback(doc, fam.bold(), reg);
                        PDFont italic = loadTtfOrFallback(doc, fam.italic(), reg);
                        PDFont boldItalic = loadTtfOrFallback(doc, fam.boldItalic(), bold);
                        return new PDFont[]{reg, bold, italic, boldItalic};
                    }
                }
            } catch (Exception ignored) {}
        }
        return sansFallback;
    }

    private static PDFont loadTtfOrFallback(PDDocument doc, String pathStr, PDFont fallback) {
        try {
            File f = new File(pathStr);
            if (f.isFile() && f.canRead()) {
                return PDType0Font.load(doc, f);
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private static boolean canEncodeDocument(PDType0Font font, StructuredDocument structuredDoc) {
        if (structuredDoc == null) return true;
        for (DocBlock b : structuredDoc.blocks()) {
            if (b instanceof ParagraphBlock pb) {
                for (StyledRun sr : pb.runs()) {
                    if (!canEncodeString(font, sr.text())) return false;
                }
            } else if (b instanceof TableBlock tb) {
                for (List<String> row : tb.rows()) {
                    for (String cell : row) {
                        if (!canEncodeString(font, cell)) return false;
                    }
                }
            }
        }
        return true;
    }

    private static boolean canEncodeString(PDType0Font font, String text) {
        if (text == null || text.isEmpty()) return true;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (cp < 32 || cp == '\t') continue;
            try {
                font.encode(new String(Character.toChars(cp)));
            } catch (Exception e) {
                return false;
            }
        }
        return true;
    }

    private static PDFont resolveUnicodeFont(PDDocument doc) {
        for (String pathStr : UNICODE_TTF_CANDIDATES) {
            try {
                File f = new File(pathStr);
                if (f.isFile() && f.canRead()) {
                    return PDType0Font.load(doc, f);
                }
            } catch (Exception ignored) {}
        }
        return new PDType1Font(Standard14Fonts.FontName.HELVETICA);
    }

    private static PDFont resolveMonoFont(PDDocument doc) {
        for (String pathStr : MONO_TTF_CANDIDATES) {
            try {
                File f = new File(pathStr);
                if (f.isFile() && f.canRead()) {
                    return PDType0Font.load(doc, f);
                }
            } catch (Exception ignored) {}
        }
        return new PDType1Font(Standard14Fonts.FontName.COURIER);
    }

    private static void renderPdfParagraph(
            ParagraphBlock pb, PdfCursor cursor,
            PDFont[] sansFamily, PDFont[] serifFamily, PDFont mono,
            float printableW, float pageW, float pageH
    ) throws IOException {
        if (pb.pageBreakBefore() && cursor.y < pageH - PAGE_MARGIN - 5) {
            cursor.openNewPage();
        }
        if (pb.plainText().isBlank()) {
            cursor.y -= BASE_LEADING * 0.55f;
            if (cursor.y < PAGE_MARGIN + BASE_LEADING) cursor.openNewPage();
            return;
        }
        if (pb.headingLevel() > 0 && cursor.y < pageH - PAGE_MARGIN - 12) {
            cursor.y -= 6.0f;
        }

        float indent = (pb.isListItem() ? 16.0f + (pb.listDepth() * 14.0f) : 0.0f)
                + (pb.blockquote() ? 14.0f : 0.0f);
        float maxW = Math.max(120.0f, printableW - indent);
        List<List<StyledRun>> lines = layoutRunsIntoLines(pb.runs(), sansFamily, serifFamily, mono, maxW);
        PDFont regular = sansFamily[0];

        for (int li = 0; li < lines.size(); li++) {
            List<StyledRun> lineRuns = lines.get(li);
            float maxFontPt = StructuredDocument.BASE_FONT_SIZE;
            float lineW = 0f;
            for (StyledRun sr : lineRuns) {
                maxFontPt = Math.max(maxFontPt, sr.fontSizePt());
                PDFont f = pickFont(sr, sansFamily, serifFamily, mono);
                lineW += measureWidth(f, sr.text(), sr.fontSizePt());
            }
            float step = Math.max(BASE_LEADING, maxFontPt * 1.38f);
            if (cursor.y < PAGE_MARGIN + step) {
                cursor.openNewPage();
            }

            if (pb.blockquote()) {
                cursor.stream.setStrokingColor(new Color(148, 163, 184));
                cursor.stream.setLineWidth(2.0f);
                cursor.stream.moveTo(PAGE_MARGIN + 4f, cursor.y + maxFontPt - 1f);
                cursor.stream.lineTo(PAGE_MARGIN + 4f, cursor.y - 3f);
                cursor.stream.stroke();
            }

            float startX = PAGE_MARGIN + indent;
            if ("center".equals(pb.align())) {
                startX = Math.max(PAGE_MARGIN + indent, (pageW - lineW) / 2.0f);
            } else if ("right".equals(pb.align())) {
                startX = Math.max(PAGE_MARGIN + indent, pageW - PAGE_MARGIN - lineW);
            }

            if (pb.isListItem() && li == 0) {
                String bulletGlyph = sanitizeForFont(regular, "\u2022").equals("\u2022") ? "\u2022" : "-";
                String marker = pb.orderedList() ? (Math.max(1, pb.listIndex()) + ".") : bulletGlyph;
                cursor.stream.setFont(regular, StructuredDocument.BASE_FONT_SIZE);
                cursor.stream.setNonStrokingColor(new Color(51, 65, 85));
                cursor.stream.beginText();
                cursor.stream.newLineAtOffset(PAGE_MARGIN + (pb.listDepth() * 14.0f) + 2f, cursor.y);
                cursor.stream.showText(sanitizeForFont(regular, marker));
                cursor.stream.endText();
            }

            float drawX = startX;
            for (StyledRun sr : lineRuns) {
                PDFont f = pickFont(sr, sansFamily, serifFamily, mono);
                String safe = sanitizeForFont(f, sr.text());
                if (safe.isEmpty()) continue;
                float w = measureWidth(f, safe, sr.fontSizePt());

                Color highlightBg = parsePdfFillHexColor(sr.highlightHex());
                if (highlightBg != null && !safe.isBlank()) {
                    cursor.stream.setNonStrokingColor(highlightBg);
                    cursor.stream.addRect(drawX, cursor.y - 2.5f, w, sr.fontSizePt() * 1.15f);
                    cursor.stream.fill();
                }

                Color explicitColor = parsePdfHexColor(sr.colorHex());
                Color textColor = (sr.linkUrl() != null && !sr.linkUrl().isBlank())
                        ? new Color(37, 99, 235)
                        : (explicitColor != null ? explicitColor : (pb.blockquote() ? new Color(71, 85, 105) : Color.BLACK));

                cursor.stream.setFont(f, sr.fontSizePt());
                cursor.stream.setNonStrokingColor(textColor);
                cursor.stream.beginText();
                cursor.stream.newLineAtOffset(drawX, cursor.y);
                cursor.stream.showText(safe);
                cursor.stream.endText();

                if ((sr.underline() || (sr.linkUrl() != null && !sr.linkUrl().isBlank())) && !safe.isBlank()) {
                    cursor.stream.setStrokingColor(textColor);
                    cursor.stream.setLineWidth(0.5f);
                    cursor.stream.moveTo(drawX, cursor.y - 1.5f);
                    cursor.stream.lineTo(drawX + w, cursor.y - 1.5f);
                    cursor.stream.stroke();
                } else if (sr.strikethrough() && !safe.isBlank()) {
                    cursor.stream.setStrokingColor(textColor);
                    cursor.stream.setLineWidth(0.5f);
                    cursor.stream.moveTo(drawX, cursor.y + (sr.fontSizePt() * 0.3f));
                    cursor.stream.lineTo(drawX + w, cursor.y + (sr.fontSizePt() * 0.3f));
                    cursor.stream.stroke();
                }
                drawX += w;
            }
            cursor.y -= step;
        }
        cursor.y -= (pb.headingLevel() > 0 ? 5.0f : 4.0f);
    }

    private static void renderPdfCodeBlock(CodeBlock cb, PdfCursor cursor, PDFont mono, float printableW, float pageH) throws IOException {
        if (cb.code() == null || cb.code().isBlank()) return;
        String[] rawLines = cb.code().replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
        float fontSize = 9.5f;
        float leading = 13.0f;
        cursor.y -= 4f;
        for (String rawLine : rawLines) {
            List<String> wrapped = wrapRawLines(List.of(rawLine), mono, fontSize, printableW - 16f);
            for (String wLine : wrapped) {
                if (cursor.y < PAGE_MARGIN + leading + 6f) {
                    cursor.openNewPage();
                }
                cursor.stream.setNonStrokingColor(new Color(241, 245, 249));
                cursor.stream.addRect(PAGE_MARGIN, cursor.y - 3f, printableW, leading);
                cursor.stream.fill();

                cursor.stream.setFont(mono, fontSize);
                cursor.stream.setNonStrokingColor(new Color(15, 23, 42));
                String safe = sanitizeForFont(mono, wLine);
                if (!safe.isEmpty()) {
                    cursor.stream.beginText();
                    cursor.stream.newLineAtOffset(PAGE_MARGIN + 8f, cursor.y);
                    cursor.stream.showText(safe);
                    cursor.stream.endText();
                }
                cursor.y -= leading;
            }
        }
        cursor.y -= 6f;
    }

    private static void renderPdfTable(
            TableBlock tb, PdfCursor cursor, PDFont[] sansFamily, PDFont[] serifFamily, PDFont mono, float printableW, float pageH
    ) throws IOException {
        List<List<String>> rows = tb.rows();
        if (rows.isEmpty()) return;
        int colCount = rows.stream().mapToInt(List::size).max().orElse(1);
        float pad = 5.0f;
        float defaultFontSize = 9.5f;
        float lineH = 13.0f;
        float[] colWidths = (tb.colWidthFractions() != null && tb.colWidthFractions().size() == colCount)
                ? computeFractionalTableWidths(tb.resolveColWidthFractions(colCount), colCount, printableW)
                : computeTableColumnWidths(rows, colCount, printableW, sansFamily[1], sansFamily[0], defaultFontSize, pad);

        cursor.y -= 4.0f;
        for (int r = 0; r < rows.size(); r++) {
            List<TableCell> richCells = tb.resolveRowCells(r, colCount);
            List<List<List<StyledRun>>> cellLinesList = new ArrayList<>(colCount);
            int maxLines = 1;
            for (int c = 0; c < colCount; c++) {
                TableCell tc = richCells.get(c);
                List<StyledRun> scaledRuns = new ArrayList<>();
                for (StyledRun sr : tc.runs()) {
                    float sz = sr.fontSizePt() > 0 && Math.abs(sr.fontSizePt() - StructuredDocument.BASE_FONT_SIZE) > 0.5f
                            ? Math.min(11f, sr.fontSizePt()) : defaultFontSize;
                    scaledRuns.add(new StyledRun(sr.text(), sr.bold() || (r == 0 && tb.hasHeaderRow()),
                            sr.italic(), sr.underline(), sr.strikethrough(), sr.code(), sr.linkUrl(), sz,
                            sr.colorHex(), sr.fontFamily(), sr.highlightHex()));
                }
                List<List<StyledRun>> wrapped = layoutRunsIntoLines(scaledRuns, sansFamily, serifFamily, mono, Math.max(20f, colWidths[c] - (2 * pad)));
                if (wrapped.isEmpty()) wrapped = List.of(List.of());
                maxLines = Math.max(maxLines, wrapped.size());
                cellLinesList.add(wrapped);
            }
            float rowH = (maxLines * lineH) + (2 * pad);
            if (cursor.y - rowH < PAGE_MARGIN) {
                cursor.openNewPage();
            }
            float topY = cursor.y;
            float bottomY = topY - rowH;

            float bgX = PAGE_MARGIN;
            for (int c = 0; c < colCount; c++) {
                float cw = colWidths[c];
                Color cellBg = parsePdfFillHexColor(richCells.get(c).bgColorHex());
                if (cellBg == null && r == 0 && tb.hasHeaderRow()) cellBg = new Color(241, 245, 249);
                if (cellBg != null) {
                    cursor.stream.setNonStrokingColor(cellBg);
                    cursor.stream.addRect(bgX, bottomY, cw, rowH);
                    cursor.stream.fill();
                }
                bgX += cw;
            }

            cursor.stream.setStrokingColor(new Color(148, 163, 184));
            cursor.stream.setLineWidth(0.6f);
            cursor.stream.addRect(PAGE_MARGIN, bottomY, printableW, rowH);
            cursor.stream.stroke();

            float cellX = PAGE_MARGIN;
            for (int c = 0; c < colCount; c++) {
                float cw = colWidths[c];
                if (c > 0) {
                    cursor.stream.setStrokingColor(new Color(148, 163, 184));
                    cursor.stream.setLineWidth(0.6f);
                    cursor.stream.moveTo(cellX, bottomY);
                    cursor.stream.lineTo(cellX, topY);
                    cursor.stream.stroke();
                }
                TableCell tc = richCells.get(c);
                String align = tc.align() != null ? tc.align()
                        : ((tb.alignments() != null && c < tb.alignments().size()) ? tb.alignments().get(c) : "left");
                List<List<StyledRun>> lines = cellLinesList.get(c);
                float textY = topY - pad - defaultFontSize;
                for (List<StyledRun> lineRuns : lines) {
                    float lineW = 0f;
                    for (StyledRun sr : lineRuns) {
                        PDFont f = pickFont(sr, sansFamily, serifFamily, mono);
                        lineW += measureWidth(f, sanitizeForFont(f, sr.text()), sr.fontSizePt());
                    }
                    float drawX = cellX + pad;
                    if ("center".equals(align)) drawX = Math.max(cellX + pad, cellX + (cw - lineW) / 2f);
                    else if ("right".equals(align)) drawX = Math.max(cellX + pad, cellX + cw - pad - lineW);

                    for (StyledRun sr : lineRuns) {
                        PDFont f = pickFont(sr, sansFamily, serifFamily, mono);
                        String safe = sanitizeForFont(f, sr.text());
                        if (safe.isEmpty()) continue;
                        float w = measureWidth(f, safe, sr.fontSizePt());
                        Color runCol = parsePdfHexColor(sr.colorHex());
                        Color textCol = (sr.linkUrl() != null && !sr.linkUrl().isBlank())
                                ? new Color(37, 99, 235)
                                : (runCol != null ? runCol : Color.BLACK);
                        cursor.stream.setFont(f, sr.fontSizePt());
                        cursor.stream.setNonStrokingColor(textCol);
                        cursor.stream.beginText();
                        cursor.stream.newLineAtOffset(drawX, textY);
                        cursor.stream.showText(safe);
                        cursor.stream.endText();
                        drawX += w;
                    }
                    textY -= lineH;
                }
                cellX += cw;
            }
            cursor.y = bottomY;
        }
        cursor.y -= 8.0f;
    }

    private static float[] computeFractionalTableWidths(double[] fracs, int colCount, float printableW) {
        float[] widths = new float[colCount];
        float minColW = Math.min(36f, printableW / Math.max(1, colCount));
        float sum = 0f;
        for (int c = 0; c < colCount; c++) {
            widths[c] = Math.max(minColW, (float) (fracs[c] * printableW));
            sum += widths[c];
        }
        if (sum > 0f) {
            float ratio = printableW / sum;
            for (int c = 0; c < colCount; c++) widths[c] *= ratio;
        }
        return widths;
    }

    private static float[] computeTableColumnWidths(
            List<List<String>> rows, int colCount, float printableW, PDFont bold, PDFont regular, float fontSize, float pad
    ) throws IOException {
        float[] desired = new float[colCount];
        float minColW = Math.min(40f, printableW / Math.max(1, colCount));
        for (int c = 0; c < colCount; c++) {
            float maxW = minColW;
            for (int r = 0; r < rows.size(); r++) {
                List<String> row = rows.get(r);
                if (c >= row.size()) continue;
                String cell = row.get(c) != null ? row.get(c) : "";
                float w = measureWidth(r == 0 ? bold : regular, cell, fontSize) + (2 * pad) + 6f;
                maxW = Math.max(maxW, Math.min(w, printableW * 0.6f));
            }
            desired[c] = maxW;
        }
        float sum = 0f;
        for (float d : desired) sum += d;
        float[] widths = new float[colCount];
        if (sum <= 0f) {
            Arrays.fill(widths, printableW / Math.max(1, colCount));
            return widths;
        }
        for (int c = 0; c < colCount; c++) {
            widths[c] = Math.max(minColW, (desired[c] / sum) * printableW);
        }
        float finalSum = 0f;
        for (float w : widths) finalSum += w;
        float ratio = printableW / finalSum;
        for (int c = 0; c < colCount; c++) {
            widths[c] *= ratio;
        }
        return widths;
    }

    private static Color parsePdfHexColor(String hex) {
        if (hex == null || hex.isBlank()) return null;
        String clean = hex.startsWith("#") ? hex.substring(1).trim() : hex.trim();
        if (clean.length() != 6) return null;
        try {
            int rgb = Integer.parseInt(clean, 16);
            int r = (rgb >> 16) & 0xFF, g = (rgb >> 8) & 0xFF, b = rgb & 0xFF;
            if (r > 240 && g > 240 && b > 240) return null; // Avoid invisible white-on-white
            return new Color(r, g, b);
        } catch (Exception e) {
            return null;
        }
    }

    private static void renderPdfImage(PDDocument pdf, ImageBlock ib, PdfCursor cursor, float printableW, float pageW, float pageH) throws IOException {
        if (ib.imageBytes() == null || ib.imageBytes().length == 0) return;
        PDImageXObject pdImg;
        try {
            pdImg = PDImageXObject.createFromByteArray(pdf, ib.imageBytes(), "embedded");
        } catch (Exception e) {
            BufferedImage bi = ImageIO.read(new ByteArrayInputStream(ib.imageBytes()));
            if (bi == null) return;
            pdImg = LosslessFactory.createFromImage(pdf, bi);
        }

        double rawW = ib.widthPt() > 0 ? ib.widthPt() : pdImg.getWidth() * 0.75;
        double rawH = ib.heightPt() > 0 ? ib.heightPt() : pdImg.getHeight() * 0.75;
        float maxH = pageH - (2 * PAGE_MARGIN);
        double scale = Math.min(1.0, Math.min(printableW / Math.max(1.0, rawW), maxH / Math.max(1.0, rawH)));
        float drawW = Math.max(16f, (float) (rawW * scale));
        float drawH = Math.max(16f, (float) (rawH * scale));

        if (cursor.y - drawH < PAGE_MARGIN) {
            cursor.openNewPage();
        }
        float drawX = PAGE_MARGIN;
        if ("center".equals(ib.align())) drawX = Math.max(PAGE_MARGIN, (pageW - drawW) / 2.0f);
        else if ("right".equals(ib.align())) drawX = Math.max(PAGE_MARGIN, pageW - PAGE_MARGIN - drawW);

        float bottomY = cursor.y - drawH;
        cursor.stream.drawImage(pdImg, drawX, bottomY, drawW, drawH);
        cursor.y = bottomY - 8.0f;
    }

    private static Color parsePdfFillHexColor(String hex) {
        if (hex == null || hex.isBlank()) return null;
        String clean = hex.startsWith("#") ? hex.substring(1).trim() : hex.trim();
        if (clean.length() != 6) return null;
        try {
            int rgb = Integer.parseInt(clean, 16);
            int r = (rgb >> 16) & 0xFF, g = (rgb >> 8) & 0xFF, b = rgb & 0xFF;
            return new Color(r, g, b);
        } catch (Exception e) {
            return null;
        }
    }

    private static PDFont pickFont(StyledRun sr, PDFont[] sansFamily, PDFont[] serifFamily, PDFont mono) {
        if (sr.code()) return mono;
        PDFont[] fam = StructuredDocument.isSerifFont(sr.fontFamily()) ? serifFamily : sansFamily;
        if (sr.bold() && sr.italic()) return fam[3];
        if (sr.bold()) return fam[1];
        if (sr.italic()) return fam[2];
        return fam[0];
    }

    private static float measureWidth(PDFont font, String text, float sizePt) throws IOException {
        String safe = sanitizeForFont(font, text);
        if (safe.isEmpty()) return 0f;
        try {
            return font.getStringWidth(safe) / 1000f * sizePt;
        } catch (Exception e) {
            return safe.length() * (sizePt * 0.5f);
        }
    }

    private static String sanitizeForFont(PDFont font, String text) {
        if (text == null || text.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            int charCount = Character.charCount(cp);
            i += charCount;
            if (cp == '\r' || cp == '\n') continue;
            if (cp == '\t') {
                sb.append("    ");
                continue;
            }
            if (cp < 32 || (cp >= 0x7F && cp < 0xA0)) {
                sb.append(' ');
                continue;
            }
            if (font instanceof PDType0Font t0) {
                try {
                    String ch = new String(Character.toChars(cp));
                    t0.encode(ch);
                    sb.append(ch);
                } catch (Exception e) {
                    if (cp <= 0xFFFF) {
                        sb.append(' ');
                    }
                }
            } else {
                if ((cp >= 32 && cp <= 126) || (cp >= 160 && cp <= 255)) {
                    sb.append((char) cp);
                } else {
                    sb.append(' ');
                }
            }
        }
        return sb.toString();
    }

    private static List<List<StyledRun>> layoutRunsIntoLines(
            List<StyledRun> runs, PDFont[] sansFamily, PDFont[] serifFamily, PDFont mono, float maxW
    ) throws IOException {
        List<List<StyledRun>> lines = new ArrayList<>();
        List<StyledRun> current = new ArrayList<>();
        float curW = 0f;

        for (StyledRun run : runs) {
            PDFont f = pickFont(run, sansFamily, serifFamily, mono);
            String txt = run.text() != null ? run.text() : "";
            String[] segs = txt.split("(?<=\\s)|(?=\\s)");
            for (String seg : segs) {
                if (seg.isEmpty()) continue;
                float segW = measureWidth(f, seg, run.fontSizePt());
                if (curW + segW > maxW && !current.isEmpty() && !seg.isBlank()) {
                    lines.add(current);
                    current = new ArrayList<>();
                    curW = 0f;
                }
                if (current.isEmpty() && seg.isBlank()) continue;
                current.add(new StyledRun(seg, run.bold(), run.italic(), run.underline(), run.strikethrough(),
                        run.code(), run.linkUrl(), run.fontSizePt(), run.colorHex(), run.fontFamily(), run.highlightHex()));
                curW += segW;
            }
        }
        if (!current.isEmpty()) lines.add(current);
        return lines;
    }

    private static List<String> wrapRawLines(List<String> rawLines, PDFont font, float fontSize, float maxWidth) throws IOException {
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
                float width = measureWidth(font, testLine, fontSize);
                if (width > maxWidth && currentLine.length() > 0) {
                    result.add(currentLine.toString());
                    currentLine = new StringBuilder(word);
                } else {
                    currentLine = new StringBuilder(testLine);
                }
            }
            if (currentLine.length() > 0) result.add(currentLine.toString());
        }
        return result;
    }

    private static final class PdfCursor {
        private final PDDocument document;
        private final PDRectangle pageSize;
        private final float topY;
        private PDPageContentStream stream;
        private float y;

        PdfCursor(PDDocument document, PDRectangle pageSize, float topY) {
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

    // =========================================================================
    // DOCX & DOC Writers
    // =========================================================================

    public static void writeDocx(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        try (XWPFDocument docx = new XWPFDocument();
             OutputStream out = Files.newOutputStream(target)) {
            if (doc.metadata() != null) {
                try {
                    var core = docx.getProperties().getCoreProperties();
                    if (doc.metadata().title() != null) core.setTitle(doc.metadata().title());
                    if (doc.metadata().author() != null) core.setCreator(doc.metadata().author());
                } catch (Exception ignored) {}
            }
            ensureDocxHeadingStyles(docx);

            int imgIdx = 1;
            for (DocBlock block : doc.blocks()) {
                if (block instanceof ParagraphBlock pb) {
                    XWPFParagraph p = docx.createParagraph();
                    if (pb.pageBreakBefore()) p.setPageBreak(true);
                    if (pb.headingLevel() > 0) {
                        int lvl = Math.max(1, Math.min(6, pb.headingLevel()));
                        p.setStyle("Heading" + lvl);
                        p.setSpacingBefore(140);
                        p.setSpacingAfter(80);
                    }
                    if ("center".equals(pb.align())) p.setAlignment(ParagraphAlignment.CENTER);
                    else if ("right".equals(pb.align())) p.setAlignment(ParagraphAlignment.RIGHT);
                    else if ("justify".equals(pb.align())) p.setAlignment(ParagraphAlignment.BOTH);

                    if (pb.blockquote()) {
                        p.setIndentationLeft(420 + (pb.listDepth() * 240));
                        p.setBorderLeft(Borders.SINGLE);
                    } else if (pb.isListItem()) {
                        p.setIndentationLeft(360 + (pb.listDepth() * 240));
                    }

                    if (pb.isListItem()) {
                        XWPFRun marker = p.createRun();
                        marker.setText(pb.orderedList() ? (Math.max(1, pb.listIndex()) + ". ") : "\u2022 ");
                        marker.setFontFamily("Calibri");
                        marker.setFontSize(11);
                    }
                    emitDocxRuns(p, pb.runs(), pb.headingLevel() > 0, false);
                } else if (block instanceof CodeBlock cb) {
                    XWPFParagraph p = docx.createParagraph();
                    p.setIndentationLeft(240);
                    p.setBorderLeft(Borders.SINGLE);
                    XWPFRun r = p.createRun();
                    r.setFontFamily("Consolas");
                    r.setFontSize(10);
                    String[] lines = (cb.code() != null ? cb.code() : "").split("\\r?\\n", -1);
                    for (int li = 0; li < lines.length; li++) {
                        if (li > 0) r.addBreak();
                        r.setText(lines[li]);
                    }
                } else if (block instanceof TableBlock tb) {
                    List<List<String>> rows = tb.rows();
                    int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                    XWPFTable table = docx.createTable(rows.size(), cols);
                    table.setWidth("100%");
                    applyDocxTableColWidths(table, tb.resolveColWidthFractions(cols));
                    table.setInsideHBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setInsideVBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setTopBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setBottomBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setLeftBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    table.setRightBorder(XWPFTable.XWPFBorderType.SINGLE, 4, 0, "CBD5E1");
                    for (int r = 0; r < rows.size(); r++) {
                        List<TableCell> richCells = tb.resolveRowCells(r, cols);
                        XWPFTableRow tableRow = table.getRow(r);
                        boolean isHdr = r == 0 && tb.hasHeaderRow();
                        for (int c = 0; c < cols; c++) {
                            TableCell tc = richCells.get(c);
                            XWPFTableCell cell = tableRow.getCell(c);
                            String bgHex = tc.bgColorHex() != null ? tc.bgColorHex() : (isHdr ? "F1F5F9" : null);
                            if (bgHex != null && bgHex.matches("[0-9A-Fa-f]{6}")) {
                                cell.setColor(bgHex.toUpperCase(Locale.ROOT));
                            }
                            XWPFParagraph cp = cell.getParagraphs().isEmpty() ? cell.addParagraph() : cell.getParagraphs().get(0);
                            if ("center".equals(tc.align())) cp.setAlignment(ParagraphAlignment.CENTER);
                            else if ("right".equals(tc.align())) cp.setAlignment(ParagraphAlignment.RIGHT);
                            else if ("justify".equals(tc.align())) cp.setAlignment(ParagraphAlignment.BOTH);
                            emitDocxRuns(cp, tc.runs(), isHdr, true);
                        }
                    }
                } else if (block instanceof ImageBlock ib) {
                    addImageParagraphToDocx(docx, ib, imgIdx++);
                } else if (block instanceof HorizontalRuleBlock) {
                    XWPFParagraph p = docx.createParagraph();
                    p.setBorderBottom(Borders.SINGLE);
                }
            }
            docx.write(out);
        }
    }

    private static void emitDocxRuns(XWPFParagraph p, List<StyledRun> runs, boolean forceBold, boolean compactCellDefault) {
        if (runs == null) return;
        for (StyledRun sr : runs) {
            if (sr.text() == null || sr.text().isEmpty()) continue;
            XWPFRun r;
            if (sr.linkUrl() != null && isSafeHyperlink(sr.linkUrl())) {
                XWPFHyperlinkRun hr = p.createHyperlinkRun(sr.linkUrl());
                hr.setColor(sr.colorHex() != null ? sr.colorHex().toUpperCase(Locale.ROOT) : "2563EB");
                hr.setUnderline(UnderlinePatterns.SINGLE);
                r = hr;
            } else {
                r = p.createRun();
                if (sr.colorHex() != null && sr.colorHex().matches("[0-9A-Fa-f]{6}")) {
                    r.setColor(sr.colorHex().toUpperCase(Locale.ROOT));
                }
            }
            r.setText(sr.text());
            r.setBold(sr.bold() || forceBold);
            r.setItalic(sr.italic());
            if (sr.underline() && sr.linkUrl() == null) r.setUnderline(UnderlinePatterns.SINGLE);
            if (sr.strikethrough()) r.setStrikeThrough(true);
            String ff = sr.code() ? "Consolas"
                    : (sr.fontFamily() != null ? sr.fontFamily() : "Calibri");
            r.setFontFamily(ff);
            float sz = sr.fontSizePt() > 0 ? sr.fontSizePt() : (compactCellDefault ? 10.0f : StructuredDocument.BASE_FONT_SIZE);
            r.setFontSize(Math.max(8, Math.round(sz)));
            if (sr.highlightHex() != null && sr.highlightHex().matches("[0-9A-Fa-f]{6}")) {
                try {
                    var ctr = r.getCTR();
                    var rpr = ctr.isSetRPr() ? ctr.getRPr() : ctr.addNewRPr();
                    var shd = rpr.addNewShd();
                    shd.setVal(org.openxmlformats.schemas.wordprocessingml.x2006.main.STShd.CLEAR);
                    shd.setColor("auto");
                    shd.setFill(sr.highlightHex().toUpperCase(Locale.ROOT));
                } catch (Exception ignored) {}
            }
        }
    }

    private static void applyDocxTableColWidths(XWPFTable table, double[] fracs) {
        try {
            var ctTbl = table.getCTTbl();
            if (ctTbl == null) return;
            var grid = ctTbl.getTblGrid() != null ? ctTbl.getTblGrid() : ctTbl.addNewTblGrid();
            while (grid.sizeOfGridColArray() > 0) grid.removeGridCol(0);
            long totalDxa = 9360L;
            for (double frac : fracs) {
                var col = grid.addNewGridCol();
                col.setW(java.math.BigInteger.valueOf(Math.max(400L, Math.round(frac * totalDxa))));
            }
        } catch (Exception ignored) {}
    }

    private static void ensureDocxHeadingStyles(XWPFDocument docx) {
        try {
            XWPFStyles styles = docx.createStyles();
            float[] sizes = {20f, 16f, 13.5f, 12f, 11f, 10.5f};
            for (int lvl = 1; lvl <= 6; lvl++) {
                var ctStyle = org.openxmlformats.schemas.wordprocessingml.x2006.main.CTStyle.Factory.newInstance();
                ctStyle.setStyleId("Heading" + lvl);
                ctStyle.setType(org.openxmlformats.schemas.wordprocessingml.x2006.main.STStyleType.PARAGRAPH);
                var name = ctStyle.addNewName();
                name.setVal("heading " + lvl);
                var ppr = ctStyle.addNewPPr();
                ppr.addNewOutlineLvl().setVal(java.math.BigInteger.valueOf(lvl - 1));
                var rpr = ctStyle.addNewRPr();
                rpr.addNewB();
                rpr.addNewSz().setVal(java.math.BigInteger.valueOf(Math.round(sizes[lvl - 1] * 2)));
                styles.addStyle(new XWPFStyle(ctStyle));
            }
        } catch (Exception ignored) {}
    }

    public static void addImageParagraphToDocx(XWPFDocument docx, ImageBlock ib, int idx) {
        ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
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
            XWPFRun run = p.createRun();
            run.addPicture(new ByteArrayInputStream(norm.imageBytes()), picType,
                    "image_" + idx + (isJpeg ? ".jpg" : ".png"), Units.toEMU(drawW), Units.toEMU(drawH));
            for (var drawing : run.getCTR().getDrawingList()) {
                for (var inline : drawing.getInlineList()) {
                    if (inline.getDocPr() != null) {
                        inline.getDocPr().setId(idx);
                        inline.getDocPr().setName("Picture " + idx);
                    }
                    assignPicNvPrId(inline.getGraphic().getDomNode(), idx);
                }
                for (var anchor : drawing.getAnchorList()) {
                    if (anchor.getDocPr() != null) {
                        anchor.getDocPr().setId(idx);
                        anchor.getDocPr().setName("Picture " + idx);
                    }
                    assignPicNvPrId(anchor.getGraphic().getDomNode(), idx);
                }
            }
        } catch (Exception e) {
            log.debug("Failed to embed image in DOCX: {}", e.getMessage());
        }
    }

    private static void assignPicNvPrId(org.w3c.dom.Node node, int idx) {
        if (node == null) return;
        if (node instanceof org.w3c.dom.Element el) {
            String ln = el.getLocalName() != null ? el.getLocalName() : el.getNodeName();
            if ("cNvPr".equals(ln) || ln.endsWith(":cNvPr")) {
                el.setAttribute("id", String.valueOf(idx));
                el.setAttribute("name", "Picture " + idx);
                return;
            }
        }
        var kids = node.getChildNodes();
        for (int i = 0; i < kids.getLength(); i++) {
            assignPicNvPrId(kids.item(i), idx);
        }
    }

    // =========================================================================
    // ODT Writer
    // =========================================================================

    public static void writeOdt(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        Map<String, byte[]> mediaFiles = new LinkedHashMap<>();
        Map<String, String> mediaMimes = new LinkedHashMap<>();
        Map<String, String> dynamicAutoStyles = new LinkedHashMap<>();
        Set<String> declaredFonts = collectDocumentFonts(doc);
        declaredFonts.add("Calibri");
        declaredFonts.add("Courier New");

        StringBuilder bodyXml = new StringBuilder();
        int imgSeq = 1;
        int tblSeq = 1;
        boolean inList = false;
        boolean currentListOrdered = false;

        for (DocBlock block : doc.blocks()) {
            if (block instanceof ParagraphBlock pb && pb.isListItem()) {
                if (!inList || currentListOrdered != pb.orderedList()) {
                    if (inList) bodyXml.append("      </text:list>\n");
                    currentListOrdered = pb.orderedList();
                    bodyXml.append("      <text:list text:style-name=\"")
                            .append(currentListOrdered ? "LOrdered" : "LBullet").append("\">\n");
                    inList = true;
                }
                int nest = Math.max(0, Math.min(5, pb.listDepth()));
                String inner = renderOdtRuns(pb.runs(), false, dynamicAutoStyles);
                String alignStyle = switch (pb.align()) {
                    case "center" -> " text:style-name=\"PCenter\"";
                    case "right" -> " text:style-name=\"PRight\"";
                    case "justify" -> " text:style-name=\"PJustify\"";
                    default -> "";
                };
                for (int n = 0; n < nest; n++) bodyXml.append("<text:list-item><text:list>");
                bodyXml.append("        <text:list-item><text:p").append(alignStyle).append(">")
                        .append(inner).append("</text:p></text:list-item>\n");
                for (int n = 0; n < nest; n++) bodyXml.append("</text:list></text:list-item>");
                continue;
            }
            if (inList) {
                bodyXml.append("      </text:list>\n");
                inList = false;
            }

            if (block instanceof ParagraphBlock pb) {
                String inner = renderOdtRuns(pb.runs(), pb.headingLevel() > 0, dynamicAutoStyles);
                if (pb.headingLevel() > 0) {
                    int lvl = Math.max(1, Math.min(6, pb.headingLevel()));
                    String alignKey = normalizeAlignKey(pb.align());
                    String hStyle = resolveOdtHeadingStyle(lvl, alignKey, pb.pageBreakBefore(), pb.runs(), dynamicAutoStyles);
                    bodyXml.append("      <text:h text:style-name=\"").append(hStyle)
                            .append("\" text:outline-level=\"").append(lvl).append("\">")
                            .append(inner).append("</text:h>\n");
                } else {
                    String pStyle = resolveOdtParagraphStyle(pb, dynamicAutoStyles);
                    String pAttr = pStyle != null ? " text:style-name=\"" + pStyle + "\"" : "";
                    bodyXml.append("      <text:p").append(pAttr).append(">").append(inner).append("</text:p>\n");
                }
            } else if (block instanceof CodeBlock cb) {
                bodyXml.append("      <text:p text:style-name=\"PCode\">")
                        .append(escapeXml(cb.code() != null ? cb.code() : ""))
                        .append("</text:p>\n");
            } else if (block instanceof TableBlock tb) {
                List<List<String>> rows = tb.rows();
                int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                String tName = "Tbl" + (tblSeq++);
                double[] fracs = tb.resolveColWidthFractions(cols);
                dynamicAutoStyles.put(tName, "    <style:style style:name=\"" + tName
                        + "\" style:family=\"table\"><style:table-properties style:width=\"7.0in\" table:align=\"margins\"/></style:style>\n");
                bodyXml.append("      <table:table table:name=\"").append(tName).append("\" table:style-name=\"").append(tName).append("\">\n");
                for (int c = 0; c < cols; c++) {
                    String colStyle = tName + "_C" + c;
                    double wIn = Math.max(0.45, fracs[c] * 7.0);
                    dynamicAutoStyles.put(colStyle, String.format(Locale.ROOT,
                            "    <style:style style:name=\"%s\" style:family=\"table-column\"><style:table-column-properties style:column-width=\"%.3fin\"/></style:style>\n",
                            colStyle, wIn));
                    bodyXml.append("        <table:table-column table:style-name=\"").append(colStyle).append("\"/>\n");
                }
                for (int rIdx = 0; rIdx < rows.size(); rIdx++) {
                    List<TableCell> richCells = tb.resolveRowCells(rIdx, cols);
                    boolean isHdr = rIdx == 0 && tb.hasHeaderRow();
                    bodyXml.append("        <table:table-row>\n");
                    for (int c = 0; c < cols; c++) {
                        TableCell tc = richCells.get(c);
                        String bgHex = tc.bgColorHex() != null ? tc.bgColorHex().toUpperCase(Locale.ROOT) : (isHdr ? "F1F5F9" : null);
                        String cellStyle = resolveOdtTableCellStyle(bgHex, dynamicAutoStyles);
                        String pAlignStyle = switch (tc.align() != null ? tc.align() : "left") {
                            case "center" -> " text:style-name=\"PCenter\"";
                            case "right" -> " text:style-name=\"PRight\"";
                            case "justify" -> " text:style-name=\"PJustify\"";
                            default -> "";
                        };
                        String cellInner = renderOdtRuns(tc.runs(), false, dynamicAutoStyles);
                        bodyXml.append("          <table:table-cell table:style-name=\"").append(cellStyle)
                                .append("\" office:value-type=\"string\"><text:p").append(pAlignStyle).append(">")
                                .append(cellInner).append("</text:p></table:table-cell>\n");
                    }
                    bodyXml.append("        </table:table-row>\n");
                }
                bodyXml.append("      </table:table>\n");
            } else if (block instanceof ImageBlock ib) {
                ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
                if (norm == null) continue;
                boolean isJpeg = "image/jpeg".equalsIgnoreCase(norm.mimeType());
                String relPath = "Pictures/img_" + imgSeq + (isJpeg ? ".jpg" : ".png");
                mediaFiles.put(relPath, norm.imageBytes());
                mediaMimes.put(relPath, norm.mimeType());
                double scale = Math.min(1.0, 468.0 / Math.max(1.0, norm.widthPt()));
                double drawWIn = Math.max(0.25, (norm.widthPt() * scale) / 72.0);
                double drawHIn = Math.max(0.25, (norm.heightPt() * scale) / 72.0);
                String pStyle = "right".equals(norm.align()) ? " text:style-name=\"PRight\""
                        : ("left".equals(norm.align()) ? "" : " text:style-name=\"PCenter\"");
                bodyXml.append("      <text:p").append(pStyle).append(">")
                        .append("<draw:frame draw:style-name=\"fr1\" draw:name=\"Image").append(imgSeq++)
                        .append("\" text:anchor-type=\"as-char\" svg:width=\"").append(String.format(Locale.ROOT, "%.3fin", drawWIn))
                        .append("\" svg:height=\"").append(String.format(Locale.ROOT, "%.3fin", drawHIn)).append("\">")
                        .append("<draw:image xlink:href=\"").append(relPath)
                        .append("\" xlink:type=\"simple\" xlink:show=\"embed\" xlink:actuate=\"onLoad\"/>")
                        .append("</draw:frame></text:p>\n");
            } else if (block instanceof HorizontalRuleBlock) {
                bodyXml.append("      <text:p>---</text:p>\n");
            }
        }
        if (inList) {
            bodyXml.append("      </text:list>\n");
        }

        StringBuilder fontFaceDecls = new StringBuilder("  <office:font-face-decls>\n");
        for (String ff : declaredFonts) {
            String escName = escapeXml(ff);
            fontFaceDecls.append("    <style:font-face style:name=\"").append(escName)
                    .append("\" svg:font-family=\"'").append(escName).append("'\"/>\n");
        }
        fontFaceDecls.append("  </office:font-face-decls>\n");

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
                .append(fontFaceDecls)
                .append("  <office:automatic-styles>\n")
                .append("    <style:style style:name=\"PCenter\" style:family=\"paragraph\"><style:paragraph-properties fo:text-align=\"center\"/></style:style>\n")
                .append("    <style:style style:name=\"PRight\" style:family=\"paragraph\"><style:paragraph-properties fo:text-align=\"end\"/></style:style>\n")
                .append("    <style:style style:name=\"PJustify\" style:family=\"paragraph\"><style:paragraph-properties fo:text-align=\"justify\"/></style:style>\n")
                .append("    <style:style style:name=\"PQuote\" style:family=\"paragraph\"><style:paragraph-properties fo:margin-left=\"0.35in\" fo:border-left=\"2pt solid #94a3b8\" fo:padding-left=\"0.12in\"/></style:style>\n")
                .append("    <style:style style:name=\"PCode\" style:family=\"paragraph\"><style:paragraph-properties fo:background-color=\"#f1f5f9\" fo:padding=\"0.1in\"/><style:text-properties fo:font-family=\"Courier New\" style:font-name=\"Courier New\" fo:font-size=\"10pt\"/></style:style>\n");
        contentXml.append("    <text:list-style style:name=\"LBullet\">");
        for (int lvl = 1; lvl <= 6; lvl++) {
            String bullet = (lvl % 2 == 1) ? "\u2022" : "\u25E6";
            contentXml.append(String.format(Locale.ROOT,
                    "<text:list-level-style-bullet text:level=\"%d\" text:bullet-char=\"%s\"><style:list-level-properties text:space-before=\"%.2fin\" text:min-label-width=\"0.2in\"/></text:list-level-style-bullet>",
                    lvl, bullet, lvl * 0.25));
        }
        contentXml.append("</text:list-style>\n");
        contentXml.append("    <text:list-style style:name=\"LOrdered\">");
        for (int lvl = 1; lvl <= 6; lvl++) {
            contentXml.append(String.format(Locale.ROOT,
                    "<text:list-level-style-number text:level=\"%d\" style:num-format=\"1\" style:num-suffix=\".\"><style:list-level-properties text:space-before=\"%.2fin\" text:min-label-width=\"0.22in\"/></text:list-level-style-number>",
                    lvl, lvl * 0.25));
        }
        contentXml.append("</text:list-style>\n");
        contentXml.append("    <style:style style:name=\"fr1\" style:family=\"graphic\" style:parent-style-name=\"Graphics\"><style:graphic-properties style:run-through=\"foreground\" style:wrap=\"none\"/></style:style>\n")
                .append("    <style:style style:name=\"TCell\" style:family=\"table-cell\"><style:table-cell-properties fo:border=\"0.5pt solid #cbd5e1\" fo:padding=\"4pt\"/></style:style>\n")
                .append("    <style:style style:name=\"TCellHdr\" style:family=\"table-cell\"><style:table-cell-properties fo:border=\"0.5pt solid #cbd5e1\" fo:background-color=\"#F1F5F9\" fo:padding=\"4pt\"/></style:style>\n");
        for (String styleDef : dynamicAutoStyles.values()) {
            contentXml.append(styleDef);
        }
        contentXml.append("  </office:automatic-styles>\n")
                .append("  <office:body>\n    <office:text>\n")
                .append(bodyXml)
                .append("    </office:text>\n  </office:body>\n</office:document-content>");

        String stylesXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<office:document-styles xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" "
                + "xmlns:svg=\"urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0\" "
                + "xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" office:version=\"1.3\">\n"
                + fontFaceDecls
                + "  <office:styles><style:style style:name=\"Standard\" style:family=\"paragraph\"><style:text-properties fo:font-family=\"Calibri\" style:font-name=\"Calibri\" fo:font-size=\"11pt\"/></style:style></office:styles>\n"
                + "  <office:automatic-styles><style:page-layout style:name=\"pm1\"><style:page-layout-properties fo:page-width=\"8.5in\" fo:page-height=\"11in\" fo:margin-top=\"0.75in\" fo:margin-bottom=\"0.75in\" fo:margin-left=\"0.75in\" fo:margin-right=\"0.75in\"/></style:page-layout></office:automatic-styles>\n"
                + "  <office:master-styles><style:master-page style:name=\"Standard\" style:page-layout-name=\"pm1\"/></office:master-styles>\n"
                + "</office:document-styles>";

        String metaXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<office:document-meta xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                + "xmlns:dc=\"http://purl.org/dc/elements/1.1/\" office:version=\"1.3\">\n"
                + "  <office:meta>\n"
                + (doc.metadata().title() != null ? "    <dc:title>" + escapeXml(doc.metadata().title()) + "</dc:title>\n" : "")
                + (doc.metadata().author() != null ? "    <dc:creator>" + escapeXml(doc.metadata().author()) + "</dc:creator>\n" : "")
                + "  </office:meta>\n</office:document-meta>";

        StringBuilder manifestXml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.3\">\n"
                + "  <manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.3\" manifest:media-type=\"application/vnd.oasis.opendocument.text\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"meta.xml\" manifest:media-type=\"text/xml\"/>\n"
                + "  <manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\n");
        for (Map.Entry<String, String> me : mediaMimes.entrySet()) {
            manifestXml.append("  <manifest:file-entry manifest:full-path=\"").append(escapeXml(me.getKey()))
                    .append("\" manifest:media-type=\"").append(escapeXml(me.getValue())).append("\"/>\n");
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

            writeZipTextEntry(zos, "META-INF/manifest.xml", manifestXml.toString());
            writeZipTextEntry(zos, "styles.xml", stylesXml);
            writeZipTextEntry(zos, "meta.xml", metaXml);
            writeZipTextEntry(zos, "content.xml", contentXml.toString());
            for (Map.Entry<String, byte[]> mf : mediaFiles.entrySet()) {
                zos.putNextEntry(new ZipEntry(mf.getKey()));
                zos.write(mf.getValue());
                zos.closeEntry();
            }
        }
    }

    private static void writeZipTextEntry(ZipOutputStream zos, String name, String content) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(content.getBytes(StandardCharsets.UTF_8));
        zos.closeEntry();
    }

    private static Set<String> collectDocumentFonts(StructuredDocument doc) {
        Set<String> fonts = new LinkedHashSet<>();
        if (doc == null) return fonts;
        for (DocBlock b : doc.blocks()) {
            if (b instanceof ParagraphBlock pb) {
                for (StyledRun sr : pb.runs()) {
                    if (sr.fontFamily() != null && !sr.fontFamily().isBlank()) fonts.add(sr.fontFamily());
                }
            } else if (b instanceof TableBlock tb && tb.richRows() != null) {
                for (List<TableCell> row : tb.richRows()) {
                    for (TableCell tc : row) {
                        if (tc != null && tc.runs() != null) {
                            for (StyledRun sr : tc.runs()) {
                                if (sr.fontFamily() != null && !sr.fontFamily().isBlank()) fonts.add(sr.fontFamily());
                            }
                        }
                    }
                }
            }
        }
        return fonts;
    }

    private static String normalizeAlignKey(String align) {
        if (align == null) return "left";
        return switch (align) {
            case "center", "right", "justify" -> align;
            default -> "left";
        };
    }

    private static String resolveOdtHeadingStyle(int lvl, String alignKey, boolean pageBreakBefore,
                                                 List<StyledRun> runs, Map<String, String> dynamicAutoStyles) {
        float hSize = StructuredDocument.defaultFontSizeForHeading(lvl);
        if (runs != null) {
            for (StyledRun sr : runs) {
                if (sr.fontSizePt() > hSize) hSize = sr.fontSizePt();
            }
        }
        String key = "H" + lvl + "_" + alignKey + (pageBreakBefore ? "_PB" : "");
        float finalSize = hSize;
        dynamicAutoStyles.computeIfAbsent(key, k -> {
            double topIn = lvl == 1 ? 0.18 : (lvl == 2 ? 0.14 : 0.11);
            double botIn = lvl == 1 ? 0.08 : 0.05;
            String odtAlign = "right".equals(alignKey) ? "end" : alignKey;
            StringBuilder sb = new StringBuilder("    <style:style style:name=\"").append(k)
                    .append("\" style:family=\"paragraph\"><style:paragraph-properties fo:margin-top=\"")
                    .append(String.format(Locale.ROOT, "%.2fin\" fo:margin-bottom=\"%.2fin\"", topIn, botIn));
            if (!"left".equals(odtAlign)) sb.append(" fo:text-align=\"").append(odtAlign).append("\"");
            if (pageBreakBefore) sb.append(" fo:break-before=\"page\"");
            sb.append("/><style:text-properties fo:font-size=\"").append(String.format(Locale.ROOT, "%.1fpt", finalSize))
                    .append("\" fo:font-weight=\"bold\"/></style:style>\n");
            return sb.toString();
        });
        return key;
    }

    private static String resolveOdtParagraphStyle(ParagraphBlock pb, Map<String, String> dynamicAutoStyles) {
        if (pb.blockquote() && !pb.pageBreakBefore()) return "PQuote";
        if (!pb.blockquote() && !pb.pageBreakBefore()) {
            return switch (pb.align()) {
                case "center" -> "PCenter";
                case "right" -> "PRight";
                case "justify" -> "PJustify";
                default -> null;
            };
        }
        String alignKey = normalizeAlignKey(pb.align());
        String key = "P_" + alignKey + (pb.blockquote() ? "_Q" : "") + (pb.pageBreakBefore() ? "_PB" : "");
        dynamicAutoStyles.computeIfAbsent(key, k -> {
            String odtAlign = "right".equals(alignKey) ? "end" : alignKey;
            StringBuilder sb = new StringBuilder("    <style:style style:name=\"").append(k)
                    .append("\" style:family=\"paragraph\"><style:paragraph-properties");
            if (!"left".equals(odtAlign)) sb.append(" fo:text-align=\"").append(odtAlign).append("\"");
            if (pb.blockquote()) sb.append(" fo:margin-left=\"0.35in\" fo:border-left=\"2pt solid #94a3b8\" fo:padding-left=\"0.12in\"");
            if (pb.pageBreakBefore()) sb.append(" fo:break-before=\"page\"");
            sb.append("/></style:style>\n");
            return sb.toString();
        });
        return key;
    }

    private static String resolveOdtTableCellStyle(String bgHex, Map<String, String> dynamicAutoStyles) {
        if (bgHex == null) return "TCell";
        if ("F1F5F9".equalsIgnoreCase(bgHex)) return "TCellHdr";
        String key = "TC_" + bgHex;
        dynamicAutoStyles.computeIfAbsent(key, k ->
                "    <style:style style:name=\"" + k + "\" style:family=\"table-cell\">"
                        + "<style:table-cell-properties fo:border=\"0.5pt solid #cbd5e1\" fo:background-color=\"#" + bgHex + "\" fo:padding=\"4pt\"/></style:style>\n");
        return key;
    }

    private static String renderOdtRuns(List<StyledRun> runs, boolean isHeading, Map<String, String> dynamicTextStyles) {
        if (runs == null) return "";
        StringBuilder inner = new StringBuilder();
        for (StyledRun sr : runs) {
            if (sr.text() == null || sr.text().isEmpty()) continue;
            String esc = escapeXml(sr.text());
            boolean isLink = sr.linkUrl() != null && isSafeHyperlink(sr.linkUrl());
            boolean b = isHeading || sr.bold();
            boolean it = sr.italic();
            boolean ul = sr.underline() || isLink;
            boolean st = sr.strikethrough();
            boolean cd = sr.code();
            String col = isLink
                    ? (StructuredDocument.normalizeHex6(sr.colorHex()) != null ? StructuredDocument.normalizeHex6(sr.colorHex()) : "2563EB")
                    : StructuredDocument.normalizeHex6(sr.colorHex());
            final String rawHi = StructuredDocument.normalizeHex6(sr.highlightHex());
            final String hi = rawHi != null ? rawHi : (cd ? "F1F5F9" : null);
            String ff = cd ? "Courier New" : StructuredDocument.sanitizeFontFamily(sr.fontFamily());
            float sz = sr.fontSizePt() > 0f ? sr.fontSizePt() : StructuredDocument.BASE_FONT_SIZE;
            boolean emitSize = isHeading || Math.abs(sz - StructuredDocument.BASE_FONT_SIZE) >= 0.4f;

            if (!b && !it && !ul && !st && !cd && col == null && hi == null && ff == null && !emitSize && !isLink) {
                inner.append(esc);
                continue;
            }
            String sig = (b ? "B" : "") + (it ? "I" : "") + (ul ? "U" : "") + (st ? "S" : "") + (cd ? "C" : "")
                    + "|col:" + (col != null ? col : "")
                    + "|hi:" + (hi != null ? hi : "")
                    + "|ff:" + (ff != null ? ff : "")
                    + "|sz:" + (emitSize ? String.format(Locale.ROOT, "%.1f", sz) : "");
            String styleName = "T_" + Integer.toHexString(sig.hashCode() & 0x7FFFFFFF);
            dynamicTextStyles.computeIfAbsent(styleName, k -> {
                StringBuilder tp = new StringBuilder("    <style:style style:name=\"").append(k)
                        .append("\" style:family=\"text\"><style:text-properties");
                if (b) tp.append(" fo:font-weight=\"bold\"");
                if (it) tp.append(" fo:font-style=\"italic\"");
                if (ul) tp.append(" style:text-underline-style=\"solid\" style:text-underline-width=\"auto\"");
                if (st) tp.append(" style:text-line-through-style=\"solid\"");
                if (ff != null) {
                    String escFf = escapeXml(ff);
                    tp.append(" fo:font-family=\"").append(escFf).append("\" style:font-name=\"").append(escFf).append("\"");
                }
                if (emitSize) {
                    tp.append(" fo:font-size=\"").append(String.format(Locale.ROOT, "%.1fpt", sz)).append("\"");
                }
                if (col != null) tp.append(" fo:color=\"#").append(col).append("\"");
                if (hi != null) tp.append(" fo:background-color=\"#").append(hi).append("\"");
                tp.append("/></style:style>\n");
                return tp.toString();
            });
            String span = "<text:span text:style-name=\"" + styleName + "\">" + esc + "</text:span>";
            if (isLink) {
                inner.append("<text:a xlink:type=\"simple\" xlink:href=\"").append(escapeXml(sr.linkUrl())).append("\">")
                        .append(span).append("</text:a>");
            } else {
                inner.append(span);
            }
        }
        return inner.toString();
    }

    // =========================================================================
    // RTF Writer
    // =========================================================================

    public static void writeRtf(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        Map<String, Integer> colorIndices = new LinkedHashMap<>();
        colorIndices.put("000000", 1);
        colorIndices.put("2563EB", 2);
        colorIndices.put("F1F5F9", 3);
        int nextColorIdx = 4;

        Map<String, Integer> fontIndices = new LinkedHashMap<>();
        fontIndices.put("Helvetica", 0);
        fontIndices.put("Courier New", 1);
        int nextFontIdx = 2;

        for (DocBlock block : doc.blocks()) {
            List<StyledRun> allRuns = new ArrayList<>();
            if (block instanceof ParagraphBlock pb) {
                allRuns.addAll(pb.runs());
            } else if (block instanceof TableBlock tb) {
                for (int r = 0; r < tb.rows().size(); r++) {
                    for (TableCell tc : tb.resolveRowCells(r, tb.rows().get(r).size())) {
                        String bg = StructuredDocument.normalizeHex6(tc.bgColorHex());
                        if (bg != null && !colorIndices.containsKey(bg)) colorIndices.put(bg, nextColorIdx++);
                        if (tc.runs() != null) allRuns.addAll(tc.runs());
                    }
                }
            }
            for (StyledRun sr : allRuns) {
                String col = StructuredDocument.normalizeHex6(sr.colorHex());
                if (col != null && !colorIndices.containsKey(col)) colorIndices.put(col, nextColorIdx++);
                String hi = StructuredDocument.normalizeHex6(sr.highlightHex());
                if (hi != null && !colorIndices.containsKey(hi)) colorIndices.put(hi, nextColorIdx++);
                String ff = StructuredDocument.sanitizeFontFamily(sr.fontFamily());
                if (ff != null && !sr.code() && !fontIndices.containsKey(ff)) fontIndices.put(ff, nextFontIdx++);
            }
        }

        StringBuilder rtf = new StringBuilder();
        rtf.append("{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1\n")
                .append("{\\fonttbl");
        for (Map.Entry<String, Integer> fe : fontIndices.entrySet()) {
            String fName = fe.getKey();
            String familyTag = StructuredDocument.isMonospaceFont(fName) ? "\\fmodern"
                    : (StructuredDocument.isSerifFont(fName) ? "\\froman" : "\\fswiss");
            rtf.append("{\\f").append(fe.getValue()).append(familyTag).append("\\fcharset0 ").append(fName).append(";}");
        }
        rtf.append("}\n")
                .append("{\\colortbl;");
        for (String hex : colorIndices.keySet()) {
            int r = Integer.parseInt(hex.substring(0, 2), 16);
            int g = Integer.parseInt(hex.substring(2, 4), 16);
            int b = Integer.parseInt(hex.substring(4, 6), 16);
            rtf.append("\\red").append(r).append("\\green").append(g).append("\\blue").append(b).append(';');
        }
        rtf.append("}\n");
        if (doc.metadata() != null && (doc.metadata().title() != null || doc.metadata().author() != null)) {
            rtf.append("{\\info");
            if (doc.metadata().title() != null) {
                rtf.append("{\\title ");
                appendRtfEscaped(rtf, doc.metadata().title());
                rtf.append("}");
            }
            if (doc.metadata().author() != null) {
                rtf.append("{\\author ");
                appendRtfEscaped(rtf, doc.metadata().author());
                rtf.append("}");
            }
            rtf.append("}\n");
        }
        rtf.append("\\viewkind4\\pard\\f0\\fs22\\cf1\n");

        for (DocBlock block : doc.blocks()) {
            if (block instanceof ParagraphBlock pb) {
                if (pb.pageBreakBefore()) rtf.append("\\page ");
                String alignCmd = switch (pb.align()) {
                    case "center" -> "\\qc";
                    case "right" -> "\\qr";
                    case "justify" -> "\\qj";
                    default -> "\\ql";
                };
                rtf.append("\\pard").append(alignCmd);
                if (pb.headingLevel() > 0) rtf.append("\\sb160\\sa80");
                if (pb.blockquote()) rtf.append("\\li480");
                if (pb.isListItem()) {
                    rtf.append("\\li").append(360 + (pb.listDepth() * 240)).append(' ');
                    if (pb.orderedList()) {
                        rtf.append(Math.max(1, pb.listIndex())).append(". ");
                    } else {
                        rtf.append("\\u8226? ");
                    }
                } else {
                    rtf.append(' ');
                }
                appendRtfRuns(rtf, pb.runs(), pb.headingLevel() > 0, colorIndices, fontIndices);
                rtf.append("\\par\n");
            } else if (block instanceof CodeBlock cb) {
                rtf.append("\\pard\\li240{\\f1\\fs19 ");
                appendRtfEscaped(rtf, cb.code() != null ? cb.code() : "");
                rtf.append("}\\par\n");
            } else if (block instanceof TableBlock tb) {
                List<List<String>> rows = tb.rows();
                int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                double[] fracs = tb.resolveColWidthFractions(cols);
                int totalTwips = 9360;
                for (int rIdx = 0; rIdx < rows.size(); rIdx++) {
                    List<TableCell> richCells = tb.resolveRowCells(rIdx, cols);
                    boolean isHdr = (rIdx == 0 && tb.hasHeaderRow());
                    rtf.append("\\trowd\\trgaph108");
                    int accX = 0;
                    for (int c = 0; c < cols; c++) {
                        int wTwips = Math.max(720, (int) Math.round(fracs[c] * totalTwips));
                        accX += wTwips;
                        TableCell tc = richCells.get(c);
                        String bg = StructuredDocument.normalizeHex6(tc.bgColorHex());
                        int bgIdx = bg != null ? colorIndices.getOrDefault(bg, 0) : (isHdr ? 3 : 0);
                        rtf.append("\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs");
                        if (bgIdx > 0) rtf.append("\\clcbpat").append(bgIdx);
                        rtf.append("\\cellx").append(accX);
                    }
                    rtf.append("\n");
                    for (int c = 0; c < cols; c++) {
                        TableCell tc = richCells.get(c);
                        String cAlign = switch (tc.align() != null ? tc.align() : "left") {
                            case "center" -> "\\qc";
                            case "right" -> "\\qr";
                            case "justify" -> "\\qj";
                            default -> "\\ql";
                        };
                        rtf.append("\\pard\\intbl").append(cAlign).append(' ');
                        appendRtfRuns(rtf, tc.runs(), isHdr, colorIndices, fontIndices);
                        rtf.append("\\cell\n");
                    }
                    rtf.append("\\row\n");
                }
                rtf.append("\\pard\\par\n");
            } else if (block instanceof ImageBlock ib) {
                ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
                if (norm == null) continue;
                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(norm.imageBytes()));
                if (bi == null) continue;
                String blip = "image/jpeg".equalsIgnoreCase(norm.mimeType()) ? "\\jpegblip" : "\\pngblip";
                double scale = Math.min(1.0, 468.0 / Math.max(1.0, norm.widthPt()));
                int wTwips = Math.max(360, (int) Math.round(norm.widthPt() * scale * 20.0));
                int hTwips = Math.max(360, (int) Math.round(norm.heightPt() * scale * 20.0));
                String alignCmd = "right".equals(norm.align()) ? "\\qr" : ("left".equals(norm.align()) ? "\\ql" : "\\qc");
                String hex = HexFormat.of().formatHex(norm.imageBytes());
                rtf.append("\\pard").append(alignCmd).append("{\\*\\shppict{\\pict").append(blip)
                        .append("\\picw").append(bi.getWidth())
                        .append("\\pich").append(bi.getHeight())
                        .append("\\picwgoal").append(wTwips)
                        .append("\\pichgoal").append(hTwips).append("\n");
                for (int off = 0; off < hex.length(); off += 76) {
                    rtf.append(hex, off, Math.min(hex.length(), off + 76)).append("\n");
                }
                rtf.append("}}\\par\n");
            } else if (block instanceof HorizontalRuleBlock) {
                rtf.append("\\pard\\brdrb\\brdrs\\par\n");
            }
        }
        rtf.append("}");
        Files.writeString(target, rtf.toString(), StandardCharsets.UTF_8);
    }

    private static void appendRtfRuns(
            StringBuilder rtf, List<StyledRun> runs, boolean forceBold,
            Map<String, Integer> colorIndices, Map<String, Integer> fontIndices
    ) {
        if (runs == null) return;
        for (StyledRun sr : runs) {
            if (sr.text() == null || sr.text().isEmpty()) continue;
            int halfPts = Math.max(14, Math.round(sr.fontSizePt() * 2.0f));
            int fIdx = sr.code() ? 1 : (sr.fontFamily() != null ? fontIndices.getOrDefault(sr.fontFamily(), 0) : 0);
            if (sr.linkUrl() != null && isSafeHyperlink(sr.linkUrl())) {
                rtf.append("{\\field{\\*\\fldinst{HYPERLINK \"");
                appendRtfEscaped(rtf, sr.linkUrl());
                rtf.append("\"}}{\\fldrslt{\\f").append(fIdx).append("\\cf2\\ul\\fs").append(halfPts).append(' ');
                appendRtfEscaped(rtf, sr.text());
                rtf.append("}}}");
            } else {
                String col = StructuredDocument.normalizeHex6(sr.colorHex());
                String hi = StructuredDocument.normalizeHex6(sr.highlightHex());
                int cf = col != null ? colorIndices.getOrDefault(col, 1) : 1;
                int hiIdx = hi != null ? colorIndices.getOrDefault(hi, 0) : 0;
                rtf.append("{");
                if (fIdx != 0) rtf.append("\\f").append(fIdx);
                if (sr.bold() || forceBold) rtf.append("\\b");
                if (sr.italic()) rtf.append("\\i");
                if (sr.underline()) rtf.append("\\ul");
                if (sr.strikethrough()) rtf.append("\\strike");
                if (cf != 1) rtf.append("\\cf").append(cf);
                if (hiIdx > 0) rtf.append("\\highlight").append(hiIdx);
                rtf.append("\\fs").append(halfPts).append(' ');
                appendRtfEscaped(rtf, sr.text());
                rtf.append("}");
            }
        }
    }

    private static void appendRtfEscaped(StringBuilder sb, String text) {
        if (text == null) return;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\\') sb.append("\\\\");
            else if (c == '{') sb.append("\\{");
            else if (c == '}') sb.append("\\}");
            else if (c == '\t') sb.append("\\tab ");
            else if (c == '\r') continue;
            else if (c == '\n') sb.append("\\line ");
            else if (c > 127) {
                short signed = (short) c;
                sb.append("\\u").append((int) signed).append('?');
            } else {
                sb.append(c);
            }
        }
    }

    // =========================================================================
    // HTML Writer (Sanitized + Responsive + Rich Semantics + Base64 Images)
    // =========================================================================

    public static void writeHtml(StructuredDocument doc, String baseName, Path target) throws IOException {
        Files.writeString(target, renderToHtmlString(doc, baseName), StandardCharsets.UTF_8);
    }

    public static String renderToHtmlString(StructuredDocument doc, String baseName) {
        doc = stripStrayDoctypeArtifacts(doc);
        String title = (doc.metadata() != null && doc.metadata().title() != null && !doc.metadata().title().isBlank())
                ? doc.metadata().title()
                : (baseName != null ? baseName : "Converted Document");
        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html>\n<html lang=\"")
                .append(escapeHtml(doc.metadata() != null && doc.metadata().language() != null ? doc.metadata().language() : "en"))
                .append("\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n")
                .append("  <title>").append(escapeHtml(title)).append("</title>\n");
        if (doc.metadata() != null && doc.metadata().author() != null && !doc.metadata().author().isBlank()) {
            html.append("  <meta name=\"author\" content=\"").append(escapeHtml(doc.metadata().author())).append("\">\n");
        }
        html.append("  <style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.65;max-width:860px;margin:2rem auto;padding:0 1.25rem;color:#0f172a;background:#ffffff;}h1,h2,h3,h4,h5,h6{margin:1.25em 0 .45em;line-height:1.25;font-weight:700;}h1{font-size:1.85rem;}h2{font-size:1.45rem;}h3{font-size:1.2rem;}blockquote{margin:1rem 0;padding:.5rem 1rem;border-left:4px solid #94a3b8;color:#475569;background:#f8fafc;}pre{background:#f1f5f9;padding:.9rem 1rem;border-radius:6px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;}code{background:#f1f5f9;padding:.15em .35em;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;}pre code{background:none;padding:0;}ul,ol{margin:.5rem 0 .85rem 1.5rem;padding-left:.25rem;}li{margin:.25rem 0;}table{border-collapse:collapse;width:100%;margin:1rem 0;}th,td{border:1px solid #cbd5e1;padding:8px 10px;}th{background:#f1f5f9;font-weight:600;}img{max-width:100%;height:auto;border-radius:4px;}hr{border:none;border-top:1px solid #cbd5e1;margin:1.5rem 0;}</style>\n")
                .append("</head>\n<body>\n");

        boolean inUl = false;
        boolean inOl = false;

        for (DocBlock block : doc.blocks()) {
            if (block instanceof ParagraphBlock pb && pb.isListItem()) {
                if (pb.orderedList() && !inOl) {
                    if (inUl) { html.append("  </ul>\n"); inUl = false; }
                    html.append("  <ol>\n");
                    inOl = true;
                } else if (!pb.orderedList() && !inUl) {
                    if (inOl) { html.append("  </ol>\n"); inOl = false; }
                    html.append("  <ul>\n");
                    inUl = true;
                }
                html.append("    <li>").append(renderHtmlRuns(pb.runs(), false)).append("</li>\n");
                continue;
            }
            if (inUl) { html.append("  </ul>\n"); inUl = false; }
            if (inOl) { html.append("  </ol>\n"); inOl = false; }

            if (block instanceof ParagraphBlock pb) {
                if (pb.plainText().isBlank()) continue;
                String styleAttr = !"left".equals(pb.align()) ? " style=\"text-align:" + escapeHtml(pb.align()) + ";\"" : "";
                if (pb.blockquote()) {
                    html.append("  <blockquote").append(styleAttr).append(">").append(renderHtmlRuns(pb.runs(), false)).append("</blockquote>\n");
                } else if (pb.headingLevel() > 0) {
                    int lvl = Math.max(1, Math.min(6, pb.headingLevel()));
                    html.append("  <h").append(lvl).append(styleAttr).append(">").append(renderHtmlRuns(pb.runs(), true))
                            .append("</h").append(lvl).append(">\n");
                } else {
                    html.append("  <p").append(styleAttr).append(">").append(renderHtmlRuns(pb.runs(), false)).append("</p>\n");
                }
            } else if (block instanceof CodeBlock cb) {
                html.append("  <pre><code>").append(escapeHtml(cb.code() != null ? cb.code() : "")).append("</code></pre>\n");
            } else if (block instanceof TableBlock tb) {
                int cols = tb.rows().stream().mapToInt(List::size).max().orElse(1);
                html.append("  <table>\n");
                if (tb.colWidthFractions() != null && tb.colWidthFractions().size() == cols) {
                    double[] fracs = tb.resolveColWidthFractions(cols);
                    html.append("    <colgroup>");
                    for (double f : fracs) {
                        html.append(String.format(Locale.ROOT, "<col style=\"width:%.1f%%;\"/>", f * 100.0));
                    }
                    html.append("</colgroup>\n");
                }
                for (int r = 0; r < tb.rows().size(); r++) {
                    List<TableCell> richCells = tb.resolveRowCells(r, cols);
                    boolean isHdr = r == 0 && tb.hasHeaderRow();
                    String cellTag = isHdr ? "th" : "td";
                    html.append("    <tr>");
                    for (int c = 0; c < cols; c++) {
                        TableCell tc = richCells.get(c);
                        String align = tc.align() != null ? tc.align()
                                : ((tb.alignments() != null && c < tb.alignments().size()) ? tb.alignments().get(c) : "left");
                        StringBuilder cellStyle = new StringBuilder();
                        if (!"left".equals(align)) cellStyle.append("text-align:").append(escapeHtml(align)).append(';');
                        String bg = StructuredDocument.normalizeHex6(tc.bgColorHex());
                        if (bg != null && !isHdr) cellStyle.append("background-color:#").append(bg).append(';');
                        String styleAttr = cellStyle.length() > 0 ? " style=\"" + cellStyle + "\"" : "";
                        html.append("<").append(cellTag).append(styleAttr).append(">")
                                .append(renderHtmlRuns(tc.runs(), isHdr))
                                .append("</").append(cellTag).append(">");
                    }
                    html.append("</tr>\n");
                }
                html.append("  </table>\n");
            } else if (block instanceof ImageBlock ib) {
                ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
                if (norm == null) continue;
                String b64 = Base64.getEncoder().encodeToString(norm.imageBytes());
                String alignCss = "center".equals(norm.align()) ? "text-align:center;" : ("right".equals(norm.align()) ? "text-align:right;" : "");
                html.append("  <p style=\"").append(alignCss).append("\"><img src=\"data:").append(escapeHtml(norm.mimeType()))
                        .append(";base64,").append(b64).append("\" alt=\"").append(escapeHtml(norm.altText())).append("\" /></p>\n");
            } else if (block instanceof HorizontalRuleBlock) {
                html.append("  <hr />\n");
            }
        }
        if (inUl) html.append("  </ul>\n");
        if (inOl) html.append("  </ol>\n");
        html.append("</body>\n</html>\n");
        return html.toString();
    }

    private static String renderHtmlRuns(List<StyledRun> runs, boolean isHeading) {
        if (runs == null) return "";
        StringBuilder inner = new StringBuilder();
        for (StyledRun sr : runs) {
            if (sr.text() == null) continue;
            String w = escapeHtml(sr.text());
            StringBuilder spanCss = new StringBuilder();
            String col = StructuredDocument.normalizeHex6(sr.colorHex());
            String hi = StructuredDocument.normalizeHex6(sr.highlightHex());
            String ff = StructuredDocument.sanitizeFontFamily(sr.fontFamily());
            if (col != null) spanCss.append("color:#").append(col).append(';');
            if (hi != null) spanCss.append("background-color:#").append(hi).append(";padding:0 2px;border-radius:2px;");
            if (ff != null && !sr.code()) spanCss.append("font-family:'").append(escapeHtml(ff)).append("',sans-serif;");
            if (!isHeading && sr.fontSizePt() > 0 && Math.abs(sr.fontSizePt() - StructuredDocument.BASE_FONT_SIZE) >= 0.8f) {
                spanCss.append(String.format(Locale.ROOT, "font-size:%.1fpt;", sr.fontSizePt()));
            }
            if (sr.linkUrl() != null && isSafeHyperlink(sr.linkUrl())) {
                if (spanCss.length() > 0) w = "<span style=\"" + spanCss + "\">" + w + "</span>";
                w = "<a href=\"" + escapeHtml(sr.linkUrl()) + "\" rel=\"noopener noreferrer\">" + w + "</a>";
            } else {
                if (sr.code()) w = "<code>" + w + "</code>";
                if (sr.strikethrough()) w = "<del>" + w + "</del>";
                if (sr.underline()) w = "<u>" + w + "</u>";
                if (sr.italic()) w = "<em>" + w + "</em>";
                if (!isHeading && sr.bold()) w = "<strong>" + w + "</strong>";
                if (spanCss.length() > 0) {
                    w = "<span style=\"" + spanCss + "\">" + w + "</span>";
                }
            }
            inner.append(w);
        }
        return inner.toString();
    }

    // =========================================================================
    // Markdown Writer
    // =========================================================================

    public static void writeMd(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        StringBuilder sb = new StringBuilder();
        int imgIdx = 1;
        boolean prevWasList = false;
        for (DocBlock block : doc.blocks()) {
            if (block instanceof ParagraphBlock pb) {
                String plain = pb.plainText().trim();
                if (plain.isEmpty()) continue;
                if (prevWasList && !pb.isListItem()) {
                    sb.append('\n');
                }
                List<StyledRun> merged = coalesceMdRuns(pb.runs(), pb.headingLevel() > 0);
                StringBuilder line = new StringBuilder();
                for (StyledRun sr : merged) {
                    line.append(formatMdRun(sr, pb.headingLevel() > 0));
                }
                String rendered = line.toString().trim();
                if (pb.headingLevel() > 0) {
                    prevWasList = false;
                    sb.append("#".repeat(Math.max(1, Math.min(6, pb.headingLevel())))).append(' ').append(rendered).append("\n\n");
                } else if (pb.blockquote()) {
                    prevWasList = false;
                    sb.append("> ").append(rendered).append("\n\n");
                } else if (pb.isListItem()) {
                    prevWasList = true;
                    String indent = "  ".repeat(Math.max(0, pb.listDepth()));
                    String marker = pb.orderedList() ? (Math.max(1, pb.listIndex()) + ". ") : "- ";
                    sb.append(indent).append(marker).append(rendered).append("\n");
                } else {
                    prevWasList = false;
                    sb.append(rendered).append("\n\n");
                }
            } else {
                if (prevWasList) {
                    sb.append('\n');
                    prevWasList = false;
                }
                if (block instanceof CodeBlock cb) {
                    String lang = cb.language() != null ? cb.language() : "";
                    sb.append("```").append(lang).append('\n').append(cb.code() != null ? cb.code() : "").append("\n```\n\n");
                } else if (block instanceof TableBlock tb) {
                    List<List<String>> rows = tb.rows();
                    int cols = rows.stream().mapToInt(List::size).max().orElse(1);
                    for (int r = 0; r < rows.size(); r++) {
                        List<TableCell> richCells = tb.resolveRowCells(r, cols);
                        boolean isHdr = r == 0 && tb.hasHeaderRow();
                        sb.append("| ");
                        for (int c = 0; c < cols; c++) {
                            TableCell tc = richCells.get(c);
                            List<StyledRun> merged = coalesceMdRuns(tc.runs(), isHdr);
                            StringBuilder cellMd = new StringBuilder();
                            for (StyledRun sr : merged) {
                                cellMd.append(formatMdRun(sr, isHdr));
                            }
                            sb.append(cellMd.toString().trim().replace("|", "\\|").replace("\n", " ")).append(" | ");
                        }
                        sb.setLength(sb.length() - 1);
                        sb.append('\n');
                        if (r == 0) {
                            sb.append("| ");
                            for (int c = 0; c < cols; c++) {
                                TableCell tc = richCells.get(c);
                                String align = tc.align() != null ? tc.align()
                                        : ((tb.alignments() != null && c < tb.alignments().size()) ? tb.alignments().get(c) : "left");
                                String sep = switch (align) {
                                    case "center" -> ":---:";
                                    case "right" -> "---:";
                                    default -> "---";
                                };
                                sb.append(sep).append(" | ");
                            }
                            sb.setLength(sb.length() - 1);
                            sb.append('\n');
                        }
                    }
                    sb.append('\n');
                } else if (block instanceof ImageBlock ib) {
                    ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
                    if (norm == null) continue;
                    String b64 = Base64.getEncoder().encodeToString(norm.imageBytes());
                    sb.append("![").append(norm.altText().replace("]", "")).append(' ').append(imgIdx++)
                            .append("](data:").append(norm.mimeType()).append(";base64,").append(b64).append(")\n\n");
                } else if (block instanceof HorizontalRuleBlock) {
                    sb.append("---\n\n");
                }
            }
        }
        Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
    }

    private static List<StyledRun> coalesceMdRuns(List<StyledRun> runs, boolean isHeading) {
        if (runs == null || runs.size() <= 1) return runs != null ? runs : List.of();
        List<StyledRun> out = new ArrayList<>();
        StyledRun cur = runs.get(0);
        for (int i = 1; i < runs.size(); i++) {
            StyledRun next = runs.get(i);
            boolean sameStyle = Objects.equals(cur.linkUrl(), next.linkUrl())
                    && cur.code() == next.code()
                    && cur.italic() == next.italic()
                    && cur.strikethrough() == next.strikethrough()
                    && cur.underline() == next.underline()
                    && (isHeading || cur.bold() == next.bold());
            if (sameStyle) {
                cur = new StyledRun(
                        (cur.text() != null ? cur.text() : "") + (next.text() != null ? next.text() : ""),
                        cur.bold(), cur.italic(), cur.underline(), cur.strikethrough(),
                        cur.code(), cur.linkUrl(), cur.fontSizePt(), cur.colorHex(),
                        cur.fontFamily(), cur.highlightHex()
                );
            } else {
                out.add(cur);
                cur = next;
            }
        }
        out.add(cur);
        return out;
    }

    private static String formatMdRun(StyledRun sr, boolean isHeading) {
        String txt = sr.text() != null ? sr.text() : "";
        if (txt.isEmpty()) return "";
        if (sr.linkUrl() != null && isSafeHyperlink(sr.linkUrl())) {
            int start = 0;
            while (start < txt.length() && Character.isWhitespace(txt.charAt(start))) start++;
            int end = txt.length();
            while (end > start && Character.isWhitespace(txt.charAt(end - 1))) end--;
            String label = txt.substring(start, end);
            if (!isHeading && sr.bold()) label = "**" + label + "**";
            return txt.substring(0, start) + "[" + label + "](" + sr.linkUrl() + ")" + txt.substring(end);
        }
        if (txt.isBlank()) return txt;
        if (sr.code()) return "`" + txt + "`";

        boolean bold = !isHeading && sr.bold();
        boolean italic = sr.italic();
        boolean strike = sr.strikethrough();
        boolean underline = sr.underline();
        if (!bold && !italic && !strike && !underline) return txt;

        int start = 0;
        while (start < txt.length() && Character.isWhitespace(txt.charAt(start))) start++;
        int end = txt.length();
        while (end > start && Character.isWhitespace(txt.charAt(end - 1))) end--;
        String core = txt.substring(start, end);
        if (underline) core = "<u>" + core + "</u>";
        if (strike) core = "~~" + core + "~~";
        if (bold && italic) core = "***" + core + "***";
        else if (bold) core = "**" + core + "**";
        else if (italic) core = "*" + core + "*";
        return txt.substring(0, start) + core + txt.substring(end);
    }

    // =========================================================================
    // TXT Writer
    // =========================================================================

    public static void writeTxt(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        StringBuilder sb = new StringBuilder();
        for (DocBlock block : doc.blocks()) {
            if (block instanceof ParagraphBlock pb) {
                String text = pb.plainText().trim();
                if (text.isEmpty()) continue;
                if (pb.blockquote()) sb.append("> ");
                if (pb.isListItem()) {
                    sb.append("  ".repeat(Math.max(0, pb.listDepth())))
                            .append(pb.orderedList() ? (Math.max(1, pb.listIndex()) + ". ") : "- ");
                }
                sb.append(text).append('\n');
                if (pb.headingLevel() > 0 || !pb.isListItem()) sb.append('\n');
            } else if (block instanceof CodeBlock cb) {
                if (cb.code() != null && !cb.code().isBlank()) {
                    sb.append(cb.code().trim()).append("\n\n");
                }
            } else if (block instanceof TableBlock tb) {
                for (List<String> row : tb.rows()) {
                    sb.append(String.join("\t", row)).append('\n');
                }
                sb.append('\n');
            } else if (block instanceof HorizontalRuleBlock) {
                sb.append("----------------------------------------\n\n");
            }
        }
        Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
    }

    // =========================================================================
    // Presentation Writers (PPTX & ODP) via shared Slide Chunking
    // =========================================================================

    private static final double SLIDE_W_PT = 793.7;
    private static final double SLIDE_H_PT = 595.3;
    private static final double SLIDE_MARGIN_X = 42.0;
    private static final double SLIDE_MARGIN_TOP = 36.0;
    private static final double SLIDE_CONTENT_W = SLIDE_W_PT - (2 * SLIDE_MARGIN_X);
    private static final double SLIDE_MAX_Y = SLIDE_H_PT - 36.0;

    private static double estimateBlockSlideHeight(DocBlock block) {
        if (block instanceof ParagraphBlock pb) {
            String txt = pb.plainText();
            double pt = pb.headingLevel() == 1 ? 22.0 : (pb.headingLevel() == 2 ? 17.0 : (pb.headingLevel() >= 3 ? 14.5 : 13.5));
            double avgCharW = pt * 0.52;
            int charsPerLine = Math.max(18, (int) Math.floor(SLIDE_CONTENT_W / Math.max(4.0, avgCharW)));
            int lines = 1 + (txt.length() / charsPerLine);
            return Math.min(260.0, lines * (pt * 1.4) + 10.0);
        } else if (block instanceof CodeBlock cb) {
            int lineCount = cb.code() != null ? cb.code().split("\n", -1).length : 1;
            return Math.min(260.0, lineCount * 16.0 + 18.0);
        } else if (block instanceof TableBlock tb) {
            return Math.min(280.0, Math.max(1, tb.rows().size()) * 26.0 + 12.0);
        } else if (block instanceof ImageBlock) {
            return 220.0;
        }
        return 20.0;
    }

    private static List<List<DocBlock>> paginateBlocksIntoSlides(StructuredDocument doc) {
        List<List<DocBlock>> slides = new ArrayList<>();
        List<DocBlock> current = new ArrayList<>();
        double curY = SLIDE_MARGIN_TOP;

        for (DocBlock block : doc.blocks()) {
            boolean explicitBreak = (block instanceof ParagraphBlock pb)
                    && (pb.pageBreakBefore() || (pb.headingLevel() == 1 && !current.isEmpty()));
            double needed = estimateBlockSlideHeight(block);

            if (!current.isEmpty() && (explicitBreak || (curY + needed > SLIDE_MAX_Y && curY > SLIDE_MARGIN_TOP + 24.0))) {
                slides.add(current);
                current = new ArrayList<>();
                curY = SLIDE_MARGIN_TOP;
            }
            current.add(block);
            curY += needed + 10.0;
        }
        if (!current.isEmpty()) {
            slides.add(current);
        }
        if (slides.isEmpty()) {
            slides.add(List.of());
        }
        return slides;
    }

    public static void writePptx(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        List<List<DocBlock>> slideChunks = paginateBlocksIntoSlides(doc);
        try (XMLSlideShow ppt = new XMLSlideShow();
             OutputStream out = Files.newOutputStream(target)) {
            ppt.setPageSize(new java.awt.Dimension((int) Math.round(SLIDE_W_PT), (int) Math.round(SLIDE_H_PT)));

            for (List<DocBlock> blocks : slideChunks) {
                XSLFSlide slide = ppt.createSlide();
                double curY = SLIDE_MARGIN_TOP;

                for (DocBlock block : blocks) {
                    if (block instanceof ParagraphBlock pb) {
                        double h = estimateBlockSlideHeight(pb);
                        XSLFTextBox box = slide.createTextBox();
                        box.setAnchor(new java.awt.geom.Rectangle2D.Double(SLIDE_MARGIN_X, curY, SLIDE_CONTENT_W, h));
                        XSLFTextParagraph p = box.addNewTextParagraph();
                        if (pb.isListItem()) {
                            p.setBullet(true);
                            p.setIndentLevel(Math.min(4, Math.max(0, pb.listDepth())));
                        }
                        switch (pb.align()) {
                            case "center" -> p.setTextAlign(org.apache.poi.sl.usermodel.TextParagraph.TextAlign.CENTER);
                            case "right" -> p.setTextAlign(org.apache.poi.sl.usermodel.TextParagraph.TextAlign.RIGHT);
                            case "justify" -> p.setTextAlign(org.apache.poi.sl.usermodel.TextParagraph.TextAlign.JUSTIFY);
                            default -> {}
                        }
                        List<StyledRun> runs = pb.runs();
                        if (runs == null || runs.isEmpty()) {
                            XSLFTextRun tr = p.addNewTextRun();
                            tr.setText("");
                        } else {
                            for (StyledRun sr : runs) {
                                XSLFTextRun tr = p.addNewTextRun();
                                tr.setText(sr.text() != null ? sr.text() : "");
                                boolean isHeading = pb.headingLevel() > 0;
                                double sz = isHeading
                                        ? (pb.headingLevel() == 1 ? 22.0 : (pb.headingLevel() == 2 ? 17.0 : 14.5))
                                        : Math.max(11.0, Math.min(20.0, sr.fontSizePt() > 5f ? sr.fontSizePt() : 13.0));
                                tr.setFontSize(sz);
                                tr.setBold(isHeading || sr.bold());
                                tr.setItalic(sr.italic());
                                tr.setUnderlined(sr.underline());
                                if (sr.fontFamily() != null && !sr.fontFamily().isBlank()) {
                                    tr.setFontFamily(sr.fontFamily());
                                }
                                Color c = parseHexColorOrDefault(sr.colorHex(), isHeading ? new Color(15, 23, 42) : new Color(51, 65, 85));
                                tr.setFontColor(c);
                            }
                        }
                        curY += h + 10.0;
                    } else if (block instanceof CodeBlock cb) {
                        double h = estimateBlockSlideHeight(cb);
                        XSLFTextBox box = slide.createTextBox();
                        box.setAnchor(new java.awt.geom.Rectangle2D.Double(SLIDE_MARGIN_X, curY, SLIDE_CONTENT_W, h));
                        box.setFillColor(new Color(241, 245, 249));
                        XSLFTextParagraph p = box.addNewTextParagraph();
                        XSLFTextRun tr = p.addNewTextRun();
                        tr.setText(cb.code() != null ? cb.code() : "");
                        tr.setFontFamily("Courier New");
                        tr.setFontSize(11.0);
                        tr.setFontColor(new Color(30, 41, 59));
                        curY += h + 10.0;
                    } else if (block instanceof TableBlock tb) {
                        List<List<String>> rows = tb.rows();
                        if (rows == null || rows.isEmpty()) continue;
                        int numRows = rows.size();
                        int numCols = Math.max(1, rows.stream().mapToInt(List::size).max().orElse(1));
                        double h = estimateBlockSlideHeight(tb);
                        XSLFTable table = slide.createTable(numRows, numCols);
                        table.setAnchor(new java.awt.geom.Rectangle2D.Double(SLIDE_MARGIN_X, curY, SLIDE_CONTENT_W, h));
                        for (int r = 0; r < numRows; r++) {
                            List<TableCell> rich = tb.resolveRowCells(r, numCols);
                            boolean hdr = r == 0 && tb.hasHeaderRow();
                            for (int c = 0; c < numCols; c++) {
                                XSLFTableCell cell = table.getCell(r, c);
                                if (cell == null) continue;
                                TableCell tc = rich.get(c);
                                cell.setText(tc.plainText());
                                if (hdr) {
                                    cell.setFillColor(new Color(229, 231, 235));
                                } else {
                                    String bg = StructuredDocument.normalizeHex6(tc.bgColorHex());
                                    if (bg != null) cell.setFillColor(parseHexColorOrDefault(bg, Color.WHITE));
                                }
                            }
                        }
                        curY += h + 12.0;
                    } else if (block instanceof ImageBlock ib) {
                        ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
                        if (norm == null) continue;
                        double availH = Math.max(80.0, Math.min(260.0, SLIDE_MAX_Y - curY));
                        double rawW = norm.widthPt() > 0 ? norm.widthPt() : 320.0;
                        double rawH = norm.heightPt() > 0 ? norm.heightPt() : 180.0;
                        double scale = Math.min(SLIDE_CONTENT_W / rawW, availH / rawH);
                        double drawW = Math.max(24.0, rawW * scale);
                        double drawH = Math.max(24.0, rawH * scale);
                        XSLFPictureData pd = ppt.addPicture(norm.imageBytes(), PictureData.PictureType.PNG);
                        XSLFPictureShape pic = slide.createPicture(pd);
                        pic.setAnchor(new java.awt.geom.Rectangle2D.Double((SLIDE_W_PT - drawW) / 2.0, curY, drawW, drawH));
                        curY += drawH + 12.0;
                    }
                }
            }
            ppt.write(out);
        }
    }

    public static void writeOdp(StructuredDocument doc, Path target) throws IOException {
        doc = stripStrayDoctypeArtifacts(doc);
        List<List<DocBlock>> slideChunks = paginateBlocksIntoSlides(doc);
        Map<String, byte[]> mediaEntries = new LinkedHashMap<>();

        StringBuilder autoStyles = new StringBuilder();
        StringBuilder bodyXml = new StringBuilder();
        autoStyles.append("<style:style style:name=\"dp1\" style:family=\"drawing-page\"><style:drawing-page-properties presentation:display-footer=\"false\" presentation:display-page-number=\"false\"/></style:style>");
        autoStyles.append("<style:style style:name=\"grText\" style:family=\"graphic\"><style:graphic-properties draw:stroke=\"none\" draw:fill=\"none\"/></style:style>");
        autoStyles.append("<style:style style:name=\"grCode\" style:family=\"graphic\"><style:graphic-properties draw:stroke=\"solid\" svg:stroke-color=\"#cbd5e1\" draw:fill=\"solid\" draw:fill-color=\"#f1f5f9\"/></style:style>");
        autoStyles.append("<style:style style:name=\"grImg\" style:family=\"graphic\"><style:graphic-properties draw:stroke=\"none\" draw:fill=\"none\"/></style:style>");
        autoStyles.append("<style:style style:name=\"cellHdr\" style:family=\"table-cell\"><style:graphic-properties draw:fill=\"solid\" draw:fill-color=\"#e5e7eb\"/></style:style>");

        int styleSeq = 1;
        int picSeq = 1;
        for (int sIdx = 0; sIdx < slideChunks.size(); sIdx++) {
            bodyXml.append("<draw:page draw:name=\"page").append(sIdx + 1)
                    .append("\" draw:style-name=\"dp1\" draw:master-page-name=\"Default\">");
            double curY = SLIDE_MARGIN_TOP;

            for (DocBlock block : slideChunks.get(sIdx)) {
                if (block instanceof ParagraphBlock pb) {
                    double h = estimateBlockSlideHeight(pb);
                    String pStyle = "P" + (styleSeq++);
                    autoStyles.append("<style:style style:name=\"").append(pStyle).append("\" style:family=\"paragraph\">")
                            .append("<style:paragraph-properties fo:text-align=\"").append(escapeXml(pb.align()))
                            .append("\"/></style:style>");

                    bodyXml.append("<draw:frame draw:style-name=\"grText\" svg:x=\"").append(ptToCmStr(SLIDE_MARGIN_X))
                            .append("\" svg:y=\"").append(ptToCmStr(curY))
                            .append("\" svg:width=\"").append(ptToCmStr(SLIDE_CONTENT_W))
                            .append("\" svg:height=\"").append(ptToCmStr(h))
                            .append("\"><draw:text-box><text:p text:style-name=\"").append(pStyle).append("\">");
                    if (pb.isListItem()) {
                        bodyXml.append(pb.orderedList() ? (Math.max(1, pb.listIndex()) + ". ") : "\u2022 ");
                    }
                    for (StyledRun sr : pb.runs()) {
                        String tStyle = "T" + (styleSeq++);
                        boolean isHeading = pb.headingLevel() > 0;
                        float sz = isHeading
                                ? (pb.headingLevel() == 1 ? 22f : (pb.headingLevel() == 2 ? 17f : 14.5f))
                                : Math.max(11f, Math.min(20f, sr.fontSizePt() > 5f ? sr.fontSizePt() : 13f));
                        String hex = StructuredDocument.normalizeHex6(sr.colorHex());
                        String color = hex != null ? ("#" + hex) : (isHeading ? "#0f172a" : "#334155");
                        autoStyles.append("<style:style style:name=\"").append(tStyle).append("\" style:family=\"text\">")
                                .append("<style:text-properties fo:font-size=\"").append(String.format(Locale.ROOT, "%.1fpt", sz))
                                .append("\" fo:color=\"").append(color).append('"');
                        if (sr.fontFamily() != null && !sr.fontFamily().isBlank()) {
                            autoStyles.append(" fo:font-family=\"").append(escapeXml(sr.fontFamily())).append('"');
                        }
                        if (isHeading || sr.bold()) autoStyles.append(" fo:font-weight=\"bold\"");
                        if (sr.italic()) autoStyles.append(" fo:font-style=\"italic\"");
                        if (sr.underline()) autoStyles.append(" style:text-underline-style=\"solid\"");
                        autoStyles.append("/></style:style>");
                        bodyXml.append("<text:span text:style-name=\"").append(tStyle).append("\">")
                                .append(escapeXml(sr.text() != null ? sr.text() : "")).append("</text:span>");
                    }
                    bodyXml.append("</text:p></draw:text-box></draw:frame>");
                    curY += h + 10.0;
                } else if (block instanceof CodeBlock cb) {
                    double h = estimateBlockSlideHeight(cb);
                    bodyXml.append("<draw:frame draw:style-name=\"grCode\" svg:x=\"").append(ptToCmStr(SLIDE_MARGIN_X))
                            .append("\" svg:y=\"").append(ptToCmStr(curY))
                            .append("\" svg:width=\"").append(ptToCmStr(SLIDE_CONTENT_W))
                            .append("\" svg:height=\"").append(ptToCmStr(h))
                            .append("\"><draw:text-box><text:p>")
                            .append(escapeXml(cb.code() != null ? cb.code() : ""))
                            .append("</text:p></draw:text-box></draw:frame>");
                    curY += h + 10.0;
                } else if (block instanceof TableBlock tb) {
                    List<List<String>> rows = tb.rows();
                    if (rows == null || rows.isEmpty()) continue;
                    int numCols = Math.max(1, rows.stream().mapToInt(List::size).max().orElse(1));
                    double h = estimateBlockSlideHeight(tb);
                    bodyXml.append("<draw:frame svg:x=\"").append(ptToCmStr(SLIDE_MARGIN_X))
                            .append("\" svg:y=\"").append(ptToCmStr(curY))
                            .append("\" svg:width=\"").append(ptToCmStr(SLIDE_CONTENT_W))
                            .append("\" svg:height=\"").append(ptToCmStr(h))
                            .append("\"><table:table>");
                    for (int c = 0; c < numCols; c++) bodyXml.append("<table:table-column/>");
                    for (int r = 0; r < rows.size(); r++) {
                        List<TableCell> rich = tb.resolveRowCells(r, numCols);
                        boolean hdr = r == 0 && tb.hasHeaderRow();
                        bodyXml.append("<table:table-row>");
                        for (int c = 0; c < numCols; c++) {
                            bodyXml.append("<table:table-cell");
                            if (hdr) bodyXml.append(" table:style-name=\"cellHdr\"");
                            bodyXml.append("><text:p>").append(escapeXml(rich.get(c).plainText())).append("</text:p></table:table-cell>");
                        }
                        bodyXml.append("</table:table-row>");
                    }
                    bodyXml.append("</table:table></draw:frame>");
                    curY += h + 12.0;
                } else if (block instanceof ImageBlock ib) {
                    ImageBlock norm = StructuredDocument.buildNormalizedImage(ib.imageBytes(), ib.mimeType(), ib.widthPt(), ib.heightPt(), ib.align(), ib.altText());
                    if (norm == null) continue;
                    double availH = Math.max(80.0, Math.min(260.0, SLIDE_MAX_Y - curY));
                    double rawW = norm.widthPt() > 0 ? norm.widthPt() : 320.0;
                    double rawH = norm.heightPt() > 0 ? norm.heightPt() : 180.0;
                    double scale = Math.min(SLIDE_CONTENT_W / rawW, availH / rawH);
                    double drawW = Math.max(24.0, rawW * scale);
                    double drawH = Math.max(24.0, rawH * scale);
                    String picEntry = "Pictures/img-" + (picSeq++) + ".png";
                    mediaEntries.put(picEntry, norm.imageBytes());
                    bodyXml.append("<draw:frame draw:style-name=\"grImg\" svg:x=\"").append(ptToCmStr((SLIDE_W_PT - drawW) / 2.0))
                            .append("\" svg:y=\"").append(ptToCmStr(curY))
                            .append("\" svg:width=\"").append(ptToCmStr(drawW))
                            .append("\" svg:height=\"").append(ptToCmStr(drawH))
                            .append("\"><draw:image xlink:href=\"").append(picEntry)
                            .append("\" xlink:type=\"simple\" xlink:show=\"embed\" xlink:actuate=\"onLoad\"/></draw:frame>");
                    curY += drawH + 12.0;
                }
            }
            bodyXml.append("</draw:page>");
        }

        String wCm = ptToCmStr(SLIDE_W_PT);
        String hCm = ptToCmStr(SLIDE_H_PT);
        String stylesXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<office:document-styles xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" "
                + "xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" "
                + "xmlns:draw=\"urn:oasis:names:tc:opendocument:xmlns:drawing:1.0\" office:version=\"1.2\">"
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
            manifest.append("  <manifest:file-entry manifest:full-path=\"").append(escapeXml(picEntry))
                    .append("\" manifest:media-type=\"image/png\"/>\n");
        }
        manifest.append("</manifest:manifest>\n");

        byte[] mimeBytes = "application/vnd.oasis.opendocument.presentation".getBytes(StandardCharsets.US_ASCII);
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
            ZipEntry mimeEntry = new ZipEntry("mimetype");
            mimeEntry.setMethod(ZipEntry.STORED);
            mimeEntry.setSize(mimeBytes.length);
            mimeEntry.setCompressedSize(mimeBytes.length);
            CRC32 crc = new CRC32();
            crc.update(mimeBytes);
            mimeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimeEntry);
            zos.write(mimeBytes);
            zos.closeEntry();

            writeZipText(zos, "META-INF/manifest.xml", manifest.toString());
            writeZipText(zos, "styles.xml", stylesXml);
            writeZipText(zos, "content.xml", contentXml);
            for (Map.Entry<String, byte[]> img : mediaEntries.entrySet()) {
                zos.putNextEntry(new ZipEntry(img.getKey()));
                zos.write(img.getValue());
                zos.closeEntry();
            }
        }
    }

    private static String ptToCmStr(double pt) {
        return String.format(Locale.ROOT, "%.3fcm", pt * 2.54 / 72.0);
    }

    private static Color parseHexColorOrDefault(String hex, Color fallback) {
        String norm = StructuredDocument.normalizeHex6(hex);
        if (norm == null) return fallback;
        try {
            return new Color(Integer.parseInt(norm, 16));
        } catch (Exception e) {
            return fallback;
        }
    }

    private static void writeZipText(ZipOutputStream zos, String name, String content) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(content.getBytes(StandardCharsets.UTF_8));
        zos.closeEntry();
    }

    public static boolean isSafeHyperlink(String url) {
        if (url == null || url.isBlank()) return false;
        String lower = url.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("mailto:");
    }

    public static String escapeHtml(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }

    public static String escapeXml(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }
}
