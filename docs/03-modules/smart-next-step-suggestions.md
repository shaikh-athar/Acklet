---
title: "Smart Next-Step Suggestions (Ecosystem Suggestions)"
type: module
status: done
created: 2026-12-16
last_updated: 2026-12-25
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/features-map]]"
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/share]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/audio-shared-lib]]"
  - "[[04-decisions/ADR-009-path-based-tools-host-migration]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/share]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/i18n-system]]"
tags:
  - acklet
  - tool-shell
  - tool-registry
  - suggestions
  - privacy
---

# Smart Next-Step Suggestions (Ecosystem Suggestions)

## 1. Overview
- **Purpose:** After a user finishes a task in a tool, suggest at most 1–2 genuinely helpful follow-up tools chosen dynamically from typed capabilities, file/output context, and device-local behavior. No static `"A -> B"` suggestion list exists in code.
- **Who uses it:** Guest and logged-in users after completing a task in wired tools (`tool-pdf`, `tool-audio-trimmer`, `tool-audio-converter`, `tool-image-compressor`, `tool-file-converter`, `tool-urlshortener`), plus developers using the dev-only score breakdown panel.
- **Status:** **Done** (Phases 1–6 implemented and unit-tested; wired into 6 primary multi-step workflow apps, with remaining 11 single-step/standalone tool apps ready for opt-in mounting).

## 2. How It Works (User Journey)
1. User completes a task in a tool (for example, merges a 25 MB PDF in `pdf-merge`).
2. Only after `resultReady()` becomes `true`, `<ts-next-step-suggestions>` records a privacy-safe completion signal (`toolId`, `outputType`, `sizeBucket`, `timestamp` — never filenames or bytes) and calls `ToolSuggestionsService.getSuggestions(context)`.
3. `getCandidateTools()` filters active tools whose `capabilities.accepts` matches `producedType`, excluding the current tool and any dismissed/blocked pairs.
4. `scoreSuggestionCandidates()` applies context rules, decayed pair acceptance, 30-day tool usage, declared interests, and penalties; cold start caps output at `1` chip, warm start at `2`.
5. Each chip renders an icon, localized name, `Intl.NumberFormat`-formatted one-line reason, dismiss (`x`) button, and `"Why this?"` explanation toggle (with `"Not useful"` and `"Don't suggest again"`). Clicking a chip records acceptance and navigates to `getToolUrl(slug)`.
6. Users can turn suggestions off via `"Hide suggestions"` or Settings (`TsSettingsModalComponent`), inspect stored signal counts, set workflow interests, or wipe all counters with `"Clear my suggestion data"`.

## 2.1 Capability Graph & Runtime Flow Diagram

```mermaid
flowchart LR
  PDF["PDF Tools (merge / split / compress)"] -->|"produces: pdf"| CapPDF{{"accepts: pdf"}}
  Img["Image Tools (convert / compress / edit)"] -->|"produces: image"| CapImg{{"accepts: image"}}
  Aud["Audio Tools (trim / convert)"] -->|"produces: audio"| CapAud{{"accepts: audio"}}
  Web["URL / Text Tools (shortener / datalens)"] -->|"produces: url / text"| CapWeb{{"accepts: url / text"}}

  CapPDF --> PdfTargets["pdf-compress / pdf-split / file-converter / clipboard"]
  CapImg --> ImgTargets["image-compressor / photo-metadata / passport-photo / clipboard"]
  CapAud --> AudTargets["audio-converter / audio-trimmer / clipboard"]
  CapWeb --> WebTargets["qr-generator / clipboard / url-shortener / barcode-generator"]

  PdfTargets --> Score["scoreSuggestionCandidates() -> <= 2 Chips"]
  ImgTargets --> Score
  AudTargets --> Score
  WebTargets --> Score
```

---

## 2. Phase 1 Audit (2026-12-16, No Code Changes)

### 2.1 Architecture & Runtime Boundary Findings
- **Single-Origin Multi-Root Runtime (`client/src/main.ts:230-314`, `ADR-009`):** All active tools are served from one origin (`tools.acklet.com/<slug>`), but `bootstrapToolBySlug()` dynamically imports and bootstraps each tool as an independent Angular root component.
  - Consequence 1: `localStorage`, `sessionStorage`, and `IndexedDB` are **shared** across all tools on `tools.acklet.com`. Local behavioral counters, dismissals, opt-out toggles, and session chain tracking persist natively across full-page tool navigation.
  - Consequence 2: Angular root-provided services (`FileTransferService`, `AudioFileStoreService`) are **in-memory per Angular runtime**, except within the two unified sub-suites (`audio-trimmer` ↔ `audio-converter` via `provideRouter(audioSuiteRoutes)`, and `pdf-merge` ↔ `pdf-split` ↔ `pdf-compress` via `tool-pdf` `history.pushState` switching).
- **Shell Divergence:** 17 of 20 tools wrap in `<ts-shell>` (`client/packages/tool-shell/src/components/shell/ts-shell.component.ts`), whereas the 3 PDF tools in `tool-pdf` (`pdf-merge`, `pdf-split`, `pdf-compress`) wrap in `<ts-tool-shell>` (`ts-tool-shell.component.ts`).

### 2.2 Shared File Store & Export/Clipboard Audit
- **`AudioFileStoreService`** (`client/packages/audio/src/audio-file-store.service.ts:20-107`): Shared in-memory store across `tool-audio-trimmer` and `tool-audio-converter` (`setHandoffFile` / `consumeHandoffFile` at `:75-86`, `sessionFormat`/quality settings at `:31-35`). Never persists file bytes to `localStorage`.
- **`FileTransferService`** (`client/packages/tool-shell/src/services/file-transfer.service.ts:7-33`): In-memory `pendingFiles` signal used to consume files from the global `<ts-shell>` drop overlay (consumed by `audio-converter`, `audio-trimmer`, `file-converter`, `image-converter`, `image-compressor`, `pdf-*`, `photo-metadata`). Only `tool-pdf` uses it for outgoing intra-suite handoff (`app.component.ts:186`).
- **`CloudClipboardService`** (`client/packages/tool-shell/src/services/cloud-clipboard.service.ts:95-504`): **Import-only** (`openImportPicker` + `readDeviceClipboardPreview`). Uploading/exporting *to* Online Clipboard exists only inside `tool-online-clipboard` (`clipboard-api.service.ts:278`).
- **`CloudDropboxService` / `CloudGoogleDriveService` / `CloudOneDriveService`**: Dropbox & Google Drive support both import and export (`openExportModal`); OneDrive is import-only (`cloud-onedrive.service.ts:32-253`).
- **`TsNavbarOpenInService`** (`client/packages/tool-shell/src/services/navbar-open-in.service.ts:36-58`): CSS/TS handlers remain in `ts-topbar.component.ts`, and `tool-file-converter` still injects it (`converter.component.ts:306`), but the `.ts-zone-right` template (`ts-topbar.component.ts:133-147`) no longer renders the Open-In trigger/dropdown.
- **Shared Download/ZIP Helpers:** `downloadBlob`, `createZipBlob`, `downloadZip` live in `client/packages/shared/src/file-utils.ts:180-239`.

### 2.3 Manifest Capabilities & Metadata Audit (`@acklet/tool-registry`)
- `ToolRegistryItem` (`client/packages/tool-registry/src/models.ts:40-80`) currently has `id`, `slug`, `category`, `related?: string[]` (`:66`), `suggestedTools?: string[]` (`:75`), `requires`, and `seo.keywords`.
- **Missing fields across all 20 manifests:** `accepts` (typed input kinds), `produces` (typed output kinds), `tags` (capability/action descriptors), and `intent` (e.g., `compress`, `convert`, `extract`, `inspect`, `share`, `edit`).
- **Existing manifest gaps/inconsistencies:**
  - `TOOL_REGISTRY['file-converter']` (`tools.manifest.ts:165`) resolves to `CONVERTER_MANIFEST` (`converter.manifest.ts`), while `FILE_CONVERTER_MANIFEST` (`file-converter.manifest.ts:5-124`) is exported but unmapped.
  - `suggestedTools` is completely missing on `CONVERTER_MANIFEST`, `IMAGE_CONVERTER_MANIFEST`, `DATALENS_MANIFEST`, `DEVICE_STUDIO_MANIFEST`, and `TIMEZONE_CONVERTER_MANIFEST`.
  - `DEVICE_STUDIO_MANIFEST` also lacks `related`, `requires`, and `seo`; `IMAGE_CONVERTER_MANIFEST` lacks `related`, `tabs`, `executionMode`.
  - Several existing static `suggestedTools`/`related` lists contain type-incompatible tools (e.g. `audio-converter` -> `image-converter`, `audio-trimmer` -> `image-compressor`, `url-shortener` -> `image-converter`/`datalens`, `qr` -> `json-formatter`).

### 2.4 Analytics, Storage & User Preference Sync Audit
- **Global Analytics / Consent:** None present (`gtag`, Plausible, PostHog, Matomo, etc. do not exist). Only `tool-barcode-generator` has an opt-in local counter service (`AnalyticsService`, `acklet:barcode:analytics-consent` at `analytics.service.ts:13-78`), and `tool-image-compressor` logs local session counters (`acklet:compressor:session-stats` at `compressor-telemetry.service.ts:58`).
- **Local Storage Convention:** `ToolStorageService` (`client/packages/tool-shell/src/services/tool-storage.service.ts:4-84`) prefixes keys with `ts:v1:` and provides an in-memory `Map` fallback; shell-wide settings use `acklet_ts_theme`, `acklet_reduce_transparency`, `acklet_reduce_motion`, `acklet.tool.locale.v1`, `acklet.tools.favorites`, `acklet.tools.recent`.
- **Feedback Hook Infrastructure:** `FeedbackContextService.triggerSuccessEvent(eventName)` (`client/packages/tool-shell/src/services/feedback-context.service.ts:305`) and `FEEDBACK_SUCCESS_EVENTS_BY_TOOL` (`feedback.config.ts:155-176`) already define allowlisted success event names for all 20 tools, but **16 of 20 tools never call it** (only `qr-generator`, `image-compressor`, `file-converter`, and `clipboard.copyEntireText` call it today).
- **Auth & Preference Sync:** `ToolAuthService` (`tool-auth.service.ts:100-364`) checks `/api/v1/auth/session` via HttpOnly cookies and explicitly documents at `:112` that guest `localStorage` preferences are **not** synced/merged on the Tools host (Portal `SyncService` in `client/src/app/core/services/sync.service.ts` is not used by `tool-shell`). Therefore, Smart Next-Step Suggestions must be 100% local and guest-safe.
- **Settings UI:** `TsSettingsModalComponent` (`ts-settings-modal.component.ts:38-108`) currently exposes Theme Mode, Reduce Transparency, and Reduce Motion — ready to host the "Smart Suggestions" toggle, stored signal counts, and "Clear suggestion data" action in Phase 5.

### 2.5 Full Tool Inventory Table (20 Registry Tools + Hub)

| Tool (`slug`) | Input types | Output types | Result-ready hook (`file:line`) | Shared store? | Gaps |
|---|---|---|---|---|---|
| `audio-converter` | `audio` | Downloadable file (`.mp3`/`.ogg`/`.opus`/`.m4a`/`.wav`/`.flac`/`.aiff`/`.alac` or `.zip`), audio preview | `audio-converter-state.service.ts:454-493` (`convertAndExport`); download `:519-528`; cloud `audio-output-view.component.ts:1105-1115` | Yes: `AudioFileStoreService` (`:54,577`), `FileTransferService` (`audio-converter-landing.component.ts:68`) | No `triggerSuccessEvent`; no `CloudClipboardService` export; hardcoded single-file trimmer handoff only; `suggestedTools` lists `image-converter` |
| `audio-trimmer` | `audio` | Downloadable file (trimmed/full audio `.mp3`..`.m4r`), audio preview | `audio-trimmer-state.service.ts:401-407` (`trimAndExport`); download `:431-472`; cloud `audio-output-view.component.ts:1105-1115` | Yes: `AudioFileStoreService` (`:45,486`), `FileTransferService` (`audio-trimmer-landing.component.ts:68`) | No `triggerSuccessEvent`; no `CloudClipboardService` export; hardcoded converter handoff only; `suggestedTools` lists `image-compressor` |
| `barcode-generator` | `text`, `file-any` (CSV/TSV/TXT), `url` (query/verify) | Visual SVG, downloadable `PNG`/`SVG`/`PDF`/`ZIP`/CSV, clipboard PNG, share/verify link | `barcode-generator.component.ts:1682,1725` (`renderBarcode`), `:1778-1801` (download/copy); bulk `bulk-panel.component.ts:3700-3768` | No (`FileTransferService` / `CloudClipboardService` unused) | No `triggerSuccessEvent`; no `FileTransferService` or `CloudClipboardService`; manifest `id` (`barcode`) differs from `slug` |
| `color-studio` (6 modules) | `color`, `image` (Extractor & Simulator), `none` (Palette/Gradient presets) | Text/clipboard color strings & CSS, downloadable `.json`/`.css`/`.js`/`.scss`/`.gpl`/`.ase`/`.md`/`.png`, diagnostic WCAG/CVD reports | `image-extractor-module.component.ts:2626-2638,2882-2973`; `simulator-module.component.ts:3597,3909-3984`; `gradient-module.component.ts:3182-3224`; `contrast-module.component.ts:3043-3081`; `palette-module.component.ts:1982,2322-2370`; `color-picker-module.component.ts:2547-2554` | Partial: Dropbox/Drive import in Extractor only (`image-extractor-module.component.ts:2255-2256`); no `FileTransferService` / `CloudClipboardService` | No `triggerSuccessEvent`; no `FileTransferService` for image modules or PNG exports; flat manifest ignores per-module I/O differences |
| `datalens` | `text` (JSON/YAML/XML/CSV/TOML/cURL/HAR/HTTP), `file-any` (text data files) | Text/code (formatted payload, 12-lang codegen, JSONPath, diff), downloadable `.json`/`.yaml`/`.xml`/`.csv`/`.md`/`.svg`/`.html`, dummy share link | `data-lens.component.ts:1224-1268` (`processJson`/`convertPayload`), `:1374-1415` (copy/download); `data-lens-inspector.component.ts:973-1238`; `data-lens-diff.component.ts:1656-1901` | Partial: Dropbox/Drive import/export (`data-lens-editor.component.ts:267`, `data-lens-inspector.component.ts:1222`); `<ts-shell (filesDropped)>` only | `suggestedTools` missing in manifest; `related` includes `image-converter`; no `triggerSuccessEvent`; no `FileTransferService` or `CloudClipboardService` |
| `device-studio` (7 modules) | `none` (browser hardware/network probes) | Diagnostic scores, downloadable `.png` snapshots, `.webm`/`.ogg`/`.mp4` mic audio, `.json`/`.txt`/print-PDF reports, clipboard image/text | `webcam-module.component.ts:2023,2070-2093`; `microphone-module.component.ts:2159,2217-2239`; `speaker-module.component.ts:3540-3643`; `speed-test-module.component.ts:1589-1591`; `ip-checker-module.component.ts:1371-1403`; `screen-share-module.component.ts:1460,1481-1494`; `meeting-readiness.component.ts:1309-1310` | No (`FileTransferService`, `AudioFileStoreService`, `CloudClipboardService` unused) | Manifest missing `related`, `suggestedTools`, `requires`, `seo`; no `triggerSuccessEvent`; recorded audio/PNG snapshots/JSON reports cannot hand off |
| `file-converter` | `pdf`, `image`, `text` (docs, spreadsheets, decks, data, subtitles, geo) | Downloadable converted file or `.zip`, cloud export, external app link, clipboard copy | `converter.component.ts:1935-1942` (single + `triggerSuccessEvent('file_convert_success')`), `:2690-2720` (batch), `:2766-2835` (downloads + `file_download_success` at `:2774`), `:4009-4065` (cloud), `:4397-4448` (copy) | Yes: `FileTransferService` (`:105`), `CloudClipboardService` import (`:309`), Dropbox/Drive (`:307-308`), `TsNavbarOpenInService` (`:306`, unrendered) | `TOOL_REGISTRY` maps `CONVERTER_MANIFEST` (no `suggestedTools`) instead of `FILE_CONVERTER_MANIFEST`; batch ready & single-file download miss `triggerSuccessEvent`; no outgoing `FileTransferService` |
| `image-converter` | `image` | Downloadable image (`webp`/`jpg`/`png`/`avif`/`pdf`/`gif`/`bmp`/`tiff`/`ico`) or `.zip`, cloud export, clipboard PNG/link | V1: `file-converter.component.ts:1649-1686`, `:1382-1403`; V2: `converter-state-v2.service.ts:175-190,219-264`, `image-converter-v2.component.ts:288-308` | Yes: `FileTransferService` (`file-converter.component.ts:81`, `image-converter-v2.component.ts:50`), `CloudClipboardService` import, Dropbox/Drive/OneDrive | Manifest missing `related`, `suggestedTools`, `tabs`, `executionMode`; 0 `triggerSuccessEvent` calls; no outgoing `FileTransferService` to compressor/metadata/PDF |
| `image-compressor` | `image` | Downloadable compressed image(s) or `.zip`, savings report, cloud export, clipboard image | `image-compressor.component.ts:479-490` (`onCompressAll` calls `image_compress_success` at `:483`), `:672-683` (`downloadAllToDevice` calls `image_download_success` at `:677,681`), `:245-248`, `:609-719` | Yes: `FileTransferService` (`:85`), `CloudClipboardService` import (`:92`), Dropbox/Drive (`:90-91`) | `onCompressItem` (`:487`) & `confirmAndExecuteDownload` (`:245`) miss `triggerSuccessEvent`; `suggestedTools` lists `qr`/`datalens` and omits `passport-photo`/`photo-metadata`/`watermark-remover` |
| `clipboard` (`tool-online-clipboard`) | `text`, `url`, `file-any` (up to 200 MB) | Link/code (5-digit code, wordCode, direct URL, QR), synced text, downloadable single file or `.zip`, cloud export | `clipboard.component.ts:1054-1201` (session), `:1664-1694` (`saveTextContent`), `:3114-3129` (upload), `:2026-2053` (`copyEntireText` calls `clipboard_copy_success` at `:2051`), `:3254-3329` (downloads) | Partial: Dropbox/Drive/OneDrive (`:124-126`), `<ts-shell (filesDropped)>`; no `FileTransferService` | `clipboard_send_success` & `clipboard_download_success` never called; doesn't consume `FileTransferService` or hand off received items downstream; `requiresBackend` missing |
| `passport-photo` | `image` | Downloadable digital `.jpg`/`.png` or print sheet (`.jpg`/`.png`/`.pdf`), cloud export | `passport-photo.component.ts:785-809` (`goToOutputPage`), `:1126` (`renderedOutput`), `:1186,1246` (sheet), `:940-1014` (download/cloud) | Partial: `CloudClipboardService` import (`:109`), Dropbox/Drive (`:107-108`), `<ts-shell (filesDropped)>`; no `FileTransferService` | 0 `triggerSuccessEvent` calls (`passport_download_success` unused); no `FileTransferService`; no copy/clipboard export; `suggestedTools` omits `photo-metadata`/`clipboard` |
| `pdf-merge` | `pdf` (up to 20 files) | Downloadable `.pdf`, preview, cloud export | `pdf-merge-page.component.ts:1699` (`runMerge`), `:1728-1747` (download/cloud), `:278-309` (post-download handoff) | Yes: `FileTransferService` (`:883`), Dropbox/Drive (`:884-885`) + `tool-pdf/app.component.ts:185-210` | Uses `<ts-tool-shell>` (not `<ts-shell>`); 0 `triggerSuccessEvent` calls; hardcoded 2-button handoff (`pdf-split`/`pdf-compress`) only after download click |
| `pdf-split` | `pdf` | Downloadable `.pdf` or `.zip`, preview, cloud export | `pdf-split-page.component.ts:985` (`runSplit`), `:1002-1021` (download/cloud), `:318-351` (post-download handoff) | Yes: `FileTransferService` (`:644`), Dropbox/Drive (`:645-646`) | Uses `<ts-tool-shell>`; 0 `triggerSuccessEvent` calls; no handoff shown when `outputFormat === 'zip'`; hardcoded intra-PDF buttons only |
| `pdf-compress` | `pdf` | Downloadable `.pdf`, preview, cloud export | `pdf-compress-page.component.ts:674` (`runCompress`), `:689-708` (download/cloud), `:259-290` (post-download handoff) | Yes: `FileTransferService` (`:477`), Dropbox/Drive (`:478-479`) | Uses `<ts-tool-shell>`; 0 `triggerSuccessEvent` calls; hardcoded intra-PDF buttons only after download click |
| `photo-metadata` | `image` | Inspection report + OSM link; downloadable clean image or `.zip`, cloud export | `photo-metadata-state.service.ts:193` (`addFiles`), `:327-328` (`cleanAll`), `:348-431` (downloads); `metadata-output.component.ts:72-87` (cloud) | Yes: `FileTransferService` (`photo-metadata.component.ts:55`), `CloudClipboardService` import (`:56`), Dropbox/Drive | 0 `triggerSuccessEvent` calls (`metadata_strip_download_success` unused); no outgoing `FileTransferService` handoff on output screen |
| `qr-generator` | `url`, `text`, `image` (optional center logo) | Live QR preview, downloadable `PNG`/`SVG`/`JPEG`, clipboard PNG/text, optional short/temp URL | `qr-generator.component.ts:5575,5636` (`executeGeneration`), `:5358-5384` (`onDownload` -> `qr_download_success`, `copyRawPayload` -> `qr_copy_success`); `preview-panel.component.ts:2398-2464` | No (`FileTransferService` / `CloudClipboardService` unused) | `PreviewPanelComponent` copy/share methods bypass `triggerSuccessEvent`; no `FileTransferService`; `suggestedTools` includes incompatible `json-formatter` |
| `temp-email` | `none` | Text/code (email address, body, OTP codes), extracted verification links, downloadable `.eml`/attachments, QR modal | `temp-email.service.ts:477,538,765,863`; `address-bar.component.ts:1410-1421`; `email-viewer.component.ts:1137-1210`; `inbox-list.component.ts:1121`; `link-preview-modal.component.ts:424` | No (`FileTransferService` / `CloudClipboardService` unused) | 0 `triggerSuccessEvent` calls (`temp_email_copy_success` unused); no `FileTransferService` for email attachments; no clipboard/URL-shortener handoff |
| `timezone-converter` | `text` (time/zones/NL query, URL query) | Text result (converted times, meeting windows), share link, downloadable `.ics` file | `timezone-converter.component.ts:327-342` (`convertedTargets`), `:433-451,521-546` (copy/share); `meeting-planner-tab.component.ts:1594-1628` (copy/ICS export) | No | Manifest missing `suggestedTools`; 0 `triggerSuccessEvent` calls; no next-step hook on share link / `.ics` export |
| `url-shortener` | `url` | Link/code (short URL, code, `+` preview route), downloadable recovery JSON | `url-shortener.component.ts:734` (`submitShorten`), `:1208-1249` (copy, `openQrGenerator`, preview), `:1151-1155` (JSON export) | No (uses `window.open` with query params to `qr-generator` and static HTML chips) | 0 `triggerSuccessEvent` calls; manifest inline in `tools.manifest.ts` with unrelated `suggestedTools` (`image-converter`, `datalens`) |
| `watermark-remover` | `image` | Downloadable cleaned `PNG`/`JPG`/`WebP` or `.zip`, cloud export | `watermark-remover.component.ts:560-565,611` (`processedDataUrl`), `:716-748` (download/cloud); `batch-processor.service.ts:406,449`; `batch-dashboard.component.ts:1256-1295` | Partial: Dropbox/Drive import & export (`:73-74`); no `FileTransferService` | 0 `triggerSuccessEvent` calls; ignores `FileTransferService` (both incoming & outgoing); `suggestedTools` omits `image-compressor`/`photo-metadata` |
| `tools-hub` (landing) | `none` | `none` (tool directory/navigation) | N/A | N/A | Must never display suggestion row |

---

## 3. Phase 2: Capability Graph (`@acklet/tool-registry`)

### 3.1 Capability Data Model (`models.ts`)
- `ToolArtifactType`: `'pdf' | 'image' | 'audio' | 'video' | 'text' | 'url' | 'color' | 'file-any' | 'none'`
- `ToolIntent`: `'compress' | 'convert' | 'extract' | 'inspect' | 'share' | 'edit' | 'generate'`
- `ToolCapabilities`: `{ accepts: readonly ToolArtifactType[]; produces: readonly ToolArtifactType[]; tags: readonly string[]; intent?: ToolIntent }` added as optional `capabilities?: ToolCapabilities` on `ToolRegistryItem`.

### 3.2 Pure Candidate Resolver (`capability-graph.ts`)
- `getCandidateTools(producedType, context)`:
  1. Returns `[]` if `producedType` is empty or `'none'`.
  2. Resolves `context.currentToolId` and `context.dismissedToolIds` (`Set` or array) against `TOOL_REGISTRY` and the active pool so IDs, slugs, and aliases are all excluded consistently.
  3. Filters `(context.tools ?? getAllTools())` to active tools (`status === 'live' || status === 'beta'`) whose `capabilities?.accepts.includes(producedType)` is `true`, without any hardcoded `A -> B` pairs.

### 3.3 How to Add a Tool's Capabilities
Add `capabilities` to the tool's manifest in `client/packages/tool-registry/src/manifests/<tool>.manifest.ts`:
```ts
capabilities: {
  accepts: ['pdf'],
  produces: ['pdf'],
  tags: ['pdf', 'compress', 'optimize'],
  intent: 'compress',
}
```
Run `cd client && npx vitest run packages/tool-registry/src/capability-graph.spec.ts` to verify every tool in `getAllTools()` has non-empty `accepts`, `produces`, and `tags`.

---

## 4. Phase 3: Local Signals & Scoring (`@acklet/tool-shell`)

### 4.1 Privacy Statement & Local Storage Schema
- All behavioral signals stay strictly on-device in `ToolStorageService` (`localStorage` prefix `ts:v1:suggestions:*` with in-memory `Map` fallback) and `sessionStorage` (`acklet.suggestions.session_dismissed.v1`, `acklet.suggestions.session_chain.v1`).
- **Zero personal content:** never stores filenames, file bytes, text snippets, or URLs. Records only `{ toolId, outputType, sizeBucket, timestamp }` (`completions`), `{ fromToolId, toToolId, acceptedCount, ignoredCount, dismissedCount, notUsefulCount, lastUpdatedAt, lastShownAt }` (`transitions`), `{ count, lastUsedAt, timestamps[] }` (`usage`, capped at 50 timestamps / 30 days), `blockedPairs`, `interests`, and `metrics`.
- Fully guest-safe (no auth required) and controlled by `setEnabled(boolean)` and `clearSuggestionData()`.

### 4.2 Scoring Formula & Tunable Weights (`suggestions.config.ts`)
`score = w1 * capabilityMatch + w2 * acceptanceRate + w3 * recentUsage + w4 * contextFit + w5 * interestMatch + popularityTieBreaker - penalty`
- `SUGGESTION_WEIGHTS` (`client/packages/tool-shell/src/config/suggestions.config.ts`):
  - `w1CapabilityMatch: 1.0` (`1` if `accepts` includes `producedType`, else excluded)
  - `w2AcceptanceRate: 0.45` (decayed `accepted / (accepted + dismissed + notUseful + 0.35 * ignored) * decay`)
  - `w3RecentUsage: 0.25` (decayed 30-day frequency normalized by 5)
  - `w4ContextFit: 0.65` (context rules below)
  - `w5InterestMatch: 0.20` (declared category/intent/tag match)
  - Penalties: `dismissPenalty: 0.65`, `recentShownPenalty: 0.35` (30-min cooldown), `notUsefulPenalty: 0.45`
  - Decay & limits: `halfLifeDays: 14`, `usageWindowDays: 30`, `minDisplayScore: 0.85`, `coldStartMaxSuggestions: 1`, `warmStartMaxSuggestions: 2`
- **How to tune weights:** Edit `SUGGESTION_WEIGHTS` in `client/packages/tool-shell/src/config/suggestions.config.ts` and re-run `cd client && npx vitest run packages/tool-shell/src/services/tool-suggestions.service.spec.ts`.

### 4.3 Context Rules (`suggestion-scoring.ts`)
- **Cold start (no history):** uses `capabilityMatch` + `contextFit` + neutral `order`/`featured` tie-breaker, capped at `1` suggestion.
- **Large PDF (`> 10 MB`):** ranks `compress` (`0.95`) ahead of `share` (`0.25`).
- **Many PDF pages (`>= 10`):** boosts `pdf-split` (`0.85`).
- **Large image (`>= 1 MB`, e.g. after conversion):** boosts `image-compressor` (`0.95`).
- **Text or URL output:** boosts `clipboard`, `qr-generator`, and `url-shortener`.
- **Audio output:** excludes `audio-converter` if `outputFormat === requestedFormat`.
- **No action repetition:** excludes tools repeating `compress`, `convert`, `extract`, or identical primary action tags.

---

## 5. Phase 4–6: UI/UX, Transparency, Control & Evaluation

### 5.1 Suggestion Chip UI (`ts-next-step-suggestions.component.ts`)
- **Result-gated display:** `<ts-next-step-suggestions [resultReady]="..." [context]="..." [completionKey]="...">` renders strictly after a successful result (`resultReady() === true`, `isEnabled() === true`, and `>= 1` scored candidate). Never rendered on the landing page (`tools-hub`) or before a result exists.
- **Chip anatomy & design system:** Displays at most 2 chips (1 on cold start), each with `<ts-tool-tile variant="neutral">`, localized tool name (`i18n.resolveToolName`), one-line `Intl.NumberFormat`-formatted reason (`suggestions.reasons.*`), `"Why this?"` disclosure, dismiss `x` button, and row-level `"Hide suggestions"` toggle. Uses existing semantic CSS tokens (`--surface-card`, `--surface-2`, `--border`, `--text`, `--tool-accent`) and dual-theme `:host-context([data-theme="dark"])`.
- **Keyboard, RTL & responsive accessibility:** `Tab` traverses links/buttons, `Enter` opens target tool (`getToolUrl`), `Esc` closes `"Why this?"` first or dismisses the chip for the session; mobile `@media (max-width: 767px)` enforces `>= 44x44px` touch targets, `minmax(0, 1fr)` grid with `overflow-x: hidden` for zero horizontal scroll at `360px`, logical CSS (`padding-inline`, `margin-inline-start`) for RTL (`ar`), and `prefers-reduced-motion: reduce` / `[data-reduce-motion="true"]` support.
- **Wired result surfaces (non-breaking):** `tool-pdf` (`pdf-merge`, `pdf-split`, `pdf-compress`), `tool-audio-trimmer`, `tool-audio-converter`, `tool-image-compressor`, `tool-file-converter` (`file-converter`, `image-converter` v2), and `tool-urlshortener`.

### 5.2 Transparency & Settings Control (`ts-settings-modal.component.ts`)
- **"Why this?" explanation:** Expanding `"Why this?"` shows a 1-sentence reason derived directly from the score breakdown (`suggestions.why.*`) plus `"Not useful"` (`mode: 'not_useful'`) and `"Don't suggest again"` (`mode: 'never'`, persisted in `localStorage`).
- **Settings modal controls:**
  1. `"Smart next-step suggestions"` switch (`ToolSuggestionsService.setEnabled`).
  2. Optional `"Workflow interests"` pills (`Documents`, `Images`, `Audio`, `Links & Sharing`, `Data & Formats` mapped to capability tokens `pdf`, `image`, `audio`, `share`, `inspect`).
  3. `"Stored signals (on this device)"` counts summary (`completions`, `transitions`, `blocked`, `session chain`) formatted via `Intl.NumberFormat` — zero filenames or content.
  4. `"Clear my suggestion data"` button (`clearSuggestionData()`), resetting all counters, completions, transitions, blocked pairs, interests, and session chain.

### 5.3 Evaluation, Dev Debug Panel & Metrics Guide
- **Local event logging:** `ToolSuggestionsService` records `totalShown`, `totalAccepted`, `totalDismissed`, `totalNotUseful`, `totalBlocked`, `totalIgnored` (flushed on component destroy/context change if shown without action), and `sessionChain` (unique sequential tools used in the session via `sessionStorage`).
- **No debug score UI:** `TsNextStepSuggestionsComponent` does not render any score breakdown panel in the UI (scores are computed internally by `ToolSuggestionsService.getAllScoredCandidates`).
- **Success Metrics Guide (how to read locally):**
  - **Suggestion Acceptance Rate** = `totalAccepted / totalShown` (target healthy range: `>= 10–25%`; `< 5%` indicates weak context rules or noisy candidates — raise `minDisplayScore` or `w4ContextFit`).
  - **Dismissal Rate** = `(totalDismissed + totalNotUseful) / totalShown` (target `< 15%`; high rates on a capability group mean `dismissPenalty` or `accepts` tags are too broad).
  - **Session Chain Length** = `sessionChainLength` (number of sequential tools completed in one session; `>= 2` shows multi-step workflow completion).

---

## 6. Goals
- Phase 1: Complete codebase & manifest audit with zero code edits (done).
- Phase 2: Typed capability schema (`accepts`, `produces`, `tags`, `intent`) + pure `getCandidateTools(producedType, context)` + unit tests (done).
- Phase 3: Privacy-safe local signal collector & transparent weighted scoring engine + context rules (done).
- Phase 4: Minimal, accessible, dual-theme, 26-language i18n suggestion row placed strictly after result readiness (done).
- Phase 5: "Why this?" explanations + Settings modal controls (on/off, stored counts, clear data) (done).
- Phase 6: Local evaluation counters, dev-only score breakdown panel, and metrics documentation (done).

## 7. What We Have Done
- `2026-12-16` — Completed Phase 1 audit across all 20 registered tools (`client/apps/tool-*`), `tools-hub`, `client/packages/{tool-registry,tool-shell,audio,shared}`, and `client/src/main.ts` with exact `file:line` references and zero source code edits.
- `2026-12-16` — Completed Phase 2 Capability Graph: added `ToolArtifactType`, `ToolIntent`, `ToolCapabilities` to `models.ts`, populated `capabilities` on all 20 manifests (plus `FILE_CONVERTER_MANIFEST`), implemented pure `getCandidateTools(producedType, context)` in `capability-graph.ts`, and verified 5 unit tests in `capability-graph.spec.ts` + `node scripts/verify.mjs -A --frontend`.
- `2026-12-16` — Completed Phase 3 Local Signals & Scoring: added `suggestions.config.ts` (`SUGGESTION_WEIGHTS`), pure `suggestion-scoring.ts` (`scoreSuggestionCandidates`, 14-day exponential decay, cold/warm caps, context rules, repetition guard), `ToolSuggestionsService` (`tool-suggestions.service.ts`), and 10 unit tests in `tool-suggestions.service.spec.ts`.
- `2026-12-25` — **Platform-Wide Ecosystem Framework & SPA Handoff Integration:** Extended `ToolCapabilities` across all 25 manifests with `operations`, `workflowRole` (`source | transform | sink`), and `sourceHints` + full artifact tags (`video`, `gif`, `png`, `jpeg`, `webp`, `avif`, `heic`, `audio`, `pdf`, `text`, `clipboard-item`, `color`, `url`, `code`); added pure TypeScript `ecosystem/config.ts` (`TOOL_POPULARITY_PRIORS`, `POPULAR_WORKFLOWS`), `ecosystem/graph.ts` (`buildWorkflowGraph`, `getNextWorkflowSteps` with depth-2 chains & cycle guard, `groupWorkflowTargetsByRole`), and `ecosystem/ranking.ts` (`rankSuggestions` enforcing Type fit → Workflow fit → Session frequency → Popularity prior → Diversity); switched session signals and `ToolSuggestionsService` strictly to 100% in-memory stores via `EcosystemSessionService` (zero `localStorage`/`sessionStorage`, auto-cleared on tab close); upgraded `client/src/main.ts` with persistent `ToolsSpaHostComponent` for cross-tool in-memory SPA navigation; extended `FileTransferService` (`stageHandoff`, `consumePendingPayload`, object-URL tracking/revocation); updated `<ts-next-step-suggestions>` (`Try it` + `Dismiss` in max-2 row + adapter `ToolEventService` emission), `#related` tab grouped by `workflowRole`, and Tools Hub `"Popular workflows"` strip.

## 8. What Remains
- Optional future expansion: wire `<ts-next-step-suggestions>` into remaining tools (`qr-generator`, `datalens`, `online-clipboard`, `photo-metadata`, `passport-photo`, `watermark-remover`, `barcode-generator`, `timezone-converter`, `color-studio`, `device-studio`, `temp-email`) if desired.
- Optional native translations for the remaining 21 non-English i18n JSON files (currently `en`, `es`, `fr`, `de`, `ar` have native translations and the remaining 21 use clean English parity strings).

## 9. What Can We Enhance
- Unify `CONVERTER_MANIFEST` and `FILE_CONVERTER_MANIFEST` and clean up incompatible `suggestedTools` entries on existing manifests when updating UI consumers.

## 10. Future Plans
- Optional opt-in sync of declared interests/disable toggle via `ToolAuthService` if a cross-tool preference sync endpoint is introduced later (keeping behavioral counters device-only).

## 10. Tests, Rules, Configuration & Known Limits
- **Data Model (`models.ts`, `suggestions.config.ts`):**
  - `ToolCapabilities`: `{ accepts: ToolArtifactType[]; produces: ToolArtifactType[]; tags: string[]; intent?: ToolIntent }` (optional on `ToolRegistryItem`).
  - `SuggestionResultContext`: required `sourceToolId`, `producedType`; optional `outputSizeBytes`, `outputSizeBucket`, `pageCount`, `outputFormat`, `requestedFormat`, `completedIntent`, `deviceType`, `nowMs`.
  - `ScoredSuggestion`: `{ toolId, slug, name, icon, category, score, breakdown, reasonKey, reasonParams?, whyKey, whyParams? }`.
- **Rules & Edge Cases:** Non-matching types (`capabilityMatch === 0`) and `'none'` outputs return `[]`; never suggests current tool or repeats `compress`/`convert`/`extract`/matching action tags; cold start `<= 1`, warm start `<= 2`; `Esc` closes `"Why this?"` first, then dismisses chip for session; `"Don't suggest again"` (`blockedPairs`) persists across reloads until cleared; disabled toggle returns `[]`; zero horizontal overflow at `360px` and `>= 44x44px` mobile targets.
- **Configuration:** Tunable `SUGGESTION_WEIGHTS` in `client/packages/tool-shell/src/config/suggestions.config.ts`; capabilities in `client/packages/tool-registry/src/manifests/*.ts`; i18n copy in `client/public/assets/i18n/*.json` (`suggestions.*`, `shell.settings.*`).
- **Tests:**
  - `client/packages/tool-registry/src/capability-graph.spec.ts` (`5` tests)
  - `client/packages/tool-shell/src/services/tool-suggestions.service.spec.ts` (`10` tests)
  - `client/packages/tool-shell/src/components/suggestions/ts-next-step-suggestions.component.spec.ts` (`5` tests)
- **Known Limits:**
  - Because `client/src/main.ts` bootstraps each tool as an isolated Angular root, cross-tool chip clicks navigate via `getToolUrl(slug)` rather than auto-moving files in memory.
  - Currently wired into 6 multi-step tool apps (`tool-pdf`, `tool-audio-trimmer`, `tool-audio-converter`, `tool-image-compressor`, `tool-file-converter`, `tool-urlshortener`); remaining 11 apps can mount `<ts-next-step-suggestions>` without core changes.

## 11. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-25 | Added pure TypeScript workflow graph (`ecosystem/{config,graph,ranking}.ts`), filled `operations`/`workflowRole`/`sourceHints` on all 25 manifests, added in-memory `EcosystemSessionService` & `EcosystemNavigationService`, upgraded `client/src/main.ts` to persistent `ToolsSpaHostComponent`, removed `localStorage`/`sessionStorage` from suggestion state, added `Try it` preloading, role-grouped Related tab, Tools Hub `"Popular workflows"` strip, and thin `ToolEventService` adapters across tools | Build platform-wide zero-storage in-memory ecosystem suggestion & handoff layer across all Acklet tools | `client/packages/tool-registry/src/**`, `client/packages/tool-shell/src/**`, `client/src/{main.ts,app/tools-spa-host.component.ts}`, `client/apps/**`, `client/public/assets/i18n/en.json`, `docs/**` | Revert `2026-12-25` ecosystem additions, delete `ecosystem/*` + `ecosystem-*.service*` + `tools-spa-host.component.ts`, and restore `main.ts` per-tool bootstrap |
| 2026-12-16 | Updated frontmatter `status: done`, added Capability Graph Mermaid diagram, Overview, How It Works, Rules, Configuration, Tests, Known Limits, and `[[03-modules/share]]`/`[[03-modules/feedback-system]]` wikilinks | Align documentation with completed Phases 1–6 and Obsidian vault standard | `docs/03-modules/smart-next-step-suggestions.md`, `docs/00-index/features-map.md`, `docs/05-changelog/CHANGELOG.md` | Restore prior revision of `docs/03-modules/smart-next-step-suggestions.md` |
| 2026-12-16 | Phase 1 Audit: inventoried all 20 tools, shared stores, result hooks, manifests, and storage/sync | Smart Next-Step Suggestions Phase 1 (no code changes) | `docs/03-modules/smart-next-step-suggestions.md`, `docs/00-index/modules-moc.md`, `docs/05-changelog/CHANGELOG.md` | Delete `docs/03-modules/smart-next-step-suggestions.md` and revert the row additions in `modules-moc.md` and `CHANGELOG.md` |
| 2026-12-16 | Phase 2 Capability Graph: added `ToolCapabilities` schema to `models.ts`, `capabilities` to all 20 manifests, `getCandidateTools` in `capability-graph.ts`, and `capability-graph.spec.ts` | Smart Next-Step Suggestions Phase 2 (runtime capability matching without static A -> B pairs) | `client/packages/tool-registry/src/{models.ts,index.ts,capability-graph.ts,capability-graph.spec.ts,tools.manifest.ts,manifests/*.ts}`, `docs/03-modules/{smart-next-step-suggestions,tool-shell-and-registry}.md`, `docs/05-changelog/CHANGELOG.md` | Delete `capability-graph.ts` and `capability-graph.spec.ts`, remove `export * from './capability-graph'` from `index.ts`, revert `capabilities` field from `models.ts` and manifest files |
| 2026-12-16 | Phase 3 Signals & Scoring: added `suggestions.config.ts`, `suggestion-scoring.ts`, `tool-suggestions.service.ts`, and `tool-suggestions.service.spec.ts` | Smart Next-Step Suggestions Phase 3 (local privacy-safe signals, decayed weighted scoring, context rules) | `client/packages/tool-shell/src/{config/suggestions.config.ts,services/{suggestion-scoring.ts,tool-suggestions.service.ts,tool-suggestions.service.spec.ts},index.ts}`, `docs/03-modules/{smart-next-step-suggestions,tool-shell-and-registry}.md`, `docs/05-changelog/CHANGELOG.md` | Delete the 4 new suggestion files, remove their exports from `client/packages/tool-shell/src/index.ts`, and revert doc/changelog entries |
| 2026-12-16 | Phases 4–6 UI, Control & Evaluation: added `TsNextStepSuggestionsComponent`, updated `TsSettingsModalComponent`, synced 26 i18n JSONs, wired result blocks across 6 workflow tool apps, and added `ts-next-step-suggestions.component.spec.ts` | Smart Next-Step Suggestions Phases 4–6 (accessible i18n UI, Why-this, Settings control, dev debug panel, metrics) | `client/packages/tool-shell/src/{components/{suggestions/ts-next-step-suggestions.component{.ts,.spec.ts},settings/ts-settings-modal.component.ts},index.ts}`, `client/public/assets/i18n/*.json`, `client/apps/{tool-pdf,tool-audio-trimmer,tool-audio-converter,tool-image-compressor,tool-file-converter,tool-urlshortener}/src/**`, `docs/` | Delete `components/suggestions/*`, revert `ts-settings-modal.component.ts`, `index.ts`, `i18n/*.json`, and `<ts-next-step-suggestions>` tags in the 6 tool apps |

**Previous behavior (superseded 2026-12-16):** Before Phase 2–6 shipped, tools relied on static `related`/`suggestedTools` string arrays in `TOOL_REGISTRY` manifests (some containing type-incompatible tools such as `audio-converter` -> `image-converter`) with no runtime scoring or result-gated chip UI.

## Related
- [[00-index/features-map]]
- [[00-index/modules-moc]]
- [[03-modules/tool-shell-and-registry]]
- [[03-modules/share]]
- [[03-modules/feedback-system]]
- [[03-modules/i18n-system]]
- [[03-modules/audio-shared-lib]]
- [[04-decisions/ADR-009-path-based-tools-host-migration]]
