package com.code.acklet.tool.tools.clipboard.util;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Set;
import java.util.regex.Pattern;

public final class ClipboardSecurityUtil {

    private ClipboardSecurityUtil() {}

    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\x00-\\x1F\\x7F]");
    private static final Pattern PATH_TRAVERSAL = Pattern.compile("(\\.\\.[\\/\\\\]|[\\/\\\\])");
    private static final Pattern VALID_SHARE_CODE = Pattern.compile("^[a-z0-9_-]{3,24}$");
    private static final String PIN_HASH_PREFIX = "sha256:";

    private static final Set<String> DANGEROUS_EXTENSIONS = Set.of(
            "exe", "bat", "cmd", "sh", "com", "msi", "dll", "vbs", "ps1", "scr", "jar", "app"
    );

    public static boolean isValidClipboardCode(String code) {
        if (code == null) return false;
        return VALID_SHARE_CODE.matcher(code.trim().toLowerCase()).matches();
    }

    public static String normalizeVisibility(String visibility) {
        if (visibility != null && "PRIVATE".equalsIgnoreCase(visibility.trim())) {
            return "PRIVATE";
        }
        return "PUBLIC_CODE";
    }

    public static String sanitizeTitle(String title) {
        if (title == null) return null;
        String clean = CONTROL_CHARS.matcher(title.trim()).replaceAll("");
        if (clean.isBlank()) return null;
        return clean.length() > 160 ? clean.substring(0, 160) : clean;
    }

    public static String maskOwnerDisplayName(String emailOrName) {
        if (emailOrName == null || emailOrName.isBlank()) return null;
        String clean = CONTROL_CHARS.matcher(emailOrName.trim()).replaceAll("");
        int at = clean.indexOf('@');
        if (at > 1) {
            String local = clean.substring(0, at);
            String domain = clean.substring(at + 1);
            String visible = local.length() <= 2 ? local.substring(0, 1) : local.substring(0, 2);
            return visible + "***@" + domain;
        }
        return clean.length() > 64 ? clean.substring(0, 64) : clean;
    }

    public static String hashPin(String rawPin) {
        if (rawPin == null || rawPin.isBlank()) return null;
        String normalized = rawPin.trim();
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(("acklet-clip-pin:" + normalized).getBytes(StandardCharsets.UTF_8));
            return PIN_HASH_PREFIX + HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    public static boolean verifyPin(String storedHash, String candidatePin) {
        if (storedHash == null || storedHash.isBlank()) return true;
        if (candidatePin == null || candidatePin.isBlank()) return false;
        String trimmedCandidate = candidatePin.trim();
        if (storedHash.startsWith(PIN_HASH_PREFIX)) {
            String candidateHash = hashPin(trimmedCandidate);
            return MessageDigest.isEqual(
                    storedHash.getBytes(StandardCharsets.UTF_8),
                    candidateHash.getBytes(StandardCharsets.UTF_8)
            );
        }
        return MessageDigest.isEqual(
                storedHash.getBytes(StandardCharsets.UTF_8),
                trimmedCandidate.getBytes(StandardCharsets.UTF_8)
        );
    }

    public static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) return false;
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    /**
     * Builds a collision-free filename by inserting a copy suffix before the extension.
     */
    public static String makeUniqueFilename(String originalName, Set<String> existingNames) {
        String baseName = sanitizeFilename(originalName);
        if (existingNames == null || !existingNames.contains(baseName.toLowerCase())) {
            return baseName;
        }
        int dot = baseName.lastIndexOf('.');
        String stem = dot > 0 ? baseName.substring(0, dot) : baseName;
        String ext = dot > 0 ? baseName.substring(dot) : "";
        for (int n = 2; n < 1000; n++) {
            String candidate = stem + " (" + n + ")" + ext;
            if (!existingNames.contains(candidate.toLowerCase())) {
                return candidate;
            }
        }
        return stem + " (" + System.currentTimeMillis() + ")" + ext;
    }

    /**
     * Sanitizes a user-supplied filename to prevent path traversal, control character injection,
     * or hidden directory escape.
     */
    public static String sanitizeFilename(String filename) {
        if (filename == null || filename.isBlank()) {
            return "file_" + System.currentTimeMillis();
        }

        // Strip path directories if provided (e.g. ../../../etc/passwd -> passwd)
        String clean = filename.trim();
        int lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
        if (lastSlash >= 0 && lastSlash < clean.length() - 1) {
            clean = clean.substring(lastSlash + 1);
        }

        // Remove path traversal and control characters
        clean = PATH_TRAVERSAL.matcher(clean).replaceAll("");
        clean = CONTROL_CHARS.matcher(clean).replaceAll("");
        clean = clean.trim();

        if (clean.isEmpty() || clean.equals(".") || clean.equals("..")) {
            clean = "file_" + System.currentTimeMillis();
        }

        // Cap filename length to 200 characters to prevent filesystem truncation errors
        if (clean.length() > 200) {
            int extIdx = clean.lastIndexOf('.');
            String ext = (extIdx > 0 && extIdx < clean.length()) ? clean.substring(extIdx) : "";
            int maxBaseLen = 200 - ext.length();
            if (maxBaseLen > 0) {
                clean = clean.substring(0, maxBaseLen) + ext;
            } else {
                clean = clean.substring(0, 200);
            }
        }

        return clean;
    }

    /**
     * Checks if the filename has an executable or hazardous extension.
     */
    public static boolean isDangerousExtension(String filename) {
        if (filename == null || filename.isBlank()) return false;
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot >= filename.length() - 1) return false;
        String ext = filename.substring(dot + 1).toLowerCase().trim();
        return DANGEROUS_EXTENSIONS.contains(ext);
    }
}
