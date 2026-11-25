package com.code.acklet.converter.generator;

import com.code.acklet.converter.exception.ConversionFailedException;
import com.code.acklet.converter.generator.model.PdfDocumentModel;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

@Component
public class XlsxGenerator {

    public GenerationResult generate(PdfDocumentModel model) throws IOException {
        List<PdfDocumentModel.BlockModel> tableBlocks = model.getBlocks().stream()
                .filter(b -> "table".equalsIgnoreCase(b.getType()) && b.getRows() != null && !b.getRows().isEmpty())
                .toList();

        // Require at least one table with at least one data row (header + at least 1 data row, i.e. >= 2 rows)
        boolean hasDataRow = tableBlocks.stream().anyMatch(b -> b.getRows() != null && b.getRows().size() >= 2);
        if (tableBlocks.isEmpty() || !hasDataRow) {
            throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
        }

        try (Workbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {

            // Header style
            CellStyle headerStyle = workbook.createCellStyle();
            Font headerFont = workbook.createFont();
            headerFont.setBold(true);
            headerFont.setColor(IndexedColors.BLACK.getIndex());
            headerStyle.setFont(headerFont);
            headerStyle.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
            headerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            headerStyle.setBorderBottom(BorderStyle.MEDIUM);

            // Regular cell border style
            CellStyle dataStyle = workbook.createCellStyle();
            dataStyle.setBorderBottom(BorderStyle.THIN);
            dataStyle.setBorderTop(BorderStyle.THIN);
            dataStyle.setBorderLeft(BorderStyle.THIN);
            dataStyle.setBorderRight(BorderStyle.THIN);

            int tableIdx = 1;
            for (PdfDocumentModel.BlockModel tblBlock : tableBlocks) {
                String sheetName = "Table " + tableIdx++;
                Sheet sheet = workbook.createSheet(sheetName);
                List<List<String>> rows = tblBlock.getRows();

                int rIdx = 0;
                for (List<String> rowData : rows) {
                    Row row = sheet.createRow(rIdx);
                    boolean isHeader = (rIdx == 0);

                    for (int cIdx = 0; cIdx < rowData.size(); cIdx++) {
                        Cell cell = row.createCell(cIdx);
                        String raw = rowData.get(cIdx);
                        writeParsedCellValue(cell, raw, isHeader ? headerStyle : dataStyle);
                    }
                    rIdx++;
                }

                // Auto-size columns up to 30 characters width
                int maxCols = rows.stream().mapToInt(List::size).max().orElse(1);
                for (int c = 0; c < maxCols; c++) {
                    sheet.autoSizeColumn(c);
                    int currentWidth = sheet.getColumnWidth(c);
                    if (currentWidth < 3000) sheet.setColumnWidth(c, 3500);
                    if (currentWidth > 12000) sheet.setColumnWidth(c, 12000);
                }
            }

            workbook.write(baos);
            return GenerationResult.builder()
                    .data(baos.toByteArray())
                    .extension("xlsx")
                    .mimeType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                    .fidelity(model.getFidelity())
                    .build();
        }
    }

    private void writeParsedCellValue(Cell cell, String raw, CellStyle style) {
        cell.setCellStyle(style);
        if (raw == null || raw.isBlank()) {
            cell.setCellValue("");
            return;
        }

        String trimmed = raw.trim();
        // Check numeric (e.g. "123", "45.67", "$1,234.50")
        String numCandidate = trimmed.replaceAll("[$,]", "");
        try {
            double d = Double.parseDouble(numCandidate);
            cell.setCellValue(d);
            return;
        } catch (NumberFormatException ignored) {
        }

        cell.setCellValue(trimmed);
    }
}

