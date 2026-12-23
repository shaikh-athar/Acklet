package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Mode B full-fidelity subtitle handler preserving SRT/WebVTT timestamps, cue indices,
 * positioning settings, WEBVTT headers, NOTE/STYLE/REGION blocks, UTF-8 BOM, and line endings.
 */
public class SubtitleTranslationHandler implements FormatTranslationHandler {

    private static final Pattern TIMESTAMP_LINE = Pattern.compile(
            "^\\d{2}:\\d{2}:\\d{2}[,.]\\d{3}\\s+-->\\s+\\d{2}:\\d{2}:\\d{2}[,.]\\d{3}.*$"
    );
    private static final Pattern VTT_SHORT_TIMESTAMP = Pattern.compile(
            "^\\d{2}:\\d{2}\\.\\d{3}\\s+-->\\s+\\d{2}:\\d{2}\\.\\d{3}.*$"
    );

    private final TranslateFormat format;

    public SubtitleTranslationHandler(TranslateFormat format) {
        this.format = format;
    }

    @Override
    public TranslateFormat format() {
        return format;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        NodeAddressSupport.TextEncodingMeta meta = NodeAddressSupport.readTextWithMeta(source);
        List<CueBlock> blocks = parseBlocks(meta.decodedText());
        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;

        for (CueBlock b : blocks) {
            if (!b.translatable()) continue;
            segments.add(SegmentUnit.builder()
                    .id("seg-" + segIdx)
                    .index(segIdx++)
                    .nodeAddress(b.address())
                    .nodeKind("subtitle_cue")
                    .text(b.text())
                    .pageNumber(1)
                    .locationHint("Cue " + b.label())
                    .build());
        }

        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(format)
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
        List<CueBlock> blocks = parseBlocks(meta.decodedText());
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        List<String> outBlocks = new ArrayList<>(blocks.size());
        for (CueBlock b : blocks) {
            if (!b.translatable()) {
                outBlocks.add(b.rawBlock());
            } else {
                String tgt = byAddress.getOrDefault(b.address(), b.text());
                String body = bilingual ? (b.text() + "\n" + tgt) : tgt;
                outBlocks.add(b.headerLines() + "\n" + body);
            }
        }
        String joined = String.join("\n\n", outBlocks) + (meta.trailingNewline() ? "\n" : "");
        NodeAddressSupport.writeTextWithMeta(target, joined, meta);
    }

    private record CueBlock(String address, String rawBlock, boolean translatable, String headerLines, String text, String label) {}

    private List<CueBlock> parseBlocks(String raw) {
        String normalized = raw.replace("\uFEFF", "").replace("\r\n", "\n").trim();
        String[] rawBlocks = normalized.split("\n\\s*\n");
        List<CueBlock> blocks = new ArrayList<>(rawBlocks.length);
        int cueCounter = 0;

        for (String block : rawBlocks) {
            String[] lines = block.split("\n");
            if (lines.length == 0) continue;

            String first = lines[0].trim();
            if (first.startsWith("WEBVTT") || first.startsWith("NOTE") || first.startsWith("STYLE") || first.startsWith("REGION")) {
                blocks.add(new CueBlock("", block, false, "", "", ""));
                continue;
            }

            int tsIdx = -1;
            for (int i = 0; i < lines.length; i++) {
                String l = lines[i].trim();
                if (TIMESTAMP_LINE.matcher(l).matches() || VTT_SHORT_TIMESTAMP.matcher(l).matches()) {
                    tsIdx = i;
                    break;
                }
            }

            if (tsIdx < 0 || tsIdx == lines.length - 1) {
                blocks.add(new CueBlock("", block, false, "", "", ""));
                continue;
            }

            cueCounter++;
            StringBuilder header = new StringBuilder();
            for (int i = 0; i <= tsIdx; i++) {
                if (i > 0) header.append("\n");
                header.append(lines[i]);
            }
            StringBuilder text = new StringBuilder();
            for (int i = tsIdx + 1; i < lines.length; i++) {
                if (!text.isEmpty()) text.append("\n");
                text.append(lines[i]);
            }
            String addr = "cue=" + cueCounter;
            blocks.add(new CueBlock(addr, block, true, header.toString(), text.toString().trim(), "#" + cueCounter));
        }
        return blocks;
    }
}
