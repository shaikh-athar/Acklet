package com.code.acklet.cloud;

import com.code.acklet.shared.security.CryptoUtils;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Multi-account encrypted OAuth token and PKCE state store for anonymous sessions and signed-in users.
 * Persists encrypted payloads in Redis, PostgreSQL (cloud_oauth_* tables via V60-V62), and in-memory fallback.
 */
@Slf4j
@Component
public class CloudTokenStore {

    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_LENGTH = 128;
    private static final Duration STATE_TTL = Duration.ofMinutes(10);
    public static final Duration TEMPORARY_SESSION_TTL = Duration.ofHours(1);
    private static final String REDIS_TOKEN_PREFIX = "acklet:cloud:accounts:";
    private static final String REDIS_STATE_PREFIX = "acklet:cloud:state:";
    private static final List<String> ALL_PROVIDERS = List.of("GOOGLE", "DROPBOX", "ONEDRIVE");

    private final CloudStorageProperties properties;
    private final ObjectMapper objectMapper;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired(required = false)
    private CryptoUtils cryptoUtils;

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    @Autowired(required = false)
    private JdbcTemplate jdbcTemplate;

    private SecretKey masterOrFallbackKey;
    private final Map<String, String> memoryAccounts = new ConcurrentHashMap<>();
    private final Map<String, OAuthState> memoryStates = new ConcurrentHashMap<>();

    public CloudTokenStore(CloudStorageProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper.copy().findAndRegisterModules();
    }

    @PostConstruct
    public void initEncryptionKey() {
        String configured = properties.getEncryptionKey();
        if (configured != null && !configured.isBlank()) {
            this.masterOrFallbackKey = deriveAes256Key(configured.trim());
            return;
        }
        if (cryptoUtils != null) {
            return;
        }
        try {
            KeyGenerator keyGen = KeyGenerator.getInstance("AES");
            keyGen.init(256, secureRandom);
            this.masterOrFallbackKey = keyGen.generateKey();
        } catch (Exception e) {
            throw new IllegalStateException("Unable to initialize cloud token encryption key", e);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TokenRecord(
            String id,
            String provider,
            String providerAccountId,
            String accessToken,
            Instant expiresAt,
            String refreshToken,
            Instant sessionExpiresAt,
            String accountName,
            String accountEmail,
            String accountSub,
            String avatarUrl,
            boolean temporary,
            boolean active,
            CloudConnectionStatus status,
            String scopes,
            Instant updatedAt
    ) {
        public TokenRecord(
                String accessToken,
                Instant expiresAt,
                String refreshToken,
                Instant sessionExpiresAt,
                String accountName,
                String accountEmail,
                Instant updatedAt
        ) {
            this(
                    UUID.randomUUID().toString(),
                    "DROPBOX",
                    deriveFallbackProviderAccountId(null, accountEmail, false),
                    accessToken,
                    expiresAt,
                    refreshToken,
                    sessionExpiresAt,
                    accountName,
                    accountEmail,
                    null,
                    null,
                    false,
                    true,
                    CloudConnectionStatus.CONNECTED,
                    null,
                    updatedAt
            );
        }

        public TokenRecord(
                String accessToken,
                Instant expiresAt,
                String refreshToken,
                Instant sessionExpiresAt,
                String accountName,
                String accountEmail,
                String accountSub,
                String avatarUrl,
                boolean temporary,
                Instant updatedAt
        ) {
            this(
                    UUID.randomUUID().toString(),
                    "GOOGLE",
                    deriveFallbackProviderAccountId(accountSub, accountEmail, temporary),
                    accessToken,
                    expiresAt,
                    refreshToken,
                    sessionExpiresAt,
                    accountName,
                    accountEmail,
                    accountSub,
                    avatarUrl,
                    temporary,
                    true,
                    CloudConnectionStatus.CONNECTED,
                    null,
                    updatedAt
            );
        }

        public boolean isSessionValid(Instant now) {
            if (!temporary) {
                return sessionExpiresAt == null || sessionExpiresAt.isAfter(now)
                        || status == CloudConnectionStatus.EXPIRED
                        || status == CloudConnectionStatus.RECONNECT_REQUIRED;
            }
            Instant effectiveEnd = sessionExpiresAt != null ? sessionExpiresAt : expiresAt;
            return effectiveEnd != null && effectiveEnd.isAfter(now);
        }

        public boolean isAccessTokenUsable(Instant now) {
            return accessToken != null && !accessToken.isBlank()
                    && expiresAt != null && expiresAt.isAfter(now.plusSeconds(45))
                    && effectiveStatus(now) == CloudConnectionStatus.CONNECTED;
        }

        public boolean hasRefreshToken() {
            return refreshToken != null && !refreshToken.isBlank();
        }

        public CloudConnectionStatus effectiveStatus(Instant now) {
            if (status == CloudConnectionStatus.DISCONNECTED) {
                return CloudConnectionStatus.DISCONNECTED;
            }
            if (status == CloudConnectionStatus.RECONNECT_REQUIRED) {
                return CloudConnectionStatus.RECONNECT_REQUIRED;
            }
            boolean hasUsableAccess = accessToken != null && !accessToken.isBlank()
                    && expiresAt != null && expiresAt.isAfter(now);
            if (hasRefreshToken() || hasUsableAccess) {
                return CloudConnectionStatus.CONNECTED;
            }
            return CloudConnectionStatus.EXPIRED;
        }

        public boolean isUsable(Instant now) {
            return effectiveStatus(now) == CloudConnectionStatus.CONNECTED;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record OAuthState(
            String sessionId,
            UUID userId,
            String provider,
            String codeVerifier,
            String originHint,
            boolean temporary,
            String targetAccountId,
            Instant createdAt
    ) {
        public OAuthState(
                String sessionId,
                UUID userId,
                String provider,
                String codeVerifier,
                String originHint,
                boolean temporary,
                Instant createdAt
        ) {
            this(sessionId, userId, provider, codeVerifier, originHint, temporary, null, createdAt);
        }
    }

    public Duration getSessionTtl() {
        return Duration.ofDays(Math.max(1, properties.getSessionTtlDays()));
    }

    public String createState(String sessionId, UUID userId, String provider, String codeVerifier, String originHint) {
        return createState(sessionId, userId, provider, codeVerifier, originHint, false, null);
    }

    public String createState(
            String sessionId,
            UUID userId,
            String provider,
            String codeVerifier,
            String originHint,
            boolean temporary
    ) {
        return createState(sessionId, userId, provider, codeVerifier, originHint, temporary, null);
    }

    public String createState(
            String sessionId,
            UUID userId,
            String provider,
            String codeVerifier,
            String originHint,
            boolean temporary,
            String targetAccountId
    ) {
        String state = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "");
        Instant now = Instant.now();
        String normProvider = normalizeProvider(provider);
        OAuthState entry = new OAuthState(sessionId, userId, normProvider, codeVerifier, originHint, temporary, targetAccountId, now);
        memoryStates.put(state, entry);

        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(
                        REDIS_STATE_PREFIX + state,
                        objectMapper.writeValueAsString(entry),
                        STATE_TTL
                );
            } catch (Exception e) {
                log.debug("Cloud state Redis write skipped: {}", e.getMessage());
            }
        }

        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                        "INSERT INTO cloud_oauth_states (state_token, session_id, user_id, provider, code_verifier, origin_hint, is_temporary, target_account_id, created_at, expires_at) " +
                                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (state_token) DO NOTHING",
                        state,
                        sessionId,
                        userId,
                        normProvider,
                        codeVerifier,
                        originHint,
                        temporary,
                        targetAccountId,
                        Timestamp.from(now),
                        Timestamp.from(now.plus(STATE_TTL))
                );
            } catch (Exception e) {
                log.debug("Cloud state JDBC write skipped: {}", e.getMessage());
            }
        }

        return state;
    }

    public OAuthState consumeState(String state, String provider) {
        if (state == null || state.isBlank()) return null;
        OAuthState entry = memoryStates.remove(state);

        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().getAndDelete(REDIS_STATE_PREFIX + state);
                if (entry == null && raw != null && !raw.isBlank()) {
                    entry = objectMapper.readValue(raw, OAuthState.class);
                }
            } catch (Exception e) {
                log.debug("Cloud state Redis consume skipped: {}", e.getMessage());
            }
        }

        if (jdbcTemplate != null) {
            try {
                if (entry == null) {
                    var rows = jdbcTemplate.queryForList(
                            "SELECT session_id, user_id, provider, code_verifier, origin_hint, is_temporary, target_account_id, created_at FROM cloud_oauth_states WHERE state_token = ?",
                            state
                    );
                    if (!rows.isEmpty()) {
                        var row = rows.get(0);
                        Object rawUserId = row.get("user_id");
                        UUID uid = rawUserId instanceof UUID u ? u : (rawUserId != null ? UUID.fromString(rawUserId.toString()) : null);
                        Timestamp ts = (Timestamp) row.get("created_at");
                        boolean temp = Boolean.TRUE.equals(row.get("is_temporary"));
                        entry = new OAuthState(
                                String.valueOf(row.get("session_id")),
                                uid,
                                normalizeProvider(String.valueOf(row.get("provider"))),
                                String.valueOf(row.get("code_verifier")),
                                row.get("origin_hint") != null ? String.valueOf(row.get("origin_hint")) : null,
                                temp,
                                row.get("target_account_id") != null ? String.valueOf(row.get("target_account_id")) : null,
                                ts != null ? ts.toInstant() : Instant.now()
                        );
                    }
                }
                jdbcTemplate.update("DELETE FROM cloud_oauth_states WHERE state_token = ?", state);
            } catch (Exception e) {
                log.debug("Cloud state JDBC consume skipped: {}", e.getMessage());
            }
        }

        if (entry == null) return null;
        if (!entry.provider().equalsIgnoreCase(normalizeProvider(provider))) return null;
        if (entry.createdAt().plus(STATE_TTL).isBefore(Instant.now())) return null;
        return entry;
    }

    public void storeToken(
            String sessionId,
            UUID userId,
            String provider,
            String accessToken,
            long expiresInSeconds,
            String refreshToken,
            String accountName,
            String accountEmail
    ) {
        storeAccountToken(
                sessionId,
                userId,
                provider,
                accessToken,
                expiresInSeconds,
                refreshToken,
                null,
                accountName,
                accountEmail,
                null,
                false,
                getSessionTtl()
        );
    }

    public TokenRecord storeAccountToken(
            String sessionId,
            UUID userId,
            String provider,
            String accessToken,
            long expiresInSeconds,
            String refreshToken,
            String accountSub,
            String accountName,
            String accountEmail,
            String avatarUrl,
            boolean temporary,
            Duration sessionTtl
    ) {
        return storeUnifiedAccountToken(
                sessionId, userId, provider, accountSub, accessToken, expiresInSeconds, refreshToken,
                accountName, accountEmail, avatarUrl, temporary, true, null, sessionTtl
        );
    }

    public TokenRecord storeUnifiedAccountToken(
            String sessionId,
            UUID userId,
            String provider,
            String providerAccountId,
            String accessToken,
            long expiresInSeconds,
            String refreshToken,
            String accountName,
            String accountEmail,
            String avatarUrl,
            boolean temporary,
            boolean activate,
            String scopes,
            Duration sessionTtl
    ) {
        if ((sessionId == null || sessionId.isBlank()) && userId == null) return null;
        if (accessToken == null || accessToken.isBlank()) return null;

        Instant now = Instant.now();
        String normProvider = normalizeProvider(provider);
        long safeTtl = Math.max(60, Math.min(expiresInSeconds > 0 ? expiresInSeconds : 14400, 86400));
        Duration effectiveTtl = sessionTtl != null ? sessionTtl : (temporary ? TEMPORARY_SESSION_TTL : getSessionTtl());
        Instant sessionExpiry = now.plus(effectiveTtl);

        String stableAccountId = (providerAccountId != null && !providerAccountId.isBlank())
                ? providerAccountId.trim()
                : deriveFallbackProviderAccountId(null, accountEmail, temporary);

        List<TokenRecord> current = new ArrayList<>(loadAllRecords(sessionId, userId, normProvider));
        TokenRecord existing = current.stream()
                .filter(r -> stableAccountId.equals(r.providerAccountId()))
                .findFirst()
                .orElse(null);

        String effectiveId = existing != null && existing.id() != null ? existing.id() : UUID.randomUUID().toString();
        String effectiveRefresh = (refreshToken != null && !refreshToken.isBlank())
                ? refreshToken
                : (existing != null ? existing.refreshToken() : null);
        String effectiveName = firstNonBlank(accountName, existing != null ? existing.accountName() : null);
        String effectiveEmail = firstNonBlank(accountEmail, existing != null ? existing.accountEmail() : null);
        String effectiveAvatar = firstNonBlank(avatarUrl, existing != null ? existing.avatarUrl() : null);
        String effectiveScopes = firstNonBlank(scopes, existing != null ? existing.scopes() : null);
        if (existing != null && existing.sessionExpiresAt() != null && existing.sessionExpiresAt().isAfter(now)
                && (refreshToken == null || refreshToken.isBlank()) && !temporary) {
            sessionExpiry = existing.sessionExpiresAt();
        }

        boolean shouldBeActive = activate || (existing != null && existing.active());
        List<TokenRecord> updatedList = new ArrayList<>();
        for (TokenRecord item : current) {
            if (stableAccountId.equals(item.providerAccountId())) {
                continue;
            }
            // Connecting a new account activates it cleanly while keeping sibling accounts intact.
            updatedList.add(new TokenRecord(
                    item.id(),
                    item.provider(),
                    item.providerAccountId(),
                    item.accessToken(),
                    item.expiresAt(),
                    item.refreshToken(),
                    item.sessionExpiresAt(),
                    item.accountName(),
                    item.accountEmail(),
                    item.accountSub(),
                    item.avatarUrl(),
                    item.temporary(),
                    shouldBeActive ? false : item.active(),
                    item.status(),
                    item.scopes(),
                    item.updatedAt()
            ));
        }

        TokenRecord saved = new TokenRecord(
                effectiveId,
                normProvider,
                stableAccountId,
                accessToken,
                now.plusSeconds(safeTtl),
                effectiveRefresh,
                sessionExpiry,
                effectiveName,
                effectiveEmail,
                (accountSubOrNull(providerAccountId, existing)),
                effectiveAvatar,
                temporary,
                shouldBeActive,
                CloudConnectionStatus.CONNECTED,
                effectiveScopes,
                now
        );
        updatedList.add(saved);

        saveAllRecords(sessionId, userId, normProvider, updatedList);
        return saved;
    }

    public List<TokenRecord> listAccounts(String sessionId, UUID userId, String provider) {
        Instant now = Instant.now();
        String normProvider = normalizeProvider(provider);
        List<TokenRecord> loaded = loadAllRecords(sessionId, userId, normProvider);
        boolean modified = false;
        List<TokenRecord> visible = new ArrayList<>();

        for (TokenRecord item : loaded) {
            if (item.temporary() && !item.isSessionValid(now)) {
                modified = true;
                continue;
            }
            if (item.effectiveStatus(now) == CloudConnectionStatus.DISCONNECTED) {
                continue;
            }
            visible.add(item);
        }
        if (modified) {
            saveAllRecords(sessionId, userId, normProvider, visible);
        }

        visible.sort(Comparator
                .comparing((TokenRecord r) -> r.active() && r.isUsable(now)).reversed()
                .thenComparing(TokenRecord::temporary).reversed()
                .thenComparing((TokenRecord r) -> r.isUsable(now)).reversed()
                .thenComparing(TokenRecord::updatedAt, Comparator.nullsLast(Comparator.reverseOrder())));
        return visible;
    }

    public Optional<TokenRecord> findAccountById(String sessionId, UUID userId, String accountId) {
        if (accountId == null || accountId.isBlank()) return Optional.empty();
        String target = accountId.trim();
        for (String provider : ALL_PROVIDERS) {
            for (TokenRecord rec : listAccounts(sessionId, userId, provider)) {
                if (target.equals(rec.id()) || target.equals(rec.providerAccountId())) {
                    return Optional.of(rec);
                }
            }
        }
        return Optional.empty();
    }

    public TokenRecord activateAccount(String sessionId, UUID userId, String accountId) {
        TokenRecord target = findAccountById(sessionId, userId, accountId)
                .orElseThrow(() -> new DropboxApiClient.CloudApiException(404, "ACCOUNT_NOT_FOUND", "Connected cloud account not found.", null));

        Instant now = Instant.now();
        CloudConnectionStatus st = target.effectiveStatus(now);
        if (st == CloudConnectionStatus.DISCONNECTED) {
            throw new DropboxApiClient.CloudApiException(400, "ACCOUNT_DISCONNECTED", "Disconnected account cannot be set active.", null);
        }
        if (st != CloudConnectionStatus.CONNECTED) {
            throw new DropboxApiClient.UnauthorizedTokenException("Account session has expired. Please reconnect.");
        }

        String normProvider = target.provider();
        List<TokenRecord> updated = new ArrayList<>();
        TokenRecord activated = null;
        for (TokenRecord item : loadAllRecords(sessionId, userId, normProvider)) {
            boolean isTarget = target.id().equals(item.id()) || target.providerAccountId().equals(item.providerAccountId());
            TokenRecord next = new TokenRecord(
                    item.id(),
                    item.provider(),
                    item.providerAccountId(),
                    item.accessToken(),
                    item.expiresAt(),
                    item.refreshToken(),
                    item.sessionExpiresAt(),
                    item.accountName(),
                    item.accountEmail(),
                    item.accountSub(),
                    item.avatarUrl(),
                    item.temporary(),
                    isTarget,
                    item.status(),
                    item.scopes(),
                    isTarget ? now : item.updatedAt()
            );
            if (isTarget) activated = next;
            updated.add(next);
        }
        saveAllRecords(sessionId, userId, normProvider, updated);
        return activated;
    }

    public Optional<TokenRecord> disconnectAccount(String sessionId, UUID userId, String accountId) {
        Optional<TokenRecord> found = findAccountById(sessionId, userId, accountId);
        if (found.isEmpty()) return Optional.empty();
        TokenRecord target = found.get();
        String normProvider = target.provider();
        List<TokenRecord> remaining = new ArrayList<>();
        for (TokenRecord item : loadAllRecords(sessionId, userId, normProvider)) {
            if (target.id().equals(item.id()) || target.providerAccountId().equals(item.providerAccountId())) {
                continue;
            }
            remaining.add(item);
        }
        deleteSingleFromDatabase(sessionId, userId, normProvider, target.providerAccountId());
        saveAllRecords(sessionId, userId, normProvider, remaining);
        return Optional.of(target);
    }

    public void markAccountNeedsReconnect(
            String sessionId,
            UUID userId,
            String provider,
            String providerAccountId,
            CloudConnectionStatus status
    ) {
        if (providerAccountId == null || providerAccountId.isBlank()) return;
        String normProvider = normalizeProvider(provider);
        List<TokenRecord> current = loadAllRecords(sessionId, userId, normProvider);
        List<TokenRecord> nextList = new ArrayList<>();
        Instant now = Instant.now();

        for (TokenRecord item : current) {
            if (!providerAccountId.equals(item.providerAccountId())) {
                nextList.add(item);
                continue;
            }
            if (item.temporary()) {
                // Temporary accounts drop cleanly when expired/revoked so primary remains active
                deleteSingleFromDatabase(sessionId, userId, normProvider, item.providerAccountId());
                continue;
            }
            nextList.add(new TokenRecord(
                    item.id(),
                    item.provider(),
                    item.providerAccountId(),
                    "",
                    now.minusSeconds(1),
                    null,
                    item.sessionExpiresAt(),
                    item.accountName(),
                    item.accountEmail(),
                    item.accountSub(),
                    item.avatarUrl(),
                    false,
                    false,
                    status != null ? status : CloudConnectionStatus.RECONNECT_REQUIRED,
                    item.scopes(),
                    now
            ));
        }
        saveAllRecords(sessionId, userId, normProvider, nextList);
    }

    public TokenRecord getTokenRecord(String sessionId, UUID userId, String provider) {
        return getActiveTokenRecord(sessionId, userId, provider);
    }

    public TokenRecord getActiveTokenRecord(String sessionId, UUID userId, String provider) {
        Instant now = Instant.now();
        List<TokenRecord> accounts = listAccounts(sessionId, userId, provider);
        for (TokenRecord rec : accounts) {
            if (rec.temporary() && rec.isUsable(now)) {
                return rec;
            }
        }
        for (TokenRecord rec : accounts) {
            if (rec.active() && rec.isUsable(now)) {
                return rec;
            }
        }
        for (TokenRecord rec : accounts) {
            if (rec.isUsable(now)) {
                return rec;
            }
        }
        return null;
    }

    public TokenRecord getPrimaryTokenRecord(String sessionId, UUID userId, String provider) {
        Instant now = Instant.now();
        List<TokenRecord> accounts = listAccounts(sessionId, userId, provider);
        for (TokenRecord rec : accounts) {
            if (!rec.temporary() && rec.active() && rec.isUsable(now)) {
                return rec;
            }
        }
        for (TokenRecord rec : accounts) {
            if (!rec.temporary() && rec.isUsable(now)) {
                return rec;
            }
        }
        return null;
    }

    public TokenRecord getTemporaryTokenRecord(String sessionId, UUID userId, String provider) {
        Instant now = Instant.now();
        for (TokenRecord rec : listAccounts(sessionId, userId, provider)) {
            if (rec.temporary() && rec.isUsable(now)) {
                return rec;
            }
        }
        return null;
    }

    public boolean hasUsableOrRefreshableSession(String sessionId, UUID userId, String provider) {
        return getActiveTokenRecord(sessionId, userId, provider) != null;
    }

    public void clearTemporaryToken(String sessionId, UUID userId, String provider) {
        clearScopedToken(sessionId, userId, provider, true);
    }

    public void clearTemporaryTokensForUser(UUID userId) {
        clearTemporaryTokens(userId, null);
    }

    public void clearTemporaryTokens(UUID userId, String sessionId) {
        for (String provider : ALL_PROVIDERS) {
            if (userId != null) {
                clearScopedToken(null, userId, provider, true);
            }
            if (sessionId != null && !sessionId.isBlank()) {
                clearScopedToken(sessionId, null, provider, true);
            }
        }
    }

    public void clearToken(String sessionId, UUID userId, String provider) {
        String normProvider = normalizeProvider(provider);
        String key = scopeKey(sessionId, userId, normProvider);
        if (key != null) {
            memoryAccounts.remove(key);
            if (redisTemplate != null) {
                try { redisTemplate.delete(REDIS_TOKEN_PREFIX + key); } catch (Exception ignored) {}
            }
        }
        if (jdbcTemplate != null) {
            try {
                if (userId != null) {
                    jdbcTemplate.update(
                            "DELETE FROM cloud_oauth_connections WHERE provider = ? AND user_id = ?",
                            normProvider, userId
                    );
                } else if (sessionId != null && !sessionId.isBlank()) {
                    jdbcTemplate.update(
                            "DELETE FROM cloud_oauth_connections WHERE provider = ? AND user_id IS NULL AND session_id = ?",
                            normProvider, sessionId
                    );
                }
            } catch (Exception e) {
                log.debug("Cloud token JDBC clear skipped: {}", e.getMessage());
            }
        }
    }

    public void clearScopedToken(String sessionId, UUID userId, String provider, boolean temporary) {
        String normProvider = normalizeProvider(provider);
        List<TokenRecord> remaining = new ArrayList<>();
        for (TokenRecord rec : loadAllRecords(sessionId, userId, normProvider)) {
            if (rec.temporary() == temporary) {
                deleteSingleFromDatabase(sessionId, userId, normProvider, rec.providerAccountId());
                continue;
            }
            remaining.add(rec);
        }
        saveAllRecords(sessionId, userId, normProvider, remaining);
    }

    @Scheduled(cron = "0 15 * * * *")
    public void purgeExpired() {
        Instant now = Instant.now();
        memoryStates.entrySet().removeIf(e -> e.getValue().createdAt().plus(STATE_TTL).isBefore(now));
        memoryAccounts.entrySet().removeIf(e -> {
            List<TokenRecord> list = decryptAndDeserializeList(e.getValue());
            if (list == null || list.isEmpty()) return true;
            return list.stream().noneMatch(r -> r.isSessionValid(now));
        });
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update("DELETE FROM cloud_oauth_states WHERE expires_at < CURRENT_TIMESTAMP");
                jdbcTemplate.update(
                        "DELETE FROM cloud_oauth_connections WHERE session_expires_at < CURRENT_TIMESTAMP " +
                                "AND (is_temporary = TRUE OR connection_status = 'DISCONNECTED')"
                );
            } catch (Exception e) {
                log.debug("Cloud JDBC purge skipped: {}", e.getMessage());
            }
        }
    }

    private List<TokenRecord> loadAllRecords(String sessionId, UUID userId, String normProvider) {
        String key = scopeKey(sessionId, userId, normProvider);
        if (key == null) return List.of();

        List<TokenRecord> records = loadListFromCache(key);
        if (records == null && jdbcTemplate != null) {
            records = userId != null
                    ? loadListFromDatabaseByUser(userId, normProvider)
                    : loadListFromDatabaseByAnonSession(sessionId, normProvider);
            if (records != null && !records.isEmpty()) {
                String enc = serializeAndEncryptList(records);
                if (enc != null) {
                    memoryAccounts.put(key, enc);
                }
            }
        }
        return records != null ? records : List.of();
    }

    private void saveAllRecords(String sessionId, UUID userId, String normProvider, List<TokenRecord> records) {
        String key = scopeKey(sessionId, userId, normProvider);
        if (key != null) {
            if (records.isEmpty()) {
                memoryAccounts.remove(key);
                if (redisTemplate != null) {
                    try { redisTemplate.delete(REDIS_TOKEN_PREFIX + key); } catch (Exception ignored) {}
                }
            } else {
                String encrypted = serializeAndEncryptList(records);
                if (encrypted != null) {
                    memoryAccounts.put(key, encrypted);
                    if (redisTemplate != null) {
                        try {
                            redisTemplate.opsForValue().set(REDIS_TOKEN_PREFIX + key, encrypted, getSessionTtl());
                        } catch (Exception e) {
                            log.debug("Cloud accounts Redis write skipped: {}", e.getMessage());
                        }
                    }
                }
            }
        }
        if (jdbcTemplate != null) {
            for (TokenRecord rec : records) {
                persistToDatabase(sessionId, userId, normProvider, rec);
            }
        }
    }

    private List<TokenRecord> loadListFromCache(String key) {
        String encrypted = memoryAccounts.get(key);
        if (encrypted == null && redisTemplate != null) {
            try {
                encrypted = redisTemplate.opsForValue().get(REDIS_TOKEN_PREFIX + key);
                if (encrypted != null) {
                    memoryAccounts.put(key, encrypted);
                }
            } catch (Exception e) {
                log.debug("Cloud accounts Redis read skipped: {}", e.getMessage());
            }
        }
        return encrypted != null ? decryptAndDeserializeList(encrypted) : null;
    }

    private void persistToDatabase(String sessionId, UUID userId, String provider, TokenRecord record) {
        try {
            String encAccess = encryptString(record.accessToken() != null ? record.accessToken() : "");
            String encRefresh = record.refreshToken() != null ? encryptString(record.refreshToken()) : null;
            if (userId != null) {
                jdbcTemplate.update(
                        "INSERT INTO cloud_oauth_connections (id, session_id, user_id, provider, provider_account_id, is_temporary, is_active, connection_status, scopes, encrypted_access_token, encrypted_refresh_token, access_expires_at, session_expires_at, account_name, display_name, account_email, google_sub, avatar_url, updated_at) " +
                                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) " +
                                "ON CONFLICT (user_id, provider, provider_account_id) WHERE user_id IS NOT NULL DO UPDATE SET " +
                                "session_id = COALESCE(EXCLUDED.session_id, cloud_oauth_connections.session_id), " +
                                "is_temporary = EXCLUDED.is_temporary, " +
                                "is_active = EXCLUDED.is_active, " +
                                "connection_status = EXCLUDED.connection_status, " +
                                "scopes = COALESCE(EXCLUDED.scopes, cloud_oauth_connections.scopes), " +
                                "encrypted_access_token = EXCLUDED.encrypted_access_token, " +
                                "encrypted_refresh_token = CASE WHEN EXCLUDED.connection_status = 'RECONNECT_REQUIRED' OR EXCLUDED.connection_status = 'DISCONNECTED' THEN NULL ELSE COALESCE(EXCLUDED.encrypted_refresh_token, cloud_oauth_connections.encrypted_refresh_token) END, " +
                                "access_expires_at = EXCLUDED.access_expires_at, " +
                                "session_expires_at = EXCLUDED.session_expires_at, " +
                                "account_name = COALESCE(EXCLUDED.account_name, cloud_oauth_connections.account_name), " +
                                "display_name = COALESCE(EXCLUDED.display_name, cloud_oauth_connections.display_name), " +
                                "account_email = COALESCE(EXCLUDED.account_email, cloud_oauth_connections.account_email), " +
                                "google_sub = COALESCE(EXCLUDED.google_sub, cloud_oauth_connections.google_sub), " +
                                "avatar_url = COALESCE(EXCLUDED.avatar_url, cloud_oauth_connections.avatar_url), " +
                                "updated_at = CURRENT_TIMESTAMP",
                        parseOrNewUuid(record.id()),
                        sessionId,
                        userId,
                        provider,
                        record.providerAccountId(),
                        record.temporary(),
                        record.active(),
                        record.status() != null ? record.status().name() : CloudConnectionStatus.CONNECTED.name(),
                        record.scopes(),
                        encAccess,
                        encRefresh,
                        Timestamp.from(record.expiresAt()),
                        Timestamp.from(record.sessionExpiresAt()),
                        record.accountName(),
                        record.accountName(),
                        record.accountEmail(),
                        record.accountSub(),
                        record.avatarUrl()
                );
            } else if (sessionId != null && !sessionId.isBlank()) {
                jdbcTemplate.update(
                        "INSERT INTO cloud_oauth_connections (id, session_id, user_id, provider, provider_account_id, is_temporary, is_active, connection_status, scopes, encrypted_access_token, encrypted_refresh_token, access_expires_at, session_expires_at, account_name, display_name, account_email, google_sub, avatar_url, updated_at) " +
                                "VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) " +
                                "ON CONFLICT (session_id, provider, provider_account_id) WHERE user_id IS NULL AND session_id IS NOT NULL DO UPDATE SET " +
                                "is_temporary = EXCLUDED.is_temporary, " +
                                "is_active = EXCLUDED.is_active, " +
                                "connection_status = EXCLUDED.connection_status, " +
                                "scopes = COALESCE(EXCLUDED.scopes, cloud_oauth_connections.scopes), " +
                                "encrypted_access_token = EXCLUDED.encrypted_access_token, " +
                                "encrypted_refresh_token = CASE WHEN EXCLUDED.connection_status = 'RECONNECT_REQUIRED' OR EXCLUDED.connection_status = 'DISCONNECTED' THEN NULL ELSE COALESCE(EXCLUDED.encrypted_refresh_token, cloud_oauth_connections.encrypted_refresh_token) END, " +
                                "access_expires_at = EXCLUDED.access_expires_at, " +
                                "session_expires_at = EXCLUDED.session_expires_at, " +
                                "account_name = COALESCE(EXCLUDED.account_name, cloud_oauth_connections.account_name), " +
                                "display_name = COALESCE(EXCLUDED.display_name, cloud_oauth_connections.display_name), " +
                                "account_email = COALESCE(EXCLUDED.account_email, cloud_oauth_connections.account_email), " +
                                "google_sub = COALESCE(EXCLUDED.google_sub, cloud_oauth_connections.google_sub), " +
                                "avatar_url = COALESCE(EXCLUDED.avatar_url, cloud_oauth_connections.avatar_url), " +
                                "updated_at = CURRENT_TIMESTAMP",
                        parseOrNewUuid(record.id()),
                        sessionId,
                        provider,
                        record.providerAccountId(),
                        record.temporary(),
                        record.active(),
                        record.status() != null ? record.status().name() : CloudConnectionStatus.CONNECTED.name(),
                        record.scopes(),
                        encAccess,
                        encRefresh,
                        Timestamp.from(record.expiresAt()),
                        Timestamp.from(record.sessionExpiresAt()),
                        record.accountName(),
                        record.accountName(),
                        record.accountEmail(),
                        record.accountSub(),
                        record.avatarUrl()
                );
            }
        } catch (Exception e) {
            log.debug("Cloud token JDBC persist skipped: {}", e.getMessage());
        }
    }

    private void deleteSingleFromDatabase(String sessionId, UUID userId, String normProvider, String providerAccountId) {
        if (jdbcTemplate == null || providerAccountId == null) return;
        try {
            if (userId != null) {
                jdbcTemplate.update(
                        "DELETE FROM cloud_oauth_connections WHERE user_id = ? AND provider = ? AND provider_account_id = ?",
                        userId, normProvider, providerAccountId
                );
            } else if (sessionId != null && !sessionId.isBlank()) {
                jdbcTemplate.update(
                        "DELETE FROM cloud_oauth_connections WHERE user_id IS NULL AND session_id = ? AND provider = ? AND provider_account_id = ?",
                        sessionId, normProvider, providerAccountId
                );
            }
        } catch (Exception e) {
            log.debug("Cloud token single delete skipped: {}", e.getMessage());
        }
    }

    private List<TokenRecord> loadListFromDatabaseByUser(UUID userId, String provider) {
        try {
            var rows = jdbcTemplate.queryForList(
                    "SELECT id, provider, provider_account_id, encrypted_access_token, encrypted_refresh_token, access_expires_at, session_expires_at, account_name, display_name, account_email, google_sub, avatar_url, is_temporary, is_active, connection_status, scopes, updated_at " +
                            "FROM cloud_oauth_connections WHERE user_id = ? AND provider = ? ORDER BY updated_at DESC",
                    userId, provider
            );
            return rowsToTokenRecords(rows);
        } catch (Exception e) {
            log.debug("Cloud token JDBC load by user skipped: {}", e.getMessage());
            return List.of();
        }
    }

    private List<TokenRecord> loadListFromDatabaseByAnonSession(String sessionId, String provider) {
        try {
            var rows = jdbcTemplate.queryForList(
                    "SELECT id, provider, provider_account_id, encrypted_access_token, encrypted_refresh_token, access_expires_at, session_expires_at, account_name, display_name, account_email, google_sub, avatar_url, is_temporary, is_active, connection_status, scopes, updated_at " +
                            "FROM cloud_oauth_connections WHERE user_id IS NULL AND session_id = ? AND provider = ? ORDER BY updated_at DESC",
                    sessionId, provider
            );
            return rowsToTokenRecords(rows);
        } catch (Exception e) {
            log.debug("Cloud token JDBC load by session skipped: {}", e.getMessage());
            return List.of();
        }
    }

    private List<TokenRecord> rowsToTokenRecords(List<Map<String, Object>> rows) {
        List<TokenRecord> list = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            TokenRecord rec = rowToTokenRecord(row);
            if (rec != null) list.add(rec);
        }
        return list;
    }

    private TokenRecord rowToTokenRecord(Map<String, Object> row) {
        String encAccess = (String) row.get("encrypted_access_token");
        String access = encAccess != null && !encAccess.isBlank() ? decryptString(encAccess) : "";
        if (access == null) access = "";
        String encRefresh = (String) row.get("encrypted_refresh_token");
        String refresh = encRefresh != null ? decryptString(encRefresh) : null;
        Timestamp accessExp = (Timestamp) row.get("access_expires_at");
        Timestamp sessionExp = (Timestamp) row.get("session_expires_at");
        Timestamp updated = (Timestamp) row.get("updated_at");
        boolean temporary = Boolean.TRUE.equals(row.get("is_temporary"));
        boolean active = Boolean.TRUE.equals(row.get("is_active"));
        String statusStr = (String) row.get("connection_status");
        CloudConnectionStatus status = parseStatus(statusStr);
        String name = firstNonBlank((String) row.get("display_name"), (String) row.get("account_name"));
        Object rawId = row.get("id");
        String id = rawId != null ? rawId.toString() : UUID.randomUUID().toString();
        String provider = normalizeProvider((String) row.get("provider"));
        String providerAccountId = firstNonBlank((String) row.get("provider_account_id"), (String) row.get("google_sub"));
        if (providerAccountId == null) {
            providerAccountId = deriveFallbackProviderAccountId((String) row.get("google_sub"), (String) row.get("account_email"), temporary);
        }
        return new TokenRecord(
                id,
                provider,
                providerAccountId,
                access,
                accessExp != null ? accessExp.toInstant() : Instant.now(),
                refresh,
                sessionExp != null ? sessionExp.toInstant() : Instant.now(),
                name,
                (String) row.get("account_email"),
                (String) row.get("google_sub"),
                (String) row.get("avatar_url"),
                temporary,
                active,
                status,
                (String) row.get("scopes"),
                updated != null ? updated.toInstant() : Instant.now()
        );
    }

    private static CloudConnectionStatus parseStatus(String raw) {
        if (raw == null || raw.isBlank()) return CloudConnectionStatus.CONNECTED;
        try {
            return CloudConnectionStatus.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (Exception ignored) {
            return CloudConnectionStatus.CONNECTED;
        }
    }

    private static String normalizeProvider(String provider) {
        if (provider == null) return "DROPBOX";
        String up = provider.trim().toUpperCase(Locale.ROOT);
        return switch (up) {
            case "GOOGLE", "GOOGLE_DRIVE", "GOOGLE-DRIVE", "DRIVE" -> "GOOGLE";
            case "ONEDRIVE", "MICROSOFT" -> "ONEDRIVE";
            default -> up;
        };
    }

    private static String deriveFallbackProviderAccountId(String sub, String email, boolean temporary) {
        if (sub != null && !sub.isBlank()) return sub.trim();
        if (email != null && !email.isBlank()) return "email:" + email.trim().toLowerCase(Locale.ROOT);
        return temporary ? "legacy-temp" : "legacy-primary";
    }

    private static String accountSubOrNull(String providerAccountId, TokenRecord existing) {
        if (providerAccountId != null && !providerAccountId.isBlank()) return providerAccountId;
        return existing != null ? existing.accountSub() : null;
    }

    private static String firstNonBlank(String a, String b) {
        if (a != null && !a.isBlank()) return a;
        return (b != null && !b.isBlank()) ? b : null;
    }

    private static UUID parseOrNewUuid(String raw) {
        try {
            return raw != null ? UUID.fromString(raw) : UUID.randomUUID();
        } catch (Exception ignored) {
            return UUID.randomUUID();
        }
    }

    private String scopeKey(String sessionId, UUID userId, String normProvider) {
        if (userId != null) {
            return "u:" + userId + ":" + normProvider;
        }
        if (sessionId != null && !sessionId.isBlank()) {
            return "s:" + sessionId + ":" + normProvider;
        }
        return null;
    }

    private String serializeAndEncryptList(List<TokenRecord> records) {
        try {
            return encryptString(objectMapper.writeValueAsString(records));
        } catch (Exception e) {
            log.warn("Failed to serialize cloud account records: {}", e.getMessage());
            return null;
        }
    }

    private List<TokenRecord> decryptAndDeserializeList(String cipherText) {
        try {
            String plain = decryptString(cipherText);
            return plain != null ? objectMapper.readValue(plain, new TypeReference<List<TokenRecord>>() {}) : null;
        } catch (Exception e) {
            return null;
        }
    }

    private String encryptString(String plainText) {
        if (plainText == null) return null;
        if (masterOrFallbackKey == null && cryptoUtils != null) {
            return cryptoUtils.encrypt(plainText);
        }
        try {
            SecretKey key = masterOrFallbackKey;
            byte[] iv = new byte[GCM_IV_LENGTH];
            secureRandom.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_LENGTH, iv));
            byte[] encrypted = cipher.doFinal(plainText.getBytes(StandardCharsets.UTF_8));
            byte[] combined = ByteBuffer.allocate(iv.length + encrypted.length).put(iv).put(encrypted).array();
            return Base64.getEncoder().encodeToString(combined);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to encrypt cloud token payload", e);
        }
    }

    private String decryptString(String cipherText) {
        if (cipherText == null || cipherText.isBlank()) return "";
        if (masterOrFallbackKey == null && cryptoUtils != null) {
            return cryptoUtils.decrypt(cipherText);
        }
        try {
            byte[] combined = Base64.getDecoder().decode(cipherText);
            if (combined.length <= GCM_IV_LENGTH) return "";
            ByteBuffer buffer = ByteBuffer.wrap(combined);
            byte[] iv = new byte[GCM_IV_LENGTH];
            buffer.get(iv);
            byte[] encrypted = new byte[buffer.remaining()];
            buffer.get(encrypted);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, masterOrFallbackKey, new GCMParameterSpec(GCM_TAG_LENGTH, iv));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    private SecretKey deriveAes256Key(String rawKey) {
        byte[] decoded;
        try {
            decoded = (rawKey.contains("_") || rawKey.contains("-"))
                    ? Base64.getUrlDecoder().decode(rawKey)
                    : Base64.getDecoder().decode(rawKey);
        } catch (Exception e) {
            decoded = rawKey.getBytes(StandardCharsets.UTF_8);
        }
        if (decoded.length != 32) {
            byte[] normalized = new byte[32];
            System.arraycopy(decoded, 0, normalized, 0, Math.min(decoded.length, 32));
            decoded = normalized;
        }
        return new SecretKeySpec(decoded, "AES");
    }
}
