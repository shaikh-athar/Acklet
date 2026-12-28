package com.code.acklet.converter.engine.sheet;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.BorderSide;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.CellData;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.CellKind;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.CellStyleInfo;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.ConditionalFormattingRuleInfo;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.HyperlinkKind;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.RowData;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.SheetData;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.SheetImage;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDBorderStyleDictionary;
import org.apache.poi.ss.util.CellReference;

import java.awt.Color;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Bidi;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Renders structured {@link SheetData} worksheets cleanly to multi-page vector PDF documents
 * via PDFBox with dynamic column scaling, text wrapping, repeating header rows on continuation
 * pages, clickable hyperlinks, numeric alignment, RTL ordering, embedded images, and footers.
 */
public final class SpreadsheetPdfRenderer {

    private static final float MARGIN_X = 32f;
    private static final float MARGIN_TOP = 36f;
    private static final float MARGIN_BOTTOM = 34f;
    private static final float CELL_PAD_X = 5f;
    private static final float CELL_PAD_Y = 4f;
    private static final Color COLOR_INK = new Color(17, 24, 39);
    private static final Color COLOR_MUTED = new Color(100, 116, 139);
    private static final Color COLOR_HEADER_BG = new Color(241, 245, 249);
    private static final Color COLOR_ZEBRA_BG = new Color(248, 250, 252);
    private static final Color COLOR_LINK = new Color(37, 99, 235);
    private static final Color COLOR_GRID = new Color(226, 232, 240);
    private static final Color COLOR_BANNER_BG = new Color(239, 246, 255);

    private SpreadsheetPdfRenderer() {}

    public static void render(
            List<SheetData> sheets,
            Path target,
            ConversionOptions options) throws IOException {

        String pageFit = options != null && options.getPageFit() != null
                ? options.getPageFit().trim()
                : "auto";
        String orientation = options != null && options.getOrientation() != null
                ? options.getOrientation().trim().toLowerCase(Locale.ROOT)
                : "auto";

        try (PDDocument doc = new PDDocument()) {
            FontBundle fonts = loadFonts(doc);

            for (SheetData sheet : sheets) {
                renderSheet(doc, sheet, fonts, pageFit, orientation);
            }

            if (doc.getNumberOfPages() == 0) {
                doc.addPage(new PDPage(PDRectangle.A4));
            }
            stampFooters(doc, fonts.regular);
            doc.save(target.toFile());
        }
    }

    private static void renderSheet(
            PDDocument doc,
            SheetData sheet,
            FontBundle fonts,
            String pageFit,
            String orientation) throws IOException {

        List<RowData> visibleRows = new ArrayList<>();
        for (RowData r : sheet.rows()) {
            if (!r.hidden()) {
                visibleRows.add(r);
            }
        }
        int rawColCount = Math.max(1, sheet.maxColumnCount());
        List<Integer> visibleCols = new ArrayList<>();
        for (int c = 0; c < rawColCount; c++) {
            if (!sheet.isColumnHidden(c)) {
                visibleCols.add(c);
            }
        }
        if (visibleCols.isEmpty()) {
            visibleCols.add(0);
        }
        int colCount = visibleCols.size();
        boolean useLandscape = resolveLandscape(orientation, colCount, sheet);
        PDRectangle pageSize = useLandscape
                ? new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth())
                : PDRectangle.A4;

        float usableWidth = pageSize.getWidth() - 2f * MARGIN_X;
        float fontSize = "onePage".equalsIgnoreCase(pageFit) && visibleRows.size() > 28
                ? 7.2f
                : (colCount >= 9 ? 7.8f : 8.8f);
        float lineHeight = fontSize * 1.32f;

        float[] colWidths = computeColumnWidths(sheet, visibleRows, visibleCols, usableWidth, pageFit);
        RowData headerRow = visibleRows.isEmpty() ? null : visibleRows.get(0);
        boolean repeatHeader = headerRow != null && SpreadsheetWorkbook.looksLikeHeaderRow(headerRow);

        PDPage page = new PDPage(pageSize);
        doc.addPage(page);
        PDPageContentStream cs = new PDPageContentStream(doc, page);
        float y = pageSize.getHeight() - MARGIN_TOP;

        y = drawSheetBanner(cs, sheet, visibleRows.size(), fonts, pageSize, y, usableWidth);

        if (visibleRows.isEmpty()) {
            cs.beginText();
            cs.setFont(fonts.regular, 9.5f);
            cs.setNonStrokingColor(COLOR_MUTED);
            cs.newLineAtOffset(MARGIN_X, y - 16f);
            cs.showText(sanitizeForFont(fonts.regular, "(Empty worksheet)"));
            cs.endText();
            cs = drawSheetImages(doc, cs, pageSize, sheet, fonts, MARGIN_X, y - 36f, usableWidth);
            cs.close();
            return;
        }

        for (int rIdx = 0; rIdx < visibleRows.size(); rIdx++) {
            RowData row = visibleRows.get(rIdx);
            boolean isHeader = (rIdx == 0 && repeatHeader);
            boolean isZebra = (!isHeader && (rIdx % 2 == 1));
            PreparedRow prep = prepareRow(sheet, row, visibleCols, colWidths, fonts, fontSize, lineHeight, isHeader);

            if (y - prep.height < MARGIN_BOTTOM) {
                cs.close();
                page = new PDPage(pageSize);
                doc.addPage(page);
                cs = new PDPageContentStream(doc, page);
                y = pageSize.getHeight() - MARGIN_TOP;
                y = drawCompactContinuationHeader(cs, sheet.name(), fonts, pageSize, y);

                if (repeatHeader && headerRow != null) {
                    PreparedRow hdrPrep = prepareRow(sheet, headerRow, visibleCols, colWidths, fonts, fontSize, lineHeight, true);
                    drawRow(page, cs, hdrPrep, colWidths, MARGIN_X, y, fonts, fontSize, lineHeight, true, false);
                    y -= hdrPrep.height;
                }
            }

            drawRow(page, cs, prep, colWidths, MARGIN_X, y, fonts, fontSize, lineHeight, isHeader, isZebra);
            y -= prep.height;
        }

        if (sheet.images() != null && !sheet.images().isEmpty()) {
            if (y - 120f < MARGIN_BOTTOM) {
                cs.close();
                page = new PDPage(pageSize);
                doc.addPage(page);
                cs = new PDPageContentStream(doc, page);
                y = pageSize.getHeight() - MARGIN_TOP;
            }
            cs = drawSheetImages(doc, cs, pageSize, sheet, fonts, MARGIN_X, y - 12f, usableWidth);
        }

        cs.close();
    }

    private static float drawSheetBanner(
            PDPageContentStream cs,
            SheetData sheet,
            int visibleRowCount,
            FontBundle fonts,
            PDRectangle pageSize,
            float y,
            float usableWidth) throws IOException {

        float bannerHeight = 24f;
        cs.setNonStrokingColor(COLOR_BANNER_BG);
        cs.addRect(MARGIN_X, y - bannerHeight, usableWidth, bannerHeight);
        cs.fill();

        cs.setStrokingColor(COLOR_GRID);
        cs.setLineWidth(0.6f);
        cs.addRect(MARGIN_X, y - bannerHeight, usableWidth, bannerHeight);
        cs.stroke();

        cs.beginText();
        cs.setFont(fonts.bold, 10.5f);
        cs.setNonStrokingColor(COLOR_INK);
        cs.newLineAtOffset(MARGIN_X + 8f, y - 16f);
        cs.showText(sanitizeForFont(fonts.bold, sheet.name()));
        cs.endText();

        String meta = visibleRowCount + (visibleRowCount == 1 ? " row" : " rows");
        if (sheet.hidden() || sheet.veryHidden()) {
            meta += " (hidden)";
        }
        String cleanMeta = sanitizeForFont(fonts.regular, meta);
        float metaWidth = measureTextWidth(fonts.regular, 8.5f, cleanMeta);
        cs.beginText();
        cs.setFont(fonts.regular, 8.5f);
        cs.setNonStrokingColor(COLOR_MUTED);
        cs.newLineAtOffset(pageSize.getWidth() - MARGIN_X - metaWidth - 8f, y - 15.5f);
        cs.showText(cleanMeta);
        cs.endText();

        return y - bannerHeight - 6f;
    }

    private static float drawCompactContinuationHeader(
            PDPageContentStream cs,
            String sheetName,
            FontBundle fonts,
            PDRectangle pageSize,
            float y) throws IOException {
        String label = sanitizeForFont(fonts.regular, sheetName + " (continued)");
        cs.beginText();
        cs.setFont(fonts.regular, 8.5f);
        cs.setNonStrokingColor(COLOR_MUTED);
        cs.newLineAtOffset(MARGIN_X, y - 10f);
        cs.showText(label);
        cs.endText();
        return y - 16f;
    }

    private static void drawRow(
            PDPage page,
            PDPageContentStream cs,
            PreparedRow prep,
            float[] colWidths,
            float startX,
            float topY,
            FontBundle fonts,
            float fontSize,
            float lineHeight,
            boolean isHeader,
            boolean isZebra) throws IOException {

        float totalW = 0f;
        for (float w : colWidths) {
            totalW += w;
        }
        float bottomY = topY - prep.height;

        if (isHeader) {
            cs.setNonStrokingColor(COLOR_HEADER_BG);
            cs.addRect(startX, bottomY, totalW, prep.height);
            cs.fill();
        } else if (isZebra) {
            cs.setNonStrokingColor(COLOR_ZEBRA_BG);
            cs.addRect(startX, bottomY, totalW, prep.height);
            cs.fill();
        }

        // Paint per-cell explicit background fill colors
        float bgCursorX = startX;
        for (int c = 0; c < colWidths.length; c++) {
            PreparedCell pc = prep.cells.get(c);
            if (pc.bgColor != null) {
                cs.setNonStrokingColor(pc.bgColor);
                cs.addRect(bgCursorX, bottomY, colWidths[c], prep.height);
                cs.fill();
            }
            bgCursorX += colWidths[c];
        }

        cs.setStrokingColor(COLOR_GRID);
        cs.setLineWidth(isHeader ? 0.7f : 0.45f);
        cs.addRect(startX, bottomY, totalW, prep.height);
        cs.stroke();

        float cursorX = startX;
        for (int c = 0; c < colWidths.length; c++) {
            float cellW = colWidths[c];
            if (c > 0) {
                cs.setStrokingColor(COLOR_GRID);
                cs.setLineWidth(0.45f);
                cs.moveTo(cursorX, topY);
                cs.lineTo(cursorX, bottomY);
                cs.stroke();
            }

            PreparedCell pc = prep.cells.get(c);
            drawCellBorders(cs, pc, cursorX, topY, bottomY, cellW);

            PDFont font = (isHeader || pc.bold) ? fonts.bold : fonts.regular;
            Color ink = pc.fontColor != null ? pc.fontColor : (pc.hasLink ? COLOR_LINK : COLOR_INK);

            float textY = topY - CELL_PAD_Y - fontSize + 1.5f;
            for (String line : pc.lines) {
                String cleanLine = sanitizeForFont(font, pc.rtl ? reorderBidi(line) : line);
                float lineW = measureTextWidth(font, fontSize, cleanLine);
                float textX;
                if ("CENTER".equals(pc.hAlign)) {
                    textX = Math.max(cursorX + CELL_PAD_X, cursorX + (cellW - lineW) / 2f);
                } else if ("RIGHT".equals(pc.hAlign) || (pc.hAlign == null && pc.rightAlign && !isHeader)) {
                    textX = Math.max(cursorX + CELL_PAD_X, cursorX + cellW - CELL_PAD_X - lineW);
                } else {
                    textX = cursorX + CELL_PAD_X;
                }
                cs.beginText();
                cs.setFont(font, fontSize);
                cs.setNonStrokingColor(ink);
                cs.newLineAtOffset(textX, textY);
                cs.showText(cleanLine);
                cs.endText();

                if ((pc.underline || pc.hasLink) && !cleanLine.isEmpty()) {
                    cs.setStrokingColor(ink);
                    cs.setLineWidth(0.55f);
                    cs.moveTo(textX, textY - 1.5f);
                    cs.lineTo(textX + lineW, textY - 1.5f);
                    cs.stroke();
                }
                textY -= lineHeight;
            }

            if (pc.linkTarget != null && (pc.linkKind == HyperlinkKind.URL || pc.linkKind == HyperlinkKind.EMAIL)) {
                PDAnnotationLink linkAnnot = new PDAnnotationLink();
                PDBorderStyleDictionary border = new PDBorderStyleDictionary();
                border.setWidth(0f);
                linkAnnot.setBorderStyle(border);
                linkAnnot.setRectangle(new PDRectangle(cursorX + 1f, bottomY + 1f, Math.max(4f, cellW - 2f), Math.max(4f, prep.height - 2f)));
                PDActionURI action = new PDActionURI();
                action.setURI(pc.linkTarget);
                linkAnnot.setAction(action);
                page.getAnnotations().add(linkAnnot);
            }

            cursorX += cellW;
        }
    }

    private static void drawCellBorders(
            PDPageContentStream cs,
            PreparedCell pc,
            float leftX,
            float topY,
            float bottomY,
            float width) throws IOException {
        float rightX = leftX + width;
        if (pc.borderTop != null) {
            drawBorderLine(cs, pc.borderTop, leftX, topY, rightX, topY);
        }
        if (pc.borderBottom != null) {
            drawBorderLine(cs, pc.borderBottom, leftX, bottomY, rightX, bottomY);
        }
        if (pc.borderLeft != null) {
            drawBorderLine(cs, pc.borderLeft, leftX, bottomY, leftX, topY);
        }
        if (pc.borderRight != null) {
            drawBorderLine(cs, pc.borderRight, rightX, bottomY, rightX, topY);
        }
    }

    private static void drawBorderLine(
            PDPageContentStream cs,
            BorderSide border,
            float x1,
            float y1,
            float x2,
            float y2) throws IOException {
        if (border.style() == null || "NONE".equalsIgnoreCase(border.style())) {
            return;
        }
        Color c = parseHexColor(border.colorHex());
        cs.setStrokingColor(c != null ? c : COLOR_INK);
        float lw = "THICK".equalsIgnoreCase(border.style()) ? 1.5f
                : ("MEDIUM".equalsIgnoreCase(border.style()) ? 1.0f : 0.65f);
        cs.setLineWidth(lw);
        cs.moveTo(x1, y1);
        cs.lineTo(x2, y2);
        cs.stroke();
    }

    private static PDPageContentStream drawSheetImages(
            PDDocument doc,
            PDPageContentStream cs,
            PDRectangle pageSize,
            SheetData sheet,
            FontBundle fonts,
            float startX,
            float topY,
            float usableWidth) throws IOException {
        if (sheet.images() == null || sheet.images().isEmpty()) {
            return cs;
        }
        float y = topY;
        for (SheetImage img : sheet.images()) {
            if (img.data() == null || img.data().length == 0) {
                continue;
            }
            try {
                PDImageXObject pdImg = PDImageXObject.createFromByteArray(doc, img.data(), "sheet-img." + img.extension());
                float maxW = img.fromChart() ? Math.min(400f, usableWidth) : Math.min(260f, usableWidth);
                float maxH = img.fromChart() ? 220f : 140f;
                float scale = Math.min(maxW / Math.max(1, pdImg.getWidth()), maxH / Math.max(1, pdImg.getHeight()));
                scale = Math.min(scale, 1.0f);
                float drawW = pdImg.getWidth() * scale;
                float drawH = pdImg.getHeight() * scale;
                float captionSpace = (img.title() != null && !img.title().isBlank()) ? 14f : 0f;
                if (y - (drawH + captionSpace) < MARGIN_BOTTOM) {
                    cs.close();
                    PDPage nextPage = new PDPage(pageSize);
                    doc.addPage(nextPage);
                    cs = new PDPageContentStream(doc, nextPage);
                    y = pageSize.getHeight() - MARGIN_TOP;
                    y = drawCompactContinuationHeader(cs, sheet.name() + " (Visuals)", fonts, pageSize, y);
                }
                if (captionSpace > 0f) {
                    cs.beginText();
                    cs.setFont(fonts.bold, 8.5f);
                    cs.setNonStrokingColor(COLOR_INK);
                    cs.newLineAtOffset(startX, y - 9f);
                    cs.showText(sanitizeForFont(fonts.bold, img.title()));
                    cs.endText();
                    y -= captionSpace;
                }
                cs.drawImage(pdImg, startX, y - drawH, drawW, drawH);
                y -= (drawH + 12f);
            } catch (Exception ignored) {
            }
        }
        return cs;
    }

    private static void stampFooters(PDDocument doc, PDFont font) throws IOException {
        int total = doc.getNumberOfPages();
        for (int i = 0; i < total; i++) {
            PDPage page = doc.getPage(i);
            PDRectangle box = page.getMediaBox();
            String label = sanitizeForFont(font, "Page " + (i + 1) + " of " + total);
            float w = measureTextWidth(font, 8f, label);
            try (PDPageContentStream cs = new PDPageContentStream(
                    doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                cs.beginText();
                cs.setFont(font, 8f);
                cs.setNonStrokingColor(COLOR_MUTED);
                cs.newLineAtOffset(box.getWidth() - MARGIN_X - w, 16f);
                cs.showText(label);
                cs.endText();
            }
        }
    }

    private static boolean resolveLandscape(String orientation, int colCount, SheetData sheet) {
        if ("landscape".equals(orientation)) {
            return true;
        }
        if ("portrait".equals(orientation)) {
            return false;
        }
        if (sheet.printSettings() != null && sheet.printSettings().landscape()) {
            return true;
        }
        if (colCount >= 6) {
            return true;
        }
        int totalPx = 0;
        for (int c = 0; c < sheet.columnWidthsPx().size(); c++) {
            if (sheet.isColumnHidden(c)) {
                continue;
            }
            Integer px = sheet.columnWidthsPx().get(c);
            totalPx += px != null ? px : 96;
        }
        return totalPx > 540;
    }

    private static float[] computeColumnWidths(
            SheetData sheet,
            List<RowData> rows,
            List<Integer> visibleCols,
            float usableWidth,
            String pageFit) {
        int colCount = visibleCols.size();
        float[] natural = new float[colCount];
        for (int idx = 0; idx < colCount; idx++) {
            int origCol = visibleCols.get(idx);
            float w = origCol < sheet.columnWidthsPx().size() && sheet.columnWidthsPx().get(origCol) != null
                    ? sheet.columnWidthsPx().get(origCol) * 0.72f
                    : 72f;
            int maxChars = 6;
            for (int r = 0; r < Math.min(rows.size(), 80); r++) {
                CellData cd = rows.get(r).cellAt(origCol);
                if (cd != null && !cd.isEmpty()) {
                    maxChars = Math.max(maxChars, Math.min(34, cd.displayText().length()));
                }
            }
            float contentEst = Math.max(44f, Math.min(200f, maxChars * 5.2f + 12f));
            natural[idx] = Math.max(40f, Math.min(220f, Math.max(w * 0.85f, contentEst)));
        }

        float sum = 0f;
        for (float w : natural) {
            sum += w;
        }
        if (sum <= 0f) {
            sum = colCount * 72f;
        }

        boolean scaleToWidth = "fitWidth".equalsIgnoreCase(pageFit)
                || "fit".equalsIgnoreCase(pageFit)
                || "onePage".equalsIgnoreCase(pageFit)
                || "auto".equalsIgnoreCase(pageFit)
                || sum > usableWidth;

        if (scaleToWidth && (sum > usableWidth || "fitWidth".equalsIgnoreCase(pageFit) || "fit".equalsIgnoreCase(pageFit))) {
            float ratio = usableWidth / sum;
            for (int c = 0; c < colCount; c++) {
                natural[c] = Math.max(26f, natural[c] * ratio);
            }
            float scaledSum = 0f;
            for (float w : natural) {
                scaledSum += w;
            }
            if (scaledSum > usableWidth) {
                float fix = usableWidth / scaledSum;
                for (int c = 0; c < colCount; c++) {
                    natural[c] *= fix;
                }
            }
        }
        return natural;
    }

    private static PreparedRow prepareRow(
            SheetData sheet,
            RowData row,
            List<Integer> visibleCols,
            float[] colWidths,
            FontBundle fonts,
            float fontSize,
            float lineHeight,
            boolean isHeader) {
        List<PreparedCell> cells = new ArrayList<>(visibleCols.size());
        int maxLines = 1;

        for (int idx = 0; idx < visibleCols.size(); idx++) {
            int origCol = visibleCols.get(idx);
            CellData cd = row.cellAt(origCol);
            CellStyleInfo st = cd != null ? cd.style() : null;
            ConditionalFormattingRuleInfo cfMatch = matchSimpleConditionalRule(sheet, row.rowIndex(), origCol, cd);

            String text = cd != null ? cd.displayText() : "";
            boolean bold = isHeader || (cd != null && cd.bold())
                    || (st != null && st.bold())
                    || (cfMatch != null && cfMatch.bold());
            boolean underline = (st != null && st.underline());
            PDFont font = bold ? fonts.bold : fonts.regular;
            float availW = Math.max(12f, colWidths[idx] - 2f * CELL_PAD_X);
            List<String> wrapped = wrapText(text, font, fontSize, availW);
            maxLines = Math.max(maxLines, wrapped.size());

            boolean rightAlign = cd != null && (cd.kind() == CellKind.INTEGER
                    || cd.kind() == CellKind.DOUBLE
                    || cd.kind() == CellKind.DATE
                    || cd.kind() == CellKind.DATETIME);
            String hAlign = st != null && st.hAlign() != null && !"GENERAL".equalsIgnoreCase(st.hAlign())
                    ? st.hAlign().toUpperCase(Locale.ROOT)
                    : null;

            Color bgColor = st != null ? parseHexColor(st.bgColorHex()) : null;
            if (bgColor == null && cfMatch != null) {
                bgColor = parseHexColor(cfMatch.bgColorHex());
            }
            Color fontColor = st != null ? parseHexColor(st.fontColorHex()) : null;
            if (fontColor == null && cfMatch != null) {
                fontColor = parseHexColor(cfMatch.fontColorHex());
            }

            String linkTarget = cd != null && cd.hyperlink() != null ? cd.hyperlink().target() : null;
            HyperlinkKind linkKind = cd != null && cd.hyperlink() != null ? cd.hyperlink().kind() : HyperlinkKind.NONE;
            boolean hasLink = linkTarget != null && (linkKind == HyperlinkKind.URL || linkKind == HyperlinkKind.EMAIL);
            boolean rtl = cd != null && cd.rtl();

            cells.add(new PreparedCell(
                    wrapped, bold, underline, rightAlign, hAlign, rtl, hasLink, linkTarget, linkKind,
                    bgColor, fontColor,
                    st != null ? st.borderTop() : null,
                    st != null ? st.borderRight() : null,
                    st != null ? st.borderBottom() : null,
                    st != null ? st.borderLeft() : null));
        }

        float customHeight = row.heightPt() > 0f ? Math.min(120f, row.heightPt() * 0.9f) : 0f;
        float height = Math.max(16f, Math.max(customHeight, maxLines * lineHeight + 2f * CELL_PAD_Y));
        return new PreparedRow(cells, height);
    }

    private static ConditionalFormattingRuleInfo matchSimpleConditionalRule(
            SheetData sheet, int rowIdx, int colIdx, CellData cd) {
        if (cd == null || cd.isValueEmpty() || sheet.conditionalFormattings() == null || sheet.conditionalFormattings().isEmpty()) {
            return null;
        }
        String a1 = SpreadsheetWorkbook.toCellReference(rowIdx, colIdx);
        for (ConditionalFormattingRuleInfo cf : sheet.conditionalFormattings()) {
            if (!"CELL_VALUE_IS".equalsIgnoreCase(cf.ruleType()) || cf.ranges() == null) {
                continue;
            }
            boolean inRange = false;
            for (String rng : cf.ranges()) {
                if (rangeContainsCell(rng, rowIdx, colIdx, a1)) {
                    inRange = true;
                    break;
                }
            }
            if (!inRange) {
                continue;
            }
            if (matchesConditionalRule(cf, cd)) {
                return cf;
            }
        }
        return null;
    }

    private static boolean matchesConditionalRule(ConditionalFormattingRuleInfo cf, CellData cd) {
        if (cf.comparisonOperator() == null || cf.formula1() == null) {
            return false;
        }
        if (cd.kind() != CellKind.INTEGER && cd.kind() != CellKind.DOUBLE) {
            return false;
        }
        if (!(cd.rawValue() instanceof Number num)) {
            return false;
        }
        try {
            double val = num.doubleValue();
            double f1 = Double.parseDouble(cf.formula1().trim());
            return switch (cf.comparisonOperator().toUpperCase(Locale.ROOT)) {
                case "GREATER_THAN" -> val > f1;
                case "GREATER_OR_EQUAL" -> val >= f1;
                case "LESS_THAN" -> val < f1;
                case "LESS_OR_EQUAL" -> val <= f1;
                case "EQUAL" -> Double.compare(val, f1) == 0;
                case "NOT_EQUAL" -> Double.compare(val, f1) != 0;
                case "BETWEEN" -> cf.formula2() != null
                        && val >= f1 && val <= Double.parseDouble(cf.formula2().trim());
                default -> false;
            };
        } catch (NumberFormatException ex) {
            return false;
        }
    }

    private static boolean rangeContainsCell(String rng, int rowIdx, int colIdx, String cellA1) {
        if (rng == null || rng.isBlank()) return false;
        String clean = rng.replace("$", "");
        if (!clean.contains(":")) {
            return clean.equalsIgnoreCase(cellA1);
        }
        String[] parts = clean.split(":");
        if (parts.length != 2) return false;
        try {
            CellReference start = new CellReference(parts[0]);
            CellReference end = new CellReference(parts[1]);
            int r1 = Math.min(start.getRow(), end.getRow());
            int r2 = Math.max(start.getRow(), end.getRow());
            int c1 = Math.min(start.getCol(), end.getCol());
            int c2 = Math.max(start.getCol(), end.getCol());
            return rowIdx >= r1 && rowIdx <= r2 && colIdx >= c1 && colIdx <= c2;
        } catch (Exception ex) {
            return false;
        }
    }

    private static Color parseHexColor(String hex) {
        if (hex == null || hex.isBlank()) {
            return null;
        }
        String clean = hex.startsWith("#") ? hex.substring(1) : hex;
        if (clean.length() != 6) {
            return null;
        }
        try {
            return new Color(Integer.parseInt(clean, 16));
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static List<String> wrapText(String raw, PDFont font, float fontSize, float maxWidth) {
        List<String> lines = new ArrayList<>();
        if (raw == null || raw.isEmpty()) {
            lines.add("");
            return lines;
        }
        String[] paragraphs = raw.split("\\r?\\n", -1);
        for (String para : paragraphs) {
            if (para.isEmpty()) {
                lines.add("");
                continue;
            }
            StringBuilder current = new StringBuilder();
            String[] words = para.split("(?<=\\s)|(?=\\s)");
            for (String token : words) {
                String candidate = current + token;
                if (measureTextWidth(font, fontSize, sanitizeForFont(font, candidate)) <= maxWidth) {
                    current.append(token);
                } else {
                    if (!current.toString().isBlank()) {
                        lines.add(current.toString().stripTrailing());
                        current.setLength(0);
                    }
                    String trimmed = token.stripLeading();
                    if (measureTextWidth(font, fontSize, sanitizeForFont(font, trimmed)) <= maxWidth) {
                        current.append(trimmed);
                    } else {
                        // Break long unspaced tokens (URLs, IDs) cleanly by character
                        StringBuilder chunk = new StringBuilder();
                        for (int i = 0; i < trimmed.length(); i++) {
                            char ch = trimmed.charAt(i);
                            if (measureTextWidth(font, fontSize, sanitizeForFont(font, chunk.toString() + ch)) <= maxWidth) {
                                chunk.append(ch);
                            } else {
                                if (!chunk.isEmpty()) {
                                    lines.add(chunk.toString());
                                    chunk.setLength(0);
                                }
                                chunk.append(ch);
                            }
                        }
                        current.append(chunk);
                    }
                }
            }
            if (!current.isEmpty()) {
                lines.add(current.toString().stripTrailing());
            }
        }
        if (lines.isEmpty()) {
            lines.add("");
        }
        return lines;
    }

    private static float measureTextWidth(PDFont font, float fontSize, String text) {
        try {
            return font.getStringWidth(text) / 1000f * fontSize;
        } catch (Exception ex) {
            return text.length() * fontSize * 0.5f;
        }
    }

    private static String sanitizeForFont(PDFont font, String text) {
        if (text == null || text.isEmpty()) {
            return "";
        }
        String cleaned = text.replace('\t', ' ').replace("\r", "").replace('\n', ' ');
        if (font instanceof PDType0Font) {
            // Filter control chars only so embedded Unicode font handles CJK/Arabic/Devanagari/currency cleanly
            StringBuilder sb = new StringBuilder(cleaned.length());
            for (int i = 0; i < cleaned.length(); i++) {
                char c = cleaned.charAt(i);
                if (c >= 0x20 || Character.isSurrogate(c)) {
                    try {
                        font.encode(String.valueOf(c));
                        sb.append(c);
                    } catch (Exception ignored) {
                        sb.append('?');
                    }
                }
            }
            return sb.toString();
        }
        StringBuilder sb = new StringBuilder(cleaned.length());
        for (int i = 0; i < cleaned.length(); i++) {
            char c = cleaned.charAt(i);
            if (c < 0x20) {
                continue;
            }
            try {
                font.encode(String.valueOf(c));
                sb.append(c);
            } catch (Exception ignored) {
                sb.append('?');
            }
        }
        return sb.toString();
    }

    private static String reorderBidi(String text) {
        if (text == null || text.isEmpty() || !Bidi.requiresBidi(text.toCharArray(), 0, text.length())) {
            return text;
        }
        Bidi bidi = new Bidi(text, Bidi.DIRECTION_DEFAULT_RIGHT_TO_LEFT);
        if (bidi.isLeftToRight()) {
            return text;
        }
        int runCount = bidi.getRunCount();
        byte[] levels = new byte[runCount];
        String[] runs = new String[runCount];
        for (int i = 0; i < runCount; i++) {
            levels[i] = (byte) bidi.getRunLevel(i);
            String slice = text.substring(bidi.getRunStart(i), bidi.getRunLimit(i));
            runs[i] = (levels[i] % 2 == 1) ? new StringBuilder(slice).reverse().toString() : slice;
        }
        Bidi.reorderVisually(levels, 0, runs, 0, runCount);
        return String.join("", runs);
    }

    private static FontBundle loadFonts(PDDocument doc) {
        String[] regularCandidates = {
                "/Library/Fonts/Arial Unicode.ttf",
                "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                "/System/Library/Fonts/Supplemental/Arial.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
        };
        String[] boldCandidates = {
                "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
                "/Library/Fonts/Arial Unicode.ttf",
                "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
        };

        PDFont regular = tryLoadTtf(doc, regularCandidates);
        PDFont bold = tryLoadTtf(doc, boldCandidates);
        if (regular == null) {
            regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        }
        if (bold == null) {
            bold = regular instanceof PDType0Font ? regular : new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        }
        return new FontBundle(regular, bold);
    }

    private static PDFont tryLoadTtf(PDDocument doc, String[] paths) {
        for (String p : paths) {
            try {
                Path fontPath = Path.of(p);
                if (Files.isRegularFile(fontPath)) {
                    return PDType0Font.load(doc, fontPath.toFile());
                }
            } catch (Exception ignored) {
            }
        }
        return null;
    }

    private record FontBundle(PDFont regular, PDFont bold) {}

    private record PreparedCell(
            List<String> lines,
            boolean bold,
            boolean underline,
            boolean rightAlign,
            String hAlign,
            boolean rtl,
            boolean hasLink,
            String linkTarget,
            HyperlinkKind linkKind,
            Color bgColor,
            Color fontColor,
            BorderSide borderTop,
            BorderSide borderRight,
            BorderSide borderBottom,
            BorderSide borderLeft) {}

    private record PreparedRow(List<PreparedCell> cells, float height) {}
}
