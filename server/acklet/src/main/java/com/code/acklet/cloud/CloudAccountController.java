package com.code.acklet.cloud;

import com.code.acklet.user.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Unified REST API for multi-account cloud management, official Picker session issuance,
 * OneDrive OAuth/Graph endpoints, and common file-import streaming across all providers.
 */
@RestController
@RequestMapping("/api/v1/cloud")
@RequiredArgsConstructor
public class CloudAccountController {

    private final CloudAccountManager accountManager;
    private final CloudStorageService cloudService;
    private final CloudFileImportService importService;
    private final CloudTokenStore tokenStore;
    private final CloudHttpSupport httpSupport;

    public record ConnectAccountRequest(
            String origin,
            String mode,
            String loginHint,
            String targetAccountId,
            Boolean temporary
    ) {}

    public record CommonImportRequest(
            String provider,
            String accountId,
            String fileId,
            String path,
            String fileName,
            String mimeType,
            List<String> allowedExtensions,
            List<String> allowedMimeTypes
    ) {}

    @GetMapping(value = "/accounts", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> listAllAccounts(
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        return ResponseEntity.ok(accountManager.listUnifiedAccounts(sessionId, currentUser));
    }

    @PostMapping(value = "/accounts/{provider}/connect", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> connectProviderAccount(
            @PathVariable("provider") String providerRaw,
            @RequestBody(required = false) ConnectAccountRequest body,
            @RequestParam(value = "origin", required = false) String queryOrigin,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        try {
            CloudProviderType provider = CloudProviderType.fromString(providerRaw);
            String origin = (body != null && body.origin() != null && !body.origin().isBlank())
                    ? body.origin()
                    : (queryOrigin != null && !queryOrigin.isBlank() ? queryOrigin : request.getHeader("Origin"));
            String mode = body != null && body.mode() != null ? body.mode() : "add";
            boolean addAccount = "add".equalsIgnoreCase(mode);
            boolean temporary = body != null && Boolean.TRUE.equals(body.temporary());
            String authUrl = cloudService.buildAuthUrl(
                    provider,
                    sessionId,
                    currentUser,
                    origin,
                    addAccount,
                    temporary,
                    body != null ? body.targetAccountId() : null,
                    body != null ? body.loginHint() : null
            );
            return ResponseEntity.ok(Map.of(
                    "provider", provider.slug(),
                    "authUrl", authUrl
            ));
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @PostMapping(value = "/accounts/{accountId}/activate", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> activateAccount(
            @PathVariable("accountId") String accountId,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            Map<String, Object> activated = accountManager.activateAccount(sessionId, userId, accountId);
            return ResponseEntity.ok(activated);
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return ResponseEntity.status(401).body(Map.of("code", "REAUTH_REQUIRED", "message", unauth.getMessage()));
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @PostMapping(value = "/accounts/{accountId}/reconnect", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> reconnectAccount(
            @PathVariable("accountId") String accountId,
            @RequestBody(required = false) ConnectAccountRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            CloudTokenStore.TokenRecord existing = tokenStore.findAccountById(sessionId, userId, accountId)
                    .orElseThrow(() -> new DropboxApiClient.CloudApiException(404, "ACCOUNT_NOT_FOUND", "Connected cloud account not found.", null));
            CloudProviderType provider = CloudProviderType.fromString(existing.provider());
            String origin = body != null && body.origin() != null ? body.origin() : request.getHeader("Origin");
            String authUrl = cloudService.buildAuthUrl(
                    provider,
                    sessionId,
                    currentUser,
                    origin,
                    false,
                    existing.temporary(),
                    existing.id(),
                    existing.accountEmail()
            );
            return ResponseEntity.ok(Map.of(
                    "provider", provider.slug(),
                    "accountId", existing.id(),
                    "authUrl", authUrl
            ));
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @DeleteMapping(value = "/accounts/{accountId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> disconnectAccount(
            @PathVariable("accountId") String accountId,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        boolean removed = accountManager.disconnectAccount(sessionId, userId, accountId);
        if (!removed) {
            return ResponseEntity.status(404).body(Map.of("code", "ACCOUNT_NOT_FOUND", "message", "Cloud account not found."));
        }
        return ResponseEntity.ok(Map.of("disconnected", true, "accountId", accountId));
    }

    /**
     * Issues a short-lived, account-specific Picker session for official client-side pickers (Google Picker / OneDrive).
     * Never cached or written to browser storage; ownership validated on every request.
     */
    @GetMapping(value = "/accounts/{accountId}/picker-session", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getPickerSession(
            @PathVariable("accountId") String accountId,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            Map<String, Object> session = accountManager.issuePickerSession(sessionId, userId, accountId);
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .header("Pragma", "no-cache")
                    .body(session);
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return ResponseEntity.status(401).cacheControl(CacheControl.noStore())
                    .body(Map.of("code", "REAUTH_REQUIRED", "message", unauth.getMessage()));
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    /**
     * Common streamed cloud import endpoint backed by GoogleDriveProvider, DropboxProvider, and OneDriveProvider.
     */
    @PostMapping(value = "/import")
    public ResponseEntity<StreamingResponseBody> importFromAnyProvider(
            @RequestBody CommonImportRequest body,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        if (body == null) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_REQUEST", "Import payload is required.", null);
        }
        CloudProviderType provider = CloudProviderType.fromString(body.provider());
        String fileRef = (body.fileId() != null && !body.fileId().isBlank()) ? body.fileId() : body.path();
        Set<String> extSet = body.allowedExtensions() != null ? Set.copyOf(body.allowedExtensions()) : Set.of();
        Set<String> mimeSet = body.allowedMimeTypes() != null ? Set.copyOf(body.allowedMimeTypes()) : Set.of();

        CloudImportedFile imported = importService.importSingle(
                provider,
                sessionId,
                userId,
                body.accountId(),
                fileRef,
                body.fileName(),
                body.mimeType(),
                extSet,
                mimeSet
        );

        MediaType mediaType = MediaTypeFactory.getMediaType(imported.fileName())
                .orElseGet(() -> {
                    try {
                        return imported.mimeType() != null && !imported.mimeType().isBlank()
                                ? MediaType.parseMediaType(imported.mimeType())
                                : MediaType.APPLICATION_OCTET_STREAM;
                    } catch (Exception ignored) {
                        return MediaType.APPLICATION_OCTET_STREAM;
                    }
                });
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(mediaType);
        if (imported.fileSize() >= 0) {
            headers.setContentLength(imported.fileSize());
        }
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename(imported.fileName(), StandardCharsets.UTF_8)
                .build());
        headers.add("X-Cloud-Provider", imported.provider().slug());
        headers.add("X-Cloud-AccountId", imported.sourceAccountId());
        headers.add("X-Cloud-Filename", imported.fileName());
        headers.add("X-Cloud-FileId", imported.originalFileId());

        StreamingResponseBody streamBody = out -> {
            try (InputStream in = imported.stream()) {
                in.transferTo(out);
                out.flush();
            }
        };
        return new ResponseEntity<>(streamBody, headers, org.springframework.http.HttpStatus.OK);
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
        return httpSupport.unauthorizedResponse("google", sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
    }

    @ExceptionHandler(DropboxApiClient.CloudApiException.class)
    public ResponseEntity<Map<String, Object>> handleCloudApiError(DropboxApiClient.CloudApiException ex) {
        return httpSupport.mapCloudException(ex);
    }

    // -------------------------------------------------------------------------
    // ONEDRIVE OAUTH & GRAPH API ENDPOINTS
    // -------------------------------------------------------------------------

    @GetMapping(value = "/onedrive/auth-url", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getOneDriveAuthUrl(
            @RequestParam(value = "origin", required = false) String origin,
            @RequestParam(value = "selectAccount", required = false, defaultValue = "false") boolean selectAccount,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        try {
            String authUrl = cloudService.buildOneDriveAuthUrl(
                    sessionId,
                    currentUser != null ? currentUser.getId() : null,
                    origin,
                    selectAccount,
                    null,
                    null
            );
            return ResponseEntity.ok(Map.of("authUrl", authUrl));
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }

    @GetMapping(value = "/onedrive/callback", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> handleOneDriveCallback(
            @RequestParam(value = "code", required = false) String code,
            @RequestParam(value = "state", required = false) String state,
            @RequestParam(value = "error", required = false) String error
    ) {
        return CloudStorageController.buildCallbackHtmlResponse("onedrive", "Microsoft OneDrive",
                cloudService.handleOneDriveCallback(code, state, error));
    }

    @GetMapping(value = "/onedrive/files", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> listOneDriveFiles(
            @RequestParam(value = "accountId", required = false) String accountId,
            @RequestParam(value = "folderId", required = false, defaultValue = "root") String folderId,
            @RequestParam(value = "nextLink", required = false) String nextLink,
            @RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "pageSize", required = false) Integer pageSize,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        String sessionId = httpSupport.getOrCreateSessionId(request, response);
        UUID userId = currentUser != null ? currentUser.getId() : null;
        try {
            OneDriveApiClient.OneDriveListing listing = cloudService.listOneDriveFiles(
                    sessionId, userId, accountId, folderId, nextLink, query, pageSize
            );
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("entries", listing.entries());
            body.put("folderId", listing.folderId());
            body.put("folderName", listing.folderName());
            if (listing.nextLink() != null) {
                body.put("nextLink", listing.nextLink());
            }
            return ResponseEntity.ok(body);
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            return httpSupport.unauthorizedResponse("onedrive", sessionId, userId, request.getHeader("Origin"), unauth.getMessage());
        } catch (DropboxApiClient.CloudApiException e) {
            return httpSupport.mapCloudException(e);
        }
    }
}
