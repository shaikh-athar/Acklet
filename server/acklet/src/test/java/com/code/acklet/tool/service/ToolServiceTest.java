package com.code.acklet.tool.service;

import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.tool.dto.ToolResponse;
import com.code.acklet.tool.entity.Category;
import com.code.acklet.tool.entity.Tool;
import com.code.acklet.tool.mapper.ToolMapper;
import com.code.acklet.tool.repository.CategoryRepository;
import com.code.acklet.tool.repository.ToolDocMediaRepository;
import com.code.acklet.tool.repository.ToolRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ToolServiceTest {

    @Mock private ToolRepository toolRepository;
    @Mock private CategoryRepository categoryRepository;
    @Mock private ToolDocMediaRepository toolDocMediaRepository;

    private ToolService toolService;

    @BeforeEach
    void setUp() {
        ToolMapper mapper = new ToolMapper() {
            @Override
            public com.code.acklet.tool.dto.CategoryResponse toCategoryResponse(Category c) { return null; }

            @Override
            public ToolResponse toToolResponse(Tool tool) {
                return ToolResponse.builder()
                        .id(tool.getId())
                        .name(tool.getName())
                        .slug(tool.getSlug())
                        .status(tool.getStatus() != null ? tool.getStatus().name() : null)
                        .build();
            }
        };
        ToolDocumentationSupport docSupport = new ToolDocumentationSupport(new ObjectMapper(), mapper);
        toolService = new ToolService(toolRepository, categoryRepository, toolDocMediaRepository, docSupport);
    }

    @Test
    void draftAndArchivedToolsAreNeverExposedPublicly() {
        Tool draftTool = Tool.builder().id(UUID.randomUUID()).slug("secret-draft").name("Secret").status(Tool.ToolStatus.DRAFT).build();
        Tool pendingTool = Tool.builder().id(UUID.randomUUID()).slug("pending-tool").name("Pending").status(Tool.ToolStatus.PENDING).build();
        Tool archivedTool = Tool.builder().id(UUID.randomUUID()).slug("deleted-tool").name("Old").status(Tool.ToolStatus.ACTIVE).deletedAt(Instant.now()).build();

        when(toolRepository.findBySlug("secret-draft")).thenReturn(Optional.of(draftTool));
        when(toolRepository.findBySlug("pending-tool")).thenReturn(Optional.of(pendingTool));
        when(toolRepository.findBySlug("deleted-tool")).thenReturn(Optional.of(archivedTool));

        assertThrows(ResourceNotFoundException.class, () -> toolService.getPublicToolDetail("secret-draft"));
        assertThrows(ResourceNotFoundException.class, () -> toolService.getPublicToolDetail("pending-tool"));
        assertThrows(ResourceNotFoundException.class, () -> toolService.getPublicToolDetail("deleted-tool"));
    }
}
