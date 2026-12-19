package com.code.acklet.cloud;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Common file-import pipeline shared across Google Drive, Dropbox, OneDrive, and Local Device uploads.
 * Validates format, size limits, ownership, and permissions without persisting or duplicating cloud bytes.
 */
@Slf4j
@Service
public class CloudFileImportService {

    public record ImportItemSpec(String id, String fileName, String mimeType) {}

    public record ValidatedBatchSummary(
            List<CloudImportedFile> imported,
            List<FailedImportItem> failed
    ) {}

    public record FailedImportItem(
            String id,
            String fileName,
            String code,
            String message
    ) {}

    private final CloudStorageProperties properties;
    private final Map<CloudProviderType, CloudStorageProvider> providers = new EnumMap<>(CloudProviderType.class);

    public CloudFileImportService(CloudStorageProperties properties, List<CloudStorageProvider> providerList) {
        this.properties = properties;
        if (providerList != null) {
            for (CloudStorageProvider provider : providerList) {
                providers.put(provider.getProvider(), provider);
            }
        }
    }

    public CloudImportedFile importSingle(
            CloudProviderType providerType,
            String sessionId,
            UUID userId,
            String accountId,
            String fileIdOrPath,
            String fallbackName,
            String hintMimeType,
            Set<String> allowedExtensions,
            Set<String> allowedMimeTypes
    ) {
        CloudStorageProvider provider = providers.get(providerType);
        if (provider == null || !provider.isConfigured()) {
            throw new DropboxApiClient.CloudApiException(503, "PROVIDER_NOT_CONFIGURED",
                    providerType.displayName() + " integration is not configured.", null);
        }

        CloudImportedFile imported = provider.importFile(
                sessionId, userId, accountId, fileIdOrPath, fallbackName, hintMimeType
        );
        validateImportedMetadata(imported, allowedExtensions, allowedMimeTypes);
        return imported;
    }

    public ValidatedBatchSummary prepareBatch(
            CloudProviderType providerType,
            String sessionId,
            UUID userId,
            String accountId,
            List<ImportItemSpec> items,
            Set<String> allowedExtensions,
            Set<String> allowedMimeTypes
    ) {
        if (items == null || items.isEmpty()) {
            throw new DropboxApiClient.CloudApiException(400, "NO_FILES_SELECTED", "At least one file must be selected.", null);
        }
        List<CloudImportedFile> imported = new ArrayList<>();
        List<FailedImportItem> failed = new ArrayList<>();

        for (ImportItemSpec item : items) {
            if (item == null || item.id() == null || item.id().isBlank()) {
                failed.add(new FailedImportItem("", item != null ? item.fileName() : "", "INVALID_FILE_ID", "Missing file identifier."));
                continue;
            }
            try {
                CloudImportedFile file = importSingle(
                        providerType,
                        sessionId,
                        userId,
                        accountId,
                        item.id(),
                        item.fileName(),
                        item.mimeType(),
                        allowedExtensions,
                        allowedMimeTypes
                );
                imported.add(file);
            } catch (DropboxApiClient.UnauthorizedTokenException unauth) {
                closeQuietly(imported);
                throw unauth;
            } catch (DropboxApiClient.CloudApiException ex) {
                failed.add(new FailedImportItem(item.id(), safeName(item.fileName()), ex.getErrorCode(), ex.getMessage()));
            } catch (Exception ex) {
                failed.add(new FailedImportItem(item.id(), safeName(item.fileName()), "IMPORT_FAILED", "Failed to import file."));
            }
        }
        return new ValidatedBatchSummary(imported, failed);
    }

    public void validateImportedMetadata(
            CloudImportedFile file,
            Set<String> allowedExtensions,
            Set<String> allowedMimeTypes
    ) {
        if (file == null || file.stream() == null) {
            throw new DropboxApiClient.CloudApiException(502, "EMPTY_STREAM", "File stream is empty.", null);
        }
        if (file.fileSize() > properties.getMaxFileBytes()) {
            closeStream(file);
            throw new DropboxApiClient.CloudApiException(413, "FILE_TOO_LARGE",
                    file.fileName() + " exceeds maximum transfer limit.", null);
        }
        if (!matchesAllowedFormat(file.fileName(), file.mimeType(), allowedExtensions, allowedMimeTypes)) {
            closeStream(file);
            throw new DropboxApiClient.CloudApiException(415, "UNSUPPORTED_FORMAT",
                    file.fileName() + " is not an accepted file format.", null);
        }
    }

    public static boolean matchesAllowedFormat(
            String fileName,
            String mimeType,
            Set<String> allowedExtensions,
            Set<String> allowedMimeTypes
    ) {
        boolean hasExtFilter = allowedExtensions != null && !allowedExtensions.isEmpty();
        boolean hasMimeFilter = allowedMimeTypes != null && !allowedMimeTypes.isEmpty();
        if (!hasExtFilter && !hasMimeFilter) {
            return true;
        }
        String ext = extractExtension(fileName);
        if (hasExtFilter && !ext.isEmpty()) {
            for (String allowed : allowedExtensions) {
                String clean = allowed.replace(".", "").trim().toLowerCase(Locale.ROOT);
                if (clean.equals(ext)) return true;
            }
        }
        if (hasMimeFilter && mimeType != null && !mimeType.isBlank()) {
            String lowerMime = mimeType.toLowerCase(Locale.ROOT);
            for (String allowed : allowedMimeTypes) {
                String target = allowed.trim().toLowerCase(Locale.ROOT);
                if (target.endsWith("/*")) {
                    String prefix = target.substring(0, target.length() - 1);
                    if (lowerMime.startsWith(prefix)) return true;
                } else if (target.equals(lowerMime)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static String extractExtension(String fileName) {
        if (fileName == null) return "";
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) return "";
        return fileName.substring(dot + 1).trim().toLowerCase(Locale.ROOT);
    }

    private static String safeName(String name) {
        return name != null ? name : "";
    }

    private static void closeStream(CloudImportedFile file) {
        try {
            if (file.stream() != null) file.stream().close();
        } catch (Exception ignored) {}
    }

    private static void closeQuietly(List<CloudImportedFile> files) {
        for (CloudImportedFile f : files) closeStream(f);
    }
}
