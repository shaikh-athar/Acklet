package com.code.acklet.cloud;

import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Dropbox provider preserving existing PKCE/AES-256-GCM flow with multi-account isolation.
 */
@Component
@RequiredArgsConstructor
public class DropboxProvider implements CloudStorageProvider {

    private final CloudAccountManager accountManager;
    private final DropboxApiClient dropboxApiClient;

    @Override
    public CloudProviderType getProvider() {
        return CloudProviderType.DROPBOX;
    }

    @Override
    public boolean isConfigured() {
        return accountManager.isProviderConfigured(CloudProviderType.DROPBOX);
    }

    @Override
    public CloudImportedFile importFile(
            String sessionId,
            UUID userId,
            String accountId,
            String path,
            String fallbackName,
            String hintMimeType
    ) {
        String safePath = sanitizeDropboxPath(path);
        return accountManager.executeWithAccountRefresh(
                sessionId, userId, CloudProviderType.DROPBOX, accountId,
                (account, token) -> {
                    DropboxApiClient.StreamedDropboxFile streamed = dropboxApiClient.streamDownloadFile(token, safePath);
                    String resolvedName = (streamed.name() != null && !streamed.name().isBlank())
                            ? streamed.name()
                            : (fallbackName != null ? fallbackName : "dropbox-file");
                    String mime = (hintMimeType != null && !hintMimeType.isBlank())
                            ? hintMimeType
                            : MediaTypeFactory.getMediaType(resolvedName)
                                    .map(MediaType::toString)
                                    .orElse("application/octet-stream");
                    return new CloudImportedFile(
                            resolvedName,
                            mime,
                            streamed.size(),
                            CloudProviderType.DROPBOX,
                            account.id(),
                            !streamed.id().isBlank() ? streamed.id() : streamed.pathDisplay(),
                            streamed.stream()
                    );
                }
        );
    }

    static String sanitizeDropboxPath(String path) {
        if (path == null || path.isBlank()) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_PATH", "Dropbox file path is required.", null);
        }
        String clean = path.trim().replace('\\', '/');
        if (clean.contains("..") || clean.matches(".*[\\x00-\\x1F].*")) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_PATH", "Invalid Dropbox file path.", null);
        }
        if (!clean.startsWith("id:") && !clean.startsWith("/")) {
            clean = "/" + clean;
        }
        return clean;
    }
}
