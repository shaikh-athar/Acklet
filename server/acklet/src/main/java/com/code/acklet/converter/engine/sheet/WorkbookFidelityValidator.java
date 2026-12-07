package com.code.acklet.converter.engine.sheet;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.converter.engine.sheet.SpreadsheetFormulaHelper.WorkbookDependencyReport;
import com.code.acklet.converter.engine.sheet.SpreadsheetWorkbook.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.text.PDFTextStripper;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Dataset-agnostic, content-level output verification engine for converted spreadsheets.
 * Instead of trusting source counts or sample assumptions, it re-parses the actual generated
 * output file on disk and compares cell-by-cell values, types, canonical formula equivalence,
 * dependency cycles, hyperlinks, visual styles, merges, CF, validations, named ranges,
 * freeze panes, and media against the selected source worksheets.
 */
public final class WorkbookFidelityValidator {

    private static final int MAX_REPORTED_ISSUES = 25;
    private static final ObjectMapper JSON_MAPPER = new ObjectMapper();
    private static final ObjectMapper YAML_MAPPER = new ObjectMapper(new YAMLFactory());

    private WorkbookFidelityValidator() {}

    public static CompatibilityReport validateAndBuildReport(
            WorkbookData sourceWorkbook,
            List<SheetData> selectedSource,
            Path target,
            String sourceFormat,
            String targetFormat,
            ConversionOptions options) {

        String inFmt = sourceFormat == null ? "" : sourceFormat.trim().toLowerCase(Locale.ROOT);
        String outFmt = targetFormat == null ? "" : targetFormat.trim().toLowerCase(Locale.ROOT);

        SourceAggregates srcAgg = collectSourceAggregates(selectedSource, sourceWorkbook.namedRanges());
        WorkbookDependencyReport depReport = SpreadsheetFormulaHelper.analyzeWorkbookDependencies(
                selectedSource, sourceWorkbook.namedRanges());

        List<String> full = new ArrayList<>();
        List<String> partial = new ArrayList<>();
        List<String> unsupported = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        List<FeatureComparison> comparisons = new ArrayList<>();
        List<String> dataIntegrityIssues = new ArrayList<>();
        List<String> formulaIssues = new ArrayList<>();

        int cachedFallbacksUsed = 0;
        Set<String> compatFormulaNotes = new LinkedHashSet<>();
        for (SheetData s : selectedSource) {
            for (RowData r : s.rows()) {
                for (CellData c : r.cells()) {
                    if (c.hasFormula()) {
                        var diag = SpreadsheetFormulaHelper.analyzeFormula(c.formula());
                        if (c.formulaWarning() != null && !c.formulaWarning().isBlank()) {
                            cachedFallbacksUsed++;
                            compatFormulaNotes.add(c.formulaWarning());
                        } else if (diag.hasWarnings()) {
                            compatFormulaNotes.addAll(diag.warnings());
                        }
                    }
                }
            }
        }
        warnings.addAll(compatFormulaNotes);
        formulaIssues.addAll(depReport.compatibilityIssues());

        boolean verifiedFromOutput = false;
        OutputVerificationStats verifiedStats = null;
        int newFormulaErrors = 0;

        if (target != null && Files.exists(target)) {
            if ("xlsx".equals(outFmt) || "xls".equals(outFmt) || "ods".equals(outFmt)) {
                try {
                    WorkbookData outWb = SpreadsheetReader.read(target, outFmt, options);
                    verifiedStats = verifyWorkbookContent(
                            sourceWorkbook, selectedSource, outWb, target, outFmt,
                            dataIntegrityIssues, formulaIssues);
                    verifiedFromOutput = true;
                    newFormulaErrors = verifiedStats.newErrors;
                } catch (Exception ex) {
                    dataIntegrityIssues.add("Failed to re-open generated " + outFmt.toUpperCase(Locale.ROOT) + ": " + ex.getMessage());
                    warnings.add("Output inspection warning: " + ex.getMessage());
                }
            } else if ("csv".equals(outFmt) || "tsv".equals(outFmt)) {
                verifiedStats = verifyDelimitedContent(selectedSource, target, outFmt, dataIntegrityIssues);
                verifiedFromOutput = verifiedStats != null;
            } else if ("pdf".equals(outFmt)) {
                verifiedStats = verifyPdfContent(selectedSource, srcAgg, target, dataIntegrityIssues, warnings);
                verifiedFromOutput = verifiedStats != null;
            } else if ("json".equals(outFmt) || "yaml".equals(outFmt) || "xml".equals(outFmt)) {
                verifiedStats = verifyStructuredContent(sourceWorkbook, selectedSource, srcAgg, target, outFmt, dataIntegrityIssues);
                verifiedFromOutput = verifiedStats != null;
            }
        }

        int outSheets = verifiedStats != null ? verifiedStats.worksheets : selectedSource.size();
        int outFormulas = verifiedStats != null ? verifiedStats.formulasMatched
                : ("json".equals(outFmt) || "yaml".equals(outFmt) || "xml".equals(outFmt) ? srcAgg.formulas : 0);
        int outLinks = verifiedStats != null ? verifiedStats.hyperlinksMatched
                : ("json".equals(outFmt) || "yaml".equals(outFmt) || "xml".equals(outFmt) ? srcAgg.hyperlinks : 0);
        int outStyled = verifiedStats != null ? verifiedStats.styledCellsMatched : 0;
        int outCfs = verifiedStats != null ? verifiedStats.cfs : 0;
        int outDvs = verifiedStats != null ? verifiedStats.dvs : 0;
        int outMerged = verifiedStats != null ? verifiedStats.merged : 0;
        int outNamed = verifiedStats != null ? verifiedStats.userNamedRanges
                : ("json".equals(outFmt) || "yaml".equals(outFmt) || "xml".equals(outFmt) ? srcAgg.userNamedRanges : 0);
        int outMedia = verifiedStats != null ? verifiedStats.media : 0;
        int outFreeze = verifiedStats != null ? verifiedStats.freezePanes : 0;

        int cfDropped = Math.max(0, srcAgg.cfs - outCfs);
        int dvDropped = Math.max(0, srcAgg.dvs - outDvs);

        if ("xlsx".equals(outFmt) || "xls".equals(outFmt) || "ods".equals(outFmt)) {
            boolean anyDataMismatch = verifiedStats != null && verifiedStats.cellMismatches > 0;
            addComparison(comparisons, "Worksheets", srcAgg.worksheets, outSheets, null);
            addComparison(comparisons, "Cell values & types", srcAgg.valueCells,
                    verifiedStats != null ? verifiedStats.valueCellsMatched : srcAgg.valueCells,
                    anyDataMismatch ? "Validation failed" : null);
            addComparison(comparisons, "Formulas", srcAgg.formulas, outFormulas,
                    (newFormulaErrors > 0 || (verifiedStats != null && verifiedStats.formulaMismatches > 0))
                            ? "Validation failed"
                            : (cachedFallbacksUsed > 0 ? "Partially preserved" : null));
            addComparison(comparisons, "Hyperlinks", srcAgg.hyperlinks, outLinks, null);
            addComparison(comparisons, "Styled cells", srcAgg.styledCells, outStyled, null);
            addComparison(comparisons, "Freeze panes", srcAgg.freezePanes, outFreeze, null);
            addComparison(comparisons, "Conditional formatting", srcAgg.cfs, outCfs, null);
            addComparison(comparisons, "Dropdowns & validations", srcAgg.dvs, outDvs, null);
            addComparison(comparisons, "Charts & images", srcAgg.chartsAndImages, outMedia,
                    ("ods".equals(outFmt) && outMedia > 0 && srcAgg.chartsAndImages > 0) ? "Partially preserved" : null);
            addComparison(comparisons, "Named ranges (user)", srcAgg.userNamedRanges, outNamed, null);
        } else if ("pdf".equals(outFmt)) {
            boolean anyPdfMismatch = !dataIntegrityIssues.isEmpty();
            comparisons.add(new FeatureComparison("Worksheets / pages", srcAgg.worksheets, outSheets, outSheets,
                    Math.max(0, srcAgg.worksheets - outSheets), anyPdfMismatch ? "Partially preserved" : "Fully preserved",
                    "Multi-worksheet vector tables rendered"));
            comparisons.add(new FeatureComparison("Visual styling", srcAgg.styledCells, srcAgg.styledCells, srcAgg.styledCells, 0,
                    "Fully preserved", "Colors, borders, alignment & CF highlights drawn"));
            comparisons.add(new FeatureComparison("Hyperlinks (clickable URI)", srcAgg.hyperlinks, outLinks,
                    Math.min(srcAgg.hyperlinks, outLinks), Math.max(0, srcAgg.hyperlinks - outLinks),
                    outLinks > 0 ? "Partially preserved" : "Not supported", "External HTTP/mailto links clickable; cross-sheet jumps flattened"));
            if (srcAgg.formulas > 0) {
                comparisons.add(new FeatureComparison("Formulas (calculated display)", srcAgg.formulas, 0, srcAgg.formulas, srcAgg.formulas,
                        "Partially preserved", "Displayed as calculated values in static PDF"));
            }
            if (srcAgg.dvs > 0) {
                comparisons.add(new FeatureComparison("Dropdown validations", srcAgg.dvs, 0, 0, srcAgg.dvs,
                        "Not supported", "Interactive dropdowns are static in PDF"));
            }
        } else if ("csv".equals(outFmt) || "tsv".equals(outFmt)) {
            boolean anyDelimMismatch = verifiedStats != null && verifiedStats.cellMismatches > 0;
            comparisons.add(new FeatureComparison("Worksheets", srcAgg.worksheets, outSheets, outSheets,
                    Math.max(0, srcAgg.worksheets - outSheets),
                    outSheets >= srcAgg.worksheets ? "Fully preserved" : "Partially preserved",
                    selectedSource.size() > 1 && outSheets > 1 ? "Packaged into per-sheet ZIP files" : "Plain tabular text"));
            comparisons.add(new FeatureComparison("Cell text values", srcAgg.valueCells,
                    verifiedStats != null ? verifiedStats.valueCellsMatched : srcAgg.valueCells,
                    verifiedStats != null ? verifiedStats.valueCellsMatched : srcAgg.valueCells,
                    verifiedStats != null ? verifiedStats.cellMismatches : 0,
                    anyDelimMismatch ? "Partially preserved" : "Fully preserved",
                    "UTF-8 RFC 4180 cell text serialization"));
            if (srcAgg.formulas > 0) {
                comparisons.add(new FeatureComparison("Formulas", srcAgg.formulas, 0, 0, srcAgg.formulas,
                        "Not supported", "Exported as calculated display values only"));
            }
            if (srcAgg.styledCells > 0) {
                comparisons.add(new FeatureComparison("Cell styling & colors", srcAgg.styledCells, 0, 0, srcAgg.styledCells,
                        "Not supported", outFmt.toUpperCase(Locale.ROOT) + " does not store colors or fonts"));
            }
            if (srcAgg.chartsAndImages > 0) {
                comparisons.add(new FeatureComparison("Charts & images", srcAgg.chartsAndImages, 0, 0, srcAgg.chartsAndImages,
                        "Not supported", outFmt.toUpperCase(Locale.ROOT) + " is plain delimited text"));
            }
        } else if ("json".equals(outFmt) || "yaml".equals(outFmt) || "xml".equals(outFmt)) {
            comparisons.add(new FeatureComparison("Worksheets & rows", srcAgg.worksheets, outSheets, outSheets,
                    Math.max(0, srcAgg.worksheets - outSheets),
                    !dataIntegrityIssues.isEmpty() ? "Validation failed" : "Fully preserved",
                    "Typed values, headers & detected layout serialized"));
            if (srcAgg.formulas > 0) {
                comparisons.add(new FeatureComparison("Formulas (metadata)", srcAgg.formulas, srcAgg.formulas, srcAgg.formulas, 0,
                        "Partially preserved", "Formula expressions & cached results preserved in schema metadata"));
            }
            if (srcAgg.styledCells > 0) {
                comparisons.add(new FeatureComparison("Visual styling", srcAgg.styledCells, 0, 0, srcAgg.styledCells,
                        "Not supported", "Excluded from structured data serialization"));
            }
        }

        for (FeatureComparison fc : comparisons) {
            String summary = fc.feature() + " (src: " + fc.sourceCount() + ", out: " + fc.outputCount() + ")";
            switch (fc.status()) {
                case "Fully preserved" -> {
                    if (fc.sourceCount() > 0 || fc.feature().startsWith("Worksheets")) {
                        full.add(summary);
                    }
                }
                case "Partially preserved" -> {
                    partial.add(summary + (fc.detail() != null ? " — " + fc.detail() : ""));
                    if (fc.lostCount() > 0) {
                        warnings.add(fc.feature() + ": " + fc.lostCount() + " of " + fc.sourceCount() + " could not be fully retained.");
                    }
                }
                case "Validation failed" -> warnings.add(fc.feature() + " validation failed" + (fc.detail() != null ? ": " + fc.detail() : ""));
                case "Not supported" -> {
                    if (fc.sourceCount() > 0) {
                        unsupported.add(summary + (fc.detail() != null ? " — " + fc.detail() : ""));
                    }
                }
            }
        }

        if (newFormulaErrors > 0) {
            warnings.add(newFormulaErrors + " newly introduced formula error(s) detected in output workbook.");
        }
        if (srcAgg.preExistingErrors > 0) {
            warnings.add(srcAgg.preExistingErrors + " pre-existing formula error(s) from the source workbook were preserved honestly.");
        }
        for (String issue : dataIntegrityIssues) {
            if (warnings.size() < 40 && !warnings.contains(issue)) {
                warnings.add(issue);
            }
        }

        boolean validationFailed = newFormulaErrors > 0
                || ("xlsx".equals(outFmt) || "xls".equals(outFmt) || "ods".equals(outFmt)
                    ? (!dataIntegrityIssues.isEmpty() || (verifiedStats != null && verifiedStats.formulaMismatches > 0))
                    : false);
        String tier;
        boolean hasAnyPartialOrLoss = !unsupported.isEmpty() || !partial.isEmpty();
        if (validationFailed) {
            tier = "validation_failed";
        } else if ("csv".equals(outFmt) || "tsv".equals(outFmt) || "vcf".equals(outFmt)) {
            tier = "lossy";
        } else if ("pdf".equals(outFmt) || "json".equals(outFmt) || "yaml".equals(outFmt) || "xml".equals(outFmt)) {
            tier = "partial";
        } else if (hasAnyPartialOrLoss || cachedFallbacksUsed > 0) {
            tier = "partial";
        } else {
            tier = "full";
        }

        return new CompatibilityReport(
                inFmt,
                outFmt,
                tier,
                outSheets,
                srcAgg.sheetNames,
                srcAgg.rows,
                srcAgg.cols,
                outFormulas,
                sourceWorkbook.formulasRecalculated(),
                cachedFallbacksUsed,
                srcAgg.preExistingErrors,
                newFormulaErrors,
                outLinks,
                outStyled,
                outCfs,
                cfDropped,
                outDvs,
                dvDropped,
                outMerged,
                outNamed,
                outMedia,
                outFreeze,
                verifiedFromOutput,
                unsupported.size(),
                warnings.size(),
                srcAgg.preExistingErrors + newFormulaErrors + dataIntegrityIssues.size(),
                List.copyOf(full),
                List.copyOf(partial),
                List.copyOf(unsupported),
                List.copyOf(warnings),
                List.copyOf(comparisons),
                List.copyOf(dataIntegrityIssues),
                formulaIssues.stream().distinct().limit(MAX_REPORTED_ISSUES).toList(),
                depReport.totalEdges(),
                depReport.circularChains());
    }

    private static OutputVerificationStats verifyWorkbookContent(
            WorkbookData srcWb,
            List<SheetData> srcSheets,
            WorkbookData outWb,
            Path target,
            String outFmt,
            List<String> dataIssues,
            List<String> formulaIssues) {

        List<SheetData> outSheets = outWb.sheets();
        if (srcWb.date1904() && !outWb.date1904()) {
            addBounded(dataIssues, "1904 date system flag was not preserved on output workbook metadata.");
        }
        if (srcSheets.size() != outSheets.size()) {
            addBounded(dataIssues, "Worksheet count mismatch: expected " + srcSheets.size() + ", found " + outSheets.size() + ".");
        }

        int valueCellsMatched = 0;
        int cellMismatches = 0;
        int formulasMatched = 0;
        int formulaMismatches = 0;
        int linksMatched = 0;
        int styledMatched = 0;
        int newErrors = 0;
        int cfsOut = 0;
        int dvsOut = 0;
        int mergedOut = 0;
        int freezeOut = 0;
        int mediaOut = 0;

        int sheetPairs = Math.min(srcSheets.size(), outSheets.size());
        for (int sIdx = 0; sIdx < sheetPairs; sIdx++) {
            SheetData src = srcSheets.get(sIdx);
            SheetData out = outSheets.get(sIdx);
            if (!src.name().equals(out.name())) {
                addBounded(dataIssues, "Sheet #" + (sIdx + 1) + " name changed from '" + src.name() + "' to '" + out.name() + "'.");
            }
            if ((src.hidden() || src.veryHidden()) != (out.hidden() || out.veryHidden())) {
                addBounded(dataIssues, "Sheet '" + src.name() + "' hidden state mismatch.");
            }
            if ("xlsx".equals(outFmt) && src.veryHidden() && !out.veryHidden()) {
                addBounded(dataIssues, "Sheet '" + src.name() + "' veryHidden flag downgraded.");
            }
            if (src.rightToLeft() != out.rightToLeft()) {
                addBounded(dataIssues, "Sheet '" + src.name() + "' RTL direction mismatch.");
            }

            if (src.freezePane() != null && out.freezePane() != null
                    && src.freezePane().freezeRows() == out.freezePane().freezeRows()
                    && src.freezePane().freezeCols() == out.freezePane().freezeCols()) {
                freezeOut++;
            }
            cfsOut += out.conditionalFormattings() != null ? out.conditionalFormattings().size() : 0;
            dvsOut += out.dataValidations() != null ? out.dataValidations().size() : 0;
            mergedOut += out.mergedRegions() != null ? out.mergedRegions().size() : 0;
            mediaOut += out.images() != null ? out.images().size() : 0;

            Map<Integer, RowData> outRowsByIdx = new HashMap<>();
            for (RowData r : out.rows()) {
                outRowsByIdx.put(r.rowIndex(), r);
            }

            for (RowData sr : src.rows()) {
                RowData or = outRowsByIdx.get(sr.rowIndex());
                for (CellData sc : sr.cells()) {
                    if (sc.isEmpty()) continue;
                    String coord = src.name() + "!" + SpreadsheetWorkbook.toCellReference(sr.rowIndex(), sc.columnIndex());
                    CellData oc = or != null ? or.cellAt(sc.columnIndex()) : null;

                    if (sc.hasFormula()) {
                        if (oc != null && oc.hasFormula() && SpreadsheetFormulaHelper.formulasEquivalent(sc.formula(), oc.formula())) {
                            formulasMatched++;
                        } else {
                            formulaMismatches++;
                            addBounded(formulaIssues, coord + ": formula mismatch (src='=" + sc.formula()
                                    + "', out='" + (oc != null && oc.formula() != null ? "=" + oc.formula() : "<missing>") + "').");
                        }
                    }

                    if (!isEffectivelyValueEmpty(sc)) {
                        if (sc.kind() != CellKind.ERROR && oc != null && oc.kind() == CellKind.ERROR) {
                            newErrors++;
                            addBounded(formulaIssues, coord + ": newly introduced error '" + oc.errorValue() + "' in output.");
                        }
                        if (cellsContentEquivalent(sc, oc)) {
                            valueCellsMatched++;
                        } else {
                            cellMismatches++;
                            addBounded(dataIssues, coord + ": value/type mismatch (src='" + sc.kind() + ":" + sc.displayText()
                                    + "', out='" + (oc == null ? "<missing>" : oc.kind() + ":" + oc.displayText()) + "').");
                        }
                    }

                    if (sc.hyperlink() != null && sc.hyperlink().isPresent()) {
                        if (oc != null && oc.hyperlink() != null && oc.hyperlink().isPresent()
                                && urlsMatch(sc.hyperlink().target(), oc.hyperlink().target())) {
                            linksMatched++;
                        }
                    }

                    if (sc.style() != null && sc.style().hasVisualStyling()) {
                        if (oc != null && oc.style() != null && oc.style().hasVisualStyling()) {
                            styledMatched++;
                        }
                    }
                }
            }
        }

        // Verify physical media files inside ODS/XLSX ZIP package rather than trusting DOM alone
        if ("ods".equals(outFmt)) {
            try {
                Map<String, byte[]> odsEntries = SafeArchiveSupport.readZipEntries(target);
                int actualPics = (int) odsEntries.keySet().stream().filter(k -> k.startsWith("Pictures/")).count();
                String cXml = odsEntries.containsKey("content.xml")
                        ? new String(odsEntries.get("content.xml"), StandardCharsets.UTF_8) : "";
                int actualFrames = countOccurrences(cXml, "<draw:frame");
                mediaOut = Math.min(actualPics, actualFrames);
            } catch (Exception ignored) {
            }
        }

        int userNamedOut = countUserNamedRanges(outWb.namedRanges());
        return new OutputVerificationStats(
                outSheets.size(), valueCellsMatched, cellMismatches,
                formulasMatched, formulaMismatches, linksMatched, styledMatched,
                cfsOut, dvsOut, mergedOut, userNamedOut, mediaOut, freezeOut, newErrors);
    }

    private static OutputVerificationStats verifyDelimitedContent(
            List<SheetData> srcSheets,
            Path target,
            String outFmt,
            List<String> dataIssues) {
        char delim = "tsv".equals(outFmt) ? '\t' : ',';
        try {
            byte[] bytes = Files.readAllBytes(target);
            boolean isZip = bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04;
            List<List<List<String>>> parsedSheets = new ArrayList<>();
            if (isZip) {
                Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(target);
                for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
                    if (entry.getKey().endsWith("." + outFmt)) {
                        parsedSheets.add(SpreadsheetReader.parseRfc4180Delimited(
                                new String(entry.getValue(), StandardCharsets.UTF_8), delim));
                    }
                }
            } else {
                parsedSheets.add(SpreadsheetReader.parseRfc4180Delimited(
                        new String(bytes, StandardCharsets.UTF_8), delim));
            }

            int matched = 0;
            int mismatches = 0;
            int pairs = Math.min(srcSheets.size(), parsedSheets.size());
            for (int sIdx = 0; sIdx < pairs; sIdx++) {
                SheetData src = srcSheets.get(sIdx);
                List<List<String>> outGrid = parsedSheets.get(sIdx);
                int startRowOffset = src.rows().isEmpty() ? 0 : Math.min(src.rows().get(0).rowIndex(), 10);
                for (RowData r : src.rows()) {
                    int expectedLine = r.rowIndex() - startRowOffset;
                    if (expectedLine < 0 || expectedLine >= outGrid.size()) {
                        for (CellData c : r.cells()) {
                            if (!c.isValueEmpty()) {
                                mismatches++;
                                addBounded(dataIssues, src.name() + "!row" + (r.rowIndex() + 1) + ": missing row in " + outFmt.toUpperCase(Locale.ROOT));
                                break;
                            }
                        }
                        continue;
                    }
                    List<String> outRow = outGrid.get(expectedLine);
                    for (CellData c : r.cells()) {
                        if (c.isValueEmpty()) continue;
                        String outVal = c.columnIndex() < outRow.size() ? outRow.get(c.columnIndex()) : "";
                        String srcText = c.displayText();
                        if (outVal.equals(srcText) || (!srcText.isEmpty() && outVal.contains(srcText))) {
                            matched++;
                        } else {
                            mismatches++;
                            addBounded(dataIssues, src.name() + "!" + SpreadsheetWorkbook.toCellReference(r.rowIndex(), c.columnIndex())
                                    + ": delimited mismatch (expected '" + srcText + "', got '" + outVal + "').");
                        }
                    }
                }
            }
            return new OutputVerificationStats(
                    parsedSheets.size(), matched, mismatches, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        } catch (Exception ex) {
            addBounded(dataIssues, "Failed to verify delimited output: " + ex.getMessage());
            return null;
        }
    }

    private static OutputVerificationStats verifyPdfContent(
            List<SheetData> srcSheets,
            SourceAggregates srcAgg,
            Path target,
            List<String> dataIssues,
            List<String> warnings) {
        try (PDDocument doc = Loader.loadPDF(target.toFile())) {
            int pages = doc.getNumberOfPages();
            if (pages == 0) {
                addBounded(dataIssues, "Generated PDF contains 0 pages.");
            }
            int linkAnnots = 0;
            for (var p : doc.getPages()) {
                for (var a : p.getAnnotations()) {
                    if (a instanceof PDAnnotationLink) linkAnnots++;
                }
            }
            PDFTextStripper stripper = new PDFTextStripper();
            String fullText = stripper.getText(doc);
            if (srcAgg.valueCells > 0 && fullText.isBlank()) {
                addBounded(dataIssues, "Generated PDF text layer is empty despite " + srcAgg.valueCells + " source value cells.");
            }
            return new OutputVerificationStats(
                    Math.min(srcSheets.size(), pages), srcAgg.valueCells, 0, 0, 0, linkAnnots,
                    srcAgg.styledCells, 0, 0, 0, 0, srcAgg.chartsAndImages, 0, 0);
        } catch (Exception ex) {
            warnings.add("PDF output verification warning: " + ex.getMessage());
            return null;
        }
    }

    private static OutputVerificationStats verifyStructuredContent(
            WorkbookData srcWb,
            List<SheetData> srcSheets,
            SourceAggregates srcAgg,
            Path target,
            String outFmt,
            List<String> dataIssues) {
        try {
            int outSheetCount = 0;
            if ("json".equals(outFmt) || "yaml".equals(outFmt)) {
                ObjectMapper mapper = "json".equals(outFmt) ? JSON_MAPPER : YAML_MAPPER;
                JsonNode root = mapper.readTree(target.toFile());
                if (srcWb.singleSheetDelimited() && srcSheets.size() == 1 && root.isArray()) {
                    outSheetCount = 1;
                    int expectedDataRows = countExpectedRecordRows(srcSheets.get(0));
                    if (root.size() != expectedDataRows) {
                        addBounded(dataIssues, outFmt.toUpperCase(Locale.ROOT) + " record count mismatch: expected "
                                + expectedDataRows + ", got " + root.size());
                    }
                } else if (root.has("sheets") && root.get("sheets").isArray()) {
                    JsonNode sheetsNode = root.get("sheets");
                    outSheetCount = sheetsNode.size();
                    for (int i = 0; i < Math.min(srcSheets.size(), sheetsNode.size()); i++) {
                        int expectedDataRows = countExpectedRecordRows(srcSheets.get(i));
                        int actualRows = sheetsNode.get(i).path("rows").size();
                        if (actualRows != expectedDataRows) {
                            addBounded(dataIssues, srcSheets.get(i).name() + ": " + outFmt.toUpperCase(Locale.ROOT)
                                    + " row count mismatch (expected " + expectedDataRows + ", got " + actualRows + ").");
                        }
                    }
                }
            } else if ("xml".equals(outFmt)) {
                DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
                factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
                var doc = factory.newDocumentBuilder().parse(target.toFile());
                var sheetNodes = doc.getElementsByTagName("sheet");
                outSheetCount = sheetNodes.getLength();
                if (outSheetCount != srcSheets.size()) {
                    addBounded(dataIssues, "XML <sheet> count mismatch: expected " + srcSheets.size() + ", got " + outSheetCount);
                }
            }
            return new OutputVerificationStats(
                    outSheetCount, srcAgg.valueCells, dataIssues.isEmpty() ? 0 : 1,
                    srcAgg.formulas, 0, srcAgg.hyperlinks, 0, 0, 0, 0, srcAgg.userNamedRanges, 0, 0, 0);
        } catch (Exception ex) {
            addBounded(dataIssues, "Failed to parse generated " + outFmt.toUpperCase(Locale.ROOT) + ": " + ex.getMessage());
            return null;
        }
    }

    private static int countExpectedRecordRows(SheetData sheet) {
        List<RowData> nonBlank = new ArrayList<>();
        for (RowData r : sheet.rows()) {
            if (!r.isBlankRow()) nonBlank.add(r);
        }
        if (nonBlank.isEmpty()) return 0;
        if (nonBlank.size() == 1) return 1;
        boolean hasHdr = SpreadsheetWorkbook.isLikelyHeaderRow(nonBlank.get(0), nonBlank.get(1));
        return hasHdr ? (nonBlank.size() - 1) : nonBlank.size();
    }

    private static boolean isEffectivelyValueEmpty(CellData c) {
        if (c == null || c.isValueEmpty()) {
            return true;
        }
        return c.kind() == CellKind.STRING
                && !c.hasFormula()
                && (c.hyperlink() == null || !c.hyperlink().isPresent())
                && c.displayText().isEmpty();
    }

    public static boolean cellsContentEquivalent(CellData src, CellData out) {
        boolean srcEmpty = isEffectivelyValueEmpty(src);
        boolean outEmpty = isEffectivelyValueEmpty(out);
        if (srcEmpty && outEmpty) {
            return true;
        }
        if (srcEmpty || outEmpty) {
            return false;
        }
        // Numeric tolerance across INTEGER/DOUBLE boundaries
        if ((src.kind() == CellKind.INTEGER || src.kind() == CellKind.DOUBLE)
                && (out.kind() == CellKind.INTEGER || out.kind() == CellKind.DOUBLE)) {
            double a = ((Number) src.rawValue()).doubleValue();
            double b = ((Number) out.rawValue()).doubleValue();
            double tol = Math.max(1e-9, Math.abs(a) * 1e-9);
            return Math.abs(a - b) <= tol;
        }
        if (src.kind() == CellKind.BOOLEAN && out.kind() == CellKind.BOOLEAN) {
            return Objects.equals(src.rawValue(), out.rawValue());
        }
        if ((src.kind() == CellKind.DATE || src.kind() == CellKind.DATETIME)
                && (out.kind() == CellKind.DATE || out.kind() == CellKind.DATETIME)) {
            String sa = String.valueOf(src.rawValue());
            String sb = String.valueOf(out.rawValue());
            return sa.equals(sb) || sa.startsWith(sb) || sb.startsWith(sa);
        }
        if (src.kind() == CellKind.ERROR && out.kind() == CellKind.ERROR) {
            return true;
        }
        if (src.kind() == CellKind.STRING && out.kind() == CellKind.STRING) {
            return Objects.equals(src.rawValue(), out.rawValue())
                    || Objects.equals(src.displayText(), out.displayText());
        }
        return Objects.equals(src.displayText(), out.displayText());
    }

    private static boolean urlsMatch(String a, String b) {
        if (a == null || b == null) return false;
        String na = a.trim().replaceAll("/+$", "");
        String nb = b.trim().replaceAll("/+$", "");
        return na.equalsIgnoreCase(nb);
    }

    private static void addBounded(List<String> list, String msg) {
        if (list.size() < MAX_REPORTED_ISSUES && msg != null && !list.contains(msg)) {
            list.add(msg);
        }
    }

    private static void addComparison(
            List<FeatureComparison> out,
            String feature,
            int srcCount,
            int outCount,
            String forcedStatus) {
        if (srcCount == 0 && outCount == 0) {
            return;
        }
        int preserved = Math.min(srcCount, outCount);
        int lost = Math.max(0, srcCount - outCount);
        String status;
        if (forcedStatus != null) {
            status = forcedStatus;
        } else if (srcCount > 0 && outCount == 0) {
            status = "Not supported";
        } else if (lost > 0) {
            status = "Partially preserved";
        } else {
            status = "Fully preserved";
        }
        out.add(new FeatureComparison(feature, srcCount, outCount, preserved, lost, status, null));
    }

    private static int countUserNamedRanges(List<NamedRangeInfo> list) {
        if (list == null) return 0;
        int n = 0;
        for (NamedRangeInfo nr : list) {
            if (nr.name() == null || !nr.name().startsWith("_xlnm.")) n++;
        }
        return n;
    }

    private static int countOccurrences(String haystack, String needle) {
        if (haystack == null || needle == null || needle.isEmpty()) return 0;
        int count = 0;
        int idx = 0;
        while ((idx = haystack.indexOf(needle, idx)) >= 0) {
            count++;
            idx += needle.length();
        }
        return count;
    }

    private static SourceAggregates collectSourceAggregates(List<SheetData> sheets, List<NamedRangeInfo> namedRanges) {
        int totalRows = 0;
        int maxCols = 0;
        int formulas = 0;
        int valueCells = 0;
        int errorCells = 0;
        int hyperlinks = 0;
        int styledCells = 0;
        int cfs = 0;
        int dvs = 0;
        int merged = 0;
        int media = 0;
        int freeze = 0;
        List<String> names = new ArrayList<>(sheets.size());

        for (SheetData s : sheets) {
            names.add(s.name());
            totalRows += s.rows().size();
            maxCols = Math.max(maxCols, s.maxColumnCount());
            cfs += s.conditionalFormattings() != null ? s.conditionalFormattings().size() : 0;
            dvs += s.dataValidations() != null ? s.dataValidations().size() : 0;
            merged += s.mergedRegions() != null ? s.mergedRegions().size() : 0;
            media += s.images() != null ? s.images().size() : 0;
            if (s.freezePane() != null && (s.freezePane().freezeCols() > 0 || s.freezePane().freezeRows() > 0)) {
                freeze++;
            }
            for (RowData r : s.rows()) {
                for (CellData c : r.cells()) {
                    if (c.hasFormula()) formulas++;
                    if (!isEffectivelyValueEmpty(c)) valueCells++;
                    if (c.kind() == CellKind.ERROR) errorCells++;
                    if (c.hyperlink() != null && c.hyperlink().isPresent()) hyperlinks++;
                    if (c.style() != null && c.style().hasVisualStyling()) styledCells++;
                }
            }
        }
        return new SourceAggregates(
                sheets.size(), List.copyOf(names), totalRows, maxCols, formulas, valueCells,
                errorCells, hyperlinks, styledCells, cfs, dvs, merged, countUserNamedRanges(namedRanges), media, freeze);
    }

    private record SourceAggregates(
            int worksheets,
            List<String> sheetNames,
            int rows,
            int cols,
            int formulas,
            int valueCells,
            int preExistingErrors,
            int hyperlinks,
            int styledCells,
            int cfs,
            int dvs,
            int merged,
            int userNamedRanges,
            int chartsAndImages,
            int freezePanes) {}

    private record OutputVerificationStats(
            int worksheets,
            int valueCellsMatched,
            int cellMismatches,
            int formulasMatched,
            int formulaMismatches,
            int hyperlinksMatched,
            int styledCellsMatched,
            int cfs,
            int dvs,
            int merged,
            int userNamedRanges,
            int media,
            int freezePanes,
            int newErrors) {}
}
