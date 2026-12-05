package com.code.acklet.converter.engine;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Component
@RequiredArgsConstructor
public class EngineRegistry {

    private final ObjectMapper objectMapper;
    private final List<ConversionEngine> engines;

    @Getter
    private List<ConversionEntry> allEntries = Collections.emptyList();

    @PostConstruct
    public void init() {
        try {
            ClassPathResource resource = new ClassPathResource("conversions.json");
            try (InputStream is = resource.getInputStream()) {
                allEntries = objectMapper.readValue(is, new TypeReference<List<ConversionEntry>>() {});
            }
            log.info("Initialized EngineRegistry with {} conversion entries", allEntries.size());
        } catch (Exception e) {
            log.error("Failed to load conversions registry: {}", e.getMessage(), e);
        }
    }

    public List<ConversionEntry> getTestedEntries() {
        return allEntries.stream()
                .filter(e -> "tested".equalsIgnoreCase(e.getStatus()))
                .filter(this::isEntryAvailable)
                .collect(Collectors.toList());
    }

    public List<ConversionEntry> getTestedEntriesForInput(String inputType) {
        if (inputType == null) return Collections.emptyList();
        String norm = com.code.acklet.converter.ConversionFormat.normalizeExtension(inputType);
        return allEntries.stream()
                .filter(e -> "tested".equalsIgnoreCase(e.getStatus()))
                .filter(e -> norm.equalsIgnoreCase(e.getInputType()))
                .filter(this::isEntryAvailable)
                .collect(Collectors.toList());
    }

    private boolean isEntryAvailable(ConversionEntry e) {
        if (e == null || e.getEngine() == null) return true;
        ConversionEngine engine = getEngine(e.getEngine());
        if (engine != null) {
            if (engine.isAvailable()) {
                return true;
            }
            return engines.stream().anyMatch(other -> other.isAvailable() && other.supports(e.getInputType(), e.getOutputType()));
        }
        return true;
    }

    public Optional<ConversionEntry> findEntry(String inputType, String outputType) {
        if (inputType == null || outputType == null) return Optional.empty();
        String in = com.code.acklet.converter.ConversionFormat.normalizeExtension(inputType);
        String out = com.code.acklet.converter.ConversionFormat.normalizeExtension(outputType);
        return allEntries.stream()
                .filter(e -> in.equalsIgnoreCase(e.getInputType()) && out.equalsIgnoreCase(e.getOutputType()))
                .findFirst();
    }

    public ConversionEngine getEngine(String engineName) {
        return engines.stream()
                .filter(eng -> eng.getName().equalsIgnoreCase(engineName))
                .findFirst()
                .orElse(null);
    }

    public ConversionEngine findEngineFor(String inputType, String outputType) {
        if (inputType == null || outputType == null) return null;
        Optional<ConversionEntry> entry = findEntry(inputType, outputType);
        if (entry.isPresent()) {
            ConversionEngine byName = getEngine(entry.get().getEngine());
            if (byName != null && byName.isAvailable()) {
                return byName;
            }
        }

        // Prefer LibreOffice (JodConverterEngine) when the daemon is actually ready for maximum office layout fidelity
        ConversionEngine jodEngine = getEngine("jodconverter");
        if (jodEngine != null && jodEngine.isAvailable() && jodEngine.supports(inputType, outputType)) {
            return jodEngine;
        }

        // Otherwise select the first available pure-Java / active engine that supports this pair
        Optional<ConversionEngine> availableEngine = engines.stream()
                .filter(ConversionEngine::isAvailable)
                .filter(eng -> eng.supports(inputType, outputType))
                .findFirst();
        if (availableEngine.isPresent()) {
            return availableEngine.get();
        }

        return engines.stream()
                .filter(eng -> eng.supports(inputType, outputType))
                .findFirst()
                .orElse(null);
    }
}

