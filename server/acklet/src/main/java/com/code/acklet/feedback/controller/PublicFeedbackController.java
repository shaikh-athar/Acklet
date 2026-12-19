package com.code.acklet.feedback.controller;

import com.code.acklet.feedback.dto.ToolFeedbackRequest;
import com.code.acklet.feedback.dto.ToolFeedbackResponse;
import com.code.acklet.feedback.service.ToolFeedbackService;
import com.code.acklet.shared.dto.ApiResponse;
import com.code.acklet.shared.exception.BadRequestException;
import com.code.acklet.user.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

@RestController
@RequestMapping("/api/feedback")
@RequiredArgsConstructor
public class PublicFeedbackController {

    private final ToolFeedbackService toolFeedbackService;

    @PostMapping
    public ResponseEntity<ApiResponse<ToolFeedbackResponse>> submitFeedback(
            @RequestBody(required = false) ToolFeedbackRequest request,
            @RequestHeader(value = "User-Agent", required = false) String userAgentHeader,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest httpRequest
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(ApiResponse.error("Please sign in with Google to submit feedback.", null));
        }
        String clientIp = resolveClientIp(httpRequest);
        ToolFeedbackResponse saved = toolFeedbackService.submit(request, userAgentHeader, clientIp);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(saved, "Thank you for your feedback."));
    }

    @PostMapping(value = "/evidence", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<Map<String, Object>>> uploadEvidence(
            @RequestPart("file") MultipartFile file,
            @AuthenticationPrincipal User currentUser,
            HttpServletRequest httpRequest
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(ApiResponse.error("Please sign in with Google to upload feedback evidence.", null));
        }
        String clientIp = resolveClientIp(httpRequest);
        Map<String, Object> result = toolFeedbackService.uploadEvidence(file, clientIp);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(result, "Evidence uploaded."));
    }

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<ApiResponse<Void>> handleBadRequest(BadRequestException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.error(ex.getMessage(), null));
    }

    @ExceptionHandler(ToolFeedbackService.FeedbackRateLimitException.class)
    public ResponseEntity<ApiResponse<Void>> handleRateLimit(ToolFeedbackService.FeedbackRateLimitException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(Math.max(1L, ex.getRetryAfterSeconds())))
                .body(ApiResponse.error(ex.getMessage(), null));
    }

    private String resolveClientIp(HttpServletRequest request) {
        if (request == null) return "unknown";
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            int comma = forwarded.indexOf(',');
            return (comma > 0 ? forwarded.substring(0, comma) : forwarded).trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
