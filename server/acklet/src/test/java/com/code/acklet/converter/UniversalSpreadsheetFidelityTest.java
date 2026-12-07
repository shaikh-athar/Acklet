package com.code.acklet.converter;

import com.code.acklet.converter.engine.SpreadsheetConversionEngine;
import com.code.acklet.converter.engine.sheet.SpreadsheetFormulaHelper;
import com.code.acklet.converter.engine.sheet.SpreadsheetReader;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.*;
import com.code.acklet.converter.engine.sheet.WorkbookFidelityValidator;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import org.apache.poi.hssf.usermodel.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.AreaReference;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellRangeAddressList;
import org.apache.poi.ss.util.CellReference;
import org.apache.poi.xssf.usermodel.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import javax.imageio.ImageIO;
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Fully generic, dataset-agnostic test suite covering dynamic layout discovery,
 * 1904 date windowing, whole-column/Unicode/semicolon/table/circular formulas, RTL & visibility flags,
 * large-scale streaming workbooks, property-based randomized schemas, and all 37 matrix combinations.
 */
class UniversalSpreadsheetFidelityTest {

    @TempDir
    Path tempDir;

    private final SpreadsheetConversionEngine engine = new SpreadsheetConversionEngine();
    private final ObjectMapper jsonMapper = new ObjectMapper();
    private final ObjectMapper yamlMapper = new ObjectMapper(new YAMLFactory());

    @Test
    void detectsAndPreservesHeaderlessMatrixWithoutDroppingFirstRow() throws Exception {
        Path xlsx = tempDir.resolve("headerless.xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(xlsx)) {
            Sheet s = wb.createSheet("MatrixData");
            double[][] data = {
                    {101, 45.25, 1},
                    {102, 78.50, 0},
                    {103, 99.75, 1}
            };
            for (int r = 0; r < data.length; r++) {
                Row row = s.createRow(r);
                row.createCell(0).setCellValue((int) data[r][0]);
                row.createCell(1).setCellValue(data[r][1]);
                row.createCell(2).setCellValue(data[r][2] == 1);
            }
            wb.write(os);
        }

        WorkbookData parsed = SpreadsheetReader.read(xlsx, "xlsx", new ConversionOptions());
        SheetData sheet = parsed.sheets().get(0);
        assertEquals("headerless", sheet.discovery().layoutType());
        assertFalse(sheet.hasDetectedHeaderRow());
        assertEquals(List.of("column_1", "column_2", "column_3"), sheet.disambiguatedHeaders());

        Path jsonOut = tempDir.resolve("headerless.json");
        CompatibilityReport jsonReport = engine.convertWithReport(xlsx, jsonOut, "xlsx", "json", new ConversionOptions(), null);
        JsonNode root = jsonMapper.readTree(jsonOut.toFile());
        JsonNode rows = root.get("sheets").get(0).get("rows");
        assertEquals(3, rows.size(), "Row 0 of a headerless sheet must never be dropped");
        assertEquals(101, rows.get(0).get("column_1").asInt());
        assertEquals("headerless", root.get("sheets").get(0).get("layoutType").asText());
        assertTrue(jsonReport.dataIntegrityIssues().isEmpty());

        Path odsOut = tempDir.resolve("headerless.ods");
        CompatibilityReport odsReport = engine.convertWithReport(xlsx, odsOut, "xlsx", "ods", new ConversionOptions(), null);
        assertEquals("full", odsReport.preservationTier());
        assertTrue(odsReport.dataIntegrityIssues().isEmpty());
    }

    @Test
    void discoversMultiTableLayoutAndPreservesBlankSeparatorRows() throws Exception {
        Path xlsx = tempDir.resolve("multi_table.xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(xlsx)) {
            Sheet s = wb.createSheet("Blocks");
            s.createRow(0).createCell(0).setCellValue("Standalone Banner Title");
            // Row 1 blank
            Row h1 = s.createRow(2);
            h1.createCell(0).setCellValue("Key");
            h1.createCell(1).setCellValue("Metric");
            Row d1 = s.createRow(3);
            d1.createCell(0).setCellValue("Alpha");
            d1.createCell(1).setCellValue(120);
            // Row 4 blank
            Row h2 = s.createRow(5);
            h2.createCell(0).setCellValue("Code");
            h2.createCell(1).setCellValue("Ratio");
            h2.createCell(2).setCellValue("Active");
            Row d2 = s.createRow(6);
            d2.createCell(0).setCellValue("Z-01");
            d2.createCell(1).setCellValue(0.85);
            d2.createCell(2).setCellValue(true);
            wb.write(os);
        }

        WorkbookData parsed = SpreadsheetReader.read(xlsx, "xlsx", new ConversionOptions());
        SheetData sheet = parsed.sheets().get(0);
        assertEquals("multi_table", sheet.discovery().layoutType());
        assertEquals("A1:C7", sheet.discovery().usedRange());
        assertEquals(3, sheet.discovery().dataRegions().size());

        Path csvOut = tempDir.resolve("multi_table.csv");
        CompatibilityReport csvReport = engine.convertWithReport(xlsx, csvOut, "xlsx", "csv", new ConversionOptions(), null);
        List<String> lines = Files.readAllLines(csvOut);
        assertEquals(7, lines.size(), "Blank separator rows between regions must be kept in CSV output");
        assertTrue(csvReport.dataIntegrityIssues().isEmpty());
    }

    @Test
    void preserves1904DateWindowingAcrossXlsxOdsAndRoundTrip() throws Exception {
        Path xlsx1904 = tempDir.resolve("dates_1904.xlsx");
        LocalDate d1 = LocalDate.of(2020, 2, 29);
        LocalDate d2 = LocalDate.of(1995, 7, 14);
        LocalDate d3 = LocalDate.of(2026, 11, 3);

        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(xlsx1904)) {
            var ctWb = wb.getCTWorkbook();
            var pr = ctWb.isSetWorkbookPr() ? ctWb.getWorkbookPr() : ctWb.addNewWorkbookPr();
            pr.setDate1904(true);
            Sheet s = wb.createSheet("Chronology");
            CreationHelper ch = wb.getCreationHelper();
            CellStyle ds = wb.createCellStyle();
            ds.setDataFormat(ch.createDataFormat().getFormat("yyyy-mm-dd"));

            s.createRow(0).createCell(0).setCellValue("EventDate");
            LocalDate[] dates = {d1, d2, d3};
            for (int i = 0; i < dates.length; i++) {
                Cell c = s.createRow(i + 1).createCell(0);
                c.setCellValue(dates[i]);
                c.setCellStyle(ds);
            }
            wb.write(os);
        }

        Path odsOut = tempDir.resolve("dates_1904.ods");
        CompatibilityReport toOds = engine.convertWithReport(xlsx1904, odsOut, "xlsx", "ods", new ConversionOptions(), null);
        assertEquals("full", toOds.preservationTier(), "1904 date conversion issues: " + toOds.dataIntegrityIssues());
        assertTrue(toOds.dataIntegrityIssues().isEmpty());

        WorkbookData odsParsed = SpreadsheetReader.read(odsOut, "ods", new ConversionOptions());
        assertTrue(odsParsed.date1904(), "ODS null-date=1904-01-01 must be persisted");
        assertEquals("2020-02-29", odsParsed.sheets().get(0).rows().get(1).cellAt(0).rawValue());
        assertEquals("1995-07-14", odsParsed.sheets().get(0).rows().get(2).cellAt(0).rawValue());
        assertEquals("2026-11-03", odsParsed.sheets().get(0).rows().get(3).cellAt(0).rawValue());

        Path xlsxRoundTrip = tempDir.resolve("dates_1904_rt.xlsx");
        CompatibilityReport backToXlsx = engine.convertWithReport(odsOut, xlsxRoundTrip, "ods", "xlsx", new ConversionOptions(), null);
        assertEquals("full", backToXlsx.preservationTier(), "Round-trip 1904 issues: " + backToXlsx.dataIntegrityIssues());

        WorkbookData rtParsed = SpreadsheetReader.read(xlsxRoundTrip, "xlsx", new ConversionOptions());
        assertTrue(rtParsed.date1904());
        assertEquals("2020-02-29", rtParsed.sheets().get(0).rows().get(1).cellAt(0).rawValue());
        assertEquals("2026-11-03", rtParsed.sheets().get(0).rows().get(3).cellAt(0).rawValue());
    }

    @Test
    void handlesWholeColumnUnicodeSemicolonStructuredTableAndCircularFormulas() throws Exception {
        assertEquals("SUM([.A:.A])", SpreadsheetFormulaHelper.toOpenFormula("=SUM(A:A)"));
        assertEquals("SUM([.2:.5])", SpreadsheetFormulaHelper.toOpenFormula("=SUM(2:5)"));
        assertEquals("IF([.A1]>10;[.B1]*2;0)", SpreadsheetFormulaHelper.toOpenFormula("=IF(A1>10;B1*2;0)"));
        assertEquals("Données_α!$B$2", SpreadsheetFormulaHelper.toExcelFormula("of:=[Données_α.$B$2]"));
        assertTrue(SpreadsheetFormulaHelper.formulasEquivalent("=SUM(A1:A5)", "of:=SUM([.A1:.A5])"));

        // Circular dependency detection & XSSFTable resolution
        Path xlsx = tempDir.resolve("complex_formulas.xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(xlsx)) {
            XSSFSheet alpha = wb.createSheet("Données_α");
            XSSFSheet cycle = wb.createSheet("CycleSheet");

            Row h = alpha.createRow(0);
            h.createCell(0).setCellValue("Item");
            h.createCell(1).setCellValue("Amount");
            for (int r = 1; r <= 3; r++) {
                Row row = alpha.createRow(r);
                row.createCell(0).setCellValue("Row" + r);
                row.createCell(1).setCellValue(r * 10);
            }
            AreaReference area = new AreaReference(new CellReference(0, 0), new CellReference(3, 1), wb.getSpreadsheetVersion());
            XSSFTable tbl = alpha.createTable(area);
            tbl.setName("MetricsTbl");
            tbl.getCTTable().addNewTableStyleInfo().setName("TableStyleMedium2");

            Row sumRow = alpha.createRow(4);
            sumRow.createCell(0).setCellValue("WholeColTotal");
            sumRow.createCell(1).setCellFormula("SUM(MetricsTbl[Amount])");
            sumRow.createCell(2).setCellFormula("SUM(B2:B4)");

            // Intentional cross-sheet cycle: CycleSheet!A1 -> CycleSheet!B1 -> CycleSheet!A1
            Row cr = cycle.createRow(0);
            cr.createCell(0).setCellFormula("B1+1");
            cr.createCell(1).setCellFormula("A1+1");

            wb.write(os);
        }

        Path odsOut = tempDir.resolve("complex_formulas.ods");
        CompatibilityReport report = engine.convertWithReport(xlsx, odsOut, "xlsx", "ods", new ConversionOptions(), null);
        assertTrue(report.formulaDependencyEdges() >= 4, "Should compute real dependency edges across sheets");
        assertFalse(report.circularDependencyChains().isEmpty(), "DFS cycle detector must catch A1 -> B1 -> A1 cycle");

        WorkbookData odsRead = SpreadsheetReader.read(odsOut, "ods", new ConversionOptions());
        String resolvedTblFormula = odsRead.sheets().get(0).rows().get(4).cellAt(1).formula();
        assertNotNull(resolvedTblFormula);
        assertFalse(resolvedTblFormula.contains("MetricsTbl["), "Structured table ref should resolve cleanly to A1 coordinates: " + resolvedTblFormula);
    }

    @Test
    void preservesRtlDirectionVeryHiddenLeadingZerosAndPreExistingErrors() throws Exception {
        Path xlsx = tempDir.resolve("edge_features.xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(xlsx)) {
            Sheet rtl = wb.createSheet("العربية");
            rtl.setRightToLeft(true);
            Row hdr = rtl.createRow(0);
            hdr.createCell(0).setCellValue("DupCol");
            hdr.createCell(1).setCellValue("DupCol");
            hdr.createCell(2).setCellValue("LeadingZero");
            hdr.createCell(3).setCellValue("BigFloat");
            hdr.createCell(4).setCellValue("BrokenRef");

            Row r1 = rtl.createRow(1);
            r1.createCell(0).setCellValue("الرياض");
            r1.createCell(1).setCellValue("دبي");
            r1.createCell(2).setCellValue("00421");
            r1.createCell(3).setCellValue(1.0e-7);
            r1.createCell(4).setCellErrorValue(FormulaError.NA.getCode());

            Sheet hidden = wb.createSheet("HiddenTab");
            hidden.createRow(0).createCell(0).setCellValue("secret");
            wb.setSheetVisibility(1, SheetVisibility.HIDDEN);

            Sheet veryHidden = wb.createSheet("VeryHiddenTab");
            veryHidden.createRow(0).createCell(0).setCellValue("deep_secret");
            wb.setSheetVisibility(2, SheetVisibility.VERY_HIDDEN);

            wb.write(os);
        }

        // XLSX -> XLSX
        Path xlsxOut = tempDir.resolve("edge_out.xlsx");
        CompatibilityReport xRep = engine.convertWithReport(xlsx, xlsxOut, "xlsx", "xlsx", new ConversionOptions(), null);
        assertEquals("full", xRep.preservationTier(), "XLSX round-trip issues: " + xRep.dataIntegrityIssues());
        WorkbookData xRead = SpreadsheetReader.read(xlsxOut, "xlsx", new ConversionOptions());
        assertTrue(xRead.sheets().get(0).rightToLeft());
        assertEquals("00421", xRead.sheets().get(0).rows().get(1).cellAt(2).displayText());
        assertTrue(xRead.sheets().get(1).hidden());
        assertTrue(xRead.sheets().get(2).veryHidden());

        // XLSX -> ODS
        Path odsOut = tempDir.resolve("edge_out.ods");
        CompatibilityReport oRep = engine.convertWithReport(xlsx, odsOut, "xlsx", "ods", new ConversionOptions(), null);
        WorkbookData oRead = SpreadsheetReader.read(odsOut, "ods", new ConversionOptions());
        assertTrue(oRead.sheets().get(0).rightToLeft(), "ODS must preserve style:writing-mode=rl-tb");
        assertEquals("00421", oRead.sheets().get(0).rows().get(1).cellAt(2).displayText());
        assertTrue(oRead.sheets().get(1).hidden());
        assertTrue(oRead.sheets().get(2).hidden());
        assertEquals(1, oRep.preExistingErrors());
        assertEquals(0, oRep.newFormulaErrors());
    }

    @Test
    void preservesXlsImagesGroupedShapesFontsColorsAndFormattingInXlsx() throws Exception {
        Path xls = tempDir.resolve("rich_legacy_report.xls");

        byte[] pngBytes = createSolidPngBytes(120, 60, new Color(26, 86, 219));
        byte[] jpgBytes = createSolidJpegBytes(90, 50, new Color(16, 185, 129));
        byte[] groupedPngBytes = createSolidPngBytes(72, 72, new Color(217, 119, 6));

        try (HSSFWorkbook wb = new HSSFWorkbook(); OutputStream os = Files.newOutputStream(xls)) {
            // Custom BIFF8 palette color to verify custom palette resolution
            HSSFPalette palette = wb.getCustomPalette();
            palette.setColorAtIndex((short) 40, (byte) 0x1E, (byte) 0x3A, (byte) 0x8A); // #1E3A8A deep navy

            HSSFSheet sheet = wb.createSheet("Executive Summary");

            // Rich-text heading banner with Georgia 13.5pt bold + colored run
            HSSFFont bannerFont = wb.createFont();
            bannerFont.setFontName("Georgia");
            bannerFont.setFontHeight((short) 270); // 13.5 pt
            bannerFont.setBold(true);
            bannerFont.setColor(IndexedColors.WHITE.getIndex());

            HSSFFont accentRunFont = wb.createFont();
            accentRunFont.setFontName("Georgia");
            accentRunFont.setFontHeight((short) 270);
            accentRunFont.setBold(true);
            accentRunFont.setItalic(true);
            accentRunFont.setColor(IndexedColors.GOLD.getIndex());

            HSSFCellStyle bannerStyle = wb.createCellStyle();
            bannerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            bannerStyle.setFillForegroundColor((short) 40);
            bannerStyle.setAlignment(HorizontalAlignment.CENTER);
            bannerStyle.setVerticalAlignment(VerticalAlignment.CENTER);
            bannerStyle.setBorderBottom(BorderStyle.MEDIUM);
            bannerStyle.setBottomBorderColor(IndexedColors.DARK_BLUE.getIndex());

            HSSFRow r0 = sheet.createRow(0);
            r0.setHeightInPoints(28f);
            HSSFCell bannerCell = r0.createCell(0);
            HSSFRichTextString richTitle = new HSSFRichTextString("Quarterly Revenue & Operations");
            richTitle.applyFont(0, 17, bannerFont);
            richTitle.applyFont(17, richTitle.length(), accentRunFont);
            bannerCell.setCellValue(richTitle);
            bannerCell.setCellStyle(bannerStyle);
            sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 3));

            // Styled table header row with distinct Arial 11pt bold, underline, strikeout sample, ROSE/ROYAL_BLUE colors
            HSSFFont hdrFont = wb.createFont();
            hdrFont.setFontName("Arial");
            hdrFont.setFontHeightInPoints((short) 11);
            hdrFont.setBold(true);
            hdrFont.setUnderline(Font.U_SINGLE);
            hdrFont.setColor(IndexedColors.DARK_BLUE.getIndex());

            HSSFCellStyle hdrStyle = wb.createCellStyle();
            hdrStyle.setFont(hdrFont);
            hdrStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            hdrStyle.setFillForegroundColor(IndexedColors.LIGHT_GREEN.getIndex());
            hdrStyle.setAlignment(HorizontalAlignment.CENTER);
            hdrStyle.setWrapText(true);
            hdrStyle.setBorderTop(BorderStyle.THIN);
            hdrStyle.setBorderBottom(BorderStyle.DOUBLE);
            hdrStyle.setBorderLeft(BorderStyle.THIN);
            hdrStyle.setBorderRight(BorderStyle.THIN);

            HSSFRow r2 = sheet.createRow(2);
            String[] headers = {"Region", "Units", "Revenue", "Status"};
            for (int c = 0; c < headers.length; c++) {
                HSSFCell cell = r2.createCell(c);
                cell.setCellValue(headers[c]);
                cell.setCellStyle(hdrStyle);
            }

            HSSFCellStyle numStyle = wb.createCellStyle();
            numStyle.setAlignment(HorizontalAlignment.RIGHT);
            numStyle.setDataFormat(wb.createDataFormat().getFormat("$#,##0.00"));
            HSSFFont bodyFont = wb.createFont();
            bodyFont.setFontName("Verdana");
            bodyFont.setFontHeightInPoints((short) 10);
            bodyFont.setColor(IndexedColors.ROSE.getIndex());
            numStyle.setFont(bodyFont);

            Object[][] rows = {
                    {"North", 120, 48250.50, "Approved"},
                    {"South", 85, 31900.25, "Pending"}
            };
            for (int i = 0; i < rows.length; i++) {
                HSSFRow row = sheet.createRow(3 + i);
                row.createCell(0).setCellValue((String) rows[i][0]);
                row.createCell(1).setCellValue(((Number) rows[i][1]).doubleValue());
                HSSFCell revCell = row.createCell(2);
                revCell.setCellValue(((Number) rows[i][2]).doubleValue());
                revCell.setCellStyle(numStyle);
                row.createCell(3).setCellValue((String) rows[i][3]);
            }

            // Formula totals row
            HSSFRow totalRow = sheet.createRow(5);
            totalRow.createCell(0).setCellValue("Total / Avg");
            totalRow.createCell(1).setCellFormula("SUM(B4:B5)");
            totalRow.createCell(2).setCellFormula("AVERAGE(C4:C5)");

            // Column widths + hidden column E
            sheet.setColumnWidth(0, 22 * 256);
            sheet.setColumnWidth(2, 18 * 256);
            sheet.setColumnHidden(4, true);

            // AutoFilter, Freeze pane, Data Validation, Conditional Formatting
            sheet.setAutoFilter(new CellRangeAddress(2, 5, 0, 3));
            sheet.createFreezePane(0, 3);

            DVConstraint dvConstraint = DVConstraint.createExplicitListConstraint(new String[]{"Approved", "Pending", "Blocked"});
            sheet.addValidationData(new HSSFDataValidation(new CellRangeAddressList(3, 5, 3, 3), dvConstraint));

            HSSFSheetConditionalFormatting cf = sheet.getSheetConditionalFormatting();
            HSSFConditionalFormattingRule rule = cf.createConditionalFormattingRule(ComparisonOperator.GT, "40000");
            HSSFPatternFormatting fillFmt = rule.createPatternFormatting();
            fillFmt.setFillBackgroundColor(IndexedColors.GOLD.getIndex());
            fillFmt.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
            cf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(3, 4, 2, 2)}, rule);

            HSSFConditionalFormattingRule formulaRule = cf.createConditionalFormattingRule("C4>40000");
            HSSFFontFormatting fFmt = formulaRule.createFontFormatting();
            fFmt.setFontStyle(false, true);
            cf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(3, 4, 3, 3)}, formulaRule);

            wb.setPrintArea(0, "$A$1:$D$6");

            // Embedded top-level PNG + JPEG + grouped HSSFShapeGroup picture
            int pngIdx = wb.addPicture(pngBytes, Workbook.PICTURE_TYPE_PNG);
            int jpgIdx = wb.addPicture(jpgBytes, Workbook.PICTURE_TYPE_JPEG);
            int grpIdx = wb.addPicture(groupedPngBytes, Workbook.PICTURE_TYPE_PNG);

            HSSFPatriarch patriarch = sheet.createDrawingPatriarch();
            HSSFClientAnchor a1 = new HSSFClientAnchor(0, 0, 0, 0, (short) 5, 1, (short) 7, 5);
            patriarch.createPicture(a1, pngIdx);

            HSSFClientAnchor a2 = new HSSFClientAnchor(0, 0, 0, 0, (short) 5, 6, (short) 7, 10);
            patriarch.createPicture(a2, jpgIdx);

            HSSFClientAnchor grpAnchor = new HSSFClientAnchor(0, 0, 0, 0, (short) 5, 11, (short) 8, 16);
            HSSFShapeGroup group = patriarch.createGroup(grpAnchor);
            HSSFChildAnchor childAnchor = new HSSFChildAnchor(10, 10, 900, 900);
            group.createPicture(childAnchor, grpIdx);

            wb.write(os);
        }

        Path xlsxOut = tempDir.resolve("rich_legacy_report_out.xlsx");
        CompatibilityReport report = engine.convertWithReport(xls, xlsxOut, "xls", "xlsx", new ConversionOptions(), null);
        assertTrue(report.dataIntegrityIssues().isEmpty(), "Unexpected data integrity issues: " + report.dataIntegrityIssues());
        assertEquals(0, report.newFormulaErrors());
        assertEquals(3, report.chartsAndImagesPreserved(), "Must preserve top-level PNG, JPEG, and grouped HSSFShapeGroup image");

        try (XSSFWorkbook outWb = new XSSFWorkbook(Files.newInputStream(xlsxOut))) {
            XSSFSheet outSheet = outWb.getSheet("Executive Summary");
            assertNotNull(outSheet);

            // Verify all 3 pictures landed in workbook media and sheet drawing patriarch
            assertEquals(3, outWb.getAllPictures().size(), "Expected 3 pictures in converted XLSX");
            XSSFDrawing drawing = outSheet.getDrawingPatriarch();
            assertNotNull(drawing);
            long pictureShapeCount = drawing.getShapes().stream().filter(XSSFPicture.class::isInstance).count();
            assertEquals(3, pictureShapeCount, "All 3 anchored pictures must be placed in XLSX drawing");

            // Verify rich-text heading font, fractional size (13.5pt -> 270 twips), and custom BIFF8 #1E3A8A fill
            XSSFCell outBanner = outSheet.getRow(0).getCell(0);
            XSSFCellStyle outBannerStyle = outBanner.getCellStyle();
            assertEquals(HorizontalAlignment.CENTER, outBannerStyle.getAlignment());
            assertEquals(BorderStyle.MEDIUM, outBannerStyle.getBorderBottom());
            XSSFColor bg = outBannerStyle.getFillForegroundXSSFColor();
            assertNotNull(bg);
            byte[] bgRgb = bg.getRGB();
            assertNotNull(bgRgb);
            assertEquals("1E3A8A", String.format("%02X%02X%02X", bgRgb[0] & 0xFF, bgRgb[1] & 0xFF, bgRgb[2] & 0xFF));

            XSSFFont outBannerFont = outBannerStyle.getFont();
            assertEquals("Georgia", outBannerFont.getFontName());
            assertEquals(270, outBannerFont.getFontHeight());
            assertTrue(outBannerFont.getBold());

            // Verify header font (Arial 11pt bold + single underline), borders & wrap
            XSSFCell outHdr = outSheet.getRow(2).getCell(0);
            XSSFCellStyle outHdrStyle = outHdr.getCellStyle();
            XSSFFont outHdrFont = outHdrStyle.getFont();
            assertEquals("Arial", outHdrFont.getFontName());
            assertEquals(11, outHdrFont.getFontHeightInPoints());
            assertTrue(outHdrFont.getBold());
            assertEquals(FontUnderline.SINGLE.getByteValue(), outHdrFont.getUnderline());
            assertTrue(outHdrStyle.getWrapText());
            assertEquals(BorderStyle.DOUBLE, outHdrStyle.getBorderBottom());

            // Verify body Verdana font color preserved (ROSE) & right alignment
            XSSFCell outRev = outSheet.getRow(3).getCell(2);
            assertEquals(HorizontalAlignment.RIGHT, outRev.getCellStyle().getAlignment());
            assertEquals("Verdana", outRev.getCellStyle().getFont().getFontName());
            XSSFColor revFontColor = outRev.getCellStyle().getFont().getXSSFColor();
            assertNotNull(revFontColor);
            assertNotNull(revFontColor.getRGB());

            // Verify AutoFilter, freeze pane, merged banner, hidden col, CF, DV, formulas
            assertTrue(outSheet.getCTWorksheet().isSetAutoFilter(), "AutoFilter from _xlnm._FilterDatabase must be preserved");
            assertNotNull(outSheet.getPaneInformation());
            assertEquals(3, outSheet.getPaneInformation().getHorizontalSplitPosition());
            assertEquals(1, outSheet.getNumMergedRegions());
            assertTrue(outSheet.isColumnHidden(4));
            assertEquals(2, outSheet.getSheetConditionalFormatting().getNumConditionalFormattings(),
                    "Both comparison and FORMULA_IS conditional formatting rules must be preserved");
            assertNotNull(outWb.getPrintArea(0), "Print area from XLS must be preserved in XLSX");
            assertFalse(outSheet.getDataValidations().isEmpty());
            assertEquals("SUM(B4:B5)", outSheet.getRow(5).getCell(1).getCellFormula());
            assertEquals(205.0, outSheet.getRow(5).getCell(1).getNumericCellValue(), 0.01);
        }

        // XLS -> ODS -> XLSX preserves headings, colors, images, CF, DV, freeze pane, and AutoFilter
        Path odsOut = tempDir.resolve("rich_legacy_report_out.ods");
        CompatibilityReport odsReport = engine.convertWithReport(xls, odsOut, "xls", "ods", new ConversionOptions(), null);
        assertTrue(odsReport.dataIntegrityIssues().isEmpty(), "XLS->ODS integrity issues: " + odsReport.dataIntegrityIssues());
        assertEquals(3, odsReport.chartsAndImagesPreserved());

        Path roundtripXlsx = tempDir.resolve("rich_legacy_roundtrip.xlsx");
        CompatibilityReport rtReport = engine.convertWithReport(odsOut, roundtripXlsx, "ods", "xlsx", new ConversionOptions(), null);
        assertTrue(rtReport.dataIntegrityIssues().isEmpty(), "ODS->XLSX integrity issues: " + rtReport.dataIntegrityIssues());
        try (XSSFWorkbook rtWb = new XSSFWorkbook(Files.newInputStream(roundtripXlsx))) {
            XSSFSheet rtSheet = rtWb.getSheet("Executive Summary");
            assertNotNull(rtSheet);
            assertEquals(3, rtWb.getAllPictures().size());
            assertEquals("Georgia", rtSheet.getRow(0).getCell(0).getCellStyle().getFont().getFontName());
            assertTrue(rtSheet.getCTWorksheet().isSetAutoFilter());
            assertTrue(rtSheet.getSheetConditionalFormatting().getNumConditionalFormattings() >= 1);
            assertFalse(rtSheet.getDataValidations().isEmpty());
        }
    }

    private static byte[] createSolidPngBytes(int w, int h, Color c) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setColor(c);
        g.fillRect(0, 0, w, h);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }

    private static byte[] createSolidJpegBytes(int w, int h, Color c) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(c);
        g.fillRect(0, 0, w, h);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", baos);
        return baos.toByteArray();
    }

    @Test
    void streamsLargeWorkbookOver5500RowsAccurately() throws Exception {
        Path largeXlsx = tempDir.resolve("large_dataset.xlsx");
        int rowCount = 5_500;
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(largeXlsx)) {
            Sheet s = wb.createSheet("LargeRecords");
            Row hdr = s.createRow(0);
            hdr.createCell(0).setCellValue("Seq");
            hdr.createCell(1).setCellValue("Measure");
            hdr.createCell(2).setCellValue("Tag");
            for (int i = 1; i <= rowCount; i++) {
                Row r = s.createRow(i);
                r.createCell(0).setCellValue(i);
                r.createCell(1).setCellValue(i * 1.25);
                r.createCell(2).setCellValue("row-" + i);
            }
            wb.write(os);
        }

        Path outXlsx = tempDir.resolve("large_out.xlsx");
        CompatibilityReport report = engine.convertWithReport(largeXlsx, outXlsx, "xlsx", "xlsx", new ConversionOptions(), null);
        assertEquals(rowCount + 1, report.rowsProcessed());
        assertEquals("full", report.preservationTier());
        assertTrue(report.dataIntegrityIssues().isEmpty());

        Path outCsv = tempDir.resolve("large_out.csv");
        CompatibilityReport csvRep = engine.convertWithReport(largeXlsx, outCsv, "xlsx", "csv", new ConversionOptions(), null);
        assertEquals("lossy", csvRep.preservationTier());
        assertTrue(csvRep.dataIntegrityIssues().isEmpty());
    }

    @Test
    void propertyBasedAll37MatrixCombinationsAcrossRandomGeneratedSchemas() throws Exception {
        long[] seeds = {104729L, 202607L, 991337L};
        for (int run = 0; run < seeds.length; run++) {
            Random rng = new Random(seeds[run]);
            boolean useHeaderless = (run == 1);
            Path randXlsx = buildRandomizedWorkbook(tempDir.resolve("prop_" + run + ".xlsx"), rng, useHeaderless);
            Path randXls = buildRandomizedHssfWorkbook(tempDir.resolve("prop_" + run + ".xls"), rng, useHeaderless);
            Path randOds = tempDir.resolve("prop_" + run + ".ods");
            engine.convertWithReport(randXlsx, randOds, "xlsx", "ods", new ConversionOptions(), null);
            Path randCsv = buildRandomizedCsv(tempDir.resolve("prop_" + run + ".csv"), rng, 6);
            Path randTsv = buildRandomizedTsv(tempDir.resolve("prop_" + run + ".tsv"), rng, 6);

            Map<String, Path> inputs = Map.of(
                    "xlsx", randXlsx,
                    "xls", randXls,
                    "ods", randOds,
                    "csv", randCsv,
                    "tsv", randTsv
            );
            Map<String, List<String>> matrix = new LinkedHashMap<>();
            matrix.put("xlsx", List.of("csv", "tsv", "pdf", "ods", "json", "yaml", "xml"));
            matrix.put("xls", List.of("xlsx", "csv", "tsv", "pdf", "ods", "json", "yaml", "xml"));
            matrix.put("csv", List.of("xlsx", "tsv", "ods", "pdf", "json", "yaml", "xml", "vcf"));
            matrix.put("tsv", List.of("csv", "xlsx", "ods", "pdf", "json", "yaml", "xml"));
            matrix.put("ods", List.of("xlsx", "csv", "tsv", "pdf", "json", "yaml", "xml"));

            int comboCount = 0;
            for (Map.Entry<String, List<String>> e : matrix.entrySet()) {
                String srcFmt = e.getKey();
                Path srcPath = inputs.get(srcFmt);
                for (String tgtFmt : e.getValue()) {
                    comboCount++;
                    assertTrue(engine.supports(srcFmt, tgtFmt));
                    Path out = tempDir.resolve("m_" + run + "_" + srcFmt + "_to_" + tgtFmt + "." + tgtFmt);
                    CompatibilityReport rep = engine.convertWithReport(srcPath, out, srcFmt, tgtFmt, new ConversionOptions(), null);
                    assertTrue(Files.exists(out) && Files.size(out) > 0, "Empty output for " + srcFmt + " -> " + tgtFmt);
                    assertNotEquals("validation_failed", rep.preservationTier(),
                            "Validation failed on " + srcFmt + " -> " + tgtFmt + " seed=" + seeds[run]
                                    + " dataIssues=" + rep.dataIntegrityIssues()
                                    + " formulaIssues=" + rep.formulaCompatibilityIssues());

                    // Validate parseability of structured outputs dynamically
                    if ("json".equals(tgtFmt)) {
                        JsonNode n = jsonMapper.readTree(out.toFile());
                        assertTrue(n.isArray() || n.has("sheets"));
                    } else if ("yaml".equals(tgtFmt)) {
                        JsonNode n = yamlMapper.readTree(out.toFile());
                        assertTrue(n.isArray() || n.has("sheets"));
                    } else if ("xml".equals(tgtFmt)) {
                        var doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(out.toFile());
                        assertTrue(doc.getElementsByTagName("sheet").getLength() >= 1);
                    }
                }
            }
            assertEquals(37, comboCount);
        }
    }

    @Test
    void rejectsEmptyAndCorruptWorkbooksCleanly() throws Exception {
        Path empty = tempDir.resolve("zero.xlsx");
        Files.write(empty, new byte[0]);
        assertThrows(ConversionException.class,
                () -> SpreadsheetReader.read(empty, "xlsx", new ConversionOptions()));

        Path corrupt = tempDir.resolve("bad.xlsx");
        Files.writeString(corrupt, "not-a-valid-zip-or-workbook", StandardCharsets.UTF_8);
        assertThrows(ConversionException.class,
                () -> engine.convert(corrupt, tempDir.resolve("bad.ods"), "xlsx", "ods", new ConversionOptions(), null));
    }

    private static Path buildRandomizedWorkbook(Path path, Random rng, boolean headerless) throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream os = Files.newOutputStream(path)) {
            int sheets = 1 + rng.nextInt(2);
            CellStyle hdrStyle = wb.createCellStyle();
            Font boldFont = wb.createFont();
            boldFont.setBold(true);
            hdrStyle.setFont(boldFont);
            hdrStyle.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
            hdrStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            for (int sIdx = 0; sIdx < sheets; sIdx++) {
                Sheet s = wb.createSheet("Tab_" + rng.nextInt(1000) + "_" + sIdx);
                int cols = 3 + rng.nextInt(2);
                int dataRows = 3 + rng.nextInt(4);
                int startRow = 0;
                if (!headerless) {
                    Row hr = s.createRow(0);
                    for (int c = 0; c < cols; c++) {
                        Cell cell = hr.createCell(c);
                        cell.setCellValue("Field_" + (char) ('A' + c));
                        cell.setCellStyle(hdrStyle);
                    }
                    startRow = 1;
                }
                for (int r = 0; r < dataRows; r++) {
                    Row row = s.createRow(startRow + r);
                    row.createCell(0).setCellValue(10 + rng.nextInt(500));
                    row.createCell(1).setCellValue(Math.round((1.5 + rng.nextDouble() * 50) * 100.0) / 100.0);
                    row.createCell(2).setCellValue("item_" + rng.nextInt(9999));
                    if (cols > 3) {
                        row.createCell(3).setCellFormula("A" + (startRow + r + 1) + "+B" + (startRow + r + 1));
                    }
                }
            }
            wb.write(os);
        }
        return path;
    }

    private static Path buildRandomizedHssfWorkbook(Path path, Random rng, boolean headerless) throws Exception {
        try (HSSFWorkbook wb = new HSSFWorkbook(); OutputStream os = Files.newOutputStream(path)) {
            Sheet s = wb.createSheet("Legacy_" + rng.nextInt(100));
            int start = 0;
            if (!headerless) {
                Row h = s.createRow(0);
                h.createCell(0).setCellValue("ColX");
                h.createCell(1).setCellValue("ColY");
                h.createCell(2).setCellValue("SumXY");
                start = 1;
            }
            for (int r = 0; r < 3; r++) {
                Row row = s.createRow(start + r);
                row.createCell(0).setCellValue(5 + rng.nextInt(100));
                row.createCell(1).setCellValue(10 + rng.nextInt(100));
                row.createCell(2).setCellFormula("A" + (start + r + 1) + "+B" + (start + r + 1));
            }
            wb.write(os);
        }
        return path;
    }

    private static Path buildRandomizedCsv(Path path, Random rng, int rows) throws Exception {
        StringBuilder sb = new StringBuilder("FullName,EmailAddress,Score\n");
        for (int i = 0; i < rows; i++) {
            int n = rng.nextInt(900) + 100;
            sb.append("Person ").append(n).append(",user").append(n).append("@example.org,").append(n % 100).append('\n');
        }
        Files.writeString(path, sb.toString(), StandardCharsets.UTF_8);
        return path;
    }

    private static Path buildRandomizedTsv(Path path, Random rng, int rows) throws Exception {
        StringBuilder sb = new StringBuilder("Code\tMetric\tFlag\n");
        for (int i = 0; i < rows; i++) {
            sb.append("K").append(100 + i).append('\t').append(rng.nextInt(1000)).append('\t').append(i % 2 == 0).append('\n');
        }
        Files.writeString(path, sb.toString(), StandardCharsets.UTF_8);
        return path;
    }
}
