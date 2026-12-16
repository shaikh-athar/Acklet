package com.code.acklet.auth.controller;

import com.code.acklet.auth.dto.*;
import com.code.acklet.auth.service.AuthService;
import com.code.acklet.shared.dto.ApiResponse;
import com.code.acklet.user.entity.User;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
@Tag(name = "Authentication Gateway", description = "Endpoints for Google OAuth logins, token rotation, and sign out")
public class AuthController {

    private final AuthService authService;

    @Value("${app.security.cookie.domain:}")
    private String cookieDomain;

    @Value("${app.security.cookie.secure:false}")
    private boolean cookieSecure;

    @GetMapping("/google/authorize")
    @Operation(summary = "Initiate PKCE Authorization Flow", description = "Generates a PKCE code_verifier, state, and Google OAuth 2.0 authorization URL")
    public ResponseEntity<ApiResponse<OAuthPkceState>> getGoogleAuthUrl(
            @RequestParam(required = false) String redirectUri,
            @RequestParam(required = false) String returnUrl) {
        OAuthPkceState response = authService.generatePkceAuthUrl(redirectUri, returnUrl);
        return ResponseEntity.ok(ApiResponse.success(response, "PKCE Authorization state generated"));
    }

    @GetMapping("/session")
    @Operation(summary = "Silent current session check", description = "Returns current authenticated profile via HttpOnly cookie without triggering 401 on guests")
    public ResponseEntity<ApiResponse<SessionStatusResponse>> getSessionStatus(
            @AuthenticationPrincipal User currentUser,
            @CookieValue(name = "acklet_refresh_token", required = false) String cookieRefreshToken,
            HttpServletRequest servletRequest,
            HttpServletResponse response) {
        String userAgent = servletRequest.getHeader(HttpHeaders.USER_AGENT);
        String ipAddress = servletRequest.getRemoteAddr();
        SessionStatusResponse status = authService.resolveSessionStatus(currentUser, cookieRefreshToken, userAgent, ipAddress);
        if (status.getRotatedRefreshToken() != null) {
            setRefreshTokenCookie(response, status.getRotatedRefreshToken());
        }
        if (status.getRotatedAccessToken() != null) {
            setAccessTokenCookie(response, status.getRotatedAccessToken());
        }
        return ResponseEntity.ok(ApiResponse.success(status, "Session status checked"));
    }

    @PostMapping("/google/code")
    @Operation(summary = "Exchange Google Authorization Code with PKCE", description = "Exchanges authorization code + code_verifier for ID token and issues application JWT session")
    public ResponseEntity<ApiResponse<LoginResponse>> exchangeGoogleCode(
            @Valid @RequestBody GoogleCodeExchangeRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse response) {
        LoginResponse loginResp = authService.exchangeGoogleCode(request);
        setAccessTokenCookie(response, loginResp.getAccessToken());
        setRefreshTokenCookie(response, loginResp.getRefreshToken());
        return ResponseEntity.ok(ApiResponse.success(loginResp, "Code exchange successful"));
    }

    @PostMapping("/google")
    @Operation(summary = "Authenticate via Google ID Token", description = "Verifies the Google ID token and issues local JWT access and refresh tokens")
    public ResponseEntity<ApiResponse<LoginResponse>> loginWithGoogle(
            @Valid @RequestBody GoogleLoginRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse response) {
        String userAgent = servletRequest.getHeader(HttpHeaders.USER_AGENT);
        String ipAddress = servletRequest.getRemoteAddr();
        LoginResponse loginResp = authService.authenticateWithDevice(request, userAgent, ipAddress);
        setAccessTokenCookie(response, loginResp.getAccessToken());
        setRefreshTokenCookie(response, loginResp.getRefreshToken());
        return ResponseEntity.ok(ApiResponse.success(loginResp, "Login successful"));
    }

    @PostMapping("/refresh")
    @Operation(summary = "Rotate authentication tokens", description = "Rotates an active, unrevoked refresh token to issue a new JWT access/refresh pair")
    public ResponseEntity<ApiResponse<TokenRefreshResponse>> refresh(
            @RequestBody(required = false) TokenRefreshRequest request,
            @CookieValue(name = "acklet_refresh_token", required = false) String cookieRefreshToken,
            HttpServletRequest servletRequest,
            HttpServletResponse response) {
        String refreshTokenToUse = (request != null && request.getRefreshToken() != null && !request.getRefreshToken().isBlank())
                ? request.getRefreshToken()
                : cookieRefreshToken;

        if (refreshTokenToUse == null || refreshTokenToUse.isBlank()) {
            return ResponseEntity.status(401).body(ApiResponse.error("UNAUTHORIZED", "Missing refresh token"));
        }

        String userAgent = servletRequest.getHeader(HttpHeaders.USER_AGENT);
        String ipAddress = servletRequest.getRemoteAddr();
        TokenRefreshResponse refreshResp = authService.refreshToken(new TokenRefreshRequest(refreshTokenToUse), userAgent, ipAddress);
        setAccessTokenCookie(response, refreshResp.getAccessToken());
        setRefreshTokenCookie(response, refreshResp.getRefreshToken());
        return ResponseEntity.ok(ApiResponse.success(refreshResp, "Tokens rotated successfully"));
    }

    @PostMapping("/logout")
    @Operation(summary = "Invalidate user session", description = "Revokes the active refresh token, blacklists active access token, and clears session cookies")
    public ResponseEntity<ApiResponse<Void>> logout(
            @RequestBody(required = false) TokenRefreshRequest request,
            @CookieValue(name = "acklet_refresh_token", required = false) String cookieRefreshToken,
            @CookieValue(name = "acklet_access_token", required = false) String cookieAccessToken,
            @CookieValue(name = "ACKLET_CLOUD_SESSION", required = false) String cloudSessionId,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest servletRequest,
            HttpServletResponse response) {
        String tokenToRevoke = (request != null && request.getRefreshToken() != null && !request.getRefreshToken().isBlank())
                ? request.getRefreshToken()
                : cookieRefreshToken;

        String authHeader = servletRequest.getHeader(HttpHeaders.AUTHORIZATION);
        String activeAccessToken = (authHeader != null && authHeader.startsWith("Bearer "))
                ? authHeader.substring(7)
                : cookieAccessToken;

        authService.logout(tokenToRevoke, currentUser != null ? currentUser.getId() : null, cloudSessionId, activeAccessToken);
        clearAccessTokenCookie(response);
        clearRefreshTokenCookie(response);
        return ResponseEntity.ok(ApiResponse.success(null, "Logged out successfully"));
    }

    @GetMapping("/sessions")
    @Operation(summary = "List active user sessions", description = "Returns active device sessions for current authenticated user")
    public ResponseEntity<ApiResponse<List<SessionInfoResponse>>> getSessions(
            @AuthenticationPrincipal User currentUser,
            @CookieValue(name = "acklet_refresh_token", required = false) String cookieToken) {
        if (currentUser == null) {
            return ResponseEntity.status(401).body(ApiResponse.error("UNAUTHORIZED", "Unauthorized access"));
        }
        List<SessionInfoResponse> sessions = authService.getUserSessions(currentUser, cookieToken);
        return ResponseEntity.ok(ApiResponse.success(sessions, "Active sessions retrieved"));
    }

    @DeleteMapping("/sessions/{sessionId}")
    @Operation(summary = "Revoke single session", description = "Invalidates a specific device session by ID")
    public ResponseEntity<ApiResponse<Void>> revokeSession(
            @PathVariable UUID sessionId,
            @AuthenticationPrincipal User currentUser) {
        if (currentUser == null) {
            return ResponseEntity.status(401).body(ApiResponse.error("UNAUTHORIZED", "Unauthorized access"));
        }
        authService.revokeSession(sessionId, currentUser);
        return ResponseEntity.ok(ApiResponse.success(null, "Session revoked"));
    }

    @PostMapping("/sessions/revoke-all")
    @Operation(summary = "Sign out all devices", description = "Revokes all active sessions for current user except current device")
    public ResponseEntity<ApiResponse<Void>> revokeAllSessions(
            @AuthenticationPrincipal User currentUser,
            @CookieValue(name = "acklet_refresh_token", required = false) String cookieToken) {
        if (currentUser == null) {
            return ResponseEntity.status(401).body(ApiResponse.error("UNAUTHORIZED", "Unauthorized access"));
        }
        authService.revokeAllSessions(currentUser, cookieToken);
        return ResponseEntity.ok(ApiResponse.success(null, "All other sessions revoked"));
    }

    private void setAccessTokenCookie(HttpServletResponse response, String accessToken) {
        if (accessToken == null || accessToken.isBlank()) return;
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from("acklet_access_token", accessToken)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/api/v1")
                .maxAge(authService.getAccessTokenExpirationSeconds())
                .sameSite("Lax");
        if (cookieDomain != null && !cookieDomain.isBlank()) {
            builder.domain(cookieDomain.trim());
        }
        response.addHeader(HttpHeaders.SET_COOKIE, builder.build().toString());
    }

    private void clearAccessTokenCookie(HttpServletResponse response) {
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from("acklet_access_token", "")
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/api/v1")
                .maxAge(0)
                .sameSite("Lax");
        if (cookieDomain != null && !cookieDomain.isBlank()) {
            builder.domain(cookieDomain.trim());
        }
        response.addHeader(HttpHeaders.SET_COOKIE, builder.build().toString());
    }

    private void setRefreshTokenCookie(HttpServletResponse response, String refreshToken) {
        if (refreshToken == null) return;
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from("acklet_refresh_token", refreshToken)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/api/v1/auth")
                .maxAge(authService.getRefreshTokenExpirationSeconds())
                .sameSite("Lax");
        if (cookieDomain != null && !cookieDomain.isBlank()) {
            builder.domain(cookieDomain.trim());
        }
        response.addHeader(HttpHeaders.SET_COOKIE, builder.build().toString());
    }

    private void clearRefreshTokenCookie(HttpServletResponse response) {
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from("acklet_refresh_token", "")
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/api/v1/auth")
                .maxAge(0)
                .sameSite("Lax");
        if (cookieDomain != null && !cookieDomain.isBlank()) {
            builder.domain(cookieDomain.trim());
        }
        response.addHeader(HttpHeaders.SET_COOKIE, builder.build().toString());
    }
}
