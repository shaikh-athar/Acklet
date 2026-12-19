---
title: "Operation Pages Architecture & Batch Progress"
type: operations
status: done
created: 2026-12-12
last_updated: 2026-12-12
owner: "Acklet Platform Team"
related:
  - "[[00-index/operations-moc]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[05-changelog/CHANGELOG]]"
depends_on:
  - "[[04-decisions/ADR-009-path-based-tools-host-migration]]"
tags:
  - acklet
  - operations
  - seo
  - prerender
  - routing
  - search
---

# Operation Pages Architecture & Batch Progress

## 1. Basic Information
- **Summary:** Dedicated URLs (`https://tools.acklet.com/<tool-slug>/<operation-slug>`) for specific high-intent tool tasks (e.g., `/image-compressor/compress-image-to-10-kb`) backed by single-source config ([operations.config.ts](../../client/packages/shared/src/operations.config.ts)), pure keyword search matching ([operation-search.matcher.ts](../../client/packages/shared/src/operation-search.matcher.ts)), build-time static HTML prerendering ([prerender-operations.mjs](../../scripts/prerender-operations.mjs)), and synchronized `sitemap.xml` generation ([generate-sitemap.mjs](../../scripts/generate-sitemap.mjs)).
- **Purpose:** Opens parent tools directly with task settings prefilled on load, gives each operation a unique title, H1, meta description, and canonical URL without "Acklet" branding in operation titles/H1s, and routes English keyword searches accurately.
- **Scope:** Covers `@acklet/shared` (`operations.config.ts`, `operation-search.matcher.ts`), `client/src/main.ts`, `@acklet/tool-shell` (`ToolLayoutComponent`, `TsShellComponent`, `HubHomeComponent`, `TsCommandPaletteComponent`), `infra/Caddyfile.prod`, build/sitemap scripts, and Batch 1–4 tool prefill integrations across all 20 active tools.
- **Entry Point / URL:** [[00-index/operations-moc]], [operations.config.ts](../../client/packages/shared/src/operations.config.ts), [operation-search.matcher.ts](../../client/packages/shared/src/operation-search.matcher.ts), [prerender-operations.mjs](../../scripts/prerender-operations.mjs).

## 2. Advanced Information

### 2.1 Phase 0 Decision: Build-Time Static Prerendering (Over Node SSR)
- Verified `client/package.json` has no `@angular/ssr` / `@angular/platform-server`, and all 19 targets in `client/angular.json` use `@angular/build:application` browser builds without a `server` target.
- Because `tools.acklet.com` serves static files from Caddy (`infra/Caddyfile.prod`) and `client/src/main.ts` dispatches across 17 independent standalone Angular tool apps based on hostname + path, build-time prerendering via [prerender-operations.mjs](../../scripts/prerender-operations.mjs) writes `dist/acklet-portal/browser/<tool-slug>/<operation-slug>/index.html` for every `status: 'ready'` entry with baked `<title>`, `<meta name="description">`, `<link rel="canonical">`, `og:*`, and semantic `<h1>` before JS executes (`try_files {path} {path}/index.html /index.html`).

### 2.2 Phase 1: Config, Routing, SEO & Sitemap
- **Single Source of Truth:** [operations.config.ts](../../client/packages/shared/src/operations.config.ts) holds all `OperationConfig` records (`toolSlug`, `operationSlug`, `status`, `prefill`, `title`, `h1`, `metaDescription`, `keywords`).
- **Routing Behavior (`resolveOperationRouteFromPath` in [main.ts](../../client/src/main.ts)):**
  - Known `ready` `/<tool-slug>/<operation-slug>` -> applies SEO tags immediately and bootstraps `<tool-slug>`.
  - Unknown operation slug under a valid tool -> redirects cleanly to base `/<tool-slug>` via `history.replaceState` while preserving built-in sub-routes (`qr-generator/view/*`, `qr-generator/notes/*`, `color-studio/*`, `device-studio/*`, `barcode-generator/verify/*`, `file-converter/convert/*`, `audio-*/*`).
  - Unknown tool slug -> bootstraps `NotFoundComponent` (404).
- **Sitemap:** [generate-sitemap.mjs](../../scripts/generate-sitemap.mjs) emits ONLY `status === 'ready'` operations using `https://tools.acklet.com/<tool-slug>/<operation-slug>`, matching `getCanonicalOperationUrl()`.

### 2.3 Phase 2: Pure Keyword Search Matcher
- Pure function `matchOperationSearch(query, options?)` in [operation-search.matcher.ts](../../client/packages/shared/src/operation-search.matcher.ts):
  - Normalizes queries (lowercase, trim, arrows `->`/`→` -> `to`, unit spacing `10kb` <-> `10 kb`, strip punctuation, collapse spaces).
  - Scores exact matches (`100`), phrase containment (`62-96`), and numeric-safe token coverage (`45-79`).
  - Outcomes: `'operation'` (direct redirect on strong single match), `'tool'` (base tool page on tool-level query), `'disambiguate'` (short list of max 5 close matches), `'none'` (no redirect, standard search view).
- Wired into `HubHomeComponent` (`tools.acklet.com/` search bar + Enter redirect + disambiguation chips) and `TsCommandPaletteComponent` (`⌘K`).

### 2.4 Phase 3 Live Operations (Batches 1–4: 124 Ready Operations Across 20 Tools)
- **Batch 1 — Image Compressor (11 ready):** `compress-image-to-10-kb`, `20-kb`, `50-kb`, `100-kb`, `200-kb`, `500-kb`, `1-mb`, `compress-jpg`, `compress-png`, `compress-webp`, `reduce-image-50-percent` -> sets `CompressorStateService` mode/targetSize/format/quality/developerPreset and landing `<h1>`.
- **Batch 1 — Image Converter (14 ready):** `png-to-jpg`, `jpg-to-png`, `jpg-to-webp`, `png-to-webp`, `webp-to-png`, `webp-to-jpg`, `heic-to-jpg`, `heic-to-png`, `avif-to-png`, `avif-to-jpg`, `svg-to-png`, `png-to-ico`, `jpg-to-pdf`, `png-to-pdf` -> sets `targetFormat` across both V1 (`FileConverterComponent`) and V2 (`ConverterStateV2Service`) and renders operation `<h1>`.
- **Batch 1 — File Converter (15 ready):** `pdf-to-word`, `word-to-pdf`, `pdf-to-jpg`, `excel-to-pdf`, `excel-to-csv`, `csv-to-excel`, `powerpoint-to-pdf`, `pdf-to-excel`, `pdf-to-powerpoint`, `markdown-to-pdf`, `html-to-pdf`, `epub-to-pdf`, `srt-to-vtt`, `vcard-to-csv`, `gpx-to-geojson` -> sets `FileConverterComponent.options().targetFormat` and landing `<h1>`.
- **Batch 1 — Passport & ID Photo Resizer (12 ready):** `india-passport-photo`, `india-oci-visa-photo`, `india-pan-card-photo`, `upsc-ssc-neet-photo`, `india-signature-resizer`, `us-passport-photo`, `us-dv-lottery-photo`, `uk-passport-photo`, `schengen-visa-photo`, `canada-passport-photo`, `australia-passport-photo`, `uae-visa-photo` -> calls `selectPreset(presetId)` on init and renders operation `<h1>`.
- **Batch 1 — Photo Metadata Viewer & Remover (3 ready):** `remove-exif-metadata`, `remove-gps-location`, `exif-viewer` -> configures `PhotoMetadataStateService` `mode`, `keepColorProfileAndOrientation`, and `preferredTab`, and renders operation `<h1>`.
- **Batch 2 — PDF Merge (2 ready):** `merge-pdf-files`, `reorder-and-merge-pdf` -> sets `mergeMode` (`all` / `custom`) and `<ts-tool-hero>` `<h1>`.
- **Batch 2 — PDF Split (3 ready):** `extract-pdf-pages`, `split-every-n-pages`, `split-pdf-each-page` -> sets `mode`, `rangeExpression`, and `everyN`, plus `<ts-tool-hero>` `<h1>`.
- **Batch 2 — PDF Compress (3 ready):** `compress-pdf-high`, `compress-pdf-medium`, `compress-pdf-low` -> sets `level` (`high` / `medium` / `low`) and `<ts-tool-hero>` `<h1>` (`compress-pdf-to-100kb` remains `needs-feature`).
- **Batch 2 — Audio Trimmer (4 ready):** `trim-mp3`, `iphone-ringtone-maker`, `android-ringtone-maker`, `fade-audio-edges` -> added `:operationSlug` child route in `AUDIO_TRIMMER_SCREEN_ROUTES`, sets `AudioTrimmerStateService.applyPreset(...)` + SEO tags + `<ts-tool-hero>` `<h1>`.
- **Batch 2 — Audio Converter (6 ready):** `convert-to-mp3`, `convert-to-wav`, `convert-to-flac`, `convert-to-m4a`, `convert-to-ogg`, `convert-to-opus` -> added `:operationSlug` child route in `AUDIO_CONVERTER_SCREEN_ROUTES`, sets `AudioConverterStateService.applyPreset(...)` + SEO tags + `<ts-tool-hero>` `<h1>`.
- **Batch 3 — DataLens (9 ready):** `json-formatter`, `json-validator`, `json-minifier`, `json-diff-compare`, `json-to-yaml`, `json-to-xml`, `json-to-csv`, `yaml-formatter`, `xml-formatter` -> sets `activeFormat`, `minify`, `isDiffMode`, `preferredConvertTarget`, SEO tags, and semantic `<h1>` (`json-to-toml` stays `needs-feature`).
- **Batch 3 — Watermark Remover (2 ready):** `remove-watermark`, `remove-text-watermark` -> sets `detectionSensitivity` & `inpaintingMode`, SEO tags, and upload-zone `<h1>`.
- **Batch 3 — QR Generator (7 ready):** `qr-code-for-url`, `wifi-qr-code`, `vcard-qr-code`, `whatsapp-qr-code`, `upi-payment-qr-code`, `email-qr-code`, `location-qr-code` -> calls `selectType(contentType)`, applies SEO tags, and renders `<h1 class="sr-only">`.
- **Batch 3 — Barcode Generator (7 ready):** `code-128-barcode`, `ean-13-barcode`, `upc-a-barcode`, `code-39-barcode`, `itf-14-barcode`, `bulk-barcode-generator`, `temporary-expiring-barcode` -> sets `currentTab` & `format`, overrides host `AppComponent.updateSeoMetadata()` for operations, and renders `<h1 class="sr-only">`.
- **Batch 3 — URL Shortener (5 ready):** `custom-short-link`, `expiring-short-link`, `password-protected-link`, `one-time-short-link`, `utm-link-builder` -> intercepts operation URLs before short-code redirection, applies SEO tags, expands `showOptions`, `formIsOneTime`, and `showUtmSection`, and upgrades the identity badge to `<h1>`.
- **Batch 4 — Time Zone Converter (6 ready):** `est-to-ist`, `pst-to-ist`, `utc-to-ist`, `ist-to-est`, `world-clock`, `meeting-time-planner` -> prefills `activeTab`, `sourceZone` (+ date/time inputs), and `targetZones`, applies SEO tags, and renders `<h1 class="tzc-title">`.
- **Batch 4 — Temp Email (2 ready):** `disposable-email-inbox`, `custom-temp-email` -> applies `showCustomModal` (`true` for custom username/domain), SEO tags, and `<h1 class="sr-only">`.
- **Batch 4 — Online Clipboard (2 ready):** `share-text-online`, `online-file-sharing` -> guards `extractPathShareCode()` and initial `applyShareSession` history replacement on operation URLs, prefills `activeTab` (`text` / `files`), applies SEO tags, and renders `<h1 class="sr-only">`.
- **Batch 4 — Color Studio (5 ready):** `hex-to-rgb-converter`, `extract-colors-from-image`, `css-gradient-generator`, `wcag-contrast-checker`, `color-palette-generator` -> registered clean module routes in `color-studio.routes.ts` without `"Acklet"` in titles, updated `routeToModule()` & `setActiveModule()` operation preservation, and rendered `<h1 class="sr-only">`.
- **Batch 4 — Device Studio (6 ready):** `online-webcam-test`, `online-mic-test`, `speaker-sound-test`, `internet-speed-test`, `check-my-ip-address`, `screen-share-test` -> registered clean module routes in `device-studio.routes.ts`, updated `routeToModule()`, set active module + SEO tags cleanly, and rendered `<h1 class="sr-only">`.

## 3. Goals
- Ship 100% honest, prefilled, statically prerendered English operation pages across Acklet batches with zero duplicate titles/H1s/meta descriptions and zero "Acklet" branding in operation titles/H1s.

## 4. What We Have Done
- `2026-12-12` — Completed Phase 0 audit, Phase 1 config/routing/prerender/sitemap, Phase 2 pure matcher + search UI (`HubHomeComponent`, `TsCommandPaletteComponent`), and all 4 Phase 3 batches totaling **124 live operation pages** across all 20 active Acklet tools (`Batch 1`: 55, `Batch 2`: 18, `Batch 3`: 30, `Batch 4`: 21; plus 3 deferred `needs-feature` entries).

## 5. What Remains
- Implement deferred backend/codec features before enabling the 3 `needs-feature` entries (`pdf-compress/compress-pdf-to-100kb`, `photo-metadata/edit-exif-data`, `datalens/json-to-toml`).

## 6. What We Need To Do
- Optional future expansion: promote deferred `needs-feature` operations once underlying features ship.

## 7. What Can We Enhance
- Add automated Playwright navigation & prerendered HTML assertions in CI for every new batch.

## 8. Future Plans
- Surface top popular operation deep links inside tool footers/about panels for internal SEO linking.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-12 | Implemented Phase 1 (`operations.config.ts`, routing, `prerender-operations.mjs`, `generate-sitemap.mjs`), Phase 2 (`operation-search.matcher.ts`, Hub/CommandPalette search), and Phase 3 Batch 1 (55 live operations across 5 tools) | Operation pages Phase 0–3 Batch 1 | `client/packages/shared/src/{operations.config*,operation-search.matcher*,index.ts}`, `client/src/main.ts`, `client/packages/tool-shell/**`, `client/apps/tool-{image-compressor,file-converter,passport-photo,photo-metadata}/**`, `scripts/{load-operations-config,generate-sitemap,prerender-operations}.mjs`, `infra/Caddyfile.prod`, `client/package.json`, `client/public/sitemap.xml` | Revert operation pages changes across `@acklet/shared`, `@acklet/tool-shell`, Batch 1 tool apps, and scripts; regenerate `sitemap.xml` |
| 2026-12-12 | Added Phase 3 Batch 2 (+18 live operations, 73 total) across `pdf-merge`, `pdf-split`, `pdf-compress`, `audio-trimmer`, and `audio-converter` with prefill controls, router child paths, unit tests, prerendered HTML, and updated sitemap | Operation pages Phase 3 Batch 2 | `client/packages/shared/src/operations.config*`, `client/apps/tool-pdf/**`, `client/apps/tool-audio-{trimmer,converter}/**`, `client/public/sitemap.xml`, `docs/07-operations/operation-pages.md`, `docs/05-changelog/CHANGELOG.md` | Revert Batch 2 changes in `operations.config.ts`, `tool-pdf`, and `tool-audio-*`, then re-run `generate-sitemap.mjs` |
| 2026-12-12 | Added Phase 3 Batch 3 (+30 live operations, 103 total) across `datalens`, `watermark-remover`, `qr-generator`, `barcode-generator`, and `url-shortener` with prefill controls, barcode SEO override guard, short-code route guard, unit specs, prerendered HTML, and updated sitemap (`142` URLs) | Operation pages Phase 3 Batch 3 | `client/packages/shared/src/operations.config*`, `client/apps/tool-{datalens,watermark-remover,qr-generator,barcode-generator,urlshortener}/**`, `client/public/sitemap.xml`, `docs/07-operations/operation-pages.md`, `docs/05-changelog/CHANGELOG.md` | Revert Batch 3 changes in `operations.config.ts` and the 5 Batch 3 tool apps, then re-run `generate-sitemap.mjs` |
| 2026-12-12 | Added Phase 3 Batch 4 (+21 live operations, 124 total across all 20 active tools) covering `timezone-converter`, `temp-email`, `clipboard`, `color-studio`, and `device-studio` with prefill controls, clean studio operation routes, clipboard share-code guard, unit specs, prerendered HTML, and updated sitemap (`163` URLs) | Operation pages Phase 3 Batch 4 (Final) | `client/packages/shared/src/operations.config*`, `client/apps/tool-{timezone-converter,temp-email,online-clipboard,color-studio,device-studio}/**`, `client/public/sitemap.xml`, `docs/07-operations/operation-pages.md`, `docs/05-changelog/CHANGELOG.md` | Revert Batch 4 changes in `operations.config.ts` and the 5 Batch 4 tool apps, then re-run `generate-sitemap.mjs` |
