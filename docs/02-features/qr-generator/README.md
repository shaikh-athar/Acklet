---
title: "QR Generator"
type: feature
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[02-features/qr-generator/description]]"
  - "[[02-features/qr-generator/feature]]"
  - "[[02-features/qr-generator/UI_REFERENCE]]"
  - "[[02-features/qr-generator/LEGEND]]"
  - "[[02-features/qr-generator/temporary-qr-codes]]"
  - "[[02-features/qr-generator/0-Requirements/features]]"
  - "[[02-features/qr-generator/0-Requirements/requirements]]"
  - "[[02-features/qr-generator/0-Requirements/field-matrix]]"
  - "[[02-features/qr-generator/0-Requirements/phased-breakdown]]"
  - "[[02-features/qr-generator/1-Progress/phase-3-progress]]"
  - "[[02-features/qr-generator/2-Implementation/component-tree]]"
  - "[[02-features/qr-generator/2-Implementation/service-design]]"
  - "[[02-features/qr-generator/2-Implementation/styling-guide]]"
  - "[[02-features/qr-generator/2-Implementation/testing-strategy]]"
  - "[[02-features/qr-generator/2-Implementation/deployment]]"
  - "[[02-features/qr-generator/3-Reference/api-reference]]"
  - "[[02-features/qr-generator/3-Reference/data-model]]"
  - "[[02-features/qr-generator/3-Reference/faq]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[04-decisions/ADR-006-qr-generator-scope-removal]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - acklet
  - feature
  - tool
  - qr-generator
  - utilities
---

# QR Generator

## 1. Basic Information
- **Summary:** Privacy-first QR code creation, design, verification, and hosted dynamic/temporary shortlink studio supporting 12 structured content types, scalable SVG/PNG/JPEG exports, `jsQR` multi-pass camera scannability verification, and Spring Boot hosted `/q/{code}` & `/api/v1/qr-links` endpoints.
- **Purpose:** Enables developers, marketers, and everyday users to generate high-contrast, scannable static, temporary expiring, and hosted dynamic QR codes with zero forced sign-up.
- **Scope:**
  - **In scope:**
    - **Phase 1 & 2 (Client-Side Studio):** 12 structured content types (URL + UTMs, Plain Text + Notes link mode, Email, Phone E.164, SMS, Wi-Fi, Location, Calendar iCal, vCard 3.0, Social, App Store, Crypto), solid foreground/background + independent corner locator colors with WCAG contrast guard, 11 module dot shapes, 8 corner squares, 10 corner dots, 18+ decorative CTA frames, center logo upload/presets with auto EC boost (`H`/`Q`), `jsQR` 4-pass scannability verifier, local `localStorage` history, and SVG/PNG/JPEG/clipboard export.
    - **Phase 3 (Backend Dynamic & Temporary QR Subsystem):** `/q/{code}` Base62 shortlink resolution, device-aware mobile routing, anonymous 256-bit manage keys, hosted landing pages (`/tools/qr-generator/view/:code`, `/tools/qr-generator/notes/:code`), passcode gate, DNT/GPC-compliant scan analytics, and Temporary (Expiring) QR codes (`temporary-panel/` + `verification-page/` + `/api/v1/qr-links`).
  - **Removed / Out of scope ([[04-decisions/ADR-006-qr-generator-scope-removal]]):** Batch QR modal, separate Brand Tab, and Linear/Radial Color Gradients were intentionally removed from product scope on Oct 24–25 to eliminate UI bloat and preserve reliable camera contrast.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` id/slug `qr` (alias `qr-generator`), subdomain `https://qr.acklet.com` (`http://qr.localhost:4200`), REST APIs `/api/v1/qr/**` & `/api/v1/qr-links/**`, public shortlink `/q/{code}`.

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `qr`
  - `surface:` `tools`
  - `execution_mode:` `hybrid`
  - `code_roots:` `client/apps/tool-qr-generator/`, `server/acklet/src/main/java/com/code/acklet/tool/tools/qr/`, `server/acklet/src/main/resources/db/migration/V54__dynamic_qr_codes.sql`
- **Architecture & Component Map:**
  - Hosted inside `<ts-shell>` (`fullBleed`) from [[03-modules/tool-shell-and-registry]], routed via [[03-modules/subdomain-routing]] and [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]], and backed by [[03-modules/backend-core]].
  - **Core Documentation Map (18 Active Sub-Docs):**
    - Overview & Specs: [[02-features/qr-generator/description]], [[02-features/qr-generator/feature]], [[02-features/qr-generator/UI_REFERENCE]], [[02-features/qr-generator/LEGEND]], [[02-features/qr-generator/temporary-qr-codes]].
    - Requirements: [[02-features/qr-generator/0-Requirements/features]], [[02-features/qr-generator/0-Requirements/requirements]], [[02-features/qr-generator/0-Requirements/field-matrix]], [[02-features/qr-generator/0-Requirements/phased-breakdown]].
    - Progress: [[02-features/qr-generator/1-Progress/phase-3-progress]] (earlier Phase 1/2 logs archived in `08-archive/tools/qr-generator/`).
    - Implementation: [[02-features/qr-generator/2-Implementation/component-tree]], [[02-features/qr-generator/2-Implementation/service-design]], [[02-features/qr-generator/2-Implementation/styling-guide]], [[02-features/qr-generator/2-Implementation/testing-strategy]], [[02-features/qr-generator/2-Implementation/deployment]].
    - Reference: [[02-features/qr-generator/3-Reference/api-reference]], [[02-features/qr-generator/3-Reference/data-model]], [[02-features/qr-generator/3-Reference/faq]].
- **Interfaces, APIs & Data Model:**
  - Public resolver `/q/{code}`, dynamic QR management `/api/v1/qr/**`, and hosted/temporary shortlinks `/api/v1/qr-links/**` documented in [[02-features/qr-generator/3-Reference/api-reference]] and [[02-features/qr-generator/3-Reference/data-model]].
- **Dependencies & Licensing (Verified Phase 3 `client/package.json`):**
  - `qr-code-styling` (`^1.9.2`, MIT): Styled matrix/dot/corner/logo rendering and export.
  - `jsqr` (`^1.4.0`, Apache-2.0): 4-pass in-browser camera scannability verification (`QRVerifierService`).
  - `jszip` (`^3.10.1`, MIT/GPLv3 dual — MIT option): Installed in monorepo `client/package.json` (previously used by removed Batch QR export; retained as shared monorepo dependency for other tools).
  - `libphonenumber-js` (`^1.13.12`, MIT): International E.164 phone parsing and validation.
  - `@acklet/tool-shell`, `rxjs` (`~7.8.0`, Apache-2.0), Spring Boot 3.4 / Java 21 / PostgreSQL / Flyway.
- **Design System, Accessibility & Responsive Constraints:**
  - Uses **Scoutie Sans** and **unified Acklet Blue** (`BLUE_ACCENT`: `#3B82F6` dark / `#2563EB` light) per [[03-modules/design-system]], [[03-modules/responsive-design-system]], and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
  - Contrast guard enforces $\ge 2.5:1$ scanner safety threshold and WCAG AA/AAA indicators.
- **Security, Privacy & Performance:**
  - Direct QR generation executes 100% in browser memory; dynamic/temporary links use `SHA-256` manage/owner token hashing, AES-256-GCM at-rest encryption for temporary payloads, strict CSP, `X-Robots-Tag: noindex, nofollow`, and DNT/GPC honoring.
  - Verify with `node scripts/verify.mjs -A`, `node scripts/verify.mjs -B --app=tool-qr-generator`, and `./scripts/smoke-test-qr-flow.sh`.

## 3. Goals
- Deliver instant, camera-verified static, temporary, and dynamic QR codes with minimal visual clutter and strict privacy defaults.
- Ensure every QR generated passes multi-pass `jsQR` decoding or surfaces an actionable one-click auto-fix.

## 4. What We Have Done
- `2026-10-28` — Shipped Phases 1–3: 12 content types, vector SVG + 11 dot styles + 18+ CTA frames + logo auto-EC, `jsQR` 4-pass verifier, Spring Boot dynamic `/q/{code}` + `/api/v1/qr/**` + `/api/v1/qr-links/**`, Temporary QR dashboard (`temporary-panel/`) + verification page (`verification-page/`), and scope streamlining per [[04-decisions/ADR-006-qr-generator-scope-removal]].
- `2026-12-09` — Migrated hub to Master Template, consolidated archived `/api/v1/qr-links`, Phase 3 deps, and glossary terms, indexed [[02-features/qr-generator/temporary-qr-codes]], and removed stale Batch QR / Brand Tab / Gradients claims.

## 5. What Remains
- Keep `QrGradientOptions` TypeScript stub cleanup synced once legacy `ColorCustomizerComponent` unit specs are retired.

## 6. What We Need To Do
- Expand Playwright E2E coverage for `QrTemporaryPanelComponent` extend/expire flows and `QrVerificationPageComponent`.

## 7. What Can We Enhance
- Add SVG print-bleed guides and CMYK preview warnings for Print (2048px) exports.

## 8. Future Plans
- Custom domain CNAME support for hosted `/q/{code}` dynamic shortlinks.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Converted hub to Master Template; merged `/api/v1/qr-links`, Phase 3 deps & glossary terms from archive; indexed `temporary-qr-codes.md`; updated `component-tree.md` & `deployment.md`; removed Batch/Brand/Gradient claims per `ADR-006` | Phase 2/3 vault restructuring & `ADR-006` alignment | `docs/02-features/qr-generator/**/*.md` | `git checkout -- docs/02-features/qr-generator/` |
