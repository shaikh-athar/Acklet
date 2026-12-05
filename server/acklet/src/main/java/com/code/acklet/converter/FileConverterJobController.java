package com.code.acklet.converter;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

/**
 * REST controller for multi-file batch document conversion jobs, structure analysis, and ZIP downloads.
 * Strictly implements the Acklet File Converter backend contract without exposing third-party library names.
 */
@Slf4j
@RestController
@RequestMapping("/api/file-converter")
@RequiredArgsConstructor
@Tag(name = "File Converter Batch API", description = "Endpoints for batch multi-document conversion, structure checks, and archive downloads")
public class FileConverterJobController {

    private final FileConverterJobService jobService;
    private final ObjectMapper objectMapper;

    @Operation(summary = "Get engine health status", description = "Reports whether the document conversion engines are ready.")
    @GetMapping(value = "/health", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getHealth() {
        boolean ready = jobService.isOfficeReady();
        return ResponseEntity.ok(Map.of(
                "status", ready ? "ready" : "not ready",
                "ready", ready
        ));
    }

    @Operation(summary = "Create batch conversion job", description = "Uploads up to 20 documents and initiates asynchronous conversion.")
    @PostMapping(value = "/jobs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BatchJob> createJob(
            @Parameter(description = "Array of documents to convert (up to 20 files, 50MB each)")
            @RequestParam("files") MultipartFile[] files,
            @Parameter(description = "Optional conversion options JSON payload")
            @RequestParam(value = "options", required = false) String optionsJson,
            @Parameter(description = "Optional per-file target format overrides JSON map (filename -> targetFormat)")
            @RequestParam(value = "fileTargets", required = false) String fileTargetsJson,
            @Parameter(description = "Target format shorthand (e.g. pdf, docx, xlsx)")
            @RequestParam(value = "targetFormat", required = false) String targetFormat,
            @Parameter(description = "Layout fidelity: editable, balanced, or exact")
            @RequestParam(value = "fidelity", required = false) String fidelity,
            @Parameter(description = "OCR toggle for scanned pages")
            @RequestParam(value = "ocr", required = false) Boolean ocr,
            @Parameter(description = "Keep embedded images toggle")
            @RequestParam(value = "keepImages", required = false) Boolean keepImages,
            @Parameter(description = "Page range e.g. 1-3, 5")
            @RequestParam(value = "pageRange", required = false) String pageRange,
            @Parameter(description = "Delivery mode: individual or zip")
            @RequestParam(value = "deliveryMode", required = false) String deliveryMode,
            @Parameter(description = "PDF page size for image conversions: native, a4, or letter")
            @RequestParam(value = "pdfPageSize", required = false) String pdfPageSize,
            @Parameter(description = "Multi-image document mode: per-image (default) or combine")
            @RequestParam(value = "imageCombineMode", required = false) String imageCombineMode) {

        ConversionOptions options = new ConversionOptions();
        if (optionsJson != null && !optionsJson.isBlank()) {
            try {
                options = objectMapper.readValue(optionsJson, ConversionOptions.class);
            } catch (Exception e) {
                log.warn("Failed to parse options JSON, falling back to query parameters: {}", e.getMessage());
            }
        }

        Map<String, String> fileTargets = java.util.Collections.emptyMap();
        if (fileTargetsJson != null && !fileTargetsJson.isBlank()) {
            try {
                fileTargets = objectMapper.readValue(fileTargetsJson,
                        new com.fasterxml.jackson.core.type.TypeReference<Map<String, String>>() {});
            } catch (Exception e) {
                log.warn("Failed to parse fileTargets JSON: {}", e.getMessage());
            }
        }

        // Apply parameter overrides if supplied and normalize format alias
        if (targetFormat != null && !targetFormat.isBlank()) options.setTargetFormat(ConversionFormat.normalizeExtension(targetFormat));
        if (options.getTargetFormat() != null && !options.getTargetFormat().isBlank()) {
            options.setTargetFormat(ConversionFormat.normalizeExtension(options.getTargetFormat()));
        }
        if (fidelity != null && !fidelity.isBlank()) options.setFidelity(fidelity);
        if (ocr != null) options.setOcr(ocr);
        if (keepImages != null) options.setKeepImages(keepImages);
        if (pageRange != null) options.setPageRange(pageRange);
        if (deliveryMode != null && !deliveryMode.isBlank()) options.setDeliveryMode(deliveryMode);
        if (pdfPageSize != null && !pdfPageSize.isBlank()) options.setPdfPageSize(pdfPageSize);
        if (imageCombineMode != null && !imageCombineMode.isBlank()) options.setImageCombineMode(imageCombineMode);

        log.info("Received batch job creation request: {} files, target='{}', fidelity='{}', ocr={}, keepImages={}, pageRange='{}'",
                files.length, options.getTargetFormat(), options.getFidelity(), options.isOcr(), options.isKeepImages(), options.getPageRange());

        BatchJob job = jobService.createJob(files, options, fileTargets);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(job);
    }

    @Operation(summary = "Get batch job status", description = "Checks progress, per-file status, and structure reports for a batch job.")
    @GetMapping(value = "/jobs/{id}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BatchJob> getJobStatus(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId) {
        BatchJob job = jobService.getJob(jobId);
        return ResponseEntity.ok()
                .cacheControl(org.springframework.http.CacheControl.noStore().mustRevalidate())
                .header(HttpHeaders.CACHE_CONTROL, "no-store, no-cache, must-revalidate, max-age=0")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .body(job);
    }

    @Operation(summary = "Download individual converted file", description = "Downloads a specific converted document from a batch job.")
    @GetMapping("/jobs/{id}/files/{fileId}")
    public ResponseEntity<Resource> downloadFile(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId,
            @Parameter(description = "Unique file identifier within the job")
            @PathVariable("fileId") String fileId,
            @RequestParam(value = "inline", required = false, defaultValue = "false") boolean inline,
            @RequestParam(value = "filename", required = false) String requestedFilename) {

        Resource resource = jobService.getConvertedFile(jobId, fileId);
        FileJobItem fileItem = jobService.getFileItem(jobId, fileId);
        String filename = jobService.resolveDownloadFilename(fileItem, resource, requestedFilename);

        MediaType contentType = inline ? resolvePreviewMediaType(filename) : MediaType.APPLICATION_OCTET_STREAM;
        boolean asciiOnly = filename.chars().allMatch(c -> c >= 32 && c <= 126);
        var dispBuilder = inline
                ? org.springframework.http.ContentDisposition.inline()
                : org.springframework.http.ContentDisposition.attachment();
        String disposition = (asciiOnly
                ? dispBuilder.filename(filename)
                : dispBuilder.filename(filename, java.nio.charset.StandardCharsets.UTF_8))
                .build()
                .toString();

        var responseBuilder = ResponseEntity.ok()
                .cacheControl(org.springframework.http.CacheControl.noStore().mustRevalidate())
                .header(HttpHeaders.CACHE_CONTROL, "no-store, no-cache, must-revalidate, max-age=0")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .contentType(contentType)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition);

        if (inline) {
            responseBuilder.header("X-Frame-Options", "SAMEORIGIN");
        }

        if (fileItem != null) {
            if (fileItem.getOutputSha256() != null && !fileItem.getOutputSha256().isBlank()) {
                responseBuilder.header("X-File-Checksum", fileItem.getOutputSha256());
            }
            if (fileItem.getFidelityLevel() != null) {
                responseBuilder.header("X-Fidelity-Level", fileItem.getFidelityLevel());
            }
            if (fileItem.getFidelityReasons() != null && !fileItem.getFidelityReasons().isEmpty()) {
                responseBuilder.header("X-Fidelity-Reasons", String.join("; ", fileItem.getFidelityReasons()));
            }
            if (fileItem.getOutputPageCount() != null) {
                responseBuilder.header("X-Page-Count", String.valueOf(fileItem.getOutputPageCount()));
            }
        }

        return responseBuilder.body(resource);
    }

    private MediaType resolvePreviewMediaType(String filename) {
        if (filename == null) return MediaType.APPLICATION_OCTET_STREAM;
        String lower = filename.toLowerCase();
        if (lower.endsWith(".pdf")) return MediaType.APPLICATION_PDF;
        if (lower.endsWith(".png")) return MediaType.IMAGE_PNG;
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return MediaType.IMAGE_JPEG;
        if (lower.endsWith(".webp")) return MediaType.parseMediaType("image/webp");
        if (lower.endsWith(".gif")) return MediaType.IMAGE_GIF;
        if (lower.endsWith(".bmp")) return MediaType.parseMediaType("image/bmp");
        if (lower.endsWith(".tiff") || lower.endsWith(".tif")) return MediaType.parseMediaType("image/tiff");
        if (lower.endsWith(".ico")) return MediaType.parseMediaType("image/x-icon");
        if (lower.endsWith(".svg")) return MediaType.parseMediaType("image/svg+xml");
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return MediaType.parseMediaType("text/html; charset=UTF-8");
        if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown")
                || lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".yaml")
                || lower.endsWith(".yml") || lower.endsWith(".xml") || lower.endsWith(".json")
                || lower.endsWith(".geojson") || lower.endsWith(".gpx") || lower.endsWith(".kml")
                || lower.endsWith(".ics") || lower.endsWith(".vcf")) {
            return MediaType.parseMediaType("text/plain; charset=UTF-8");
        }
        return MediaType.APPLICATION_OCTET_STREAM;
    }

    @Operation(summary = "Get document structure model", description = "Returns the versioned document model for the structure and review panel.")
    @GetMapping(value = "/jobs/{id}/files/{fileId}/structure", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Object> getFileStructure(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId,
            @Parameter(description = "Unique file identifier within the job")
            @PathVariable("fileId") String fileId) {
        return ResponseEntity.ok(jobService.getFileStructureModel(jobId, fileId));
    }

    @Operation(summary = "Get rich HTML preview", description = "Renders rich styled HTML preview for ODT, RTF, DOCX, DOC, EPUB, MD, and HTML outputs.")
    @GetMapping(value = "/jobs/{id}/files/{fileId}/preview-html", produces = "text/html; charset=UTF-8")
    public ResponseEntity<String> getFilePreviewHtml(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId,
            @Parameter(description = "Unique file identifier within the job")
            @PathVariable("fileId") String fileId) {
        String html = jobService.getFilePreviewHtml(jobId, fileId);
        return ResponseEntity.ok()
                .header("X-Frame-Options", "SAMEORIGIN")
                .contentType(MediaType.parseMediaType("text/html; charset=UTF-8"))
                .body(html);
    }

    @Operation(summary = "Download all files as ZIP", description = "Packages all converted documents in the batch into a single ZIP archive.")
    @GetMapping("/jobs/{id}/zip")
    public ResponseEntity<Resource> downloadZip(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId) {

        Resource resource = jobService.getJobZip(jobId);
        String filename = "converted-documents-" + jobId.substring(0, 8) + ".zip";

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .body(resource);
    }

    @Operation(summary = "Rename converted file", description = "Updates the output filename for downloads, ZIP packaging, and cloud saves.")
    @PatchMapping(value = "/jobs/{id}/files/{fileId}/rename", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> renameFile(
            @PathVariable("id") String jobId,
            @PathVariable("fileId") String fileId,
            @RequestBody Map<String, String> body) {
        String requestedName = body != null ? body.get("filename") : null;
        FileJobItem updated = jobService.renameFile(jobId, fileId, requestedName);
        return ResponseEntity.ok(Map.of(
                "success", true,
                "sanitizedFileName", updated.getSanitizedFileName()
        ));
    }

    @Operation(summary = "Delete conversion job", description = "Immediately deletes all job files and purged metadata from the server.")
    @DeleteMapping("/jobs/{id}")
    public ResponseEntity<Map<String, Object>> deleteJob(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId) {
        jobService.deleteJob(jobId);
        return ResponseEntity.ok(Map.of("success", true, "message", "Job deleted successfully"));
    }

    @Operation(summary = "Cancel file conversion", description = "Stops conversion for a specific file inside a batch job.")
    @PostMapping(value = "/jobs/{id}/files/{fileId}/cancel", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> cancelFile(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId,
            @Parameter(description = "Unique file identifier within the job")
            @PathVariable("fileId") String fileId) {
        jobService.cancelFile(jobId, fileId);
        return ResponseEntity.ok(Map.of("success", true, "status", "CANCELLED"));
    }

    @Operation(summary = "Inspect document structure", description = "Analyzes document structure and detects headings, tables, columns, and images.")
    @PostMapping(value = "/analyze", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<StructureReport> analyze(
            @Parameter(description = "Document to inspect")
            @RequestParam("file") MultipartFile file) {
        StructureReport report = jobService.analyzeSingleFile(file);
        return ResponseEntity.ok(report);
    }

    @Operation(summary = "Inspect spreadsheet metadata", description = "Returns worksheet names, headers, sample rows, and suggested vCard mappings.")
    @PostMapping(value = "/inspect-spreadsheet", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<java.util.Map<String, Object>> inspectSpreadsheet(
            @Parameter(description = "Spreadsheet file to inspect")
            @RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(jobService.inspectSpreadsheet(file));
    }

    @Operation(summary = "Preview converted spreadsheet workbook", description = "Reads the converted XLSX, XLS, ODS, CSV, or TSV output file to return multi-worksheet preview grids, formulas, hyperlinks, and embedded charts.")
    @GetMapping(value = "/jobs/{id}/files/{fileId}/spreadsheet-preview", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<java.util.Map<String, Object>> getSpreadsheetPreview(
            @PathVariable("id") String jobId,
            @PathVariable("fileId") String fileId,
            @RequestParam(value = "sheet", required = false) Integer sheetIndex,
            @RequestParam(value = "offset", required = false, defaultValue = "0") int offset,
            @RequestParam(value = "limit", required = false, defaultValue = "100") int limit) {
        return ResponseEntity.ok()
                .cacheControl(org.springframework.http.CacheControl.noStore().mustRevalidate())
                .body(jobService.getSpreadsheetPreview(jobId, fileId, sheetIndex, offset, limit));
    }

    @Operation(summary = "Get conversion capabilities", description = "Returns tested conversion pairs and their flags for the UI.")
    @GetMapping(value = "/capabilities", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<java.util.List<com.code.acklet.converter.engine.ConversionEntry>> getCapabilities() {
        return ResponseEntity.ok(jobService.getCapabilities());
    }

    @Operation(summary = "Stream job progress events", description = "Server-Sent Events endpoint streaming live job and file progress updates.")
    @GetMapping(value = "/jobs/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public org.springframework.web.servlet.mvc.method.annotation.SseEmitter streamJobEvents(
            @Parameter(description = "Unique batch job identifier")
            @PathVariable("id") String jobId) {
        return jobService.subscribeEvents(jobId);
    }
}

