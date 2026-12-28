---
title: "URL Shortener"
type: feature
status: done
created: 2026-11-03
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[02-features/url-shortener/dev-notes]]"
  - "[[02-features/url-shortener/0-Requirements/features]]"
  - "[[02-features/url-shortener/0-Requirements/requirements]]"
  - "[[02-features/url-shortener/1-Progress/phase-1-progress]]"
  - "[[02-features/url-shortener/2-Implementation/component-tree]]"
  - "[[02-features/url-shortener/2-Implementation/service-design]]"
  - "[[02-features/url-shortener/3-Reference/faq]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - tool
  - url-shortener
  - links
---

# URL Shortener

## 1. Basic Information
- **Summary:** Enterprise-grade link shortening and redirect service with Spring Boot PostgreSQL persistence, AES-256-GCM encrypted destination storage, server-rendered password unlock, concurrency-safe click limits, and offline-resilient Angular management UI.
- **Purpose:** Gives users fast, zero-signup short links (`/s/{code}`) with custom expiration, one-time consumption, click caps, and zero visitor IP logging.
- **Scope:**
  - **In scope (Phase 1):** Dedicated `/` creation workspace and `/links` management dashboard, Base62 + custom alias slugs, 5 deterministic link statuses (`Active`, `Scheduled`, `Expired`, `Limit reached`, `Deactivated`), server-rendered BCrypt password unlock, 10-step `/s/{code}` redirect engine, AES-256-GCM at-rest encryption for URLs/labels/tags, 90-day retention purge, RFC 4180 CSV & JSON recovery backup, and QR Generator handoff.
  - **Out of scope:** Raw visitor IP storage, client-side plaintext disclosure of locked URLs, and multi-tenant team RBAC.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` slug `urlshortener` (alias `short`), subdomain `https://urlshortener.acklet.com` (`http://urlshortener.localhost:<port>`), REST API `/api/v1/short-links`, public redirect `/s/{code}`.

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `urlshortener`
  - `surface:` `tools`
  - `execution_mode:` `hybrid`
  - `code_roots:` `client/apps/tool-urlshortener/`, `server/acklet/src/main/java/com/code/acklet/tool/tools/shortener/`, `server/acklet/src/main/resources/db/migration/V56__short_links.sql`
- **Architecture & Component Map:**
  - Hosted inside `<ts-shell>` (`fullBleed`) from [[03-modules/tool-shell-and-registry]] and served via [[03-modules/subdomain-routing]] per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]], backed by [[03-modules/backend-core]].
  - Full component hierarchy (`UrlShortenerComponent`, `ActionDropdownComponent`, root-level mobile filter bottom sheet escaping `backdrop-filter` containing blocks) documented in [[02-features/url-shortener/2-Implementation/component-tree]] and [[02-features/url-shortener/dev-notes]].
  - Backend services (`ShortLinkService`, `ShortRedirectService`, `ShortenerSecurityHelper`, `ShortenerCryptoService`, `ShortenerHtmlRenderer`) documented in [[02-features/url-shortener/2-Implementation/service-design]].
- **Interfaces, APIs & Data Model:**
  - Endpoints `/api/v1/short-links/**` (protected by `X-Owner-Token` SHA-256 hash) and public `/s/{code}` / `/s/{code}+` preview documented in [[02-features/url-shortener/0-Requirements/features]] and [[02-features/url-shortener/0-Requirements/requirements]].
  - Flyway migrations `V56__short_links.sql` (plus `V57` daily clicks & abuse reports); FAQ in [[02-features/url-shortener/3-Reference/faq]].
- **Dependencies & Licensing:** Angular 22 standalone signals, RxJS (`shareReplay`, exponential backoff), Spring Boot 3.4 / Java 21, JDK JCE `AES/GCM/NoPadding`, Spring Security `BCryptPasswordEncoder` (12 rounds + legacy PBKDF2 auto-upgrade), Flyway, PostgreSQL.
- **Design System, Accessibility & Responsive Constraints:**
  - Originally styled with Calm Bronze/Amber (`#C98B4E`) tokens; platform-wide standardization is governed by [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
  - Responsive across 320px mobile cards (`.mobile-link-card` with `overflow: visible` and z-index elevation for dropdowns), 600–1023px 2-column grid, and `>= 1024px` sticky table per [[03-modules/responsive-design-system]].
- **Security, Privacy & Performance:**
  - SSRF loopback/private-CIDR blocklist, IDN Punycode normalization, AES-256-GCM at-rest encryption (`APP_ENCRYPTION_KEY`), peppered HMAC-SHA256 IP rate limiting, signed `HttpOnly` unlock cookies, and `shortenerErrorInterceptor` sanitizing technical error strings.
  - Verification & progress log in [[02-features/url-shortener/1-Progress/phase-1-progress]]: 35/35 Vitest (`apps/tool-urlshortener`), 21+9 Java unit/crypto/data-protection tests, `node scripts/verify.mjs -A`, and `node scripts/verify.mjs -B --app=tool-urlshortener`.

## 3. Goals
- Guarantee zero plaintext destination exposure for protected links and zero raw visitor IP persistence.
- Provide resilient offline-safe browsing/export and sub-320px responsive usability without dropdown clipping.

## 4. What We Have Done
- `2026-11-03` — Completed Phase 1 + 1.5 + 1.6 (`V56`/`V57` schema, AES-256-GCM field encryption, Part C attribute filters, bulk operations, sanitized error interceptor, offline resilience, responsive 5-row mobile cards, 35 Vitest + 30 JUnit passing).
- `2026-12-09` — Migrated hub to Master Template, converted all sub-files to 9-key frontmatter, and resolved `.mobile-link-card` overflow contradiction in [[02-features/url-shortener/dev-notes]].

## 5. What Remains
- Align legacy `--btn-primary-bg: #C98B4E` bronze styling overrides with [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] unified Acklet Blue tokens where appropriate.

## 6. What We Need To Do
- Add automated Playwright end-to-end tests covering `/s/{code}` password unlock flow and offline banner fallback.

## 7. What Can We Enhance
- Surface 14-day click sparkline CSV export alongside the full link backup JSON.

## 8. Future Plans
- Optional authenticated workspace sync linking anonymous `X-Owner-Token` links to signed-in Acklet accounts.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Converted hub to Master Template, added 9-key frontmatter to 7 sub-files, fixed `.mobile-link-card` overflow contradiction in `dev-notes.md` | Phase 2/3 vault restructuring & accuracy audit | `docs/02-features/url-shortener/*.md`, subfolders | `git checkout -- docs/02-features/url-shortener/` |
