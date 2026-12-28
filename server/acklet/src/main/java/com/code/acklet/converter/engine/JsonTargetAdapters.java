package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import com.code.acklet.converter.exception.ConversionFailedException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.MappingIterator;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.*;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import com.fasterxml.jackson.dataformat.yaml.YAMLGenerator;
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.w3c.dom.*;
import org.xml.sax.InputSource;
import org.xml.sax.SAXParseException;
import org.yaml.snakeyaml.LoaderOptions;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.StringReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Pure-Java conversion helpers for structured JSON target formats:
 * CSV, TSV, XLSX, ODS, YAML, XML, GeoJSON, ICS, and VCF.
 */
final class JsonTargetAdapters {

    private static final List<String> RECORD_ENVELOPE_KEYS = List.of(
            "items", "records", "data", "rows", "results", "entries", "links", "urls",
            "features", "events", "appointments", "meetings", "contacts", "people", "users", "locations", "places"
    );

    private JsonTargetAdapters() {}

    record TabularData(List<String> headers, List<List<JsonNode>> rows) {}

    // ── Structured Parsers (JSON / YAML / XML) ────────────────────────────────

    static JsonNode parseJson(Path source, ObjectMapper baseMapper) throws IOException {
        String raw = stripUtf8Bom(Files.readString(source, StandardCharsets.UTF_8));
        if (raw.isBlank()) {
            throw new ConversionException("CORRUPTED_FILE: JSON input is empty.");
        }
        try {
            JsonNode tree = baseMapper.copy()
                    .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readTree(raw);
            if (tree == null || tree.isMissingNode() || tree.isNull()) {
                throw new ConversionException("CORRUPTED_FILE: JSON input is empty or null.");
            }
            return tree;
        } catch (JsonProcessingException jpe) {
            var loc = jpe.getLocation();
            String pos = loc != null ? " near line " + loc.getLineNr() + ", column " + loc.getColumnNr() : "";
            throw new ConversionException("CORRUPTED_FILE: Malformed JSON input" + pos + ".");
        }
    }

    static JsonNode parseYaml(Path source) throws IOException {
        String raw = stripUtf8Bom(Files.readString(source, StandardCharsets.UTF_8));
        if (raw.isBlank()) {
            throw new ConversionException("CORRUPTED_FILE: YAML input is empty.");
        }
        try {
            YAMLMapper mapper = buildLargeYamlMapper();
            var parser = mapper.getFactory().createParser(raw);
            MappingIterator<JsonNode> it = mapper.readValues(parser, JsonNode.class);
            List<JsonNode> docs = new ArrayList<>();
            while (it.hasNextValue()) {
                JsonNode doc = it.nextValue();
                if (doc != null && !doc.isMissingNode() && !doc.isNull()) {
                    docs.add(doc);
                }
            }
            if (docs.isEmpty()) {
                throw new ConversionException("CORRUPTED_FILE: YAML input is empty or contains no data.");
            }
            if (docs.size() == 1) {
                return docs.get(0);
            }
            ArrayNode multi = JsonNodeFactory.instance.arrayNode();
            docs.forEach(multi::add);
            return multi;
        } catch (ConversionException ce) {
            throw ce;
        } catch (JsonProcessingException jpe) {
            var loc = jpe.getLocation();
            String pos = loc != null ? " near line " + loc.getLineNr() + ", column " + loc.getColumnNr() : "";
            throw new ConversionException("CORRUPTED_FILE: Malformed YAML input" + pos + ".");
        } catch (Exception e) {
            throw new ConversionException("CORRUPTED_FILE: Malformed YAML input.");
        }
    }

    static JsonNode parseXml(Path source, ObjectMapper mapper) throws IOException {
        String raw = stripUtf8Bom(Files.readString(source, StandardCharsets.UTF_8));
        if (raw.isBlank()) {
            throw new ConversionException("CORRUPTED_FILE: XML input is empty.");
        }
        try {
            DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
            dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
            dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            dbf.setExpandEntityReferences(false);
            dbf.setNamespaceAware(true);
            DocumentBuilder db = dbf.newDocumentBuilder();
            db.setErrorHandler(null);
            Document doc = db.parse(new InputSource(new StringReader(raw)));
            Element root = doc.getDocumentElement();
            if (root == null) {
                throw new ConversionException("CORRUPTED_FILE: XML document has no root element.");
            }
            ObjectNode out = mapper.createObjectNode();
            out.set(root.getNodeName(), convertDomElement(root, mapper));
            return out;
        } catch (ConversionException ce) {
            throw ce;
        } catch (SAXParseException spe) {
            throw new ConversionException("CORRUPTED_FILE: Malformed XML input near line "
                    + spe.getLineNumber() + ", column " + spe.getColumnNumber() + ".");
        } catch (Exception e) {
            throw new ConversionException("CORRUPTED_FILE: Malformed XML input.");
        }
    }

    private static JsonNode convertDomElement(Element element, ObjectMapper mapper) {
        NamedNodeMap attrMap = element.getAttributes();
        Map<String, JsonNode> attrs = new LinkedHashMap<>();
        for (int i = 0; i < attrMap.getLength(); i++) {
            Node a = attrMap.item(i);
            attrs.put("@" + a.getNodeName(), parseXmlScalar(a.getNodeValue()));
        }

        Map<String, List<JsonNode>> childrenByTag = new LinkedHashMap<>();
        StringBuilder textBuf = new StringBuilder();
        NodeList children = element.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            short type = child.getNodeType();
            if (type == Node.ELEMENT_NODE) {
                String tagName = child.getNodeName();
                childrenByTag.computeIfAbsent(tagName, k -> new ArrayList<>())
                        .add(convertDomElement((Element) child, mapper));
            } else if (type == Node.TEXT_NODE || type == Node.CDATA_SECTION_NODE) {
                textBuf.append(child.getNodeValue());
            }
        }

        String trimmedText = textBuf.toString().trim();
        boolean hasAttrs = !attrs.isEmpty();
        boolean hasChildren = !childrenByTag.isEmpty();

        if (!hasAttrs && !hasChildren) {
            return trimmedText.isEmpty() ? NullNode.instance : parseXmlScalar(trimmedText);
        }

        ObjectNode obj = mapper.createObjectNode();
        attrs.forEach(obj::set);

        if (!hasChildren) {
            if (!trimmedText.isEmpty()) {
                obj.set("#text", parseXmlScalar(trimmedText));
            }
            return obj;
        }

        for (Map.Entry<String, List<JsonNode>> entry : childrenByTag.entrySet()) {
            List<JsonNode> list = entry.getValue();
            if (list.size() == 1) {
                obj.set(entry.getKey(), list.get(0));
            } else {
                ArrayNode arr = obj.putArray(entry.getKey());
                list.forEach(arr::add);
            }
        }
        if (!trimmedText.isEmpty()) {
            obj.set("#text", TextNode.valueOf(trimmedText));
        }
        return obj;
    }

    private static JsonNode parseXmlScalar(String raw) {
        if (raw == null) return NullNode.instance;
        String s = raw.trim();
        if (s.isEmpty()) return TextNode.valueOf("");
        if ("true".equals(s)) return BooleanNode.TRUE;
        if ("false".equals(s)) return BooleanNode.FALSE;
        // Keep leading-zero identifiers (e.g. "007", "0123") and very long digit strings as text
        if (s.matches("^-?(?:0|[1-9]\\d{0,17})$")) {
            try {
                long v = Long.parseLong(s);
                if (v >= Integer.MIN_VALUE && v <= Integer.MAX_VALUE) {
                    return IntNode.valueOf((int) v);
                }
                return LongNode.valueOf(v);
            } catch (NumberFormatException ignored) {}
        }
        if (s.matches("^-?(?:0|[1-9]\\d*)\\.\\d{1,12}$")) {
            try {
                return DecimalNode.valueOf(new BigDecimal(s));
            } catch (NumberFormatException ignored) {}
        }
        return TextNode.valueOf(s);
    }

    static YAMLMapper buildLargeYamlMapper() {
        LoaderOptions loaderOptions = new LoaderOptions();
        loaderOptions.setCodePointLimit(64 * 1024 * 1024);
        loaderOptions.setMaxAliasesForCollections(200);
        YAMLFactory factory = YAMLFactory.builder()
                .loaderOptions(loaderOptions)
                .build();
        return new YAMLMapper(factory);
    }

    private static String stripUtf8Bom(String s) {
        return (s != null && !s.isEmpty() && s.charAt(0) == '\uFEFF') ? s.substring(1) : s;
    }

    // ── JSON & YAML ───────────────────────────────────────────────────────────

    static void writeJson(JsonNode tree, Path target, ConversionOptions options) throws IOException {
        if (isCompact(options)) {
            new ObjectMapper().writeValue(target.toFile(), tree);
            return;
        }
        int spaces = resolveIndentSize(options);
        ObjectMapper pretty = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
        if (spaces == 4) {
            DefaultPrettyPrinter printer = new DefaultPrettyPrinter();
            printer.indentArraysWith(DefaultIndenter.SYSTEM_LINEFEED_INSTANCE);
            printer.indentObjectsWith(new DefaultIndenter("    ", "\n"));
            pretty.writer(printer).writeValue(target.toFile(), tree);
        } else {
            pretty.writeValue(target.toFile(), tree);
        }
    }

    static void writeYaml(JsonNode tree, Path target, ConversionOptions options) throws IOException {
        boolean minimize = isCompact(options);
        YAMLMapper.Builder builder = YAMLMapper.builder()
                .disable(YAMLGenerator.Feature.WRITE_DOC_START_MARKER);
        if (minimize) {
            builder.enable(YAMLGenerator.Feature.MINIMIZE_QUOTES);
        }
        YAMLMapper mapper = builder.build();
        mapper.writeValue(target.toFile(), tree);
    }

    // ── XML ───────────────────────────────────────────────────────────────────

    static void writeXml(JsonNode tree, Path target, ConversionOptions options) throws IOException {
        boolean compact = isCompact(options);
        int indentSize = resolveIndentSize(options);
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
        if (!compact) sb.append('\n');

        if (tree.isObject() && tree.size() == 1) {
            Map.Entry<String, JsonNode> only = tree.fields().next();
            String rootTag = sanitizeXmlName(only.getKey());
            if (only.getValue().isArray()) {
                sb.append('<').append(rootTag).append('>');
                if (!compact && !only.getValue().isEmpty()) sb.append('\n');
                for (JsonNode child : only.getValue()) {
                    appendXmlElement(sb, "item", child, 1, compact, indentSize);
                }
                sb.append("</").append(rootTag).append('>');
                if (!compact) sb.append('\n');
            } else {
                appendXmlElement(sb, rootTag, only.getValue(), 0, compact, indentSize);
            }
        } else if (tree.isArray()) {
            sb.append("<root>");
            if (!compact && !tree.isEmpty()) sb.append('\n');
            for (JsonNode child : tree) {
                appendXmlElement(sb, "item", child, 1, compact, indentSize);
            }
            sb.append("</root>");
            if (!compact) sb.append('\n');
        } else {
            appendXmlElement(sb, "root", tree, 0, compact, indentSize);
        }
        Files.writeString(target, sb.toString(), StandardCharsets.UTF_8);
    }

    private static void appendXmlElement(StringBuilder sb, String tag, JsonNode node, int depth, boolean compact, int indentSize) {
        String indent = compact ? "" : " ".repeat(depth * indentSize);
        if (node == null || node.isNull()) {
            sb.append(indent).append('<').append(tag).append("/>");
            if (!compact) sb.append('\n');
            return;
        }
        if (node.isArray()) {
            for (JsonNode item : node) {
                appendXmlElement(sb, tag, item, depth, compact, indentSize);
            }
            return;
        }
        if (node.isObject()) {
            Map<String, String> attrs = new LinkedHashMap<>();
            List<Map.Entry<String, JsonNode>> elements = new ArrayList<>();
            String inlineText = null;

            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String k = entry.getKey();
                JsonNode v = entry.getValue();
                if (k.startsWith("@") && k.length() > 1 && v != null && v.isValueNode()) {
                    attrs.put(sanitizeXmlName(k.substring(1)), v.isNull() ? "" : v.asText());
                } else if ("#text".equals(k) && v != null && v.isValueNode()) {
                    inlineText = v.isNull() ? "" : v.asText();
                } else {
                    elements.add(entry);
                }
            }

            sb.append(indent).append('<').append(tag);
            for (Map.Entry<String, String> a : attrs.entrySet()) {
                sb.append(' ').append(a.getKey()).append("=\"").append(escapeXml(a.getValue())).append('"');
            }
            if (elements.isEmpty() && (inlineText == null || inlineText.isEmpty())) {
                sb.append("/>");
                if (!compact) sb.append('\n');
                return;
            }
            sb.append('>');
            if (elements.isEmpty()) {
                sb.append(escapeXml(inlineText)).append("</").append(tag).append('>');
                if (!compact) sb.append('\n');
                return;
            }
            if (!compact) sb.append('\n');
            if (inlineText != null && !inlineText.isBlank()) {
                sb.append(compact ? "" : " ".repeat((depth + 1) * indentSize)).append(escapeXml(inlineText));
                if (!compact) sb.append('\n');
            }
            for (Map.Entry<String, JsonNode> child : elements) {
                appendXmlElement(sb, sanitizeXmlName(child.getKey()), child.getValue(), depth + 1, compact, indentSize);
            }
            sb.append(indent).append("</").append(tag).append('>');
            if (!compact) sb.append('\n');
            return;
        }
        sb.append(indent).append('<').append(tag).append('>')
                .append(escapeXml(node.asText()))
                .append("</").append(tag).append('>');
        if (!compact) sb.append('\n');
    }

    private static String sanitizeXmlName(String raw) {
        if (raw == null || raw.isBlank()) return "item";
        String trimmed = raw.trim();
        // Preserve valid XML QName prefixes like "ns:order" while cleaning unsafe characters
        String cleaned = trimmed.replaceAll("[^A-Za-z0-9_.:-]", "_");
        int firstColon = cleaned.indexOf(':');
        if (firstColon > 0) {
            String prefix = cleaned.substring(0, firstColon);
            String local = cleaned.substring(firstColon + 1).replace(":", "_");
            cleaned = prefix + (local.isEmpty() ? "_item" : ":" + local);
        } else {
            cleaned = cleaned.replace(":", "_");
        }
        if (cleaned.isEmpty() || (!Character.isLetter(cleaned.charAt(0)) && cleaned.charAt(0) != '_')) {
            cleaned = "n_" + cleaned;
        }
        if (cleaned.toLowerCase(Locale.ROOT).startsWith("xml") && !"xmlns".equalsIgnoreCase(cleaned)
                && !cleaned.toLowerCase(Locale.ROOT).startsWith("xmlns:")) {
            cleaned = "n_" + cleaned;
        }
        return cleaned;
    }

    private static String escapeXml(String text) {
        if (text == null) return "";
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            switch (c) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                case '\'' -> out.append("&apos;");
                default -> {
                    if (c == 0x9 || c == 0xA || c == 0xD || (c >= 0x20 && c <= 0xD7FF) || (c >= 0xE000 && c <= 0xFFFD)) {
                        out.append(c);
                    }
                }
            }
        }
        return out.toString();
    }

    // ── Tabular Extraction (CSV / TSV / XLSX / ODS) ───────────────────────────

    static void writeDelimited(JsonNode tree, Path target, char delimiter, ConversionOptions options) throws IOException {
        boolean flatten = options == null || options.isFlatten();
        TabularData table = extractTable(tree, flatten);
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writeDelimitedRow(writer, table.headers(), delimiter);
            for (List<JsonNode> row : table.rows()) {
                List<String> cellTexts = new ArrayList<>(table.headers().size());
                for (JsonNode cell : row) {
                    cellTexts.add(jsonNodeToCellString(cell));
                }
                writeDelimitedRow(writer, cellTexts, delimiter);
            }
        }
    }

    private static void writeDelimitedRow(BufferedWriter writer, List<String> cells, char delimiter) throws IOException {
        List<String> formatted = new ArrayList<>(cells.size());
        for (String cell : cells) {
            formatted.add(escapeDelimitedCell(cell, delimiter));
        }
        writer.write(String.join(String.valueOf(delimiter), formatted));
        writer.newLine();
    }

    private static String escapeDelimitedCell(String val, char delimiter) {
        if (val == null) return "";
        if (val.indexOf(delimiter) >= 0 || val.contains("\"") || val.contains("\n") || val.contains("\r")) {
            return "\"" + val.replace("\"", "\"\"") + "\"";
        }
        return val;
    }

    static void writeXlsx(JsonNode tree, Path target, ConversionOptions options) throws IOException {
        boolean flatten = options == null || options.isFlatten();
        TabularData table = extractTable(tree, flatten);

        try (Workbook workbook = new XSSFWorkbook();
             OutputStream os = Files.newOutputStream(target)) {
            Sheet sheet = workbook.createSheet("Data");
            sheet.createFreezePane(0, 1);

            CellStyle headerStyle = workbook.createCellStyle();
            Font headerFont = workbook.createFont();
            headerFont.setBold(true);
            headerFont.setColor(IndexedColors.BLACK.getIndex());
            headerStyle.setFont(headerFont);
            headerStyle.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
            headerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            headerStyle.setBorderBottom(BorderStyle.MEDIUM);

            CellStyle dataStyle = workbook.createCellStyle();
            dataStyle.setBorderBottom(BorderStyle.THIN);
            dataStyle.setBorderTop(BorderStyle.THIN);
            dataStyle.setBorderLeft(BorderStyle.THIN);
            dataStyle.setBorderRight(BorderStyle.THIN);

            Row headerRow = sheet.createRow(0);
            for (int c = 0; c < table.headers().size(); c++) {
                Cell cell = headerRow.createCell(c);
                cell.setCellStyle(headerStyle);
                cell.setCellValue(table.headers().get(c));
            }

            int rIdx = 1;
            for (List<JsonNode> rowNodes : table.rows()) {
                Row row = sheet.createRow(rIdx++);
                for (int c = 0; c < table.headers().size(); c++) {
                    Cell cell = row.createCell(c);
                    cell.setCellStyle(dataStyle);
                    JsonNode val = c < rowNodes.size() ? rowNodes.get(c) : null;
                    writeXlsxCellValue(cell, val);
                }
            }

            for (int c = 0; c < table.headers().size(); c++) {
                sheet.autoSizeColumn(c);
                int w = sheet.getColumnWidth(c);
                if (w < 3000) sheet.setColumnWidth(c, 3200);
                if (w > 12000) sheet.setColumnWidth(c, 12000);
            }

            workbook.write(os);
        }
    }

    private static void writeXlsxCellValue(Cell cell, JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) {
            cell.setCellValue("");
            return;
        }
        if (node.isNumber()) {
            cell.setCellValue(node.asDouble());
            return;
        }
        if (node.isBoolean()) {
            cell.setCellValue(node.asBoolean());
            return;
        }
        String text = jsonNodeToCellString(node);
        if (text.length() > 32767) {
            text = text.substring(0, 32767);
        }
        cell.setCellValue(text);
    }

    static void writeOds(JsonNode tree, Path target, ConversionOptions options) throws IOException {
        boolean flatten = options == null || options.isFlatten();
        TabularData table = extractTable(tree, flatten);

        StringBuilder contentXml = new StringBuilder();
        contentXml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<office:document-content xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" ")
                .append("xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" ")
                .append("xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" ")
                .append("xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" ")
                .append("xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" ")
                .append("office:version=\"1.2\">\n")
                .append("  <office:automatic-styles>\n")
                .append("    <style:style style:name=\"co1\" style:family=\"table-column\"><style:table-column-properties style:column-width=\"3.2cm\"/></style:style>\n")
                .append("    <style:style style:name=\"hdr\" style:family=\"table-cell\"><style:table-cell-properties fo:background-color=\"#EDF2F7\" fo:border=\"0.5pt solid #CBD5E1\"/><style:text-properties fo:font-weight=\"bold\"/></style:style>\n")
                .append("    <style:style style:name=\"dat\" style:family=\"table-cell\"><style:table-cell-properties fo:border=\"0.5pt solid #E2E8F0\"/></style:style>\n")
                .append("  </office:automatic-styles>\n")
                .append("  <office:body><office:spreadsheet><table:table table:name=\"Data\">\n");

        contentXml.append("    <table:table-column table:style-name=\"co1\" table:number-columns-repeated=\"")
                .append(Math.max(1, table.headers().size())).append("\"/>\n");

        // Header row
        contentXml.append("    <table:table-row>\n");
        for (String h : table.headers()) {
            contentXml.append("      <table:table-cell table:style-name=\"hdr\" office:value-type=\"string\"><text:p>")
                    .append(escapeXml(h)).append("</text:p></table:table-cell>\n");
        }
        contentXml.append("    </table:table-row>\n");

        // Data rows
        for (List<JsonNode> rowNodes : table.rows()) {
            contentXml.append("    <table:table-row>\n");
            for (int c = 0; c < table.headers().size(); c++) {
                JsonNode node = c < rowNodes.size() ? rowNodes.get(c) : null;
                appendOdsCell(contentXml, node);
            }
            contentXml.append("    </table:table-row>\n");
        }

        contentXml.append("  </table:table></office:spreadsheet></office:body>\n</office:document-content>\n");

        String manifestXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
                  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>
                  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
                  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
                  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
                </manifest:manifest>
                """;
        String stylesXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2">
                  <office:styles/>
                </office:document-styles>
                """;
        String metaXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2">
                  <office:meta/>
                </office:document-meta>
                """;

        byte[] mimetypeBytes = "application/vnd.oasis.opendocument.spreadsheet".getBytes(StandardCharsets.UTF_8);
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(target))) {
            ZipEntry mimetypeEntry = new ZipEntry("mimetype");
            mimetypeEntry.setMethod(ZipEntry.STORED);
            mimetypeEntry.setSize(mimetypeBytes.length);
            mimetypeEntry.setCompressedSize(mimetypeBytes.length);
            CRC32 crc = new CRC32();
            crc.update(mimetypeBytes);
            mimetypeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimetypeEntry);
            zos.write(mimetypeBytes);
            zos.closeEntry();

            writeZipTextEntry(zos, "META-INF/manifest.xml", manifestXml);
            writeZipTextEntry(zos, "styles.xml", stylesXml);
            writeZipTextEntry(zos, "meta.xml", metaXml);
            writeZipTextEntry(zos, "content.xml", contentXml.toString());
        }
    }

    private static void appendOdsCell(StringBuilder sb, JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) {
            sb.append("      <table:table-cell table:style-name=\"dat\" office:value-type=\"string\"><text:p/></table:table-cell>\n");
            return;
        }
        if (node.isNumber()) {
            String numStr = node.asText();
            sb.append("      <table:table-cell table:style-name=\"dat\" office:value-type=\"float\" office:value=\"")
                    .append(escapeXml(numStr)).append("\"><text:p>").append(escapeXml(numStr)).append("</text:p></table:table-cell>\n");
            return;
        }
        if (node.isBoolean()) {
            String boolStr = node.asBoolean() ? "true" : "false";
            sb.append("      <table:table-cell table:style-name=\"dat\" office:value-type=\"boolean\" office:boolean-value=\"")
                    .append(boolStr).append("\"><text:p>").append(boolStr).append("</text:p></table:table-cell>\n");
            return;
        }
        sb.append("      <table:table-cell table:style-name=\"dat\" office:value-type=\"string\"><text:p>")
                .append(escapeXml(jsonNodeToCellString(node))).append("</text:p></table:table-cell>\n");
    }

    private static void writeZipTextEntry(ZipOutputStream zos, String name, String content) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(content.getBytes(StandardCharsets.UTF_8));
        zos.closeEntry();
    }

    static TabularData extractTable(JsonNode tree, boolean flatten) {
        if (tree == null || tree.isNull() || tree.isMissingNode()) {
            throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
        }

        JsonNode normalized = unwrapEnvelopeArray(tree);
        List<Map<String, JsonNode>> rowMaps = new ArrayList<>();
        Set<String> headerSet = new LinkedHashSet<>();

        if (normalized.isArray()) {
            if (normalized.isEmpty()) {
                throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
            }
            boolean allPrimitives = true;
            boolean allArrays = true;
            for (JsonNode el : normalized) {
                if (!el.isValueNode() && !el.isNull()) allPrimitives = false;
                if (!el.isArray()) allArrays = false;
            }
            if (allPrimitives) {
                headerSet.add("value");
                for (JsonNode el : normalized) {
                    Map<String, JsonNode> row = new LinkedHashMap<>();
                    row.put("value", el);
                    rowMaps.add(row);
                }
            } else if (allArrays) {
                int maxCols = 0;
                for (JsonNode arr : normalized) maxCols = Math.max(maxCols, arr.size());
                if (maxCols == 0) {
                    throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
                }
                List<String> headers = new ArrayList<>(maxCols);
                for (int i = 0; i < maxCols; i++) headers.add("col_" + (i + 1));
                headerSet.addAll(headers);
                for (JsonNode arr : normalized) {
                    Map<String, JsonNode> row = new LinkedHashMap<>();
                    for (int i = 0; i < maxCols; i++) {
                        row.put(headers.get(i), i < arr.size() ? arr.get(i) : null);
                    }
                    rowMaps.add(row);
                }
            } else {
                for (JsonNode item : normalized) {
                    Map<String, JsonNode> row = new LinkedHashMap<>();
                    if (item.isObject()) {
                        collectRowFields("", item, row, flatten);
                    } else {
                        row.put("value", item);
                    }
                    rowMaps.add(row);
                    headerSet.addAll(row.keySet());
                }
            }
        } else if (normalized.isObject()) {
            if (normalized.isEmpty()) {
                throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
            }
            Map<String, JsonNode> row = new LinkedHashMap<>();
            collectRowFields("", normalized, row, flatten);
            rowMaps.add(row);
            headerSet.addAll(row.keySet());
        } else {
            headerSet.add("value");
            Map<String, JsonNode> row = new LinkedHashMap<>();
            row.put("value", normalized);
            rowMaps.add(row);
        }

        if (headerSet.isEmpty() || rowMaps.isEmpty()) {
            throw new ConversionFailedException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
        }

        List<String> headers = new ArrayList<>(headerSet);
        List<List<JsonNode>> rows = new ArrayList<>(rowMaps.size());
        for (Map<String, JsonNode> map : rowMaps) {
            List<JsonNode> row = new ArrayList<>(headers.size());
            for (String h : headers) {
                row.add(map.get(h));
            }
            rows.add(row);
        }
        return new TabularData(headers, rows);
    }

    private static JsonNode unwrapEnvelopeArray(JsonNode tree) {
        return unwrapEnvelopeArrayRecursive(tree, 0);
    }

    private static JsonNode unwrapEnvelopeArrayRecursive(JsonNode node, int depth) {
        if (node == null || !node.isObject() || depth > 5) return node;
        for (String key : RECORD_ENVELOPE_KEYS) {
            JsonNode candidate = node.get(key);
            if (candidate != null && candidate.isArray() && !candidate.isEmpty() && candidate.get(0).isObject()) {
                return candidate;
            }
        }
        // Any object containing a single non-empty array-of-objects property unwraps cleanly to table rows
        JsonNode singleObjArray = null;
        int objArrayCount = 0;
        List<JsonNode> childObjects = new ArrayList<>();
        Iterator<JsonNode> it = node.elements();
        while (it.hasNext()) {
            JsonNode child = it.next();
            if (child.isArray() && !child.isEmpty() && child.get(0).isObject()) {
                singleObjArray = child;
                objArrayCount++;
            } else if (child.isObject()) {
                childObjects.add(child);
            }
        }
        if (objArrayCount == 1 && singleObjArray != null) {
            return singleObjArray;
        }
        // Recurse through nested root/container wrappers (e.g. XML <catalog><product>...</product></catalog>)
        for (JsonNode childObj : childObjects) {
            JsonNode nested = unwrapEnvelopeArrayRecursive(childObj, depth + 1);
            if (nested != childObj && nested.isArray()) {
                return nested;
            }
        }
        return node;
    }

    private static void collectRowFields(String prefix, JsonNode node, Map<String, JsonNode> out, boolean flatten) {
        if (node == null || node.isNull()) {
            if (!prefix.isEmpty()) out.put(prefix, node);
            return;
        }
        if (node.isObject()) {
            if (!flatten && !prefix.isEmpty()) {
                out.put(prefix, node);
                return;
            }
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String key = prefix.isEmpty() ? entry.getKey() : prefix + "." + entry.getKey();
                collectRowFields(key, entry.getValue(), out, flatten);
            }
        } else {
            out.put(prefix.isEmpty() ? "value" : prefix, node);
        }
    }

    private static String jsonNodeToCellString(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return "";
        if (node.isValueNode()) return node.asText();
        if (node.isArray()) {
            boolean allValues = true;
            for (JsonNode el : node) {
                if (!el.isValueNode() && !el.isNull()) {
                    allValues = false;
                    break;
                }
            }
            if (allValues) {
                List<String> items = new ArrayList<>();
                for (JsonNode el : node) items.add(el.isNull() ? "" : el.asText());
                return String.join("; ", items);
            }
        }
        return node.toString();
    }

    // ── GeoJSON / ICS / VCF (Semantic Engine Delegation) ──────────────────────

    static void writeGeoJson(JsonNode tree, Path target, ObjectMapper jsonMapper, ConversionOptions options) throws IOException {
        GeoJsonSemanticConverter.writeGeoJson(tree, target, jsonMapper, options);
    }

    static void writeIcs(JsonNode tree, Path target) throws IOException {
        IcsSemanticConverter.writeIcs(tree, target);
    }

    static void writeVcf(JsonNode tree, Path target) throws IOException {
        VcfSemanticConverter.writeVcf(tree, target);
    }

    private static boolean isCompact(ConversionOptions options) {
        return options != null && "compact".equalsIgnoreCase(options.getIndentation());
    }

    private static int resolveIndentSize(ConversionOptions options) {
        if (options != null && "4".equals(options.getIndentation())) return 4;
        return 2;
    }
}
