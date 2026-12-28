package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.converter.engine.sheet.SpreadsheetFormulaHelper;
import com.code.acklet.converter.engine.sheet.SpreadsheetReader;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.*;
import com.code.acklet.converter.engine.sheet.SpreadsheetWriter;
import com.code.acklet.converter.engine.sheet.WorkbookFidelityValidator;
import com.code.acklet.converter.exception.ConversionException;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Primary production conversion engine handling all 37+ spreadsheet & tabular matrix pairs across
 * XLSX, XLS, ODS, CSV, TSV -> XLSX, ODS, CSV, TSV, PDF, JSON, YAML, XML, and VCF.
 * <p>
 * For {@code XLSX -> XLSX}, operates directly on the original OOXML package so styles, themes,
 * conditional formatting, dropdown validations, charts, named ranges, comments, freeze panes,
 * print settings, and formulas stay intact. Every run produces a {@link CompatibilityReport}
 * verified directly against the actual generated output file on disk via {@link WorkbookFidelityValidator}.
 */
@Component
public class SpreadsheetConversionEngine implements ConversionEngine {

    private static final Map<String, Set<String>> SUPPORTED_MATRIX = Map.of(
            "xlsx", Set.of("csv", "tsv", "pdf", "ods", "json", "yaml", "xml", "xlsx"),
            "xls", Set.of("xlsx", "csv", "tsv", "pdf", "ods", "json", "yaml", "xml"),
            "csv", Set.of("xlsx", "tsv", "ods", "pdf", "json", "yaml", "xml", "vcf"),
            "tsv", Set.of("csv", "xlsx", "ods", "pdf", "json", "yaml", "xml"),
            "ods", Set.of("xlsx", "csv", "tsv", "pdf", "json", "yaml", "xml")
    );

    @Override
    public String getName() {
        return "spreadsheet";
    }

    @Override
    public boolean supports(String sourceFormat, String targetFormat) {
        if (sourceFormat == null || targetFormat == null) {
            return false;
        }
        Set<String> targets = SUPPORTED_MATRIX.get(sourceFormat.toLowerCase(Locale.ROOT));
        return targets != null && targets.contains(targetFormat.toLowerCase(Locale.ROOT));
    }

    @Override
    public void convert(
            Path source,
            Path target,
            String sourceFormat,
            String targetFormat,
            ConversionOptions options,
            ProgressListener progressListener) throws IOException {
        convertWithReport(source, target, sourceFormat, targetFormat, options, progressListener);
    }

    /**
     * Executes conversion and inspects the actual generated output file to build a verified
     * {@link CompatibilityReport}.
     */
    public CompatibilityReport convertWithReport(
            Path source,
            Path target,
            String sourceFormat,
            String targetFormat,
            ConversionOptions options,
            ProgressListener progressListener) throws IOException {

        if (progressListener != null) {
            progressListener.onProgress(15);
        }

        String inFmt = sourceFormat == null ? "" : sourceFormat.trim().toLowerCase(Locale.ROOT);
        String outFmt = targetFormat == null ? "" : targetFormat.trim().toLowerCase(Locale.ROOT);

        WorkbookData workbook = SpreadsheetReader.read(source, inFmt, options);
        List<SheetData> selected = SpreadsheetWriter.selectSheets(workbook, options);
        if (selected.isEmpty()) {
            throw new ConversionException("NO_SHEETS_SELECTED: No matching worksheets were selected for conversion.");
        }

        if (progressListener != null) {
            progressListener.onProgress(55);
        }

        if ("xlsx".equals(inFmt) && "xlsx".equals(outFmt)) {
            convertNativeXlsxToXlsx(source, target, workbook, selected);
        } else {
            SpreadsheetWriter.write(workbook, target, outFmt, options);
        }

        if (progressListener != null) {
            progressListener.onProgress(90);
        }

        CompatibilityReport report = buildCompatibilityReport(workbook, selected, target, inFmt, outFmt, options);
        if (progressListener != null) {
            progressListener.onProgress(95);
        }
        return report;
    }

    private void convertNativeXlsxToXlsx(
            Path source,
            Path target,
            WorkbookData workbookData,
            List<SheetData> selectedSheets) throws IOException {

        SafeArchiveSupport.readZipEntries(source);

        Set<String> keepSheetNames = new HashSet<>();
        for (SheetData s : selectedSheets) {
            keepSheetNames.add(s.name());
        }

        boolean keepAll = selectedSheets.size() == workbookData.sheets().size();
        try (InputStream in = Files.newInputStream(source);
             XSSFWorkbook xwb = new XSSFWorkbook(in);
             OutputStream out = Files.newOutputStream(target)) {

            if (!keepAll) {
                for (int i = xwb.getNumberOfSheets() - 1; i >= 0; i--) {
                    if (!keepSheetNames.contains(xwb.getSheetName(i))) {
                        xwb.removeSheetAt(i);
                    }
                }
                if (xwb.getNumberOfSheets() > 0) {
                    xwb.setActiveSheet(0);
                }
            }

            XSSFFormulaEvaluator evaluator = xwb.getCreationHelper().createFormulaEvaluator();
            evaluator.setIgnoreMissingWorkbooks(true);
            for (int s = 0; s < xwb.getNumberOfSheets(); s++) {
                Sheet sheet = xwb.getSheetAt(s);
                for (Row row : sheet) {
                    for (Cell cell : row) {
                        if (cell.getCellType() == CellType.FORMULA) {
                            String formula = cell.getCellFormula();
                            CellType cachedType = cell.getCachedFormulaResultType();
                            try {
                                CellValue val = evaluator.evaluate(cell);
                                if (SpreadsheetFormulaHelper.shouldTrustPoiEvaluation(formula, cachedType, val)) {
                                    evaluator.evaluateFormulaCell(cell);
                                }
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
            }
            xwb.write(out);
        }
    }

    public static CompatibilityReport buildCompatibilityReport(
            WorkbookData wb,
            List<SheetData> selected,
            String inFmt,
            String outFmt,
            ConversionOptions options) {
        return buildCompatibilityReport(wb, selected, null, inFmt, outFmt, options);
    }

    public static CompatibilityReport buildCompatibilityReport(
            WorkbookData wb,
            List<SheetData> selected,
            Path target,
            String inFmt,
            String outFmt,
            ConversionOptions options) {
        return WorkbookFidelityValidator.validateAndBuildReport(wb, selected, target, inFmt, outFmt, options);
    }
}
