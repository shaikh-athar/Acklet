package com.code.acklet.tool.tools.gifmaker;

import com.code.acklet.tool.tools.gifmaker.config.GiphyProperties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.validation.ValidationAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;

class GiphyStartupConfigTest {

    @Configuration
    @EnableConfigurationProperties(GiphyProperties.class)
    static class TestGiphyConfig {}

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withUserConfiguration(ValidationAutoConfiguration.class, TestGiphyConfig.class)
            .withPropertyValues(
                    "giphy.base-url=https://api.giphy.com/v1",
                    "giphy.rating=g"
            );

    @Test
    void startupFailsWithClearMessageWhenGiphyApiKeyIsMissingOrBlank() {
        contextRunner.run(ctx -> {
            assertThat(ctx).hasFailed();
            assertThat(ctx.getStartupFailure())
                    .rootCause()
                    .hasMessageContaining("GIPHY_API_KEY");
        });

        contextRunner
                .withPropertyValues("giphy.api-key=   ")
                .run(ctx -> {
                    assertThat(ctx).hasFailed();
                    assertThat(ctx.getStartupFailure())
                            .rootCause()
                            .hasMessageContaining("GIPHY_API_KEY");
                });
    }

    @Test
    void startupSucceedsWhenGiphyApiKeyIsProvided() {
        contextRunner
                .withPropertyValues("giphy.api-key=sample-unit-key-value")
                .run(ctx -> {
                    assertThat(ctx).hasNotFailed();
                    GiphyProperties props = ctx.getBean(GiphyProperties.class);
                    assertThat(props.getRating()).isEqualTo("g");
                    assertThat(props.getBaseUrl()).isEqualTo("https://api.giphy.com/v1");
                });
    }
}
