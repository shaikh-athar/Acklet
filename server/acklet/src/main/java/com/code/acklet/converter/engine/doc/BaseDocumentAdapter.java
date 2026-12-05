package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.ConversionEngine;
import com.code.acklet.converter.engine.ProgressListener;
import com.code.acklet.converter.exception.ConversionException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;

/**
 * Shared base adapter for format-specific document conversion engines.
 * Handles file existence validation, progress stages, cancellation checks,
 * intermediate model construction, and unified target rendering.
 */
public abstract class BaseDocumentAdapter implements ConversionEngine {

    protected abstract String sourceFormat();

    protected abstract Set<String> targetFormats();

    protected abstract StructuredDocument parse(Path source, ConversionOptions options) throws Exception;

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase(Locale.ROOT).trim();
        String out = outputType.toLowerCase(Locale.ROOT).trim();
        return sourceFormat().equals(in) && targetFormats().contains(out);
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        if (source == null || !Files.exists(source) || Files.size(source) == 0) {
            throw new ConversionException("EMPTY_FILE: This file is empty.");
        }
        String out = outExt.toLowerCase(Locale.ROOT).trim();
        if (!supports(inExt, out)) {
            throw new ConversionException("UNSUPPORTED_PAIR: Unsupported conversion pair: " + inExt + " -> " + outExt);
        }

        if (listener != null) listener.onProgress(20);
        if (Thread.currentThread().isInterrupted()) {
            throw new ConversionException("CANCELLED: Conversion cancelled.");
        }

        if (convertSpecialTarget(source, target, out, options, listener)) {
            if (listener != null) listener.onProgress(100);
            return;
        }

        StructuredDocument doc = parse(source, options);
        if (listener != null) listener.onProgress(60);
        if (Thread.currentThread().isInterrupted()) {
            throw new ConversionException("CANCELLED: Conversion cancelled.");
        }

        String baseName = source.getFileName() != null ? source.getFileName().toString() : "document";
        if (baseName.contains(".")) {
            baseName = baseName.substring(0, baseName.lastIndexOf('.'));
        }
        StructuredDocumentRenderer.render(doc, out, target, baseName);
        if (listener != null) listener.onProgress(100);
    }

    /**
     * Hook for format-specific non-document targets (e.g., TXT -> SRT/VTT).
     */
    protected boolean convertSpecialTarget(Path source, Path target, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        return false;
    }
}
