package com.code.acklet.tool.tools.gifmaker.controller;

import com.code.acklet.tool.tools.gifmaker.client.GiphyApiClient;
import com.code.acklet.tool.tools.gifmaker.dto.GiphyErrorResponse;
import com.code.acklet.tool.tools.gifmaker.dto.GiphySearchResponseDto;
import com.code.acklet.tool.tools.gifmaker.service.GiphyApiException;
import com.code.acklet.tool.tools.gifmaker.service.GiphyService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.time.Duration;

/**
 * Backend proxy endpoints for GIF Maker GIPHY GIF & Sticker discovery and asset streaming.
 * Never logs user search queries or exposes API keys.
 */
@RestController
@RequestMapping("/api/giphy")
@RequiredArgsConstructor
public class GiphyController {

    private final GiphyService giphyService;

    @GetMapping("/trending")
    public ResponseEntity<GiphySearchResponseDto> trendingGifs(
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset,
            HttpServletRequest request
    ) {
        return ResponseEntity.ok(
                giphyService.trendingGifs(limit, offset, extractClientIp(request))
        );
    }

    @GetMapping("/search")
    public ResponseEntity<GiphySearchResponseDto> searchGifs(
            @RequestParam String q,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset,
            HttpServletRequest request
    ) {
        return ResponseEntity.ok(
                giphyService.searchGifs(q, limit, offset, extractClientIp(request))
        );
    }

    @GetMapping("/stickers/trending")
    public ResponseEntity<GiphySearchResponseDto> trendingStickers(
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset,
            HttpServletRequest request
    ) {
        return ResponseEntity.ok(
                giphyService.trendingStickers(limit, offset, extractClientIp(request))
        );
    }

    @GetMapping("/stickers/search")
    public ResponseEntity<GiphySearchResponseDto> searchStickers(
            @RequestParam String q,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset,
            HttpServletRequest request
    ) {
        return ResponseEntity.ok(
                giphyService.searchStickers(q, limit, offset, extractClientIp(request))
        );
    }

    @GetMapping("/media/{id}")
    public ResponseEntity<byte[]> proxyMediaAsset(
            @PathVariable String id,
            @RequestParam(defaultValue = "animated") String kind,
            HttpServletRequest request
    ) {
        GiphyApiClient.MediaBinary media = giphyService.fetchMediaAsset(id, kind, extractClientIp(request));
        MediaType mediaType;
        try {
            mediaType = MediaType.parseMediaType(media.contentType());
        } catch (Exception e) {
            mediaType = MediaType.IMAGE_GIF;
        }
        return ResponseEntity.ok()
                .contentType(mediaType)
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(media.bytes());
    }

    @ExceptionHandler(GiphyApiException.class)
    public ResponseEntity<GiphyErrorResponse> handleGiphyError(GiphyApiException ex) {
        return ResponseEntity.status(ex.getStatus())
                .contentType(MediaType.APPLICATION_JSON)
                .body(new GiphyErrorResponse(ex.getCode(), ex.getMessage()));
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<GiphyErrorResponse> handleBadParams() {
        return ResponseEntity.badRequest()
                .contentType(MediaType.APPLICATION_JSON)
                .body(new GiphyErrorResponse("INVALID_PARAMETER", "Invalid GIPHY search parameters."));
    }

    private static String extractClientIp(HttpServletRequest request) {
        if (request == null) return "127.0.0.1";
        String xf = request.getHeader("X-Forwarded-For");
        if (xf != null && !xf.isBlank()) {
            return xf.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "127.0.0.1";
    }
}
