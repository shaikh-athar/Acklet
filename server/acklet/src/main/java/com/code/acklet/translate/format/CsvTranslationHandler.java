package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.StructuralMetrics;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Mode B full-fidelity CSV handler preserving exact delimiter (comma/semicolon/tab/pipe),
 * quoting style, UTF-8 BOM, CRLF/LF line endings, row/column counts, formulas, numbers,
 * dates, URLs, and IDs/codes (unless explicit column indices are requested).
 */
@Component
public class CsvTranslationHandler implements FormatTranslationHandler {

    private static final Pattern NUMERIC_OR_DATE = Pattern.compile("^[+-]?\\d+(?:[.,]\\d+)*%?$|^(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})$");
    private static final Pattern URL_ONLY = Pattern.compile("^(?:https?://|mailto:)\\S+$", Pattern.CASE_INSENSITIVE);
    private static final Pattern CODE_OR_ID = Pattern.compile("^(?:[A-Z]{1,6}[-_]\\d{2,}|[A-Z0-9_-]*\\d+[A-Z0-9_-]*|[0-9a-fA-F]{8}-[0-9a-fA-F-]{27})$");

    @Override
    public TranslateFormat format() {
        return TranslateFormat.CSV;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        ParsedCsv parsed = parseCsv(meta.decodedText());
        Set<Integer> selectedCols = resolveColumnSelection(options);

        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;

        for (int r = 0; r < parsed.rows().size(); r++) {
            List<CsvCell> row = parsed.rows().get(r);
            for (int c = 0; c < row.size(); c++) {
                CsvCell cell = row.get(c);
                if (!isTranslatableCell(cell.value(), c, selectedCols)) continue;

                String addr = "row=" + (r + 1) + ";col=" + (c + 1);
                segments.add(SegmentUnit.builder()
                        .id("seg-" + segIdx)
                        .index(segIdx++)
                        .nodeAddress(addr)
                        .nodeKind("csv_cell")
                        .text(cell.value().trim())
                        .pageNumber(1)
                        .locationHint("Row " + (r + 1) + ", Col " + (c + 1))
                        .build());
            }
        }

        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.CSV)
                .pageCount(1)
                .charCount(charCount)
                .structuralMetrics(StructuralMetrics.builder()
                        .containerCount(1)
                        .rowCount(parsed.rows().size())
                        .columnCount(parsed.maxCols())
                        .build())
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
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        ParsedCsv parsed = parseCsv(meta.decodedText());
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);
        boolean bilingual = options != null && options.isBilingualOutput();

        StringBuilder out = new StringBuilder(meta.decodedText().length());
        for (int r = 0; r < parsed.rows().size(); r++) {
            List<CsvCell> row = parsed.rows().get(r);
            for (int c = 0; c < row.size(); c++) {
                if (c > 0) out.append(parsed.delimiter());
                CsvCell cell = row.get(c);
                String addr = "row=" + (r + 1) + ";col=" + (c + 1);
                String tgt = byAddress.get(addr);
                if (tgt == null) {
                    out.append(cell.rawToken());
                } else {
                    String val = bilingual ? (cell.value().trim() + " / " + tgt) : tgt;
                    boolean needQuote = cell.quoted()
                            || val.indexOf(parsed.delimiter()) >= 0
                            || val.indexOf('"') >= 0
                            || val.indexOf('\n') >= 0
                            || val.indexOf('\r') >= 0;
                    if (needQuote) {
                        out.append('"').append(val.replace("\"", "\"\"")).append('"');
                    } else {
                        out.append(val);
                    }
                }
            }
            if (r < parsed.rows().size() - 1) {
                out.append('\n');
            }
        }
        if (meta.trailingNewline()) {
            out.append('\n');
        }
        NodeAddressSupport.writeTextWithMeta(target, out.toString(), meta);
    }

    public char detectDelimiter(String normalized) {
        String firstLine = normalized.split("\n", 2)[0];
        char[] candidates = {',', ';', '\t', '|'};
        char best = ',';
        int bestCount = -1;
        for (char d : candidates) {
            int count = countOutsideQuotes(firstLine, d);
            if (count > bestCount) {
                bestCount = count;
                best = d;
            }
        }
        return bestCount > 0 ? best : ',';
    }

    private int countOutsideQuotes(String line, char delim) {
        boolean inQ = false;
        int cnt = 0;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') inQ = !inQ;
            else if (ch == delim && !inQ) cnt++;
        }
        return cnt;
    }

    public record CsvCell(String rawToken, String value, boolean quoted) {}
    public record ParsedCsv(char delimiter, List<List<CsvCell>> rows, int maxCols) {}

    public ParsedCsv parseCsv(String decoded) {
        String norm = decoded.replace("\r\n", "\n").replace("\r", "\n");
        if (norm.endsWith("\n")) {
            norm = norm.substring(0, norm.length() - 1);
        }
        char delim = detectDelimiter(norm);
        List<List<CsvCell>> rows = new ArrayList<>();
        List<CsvCell> currentRow = new ArrayList<>();

        int i = 0;
        int len = norm.length();
        while (i <= len) {
            if (i == len) {
                if (!currentRow.isEmpty()) {
                    rows.add(currentRow);
                }
                break;
            }
            boolean startsWithQuote = norm.charAt(i) == '"';
            if (startsWithQuote) {
                int start = i;
                i++;
                StringBuilder val = new StringBuilder();
                while (i < len) {
                    char c = norm.charAt(i);
                    if (c == '"') {
                        if (i + 1 < len && norm.charAt(i + 1) == '"') {
                            val.append('"');
                            i += 2;
                        } else {
                            i++;
                            break;
                        }
                    } else {
                        val.append(c);
                        i++;
                    }
                }
                String rawTok = norm.substring(start, i);
                currentRow.add(new CsvCell(rawTok, val.toString(), true));
            } else {
                int start = i;
                while (i < len && norm.charAt(i) != delim && norm.charAt(i) != '\n') {
                    i++;
                }
                String tok = norm.substring(start, i);
                currentRow.add(new CsvCell(tok, tok, false));
            }

            if (i < len && norm.charAt(i) == delim) {
                i++;
                if (i == len) {
                    currentRow.add(new CsvCell("", "", false));
                    rows.add(currentRow);
                    break;
                }
            } else if (i < len && norm.charAt(i) == '\n') {
                rows.add(currentRow);
                currentRow = new ArrayList<>();
                i++;
                if (i == len) {
                    break;
                }
            }
        }

        int maxCols = rows.stream().mapToInt(List::size).max().orElse(0);
        return new ParsedCsv(delim, rows, maxCols);
    }

    private Set<Integer> resolveColumnSelection(TranslateOptions options) {
        if (options == null || options.getTranslateColumns() == null || options.getTranslateColumns().isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(options.getTranslateColumns());
    }

    private boolean isTranslatableCell(String cell, int colIndex, Set<Integer> selectedCols) {
        if (cell == null) return false;
        String trimmed = cell.trim();
        if (trimmed.isEmpty()) return false;
        if (trimmed.startsWith("=")) return false; // formula never translated
        boolean colExplicitlySelected = selectedCols.contains(colIndex) || selectedCols.contains(colIndex + 1);
        if (!colExplicitlySelected) {
            if (NUMERIC_OR_DATE.matcher(trimmed).matches()) return false;
            if (URL_ONLY.matcher(trimmed).matches()) return false;
            if (CODE_OR_ID.matcher(trimmed).matches()) return false;
        }
        return trimmed.codePoints().anyMatch(Character::isLetter);
    }
}
