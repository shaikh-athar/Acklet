package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.dataformat.csv.CsvMapper;
import com.fasterxml.jackson.dataformat.csv.CsvSchema;
import com.fasterxml.jackson.dataformat.xml.XmlMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Iterator;
import java.util.Map;

@Slf4j
@Component
public class JacksonEngine implements ConversionEngine {

    private final ObjectMapper jsonMapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
    private final YAMLMapper yamlMapper = new YAMLMapper();
    private final XmlMapper xmlMapper = new XmlMapper();
    private final CsvMapper csvMapper = new CsvMapper();

    @Override
    public String getName() {
        return "jackson";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase().trim();
        String out = outputType.toLowerCase().trim();

        return ("json".equals(in) && ("csv".equals(out) || "yaml".equals(out) || "yml".equals(out) || "xml".equals(out)))
                || ("csv".equals(in) && "json".equals(out))
                || (("yaml".equals(in) || "yml".equals(in)) && ("json".equals(out) || "csv".equals(out)))
                || ("xml".equals(in) && ("json".equals(out) || "csv".equals(out)));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase().trim();
        String out = outExt.toLowerCase().trim();

        if (listener != null) listener.onProgress(20);

        try {
            if ("json".equals(in) && ("yaml".equals(out) || "yml".equals(out))) {
                JsonNode tree = jsonMapper.readTree(source.toFile());
                yamlMapper.writeValue(target.toFile(), tree);
            } else if (("yaml".equals(in) || "yml".equals(in)) && "json".equals(out)) {
                JsonNode tree = yamlMapper.readTree(source.toFile());
                jsonMapper.writeValue(target.toFile(), tree);
            } else if ("json".equals(in) && "xml".equals(out)) {
                JsonNode tree = jsonMapper.readTree(source.toFile());
                if (tree.isArray()) {
                    com.fasterxml.jackson.databind.node.ObjectNode root = jsonMapper.createObjectNode();
                    root.set("item", tree);
                    xmlMapper.writeValue(target.toFile(), root);
                } else {
                    xmlMapper.writeValue(target.toFile(), tree);
                }
            } else if ("xml".equals(in) && "json".equals(out)) {
                JsonNode tree = xmlMapper.readTree(source.toFile());
                jsonMapper.writeValue(target.toFile(), tree);
            } else if ("json".equals(in) && "csv".equals(out)) {
                JsonNode tree = jsonMapper.readTree(source.toFile());
                convertTreeToCsv(tree, target);
            } else if (("yaml".equals(in) || "yml".equals(in)) && "csv".equals(out)) {
                JsonNode tree = yamlMapper.readTree(source.toFile());
                convertTreeToCsv(tree, target);
            } else if ("xml".equals(in) && "csv".equals(out)) {
                JsonNode tree = xmlMapper.readTree(source.toFile());
                convertTreeToCsv(tree, target);
            } else if ("csv".equals(in) && "json".equals(out)) {
                convertCsvToJson(source, target);
            } else {
                throw new ConversionException("UNSUPPORTED_PAIR: Unsupported structured format pair: " + in + " -> " + out);
            }
        } catch (IOException e) {
            throw new ConversionException("CORRUPTED_FILE: Could not parse input data: " + e.getMessage());
        }

        if (listener != null) listener.onProgress(100);
    }

    private void convertTreeToCsv(JsonNode tree, Path target) throws IOException {
        java.util.List<Map<String, String>> flattenedRows = new java.util.ArrayList<>();
        java.util.Set<String> allHeaders = new java.util.LinkedHashSet<>();

        if (tree.isArray()) {
            for (JsonNode item : tree) {
                Map<String, String> row = new java.util.LinkedHashMap<>();
                flattenNode("", item, row);
                flattenedRows.add(row);
                allHeaders.addAll(row.keySet());
            }
        } else if (tree.isObject()) {
            Map<String, String> row = new java.util.LinkedHashMap<>();
            flattenNode("", tree, row);
            flattenedRows.add(row);
            allHeaders.addAll(row.keySet());
        } else {
            Files.writeString(target, tree.asText());
            return;
        }

        try (java.io.BufferedWriter writer = Files.newBufferedWriter(target, java.nio.charset.StandardCharsets.UTF_8)) {
            java.util.List<String> headersList = new java.util.ArrayList<>(allHeaders);
            writer.write(String.join(",", headersList));
            writer.newLine();

            for (Map<String, String> row : flattenedRows) {
                java.util.List<String> line = new java.util.ArrayList<>();
                for (String h : headersList) {
                    String val = row.getOrDefault(h, "");
                    if (val.contains(",") || val.contains("\"") || val.contains("\n")) {
                        val = "\"" + val.replace("\"", "\"\"") + "\"";
                    }
                    line.add(val);
                }
                writer.write(String.join(",", line));
                writer.newLine();
            }
        }
    }

    private void flattenNode(String prefix, JsonNode node, Map<String, String> outMap) {
        if (node == null || node.isNull()) {
            if (!prefix.isEmpty()) outMap.put(prefix, "");
            return;
        }

        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String key = prefix.isEmpty() ? entry.getKey() : prefix + "." + entry.getKey();
                flattenNode(key, entry.getValue(), outMap);
            }
        } else if (node.isArray()) {
            java.util.List<String> items = new java.util.ArrayList<>();
            for (JsonNode elem : node) {
                if (elem.isValueNode()) {
                    items.add(elem.asText());
                } else {
                    items.add(elem.toString());
                }
            }
            outMap.put(prefix, String.join("; ", items));
        } else {
            outMap.put(prefix, node.asText());
        }
    }

    private void convertCsvToJson(Path source, Path target) throws IOException {
        CsvSchema schema = CsvSchema.emptySchema().withHeader();
        Iterator<Map<?, ?>> it = csvMapper.readerFor(Map.class).with(schema).readValues(source.toFile());
        java.util.List<Map<?, ?>> list = new java.util.ArrayList<>();
        while (it.hasNext()) {
            list.add(it.next());
        }
        jsonMapper.writeValue(target.toFile(), list);
    }
}

