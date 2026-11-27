package com.code.acklet.docs.service;

import com.code.acklet.docs.dto.UrlPreviewResponse;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Resolves public webpage URLs into OpenGraph/Twitter preview images and titles
 * for modular documentation galleries while blocking private/loopback SSRF targets.
 */
@Service
public class UrlPreviewService {

    private static final int MAX_HTML_BYTES = 256 * 1024;
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private static final Pattern TITLE_PATTERN =
            Pattern.compile("<title[^>]*>(.*?)</title>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern META_TAG_PATTERN =
            Pattern.compile("<meta\\s+([^>]+?)>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern LINK_TAG_PATTERN =
            Pattern.compile("<link\\s+([^>]+?)>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern ATTR_PATTERN =
            Pattern.compile("([a-zA-Z0-9:_-]+)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'>]+))");

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    public UrlPreviewResponse resolve(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return UrlPreviewResponse.builder().url("").build();
        }
        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            return UrlPreviewResponse.builder().url(rawUrl.trim()).build();
        }

        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            return UrlPreviewResponse.builder().url(rawUrl.trim()).build();
        }

        String host = uri.getHost();
        if (host == null || host.isBlank() || isDisallowedHost(host)) {
            return UrlPreviewResponse.builder()
                    .url(uri.toString())
                    .blockedLocal(true)
                    .title(host != null ? host : "localhost")
                    .build();
        }

        try {
            HttpRequest req = HttpRequest.newBuilder(uri)
                    .timeout(TIMEOUT)
                    .header("User-Agent", "Mozilla/5.0 (compatible; AckletDocsPreview/1.0)")
                    .header("Accept", "text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.8")
                    .GET()
                    .build();

            HttpResponse<InputStream> res = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
            URI finalUri = res.uri() != null ? res.uri() : uri;
            if (finalUri.getHost() != null && isDisallowedHost(finalUri.getHost())) {
                return UrlPreviewResponse.builder().url(uri.toString()).blockedLocal(true).build();
            }

            String contentType = res.headers().firstValue("content-type").orElse("").toLowerCase(Locale.ROOT);
            if (contentType.startsWith("image/")) {
                try (InputStream in = res.body()) {
                    // Drain headers only; direct image renders natively in browser
                }
                return UrlPreviewResponse.builder()
                        .url(uri.toString())
                        .directImage(true)
                        .previewImageUrl(finalUri.toString())
                        .build();
            }

            if (res.statusCode() >= 400 || (!contentType.contains("html") && !contentType.isBlank())) {
                try (InputStream ignored = res.body()) {}
                return UrlPreviewResponse.builder()
                        .url(uri.toString())
                        .title(finalUri.getHost())
                        .build();
            }

            byte[] bytes;
            try (InputStream in = res.body()) {
                bytes = readUpTo(in, MAX_HTML_BYTES);
            }
            String html = new String(bytes, StandardCharsets.UTF_8);
            return extractFromHtml(uri.toString(), finalUri, html);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return UrlPreviewResponse.builder().url(uri.toString()).title(host).build();
        } catch (IOException ex) {
            return UrlPreviewResponse.builder().url(uri.toString()).title(host).build();
        }
    }

    UrlPreviewResponse extractFromHtml(String originalUrl, URI baseUri, String html) {
        String ogImage = null;
        String twitterImage = null;
        String ogTitle = null;
        String metaDesc = null;

        Matcher metaMatcher = META_TAG_PATTERN.matcher(html);
        while (metaMatcher.find()) {
            String attrs = metaMatcher.group(1);
            String key = Optional.ofNullable(findAttr(attrs, "property"))
                    .or(() -> Optional.ofNullable(findAttr(attrs, "name")))
                    .map(s -> s.toLowerCase(Locale.ROOT))
                    .orElse("");
            String content = findAttr(attrs, "content");
            if (content == null || content.isBlank()) continue;
            content = HtmlUtils.htmlUnescape(content.trim());

            switch (key) {
                case "og:image", "og:image:url", "og:image:secure_url" -> {
                    if (ogImage == null) ogImage = content;
                }
                case "twitter:image", "twitter:image:src" -> {
                    if (twitterImage == null) twitterImage = content;
                }
                case "og:title", "twitter:title" -> {
                    if (ogTitle == null) ogTitle = content;
                }
                case "og:description", "twitter:description", "description" -> {
                    if (metaDesc == null) metaDesc = content;
                }
                default -> {}
            }
        }

        if (ogTitle == null) {
            Matcher tm = TITLE_PATTERN.matcher(html);
            if (tm.find()) {
                ogTitle = HtmlUtils.htmlUnescape(tm.group(1).replaceAll("\\s+", " ").trim());
            }
        }

        String favicon = null;
        Matcher lm = LINK_TAG_PATTERN.matcher(html);
        while (lm.find()) {
            String attrs = lm.group(1);
            String rel = Optional.ofNullable(findAttr(attrs, "rel"))
                    .map(s -> s.toLowerCase(Locale.ROOT))
                    .orElse("");
            if (rel.contains("icon")) {
                String href = findAttr(attrs, "href");
                if (href != null && !href.isBlank()) {
                    favicon = resolveAgainst(baseUri, HtmlUtils.htmlUnescape(href.trim()));
                    break;
                }
            }
        }
        if (favicon == null && baseUri.getScheme() != null && baseUri.getHost() != null) {
            favicon = baseUri.getScheme() + "://" + baseUri.getHost() + "/favicon.ico";
        }

        String chosenImg = ogImage != null ? ogImage : twitterImage;
        String resolvedImg = chosenImg != null ? resolveAgainst(baseUri, chosenImg) : null;

        return UrlPreviewResponse.builder()
                .url(originalUrl)
                .directImage(false)
                .title(ogTitle != null && !ogTitle.isBlank() ? ogTitle : baseUri.getHost())
                .description(metaDesc)
                .previewImageUrl(resolvedImg)
                .faviconUrl(favicon)
                .build();
    }

    private String resolveAgainst(URI base, String candidate) {
        if (candidate == null || candidate.isBlank()) return null;
        try {
            URI resolved = base.resolve(candidate);
            String s = resolved.getScheme() == null ? "" : resolved.getScheme().toLowerCase(Locale.ROOT);
            if (!s.equals("http") && !s.equals("https")) return null;
            return resolved.toString();
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private String findAttr(String attrs, String target) {
        Matcher m = ATTR_PATTERN.matcher(attrs);
        while (m.find()) {
            if (m.group(1).equalsIgnoreCase(target)) {
                if (m.group(2) != null) return m.group(2);
                if (m.group(3) != null) return m.group(3);
                if (m.group(4) != null) return m.group(4);
            }
        }
        return null;
    }

    private boolean isDisallowedHost(String host) {
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.equals("localhost") || lower.endsWith(".localhost") || lower.endsWith(".local")) {
            return true;
        }
        try {
            InetAddress[] addrs = InetAddress.getAllByName(host);
            for (InetAddress addr : addrs) {
                if (addr.isAnyLocalAddress()
                        || addr.isLoopbackAddress()
                        || addr.isLinkLocalAddress()
                        || addr.isSiteLocalAddress()
                        || addr.isMulticastAddress()) {
                    return true;
                }
            }
            return addrs.length == 0;
        } catch (IOException ex) {
            return true;
        }
    }

    private byte[] readUpTo(InputStream in, int maxBytes) throws IOException {
        byte[] buf = new byte[Math.min(8192, maxBytes)];
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        int total = 0;
        int read;
        while (total < maxBytes && (read = in.read(buf, 0, Math.min(buf.length, maxBytes - total))) != -1) {
            out.write(buf, 0, read);
            total += read;
        }
        return out.toByteArray();
    }
}
