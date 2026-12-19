package com.code.acklet.translate.format;

import com.code.acklet.translate.model.TranslateFormat;
import org.springframework.stereotype.Component;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Registry mapping every supported {@link TranslateFormat} to its handler.
 */
@Component
public class FormatHandlerRegistry {

    private final Map<TranslateFormat, FormatTranslationHandler> handlers = new EnumMap<>(TranslateFormat.class);

    public FormatHandlerRegistry(List<FormatTranslationHandler> discoveredHandlers) {
        for (FormatTranslationHandler h : discoveredHandlers) {
            handlers.put(h.format(), h);
        }
        handlers.put(TranslateFormat.SRT, new SubtitleTranslationHandler(TranslateFormat.SRT));
        handlers.put(TranslateFormat.VTT, new SubtitleTranslationHandler(TranslateFormat.VTT));
    }

    public Optional<FormatTranslationHandler> find(TranslateFormat format) {
        return Optional.ofNullable(handlers.get(format));
    }
}
