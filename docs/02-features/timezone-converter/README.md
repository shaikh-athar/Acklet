---
title: "Time Zone Converter"
type: feature
status: done
created: 2026-12-07
last_updated: 2026-12-16
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - tool
  - timezone-converter
  - utilities
---

# Time Zone Converter

## 1. Basic Information
- **Summary:** 100% browser-based IANA time zone converter, live world clock, and multi-participant meeting planner with automatic Daylight Saving Time (DST) handling.
- **Purpose:** Lets distributed teams, travelers, and developers convert dates/times across global zones without manual UTC offset math or server round-trips.
- **Scope:**
  - **In scope:** Searchable IANA zone catalog with city/abbreviation aliases, single-source to multi-target time conversion, natural-language quick time parsing (`parseNaturalTimeQuery`), shareable URL query state, live World Clock cards with solar sunrise/sunset bars, 3-zone+ Meeting Planner overlap timeline, `12h`/`24h` toggle, DST skipped/repeated wall-time detection, and `localStorage` state persistence (`acklet.timezone-converter.v1`).
  - **Out of scope:** Server-side calendar sync (Google/Outlook OAuth), recurring meeting invites, and backend storage.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` id/slug `timezone-converter` (alias `timezone`, `tz`), subdomain `https://timezone-converter.acklet.com` (`http://timezone-converter.localhost:4200`), manifest in [timezone-converter.manifest.ts](../../../client/packages/tool-registry/src/manifests/timezone-converter.manifest.ts).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `timezone-converter`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:` [client/apps/tool-timezone-converter/](../../../client/apps/tool-timezone-converter/package.json), [timezone-converter.manifest.ts](../../../client/packages/tool-registry/src/manifests/timezone-converter.manifest.ts)
- **Architecture & Component Map:**
  - Hosted inside `<ts-shell [tool]="manifest" [config]="{ layout: 'fullBleed', showDescriptionCard: false }">` from [[03-modules/tool-shell-and-registry]] and routed via [[03-modules/subdomain-routing]] per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
  - [app.component.ts](../../../client/apps/tool-timezone-converter/src/app/app.component.ts) renders [TimezoneConverterComponent](../../../client/apps/tool-timezone-converter/src/components/timezone-converter.component.ts) (`OnPush`, Angular Signals) coordinating three tabs (`convert`, `clock`, `planner`), `ZonePickerComponent`, `WorldClockTabComponent`, `MeetingPlannerTabComponent`, `TimezoneBadgeComponent`, and `DropdownComponent`.
  - Pure TypeScript logic lives in [timezone-engine.ts](../../../client/apps/tool-timezone-converter/src/services/timezone-engine.ts) (`Intl.DateTimeFormat` formatter caches, wall-time resolution, DST status detection), [timezone-extras.ts](../../../client/apps/tool-timezone-converter/src/services/timezone-extras.ts) (solar sunrise/sunset metrics, natural-language query parser, URL share query codec), and [timezone-storage.ts](../../../client/apps/tool-timezone-converter/src/services/timezone-storage.ts).
- **Interfaces, APIs & Data Model:**
  - Zero backend APIs or Flyway migrations; all state models (`ZoneCatalogEntry`, `SourceResolutionResult`, `ConvertedZoneResult`, `WorldClockCardData`, `MeetingPlanResult`, `PersistedTimezoneState`) are defined in [timezone.models.ts](../../../client/apps/tool-timezone-converter/src/models/timezone.models.ts).
  - Shareable deep-link query params encode/decode source zone, targets, date/time, and format via `encodeShareQueryString` / `decodeShareQueryString`.
- **Dependencies & Licensing:** Zero third-party date/timezone dependencies; relies exclusively on standard browser `Intl.DateTimeFormat` and `Intl.supportedValuesOf('timeZone')` (with curated fallback list), Angular (`@angular/core`, `@angular/forms`), and `@acklet/tool-shell` Spartan UI primitives.
- **Design System, Accessibility & Responsive Constraints:**
  - Uses `BLUE_ACCENT` (`accent: 'blue'`, `#3B82F6` / `#2563EB`) and semantic dual-theme tokens per [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
  - Responsive layout adapts across desktop and mobile per [[03-modules/responsive-design-system]], with ARIA live status announcements (`statusAnnouncement`) for copy/share feedback and keyboard-accessible zone picker dropdowns.
- **Security, Privacy & Performance:**
  - 100% client-side computation with zero network egress; `timezone-storage.ts` validates every persisted zone via `isValidIanaZone` and degrades to an in-memory `Map` in private browsing.
  - Formatter instances are memoized in `partsFormatterCache`, `displayFormatterCache`, and `offsetFormatterCache` for 60 FPS live updates.
  - Verify with `npm --prefix client/apps/tool-timezone-converter test` (Vitest unit + DOM specs) and `node scripts/verify.mjs -B --app=tool-timezone-converter`.

## 3. Goals
- Provide zero-dependency, IANA-accurate global time conversions and DST transition handling without hardcoded UTC offsets.
- Unify time conversion, live world clocks with solar daylight cues, and multi-participant meeting overlap discovery in one `OnPush` workspace.

## 4. What We Have Done
- `2026-12-07` — Shipped `tool-timezone-converter` with `TIMEZONE_CONVERTER_MANIFEST`, three-tab workspace (`Convert`, `World Clock`, `Meeting Planner`), natural-language parser, solar day/night bars, and unit/component Vitest suites.
- `2026-12-09` — Created canonical `02-features/timezone-converter/README.md` under the restructured Obsidian vault.
- `2026-12-16` — Wired 26-language runtime `ToolI18nService` translation and `Intl` date/time locale formatting across `TimezoneConverterComponent`, `WorldClockTabComponent`, `MeetingPlannerTabComponent`, `ZonePickerComponent`, `DropdownComponent`, `timezone-engine.ts`, and `timezone-extras.ts` while preserving selected zones and natural-language queries (`timezone-i18n.spec.ts`).

## 5. What Remains
- Add dedicated Playwright E2E coverage inside the repository verification suite for DST transition dates and share-link hydration.

## 6. What We Need To Do
- Verify mobile tab overflow and keyboard focus restoration when closing `ZonePickerComponent` across narrow viewports.

## 7. What Can We Enhance
- Add `.ics` calendar invite download from a selected Meeting Planner overlap window.
- Surface explicit countdown badges for upcoming DST clock changes within 14 days.

## 8. Future Plans
- Optional integration with Acklet browser preferences for synchronized `12h`/`24h` time format across tools.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | Wired 26-language runtime `ToolI18nService` translation (`timezone.*` keys, `formatDayDelta`, `formatDiffLabel`, `Intl` locale date formatting, child tabs & zone pickers) while preserving zones/inputs; added `timezone-i18n.spec.ts` ([[03-modules/i18n-system]]) | Translate Time Zone Converter tabs, quick input controls, World Clock, and Meeting Planner dynamically across all 26 locales | `client/apps/tool-timezone-converter/src/{components/**,models/timezone.models.ts,services/{timezone-engine,timezone-extras}.ts,timezone-i18n.spec.ts}`, `client/public/assets/i18n/*.json` | Revert `ToolI18nService` bindings in `tool-timezone-converter` components and engine/extras error keys |
| 2026-12-09 | Created `README.md` matching Master Template and mapped `client/apps/tool-timezone-converter/` | Phase 2/3 vault restructuring — document undocumented live tool | `docs/02-features/timezone-converter/README.md` | `rm docs/02-features/timezone-converter/README.md` |
