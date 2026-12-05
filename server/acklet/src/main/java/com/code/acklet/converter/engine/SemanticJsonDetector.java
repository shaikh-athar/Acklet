package com.code.acklet.converter.engine;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shared semantic JSON field detection, normalization, confidence scoring,
 * and entity-discovery engine reused across ICS, GeoJSON, and VCF conversions.
 */
final class SemanticJsonDetector {

    enum Domain {
        ICS,
        GEOJSON,
        VCF
    }

    enum ValueShape {
        ANY,
        TEXT,
        EMAIL,
        PHONE,
        NUMBER_OR_COORD,
        LAT_COORD,
        LON_COORD,
        DATE_TIME,
        DURATION,
        URL
    }

    enum CoordinateHemisphere {
        NONE,
        NORTH,
        SOUTH,
        EAST,
        WEST
    }

    record SemanticFieldSpec(
            String slot,
            List<String> exactSynonyms,
            List<Set<String>> tokenPatterns,
            Set<String> preferredContext,
            Set<String> excludedContext,
            Set<String> excludedKeyTokens,
            ValueShape expectedShape,
            double priorityWeight
    ) {}

    record CandidateField(
            String path,
            String normalizedLeafKey,
            List<String> leafTokens,
            List<String> contextTokens,
            JsonNode value,
            int depth,
            boolean fromParentContext
    ) {}

    record DetectedMatch(
            String slot,
            CandidateField candidate,
            double confidence,
            boolean fuzzyFallback
    ) {}

    record DiscoveredEntities(
            List<JsonNode> entities,
            Map<String, JsonNode> parentScalarHints,
            String wrapperTitle,
            boolean hasPartialDomainSignals
    ) {}

    record ParsedCoordinate(
            double value,
            CoordinateHemisphere hemisphere,
            boolean valid,
            boolean outOfRange,
            String errorDetail
    ) {}

    record ParsedDateTime(
            boolean valid,
            boolean dateOnly,
            boolean ambiguous,
            Instant instant,
            LocalDate localDate,
            LocalDateTime localDateTime,
            ZoneId zoneId,
            String rawText,
            String errorDetail
    ) {}

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "^[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}$"
    );

    private static final Pattern EMBEDDED_EMAIL_PATTERN = Pattern.compile(
            "[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}"
    );

    private static final Pattern STRICT_FORMATTED_PHONE_PATTERN = Pattern.compile(
            "^(?:\\+[0-9]{1,4}[-\\s.]?|[(][0-9]{2,4}[)][-\\s.]?)(?:[0-9][-\\s./()]{0,2}){6,14}(?:(?:ext\\.?|x)\\s*[0-9]+)?$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern GEO_URI_PATTERN = Pattern.compile(
            "^geo:\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*,\\s*([+-]?\\d+(?:\\.\\d+)?)(?:\\s*,\\s*([+-]?\\d+(?:\\.\\d+)?))?(?:;.*)?$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Set<String> NON_PERSON_WORDS = Set.of(
            "room", "conference", "street", "avenue", "road", "boulevard", "suite", "floor", "building",
            "meeting", "calendar", "event", "conversion", "test", "summary", "description", "purpose",
            "location", "venue", "address", "office", "company", "department", "server", "client",
            "false", "true", "null", "undefined", "error", "warning", "pending", "active", "verified",
            "review", "standup", "roadmap", "architecture", "platform", "quarterly", "monthly", "sync"
    );

    private static final Pattern PHONE_CHAR_PATTERN = Pattern.compile(
            "^[+]?[(]?[0-9]{1,4}[)]?[-\\s./0-9]*(?:(?:ext\\.?|x)\\s*[0-9]+)?$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern DMS_PATTERN = Pattern.compile(
            "^([+-]?\\d+(?:\\.\\d+)?)\\s*[°d]\\s*(?:(\\d+(?:\\.\\d+)?)\\s*[′'m]\\s*(?:(\\d+(?:\\.\\d+)?)\\s*[″\"s])?)?\\s*([NSEW])?$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern DECIMAL_HEMI_PATTERN = Pattern.compile(
            "^([NSEW])?\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*(?:°|deg|degrees?)?\\s*([NSEW])?$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern SLASH_OR_DASH_DATE_PATTERN = Pattern.compile(
            "^(\\d{1,2})[/-](\\d{1,2})[/-](\\d{4})(?:[ T](\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?$"
    );

    private static final Pattern ISO_LOCAL_DATE_PATTERN = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final Pattern COMPACT_DATE_PATTERN = Pattern.compile("^\\d{8}$");
    private static final Pattern COMPACT_UTC_PATTERN = Pattern.compile("^\\d{8}T\\d{6}Z$");
    private static final Pattern COMPACT_LOCAL_PATTERN = Pattern.compile("^\\d{8}T\\d{6}$");

    static final Set<String> AUDIT_TIMESTAMP_KEYS = Set.of(
            "created_at", "created", "creation_date", "updated_at", "updated", "modified_at", "last_modified",
            "exported_at", "imported_at", "deleted_at", "synced_at", "timestamp_created", "last_login", "last_seen"
    );

    private static final Set<String> WRAPPER_NOISE_KEYS = Set.of(
            "data", "payload", "result", "results", "response", "body", "content", "meta", "metadata"
    );

    private static final Map<String, String> TOKEN_STEMS = Map.ofEntries(
            Map.entry("lat", "latitude"),
            Map.entry("lng", "longitude"),
            Map.entry("lon", "longitude"),
            Map.entry("long", "longitude"),
            Map.entry("deg", "degrees"),
            Map.entry("val", "value"),
            Map.entry("loc", "location"),
            Map.entry("addr", "address"),
            Map.entry("adr", "address"),
            Map.entry("strt", "start"),
            Map.entry("bgn", "begin"),
            Map.entry("evt", "event"),
            Map.entry("mtg", "meeting"),
            Map.entry("cal", "calendar"),
            Map.entry("desc", "description"),
            Map.entry("org", "organization"),
            Map.entry("corp", "corporate"),
            Map.entry("emp", "employee"),
            Map.entry("dept", "department"),
            Map.entry("tel", "telephone"),
            Map.entry("mob", "mobile"),
            Map.entry("num", "number"),
            Map.entry("no", "number"),
            Map.entry("nm", "name"),
            Map.entry("fn", "full"),
            Map.entry("dob", "birthday"),
            Map.entry("bday", "birthday"),
            Map.entry("tz", "timezone"),
            Map.entry("tzid", "timezone"),
            Map.entry("tm", "time"),
            Map.entry("dt", "date"),
            Map.entry("alt", "altitude"),
            Map.entry("elev", "elevation")
    );

    private static final List<DateTimeFormatter> NAMED_MONTH_FORMATTERS = List.of(
            new DateTimeFormatterBuilder().parseCaseInsensitive().appendPattern("MMM d, yyyy[ HH:mm[:ss]]").toFormatter(Locale.ENGLISH),
            new DateTimeFormatterBuilder().parseCaseInsensitive().appendPattern("MMMM d, yyyy[ HH:mm[:ss]]").toFormatter(Locale.ENGLISH),
            new DateTimeFormatterBuilder().parseCaseInsensitive().appendPattern("d MMM yyyy[ HH:mm[:ss]]").toFormatter(Locale.ENGLISH),
            new DateTimeFormatterBuilder().parseCaseInsensitive().appendPattern("d MMMM yyyy[ HH:mm[:ss]]").toFormatter(Locale.ENGLISH)
    );

    private SemanticJsonDetector() {}

    // ── Normalization & Tokenization ──────────────────────────────────────────

    static String normalizeKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) return "";
        String s = rawKey.trim()
                .replaceAll("([a-z0-9])([A-Z])", "$1_$2")
                .replaceAll("([A-Z]+)([A-Z][a-z])", "$1_$2")
                .replaceAll("[^A-Za-z0-9]+", "_")
                .replaceAll("^_+|_+$", "")
                .toLowerCase(Locale.ROOT);
        return s;
    }

    static List<String> tokenizeKey(String rawKey) {
        String norm = normalizeKey(rawKey);
        if (norm.isEmpty()) return List.of();
        String[] parts = norm.split("_");
        List<String> tokens = new ArrayList<>(parts.length);
        for (String p : parts) {
            if (!p.isEmpty()) {
                tokens.add(p);
            }
        }
        return tokens;
    }

    static List<String> expandTokens(List<String> tokens) {
        List<String> expanded = new ArrayList<>(tokens.size());
        for (String t : tokens) {
            expanded.add(TOKEN_STEMS.getOrDefault(t, t));
        }
        return expanded;
    }

    // ── Entity Sequence Discovery ─────────────────────────────────────────────

    static DiscoveredEntities discoverEntities(JsonNode root, Domain domain) {
        if (root == null || root.isNull() || root.isMissingNode()) {
            return new DiscoveredEntities(List.of(), Map.of(), null, false);
        }

        if (root.isArray()) {
            List<JsonNode> unwrapped = unwrapArrayElements(root, domain);
            boolean partial = hasAnyDomainSignals(unwrapped, domain);
            return new DiscoveredEntities(unwrapped, Map.of(), null, partial);
        }

        if (!root.isObject()) {
            return new DiscoveredEntities(List.of(), Map.of(), null, false);
        }

        String wrapperTitle = extractRootWrapperTitle(root);

        // If root itself directly looks like an entity AND does not carry an inner primary entity array, prefer root
        // unless root has an explicit entity collection array with equal/stronger domain signals.
        ArrayCandidate bestArray = findBestObjectArray(root, domain);
        double rootDirectScore = scoreSingleEntity(root, domain);

        if (bestArray != null) {
            boolean preferRoot = rootDirectScore >= 2.0 && isSubPropertyArrayName(bestArray.key(), domain);
            if (!preferRoot && (bestArray.domainScore() >= 0.45 || (bestArray.hasObjects() && rootDirectScore < 1.2 && !isSubPropertyArrayName(bestArray.key(), domain)))) {
                List<JsonNode> flattened = unwrapArrayElements(bestArray.arrayNode(), domain);
                return new DiscoveredEntities(flattened, bestArray.parentHints(), wrapperTitle, bestArray.domainScore() > 0 || rootDirectScore > 0);
            }
        }

        // Check nested single wrapper object: {"event": {...}}, {"contact": {...}}, {"location": {...}}
        JsonNode unwrappedSingle = unwrapSingleEntityObject(root, domain);
        if (unwrappedSingle != root) {
            double nestedScore = scoreSingleEntity(unwrappedSingle, domain);
            return new DiscoveredEntities(List.of(unwrappedSingle), collectScalarHints(root), wrapperTitle, nestedScore > 0 || rootDirectScore > 0);
        }

        return new DiscoveredEntities(List.of(root), Map.of(), wrapperTitle, rootDirectScore > 0);
    }

    private record ArrayCandidate(String key, ArrayNode arrayNode, double domainScore, boolean hasObjects, Map<String, JsonNode> parentHints, int depth) {}

    private static ArrayCandidate findBestObjectArray(JsonNode root, Domain domain) {
        List<ArrayCandidate> candidates = new ArrayList<>();
        collectArrayCandidates(root, "", new LinkedHashMap<>(), 0, domain, candidates);
        // Prefer nested multi-branch entity collections (e.g. directory.departments[].staff[]) when richer than shallow branch wrapper
        ArrayCandidate mergedBranch = tryCollectNestedBranchEntities(root, new LinkedHashMap<>(), 0, domain);
        if (candidates.isEmpty()) return mergedBranch;

        candidates.sort((a, b) -> {
            int scoreCmp = Double.compare(b.domainScore(), a.domainScore());
            if (scoreCmp != 0) return scoreCmp;
            int objCmp = Boolean.compare(b.hasObjects(), a.hasObjects());
            if (objCmp != 0) return objCmp;
            return Integer.compare(a.depth(), b.depth());
        });

        ArrayCandidate top = candidates.get(0);
        if (mergedBranch != null && mergedBranch.domainScore() >= top.domainScore()) {
            return mergedBranch;
        }
        return top;
    }

    private static void collectArrayCandidates(
            JsonNode node,
            String parentKey,
            Map<String, JsonNode> inheritedHints,
            int depth,
            Domain domain,
            List<ArrayCandidate> out
    ) {
        if (node == null || !node.isObject() || depth > 6) return;

        Map<String, JsonNode> nextHints = new LinkedHashMap<>(inheritedHints);
        Iterator<Map.Entry<String, JsonNode>> scalarIt = node.fields();
        while (scalarIt.hasNext()) {
            Map.Entry<String, JsonNode> e = scalarIt.next();
            if (e.getValue().isValueNode() && !e.getValue().isNull()) {
                nextHints.putIfAbsent(e.getKey(), e.getValue());
            }
        }

        Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> e = fields.next();
            String key = e.getKey();
            JsonNode val = e.getValue();
            if (val.isArray()) {
                if (val.isEmpty() || containsObjectElement(val)) {
                    if (!isSubPropertyArrayName(key, domain)) {
                        double score = scoreArrayCandidate(key, val, domain, depth);
                        out.add(new ArrayCandidate(key, (ArrayNode) val, score, containsObjectElement(val), nextHints, depth));
                    }
                }
            } else if (val.isObject()) {
                collectArrayCandidates(val, key, nextHints, depth + 1, domain, out);
            }
        }
    }

    private static ArrayCandidate tryCollectNestedBranchEntities(
            JsonNode node,
            Map<String, JsonNode> inheritedHints,
            int depth,
            Domain domain
    ) {
        if (node == null || !node.isObject() || depth > 5) return null;

        Map<String, JsonNode> nextHints = new LinkedHashMap<>(inheritedHints);
        Iterator<Map.Entry<String, JsonNode>> scalarIt = node.fields();
        while (scalarIt.hasNext()) {
            Map.Entry<String, JsonNode> e = scalarIt.next();
            if (e.getValue().isValueNode() && !e.getValue().isNull()) {
                nextHints.putIfAbsent(e.getKey(), e.getValue());
            }
        }

        ArrayCandidate best = null;
        Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> entry = fields.next();
            JsonNode child = entry.getValue();
            if (child.isArray() && !child.isEmpty() && !isSubPropertyArrayName(entry.getKey(), domain)) {
                ArrayNode combined = new ArrayNode(com.fasterxml.jackson.databind.node.JsonNodeFactory.instance);
                for (JsonNode branch : child) {
                    if (!branch.isObject()) continue;
                    Map<String, JsonNode> branchScalars = new LinkedHashMap<>();
                    List<ArrayNode> innerArrays = new ArrayList<>();
                    String innerKey = null;
                    Iterator<Map.Entry<String, JsonNode>> bfIt = branch.fields();
                    while (bfIt.hasNext()) {
                        Map.Entry<String, JsonNode> bf = bfIt.next();
                        if (bf.getValue().isValueNode() && !bf.getValue().isNull()) {
                            branchScalars.put(bf.getKey(), bf.getValue());
                        } else if (bf.getValue().isArray() && containsObjectElement(bf.getValue()) && !isSubPropertyArrayName(bf.getKey(), domain)) {
                            if (scoreArrayCandidate(bf.getKey(), bf.getValue(), domain, depth + 2) >= 0.45) {
                                innerArrays.add((ArrayNode) bf.getValue());
                                if (innerKey == null) innerKey = bf.getKey();
                            }
                        }
                    }
                    for (ArrayNode innerArr : innerArrays) {
                        for (JsonNode leafEntity : innerArr) {
                            if (leafEntity.isObject()) {
                                JsonNode copy = leafEntity.deepCopy();
                                if (copy instanceof com.fasterxml.jackson.databind.node.ObjectNode obj) {
                                    branchScalars.forEach((k, v) -> {
                                        if (!obj.has(k)) obj.set(k, v.deepCopy());
                                    });
                                }
                                combined.add(copy);
                            }
                        }
                    }
                }
                if (!combined.isEmpty()) {
                    double score = scoreArrayCandidate(entry.getKey(), combined, domain, depth + 1) + 0.3;
                    ArrayCandidate cand = new ArrayCandidate(entry.getKey(), combined, score, true, nextHints, depth + 1);
                    if (best == null || cand.domainScore() > best.domainScore()) {
                        best = cand;
                    }
                }
            } else if (child.isObject()) {
                ArrayCandidate nested = tryCollectNestedBranchEntities(child, nextHints, depth + 1, domain);
                if (nested != null && (best == null || nested.domainScore() > best.domainScore())) {
                    best = nested;
                }
            }
        }
        return best;
    }

    private static List<JsonNode> unwrapArrayElements(JsonNode arrayNode, Domain domain) {
        List<JsonNode> out = new ArrayList<>();
        for (JsonNode el : arrayNode) {
            if (el.isObject()) {
                out.add(unwrapSingleEntityObject(el, domain));
            } else {
                out.add(el);
            }
        }
        return out;
    }

    private static JsonNode unwrapSingleEntityObject(JsonNode obj, Domain domain) {
        JsonNode current = obj;
        for (int depth = 0; depth < 6; depth++) {
            if (current == null || !current.isObject() || current.size() != 1) {
                break;
            }
            Map.Entry<String, JsonNode> only = current.fields().next();
            if (only.getValue().isObject() && !isDomainSubObjectName(only.getKey(), domain)) {
                current = only.getValue();
            } else {
                break;
            }
        }
        return current;
    }

    private static boolean containsObjectElement(JsonNode arr) {
        for (JsonNode el : arr) {
            if (el.isObject()) return true;
        }
        return false;
    }

    private static boolean isSubPropertyArrayName(String rawKey, Domain domain) {
        String norm = normalizeKey(rawKey);
        return switch (domain) {
            case ICS -> Set.of("attendees", "participants", "invitees", "guests", "reminders", "alarms", "alerts", "notifications", "categories", "tags").contains(norm);
            case GEOJSON -> Set.of("coordinates", "coords", "geometries", "polygon", "ring", "bbox", "tags", "categories").contains(norm);
            case VCF -> Set.of("emails", "email_addresses", "phones", "phone_numbers", "numbers", "addresses", "tags", "categories", "groups").contains(norm);
        };
    }

    private static boolean isDomainSubObjectName(String rawKey, Domain domain) {
        String norm = normalizeKey(rawKey);
        return switch (domain) {
            case ICS -> Set.of("start", "end", "dtstart", "dtend", "location", "venue", "organizer", "host", "reminder", "alarm").contains(norm);
            case GEOJSON -> Set.of("geometry", "geojson", "location", "geo", "position", "coord", "coordinates", "point").contains(norm);
            case VCF -> Set.of("name", "address", "adr", "organization", "company", "org").contains(norm);
        };
    }

    private static double scoreArrayCandidate(String key, JsonNode arr, Domain domain, int depth) {
        String norm = normalizeKey(key);
        double envelopeBonus = switch (domain) {
            case ICS -> Set.of("events", "appointments", "meetings", "calendar", "schedule", "sessions", "tasks", "todos", "items", "entries").contains(norm) ? 1.2 : 0.0;
            case GEOJSON -> Set.of("features", "locations", "places", "sites", "points", "markers", "stores", "branches", "waypoints", "stops", "items").contains(norm) ? 1.2 : 0.0;
            case VCF -> Set.of("contacts", "people", "persons", "users", "employees", "staff", "members", "directory", "vcards", "entries", "items").contains(norm) ? 1.2 : 0.0;
        };

        double elementScoreSum = 0.0;
        int checked = 0;
        for (JsonNode el : arr) {
            if (!el.isObject()) continue;
            JsonNode inner = unwrapSingleEntityObject(el, domain);
            elementScoreSum += scoreSingleEntity(inner, domain);
            checked++;
            if (checked >= 8) break;
        }
        double avgElementScore = checked == 0 ? 0.0 : elementScoreSum / checked;
        if (avgElementScore == 0.0) return 0.0;
        return envelopeBonus + avgElementScore - (depth * 0.05);
    }

    private static double scoreSingleEntity(JsonNode node, Domain domain) {
        if (node == null || !node.isObject() || node.isEmpty()) return 0.0;
        List<CandidateField> candidates = flattenCandidates(node, domain);
        double score = 0.0;
        Set<String> seenTokens = new HashSet<>();
        for (CandidateField c : candidates) {
            List<String> expanded = expandTokens(c.leafTokens());
            seenTokens.addAll(expanded);
            switch (domain) {
                case ICS -> {
                    if (!AUDIT_TIMESTAMP_KEYS.contains(c.normalizedLeafKey())) {
                        if (hasAny(expanded, "start", "dtstart", "begin", "begins", "scheduled", "dtend", "end", "ends", "until", "due")) score += 1.0;
                        if (hasAny(expanded, "summary", "event", "meeting", "appointment", "calendar", "attendees", "participants", "organizer", "reminder", "rrule")) score += 0.7;
                        if (parseDateTime(c.value(), null).valid()) score += 0.35;
                    }
                }
                case GEOJSON -> {
                    if (hasAny(expanded, "latitude", "longitude", "coordinates", "coordinate", "geo", "geolocation", "geopoint", "geojson", "northing", "easting")) score += 1.1;
                    if (c.normalizedLeafKey().equals("geometry") || c.normalizedLeafKey().equals("latlng") || c.normalizedLeafKey().equals("point")) score += 0.9;
                    if (c.value().isTextual()) {
                        String txt = c.value().asText();
                        if (parseWktPoint(txt) != null || parseGeoUri(txt) != null || hasDirectionalHemisphere(txt)) score += 1.2;
                    }
                    if (c.value().isArray() && c.value().size() >= 2 && c.value().get(0).isNumber() && c.value().get(1).isNumber()) score += 0.6;
                }
                case VCF -> {
                    if (looksLikeEmail(c.value()) || hasAny(expanded, "email", "mail")) score += 1.2;
                    else if (c.value().isTextual() && !extractEmailsFromText(c.value().asText()).isEmpty()) score += 1.1;
                    else if (c.value().isArray() && arrayContainsEmail(c.value())) score += 1.1;
                    if (looksLikePhone(c.value()) || hasAny(expanded, "phone", "telephone", "mobile", "cell")) score += 1.1;
                    if (hasAny(expanded, "full", "given", "family", "surname", "designation", "organization", "company", "birthday", "employer", "contact", "organizer", "host", "sender", "author")) score += 0.8;
                    if (expanded.contains("name") || (c.value().isTextual() && looksLikeHumanName(c.value().asText()))) score += 0.55;
                }
            }
        }
        return score;
    }

    private static boolean hasAny(Collection<String> haystack, String... needles) {
        for (String n : needles) {
            if (haystack.contains(n)) return true;
        }
        return false;
    }

    private static boolean hasAnyDomainSignals(List<JsonNode> entities, Domain domain) {
        for (JsonNode n : entities) {
            if (scoreSingleEntity(n, domain) > 0.0) return true;
        }
        return false;
    }

    private static String extractRootWrapperTitle(JsonNode root) {
        for (String key : List.of("calendarName", "calendar_name", "calName", "cal_name", "x-wr-calname", "schedule_name", "agenda_title", "title")) {
            Iterator<Map.Entry<String, JsonNode>> fields = root.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> e = fields.next();
                if (e.getKey().equalsIgnoreCase(key) && e.getValue().isValueNode()) {
                    String s = e.getValue().asText().trim();
                    if (!s.isEmpty()) return s;
                }
            }
        }
        return null;
    }

    private static Map<String, JsonNode> collectScalarHints(JsonNode obj) {
        Map<String, JsonNode> hints = new LinkedHashMap<>();
        Iterator<Map.Entry<String, JsonNode>> fields = obj.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> e = fields.next();
            if (e.getValue().isValueNode() && !e.getValue().isNull()) {
                hints.put(e.getKey(), e.getValue());
            }
        }
        return hints;
    }

    // ── Recursive Candidate Flattening ────────────────────────────────────────

    static List<CandidateField> flattenCandidates(JsonNode entity, Domain domain) {
        List<CandidateField> out = new ArrayList<>();
        flattenRecursive(entity, "", List.of(), 0, domain, out);
        return out;
    }

    /**
     * Deeply flattens ALL object properties and array elements (including scalar array items)
     * so value-pattern scanners can detect emails, phones, coordinates, WKT, and timestamps under any key name.
     */
    static List<CandidateField> flattenAllLeaves(JsonNode entity) {
        List<CandidateField> out = new ArrayList<>();
        flattenAllLeavesRecursive(entity, "", List.of(), 0, out);
        return out;
    }

    private static void flattenAllLeavesRecursive(
            JsonNode node,
            String path,
            List<String> contextTokens,
            int depth,
            List<CandidateField> out
    ) {
        if (node == null || node.isNull() || node.isMissingNode() || depth > 10) return;
        if (node.isValueNode()) {
            String leaf = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1) : path;
            leaf = leaf.replaceAll("\\[\\d+]$", "");
            out.add(new CandidateField(path, normalizeKey(leaf), tokenizeKey(leaf), contextTokens, node, depth, false));
            return;
        }
        if (node.isArray()) {
            String leaf = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1) : path;
            String normLeaf = normalizeKey(leaf.replaceAll("\\[\\d+]$", ""));
            out.add(new CandidateField(path, normLeaf, tokenizeKey(normLeaf), contextTokens, node, depth, false));
            List<String> nextCtx = new ArrayList<>(contextTokens);
            nextCtx.addAll(expandTokens(tokenizeKey(normLeaf)));
            for (int i = 0; i < node.size(); i++) {
                flattenAllLeavesRecursive(node.get(i), path + "[" + i + "]", nextCtx, depth + 1, out);
            }
            return;
        }
        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> e = fields.next();
                String rawKey = e.getKey();
                JsonNode val = e.getValue();
                if (val == null || val.isNull() || val.isMissingNode()) continue;
                String nextPath = path.isEmpty() ? rawKey : path + "." + rawKey;
                List<String> nextCtx = new ArrayList<>(contextTokens);
                nextCtx.addAll(expandTokens(tokenizeKey(rawKey)));
                if (val.isValueNode()) {
                    out.add(new CandidateField(nextPath, normalizeKey(rawKey), tokenizeKey(rawKey), contextTokens, val, depth + 1, false));
                } else {
                    flattenAllLeavesRecursive(val, nextPath, nextCtx, depth + 1, out);
                }
            }
        }
    }

    private static void flattenRecursive(
            JsonNode node,
            String path,
            List<String> contextTokens,
            int depth,
            Domain domain,
            List<CandidateField> out
    ) {
        if (node == null || node.isNull() || node.isMissingNode() || depth > 8) return;

        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> e = fields.next();
                String rawKey = e.getKey();
                JsonNode val = e.getValue();
                if (val == null || val.isNull() || val.isMissingNode()) continue;

                String nextPath = path.isEmpty() ? rawKey : path + "." + rawKey;
                String normLeaf = normalizeKey(rawKey);
                List<String> leafToks = tokenizeKey(rawKey);

                out.add(new CandidateField(nextPath, normLeaf, leafToks, contextTokens, val, depth + 1, false));

                if (val.isObject()) {
                    List<String> nextCtx = new ArrayList<>(contextTokens);
                    nextCtx.addAll(expandTokens(leafToks));
                    flattenRecursive(val, nextPath, nextCtx, depth + 1, domain, out);
                } else if (val.isArray() && shouldDescendIntoArray(normLeaf, domain)) {
                    for (int i = 0; i < val.size(); i++) {
                        JsonNode el = val.get(i);
                        if (el.isObject()) {
                            List<String> nextCtx = new ArrayList<>(contextTokens);
                            nextCtx.addAll(expandTokens(leafToks));
                            flattenRecursive(el, nextPath + "[" + i + "]", nextCtx, depth + 1, domain, out);
                        }
                    }
                }
            }
        }
    }

    private static boolean shouldDescendIntoArray(String normLeaf, Domain domain) {
        return switch (domain) {
            case VCF -> Set.of("emails", "email", "phones", "phone", "phone_numbers", "addresses", "address").contains(normLeaf);
            case ICS -> Set.of("attendees", "participants", "invitees", "reminders", "alarms").contains(normLeaf);
            case GEOJSON -> Set.of("locations", "points").contains(normLeaf);
        };
    }

    // ── Semantic Scoring & Matching ───────────────────────────────────────────

    static Optional<DetectedMatch> matchBest(List<CandidateField> candidates, SemanticFieldSpec spec) {
        List<DetectedMatch> all = matchAll(candidates, spec);
        return all.isEmpty() ? Optional.empty() : Optional.of(all.get(0));
    }

    static List<DetectedMatch> matchAll(List<CandidateField> candidates, SemanticFieldSpec spec) {
        List<DetectedMatch> matches = new ArrayList<>();
        for (CandidateField c : candidates) {
            DetectedMatch scored = scoreCandidate(c, spec);
            if (scored != null) {
                matches.add(scored);
            }
        }
        matches.sort((a, b) -> {
            int cCmp = Double.compare(b.confidence(), a.confidence());
            if (cCmp != 0) return cCmp;
            return Integer.compare(a.candidate().depth(), b.candidate().depth());
        });
        return matches;
    }

    static DetectedMatch scoreCandidate(CandidateField candidate, SemanticFieldSpec spec) {
        String normKey = candidate.normalizedLeafKey();
        if (normKey.isEmpty()) return null;

        List<String> expandedLeaf = expandTokens(candidate.leafTokens());

        for (String excluded : spec.excludedKeyTokens()) {
            if (expandedLeaf.contains(excluded) || candidate.leafTokens().contains(excluded)) {
                return null;
            }
        }

        if (!spec.excludedContext().isEmpty()) {
            for (String ctx : candidate.contextTokens()) {
                if (spec.excludedContext().contains(ctx)) {
                    return null;
                }
            }
        }

        double lexicalScore = 0.0;
        boolean fuzzy = false;

        // 1. Exact canonical synonym match
        for (String syn : spec.exactSynonyms()) {
            String normSyn = normalizeKey(syn);
            if (normKey.equals(normSyn)) {
                lexicalScore = 0.94;
                break;
            }
        }

        // 2. Compositional token-set match (order-independent)
        if (lexicalScore == 0.0 && !spec.tokenPatterns().isEmpty()) {
            Set<String> tokenSet = new HashSet<>(candidate.leafTokens());
            tokenSet.addAll(expandedLeaf);
            for (Set<String> pattern : spec.tokenPatterns()) {
                if (tokenSet.containsAll(pattern)) {
                    double coverage = (double) pattern.size() / Math.max(1, expandedLeaf.size());
                    lexicalScore = 0.78 + (0.10 * Math.min(1.0, coverage));
                    break;
                }
            }
        }

        // 3. Fuzzy / stem fallback for unseen field names
        if (lexicalScore == 0.0) {
            double bestSim = 0.0;
            for (String syn : spec.exactSynonyms()) {
                String normSyn = normalizeKey(syn);
                if (normSyn.length() >= 4 && normKey.length() >= 4) {
                    double sim = normalizedSimilarity(normKey, normSyn);
                    if (sim > bestSim) bestSim = sim;
                }
            }
            if (bestSim >= 0.80) {
                lexicalScore = 0.62 + ((bestSim - 0.80) * 0.6);
                fuzzy = true;
            }
        }

        // 4. Context + value shape boost or rejection
        double shapeAdjust = evaluateValueShape(candidate.value(), spec.expectedShape());
        if (shapeAdjust <= -0.9) {
            return null;
        }

        if (lexicalScore == 0.0) {
            // Pure value-shape fallback when key hints generically (e.g. "contact_1": "alice@corp.com")
            if (spec.expectedShape() == ValueShape.EMAIL && looksLikeEmail(candidate.value())) {
                lexicalScore = 0.64;
                fuzzy = true;
            } else if (spec.expectedShape() == ValueShape.PHONE && looksLikePhone(candidate.value())
                    && hasAny(expandedLeaf, "contact", "phone", "mobile", "cell", "office", "home", "fax", "call", "reach", "work")) {
                lexicalScore = 0.66;
                fuzzy = true;
            } else {
                return null;
            }
        }

        double contextBoost = 0.0;
        if (!spec.preferredContext().isEmpty()) {
            for (String ctx : candidate.contextTokens()) {
                if (spec.preferredContext().contains(ctx)) {
                    contextBoost = 0.06;
                    break;
                }
            }
        }
        // Slight preference for shallower matches unless deep context explicitly matches
        double depthPenalty = Math.max(0, candidate.depth() - 2) * 0.015;
        double finalScore = Math.max(0.0, Math.min(1.0, lexicalScore + shapeAdjust + contextBoost - depthPenalty + (spec.priorityWeight() * 0.02)));

        if (finalScore < 0.58) {
            return null;
        }
        return new DetectedMatch(spec.slot(), candidate, finalScore, fuzzy);
    }

    private static double evaluateValueShape(JsonNode val, ValueShape expected) {
        if (val == null || val.isNull()) return -1.0;
        if (val.isBoolean() && expected != ValueShape.ANY) return -1.0;

        return switch (expected) {
            case ANY -> 0.0;
            case TEXT -> {
                if (val.isTextual() && !val.asText().isBlank()) yield 0.05;
                if (val.isNumber()) yield -0.05;
                if (val.isObject() || val.isArray()) yield -0.60;
                yield -1.0;
            }
            case EMAIL -> {
                if (looksLikeEmail(val)) yield 0.08;
                if (val.isArray() || val.isObject()) yield 0.06;
                yield -0.35; // keep weak mismatch observable for validation errors if key is explicit email
            }
            case PHONE -> {
                if (looksLikePhone(val)) yield 0.08;
                if (val.isArray() || val.isObject()) yield 0.06;
                yield -0.45;
            }
            case LAT_COORD -> {
                if (val.isNumber()) yield 0.06;
                if (val.isTextual() && parseCoordinateScalar(val, true).valid()) yield 0.05;
                if (val.isTextual() && parseCoordinateScalar(val, true).outOfRange()) yield 0.02;
                yield -1.0;
            }
            case LON_COORD -> {
                if (val.isNumber()) yield 0.06;
                if (val.isTextual() && parseCoordinateScalar(val, false).valid()) yield 0.05;
                if (val.isTextual() && parseCoordinateScalar(val, false).outOfRange()) yield 0.02;
                yield -1.0;
            }
            case NUMBER_OR_COORD -> {
                if (val.isNumber()) yield 0.06;
                if (val.isTextual() && parseCoordinateScalar(val, true).valid()) yield 0.05;
                yield -1.0;
            }
            case DATE_TIME -> {
                if (val.isObject()) {
                    // Date objects like {dateTime, timeZone} or {date}
                    if (val.has("dateTime") || val.has("datetime") || val.has("date") || val.has("iso") || val.has("timestamp")) {
                        yield 0.08;
                    }
                    yield -0.60;
                }
                if (val.isArray()) yield -1.0;
                ParsedDateTime parsed = parseDateTime(val, null);
                if (parsed.valid() || parsed.ambiguous()) yield 0.08;
                if (val.isTextual() && val.asText().trim().matches("^\\d{1,2}:\\d{2}(?::\\d{2})?$")) yield 0.02;
                yield -0.55;
            }
            case DURATION -> {
                if (val.isNumber() && val.asDouble() >= 0) yield 0.06;
                if (val.isTextual() && !val.asText().isBlank()) yield 0.04;
                yield -1.0;
            }
            case URL -> {
                if (val.isTextual() && (val.asText().trim().startsWith("http://") || val.asText().trim().startsWith("https://") || val.asText().contains("."))) {
                    yield 0.06;
                }
                yield -0.50;
            }
        };
    }

    // ── Shape Validators & Parsers ────────────────────────────────────────────

    static boolean looksLikeEmail(JsonNode val) {
        return val != null && val.isTextual() && looksLikeEmailString(val.asText());
    }

    static boolean looksLikeEmailString(String raw) {
        if (raw == null) return false;
        String s = extractEmailFromMailto(raw);
        return EMAIL_PATTERN.matcher(s).matches();
    }

    static String extractEmailFromMailto(String raw) {
        String s = raw.trim();
        if (s.toLowerCase(Locale.ROOT).startsWith("mailto:")) {
            s = s.substring(7).trim();
        }
        int lt = s.indexOf('<');
        int gt = s.indexOf('>');
        if (lt >= 0 && gt > lt) {
            s = s.substring(lt + 1, gt).trim();
        }
        return s;
    }

    static boolean looksLikePhone(JsonNode val) {
        if (val == null) return false;
        if (val.isNumber()) {
            long digits = Math.abs(val.asLong());
            return digits >= 1_000_000L && digits <= 999_999_999_999_999L;
        }
        if (!val.isTextual()) return false;
        String s = val.asText().trim();
        if (s.isEmpty() || s.contains("@")) return false;
        // Reject ISO dates looking like 2026-12-01
        if (s.matches("^\\d{4}-\\d{2}-\\d{2}.*")) return false;
        String digitsOnly = s.replaceAll("\\D", "");
        return digitsOnly.length() >= 7 && digitsOnly.length() <= 15 && PHONE_CHAR_PATTERN.matcher(s).matches();
    }

    static ParsedCoordinate parseCoordinateScalar(JsonNode node, boolean expectLatitude) {
        if (node == null || node.isNull() || node.isMissingNode() || node.isBoolean()) {
            return new ParsedCoordinate(0, CoordinateHemisphere.NONE, false, false, "Missing or non-numeric coordinate");
        }
        double limit = expectLatitude ? 90.0 : 180.0;
        if (node.isNumber()) {
            double v = node.asDouble();
            if (!Double.isFinite(v)) {
                return new ParsedCoordinate(0, CoordinateHemisphere.NONE, false, true, "Non-finite coordinate");
            }
            boolean oob = Math.abs(v) > limit;
            return new ParsedCoordinate(v, CoordinateHemisphere.NONE, !oob, oob,
                    oob ? String.format(Locale.ROOT, "Value %s outside [%s, %s]", v, -limit, limit) : null);
        }
        if (!node.isTextual()) {
            return new ParsedCoordinate(0, CoordinateHemisphere.NONE, false, false, "Unsupported coordinate node type");
        }
        String raw = node.asText().trim();
        if (raw.isEmpty()) {
            return new ParsedCoordinate(0, CoordinateHemisphere.NONE, false, false, "Empty coordinate string");
        }

        Matcher decM = DECIMAL_HEMI_PATTERN.matcher(raw);
        if (decM.matches()) {
            String h1 = decM.group(1);
            String numStr = decM.group(2);
            String h2 = decM.group(3);
            String hemiStr = h1 != null ? h1 : h2;
            CoordinateHemisphere hemi = parseHemisphere(hemiStr);
            if ((h1 != null && h2 != null) || !hemisphereMatchesAxis(hemi, expectLatitude)) {
                return new ParsedCoordinate(0, hemi, false, true, "Hemisphere '" + hemiStr + "' conflicts with " + (expectLatitude ? "latitude" : "longitude"));
            }
            double val = Double.parseDouble(numStr);
            if (hemi == CoordinateHemisphere.SOUTH || hemi == CoordinateHemisphere.WEST) {
                val = -Math.abs(val);
            }
            boolean oob = !Double.isFinite(val) || Math.abs(val) > limit;
            return new ParsedCoordinate(val, hemi, !oob, oob,
                    oob ? String.format(Locale.ROOT, "Value %s outside [%s, %s]", val, -limit, limit) : null);
        }

        Matcher dmsM = DMS_PATTERN.matcher(raw);
        if (dmsM.matches()) {
            double deg = Double.parseDouble(dmsM.group(1));
            double min = dmsM.group(2) != null ? Double.parseDouble(dmsM.group(2)) : 0.0;
            double sec = dmsM.group(3) != null ? Double.parseDouble(dmsM.group(3)) : 0.0;
            CoordinateHemisphere hemi = parseHemisphere(dmsM.group(4));
            if (!hemisphereMatchesAxis(hemi, expectLatitude)) {
                return new ParsedCoordinate(0, hemi, false, true, "DMS hemisphere conflicts with axis");
            }
            double sign = (deg < 0 || hemi == CoordinateHemisphere.SOUTH || hemi == CoordinateHemisphere.WEST) ? -1.0 : 1.0;
            double decimal = sign * (Math.abs(deg) + min / 60.0 + sec / 3600.0);
            boolean oob = Math.abs(decimal) > limit;
            return new ParsedCoordinate(decimal, hemi, !oob, oob,
                    oob ? String.format(Locale.ROOT, "DMS value %s outside [%s, %s]", decimal, -limit, limit) : null);
        }

        return new ParsedCoordinate(0, CoordinateHemisphere.NONE, false, false, "Unparseable coordinate '" + raw + "'");
    }

    static List<String> extractEmailsFromText(String raw) {
        if (raw == null || !raw.contains("@")) return List.of();
        List<String> found = new ArrayList<>();
        Matcher m = EMBEDDED_EMAIL_PATTERN.matcher(raw);
        while (m.find()) {
            found.add(m.group());
        }
        return found;
    }

    private static boolean arrayContainsEmail(JsonNode arr) {
        for (JsonNode el : arr) {
            if (el.isTextual() && !extractEmailsFromText(el.asText()).isEmpty()) return true;
            if (el.isObject() && !flattenAllLeaves(el).stream().filter(c -> c.value().isTextual())
                    .allMatch(c -> extractEmailsFromText(c.value().asText()).isEmpty())) {
                return true;
            }
        }
        return false;
    }

    static boolean looksLikeStrongPhoneValue(JsonNode val) {
        if (val == null || !val.isTextual()) return false;
        String s = val.asText().trim();
        if (s.isEmpty() || s.contains("@") || s.startsWith("http://") || s.startsWith("https://")) return false;
        if (s.matches("^\\d{4}-\\d{2}-\\d{2}.*")) return false;
        String digits = s.replaceAll("\\D", "");
        if (digits.length() < 7 || digits.length() > 15) return false;
        return STRICT_FORMATTED_PHONE_PATTERN.matcher(s).matches()
                || s.matches("^\\d{3}-\\d{3}-\\d{4}(?:\\s*(?:ext\\.?|x)\\s*\\d+)?$");
    }

    static boolean looksLikeHumanName(String raw) {
        if (raw == null) return false;
        String s = raw.trim();
        if (s.length() < 4 || s.length() > 48) return false;
        if (s.contains("@") || s.contains("://") || s.contains("/") || s.contains("\\") || s.contains(";")) return false;
        if (s.matches(".*\\d.*")) return false; // Exclude strings with digits
        if (s.endsWith(".") && !s.matches(".*\\b(?:Jr|Sr|Dr|Mr|Ms|Mrs|Prof)\\.$")) return false;
        String[] words = s.split("\\s+");
        if (words.length < 2 || words.length > 4) return false;
        int capitalized = 0;
        for (String w : words) {
            String clean = w.replaceAll("[.,]", "").toLowerCase(Locale.ROOT);
            if (clean.isEmpty() || NON_PERSON_WORDS.contains(clean)) return false;
            if (!w.matches("^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'.-]*$")) return false;
            if (Character.isUpperCase(w.charAt(0))) capitalized++;
        }
        return capitalized >= 2;
    }

    static double[] parseGeoUri(String raw) {
        if (raw == null) return null;
        Matcher m = GEO_URI_PATTERN.matcher(raw.trim());
        if (!m.matches()) return null;
        double lat = Double.parseDouble(m.group(1));
        double lon = Double.parseDouble(m.group(2));
        if (m.group(3) != null) {
            return new double[]{lon, lat, Double.parseDouble(m.group(3))};
        }
        return new double[]{lon, lat};
    }

    private static boolean hasDirectionalHemisphere(String raw) {
        return raw != null && raw.matches(".*\\d+(?:\\.\\d+)?\\s*°?\\s*[NSEWnsew](?:\\b|\\s|,).*");
    }

    static double[] parseWktPoint(String raw) {
        if (raw == null) return null;
        Matcher m = Pattern.compile(
                "^POINT\\s*(?:Z\\s*)?\\(\\s*([+-]?\\d+(?:\\.\\d+)?)\\s+([+-]?\\d+(?:\\.\\d+)?)(?:\\s+([+-]?\\d+(?:\\.\\d+)?))?\\s*\\)$",
                Pattern.CASE_INSENSITIVE
        ).matcher(raw.trim());
        if (!m.matches()) return null;
        double lon = Double.parseDouble(m.group(1));
        double lat = Double.parseDouble(m.group(2));
        if (m.group(3) != null) {
            return new double[]{lon, lat, Double.parseDouble(m.group(3))};
        }
        return new double[]{lon, lat};
    }

    private static CoordinateHemisphere parseHemisphere(String h) {
        if (h == null || h.isBlank()) return CoordinateHemisphere.NONE;
        return switch (h.toUpperCase(Locale.ROOT)) {
            case "N" -> CoordinateHemisphere.NORTH;
            case "S" -> CoordinateHemisphere.SOUTH;
            case "E" -> CoordinateHemisphere.EAST;
            case "W" -> CoordinateHemisphere.WEST;
            default -> CoordinateHemisphere.NONE;
        };
    }

    private static boolean hemisphereMatchesAxis(CoordinateHemisphere hemi, boolean expectLatitude) {
        if (hemi == CoordinateHemisphere.NONE) return true;
        return expectLatitude
                ? (hemi == CoordinateHemisphere.NORTH || hemi == CoordinateHemisphere.SOUTH)
                : (hemi == CoordinateHemisphere.EAST || hemi == CoordinateHemisphere.WEST);
    }

    static ZoneId resolveZoneId(String rawZone) {
        if (rawZone == null || rawZone.isBlank()) return null;
        String z = rawZone.trim();
        if ("UTC".equalsIgnoreCase(z) || "Z".equalsIgnoreCase(z) || "GMT".equalsIgnoreCase(z)) {
            return ZoneOffset.UTC;
        }
        try {
            return ZoneId.of(z);
        } catch (Exception ignored) {
            return null;
        }
    }

    static ParsedDateTime parseDateTime(JsonNode node, ZoneId fallbackZone) {
        if (node == null || node.isNull() || node.isMissingNode() || node.isBoolean()) {
            return invalidDate(null, "Empty or missing date");
        }
        if (node.isObject()) {
            ZoneId objZone = fallbackZone;
            for (String tzKey : List.of("timeZone", "time_zone", "tz", "tzid", "timezone", "zone")) {
                if (node.has(tzKey) && node.get(tzKey).isTextual()) {
                    ZoneId parsedZ = resolveZoneId(node.get(tzKey).asText());
                    if (parsedZ != null) {
                        objZone = parsedZ;
                        break;
                    }
                }
            }
            for (String key : List.of("dateTime", "datetime", "iso", "timestamp", "utc", "local", "value", "start", "end")) {
                if (node.has(key) && !node.get(key).isNull()) {
                    return parseDateTime(node.get(key), objZone);
                }
            }
            if (node.has("date") && !node.get("date").isNull()) {
                JsonNode dateChild = node.get("date");
                if (node.has("time") && node.get("time").isTextual() && dateChild.isTextual()) {
                    return parseDateTimeString(dateChild.asText().trim() + "T" + node.get("time").asText().trim(), objZone);
                }
                return parseDateTime(dateChild, objZone);
            }
            return invalidDate(node.toString(), "Date object lacks recognizable date/dateTime property");
        }
        if (node.isNumber()) {
            long val = node.asLong();
            String digits = String.valueOf(val);
            if (digits.length() == 8 && val >= 19000101L && val <= 21001231L) {
                try {
                    LocalDate ld = LocalDate.parse(digits, DateTimeFormatter.BASIC_ISO_DATE);
                    return new ParsedDateTime(true, true, false, null, ld, null, null, digits, null);
                } catch (DateTimeParseException ignored) {}
            }
            // Reject small arbitrary integers (e.g. id=1, count=42, year=2026) as ambiguous/non-epoch timestamps
            if (Math.abs(val) < 100_000_000L) {
                return invalidDate(digits, "Numeric value " + val + " is too small to be a valid Unix timestamp");
            }
            Instant inst = Math.abs(val) < 100_000_000_000L ? Instant.ofEpochSecond(val) : Instant.ofEpochMilli(val);
            return new ParsedDateTime(true, false, false, inst, null, null, fallbackZone, digits, null);
        }
        if (!node.isTextual()) {
            return invalidDate(null, "Unsupported date node type");
        }
        return parseDateTimeString(node.asText().trim(), fallbackZone);
    }

    static ParsedDateTime parseDateTimeString(String raw, ZoneId fallbackZone) {
        if (raw == null || raw.isBlank()) {
            return invalidDate(raw, "Blank date string");
        }
        String s = raw.trim();

        // Numeric Unix string >= 9 digits
        if (s.matches("^-?\\d{9,16}$")) {
            long val = Long.parseLong(s);
            Instant inst = Math.abs(val) < 100_000_000_000L ? Instant.ofEpochSecond(val) : Instant.ofEpochMilli(val);
            return new ParsedDateTime(true, false, false, inst, null, null, fallbackZone, s, null);
        }

        // Check ambiguous slash/dash DD/MM/YYYY vs MM/DD/YYYY
        Matcher sd = SLASH_OR_DASH_DATE_PATTERN.matcher(s);
        if (sd.matches()) {
            int p1 = Integer.parseInt(sd.group(1));
            int p2 = Integer.parseInt(sd.group(2));
            int year = Integer.parseInt(sd.group(3));
            if (p1 <= 12 && p2 <= 12 && p1 != p2) {
                return new ParsedDateTime(false, false, true, null, null, null, fallbackZone, s,
                        "Ambiguous numeric date '" + s + "' matches both MM/dd/yyyy and dd/MM/yyyy. Use ISO-8601 (YYYY-MM-DD).");
            }
            int month;
            int day;
            if (p1 > 12 && p2 <= 12) {
                day = p1;
                month = p2;
            } else {
                month = p1;
                day = p2;
            }
            try {
                LocalDate ld = LocalDate.of(year, month, day);
                if (sd.group(4) != null) {
                    int hour = Integer.parseInt(sd.group(4));
                    int min = Integer.parseInt(sd.group(5));
                    int sec = sd.group(6) != null ? Integer.parseInt(sd.group(6)) : 0;
                    LocalDateTime ldt = LocalDateTime.of(ld, LocalTime.of(hour, min, sec));
                    ZoneId z = fallbackZone != null ? fallbackZone : ZoneOffset.UTC;
                    Instant inst = ldt.atZone(z).toInstant();
                    return new ParsedDateTime(true, false, false, inst, ld, ldt, fallbackZone, s, null);
                }
                return new ParsedDateTime(true, true, false, null, ld, null, null, s, null);
            } catch (DateTimeException dte) {
                return invalidDate(s, "Invalid calendar date '" + s + "'");
            }
        }

        try {
            if (ISO_LOCAL_DATE_PATTERN.matcher(s).matches()) {
                LocalDate ld = LocalDate.parse(s);
                return new ParsedDateTime(true, true, false, null, ld, null, null, s, null);
            }
            if (COMPACT_DATE_PATTERN.matcher(s).matches()) {
                LocalDate ld = LocalDate.parse(s, DateTimeFormatter.BASIC_ISO_DATE);
                return new ParsedDateTime(true, true, false, null, ld, null, null, s, null);
            }
            if (COMPACT_UTC_PATTERN.matcher(s).matches()) {
                Instant inst = OffsetDateTime.parse(s, DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssX")).toInstant();
                return new ParsedDateTime(true, false, false, inst, null, null, ZoneOffset.UTC, s, null);
            }
            if (COMPACT_LOCAL_PATTERN.matcher(s).matches()) {
                LocalDateTime ldt = LocalDateTime.parse(s, DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss"));
                ZoneId z = fallbackZone != null ? fallbackZone : ZoneOffset.UTC;
                return new ParsedDateTime(true, false, false, ldt.atZone(z).toInstant(), ldt.toLocalDate(), ldt, fallbackZone, s, null);
            }
            if (s.contains("[") && s.endsWith("]")) {
                ZonedDateTime zdt = ZonedDateTime.parse(s);
                return new ParsedDateTime(true, false, false, zdt.toInstant(), zdt.toLocalDate(), zdt.toLocalDateTime(), zdt.getZone(), s, null);
            }
            if (s.endsWith("Z") || s.matches(".*\\d[+-]\\d{2}:?\\d{2}$")) {
                String isoOffset = s.contains(" ") ? s.replace(' ', 'T') : s;
                if (isoOffset.matches(".*[+-]\\d{4}$")) {
                    isoOffset = isoOffset.substring(0, isoOffset.length() - 2) + ":" + isoOffset.substring(isoOffset.length() - 2);
                }
                OffsetDateTime odt = OffsetDateTime.parse(isoOffset);
                return new ParsedDateTime(true, false, false, odt.toInstant(), odt.toLocalDate(), odt.toLocalDateTime(), ZoneOffset.UTC, s, null);
            }
            String norm = s.contains(" ") ? s.replaceFirst("\\s+", "T") : s;
            if (norm.matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$")) {
                norm = norm + ":00";
            }
            if (norm.matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?$")) {
                LocalDateTime ldt = LocalDateTime.parse(norm);
                ZoneId z = fallbackZone != null ? fallbackZone : ZoneOffset.UTC;
                return new ParsedDateTime(true, false, false, ldt.atZone(z).toInstant(), ldt.toLocalDate(), ldt, fallbackZone, s, null);
            }
        } catch (Exception e) {
            return invalidDate(s, "Invalid timestamp '" + s + "'");
        }

        // RFC 1123 (e.g. "Tue, 1 Dec 2026 15:30:00 GMT")
        try {
            ZonedDateTime rfc = ZonedDateTime.parse(s, DateTimeFormatter.RFC_1123_DATE_TIME);
            return new ParsedDateTime(true, false, false, rfc.toInstant(), rfc.toLocalDate(), rfc.toLocalDateTime(), ZoneOffset.UTC, s, null);
        } catch (Exception ignored) {}

        // Named-month English formats
        for (DateTimeFormatter fmt : NAMED_MONTH_FORMATTERS) {
            try {
                var parsed = fmt.parseBest(s, LocalDateTime::from, LocalDate::from);
                if (parsed instanceof LocalDateTime ldt) {
                    ZoneId z = fallbackZone != null ? fallbackZone : ZoneOffset.UTC;
                    return new ParsedDateTime(true, false, false, ldt.atZone(z).toInstant(), ldt.toLocalDate(), ldt, fallbackZone, s, null);
                } else if (parsed instanceof LocalDate ld) {
                    return new ParsedDateTime(true, true, false, null, ld, null, null, s, null);
                }
            } catch (Exception ignored) {}
        }

        return invalidDate(s, "Unrecognized date/time format '" + s + "'");
    }

    private static ParsedDateTime invalidDate(String raw, String detail) {
        return new ParsedDateTime(false, false, false, null, null, null, null, raw, detail);
    }

    // ── Similarity Helper ─────────────────────────────────────────────────────

    static double normalizedSimilarity(String a, String b) {
        if (a.equals(b)) return 1.0;
        int maxLen = Math.max(a.length(), b.length());
        if (maxLen == 0) return 1.0;
        int dist = levenshtein(a, b);
        return 1.0 - ((double) dist / maxLen);
    }

    private static int levenshtein(String s1, String s2) {
        int[] prev = new int[s2.length() + 1];
        int[] curr = new int[s2.length() + 1];
        for (int j = 0; j <= s2.length(); j++) prev[j] = j;
        for (int i = 1; i <= s1.length(); i++) {
            curr[0] = i;
            for (int j = 1; j <= s2.length(); j++) {
                int cost = s1.charAt(i - 1) == s2.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[s2.length()];
    }
}
