package com.code.acklet.converter.queue;

import java.util.Map;

/**
 * Plain user-facing message mappings for conversion errors.
 * Ensures no raw exception stacktraces or internal library names leak to the client.
 */
public final class ConverterErrorMapper {

    private ConverterErrorMapper() {}

    private static final Map<String, String> ERROR_MESSAGES = Map.ofEntries(
            Map.entry("UNSUPPORTED_PAIR", "This format isn't available for this file yet. Choose another format."),
            Map.entry("ENGINE_NOT_READY", "This conversion is not available right now. Choose another format."),
            Map.entry("ENGINE_UNAVAILABLE", "This conversion is not available right now. Choose another format."),
            Map.entry("CORRUPTED_FILE", "This file is corrupted or unreadable."),
            Map.entry("CORRUPT_FILE", "This file is corrupted or unreadable."),
            Map.entry("PASSWORD_PROTECTED", "This file is password protected."),
            Map.entry("PASSWORD_REQUIRED", "This file is password protected."),
            Map.entry("ENCRYPTED", "This file is password protected."),
            Map.entry("ENCRYPTED_FILE", "This file is password protected."),
            Map.entry("EMPTY_FILE", "This file is empty."),
            Map.entry("UNSUPPORTED_FILE", "This file format is not supported."),
            Map.entry("TOO_LARGE", "This file exceeds the maximum size limit."),
            Map.entry("SIGNATURE_MISMATCH", "File format does not match its file extension."),
            Map.entry("TIMEOUT", "We couldn't finish this file. Try again."),
            Map.entry("ENGINE_BUSY", "We couldn't finish this file. Try again."),
            Map.entry("ENGINE_CRASHED", "We couldn't finish this file. Try again."),
            Map.entry("TEMP_IO", "We couldn't finish this file. Try again."),
            Map.entry("QUEUE_UNAVAILABLE", "We couldn't finish this file. Try again."),
            Map.entry("TEMPORARY_FAILURE", "We couldn't finish this file. Try again."),
            Map.entry("OCR_FAILED", "Text could not be extracted from this scanned document."),
            Map.entry("NO_TABLE_FOUND", "We couldn't find a table in this file, so there is nothing to put in a spreadsheet."),
            Map.entry("INSUFFICIENT_CONTENT", "We couldn't read enough content from this file to convert it."),
            Map.entry("NOT_OFFERED", "This format isn't available for this file yet. Choose another format."),
            Map.entry("UNSUPPORTED_FORMAT", "This file format is not supported."),
            Map.entry("NO_TEXT_FOUND", "This file has no selectable text, so this format can't be produced."),
            Map.entry("NO_SELECTABLE_TEXT", "This file has no selectable text, so this format can't be produced.")
    );

    public static String toUserMessage(String errorCode) {
        if (errorCode == null) return "We couldn't finish this file. Try again.";
        if (errorCode.contains("no selectable text")) return "This file has no selectable text, so this format can't be produced.";
        return ERROR_MESSAGES.getOrDefault(errorCode.toUpperCase(), "We couldn't finish this file. Try again.");
    }

    public static boolean isPermanent(String errorCode) {
        if (errorCode == null) return false;
        return switch (errorCode.toUpperCase()) {
            case "UNSUPPORTED_PAIR", "NOT_OFFERED", "UNSUPPORTED_FORMAT", "ENGINE_NOT_READY", "ENGINE_UNAVAILABLE", "CORRUPTED_FILE", "CORRUPT_FILE", "PASSWORD_PROTECTED", "PASSWORD_REQUIRED", "ENCRYPTED", "ENCRYPTED_FILE", "EMPTY_FILE", "UNSUPPORTED_FILE", "TOO_LARGE", "SIGNATURE_MISMATCH", "OCR_FAILED", "NO_SELECTABLE_TEXT", "NO_TEXT_FOUND", "NO_TABLE_FOUND", "INSUFFICIENT_CONTENT" -> true;
            default -> false;
        };
    }
}
