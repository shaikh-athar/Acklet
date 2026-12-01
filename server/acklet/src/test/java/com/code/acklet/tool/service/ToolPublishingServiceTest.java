package com.code.acklet.tool.service;

import com.code.acklet.event.publisher.RabbitMqEventPublisher;
import com.code.acklet.shared.exception.BadRequestException;
import com.code.acklet.shared.exception.ForbiddenException;
import com.code.acklet.tool.dto.SaveToolDocumentationRequest;
import com.code.acklet.tool.dto.ToolResponse;
import com.code.acklet.tool.entity.Category;
import com.code.acklet.tool.entity.Tool;
import com.code.acklet.tool.mapper.ToolMapper;
import com.code.acklet.tool.repository.CategoryRepository;
import com.code.acklet.tool.repository.TagRepository;
import com.code.acklet.tool.repository.ToolDocMediaRepository;
import com.code.acklet.tool.repository.ToolRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ToolPublishingServiceTest {

    @Mock private ToolRepository toolRepository;
    @Mock private CategoryRepository categoryRepository;
    @Mock private TagRepository tagRepository;
    @Mock private ToolDocMediaRepository toolDocMediaRepository;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private RabbitMqEventPublisher rabbitMqEventPublisher;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private ToolDocumentationSupport docSupport;
    private ToolPublishingService service;

    private UUID ownerId;
    private UUID otherId;
    private Category category;

    @BeforeEach
    void setUp() {
        ownerId = UUID.randomUUID();
        otherId = UUID.randomUUID();
        category = new Category();
        category.setId(UUID.randomUUID());
        category.setName("Developer Tools");
        category.setSlug("developer-tools");

        ToolMapper mapper = new ToolMapper() {
            @Override
            public com.code.acklet.tool.dto.CategoryResponse toCategoryResponse(Category c) { return null; }

            @Override
            public ToolResponse toToolResponse(Tool tool) {
                return ToolResponse.builder()
                        .id(tool.getId())
                        .categoryId(tool.getCategory() != null ? tool.getCategory().getId() : null)
                        .categoryName(tool.getCategory() != null ? tool.getCategory().getName() : null)
                        .categorySlug(tool.getCategory() != null ? tool.getCategory().getSlug() : null)
                        .name(tool.getName())
                        .slug(tool.getSlug())
                        .tagline(tool.getTagline())
                        .description(tool.getDescription())
                        .developer(tool.getDeveloper())
                        .websiteUrl(tool.getWebsiteUrl())
                        .launchUrl(tool.getLaunchUrl())
                        .githubUrl(tool.getGithubUrl())
                        .documentationUrl(tool.getDocumentationUrl())
                        .logoUrl(tool.getLogoUrl())
                        .coverUrl(tool.getCoverUrl())
                        .pricingType(tool.getPricingType())
                        .isOpenSource(tool.isOpenSource())
                        .platforms(tool.getPlatforms())
                        .seoTitle(tool.getSeoTitle())
                        .seoDescription(tool.getSeoDescription())
                        .status(tool.getStatus() != null ? tool.getStatus().name() : null)
                        .publisherId(tool.getPublisherId())
                        .build();
            }
        };

        docSupport = new ToolDocumentationSupport(objectMapper, mapper);
        service = new ToolPublishingService(
                toolRepository,
                categoryRepository,
                tagRepository,
                toolDocMediaRepository,
                docSupport,
                eventPublisher,
                rabbitMqEventPublisher
        );
    }

    @Test
    void saveDocumentationEnforcesOptimisticLockAndUrlSafety() throws Exception {
        Tool draft = Tool.builder()
                .id(UUID.randomUUID())
                .name("DataLens")
                .slug("datalens")
                .category(category)
                .publisherId(ownerId)
                .status(Tool.ToolStatus.DRAFT)
                .docVersion(2L)
                .docSections("[]")
                .build();

        when(toolRepository.findBySlug("datalens")).thenReturn(Optional.of(draft));
        when(toolRepository.save(any(Tool.class))).thenAnswer(inv -> inv.getArgument(0));

        // 1. Stale version triggers 409 CONFLICT
        SaveToolDocumentationRequest stale = new SaveToolDocumentationRequest();
        stale.setDocVersion(1L);
        stale.setName("DataLens");
        ResponseStatusException conflict = assertThrows(ResponseStatusException.class,
                () -> service.saveDocumentation(ownerId, "datalens", stale));
        assertEquals(HttpStatus.CONFLICT, conflict.getStatusCode());

        // 2. Non-owner is rejected
        SaveToolDocumentationRequest valid = new SaveToolDocumentationRequest();
        valid.setDocVersion(2L);
        valid.setName("DataLens Pro");
        valid.setLaunchUrl("https://acklet.com/datalens");
        valid.setPlatforms(List.of("Web", "CLI"));
        valid.setDocSections(List.of(objectMapper.readTree("{\"id\":\"s1\",\"type\":\"overview\",\"title\":\"Overview\",\"body\":\"Fast JSON toolkit\"}")));
        assertThrows(ForbiddenException.class, () -> service.saveDocumentation(otherId, "datalens", valid));

        // 3. Unsafe javascript: URL inside section is blocked
        SaveToolDocumentationRequest xss = new SaveToolDocumentationRequest();
        xss.setDocVersion(2L);
        xss.setDocSections(List.of(objectMapper.readTree("{\"id\":\"s2\",\"type\":\"cta\",\"title\":\"CTA\",\"ctaUrl\":\"javascript:alert(1)\"}")));
        assertThrows(BadRequestException.class, () -> service.saveDocumentation(ownerId, "datalens", xss));

        // 4. Valid save bumps docVersion cleanly
        ToolResponse saved = service.saveDocumentation(ownerId, "datalens", valid);
        assertEquals(3L, saved.getDocVersion());
        assertEquals("DataLens Pro", saved.getName());
        assertEquals("https://acklet.com/datalens", saved.getLaunchUrl());
        assertEquals(1, saved.getDocSections().size());
    }

    @Test
    void publishIsolatesSnapshotAndUnpublishRevertsStatus() throws Exception {
        Tool tool = Tool.builder()
                .id(UUID.randomUUID())
                .name("VectorKit")
                .slug("vectorkit")
                .category(category)
                .publisherId(ownerId)
                .status(Tool.ToolStatus.DRAFT)
                .docVersion(1L)
                .docSections("[{\"id\":\"s1\",\"type\":\"overview\",\"title\":\"Overview\",\"body\":\"Published summary\"}]")
                .build();

        when(toolRepository.findBySlug("vectorkit")).thenReturn(Optional.of(tool));
        when(toolRepository.save(any(Tool.class))).thenAnswer(inv -> inv.getArgument(0));

        ToolResponse pub = service.publish(ownerId, "vectorkit");
        assertEquals("ACTIVE", pub.getStatus());
        assertNotNull(pub.getPublishedAt());
        assertFalse(pub.isHasUnpublishedChanges());
        assertNotNull(tool.getPublishedDocSnapshot());

        // Subsequent draft save modifies draft docSections without corrupting publishedDocSnapshot
        SaveToolDocumentationRequest draftEdit = new SaveToolDocumentationRequest();
        draftEdit.setName("VectorKit Draft v2");
        draftEdit.setDocVersion(1L);
        draftEdit.setDocSections(List.of(objectMapper.readTree("{\"id\":\"s1\",\"type\":\"overview\",\"title\":\"Overview\",\"body\":\"Unpublished draft edit\"}")));
        ToolResponse afterDraft = service.saveDocumentation(ownerId, "vectorkit", draftEdit);
        assertTrue(afterDraft.isHasUnpublishedChanges());

        ToolResponse publicView = docSupport.toPublicDetailResponse(tool);
        assertEquals("VectorKit", publicView.getName());
        assertEquals("Published summary", publicView.getDocSections().get(0).path("body").asText());

        // Unpublish transitions back to DRAFT
        Tool unpublished = service.unpublish(ownerId, "vectorkit");
        assertEquals(Tool.ToolStatus.DRAFT, unpublished.getStatus());
    }
}
