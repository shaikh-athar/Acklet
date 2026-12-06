# Separated PDF Tools (PDF Merge, PDF Split & PDF Compress)

**Current Step:** **Step B + Merge Advanced Workflow** (global `--ts-btn-gap: 8px` with guaranteed `inline-flex`, visible bordered `hlmInput` controls, destructive red remove/reset buttons, native system/browser PDF viewer preview, custom accent file dropdown, drag & button ordering, custom page sequence merge with highlighted Sequence expression, `?` help toggle, file-name badges & number autocomplete, separate Result view with rename & session-memory Split/Compress handoff) updated for verification.

---

## Setup & Routing

Each tool runs on its own subdomain with ports and URLs resolved dynamically from [subdomain.util.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/shared/src/subdomain.util.ts) and [pdf-tools.config.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/config/pdf-tools.config.ts):

- **PDF Merge:** `pdf-merge.localhost:4200` (also `/pdf-merge` and `/tools/pdf-merge`)
- **PDF Split:** `pdf-split.localhost:4200` (also `/pdf-split` and `/tools/pdf-split`)
- **PDF Compress:** `pdf-compress.localhost:4200` (also `/pdf-compress` and `/tools/pdf-compress`)

Build or serve from `client/`:

```bash
cd client
npx ng build tool-pdf
npx ng build tool-file-converter
npm start
```

---

## Architecture & Shared Components

### Shared Components Reused & Extracted (`@acklet/tool-shell`)

1. **`ToolShellComponent`** (`ts-tool-shell` in [ts-tool-shell.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/components/shell/ts-tool-shell.component.ts)) — wraps `ToolLayoutComponent` (`ts-shell` + `ts-topbar` + `ts-theme-toggle`), left/right rails, optional below-card info sections (`showInfoTabs`), and full-viewport `100dvh` landing framing (`fullHeightLanding`).
2. **`ToolHeroComponent`** (`ts-tool-hero` in [tool-hero.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/components/tool-suite/tool-hero.component.ts)) — extracted from File Converter: rotating accent-highlighted `<h1>` headlines (`headlines`), `"Select files"` button with chevron source dropdown, single-line bottom summary + limits copy, optional privacy badge (disabled on the three PDF tools), `DropZoneDirective` drag overlay, and cycling `ChipGridComponent` groups.
3. **`RotatingHeadingComponent`** (`ts-rotating-heading` in [rotating-heading.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/components/tool-suite/rotating-heading.component.ts)) — extracted from File Converter and re-exported so File Converter and Image Converter share it cleanly.
4. **`ChipGridComponent`** (`ts-chip-grid` in [chip-grid.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/components/tool-suite/chip-grid.component.ts)) — extracted 2×3 / crossfading preset chip grid with uppercase label, reused in both `converter.component.html` and the three PDF tools.
5. **`DropZoneDirective`** (`[tsDropZone]` in [drop-zone.directive.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/directives/drop-zone.directive.ts)) — drag-and-drop directive with type, MIME, size, and batch count validation, reused by `converter.component.html`, `ToolHeroComponent`, and PDF workspace cards.
6. **`ToolInfoTabsComponent`** (`ts-tool-info-tabs` in [tool-info-tabs.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/components/tool-suite/tool-info-tabs.component.ts)) — renders `About` (description & feature chips), `How to use`, `FAQ` (`ts-faq`), and `Related` (`hlm-item` links via `getToolUrl`) with `AdSlotComponent` placements between sections and no limitations section.
7. **`AdSlotComponent`** (`ts-ad-slot` in [tool-ad-slot.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/packages/tool-shell/src/components/ad-slot/tool-ad-slot.component.ts)) — tool-page-only ad slot driven by `ToolAdService` config (`PDF_AD_CONFIG`).

### Thin Page Components & Plain Operation Services (`client/apps/tool-pdf/src/`)

- Pages: `PdfMergePageComponent` ([pdf-merge-page.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/pages/pdf-merge-page.component.ts)), `PdfSplitPageComponent` ([pdf-split-page.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/pages/pdf-split-page.component.ts)), `PdfCompressPageComponent` ([pdf-compress-page.component.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/pages/pdf-compress-page.component.ts)).
- Config & Validation: [pdf-tools.config.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/config/pdf-tools.config.ts) (`20` files max, `50 MB` each, `500` pages max, ad slot IDs, presets) and [pdf-validation.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/services/pdf-validation.ts).
- Plain TypeScript operation services (single entry function each, zero UI code, wired to real browser PDF engines in `core/`): `MergeService` ([merge.service.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/services/merge.service.ts)), `SplitService` ([split.service.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/services/split.service.ts)), `CompressService` ([compress.service.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/services/compress.service.ts)).
- Underlying pure PDF engines: `mergePdfs` ([merge.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/core/merge.ts)), `splitPdf` ([split.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/core/split.ts)), `compressPdf` ([compress.ts](file:///Users/ayaz/Acklet-Temp-Tools/client/apps/tool-pdf/src/core/compress.ts)) — running 100% in browser memory (`executionMode: 'browser'`, zero server uploads, zero permanent storage).

---

## PDF Merge Workflow & Global Button Spacing

- **Global Icon-Text Button Gap (`--ts-btn-gap: 8px`) & Input Styling:** Defined in [tokens.css](../client/packages/tool-shell/src/styles/tokens.css) and applied globally via `display: inline-flex; gap: var(--ts-btn-gap, 8px);` in [base.css](../client/packages/tool-shell/src/styles/base.css), [hlm-button.ts](../client/packages/tool-shell/src/helm/button/hlm-button.ts), [ts-topbar.component.ts](../client/packages/tool-shell/src/components/topbar/ts-topbar.component.ts), [tool-hero.component.ts](../client/packages/tool-shell/src/components/tool-suite/tool-hero.component.ts), [result-card.component.ts](../client/packages/tool-shell/src/components/ui/result-card/result-card.component.ts), and `@source` in [styles.css](../client/apps/tool-pdf/src/styles.css), keeping icon-only buttons centered (`gap: 0`) and `hlmInput` fields bordered in Light/Dark themes.
- **Centered Glassy Cards & Outline-Red Actions:** Merge, Split, and Compress workspace/result views use centered full-height framing with Acklet translucent glass tokens (`--ts-glass`, `--ts-blur`, `--ts-edge`, `--ts-shadow`) in [pdf-workspace.styles.ts](../client/apps/tool-pdf/src/pages/pdf-workspace.styles.ts). `Start over` and `Remove` actions use `.pdf-danger-outline-btn` (clean transparent rest state transitioning to crisp red outline and focus ring on hover/focus without solid muddy fills).
- **Input & Output In-Place System PDF Preview:** Clicking any row thumbnail or `Preview` button opens an in-place animated dialog embedding the native browser/system PDF viewer (`<iframe [src]="safeBlobUrl">`) created from an in-memory `application/pdf` Blob URL without opening a new tab; closing plays a smooth exit transition before unmounting and revoking object URLs (`Start over` / `ngOnDestroy`).
- **Animated Mode Switch, Custom Accent Dropdown & Sequence UX:** `PdfMergePageComponent` ([pdf-merge-page.component.ts](../client/apps/tool-pdf/src/pages/pdf-merge-page.component.ts)) provides numbered rows (`1, 2, 3...`), drag-and-drop plus Move up/Move down controls, an animated sliding `All pages` / `Custom pages` mode switch with smooth panel enter/exit transitions, a custom Acklet accent-styled file dropdown, column-aligned page range validation (`File N has M pages.` directly under the pages input), and a highlighted `Sequence expression` card with a `?` help toggle, resolved file-name badges replacing file numbers, number-triggered file autocomplete suggestions, bidirectional row sync, and live output summary (`Output: X pages from Y files`).
- **Separate Result View, Back Navigation & Constant `.pdf` Addon:** Completed merges transition to a dedicated result view (`"Your merged PDF is ready"`) featuring a `Back` button (returns to Workspace keeping uploaded files and custom ranges intact), cover thumbnail, base filename input paired with a constant Acklet Blue `.pdf` suffix addon, `Preview`, `Download`, and outline-red hover/focus `Start over`, plus post-download `Split this PDF` / `Compress this PDF` links wired in [app.component.ts](../client/apps/tool-pdf/src/app/app.component.ts) via in-memory `FileTransferService` / `postMessage` (`ACKLET_PDF_READY` / `ACKLET_PDF_HANDOFF`). Files are cleared from memory on `Start over` or tool exit.
- **Explicit Backlog (Not Yet Built):** Rotate or delete individual pages before merge, bookmarks from file names, saved merge presets, and additional workspace keyboard shortcuts beyond dropdown/autocomplete navigation.
