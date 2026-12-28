package com.code.acklet.converter.platform;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Endpoints for checking online platform configuration and opening converted files
 * in Google Workspace (Drive) or Microsoft Office Online (OneDrive / Graph).
 */
@RestController
@RequestMapping("/api/file-converter/platforms")
@RequiredArgsConstructor
public class PlatformOpenController {

    public static final String SESSION_COOKIE = "ACKLET_FC_SESSION";

    private final PlatformOpenService platformOpenService;

    public record OpenRequest(String jobId, String fileId, String app, boolean consentAccepted) {}

    @GetMapping(value = "/status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Map<String, Boolean>>> getStatus(
            HttpServletRequest request,
            HttpServletResponse response) {
        String sessionId = getOrCreateSessionId(request, response);
        return ResponseEntity.ok(platformOpenService.getStatus(sessionId));
    }

    @GetMapping(value = "/{platform}/auth-url", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getAuthUrl(
            @PathVariable("platform") String platform,
            HttpServletRequest request,
            HttpServletResponse response) {
        String sessionId = getOrCreateSessionId(request, response);
        try {
            String authUrl = platformOpenService.buildAuthorizationUrl(platform, sessionId);
            return ResponseEntity.ok(Map.of("authUrl", authUrl));
        } catch (PlatformOpenService.PlatformOpenException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping(value = "/{platform}/callback", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> handleCallback(
            @PathVariable("platform") String platform,
            @RequestParam(value = "code", required = false) String code,
            @RequestParam(value = "state", required = false) String state,
            @RequestParam(value = "error", required = false) String error) {
        boolean ok = false;
        if (error == null && code != null && !code.isBlank() && state != null && !state.isBlank()) {
            try {
                platformOpenService.handleOAuthCallback(platform, code, state);
                ok = true;
            } catch (Exception ignored) {
                ok = false;
            }
        }
        String safePlatform = "google".equalsIgnoreCase(platform) ? "google" : "unsupported";
        String html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Connecting...</title></head>"
                + "<body><p>" + (ok ? "Connected. Returning to Acklet..." : "Authorization was cancelled.") + "</p>"
                + "<script>"
                + "try { if (window.opener) { window.opener.postMessage({ type: 'acklet-platform-auth', platform: '" + safePlatform + "', ok: " + ok + " }, '*'); } } catch (e) {}"
                + "window.close();"
                + "</script></body></html>";
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(html);
    }

    @PostMapping(value = "/{platform}/open", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> openFile(
            @PathVariable("platform") String platform,
            @RequestBody OpenRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        String sessionId = getOrCreateSessionId(request, response);
        try {
            PlatformOpenService.OpenResult result = platformOpenService.openConvertedFile(
                    platform,
                    sessionId,
                    body.jobId(),
                    body.fileId(),
                    body.app(),
                    body.consentAccepted()
            );
            return ResponseEntity.ok(toOpenPayload(result));
        } catch (PlatformOpenService.PlatformOpenException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("message", PlatformOpenService.FAILURE_MESSAGE));
        }
    }

    @PostMapping(value = "/{platform}/open-upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> openUploadedFile(
            @PathVariable("platform") String platform,
            @RequestPart("file") MultipartFile file,
            @RequestParam("app") String app,
            @RequestParam(value = "fileName", required = false) String fileName,
            @RequestParam(value = "consentAccepted", defaultValue = "false") boolean consentAccepted,
            HttpServletRequest request,
            HttpServletResponse response) {
        String sessionId = getOrCreateSessionId(request, response);
        try {
            String effectiveName = (fileName != null && !fileName.isBlank()) ? fileName : file.getOriginalFilename();
            byte[] bytes = file != null ? file.getBytes() : new byte[0];
            PlatformOpenService.OpenResult result = platformOpenService.openUploadedBytes(
                    platform,
                    sessionId,
                    app,
                    effectiveName,
                    null,
                    bytes,
                    consentAccepted
            );
            return ResponseEntity.ok(toOpenPayload(result));
        } catch (PlatformOpenService.PlatformOpenException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("message", PlatformOpenService.FAILURE_MESSAGE));
        }
    }

    private Map<String, Object> toOpenPayload(PlatformOpenService.OpenResult result) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("needsAuth", result.needsAuth());
        if (result.authUrl() != null) {
            payload.put("authUrl", result.authUrl());
        }
        if (result.url() != null) {
            payload.put("url", result.url());
        }
        if (result.outputSha256() != null) {
            payload.put("outputSha256", result.outputSha256());
        }
        if (result.fileName() != null) {
            payload.put("fileName", result.fileName());
        }
        if (result.sizeBytes() > 0) {
            payload.put("sizeBytes", result.sizeBytes());
        }
        return payload;
    }

    private String getOrCreateSessionId(HttpServletRequest request, HttpServletResponse response) {
        String existing = null;
        if (request != null && request.getCookies() != null) {
            for (Cookie c : request.getCookies()) {
                if (SESSION_COOKIE.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                    existing = c.getValue();
                    break;
                }
            }
        }
        String sessionId = (existing != null) ? existing : UUID.randomUUID().toString();
        if (response != null) {
            Duration ttl = platformOpenService.getSessionCookieTtl();
            ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, sessionId)
                    .httpOnly(true)
                    .sameSite("Lax")
                    .path("/")
                    .maxAge(ttl)
                    .build();
            response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        }
        return sessionId;
    }
}
