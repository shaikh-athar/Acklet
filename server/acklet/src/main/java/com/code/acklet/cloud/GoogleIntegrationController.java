package com.code.acklet.cloud;

import com.code.acklet.user.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Endpoints powering Acklet's custom Google Drive file picker, temporary account switching,
 * streaming downloads, and exports. Never exposes OAuth tokens to the browser.
 */
@RestController
@RequestMapping({"/api/v1/integrations/google", "/integrations/google"})
@RequiredArgsConstructor
public class GoogleIntegrationController {

    private final CloudStorageService cloudService;
    private final CloudHttpSupport httpSupport;

    public record AccountAuthRequest(String origin) {}

    public record UploadJobRequest(String jobId, String fileId, String folderId, String folderPath, String fileName, String accountId) {}

    @GetMapping(value = "/accounts", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getAccounts(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        return ResponseEntity.ok(cloudService.getGoogleAccounts(sessionId, currentUser));
    }

    @PostMapping(value = "/connect", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> connectDefaultAccount(
            @RequestBody(required = false) AccountAuthRequest body,
            @RequestParam(value = "origin", required = false) String queryOrigin,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        String origin = resolveOrigin(body, queryOrigin, request);
        String authUrl = cloudService.buildGoogleAuthUrl(sessionId, currentUser, origin, false);
        return ResponseEntity.ok(Map.of("authUrl", authUrl, "temporary", false));
    }

    @PostMapping(value = "/switch-account", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> switchAccount(
            @RequestBody(required = false) AccountAuthRequest body,
            @RequestParam(value = "origin", required = false) String queryOrigin,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        String origin = resolveOrigin(body, queryOrigin, request);
        String authUrl = cloudService.buildGoogleAuthUrl(sessionId, currentUser, origin, true);
        return ResponseEntity.ok(Map.of("authUrl", authUrl, "temporary", true));
    }

    @DeleteMapping(value = "/temporary-account", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> dropTemporaryAccount(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        cloudService.dropTemporaryGoogleAccount(sessionId, userId);
        return ResponseEntity.ok(cloudService.getGoogleAccounts(sessionId, currentUser));
    }

    @DeleteMapping(value = "/account", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> deleteAccount(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return disconnectAll(currentUser, request, response);
    }

    @PostMapping(value = "/disconnect", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> disconnectPost(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return disconnectAll(currentUser, request, response);
    }

    private ResponseEntity<Map<String, Object>> disconnectAll(
            User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        cloudService.disconnectGoogle(sessionId, userId);
        return ResponseEntity.ok(Map.of("disconnected", true));
    }

    @GetMapping(value = "/files", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> listFiles(
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "folderId", required = false, defaultValue = "root") String folderId,
            @RequestParam(value = "pageToken", required = false) String pageToken,
            @RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "pageSize", required = false) Integer pageSize,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        GoogleDriveApiClient.DriveFileListing listing = cloudService.listGoogleFiles(
                sessionId, userId, accountId, folderId, pageToken, query, pageSize);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("files", listing.files());
        payload.put("folderId", listing.folderId());
        payload.put("folderName", listing.folderName());
        if (listing.nextPageToken() != null) {
            payload.put("nextPageToken", listing.nextPageToken());
        }
        return ResponseEntity.ok(payload);
    }

    @GetMapping(value = "/files/{id}/download")
    public ResponseEntity<StreamingResponseBody> downloadFile(
            @PathVariable("id") String fileId,
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "fallbackName", required = false) String fallbackName,
            @RequestParam(value = "mimeType", required = false) String mimeType,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        GoogleDriveApiClient.StreamedDriveFile streamed = cloudService.streamGoogleDriveFile(
                sessionId, userId, accountId, fileId, fallbackName, mimeType);

        MediaType resolvedMediaType = resolveMediaType(streamed.mimeType(), streamed.name());
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(resolvedMediaType);
        if (streamed.contentLength() >= 0) {
            headers.setContentLength(streamed.contentLength());
        }
        headers.setContentDisposition(
                ContentDisposition.attachment().filename(streamed.name(), StandardCharsets.UTF_8).build());
        headers.add("X-Drive-Filename", streamed.name());
        headers.add("X-Drive-FileId", streamed.fileId());

        long maxBytes = cloudService.getMaxFileBytes();
        StreamingResponseBody body = outputStream -> {
            try (InputStream in = streamed.stream()) {
                byte[] buffer = new byte[16384];
                long total = 0L;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    total += read;
                    if (total > maxBytes) {
                        throw new IllegalStateException("File exceeds maximum transfer limit.");
                    }
                    outputStream.write(buffer, 0, read);
                }
                outputStream.flush();
            }
        };
        return new ResponseEntity<>(body, headers, HttpStatus.OK);
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> uploadMultipart(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "folderId", required = false) String folderId,
            @RequestParam(value = "folderPath", required = false) String folderPath,
            @RequestParam(value = "fileName", required = false) String fileName,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("code", "LOGIN_REQUIRED", "message", "Please sign in with Google to export files to Google Drive."));
        }
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser.getId();
        try {
            String effectiveName = (fileName != null && !fileName.isBlank()) ? fileName : file.getOriginalFilename();
            DropboxApiClient.UploadedFile uploaded = cloudService.exportBytesToGoogleDriveFolder(
                    sessionId, userId, accountId, file.getBytes(), folderId, folderPath, effectiveName, file.getContentType());
            return ResponseEntity.ok(httpSupport.toUploadPayload(uploaded));
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("code", "UPLOAD_FAILED", "message", "Unable to process file for Google Drive upload."));
        }
    }

    @PostMapping(value = "/upload", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> uploadConvertedJob(
            @RequestBody UploadJobRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("code", "LOGIN_REQUIRED", "message", "Please sign in with Google to export files to Google Drive."));
        }
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser.getId();
        if (body == null || body.jobId() == null || body.fileId() == null) {
            return ResponseEntity.badRequest()
                    .body(Map.of("code", "INVALID_REQUEST", "message", "jobId and fileId are required."));
        }
        DropboxApiClient.UploadedFile uploaded = cloudService.exportConvertedJobFile(
                CloudStorageService.PROVIDER_GOOGLE,
                sessionId,
                userId,
                body.accountId(),
                body.jobId(),
                body.fileId(),
                body.folderId(),
                body.folderPath(),
                body.fileName()
        );
        return ResponseEntity.ok(httpSupport.toUploadPayload(uploaded));
    }

    @ExceptionHandler(DropboxApiClient.UnauthorizedTokenException.class)
    public ResponseEntity<Map<String, Object>> handleUnauthorized(
            DropboxApiClient.UnauthorizedTokenException unauth,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        return httpSupport.unauthorizedResponse(
                CloudStorageService.PROVIDER_GOOGLE, sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
    }

    @ExceptionHandler(DropboxApiClient.CloudApiException.class)
    public ResponseEntity<Map<String, Object>> handleCloudError(DropboxApiClient.CloudApiException ex) {
        return httpSupport.mapCloudException(ex);
    }

    private static String resolveOrigin(AccountAuthRequest body, String queryOrigin, HttpServletRequest request) {
        if (body != null && body.origin() != null && !body.origin().isBlank()) {
            return body.origin();
        }
        if (queryOrigin != null && !queryOrigin.isBlank()) {
            return queryOrigin;
        }
        return request != null ? request.getHeader("Origin") : null;
    }

    private static MediaType resolveMediaType(String mimeType, String filename) {
        if (mimeType != null && !mimeType.isBlank()) {
            try {
                return MediaType.parseMediaType(mimeType);
            } catch (Exception ignored) {}
        }
        return MediaTypeFactory.getMediaType(filename).orElse(MediaType.APPLICATION_OCTET_STREAM);
    }
}
