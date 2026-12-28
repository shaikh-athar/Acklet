package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Mode B full-fidelity plain text handler translating line by line while preserving
 * exact line breaks, blank lines, leading/trailing indentation, UTF-8 BOM, and EOL style.
 */
@Component
public class TxtTranslationHandler implements FormatTranslationHandler {

    @Override
    public TranslateFormat format() {
        return TranslateFormat.TXT;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        List<TxtLine> parsed = parseLines(meta.decodedText());
        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;

        for (TxtLine line : parsed) {
            if (!line.translatable()) continue;
            String core = line.core();
            boolean isList = core.startsWith("- ") || core.startsWith("* ") || core.matches("^\\d+[.)]\\s+.*");
            segments.add(SegmentUnit.builder()
                    .id("seg-" + segIdx)
                    .index(segIdx++)
                    .nodeAddress(line.address())
                    .nodeKind("line")
                    .text(core)
                    .listItem(isList)
                    .pageNumber(1)
                    .locationHint("Line " + line.lineNumber())
                    .build());
        }

        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.TXT)
                .pageCount(1)
                .charCount(charCount)
                .segments(segments)
                .build();
        NodeAddressSupport.populateAddressMap(doc);
        return doc;
    }

    @Override
    public void rebuild(
            Path source,
            Path target,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            String targetLanguage,
            TranslateOptions options
    ) throws Exception {
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        boolean bilingual = options != null && options.isBilingualOutput();
        List<TxtLine> parsed = parseLines(meta.decodedText());
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        StringBuilder out = new StringBuilder(meta.decodedText().length());
        for (int i = 0; i < parsed.size(); i++) {
            TxtLine line = parsed.get(i);
            if (!line.translatable()) {
                out.append(line.raw());
            } else {
                String tgt = byAddress.get(line.address());
                String safeTgt = tgt != null ? tgt : line.core();
                if (bilingual) {
                    out.append(line.raw()).append("\n").append(line.leadingWs()).append(safeTgt).append(line.trailingWs());
                } else {
                    out.append(line.leadingWs()).append(safeTgt).append(line.trailingWs());
                }
            }
            if (i < parsed.size() - 1) {
                out.append('\n');
            }
        }
        if (meta.trailingNewline()) {
            out.append('\n');
        }
        NodeAddressSupport.writeTextWithMeta(target, out.toString(), meta);
    }

    private record TxtLine(int lineNumber, String raw, String leadingWs, String core, String trailingWs, boolean translatable, String address) {}

    private List<TxtLine> parseLines(String decoded) {
        String normalized = decoded.replace("\r\n", "\n");
        if (normalized.endsWith("\n")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        String[] rawLines = normalized.split("\n", -1);
        List<TxtLine> out = new ArrayList<>(rawLines.length);

        for (int i = 0; i < rawLines.length; i++) {
            String raw = rawLines[i];
            int lineNo = i + 1;
            String trimmed = raw.trim();
            if (trimmed.isEmpty() || !trimmed.codePoints().anyMatch(Character::isLetter)) {
                out.add(new TxtLine(lineNo, raw, "", "", "", false, ""));
                continue;
            }
            int firstNonWs = 0;
            while (firstNonWs < raw.length() && Character.isWhitespace(raw.charAt(firstNonWs))) {
                firstNonWs++;
            }
            int lastNonWs = raw.length() - 1;
            while (lastNonWs >= firstNonWs && Character.isWhitespace(raw.charAt(lastNonWs))) {
                lastNonWs--;
            }
            String lead = raw.substring(0, firstNonWs);
            String core = raw.substring(firstNonWs, lastNonWs + 1);
            String trail = raw.substring(lastNonWs + 1);
            String addr = "line=" + lineNo + ";offset=" + firstNonWs + ":" + (lastNonWs + 1);
            out.add(new TxtLine(lineNo, raw, lead, core, trail, true, addr));
        }
        return out;
    }
}
