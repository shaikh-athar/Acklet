package com.code.acklet.converter.engine.sheet;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Canonical intermediate representation for spreadsheet workbooks and delimited tabular datasets.
 * Captures full visual cell styles, conditional formatting, data validation, named ranges,
 * freeze panes, hidden rows/columns, comments/notes, print settings, charts, embedded images,
 * formulas, cached values, hyperlinks, and compatibility diagnostics across all 37+ conversions.
 */
public final class SpreadsheetWorkbook {

    private SpreadsheetWorkbook() {}

    public enum CellKind {
        EMPTY,
        STRING,
        INTEGER,
        DOUBLE,
        BOOLEAN,
        DATE,
        DATETIME,
        ERROR
    }

    public enum HyperlinkKind {
        NONE,
        URL,
        EMAIL,
        DOCUMENT,
        FILE
    }

    public record HyperlinkRef(String target, String label, HyperlinkKind kind) {
        public boolean isPresent() {
            return target != null && !target.isBlank();
        }
    }

    public record BorderSide(String style, String colorHex) {}

    public record CellStyleInfo(
            String fontName,
            double fontSizePt,
            boolean bold,
            boolean italic,
            boolean underline,
            boolean strikeout,
            String fontColorHex,
            String bgColorHex,
            String fillPattern,
            String hAlign,
            String vAlign,
            boolean wrapText,
            int indent,
            int rotationDeg,
            BorderSide borderTop,
            BorderSide borderRight,
            BorderSide borderBottom,
            BorderSide borderLeft) {

        public static CellStyleInfo plain() {
            return new CellStyleInfo(
                    null, 0d, false, false, false, false,
                    null, null, null, null, null, false, 0, 0,
                    null, null, null, null);
        }

        public boolean hasVisualStyling() {
            return bold || italic || underline || strikeout
                    || (fontColorHex != null && !fontColorHex.isBlank())
                    || (bgColorHex != null && !bgColorHex.isBlank())
                    || (hAlign != null && !"GENERAL".equalsIgnoreCase(hAlign))
                    || (vAlign != null && !"BOTTOM".equalsIgnoreCase(vAlign))
                    || wrapText || indent > 0 || rotationDeg != 0
                    || fontSizePt > 0
                    || borderTop != null || borderRight != null || borderBottom != null || borderLeft != null;
        }
    }

    public record MergedRegion(int firstRow, int firstCol, int lastRow, int lastCol) {
        public int rowSpan() {
            return Math.max(1, lastRow - firstRow + 1);
        }

        public int colSpan() {
            return Math.max(1, lastCol - firstCol + 1);
        }
    }

    public record SheetImage(
            String mimeType,
            String extension,
            byte[] data,
            int col1,
            int row1,
            int col2,
            int row2,
            boolean fromChart,
            String title) {}

    public record FreezePaneInfo(
            int freezeCols,
            int freezeRows,
            int topRow,
            int leftCol) {}

    public record ConditionalFormattingRuleInfo(
            int priority,
            String ruleType,
            String comparisonOperator,
            String formula1,
            String formula2,
            String bgColorHex,
            String fontColorHex,
            boolean bold,
            boolean italic,
            List<String> ranges) {}

    public record DataValidationInfo(
            String validationType,
            String operator,
            String formula1,
            String formula2,
            List<String> explicitListValues,
            List<String> ranges,
            boolean showDropDown,
            boolean showPromptBox,
            String promptTitle,
            String promptText,
            boolean showErrorBox,
            String errorTitle,
            String errorText,
            String errorStyle) {}

    public record NamedRangeInfo(
            String name,
            String refersToFormula,
            int sheetIndex,
            String comment,
            boolean hidden) {}

    public record WorkbookMetadata(
            String title,
            String author,
            String subject,
            String description,
            String keywords) {}

    public record PrintSettingsInfo(
            boolean landscape,
            int fitWidthPages,
            int fitHeightPages,
            String printAreaFormula,
            boolean showGridLines) {}

    /**
     * Dynamically discovered contiguous data region (table, KPI block, or headerless matrix) inside a sheet.
     */
    public record DataRegionInfo(
            int startRow,
            int startCol,
            int endRow,
            int endCol,
            int headerRowIndex,
            List<String> headers,
            boolean hasHeader) {}

    /**
     * Structural layout profile discovered dynamically for a worksheet.
     */
    public record SheetDiscoveryInfo(
            String layoutType, // "empty" | "tabular" | "headerless" | "multi_table" | "irregular_grid"
            String usedRange,
            List<DataRegionInfo> dataRegions) {}

    public record CellData(
            int columnIndex,
            CellKind kind,
            Object rawValue,
            String formattedValue,
            String formula,
            String numberFormat,
            HyperlinkRef hyperlink,
            boolean bold,
            boolean rtl,
            String errorValue,
            CellStyleInfo style,
            String commentText,
            String commentAuthor,
            boolean preExistingError,
            String formulaWarning) {

        public CellData(
                int columnIndex,
                CellKind kind,
                Object rawValue,
                String formattedValue,
                String formula,
                String numberFormat,
                HyperlinkRef hyperlink,
                boolean bold,
                boolean rtl,
                String errorValue) {
            this(columnIndex, kind, rawValue, formattedValue, formula, numberFormat, hyperlink, bold, rtl,
                    errorValue, null, null, null, kind == CellKind.ERROR, null);
        }

        public boolean isEmpty() {
            boolean hasStyleBg = style != null && style.bgColorHex() != null && !style.bgColorHex().isBlank();
            boolean hasBorders = style != null && (style.borderTop() != null || style.borderRight() != null
                    || style.borderBottom() != null || style.borderLeft() != null);
            return kind == CellKind.EMPTY
                    && (formattedValue == null || formattedValue.isEmpty())
                    && (formula == null || formula.isBlank())
                    && (hyperlink == null || !hyperlink.isPresent())
                    && (commentText == null || commentText.isBlank())
                    && !hasStyleBg
                    && !hasBorders;
        }

        public boolean isValueEmpty() {
            return kind == CellKind.EMPTY
                    && (formattedValue == null || formattedValue.isEmpty())
                    && (formula == null || formula.isBlank())
                    && (hyperlink == null || !hyperlink.isPresent());
        }

        public String displayText() {
            if (formattedValue != null) {
                return formattedValue;
            }
            if (rawValue != null) {
                return String.valueOf(rawValue);
            }
            return "";
        }

        public boolean hasFormula() {
            return formula != null && !formula.isBlank();
        }
    }

    public record RowData(int rowIndex, boolean hidden, float heightPt, List<CellData> cells) {
        public RowData(int rowIndex, boolean hidden, List<CellData> cells) {
            this(rowIndex, hidden, 0f, cells);
        }

        public CellData cellAt(int columnIndex) {
            if (columnIndex < 0 || cells == null || cells.isEmpty()) {
                return null;
            }
            if (columnIndex < cells.size()) {
                CellData direct = cells.get(columnIndex);
                if (direct != null && direct.columnIndex() == columnIndex) {
                    return direct;
                }
            }
            for (CellData c : cells) {
                if (c.columnIndex() == columnIndex) {
                    return c;
                }
            }
            return null;
        }

        public boolean isBlankRow() {
            for (CellData cell : cells) {
                if (!cell.isEmpty()) {
                    return false;
                }
            }
            return true;
        }
    }

    public record SheetData(
            int index,
            String name,
            boolean hidden,
            boolean veryHidden,
            boolean active,
            String tabColorHex,
            List<Integer> columnWidthsPx,
            List<Boolean> hiddenColumns,
            List<RowData> rows,
            List<MergedRegion> mergedRegions,
            List<SheetImage> images,
            FreezePaneInfo freezePane,
            String autoFilterRange,
            List<ConditionalFormattingRuleInfo> conditionalFormattings,
            List<DataValidationInfo> dataValidations,
            PrintSettingsInfo printSettings,
            int chartCount,
            boolean rightToLeft,
            String layoutType,
            String usedRange,
            List<DataRegionInfo> dataRegions) {

        public SheetData(
                int index,
                String name,
                boolean hidden,
                boolean veryHidden,
                boolean active,
                String tabColorHex,
                List<Integer> columnWidthsPx,
                List<Boolean> hiddenColumns,
                List<RowData> rows,
                List<MergedRegion> mergedRegions,
                List<SheetImage> images,
                FreezePaneInfo freezePane,
                String autoFilterRange,
                List<ConditionalFormattingRuleInfo> conditionalFormattings,
                List<DataValidationInfo> dataValidations,
                PrintSettingsInfo printSettings,
                int chartCount) {
            this(index, name, hidden, veryHidden, active, tabColorHex, columnWidthsPx, hiddenColumns,
                    rows, mergedRegions, images, freezePane, autoFilterRange, conditionalFormattings,
                    dataValidations, printSettings, chartCount, false, null, null, List.of());
        }

        public SheetData(
                int index,
                String name,
                boolean hidden,
                boolean veryHidden,
                boolean active,
                List<Integer> columnWidthsPx,
                List<RowData> rows,
                List<MergedRegion> mergedRegions,
                List<SheetImage> images) {
            this(index, name, hidden, veryHidden, active, null, columnWidthsPx, List.of(),
                    rows, mergedRegions, images, null, null, List.of(), List.of(), null, 0,
                    false, null, null, List.of());
        }

        public int maxColumnCount() {
            int max = 0;
            for (RowData r : rows) {
                for (CellData c : r.cells()) {
                    if (c.columnIndex() + 1 > max) {
                        max = c.columnIndex() + 1;
                    }
                }
            }
            return max;
        }

        public boolean isColumnHidden(int colIdx) {
            return hiddenColumns != null && colIdx >= 0 && colIdx < hiddenColumns.size()
                    && Boolean.TRUE.equals(hiddenColumns.get(colIdx));
        }

        public boolean isEmptySheet() {
            for (RowData r : rows) {
                if (!r.isBlankRow()) {
                    return false;
                }
            }
            return (images == null || images.isEmpty());
        }

        public SheetDiscoveryInfo discovery() {
            if (layoutType != null && !layoutType.isBlank()) {
                return new SheetDiscoveryInfo(layoutType, usedRange, dataRegions != null ? dataRegions : List.of());
            }
            return discoverSheetLayout(this);
        }

        public boolean hasDetectedHeaderRow() {
            SheetDiscoveryInfo info = discovery();
            if (info.dataRegions() == null || info.dataRegions().isEmpty()) {
                return !rows.isEmpty() && looksLikeHeaderRow(rows.get(0));
            }
            for (DataRegionInfo region : info.dataRegions()) {
                if (region.endCol() > region.startCol() || info.dataRegions().size() == 1) {
                    return region.hasHeader();
                }
            }
            return info.dataRegions().get(0).hasHeader();
        }

        public List<String> disambiguatedHeaders() {
            int colCount = maxColumnCount();
            List<String> result = new ArrayList<>(colCount);
            List<RowData> nonBlank = new ArrayList<>();
            for (RowData r : rows) {
                if (!r.isBlankRow()) {
                    nonBlank.add(r);
                }
            }
            RowData first = nonBlank.isEmpty() ? null : nonBlank.get(0);
            RowData second = nonBlank.size() > 1 ? nonBlank.get(1) : null;
            boolean headerPresent = first != null && isLikelyHeaderRow(first, second);

            Map<String, Integer> counts = new LinkedHashMap<>();
            for (int col = 0; col < colCount; col++) {
                CellData c = (headerPresent && first != null) ? first.cellAt(col) : null;
                String base = c != null ? c.displayText().trim() : "";
                if (base.isEmpty()) {
                    base = "column_" + (col + 1);
                }
                int seen = counts.getOrDefault(base, 0) + 1;
                counts.put(base, seen);
                result.add(seen == 1 ? base : base + "_" + seen);
            }
            return result;
        }
    }

    public record WorkbookData(
            String sourceFormat,
            String detectedDelimiter,
            boolean singleSheetDelimited,
            List<SheetData> sheets,
            List<NamedRangeInfo> namedRanges,
            WorkbookMetadata metadata,
            int preExistingErrorCount,
            int externalRefFormulaCount,
            int circularRefFormulaCount,
            int formulasPreserved,
            int formulasRecalculated,
            boolean date1904) {

        public WorkbookData(
                String sourceFormat,
                String detectedDelimiter,
                boolean singleSheetDelimited,
                List<SheetData> sheets,
                List<NamedRangeInfo> namedRanges,
                WorkbookMetadata metadata,
                int preExistingErrorCount,
                int externalRefFormulaCount,
                int circularRefFormulaCount,
                int formulasPreserved,
                int formulasRecalculated) {
            this(sourceFormat, detectedDelimiter, singleSheetDelimited, sheets, namedRanges, metadata,
                    preExistingErrorCount, externalRefFormulaCount, circularRefFormulaCount,
                    formulasPreserved, formulasRecalculated, false);
        }

        public WorkbookData(
                String sourceFormat,
                String detectedDelimiter,
                boolean singleSheetDelimited,
                List<SheetData> sheets) {
            this(sourceFormat, detectedDelimiter, singleSheetDelimited, sheets,
                    List.of(), null, 0, 0, 0, 0, 0, false);
        }

        public SheetData firstNonEmptyOrFirst() {
            if (sheets.isEmpty()) {
                return null;
            }
            for (SheetData s : sheets) {
                if (!s.isEmptySheet()) {
                    return s;
                }
            }
            return sheets.get(0);
        }
    }

    /**
     * Per-feature source-to-output verification breakdown row.
     */
    public record FeatureComparison(
            String feature,
            int sourceCount,
            int outputCount,
            int preservedCount,
            int lostCount,
            String status, // "Fully preserved" | "Partially preserved" | "Not supported" | "Validation failed"
            String detail) {}

    /**
     * Structured per-file fidelity & compatibility summary verified against the actual generated output file.
     */
    public record CompatibilityReport(
            String sourceFormat,
            String targetFormat,
            String preservationTier, // "full" | "partial" | "lossy" | "validation_failed"
            int worksheetsProcessed,
            List<String> worksheetNames,
            int rowsProcessed,
            int columnsProcessed,
            int formulasPreserved,
            int formulasRecalculated,
            int cachedFallbacksUsed,
            int preExistingErrors,
            int newFormulaErrors,
            int hyperlinksPreserved,
            int styledCellsPreserved,
            int conditionalFormattingPreserved,
            int conditionalFormattingDropped,
            int dataValidationsPreserved,
            int dataValidationsDropped,
            int mergedRegionsPreserved,
            int namedRangesPreserved,
            int chartsAndImagesPreserved,
            int freezePanesPreserved,
            boolean verifiedFromOutput,
            int unsupportedFeaturesCount,
            int warningsCount,
            int errorsCount,
            List<String> fullyPreservedFeatures,
            List<String> partiallyPreservedFeatures,
            List<String> unsupportedFeatures,
            List<String> warnings,
            List<FeatureComparison> featureComparisons,
            List<String> dataIntegrityIssues,
            List<String> formulaCompatibilityIssues,
            int formulaDependencyEdges,
            List<String> circularDependencyChains) {

        public CompatibilityReport(
                String sourceFormat,
                String targetFormat,
                String preservationTier,
                int worksheetsProcessed,
                List<String> worksheetNames,
                int rowsProcessed,
                int columnsProcessed,
                int formulasPreserved,
                int formulasRecalculated,
                int cachedFallbacksUsed,
                int preExistingErrors,
                int newFormulaErrors,
                int hyperlinksPreserved,
                int styledCellsPreserved,
                int conditionalFormattingPreserved,
                int conditionalFormattingDropped,
                int dataValidationsPreserved,
                int dataValidationsDropped,
                int mergedRegionsPreserved,
                int namedRangesPreserved,
                int chartsAndImagesPreserved,
                int freezePanesPreserved,
                boolean verifiedFromOutput,
                int unsupportedFeaturesCount,
                int warningsCount,
                int errorsCount,
                List<String> fullyPreservedFeatures,
                List<String> partiallyPreservedFeatures,
                List<String> unsupportedFeatures,
                List<String> warnings,
                List<FeatureComparison> featureComparisons) {
            this(sourceFormat, targetFormat, preservationTier, worksheetsProcessed, worksheetNames,
                    rowsProcessed, columnsProcessed, formulasPreserved, formulasRecalculated,
                    cachedFallbacksUsed, preExistingErrors, newFormulaErrors, hyperlinksPreserved,
                    styledCellsPreserved, conditionalFormattingPreserved, conditionalFormattingDropped,
                    dataValidationsPreserved, dataValidationsDropped, mergedRegionsPreserved,
                    namedRangesPreserved, chartsAndImagesPreserved, freezePanesPreserved,
                    verifiedFromOutput, unsupportedFeaturesCount, warningsCount, errorsCount,
                    fullyPreservedFeatures, partiallyPreservedFeatures, unsupportedFeatures,
                    warnings, featureComparisons, List.of(), List.of(), 0, List.of());
        }

        public CompatibilityReport(
                String sourceFormat,
                String targetFormat,
                String preservationTier,
                int worksheetsProcessed,
                List<String> worksheetNames,
                int rowsProcessed,
                int columnsProcessed,
                int formulasPreserved,
                int formulasRecalculated,
                int preExistingErrors,
                int hyperlinksPreserved,
                int styledCellsPreserved,
                int conditionalFormattingPreserved,
                int conditionalFormattingDropped,
                int dataValidationsPreserved,
                int dataValidationsDropped,
                int mergedRegionsPreserved,
                int namedRangesPreserved,
                int chartsAndImagesPreserved,
                int unsupportedFeaturesCount,
                int warningsCount,
                int errorsCount,
                List<String> fullyPreservedFeatures,
                List<String> partiallyPreservedFeatures,
                List<String> unsupportedFeatures,
                List<String> warnings) {
            this(sourceFormat, targetFormat, preservationTier, worksheetsProcessed, worksheetNames,
                    rowsProcessed, columnsProcessed, formulasPreserved, formulasRecalculated, 0,
                    preExistingErrors, 0, hyperlinksPreserved, styledCellsPreserved,
                    conditionalFormattingPreserved, conditionalFormattingDropped,
                    dataValidationsPreserved, dataValidationsDropped, mergedRegionsPreserved,
                    namedRangesPreserved, chartsAndImagesPreserved, 0, false,
                    unsupportedFeaturesCount, warningsCount, errorsCount,
                    fullyPreservedFeatures, partiallyPreservedFeatures, unsupportedFeatures,
                    warnings, List.of(), List.of(), List.of(), 0, List.of());
        }
    }

    public static String toColumnLetters(int colIndex) {
        StringBuilder sb = new StringBuilder();
        int idx = colIndex;
        while (idx >= 0) {
            sb.insert(0, (char) ('A' + (idx % 26)));
            idx = (idx / 26) - 1;
        }
        return sb.toString();
    }

    public static String toCellReference(int rowIndex, int colIndex) {
        return toColumnLetters(colIndex) + (rowIndex + 1);
    }

    public static boolean looksLikeHeaderRow(RowData row) {
        return isLikelyHeaderRow(row, null);
    }

    /**
     * Dataset-agnostic header row detector comparing candidate row cell kinds/formulas against the next row.
     */
    public static boolean isLikelyHeaderRow(RowData row, RowData nextRow) {
        if (row == null || row.isBlankRow()) {
            return false;
        }
        int nonEmpty = 0;
        int plainStrings = 0;
        int typedData = 0;
        int formulaCells = 0;
        for (CellData c : row.cells()) {
            if (!c.isValueEmpty()) {
                nonEmpty++;
                if (c.hasFormula()) {
                    formulaCells++;
                }
                if (c.kind() == CellKind.STRING) {
                    plainStrings++;
                } else if (c.kind() == CellKind.INTEGER || c.kind() == CellKind.DOUBLE
                        || c.kind() == CellKind.BOOLEAN || c.kind() == CellKind.DATE
                        || c.kind() == CellKind.DATETIME || c.kind() == CellKind.ERROR) {
                    typedData++;
                }
            }
        }
        if (nonEmpty == 0 || formulaCells > 0) {
            return false;
        }
        // Any pure numeric/boolean/date/error majority row is data, not a header row
        if (typedData > 0 && plainStrings <= nonEmpty / 2) {
            return false;
        }
        if (nextRow != null && !nextRow.isBlankRow()) {
            int nextNonEmpty = 0;
            int nextNonStrings = 0;
            for (CellData c : nextRow.cells()) {
                if (!c.isValueEmpty()) {
                    nextNonEmpty++;
                    if (c.kind() != CellKind.STRING || c.hasFormula()) {
                        nextNonStrings++;
                    }
                }
            }
            // All-string first row above typed numbers/dates/booleans/formulas is a textbook header
            if (plainStrings == nonEmpty && nextNonEmpty > 0 && nextNonStrings > 0) {
                return true;
            }
            // When candidate has numbers/dates alongside no strong text dominance, treat as headerless data
            if (typedData > 0 && plainStrings < nonEmpty) {
                return false;
            }
        }
        return plainStrings >= Math.max(1, (nonEmpty + 1) / 2);
    }

    /**
     * Dynamically inspects used bounds and segments contiguous data regions / tables / title blocks
     * without assuming row 0 is always a header or that only one table exists per worksheet.
     */
    public static SheetDiscoveryInfo discoverSheetLayout(SheetData sheet) {
        if (sheet == null || sheet.rows() == null || sheet.rows().isEmpty()) {
            return new SheetDiscoveryInfo("empty", null, List.of());
        }
        int minRow = Integer.MAX_VALUE;
        int maxRow = -1;
        int minCol = Integer.MAX_VALUE;
        int maxCol = -1;

        List<RowData> nonBlankRows = new ArrayList<>();
        for (RowData r : sheet.rows()) {
            boolean rowHasValue = false;
            int rowMinC = Integer.MAX_VALUE;
            int rowMaxC = -1;
            for (CellData c : r.cells()) {
                if (!c.isValueEmpty()) {
                    rowHasValue = true;
                    rowMinC = Math.min(rowMinC, c.columnIndex());
                    rowMaxC = Math.max(rowMaxC, c.columnIndex());
                }
            }
            if (rowHasValue) {
                minRow = Math.min(minRow, r.rowIndex());
                maxRow = Math.max(maxRow, r.rowIndex());
                minCol = Math.min(minCol, rowMinC);
                maxCol = Math.max(maxCol, rowMaxC);
                nonBlankRows.add(r);
            }
        }

        if (nonBlankRows.isEmpty() || maxRow < minRow || maxCol < minCol) {
            return new SheetDiscoveryInfo("empty", null, List.of());
        }

        String usedRange = toCellReference(minRow, minCol) + ":" + toCellReference(maxRow, maxCol);

        // Segment vertical blocks by blank-row gaps (>= 1 missing/blank row index between consecutive non-blank rows)
        List<List<RowData>> blocks = new ArrayList<>();
        List<RowData> current = new ArrayList<>();
        int prevRowIdx = -2;
        for (RowData r : nonBlankRows) {
            if (!current.isEmpty() && r.rowIndex() > prevRowIdx + 1) {
                blocks.add(current);
                current = new ArrayList<>();
            }
            current.add(r);
            prevRowIdx = r.rowIndex();
        }
        if (!current.isEmpty()) {
            blocks.add(current);
        }

        List<DataRegionInfo> regions = new ArrayList<>(blocks.size());
        Set<Integer> distinctWidths = new java.util.LinkedHashSet<>();
        boolean anyHeaderless = false;

        for (List<RowData> block : blocks) {
            int bStartRow = block.get(0).rowIndex();
            int bEndRow = block.get(block.size() - 1).rowIndex();
            int bStartCol = Integer.MAX_VALUE;
            int bEndCol = -1;
            for (RowData r : block) {
                int filledCols = 0;
                for (CellData c : r.cells()) {
                    if (!c.isValueEmpty()) {
                        bStartCol = Math.min(bStartCol, c.columnIndex());
                        bEndCol = Math.max(bEndCol, c.columnIndex());
                        filledCols++;
                    }
                }
                if (filledCols > 0) {
                    distinctWidths.add(filledCols);
                }
            }
            if (bEndCol < bStartCol) {
                continue;
            }
            RowData first = block.get(0);
            RowData second = block.size() > 1 ? block.get(1) : null;
            boolean hasHdr = isLikelyHeaderRow(first, second);
            int hdrRowIdx = hasHdr ? first.rowIndex() : -1;
            if (!hasHdr) {
                anyHeaderless = true;
            }

            List<String> hdrs = new ArrayList<>(bEndCol - bStartCol + 1);
            Map<String, Integer> dup = new LinkedHashMap<>();
            for (int c = bStartCol; c <= bEndCol; c++) {
                CellData hc = hasHdr ? first.cellAt(c) : null;
                String base = hc != null ? hc.displayText().trim() : "";
                if (base.isEmpty()) {
                    base = "column_" + (c + 1);
                }
                int seen = dup.getOrDefault(base, 0) + 1;
                dup.put(base, seen);
                hdrs.add(seen == 1 ? base : base + "_" + seen);
            }
            regions.add(new DataRegionInfo(bStartRow, bStartCol, bEndRow, bEndCol, hdrRowIdx, List.copyOf(hdrs), hasHdr));
        }

        String layoutType;
        if (regions.isEmpty()) {
            layoutType = "empty";
        } else if (regions.size() > 1) {
            layoutType = "multi_table";
        } else if (anyHeaderless && distinctWidths.size() <= 2) {
            layoutType = "headerless";
        } else if (distinctWidths.size() > 2 && nonBlankRows.size() > 2) {
            layoutType = "irregular_grid";
        } else {
            layoutType = regions.get(0).hasHeader() ? "tabular" : "headerless";
        }

        return new SheetDiscoveryInfo(layoutType, usedRange, List.copyOf(regions));
    }

    /**
     * Returns a copy of SheetData populated with dynamically discovered layoutType, usedRange, and dataRegions.
     */
    public static SheetData withDiscovery(SheetData s) {
        if (s == null) return null;
        SheetDiscoveryInfo info = discoverSheetLayout(s);
        return new SheetData(
                s.index(), s.name(), s.hidden(), s.veryHidden(), s.active(), s.tabColorHex(),
                s.columnWidthsPx(), s.hiddenColumns(), s.rows(), s.mergedRegions(), s.images(),
                s.freezePane(), s.autoFilterRange(), s.conditionalFormattings(), s.dataValidations(),
                s.printSettings(), s.chartCount(), s.rightToLeft(),
                info.layoutType(), info.usedRange(), info.dataRegions());
    }
}
