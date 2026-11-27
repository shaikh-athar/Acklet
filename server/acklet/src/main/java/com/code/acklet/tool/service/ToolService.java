package com.code.acklet.tool.service;

import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.tool.dto.ToolResponse;
import com.code.acklet.tool.entity.Category;
import com.code.acklet.tool.entity.Tool;
import com.code.acklet.tool.entity.ToolDocMedia;
import com.code.acklet.tool.repository.CategoryRepository;
import com.code.acklet.tool.repository.ToolDocMediaRepository;
import com.code.acklet.tool.repository.ToolRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ToolService {

    private final ToolRepository toolRepository;
    private final CategoryRepository categoryRepository;
    private final ToolDocMediaRepository toolDocMediaRepository;
    private final ToolDocumentationSupport docSupport;

    @Cacheable(value = "categories")
    public List<Category> getAllCategories() {
        return categoryRepository.findAll();
    }

    @Cacheable(value = "categories", key = "#slug")
    public Category getCategoryBySlug(String slug) {
        return categoryRepository.findBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found with slug: " + slug));
    }

    public Page<Tool> getToolsByCategory(UUID categoryId, Pageable pageable) {
        return toolRepository.findByCategoryId(categoryId, pageable);
    }

    public Tool getToolBySlug(String slug) {
        Tool tool = toolRepository.findBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException("Tool not found with slug: " + slug));
        if (tool.getDeletedAt() != null || tool.getStatus() != Tool.ToolStatus.ACTIVE) {
            throw new ResourceNotFoundException("Tool not found with slug: " + slug);
        }
        return tool;
    }

    @Cacheable(value = "tools_detail", key = "#slug")
    @Transactional(readOnly = true)
    public ToolResponse getPublicToolDetail(String slug) {
        return docSupport.toPublicDetailResponse(getToolBySlug(slug));
    }

    public ResponseEntity<Resource> serveToolMedia(String filename) {
        ToolDocMedia media = toolDocMediaRepository.findByFilename(filename)
                .orElseThrow(() -> new ResourceNotFoundException("Tool media not found: " + filename));

        Path filePath = Paths.get("uploads", "tools", media.getToolId().toString(), filename);
        if (!Files.exists(filePath)) {
            throw new ResourceNotFoundException("Media file not found on disk");
        }

        Resource resource = new FileSystemResource(filePath);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(media.getContentType()))
                .header(HttpHeaders.CACHE_CONTROL, "public, max-age=31536000, immutable")
                .header("Content-Security-Policy", "default-src 'none'; media-src 'self'; img-src 'self'")
                .body(resource);
    }

    @Cacheable(value = "tools_featured")
    public List<Tool> getFeaturedTools() {
        return toolRepository.findByIsFeaturedTrue();
    }

    @Cacheable(value = "tools_trending")
    public List<Tool> getTrendingTools() {
        return toolRepository.findByIsTrendingTrue();
    }

    public List<Tool> getNewReleases(int limit) {
        return toolRepository.findNewReleases(PageRequest.of(0, limit));
    }

    public Page<Tool> searchTools(String query, Pageable pageable) {
        return toolRepository.searchTools(query, pageable);
    }

    @Transactional
    public void incrementUsage(UUID toolId) {
        toolRepository.incrementUsageCount(toolId);
    }
}
