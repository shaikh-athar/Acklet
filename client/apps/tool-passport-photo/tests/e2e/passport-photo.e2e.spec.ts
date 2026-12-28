import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const TESTS_DIR = path.resolve(__dirname, '..');
const FIXTURES_DIR = path.join(TESTS_DIR, 'fixtures');
const RESULTS_DIR = path.join(__dirname, '.results');
const SCREENSHOTS_DIR = path.join(RESULTS_DIR, 'screenshots');
const LOGS_DIR = path.join(RESULTS_DIR, 'logs');
const DOWNLOADS_DIR = path.join(RESULTS_DIR, 'downloads');
const PYTHON_BIN = path.join(TESTS_DIR, '.venv', 'bin', 'python');
const VERIFY_SCRIPT = path.join(TESTS_DIR, 'verify_output.py');

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(LOGS_DIR, { recursive: true });
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

interface ConsoleEntry {
  type: string;
  text: string;
  location?: string;
}

interface PresetOracle {
  id: string;
  label: string;
  width: number;
  height: number;
  unit: 'mm' | 'cm' | 'in' | 'px';
  dpi: number;
  maxKb: number;
  backgroundLabel: string;
}

// Independent oracle specification of all 34 built-in presets
const PRESET_ORACLES: PresetOracle[] = [
  { id: 'india-passport', label: 'India Passport', width: 35, height: 35, unit: 'mm', dpi: 300, maxKb: 200, backgroundLabel: 'White background' },
  { id: 'india-oci-visa', label: 'India OCI / e-Visa', width: 2, height: 2, unit: 'in', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'india-pan-form', label: 'India PAN Card Photo', width: 25, height: 35, unit: 'mm', dpi: 300, maxKb: 50, backgroundLabel: 'White background' },
  { id: 'india-upsc-ssc', label: 'India UPSC / SSC / NEET / JEE', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 50, backgroundLabel: 'White background' },
  { id: 'india-stamp', label: 'India Stamp Size Photo', width: 20, height: 25, unit: 'mm', dpi: 300, maxKb: 100, backgroundLabel: 'White background' },
  { id: 'india-signature', label: 'India Form Signature Strip', width: 50, height: 20, unit: 'mm', dpi: 300, maxKb: 30, backgroundLabel: 'White background' },
  { id: 'us-passport', label: 'US Passport / Visa', width: 2, height: 2, unit: 'in', dpi: 300, maxKb: 240, backgroundLabel: 'White background' },
  { id: 'us-dv-lottery', label: 'US Green Card (DV Lottery)', width: 600, height: 600, unit: 'px', dpi: 300, maxKb: 240, backgroundLabel: 'White background' },
  { id: 'uk-passport', label: 'UK Passport', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'schengen-visa', label: 'Schengen Visa', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'canada-passport', label: 'Canada Passport', width: 50, height: 70, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'australia-passport', label: 'Australia Passport', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'uae-visa', label: 'UAE / Dubai Visa', width: 43, height: 55, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'singapore-passport', label: 'Singapore Passport / ICA', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'malaysia-passport', label: 'Malaysia Passport', width: 35, height: 50, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'indonesia-passport', label: 'Indonesia Passport / KTP', width: 30, height: 40, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'vietnam-visa', label: 'Vietnam / Thailand Visa', width: 40, height: 60, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'philippines-passport', label: 'Philippines Passport / PRC', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'hong-kong-passport', label: 'Hong Kong Passport / ID', width: 40, height: 50, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'china-visa', label: 'China Passport / Visa', width: 33, height: 48, unit: 'mm', dpi: 300, maxKb: 240, backgroundLabel: 'White background' },
  { id: 'japan-passport', label: 'Japan Passport / Visa', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'germany-passport', label: 'Germany Passport / ID', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'france-passport', label: 'France Passport / ID', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'ireland-passport', label: 'Ireland Passport / Visa', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'south-korea-passport', label: 'South Korea Passport', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'saudi-visa', label: 'Saudi Arabia Visa', width: 2, height: 2, unit: 'in', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'turkey-biometric', label: 'Turkey Biometric / ID', width: 50, height: 60, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'pakistan-cnic-passport', label: 'Pakistan Passport / CNIC', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 200, backgroundLabel: 'White background' },
  { id: 'bangladesh-passport', label: 'Bangladesh e-Passport / NID', width: 40, height: 50, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'new-zealand-passport', label: 'New Zealand Passport', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'Plain light background' },
  { id: 'brazil-visa', label: 'Brazil Visa / Passport', width: 50, height: 70, unit: 'mm', dpi: 300, maxKb: 500, backgroundLabel: 'White background' },
  { id: 'nigeria-passport', label: 'Nigeria e-Passport / NIN', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'south-africa-passport', label: 'South Africa Passport / ID', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'White background' },
  { id: 'standard-id', label: 'Driving License / National ID', width: 35, height: 45, unit: 'mm', dpi: 300, maxKb: 300, backgroundLabel: 'Plain light background' }
];

function independentUnitToPixels(value: number, unit: 'mm' | 'cm' | 'in' | 'px', dpi: number): number {
  let raw: number;
  if (unit === 'px') raw = value;
  else if (unit === 'in') raw = value * dpi;
  else if (unit === 'mm') raw = (value / 25.4) * dpi;
  else raw = (value / 2.54) * dpi;
  return Math.max(50, Math.min(6000, Math.max(1, Math.round(raw))));
}

function sanitizeSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

async function attachMetrics(testInfo: TestInfo, payload: Record<string, unknown>): Promise<void> {
  await testInfo.attach('e2e-metrics', {
    body: Buffer.from(JSON.stringify(payload, null, 2)),
    contentType: 'application/json'
  });
}

async function uploadViaFileInput(page: Page, fixtureName: string): Promise<void> {
  const filePath = path.join(FIXTURES_DIR, fixtureName);
  await page.locator('input[type="file"]').setInputFiles(filePath);
}

async function waitForEditorPreviewReady(page: Page): Promise<void> {
  await expect(page.locator('.pp-grid')).toBeVisible();
  await expect(page.locator('.crop-source-canvas')).toBeVisible();
  const nextBtn = page.locator('button.pp-cta-download');
  await expect(nextBtn).toBeEnabled({ timeout: 15_000 });
  const previewImg = page.locator('.pp-actual-preview-img');
  await expect(previewImg).toBeVisible();
  await expect.poll(async () => {
    return previewImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0 && el.src.startsWith('blob:'));
  }, { timeout: 15_000 }).toBe(true);
}

// Track console logs and unhandled pageerrors per test
const testLogs = new WeakMap<Page, { consoleAll: ConsoleEntry[]; consoleErrors: ConsoleEntry[]; pageErrors: string[] }>();

test.beforeEach(async ({ page }) => {
  const state = {
    consoleAll: [] as ConsoleEntry[],
    consoleErrors: [] as ConsoleEntry[],
    pageErrors: [] as string[]
  };
  testLogs.set(page, state);

  page.on('console', msg => {
    const loc = msg.location();
    const entry: ConsoleEntry = {
      type: msg.type(),
      text: msg.text(),
      location: loc?.url ? `${loc.url}:${loc.lineNumber}` : undefined
    };
    state.consoleAll.push(entry);
    if (msg.type() === 'error') {
      state.consoleErrors.push(entry);
    }
  });

  page.on('pageerror', err => {
    state.pageErrors.push(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
  });
});

test.afterEach(async ({ page }, testInfo) => {
  const state = testLogs.get(page);
  if (!state) return;

  await testInfo.attach('console-errors', {
    body: Buffer.from(JSON.stringify({
      consoleErrors: state.consoleErrors,
      pageErrors: state.pageErrors
    }, null, 2)),
    contentType: 'application/json'
  });

  const hasRuntimeErrors = state.consoleErrors.length > 0 || state.pageErrors.length > 0;
  const failed = testInfo.status !== testInfo.expectedStatus || hasRuntimeErrors;

  if (failed) {
    const slug = `${testInfo.project.name}-${sanitizeSlug(testInfo.title)}`;
    const logFile = path.join(LOGS_DIR, `${slug}.console.json`);
    fs.writeFileSync(logFile, JSON.stringify({
      title: testInfo.title,
      project: testInfo.project.name,
      consoleAll: state.consoleAll,
      consoleErrors: state.consoleErrors,
      pageErrors: state.pageErrors
    }, null, 2));

    const shotFile = path.join(SCREENSHOTS_DIR, `${slug}.png`);
    try {
      await page.screenshot({ path: shotFile, fullPage: true });
      await testInfo.attach('failure-screenshot', { path: shotFile, contentType: 'image/png' });
    } catch {
      // page may already be closed
    }
  }

  expect(state.consoleErrors, 'Browser console.error entries').toEqual([]);
  expect(state.pageErrors, 'Unhandled pageerror exceptions').toEqual([]);
});

test.describe('Layer C: E2E User Flows', () => {
  test('(1) Upload by file input and drag-and-drop -> preview appears', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();

    // 1a. Upload via file input
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);
    await expect(page.locator('.pp-file-name')).toContainText('size-800x600.jpg');

    // Return to landing via Start Over (Next -> Start Over) to test drag-and-drop cleanly
    await page.locator('button.pp-cta-download').click();
    await expect(page.locator('.pp-downloaded-page')).toBeVisible();
    await page.locator('button:has-text("Start Over")').click();
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();

    // 1b. Upload via drag-and-drop onto landing dropzone
    const bytes = Array.from(fs.readFileSync(path.join(FIXTURES_DIR, 'color-rgb.jpg')));
    const dataTransfer = await page.evaluateHandle(
      ({ fileBytes, fileName, mimeType }) => {
        const dt = new DataTransfer();
        const file = new File([new Uint8Array(fileBytes)], fileName, { type: mimeType });
        dt.items.add(file);
        return dt;
      },
      { fileBytes: bytes, fileName: 'color-rgb.jpg', mimeType: 'image/jpeg' }
    );

    await page.dispatchEvent('.pp-landing-root', 'dragover', { dataTransfer });
    await page.dispatchEvent('.pp-landing-root', 'drop', { dataTransfer });

    await waitForEditorPreviewReady(page);
    await expect(page.locator('.pp-file-name')).toContainText('color-rgb.jpg');
  });

  test('(2) Select each of 20 presets -> crop box aspect ratio & requirements line update accurately', async ({ page }) => {
    await page.goto('/');
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    for (const preset of PRESET_ORACLES) {
      const radioBtn = page.locator('.pp-preset-list button[role="radio"]').filter({
        has: page.locator('.pp-preset-name', { hasText: preset.label })
      }).first();

      await radioBtn.scrollIntoViewIfNeeded();
      await radioBtn.click();
      await expect(radioBtn).toHaveAttribute('aria-checked', 'true');

      const expectedReq = `${preset.label} · ${preset.backgroundLabel} · Under ${preset.maxKb} KB`;
      await expect(page.locator('.pp-req-line')).toHaveText(expectedReq);

      const expectedW = independentUnitToPixels(preset.width, preset.unit, preset.dpi);
      const expectedH = independentUnitToPixels(preset.height, preset.unit, preset.dpi);
      const expectedRatio = expectedW / expectedH;

      await expect.poll(async () => {
        const box = await page.locator('.crop-box').boundingBox();
        if (!box || box.height <= 0) return 999;
        return Math.abs(box.width / box.height - expectedRatio);
      }, { timeout: 5_000 }).toBeLessThan(0.025);
    }
  });

  test('(3) Zoom, rotate, reset -> transform state changes and reset restores defaults', async ({ page }) => {
    await page.goto('/');
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    const canvas = page.locator('.crop-source-canvas');
    const zoomReadout = page.locator('.pp-zoom-readout');
    const cropBox = page.locator('.crop-box');

    // Initial state: 800x600, default zoom (~1.1x due to 88% inscribed crop)
    expect(await canvas.getAttribute('width')).toBe('800');
    expect(await canvas.getAttribute('height')).toBe('600');
    const initialZoomText = (await zoomReadout.innerText()).trim();
    const initialZoomVal = parseFloat(initialZoomText.replace('×', ''));
    expect(initialZoomVal).toBeGreaterThanOrEqual(1.0);
    expect(initialZoomVal).toBeLessThanOrEqual(1.2);
    const initialCropBox = await cropBox.boundingBox();
    expect(initialCropBox).not.toBeNull();

    // Zoom in twice
    await page.locator('button[aria-label="Zoom in"]').click();
    await page.locator('button[aria-label="Zoom in"]').click();
    await expect.poll(async () => parseFloat((await zoomReadout.innerText()).replace('×', ''))).toBeGreaterThan(initialZoomVal + 0.15);
    const zoomedInVal = parseFloat((await zoomReadout.innerText()).replace('×', ''));
    const zoomedInBox = await cropBox.boundingBox();
    expect(zoomedInBox!.width).toBeLessThan(initialCropBox!.width);

    // Zoom out once
    await page.locator('button[aria-label="Zoom out"]').click();
    await expect.poll(async () => parseFloat((await zoomReadout.innerText()).replace('×', ''))).toBeLessThan(zoomedInVal);

    // Rotate right 90 degrees -> 800x600 becomes 600x800
    await page.locator('button[aria-label="Rotate right 90 degrees"]').click();
    await expect.poll(async () => {
      return {
        w: await canvas.getAttribute('width'),
        h: await canvas.getAttribute('height')
      };
    }).toEqual({ w: '600', h: '800' });

    // Reset -> restores 800x600 and initial zoom and default crop dimensions
    await page.locator('button[aria-label="Reset crop and rotation"]').click();
    await expect.poll(async () => {
      return {
        w: await canvas.getAttribute('width'),
        h: await canvas.getAttribute('height')
      };
    }).toEqual({ w: '800', h: '600' });
    await expect(zoomReadout).toHaveText(initialZoomText);
    const resetBox = await cropBox.boundingBox();
    expect(Math.abs(resetBox!.width - initialCropBox!.width)).toBeLessThan(2);
    expect(Math.abs(resetBox!.height - initialCropBox!.height)).toBeLessThan(2);
  });

  test('(4) Keyboard navigation -> Tab reaches controls, arrow keys move crop box, +/- zoom, visible focus ring present', async ({ page }, testInfo) => {
    await page.goto('/');
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    const visitedControls: string[] = [];
    let reachedCropBox = false;
    let cropFocusRingValid = false;
    let otherControlFocusRingValid = false;
    let buttonsVisitedViaTab = 0;

    // Tab through editor controls
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press('Tab');
      const activeInfo = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return null;
        const style = window.getComputedStyle(el);
        const hasOutline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
        const hasShadow = style.boxShadow !== 'none' && style.boxShadow !== '';
        const wrap = el.closest('.pp-search-wrap') as HTMLElement | null;
        const wrapShadow = wrap ? window.getComputedStyle(wrap).boxShadow : 'none';
        const hasWrapFocus = wrapShadow !== 'none' && wrapShadow !== '';
        return {
          tag: el.tagName.toLowerCase(),
          className: typeof el.className === 'string' ? el.className : '',
          ariaLabel: el.getAttribute('aria-label') || '',
          id: el.id || '',
          hasVisibleFocus: hasOutline || hasShadow || hasWrapFocus
        };
      });
      if (!activeInfo) continue;
      visitedControls.push(`${activeInfo.tag}#${activeInfo.id}.${activeInfo.className.split(' ')[0]}`);

      if (activeInfo.tag === 'button') buttonsVisitedViaTab++;
      if (!activeInfo.className.includes('crop-box') && (activeInfo.tag === 'button' || activeInfo.tag === 'input' || activeInfo.tag === 'select')) {
        if (activeInfo.hasVisibleFocus) otherControlFocusRingValid = true;
      }

      if (activeInfo.className.includes('crop-box')) {
        reachedCropBox = true;
        cropFocusRingValid = activeInfo.hasVisibleFocus;
        break;
      }
    }

    await attachMetrics(testInfo, {
      keyboardNav: {
        visitedControlsCount: visitedControls.length,
        buttonsVisitedViaTab,
        reachedCropBox,
        cropFocusRingValid,
        otherControlFocusRingValid
      }
    });

    expect(reachedCropBox, `Tab should reach .crop-box; visited: ${visitedControls.join(', ')}`).toBe(true);
    expect(cropFocusRingValid, '.crop-box should have visible focus ring on keyboard Tab').toBe(true);
    expect(otherControlFocusRingValid, 'Controls reached via Tab should have visible focus ring').toBe(true);

    // Zoom in with '+' so crop box has room to move both horizontally and vertically
    const zoomReadout = page.locator('.pp-zoom-readout');
    const initialZoom = parseFloat((await zoomReadout.innerText()).replace('×', ''));
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    await expect.poll(async () => parseFloat((await zoomReadout.innerText()).replace('×', ''))).toBeGreaterThan(initialZoom + 0.15);
    const zoomedVal = parseFloat((await zoomReadout.innerText()).replace('×', ''));

    const cropBox = page.locator('.crop-box');
    const beforeMove = await cropBox.boundingBox();
    expect(beforeMove).not.toBeNull();

    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => {
      const box = await cropBox.boundingBox();
      return box ? box.x > beforeMove!.x : false;
    }).toBe(true);

    const afterX = await cropBox.boundingBox();
    expect(afterX).not.toBeNull();

    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => {
      const box = await cropBox.boundingBox();
      return box ? box.y > afterX!.y : false;
    }).toBe(true);

    // Zoom out with '-'
    await page.keyboard.press('-');
    await expect.poll(async () => parseFloat((await zoomReadout.innerText()).replace('×', ''))).toBeLessThan(zoomedVal);
  });

  test('(5) Download -> Next -> Output page -> Download -> verify_output.py oracle', async ({ page }, testInfo) => {
    await page.goto('/');
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    // Select India Passport explicitly and wait for render
    const indiaBtn = page.locator('.pp-preset-list button[role="radio"]').filter({
      has: page.locator('.pp-preset-name', { hasText: 'India Passport' })
    }).first();
    await indiaBtn.click();
    await waitForEditorPreviewReady(page);

    // Navigate to Output page
    await page.locator('button.pp-cta-download').click();
    await expect(page.locator('.pp-downloaded-page')).toBeVisible();
    await expect(page.locator('.pp-downloaded-title')).toHaveText('Your photo is ready');

    // Click Download and capture file
    const downloadBtn = page.locator('.pp-downloaded-actions button:has-text("Download")');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      downloadBtn.click()
    ]);

    const savedFile = path.join(DOWNLOADS_DIR, `${testInfo.project.name}-${download.suggestedFilename()}`);
    await download.saveAs(savedFile);
    expect(fs.existsSync(savedFile)).toBe(true);
    expect(fs.statSync(savedFile).size).toBeGreaterThan(0);

    // Run @oracle's Python verifier
    let rawJson = '';
    let exitCode = 0;
    try {
      rawJson = execFileSync(
        PYTHON_BIN,
        [VERIFY_SCRIPT, savedFile, '--preset', 'india-passport', '--json'],
        { encoding: 'utf8' }
      );
    } catch (err: any) {
      exitCode = err?.status ?? 1;
      rawJson = err?.stdout?.toString?.() || '';
    }

    const oracleResult = rawJson ? JSON.parse(rawJson) : { passed: false, error: 'No JSON output from verify_output.py' };
    await attachMetrics(testInfo, {
      oracleVerification: {
        preset: 'india-passport',
        savedFile,
        exitCode,
        result: oracleResult
      }
    });

    expect(exitCode).toBe(0);
    expect(oracleResult.passed).toBe(true);
  });

  test('(6) Unsupported file upload -> shows error and app stays usable', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();

    await uploadViaFileInput(page, 'invalid-unsupported.txt');
    const alert = page.locator('.pp-alert-error[role="alert"]');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/valid|JPG|PNG|unsupported/i);

    // Dismiss error and confirm app remains usable by uploading a valid photo
    await page.locator('button[aria-label="Dismiss error"]').click();
    await expect(alert).toBeHidden();

    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);
    await expect(page.locator('.pp-file-name')).toContainText('size-800x600.jpg');
  });

  test('(7) Start over -> clears image and returns cleanly', async ({ page }) => {
    await page.goto('/');
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    await page.locator('button.pp-cta-download').click();
    await expect(page.locator('.pp-downloaded-page')).toBeVisible();

    await page.locator('button:has-text("Start Over")').click();
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();
    await expect(page.locator('.pp-grid')).toHaveCount(0);
    await expect(page.locator('.pp-downloaded-page')).toHaveCount(0);

    const inputValue = await page.locator('input[type="file"]').inputValue();
    expect(inputValue).toBe('');

    // Verify re-uploading works cleanly after Start Over
    await uploadViaFileInput(page, 'color-rgb.jpg');
    await waitForEditorPreviewReady(page);
    await expect(page.locator('.pp-file-name')).toContainText('color-rgb.jpg');
  });

  test('(8) Custom preset -> enter values, switch units (mm/cm/in/px), verify px conversion matches spec', async ({ page }) => {
    await page.goto('/');
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    await page.locator('.pp-custom-trigger').click();
    await expect(page.locator('#pp-custom-editor')).toHaveClass(/is-open/);

    const widthInput = page.locator('#custom-width');
    const heightInput = page.locator('#custom-height');
    const unitSelect = page.locator('#custom-unit');
    const helperText = page.locator('.pp-custom-box .pp-helper-text');

    const cases: Array<{ w: number; h: number; unit: 'mm' | 'cm' | 'in' | 'px'; dpi: number }> = [
      { w: 35, h: 45, unit: 'mm', dpi: 300 },
      { w: 4, h: 6, unit: 'cm', dpi: 300 },
      { w: 2, h: 2.5, unit: 'in', dpi: 300 },
      { w: 450, h: 600, unit: 'px', dpi: 300 }
    ];

    for (const c of cases) {
      await unitSelect.selectOption(c.unit);
      await widthInput.fill(String(c.w));
      await heightInput.fill(String(c.h));

      const expectedW = independentUnitToPixels(c.w, c.unit, c.dpi);
      const expectedH = independentUnitToPixels(c.h, c.unit, c.dpi);
      await expect(helperText).toContainText(`Resizes to ${expectedW} × ${expectedH} px`);

      const expectedRatio = expectedW / expectedH;
      await expect.poll(async () => {
        const box = await page.locator('.crop-box').boundingBox();
        if (!box || box.height <= 0) return 999;
        return Math.abs(box.width / box.height - expectedRatio);
      }, { timeout: 5_000 }).toBeLessThan(0.025);
    }
  });

  test('(9) Mobile layout (375x667) -> preview sits above controls, zero horizontal overflow, 44x44px touch target audit', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();

    const landingOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));

    const auditTouchTargets = async (screenName: string) => {
      return page.evaluate((screen) => {
        const els = Array.from(
          document.querySelectorAll('button, a[href], input:not(.sr-only), select, [role="button"], [role="radio"], [role="menuitem"]')
        ) as HTMLElement[];
        const failures: Array<{
          screen: string;
          tag: string;
          label: string;
          className: string;
          width: number;
          height: number;
        }> = [];
        let totalChecked = 0;

        for (const el of els) {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
          if (el.closest('[aria-hidden="true"]') || el.closest('[inert]')) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;

          totalChecked++;
          if (rect.width < 43.5 || rect.height < 43.5) {
            const label =
              el.getAttribute('aria-label') ||
              el.innerText?.trim().replace(/\s+/g, ' ') ||
              el.id ||
              el.tagName;
            failures.push({
              screen,
              tag: el.tagName.toLowerCase(),
              label,
              className: typeof el.className === 'string' ? el.className : '',
              width: Math.round(rect.width * 10) / 10,
              height: Math.round(rect.height * 10) / 10
            });
          }
        }
        return { totalChecked, failures };
      }, screenName);
    };

    const landingTargets = await auditTouchTargets('landing');

    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);

    const taskOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));

    const centerBox = await page.locator('.pp-panel-center').boundingBox();
    const leftBox = await page.locator('.pp-panel-left').boundingBox();
    const rightBox = await page.locator('.pp-panel-right').boundingBox();
    const taskTargets = await auditTouchTargets('task');

    await page.locator('button.pp-cta-download').click();
    await expect(page.locator('.pp-downloaded-page')).toBeVisible();
    const outputOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    const outputTargets = await auditTouchTargets('output');

    const allTargetFailures = [
      ...landingTargets.failures,
      ...taskTargets.failures,
      ...outputTargets.failures
    ];

    await attachMetrics(testInfo, {
      mobileLayout: {
        viewport: { width: 375, height: 667 },
        overflow: { landing: landingOverflow, task: taskOverflow, output: outputOverflow },
        panelTopY: {
          centerPreview: centerBox?.y ?? null,
          leftControls: leftBox?.y ?? null,
          rightOutput: rightBox?.y ?? null
        },
        touchTargetsChecked:
          landingTargets.totalChecked + taskTargets.totalChecked + outputTargets.totalChecked,
        touchTargetFailureCount: allTargetFailures.length,
        touchTargetFailures: allTargetFailures
      }
    });

    expect(landingOverflow.scrollWidth, 'Landing mobile horizontal overflow').toBeLessThanOrEqual(landingOverflow.clientWidth);
    expect(taskOverflow.scrollWidth, 'Task mobile horizontal overflow').toBeLessThanOrEqual(taskOverflow.clientWidth);
    expect(outputOverflow.scrollWidth, 'Output mobile horizontal overflow').toBeLessThanOrEqual(outputOverflow.clientWidth);

    expect(centerBox).not.toBeNull();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(centerBox!.y).toBeLessThan(leftBox!.y);
    expect(centerBox!.y).toBeLessThan(rightBox!.y);

    expect(
      allTargetFailures,
      `Mobile controls below 44x44px touch target: ${JSON.stringify(allTargetFailures)}`
    ).toEqual([]);
  });
});

test.describe('Layer D: Accessibility (axe-core & Accessible Names)', () => {
  test('WCAG AA axe-core scan & accessible name check across landing, task, and output states', async ({ page }, testInfo) => {
    const checkAccessibleNames = async (stateLabel: string) => {
      return page.evaluate((state) => {
        const interactive = Array.from(
          document.querySelectorAll('button, [role="button"], [role="radio"], [role="menuitem"], img, canvas[role="img"]')
        ) as HTMLElement[];
        const missing: Array<{ state: string; tag: string; className: string; html: string }> = [];
        for (const el of interactive) {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
          if (el.closest('[aria-hidden="true"]') || el.closest('[inert]')) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;

          let name = '';
          if (el.tagName.toLowerCase() === 'img') {
            name = (el as HTMLImageElement).alt?.trim() || el.getAttribute('aria-label')?.trim() || '';
          } else {
            const ariaLabel = el.getAttribute('aria-label')?.trim() || '';
            const labelledBy = el.getAttribute('aria-labelledby')?.trim() || '';
            const text = el.innerText?.trim() || '';
            const title = el.getAttribute('title')?.trim() || '';
            name = ariaLabel || labelledBy || text || title;
          }

          if (!name) {
            missing.push({
              state,
              tag: el.tagName.toLowerCase(),
              className: typeof el.className === 'string' ? el.className : '',
              html: el.outerHTML.slice(0, 180)
            });
          }
        }
        return missing;
      }, stateLabel);
    };

    const summarizeAxe = (res: Awaited<ReturnType<AxeBuilder['analyze']>>) =>
      res.violations.map(v => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        help: v.help,
        nodes: v.nodes.map(n => ({
          target: n.target,
          html: n.html.slice(0, 200),
          failureSummary: n.failureSummary
        }))
      }));

    // 1. Landing state
    await page.goto('/');
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();
    const landingAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const landingMissingNames = await checkAccessibleNames('landing');

    // 2. Post-upload Task state
    await uploadViaFileInput(page, 'size-800x600.jpg');
    await waitForEditorPreviewReady(page);
    const taskAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const taskMissingNames = await checkAccessibleNames('task');

    // 3. Output state
    await page.locator('button.pp-cta-download').click();
    await expect(page.locator('.pp-downloaded-page')).toBeVisible();
    const outputAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const outputMissingNames = await checkAccessibleNames('output');

    const landingViolations = summarizeAxe(landingAxe);
    const taskViolations = summarizeAxe(taskAxe);
    const outputViolations = summarizeAxe(outputAxe);
    const missingNames = [...landingMissingNames, ...taskMissingNames, ...outputMissingNames];

    await attachMetrics(testInfo, {
      a11y: {
        landingViolationCount: landingViolations.length,
        taskViolationCount: taskViolations.length,
        outputViolationCount: outputViolations.length,
        missingAccessibleNamesCount: missingNames.length,
        landingViolations,
        taskViolations,
        outputViolations,
        missingNames
      }
    });

    expect(missingNames, 'Interactive buttons/images missing accessible names').toEqual([]);
    expect(landingViolations, 'Landing WCAG AA axe violations').toEqual([]);
    expect(taskViolations, 'Task editor WCAG AA axe violations').toEqual([]);
    expect(outputViolations, 'Output page WCAG AA axe violations').toEqual([]);
  });
});

test.describe('Layer E: Performance & Memory Leak Guard', () => {
  test('12 MP fixture processing < 3000ms and 20 sequential uploads leak zero blob URLs', async ({ page }, testInfo) => {
    // Instrument URL.createObjectURL / URL.revokeObjectURL before app loads
    await page.addInitScript(() => {
      const created: string[] = [];
      const revoked: string[] = [];
      const active = new Set<string>();
      const origCreate = URL.createObjectURL.bind(URL);
      const origRevoke = URL.revokeObjectURL.bind(URL);

      (window as any).__blobTracker = {
        getStats: () => ({
          createdCount: created.length,
          revokedCount: revoked.length,
          activeCount: active.size,
          activeUrls: Array.from(active)
        })
      };

      URL.createObjectURL = (obj: Blob | MediaSource) => {
        const url = origCreate(obj);
        created.push(url);
        active.add(url);
        return url;
      };

      URL.revokeObjectURL = (url: string) => {
        revoked.push(url);
        active.delete(url);
        return origRevoke(url);
      };
    });

    await page.goto('/');
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();

    // E1. 12 MP fixture processing time vs 3000ms threshold
    const t0 = Date.now();
    await uploadViaFileInput(page, 'perf-12mp-4000x3000.jpg');
    await waitForEditorPreviewReady(page);
    const processing12MpMs = Date.now() - t0;

    // E2. 20 sequential uploads
    for (let i = 0; i < 20; i++) {
      const fixture = i % 2 === 0 ? 'size-800x600.jpg' : 'color-rgb.jpg';
      await uploadViaFileInput(page, fixture);
      await waitForEditorPreviewReady(page);
    }

    const statsBeforeStartOver = await page.evaluate(() => (window as any).__blobTracker.getStats());

    // Navigate to Output page and Start Over -> should revoke all active blob URLs
    await page.locator('button.pp-cta-download').click();
    await expect(page.locator('.pp-downloaded-page')).toBeVisible();
    await page.locator('button:has-text("Start Over")').click();
    await expect(page.locator('app-passport-upload-landing')).toBeVisible();

    const statsAfterStartOver = await page.evaluate(() => (window as any).__blobTracker.getStats());

    await attachMetrics(testInfo, {
      performance: {
        processing12MpMs,
        thresholdMs: 3000,
        passed12MpThreshold: processing12MpMs < 3000,
        sequentialUploadsCount: 20,
        blobTrackerBeforeStartOver: statsBeforeStartOver,
        blobTrackerAfterStartOver: statsAfterStartOver
      }
    });

    expect(processing12MpMs, '12 MP photo processing time (ms)').toBeLessThan(3000);
    expect(statsBeforeStartOver.createdCount).toBeGreaterThanOrEqual(21);
    expect(statsBeforeStartOver.activeCount).toBeLessThanOrEqual(1);
    expect(statsAfterStartOver.activeCount).toBe(0);
  });
});
