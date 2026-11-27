package com.code.acklet.tool.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

@Data
public class SaveToolDocumentationRequest {

    @Size(max = 100)
    private String name;

    @Size(max = 300)
    private String tagline;

    private String description;
    private String categorySlug;

    @Size(max = 150)
    private String developer;

    private String websiteUrl;
    private String launchUrl;
    private String githubUrl;
    private String documentationUrl;
    private String logoUrl;
    private String coverUrl;
    private String pricingType;
    private Boolean isOpenSource;
    private List<String> platforms;

    @Size(max = 255)
    private String seoTitle;

    @Size(max = 500)
    private String seoDescription;

    private List<JsonNode> docSections;
    private Long docVersion;
}
