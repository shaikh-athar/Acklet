package com.code.acklet.feedback.service;

import com.code.acklet.feedback.dto.ToolFeedbackRequest;
import com.code.acklet.feedback.dto.ToolFeedbackResponse;
import com.code.acklet.feedback.entity.ToolFeedback;
import com.code.acklet.feedback.entity.ToolFeedbackEvidence;
import com.code.acklet.feedback.repository.ToolFeedbackEvidenceRepository;
import com.code.acklet.feedback.repository.ToolFeedbackRepository;
import com.code.acklet.shared.exception.BadRequestException;
import com.code.acklet.shared.exception.BaseException;
import com.code.acklet.shared.security.RateLimitingService;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.Getter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
@Slf4j
public class ToolFeedbackService {

    public static final int MAX_MESSAGE_LENGTH = 1000;
    public static final int MAX_SUBMISSIONS_PER_HOUR = 5;
    public static final int MAX_QUICK_RATING_PER_TOOL_PER_DAY = 1;
    public static final long MAX_EVIDENCE_BYTES = 5L * 1024L * 1024L;
    public static final int MAX_STEP_ANSWERS_JSON_LENGTH = 4000;
    public static final int HOUR_SECONDS = 3600;
    public static final int DAY_SECONDS = 86400;

    private static final Set<String> ALLOWED_EVIDENCE_CONTENT_TYPES = Set.of(
            "image/png",
            "image/jpeg",
            "image/webp",
            "application/pdf"
    );

    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");

    /**
     * Canonical active tool registry allowlist (mirrors client TOOLS_CONFIG).
     * Aliases resolve to their canonical slug; unknown or removed tools are rejected.
     */
    private static final Map<String, String> ACTIVE_TOOL_ALLOWLIST = Map.ofEntries(
            Map.entry("clipboard", "clipboard"),
            Map.entry("online-clipboard", "clipboard"),
            Map.entry("qr-generator", "qr-generator"),
            Map.entry("qr", "qr-generator"),
            Map.entry("datalens", "datalens"),
            Map.entry("data-lens", "datalens"),
            Map.entry("json-formatter", "datalens"),
            Map.entry("barcode-generator", "barcode-generator"),
            Map.entry("barcode", "barcode-generator"),
            Map.entry("color-studio", "color-studio"),
            Map.entry("colorstudio", "color-studio"),
            Map.entry("color-studio/color-picker", "color-studio/color-picker"),
            Map.entry("color-studio/image-extractor", "color-studio/image-extractor"),
            Map.entry("color-studio/gradient-generator", "color-studio/gradient-generator"),
            Map.entry("color-studio/contrast-checker", "color-studio/contrast-checker"),
            Map.entry("color-studio/palette-generator", "color-studio/palette-generator"),
            Map.entry("color-studio/vision-simulator", "color-studio/vision-simulator"),
            Map.entry("device-studio", "device-studio"),
            Map.entry("devicestudio", "device-studio"),
            Map.entry("device-studio/webcam", "device-studio/webcam"),
            Map.entry("device-studio/microphone", "device-studio/microphone"),
            Map.entry("device-studio/speaker", "device-studio/speaker"),
            Map.entry("device-studio/speed", "device-studio/speed"),
            Map.entry("device-studio/ip", "device-studio/ip"),
            Map.entry("device-studio/screen", "device-studio/screen"),
            Map.entry("device-studio/history", "device-studio/history"),
            Map.entry("temp-email", "temp-email"),
            Map.entry("url-shortener", "url-shortener"),
            Map.entry("urlshortener", "url-shortener"),
            Map.entry("timezone-converter", "timezone-converter"),
            Map.entry("file-converter", "file-converter"),
            Map.entry("image-converter", "image-converter"),
            Map.entry("image-compressor", "image-compressor"),
            Map.entry("background-remover", "background-remover"),
            Map.entry("remove-bg", "background-remover"),
            Map.entry("watermark-remover", "watermark-remover"),
            Map.entry("passport-photo", "passport-photo"),
            Map.entry("photo-metadata", "photo-metadata"),
            Map.entry("pdf-merge", "pdf-merge"),
            Map.entry("pdf-split", "pdf-split"),
            Map.entry("pdf-compress", "pdf-compress"),
            Map.entry("audio-trimmer", "audio-trimmer"),
            Map.entry("audio-converter", "audio-converter"),
            Map.entry("translate-files", "translate-files"),
            Map.entry("file-translator", "translate-files")
    );

    private static final Map<String, String> TOOL_VARIANT_TYPES = Map.ofEntries(
            Map.entry("works well", "Works well"),
            Map.entry("something works well", "Works well"),
            Map.entry("bug or error", "Bug or error"),
            Map.entry("something is not working", "Bug or error"),
            Map.entry("not working", "not working"),
            Map.entry("feature request", "Feature request"),
            Map.entry("i have an idea", "Feature request"),
            Map.entry("unclear instructions", "Unclear instructions")
    );

    private static final Map<String, String> APP_VARIANT_TYPES = Map.ofEntries(
            Map.entry("something works well", "Something works well"),
            Map.entry("works well", "Something works well"),
            Map.entry("something is not working", "Something is not working"),
            Map.entry("not working", "Something is not working"),
            Map.entry("suggestion for acklet", "Suggestion for Acklet"),
            Map.entry("i have an idea", "Suggestion for Acklet"),
            Map.entry("other", "Other")
    );

    private static final Set<String> ALLOWED_ERROR_CODES = Set.of(
            "CAMERA_DENIED",
            "MICROPHONE_DENIED",
            "SPEAKER_FAILED",
            "SCREEN_SHARE_DENIED",
            "CLIPBOARD_PERMISSION_DENIED",
            "CLIPBOARD_EMPTY",
            "FILE_TOO_LARGE",
            "UNSUPPORTED_FORMAT",
            "CONVERSION_FAILED",
            "COMPRESSION_FAILED",
            "VALIDATION_FAILED",
            "NETWORK_ERROR",
            "RATE_LIMITED",
            "PROCESSING_FAILED",
            "EXPORT_FAILED",
            "IMPORT_FAILED"
    );

    private final ToolFeedbackRepository feedbackRepository;
    private final ToolFeedbackEvidenceRepository evidenceRepository;
    private final RateLimitingService rateLimitingService;
    private final ObjectMapper objectMapper;
    private final String ipHashSalt;

    public ToolFeedbackService(
            ToolFeedbackRepository feedbackRepository,
            RateLimitingService rateLimitingService,
            String ipHashSalt
    ) {
        this(feedbackRepository, null, rateLimitingService, new ObjectMapper(), ipHashSalt);
    }

    @Autowired
    public ToolFeedbackService(
            ToolFeedbackRepository feedbackRepository,
            ToolFeedbackEvidenceRepository evidenceRepository,
            RateLimitingService rateLimitingService,
            ObjectMapper objectMapper,
            @Value("${app.feedback.ip-hash-salt:${app.security.encryption.key:acklet-feedback-salt-2026}}") String ipHashSalt
    ) {
        this.feedbackRepository = feedbackRepository;
        this.evidenceRepository = evidenceRepository;
        this.rateLimitingService = rateLimitingService;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
        this.ipHashSalt = ipHashSalt;
    }

    @Transactional
    public Map<String, Object> uploadEvidence(MultipartFile file, String clientIp) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Please select an image or PDF file to upload.");
        }
        if (file.getSize() > MAX_EVIDENCE_BYTES) {
            throw new BadRequestException("Evidence file exceeds the 5 MB limit.");
        }
        String contentType = normalizeEvidenceContentType(file.getContentType(), file.getOriginalFilename());
        if (contentType == null) {
            throw new BadRequestException("Only PNG, JPG, WEBP images and PDF files are supported.");
        }
        String ipHash = hashIp(clientIp);
        if (evidenceRepository != null) {
            Instant oneHourAgo = Instant.now().minus(1, ChronoUnit.HOURS);
            if (evidenceRepository.countByIpHashAndCreatedAtAfter(ipHash, oneHourAgo) >= MAX_SUBMISSIONS_PER_HOUR) {
                throw new FeedbackRateLimitException("Too many file uploads recently. Please try again later.", HOUR_SECONDS);
            }
        }
        String evidenceRedisKey = "feedback:evidence:" + ipHash;
        if (!rateLimitingService.isAllowed(evidenceRedisKey, MAX_SUBMISSIONS_PER_HOUR, HOUR_SECONDS)) {
            long retry = rateLimitingService.getRetryAfterSeconds(evidenceRedisKey, HOUR_SECONDS);
            throw new FeedbackRateLimitException("Too many file uploads recently. Please try again later.", retry);
        }

        String sanitizedFilename = sanitizeFilename(file.getOriginalFilename(), contentType);
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (Exception ex) {
            throw new BadRequestException("Unable to read uploaded file.");
        }

        UUID savedId = UUID.randomUUID();
        if (evidenceRepository != null) {
            ToolFeedbackEvidence saved = evidenceRepository.save(ToolFeedbackEvidence.builder()
                    .ipHash(ipHash)
                    .filename(sanitizedFilename)
                    .contentType(contentType)
                    .sizeBytes((long) bytes.length)
                    .data(bytes)
                    .createdAt(Instant.now())
                    .build());
            savedId = saved.getId();
        }

        return Map.of(
                "evidenceId", savedId,
                "filename", sanitizedFilename,
                "contentType", contentType,
                "sizeBytes", bytes.length
        );
    }

    @Transactional
    public ToolFeedbackResponse submit(ToolFeedbackRequest request, String rawUserAgent, String clientIp) {
        if (request == null) {
            throw new BadRequestException("Feedback payload is required.");
        }

        String scope = normalizeScope(request.getScope());
        String canonicalToolId = resolveToolId(scope, request.getToolId());
        String quickRating = normalizeQuickRating(request.getQuickRating());
        Integer rating = validateRating(request.getRating());
        String stepAnswersJson = serializeStepAnswers(request.getStepAnswers());
        boolean isJourneySubmission = rating != null || stepAnswersJson != null;
        String canonicalType = validateAndNormalizeType(scope, request.getType(), quickRating);
        String sanitizedMessage = validateMessage(request.getMessage(), quickRating, isJourneySubmission);
        String sanitizedEmail = validateEmail(request.getEmail());
        String errorCode = validateErrorCode(scope, request.getErrorCode());
        String pagePath = sanitizePagePath(scope, request.getPagePath());
        String toolVersion = sanitizeToolVersion(scope, request.getToolVersion());
        String locale = sanitizeLocale(request.getLocale());
        String theme = sanitizeTheme(request.getTheme());
        String userAgentFamily = extractUserAgentFamily(rawUserAgent);
        String ipHash = hashIp(clientIp);

        enforceRateLimits(ipHash, scope, canonicalToolId, quickRating);

        ToolFeedbackEvidence matchedEvidence = resolveEvidence(request.getEvidenceId(), ipHash);

        ToolFeedback entity = ToolFeedback.builder()
                .scope(scope)
                .toolId(canonicalToolId)
                .toolVersion(toolVersion)
                .type(canonicalType)
                .message(sanitizedMessage)
                .email(sanitizedEmail)
                .pagePath(pagePath)
                .locale(locale)
                .theme(theme)
                .quickRating(quickRating)
                .errorCode(errorCode)
                .rating(rating)
                .stepAnswers(stepAnswersJson)
                .evidenceFilename(matchedEvidence != null ? matchedEvidence.getFilename() : null)
                .evidenceContentType(matchedEvidence != null ? matchedEvidence.getContentType() : null)
                .evidenceSizeBytes(matchedEvidence != null ? matchedEvidence.getSizeBytes() : null)
                .createdAt(Instant.now())
                .userAgentFamily(userAgentFamily)
                .ipHash(ipHash)
                .build();

        ToolFeedback saved = feedbackRepository.save(entity);
        // Never log message, email, full UA, or raw IP
        log.info("Stored scoped feedback id={} scope={} toolId={} quickRating={}",
                saved.getId(), saved.getScope(), saved.getToolId(), saved.getQuickRating());

        return ToolFeedbackResponse.builder()
                .id(saved.getId())
                .scope(saved.getScope())
                .toolId(saved.getToolId())
                .type(saved.getType())
                .quickRating(saved.getQuickRating())
                .createdAt(saved.getCreatedAt())
                .build();
    }

    private String normalizeScope(String rawScope) {
        if (rawScope == null || rawScope.isBlank()) {
            throw new BadRequestException("Feedback scope is required.");
        }
        String normalized = rawScope.trim().toLowerCase(Locale.ROOT);
        if (!"tool".equals(normalized) && !"app".equals(normalized)) {
            throw new BadRequestException("Invalid feedback scope.");
        }
        return normalized;
    }

    private String resolveToolId(String scope, String rawToolId) {
        if ("app".equals(scope)) {
            return null;
        }
        if (rawToolId == null || rawToolId.isBlank()) {
            throw new BadRequestException("Tool ID is required for tool-scoped feedback.");
        }
        String key = rawToolId.trim().toLowerCase(Locale.ROOT).replaceAll("^/+|/+$", "");
        String canonical = ACTIVE_TOOL_ALLOWLIST.get(key);
        if (canonical == null) {
            throw new BadRequestException("Unknown or unavailable tool ID.");
        }
        return canonical;
    }

    private String normalizeQuickRating(String rawQuickRating) {
        if (rawQuickRating == null || rawQuickRating.isBlank()) {
            return null;
        }
        String normalized = rawQuickRating.trim().toLowerCase(Locale.ROOT);
        if (!"up".equals(normalized) && !"down".equals(normalized)) {
            throw new BadRequestException("Invalid quick rating value.");
        }
        return normalized;
    }

    private String validateAndNormalizeType(String scope, String rawType, String quickRating) {
        if (rawType == null || rawType.isBlank()) {
            if ("up".equals(quickRating)) return "works well";
            if ("down".equals(quickRating)) return "not working";
            throw new BadRequestException("Feedback type is required.");
        }
        String lookup = rawType.trim().toLowerCase(Locale.ROOT);
        String resolved = "tool".equals(scope)
                ? TOOL_VARIANT_TYPES.get(lookup)
                : APP_VARIANT_TYPES.get(lookup);
        if (resolved == null) {
            throw new BadRequestException("Invalid feedback type.");
        }
        return resolved;
    }

    private String validateMessage(String rawMessage, String quickRating, boolean isJourneySubmission) {
        if (rawMessage != null && rawMessage.length() > MAX_MESSAGE_LENGTH) {
            throw new BadRequestException("Message exceeds maximum length of 1000 characters.");
        }
        String trimmed = rawMessage == null ? null : rawMessage.trim();
        if (quickRating == null && !isJourneySubmission && (trimmed == null || trimmed.isEmpty())) {
            throw new BadRequestException("Feedback message is required.");
        }
        return (trimmed == null || trimmed.isEmpty()) ? null : trimmed;
    }

    private Integer validateRating(Integer rawRating) {
        if (rawRating == null) {
            return null;
        }
        if (rawRating < 1 || rawRating > 5) {
            throw new BadRequestException("Rating must be between 1 and 5 stars.");
        }
        return rawRating;
    }

    private String serializeStepAnswers(Map<String, Object> rawStepAnswers) {
        if (rawStepAnswers == null || rawStepAnswers.isEmpty()) {
            return null;
        }
        try {
            String serialized = objectMapper.writeValueAsString(rawStepAnswers);
            if (serialized.length() > MAX_STEP_ANSWERS_JSON_LENGTH) {
                throw new BadRequestException("Structured answers exceed allowed size.");
            }
            return serialized;
        } catch (BadRequestException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BadRequestException("Invalid structured feedback answers.");
        }
    }

    private ToolFeedbackEvidence resolveEvidence(UUID evidenceId, String ipHash) {
        if (evidenceId == null || evidenceRepository == null) {
            return null;
        }
        return evidenceRepository.findById(evidenceId)
                .filter(e -> ipHash.equals(e.getIpHash()))
                .orElse(null);
    }

    private String normalizeEvidenceContentType(String contentType, String originalFilename) {
        String lowerType = contentType == null ? "" : contentType.trim().toLowerCase(Locale.ROOT);
        if ("image/jpg".equals(lowerType)) lowerType = "image/jpeg";
        if (ALLOWED_EVIDENCE_CONTENT_TYPES.contains(lowerType)) {
            return lowerType;
        }
        if (originalFilename != null) {
            String lowerName = originalFilename.toLowerCase(Locale.ROOT);
            if (lowerName.endsWith(".png")) return "image/png";
            if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
            if (lowerName.endsWith(".webp")) return "image/webp";
            if (lowerName.endsWith(".pdf")) return "application/pdf";
        }
        return null;
    }

    private String sanitizeFilename(String originalFilename, String contentType) {
        String fallbackExt = switch (contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            case "application/pdf" -> ".pdf";
            default -> ".jpg";
        };
        if (originalFilename == null || originalFilename.isBlank()) {
            return "evidence" + fallbackExt;
        }
        String base = originalFilename.replaceAll("^.*[/\\\\]", "").replaceAll("[^a-zA-Z0-9._-]", "_");
        if (base.isBlank()) {
            base = "evidence" + fallbackExt;
        }
        return base.length() > 160 ? base.substring(base.length() - 160) : base;
    }

    private String validateEmail(String rawEmail) {
        if (rawEmail == null || rawEmail.isBlank()) {
            return null;
        }
        String trimmed = rawEmail.trim();
        if (trimmed.length() > 255 || !EMAIL_PATTERN.matcher(trimmed).matches()) {
            throw new BadRequestException("Invalid email address format.");
        }
        return trimmed;
    }

    private String validateErrorCode(String scope, String rawErrorCode) {
        if (rawErrorCode == null || rawErrorCode.isBlank()) {
            return null;
        }
        if (!"tool".equals(scope)) {
            return null;
        }
        String normalized = rawErrorCode.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_ERROR_CODES.contains(normalized)) {
            throw new BadRequestException("Invalid error code.");
        }
        return normalized;
    }

    private String sanitizePagePath(String scope, String rawPath) {
        if ("tool".equals(scope)) {
            // Section 3: tool variant sends toolId, version, locale, theme — not arbitrary path
            return null;
        }
        if (rawPath == null || rawPath.isBlank()) {
            return "/";
        }
        String cleaned = rawPath.trim();
        int qIdx = cleaned.indexOf('?');
        if (qIdx >= 0) cleaned = cleaned.substring(0, qIdx);
        int hIdx = cleaned.indexOf('#');
        if (hIdx >= 0) cleaned = cleaned.substring(0, hIdx);
        if (!cleaned.startsWith("/")) {
            cleaned = "/" + cleaned;
        }
        return cleaned.length() > 500 ? cleaned.substring(0, 500) : cleaned;
    }

    private String sanitizeToolVersion(String scope, String rawVersion) {
        if (!"tool".equals(scope) || rawVersion == null || rawVersion.isBlank()) {
            return null;
        }
        String trimmed = rawVersion.trim();
        return trimmed.length() > 32 ? trimmed.substring(0, 32) : trimmed;
    }

    private String sanitizeLocale(String rawLocale) {
        if (rawLocale == null || rawLocale.isBlank()) {
            return "en";
        }
        String trimmed = rawLocale.trim();
        return trimmed.length() > 32 ? trimmed.substring(0, 32) : trimmed;
    }

    private String sanitizeTheme(String rawTheme) {
        if (rawTheme == null || rawTheme.isBlank()) {
            return "dark";
        }
        String normalized = rawTheme.trim().toLowerCase(Locale.ROOT);
        return ("light".equals(normalized) || "dark".equals(normalized)) ? normalized : "dark";
    }

    private void enforceRateLimits(String ipHash, String scope, String toolId, String quickRating) {
        Instant oneHourAgo = Instant.now().minus(1, ChronoUnit.HOURS);
        long dbHourlyCount = feedbackRepository.countByIpHashAndCreatedAtAfter(ipHash, oneHourAgo);
        if (dbHourlyCount >= MAX_SUBMISSIONS_PER_HOUR) {
            throw new FeedbackRateLimitException("Too many feedback submissions. Please try again later.", HOUR_SECONDS);
        }

        if (quickRating != null && "tool".equals(scope) && toolId != null) {
            Instant oneDayAgo = Instant.now().minus(24, ChronoUnit.HOURS);
            boolean alreadyRatedDb = feedbackRepository
                    .existsByIpHashAndToolIdAndQuickRatingIsNotNullAndCreatedAtAfter(ipHash, toolId, oneDayAgo);
            if (alreadyRatedDb) {
                throw new FeedbackRateLimitException("You have already rated this tool recently.", DAY_SECONDS);
            }
            String quickRedisKey = "feedback:quick:" + ipHash + ":" + toolId;
            if (!rateLimitingService.isAllowed(quickRedisKey, MAX_QUICK_RATING_PER_TOOL_PER_DAY, DAY_SECONDS)) {
                long retry = rateLimitingService.getRetryAfterSeconds(quickRedisKey, DAY_SECONDS);
                throw new FeedbackRateLimitException("You have already rated this tool recently.", retry);
            }
        }

        String hourlyRedisKey = "feedback:hour:" + ipHash;
        if (!rateLimitingService.isAllowed(hourlyRedisKey, MAX_SUBMISSIONS_PER_HOUR, HOUR_SECONDS)) {
            long retry = rateLimitingService.getRetryAfterSeconds(hourlyRedisKey, HOUR_SECONDS);
            throw new FeedbackRateLimitException("Too many feedback submissions. Please try again later.", retry);
        }
    }

    public String extractUserAgentFamily(String rawUserAgent) {
        if (rawUserAgent == null || rawUserAgent.isBlank()) {
            return "Unknown";
        }
        String ua = rawUserAgent.toLowerCase(Locale.ROOT);
        if (ua.contains("edg/") || ua.contains("edge/")) return "Edge";
        if (ua.contains("opr/") || ua.contains("opera")) return "Opera";
        if (ua.contains("chrome/") || ua.contains("crios/")) return "Chrome";
        if (ua.contains("firefox/") || ua.contains("fxios/")) return "Firefox";
        if (ua.contains("safari/") && !ua.contains("chrome/")) return "Safari";
        return "Other";
    }

    public String hashIp(String clientIp) {
        String normalizedIp = (clientIp == null || clientIp.isBlank()) ? "unknown" : clientIp.trim();
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            SecretKeySpec keySpec = new SecretKeySpec(ipHashSalt.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
            mac.init(keySpec);
            byte[] digest = mac.doFinal(normalizedIp.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to hash client IP", e);
        }
    }

    @Getter
    public static class FeedbackRateLimitException extends BaseException {
        private final long retryAfterSeconds;

        public FeedbackRateLimitException(String message, long retryAfterSeconds) {
            super(message, HttpStatus.TOO_MANY_REQUESTS);
            this.retryAfterSeconds = retryAfterSeconds;
        }
    }
}
