package com.code.acklet.tool.tools.gifmaker.config;

import jakarta.annotation.PostConstruct;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

/**
 * Validated configuration for the backend GIPHY proxy.
 * Fails application startup if GIPHY_API_KEY is missing or blank.
 */
@Getter
@Setter
@Validated
@Configuration
@ConfigurationProperties(prefix = "giphy")
public class GiphyProperties {

    @NotBlank(message = "GIPHY_API_KEY environment variable is required.")
    private String apiKey;

    @NotBlank(message = "giphy.base-url must not be blank.")
    private String baseUrl = "https://api.giphy.com/v1";

    @NotBlank(message = "giphy.rating must not be blank.")
    private String rating = "g";

    private Duration timeout = Duration.ofSeconds(6);

    private Duration cacheTtl = Duration.ofMinutes(5);

    @Min(10)
    @Max(2000)
    private int maxCacheEntries = 500;

    @Min(1)
    @Max(600)
    private int rateLimitPerMinute = 45;

    @PostConstruct
    public void validateStartup() {
        if (apiKey == null || apiKey.isBlank() || apiKey.contains("${GIPHY_API_KEY}")) {
            throw new IllegalStateException(
                    "Missing required GIPHY_API_KEY environment variable. Set GIPHY_API_KEY to start the server."
            );
        }
    }
}
