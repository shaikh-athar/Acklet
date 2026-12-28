package com.code.acklet.converter.generator;

import com.code.acklet.converter.generator.model.PdfDocumentModel;
import org.apache.poi.sl.usermodel.PictureData;
import org.apache.poi.xslf.usermodel.*;
import org.springframework.stereotype.Component;

import java.awt.*;
import java.awt.geom.Rectangle2D;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

@Component
public class PptxGenerator {

    private static final double SLIDE_W = 720.0;
    private static final double SLIDE_H = 540.0;
    private static final double MARGIN_X = 40.0;
    private static final double CONTENT_W = SLIDE_W - (2 * MARGIN_X);
    private static final double MAX_Y = SLIDE_H - 36.0;

    public GenerationResult generate(PdfDocumentModel model) throws IOException {
        try (XMLSlideShow ppt = new XMLSlideShow();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {

            ppt.setPageSize(new Dimension((int) SLIDE_W, (int) SLIDE_H));

            int pageCount = model.getPages() != null && !model.getPages().isEmpty() ? model.getPages().size() : 1;

            for (int p = 1; p <= pageCount; p++) {
                XSLFSlide slide = ppt.createSlide();
                int finalP = p;

                List<PdfDocumentModel.BlockModel> pageBlocks = model.getBlocks().stream()
                        .filter(b -> b.getPage() == finalP)
                        .toList();

                double currentY = 36.0;

                for (PdfDocumentModel.BlockModel b : pageBlocks) {
                    String type = b.getType() != null ? b.getType().toLowerCase() : "paragraph";
                    String fontFamily = (b.getFontFamily() != null && !b.getFontFamily().isBlank()) ? b.getFontFamily() : null;

                    switch (type) {
                        case "heading" -> {
                            String txt = b.getText() != null ? b.getText() : "";
                            double neededH = Math.max(36.0, estimateTextHeight(txt, 20.0, CONTENT_W));
                            if (currentY + neededH > MAX_Y && currentY > 48.0) {
                                slide = ppt.createSlide();
                                currentY = 36.0;
                            }
                            XSLFTextBox textBox = slide.createTextBox();
                            textBox.setAnchor(new Rectangle2D.Double(MARGIN_X, currentY, CONTENT_W, neededH));
                            XSLFTextParagraph pGraph = textBox.addNewTextParagraph();
                            XSLFTextRun run = pGraph.addNewTextRun();
                            run.setText(txt);
                            run.setBold(true);
                            if (fontFamily != null) run.setFontFamily(fontFamily);
                            if (Boolean.TRUE.equals(b.getItalic())) run.setItalic(true);
                            run.setFontSize(20.0);
                            run.setFontColor(new Color(17, 24, 39));
                            currentY += neededH + 10.0;
                        }
                        case "table" -> {
                            List<List<String>> rows = b.getRows();
                            if (rows != null && !rows.isEmpty()) {
                                int numRows = rows.size();
                                int numCols = Math.max(1, rows.stream().mapToInt(List::size).max().orElse(1));
                                double estH = Math.min(260.0, numRows * 26.0);
                                if (currentY + estH > MAX_Y && currentY > 48.0) {
                                    slide = ppt.createSlide();
                                    currentY = 36.0;
                                }
                                XSLFTable table = slide.createTable(numRows, numCols);
                                table.setAnchor(new Rectangle2D.Double(MARGIN_X, currentY, CONTENT_W, estH));

                                for (int r = 0; r < numRows; r++) {
                                    List<String> row = rows.get(r);
                                    for (int c = 0; c < numCols; c++) {
                                        XSLFTableCell cell = table.getCell(r, c);
                                        if (cell != null) {
                                            String val = c < row.size() ? row.get(c) : "";
                                            cell.setText(val);
                                            if (r == 0) {
                                                cell.setFillColor(new Color(229, 231, 235));
                                            }
                                        }
                                    }
                                }
                                currentY += Math.max(estH, table.getAnchor().getHeight()) + 14.0;
                            }
                        }
                        case "list" -> {
                            List<String> items = b.getItems();
                            if (items != null && !items.isEmpty()) {
                                double neededH = Math.max(28.0, items.size() * 24.0);
                                if (currentY + neededH > MAX_Y && currentY > 48.0) {
                                    slide = ppt.createSlide();
                                    currentY = 36.0;
                                }
                                XSLFTextBox textBox = slide.createTextBox();
                                textBox.setAnchor(new Rectangle2D.Double(MARGIN_X, currentY, CONTENT_W, neededH));
                                for (String itm : items) {
                                    XSLFTextParagraph pGraph = textBox.addNewTextParagraph();
                                    pGraph.setBullet(true);
                                    XSLFTextRun run = pGraph.addNewTextRun();
                                    run.setText(itm.replaceFirst("^[•\\-\\*■\\u2022]\\s*", ""));
                                    if (fontFamily != null) run.setFontFamily(fontFamily);
                                    run.setFontSize(13.0);
                                    run.setFontColor(new Color(55, 65, 81));
                                }
                                currentY += neededH + 8.0;
                            }
                        }
                        case "image" -> {
                            byte[] imgBytes = b.getImageBytes();
                            if (imgBytes != null && imgBytes.length > 0) {
                                double rawW = b.getImageWidth() != null && b.getImageWidth() > 0 ? b.getImageWidth() : 320.0;
                                double rawH = b.getImageHeight() != null && b.getImageHeight() > 0 ? b.getImageHeight() : 200.0;
                                double maxImgW = CONTENT_W;
                                double maxImgH = MAX_Y - currentY;
                                if (maxImgH < 120.0 && currentY > 48.0) {
                                    slide = ppt.createSlide();
                                    currentY = 36.0;
                                    maxImgH = MAX_Y - currentY;
                                }
                                maxImgH = Math.min(260.0, Math.max(100.0, maxImgH));
                                double scale = Math.min(maxImgW / rawW, maxImgH / rawH);
                                double drawW = rawW * scale;
                                double drawH = rawH * scale;
                                XSLFPictureData pd = ppt.addPicture(imgBytes, PictureData.PictureType.PNG);
                                XSLFPictureShape pic = slide.createPicture(pd);
                                pic.setAnchor(new Rectangle2D.Double((SLIDE_W - drawW) / 2.0, currentY, drawW, drawH));
                                currentY += drawH + 14.0;
                            }
                        }
                        case "paragraph", "caption", "footer" -> {
                            String txt = b.getText() != null ? b.getText() : "";
                            double fontSz = (b.getFontSizePt() != null && b.getFontSizePt() > 7f && b.getFontSizePt() <= 24f)
                                    ? Math.max(11.0, b.getFontSizePt()) : 13.0;
                            double neededH = Math.max(26.0, estimateTextHeight(txt, fontSz, CONTENT_W));
                            if (currentY + neededH > MAX_Y && currentY > 48.0) {
                                slide = ppt.createSlide();
                                currentY = 36.0;
                            }
                            XSLFTextBox textBox = slide.createTextBox();
                            textBox.setAnchor(new Rectangle2D.Double(MARGIN_X, currentY, CONTENT_W, neededH));
                            XSLFTextParagraph pGraph = textBox.addNewTextParagraph();
                            XSLFTextRun run = pGraph.addNewTextRun();
                            run.setText(txt);
                            if (fontFamily != null) run.setFontFamily(fontFamily);
                            if (Boolean.TRUE.equals(b.getBold())) run.setBold(true);
                            if (Boolean.TRUE.equals(b.getItalic())) run.setItalic(true);
                            run.setFontSize(fontSz);
                            run.setFontColor(new Color(55, 65, 81));
                            currentY += neededH + 8.0;
                        }
                    }
                }
            }

            ppt.write(baos);

            // As specified: "Fidelity is medium by default and must say so in the result"
            PdfDocumentModel.FidelityModel pptxFidelity = PdfDocumentModel.FidelityModel.builder()
                    .overall("medium")
                    .reasons(List.of("Slide layout reconstructed from document blocks; verify element alignment"))
                    .build();

            return GenerationResult.builder()
                    .data(baos.toByteArray())
                    .extension("pptx")
                    .mimeType("application/vnd.openxmlformats-officedocument.presentationml.presentation")
                    .fidelity(pptxFidelity)
                    .build();
        }
    }

    private double estimateTextHeight(String text, double fontSizePt, double boxWidthPt) {
        if (text == null || text.isEmpty()) return fontSizePt * 1.4;
        double avgCharW = fontSizePt * 0.52;
        int charsPerLine = Math.max(12, (int) Math.floor(boxWidthPt / Math.max(4.0, avgCharW)));
        int lines = 1 + (text.length() / charsPerLine);
        return Math.min(220.0, lines * (fontSizePt * 1.38) + 8.0);
    }
}

