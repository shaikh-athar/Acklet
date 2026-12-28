package com.code.acklet.converter.generator;

import com.code.acklet.converter.exception.ConversionFailedException;
import com.code.acklet.converter.generator.model.PdfDocumentModel;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.List;

@Component
public class CsvGenerator {

    public GenerationResult generate(PdfDocumentModel model) {
        List<PdfDocumentModel.BlockModel> tableBlocks = model.getBlocks().stream()
                .filter(b -> "table".equalsIgnoreCase(b.getType()) && b.getRows() != null && !b.getRows().isEmpty())
                .toList();

        boolean hasDataRow = tableBlocks.stream().anyMatch(b -> b.getRows() != null && b.getRows().size() >= 2);
        if (tableBlocks.isEmpty() || !hasDataRow) {
            throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
        }

        StringBuilder sb = new StringBuilder();

        for (PdfDocumentModel.BlockModel tbl : tableBlocks) {
            for (List<String> row : tbl.getRows()) {
                for (int c = 0; c < row.size(); c++) {
                    sb.append(escapeCsv(row.get(c)));
                    if (c < row.size() - 1) sb.append(",");
                }
                sb.append("\n");
            }
            sb.append("\n"); // Separate tables
        }

        byte[] bytes = sb.toString().trim().getBytes(StandardCharsets.UTF_8);
        return GenerationResult.builder()
                .data(bytes)
                .extension("csv")
                .mimeType("text/csv")
                .fidelity(model.getFidelity())
                .build();
    }

    private String escapeCsv(String val) {
        if (val == null) return "\"\"";
        String escaped = val.replace("\"", "\"\"");
        if (val.contains(",") || val.contains("\n") || val.contains("\"")) {
            return "\"" + escaped + "\"";
        }
        return val;
    }
}

