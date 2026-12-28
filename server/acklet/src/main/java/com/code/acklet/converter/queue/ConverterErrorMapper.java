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
            Map.entry("NO_SELECTABLE_TEXT", "This file has no selectable text, so this format can't be produced."),
            Map.entry("NO_SUBTITLE_TIMESTAMPS", "No valid timestamps found in this text file. Add timestamps like 00:00:01,000 --> 00:00:04,000 before converting to SRT or VTT."),
            Map.entry("INVALID_WEBVTT", "Not a valid WebVTT file: missing required WEBVTT header."),
            Map.entry("INVALID_SUBTITLE_FORMAT", "Subtitle file format does not match its extension."),
            Map.entry("NO_GEO_COORDINATES", "No latitude/longitude coordinates or GeoJSON geometry found in this JSON file."),
            Map.entry("AMBIGUOUS_GEO_COORDINATES", "Ambiguous coordinate order found in this JSON file. Specify explicit latitude/longitude keys or GeoJSON geometry."),
            Map.entry("INVALID_GEO_COORDINATES", "One or more geographic coordinates in this JSON file are invalid or out of range."),
            Map.entry("NO_CALENDAR_EVENTS", "No calendar event fields (such as start date/time or summary) found in this JSON file."),
            Map.entry("AMBIGUOUS_CALENDAR_DATE", "Ambiguous event date/time format found in this JSON file. Use unambiguous ISO-8601 dates."),
            Map.entry("INVALID_CALENDAR_EVENT", "One or more calendar events are missing required fields or have an invalid time range."),
            Map.entry("NO_CONTACT_FIELDS", "No contact fields (such as name, email, or phone) found in this JSON file."),
            Map.entry("INVALID_CONTACT_RECORD", "One or more contact records contain malformed fields or are missing identifiable contact information.")
    );

    private static final java.util.Set<String> SAFE_DETAIL_CODES = java.util.Set.of(
            "NO_GEO_COORDINATES", "AMBIGUOUS_GEO_COORDINATES", "INVALID_GEO_COORDINATES",
            "NO_CALENDAR_EVENTS", "AMBIGUOUS_CALENDAR_DATE", "INVALID_CALENDAR_EVENT",
            "NO_CONTACT_FIELDS", "INVALID_CONTACT_RECORD", "CORRUPTED_FILE",
            "INSUFFICIENT_CONTENT", "INVALID_WEBVTT", "INVALID_SUBTITLE_FORMAT"
    );

    public static String toUserMessage(String errorCode) {
        if (errorCode == null) return "We couldn't finish this file. Try again.";
        if (errorCode.contains("no selectable text")) return "This file has no selectable text, so this format can't be produced.";
        return ERROR_MESSAGES.getOrDefault(errorCode.toUpperCase(), "We couldn't finish this file. Try again.");
    }

    /**
     * Preserves safe, structured semantic validation details emitted with a "CODE: <detail>" prefix
     * while falling back to static user messages when no safe detail is present.
     */
    public static String extractSafeUserMessage(String errorCode, Throwable e) {
        if (e != null && e.getMessage() != null && errorCode != null && SAFE_DETAIL_CODES.contains(errorCode.toUpperCase())) {
            String raw = e.getMessage().trim();
            String prefix = errorCode.toUpperCase() + ":";
            if (raw.toUpperCase().startsWith(prefix)) {
                String detail = raw.substring(prefix.length()).trim();
                if (!detail.isBlank() && !detail.contains("Exception") && !detail.contains("java.")) {
                    return detail;
                }
            }
        }
        return toUserMessage(errorCode);
    }

    public static boolean isPermanent(String errorCode) {
        if (errorCode == null) return false;
        return switch (errorCode.toUpperCase()) {
            case "UNSUPPORTED_PAIR", "NOT_OFFERED", "UNSUPPORTED_FORMAT", "ENGINE_NOT_READY", "ENGINE_UNAVAILABLE", "CORRUPTED_FILE", "CORRUPT_FILE", "PASSWORD_PROTECTED", "PASSWORD_REQUIRED", "ENCRYPTED", "ENCRYPTED_FILE", "EMPTY_FILE", "UNSUPPORTED_FILE", "TOO_LARGE", "SIGNATURE_MISMATCH", "OCR_FAILED", "NO_SELECTABLE_TEXT", "NO_TEXT_FOUND", "NO_TABLE_FOUND", "INSUFFICIENT_CONTENT", "INVALID_WEBVTT", "INVALID_SUBTITLE_FORMAT", "NO_SUBTITLE_TIMESTAMPS", "NO_GEO_COORDINATES", "AMBIGUOUS_GEO_COORDINATES", "INVALID_GEO_COORDINATES", "NO_CALENDAR_EVENTS", "AMBIGUOUS_CALENDAR_DATE", "INVALID_CALENDAR_EVENT", "NO_CONTACT_FIELDS", "INVALID_CONTACT_RECORD" -> true;
            default -> false;
        };
    }
}
