package com.code.acklet.tool.tools.gifmaker.service;

import com.code.acklet.tool.tools.gifmaker.client.GiphyApiClient;
import com.code.acklet.tool.tools.gifmaker.config.GiphyProperties;
import com.code.acklet.tool.tools.gifmaker.dto.GiphyItemDto;
import com.code.acklet.tool.tools.gifmaker.dto.GiphySearchResponseDto;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Orchestrates validation, IP rate-limiting, 5-minute TTL caching, response mapping,
 * and SSRF-safe media proxying for GIPHY GIF & Sticker endpoints.
 */
@Slf4j
@Service
public class GiphyService {

    public static final String ATTRIBUTION = "Powered by GIPHY";
    public static final int DEFAULT_LIMIT = 20;
    public static final int MAX_LIMIT = 30;
    public static final int MAX_OFFSET = 4999;
    public static final int MAX_QUERY_LENGTH = 60;

    private static final Pattern SAFE_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{1,64}$");

    private final GiphyApiClient apiClient;
    private final ObjectMapper objectMapper;
    private final GiphyInMemoryCache cache;
    private final GiphyRateLimiter rateLimiter;

    @Autowired
    public GiphyService(GiphyProperties properties, GiphyApiClient apiClient, ObjectMapper objectMapper) {
        this(properties, apiClient, objectMapper, Clock.systemUTC());
    }

    public GiphyService(
            GiphyProperties properties,
            GiphyApiClient apiClient,
            ObjectMapper objectMapper,
            Clock clock
    ) {
        this.apiClient = apiClient;
        this.objectMapper = objectMapper;
        Duration ttl = properties.getCacheTtl() != null ? properties.getCacheTtl() : Duration.ofMinutes(5);
        this.cache = new GiphyInMemoryCache(clock, ttl, properties.getMaxCacheEntries());
        this.rateLimiter = new GiphyRateLimiter(clock, properties.getRateLimitPerMinute());
    }

    public GiphySearchResponseDto trendingGifs(Integer limit, Integer offset, String clientIp) {
        enforceRateLimit(clientIp);
        int validLimit = validateLimit(limit);
        int validOffset = validateOffset(offset);
        String key = GiphyInMemoryCache.buildKey("gifs_trending", "", validLimit, validOffset);

        Optional<GiphySearchResponseDto> hit = cache.get(key);
        if (hit.isPresent()) return hit.get();

        String raw = apiClient.getTrendingGifs(validLimit, validOffset);
        GiphySearchResponseDto mapped = mapListPayload(raw, validOffset);
        cache.put(key, mapped);
        return mapped;
    }

    public GiphySearchResponseDto searchGifs(String query, Integer limit, Integer offset, String clientIp) {
        enforceRateLimit(clientIp);
        String normalized = validateSearchQuery(query);
        int validLimit = validateLimit(limit);
        int validOffset = validateOffset(offset);
        String key = GiphyInMemoryCache.buildKey("gifs_search", normalized, validLimit, validOffset);

        Optional<GiphySearchResponseDto> hit = cache.get(key);
        if (hit.isPresent()) return hit.get();

        String raw = apiClient.searchGifs(normalized, validLimit, validOffset);
        GiphySearchResponseDto mapped = mapListPayload(raw, validOffset);
        cache.put(key, mapped);
        return mapped;
    }

    public GiphySearchResponseDto trendingStickers(Integer limit, Integer offset, String clientIp) {
        enforceRateLimit(clientIp);
        int validLimit = validateLimit(limit);
        int validOffset = validateOffset(offset);
        String key = GiphyInMemoryCache.buildKey("stickers_trending", "", validLimit, validOffset);

        Optional<GiphySearchResponseDto> hit = cache.get(key);
        if (hit.isPresent()) return hit.get();

        String raw = apiClient.getTrendingStickers(validLimit, validOffset);
        GiphySearchResponseDto mapped = mapListPayload(raw, validOffset);
        cache.put(key, mapped);
        return mapped;
    }

    public GiphySearchResponseDto searchStickers(String query, Integer limit, Integer offset, String clientIp) {
        enforceRateLimit(clientIp);
        String normalized = validateSearchQuery(query);
        int validLimit = validateLimit(limit);
        int validOffset = validateOffset(offset);
        String key = GiphyInMemoryCache.buildKey("stickers_search", normalized, validLimit, validOffset);

        Optional<GiphySearchResponseDto> hit = cache.get(key);
        if (hit.isPresent()) return hit.get();

        String raw = apiClient.searchStickers(normalized, validLimit, validOffset);
        GiphySearchResponseDto mapped = mapListPayload(raw, validOffset);
        cache.put(key, mapped);
        return mapped;
    }

    public GiphyApiClient.MediaBinary fetchMediaAsset(String id, String kind, String clientIp) {
        if (id == null || !SAFE_ID_PATTERN.matcher(id).matches()) {
            throw new GiphyApiException(400, "INVALID_MEDIA_ID", "Invalid GIF identifier.");
        }
        Optional<GiphyInMemoryCache.MediaUrls> cachedUrls = cache.getMedia(id);
        GiphyInMemoryCache.MediaUrls urls = cachedUrls.orElseGet(() -> {
            enforceRateLimit(clientIp);
            String raw = apiClient.getGifById(id);
            return extractAndRegisterMediaById(raw, id)
                    .orElseThrow(() -> new GiphyApiException(404, "NOT_FOUND", "Requested GIF was not found."));
        });

        String targetUrl = "preview".equalsIgnoreCase(kind) ? urls.previewUrl() : urls.animatedUrl();
        if (targetUrl == null || targetUrl.isBlank()) {
            throw new GiphyApiException(404, "NOT_FOUND", "Requested GIF rendition is unavailable.");
        }
        return apiClient.fetchMediaBytes(targetUrl);
    }

    public GiphySearchResponseDto mapListPayload(String rawJson, int requestedOffset) {
        try {
            JsonNode root = objectMapper.readTree(rawJson);
            JsonNode data = root.path("data");
            List<GiphyItemDto> items = new ArrayList<>();

            if (data.isArray()) {
                for (JsonNode item : data) {
                    mapSingleItem(item).ifPresent(items::add);
                }
            }

            JsonNode pagination = root.path("pagination");
            int totalCount = pagination.path("total_count").asInt(items.size());
            boolean hasMore = !items.isEmpty()
                    && (requestedOffset + items.size()) < totalCount
                    && (requestedOffset + items.size()) <= MAX_OFFSET;

            return new GiphySearchResponseDto(
                    items,
                    items.size(),
                    totalCount,
                    requestedOffset,
                    hasMore,
                    ATTRIBUTION
            );
        } catch (GiphyApiException e) {
            throw e;
        } catch (Exception e) {
            log.warn("[GiphyService] Failed parsing GIPHY response: {}", e.getClass().getSimpleName());
            throw new GiphyApiException(502, "UPSTREAM_PARSE_ERROR", "GIFs are unavailable right now. Bundled stickers still work.");
        }
    }

    private Optional<GiphyInMemoryCache.MediaUrls> extractAndRegisterMediaById(String rawJson, String expectedId) {
        try {
            JsonNode root = objectMapper.readTree(rawJson);
            JsonNode data = root.path("data");
            if (data.isMissingNode() || data.isNull()) return Optional.empty();
            return mapSingleItem(data).flatMap(dto -> cache.getMedia(expectedId));
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private Optional<GiphyItemDto> mapSingleItem(JsonNode node) {
        String id = node.path("id").asText("").trim();
        if (id.isEmpty() || !SAFE_ID_PATTERN.matcher(id).matches()) {
            return Optional.empty();
        }
        String title = node.path("title").asText("").trim();
        JsonNode images = node.path("images");

        // Preview: fixed_width_small or fixed_height_small
        JsonNode previewNode = pickNonEmptyImage(images, "fixed_width_small", "fixed_height_small");
        // Animated: fixed_width or original
        JsonNode animatedNode = pickNonEmptyImage(images, "fixed_width", "original");

        String upstreamPreview = previewNode.path("url").asText("").trim();
        String upstreamAnimated = animatedNode.path("url").asText("").trim();

        if (upstreamPreview.isEmpty()) upstreamPreview = upstreamAnimated;
        if (upstreamAnimated.isEmpty()) upstreamAnimated = upstreamPreview;
        if (upstreamAnimated.isEmpty() || !isValidMediaUrl(upstreamPreview) || !isValidMediaUrl(upstreamAnimated)) {
            return Optional.empty();
        }

        int width = parsePositiveInt(animatedNode.path("width").asText(""),
                parsePositiveInt(previewNode.path("width").asText(""), 200));
        int height = parsePositiveInt(animatedNode.path("height").asText(""),
                parsePositiveInt(previewNode.path("height").asText(""), 200));

        cache.registerMedia(id, new GiphyInMemoryCache.MediaUrls(upstreamPreview, upstreamAnimated));

        return Optional.of(new GiphyItemDto(
                id,
                title,
                "/api/giphy/media/" + id + "?kind=preview",
                "/api/giphy/media/" + id + "?kind=animated",
                width,
                height,
                ATTRIBUTION
        ));
    }

    private static JsonNode pickNonEmptyImage(JsonNode images, String primaryKey, String fallbackKey) {
        JsonNode p = images.path(primaryKey);
        if (!p.path("url").asText("").isBlank()) return p;
        return images.path(fallbackKey);
    }

    private boolean isValidMediaUrl(String raw) {
        try {
            return apiClient.isAllowedUpstreamMediaUri(URI.create(raw));
        } catch (Exception e) {
            return false;
        }
    }

    private static int parsePositiveInt(String val, int fallback) {
        try {
            int parsed = Integer.parseInt(val.trim());
            return parsed > 0 ? parsed : fallback;
        } catch (Exception e) {
            return fallback;
        }
    }

    private void enforceRateLimit(String clientIp) {
        if (!rateLimiter.tryAcquire(clientIp)) {
            throw new GiphyApiException(429, "RATE_LIMITED", "Too many searches. Try again in a minute.");
        }
    }

    public static String validateSearchQuery(String query) {
        if (query == null || query.trim().isEmpty()) {
            throw new GiphyApiException(400, "INVALID_QUERY", "Enter a word to search GIPHY.");
        }
        String normalized = GiphyInMemoryCache.normalizeQuery(query);
        if (normalized.length() > MAX_QUERY_LENGTH) {
            throw new GiphyApiException(400, "INVALID_QUERY", "Search query must be 60 characters or fewer.");
        }
        return normalized;
    }

    public static int validateLimit(Integer limit) {
        if (limit == null) return DEFAULT_LIMIT;
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new GiphyApiException(400, "INVALID_LIMIT", "Limit must be between 1 and 30.");
        }
        return limit;
    }

    public static int validateOffset(Integer offset) {
        if (offset == null) return 0;
        if (offset < 0 || offset > MAX_OFFSET) {
            throw new GiphyApiException(400, "INVALID_OFFSET", "Offset must be between 0 and 4999.");
        }
        return offset;
    }
}
