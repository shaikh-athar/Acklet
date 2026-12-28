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
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * HTTP client for Dropbox OAuth 2.0 and Dropbox API v2 (browse, search, download, upload, account).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DropboxApiClient {

    private final CloudStorageProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public record TokenExchangeResult(String accessToken, long expiresIn, String refreshToken) {}

    public record AccountInfo(String accountId, String displayName, String email, String profilePhotoUrl) {
        public AccountInfo(String displayName, String email) {
            this("", displayName, email, "");
        }
    }

    public record GoogleAccountInfo(String sub, String displayName, String email, String avatarUrl) {}

    public record DropboxEntry(
            String id,
            String tag,
            String name,
            String pathLower,
            String pathDisplay,
            long size,
            String serverModified
    ) {}

    public record FolderListing(List<DropboxEntry> entries, String cursor, boolean hasMore) {}

    public record DownloadedFile(String name, String pathDisplay, long size, byte[] bytes) {}

    public record StreamedDropboxFile(String id, String name, String pathDisplay, long size, InputStream stream) {}

    public record UploadedFile(String id, String name, String pathDisplay, long size, String webUrl) {}

    public static class UnauthorizedTokenException extends RuntimeException {
        public UnauthorizedTokenException(String message) {
            super(message);
        }
    }

    public static class CloudApiException extends RuntimeException {
        private final int status;
        private final String errorCode;
        private final Long retryAfterSeconds;

        public CloudApiException(int status, String message) {
            this(status, defaultErrorCode(status), message, null);
        }

        public CloudApiException(int status, String errorCode, String message, Long retryAfterSeconds) {
            super(message);
            this.status = status;
            this.errorCode = errorCode != null ? errorCode : defaultErrorCode(status);
            this.retryAfterSeconds = retryAfterSeconds;
        }

        public int getStatus() {
            return status;
        }

        public String getErrorCode() {
            return errorCode;
        }

        public Long getRetryAfterSeconds() {
            return retryAfterSeconds;
        }

        private static String defaultErrorCode(int status) {
            return switch (status) {
                case 401 -> "REAUTH_REQUIRED";
                case 403 -> "FORBIDDEN";
                case 404 -> "NOT_FOUND";
                case 429 -> "RATE_LIMITED";
                case 413 -> "PAYLOAD_TOO_LARGE";
                default -> "CLOUD_API_ERROR";
            };
        }
    }

    public TokenExchangeResult exchangeCode(String code, String codeVerifier) {
        var dbx = properties.getDropbox();
        String body = "code=" + urlEncode(code)
                + "&grant_type=authorization_code"
                + "&client_id=" + urlEncode(dbx.getAppKey())
                + "&client_secret=" + urlEncode(dbx.getAppSecret())
                + "&redirect_uri=" + urlEncode(dbx.getRedirectUri())
                + "&code_verifier=" + urlEncode(codeVerifier);

        JsonNode json = postForm(dbx.getTokenUrl(), body);
        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new CloudApiException(502, "Dropbox did not return an access token.");
        }
        return new TokenExchangeResult(
                accessToken,
                json.path("expires_in").asLong(14400),
                json.path("refresh_token").asText("")
        );
    }

    public TokenExchangeResult refreshToken(String refreshToken) {
        var dbx = properties.getDropbox();
        String body = "grant_type=refresh_token"
                + "&refresh_token=" + urlEncode(refreshToken)
                + "&client_id=" + urlEncode(dbx.getAppKey())
                + "&client_secret=" + urlEncode(dbx.getAppSecret());

        JsonNode json = postForm(dbx.getTokenUrl(), body);
        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new UnauthorizedTokenException("Unable to refresh Dropbox session.");
        }
        return new TokenExchangeResult(
                accessToken,
                json.path("expires_in").asLong(14400),
                json.path("refresh_token").asText("")
        );
    }

    public void revokeToken(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) return;
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(properties.getDropbox().getRevokeUrl()))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(10))
                    .POST(HttpRequest.BodyPublishers.noBody())
                    .build();
            httpClient.send(req, HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) {}
    }

    public AccountInfo getCurrentAccount(String accessToken) {
        try {
            JsonNode json = postJsonRpc(
                    properties.getDropbox().getApiBaseUrl() + "/2/users/get_current_account",
                    accessToken,
                    null
            );
            String accountId = json.path("account_id").asText("");
            String displayName = json.path("name").path("display_name").asText("");
            String email = json.path("email").asText("");
            String photoUrl = json.path("profile_photo_url").asText("");
            return new AccountInfo(accountId, displayName, email, photoUrl);
        } catch (UnauthorizedTokenException e) {
            throw e;
        } catch (Exception e) {
            return new AccountInfo("", "", "", "");
        }
    }

    public FolderListing listFolder(String accessToken, String path, String cursor) {
        try {
            String base = properties.getDropbox().getApiBaseUrl();
            JsonNode json;
            if (cursor != null && !cursor.isBlank()) {
                json = postJsonRpc(base + "/2/files/list_folder/continue", accessToken, Map.of("cursor", cursor));
            } else {
                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("path", path == null ? "" : path);
                payload.put("recursive", false);
                payload.put("include_deleted", false);
                payload.put("include_has_explicit_shared_members", false);
                payload.put("include_mounted_folders", true);
                payload.put("limit", 100);
                json = postJsonRpc(base + "/2/files/list_folder", accessToken, payload);
            }
            return parseEntries(json);
        } catch (UnauthorizedTokenException | CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new CloudApiException(502, "Failed to list Dropbox folder.");
        }
    }

    public FolderListing searchFiles(String accessToken, String query, String path) {
        try {
            Map<String, Object> options = new LinkedHashMap<>();
            options.put("max_results", 50);
            options.put("file_status", "active");
            if (path != null && !path.isBlank()) {
                options.put("path", path);
            }
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("query", query);
            payload.put("options", options);

            JsonNode json = postJsonRpc(
                    properties.getDropbox().getApiBaseUrl() + "/2/files/search_v2",
                    accessToken,
                    payload
            );
            List<DropboxEntry> entries = new ArrayList<>();
            for (JsonNode match : json.path("matches")) {
                JsonNode md = match.path("metadata").path("metadata");
                if (!md.isMissingNode() && !md.isNull()) {
                    entries.add(toDropboxEntry(md));
                }
            }
            return new FolderListing(
                    entries,
                    json.path("cursor").asText(null),
                    json.path("has_more").asBoolean(false)
            );
        } catch (UnauthorizedTokenException | CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new CloudApiException(502, "Failed to search Dropbox files.");
        }
    }

    public StreamedDropboxFile streamDownloadFile(String accessToken, String path) {
        try {
            String apiArg = objectMapper.writeValueAsString(Map.of("path", path));
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(properties.getDropbox().getContentBaseUrl() + "/2/files/download"))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Dropbox-API-Arg", asciiHeader(apiArg))
                    .timeout(Duration.ofSeconds(60))
                    .POST(HttpRequest.BodyPublishers.noBody())
                    .build();

            HttpResponse<InputStream> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
            if (resp.statusCode() == 401) {
                throw new UnauthorizedTokenException("Dropbox access token expired.");
            }
            if (resp.statusCode() == 409 || resp.statusCode() == 404) {
                throw new CloudApiException(404, "FILE_NOT_FOUND", "This file was not found in Dropbox.", null);
            }
            if (resp.statusCode() == 429) {
                long retryAfter = resp.headers().firstValueAsLong("Retry-After").orElse(5L);
                throw new CloudApiException(429, "RATE_LIMITED", "Dropbox rate limit exceeded. Wait " + retryAfter + "s and retry.", retryAfter);
            }
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                throw new CloudApiException(502, "Dropbox download failed with status " + resp.statusCode());
            }

            String resultHeader = resp.headers().firstValue("dropbox-api-result").orElse("");
            String id = "";
            String name = "dropbox-file";
            String pathDisplay = path;
            long declaredSize = -1L;
            if (!resultHeader.isBlank()) {
                JsonNode meta = objectMapper.readTree(resultHeader);
                id = meta.path("id").asText("");
                name = meta.path("name").asText(name);
                pathDisplay = meta.path("path_display").asText(pathDisplay);
                declaredSize = meta.path("size").asLong(-1L);
            } else if (path.contains("/")) {
                name = path.substring(path.lastIndexOf('/') + 1);
            }
            if (declaredSize > properties.getMaxFileBytes()) {
                throw new CloudApiException(413, "FILE_TOO_LARGE", "File exceeds maximum supported transfer size.", null);
            }
            return new StreamedDropboxFile(id, name, pathDisplay, declaredSize, resp.body());
        } catch (UnauthorizedTokenException | CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new CloudApiException(502, "Failed to download file from Dropbox.");
        }
    }

    public DownloadedFile downloadFile(String accessToken, String path) {
        StreamedDropboxFile streamed = streamDownloadFile(accessToken, path);
        try (InputStream in = streamed.stream()) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            long total = 0L;
            int read;
            while ((read = in.read(chunk)) != -1) {
                total += read;
                if (total > properties.getMaxFileBytes()) {
                    throw new CloudApiException(413, "FILE_TOO_LARGE", "File exceeds maximum supported transfer size.", null);
                }
                buffer.write(chunk, 0, read);
            }
            byte[] bytes = buffer.toByteArray();
            return new DownloadedFile(streamed.name(), streamed.pathDisplay(), bytes.length, bytes);
        } catch (CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new CloudApiException(502, "Failed to download file from Dropbox.");
        }
    }

    public UploadedFile uploadFile(String accessToken, String targetPath, byte[] bytes) {
        try {
            Map<String, Object> arg = new LinkedHashMap<>();
            arg.put("path", targetPath);
            arg.put("mode", "add");
            arg.put("autorename", true);
            arg.put("mute", false);
            arg.put("strict_conflict", false);

            String apiArg = objectMapper.writeValueAsString(arg);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(properties.getDropbox().getContentBaseUrl() + "/2/files/upload"))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Content-Type", "application/octet-stream")
                    .header("Dropbox-API-Arg", asciiHeader(apiArg))
                    .timeout(Duration.ofSeconds(60))
                    .POST(HttpRequest.BodyPublishers.ofByteArray(bytes))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 401) {
                throw new UnauthorizedTokenException("Dropbox access token expired.");
            }
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                throw new CloudApiException(502, "Dropbox upload failed with status " + resp.statusCode());
            }

            JsonNode json = objectMapper.readTree(resp.body());
            String id = json.path("id").asText("");
            String name = json.path("name").asText("");
            String pathDisplay = json.path("path_display").asText(targetPath);
            long size = json.path("size").asLong(bytes.length);
            String webUrl = buildDropboxHomeUrl(pathDisplay);
            return new UploadedFile(id, name, pathDisplay, size, webUrl);
        } catch (UnauthorizedTokenException | CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new CloudApiException(502, "Failed to upload file to Dropbox.");
        }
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
                throw new UnauthorizedTokenException("Dropbox authorization was rejected.");
            }
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("Dropbox token endpoint returned status {}", resp.statusCode());
                throw new CloudApiException(502, "Dropbox authentication failed.");
            }
            return objectMapper.readTree(resp.body());
        } catch (UnauthorizedTokenException | CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new CloudApiException(502, "Unable to reach Dropbox OAuth endpoint.");
        }
    }

    private JsonNode postJsonRpc(String url, String accessToken, Object payload) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Authorization", "Bearer " + accessToken)
                .timeout(Duration.ofSeconds(20));

        if (payload != null) {
            String body = objectMapper.writeValueAsString(payload);
            builder.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        } else {
            builder.POST(HttpRequest.BodyPublishers.noBody());
        }

        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() == 401) {
            throw new UnauthorizedTokenException("Dropbox access token expired or revoked.");
        }
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            log.warn("Dropbox RPC {} returned status {}", url, resp.statusCode());
            throw new CloudApiException(502, "Dropbox request failed.");
        }
        return objectMapper.readTree(resp.body());
    }

    private FolderListing parseEntries(JsonNode json) {
        List<DropboxEntry> entries = new ArrayList<>();
        for (JsonNode item : json.path("entries")) {
            entries.add(toDropboxEntry(item));
        }
        return new FolderListing(
                entries,
                json.path("cursor").asText(null),
                json.path("has_more").asBoolean(false)
        );
    }

    private DropboxEntry toDropboxEntry(JsonNode node) {
        return new DropboxEntry(
                node.path("id").asText(""),
                node.path(".tag").asText("file"),
                node.path("name").asText(""),
                node.path("path_lower").asText(""),
                node.path("path_display").asText(""),
                node.path("size").asLong(0L),
                node.path("server_modified").asText("")
        );
    }

    private static String asciiHeader(String json) {
        StringBuilder sb = new StringBuilder(json.length());
        for (int i = 0; i < json.length(); i++) {
            char c = json.charAt(i);
            if (c <= 0x7F) {
                sb.append(c);
            } else {
                sb.append(String.format("\\u%04x", (int) c));
            }
        }
        return sb.toString();
    }

    private static String buildDropboxHomeUrl(String pathDisplay) {
        if (pathDisplay == null || pathDisplay.isBlank()) {
            return "https://www.dropbox.com/home";
        }
        int lastSlash = pathDisplay.lastIndexOf('/');
        String parent = lastSlash > 0 ? pathDisplay.substring(0, lastSlash) : "";
        if (parent.isBlank()) {
            return "https://www.dropbox.com/home";
        }
        String[] segments = parent.split("/");
        StringBuilder encoded = new StringBuilder("https://www.dropbox.com/home");
        for (String seg : segments) {
            if (!seg.isBlank()) {
                encoded.append('/').append(urlEncode(seg).replace("+", "%20"));
            }
        }
        return encoded.toString();
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }
}
