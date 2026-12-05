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
    private boolean ocr = false;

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
     * Whether to flatten structured documents (e.g. JSON to CSV).
     */
    @Builder.Default
    private boolean flatten = false;

    /**
     * Page-fit setting for spreadsheets (e.g. "fitWidth", "onePage", "auto").
     */
    @Builder.Default
    private String pageFit = "auto";
}

