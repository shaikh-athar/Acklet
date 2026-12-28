package com.code.acklet.tool.tools.gifmaker;

import com.code.acklet.tool.tools.gifmaker.client.GiphyApiClient;
import com.code.acklet.tool.tools.gifmaker.config.GiphyProperties;
import com.code.acklet.tool.tools.gifmaker.controller.GiphyController;
import com.code.acklet.tool.tools.gifmaker.dto.GiphySearchResponseDto;
import com.code.acklet.tool.tools.gifmaker.service.GiphyApiException;
import com.code.acklet.tool.tools.gifmaker.service.GiphyService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.converter.ByteArrayHttpMessageConverter;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class GiphyServiceAndClientTest {

    static class MutableClock extends Clock {
        private Instant current;

        MutableClock(Instant start) {
            this.current = start;
        }

        void advance(Duration d) {
            this.current = this.current.plus(d);
        }

        @Override
        public ZoneId getZone() {
            return ZoneId.of("UTC");
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return current;
        }
    }

    private HttpServer mockGiphyServer;
    private String baseUrl;
    private GiphyProperties props;
    private MutableClock clock;
    private GiphyService service;
    private MockMvc mockMvc;

    private final List<String> recordedRequests = new CopyOnWriteArrayList<>();
    private final AtomicInteger statusToReturn = new AtomicInteger(200);
    private final AtomicReference<String> jsonBody = new AtomicReference<>("");
    private final AtomicInteger artificialDelayMs = new AtomicInteger(0);

    private static final byte[] SAMPLE_GIF_BYTES = "GIF89a\u0001\u0000\u0001\u0000\u0000\u0000\u0000;".getBytes(StandardCharsets.US_ASCII);

    @BeforeEach
    void setUp() throws IOException {
        mockGiphyServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockGiphyServer.createContext("/", exchange -> {
            int delay = artificialDelayMs.get();
            if (delay > 0) {
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException ignored) {}
            }
            String uri = exchange.getRequestURI().toString();
            recordedRequests.add(uri);
            if (uri.startsWith("/media-bin/")) {
                exchange.getResponseHeaders().add("Content-Type", "image/gif");
                exchange.sendResponseHeaders(200, SAMPLE_GIF_BYTES.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(SAMPLE_GIF_BYTES);
                }
                return;
            }
            byte[] bytes = jsonBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(statusToReturn.get(), bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        });
        mockGiphyServer.start();

        baseUrl = "http://localhost:" + mockGiphyServer.getAddress().getPort();
        props = new GiphyProperties();
        props.setApiKey("SECRET_TEST_GIPHY_KEY_999");
        props.setBaseUrl(baseUrl);
        props.setRating("g");
        props.setTimeout(Duration.ofMillis(400));
        props.setCacheTtl(Duration.ofMinutes(5));
        props.setRateLimitPerMinute(10);

        clock = new MutableClock(Instant.parse("2026-12-28T05:00:00Z"));
        GiphyApiClient apiClient = new GiphyApiClient(props);
        service = new GiphyService(props, apiClient, new ObjectMapper(), clock);
        mockMvc = MockMvcBuilders.standaloneSetup(new GiphyController(service))
                .setMessageConverters(new ByteArrayHttpMessageConverter(), new MappingJackson2HttpMessageConverter())
                .build();

        jsonBody.set("""
                {
                  "data": [
                    {
                      "id": "abc123",
                      "title": "Happy Cat",
                      "bitly_url": "https://raw.giphy.internal/strip-me",
                      "images": {
                        "fixed_width_small": { "url": "%s/media-bin/abc123-small.gif", "width": "100", "height": "80" },
                        "fixed_width": { "url": "%s/media-bin/abc123-fixed.gif", "width": "200", "height": "160" }
                      }
                    },
                    {
                      "id": "def456",
                      "title": "Fallback Stickers",
                      "images": {
                        "fixed_height_small": { "url": "%s/media-bin/def456-hsmall.gif", "width": "120", "height": "100" },
                        "original": { "url": "%s/media-bin/def456-orig.gif", "width": "480", "height": "400" }
                      }
                    }
                  ],
                  "pagination": { "total_count": 120, "count": 2, "offset": 0 }
                }
                """.formatted(baseUrl, baseUrl, baseUrl, baseUrl));
    }

    @AfterEach
    void tearDown() {
        if (mockGiphyServer != null) {
            mockGiphyServer.stop(0);
        }
    }

    @Test
    void enforcesRatingGOnEveryOutgoingRequestAndMapsSampleCleanlyWithoutSecretOrRawFields() throws Exception {
        MvcResult trendingRes = mockMvc.perform(get("/api/giphy/trending")
                        .accept(MediaType.APPLICATION_JSON)
                        .param("limit", "10")
                        .param("offset", "0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].id").value("abc123"))
                .andExpect(jsonPath("$.items[0].previewUrl").value("/api/giphy/media/abc123?kind=preview"))
                .andExpect(jsonPath("$.items[0].animatedUrl").value("/api/giphy/media/abc123?kind=animated"))
                .andExpect(jsonPath("$.items[0].width").value(200))
                .andExpect(jsonPath("$.items[0].height").value(160))
                .andExpect(jsonPath("$.items[0].attribution").value("Powered by GIPHY"))
                .andExpect(jsonPath("$.items[1].previewUrl").value("/api/giphy/media/def456?kind=preview"))
                .andExpect(jsonPath("$.items[1].animatedUrl").value("/api/giphy/media/def456?kind=animated"))
                .andReturn();

        String trendingJson = trendingRes.getResponse().getContentAsString();
        assertFalse(trendingJson.contains("SECRET_TEST_GIPHY_KEY_999"));
        assertFalse(trendingJson.contains("bitly_url"));

        mockMvc.perform(get("/api/giphy/search").param("q", "funny cat").param("limit", "5").param("offset", "5"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/giphy/stickers/trending"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/giphy/stickers/search").param("q", "fire"))
                .andExpect(status().isOk());

        assertEquals(4, recordedRequests.size());
        for (String reqUri : recordedRequests) {
            assertTrue(reqUri.contains("rating=g"), "Expected rating=g on request: " + reqUri);
            assertTrue(reqUri.contains("api_key=SECRET_TEST_GIPHY_KEY_999"));
        }

        // Proxied asset route streams decoded GIF bytes through backend cleanly
        mockMvc.perform(get("/api/giphy/media/abc123").param("kind", "animated"))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/gif"))
                .andExpect(content().bytes(SAMPLE_GIF_BYTES));
    }

    @Test
    void validatesQueryLimitAndOffsetBoundaries() {
        assertThrows(GiphyApiException.class, () -> service.searchGifs("   ", 10, 0, "1.1.1.1"));
        assertThrows(GiphyApiException.class, () -> service.searchGifs("a".repeat(61), 10, 0, "1.1.1.1"));
        assertThrows(GiphyApiException.class, () -> service.searchGifs("ok", 0, 0, "1.1.1.1"));
        assertThrows(GiphyApiException.class, () -> service.searchGifs("ok", 31, 0, "1.1.1.1"));
        assertThrows(GiphyApiException.class, () -> service.searchGifs("ok", 10, -1, "1.1.1.1"));
        assertThrows(GiphyApiException.class, () -> service.searchGifs("ok", 10, 5000, "1.1.1.1"));

        // Exact boundary 60 chars, limit 30, offset 4999 passes
        GiphySearchResponseDto ok = service.searchGifs("a".repeat(60), 30, 4999, "1.1.1.1");
        assertEquals(2, ok.items().size());
    }

    @Test
    void cachesNormalizedKeysForFiveMinutesAndExpiresDeterministically() {
        service.searchGifs("  Funny   Cat ", 20, 0, "2.2.2.2");
        service.searchGifs("funny cat", 20, 0, "2.2.2.2");
        assertEquals(1, recordedRequests.size(), "Expected cache hit across whitespace/case variants");

        clock.advance(Duration.ofMinutes(4));
        service.searchGifs("FUNNY CAT", 20, 0, "2.2.2.2");
        assertEquals(1, recordedRequests.size(), "Still within 5m TTL");

        clock.advance(Duration.ofMinutes(1).plusSeconds(1));
        service.searchGifs("funny cat", 20, 0, "2.2.2.2");
        assertEquals(2, recordedRequests.size(), "Expected cache expiry after 5m");
    }

    @Test
    void mapsUpstreamErrorsTimeoutsAndRateLimitsWithoutLeakingSecrets() throws Exception {
        statusToReturn.set(500);
        GiphyApiException err500 = assertThrows(
                GiphyApiException.class,
                () -> service.trendingGifs(10, 0, "3.3.3.3")
        );
        assertEquals(502, err500.getStatus());
        assertFalse(err500.getMessage().contains("SECRET_TEST_GIPHY_KEY_999"));

        statusToReturn.set(429);
        GiphyApiException err429 = assertThrows(
                GiphyApiException.class,
                () -> service.trendingGifs(10, 0, "3.3.3.4")
        );
        assertEquals(429, err429.getStatus());

        statusToReturn.set(200);
        artificialDelayMs.set(700);
        GiphyApiException timeoutEx = assertThrows(
                GiphyApiException.class,
                () -> service.trendingGifs(10, 0, "3.3.3.5")
        );
        assertEquals(504, timeoutEx.getStatus());

        // Per-client IP rate limit (configured max 10/min in test setup)
        artificialDelayMs.set(0);
        for (int i = 0; i < 10; i++) {
            service.searchGifs("q" + i, 5, 0, "9.9.9.9");
        }
        mockMvc.perform(get("/api/giphy/search").param("q", "q11").header("X-Forwarded-For", "9.9.9.9"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
                .andExpect(jsonPath("$.message").value("Too many searches. Try again in a minute."));
    }
}
