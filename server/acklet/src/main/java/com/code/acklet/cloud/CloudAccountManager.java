package com.code.acklet.cloud;

import com.code.acklet.user.entity.User;
import com.code.acklet.user.entity.UserProfile;
import com.code.acklet.user.repository.UserProfileRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;

/**
 * Central manager for multi-account cloud storage connections across Google Drive, Dropbox, and OneDrive.
 * Enforces owner isolation, transparent token refresh, status transitions, and individual disconnect.
 */
@Slf4j
@Service
public class CloudAccountManager {

    private final CloudStorageProperties properties;
    private final CloudTokenStore tokenStore;
    private final DropboxApiClient dropboxApiClient;
    private final GoogleDriveApiClient googleDriveApiClient;
    private final OneDriveApiClient oneDriveApiClient;

    @Autowired(required = false)
    private UserProfileRepository userProfileRepository;

    @Autowired
    public CloudAccountManager(
            CloudStorageProperties properties,
            CloudTokenStore tokenStore,
            DropboxApiClient dropboxApiClient,
            GoogleDriveApiClient googleDriveApiClient,
            OneDriveApiClient oneDriveApiClient
    ) {
        this.properties = properties;
        this.tokenStore = tokenStore;
        this.dropboxApiClient = dropboxApiClient;
        this.googleDriveApiClient = googleDriveApiClient;
        this.oneDriveApiClient = oneDriveApiClient;
    }

    public CloudAccountManager(
            CloudStorageProperties properties,
            CloudTokenStore tokenStore,
            DropboxApiClient dropboxApiClient,
            GoogleDriveApiClient googleDriveApiClient
    ) {
        this(properties, tokenStore, dropboxApiClient, googleDriveApiClient, null);
    }

    public Map<String, Object> listUnifiedAccounts(String sessionId, User currentUser) {
        UUID userId = currentUser != null ? currentUser.getId() : null;
        Instant now = Instant.now();

        Map<String, Object> providers = new LinkedHashMap<>();
        providers.put("google", buildProviderSnapshot(sessionId, userId, CloudProviderType.GOOGLE, now));
        providers.put("dropbox", buildProviderSnapshot(sessionId, userId, CloudProviderType.DROPBOX, now));
        providers.put("onedrive", buildProviderSnapshot(sessionId, userId, CloudProviderType.ONEDRIVE, now));

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("providers", providers);
        payload.put("signedInWithGoogle", resolveSignedInGoogleIdentity(currentUser) != null);
        return payload;
    }

    public Map<String, Object> buildProviderSnapshot(
            String sessionId,
            UUID userId,
            CloudProviderType provider,
            Instant now
    ) {
        boolean configured = isProviderConfigured(provider);
        List<CloudTokenStore.TokenRecord> rows = configured
                ? tokenStore.listAccounts(sessionId, userId, provider.name())
                : List.of();

        List<Map<String, Object>> serialized = new ArrayList<>();
        String activeAccountId = null;

        CloudTokenStore.TokenRecord resolvedActive = configured
                ? tokenStore.getActiveTokenRecord(sessionId, userId, provider.name())
                : null;
        if (resolvedActive != null && resolvedActive.isUsable(now)) {
            activeAccountId = resolvedActive.id();
        }

        for (CloudTokenStore.TokenRecord rec : rows) {
            CloudConnectionStatus status = rec.effectiveStatus(now);
            boolean isActive = status == CloudConnectionStatus.CONNECTED && rec.id().equals(activeAccountId);
            serialized.add(toAccountSummary(rec, status, isActive));
        }

        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("provider", provider.slug());
        snap.put("label", provider.displayName());
        snap.put("configured", configured);
        snap.put("activeAccountId", activeAccountId);
        snap.put("accounts", serialized);
        return snap;
    }

    public Map<String, Object> activateAccount(String sessionId, UUID userId, String accountId) {
        CloudTokenStore.TokenRecord activated = tokenStore.activateAccount(sessionId, userId, accountId);
        return toAccountSummary(activated, activated.effectiveStatus(Instant.now()), true);
    }

    public boolean disconnectAccount(String sessionId, UUID userId, String accountId) {
        var opt = tokenStore.disconnectAccount(sessionId, userId, accountId);
        if (opt.isEmpty()) {
            return false;
        }
        CloudTokenStore.TokenRecord removed = opt.get();
        revokeUpstreamBestEffort(removed);
        return true;
    }

    public CloudTokenStore.TokenRecord requireOwnedUsableAccount(
            String sessionId,
            UUID userId,
            CloudProviderType provider,
            String accountId
    ) {
        if (!isProviderConfigured(provider)) {
            throw new DropboxApiClient.CloudApiException(503, "PROVIDER_NOT_CONFIGURED",
                    provider.displayName() + " integration is not configured.", null);
        }

        CloudTokenStore.TokenRecord record;
        if (accountId != null && !accountId.isBlank()) {
            record = tokenStore.findAccountById(sessionId, userId, accountId)
                    .orElseThrow(() -> new DropboxApiClient.CloudApiException(
                            404, "ACCOUNT_NOT_FOUND", "Connected " + provider.displayName() + " account was not found.", null));
            if (!provider.name().equalsIgnoreCase(record.provider())) {
                throw new DropboxApiClient.CloudApiException(400, "PROVIDER_MISMATCH",
                        "Selected account does not belong to " + provider.displayName() + ".", null);
            }
        } else {
            record = tokenStore.getActiveTokenRecord(sessionId, userId, provider.name());
            if (record == null) {
                throw new DropboxApiClient.UnauthorizedTokenException(provider.displayName() + " connection required.");
            }
        }

        CloudConnectionStatus status = record.effectiveStatus(Instant.now());
        if (status == CloudConnectionStatus.DISCONNECTED) {
            throw new DropboxApiClient.UnauthorizedTokenException(provider.displayName() + " account is disconnected.");
        }
        if (status != CloudConnectionStatus.CONNECTED) {
            throw new DropboxApiClient.UnauthorizedTokenException(provider.displayName() + " session expired. Please reconnect.");
        }
        return record;
    }

    public Map<String, Object> issuePickerSession(String sessionId, UUID userId, String accountId) {
        CloudTokenStore.TokenRecord target = tokenStore.findAccountById(sessionId, userId, accountId)
                .orElseThrow(() -> new DropboxApiClient.CloudApiException(
                        404, "ACCOUNT_NOT_FOUND", "Connected cloud account not found.", null));

        CloudProviderType provider = CloudProviderType.fromString(target.provider());
        CloudTokenStore.TokenRecord usable = requireOwnedUsableAccount(sessionId, userId, provider, target.id());
        String accessToken = resolveAccessToken(sessionId, userId, provider, usable);

        // Activate selected account so downstream backend import/upload targets this same account seamlessly
        if (!usable.active() && !usable.temporary()) {
            tokenStore.activateAccount(sessionId, userId, usable.id());
        }

        Map<String, Object> sessionPayload = new LinkedHashMap<>();
        sessionPayload.put("accountId", usable.id());
        sessionPayload.put("provider", provider.slug());
        sessionPayload.put("providerAccountId", usable.providerAccountId());
        sessionPayload.put("email", usable.accountEmail());
        sessionPayload.put("displayName", usable.accountName());
        sessionPayload.put("accessToken", accessToken);
        sessionPayload.put("expiresAt", usable.expiresAt() != null ? usable.expiresAt().toString() : null);

        if (provider == CloudProviderType.GOOGLE) {
            var g = properties.getGoogle();
            sessionPayload.put("clientId", g.getClientId());
            sessionPayload.put("appId", g.resolveAppId());
            if (g.getPickerApiKey() != null && !g.getPickerApiKey().isBlank()) {
                sessionPayload.put("developerKey", g.getPickerApiKey());
            }
        }
        return sessionPayload;
    }

    public <T> T executeWithAccountRefresh(
            String sessionId,
            UUID userId,
            CloudProviderType provider,
            String accountId,
            BiFunction<CloudTokenStore.TokenRecord, String, T> action
    ) {
        CloudTokenStore.TokenRecord rec = requireOwnedUsableAccount(sessionId, userId, provider, accountId);
        String initialToken = resolveAccessToken(sessionId, userId, provider, rec);
        try {
            return action.apply(rec, initialToken);
        } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
            if (rec.hasRefreshToken()) {
                try {
                    String refreshed = refreshAndPersist(sessionId, userId, provider, rec);
                    return action.apply(rec, refreshed);
                } catch (Exception refreshErr) {
                    tokenStore.markAccountNeedsReconnect(sessionId, userId, provider.name(), rec.providerAccountId(),
                            CloudConnectionStatus.RECONNECT_REQUIRED);
                }
            } else {
                tokenStore.markAccountNeedsReconnect(sessionId, userId, provider.name(), rec.providerAccountId(),
                        CloudConnectionStatus.EXPIRED);
            }
            throw new DropboxApiClient.UnauthorizedTokenException(provider.displayName() + " connection expired. Please reconnect.");
        }
    }

    public <T> T executeWithRefresh(
            String sessionId,
            UUID userId,
            CloudProviderType provider,
            String accountId,
            Function<String, T> action
    ) {
        return executeWithAccountRefresh(sessionId, userId, provider, accountId, (rec, token) -> action.apply(token));
    }

    public String resolveAccessToken(
            String sessionId,
            UUID userId,
            CloudProviderType provider,
            CloudTokenStore.TokenRecord rec
    ) {
        Instant now = Instant.now();
        if (rec.isAccessTokenUsable(now)) {
            return rec.accessToken();
        }
        if (rec.hasRefreshToken()) {
            try {
                return refreshAndPersist(sessionId, userId, provider, rec);
            } catch (RuntimeException e) {
                tokenStore.markAccountNeedsReconnect(sessionId, userId, provider.name(), rec.providerAccountId(),
                        CloudConnectionStatus.RECONNECT_REQUIRED);
                throw new DropboxApiClient.UnauthorizedTokenException(provider.displayName() + " session expired. Please reconnect.");
            }
        }
        if (rec.expiresAt() != null && rec.expiresAt().isAfter(now)
                && rec.accessToken() != null && !rec.accessToken().isBlank()) {
            return rec.accessToken();
        }
        tokenStore.markAccountNeedsReconnect(sessionId, userId, provider.name(), rec.providerAccountId(),
                CloudConnectionStatus.EXPIRED);
        throw new DropboxApiClient.UnauthorizedTokenException(provider.displayName() + " session expired.");
    }

    public boolean isProviderConfigured(CloudProviderType provider) {
        if (provider == null) return false;
        return switch (provider) {
            case GOOGLE -> properties.getGoogle() != null && properties.getGoogle().isConfigured();
            case DROPBOX -> properties.getDropbox() != null && properties.getDropbox().isConfigured();
            case ONEDRIVE -> properties.getOnedrive() != null && properties.getOnedrive().isConfigured();
            case LOCAL -> true;
        };
    }

    public CloudStorageService.SignedInGoogleIdentity resolveSignedInGoogleIdentity(User currentUser) {
        if (currentUser == null || !"GOOGLE".equalsIgnoreCase(currentUser.getProvider())) {
            return null;
        }
        String name = null;
        String avatarUrl = null;
        if (userProfileRepository != null && currentUser.getId() != null) {
            UserProfile profile = userProfileRepository.findById(currentUser.getId()).orElse(null);
            if (profile != null) {
                name = profile.getDisplayName();
                avatarUrl = profile.getAvatarUrl();
            }
        }
        return new CloudStorageService.SignedInGoogleIdentity(
                currentUser.getGoogleId(),
                currentUser.getEmail(),
                name,
                avatarUrl
        );
    }

    private String refreshAndPersist(
            String sessionId,
            UUID userId,
            CloudProviderType provider,
            CloudTokenStore.TokenRecord rec
    ) {
        DropboxApiClient.TokenExchangeResult refreshed = switch (provider) {
            case GOOGLE -> googleDriveApiClient.refreshToken(rec.refreshToken());
            case DROPBOX -> dropboxApiClient.refreshToken(rec.refreshToken());
            case ONEDRIVE -> {
                if (oneDriveApiClient == null) {
                    throw new DropboxApiClient.CloudApiException(503, "OneDrive client unavailable.");
                }
                yield oneDriveApiClient.refreshToken(rec.refreshToken());
            }
            case LOCAL -> throw new DropboxApiClient.CloudApiException(400, "Local provider does not use OAuth.");
        };

        Duration ttl = rec.temporary() ? CloudTokenStore.TEMPORARY_SESSION_TTL : tokenStore.getSessionTtl();
        tokenStore.storeUnifiedAccountToken(
                sessionId,
                userId,
                provider.name(),
                rec.providerAccountId(),
                refreshed.accessToken(),
                refreshed.expiresIn(),
                refreshed.refreshToken(),
                rec.accountName(),
                rec.accountEmail(),
                rec.avatarUrl(),
                rec.temporary(),
                rec.active(),
                rec.scopes(),
                ttl
        );
        return refreshed.accessToken();
    }

    public void revokeUpstreamBestEffort(CloudTokenStore.TokenRecord rec) {
        if (rec == null || rec.accessToken() == null || rec.accessToken().isBlank()) return;
        try {
            if ("GOOGLE".equalsIgnoreCase(rec.provider())) {
                googleDriveApiClient.revokeToken(rec.accessToken());
            } else if ("DROPBOX".equalsIgnoreCase(rec.provider())) {
                dropboxApiClient.revokeToken(rec.accessToken());
            }
        } catch (Exception ignored) {}
    }

    public static Map<String, Object> toAccountSummary(
            CloudTokenStore.TokenRecord rec,
            CloudConnectionStatus status,
            boolean active
    ) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", rec.id());
        out.put("provider", CloudProviderType.fromString(rec.provider()).slug());
        out.put("providerAccountId", rec.providerAccountId());
        out.put("email", rec.accountEmail());
        out.put("displayName", rec.accountName());
        out.put("name", rec.accountName());
        if (rec.avatarUrl() != null && !rec.avatarUrl().isBlank()) {
            out.put("avatarUrl", rec.avatarUrl());
        }
        out.put("status", status.name());
        out.put("connected", status == CloudConnectionStatus.CONNECTED);
        out.put("needsReconnect", status == CloudConnectionStatus.EXPIRED || status == CloudConnectionStatus.RECONNECT_REQUIRED);
        out.put("active", active);
        out.put("isTemporary", rec.temporary());
        if (rec.expiresAt() != null) {
            out.put("tokenExpiry", rec.expiresAt().toString());
        }
        if (rec.updatedAt() != null) {
            out.put("updatedAt", rec.updatedAt().toString());
        }
        return out;
    }
}
