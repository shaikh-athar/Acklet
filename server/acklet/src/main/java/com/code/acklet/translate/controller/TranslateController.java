package com.code.acklet.translate.controller;

import com.code.acklet.shared.dto.ApiResponse;
import com.code.acklet.translate.model.TranslateModels.*;
import com.code.acklet.translate.service.TranslateJobService;
import com.code.acklet.translate.service.TranslationEngine;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * REST + SSE controller for Acklet Translate Files (/api/v1/translate/*).
 * Never logs document text or translated payloads.
 */
@RestController
@RequestMapping("/api/v1/translate")
@RequiredArgsConstructor
@Tag(name = "Translate Files API", description = "Document language detection, async batch translation, QA validation, and ephemeral downloads")
public class TranslateController {

    private final TranslateJobService jobService;
    private final TranslationEngine translationEngine;
    private final ObjectMapper objectMapper;

    @Operation(summary = "Engine health status")
    @GetMapping(value = "/health", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<Map<String, Object>>> health() {
        CapabilitiesInfo caps = jobService.getCapabilities();
        Map<String, Object> health = new java.util.LinkedHashMap<>(translationEngine.getHealthStatus());
        health.put("provider", caps.getActiveProvider());
        health.put("ocrReady", caps.isOcrReady());
        return ResponseEntity.ok(ApiResponse.success(health, "Translate engine status"));
    }

    @Operation(summary = "Get supported formats, languages, limits, and retention policy")
    @GetMapping(value = "/capabilities", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<CapabilitiesInfo>> capabilities() {
        return ResponseEntity.ok(ApiResponse.success(jobService.getCapabilities(), "Translate capabilities"));
    }

    @Operation(summary = "Detect source language, mixed segments, page count, and estimates before job submission")
    @PostMapping(value = "/detect", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<DetectResult>> detect(@RequestParam("file") MultipartFile file) throws Exception {
        DetectResult result = jobService.detectFile(file);
        return ResponseEntity.ok(ApiResponse.success(result, "Language detection complete"));
    }

    @Operation(summary = "Create asynchronous batch translation job")
    @PostMapping(value = "/jobs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<TranslationJob>> createJob(
            @RequestParam("files") MultipartFile[] files,
            @RequestParam(value = "options", required = false) String optionsJson
    ) {
        TranslateOptions options = new TranslateOptions();
        if (optionsJson != null && !optionsJson.isBlank()) {
            try {
                options = objectMapper.readValue(optionsJson, TranslateOptions.class);
            } catch (Exception e) {
                throw new IllegalArgumentException("Invalid translation options payload.");
            }
        }
        TranslationJob job = jobService.createJob(files, options);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(ApiResponse.success(job, "Translation job queued"));
    }

    @Operation(summary = "Poll translation job status, previews, and QA reports")
    @GetMapping(value = "/jobs/{jobId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<TranslationJob>> getJob(@PathVariable("jobId") String jobId) {
        TranslationJob job = jobService.getJob(jobId);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .header(HttpHeaders.PRAGMA, "no-cache")
                .body(ApiResponse.success(job, "Translation job status"));
    }

    @Operation(summary = "Stream live translation job progress via SSE")
    @GetMapping(value = "/jobs/{jobId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamEvents(
            @PathVariable("jobId") String jobId,
            @RequestHeader(value = "Last-Event-ID", required = false) String lastEventIdHeader,
            @RequestParam(value = "lastEventId", required = false) String lastEventIdParam
    ) {
        String effectiveLastEventId = (lastEventIdHeader != null && !lastEventIdHeader.isBlank())
                ? lastEventIdHeader
                : lastEventIdParam;
        return jobService.subscribeEvents(jobId, effectiveLastEventId);
    }

    @Operation(summary = "Retry failed target language tasks in a job")
    @PostMapping(value = "/jobs/{jobId}/retry", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<TranslationJob>> retryFailed(
            @PathVariable("jobId") String jobId,
            @RequestParam(value = "taskId", required = false) String taskId
    ) {
        TranslationJob job = jobService.retryFailed(jobId, taskId);
        return ResponseEntity.ok(ApiResponse.success(job, "Failed translation task(s) re-queued"));
    }

    @Operation(summary = "Download a single translated output file")
    @GetMapping(value = "/jobs/{jobId}/files/{fileId}/targets/{taskId}/download")
    public ResponseEntity<Resource> downloadTarget(
            @PathVariable("jobId") String jobId,
            @PathVariable("fileId") String fileId,
            @PathVariable("taskId") String taskId
    ) throws Exception {
        TranslateJobService.DownloadPayload payload = jobService.getTargetDownload(jobId, fileId, taskId);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(payload.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(payload.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-File-Checksum", payload.sha256())
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .body(payload.resource());
    }

    @Operation(summary = "Download all completed translations in a ZIP archive")
    @GetMapping(value = "/jobs/{jobId}/download-zip", produces = "application/zip")
    public ResponseEntity<Resource> downloadZip(@PathVariable("jobId") String jobId) throws Exception {
        TranslateJobService.DownloadPayload payload = jobService.getZipDownload(jobId);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(payload.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-File-Checksum", payload.sha256())
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .body(payload.resource());
    }

    @Operation(summary = "Immediately purge uploaded and generated files for a job")
    @DeleteMapping(value = "/jobs/{jobId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<Void>> deleteJob(@PathVariable("jobId") String jobId) {
        jobService.deleteJobNow(jobId);
        return ResponseEntity.ok(ApiResponse.success(null, "Job files deleted permanently"));
    }
}
