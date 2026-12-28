package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Shared helpers for Mode B node-addressed mapping, verbatim encoding/line-ending
 * preservation, and single-lookup translation resolution.
 */
public final class NodeAddressSupport {

    private static final byte[] UTF8_BOM = new byte[]{(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    private NodeAddressSupport() {}

    public record TextEncodingMeta(
            boolean hasUtf8Bom,
            String lineEnding,
            boolean trailingNewline,
            String decodedText
    ) {}

    public static TextEncodingMeta readTextWithMeta(Path path) throws Exception {
        byte[] rawBytes = Files.readAllBytes(path);
        boolean bom = rawBytes.length >= 3
                && rawBytes[0] == UTF8_BOM[0]
                && rawBytes[1] == UTF8_BOM[1]
                && rawBytes[2] == UTF8_BOM[2];
        int offset = bom ? 3 : 0;
        String text = new String(rawBytes, offset, rawBytes.length - offset, StandardCharsets.UTF_8);
        String eol = text.contains("\r\n") ? "\r\n" : "\n";
        boolean trailingNl = text.endsWith("\n") || text.endsWith("\r");
        return new TextEncodingMeta(bom, eol, trailingNl, text);
    }

    public static void writeTextWithMeta(Path target, String body, TextEncodingMeta meta) throws Exception {
        String normalizedBody = body == null ? "" : body.replace("\r\n", "\n");
        if ("\r\n".equals(meta.lineEnding())) {
            normalizedBody = normalizedBody.replace("\n", "\r\n");
        }
        byte[] textBytes = normalizedBody.getBytes(StandardCharsets.UTF_8);
        if (!meta.hasUtf8Bom()) {
            Files.write(target, textBytes);
            return;
        }
        byte[] out = new byte[UTF8_BOM.length + textBytes.length];
        System.arraycopy(UTF8_BOM, 0, out, 0, UTF8_BOM.length);
        System.arraycopy(textBytes, 0, out, UTF8_BOM.length, textBytes.length);
        Files.write(target, out);
    }

    public static void populateAddressMap(ExtractedDocument doc) {
        if (doc == null || doc.getSegments() == null) return;
        Map<String, String> map = new LinkedHashMap<>();
        for (SegmentUnit seg : doc.getSegments()) {
            if (seg.getNodeAddress() != null && !seg.getNodeAddress().isBlank()) {
                map.put(seg.getNodeAddress(), seg.getText() == null ? "" : seg.getText());
            }
        }
        doc.setAddressMap(map);
    }

    public static Map<String, String> buildTranslationByAddress(
            ExtractedDocument extracted,
            List<String> translatedSegments
    ) {
        Map<String, String> byAddress = new LinkedHashMap<>();
        if (extracted == null || extracted.getSegments() == null || translatedSegments == null) {
            return byAddress;
        }
        List<SegmentUnit> segs = extracted.getSegments();
        for (int i = 0; i < segs.size(); i++) {
            SegmentUnit seg = segs.get(i);
            String addr = seg.getNodeAddress();
            if (addr == null || addr.isBlank()) {
                addr = seg.getId();
            }
            String tgt = i < translatedSegments.size() && translatedSegments.get(i) != null
                    ? translatedSegments.get(i)
                    : seg.getText();
            byAddress.put(addr, tgt == null ? "" : tgt);
        }
        return byAddress;
    }

    public static SegmentUnit findSegmentByAddress(ExtractedDocument extracted, String address) {
        if (extracted == null || extracted.getSegments() == null || address == null) return null;
        for (SegmentUnit seg : extracted.getSegments()) {
            if (address.equals(seg.getNodeAddress())) {
                return seg;
            }
        }
        return null;
    }
}
