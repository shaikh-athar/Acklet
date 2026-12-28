package com.code.acklet.tool.tools.gifmaker.client;

import com.code.acklet.tool.tools.gifmaker.config.GiphyProperties;
import com.code.acklet.tool.tools.gifmaker.service.GiphyApiException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;

/**
 * Low-level HTTP client for GIPHY v1 REST endpoints.
 * Enforces rating=g on every outgoing request and never logs api_key or user query text.
 */
@Slf4j
@Component
public class GiphyApiClient {

    public record MediaBinary(byte[] bytes, String contentType) {}

    private static final int MAX_MEDIA_BYTES = 15 * 1024 * 1024;
    private static final String ENFORCED_RATING = "g";

    private final GiphyProperties properties;
    private final HttpClient httpClient;

    public GiphyApiClient(GiphyProperties properties) {
        this.properties = properties;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public String getTrendingGifs(int limit, int offset) {
        URI uri = buildApiUri("/gifs/trending", null, limit, offset);
        return executeJsonGet("/gifs/trending", uri);
    }

    public String searchGifs(String normalizedQuery, int limit, int offset) {
        URI uri = buildApiUri("/gifs/search", normalizedQuery, limit, offset);
        return executeJsonGet("/gifs/search", uri);
    }

    public String getTrendingStickers(int limit, int offset) {
        URI uri = buildApiUri("/stickers/trending", null, limit, offset);
        return executeJsonGet("/stickers/trending", uri);
    }

    public String searchStickers(String normalizedQuery, int limit, int offset) {
        URI uri = buildApiUri("/stickers/search", normalizedQuery, limit, offset);
        return executeJsonGet("/stickers/search", uri);
    }

    public String getGifById(String id) {
        String base = trimTrailingSlash(properties.getBaseUrl());
        String encodedId = URLEncoder.encode(id, StandardCharsets.UTF_8);
        String url = base + "/gifs/" + encodedId
                + "?api_key=" + urlEncode(properties.getApiKey())
                + "&rating=" + resolveRating();
        return executeJsonGet("/gifs/{id}", URI.create(url));
    }

    public MediaBinary fetchMediaBytes(String upstreamUrl) {
        URI uri;
        try {
            uri = URI.create(upstreamUrl);
        } catch (IllegalArgumentException e) {
            throw new GiphyApiException(400, "INVALID_MEDIA", "Invalid media reference.");
        }
        if (!isAllowedUpstreamMediaUri(uri)) {
            throw new GiphyApiException(400, "INVALID_MEDIA", "Blocked untrusted media host.");
        }

        HttpRequest request = HttpRequest.newBuilder(uri)
                .GET()
                .timeout(Duration.ofSeconds(10))
                .header("Accept", "image/gif,image/webp,image/*")
                .build();
        try {
            HttpResponse<byte[]> response = httpClient.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 429) {
                throw new GiphyApiException(429, "RATE_LIMITED", "Too many searches. Try again in a minute.");
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("[GiphyClient] Upstream media fetch returned status {}", response.statusCode());
                throw new GiphyApiException(502, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
            }
            byte[] body = response.body();
            if (body == null || body.length == 0 || body.length > MAX_MEDIA_BYTES) {
                throw new GiphyApiException(502, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
            }
            String contentType = response.headers().firstValue("Content-Type").orElse("image/gif");
            int semi = contentType.indexOf(';');
            if (semi > 0) contentType = contentType.substring(0, semi).trim();
            return new MediaBinary(body, contentType.isBlank() ? "image/gif" : contentType);
        } catch (HttpTimeoutException e) {
            log.warn("[GiphyClient] Upstream media fetch timed out");
            throw new GiphyApiException(504, "UPSTREAM_TIMEOUT", "GIFs are unavailable right now. Bundled stickers still work.");
        } catch (IOException e) {
            log.warn("[GiphyClient] Upstream media fetch failed: {}", e.getClass().getSimpleName());
            throw new GiphyApiException(502, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GiphyApiException(503, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
        }
    }

    private URI buildApiUri(String path, String query, int limit, int offset) {
        String base = trimTrailingSlash(properties.getBaseUrl());
        StringBuilder sb = new StringBuilder(base).append(path)
                .append("?api_key=").append(urlEncode(properties.getApiKey()))
                .append("&limit=").append(limit)
                .append("&offset=").append(offset)
                .append("&rating=").append(resolveRating());
        if (query != null) {
            sb.append("&q=").append(urlEncode(query));
        }
        return URI.create(sb.toString());
    }

    private String resolveRating() {
        String configured = properties.getRating();
        return ENFORCED_RATING.equalsIgnoreCase(configured) ? ENFORCED_RATING : ENFORCED_RATING;
    }

    private String executeJsonGet(String endpointLabel, URI uri) {
        Duration timeout = properties.getTimeout() != null ? properties.getTimeout() : Duration.ofSeconds(6);
        HttpRequest request = HttpRequest.newBuilder(uri)
                .GET()
                .timeout(timeout)
                .header("Accept", "application/json")
                .build();
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            int status = response.statusCode();
            if (status == 429) {
                log.warn("[GiphyClient] Endpoint {} rate-limited upstream (429)", endpointLabel);
                throw new GiphyApiException(429, "RATE_LIMITED", "Too many searches. Try again in a minute.");
            }
            if (status < 200 || status >= 300) {
                log.warn("[GiphyClient] Endpoint {} returned HTTP {}", endpointLabel, status);
                throw new GiphyApiException(502, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
            }
            String body = response.body();
            if (body == null || body.isBlank()) {
                throw new GiphyApiException(502, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
            }
            return body;
        } catch (HttpTimeoutException e) {
            log.warn("[GiphyClient] Endpoint {} timed out", endpointLabel);
            throw new GiphyApiException(504, "UPSTREAM_TIMEOUT", "GIFs are unavailable right now. Bundled stickers still work.");
        } catch (IOException e) {
            log.warn("[GiphyClient] Endpoint {} IO failure: {}", endpointLabel, e.getClass().getSimpleName());
            throw new GiphyApiException(502, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GiphyApiException(503, "UPSTREAM_UNAVAILABLE", "GIFs are unavailable right now. Bundled stickers still work.");
        }
    }

    public boolean isAllowedUpstreamMediaUri(URI uri) {
        if (uri == null || uri.getHost() == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if ("https".equals(scheme) && (host.equals("giphy.com") || host.endsWith(".giphy.com"))) {
            return true;
        }
        // Permit configured local test server host in unit/integration tests
        try {
            URI baseUri = URI.create(properties.getBaseUrl());
            if ("http".equals(scheme) && host.equals(baseUri.getHost())
                    && ("127.0.0.1".equals(host) || "localhost".equals(host))) {
                return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    private static String trimTrailingSlash(String s) {
        if (s == null) return "";
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val != null ? val : "", StandardCharsets.UTF_8);
    }
}
