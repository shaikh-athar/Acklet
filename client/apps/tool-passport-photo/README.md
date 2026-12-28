# Passport & ID Photo Resizer (`tool-passport-photo`)

Client-side passport, visa, and government form photo cropper, resizer, and file-size compressor built on Acklet's shared `@acklet/tool-shell` and `@acklet/tool-registry`.

> Related documentation: [docs/passport-photo.md](../../../docs/passport-photo.md)

## Quick Start (One Command)

From `client/`:

```bash
npm start
```

Then open `http://passport-photo.localhost:4200` (or `http://localhost:4200/tools/passport-photo`).

To run the unit and integration tests (existing `src/` specs + Layer A oracle unit tests + Layer B real-pipeline integration tests):

```bash
cd client/apps/tool-passport-photo && npm test
```

To run the cross-browser Playwright E2E, WCAG AA accessibility, and performance suite (Layers C, D, and E across Chromium, Firefox, and WebKit):

```bash
cd client/apps/tool-passport-photo && npm run test:e2e
```

To run **all** verification layers (fixtures + Vitest Layers A/B + Playwright Layers C/D/E) with one command and generate `test-report/report.md` & `test-report/report.json`:

```bash
cd client/apps/tool-passport-photo && npm run test:all
```

To independently verify any exported passport photo file with the Python Pillow oracle:

```bash
cd client/apps/tool-passport-photo
tests/.venv/bin/python tests/verify_output.py path/to/output.jpg --preset india_passport --format jpg --dpi 300
```

Add `--json` for machine-readable output or `--max-kb <N>` to override the preset default file-size ceiling. Both `snake_case` (`india_passport`) and `kebab-case` (`india-passport`) preset IDs are accepted.

> Verification Reports: [test-report/report.md](./test-report/report.md) · [test-report/report.json](./test-report/report.json)

To build the standalone application:

```bash
cd client && npx ng build tool-passport-photo
```

## Supported Presets & Resize Modes (Phase 1)

34 country & document presets plus Custom Size (searchable in Step 2), along with **Horizontal Flip** (mirror-selfie fix), **Low-Resolution Source Warning**, **Quick DPI Chips** (`72 / 150 / 300 / 600 DPI`), per-country **Guidelines** inside `Details`, and a formula-driven **Printable Sheet Generator** on the Output page (supporting **A4** default `210 × 297 mm`, **A5**, **Letter**, **4 × 6 in**, **5 × 7 in**, **Custom**, **Auto/Portrait/Landscape** orientation, configurable mm margins/gaps, dashed cut guides, optional multi-photo slots, and **JPG / PNG / PDF** export at exact page dimensions):

| Preset | Physical Size | Pixels @ 300 DPI | Background Hint | Default Max File Size |
|---|---|---:|---|---:|
| India Passport | 35 × 35 mm | 413 × 413 px | White | 200 KB |
| India OCI / e-Visa | 2 × 2 in (51 × 51 mm) | 600 × 600 px | White | 300 KB |
| India PAN Card Photo | 25 × 35 mm | 295 × 413 px | White | 50 KB |
| India UPSC / SSC / NEET / JEE | 35 × 45 mm | 413 × 531 px | White | 50 KB |
| India Stamp Size Photo | 20 × 25 mm | 236 × 295 px | White | 100 KB |
| India Form Signature Strip | 50 × 20 mm | 591 × 236 px | White | 30 KB |
| US Passport / Visa | 2 × 2 in (51 × 51 mm) | 600 × 600 px | White | 240 KB |
| US Green Card (DV Lottery) | 600 × 600 px | 600 × 600 px | White | 240 KB |
| UK / Schengen / Australia / Japan / Germany / France / Ireland / NZ | 35 × 45 mm | 413 × 531 px | Plain light | 500 KB |
| Singapore / South Korea / Philippines / Pakistan / Nigeria / South Africa / Standard ID | 35 × 45 mm | 413 × 531 px | White / Light | 200–500 KB |
| Canada Passport | 50 × 70 mm | 591 × 827 px | White | 500 KB |
| UAE / Dubai Visa | 43 × 55 mm | 508 × 650 px | White | 300 KB |
| Malaysia Passport | 35 × 50 mm | 413 × 591 px | White | 500 KB |
| Indonesia Passport / KTP | 30 × 40 mm | 354 × 472 px | White | 500 KB |
| Vietnam / Thailand Visa | 40 × 60 mm | 472 × 709 px | White | 500 KB |
| Hong Kong Passport / ID | 40 × 50 mm | 472 × 591 px | White | 500 KB |
| Bangladesh e-Passport / NID | 40 × 50 mm | 472 × 591 px | White | 300 KB |
| China Passport / Visa | 33 × 48 mm | 390 × 567 px | White | 240 KB |
| Saudi Arabia Visa | 2 × 2 in (51 × 51 mm) | 600 × 600 px | White | 300 KB |
| Turkey Biometric / ID | 50 × 60 mm | 591 × 709 px | White | 500 KB |
| Brazil Visa / Passport | 50 × 70 mm | 591 × 827 px | White | 500 KB |
| Custom Size | User defined (`mm`, `cm`, `in`, `px`) | Calculated from DPI | Any | 300 KB |

## How to Add a New Preset

1. Add a new `PresetId` value to `src/models/passport-photo.models.ts`.
2. Add the preset entry in `PASSPORT_PRESETS` inside `src/config/passport-presets.config.ts` with `width`, `height`, `unit`, `defaultDpi`, `defaultMaxSizeKb`, `backgroundHint`, and `backgroundColorHex`.
3. Add a unit test assertion in `src/utils/dimension.util.spec.ts` verifying the expected pixel output at 300 DPI.

## Assumptions & Phase 1 Scope

- **Privacy & Zero Server Uploads**: All decoding, cropping, resizing, DPI metadata injection (`JFIF APP0` for JPG, `pHYs` for PNG), and JPEG compression run locally in browser memory.
- **HEIC Support**: Matches existing Acklet image tools (`tool-file-converter` / `tool-image-compressor`), attempting native browser decoding without introducing a separate WASM/JS HEIC decoder package. Browsers that do not decode HEIC natively (such as Chrome/Firefox on some OSes) show a clear error instructing the user to convert to JPG/PNG first.
- **Default File Size Targets**: Portal file-size limits vary by country and application portal (for example, Indian Passport Seva vs OCI vs SSC/UPSC portals). Default `defaultMaxSizeKb` values are sensible starting points and remain editable right in Step 4.
- **Phase 2 Flags**: Phase 2 capabilities are gated behind `PASSPORT_FEATURE_FLAGS` in `src/config/feature-flags.config.ts`.
