package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.dataformat.csv.CsvMapper;
import com.fasterxml.jackson.dataformat.csv.CsvSchema;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;

@Slf4j
@Component
public class JacksonEngine implements ConversionEngine {

    private final ObjectMapper jsonMapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
    private final CsvMapper csvMapper = new CsvMapper();

    private static final Set<String> JSON_TARGETS = Set.of(
            "csv", "tsv", "xlsx", "ods", "yaml", "yml", "xml", "geojson", "ics", "vcf"
    );
    private static final Set<String> YAML_TARGETS = Set.of(
            "json", "csv", "tsv", "xlsx", "ods", "xml", "geojson", "ics", "vcf"
    );
    private static final Set<String> XML_TARGETS = Set.of(
            "json", "yaml", "yml", "csv", "tsv", "xlsx", "ods", "geojson", "ics", "vcf"
    );

    @Override
    public String getName() {
        return "jackson";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase().trim();
        String out = outputType.toLowerCase().trim();

        return ("json".equals(in) && JSON_TARGETS.contains(out))
                || ("csv".equals(in) && "json".equals(out))
                || (("yaml".equals(in) || "yml".equals(in)) && YAML_TARGETS.contains(out))
                || ("xml".equals(in) && XML_TARGETS.contains(out));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase().trim();
        String out = outExt.toLowerCase().trim();

        if (listener != null) listener.onProgress(20);

        try {
            if ("csv".equals(in) && "json".equals(out)) {
                convertCsvToJson(source, target);
            } else if ("json".equals(in) || "yaml".equals(in) || "yml".equals(in) || "xml".equals(in)) {
                if (!supports(in, out)) {
                    throw new ConversionException("UNSUPPORTED_PAIR: Unsupported structured format pair: " + in + " -> " + out);
                }
                JsonNode tree = switch (in) {
                    case "json" -> JsonTargetAdapters.parseJson(source, jsonMapper);
                    case "yaml", "yml" -> JsonTargetAdapters.parseYaml(source);
                    case "xml" -> JsonTargetAdapters.parseXml(source, jsonMapper);
                    default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported input format: " + in);
                };
                if (listener != null) listener.onProgress(55);
                writeStructuredTarget(tree, target, out, options);
            } else {
                throw new ConversionException("UNSUPPORTED_PAIR: Unsupported structured format pair: " + in + " -> " + out);
            }
        } catch (ConversionException ce) {
            throw ce;
        } catch (IOException e) {
            throw new ConversionException("CORRUPTED_FILE: Could not process structured file data.");
        }

        if (listener != null) listener.onProgress(100);
    }

    private void writeStructuredTarget(JsonNode tree, Path target, String out, ConversionOptions options) throws IOException {
        switch (out) {
            case "json" -> JsonTargetAdapters.writeJson(tree, target, options);
            case "yaml", "yml" -> JsonTargetAdapters.writeYaml(tree, target, options);
            case "xml" -> JsonTargetAdapters.writeXml(tree, target, options);
            case "csv" -> JsonTargetAdapters.writeDelimited(tree, target, ',', options);
            case "tsv" -> JsonTargetAdapters.writeDelimited(tree, target, '\t', options);
            case "xlsx" -> JsonTargetAdapters.writeXlsx(tree, target, options);
            case "ods" -> JsonTargetAdapters.writeOds(tree, target, options);
            case "geojson" -> JsonTargetAdapters.writeGeoJson(tree, target, jsonMapper, options);
            case "ics" -> JsonTargetAdapters.writeIcs(tree, target);
            case "vcf" -> JsonTargetAdapters.writeVcf(tree, target);
            default -> throw new ConversionException("UNSUPPORTED_PAIR: Unsupported structured target format: " + out);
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

