package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.exception.ConversionException;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Security-hardened ZIP archive reader protecting ODT, DOCX, and EPUB pipelines
 * against path traversal (Zip Slip) and decompression/ZIP bombs.
 */
public final class SafeArchiveSupport {

    public static final int MAX_ENTRIES = 2500;
    public static final long MAX_ENTRY_BYTES = 25L * 1024 * 1024;
    public static final long MAX_TOTAL_BYTES = 120L * 1024 * 1024;
    public static final int MAX_COMPRESSION_RATIO = 120;

    private SafeArchiveSupport() {}

    /**
     * Reads ZIP archive entries into memory safely within strict entry, size, and ratio limits.
     */
    public static Map<String, byte[]> readZipEntries(Path archivePath) throws IOException {
        if (archivePath == null || !Files.exists(archivePath)) {
            throw new ConversionException("CORRUPTED_FILE: Archive file is missing.");
        }
        try (InputStream is = Files.newInputStream(archivePath)) {
            return readZipEntries(is);
        }
    }

    /**
     * Reads ZIP archive entries from an input stream safely within strict entry, size, and ratio limits.
     */
    public static Map<String, byte[]> readZipEntries(InputStream is) throws IOException {
        if (is == null) {
            throw new ConversionException("CORRUPTED_FILE: Archive stream is missing.");
        }
        Map<String, byte[]> entries = new LinkedHashMap<>();
        long totalBytes = 0L;
        int entryCount = 0;

        try (ZipInputStream zis = new ZipInputStream(is)) {
            ZipEntry entry;
            byte[] buffer = new byte[8192];
            while ((entry = zis.getNextEntry()) != null) {
                if (Thread.currentThread().isInterrupted()) {
                    throw new ConversionException("CANCELLED: Conversion cancelled while reading archive.");
                }
                entryCount++;
                if (entryCount > MAX_ENTRIES) {
                    throw new ConversionException("TOO_LARGE: Archive exceeds safe entry count limit (" + MAX_ENTRIES + ").");
                }
                String safeName = sanitizeZipEntryPath(entry.getName());
                if (entry.isDirectory()) {
                    continue;
                }

                long declaredCompressed = entry.getCompressedSize();
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                long entryBytes = 0L;
                int n;
                while ((n = zis.read(buffer)) > 0) {
                    entryBytes += n;
                    totalBytes += n;
                    if (entryBytes > MAX_ENTRY_BYTES || totalBytes > MAX_TOTAL_BYTES) {
                        throw new ConversionException("TOO_LARGE: Archive decompression limit exceeded.");
                    }
                    if (declaredCompressed > 0 && entryBytes > 1024L * 1024L
                            && (entryBytes / declaredCompressed) > MAX_COMPRESSION_RATIO) {
                        throw new ConversionException("CORRUPTED_FILE: Archive failed decompression ratio safety check.");
                    }
                    baos.write(buffer, 0, n);
                }
                entries.put(safeName, baos.toByteArray());
            }
        } catch (ConversionException e) {
            throw e;
        } catch (Exception e) {
            throw new ConversionException("CORRUPTED_FILE: Archive is corrupted or unreadable.");
        }

        if (entries.isEmpty()) {
            throw new ConversionException("CORRUPTED_FILE: Archive contains no readable entries.");
        }
        return entries;
    }

    /**
     * Normalizes a ZIP entry path and rejects path traversal attempts.
     */
    public static String sanitizeZipEntryPath(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            throw new ConversionException("CORRUPTED_FILE: Invalid empty archive entry path.");
        }
        String normalized = rawName.replace('\\', '/');
        while (normalized.startsWith("/")) {
            normalized = normalized.substring(1);
        }
        if (normalized.contains("..")) {
            for (String segment : normalized.split("/")) {
                if ("..".equals(segment)) {
                    throw new ConversionException("CORRUPTED_FILE: Unsafe path traversal detected in archive.");
                }
            }
        }
        return normalized;
    }

    /**
     * Resolves a relative reference against a base archive directory safely without escaping archive bounds.
     */
    public static String resolveRelativeEntryPath(String baseFilePath, String href) {
        if (href == null || href.isBlank()) return "";
        String cleanHref = href.split("#")[0].split("\\?")[0].trim().replace('\\', '/');
        if (cleanHref.isEmpty()) return "";
        String lower = cleanHref.toLowerCase(Locale.ROOT);
        if (lower.startsWith("http://") || lower.startsWith("https://")
                || lower.startsWith("javascript:") || lower.startsWith("data:")) {
            return "";
        }

        String baseDir = "";
        if (baseFilePath != null) {
            String normBase = baseFilePath.replace('\\', '/');
            int slash = normBase.lastIndexOf('/');
            if (slash >= 0) {
                baseDir = normBase.substring(0, slash + 1);
            }
        }
        String combined = cleanHref.startsWith("/") ? cleanHref.substring(1) : (baseDir + cleanHref);
        String[] parts = combined.split("/");
        java.util.Deque<String> stack = new java.util.ArrayDeque<>();
        for (String p : parts) {
            if (p.isEmpty() || ".".equals(p)) continue;
            if ("..".equals(p)) {
                if (stack.isEmpty()) {
                    return "";
                }
                stack.removeLast();
            } else {
                stack.addLast(p);
            }
        }
        return String.join("/", stack);
    }
}
