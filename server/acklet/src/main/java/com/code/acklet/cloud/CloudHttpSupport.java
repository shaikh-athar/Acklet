package com.code.acklet.cloud;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Shared HTTP cookie, error mapping, and response helpers for cloud storage controllers.
 */
@Component
@RequiredArgsConstructor
class CloudHttpSupport {

    static final String SESSION_COOKIE = "ACKLET_CLOUD_SESSION";

    private final CloudStorageService cloudService;

    @Value("${app.security.cookie.domain:}")
    private String cookieDomain;

    @Value("${app.security.cookie.secure:false}")
    private boolean cookieSecure;

    String getOrCreateSessionId(HttpServletRequest request, HttpServletResponse response) {
        String existing = extractCookie(request, SESSION_COOKIE);
        String sessionId = (existing != null) ? existing : UUID.randomUUID().toString();
        if (response != null) {
            Duration ttl = cloudService.getSessionCookieTtl();
            ResponseCookie.ResponseCookieBuilder cookieBuilder = ResponseCookie.from(SESSION_COOKIE, sessionId)
                    .httpOnly(true)
                    .secure(cookieSecure)
                    .sameSite("Lax")
                    .path("/")
                    .maxAge(ttl);
            if (cookieDomain != null && !cookieDomain.isBlank()) {
                cookieBuilder.domain(cookieDomain.trim());
            }
            response.addHeader(HttpHeaders.SET_COOKIE, cookieBuilder.build().toString());
        }
        return sessionId;
    }

    static String extractCookie(HttpServletRequest request, String cookieName) {
        if (request == null || request.getCookies() == null) return null;
        for (Cookie c : request.getCookies()) {
            if (cookieName.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                return c.getValue().trim();
            }
        }
        return null;
    }

    ResponseEntity<Map<String, Object>> mapCloudException(DropboxApiClient.CloudApiException e) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", e.getErrorCode());
        body.put("message", e.getMessage());
        if ("SCOPE_MISSING".equals(e.getErrorCode())) {
            body.put("needsReconsent", true);
        }
        HttpHeaders headers = new HttpHeaders();
        if (e.getRetryAfterSeconds() != null && e.getRetryAfterSeconds() > 0) {
            body.put("retryAfterSeconds", e.getRetryAfterSeconds());
            headers.set("Retry-After", String.valueOf(e.getRetryAfterSeconds()));
        }
        return ResponseEntity.status(e.getStatus()).headers(headers).contentType(MediaType.APPLICATION_JSON).body(body);
    }

    ResponseEntity<Map<String, Object>> unauthorizedResponse(
            String provider,
            String sessionId,
            UUID userId,
            String originHint,
            String message
    ) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", "REAUTH_REQUIRED");
        body.put("needsAuth", true);
        body.put("message", (message != null && !message.isBlank()) ? message : "Authentication required.");
        try {
            String authUrl = CloudStorageService.PROVIDER_GOOGLE.equals(provider)
                    ? cloudService.buildGoogleAuthUrl(sessionId, userId, originHint)
                    : cloudService.buildDropboxAuthUrl(sessionId, userId, originHint);
            body.put("authUrl", authUrl);
        } catch (Exception ignored) {}
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).contentType(MediaType.APPLICATION_JSON).body(body);
    }

    Map<String, Object> toUploadPayload(DropboxApiClient.UploadedFile uploaded) {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("ok", true);
        res.put("id", uploaded.id());
        res.put("name", uploaded.name());
        res.put("pathDisplay", uploaded.pathDisplay());
        res.put("size", uploaded.size());
        res.put("webUrl", uploaded.webUrl());
        return res;
    }
}
