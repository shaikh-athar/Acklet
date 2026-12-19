package com.code.acklet.translate.format;

import com.code.acklet.converter.engine.doc.SafeArchiveSupport;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.SegmentUnit;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Mode B full-fidelity OpenDocument Text (.odt) handler keying paragraph/heading nodes by
 * ZIP entry + XML XPath. Preserves styles, nested span styling from the first styled span,
 * tables, frames, images, mimetype entry, and updates <dc:language> metadata when present.
 */
@Component
public class OdtTranslationHandler implements FormatTranslationHandler {

    @Override
    public TranslateFormat format() {
        return TranslateFormat.ODT;
    }

    @Override
    public ExtractedDocument extract(Path source, TranslateOptions options) throws Exception {
        Map<String, byte[]> entries = SafeArchiveSupport.readZipEntries(source);
        byte[] contentXml = entries.get("content.xml");
        if (contentXml == null || contentXml.length == 0) {
            throw new ConversionException("CORRUPTED_FILE: OpenDocument content.xml is missing.");
        }

        List<SegmentUnit> segments = new ArrayList<>();
        int segIdx = 0;

        Document contentDoc = parseSecureXml(contentXml);
        for (AddressedParagraph p : collectParagraphElements("content.xml", contentDoc)) {
            String txt = p.element().getTextContent();
            if (txt == null || txt.isBlank()) continue;
            segments.add(SegmentUnit.builder()
                    .id("seg-" + segIdx)
                    .index(segIdx++)
                    .nodeAddress(p.address())
                    .nodeKind("odt_paragraph")
                    .text(txt)
                    .pageNumber(1)
                    .locationHint("Document Body")
                    .build());
        }

        if (options != null && options.isTranslateHeadersFooters() && entries.containsKey("styles.xml")) {
            Document stylesDoc = parseSecureXml(entries.get("styles.xml"));
            for (AddressedParagraph p : collectParagraphElements("styles.xml", stylesDoc)) {
                String txt = p.element().getTextContent();
                if (txt == null || txt.isBlank()) continue;
                segments.add(SegmentUnit.builder()
                        .id("seg-" + segIdx)
                        .index(segIdx++)
                        .nodeAddress(p.address())
                        .nodeKind("header_footer")
                        .text(txt)
                        .pageNumber(1)
                        .locationHint("Header/Footer")
                        .build());
            }
        }

        int imageCount = (int) entries.keySet().stream()
                .filter(k -> k.startsWith("Pictures/"))
                .count();
        int charCount = segments.stream().mapToInt(s -> s.getText().length()).sum();
        int pages = Math.max(1, (int) Math.ceil(charCount / 1800.0));

        ExtractedDocument doc = ExtractedDocument.builder()
                .format(TranslateFormat.ODT)
                .pageCount(pages)
                .charCount(charCount)
                .imageCount(imageCount)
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
        boolean includeHeadersFooters = options != null && options.isTranslateHeadersFooters();
        Map<String, String> byAddress = NodeAddressSupport.buildTranslationByAddress(extracted, translatedSegments);

        Document contentDoc = parseSecureXml(entries.get("content.xml"));
        applyTranslations("content.xml", contentDoc, byAddress, bilingual);
        entries.put("content.xml", serializeXml(contentDoc));

        if (includeHeadersFooters && entries.containsKey("styles.xml")) {
            Document stylesDoc = parseSecureXml(entries.get("styles.xml"));
            applyTranslations("styles.xml", stylesDoc, byAddress, bilingual);
            entries.put("styles.xml", serializeXml(stylesDoc));
        }

        if (entries.containsKey("meta.xml") && targetLanguage != null && !targetLanguage.isBlank()) {
            String meta = new String(entries.get("meta.xml"), StandardCharsets.UTF_8);
            if (meta.matches("(?is).*<dc:language\\b[^>]*>[^<]*</dc:language>.*")) {
                meta = meta.replaceAll("(?is)<dc:language\\b[^>]*>[^<]*</dc:language>",
                        "<dc:language>" + targetLanguage + "</dc:language>");
                entries.put("meta.xml", meta.getBytes(StandardCharsets.UTF_8));
            }
        }

        writeOdfArchive(target, entries);
    }

    private void applyTranslations(String entryName, Document doc, Map<String, String> byAddress, boolean bilingual) {
        for (AddressedParagraph p : collectParagraphElements(entryName, doc)) {
            String tgt = byAddress.get(p.address());
            if (tgt == null) continue;
            Element el = p.element();
            String original = el.getTextContent();
            String newText = bilingual ? (original + "\n" + tgt) : tgt;

            // Keep the first styled <text:span> if one wraps the paragraph text
            Element firstSpan = findFirstDirectSpan(el);
            clearTextNodesExcept(el, firstSpan);
            if (firstSpan != null) {
                firstSpan.setTextContent(newText);
            } else {
                el.appendChild(doc.createTextNode(newText));
            }
        }
    }

    private Element findFirstDirectSpan(Element el) {
        NodeList children = el.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node ch = children.item(i);
            if (ch instanceof Element childEl) {
                String local = childEl.getLocalName() != null ? childEl.getLocalName() : childEl.getNodeName();
                if ("span".equals(local)) {
                    return childEl;
                }
            }
        }
        return null;
    }

    private void clearTextNodesExcept(Element el, Element keepSpan) {
        NodeList children = el.getChildNodes();
        for (int i = children.getLength() - 1; i >= 0; i--) {
            Node child = children.item(i);
            if (child == keepSpan) continue;
            if (child.getNodeType() == Node.TEXT_NODE) {
                el.removeChild(child);
            } else if (child instanceof Element childEl) {
                String local = childEl.getLocalName() != null ? childEl.getLocalName() : childEl.getNodeName();
                if ("span".equals(local) || "s".equals(local) || "tab".equals(local) || "line-break".equals(local)) {
                    el.removeChild(child);
                }
            }
        }
    }

    private record AddressedParagraph(String address, Element element) {}

    private List<AddressedParagraph> collectParagraphElements(String entryName, Document doc) {
        List<AddressedParagraph> list = new ArrayList<>();
        walkDom(entryName, doc.getDocumentElement(), "", new HashMap<>(), list);
        return list;
    }

    private void walkDom(
            String entryName,
            Node node,
            String parentPath,
            Map<String, Integer> siblingCounters,
            List<AddressedParagraph> out
    ) {
        if (node == null) return;
        if (node instanceof Element el) {
            String local = el.getLocalName() != null ? el.getLocalName() : el.getNodeName();
            int ord = siblingCounters.merge(parentPath + "/" + local, 1, Integer::sum);
            String curPath = parentPath + "/" + local + "[" + ord + "]";
            if (("p".equals(local) || "h".equals(local)) && !hasNestedParagraph(el)) {
                out.add(new AddressedParagraph("entry=" + entryName + ";dom=" + curPath, el));
                return;
            }
            NodeList children = el.getChildNodes();
            for (int i = 0; i < children.getLength(); i++) {
                walkDom(entryName, children.item(i), curPath, siblingCounters, out);
            }
        }
    }

    private boolean hasNestedParagraph(Element el) {
        NodeList children = el.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node c = children.item(i);
            if (c instanceof Element ce) {
                String local = ce.getLocalName() != null ? ce.getLocalName() : ce.getNodeName();
                if ("p".equals(local) || "h".equals(local)) return true;
                if (hasNestedParagraph(ce)) return true;
            }
        }
        return false;
    }

    private Document parseSecureXml(byte[] bytes) throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setXIncludeAware(false);
        dbf.setExpandEntityReferences(false);
        DocumentBuilder builder = dbf.newDocumentBuilder();
        return builder.parse(new ByteArrayInputStream(bytes));
    }

    private byte[] serializeXml(Document doc) throws Exception {
        TransformerFactory tf = TransformerFactory.newInstance();
        tf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        Transformer transformer = tf.newTransformer();
        transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        transformer.transform(new DOMSource(doc), new StreamResult(baos));
        return baos.toByteArray();
    }

    private void writeOdfArchive(Path target, Map<String, byte[]> entries) throws Exception {
        try (ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(target)))) {
            byte[] mime = entries.getOrDefault("mimetype", "application/vnd.oasis.opendocument.text".getBytes(StandardCharsets.US_ASCII));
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
                ZipEntry ze = new ZipEntry(e.getKey());
                zos.putNextEntry(ze);
                zos.write(e.getValue());
                zos.closeEntry();
            }
        }
    }
}
