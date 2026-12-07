# Passport & ID Photo Resizer

Documentation for the **Passport & ID Photo Resizer** (`passport-photo`) tool in the Acklet Tools Suite.

- App README: [client/apps/tool-passport-photo/README.md](../client/apps/tool-passport-photo/README.md)
- Tool Registry Manifest: [client/packages/tool-registry/src/manifests/passport-photo.manifest.ts](../client/packages/tool-registry/src/manifests/passport-photo.manifest.ts)
- Related Architecture: [standalone-tool-architecture.md](./standalone-tool-architecture.md) · [ui-design-system.md](./ui-design-system.md)

## Overview (Phase 1)

Passport & ID Photo Resizer lets users upload a photo and prepare government-compliant dimensions, DPI metadata, and file sizes 100% locally in the browser with zero server uploads.

### Key Capabilities
1. **Upload & Validation**: Drag-and-drop, clipboard paste, or browse JPG, PNG, WebP, and browser-supported HEIC files up to 50 MB, with magic-byte validation, EXIF orientation preservation, and memory downscaling for ultra-high-resolution images.
2. **Country & Document Presets (34 + Custom)**: Searchable directory covering passports, visas, exam portals, and form strips — India (Passport `35×35 mm`, OCI `2×2 in`, PAN `25×35 mm`, UPSC/SSC/NEET/JEE `35×45 mm`, Stamp Size `20×25 mm`, Form Signature `50×20 mm`), US (Passport `2×2 in`, Green Card DV Lottery `600×600 px`), UK, Schengen, Canada, Australia, UAE, Singapore, Malaysia, Indonesia (`30×40 mm`), Vietnam/Thailand (`40×60 mm`), Philippines, Hong Kong (`40×50 mm`), China (`33×48 mm`), Japan, Germany, France, Ireland, South Korea, Saudi Arabia, Turkey (`50×60 mm`), Pakistan, Bangladesh (`40×50 mm`), New Zealand, Brazil (`50×70 mm`), Nigeria, South Africa, Standard ID, plus Custom Size (`mm`, `cm`, `in`, `px`), each with per-country guidance notes inside `Details`.
3. **Aspect-Locked Crop, Flip & Face Guide**: Interactive drag-and-resize crop frame with corner handles, optional head/eye alignment oval guide (auto-hidden for landscape signature strips), 90° rotation, horizontal flip (mirror selfie fix), low-resolution warning, zoom controls, and keyboard accessibility.
4. **Target File Size, DPI Metadata & Multi-Paper Print Sheet**: Binary-search JPEG compression loop targeting user-specified KB ceilings, quick DPI selector (`72 / 150 / 300 / 600 DPI`), binary DPI injection (`JFIF APP0` for JPEG, `pHYs` for PNG), click-to-rename output filenames, and a single-source-of-truth millimeter layout **Print Sheet** generator (`A4` default `210 × 297 mm`, `A5`, `Letter`, `4 × 6 in`, `5 × 7 in`, `Custom`) with `Auto` / `Portrait` / `Landscape` orientation, adjustable margins/gaps, dashed cut guides, optional multi-photo copies, and **JPG / PNG / PDF** export.

### Phase 2 Feature Flags
Phase 2 enhancements are separated behind `PASSPORT_FEATURE_FLAGS` in `client/apps/tool-passport-photo/src/config/feature-flags.config.ts` and remain disabled for the Phase 1 dry test.

## Testing & Verification Suite

A multi-layer verification suite lives under `client/apps/tool-passport-photo/tests/`:

- **Unit & Integration (`npm test`)**: Runs existing component/service specs under `src/` alongside independent-oracle unit tests ([layer-a-unit.spec.ts](../client/apps/tool-passport-photo/tests/layer-a-unit.spec.ts)) and real Node image pipeline integration tests ([layer-b-integration.spec.ts](../client/apps/tool-passport-photo/tests/layer-b-integration.spec.ts)).
  ```bash
  cd client/apps/tool-passport-photo && npm test
  ```
- **Browser E2E, Accessibility & Performance (`npm run test:e2e`)**: Runs Playwright across Chromium, Firefox, and WebKit ([passport-photo.e2e.spec.ts](../client/apps/tool-passport-photo/tests/e2e/passport-photo.e2e.spec.ts)) covering all 9 user flows (desktop `1366×768` and mobile `375×667`), `@axe-core/playwright` WCAG AA scans, 12 MP processing timing, and 20-upload blob URL leak checks.
  ```bash
  cd client/apps/tool-passport-photo && npm run test:e2e
  ```
- **Unified One-Command Runner (`npm run test:all`)**: Executes deterministic fixture generation, Vitest (Layers A & B), and Playwright (Layers C, D, E), then writes [report.md](../client/apps/tool-passport-photo/test-report/report.md) and [report.json](../client/apps/tool-passport-photo/test-report/report.json) via [run_all.mjs](../client/apps/tool-passport-photo/tests/run_all.mjs).
  ```bash
  cd client/apps/tool-passport-photo && npm run test:all
  ```
- **Independent Python Pillow Oracle (`verify_output.py`)**: Independently validates pixel dimensions (`round(mm/25.4*DPI)` / `round(in*DPI)`), both-axis DPI metadata, file size ceiling, image format, and corner background RGB channels (`±3` per channel) via [verify_output.py](../client/apps/tool-passport-photo/tests/verify_output.py).
  ```bash
  cd client/apps/tool-passport-photo
  tests/.venv/bin/python tests/verify_output.py <file> --preset india_passport [--format jpg|png] [--dpi 300] [--max-kb N] [--json]
  ```
