package com.code.acklet.converter.engine;

import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Streaming-friendly RFC 5545 iCalendar (.ics) parser and CSV/JSON exporter.
 * Handles line unfolding, VCALENDAR metadata & VTIMEZONE blocks, timezone UTC offsets,
 * floating vs zoned vs UTC times, all-day inclusive/exclusive dates, attendees (email/cn/role/partstat),
 * VALARM blocks, VTODO numeric priority/percent_complete, RECURRENCE-ID linking, and raw_properties.
 */
@Slf4j
public final class IcsConverter {

    private static final String[] CSV_HEADERS = {
            "UID", "Summary", "Start", "End", "All-Day", "Timezone",
            "Location", "Description", "Status", "Organizer",
            "Attendees", "Attendees Role", "Attendees Status",
            "Recurrence Rule", "Recurrence ID", "Exceptions",
            "Alarm Trigger", "Due", "Priority", "Percent Complete", "DTSTAMP"
    };

    private static final Pattern COMPACT_DATE = Pattern.compile("^(\\d{4})(\\d{2})(\\d{2})$");
    private static final Pattern COMPACT_DATE_TIME = Pattern.compile("^(\\d{4})(\\d{2})(\\d{2})T(\\d{2})(\\d{2})(\\d{2})([Zz])?$");

    public record IcsConversionReport(
            int eventCount,
            int todoCount,
            int cancelledCount,
            int overrideCount,
            List<String> warnings) {}

    private record ContentLine(String name, Map<String, String> params, String rawValue) {}

    private record ParsedDate(String iso, boolean allDay, String timezone, boolean floating, LocalDate localDate, LocalDateTime localDateTime) {}

    private IcsConverter() {}

    public static IcsConversionReport convertIcsToCsv(Path source, Path target) throws IOException {
        ParsedCalendar cal = parseIcs(source);
        List<String> warnings = new ArrayList<>(cal.warnings);
        Set<String> calDropped = new LinkedHashSet<>();
        if (cal.prodid != null) calDropped.add("PRODID");
        if (cal.version != null) calDropped.add("VERSION");
        if (cal.method != null) calDropped.add("METHOD");
        if (!cal.timezones.isEmpty()) calDropped.add("VTIMEZONE");
        for (String k : cal.rawProperties.keySet()) {
            calDropped.add(k.toUpperCase(Locale.ROOT));
        }
        if (!calDropped.isEmpty()) {
            String msg = "ICS -> CSV omitted VCALENDAR metadata from " + fileNameOf(source)
                    + ": " + String.join(", ", calDropped);
            warnings.add(msg);
            log.warn(msg);
        }

        int eventCount = 0;
        int todoCount = 0;
        int cancelledCount = 0;
        int overrideCount = 0;

        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writer.write(String.join(",", CSV_HEADERS));
            writer.write('\n');

            for (Map<String, Object> item : cal.items) {
                String type = String.valueOf(item.getOrDefault("type", "VEVENT"));
                if ("VTODO".equals(type)) todoCount++;
                else eventCount++;

                String uid = str(item.get("uid"));
                String uidLabel = uid.isEmpty() ? "(no-uid)" : uid;
                String status = str(item.get("status"));
                if ("CANCELLED".equalsIgnoreCase(status)) cancelledCount++;
                if (item.get("recurrence_id") != null && !str(item.get("recurrence_id")).isEmpty()) {
                    overrideCount++;
                }

                @SuppressWarnings("unchecked")
                List<Map<String, Object>> attendees = (List<Map<String, Object>>) item.get("attendees");
                String attendeesStr = formatAttendeesForCsv(attendees);
                String attendeesRoleStr = formatAttendeeFieldForCsv(attendees, "role");
                String attendeesStatusStr = formatAttendeeFieldForCsv(attendees, "partstat");

                @SuppressWarnings("unchecked")
                List<String> exdates = (List<String>) item.get("exdates");
                String exdatesStr = exdates == null ? "" : String.join("; ", exdates);

                @SuppressWarnings("unchecked")
                Map<String, Object> organizerMap = (Map<String, Object>) item.get("organizer");
                String organizerStr = formatOrganizerForCsv(organizerMap);

                @SuppressWarnings("unchecked")
                List<Map<String, Object>> alarms = (List<Map<String, Object>>) item.get("alarms");
                String alarmTriggerStr = formatAlarmTriggersForCsv(alarms);

                String[] row = {
                        uid,
                        str(item.get("summary")),
                        str(item.get("start")),
                        str(item.get("end")),
                        Boolean.TRUE.equals(item.get("all_day")) ? "TRUE" : "FALSE",
                        str(item.get("timezone")),
                        str(item.get("location")),
                        str(item.get("description")),
                        status,
                        organizerStr,
                        attendeesStr,
                        attendeesRoleStr,
                        attendeesStatusStr,
                        str(item.get("rrule")),
                        str(item.get("recurrence_id")),
                        exdatesStr,
                        alarmTriggerStr,
                        str(item.get("due")),
                        str(item.get("priority")),
                        str(item.get("percent_complete")),
                        str(item.get("dtstamp"))
                };

                for (int i = 0; i < row.length; i++) {
                    if (i > 0) writer.write(',');
                    writer.write(escapeCsvCell(row[i]));
                }
                writer.write('\n');

                collectItemCsvWarnings(uidLabel, item, warnings);
            }
        }

        return new IcsConversionReport(eventCount, todoCount, cancelledCount, overrideCount, warnings);
    }

    public static IcsConversionReport convertIcsToJson(Path source, Path target, ObjectMapper mapper) throws IOException {
        ParsedCalendar cal = parseIcs(source);
        int eventCount = 0;
        int todoCount = 0;
        int cancelledCount = 0;
        int overrideCount = 0;

        for (Map<String, Object> item : cal.items) {
            if ("VTODO".equals(item.get("type"))) todoCount++;
            else eventCount++;
            if ("CANCELLED".equalsIgnoreCase(str(item.get("status")))) cancelledCount++;
            if (item.get("recurrence_id") != null && !str(item.get("recurrence_id")).isEmpty()) {
                overrideCount++;
            }
        }

        Map<String, Object> root = new LinkedHashMap<>();
        root.put("prodid", cal.prodid);
        root.put("version", cal.version);
        root.put("method", cal.method);
        root.put("timezones", cal.timezones);
        root.put("raw_properties", cal.rawProperties);
        root.put("events", cal.items);

        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            mapper.writeValue(writer, root);
        }
        if (!cal.warnings.isEmpty()) {
            log.warn("ICS -> JSON warnings for {}: {}", fileNameOf(source), cal.warnings);
        }
        return new IcsConversionReport(eventCount, todoCount, cancelledCount, overrideCount, cal.warnings);
    }

    public static String extractIcsPlainTextSample(Path source, int maxBytes) throws IOException {
        ParsedCalendar cal = parseIcs(source);
        StringBuilder sb = new StringBuilder();
        for (Map<String, Object> item : cal.items) {
            if (sb.length() >= maxBytes) break;
            appendSample(sb, str(item.get("summary")), maxBytes);
            appendSample(sb, str(item.get("location")), maxBytes);
            appendSample(sb, str(item.get("description")), maxBytes);
        }
        return sb.toString().trim();
    }

    private static void appendSample(StringBuilder sb, String value, int maxBytes) {
        if (value == null || value.isBlank() || sb.length() >= maxBytes) return;
        if (sb.length() > 0) sb.append('\n');
        sb.append(value.trim());
    }

    private static final class ParsedCalendar {
        String prodid = null;
        String version = null;
        String method = null;
        final List<Map<String, Object>> timezones = new ArrayList<>();
        final Map<String, Object> rawProperties = new LinkedHashMap<>();
        final List<Map<String, Object>> items = new ArrayList<>();
        final List<String> warnings = new ArrayList<>();
    }

    private static final class RawItemBuilder {
        final String type;
        String uid;
        String recurrenceId;
        String summary;
        ParsedDate dtstart;
        ParsedDate dtend;
        ParsedDate due;
        String dtstamp;
        Integer priority;
        Integer percentComplete;
        String location;
        String description;
        String status;
        Map<String, Object> organizer;
        final List<Map<String, Object>> attendees = new ArrayList<>();
        String rrule;
        final List<String> exdates = new ArrayList<>();
        final List<Map<String, Object>> alarms = new ArrayList<>();
        List<String> categories;
        final Map<String, Object> rawProperties = new LinkedHashMap<>();

        RawItemBuilder(String type) {
            this.type = type;
        }
    }

    private static ParsedCalendar parseIcs(Path source) throws IOException {
        String name = fileNameOf(source);
        List<String> unfolded = readUnfoldedLines(source);
        if (unfolded.isEmpty()) {
            throw new ConversionException("INVALID_CALENDAR_EVENT: Empty iCalendar file '" + name + "': no calendar data found.");
        }

        boolean sawVcalendar = false;
        boolean closedVcalendar = false;
        int unknownComponentDepth = 0;

        ParsedCalendar result = new ParsedCalendar();
        Map<String, Object> currentTimezone = null;
        List<Map<String, Object>> currentTzStandard = null;
        List<Map<String, Object>> currentTzDaylight = null;
        Map<String, Object> currentTzSubRaw = null;
        Map<String, Object> currentTzObservance = null;
        String currentTzObsType = null;
        Map<String, Object> currentTzObsRaw = null;
        Map<String, String> vtzFallbackOffsets = new LinkedHashMap<>();

        RawItemBuilder currentItem = null;
        Map<String, Object> currentAlarm = null;
        Map<String, Object> currentAlarmRaw = null;
        List<RawItemBuilder> builders = new ArrayList<>();

        for (String line : unfolded) {
            if (line.isBlank()) continue;
            ContentLine cl = parseContentLine(line);
            if (cl == null) {
                result.warnings.add("Skipped malformed iCalendar property line in " + name + ": " + line);
                log.warn("Skipped malformed iCalendar property line in {}: {}", name, line);
                continue;
            }

            String prop = cl.name;
            String val = cl.rawValue.trim();

            if ("BEGIN".equals(prop)) {
                String comp = val.toUpperCase(Locale.ROOT);
                if ("VCALENDAR".equals(comp)) {
                    sawVcalendar = true;
                } else if ("VTIMEZONE".equals(comp) && currentItem == null && currentTimezone == null) {
                    currentTimezone = new LinkedHashMap<>();
                    currentTzStandard = new ArrayList<>();
                    currentTzDaylight = new ArrayList<>();
                    currentTzSubRaw = new LinkedHashMap<>();
                    currentTimezone.put("tzid", null);
                    currentTimezone.put("standard", currentTzStandard);
                    currentTimezone.put("daylight", currentTzDaylight);
                    currentTimezone.put("raw_properties", currentTzSubRaw);
                } else if (("STANDARD".equals(comp) || "DAYLIGHT".equals(comp)) && currentTimezone != null) {
                    currentTzObsType = comp;
                    currentTzObservance = new LinkedHashMap<>();
                    currentTzObsRaw = new LinkedHashMap<>();
                    currentTzObservance.put("tzoffsetfrom", null);
                    currentTzObservance.put("tzoffsetto", null);
                    currentTzObservance.put("tzname", null);
                    currentTzObservance.put("dtstart", null);
                    currentTzObservance.put("rrule", null);
                    currentTzObservance.put("raw_properties", currentTzObsRaw);
                } else if (("VEVENT".equals(comp) || "VTODO".equals(comp)) && currentItem == null) {
                    currentItem = new RawItemBuilder(comp);
                } else if ("VALARM".equals(comp) && currentItem != null && currentAlarm == null) {
                    currentAlarm = new LinkedHashMap<>();
                    currentAlarmRaw = new LinkedHashMap<>();
                    currentAlarm.put("action", null);
                    currentAlarm.put("trigger", null);
                    currentAlarm.put("description", null);
                    currentAlarm.put("raw_properties", currentAlarmRaw);
                } else {
                    unknownComponentDepth++;
                }
                continue;
            }

            if ("END".equals(prop)) {
                String comp = val.toUpperCase(Locale.ROOT);
                if ("VALARM".equals(comp) && currentAlarm != null && currentItem != null) {
                    currentItem.alarms.add(currentAlarm);
                    currentAlarm = null;
                    currentAlarmRaw = null;
                } else if (currentTzObsType != null && currentTzObsType.equals(comp) && currentTimezone != null) {
                    if ("STANDARD".equals(comp)) {
                        currentTzStandard.add(currentTzObservance);
                        String tzid = str(currentTimezone.get("tzid"));
                        String offsetTo = str(currentTzObservance.get("tzoffsetto"));
                        if (!tzid.isEmpty() && !offsetTo.isEmpty() && !vtzFallbackOffsets.containsKey(tzid)) {
                            vtzFallbackOffsets.put(tzid, normalizeOffsetString(offsetTo));
                        }
                    } else {
                        currentTzDaylight.add(currentTzObservance);
                    }
                    currentTzObservance = null;
                    currentTzObsType = null;
                    currentTzObsRaw = null;
                } else if ("VTIMEZONE".equals(comp) && currentTimezone != null) {
                    result.timezones.add(currentTimezone);
                    currentTimezone = null;
                    currentTzStandard = null;
                    currentTzDaylight = null;
                    currentTzSubRaw = null;
                } else if (currentItem != null && comp.equals(currentItem.type)) {
                    builders.add(currentItem);
                    currentItem = null;
                } else if ("VCALENDAR".equals(comp)) {
                    closedVcalendar = true;
                } else if (unknownComponentDepth > 0) {
                    unknownComponentDepth--;
                }
                continue;
            }

            if (!sawVcalendar) {
                throw new ConversionException("INVALID_CALENDAR_EVENT: Invalid iCalendar file '" + name + "': missing BEGIN:VCALENDAR header.");
            }

            if (unknownComponentDepth > 0) {
                continue;
            }

            if (currentAlarm != null) {
                String unescaped = emptyToNull(unescapeIcsText(val));
                switch (prop) {
                    case "ACTION" -> currentAlarm.put("action", unescaped);
                    case "TRIGGER" -> currentAlarm.put("trigger", unescaped);
                    case "DESCRIPTION" -> currentAlarm.put("description", emptyToNull(unescapeIcsText(cl.rawValue)));
                    default -> currentAlarmRaw.put(prop.toLowerCase(Locale.ROOT), emptyToNull(unescapeIcsText(cl.rawValue)));
                }
                continue;
            }

            if (currentTzObservance != null) {
                switch (prop) {
                    case "TZOFFSETFROM" -> currentTzObservance.put("tzoffsetfrom", emptyToNull(val));
                    case "TZOFFSETTO" -> currentTzObservance.put("tzoffsetto", emptyToNull(val));
                    case "TZNAME" -> currentTzObservance.put("tzname", emptyToNull(unescapeIcsText(val)));
                    case "DTSTART" -> currentTzObservance.put("dtstart", parseIcsDate(val, cl.params).iso);
                    case "RRULE" -> currentTzObservance.put("rrule", emptyToNull(val));
                    default -> currentTzObsRaw.put(prop.toLowerCase(Locale.ROOT), emptyToNull(unescapeIcsText(val)));
                }
                continue;
            }

            if (currentTimezone != null) {
                if ("TZID".equals(prop)) {
                    currentTimezone.put("tzid", emptyToNull(unescapeIcsText(val)));
                } else {
                    currentTzSubRaw.put(prop.toLowerCase(Locale.ROOT), emptyToNull(unescapeIcsText(val)));
                }
                continue;
            }

            if (currentItem == null) {
                switch (prop) {
                    case "PRODID" -> result.prodid = emptyToNull(unescapeIcsText(val));
                    case "VERSION" -> result.version = emptyToNull(unescapeIcsText(val));
                    case "METHOD" -> result.method = emptyToNull(unescapeIcsText(val));
                    default -> result.rawProperties.put(prop.toLowerCase(Locale.ROOT), emptyToNull(unescapeIcsText(val)));
                }
                continue;
            }

            applyProperty(prop, cl.params, cl.rawValue, currentItem);
        }

        if (!sawVcalendar) {
            throw new ConversionException("INVALID_CALENDAR_EVENT: Invalid iCalendar file '" + name + "': missing BEGIN:VCALENDAR header.");
        }
        if (currentItem != null) {
            builders.add(currentItem);
            String warn = "Truncated component in " + name + ": missing END:" + currentItem.type;
            result.warnings.add(warn);
            log.warn(warn);
        } else if (!closedVcalendar) {
            String warn = "Missing END:VCALENDAR footer in " + name;
            result.warnings.add(warn);
            log.warn(warn);
        }

        if (builders.isEmpty()) {
            throw new ConversionException("NO_CALENDAR_EVENTS: No VEVENT or VTODO entries found in '" + name + "'.");
        }

        Set<String> seriesUids = new LinkedHashSet<>();
        for (RawItemBuilder b : builders) {
            if (b.uid != null && !b.uid.isEmpty() && (b.rrule != null || b.recurrenceId != null)) {
                seriesUids.add(b.uid);
            }
        }

        for (RawItemBuilder b : builders) {
            result.items.add(buildFinalItem(b, seriesUids, vtzFallbackOffsets));
        }
        return result;
    }

    private static void applyProperty(
            String prop,
            Map<String, String> params,
            String rawValue,
            RawItemBuilder item) {
        String trimmed = rawValue.trim();
        switch (prop) {
            case "UID" -> item.uid = emptyToNull(unescapeIcsText(trimmed));
            case "SUMMARY" -> item.summary = emptyToNull(unescapeIcsText(rawValue));
            case "DTSTART" -> item.dtstart = parseIcsDate(trimmed, params);
            case "DTEND" -> item.dtend = parseIcsDate(trimmed, params);
            case "DUE" -> item.due = parseIcsDate(trimmed, params);
            case "DTSTAMP" -> {
                String iso = parseIcsDate(trimmed, params).iso;
                item.dtstamp = iso;
                item.rawProperties.put("dtstamp", iso);
            }
            case "PRIORITY" -> item.priority = parseIntegerOrNull(trimmed);
            case "PERCENT-COMPLETE" -> item.percentComplete = parseIntegerOrNull(trimmed);
            case "LOCATION" -> item.location = emptyToNull(unescapeIcsText(rawValue));
            case "DESCRIPTION" -> item.description = emptyToNull(unescapeIcsText(rawValue));
            case "STATUS" -> item.status = emptyToNull(unescapeIcsText(trimmed));
            case "ORGANIZER" -> {
                Map<String, Object> org = new LinkedHashMap<>();
                org.put("email", emptyToNull(stripMailto(trimmed)));
                org.put("cn", emptyToNull(unescapeOrNull(params.get("CN"))));
                item.organizer = org;
            }
            case "ATTENDEE" -> {
                Map<String, Object> att = new LinkedHashMap<>();
                att.put("email", emptyToNull(stripMailto(trimmed)));
                att.put("cn", emptyToNull(unescapeOrNull(params.get("CN"))));
                att.put("role", emptyToNull(unescapeOrNull(params.get("ROLE"))));
                att.put("partstat", emptyToNull(unescapeOrNull(params.get("PARTSTAT"))));
                item.attendees.add(att);
            }
            case "RRULE" -> item.rrule = emptyToNull(trimmed);
            case "EXDATE" -> {
                for (String token : trimmed.split(",")) {
                    if (!token.isBlank()) {
                        item.exdates.add(parseIcsDate(token.trim(), params).iso);
                    }
                }
            }
            case "RECURRENCE-ID" -> item.recurrenceId = parseIcsDate(trimmed, params).iso;
            case "CATEGORIES" -> {
                List<String> cats = new ArrayList<>();
                for (String c : splitUnescapedCommas(trimmed)) {
                    if (!c.isBlank()) cats.add(unescapeIcsText(c.trim()));
                }
                if (!cats.isEmpty()) item.categories = cats;
            }
            default -> item.rawProperties.put(prop.toLowerCase(Locale.ROOT), emptyToNull(unescapeIcsText(trimmed)));
        }
    }

    private static Map<String, Object> buildFinalItem(
            RawItemBuilder b,
            Set<String> seriesUids,
            Map<String, String> vtzFallbackOffsets) {
        Map<String, Object> item = new LinkedHashMap<>();
        boolean allDay = b.dtstart != null && b.dtstart.allDay;
        String startIso = b.dtstart != null ? b.dtstart.iso : null;
        String endIso = b.dtend != null ? b.dtend.iso : null;

        Boolean endExclusive = null;
        String endInclusive = null;
        if (allDay && endIso != null) {
            endExclusive = true;
            if (b.dtend.localDate != null) {
                endInclusive = b.dtend.localDate.minusDays(1).toString();
            }
        }

        String timezone = null;
        if (!allDay) {
            if (b.dtstart != null && b.dtstart.timezone != null) {
                timezone = b.dtstart.timezone;
            } else if (b.dtend != null && b.dtend.timezone != null) {
                timezone = b.dtend.timezone;
            } else if (b.due != null && b.due.timezone != null) {
                timezone = b.due.timezone;
            }
        }

        boolean floating = !allDay && b.dtstart != null && b.dtstart.floating && timezone == null;
        String utcOffset = null;
        if (!allDay && !floating && timezone != null) {
            LocalDateTime ref = b.dtstart != null && b.dtstart.localDateTime != null
                    ? b.dtstart.localDateTime
                    : (b.due != null ? b.due.localDateTime : null);
            utcOffset = resolveUtcOffset(timezone, ref, vtzFallbackOffsets);
        }

        boolean isOverride = b.recurrenceId != null;
        boolean inSeries = b.uid != null && !b.uid.isEmpty() && (isOverride || b.rrule != null || seriesUids.contains(b.uid));
        String seriesUid = inSeries ? b.uid : null;
        String originalStart = isOverride ? b.recurrenceId : null;
        String movedStart = isOverride ? startIso : null;

        item.put("type", b.type);
        item.put("uid", b.uid);
        item.put("series_uid", seriesUid);
        item.put("recurrence_id", b.recurrenceId);
        item.put("original_start", originalStart);
        item.put("moved_start", movedStart);
        item.put("summary", b.summary);
        item.put("start", startIso);
        item.put("end", endIso);
        item.put("end_exclusive", endExclusive);
        item.put("end_inclusive", endInclusive);
        item.put("all_day", allDay);
        item.put("timezone", timezone);
        item.put("utc_offset", utcOffset);
        item.put("floating", floating);
        item.put("due", b.due != null ? b.due.iso : null);
        item.put("priority", b.priority);
        item.put("percent_complete", b.percentComplete);
        item.put("location", b.location);
        item.put("description", b.description);
        item.put("status", b.status);
        item.put("organizer", b.organizer);
        item.put("attendees", b.attendees);
        item.put("rrule", b.rrule);
        item.put("exdates", b.exdates);
        item.put("alarms", b.alarms);
        item.put("categories", b.categories);
        item.put("dtstamp", b.dtstamp);
        item.put("raw_properties", b.rawProperties);
        return item;
    }

    private static String resolveUtcOffset(
            String timezone,
            LocalDateTime localRef,
            Map<String, String> vtzFallbackOffsets) {
        if ("UTC".equalsIgnoreCase(timezone)) {
            return "+00:00";
        }
        try {
            ZoneId zone = ZoneId.of(timezone);
            LocalDateTime ref = localRef != null ? localRef : LocalDateTime.now();
            ZoneOffset offset = zone.getRules().getOffset(ref);
            String id = offset.getId();
            return "Z".equals(id) ? "+00:00" : id;
        } catch (Exception ignored) {
            return vtzFallbackOffsets.getOrDefault(timezone, null);
        }
    }

    private static String normalizeOffsetString(String rawOffset) {
        if (rawOffset == null || rawOffset.isBlank()) return null;
        String clean = rawOffset.trim();
        if (clean.matches("^[+-]\\d{4}$")) {
            return clean.substring(0, 3) + ":" + clean.substring(3, 5);
        }
        if (clean.matches("^[+-]\\d{2}:\\d{2}$")) {
            return clean;
        }
        return clean;
    }

    @SuppressWarnings("unchecked")
    private static void collectItemCsvWarnings(String uidLabel, Map<String, Object> item, List<String> warnings) {
        Object cats = item.get("categories");
        if (cats instanceof List<?> catList && !catList.isEmpty()) {
            String msg = "ICS -> CSV [UID=" + uidLabel + "] omitted property 'CATEGORIES' not supported in CSV.";
            warnings.add(msg);
            log.warn(msg);
        }

        Object alarmsObj = item.get("alarms");
        if (alarmsObj instanceof List<?> alarmList && !alarmList.isEmpty()) {
            Set<String> omittedAlarmProps = new LinkedHashSet<>();
            for (Object aObj : alarmList) {
                if (!(aObj instanceof Map<?, ?> aMap)) continue;
                if (aMap.get("action") != null) omittedAlarmProps.add("VALARM.ACTION");
                if (aMap.get("description") != null) omittedAlarmProps.add("VALARM.DESCRIPTION");
                Object rawAlarm = aMap.get("raw_properties");
                if (rawAlarm instanceof Map<?, ?> ra) {
                    for (Object k : ra.keySet()) {
                        omittedAlarmProps.add("VALARM." + String.valueOf(k).toUpperCase(Locale.ROOT));
                    }
                }
            }
            for (String p : omittedAlarmProps) {
                String msg = "ICS -> CSV [UID=" + uidLabel + "] omitted property '" + p + "' not supported in CSV.";
                warnings.add(msg);
                log.warn(msg);
            }
        }

        Object rawObj = item.get("raw_properties");
        if (rawObj instanceof Map<?, ?> rawMap) {
            for (Object k : rawMap.keySet()) {
                String key = String.valueOf(k);
                if ("dtstamp".equalsIgnoreCase(key)) continue;
                String msg = "ICS -> CSV [UID=" + uidLabel + "] omitted property '" + key.toUpperCase(Locale.ROOT) + "' not supported in CSV.";
                warnings.add(msg);
                log.warn(msg);
            }
        }
    }

    private static String formatOrganizerForCsv(Map<String, Object> org) {
        if (org == null || org.isEmpty()) return "";
        String cn = str(org.get("cn"));
        String email = str(org.get("email"));
        if (!cn.isEmpty() && !email.isEmpty()) return cn + " <" + email + ">";
        return !email.isEmpty() ? email : cn;
    }

    private static String formatAttendeesForCsv(List<Map<String, Object>> attendees) {
        if (attendees == null || attendees.isEmpty()) return "";
        List<String> formatted = new ArrayList<>(attendees.size());
        for (Map<String, Object> a : attendees) {
            String email = str(a.get("email"));
            String cn = str(a.get("cn"));
            if (!cn.isEmpty() && !email.isEmpty()) formatted.add(cn + " <" + email + ">");
            else if (!email.isEmpty()) formatted.add(email);
            else if (!cn.isEmpty()) formatted.add(cn);
        }
        return String.join("; ", formatted);
    }

    private static String formatAttendeeFieldForCsv(List<Map<String, Object>> attendees, String field) {
        if (attendees == null || attendees.isEmpty()) return "";
        boolean anyPresent = false;
        List<String> values = new ArrayList<>(attendees.size());
        for (Map<String, Object> a : attendees) {
            String v = str(a.get(field));
            if (!v.isEmpty()) anyPresent = true;
            values.add(v);
        }
        return anyPresent ? String.join("; ", values) : "";
    }

    private static String formatAlarmTriggersForCsv(List<Map<String, Object>> alarms) {
        if (alarms == null || alarms.isEmpty()) return "";
        List<String> triggers = new ArrayList<>();
        for (Map<String, Object> a : alarms) {
            String trig = str(a.get("trigger"));
            if (!trig.isEmpty()) triggers.add(trig);
        }
        return String.join("; ", triggers);
    }

    private static ParsedDate parseIcsDate(String raw, Map<String, String> params) {
        String tzParam = emptyToNull(params.get("TZID"));
        boolean valueIsDate = "DATE".equalsIgnoreCase(params.getOrDefault("VALUE", ""));
        Matcher dateMatcher = COMPACT_DATE.matcher(raw);
        if (valueIsDate || dateMatcher.matches()) {
            if (dateMatcher.matches()) {
                int y = Integer.parseInt(dateMatcher.group(1));
                int m = Integer.parseInt(dateMatcher.group(2));
                int d = Integer.parseInt(dateMatcher.group(3));
                LocalDate ld = LocalDate.of(y, m, d);
                return new ParsedDate(ld.toString(), true, null, false, ld, null);
            }
            return new ParsedDate(raw, true, null, false, null, null);
        }
        Matcher dtMatcher = COMPACT_DATE_TIME.matcher(raw);
        if (dtMatcher.matches()) {
            int y = Integer.parseInt(dtMatcher.group(1));
            int mo = Integer.parseInt(dtMatcher.group(2));
            int d = Integer.parseInt(dtMatcher.group(3));
            int h = Integer.parseInt(dtMatcher.group(4));
            int mi = Integer.parseInt(dtMatcher.group(5));
            int s = Integer.parseInt(dtMatcher.group(6));
            boolean isUtc = dtMatcher.group(7) != null;
            LocalDateTime ldt = LocalDateTime.of(y, mo, d, h, mi, s);
            String iso = String.format(Locale.ROOT, "%04d-%02d-%02dT%02d:%02d:%02d%s",
                    y, mo, d, h, mi, s, isUtc ? "Z" : "");
            String effTz = isUtc ? "UTC" : tzParam;
            boolean floating = !isUtc && tzParam == null;
            return new ParsedDate(iso, false, effTz, floating, ldt.toLocalDate(), ldt);
        }
        boolean isUtc = raw.endsWith("Z") || raw.endsWith("z");
        String effTz = isUtc ? "UTC" : tzParam;
        return new ParsedDate(raw, false, effTz, !isUtc && tzParam == null, null, null);
    }

    private static List<String> readUnfoldedLines(Path source) throws IOException {
        List<String> lines = new ArrayList<>();
        try (BufferedReader reader = Files.newBufferedReader(source, StandardCharsets.UTF_8)) {
            String line;
            boolean first = true;
            StringBuilder current = null;
            while ((line = reader.readLine()) != null) {
                if (first) {
                    if (line.startsWith("\uFEFF")) line = line.substring(1);
                    first = false;
                }
                if ((line.startsWith(" ") || line.startsWith("\t")) && current != null) {
                    current.append(line.substring(1));
                } else {
                    if (current != null) lines.add(current.toString());
                    current = new StringBuilder(line);
                }
            }
            if (current != null) lines.add(current.toString());
        }
        return lines;
    }

    private static ContentLine parseContentLine(String line) {
        boolean inQuotes = false;
        int colonIdx = -1;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') inQuotes = !inQuotes;
            else if (ch == ':' && !inQuotes) {
                colonIdx = i;
                break;
            }
        }
        if (colonIdx <= 0) return null;

        String left = line.substring(0, colonIdx);
        String value = line.substring(colonIdx + 1);
        List<String> segments = splitRespectingQuotes(left, ';');
        if (segments.isEmpty() || segments.get(0).isBlank()) return null;

        String name = segments.get(0).trim().toUpperCase(Locale.ROOT);
        Map<String, String> params = new LinkedHashMap<>();
        for (int i = 1; i < segments.size(); i++) {
            String seg = segments.get(i);
            int eq = seg.indexOf('=');
            if (eq > 0) {
                String pk = seg.substring(0, eq).trim().toUpperCase(Locale.ROOT);
                String pv = stripQuotes(seg.substring(eq + 1).trim());
                params.put(pk, pv);
            }
        }
        return new ContentLine(name, params, value);
    }

    private static List<String> splitRespectingQuotes(String s, char delim) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"') inQuotes = !inQuotes;
            if (c == delim && !inQuotes) {
                out.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        out.add(cur.toString());
        return out;
    }

    private static List<String> splitUnescapedCommas(String raw) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c == '\\' && i + 1 < raw.length()) {
                cur.append(c).append(raw.charAt(++i));
            } else if (c == ',') {
                out.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        out.add(cur.toString());
        return out;
    }

    static String unescapeIcsText(String value) {
        if (value == null || value.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(value.length());
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\\' && i + 1 < value.length()) {
                char next = value.charAt(i + 1);
                switch (next) {
                    case 'n', 'N' -> { sb.append('\n'); i++; }
                    case ',', ';', '\\' -> { sb.append(next); i++; }
                    default -> sb.append(c);
                }
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    private static Integer parseIntegerOrNull(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String emptyToNull(String s) {
        return (s == null || s.isEmpty()) ? null : s;
    }

    private static String unescapeOrNull(String s) {
        if (s == null || s.isEmpty()) return null;
        return unescapeIcsText(s);
    }

    private static String stripQuotes(String s) {
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) {
            return s.substring(1, s.length() - 1);
        }
        return s;
    }

    private static String stripMailto(String s) {
        if (s.regionMatches(true, 0, "mailto:", 0, 7)) {
            return s.substring(7).trim();
        }
        return s;
    }

    private static String escapeCsvCell(String v) {
        if (v == null || v.isEmpty()) return "";
        boolean needsQuotes = v.contains(",") || v.contains("\"") || v.contains("\n") || v.contains("\r");
        if (!needsQuotes) return v;
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String fileNameOf(Path p) {
        return p == null || p.getFileName() == null ? "input.ics" : p.getFileName().toString();
    }
}
