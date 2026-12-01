package com.code.acklet.tool.dto;

import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

@Data
public class UpdateToolRequest {

    @Size(max = 100)
    private String name;

    @Size(max = 300)
    private String tagline;

    private String description;
    private String categorySlug;
    private String websiteUrl;
    private String launchUrl;

    @Size(max = 150)
    private String developer;

    private String documentationUrl;
    private String githubUrl;
    private String logoUrl;
    private String coverUrl;
    private String pricingType;
    private Boolean isOpenSource;
    private List<String> platforms;

    @Size(max = 255)
    private String seoTitle;

    @Size(max = 500)
    private String seoDescription;

    private List<com.fasterxml.jackson.databind.JsonNode> docSections;
    private Long docVersion;
    private List<String> tags;
}
