package com.code.acklet.wmremover;

import com.code.acklet.wmremover.WmRemoverJobDto.*;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Slf4j
@RestController
@RequestMapping("/api/watermark-remover")
@RequiredArgsConstructor
@Tag(name = "Watermark Remover API", description = "Async watermark detection (OCR + OpenCV) and crop-based LaMa ONNX inpainting")
public class WmRemoverController {

    private final WmRemoverJobService jobService;
    private final ObjectMapper objectMapper;

    @Operation(summary = "Render PNG preview for extended formats (HEIC, AVIF, TIFF, etc.)")
    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> preview(
            @RequestParam("image") MultipartFile image
    ) throws IOException {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .contentType(MediaType.IMAGE_PNG)
                .body(jobService.renderPreviewPng(image));
    }

    @Operation(summary = "Auto-detect watermark boxes (OCR + logo/overlay edge/template)")
    @PostMapping(value = "/detect", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<DetectResponse> detect(
            @RequestParam("image") MultipartFile image,
            @RequestParam(value = "template", required = false) MultipartFile template,
            @RequestParam(value = "useOcr", required = false, defaultValue = "true") boolean useOcr,
            @RequestParam(value = "sensitivity", required = false, defaultValue = "medium") String sensitivity
    ) throws IOException {
        return ResponseEntity.ok(jobService.detect(image, template, useOcr, Sensitivity.from(sensitivity)));
    }

    @Operation(summary = "Submit a watermark removal job (single or batch)")
    @PostMapping(value = "/jobs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<WmRemoverJobResponse> createJob(
            @RequestParam(value = "images", required = false) List<MultipartFile> images,
            @RequestParam(value = "image", required = false) MultipartFile singleImage,
            @RequestParam(value = "mask", required = false) MultipartFile mask,
            @RequestParam(value = "regions", required = false) String regionsJson,
            @RequestParam(value = "mode", required = false, defaultValue = "inpaint") String mode,
            @RequestParam(value = "sensitivity", required = false, defaultValue = "medium") String sensitivity,
            @RequestParam(value = "useOcr", required = false, defaultValue = "true") boolean useOcr,
            @RequestParam(value = "outputFormat", required = false, defaultValue = "original") String outputFormat,
            @RequestParam(value = "itemRegions", required = false) String itemRegionsJson,
            MultipartHttpServletRequest multipartRequest
    ) throws IOException {
        List<MultipartFile> files = new ArrayList<>();
        if (images != null) files.addAll(images);
        if (singleImage != null && !singleImage.isEmpty()) files.add(singleImage);

        List<DetectedRegion> regions = Collections.emptyList();
        if (regionsJson != null && !regionsJson.isBlank()) {
            try {
                regions = objectMapper.readValue(regionsJson, new TypeReference<>() {});
            } catch (Exception e) {
                throw new IllegalArgumentException("Invalid regions JSON payload: " + e.getMessage());
            }
        }

        // Optional per-image masks (mask_0, mask_1, ...) and per-image regions array
        List<MultipartFile> perImageMasks = null;
        if (multipartRequest != null && !files.isEmpty()) {
            boolean anyPerImageMask = false;
            List<MultipartFile> foundMasks = new ArrayList<>(files.size());
            for (int i = 0; i < files.size(); i++) {
                MultipartFile mf = multipartRequest.getFile("mask_" + i);
                if (mf != null && !mf.isEmpty()) {
                    anyPerImageMask = true;
                    foundMasks.add(mf);
                } else {
                    foundMasks.add(null);
                }
            }
            if (anyPerImageMask) {
                perImageMasks = foundMasks;
            }
        }

        List<List<DetectedRegion>> perImageRegions = null;
        if (itemRegionsJson != null && !itemRegionsJson.isBlank()) {
            try {
                perImageRegions = objectMapper.readValue(itemRegionsJson, new TypeReference<>() {});
            } catch (Exception e) {
                throw new IllegalArgumentException("Invalid itemRegions JSON payload: " + e.getMessage());
            }
        }

        WmRemoverOptions options = new WmRemoverOptions(
                RemovalMode.from(mode),
                Sensitivity.from(sensitivity),
                useOcr,
                outputFormat
        );
        WmRemoverJobResponse job = jobService.createJob(files, mask, regions, perImageMasks, perImageRegions, options);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(job);
    }

    @Operation(summary = "Get watermark removal job status and result URLs")
    @GetMapping(value = "/jobs/{id}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<WmRemoverJobResponse> getJob(@PathVariable("id") String id) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .body(jobService.getJob(id));
    }

    @Operation(summary = "Download or preview cleaned image, original image, or mask")
    @GetMapping("/jobs/{id}/files/{fileId}")
    public ResponseEntity<Resource> getFile(
            @PathVariable("id") String id,
            @PathVariable("fileId") String fileId,
            @RequestParam(value = "variant", required = false, defaultValue = "result") String variant,
            @RequestParam(value = "inline", required = false, defaultValue = "false") boolean inline
    ) {
        Resource res = jobService.getFileResource(id, fileId, variant);
        String fmt = jobService.getOutputFormat(id, fileId, variant);
        String filename = jobService.getDownloadFilename(id, fileId);
        MediaType mediaType = switch (fmt) {
            case "jpg", "jpeg" -> MediaType.IMAGE_JPEG;
            case "webp" -> MediaType.parseMediaType("image/webp");
            case "gif" -> MediaType.IMAGE_GIF;
            case "bmp" -> MediaType.parseMediaType("image/bmp");
            case "tif", "tiff" -> MediaType.parseMediaType("image/tiff");
            case "avif" -> MediaType.parseMediaType("image/avif");
            case "heic" -> MediaType.parseMediaType("image/heic");
            case "svg" -> MediaType.parseMediaType("image/svg+xml");
            default -> MediaType.IMAGE_PNG;
        };
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(filename, StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .contentType(mediaType)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(res);
    }

    @Operation(summary = "Download ZIP archive of batch cleaned images")
    @GetMapping("/jobs/{id}/zip")
    public ResponseEntity<Resource> getZip(@PathVariable("id") String id) {
        Resource zip = jobService.getZipResource(id);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename("watermark-removed-batch.zip", StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(zip);
    }

    @Operation(summary = "Delete temporary job files immediately")
    @DeleteMapping("/jobs/{id}")
    public ResponseEntity<Void> deleteJob(@PathVariable("id") String id) {
        jobService.deleteJob(id);
        return ResponseEntity.noContent().build();
    }
}
