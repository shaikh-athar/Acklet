package com.code.acklet.converter;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Options configuring batch conversion behavior and fidelity.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class ConversionOptions {

    /**
     * Target format (e.g., pdf, docx, xlsx).
     */
    @Builder.Default
    private String targetFormat = "pdf";

    /**
     * Layout fidelity: "editable", "balanced" (default), or "exact".
     */
    @Builder.Default
    private String fidelity = "balanced";

    /**
     * Whether to apply OCR for scanned documents.
     */
    @Builder.Default
    private boolean ocr = true;

    /**
     * Whether to preserve embedded raster and vector images.
     */
    @Builder.Default
    private boolean keepImages = true;

    /**
     * Page range specification (e.g., "1-3, 5", or "all").
     */
    @Builder.Default
    private String pageRange = "";

    /**
     * Output delivery mode: "individual" (default) or "zip".
     */
    @Builder.Default
    private String deliveryMode = "individual";

    /**
     * Raster DPI for rendering (e.g. 150, 200, 300).
     */
    @Builder.Default
    private Integer dpi = 150;

    /**
     * Optional raster width constraint for rendering/resizing.
     */
    private Integer resizeWidth;

    /**
     * Optional raster height constraint for rendering/resizing.
     */
    private Integer resizeHeight;

    /**
     * Whether to flatten structured documents (e.g. JSON to CSV/TSV/XLSX/ODS).
     */
    @Builder.Default
    private boolean flatten = true;

    /**
     * Indentation mode for structured formats (e.g. "2", "4", "compact").
     */
    @Builder.Default
    private String indentation = "2";

    /**
     * Page-fit setting for spreadsheets (e.g. "fitWidth", "onePage", "actual", "auto").
     */
    @Builder.Default
    private String pageFit = "auto";

    /**
     * Orientation override for spreadsheet PDF export ("auto", "portrait", "landscape").
     */
    @Builder.Default
    private String orientation = "auto";

    /**
     * Worksheet selection for multi-sheet workbooks ("all", "first", "active", or comma-separated names/1-based indices).
     */
    @Builder.Default
    private String sheetSelection = "all";

    /**
     * How multi-sheet CSV/TSV exports behave when multiple sheets are selected ("zip" or "single").
     */
    @Builder.Default
    private String multiSheetMode = "zip";

    /**
     * Neutralize spreadsheet formula-injection prefixes (=, +, -, @) in delimited text exports.
     */
    @Builder.Default
    private boolean sanitizeFormulas = true;

    /**
     * Delimiter override for delimited text input/output ("auto", ",", ";", "\\t", "|").
     */
    @Builder.Default
    private String delimiter = "auto";

    /**
     * Target vCard version for CSV -> VCF conversions ("3.0" or "4.0").
     */
    @Builder.Default
    private String vcardVersion = "3.0";

    /**
     * Explicit header-to-vCard field mapping for CSV -> VCF conversions.
     */
    @Builder.Default
    private java.util.Map<String, String> columnMapping = new java.util.LinkedHashMap<>();

    /**
     * Page size option for Image -> PDF conversions: "native" (default), "a4", or "letter".
     */
    @Builder.Default
    private String pdfPageSize = "native";

    /**
     * Multi-image output mode when converting multiple images to PDF/DOCX/PPTX:
     * "per-image" (default: one document per image) or "combine" (all images in one document in order).
     */
    @Builder.Default
    private String imageCombineMode = "per-image";
}

