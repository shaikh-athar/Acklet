package com.code.acklet.cloud;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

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
import java.util.List;

/**
 * Isolated HTTP client for Microsoft Identity OAuth 2.0 (PKCE) and Microsoft Graph OneDrive APIs.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OneDriveApiClient {

    private static final String SAFE_ITEM_ID_REGEX = "^[a-zA-Z0-9!._-]+$";

    public record OneDriveAccountInfo(String id, String displayName, String email) {}

    public record OneDriveEntry(
            String id,
            String name,
            String mimeType,
            boolean folder,
            long size,
            String modifiedTime
    ) {}

    public record OneDriveListing(
            List<OneDriveEntry> entries,
            String nextLink,
            String folderId,
            String folderName
    ) {}

    public record StreamedOneDriveFile(
            String itemId,
            String name,
            String mimeType,
            long contentLength,
            InputStream stream
    ) {}

    private final CloudStorageProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public DropboxApiClient.TokenExchangeResult exchangeCode(String code, String codeVerifier) {
        var od = properties.getOnedrive();
        String body = "client_id=" + urlEncode(od.getClientId())
                + "&client_secret=" + urlEncode(od.getClientSecret())
                + "&scope=" + urlEncode(od.getScopes())
                + "&code=" + urlEncode(code)
                + "&redirect_uri=" + urlEncode(od.getRedirectUri())
                + "&grant_type=authorization_code"
                + "&code_verifier=" + urlEncode(codeVerifier);

        JsonNode json = postForm(resolveTokenUrl(od), body);
        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new DropboxApiClient.CloudApiException(502, "Microsoft did not return an access token.");
        }
        return new DropboxApiClient.TokenExchangeResult(
                accessToken,
                json.path("expires_in").asLong(3600),
                json.path("refresh_token").asText("")
        );
    }

    public DropboxApiClient.TokenExchangeResult refreshToken(String refreshToken) {
        var od = properties.getOnedrive();
        String body = "client_id=" + urlEncode(od.getClientId())
                + "&client_secret=" + urlEncode(od.getClientSecret())
                + "&scope=" + urlEncode(od.getScopes())
                + "&refresh_token=" + urlEncode(refreshToken)
                + "&grant_type=refresh_token";

        JsonNode json = postForm(resolveTokenUrl(od), body);
        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new DropboxApiClient.UnauthorizedTokenException("Unable to refresh OneDrive session.");
        }
        return new DropboxApiClient.TokenExchangeResult(
                accessToken,
                json.path("expires_in").asLong(3600),
                json.path("refresh_token").asText("")
        );
    }

    public OneDriveAccountInfo getCurrentAccount(String accessToken) {
        try {
            String url = trimSlash(properties.getOnedrive().getGraphBaseUrl())
                    + "/me?$select=id,displayName,mail,userPrincipalName";
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(15))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 401) {
                throw new DropboxApiClient.UnauthorizedTokenException("OneDrive session expired.");
            }
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode json = objectMapper.readTree(resp.body());
                String id = json.path("id").asText("");
                String displayName = json.path("displayName").asText("");
                String email = json.path("mail").asText("");
                if (email.isBlank()) {
                    email = json.path("userPrincipalName").asText("");
                }
                return new OneDriveAccountInfo(id, displayName, email);
            }
        } catch (DropboxApiClient.UnauthorizedTokenException e) {
            throw e;
        } catch (Exception ignored) {}
        return new OneDriveAccountInfo("", "", "");
    }

    public OneDriveListing listChildren(
            String accessToken,
            String folderId,
            String nextLink,
            String query,
            Integer pageSize
    ) {
        String effectiveFolderId = (folderId == null || folderId.isBlank()) ? "root" : folderId.trim();
        if (!"root".equals(effectiveFolderId) && !effectiveFolderId.matches(SAFE_ITEM_ID_REGEX)) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_FOLDER_ID", "Invalid OneDrive folder id.", null);
        }
        int resolvedPageSize = pageSize == null ? 50 : Math.max(1, Math.min(pageSize, 100));

        try {
            String base = trimSlash(properties.getOnedrive().getGraphBaseUrl());
            String requestUrl;
            if (nextLink != null && !nextLink.isBlank() && nextLink.startsWith(base)) {
                requestUrl = nextLink;
            } else if (query != null && !query.isBlank()) {
                String escapedQuery = query.trim().replace("'", "''");
                requestUrl = base + "/me/drive/root/search(q='" + urlEncode(escapedQuery) + "')"
                        + "?$top=" + resolvedPageSize
                        + "&$select=id,name,size,file,folder,lastModifiedDateTime";
            } else if ("root".equals(effectiveFolderId)) {
                requestUrl = base + "/me/drive/root/children"
                        + "?$top=" + resolvedPageSize
                        + "&$select=id,name,size,file,folder,lastModifiedDateTime";
            } else {
                requestUrl = base + "/me/drive/items/" + urlEncode(effectiveFolderId) + "/children"
                        + "?$top=" + resolvedPageSize
                        + "&$select=id,name,size,file,folder,lastModifiedDateTime";
            }

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(requestUrl))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(20))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            checkHttpError(resp.statusCode(), resp.headers(), resp.body(), "Failed to list files from OneDrive.");

            JsonNode root = objectMapper.readTree(resp.body());
            List<OneDriveEntry> entries = new ArrayList<>();
            for (JsonNode item : root.path("value")) {
                boolean isFolder = item.has("folder") && !item.path("folder").isNull() && !item.path("folder").isMissingNode();
                String mimeType = isFolder
                        ? "application/vnd.microsoft.onedrive.folder"
                        : item.path("file").path("mimeType").asText("application/octet-stream");
                entries.add(new OneDriveEntry(
                        item.path("id").asText(""),
                        item.path("name").asText(""),
                        mimeType,
                        isFolder,
                        item.path("size").asLong(0L),
                        item.path("lastModifiedDateTime").asText("")
                ));
            }
            String next = root.path("@odata.nextLink").asText(null);
            if (next != null && next.isBlank()) {
                next = null;
            }
            String folderName = "root".equals(effectiveFolderId) ? "OneDrive" : effectiveFolderId;
            return new OneDriveListing(entries, next, effectiveFolderId, folderName);
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Failed to list files from OneDrive.");
        }
    }

    public StreamedOneDriveFile streamDownloadFile(
            String accessToken,
            String itemId,
            String fallbackName,
            String hintMime
    ) {
        if (itemId == null || itemId.isBlank() || !itemId.trim().matches(SAFE_ITEM_ID_REGEX)) {
            throw new DropboxApiClient.CloudApiException(400, "INVALID_FILE_ID", "Invalid OneDrive file id.", null);
        }
        String cleanId = itemId.trim();
        try {
            String base = trimSlash(properties.getOnedrive().getGraphBaseUrl());
            HttpRequest metaReq = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/me/drive/items/" + urlEncode(cleanId) + "?$select=id,name,size,file,folder"))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(20))
                    .GET()
                    .build();
            HttpResponse<String> metaResp = httpClient.send(metaReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            checkHttpError(metaResp.statusCode(), metaResp.headers(), metaResp.body(), "Unable to read OneDrive file metadata.");

            JsonNode meta = objectMapper.readTree(metaResp.body());
            if (meta.has("folder") && !meta.path("folder").isMissingNode() && !meta.path("folder").isNull()) {
                throw new DropboxApiClient.CloudApiException(400, "IS_FOLDER", "Cannot download a OneDrive folder as a file.", null);
            }
            String name = meta.path("name").asText(fallbackName != null ? fallbackName : "onedrive-file");
            String mimeType = meta.path("file").path("mimeType").asText(
                    hintMime != null && !hintMime.isBlank() ? hintMime : "application/octet-stream"
            );
            long size = meta.path("size").asLong(-1L);
            if (size > properties.getMaxFileBytes()) {
                throw new DropboxApiClient.CloudApiException(413, "FILE_TOO_LARGE", "OneDrive file exceeds maximum transfer limit.", null);
            }

            HttpRequest contentReq = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/me/drive/items/" + urlEncode(cleanId) + "/content"))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(60))
                    .GET()
                    .build();
            HttpResponse<InputStream> contentResp = httpClient.send(contentReq, HttpResponse.BodyHandlers.ofInputStream());
            if (contentResp.statusCode() < 200 || contentResp.statusCode() >= 300) {
                String errBody = "";
                try (InputStream es = contentResp.body()) {
                    if (es != null) errBody = new String(es.readNBytes(4096), StandardCharsets.UTF_8);
                }
                checkHttpError(contentResp.statusCode(), contentResp.headers(), errBody, "OneDrive download failed.");
            }
            return new StreamedOneDriveFile(cleanId, name, mimeType, size, contentResp.body());
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Failed to download file from OneDrive.");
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
            if (resp.statusCode() == 401 || resp.statusCode() == 400) {
                String body = resp.body() != null ? resp.body() : "";
                if (body.contains("invalid_grant") || resp.statusCode() == 401) {
                    throw new DropboxApiClient.UnauthorizedTokenException("Microsoft OneDrive session expired.");
                }
            }
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("OneDrive token endpoint returned status {}", resp.statusCode());
                throw new DropboxApiClient.CloudApiException(502, "OneDrive authentication failed.");
            }
            return objectMapper.readTree(resp.body());
        } catch (DropboxApiClient.UnauthorizedTokenException | DropboxApiClient.CloudApiException e) {
            throw e;
        } catch (Exception e) {
            throw new DropboxApiClient.CloudApiException(502, "Unable to reach Microsoft identity endpoint.");
        }
    }

    private void checkHttpError(int statusCode, HttpHeaders headers, String body, String defaultMessage) {
        if (statusCode >= 200 && statusCode < 300) return;
        if (statusCode == 401) {
            throw new DropboxApiClient.UnauthorizedTokenException("Your OneDrive session expired. Please reconnect Microsoft OneDrive.");
        }
        if (statusCode == 404) {
            throw new DropboxApiClient.CloudApiException(404, "FILE_NOT_FOUND", "This OneDrive file was not found.", null);
        }
        if (statusCode == 429) {
            long retryAfter = headers != null ? headers.firstValueAsLong("Retry-After").orElse(5L) : 5L;
            throw new DropboxApiClient.CloudApiException(429, "RATE_LIMITED", "OneDrive rate limit exceeded. Wait " + retryAfter + "s and retry.", retryAfter);
        }
        if (statusCode == 403) {
            throw new DropboxApiClient.CloudApiException(403, "FORBIDDEN", "Permission denied for this OneDrive item.", null);
        }
        throw new DropboxApiClient.CloudApiException(502, "ONEDRIVE_UPSTREAM_ERROR", defaultMessage, null);
    }

    static String resolveAuthUrl(CloudStorageProperties.OneDriveProperties od) {
        String configured = od.getAuthBaseUrl();
        String tenant = (od.getTenant() == null || od.getTenant().isBlank()) ? "common" : od.getTenant().trim();
        if (configured != null && !configured.isBlank()) {
            return configured.replace("/common/", "/" + tenant + "/");
        }
        return "https://login.microsoftonline.com/" + tenant + "/oauth2/v2.0/authorize";
    }

    static String resolveTokenUrl(CloudStorageProperties.OneDriveProperties od) {
        String configured = od.getTokenUrl();
        String tenant = (od.getTenant() == null || od.getTenant().isBlank()) ? "common" : od.getTenant().trim();
        if (configured != null && !configured.isBlank()) {
            return configured.replace("/common/", "/" + tenant + "/");
        }
        return "https://login.microsoftonline.com/" + tenant + "/oauth2/v2.0/token";
    }

    private static String trimSlash(String s) {
        if (s == null) return "";
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }
}
