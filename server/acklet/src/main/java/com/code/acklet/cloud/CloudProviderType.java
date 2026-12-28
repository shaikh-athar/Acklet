package com.code.acklet.cloud;

import java.util.Locale;

/**
 * Canonical file import source identifiers across Acklet cloud & local workflows.
 */
public enum CloudProviderType {
    GOOGLE("google", "Google Drive"),
    DROPBOX("dropbox", "Dropbox"),
    ONEDRIVE("onedrive", "Microsoft OneDrive"),
    LOCAL("local", "Local Device");

    private final String slug;
    private final String displayName;

    CloudProviderType(String slug, String displayName) {
        this.slug = slug;
        this.displayName = displayName;
    }

    public String slug() {
        return slug;
    }

    public String displayName() {
        return displayName;
    }

    public static CloudProviderType fromString(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new DropboxApiClient.CloudApiException(400, "UNSUPPORTED_PROVIDER", "Cloud provider is required.", null);
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        return switch (normalized) {
            case "google", "google_drive", "google-drive", "drive" -> GOOGLE;
            case "dropbox" -> DROPBOX;
            case "onedrive", "microsoft", "ms-onedrive" -> ONEDRIVE;
            case "local", "device" -> LOCAL;
            default -> throw new DropboxApiClient.CloudApiException(
                    400,
                    "UNSUPPORTED_PROVIDER",
                    "Unsupported cloud provider: " + raw,
                    null
            );
        };
    }
}
