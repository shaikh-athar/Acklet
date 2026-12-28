package com.code.acklet.cloud;

import java.io.InputStream;

/**
 * Consistent streamed file representation returned by every Acklet import provider.
 */
public record CloudImportedFile(
        String fileName,
        String mimeType,
        long fileSize,
        CloudProviderType provider,
        String sourceAccountId,
        String originalFileId,
        InputStream stream
) {}
