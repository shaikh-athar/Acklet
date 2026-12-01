package com.code.acklet.docs.service;

import com.code.acklet.docs.dto.UrlPreviewResponse;
import org.junit.jupiter.api.Test;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;

class UrlPreviewServiceTest {

    private final UrlPreviewService service = new UrlPreviewService();

    @Test
    void blocksLoopbackAndPrivateHostsCleanlyWithoutFetching() {
        UrlPreviewResponse localhost = service.resolve("http://localhost:4200/");
        assertThat(localhost.isBlockedLocal()).isTrue();
        assertThat(localhost.getUrl()).isEqualTo("http://localhost:4200/");

        UrlPreviewResponse loopback = service.resolve("http://127.0.0.1:8080/test");
        assertThat(loopback.isBlockedLocal()).isTrue();
    }

    @Test
    void extractsOpenGraphImageTitleAndFaviconFromHtml() {
        String html = """
                <html>
                  <head>
                    <title>21st.dev — UI Components</title>
                    <meta property="og:image" content="/opengraph-image.png?v=1" />
                    <meta name="description" content="Discover React & Tailwind UI components" />
                    <link rel="icon" href="/favicon.svg" />
                  </head>
                  <body></body>
                </html>
                """;

        UrlPreviewResponse res = service.extractFromHtml(
                "https://21st.dev/",
                URI.create("https://21st.dev/"),
                html
        );

        assertThat(res.isDirectImage()).isFalse();
        assertThat(res.getTitle()).isEqualTo("21st.dev — UI Components");
        assertThat(res.getDescription()).isEqualTo("Discover React & Tailwind UI components");
        assertThat(res.getPreviewImageUrl()).isEqualTo("https://21st.dev/opengraph-image.png?v=1");
        assertThat(res.getFaviconUrl()).isEqualTo("https://21st.dev/favicon.svg");
    }
}
