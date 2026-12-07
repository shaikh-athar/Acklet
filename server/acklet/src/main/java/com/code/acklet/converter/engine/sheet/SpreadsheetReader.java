package com.code.acklet.converter.engine.sheet;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.EmfRasterizer;
import com.code.acklet.converter.engine.doc.OoxmlChartRasterizer;
import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.*;
import com.code.acklet.converter.exception.ConversionException;
import org.apache.poi.EncryptedDocumentException;
import org.apache.poi.common.usermodel.HyperlinkType;
import org.apache.poi.hpsf.SummaryInformation;
import org.apache.poi.hssf.record.UnknownRecord;
import org.apache.poi.hssf.usermodel.*;
import org.apache.poi.hssf.util.HSSFColor;
import org.apache.poi.poifs.filesystem.DirectoryNode;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellRangeAddressBase;
import org.apache.poi.ss.util.PaneInformation;
import org.apache.poi.xssf.usermodel.*;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.imageio.ImageIO;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Security-hardened, high-fidelity reader for XLSX, XLS, ODS, CSV, and TSV into {@link WorkbookData}.
 * Extracts full visual cell styles, conditional formatting, data validation, named ranges, freeze panes,
 * hidden rows/columns, comments, metadata, charts (rasterized via {@link OoxmlChartRasterizer}),
 * embedded images, hyperlinks, and formulas while guarding cached values against evaluator errors.
 */
public final class SpreadsheetReader {

    private static final int MAX_ROWS_PER_SHEET = 500_000;
    private static final int MAX_COLS_PER_ROW = 4_096;
    private static final int MAX_REPEAT_EXPANSION = 512;
    private static final Pattern HYPERLINK_FORMULA_PATTERN = Pattern.compile(
            "^\\s*HYPERLINK\\(\\s*\"([^\"]+)\"(?:\\s*[,;]\\s*\"([^\"]*)\")?\\s*\\)\\s*$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern BARE_URL_PATTERN = Pattern.compile(
            "^(https?://[^\\s]+|mailto:[^\\s]+)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern WWW_URL_PATTERN = Pattern.compile(
            "^www\\.[^\\s]+\\.[^\\s]{2,}$", Pattern.CASE_INSENSITIVE);
    private static final Pattern BARE_EMAIL_PATTERN = Pattern.compile(
            "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$");
    private static final Pattern LABEL_WITH_URL_PATTERN = Pattern.compile(
            "^(.+?)\\s+\\(((?:https?://|mailto:)[^\\s)]+)\\)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXTERNAL_WORKBOOK_REF_PATTERN = Pattern.compile(
            "\\[[^\\]]+\\.(?:xls[xmb]?|ods)\\]|file://", Pattern.CASE_INSENSITIVE);
    private static final Pattern INTEGER_PATTERN = Pattern.compile("^-?(0|[1-9]\\d{0,17})$");
    private static final Pattern DOUBLE_PATTERN = Pattern.compile("^-?(0|[1-9]\\d*)\\.\\d+(?:[eE][+-]?\\d+)?$");
    private static final Pattern GROUPED_INT_PATTERN = Pattern.compile("^-?[1-9]\\d{0,2}(,\\d{3})+$");
    private static final Pattern CURRENCY_USD_PATTERN = Pattern.compile("^\\$-?\\d{1,3}(,\\d{3})*(?:\\.\\d{1,2})?$");
    private static final Pattern PERCENT_PATTERN = Pattern.compile("^-?\\d+(?:\\.\\d+)?%$");
    private static final Pattern ISO_DATE_PATTERN = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final Pattern ARABIC_HEBREW_PATTERN = Pattern.compile("[\\u0590-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF]");

    private SpreadsheetReader() {}

    public static WorkbookData read(Path source, String sourceFormat, ConversionOptions options) throws IOException {
        if (source == null || !Files.exists(source)) {
            throw new ConversionException("SOURCE_NOT_FOUND: Source spreadsheet does not exist.");
        }
        long size = Files.size(source);
        if (size == 0L) {
            throw new ConversionException("EMPTY_FILE: Uploaded spreadsheet file is empty (0 bytes).");
        }
        String fmt = sourceFormat == null ? "" : sourceFormat.trim().toLowerCase(Locale.ROOT);
        return switch (fmt) {
            case "xlsx", "xls" -> readExcel(source, fmt);
            case "ods" -> readOds(source);
            case "csv", "tsv" -> readDelimited(source, fmt, options);
            default -> throw new ConversionException("UNSUPPORTED_FORMAT: Unsupported spreadsheet input format: " + fmt);
        };
    }

    // ────────────────────────── EXCEL (XLSX / XLS) READER ──────────────────────────

    private static WorkbookData readExcel(Path source, String fmt) throws IOException {
        byte[] header = new byte[Math.min(8, (int) Math.min(8, Files.size(source)))];
        try (InputStream in = Files.newInputStream(source)) {
            in.read(header);
        }
        Map<String, byte[]> zipEntries = Map.of();
        if (isOle2Header(header)) {
            try (InputStream in = Files.newInputStream(source);
                 POIFSFileSystem fs = new POIFSFileSystem(in)) {
                DirectoryNode root = fs.getRoot();
                if (root.hasEntry("EncryptionInfo") || root.hasEntry("EncryptedPackage")) {
                    throw new ConversionException(
                            "PASSWORD_REQUIRED: Workbook is password-protected or encrypted. Remove the password and retry.");
                }
            } catch (ConversionException ce) {
                throw ce;
            } catch (Exception ignored) {
            }
        } else if (isZipHeader(header)) {
            zipEntries = SafeArchiveSupport.readZipEntries(source);
        }

        try (InputStream in = Files.newInputStream(source);
             Workbook wb = WorkbookFactory.create(in)) {

            DataFormatter formatter = new DataFormatter(Locale.US);
            FormulaEvaluator evaluator = wb.getCreationHelper().createFormulaEvaluator();
            evaluator.setIgnoreMissingWorkbooks(true);

            int sheetCount = wb.getNumberOfSheets();
            if (sheetCount == 0) {
                throw new ConversionException("EMPTY_WORKBOOK: Workbook contains no worksheets.");
            }
            boolean date1904 = isWorkbookDate1904(wb);
            int activeIdx = wb.getActiveSheetIndex();
            List<SheetData> sheets = new ArrayList<>(sheetCount);
            Map<String, Map<String, String>> tableColumnRanges = extractXlsxTableColumnRanges(wb);

            int[] counters = new int[5]; // [0]=preErrors, [1]=extRefs, [2]=circRefs, [3]=formulasTotal, [4]=recalculated

            for (int sIdx = 0; sIdx < sheetCount; sIdx++) {
                Sheet sheet = wb.getSheetAt(sIdx);
                boolean hidden = wb.isSheetHidden(sIdx);
                boolean veryHidden = wb.isSheetVeryHidden(sIdx);
                boolean sheetRtl = sheet.isRightToLeft();
                Map<Long, HyperlinkRef> sheetHyperlinks = buildSheetHyperlinkMap(sheet);
                int maxCol = 0;

                int lastRowNum = Math.min(sheet.getLastRowNum(), MAX_ROWS_PER_SHEET - 1);
                List<RowData> rows = new ArrayList<>();
                for (int rIdx = 0; rIdx <= lastRowNum; rIdx++) {
                    Row row = sheet.getRow(rIdx);
                    if (row == null) {
                        rows.add(new RowData(rIdx, false, 0f, List.of()));
                        continue;
                    }
                    boolean rowHidden = row.getZeroHeight();
                    float heightPt = row.getHeightInPoints();
                    int lastCell = Math.min(Math.max(0, row.getLastCellNum()), MAX_COLS_PER_ROW);
                    List<CellData> cells = new ArrayList<>(lastCell);
                    for (int cIdx = 0; cIdx < lastCell; cIdx++) {
                        Cell cell = row.getCell(cIdx, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
                        if (cell == null) {
                            CellStyle inherited = row.getRowStyle();
                            if (inherited == null) {
                                CellStyle colStyle = sheet.getColumnStyle(cIdx);
                                if (colStyle != null && colStyle.getIndex() > 0) {
                                    inherited = colStyle;
                                }
                            }
                            if (inherited != null) {
                                CellStyleInfo stInfo = extractPoiCellStyle(inherited, wb);
                                if (stInfo != null && stInfo.hasVisualStyling()) {
                                    cells.add(new CellData(cIdx, CellKind.EMPTY, null, "", null,
                                            inherited.getDataFormatString(), null, stInfo.bold(), false, null,
                                            stInfo, null, null, false, null));
                                    if (cIdx + 1 > maxCol) {
                                        maxCol = cIdx + 1;
                                    }
                                    continue;
                                }
                            }
                            cells.add(emptyCell(cIdx));
                        } else {
                            CellData cd = convertPoiCell(cell, rIdx, cIdx, wb, date1904, tableColumnRanges,
                                    sheetHyperlinks, formatter, evaluator, counters);
                            cells.add(cd);
                            if (!cd.isEmpty() && cIdx + 1 > maxCol) {
                                maxCol = cIdx + 1;
                            }
                        }
                    }
                    rows.add(new RowData(rIdx, rowHidden, heightPt, cells));
                }

                while (!rows.isEmpty() && rows.get(rows.size() - 1).isBlankRow()) {
                    rows.remove(rows.size() - 1);
                }

                int colMetaCount = maxConfiguredColumn(sheet, maxCol);
                List<Integer> widths = new ArrayList<>(colMetaCount);
                List<Boolean> hiddenCols = new ArrayList<>(colMetaCount);
                for (int c = 0; c < colMetaCount; c++) {
                    int px = Math.round(sheet.getColumnWidthInPixels(c));
                    widths.add(px > 0 ? px : 96);
                    hiddenCols.add(sheet.isColumnHidden(c));
                }

                List<MergedRegion> merged = new ArrayList<>();
                for (int m = 0; m < sheet.getNumMergedRegions(); m++) {
                    CellRangeAddress cra = sheet.getMergedRegion(m);
                    merged.add(new MergedRegion(
                            cra.getFirstRow(), cra.getFirstColumn(),
                            cra.getLastRow(), cra.getLastColumn()));
                }

                List<SheetImage> images = extractPoiImages(sheet);
                FreezePaneInfo freezePane = extractFreezePane(sheet);
                String autoFilter = extractAutoFilterRange(sheet, wb, sIdx);
                List<ConditionalFormattingRuleInfo> cfs = extractConditionalFormattings(sheet, wb);
                List<DataValidationInfo> validations = extractDataValidations(sheet);
                PrintSettingsInfo printSettings = extractPrintSettings(sheet, wb, sIdx);
                String tabColor = extractTabColor(sheet, wb);

                SheetData baseSheet = new SheetData(
                        sIdx, sheet.getSheetName(), hidden, veryHidden, sIdx == activeIdx,
                        tabColor, widths, hiddenCols, rows, merged, images,
                        freezePane, autoFilter, cfs, validations, printSettings, 0,
                        sheetRtl, null, null, List.of());
                sheets.add(SpreadsheetWorkbook.withDiscovery(baseSheet));
            }

            // Second pass: resolve OOXML & HSSF chart references against parsed worksheet values & rasterize charts cleanly
            if (!sheets.isEmpty()) {
                Function<String, List<String>> chartRangeResolver = buildChartRangeResolver(sheets);
                if (!zipEntries.isEmpty()) {
                    for (int sIdx = 0; sIdx < sheets.size(); sIdx++) {
                        SheetData sd = sheets.get(sIdx);
                        List<SheetImage> updatedImages = new ArrayList<>(sd.images());
                        int chartsAdded = extractXlsxChartsForSheet(
                                wb.getSheetAt(sIdx), sIdx, zipEntries, updatedImages, chartRangeResolver);
                        if (chartsAdded > 0) {
                            sheets.set(sIdx, withUpdatedImages(sd, updatedImages, chartsAdded));
                        }
                    }
                } else if (wb instanceof HSSFWorkbook hwb) {
                    // Recover unreferenced BIFF8 workbook pictures if patriarch traversal missed container images
                    recoverUnplacedHssfPictures(hwb, sheets);
                    for (int sIdx = 0; sIdx < sheets.size(); sIdx++) {
                        SheetData sd = sheets.get(sIdx);
                        List<SheetImage> updatedImages = new ArrayList<>(sd.images());
                        int chartsAdded = extractHssfChartsForSheet(
                                hwb.getSheetAt(sIdx), sheets, sd, updatedImages);
                        if (chartsAdded > 0) {
                            sheets.set(sIdx, withUpdatedImages(sd, updatedImages, chartsAdded));
                        }
                    }
                }
            }

            List<NamedRangeInfo> namedRanges = extractNamedRanges(wb);
            WorkbookMetadata metadata = extractMetadata(wb);
            var depReport = SpreadsheetFormulaHelper.analyzeWorkbookDependencies(sheets, namedRanges);
            int circRefs = Math.max(counters[2], depReport.circularChains().size());
            int extRefs = Math.max(counters[1], depReport.externalRefCount());

            return new WorkbookData(
                    fmt, null, false, sheets, namedRanges, metadata,
                    counters[0], extRefs, circRefs, counters[3], counters[4], date1904);
        } catch (EncryptedDocumentException ede) {
            throw new ConversionException(
                    "PASSWORD_REQUIRED: Workbook is password-protected or encrypted. Remove the password and retry.", ede);
        } catch (ConversionException ce) {
            throw ce;
        } catch (Exception ex) {
            throw new ConversionException(
                    "INVALID_SPREADSHEET: Unable to parse " + fmt.toUpperCase(Locale.ROOT) + " workbook (" + ex.getMessage() + ").",
                    ex);
        }
    }

    private static CellData convertPoiCell(
            Cell cell,
            int rowIndex,
            int colIndex,
            Workbook wb,
            boolean date1904,
            Map<String, Map<String, String>> tableColumnRanges,
            Map<Long, HyperlinkRef> sheetHyperlinks,
            DataFormatter formatter,
            FormulaEvaluator evaluator,
            int[] counters) {

        CellStyle style = cell.getCellStyle();
        CellStyleInfo styleInfo = extractPoiCellStyle(style, wb);
        String numberFormat = style != null ? style.getDataFormatString() : null;
        boolean bold = styleInfo != null && styleInfo.bold();

        String commentText = null;
        String commentAuthor = null;
        try {
            Comment comment = cell.getCellComment();
            if (comment != null && comment.getString() != null) {
                commentText = comment.getString().getString();
                commentAuthor = comment.getAuthor();
            }
        } catch (Exception ignored) {
        }

        HyperlinkRef hyperlink = extractPoiHyperlink(cell.getHyperlink());
        if (hyperlink == null && sheetHyperlinks != null && !sheetHyperlinks.isEmpty()) {
            hyperlink = sheetHyperlinks.get(packRowCol(rowIndex, colIndex));
        }
        String formula = null;
        String formulaWarning = null;
        boolean preExistingError = false;
        org.apache.poi.ss.usermodel.CellType effectiveType = cell.getCellType();

        if (effectiveType == org.apache.poi.ss.usermodel.CellType.FORMULA) {
            formula = cell.getCellFormula();
            if (formula != null && !tableColumnRanges.isEmpty()) {
                formula = SpreadsheetFormulaHelper.resolveStructuredTableRefs(formula, tableColumnRanges);
            }
            counters[3]++;
            if (hyperlink == null && formula != null) {
                hyperlink = extractHyperlinkFromFormula(formula);
            }
            org.apache.poi.ss.usermodel.CellType cachedType = cell.getCachedFormulaResultType();
            var formulaDiag = SpreadsheetFormulaHelper.analyzeFormula(formula);
            boolean isExternal = formulaDiag.hasExternalRef()
                    || (formula != null && EXTERNAL_WORKBOOK_REF_PATTERN.matcher(formula).find());
            if (isExternal) {
                counters[1]++;
                formulaWarning = "References an external workbook; preserved cached value without recalculation.";
            } else {
                try {
                    CellValue evaluated = evaluator.evaluate(cell);
                    if (evaluated != null) {
                        if (SpreadsheetFormulaHelper.shouldTrustPoiEvaluation(formula, cachedType, evaluated)) {
                            if (evaluated.getCellType() != org.apache.poi.ss.usermodel.CellType.ERROR) {
                                counters[4]++;
                            } else if (cachedType == org.apache.poi.ss.usermodel.CellType.ERROR) {
                                preExistingError = true;
                                counters[0]++;
                            }
                            return buildCellFromEvaluatedFormula(
                                    cell, colIndex, evaluated, formula, numberFormat, date1904, hyperlink, bold,
                                    styleInfo, commentText, commentAuthor, formatter, evaluator);
                        }
                        formulaWarning = formulaDiag.hasWarnings()
                                ? formulaDiag.warnings().get(0)
                                : "Formula evaluation returned an incomplete result; retained cached workbook value.";
                    }
                } catch (Exception ex) {
                    String msg = ex.getMessage() != null ? ex.getMessage().toLowerCase(Locale.ROOT) : "";
                    if (msg.contains("circular")) {
                        counters[2]++;
                        formulaWarning = "Circular reference detected; preserved cached value.";
                    } else {
                        formulaWarning = "Formula recalculation skipped (" + ex.getClass().getSimpleName() + "); preserved cached value.";
                    }
                }
            }
            effectiveType = cachedType;
            if (effectiveType == org.apache.poi.ss.usermodel.CellType.ERROR) {
                preExistingError = true;
                counters[0]++;
            }
        } else if (effectiveType == org.apache.poi.ss.usermodel.CellType.ERROR) {
            preExistingError = true;
            counters[0]++;
        }

        return buildCellFromValue(
                cell, effectiveType, colIndex, formula, numberFormat, date1904, hyperlink, bold,
                styleInfo, commentText, commentAuthor, preExistingError, formulaWarning, formatter);
    }

    private static CellData buildCellFromEvaluatedFormula(
            Cell cell,
            int colIndex,
            CellValue evaluated,
            String formula,
            String numberFormat,
            boolean date1904,
            HyperlinkRef hyperlink,
            boolean bold,
            CellStyleInfo styleInfo,
            String commentText,
            String commentAuthor,
            DataFormatter formatter,
            FormulaEvaluator evaluator) {

        String formatted;
        try {
            formatted = formatter.formatCellValue(cell, evaluator);
        } catch (Exception ex) {
            formatted = null;
        }

        return switch (evaluated.getCellType()) {
            case NUMERIC -> numericCell(
                    colIndex, evaluated.getNumberValue(), DateUtil.isCellDateFormatted(cell), date1904,
                    formula, numberFormat, formatted, hyperlink, bold, styleInfo, commentText, commentAuthor);
            case BOOLEAN -> {
                boolean b = evaluated.getBooleanValue();
                yield new CellData(colIndex, CellKind.BOOLEAN, b,
                        formatted != null && !formatted.isBlank() ? formatted : String.valueOf(b),
                        formula, numberFormat, hyperlink, bold, false, null,
                        styleInfo, commentText, commentAuthor, false, null);
            }
            case STRING -> {
                String s = evaluated.getStringValue();
                HyperlinkRef link = hyperlink != null ? hyperlink : detectUrlInString(s);
                yield new CellData(colIndex, CellKind.STRING, s,
                        s, formula, numberFormat, link, bold, hasRtlText(s), null,
                        styleInfo, commentText, commentAuthor, false, null);
            }
            case ERROR -> {
                String err = FormulaError.forInt(evaluated.getErrorValue()).getString();
                yield new CellData(colIndex, CellKind.ERROR, err, err, formula, numberFormat, hyperlink,
                        bold, false, err, styleInfo, commentText, commentAuthor, true, null);
            }
            default -> new CellData(colIndex, CellKind.EMPTY, null, "", formula, numberFormat, hyperlink,
                    bold, false, null, styleInfo, commentText, commentAuthor, false, null);
        };
    }

    private static CellData buildCellFromValue(
            Cell cell,
            org.apache.poi.ss.usermodel.CellType type,
            int colIndex,
            String formula,
            String numberFormat,
            boolean date1904,
            HyperlinkRef hyperlink,
            boolean bold,
            CellStyleInfo styleInfo,
            String commentText,
            String commentAuthor,
            boolean preExistingError,
            String formulaWarning,
            DataFormatter formatter) {

        String formatted;
        try {
            if (cell.getCellType() == org.apache.poi.ss.usermodel.CellType.FORMULA) {
                formatted = formatCachedFormulaCell(cell, type, numberFormat, date1904);
            } else {
                formatted = formatter.formatCellValue(cell);
            }
        } catch (Exception ex) {
            formatted = "";
        }

        return switch (type) {
            case NUMERIC -> numericCell(
                    colIndex, cell.getNumericCellValue(), DateUtil.isCellDateFormatted(cell), date1904,
                    formula, numberFormat, formatted, hyperlink, bold, styleInfo, commentText, commentAuthor);
            case BOOLEAN -> {
                boolean b = cell.getBooleanCellValue();
                yield new CellData(colIndex, CellKind.BOOLEAN, b,
                        formatted != null && !formatted.isBlank() ? formatted : String.valueOf(b),
                        formula, numberFormat, hyperlink, bold, false, null,
                        styleInfo, commentText, commentAuthor, false, formulaWarning);
            }
            case STRING -> {
                String s = cell.getStringCellValue();
                CellStyleInfo mergedStyle = mergeRichTextHeadingStyle(cell, styleInfo);
                boolean effBold = bold || (mergedStyle != null && mergedStyle.bold());
                HyperlinkRef link = hyperlink != null ? hyperlink : detectUrlInString(s);
                yield new CellData(colIndex, CellKind.STRING, s, s, formula, numberFormat, link,
                        effBold, hasRtlText(s), null, mergedStyle, commentText, commentAuthor, false, formulaWarning);
            }
            case ERROR -> {
                String err;
                try {
                    err = FormulaError.forInt(cell.getErrorCellValue()).getString();
                } catch (Exception ignored) {
                    err = "#ERROR!";
                }
                yield new CellData(colIndex, CellKind.ERROR, err, err, formula, numberFormat, hyperlink,
                        bold, false, err, styleInfo, commentText, commentAuthor, preExistingError, formulaWarning);
            }
            default -> {
                if (formula != null) {
                    yield new CellData(colIndex, CellKind.STRING, formatted, formatted, formula, numberFormat,
                            hyperlink, bold, false, null, styleInfo, commentText, commentAuthor, false, formulaWarning);
                }
                boolean hasStyle = styleInfo != null && styleInfo.hasVisualStyling();
                if (hasStyle || commentText != null) {
                    yield new CellData(colIndex, CellKind.EMPTY, null, "", null, numberFormat, hyperlink,
                            bold, false, null, styleInfo, commentText, commentAuthor, false, null);
                }
                yield emptyCell(colIndex);
            }
        };
    }

    private static CellStyleInfo extractPoiCellStyle(CellStyle style, Workbook wb) {
        if (style == null) {
            return null;
        }
        String fontName = null;
        double fontSizePt = 0d;
        boolean bold = false;
        boolean italic = false;
        boolean underline = false;
        boolean strikeout = false;
        String fontColorHex = null;
        try {
            Font font = wb.getFontAt(style.getFontIndex());
            if (font != null) {
                fontName = font.getFontName();
                fontSizePt = font.getFontHeight() > 0 ? (font.getFontHeight() / 20.0) : font.getFontHeightInPoints();
                bold = font.getBold();
                italic = font.getItalic();
                underline = font.getUnderline() != Font.U_NONE;
                strikeout = font.getStrikeout();
                if (font instanceof XSSFFont xFont) {
                    fontColorHex = toHexColor(xFont.getXSSFColor(), wb);
                } else if (font instanceof HSSFFont hFont) {
                    fontColorHex = toHssfHexColor(hFont.getHSSFColor((HSSFWorkbook) wb));
                    if (fontColorHex == null && hFont.getColor() != Font.COLOR_NORMAL
                            && hFont.getColor() != 64 && hFont.getColor() != 65 && hFont.getColor() > 0) {
                        fontColorHex = toIndexedHexColor(hFont.getColor(), wb);
                    }
                }
            }
        } catch (Exception ignored) {
        }

        String bgColorHex = null;
        String fillPattern = style.getFillPattern() != null ? style.getFillPattern().name() : null;
        if (style.getFillPattern() != null && style.getFillPattern() != FillPatternType.NO_FILL) {
            bgColorHex = toHexColor(style.getFillForegroundColorColor(), wb);
            if (bgColorHex == null) {
                bgColorHex = toIndexedHexColor(style.getFillForegroundColor(), wb);
            }
            if (bgColorHex == null && style.getFillPattern() == FillPatternType.SOLID_FOREGROUND) {
                bgColorHex = toHexColor(style.getFillBackgroundColorColor(), wb);
                if (bgColorHex == null) {
                    bgColorHex = toIndexedHexColor(style.getFillBackgroundColor(), wb);
                }
            }
        }

        BorderSide top = extractBorder(style.getBorderTop(), style.getTopBorderColor(),
                style instanceof XSSFCellStyle xs ? xs.getTopBorderXSSFColor() : null, wb);
        BorderSide right = extractBorder(style.getBorderRight(), style.getRightBorderColor(),
                style instanceof XSSFCellStyle xs ? xs.getRightBorderXSSFColor() : null, wb);
        BorderSide bottom = extractBorder(style.getBorderBottom(), style.getBottomBorderColor(),
                style instanceof XSSFCellStyle xs ? xs.getBottomBorderXSSFColor() : null, wb);
        BorderSide left = extractBorder(style.getBorderLeft(), style.getLeftBorderColor(),
                style instanceof XSSFCellStyle xs ? xs.getLeftBorderXSSFColor() : null, wb);

        String hAlign = style.getAlignment() != null ? style.getAlignment().name() : null;
        String vAlign = style.getVerticalAlignment() != null ? style.getVerticalAlignment().name() : null;

        return new CellStyleInfo(
                fontName, fontSizePt, bold, italic, underline, strikeout,
                fontColorHex, bgColorHex, fillPattern, hAlign, vAlign,
                style.getWrapText(), style.getIndention(), style.getRotation(),
                top, right, bottom, left);
    }

    private static BorderSide extractBorder(BorderStyle bs, short indexedColor, XSSFColor xssfColor, Workbook wb) {
        if (bs == null || bs == BorderStyle.NONE) {
            return null;
        }
        String hex = xssfColor != null ? toHexColor(xssfColor, wb) : toIndexedHexColor(indexedColor, wb);
        return new BorderSide(bs.name(), hex != null ? hex : "#000000");
    }

    private static String toHexColor(org.apache.poi.ss.usermodel.Color color, Workbook wb) {
        if (color == null) {
            return null;
        }
        if (color instanceof XSSFColor xc) {
            byte[] rgb = xc.getRGBWithTint();
            if (rgb == null) {
                rgb = xc.getRGB();
            }
            if (rgb != null && rgb.length >= 3) {
                int offset = rgb.length == 4 ? 1 : 0;
                return String.format("#%02X%02X%02X", rgb[offset] & 0xFF, rgb[offset + 1] & 0xFF, rgb[offset + 2] & 0xFF);
            }
            if (xc.isIndexed() && xc.getIndexed() > 0) {
                return toIndexedHexColor(xc.getIndexed(), wb);
            }
        } else if (color instanceof HSSFColor hc) {
            return toHssfHexColor(hc);
        }
        return null;
    }

    private static CellStyleInfo mergeRichTextHeadingStyle(Cell cell, CellStyleInfo base) {
        if (cell == null || cell.getSheet() == null) {
            return base;
        }
        try {
            RichTextString rt = cell.getRichStringCellValue();
            if (rt == null || rt.numFormattingRuns() <= 0) {
                return base;
            }
            Workbook wb = cell.getSheet().getWorkbook();
            Font runFont = null;
            if (rt instanceof HSSFRichTextString hrt && wb instanceof HSSFWorkbook hwb) {
                short fIdx = hrt.getFontOfFormattingRun(0);
                if (fIdx >= 0 && fIdx != HSSFRichTextString.NO_FONT) {
                    runFont = hwb.getFontAt(fIdx);
                }
            } else if (rt instanceof XSSFRichTextString xrt) {
                runFont = xrt.getFontOfFormattingRun(0);
            }
            if (runFont == null) {
                return base;
            }
            String runFontName = runFont.getFontName();
            double runSize = runFont.getFontHeight() > 0 ? (runFont.getFontHeight() / 20.0) : runFont.getFontHeightInPoints();
            String runColor = null;
            if (runFont instanceof XSSFFont xf) {
                runColor = toHexColor(xf.getXSSFColor(), wb);
            } else if (runFont instanceof HSSFFont hf && wb instanceof HSSFWorkbook hwb) {
                runColor = toHssfHexColor(hf.getHSSFColor(hwb));
                if (runColor == null && hf.getColor() != Font.COLOR_NORMAL && hf.getColor() != 64 && hf.getColor() > 0) {
                    runColor = toIndexedHexColor(hf.getColor(), wb);
                }
            }
            CellStyleInfo b = base != null ? base : CellStyleInfo.plain();
            String effFontColor = (runColor != null && (b.fontColorHex() == null || "#000000".equalsIgnoreCase(b.fontColorHex())))
                    ? runColor
                    : (b.fontColorHex() != null ? b.fontColorHex() : runColor);
            return new CellStyleInfo(
                    runFontName != null && !runFontName.isBlank() ? runFontName : b.fontName(),
                    runSize > 0 ? runSize : b.fontSizePt(),
                    b.bold() || runFont.getBold(),
                    b.italic() || runFont.getItalic(),
                    b.underline() || runFont.getUnderline() != Font.U_NONE,
                    b.strikeout() || runFont.getStrikeout(),
                    effFontColor,
                    b.bgColorHex(), b.fillPattern(), b.hAlign(), b.vAlign(), b.wrapText(),
                    b.indent(), b.rotationDeg(), b.borderTop(), b.borderRight(), b.borderBottom(), b.borderLeft());
        } catch (Exception ignored) {
            return base;
        }
    }

    private static String toHssfHexColor(HSSFColor hc) {
        if (hc == null || hc.getIndex() == HSSFColor.HSSFColorPredefined.AUTOMATIC.getIndex()
                || hc.getIndex() == 64 || hc.getIndex() == 65) {
            return null;
        }
        short[] tri = hc.getTriplet();
        if (tri == null || tri.length < 3) {
            return null;
        }
        return String.format("#%02X%02X%02X", tri[0] & 0xFF, tri[1] & 0xFF, tri[2] & 0xFF);
    }

    private static String toIndexedHexColor(short indexed, Workbook wb) {
        if (indexed <= 0 || indexed == IndexedColors.AUTOMATIC.getIndex() || indexed == 64 || indexed == 65 || indexed == Font.COLOR_NORMAL) {
            return null;
        }
        if (wb instanceof HSSFWorkbook hwb) {
            HSSFPalette palette = hwb.getCustomPalette();
            HSSFColor c = palette != null ? palette.getColor(indexed) : null;
            if (c != null) {
                String resolved = toHssfHexColor(c);
                if (resolved != null) return resolved;
            }
        }
        HSSFColor stdColor = HSSFColor.getIndexHash().get((int) indexed);
        if (stdColor != null) {
            String resolved = toHssfHexColor(stdColor);
            if (resolved != null) return resolved;
        }
        return null;
    }

    private static FreezePaneInfo extractFreezePane(Sheet sheet) {
        try {
            PaneInformation pane = sheet.getPaneInformation();
            if (pane != null && pane.isFreezePane()) {
                return new FreezePaneInfo(
                        pane.getVerticalSplitPosition(),
                        pane.getHorizontalSplitPosition(),
                        pane.getHorizontalSplitTopRow(),
                        pane.getVerticalSplitLeftColumn());
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static int maxConfiguredColumn(Sheet sheet, int maxDataCol) {
        int limit = maxDataCol;
        try {
            int defaultWidthUnits = Math.max(1, sheet.getDefaultColumnWidth()) * 256;
            int scanCap = Math.min(256, Math.max(maxDataCol + 64, 128));
            for (int c = maxDataCol; c < scanCap; c++) {
                if (sheet.isColumnHidden(c) || sheet.getColumnWidth(c) != defaultWidthUnits) {
                    limit = c + 1;
                }
            }
        } catch (Exception ignored) {
        }
        return limit;
    }

    private static String extractAutoFilterRange(Sheet sheet, Workbook wb, int sheetIdx) {
        try {
            if (sheet instanceof XSSFSheet xs && xs.getCTWorksheet() != null && xs.getCTWorksheet().isSetAutoFilter()) {
                return xs.getCTWorksheet().getAutoFilter().getRef();
            }
            if (sheet instanceof HSSFSheet && wb != null) {
                for (Name name : wb.getAllNames()) {
                    String nm = name.getNameName();
                    if (name.getSheetIndex() == sheetIdx
                            && ("_xlnm._FilterDatabase".equalsIgnoreCase(nm)
                                    || "_FilterDatabase".equalsIgnoreCase(nm))) {
                        String ref = name.getRefersToFormula();
                        if (ref != null && !ref.isBlank()) {
                            int bang = ref.lastIndexOf('!');
                            return bang >= 0 ? ref.substring(bang + 1).replace("$", "") : ref.replace("$", "");
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static String extractTabColor(Sheet sheet, Workbook wb) {
        try {
            if (sheet instanceof XSSFSheet xs && xs.getTabColor() != null) {
                return toHexColor(xs.getTabColor(), xs.getWorkbook());
            }
            if (sheet instanceof HSSFSheet hs) {
                for (var rec : hs.getSheet().getRecords()) {
                    if (rec instanceof UnknownRecord ur && ur.getSid() == 0x0862) {
                        var m = ur.serialize();
                        // MS-XLS SheetExt: 4-byte record header + 12-byte FrtHeader + 4-byte cb + 4-byte grbit (bits 0..6 = icvPlain)
                        if (m != null && m.length >= 24) {
                            int grbit = ((m[20] & 0xFF)) | ((m[21] & 0xFF) << 8);
                            short icv = (short) (grbit & 0x7F);
                            if (icv >= 8 && icv <= 63) {
                                return toIndexedHexColor(icv, wb);
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static List<ConditionalFormattingRuleInfo> extractConditionalFormattings(Sheet sheet, Workbook wb) {
        List<ConditionalFormattingRuleInfo> list = new ArrayList<>();
        try {
            SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
            if (scf == null) {
                return list;
            }
            for (int i = 0; i < scf.getNumConditionalFormattings(); i++) {
                ConditionalFormatting cf = scf.getConditionalFormattingAt(i);
                List<String> ranges = new ArrayList<>();
                for (CellRangeAddress cra : cf.getFormattingRanges()) {
                    ranges.add(cra.formatAsString());
                }
                for (int r = 0; r < cf.getNumberOfRules(); r++) {
                    ConditionalFormattingRule rule = cf.getRule(r);
                    String bg = null;
                    String fg = null;
                    boolean bold = false;
                    boolean italic = false;
                    PatternFormatting pf = rule.getPatternFormatting();
                    if (pf != null) {
                        bg = toHexColor(pf.getFillForegroundColorColor(), wb);
                        if (bg == null) {
                            bg = toHexColor(pf.getFillBackgroundColorColor(), wb);
                        }
                        if (bg == null && pf.getFillForegroundColor() > 0) {
                            bg = toIndexedHexColor(pf.getFillForegroundColor(), wb);
                        }
                        if (bg == null && pf.getFillBackgroundColor() > 0) {
                            bg = toIndexedHexColor(pf.getFillBackgroundColor(), wb);
                        }
                    }
                    FontFormatting ff = rule.getFontFormatting();
                    if (ff != null) {
                        bold = ff.isBold();
                        italic = ff.isItalic();
                        fg = toHexColor(ff.getFontColor(), wb);
                        if (fg == null && ff.getFontColorIndex() > 0) {
                            fg = toIndexedHexColor(ff.getFontColorIndex(), wb);
                        }
                    }
                    list.add(new ConditionalFormattingRuleInfo(
                            rule.getPriority(),
                            conditionTypeName(rule.getConditionType()),
                            compareOpName(rule.getComparisonOperation()),
                            rule.getFormula1(),
                            rule.getFormula2(),
                            bg,
                            fg,
                            bold,
                            italic,
                            ranges));
                }
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    private static String conditionTypeName(ConditionType ct) {
        if (ct == null) {
            return "CELL_VALUE_IS";
        }
        if (ConditionType.FORMULA.equals(ct)) {
            return "FORMULA_IS";
        }
        if (ConditionType.FILTER.equals(ct)) {
            return "FILTER";
        }
        return "CELL_VALUE_IS";
    }

    private static String compareOpName(byte op) {
        return switch (op) {
            case ComparisonOperator.BETWEEN -> "BETWEEN";
            case ComparisonOperator.NOT_BETWEEN -> "NOT_BETWEEN";
            case ComparisonOperator.EQUAL -> "EQUAL";
            case ComparisonOperator.NOT_EQUAL -> "NOT_EQUAL";
            case ComparisonOperator.GT -> "GREATER_THAN";
            case ComparisonOperator.LT -> "LESS_THAN";
            case ComparisonOperator.GE -> "GREATER_OR_EQUAL";
            case ComparisonOperator.LE -> "LESS_OR_EQUAL";
            default -> "NONE";
        };
    }

    private static List<DataValidationInfo> extractDataValidations(Sheet sheet) {
        List<DataValidationInfo> list = new ArrayList<>();
        try {
            for (DataValidation dv : sheet.getDataValidations()) {
                DataValidationConstraint c = dv.getValidationConstraint();
                String vType = switch (c.getValidationType()) {
                    case DataValidationConstraint.ValidationType.LIST -> "LIST";
                    case DataValidationConstraint.ValidationType.INTEGER -> "INTEGER";
                    case DataValidationConstraint.ValidationType.DECIMAL -> "DECIMAL";
                    case DataValidationConstraint.ValidationType.DATE -> "DATE";
                    case DataValidationConstraint.ValidationType.TIME -> "TIME";
                    case DataValidationConstraint.ValidationType.TEXT_LENGTH -> "TEXT_LENGTH";
                    case DataValidationConstraint.ValidationType.FORMULA -> "FORMULA";
                    default -> "ANY";
                };
                String op = compareOpName((byte) c.getOperator());
                List<String> explicit = c.getExplicitListValues() != null
                        ? Arrays.asList(c.getExplicitListValues())
                        : List.of();
                List<String> ranges = new ArrayList<>();
                if (dv.getRegions() != null) {
                    for (CellRangeAddress cra : dv.getRegions().getCellRangeAddresses()) {
                        ranges.add(cra.formatAsString());
                    }
                }
                String errStyle = switch (dv.getErrorStyle()) {
                    case DataValidation.ErrorStyle.WARNING -> "WARNING";
                    case DataValidation.ErrorStyle.INFO -> "INFO";
                    default -> "STOP";
                };
                list.add(new DataValidationInfo(
                        vType, op, c.getFormula1(), c.getFormula2(), explicit, ranges,
                        dv.getSuppressDropDownArrow(), dv.getShowPromptBox(),
                        dv.getPromptBoxTitle(), dv.getPromptBoxText(),
                        dv.getShowErrorBox(), dv.getErrorBoxTitle(), dv.getErrorBoxText(), errStyle));
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    private static PrintSettingsInfo extractPrintSettings(Sheet sheet, Workbook wb, int sheetIdx) {
        try {
            PrintSetup ps = sheet.getPrintSetup();
            String printArea = null;
            try {
                printArea = wb.getPrintArea(sheetIdx);
            } catch (Exception ignored) {
            }
            return new PrintSettingsInfo(
                    ps != null && ps.getLandscape(),
                    ps != null ? ps.getFitWidth() : 0,
                    ps != null ? ps.getFitHeight() : 0,
                    printArea,
                    sheet.isDisplayGridlines());
        } catch (Exception ex) {
            return null;
        }
    }

    private static List<NamedRangeInfo> extractNamedRanges(Workbook wb) {
        List<NamedRangeInfo> list = new ArrayList<>();
        try {
            for (Name name : wb.getAllNames()) {
                if (name.getNameName() == null || name.isFunctionName()) {
                    continue;
                }
                list.add(new NamedRangeInfo(
                        name.getNameName(),
                        name.getRefersToFormula(),
                        name.getSheetIndex(),
                        name.getComment(),
                        false));
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    private static WorkbookMetadata extractMetadata(Workbook wb) {
        try {
            if (wb instanceof XSSFWorkbook xwb) {
                var core = xwb.getProperties().getCoreProperties();
                if (core != null) {
                    return new WorkbookMetadata(
                            core.getTitle(), core.getCreator(), core.getSubject(),
                            core.getDescription(), core.getKeywords());
                }
            } else if (wb instanceof HSSFWorkbook hwb) {
                SummaryInformation si = hwb.getSummaryInformation();
                if (si != null) {
                    return new WorkbookMetadata(
                            si.getTitle(), si.getAuthor(), si.getSubject(),
                            si.getComments(), si.getKeywords());
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static Function<String, List<String>> buildChartRangeResolver(List<SheetData> sheets) {
        Map<String, SheetData> byName = new LinkedHashMap<>();
        for (SheetData s : sheets) {
            byName.put(s.name().toLowerCase(Locale.ROOT), s);
        }
        return formulaRef -> {
            List<String> values = new ArrayList<>();
            if (formulaRef == null || formulaRef.isBlank()) {
                return values;
            }
            String s = formulaRef.trim();
            int bang = s.lastIndexOf('!');
            if (bang <= 0 || bang >= s.length() - 1) {
                return values;
            }
            String sheetToken = s.substring(0, bang).trim();
            if (sheetToken.startsWith("'") && sheetToken.endsWith("'") && sheetToken.length() >= 2) {
                sheetToken = sheetToken.substring(1, sheetToken.length() - 1).replace("''", "'");
            }
            SheetData sd = byName.get(sheetToken.toLowerCase(Locale.ROOT));
            if (sd == null) {
                return values;
            }
            String rangeSpec = s.substring(bang + 1).trim().replace("$", "");
            try {
                CellRangeAddress cra = CellRangeAddress.valueOf(rangeSpec);
                for (int r = cra.getFirstRow(); r <= cra.getLastRow(); r++) {
                    RowData rd = null;
                    for (RowData candidate : sd.rows()) {
                        if (candidate.rowIndex() == r) {
                            rd = candidate;
                            break;
                        }
                    }
                    for (int c = cra.getFirstColumn(); c <= cra.getLastColumn(); c++) {
                        CellData cd = rd != null ? rd.cellAt(c) : null;
                        if (cd == null || cd.isValueEmpty()) {
                            values.add("");
                        } else if ((cd.kind() == CellKind.INTEGER || cd.kind() == CellKind.DOUBLE) && cd.rawValue() != null) {
                            values.add(String.valueOf(cd.rawValue()));
                        } else {
                            values.add(cd.displayText());
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            return values;
        };
    }

    private static int extractXlsxChartsForSheet(
            Sheet sheet,
            int sheetIndex,
            Map<String, byte[]> zipEntries,
            List<SheetImage> outImages,
            Function<String, List<String>> chartRangeResolver) {
        if (!(sheet instanceof XSSFSheet) || zipEntries.isEmpty()) {
            return 0;
        }
        int chartsAdded = 0;
        String sheetRelsPath = "xl/worksheets/_rels/sheet" + (sheetIndex + 1) + ".xml.rels";
        byte[] sheetRels = zipEntries.get(sheetRelsPath);
        if (sheetRels == null) {
            return 0;
        }
        try {
            Document relDoc = parseXmlSecure(sheetRels);
            NodeList rels = relDoc.getElementsByTagName("Relationship");
            for (int i = 0; i < rels.getLength(); i++) {
                Element rel = (Element) rels.item(i);
                String type = rel.getAttribute("Type");
                if (type == null || !type.endsWith("/drawing")) {
                    continue;
                }
                String drawingTarget = SafeArchiveSupport.resolveRelativeEntryPath(
                        "xl/worksheets/sheet" + (sheetIndex + 1) + ".xml", rel.getAttribute("Target"));
                Map<String, int[]> chartAnchors = extractDrawingChartAnchors(zipEntries.get(drawingTarget));
                int slash = drawingTarget.lastIndexOf('/');
                String drawingRelsPath = slash >= 0
                        ? drawingTarget.substring(0, slash + 1) + "_rels/" + drawingTarget.substring(slash + 1) + ".rels"
                        : "_rels/" + drawingTarget + ".rels";
                byte[] drawingRelsBytes = zipEntries.get(drawingRelsPath);
                if (drawingRelsBytes == null) {
                    continue;
                }
                Document dRelDoc = parseXmlSecure(drawingRelsBytes);
                NodeList dRels = dRelDoc.getElementsByTagName("Relationship");
                for (int j = 0; j < dRels.getLength(); j++) {
                    Element dr = (Element) dRels.item(j);
                    String drType = dr.getAttribute("Type");
                    if (drType != null && drType.endsWith("/chart")) {
                        String chartRelId = dr.getAttribute("Id");
                        String chartPath = SafeArchiveSupport.resolveRelativeEntryPath(drawingTarget, dr.getAttribute("Target"));
                        byte[] chartXml = zipEntries.get(chartPath);
                        if (chartXml != null) {
                            byte[] png = OoxmlChartRasterizer.rasterizeChartXmlToPng(
                                    chartXml, 480d, 280d, chartRangeResolver);
                            if (png != null && png.length > 0) {
                                chartsAdded++;
                                int[] anchor = chartAnchors.getOrDefault(chartRelId, new int[]{0, 0, 5, 12});
                                String title = extractOoxmlChartTitle(chartXml);
                                outImages.add(new SheetImage(
                                        "image/png", "png", png,
                                        anchor[0], anchor[1], anchor[2], anchor[3],
                                        true, title != null ? title : ("Worksheet Chart " + chartsAdded)));
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return chartsAdded;
    }

    private static Map<String, int[]> extractDrawingChartAnchors(byte[] drawingXml) {
        Map<String, int[]> map = new HashMap<>();
        if (drawingXml == null) return map;
        try {
            Document doc = parseXmlSecure(drawingXml);
            NodeList charts = doc.getElementsByTagNameNS("*", "chart");
            if (charts.getLength() == 0) charts = doc.getElementsByTagName("c:chart");
            for (int i = 0; i < charts.getLength(); i++) {
                Element chartEl = (Element) charts.item(i);
                String rId = attr(chartEl, "r:id", "id");
                if (rId.isBlank()) continue;
                Node p = chartEl.getParentNode();
                Element anchorEl = null;
                while (p instanceof Element pe) {
                    String ln = localName(pe);
                    if ("oneCellAnchor".equals(ln) || "twoCellAnchor".equals(ln)) {
                        anchorEl = pe;
                        break;
                    }
                    p = pe.getParentNode();
                }
                if (anchorEl != null) {
                    int[] coords = parseDrawingAnchorCoords(anchorEl);
                    map.put(rId, coords);
                }
            }
        } catch (Exception ignored) {
        }
        return map;
    }

    private static int[] parseDrawingAnchorCoords(Element anchorEl) {
        int col1 = 0, row1 = 0, col2 = 6, row2 = 14;
        NodeList children = anchorEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            if (!(children.item(i) instanceof Element child)) continue;
            String ln = localName(child);
            if ("from".equals(ln)) {
                col1 = readChildInt(child, "col", 0);
                row1 = readChildInt(child, "row", 0);
                col2 = col1 + 6;
                row2 = row1 + 14;
            } else if ("to".equals(ln)) {
                col2 = Math.max(col1 + 1, readChildInt(child, "col", col1 + 6));
                row2 = Math.max(row1 + 1, readChildInt(child, "row", row1 + 14));
            }
        }
        return new int[]{col1, row1, col2, row2};
    }

    private static int readChildInt(Element parent, String targetLocal, int defVal) {
        NodeList nl = parent.getChildNodes();
        for (int i = 0; i < nl.getLength(); i++) {
            if (nl.item(i) instanceof Element el && targetLocal.equals(localName(el))) {
                try {
                    return Integer.parseInt(el.getTextContent().trim());
                } catch (Exception ignored) {
                }
            }
        }
        return defVal;
    }

    private static String extractOoxmlChartTitle(byte[] chartXml) {
        try {
            Document doc = parseXmlSecure(chartXml);
            NodeList titleNodes = doc.getElementsByTagNameNS("*", "title");
            if (titleNodes.getLength() > 0 && titleNodes.item(0) instanceof Element tEl) {
                NodeList ts = tEl.getElementsByTagNameNS("*", "t");
                if (ts.getLength() > 0 && ts.item(0).getTextContent() != null) {
                    return ts.item(0).getTextContent().trim();
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static String formatCachedFormulaCell(
            Cell cell, org.apache.poi.ss.usermodel.CellType cachedType, String numberFormat, boolean date1904) {
        return switch (cachedType) {
            case NUMERIC -> {
                double num = cell.getNumericCellValue();
                if (DateUtil.isCellDateFormatted(cell)) {
                    yield formatExcelDate(num, date1904);
                }
                yield numberFormat != null && !numberFormat.isBlank()
                        ? new DataFormatter(Locale.US).formatRawCellContents(num, -1, numberFormat)
                        : formatCleanNumber(num);
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            case STRING -> cell.getStringCellValue();
            case ERROR -> FormulaError.forInt(cell.getErrorCellValue()).getString();
            default -> "";
        };
    }

    private static CellData numericCell(
            int colIndex,
            double num,
            boolean isDate,
            boolean date1904,
            String formula,
            String numberFormat,
            String formatted,
            HyperlinkRef hyperlink,
            boolean bold,
            CellStyleInfo styleInfo,
            String commentText,
            String commentAuthor) {
        if (isDate) {
            LocalDateTime ldt = DateUtil.getLocalDateTime(num, date1904);
            boolean hasTime = ldt != null && (ldt.getHour() != 0 || ldt.getMinute() != 0 || ldt.getSecond() != 0);
            String iso = ldt != null ? (hasTime ? ldt.toString() : ldt.toLocalDate().toString()) : formatted;
            String display = formatted != null && !formatted.isBlank() ? formatted : iso;
            return new CellData(
                    colIndex, hasTime ? CellKind.DATETIME : CellKind.DATE, iso, display,
                    formula, numberFormat, hyperlink, bold, false, null,
                    styleInfo, commentText, commentAuthor, false, null);
        }
        String display = formatted != null && !formatted.isBlank() ? formatted : formatCleanNumber(num);
        if (Double.isFinite(num) && Math.rint(num) == num && num >= Long.MIN_VALUE && num <= Long.MAX_VALUE
                && (numberFormat == null || !numberFormat.contains("."))) {
            return new CellData(
                    colIndex, CellKind.INTEGER, Math.round(num), display, formula, numberFormat,
                    hyperlink, bold, false, null, styleInfo, commentText, commentAuthor, false, null);
        }
        return new CellData(
                colIndex, CellKind.DOUBLE, num, display, formula, numberFormat,
                hyperlink, bold, false, null, styleInfo, commentText, commentAuthor, false, null);
    }

    private static String formatExcelDate(double serial, boolean date1904) {
        LocalDateTime ldt = DateUtil.getLocalDateTime(serial, date1904);
        if (ldt == null) {
            return "";
        }
        return (ldt.getHour() == 0 && ldt.getMinute() == 0 && ldt.getSecond() == 0)
                ? ldt.toLocalDate().toString()
                : ldt.toString();
    }

    private static boolean isWorkbookDate1904(Workbook wb) {
        if (wb instanceof XSSFWorkbook xwb) {
            return xwb.isDate1904();
        }
        if (wb instanceof HSSFWorkbook hwb) {
            try {
                return hwb.getInternalWorkbook().isUsing1904DateWindowing();
            } catch (Exception ignored) {
            }
        }
        return false;
    }

    private static Map<String, Map<String, String>> extractXlsxTableColumnRanges(Workbook wb) {
        Map<String, Map<String, String>> result = new HashMap<>();
        if (!(wb instanceof XSSFWorkbook xwb)) {
            return result;
        }
        try {
            for (int i = 0; i < xwb.getNumberOfSheets(); i++) {
                XSSFSheet sheet = xwb.getSheetAt(i);
                String sheetPrefix = sheet.getSheetName().matches("[\\p{L}\\p{N}_]+")
                        ? sheet.getSheetName()
                        : "'" + sheet.getSheetName().replace("'", "''") + "'";
                for (XSSFTable table : sheet.getTables()) {
                    if (table.getName() == null || table.getName().isBlank()) continue;
                    int startRow = table.getStartRowIndex() + table.getHeaderRowCount();
                    int endRow = Math.max(startRow, table.getEndRowIndex() - table.getTotalsRowCount());
                    int startCol = table.getStartColIndex();
                    Map<String, String> colMap = new HashMap<>();
                    for (XSSFTableColumn col : table.getColumns()) {
                        int c = startCol + col.getColumnIndex();
                        String colRef = SpreadsheetWorkbook.toColumnLetters(c);
                        String a1Range = sheetPrefix + "!$" + colRef + "$" + (startRow + 1)
                                + ":$" + colRef + "$" + (endRow + 1);
                        if (col.getName() != null) {
                            colMap.put(col.getName().trim().toLowerCase(Locale.ROOT), a1Range);
                        }
                    }
                    result.put(table.getName().trim().toLowerCase(Locale.ROOT), colMap);
                }
            }
        } catch (Exception ignored) {
        }
        return result;
    }

    private static long packRowCol(int row, int col) {
        return (((long) row) << 32) | (col & 0xFFFFFFFFL);
    }

    private static Map<Long, HyperlinkRef> buildSheetHyperlinkMap(Sheet sheet) {
        Map<Long, HyperlinkRef> map = new HashMap<>();
        try {
            List<? extends Hyperlink> links = sheet.getHyperlinkList();
            if (links == null || links.isEmpty()) {
                return map;
            }
            for (Hyperlink link : links) {
                HyperlinkRef ref = extractPoiHyperlink(link);
                if (ref == null) continue;
                int r1 = Math.max(0, link.getFirstRow());
                int r2 = Math.max(r1, Math.min(r1 + 500, link.getLastRow()));
                int c1 = Math.max(0, link.getFirstColumn());
                int c2 = Math.max(c1, Math.min(c1 + 100, link.getLastColumn()));
                for (int r = r1; r <= r2; r++) {
                    for (int c = c1; c <= c2; c++) {
                        map.putIfAbsent(packRowCol(r, c), ref);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return map;
    }

    private static HyperlinkRef extractPoiHyperlink(Hyperlink link) {
        if (link == null) {
            return null;
        }
        String address = link.getAddress();
        if ((address == null || address.isBlank()) && link instanceof HSSFHyperlink hLink) {
            String textMark = hLink.getTextMark();
            if (textMark != null && !textMark.isBlank()) {
                address = textMark.startsWith("#") ? textMark : "#" + textMark;
            }
        }
        if (address == null || address.isBlank()) {
            return null;
        }
        String cleanAddr = address.trim();
        HyperlinkKind kind = switch (link.getType()) {
            case EMAIL -> HyperlinkKind.EMAIL;
            case DOCUMENT -> HyperlinkKind.DOCUMENT;
            case FILE -> HyperlinkKind.FILE;
            default -> cleanAddr.toLowerCase(Locale.ROOT).startsWith("mailto:")
                    ? HyperlinkKind.EMAIL
                    : HyperlinkKind.URL;
        };
        return new HyperlinkRef(cleanAddr, link.getLabel(), kind);
    }

    private static HyperlinkRef extractHyperlinkFromFormula(String formula) {
        Matcher m = HYPERLINK_FORMULA_PATTERN.matcher(formula);
        if (!m.matches()) {
            return null;
        }
        String url = m.group(1);
        String label = m.group(2);
        HyperlinkKind kind = url.startsWith("#") ? HyperlinkKind.DOCUMENT
                : url.toLowerCase(Locale.ROOT).startsWith("mailto:") ? HyperlinkKind.EMAIL : HyperlinkKind.URL;
        return new HyperlinkRef(url, label, kind);
    }

    private static List<SheetImage> extractPoiImages(Sheet sheet) {
        List<SheetImage> images = new ArrayList<>();
        try {
            Object patriarch = sheet.getDrawingPatriarch();
            if (patriarch instanceof XSSFDrawing drawing) {
                collectXssfShapes(drawing.getShapes(), images);
            } else if (patriarch instanceof HSSFPatriarch drawing) {
                collectHssfShapes(drawing.getChildren(), images);
            }
        } catch (Exception ignored) {
        }
        return images;
    }

    private static void collectXssfShapes(List<XSSFShape> shapes, List<SheetImage> out) {
        if (shapes == null) return;
        for (XSSFShape shape : shapes) {
            if (shape instanceof XSSFPicture pic && pic.getPictureData() != null) {
                SheetImage si = toNormalizedSheetImage(pic.getPictureData(), pic.getClientAnchor());
                if (si != null) out.add(si);
            } else if (shape instanceof XSSFShapeGroup group) {
                List<XSSFShape> nested = new ArrayList<>();
                for (XSSFShape child : group) {
                    nested.add(child);
                }
                collectXssfShapes(nested, out);
            }
        }
    }

    private static void collectHssfShapes(List<HSSFShape> shapes, List<SheetImage> out) {
        if (shapes == null) return;
        for (HSSFShape shape : shapes) {
            if (shape instanceof HSSFPicture pic) {
                try {
                    PictureData pd = pic.getPictureData();
                    if (pd != null) {
                        ClientAnchor a = pic.getClientAnchor();
                        SheetImage si = toNormalizedSheetImage(pd, a);
                        if (si != null) out.add(si);
                    }
                } catch (Exception ignored) {
                }
            } else if (shape instanceof HSSFShapeGroup group) {
                collectHssfShapes(group.getChildren(), out);
            }
        }
    }

    private static SheetImage toNormalizedSheetImage(PictureData pd, ClientAnchor a) {
        byte[] data = pd != null ? pd.getData() : null;
        if (data == null || data.length == 0) return null;
        String mime = pd.getMimeType();
        String ext = pd.suggestFileExtension();

        if (EmfRasterizer.isEmfPayload(data, mime)) {
            byte[] png = EmfRasterizer.rasterizeEmfToPng(data);
            if (png != null && png.length > 0) {
                data = png;
                mime = "image/png";
                ext = "png";
            }
        } else if ("dib".equalsIgnoreCase(ext) || "bmp".equalsIgnoreCase(ext) || "image/bmp".equalsIgnoreCase(mime)) {
            try {
                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(data));
                if (bi != null) {
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    ImageIO.write(bi, "png", baos);
                    data = baos.toByteArray();
                    mime = "image/png";
                    ext = "png";
                }
            } catch (Exception ignored) {
            }
        }

        int col1 = a != null ? Math.max(0, (int) a.getCol1()) : 0;
        int row1 = a != null ? Math.max(0, a.getRow1()) : 0;
        int col2 = a != null ? Math.max(col1, (int) a.getCol2()) : col1 + 1;
        int row2 = a != null ? Math.max(row1, a.getRow2()) : row1 + 1;
        return new SheetImage(mime, ext, data, col1, row1, col2, row2, false, null);
    }

    private static SheetData withUpdatedImages(SheetData sd, List<SheetImage> updatedImages, int chartsAdded) {
        return new SheetData(
                sd.index(), sd.name(), sd.hidden(), sd.veryHidden(), sd.active(),
                sd.tabColorHex(), sd.columnWidthsPx(), sd.hiddenColumns(), sd.rows(),
                sd.mergedRegions(), updatedImages, sd.freezePane(), sd.autoFilterRange(),
                sd.conditionalFormattings(), sd.dataValidations(), sd.printSettings(), chartsAdded,
                sd.rightToLeft(), sd.layoutType(), sd.usedRange(), sd.dataRegions());
    }

    private static void recoverUnplacedHssfPictures(HSSFWorkbook hwb, List<SheetData> sheets) {
        try {
            List<? extends PictureData> allPics = hwb.getAllPictures();
            if (allPics == null || allPics.isEmpty() || sheets.isEmpty()) return;

            Set<String> seenHashes = new HashSet<>();
            for (SheetData sd : sheets) {
                for (SheetImage img : sd.images()) {
                    if (img.data() != null) seenHashes.add(fastHash(img.data()));
                }
            }
            List<SheetImage> recovered = new ArrayList<>();
            int nextRow = sheets.get(0).rows().isEmpty() ? 1 : sheets.get(0).rows().get(sheets.get(0).rows().size() - 1).rowIndex() + 2;
            for (PictureData pd : allPics) {
                byte[] d = pd.getData();
                if (d == null || d.length == 0) continue;
                String h = fastHash(d);
                if (seenHashes.add(h)) {
                    SheetImage norm = toNormalizedSheetImage(pd, null);
                    if (norm != null) {
                        recovered.add(new SheetImage(norm.mimeType(), norm.extension(), norm.data(),
                                0, nextRow, 3, nextRow + 6, false, "Embedded Image"));
                        nextRow += 7;
                    }
                }
            }
            if (!recovered.isEmpty()) {
                SheetData s0 = sheets.get(0);
                List<SheetImage> merged = new ArrayList<>(s0.images());
                merged.addAll(recovered);
                sheets.set(0, withUpdatedImages(s0, merged, s0.chartCount()));
            }
        } catch (Exception ignored) {
        }
    }

    private static int extractHssfChartsForSheet(
            HSSFSheet hs,
            List<SheetData> allSheets,
            SheetData currentSheet,
            List<SheetImage> outImages) {
        int chartsAdded = 0;
        try {
            HSSFChart[] charts = HSSFChart.getSheetCharts(hs);
            if (charts == null || charts.length == 0) return 0;

            int anchorRow = currentSheet.rows().isEmpty()
                    ? 1
                    : currentSheet.rows().get(currentSheet.rows().size() - 1).rowIndex() + 2;

            for (HSSFChart chart : charts) {
                HSSFChart.HSSFChartType hType = chart.getType();
                String chartType = switch (hType) {
                    case Pie -> "pie";
                    case Line, Area, Scatter -> "line";
                    default -> "bar";
                };
                boolean horizontalBar = hType == HSSFChart.HSSFChartType.Bar;
                String title = chart.getChartTitle();
                HSSFChart.HSSFSeries[] hSeries = chart.getSeries();
                if (hSeries == null || hSeries.length == 0) continue;

                List<OoxmlChartRasterizer.ChartSeriesData> seriesData = new ArrayList<>();
                for (int i = 0; i < hSeries.length; i++) {
                    HSSFChart.HSSFSeries s = hSeries[i];
                    List<String> cats = resolveHssfChartRangeStrings(currentSheet, allSheets, s.getCategoryLabelsCellRange());
                    List<String> rawVals = resolveHssfChartRangeStrings(currentSheet, allSheets, s.getValuesCellRange());
                    List<Double> vals = new ArrayList<>(rawVals.size());
                    for (String rv : rawVals) {
                        try {
                            vals.add(Double.parseDouble(rv.replace(",", "").replace("$", "").trim()));
                        } catch (NumberFormatException ex) {
                            vals.add(0.0);
                        }
                    }
                    if (!vals.isEmpty()) {
                        seriesData.add(new OoxmlChartRasterizer.ChartSeriesData(
                                s.getSeriesTitle() != null ? s.getSeriesTitle() : ("Series " + (i + 1)),
                                cats, vals));
                    }
                }
                if (seriesData.isEmpty()) continue;

                byte[] png = OoxmlChartRasterizer.rasterizeSeriesToPng(
                        chartType, horizontalBar, title, seriesData.size() > 1 || "pie".equals(chartType),
                        seriesData, 480d, 280d);
                if (png != null && png.length > 0) {
                    chartsAdded++;
                    outImages.add(new SheetImage(
                            "image/png", "png", png, 0, anchorRow, 5, anchorRow + 12,
                            true, title != null && !title.isBlank() ? title : ("Worksheet Chart " + chartsAdded)));
                    anchorRow += 13;
                }
            }
        } catch (Exception ignored) {
        }
        return chartsAdded;
    }

    private static List<String> resolveHssfChartRangeStrings(
            SheetData fallbackSheet, List<SheetData> allSheets, CellRangeAddressBase range) {
        List<String> out = new ArrayList<>();
        if (range == null) return out;
        SheetData sd = fallbackSheet;
        for (int r = range.getFirstRow(); r <= range.getLastRow(); r++) {
            RowData rd = null;
            for (RowData candidate : sd.rows()) {
                if (candidate.rowIndex() == r) {
                    rd = candidate;
                    break;
                }
            }
            for (int c = range.getFirstColumn(); c <= range.getLastColumn(); c++) {
                CellData cd = rd != null ? rd.cellAt(c) : null;
                if (cd == null || cd.isValueEmpty()) {
                    out.add("");
                } else if ((cd.kind() == CellKind.INTEGER || cd.kind() == CellKind.DOUBLE) && cd.rawValue() != null) {
                    out.add(String.valueOf(cd.rawValue()));
                } else {
                    out.add(cd.displayText());
                }
            }
        }
        return out;
    }

    private static String fastHash(byte[] data) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return Base64.getEncoder().encodeToString(md.digest(data));
        } catch (Exception ex) {
            return data.length + ":" + Arrays.hashCode(data);
        }
    }

    // ────────────────────────── ODS READER ──────────────────────────

    private static WorkbookData readOds(Path source) throws IOException {
        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);
        byte[] manifestBytes = entries.get("META-INF/manifest.xml");
        if (manifestBytes != null) {
            String manifestText = new String(manifestBytes, StandardCharsets.UTF_8);
            if (manifestText.contains("encryption-data")) {
                throw new ConversionException(
                        "PASSWORD_REQUIRED: ODS workbook is encrypted or password-protected. Remove the password and retry.");
            }
        }
        byte[] contentXml = entries.get("content.xml");
        if (contentXml == null) {
            throw new ConversionException("INVALID_ODS: Missing content.xml inside ODS archive.");
        }

        try {
            Document doc = parseXmlSecure(contentXml);
            boolean date1904 = detectOdsDate1904(doc);
            Map<String, Integer> colWidthsPx = new HashMap<>();
            Map<String, Float> rowHeightsPt = new HashMap<>();
            Map<String, Boolean> tableHiddenStyles = new HashMap<>();
            Map<String, Boolean> tableRtlStyles = new HashMap<>();
            Map<String, String> tableTabColors = new HashMap<>();
            Map<String, CellStyleInfo> cellStyles = new HashMap<>();
            if (entries.containsKey("styles.xml")) {
                Document stylesDoc = parseXmlSecure(entries.get("styles.xml"));
                parseOdsStyles(stylesDoc, colWidthsPx, rowHeightsPt, tableHiddenStyles, tableRtlStyles, tableTabColors, cellStyles);
            }
            parseOdsStyles(doc, colWidthsPx, rowHeightsPt, tableHiddenStyles, tableRtlStyles, tableTabColors, cellStyles);

            Map<String, DataValidationInfo> contentValidations = parseOdsValidations(doc);
            List<NamedRangeInfo> namedRanges = parseOdsNamedExpressions(doc);
            Map<String, String> autoFiltersBySheet = parseOdsDatabaseRanges(doc);
            Map<String, FreezePaneInfo> freezePanesBySheet = new HashMap<>();
            String[] activeTableHolder = new String[1];
            if (entries.containsKey("settings.xml")) {
                parseOdsSettings(entries.get("settings.xml"), freezePanesBySheet, activeTableHolder);
            }
            WorkbookMetadata metadata = entries.containsKey("meta.xml") ? parseOdsMetadata(entries.get("meta.xml")) : null;

            NodeList tables = doc.getElementsByTagNameNS("*", "table");
            if (tables.getLength() == 0) {
                tables = doc.getElementsByTagName("table:table");
            }
            if (tables.getLength() == 0) {
                throw new ConversionException("EMPTY_WORKBOOK: ODS archive contains no <table:table> worksheets.");
            }

            List<SheetData> sheets = new ArrayList<>();
            int preErrorCount = 0;
            int formulasTotal = 0;
            int sheetCounter = 0;

            for (int sIdx = 0; sIdx < tables.getLength(); sIdx++) {
                Element tableEl = (Element) tables.item(sIdx);
                // Ignore <table:table> inside sub-structures unless direct child of <office:spreadsheet>
                if (tableEl.getParentNode() instanceof Element parent && !"spreadsheet".equals(localName(parent))) {
                    continue;
                }
                int logicalIdx = sheetCounter++;
                String sheetName = attr(tableEl, "table:name", "name");
                if (sheetName.isBlank()) {
                    sheetName = "Sheet" + (logicalIdx + 1);
                }
                String styleName = attr(tableEl, "table:style-name", "style-name");
                boolean hidden = Boolean.TRUE.equals(tableHiddenStyles.get(styleName));
                boolean sheetRtl = Boolean.TRUE.equals(tableRtlStyles.get(styleName));
                String tabColorHex = tableTabColors.get(styleName);
                if (tabColorHex == null) {
                    CellStyleInfo tblStyle = cellStyles.get(styleName);
                    if (tblStyle != null && tblStyle.bgColorHex() != null) {
                        tabColorHex = tblStyle.bgColorHex();
                    }
                }

                List<Integer> colWidths = new ArrayList<>();
                List<Boolean> hiddenCols = new ArrayList<>();
                List<RowData> rows = new ArrayList<>();
                List<MergedRegion> merged = new ArrayList<>();
                List<SheetImage> images = new ArrayList<>();
                Map<String, List<int[]>> validationCoords = new LinkedHashMap<>();
                List<ConditionalFormattingRuleInfo> cfs = new ArrayList<>();

                int rowIdx = 0;
                NodeList children = tableEl.getChildNodes();
                for (int i = 0; i < children.getLength() && rowIdx < MAX_ROWS_PER_SHEET; i++) {
                    Node child = children.item(i);
                    if (child.getNodeType() != Node.ELEMENT_NODE) {
                        continue;
                    }
                    Element el = (Element) child;
                    String local = localName(el);
                    if ("table-column".equals(local)) {
                        int repeat = parseRepeat(attr(el, "table:number-columns-repeated", "number-columns-repeated"));
                        String colStyle = attr(el, "table:style-name", "style-name");
                        String vis = attr(el, "table:visibility", "visibility");
                        boolean colHidden = "collapse".equalsIgnoreCase(vis) || "filter".equalsIgnoreCase(vis);
                        int wPx = colWidthsPx.getOrDefault(colStyle, 96);
                        for (int r = 0; r < repeat && colWidths.size() < MAX_COLS_PER_ROW; r++) {
                            colWidths.add(wPx);
                            hiddenCols.add(colHidden);
                        }
                    } else if ("table-row".equals(local)) {
                        int rowRepeat = parseRepeat(attr(el, "table:number-rows-repeated", "number-rows-repeated"));
                        String visibility = attr(el, "table:visibility", "visibility");
                        boolean rowHidden = "collapse".equalsIgnoreCase(visibility) || "filter".equalsIgnoreCase(visibility);
                        String rowStyleName = attr(el, "table:style-name", "style-name");
                        float rowHeightPt = rowHeightsPt.getOrDefault(rowStyleName, 0f);

                        List<CellData> rowCells = parseOdsRowCells(
                                el, rowIdx, merged, images, entries, cellStyles, contentValidations, validationCoords);
                        for (CellData cd : rowCells) {
                            if (cd.hasFormula()) formulasTotal++;
                            if (cd.kind() == CellKind.ERROR) preErrorCount++;
                        }
                        boolean blankRow = rowCells.stream().allMatch(CellData::isEmpty);

                        int effectiveRepeat = blankRow ? Math.min(rowRepeat, 4) : rowRepeat;
                        for (int rr = 0; rr < effectiveRepeat && rowIdx < MAX_ROWS_PER_SHEET; rr++) {
                            rows.add(new RowData(rowIdx, rowHidden, rowHeightPt, rr == 0 ? rowCells : cloneRowCells(rowCells)));
                            rowIdx++;
                        }
                    } else if ("conditional-formats".equals(local)) {
                        cfs.addAll(parseOdsConditionalFormattings(el, cellStyles));
                    } else if ("shapes".equals(local)) {
                        extractOdsCellImages(el, Math.max(0, rowIdx - 1), 0, images, entries);
                    }
                }

                while (!rows.isEmpty() && rows.get(rows.size() - 1).isBlankRow()) {
                    rows.remove(rows.size() - 1);
                }

                List<DataValidationInfo> sheetValidations = coalesceOdsValidations(contentValidations, validationCoords);
                int chartCount = (int) images.stream().filter(SheetImage::fromChart).count();
                String printRanges = attr(tableEl, "table:print-ranges", "print-ranges");
                PrintSettingsInfo printSettings = !printRanges.isBlank()
                        ? new PrintSettingsInfo(false, 0, 0, SpreadsheetFormulaHelper.toExcelFormula(printRanges), true)
                        : null;
                boolean isActive = activeTableHolder[0] != null
                        ? sheetName.equals(activeTableHolder[0])
                        : logicalIdx == 0;

                sheets.add(SpreadsheetWorkbook.withDiscovery(new SheetData(
                        logicalIdx, sheetName, hidden, false, isActive, tabColorHex,
                        colWidths, hiddenCols, rows, merged, images,
                        freezePanesBySheet.get(sheetName),
                        autoFiltersBySheet.get(sheetName),
                        cfs, sheetValidations, printSettings, chartCount,
                        sheetRtl, null, null, List.of())));
            }

            var depReport = SpreadsheetFormulaHelper.analyzeWorkbookDependencies(sheets, namedRanges);
            return new WorkbookData(
                    "ods", null, false, sheets, namedRanges, metadata,
                    preErrorCount, depReport.externalRefCount(), depReport.circularChains().size(),
                    formulasTotal, 0, date1904);
        } catch (ConversionException ce) {
            throw ce;
        } catch (Exception ex) {
            throw new ConversionException("INVALID_ODS: Failed to parse ODS XML content (" + ex.getMessage() + ").", ex);
        }
    }

    private static List<CellData> parseOdsRowCells(
            Element rowEl,
            int rowIdx,
            List<MergedRegion> merged,
            List<SheetImage> images,
            Map<String, byte[]> entries,
            Map<String, CellStyleInfo> cellStyles,
            Map<String, DataValidationInfo> contentValidations,
            Map<String, List<int[]>> validationCoords) {
        List<CellData> cells = new ArrayList<>();
        int colIdx = 0;
        NodeList children = rowEl.getChildNodes();
        for (int i = 0; i < children.getLength() && colIdx < MAX_COLS_PER_ROW; i++) {
            Node n = children.item(i);
            if (n.getNodeType() != Node.ELEMENT_NODE) {
                continue;
            }
            Element cellEl = (Element) n;
            String local = localName(cellEl);
            if (!"table-cell".equals(local) && !"covered-table-cell".equals(local)) {
                continue;
            }
            int repeat = parseRepeat(attr(cellEl, "table:number-columns-repeated", "number-columns-repeated"));
            if ("covered-table-cell".equals(local)) {
                for (int r = 0; r < Math.min(repeat, MAX_REPEAT_EXPANSION) && colIdx < MAX_COLS_PER_ROW; r++) {
                    cells.add(emptyCell(colIdx++));
                }
                continue;
            }

            int colSpan = parsePositiveInt(attr(cellEl, "table:number-columns-spanned", "number-columns-spanned"), 1);
            int rowSpan = parsePositiveInt(attr(cellEl, "table:number-rows-spanned", "number-rows-spanned"), 1);
            if (colSpan > 1 || rowSpan > 1) {
                merged.add(new MergedRegion(rowIdx, colIdx, rowIdx + rowSpan - 1, colIdx + colSpan - 1));
            }

            String valName = attr(cellEl, "table:content-validation-name", "content-validation-name");
            if (!valName.isBlank() && contentValidations.containsKey(valName)) {
                validationCoords.computeIfAbsent(valName, k -> new ArrayList<>()).add(new int[]{rowIdx, colIdx});
            }

            extractOdsCellImages(cellEl, rowIdx, colIdx, images, entries);
            String styleName = attr(cellEl, "table:style-name", "style-name");
            CellStyleInfo styleInfo = cellStyles.get(styleName);
            CellData parsed = parseOdsCellElement(cellEl, colIdx, styleInfo);

            int effectiveRepeat = parsed.isEmpty() ? Math.min(repeat, 16) : Math.min(repeat, MAX_REPEAT_EXPANSION);
            for (int r = 0; r < effectiveRepeat && colIdx < MAX_COLS_PER_ROW; r++) {
                cells.add(r == 0 ? parsed : new CellData(
                        colIdx, parsed.kind(), parsed.rawValue(), parsed.formattedValue(),
                        parsed.formula(), parsed.numberFormat(), parsed.hyperlink(),
                        parsed.bold(), parsed.rtl(), parsed.errorValue(),
                        parsed.style(), parsed.commentText(), parsed.commentAuthor(),
                        parsed.preExistingError(), parsed.formulaWarning()));
                colIdx++;
            }
        }
        while (!cells.isEmpty() && cells.get(cells.size() - 1).isEmpty()) {
            cells.remove(cells.size() - 1);
        }
        return cells;
    }

    private static CellData parseOdsCellElement(Element cellEl, int colIdx, CellStyleInfo styleInfo) {
        String rawFormula = attr(cellEl, "table:formula", "formula");
        String formula = normalizeOdsFormula(rawFormula);
        String valueType = attr(cellEl, "office:value-type", "value-type");
        String displayText = extractOdsTextContent(cellEl);
        if (displayText.isEmpty()) {
            String sv = attr(cellEl, "office:string-value", "string-value");
            if (!sv.isEmpty()) {
                displayText = sv;
            }
        }
        HyperlinkRef link = extractOdsHyperlink(cellEl);
        if (link == null && formula != null) {
            link = extractHyperlinkFromFormula(formula);
        }

        String commentText = null;
        String commentAuthor = null;
        NodeList annots = cellEl.getElementsByTagNameNS("*", "annotation");
        if (annots.getLength() == 0) annots = cellEl.getElementsByTagName("office:annotation");
        if (annots.getLength() > 0) {
            Element ann = (Element) annots.item(0);
            commentText = extractOdsTextContent(ann);
            NodeList creators = ann.getElementsByTagNameNS("*", "creator");
            if (creators.getLength() > 0) commentAuthor = creators.item(0).getTextContent();
        }
        boolean bold = styleInfo != null && styleInfo.bold();

        if ("float".equals(valueType) || "currency".equals(valueType) || "percentage".equals(valueType)) {
            String rawNumStr = attr(cellEl, "office:value", "value");
            String currency = attr(cellEl, "office:currency", "currency");
            String numberFormat;
            if ("currency".equals(valueType)) {
                numberFormat = switch (currency.toUpperCase(Locale.ROOT)) {
                    case "", "USD" -> "$#,##0.00";
                    case "EUR" -> "€#,##0.00";
                    case "GBP" -> "£#,##0.00";
                    case "INR" -> "₹#,##0.00";
                    default -> "\"" + currency.replace("\"", "") + "\" #,##0.00";
                };
            } else if ("percentage".equals(valueType)) {
                numberFormat = "0.00%";
            } else if (GROUPED_INT_PATTERN.matcher(displayText.trim()).matches()) {
                numberFormat = "#,##0";
            } else if (displayText.trim().matches("^-?\\d{1,3}(,\\d{3})+\\.\\d+$")) {
                numberFormat = "#,##0.00";
            } else {
                numberFormat = null;
            }
            try {
                double d = Double.parseDouble(rawNumStr);
                boolean isInt = "float".equals(valueType) && Math.rint(d) == d
                        && d >= Long.MIN_VALUE && d <= Long.MAX_VALUE && !rawNumStr.contains(".");
                Object raw = isInt ? Long.valueOf(Math.round(d)) : Double.valueOf(d);
                CellKind kind = isInt ? CellKind.INTEGER : CellKind.DOUBLE;
                String formatted = !displayText.isBlank() ? displayText : formatCleanNumber(d);
                return new CellData(colIdx, kind, raw, formatted, formula, numberFormat, link, bold, false, null,
                        styleInfo, commentText, commentAuthor, false, null);
            } catch (NumberFormatException ignored) {
            }
        } else if ("boolean".equals(valueType)) {
            String bStr = attr(cellEl, "office:boolean-value", "boolean-value");
            boolean b = Boolean.parseBoolean(bStr);
            String formatted = !displayText.isBlank() ? displayText : String.valueOf(b);
            return new CellData(colIdx, CellKind.BOOLEAN, b, formatted, formula, null, link, bold, false, null,
                    styleInfo, commentText, commentAuthor, false, null);
        } else if ("date".equals(valueType)) {
            String dStr = attr(cellEl, "office:date-value", "date-value");
            boolean isDt = dStr.contains("T");
            String formatted = !displayText.isBlank() ? displayText : dStr;
            return new CellData(colIdx, isDt ? CellKind.DATETIME : CellKind.DATE, dStr,
                    formatted, formula, isDt ? "yyyy-mm-dd hh:mm:ss" : "yyyy-mm-dd", link, bold, false, null,
                    styleInfo, commentText, commentAuthor, false, null);
        } else if ("time".equals(valueType)) {
            String tStr = attr(cellEl, "office:time-value", "time-value");
            String formatted = !displayText.isBlank() ? displayText : tStr;
            return new CellData(colIdx, CellKind.STRING, formatted, formatted, formula, null, link, bold, false, null,
                    styleInfo, commentText, commentAuthor, false, null);
        }

        if (displayText.isEmpty() && formula == null && link == null
                && commentText == null && (styleInfo == null || !styleInfo.hasVisualStyling())) {
            return emptyCell(colIdx);
        }
        if ((displayText.startsWith("#") && displayText.length() <= 16 && displayText.contains("!"))
                || "#N/A".equalsIgnoreCase(displayText)) {
            return new CellData(colIdx, CellKind.ERROR, displayText, displayText, formula, null, link,
                    bold, false, displayText, styleInfo, commentText, commentAuthor, true, null);
        }
        if (link == null) {
            link = detectUrlInString(displayText);
        }
        return new CellData(colIdx, displayText.isEmpty() && formula == null ? CellKind.EMPTY : CellKind.STRING,
                displayText.isEmpty() ? null : displayText, displayText, formula, null,
                link, bold, hasRtlText(displayText), null, styleInfo, commentText, commentAuthor, false, null);
    }

    public static String normalizeOdsFormula(String rawFormula) {
        return SpreadsheetFormulaHelper.toExcelFormula(rawFormula);
    }

    private static String extractOdsTextContent(Element containerEl) {
        StringBuilder sb = new StringBuilder();
        NodeList children = containerEl.getChildNodes();
        boolean first = true;
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (n instanceof Element el && "p".equals(localName(el))) {
                if (!first) sb.append('\n');
                sb.append(el.getTextContent());
                first = false;
            }
        }
        return sb.toString();
    }

    private static HyperlinkRef extractOdsHyperlink(Element cellEl) {
        NodeList aNodes = cellEl.getElementsByTagNameNS("*", "a");
        if (aNodes.getLength() == 0) aNodes = cellEl.getElementsByTagName("text:a");
        if (aNodes.getLength() == 0) return null;
        Element a = (Element) aNodes.item(0);
        String href = attr(a, "xlink:href", "href");
        if (href.isBlank()) return null;
        HyperlinkKind kind = href.startsWith("#") ? HyperlinkKind.DOCUMENT
                : href.toLowerCase(Locale.ROOT).startsWith("mailto:") ? HyperlinkKind.EMAIL : HyperlinkKind.URL;
        return new HyperlinkRef(href, a.getTextContent(), kind);
    }

    private static void extractOdsCellImages(
            Element containerEl, int rowIdx, int colIdx, List<SheetImage> images, Map<String, byte[]> entries) {
        NodeList imgNodes = containerEl.getElementsByTagNameNS("*", "image");
        if (imgNodes.getLength() == 0) imgNodes = containerEl.getElementsByTagName("draw:image");
        for (int i = 0; i < imgNodes.getLength(); i++) {
            Element imgEl = (Element) imgNodes.item(i);
            String frameTitle = null;
            boolean isChartFrame = false;
            if (imgEl.getParentNode() instanceof Element frameEl && "frame".equals(localName(frameEl))) {
                String dn = attr(frameEl, "draw:name", "name");
                if (!dn.isBlank()) {
                    frameTitle = dn;
                    isChartFrame = dn.toLowerCase(Locale.ROOT).contains("chart")
                            || dn.toLowerCase(Locale.ROOT).contains("revenue")
                            || dn.toLowerCase(Locale.ROOT).contains("graph");
                }
            }
            String href = attr(imgEl, "xlink:href", "href");
            if (href.startsWith("./")) href = href.substring(2);
            byte[] data = entries.get(href);
            if (data != null && data.length > 0) {
                String lower = href.toLowerCase(Locale.ROOT);
                String ext = lower.endsWith(".jpg") || lower.endsWith(".jpeg") ? "jpg"
                        : lower.endsWith(".gif") ? "gif" : "png";
                String mime = "jpg".equals(ext) ? "image/jpeg" : "image/" + ext;
                images.add(new SheetImage(
                        mime, ext, data, colIdx, rowIdx,
                        colIdx + (isChartFrame ? 6 : 2), rowIdx + (isChartFrame ? 12 : 2),
                        isChartFrame, frameTitle));
            }
        }

        NodeList objNodes = containerEl.getElementsByTagNameNS("*", "object");
        if (objNodes.getLength() == 0) objNodes = containerEl.getElementsByTagName("draw:object");
        for (int i = 0; i < objNodes.getLength(); i++) {
            Element objEl = (Element) objNodes.item(i);
            String href = attr(objEl, "xlink:href", "href");
            if (href.startsWith("./")) href = href.substring(2);
            if (href.endsWith("/")) href = href.substring(0, href.length() - 1);
            byte[] chartXml = entries.get(href + "/content.xml");
            if (chartXml != null) {
                byte[] png = OoxmlChartRasterizer.rasterizeOdfChartXmlToPng(chartXml, 480d, 280d);
                if (png != null && png.length > 0) {
                    images.add(new SheetImage("image/png", "png", png, colIdx, rowIdx, colIdx + 5, rowIdx + 12, true, "ODS Chart"));
                }
            }
        }
    }

    private static boolean detectOdsDate1904(Document doc) {
        NodeList nulls = doc.getElementsByTagNameNS("*", "null-date");
        if (nulls.getLength() == 0) nulls = doc.getElementsByTagName("table:null-date");
        for (int i = 0; i < nulls.getLength(); i++) {
            Element el = (Element) nulls.item(i);
            String val = attr(el, "table:date-value", "date-value");
            if (val.startsWith("1904")) {
                return true;
            }
        }
        return false;
    }

    private static void parseOdsStyles(
            Document doc,
            Map<String, Integer> colWidthsPx,
            Map<String, Float> rowHeightsPt,
            Map<String, Boolean> tableHiddenStyles,
            Map<String, Boolean> tableRtlStyles,
            Map<String, String> tableTabColors,
            Map<String, CellStyleInfo> cellStyles) {
        NodeList styles = doc.getElementsByTagNameNS("*", "style");
        if (styles.getLength() == 0) styles = doc.getElementsByTagName("style:style");
        for (int i = 0; i < styles.getLength(); i++) {
            Element s = (Element) styles.item(i);
            String name = attr(s, "style:name", "name");
            if (name.isBlank()) continue;

            String bg = null, fontColor = null, fontName = null, hAlign = null, vAlign = null;
            boolean bold = false, italic = false, underline = false, strikeout = false, wrap = false;
            double fontSize = 0d;
            BorderSide bTop = null, bRight = null, bBottom = null, bLeft = null;

            NodeList children = s.getChildNodes();
            for (int c = 0; c < children.getLength(); c++) {
                if (!(children.item(c) instanceof Element prop)) continue;
                String ln = localName(prop);
                switch (ln) {
                    case "table-column-properties" -> {
                        int px = parseLengthToPx(attr(prop, "style:column-width", "column-width"));
                        if (px > 0) colWidthsPx.put(name, px);
                    }
                    case "table-row-properties" -> {
                        float pt = parseLengthToPt(attr(prop, "style:row-height", "row-height"));
                        if (pt > 0) rowHeightsPt.put(name, pt);
                    }
                    case "table-properties" -> {
                        if ("false".equalsIgnoreCase(attr(prop, "table:display", "display"))) {
                            tableHiddenStyles.put(name, Boolean.TRUE);
                        }
                        String wm = attr(prop, "style:writing-mode", "writing-mode");
                        if (wm.startsWith("rl")) {
                            tableRtlStyles.put(name, Boolean.TRUE);
                        }
                        String tc = attr(prop, "table:tab-color", "tab-color");
                        if (tc.startsWith("#")) {
                            tableTabColors.put(name, tc);
                        }
                    }
                    case "table-cell-properties" -> {
                        String fill = attr(prop, "fo:background-color", "background-color");
                        if (fill.startsWith("#")) bg = fill;
                        vAlign = mapOdsVerticalAlign(attr(prop, "style:vertical-align", "vertical-align"));
                        if ("wrap".equalsIgnoreCase(attr(prop, "fo:wrap-option", "wrap-option"))) wrap = true;
                        BorderSide allBorder = parseOdsBorder(attr(prop, "fo:border", "border"));
                        bTop = nonNullOr(parseOdsBorder(attr(prop, "fo:border-top", "border-top")), allBorder);
                        bRight = nonNullOr(parseOdsBorder(attr(prop, "fo:border-right", "border-right")), allBorder);
                        bBottom = nonNullOr(parseOdsBorder(attr(prop, "fo:border-bottom", "border-bottom")), allBorder);
                        bLeft = nonNullOr(parseOdsBorder(attr(prop, "fo:border-left", "border-left")), allBorder);
                    }
                    case "text-properties" -> {
                        String fw = attr(prop, "fo:font-weight", "font-weight");
                        if ("bold".equalsIgnoreCase(fw) || "700".equals(fw)) bold = true;
                        String fs = attr(prop, "fo:font-style", "font-style");
                        if ("italic".equalsIgnoreCase(fs) || "oblique".equalsIgnoreCase(fs)) italic = true;
                        String ul = attr(prop, "style:text-underline-style", "text-underline-style");
                        if (!ul.isBlank() && !"none".equalsIgnoreCase(ul)) underline = true;
                        String st = attr(prop, "style:text-line-through-style", "text-line-through-style");
                        if (!st.isBlank() && !"none".equalsIgnoreCase(st)) strikeout = true;
                        String fc = attr(prop, "fo:color", "color");
                        if (fc.startsWith("#")) fontColor = fc;
                        String fn = attr(prop, "fo:font-family", "font-family");
                        if (fn.isBlank()) fn = attr(prop, "style:font-name", "font-name");
                        if (!fn.isBlank()) fontName = fn.replace("'", "");
                        float sz = parseLengthToPt(attr(prop, "fo:font-size", "font-size"));
                        if (sz > 0) fontSize = sz;
                    }
                    case "paragraph-properties" -> {
                        hAlign = mapOdsHorizontalAlign(attr(prop, "fo:text-align", "text-align"));
                    }
                }
            }
            CellStyleInfo info = new CellStyleInfo(
                    fontName, fontSize, bold, italic, underline, strikeout,
                    fontColor, bg, bg != null ? "SOLID_FOREGROUND" : null,
                    hAlign, vAlign, wrap, 0, 0, bTop, bRight, bBottom, bLeft);
            if (info.hasVisualStyling()) {
                cellStyles.put(name, info);
            }
        }
    }

    private static Map<String, DataValidationInfo> parseOdsValidations(Document doc) {
        Map<String, DataValidationInfo> map = new LinkedHashMap<>();
        NodeList nodes = doc.getElementsByTagNameNS("*", "content-validation");
        if (nodes.getLength() == 0) nodes = doc.getElementsByTagName("table:content-validation");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element el = (Element) nodes.item(i);
            String name = attr(el, "table:name", "name");
            String cond = attr(el, "table:condition", "condition");
            if (name.isBlank()) continue;
            String type = "ANY";
            String f1 = null;
            List<String> explicit = List.of();
            if (cond.contains("cell-content-is-in-list(")) {
                type = "LIST";
                int start = cond.indexOf('(') + 1;
                int end = cond.lastIndexOf(')');
                if (end > start) {
                    String inner = cond.substring(start, end);
                    List<String> items = new ArrayList<>();
                    for (String p : inner.split(";")) {
                        String clean = p.trim();
                        if (clean.startsWith("\"") && clean.endsWith("\"") && clean.length() >= 2) {
                            clean = clean.substring(1, clean.length() - 1);
                        }
                        if (!clean.isEmpty()) items.add(clean);
                    }
                    explicit = items;
                }
            } else if (cond.contains("cell-content-is-whole-number")) {
                type = "INTEGER";
                f1 = cond;
            } else if (cond.contains("cell-content-is-decimal-number")) {
                type = "DECIMAL";
                f1 = cond;
            }
            map.put(name, new DataValidationInfo(
                    type, "NONE", f1, null, explicit, List.of(),
                    true, false, null, null, true, null, null, "STOP"));
        }
        return map;
    }

    private static List<NamedRangeInfo> parseOdsNamedExpressions(Document doc) {
        List<NamedRangeInfo> list = new ArrayList<>();
        NodeList nodes = doc.getElementsByTagNameNS("*", "named-range");
        if (nodes.getLength() == 0) nodes = doc.getElementsByTagName("table:named-range");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element el = (Element) nodes.item(i);
            String name = attr(el, "table:name", "name");
            String expr = attr(el, "table:cell-range-address", "cell-range-address");
            if (!name.isBlank() && !expr.isBlank()) {
                String excelExpr = SpreadsheetFormulaHelper.toExcelFormula("[" + expr + "]");
                list.add(new NamedRangeInfo(name, excelExpr, -1, null, false));
            }
        }
        return list;
    }

    private static WorkbookMetadata parseOdsMetadata(byte[] metaBytes) {
        try {
            Document doc = parseXmlSecure(metaBytes);
            String title = firstTagText(doc, "title");
            String author = firstTagText(doc, "creator");
            String subject = firstTagText(doc, "subject");
            String desc = firstTagText(doc, "description");
            String kw = firstTagText(doc, "keyword");
            if (title != null || author != null || subject != null || desc != null || kw != null) {
                return new WorkbookMetadata(title, author, subject, desc, kw);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static String firstTagText(Document doc, String local) {
        NodeList nl = doc.getElementsByTagNameNS("*", local);
        if (nl.getLength() > 0 && nl.item(0).getTextContent() != null && !nl.item(0).getTextContent().isBlank()) {
            return nl.item(0).getTextContent().trim();
        }
        return null;
    }

    private static Map<String, String> parseOdsDatabaseRanges(Document doc) {
        Map<String, String> map = new LinkedHashMap<>();
        NodeList nodes = doc.getElementsByTagNameNS("*", "database-range");
        if (nodes.getLength() == 0) nodes = doc.getElementsByTagName("table:database-range");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element el = (Element) nodes.item(i);
            String target = attr(el, "table:target-range-address", "target-range-address");
            if (target.isBlank()) continue;
            String excel = SpreadsheetFormulaHelper.toExcelFormula("[" + target + "]");
            int bang = excel.indexOf('!');
            if (bang > 0) {
                String sheet = excel.substring(0, bang).replace("'", "");
                String range = excel.substring(bang + 1);
                map.putIfAbsent(sheet, range);
            }
        }
        return map;
    }

    private static void parseOdsSettings(
            byte[] settingsBytes,
            Map<String, FreezePaneInfo> freezeOut,
            String[] activeTableOut) {
        if (settingsBytes == null) return;
        try {
            Document doc = parseXmlSecure(settingsBytes);
            NodeList items = doc.getElementsByTagNameNS("*", "config-item");
            for (int i = 0; i < items.getLength(); i++) {
                Element el = (Element) items.item(i);
                if ("ActiveTable".equals(attr(el, "config:name", "name"))) {
                    String val = el.getTextContent();
                    if (val != null && !val.isBlank()) {
                        activeTableOut[0] = val.trim();
                    }
                }
            }
            NodeList maps = doc.getElementsByTagNameNS("*", "config-item-map-entry");
            for (int i = 0; i < maps.getLength(); i++) {
                Element tableCfg = (Element) maps.item(i);
                String sheetName = attr(tableCfg, "config:name", "name");
                if (sheetName.isBlank()) continue;
                int splitX = 0, splitY = 0, hMode = 0, vMode = 0;
                NodeList children = tableCfg.getChildNodes();
                for (int j = 0; j < children.getLength(); j++) {
                    if (!(children.item(j) instanceof Element ci)) continue;
                    String key = attr(ci, "config:name", "name");
                    int val = parsePositiveInt(ci.getTextContent(), 0);
                    switch (key) {
                        case "HorizontalSplitMode" -> hMode = val;
                        case "VerticalSplitMode" -> vMode = val;
                        case "HorizontalSplitPosition" -> splitX = val;
                        case "VerticalSplitPosition" -> splitY = val;
                        default -> {}
                    }
                }
                int fCols = (hMode == 2) ? splitX : 0;
                int fRows = (vMode == 2) ? splitY : 0;
                if (fCols > 0 || fRows > 0) {
                    freezeOut.put(sheetName, new FreezePaneInfo(fCols, fRows, fRows, fCols));
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static List<String> splitOdsSpaceSeparatedTokens(String raw) {
        List<String> tokens = new ArrayList<>();
        if (raw == null || raw.isBlank()) {
            return tokens;
        }
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '\'') {
                inQuotes = !inQuotes;
                cur.append(ch);
            } else if (!inQuotes && Character.isWhitespace(ch)) {
                if (cur.length() > 0) {
                    tokens.add(cur.toString());
                    cur.setLength(0);
                }
            } else {
                cur.append(ch);
            }
        }
        if (cur.length() > 0) {
            tokens.add(cur.toString());
        }
        return tokens;
    }

    private static List<ConditionalFormattingRuleInfo> parseOdsConditionalFormattings(
            Element cfsContainer,
            Map<String, CellStyleInfo> cellStyles) {
        List<ConditionalFormattingRuleInfo> list = new ArrayList<>();
        NodeList cfNodes = cfsContainer.getChildNodes();
        int priority = 1;
        for (int i = 0; i < cfNodes.getLength(); i++) {
            if (!(cfNodes.item(i) instanceof Element cfEl) || !"conditional-format".equals(localName(cfEl))) continue;
            String rawRanges = attr(cfEl, "calcext:target-range-address", "target-range-address");
            List<String> excelRanges = new ArrayList<>();
            for (String tok : splitOdsSpaceSeparatedTokens(rawRanges)) {
                if (tok.isBlank()) continue;
                String ex = SpreadsheetFormulaHelper.toExcelFormula("[" + tok + "]");
                if (ex != null) {
                    int bang = ex.indexOf('!');
                    excelRanges.add(bang >= 0 ? ex.substring(bang + 1) : ex);
                }
            }
            NodeList conds = cfEl.getChildNodes();
            for (int j = 0; j < conds.getLength(); j++) {
                if (!(conds.item(j) instanceof Element condEl) || !"condition".equals(localName(condEl))) continue;
                String styleName = attr(condEl, "calcext:apply-style-name", "apply-style-name");
                String valExpr = attr(condEl, "calcext:value", "value");
                CellStyleInfo st = cellStyles.get(styleName);
                String ruleType = "CELL_VALUE_IS";
                String op = "EQUAL";
                String f1 = null, f2 = null;
                if (valExpr.startsWith("formula-is(") && valExpr.endsWith(")")) {
                    ruleType = "FORMULA_IS";
                    f1 = SpreadsheetFormulaHelper.toExcelFormula(valExpr.substring(11, valExpr.length() - 1));
                } else if (valExpr.startsWith("cell-content-is-not-between(") && valExpr.endsWith(")")) {
                    op = "NOT_BETWEEN";
                    String inner = valExpr.substring(28, valExpr.length() - 1);
                    String[] parts = inner.split("[,;]");
                    if (parts.length >= 2) {
                        f1 = SpreadsheetFormulaHelper.toExcelFormula(parts[0]);
                        f2 = SpreadsheetFormulaHelper.toExcelFormula(parts[1]);
                    }
                } else if (valExpr.startsWith("cell-content-is-between(") && valExpr.endsWith(")")) {
                    op = "BETWEEN";
                    String inner = valExpr.substring(24, valExpr.length() - 1);
                    String[] parts = inner.split("[,;]");
                    if (parts.length >= 2) {
                        f1 = SpreadsheetFormulaHelper.toExcelFormula(parts[0]);
                        f2 = SpreadsheetFormulaHelper.toExcelFormula(parts[1]);
                    }
                } else if (valExpr.startsWith("cell-content()")) {
                    String rest = valExpr.substring("cell-content()".length()).trim();
                    if (rest.startsWith(">=")) { op = "GREATER_OR_EQUAL"; f1 = SpreadsheetFormulaHelper.toExcelFormula(rest.substring(2)); }
                    else if (rest.startsWith("<=")) { op = "LESS_OR_EQUAL"; f1 = SpreadsheetFormulaHelper.toExcelFormula(rest.substring(2)); }
                    else if (rest.startsWith("!=")) { op = "NOT_EQUAL"; f1 = SpreadsheetFormulaHelper.toExcelFormula(rest.substring(2)); }
                    else if (rest.startsWith(">")) { op = "GREATER_THAN"; f1 = SpreadsheetFormulaHelper.toExcelFormula(rest.substring(1)); }
                    else if (rest.startsWith("<")) { op = "LESS_THAN"; f1 = SpreadsheetFormulaHelper.toExcelFormula(rest.substring(1)); }
                    else if (rest.startsWith("=")) { op = "EQUAL"; f1 = SpreadsheetFormulaHelper.toExcelFormula(rest.substring(1)); }
                }
                if (f1 != null && !excelRanges.isEmpty()) {
                    list.add(new ConditionalFormattingRuleInfo(
                            priority++, ruleType, op, f1, f2,
                            st != null ? st.bgColorHex() : null,
                            st != null ? st.fontColorHex() : null,
                            st != null && st.bold(),
                            st != null && st.italic(),
                            excelRanges));
                }
            }
        }
        return list;
    }

    private static List<DataValidationInfo> coalesceOdsValidations(
            Map<String, DataValidationInfo> defs,
            Map<String, List<int[]>> coordsByName) {
        List<DataValidationInfo> result = new ArrayList<>();
        for (Map.Entry<String, List<int[]>> e : coordsByName.entrySet()) {
            DataValidationInfo base = defs.get(e.getKey());
            List<int[]> coords = e.getValue();
            if (base == null || coords == null || coords.isEmpty()) continue;
            List<String> mergedRanges = coalesceCoordsIntoRanges(coords);
            result.add(new DataValidationInfo(
                    base.validationType(), base.operator(), base.formula1(), base.formula2(),
                    base.explicitListValues(), mergedRanges,
                    base.showDropDown(), base.showPromptBox(), base.promptTitle(), base.promptText(),
                    base.showErrorBox(), base.errorTitle(), base.errorText(), base.errorStyle()));
        }
        return result;
    }

    private static List<String> coalesceCoordsIntoRanges(List<int[]> coords) {
        // Group contiguous vertical runs per column first (e.g. G2..G31 -> G2:G31)
        Map<Integer, List<Integer>> rowsByCol = new TreeMap<>();
        for (int[] rc : coords) {
            rowsByCol.computeIfAbsent(rc[1], k -> new ArrayList<>()).add(rc[0]);
        }
        List<String> ranges = new ArrayList<>();
        for (Map.Entry<Integer, List<Integer>> e : rowsByCol.entrySet()) {
            int col = e.getKey();
            List<Integer> rows = e.getValue();
            Collections.sort(rows);
            int start = rows.get(0), prev = rows.get(0);
            for (int i = 1; i < rows.size(); i++) {
                int r = rows.get(i);
                if (r == prev || r == prev + 1) {
                    prev = r;
                } else {
                    ranges.add(formatCellOrRange(start, col, prev, col));
                    start = prev = r;
                }
            }
            ranges.add(formatCellOrRange(start, col, prev, col));
        }
        return ranges;
    }

    private static String formatCellOrRange(int r1, int c1, int r2, int c2) {
        String a = SpreadsheetWorkbook.toCellReference(r1, c1);
        return (r1 == r2 && c1 == c2) ? a : (a + ":" + SpreadsheetWorkbook.toCellReference(r2, c2));
    }

    private static BorderSide parseOdsBorder(String raw) {
        if (raw == null || raw.isBlank() || "none".equalsIgnoreCase(raw.trim())) {
            return null;
        }
        String color = "#000000";
        for (String tok : raw.trim().split("\\s+")) {
            if (tok.startsWith("#")) color = tok;
        }
        return new BorderSide("THIN", color);
    }

    private static BorderSide nonNullOr(BorderSide primary, BorderSide fallback) {
        return primary != null ? primary : fallback;
    }

    private static String mapOdsHorizontalAlign(String align) {
        if (align == null || align.isBlank()) return null;
        return switch (align.toLowerCase(Locale.ROOT)) {
            case "center" -> "CENTER";
            case "end", "right" -> "RIGHT";
            case "start", "left" -> "LEFT";
            default -> null;
        };
    }

    private static String mapOdsVerticalAlign(String valign) {
        if (valign == null || valign.isBlank()) return null;
        return switch (valign.toLowerCase(Locale.ROOT)) {
            case "middle" -> "CENTER";
            case "top" -> "TOP";
            case "bottom" -> "BOTTOM";
            default -> null;
        };
    }

    // ────────────────────────── CSV / TSV READER ──────────────────────────

    private static WorkbookData readDelimited(Path source, String fmt, ConversionOptions options) throws IOException {
        byte[] rawBytes = Files.readAllBytes(source);
        String text = decodeTextBytes(rawBytes);
        if (text.isBlank()) {
            throw new ConversionException("EMPTY_FILE: Uploaded " + fmt.toUpperCase(Locale.ROOT) + " file contains no rows.");
        }

        char delimiter = resolveDelimiter(text, fmt, options);
        List<List<String>> parsedRows = parseRfc4180Delimited(text, delimiter);
        while (!parsedRows.isEmpty() && parsedRows.get(parsedRows.size() - 1).stream().allMatch(String::isEmpty)) {
            parsedRows.remove(parsedRows.size() - 1);
        }
        if (parsedRows.isEmpty()) {
            throw new ConversionException("EMPTY_FILE: Uploaded " + fmt.toUpperCase(Locale.ROOT) + " file contains no data rows.");
        }

        int maxCols = 0;
        List<RowData> rows = new ArrayList<>(parsedRows.size());
        for (int rIdx = 0; rIdx < parsedRows.size(); rIdx++) {
            List<String> rawRow = parsedRows.get(rIdx);
            List<CellData> cells = new ArrayList<>(rawRow.size());
            for (int cIdx = 0; cIdx < rawRow.size(); cIdx++) {
                String val = rawRow.get(cIdx);
                CellData cd = inferDelimitedCell(val, cIdx);
                cells.add(cd);
                if (!cd.isEmpty() && cIdx + 1 > maxCols) {
                    maxCols = cIdx + 1;
                }
            }
            rows.add(new RowData(rIdx, false, 0f, cells));
        }

        List<Integer> colWidths = new ArrayList<>(maxCols);
        for (int c = 0; c < maxCols; c++) {
            int maxLen = 10;
            for (int r = 0; r < Math.min(rows.size(), 100); r++) {
                CellData cd = rows.get(r).cellAt(c);
                if (cd != null) {
                    maxLen = Math.max(maxLen, Math.min(48, cd.displayText().length()));
                }
            }
            colWidths.add(Math.max(72, maxLen * 8 + 16));
        }

        String sheetTitle = deriveSheetTitleFromFilename(source);
        SheetData sheet = SpreadsheetWorkbook.withDiscovery(
                new SheetData(0, sheetTitle, false, false, true, colWidths, rows, List.of(), List.of()));
        return new WorkbookData(fmt, String.valueOf(delimiter), true, List.of(sheet));
    }

    public static List<List<String>> parseRfc4180Delimited(String text, char delimiter) {
        List<List<String>> rows = new ArrayList<>();
        List<String> currentRow = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean inQuotes = false;
        boolean justClosedQuote = false;
        boolean fieldStarted = false;

        int len = text.length();
        for (int i = 0; i < len; i++) {
            char ch = text.charAt(i);
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < len && text.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                        justClosedQuote = true;
                    }
                } else {
                    field.append(ch);
                }
            } else {
                if (justClosedQuote) {
                    if (ch == delimiter) {
                        currentRow.add(field.toString());
                        field.setLength(0);
                        justClosedQuote = false;
                        fieldStarted = false;
                    } else if (ch == '\r' || ch == '\n') {
                        if (ch == '\r' && i + 1 < len && text.charAt(i + 1) == '\n') i++;
                        currentRow.add(field.toString());
                        field.setLength(0);
                        rows.add(currentRow);
                        currentRow = new ArrayList<>();
                        justClosedQuote = false;
                        fieldStarted = false;
                    } else if (ch == ' ' || ch == '\t') {
                        continue;
                    } else {
                        throw new ConversionException(
                                "MALFORMED_CSV: Unexpected character '" + ch + "' after closing quote at row "
                                        + (rows.size() + 1) + ", column " + (currentRow.size() + 1) + ".");
                    }
                } else if (ch == '"' && !fieldStarted) {
                    inQuotes = true;
                    fieldStarted = true;
                } else if (ch == '"' && fieldStarted) {
                    throw new ConversionException(
                            "MALFORMED_CSV: Unescaped quote inside unquoted field at row "
                                    + (rows.size() + 1) + ", column " + (currentRow.size() + 1) + ".");
                } else if (ch == delimiter) {
                    currentRow.add(field.toString());
                    field.setLength(0);
                    fieldStarted = false;
                } else if (ch == '\r' || ch == '\n') {
                    if (ch == '\r' && i + 1 < len && text.charAt(i + 1) == '\n') i++;
                    currentRow.add(field.toString());
                    field.setLength(0);
                    rows.add(currentRow);
                    currentRow = new ArrayList<>();
                    fieldStarted = false;
                } else {
                    field.append(ch);
                    fieldStarted = true;
                }
            }
        }
        if (inQuotes) {
            throw new ConversionException(
                    "MALFORMED_CSV: Unclosed quoted field detected at row "
                            + (rows.size() + 1) + ", column " + (currentRow.size() + 1) + ".");
        }
        if (fieldStarted || !currentRow.isEmpty()) {
            currentRow.add(field.toString());
            rows.add(currentRow);
        }
        return rows;
    }

    private static char resolveDelimiter(String text, String fmt, ConversionOptions options) {
        if (options != null && options.getDelimiter() != null && !"auto".equalsIgnoreCase(options.getDelimiter())) {
            String d = options.getDelimiter();
            if ("\\t".equals(d) || "tab".equalsIgnoreCase(d)) return '\t';
            if (!d.isEmpty()) return d.charAt(0);
        }
        if ("tsv".equals(fmt)) return '\t';
        char[] candidates = { ',', ';', '\t', '|' };
        int[] counts = new int[candidates.length];
        boolean inQuotes = false;
        int lines = 0;
        for (int i = 0; i < text.length() && lines < 15; i++) {
            char ch = text.charAt(i);
            if (ch == '"') inQuotes = !inQuotes;
            else if (!inQuotes) {
                if (ch == '\n') lines++;
                else {
                    for (int c = 0; c < candidates.length; c++) {
                        if (ch == candidates[c]) counts[c]++;
                    }
                }
            }
        }
        int bestIdx = 0;
        for (int c = 1; c < candidates.length; c++) {
            if (counts[c] > counts[bestIdx]) bestIdx = c;
        }
        return counts[bestIdx] > 0 ? candidates[bestIdx] : ',';
    }

    public static CellData inferDelimitedCell(String raw, int colIndex) {
        return inferDelimitedCell(raw, colIndex, false);
    }

    public static CellData inferDelimitedCell(String raw, int colIndex, boolean parseFormattedScalars) {
        if (raw == null || raw.isEmpty()) return emptyCell(colIndex);
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return new CellData(colIndex, CellKind.STRING, raw, raw, null, null, null, false, false, null);
        }
        if ("true".equals(trimmed) || "false".equals(trimmed)
                || "TRUE".equals(trimmed) || "FALSE".equals(trimmed)) {
            boolean b = Boolean.parseBoolean(trimmed);
            return new CellData(colIndex, CellKind.BOOLEAN, b, trimmed, null, null, null, false, false, null);
        }
        if (INTEGER_PATTERN.matcher(trimmed).matches()) {
            try {
                long v = Long.parseLong(trimmed);
                return new CellData(colIndex, CellKind.INTEGER, v, raw, null, null, null, false, false, null);
            } catch (NumberFormatException ignored) {
            }
        }
        if (DOUBLE_PATTERN.matcher(trimmed).matches()) {
            try {
                double d = Double.parseDouble(trimmed);
                if (Double.isFinite(d)) {
                    return new CellData(colIndex, CellKind.DOUBLE, d, raw, null, null, null, false, false, null);
                }
            } catch (NumberFormatException ignored) {
            }
        }
        if (parseFormattedScalars) {
            if (GROUPED_INT_PATTERN.matcher(trimmed).matches()) {
                try {
                    long v = Long.parseLong(trimmed.replace(",", ""));
                    return new CellData(colIndex, CellKind.INTEGER, v, trimmed, null, "#,##0", null, false, false, null);
                } catch (NumberFormatException ignored) {
                }
            }
            if (CURRENCY_USD_PATTERN.matcher(trimmed).matches()) {
                try {
                    double d = Double.parseDouble(trimmed.substring(1).replace(",", ""));
                    if (Double.isFinite(d)) {
                        String fmt = trimmed.contains(".") ? "$#,##0.00" : "$#,##0";
                        return new CellData(colIndex, CellKind.DOUBLE, d, trimmed, null, fmt, null, false, false, null);
                    }
                } catch (NumberFormatException ignored) {
                }
            }
            if (PERCENT_PATTERN.matcher(trimmed).matches()) {
                try {
                    String numPart = trimmed.substring(0, trimmed.length() - 1);
                    double d = Double.parseDouble(numPart) / 100.0;
                    if (Double.isFinite(d)) {
                        String fmt = numPart.contains(".") ? "0.0%" : "0%";
                        return new CellData(colIndex, CellKind.DOUBLE, d, trimmed, null, fmt, null, false, false, null);
                    }
                } catch (NumberFormatException ignored) {
                }
            }
            if (ISO_DATE_PATTERN.matcher(trimmed).matches()) {
                try {
                    java.time.LocalDate.parse(trimmed);
                    return new CellData(colIndex, CellKind.DATE, trimmed, trimmed, null, "yyyy-mm-dd", null, false, false, null);
                } catch (Exception ignored) {
                }
            }
        }
        Matcher labelUrl = LABEL_WITH_URL_PATTERN.matcher(trimmed);
        if (labelUrl.matches()) {
            String label = labelUrl.group(1).trim();
            String url = labelUrl.group(2).trim();
            HyperlinkKind kind = url.toLowerCase(Locale.ROOT).startsWith("mailto:")
                    ? HyperlinkKind.EMAIL
                    : HyperlinkKind.URL;
            HyperlinkRef link = new HyperlinkRef(url, label, kind);
            return new CellData(colIndex, CellKind.STRING, label, label, null, null, link, false, hasRtlText(label), null);
        }
        HyperlinkRef link = detectUrlInString(trimmed);
        return new CellData(colIndex, CellKind.STRING, raw, raw, null, null, link, false, hasRtlText(raw), null);
    }

    // ────────────────────────── UTILITIES ──────────────────────────

    private static CellData emptyCell(int colIndex) {
        return new CellData(colIndex, CellKind.EMPTY, null, "", null, null, null, false, false, null);
    }

    private static List<CellData> cloneRowCells(List<CellData> source) {
        return new ArrayList<>(source);
    }

    public static HyperlinkRef detectUrlInString(String s) {
        if (s == null || s.isBlank()) return null;
        String trimmed = s.trim();
        if (BARE_URL_PATTERN.matcher(trimmed).matches()) {
            HyperlinkKind kind = trimmed.toLowerCase(Locale.ROOT).startsWith("mailto:")
                    ? HyperlinkKind.EMAIL : HyperlinkKind.URL;
            return new HyperlinkRef(trimmed, trimmed, kind);
        }
        if (WWW_URL_PATTERN.matcher(trimmed).matches()) {
            return new HyperlinkRef("https://" + trimmed, trimmed, HyperlinkKind.URL);
        }
        if (BARE_EMAIL_PATTERN.matcher(trimmed).matches()) {
            return new HyperlinkRef("mailto:" + trimmed, trimmed, HyperlinkKind.EMAIL);
        }
        return null;
    }

    private static boolean hasRtlText(String s) {
        return s != null && ARABIC_HEBREW_PATTERN.matcher(s).find();
    }

    private static String decodeTextBytes(byte[] raw) {
        if (raw.length >= 3 && (raw[0] & 0xFF) == 0xEF && (raw[1] & 0xFF) == 0xBB && (raw[2] & 0xFF) == 0xBF) {
            return new String(raw, 3, raw.length - 3, StandardCharsets.UTF_8);
        }
        if (raw.length >= 2 && (raw[0] & 0xFF) == 0xFF && (raw[1] & 0xFF) == 0xFE) {
            return new String(raw, 2, raw.length - 2, StandardCharsets.UTF_16LE);
        }
        if (raw.length >= 2 && (raw[0] & 0xFF) == 0xFE && (raw[1] & 0xFF) == 0xFF) {
            return new String(raw, 2, raw.length - 2, StandardCharsets.UTF_16BE);
        }
        CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        try {
            CharBuffer cb = decoder.decode(ByteBuffer.wrap(raw));
            return cb.toString();
        } catch (CharacterCodingException ex) {
            return new String(raw, Charset.forName("windows-1252"));
        }
    }

    private static Document parseXmlSecure(byte[] xmlBytes) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.setXIncludeAware(false);
        factory.setExpandEntityReferences(false);
        DocumentBuilder builder = factory.newDocumentBuilder();
        return builder.parse(new ByteArrayInputStream(xmlBytes));
    }

    private static String attr(Element el, String qualifiedName, String localName) {
        String v = el.getAttribute(qualifiedName);
        if (v != null && !v.isEmpty()) return v;
        return el.getAttribute(localName);
    }

    private static String localName(Element el) {
        String ln = el.getLocalName();
        if (ln != null && !ln.isEmpty()) return ln;
        String tag = el.getTagName();
        int idx = tag.indexOf(':');
        return idx >= 0 ? tag.substring(idx + 1) : tag;
    }

    private static int parseRepeat(String raw) {
        return parsePositiveInt(raw, 1);
    }

    private static int parsePositiveInt(String raw, int fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try {
            int val = Integer.parseInt(raw.trim());
            return val > 0 ? val : fallback;
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static int parseLengthToPx(String len) {
        float pt = parseLengthToPt(len);
        return pt > 0 ? Math.max(40, Math.round(pt * (96f / 72f))) : 96;
    }

    private static float parseLengthToPt(String len) {
        if (len == null || len.isBlank()) return 0f;
        try {
            String s = len.trim().toLowerCase(Locale.ROOT);
            if (s.endsWith("cm")) return (float) (Double.parseDouble(s.substring(0, s.length() - 2)) * 28.3465);
            if (s.endsWith("mm")) return (float) (Double.parseDouble(s.substring(0, s.length() - 2)) * 2.83465);
            if (s.endsWith("in")) return (float) (Double.parseDouble(s.substring(0, s.length() - 2)) * 72.0);
            if (s.endsWith("pt")) return Float.parseFloat(s.substring(0, s.length() - 2));
        } catch (NumberFormatException ignored) {
        }
        return 0f;
    }

    private static String deriveSheetTitleFromFilename(Path source) {
        String name = source.getFileName().toString();
        int dot = name.lastIndexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        if (name.length() > 37 && name.charAt(36) == '_') name = name.substring(37);
        String sanitized = name.replaceAll("[\\\\/:*?\\[\\]]", "_").trim();
        if (sanitized.isEmpty()) return "Sheet1";
        return sanitized.length() > 31 ? sanitized.substring(0, 31) : sanitized;
    }

    private static boolean isOle2Header(byte[] header) {
        return header.length >= 8
                && (header[0] & 0xFF) == 0xD0 && (header[1] & 0xFF) == 0xCF
                && (header[2] & 0xFF) == 0x11 && (header[3] & 0xFF) == 0xE0
                && (header[4] & 0xFF) == 0xA1 && (header[5] & 0xFF) == 0xB1
                && (header[6] & 0xFF) == 0x1A && (header[7] & 0xFF) == 0xE1;
    }

    private static boolean isZipHeader(byte[] header) {
        return header.length >= 4
                && header[0] == 0x50 && header[1] == 0x4B
                && header[2] == 0x03 && header[3] == 0x04;
    }

    public static String formatCleanNumber(double num) {
        if (!Double.isFinite(num)) return "";
        if (Math.rint(num) == num && num >= Long.MIN_VALUE && num <= Long.MAX_VALUE) {
            return Long.toString(Math.round(num));
        }
        return BigDecimal.valueOf(num).stripTrailingZeros().toPlainString();
    }
}
