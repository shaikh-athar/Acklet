package com.code.acklet.cloud;

import java.util.UUID;

/**
 * Common abstraction implemented by Google Drive, Dropbox, OneDrive, and Local Device providers.
 */
public interface CloudStorageProvider {

    CloudProviderType getProvider();

    boolean isConfigured();

    CloudImportedFile importFile(
            String sessionId,
            UUID userId,
            String accountId,
            String fileIdOrPath,
            String fallbackName,
            String hintMimeType
    );
}
