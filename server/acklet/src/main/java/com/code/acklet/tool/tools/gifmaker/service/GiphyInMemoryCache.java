package com.code.acklet.tool.tools.gifmaker.service;

import com.code.acklet.tool.tools.gifmaker.dto.GiphySearchResponseDto;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Bounded in-memory cache for mapped GIPHY search/trending responses (5-minute TTL)
 * and verified upstream media URLs per item id.
 */
public class GiphyInMemoryCache {

    public record MediaUrls(String previewUrl, String animatedUrl) {}

    private record CacheEntry(GiphySearchResponseDto payload, Instant expiresAt) {}
    private record MediaEntry(MediaUrls urls, Instant expiresAt) {}

    private final Clock clock;
    private final Duration ttl;
    private final int maxEntries;
    private final ConcurrentHashMap<String, CacheEntry> searchCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, MediaEntry> mediaCache = new ConcurrentHashMap<>();

    public GiphyInMemoryCache(Clock clock, Duration ttl, int maxEntries) {
        this.clock = clock;
        this.ttl = ttl;
        this.maxEntries = Math.max(10, maxEntries);
    }

    public static String normalizeQuery(String query) {
        if (query == null) return "";
        return query.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    public static String buildKey(String endpoint, String query, int limit, int offset) {
        return endpoint + "|" + normalizeQuery(query) + "|" + limit + "|" + offset;
    }

    public Optional<GiphySearchResponseDto> get(String key) {
        CacheEntry entry = searchCache.get(key);
        if (entry == null) {
            return Optional.empty();
        }
        Instant now = clock.instant();
        if (!now.isBefore(entry.expiresAt())) {
            searchCache.remove(key, entry);
            return Optional.empty();
        }
        return Optional.of(entry.payload());
    }

    public void put(String key, GiphySearchResponseDto payload) {
        Instant now = clock.instant();
        if (searchCache.size() >= maxEntries) {
            evictExpiredAndExcess(searchCache, now);
        }
        searchCache.put(key, new CacheEntry(payload, now.plus(ttl)));
    }

    public void registerMedia(String id, MediaUrls urls) {
        if (id == null || id.isBlank() || urls == null) return;
        Instant now = clock.instant();
        if (mediaCache.size() >= maxEntries * 4) {
            evictExpiredAndExcess(mediaCache, now);
        }
        // Keep upstream media mapping slightly longer than search TTL so an opened layer still exports
        mediaCache.put(id, new MediaEntry(urls, now.plus(ttl.multipliedBy(3))));
    }

    public Optional<MediaUrls> getMedia(String id) {
        MediaEntry entry = mediaCache.get(id);
        if (entry == null) return Optional.empty();
        Instant now = clock.instant();
        if (!now.isBefore(entry.expiresAt())) {
            mediaCache.remove(id, entry);
            return Optional.empty();
        }
        return Optional.of(entry.urls());
    }

    private <V> void evictExpiredAndExcess(ConcurrentHashMap<String, V> map, Instant now) {
        for (Map.Entry<String, V> e : map.entrySet()) {
            Instant exp = e.getValue() instanceof CacheEntry ce
                    ? ce.expiresAt()
                    : ((MediaEntry) e.getValue()).expiresAt();
            if (!now.isBefore(exp)) {
                map.remove(e.getKey(), e.getValue());
            }
        }
        if (map.size() >= maxEntries) {
            int toDrop = Math.max(1, map.size() / 4);
            for (String k : map.keySet()) {
                map.remove(k);
                if (--toDrop <= 0) break;
            }
        }
    }
}
