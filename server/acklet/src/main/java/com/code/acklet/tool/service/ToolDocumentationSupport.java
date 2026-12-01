package com.code.acklet.tool.service;

import com.code.acklet.shared.exception.BadRequestException;
import com.code.acklet.tool.dto.ToolResponse;
import com.code.acklet.tool.entity.Tool;
import com.code.acklet.tool.mapper.ToolMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.*;

@Slf4j
@Component
@RequiredArgsConstructor
public class ToolDocumentationSupport {

    public static final Set<String> ALLOWED_SECTION_TYPES = Set.of(
            "overview",
            "features",
            "use_cases",
            "screenshots",
            "video_demo",
            "getting_started",
            "requirements",
            "integrations",
            "shortcuts",
            "troubleshooting",
            "advantages",
            "limitations",
            "security",
            "pricing",
            "pros_cons",
            "alternatives",
            "comparison_table",
            "faq",
            "cta",
            "changelog",
            "custom"
    );

    public static final Set<String> ALLOWED_PRICING_TYPES = Set.of(
            "FREE", "FREEMIUM", "PAID", "SUBSCRIPTION", "OPEN_SOURCE", "CUSTOM", "CONTACT"
    );

    private final ObjectMapper objectMapper;
    private final ToolMapper toolMapper;

    public List<JsonNode> parseDocSections(String json) {
        List<JsonNode> result = new ArrayList<>();
        if (json == null || json.isBlank()) {
            return result;
        }
        try {
            JsonNode node = objectMapper.readTree(json);
            if (node != null && node.isArray()) {
                node.forEach(result::add);
            }
        } catch (Exception e) {
            log.warn("Failed to parse docSections JSON: {}", e.getMessage());
        }
        return result;
    }

    public String serializeDocSections(List<JsonNode> sections) {
        if (sections == null) {
            return "[]";
        }
        if (sections.size() > 100) {
            throw new BadRequestException("Tool documentation cannot exceed 100 sections");
        }
        for (JsonNode sec : sections) {
            if (sec == null || !sec.isObject()) {
                throw new BadRequestException("Each documentation section must be a JSON object");
            }
            String type = sec.path("type").asText("");
            if (!ALLOWED_SECTION_TYPES.contains(type)) {
                throw new BadRequestException("Unsupported documentation section type: " + type);
            }
            String serialized = sec.toString();
            if (serialized.length() > 80_000) {
                throw new BadRequestException("Individual documentation section is too large");
            }
            validateEmbeddedUrls(sec);
        }
        try {
            return objectMapper.writeValueAsString(sections);
        } catch (Exception e) {
            throw new BadRequestException("Failed to serialize tool documentation sections");
        }
    }

    private void validateEmbeddedUrls(JsonNode node) {
        if (node == null) return;
        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String key = entry.getKey();
                JsonNode val = entry.getValue();
                if (val.isTextual() && (key.equalsIgnoreCase("url")
                        || key.equalsIgnoreCase("logoUrl")
                        || key.equalsIgnoreCase("videoUrl")
                        || key.equalsIgnoreCase("embedUrl")
                        || key.equalsIgnoreCase("ctaUrl")
                        || key.equalsIgnoreCase("websiteUrl")
                        || key.equalsIgnoreCase("href"))) {
                    String raw = val.asText().trim();
                    if (!raw.isEmpty()) {
                        validateSafeUrl(raw, key);
                    }
                } else {
                    validateEmbeddedUrls(val);
                }
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                validateEmbeddedUrls(child);
            }
        }
    }

    public String validateSafeUrl(String rawUrl, String fieldLabel) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return "";
        }
        String trimmed = rawUrl.trim();
        if (trimmed.startsWith("/api/v1/tools/media/")
                || trimmed.startsWith("/api/v1/docs/media/")
                || trimmed.startsWith("/tools/")
                || trimmed.startsWith("/docs/")
                || trimmed.startsWith("/assets/")
                || trimmed.startsWith("#")) {
            return trimmed;
        }
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
            if (!scheme.equals("http") && !scheme.equals("https")) {
                throw new BadRequestException("Invalid URL scheme for " + fieldLabel + ": only http(s) URLs are allowed");
            }
            if (uri.getHost() == null || uri.getHost().isBlank()) {
                throw new BadRequestException("Invalid URL host for " + fieldLabel);
            }
            return trimmed;
        } catch (IllegalArgumentException e) {
            throw new BadRequestException("Invalid URL format for " + fieldLabel);
        }
    }

    public String buildPublishedSnapshotJson(Tool tool) {
        ObjectNode root = objectMapper.createObjectNode();
        root.put("name", tool.getName() != null ? tool.getName() : "");
        if (tool.getTagline() != null) root.put("tagline", tool.getTagline());
        if (tool.getDescription() != null) root.put("description", tool.getDescription());
        if (tool.getCategory() != null) {
            root.put("categoryName", tool.getCategory().getName());
            root.put("categorySlug", tool.getCategory().getSlug());
        }
        if (tool.getDeveloper() != null) root.put("developer", tool.getDeveloper());
        if (tool.getWebsiteUrl() != null) root.put("websiteUrl", tool.getWebsiteUrl());
        if (tool.getLaunchUrl() != null) root.put("launchUrl", tool.getLaunchUrl());
        if (tool.getDocumentationUrl() != null) root.put("documentationUrl", tool.getDocumentationUrl());
        if (tool.getGithubUrl() != null) root.put("githubUrl", tool.getGithubUrl());
        if (tool.getLogoUrl() != null) root.put("logoUrl", tool.getLogoUrl());
        if (tool.getCoverUrl() != null) root.put("coverUrl", tool.getCoverUrl());
        if (tool.getPricingType() != null) root.put("pricingType", tool.getPricingType());
        root.put("isOpenSource", tool.isOpenSource());
        if (tool.getSeoTitle() != null) root.put("seoTitle", tool.getSeoTitle());
        if (tool.getSeoDescription() != null) root.put("seoDescription", tool.getSeoDescription());
        root.set("platforms", objectMapper.valueToTree(tool.getPlatforms() != null ? tool.getPlatforms() : List.of()));
        root.set("docSections", objectMapper.valueToTree(parseDocSections(tool.getDocSections())));
        try {
            return objectMapper.writeValueAsString(root);
        } catch (Exception e) {
            throw new BadRequestException("Failed to build published tool snapshot");
        }
    }

    public ToolResponse toPublisherDetailResponse(Tool tool) {
        ToolResponse res = toolMapper.toToolResponse(tool);
        res.setDocSections(parseDocSections(tool.getDocSections()));
        res.setDocVersion(tool.getDocVersion() != null ? tool.getDocVersion() : 1L);
        res.setPublishedAt(tool.getPublishedAt());
        res.setCreatedAt(tool.getCreatedAt());
        res.setUpdatedAt(tool.getUpdatedAt());
        res.setHasUnpublishedChanges(computeHasUnpublishedChanges(tool));
        return res;
    }

    public ToolResponse toPublicDetailResponse(Tool tool) {
        ToolResponse res = toolMapper.toToolResponse(tool);
        res.setDocVersion(tool.getDocVersion() != null ? tool.getDocVersion() : 1L);
        res.setPublishedAt(tool.getPublishedAt());
        res.setCreatedAt(tool.getCreatedAt());
        res.setUpdatedAt(tool.getUpdatedAt());
        res.setHasUnpublishedChanges(false);

        if (tool.getPublishedDocSnapshot() != null && !tool.getPublishedDocSnapshot().isBlank()) {
            try {
                JsonNode snap = objectMapper.readTree(tool.getPublishedDocSnapshot());
                if (snap.hasNonNull("name")) res.setName(snap.get("name").asText());
                if (snap.has("tagline")) res.setTagline(snap.get("tagline").isNull() ? null : snap.get("tagline").asText());
                if (snap.has("description")) res.setDescription(snap.get("description").isNull() ? null : snap.get("description").asText());
                if (snap.hasNonNull("categoryName")) res.setCategoryName(snap.get("categoryName").asText());
                if (snap.hasNonNull("categorySlug")) res.setCategorySlug(snap.get("categorySlug").asText());
                if (snap.has("developer")) res.setDeveloper(snap.get("developer").isNull() ? null : snap.get("developer").asText());
                if (snap.has("websiteUrl")) res.setWebsiteUrl(snap.get("websiteUrl").isNull() ? null : snap.get("websiteUrl").asText());
                if (snap.has("launchUrl")) res.setLaunchUrl(snap.get("launchUrl").isNull() ? null : snap.get("launchUrl").asText());
                if (snap.has("documentationUrl")) res.setDocumentationUrl(snap.get("documentationUrl").isNull() ? null : snap.get("documentationUrl").asText());
                if (snap.has("githubUrl")) res.setGithubUrl(snap.get("githubUrl").isNull() ? null : snap.get("githubUrl").asText());
                if (snap.has("logoUrl")) res.setLogoUrl(snap.get("logoUrl").isNull() ? null : snap.get("logoUrl").asText());
                if (snap.has("coverUrl")) res.setCoverUrl(snap.get("coverUrl").isNull() ? null : snap.get("coverUrl").asText());
                if (snap.has("pricingType")) res.setPricingType(snap.get("pricingType").isNull() ? null : snap.get("pricingType").asText());
                if (snap.has("isOpenSource")) res.setOpenSource(snap.get("isOpenSource").asBoolean(res.isOpenSource()));
                if (snap.has("seoTitle")) res.setSeoTitle(snap.get("seoTitle").isNull() ? null : snap.get("seoTitle").asText());
                if (snap.has("seoDescription")) res.setSeoDescription(snap.get("seoDescription").isNull() ? null : snap.get("seoDescription").asText());
                if (snap.has("platforms") && snap.get("platforms").isArray()) {
                    List<String> platforms = new ArrayList<>();
                    snap.get("platforms").forEach(p -> { if (p.isTextual()) platforms.add(p.asText()); });
                    res.setPlatforms(platforms);
                }
                if (snap.has("docSections") && snap.get("docSections").isArray()) {
                    List<JsonNode> sections = new ArrayList<>();
                    snap.get("docSections").forEach(sections::add);
                    res.setDocSections(sections);
                } else {
                    res.setDocSections(List.of());
                }
                return res;
            } catch (Exception e) {
                log.warn("Failed to read published snapshot for tool {}, falling back to columns", tool.getSlug(), e);
            }
        }

        res.setDocSections(parseDocSections(tool.getDocSections()));
        return res;
    }

    private boolean computeHasUnpublishedChanges(Tool tool) {
        if (tool.getStatus() != Tool.ToolStatus.ACTIVE || tool.getPublishedDocSnapshot() == null || tool.getPublishedDocSnapshot().isBlank()) {
            return tool.getStatus() == Tool.ToolStatus.ACTIVE && !parseDocSections(tool.getDocSections()).isEmpty();
        }
        String current = buildPublishedSnapshotJson(tool);
        return !current.equals(tool.getPublishedDocSnapshot());
    }

    public String validateMediaMagicBytes(MultipartFile file, String mediaType) {
        try (InputStream is = file.getInputStream()) {
            byte[] header = new byte[12];
            int bytesRead = is.read(header);
            if (bytesRead < 4) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Invalid or empty file content");
            }
            if ("IMAGE".equals(mediaType)) {
                if (header[0] == (byte) 0xFF && header[1] == (byte) 0xD8 && header[2] == (byte) 0xFF) return "image/jpeg";
                if (header[0] == (byte) 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47) return "image/png";
                if (header[0] == 0x47 && header[1] == 0x49 && header[2] == 0x46 && header[3] == 0x38) return "image/gif";
                if (bytesRead >= 12 && header[0] == 'R' && header[1] == 'I' && header[2] == 'F' && header[3] == 'F'
                        && header[8] == 'W' && header[9] == 'E' && header[10] == 'B' && header[11] == 'P') {
                    return "image/webp";
                }
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only JPEG, PNG, WebP, or GIF image files are permitted");
            }
            if (bytesRead >= 8 && header[4] == 'f' && header[5] == 't' && header[6] == 'y' && header[7] == 'p') return "video/mp4";
            if (header[0] == 0x1A && header[1] == 0x45 && header[2] == (byte) 0xDF && header[3] == (byte) 0xA3) return "video/webm";
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only MP4 and WebM video files are permitted");
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Could not read uploaded file");
        }
    }

    public String resolveExtension(String originalFilename, String contentType) {
        return switch (contentType) {
            case "image/jpeg" -> "jpg";
            case "image/png" -> "png";
            case "image/webp" -> "webp";
            case "image/gif" -> "gif";
            case "video/mp4" -> "mp4";
            case "video/webm" -> "webm";
            default -> (originalFilename != null && originalFilename.contains("."))
                    ? originalFilename.substring(originalFilename.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)
                    : "bin";
        };
    }
}
