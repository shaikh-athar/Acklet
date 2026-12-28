package com.code.acklet.translate.format;

import com.ibm.icu.text.BreakIterator;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Splits large text blocks into translation segments respecting sentence and paragraph boundaries.
 */
@Component
public class SegmentSplitter {

    private static final int MAX_SEGMENT_CHARS = 1200;

    /**
     * Splits a block along sentence boundaries only when it exceeds {@code MAX_SEGMENT_CHARS},
     * preserving paragraph integrity for normal paragraphs.
     */
    public List<String> splitKeepingSentences(String text) {
        if (text == null || text.isBlank()) {
            return List.of();
        }
        String trimmed = text.trim();
        if (trimmed.length() <= MAX_SEGMENT_CHARS) {
            return List.of(trimmed);
        }

        List<String> chunks = new ArrayList<>();
        BreakIterator boundary = BreakIterator.getSentenceInstance(Locale.ROOT);
        boundary.setText(trimmed);

        StringBuilder current = new StringBuilder();
        int start = boundary.first();
        for (int end = boundary.next(); end != BreakIterator.DONE; start = end, end = boundary.next()) {
            String sentence = trimmed.substring(start, end);
            if (current.length() + sentence.length() > MAX_SEGMENT_CHARS && !current.isEmpty()) {
                chunks.add(current.toString().trim());
                current.setLength(0);
            }
            current.append(sentence);
        }
        if (!current.isEmpty()) {
            chunks.add(current.toString().trim());
        }
        return chunks;
    }
}
