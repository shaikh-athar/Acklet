package com.code.acklet.translate.format;

import com.code.acklet.translate.model.SupportedLanguages.ScriptFamily;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * Shapes text runs with OpenType HarfBuzz (via uharfbuzz worker endpoint /shape-text or batch CLI)
 * using bundled Noto Sans static TTF fonts so Indic conjuncts/matras and RTL ligatures render accurately.
 */
@Slf4j
public class HarfBuzzPdfShaper {

    public record ShapedGlyph(int gid, String name, int cluster, int ax, int ay, int dx, int dy) {}

    public record ShapedRun(
            String fontPath,
            String fontName,
            int upem,
            int ascent,
            int descent,
            double widthEm,
            double ascentEm,
            double descentEm,
            boolean rtl,
            List<ShapedGlyph> glyphs
    ) {
        public double measureWidthPt(float fontSize) {
            return widthEm * fontSize;
        }
    }

    public record ShapeQuery(String text, String script, String direction, String language) {
        String cacheKey() {
            return (script == null ? "" : script) + "|" + (direction == null ? "" : direction)
                    + "|" + (language == null ? "" : language) + "|" + (text == null ? "" : text);
        }
    }

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();

    public static String toHarfBuzzScript(ScriptFamily script) {
        if (script == null) return "latn";
        return switch (script) {
            case DEVANAGARI -> "deva";
            case GUJARATI -> "gujr";
            case ARABIC -> "arab";
            case THAI -> "thai";
            case CYRILLIC -> "cyrl";
            case LATIN, CJK -> "latn";
        };
    }

    public static ScriptFamily detectCodePointScript(int cp, ScriptFamily preferred) {
        Character.UnicodeBlock ub = Character.UnicodeBlock.of(cp);
        if (ub == Character.UnicodeBlock.DEVANAGARI || ub == Character.UnicodeBlock.DEVANAGARI_EXTENDED) {
            return ScriptFamily.DEVANAGARI;
        }
        if (ub == Character.UnicodeBlock.GUJARATI) {
            return ScriptFamily.GUJARATI;
        }
        if (ub == Character.UnicodeBlock.ARABIC
                || ub == Character.UnicodeBlock.ARABIC_SUPPLEMENT
                || ub == Character.UnicodeBlock.ARABIC_EXTENDED_A
                || ub == Character.UnicodeBlock.ARABIC_PRESENTATION_FORMS_A
                || ub == Character.UnicodeBlock.ARABIC_PRESENTATION_FORMS_B) {
            return ScriptFamily.ARABIC;
        }
        if (ub == Character.UnicodeBlock.THAI) return ScriptFamily.THAI;
        if (ub == Character.UnicodeBlock.CYRILLIC) return ScriptFamily.CYRILLIC;
        if (ub == Character.UnicodeBlock.CJK_UNIFIED_IDEOGRAPHS
                || ub == Character.UnicodeBlock.HIRAGANA
                || ub == Character.UnicodeBlock.KATAKANA
                || ub == Character.UnicodeBlock.HANGUL_SYLLABLES) {
            return ScriptFamily.CJK;
        }
        if (cp <= 0x024F && (Character.isLetter(cp))) {
            return ScriptFamily.LATIN;
        }
        return preferred != null ? preferred : ScriptFamily.LATIN;
    }

    public boolean isHarfBuzzAvailable(String workerBaseUrl) {
        if (workerBaseUrl != null && !workerBaseUrl.isBlank()) {
            return true;
        }
        Path cli = resolveRepoPath("backend/translate-nllb/harfbuzz_cli.py");
        return Files.isRegularFile(cli);
    }

    public Map<String, ShapedRun> shapeUnique(List<ShapeQuery> queries, String workerBaseUrl) {
        Map<String, ShapedRun> out = new LinkedHashMap<>();
        if (queries == null || queries.isEmpty()) {
            return out;
        }

        List<ShapeQuery> deduped = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ShapeQuery q : queries) {
            if (q == null || q.text() == null || q.text().isEmpty()) continue;
            if (seen.add(q.cacheKey())) {
                deduped.add(q);
            }
        }
        if (deduped.isEmpty()) {
            return out;
        }

        List<Map<String, Object>> payloadItems = new ArrayList<>(deduped.size());
        for (ShapeQuery q : deduped) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("text", q.text());
            item.put("script", q.script());
            if (q.direction() != null) item.put("direction", q.direction());
            if (q.language() != null) item.put("language", q.language());
            payloadItems.add(item);
        }

        Map<String, Object> response = callWorkerOrCli(payloadItems, workerBaseUrl);
        if (response == null || !(response.get("runs") instanceof List<?> rawRuns)) {
            return out;
        }

        for (int i = 0; i < Math.min(deduped.size(), rawRuns.size()); i++) {
            Object rawObj = rawRuns.get(i);
            if (!(rawObj instanceof Map<?, ?> rm)) continue;
            ShapedRun run = parseShapedRun(rm, "rtl".equalsIgnoreCase(deduped.get(i).direction()));
            if (run != null) {
                out.put(deduped.get(i).cacheKey(), run);
            }
        }
        return out;
    }

    private Map<String, Object> callWorkerOrCli(List<Map<String, Object>> items, String workerBaseUrl) {
        try {
            String json = objectMapper.writeValueAsString(Map.of("items", items));
            if (workerBaseUrl != null && !workerBaseUrl.isBlank()) {
                try {
                    HttpRequest req = HttpRequest.newBuilder(URI.create(workerBaseUrl.replaceAll("/+$", "") + "/shape-text"))
                            .timeout(Duration.ofSeconds(15))
                            .header("Content-Type", "application/json; charset=utf-8")
                            .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                            .build();
                    HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                    if (resp.statusCode() == 200) {
                        return objectMapper.readValue(resp.body(), new TypeReference<>() {});
                    }
                } catch (Exception ex) {
                    log.debug("HTTP /shape-text fallback to local harfbuzz_cli.py: {}", ex.getMessage());
                }
            }

            Path workerDir = resolveRepoPath("backend/translate-nllb");
            Path cliScript = workerDir.resolve("harfbuzz_cli.py");
            if (!Files.isRegularFile(cliScript)) {
                return null;
            }
            Path venvPy = workerDir.resolve(".venv/bin/python");
            String pyBin = Files.isExecutable(venvPy) ? venvPy.toAbsolutePath().toString() : "python3";

            ProcessBuilder pb = new ProcessBuilder(pyBin, cliScript.toAbsolutePath().toString());
            pb.directory(workerDir.toFile());
            pb.redirectError(ProcessBuilder.Redirect.PIPE);
            Process proc = pb.start();
            try (OutputStream os = proc.getOutputStream()) {
                os.write(json.getBytes(StandardCharsets.UTF_8));
            }
            ByteArrayOutputStream stdoutBuf = new ByteArrayOutputStream();
            try (InputStream is = proc.getInputStream()) {
                is.transferTo(stdoutBuf);
            }
            boolean finished = proc.waitFor(25, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                return null;
            }
            if (proc.exitValue() != 0) {
                return null;
            }
            return objectMapper.readValue(stdoutBuf.toString(StandardCharsets.UTF_8), new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("HarfBuzz shaping unavailable, falling back to basic glyph metrics: {}", ex.getMessage());
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    private ShapedRun parseShapedRun(Map<?, ?> rm, boolean requestedRtl) {
        try {
            String fontPath = rm.get("fontPath") != null ? String.valueOf(rm.get("fontPath")) : "";
            String fontName = rm.get("fontName") != null ? String.valueOf(rm.get("fontName")) : "NotoSans-Regular.ttf";
            int upem = rm.get("upem") instanceof Number n ? n.intValue() : 1000;
            int ascent = rm.get("ascent") instanceof Number n ? n.intValue() : 850;
            int descent = rm.get("descent") instanceof Number n ? n.intValue() : -250;
            double widthEm = rm.get("widthEm") instanceof Number n ? n.doubleValue() : 0.0;
            double ascentEm = rm.get("ascentEm") instanceof Number n ? n.doubleValue() : (ascent / (double) upem);
            double descentEm = rm.get("descentEm") instanceof Number n ? n.doubleValue() : (descent / (double) upem);
            String dir = rm.get("direction") != null ? String.valueOf(rm.get("direction")) : (requestedRtl ? "rtl" : "ltr");
            boolean isRtl = "rtl".equalsIgnoreCase(dir);

            List<ShapedGlyph> glyphs = new ArrayList<>();
            if (rm.get("glyphs") instanceof List<?> rawGlyphs) {
                for (Object gObj : rawGlyphs) {
                    if (!(gObj instanceof Map<?, ?> gm)) continue;
                    glyphs.add(new ShapedGlyph(
                            gm.get("gid") instanceof Number n ? n.intValue() : 0,
                            gm.get("name") != null ? String.valueOf(gm.get("name")) : "",
                            gm.get("cluster") instanceof Number n ? n.intValue() : 0,
                            gm.get("ax") instanceof Number n ? n.intValue() : 0,
                            gm.get("ay") instanceof Number n ? n.intValue() : 0,
                            gm.get("dx") instanceof Number n ? n.intValue() : 0,
                            gm.get("dy") instanceof Number n ? n.intValue() : 0
                    ));
                }
            }
            return new ShapedRun(fontPath, fontName, upem, ascent, descent, widthEm, ascentEm, descentEm, isRtl, glyphs);
        } catch (Exception ex) {
            return null;
        }
    }

    private Path resolveRepoPath(String rawPath) {
        Path p = Path.of(rawPath);
        if (p.isAbsolute()) return p.normalize();
        Path cwd = Path.of("").toAbsolutePath();
        List<Path> roots = List.of(
                cwd,
                cwd.getParent() != null ? cwd.getParent() : cwd,
                cwd.getParent() != null && cwd.getParent().getParent() != null ? cwd.getParent().getParent() : cwd
        );
        for (Path root : roots) {
            Path cand = root.resolve(p).normalize();
            if (Files.exists(cand)) return cand;
        }
        return cwd.resolve(p).normalize();
    }
}
