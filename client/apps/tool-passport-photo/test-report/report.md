# Passport & ID Photo Resizer (`tool-passport-photo`) — Verification Report

- **Generated:** 2026-12-06T12:36:25.081Z
- **Overall Status:** FAIL (real defects surfaced — zero tolerances loosened)
- **Totals:** 97/104 passed, 7 failed, 0 skipped
- **Python Oracle:** `client/apps/tool-passport-photo/tests/.venv/bin/python tests/verify_output.py`

## Results by Layer

| Layer | Total | Passed | Failed | Skipped | Duration |
|---|---:|---:|---:|---:|---:|
| Existing App Unit Specs (src/) | 19 | 19 | 0 | 0 | 0.01s |
| Layer A: Unit (Oracle) | 37 | 37 | 0 | 0 | 0.02s |
| Layer B: Integration (Real Pipeline + Pillow) | 15 | 14 | 1 | 0 | 6.84s |
| Layer C: E2E User Flows | 27 | 24 | 3 | 0 | 58.42s |
| Layer D: Accessibility (axe-core) | 3 | 0 | 3 | 0 | 10.47s |
| Layer E: Performance & Memory | 3 | 3 | 0 | 0 | 17.02s |
| **Total** | **104** | **97** | **7** | **0** | **92.78s** |

## E2E Browser Matrix & Performance

| Browser | Version | Available | E2E Passed | E2E Failed | 12 MP Processing | Blob Leak (After Start Over) |
|---|---|---|---:|---:|---:|---:|
| chromium | 159.0.8154.6 | Yes | 9 | 2 | 404 ms (< 3000 ms) | 0 active |
| firefox | 159.0 | Yes | 9 | 2 | 275 ms (< 3000 ms) | 0 active |
| webkit | 27.2 | Yes | 9 | 2 | 284 ms (< 3000 ms) | 0 active |

## Exact Failures

### 1. [Layer B: Integration (Real Pipeline + Pillow)] Layer B: Real Image Pipeline Integration (Node + @jsquash/jpeg + pngjs + verify_output.py) loads and exports CMYK JPG cleanly into RGB passport output (expected to fail if Node/jsdom loader rejects CMYK) (vitest-jsdom)
- **Expected:** Clean decode/export without errors
- **Actual:** Error: Could not decode image. The file may be corrupted.
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/color-cmyk.jpg`
- **Screenshot:** N/A (non-browser test)
- **Log / Source:** `client/apps/tool-passport-photo/tests/layer-b-integration.spec.ts`

### 2. [Layer C: E2E User Flows] (9) Mobile layout (375x667) -> preview sits above controls, zero horizontal overflow, 44x44px touch target audit (chromium)
- **Expected:** All visible interactive controls >= 44x44px (0px horizontal overflow, preview above controls)
- **Actual:** 34/65 controls < 44x44px (overflow=0, panel order OK). Examples: landing:Skip to content (125.9x35.5px); landing:Switch to light theme (40x40px); landing:More photo upload sources (42x48px); landing:India Passport (149.5x36px); landing:US Passport / Visa (149.5x36px)
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)`
- **Screenshot:** `client/apps/tool-passport-photo/tests/e2e/.results/playwright-artifacts/passport-photo.e2e-Layer-C-3a00c--44x44px-touch-target-audit-chromium/attachments/failure-screenshot-f15876b9cfa096feb5cee8c878488c856460e9c5.png`
- **Log / Source:** `client/apps/tool-passport-photo/tests/e2e/.results/logs/chromium-9-mobile-layout-375x667-preview-sits-above-controls-zero-horizontal-overflow-44x.console.json`

### 3. [Layer D: Accessibility (axe-core)] WCAG AA axe-core scan & accessible name check across landing, task, and output states (chromium)
- **Expected:** 0 WCAG 2.0/2.1 AA axe-core violations and 0 missing accessible names
- **Actual:** landing=2, task=1, output=1 violations (missingNames=0): color-contrast (serious): Fix any of the following: Element has insufficient color contrast of 3.67 (foreground color: #ffffff, background color: #3b82f6, font size: 11.3pt (15px), font weight: bold). Expected contrast ratio of 4.5:1 | label-content-name-mismatch (serious): Fix any of the following: Text inside the element is not included in the accessible name
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)`
- **Screenshot:** `client/apps/tool-passport-photo/tests/e2e/.results/playwright-artifacts/passport-photo.e2e-Layer-D-3c2f8-ding-task-and-output-states-chromium/attachments/failure-screenshot-24fbd30af46a04ee629b6b3a87af13b736a680de.png`
- **Log / Source:** `client/apps/tool-passport-photo/tests/e2e/.results/logs/chromium-wcag-aa-axe-core-scan-accessible-name-check-across-landing-task-and-output-state.console.json`

### 4. [Layer C: E2E User Flows] (9) Mobile layout (375x667) -> preview sits above controls, zero horizontal overflow, 44x44px touch target audit (firefox)
- **Expected:** All visible interactive controls >= 44x44px (0px horizontal overflow, preview above controls)
- **Actual:** 34/65 controls < 44x44px (overflow=0, panel order OK). Examples: landing:Skip to content (125.9x35.5px); landing:Switch to light theme (40x40px); landing:More photo upload sources (42x48px); landing:India Passport (149.5x36px); landing:US Passport / Visa (149.5x36px)
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)`
- **Screenshot:** `client/apps/tool-passport-photo/tests/e2e/.results/playwright-artifacts/passport-photo.e2e-Layer-C-3a00c--44x44px-touch-target-audit-firefox/attachments/failure-screenshot-7562741d38fd1753d43f617ca47b61dc5614ed91.png`
- **Log / Source:** `client/apps/tool-passport-photo/tests/e2e/.results/logs/firefox-9-mobile-layout-375x667-preview-sits-above-controls-zero-horizontal-overflow-44x.console.json`

### 5. [Layer D: Accessibility (axe-core)] WCAG AA axe-core scan & accessible name check across landing, task, and output states (firefox)
- **Expected:** 0 WCAG 2.0/2.1 AA axe-core violations and 0 missing accessible names
- **Actual:** landing=2, task=1, output=1 violations (missingNames=0): color-contrast (serious): Fix any of the following: Element has insufficient color contrast of 3.67 (foreground color: #ffffff, background color: #3b82f6, font size: 11.3pt (15px), font weight: bold). Expected contrast ratio of 4.5:1 | label-content-name-mismatch (serious): Fix any of the following: Text inside the element is not included in the accessible name
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)`
- **Screenshot:** `client/apps/tool-passport-photo/tests/e2e/.results/playwright-artifacts/passport-photo.e2e-Layer-D-3c2f8-ding-task-and-output-states-firefox/attachments/failure-screenshot-aa80310a2a74b6c8e0f6bd7e170e0019c01368ac.png`
- **Log / Source:** `client/apps/tool-passport-photo/tests/e2e/.results/logs/firefox-wcag-aa-axe-core-scan-accessible-name-check-across-landing-task-and-output-state.console.json`

### 6. [Layer C: E2E User Flows] (9) Mobile layout (375x667) -> preview sits above controls, zero horizontal overflow, 44x44px touch target audit (webkit)
- **Expected:** All visible interactive controls >= 44x44px (0px horizontal overflow, preview above controls)
- **Actual:** 34/65 controls < 44x44px (overflow=0, panel order OK). Examples: landing:Skip to content (125.9x35.5px); landing:Switch to light theme (40x40px); landing:More photo upload sources (42x48px); landing:India Passport (149.5x36px); landing:US Passport / Visa (149.5x36px)
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)`
- **Screenshot:** `client/apps/tool-passport-photo/tests/e2e/.results/playwright-artifacts/passport-photo.e2e-Layer-C-3a00c--44x44px-touch-target-audit-webkit/attachments/failure-screenshot-9982557931450505e2acd552d7aee3f6790544d2.png`
- **Log / Source:** `client/apps/tool-passport-photo/tests/e2e/.results/logs/webkit-9-mobile-layout-375x667-preview-sits-above-controls-zero-horizontal-overflow-44x.console.json`

### 7. [Layer D: Accessibility (axe-core)] WCAG AA axe-core scan & accessible name check across landing, task, and output states (webkit)
- **Expected:** 0 WCAG 2.0/2.1 AA axe-core violations and 0 missing accessible names
- **Actual:** landing=2, task=1, output=1 violations (missingNames=0): color-contrast (serious): Fix any of the following: Element has insufficient color contrast of 3.67 (foreground color: #ffffff, background color: #3b82f6, font size: 11.3pt (15px), font weight: bold). Expected contrast ratio of 4.5:1 | label-content-name-mismatch (serious): Fix any of the following: Text inside the element is not included in the accessible name
- **Input File:** `client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)`
- **Screenshot:** `client/apps/tool-passport-photo/tests/e2e/.results/playwright-artifacts/passport-photo.e2e-Layer-D-3c2f8-ding-task-and-output-states-webkit/attachments/failure-screenshot-d4575ab08e983d39e882d5acd3af9e9bee25f74d.png`
- **Log / Source:** `client/apps/tool-passport-photo/tests/e2e/.results/logs/webkit-wcag-aa-axe-core-scan-accessible-name-check-across-landing-task-and-output-state.console.json`

## Known Gaps

| Area | Status | Reason |
|---|---|---|
| CMYK JPEG decoding in browser E2E | Failed in Node / Not tested in E2E | Layer B showed @jsquash/jpeg MozJPEG WASM rejects CMYK JPEGs ("Unsupported color conversion request"). Browser-native createImageBitmap() handling of color-cmyk.jpg across Chromium/Firefox/WebKit was not included in the E2E suite. |
| HEIC real-file decoding | Untested with real image fixture | HEIC decoding depends on host OS/browser codecs (supported natively in Safari/macOS, typically unsupported in headless Chromium/Firefox); only magic-byte detection and error messaging are covered by unit tests. |
| WebP real-image pipeline | Untested in Layer B / E2E | WebP signature detection is unit-tested, while real decode/export fixtures in tests/fixtures/ cover JPG and PNG only. |
| Dark theme & mobile viewport axe-core audit | Untested | Layer D axe-core WCAG 2.0/2.1 AA scan ran in the default theme at 1366x768 desktop viewport; Dark theme contrast and mobile 375x667 axe scans were not separately executed. |
| Physical mobile device & physical print verification | Simulated only | Mobile layout was tested via 375x667 Playwright viewport emulation (no physical touchscreen pinch/drag), and DPI outputs were verified digitally via Pillow metadata rather than physical 300 DPI printing. |
| Official government portal rules verification | Requires manual review | Preset dimensions, DPI, max KB, and background colors are verified against passport-presets.config.ts and independent mm/in->px math, not live external government portal specifications. |

## Preset Values to Verify Manually (All 20 Built-In Presets)

Verify these configured values in `src/config/passport-presets.config.ts` against current official government portal specifications:

| # | Preset ID | Label | Country / Region | Physical Size | Pixels @ 300 DPI | Default Max KB | Background Hint | Hex |
|---:|---|---|---|---|---|---:|---|---|
| 1 | `india-passport` | India Passport | India | 35 × 35 mm | 413 × 413 px | 200 KB | White background | `#FFFFFF` |
| 2 | `india-oci-visa` | India OCI / e-Visa | India | 2 × 2 in | 600 × 600 px | 300 KB | White background | `#FFFFFF` |
| 3 | `india-pan-form` | India PAN / Exam Form | India | 25 × 35 mm | 295 × 413 px | 50 KB | White background | `#FFFFFF` |
| 4 | `us-passport` | US Passport / Visa | United States | 2 × 2 in | 600 × 600 px | 240 KB | White background | `#FFFFFF` |
| 5 | `uk-passport` | UK Passport | United Kingdom | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 6 | `schengen-visa` | Schengen Visa | Europe (Schengen) | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 7 | `canada-passport` | Canada Passport | Canada | 50 × 70 mm | 591 × 827 px | 500 KB | White background | `#FFFFFF` |
| 8 | `australia-passport` | Australia Passport | Australia | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 9 | `uae-visa` | UAE / Dubai Visa | United Arab Emirates | 43 × 55 mm | 508 × 650 px | 300 KB | White background | `#FFFFFF` |
| 10 | `singapore-passport` | Singapore Passport / ICA | Singapore | 35 × 45 mm | 413 × 531 px | 300 KB | White background | `#FFFFFF` |
| 11 | `malaysia-passport` | Malaysia Passport | Malaysia | 35 × 50 mm | 413 × 591 px | 500 KB | White background | `#FFFFFF` |
| 12 | `china-visa` | China Passport / Visa | China | 33 × 48 mm | 390 × 567 px | 240 KB | White background | `#FFFFFF` |
| 13 | `japan-passport` | Japan Passport / Visa | Japan | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 14 | `germany-passport` | Germany Passport / ID | Germany | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 15 | `france-passport` | France Passport / ID | France | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 16 | `south-korea-passport` | South Korea Passport | South Korea | 35 × 45 mm | 413 × 531 px | 500 KB | White background | `#FFFFFF` |
| 17 | `saudi-visa` | Saudi Arabia Visa | Saudi Arabia | 2 × 2 in | 600 × 600 px | 300 KB | White background | `#FFFFFF` |
| 18 | `new-zealand-passport` | New Zealand Passport | New Zealand | 35 × 45 mm | 413 × 531 px | 500 KB | Plain light background | `#F3F4F6` |
| 19 | `brazil-visa` | Brazil Visa / Passport | Brazil | 50 × 70 mm | 591 × 827 px | 500 KB | White background | `#FFFFFF` |
| 20 | `standard-id` | Driving License / National ID | Global | 35 × 45 mm | 413 × 531 px | 300 KB | Plain light background | `#F3F4F6` |
