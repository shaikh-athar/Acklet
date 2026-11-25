package com.code.acklet.converter.engine;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

import java.io.IOException;
import java.io.StringWriter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Extracts text from PDF documents preserving positional reading order
 * and grouping vertical line segments into coherent paragraphs based on vertical line gaps.
 */
public class PdfTextExtractor extends PDFTextStripper {

    private final List<String> paragraphs = new ArrayList<>();
    private final StringBuilder currentParagraph = new StringBuilder();
    private float lastY = -1;
    private float lastHeight = 0;

    public PdfTextExtractor() throws IOException {
        super();
        setSortByPosition(true);
    }

    @Override
    protected void writeString(String text, List<TextPosition> textPositions) throws IOException {
        if (text == null || text.isBlank() || textPositions == null || textPositions.isEmpty()) {
            return;
        }

        TextPosition first = textPositions.get(0);
        float currentY = first.getYDirAdj();
        float currentHeight = first.getHeightDir();
        if (currentHeight <= 0) {
            currentHeight = first.getFontSizeInPt();
        }
        if (currentHeight <= 0) {
            currentHeight = 11.0f;
        }

        if (lastY >= 0) {
            float gap = currentY - lastY;
            // Vertical gap greater than 1.5x font height indicates paragraph break or column change
            if (gap > (lastHeight * 1.5f) || gap < -20.0f) {
                if (currentParagraph.length() > 0) {
                    String p = currentParagraph.toString().trim();
                    if (!p.isEmpty()) {
                        paragraphs.add(p);
                    }
                    currentParagraph.setLength(0);
                }
            } else if (currentParagraph.length() > 0 && !currentParagraph.toString().endsWith(" ")) {
                currentParagraph.append(" ");
            }
        }

        currentParagraph.append(text);
        lastY = currentY;
        lastHeight = currentHeight;
    }

    /**
     * Extracts grouped paragraphs from a document.
     */
    public List<String> extractParagraphs(PDDocument doc) throws IOException {
        paragraphs.clear();
        currentParagraph.setLength(0);
        lastY = -1;
        lastHeight = 0;

        StringWriter dummyWriter = new StringWriter();
        writeText(doc, dummyWriter);

        if (currentParagraph.length() > 0) {
            String p = currentParagraph.toString().trim();
            if (!p.isEmpty()) {
                paragraphs.add(p);
            }
        }

        return Collections.unmodifiableList(paragraphs);
    }
}
