package com.code.acklet.converter.platform;

import com.code.acklet.converter.ConverterProperties;
import com.code.acklet.shared.security.CryptoUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Stores per-session OAuth access & refresh tokens encrypted (AES-GCM) with 7-day persistence
 * across requests and server restarts (backed by Redis when available, plus in-memory cache).
 * Never logs token values or secrets. Automatically purges expired entries.
 */
@Slf4j
@Component
public class PlatformTokenStore {

    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_LENGTH = 128;
    private static final String REDIS_TOKEN_PREFIX = "acklet:fc:platform:token:";
    private static final String REDIS_STATE_PREFIX = "acklet:fc:platform:state:";

    private final ConverterProperties properties;
    private final ObjectMapper objectMapper;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired(required = false)
    private CryptoUtils cryptoUtils;

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    private SecretKey fallbackSessionKey;

    private final Map<String, String> encryptedTokens = new ConcurrentHashMap<>();
    private final Map<String, OAuthState> pendingStates = new ConcurrentHashMap<>();

    public PlatformTokenStore(ConverterProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void initFallbackKey() {
        try {
            KeyGenerator keyGen = KeyGenerator.getInstance("AES");
            keyGen.init(256, secureRandom);
            this.fallbackSessionKey = keyGen.generateKey();
        } catch (Exception e) {
            throw new IllegalStateException("Unable to initialize session cipher key", e);
        }
    }

    public record TokenRecord(
            String accessToken,
            Instant expiresAt,
            String refreshToken,
            Instant sessionExpiresAt,
            Instant createdAt
    ) {
        public boolean isSessionValid(Instant now) {
            Instant effectiveSessionEnd = sessionExpiresAt != null ? sessionExpiresAt : expiresAt;
            return effectiveSessionEnd != null && effectiveSessionEnd.isAfter(now);
        }

        public boolean isAccessTokenUsable(Instant now) {
            return accessToken != null && !accessToken.isBlank()
                    && expiresAt != null && expiresAt.isAfter(now.plusSeconds(30));
        }

        public boolean hasRefreshToken() {
            return refreshToken != null && !refreshToken.isBlank();
        }
    }

    public record OAuthState(String sessionId, String platform, Instant createdAt) {}

    public Duration getSessionTtl() {
        int days = properties.getPlatforms() != null ? properties.getPlatforms().getSessionTtlDays() : 7;
        return Duration.ofDays(Math.max(1, days));
    }

    public String createState(String sessionId, String platform) {
        String state = UUID.randomUUID().toString().replace("-", "");
        OAuthState entry = new OAuthState(sessionId, platform.toLowerCase(), Instant.now());
        pendingStates.put(state, entry);
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(
                        REDIS_STATE_PREFIX + state,
                        objectMapper.writeValueAsString(entry),
                        Duration.ofMinutes(10)
                );
            } catch (Exception e) {
                log.debug("Failed to persist OAuth state to Redis: {}", e.getMessage());
            }
        }
        return state;
    }

    public OAuthState consumeState(String state, String platform) {
        if (state == null || state.isBlank()) return null;
        OAuthState entry = pendingStates.remove(state);
        if (entry == null && redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().getAndDelete(REDIS_STATE_PREFIX + state);
                if (raw != null && !raw.isBlank()) {
                    entry = objectMapper.readValue(raw, OAuthState.class);
                }
            } catch (Exception e) {
                log.debug("Failed to read OAuth state from Redis: {}", e.getMessage());
            }
        } else if (redisTemplate != null) {
            try {
                redisTemplate.delete(REDIS_STATE_PREFIX + state);
            } catch (Exception ignored) {}
        }
        if (entry == null) return null;
        if (!entry.platform().equalsIgnoreCase(platform)) return null;
        if (entry.createdAt().plus(Duration.ofMinutes(10)).isBefore(Instant.now())) {
            return null;
        }
        return entry;
    }

    public void storeToken(String sessionId, String platform, String accessToken, long expiresInSeconds) {
        storeToken(sessionId, platform, accessToken, expiresInSeconds, null);
    }

    public void storeToken(String sessionId, String platform, String accessToken, long expiresInSeconds, String refreshToken) {
        if (sessionId == null || sessionId.isBlank() || accessToken == null || accessToken.isBlank()) {
            return;
        }
        Instant now = Instant.now();
        long safeAccessTtl = Math.max(60, Math.min(expiresInSeconds > 0 ? expiresInSeconds : 3600, 86400));
        Duration sessionTtl = getSessionTtl();

        // Preserve existing refresh token and original session expiry during silent refreshes if provider omits refresh_token
        String effectiveRefreshToken = (refreshToken != null && !refreshToken.isBlank()) ? refreshToken : null;
        Instant effectiveSessionExpiry = now.plus(sessionTtl);
        if (effectiveRefreshToken == null) {
            TokenRecord existing = getTokenRecord(sessionId, platform);
            if (existing != null && existing.isSessionValid(now)) {
                if (existing.hasRefreshToken()) {
                    effectiveRefreshToken = existing.refreshToken();
                }
                if (existing.sessionExpiresAt() != null) {
                    effectiveSessionExpiry = existing.sessionExpiresAt();
                }
            }
        }

        TokenRecord record = new TokenRecord(
                accessToken,
                now.plusSeconds(safeAccessTtl),
                effectiveRefreshToken,
                effectiveSessionExpiry,
                now
        );
        persistRecord(sessionId, platform, record, now);
    }

    /**
     * Test hook for simulating an expired short-lived access token while keeping the 7-day refresh session active.
     */
    void expireAccessTokenForTesting(String sessionId, String platform) {
        TokenRecord existing = getTokenRecord(sessionId, platform);
        if (existing == null) return;
        Instant now = Instant.now();
        TokenRecord expiredAccess = new TokenRecord(
                existing.accessToken(),
                now.minusSeconds(60),
                existing.refreshToken(),
                existing.sessionExpiresAt(),
                existing.createdAt()
        );
        persistRecord(sessionId, platform, expiredAccess, now);
    }

    private void persistRecord(String sessionId, String platform, TokenRecord record, Instant now) {
        try {
            String json = objectMapper.writeValueAsString(record);
            String cipherText = encrypt(json);
            String key = tokenKey(sessionId, platform);
            encryptedTokens.put(key, cipherText);
            if (redisTemplate != null && record.sessionExpiresAt() != null) {
                Duration remaining = Duration.between(now, record.sessionExpiresAt());
                if (!remaining.isNegative() && !remaining.isZero()) {
                    try {
                        redisTemplate.opsForValue().set(REDIS_TOKEN_PREFIX + key, cipherText, remaining);
                    } catch (Exception e) {
                        log.debug("Failed to persist encrypted platform token to Redis: {}", e.getMessage());
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Failed to store encrypted platform token for session");
        }
    }

    public String getEncryptedTokenForSession(String sessionId, String platform) {
        if (sessionId == null || sessionId.isBlank()) return null;
        String key = tokenKey(sessionId, platform);
        String cached = encryptedTokens.get(key);
        if (cached != null) return cached;
        if (redisTemplate != null) {
            try {
                String remote = redisTemplate.opsForValue().get(REDIS_TOKEN_PREFIX + key);
                if (remote != null) {
                    encryptedTokens.put(key, remote);
                    return remote;
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    public TokenRecord getTokenRecord(String sessionId, String platform) {
        if (sessionId == null || sessionId.isBlank()) return null;
        String key = tokenKey(sessionId, platform);
        String cipherText = getEncryptedTokenForSession(sessionId, platform);
        if (cipherText == null) return null;
        try {
            String json = decrypt(cipherText);
            TokenRecord record = objectMapper.readValue(json, TokenRecord.class);
            Instant now = Instant.now();
            if (!record.isSessionValid(now)) {
                clearToken(sessionId, platform);
                return null;
            }
            return record;
        } catch (Exception e) {
            clearToken(sessionId, platform);
            return null;
        }
    }

    public String getAccessToken(String sessionId, String platform) {
        TokenRecord record = getTokenRecord(sessionId, platform);
        if (record == null) return null;
        Instant now = Instant.now();
        if (record.expiresAt() == null || record.expiresAt().isBefore(now)) {
            if (!record.hasRefreshToken()) {
                clearToken(sessionId, platform);
            }
            return null;
        }
        return record.accessToken();
    }

    public boolean hasValidToken(String sessionId, String platform) {
        TokenRecord record = getTokenRecord(sessionId, platform);
        if (record == null) return false;
        Instant now = Instant.now();
        return record.isSessionValid(now) && (record.isAccessTokenUsable(now) || record.hasRefreshToken()
                || (record.expiresAt() != null && record.expiresAt().isAfter(now)));
    }

    public void clearToken(String sessionId, String platform) {
        if (sessionId == null || sessionId.isBlank() || platform == null || platform.isBlank()) return;
        String key = tokenKey(sessionId, platform);
        encryptedTokens.remove(key);
        if (redisTemplate != null) {
            try {
                redisTemplate.delete(REDIS_TOKEN_PREFIX + key);
            } catch (Exception ignored) {}
        }
    }

    public void clearSession(String sessionId) {
        if (sessionId == null || sessionId.isBlank()) return;
        clearToken(sessionId, "google");
        clearToken(sessionId, "microsoft");
        String prefix = sessionId + ":";
        encryptedTokens.keySet().removeIf(k -> k.startsWith(prefix));
    }

    @Scheduled(cron = "${app.converter.cleanup-cron:0 */15 * * * *}")
    public void purgeExpired() {
        Instant now = Instant.now();
        Instant stateCutoff = now.minus(Duration.ofMinutes(10));
        pendingStates.entrySet().removeIf(e -> e.getValue().createdAt().isBefore(stateCutoff));

        encryptedTokens.entrySet().removeIf(e -> {
            try {
                String json = decrypt(e.getValue());
                TokenRecord rec = objectMapper.readValue(json, TokenRecord.class);
                if (!rec.isSessionValid(now)) {
                    return true;
                }
                // Evict from memory if neither access token nor refresh token can produce a session anymore
                return (rec.expiresAt() == null || rec.expiresAt().isBefore(now)) && !rec.hasRefreshToken();
            } catch (Exception ex) {
                return true;
            }
        });
    }

    private String tokenKey(String sessionId, String platform) {
        return sessionId + ":" + platform.toLowerCase();
    }

    private String encrypt(String plainText) throws Exception {
        if (cryptoUtils != null) {
            return cryptoUtils.encrypt(plainText);
        }
        if (fallbackSessionKey == null) initFallbackKey();
        byte[] iv = new byte[GCM_IV_LENGTH];
        secureRandom.nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, fallbackSessionKey, new GCMParameterSpec(GCM_TAG_LENGTH, iv));
        byte[] cipherBytes = cipher.doFinal(plainText.getBytes(StandardCharsets.UTF_8));
        byte[] out = ByteBuffer.allocate(iv.length + cipherBytes.length).put(iv).put(cipherBytes).array();
        return Base64.getEncoder().encodeToString(out);
    }

    private String decrypt(String cipherText) throws Exception {
        if (cryptoUtils != null) {
            return cryptoUtils.decrypt(cipherText);
        }
        byte[] decoded = Base64.getDecoder().decode(cipherText);
        ByteBuffer buf = ByteBuffer.wrap(decoded);
        byte[] iv = new byte[GCM_IV_LENGTH];
        buf.get(iv);
        byte[] cipherBytes = new byte[buf.remaining()];
        buf.get(cipherBytes);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, fallbackSessionKey, new GCMParameterSpec(GCM_TAG_LENGTH, iv));
        return new String(cipher.doFinal(cipherBytes), StandardCharsets.UTF_8);
    }
}
