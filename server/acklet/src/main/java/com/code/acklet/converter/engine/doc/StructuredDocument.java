package com.code.acklet.converter.engine.doc;

import org.apache.batik.transcoder.TranscoderInput;
import org.apache.batik.transcoder.TranscoderOutput;
import org.apache.batik.transcoder.image.PNGTranscoder;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;

/**
 * Canonical intermediate document model shared across all Acklet document adapters and renderers.
 * Captures metadata, headings, rich inline styling, hyperlinks, lists, blockquotes,
 * code blocks, aligned tables, horizontal rules, page breaks, and normalized images.
 */
public final class StructuredDocument {

    public static final float BASE_FONT_SIZE = 11.0f;

    public record Metadata(String title, String author, String language) {
        public static final Metadata EMPTY = new Metadata(null, null, "en");
    }

    public record StyledRun(
            String text,
            boolean bold,
            boolean italic,
            boolean underline,
            boolean strikethrough,
            boolean code,
            String linkUrl,
            float fontSizePt,
            String colorHex,
            String fontFamily,
            String highlightHex
    ) {
        public StyledRun(String text, boolean bold, boolean italic, boolean underline,
                         boolean strikethrough, boolean code, String linkUrl, float fontSizePt, String colorHex) {
            this(text, bold, italic, underline, strikethrough, code, linkUrl, fontSizePt, colorHex, null, null);
        }

        public StyledRun(String text, boolean bold, boolean italic, boolean underline,
                         boolean strikethrough, boolean code, String linkUrl, float fontSizePt) {
            this(text, bold, italic, underline, strikethrough, code, linkUrl, fontSizePt, null, null, null);
        }

        public StyledRun(String text, boolean bold, boolean italic, boolean underline, float fontSizePt) {
            this(text, bold, italic, underline, false, false, null, fontSizePt, null, null, null);
        }
    }

    public sealed interface DocBlock permits ParagraphBlock, CodeBlock, TableBlock, ImageBlock, HorizontalRuleBlock {}

    public record ParagraphBlock(
            List<StyledRun> runs,
            int headingLevel,
            boolean isListItem,
            boolean orderedList,
            int listIndex,
            int listDepth,
            String align,
            boolean blockquote,
            boolean pageBreakBefore
    ) implements DocBlock {
        public ParagraphBlock(List<StyledRun> runs, int headingLevel, boolean isListItem, String align, boolean pageBreakBefore) {
            this(runs, headingLevel, isListItem, false, 0, 0, align != null ? align : "left", false, pageBreakBefore);
        }

        public String plainText() {
            if (runs == null || runs.isEmpty()) return "";
            StringBuilder sb = new StringBuilder();
            for (StyledRun r : runs) {
                if (r.text() != null) sb.append(r.text());
            }
            return sb.toString();
        }
    }

    public record CodeBlock(String code, String language) implements DocBlock {}

    public record TableCell(List<StyledRun> runs, String align, String bgColorHex) {
        public TableCell(String text) {
            this(List.of(new StyledRun(text != null ? text : "", false, false, false, BASE_FONT_SIZE)), "left", null);
        }

        public String plainText() {
            if (runs == null || runs.isEmpty()) return "";
            StringBuilder sb = new StringBuilder();
            for (StyledRun r : runs) {
                if (r.text() != null) sb.append(r.text());
            }
            return sb.toString().trim();
        }
    }

    public record TableBlock(
            List<List<String>> rows,
            List<String> alignments,
            boolean hasHeaderRow,
            List<List<TableCell>> richRows,
            List<Double> colWidthFractions
    ) implements DocBlock {
        public TableBlock(List<List<String>> rows, List<String> alignments, boolean hasHeaderRow) {
            this(rows, alignments, hasHeaderRow, null, List.of());
        }

        public TableBlock(List<List<String>> rows) {
            this(rows, List.of(), true, null, List.of());
        }

        public List<TableCell> resolveRowCells(int rIdx, int colCount) {
            List<TableCell> out = new ArrayList<>(colCount);
            List<TableCell> rr = (richRows != null && rIdx < richRows.size()) ? richRows.get(rIdx) : null;
            List<String> plainRow = (rows != null && rIdx < rows.size()) ? rows.get(rIdx) : List.of();
            boolean isHdr = rIdx == 0 && hasHeaderRow;
            for (int c = 0; c < colCount; c++) {
                if (rr != null && c < rr.size() && rr.get(c) != null) {
                    out.add(rr.get(c));
                } else {
                    String txt = c < plainRow.size() && plainRow.get(c) != null ? plainRow.get(c) : "";
                    String align = (alignments != null && c < alignments.size() && alignments.get(c) != null) ? alignments.get(c) : "left";
                    List<StyledRun> cellRuns = txt.isEmpty()
                            ? List.of()
                            : List.of(new StyledRun(txt, isHdr, false, false, 10.0f));
                    out.add(new TableCell(cellRuns, align, isHdr ? "F1F5F9" : null));
                }
            }
            return out;
        }

        public double[] resolveColWidthFractions(int colCount) {
            double[] w = new double[Math.max(1, colCount)];
            if (colWidthFractions != null && colWidthFractions.size() == colCount) {
                double sum = 0;
                for (int i = 0; i < colCount; i++) {
                    double v = colWidthFractions.get(i) != null ? Math.max(0.05, colWidthFractions.get(i)) : 0;
                    w[i] = v;
                    sum += v;
                }
                if (sum > 0) {
                    for (int i = 0; i < colCount; i++) w[i] /= sum;
                    return w;
                }
            }
            java.util.Arrays.fill(w, 1.0 / w.length);
            return w;
        }
    }

    public record ImageBlock(byte[] imageBytes, String mimeType, double widthPt, double heightPt, String align, String altText) implements DocBlock {
        public ImageBlock(byte[] imageBytes, String mimeType, double widthPt, double heightPt, String align) {
            this(imageBytes, mimeType, widthPt, heightPt, align, "Embedded document image");
        }
    }

    public record HorizontalRuleBlock() implements DocBlock {}

    private final Metadata metadata;
    private final List<DocBlock> blocks;

    public StructuredDocument(Metadata metadata, List<DocBlock> blocks) {
        this.metadata = metadata != null ? metadata : Metadata.EMPTY;
        this.blocks = blocks != null ? new ArrayList<>(blocks) : new ArrayList<>();
    }

    public Metadata metadata() {
        return metadata;
    }

    public List<DocBlock> blocks() {
        return blocks;
    }

    public boolean hasContent() {
        for (DocBlock b : blocks) {
            if (b instanceof ParagraphBlock pb && !pb.plainText().isBlank()) return true;
            if (b instanceof CodeBlock cb && cb.code() != null && !cb.code().isBlank()) return true;
            if (b instanceof TableBlock tb && !tb.rows().isEmpty()) return true;
            if (b instanceof ImageBlock) return true;
        }
        return false;
    }

    public boolean hasImages() {
        return blocks.stream().anyMatch(ImageBlock.class::isInstance);
    }

    public static float defaultFontSizeForHeading(int level) {
        return switch (level) {
            case 1 -> 17.5f;
            case 2 -> 14.5f;
            case 3 -> 12.5f;
            case 4, 5, 6 -> 11.5f;
            default -> BASE_FONT_SIZE;
        };
    }

    /**
     * Decodes, validates, and normalizes raw image bytes (preserving PNG/JPEG, synthesizing headers for raw DIB,
     * rasterizing vector SVG via Apache Batik, or transcoding BMP/GIF/TIFF/WebP to PNG).
     */
    public static ImageBlock buildNormalizedImage(byte[] rawBytes, String mimeHint, double widthPt, double heightPt, String align, String altText) {
        if (rawBytes == null || rawBytes.length < 12) return null;
        try {
            byte[] workingBytes = rawBytes;
            BufferedImage bi = ImageIO.read(new ByteArrayInputStream(workingBytes));

            if (bi == null && isRawDibHeader(workingBytes)) {
                byte[] bmpBytes = wrapDibWithBmpHeader(workingBytes);
                if (bmpBytes != null) {
                    bi = ImageIO.read(new ByteArrayInputStream(bmpBytes));
                    if (bi != null) {
                        workingBytes = bmpBytes;
                    }
                }
            }

            if (bi == null && isSvgPayload(workingBytes, mimeHint)) {
                byte[] svgPng = transcodeSvgToPng(workingBytes);
                if (svgPng != null && svgPng.length > 16) {
                    bi = ImageIO.read(new ByteArrayInputStream(svgPng));
                    if (bi != null) {
                        workingBytes = svgPng;
                    }
                }
            }

            if (bi == null && EmfRasterizer.isEmfPayload(workingBytes, mimeHint)) {
                byte[] emfPng = EmfRasterizer.rasterizeEmfToPng(workingBytes);
                if (emfPng != null && emfPng.length > 16) {
                    bi = ImageIO.read(new ByteArrayInputStream(emfPng));
                    if (bi != null) {
                        if (widthPt <= 0 || heightPt <= 0) {
                            double[] emfDims = EmfRasterizer.extractDimensionsPt(workingBytes);
                            if (emfDims != null) {
                                widthPt = emfDims[0];
                                heightPt = emfDims[1];
                            }
                        }
                        workingBytes = emfPng;
                    }
                }
            }

            if (bi == null || bi.getWidth() < 2 || bi.getHeight() < 2) {
                return null;
            }
            double w = widthPt > 0 ? widthPt : bi.getWidth() * 0.75;
            double h = heightPt > 0 ? heightPt : bi.getHeight() * 0.75;
            boolean isJpeg = workingBytes.length >= 2 && (workingBytes[0] & 0xFF) == 0xFF && (workingBytes[1] & 0xFF) == 0xD8;
            boolean isPng = workingBytes.length >= 2 && (workingBytes[0] & 0xFF) == 0x89 && workingBytes[1] == 0x50;
            String mime = mimeHint;
            byte[] finalBytes = workingBytes;
            if (isJpeg) {
                mime = "image/jpeg";
            } else if (isPng) {
                mime = "image/png";
            } else {
                ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
                ImageIO.write(bi, "png", pngOut);
                finalBytes = pngOut.toByteArray();
                mime = "image/png";
            }
            return new ImageBlock(
                    finalBytes,
                    mime,
                    w,
                    h,
                    align != null ? align : "center",
                    altText != null && !altText.isBlank() ? altText : "Embedded document image"
            );
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean isRawDibHeader(byte[] bytes) {
        if (bytes.length <= 40) return false;
        return (bytes[0] & 0xFF) == 0x28 && bytes[1] == 0 && bytes[2] == 0 && bytes[3] == 0;
    }

    private static byte[] wrapDibWithBmpHeader(byte[] dib) {
        if (dib.length <= 40) return null;
        ByteBuffer hdr = ByteBuffer.wrap(dib, 0, 40).order(ByteOrder.LITTLE_ENDIAN);
        int headerSize = hdr.getInt(0);
        int width = hdr.getInt(4);
        int height = Math.abs(hdr.getInt(8));
        int planes = Short.toUnsignedInt(hdr.getShort(12));
        int bpp = Short.toUnsignedInt(hdr.getShort(14));
        int compression = hdr.getInt(16);
        int clrUsed = hdr.getInt(32);
        if (headerSize != 40 || planes != 1 || width < 2 || width > 16384 || height < 2 || height > 16384) {
            return null;
        }
        int paletteColors = clrUsed > 0 ? clrUsed : (bpp > 0 && bpp <= 8 ? (1 << bpp) : 0);
        int maskBytes = (compression == 3 && bpp > 8) ? 12 : 0;
        int pixelOffset = 14 + headerSize + paletteColors * 4 + maskBytes;
        if (pixelOffset >= 14 + dib.length) {
            pixelOffset = 14 + headerSize;
        }
        byte[] bmp = new byte[14 + dib.length];
        bmp[0] = 'B';
        bmp[1] = 'M';
        ByteBuffer.wrap(bmp, 2, 12).order(ByteOrder.LITTLE_ENDIAN)
                .putInt(bmp.length)
                .putInt(0)
                .putInt(pixelOffset);
        System.arraycopy(dib, 0, bmp, 14, dib.length);
        return bmp;
    }

    private static boolean isSvgPayload(byte[] bytes, String mimeHint) {
        if (mimeHint != null && mimeHint.toLowerCase(Locale.ROOT).contains("svg")) {
            return true;
        }
        int probeLen = Math.min(bytes.length, 512);
        String prefix = new String(bytes, 0, probeLen, StandardCharsets.UTF_8).trim().toLowerCase(Locale.ROOT);
        return prefix.startsWith("<svg") || (prefix.startsWith("<?xml") && prefix.contains("<svg"));
    }

    private static byte[] transcodeSvgToPng(byte[] svgBytes) {
        try {
            String raw = new String(svgBytes, StandardCharsets.UTF_8);
            String lower = raw.toLowerCase(Locale.ROOT);
            if (lower.contains("<!entity") || lower.contains("<!doctype")) {
                return null;
            }
            PNGTranscoder transcoder = new PNGTranscoder();
            ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
            transcoder.transcode(new TranscoderInput(new ByteArrayInputStream(svgBytes)), new TranscoderOutput(pngOut));
            return pngOut.toByteArray();
        } catch (Exception ignored) {
            return null;
        }
    }

    public static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception ignored) {
            return String.valueOf(java.util.Arrays.hashCode(bytes));
        }
    }

    public static String normalizeHex6(String hex) {
        if (hex == null || hex.isBlank()) return null;
        String clean = hex.startsWith("#") ? hex.substring(1).trim() : hex.trim();
        return clean.matches("[0-9A-Fa-f]{6}") ? clean.toUpperCase(Locale.ROOT) : null;
    }

    public static String sanitizeFontFamily(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String clean = raw.replace("\"", "").replace("'", "").trim();
        int comma = clean.indexOf(',');
        int semi = clean.indexOf(';');
        int cut = (comma > 0 && semi > 0) ? Math.min(comma, semi) : Math.max(comma, semi);
        if (cut > 0) clean = clean.substring(0, cut).trim();
        clean = clean.replaceAll("[^a-zA-Z0-9 _.-]", "").trim();
        return clean.isEmpty() ? null : clean;
    }

    public static boolean isSerifFont(String fontFamily) {
        if (fontFamily == null) return false;
        String lower = fontFamily.toLowerCase(Locale.ROOT);
        return lower.contains("times") || lower.contains("serif") || lower.contains("georgia")
                || lower.contains("garamond") || lower.contains("cambria") || lower.contains("palatino")
                || lower.contains("baskerville") || lower.contains("book antiqua") || lower.contains("charter");
    }

    public static boolean isMonospaceFont(String fontFamily) {
        if (fontFamily == null) return false;
        String lower = fontFamily.toLowerCase(Locale.ROOT);
        return lower.contains("mono") || lower.contains("courier") || lower.contains("consolas")
                || lower.contains("menlo") || lower.contains("monaco") || lower.contains("fira code")
                || lower.contains("jetbrains");
    }
}
