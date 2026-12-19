package com.code.acklet.cloud;

import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

/**
 * Local device upload adapter exposing uploaded browser files in the common CloudImportedFile shape.
 */
@Component
public class LocalDeviceProvider implements CloudStorageProvider {

    @Override
    public CloudProviderType getProvider() {
        return CloudProviderType.LOCAL;
    }

    @Override
    public boolean isConfigured() {
        return true;
    }

    @Override
    public CloudImportedFile importFile(
            String sessionId,
            UUID userId,
            String accountId,
            String fileIdOrPath,
            String fallbackName,
            String hintMimeType
    ) {
        throw new DropboxApiClient.CloudApiException(400, "LOCAL_MULTIPART_REQUIRED",
                "Local device imports require an uploaded file payload.", null);
    }

    public CloudImportedFile wrapMultipart(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new DropboxApiClient.CloudApiException(400, "EMPTY_FILE", "Uploaded file is empty.", null);
        }
        String name = file.getOriginalFilename() != null ? file.getOriginalFilename() : "local-file";
        String mime = file.getContentType() != null ? file.getContentType() : "application/octet-stream";
        try {
            return new CloudImportedFile(
                    name,
                    mime,
                    file.getSize(),
                    CloudProviderType.LOCAL,
                    "device",
                    name,
                    file.getInputStream()
            );
        } catch (IOException e) {
            throw new DropboxApiClient.CloudApiException(400, "UNREADABLE_FILE", "Unable to read local file stream.", null);
        }
    }
}
