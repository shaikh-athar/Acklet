package com.code.acklet.bgremover;

import com.code.acklet.bgremover.BgRemoverJobDto.*;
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

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/background-remover")
@RequiredArgsConstructor
@Tag(name = "Background Remover API", description = "Async AI background removal with BiRefNet/U2-Net ONNX, alpha matting, and custom backgrounds")
public class BgRemoverController {

    private final BgRemoverJobService jobService;

    @Operation(summary = "Submit a background removal job (single or batch)")
    @PostMapping(value = "/jobs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BgRemoverJobResponse> createJob(
            @RequestParam(value = "images", required = false) List<MultipartFile> images,
            @RequestParam(value = "image", required = false) MultipartFile singleImage,
            @RequestParam(value = "mode", required = false, defaultValue = "fast") String mode,
            @RequestParam(value = "model", required = false, defaultValue = "auto") String model,
            @RequestParam(value = "edgeCleanup", required = false, defaultValue = "15") int edgeCleanup,
            @RequestParam(value = "defringe", required = false, defaultValue = "true") boolean defringe,
            @RequestParam(value = "bgType", required = false, defaultValue = "transparent") String bgType,
            @RequestParam(value = "bgValue", required = false, defaultValue = "") String bgValue,
            @RequestParam(value = "bgImage", required = false) MultipartFile bgImage
    ) throws IOException {
        List<MultipartFile> files = new ArrayList<>();
        if (images != null) files.addAll(images);
        if (singleImage != null && !singleImage.isEmpty()) files.add(singleImage);

        BgRemoverOptions options = new BgRemoverOptions(
                QualityMode.from(mode),
                ModelChoice.from(model),
                Math.max(0, Math.min(100, edgeCleanup)),
                defringe,
                BgType.from(bgType),
                bgValue
        );
        BgRemoverJobResponse job = jobService.createJob(files, bgImage, options);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(job);
    }

    @Operation(summary = "Get background removal job status and result URLs")
    @GetMapping(value = "/jobs/{id}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BgRemoverJobResponse> getJob(@PathVariable("id") String id) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .body(jobService.getJob(id));
    }

    @Operation(summary = "Download or preview processed PNG output")
    @GetMapping("/jobs/{id}/files/{fileId}")
    public ResponseEntity<Resource> getFile(
            @PathVariable("id") String id,
            @PathVariable("fileId") String fileId,
            @RequestParam(value = "variant", required = false, defaultValue = "result") String variant,
            @RequestParam(value = "inline", required = false, defaultValue = "false") boolean inline
    ) {
        Resource res = jobService.getFileResource(id, fileId, variant);
        String filename = jobService.getDownloadFilename(id, fileId);
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(filename, StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .contentType(MediaType.IMAGE_PNG)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(res);
    }

    @Operation(summary = "Download ZIP archive of batch background-removed PNGs")
    @GetMapping("/jobs/{id}/zip")
    public ResponseEntity<Resource> getZip(@PathVariable("id") String id) {
        Resource zip = jobService.getZipResource(id);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename("background-removed-batch.zip", StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().mustRevalidate())
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(zip);
    }

    @Operation(summary = "Re-composite job outputs onto a solid color, gradient, or custom background image")
    @PostMapping(value = "/jobs/{id}/recomposite", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BgRemoverJobResponse> recomposite(
            @PathVariable("id") String id,
            @RequestParam(value = "bgType", defaultValue = "transparent") String bgType,
            @RequestParam(value = "bgValue", required = false, defaultValue = "") String bgValue,
            @RequestParam(value = "bgImage", required = false) MultipartFile bgImage
    ) throws IOException {
        return ResponseEntity.ok(jobService.recompositeJob(id, BgType.from(bgType), bgValue, bgImage));
    }

    @Operation(summary = "Delete temporary job files immediately")
    @DeleteMapping("/jobs/{id}")
    public ResponseEntity<Void> deleteJob(@PathVariable("id") String id) {
        jobService.deleteJob(id);
        return ResponseEntity.noContent().build();
    }
}
