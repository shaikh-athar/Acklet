package com.code.acklet.vision;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifIFD0Directory;
import org.apache.batik.transcoder.TranscoderInput;
import org.apache.batik.transcoder.TranscoderOutput;
import org.apache.batik.transcoder.image.PNGTranscoder;
import org.opencv.core.CvType;
import org.opencv.core.Mat;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.color.ColorSpace;
import java.awt.color.ICC_ColorSpace;
import java.awt.color.ICC_Profile;
import java.awt.geom.AffineTransform;
import java.awt.image.AffineTransformOp;
import java.awt.image.BufferedImage;
import java.awt.image.ColorConvertOp;
import java.awt.image.DataBufferByte;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.zip.CRC32;
import java.util.zip.Deflater;

public final class ImageIoHelper {

    public record ImageMetadataPayload(
            byte[] exifApp1Payload, // Raw EXIF bytes starting with "Exif\0\0" (orientation already normalized to 1)
            byte[] iccProfileBytes  // Raw ICC profile bytes (no APP2 header)
    ) {
        public boolean hasAny() {
            return (exifApp1Payload != null && exifApp1Payload.length > 0)
                    || (iccProfileBytes != null && iccProfileBytes.length > 0);
        }
    }

    public record DecodedImage(
            BufferedImage image,
            String format,
            int width,
            int height,
            ICC_Profile iccProfile,
            boolean hadExifOrientation
    ) {}

    private static final Set<String> HEIC_BRANDS = Set.of(
            "heic", "heix", "hevc", "hevx", "mif1", "msf1", "heif"
    );
    private static final Set<String> AVIF_BRANDS = Set.of("avif", "avis");

    private ImageIoHelper() {}

    /**
     * Validates image format strictly from magic bytes for extended watermark-remover formats
     * (JPG, PNG, WebP, HEIC, AVIF, GIF, BMP, TIFF, SVG).
     */
    public static String detectExtendedFormatByMagicBytes(byte[] bytes) {
        if (bytes == null || bytes.length < 12) {
            throw new IllegalArgumentException("File is empty or too small to be a valid image.");
        }
        // Standard raster formats
        if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
            return "png";
        }
        if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return "webp";
        }
        // GIF87a / GIF89a
        if (bytes[0] == 'G' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == '8'
                && (bytes[4] == '7' || bytes[4] == '9') && bytes[5] == 'a') {
            return "gif";
        }
        // BMP (BM)
        if (bytes[0] == 'B' && bytes[1] == 'M') {
            return "bmp";
        }
        // TIFF (little-endian II*\0 or big-endian MM\0*)
        if ((bytes[0] == 'I' && bytes[1] == 'I' && bytes[2] == 0x2A && bytes[3] == 0x00)
                || (bytes[0] == 'M' && bytes[1] == 'M' && bytes[2] == 0x00 && bytes[3] == 0x2A)) {
            return "tiff";
        }
        // ISO BMFF (HEIC / AVIF): ftyp<brand>
        if (bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p') {
            String majorBrand = new String(bytes, 8, 4, StandardCharsets.US_ASCII).toLowerCase();
            if (HEIC_BRANDS.contains(majorBrand)) return "heic";
            if (AVIF_BRANDS.contains(majorBrand)) return "avif";
            // Inspect compatible brands inside ftyp box
            int boxSize = Math.min(bytes.length, 64);
            for (int off = 16; off + 4 <= boxSize; off += 4) {
                String brand = new String(bytes, off, 4, StandardCharsets.US_ASCII).toLowerCase();
                if (HEIC_BRANDS.contains(brand)) return "heic";
                if (AVIF_BRANDS.contains(brand)) return "avif";
            }
        }
        // SVG XML text payload
        String head = new String(bytes, 0, Math.min(bytes.length, 512), StandardCharsets.UTF_8)
                .replaceFirst("^\uFEFF", "")
                .trim()
                .toLowerCase();
        if (head.startsWith("<svg") || ((head.startsWith("<?xml") || head.startsWith("<!doctype svg")) && head.contains("<svg"))) {
            return "svg";
        }
        throw new IllegalArgumentException(
                "Unsupported file content. Allowed formats: JPG, PNG, WebP, HEIC, AVIF, GIF, BMP, TIFF, and SVG."
        );
    }

    /**
     * Validates image format strictly from magic bytes (never from filename extension).
     */
    public static String detectFormatByMagicBytes(byte[] bytes) {
        if (bytes == null || bytes.length < 12) {
            throw new IllegalArgumentException("File is empty or too small to be a valid image.");
        }
        // JPEG: FF D8 FF
        if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
            return "png";
        }
        // WebP: RIFF....WEBP
        if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return "webp";
        }
        throw new IllegalArgumentException("Unsupported file content. Only JPG, PNG, and WebP images are allowed.");
    }

    /**
     * Extended decoder supporting JPG, PNG, WebP, HEIC, AVIF, GIF, BMP, TIFF, and SVG.
     */
    public static DecodedImage readAndNormalizeExtended(byte[] bytes, VisionProperties props) throws IOException {
        if (bytes.length > props.getMaxFileSizeBytes()) {
            throw new IllegalArgumentException("Image exceeds maximum file size of "
                    + (props.getMaxFileSizeBytes() / (1024 * 1024)) + " MB.");
        }
        String format = detectExtendedFormatByMagicBytes(bytes);
        if ("jpg".equals(format) || "png".equals(format) || "webp".equals(format)) {
            return readAndNormalize(bytes, props);
        }

        BufferedImage raw;
        if ("svg".equals(format)) {
            raw = decodeSvgBytes(bytes, props);
        } else if ("gif".equals(format) || "bmp".equals(format) || "tiff".equals(format)) {
            raw = decodeViaImageIoOrCli(bytes, format, props);
        } else {
            // HEIC / AVIF
            raw = decodeViaCliTools(bytes, format);
            if (raw == null) {
                raw = decodeViaImageIoOrCli(bytes, format, props);
            }
        }

        if (raw == null || raw.getWidth() <= 0 || raw.getHeight() <= 0) {
            throw new IllegalArgumentException("Could not decode " + format.toUpperCase() + " image.");
        }

        ICC_Profile iccProfile = null;
        ColorSpace cs = raw.getColorModel().getColorSpace();
        if (cs instanceof ICC_ColorSpace iccCs) {
            iccProfile = iccCs.getProfile();
        }

        int orientation = "svg".equals(format) ? 1 : readExifOrientation(bytes);
        BufferedImage oriented = applyExifOrientation(raw, orientation);
        validateDimensions(oriented.getWidth(), oriented.getHeight(), props);

        return new DecodedImage(
                oriented,
                format,
                oriented.getWidth(),
                oriented.getHeight(),
                iccProfile,
                orientation > 1
        );
    }

    private static BufferedImage decodeViaImageIoOrCli(byte[] bytes, String format, VisionProperties props) throws IOException {
        try (ImageInputStream iis = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(iis);
            if (readers.hasNext()) {
                ImageReader reader = readers.next();
                try {
                    reader.setInput(iis, true, true);
                    int w = reader.getWidth(0);
                    int h = reader.getHeight(0);
                    validateDimensions(w, h, props);
                    BufferedImage img = reader.read(0);
                    if (img != null && img.getWidth() > 0 && img.getHeight() > 0) {
                        return img;
                    }
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException ignored) {
            // Fall through to system CLI decoder if Java ImageIO lacks plugin support
        }
        return decodeViaCliTools(bytes, format);
    }

    private static BufferedImage decodeSvgBytes(byte[] bytes, VisionProperties props) throws IOException {
        String rawText = new String(bytes, StandardCharsets.UTF_8);
        if (rawText.contains("<!ENTITY") || rawText.contains("<!DOCTYPE") && rawText.contains("SYSTEM")) {
            throw new IllegalArgumentException("External XML entities are not allowed in SVG files.");
        }
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PNGTranscoder transcoder = new PNGTranscoder();
            float maxSide = Math.min(2048f, (float) props.getMaxDimensionPx());
            transcoder.addTranscodingHint(PNGTranscoder.KEY_MAX_WIDTH, maxSide);
            transcoder.addTranscodingHint(PNGTranscoder.KEY_MAX_HEIGHT, maxSide);
            transcoder.transcode(new TranscoderInput(new ByteArrayInputStream(bytes)), new TranscoderOutput(baos));
            return ImageIO.read(new ByteArrayInputStream(baos.toByteArray()));
        } catch (Exception e) {
            throw new IllegalArgumentException("Failed to rasterize SVG image: " + e.getMessage(), e);
        }
    }

    private static BufferedImage decodeViaCliTools(byte[] bytes, String ext) {
        Path tmpIn = null;
        Path tmpPng = null;
        try {
            tmpIn = Files.createTempFile("acklet-wm-in-", "." + ext);
            tmpPng = Files.createTempFile("acklet-wm-dec-", ".png");
            Files.write(tmpIn, bytes);
            String srcStr = tmpIn.toAbsolutePath().toString();
            String dstStr = tmpPng.toAbsolutePath().toString();
            String homeFfmpeg = Path.of(System.getProperty("user.home", ""), ".local", "bin", "ffmpeg").toString();

            List<List<String>> candidates = List.of(
                    List.of("/usr/bin/sips", "-s", "format", "png", srcStr, "--out", dstStr),
                    List.of("ffmpeg", "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of(homeFfmpeg, "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of("/opt/homebrew/bin/ffmpeg", "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of("/usr/local/bin/ffmpeg", "-y", "-loglevel", "error", "-i", srcStr, dstStr),
                    List.of("heif-convert", srcStr, dstStr),
                    List.of("/opt/homebrew/bin/heif-convert", srcStr, dstStr),
                    List.of("magick", srcStr, dstStr)
            );

            for (List<String> cmd : candidates) {
                if (runCliDecoder(cmd) && Files.exists(tmpPng) && Files.size(tmpPng) > 0) {
                    BufferedImage img = ImageIO.read(tmpPng.toFile());
                    if (img != null && img.getWidth() > 0 && img.getHeight() > 0) {
                        return img;
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall through to caller validation error
        } finally {
            if (tmpIn != null) try { Files.deleteIfExists(tmpIn); } catch (IOException ignored) {}
            if (tmpPng != null) try { Files.deleteIfExists(tmpPng); } catch (IOException ignored) {}
        }
        return null;
    }

    private static boolean runCliDecoder(List<String> command) {
        try {
            ProcessBuilder pb = new ProcessBuilder(command);
            pb.redirectErrorStream(true);
            Process p = pb.start();
            p.getInputStream().readAllBytes();
            boolean finished = p.waitFor(20, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                return false;
            }
            return p.exitValue() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Reads, validates dimensions before full decode, fixes EXIF orientation, and keeps ICC profile.
     */
    public static DecodedImage readAndNormalize(byte[] bytes, VisionProperties props) throws IOException {
        if (bytes.length > props.getMaxFileSizeBytes()) {
            throw new IllegalArgumentException("Image exceeds maximum file size of "
                    + (props.getMaxFileSizeBytes() / (1024 * 1024)) + " MB.");
        }
        String format = detectFormatByMagicBytes(bytes);

        int rawWidth;
        int rawHeight;
        BufferedImage raw;
        try (ImageInputStream iis = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(iis);
            if (!readers.hasNext()) {
                throw new IllegalArgumentException("No image decoder available for " + format.toUpperCase());
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(iis, true, true);
                rawWidth = reader.getWidth(0);
                rawHeight = reader.getHeight(0);
                validateDimensions(rawWidth, rawHeight, props);
                raw = reader.read(0);
            } finally {
                reader.dispose();
            }
        }

        if (raw == null) {
            throw new IllegalArgumentException("Could not decode image pixels.");
        }

        ICC_Profile iccProfile = null;
        ColorSpace cs = raw.getColorModel().getColorSpace();
        if (cs instanceof ICC_ColorSpace iccCs) {
            iccProfile = iccCs.getProfile();
        }

        int orientation = readExifOrientation(bytes);
        BufferedImage oriented = applyExifOrientation(raw, orientation);
        validateDimensions(oriented.getWidth(), oriented.getHeight(), props);

        return new DecodedImage(
                oriented,
                format,
                oriented.getWidth(),
                oriented.getHeight(),
                iccProfile,
                orientation > 1
        );
    }

    private static void validateDimensions(int w, int h, VisionProperties props) {
        if (w <= 0 || h <= 0) {
            throw new IllegalArgumentException("Invalid image dimensions.");
        }
        int longest = Math.max(w, h);
        if (longest > props.getMaxDimensionPx()) {
            throw new IllegalArgumentException("Image dimension (" + w + "x" + h
                    + ") exceeds maximum of " + props.getMaxDimensionPx() + " px on the longest side.");
        }
        long pixels = (long) w * (long) h;
        if (pixels > props.getMaxPixels()) {
            throw new IllegalArgumentException("Image exceeds maximum pixel count (" + props.getMaxPixels() + " pixels).");
        }
    }

    public static int readExifOrientation(byte[] bytes) {
        try {
            Metadata metadata = ImageMetadataReader.readMetadata(new ByteArrayInputStream(bytes));
            ExifIFD0Directory dir = metadata.getFirstDirectoryOfType(ExifIFD0Directory.class);
            if (dir != null && dir.containsTag(ExifIFD0Directory.TAG_ORIENTATION)) {
                return dir.getInt(ExifIFD0Directory.TAG_ORIENTATION);
            }
        } catch (Exception ignored) {
            // Non-EXIF images (e.g. PNG/WebP without EXIF) default to normal orientation
        }
        return 1;
    }

    public static BufferedImage applyExifOrientation(BufferedImage image, int orientation) {
        if (orientation <= 1 || orientation > 8) {
            return image;
        }
        int w = image.getWidth();
        int h = image.getHeight();
        AffineTransform tx = new AffineTransform();
        int newW = w;
        int newH = h;

        switch (orientation) {
            case 2 -> { // Flip horizontal
                tx.scale(-1.0, 1.0);
                tx.translate(-w, 0);
            }
            case 3 -> { // Rotate 180
                tx.translate(w, h);
                tx.rotate(Math.PI);
            }
            case 4 -> { // Flip vertical
                tx.scale(1.0, -1.0);
                tx.translate(0, -h);
            }
            case 5 -> { // Transpose
                newW = h;
                newH = w;
                tx.rotate(-Math.PI / 2);
                tx.scale(-1.0, 1.0);
            }
            case 6 -> { // Rotate 90 CW
                newW = h;
                newH = w;
                tx.translate(h, 0);
                tx.rotate(Math.PI / 2);
            }
            case 7 -> { // Transverse
                newW = h;
                newH = w;
                tx.scale(-1.0, 1.0);
                tx.translate(-h, 0);
                tx.translate(0, w);
                tx.rotate(3 * Math.PI / 2);
            }
            case 8 -> { // Rotate 270 CW
                newW = h;
                newH = w;
                tx.translate(0, w);
                tx.rotate(3 * Math.PI / 2);
            }
            default -> {
                return image;
            }
        }

        int targetType = image.getColorModel().hasAlpha()
                ? BufferedImage.TYPE_4BYTE_ABGR
                : BufferedImage.TYPE_3BYTE_BGR;
        BufferedImage dst = new BufferedImage(newW, newH, targetType);
        AffineTransformOp op = new AffineTransformOp(tx, AffineTransformOp.TYPE_BILINEAR);
        op.filter(ensureCompatibleType(image, targetType), dst);
        return dst;
    }

    public static BufferedImage ensureCompatibleType(BufferedImage src, int targetType) {
        if (src.getType() == targetType) {
            return src;
        }
        BufferedImage converted = new BufferedImage(src.getWidth(), src.getHeight(), targetType);
        var g = converted.createGraphics();
        g.drawImage(src, 0, 0, null);
        g.dispose();
        return converted;
    }

    public static BufferedImage toSrgbPreservingProfile(BufferedImage src, ICC_Profile profile) {
        if (profile == null || src.getColorModel().getColorSpace().isCS_sRGB()) {
            return src;
        }
        try {
            ColorSpace srgb = ColorSpace.getInstance(ColorSpace.CS_sRGB);
            ColorConvertOp op = new ColorConvertOp(src.getColorModel().getColorSpace(), srgb, null);
            return op.filter(src, null);
        } catch (Exception ignored) {
            return src;
        }
    }

    /**
     * Converts BufferedImage to OpenCV 3-channel BGR Mat (CV_8UC3).
     */
    public static Mat bufferedImageToBgrMat(BufferedImage src) {
        OpenCvBootstrap.ensureLoaded();
        BufferedImage bgr = ensureCompatibleType(src, BufferedImage.TYPE_3BYTE_BGR);
        byte[] data = ((DataBufferByte) bgr.getRaster().getDataBuffer()).getData();
        Mat mat = new Mat(bgr.getHeight(), bgr.getWidth(), CvType.CV_8UC3);
        mat.put(0, 0, data);
        return mat;
    }

    /**
     * Converts BufferedImage to OpenCV 4-channel BGRA Mat (CV_8UC4).
     */
    public static Mat bufferedImageToBgraMat(BufferedImage src) {
        OpenCvBootstrap.ensureLoaded();
        BufferedImage abgr = ensureCompatibleType(src, BufferedImage.TYPE_4BYTE_ABGR);
        byte[] abgrData = ((DataBufferByte) abgr.getRaster().getDataBuffer()).getData();
        byte[] bgraData = new byte[abgrData.length];
        for (int i = 0; i < abgrData.length; i += 4) {
            bgraData[i] = abgrData[i + 1];     // B
            bgraData[i + 1] = abgrData[i + 2]; // G
            bgraData[i + 2] = abgrData[i + 3]; // R
            bgraData[i + 3] = abgrData[i];     // A
        }
        Mat mat = new Mat(abgr.getHeight(), abgr.getWidth(), CvType.CV_8UC4);
        mat.put(0, 0, bgraData);
        return mat;
    }

    /**
     * Converts OpenCV 3-channel BGR Mat (CV_8UC3) to BufferedImage.
     */
    public static BufferedImage bgrMatToBufferedImage(Mat bgrMat) {
        int w = bgrMat.cols();
        int h = bgrMat.rows();
        byte[] data = new byte[w * h * 3];
        bgrMat.get(0, 0, data);
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_3BYTE_BGR);
        byte[] dst = ((DataBufferByte) img.getRaster().getDataBuffer()).getData();
        System.arraycopy(data, 0, dst, 0, data.length);
        return img;
    }

    /**
     * Converts OpenCV 4-channel BGRA Mat (CV_8UC4) to BufferedImage (straight RGBA/ABGR).
     */
    public static BufferedImage bgraMatToBufferedImage(Mat bgraMat) {
        int w = bgraMat.cols();
        int h = bgraMat.rows();
        byte[] bgraData = new byte[w * h * 4];
        bgraMat.get(0, 0, bgraData);
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_4BYTE_ABGR);
        byte[] abgrData = ((DataBufferByte) img.getRaster().getDataBuffer()).getData();
        for (int i = 0; i < bgraData.length; i += 4) {
            abgrData[i] = bgraData[i + 3];     // A
            abgrData[i + 1] = bgraData[i];     // B
            abgrData[i + 2] = bgraData[i + 1]; // G
            abgrData[i + 3] = bgraData[i + 2]; // R
        }
        return img;
    }

    /**
     * Encodes a BufferedImage into PNG, JPG, or WebP bytes.
     */
    public static byte[] encode(BufferedImage image, String format, float quality) throws IOException {
        String fmt = format.toLowerCase();
        if ("jpeg".equals(fmt)) fmt = "jpg";

        BufferedImage writable = image;
        if ("jpg".equals(fmt) && image.getColorModel().hasAlpha()) {
            writable = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
            var g = writable.createGraphics();
            g.setColor(java.awt.Color.WHITE);
            g.fillRect(0, 0, image.getWidth(), image.getHeight());
            g.drawImage(image, 0, 0, null);
            g.dispose();
        }

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        String writerFmt = "jpg".equals(fmt) ? "jpeg" : fmt;
        Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName(writerFmt);
        if (!writers.hasNext()) {
            ImageIO.write(writable, "png", baos);
            return baos.toByteArray();
        }
        ImageWriter writer = writers.next();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(baos)) {
            writer.setOutput(ios);
            ImageWriteParam param = writer.getDefaultWriteParam();
            if (("jpg".equals(fmt) || "webp".equals(fmt)) && param.canWriteCompressed()) {
                param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                param.setCompressionQuality(Math.max(0.1f, Math.min(1.0f, quality)));
            }
            writer.write(null, new IIOImage(writable, null, null), param);
        } finally {
            writer.dispose();
        }
        return baos.toByteArray();
    }

    /**
     * Extracts raw EXIF payload ("Exif\0\0" + TIFF IFDs) and ICC profile bytes from original JPG/PNG/WebP/TIFF bytes.
     * Patches EXIF Orientation tag (0x0112) to 1 when orientation normalization has already been applied to pixels.
     */
    public static ImageMetadataPayload extractMetadata(byte[] inputBytes, ICC_Profile fallbackIcc, boolean normalizeOrientation) {
        if (inputBytes == null || inputBytes.length < 12) {
            return new ImageMetadataPayload(null, fallbackIcc != null ? fallbackIcc.getData() : null);
        }
        byte[] exif = null;
        byte[] icc = null;
        try {
            String fmt = detectExtendedFormatByMagicBytes(inputBytes);
            if ("jpg".equals(fmt)) {
                exif = extractJpegExifApp1(inputBytes);
                icc = extractJpegIccProfile(inputBytes);
            } else if ("png".equals(fmt)) {
                byte[] rawPngExif = extractPngChunk(inputBytes, "eXIf");
                if (rawPngExif != null && rawPngExif.length > 0) {
                    if (rawPngExif.length >= 6 && rawPngExif[0] == 'E' && rawPngExif[1] == 'x' && rawPngExif[2] == 'i' && rawPngExif[3] == 'f') {
                        exif = rawPngExif;
                    } else {
                        exif = new byte[6 + rawPngExif.length];
                        exif[0] = 'E'; exif[1] = 'x'; exif[2] = 'i'; exif[3] = 'f'; exif[4] = 0; exif[5] = 0;
                        System.arraycopy(rawPngExif, 0, exif, 6, rawPngExif.length);
                    }
                }
                icc = extractPngIccp(inputBytes);
            } else if ("webp".equals(fmt)) {
                byte[] webpExif = extractRiffChunk(inputBytes, "EXIF");
                if (webpExif != null && webpExif.length > 0) {
                    if (webpExif.length >= 6 && webpExif[0] == 'E' && webpExif[1] == 'x' && webpExif[2] == 'i' && webpExif[3] == 'f') {
                        exif = webpExif;
                    } else {
                        exif = new byte[6 + webpExif.length];
                        exif[0] = 'E'; exif[1] = 'x'; exif[2] = 'i'; exif[3] = 'f'; exif[4] = 0; exif[5] = 0;
                        System.arraycopy(webpExif, 0, exif, 6, webpExif.length);
                    }
                }
                icc = extractRiffChunk(inputBytes, "ICCP");
            }
        } catch (Exception ignored) {
            // Keep whatever metadata was recovered
        }

        if (icc == null && fallbackIcc != null) {
            try {
                icc = fallbackIcc.getData();
            } catch (Exception ignored) {}
        }
        if (exif != null && normalizeOrientation) {
            exif = patchExifOrientationToNormal(exif);
        }
        return new ImageMetadataPayload(exif, icc);
    }

    /**
     * Encodes image preserving original EXIF and ICC color profile segments when present.
     */
    public static byte[] encodeWithMetadata(
            BufferedImage image,
            String format,
            float quality,
            ImageMetadataPayload meta
    ) throws IOException {
        byte[] encoded = encode(image, format, quality);
        if (meta == null || !meta.hasAny()) {
            return encoded;
        }
        String fmt = format == null ? "png" : format.toLowerCase();
        if ("jpeg".equals(fmt)) fmt = "jpg";

        try {
            if ("jpg".equals(fmt)) {
                return injectJpegMetadata(encoded, meta);
            }
            if ("png".equals(fmt)) {
                return injectPngMetadata(encoded, meta);
            }
            if ("webp".equals(fmt)) {
                return injectWebpMetadata(encoded, meta);
            }
        } catch (Exception ignored) {
            // Fall back to encoded image rather than failing output write
        }
        return encoded;
    }

    private static byte[] extractJpegExifApp1(byte[] data) {
        int i = 2;
        while (i + 4 <= data.length && (data[i] & 0xFF) == 0xFF) {
            int marker = data[i + 1] & 0xFF;
            if (marker == 0xDA || marker == 0xD9) break;
            if (marker == 0x00 || (marker >= 0xD0 && marker <= 0xD8)) {
                i += 2;
                continue;
            }
            int len = ((data[i + 2] & 0xFF) << 8) | (data[i + 3] & 0xFF);
            if (len < 2 || i + 2 + len > data.length) break;
            if (marker == 0xE1 && len >= 8) {
                int payloadStart = i + 4;
                if (data[payloadStart] == 'E' && data[payloadStart + 1] == 'x'
                        && data[payloadStart + 2] == 'i' && data[payloadStart + 3] == 'f'
                        && data[payloadStart + 4] == 0 && data[payloadStart + 5] == 0) {
                    byte[] copy = new byte[len - 2];
                    System.arraycopy(data, payloadStart, copy, 0, copy.length);
                    return copy;
                }
            }
            i += 2 + len;
        }
        return null;
    }

    private static byte[] extractJpegIccProfile(byte[] data) {
        List<byte[]> parts = new ArrayList<>();
        int expectedTotal = -1;
        int i = 2;
        while (i + 4 <= data.length && (data[i] & 0xFF) == 0xFF) {
            int marker = data[i + 1] & 0xFF;
            if (marker == 0xDA || marker == 0xD9) break;
            if (marker == 0x00 || (marker >= 0xD0 && marker <= 0xD8)) {
                i += 2;
                continue;
            }
            int len = ((data[i + 2] & 0xFF) << 8) | (data[i + 3] & 0xFF);
            if (len < 2 || i + 2 + len > data.length) break;
            if (marker == 0xE2 && len >= 16) {
                int p = i + 4;
                String sig = new String(data, p, 12, StandardCharsets.US_ASCII);
                if ("ICC_PROFILE\0".equals(sig)) {
                    int seq = data[p + 12] & 0xFF;
                    int total = data[p + 13] & 0xFF;
                    expectedTotal = Math.max(expectedTotal, total);
                    while (parts.size() < seq) parts.add(null);
                    byte[] chunk = new byte[len - 16];
                    System.arraycopy(data, p + 14, chunk, 0, chunk.length);
                    parts.set(seq - 1, chunk);
                }
            }
            i += 2 + len;
        }
        if (parts.isEmpty()) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            if (part != null) out.writeBytes(part);
        }
        byte[] result = out.toByteArray();
        return result.length > 0 ? result : null;
    }

    private static byte[] patchExifOrientationToNormal(byte[] app1) {
        if (app1 == null || app1.length < 16) return app1;
        byte[] copy = app1.clone();
        int tiffStart = 6; // after "Exif\0\0"
        boolean littleEndian;
        if (copy[tiffStart] == 'I' && copy[tiffStart + 1] == 'I') {
            littleEndian = true;
        } else if (copy[tiffStart] == 'M' && copy[tiffStart + 1] == 'M') {
            littleEndian = false;
        } else {
            return copy;
        }
        ByteOrder order = littleEndian ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN;
        ByteBuffer buf = ByteBuffer.wrap(copy).order(order);
        int ifd0Offset = buf.getInt(tiffStart + 4);
        int ifd0Pos = tiffStart + ifd0Offset;
        if (ifd0Pos < 0 || ifd0Pos + 2 > copy.length) return copy;
        int entryCount = buf.getShort(ifd0Pos) & 0xFFFF;
        for (int e = 0; e < entryCount; e++) {
            int pos = ifd0Pos + 2 + e * 12;
            if (pos + 12 > copy.length) break;
            int tag = buf.getShort(pos) & 0xFFFF;
            if (tag == 0x0112) { // Orientation
                buf.putShort(pos + 8, (short) 1);
                break;
            }
        }
        return copy;
    }

    private static byte[] injectJpegMetadata(byte[] jpeg, ImageMetadataPayload meta) throws IOException {
        if (jpeg.length < 4 || (jpeg[0] & 0xFF) != 0xFF || (jpeg[1] & 0xFF) != 0xD8) {
            return jpeg;
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(jpeg.length + 16384);
        out.write(0xFF);
        out.write(0xD8);

        if (meta.exifApp1Payload() != null && meta.exifApp1Payload().length > 0 && meta.exifApp1Payload().length <= 65533) {
            int segLen = meta.exifApp1Payload().length + 2;
            out.write(0xFF);
            out.write(0xE1);
            out.write((segLen >> 8) & 0xFF);
            out.write(segLen & 0xFF);
            out.write(meta.exifApp1Payload());
        }

        if (meta.iccProfileBytes() != null && meta.iccProfileBytes().length > 0) {
            byte[] icc = meta.iccProfileBytes();
            int maxChunk = 65519; // 65535 - 2 (len) - 12 ("ICC_PROFILE\0") - 2 (seq/total)
            int total = (icc.length + maxChunk - 1) / maxChunk;
            if (total <= 255) {
                for (int seq = 1; seq <= total; seq++) {
                    int start = (seq - 1) * maxChunk;
                    int count = Math.min(maxChunk, icc.length - start);
                    int segLen = 2 + 14 + count;
                    out.write(0xFF);
                    out.write(0xE2);
                    out.write((segLen >> 8) & 0xFF);
                    out.write(segLen & 0xFF);
                    out.write("ICC_PROFILE\0".getBytes(StandardCharsets.US_ASCII));
                    out.write(seq);
                    out.write(total);
                    out.write(icc, start, count);
                }
            }
        }

        // Copy remaining segments, skipping any duplicate EXIF APP1 or ICC APP2 emitted by ImageIO
        int i = 2;
        while (i + 4 <= jpeg.length && (jpeg[i] & 0xFF) == 0xFF) {
            int marker = jpeg[i + 1] & 0xFF;
            if (marker == 0xDA) {
                out.write(jpeg, i, jpeg.length - i);
                return out.toByteArray();
            }
            if (marker == 0xD9) {
                out.write(jpeg, i, 2);
                return out.toByteArray();
            }
            int len = ((jpeg[i + 2] & 0xFF) << 8) | (jpeg[i + 3] & 0xFF);
            if (len < 2 || i + 2 + len > jpeg.length) {
                out.write(jpeg, i, jpeg.length - i);
                return out.toByteArray();
            }
            boolean skip = false;
            if (marker == 0xE1 && meta.exifApp1Payload() != null && len >= 8) {
                int p = i + 4;
                if (jpeg[p] == 'E' && jpeg[p + 1] == 'x' && jpeg[p + 2] == 'i' && jpeg[p + 3] == 'f') {
                    skip = true;
                }
            } else if (marker == 0xE2 && meta.iccProfileBytes() != null && len >= 16) {
                String sig = new String(jpeg, i + 4, 12, StandardCharsets.US_ASCII);
                if ("ICC_PROFILE\0".equals(sig)) {
                    skip = true;
                }
            }
            if (!skip) {
                out.write(jpeg, i, 2 + len);
            }
            i += 2 + len;
        }
        out.write(jpeg, i, jpeg.length - i);
        return out.toByteArray();
    }

    private static byte[] extractPngChunk(byte[] png, String targetType) {
        if (png.length < 8) return null;
        int i = 8;
        while (i + 12 <= png.length) {
            int len = ByteBuffer.wrap(png, i, 4).getInt();
            if (len < 0 || i + 12 + len > png.length) break;
            String type = new String(png, i + 4, 4, StandardCharsets.US_ASCII);
            if (targetType.equals(type)) {
                byte[] body = new byte[len];
                System.arraycopy(png, i + 8, body, 0, len);
                return body;
            }
            if ("IDAT".equals(type) || "IEND".equals(type)) break;
            i += 12 + len;
        }
        return null;
    }

    private static byte[] extractPngIccp(byte[] png) {
        byte[] raw = extractPngChunk(png, "iCCP");
        if (raw == null || raw.length < 3) return null;
        int nul = 0;
        while (nul < raw.length && raw[nul] != 0) nul++;
        if (nul + 2 >= raw.length) return null;
        int start = nul + 2; // null separator + compression method byte (0 = deflate)
        try {
            java.util.zip.Inflater inflater = new java.util.zip.Inflater();
            inflater.setInput(raw, start, raw.length - start);
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            while (!inflater.finished()) {
                int n = inflater.inflate(buf);
                if (n == 0 && inflater.needsInput()) break;
                baos.write(buf, 0, n);
            }
            inflater.end();
            return baos.size() > 0 ? baos.toByteArray() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static byte[] injectPngMetadata(byte[] png, ImageMetadataPayload meta) throws IOException {
        if (png.length < 33) return png;
        ByteArrayOutputStream out = new ByteArrayOutputStream(png.length + 8192);
        out.write(png, 0, 8); // PNG signature

        boolean inserted = false;
        int i = 8;
        while (i + 12 <= png.length) {
            int len = ByteBuffer.wrap(png, i, 4).getInt();
            if (len < 0 || i + 12 + len > png.length) {
                out.write(png, i, png.length - i);
                return out.toByteArray();
            }
            String type = new String(png, i + 4, 4, StandardCharsets.US_ASCII);
            if (!inserted && "IDAT".equals(type)) {
                if (meta.iccProfileBytes() != null && meta.iccProfileBytes().length > 0) {
                    writePngChunk(out, "iCCP", buildPngIccpPayload(meta.iccProfileBytes()));
                }
                if (meta.exifApp1Payload() != null && meta.exifApp1Payload().length > 6) {
                    byte[] rawTiff;
                    if (meta.exifApp1Payload()[0] == 'E' && meta.exifApp1Payload()[1] == 'x') {
                        rawTiff = new byte[meta.exifApp1Payload().length - 6];
                        System.arraycopy(meta.exifApp1Payload(), 6, rawTiff, 0, rawTiff.length);
                    } else {
                        rawTiff = meta.exifApp1Payload();
                    }
                    writePngChunk(out, "eXIf", rawTiff);
                }
                inserted = true;
            }
            boolean skipExisting = ("iCCP".equals(type) && meta.iccProfileBytes() != null)
                    || ("eXIf".equals(type) && meta.exifApp1Payload() != null);
            if (!skipExisting) {
                out.write(png, i, 12 + len);
            }
            i += 12 + len;
        }
        return out.toByteArray();
    }

    private static byte[] buildPngIccpPayload(byte[] iccBytes) {
        Deflater deflater = new Deflater(Deflater.DEFAULT_COMPRESSION);
        deflater.setInput(iccBytes);
        deflater.finish();
        ByteArrayOutputStream compressed = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        while (!deflater.finished()) {
            int n = deflater.deflate(buf);
            compressed.write(buf, 0, n);
        }
        deflater.end();
        ByteArrayOutputStream payload = new ByteArrayOutputStream();
        payload.writeBytes("ICC Profile\0".getBytes(StandardCharsets.US_ASCII));
        payload.write(0); // zlib deflate method
        payload.writeBytes(compressed.toByteArray());
        return payload.toByteArray();
    }

    private static void writePngChunk(ByteArrayOutputStream out, String type, byte[] data) throws IOException {
        byte[] typeBytes = type.getBytes(StandardCharsets.US_ASCII);
        out.write(ByteBuffer.allocate(4).putInt(data.length).array());
        out.write(typeBytes);
        out.write(data);
        CRC32 crc = new CRC32();
        crc.update(typeBytes);
        crc.update(data);
        out.write(ByteBuffer.allocate(4).putInt((int) crc.getValue()).array());
    }

    private static byte[] extractRiffChunk(byte[] webp, String targetFourCc) {
        if (webp.length < 16) return null;
        int i = 12;
        while (i + 8 <= webp.length) {
            String fourCc = new String(webp, i, 4, StandardCharsets.US_ASCII);
            int size = ByteBuffer.wrap(webp, i + 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt();
            if (size < 0 || i + 8 + size > webp.length) break;
            if (targetFourCc.equals(fourCc)) {
                byte[] copy = new byte[size];
                System.arraycopy(webp, i + 8, copy, 0, size);
                return copy;
            }
            i += 8 + size + (size & 1);
        }
        return null;
    }

    private static byte[] injectWebpMetadata(byte[] webp, ImageMetadataPayload meta) throws IOException {
        if (webp.length < 20) return webp;
        boolean hasIcc = meta.iccProfileBytes() != null && meta.iccProfileBytes().length > 0;
        boolean hasExif = meta.exifApp1Payload() != null && meta.exifApp1Payload().length > 0;
        if (!hasIcc && !hasExif) return webp;

        ByteArrayOutputStream body = new ByteArrayOutputStream(webp.length + 8192);
        body.writeBytes("WEBP".getBytes(StandardCharsets.US_ASCII));

        int i = 12;
        boolean hasVp8x = false;
        while (i + 8 <= webp.length) {
            String fourCc = new String(webp, i, 4, StandardCharsets.US_ASCII);
            int size = ByteBuffer.wrap(webp, i + 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt();
            if (size < 0 || i + 8 + size > webp.length) break;
            if ("VP8X".equals(fourCc) && size >= 10) {
                hasVp8x = true;
                byte[] vp8x = new byte[size];
                System.arraycopy(webp, i + 8, vp8x, 0, size);
                if (hasIcc) vp8x[0] = (byte) (vp8x[0] | 0x20);
                if (hasExif) vp8x[0] = (byte) (vp8x[0] | 0x08);
                writeRiffChunk(body, "VP8X", vp8x);
            } else if ("ICCP".equals(fourCc) && hasIcc) {
                // Skip old ICCP
            } else if ("EXIF".equals(fourCc) && hasExif) {
                // Skip old EXIF
            } else {
                byte[] chunk = new byte[size];
                System.arraycopy(webp, i + 8, chunk, 0, size);
                writeRiffChunk(body, fourCc, chunk);
            }
            i += 8 + size + (size & 1);
        }

        // Only append metadata chunks directly if WebP already contains VP8X; otherwise preserve safe encoding
        if (!hasVp8x) {
            return webp;
        }
        if (hasIcc) writeRiffChunk(body, "ICCP", meta.iccProfileBytes());
        if (hasExif) writeRiffChunk(body, "EXIF", meta.exifApp1Payload());

        byte[] bodyBytes = body.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream(8 + bodyBytes.length);
        out.writeBytes("RIFF".getBytes(StandardCharsets.US_ASCII));
        out.write(ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(bodyBytes.length).array());
        out.write(bodyBytes);
        return out.toByteArray();
    }

    private static void writeRiffChunk(ByteArrayOutputStream out, String fourCc, byte[] data) throws IOException {
        out.writeBytes(fourCc.getBytes(StandardCharsets.US_ASCII));
        out.write(ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(data.length).array());
        out.write(data);
        if ((data.length & 1) == 1) {
            out.write(0);
        }
    }
}
