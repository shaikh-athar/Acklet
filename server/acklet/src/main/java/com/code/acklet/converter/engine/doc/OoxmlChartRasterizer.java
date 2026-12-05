package com.code.acklet.converter.engine.doc;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.imageio.ImageIO;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.*;
import java.awt.geom.Arc2D;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.text.DecimalFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;

/**
 * Pure-Java OOXML DrawingML chart rasterizer ({@code word/charts/chart*.xml}) converting clustered/stacked
 * column/bar charts, line/area charts, and pie/doughnut charts into crisp PNG images so DOCX charts
 * are preserved across PDF, MD, HTML, ODT, and RTF exports.
 */
public final class OoxmlChartRasterizer {

    private static final Color[] DEFAULT_PALETTE = {
            new Color(0x00, 0x45, 0x86),
            new Color(0xFF, 0x42, 0x0E),
            new Color(0xFF, 0xD3, 0x20),
            new Color(0x57, 0x9D, 0x1C),
            new Color(0x7E, 0x00, 0x21),
            new Color(0x83, 0xCA, 0xFF)
    };

    private OoxmlChartRasterizer() {}

    private record ChartSeries(String name, Color color, List<String> categories, List<Double> values) {}

    public record ChartSeriesData(String name, List<String> categories, List<Double> values) {}

    public static byte[] rasterizeSeriesToPng(
            String chartType,
            boolean horizontalBar,
            String title,
            boolean hasLegend,
            List<ChartSeriesData> series,
            double widthPt,
            double heightPt) {
        if (series == null || series.isEmpty()) {
            return null;
        }
        try {
            List<ChartSeries> mapped = new ArrayList<>(series.size());
            for (int i = 0; i < series.size(); i++) {
                ChartSeriesData item = series.get(i);
                Color c = DEFAULT_PALETTE[i % DEFAULT_PALETTE.length];
                mapped.add(new ChartSeries(
                        item.name() != null && !item.name().isBlank() ? item.name() : ("Series " + (i + 1)),
                        c,
                        item.categories() != null ? item.categories() : List.of(),
                        item.values() != null ? item.values() : List.of()));
            }
            return renderChartToPng(
                    chartType != null ? chartType : "bar",
                    horizontalBar,
                    title,
                    hasLegend,
                    mapped,
                    widthPt,
                    heightPt);
        } catch (Exception ignored) {
            return null;
        }
    }

    public static byte[] rasterizeChartXmlToPng(byte[] chartXmlBytes, double widthPt, double heightPt) {
        return rasterizeChartXmlToPng(chartXmlBytes, widthPt, heightPt, null);
    }

    public static byte[] rasterizeChartXmlToPng(
            byte[] chartXmlBytes,
            double widthPt,
            double heightPt,
            Function<String, List<String>> rangeResolver) {
        if (chartXmlBytes == null || chartXmlBytes.length < 32) return null;
        try {
            Element root = parseXmlRoot(chartXmlBytes);
            if (root == null) return null;

            String chartType = "bar";
            boolean horizontalBar = false;
            Element chartTypeEl = findFirstLocalElement(root, "barChart");
            if (chartTypeEl != null) {
                Element barDir = findFirstLocalElement(chartTypeEl, "barDir");
                horizontalBar = barDir != null && "bar".equalsIgnoreCase(barDir.getAttribute("val"));
            } else if ((chartTypeEl = findFirstLocalElement(root, "lineChart")) != null) {
                chartType = "line";
            } else if ((chartTypeEl = findFirstLocalElement(root, "areaChart")) != null) {
                chartType = "line";
            } else if ((chartTypeEl = findFirstLocalElement(root, "pieChart")) != null
                    || (chartTypeEl = findFirstLocalElement(root, "doughnutChart")) != null) {
                chartType = "pie";
            } else {
                return null;
            }

            List<ChartSeries> seriesList = parseSeries(chartTypeEl, rangeResolver);
            if (seriesList.isEmpty()) return null;

            String title = extractChartTitle(root);
            boolean hasLegend = findFirstLocalElement(root, "legend") != null;
            return renderChartToPng(chartType, horizontalBar, title, hasLegend, seriesList, widthPt, heightPt);
        } catch (Exception ignored) {
            return null;
        }
    }

    /**
     * Rasterizes an OpenDocument Chart XML payload ({@code Object * /content.xml}) containing
     * {@code <chart:chart>} and {@code <table:table>} local data into a PNG image.
     */
    public static byte[] rasterizeOdfChartXmlToPng(byte[] chartXmlBytes, double widthPt, double heightPt) {
        if (chartXmlBytes == null || chartXmlBytes.length < 32) return null;
        try {
            Element root = parseXmlRoot(chartXmlBytes);
            if (root == null) return null;
            Element chartEl = findOdfChartElement(root);
            if (chartEl == null) return null;

            String chartClass = getLocalAttr(chartEl, "class");
            String clsLower = chartClass != null ? chartClass.toLowerCase(Locale.ROOT) : "bar";
            String chartType = (clsLower.contains("circle") || clsLower.contains("ring") || clsLower.contains("pie"))
                    ? "pie"
                    : ((clsLower.contains("line") || clsLower.contains("area")) ? "line" : "bar");
            boolean horizontalBar = "bar".equals(chartType) && isOdfHorizontalBar(root);

            double resolvedW = widthPt > 20 ? widthPt : parseOdfLengthPt(getLocalAttr(chartEl, "width"));
            double resolvedH = heightPt > 20 ? heightPt : parseOdfLengthPt(getLocalAttr(chartEl, "height"));

            String title = null;
            Element titleEl = findDirectLocalElement(chartEl, "title");
            if (titleEl != null) {
                Element pEl = findFirstLocalElement(titleEl, "p");
                if (pEl != null && pEl.getTextContent() != null && !pEl.getTextContent().isBlank()) {
                    title = pEl.getTextContent().trim();
                }
            }
            boolean hasLegend = findDirectLocalElement(chartEl, "legend") != null;

            List<Color> seriesColors = extractOdfSeriesColors(root, chartEl);
            List<ChartSeries> seriesList = parseOdfChartTableSeries(chartEl, seriesColors);
            if (seriesList.isEmpty()) return null;

            return renderChartToPng(chartType, horizontalBar, title, hasLegend, seriesList, resolvedW, resolvedH);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static Element parseXmlRoot(byte[] xmlBytes) throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setNamespaceAware(true);
        Document doc = dbf.newDocumentBuilder().parse(new ByteArrayInputStream(xmlBytes));
        return doc.getDocumentElement();
    }

    private static byte[] renderChartToPng(
            String chartType, boolean horizontalBar, String title, boolean hasLegend,
            List<ChartSeries> seriesList, double widthPt, double heightPt
    ) throws Exception {
        double aspect = (widthPt > 20 && heightPt > 20) ? Math.max(0.5, Math.min(4.0, widthPt / heightPt)) : 2.0;
        int outW = Math.min(1000, Math.max(640, widthPt > 20 ? (int) Math.round(widthPt * 2.0) : 820));
        int outH = Math.max(260, (int) Math.round(outW / aspect));

        BufferedImage img = new BufferedImage(outW, outH, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, outW, outH);

        if ("pie".equals(chartType)) {
            renderPieChart(g, outW, outH, title, seriesList.get(0), hasLegend);
        } else {
            renderCartesianChart(g, outW, outH, title, seriesList, "line".equals(chartType), horizontalBar, hasLegend);
        }
        g.dispose();

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }

    private static boolean isOdfHorizontalBar(Element root) {
        NodeList props = root.getElementsByTagName("*");
        for (int i = 0; i < props.getLength(); i++) {
            if (props.item(i) instanceof Element el && "chart-properties".equals(localName(el))) {
                if ("true".equalsIgnoreCase(getLocalAttr(el, "vertical"))) return true;
            }
        }
        return false;
    }

    private static List<Color> extractOdfSeriesColors(Element root, Element chartEl) {
        java.util.Map<String, Color> styleColors = new java.util.HashMap<>();
        NodeList styles = root.getElementsByTagName("*");
        for (int i = 0; i < styles.getLength(); i++) {
            if (styles.item(i) instanceof Element st && "style".equals(localName(st))) {
                String name = getLocalAttr(st, "name");
                Element gp = findDirectLocalElement(st, "graphic-properties");
                if (name != null && gp != null) {
                    String hex = getLocalAttr(gp, "fill-color");
                    if (hex != null) {
                        String clean = hex.trim().replace("#", "");
                        if (clean.matches("[0-9A-Fa-f]{6}")) {
                            try {
                                styleColors.put(name, new Color(Integer.parseInt(clean, 16)));
                            } catch (Exception ignored) {}
                        }
                    }
                }
            }
        }
        List<Color> colors = new ArrayList<>();
        NodeList all = chartEl.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            if (all.item(i) instanceof Element el && "series".equals(localName(el))) {
                String stName = getLocalAttr(el, "style-name");
                colors.add(stName != null && styleColors.containsKey(stName)
                        ? styleColors.get(stName)
                        : DEFAULT_PALETTE[colors.size() % DEFAULT_PALETTE.length]);
            }
        }
        return colors;
    }

    private static List<ChartSeries> parseOdfChartTableSeries(Element chartEl, List<Color> seriesColors) {
        Element tableEl = findFirstLocalElement(chartEl, "table");
        if (tableEl == null) return List.of();

        List<String> headerNames = new ArrayList<>();
        List<String> categories = new ArrayList<>();
        List<List<Double>> perColValues = new ArrayList<>();

        NodeList children = tableEl.getChildNodes();
        List<Element> headerRows = new ArrayList<>();
        List<Element> bodyRows = new ArrayList<>();
        for (int i = 0; i < children.getLength(); i++) {
            if (!(children.item(i) instanceof Element el)) continue;
            String ln = localName(el);
            if ("table-header-rows".equals(ln)) {
                NodeList hrs = el.getChildNodes();
                for (int h = 0; h < hrs.getLength(); h++) {
                    if (hrs.item(h) instanceof Element hr && "table-row".equals(localName(hr))) {
                        headerRows.add(hr);
                    }
                }
            } else if ("table-rows".equals(ln)) {
                NodeList brs = el.getChildNodes();
                for (int b = 0; b < brs.getLength(); b++) {
                    if (brs.item(b) instanceof Element br && "table-row".equals(localName(br))) {
                        bodyRows.add(br);
                    }
                }
            } else if ("table-row".equals(ln)) {
                bodyRows.add(el);
            }
        }
        if (headerRows.isEmpty() && bodyRows.size() > 1) {
            headerRows.add(bodyRows.remove(0));
        }

        if (!headerRows.isEmpty()) {
            List<Element> hCells = expandOdfRowCells(headerRows.get(headerRows.size() - 1));
            for (int c = 1; c < hCells.size(); c++) {
                String lbl = extractOdfCellText(hCells.get(c));
                headerNames.add(!lbl.isBlank() ? lbl : ("Series " + c));
            }
        }

        for (int r = 0; r < bodyRows.size(); r++) {
            List<Element> cells = expandOdfRowCells(bodyRows.get(r));
            if (cells.size() < 2) continue;
            String cat = extractOdfCellText(cells.get(0));
            categories.add(!cat.isBlank() ? cat : String.valueOf(r + 1));
            for (int c = 1; c < cells.size(); c++) {
                int sIdx = c - 1;
                while (perColValues.size() <= sIdx) perColValues.add(new ArrayList<>());
                double v = parseOdfNumericCell(cells.get(c));
                perColValues.get(sIdx).add(v);
            }
        }

        List<ChartSeries> out = new ArrayList<>();
        for (int sIdx = 0; sIdx < perColValues.size(); sIdx++) {
            List<Double> vals = perColValues.get(sIdx);
            if (vals.isEmpty()) continue;
            String sName = sIdx < headerNames.size() ? headerNames.get(sIdx) : ("Series " + (sIdx + 1));
            Color color = sIdx < seriesColors.size() ? seriesColors.get(sIdx) : DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
            out.add(new ChartSeries(sName, color, categories, vals));
        }
        return out;
    }

    private static List<Element> expandOdfRowCells(Element rowEl) {
        List<Element> cells = new ArrayList<>();
        NodeList children = rowEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            if (children.item(i) instanceof Element cell && "table-cell".equals(localName(cell))) {
                int repeat = 1;
                String rep = getLocalAttr(cell, "number-columns-repeated");
                if (rep != null) {
                    try { repeat = Math.min(32, Math.max(1, Integer.parseInt(rep.trim()))); } catch (Exception ignored) {}
                }
                for (int r = 0; r < repeat; r++) cells.add(cell);
            }
        }
        return cells;
    }

    private static String extractOdfCellText(Element cell) {
        Element p = findFirstLocalElement(cell, "p");
        String t = p != null ? p.getTextContent() : cell.getTextContent();
        return t != null ? t.trim() : "";
    }

    private static double parseOdfNumericCell(Element cell) {
        String valAttr = getLocalAttr(cell, "value");
        if (valAttr != null && !valAttr.isBlank()) {
            try { return Double.parseDouble(valAttr.trim()); } catch (NumberFormatException ignored) {}
        }
        String txt = extractOdfCellText(cell);
        if (!txt.isBlank()) {
            try { return Double.parseDouble(txt); } catch (NumberFormatException ignored) {}
        }
        return 0.0;
    }

    private static double parseOdfLengthPt(String raw) {
        if (raw == null || raw.isBlank()) return 0;
        String s = raw.trim().toLowerCase(Locale.ROOT);
        try {
            if (s.endsWith("pt")) return Double.parseDouble(s.substring(0, s.length() - 2).trim());
            if (s.endsWith("in")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 72.0;
            if (s.endsWith("cm")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 28.3465;
            if (s.endsWith("mm")) return Double.parseDouble(s.substring(0, s.length() - 2).trim()) * 2.83465;
        } catch (NumberFormatException ignored) {}
        return 0;
    }

    private static String getLocalAttr(Element el, String targetLocal) {
        var attrs = el.getAttributes();
        for (int i = 0; i < attrs.getLength(); i++) {
            Node a = attrs.item(i);
            String ln = a.getLocalName() != null ? a.getLocalName() : a.getNodeName();
            if (targetLocal.equals(ln) || ln.endsWith(":" + targetLocal)) return a.getNodeValue();
        }
        return null;
    }

    private static List<ChartSeries> parseSeries(
            Element chartEl,
            Function<String, List<String>> rangeResolver) {
        List<ChartSeries> result = new ArrayList<>();
        NodeList children = chartEl.getChildNodes();
        int idx = 0;
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (!(n instanceof Element serEl) || !"ser".equals(localName(serEl))) continue;

            String name = "Series " + (idx + 1);
            Element tx = findDirectLocalElement(serEl, "tx");
            if (tx != null) {
                String txText = extractFirstTextValue(tx);
                if ((txText == null || txText.isBlank()) && rangeResolver != null) {
                    Element fEl = findFirstLocalElement(tx, "f");
                    if (fEl != null && fEl.getTextContent() != null && !fEl.getTextContent().isBlank()) {
                        List<String> resolved = rangeResolver.apply(fEl.getTextContent().trim());
                        if (resolved != null && !resolved.isEmpty() && !resolved.get(0).isBlank()) {
                            txText = resolved.get(0);
                        }
                    }
                }
                if (txText != null && !txText.isBlank()) name = txText.trim();
            }

            Color color = DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
            Element spPr = findDirectLocalElement(serEl, "spPr");
            if (spPr != null) {
                Element srgb = findFirstLocalElement(spPr, "srgbClr");
                if (srgb != null && srgb.hasAttribute("val")) {
                    try {
                        color = new Color(Integer.parseInt(srgb.getAttribute("val").trim(), 16));
                    } catch (Exception ignored) {}
                }
            }

            List<String> cats = extractOrderedCacheValues(findDirectLocalElement(serEl, "cat"), rangeResolver);
            List<Double> vals = new ArrayList<>();
            for (String s : extractOrderedCacheValues(findDirectLocalElement(serEl, "val"), rangeResolver)) {
                try {
                    String cleaned = s == null ? "" : s.trim().replaceAll("[,$€£₹%]", "");
                    vals.add(cleaned.isEmpty() ? 0.0 : Double.parseDouble(cleaned));
                } catch (Exception e) {
                    vals.add(0.0);
                }
            }
            if (!vals.isEmpty()) {
                result.add(new ChartSeries(name, color, cats, vals));
            }
            idx++;
        }
        return result;
    }

    private static List<String> extractOrderedCacheValues(
            Element container,
            Function<String, List<String>> rangeResolver) {
        List<String> vals = new ArrayList<>();
        if (container == null) return vals;
        NodeList ptNodes = container.getElementsByTagName("*");
        for (int i = 0; i < ptNodes.getLength(); i++) {
            if (ptNodes.item(i) instanceof Element pt && "pt".equals(localName(pt))) {
                Element v = findDirectLocalElement(pt, "v");
                vals.add(v != null ? v.getTextContent() : "");
            }
        }
        if (vals.isEmpty() && rangeResolver != null) {
            Element fEl = findFirstLocalElement(container, "f");
            if (fEl != null && fEl.getTextContent() != null && !fEl.getTextContent().isBlank()) {
                List<String> resolved = rangeResolver.apply(fEl.getTextContent().trim());
                if (resolved != null && !resolved.isEmpty()) {
                    vals.addAll(resolved);
                }
            }
        }
        return vals;
    }

    private static void renderCartesianChart(
            Graphics2D g, int outW, int outH, String title,
            List<ChartSeries> seriesList, boolean isLine, boolean horizontalBar, boolean hasLegend
    ) {
        int topPad = (title != null && !title.isBlank()) ? 44 : 24;
        int bottomPad = 48;
        int leftPad = 64;
        int legendW = hasLegend ? Math.min(180, Math.max(115, outW / 5)) : 24;
        int rightPad = legendW + 18;
        int plotX = leftPad;
        int plotY = topPad;
        int plotW = Math.max(160, outW - leftPad - rightPad);
        int plotH = Math.max(120, outH - topPad - bottomPad);

        if (title != null && !title.isBlank()) {
            g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 16));
            g.setColor(new Color(0x0F, 0x17, 0x2A));
            FontMetrics tfm = g.getFontMetrics();
            g.drawString(title, Math.max(12, (outW - tfm.stringWidth(title)) / 2), 26);
        }

        double maxVal = 0.0;
        int maxCats = 1;
        List<String> cats = seriesList.get(0).categories();
        for (ChartSeries s : seriesList) {
            maxCats = Math.max(maxCats, Math.max(s.values().size(), s.categories().size()));
            for (double v : s.values()) maxVal = Math.max(maxVal, v);
        }
        double niceMax = computeNiceAxisMax(maxVal <= 0 ? 10.0 : maxVal);
        int ticks = 6;

        // Plot border + gridlines
        g.setColor(new Color(0xCB, 0xD5, 0xE1));
        g.setStroke(new BasicStroke(1.2f));
        g.drawRect(plotX, plotY, plotW, plotH);

        g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 13));
        FontMetrics fm = g.getFontMetrics();
        DecimalFormat df = new DecimalFormat("0.##");

        if (!horizontalBar) {
            for (int t = 0; t <= ticks; t++) {
                double val = (niceMax * t) / ticks;
                int y = plotY + plotH - (int) Math.round((plotH * t) / (double) ticks);
                g.setColor(new Color(0xD8, 0xE0, 0xEA));
                g.drawLine(plotX, y, plotX + plotW, y);
                g.setColor(new Color(0x47, 0x55, 0x69));
                g.drawLine(plotX - 5, y, plotX, y);
                String lbl = df.format(val);
                g.drawString(lbl, plotX - 10 - fm.stringWidth(lbl), y + fm.getAscent() / 2 - 1);
            }

            double groupW = (double) plotW / maxCats;
            int nSer = seriesList.size();
            if (!isLine) {
                double barAreaW = groupW * 0.72;
                double singleBarW = Math.max(4.0, barAreaW / Math.max(1, nSer));
                for (int c = 0; c < maxCats; c++) {
                    double groupStart = plotX + c * groupW + (groupW - barAreaW) / 2.0;
                    for (int sIdx = 0; sIdx < nSer; sIdx++) {
                        ChartSeries s = seriesList.get(sIdx);
                        double v = c < s.values().size() ? Math.max(0.0, s.values().get(c)) : 0.0;
                        double bh = (v / niceMax) * plotH;
                        Rectangle2D bar = new Rectangle2D.Double(
                                groupStart + sIdx * singleBarW,
                                plotY + plotH - bh,
                                singleBarW,
                                bh
                        );
                        g.setColor(s.color());
                        g.fill(bar);
                    }
                    drawCategoryLabel(g, fm, c < cats.size() ? cats.get(c) : String.valueOf(c + 1),
                            (int) Math.round(plotX + (c + 0.5) * groupW), plotY + plotH + 20);
                }
            } else {
                g.setStroke(new BasicStroke(2.6f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                for (ChartSeries s : seriesList) {
                    g.setColor(s.color());
                    int prevX = -1, prevY = -1;
                    for (int c = 0; c < maxCats; c++) {
                        double v = c < s.values().size() ? Math.max(0.0, s.values().get(c)) : 0.0;
                        int cx = (int) Math.round(plotX + (c + 0.5) * groupW);
                        int cy = plotY + plotH - (int) Math.round((v / niceMax) * plotH);
                        if (prevX >= 0) g.drawLine(prevX, prevY, cx, cy);
                        g.fillOval(cx - 4, cy - 4, 8, 8);
                        prevX = cx;
                        prevY = cy;
                    }
                }
                for (int c = 0; c < maxCats; c++) {
                    drawCategoryLabel(g, fm, c < cats.size() ? cats.get(c) : String.valueOf(c + 1),
                            (int) Math.round(plotX + (c + 0.5) * groupW), plotY + plotH + 20);
                }
            }
        } else {
            double groupH = (double) plotH / maxCats;
            int nSer = seriesList.size();
            double barAreaH = groupH * 0.72;
            double singleBarH = Math.max(4.0, barAreaH / Math.max(1, nSer));
            for (int c = 0; c < maxCats; c++) {
                double groupStart = plotY + c * groupH + (groupH - barAreaH) / 2.0;
                for (int sIdx = 0; sIdx < nSer; sIdx++) {
                    ChartSeries s = seriesList.get(sIdx);
                    double v = c < s.values().size() ? Math.max(0.0, s.values().get(c)) : 0.0;
                    double bw = (v / niceMax) * plotW;
                    g.setColor(s.color());
                    g.fill(new Rectangle2D.Double(plotX, groupStart + sIdx * singleBarH, bw, singleBarH));
                }
                String catLbl = c < cats.size() ? cats.get(c) : String.valueOf(c + 1);
                g.setColor(new Color(0x33, 0x41, 0x55));
                g.drawString(catLbl, Math.max(4, plotX - 8 - fm.stringWidth(catLbl)),
                        (int) Math.round(plotY + (c + 0.5) * groupH + fm.getAscent() / 2.0));
            }
        }

        if (hasLegend) {
            int legX = plotX + plotW + 18;
            int legY = plotY + Math.max(16, (plotH - seriesList.size() * 26) / 2);
            g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 13));
            FontMetrics lfm = g.getFontMetrics();
            for (int i = 0; i < seriesList.size(); i++) {
                ChartSeries s = seriesList.get(i);
                int y = legY + i * 26;
                g.setColor(s.color());
                g.fillRect(legX, y, 12, 12);
                g.setColor(new Color(0x1E, 0x29, 0x3B));
                g.drawString(s.name(), legX + 18, y + lfm.getAscent() - 1);
            }
        }
    }

    private static void renderPieChart(Graphics2D g, int outW, int outH, String title, ChartSeries s, boolean hasLegend) {
        double total = 0;
        for (double v : s.values()) total += Math.max(0.0, v);
        if (total <= 0) total = 1.0;

        int legendW = hasLegend ? 160 : 20;
        int diam = Math.min(outW - legendW - 40, outH - 70);
        int cx = Math.max(20, (outW - legendW - diam) / 2);
        int cy = (outH - diam) / 2 + 8;

        double angle = 90.0;
        for (int i = 0; i < s.values().size(); i++) {
            double v = Math.max(0.0, s.values().get(i));
            double sweep = -(v / total) * 360.0;
            g.setColor(DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]);
            g.fill(new Arc2D.Double(cx, cy, diam, diam, angle, sweep, Arc2D.PIE));
            angle += sweep;
        }
        if (hasLegend) {
            int legX = cx + diam + 24;
            int legY = Math.max(24, cy + 16);
            g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 13));
            for (int i = 0; i < s.values().size(); i++) {
                String lbl = i < s.categories().size() ? s.categories().get(i) : ("Item " + (i + 1));
                g.setColor(DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]);
                g.fillRect(legX, legY + i * 24, 12, 12);
                g.setColor(new Color(0x1E, 0x29, 0x3B));
                g.drawString(lbl, legX + 18, legY + i * 24 + 11);
            }
        }
    }

    private static void drawCategoryLabel(Graphics2D g, FontMetrics fm, String label, int centerX, int baseY) {
        g.setColor(new Color(0x33, 0x41, 0x55));
        int w = fm.stringWidth(label);
        g.drawString(label, centerX - w / 2, baseY);
    }

    private static double computeNiceAxisMax(double rawMax) {
        double exp = Math.floor(Math.log10(rawMax));
        double pow = Math.pow(10, exp);
        double frac = rawMax / pow;
        double niceFrac;
        if (frac <= 1.2) niceFrac = 1.2;
        else if (frac <= 1.5) niceFrac = 1.5;
        else if (frac <= 2.0) niceFrac = 2.0;
        else if (frac <= 3.0) niceFrac = 3.0;
        else if (frac <= 5.0) niceFrac = 5.0;
        else if (frac <= 6.0) niceFrac = 6.0;
        else if (frac <= 8.0) niceFrac = 8.0;
        else niceFrac = 10.0;
        double val = niceFrac * pow;
        return val == 10.0 ? 12.0 : val;
    }

    private static String extractChartTitle(Element root) {
        Element titleEl = findFirstLocalElement(root, "title");
        if (titleEl == null) return null;
        Element t = findFirstLocalElement(titleEl, "t");
        return t != null ? t.getTextContent() : null;
    }

    private static String extractFirstTextValue(Element el) {
        Element v = findFirstLocalElement(el, "v");
        if (v != null && v.getTextContent() != null && !v.getTextContent().isBlank()) return v.getTextContent();
        Element t = findFirstLocalElement(el, "t");
        return t != null ? t.getTextContent() : null;
    }

    private static Element findOdfChartElement(Element root) {
        NodeList all = root.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            if (all.item(i) instanceof Element el && "chart".equals(localName(el))) {
                // Skip <office:chart> wrapper and return the actual <chart:chart> element containing plot-area/class
                if (findDirectLocalElement(el, "plot-area") != null || getLocalAttr(el, "class") != null) {
                    return el;
                }
            }
        }
        return findFirstLocalElement(root, "chart");
    }

    private static Element findFirstLocalElement(Element root, String targetLocal) {
        NodeList all = root.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            if (all.item(i) instanceof Element el && targetLocal.equals(localName(el))) {
                return el;
            }
        }
        return null;
    }

    private static Element findDirectLocalElement(Element parent, String targetLocal) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            if (children.item(i) instanceof Element el && targetLocal.equals(localName(el))) {
                return el;
            }
        }
        return null;
    }

    private static String localName(Element el) {
        String ln = el.getLocalName();
        if (ln != null) return ln;
        String name = el.getNodeName();
        int idx = name.indexOf(':');
        return idx >= 0 ? name.substring(idx + 1) : name;
    }
}
