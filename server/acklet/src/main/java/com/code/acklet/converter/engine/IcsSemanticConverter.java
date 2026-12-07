package com.code.acklet.converter.engine;

import com.code.acklet.converter.engine.SemanticJsonDetector.*;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.JsonNode;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Semantic JSON -> RFC 5545 iCalendar (.ics) converter backed by SemanticJsonDetector.
 */
final class IcsSemanticConverter {

    private static final DateTimeFormatter ICS_UTC_FMT = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
            .withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter ICS_LOCAL_FMT = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss");
    private static final DateTimeFormatter ICS_DATE_FMT = DateTimeFormatter.BASIC_ISO_DATE;

    private static final Set<String> NON_EVENT_SUMMARY_CONTEXT = Set.of(
            "organizer", "host", "attendee", "attendees", "participant", "participants",
            "invitee", "invitees", "guest", "guests", "venue", "location", "place",
            "reminder", "reminders", "alarm", "alarms"
    );

    private static final SemanticFieldSpec SUMMARY_SPEC = new SemanticFieldSpec(
            "summary",
            List.of("summary", "event_title", "event_name", "meeting_name", "meeting_title",
                    "subject", "title", "topic", "headline", "agenda_item", "session_name",
                    "appointment_title", "appointment_name", "task_title", "name", "label"),
            List.of(Set.of("event", "title"), Set.of("event", "name"), Set.of("meeting", "name"),
                    Set.of("meeting", "title"), Set.of("appointment", "title"), Set.of("calendar", "summary")),
            Set.of(),
            NON_EVENT_SUMMARY_CONTEXT,
            Set.of("file", "host", "organizer", "venue", "calendar"),
            ValueShape.TEXT,
            1.0
    );

    private static final SemanticFieldSpec START_SPEC = new SemanticFieldSpec(
            "start",
            List.of("dtstart", "start", "start_time", "start_date", "start_datetime", "start_at",
                    "starts_at", "begins_at", "begin", "begin_time", "begin_date", "scheduled_start",
                    "scheduled_at", "commences_at", "kickoff", "event_start", "meeting_start",
                    "from_time", "from", "when", "date", "due", "due_date", "due_at", "scheduled_date"),
            List.of(Set.of("start", "time"), Set.of("start", "date"), Set.of("begin", "time"),
                    Set.of("scheduled", "start"), Set.of("event", "date"), Set.of("meeting", "start"),
                    Set.of("due", "date")),
            Set.of("timing", "schedule", "time", "period"),
            Set.of("reminder", "reminders", "alarm", "alarms", "created", "updated", "exported"),
            Set.of("created", "updated", "modified", "exported", "imported", "deleted", "birth", "dob"),
            ValueShape.DATE_TIME,
            1.5
    );

    private static final SemanticFieldSpec END_SPEC = new SemanticFieldSpec(
            "end",
            List.of("dtend", "end", "end_time", "end_date", "end_datetime", "end_at", "ends_at",
                    "scheduled_finish", "scheduled_end", "finishes_at", "finish_time", "finish",
                    "until", "to_time", "to", "event_end", "meeting_end", "deadline", "completed_at"),
            List.of(Set.of("end", "time"), Set.of("end", "date"), Set.of("finish", "time"),
                    Set.of("scheduled", "finish"), Set.of("scheduled", "end"), Set.of("meeting", "end")),
            Set.of("timing", "schedule", "time", "period"),
            Set.of("reminder", "reminders", "alarm", "alarms"),
            Set.of("created", "updated", "modified", "exported"),
            ValueShape.DATE_TIME,
            1.2
    );

    private static final SemanticFieldSpec DURATION_SPEC = new SemanticFieldSpec(
            "duration",
            List.of("duration", "duration_minutes", "duration_mins", "length_minutes",
                    "duration_hours", "duration_seconds", "duration_ms"),
            List.of(Set.of("duration", "minutes"), Set.of("event", "duration"), Set.of("meeting", "length")),
            Set.of("timing", "schedule"),
            Set.of("reminder", "reminders", "alarm", "alarms"),
            Set.of(),
            ValueShape.DURATION,
            1.0
    );

    private static final SemanticFieldSpec TIMEZONE_SPEC = new SemanticFieldSpec(
            "timezone",
            List.of("timezone", "time_zone", "tz", "tzid", "iana_timezone", "zone"),
            List.of(Set.of("time", "zone")),
            Set.of(),
            Set.of(),
            Set.of(),
            ValueShape.TEXT,
            1.0
    );

    private static final SemanticFieldSpec DESCRIPTION_SPEC = new SemanticFieldSpec(
            "description",
            List.of("description", "meeting_purpose", "event_details", "details", "agenda",
                    "notes", "note", "body", "purpose", "overview", "comments", "summary_notes"),
            List.of(Set.of("meeting", "purpose"), Set.of("event", "details"), Set.of("meeting", "agenda")),
            Set.of(),
            Set.of("reminder", "reminders", "alarm", "alarms"),
            Set.of(),
            ValueShape.TEXT,
            1.0
    );

    private static final SemanticFieldSpec LOCATION_SPEC = new SemanticFieldSpec(
            "location",
            List.of("location", "venue_name", "venue", "meeting_place", "place", "room",
                    "conference_room", "hall", "site", "where", "address", "street_address", "meeting_link"),
            List.of(Set.of("venue", "name"), Set.of("meeting", "place"), Set.of("conference", "room"),
                    Set.of("event", "location")),
            Set.of("venue", "location", "place"),
            Set.of("organizer", "attendees", "participants"),
            Set.of(),
            ValueShape.ANY,
            1.0
    );

    private static final SemanticFieldSpec URL_SPEC = new SemanticFieldSpec(
            "url",
            List.of("url", "link", "html_link", "meeting_url", "join_url", "event_url", "web_link"),
            List.of(Set.of("meeting", "url"), Set.of("event", "link"), Set.of("join", "url")),
            Set.of(),
            Set.of("organizer", "attendees"),
            Set.of(),
            ValueShape.URL,
            1.0
    );

    private static final SemanticFieldSpec STATUS_SPEC = new SemanticFieldSpec(
            "status",
            List.of("status", "event_status", "rsvp_status"),
            List.of(Set.of("event", "status")),
            Set.of(),
            Set.of("attendees", "participants"),
            Set.of(),
            ValueShape.TEXT,
            1.0
    );

    private static final SemanticFieldSpec RRULE_SPEC = new SemanticFieldSpec(
            "rrule",
            List.of("rrule", "recurrence_rule", "recurrence", "repeat_rule"),
            List.of(Set.of("recurrence", "rule")),
            Set.of(),
            Set.of(),
            Set.of(),
            ValueShape.TEXT,
            1.0
    );

    private static final SemanticFieldSpec UID_SPEC = new SemanticFieldSpec(
            "uid",
            List.of("uid", "ical_uid", "event_id", "meeting_id", "appointment_id", "id", "uuid", "external_id"),
            List.of(Set.of("event", "id"), Set.of("meeting", "id")),
            Set.of(),
            Set.of("organizer", "attendees", "participants", "venue"),
            Set.of(),
            ValueShape.ANY,
            1.0
    );

    private IcsSemanticConverter() {}

    private record FormattedIcsDate(String propParams, String propValue, boolean dateOnly, Instant instant, LocalDate localDate) {}

    static void writeIcs(JsonNode tree, Path target) throws IOException {
        if (tree == null || tree.isNull() || tree.isMissingNode()) {
            throw new ConversionException("NO_CALENDAR_EVENTS: No calendar event fields found in empty JSON.");
        }

        DiscoveredEntities discovered = SemanticJsonDetector.discoverEntities(tree, Domain.ICS);
        List<JsonNode> rawEntities = discovered.entities();
        if (rawEntities.isEmpty()) {
            throw new ConversionException("NO_CALENDAR_EVENTS: No calendar event records found in JSON.");
        }

        ZoneId defaultZone = resolveZoneFromHints(discovered.parentScalarHints());
        String stampUtc = ICS_UTC_FMT.format(Instant.now());
        List<String> eventBlocks = new ArrayList<>();
        List<String> failureNotes = new ArrayList<>();

        for (int i = 0; i < rawEntities.size(); i++) {
            JsonNode entity = rawEntities.get(i);
            if (entity == null || !entity.isObject() || entity.isEmpty()) {
                failureNotes.add("Record #" + (i + 1) + " is not an event object");
                continue;
            }
            String block = buildIcsComponent(entity, i, rawEntities.size(), discovered.parentScalarHints(), defaultZone, stampUtc);
            eventBlocks.add(block);
        }

        if (eventBlocks.isEmpty()) {
            String detail = failureNotes.isEmpty()
                    ? "No calendar event fields (such as start date/time or summary) found in JSON."
                    : String.join("; ", failureNotes);
            throw new ConversionException("NO_CALENDAR_EVENTS: " + detail);
        }

        StringBuilder ics = new StringBuilder();
        appendIcsLine(ics, "BEGIN:VCALENDAR");
        appendIcsLine(ics, "VERSION:2.0");
        appendIcsLine(ics, "PRODID:-//Acklet//File Converter//EN");
        appendIcsLine(ics, "CALSCALE:GREGORIAN");
        appendIcsLine(ics, "METHOD:PUBLISH");
        if (discovered.wrapperTitle() != null && !discovered.wrapperTitle().isBlank()) {
            appendIcsLine(ics, "X-WR-CALNAME:" + escapeIcsText(discovered.wrapperTitle()));
        }
        if (defaultZone != null && !ZoneOffset.UTC.equals(defaultZone)) {
            appendIcsLine(ics, "X-WR-TIMEZONE:" + defaultZone.getId());
        }
        for (String block : eventBlocks) {
            ics.append(block);
        }
        appendIcsLine(ics, "END:VCALENDAR");
        Files.writeString(target, ics.toString(), StandardCharsets.UTF_8);
    }

    private static String buildIcsComponent(
            JsonNode item,
            int idx,
            int totalCount,
            Map<String, JsonNode> parentHints,
            ZoneId defaultZone,
            String stampUtc
    ) {
        List<CandidateField> candidates = SemanticJsonDetector.flattenCandidates(item, Domain.ICS);
        Set<String> consumedRoots = new HashSet<>();

        // Determine timezone on this event (fallback to parent defaultZone)
        ZoneId eventZone = defaultZone;
        Optional<DetectedMatch> tzMatch = SemanticJsonDetector.matchBest(candidates, TIMEZONE_SPEC);
        if (tzMatch.isPresent() && tzMatch.get().candidate().value().isTextual()) {
            ZoneId resolved = SemanticJsonDetector.resolveZoneId(tzMatch.get().candidate().value().asText());
            if (resolved != null) {
                eventZone = resolved;
                consumedRoots.add(rootKeyOf(tzMatch.get().candidate().path()));
            }
        }

        Optional<DetectedMatch> summaryMatch = SemanticJsonDetector.matchBest(candidates, SUMMARY_SPEC);
        String summary = summaryMatch.map(m -> m.candidate().value().asText().trim()).orElse(null);
        if (summaryMatch.isPresent()) consumedRoots.add(rootKeyOf(summaryMatch.get().candidate().path()));

        // Resolve DTSTART carefully (including split date + time fields)
        List<DetectedMatch> startMatches = SemanticJsonDetector.matchAll(candidates, START_SPEC);
        ParsedDateTime startParsed = resolveDateWithSplitSupport(item, candidates, startMatches, eventZone, parentHints, true, consumedRoots, idx);

        // Value-pattern fallback: scan all non-audit leaves for timestamp/date strings when keys are completely custom/random
        ParsedDateTime unmappedEndCandidate = null;
        if (startParsed == null || !startParsed.valid()) {
            record DateLeaf(CandidateField field, ParsedDateTime parsed) {}
            List<DateLeaf> discoveredDates = new ArrayList<>();
            for (CandidateField leaf : SemanticJsonDetector.flattenAllLeaves(item)) {
                String norm = leaf.normalizedLeafKey();
                if (SemanticJsonDetector.AUDIT_TIMESTAMP_KEYS.contains(norm) || consumedRoots.contains(rootKeyOf(leaf.path()))) {
                    continue;
                }
                List<String> exp = SemanticJsonDetector.expandTokens(leaf.leafTokens());
                if (exp.contains("birthday") || exp.contains("created") || exp.contains("updated")
                        || exp.contains("modified") || exp.contains("exported") || exp.contains("reminder") || exp.contains("alarm")) {
                    continue;
                }
                ParsedDateTime p = SemanticJsonDetector.parseDateTime(leaf.value(), eventZone);
                if (p.ambiguous()) {
                    startParsed = p;
                    consumedRoots.add(rootKeyOf(leaf.path()));
                    break;
                }
                if (p.valid()) {
                    discoveredDates.add(new DateLeaf(leaf, p));
                }
            }
            if (!discoveredDates.isEmpty() && (startParsed == null || !startParsed.valid())) {
                final ZoneId zoneForSort = eventZone;
                discoveredDates.sort(Comparator.comparing(dl -> comparableEpoch(dl.parsed(), zoneForSort)));
                startParsed = discoveredDates.get(0).parsed();
                consumedRoots.add(rootKeyOf(discoveredDates.get(0).field().path()));
                if (discoveredDates.size() >= 2) {
                    unmappedEndCandidate = discoveredDates.get(discoveredDates.size() - 1).parsed();
                    consumedRoots.add(rootKeyOf(discoveredDates.get(discoveredDates.size() - 1).field().path()));
                }
            }
        }

        if (summary == null || summary.isBlank()) {
            for (CandidateField leaf : SemanticJsonDetector.flattenAllLeaves(item)) {
                if (consumedRoots.contains(rootKeyOf(leaf.path())) || !leaf.value().isTextual()) continue;
                String s = leaf.value().asText().trim();
                if (s.length() >= 2 && s.length() <= 100 && !s.contains("@") && !s.startsWith("http://") && !s.startsWith("https://")
                        && !SemanticJsonDetector.parseDateTime(leaf.value(), eventZone).valid()
                        && !SemanticJsonDetector.looksLikeStrongPhoneValue(leaf.value())
                        && SemanticJsonDetector.parseWktPoint(s) == null
                        && SemanticJsonDetector.parseGeoUri(s) == null) {
                    summary = s;
                    consumedRoots.add(rootKeyOf(leaf.path()));
                    break;
                }
            }
        }

        if (startParsed == null || !startParsed.valid()) {
            boolean hasStrongEventStructure = findSubNode(item, "attendees", "participants", "invitees",
                    "organizer", "host", "host_name", "venue", "venue_name", "meeting_place", "rrule") != null
                    || item.has("event_title") || item.has("meeting_name");
            if (startParsed != null && startParsed.ambiguous()) {
                String label = summary != null ? " (summary: '" + summary + "')" : "";
                throw new ConversionException("AMBIGUOUS_CALENDAR_DATE: Event #" + (idx + 1) + label + ": " + startParsed.errorDetail());
            }
            if (totalCount > 1 || hasStrongEventStructure) {
                String label = summary != null ? " (summary: '" + summary + "')" : "";
                String reason = (startParsed != null && startParsed.errorDetail() != null)
                        ? startParsed.errorDetail()
                        : "missing required start date/time field (e.g. start, start_time, scheduled_start, begins_at).";
                throw new ConversionException("INVALID_CALENDAR_EVENT: Event #" + (idx + 1) + label + " cannot be converted to ICS: " + reason);
            }
            throw new ConversionException("NO_CALENDAR_EVENTS: No calendar event fields (such as start date/time or summary) found in JSON.");
        }

        // Resolve DTEND or DURATION
        List<DetectedMatch> endMatches = SemanticJsonDetector.matchAll(candidates, END_SPEC);
        ParsedDateTime endParsed = resolveDateWithSplitSupport(item, candidates, endMatches, eventZone, parentHints, false, consumedRoots, idx);
        if ((endParsed == null || !endParsed.valid()) && unmappedEndCandidate != null) {
            endParsed = unmappedEndCandidate;
        }

        // Support time-only end string combined with start date (e.g. date="2026-12-01", start_time="09:00", end_time="10:30")
        if ((endParsed == null || !endParsed.valid()) && !endMatches.isEmpty() && endMatches.get(0).candidate().value().isTextual()) {
            String rawEnd = endMatches.get(0).candidate().value().asText().trim();
            LocalDate baseDate = startParsed.localDate() != null ? startParsed.localDate()
                    : (startParsed.instant() != null ? startParsed.instant().atZone(eventZone != null ? eventZone : ZoneOffset.UTC).toLocalDate() : null);
            if (baseDate != null && rawEnd.matches("^\\d{1,2}:\\d{2}(?::\\d{2})?$")) {
                String padded = rawEnd.length() <= 5 ? (rawEnd.length() == 4 ? "0" + rawEnd : rawEnd) + ":00" : rawEnd;
                endParsed = SemanticJsonDetector.parseDateTimeString(baseDate + "T" + padded, eventZone);
                consumedRoots.add(rootKeyOf(endMatches.get(0).candidate().path()));
            }
        }

        if (endParsed != null && endParsed.ambiguous()) {
            throw new ConversionException("AMBIGUOUS_CALENDAR_DATE: Event #" + (idx + 1) + " end date: " + endParsed.errorDetail());
        }

        FormattedIcsDate startFormatted = formatIcsDate(startParsed, eventZone);
        FormattedIcsDate endFormatted = null;

        if (endParsed != null && endParsed.valid()) {
            endFormatted = formatIcsDate(endParsed, eventZone);
            if (!validateChronology(startFormatted, endFormatted)) {
                throw new ConversionException("INVALID_CALENDAR_EVENT: Event #" + (idx + 1) + " has an end time ("
                        + endParsed.rawText() + ") earlier than its start time (" + startParsed.rawText() + ").");
            }
        } else {
            Optional<DetectedMatch> durMatch = SemanticJsonDetector.matchBest(candidates, DURATION_SPEC);
            if (durMatch.isPresent()) {
                Duration dur = parseDuration(durMatch.get().candidate());
                consumedRoots.add(rootKeyOf(durMatch.get().candidate().path()));
                if (dur != null && !dur.isNegative()) {
                    if (startFormatted.dateOnly() && startFormatted.localDate() != null) {
                        long days = Math.max(1, dur.toDays());
                        LocalDate endLd = startFormatted.localDate().plusDays(days);
                        endFormatted = new FormattedIcsDate(";VALUE=DATE", ICS_DATE_FMT.format(endLd), true, null, endLd);
                    } else if (startFormatted.instant() != null) {
                        Instant endInst = startFormatted.instant().plus(dur);
                        endFormatted = formatInstantOrZoned(endInst, startParsed.zoneId() != null ? startParsed.zoneId() : eventZone);
                    }
                }
            }
        }

        String rawType = readTextIgnoreCase(item, "component", "kind", "record_type", "entry_type", "type");
        boolean isTodo = "vtodo".equalsIgnoreCase(rawType) || "todo".equalsIgnoreCase(rawType) || "task".equalsIgnoreCase(rawType);
        String compType = isTodo ? "VTODO" : "VEVENT";

        if (endFormatted == null && !isTodo) {
            if (startFormatted.dateOnly() && startFormatted.localDate() != null) {
                LocalDate plus1d = startFormatted.localDate().plusDays(1);
                endFormatted = new FormattedIcsDate(";VALUE=DATE", ICS_DATE_FMT.format(plus1d), true, null, plus1d);
            } else if (startFormatted.instant() != null) {
                Instant plus1h = startFormatted.instant().plusSeconds(3600);
                endFormatted = formatInstantOrZoned(plus1h, startParsed.zoneId() != null ? startParsed.zoneId() : eventZone);
            }
        }

        Optional<DetectedMatch> uidMatch = SemanticJsonDetector.matchBest(candidates, UID_SPEC);
        String uid = uidMatch.map(m -> m.candidate().value().asText().trim()).orElse(null);
        if (uidMatch.isPresent()) consumedRoots.add(rootKeyOf(uidMatch.get().candidate().path()));
        if (uid == null || uid.isBlank()) {
            uid = "acklet-" + (idx + 1) + "-" + Math.abs(item.toString().hashCode()) + "@acklet.com";
        } else if (!uid.contains("@")) {
            uid = uid + "@acklet.com";
        }

        StringBuilder sb = new StringBuilder();
        appendIcsLine(sb, "BEGIN:" + compType);
        appendIcsLine(sb, "UID:" + escapeIcsText(uid));
        appendIcsLine(sb, "DTSTAMP:" + stampUtc);
        appendIcsLine(sb, "DTSTART" + startFormatted.propParams() + ":" + startFormatted.propValue());
        if (endFormatted != null) {
            String endProp = isTodo ? "DUE" : "DTEND";
            appendIcsLine(sb, endProp + endFormatted.propParams() + ":" + endFormatted.propValue());
        }
        appendIcsLine(sb, "SUMMARY:" + escapeIcsText(summary != null && !summary.isBlank() ? summary : "Event " + (idx + 1)));

        Optional<DetectedMatch> descMatch = SemanticJsonDetector.matchBest(candidates, DESCRIPTION_SPEC);
        if (descMatch.isPresent()) {
            String desc = descMatch.get().candidate().value().asText().trim();
            consumedRoots.add(rootKeyOf(descMatch.get().candidate().path()));
            if (!desc.isEmpty()) appendIcsLine(sb, "DESCRIPTION:" + escapeIcsText(desc));
        }

        String locationText = extractLocationText(item, candidates, consumedRoots);
        if (locationText != null && !locationText.isBlank()) {
            appendIcsLine(sb, "LOCATION:" + escapeIcsText(locationText));
        }

        appendOrganizer(sb, item, consumedRoots);
        appendAttendees(sb, item, consumedRoots);

        Optional<DetectedMatch> urlMatch = SemanticJsonDetector.matchBest(candidates, URL_SPEC);
        if (urlMatch.isPresent()) {
            consumedRoots.add(rootKeyOf(urlMatch.get().candidate().path()));
            String url = urlMatch.get().candidate().value().asText().trim();
            if (!url.isEmpty()) appendIcsLine(sb, "URL:" + url);
        }

        Optional<DetectedMatch> statusMatch = SemanticJsonDetector.matchBest(candidates, STATUS_SPEC);
        if (statusMatch.isPresent()) {
            consumedRoots.add(rootKeyOf(statusMatch.get().candidate().path()));
            String st = normalizeIcsStatus(statusMatch.get().candidate().value().asText());
            if (st != null) appendIcsLine(sb, "STATUS:" + st);
        }

        Optional<DetectedMatch> rruleMatch = SemanticJsonDetector.matchBest(candidates, RRULE_SPEC);
        if (rruleMatch.isPresent()) {
            consumedRoots.add(rootKeyOf(rruleMatch.get().candidate().path()));
            String rr = rruleMatch.get().candidate().value().asText().trim();
            if (!rr.isEmpty()) {
                if (rr.toUpperCase(Locale.ROOT).startsWith("RRULE:")) rr = rr.substring(6);
                appendIcsLine(sb, "RRULE:" + rr);
            }
        }

        appendCategoriesAndExtras(sb, item, consumedRoots);
        appendAlarms(sb, item, summary, consumedRoots);

        appendIcsLine(sb, "END:" + compType);
        return sb.toString();
    }

    private static ParsedDateTime resolveDateWithSplitSupport(
            JsonNode item,
            List<CandidateField> candidates,
            List<DetectedMatch> matches,
            ZoneId eventZone,
            Map<String, JsonNode> parentHints,
            boolean isStart,
            Set<String> consumedRoots,
            int idx
    ) {
        // Check first if there's an explicit time-only start_time + date-only date field pair (e.g. event_date="2026-12-03", start_time="09:00")
        if (isStart) {
            for (DetectedMatch m : matches) {
                JsonNode val = m.candidate().value();
                if (val.isTextual() && val.asText().trim().matches("^\\d{1,2}:\\d{2}(?::\\d{2})?$")) {
                    String dateStr = findDateOnlyString(item, candidates, parentHints);
                    if (dateStr != null) {
                        String t = val.asText().trim();
                        if (t.length() <= 5) t = (t.length() == 4 ? "0" + t : t) + ":00";
                        ParsedDateTime combined = SemanticJsonDetector.parseDateTimeString(dateStr + "T" + t, eventZone);
                        if (combined.valid()) {
                            consumedRoots.add(rootKeyOf(m.candidate().path()));
                            return combined;
                        }
                    }
                }
            }
        }
        for (DetectedMatch m : matches) {
            JsonNode val = m.candidate().value();
            ParsedDateTime parsed = SemanticJsonDetector.parseDateTime(val, eventZone);
            if (parsed.ambiguous()) {
                consumedRoots.add(rootKeyOf(m.candidate().path()));
                return parsed;
            }
            if (parsed.valid()) {
                consumedRoots.add(rootKeyOf(m.candidate().path()));
                return parsed;
            }
        }
        return matches.isEmpty() ? null : SemanticJsonDetector.parseDateTime(matches.get(0).candidate().value(), eventZone);
    }

    private static Instant comparableEpoch(ParsedDateTime p, ZoneId fallbackZone) {
        if (p.instant() != null) return p.instant();
        if (p.localDateTime() != null) {
            return p.localDateTime().atZone(fallbackZone != null ? fallbackZone : ZoneOffset.UTC).toInstant();
        }
        if (p.localDate() != null) {
            return p.localDate().atStartOfDay(fallbackZone != null ? fallbackZone : ZoneOffset.UTC).toInstant();
        }
        return Instant.MAX;
    }

    private static String findDateOnlyString(JsonNode item, List<CandidateField> candidates, Map<String, JsonNode> parentHints) {
        for (CandidateField c : candidates) {
            if (c.value().isTextual()) {
                String s = c.value().asText().trim();
                if (s.matches("^\\d{4}-\\d{2}-\\d{2}$")) return s;
            }
        }
        if (parentHints != null) {
            for (JsonNode hint : parentHints.values()) {
                if (hint != null && hint.isTextual() && hint.asText().trim().matches("^\\d{4}-\\d{2}-\\d{2}$")) {
                    return hint.asText().trim();
                }
            }
        }
        return null;
    }

    private static FormattedIcsDate formatIcsDate(ParsedDateTime parsed, ZoneId eventZone) {
        if (parsed.dateOnly() && parsed.localDate() != null) {
            return new FormattedIcsDate(";VALUE=DATE", ICS_DATE_FMT.format(parsed.localDate()), true, null, parsed.localDate());
        }
        ZoneId effectiveZone = parsed.zoneId() != null ? parsed.zoneId() : eventZone;
        if (effectiveZone != null && !ZoneOffset.UTC.equals(effectiveZone) && parsed.localDateTime() != null) {
            Instant inst = parsed.instant() != null ? parsed.instant() : parsed.localDateTime().atZone(effectiveZone).toInstant();
            return new FormattedIcsDate(";TZID=" + effectiveZone.getId(), ICS_LOCAL_FMT.format(parsed.localDateTime()), false, inst, parsed.localDate());
        }
        if (parsed.instant() != null) {
            return new FormattedIcsDate("", ICS_UTC_FMT.format(parsed.instant()), false, parsed.instant(), null);
        }
        Instant inst = parsed.localDateTime().toInstant(ZoneOffset.UTC);
        return new FormattedIcsDate("", ICS_LOCAL_FMT.format(parsed.localDateTime()), false, inst, parsed.localDate());
    }

    private static FormattedIcsDate formatInstantOrZoned(Instant inst, ZoneId zone) {
        if (zone != null && !ZoneOffset.UTC.equals(zone)) {
            LocalDateTime ldt = LocalDateTime.ofInstant(inst, zone);
            return new FormattedIcsDate(";TZID=" + zone.getId(), ICS_LOCAL_FMT.format(ldt), false, inst, ldt.toLocalDate());
        }
        return new FormattedIcsDate("", ICS_UTC_FMT.format(inst), false, inst, null);
    }

    private static boolean validateChronology(FormattedIcsDate start, FormattedIcsDate end) {
        if (start.dateOnly() && end.dateOnly() && start.localDate() != null && end.localDate() != null) {
            return !end.localDate().isBefore(start.localDate());
        }
        if (start.instant() != null && end.instant() != null) {
            return !end.instant().isBefore(start.instant());
        }
        return true;
    }

    private static Duration parseDuration(CandidateField field) {
        JsonNode val = field.value();
        String normKey = field.normalizedLeafKey();
        if (val.isNumber()) {
            double num = val.asDouble();
            if (normKey.contains("hour")) return Duration.ofMinutes(Math.round(num * 60));
            if (normKey.contains("sec")) return Duration.ofSeconds(Math.round(num));
            return Duration.ofMinutes(Math.round(num));
        }
        if (!val.isTextual()) return null;
        String s = val.asText().trim();
        if (s.toUpperCase(Locale.ROOT).startsWith("PT")) {
            try {
                return Duration.parse(s.toUpperCase(Locale.ROOT));
            } catch (Exception ignored) {
                return null;
            }
        }
        if (s.matches("^\\d+$")) {
            return Duration.ofMinutes(Long.parseLong(s));
        }
        Matcher m = Pattern.compile("(?:(\\d+)\\s*h(?:ours?|rs?)?)?\\s*(?:(\\d+)\\s*m(?:in(?:utes?)?)?)?", Pattern.CASE_INSENSITIVE).matcher(s);
        if (m.matches() && (m.group(1) != null || m.group(2) != null)) {
            long mins = (m.group(1) != null ? Long.parseLong(m.group(1)) * 60 : 0)
                    + (m.group(2) != null ? Long.parseLong(m.group(2)) : 0);
            return Duration.ofMinutes(mins);
        }
        return null;
    }

    private static String extractLocationText(JsonNode item, List<CandidateField> candidates, Set<String> consumedRoots) {
        // First look for explicit venue/location sub-object so we can compose multi-part address cleanly
        for (String key : List.of("location", "venue", "meeting_place", "place", "site")) {
            JsonNode locNode = findFieldByNormalizedName(item, key);
            if (locNode != null) {
                consumedRoots.add(key);
                if (locNode.isTextual() && !locNode.asText().isBlank()) return locNode.asText().trim();
                if (locNode.isObject()) {
                    List<String> parts = new ArrayList<>();
                    for (String sub : List.of("name", "venue_name", "label", "room", "address", "street", "street_address", "city", "country")) {
                        String v = readTextIgnoreCase(locNode, sub);
                        if (v != null && !v.isBlank() && !parts.contains(v)) parts.add(v);
                    }
                    if (!parts.isEmpty()) return String.join(", ", parts);
                }
            }
        }
        Optional<DetectedMatch> locMatch = SemanticJsonDetector.matchBest(candidates, LOCATION_SPEC);
        if (locMatch.isPresent() && locMatch.get().candidate().value().isValueNode()) {
            consumedRoots.add(rootKeyOf(locMatch.get().candidate().path()));
            return locMatch.get().candidate().value().asText().trim();
        }
        return null;
    }

    private static void appendOrganizer(StringBuilder sb, JsonNode item, Set<String> consumedRoots) {
        JsonNode orgNode = findSubNode(item, "organizer", "host", "chair", "coordinator", "presenter");
        String hostName = readTextIgnoreCase(item, "host_name", "organizer_name", "created_by", "owner");
        String hostEmail = readTextIgnoreCase(item, "host_email", "organizer_email");

        if (orgNode != null) {
            if (orgNode.isTextual()) {
                PersonRef parsed = parsePersonString(orgNode.asText());
                if (hostName == null) hostName = parsed.name();
                if (hostEmail == null) hostEmail = parsed.email();
            } else if (orgNode.isObject()) {
                if (hostName == null) hostName = readTextIgnoreCase(orgNode, "name", "fullName", "full_name", "displayName", "host_name");
                if (hostEmail == null) hostEmail = readTextIgnoreCase(orgNode, "email", "mail", "emailAddress", "host_email");
            }
        }
        markConsumedKeys(item, consumedRoots, Set.of("organizer", "host", "host_name", "host_email", "organizer_name", "organizer_email", "created_by", "chair", "coordinator", "presenter"));

        if ((hostName == null || hostName.isBlank()) && (hostEmail == null || hostEmail.isBlank())) return;

        String mailto = (hostEmail != null && SemanticJsonDetector.looksLikeEmailString(hostEmail))
                ? SemanticJsonDetector.extractEmailFromMailto(hostEmail)
                : sanitizeCalAddressPlaceholder(hostName);
        StringBuilder line = new StringBuilder("ORGANIZER");
        if (hostName != null && !hostName.isBlank()) {
            line.append(";CN=").append(escapeParamValue(hostName));
        }
        line.append(":mailto:").append(mailto);
        appendIcsLine(sb, line.toString());
    }

    private static void appendAttendees(StringBuilder sb, JsonNode item, Set<String> consumedRoots) {
        JsonNode attNode = findSubNode(item, "attendees", "participants", "invitees", "guests", "members");
        if (attNode == null || attNode.isNull()) {
            // Value-pattern fallback: collect emails from any non-consumed field under arbitrary keys
            Set<String> seen = new LinkedHashSet<>();
            for (CandidateField leaf : SemanticJsonDetector.flattenAllLeaves(item)) {
                if (consumedRoots.contains(rootKeyOf(leaf.path())) || !leaf.value().isTextual()) continue;
                for (String email : SemanticJsonDetector.extractEmailsFromText(leaf.value().asText())) {
                    if (seen.add(email.toLowerCase(Locale.ROOT))) {
                        appendIcsLine(sb, "ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:" + email);
                        if (leaf.value().asText().trim().equalsIgnoreCase(email)) {
                            consumedRoots.add(rootKeyOf(leaf.path()));
                        }
                    }
                }
            }
            return;
        }
        markConsumedKeys(item, consumedRoots, Set.of("attendees", "participants", "invitees", "guests", "members"));

        List<JsonNode> list = new ArrayList<>();
        if (attNode.isArray()) {
            attNode.forEach(list::add);
        } else if (attNode.isTextual()) {
            for (String part : attNode.asText().split(",")) {
                if (!part.isBlank()) {
                    list.add(com.fasterxml.jackson.databind.node.TextNode.valueOf(part.trim()));
                }
            }
        } else if (attNode.isObject()) {
            list.add(attNode);
        }

        for (JsonNode entry : list) {
            String name = null;
            String email = null;
            String role = null;
            String partstat = null;
            if (entry.isTextual()) {
                PersonRef p = parsePersonString(entry.asText());
                name = p.name();
                email = p.email();
            } else if (entry.isObject()) {
                name = readTextIgnoreCase(entry, "name", "fullName", "full_name", "displayName", "cn");
                email = readTextIgnoreCase(entry, "email", "mail", "emailAddress", "email_address");
                role = normalizeAttendeeRole(readTextIgnoreCase(entry, "role", "optional"));
                partstat = normalizePartStat(readTextIgnoreCase(entry, "status", "partstat", "responseStatus", "rsvp"));
            }
            if ((name == null || name.isBlank()) && (email == null || email.isBlank())) continue;
            String mailto = (email != null && SemanticJsonDetector.looksLikeEmailString(email))
                    ? SemanticJsonDetector.extractEmailFromMailto(email)
                    : sanitizeCalAddressPlaceholder(name);

            StringBuilder line = new StringBuilder("ATTENDEE");
            line.append(";ROLE=").append(role != null ? role : "REQ-PARTICIPANT");
            if (partstat != null) line.append(";PARTSTAT=").append(partstat);
            if (name != null && !name.isBlank()) line.append(";CN=").append(escapeParamValue(name));
            line.append(":mailto:").append(mailto);
            appendIcsLine(sb, line.toString());
        }
    }

    private static void appendAlarms(StringBuilder sb, JsonNode item, String eventSummary, Set<String> consumedRoots) {
        JsonNode remNode = findSubNode(item, "reminders", "reminder", "alarms", "alarm", "alerts", "alert",
                "notifications", "notify_before", "reminder_minutes", "alert_minutes", "minutes_before");
        if (remNode == null || remNode.isNull()) return;
        markConsumedKeys(item, consumedRoots, Set.of("reminders", "reminder", "alarms", "alarm", "alerts", "alert",
                "notifications", "notify_before", "reminder_minutes", "alert_minutes", "minutes_before"));

        List<JsonNode> items = new ArrayList<>();
        if (remNode.isArray()) remNode.forEach(items::add);
        else items.add(remNode);

        for (JsonNode r : items) {
            String trigger = null;
            String action = "DISPLAY";
            String desc = eventSummary != null && !eventSummary.isBlank() ? eventSummary : "Reminder";

            if (r.isNumber()) {
                trigger = "-PT" + Math.abs(r.asLong()) + "M";
            } else if (r.isTextual()) {
                trigger = normalizeAlarmTrigger(r.asText());
            } else if (r.isObject()) {
                JsonNode minNode = findFieldByNormalizedName(r, "minutes", "minutes_before", "offset_minutes", "trigger");
                if (minNode != null && minNode.isNumber()) {
                    trigger = "-PT" + Math.abs(minNode.asLong()) + "M";
                } else if (minNode != null && minNode.isTextual()) {
                    trigger = normalizeAlarmTrigger(minNode.asText());
                } else {
                    JsonNode hrs = findFieldByNormalizedName(r, "hours");
                    if (hrs != null && hrs.isNumber()) trigger = "-PT" + Math.abs(hrs.asLong()) + "H";
                }
                String m = readTextIgnoreCase(r, "method", "action", "type");
                if ("email".equalsIgnoreCase(m)) action = "EMAIL";
                String d = readTextIgnoreCase(r, "description", "message", "summary");
                if (d != null && !d.isBlank()) desc = d;
            }
            if (trigger == null) continue;
            appendIcsLine(sb, "BEGIN:VALARM");
            appendIcsLine(sb, "ACTION:" + action);
            appendIcsLine(sb, "TRIGGER:" + trigger);
            appendIcsLine(sb, "DESCRIPTION:" + escapeIcsText(desc));
            appendIcsLine(sb, "END:VALARM");
        }
    }

    private static void appendCategoriesAndExtras(StringBuilder sb, JsonNode item, Set<String> consumedRoots) {
        JsonNode catNode = findSubNode(item, "categories", "category", "tags");
        if (catNode != null) {
            markConsumedKeys(item, consumedRoots, Set.of("categories", "category", "tags"));
            List<String> cats = new ArrayList<>();
            if (catNode.isArray()) {
                catNode.forEach(el -> {
                    if (el.isValueNode() && !el.asText().isBlank()) cats.add(escapeIcsText(el.asText().trim()));
                });
            } else if (catNode.isTextual() && !catNode.asText().isBlank()) {
                cats.add(escapeIcsText(catNode.asText().trim()));
            }
            if (!cats.isEmpty()) appendIcsLine(sb, "CATEGORIES:" + String.join(",", cats));
        }

        // Preserve any extra scalar fields via standard RFC 5545 X- properties so source data isn't lost
        Iterator<Map.Entry<String, JsonNode>> fields = item.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> e = fields.next();
            String norm = SemanticJsonDetector.normalizeKey(e.getKey());
            if (consumedRoots.contains(norm) || "component".equals(norm) || "kind".equals(norm)) continue;
            JsonNode val = e.getValue();
            if (val != null && val.isValueNode() && !val.isNull()) {
                String text = val.asText().trim();
                if (!text.isEmpty()) {
                    String xKey = e.getKey().trim().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9-]", "-");
                    if (!xKey.isEmpty()) {
                        appendIcsLine(sb, "X-ACKLET-" + xKey + ":" + escapeIcsText(text));
                    }
                }
            }
        }
    }

    // ── Helper Utilities ──────────────────────────────────────────────────────

    private record PersonRef(String name, String email) {}

    private static PersonRef parsePersonString(String raw) {
        String s = raw == null ? "" : raw.trim();
        int lt = s.indexOf('<');
        int gt = s.indexOf('>');
        if (lt >= 0 && gt > lt) {
            String name = s.substring(0, lt).trim().replaceAll("^\"|\"$", "");
            String email = s.substring(lt + 1, gt).trim();
            return new PersonRef(name.isEmpty() ? null : name, email.isEmpty() ? null : email);
        }
        if (SemanticJsonDetector.looksLikeEmailString(s)) {
            return new PersonRef(null, SemanticJsonDetector.extractEmailFromMailto(s));
        }
        return new PersonRef(s.isEmpty() ? null : s, null);
    }

    private static String sanitizeCalAddressPlaceholder(String name) {
        String local = (name == null ? "user" : name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "."))
                .replaceAll("^\\.+|\\.+$", "");
        if (local.isEmpty()) local = "user";
        return local + "@acklet.invalid";
    }

    private static String normalizeAlarmTrigger(String raw) {
        String s = raw.trim().toUpperCase(Locale.ROOT);
        if (s.matches("^-?P(?:T.*|\\d+D.*)$")) {
            return s.startsWith("-") ? s : "-" + s;
        }
        Matcher m = Pattern.compile("^(\\d+)\\s*(M|MIN|MINS|MINUTE|MINUTES|H|HR|HRS|HOUR|HOURS|D|DAY|DAYS)$", Pattern.CASE_INSENSITIVE).matcher(s);
        if (m.matches()) {
            long n = Long.parseLong(m.group(1));
            String u = m.group(2).toUpperCase(Locale.ROOT);
            if (u.startsWith("D")) return "-P" + n + "D";
            if (u.startsWith("H")) return "-PT" + n + "H";
            return "-PT" + n + "M";
        }
        if (s.matches("^\\d+$")) return "-PT" + s + "M";
        return null;
    }

    private static String normalizeIcsStatus(String raw) {
        if (raw == null || raw.isBlank()) return null;
        return switch (raw.trim().toUpperCase(Locale.ROOT)) {
            case "TENTATIVE", "MAYBE" -> "TENTATIVE";
            case "CANCELLED", "CANCELED" -> "CANCELLED";
            case "CONFIRMED", "ACTIVE", "SCHEDULED" -> "CONFIRMED";
            default -> raw.trim().toUpperCase(Locale.ROOT).replaceAll("[^A-Z-]", "");
        };
    }

    private static String normalizeAttendeeRole(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        if (u.contains("CHAIR") || u.contains("ORGANIZER")) return "CHAIR";
        if (u.contains("OPT") || "TRUE".equals(u)) return "OPT-PARTICIPANT";
        if (u.contains("NON")) return "NON-PARTICIPANT";
        return "REQ-PARTICIPANT";
    }

    private static String normalizePartStat(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        if (u.startsWith("ACCEPT") || "YES".equals(u)) return "ACCEPTED";
        if (u.startsWith("DECLIN") || "NO".equals(u)) return "DECLINED";
        if (u.startsWith("TENT") || "MAYBE".equals(u)) return "TENTATIVE";
        return "NEEDS-ACTION";
    }

    private static ZoneId resolveZoneFromHints(Map<String, JsonNode> hints) {
        if (hints == null) return null;
        for (Map.Entry<String, JsonNode> e : hints.entrySet()) {
            String n = SemanticJsonDetector.normalizeKey(e.getKey());
            if (Set.of("timezone", "time_zone", "tz", "tzid", "iana_timezone", "zone").contains(n) && e.getValue().isTextual()) {
                ZoneId z = SemanticJsonDetector.resolveZoneId(e.getValue().asText());
                if (z != null) return z;
            }
        }
        return null;
    }

    private static JsonNode findSubNode(JsonNode obj, String... names) {
        if (obj == null || !obj.isObject()) return null;
        for (String name : names) {
            String normTarget = SemanticJsonDetector.normalizeKey(name);
            Iterator<Map.Entry<String, JsonNode>> fields = obj.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> e = fields.next();
                if (SemanticJsonDetector.normalizeKey(e.getKey()).equals(normTarget) && !e.getValue().isNull()) {
                    return e.getValue();
                }
            }
        }
        return null;
    }

    private static JsonNode findFieldByNormalizedName(JsonNode obj, String... names) {
        return findSubNode(obj, names);
    }

    private static String readTextIgnoreCase(JsonNode obj, String... names) {
        JsonNode node = findSubNode(obj, names);
        if (node != null && node.isValueNode()) {
            String s = node.asText().trim();
            return s.isEmpty() ? null : s;
        }
        return null;
    }

    private static void markConsumedKeys(JsonNode item, Set<String> consumedRoots, Set<String> keys) {
        Iterator<String> names = item.fieldNames();
        while (names.hasNext()) {
            String raw = names.next();
            if (keys.contains(SemanticJsonDetector.normalizeKey(raw))) {
                consumedRoots.add(SemanticJsonDetector.normalizeKey(raw));
            }
        }
    }

    private static String rootKeyOf(String path) {
        int dot = path.indexOf('.');
        String first = dot >= 0 ? path.substring(0, dot) : path;
        int brk = first.indexOf('[');
        if (brk >= 0) first = first.substring(0, brk);
        return SemanticJsonDetector.normalizeKey(first);
    }

    private static String escapeParamValue(String text) {
        String clean = text.replace("\"", "'").replace("\r", " ").replace("\n", " ");
        if (clean.contains(":") || clean.contains(";") || clean.contains(",")) {
            return "\"" + clean + "\"";
        }
        return clean;
    }

    private static void appendIcsLine(StringBuilder sb, String line) {
        byte[] bytes = line.getBytes(StandardCharsets.UTF_8);
        if (bytes.length <= 75) {
            sb.append(line).append("\r\n");
            return;
        }
        int pos = 0;
        int limit = 75;
        while (pos < line.length()) {
            int end = pos;
            int octetCount = 0;
            while (end < line.length()) {
                int cpLen = String.valueOf(line.charAt(end)).getBytes(StandardCharsets.UTF_8).length;
                if (octetCount + cpLen > limit && end > pos) break;
                octetCount += cpLen;
                end++;
            }
            if (pos > 0) sb.append(' ');
            sb.append(line, pos, end).append("\r\n");
            pos = end;
            limit = 74;
        }
    }

    private static String escapeIcsText(String text) {
        if (text == null) return "";
        return text.replace("\\", "\\\\")
                .replace("\r\n", "\\n")
                .replace("\n", "\\n")
                .replace("\r", "\\n")
                .replace(";", "\\;")
                .replace(",", "\\,");
    }
}
