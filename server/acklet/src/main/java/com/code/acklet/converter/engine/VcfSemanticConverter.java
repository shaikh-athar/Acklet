package com.code.acklet.converter.engine;

import com.code.acklet.converter.engine.SemanticJsonDetector.*;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.JsonNode;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Semantic JSON -> RFC 2426 vCard 3.0 (.vcf) converter backed by SemanticJsonDetector.
 */
final class VcfSemanticConverter {

    private static final Set<String> NON_PERSON_NAME_CONTEXT = Set.of(
            "company", "organization", "org", "employer", "business", "department",
            "address", "adr", "location", "office_location", "manager", "supervisor", "emergency"
    );

    private static final SemanticFieldSpec FULL_NAME_SPEC = new SemanticFieldSpec(
            "fullName",
            List.of("fn", "full_name", "fullname", "employee_full_name", "contact_name",
                    "person_name", "display_name", "formatted_name", "common_name", "cn", "name"),
            List.of(Set.of("full", "name"), Set.of("display", "name"), Set.of("employee", "name"), Set.of("contact", "name")),
            Set.of("name", "profile", "identity", "person", "contact"),
            NON_PERSON_NAME_CONTEXT,
            Set.of("first", "given", "last", "family", "middle", "user", "file", "company", "organization", "org", "city", "state", "country", "street", "department"),
            ValueShape.TEXT,
            1.2
    );

    private static final SemanticFieldSpec FIRST_NAME_SPEC = new SemanticFieldSpec(
            "firstName",
            List.of("first_name", "firstname", "given_name", "givenname", "first", "forename", "fname"),
            List.of(Set.of("first", "name"), Set.of("given", "name")),
            Set.of("name", "profile", "person"),
            NON_PERSON_NAME_CONTEXT,
            Set.of(),
            ValueShape.TEXT,
            1.1
    );

    private static final SemanticFieldSpec LAST_NAME_SPEC = new SemanticFieldSpec(
            "lastName",
            List.of("last_name", "lastname", "family_name", "familyname", "surname", "last", "lname"),
            List.of(Set.of("last", "name"), Set.of("family", "name")),
            Set.of("name", "profile", "person"),
            NON_PERSON_NAME_CONTEXT,
            Set.of(),
            ValueShape.TEXT,
            1.1
    );

    private static final SemanticFieldSpec MIDDLE_NAME_SPEC = new SemanticFieldSpec(
            "middleName",
            List.of("middle_name", "middlename", "middle", "additional_name"),
            List.of(Set.of("middle", "name"), Set.of("additional", "name")),
            Set.of("name", "profile", "person"),
            NON_PERSON_NAME_CONTEXT,
            Set.of(),
            ValueShape.TEXT,
            0.9
    );

    private static final SemanticFieldSpec PREFIX_SPEC = new SemanticFieldSpec(
            "prefix",
            List.of("prefix", "honorific_prefix", "salutation", "name_prefix"),
            List.of(Set.of("honorific", "prefix")),
            Set.of("name", "profile"),
            NON_PERSON_NAME_CONTEXT,
            Set.of(),
            ValueShape.TEXT,
            0.8
    );

    private static final SemanticFieldSpec SUFFIX_SPEC = new SemanticFieldSpec(
            "suffix",
            List.of("suffix", "honorific_suffix", "name_suffix"),
            List.of(Set.of("honorific", "suffix")),
            Set.of("name", "profile"),
            NON_PERSON_NAME_CONTEXT,
            Set.of(),
            ValueShape.TEXT,
            0.8
    );

    private static final SemanticFieldSpec EMAIL_SPEC = new SemanticFieldSpec(
            "email",
            List.of("email", "emails", "mail", "email_address", "work_email", "work_email_address",
                    "corporate_mail", "corporate_email", "employee_email", "business_email",
                    "personal_email", "home_email", "primary_email", "secondary_email", "e_mail"),
            List.of(Set.of("email"), Set.of("email", "address"), Set.of("corporate", "mail"), Set.of("employee", "mail")),
            Set.of("email", "emails", "contact", "work", "personal"),
            Set.of(),
            Set.of("verified", "enabled", "subscribed", "opt", "preference", "consent"),
            ValueShape.EMAIL,
            1.5
    );

    private static final SemanticFieldSpec PHONE_SPEC = new SemanticFieldSpec(
            "phone",
            List.of("phone", "phones", "tel", "telephone", "mobile", "mobile_contact", "mobile_number",
                    "cell", "cell_phone", "phone_number", "phone_numbers", "office_phone",
                    "office_phone_number", "work_phone", "home_phone", "contact_number", "fax",
                    "direct_line", "whatsapp"),
            List.of(Set.of("phone", "number"), Set.of("mobile", "contact"), Set.of("contact", "number"),
                    Set.of("office", "phone"), Set.of("work", "phone"), Set.of("home", "phone")),
            Set.of("phone", "phones", "contact", "work", "office", "mobile", "home"),
            Set.of(),
            Set.of("verified", "country_code", "extension_enabled"),
            ValueShape.PHONE,
            1.5
    );

    private static final Set<String> ROLE_PERSON_KEYS = Set.of(
            "organizer", "host", "host_name", "sender", "author", "creator", "created_by",
            "owner", "manager", "lead", "chair", "coordinator", "representative",
            "contact_person", "assignee", "user", "client", "customer", "member_name", "attendee"
    );

    private static final Set<String> NON_PERSON_FIELD_TOKENS = Set.of(
            "location", "venue", "place", "address", "adr", "street", "city", "state", "country",
            "summary", "title", "event", "meeting", "description", "purpose", "details", "note", "notes",
            "company", "organization", "org", "department", "designation", "role", "url", "website", "status"
    );

    private static final SemanticFieldSpec ORG_SPEC = new SemanticFieldSpec(
            "org",
            List.of("org", "organization", "organization_name", "company", "company_name",
                    "employer", "employer_name", "firm", "business_name", "agency", "enterprise"),
            List.of(Set.of("organization", "name"), Set.of("company", "name"), Set.of("employer", "name")),
            Set.of("employment", "work", "company", "organization"),
            Set.of(),
            Set.of("id", "size", "url", "website", "address", "phone"),
            ValueShape.TEXT,
            1.1
    );

    private static final SemanticFieldSpec DEPT_SPEC = new SemanticFieldSpec(
            "department",
            List.of("department", "dept", "division", "team", "unit", "org_unit", "practice"),
            List.of(Set.of("org", "unit"), Set.of("department", "name")),
            Set.of("employment", "work", "organization", "company"),
            Set.of(),
            Set.of("id", "code"),
            ValueShape.TEXT,
            0.9
    );

    private static final SemanticFieldSpec TITLE_SPEC = new SemanticFieldSpec(
            "title",
            List.of("job_title", "designation", "title", "occupation", "job_role", "position", "rank", "role"),
            List.of(Set.of("job", "title"), Set.of("job", "role"), Set.of("work", "title")),
            Set.of("employment", "work", "job"),
            Set.of("address", "location", "venue"),
            Set.of("page", "book", "article"),
            ValueShape.TEXT,
            1.0
    );

    private static final SemanticFieldSpec URL_SPEC = new SemanticFieldSpec(
            "url",
            List.of("url", "website", "web_site", "homepage", "link", "linkedin", "portfolio", "profile_url"),
            List.of(Set.of("web", "url"), Set.of("profile", "url")),
            Set.of(),
            Set.of(),
            Set.of(),
            ValueShape.URL,
            0.9
    );

    private static final SemanticFieldSpec BDAY_SPEC = new SemanticFieldSpec(
            "bday",
            List.of("bday", "birthday", "birth_date", "dob", "date_of_birth"),
            List.of(Set.of("birth", "date"), Set.of("date", "birth")),
            Set.of(),
            Set.of(),
            Set.of(),
            ValueShape.ANY,
            0.9
    );

    private static final SemanticFieldSpec NICKNAME_SPEC = new SemanticFieldSpec(
            "nickname",
            List.of("nickname", "nick_name", "alias", "preferred_name", "handle"),
            List.of(Set.of("preferred", "name"), Set.of("nick", "name")),
            Set.of(),
            Set.of(),
            Set.of(),
            ValueShape.TEXT,
            0.8
    );

    private static final SemanticFieldSpec NOTE_SPEC = new SemanticFieldSpec(
            "note",
            List.of("note", "notes", "bio", "biography", "about", "comments", "remarks"),
            List.of(Set.of("contact", "notes")),
            Set.of(),
            Set.of(),
            Set.of(),
            ValueShape.TEXT,
            0.8
    );

    private static final SemanticFieldSpec UID_SPEC = new SemanticFieldSpec(
            "uid",
            List.of("uid", "contact_id", "employee_id", "person_id", "uuid", "id"),
            List.of(Set.of("contact", "id"), Set.of("employee", "id")),
            Set.of(),
            Set.of("address", "organization", "company"),
            Set.of(),
            ValueShape.ANY,
            0.8
    );

    private record TypedValue(String vcardType, String value) {}

    private VcfSemanticConverter() {}

    static void writeVcf(JsonNode tree, Path target) throws IOException {
        if (tree == null || tree.isNull() || tree.isMissingNode()) {
            throw new ConversionException("NO_CONTACT_FIELDS: No contact fields found in empty JSON.");
        }

        DiscoveredEntities discovered = SemanticJsonDetector.discoverEntities(tree, Domain.VCF);
        List<JsonNode> rawContacts = discovered.entities();
        if (rawContacts.isEmpty()) {
            throw new ConversionException("NO_CONTACT_FIELDS: No contact records found in JSON.");
        }

        List<String> cards = new ArrayList<>();
        List<String> failures = new ArrayList<>();

        for (int i = 0; i < rawContacts.size(); i++) {
            JsonNode contact = rawContacts.get(i);
            if (contact == null || !contact.isObject() || contact.isEmpty()) {
                failures.add("Record #" + (i + 1) + " is not a contact object");
                continue;
            }
            String vcard = buildVcard(contact, i + 1, rawContacts.size(), discovered.parentScalarHints());
            cards.add(vcard);
        }

        if (cards.isEmpty()) {
            String msg = failures.isEmpty()
                    ? "No contact fields (such as name, email, or phone) found in JSON."
                    : String.join("; ", failures);
            throw new ConversionException("NO_CONTACT_FIELDS: " + msg);
        }

        Files.writeString(target, String.join("", cards), StandardCharsets.UTF_8);
    }

    private static String buildVcard(JsonNode item, int idx, int totalCount, Map<String, JsonNode> parentHints) {
        List<CandidateField> candidates = SemanticJsonDetector.flattenCandidates(item, Domain.VCF);
        Set<String> consumedPaths = new HashSet<>();

        String firstName = matchText(candidates, FIRST_NAME_SPEC, consumedPaths);
        String lastName = matchText(candidates, LAST_NAME_SPEC, consumedPaths);
        String middleName = matchText(candidates, MIDDLE_NAME_SPEC, consumedPaths);
        String prefix = matchText(candidates, PREFIX_SPEC, consumedPaths);
        String suffix = matchText(candidates, SUFFIX_SPEC, consumedPaths);
        String fullName = matchText(candidates, FULL_NAME_SPEC, consumedPaths);

        // Fallback for nested "organization: { name: ... }" when item has organization object at root
        String org = matchText(candidates, ORG_SPEC, consumedPaths);
        if (org == null) {
            Iterator<Map.Entry<String, JsonNode>> topIt = item.fields();
            while (topIt.hasNext()) {
                Map.Entry<String, JsonNode> topEntry = topIt.next();
                String normTop = SemanticJsonDetector.normalizeKey(topEntry.getKey());
                if (Set.of("organization", "company", "employer", "org").contains(normTop) && topEntry.getValue().isObject()) {
                    org = readTextByNorm(topEntry.getValue(), "name", "organization_name", "company_name", "title", "label");
                    if (org != null) {
                        for (String subK : List.of("name", "organization_name", "company_name", "title", "label")) {
                            consumedPaths.add(topEntry.getKey() + "." + subK);
                        }
                        break;
                    }
                }
            }
        }
        String dept = matchText(candidates, DEPT_SPEC, consumedPaths);
        String title = matchText(candidates, TITLE_SPEC, consumedPaths);

        // Extract multiple emails cleanly and validate malformed strings
        List<TypedValue> emails = collectEmails(item, candidates, consumedPaths, idx);
        List<TypedValue> phones = collectPhones(item, candidates, consumedPaths);
        List<TypedValue> addresses = collectAddresses(item, candidates, consumedPaths);

        // Fallback name resolution: role-based keys (e.g. organizer, host, author) -> value-pattern human names under random keys
        if ((fullName == null || fullName.isBlank()) && firstName == null && lastName == null) {
            List<CandidateField> allLeaves = SemanticJsonDetector.flattenAllLeaves(item);
            for (CandidateField leaf : allLeaves) {
                if (ROLE_PERSON_KEYS.contains(leaf.normalizedLeafKey()) && leaf.value().isTextual()) {
                    String raw = leaf.value().asText().trim();
                    String nameCandidate = extractPersonNameFromString(raw);
                    if (nameCandidate != null && !nameCandidate.isBlank()) {
                        fullName = nameCandidate;
                        consumedPaths.add(leaf.path());
                        break;
                    }
                }
            }
            if (fullName == null || fullName.isBlank()) {
                for (CandidateField leaf : allLeaves) {
                    if (isPathConsumed(leaf.path(), consumedPaths) || !leaf.value().isTextual()) continue;
                    if (hasNonPersonKeyToken(leaf)) continue;
                    String raw = leaf.value().asText().trim();
                    if (SemanticJsonDetector.looksLikeHumanName(raw)) {
                        fullName = raw;
                        consumedPaths.add(leaf.path());
                        break;
                    }
                }
            }
        }

        // Apply parent company hint if item belongs to company directory wrapper and lacks its own org
        if ((org == null || org.isBlank()) && parentHints != null) {
            for (Map.Entry<String, JsonNode> e : parentHints.entrySet()) {
                String n = SemanticJsonDetector.normalizeKey(e.getKey());
                if (Set.of("company", "company_name", "organization", "organization_name", "employer").contains(n)
                        && e.getValue().isTextual() && !e.getValue().asText().isBlank()) {
                    org = e.getValue().asText().trim();
                    break;
                }
            }
        }

        if ((fullName == null || fullName.isBlank()) && (firstName != null || lastName != null)) {
            fullName = String.join(" ",
                    Arrays.stream(new String[]{prefix, firstName, middleName, lastName, suffix})
                            .filter(s -> s != null && !s.isBlank())
                            .toList());
        }

        boolean hasAnyIdentity = (fullName != null && !fullName.isBlank())
                || !emails.isEmpty() || !phones.isEmpty() || (org != null && !org.isBlank());
        if (!hasAnyIdentity) {
            if (totalCount > 1 || title != null || !addresses.isEmpty()) {
                throw new ConversionException("INVALID_CONTACT_RECORD: Contact record #" + idx
                        + " is missing an identifiable name, email, or phone number.");
            }
            throw new ConversionException("NO_CONTACT_FIELDS: No contact fields (such as name, email, or phone) found in JSON.");
        }

        if (fullName == null || fullName.isBlank()) {
            if (org != null && !org.isBlank()) fullName = org;
            else if (!emails.isEmpty()) fullName = emails.get(0).value();
            else fullName = phones.get(0).value();
        }

        if ((firstName == null || firstName.isBlank()) && (lastName == null || lastName.isBlank())) {
            String trimmedFn = fullName.trim();
            if (trimmedFn.contains(",") && !trimmedFn.contains("@")) {
                String[] parts = trimmedFn.split(",", 2);
                lastName = parts[0].trim();
                firstName = parts[1].trim();
            } else {
                String[] parts = trimmedFn.split("\\s+", 2);
                firstName = parts[0];
                lastName = parts.length > 1 ? parts[1] : "";
            }
        }

        StringBuilder vc = new StringBuilder();
        vc.append("BEGIN:VCARD\r\n");
        vc.append("VERSION:3.0\r\n");
        appendVcfLine(vc, "FN:" + escapeVcardValue(fullName));
        appendVcfLine(vc, "N:" + escapeVcardValue(orEmpty(lastName)) + ";"
                + escapeVcardValue(orEmpty(firstName)) + ";"
                + escapeVcardValue(orEmpty(middleName)) + ";"
                + escapeVcardValue(orEmpty(prefix)) + ";"
                + escapeVcardValue(orEmpty(suffix)));

        if (org != null && !org.isBlank()) {
            String orgLine = dept != null && !dept.isBlank()
                    ? escapeVcardValue(org) + ";" + escapeVcardValue(dept)
                    : escapeVcardValue(org);
            appendVcfLine(vc, "ORG:" + orgLine);
        }
        if (title != null && !title.isBlank()) {
            appendVcfLine(vc, "TITLE:" + escapeVcardValue(title));
        }

        for (TypedValue email : emails) {
            appendVcfLine(vc, "EMAIL;TYPE=" + email.vcardType() + ":" + escapeVcardValue(email.value()));
        }
        for (TypedValue phone : phones) {
            appendVcfLine(vc, "TEL;TYPE=" + phone.vcardType() + ":" + escapeVcardValue(phone.value()));
        }
        for (TypedValue adr : addresses) {
            appendVcfLine(vc, "ADR;TYPE=" + adr.vcardType() + ":" + adr.value());
        }

        String url = matchText(candidates, URL_SPEC, consumedPaths);
        if (url != null && !url.isBlank()) appendVcfLine(vc, "URL:" + url.trim());

        String bday = matchText(candidates, BDAY_SPEC, consumedPaths);
        if (bday != null && !bday.isBlank()) appendVcfLine(vc, "BDAY:" + escapeVcardValue(bday));

        String nick = matchText(candidates, NICKNAME_SPEC, consumedPaths);
        if (nick != null && !nick.isBlank()) appendVcfLine(vc, "NICKNAME:" + escapeVcardValue(nick));

        String uid = matchText(candidates, UID_SPEC, consumedPaths);
        if (uid != null && !uid.isBlank()) appendVcfLine(vc, "UID:" + escapeVcardValue(uid));

        String note = matchText(candidates, NOTE_SPEC, consumedPaths);
        if (note != null && !note.isBlank()) appendVcfLine(vc, "NOTE:" + escapeVcardValue(note));

        appendCategoriesAndUnmapped(vc, item, consumedPaths);

        vc.append("END:VCARD\r\n");
        return vc.toString();
    }

    private static String matchText(List<CandidateField> candidates, SemanticFieldSpec spec, Set<String> consumedPaths) {
        Optional<DetectedMatch> match = SemanticJsonDetector.matchBest(candidates, spec);
        if (match.isEmpty()) return null;
        CandidateField c = match.get().candidate();
        if (!c.value().isValueNode()) return null;
        String text = c.value().asText().trim();
        if (text.isEmpty()) return null;
        consumedPaths.add(c.path());
        return text;
    }

    private static List<TypedValue> collectEmails(JsonNode item, List<CandidateField> candidates, Set<String> consumedPaths, int idx) {
        List<TypedValue> results = new ArrayList<>();
        Set<String> seenLower = new LinkedHashSet<>();

        List<DetectedMatch> matched = SemanticJsonDetector.matchAll(candidates, EMAIL_SPEC);
        for (DetectedMatch m : matched) {
            CandidateField c = m.candidate();
            JsonNode val = c.value();
            if (val.isArray()) {
                for (int i = 0; i < val.size(); i++) {
                    JsonNode el = val.get(i);
                    extractEmailFromNode(el, c.path(), c.contextTokens(), results, seenLower, idx);
                }
                consumedPaths.add(c.path());
            } else if (val.isObject()) {
                extractEmailFromNode(val, c.path(), c.contextTokens(), results, seenLower, idx);
                consumedPaths.add(c.path());
            } else if (val.isTextual()) {
                String raw = val.asText().trim();
                if (!raw.isEmpty()) {
                    if (SemanticJsonDetector.looksLikeEmailString(raw)) {
                        String clean = SemanticJsonDetector.extractEmailFromMailto(raw);
                        if (seenLower.add(clean.toLowerCase(Locale.ROOT))) {
                            String type = resolveEmailType(c.normalizedLeafKey(), c.contextTokens());
                            results.add(new TypedValue(type, clean));
                        }
                        consumedPaths.add(c.path());
                    } else if (!m.fuzzyFallback() && isExplicitEmailKey(c.normalizedLeafKey())) {
                        throw new ConversionException("INVALID_CONTACT_RECORD: Contact record #" + idx
                                + " has invalid email value '" + raw + "' in field '" + c.path() + "'.");
                    }
                }
            }
        }

        // Value-pattern fallback: find emails anywhere in arbitrary/random keys, nested objects, or arrays (e.g. attendees[])
        for (CandidateField leaf : SemanticJsonDetector.flattenAllLeaves(item)) {
            if (!leaf.value().isTextual()) continue;
            List<String> embedded = SemanticJsonDetector.extractEmailsFromText(leaf.value().asText());
            for (String email : embedded) {
                if (seenLower.add(email.toLowerCase(Locale.ROOT))) {
                    String type = resolveEmailType(leaf.normalizedLeafKey(), leaf.contextTokens());
                    results.add(new TypedValue(type, email));
                    if (leaf.value().asText().trim().equalsIgnoreCase(email)) {
                        consumedPaths.add(leaf.path());
                    }
                }
            }
        }
        return results;
    }

    private static void extractEmailFromNode(
            JsonNode node,
            String pathHint,
            List<String> ctx,
            List<TypedValue> out,
            Set<String> seenLower,
            int idx
    ) {
        if (node == null || node.isNull()) return;
        if (node.isTextual()) {
            String raw = node.asText().trim();
            if (raw.isEmpty()) return;
            if (!SemanticJsonDetector.looksLikeEmailString(raw)) {
                throw new ConversionException("INVALID_CONTACT_RECORD: Contact record #" + idx
                        + " has invalid email value '" + raw + "' in '" + pathHint + "'.");
            }
            String clean = SemanticJsonDetector.extractEmailFromMailto(raw);
            if (seenLower.add(clean.toLowerCase(Locale.ROOT))) {
                out.add(new TypedValue(resolveEmailType(SemanticJsonDetector.normalizeKey(pathHint), ctx), clean));
            }
        } else if (node.isObject()) {
            String addr = readTextByNorm(node, "email", "value", "address", "mail", "email_address");
            String label = readTextByNorm(node, "type", "label", "kind", "category");
            if (addr != null) {
                if (!SemanticJsonDetector.looksLikeEmailString(addr)) {
                    throw new ConversionException("INVALID_CONTACT_RECORD: Contact record #" + idx
                            + " has invalid email value '" + addr + "' in '" + pathHint + "'.");
                }
                String clean = SemanticJsonDetector.extractEmailFromMailto(addr);
                if (seenLower.add(clean.toLowerCase(Locale.ROOT))) {
                    List<String> combinedCtx = new ArrayList<>(ctx);
                    if (label != null) combinedCtx.add(label.toLowerCase(Locale.ROOT));
                    out.add(new TypedValue(resolveEmailType(label != null ? label.toLowerCase(Locale.ROOT) : "", combinedCtx), clean));
                }
            }
        }
    }

    private static List<TypedValue> collectPhones(JsonNode item, List<CandidateField> candidates, Set<String> consumedPaths) {
        List<TypedValue> results = new ArrayList<>();
        Set<String> seenNormalized = new LinkedHashSet<>();

        List<DetectedMatch> matched = SemanticJsonDetector.matchAll(candidates, PHONE_SPEC);
        for (DetectedMatch m : matched) {
            CandidateField c = m.candidate();
            JsonNode val = c.value();
            if (val.isArray()) {
                for (JsonNode el : val) {
                    extractPhoneFromNode(el, c.normalizedLeafKey(), c.contextTokens(), results, seenNormalized);
                }
                consumedPaths.add(c.path());
            } else if (val.isObject()) {
                extractPhoneFromNode(val, c.normalizedLeafKey(), c.contextTokens(), results, seenNormalized);
                consumedPaths.add(c.path());
            } else if (val.isValueNode() && SemanticJsonDetector.looksLikePhone(val)) {
                String raw = val.asText().trim();
                String canonical = raw.replaceAll("[^+0-9]", "");
                if (!canonical.isEmpty() && seenNormalized.add(canonical)) {
                    String type = resolvePhoneType(c.normalizedLeafKey(), c.contextTokens());
                    results.add(new TypedValue(type, raw));
                }
                consumedPaths.add(c.path());
            }
        }

        // Value-pattern fallback: capture formatted phones under arbitrary/random keys
        for (CandidateField leaf : SemanticJsonDetector.flattenAllLeaves(item)) {
            if (isPathConsumed(leaf.path(), consumedPaths)) continue;
            if (SemanticJsonDetector.looksLikeStrongPhoneValue(leaf.value())) {
                String raw = leaf.value().asText().trim();
                String canonical = raw.replaceAll("[^+0-9]", "");
                if (!canonical.isEmpty() && seenNormalized.add(canonical)) {
                    results.add(new TypedValue(resolvePhoneType(leaf.normalizedLeafKey(), leaf.contextTokens()), raw));
                    consumedPaths.add(leaf.path());
                }
            }
        }
        return results;
    }

    private static void extractPhoneFromNode(
            JsonNode node,
            String keyHint,
            List<String> ctx,
            List<TypedValue> out,
            Set<String> seenNormalized
    ) {
        if (node == null || node.isNull()) return;
        if (node.isValueNode() && SemanticJsonDetector.looksLikePhone(node)) {
            String raw = node.asText().trim();
            String canonical = raw.replaceAll("[^+0-9]", "");
            if (!canonical.isEmpty() && seenNormalized.add(canonical)) {
                out.add(new TypedValue(resolvePhoneType(keyHint, ctx), raw));
            }
        } else if (node.isObject()) {
            String num = readTextByNorm(node, "number", "phone", "value", "tel", "telephone", "phone_number");
            String label = readTextByNorm(node, "type", "label", "kind", "category");
            if (num != null && !num.isBlank()) {
                String canonical = num.replaceAll("[^+0-9]", "");
                if (!canonical.isEmpty() && seenNormalized.add(canonical)) {
                    List<String> combinedCtx = new ArrayList<>(ctx);
                    if (label != null) combinedCtx.add(label.toLowerCase(Locale.ROOT));
                    out.add(new TypedValue(resolvePhoneType(label != null ? label.toLowerCase(Locale.ROOT) : keyHint, combinedCtx), num.trim()));
                }
            }
        }
    }

    private static List<TypedValue> collectAddresses(JsonNode item, List<CandidateField> candidates, Set<String> consumedPaths) {
        List<TypedValue> results = new ArrayList<>();
        Set<String> seenAdr = new LinkedHashSet<>();

        for (CandidateField c : candidates) {
            String norm = c.normalizedLeafKey();
            if (!Set.of("adr", "address", "addresses", "office_location", "work_address",
                    "office_address", "home_address", "mailing_address", "location").contains(norm)) {
                continue;
            }
            JsonNode val = c.value();
            String adrType = resolveAddressType(norm, c.contextTokens());
            if (val.isTextual()) {
                String s = val.asText().trim();
                if (!s.isEmpty()) {
                    String formatted = ";;" + escapeVcardValue(s) + ";;;;";
                    if (seenAdr.add(formatted)) results.add(new TypedValue(adrType, formatted));
                    consumedPaths.add(c.path());
                }
            } else if (val.isObject()) {
                String formatted = formatStructuredAddress(val);
                if (formatted != null && seenAdr.add(formatted)) {
                    String innerType = readTextByNorm(val, "type", "label", "kind");
                    if (innerType != null) adrType = resolveAddressType(innerType.toLowerCase(Locale.ROOT), c.contextTokens());
                    results.add(new TypedValue(adrType, formatted));
                    consumedPaths.add(c.path());
                    markObjectChildrenConsumed(val, c.path(), consumedPaths);
                }
            } else if (val.isArray()) {
                for (int i = 0; i < val.size(); i++) {
                    JsonNode el = val.get(i);
                    if (el.isTextual() && !el.asText().isBlank()) {
                        String formatted = ";;" + escapeVcardValue(el.asText().trim()) + ";;;;";
                        if (seenAdr.add(formatted)) results.add(new TypedValue(adrType, formatted));
                    } else if (el.isObject()) {
                        String formatted = formatStructuredAddress(el);
                        if (formatted != null && seenAdr.add(formatted)) {
                            String innerType = readTextByNorm(el, "type", "label", "kind");
                            String elType = innerType != null ? resolveAddressType(innerType.toLowerCase(Locale.ROOT), c.contextTokens()) : adrType;
                            results.add(new TypedValue(elType, formatted));
                        }
                    }
                }
                consumedPaths.add(c.path());
            }
        }

        // Fallback: flat top-level address fields (e.g. street_address, city, state, postal_code, country)
        if (results.isEmpty()) {
            String flatFormatted = formatStructuredAddress(item);
            if (flatFormatted != null) {
                results.add(new TypedValue("HOME", flatFormatted));
                for (String k : List.of("street", "street_address", "address_line_1", "line1", "city", "town", "locality",
                        "state", "region", "province", "postal_code", "zip", "zip_code", "postcode", "postal", "country", "country_name")) {
                    consumedPaths.add(k);
                }
            }
        }
        return results;
    }

    private static String formatStructuredAddress(JsonNode obj) {
        if (obj == null || !obj.isObject()) return null;
        String poBox = orEmpty(readTextByNorm(obj, "po_box", "post_office_box"));
        String ext = orEmpty(readTextByNorm(obj, "extended", "line2", "address_line_2", "suite", "apt", "unit"));
        String street = orEmpty(readTextByNorm(obj, "street", "street_address", "address_line_1", "line1", "address", "full_address"));
        String city = orEmpty(readTextByNorm(obj, "city", "locality", "town"));
        String state = orEmpty(readTextByNorm(obj, "state", "region", "province"));
        String postal = orEmpty(readTextByNorm(obj, "postal_code", "zip", "zip_code", "postal", "postcode"));
        String country = orEmpty(readTextByNorm(obj, "country", "country_name", "country_code"));
        if (poBox.isEmpty() && ext.isEmpty() && street.isEmpty() && city.isEmpty() && state.isEmpty() && postal.isEmpty() && country.isEmpty()) {
            return null;
        }
        return escapeVcardValue(poBox) + ";" + escapeVcardValue(ext) + ";"
                + escapeVcardValue(street) + ";" + escapeVcardValue(city) + ";"
                + escapeVcardValue(state) + ";" + escapeVcardValue(postal) + ";" + escapeVcardValue(country);
    }

    private static void appendCategoriesAndUnmapped(StringBuilder vc, JsonNode item, Set<String> consumedPaths) {
        JsonNode catNode = findFieldByNorm(item, "categories", "tags", "groups", "labels");
        if (catNode != null) {
            List<String> cats = new ArrayList<>();
            if (catNode.isArray()) {
                catNode.forEach(el -> {
                    if (el.isValueNode() && !el.asText().isBlank()) cats.add(escapeVcardValue(el.asText().trim()));
                });
            } else if (catNode.isTextual() && !catNode.asText().isBlank()) {
                cats.add(escapeVcardValue(catNode.asText().trim()));
            }
            if (!cats.isEmpty()) {
                appendVcfLine(vc, "CATEGORIES:" + String.join(",", cats));
                consumedPaths.add("categories");
                consumedPaths.add("tags");
                consumedPaths.add("groups");
                consumedPaths.add("labels");
            }
        }

        // Preserve remaining identifiable scalar attributes as RFC 2426 X- properties
        List<CandidateField> all = SemanticJsonDetector.flattenCandidates(item, Domain.VCF);
        for (CandidateField c : all) {
            if (!c.value().isValueNode() || c.value().isNull()) continue;
            if (isPathConsumed(c.path(), consumedPaths)) continue;
            String val = c.value().asText().trim();
            if (val.isEmpty()) continue;
            String xKey = c.path().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "-").replaceAll("^-+|-+$", "");
            if (!xKey.isEmpty()) {
                appendVcfLine(vc, "X-ACKLET-" + xKey + ":" + escapeVcardValue(val));
            }
        }
    }

    private static boolean isPathConsumed(String path, Set<String> consumedPaths) {
        if (consumedPaths.contains(path)) return true;
        String norm = SemanticJsonDetector.normalizeKey(path);
        if (consumedPaths.contains(norm)) return true;
        for (String cp : consumedPaths) {
            if (path.startsWith(cp + ".") || path.startsWith(cp + "[")) return true;
        }
        return false;
    }

    private static void markObjectChildrenConsumed(JsonNode obj, String prefix, Set<String> consumedPaths) {
        Iterator<String> it = obj.fieldNames();
        while (it.hasNext()) {
            consumedPaths.add(prefix + "." + it.next());
        }
    }

    private static String resolveEmailType(String normKey, List<String> ctx) {
        if (hasQualifier(normKey, ctx, "work", "corporate", "company", "office", "employee", "business")) {
            return "INTERNET,WORK";
        }
        if (hasQualifier(normKey, ctx, "home", "personal", "private")) {
            return "INTERNET,HOME";
        }
        return "INTERNET";
    }

    private static String resolvePhoneType(String normKey, List<String> ctx) {
        if (hasQualifier(normKey, ctx, "fax")) {
            return "FAX";
        }
        if (hasQualifier(normKey, ctx, "office", "work", "corporate", "company", "business", "desk")) {
            return "WORK,VOICE";
        }
        if (hasQualifier(normKey, ctx, "home", "landline")) {
            return "HOME,VOICE";
        }
        return "CELL";
    }

    private static String resolveAddressType(String normKey, List<String> ctx) {
        if (hasQualifier(normKey, ctx, "office", "work", "corporate", "company", "business")) {
            return "WORK";
        }
        return "HOME";
    }

    private static boolean hasQualifier(String normKey, List<String> ctx, String... terms) {
        for (String t : terms) {
            if (normKey != null && normKey.contains(t)) return true;
            if (ctx != null && ctx.contains(t)) return true;
        }
        return false;
    }

    private static boolean isExplicitEmailKey(String normKey) {
        return normKey.contains("email") || normKey.endsWith("_mail") || normKey.equals("mail");
    }

    private static JsonNode findFieldByNorm(JsonNode obj, String... names) {
        if (obj == null || !obj.isObject()) return null;
        for (String name : names) {
            String target = SemanticJsonDetector.normalizeKey(name);
            Iterator<Map.Entry<String, JsonNode>> fields = obj.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> e = fields.next();
                if (SemanticJsonDetector.normalizeKey(e.getKey()).equals(target) && !e.getValue().isNull()) {
                    return e.getValue();
                }
            }
        }
        return null;
    }

    private static String readTextByNorm(JsonNode obj, String... names) {
        JsonNode node = findFieldByNorm(obj, names);
        if (node != null && node.isValueNode()) {
            String s = node.asText().trim();
            return s.isEmpty() ? null : s;
        }
        return null;
    }

    private static boolean hasNonPersonKeyToken(CandidateField field) {
        for (String t : SemanticJsonDetector.expandTokens(field.leafTokens())) {
            if (NON_PERSON_FIELD_TOKENS.contains(t)) return true;
        }
        for (String ctx : field.contextTokens()) {
            if (NON_PERSON_FIELD_TOKENS.contains(ctx)) return true;
        }
        return false;
    }

    private static String extractPersonNameFromString(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String s = raw.trim();
        int lt = s.indexOf('<');
        if (lt > 0 && s.contains(">")) {
            s = s.substring(0, lt).trim().replaceAll("^\"|\"$", "");
        }
        if (SemanticJsonDetector.looksLikeEmailString(s)) return null;
        if ("false".equalsIgnoreCase(s) || "true".equalsIgnoreCase(s) || "null".equalsIgnoreCase(s)) return null;
        return s.isEmpty() ? null : s;
    }

    private static String escapeVcardValue(String text) {
        if (text == null) return "";
        return text.replace("\\", "\\\\")
                .replace("\r\n", "\\n")
                .replace("\n", "\\n")
                .replace("\r", "\\n")
                .replace(";", "\\;")
                .replace(",", "\\,");
    }

    private static void appendVcfLine(StringBuilder sb, String line) {
        // RFC 2426 line folding at 75 octets keeps single lines unfolded cleanly when <= 75 bytes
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

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }
}
