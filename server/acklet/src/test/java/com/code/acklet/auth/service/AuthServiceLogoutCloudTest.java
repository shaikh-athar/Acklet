package com.code.acklet.auth.service;

import com.code.acklet.auth.entity.RefreshToken;
import com.code.acklet.auth.repository.RefreshTokenRepository;
import com.code.acklet.cloud.CloudStorageProperties;
import com.code.acklet.cloud.CloudTokenStore;
import com.code.acklet.config.properties.AppProperties;
import com.code.acklet.shared.security.CryptoUtils;
import com.code.acklet.shared.security.JwtTokenProvider;
import com.code.acklet.shared.security.TokenBlacklistService;
import com.code.acklet.user.entity.User;
import com.code.acklet.user.mapper.UserMapper;
import com.code.acklet.user.repository.UserProfileRepository;
import com.code.acklet.user.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.lang.reflect.Field;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceLogoutCloudTest {

    @Mock private UserRepository userRepository;
    @Mock private UserProfileRepository userProfileRepository;
    @Mock private RefreshTokenRepository refreshTokenRepository;
    @Mock private JwtTokenProvider jwtTokenProvider;
    @Mock private UserMapper userMapper;
    @Mock private AppProperties appProperties;
    @Mock private AuditLogService auditLogService;
    @Mock private TokenBlacklistService tokenBlacklistService;

    @Test
    void logoutRevokesRefreshTokenAndClearsTemporaryGoogleAccountKeepingPrimary() throws Exception {
        CloudStorageProperties props = new CloudStorageProperties();
        props.setEncryptionKey("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=");
        CloudTokenStore cloudTokenStore = new CloudTokenStore(props, new ObjectMapper());
        cloudTokenStore.initEncryptionKey();

        AuthService authService = new AuthService(
                userRepository, userProfileRepository, refreshTokenRepository,
                jwtTokenProvider, userMapper, appProperties, auditLogService, tokenBlacklistService
        );
        Field f = AuthService.class.getDeclaredField("cloudTokenStore");
        f.setAccessible(true);
        f.set(authService, cloudTokenStore);

        UUID userId = UUID.randomUUID();
        User user = User.builder().id(userId).email("owner@gmail.com").provider("GOOGLE").build();

        cloudTokenStore.storeAccountToken("sess-logout", userId, "google", "p-acc", 3600, "p-ref",
                "sub-p", "Primary", "owner@gmail.com", null, false, Duration.ofDays(30));
        cloudTokenStore.storeAccountToken("sess-logout", userId, "google", "t-acc", 3600, "t-ref",
                "sub-t", "Temp", "temp@gmail.com", null, true, Duration.ofHours(1));

        String rawRefresh = "raw-refresh-token";
        RefreshToken rt = RefreshToken.builder()
                .user(user)
                .tokenHash(CryptoUtils.hashSha256(rawRefresh))
                .familyId(UUID.randomUUID())
                .isRevoked(false)
                .expiresAt(Instant.now().plus(Duration.ofDays(7)))
                .build();
        when(refreshTokenRepository.findByTokenHash(rt.getTokenHash())).thenReturn(Optional.of(rt));

        authService.logout(rawRefresh, userId, "sess-logout");

        assertTrue(rt.isRevoked());
        assertNull(cloudTokenStore.getTemporaryTokenRecord("sess-logout", userId, "google"));
        assertNotNull(cloudTokenStore.getPrimaryTokenRecord("sess-logout", userId, "google"));
    }

    @Test
    void sanitizeReturnUrlRejectsExternalOrMalformedUrlsAndAcceptsRelativePaths() {
        AuthService authService = new AuthService(
                userRepository, userProfileRepository, refreshTokenRepository,
                jwtTokenProvider, userMapper, appProperties, auditLogService, tokenBlacklistService
        );

        assertEquals("/qr-generator?mode=url#preview", authService.sanitizeReturnUrl("/qr-generator?mode=url#preview"));
        assertEquals("/", authService.sanitizeReturnUrl(null));
        assertEquals("/", authService.sanitizeReturnUrl(""));
        assertEquals("/", authService.sanitizeReturnUrl("https://evil.com/phish"));
        assertEquals("/", authService.sanitizeReturnUrl("//evil.com/phish"));
        assertEquals("/", authService.sanitizeReturnUrl("/\\evil.com"));
        assertEquals("/", authService.sanitizeReturnUrl("qr-generator"));
    }
}
