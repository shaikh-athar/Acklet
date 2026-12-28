package com.code.acklet.cloud;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.util.List;

/**
 * Configuration properties for shared cloud storage integrations (Google Drive, Dropbox, Microsoft OneDrive).
 */
@Data
@Configuration
@ConfigurationProperties(prefix = "app.cloud")
public class CloudStorageProperties {

    private int sessionTtlDays = 30;
    private String encryptionKey = "";
    private long maxFileBytes = 157_286_400L; // 150 MB (Dropbox single-upload / safe transfer ceiling)
    private String defaultExportFolder = "/Acklet Exports";
    private List<String> allowedFrontendOrigins = List.of(
            "https://tools.acklet.com",
            "https://acklet.com",
            "http://tools.localhost:4200",
            "http://localhost:4200",
            "http://tools.localhost:3000",
            "http://localhost:3000"
    );

    private DropboxProperties dropbox = new DropboxProperties();
    private GoogleProperties google = new GoogleProperties();
    private OneDriveProperties onedrive = new OneDriveProperties();

    @Data
    public static class DropboxProperties {
        private String appKey = "";
        private String appSecret = "";
        private String redirectUri = "http://localhost:8080/api/v1/cloud/dropbox/callback";
        private String authBaseUrl = "https://www.dropbox.com/oauth2/authorize";
        private String tokenUrl = "https://api.dropboxapi.com/oauth2/token";
        private String revokeUrl = "https://api.dropboxapi.com/2/auth/token/revoke";
        private String apiBaseUrl = "https://api.dropboxapi.com";
        private String contentBaseUrl = "https://content.dropboxapi.com";

        public boolean isConfigured() {
            return appKey != null && !appKey.isBlank()
                    && appSecret != null && !appSecret.isBlank();
        }
    }

    @Data
    public static class GoogleProperties {
        private String clientId = "";
        private String clientSecret = "";
        private String pickerApiKey = "";
        private String appId = "";
        private String redirectUri = "http://localhost:8080/api/v1/cloud/google/callback";
        private String authBaseUrl = "https://accounts.google.com/o/oauth2/v2/auth";
        private String tokenUrl = "https://oauth2.googleapis.com/token";
        private String revokeUrl = "https://oauth2.googleapis.com/revoke";
        private String userInfoUrl = "https://www.googleapis.com/oauth2/v2/userinfo";
        private String driveApiBaseUrl = "https://www.googleapis.com";

        public boolean isConfigured() {
            return clientId != null && !clientId.isBlank()
                    && clientSecret != null && !clientSecret.isBlank();
        }

        public boolean isPickerConfigured() {
            return isConfigured() && pickerApiKey != null && !pickerApiKey.isBlank();
        }

        public String resolveAppId() {
            if (appId != null && !appId.isBlank()) {
                return appId.trim();
            }
            if (clientId != null && clientId.contains("-")) {
                return clientId.substring(0, clientId.indexOf('-')).trim();
            }
            return "";
        }
    }

    @Data
    public static class OneDriveProperties {
        private String clientId = "";
        private String clientSecret = "";
        private String tenant = "common";
        private String redirectUri = "http://localhost:8080/api/v1/cloud/onedrive/callback";
        private String authBaseUrl = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
        private String tokenUrl = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
        private String graphBaseUrl = "https://graph.microsoft.com/v1.0";
        private String scopes = "openid profile email User.Read Files.Read offline_access";

        public boolean isConfigured() {
            return clientId != null && !clientId.isBlank()
                    && clientSecret != null && !clientSecret.isBlank();
        }
    }
}
