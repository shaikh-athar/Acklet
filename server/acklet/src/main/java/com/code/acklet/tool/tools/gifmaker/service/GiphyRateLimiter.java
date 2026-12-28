package com.code.acklet.tool.tools.gifmaker.service;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * In-memory sliding-window rate limiter keyed by client IP for GIPHY proxy endpoints.
 */
public class GiphyRateLimiter {

    private record Window(Instant windowStart, AtomicInteger count) {}

    private final Clock clock;
    private final int maxPerMinute;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    public GiphyRateLimiter(Clock clock, int maxPerMinute) {
        this.clock = clock;
        this.maxPerMinute = Math.max(1, maxPerMinute);
    }

    public boolean tryAcquire(String clientIp) {
        String key = (clientIp == null || clientIp.isBlank()) ? "127.0.0.1" : clientIp.trim();
        Instant now = clock.instant();

        if (windows.size() > 2000) {
            for (Map.Entry<String, Window> e : windows.entrySet()) {
                if (now.isAfter(e.getValue().windowStart().plusSeconds(60))) {
                    windows.remove(e.getKey(), e.getValue());
                }
            }
        }

        Window win = windows.compute(key, (k, existing) -> {
            if (existing == null || now.isAfter(existing.windowStart().plusSeconds(60))) {
                return new Window(now, new AtomicInteger(1));
            }
            existing.count().incrementAndGet();
            return existing;
        });

        return win.count().get() <= maxPerMinute;
    }
}
