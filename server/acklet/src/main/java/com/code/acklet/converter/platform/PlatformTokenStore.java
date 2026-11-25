package com.code.acklet.converter.platform;

import com.code.acklet.converter.ConverterProperties;
import com.code.acklet.shared.security.CryptoUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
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
 * Stores per-session OAuth tokens encrypted in memory (AES-GCM) and short-lived CSRF states.
 * Never logs token values or secrets. Automatically purges expired entries.
 */
@Slf4j
@Component
public class PlatformTokenStore {

    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_LENGTH = 128;

    private final ConverterProperties properties;
    private final ObjectMapper objectMapper;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired(required = false)
    private CryptoUtils cryptoUtils;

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

    public record TokenRecord(String accessToken, Instant expiresAt, Instant createdAt) {}

    public record OAuthState(String sessionId, String platform, Instant createdAt) {}

    public String createState(String sessionId, String platform) {
        String state = UUID.randomUUID().toString().replace("-", "");
        pendingStates.put(state, new OAuthState(sessionId, platform.toLowerCase(), Instant.now()));
        return state;
    }

    public OAuthState consumeState(String state, String platform) {
        if (state == null || state.isBlank()) return null;
        OAuthState entry = pendingStates.remove(state);
        if (entry == null) return null;
        if (!entry.platform().equalsIgnoreCase(platform)) return null;
        if (entry.createdAt().plus(Duration.ofMinutes(10)).isBefore(Instant.now())) {
            return null;
        }
        return entry;
    }

    public void storeToken(String sessionId, String platform, String accessToken, long expiresInSeconds) {
        if (sessionId == null || sessionId.isBlank() || accessToken == null || accessToken.isBlank()) {
            return;
        }
        Instant now = Instant.now();
        long safeTtl = Math.max(60, Math.min(expiresInSeconds, 3600));
        TokenRecord record = new TokenRecord(accessToken, now.plusSeconds(safeTtl), now);
        try {
            String json = objectMapper.writeValueAsString(record);
            String cipherText = encrypt(json);
            encryptedTokens.put(tokenKey(sessionId, platform), cipherText);
        } catch (Exception e) {
            log.warn("Failed to store encrypted platform token for session");
        }
    }

    public String getEncryptedTokenForSession(String sessionId, String platform) {
        if (sessionId == null || sessionId.isBlank()) return null;
        return encryptedTokens.get(tokenKey(sessionId, platform));
    }

    public String getAccessToken(String sessionId, String platform) {
        if (sessionId == null || sessionId.isBlank()) return null;
        String cipherText = encryptedTokens.get(tokenKey(sessionId, platform));
        if (cipherText == null) return null;
        try {
            String json = decrypt(cipherText);
            TokenRecord record = objectMapper.readValue(json, TokenRecord.class);
            if (record.expiresAt() == null || record.expiresAt().isBefore(Instant.now())) {
                encryptedTokens.remove(tokenKey(sessionId, platform));
                return null;
            }
            return record.accessToken();
        } catch (Exception e) {
            encryptedTokens.remove(tokenKey(sessionId, platform));
            return null;
        }
    }

    public boolean hasValidToken(String sessionId, String platform) {
        return getAccessToken(sessionId, platform) != null;
    }

    public void clearSession(String sessionId) {
        if (sessionId == null || sessionId.isBlank()) return;
        String prefix = sessionId + ":";
        encryptedTokens.keySet().removeIf(k -> k.startsWith(prefix));
    }

    @Scheduled(cron = "${app.converter.cleanup-cron:0 */15 * * * *}")
    public void purgeExpired() {
        Instant now = Instant.now();
        Instant stateCutoff = now.minus(Duration.ofMinutes(10));
        pendingStates.entrySet().removeIf(e -> e.getValue().createdAt().isBefore(stateCutoff));

        Instant maxAge = now.minus(Duration.ofMinutes(Math.max(1, properties.getJobTtlMinutes())));
        encryptedTokens.entrySet().removeIf(e -> {
            try {
                String json = decrypt(e.getValue());
                TokenRecord rec = objectMapper.readValue(json, TokenRecord.class);
                return rec.expiresAt().isBefore(now) || rec.createdAt().isBefore(maxAge);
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
