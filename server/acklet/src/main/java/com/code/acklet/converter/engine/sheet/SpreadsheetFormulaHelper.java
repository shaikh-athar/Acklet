package com.code.acklet.converter.engine.sheet;

import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.*;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.CellValue;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cross-format formula translation, structured-reference resolver, directed dependency-graph
 * cycle detector, compatibility analyzer, and POI evaluation guard supporting Excel OOXML,
 * OASIS OpenFormula 1.2 (ODS / LibreOffice Calc), and Google Sheets across arbitrary workbooks.
 */
public final class SpreadsheetFormulaHelper {

    private static final Pattern XLFN_PREFIX_PATTERN = Pattern.compile("_(?:xlfn|xludf|xlws)\\.", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXTERNAL_WORKBOOK_REF_PATTERN = Pattern.compile("\\[[^\\]]+\\.(?:xlsx?|xlsm|xlsb|ods|csv)\\]", Pattern.CASE_INSENSITIVE);
    // Matches A1, A1:B5, $A$1:$Z$99, whole-column $A:$D / A:A, and whole-row $1:$10 / 2:5 with quoted or Unicode sheet names
    private static final Pattern EXCEL_FORMULA_REF_PATTERN = Pattern.compile(
            "(?:(?:'((?:[^']|'')+)'|([\\p{L}\\p{N}_]+))!)?"
                    + "(\\$?[A-Za-z]{1,3}\\$?\\d+(?::\\$?[A-Za-z]{1,3}\\$?\\d+)?"
                    + "|\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3}"
                    + "|\\$?\\d+:\\$?\\d+)(?!\\()");
    private static final Pattern STRUCTURED_TABLE_REF_PATTERN = Pattern.compile(
            "\\b([\\p{L}_][\\p{L}\\p{N}_.]*)\\[([^\\]]+(?:\\],\\[[^\\]]+)*)\\]");
    private static final Pattern FUNCTION_CALL_PATTERN = Pattern.compile("\\b([A-Za-z_][A-Za-z0-9_.]*)\\s*\\(");
    private static final Pattern UNARY_ARRAY_COERCION_PATTERN = Pattern.compile(
            "--\\s*\\([^)]*(?:<=|>=|<>|<|>|=)|SUMPRODUCT\\s*\\([^)]*(?:<=|>=|<>|<|>|=)",
            Pattern.CASE_INSENSITIVE);

    private static final Set<String> EXCEL_ONLY_OR_LIMITED_ODS_FUNCTIONS = Set.of(
            "XLOOKUP", "XMATCH", "FILTER", "UNIQUE", "SORT", "SORTBY",
            "SEQUENCE", "RANDARRAY", "LAMBDA", "LET", "MAP", "REDUCE",
            "SCAN", "BYROW", "BYCOL", "MAKEARRAY", "TAKE", "DROP",
            "CHOOSECOLS", "CHOOSEROWS", "EXPAND", "HSTACK", "VSTACK",
            "TEXTSPLIT", "TEXTBEFORE", "TEXTAFTER", "VALUETOTEXT", "ARRAYTOTEXT",
            "IMAGE", "STOCKHISTORY", "CUBEVALUE", "CUBEMEMBER", "RTD"
    );

    private SpreadsheetFormulaHelper() {}

    public record FormulaDiagnostics(
            boolean hasExternalRef,
            boolean hasUnaryArrayCoercion,
            boolean hasStructuredTableRef,
            List<String> limitedCompatibilityFunctions,
            List<String> warnings) {

        public boolean hasWarnings() {
            return warnings != null && !warnings.isEmpty();
        }
    }

    public record WorkbookDependencyReport(
            int totalFormulas,
            int totalEdges,
            int crossSheetEdges,
            int externalRefCount,
            List<String> circularChains,
            List<String> compatibilityIssues) {}

    /**
     * Inspects a formula expression for external references, array coercion constructs
     * that POI evaluates inaccurately, and functions that may lack parity across ODS / Google Sheets.
     */
    public static FormulaDiagnostics analyzeFormula(String formula) {
        if (formula == null || formula.isBlank()) {
            return new FormulaDiagnostics(false, false, false, List.of(), List.of());
        }
        String normalized = XLFN_PREFIX_PATTERN.matcher(toExcelFormula(formula)).replaceAll("");
        String stripped = stripQuotedLiterals(normalized);
        boolean extRef = EXTERNAL_WORKBOOK_REF_PATTERN.matcher(normalized).find();
        boolean unaryArray = UNARY_ARRAY_COERCION_PATTERN.matcher(normalized).find();
        boolean structuredRef = !extRef && STRUCTURED_TABLE_REF_PATTERN.matcher(stripped).find();

        Set<String> limitedFuncs = new LinkedHashSet<>();
        Matcher m = FUNCTION_CALL_PATTERN.matcher(stripped);
        while (m.find()) {
            String fn = m.group(1).toUpperCase(Locale.ROOT);
            if (EXCEL_ONLY_OR_LIMITED_ODS_FUNCTIONS.contains(fn)) {
                limitedFuncs.add(fn);
            }
        }

        List<String> warnings = new ArrayList<>();
        if (extRef) {
            warnings.add("External workbook reference detected; cached value retained without live external recalculation.");
        }
        if (structuredRef) {
            warnings.add("Structured Excel table reference detected; resolved to standard A1 coordinates when possible.");
        }
        if (unaryArray) {
            warnings.add("Boolean array coercion (--(expr)) translated to ((expr)*1) for ODS/Sheets compatibility; valid cached value preserved.");
        }
        if (!limitedFuncs.isEmpty()) {
            warnings.add("Modern/Excel-specific function(s) " + String.join(", ", limitedFuncs)
                    + " preserved with cached results; verify target engine compatibility.");
        }
        return new FormulaDiagnostics(extRef, unaryArray, structuredRef, List.copyOf(limitedFuncs), List.copyOf(warnings));
    }

    /**
     * Guards against overwriting a valid workbook cached value when POI's evaluator produces
     * an error OR mis-evaluates boolean array coercion such as {@code SUMPRODUCT(--(A1:A10<B1:B10))}.
     */
    public static boolean shouldTrustPoiEvaluation(
            String formula,
            CellType cachedType,
            CellValue evaluated) {
        if (evaluated == null) {
            return false;
        }
        if (evaluated.getCellType() == CellType.ERROR) {
            return cachedType == CellType.ERROR || cachedType == CellType._NONE;
        }
        if (formula == null || formula.isBlank()) {
            return true;
        }
        FormulaDiagnostics diag = analyzeFormula(formula);
        if (diag.hasExternalRef() && cachedType != CellType._NONE && cachedType != CellType.ERROR) {
            return false;
        }
        if (diag.hasUnaryArrayCoercion() && cachedType != CellType._NONE && cachedType != CellType.ERROR) {
            return false;
        }
        return true;
    }

    /**
     * Converts any OpenFormula ({@code of:=}) or Excel formula into clean Excel OOXML formula syntax
     * (without leading {@code =}).
     */
    public static String toExcelFormula(String rawFormula) {
        if (rawFormula == null || rawFormula.isBlank()) {
            return null;
        }
        String f = rawFormula.trim();
        if (f.startsWith("of:=")) {
            f = f.substring(4);
        } else if (f.startsWith("=")) {
            f = f.substring(1);
        }

        StringBuilder out = new StringBuilder(f.length());
        boolean inQuotes = false;
        int braceDepth = 0;
        int len = f.length();

        for (int i = 0; i < len; i++) {
            char ch = f.charAt(i);
            if (ch == '"') {
                inQuotes = !inQuotes;
                out.append(ch);
            } else if (!inQuotes && ch == '{') {
                braceDepth++;
                out.append(ch);
            } else if (!inQuotes && ch == '}' && braceDepth > 0) {
                braceDepth--;
                out.append(ch);
            } else if (!inQuotes && ch == '[' && !looksLikeExternalWorkbookPrefix(f, i)) {
                int close = f.indexOf(']', i + 1);
                if (close > i) {
                    String inner = f.substring(i + 1, close);
                    out.append(convertOpenFormulaRefToExcel(inner));
                    i = close;
                    continue;
                }
                out.append(ch);
            } else if (!inQuotes && braceDepth == 0 && ch == ';') {
                out.append(',');
            } else {
                out.append(ch);
            }
        }
        return out.toString();
    }

    /**
     * Translates an Excel or OpenFormula expression into strict OASIS OpenFormula 1.2 syntax
     * (without leading {@code of:=}) compatible with LibreOffice Calc and Google Sheets ODS import:
     * <ul>
     *   <li>Same-sheet ranges: {@code [.A1:.B2]}</li>
     *   <li>Cross-sheet ranges: {@code [Sheet.A1:Sheet.B2]} (sheet repeated on both endpoints)</li>
     *   <li>Argument separators: {@code ;}</li>
     *   <li>Boolean double-negation array coercion {@code --(cond)} -> {@code ((cond)*1)}</li>
     *   <li>Strips {@code _xlfn.} / {@code _xludf.} compatibility prefixes</li>
     * </ul>
     */
    public static String toOpenFormula(String rawFormula) {
        if (rawFormula == null || rawFormula.isBlank()) {
            return "";
        }
        String excel = toExcelFormula(rawFormula);
        if (excel == null) {
            return "";
        }
        excel = XLFN_PREFIX_PATTERN.matcher(excel).replaceAll("");
        excel = rewriteUnaryArrayNegations(excel);

        StringBuilder out = new StringBuilder(excel.length() + 16);
        boolean inQuotes = false;
        int segmentStart = 0;

        for (int i = 0; i <= excel.length(); i++) {
            boolean end = (i == excel.length());
            char ch = end ? '\0' : excel.charAt(i);
            if (!end && ch == '"') {
                if (!inQuotes) {
                    if (i > segmentStart) {
                        out.append(rewriteSegmentToOpenFormula(excel.substring(segmentStart, i)));
                    }
                    segmentStart = i;
                    inQuotes = true;
                } else {
                    out.append(excel, segmentStart, i + 1);
                    segmentStart = i + 1;
                    inQuotes = false;
                }
            } else if (end && i > segmentStart) {
                String tail = excel.substring(segmentStart, i);
                out.append(inQuotes ? tail : rewriteSegmentToOpenFormula(tail));
            }
        }
        return out.toString();
    }

    /**
     * Formats an Excel range reference (e.g. {@code Employees!$D$2:$D$4}) into valid ODF
     * {@code table:cell-range-address} syntax ({@code Employees.$D$2:Employees.$D$4}) without brackets.
     */
    public static String toOdsRangeAddress(String excelRef) {
        if (excelRef == null || excelRef.isBlank()) {
            return "";
        }
        return toOpenFormula(excelRef).replace("[", "").replace("]", "");
    }

    private static boolean looksLikeExternalWorkbookPrefix(String f, int openIdx) {
        int close = f.indexOf(']', openIdx + 1);
        if (close <= openIdx) {
            return false;
        }
        String inside = f.substring(openIdx + 1, close).toLowerCase(Locale.ROOT);
        return inside.contains(".xls") || inside.contains(".ods") || inside.contains(".csv");
    }

    private static String convertOpenFormulaRefToExcel(String inner) {
        String s = inner.trim();
        if (s.startsWith(".")) {
            return s.substring(1).replace(":.", ":");
        }
        int dotIdx = findUnquotedDot(s);
        if (dotIdx > 0) {
            String rawSheet = s.substring(0, dotIdx);
            String sheetName = formatExcelSheetPrefix(rawSheet);
            String cellPart = s.substring(dotIdx + 1).replace(":.", ":");
            int colon = cellPart.indexOf(':');
            if (colon > 0) {
                String left = cellPart.substring(0, colon);
                String right = cellPart.substring(colon + 1);
                int rightDot = findUnquotedDot(right);
                if (rightDot >= 0) {
                    right = right.substring(rightDot + 1);
                }
                cellPart = left + ":" + right;
            }
            return sheetName + "!" + cellPart;
        }
        return s.replace(":.", ":");
    }

    private static int findUnquotedDot(String s) {
        boolean inSingle = false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\'') {
                inSingle = !inSingle;
            } else if (!inSingle && c == '.') {
                return i;
            }
        }
        return -1;
    }

    private static String formatExcelSheetPrefix(String rawSheet) {
        String t = rawSheet.trim();
        if (t.startsWith("'") && t.endsWith("'") && t.length() >= 2) {
            String inner = t.substring(1, t.length() - 1);
            if (inner.matches("[\\p{L}\\p{N}_]+")) {
                return inner;
            }
            return t;
        }
        if (t.matches("[\\p{L}\\p{N}_]+")) {
            return t;
        }
        return "'" + t.replace("'", "''") + "'";
    }

    private static String rewriteSegmentToOpenFormula(String seg) {
        StringBuilder sb = new StringBuilder(seg.length() + 12);
        int bracketDepth = 0;
        int runStart = 0;
        for (int i = 0; i <= seg.length(); i++) {
            boolean end = (i == seg.length());
            char ch = end ? '\0' : seg.charAt(i);
            if (!end && ch == '[') {
                if (bracketDepth == 0 && i > runStart) {
                    sb.append(convertExcelRefsAndCommas(seg.substring(runStart, i)));
                }
                bracketDepth++;
                if (bracketDepth == 1) {
                    runStart = i;
                }
            } else if (!end && ch == ']' && bracketDepth > 0) {
                bracketDepth--;
                if (bracketDepth == 0) {
                    sb.append(seg, runStart, i + 1);
                    runStart = i + 1;
                }
            } else if (end && i > runStart) {
                String tail = seg.substring(runStart, i);
                sb.append(bracketDepth > 0 ? tail : convertExcelRefsAndCommas(tail));
            }
        }
        return sb.toString();
    }

    private static String convertExcelRefsAndCommas(String segment) {
        Matcher matcher = EXCEL_FORMULA_REF_PATTERN.matcher(segment);
        StringBuilder sb = new StringBuilder(segment.length() + 8);
        int lastEnd = 0;
        while (matcher.find()) {
            int start = matcher.start();
            if (start > 0 && Character.isLetterOrDigit(segment.charAt(start - 1))
                    && matcher.group(1) == null && matcher.group(2) == null) {
                continue;
            }
            sb.append(segment.substring(lastEnd, start).replace(',', ';'));
            String quotedSheet = matcher.group(1);
            String plainSheet = matcher.group(2);
            String cellOrRange = matcher.group(3);

            String odfSheetPrefix;
            if (quotedSheet != null) {
                odfSheetPrefix = "'" + quotedSheet + "'.";
            } else if (plainSheet != null) {
                odfSheetPrefix = plainSheet + ".";
            } else {
                odfSheetPrefix = ".";
            }

            sb.append('[');
            int colon = cellOrRange.indexOf(':');
            if (colon > 0) {
                String leftCell = cellOrRange.substring(0, colon);
                String rightCell = cellOrRange.substring(colon + 1);
                sb.append(odfSheetPrefix).append(leftCell)
                        .append(':').append(odfSheetPrefix).append(rightCell);
            } else {
                sb.append(odfSheetPrefix).append(cellOrRange);
            }
            sb.append(']');
            lastEnd = matcher.end();
        }
        if (lastEnd < segment.length()) {
            sb.append(segment.substring(lastEnd).replace(',', ';'));
        }
        return sb.toString();
    }

    private static String rewriteUnaryArrayNegations(String expr) {
        if (!expr.contains("--(") && !expr.contains("-- (")) {
            return expr;
        }
        StringBuilder out = new StringBuilder(expr.length() + 8);
        boolean inQuotes = false;
        for (int i = 0; i < expr.length(); i++) {
            char ch = expr.charAt(i);
            if (ch == '"') {
                inQuotes = !inQuotes;
                out.append(ch);
                continue;
            }
            if (!inQuotes && ch == '-' && i + 1 < expr.length() && expr.charAt(i + 1) == '-') {
                int j = i + 2;
                while (j < expr.length() && Character.isWhitespace(expr.charAt(j))) {
                    j++;
                }
                if (j < expr.length() && expr.charAt(j) == '(') {
                    int close = findMatchingParen(expr, j);
                    if (close > j) {
                        String inner = expr.substring(j, close + 1);
                        if (inner.contains("<") || inner.contains(">") || inner.contains("=")) {
                            out.append('(').append(inner).append("*1)");
                            i = close;
                            continue;
                        }
                    }
                }
            }
            out.append(ch);
        }
        return out.toString();
    }

    private static int findMatchingParen(String s, int openIdx) {
        int depth = 0;
        boolean inQuotes = false;
        for (int i = openIdx; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"') {
                inQuotes = !inQuotes;
            } else if (!inQuotes) {
                if (c == '(') depth++;
                else if (c == ')') {
                    depth--;
                    if (depth == 0) return i;
                }
            }
        }
        return -1;
    }

    private static String stripQuotedLiterals(String s) {
        StringBuilder sb = new StringBuilder(s.length());
        boolean inQ = false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"') {
                inQ = !inQ;
                sb.append(' ');
            } else {
                sb.append(inQ ? ' ' : c);
            }
        }
        return sb.toString();
    }

    /**
     * Resolves Excel structured table references (e.g. {@code Table1[Amount]}) into explicit A1
     * range coordinates for OpenFormula/ODS and cross-format engine portability.
     */
    public static String resolveStructuredTableRefs(
            String formula,
            Map<String, Map<String, String>> tableColumnRanges) {
        if (formula == null || formula.isBlank() || tableColumnRanges == null || tableColumnRanges.isEmpty()) {
            return formula;
        }
        Matcher m = STRUCTURED_TABLE_REF_PATTERN.matcher(formula);
        if (!m.find()) {
            return formula;
        }
        m.reset();
        StringBuilder sb = new StringBuilder(formula.length() + 16);
        int last = 0;
        while (m.find()) {
            String tbl = m.group(1);
            String colSpec = m.group(2);
            Map<String, String> cols = tableColumnRanges.get(tbl.toLowerCase(Locale.ROOT));
            String resolved = cols != null ? cols.get(colSpec.trim().toLowerCase(Locale.ROOT)) : null;
            if (resolved != null) {
                sb.append(formula, last, m.start()).append(resolved);
                last = m.end();
            }
        }
        if (last == 0) {
            return formula;
        }
        sb.append(formula, last, formula.length());
        return sb.toString();
    }

    /**
     * Normalizes a formula expression into canonical Excel syntax for cross-format equality verification
     * across XLSX, XLS, and ODS without false mismatches on whitespace, {@code =}/{@code of:=}, or {@code _xlfn.}.
     */
    public static String canonicalFormula(String rawFormula) {
        if (rawFormula == null || rawFormula.isBlank()) {
            return "";
        }
        String excel = toExcelFormula(rawFormula);
        if (excel == null) {
            return "";
        }
        excel = XLFN_PREFIX_PATTERN.matcher(excel).replaceAll("").trim();
        StringBuilder sb = new StringBuilder(excel.length());
        boolean inQ = false;
        boolean inSingle = false;
        for (int i = 0; i < excel.length(); i++) {
            char c = excel.charAt(i);
            if (c == '"' && !inSingle) {
                inQ = !inQ;
                sb.append(c);
            } else if (c == '\'' && !inQ) {
                inSingle = !inSingle;
                sb.append(c);
            } else if (inQ || inSingle) {
                sb.append(c);
            } else if (!Character.isWhitespace(c)) {
                sb.append(Character.toUpperCase(c));
            }
        }
        return sb.toString();
    }

    public static boolean formulasEquivalent(String a, String b) {
        String ca = canonicalFormula(a);
        String cb = canonicalFormula(b);
        if (ca.equals(cb)) {
            return true;
        }
        // Account for intentional --(cond) -> ((cond)*1) OpenFormula normalization
        String caCoerced = canonicalFormula(rewriteUnaryArrayNegations(toExcelFormula(a)));
        String cbCoerced = canonicalFormula(rewriteUnaryArrayNegations(toExcelFormula(b)));
        return caCoerced.equals(cbCoerced);
    }

    /**
     * Constructs a full directed formula dependency graph across all worksheets and named ranges
     * and detects circular dependency chains via 3-color DFS without hardcoding any sheet layout.
     */
    public static WorkbookDependencyReport analyzeWorkbookDependencies(
            List<SheetData> sheets,
            List<NamedRangeInfo> namedRanges) {
        if (sheets == null || sheets.isEmpty()) {
            return new WorkbookDependencyReport(0, 0, 0, 0, List.of(), List.of());
        }

        Map<String, Integer> sheetMaxRow = new HashMap<>();
        Map<String, Integer> sheetMaxCol = new HashMap<>();
        Set<String> formulaCells = new LinkedHashSet<>();
        Map<String, String> formulaByNode = new HashMap<>();
        Map<String, String> sheetNameByNode = new HashMap<>();

        for (SheetData s : sheets) {
            int maxR = 0;
            int maxC = Math.max(0, s.maxColumnCount() - 1);
            for (RowData r : s.rows()) {
                if (r.rowIndex() > maxR) maxR = r.rowIndex();
                for (CellData c : r.cells()) {
                    if (c.hasFormula()) {
                        String key = nodeKey(s.name(), r.rowIndex(), c.columnIndex());
                        formulaCells.add(key);
                        formulaByNode.put(key, c.formula());
                        sheetNameByNode.put(key, s.name());
                    }
                }
            }
            sheetMaxRow.put(s.name().toLowerCase(Locale.ROOT), maxR);
            sheetMaxCol.put(s.name().toLowerCase(Locale.ROOT), maxC);
        }

        Map<String, String> namedExprMap = new HashMap<>();
        if (namedRanges != null) {
            for (NamedRangeInfo nr : namedRanges) {
                if (nr.name() != null && nr.refersToFormula() != null) {
                    namedExprMap.put(nr.name().toUpperCase(Locale.ROOT), nr.refersToFormula());
                }
            }
        }

        Map<String, Set<String>> graph = new LinkedHashMap<>();
        int totalEdges = 0;
        int crossSheetEdges = 0;
        int externalRefCount = 0;
        List<String> issues = new ArrayList<>();

        for (String node : formulaCells) {
            String srcSheet = sheetNameByNode.get(node);
            String expr = toExcelFormula(formulaByNode.get(node));
            if (expr == null) continue;

            FormulaDiagnostics diag = analyzeFormula(expr);
            if (diag.hasExternalRef()) {
                externalRefCount++;
                issues.add(node + ": external workbook reference preserved with cached value.");
            }
            if (!diag.limitedCompatibilityFunctions().isEmpty()) {
                issues.add(node + ": uses Excel-specific function(s) " + String.join(", ", diag.limitedCompatibilityFunctions()));
            }

            // Expand named range identifiers inside formula into dependency edges as well
            String expandedExpr = expandNamedRangesInFormula(expr, namedExprMap);
            String stripped = stripQuotedLiterals(expandedExpr);
            Set<String> deps = graph.computeIfAbsent(node, k -> new LinkedHashSet<>());

            Matcher m = EXCEL_FORMULA_REF_PATTERN.matcher(stripped);
            while (m.find()) {
                String qSheet = m.group(1);
                String pSheet = m.group(2);
                String targetSheet = qSheet != null ? qSheet.replace("''", "'") : (pSheet != null ? pSheet : srcSheet);
                String ref = m.group(3);
                List<String> expandedNodes = expandRefToNodes(
                        targetSheet, ref,
                        sheetMaxRow.getOrDefault(targetSheet.toLowerCase(Locale.ROOT), 100),
                        sheetMaxCol.getOrDefault(targetSheet.toLowerCase(Locale.ROOT), 26));
                for (String depNode : expandedNodes) {
                    if (deps.add(depNode)) {
                        totalEdges++;
                        if (!targetSheet.equalsIgnoreCase(srcSheet)) {
                            crossSheetEdges++;
                        }
                    }
                }
            }
        }

        // 3-color DFS cycle detection (0=unvisited, 1=visiting, 2=visited)
        Map<String, Integer> color = new HashMap<>();
        List<String> stack = new ArrayList<>();
        Set<String> seenCycles = new LinkedHashSet<>();

        for (String start : formulaCells) {
            if (color.getOrDefault(start, 0) == 0) {
                dfsDetectCycles(start, graph, color, stack, seenCycles);
            }
        }
        List<String> circularChains = List.copyOf(seenCycles);
        for (String chain : circularChains) {
            issues.add("Circular dependency detected: " + chain);
        }

        return new WorkbookDependencyReport(
                formulaCells.size(),
                totalEdges,
                crossSheetEdges,
                externalRefCount,
                circularChains,
                issues.stream().distinct().toList());
    }

    private static void dfsDetectCycles(
            String node,
            Map<String, Set<String>> graph,
            Map<String, Integer> color,
            List<String> stack,
            Set<String> seenCycles) {
        color.put(node, 1);
        stack.add(node);
        for (String next : graph.getOrDefault(node, Set.of())) {
            int c = color.getOrDefault(next, 0);
            if (c == 1) {
                int idx = stack.indexOf(next);
                if (idx >= 0) {
                    List<String> cycle = new ArrayList<>(stack.subList(idx, stack.size()));
                    cycle.add(next);
                    seenCycles.add(String.join(" -> ", cycle));
                }
            } else if (c == 0 && graph.containsKey(next)) {
                dfsDetectCycles(next, graph, color, stack, seenCycles);
            }
        }
        stack.remove(stack.size() - 1);
        color.put(node, 2);
    }

    private static String expandNamedRangesInFormula(String expr, Map<String, String> namedExprMap) {
        if (namedExprMap.isEmpty()) return expr;
        String current = expr;
        for (Map.Entry<String, String> e : namedExprMap.entrySet()) {
            String key = e.getKey();
            if (key.length() < 2) continue;
            current = current.replaceAll("(?i)(?<![A-Za-z0-9_])" + Pattern.quote(key) + "(?![A-Za-z0-9_(])",
                    Matcher.quoteReplacement(e.getValue()));
        }
        return current;
    }

    private static List<String> expandRefToNodes(String sheetName, String ref, int maxPopRow, int maxPopCol) {
        String clean = ref.replace("$", "").toUpperCase(Locale.ROOT);
        int colon = clean.indexOf(':');
        if (colon < 0) {
            int[] rc = parseA1(clean);
            return rc == null ? List.of() : List.of(nodeKey(sheetName, rc[0], rc[1]));
        }
        String left = clean.substring(0, colon);
        String right = clean.substring(colon + 1);
        int r1, c1, r2, c2;
        if (left.matches("[A-Z]+") && right.matches("[A-Z]+")) {
            c1 = colLettersToIdx(left);
            c2 = colLettersToIdx(right);
            r1 = 0;
            r2 = Math.max(0, maxPopRow);
        } else if (left.matches("\\d+") && right.matches("\\d+")) {
            r1 = Integer.parseInt(left) - 1;
            r2 = Integer.parseInt(right) - 1;
            c1 = 0;
            c2 = Math.max(0, maxPopCol);
        } else {
            int[] a = parseA1(left);
            int[] b = parseA1(right);
            if (a == null || b == null) return List.of();
            r1 = Math.min(a[0], b[0]);
            c1 = Math.min(a[1], b[1]);
            r2 = Math.max(a[0], b[0]);
            c2 = Math.max(a[1], b[1]);
        }
        List<String> nodes = new ArrayList<>();
        int count = 0;
        for (int r = r1; r <= r2 && count < 500; r++) {
            for (int c = c1; c <= c2 && count < 500; c++) {
                nodes.add(nodeKey(sheetName, r, c));
                count++;
            }
        }
        return nodes;
    }

    private static String nodeKey(String sheetName, int rowIdx, int colIdx) {
        return sheetName + "!" + SpreadsheetWorkbook.toCellReference(rowIdx, colIdx);
    }

    private static int[] parseA1(String cellRef) {
        int split = 0;
        while (split < cellRef.length() && Character.isLetter(cellRef.charAt(split))) {
            split++;
        }
        if (split == 0 || split == cellRef.length()) return null;
        try {
            int col = colLettersToIdx(cellRef.substring(0, split));
            int row = Integer.parseInt(cellRef.substring(split)) - 1;
            return (row >= 0 && col >= 0) ? new int[]{row, col} : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static int colLettersToIdx(String letters) {
        int col = 0;
        for (int i = 0; i < letters.length(); i++) {
            col = col * 26 + (letters.charAt(i) - 'A' + 1);
        }
        return col - 1;
    }
}
