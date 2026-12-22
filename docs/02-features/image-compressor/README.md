---
title: "Acklet Image Compressor"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-21
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-compressor/architecture]]"
  - "[[02-features/image-compressor/responsive-ui]]"
  - "[[02-features/image-compressor/changelog]]"
  - "[[02-features/image-compressor/1-Progress/ui-audit-findings]]"
  - "[[02-features/image-compressor/3-Reference/benchmarks]]"
  - "[[02-features/image-converter/README]]"
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
  - "[[07-operations/verification-guide]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - image-compressor
  - browser-only
  - wasm-codecs
---

# Acklet Image Compressor

Part of [[00-index/features-moc]]. Runs inside [[03-modules/tool-shell-and-registry]] on [[03-modules/subdomain-routing]] (`imagecompressor.acklet.com`), styled with [[03-modules/design-system]] and [[03-modules/responsive-design-system]] under [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]], and powered by permissive WASM/pure-TS encoders per [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]].

## 1. Basic Information
- **Summary:** 100% in-browser, privacy-first batch image compression workspace supporting JPEG, PNG, WebP, AVIF, GIF, SVG, BMP, and TIFF with real-codec achievable size discovery, 8-step candidate optimization, visual side-by-side / pixel-zoom inspection, metadata stripping, and ZIP export.
- **Purpose:** Gives developers, designers, and everyday users fast, verifiable image size reduction (including strict KB/MB target ceilings) without ever uploading image bytes to a server.
- **Scope:**
  - **In scope:** Up to 50 files per batch (50 MB max/file), Default Compression and Strict Target-Size optimization, `AchievableSizeDiscoveryService` live feasibility probing, non-destructive crop/rotate/flip transforms, 35 pure-TS decoders + WASM encoders (`@jsquash/jpeg`, `@jsquash/oxipng`, `@jsquash/webp`), Xiaolin Wu indexed PNG quantization, SSIM/PSNR quality metrics, and local/ZIP/clipboard download.
  - **Out of scope:** Server-side compression, silent unrequested format changes when `ORIGINAL` is selected, and GPL-encumbered encoders (`libimagequant`, `gifsicle` — rejected per [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]).
- **Entry Point / URL:**
  - Canonical `TOOL_REGISTRY` slug: `image-compressor` (aliases: `imagecompressor`, `img-compressor`)
  - Subdomain: `https://imagecompressor.acklet.com` (note: no hyphen; local: `imagecompressor.localhost:4200`; portal routes `/tools/image-compressor`, `/image-compressor`, `/img-compressor`, `/imagecompressor`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `image-compressor`
  - `surface:` `tools`
  - `execution_mode:` `browser` (`Requires Backend: false`)
  - `code_roots:`
    - App & Config: [`client/apps/tool-image-compressor/src/tool.config.ts`](../../../client/apps/tool-image-compressor/src/tool.config.ts), [`compressor.config.ts`](../../../client/apps/tool-image-compressor/src/config/compressor.config.ts)
    - Engine & Services: [`intelligent-optimization-engine.ts`](../../../client/apps/tool-image-compressor/src/services/intelligent-optimization-engine.ts), [`achievable-size-discovery.service.ts`](../../../client/apps/tool-image-compressor/src/services/achievable-size-discovery.service.ts), [`wasm-codecs.adapter.ts`](../../../client/apps/tool-image-compressor/src/services/wasm-codecs.adapter.ts)
    - Registry Manifest: [`image-compressor.manifest.ts`](../../../client/packages/tool-registry/src/manifests/image-compressor.manifest.ts)
- **Architecture & Pipeline Overview:**
  - Two-stage workspace (`Working` pending queue -> `Output` results + unified `Download` pill with `Save to` destinations) plus `PreviewModalComponent` (Split, Side-by-Side, Diff Map, up to 800% pixel zoom) and `CustomizationModalComponent`.
  - Deep technical architecture, 8-step candidate optimization, `AchievableSizeDiscoveryService`, 3-tier priority hierarchy, transforms, and TIFF support are documented in [[02-features/image-compressor/architecture]].
  - Permissive encoder licensing (`Apache-2.0` `@jsquash/*` + MIT/public-domain Xiaolin Wu quantization) is governed by [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] and [[07-operations/third-party-notices-and-licenses]].
  - Responsive layout breakpoints (`xs`/`sm`/`md`/`lg`) and modal pinning rules are documented in [[02-features/image-compressor/responsive-ui]] and [[03-modules/responsive-design-system]].
- **Companion Tools:**
  - Format conversion (`Image → Image`) lives in [[02-features/image-converter/README]] and document conversions in [[02-features/file-converter/README]].

### Documentation Index
| Document | Purpose |
| :--- | :--- |
| [[02-features/image-compressor/architecture]] | 8-step optimization engine, `AchievableSizeDiscoveryService`, WASM codecs, 3-tier priority, transforms, and TIFF pipeline. |
| [[02-features/image-compressor/responsive-ui]] | `breakpoints.css` 4-tier grid, Home/Working/Customize/Output screen layouts, modal header/footer pinning, and Save-to dropdown. |
| [[02-features/image-compressor/changelog]] | Curated §24–34 product & engineering milestone history. |
| [[02-features/image-compressor/1-Progress/ui-audit-findings]] | 7-state UI & plain-language content simplification audit across desktop and mobile. |
| [[02-features/image-compressor/3-Reference/benchmarks]] | Phase 2 8-fixture gate matrix, Phase 1–3 WASM numbers, and 20-fixture estimate-vs-result benchmark. |

## 3. Goals
- Deliver competitive browser-side file-size reduction while preserving perceptual quality (`SSIM >= 0.88` in Default mode; `<= targetBytes` strict ceiling in Target-Size mode).
- Guarantee 100% client-side privacy (zero network requests verified by `network-isolation.spec.ts`) and permissive commercial licensing.
- Keep UI plain-language, clutter-free, and responsive from 360px mobile to 1440px+ desktop.

## 4. What We Have Done
- `2026-12-21` — Completed runtime i18n string extraction (`image-compressor.*` + `operations.image-compressor.*`), keyed TypeScript configs (`tool.config.ts`, `developerPresets`, `systemProfiles`), fixed `.hero-subtitle` `line-height: 1.55` for Devanagari matras, and verified Hindi (`Noto Sans Devanagari`) and English rendering in `image-compressor-i18n.spec.ts` and browser QA.
- `2026-11-29` — Completed WASM codec integration (`@jsquash/jpeg`, `@jsquash/oxipng`, `@jsquash/webp`), 8-step candidate optimization engine, `AchievableSizeDiscoveryService`, TIFF/transforms support, and responsive overhaul (53 Vitest suites / 477 tests passing).
- `2026-12-09` — Consolidated 13 archived root docs ([[08-archive/tools/image-compressor/root-image-compressor]] et al.) into clean modular docs (`README`, `architecture`, `responsive-ui`, `changelog`, `3-Reference/benchmarks`, `1-Progress/ui-audit-findings`) under Master Template with Obsidian wikilinks.

## 5. What Remains
- Wire real cloud OAuth keys (Google Drive, Dropbox, OneDrive) if cloud upload/save targets move beyond placeholder `"Not set up yet"` states.
- Run periodic `tests/run_e2e.py` visual and benchmark regressions after codec upgrades ([[07-operations/verification-guide]]).

## 6. What We Need To Do
- Keep `DEFAULT_COMPRESSION_SETTINGS` and `COMPRESSOR_CONFIG` parity tests aligned whenever tuning default reduction bands or quality floors.
- Maintain strict separation from GPL encoders (`libimagequant`, `gifsicle`) in `client/package.json`.

## 7. What Can We Enhance
- Offload Xiaolin Wu quantization and WASM encode batches to a `WorkerPool` (`navigator.hardwareConcurrency`) for faster multi-file 4K batch processing.
- Add rate-distortion BPP initial quality prediction to cut binary search passes from 6–8 down to 2–3.

## 8. Future Plans
- Evaluate standalone `AVIF` WASM encoding inside background workers once bundle-size and Safari WebKit parity stabilize.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-21 | Keyed `tool.config.ts`, `developerPresets` (all 26 locales), and `systemProfiles` helpers; updated `.hero-subtitle` `line-height: 1.55`; verified Hindi (`Noto Sans Devanagari`) and English UI | Phase 2 Tool #1 (`image-compressor`) i18n completion | `client/apps/tool-image-compressor/src/**`, `client/public/assets/i18n/*.json`, `docs/02-features/image-compressor/README.md` | Revert `tool.config.ts`, `compressor-i18n.util.ts`, `profile-modal.component.ts`, `settings-panel.component.ts`, `compressor-state.service.ts`, and `developerPresets` keys |
| 2026-12-09 | Built clean modular docs (`README`, `architecture`, `responsive-ui`, `changelog`, `3-Reference/benchmarks`, `ui-audit-findings`) from `08-archive/tools/image-compressor/` | Docs vault restructuring (Stage B) | `docs/02-features/image-compressor/**` | `git checkout -- docs/02-features/image-compressor/` |
| 2026-11-29 | Shipped 3-tier priority flow, transforms, TIFF support, `AchievableSizeDiscoveryService`, and combined Download pill | Phase 4 & flow overhaul | `client/apps/tool-image-compressor/src/*` | Revert Phase 4 commits in `tool-image-compressor` |
