package com.code.acklet.converter.platform;

import com.code.acklet.converter.ConverterProperties;
import com.code.acklet.converter.FileConverterJobService;
import com.code.acklet.converter.FileJobItem;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Orchestrates OAuth 2.0 authorization and real uploads to Google Drive (drive.file)
 * and Microsoft OneDrive (Microsoft Graph) to open converted files online.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlatformOpenService {

    public static final String FAILURE_MESSAGE = "We couldn't open this file on that service. You can still download it.";
    private static final String GOOGLE_DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private static final String MS_GRAPH_FILES_SCOPE = "Files.ReadWrite";

    private final ConverterProperties properties;
    private final PlatformTokenStore tokenStore;
    private final FileConverterJobService jobService;
    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public record OpenResult(boolean needsAuth, String authUrl, String url, String outputSha256, String fileName, long sizeBytes) {}

    public Map<String, Map<String, Boolean>> getStatus(String sessionId) {
        var platforms = properties.getPlatforms();
        boolean googleConfigured = platforms != null && platforms.getGoogle() != null && platforms.getGoogle().isConfigured();
        boolean msConfigured = platforms != null && platforms.getMicrosoft() != null && platforms.getMicrosoft().isConfigured();

        Map<String, Map<String, Boolean>> status = new LinkedHashMap<>();
        status.put("google", Map.of(
                "configured", googleConfigured,
                "connected", googleConfigured && tokenStore.hasValidToken(sessionId, "google")
        ));
        status.put("microsoft", Map.of(
                "configured", msConfigured,
                "connected", msConfigured && tokenStore.hasValidToken(sessionId, "microsoft")
        ));
        return status;
    }

    public boolean isPlatformConfigured(String platform) {
        var platforms = properties.getPlatforms();
        if (platforms == null) return false;
        if ("google".equalsIgnoreCase(platform)) {
            return platforms.getGoogle() != null && platforms.getGoogle().isConfigured();
        }
        if ("microsoft".equalsIgnoreCase(platform)) {
            return platforms.getMicrosoft() != null && platforms.getMicrosoft().isConfigured();
        }
        return false;
    }

    public String buildAuthorizationUrl(String platform, String sessionId) {
        if ("google".equalsIgnoreCase(platform)) {
            var g = properties.getPlatforms().getGoogle();
            if (!g.isConfigured()) {
                throw new PlatformOpenException("Setup needed.");
            }
            String state = tokenStore.createState(sessionId, "google");
            return g.getAuthBaseUrl()
                    + "?client_id=" + urlEncode(g.getClientId())
                    + "&redirect_uri=" + urlEncode(g.getRedirectUri())
                    + "&response_type=code"
                    + "&scope=" + urlEncode(GOOGLE_DRIVE_FILE_SCOPE)
                    + "&access_type=online"
                    + "&prompt=consent"
                    + "&state=" + urlEncode(state);
        }
        if ("microsoft".equalsIgnoreCase(platform)) {
            var m = properties.getPlatforms().getMicrosoft();
            if (!m.isConfigured()) {
                throw new PlatformOpenException("Setup needed.");
            }
            String state = tokenStore.createState(sessionId, "microsoft");
            String tenant = (m.getTenantId() != null && !m.getTenantId().isBlank()) ? m.getTenantId() : "common";
            return trimSlash(m.getAuthBaseUrl()) + "/" + urlEncode(tenant) + "/oauth2/v2.0/authorize"
                    + "?client_id=" + urlEncode(m.getClientId())
                    + "&redirect_uri=" + urlEncode(m.getRedirectUri())
                    + "&response_type=code"
                    + "&scope=" + urlEncode(MS_GRAPH_FILES_SCOPE)
                    + "&prompt=consent"
                    + "&state=" + urlEncode(state);
        }
        throw new PlatformOpenException("Unsupported platform.");
    }

    public String handleOAuthCallback(String platform, String code, String state) {
        PlatformTokenStore.OAuthState verifiedState = tokenStore.consumeState(state, platform);
        if (verifiedState == null || code == null || code.isBlank()) {
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }

        try {
            String tokenUrl;
            String formBody;
            if ("google".equalsIgnoreCase(platform)) {
                var g = properties.getPlatforms().getGoogle();
                tokenUrl = g.getTokenUrl();
                formBody = "code=" + urlEncode(code)
                        + "&client_id=" + urlEncode(g.getClientId())
                        + "&client_secret=" + urlEncode(g.getClientSecret())
                        + "&redirect_uri=" + urlEncode(g.getRedirectUri())
                        + "&grant_type=authorization_code";
            } else if ("microsoft".equalsIgnoreCase(platform)) {
                var m = properties.getPlatforms().getMicrosoft();
                String tenant = (m.getTenantId() != null && !m.getTenantId().isBlank()) ? m.getTenantId() : "common";
                tokenUrl = trimSlash(m.getAuthBaseUrl()) + "/" + urlEncode(tenant) + "/oauth2/v2.0/token";
                formBody = "code=" + urlEncode(code)
                        + "&client_id=" + urlEncode(m.getClientId())
                        + "&client_secret=" + urlEncode(m.getClientSecret())
                        + "&redirect_uri=" + urlEncode(m.getRedirectUri())
                        + "&scope=" + urlEncode(MS_GRAPH_FILES_SCOPE)
                        + "&grant_type=authorization_code";
            } else {
                throw new PlatformOpenException("Unsupported platform.");
            }

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(tokenUrl))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(formBody, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("OAuth token exchange failed for platform {} with HTTP status {}", platform, resp.statusCode());
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }

            JsonNode json = objectMapper.readTree(resp.body());
            String accessToken = json.path("access_token").asText("");
            long expiresIn = json.path("expires_in").asLong(3600);
            if (accessToken.isBlank()) {
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }

            tokenStore.storeToken(verifiedState.sessionId(), platform, accessToken, expiresIn);
            return verifiedState.sessionId();
        } catch (PlatformOpenException e) {
            throw e;
        } catch (Exception e) {
            log.warn("OAuth callback exchange error for platform {}", platform);
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }
    }

    public OpenResult openConvertedFile(String platform, String sessionId, String jobId, String fileId, String app, boolean consentAccepted) {
        if (!consentAccepted) {
            throw new PlatformOpenException("Please accept consent before uploading.");
        }
        if (!isPlatformConfigured(platform)) {
            throw new PlatformOpenException("Setup needed.");
        }

        String accessToken = tokenStore.getAccessToken(sessionId, platform);
        if (accessToken == null || accessToken.isBlank()) {
            return new OpenResult(true, buildAuthorizationUrl(platform, sessionId), null, null, null, 0L);
        }

        Resource resource = jobService.getConvertedFile(jobId, fileId);
        FileJobItem fileItem = jobService.getFileItem(jobId, fileId);
        String displayName = resolveCleanFilename(fileItem, resource);
        String targetFormat = fileItem != null && fileItem.getTargetFormat() != null
                ? fileItem.getTargetFormat().toLowerCase().trim()
                : extractExtension(displayName);

        byte[] fileBytes;
        try (InputStream is = resource.getInputStream()) {
            fileBytes = is.readAllBytes();
        } catch (Exception e) {
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }

        String actualSha256 = sha256Hex(fileBytes);
        if (fileItem != null && fileItem.getOutputSha256() != null && !fileItem.getOutputSha256().isBlank()
                && !fileItem.getOutputSha256().equalsIgnoreCase(actualSha256)) {
            log.warn("Converted output checksum mismatch before platform upload for job {}", jobId);
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }

        if ("google".equalsIgnoreCase(platform)) {
            String webViewLink = uploadToGoogleDrive(accessToken, displayName, targetFormat, app, fileBytes);
            return new OpenResult(false, null, webViewLink, actualSha256, displayName, fileBytes.length);
        }
        if ("microsoft".equalsIgnoreCase(platform)) {
            String webUrl = uploadToOneDrive(accessToken, displayName, targetFormat, fileBytes);
            return new OpenResult(false, null, webUrl, actualSha256, displayName, fileBytes.length);
        }
        throw new PlatformOpenException("Unsupported platform.");
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(bytes));
        } catch (Exception e) {
            return "";
        }
    }

    private String uploadToGoogleDrive(String accessToken, String filename, String targetFormat, String app, byte[] content) {
        try {
            var g = properties.getPlatforms().getGoogle();
            boolean isRawDriveSave = "gdrive".equalsIgnoreCase(app);
            String sourceMime = resolveSourceMime(targetFormat);
            String googleTargetMime = isRawDriveSave ? sourceMime : resolveGoogleTargetMime(app, targetFormat);
            String driveFileName = isRawDriveSave ? filename : stripExtension(filename);
            String boundary = "acklet_boundary_" + UUID.randomUUID().toString().replace("-", "");

            Map<String, String> metadataMap = new LinkedHashMap<>();
            metadataMap.put("name", driveFileName);
            metadataMap.put("mimeType", googleTargetMime);
            String metadataJson = objectMapper.writeValueAsString(metadataMap);

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            baos.write(("--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(metadataJson.getBytes(StandardCharsets.UTF_8));
            baos.write(("\r\n--" + boundary + "\r\nContent-Type: " + sourceMime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(content);
            baos.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

            String uploadUrl = trimSlash(g.getDriveApiBaseUrl()) + "/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink";
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(uploadUrl))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Content-Type", "multipart/related; boundary=" + boundary)
                    .timeout(Duration.ofSeconds(45))
                    .POST(HttpRequest.BodyPublishers.ofByteArray(baos.toByteArray()))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("Google Drive upload failed with HTTP status {}", resp.statusCode());
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }
            JsonNode node = objectMapper.readTree(resp.body());
            String link = node.path("webViewLink").asText("");
            if (link.isBlank()) {
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }
            return link;
        } catch (PlatformOpenException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Google Drive upload failed");
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }
    }

    private String uploadToOneDrive(String accessToken, String filename, String targetFormat, byte[] content) {
        try {
            var m = properties.getPlatforms().getMicrosoft();
            String safePathName = filename.replaceAll("[^a-zA-Z0-9._-]", "_");
            String sourceMime = resolveSourceMime(targetFormat);
            String uploadUrl = trimSlash(m.getGraphApiBaseUrl())
                    + "/me/drive/root:/Acklet/" + urlEncode(safePathName).replace("+", "%20")
                    + ":/content?@microsoft.graph.conflictBehavior=rename";

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(uploadUrl))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Content-Type", sourceMime)
                    .timeout(Duration.ofSeconds(45))
                    .PUT(HttpRequest.BodyPublishers.ofByteArray(content))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("OneDrive upload failed with HTTP status {}", resp.statusCode());
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }
            JsonNode node = objectMapper.readTree(resp.body());
            String webUrl = node.path("webUrl").asText("");
            if (webUrl.isBlank()) {
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }
            return webUrl;
        } catch (PlatformOpenException e) {
            throw e;
        } catch (Exception e) {
            log.warn("OneDrive upload failed");
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }
    }

    static String resolveGoogleTargetMime(String app, String targetFormat) {
        if ("gsheets".equalsIgnoreCase(app) || "xlsx".equals(targetFormat) || "xls".equals(targetFormat) || "ods".equals(targetFormat) || "csv".equals(targetFormat)) {
            return "application/vnd.google-apps.spreadsheet";
        }
        if ("gslides".equalsIgnoreCase(app) || "pptx".equals(targetFormat) || "ppt".equals(targetFormat) || "odp".equals(targetFormat)) {
            return "application/vnd.google-apps.presentation";
        }
        return "application/vnd.google-apps.document";
    }

    static String resolveSourceMime(String targetFormat) {
        if (targetFormat == null) return "application/octet-stream";
        return switch (targetFormat.toLowerCase().trim()) {
            case "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "doc" -> "application/msword";
            case "odt" -> "application/vnd.oasis.opendocument.text";
            case "rtf" -> "application/rtf";
            case "pdf" -> "application/pdf";
            case "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            case "xls" -> "application/vnd.ms-excel";
            case "ods" -> "application/vnd.oasis.opendocument.spreadsheet";
            case "csv" -> "text/csv";
            case "tsv" -> "text/tab-separated-values";
            case "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation";
            case "ppt" -> "application/vnd.ms-powerpoint";
            case "odp" -> "application/vnd.oasis.opendocument.presentation";
            case "txt" -> "text/plain";
            case "md", "markdown" -> "text/markdown";
            case "html", "htm" -> "text/html";
            case "json" -> "application/json";
            case "xml" -> "application/xml";
            case "yaml", "yml" -> "application/x-yaml";
            case "png" -> "image/png";
            case "jpg", "jpeg" -> "image/jpeg";
            case "webp" -> "image/webp";
            case "gif" -> "image/gif";
            case "svg" -> "image/svg+xml";
            case "zip" -> "application/zip";
            case "epub" -> "application/epub+zip";
            case "srt", "vtt" -> "text/plain";
            default -> "application/octet-stream";
        };
    }

    private String resolveCleanFilename(FileJobItem item, Resource resource) {
        if (item != null && item.getSanitizedFileName() != null && !item.getSanitizedFileName().isBlank()) {
            return item.getSanitizedFileName().replaceFirst("^(out|in)-[a-zA-Z0-9]+-", "");
        }
        if (resource != null && resource.getFilename() != null) {
            return resource.getFilename().replaceFirst("^(out|in)-[a-zA-Z0-9]+-", "");
        }
        return "converted-document";
    }

    private String stripExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        return idx > 0 ? filename.substring(0, idx) : filename;
    }

    private String extractExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        return idx > 0 && idx < filename.length() - 1 ? filename.substring(idx + 1).toLowerCase() : "";
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }

    private static String trimSlash(String url) {
        if (url == null) return "";
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    public static class PlatformOpenException extends RuntimeException {
        public PlatformOpenException(String message) {
            super(message);
        }
    }
}
