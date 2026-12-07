package com.code.acklet.converter.engine.sheet;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.*;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import com.fasterxml.jackson.dataformat.yaml.YAMLGenerator;
import org.apache.poi.common.usermodel.HyperlinkType;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellRangeAddressList;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.xssf.usermodel.*;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Multi-target serializer converting {@link WorkbookData} into XLSX, ODS, CSV, TSV, PDF,
 * JSON, YAML, XML, and VCF with formula/hyperlink preservation, multi-sheet ZIP archiving,
 * configurable CSV formula-injection protection, streaming XLSX for large datasets, and
 * contact column-mapping support.
 */
public final class SpreadsheetWriter {

    private static final ObjectMapper JSON_MAPPER = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
    private static final ObjectMapper COMPACT_JSON_MAPPER = new ObjectMapper();
    private static final ObjectMapper YAML_MAPPER = new ObjectMapper(
            new YAMLFactory()
                    .disable(YAMLGenerator.Feature.WRITE_DOC_START_MARKER)
                    .enable(YAMLGenerator.Feature.MINIMIZE_QUOTES));
    private static final int STREAMING_XLSX_ROW_THRESHOLD = 5_000;
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Pattern PHONE_PATTERN = Pattern.compile("^[+]?[(]?[0-9]{1,4}[)]?[-\\s.0-9]{5,}$");
    private static final Pattern URL_PATTERN = Pattern.compile("^(https?://|www\\.)[^\\s]+$", Pattern.CASE_INSENSITIVE);

    private SpreadsheetWriter() {}

    public static void write(
            WorkbookData workbook,
            Path target,
            String targetFormat,
            ConversionOptions options) throws IOException {

        String fmt = targetFormat == null ? "" : targetFormat.trim().toLowerCase(Locale.ROOT);
        List<SheetData> selectedSheets = selectSheets(workbook, options);
        if (selectedSheets.isEmpty()) {
            throw new ConversionException("NO_SHEETS_SELECTED: No matching worksheets were selected for conversion.");
        }

        switch (fmt) {
            case "xlsx" -> writeXlsx(workbook, selectedSheets, target);
            case "ods" -> writeOds(workbook, selectedSheets, target);
            case "csv", "tsv" -> writeDelimited(selectedSheets, target, fmt, options);
            case "pdf" -> SpreadsheetPdfRenderer.render(selectedSheets, target, options);
            case "json" -> writeJson(workbook, selectedSheets, target, options);
            case "yaml" -> writeYaml(workbook, selectedSheets, target);
            case "xml" -> writeXml(workbook, selectedSheets, target);
            case "vcf" -> writeVcf(selectedSheets.get(0), target, options);
            default -> throw new ConversionException("UNSUPPORTED_TARGET: Unsupported spreadsheet target format: " + fmt);
        }
    }

    // ────────────────────────── SHEET SELECTION ──────────────────────────

    public static List<SheetData> selectSheets(WorkbookData workbook, ConversionOptions options) {
        List<SheetData> all = workbook.sheets();
        if (all == null || all.isEmpty()) {
            return List.of();
        }
        String selection = options != null && options.getSheetSelection() != null
                ? options.getSheetSelection().trim()
                : "all";
        if (selection.isEmpty() || "all".equalsIgnoreCase(selection)) {
            return all;
        }
        if ("first".equalsIgnoreCase(selection)) {
            return List.of(all.get(0));
        }
        if ("active".equalsIgnoreCase(selection)) {
            for (SheetData s : all) {
                if (s.active()) {
                    return List.of(s);
                }
            }
            return List.of(all.get(0));
        }

        String[] tokens = selection.split(",");
        List<SheetData> picked = new ArrayList<>();
        Set<Integer> seenIndices = new HashSet<>();
        for (String raw : tokens) {
            String token = raw.trim();
            if (token.isEmpty()) {
                continue;
            }
            // Check 1-based numeric index first
            try {
                int idx = Integer.parseInt(token) - 1;
                if (idx >= 0 && idx < all.size() && seenIndices.add(idx)) {
                    picked.add(all.get(idx));
                    continue;
                }
            } catch (NumberFormatException ignored) {
            }
            // Match by sheet name (case-insensitive)
            for (SheetData s : all) {
                if (s.name().equalsIgnoreCase(token) && seenIndices.add(s.index())) {
                    picked.add(s);
                }
            }
        }
        return picked.isEmpty() ? all : picked;
    }

    // ────────────────────────── XLSX WRITER ──────────────────────────

    private static void writeXlsx(List<SheetData> sheets, Path target) throws IOException {
        writeXlsx(null, sheets, target);
    }

    private static void writeXlsx(WorkbookData workbookData, List<SheetData> sheets, Path target) throws IOException {
        long totalRows = sheets.stream().mapToLong(s -> s.rows().size()).sum();
        boolean streaming = totalRows > STREAMING_XLSX_ROW_THRESHOLD;
        boolean plainDelimitedSource = workbookData == null || workbookData.singleSheetDelimited();

        try (Workbook wb = streaming ? new SXSSFWorkbook(200) : new XSSFWorkbook();
             OutputStream out = Files.newOutputStream(target)) {

            if (workbookData != null) {
                XSSFWorkbook xwb = wb instanceof XSSFWorkbook x ? x
                        : (wb instanceof SXSSFWorkbook sx ? sx.getXSSFWorkbook() : null);
                if (xwb != null) {
                    if (workbookData.metadata() != null) {
                        WorkbookMetadata meta = workbookData.metadata();
                        var props = xwb.getProperties().getCoreProperties();
                        if (meta.title() != null) props.setTitle(meta.title());
                        if (meta.author() != null) props.setCreator(meta.author());
                        if (meta.subject() != null) props.setSubjectProperty(meta.subject());
                        if (meta.description() != null) props.setDescription(meta.description());
                        if (meta.keywords() != null) props.setKeywords(meta.keywords());
                    }
                    if (workbookData.date1904()) {
                        var ctWb = xwb.getCTWorkbook();
                        var pr = ctWb.isSetWorkbookPr() ? ctWb.getWorkbookPr() : ctWb.addNewWorkbookPr();
                        pr.setDate1904(true);
                    }
                }
            }

            CreationHelper helper = wb.getCreationHelper();
            DataFormat df = wb.createDataFormat();
            Map<String, CellStyle> styleCache = new HashMap<>();

            Font headerFont = wb.createFont();
            headerFont.setBold(true);
            CellStyle defaultHeaderStyle = wb.createCellStyle();
            defaultHeaderStyle.setFont(headerFont);
            defaultHeaderStyle.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
            defaultHeaderStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            CellStyle dateStyle = wb.createCellStyle();
            dateStyle.setDataFormat(df.getFormat("yyyy-mm-dd"));
            CellStyle dateTimeStyle = wb.createCellStyle();
            dateTimeStyle.setDataFormat(df.getFormat("yyyy-mm-dd hh:mm:ss"));

            Set<String> usedNames = new HashSet<>();
            for (int sIdx = 0; sIdx < sheets.size(); sIdx++) {
                SheetData sd = sheets.get(sIdx);
                String safeName = uniqueExcelSheetName(sd.name(), usedNames);
                Sheet sheet = wb.createSheet(safeName);

                if (sd.active()) {
                    wb.setActiveSheet(sIdx);
                }
                if (sd.veryHidden()) {
                    wb.setSheetVisibility(sIdx, SheetVisibility.VERY_HIDDEN);
                } else if (sd.hidden()) {
                    wb.setSheetVisibility(sIdx, SheetVisibility.HIDDEN);
                }
                if (sd.rightToLeft()) {
                    sheet.setRightToLeft(true);
                }
                if (sheet instanceof XSSFSheet xs && sd.tabColorHex() != null) {
                    XSSFColor tabC = toXssfColor(sd.tabColorHex());
                    if (tabC != null) xs.setTabColor(tabC);
                }

                boolean hasDefaultHeader = plainDelimitedSource
                        && !sd.rows().isEmpty()
                        && SpreadsheetWorkbook.looksLikeHeaderRow(sd.rows().get(0));
                int maxCols = sd.maxColumnCount();

                Drawing<?> drawing = !streaming ? sheet.createDrawingPatriarch() : null;

                for (RowData rd : sd.rows()) {
                    Row row = sheet.createRow(rd.rowIndex());
                    if (rd.hidden()) {
                        row.setZeroHeight(true);
                    } else if (rd.heightPt() > 0f) {
                        row.setHeightInPoints(rd.heightPt());
                    }
                    boolean isDefaultHeader = hasDefaultHeader && rd.rowIndex() == sd.rows().get(0).rowIndex();
                    for (CellData cd : rd.cells()) {
                        if (cd.isEmpty()) {
                            continue;
                        }
                        Cell cell = row.createCell(cd.columnIndex());
                        applyXlsxCellValue(wb, helper, df, styleCache, cell, cd,
                                isDefaultHeader && cd.style() == null ? defaultHeaderStyle : null,
                                dateStyle, dateTimeStyle);

                        if (!streaming && drawing != null && cd.commentText() != null && !cd.commentText().isBlank()) {
                            try {
                                ClientAnchor cAnchor = helper.createClientAnchor();
                                cAnchor.setCol1(cd.columnIndex());
                                cAnchor.setCol2(cd.columnIndex() + 3);
                                cAnchor.setRow1(rd.rowIndex());
                                cAnchor.setRow2(rd.rowIndex() + 3);
                                Comment comment = drawing.createCellComment(cAnchor);
                                comment.setString(helper.createRichTextString(cd.commentText()));
                                if (cd.commentAuthor() != null) comment.setAuthor(cd.commentAuthor());
                                cell.setCellComment(comment);
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }

                for (MergedRegion mr : sd.mergedRegions()) {
                    if (mr.lastRow() >= mr.firstRow() && mr.lastCol() >= mr.firstCol()
                            && (mr.rowSpan() > 1 || mr.colSpan() > 1)) {
                        sheet.addMergedRegion(new CellRangeAddress(mr.firstRow(), mr.lastRow(), mr.firstCol(), mr.lastCol()));
                    }
                }
                if (!streaming && drawing != null && sd.images() != null && !sd.images().isEmpty()) {
                    for (SheetImage img : sd.images()) {
                        int poiType = resolvePoiPictureType(img);
                        int picIdx = wb.addPicture(img.data(), poiType);
                        ClientAnchor anchor = helper.createClientAnchor();
                        anchor.setCol1(Math.max(0, img.col1()));
                        anchor.setRow1(Math.max(0, img.row1()));
                        boolean hasExplicitSpan = img.col2() > img.col1() && img.row2() > img.row1();
                        anchor.setCol2(hasExplicitSpan ? img.col2() : Math.max(0, img.col1()) + 1);
                        anchor.setRow2(hasExplicitSpan ? img.row2() : Math.max(0, img.row1()) + 1);
                        Picture pic = drawing.createPicture(anchor, picIdx);
                        if (!hasExplicitSpan) {
                            try {
                                pic.resize(1.0);
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
                if (sd.freezePane() != null && (sd.freezePane().freezeCols() > 0 || sd.freezePane().freezeRows() > 0)) {
                    sheet.createFreezePane(
                            sd.freezePane().freezeCols(), sd.freezePane().freezeRows(),
                            sd.freezePane().leftCol(), sd.freezePane().topRow());
                }
                if (sd.autoFilterRange() != null && !sd.autoFilterRange().isBlank()) {
                    try {
                        sheet.setAutoFilter(CellRangeAddress.valueOf(sd.autoFilterRange()));
                    } catch (Exception ignored) {
                    }
                }
                if (sd.printSettings() != null) {
                    PrintSettingsInfo ps = sd.printSettings();
                    sheet.setDisplayGridlines(ps.showGridLines());
                    PrintSetup printSetup = sheet.getPrintSetup();
                    printSetup.setLandscape(ps.landscape());
                    if (ps.fitWidthPages() > 0 || ps.fitHeightPages() > 0) {
                        sheet.setFitToPage(true);
                        printSetup.setFitWidth((short) ps.fitWidthPages());
                        printSetup.setFitHeight((short) ps.fitHeightPages());
                    }
                    if (ps.printAreaFormula() != null && !ps.printAreaFormula().isBlank()) {
                        try {
                            String rawArea = ps.printAreaFormula().trim();
                            int bang = rawArea.lastIndexOf('!');
                            String areaRef = bang >= 0 ? rawArea.substring(bang + 1).trim() : rawArea;
                            if (!areaRef.isBlank()) {
                                wb.setPrintArea(sIdx, areaRef);
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }
                applyXlsxConditionalFormattings(sheet, sd.conditionalFormattings());
                applyXlsxDataValidations(sheet, sd.dataValidations());

                for (int c = 0; c < Math.max(maxCols, sd.columnWidthsPx().size()); c++) {
                    int px = c < sd.columnWidthsPx().size() && sd.columnWidthsPx().get(c) != null
                            ? sd.columnWidthsPx().get(c)
                            : 100;
                    int widthUnits = Math.min(255 * 256, Math.max(4 * 256, Math.round(px * 36.5f)));
                    sheet.setColumnWidth(c, widthUnits);
                    if (sd.isColumnHidden(c)) {
                        sheet.setColumnHidden(c, true);
                    }
                }
            }

            if (!streaming && workbookData != null && workbookData.namedRanges() != null) {
                for (NamedRangeInfo nr : workbookData.namedRanges()) {
                    if (isExcelBuiltInName(nr.name())) {
                        continue;
                    }
                    try {
                        Name name = wb.createName();
                        name.setNameName(nr.name());
                        if (nr.refersToFormula() != null) name.setRefersToFormula(nr.refersToFormula());
                        if (nr.comment() != null) name.setComment(nr.comment());
                        if (nr.sheetIndex() >= 0 && nr.sheetIndex() < wb.getNumberOfSheets()) {
                            name.setSheetIndex(nr.sheetIndex());
                        }
                    } catch (Exception ignored) {
                    }
                }
            }

            if (!streaming) {
                try {
                    FormulaEvaluator eval = helper.createFormulaEvaluator();
                    eval.setIgnoreMissingWorkbooks(true);
                    for (int s = 0; s < wb.getNumberOfSheets(); s++) {
                        SheetData sd = s < sheets.size() ? sheets.get(s) : null;
                        for (Row row : wb.getSheetAt(s)) {
                            for (Cell cell : row) {
                                if (cell.getCellType() == org.apache.poi.ss.usermodel.CellType.FORMULA) {
                                    try {
                                        String formulaStr = cell.getCellFormula();
                                        CellData srcCell = null;
                                        if (sd != null) {
                                            for (RowData r : sd.rows()) {
                                                if (r.rowIndex() == row.getRowNum()) {
                                                    srcCell = r.cellAt(cell.getColumnIndex());
                                                    break;
                                                }
                                            }
                                        }
                                        org.apache.poi.ss.usermodel.CellType cachedType = org.apache.poi.ss.usermodel.CellType._NONE;
                                        if (srcCell != null && !srcCell.isValueEmpty()) {
                                            cachedType = switch (srcCell.kind()) {
                                                case INTEGER, DOUBLE, DATE, DATETIME -> org.apache.poi.ss.usermodel.CellType.NUMERIC;
                                                case BOOLEAN -> org.apache.poi.ss.usermodel.CellType.BOOLEAN;
                                                case ERROR -> org.apache.poi.ss.usermodel.CellType.ERROR;
                                                default -> org.apache.poi.ss.usermodel.CellType.STRING;
                                            };
                                        }
                                        CellValue val = eval.evaluate(cell);
                                        if (SpreadsheetFormulaHelper.shouldTrustPoiEvaluation(formulaStr, cachedType, val)) {
                                            if (val != null && val.getCellType() != org.apache.poi.ss.usermodel.CellType.ERROR) {
                                                eval.evaluateFormulaCell(cell);
                                            }
                                        } else if (srcCell != null) {
                                            // Write the preserved cached result back into the OOXML cell without clearing the formula
                                            applyXlsxCachedFormulaResult(wb, df, styleCache, cell, srcCell, dateStyle, dateTimeStyle);
                                        }
                                    } catch (Exception ignored) {
                                    }
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                }
            }

            wb.write(out);
            if (wb instanceof SXSSFWorkbook sxssf) {
                sxssf.dispose();
            }
        }
    }

    private static void applyXlsxCellValue(
            Workbook wb,
            CreationHelper helper,
            DataFormat df,
            Map<String, CellStyle> styleCache,
            Cell cell,
            CellData cd,
            CellStyle overrideHeaderStyle,
            CellStyle dateStyle,
            CellStyle dateTimeStyle) {

        if (cd.hasFormula()) {
            try {
                cell.setCellFormula(normalizeFormulaForExcel(cd.formula()));
            } catch (Exception ex) {
                writeXlsxLiteralValue(wb, df, styleCache, cell, cd, dateStyle, dateTimeStyle);
            }
        } else {
            writeXlsxLiteralValue(wb, df, styleCache, cell, cd, dateStyle, dateTimeStyle);
        }

        boolean hasLink = cd.hyperlink() != null && cd.hyperlink().isPresent();
        if (hasLink) {
            try {
                HyperlinkType type = switch (cd.hyperlink().kind()) {
                    case EMAIL -> HyperlinkType.EMAIL;
                    case DOCUMENT -> HyperlinkType.DOCUMENT;
                    case FILE -> HyperlinkType.FILE;
                    default -> HyperlinkType.URL;
                };
                Hyperlink link = helper.createHyperlink(type);
                String address = cd.hyperlink().target();
                if (type == HyperlinkType.DOCUMENT && address.startsWith("#")) {
                    address = address.substring(1);
                }
                link.setAddress(address);
                if (cd.hyperlink().label() != null) {
                    link.setLabel(cd.hyperlink().label());
                }
                cell.setHyperlink(link);
            } catch (Exception ignored) {
            }
        }

        if (overrideHeaderStyle != null) {
            cell.setCellStyle(overrideHeaderStyle);
        } else {
            CellStyle richStyle = resolveOrCreateXlsxCellStyle(wb, df, styleCache, cd, hasLink);
            if (richStyle != null) {
                cell.setCellStyle(richStyle);
            }
        }
    }

    private static CellStyle resolveOrCreateXlsxCellStyle(
            Workbook wb, DataFormat df, Map<String, CellStyle> cache, CellData cd, boolean hasLink) {
        CellStyleInfo st = cd.style();
        String fmt = cd.numberFormat();
        boolean hasCustomFmt = fmt != null && !fmt.isBlank() && !"General".equalsIgnoreCase(fmt);
        if ((st == null || !st.hasVisualStyling()) && !hasCustomFmt && !hasLink) {
            return null;
        }
        String key = (st != null ? st.toString() : "plain") + "|fmt=" + (hasCustomFmt ? fmt : "") + "|lnk=" + hasLink;
        return cache.computeIfAbsent(key, k -> {
            CellStyle cs = wb.createCellStyle();
            if (hasCustomFmt) {
                cs.setDataFormat(df.getFormat(fmt));
            }
            if (st != null) {
                Font font = wb.createFont();
                if (st.fontName() != null && !st.fontName().isBlank()) font.setFontName(st.fontName());
                if (st.fontSizePt() > 0) font.setFontHeight((short) Math.round(st.fontSizePt() * 20.0));
                font.setBold(st.bold());
                font.setItalic(st.italic());
                font.setStrikeout(st.strikeout());
                if (st.underline() || hasLink) font.setUnderline(Font.U_SINGLE);
                if (st.fontColorHex() != null) {
                    setFontHexColor(font, st.fontColorHex());
                } else if (hasLink) {
                    setFontHexColor(font, "#0563C1");
                }
                cs.setFont(font);

                if (st.bgColorHex() != null) {
                    XSSFColor bg = toXssfColor(st.bgColorHex());
                    if (bg != null && cs instanceof XSSFCellStyle xcs) {
                        xcs.setFillForegroundColor(bg);
                        xcs.setFillPattern(FillPatternType.SOLID_FOREGROUND);
                    }
                }
                if (st.hAlign() != null) {
                    try { cs.setAlignment(HorizontalAlignment.valueOf(st.hAlign())); } catch (Exception ignored) {}
                }
                if (st.vAlign() != null) {
                    try { cs.setVerticalAlignment(VerticalAlignment.valueOf(st.vAlign())); } catch (Exception ignored) {}
                }
                cs.setWrapText(st.wrapText());
                if (st.indent() > 0) cs.setIndention((short) st.indent());
                if (st.rotationDeg() != 0) cs.setRotation((short) st.rotationDeg());
                applyXlsxBorder(cs, st.borderTop(), 0);
                applyXlsxBorder(cs, st.borderRight(), 1);
                applyXlsxBorder(cs, st.borderBottom(), 2);
                applyXlsxBorder(cs, st.borderLeft(), 3);
            } else if (hasLink) {
                Font f = wb.createFont();
                f.setFontName("Calibri");
                f.setFontHeightInPoints((short) 11);
                f.setUnderline(Font.U_SINGLE);
                setFontHexColor(f, "#0563C1");
                cs.setFont(f);
            }
            return cs;
        });
    }

    private static int resolvePoiPictureType(SheetImage img) {
        if (img == null) return Workbook.PICTURE_TYPE_PNG;
        String ext = img.extension() != null ? img.extension().trim().toLowerCase(Locale.ROOT) : "";
        String mime = img.mimeType() != null ? img.mimeType().trim().toLowerCase(Locale.ROOT) : "";
        if ("jpg".equals(ext) || "jpeg".equals(ext) || mime.contains("jpeg")) {
            return Workbook.PICTURE_TYPE_JPEG;
        }
        if ("emf".equals(ext) || mime.contains("emf")) {
            return Workbook.PICTURE_TYPE_EMF;
        }
        if ("wmf".equals(ext) || mime.contains("wmf")) {
            return Workbook.PICTURE_TYPE_WMF;
        }
        if ("dib".equals(ext) || "bmp".equals(ext) || mime.contains("bmp")) {
            return Workbook.PICTURE_TYPE_DIB;
        }
        if ("pict".equals(ext) || "pct".equals(ext) || mime.contains("pict")) {
            return Workbook.PICTURE_TYPE_PICT;
        }
        return Workbook.PICTURE_TYPE_PNG;
    }

    private static void setFontHexColor(Font font, String hex) {
        if (font instanceof XSSFFont xf) {
            XSSFColor xc = toXssfColor(hex);
            if (xc != null) xf.setColor(xc);
        }
    }

    private static void applyXlsxBorder(CellStyle cs, BorderSide side, int edge) {
        if (side == null) return;
        BorderStyle bs = BorderStyle.THIN;
        try { bs = BorderStyle.valueOf(side.style()); } catch (Exception ignored) {}
        XSSFColor xc = side.colorHex() != null ? toXssfColor(side.colorHex()) : null;
        switch (edge) {
            case 0 -> {
                cs.setBorderTop(bs);
                if (xc != null && cs instanceof XSSFCellStyle xcs) xcs.setTopBorderColor(xc);
            }
            case 1 -> {
                cs.setBorderRight(bs);
                if (xc != null && cs instanceof XSSFCellStyle xcs) xcs.setRightBorderColor(xc);
            }
            case 2 -> {
                cs.setBorderBottom(bs);
                if (xc != null && cs instanceof XSSFCellStyle xcs) xcs.setBottomBorderColor(xc);
            }
            case 3 -> {
                cs.setBorderLeft(bs);
                if (xc != null && cs instanceof XSSFCellStyle xcs) xcs.setLeftBorderColor(xc);
            }
        }
    }

    private static XSSFColor toXssfColor(String hex) {
        if (hex == null || !hex.startsWith("#") || hex.length() < 7) return null;
        try {
            byte r = (byte) Integer.parseInt(hex.substring(1, 3), 16);
            byte g = (byte) Integer.parseInt(hex.substring(3, 5), 16);
            byte b = (byte) Integer.parseInt(hex.substring(5, 7), 16);
            return new XSSFColor(new byte[]{r, g, b}, null);
        } catch (Exception ex) {
            return null;
        }
    }

    private static void applyXlsxConditionalFormattings(Sheet sheet, List<ConditionalFormattingRuleInfo> rules) {
        if (rules == null || rules.isEmpty()) return;
        SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
        for (ConditionalFormattingRuleInfo r : rules) {
            if (r.ranges() == null || r.ranges().isEmpty()) continue;
            try {
                CellRangeAddress[] regions = r.ranges().stream()
                        .map(CellRangeAddress::valueOf)
                        .toArray(CellRangeAddress[]::new);
                ConditionalFormattingRule rule;
                if (("FORMULA_IS".equalsIgnoreCase(r.ruleType()) || "FORMULA".equalsIgnoreCase(r.ruleType()))
                        && r.formula1() != null) {
                    String f1 = r.formula1().trim();
                    if (f1.startsWith("=")) f1 = f1.substring(1).trim();
                    rule = scf.createConditionalFormattingRule(f1);
                } else {
                    byte op = parseComparisonOp(r.comparisonOperator());
                    if (op == ComparisonOperator.NO_COMPARISON || r.formula1() == null) continue;
                    String f1 = r.formula1().trim();
                    if (f1.startsWith("=")) f1 = f1.substring(1).trim();
                    String f2 = r.formula2() != null ? r.formula2().trim() : null;
                    if (f2 != null && f2.startsWith("=")) f2 = f2.substring(1).trim();
                    rule = scf.createConditionalFormattingRule(op, f1, f2);
                }
                if (r.bgColorHex() != null) {
                    PatternFormatting pf = rule.createPatternFormatting();
                    XSSFColor bg = toXssfColor(r.bgColorHex());
                    if (bg != null) {
                        // OOXML solid <dxf> patternFill uses fgColor (Excel/Google Sheets render fgColor) and bgColor fallback
                        pf.setFillForegroundColor(bg);
                        pf.setFillBackgroundColor(bg);
                        pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
                    }
                }
                if (r.fontColorHex() != null || r.bold() || r.italic()) {
                    FontFormatting ff = rule.createFontFormatting();
                    ff.setFontStyle(r.italic(), r.bold());
                    if (r.fontColorHex() != null) {
                        XSSFColor fg = toXssfColor(r.fontColorHex());
                        if (fg != null) ff.setFontColor(fg);
                    }
                }
                scf.addConditionalFormatting(regions, rule);
            } catch (Exception ignored) {
            }
        }
    }

    private static void applyXlsxDataValidations(Sheet sheet, List<DataValidationInfo> validations) {
        if (validations == null || validations.isEmpty()) return;
        DataValidationHelper dvh = sheet.getDataValidationHelper();
        for (DataValidationInfo dv : validations) {
            if (dv.ranges() == null || dv.ranges().isEmpty()) continue;
            try {
                CellRangeAddressList regionList = new CellRangeAddressList();
                for (String reg : dv.ranges()) {
                    regionList.addCellRangeAddress(CellRangeAddress.valueOf(reg));
                }
                DataValidationConstraint constraint;
                if ("LIST".equals(dv.validationType())) {
                    if (dv.explicitListValues() != null && !dv.explicitListValues().isEmpty()) {
                        constraint = dvh.createExplicitListConstraint(dv.explicitListValues().toArray(String[]::new));
                    } else if (dv.formula1() != null) {
                        constraint = dvh.createFormulaListConstraint(dv.formula1());
                    } else {
                        continue;
                    }
                } else if ("INTEGER".equals(dv.validationType()) && dv.formula1() != null) {
                    constraint = dvh.createIntegerConstraint(parseComparisonOp(dv.operator()), dv.formula1(), dv.formula2());
                } else if ("DECIMAL".equals(dv.validationType()) && dv.formula1() != null) {
                    constraint = dvh.createDecimalConstraint(parseComparisonOp(dv.operator()), dv.formula1(), dv.formula2());
                } else if ("TEXT_LENGTH".equals(dv.validationType()) && dv.formula1() != null) {
                    constraint = dvh.createTextLengthConstraint(parseComparisonOp(dv.operator()), dv.formula1(), dv.formula2());
                } else if ("DATE".equals(dv.validationType()) && dv.formula1() != null) {
                    constraint = dvh.createDateConstraint(parseComparisonOp(dv.operator()), dv.formula1(), dv.formula2(), "yyyy-mm-dd");
                } else {
                    continue;
                }
                DataValidation poiDv = dvh.createValidation(constraint, regionList);
                if ("LIST".equals(dv.validationType())) {
                    poiDv.setSuppressDropDownArrow(true);
                }
                if (dv.showPromptBox() && (dv.promptTitle() != null || dv.promptText() != null)) {
                    poiDv.setShowPromptBox(true);
                    poiDv.createPromptBox(dv.promptTitle(), dv.promptText());
                }
                if (dv.showErrorBox() && (dv.errorTitle() != null || dv.errorText() != null)) {
                    poiDv.setShowErrorBox(true);
                    poiDv.createErrorBox(dv.errorTitle(), dv.errorText());
                }
                sheet.addValidationData(poiDv);
            } catch (Exception ignored) {
            }
        }
    }

    private static void applyXlsxCachedFormulaResult(
            Workbook wb,
            DataFormat df,
            Map<String, CellStyle> formatStyleCache,
            Cell cell,
            CellData cd,
            CellStyle dateStyle,
            CellStyle dateTimeStyle) {
        if (!(cell instanceof XSSFCell xCell)) {
            return;
        }
        try {
            var ctCell = xCell.getCTCell();
            if (ctCell == null) return;
            switch (cd.kind()) {
                case INTEGER, DOUBLE -> {
                    double v = cd.rawValue() instanceof Number n ? n.doubleValue() : Double.parseDouble(cd.displayText());
                    ctCell.setT(org.openxmlformats.schemas.spreadsheetml.x2006.main.STCellType.N);
                    ctCell.setV(String.valueOf(v));
                }
                case BOOLEAN -> {
                    ctCell.setT(org.openxmlformats.schemas.spreadsheetml.x2006.main.STCellType.B);
                    ctCell.setV(Boolean.TRUE.equals(cd.rawValue()) ? "1" : "0");
                }
                case ERROR -> {
                    ctCell.setT(org.openxmlformats.schemas.spreadsheetml.x2006.main.STCellType.E);
                    ctCell.setV(cd.errorValue() != null ? cd.errorValue() : "#VALUE!");
                }
                default -> {
                    ctCell.setT(org.openxmlformats.schemas.spreadsheetml.x2006.main.STCellType.STR);
                    ctCell.setV(cd.displayText());
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static byte parseComparisonOp(String op) {
        if (op == null) return ComparisonOperator.NO_COMPARISON;
        return switch (op.toUpperCase(Locale.ROOT)) {
            case "BETWEEN" -> ComparisonOperator.BETWEEN;
            case "NOT_BETWEEN" -> ComparisonOperator.NOT_BETWEEN;
            case "EQUAL" -> ComparisonOperator.EQUAL;
            case "NOT_EQUAL" -> ComparisonOperator.NOT_EQUAL;
            case "GT", "GREATER_THAN" -> ComparisonOperator.GT;
            case "LT", "LESS_THAN" -> ComparisonOperator.LT;
            case "GE", "GREATER_OR_EQUAL" -> ComparisonOperator.GE;
            case "LE", "LESS_OR_EQUAL" -> ComparisonOperator.LE;
            default -> ComparisonOperator.NO_COMPARISON;
        };
    }

    private static void writeXlsxLiteralValue(
            Workbook wb,
            DataFormat df,
            Map<String, CellStyle> formatStyleCache,
            Cell cell,
            CellData cd,
            CellStyle dateStyle,
            CellStyle dateTimeStyle) {
        switch (cd.kind()) {
            case INTEGER, DOUBLE -> {
                double val = cd.rawValue() instanceof Number n ? n.doubleValue() : Double.parseDouble(cd.displayText());
                cell.setCellValue(val);
            }
            case BOOLEAN -> cell.setCellValue(Boolean.TRUE.equals(cd.rawValue()));
            case DATE -> {
                try {
                    LocalDate ld = LocalDate.parse(String.valueOf(cd.rawValue()));
                    cell.setCellValue(ld);
                    cell.setCellStyle(dateStyle);
                } catch (Exception ex) {
                    cell.setCellValue(cd.displayText());
                }
            }
            case DATETIME -> {
                try {
                    LocalDateTime ldt = LocalDateTime.parse(String.valueOf(cd.rawValue()));
                    cell.setCellValue(ldt);
                    cell.setCellStyle(dateTimeStyle);
                } catch (Exception ex) {
                    cell.setCellValue(cd.displayText());
                }
            }
            case ERROR -> {
                if (cd.errorValue() != null) {
                    try {
                        FormulaError fe = FormulaError.forString(cd.errorValue());
                        cell.setCellErrorValue(fe.getCode());
                        return;
                    } catch (Exception ignored) {
                    }
                }
                cell.setCellValue(cd.displayText());
            }
            default -> cell.setCellValue(cd.displayText());
        }
    }

    // ────────────────────────── ODS WRITER ──────────────────────────

    private static void writeOds(WorkbookData workbookData, List<SheetData> sheets, Path target) throws IOException {
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
            byte[] mimeBytes = "application/vnd.oasis.opendocument.spreadsheet".getBytes(StandardCharsets.US_ASCII);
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

            // Write embedded images and rasterized chart snapshots
            Map<SheetImage, String> imagePaths = new LinkedHashMap<>();
            int imgCounter = 1;
            for (SheetData s : sheets) {
                for (SheetImage img : s.images()) {
                    if (img.data() != null && img.data().length > 0) {
                        String ext = img.extension() != null && !img.extension().isBlank() ? img.extension() : "png";
                        String entryName = "Pictures/img_" + (imgCounter++) + "." + ext;
                        imagePaths.put(img, entryName);
                        writeZipBytes(zos, entryName, img.data());
                    }
                }
            }

            writeZipBytes(zos, "META-INF/manifest.xml", buildOdsManifest(imagePaths).getBytes(StandardCharsets.UTF_8));
            writeZipBytes(zos, "meta.xml", buildOdsMeta(workbookData != null ? workbookData.metadata() : null).getBytes(StandardCharsets.UTF_8));
            writeZipBytes(zos, "styles.xml", buildOdsStylesXml().getBytes(StandardCharsets.UTF_8));
            writeZipBytes(zos, "settings.xml", buildOdsSettingsXml(sheets).getBytes(StandardCharsets.UTF_8));
            writeZipBytes(zos, "content.xml", buildOdsContentXml(workbookData, sheets, imagePaths).getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String buildOdsManifest(Map<SheetImage, String> imagePaths) {
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.append("<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.2\">\n");
        sb.append("  <manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.2\" manifest:media-type=\"application/vnd.oasis.opendocument.spreadsheet\"/>\n");
        sb.append("  <manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\n");
        sb.append("  <manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/>\n");
        sb.append("  <manifest:file-entry manifest:full-path=\"settings.xml\" manifest:media-type=\"text/xml\"/>\n");
        sb.append("  <manifest:file-entry manifest:full-path=\"meta.xml\" manifest:media-type=\"text/xml\"/>\n");
        for (Map.Entry<SheetImage, String> e : imagePaths.entrySet()) {
            sb.append("  <manifest:file-entry manifest:full-path=\"").append(xmlAttr(e.getValue()))
                    .append("\" manifest:media-type=\"").append(xmlAttr(e.getKey().mimeType())).append("\"/>\n");
        }
        sb.append("</manifest:manifest>\n");
        return sb.toString();
    }

    private static String buildOdsSettingsXml(List<SheetData> sheets) {
        String activeSheet = sheets.stream().filter(SheetData::active).map(SheetData::name).findFirst()
                .orElse(sheets.isEmpty() ? "Sheet1" : sheets.get(0).name());
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.append("<office:document-settings xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" ")
                .append("xmlns:config=\"urn:oasis:names:tc:opendocument:xmlns:config:1.0\" office:version=\"1.2\">\n");
        sb.append("  <office:settings>\n");
        sb.append("    <config:config-item-set config:name=\"ooo:view-settings\">\n");
        sb.append("      <config:config-item-map-indexed config:name=\"Views\">\n");
        sb.append("        <config:config-item-map-entry>\n");
        sb.append("          <config:config-item config:name=\"ViewId\" config:type=\"string\">view1</config:config-item>\n");
        sb.append("          <config:config-item config:name=\"ActiveTable\" config:type=\"string\">").append(xmlText(activeSheet)).append("</config:config-item>\n");
        sb.append("          <config:config-item-map-named config:name=\"Tables\">\n");
        Set<String> usedNames = new HashSet<>();
        for (SheetData s : sheets) {
            String sName = uniqueOdsSheetName(s.name(), usedNames);
            FreezePaneInfo fp = s.freezePane();
            sb.append("            <config:config-item-map-entry config:name=\"").append(xmlAttr(sName)).append("\">\n");
            if (fp != null && (fp.freezeCols() > 0 || fp.freezeRows() > 0)) {
                sb.append("              <config:config-item config:name=\"HorizontalSplitMode\" config:type=\"short\">")
                        .append(fp.freezeCols() > 0 ? 2 : 0).append("</config:config-item>\n");
                sb.append("              <config:config-item config:name=\"VerticalSplitMode\" config:type=\"short\">")
                        .append(fp.freezeRows() > 0 ? 2 : 0).append("</config:config-item>\n");
                sb.append("              <config:config-item config:name=\"HorizontalSplitPosition\" config:type=\"int\">")
                        .append(fp.freezeCols()).append("</config:config-item>\n");
                sb.append("              <config:config-item config:name=\"VerticalSplitPosition\" config:type=\"int\">")
                        .append(fp.freezeRows()).append("</config:config-item>\n");
                sb.append("              <config:config-item config:name=\"PositionRight\" config:type=\"int\">")
                        .append(fp.freezeCols()).append("</config:config-item>\n");
                sb.append("              <config:config-item config:name=\"PositionBottom\" config:type=\"int\">")
                        .append(fp.freezeRows()).append("</config:config-item>\n");
            }
            sb.append("            </config:config-item-map-entry>\n");
        }
        sb.append("          </config:config-item-map-named>\n");
        sb.append("        </config:config-item-map-entry>\n");
        sb.append("      </config:config-item-map-indexed>\n");
        sb.append("    </config:config-item-set>\n");
        sb.append("  </office:settings>\n");
        sb.append("</office:document-settings>\n");
        return sb.toString();
    }

    private static String buildOdsMeta(WorkbookMetadata metadata) {
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<office:document-meta xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" ")
                .append("xmlns:meta=\"urn:oasis:names:tc:opendocument:xmlns:meta:1.0\" ")
                .append("xmlns:dc=\"http://purl.org/dc/elements/1.1/\" office:version=\"1.2\">\n")
                .append("  <office:meta>\n")
                .append("    <meta:generator>Acklet Spreadsheet Engine</meta:generator>\n");
        if (metadata != null) {
            if (metadata.title() != null && !metadata.title().isBlank()) {
                sb.append("    <dc:title>").append(xmlText(metadata.title())).append("</dc:title>\n");
            }
            if (metadata.author() != null && !metadata.author().isBlank()) {
                sb.append("    <dc:creator>").append(xmlText(metadata.author())).append("</dc:creator>\n");
            }
            if (metadata.subject() != null && !metadata.subject().isBlank()) {
                sb.append("    <dc:subject>").append(xmlText(metadata.subject())).append("</dc:subject>\n");
            }
            if (metadata.description() != null && !metadata.description().isBlank()) {
                sb.append("    <dc:description>").append(xmlText(metadata.description())).append("</dc:description>\n");
            }
            if (metadata.keywords() != null && !metadata.keywords().isBlank()) {
                sb.append("    <meta:keyword>").append(xmlText(metadata.keywords())).append("</meta:keyword>\n");
            }
        }
        sb.append("  </office:meta>\n</office:document-meta>\n");
        return sb.toString();
    }

    private static String buildOdsStylesXml() {
        return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<office:document-styles xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" "
                + "xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" "
                + "xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" office:version=\"1.2\">\n"
                + "  <office:styles>\n"
                + "    <style:default-style style:family=\"table-cell\"><style:text-properties fo:font-family=\"Arial\" fo:font-size=\"10pt\"/></style:default-style>\n"
                + "  </office:styles>\n"
                + "</office:document-styles>\n";
    }

    private static String buildOdsContentXml(
            WorkbookData workbookData,
            List<SheetData> sheets,
            Map<SheetImage, String> imagePaths) {

        boolean plainDelimitedSource = workbookData == null || workbookData.singleSheetDelimited();
        StringBuilder autoStyles = new StringBuilder();
        autoStyles.append("    <style:style style:name=\"ta-visible\" style:family=\"table\"><style:table-properties table:display=\"true\"/></style:style>\n");
        autoStyles.append("    <style:style style:name=\"ta-hidden\" style:family=\"table\"><style:table-properties table:display=\"false\"/></style:style>\n");
        autoStyles.append("    <style:style style:name=\"ce-header\" style:family=\"table-cell\"><style:table-cell-properties fo:background-color=\"#f1f5f9\"/><style:text-properties fo:font-weight=\"bold\"/></style:style>\n");
        autoStyles.append("    <style:style style:name=\"ce-link\" style:family=\"table-cell\"><style:text-properties fo:color=\"#1d4ed8\" style:text-underline-style=\"solid\"/></style:style>\n");

        // Standard ODF data styles for currency, percentage, grouped numbers, and ISO dates
        autoStyles.append("    <number:currency-style style:name=\"N_CURR\"><number:currency-symbol>$</number:currency-symbol><number:number number:decimal-places=\"2\" number:min-integer-digits=\"1\" number:grouping=\"true\"/></number:currency-style>\n");
        autoStyles.append("    <number:percentage-style style:name=\"N_PCT\"><number:number number:decimal-places=\"2\" number:min-integer-digits=\"1\"/><number:text>%</number:text></number:percentage-style>\n");
        autoStyles.append("    <number:number-style style:name=\"N_INT_COMMA\"><number:number number:decimal-places=\"0\" number:min-integer-digits=\"1\" number:grouping=\"true\"/></number:number-style>\n");
        autoStyles.append("    <number:number-style style:name=\"N_DEC_COMMA\"><number:number number:decimal-places=\"2\" number:min-integer-digits=\"1\" number:grouping=\"true\"/></number:number-style>\n");
        autoStyles.append("    <number:date-style style:name=\"N_DATE\"><number:year number:style=\"long\"/><number:text>-</number:text><number:month number:style=\"long\"/><number:text>-</number:text><number:day number:style=\"long\"/></number:date-style>\n");

        Map<String, String> odsCellStyleNames = new LinkedHashMap<>();
        Map<String, String> odsColStyleNames = new LinkedHashMap<>();
        Map<String, String> odsRowStyleNames = new LinkedHashMap<>();
        Map<String, String> odsTableStyleNames = new LinkedHashMap<>();
        Map<String, String> odsCfStyleNames = new LinkedHashMap<>();

        // Pre-allocate automatic styles across sheets and cells
        Set<String> usedNames = new HashSet<>();
        Map<SheetData, String> resolvedSheetNames = new LinkedHashMap<>();
        for (SheetData s : sheets) {
            resolvedSheetNames.put(s, uniqueOdsSheetName(s.name(), usedNames));
        }

        StringBuilder body = new StringBuilder();
        // Track validations & database-ranges across workbook
        List<String> validationsXml = new ArrayList<>();
        List<String> databaseRangesXml = new ArrayList<>();
        int validationCounter = 1;
        int dbRangeCounter = 1;

        for (SheetData sheet : sheets) {
            String sheetName = resolvedSheetNames.get(sheet);
            boolean sheetHidden = sheet.hidden() || sheet.veryHidden();
            boolean sheetRtl = sheet.rightToLeft();
            String tableStyleName;
            if (sheetRtl || (sheet.tabColorHex() != null && !sheet.tabColorHex().isBlank())) {
                String tKey = sheetHidden + "|" + sheetRtl + "|" + (sheet.tabColorHex() == null ? "" : sheet.tabColorHex());
                tableStyleName = odsTableStyleNames.computeIfAbsent(tKey, k -> {
                    String name = "ta_" + (odsTableStyleNames.size() + 1);
                    autoStyles.append("    <style:style style:name=\"").append(name)
                            .append("\" style:family=\"table\"><style:table-properties table:display=\"")
                            .append(sheetHidden ? "false" : "true").append("\"");
                    if (sheetRtl) {
                        autoStyles.append(" style:writing-mode=\"rl-tb\"");
                    }
                    if (sheet.tabColorHex() != null && !sheet.tabColorHex().isBlank()) {
                        autoStyles.append(" table:tab-color=\"").append(xmlAttr(sheet.tabColorHex())).append("\"");
                    }
                    autoStyles.append("/></style:style>\n");
                    return name;
                });
            } else {
                tableStyleName = sheetHidden ? "ta-hidden" : "ta-visible";
            }

            if (sheet.autoFilterRange() != null && !sheet.autoFilterRange().isBlank()) {
                String afOdf = normalizeSheetRangeForOds(sheetName, sheet.autoFilterRange());
                databaseRangesXml.add("      <table:database-range table:name=\"Filter_" + (dbRangeCounter++)
                        + "\" table:target-range-address=\"" + xmlAttr(afOdf)
                        + "\" table:display-filter-buttons=\"true\"/>\n");
            }

            // Build per-cell validation mapping for this sheet
            Map<String, String> cellValidationNames = new HashMap<>();
            if (sheet.dataValidations() != null) {
                for (DataValidationInfo dv : sheet.dataValidations()) {
                    String valName = "val_" + (validationCounter++);
                    validationsXml.add(buildOdsValidationXml(valName, sheetName, dv));
                    if (dv.ranges() != null) {
                        for (String rng : dv.ranges()) {
                            markCellsInRange(rng, valName, cellValidationNames);
                        }
                    }
                }
            }

            // Register conditional formatting automatic styles
            if (sheet.conditionalFormattings() != null) {
                for (ConditionalFormattingRuleInfo cf : sheet.conditionalFormattings()) {
                    String cfKey = (cf.bgColorHex() == null ? "" : cf.bgColorHex()) + "|"
                            + (cf.fontColorHex() == null ? "" : cf.fontColorHex()) + "|"
                            + cf.bold() + "|" + cf.italic();
                    odsCfStyleNames.computeIfAbsent(cfKey, k -> {
                        String sName = "ce_cf_" + (odsCfStyleNames.size() + 1);
                        autoStyles.append("    <style:style style:name=\"").append(sName)
                                .append("\" style:family=\"table-cell\">");
                        if (cf.bgColorHex() != null && !cf.bgColorHex().isBlank()) {
                            autoStyles.append("<style:table-cell-properties fo:background-color=\"")
                                    .append(xmlAttr(cf.bgColorHex())).append("\"/>");
                        }
                        if ((cf.fontColorHex() != null && !cf.fontColorHex().isBlank()) || cf.bold() || cf.italic()) {
                            autoStyles.append("<style:text-properties");
                            if (cf.fontColorHex() != null && !cf.fontColorHex().isBlank()) {
                                autoStyles.append(" fo:color=\"").append(xmlAttr(cf.fontColorHex())).append("\"");
                            }
                            if (cf.bold()) autoStyles.append(" fo:font-weight=\"bold\"");
                            if (cf.italic()) autoStyles.append(" fo:font-style=\"italic\"");
                            autoStyles.append("/>");
                        }
                        autoStyles.append("</style:style>\n");
                        return sName;
                    });
                }
            }

            body.append("    <table:table table:name=\"").append(xmlAttr(sheetName))
                    .append("\" table:style-name=\"").append(tableStyleName).append("\"");
            if (sheet.printSettings() != null && sheet.printSettings().printAreaFormula() != null
                    && !sheet.printSettings().printAreaFormula().isBlank()) {
                body.append(" table:print-ranges=\"").append(xmlAttr(normalizeSheetRangeForOds(
                        sheetName, sheet.printSettings().printAreaFormula()))).append("\"");
            }
            body.append(">\n");

            Map<String, List<SheetImage>> imagesByCell = new HashMap<>();
            int maxImageRowIdx = -1;
            int maxCols = Math.max(1, sheet.maxColumnCount());
            for (SheetImage img : sheet.images()) {
                int r1 = Math.max(0, img.row1());
                int c1 = Math.max(0, img.col1());
                imagesByCell.computeIfAbsent(r1 + ":" + c1, k -> new ArrayList<>()).add(img);
                if (r1 > maxImageRowIdx) maxImageRowIdx = r1;
                if (c1 + 1 > maxCols) maxCols = c1 + 1;
            }

            for (int c = 0; c < maxCols; c++) {
                int px = sheet.columnWidthsPx() != null && c < sheet.columnWidthsPx().size()
                        ? sheet.columnWidthsPx().get(c) : 0;
                boolean colHidden = sheet.isColumnHidden(c);
                double widthCm = px > 0 ? Math.max(0.8, Math.round((px * 0.026458d) * 100.0) / 100.0) : 2.26;
                String cKey = widthCm + "|" + colHidden;
                String colStyle = odsColStyleNames.computeIfAbsent(cKey, k -> {
                    String sName = "co_" + (odsColStyleNames.size() + 1);
                    autoStyles.append("    <style:style style:name=\"").append(sName)
                            .append("\" style:family=\"table-column\"><style:table-column-properties style:column-width=\"")
                            .append(String.format(Locale.US, "%.2fcm", widthCm)).append("\"/></style:style>\n");
                    return sName;
                });
                body.append("      <table:table-column table:style-name=\"").append(colStyle).append("\"");
                if (colHidden) {
                    body.append(" table:visibility=\"collapse\"");
                }
                body.append("/>\n");
            }

            // Track covered cells for merged spans
            Set<String> covered = new HashSet<>();
            Map<String, MergedRegion> mergeStart = new HashMap<>();
            for (MergedRegion mr : sheet.mergedRegions()) {
                mergeStart.put(mr.firstRow() + ":" + mr.firstCol(), mr);
                for (int r = mr.firstRow(); r <= mr.lastRow(); r++) {
                    for (int c = mr.firstCol(); c <= mr.lastCol(); c++) {
                        if (r != mr.firstRow() || c != mr.firstCol()) {
                            covered.add(r + ":" + c);
                        }
                    }
                }
            }

            int lastDataRowIdx = sheet.rows().isEmpty() ? -1 : sheet.rows().get(sheet.rows().size() - 1).rowIndex();
            int lastRowIdx = Math.max(lastDataRowIdx, maxImageRowIdx);
            Map<Integer, RowData> rowByIdx = new HashMap<>();
            for (RowData r : sheet.rows()) {
                rowByIdx.put(r.rowIndex(), r);
            }
            boolean hasHeader = plainDelimitedSource && !sheet.rows().isEmpty()
                    && SpreadsheetWorkbook.looksLikeHeaderRow(sheet.rows().get(0));

            for (int rIdx = 0; rIdx <= lastRowIdx; rIdx++) {
                RowData rd = rowByIdx.get(rIdx);
                boolean rowHidden = rd != null && rd.hidden();
                float rowHeightPt = rd != null ? rd.heightPt() : 0f;
                body.append("      <table:table-row");
                if (rowHeightPt > 0f) {
                    String rKey = String.format(Locale.US, "%.1f", rowHeightPt);
                    String rStyle = odsRowStyleNames.computeIfAbsent(rKey, k -> {
                        String sName = "ro_" + (odsRowStyleNames.size() + 1);
                        autoStyles.append("    <style:style style:name=\"").append(sName)
                                .append("\" style:family=\"table-row\"><style:table-row-properties style:row-height=\"")
                                .append(rKey).append("pt\"/></style:style>\n");
                        return sName;
                    });
                    body.append(" table:style-name=\"").append(rStyle).append("\"");
                }
                if (rowHidden) {
                    body.append(" table:visibility=\"collapse\"");
                }
                body.append(">\n");
                boolean isHeader = hasHeader && rIdx == sheet.rows().get(0).rowIndex();

                for (int cIdx = 0; cIdx < maxCols; cIdx++) {
                    String coord = rIdx + ":" + cIdx;
                    if (covered.contains(coord)) {
                        body.append("        <table:covered-table-cell/>\n");
                        continue;
                    }
                    MergedRegion mr = mergeStart.get(coord);
                    CellData cd = rd != null ? rd.cellAt(cIdx) : null;
                    List<SheetImage> cellImages = imagesByCell.get(coord);
                    String validationName = cellValidationNames.get(coord);
                    String cellStyleName = resolveOdsCellStyle(cd, isHeader, autoStyles, odsCellStyleNames);
                    appendOdsCellXml(body, cd, cellStyleName, validationName, mr, cellImages, imagePaths);
                }
                body.append("      </table:table-row>\n");
            }

            if (sheet.conditionalFormattings() != null && !sheet.conditionalFormattings().isEmpty()) {
                body.append("      <calcext:conditional-formats>\n");
                for (ConditionalFormattingRuleInfo cf : sheet.conditionalFormattings()) {
                    String cfKey = (cf.bgColorHex() == null ? "" : cf.bgColorHex()) + "|"
                            + (cf.fontColorHex() == null ? "" : cf.fontColorHex()) + "|"
                            + cf.bold() + "|" + cf.italic();
                    String applyStyle = odsCfStyleNames.getOrDefault(cfKey, "ce-header");
                    StringBuilder rangeAttr = new StringBuilder();
                    if (cf.ranges() != null) {
                        for (String r : cf.ranges()) {
                            if (rangeAttr.length() > 0) rangeAttr.append(' ');
                            rangeAttr.append(normalizeSheetRangeForOds(sheetName, r));
                        }
                    }
                    String cond = buildOdsConditionExpression(cf);
                    if (rangeAttr.length() > 0 && cond != null) {
                        String baseCell = resolveOdsBaseCellAddress(sheetName, cf.ranges().get(0));
                        body.append("        <calcext:conditional-format calcext:target-range-address=\"")
                                .append(xmlAttr(rangeAttr.toString())).append("\">\n")
                                .append("          <calcext:condition calcext:apply-style-name=\"")
                                .append(xmlAttr(applyStyle)).append("\" calcext:value=\"")
                                .append(xmlAttr(cond)).append("\" calcext:base-cell-address=\"")
                                .append(xmlAttr(baseCell)).append("\"/>\n")
                                .append("        </calcext:conditional-format>\n");
                    }
                }
                body.append("      </calcext:conditional-formats>\n");
            }

            body.append("    </table:table>\n");
        }

        // User named ranges (skip Excel internal _xlnm._FilterDatabase since AutoFilter emits <table:database-range>)
        if (workbookData != null && workbookData.namedRanges() != null && !workbookData.namedRanges().isEmpty()) {
            List<String> namedRangeXml = new ArrayList<>();
            for (NamedRangeInfo nr : workbookData.namedRanges()) {
                if (nr.refersToFormula() == null || isExcelBuiltInName(nr.name())) {
                    continue;
                }
                String odfRange = SpreadsheetFormulaHelper.toOdsRangeAddress(nr.refersToFormula());
                if (!odfRange.isBlank()) {
                    namedRangeXml.add("      <table:named-range table:name=\"" + xmlAttr(nr.name())
                            + "\" table:cell-range-address=\"" + xmlAttr(odfRange) + "\"/>\n");
                }
            }
            if (!namedRangeXml.isEmpty()) {
                body.append("    <table:named-expressions>\n");
                for (String x : namedRangeXml) {
                    body.append(x);
                }
                body.append("    </table:named-expressions>\n");
            }
        }

        if (!databaseRangesXml.isEmpty()) {
            body.append("    <table:database-ranges>\n");
            for (String dbXml : databaseRangesXml) {
                body.append(dbXml);
            }
            body.append("    </table:database-ranges>\n");
        }

        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.append("<office:document-content ");
        sb.append("xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" ");
        sb.append("xmlns:of=\"urn:oasis:names:tc:opendocument:xmlns:of:1.2\" ");
        sb.append("xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" ");
        sb.append("xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" ");
        sb.append("xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" ");
        sb.append("xmlns:draw=\"urn:oasis:names:tc:opendocument:xmlns:drawing:1.0\" ");
        sb.append("xmlns:xlink=\"http://www.w3.org/1999/xlink\" ");
        sb.append("xmlns:svg=\"urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0\" ");
        sb.append("xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" ");
        sb.append("xmlns:number=\"urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0\" ");
        sb.append("xmlns:dc=\"http://purl.org/dc/elements/1.1/\" ");
        sb.append("xmlns:calcext=\"urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0\" office:version=\"1.2\">\n");
        sb.append("  <office:automatic-styles>\n").append(autoStyles).append("  </office:automatic-styles>\n");
        sb.append("  <office:body><office:spreadsheet>\n");
        if (workbookData != null && workbookData.date1904()) {
            sb.append("    <table:calculation-settings><table:null-date table:date-value=\"1904-01-01\"/></table:calculation-settings>\n");
        }
        if (!validationsXml.isEmpty()) {
            sb.append("    <table:content-validations>\n");
            for (String v : validationsXml) {
                sb.append(v);
            }
            sb.append("    </table:content-validations>\n");
        }
        sb.append(body);
        sb.append("  </office:spreadsheet></office:body>\n");
        sb.append("</office:document-content>\n");
        return sb.toString();
    }

    private static String resolveOdsCellStyle(
            CellData cd,
            boolean isHeader,
            StringBuilder autoStyles,
            Map<String, String> odsCellStyleNames) {

        CellStyleInfo st = cd != null ? cd.style() : null;
        boolean hasLink = cd != null && cd.hyperlink() != null && cd.hyperlink().isPresent();
        String dataStyle = null;
        if (cd != null && cd.numberFormat() != null) {
            String nf = cd.numberFormat();
            if (nf.contains("%")) {
                dataStyle = "N_PCT";
            } else if (nf.contains("$") || nf.contains("€") || nf.contains("£") || nf.contains("₹")) {
                dataStyle = "N_CURR";
            } else if (cd.kind() == CellKind.DATE || cd.kind() == CellKind.DATETIME) {
                dataStyle = "N_DATE";
            } else if (nf.contains(",") && nf.contains(".")) {
                dataStyle = "N_DEC_COMMA";
            } else if (nf.contains(",")) {
                dataStyle = "N_INT_COMMA";
            }
        }

        if (st == null || !st.hasVisualStyling()) {
            if (dataStyle == null) {
                if (isHeader) return "ce-header";
                if (hasLink) return "ce-link";
                return null;
            }
        }

        String bg = st != null && st.bgColorHex() != null ? st.bgColorHex() : (isHeader ? "#f1f5f9" : "");
        String fg = st != null && st.fontColorHex() != null ? st.fontColorHex() : (hasLink ? "#1d4ed8" : "");
        boolean bold = (st != null && st.bold()) || isHeader || (cd != null && cd.bold());
        boolean italic = st != null && st.italic();
        boolean underline = (st != null && st.underline()) || hasLink;
        boolean strike = st != null && st.strikeout();
        String fontName = st != null && st.fontName() != null ? st.fontName() : "";
        double fontSizePt = st != null ? st.fontSizePt() : 0d;
        String hAlign = st != null && st.hAlign() != null ? st.hAlign() : "";
        String vAlign = st != null && st.vAlign() != null ? st.vAlign() : "";
        boolean wrap = st != null && st.wrapText();
        int rot = st != null ? st.rotationDeg() : 0;
        String bTop = odsBorderValue(st != null ? st.borderTop() : null);
        String bRight = odsBorderValue(st != null ? st.borderRight() : null);
        String bBottom = odsBorderValue(st != null ? st.borderBottom() : null);
        String bLeft = odsBorderValue(st != null ? st.borderLeft() : null);

        String key = bg + "|" + fg + "|" + bold + "|" + italic + "|" + underline + "|" + strike + "|"
                + fontName + "|" + fontSizePt + "|" + hAlign + "|" + vAlign + "|" + wrap + "|" + rot + "|"
                + bTop + "|" + bRight + "|" + bBottom + "|" + bLeft + "|" + (dataStyle == null ? "" : dataStyle);

        final String resolvedDataStyle = dataStyle;
        return odsCellStyleNames.computeIfAbsent(key, k -> {
            String name = "ce_" + (odsCellStyleNames.size() + 1);
            autoStyles.append("    <style:style style:name=\"").append(name).append("\" style:family=\"table-cell\"");
            if (resolvedDataStyle != null) {
                autoStyles.append(" style:data-style-name=\"").append(resolvedDataStyle).append("\"");
            }
            autoStyles.append(">");
            boolean needCellProps = !bg.isEmpty() || !vAlign.isEmpty() || wrap || rot != 0
                    || bTop != null || bRight != null || bBottom != null || bLeft != null
                    || !hAlign.isEmpty();
            if (needCellProps) {
                autoStyles.append("<style:table-cell-properties");
                if (!bg.isEmpty()) autoStyles.append(" fo:background-color=\"").append(xmlAttr(bg)).append("\"");
                if (wrap) autoStyles.append(" fo:wrap-option=\"wrap\"");
                if (!hAlign.isEmpty()) autoStyles.append(" style:text-align-source=\"fix\"");
                if ("TOP".equalsIgnoreCase(vAlign)) autoStyles.append(" style:vertical-align=\"top\"");
                else if ("CENTER".equalsIgnoreCase(vAlign)) autoStyles.append(" style:vertical-align=\"middle\"");
                else if ("BOTTOM".equalsIgnoreCase(vAlign)) autoStyles.append(" style:vertical-align=\"bottom\"");
                if (rot != 0) autoStyles.append(" style:rotation-angle=\"").append(rot).append("\"");
                if (bTop != null) autoStyles.append(" fo:border-top=\"").append(xmlAttr(bTop)).append("\"");
                if (bRight != null) autoStyles.append(" fo:border-right=\"").append(xmlAttr(bRight)).append("\"");
                if (bBottom != null) autoStyles.append(" fo:border-bottom=\"").append(xmlAttr(bBottom)).append("\"");
                if (bLeft != null) autoStyles.append(" fo:border-left=\"").append(xmlAttr(bLeft)).append("\"");
                autoStyles.append("/>");
            }
            if (!hAlign.isEmpty() && !"GENERAL".equalsIgnoreCase(hAlign)) {
                String foAlign = switch (hAlign.toUpperCase(Locale.ROOT)) {
                    case "CENTER" -> "center";
                    case "RIGHT" -> "end";
                    case "JUSTIFY" -> "justify";
                    default -> "start";
                };
                autoStyles.append("<style:paragraph-properties fo:text-align=\"").append(foAlign).append("\"/>");
            }
            boolean needTextProps = bold || italic || underline || strike || !fg.isEmpty()
                    || !fontName.isEmpty() || fontSizePt > 0d;
            if (needTextProps) {
                autoStyles.append("<style:text-properties");
                if (!fontName.isEmpty()) autoStyles.append(" fo:font-family=\"").append(xmlAttr(fontName)).append("\"");
                if (fontSizePt > 0d) autoStyles.append(" fo:font-size=\"").append(String.format(Locale.US, "%.1fpt", fontSizePt)).append("\"");
                if (bold) autoStyles.append(" fo:font-weight=\"bold\"");
                if (italic) autoStyles.append(" fo:font-style=\"italic\"");
                if (underline) autoStyles.append(" style:text-underline-style=\"solid\"");
                if (strike) autoStyles.append(" style:text-line-through-style=\"solid\"");
                if (!fg.isEmpty()) autoStyles.append(" fo:color=\"").append(xmlAttr(fg)).append("\"");
                autoStyles.append("/>");
            }
            autoStyles.append("</style:style>\n");
            return name;
        });
    }

    private static String odsBorderValue(BorderSide side) {
        if (side == null || side.style() == null || "NONE".equalsIgnoreCase(side.style())) {
            return null;
        }
        String width = switch (side.style().toUpperCase(Locale.ROOT)) {
            case "THICK" -> "2pt";
            case "MEDIUM" -> "1.25pt";
            default -> "0.75pt";
        };
        String style = switch (side.style().toUpperCase(Locale.ROOT)) {
            case "DASHED", "MEDIUM_DASHED" -> "dashed";
            case "DOTTED" -> "dotted";
            case "DOUBLE" -> "double";
            default -> "solid";
        };
        String color = side.colorHex() != null && !side.colorHex().isBlank() ? side.colorHex() : "#000000";
        return width + " " + style + " " + color;
    }

    private static String buildOdsValidationXml(String name, String sheetName, DataValidationInfo dv) {
        StringBuilder sb = new StringBuilder();
        sb.append("      <table:content-validation table:name=\"").append(xmlAttr(name)).append("\"");
        String cond = null;
        if ("LIST".equalsIgnoreCase(dv.validationType())) {
            if (dv.explicitListValues() != null && !dv.explicitListValues().isEmpty()) {
                String joined = dv.explicitListValues().stream()
                        .map(v -> "\"" + v.replace("\"", "\"\"") + "\"")
                        .reduce((a, b) -> a + ";" + b).orElse("");
                cond = "of:cell-content-is-in-list(" + joined + ")";
            } else if (dv.formula1() != null && !dv.formula1().isBlank()) {
                cond = "of:cell-content-is-in-list(" + normalizeFormulaForOds(dv.formula1()) + ")";
            }
        } else if (dv.formula1() != null && !dv.formula1().isBlank()) {
            cond = "of:cell-content()";
            if ("GREATER_THAN".equalsIgnoreCase(dv.operator())) cond += ">" + dv.formula1();
            else if ("LESS_THAN".equalsIgnoreCase(dv.operator())) cond += "<" + dv.formula1();
            else if ("GREATER_OR_EQUAL".equalsIgnoreCase(dv.operator())) cond += ">=" + dv.formula1();
            else if ("LESS_OR_EQUAL".equalsIgnoreCase(dv.operator())) cond += "<=" + dv.formula1();
            else if ("BETWEEN".equalsIgnoreCase(dv.operator()) && dv.formula2() != null) {
                cond = "of:cell-content-is-between(" + dv.formula1() + "," + dv.formula2() + ")";
            } else {
                cond += ">=" + dv.formula1();
            }
        }
        if (cond != null) {
            sb.append(" table:condition=\"").append(xmlAttr(cond)).append("\"");
        }
        sb.append(" table:base-cell-address=\"").append(xmlAttr(sheetName + ".A1")).append("\"");
        sb.append(">");
        if (dv.showPromptBox() && ((dv.promptTitle() != null && !dv.promptTitle().isBlank())
                || (dv.promptText() != null && !dv.promptText().isBlank()))) {
            sb.append("<table:help-message table:display=\"true\"");
            if (dv.promptTitle() != null) sb.append(" table:title=\"").append(xmlAttr(dv.promptTitle())).append("\"");
            sb.append(">");
            if (dv.promptText() != null) sb.append("<text:p>").append(xmlText(dv.promptText())).append("</text:p>");
            sb.append("</table:help-message>");
        }
        if (dv.showErrorBox()) {
            sb.append("<table:error-message table:display=\"true\" table:message-type=\"")
                    .append("WARNING".equalsIgnoreCase(dv.errorStyle()) ? "warning"
                            : ("INFO".equalsIgnoreCase(dv.errorStyle()) ? "information" : "stop"))
                    .append("\"");
            if (dv.errorTitle() != null) sb.append(" table:title=\"").append(xmlAttr(dv.errorTitle())).append("\"");
            sb.append(">");
            if (dv.errorText() != null) sb.append("<text:p>").append(xmlText(dv.errorText())).append("</text:p>");
            sb.append("</table:error-message>");
        }
        sb.append("</table:content-validation>\n");
        return sb.toString();
    }

    private static void markCellsInRange(String rangeA1, String validationName, Map<String, String> out) {
        if (rangeA1 == null || rangeA1.isBlank()) return;
        try {
            CellRangeAddress cra = CellRangeAddress.valueOf(rangeA1);
            int maxR = Math.min(cra.getLastRow(), cra.getFirstRow() + 2000);
            int maxC = Math.min(cra.getLastColumn(), cra.getFirstColumn() + 100);
            for (int r = cra.getFirstRow(); r <= maxR; r++) {
                for (int c = cra.getFirstColumn(); c <= maxC; c++) {
                    out.putIfAbsent(r + ":" + c, validationName);
                }
            }
        } catch (IllegalArgumentException ignored) {
        }
    }

    private static String resolveOdsBaseCellAddress(String sheetName, String firstExcelRange) {
        String sPrefix = sheetName.matches("[\\p{L}\\p{N}_]+")
                ? sheetName
                : ("'" + sheetName.replace("'", "''") + "'");
        if (firstExcelRange == null || firstExcelRange.isBlank()) {
            return sPrefix + ".A1";
        }
        String token = firstExcelRange.trim();
        int bang = token.lastIndexOf('!');
        if (bang >= 0) {
            token = token.substring(bang + 1);
        }
        int colon = token.indexOf(':');
        if (colon >= 0) {
            token = token.substring(0, colon);
        }
        String cleanCell = token.replace("$", "").trim();
        return sPrefix + "." + (cleanCell.isEmpty() ? "A1" : cleanCell);
    }

    private static String normalizeSheetRangeForOds(String sheetName, String excelRange) {
        if (excelRange == null) return "";
        String r = excelRange.trim();
        String sPrefix = sheetName.matches("[\\p{L}\\p{N}_]+")
                ? sheetName
                : ("'" + sheetName.replace("'", "''") + "'");
        if (r.contains(":")) {
            String[] parts = r.split(":");
            return sPrefix + "." + parts[0].replace("$", "") + ":" + sPrefix + "." + parts[1].replace("$", "");
        }
        return sPrefix + "." + r.replace("$", "");
    }

    private static String buildOdsConditionExpression(ConditionalFormattingRuleInfo cf) {
        if ("FORMULA_IS".equalsIgnoreCase(cf.ruleType()) && cf.formula1() != null) {
            return "formula-is(" + normalizeFormulaForOds(cf.formula1()) + ")";
        }
        if (cf.formula1() == null || cf.formula1().isBlank()) return null;
        String f1 = SpreadsheetFormulaHelper.toOpenFormula(cf.formula1());
        String f2 = cf.formula2() != null ? SpreadsheetFormulaHelper.toOpenFormula(cf.formula2()) : null;
        String op = cf.comparisonOperator() == null ? "" : cf.comparisonOperator().toUpperCase(Locale.ROOT);
        return switch (op) {
            case "GREATER_THAN", "GT" -> "cell-content()>" + f1;
            case "GREATER_OR_EQUAL", "GE" -> "cell-content()>=" + f1;
            case "LESS_THAN", "LT" -> "cell-content()<" + f1;
            case "LESS_OR_EQUAL", "LE" -> "cell-content()<=" + f1;
            case "EQUAL" -> "cell-content()=" + f1;
            case "NOT_EQUAL" -> "cell-content()!=" + f1;
            case "BETWEEN" -> f2 != null ? "cell-content-is-between(" + f1 + ";" + f2 + ")" : null;
            case "NOT_BETWEEN" -> f2 != null ? "cell-content-is-not-between(" + f1 + ";" + f2 + ")" : null;
            default -> "cell-content()=" + f1;
        };
    }

    private static void appendOdsCellXml(
            StringBuilder sb,
            CellData cd,
            String styleName,
            String validationName,
            MergedRegion mr,
            List<SheetImage> cellImages,
            Map<SheetImage, String> imagePaths) {

        sb.append("        <table:table-cell");
        if (styleName != null) {
            sb.append(" table:style-name=\"").append(xmlAttr(styleName)).append("\"");
        }
        if (validationName != null) {
            sb.append(" table:content-validation-name=\"").append(xmlAttr(validationName)).append("\"");
        }
        if (mr != null) {
            if (mr.colSpan() > 1) {
                sb.append(" table:number-columns-spanned=\"").append(mr.colSpan()).append("\"");
            }
            if (mr.rowSpan() > 1) {
                sb.append(" table:number-rows-spanned=\"").append(mr.rowSpan()).append("\"");
            }
        }
        if (cd != null && cd.hasFormula()) {
            sb.append(" table:formula=\"of:=").append(xmlAttr(normalizeFormulaForOds(cd.formula()))).append("\"");
        }

        if (cd != null && !cd.isValueEmpty()) {
            switch (cd.kind()) {
                case INTEGER, DOUBLE -> {
                    String type = cd.numberFormat() != null && cd.numberFormat().contains("%")
                            ? "percentage"
                            : (cd.numberFormat() != null && (cd.numberFormat().contains("$")
                            || cd.numberFormat().contains("€") || cd.numberFormat().contains("£") || cd.numberFormat().contains("₹"))
                            ? "currency" : "float");
                    sb.append(" office:value-type=\"").append(type).append("\" office:value=\"")
                            .append(xmlAttr(String.valueOf(cd.rawValue()))).append("\"");
                }
                case BOOLEAN -> sb.append(" office:value-type=\"boolean\" office:boolean-value=\"")
                        .append(Boolean.TRUE.equals(cd.rawValue()) ? "true" : "false").append("\"");
                case DATE, DATETIME -> sb.append(" office:value-type=\"date\" office:date-value=\"")
                        .append(xmlAttr(String.valueOf(cd.rawValue()))).append("\"");
                default -> {
                    sb.append(" office:value-type=\"string\"");
                    if (cd.hasFormula()) {
                        sb.append(" office:string-value=\"").append(xmlAttr(cd.displayText())).append("\"");
                    }
                }
            }
        }

        boolean hasComment = cd != null && cd.commentText() != null && !cd.commentText().isBlank();
        boolean hasValueText = cd != null && !cd.isValueEmpty();
        boolean hasContent = hasValueText || hasComment || (cellImages != null && !cellImages.isEmpty());
        if (!hasContent) {
            sb.append("/>\n");
            return;
        }
        sb.append(">");

        if (hasValueText) {
            String display = cd.displayText();
            if (cd.hyperlink() != null && cd.hyperlink().isPresent()) {
                String href = cd.hyperlink().target();
                if (cd.hyperlink().kind() == HyperlinkKind.DOCUMENT && !href.startsWith("#")) {
                    href = "#" + href.replace("!", ".");
                }
                sb.append("<text:p><text:a xlink:type=\"simple\" xlink:href=\"")
                        .append(xmlAttr(href)).append("\">")
                        .append(xmlText(display)).append("</text:a></text:p>");
            } else {
                String[] lines = display.split("\\r?\\n", -1);
                for (String line : lines) {
                    sb.append("<text:p>").append(xmlText(line)).append("</text:p>");
                }
            }
        }
        if (hasComment) {
            sb.append("<office:annotation>");
            if (cd.commentAuthor() != null && !cd.commentAuthor().isBlank()) {
                sb.append("<dc:creator>").append(xmlText(cd.commentAuthor())).append("</dc:creator>");
            }
            sb.append("<text:p>").append(xmlText(cd.commentText())).append("</text:p></office:annotation>");
        }
        if (cellImages != null) {
            for (SheetImage img : cellImages) {
                String path = imagePaths.get(img);
                if (path != null) {
                    int spanC = Math.max(1, img.col2() - img.col1());
                    int spanR = Math.max(1, img.row2() - img.row1());
                    double wCm = img.fromChart() ? Math.max(12.0, spanC * 2.4) : Math.max(2.6, Math.min(20.0, spanC * 2.2));
                    double hCm = img.fromChart() ? Math.max(7.5, spanR * 0.65) : Math.max(1.8, Math.min(14.0, spanR * 0.65));
                    sb.append("<draw:frame svg:width=\"").append(String.format(Locale.US, "%.1fcm", wCm))
                            .append("\" svg:height=\"").append(String.format(Locale.US, "%.1fcm", hCm)).append("\"");
                    if (img.title() != null && !img.title().isBlank()) {
                        sb.append(" draw:name=\"").append(xmlAttr(img.title())).append("\"");
                    }
                    sb.append("><draw:image xlink:href=\"")
                            .append(xmlAttr(path))
                            .append("\" xlink:type=\"simple\" xlink:show=\"embed\" xlink:actuate=\"onLoad\"/></draw:frame>");
                }
            }
        }
        sb.append("</table:table-cell>\n");
    }

    // ────────────────────────── CSV / TSV WRITER ──────────────────────────

    private static void writeDelimited(
            List<SheetData> sheets,
            Path target,
            String fmt,
            ConversionOptions options) throws IOException {

        char delimiter = "tsv".equals(fmt) ? '\t' : ',';
        boolean sanitizeFormulas = options == null || options.isSanitizeFormulas();
        String multiMode = options != null && options.getMultiSheetMode() != null
                ? options.getMultiSheetMode().trim().toLowerCase(Locale.ROOT)
                : "zip";

        if (sheets.size() > 1 && !"single".equals(multiMode)) {
            Set<String> usedFilenames = new HashSet<>();
            try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
                for (SheetData s : sheets) {
                    String baseName = s.name().replaceAll("[^A-Za-z0-9._-]+", "_");
                    if (baseName.isBlank()) {
                        baseName = "sheet_" + (s.index() + 1);
                    }
                    String candidate = baseName + "." + fmt;
                    int suffix = 2;
                    while (!usedFilenames.add(candidate.toLowerCase(Locale.ROOT))) {
                        candidate = baseName + "_" + (suffix++) + "." + fmt;
                    }
                    byte[] payload = renderDelimitedBytes(s, delimiter, sanitizeFormulas);
                    writeZipBytes(zos, candidate, payload);
                }
            }
            return;
        }

        byte[] payload = renderDelimitedBytes(sheets.get(0), delimiter, sanitizeFormulas);
        Files.write(target, payload);
    }

    private static byte[] renderDelimitedBytes(SheetData sheet, char delimiter, boolean sanitizeFormulas) {
        StringBuilder sb = new StringBuilder();
        int maxCols = sheet.maxColumnCount();
        int expectedRow = sheet.rows().isEmpty() ? 0 : Math.min(sheet.rows().get(0).rowIndex(), 10);
        for (RowData r : sheet.rows()) {
            int gap = r.rowIndex() - expectedRow;
            if (gap > 0 && gap <= 50) {
                for (int g = 0; g < gap; g++) {
                    for (int c = 1; c < maxCols; c++) {
                        sb.append(delimiter);
                    }
                    sb.append('\n');
                }
            }
            for (int c = 0; c < maxCols; c++) {
                if (c > 0) {
                    sb.append(delimiter);
                }
                CellData cd = r.cellAt(c);
                String val = cd != null ? formatDelimitedCellValue(cd, sanitizeFormulas) : "";
                sb.append(escapeDelimitedField(val, delimiter));
            }
            sb.append('\n');
            expectedRow = r.rowIndex() + 1;
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static String formatDelimitedCellValue(CellData cd, boolean sanitizeFormulas) {
        if (cd.isEmpty()) {
            return "";
        }
        String text = cd.displayText();
        if (cd.hyperlink() != null && cd.hyperlink().isPresent()) {
            String target = cd.hyperlink().target().trim();
            String bareTarget = target.toLowerCase(Locale.ROOT).startsWith("mailto:")
                    ? target.substring(7).trim()
                    : target;
            boolean alreadyShown = !bareTarget.isEmpty()
                    && text.toLowerCase(Locale.ROOT).contains(bareTarget.toLowerCase(Locale.ROOT));
            if (!target.isEmpty() && !alreadyShown) {
                if (cd.hyperlink().kind() == HyperlinkKind.URL || cd.hyperlink().kind() == HyperlinkKind.EMAIL) {
                    text = text.isBlank() ? target : (text + " (" + target + ")");
                }
            }
        }
        if (sanitizeFormulas && cd.kind() == CellKind.STRING && isFormulaInjectionCandidate(text)) {
            return "'" + text;
        }
        return text;
    }

    private static boolean isFormulaInjectionCandidate(String value) {
        if (value == null || value.isEmpty()) {
            return false;
        }
        char first = value.charAt(0);
        return first == '=' || first == '+' || first == '-' || first == '@';
    }

    private static String escapeDelimitedField(String value, char delimiter) {
        if (value == null) {
            return "";
        }
        boolean needsQuotes = value.indexOf(delimiter) >= 0
                || value.indexOf('"') >= 0
                || value.indexOf('\n') >= 0
                || value.indexOf('\r') >= 0;
        if (!needsQuotes) {
            return value;
        }
        return '"' + value.replace("\"", "\"\"") + '"';
    }

    // ────────────────────────── JSON / YAML / XML WRITERS ──────────────────────────

    private static void writeJson(
            WorkbookData workbook,
            List<SheetData> sheets,
            Path target,
            ConversionOptions options) throws IOException {
        boolean compact = options != null && "compact".equalsIgnoreCase(options.getIndentation());
        ObjectMapper mapper = compact ? COMPACT_JSON_MAPPER : JSON_MAPPER;

        if (workbook.singleSheetDelimited() && sheets.size() == 1) {
            // Backward-compatible array of typed row objects for CSV/TSV -> JSON
            List<Map<String, Object>> records = sheetToTypedRecords(sheets.get(0));
            mapper.writeValue(target.toFile(), records);
            return;
        }
        Map<String, Object> doc = buildStructuredWorkbookTree(workbook, sheets);
        mapper.writeValue(target.toFile(), doc);
    }

    private static void writeYaml(
            WorkbookData workbook,
            List<SheetData> sheets,
            Path target) throws IOException {
        if (workbook.singleSheetDelimited() && sheets.size() == 1) {
            List<Map<String, Object>> records = sheetToTypedRecords(sheets.get(0));
            YAML_MAPPER.writeValue(target.toFile(), records);
            return;
        }
        Map<String, Object> doc = buildStructuredWorkbookTree(workbook, sheets);
        YAML_MAPPER.writeValue(target.toFile(), doc);
    }

    private static void writeXml(
            WorkbookData workbook,
            List<SheetData> sheets,
            Path target) throws IOException {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            Document doc = factory.newDocumentBuilder().newDocument();

            Element root = doc.createElement("workbook");
            root.setAttribute("sourceFormat", workbook.sourceFormat());
            root.setAttribute("sheetCount", String.valueOf(sheets.size()));
            doc.appendChild(root);

            if (workbook.metadata() != null) {
                WorkbookMetadata m = workbook.metadata();
                if ((m.title() != null && !m.title().isBlank())
                        || (m.author() != null && !m.author().isBlank())
                        || (m.subject() != null && !m.subject().isBlank())) {
                    Element metaEl = doc.createElement("metadata");
                    if (m.title() != null && !m.title().isBlank()) metaEl.setAttribute("title", m.title());
                    if (m.author() != null && !m.author().isBlank()) metaEl.setAttribute("author", m.author());
                    if (m.subject() != null && !m.subject().isBlank()) metaEl.setAttribute("subject", m.subject());
                    if (m.description() != null && !m.description().isBlank()) metaEl.setAttribute("description", m.description());
                    root.appendChild(metaEl);
                }
            }

            if (workbook.namedRanges() != null && !workbook.namedRanges().isEmpty()) {
                Element nrRoot = doc.createElement("namedRanges");
                for (NamedRangeInfo nr : workbook.namedRanges()) {
                    Element nrEl = doc.createElement("namedRange");
                    nrEl.setAttribute("name", nr.name());
                    if (nr.refersToFormula() != null) nrEl.setAttribute("refersTo", nr.refersToFormula());
                    nrRoot.appendChild(nrEl);
                }
                root.appendChild(nrRoot);
            }

            for (SheetData s : sheets) {
                Element sheetEl = doc.createElement("sheet");
                sheetEl.setAttribute("name", s.name());
                sheetEl.setAttribute("index", String.valueOf(s.index()));
                sheetEl.setAttribute("hidden", String.valueOf(s.hidden() || s.veryHidden()));
                if (s.veryHidden()) {
                    sheetEl.setAttribute("visibility", "veryHidden");
                }
                if (s.rightToLeft()) {
                    sheetEl.setAttribute("rightToLeft", "true");
                }
                SheetDiscoveryInfo disc = s.discovery();
                if (disc.layoutType() != null) {
                    sheetEl.setAttribute("layout", disc.layoutType());
                }
                if (disc.usedRange() != null) {
                    sheetEl.setAttribute("usedRange", disc.usedRange());
                }
                if (s.tabColorHex() != null && !s.tabColorHex().isBlank()) {
                    sheetEl.setAttribute("tabColor", s.tabColorHex());
                }
                if (s.autoFilterRange() != null && !s.autoFilterRange().isBlank()) {
                    sheetEl.setAttribute("autoFilter", s.autoFilterRange());
                }
                if (s.freezePane() != null) {
                    sheetEl.setAttribute("freezeCols", String.valueOf(s.freezePane().freezeCols()));
                    sheetEl.setAttribute("freezeRows", String.valueOf(s.freezePane().freezeRows()));
                }
                root.appendChild(sheetEl);

                List<String> headers = s.disambiguatedHeaders();
                Element colsEl = doc.createElement("columns");
                for (int cIdx = 0; cIdx < headers.size(); cIdx++) {
                    Element cEl = doc.createElement("column");
                    if (s.isColumnHidden(cIdx)) {
                        cEl.setAttribute("hidden", "true");
                    }
                    cEl.setTextContent(headers.get(cIdx));
                    colsEl.appendChild(cEl);
                }
                sheetEl.appendChild(colsEl);

                List<Map<String, Object>> rows = sheetToTypedRecords(s);
                Element rowsEl = doc.createElement("rows");
                for (int i = 0; i < rows.size(); i++) {
                    Element rowEl = doc.createElement("row");
                    rowEl.setAttribute("number", String.valueOf(i + 1));
                    for (Map.Entry<String, Object> entry : rows.get(i).entrySet()) {
                        Element cellEl = doc.createElement("cell");
                        cellEl.setAttribute("column", entry.getKey());
                        if (entry.getValue() == null) {
                            cellEl.setAttribute("null", "true");
                        } else {
                            cellEl.setTextContent(String.valueOf(entry.getValue()));
                        }
                        rowEl.appendChild(cellEl);
                    }
                    rowsEl.appendChild(rowEl);
                }
                sheetEl.appendChild(rowsEl);

                List<Map<String, Object>> formulas = extractFormulaMetadata(s);
                if (!formulas.isEmpty()) {
                    Element formulasEl = doc.createElement("formulas");
                    for (Map<String, Object> f : formulas) {
                        Element fEl = doc.createElement("formula");
                        fEl.setAttribute("cell", String.valueOf(f.get("cell")));
                        fEl.setAttribute("expression", String.valueOf(f.get("expression")));
                        if (f.get("value") != null) {
                            fEl.setAttribute("value", String.valueOf(f.get("value")));
                        }
                        formulasEl.appendChild(fEl);
                    }
                    sheetEl.appendChild(formulasEl);
                }

                List<Map<String, Object>> links = extractHyperlinkMetadata(s);
                if (!links.isEmpty()) {
                    Element linksEl = doc.createElement("hyperlinks");
                    for (Map<String, Object> l : links) {
                        Element lEl = doc.createElement("hyperlink");
                        lEl.setAttribute("cell", String.valueOf(l.get("cell")));
                        lEl.setAttribute("target", String.valueOf(l.get("target")));
                        lEl.setAttribute("kind", String.valueOf(l.get("kind")));
                        linksEl.appendChild(lEl);
                    }
                    sheetEl.appendChild(linksEl);
                }

                List<Map<String, Object>> comments = extractCommentMetadata(s);
                if (!comments.isEmpty()) {
                    Element commentsEl = doc.createElement("comments");
                    for (Map<String, Object> cm : comments) {
                        Element cmEl = doc.createElement("comment");
                        cmEl.setAttribute("cell", String.valueOf(cm.get("cell")));
                        if (cm.get("author") != null) cmEl.setAttribute("author", String.valueOf(cm.get("author")));
                        cmEl.setTextContent(String.valueOf(cm.get("text")));
                        commentsEl.appendChild(cmEl);
                    }
                    sheetEl.appendChild(commentsEl);
                }
            }

            TransformerFactory tf = TransformerFactory.newInstance();
            tf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            Transformer transformer = tf.newTransformer();
            transformer.setOutputProperty(OutputKeys.INDENT, "yes");
            transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
            transformer.setOutputProperty("{http://xml.apache.org/xslt}indent-amount", "2");
            transformer.transform(new DOMSource(doc), new StreamResult(target.toFile()));
        } catch (Exception ex) {
            throw new ConversionException("XML_SERIALIZATION_ERROR: Failed to write XML spreadsheet (" + ex.getMessage() + ").", ex);
        }
    }

    private static Map<String, Object> buildStructuredWorkbookTree(WorkbookData workbook, List<SheetData> sheets) {
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("sourceFormat", workbook.sourceFormat());
        root.put("sheetCount", sheets.size());

        if (workbook.metadata() != null) {
            WorkbookMetadata m = workbook.metadata();
            if ((m.title() != null && !m.title().isBlank())
                    || (m.author() != null && !m.author().isBlank())
                    || (m.subject() != null && !m.subject().isBlank())) {
                Map<String, Object> metaMap = new LinkedHashMap<>();
                if (m.title() != null) metaMap.put("title", m.title());
                if (m.author() != null) metaMap.put("author", m.author());
                if (m.subject() != null) metaMap.put("subject", m.subject());
                if (m.description() != null) metaMap.put("description", m.description());
                root.put("metadata", metaMap);
            }
        }
        if (workbook.namedRanges() != null && !workbook.namedRanges().isEmpty()) {
            List<Map<String, Object>> nrs = new ArrayList<>();
            for (NamedRangeInfo nr : workbook.namedRanges()) {
                Map<String, Object> nrMap = new LinkedHashMap<>();
                nrMap.put("name", nr.name());
                nrMap.put("refersTo", nr.refersToFormula());
                nrs.add(nrMap);
            }
            root.put("namedRanges", nrs);
        }

        List<Map<String, Object>> sheetNodes = new ArrayList<>(sheets.size());
        for (SheetData s : sheets) {
            Map<String, Object> sMap = new LinkedHashMap<>();
            sMap.put("name", s.name());
            sMap.put("index", s.index());
            sMap.put("hidden", s.hidden() || s.veryHidden());
            sMap.put("active", s.active());
            if (s.rightToLeft()) {
                sMap.put("rightToLeft", true);
            }
            SheetDiscoveryInfo disc = s.discovery();
            if (disc.layoutType() != null && !"tabular".equals(disc.layoutType())) {
                sMap.put("layoutType", disc.layoutType());
            }
            if (disc.usedRange() != null) {
                sMap.put("usedRange", disc.usedRange());
            }
            if (disc.dataRegions() != null && disc.dataRegions().size() > 1) {
                sMap.put("dataRegions", disc.dataRegions());
            }
            if (s.tabColorHex() != null && !s.tabColorHex().isBlank()) {
                sMap.put("tabColor", s.tabColorHex());
            }
            if (s.freezePane() != null) {
                Map<String, Object> fp = new LinkedHashMap<>();
                fp.put("freezeCols", s.freezePane().freezeCols());
                fp.put("freezeRows", s.freezePane().freezeRows());
                sMap.put("freezePane", fp);
            }
            if (s.autoFilterRange() != null && !s.autoFilterRange().isBlank()) {
                sMap.put("autoFilter", s.autoFilterRange());
            }
            sMap.put("headers", s.disambiguatedHeaders());
            sMap.put("rows", sheetToTypedRecords(s));

            List<Map<String, Object>> formulas = extractFormulaMetadata(s);
            if (!formulas.isEmpty()) {
                sMap.put("formulas", formulas);
            }
            List<Map<String, Object>> links = extractHyperlinkMetadata(s);
            if (!links.isEmpty()) {
                sMap.put("hyperlinks", links);
            }
            List<Map<String, Object>> comments = extractCommentMetadata(s);
            if (!comments.isEmpty()) {
                sMap.put("comments", comments);
            }
            if (!s.mergedRegions().isEmpty()) {
                List<String> merged = new ArrayList<>(s.mergedRegions().size());
                for (MergedRegion mr : s.mergedRegions()) {
                    merged.add(SpreadsheetWorkbook.toCellReference(mr.firstRow(), mr.firstCol())
                            + ":" + SpreadsheetWorkbook.toCellReference(mr.lastRow(), mr.lastCol()));
                }
                sMap.put("mergedRegions", merged);
            }
            if (s.conditionalFormattings() != null && !s.conditionalFormattings().isEmpty()) {
                sMap.put("conditionalFormattingRules", s.conditionalFormattings().size());
            }
            if (s.dataValidations() != null && !s.dataValidations().isEmpty()) {
                sMap.put("dataValidationRules", s.dataValidations().size());
            }
            if (s.chartCount() > 0) {
                sMap.put("chartCount", s.chartCount());
            }
            sheetNodes.add(sMap);
        }
        root.put("sheets", sheetNodes);
        return root;
    }

    private static List<Map<String, Object>> extractCommentMetadata(SheetData sheet) {
        List<Map<String, Object>> comments = new ArrayList<>();
        for (RowData r : sheet.rows()) {
            for (CellData c : r.cells()) {
                if (c.commentText() != null && !c.commentText().isBlank()) {
                    Map<String, Object> cm = new LinkedHashMap<>();
                    cm.put("cell", SpreadsheetWorkbook.toCellReference(r.rowIndex(), c.columnIndex()));
                    cm.put("text", c.commentText());
                    if (c.commentAuthor() != null && !c.commentAuthor().isBlank()) {
                        cm.put("author", c.commentAuthor());
                    }
                    comments.add(cm);
                }
            }
        }
        return comments;
    }

    private static List<Map<String, Object>> sheetToTypedRecords(SheetData sheet) {
        List<RowData> rows = sheet.rows();
        if (rows.isEmpty()) {
            return List.of();
        }
        int headerRowPos = -1;
        int secondNonBlankPos = -1;
        for (int i = 0; i < rows.size(); i++) {
            if (!rows.get(i).isBlankRow()) {
                if (headerRowPos < 0) {
                    headerRowPos = i;
                } else {
                    secondNonBlankPos = i;
                    break;
                }
            }
        }
        if (headerRowPos < 0) {
            return List.of();
        }
        boolean hasHeader = SpreadsheetWorkbook.isLikelyHeaderRow(
                rows.get(headerRowPos),
                secondNonBlankPos >= 0 ? rows.get(secondNonBlankPos) : null);
        List<String> headers = sheet.disambiguatedHeaders();
        int colCount = Math.max(headers.size(), sheet.maxColumnCount());
        List<Map<String, Object>> records = new ArrayList<>();

        int startIdx = hasHeader ? (headerRowPos + 1) : headerRowPos;
        for (int i = startIdx; i < rows.size(); i++) {
            RowData rd = rows.get(i);
            if (rd.isBlankRow()) {
                continue;
            }
            Map<String, Object> rec = new LinkedHashMap<>();
            for (int c = 0; c < colCount; c++) {
                String key = c < headers.size() ? headers.get(c) : "column_" + (c + 1);
                CellData cd = rd.cellAt(c);
                rec.put(key, toTypedJsonScalar(cd));
            }
            records.add(rec);
        }
        // Single-row sheet containing only 1 header-like row: emit row array using generic column names if needed
        if (records.isEmpty()) {
            Map<String, Object> single = new LinkedHashMap<>();
            RowData only = rows.get(headerRowPos);
            for (int c = 0; c < colCount; c++) {
                single.put("column_" + (c + 1), toTypedJsonScalar(only.cellAt(c)));
            }
            records.add(single);
        }
        return records;
    }

    private static Object toTypedJsonScalar(CellData cd) {
        if (cd == null || cd.isEmpty()) {
            return null;
        }
        return switch (cd.kind()) {
            case INTEGER, DOUBLE, BOOLEAN -> cd.rawValue();
            case DATE, DATETIME -> cd.rawValue() != null ? String.valueOf(cd.rawValue()) : cd.displayText();
            case ERROR -> cd.errorValue();
            default -> cd.displayText();
        };
    }

    private static List<Map<String, Object>> extractFormulaMetadata(SheetData sheet) {
        List<Map<String, Object>> formulas = new ArrayList<>();
        for (RowData r : sheet.rows()) {
            for (CellData c : r.cells()) {
                if (c.hasFormula()) {
                    Map<String, Object> f = new LinkedHashMap<>();
                    f.put("cell", SpreadsheetWorkbook.toCellReference(r.rowIndex(), c.columnIndex()));
                    f.put("expression", "=" + c.formula());
                    f.put("value", toTypedJsonScalar(c));
                    formulas.add(f);
                }
            }
        }
        return formulas;
    }

    private static List<Map<String, Object>> extractHyperlinkMetadata(SheetData sheet) {
        List<Map<String, Object>> links = new ArrayList<>();
        for (RowData r : sheet.rows()) {
            for (CellData c : r.cells()) {
                if (c.hyperlink() != null && c.hyperlink().isPresent()) {
                    Map<String, Object> l = new LinkedHashMap<>();
                    l.put("cell", SpreadsheetWorkbook.toCellReference(r.rowIndex(), c.columnIndex()));
                    l.put("text", c.displayText());
                    l.put("target", c.hyperlink().target());
                    l.put("kind", c.hyperlink().kind().name());
                    links.add(l);
                }
            }
        }
        return links;
    }

    // ────────────────────────── CSV -> VCF WRITER ──────────────────────────

    private static void writeVcf(SheetData sheet, Path target, ConversionOptions options) throws IOException {
        List<RowData> rows = sheet.rows();
        if (rows.size() < 2) {
            throw new ConversionException(
                    "NO_CONTACT_DATA: CSV must include a header row and at least one contact row to export vCard.");
        }
        List<String> headers = sheet.disambiguatedHeaders();
        Map<String, String> mapping = resolveVcfColumnMapping(sheet, headers, options);
        if (!hasAnyVcfContactMapping(mapping)) {
            throw new ConversionException(
                    "NO_CONTACT_FIELDS: Unable to map any CSV column to a name, email, or phone field.");
        }

        String vcardVersion = options != null && "4.0".equals(options.getVcardVersion()) ? "4.0" : "3.0";
        StringBuilder vcf = new StringBuilder();
        int exportedCount = 0;

        for (int r = 1; r < rows.size(); r++) {
            RowData rd = rows.get(r);
            if (rd.isBlankRow()) {
                continue;
            }
            Map<String, String> fields = new LinkedHashMap<>();
            List<String> emails = new ArrayList<>();
            List<Map.Entry<String, String>> phones = new ArrayList<>();

            for (int c = 0; c < headers.size(); c++) {
                String header = headers.get(c);
                String targetField = mapping.get(header);
                if (targetField == null || targetField.isBlank() || "ignore".equalsIgnoreCase(targetField)) {
                    continue;
                }
                CellData cd = rd.cellAt(c);
                String val = cd != null ? cd.displayText().trim() : "";
                if (val.isEmpty()) {
                    continue;
                }
                switch (targetField) {
                    case "email" -> emails.add(val);
                    case "phone", "mobilePhone", "workPhone", "homePhone" -> phones.add(Map.entry(targetField, val));
                    default -> fields.putIfAbsent(targetField, val);
                }
            }

            String fullName = buildFullName(fields);
            if (fullName.isEmpty() && emails.isEmpty() && phones.isEmpty()) {
                continue;
            }
            if (fullName.isEmpty()) {
                fullName = !emails.isEmpty() ? emails.get(0) : phones.get(0).getValue();
            }

            String lastName = fields.getOrDefault("lastName", "");
            String firstName = fields.getOrDefault("firstName", "");
            String middleName = fields.getOrDefault("middleName", "");
            if (firstName.isEmpty() && lastName.isEmpty() && fullName.contains(" ")) {
                int sp = fullName.lastIndexOf(' ');
                firstName = fullName.substring(0, sp).trim();
                lastName = fullName.substring(sp + 1).trim();
            } else if (firstName.isEmpty() && lastName.isEmpty()) {
                firstName = fullName;
            }

            appendFolded(vcf, "BEGIN:VCARD");
            appendFolded(vcf, "VERSION:" + vcardVersion);
            appendFolded(vcf, "N:" + escapeVcard(lastName) + ";" + escapeVcard(firstName) + ";"
                    + escapeVcard(middleName) + ";;");
            appendFolded(vcf, "FN:" + escapeVcard(fullName));

            for (String em : emails) {
                appendFolded(vcf, ("4.0".equals(vcardVersion) ? "EMAIL;TYPE=work:" : "EMAIL;TYPE=INTERNET:") + escapeVcard(em));
            }
            for (Map.Entry<String, String> ph : phones) {
                String type = switch (ph.getKey()) {
                    case "mobilePhone" -> "CELL";
                    case "workPhone" -> "WORK";
                    case "homePhone" -> "HOME";
                    default -> "VOICE";
                };
                if ("4.0".equals(vcardVersion)) {
                    appendFolded(vcf, "TEL;TYPE=" + type.toLowerCase(Locale.ROOT) + ";VALUE=text:" + escapeVcard(ph.getValue()));
                } else {
                    appendFolded(vcf, "TEL;TYPE=" + type + ":" + escapeVcard(ph.getValue()));
                }
            }

            if (fields.containsKey("organization")) {
                String org = escapeVcard(fields.get("organization"));
                if (fields.containsKey("department")) {
                    org += ";" + escapeVcard(fields.get("department"));
                }
                appendFolded(vcf, "ORG:" + org);
            }
            if (fields.containsKey("jobTitle")) {
                appendFolded(vcf, "TITLE:" + escapeVcard(fields.get("jobTitle")));
            }
            if (fields.containsKey("website")) {
                appendFolded(vcf, "URL:" + escapeVcard(fields.get("website")));
            }
            if (hasAnyAddressPart(fields)) {
                String adr = ";;" + escapeVcard(fields.getOrDefault("street", fields.getOrDefault("address", "")))
                        + ";" + escapeVcard(fields.getOrDefault("city", ""))
                        + ";" + escapeVcard(fields.getOrDefault("state", ""))
                        + ";" + escapeVcard(fields.getOrDefault("postalCode", ""))
                        + ";" + escapeVcard(fields.getOrDefault("country", ""));
                appendFolded(vcf, "ADR;TYPE=WORK:" + adr);
            }
            if (fields.containsKey("birthday")) {
                appendFolded(vcf, "BDAY:" + escapeVcard(fields.get("birthday")));
            }
            if (fields.containsKey("notes")) {
                appendFolded(vcf, "NOTE:" + escapeVcard(fields.get("notes")));
            }
            appendFolded(vcf, "END:VCARD");
            exportedCount++;
        }

        if (exportedCount == 0) {
            throw new ConversionException(
                    "NO_CONTACT_FIELDS: No rows contained an identifiable name, email, or phone number.");
        }
        Files.writeString(target, vcf.toString(), StandardCharsets.UTF_8);
    }

    /**
     * Suggests canonical vCard field keys for each CSV header using semantic header matching
     * plus value-pattern inspection across sample rows.
     */
    public static Map<String, String> suggestVcfColumnMapping(SheetData sheet) {
        List<String> headers = sheet.disambiguatedHeaders();
        Map<String, String> suggested = new LinkedHashMap<>();
        Set<String> assignedSingletons = new HashSet<>();

        for (int c = 0; c < headers.size(); c++) {
            String header = headers.get(c);
            String canonical = matchHeaderToVcfField(header);
            if (canonical == null) {
                canonical = inferVcfFieldFromColumnSamples(sheet, c);
            }
            if (canonical != null) {
                boolean repeatable = "email".equals(canonical) || canonical.endsWith("Phone") || "phone".equals(canonical);
                if (repeatable || assignedSingletons.add(canonical)) {
                    suggested.put(header, canonical);
                    continue;
                }
            }
            suggested.put(header, "");
        }
        return suggested;
    }

    private static Map<String, String> resolveVcfColumnMapping(
            SheetData sheet, List<String> headers, ConversionOptions options) {
        Map<String, String> auto = suggestVcfColumnMapping(sheet);
        if (options == null || options.getColumnMapping() == null || options.getColumnMapping().isEmpty()) {
            return auto;
        }
        Map<String, String> resolved = new LinkedHashMap<>();
        Map<String, String> userLower = new HashMap<>();
        for (Map.Entry<String, String> e : options.getColumnMapping().entrySet()) {
            if (e.getKey() != null) {
                userLower.put(e.getKey().trim().toLowerCase(Locale.ROOT), e.getValue() != null ? e.getValue().trim() : "");
            }
        }
        for (String h : headers) {
            if (options.getColumnMapping().containsKey(h)) {
                resolved.put(h, options.getColumnMapping().get(h));
            } else {
                String match = userLower.get(h.trim().toLowerCase(Locale.ROOT));
                resolved.put(h, match != null ? match : auto.getOrDefault(h, ""));
            }
        }
        return resolved;
    }

    private static boolean hasAnyVcfContactMapping(Map<String, String> mapping) {
        for (String target : mapping.values()) {
            if (target == null || target.isBlank() || "ignore".equalsIgnoreCase(target)) {
                continue;
            }
            if (List.of("fullName", "firstName", "lastName", "email", "phone", "mobilePhone", "workPhone", "homePhone")
                    .contains(target)) {
                return true;
            }
        }
        return false;
    }

    private static String matchHeaderToVcfField(String header) {
        String norm = header.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (matchesAny(norm, "full_name", "fullname", "name", "contact_name", "display_name", "person", "member_name", "employee_name", "fn")) {
            return "fullName";
        }
        if (matchesAny(norm, "first_name", "firstname", "given_name", "givenname", "first", "fname")) {
            return "firstName";
        }
        if (matchesAny(norm, "last_name", "lastname", "family_name", "surname", "last", "lname")) {
            return "lastName";
        }
        if (matchesAny(norm, "middle_name", "middlename", "middle")) {
            return "middleName";
        }
        if (matchesAny(norm, "email", "e_mail", "email_address", "mail", "work_email", "personal_email", "corporate_mail")) {
            return "email";
        }
        if (matchesAny(norm, "mobile", "mobile_phone", "cell", "cell_phone", "mobile_number", "mobile_contact")) {
            return "mobilePhone";
        }
        if (matchesAny(norm, "work_phone", "office_phone", "office_phone_number", "business_phone")) {
            return "workPhone";
        }
        if (matchesAny(norm, "home_phone", "home_number")) {
            return "homePhone";
        }
        if (matchesAny(norm, "phone", "phone_number", "telephone", "tel", "contact_number", "contact_phone")) {
            return "phone";
        }
        if (matchesAny(norm, "company", "organization", "organisation", "org", "organization_name", "employer", "company_name")) {
            return "organization";
        }
        if (matchesAny(norm, "department", "dept", "department_name", "team")) {
            return "department";
        }
        if (matchesAny(norm, "job_title", "title", "role", "position", "designation")) {
            return "jobTitle";
        }
        if (matchesAny(norm, "address", "street", "street_address", "mailing_address", "work_location", "location")) {
            return "street";
        }
        if (matchesAny(norm, "city", "town", "locality")) {
            return "city";
        }
        if (matchesAny(norm, "state", "province", "region")) {
            return "state";
        }
        if (matchesAny(norm, "zip", "zip_code", "postal_code", "postcode")) {
            return "postalCode";
        }
        if (matchesAny(norm, "country", "nation")) {
            return "country";
        }
        if (matchesAny(norm, "website", "url", "homepage", "web", "linkedin")) {
            return "website";
        }
        if (matchesAny(norm, "birthday", "bday", "birth_date", "dob", "date_of_birth")) {
            return "birthday";
        }
        if (matchesAny(norm, "notes", "note", "comments", "comment", "bio", "description")) {
            return "notes";
        }
        return null;
    }

    private static String inferVcfFieldFromColumnSamples(SheetData sheet, int colIdx) {
        int emails = 0, phones = 0, urls = 0, total = 0;
        for (int r = 1; r < Math.min(sheet.rows().size(), 25); r++) {
            CellData cd = sheet.rows().get(r).cellAt(colIdx);
            if (cd == null || cd.isEmpty()) {
                continue;
            }
            String v = cd.displayText().trim();
            total++;
            if (EMAIL_PATTERN.matcher(v).matches()) {
                emails++;
            } else if (PHONE_PATTERN.matcher(v).matches()) {
                phones++;
            } else if (URL_PATTERN.matcher(v).matches()) {
                urls++;
            }
        }
        if (total == 0) {
            return null;
        }
        if (emails * 2 >= total) {
            return "email";
        }
        if (phones * 2 >= total) {
            return "phone";
        }
        if (urls * 2 >= total) {
            return "website";
        }
        return null;
    }

    private static boolean matchesAny(String val, String... candidates) {
        return Arrays.asList(candidates).contains(val);
    }

    private static String buildFullName(Map<String, String> fields) {
        String full = fields.getOrDefault("fullName", "").trim();
        if (!full.isEmpty()) {
            return full;
        }
        String first = fields.getOrDefault("firstName", "").trim();
        String mid = fields.getOrDefault("middleName", "").trim();
        String last = fields.getOrDefault("lastName", "").trim();
        return String.join(" ", java.util.stream.Stream.of(first, mid, last)
                .filter(s -> !s.isEmpty()).toList()).trim();
    }

    private static boolean hasAnyAddressPart(Map<String, String> fields) {
        return fields.containsKey("street")
                || fields.containsKey("address")
                || fields.containsKey("city")
                || fields.containsKey("state")
                || fields.containsKey("postalCode")
                || fields.containsKey("country");
    }

    private static String escapeVcard(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("\\", "\\\\")
                .replace("\r\n", "\\n")
                .replace("\n", "\\n")
                .replace(";", "\\;")
                .replace(",", "\\,");
    }

    private static void appendFolded(StringBuilder out, String line) {
        byte[] bytes = line.getBytes(StandardCharsets.UTF_8);
        if (bytes.length <= 75) {
            out.append(line).append("\r\n");
            return;
        }
        int offset = 0;
        boolean first = true;
        while (offset < line.length()) {
            int maxBytes = first ? 75 : 74;
            int end = offset;
            int byteCount = 0;
            while (end < line.length()) {
                int chLen = String.valueOf(line.charAt(end)).getBytes(StandardCharsets.UTF_8).length;
                if (byteCount + chLen > maxBytes && end > offset) {
                    break;
                }
                byteCount += chLen;
                end++;
            }
            if (!first) {
                out.append(' ');
            }
            out.append(line, offset, end).append("\r\n");
            offset = end;
            first = false;
        }
    }

    // ────────────────────────── HELPERS ──────────────────────────

    private static String uniqueExcelSheetName(String raw, Set<String> used) {
        String clean = (raw == null || raw.isBlank()) ? "Sheet" : raw.replaceAll("[\\\\/:*?\\[\\]]", "_").trim();
        if (clean.isEmpty()) {
            clean = "Sheet";
        }
        if (clean.length() > 31) {
            clean = clean.substring(0, 31);
        }
        String candidate = clean;
        int suffix = 2;
        while (!used.add(candidate.toLowerCase(Locale.ROOT))) {
            String tag = "_" + (suffix++);
            int maxBase = Math.max(1, 31 - tag.length());
            candidate = (clean.length() > maxBase ? clean.substring(0, maxBase) : clean) + tag;
        }
        return candidate;
    }

    private static String uniqueOdsSheetName(String raw, Set<String> used) {
        String clean = (raw == null || raw.isBlank()) ? "Sheet" : raw.trim();
        String candidate = clean;
        int suffix = 2;
        while (!used.add(candidate.toLowerCase(Locale.ROOT))) {
            candidate = clean + "_" + (suffix++);
        }
        return candidate;
    }

    private static String normalizeFormulaForExcel(String f) {
        return SpreadsheetFormulaHelper.toExcelFormula(f);
    }

    /**
     * Translates an Excel formula into strict OASIS OpenFormula 1.2 syntax (without leading {@code of:=}).
     */
    public static String normalizeFormulaForOds(String f) {
        return SpreadsheetFormulaHelper.toOpenFormula(f);
    }

    /**
     * Converts a multi-sheet CSV/TSV ZIP archive into an in-memory multi-sheet XLSX workbook
     * so cloud imports such as "Open in Google Sheets" render every sheet as a spreadsheet tab.
     */
    private record DelimitedSheetInput(String name, String text, char delimiter) {}

    public static byte[] buildXlsxBytesFromDelimited(byte[] delimitedBytes, String sheetName, char delimiter) throws IOException {
        if (delimitedBytes == null || delimitedBytes.length == 0) {
            return null;
        }
        String cleanName = (sheetName == null || sheetName.isBlank()) ? "Sheet1" : sheetName.trim();
        String text = decodeDelimitedUtf8(delimitedBytes);
        return buildXlsxBytesFromDelimitedSheets(List.of(new DelimitedSheetInput(cleanName, text, delimiter)));
    }

    public static byte[] buildXlsxBytesFromDelimitedZip(byte[] zipBytes, char defaultDelimiter) throws IOException {
        Map<String, byte[]> entries = com.code.acklet.converter.engine.doc.SafeArchiveSupport.readZipEntries(
                new java.io.ByteArrayInputStream(zipBytes));
        List<DelimitedSheetInput> inputs = new ArrayList<>();
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            String entryName = e.getKey();
            String lower = entryName.toLowerCase(Locale.ROOT);
            if (!lower.endsWith(".csv") && !lower.endsWith(".tsv")) {
                continue;
            }
            char delim = lower.endsWith(".tsv") ? '\t' : defaultDelimiter;
            String text = decodeDelimitedUtf8(e.getValue());
            String baseName = entryName.contains("/") ? entryName.substring(entryName.lastIndexOf('/') + 1) : entryName;
            if (baseName.contains(".")) {
                baseName = baseName.substring(0, baseName.lastIndexOf('.'));
            }
            inputs.add(new DelimitedSheetInput(
                    baseName.isBlank() ? "Sheet" + (inputs.size() + 1) : baseName, text, delim));
        }
        if (inputs.isEmpty()) {
            return null;
        }
        return buildXlsxBytesFromDelimitedSheets(inputs);
    }

    private static String decodeDelimitedUtf8(byte[] bytes) {
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
            return new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8);
        }
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private static byte[] buildXlsxBytesFromDelimitedSheets(List<DelimitedSheetInput> inputs) throws IOException {
        CellStyleInfo bodyStyle = new CellStyleInfo(
                "Calibri", 11.0, false, false, false, false,
                null, null, null, null, null, false, 0, 0, null, null, null, null);
        CellStyleInfo linkStyle = new CellStyleInfo(
                "Calibri", 11.0, false, false, true, false,
                "#0563C1", null, null, null, null, false, 0, 0, null, null, null, null);
        CellStyleInfo headerStyle = new CellStyleInfo(
                "Calibri", 11.0, true, false, false, false,
                "#111827", "#D9D9D9", "SOLID_FOREGROUND", null, "CENTER", false, 0, 0,
                null, null, new BorderSide("THIN", "#9CA3AF"), null);

        List<SheetData> sheets = new ArrayList<>(inputs.size());
        for (int idx = 0; idx < inputs.size(); idx++) {
            DelimitedSheetInput in = inputs.get(idx);
            List<List<String>> parsed = SpreadsheetReader.parseRfc4180Delimited(in.text(), in.delimiter());
            List<RowData> rawRows = new ArrayList<>(parsed.size());
            int maxCols = 0;
            for (int r = 0; r < parsed.size(); r++) {
                List<String> raw = parsed.get(r);
                List<CellData> cells = new ArrayList<>(raw.size());
                for (int c = 0; c < raw.size(); c++) {
                    CellData inferred = SpreadsheetReader.inferDelimitedCell(raw.get(c), c, true);
                    cells.add(inferred);
                    if (!inferred.isEmpty() && c + 1 > maxCols) {
                        maxCols = c + 1;
                    }
                }
                rawRows.add(new RowData(r, false, 0f, cells));
            }

            SheetData discovered = SpreadsheetWorkbook.withDiscovery(
                    new SheetData(idx, in.name(), false, false, idx == 0, List.of(), rawRows, List.of(), List.of()));
            Set<Integer> headerRowIndices = new HashSet<>();
            if (discovered.discovery().dataRegions() != null) {
                for (DataRegionInfo region : discovered.discovery().dataRegions()) {
                    if (region.hasHeader() && region.headerRowIndex() >= 0) {
                        headerRowIndices.add(region.headerRowIndex());
                    }
                }
            }
            if (headerRowIndices.isEmpty() && discovered.hasDetectedHeaderRow()) {
                headerRowIndices.add(0);
            }
            boolean isTabularSheet = "tabular".equals(discovered.discovery().layoutType())
                    && !headerRowIndices.isEmpty();

            List<RowData> styledRows = new ArrayList<>(rawRows.size());
            for (RowData rd : rawRows) {
                boolean isHeader = headerRowIndices.contains(rd.rowIndex());
                List<CellData> styledCells = new ArrayList<>(rd.cells().size());
                for (CellData cd : rd.cells()) {
                    if (cd.isEmpty()) {
                        styledCells.add(cd);
                        continue;
                    }
                    boolean hasLink = cd.hyperlink() != null && cd.hyperlink().isPresent();
                    CellStyleInfo st = isHeader ? headerStyle : (hasLink ? linkStyle : bodyStyle);
                    styledCells.add(new CellData(
                            cd.columnIndex(), cd.kind(), cd.rawValue(), cd.formattedValue(), cd.formula(),
                            cd.numberFormat(), cd.hyperlink(), isHeader || cd.bold(), cd.rtl(),
                            cd.errorValue(), st, cd.commentText(), cd.commentAuthor(),
                            cd.preExistingError(), cd.formulaWarning()));
                }
                styledRows.add(new RowData(rd.rowIndex(), false, isHeader ? 20f : 0f, styledCells));
            }

            List<Integer> colWidths = new ArrayList<>(maxCols);
            for (int c = 0; c < maxCols; c++) {
                int maxLen = 8;
                for (int r = 0; r < Math.min(styledRows.size(), 150); r++) {
                    CellData cd = styledRows.get(r).cellAt(c);
                    if (cd != null && !cd.isEmpty()) {
                        maxLen = Math.max(maxLen, Math.min(44, cd.displayText().length()));
                    }
                }
                colWidths.add(Math.max(72, Math.min(340, maxLen * 8 + 18)));
            }

            FreezePaneInfo freeze = null;
            if (isTabularSheet) {
                int freezeRows = headerRowIndices.stream().mapToInt(Integer::intValue).min().orElse(0) + 1;
                freeze = new FreezePaneInfo(0, freezeRows, freezeRows, 0);
            }
            SheetData finalSheet = new SheetData(
                    idx, in.name(), false, false, idx == 0, null, colWidths, List.of(),
                    styledRows, List.of(), List.of(), freeze, null, List.of(), List.of(),
                    null, 0, false, null, null, List.of());
            sheets.add(SpreadsheetWorkbook.withDiscovery(finalSheet));
        }

        Path tmpXlsx = Files.createTempFile("acklet-gsheets-", ".xlsx");
        try {
            writeXlsx(sheets, tmpXlsx);
            return Files.readAllBytes(tmpXlsx);
        } finally {
            Files.deleteIfExists(tmpXlsx);
        }
    }

    private static boolean isExcelBuiltInName(String name) {
        if (name == null || name.isBlank()) {
            return true;
        }
        if (name.startsWith("_xlnm.")) {
            return true;
        }
        return "_FilterDatabase".equalsIgnoreCase(name)
                || "Print_Area".equalsIgnoreCase(name)
                || "Print_Titles".equalsIgnoreCase(name);
    }

    private static void writeZipBytes(ZipOutputStream zos, String name, byte[] data) throws IOException {
        ZipEntry entry = new ZipEntry(name);
        zos.putNextEntry(entry);
        zos.write(data);
        zos.closeEntry();
    }

    private static String xmlAttr(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&", "&amp;")
                .replace("\"", "&quot;")
                .replace("<", "&lt;")
                .replace(">", "&gt;");
    }

    private static String xmlText(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;");
    }
}
