package com.code.acklet.cloud;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * HTTP client for Google OAuth 2.0 and Google Drive API v3 (browse/search/paginate,
 * download/stream, workspace export, multipart & resumable upload, folder lookup/create, and userinfo).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GoogleDriveApiClient {

    private static final long MULTIPART_THRESHOLD_BYTES = 5_242_880L; // 5 MB Drive API multipart limit
    private static final String SAFE_DRIVE_ID_REGEX = "^[a-zA-Z0-9._-]+$";

    public record DriveFileItem(
            String id,
            String name,
            String mimeType,
            boolean folder,
            long size,
            String modifiedTime,
            String iconLink,
            String thumbnailLink,
            List<String> parents
    ) {}

    public record DriveFileListing(
            List<DriveFileItem> files,
            String nextPageToken,
            String folderId,
            String folderName
    ) {}

    public record StreamedDriveFile(
            String fileId,
            String name,
            String mimeType,
            long contentLength,
            InputStream stream
    ) {}

    private final CloudStorageProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public DropboxApiClient.TokenExchangeResult exchangeCode(String code, String codeVerifier) {
        var g = properties.getGoogle();
        String body = "code=" + urlEncode(code)
                + "&grant_type=authorization_code"
                + "&client_id=" + urlEncode(g.getClientId())
                + "&client_secret=" + urlEncode(g.getClientSecret())
                + "&redirect_uri=" + urlEncode(g.getRedirectUri())
                + "&code_verifier=" + urlEncode(codeVerifier);

        JsonNode json = postForm(g.getTokenUrl(), body);
        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new DropboxApiClient.CloudApiException(502, "Google did not return an access token.");
        }
        return new DropboxApiClient.TokenExchangeResult(
                accessToken,
                json.path("expires_in").asLong(3600),
                json.path("refresh_token").asText("")
        );
    }

    public DropboxApiClient.TokenExchangeResult refreshToken(String refreshToken) {
        var g = properties.getGoogle();
        String body = "grant_type=refresh_token"
                + "&refresh_token=" + urlEncode(refreshToken)
                + "&client_id=" + urlEncode(g.getClientId())
                + "&client_secret=" + urlEncode(g.getClientSecret());

        JsonNode json = postForm(g.getTokenUrl(), body);
        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new DropboxApiClient.UnauthorizedTokenException("Unable to refresh Google Drive session.");
        }
        return new DropboxApiClient.TokenExchangeResult(
                accessToken,
                json.path("expires_in").asLong(3600),
                json.path("refresh_token").asText("")
        );
    }

    public void revokeToken(String token) {
        if (token == null || token.isBlank()) return;
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(properties.getGoogle().getRevokeUrl()))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(Duration.ofSeconds(10))
                    .POST(HttpRequest.BodyPublishers.ofString("token=" + urlEncode(token), StandardCharsets.UTF_8))
                    .build();
            httpClient.send(req, HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) {}
    }

    public DropboxApiClient.AccountInfo getCurrentAccount(String accessToken) {
        DropboxApiClient.GoogleAccountInfo info = getCurrentGoogleAccount(accessToken);
        return new DropboxApiClient.AccountInfo(info.displayName(), info.email());
    }

    public DropboxApiClient.GoogleAccountInfo getCurrentGoogleAccount(String accessToken) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(properties.getGoogle().getUserInfoUrl()))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(10))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 401) {
                throw new DropboxApiClient.UnauthorizedTokenException("Google token expired.");
            }
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode json = objectMapper.readTree(resp.body());
                String sub = json.path("sub").asText("");
                if (sub.isBlank()) {
                    sub = json.path("id").asText("");
                }
                return new DropboxApiClient.GoogleAccountInfo(
                        sub,
                        json.path("name").asText(""),
                        json.path("email").asText(""),
                        json.path("picture").asText("")
                );
            }
        } catch (DropboxApiClient.UnauthorizedTokenException e) {
            throw e;
        } catch (Exception ignored) {}
        return new DropboxApiClient.GoogleAccountInfo("", "", "", "");
    }

    public DriveFileListing listFiles(
            String accessToken,
            String folderId,
            String pageToken,
            String query,
            Integer pageSize
    ) {
        String effectiveFolderId = (folderId == null || folderId.isBlank()) ? "root" : folderId.trim();
        if (!"root".equals(effectiveFolderId) && !effectiveFolderId.matches(SAFE_DRIVE_ID_REGEX)) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_FOLDER_ID", "Invalid Google Drive folderId.", null);
        }
        int resolvedPageSize = pageSize == null ? 50 : Math.max(1, Math.min(pageSize, 100));

        try {
            String base = trimSlash(properties.getGoogle().getDriveApiBaseUrl());
            String driveQuery;
            if (query != null && !query.isBlank()) {
                String escaped = escapeDriveQuery(query.trim());
                driveQuery = "name contains '" + escaped + "' and trashed = false";
            } else {
                driveQuery = "'" + escapeDriveQuery(effectiveFolderId) + "' in parents and trashed = false";
            }

            StringBuilder url = new StringBuilder(base)
                    .append("/drive/v3/files")
                    .append("?q=").append(urlEncode(driveQuery))
                    .append("&pageSize=").append(resolvedPageSize)
                    .append("&orderBy=").append(urlEncode("folder,modifiedTime desc,name"))
                    .append("&fields=").append(urlEncode("nextPageToken,files(id,name,mimeType,size,modifiedTime,iconLink,thumbnailLink,parents)"))
                    .append("&supportsAllDrives=true&includeItemsFromAllDrives=true");

            if (pageToken != null && !pageToken.isBlank()) {
                url.append("&pageToken=").append(urlEncode(pageToken.trim()));
            }

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url.toString()))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(20))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            checkHttpError(resp.statusCode(), resp.headers(), resp.body(), "Failed to list files from Google Drive.");

            JsonNode root = objectMapper.readTree(resp.body());
            List<DriveFileItem> items = new ArrayList<>();
            for (JsonNode fileNode : root.path("files")) {
                String mimeType = fileNode.path("mimeType").asText("application/octet-stream");
                boolean isFolder = "application/vnd.google-apps.folder".equals(mimeType);
                List<String> parents = new ArrayList<>();
                for (JsonNode p : fileNode.path("parents")) {
                    parents.add(p.asText());
                }
                items.add(new DriveFileItem(
                        fileNode.path("id").asText(""),
                        fileNode.path("name").asText(""),
                        mimeType,
                        isFolder,
                        fileNode.path("size").asLong(0L),
                        fileNode.path("modifiedTime").asText(""),
                        fileNode.path("iconLink").asText(""),
                        fileNode.path("thumbnailLink").asText(""),
                        parents
                ));
            }
            String nextToken = root.path("nextPageToken").asText(null);
            if (nextToken != null && nextToken.isBlank()) {
                nextToken = null;
            }
            String folderName = "My Drive";
            if (!"root".equals(effectiveFolderId) && (query == null || query.isBlank())) {
                folderName = resolveFolderDisplayName(base, accessToken, effectiveFolderId);
            }
            return new DriveFileListing(items, nextToken, effectiveFolderId, folderName);
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Failed to list files from Google Drive.");
        }
    }

    public StreamedDriveFile streamDownloadFile(String accessToken, String fileId, String fallbackName, String hintMime) {
        if (fileId == null || fileId.isBlank() || !fileId.trim().matches(SAFE_DRIVE_ID_REGEX)) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_FILE_ID", "Invalid Google Drive fileId.", null);
        }
        String cleanId = fileId.trim();
        try {
            String base = trimSlash(properties.getGoogle().getDriveApiBaseUrl());
            HttpRequest metaReq = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/drive/v3/files/" + urlEncode(cleanId) + "?fields=id,name,mimeType,size&supportsAllDrives=true"))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(20))
                    .GET()
                    .build();
            HttpResponse<String> metaResp = httpClient.send(metaReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            checkHttpError(metaResp.statusCode(), metaResp.headers(), metaResp.body(), "Unable to read Google Drive file metadata.");

            JsonNode meta = objectMapper.readTree(metaResp.body());
            String name = meta.path("name").asText(fallbackName != null ? fallbackName : "drive-file");
            String mimeType = meta.path("mimeType").asText(hintMime != null ? hintMime : "application/octet-stream");
            if ("application/vnd.google-apps.folder".equalsIgnoreCase(mimeType)) {
                throw new DropboxApiClient.CloudApiException(400, "IS_FOLDER", "Cannot download a Google Drive folder as a file.", null);
            }
            long declaredSize = meta.path("size").asLong(-1L);
            if (declaredSize > properties.getMaxFileBytes()) {
                throw new DropboxApiClient.CloudApiException(413, "FILE_TOO_LARGE", "Google Drive file exceeds maximum transfer limit.", null);
            }

            String exportMime = resolveWorkspaceExportMime(mimeType);
            String downloadUrl;
            String effectiveMime = mimeType;
            if (exportMime != null) {
                downloadUrl = base + "/drive/v3/files/" + urlEncode(cleanId) + "/export?mimeType=" + urlEncode(exportMime);
                name = ensureExportExtension(name, exportMime);
                effectiveMime = exportMime;
            } else {
                downloadUrl = base + "/drive/v3/files/" + urlEncode(cleanId) + "?alt=media&supportsAllDrives=true";
            }

            HttpRequest dlReq = HttpRequest.newBuilder()
                    .uri(URI.create(downloadUrl))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(60))
                    .GET()
                    .build();
            HttpResponse<InputStream> dlResp = httpClient.send(dlReq, HttpResponse.BodyHandlers.ofInputStream());
            if (dlResp.statusCode() < 200 || dlResp.statusCode() >= 300) {
                String errorBody = "";
                try (InputStream errStream = dlResp.body()) {
                    if (errStream != null) {
                        errorBody = new String(errStream.readNBytes(4096), StandardCharsets.UTF_8);
                    }
                }
                checkHttpError(dlResp.statusCode(), dlResp.headers(), errorBody, "Google Drive download failed (" + dlResp.statusCode() + ").");
            }
            return new StreamedDriveFile(cleanId, name, effectiveMime, declaredSize, dlResp.body());
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Failed to download file from Google Drive.");
        }
    }

    public DropboxApiClient.DownloadedFile downloadFile(String accessToken, String fileId, String fallbackName, String hintMime) {
        StreamedDriveFile streamed = streamDownloadFile(accessToken, fileId, fallbackName, hintMime);
        try (InputStream in = streamed.stream()) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            long total = 0L;
            int read;
            while ((read = in.read(chunk)) != -1) {
                total += read;
                if (total > properties.getMaxFileBytes()) {
                    throw new DropboxApiClient.CloudApiException(413, "FILE_TOO_LARGE", "Google Drive file exceeds transfer limit.", null);
                }
                buffer.write(chunk, 0, read);
            }
            byte[] bytes = buffer.toByteArray();
            return new DropboxApiClient.DownloadedFile(streamed.name(), "/" + streamed.name(), bytes.length, bytes);
        } catch (DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Failed to download file from Google Drive.");
        }
    }

    public DropboxApiClient.UploadedFile uploadFile(String accessToken, String folderName, String fileName, String mimeType, byte[] bytes) {
        return uploadFile(accessToken, null, folderName, fileName, mimeType, bytes);
    }

    public DropboxApiClient.UploadedFile uploadFile(
            String accessToken,
            String explicitFolderId,
            String folderName,
            String fileName,
            String mimeType,
            byte[] bytes
    ) {
        try {
            String base = trimSlash(properties.getGoogle().getDriveApiBaseUrl());
            String folderId;
            String displayFolder;
            if (explicitFolderId != null && !explicitFolderId.isBlank()) {
                String trimmedId = explicitFolderId.trim();
                if (!"root".equals(trimmedId) && !trimmedId.matches(SAFE_DRIVE_ID_REGEX)) {
                    throw new DropboxApiClient.CloudApiException(400, "INVALID_FOLDER_ID", "Invalid Google Drive folderId.", null);
                }
                folderId = "root".equals(trimmedId) ? null : trimmedId;
                displayFolder = "root".equals(trimmedId) ? "" : resolveFolderDisplayName(base, accessToken, trimmedId);
            } else {
                String cleanFolder = normalizeFolderName(folderName);
                folderId = resolveOrCreateFolder(base, accessToken, cleanFolder);
                displayFolder = cleanFolder;
            }
            String safeMime = (mimeType != null && !mimeType.isBlank()) ? mimeType : "application/octet-stream";

            Map<String, Object> metadataMap = new LinkedHashMap<>();
            metadataMap.put("name", fileName);
            if (folderId != null && !folderId.isBlank()) {
                metadataMap.put("parents", java.util.List.of(folderId));
            }
            String metadataJson = objectMapper.writeValueAsString(metadataMap);

            HttpResponse<String> resp;
            if (bytes.length <= MULTIPART_THRESHOLD_BYTES) {
                String boundary = "acklet_drive_" + UUID.randomUUID().toString().replace("-", "");
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                baos.write(("--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                baos.write(metadataJson.getBytes(StandardCharsets.UTF_8));
                baos.write(("\r\n--" + boundary + "\r\nContent-Type: " + safeMime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                baos.write(bytes);
                baos.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(base + "/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,webViewLink&supportsAllDrives=true"))
                        .header("Authorization", "Bearer " + accessToken)
                        .header("Content-Type", "multipart/related; boundary=" + boundary)
                        .timeout(Duration.ofSeconds(60))
                        .POST(HttpRequest.BodyPublishers.ofByteArray(baos.toByteArray()))
                        .build();
                resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            } else {
                // Drive API strictly requires resumable uploads above 5 MB
                HttpRequest initReq = HttpRequest.newBuilder()
                        .uri(URI.create(base + "/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,webViewLink&supportsAllDrives=true"))
                        .header("Authorization", "Bearer " + accessToken)
                        .header("Content-Type", "application/json; charset=UTF-8")
                        .header("X-Upload-Content-Type", safeMime)
                        .header("X-Upload-Content-Length", String.valueOf(bytes.length))
                        .timeout(Duration.ofSeconds(30))
                        .POST(HttpRequest.BodyPublishers.ofString(metadataJson, StandardCharsets.UTF_8))
                        .build();
                HttpResponse<String> initResp = httpClient.send(initReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                checkHttpError(initResp.statusCode(), initResp.headers(), initResp.body(), "Failed to start resumable Google Drive upload.");
                String sessionUri = initResp.headers().firstValue("Location").orElse("");
                if (sessionUri.isBlank()) {
                    throw new DropboxApiClient.CloudApiException(502, "Failed to start resumable Google Drive upload.");
                }

                HttpRequest putReq = HttpRequest.newBuilder()
                        .uri(URI.create(sessionUri))
                        .header("Content-Type", safeMime)
                        .timeout(Duration.ofSeconds(90))
                        .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes))
                        .build();
                resp = httpClient.send(putReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            }

            checkHttpError(resp.statusCode(), resp.headers(), resp.body(), "Google Drive upload failed (" + resp.statusCode() + ").");

            JsonNode json = objectMapper.readTree(resp.body());
            String id = json.path("id").asText("");
            String name = json.path("name").asText(fileName);
            long size = json.path("size").asLong(bytes.length);
            String webUrl = json.path("webViewLink").asText("https://drive.google.com/drive/my-drive");
            String pathDisplay = displayFolder.isBlank() ? ("/" + name) : ("/" + displayFolder + "/" + name);
            return new DropboxApiClient.UploadedFile(id, name, pathDisplay, size, webUrl);
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Failed to upload file to Google Drive.");
        }
    }

    private String resolveFolderDisplayName(String base, String accessToken, String folderId) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/drive/v3/files/" + urlEncode(folderId) + "?fields=id,name&supportsAllDrives=true"))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(10))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 401) {
                throw new DropboxApiClient.UnauthorizedTokenException("Your Google Drive session expired. Please reconnect your Google account.");
            }
            if (resp.statusCode() == 404) {
                throw new DropboxApiClient.CloudApiException(404, "FILE_NOT_FOUND", "This folder was deleted or is no longer available in Google Drive.", null);
            }
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                String name = objectMapper.readTree(resp.body()).path("name").asText("");
                if (!name.isBlank()) return name;
            }
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception ignored) {}
        return folderId;
    }

    private void checkHttpError(int statusCode, HttpHeaders headers, String body, String defaultMessage) {
        if (statusCode >= 200 && statusCode < 300) {
            return;
        }
        if (statusCode == 401) {
            throw new DropboxApiClient.UnauthorizedTokenException("Your Google Drive session expired. Please reconnect your Google account.");
        }
        if (statusCode == 404) {
            throw new DropboxApiClient.CloudApiException(
                    404,
                    "FILE_NOT_FOUND",
                    "This file or folder was deleted or is no longer available in Google Drive.",
                    null
            );
        }
        if (statusCode == 429) {
            long retryAfter = parseRetryAfterSeconds(headers);
            throw new DropboxApiClient.CloudApiException(
                    429,
                    "RATE_LIMITED",
                    "Google Drive is rate-limiting requests. Please wait " + retryAfter + "s and try again.",
                    retryAfter
            );
        }
        if (statusCode == 403) {
            String reason = extractGoogleErrorReason(body);
            if ("rateLimitExceeded".equalsIgnoreCase(reason) || "userRateLimitExceeded".equalsIgnoreCase(reason)) {
                long retryAfter = parseRetryAfterSeconds(headers);
                throw new DropboxApiClient.CloudApiException(
                        429,
                        "RATE_LIMITED",
                        "Google Drive rate limit reached. Please wait " + retryAfter + "s and try again.",
                        retryAfter
                );
            }
            if ("insufficientPermissions".equalsIgnoreCase(reason)
                    || "ACCESS_TOKEN_SCOPE_INSUFFICIENT".equalsIgnoreCase(reason)
                    || "insufficientFilePermissions".equalsIgnoreCase(reason)
                    || (body != null && body.contains("ACCESS_TOKEN_SCOPE_INSUFFICIENT"))) {
                throw new DropboxApiClient.CloudApiException(
                        403,
                        "SCOPE_MISSING",
                        "Google Drive permissions are missing or incomplete. Please reconnect Google Drive and grant file access.",
                        null
                );
            }
            throw new DropboxApiClient.CloudApiException(
                    403,
                    "FORBIDDEN",
                    "You don't have permission to access this file or folder in Google Drive.",
                    null
            );
        }
        throw new DropboxApiClient.CloudApiException(502, "DRIVE_UPSTREAM_ERROR", defaultMessage, null);
    }

    private String extractGoogleErrorReason(String body) {
        if (body == null || body.isBlank()) return "";
        try {
            JsonNode err = objectMapper.readTree(body).path("error");
            JsonNode errors = err.path("errors");
            if (errors.isArray() && !errors.isEmpty()) {
                String reason = errors.get(0).path("reason").asText("");
                if (!reason.isBlank()) return reason;
            }
            return err.path("status").asText("");
        } catch (Exception ignored) {
            return "";
        }
    }

    private static long parseRetryAfterSeconds(HttpHeaders headers) {
        if (headers == null) return 5L;
        String val = headers.firstValue("Retry-After").orElse("").trim();
        if (!val.isBlank()) {
            try {
                long parsed = Long.parseLong(val);
                if (parsed > 0 && parsed <= 300) {
                    return parsed;
                }
            } catch (NumberFormatException ignored) {}
        }
        return 5L;
    }

    private static String escapeDriveQuery(String raw) {
        return raw.replace("\\", "\\\\").replace("'", "\\'");
    }

    private String resolveOrCreateFolder(String base, String accessToken, String folderName) {
        if (folderName.isBlank()) return null;
        try {
            String query = "name='" + folderName.replace("'", "\\'") + "' and mimeType='application/vnd.google-apps.folder' and trashed=false";
            HttpRequest listReq = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/drive/v3/files?q=" + urlEncode(query) + "&fields=files(id)&pageSize=1"))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(15))
                    .GET()
                    .build();
            HttpResponse<String> listResp = httpClient.send(listReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            checkHttpError(listResp.statusCode(), listResp.headers(), listResp.body(), "Failed to check destination folder in Google Drive.");

            JsonNode files = objectMapper.readTree(listResp.body()).path("files");
            if (files.isArray() && !files.isEmpty()) {
                String id = files.get(0).path("id").asText("");
                if (!id.isBlank()) return id;
            }
            Map<String, String> meta = new LinkedHashMap<>();
            meta.put("name", folderName);
            meta.put("mimeType", "application/vnd.google-apps.folder");
            HttpRequest createReq = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/drive/v3/files?fields=id"))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Content-Type", "application/json; charset=UTF-8")
                    .timeout(Duration.ofSeconds(15))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(meta), StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> createResp = httpClient.send(createReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            checkHttpError(createResp.statusCode(), createResp.headers(), createResp.body(), "Failed to create destination folder in Google Drive.");
            return objectMapper.readTree(createResp.body()).path("id").asText(null);
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception ignored) {}
        return null;
    }

    private JsonNode postForm(String url, String formBody) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(formBody, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 401) {
                throw new DropboxApiClient.UnauthorizedTokenException("Google authorization rejected.");
            }
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("Google OAuth endpoint returned HTTP status {}", resp.statusCode());
                throw new DropboxApiClient.CloudApiException(502, "Google authentication failed.");
            }
            return objectMapper.readTree(resp.body());
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Unable to reach Google OAuth endpoint.");
        }
    }

    private static String resolveWorkspaceExportMime(String sourceMime) {
        if ("application/vnd.google-apps.document".equalsIgnoreCase(sourceMime)) {
            return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        }
        if ("application/vnd.google-apps.spreadsheet".equalsIgnoreCase(sourceMime)) {
            return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        }
        if ("application/vnd.google-apps.presentation".equalsIgnoreCase(sourceMime)) {
            return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
        }
        if ("application/vnd.google-apps.drawing".equalsIgnoreCase(sourceMime)) {
            return "image/png";
        }
        return null;
    }

    private static String ensureExportExtension(String name, String exportMime) {
        String ext = switch (exportMime) {
            case "application/vnd.openxmlformats-officedocument.wordprocessingml.document" -> ".docx";
            case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" -> ".xlsx";
            case "application/vnd.openxmlformats-officedocument.presentationml.presentation" -> ".pptx";
            case "image/png" -> ".png";
            default -> "";
        };
        if (ext.isEmpty() || name.toLowerCase().endsWith(ext)) {
            return name;
        }
        return name + ext;
    }

    private static String normalizeFolderName(String raw) {
        if (raw == null || raw.isBlank() || "/".equals(raw.trim())) {
            return "Acklet Exports";
        }
        return raw.trim().replaceAll("^/+|/+$", "");
    }

    private static String trimSlash(String s) {
        if (s == null) return "";
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }
}
