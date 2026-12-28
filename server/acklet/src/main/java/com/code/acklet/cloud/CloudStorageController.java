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

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Shared REST endpoints for cloud storage import & export (Dropbox & Google Drive active; OneDrive disabled).
 * Works seamlessly for both anonymous visitors (via HttpOnly ACKLET_CLOUD_SESSION cookie)
 * and authenticated users.
 */
@RestController
@RequestMapping("/api/v1/cloud")
@RequiredArgsConstructor
public class CloudStorageController {

    public static final String SESSION_COOKIE = CloudHttpSupport.SESSION_COOKIE;

    private final CloudStorageService cloudService;
    private final CloudHttpSupport httpSupport;

    public record ImportRequest(String path, String accountId) {}

    public record GoogleImportRequest(String fileId, String fileName, String mimeType, String accountId) {}

    public record ExportJobRequest(String jobId, String fileId, String folderPath, String fileName, String accountId) {}

    @GetMapping(value = "/status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getStatus(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        return ResponseEntity.ok(cloudService.getStatus(sessionId, currentUser != null ? currentUser.getId() : null));
    }

    // -------------------------------------------------------------------------
    // DROPBOX ENDPOINTS
    // -------------------------------------------------------------------------

    @GetMapping(value = "/dropbox/auth-url", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getDropboxAuthUrl(
            @RequestParam(value = "origin", required = false) String origin,
            @RequestParam(value = "forceReapprove", required = false, defaultValue = "false") boolean forceReapprove,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return handleAuthUrl(CloudStorageService.PROVIDER_DROPBOX, origin, forceReapprove, currentUser, request, response);
    }

    @GetMapping(value = "/dropbox/callback", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> handleDropboxCallback(
            @RequestParam(value = "code", required = false) String code,
            @RequestParam(value = "state", required = false) String state,
            @RequestParam(value = "error", required = false) String error
    ) {
        return handleProviderCallback(
                CloudStorageService.PROVIDER_DROPBOX,
                cloudService.handleDropboxCallback(code, state, error)
        );
    }

    @PostMapping(value = "/dropbox/disconnect", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> disconnectDropbox(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        cloudService.disconnectDropbox(sessionId, currentUser != null ? currentUser.getId() : null);
        return ResponseEntity.ok(Map.of("disconnected", true));
    }

    @GetMapping(value = "/dropbox/files", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> listDropboxFiles(
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "path", required = false, defaultValue = "") String path,
            @RequestParam(value = "cursor", required = false) String cursor,
            @RequestParam(value = "query", required = false) String query,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            DropboxApiClient.FolderListing listing = cloudService.listDropboxFiles(sessionId, userId, accountId, path, cursor, query);
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("entries", listing.entries());
            body.put("hasMore", listing.hasMore());
            if (listing.cursor() != null) {
                body.put("cursor", listing.cursor());
            }
            return ResponseEntity.ok(body);
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return httpSupport.unauthorizedResponse(
                    CloudStorageService.PROVIDER_DROPBOX, sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @PostMapping(value = "/dropbox/import")
    public ResponseEntity<?> importDropboxFile(
            @RequestBody ImportRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            DropboxApiClient.DownloadedFile file = cloudService.importDropboxFile(
                    sessionId,
                    userId,
                    body != null ? body.accountId() : null,
                    body != null ? body.path() : null
            );
            return binaryDownloadResponse(file, "X-Dropbox-Filename", "X-Dropbox-Path");
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return httpSupport.unauthorizedResponse(
                    CloudStorageService.PROVIDER_DROPBOX, sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @PostMapping(value = "/dropbox/export", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> exportDropboxFile(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "folderPath", required = false) String folderPath,
            @RequestParam(value = "fileName", required = false) String fileName,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return handleMultipartExport(CloudStorageService.PROVIDER_DROPBOX, accountId, file, folderPath, fileName, currentUser, request, response);
    }

    @PostMapping(value = "/dropbox/export-job", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> exportConvertedJobToDropbox(
            @RequestBody ExportJobRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return handleJobExport(CloudStorageService.PROVIDER_DROPBOX, body, currentUser, request, response);
    }

    // -------------------------------------------------------------------------
    // GOOGLE DRIVE ENDPOINTS
    // -------------------------------------------------------------------------

    @GetMapping(value = "/google/auth-url", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getGoogleAuthUrl(
            @RequestParam(value = "origin", required = false) String origin,
            @RequestParam(value = "selectAccount", required = false, defaultValue = "false") boolean selectAccount,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return handleAuthUrl(CloudStorageService.PROVIDER_GOOGLE, origin, selectAccount, currentUser, request, response);
    }

    @GetMapping(value = "/google/callback", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> handleGoogleCallback(
            @RequestParam(value = "code", required = false) String code,
            @RequestParam(value = "state", required = false) String state,
            @RequestParam(value = "error", required = false) String error
    ) {
        return handleProviderCallback(
                CloudStorageService.PROVIDER_GOOGLE,
                cloudService.handleGoogleCallback(code, state, error)
        );
    }

    @PostMapping(value = "/google/disconnect", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> disconnectGoogle(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        cloudService.disconnectGoogle(sessionId, currentUser != null ? currentUser.getId() : null);
        return ResponseEntity.ok(Map.of("disconnected", true));
    }

    @PostMapping(value = "/google/import")
    public ResponseEntity<?> importGoogleDriveFile(
            @RequestBody GoogleImportRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            DropboxApiClient.DownloadedFile file = cloudService.importGoogleDriveFile(
                    sessionId,
                    userId,
                    body != null ? body.accountId() : null,
                    body != null ? body.fileId() : null,
                    body != null ? body.fileName() : null,
                    body != null ? body.mimeType() : null
            );
            return binaryDownloadResponse(file, "X-Drive-Filename", "X-Drive-FileId");
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return httpSupport.unauthorizedResponse(
                    CloudStorageService.PROVIDER_GOOGLE, sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @PostMapping(value = "/google/export", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> exportGoogleDriveFile(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "folderPath", required = false) String folderPath,
            @RequestParam(value = "fileName", required = false) String fileName,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return handleMultipartExport(CloudStorageService.PROVIDER_GOOGLE, accountId, file, folderPath, fileName, currentUser, request, response);
    }

    @PostMapping(value = "/google/export-job", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> exportConvertedJobToGoogleDrive(
            @RequestBody ExportJobRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        return handleJobExport(CloudStorageService.PROVIDER_GOOGLE, body, currentUser, request, response);
    }

    // -------------------------------------------------------------------------
    // SHARED HELPERS
    // -------------------------------------------------------------------------

    private ResponseEntity<Map<String, Object>> handleAuthUrl(
            String provider,
            String origin,
            boolean addAccountPrompt,
            User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        try {
            CloudProviderType providerType = CloudProviderType.fromString(provider);
            String authUrl = cloudService.buildAuthUrl(
                    providerType, sessionId, currentUser, origin, addAccountPrompt, false, null, null
            );
            return ResponseEntity.ok(Map.of("authUrl", authUrl));
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    private ResponseEntity<String> handleProviderCallback(String provider, CloudStorageService.CallbackOutcome outcome) {
        String label = CloudStorageService.PROVIDER_GOOGLE.equals(provider) ? "Google Drive" : "Dropbox";
        return buildCallbackHtmlResponse(provider, label, outcome);
    }

    static ResponseEntity<String> buildCallbackHtmlResponse(
            String provider,
            String label,
            CloudStorageService.CallbackOutcome outcome
    ) {
        String jsTargetOrigin = escapeJsString(outcome.targetOrigin());
        String statusText = outcome.ok()
                ? "Connected to " + label + ". Returning to Acklet..."
                : label + " authorization was not completed.";
        String accountIdJson = outcome.accountId() != null ? "'" + escapeJsString(outcome.accountId()) + "'" : "null";

        String html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Connecting " + label + "...</title></head>"
                + "<body style=\"font-family:system-ui,sans-serif;padding:24px;text-align:center\">"
                + "<p>" + statusText + "</p>"
                + "<script>"
                + "try {"
                + "  if (window.opener) {"
                + "    window.opener.postMessage({ type: 'acklet-cloud-auth', provider: '" + escapeJsString(provider) + "', ok: " + outcome.ok() + ", temporary: " + outcome.temporary() + ", accountId: " + accountIdJson + " }, '" + jsTargetOrigin + "');"
                + "  }"
                + "} catch (e) {}"
                + "window.close();"
                + "</script></body></html>";
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(html);
    }

    private ResponseEntity<byte[]> binaryDownloadResponse(
            DropboxApiClient.DownloadedFile file,
            String filenameHeader,
            String pathHeader
    ) {
        MediaType mediaType = MediaTypeFactory.getMediaType(file.name())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(mediaType);
        headers.setContentLength(file.bytes().length);
        headers.setContentDisposition(ContentDisposition.attachment().filename(file.name(), StandardCharsets.UTF_8).build());
        headers.add(filenameHeader, file.name());
        if (file.pathDisplay() != null) {
            headers.add(pathHeader, file.pathDisplay());
        }
        return new ResponseEntity<>(file.bytes(), headers, HttpStatus.OK);
    }

    private ResponseEntity<Map<String, Object>> handleMultipartExport(
            String provider,
            String accountId,
            MultipartFile file,
            String folderPath,
            String fileName,
            User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("code", "LOGIN_REQUIRED", "message", "Please sign in with Google to export files to cloud storage."));
        }
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser.getId();
        try {
            String effectiveName = (fileName != null && !fileName.isBlank()) ? fileName : file.getOriginalFilename();
            DropboxApiClient.UploadedFile uploaded = CloudStorageService.PROVIDER_GOOGLE.equals(provider)
                    ? cloudService.exportBytesToGoogleDriveFolder(sessionId, userId, accountId, file.getBytes(), null, folderPath, effectiveName, file.getContentType())
                    : cloudService.exportBytesToDropbox(sessionId, userId, accountId, file.getBytes(), folderPath, effectiveName);
            return ResponseEntity.ok(httpSupport.toUploadPayload(uploaded));
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return httpSupport.unauthorizedResponse(provider, sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Unable to process file for cloud upload."));
        }
    }

    private ResponseEntity<Map<String, Object>> handleJobExport(
            String provider,
            ExportJobRequest body,
            User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("code", "LOGIN_REQUIRED", "message", "Please sign in with Google to export files to cloud storage."));
        }
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser.getId();
        try {
            if (body == null || body.jobId() == null || body.fileId() == null) {
                return ResponseEntity.badRequest().body(Map.of("message", "jobId and fileId are required."));
            }
            DropboxApiClient.UploadedFile uploaded = cloudService.exportConvertedJobFile(
                    provider,
                    sessionId,
                    userId,
                    body.accountId(),
                    body.jobId(),
                    body.fileId(),
                    null,
                    body.folderPath(),
                    body.fileName()
            );
            return ResponseEntity.ok(httpSupport.toUploadPayload(uploaded));
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return httpSupport.unauthorizedResponse(provider, sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    private static String escapeJsString(String raw) {
        if (raw == null) return "";
        return raw.replace("\\", "\\\\").replace("'", "\\'").replace("\"", "\\\"");
    }
}
