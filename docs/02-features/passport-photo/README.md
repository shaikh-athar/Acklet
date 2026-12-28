---
title: "Passport & ID Photo Resizer"
type: feature
status: done
created: 2026-11-20
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - tool
  - passport-photo
  - images
---

# Passport & ID Photo Resizer

## 1. Basic Information
- **Summary:** 100% browser-based passport, visa, and exam ID photo resizer with 34+ country presets, aspect-locked cropping, binary-search KB compression, DPI metadata injection, and multi-paper print sheet export.
- **Purpose:** Enables applicants to prepare compliant government/portal ID photos and multi-copy print sheets without uploading sensitive portrait photos to third-party servers.
- **Scope:**
  - **In scope (Phase 1):** Magic-byte image ingestion (JPG, PNG, WebP, browser HEIC up to 50 MB), 34+ country/exam presets + custom `mm`/`cm`/`in`/`px` sizes, interactive crop/rotate/flip with optional head/eye oval guide, binary-search KB target sizing, `72/150/300/600 DPI` injection (`JFIF APP0` / `pHYs`), and Print Sheet generator (`A4`, `A5`, `Letter`, `4×6 in`, `5×7 in`, `Custom`) exporting JPG/PNG/PDF.
  - **Out of scope (Phase 1):** Phase 2 background removal/replacement and auto face-centering flags gated behind `PASSPORT_FEATURE_FLAGS`.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` slug `passport-photo` (aliases `passport`, `passport-resizer`), subdomain `https://passport-photo.acklet.com` (`http://passport-photo.localhost:4200`), manifest in [passport-photo.manifest.ts](../../../client/packages/tool-registry/src/manifests/passport-photo.manifest.ts).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `passport-photo`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:` [client/apps/tool-passport-photo/README.md](../../../client/apps/tool-passport-photo/README.md), [passport-photo.manifest.ts](../../../client/packages/tool-registry/src/manifests/passport-photo.manifest.ts)
- **Architecture & Component Map:**
  - Mounted inside `<ts-shell>` from [[03-modules/tool-shell-and-registry]] and served via [[03-modules/subdomain-routing]] per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
  - Supports drag-and-drop, clipboard paste, and file picker ingestion; renders an interactive aspect-locked crop canvas, DPI/target-KB controls, and a millimeter-accurate Print Sheet composer.
  - Phase 2 enhancements remain disabled behind `PASSPORT_FEATURE_FLAGS` in `client/apps/tool-passport-photo/src/config/feature-flags.config.ts`.
- **Interfaces, APIs & Data Model:**
  - Zero backend endpoints or database storage; all raster cropping, DPI header writing (`JFIF APP0` / PNG `pHYs`), and PDF sheet assembly run in browser memory.
  - Country presets cover India (`35×35 mm`, OCI `2×2 in`, PAN `25×35 mm`, UPSC/SSC/NEET/JEE `35×45 mm`, Stamp `20×25 mm`, Signature `50×20 mm`), US (`2×2 in`, DV Lottery `600×600 px`), UK, Schengen, Canada, Australia, UAE, Singapore, Malaysia, Indonesia, Vietnam/Thailand, Philippines, Hong Kong, China, Japan, Germany, France, Ireland, South Korea, Saudi Arabia, Turkey, Pakistan, Bangladesh, New Zealand, Brazil, Nigeria, South Africa, and Standard ID.
- **Dependencies & Licensing:** Uses Canvas 2D APIs, `pdf-lib` (MIT) for PDF print sheets, and `@acklet/tool-shell` Spartan UI primitives.
- **Design System, Accessibility & Responsive Constraints:**
  - Follows [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] for Light/Dark WCAG AA contrast (`>= 4.5:1`), plus [[03-modules/responsive-design-system]] across desktop (`1366×768`) and mobile (`375×667`), with keyboard-accessible crop controls.
- **Security, Privacy & Performance:**
  - Magic-byte upload validation, EXIF orientation preservation, memory downscaling for ultra-high-resolution images, and blob URL revocation verified across 20-upload leak checks.
  - **Testing & Verification Suite:**
    - Unit & Integration ([layer-a-unit.spec.ts](../../../client/apps/tool-passport-photo/tests/layer-a-unit.spec.ts), [layer-b-integration.spec.ts](../../../client/apps/tool-passport-photo/tests/layer-b-integration.spec.ts)): `cd client/apps/tool-passport-photo && npm test`.
    - Playwright E2E, `@axe-core/playwright` WCAG AA & 12 MP performance ([passport-photo.e2e.spec.ts](../../../client/apps/tool-passport-photo/tests/e2e/passport-photo.e2e.spec.ts)): `cd client/apps/tool-passport-photo && npm run test:e2e`.
    - Unified runner ([run_all.mjs](../../../client/apps/tool-passport-photo/tests/run_all.mjs) writing [report.md](../../../client/apps/tool-passport-photo/test-report/report.md) & [report.json](../../../client/apps/tool-passport-photo/test-report/report.json)): `cd client/apps/tool-passport-photo && npm run test:all`.
    - Independent Python Pillow oracle ([verify_output.py](../../../client/apps/tool-passport-photo/tests/verify_output.py)): `tests/.venv/bin/python tests/verify_output.py <file> --preset india_passport [--format jpg|png] [--dpi 300] [--max-kb N] [--json]`.

## 3. Goals
- Guarantee exact millimeter-to-pixel dimension accuracy (`round(mm / 25.4 * DPI)`), verified DPI headers, and strict KB file-size ceilings in the browser.
- Maintain zero server image uploads and WCAG AA accessibility across desktop and mobile flows.

## 4. What We Have Done
- `2026-11-20` — Completed Phase 1 implementation (34+ country presets, crop/flip/rotate, binary-search KB compression, DPI injection, multi-paper Print Sheet JPG/PNG/PDF export) and 5-layer Vitest + Playwright + Python Pillow verification suite.
- `2026-12-09` — Migrated `passport-photo` docs into `02-features/passport-photo/README.md` with Master Template sections, Obsidian wikilinks, and fixed relative code paths (`../../../client/...`).

## 5. What Remains
- Enable and verify Phase 2 capabilities gated behind `PASSPORT_FEATURE_FLAGS` (background cleanup and automated portrait framing).

## 6. What We Need To Do
- Complete UX validation for Phase 2 background replacement before flipping `PASSPORT_FEATURE_FLAGS`.

## 7. What Can We Enhance
- Add live millimeter ruler ticks on the Print Sheet preview and one-click preset search aliases for regional visa portals.

## 8. Future Plans
- Expand Phase 2 intelligent head-ratio validation and background uniformity checks.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template, replaced legacy standalone architecture ref with [[03-modules/subdomain-routing]], fixed `../../../client/` paths | Phase 2/3 vault migration & link hygiene | `docs/02-features/passport-photo/README.md` | `git checkout -- docs/02-features/passport-photo/README.md` |
