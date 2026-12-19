package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateFormat;
import com.code.acklet.translate.model.TranslateModels.ExtractedDocument;
import com.code.acklet.translate.model.TranslateModels.TranslateOptions;

import java.nio.file.Path;
import java.util.List;

/**
 * Format-specific extractor and structural rebuilder for document translation.
 */
public interface FormatTranslationHandler {

    TranslateFormat format();

    ExtractedDocument extract(Path source, TranslateOptions options) throws Exception;

    void rebuild(
            Path source,
            Path target,
            ExtractedDocument extracted,
            List<String> translatedSegments,
            String targetLanguage,
            TranslateOptions options
    ) throws Exception;
}
