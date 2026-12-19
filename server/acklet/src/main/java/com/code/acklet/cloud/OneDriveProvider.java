package com.code.acklet.cloud;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Isolated Microsoft OneDrive provider backed by Microsoft Graph APIs.
 */
@Component
@RequiredArgsConstructor
public class OneDriveProvider implements CloudStorageProvider {

    private final CloudAccountManager accountManager;
    private final OneDriveApiClient oneDriveApiClient;

    @Override
    public CloudProviderType getProvider() {
        return CloudProviderType.ONEDRIVE;
    }

    @Override
    public boolean isConfigured() {
        return accountManager.isProviderConfigured(CloudProviderType.ONEDRIVE);
    }

    @Override
    public CloudImportedFile importFile(
            String sessionId,
            UUID userId,
            String accountId,
            String itemId,
            String fallbackName,
            String hintMimeType
    ) {
        return accountManager.executeWithAccountRefresh(
                sessionId, userId, CloudProviderType.ONEDRIVE, accountId,
                (account, token) -> {
                    OneDriveApiClient.StreamedOneDriveFile streamed =
                            oneDriveApiClient.streamDownloadFile(token, itemId, fallbackName, hintMimeType);
                    return new CloudImportedFile(
                            streamed.name(),
                            streamed.mimeType(),
                            streamed.contentLength(),
                            CloudProviderType.ONEDRIVE,
                            account.id(),
                            streamed.itemId(),
                            streamed.stream()
                    );
                }
        );
    }
}
