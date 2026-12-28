package com.code.acklet.converter.engine.doc;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.geom.AffineTransform;
import java.awt.geom.Ellipse2D;
import java.awt.geom.GeneralPath;
import java.awt.geom.Rectangle2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.InflaterInputStream;

/**
 * Pure-Java rasterizer for Windows Enhanced Metafile (EMF) images and Escher 0xF01A compressed EMF BLIPs.
 * Renders vector charts, diagrams, polygons, polylines, rectangles, ellipses, embedded DIBs, and text
 * into anti-aliased PNG images via {@link Graphics2D} without external native tools.
 */
public final class EmfRasterizer {

    private static final int EMR_HEADER = 0x01;
    private static final int EMR_POLYBEZIER = 0x02;
    private static final int EMR_POLYGON = 0x03;
    private static final int EMR_POLYLINE = 0x04;
    private static final int EMR_POLYBEZIERTO = 0x05;
    private static final int EMR_POLYLINETO = 0x06;
    private static final int EMR_POLYPOLYLINE = 0x07;
    private static final int EMR_POLYPOLYGON = 0x08;
    private static final int EMR_SETWINDOWEXTEX = 0x09;
    private static final int EMR_SETWINDOWORGEX = 0x0A;
    private static final int EMR_SETVIEWPORTEXTEX = 0x0B;
    private static final int EMR_SETVIEWPORTORGEX = 0x0C;
    private static final int EMR_EOF = 0x0E;
    private static final int EMR_SETMAPMODE = 0x11;
    private static final int EMR_SETBKMODE = 0x12;
    private static final int EMR_SETTEXTALIGN = 0x16; // Wait: standard MS-EMF: 0x14=ROP2? Check exact values!
    private static final int EMR_SETTEXTCOLOR = 0x18;
    private static final int EMR_SETBKCOLOR = 0x19;
    private static final int EMR_MOVETOEX = 0x1B;
    private static final int EMR_SAVEDC = 0x21;
    private static final int EMR_RESTOREDC = 0x22;
    private static final int EMR_SETWORLDTRANSFORM = 0x23;
    private static final int EMR_MODIFYWORLDTRANSFORM = 0x24;
    private static final int EMR_SELECTOBJECT = 0x25;
    private static final int EMR_CREATEPEN = 0x26;
    private static final int EMR_CREATEBRUSHINDIRECT = 0x27;
    private static final int EMR_DELETEOBJECT = 0x28;
    private static final int EMR_ELLIPSE = 0x2A;
    private static final int EMR_RECTANGLE = 0x2B;
    private static final int EMR_ROUNDRECT = 0x2C;
    private static final int EMR_LINETO = 0x36;
    private static final int EMR_BITBLT = 0x4C;
    private static final int EMR_STRETCHDIBITS = 0x51;
    private static final int EMR_EXTCREATEFONTINDIRECTW = 0x52;
    private static final int EMR_EXTTEXTOUTA = 0x53;
    private static final int EMR_EXTTEXTOUTW = 0x54;
    private static final int EMR_POLYBEZIER16 = 0x55;
    private static final int EMR_POLYGON16 = 0x56;
    private static final int EMR_POLYLINE16 = 0x57;
    private static final int EMR_POLYBEZIERTO16 = 0x58;
    private static final int EMR_POLYLINETO16 = 0x59;
    private static final int EMR_POLYPOLYLINE16 = 0x5A;
    private static final int EMR_POLYPOLYGON16 = 0x5B;
    private static final int EMR_EXTCREATEPEN = 0x5F;

    private EmfRasterizer() {}

    public static boolean isEmfPayload(byte[] bytes, String mimeHint) {
        if (bytes != null && bytes.length >= 44) {
            int recType = ByteBuffer.wrap(bytes, 0, 4).order(ByteOrder.LITTLE_ENDIAN).getInt();
            if (recType == EMR_HEADER
                    && bytes[40] == ' ' && bytes[41] == 'E' && bytes[42] == 'M' && bytes[43] == 'F') {
                return true;
            }
        }
        return mimeHint != null && mimeHint.toLowerCase(Locale.ROOT).contains("emf");
    }

    /**
     * Decompresses an Escher 0xF01A EMF BLIP payload (with optional 0x00 zlib compression flag).
     */
    public static byte[] extractEmfFromEscherBlip(byte[] escherPayload, int recInstance) {
        if (escherPayload == null || escherPayload.length < 50) return null;
        int uidBytes = (recInstance == 0x3D5 || recInstance == 0x217 || recInstance == 0x46B) ? 32 : 16;
        int metaOffset = uidBytes;
        if (metaOffset + 34 > escherPayload.length) return null;

        ByteBuffer meta = ByteBuffer.wrap(escherPayload, metaOffset, 34).slice().order(ByteOrder.LITTLE_ENDIAN);
        int cbUncompressed = meta.getInt(0);
        int cbSave = meta.getInt(28);
        int compression = escherPayload[metaOffset + 32] & 0xFF; // 0 = deflate/zlib, 254 = uncompressed
        int dataStart = metaOffset + 34;
        if (dataStart >= escherPayload.length) return null;
        int avail = Math.min(escherPayload.length - dataStart, cbSave > 0 ? cbSave : escherPayload.length - dataStart);

        byte[] raw;
        if (compression == 0x00) {
            try (InflaterInputStream iis = new InflaterInputStream(
                    new ByteArrayInputStream(escherPayload, dataStart, avail))) {
                raw = iis.readAllBytes();
            } catch (Exception e) {
                return null;
            }
        } else {
            raw = Arrays.copyOfRange(escherPayload, dataStart, dataStart + avail);
        }
        if (cbUncompressed > 0 && raw.length < 44) return null;
        return isEmfPayload(raw, "image/x-emf") ? raw : null;
    }

    /**
     * Reads rclFrame (0.01mm units) from EMR_HEADER and converts to PDF points [widthPt, heightPt], or null if invalid.
     */
    public static double[] extractDimensionsPt(byte[] emfBytes) {
        if (!isEmfPayload(emfBytes, null) || emfBytes.length < 40) return null;
        ByteBuffer hdr = ByteBuffer.wrap(emfBytes, 0, 40).order(ByteOrder.LITTLE_ENDIAN);
        int frameW = hdr.getInt(32) - hdr.getInt(24);
        int frameH = hdr.getInt(36) - hdr.getInt(28);
        if (frameW <= 0 || frameH <= 0) return null;
        double wPt = (frameW / 100.0) * (72.0 / 25.4);
        double hPt = (frameH / 100.0) * (72.0 / 25.4);
        return (wPt >= 4 && hPt >= 4) ? new double[]{wPt, hPt} : null;
    }

    public static byte[] rasterizeEmfToPng(byte[] emfBytes) {
        if (!isEmfPayload(emfBytes, "image/x-emf") || emfBytes.length < 64) return null;
        try {
            ByteBuffer bb = ByteBuffer.wrap(emfBytes).order(ByteOrder.LITTLE_ENDIAN);
            int bLeft = bb.getInt(8);
            int bTop = bb.getInt(12);
            int bRight = bb.getInt(16);
            int bBottom = bb.getInt(20);
            int fLeft = bb.getInt(24);
            int fTop = bb.getInt(28);
            int fRight = bb.getInt(32);
            int fBottom = bb.getInt(36);

            int hdrSize = bb.getInt(4);
            if (hdrSize < 64 || hdrSize > emfBytes.length) hdrSize = 88;

            double boundsW = Math.max(1.0, bRight - bLeft);
            double boundsH = Math.max(1.0, bBottom - bTop);
            double aspect = (fRight > fLeft && fBottom > fTop)
                    ? (double) (fRight - fLeft) / (double) (fBottom - fTop)
                    : boundsW / boundsH;
            aspect = Math.max(0.1, Math.min(10.0, aspect));

            int outW = Math.min(960, Math.max(480, (int) Math.round(Math.min(boundsW, 960))));
            if (fRight > fLeft) {
                double ptsW = ((fRight - fLeft) / 100.0) * (72.0 / 25.4);
                outW = Math.min(960, Math.max(420, (int) Math.round(ptsW * 2.0)));
            }
            int outH = Math.max(120, (int) Math.round(outW / aspect));
            if (outH > 1200) {
                outH = 1200;
                outW = Math.max(120, (int) Math.round(outH * aspect));
            }

            BufferedImage img = new BufferedImage(outW, outH, BufferedImage.TYPE_INT_ARGB);
            Graphics2D g = img.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, outW, outH);

            GdiContext ctx = new GdiContext(bLeft, bTop, boundsW, boundsH, outW, outH);
            int pos = 0;
            while (pos + 8 <= emfBytes.length) {
                int rType = bb.getInt(pos);
                int rSize = bb.getInt(pos + 4);
                if (rSize < 8 || pos + rSize > emfBytes.length) break;
                if (rType == EMR_EOF) break;
                executeRecord(g, ctx, bb, emfBytes, pos, rType, rSize);
                pos += rSize;
            }
            g.dispose();

            ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
            ImageIO.write(img, "png", pngOut);
            return pngOut.toByteArray();
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void executeRecord(
            Graphics2D g, GdiContext ctx, ByteBuffer bb, byte[] raw, int pos, int rType, int rSize
    ) {
        switch (rType) {
            case EMR_SETWINDOWORGEX -> {
                if (rSize >= 16) {
                    ctx.winOrgX = bb.getInt(pos + 8);
                    ctx.winOrgY = bb.getInt(pos + 12);
                }
            }
            case EMR_SETWINDOWEXTEX -> {
                if (rSize >= 16) {
                    int w = bb.getInt(pos + 8);
                    int h = bb.getInt(pos + 12);
                    if (w != 0 && h != 0) {
                        ctx.winExtX = w;
                        ctx.winExtY = h;
                    }
                }
            }
            case EMR_SETVIEWPORTORGEX -> {
                if (rSize >= 16) {
                    ctx.vpOrgX = bb.getInt(pos + 8);
                    ctx.vpOrgY = bb.getInt(pos + 12);
                }
            }
            case EMR_SETVIEWPORTEXTEX -> {
                if (rSize >= 16) {
                    int w = bb.getInt(pos + 8);
                    int h = bb.getInt(pos + 12);
                    if (w != 0 && h != 0) {
                        ctx.vpExtX = w;
                        ctx.vpExtY = h;
                    }
                }
            }
            case EMR_SAVEDC -> ctx.pushState();
            case EMR_RESTOREDC -> {
                int rel = rSize >= 12 ? bb.getInt(pos + 8) : -1;
                ctx.popState(rel);
            }
            case EMR_SETBKMODE -> {
                if (rSize >= 12) ctx.bkTransparent = (bb.getInt(pos + 8) == 1);
            }
            case EMR_SETTEXTCOLOR -> {
                if (rSize >= 12) ctx.textColor = readColorRef(bb.getInt(pos + 8));
            }
            case EMR_SETBKCOLOR -> {
                if (rSize >= 12) ctx.bkColor = readColorRef(bb.getInt(pos + 8));
            }
            case 0x14, 0x16 -> { // EMR_SETTEXTALIGN (0x16 in MS-EMF) / 0x14=ROP2 vs 0x16=TextAlign
                if (rType == 0x16 && rSize >= 12) {
                    ctx.textAlign = bb.getInt(pos + 8);
                }
            }
            case EMR_CREATEPEN -> {
                if (rSize >= 28) {
                    int ihPen = bb.getInt(pos + 8);
                    int style = bb.getInt(pos + 12);
                    int width = Math.max(1, bb.getInt(pos + 16));
                    Color c = readColorRef(bb.getInt(pos + 24));
                    ctx.objects.put(ihPen, new PenObj(style, width, c));
                }
            }
            case EMR_EXTCREATEPEN -> {
                if (rSize >= 52) {
                    int ihPen = bb.getInt(pos + 8);
                    int style = bb.getInt(pos + 28);
                    int width = Math.max(1, bb.getInt(pos + 32));
                    Color c = readColorRef(bb.getInt(pos + 40));
                    ctx.objects.put(ihPen, new PenObj(style, width, c));
                }
            }
            case EMR_CREATEBRUSHINDIRECT -> {
                if (rSize >= 24) {
                    int ihBrush = bb.getInt(pos + 8);
                    int style = bb.getInt(pos + 12);
                    Color c = readColorRef(bb.getInt(pos + 16));
                    ctx.objects.put(ihBrush, new BrushObj(style, c));
                }
            }
            case EMR_EXTCREATEFONTINDIRECTW -> {
                if (rSize >= 104) {
                    int ihFont = bb.getInt(pos + 8);
                    int lfHeight = bb.getInt(pos + 12);
                    int lfEscapement = bb.getInt(pos + 20);
                    int lfWeight = bb.getInt(pos + 28);
                    boolean italic = (raw[pos + 32] != 0);
                    StringBuilder face = new StringBuilder();
                    for (int k = 0; k < 32 && pos + 40 + k * 2 + 1 < pos + rSize; k++) {
                        char fc = (char) Short.toUnsignedInt(bb.getShort(pos + 40 + k * 2));
                        if (fc == 0) break;
                        face.append(fc);
                    }
                    ctx.objects.put(ihFont, new FontObj(lfHeight, lfWeight >= 600, italic, lfEscapement, face.toString()));
                }
            }
            case EMR_SELECTOBJECT -> {
                if (rSize >= 12) ctx.selectObject(bb.getInt(pos + 8));
            }
            case EMR_DELETEOBJECT -> {
                if (rSize >= 12) ctx.objects.remove(bb.getInt(pos + 8));
            }
            case EMR_MOVETOEX -> {
                if (rSize >= 16) {
                    ctx.curX = bb.getInt(pos + 8);
                    ctx.curY = bb.getInt(pos + 12);
                }
            }
            case EMR_LINETO -> {
                if (rSize >= 16) {
                    int x2 = bb.getInt(pos + 8);
                    int y2 = bb.getInt(pos + 12);
                    drawPoly(g, ctx, new double[]{ctx.curX, x2}, new double[]{ctx.curY, y2}, false, false);
                    ctx.curX = x2;
                    ctx.curY = y2;
                }
            }
            case EMR_RECTANGLE -> {
                if (rSize >= 24) {
                    int l = bb.getInt(pos + 8), t = bb.getInt(pos + 12), r = bb.getInt(pos + 16), b = bb.getInt(pos + 20);
                    Rectangle2D rect = ctx.mapRect(l, t, r, b);
                    fillAndStroke(g, ctx, rect);
                }
            }
            case EMR_ROUNDRECT -> {
                if (rSize >= 32) {
                    int l = bb.getInt(pos + 8), t = bb.getInt(pos + 12), r = bb.getInt(pos + 16), b = bb.getInt(pos + 20);
                    double rw = Math.abs(ctx.mapDx(bb.getInt(pos + 24)));
                    double rh = Math.abs(ctx.mapDy(bb.getInt(pos + 28)));
                    Rectangle2D rect = ctx.mapRect(l, t, r, b);
                    fillAndStroke(g, ctx, new RoundRectangle2D.Double(rect.getX(), rect.getY(), rect.getWidth(), rect.getHeight(), rw, rh));
                }
            }
            case EMR_ELLIPSE -> {
                if (rSize >= 24) {
                    int l = bb.getInt(pos + 8), t = bb.getInt(pos + 12), r = bb.getInt(pos + 16), b = bb.getInt(pos + 20);
                    Rectangle2D rect = ctx.mapRect(l, t, r, b);
                    fillAndStroke(g, ctx, new Ellipse2D.Double(rect.getX(), rect.getY(), rect.getWidth(), rect.getHeight()));
                }
            }
            case EMR_POLYGON, EMR_POLYLINE -> {
                if (rSize >= 28) {
                    int count = bb.getInt(pos + 24);
                    if (count > 0 && pos + 28 + count * 8 <= pos + rSize) {
                        double[] xs = new double[count];
                        double[] ys = new double[count];
                        for (int k = 0; k < count; k++) {
                            xs[k] = bb.getInt(pos + 28 + k * 8);
                            ys[k] = bb.getInt(pos + 32 + k * 8);
                        }
                        boolean filled = (rType == EMR_POLYGON);
                        drawPoly(g, ctx, xs, ys, filled, filled);
                    }
                }
            }
            case EMR_POLYGON16, EMR_POLYLINE16 -> {
                if (rSize >= 28) {
                    int count = bb.getInt(pos + 24);
                    if (count > 0 && pos + 28 + count * 4 <= pos + rSize) {
                        double[] xs = new double[count];
                        double[] ys = new double[count];
                        for (int k = 0; k < count; k++) {
                            xs[k] = bb.getShort(pos + 28 + k * 4);
                            ys[k] = bb.getShort(pos + 30 + k * 4);
                        }
                        boolean filled = (rType == EMR_POLYGON16);
                        drawPoly(g, ctx, xs, ys, filled, filled);
                    }
                }
            }
            case EMR_POLYPOLYGON, EMR_POLYPOLYGON16, EMR_POLYPOLYLINE, EMR_POLYPOLYLINE16 -> {
                boolean is16 = (rType == EMR_POLYPOLYGON16 || rType == EMR_POLYPOLYLINE16);
                boolean filled = (rType == EMR_POLYPOLYGON || rType == EMR_POLYPOLYGON16);
                if (rSize >= 32) {
                    int nPolys = bb.getInt(pos + 24);
                    int ptsOffset = pos + 32 + nPolys * 4;
                    if (nPolys > 0 && ptsOffset <= pos + rSize) {
                        GeneralPath gp = new GeneralPath(GeneralPath.WIND_EVEN_ODD);
                        int ptCursor = ptsOffset;
                        for (int p = 0; p < nPolys; p++) {
                            int cnt = bb.getInt(pos + 32 + p * 4);
                            int stride = is16 ? 4 : 8;
                            if (cnt <= 0 || ptCursor + cnt * stride > pos + rSize) break;
                            for (int k = 0; k < cnt; k++) {
                                double lx = is16 ? bb.getShort(ptCursor + k * 4) : bb.getInt(ptCursor + k * 8);
                                double ly = is16 ? bb.getShort(ptCursor + k * 4 + 2) : bb.getInt(ptCursor + k * 8 + 4);
                                double sx = ctx.mapX(lx);
                                double sy = ctx.mapY(ly);
                                if (k == 0) gp.moveTo(sx, sy);
                                else gp.lineTo(sx, sy);
                            }
                            if (filled) gp.closePath();
                            ptCursor += cnt * stride;
                        }
                        if (filled) fillAndStroke(g, ctx, gp);
                        else strokeShape(g, ctx, gp);
                    }
                }
            }
            case EMR_EXTTEXTOUTW, EMR_EXTTEXTOUTA -> {
                if (rSize >= 76) {
                    int refX = bb.getInt(pos + 36);
                    int refY = bb.getInt(pos + 40);
                    int nChars = bb.getInt(pos + 44);
                    int offString = bb.getInt(pos + 48);
                    boolean unicode = (rType == EMR_EXTTEXTOUTW);
                    if (nChars > 0 && offString >= 76 && pos + offString < pos + rSize) {
                        int byteLen = unicode ? Math.min(nChars * 2, (pos + rSize) - (pos + offString)) : Math.min(nChars, (pos + rSize) - (pos + offString));
                        String text = unicode
                                ? new String(raw, pos + offString, byteLen & ~1, StandardCharsets.UTF_16LE)
                                : new String(raw, pos + offString, byteLen, StandardCharsets.ISO_8859_1);
                        drawEmfText(g, ctx, text, refX, refY);
                    }
                }
            }
            case EMR_STRETCHDIBITS -> {
                if (rSize >= 80) {
                    int xDest = bb.getInt(pos + 24);
                    int yDest = bb.getInt(pos + 28);
                    int cxDest = bb.getInt(pos + 72);
                    int cyDest = bb.getInt(pos + 76);
                    int offBmi = bb.getInt(pos + 48);
                    int cbBmi = bb.getInt(pos + 52);
                    int offBits = bb.getInt(pos + 56);
                    int cbBits = bb.getInt(pos + 60);
                    if (cbBmi >= 40 && cbBits > 0 && pos + offBmi + cbBmi <= pos + rSize && pos + offBits + cbBits <= pos + rSize) {
                        byte[] dib = new byte[cbBmi + cbBits];
                        System.arraycopy(raw, pos + offBmi, dib, 0, cbBmi);
                        System.arraycopy(raw, pos + offBits, dib, cbBmi, cbBits);
                        StructuredDocument.ImageBlock ib = StructuredDocument.buildNormalizedImage(dib, "image/bmp", 0, 0, "center", "");
                        if (ib != null) {
                            try {
                                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(ib.imageBytes()));
                                if (bi != null) {
                                    Rectangle2D dst = ctx.mapRect(xDest, yDest, xDest + cxDest, yDest + cyDest);
                                    g.drawImage(bi, (int) dst.getX(), (int) dst.getY(),
                                            Math.max(1, (int) dst.getWidth()), Math.max(1, (int) dst.getHeight()), null);
                                }
                            } catch (Exception ignored) {}
                        }
                    }
                }
            }
            default -> {}
        }
    }

    private static void drawPoly(Graphics2D g, GdiContext ctx, double[] xs, double[] ys, boolean close, boolean fill) {
        if (xs.length < 2) return;
        GeneralPath gp = new GeneralPath();
        gp.moveTo(ctx.mapX(xs[0]), ctx.mapY(ys[0]));
        for (int i = 1; i < xs.length; i++) {
            gp.lineTo(ctx.mapX(xs[i]), ctx.mapY(ys[i]));
        }
        if (close) gp.closePath();
        if (fill) fillAndStroke(g, ctx, gp);
        else strokeShape(g, ctx, gp);
    }

    private static void fillAndStroke(Graphics2D g, GdiContext ctx, Shape shape) {
        if (ctx.brush != null && ctx.brush.style != 1 /* BS_NULL */) {
            g.setColor(ctx.brush.color);
            g.fill(shape);
        }
        strokeShape(g, ctx, shape);
    }

    private static void strokeShape(Graphics2D g, GdiContext ctx, Shape shape) {
        if (ctx.pen != null && (ctx.pen.style & 0x0F) != 5 /* PS_NULL */) {
            float strokeW = (float) Math.max(0.75, Math.min(8.0, Math.abs(ctx.mapDx(ctx.pen.width))));
            g.setColor(ctx.pen.color);
            g.setStroke(new BasicStroke(strokeW, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            g.draw(shape);
        }
    }

    private static void drawEmfText(Graphics2D g, GdiContext ctx, String text, int refX, int refY) {
        if (text == null || text.isEmpty()) return;
        FontObj fObj = ctx.font != null ? ctx.font : new FontObj(-14, false, false, 0, "Arial");
        double rawH = Math.abs(fObj.lfHeight);
        double pxSize = Math.max(8.0, Math.min(96.0, Math.abs(ctx.mapDy(rawH > 0 ? rawH : 14))));
        int style = (fObj.bold ? Font.BOLD : 0) | (fObj.italic ? Font.ITALIC : 0);
        String fam = (fObj.faceName != null && !fObj.faceName.isBlank()) ? fObj.faceName : Font.SANS_SERIF;
        Font font = new Font(fam, style, (int) Math.round(pxSize * 0.88));
        g.setFont(font);
        g.setColor(ctx.textColor != null ? ctx.textColor : Color.BLACK);

        FontMetrics fm = g.getFontMetrics();
        int textW = fm.stringWidth(text);
        double sx = ctx.mapX(refX);
        double sy = ctx.mapY(refY);

        int hAlign = ctx.textAlign & 0x06;
        if (hAlign == 0x06) { // TA_CENTER
            sx -= textW / 2.0;
        } else if (hAlign == 0x02) { // TA_RIGHT
            sx -= textW;
        }
        int vAlign = ctx.textAlign & 0x18;
        if (vAlign == 0x00) { // TA_TOP
            sy += fm.getAscent();
        } else if (vAlign == 0x08) { // TA_BOTTOM
            sy -= fm.getDescent();
        }

        if (fObj.escapement != 0) {
            AffineTransform prev = g.getTransform();
            g.rotate(Math.toRadians(-fObj.escapement / 10.0), sx, sy);
            g.drawString(text, (float) sx, (float) sy);
            g.setTransform(prev);
        } else {
            g.drawString(text, (float) sx, (float) sy);
        }
    }

    private static Color readColorRef(int colorRef) {
        int r = colorRef & 0xFF;
        int g = (colorRef >> 8) & 0xFF;
        int b = (colorRef >> 16) & 0xFF;
        return new Color(r, g, b);
    }

    private record PenObj(int style, int width, Color color) {}
    private record BrushObj(int style, Color color) {}
    private record FontObj(int lfHeight, boolean bold, boolean italic, int escapement, String faceName) {}

    private static final class GdiContext {
        final double boundsX;
        final double boundsY;
        final double boundsW;
        final double boundsH;
        final int outW;
        final int outH;
        double winOrgX;
        double winOrgY;
        double winExtX;
        double winExtY;
        double vpOrgX;
        double vpOrgY;
        double vpExtX;
        double vpExtY;
        int curX;
        int curY;
        boolean bkTransparent = true;
        Color textColor = Color.BLACK;
        Color bkColor = Color.WHITE;
        int textAlign;
        PenObj pen = new PenObj(0, 1, Color.BLACK);
        BrushObj brush = new BrushObj(0, Color.WHITE);
        FontObj font = new FontObj(-14, false, false, 0, Font.SANS_SERIF);
        final Map<Integer, Object> objects = new HashMap<>();
        final Deque<SavedState> stack = new ArrayDeque<>();

        GdiContext(double bx, double by, double bw, double bh, int outW, int outH) {
            this.boundsX = bx;
            this.boundsY = by;
            this.boundsW = bw;
            this.boundsH = bh;
            this.outW = outW;
            this.outH = outH;
            this.winOrgX = bx;
            this.winOrgY = by;
            this.winExtX = bw;
            this.winExtY = bh;
            this.vpOrgX = bx;
            this.vpOrgY = by;
            this.vpExtX = bw;
            this.vpExtY = bh;
        }

        double mapX(double x) {
            double devX = ((x - winOrgX) / (winExtX != 0 ? winExtX : 1.0)) * vpExtX + vpOrgX;
            return ((devX - boundsX) / boundsW) * (outW - 12.0) + 6.0;
        }

        double mapY(double y) {
            double devY = ((y - winOrgY) / (winExtY != 0 ? winExtY : 1.0)) * vpExtY + vpOrgY;
            return ((devY - boundsY) / boundsH) * (outH - 12.0) + 6.0;
        }

        double mapDx(double dx) {
            double devDx = (dx / (winExtX != 0 ? winExtX : 1.0)) * vpExtX;
            return (devDx / boundsW) * (outW - 12.0);
        }

        double mapDy(double dy) {
            double devDy = (dy / (winExtY != 0 ? winExtY : 1.0)) * vpExtY;
            return (devDy / boundsH) * (outH - 12.0);
        }

        Rectangle2D mapRect(double l, double t, double r, double b) {
            double x1 = mapX(l), y1 = mapY(t), x2 = mapX(r), y2 = mapY(b);
            return new Rectangle2D.Double(Math.min(x1, x2), Math.min(y1, y2), Math.max(1.0, Math.abs(x2 - x1)), Math.max(1.0, Math.abs(y2 - y1)));
        }

        void selectObject(int handle) {
            if ((handle & 0x80000000) != 0) {
                int stock = handle & 0x7FFFFFFF;
                switch (stock) {
                    case 0 -> brush = new BrushObj(0, Color.WHITE);      // WHITE_BRUSH
                    case 1 -> brush = new BrushObj(0, new Color(192, 192, 192)); // LTGRAY_BRUSH
                    case 2 -> brush = new BrushObj(0, new Color(128, 128, 128)); // GRAY_BRUSH
                    case 3 -> brush = new BrushObj(0, new Color(64, 64, 64));    // DKGRAY_BRUSH
                    case 4 -> brush = new BrushObj(0, Color.BLACK);      // BLACK_BRUSH
                    case 5 -> brush = new BrushObj(1, Color.WHITE);      // NULL_BRUSH
                    case 6 -> pen = new PenObj(0, 1, Color.WHITE);       // WHITE_PEN
                    case 7 -> pen = new PenObj(0, 1, Color.BLACK);       // BLACK_PEN
                    case 8 -> pen = new PenObj(5, 0, Color.BLACK);       // NULL_PEN
                    default -> {}
                }
                return;
            }
            Object obj = objects.get(handle);
            if (obj instanceof PenObj p) pen = p;
            else if (obj instanceof BrushObj b) brush = b;
            else if (obj instanceof FontObj f) font = f;
        }

        void pushState() {
            stack.push(new SavedState(pen, brush, font, textColor, bkColor, textAlign, bkTransparent, curX, curY));
        }

        void popState(int rel) {
            int count = rel < 0 ? -rel : 1;
            for (int i = 0; i < count && !stack.isEmpty(); i++) {
                SavedState s = stack.pop();
                pen = s.pen;
                brush = s.brush;
                font = s.font;
                textColor = s.textColor;
                bkColor = s.bkColor;
                textAlign = s.textAlign;
                bkTransparent = s.bkTransparent;
                curX = s.curX;
                curY = s.curY;
            }
        }

        private record SavedState(PenObj pen, BrushObj brush, FontObj font, Color textColor, Color bkColor,
                                  int textAlign, boolean bkTransparent, int curX, int curY) {}
    }
}
