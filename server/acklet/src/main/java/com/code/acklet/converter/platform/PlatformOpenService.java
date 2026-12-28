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
 * to open converted files online in Google Docs, Sheets, and Slides.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlatformOpenService {

    public static final String FAILURE_MESSAGE = "We couldn't open this file on that service. You can still download it.";
    private static final String GOOGLE_DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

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

        Map<String, Map<String, Boolean>> status = new LinkedHashMap<>();
        status.put("google", Map.of(
                "configured", googleConfigured,
                "connected", googleConfigured && tokenStore.hasValidToken(sessionId, "google")
        ));
        return status;
    }

    public boolean isPlatformConfigured(String platform) {
        var platforms = properties.getPlatforms();
        if (platforms == null) return false;
        if ("google".equalsIgnoreCase(platform)) {
            return platforms.getGoogle() != null && platforms.getGoogle().isConfigured();
        }
        return false;
    }

    public Duration getSessionCookieTtl() {
        return tokenStore.getSessionTtl();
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
                    + "&access_type=offline"
                    + "&prompt=consent"
                    + "&include_granted_scopes=true"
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
            String refreshToken = json.path("refresh_token").asText("");
            long expiresIn = json.path("expires_in").asLong(3600);
            if (accessToken.isBlank()) {
                throw new PlatformOpenException(FAILURE_MESSAGE);
            }

            tokenStore.storeToken(verifiedState.sessionId(), platform, accessToken, expiresIn, refreshToken);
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

        String accessToken = resolveUsableAccessToken(platform, sessionId);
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

        return uploadWithTokenRetry(platform, sessionId, displayName, targetFormat, app, fileBytes, actualSha256);
    }

    /**
     * Uploads caller-provided output bytes (e.g. translated browser-cached files) directly
     * to Google Drive and converts them to Google Docs/Sheets/Slides using the shared OAuth session.
     */
    public OpenResult openUploadedBytes(
            String platform,
            String sessionId,
            String app,
            String filename,
            String targetFormat,
            byte[] fileBytes,
            boolean consentAccepted
    ) {
        if (!consentAccepted) {
            throw new PlatformOpenException("Please accept consent before uploading.");
        }
        if (!isPlatformConfigured(platform)) {
            throw new PlatformOpenException("Setup needed.");
        }
        if (fileBytes == null || fileBytes.length == 0) {
            throw new PlatformOpenException("Uploaded file is empty.");
        }
        if (fileBytes.length > 26_214_400) {
            throw new PlatformOpenException("File exceeds the 25 MB online preview limit.");
        }

        String accessToken = resolveUsableAccessToken(platform, sessionId);
        if (accessToken == null || accessToken.isBlank()) {
            return new OpenResult(true, buildAuthorizationUrl(platform, sessionId), null, null, null, 0L);
        }

        String displayName = (filename == null || filename.isBlank())
                ? "translated-document"
                : filename.replaceAll("[\\\\/\\r\\n\\t]+", "_").trim();
        String resolvedFormat = (targetFormat != null && !targetFormat.isBlank())
                ? targetFormat.toLowerCase().trim()
                : extractExtension(displayName);
        String actualSha256 = sha256Hex(fileBytes);
        return uploadWithTokenRetry(platform, sessionId, displayName, resolvedFormat, app, fileBytes, actualSha256);
    }

    private OpenResult uploadWithTokenRetry(
            String platform,
            String sessionId,
            String displayName,
            String targetFormat,
            String app,
            byte[] fileBytes,
            String actualSha256
    ) {
        String accessToken = resolveUsableAccessToken(platform, sessionId);
        if (accessToken == null || accessToken.isBlank()) {
            return new OpenResult(true, buildAuthorizationUrl(platform, sessionId), null, null, null, 0L);
        }
        try {
            if ("google".equalsIgnoreCase(platform)) {
                String webViewLink = uploadToGoogleDrive(accessToken, displayName, targetFormat, app, fileBytes);
                return new OpenResult(false, null, webViewLink, actualSha256, displayName, fileBytes.length);
            }
        } catch (UnauthorizedPlatformTokenException unauth) {
            // Token revoked or expired slightly ahead of local expiry — attempt silent refresh once before re-auth
            String refreshed = forceSilentRefresh(platform, sessionId);
            if (refreshed != null && !refreshed.isBlank()) {
                if ("google".equalsIgnoreCase(platform)) {
                    String webViewLink = uploadToGoogleDrive(refreshed, displayName, targetFormat, app, fileBytes);
                    return new OpenResult(false, null, webViewLink, actualSha256, displayName, fileBytes.length);
                }
            }
            tokenStore.clearToken(sessionId, platform);
            return new OpenResult(true, buildAuthorizationUrl(platform, sessionId), null, null, null, 0L);
        }
        throw new PlatformOpenException("Unsupported platform.");
    }

    private String resolveUsableAccessToken(String platform, String sessionId) {
        PlatformTokenStore.TokenRecord rec = tokenStore.getTokenRecord(sessionId, platform);
        if (rec == null) return null;
        if (rec.isAccessTokenUsable(java.time.Instant.now())) {
            return rec.accessToken();
        }
        if (rec.hasRefreshToken()) {
            return forceSilentRefresh(platform, sessionId);
        }
        // Preserve tokens just inside the last 30s window if no refresh token exists
        if (rec.expiresAt() != null && rec.expiresAt().isAfter(java.time.Instant.now())) {
            return rec.accessToken();
        }
        return null;
    }

    private String forceSilentRefresh(String platform, String sessionId) {
        PlatformTokenStore.TokenRecord rec = tokenStore.getTokenRecord(sessionId, platform);
        if (rec == null || !rec.hasRefreshToken()) {
            return null;
        }
        try {
            String tokenUrl;
            String formBody;
            if ("google".equalsIgnoreCase(platform)) {
                var g = properties.getPlatforms().getGoogle();
                tokenUrl = g.getTokenUrl();
                formBody = "client_id=" + urlEncode(g.getClientId())
                        + "&client_secret=" + urlEncode(g.getClientSecret())
                        + "&refresh_token=" + urlEncode(rec.refreshToken())
                        + "&grant_type=refresh_token";
            } else {
                return null;
            }

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(tokenUrl))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(formBody, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("Silent OAuth token refresh rejected for platform {} with HTTP status {}", platform, resp.statusCode());
                tokenStore.clearToken(sessionId, platform);
                return null;
            }
            JsonNode json = objectMapper.readTree(resp.body());
            String newAccess = json.path("access_token").asText("");
            String newRefresh = json.path("refresh_token").asText("");
            long expiresIn = json.path("expires_in").asLong(3600);
            if (newAccess.isBlank()) {
                return null;
            }
            tokenStore.storeToken(sessionId, platform, newAccess, expiresIn, newRefresh);
            return newAccess;
        } catch (Exception e) {
            log.warn("Silent OAuth refresh failed for platform {}", platform);
            return null;
        }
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
            String cleanTargetFormat = targetFormat;
            byte[] uploadBytes = content;
            if (!isRawDriveSave && ("csv".equals(cleanTargetFormat) || "tsv".equals(cleanTargetFormat))) {
                char delim = "tsv".equals(cleanTargetFormat) ? '\t' : ',';
                boolean isZip = uploadBytes.length >= 4 && uploadBytes[0] == 0x50 && uploadBytes[1] == 0x4B
                        && uploadBytes[2] == 0x03 && uploadBytes[3] == 0x04;
                byte[] rebuiltXlsx = isZip
                        ? com.code.acklet.converter.engine.sheet.SpreadsheetWriter
                                .buildXlsxBytesFromDelimitedZip(uploadBytes, delim)
                        : ("gsheets".equalsIgnoreCase(app)
                                ? com.code.acklet.converter.engine.sheet.SpreadsheetWriter
                                        .buildXlsxBytesFromDelimited(uploadBytes, stripExtension(filename), delim)
                                : null);
                if (rebuiltXlsx != null && rebuiltXlsx.length > 0) {
                    uploadBytes = rebuiltXlsx;
                    cleanTargetFormat = "xlsx";
                }
            } else if (!isRawDriveSave && "gsheets".equalsIgnoreCase(app)
                    && ("ods".equals(cleanTargetFormat) || "xls".equals(cleanTargetFormat))) {
                byte[] rebuiltXlsx = buildXlsxBytesFromSpreadsheet(uploadBytes, cleanTargetFormat);
                if (rebuiltXlsx != null && rebuiltXlsx.length > 0) {
                    uploadBytes = rebuiltXlsx;
                    cleanTargetFormat = "xlsx";
                }
            }
            String sourceMime = resolveSourceMime(cleanTargetFormat);
            String googleTargetMime = isRawDriveSave ? sourceMime : resolveGoogleTargetMime(app, cleanTargetFormat);
            String driveFileName = isRawDriveSave ? filename : stripExtension(filename);
            String boundary = "acklet_boundary_" + UUID.randomUUID().toString().replace("-", "");

            String folderId = resolveOrCreateGoogleDriveFolder(g.getDriveApiBaseUrl(), accessToken, "Acklet");
            Map<String, Object> metadataMap = new LinkedHashMap<>();
            metadataMap.put("name", driveFileName);
            metadataMap.put("mimeType", googleTargetMime);
            if (folderId != null && !folderId.isBlank()) {
                metadataMap.put("parents", java.util.List.of(folderId));
            }
            String metadataJson = objectMapper.writeValueAsString(metadataMap);

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            baos.write(("--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(metadataJson.getBytes(StandardCharsets.UTF_8));
            baos.write(("\r\n--" + boundary + "\r\nContent-Type: " + sourceMime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(uploadBytes);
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
            if (resp.statusCode() == 401) {
                throw new UnauthorizedPlatformTokenException();
            }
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
        } catch (UnauthorizedPlatformTokenException e) {
            throw e;
        } catch (PlatformOpenException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Google Drive upload failed");
            throw new PlatformOpenException(FAILURE_MESSAGE);
        }
    }

    private String resolveOrCreateGoogleDriveFolder(String driveApiBaseUrl, String accessToken, String folderName) {
        try {
            String base = trimSlash(driveApiBaseUrl);
            String query = "name='" + folderName.replace("'", "\\'") + "' and mimeType='application/vnd.google-apps.folder' and trashed=false";
            String listUrl = base + "/drive/v3/files?q=" + urlEncode(query) + "&fields=files(id)&pageSize=1";
            HttpRequest listReq = HttpRequest.newBuilder()
                    .uri(URI.create(listUrl))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(15))
                    .GET()
                    .build();
            HttpResponse<String> listResp = httpClient.send(listReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (listResp.statusCode() == 401) {
                throw new UnauthorizedPlatformTokenException();
            }
            if (listResp.statusCode() >= 200 && listResp.statusCode() < 300) {
                JsonNode files = objectMapper.readTree(listResp.body()).path("files");
                if (files.isArray() && !files.isEmpty()) {
                    String existingId = files.get(0).path("id").asText("");
                    if (!existingId.isBlank()) return existingId;
                }
                Map<String, String> folderMeta = new LinkedHashMap<>();
                folderMeta.put("name", folderName);
                folderMeta.put("mimeType", "application/vnd.google-apps.folder");
                HttpRequest createReq = HttpRequest.newBuilder()
                        .uri(URI.create(base + "/drive/v3/files?fields=id"))
                        .header("Authorization", "Bearer " + accessToken)
                        .header("Content-Type", "application/json; charset=UTF-8")
                        .timeout(Duration.ofSeconds(15))
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(folderMeta), StandardCharsets.UTF_8))
                        .build();
                HttpResponse<String> createResp = httpClient.send(createReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (createResp.statusCode() == 401) {
                    throw new UnauthorizedPlatformTokenException();
                }
                if (createResp.statusCode() >= 200 && createResp.statusCode() < 300) {
                    String createdId = objectMapper.readTree(createResp.body()).path("id").asText("");
                    if (!createdId.isBlank()) return createdId;
                }
            }
        } catch (UnauthorizedPlatformTokenException e) {
            throw e;
        } catch (Exception ignored) {}
        return null;
    }

    static String resolveGoogleTargetMime(String app, String targetFormat) {
        if ("gsheets".equalsIgnoreCase(app) || "xlsx".equals(targetFormat) || "xls".equals(targetFormat) || "ods".equals(targetFormat) || "csv".equals(targetFormat) || "tsv".equals(targetFormat)) {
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
            case "geojson" -> "application/geo+json";
            case "ics" -> "text/calendar";
            case "vcf" -> "text/vcard";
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

    private static byte[] buildXlsxBytesFromSpreadsheet(byte[] sourceBytes, String sourceFmt) {
        if (sourceBytes == null || sourceBytes.length == 0) {
            return null;
        }
        java.nio.file.Path tmpIn = null;
        java.nio.file.Path tmpOut = null;
        try {
            tmpIn = java.nio.file.Files.createTempFile("acklet-gs-in-", "." + sourceFmt);
            tmpOut = java.nio.file.Files.createTempFile("acklet-gs-out-", ".xlsx");
            java.nio.file.Files.write(tmpIn, sourceBytes);
            var opts = new com.code.acklet.converter.ConversionOptions();
            var parsed = com.code.acklet.converter.engine.sheet.SpreadsheetReader.read(tmpIn, sourceFmt, opts);
            com.code.acklet.converter.engine.sheet.SpreadsheetWriter.write(parsed, tmpOut, "xlsx", opts);
            return java.nio.file.Files.readAllBytes(tmpOut);
        } catch (Exception ex) {
            log.warn("Could not bridge {} output to XLSX for Google Sheets import: {}", sourceFmt, ex.getMessage());
            return null;
        } finally {
            try { if (tmpIn != null) java.nio.file.Files.deleteIfExists(tmpIn); } catch (Exception ignored) {}
            try { if (tmpOut != null) java.nio.file.Files.deleteIfExists(tmpOut); } catch (Exception ignored) {}
        }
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

    private static class UnauthorizedPlatformTokenException extends RuntimeException {}
}
