---
title: "Image Compressor — Responsive UI & Layout Architecture"
type: feature
status: done
created: 2026-11-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-compressor/architecture]]"
  - "[[02-features/image-compressor/1-Progress/ui-audit-findings]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[02-features/image-compressor/README]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - image-compressor
  - responsive
  - mobile-ui
---

# Image Compressor — Responsive UI & Layout Architecture

Part of [[00-index/features-moc]] and [[02-features/image-compressor/README]]. Aligned with [[03-modules/responsive-design-system]], [[03-modules/design-system]], and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].

## 1. Basic Information
- **Summary:** Specification of Image Compressor's 4-tier breakpoint system (`xs`/`sm`/`md`/`lg`), screen-by-screen responsive layouts, modal header/footer pinning, preview toolbar alignment, and Save-to destination controls.
- **Purpose:** Ensures zero horizontal overflow down to 360px phones, >= 44px touch targets, pixel-invariant gallery tiles during scroll, and unobstructed modal controls on mobile viewports.
- **Scope:**
  - **In scope:** [`breakpoints.css`](../../../client/apps/tool-image-compressor/src/breakpoints.css), Home/Working/Customize/Output screen grids, Preview Modal 32px pill toolbar, `Save to` split dropdown, and dual-theme contrast compliance.
  - **Out of scope:** Compression engine algorithms (see [[02-features/image-compressor/architecture]]).
- **Entry Point / URL:** Companion to [[02-features/image-compressor/README]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `image-compressor` · `surface:` `tools` · `execution_mode:` `browser`
  - Stylesheets & Components: [`breakpoints.css`](../../../client/apps/tool-image-compressor/src/breakpoints.css), [`styles.css`](../../../client/apps/tool-image-compressor/src/styles.css), [`upload-landing.component.ts`](../../../client/apps/tool-image-compressor/src/components/upload-landing/upload-landing.component.ts), [`customization-modal.component.ts`](../../../client/apps/tool-image-compressor/src/components/customization-modal/customization-modal.component.ts), [`preview-modal.component.ts`](../../../client/apps/tool-image-compressor/src/components/preview-modal/preview-modal.component.ts), [`image-card.component.ts`](../../../client/apps/tool-image-compressor/src/components/image-card/image-card.component.ts).

### 2.1 Centralized Breakpoint System
Defined in [`breakpoints.css`](../../../client/apps/tool-image-compressor/src/breakpoints.css) (imported into `styles.css`):

| Breakpoint | Pixel Range | Target Devices | Card Columns | Format Grid |
|---|---|---|---|---|
| `xs` | `0px–479px` | Mobile phones (`360px` Galaxy, `375px` iPhone SE) | 1 column (`100%`) | 3 columns (2 rows) |
| `sm` | `480px–767px` | Large phones (`390px`–`430px`) | 1–2 columns | 3 columns (2 rows) |
| `md` | `768px–1023px` | Tablets (iPad mini/Air/Pro portrait) | 3 columns | 6 columns (1 row) |
| `lg` | `1024px+` | Desktop & laptops (`1440px+`) | 4 columns | 6 columns (1 row) |

### 2.2 Screen-by-Screen Responsive Rules
- **Home Screen (Upload & Presets):**
  - `Select images` pill pairs local picker with a 44px-wide right chevron hit target (`.hero-select-chevron-btn`, `border-left: 1px solid rgba(255,255,255,0.2)`) opening the source menu (`This device` with `monitor-smartphone` icon, `Google Drive`, `Dropbox`, `OneDrive`, `Clipboard`; rows >= 44px).
  - Fluid headline `clamp(19px, 5.8vw, 24px)` on `xs`; Popular Compressions chips use 2 columns (`xs`) / 3 columns (`md+`) with `min-height: 44px`.
- **Working Screen (Gallery & Settings):**
  - Unified `Add Files` split button matches `Clear` height (`44px` / 50% width on `xs`, `36px` on `sm+`).
  - `.stage-header-bar` aligns left edge of `"Images to Compress"` + `"n / 50"` pill with tile 1 and right edge of `Clear` with the last column.
  - Tile grid enforces equal-fraction columns (`minmax(var(--image-tile-width, 0px), 1fr)`) and identical `"Add More"` dashed tile dimensions.
  - **Tile Width Invariance on Scroll:** `scrollbar-gutter: stable` on `:host` and `.ts-main-scroll-container`, hidden scrollbar tracks below `1024px`, and unpadded `.stage-header-bar` on `xs` prevent the 17px card jump on scroll.
  - **Mobile Bottom Bar:** Equal 50%/50% `"Settings"` and `"Compress N images"` buttons (`min-height: 44px`); gallery bottom padding `calc(84px + env(safe-area-inset-bottom, 16px))`.
  - **Unified Target File Size Box:** Single `.target-size-box` / `.sub-panel` container with `TARGET FILE SIZE` heading, number + `KB`/`MB` selector row, and quick chips + feasibility alert row.
- **Customization & Profiles Modals (Pinned Header & Footer):**
  - `.modal-backdrop` sets `overflow: hidden !important; align-items: center !important;` with `padding: 8px`.
  - `.customization-dialog` and `.modal-dialog` enforce `height: calc(100dvh - 16px) !important; max-height: calc(100dvh - 16px) !important; display: flex; flex-direction: column; overflow: hidden;`.
  - `.modal-header` and `.modal-footer-bar` stay pinned (`flex-shrink: 0`), while `.modal-body-content` is the sole scroll container (`flex: 1 1 0px; min-height: 0; overflow-y: auto`).
  - Modal header omits redundant resolution/size subtitle text (shown in preview mini-card below) and sets `white-space: nowrap` on `.modal-title`.
- **Preview Modal Toolbar (32px Pills):**
  - `.modal-header` uses 3-column grid (`1fr auto 1fr`) keeping zoom controls centered; `.view-mode-toggle` and `.zoom-controls` override `.ts-root button` with `min-height: 0; min-width: 0;`, fixed `32px` container height, and `26px–28px` inner buttons so `-`/`Fit`/`100%`/`+` align cleanly.
  - Footer displays `[Original] → [Compressed] (-XX%)` cleanly without floating overlay tags.
- **Output Screen & Save-To Split Dropdown:**
  - Unified `Download` pill (`48px` `--tool-cta-height`, `999px` pill radius, Acklet Blue `#2563EB`) opens a 4-item `Save to` menu (`Download to device`, `Google Drive`, `Dropbox`, `Copy to clipboard` / `OneDrive` where configured) with `Enter`/`Space`/`Arrow` keyboard navigation.
  - Output cards have direct single-click `Save` (`.save-btn-text` `white-space: nowrap`) + `Preview` (`50%/50%` on `xs`, `44px` height) + individual `Share` icon button (`.card-btn-share`), and clean metrics (`original → compressed`, `-X%` badge, `.card-target-line` removed).
  - Clicking `Back` resets session and returns directly to Landing.

### 2.3 Accessibility & Multi-Viewport Verification
- All interactive controls meet `>= 44px` tap targets on `xs`/`sm` and WCAG AA `>= 4.5:1` contrast in Light & Dark themes.
- Verified zero horizontal scroll (`scrollWidth <= innerWidth`), zero text overlap, and >= 44px tap targets across `Home`, `Working`, `Customize`, `Output (1 file)`, and `Output (5 files)` at `360×800`, `390×844`, `768×1024`, and `1440×900`, backed by Vitest (`responsive-layout.spec.ts`, `save-to-and-shared-link-flow.spec.ts`).

## 3. Goals
- Keep `scrollWidth <= innerWidth` across all screens at `360px` width.
- Prevent modal header/footer scroll-off and preview toolbar button distortion on mobile viewports.

## 4. What We Have Done
- `2026-11-24` — Shipped Phase 4.1–4.3 responsive overhaul (`breakpoints.css`, pinned modal headers/footers, 32px preview toolbar alignment, tile width invariance, combined Download pill + `Save to` menu).
- `2026-12-09` — Consolidated `ACKLET_IMAGE_COMPRESSOR_RESPONSIVE_OVERHAUL.md` into `02-features/image-compressor/responsive-ui.md` under Master Template.

## 5. What Remains
- Add automated Playwright/CDP viewport assertions to `tests/run_e2e.py` so `360px` regressions fail CI automatically.

## 6. What We Need To Do
- Keep `:host-context(.mobile-sheet-body)` overrides synced if new sidebar card panels are introduced.

## 7. What Can We Enhance
- Add swipe-down gesture dismissal on mobile bottom sheets.

## 8. Future Plans
- Consolidate duplicated breakpoint utility classes with shared `@acklet/tool-shell` responsive helpers ([[03-modules/responsive-design-system]]).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `responsive-ui.md` from archived `RESPONSIVE_OVERHAUL.md` under Master Template | Docs vault restructuring (Stage B) | `docs/02-features/image-compressor/responsive-ui.md` | `git checkout -- docs/02-features/image-compressor/responsive-ui.md` |
| 2026-11-24 | Completed Phase 4.1–4.3 responsive polish, modal pinning, and 360px audit | Mobile QA verification | `client/apps/tool-image-compressor/src/*` | Revert Phase 4.1–4.3 CSS/template commits |
