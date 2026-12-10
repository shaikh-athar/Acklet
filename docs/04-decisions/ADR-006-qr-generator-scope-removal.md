---
title: "ADR-006: QR Generator Scope Simplification (Batch QR, Brand Tab & Gradients Removed)"
type: decision
status: done
created: 2026-10-25
last_updated: 2026-12-09
owner: "Acklet QR Generator"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[02-features/qr-generator/README]]"
  - "[[01-overview/ux-and-brand]]"
depends_on:
  - "[[04-decisions/README]]"
tags:
  - acklet
  - decision
  - adr
  - qr-generator
  - scope
---

# ADR-006: QR Generator Scope Simplification (Batch QR, Brand Tab & Gradients Removed)

## 1. Basic Information
- **Decision Status:** Accepted (recorded in [[04-decisions/README]] and indexed under [[00-index/decisions-moc]]).
- **Context & Summary:** Between 2026-10-24 and 2026-10-25, QR Generator accumulated secondary features—linear/radial matrix gradients, a dedicated Brand customizer tab (`BrandCustomizerComponent`), and a CSV/ZIP Batch QR generator modal (`BatchGeneratorComponent`)—that increased UI clutter and hurt scannability reliability. All three features were intentionally removed from `client/apps/tool-qr-generator/` to refocus [[02-features/qr-generator/README]] on fast single-code generation, high-contrast scannability, dynamic `/q/{code}` links, and temporary QR verification.
- **Scope:** `tools` (`client/apps/tool-qr-generator/` and `docs/02-features/qr-generator/`).

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — Remove Batch QR, Brand Tab, and Color Gradients):*
     - **2026-10-24 (Gradients Removed):** Removed Solid vs. Gradient segmented toggles, linear/radial modes, dual color stops, rotation sliders, and gradient combo galleries from `color-customizer.component.ts`, replacing them with focused solid Foreground/Background color pickers + 12 solid high-contrast palettes.
     - **2026-10-24 (Brand Tab Removed):** Removed Brand sub-tab from `.design-subnav` (balancing to 4 tabs: `Frame`, `Shape`, `Logo`, `Color`), deleted `brand-customizer.component.ts`, `qr-brand-mask.util.ts`, and `QrBrandOptions` models.
     - **2026-10-25 (Batch QR Removed):** Deleted `components/batch-generator/`, `openBatchGenerator` header trigger, `isBatchModalOpen`, `BatchQrItem`, and `generateBatchZip()`/`downloadBlob()` from `QRGeneratorService` (0 matches for `batch` in `tool-qr-generator`).
  2. *Option B (Rejected — Keep Behind Advanced Toggles):* Rejected because gradients routinely break optical scanner contrast on real cameras, Brand masks overlap with Logo/Frame customization, and CSV batch ZIP generation duplicates a specialized workflow that deserves its own future tool if needed.
- **Consequences & Trade-offs:**
  - Cleaner 4-tab design panel (`Frame`, `Shape`, `Logo`, `Color`), stronger WCAG/optical scan contrast, and reduced component/test maintenance.
  - Documentation in `02-features/qr-generator/` must NOT claim Batch QR, Brand Tab, or Linear/Radial Gradients as active features.
- **Code & Config Affected:**
  - [client/apps/tool-qr-generator/src/qr-generator.component.ts](../../client/apps/tool-qr-generator/src/qr-generator.component.ts)
  - [client/apps/tool-qr-generator/src/components/color-customizer/color-customizer.component.ts](../../client/apps/tool-qr-generator/src/components/color-customizer/color-customizer.component.ts)
  - [client/apps/tool-qr-generator/src/services/qr-generator.service.ts](../../client/apps/tool-qr-generator/src/services/qr-generator.service.ts)
  - [client/apps/tool-qr-generator/src/utils/qr-svg-renderer.ts](../../client/apps/tool-qr-generator/src/utils/qr-svg-renderer.ts)

## 3. Goals
- Maximize first-scan reliability across phone cameras and eliminate cognitive clutter in the QR studio ([[01-overview/ux-and-brand]]).

## 4. What We Have Done
- `2026-10-24` — Removed Gradient customizer controls/presets and Brand sub-tab (`247/247` QR tests passing).
- `2026-10-25` — Removed Batch QR modal/service code and verified zero remaining `batch` code paths.
- `2026-12-09` — Formalized removals as `ADR-006` so feature docs remain aligned with production code.

## 5. What Remains
- Ensure any residual `foregroundGradient` / `backgroundGradient` mentions in `02-features/qr-generator/` reference docs are cleaned up.

## 6. What We Need To Do
- Keep QR Generator requirements and progress logs scoped strictly to single static, dynamic (`/q/{code}`), Notes-link, and temporary verification QR flows.

## 7. What Can We Enhance
- Add an automated contrast warning whenever solid foreground/background choices fall below scannability contrast thresholds.

## 8. Future Plans
- If bulk QR generation is ever revisited due to user demand, launch it as a dedicated workflow or separate utility rather than bloating the interactive QR studio.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `ADR-006` documenting Oct 24–25 QR Generator scope removals | Prevent doc/code drift in QR Generator | `docs/04-decisions/ADR-006-qr-generator-scope-removal.md` | Restore removed components from Oct-24 git history |
