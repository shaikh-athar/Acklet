---
title: "Barcode Generator"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/barcode-generator/spec]]"
  - "[[02-features/barcode-generator/bulk-spec]]"
  - "[[02-features/barcode-generator/responsive-architecture]]"
  - "[[02-features/barcode-generator/label-templates]]"
  - "[[02-features/barcode-generator/format-registry]]"
  - "[[02-features/barcode-generator/temporary-codes]]"
  - "[[02-features/barcode-generator/security]]"
  - "[[02-features/barcode-generator/test-vectors]]"
  - "[[02-features/barcode-generator/changelog]]"
  - "[[02-features/barcode-generator/0-Requirements/features]]"
  - "[[02-features/barcode-generator/0-Requirements/requirements]]"
  - "[[02-features/barcode-generator/0-Requirements/library-selection]]"
  - "[[02-features/barcode-generator/0-Requirements/phased-breakdown]]"
  - "[[02-features/barcode-generator/1-Progress/implementation-log]]"
  - "[[02-features/barcode-generator/1-Progress/issues-and-fixes]]"
  - "[[02-features/barcode-generator/2-Implementation/component-tree]]"
  - "[[02-features/barcode-generator/2-Implementation/service-design]]"
  - "[[02-features/barcode-generator/2-Implementation/styling-guide]]"
  - "[[02-features/barcode-generator/2-Implementation/testing-strategy]]"
  - "[[02-features/barcode-generator/2-Implementation/deployment]]"
  - "[[02-features/barcode-generator/3-Reference/glossary]]"
  - "[[02-features/barcode-generator/3-Reference/faq]]"
  - "[[02-features/barcode-generator/3-Reference/links]]"
  - "[[02-features/barcode-generator/3-Reference/learnings]]"
  - "[[02-features/qr-generator/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
  - "[[08-archive/tools/barcode-generator/phase-1-progress]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - barcode-generator
  - hybrid
  - gs1
---

# Barcode Generator

Part of [[00-index/features-moc]]. Built inside [[03-modules/tool-shell-and-registry]] on [[03-modules/subdomain-routing]], styled with [[03-modules/design-system]] and [[03-modules/responsive-design-system]] per [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]], with opt-in server-enforced expiring codes hosted by [[03-modules/backend-core]].

## 1. Basic Information
- **Summary:** Browser-first 1D and 2D industrial barcode studio supporting 31 symbologies, single-item design, bulk CSV/list batch generation (A4/US Letter sheets and thermal rolls), isolated iframe printing, and opt-in server-enforced temporary expiring barcodes.
- **Purpose:** Lets retail teams, logistics operators, publishers, and developers generate standards-compliant, scanner-verified barcodes and print-ready label sheets without installing desktop label software.
- **Scope:**
  - **In scope:** 31 1D/2D symbologies (GS1 Mod-10, Code 128/39/93, ITF-14, Data Matrix, PDF417, Aztec, GS1 DataBar), single + bulk generation (up to 500 items), vector SVG/PDF + 300 DPI PNG + ZIP exports, runtime caption styling, silent `BarcodeDetector`/`@zxing/library` verification, and opt-in server-enforced temporary expiring codes ([[02-features/barcode-generator/temporary-codes]]).
  - **Out of scope:** QR Code creation and hosted dynamic QR redirects (owned by [[02-features/qr-generator/README]]; URL inputs show a `"Make QR"` suggestion chip instead) and GS1-128 interactive AI builder (Phase 3).
- **Entry Point / URL:**
  - Canonical `TOOL_REGISTRY` slug: `barcode` (alias: `barcode-generator`)
  - Subdomain: `https://barcode.acklet.com` (local: `barcode.localhost:4300` or `barcode.localhost:4200`; portal routes `/barcode`, `/barcode/:slug`, `/barcode-generator`, `/tools/barcode-generator`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `barcode`
  - `surface:` `tools`
  - `execution_mode:` `hybrid` (`100% browser-side` for standard & bulk barcodes; optional backend `/api/v1/temp-codes` egress solely when creating/verifying Temporary Expiring Barcodes)
  - `code_roots:`
    - Frontend App: [`client/apps/tool-barcode-generator/`](../../../client/apps/tool-barcode-generator/src/main.ts)
    - Registry Manifest: [`barcode.manifest.ts`](../../../client/packages/tool-registry/src/manifests/barcode.manifest.ts)
    - Unified Render & Sheet Engines: [`render.service.ts`](../../../client/apps/tool-barcode-generator/src/services/render.service.ts), [`sheet-layout.service.ts`](../../../client/apps/tool-barcode-generator/src/services/sheet-layout.service.ts), [`responsive-tokens.ts`](../../../client/apps/tool-barcode-generator/src/config/responsive-tokens.ts)
    - Temporary Barcodes Backend: [`TempCodeController.java`](../../../server/acklet/src/main/java/com/code/acklet/tool/tools/barcode/controller/TempCodeController.java)

### Core Architectural Principles
1. **100% Client-Side Standard & Bulk Execution + Temporary Code Egress Exception:** Standard 1D/2D barcodes, check digits, and bulk CSV sheets execute entirely in browser memory with zero network calls. Only opt-in **Temporary Expiring Barcodes** communicate with `/api/v1/temp-codes` (`TempCodeController`) for UTC clock expiry, Crockford Base32 80-bit tokens, AES-256-GCM encryption at rest, and scheduled purges ([[02-features/barcode-generator/temporary-codes]]).
2. **Unified Rendering Pipeline Parity:** Single generation (`Content` tab) and bulk generation (`Bulk` tab) call the identical `RenderService`, producing byte-identical SVG paths, quiet zones, and typography.
3. **Single Page Model Engine (`SheetLayoutService`):** Computes `SheetPageModel[]` and `RollLabelModel[]` in millimeters once; live preview, vector PDF (`PdfBuilderService`), raster PNG sheets, and isolated `@page` iframe printing consume the same model.
4. **Generate-Gated Preview & Runtime Caption Styling:** Preview shows clean dashed placeholders until `"Generate N barcodes"` is clicked; floating toast toolbar adjusts captions live using unitless SVG coordinates and `textLength` clamping.
5. **Canonical 5-Tier Responsive System:** Uses `xs` (`<400px`), `sm` (`400–639px`), `md` (`640–1023px`), `lg` (`1024–1439px`), and `xl` (`1440px+`) tokens in `responsive-tokens.ts` ([[02-features/barcode-generator/responsive-architecture]]).
6. **High-Contrast Paper Stage & Acklet Blue:** Barcode preview renders on a clean paper stage in both Light and Dark themes, paired with Acklet Blue (`#2563EB` / `#3B82F6`) controls and scoped `Manrope` typography.

### Complete Documentation Index
| Category | Document | Description |
|---|---|---|
| **Root Topic** | [[02-features/barcode-generator/spec]] | Core technical specification, workspace layout, and 5-tier rules |
| **Root Topic** | [[02-features/barcode-generator/bulk-spec]] | Bulk batch generation, CSV gather overlay, and sheet/roll export spec |
| **Root Topic** | [[02-features/barcode-generator/responsive-architecture]] | Canonical 5-tier (`xs`..`xl`) responsive layout and 0.05s preview toggle |
| **Root Topic** | [[02-features/barcode-generator/label-templates]] | A4, US Letter, and thermal roll physical dimensions |
| **Root Topic** | [[02-features/barcode-generator/format-registry]] | Rules, charsets, and check-digit schemas for all 31 symbologies |
| **Root Topic** | [[02-features/barcode-generator/temporary-codes]] | Server-enforced expiring barcodes (`/api/v1/temp-codes`, AES-256-GCM) |
| **Root Topic** | [[02-features/barcode-generator/security]] | Zero-egress baseline (plus temp-code exception), XSS/CSV defense, CSP |
| **Root Topic** | [[02-features/barcode-generator/test-vectors]] | Checksum, rejection, injection, fuzz vectors + 68-row format matrix |
| **Root Topic** | [[02-features/barcode-generator/changelog]] | Chronological release notes and UI/engine updates |
| **0-Requirements** | [[02-features/barcode-generator/0-Requirements/features]] | Feature inventory, acceptance criteria, and scope boundaries |
| **0-Requirements** | [[02-features/barcode-generator/0-Requirements/requirements]] | Hard architectural rules, math/print standards, and temp-code exception |
| **0-Requirements** | [[02-features/barcode-generator/0-Requirements/library-selection]] | Pure 1D SVG adapter + Phase 2+ pinned dependencies (`bwip-js`, `@zxing`, `jszip`) |
| **0-Requirements** | [[02-features/barcode-generator/0-Requirements/phased-breakdown]] | Phase 1 (1D), Phase 2 (Bulk/Sheets), and Phase 3 (GS1 AI) roadmap |
| **1-Progress** | [[02-features/barcode-generator/1-Progress/implementation-log]] | Chronological engineering milestones and decisions |
| **1-Progress** | [[02-features/barcode-generator/1-Progress/issues-and-fixes]] | Resolved bugs across bulk, SVG scaling, contrast, and responsive UI |
| **2-Implementation** | [[02-features/barcode-generator/2-Implementation/component-tree]] | Component hierarchy, signals, and modals |
| **2-Implementation** | [[02-features/barcode-generator/2-Implementation/service-design]] | Render, SheetLayout, PdfBuilder, and BulkGenerator services |
| **2-Implementation** | [[02-features/barcode-generator/2-Implementation/styling-guide]] | Design tokens, Acklet Blue palette, typography, and focus rings |
| **2-Implementation** | [[02-features/barcode-generator/2-Implementation/testing-strategy]] | Unit test matrix (19+ suites, Vitest specs) |
| **2-Implementation** | [[02-features/barcode-generator/2-Implementation/deployment]] | Bootstrap, `angular.json`, subdomain routing, and Caddy config |
| **3-Reference** | [[02-features/barcode-generator/3-Reference/glossary]] | Symbology terms (Mod-10, Bearer Bars, Quiet Zone, etc.) |
| **3-Reference** | [[02-features/barcode-generator/3-Reference/faq]] | Frequently asked questions on GS1, retail codes, and privacy |
| **3-Reference** | [[02-features/barcode-generator/3-Reference/links]] | GS1/ISO specs and Acklet module cross-links |
| **3-Reference** | [[02-features/barcode-generator/3-Reference/learnings]] | Pure SVG rendering, `SheetLayoutService` math, and lessons learned |
| **Archive** | [[08-archive/tools/barcode-generator/phase-1-progress]] | Completed Phase 1 milestone snapshot |

## 3. Goals
- Produce standards-compliant, scanner-verified 1D and 2D barcodes with zero-dependency core 1D vector rendering.
- Maintain byte-identical parity across single preview, bulk sheet preview, vector PDF, and isolated iframe print output.
- Enforce strict server-side cryptographic expiry for opt-in Temporary Expiring Barcodes while keeping standard/bulk modes 100% browser-local.

## 4. What We Have Done
- `2026-11-10` — Shipped Phase 1 (31 symbologies, GS1 Mod-10, design studio) and Phase 2 (Bulk studio, `SheetLayoutService`, `PdfBuilderService`, runtime caption toolbar, `VerifyService`, 5-tier responsive layout).
- `2026-11-25` — Shipped Temporary Expiring Barcodes (`temporary-panel`, `verification-page`, `TempCodeController`, Flyway `V58`–`V59`).
- `2026-12-09` — Merged archived `library-licenses.md` -> `0-Requirements/library-selection.md` and `format-matrix.md` -> `test-vectors.md`, reconciled `temporary-codes.md` server egress across docs, aligned `5-Tier` naming, fixed all wrong-depth relative links, and applied Master Template across all 23 docs.

## 5. What Remains
- Complete Phase 3 GS1-128 Application Identifier (AI) interactive builder and healthcare GS1 DataMatrix parser.
- Add `executionMode: 'browser'` or `'hybrid'` explicitly to `barcode.manifest.ts`.

## 6. What We Need To Do
- Keep `spec.md`, `security.md`, and `0-Requirements/requirements.md` synchronized whenever `/api/v1/temp-codes` endpoints or rate limits change.
- Run `cd client && npx vitest run apps/tool-barcode-generator` on any symbology or `SheetLayoutService` update.

## 7. What Can We Enhance
- Add interactive GS1 AI builder form (`(01)`, `(10)`, `(17)`, `(21)`, `(310x)`).
- Add Pharmacode industrial symbology support.

## 8. Future Plans
- Optional authenticated workspace library for saving recurring label templates and batch manifests.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Merged `library-licenses.md` & `format-matrix.md`, fixed wrong-depth links & `changelog.md` links, reconciled `temporary-codes.md` egress, fixed `5-Tier`, applied Master Template | Docs vault restructuring (Stage B) | `docs/02-features/barcode-generator/**` | `git checkout -- docs/02-features/barcode-generator/` |
| 2026-11-25 | Shipped Temporary Expiring Barcodes end-to-end | Server-enforced expiring barcode feature | `client/apps/tool-barcode-generator/*`, `server/acklet/.../barcode/*` | Revert temp-code feature commits |
