package com.code.acklet.cloud;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Google Drive provider backing official Google Picker selection with backend stream/export download.
 */
@Component
@RequiredArgsConstructor
public class GoogleDriveProvider implements CloudStorageProvider {

    private final CloudAccountManager accountManager;
    private final GoogleDriveApiClient googleDriveApiClient;

    @Override
    public CloudProviderType getProvider() {
        return CloudProviderType.GOOGLE;
    }

    @Override
    public boolean isConfigured() {
        return accountManager.isProviderConfigured(CloudProviderType.GOOGLE);
    }

    @Override
    public CloudImportedFile importFile(
            String sessionId,
            UUID userId,
            String accountId,
            String fileId,
            String fallbackName,
            String hintMimeType
    ) {
        if (fileId == null || fileId.isBlank() || fileId.contains("/") || fileId.contains("..")) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_FILE_ID", "Invalid Google Drive fileId.", null);
        }
        String cleanId = fileId.trim();
        return accountManager.executeWithAccountRefresh(
                sessionId, userId, CloudProviderType.GOOGLE, accountId,
                (account, token) -> {
                    GoogleDriveApiClient.StreamedDriveFile streamed =
                            googleDriveApiClient.streamDownloadFile(token, cleanId, fallbackName, hintMimeType);
                    return new CloudImportedFile(
                            streamed.name(),
                            streamed.mimeType(),
                            streamed.contentLength(),
                            CloudProviderType.GOOGLE,
                            account.id(),
                            streamed.fileId(),
                            streamed.stream()
                    );
                }
        );
    }
}
