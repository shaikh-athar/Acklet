package com.code.acklet.cloud;

import com.code.acklet.converter.FileConverterJobService;
import com.code.acklet.converter.FileJobItem;
import com.code.acklet.user.entity.User;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Shared cloud connector orchestrating PKCE OAuth 2.0, multi-account management,
 * import, and export for Google Drive, Dropbox, and Microsoft OneDrive across anonymous
 * and signed-in users.
 */
@Slf4j
@Service
public class CloudStorageService {

    public static final String PROVIDER_DROPBOX = "dropbox";
    public static final String PROVIDER_GOOGLE = "google";
    public static final String PROVIDER_ONEDRIVE = "onedrive";
    // Least-privilege Drive file scope for official Google Picker + OIDC identity (drive.readonly removed).
    public static final String GOOGLE_SCOPES =
            "https://www.googleapis.com/auth/drive.file openid email profile";

    private final CloudStorageProperties properties;
    private final CloudTokenStore tokenStore;
    private final DropboxApiClient dropboxApiClient;
    private final GoogleDriveApiClient googleDriveApiClient;
    private final OneDriveApiClient oneDriveApiClient;
    private final CloudAccountManager accountManager;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired(required = false)
    private FileConverterJobService fileConverterJobService;

    @Autowired
    public CloudStorageService(
            CloudStorageProperties properties,
            CloudTokenStore tokenStore,
            DropboxApiClient dropboxApiClient,
            GoogleDriveApiClient googleDriveApiClient,
            OneDriveApiClient oneDriveApiClient,
            CloudAccountManager accountManager
    ) {
        this.properties = properties;
        this.tokenStore = tokenStore;
        this.dropboxApiClient = dropboxApiClient;
        this.googleDriveApiClient = googleDriveApiClient;
        this.oneDriveApiClient = oneDriveApiClient;
        this.accountManager = accountManager != null
                ? accountManager
                : new CloudAccountManager(properties, tokenStore, dropboxApiClient, googleDriveApiClient, oneDriveApiClient);
    }

    public CloudStorageService(
            CloudStorageProperties properties,
            CloudTokenStore tokenStore,
            DropboxApiClient dropboxApiClient,
            GoogleDriveApiClient googleDriveApiClient
    ) {
        this(properties, tokenStore, dropboxApiClient, googleDriveApiClient, null,
                new CloudAccountManager(properties, tokenStore, dropboxApiClient, googleDriveApiClient, null));
    }

    public record CallbackOutcome(boolean ok, String targetOrigin, String errorMessage, boolean temporary, String accountId) {
        public CallbackOutcome(boolean ok, String targetOrigin, String errorMessage, boolean temporary) {
            this(ok, targetOrigin, errorMessage, temporary, null);
        }
    }

    public record SignedInGoogleIdentity(String sub, String email, String name, String avatarUrl) {}

    public Duration getSessionCookieTtl() {
        return tokenStore.getSessionTtl();
    }

    public Map<String, Object> getStatus(String sessionId, UUID userId) {
        var dbxProps = properties.getDropbox();
        boolean dbxConfigured = dbxProps != null && dbxProps.isConfigured();
        Map<String, Object> dropboxStatus = buildProviderStatus(sessionId, userId, PROVIDER_DROPBOX, dbxConfigured);
        if (dbxConfigured) {
            dropboxStatus.put("appKey", dbxProps.getAppKey());
        }

        var gProps = properties.getGoogle();
        boolean googleConfigured = gProps != null && gProps.isConfigured();
        Map<String, Object> googleStatus = buildProviderStatus(sessionId, userId, PROVIDER_GOOGLE, googleConfigured);
        if (googleConfigured) {
            googleStatus.put("clientId", gProps.getClientId());
            googleStatus.put("appId", gProps.resolveAppId());
        }

        var odProps = properties.getOnedrive();
        boolean odConfigured = odProps != null && odProps.isConfigured();
        Map<String, Object> onedriveStatus = buildProviderStatus(sessionId, userId, PROVIDER_ONEDRIVE, odConfigured);
        if (odConfigured) {
            onedriveStatus.put("clientId", odProps.getClientId());
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dropbox", dropboxStatus);
        result.put("google", googleStatus);
        result.put("onedrive", onedriveStatus);
        return result;
    }

    public Map<String, Object> getGoogleAccounts(String sessionId, User currentUser) {
        UUID userId = currentUser != null ? currentUser.getId() : null;
        var gProps = properties.getGoogle();
        boolean configured = gProps != null && gProps.isConfigured();

        SignedInGoogleIdentity ackletGoogle = accountManager.resolveSignedInGoogleIdentity(currentUser);
        CloudTokenStore.TokenRecord primaryRec = configured
                ? tokenStore.getPrimaryTokenRecord(sessionId, userId, PROVIDER_GOOGLE)
                : null;
        CloudTokenStore.TokenRecord tempRec = configured
                ? tokenStore.getTemporaryTokenRecord(sessionId, userId, PROVIDER_GOOGLE)
                : null;

        boolean primaryConnected = isRecordConnected(primaryRec);
        boolean tempConnected = isRecordConnected(tempRec);
        String activeSource = tempConnected ? "temporary" : (primaryConnected ? "primary" : "none");

        Map<String, Object> primaryPayload = null;
        if (primaryConnected && primaryRec != null) {
            primaryPayload = new LinkedHashMap<>();
            primaryPayload.put("id", primaryRec.id());
            primaryPayload.put("providerAccountId", primaryRec.providerAccountId());
            primaryPayload.put("sub", firstNonBlank(primaryRec.accountSub(), ackletGoogle != null ? ackletGoogle.sub() : null));
            primaryPayload.put("email", firstNonBlank(primaryRec.accountEmail(), ackletGoogle != null ? ackletGoogle.email() : null));
            primaryPayload.put("name", firstNonBlank(primaryRec.accountName(), ackletGoogle != null ? ackletGoogle.name() : null));
            primaryPayload.put("avatarUrl", firstNonBlank(primaryRec.avatarUrl(), ackletGoogle != null ? ackletGoogle.avatarUrl() : null));
            primaryPayload.put("connected", true);
            primaryPayload.put("needsConsent", false);
            primaryPayload.put("isDefault", true);
            primaryPayload.put("active", "primary".equals(activeSource));
        } else if (ackletGoogle != null) {
            primaryPayload = new LinkedHashMap<>();
            primaryPayload.put("sub", ackletGoogle.sub());
            primaryPayload.put("email", ackletGoogle.email());
            primaryPayload.put("name", ackletGoogle.name());
            primaryPayload.put("avatarUrl", ackletGoogle.avatarUrl());
            primaryPayload.put("connected", false);
            primaryPayload.put("needsConsent", true);
            primaryPayload.put("isDefault", true);
            primaryPayload.put("active", false);
        }

        Map<String, Object> tempPayload = null;
        if (tempConnected && tempRec != null) {
            tempPayload = new LinkedHashMap<>();
            tempPayload.put("id", tempRec.id());
            tempPayload.put("providerAccountId", tempRec.providerAccountId());
            tempPayload.put("sub", tempRec.accountSub());
            tempPayload.put("email", tempRec.accountEmail());
            tempPayload.put("name", tempRec.accountName());
            tempPayload.put("avatarUrl", tempRec.avatarUrl());
            tempPayload.put("connected", true);
            tempPayload.put("isTemporary", true);
            tempPayload.put("active", "temporary".equals(activeSource));
            if (tempRec.sessionExpiresAt() != null) {
                tempPayload.put("expiresAt", tempRec.sessionExpiresAt().toString());
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("configured", configured);
        result.put("signedInWithGoogle", ackletGoogle != null);
        result.put("activeSource", activeSource);
        result.put("primary", primaryPayload);
        result.put("temporary", tempPayload);
        if (configured) {
            result.putAll(accountManager.buildProviderSnapshot(sessionId, userId, CloudProviderType.GOOGLE, java.time.Instant.now()));
        }
        return result;
    }

    public String buildAuthUrl(
            CloudProviderType provider,
            String sessionId,
            User currentUser,
            String originHint,
            boolean addAccount,
            boolean temporary,
            String targetAccountId,
            String loginHint
    ) {
        UUID userId = currentUser != null ? currentUser.getId() : null;
        return switch (provider) {
            case GOOGLE -> {
                String resolvedHint = loginHint;
                if (!addAccount && !temporary && resolvedHint == null) {
                    SignedInGoogleIdentity ackletGoogle = accountManager.resolveSignedInGoogleIdentity(currentUser);
                    resolvedHint = ackletGoogle != null ? ackletGoogle.email() : null;
                }
                yield buildGoogleAuthUrl(sessionId, userId, originHint, temporary || addAccount, resolvedHint, targetAccountId, addAccount);
            }
            case DROPBOX -> buildDropboxAuthUrl(sessionId, userId, originHint, addAccount, targetAccountId);
            case ONEDRIVE -> buildOneDriveAuthUrl(sessionId, userId, originHint, addAccount, loginHint, targetAccountId);
            case LOCAL -> throw new DropboxApiClient.CloudApiException(400, "Local device does not use OAuth.");
        };
    }

    public String buildDropboxAuthUrl(String sessionId, UUID userId, String originHint) {
        return buildDropboxAuthUrl(sessionId, userId, originHint, false, null);
    }

    public String buildDropboxAuthUrl(
            String sessionId,
            UUID userId,
            String originHint,
            boolean forceReapprove,
            String targetAccountId
    ) {
        var dbx = properties.getDropbox();
        if (dbx == null || !dbx.isConfigured()) {
            throw new DropboxApiClient.CloudApiException(503, "Dropbox integration is not configured.");
        }
        String codeVerifier = generateCodeVerifier();
        String codeChallenge = computeS256Challenge(codeVerifier);
        String safeOrigin = sanitizeAllowedOrigin(originHint);
        String state = tokenStore.createState(sessionId, userId, PROVIDER_DROPBOX, codeVerifier, safeOrigin, false, targetAccountId);

        StringBuilder url = new StringBuilder(dbx.getAuthBaseUrl())
                .append("?client_id=").append(urlEncode(dbx.getAppKey()))
                .append("&response_type=code")
                .append("&redirect_uri=").append(urlEncode(dbx.getRedirectUri()))
                .append("&token_access_type=offline")
                .append("&code_challenge=").append(urlEncode(codeChallenge))
                .append("&code_challenge_method=S256")
                .append("&state=").append(urlEncode(state));
        if (forceReapprove) {
            url.append("&force_reapprove=true");
        }
        return url.toString();
    }

    public String buildGoogleAuthUrl(String sessionId, UUID userId, String originHint) {
        return buildGoogleAuthUrl(sessionId, userId, originHint, false, null, null, false);
    }

    public String buildGoogleAuthUrl(String sessionId, User currentUser, String originHint, boolean temporary) {
        UUID userId = currentUser != null ? currentUser.getId() : null;
        SignedInGoogleIdentity ackletGoogle = (!temporary) ? accountManager.resolveSignedInGoogleIdentity(currentUser) : null;
        String loginHint = ackletGoogle != null ? ackletGoogle.email() : null;
        return buildGoogleAuthUrl(sessionId, userId, originHint, temporary, loginHint, null, false);
    }

    public String buildGoogleAuthUrl(
            String sessionId,
            UUID userId,
            String originHint,
            boolean temporary,
            String loginHint
    ) {
        return buildGoogleAuthUrl(sessionId, userId, originHint, temporary, loginHint, null, false);
    }

    public String buildGoogleAuthUrl(
            String sessionId,
            UUID userId,
            String originHint,
            boolean temporary,
            String loginHint,
            String targetAccountId,
            boolean selectAccountPrompt
    ) {
        var g = properties.getGoogle();
        if (g == null || !g.isConfigured()) {
            throw new DropboxApiClient.CloudApiException(503, "Google Drive integration is not configured.");
        }
        String codeVerifier = generateCodeVerifier();
        String codeChallenge = computeS256Challenge(codeVerifier);
        String safeOrigin = sanitizeAllowedOrigin(originHint);
        boolean persistTemporary = temporary && !selectAccountPrompt;
        String state = tokenStore.createState(sessionId, userId, PROVIDER_GOOGLE, codeVerifier, safeOrigin, persistTemporary, targetAccountId);

        String prompt = (temporary || selectAccountPrompt) ? "select_account consent" : "consent";
        StringBuilder url = new StringBuilder(g.getAuthBaseUrl())
                .append("?client_id=").append(urlEncode(g.getClientId()))
                .append("&redirect_uri=").append(urlEncode(g.getRedirectUri()))
                .append("&response_type=code")
                .append("&scope=").append(urlEncode(GOOGLE_SCOPES))
                .append("&access_type=offline")
                .append("&include_granted_scopes=true")
                .append("&prompt=").append(urlEncode(prompt))
                .append("&code_challenge=").append(urlEncode(codeChallenge))
                .append("&code_challenge_method=S256")
                .append("&state=").append(urlEncode(state));

        if (!selectAccountPrompt && loginHint != null && !loginHint.isBlank()) {
            url.append("&login_hint=").append(urlEncode(loginHint.trim()));
        }
        return url.toString();
    }

    public String buildOneDriveAuthUrl(
            String sessionId,
            UUID userId,
            String originHint,
            boolean selectAccount,
            String loginHint,
            String targetAccountId
    ) {
        var od = properties.getOnedrive();
        if (od == null || !od.isConfigured()) {
            throw new DropboxApiClient.CloudApiException(503, "OneDrive integration is not configured.");
        }
        String codeVerifier = generateCodeVerifier();
        String codeChallenge = computeS256Challenge(codeVerifier);
        String safeOrigin = sanitizeAllowedOrigin(originHint);
        String state = tokenStore.createState(sessionId, userId, PROVIDER_ONEDRIVE, codeVerifier, safeOrigin, false, targetAccountId);

        StringBuilder url = new StringBuilder(OneDriveApiClient.resolveAuthUrl(od))
                .append("?client_id=").append(urlEncode(od.getClientId()))
                .append("&response_type=code")
                .append("&redirect_uri=").append(urlEncode(od.getRedirectUri()))
                .append("&response_mode=query")
                .append("&scope=").append(urlEncode(od.getScopes()))
                .append("&code_challenge=").append(urlEncode(codeChallenge))
                .append("&code_challenge_method=S256")
                .append("&state=").append(urlEncode(state));
        if (selectAccount) {
            url.append("&prompt=select_account");
        }
        if (loginHint != null && !loginHint.isBlank()) {
            url.append("&login_hint=").append(urlEncode(loginHint.trim()));
        }
        return url.toString();
    }

    public CallbackOutcome handleDropboxCallback(String code, String state, String error) {
        return handleProviderCallback(PROVIDER_DROPBOX, code, state, error);
    }

    public CallbackOutcome handleGoogleCallback(String code, String state, String error) {
        return handleProviderCallback(PROVIDER_GOOGLE, code, state, error);
    }

    public CallbackOutcome handleOneDriveCallback(String code, String state, String error) {
        return handleProviderCallback(PROVIDER_ONEDRIVE, code, state, error);
    }

    public void disconnectDropbox(String sessionId, UUID userId) {
        disconnectProvider(sessionId, userId, PROVIDER_DROPBOX);
    }

    public void disconnectGoogle(String sessionId, UUID userId) {
        disconnectProvider(sessionId, userId, PROVIDER_GOOGLE);
    }

    public void disconnectOneDrive(String sessionId, UUID userId) {
        disconnectProvider(sessionId, userId, PROVIDER_ONEDRIVE);
    }

    public void dropTemporaryGoogleAccount(String sessionId, UUID userId) {
        CloudTokenStore.TokenRecord temp = tokenStore.getTemporaryTokenRecord(sessionId, userId, PROVIDER_GOOGLE);
        if (temp != null && temp.accessToken() != null && !temp.accessToken().isBlank()) {
            googleDriveApiClient.revokeToken(temp.accessToken());
        }
        tokenStore.clearTemporaryToken(sessionId, userId, PROVIDER_GOOGLE);
    }

    public GoogleDriveApiClient.DriveFileListing listGoogleFiles(
            String sessionId,
            UUID userId,
            String folderId,
            String pageToken,
            String query,
            Integer pageSize
    ) {
        return listGoogleFiles(sessionId, userId, null, folderId, pageToken, query, pageSize);
    }

    public GoogleDriveApiClient.DriveFileListing listGoogleFiles(
            String sessionId,
            UUID userId,
            String accountId,
            String folderId,
            String pageToken,
            String query,
            Integer pageSize
    ) {
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.GOOGLE, accountId,
                token -> googleDriveApiClient.listFiles(token, folderId, pageToken, query, pageSize)
        );
    }

    public GoogleDriveApiClient.StreamedDriveFile streamGoogleDriveFile(
            String sessionId,
            UUID userId,
            String fileId,
            String fallbackName,
            String mimeType
    ) {
        return streamGoogleDriveFile(sessionId, userId, null, fileId, fallbackName, mimeType);
    }

    public GoogleDriveApiClient.StreamedDriveFile streamGoogleDriveFile(
            String sessionId,
            UUID userId,
            String accountId,
            String fileId,
            String fallbackName,
            String mimeType
    ) {
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.GOOGLE, accountId,
                token -> googleDriveApiClient.streamDownloadFile(token, fileId, fallbackName, mimeType)
        );
    }

    public OneDriveApiClient.OneDriveListing listOneDriveFiles(
            String sessionId,
            UUID userId,
            String accountId,
            String folderId,
            String nextLink,
            String query,
            Integer pageSize
    ) {
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.ONEDRIVE, accountId,
                token -> {
                    if (oneDriveApiClient == null) {
                        throw new DropboxApiClient.CloudApiException(503, "OneDrive integration is unavailable.");
                    }
                    return oneDriveApiClient.listChildren(token, folderId, nextLink, query, pageSize);
                }
        );
    }

    public OneDriveApiClient.StreamedOneDriveFile streamOneDriveFile(
            String sessionId,
            UUID userId,
            String accountId,
            String itemId,
            String fallbackName,
            String mimeType
    ) {
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.ONEDRIVE, accountId,
                token -> {
                    if (oneDriveApiClient == null) {
                        throw new DropboxApiClient.CloudApiException(503, "OneDrive integration is unavailable.");
                    }
                    return oneDriveApiClient.streamDownloadFile(token, itemId, fallbackName, mimeType);
                }
        );
    }

    public long getMaxFileBytes() {
        return properties.getMaxFileBytes();
    }

    public DropboxApiClient.FolderListing listDropboxFiles(
            String sessionId,
            UUID userId,
            String path,
            String cursor,
            String query
    ) {
        return listDropboxFiles(sessionId, userId, null, path, cursor, query);
    }

    public DropboxApiClient.FolderListing listDropboxFiles(
            String sessionId,
            UUID userId,
            String accountId,
            String path,
            String cursor,
            String query
    ) {
        String safePath = sanitizeFolderPath(path);
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.DROPBOX, accountId,
                token -> {
                    if (query != null && !query.isBlank()) {
                        return dropboxApiClient.searchFiles(token, query.trim(), safePath);
                    }
                    return dropboxApiClient.listFolder(token, safePath, cursor);
                }
        );
    }

    public DropboxApiClient.DownloadedFile importDropboxFile(String sessionId, UUID userId, String path) {
        return importDropboxFile(sessionId, userId, null, path);
    }

    public DropboxApiClient.DownloadedFile importDropboxFile(
            String sessionId,
            UUID userId,
            String accountId,
            String path
    ) {
        String safeFilePath = DropboxProvider.sanitizeDropboxPath(path);
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.DROPBOX, accountId,
                token -> dropboxApiClient.downloadFile(token, safeFilePath)
        );
    }

    public DropboxApiClient.DownloadedFile importGoogleDriveFile(
            String sessionId,
            UUID userId,
            String fileId,
            String fallbackName,
            String mimeType
    ) {
        return importGoogleDriveFile(sessionId, userId, null, fileId, fallbackName, mimeType);
    }

    public DropboxApiClient.DownloadedFile importGoogleDriveFile(
            String sessionId,
            UUID userId,
            String accountId,
            String fileId,
            String fallbackName,
            String mimeType
    ) {
        if (fileId == null || fileId.isBlank() || fileId.contains("/") || fileId.contains("..")) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_FILE_ID", "Invalid Google Drive fileId.", null);
        }
        String cleanId = fileId.trim();
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.GOOGLE, accountId,
                token -> googleDriveApiClient.downloadFile(token, cleanId, fallbackName, mimeType)
        );
    }

    public DropboxApiClient.UploadedFile exportBytesToDropbox(
            String sessionId,
            UUID userId,
            byte[] bytes,
            String folderPath,
            String fileName
    ) {
        return exportBytesToDropbox(sessionId, userId, null, bytes, folderPath, fileName);
    }

    public DropboxApiClient.UploadedFile exportBytesToDropbox(
            String sessionId,
            UUID userId,
            String accountId,
            byte[] bytes,
            String folderPath,
            String fileName
    ) {
        validateExportBytes(bytes);
        String normalizedFolder = sanitizeExportFolder(folderPath);
        String cleanName = sanitizeFileName(fileName);
        String targetPath = normalizedFolder.isEmpty() ? ("/" + cleanName) : (normalizedFolder + "/" + cleanName);
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.DROPBOX, accountId,
                token -> dropboxApiClient.uploadFile(token, targetPath, bytes)
        );
    }

    public DropboxApiClient.UploadedFile exportBytesToGoogleDrive(
            String sessionId,
            UUID userId,
            byte[] bytes,
            String folderName,
            String fileName,
            String mimeType
    ) {
        return exportBytesToGoogleDriveFolder(sessionId, userId, null, bytes, null, folderName, fileName, mimeType);
    }

    public DropboxApiClient.UploadedFile exportBytesToGoogleDriveFolder(
            String sessionId,
            UUID userId,
            byte[] bytes,
            String folderId,
            String folderName,
            String fileName,
            String mimeType
    ) {
        return exportBytesToGoogleDriveFolder(sessionId, userId, null, bytes, folderId, folderName, fileName, mimeType);
    }

    public DropboxApiClient.UploadedFile exportBytesToGoogleDriveFolder(
            String sessionId,
            UUID userId,
            String accountId,
            byte[] bytes,
            String folderId,
            String folderName,
            String fileName,
            String mimeType
    ) {
        validateExportBytes(bytes);
        String cleanName = sanitizeFileName(fileName);
        String effectiveFolder = (folderName == null || folderName.isBlank()) ? "Acklet Exports" : folderName;
        return accountManager.executeWithRefresh(
                sessionId, userId, CloudProviderType.GOOGLE, accountId,
                token -> googleDriveApiClient.uploadFile(token, folderId, effectiveFolder, cleanName, mimeType, bytes)
        );
    }

    public DropboxApiClient.UploadedFile exportConvertedJobFile(
            String provider,
            String sessionId,
            UUID userId,
            String jobId,
            String fileId,
            String folderPath,
            String customFileName
    ) {
        return exportConvertedJobFile(provider, sessionId, userId, null, jobId, fileId, null, folderPath, customFileName);
    }

    public DropboxApiClient.UploadedFile exportConvertedJobFile(
            String provider,
            String sessionId,
            UUID userId,
            String jobId,
            String fileId,
            String folderId,
            String folderPath,
            String customFileName
    ) {
        return exportConvertedJobFile(provider, sessionId, userId, null, jobId, fileId, folderId, folderPath, customFileName);
    }

    public DropboxApiClient.UploadedFile exportConvertedJobFile(
            String provider,
            String sessionId,
            UUID userId,
            String accountId,
            String jobId,
            String fileId,
            String folderId,
            String folderPath,
            String customFileName
    ) {
        if (fileConverterJobService == null) {
            throw new DropboxApiClient.CloudApiException(503, "Converter storage service is unavailable.");
        }
        Resource resource = fileConverterJobService.getConvertedFile(jobId, fileId);
        FileJobItem item = fileConverterJobService.getFileItem(jobId, fileId);
        String resolvedName = (customFileName != null && !customFileName.isBlank())
                ? customFileName
                : (item != null && item.getSanitizedFileName() != null && !item.getSanitizedFileName().isBlank()
                    ? item.getSanitizedFileName()
                    : resource.getFilename());

        byte[] bytes;
        try (InputStream is = resource.getInputStream()) {
            bytes = is.readAllBytes();
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(500, "Unable to read converted file.");
        }
        if (PROVIDER_GOOGLE.equalsIgnoreCase(provider)) {
            return exportBytesToGoogleDriveFolder(sessionId, userId, accountId, bytes, folderId, folderPath, resolvedName, null);
        }
        return exportBytesToDropbox(sessionId, userId, accountId, bytes, folderPath, resolvedName);
    }

    public String sanitizeAllowedOrigin(String originHint) {
        if (originHint != null && !originHint.isBlank()) {
            try {
                URI uri = URI.create(originHint.trim());
                String reconstructed = uri.getScheme() + "://" + uri.getAuthority();
                if (properties.getAllowedFrontendOrigins() != null
                        && properties.getAllowedFrontendOrigins().contains(reconstructed)) {
                    return reconstructed;
                }
            } catch (Exception ignored) {}
        }
        return properties.getAllowedFrontendOrigins() != null && !properties.getAllowedFrontendOrigins().isEmpty()
                ? properties.getAllowedFrontendOrigins().get(0)
                : "http://tools.localhost:4200";
    }

    private CallbackOutcome handleProviderCallback(String provider, String code, String state, String error) {
        CloudTokenStore.OAuthState verified = tokenStore.consumeState(state, provider);
        String targetOrigin = sanitizeAllowedOrigin(verified != null ? verified.originHint() : null);
        boolean isTemp = verified != null && verified.temporary();

        if (verified == null || (error != null && !error.isBlank()) || code == null || code.isBlank()) {
            return new CallbackOutcome(false, targetOrigin, "Authorization was cancelled or expired.", isTemp);
        }

        try {
            CloudProviderType providerType = CloudProviderType.fromString(provider);
            CloudTokenStore.TokenRecord saved;

            if (providerType == CloudProviderType.GOOGLE) {
                DropboxApiClient.TokenExchangeResult tokenRes = googleDriveApiClient.exchangeCode(code, verified.codeVerifier());
                DropboxApiClient.GoogleAccountInfo gAccount = googleDriveApiClient.getCurrentGoogleAccount(tokenRes.accessToken());
                Duration ttl = isTemp ? CloudTokenStore.TEMPORARY_SESSION_TTL : tokenStore.getSessionTtl();
                saved = tokenStore.storeUnifiedAccountToken(
                        verified.sessionId(),
                        verified.userId(),
                        providerType.name(),
                        gAccount.sub(),
                        tokenRes.accessToken(),
                        tokenRes.expiresIn(),
                        tokenRes.refreshToken(),
                        gAccount.displayName(),
                        gAccount.email(),
                        gAccount.avatarUrl(),
                        isTemp,
                        true,
                        GOOGLE_SCOPES,
                        ttl
                );
            } else if (providerType == CloudProviderType.ONEDRIVE) {
                if (oneDriveApiClient == null) {
                    return new CallbackOutcome(false, targetOrigin, "OneDrive integration unavailable.", false);
                }
                DropboxApiClient.TokenExchangeResult tokenRes = oneDriveApiClient.exchangeCode(code, verified.codeVerifier());
                OneDriveApiClient.OneDriveAccountInfo odAcc = oneDriveApiClient.getCurrentAccount(tokenRes.accessToken());
                saved = tokenStore.storeUnifiedAccountToken(
                        verified.sessionId(),
                        verified.userId(),
                        providerType.name(),
                        odAcc.id(),
                        tokenRes.accessToken(),
                        tokenRes.expiresIn(),
                        tokenRes.refreshToken(),
                        odAcc.displayName(),
                        odAcc.email(),
                        null,
                        false,
                        true,
                        properties.getOnedrive().getScopes(),
                        tokenStore.getSessionTtl()
                );
            } else {
                DropboxApiClient.TokenExchangeResult tokenRes = dropboxApiClient.exchangeCode(code, verified.codeVerifier());
                DropboxApiClient.AccountInfo account = dropboxApiClient.getCurrentAccount(tokenRes.accessToken());
                String stableId = (account.accountId() != null && !account.accountId().isBlank())
                        ? account.accountId()
                        : null;
                saved = tokenStore.storeUnifiedAccountToken(
                        verified.sessionId(),
                        verified.userId(),
                        providerType.name(),
                        stableId,
                        tokenRes.accessToken(),
                        tokenRes.expiresIn(),
                        tokenRes.refreshToken(),
                        account.displayName(),
                        account.email(),
                        account.profilePhotoUrl(),
                        isTemp,
                        true,
                        null,
                        tokenStore.getSessionTtl()
                );
            }
            return new CallbackOutcome(true, targetOrigin, null, isTemp, saved != null ? saved.id() : null);
        } catch (Exception e) {
            log.warn("{} callback exchange failed: {}", provider, e.getMessage());
            return new CallbackOutcome(false, targetOrigin, "Could not complete connection.", isTemp);
        }
    }

    private void disconnectProvider(String sessionId, UUID userId, String provider) {
        String normProvider = CloudProviderType.fromString(provider).name();
        List<CloudTokenStore.TokenRecord> all = tokenStore.listAccounts(sessionId, userId, normProvider);
        for (CloudTokenStore.TokenRecord rec : all) {
            accountManager.revokeUpstreamBestEffort(rec);
        }
        tokenStore.clearToken(sessionId, userId, normProvider);
    }

    private Map<String, Object> buildProviderStatus(String sessionId, UUID userId, String provider, boolean configured) {
        CloudProviderType providerType = CloudProviderType.fromString(provider);
        CloudTokenStore.TokenRecord rec = configured
                ? tokenStore.getActiveTokenRecord(sessionId, userId, providerType.name())
                : null;
        boolean connected = isRecordConnected(rec);

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("configured", configured);
        status.put("connected", connected);
        if (configured) {
            List<CloudTokenStore.TokenRecord> accounts = tokenStore.listAccounts(sessionId, userId, providerType.name());
            status.put("accountCount", accounts.size());
        }
        if (connected && rec != null) {
            status.put("activeAccountId", rec.id());
            if (rec.accountName() != null && !rec.accountName().isBlank()) {
                status.put("accountName", rec.accountName());
            }
            if (rec.accountEmail() != null && !rec.accountEmail().isBlank()) {
                status.put("accountEmail", rec.accountEmail());
            }
            if (rec.accountSub() != null && !rec.accountSub().isBlank()) {
                status.put("sub", rec.accountSub());
            }
            if (rec.avatarUrl() != null && !rec.avatarUrl().isBlank()) {
                status.put("avatarUrl", rec.avatarUrl());
            }
            status.put("isTemporary", rec.temporary());
        }
        return status;
    }

    private static boolean isRecordConnected(CloudTokenStore.TokenRecord rec) {
        return rec != null && rec.isUsable(java.time.Instant.now());
    }

    private static String firstNonBlank(String primary, String fallback) {
        if (primary != null && !primary.isBlank()) return primary;
        return (fallback != null && !fallback.isBlank()) ? fallback : null;
    }

    private void validateExportBytes(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new DropboxApiClient.CloudApiException(400, "Cannot export an empty file.");
        }
        if (bytes.length > properties.getMaxFileBytes()) {
            throw new DropboxApiClient.CloudApiException(413, "File exceeds maximum upload limit.");
        }
    }

    private String sanitizeFolderPath(String path) {
        if (path == null || path.isBlank() || "/".equals(path.trim())) {
            return "";
        }
        String clean = path.trim().replace('\\', '/');
        if (!clean.startsWith("/")) clean = "/" + clean;
        if (clean.contains("..") || clean.matches(".*[\\x00-\\x1F].*")) {
            throw new DropboxApiClient.CloudApiException(400, "Invalid path.");
        }
        return clean.replaceAll("/+$", "");
    }

    private String sanitizeExportFolder(String folderPath) {
        String effective = (folderPath == null) ? properties.getDefaultExportFolder() : folderPath;
        return sanitizeFolderPath(effective);
    }

    private String sanitizeFileName(String rawName) {
        String fallback = "acklet-export-" + System.currentTimeMillis() + ".bin";
        if (rawName == null || rawName.isBlank()) {
            return fallback;
        }
        String leaf = rawName.trim().replace('\\', '/');
        if (leaf.contains("/")) {
            leaf = leaf.substring(leaf.lastIndexOf('/') + 1);
        }
        leaf = leaf.replaceAll("[\\x00-\\x1F<>:\"|?*]", "_").trim();
        if (leaf.isBlank() || ".".equals(leaf) || "..".equals(leaf)) {
            return fallback;
        }
        return leaf.length() > 180 ? leaf.substring(0, 180) : leaf;
    }

    private String generateCodeVerifier() {
        byte[] bytes = new byte[48];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String computeS256Challenge(String verifier) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }
}
