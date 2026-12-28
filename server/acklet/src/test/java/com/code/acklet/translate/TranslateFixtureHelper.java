package com.code.acklet.translate;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.poi.sl.usermodel.Placeholder;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.util.Units;
import org.apache.poi.xssf.usermodel.*;
import org.apache.poi.xslf.usermodel.*;
import org.apache.poi.xwpf.model.XWPFHeaderFooterPolicy;
import org.apache.poi.xwpf.usermodel.*;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Generates deterministic binary test fixtures (DOCX, PPTX, ODT, EPUB, digital PDF, scanned PDF)
 * for verifying format preservation, OCR detection, and layout integrity.
 */
public final class TranslateFixtureHelper {

    private TranslateFixtureHelper() {}

    public static Path createDocxFixture(Path path) throws Exception {
        try (XWPFDocument doc = new XWPFDocument()) {
            XWPFParagraph heading = doc.createParagraph();
            XWPFRun hRun = heading.createRun();
            hRun.setBold(true);
            hRun.setFontSize(16);
            hRun.setText("Acklet Quarterly Summary");

            XWPFParagraph body = doc.createParagraph();
            XWPFRun bRun = body.createRun();
            bRun.setText("Total revenue reached 4200 units in 2026.");

            XWPFTable table = doc.createTable(2, 2);
            table.getRow(0).getCell(0).setText("Region");
            table.getRow(0).getCell(1).setText("Status");
            table.getRow(1).getCell(0).setText("Europe");
            table.getRow(1).getCell(1).setText("Active");

            // Embed tiny PNG image to verify untranslated media detection
            BufferedImage img = new BufferedImage(12, 12, BufferedImage.TYPE_INT_RGB);
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            javax.imageio.ImageIO.write(img, "png", png);
            XWPFParagraph imgPara = doc.createParagraph();
            imgPara.createRun().addPicture(
                    new java.io.ByteArrayInputStream(png.toByteArray()),
                    Document.PICTURE_TYPE_PNG,
                    "chart.png",
                    Units.toEMU(24),
                    Units.toEMU(24)
            );

            // Header & Footer
            XWPFHeaderFooterPolicy policy = doc.createHeaderFooterPolicy();
            XWPFHeader header = policy.createHeader(XWPFHeaderFooterPolicy.DEFAULT);
            header.createParagraph().createRun().setText("CONFIDENTIAL HEADER");
            XWPFFooter footer = policy.createFooter(XWPFHeaderFooterPolicy.DEFAULT);
            footer.createParagraph().createRun().setText("CONFIDENTIAL FOOTER");

            try (OutputStream os = Files.newOutputStream(path)) {
                doc.write(os);
            }
        }
        return path;
    }

    public static Path createPptxFixture(Path path) throws Exception {
        try (XMLSlideShow ppt = new XMLSlideShow()) {
            XSLFSlide slide = ppt.createSlide();

            XSLFTextBox titleBox = slide.createTextBox();
            titleBox.setAnchor(new Rectangle(40, 40, 500, 50));
            XSLFTextRun titleRun = titleBox.addNewTextParagraph().addNewTextRun();
            titleRun.setBold(true);
            titleRun.setText("Product Roadmap 2026");

            XSLFTable table = slide.createTable(2, 2);
            table.setAnchor(new Rectangle(40, 110, 400, 100));
            table.getRows().get(0).getCells().get(0).setText("Milestone");
            table.getRows().get(0).getCells().get(1).setText("Owner");
            table.getRows().get(1).getCells().get(0).setText("Launch");
            table.getRows().get(1).getCells().get(1).setText("Platform");

            // Footer placeholder (must be skipped unless translateHeadersFooters = true)
            XSLFTextBox footerBox = slide.createTextBox();
            footerBox.setPlaceholder(Placeholder.FOOTER);
            footerBox.setAnchor(new Rectangle(40, 460, 400, 30));
            footerBox.setText("Slide Footer Notice");

            try (OutputStream os = Files.newOutputStream(path)) {
                ppt.write(os);
            }
        }
        return path;
    }

    public static Path createOdtFixture(Path path) throws Exception {
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(path))) {
            byte[] mime = "application/vnd.oasis.opendocument.text".getBytes(StandardCharsets.US_ASCII);
            ZipEntry mimeEntry = new ZipEntry("mimetype");
            mimeEntry.setMethod(ZipEntry.STORED);
            mimeEntry.setSize(mime.length);
            mimeEntry.setCompressedSize(mime.length);
            CRC32 crc = new CRC32();
            crc.update(mime);
            mimeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimeEntry);
            zos.write(mime);
            zos.closeEntry();

            String contentXml = """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                                             xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
                      <office:body>
                        <office:text>
                          <text:h text:outline-level="1">OpenDocument Heading</text:h>
                          <text:p>This ODT paragraph preserves structure and styling.</text:p>
                        </office:text>
                      </office:body>
                    </office:document-content>
                    """;
            zos.putNextEntry(new ZipEntry("content.xml"));
            zos.write(contentXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return path;
    }

    public static Path createEpubFixture(Path path) throws Exception {
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(path))) {
            byte[] mime = "application/epub+zip".getBytes(StandardCharsets.US_ASCII);
            ZipEntry mimeEntry = new ZipEntry("mimetype");
            mimeEntry.setMethod(ZipEntry.STORED);
            mimeEntry.setSize(mime.length);
            mimeEntry.setCompressedSize(mime.length);
            CRC32 crc = new CRC32();
            crc.update(mime);
            mimeEntry.setCrc(crc.getValue());
            zos.putNextEntry(mimeEntry);
            zos.write(mime);
            zos.closeEntry();

            String container = """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                      <rootfiles>
                        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                      </rootfiles>
                    </container>
                    """;
            zos.putNextEntry(new ZipEntry("META-INF/container.xml"));
            zos.write(container.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            String opf = """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
                      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                        <dc:title>Acklet Book</dc:title>
                        <dc:language>en</dc:language>
                      </metadata>
                      <manifest>
                        <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
                      </manifest>
                      <spine><itemref idref="ch1"/></spine>
                    </package>
                    """;
            zos.putNextEntry(new ZipEntry("OEBPS/content.opf"));
            zos.write(opf.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            String chapter = """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <html xmlns="http://www.w3.org/1999/xhtml" lang="en">
                    <head><title>Chapter 1</title></head>
                    <body>
                      <h1>Chapter One</h1>
                      <p>This chapter tests EPUB container preservation.</p>
                    </body>
                    </html>
                    """;
            zos.putNextEntry(new ZipEntry("OEBPS/chapter1.xhtml"));
            zos.write(chapter.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return path;
    }

    public static Path createDigitalPdfFixture(Path path) throws Exception {
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                cs.newLineAtOffset(54, 720);
                cs.showText("Acklet Digital PDF Report 2026.");
                cs.newLineAtOffset(0, -24);
                cs.showText("Total balance is $500 across 3 accounts.");
                cs.endText();
            }
            doc.save(path.toFile());
        }
        return path;
    }

    public static Path createScannedPdfFixture(Path path) throws Exception {
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            BufferedImage scan = new BufferedImage(320, 120, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = scan.createGraphics();
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, 320, 120);
            g.setColor(Color.BLACK);
            g.drawString("SCANNED DOCUMENT TEXT", 20, 60);
            g.dispose();

            PDImageXObject pdImg = LosslessFactory.createFromImage(doc, scan);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.drawImage(pdImg, 40, 580, 320, 120);
            }
            doc.save(path.toFile());
        }
        return path;
    }

    public static Path createXlsxFixture(Path path) throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            XSSFSheet sheet = wb.createSheet("Summary");
            XSSFRow r0 = sheet.createRow(0);
            r0.createCell(0).setCellValue("SKU-1001"); // ID should not translate unless column selected
            r0.createCell(1).setCellValue("Quarterly Revenue Report");
            r0.createCell(2).setCellValue("https://acklet.com/docs");

            XSSFRow r1 = sheet.createRow(1);
            r1.createCell(0).setCellValue("Total Revenue");
            r1.createCell(1).setCellValue(4200);
            r1.createCell(2).setCellFormula("IF(B2>1000,\"High Growth\",\"Steady\")");

            XSSFRow r2 = sheet.createRow(2);
            r2.createCell(0).setCellValue("Mixed node: Hola world");
            r2.createCell(1).setCellValue(150);

            sheet.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(2, 2, 1, 2));

            BufferedImage img = new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB);
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            javax.imageio.ImageIO.write(img, "png", png);
            int picIdx = wb.addPicture(png.toByteArray(), Workbook.PICTURE_TYPE_PNG);
            XSSFDrawing patriarch = sheet.createDrawingPatriarch();
            XSSFClientAnchor anchor = patriarch.createAnchor(0, 0, 0, 0, 3, 0, 4, 2);
            patriarch.createPicture(anchor, picIdx);

            try (OutputStream os = Files.newOutputStream(path)) {
                wb.write(os);
            }
        }
        return path;
    }

    public static Path createRichRtfFixture(Path path) throws Exception {
        String rtf = "{\\rtf1\\ansi\\deff0\n"
                + "{\\fonttbl{\\f0\\fnil\\fcharset0 Arial Unicode MS;}}\n"
                + "{\\colortbl;\\red15\\green23\\blue42;}\n"
                + "{\\header \\pard Header Secret Notice\\par}\n"
                + "\\pard\\f0\\fs28\\b Acklet RTF Title\\b0\\par\n"
                + "\\pard\\f0\\fs22 Quarterly update for partners.\\par\n"
                + "\\pard\\f0\\fs22 Mixed node Hola \\u2350?\\u2367?\\u2340?\\u2381\\u2352?.\\par\n"
                + "{\\trowd\\cellx3000\\cellx6000\\intbl Region\\cell Status\\cell\\row}\n"
                + "{\\pict\\pngblip\\picw1\\pich1 89504e470d0a1a0a}\n"
                + "}";
        Files.writeString(path, rtf, StandardCharsets.US_ASCII);
        return path;
    }
}
