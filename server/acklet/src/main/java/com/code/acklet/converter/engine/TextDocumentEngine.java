package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

@Slf4j
@Component
public class TextDocumentEngine implements ConversionEngine {

    @Override
    public String getName() {
        return "text-engine";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase().trim();
        String out = outputType.toLowerCase().trim();

        return ("txt".equals(in) && ("pdf".equals(out) || "docx".equals(out) || "html".equals(out) || "md".equals(out)))
                || ("md".equals(in) && ("pdf".equals(out) || "docx".equals(out) || "html".equals(out) || "txt".equals(out)))
                || ("html".equals(in) && ("txt".equals(out) || "md".equals(out) || "pdf".equals(out)))
                || ("docx".equals(in) && ("txt".equals(out) || "md".equals(out) || "html".equals(out)))
                || ("pptx".equals(in) && "txt".equals(out))
                || ("rtf".equals(in) && "txt".equals(out));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        String in = inExt.toLowerCase().trim();
        String out = outExt.toLowerCase().trim();

        if (listener != null) listener.onProgress(20);

        if ("pdf".equals(out)) {
            if ("html".equals(in)) {
                convertHtmlToPdf(source, target);
            } else {
                convertTextToPdf(source, target);
            }
        } else if ("docx".equals(out)) {
            convertTextToDocx(source, target);
        } else if ("html".equals(out)) {
            if ("docx".equals(in)) {
                convertDocxToHtml(source, target);
            } else {
                convertTextToHtml(source, target);
            }
        } else if ("md".equals(out)) {
            if ("docx".equals(in)) {
                convertDocxToMd(source, target);
            } else {
                convertTextToMd(source, target, in);
            }
        } else if ("txt".equals(out)) {
            if ("docx".equals(in)) {
                convertDocxToTxt(source, target);
            } else if ("pptx".equals(in)) {
                convertPptxToTxt(source, target);
            } else if ("rtf".equals(in)) {
                convertRtfToTxt(source, target);
            } else {
                convertTextToTxt(source, target, in);
            }
        } else {
            throw new ConversionException("UNSUPPORTED_PAIR: Unsupported text conversion pair: " + in + " -> " + out);
        }

        if (listener != null) listener.onProgress(100);
    }

    private void convertHtmlToPdf(Path source, Path target) throws IOException {
        String html = Files.readString(source, StandardCharsets.UTF_8);
        String clean = html.replaceAll("(?s)<style.*?</style>", "")
                .replaceAll("(?s)<script.*?</script>", "")
                .replaceAll("(?i)<br\\s*/?>", "\n")
                .replaceAll("(?i)</p>", "\n")
                .replaceAll("(?i)</h1>|</h2>|</h3>", "\n")
                .replaceAll("<[^>]+>", " ")
                .replaceAll("&nbsp;", " ")
                .replaceAll("&amp;", "&")
                .replaceAll("&lt;", "<")
                .replaceAll("&gt;", ">")
                .replaceAll("&quot;", "\"")
                .replaceAll("&#39;", "'")
                .replaceAll("\\s+", " ").trim();
        Path tempTxt = Files.createTempFile("html-to-pdf-", ".txt");
        try {
            Files.writeString(tempTxt, clean, StandardCharsets.UTF_8);
            convertTextToPdf(tempTxt, target);
        } finally {
            Files.deleteIfExists(tempTxt);
        }
    }

    public void convertTextToPdf(Path source, Path target) throws IOException {
        List<String> rawLines = Files.readAllLines(source, StandardCharsets.UTF_8);

        try (PDDocument document = new PDDocument()) {
            PDFont font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            float fontSize = 11.0f;
            float leading = 14.0f;
            float margin = 54.0f; // 0.75 in * 72 pt/in
            float pageWidth = PDRectangle.LETTER.getWidth();
            float pageHeight = PDRectangle.LETTER.getHeight();
            float printableWidth = pageWidth - (2 * margin);

            List<String> wrappedLines = wrapLines(rawLines, font, fontSize, printableWidth);

            PDPage page = new PDPage(PDRectangle.LETTER);
            document.addPage(page);

            PDPageContentStream stream = new PDPageContentStream(document, page);
            stream.setFont(font, fontSize);
            stream.beginText();
            float y = pageHeight - margin;
            stream.newLineAtOffset(margin, y);

            for (String line : wrappedLines) {
                if (y < margin + leading) {
                    stream.endText();
                    stream.close();

                    page = new PDPage(PDRectangle.LETTER);
                    document.addPage(page);
                    stream = new PDPageContentStream(document, page);
                    stream.setFont(font, fontSize);
                    stream.beginText();
                    y = pageHeight - margin;
                    stream.newLineAtOffset(margin, y);
                }

                String safeText = sanitizeForType1(line);
                stream.showText(safeText);
                stream.newLineAtOffset(0, -leading);
                y -= leading;
            }

            stream.endText();
            stream.close();

            document.save(target.toFile());
        }
    }

    public List<String> wrapLines(List<String> rawLines, PDFont font, float fontSize, float maxWidth) throws IOException {
        List<String> result = new ArrayList<>();
        for (String paragraph : rawLines) {
            String trimmed = paragraph.trim();
            if (trimmed.isEmpty()) {
                result.add("");
                continue;
            }
            String[] words = trimmed.split("\\s+");
            StringBuilder currentLine = new StringBuilder();

            for (String word : words) {
                String testLine = currentLine.length() == 0 ? word : currentLine + " " + word;
                float width = font.getStringWidth(sanitizeForType1(testLine)) / 1000f * fontSize;
                if (width > maxWidth && currentLine.length() > 0) {
                    result.add(currentLine.toString());
                    currentLine = new StringBuilder(word);
                } else {
                    currentLine = new StringBuilder(testLine);
                }
            }
            if (currentLine.length() > 0) {
                result.add(currentLine.toString());
            }
        }
        return result;
    }

    public String sanitizeForType1(String text) {
        if (text == null) return "";
        StringBuilder sb = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (c >= 32 && c <= 126) {
                sb.append(c);
            } else if (c == '\t') {
                sb.append("    ");
            } else if (c >= 160 && c <= 255) {
                sb.append(c);
            } else {
                sb.append(' ');
            }
        }
        return sb.toString();
    }

    private void convertTextToDocx(Path source, Path target) throws IOException {
        List<String> lines = Files.readAllLines(source, StandardCharsets.UTF_8);
        try (XWPFDocument docx = new XWPFDocument();
             OutputStream out = Files.newOutputStream(target)) {

            for (String line : lines) {
                XWPFParagraph p = docx.createParagraph();
                if (!line.isBlank()) {
                    XWPFRun r = p.createRun();
                    r.setFontFamily("Calibri");
                    r.setFontSize(11);
                    r.setText(line);
                }
            }
            docx.write(out);
        }
    }

    private void convertDocxToTxt(Path source, Path target) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XWPFDocument docx = new XWPFDocument(is);
             XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
            String text = extractor.getText();
            Files.writeString(target, text != null ? text : "", StandardCharsets.UTF_8);
        }
    }

    private void convertDocxToMd(Path source, Path target) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XWPFDocument docx = new XWPFDocument(is)) {
            StringBuilder sb = new StringBuilder();
            for (XWPFParagraph p : docx.getParagraphs()) {
                String text = p.getText();
                if (text != null && !text.isBlank()) {
                    sb.append(text).append("\n\n");
                }
            }
            Files.writeString(target, sb.toString().trim() + "\n", StandardCharsets.UTF_8);
        }
    }

    private void convertDocxToHtml(Path source, Path target) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XWPFDocument docx = new XWPFDocument(is)) {
            String fileName = source.getFileName().toString();
            String baseName = fileName.contains(".") ? fileName.substring(0, fileName.lastIndexOf('.')) : fileName;

            StringBuilder html = new StringBuilder();
            html.append("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
                    .append("  <meta charset=\"utf-8\">\n")
                    .append("  <title>").append(escapeHtml(baseName)).append("</title>\n")
                    .append("</head>\n<body>\n");

            for (XWPFParagraph p : docx.getParagraphs()) {
                String text = p.getText();
                if (text != null && !text.isBlank()) {
                    html.append("  <p>").append(escapeHtml(text)).append("</p>\n");
                }
            }
            html.append("</body>\n</html>\n");
            Files.writeString(target, html.toString(), StandardCharsets.UTF_8);
        }
    }

    private void convertPptxToTxt(Path source, Path target) throws IOException {
        try (InputStream is = Files.newInputStream(source);
             XMLSlideShow ppt = new XMLSlideShow(is)) {
            StringBuilder sb = new StringBuilder();
            for (var slide : ppt.getSlides()) {
                for (var shape : slide.getShapes()) {
                    if (shape instanceof XSLFTextShape ts) {
                        String t = ts.getText();
                        if (t != null && !t.isBlank()) {
                            sb.append(t).append("\n");
                        }
                    }
                }
            }
            Files.writeString(target, sb.toString(), StandardCharsets.UTF_8);
        }
    }

    private void convertRtfToTxt(Path source, Path target) throws IOException {
        String rtf = Files.readString(source, StandardCharsets.ISO_8859_1);
        String clean = rtf.replaceAll("\\\\[a-zA-Z]+(-?\\d+)? ?", " ")
                .replaceAll("[{}]", "")
                .replaceAll("\\s+", " ").trim();
        Files.writeString(target, clean + "\n", StandardCharsets.UTF_8);
    }

    private void convertTextToHtml(Path source, Path target) throws IOException {
        List<String> lines = Files.readAllLines(source, StandardCharsets.UTF_8);
        String fileName = source.getFileName().toString();
        String baseName = fileName.contains(".") ? fileName.substring(0, fileName.lastIndexOf('.')) : fileName;

        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
                .append("  <meta charset=\"utf-8\">\n")
                .append("  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n")
                .append("  <title>").append(escapeHtml(baseName)).append("</title>\n")
                .append("</head>\n<body>\n");

        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            if (trimmed.startsWith("# ")) {
                html.append("  <h1>").append(escapeHtml(trimmed.substring(2))).append("</h1>\n");
            } else if (trimmed.startsWith("## ")) {
                html.append("  <h2>").append(escapeHtml(trimmed.substring(3))).append("</h2>\n");
            } else if (trimmed.startsWith("### ")) {
                html.append("  <h3>").append(escapeHtml(trimmed.substring(4))).append("</h3>\n");
            } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                html.append("  <ul><li>").append(escapeHtml(trimmed.substring(2))).append("</li></ul>\n");
            } else {
                html.append("  <p>").append(escapeHtml(trimmed)).append("</p>\n");
            }
        }
        html.append("</body>\n</html>\n");

        Files.writeString(target, html.toString(), StandardCharsets.UTF_8);
    }

    private void convertTextToMd(Path source, Path target, String inExt) throws IOException {
        if ("html".equals(inExt)) {
            String html = Files.readString(source, StandardCharsets.UTF_8);
            String clean = html.replaceAll("(?s)<style.*?</style>", "")
                    .replaceAll("(?s)<script.*?</script>", "")
                    .replaceAll("<h1>(.*?)</h1>", "# $1\n\n")
                    .replaceAll("<h2>(.*?)</h2>", "## $1\n\n")
                    .replaceAll("<h3>(.*?)</h3>", "### $1\n\n")
                    .replaceAll("<p>(.*?)</p>", "$1\n\n")
                    .replaceAll("<li>(.*?)</li>", "- $1\n")
                    .replaceAll("<[^>]+>", " ")
                    .replaceAll("&nbsp;", " ")
                    .replaceAll("&amp;", "&")
                    .replaceAll("&lt;", "<")
                    .replaceAll("&gt;", ">")
                    .replaceAll("&quot;", "\"")
                    .replaceAll("\\n{3,}", "\n\n").trim();
            Files.writeString(target, clean + "\n", StandardCharsets.UTF_8);
        } else {
            String content = Files.readString(source, StandardCharsets.UTF_8);
            Files.writeString(target, content, StandardCharsets.UTF_8);
        }
    }

    private void convertTextToTxt(Path source, Path target, String inExt) throws IOException {
        if ("html".equals(inExt)) {
            String html = Files.readString(source, StandardCharsets.UTF_8);
            String clean = html.replaceAll("(?s)<style.*?</style>", "")
                    .replaceAll("(?s)<script.*?</script>", "")
                    .replaceAll("<[^>]+>", " ")
                    .replaceAll("&nbsp;", " ")
                    .replaceAll("&amp;", "&")
                    .replaceAll("&lt;", "<")
                    .replaceAll("&gt;", ">")
                    .replaceAll("&quot;", "\"")
                    .replaceAll("\\s+", " ").trim();
            Files.writeString(target, clean + "\n", StandardCharsets.UTF_8);
        } else {
            String content = Files.readString(source, StandardCharsets.UTF_8);
            Files.writeString(target, content, StandardCharsets.UTF_8);
        }
    }

    private String escapeHtml(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }
}
