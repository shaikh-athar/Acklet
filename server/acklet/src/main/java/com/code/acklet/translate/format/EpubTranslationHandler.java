package com.code.acklet.translate.format;

import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.io.BufferedOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Mode B full-fidelity EPUB handler keying chapter XHTML/HTML text nodes and NCX/NAV TOC labels
 * by ZIP entry + DOM path. Preserves mimetype (STORED first entry), spine order, file names,
 * CSS stylesheets, fonts, and embedded images verbatim, updating <dc:language> in the OPF.
 */
@Component
@RequiredArgsConstructor
public class EpubTranslationHandler implements FormatTranslationHandler {

    private final HtmlTranslationHandler htmlHandler;

    @Override
    public TranslateFormat format() {
        return TranslateFormat.EPUB;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);
        boolean translateAttrs = options != null && options.isTranslateAttributes();
        List<SegmentUnit> segments = new ArrayList<>();
        int chapters = 0;
        int images = 0;

        for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
            String key = entry.getKey();
            String lower = key.toLowerCase(Locale.ROOT);
            if (isChapterEntry(lower) || lower.endsWith(".ncx")) {
                if (isChapterEntry(lower)) chapters++;
                String markup = new String(entry.getValue(), StandardCharsets.UTF_8);
                String prefix = lower.endsWith(".ncx") ? "TOC" : ("Chapter " + Math.max(1, chapters));
                images += htmlHandler.extractFromHtmlString(markup, segments, segments.size(), prefix, key, translateAttrs);
            } else if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")
                    || lower.endsWith(".webp") || lower.endsWith(".svg") || lower.endsWith(".gif")) {
                images++;
            }
        }

        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.EPUB)
                .pageCount(Math.max(1, chapters))
                .charCount(charCount)
                .imageCount(images)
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
        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);
        boolean bilingual = options != null && options.isBilingualOutput();
        boolean translateAttrs = options != null && options.isTranslateAttributes();
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        for (Map.Entry<String, byte[]> entry : new ArrayList<>(entries.entrySet())) {
            String key = entry.getKey();
            String lower = key.toLowerCase(Locale.ROOT);
            if (isChapterEntry(lower) || lower.endsWith(".ncx")) {
                String markup = new String(entry.getValue(), StandardCharsets.UTF_8);
                String rebuilt = htmlHandler.rebuildHtmlByAddress(markup, byAddress, targetLanguage, bilingual, translateAttrs, key);
                entries.put(key, rebuilt.getBytes(StandardCharsets.UTF_8));
            } else if (lower.endsWith(".opf")) {
                String opf = new String(entry.getValue(), StandardCharsets.UTF_8);
                if (opf.matches("(?is).*<dc:language\\b[^>]*>[^<]*</dc:language>.*")) {
                    opf = opf.replaceAll("(?is)<dc:language\\b[^>]*>[^<]*</dc:language>",
                            "<dc:language>" + targetLanguage + "</dc:language>");
                }
                entries.put(key, opf.getBytes(StandardCharsets.UTF_8));
            }
        }

        writeEpubZip(target, entries);
    }

    private boolean isChapterEntry(String lowerPath) {
        return (lowerPath.endsWith(".xhtml") || lowerPath.endsWith(".html") || lowerPath.endsWith(".htm"))
                && !lowerPath.startsWith("meta-inf/");
    }

    private void writeEpubZip(Path target, Map<String, byte[]> entries) throws Exception {
        try (ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(target)))) {
            byte[] mime = entries.getOrDefault("mimetype", "application/epub+zip".getBytes(StandardCharsets.US_ASCII));
            ZipEntry mimeEntry = new ZipEntry("mimetype");
            mimeEntry.setMethod(ZipEntry.STORED);
            mimeEntry.setSize(mime.length);
            mimeEntry.setCompressedSize(mime.length);
            CRC32 crc = new CRC32();
            crc.update(mime);
            mimeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimeEntry);
            zos.write(mime);
            zos.closeEntry();

            for (Map.Entry<String, byte[]> e : entries.entrySet()) {
                if ("mimetype".equals(e.getKey())) continue;
                zos.putNextEntry(new ZipEntry(e.getKey()));
                zos.write(e.getValue());
                zos.closeEntry();
            }
        }
    }
}
