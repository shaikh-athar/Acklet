package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;

/**
 * Adapter converting EPUB 2 & EPUB 3 eBooks (.epub) to PDF, DOCX, DOC, ODT, RTF, HTML, MD, and TXT.
 * Preserves linear chapter order via OPF spine (with NCX/NAV fallback), book metadata,
 * chapter page boundaries, headings, tables, lists, links, and chapter-relative embedded images.
 */
@Slf4j
@Component
public class EpubConversionAdapter extends BaseDocumentAdapter {

    private static final Set<String> TARGETS = Set.of("pdf", "docx", "odt", "rtf", "html", "md", "txt", "pptx", "odp");
    private final HtmlConversionAdapter htmlAdapter;

    public EpubConversionAdapter() {
        this.htmlAdapter = new HtmlConversionAdapter();
    }

    @Override
    public String getName() {
        return "epub-adapter";
    }

    @Override
    protected String sourceFormat() {
        return "epub";
    }

    @Override
    protected Set<String> targetFormats() {
        return TARGETS;
    }

    @Override
    public StructuredDocument parse(Path source, ConversionOptions options) throws Exception {
        boolean keepImages = options == null || options.isKeepImages();
        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);

        // Validate optional mimetype file
        byte[] mimeBytes = entries.get("mimetype");
        if (mimeBytes != null && mimeBytes.length > 0) {
            String mimeStr = new String(mimeBytes, StandardCharsets.US_ASCII).trim();
            if (!mimeStr.isEmpty() && !mimeStr.contains("epub")) {
                throw new ConversionException("CORRUPTED_FILE: Invalid EPUB mimetype header.");
            }
        }

        String opfPath = locateOpfPath(entries);
        Metadata metadata = Metadata.EMPTY;
        List<String> chapterPaths = new ArrayList<>();
        Document opfDoc = null;

        if (opfPath != null) {
            byte[] opfBytes = getEntryCaseInsensitive(entries, opfPath);
            if (opfBytes != null && opfBytes.length > 0) {
                try {
                    opfDoc = parseSecureXml(opfBytes);
                    metadata = parseOpfMetadata(opfDoc);
                    chapterPaths.addAll(resolveSpineChapters(opfDoc, opfPath, entries));
                } catch (Exception ex) {
                    log.debug("Falling back to deterministic EPUB chapter scan after OPF parse issue: {}", ex.getMessage());
                }
            }
        }

        // Preserve OPF spine order first, then recover any un-spined readable content chapters
        Set<String> seenLower = new HashSet<>();
        List<String> orderedUniqueChapters = new ArrayList<>();
        for (String cp : chapterPaths) {
            if (cp != null && seenLower.add(cp.toLowerCase(Locale.ROOT))) {
                orderedUniqueChapters.add(cp);
            }
        }
        entries.keySet().stream()
                .filter(k -> {
                    String low = k.toLowerCase(Locale.ROOT);
                    return (low.endsWith(".xhtml") || low.endsWith(".html") || low.endsWith(".htm"))
                            && !low.endsWith("nav.xhtml") && !low.endsWith("toc.xhtml")
                            && !seenLower.contains(low);
                })
                .sorted()
                .forEach(k -> {
                    if (seenLower.add(k.toLowerCase(Locale.ROOT))) {
                        orderedUniqueChapters.add(k);
                    }
                });
        chapterPaths = orderedUniqueChapters;

        if (chapterPaths.isEmpty()) {
            throw new ConversionException("CORRUPTED_FILE: This EPUB file has no readable chapters.");
        }

        List<DocBlock> bookBlocks = new ArrayList<>();
        Set<String> includedImageHashes = new HashSet<>();
        int chapterIndex = 0;
        for (String chapterPath : chapterPaths) {
            if (Thread.currentThread().isInterrupted()) {
                throw new ConversionException("CANCELLED: Conversion cancelled.");
            }
            byte[] chapterBytes = getEntryCaseInsensitive(entries, chapterPath);
            if (chapterBytes == null || chapterBytes.length == 0) {
                log.debug("Skipping missing EPUB chapter: {}", chapterPath);
                continue;
            }
            try {
                String xhtml = decodeChapterText(chapterBytes);
                StructuredDocument chapterDoc = htmlAdapter.parseHtmlContent(xhtml, chapterPath, entries, keepImages);
                if (!chapterDoc.hasContent()) continue;

                boolean firstBlockOfChapter = true;
                for (DocBlock b : chapterDoc.blocks()) {
                    if (b instanceof ImageBlock ib) {
                        if (!keepImages) continue;
                        includedImageHashes.add(StructuredDocument.sha256Hex(ib.imageBytes()));
                    }
                    if (firstBlockOfChapter && chapterIndex > 0 && b instanceof ParagraphBlock pb) {
                        bookBlocks.add(new ParagraphBlock(
                                pb.runs(), pb.headingLevel(), pb.isListItem(), pb.orderedList(),
                                pb.listIndex(), pb.listDepth(), pb.align(), pb.blockquote(), true
                        ));
                    } else {
                        bookBlocks.add(b);
                    }
                    firstBlockOfChapter = false;
                }
                chapterIndex++;
            } catch (Exception ex) {
                log.debug("Skipping unreadable EPUB chapter '{}': {}", chapterPath, ex.getMessage());
            }
        }

        if (keepImages && opfDoc != null && opfPath != null) {
            appendMissingCoverImage(opfDoc, opfPath, entries, includedImageHashes, bookBlocks);
        }

        if (bookBlocks.isEmpty()) {
            throw new ConversionException("INSUFFICIENT_CONTENT: We couldn't extract readable chapters from this EPUB file.");
        }
        return new StructuredDocument(metadata, bookBlocks);
    }

    private String locateOpfPath(Map<String, byte[]> entries) {
        byte[] containerBytes = entries.get("META-INF/container.xml");
        if (containerBytes != null && containerBytes.length > 0) {
            try {
                Document doc = parseSecureXml(containerBytes);
                NodeList roots = doc.getElementsByTagName("*");
                for (int i = 0; i < roots.getLength(); i++) {
                    if (roots.item(i) instanceof Element el && "rootfile".equals(el.getLocalName())) {
                        String fullPath = el.getAttribute("full-path");
                        if (fullPath != null && !fullPath.isBlank()) {
                            return SafeArchiveSupport.sanitizeZipEntryPath(fullPath.trim());
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
        return entries.keySet().stream()
                .filter(k -> k.toLowerCase(Locale.ROOT).endsWith(".opf"))
                .findFirst()
                .orElse(null);
    }

    private Metadata parseOpfMetadata(Document opf) {
        String title = firstTagText(opf, "title");
        String creator = firstTagText(opf, "creator");
        String lang = firstTagText(opf, "language");
        return new Metadata(title, creator, lang != null ? lang : "en");
    }

    private String firstTagText(Document doc, String localName) {
        NodeList nodes = doc.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            if (nodes.item(i) instanceof Element el && localName.equals(el.getLocalName())) {
                String txt = el.getTextContent() != null ? el.getTextContent().trim() : "";
                if (!txt.isEmpty()) return txt;
            }
        }
        return null;
    }

    private List<String> resolveSpineChapters(Document opfDoc, String opfPath, Map<String, byte[]> entries) {
        Map<String, String> idToHref = new LinkedHashMap<>();
        Map<String, String> idToMediaType = new HashMap<>();

        NodeList all = opfDoc.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            if (all.item(i) instanceof Element el && "item".equals(el.getLocalName())) {
                String id = el.getAttribute("id");
                String href = el.getAttribute("href");
                String media = el.getAttribute("media-type");
                if (id != null && !id.isBlank() && href != null && !href.isBlank()) {
                    String decodedHref = HtmlConversionAdapter.decodePercentPreservingPlus(href);
                    String resolved = SafeArchiveSupport.resolveRelativeEntryPath(opfPath, decodedHref);
                    if (resolved.isEmpty() || getEntryCaseInsensitive(entries, resolved) == null) {
                        resolved = SafeArchiveSupport.resolveRelativeEntryPath(opfPath, href);
                    }
                    if (!resolved.isEmpty()) {
                        idToHref.put(id, resolved);
                        idToHref.putIfAbsent(id.toLowerCase(Locale.ROOT), resolved);
                        if (media != null) {
                            idToMediaType.put(id, media);
                            idToMediaType.putIfAbsent(id.toLowerCase(Locale.ROOT), media);
                        }
                    }
                }
            }
        }

        List<String> spinePaths = new ArrayList<>();
        for (int i = 0; i < all.getLength(); i++) {
            if (all.item(i) instanceof Element el && "itemref".equals(el.getLocalName())) {
                String idref = el.getAttribute("idref");
                String path = idToHref.get(idref);
                String mime = idToMediaType.getOrDefault(idref, "");
                if (path == null && idref != null) {
                    String lowId = idref.toLowerCase(Locale.ROOT);
                    path = idToHref.get(lowId);
                    mime = idToMediaType.getOrDefault(lowId, "");
                }
                if (path != null && !path.isEmpty() && (mime.isEmpty() || mime.contains("html") || mime.contains("xml"))) {
                    String matchedKey = findMatchingEntryKey(entries, path);
                    if (matchedKey != null) {
                        spinePaths.add(matchedKey);
                    }
                }
            }
        }
        return spinePaths;
    }

    private void appendMissingCoverImage(
            Document opfDoc,
            String opfPath,
            Map<String, byte[]> entries,
            Set<String> includedImageHashes,
            List<DocBlock> bookBlocks
    ) {
        String coverHref = null;
        String coverId = null;
        NodeList all = opfDoc.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            if (all.item(i) instanceof Element el) {
                if ("meta".equals(el.getLocalName()) && "cover".equalsIgnoreCase(el.getAttribute("name"))) {
                    coverId = el.getAttribute("content");
                } else if ("item".equals(el.getLocalName()) && el.getAttribute("properties").contains("cover-image")) {
                    coverHref = el.getAttribute("href");
                }
            }
        }
        if ((coverHref == null || coverHref.isBlank()) && coverId != null && !coverId.isBlank()) {
            for (int i = 0; i < all.getLength(); i++) {
                if (all.item(i) instanceof Element el && "item".equals(el.getLocalName())
                        && coverId.equalsIgnoreCase(el.getAttribute("id"))) {
                    coverHref = el.getAttribute("href");
                    break;
                }
            }
        }
        if (coverHref != null && !coverHref.isBlank()) {
            String decoded = HtmlConversionAdapter.decodePercentPreservingPlus(coverHref);
            String resolved = SafeArchiveSupport.resolveRelativeEntryPath(opfPath, decoded);
            byte[] imgBytes = getEntryCaseInsensitive(entries, resolved);
            if (imgBytes == null) {
                imgBytes = getEntryCaseInsensitive(entries, SafeArchiveSupport.resolveRelativeEntryPath(opfPath, coverHref));
            }
            if (imgBytes != null) {
                ImageBlock ib = StructuredDocument.buildNormalizedImage(imgBytes, null, 0, 0, "center", "Cover");
                if (ib != null && includedImageHashes.add(StructuredDocument.sha256Hex(ib.imageBytes()))) {
                    bookBlocks.add(0, ib);
                }
            }
        }
    }

    private static String decodeChapterText(byte[] bytes) {
        if (bytes.length >= 2) {
            int b0 = bytes[0] & 0xFF;
            int b1 = bytes[1] & 0xFF;
            if (b0 == 0xFE && b1 == 0xFF) {
                return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE);
            }
            if (b0 == 0xFF && b1 == 0xFE) {
                return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE);
            }
        }
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
            return new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8);
        }
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private String findMatchingEntryKey(Map<String, byte[]> entries, String path) {
        if (entries.containsKey(path)) return path;
        for (String key : entries.keySet()) {
            if (key.equalsIgnoreCase(path)) {
                return key;
            }
        }
        return null;
    }

    private byte[] getEntryCaseInsensitive(Map<String, byte[]> entries, String path) {
        byte[] direct = entries.get(path);
        if (direct != null) return direct;
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            if (e.getKey().equalsIgnoreCase(path)) {
                return e.getValue();
            }
        }
        return null;
    }

    private Document parseSecureXml(byte[] xmlBytes) throws Exception {
        var dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setExpandEntityReferences(false);
        return dbf.newDocumentBuilder().parse(new ByteArrayInputStream(xmlBytes));
    }
}
