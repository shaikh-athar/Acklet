package com.code.acklet.converter;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.junit.jupiter.api.Test;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

public class SamplePdfGeneratorTest {

    @Test
    void generateSamplePdfs() throws Exception {
        Path corpusDir = Paths.get("../../tests/corpus").toAbsolutePath().normalize();
        if (!Files.exists(corpusDir)) {
            corpusDir = Paths.get("tests/corpus").toAbsolutePath().normalize();
        }
        Files.createDirectories(corpusDir);

        Path samplePdf = corpusDir.resolve("sample.pdf");
        Path scannedPdf = corpusDir.resolve("scanned_sample.pdf");

        // 1. Generate 2-page sample.pdf with real text, 1 table, 1 embedded image
        try (PDDocument doc = new PDDocument()) {
            PDFont fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDFont fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

            // PAGE 1: Text and Table
            PDPage page1 = new PDPage(PDRectangle.A4);
            doc.addPage(page1);

            try (PDPageContentStream cs = new PDPageContentStream(doc, page1)) {
                // Title
                cs.beginText();
                cs.setFont(fontBold, 18);
                cs.newLineAtOffset(50, 750);
                cs.showText("Acklet Document Performance and Architecture Report");
                cs.endText();

                // Paragraph 1
                cs.beginText();
                cs.setFont(fontRegular, 11);
                cs.newLineAtOffset(50, 715);
                cs.showText("This comprehensive document details the technical benchmarks and transformation capabilities");
                cs.newLineAtOffset(0, -15);
                cs.showText("of the Acklet File Conversion platform across all supported target formats and business workflows.");
                cs.endText();

                // Paragraph 2
                cs.beginText();
                cs.setFont(fontRegular, 11);
                cs.newLineAtOffset(50, 665);
                cs.showText("Every file processed through the transformation pipeline undergoes deterministic format validation,");
                cs.newLineAtOffset(0, -15);
                cs.showText("ensuring full fidelity preservation, high typographic accuracy, and complete data integrity.");
                cs.endText();

                // Table Header & Rows
                float tableTop = 600;
                float rowHeight = 24;
                float col1 = 50, col2 = 200, col3 = 350;

                // Table Title
                cs.beginText();
                cs.setFont(fontBold, 12);
                cs.newLineAtOffset(50, tableTop + 20);
                cs.showText("Quarterly Transformation Statistics Table");
                cs.endText();

                // Header Row
                cs.beginText();
                cs.setFont(fontBold, 10);
                cs.newLineAtOffset(col1, tableTop);
                cs.showText("Metric Category");
                cs.newLineAtOffset(col2 - col1, 0);
                cs.showText("Recorded Units");
                cs.newLineAtOffset(col3 - col2, 0);
                cs.showText("Compliance Status");
                cs.endText();

                // Row 1
                cs.beginText();
                cs.setFont(fontRegular, 10);
                cs.newLineAtOffset(col1, tableTop - rowHeight);
                cs.showText("Document Extraction");
                cs.newLineAtOffset(col2 - col1, 0);
                cs.showText("142,500 pages");
                cs.newLineAtOffset(col3 - col2, 0);
                cs.showText("Verified 100%");
                cs.endText();

                // Row 2
                cs.beginText();
                cs.setFont(fontRegular, 10);
                cs.newLineAtOffset(col1, tableTop - (2 * rowHeight));
                cs.showText("Spreadsheet Tables");
                cs.newLineAtOffset(col2 - col1, 0);
                cs.showText("38,210 sheets");
                cs.newLineAtOffset(col3 - col2, 0);
                cs.showText("Verified 100%");
                cs.endText();

                // Row 3
                cs.beginText();
                cs.setFont(fontRegular, 10);
                cs.newLineAtOffset(col1, tableTop - (3 * rowHeight));
                cs.showText("Vector Graphics");
                cs.newLineAtOffset(col2 - col1, 0);
                cs.showText("19,840 assets");
                cs.newLineAtOffset(col3 - col2, 0);
                cs.showText("Verified 100%");
                cs.endText();
            }

            // PAGE 2: Text and Embedded Image
            PDPage page2 = new PDPage(PDRectangle.A4);
            doc.addPage(page2);

            // Create embedded BufferedImage
            BufferedImage img = new BufferedImage(300, 180, BufferedImage.TYPE_INT_RGB);
            Graphics2D g2d = img.createGraphics();
            g2d.setColor(new Color(37, 99, 235)); // Acklet blue
            g2d.fillRect(0, 0, 300, 180);
            g2d.setColor(Color.WHITE);
            g2d.drawString("Acklet Architectural Visualizer", 30, 90);
            g2d.dispose();

            PDImageXObject pdImage = LosslessFactory.createFromImage(doc, img);

            try (PDPageContentStream cs = new PDPageContentStream(doc, page2)) {
                // Header
                cs.beginText();
                cs.setFont(fontBold, 16);
                cs.newLineAtOffset(50, 750);
                cs.showText("System Architecture and Verification Evidence");
                cs.endText();

                // Paragraph
                cs.beginText();
                cs.setFont(fontRegular, 11);
                cs.newLineAtOffset(50, 715);
                cs.showText("The secondary page validates multi-page document pagination and embedded bitmap asset rendering.");
                cs.newLineAtOffset(0, -15);
                cs.showText("Visual assets embedded within the page tree are extracted and rendered without quality degradation.");
                cs.endText();

                // Draw embedded image
                cs.drawImage(pdImage, 50, 480, 300, 180);

                // Additional conclusions
                cs.beginText();
                cs.setFont(fontRegular, 11);
                cs.newLineAtOffset(50, 430);
                cs.showText("Conclusion: All functional requirements for multi-page document processing are fully validated.");
                cs.endText();
            }

            doc.save(samplePdf.toFile());
            System.out.println("Generated sample.pdf at: " + samplePdf);
        }

        // 2. Generate scanned_sample.pdf (Image only, 0 selectable text)
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);

            BufferedImage scannedImg = new BufferedImage(500, 700, BufferedImage.TYPE_INT_RGB);
            Graphics2D g2d = scannedImg.createGraphics();
            g2d.setColor(Color.LIGHT_GRAY);
            g2d.fillRect(0, 0, 500, 700);
            g2d.setColor(Color.DARK_GRAY);
            g2d.drawString("Scanned Paper Document (Bitmap Only - No Text Stream)", 40, 350);
            g2d.dispose();

            PDImageXObject pdScan = LosslessFactory.createFromImage(doc, scannedImg);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.drawImage(pdScan, 50, 50, 495, 692);
            }
            doc.save(scannedPdf.toFile());
            System.out.println("Generated scanned_sample.pdf at: " + scannedPdf);
        }
    }
}
