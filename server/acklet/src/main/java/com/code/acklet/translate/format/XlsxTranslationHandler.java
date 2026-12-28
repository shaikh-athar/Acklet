package com.code.acklet.translate.format;

import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.translate.model.SupportedLanguages;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.util.CellReference;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFPicture;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mode B full-fidelity XLSX writer preserving formulas, number formats, data types,
 * merged cells, charts, named ranges, and data validations while translating string cells
 * (and sheet names only when enabled). Flags formula text literals in the QA report.
 */
@Component
public class XlsxTranslationHandler implements FormatTranslationHandler {

    private static final Pattern CODE_OR_ID = Pattern.compile("^(?:[A-Z]{1,6}[-_]\\d{2,}|[A-Z0-9_-]{3,20}\\d+[A-Z0-9_-]*|[0-9a-fA-F]{8}-[0-9a-fA-F-]{27})$");
    private static final Pattern NUMERIC_OR_DATE = Pattern.compile("^[+-]?\\d+(?:[.,]\\d+)*%?$|^(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})$");
    private static final Pattern URL_ONLY = Pattern.compile("^(?:https?://|mailto:)\\S+$", Pattern.CASE_INSENSITIVE);
    private static final Pattern FORMULA_STRING_LITERAL = Pattern.compile("\"((?:[^\"]|\"\")*)\"");

    @Override
    public TranslateFormat format() {
        return TranslateFormat.XLSX;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        SafeArchiveSupport.readZipEntries(source);
        boolean translateSheetNames = options != null && options.isTranslateSheetNames();

        List<SegmentUnit> segments = new ArrayList<>();
        List<String> formulaLiteralFlags = new ArrayList<>();
        int imageCount = 0;
        int chartCount = 0;
        int sheetCount;
        int segIdx = 0;

        try (InputStream is = Files.newInputStream(source);
             XSSFWorkbook wb = new XSSFWorkbook(is)) {
            sheetCount = wb.getNumberOfSheets();

            for (int s = 0; s < sheetCount; s++) {
                XSSFSheet sheet = wb.getSheetAt(s);
                String sheetName = sheet.getSheetName();

                XSSFDrawing drawing = sheet.getDrawingPatriarch();
                if (drawing != null) {
                    chartCount += drawing.getCharts() != null ? drawing.getCharts().size() : 0;
                    if (drawing.getShapes() != null) {
                        for (var sh : drawing.getShapes()) {
                            if (sh instanceof XSSFPicture) imageCount++;
                        }
                    }
                }

                if (translateSheetNames && sheetName != null && !sheetName.isBlank()) {
                    String addr = "sheet=" + s + ";kind=sheetName";
                    segments.add(SegmentUnit.builder()
                            .id("seg-" + segIdx)
                            .index(segIdx++)
                            .nodeAddress(addr)
                            .nodeKind("sheetName")
                            .text(sheetName)
                            .pageNumber(s + 1)
                            .locationHint("Sheet tab " + (s + 1))
                            .build());
                }

                for (Row row : sheet) {
                    for (Cell cell : row) {
                        String ref = new CellReference(cell.getRowIndex(), cell.getColumnIndex()).formatAsString();
                        if (cell.getCellType() == CellType.FORMULA) {
                            String formula = cell.getCellFormula();
                            if (containsTranslatableFormulaLiteral(formula)) {
                                formulaLiteralFlags.add(sheetName + "!" + ref + ": =" + formula);
                            }
                            continue;
                        }
                        if (cell.getCellType() != CellType.STRING) continue;
                        String raw = cell.getStringCellValue();
                        if (!isTranslatableCellText(raw)) continue;

                        String addr = "sheet=" + s + ";cell=" + ref + ";formula=false";
                        segments.add(SegmentUnit.builder()
                                .id("seg-" + segIdx)
                                .index(segIdx++)
                                .nodeAddress(addr)
                                .nodeKind("cell")
                                .text(raw.trim())
                                .pageNumber(s + 1)
                                .locationHint(sheetName + "!" + ref)
                                .build());
                    }
                }
            }
        }

        int charCount = segments.stream().mapToInt(s -> s.getText() == null ? 0 : s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.XLSX)
                .pageCount(Math.max(1, sheetCount))
                .charCount(charCount)
                .imageCount(imageCount)
                .chartCount(chartCount)
                .formulaLiteralFlags(formulaLiteralFlags)
                .segments(segments)
                .build();
        NodeAddressSupport.populateAddressMap(doc);
        return doc;
    }

    @Override
    public void rebuild(
            Path source,
            Path target,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            String targetLanguage,
            TranslateOptions options
    ) throws Exception {
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);
        boolean bilingual = options != null && options.isBilingualOutput();
        boolean translateSheetNames = options != null && options.isTranslateSheetNames();
        boolean rtl = SupportedLanguages.isRtl(targetLanguage);

        try (InputStream is = Files.newInputStream(source);
             XSSFWorkbook wb = new XSSFWorkbook(is)) {
            Set<String> usedSheetNames = new HashSet<>();
            for (int i = 0; i < wb.getNumberOfSheets(); i++) {
                usedSheetNames.add(wb.getSheetName(i));
            }

            for (int s = 0; s < wb.getNumberOfSheets(); s++) {
                XSSFSheet sheet = wb.getSheetAt(s);
                if (rtl) {
                    sheet.setRightToLeft(true);
                }

                for (Row row : sheet) {
                    for (Cell cell : row) {
                        if (cell.getCellType() != CellType.STRING) continue;
                        String ref = new CellReference(cell.getRowIndex(), cell.getColumnIndex()).formatAsString();
                        String addr = "sheet=" + s + ";cell=" + ref + ";formula=false";
                        String tgt = byAddress.get(addr);
                        if (tgt == null) continue;
                        String orig = cell.getStringCellValue();
                        String finalVal = bilingual ? (orig.trim() + " / " + tgt) : tgt;
                        cell.setCellValue(finalVal);

                        double colChars = Math.max(4.0, sheet.getColumnWidth(cell.getColumnIndex()) / 256.0);
                        boolean wrap = cell.getCellStyle() != null && cell.getCellStyle().getWrapText();
                        boolean overflow = false;
                        if (!wrap) {
                            overflow = finalVal.length() > colChars * 1.15 && finalVal.length() > orig.length() + 4;
                        } else if (row.getHeightInPoints() > 0) {
                            double neededLines = Math.ceil(finalVal.length() / colChars);
                            double maxLines = Math.max(1.0, row.getHeightInPoints() / 13.5);
                            overflow = neededLines > maxLines * 1.25;
                        }
                        if (overflow) {
                            SegmentUnit seg = NodeAddressSupport.findSegmentByAddress(extracted, addr);
                            if (seg != null) {
                                seg.setOverflowFlagged(true);
                                if (!seg.getValidationIssues().contains("XLSX_CELL_OVERFLOW")) {
                                    seg.getValidationIssues().add("XLSX_CELL_OVERFLOW");
                                }
                            }
                        }
                    }
                }

                if (translateSheetNames) {
                    String nameAddr = "sheet=" + s + ";kind=sheetName";
                    String newName = byAddress.get(nameAddr);
                    if (newName != null && !newName.isBlank()) {
                        String sanitized = sanitizeExcelSheetName(newName, usedSheetNames, wb.getSheetName(s));
                        wb.setSheetName(s, sanitized);
                    }
                }
            }

            try (OutputStream os = Files.newOutputStream(target)) {
                wb.write(os);
            }
        }
    }

    private boolean isTranslatableCellText(String val) {
        if (val == null) return false;
        String trimmed = val.trim();
        if (trimmed.isEmpty()) return false;
        if (trimmed.startsWith("=")) return false;
        if (NUMERIC_OR_DATE.matcher(trimmed).matches()) return false;
        if (URL_ONLY.matcher(trimmed).matches()) return false;
        if (CODE_OR_ID.matcher(trimmed).matches()) return false;
        return trimmed.codePoints().anyMatch(Character::isLetter);
    }

    private boolean containsTranslatableFormulaLiteral(String formula) {
        if (formula == null || formula.isBlank()) return false;
        Matcher m = FORMULA_STRING_LITERAL.matcher(formula);
        while (m.find()) {
            String lit = m.group(1).trim();
            if (lit.codePoints().anyMatch(Character::isLetter) && !NUMERIC_OR_DATE.matcher(lit).matches()) {
                return true;
            }
        }
        return false;
    }

    private String sanitizeExcelSheetName(String candidate, Set<String> usedNames, String originalName) {
        usedNames.remove(originalName);
        String cleaned = candidate.replaceAll("[\\\\/:*?\\[\\]]", " ").replaceAll("\\s+", " ").trim();
        if (cleaned.isEmpty()) cleaned = originalName;
        if (cleaned.length() > 31) cleaned = cleaned.substring(0, 31).trim();
        String finalName = cleaned;
        int n = 2;
        while (usedNames.contains(finalName)) {
            String suffix = " (" + (n++) + ")";
            int maxBase = Math.max(1, 31 - suffix.length());
            finalName = cleaned.substring(0, Math.min(cleaned.length(), maxBase)) + suffix;
        }
        usedNames.add(finalName);
        return finalName;
    }
}
