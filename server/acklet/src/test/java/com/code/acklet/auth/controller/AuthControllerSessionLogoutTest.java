package com.code.acklet.auth.controller;

import com.code.acklet.auth.dto.SessionStatusResponse;
import com.code.acklet.auth.service.AuthService;
import com.code.acklet.shared.dto.ApiResponse;
import com.code.acklet.user.dto.UserProfileResponse;
import com.code.acklet.user.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthControllerSessionLogoutTest {

    @Mock
    private AuthService authService;

    private AuthController controller;

    @BeforeEach
    void setUp() {
        controller = new AuthController(authService);
    }

    @Test
    void sessionEndpointReturnsUnauthenticatedForGuestWithoutThrowing401() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(authService.resolveSessionStatus(eq(null), eq(null), any(), any()))
                .thenReturn(SessionStatusResponse.builder().authenticated(false).build());

        ResponseEntity<ApiResponse<SessionStatusResponse>> res =
                controller.getSessionStatus(null, null, request, response);

        assertEquals(200, res.getStatusCode().value());
        assertNotNull(res.getBody());
        assertTrue(res.getBody().isSuccess());
        assertFalse(res.getBody().getData().isAuthenticated());
        assertNull(res.getBody().getData().getProfile());
    }

    @Test
    void sessionEndpointSetsHttpOnlyCookiesOnSilentRefresh() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        UUID uid = UUID.randomUUID();
        UserProfileResponse profile = UserProfileResponse.builder()
                .id(uid)
                .email("dev@acklet.com")
                .displayName("Dev User")
                .provider("GOOGLE")
                .createdAt(Instant.parse("2026-01-10T00:00:00Z"))
                .build();

        when(authService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(authService.getRefreshTokenExpirationSeconds()).thenReturn(604800L);
        when(authService.resolveSessionStatus(eq(null), eq("refresh-1"), any(), any()))
                .thenReturn(SessionStatusResponse.builder()
                        .authenticated(true)
                        .profile(profile)
                        .rotatedAccessToken("new-access-jwt")
                        .rotatedRefreshToken("new-refresh-tok")
                        .build());

        ResponseEntity<ApiResponse<SessionStatusResponse>> res =
                controller.getSessionStatus(null, "refresh-1", request, response);

        assertEquals(200, res.getStatusCode().value());
        assertTrue(res.getBody().getData().isAuthenticated());
        assertEquals("GOOGLE", res.getBody().getData().getProfile().getProvider());

        List<String> cookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertTrue(cookies.stream().anyMatch(c -> c.contains("acklet_access_token=new-access-jwt") && c.contains("HttpOnly") && c.contains("SameSite=Lax") && c.contains("Max-Age=900")));
        assertTrue(cookies.stream().anyMatch(c -> c.contains("acklet_refresh_token=new-refresh-tok") && c.contains("HttpOnly") && c.contains("SameSite=Lax") && c.contains("Max-Age=604800")));
    }

    @Test
    void logoutRevokesTokensServerSideAndClearsBothCookies() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer active-access-jwt");
        MockHttpServletResponse response = new MockHttpServletResponse();
        User user = User.builder().id(UUID.randomUUID()).email("u@acklet.com").build();

        ResponseEntity<ApiResponse<Void>> res =
                controller.logout(null, "refresh-cookie", null, "cloud-sess", user, request, response);

        assertEquals(200, res.getStatusCode().value());
        verify(authService).logout("refresh-cookie", user.getId(), "cloud-sess", "active-access-jwt");

        List<String> cookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertTrue(cookies.stream().anyMatch(c -> c.contains("acklet_access_token=;") && c.contains("Max-Age=0") && c.contains("HttpOnly")));
        assertTrue(cookies.stream().anyMatch(c -> c.contains("acklet_refresh_token=;") && c.contains("Max-Age=0") && c.contains("HttpOnly")));
    }
}
