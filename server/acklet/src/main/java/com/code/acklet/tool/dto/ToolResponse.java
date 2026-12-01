package com.code.acklet.tool.dto;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ToolResponse {
    // Existing fields
    private UUID id;
    private UUID categoryId;
    private String categoryName;
    private String categorySlug;
    private String name;
    private String slug;
    private String description;
    private String version;
    private String url;
    private String icon;
    private String author;
    private long usageCount;
    private boolean isFeatured;
    private boolean isTrending;

    // Publisher & Documentation Builder fields
    private UUID publisherId;
    private String tagline;
    private String developer;
    private String websiteUrl;
    private String launchUrl;
    private String documentationUrl;
    private String githubUrl;
    private String logoUrl;
    private String coverUrl;
    private String pricingType;
    private boolean isOpenSource;
    private List<String> platforms;
    private String seoTitle;
    private String seoDescription;
    private List<JsonNode> docSections;
    private Long docVersion;
    private boolean hasUnpublishedChanges;
    private Instant publishedAt;
    private Instant createdAt;
    private Instant updatedAt;
    private String status;
    private String verificationStatus;
    private long upvoteCount;

    // Runtime execution configurations
    private String executionMode;
    private String subdomain;
    private String runtime;
    private String buildCommand;
    private String startCommand;
    private Integer port;
    private UUID repositoryId;
}
