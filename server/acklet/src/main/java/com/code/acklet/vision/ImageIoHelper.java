package com.code.acklet.vision;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifIFD0Directory;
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
import java.util.Iterator;

public final class ImageIoHelper {

    public record DecodedImage(
            BufferedImage image,
            String format,
            int width,
            int height,
            ICC_Profile iccProfile,
            boolean hadExifOrientation
    ) {}

    private ImageIoHelper() {}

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
}
