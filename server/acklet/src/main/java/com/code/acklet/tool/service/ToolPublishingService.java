package com.code.acklet.tool.service;

import com.code.acklet.ai.event.ToolSubmittedEvent;
import com.code.acklet.docs.dto.MediaUploadResponse;
import com.code.acklet.shared.exception.BadRequestException;
import com.code.acklet.shared.exception.ConflictException;
import com.code.acklet.shared.exception.ForbiddenException;
import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.tool.dto.CreateToolRequest;
import com.code.acklet.tool.dto.SaveToolDocumentationRequest;
import com.code.acklet.tool.dto.ToolResponse;
import com.code.acklet.tool.dto.UpdateToolRequest;
import com.code.acklet.tool.entity.Category;
import com.code.acklet.tool.entity.Tool;
import com.code.acklet.tool.entity.Tool.ToolStatus;
import com.code.acklet.tool.entity.ToolDocMedia;
import com.code.acklet.tool.repository.CategoryRepository;
import com.code.acklet.tool.repository.TagRepository;
import com.code.acklet.tool.repository.ToolDocMediaRepository;
import com.code.acklet.tool.repository.ToolRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.code.acklet.event.dto.ToolPublishedEventMessage;
import com.code.acklet.event.publisher.RabbitMqEventPublisher;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Handles the tool publishing lifecycle: DRAFT → PENDING / ACTIVE, structured documentation saves,
 * frozen published snapshots, and tool media uploads.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ToolPublishingService {

    private final ToolRepository toolRepository;
    private final CategoryRepository categoryRepository;
    private final TagRepository tagRepository;
    private final ToolDocMediaRepository toolDocMediaRepository;
    private final ToolDocumentationSupport docSupport;
    private final ApplicationEventPublisher eventPublisher;
    private final RabbitMqEventPublisher rabbitMqEventPublisher;

    // ─── Read & Slug Check ───────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ToolResponse getMyToolDetail(UUID publisherId, String slug) {
        Tool tool = requireOwned(slug, publisherId);
        return docSupport.toPublisherDetailResponse(tool);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> checkSlugAvailability(String rawSlug) {
        String normalized = buildSlug(rawSlug != null ? rawSlug : "");
        if (normalized.isEmpty()) {
            return Map.of("slug", "", "available", false);
        }
        boolean available = toolRepository.findBySlug(normalized).isEmpty();
        return Map.of("slug", normalized, "available", available);
    }

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public Tool createDraft(UUID publisherId, CreateToolRequest req) {
        String slug = buildSlug(req.getSlug() != null && !req.getSlug().isBlank() ? req.getSlug() : req.getName());
        if (slug.isEmpty()) {
            throw new BadRequestException("Tool slug cannot be empty");
        }

        if (toolRepository.findBySlug(slug).isPresent()) {
            throw new ConflictException("A tool with slug '" + slug + "' already exists");
        }

        Category category = categoryRepository.findBySlug(req.getCategorySlug())
                .orElseThrow(() -> new ResourceNotFoundException("Category not found: " + req.getCategorySlug()));

        Tool tool = Tool.builder()
                .name(req.getName().trim())
                .slug(slug)
                .tagline(req.getTagline())
                .description(req.getDescription())
                .category(category)
                .publisherId(publisherId)
                .developer(req.getDeveloper())
                .websiteUrl(sanitizeOptionalUrl(req.getWebsiteUrl(), "websiteUrl"))
                .launchUrl(sanitizeOptionalUrl(req.getLaunchUrl(), "launchUrl"))
                .documentationUrl(sanitizeOptionalUrl(req.getDocumentationUrl(), "documentationUrl"))
                .githubUrl(sanitizeOptionalUrl(req.getGithubUrl(), "githubUrl"))
                .logoUrl(sanitizeOptionalUrl(req.getLogoUrl(), "logoUrl"))
                .coverUrl(sanitizeOptionalUrl(req.getCoverUrl(), "coverUrl"))
                .pricingType(normalizePricingType(req.getPricingType()))
                .isOpenSource(req.isOpenSource())
                .platforms(req.getPlatforms() != null ? req.getPlatforms() : new ArrayList<>())
                .seoTitle(req.getSeoTitle())
                .seoDescription(req.getSeoDescription())
                .docSections(req.getDocSections() != null ? docSupport.serializeDocSections(req.getDocSections()) : "[]")
                .docVersion(1L)
                .status(ToolStatus.DRAFT)
                .build();

        tool = toolRepository.save(tool);
        log.info("Tool DRAFT created: {} by publisher {}", slug, publisherId);
        return tool;
    }

    // ─── Update & Structured Documentation Save ──────────────────────────────

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public Tool update(UUID publisherId, String slug, UpdateToolRequest req) {
        Tool tool = requireOwned(slug, publisherId);
        if (req.getDocVersion() != null && tool.getDocVersion() != null && !req.getDocVersion().equals(tool.getDocVersion())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Tool documentation was modified elsewhere. Please refresh.");
        }

        applyMetadataFields(
                tool,
                req.getName(),
                req.getTagline(),
                req.getDescription(),
                req.getCategorySlug(),
                req.getDeveloper(),
                req.getWebsiteUrl(),
                req.getLaunchUrl(),
                req.getDocumentationUrl(),
                req.getGithubUrl(),
                req.getLogoUrl(),
                req.getCoverUrl(),
                req.getPricingType(),
                req.getIsOpenSource(),
                req.getPlatforms(),
                req.getSeoTitle(),
                req.getSeoDescription()
        );

        if (req.getDocSections() != null) {
            tool.setDocSections(docSupport.serializeDocSections(req.getDocSections()));
        }
        tool.setDocVersion((tool.getDocVersion() != null ? tool.getDocVersion() : 1L) + 1L);
        return toolRepository.save(tool);
    }

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public ToolResponse saveDocumentation(UUID publisherId, String slug, SaveToolDocumentationRequest req) {
        Tool tool = requireOwned(slug, publisherId);
        if (req.getDocVersion() != null && tool.getDocVersion() != null && !req.getDocVersion().equals(tool.getDocVersion())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Tool documentation has a newer saved version. Please reload before saving.");
        }

        applyMetadataFields(
                tool,
                req.getName(),
                req.getTagline(),
                req.getDescription(),
                req.getCategorySlug(),
                req.getDeveloper(),
                req.getWebsiteUrl(),
                req.getLaunchUrl(),
                req.getDocumentationUrl(),
                req.getGithubUrl(),
                req.getLogoUrl(),
                req.getCoverUrl(),
                req.getPricingType(),
                req.getIsOpenSource(),
                req.getPlatforms(),
                req.getSeoTitle(),
                req.getSeoDescription()
        );

        if (req.getDocSections() != null) {
            tool.setDocSections(docSupport.serializeDocSections(req.getDocSections()));
        }
        tool.setDocVersion((tool.getDocVersion() != null ? tool.getDocVersion() : 1L) + 1L);
        Tool saved = toolRepository.save(tool);
        return docSupport.toPublisherDetailResponse(saved);
    }

    private void applyMetadataFields(
            Tool tool,
            String name,
            String tagline,
            String description,
            String categorySlug,
            String developer,
            String websiteUrl,
            String launchUrl,
            String documentationUrl,
            String githubUrl,
            String logoUrl,
            String coverUrl,
            String pricingType,
            Boolean isOpenSource,
            List<String> platforms,
            String seoTitle,
            String seoDescription
    ) {
        if (name != null) {
            String trimmedName = name.trim();
            if (trimmedName.isEmpty()) {
                throw new BadRequestException("Tool name cannot be empty");
            }
            tool.setName(trimmedName);
        }
        if (tagline != null) tool.setTagline(tagline);
        if (description != null) tool.setDescription(description);
        if (developer != null) tool.setDeveloper(developer);
        if (websiteUrl != null) tool.setWebsiteUrl(sanitizeOptionalUrl(websiteUrl, "websiteUrl"));
        if (launchUrl != null) tool.setLaunchUrl(sanitizeOptionalUrl(launchUrl, "launchUrl"));
        if (documentationUrl != null) tool.setDocumentationUrl(sanitizeOptionalUrl(documentationUrl, "documentationUrl"));
        if (githubUrl != null) tool.setGithubUrl(sanitizeOptionalUrl(githubUrl, "githubUrl"));
        if (logoUrl != null) tool.setLogoUrl(sanitizeOptionalUrl(logoUrl, "logoUrl"));
        if (coverUrl != null) tool.setCoverUrl(sanitizeOptionalUrl(coverUrl, "coverUrl"));
        if (pricingType != null) tool.setPricingType(normalizePricingType(pricingType));
        if (isOpenSource != null) tool.setOpenSource(isOpenSource);
        if (platforms != null) tool.setPlatforms(new ArrayList<>(platforms));
        if (seoTitle != null) tool.setSeoTitle(seoTitle);
        if (seoDescription != null) tool.setSeoDescription(seoDescription);

        if (categorySlug != null && !categorySlug.isBlank()) {
            Category category = categoryRepository.findBySlug(categorySlug)
                    .orElseThrow(() -> new ResourceNotFoundException("Category not found: " + categorySlug));
            tool.setCategory(category);
        }
    }

    // ─── Publish / Submit / Unpublish ────────────────────────────────────────

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public ToolResponse publish(UUID publisherId, String slug) {
        Tool tool = requireOwned(slug, publisherId);
        if (tool.getName() == null || tool.getName().isBlank()) {
            throw new BadRequestException("Tool name is required before publishing");
        }
        if (tool.getCategory() == null) {
            throw new BadRequestException("Tool category is required before publishing");
        }

        // Freeze snapshot cleanly so subsequent draft edits do not alter the public page
        tool.setPublishedDocSnapshot(docSupport.buildPublishedSnapshotJson(tool));
        tool.setStatus(ToolStatus.ACTIVE);
        if (tool.getPublishedAt() == null) {
            tool.setPublishedAt(Instant.now());
        }
        Tool saved = toolRepository.save(tool);
        log.info("Tool {} published directly (ACTIVE) by publisher {}", slug, publisherId);

        rabbitMqEventPublisher.publishToolPublished(ToolPublishedEventMessage.builder()
                .toolId(saved.getId())
                .slug(saved.getSlug())
                .name(saved.getName())
                .publisherId(saved.getPublisherId())
                .categorySlug(saved.getCategory() != null ? saved.getCategory().getSlug() : null)
                .build());

        return docSupport.toPublisherDetailResponse(saved);
    }

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public Tool submit(UUID publisherId, String slug) {
        Tool tool = requireOwned(slug, publisherId);
        if (tool.getStatus() != ToolStatus.DRAFT) {
            throw new ConflictException("Only DRAFT tools can be submitted. Current status: " + tool.getStatus());
        }
        tool.setStatus(ToolStatus.PENDING);
        log.info("Tool {} submitted for review by publisher {}", slug, publisherId);
        Tool saved = toolRepository.save(tool);
        eventPublisher.publishEvent(new ToolSubmittedEvent(this, saved));

        rabbitMqEventPublisher.publishToolPublished(ToolPublishedEventMessage.builder()
                .toolId(saved.getId())
                .slug(saved.getSlug())
                .name(saved.getName())
                .publisherId(saved.getPublisherId())
                .categorySlug(saved.getCategory() != null ? saved.getCategory().getSlug() : null)
                .build());

        return saved;
    }

    // ─── Media Upload ────────────────────────────────────────────────────────

    @Transactional
    public MediaUploadResponse uploadToolMedia(UUID publisherId, String slug, MultipartFile file, String expectedType) {
        Tool tool = requireOwned(slug, publisherId);
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Upload file cannot be empty");
        }

        String mediaType = "VIDEO".equalsIgnoreCase(expectedType) ? "VIDEO" : "IMAGE";
        if ("IMAGE".equals(mediaType)) {
            if (file.getSize() > 10L * 1024L * 1024L) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Image must be under 10 MB");
            }
            if (toolDocMediaRepository.countByToolIdAndMediaType(tool.getId(), "IMAGE") >= 40) {
                throw new BadRequestException("Maximum 40 images per tool documentation");
            }
        } else {
            if (file.getSize() > 100L * 1024L * 1024L) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Video must be under 100 MB");
            }
            if (toolDocMediaRepository.countByToolIdAndMediaType(tool.getId(), "VIDEO") >= 5) {
                throw new BadRequestException("Maximum 5 videos per tool documentation");
            }
        }

        String contentType = docSupport.validateMediaMagicBytes(file, mediaType);
        String ext = docSupport.resolveExtension(file.getOriginalFilename(), contentType);
        String filename = UUID.randomUUID() + (ext.isEmpty() ? "" : "." + ext);

        Path uploadDir = Paths.get("uploads", "tools", tool.getId().toString());
        try {
            Files.createDirectories(uploadDir);
            Files.copy(file.getInputStream(), uploadDir.resolve(filename), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            log.error("Failed to store media for tool {}", slug, e);
            throw new RuntimeException("Could not store uploaded media file", e);
        }

        ToolDocMedia media = toolDocMediaRepository.save(ToolDocMedia.builder()
                .toolId(tool.getId())
                .filename(filename)
                .originalFilename(file.getOriginalFilename() != null ? file.getOriginalFilename() : filename)
                .contentType(contentType)
                .sizeBytes(file.getSize())
                .mediaType(mediaType)
                .build());

        return MediaUploadResponse.builder()
                .id(media.getId())
                .url("/api/v1/tools/media/" + filename)
                .filename(filename)
                .originalFilename(media.getOriginalFilename())
                .mediaType(mediaType)
                .sizeBytes(media.getSizeBytes())
                .build();
    }

    // ─── Admin: Approve / Reject ─────────────────────────────────────────────

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public Tool approve(String slug) {
        Tool tool = toolRepository.findBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException("Tool not found: " + slug));
        tool.setStatus(ToolStatus.ACTIVE);
        if (tool.getPublishedAt() == null) {
            tool.setPublishedAt(Instant.now());
        }
        tool.setPublishedDocSnapshot(docSupport.buildPublishedSnapshotJson(tool));
        log.info("Tool {} approved by admin", slug);
        return toolRepository.save(tool);
    }

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public Tool reject(String slug, String reason) {
        Tool tool = toolRepository.findBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException("Tool not found: " + slug));
        tool.setStatus(ToolStatus.REJECTED);
        log.info("Tool {} rejected by admin. Reason: {}", slug, reason);
        return toolRepository.save(tool);
    }

    // ─── Soft Delete ─────────────────────────────────────────────────────────

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public void softDelete(UUID publisherId, String slug) {
        Tool tool = requireOwned(slug, publisherId);
        tool.setStatus(ToolStatus.ARCHIVED);
        tool.setDeletedAt(Instant.now());
        toolRepository.save(tool);
        log.info("Tool {} soft-deleted by publisher {}", slug, publisherId);
    }

    // ─── Publisher tools list ─────────────────────────────────────────────────

    public Page<Tool> getMyTools(UUID publisherId, Pageable pageable) {
        return toolRepository.findByPublisherIdAndDeletedAtIsNull(publisherId, pageable);
    }

    public Page<Tool> getMyTools(UUID publisherId, String query, String status, Pageable pageable) {
        boolean hasQuery = query != null && !query.trim().isEmpty();
        boolean hasStatus = status != null && !status.equalsIgnoreCase("ALL") && !status.trim().isEmpty();

        if (hasQuery && hasStatus) {
            try {
                ToolStatus toolStatus = ToolStatus.valueOf(status.toUpperCase().trim());
                return toolRepository.findByPublisherIdAndStatusAndNameContainingIgnoreCaseAndDeletedAtIsNull(publisherId, toolStatus, query.trim(), pageable);
            } catch (IllegalArgumentException e) {
                return toolRepository.findByPublisherIdAndNameContainingIgnoreCaseAndDeletedAtIsNull(publisherId, query.trim(), pageable);
            }
        } else if (hasQuery) {
            return toolRepository.findByPublisherIdAndNameContainingIgnoreCaseAndDeletedAtIsNull(publisherId, query.trim(), pageable);
        } else if (hasStatus) {
            try {
                ToolStatus toolStatus = ToolStatus.valueOf(status.toUpperCase().trim());
                return toolRepository.findByPublisherIdAndStatusAndDeletedAtIsNull(publisherId, toolStatus, pageable);
            } catch (IllegalArgumentException e) {
                return toolRepository.findByPublisherIdAndDeletedAtIsNull(publisherId, pageable);
            }
        } else {
            return toolRepository.findByPublisherIdAndDeletedAtIsNull(publisherId, pageable);
        }
    }

    // ─── Lifecycle Actions ────────────────────────────────────────────────────

    @Transactional
    public Tool duplicate(UUID publisherId, String slug) {
        Tool source = requireOwned(slug, publisherId);
        String copyName = "Copy of " + source.getName();
        String copySlug = buildSlug(copyName) + "-" + UUID.randomUUID().toString().substring(0, 6);

        Tool copy = Tool.builder()
                .name(copyName)
                .slug(copySlug)
                .tagline(source.getTagline())
                .description(source.getDescription())
                .category(source.getCategory())
                .publisherId(publisherId)
                .developer(source.getDeveloper())
                .websiteUrl(source.getWebsiteUrl())
                .launchUrl(source.getLaunchUrl())
                .documentationUrl(source.getDocumentationUrl())
                .githubUrl(source.getGithubUrl())
                .logoUrl(source.getLogoUrl())
                .coverUrl(source.getCoverUrl())
                .pricingType(source.getPricingType())
                .isOpenSource(source.isOpenSource())
                .platforms(source.getPlatforms() != null ? new ArrayList<>(source.getPlatforms()) : new ArrayList<>())
                .seoTitle(source.getSeoTitle())
                .seoDescription(source.getSeoDescription())
                .docSections(source.getDocSections() != null ? source.getDocSections() : "[]")
                .docVersion(1L)
                .status(ToolStatus.DRAFT)
                .build();

        Tool saved = toolRepository.save(copy);
        log.info("Tool duplicated: {} -> {}", slug, copySlug);
        return saved;
    }

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public Tool unpublish(UUID publisherId, String slug) {
        Tool tool = requireOwned(slug, publisherId);
        tool.setStatus(ToolStatus.DRAFT);
        log.info("Tool {} unpublished by publisher {}", slug, publisherId);
        return toolRepository.save(tool);
    }

    @Transactional
    @CacheEvict(value = "tools_detail", key = "#slug")
    public Tool archive(UUID publisherId, String slug) {
        Tool tool = requireOwned(slug, publisherId);
        tool.setStatus(ToolStatus.ARCHIVED);
        log.info("Tool {} archived by publisher {}", slug, publisherId);
        return toolRepository.save(tool);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private String sanitizeOptionalUrl(String url, String field) {
        if (url == null || url.isBlank()) {
            return null;
        }
        return docSupport.validateSafeUrl(url, field);
    }

    private String normalizePricingType(String pricingType) {
        if (pricingType == null || pricingType.isBlank()) {
            return "FREE";
        }
        String norm = pricingType.trim().toUpperCase();
        if (!ToolDocumentationSupport.ALLOWED_PRICING_TYPES.contains(norm)) {
            throw new BadRequestException("Unsupported pricing model: " + pricingType);
        }
        return norm;
    }

    private Tool requireOwned(String slug, UUID publisherId) {
        Tool tool = toolRepository.findBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException("Tool not found: " + slug));
        if (tool.getPublisherId() != null && !publisherId.equals(tool.getPublisherId())) {
            throw new ForbiddenException("You do not own this tool");
        }
        if (tool.getPublisherId() == null) {
            throw new ForbiddenException("You do not own this tool");
        }
        return tool;
    }

    /** e.g. "JSON Diff Pro" → "json-diff-pro" */
    private String buildSlug(String input) {
        return input.toLowerCase()
                .replaceAll("[^a-z0-9\\s-]", "")
                .replaceAll("\\s+", "-")
                .replaceAll("-{2,}", "-")
                .replaceAll("^-+|-+$", "")
                .strip();
    }
}
