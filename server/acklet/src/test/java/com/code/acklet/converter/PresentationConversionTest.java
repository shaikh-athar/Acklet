package com.code.acklet.converter;

import com.code.acklet.converter.engine.*;
import com.code.acklet.converter.engine.doc.PresentationConversionAdapter;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.util.LittleEndian;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("PPT -> PDF and ODP -> PDF/JPG/PNG/TXT Presentation Conversion Tests")
class PresentationConversionTest {

    @TempDir
    Path tempDir;

    private EngineRegistry engineRegistry;
    private ConverterValidator validator;
    private TextDocumentEngine textEngine;
    private PdfBoxEngine pdfBoxEngine;

    @BeforeEach
    void setUp() {
        ConverterProperties properties = new ConverterProperties();
        properties.setTempDir(tempDir.resolve("jobs").toString());
        properties.setDevFallback(true);

        validator = new ConverterValidator(properties);
        JodConverterService jodService = new JodConverterService(properties, validator);
        jodService.initialize();

        textEngine = new TextDocumentEngine();
        pdfBoxEngine = new PdfBoxEngine(jodService);
        List<ConversionEngine> engines = List.of(
                textEngine,
                pdfBoxEngine,
                new JodConverterEngine(jodService)
        );
        engineRegistry = new EngineRegistry(new ObjectMapper(), engines);
        engineRegistry.init();
    }

    @Test
    @DisplayName("EngineRegistry reports PPT -> PDF and ODP -> PDF, JPG, PNG, TXT as available tested conversions")
    void registryExposesTestedPresentationPairsWithoutLibreOffice() {
        List<String> pptTargets = engineRegistry.getTestedEntriesForInput("ppt").stream()
                .map(ConversionEntry::getOutputType)
                .toList();
        assertTrue(pptTargets.contains("pdf"), "PPT should support PDF even when LibreOffice is absent: " + pptTargets);
        assertNotNull(engineRegistry.findEngineFor("ppt", "pdf"));

        List<String> odpTargets = engineRegistry.getTestedEntriesForInput("odp").stream()
                .map(ConversionEntry::getOutputType)
                .toList();
        assertTrue(odpTargets.containsAll(Set.of("pdf", "jpg", "png", "txt")),
                "ODP should support PDF, JPG, PNG, and TXT: " + odpTargets);
        assertNotNull(engineRegistry.findEngineFor("odp", "pdf"));
        assertNotNull(engineRegistry.findEngineFor("odp", "jpg"));
        assertNotNull(engineRegistry.findEngineFor("odp", "png"));
        assertNotNull(engineRegistry.findEngineFor("odp", "txt"));
    }

    @Test
    @DisplayName("Converts genuine binary OLE2 .ppt presentation to valid searchable multi-page PDF")
    void convertsBinaryOle2PptToPdf() throws Exception {
        Path pptPath = tempDir.resolve("sample-deck.ppt");
        buildSampleBinaryPpt(pptPath);

        Path pdfOut = tempDir.resolve("sample-deck.pdf");
        ConversionEngine eng = engineRegistry.findEngineFor("ppt", "pdf");
        assertNotNull(eng);
        eng.convert(pptPath, pdfOut, "ppt", "pdf", new ConversionOptions(), p -> {});

        validator.validateOutputWithContent(pptPath, pdfOut, "pdf");
        try (PDDocument doc = Loader.loadPDF(pdfOut.toFile())) {
            assertEquals(2, doc.getNumberOfPages(), "Both PPT slides should render to separate PDF pages");
            String pdfText = new PDFTextStripper().getText(doc);
            assertTrue(pdfText.contains("Acklet Q4 Strategy"), "PDF should contain slide 1 title: " + pdfText);
            assertTrue(pdfText.contains("Revenue grew 42 percent"), "PDF should contain slide 1 body: " + pdfText);
            assertTrue(pdfText.contains("Engineering Roadmap"), "PDF should contain slide 2 outline text: " + pdfText);
        }
    }

    @Test
    @DisplayName("Converts .odp presentation accurately to PDF, PNG, JPG, and TXT without ---")
    void convertsOdpToAllFourTargets() throws Exception {
        Path odpPath = tempDir.resolve("product-review.odp");
        buildSampleOdp(odpPath);

        // 1. ODP -> PDF
        Path pdfOut = tempDir.resolve("product-review.pdf");
        engineRegistry.findEngineFor("odp", "pdf").convert(odpPath, pdfOut, "odp", "pdf", new ConversionOptions(), p -> {});
        validator.validateOutputWithContent(odpPath, pdfOut, "pdf");
        try (PDDocument doc = Loader.loadPDF(pdfOut.toFile())) {
            assertEquals(2, doc.getNumberOfPages());
            String txt = new PDFTextStripper().getText(doc);
            assertTrue(txt.contains("Annual Product Review"), txt);
            assertTrue(txt.contains("Key Launch Milestones"), txt);
        }

        // 2. ODP -> PNG (multi-slide ZIP + single-slide pageRange)
        Path pngZip = tempDir.resolve("product-review-png.zip");
        engineRegistry.findEngineFor("odp", "png").convert(odpPath, pngZip, "odp", "png", new ConversionOptions(), p -> {});
        validator.validateOutputWithContent(odpPath, pngZip, "png");
        List<String> pngEntries = readZipEntryNames(pngZip);
        assertEquals(2, pngEntries.size());

        ConversionOptions singleSlideOpts = new ConversionOptions();
        singleSlideOpts.setPageRange("1");
        singleSlideOpts.setDpi(200);
        Path pngSingle = tempDir.resolve("slide1.png");
        engineRegistry.findEngineFor("odp", "png").convert(odpPath, pngSingle, "odp", "png", singleSlideOpts, p -> {});
        validator.validateOutputWithContent(odpPath, pngSingle, "png");
        BufferedImage decodedPng = ImageIO.read(pngSingle.toFile());
        assertNotNull(decodedPng);
        assertTrue(decodedPng.getWidth() > 1000 && decodedPng.getHeight() > 600);

        // 3. ODP -> JPG (multi-slide ZIP + single-slide pageRange)
        Path jpgZip = tempDir.resolve("product-review-jpg.zip");
        engineRegistry.findEngineFor("odp", "jpg").convert(odpPath, jpgZip, "odp", "jpg", new ConversionOptions(), p -> {});
        validator.validateOutputWithContent(odpPath, jpgZip, "jpg");
        assertEquals(2, readZipEntryNames(jpgZip).size());

        Path jpgSingle = tempDir.resolve("slide1.jpg");
        engineRegistry.findEngineFor("odp", "jpg").convert(odpPath, jpgSingle, "odp", "jpg", singleSlideOpts, p -> {});
        validator.validateOutputWithContent(odpPath, jpgSingle, "jpg");
        assertNotNull(ImageIO.read(jpgSingle.toFile()));

        // 4. ODP -> TXT
        Path txtOut = tempDir.resolve("product-review.txt");
        engineRegistry.findEngineFor("odp", "txt").convert(odpPath, txtOut, "odp", "txt", new ConversionOptions(), p -> {});
        validator.validateOutputWithContent(odpPath, txtOut, "txt");
        String txtContent = Files.readString(txtOut, StandardCharsets.UTF_8);
        assertFalse(txtContent.trim().startsWith("---"), "TXT output must not start with ---: " + txtContent);
        assertTrue(txtContent.contains("Annual Product Review"));
        assertTrue(txtContent.contains("Latency reduced by 35%"));
        assertTrue(txtContent.contains("Q1 | Core Engine | Shipped"));
        assertTrue(txtContent.contains("Quarterly Metrics"), "TXT should include chart summary: " + txtContent);
        assertFalse(txtContent.contains("|  |"), "TXT must not emit empty delimiter-only table rows: " + txtContent);

        // Verify slide 2 chart rendered visually (non-uniform colored pixels in chart area)
        ConversionOptions slide2Opts = new ConversionOptions();
        slide2Opts.setPageRange("2");
        slide2Opts.setDpi(150);
        Path slide2Png = tempDir.resolve("slide2-chart.png");
        engineRegistry.findEngineFor("odp", "png").convert(odpPath, slide2Png, "odp", "png", slide2Opts, p -> {});
        BufferedImage s2Img = ImageIO.read(slide2Png.toFile());
        assertNotNull(s2Img);
        assertTrue(hasMasterBannerAndContent(s2Img), "Slide 2 must show master banner AND rendered chart/table content");
    }

    @Test
    @DisplayName("PPT shapes with fHaveMaster (0x0020), master background BLIP, and mapped table group render to non-blank PDF pages")
    void convertsPptWithMasterBannerAndTableGroupAccurately() throws Exception {
        Path pptPath = tempDir.resolve("master-and-table.ppt");
        buildMasterAndTablePpt(pptPath);

        Path pdfOut = tempDir.resolve("master-and-table.pdf");
        engineRegistry.findEngineFor("ppt", "pdf").convert(pptPath, pdfOut, "ppt", "pdf", new ConversionOptions(), p -> {});
        validator.validateOutputWithContent(pptPath, pdfOut, "pdf");

        try (PDDocument doc = Loader.loadPDF(pdfOut.toFile())) {
            assertEquals(1, doc.getNumberOfPages());
            String pdfText = new PDFTextStripper().getText(doc);
            assertTrue(pdfText.contains("Master Heading"), "Shapes with fHaveMaster (0x0020) must not be treated as deleted: " + pdfText);
            assertTrue(pdfText.contains("Col A"), "Group-mapped table cells must be preserved: " + pdfText);
            BufferedImage pageImg = new org.apache.pdfbox.rendering.PDFRenderer(doc).renderImageWithDPI(0, 100);
            assertTrue(hasNonWhiteRegion(pageImg, 0, 0, pageImg.getWidth(), pageImg.getHeight() / 4),
                    "Top master banner image must render visibly");
            assertTrue(hasNonWhiteRegion(pageImg, pageImg.getWidth() / 8, pageImg.getHeight() / 3, pageImg.getWidth() * 3 / 4, pageImg.getHeight() / 2),
                    "Mapped table shapes must render inside slide bounds");
        }
    }

    // ── Test Fixtures Builders ───────────────────────────────────────────────

    private void buildSampleOdp(Path outPath) throws IOException {
        BufferedImage logo = new BufferedImage(64, 64, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = logo.createGraphics();
        g.setColor(new Color(37, 99, 235));
        g.fillRect(0, 0, 64, 64);
        g.dispose();
        ByteArrayOutputStream pngBaos = new ByteArrayOutputStream();
        ImageIO.write(logo, "png", pngBaos);

        String stylesXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
                  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
                  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
                  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
                  xmlns:xlink="urn:oasis:names:tc:opendocument:xmlns:xlink">
                  <office:styles>
                    <style:default-style style:family="graphic">
                      <style:graphic-properties svg:stroke-color="#3465a4" draw:fill-color="#729fcf"/>
                    </style:default-style>
                    <style:style style:name="standard" style:family="graphic">
                      <style:graphic-properties draw:stroke="solid" svg:stroke-color="#3465a4" draw:fill="solid" draw:fill-color="#729fcf"/>
                    </style:style>
                  </office:styles>
                  <office:automatic-styles>
                    <style:page-layout style:name="PM1">
                      <style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm"/>
                    </style:page-layout>
                  </office:automatic-styles>
                  <office:master-styles>
                    <style:master-page style:name="Default" style:page-layout-name="PM1">
                      <draw:frame draw:layer="backgroundobjects" svg:x="0cm" svg:y="0cm" svg:width="28cm" svg:height="2.2cm">
                        <draw:image xlink:href="Pictures/badge.png"/>
                      </draw:frame>
                    </style:master-page>
                  </office:master-styles>
                </office:document-styles>
                """;

        String contentXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
                  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
                  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
                  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
                  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
                  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                  xmlns:xlink="http://www.w3.org/1999/xlink"
                  xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0">
                  <office:automatic-styles>
                    <style:style style:name="dp1" style:family="drawing-page">
                      <style:drawing-page-properties draw:fill="solid" draw:fill-color="#F8FAFC"/>
                    </style:style>
                    <style:style style:name="grNoLine" style:family="graphic" style:parent-style-name="standard">
                      <style:graphic-properties draw:stroke="none" draw:fill="none"/>
                    </style:style>
                    <style:style style:name="titleStyle" style:family="graphic" style:parent-style-name="grNoLine">
                      <style:text-properties fo:font-size="28pt" fo:font-weight="bold" fo:color="#0F172A"/>
                    </style:style>
                  </office:automatic-styles>
                  <office:body>
                    <office:presentation>
                      <draw:page draw:name="page1" draw:style-name="dp1" draw:master-page-name="Default">
                        <draw:frame presentation:class="title" draw:style-name="titleStyle" svg:x="2cm" svg:y="1.5cm" svg:width="24cm" svg:height="2.5cm">
                          <draw:text-box>
                            <text:p>Annual Product Review</text:p>
                          </draw:text-box>
                        </draw:frame>
                        <draw:frame presentation:class="outline" draw:style-name="grNoLine" svg:x="2cm" svg:y="4.5cm" svg:width="18cm" svg:height="8cm">
                          <draw:text-box>
                            <text:list>
                              <text:list-item><text:p>Latency reduced by 35%</text:p></text:list-item>
                              <text:list-item><text:p>Conversion fidelity across 50 formats</text:p></text:list-item>
                            </text:list>
                          </draw:text-box>
                        </draw:frame>
                        <draw:frame svg:x="21cm" svg:y="4.5cm" svg:width="4cm" svg:height="4cm">
                          <draw:image xlink:href="Pictures/badge.png"/>
                        </draw:frame>
                      </draw:page>
                      <draw:page draw:name="page2" draw:style-name="dp1" draw:master-page-name="Default">
                        <draw:frame presentation:class="title" draw:style-name="grNoLine" svg:x="2cm" svg:y="0.5cm" svg:width="24cm" svg:height="2cm">
                          <draw:text-box>
                            <text:p>Key Launch Milestones</text:p>
                          </draw:text-box>
                        </draw:frame>
                        <draw:frame draw:style-name="standard" svg:x="2cm" svg:y="3.2cm" svg:width="12cm" svg:height="4.5cm">
                          <table:table>
                            <table:table-row>
                              <table:table-cell><text:p>Quarter</text:p></table:table-cell>
                              <table:table-cell><text:p>Initiative</text:p></table:table-cell>
                              <table:table-cell><text:p>Status</text:p></table:table-cell>
                            </table:table-row>
                            <table:table-row>
                              <table:table-cell><text:p>Q1</text:p></table:table-cell>
                              <table:table-cell><text:p>Core Engine</text:p></table:table-cell>
                              <table:table-cell><text:p>Shipped</text:p></table:table-cell>
                            </table:table-row>
                            <table:table-row>
                              <table:table-cell/><table:table-cell/><table:table-cell/>
                            </table:table-row>
                          </table:table>
                          <draw:image xlink:href="Pictures/TablePreview1.svm"/>
                        </draw:frame>
                        <draw:frame draw:style-name="grNoLine" svg:x="15cm" svg:y="3.2cm" svg:width="11cm" svg:height="7cm">
                          <draw:object xlink:href="./Object 1"/>
                          <draw:image xlink:href="./ObjectReplacements/Object 1"/>
                        </draw:frame>
                      </draw:page>
                    </office:presentation>
                  </office:body>
                </office:document-content>
                """;

        String chartXml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                  xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0"
                  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
                  <office:body>
                    <office:chart>
                      <chart:chart chart:class="chart:bar">
                        <chart:title><text:p>Quarterly Metrics</text:p></chart:title>
                        <chart:legend chart:legend-position="end"/>
                        <chart:plot-area>
                          <chart:series chart:class="chart:bar"/>
                        </chart:plot-area>
                        <table:table table:name="local-table">
                          <table:table-header-rows>
                            <table:table-row>
                              <table:table-cell><text:p/></table:table-cell>
                              <table:table-cell><text:p>Adoption</text:p></table:table-cell>
                            </table:table-row>
                          </table:table-header-rows>
                          <table:table-rows>
                            <table:table-row>
                              <table:table-cell><text:p>Q1</text:p></table:table-cell>
                              <table:table-cell office:value="45"><text:p>45</text:p></table:table-cell>
                            </table:table-row>
                            <table:table-row>
                              <table:table-cell><text:p>Q2</text:p></table:table-cell>
                              <table:table-cell office:value="82"><text:p>82</text:p></table:table-cell>
                            </table:table-row>
                          </table:table-rows>
                        </table:table>
                      </chart:chart>
                    </office:chart>
                  </office:body>
                </office:document-content>
                """;

        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(outPath))) {
            zos.putNextEntry(new ZipEntry("mimetype"));
            zos.write("application/vnd.oasis.opendocument.presentation".getBytes(StandardCharsets.US_ASCII));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("styles.xml"));
            zos.write(stylesXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("content.xml"));
            zos.write(contentXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("Pictures/badge.png"));
            zos.write(pngBaos.toByteArray());
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("Pictures/TablePreview1.svm"));
            zos.write("VCLMTF".getBytes(StandardCharsets.US_ASCII));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("Object 1/content.xml"));
            zos.write(chartXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("ObjectReplacements/Object 1"));
            zos.write("VCLMTF".getBytes(StandardCharsets.US_ASCII));
            zos.closeEntry();
        }
    }

    /**
     * Synthesizes a valid MS-PPT OLE2 binary file containing DocumentContainer, SlideListWithText,
     * two SlideContainers (inline TextCharsAtom + OutlineTextRefAtom), PersistDirectory, and CurrentUserAtom.
     */
    private void buildSampleBinaryPpt(Path outPath) throws IOException {
        byte[] docAtom = new byte[40];
        LittleEndian.putInt(docAtom, 0, 5760); // 720pt width
        LittleEndian.putInt(docAtom, 4, 4320); // 540pt height
        byte[] docAtomRec = wrapRec(0x1, 0, 1001, docAtom);

        // SlideListWithTextContainer (type 4080, inst 0) holding 2 slides + outline fallback for slide 2
        byte[] spAtom1 = new byte[20];
        LittleEndian.putInt(spAtom1, 0, 2); // persistIdRef = 2
        byte[] spAtom2 = new byte[20];
        LittleEndian.putInt(spAtom2, 0, 3); // persistIdRef = 3
        byte[] th2 = new byte[4];
        LittleEndian.putInt(th2, 0, 0); // title
        byte[] text2 = "Engineering Roadmap\rDeliver pure Java PPT rendering".getBytes(StandardCharsets.UTF_16LE);

        byte[] slwtPayload = concat(
                wrapRec(0, 0, 1011, spAtom1),
                wrapRec(0, 0, 1011, spAtom2),
                wrapRec(0, 0, 3999, th2),
                wrapRec(0, 0, 4000, text2)
        );
        byte[] slwtRec = wrapRec(0xF, 0, 4080, slwtPayload);
        byte[] docContainer = wrapRec(0xF, 0, 1000, concat(docAtomRec, slwtRec));

        // Slide 1 (persistId=2): direct inline TextCharsAtom + ClientAnchor + fillColor
        byte[] slide1 = buildSlideContainer(
                wrapPptTextBox("Acklet Q4 Strategy\rRevenue grew 42 percent", true, 480, 480, 4000, 1200)
        );

        // Slide 2 (persistId=3): OutlineTextRefAtom index 0 referencing SlideListWithText text
        byte[] outlineRef = new byte[4];
        LittleEndian.putInt(outlineRef, 0, 0);
        byte[] slide2 = buildSlideContainer(
                wrapPptOutlineRefBox(outlineRef, 480, 480, 4000, 1200)
        );

        int docOffset = 0;
        int slide1Offset = docContainer.length;
        int slide2Offset = slide1Offset + slide1.length;
        int pdOffset = slide2Offset + slide2.length;

        // PersistDirectoryAtom (type 6002): startId=1, count=3
        ByteArrayOutputStream pdBaos = new ByteArrayOutputStream();
        writeUInt32(pdBaos, (3 << 20) | 1);
        writeUInt32(pdBaos, docOffset);
        writeUInt32(pdBaos, slide1Offset);
        writeUInt32(pdBaos, slide2Offset);
        byte[] pdRec = wrapRec(0, 0, 6002, pdBaos.toByteArray());

        int userEditOffset = pdOffset + pdRec.length;
        byte[] uePayload = new byte[28];
        LittleEndian.putInt(uePayload, 0, 0);
        LittleEndian.putInt(uePayload, 8, 0); // lastEdit = 0
        LittleEndian.putInt(uePayload, 12, pdOffset);
        LittleEndian.putInt(uePayload, 16, 1); // docPersistId = 1
        LittleEndian.putInt(uePayload, 20, 4); // maxPersistWritten
        byte[] ueRec = wrapRec(0, 0, 4085, uePayload);

        byte[] pptStream = concat(docContainer, slide1, slide2, pdRec, ueRec);

        byte[] cuPayload = new byte[24];
        LittleEndian.putInt(cuPayload, 0, 20);
        LittleEndian.putInt(cuPayload, 4, 0xE391C05F);
        LittleEndian.putInt(cuPayload, 8, userEditOffset);
        byte[] cuStream = wrapRec(0, 0, 4086, cuPayload);

        try (POIFSFileSystem fs = new POIFSFileSystem()) {
            fs.createDocument(new ByteArrayInputStream(pptStream), "PowerPoint Document");
            fs.createDocument(new ByteArrayInputStream(cuStream), "Current User");
            try (var out = Files.newOutputStream(outPath)) {
                fs.writeFilesystem(out);
            }
        }
    }

    private byte[] buildSlideContainer(byte[] shapeContainer) throws IOException {
        byte[] slideAtom = new byte[24];
        LittleEndian.putInt(slideAtom, 16, 0);
        LittleEndian.putShort(slideAtom, 20, (short) 0x0004);
        byte[] slideAtomRec = wrapRec(0x2, 0, 1007, slideAtom);

        byte[] spgr = wrapRec(0xF, 0, 0xF003, shapeContainer);
        byte[] dg = wrapRec(0xF, 0, 0xF002, spgr);
        byte[] ppDrawing = wrapRec(0xF, 0, 1036, dg);
        return wrapRec(0xF, 0, 1006, concat(slideAtomRec, ppDrawing));
    }

    private byte[] wrapPptTextBox(String text, boolean isTitle, int top, int left, int width, int height) throws IOException {
        byte[] th = new byte[4];
        LittleEndian.putInt(th, 0, isTitle ? 0 : 4);
        byte[] tbPayload = concat(
                wrapRec(0, 0, 3999, th),
                wrapRec(0, 0, 4000, text.getBytes(StandardCharsets.UTF_16LE))
        );
        return wrapEscherShape(tbPayload, top, left, left + width, top + height);
    }

    private byte[] wrapPptOutlineRefBox(byte[] outlineRef, int top, int left, int width, int height) throws IOException {
        byte[] th = new byte[4];
        LittleEndian.putInt(th, 0, 0);
        byte[] tbPayload = concat(
                wrapRec(0, 0, 3999, th),
                wrapRec(0, 0, 3998, outlineRef)
        );
        return wrapEscherShape(tbPayload, top, left, left + width, top + height);
    }

    private byte[] wrapEscherShape(byte[] clientTextboxPayload, int top, int left, int right, int bottom) throws IOException {
        byte[] spAtom = new byte[8];
        LittleEndian.putInt(spAtom, 0, 1025);
        LittleEndian.putInt(spAtom, 4, 0x0A00);
        byte[] anchor = new byte[8];
        LittleEndian.putShort(anchor, 0, (short) top);
        LittleEndian.putShort(anchor, 2, (short) left);
        LittleEndian.putShort(anchor, 4, (short) right);
        LittleEndian.putShort(anchor, 6, (short) bottom);
        return wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x2, 202, 0xF00A, spAtom),
                wrapRec(0, 0, 0xF010, anchor),
                wrapRec(0xF, 0, 0xF00D, clientTextboxPayload)
        ));
    }

    private static byte[] wrapRec(int ver, int inst, int type, byte[] payload) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(8 + payload.length);
        int vi = ((inst & 0x0FFF) << 4) | (ver & 0x0F);
        out.write(vi & 0xFF);
        out.write((vi >>> 8) & 0xFF);
        out.write(type & 0xFF);
        out.write((type >>> 8) & 0xFF);
        writeUInt32(out, payload.length);
        out.write(payload);
        return out.toByteArray();
    }

    private static void writeUInt32(ByteArrayOutputStream out, long val) {
        out.write((int) (val & 0xFF));
        out.write((int) ((val >>> 8) & 0xFF));
        out.write((int) ((val >>> 16) & 0xFF));
        out.write((int) ((val >>> 24) & 0xFF));
    }

    private static byte[] concat(byte[]... parts) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] p : parts) out.write(p);
        return out.toByteArray();
    }

    private List<String> readZipEntryNames(Path zipPath) throws IOException {
        List<String> names = new ArrayList<>();
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(zipPath))) {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                if (!e.isDirectory()) names.add(e.getName());
            }
        }
        return names;
    }

    private boolean hasMasterBannerAndContent(BufferedImage img) {
        // Master banner fills top ~14% (y=0..100) with blue #2563EB, chart occupies right half
        return hasNonWhiteRegion(img, 10, 5, img.getWidth() - 20, Math.max(20, img.getHeight() / 10))
                && hasNonWhiteRegion(img, img.getWidth() / 2, img.getHeight() / 4, img.getWidth() / 3, img.getHeight() / 2);
    }

    private boolean hasNonWhiteRegion(BufferedImage img, int rx, int ry, int rw, int rh) {
        int maxX = Math.min(img.getWidth(), rx + rw);
        int maxY = Math.min(img.getHeight(), ry + rh);
        for (int y = Math.max(0, ry); y < maxY; y += 3) {
            for (int x = Math.max(0, rx); x < maxX; x += 3) {
                int rgb = img.getRGB(x, y);
                int r = (rgb >> 16) & 0xFF;
                int g = (rgb >> 8) & 0xFF;
                int b = rgb & 0xFF;
                if (r < 235 || g < 235 || b < 235) return true;
            }
        }
        return false;
    }

    private void buildMasterAndTablePpt(Path outPath) throws IOException {
        // 1. Create PNG banner image + BLIP (0xF01E) in Pictures stream
        BufferedImage banner = new BufferedImage(320, 48, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = banner.createGraphics();
        g.setColor(new Color(163, 230, 53)); // Lime banner
        g.fillRect(0, 0, 320, 48);
        g.dispose();
        ByteArrayOutputStream pngBaos = new ByteArrayOutputStream();
        ImageIO.write(banner, "png", pngBaos);
        byte[] pngBytes = pngBaos.toByteArray();
        byte[] blipPayload = new byte[17 + pngBytes.length];
        blipPayload[16] = (byte) 0xFF;
        System.arraycopy(pngBytes, 0, blipPayload, 17, pngBytes.length);
        byte[] picStream = wrapRec(0, 0x6E0, 0xF01E, blipPayload);

        // 2. Document -> DocumentAtom + PPDrawingGroup (BStore BSE -> foDelay=0) + SlideListWithText(inst=1 & inst=0)
        byte[] docAtom = new byte[40];
        LittleEndian.putInt(docAtom, 0, 5760);
        LittleEndian.putInt(docAtom, 4, 4320);
        byte[] docAtomRec = wrapRec(0x1, 0, 1001, docAtom);

        byte[] bsePayload = new byte[36];
        LittleEndian.putInt(bsePayload, 28, 0); // foDelay = 0
        byte[] bStore = wrapRec(0xF, 1, 0xF001, wrapRec(2, 6, 0xF007, bsePayload));
        byte[] dggContainer = wrapRec(0xF, 0, 0xF000, bStore);
        byte[] ppDrawingGroup = wrapRec(0xF, 0, 1035, dggContainer);

        byte[] mmPersist = new byte[20];
        LittleEndian.putInt(mmPersist, 0, 2); // psrRef = 2
        LittleEndian.putInt(mmPersist, 12, 0x80000001); // master slideId
        byte[] slwtMasters = wrapRec(0xF, 1, 4080, wrapRec(0, 0, 1011, mmPersist));

        byte[] sPersist = new byte[20];
        LittleEndian.putInt(sPersist, 0, 3); // psrRef = 3
        LittleEndian.putInt(sPersist, 12, 256);
        byte[] slwtSlides = wrapRec(0xF, 0, 4080, wrapRec(0, 0, 1011, sPersist));

        byte[] docContainer = wrapRec(0xF, 0, 1000, concat(docAtomRec, ppDrawingGroup, slwtMasters, slwtSlides));

        // 3. MainMaster (persistId=2): non-placeholder Picture shape (pib=1) + placeholder prompt (must be skipped!)
        byte[] picSpAtom = new byte[8];
        LittleEndian.putInt(picSpAtom, 0, 2049);
        LittleEndian.putInt(picSpAtom, 4, 0x0A00);
        byte[] picOpt = new byte[6];
        LittleEndian.putShort(picOpt, 0, (short) 260);
        LittleEndian.putInt(picOpt, 2, 1); // pib = 1
        byte[] picAnchor = new byte[8];
        LittleEndian.putShort(picAnchor, 0, (short) 0);
        LittleEndian.putShort(picAnchor, 2, (short) 0);
        LittleEndian.putShort(picAnchor, 4, (short) 5760);
        LittleEndian.putShort(picAnchor, 6, (short) 640);
        byte[] masterBannerShape = wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x2, 75, 0xF00A, picSpAtom),
                wrapRec(0x3, 1, 0xF00B, picOpt),
                wrapRec(0, 0, 0xF010, picAnchor)
        ));

        byte[] phSpAtom = new byte[8];
        LittleEndian.putInt(phSpAtom, 0, 2050);
        LittleEndian.putInt(phSpAtom, 4, 0x0A00);
        byte[] phCd = wrapRec(0xF, 0, 0xF011, wrapRec(0, 0, 3011, new byte[8])); // OEPlaceholderAtom
        byte[] thPh = new byte[4];
        LittleEndian.putInt(thPh, 0, 0);
        byte[] phTb = wrapRec(0xF, 0, 0xF00D, concat(
                wrapRec(0, 0, 3999, thPh),
                wrapRec(0, 0, 4000, "Click to edit master title".getBytes(StandardCharsets.UTF_16LE))
        ));
        byte[] masterPlaceholder = wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x2, 1, 0xF00A, phSpAtom),
                phCd,
                phTb
        ));
        byte[] masterRec = wrapRec(0xF, 0, 1016, wrapRec(0xF, 0, 1036,
                wrapRec(0xF, 0, 0xF002, wrapRec(0xF, 0, 0xF003, concat(masterBannerShape, masterPlaceholder)))));

        // 4. Slide 1 (persistId=3): SlideAtom masterIdRef at +12 = 0x80000001, flags=0x0007,
        // Title shape with flags=0x0220 (fHaveMaster!) + SpgrContainer table group with ChildAnchor (0xF00F) & line (shapeType=20)
        byte[] slideAtom = new byte[24];
        LittleEndian.putInt(slideAtom, 12, 0x80000001); // masterIdRef!
        LittleEndian.putShort(slideAtom, 20, (short) 0x0007); // followMasterObjects | scheme | bg

        // Title with fHaveMaster (0x0020 | 0x0200 = 0x0220)
        byte[] tSp = new byte[8];
        LittleEndian.putInt(tSp, 0, 4097);
        LittleEndian.putInt(tSp, 4, 0x0220);
        byte[] tAnchor = new byte[8];
        LittleEndian.putShort(tAnchor, 0, (short) 160);
        LittleEndian.putShort(tAnchor, 2, (short) 320);
        LittleEndian.putShort(tAnchor, 4, (short) 4800);
        LittleEndian.putShort(tAnchor, 6, (short) 600);
        byte[] tTh = new byte[4];
        LittleEndian.putInt(tTh, 0, 0);
        byte[] titleShape = wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x2, 1, 0xF00A, tSp),
                wrapRec(0, 0, 0xF010, tAnchor),
                wrapRec(0xF, 0, 0xF00D, concat(wrapRec(0, 0, 3999, tTh),
                        wrapRec(0, 0, 4000, "Master Heading".getBytes(StandardCharsets.UTF_16LE))))
        ));

        // Nested Table SpgrContainer (src: 400, 1500, 5000, 3000 -> dst ClientAnchor top=1500, left=400, right=5000, bottom=3000)
        byte[] gSpgr = new byte[16];
        LittleEndian.putInt(gSpgr, 0, 400);
        LittleEndian.putInt(gSpgr, 4, 1500);
        LittleEndian.putInt(gSpgr, 8, 5000);
        LittleEndian.putInt(gSpgr, 12, 3000);
        byte[] gAnchor = new byte[8];
        LittleEndian.putShort(gAnchor, 0, (short) 1500);
        LittleEndian.putShort(gAnchor, 2, (short) 400);
        LittleEndian.putShort(gAnchor, 4, (short) 5000);
        LittleEndian.putShort(gAnchor, 6, (short) 3000);
        byte[] gHead = wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x1, 0, 0xF009, gSpgr),
                wrapRec(0x2, 0, 0xF00A, new byte[8]),
                wrapRec(0, 0, 0xF010, gAnchor)
        ));

        byte[] cellSp = new byte[8];
        LittleEndian.putInt(cellSp, 0, 4100);
        LittleEndian.putInt(cellSp, 4, 0x0A02);
        byte[] cellOpt = new byte[12];
        LittleEndian.putShort(cellOpt, 0, (short) 0x0181);
        LittleEndian.putInt(cellOpt, 2, 0xB3B3B3);
        LittleEndian.putShort(cellOpt, 6, (short) 0x01BF);
        LittleEndian.putInt(cellOpt, 8, 0x100010);
        byte[] cellAnchor = new byte[16];
        LittleEndian.putInt(cellAnchor, 0, 400);
        LittleEndian.putInt(cellAnchor, 4, 1500);
        LittleEndian.putInt(cellAnchor, 8, 2500);
        LittleEndian.putInt(cellAnchor, 12, 2200);
        byte[] cellTh = new byte[4];
        LittleEndian.putInt(cellTh, 0, 4);
        byte[] cellShape = wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x2, 1, 0xF00A, cellSp),
                wrapRec(0x3, 2, 0xF00B, cellOpt),
                wrapRec(0, 0, 0xF00F, cellAnchor),
                wrapRec(0xF, 0, 0xF00D, concat(wrapRec(0, 0, 3999, cellTh),
                        wrapRec(0, 0, 4000, "Col A".getBytes(StandardCharsets.UTF_16LE))))
        ));

        byte[] lineSp = new byte[8];
        LittleEndian.putInt(lineSp, 0, 4101);
        LittleEndian.putInt(lineSp, 4, 0x0A02);
        byte[] lineOpt = new byte[12];
        LittleEndian.putShort(lineOpt, 0, (short) 0x01C0);
        LittleEndian.putInt(lineOpt, 2, 0x0000FF);
        LittleEndian.putShort(lineOpt, 6, (short) 0x01FF);
        LittleEndian.putInt(lineOpt, 8, 0xA0008);
        byte[] lineAnchor = new byte[16];
        LittleEndian.putInt(lineAnchor, 0, 400);
        LittleEndian.putInt(lineAnchor, 4, 2200);
        LittleEndian.putInt(lineAnchor, 8, 5000);
        LittleEndian.putInt(lineAnchor, 12, 2200);
        byte[] lineShape = wrapRec(0xF, 0, 0xF004, concat(
                wrapRec(0x2, 20, 0xF00A, lineSp),
                wrapRec(0x3, 2, 0xF00B, lineOpt),
                wrapRec(0, 0, 0xF00F, lineAnchor)
        ));

        byte[] tblGroup = wrapRec(0xF, 0, 0xF003, concat(gHead, cellShape, lineShape));
        byte[] slideRec = wrapRec(0xF, 0, 1006, concat(
                wrapRec(0x2, 0, 1007, slideAtom),
                wrapRec(0xF, 0, 1036, wrapRec(0xF, 0, 0xF002, wrapRec(0xF, 0, 0xF003, concat(titleShape, tblGroup))))
        ));

        int docOff = 0;
        int masterOff = docContainer.length;
        int slideOff = masterOff + masterRec.length;
        int pdOff = slideOff + slideRec.length;

        ByteArrayOutputStream pdBaos = new ByteArrayOutputStream();
        writeUInt32(pdBaos, (3 << 20) | 1);
        writeUInt32(pdBaos, docOff);
        writeUInt32(pdBaos, masterOff);
        writeUInt32(pdBaos, slideOff);
        byte[] pdRec = wrapRec(0, 0, 6002, pdBaos.toByteArray());

        int ueOff = pdOff + pdRec.length;
        byte[] uePayload = new byte[28];
        LittleEndian.putInt(uePayload, 12, pdOff);
        LittleEndian.putInt(uePayload, 16, 1);
        LittleEndian.putInt(uePayload, 20, 4);
        byte[] ueRec = wrapRec(0, 0, 4085, uePayload);

        byte[] pptStream = concat(docContainer, masterRec, slideRec, pdRec, ueRec);
        byte[] cuPayload = new byte[24];
        LittleEndian.putInt(cuPayload, 0, 20);
        LittleEndian.putInt(cuPayload, 4, 0xE391C05F);
        LittleEndian.putInt(cuPayload, 8, ueOff);
        byte[] cuStream = wrapRec(0, 0, 4086, cuPayload);

        try (POIFSFileSystem fs = new POIFSFileSystem()) {
            fs.createDocument(new ByteArrayInputStream(pptStream), "PowerPoint Document");
            fs.createDocument(new ByteArrayInputStream(cuStream), "Current User");
            fs.createDocument(new ByteArrayInputStream(picStream), "Pictures");
            try (var out = Files.newOutputStream(outPath)) {
                fs.writeFilesystem(out);
            }
        }
    }
}
