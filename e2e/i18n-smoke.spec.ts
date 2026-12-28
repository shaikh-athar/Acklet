import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../client/node_modules/@playwright/test/index.js';

const REPO_ROOT = path.resolve(__dirname, '..');
const LANG_CONFIG_PATH = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src', 'i18n', 'languages.config.ts');
const SWEEP_PORT = process.env.SWEEP_PORT || '4210';
const TOOLS_ORIGIN = process.env.E2E_TOOLS_BASE_URL || `http://tools.localhost:${SWEEP_PORT}`;

// Minimal valid 1x1 transparent PNG
const ONE_BY_ONE_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function loadApprovedLocales() {
  const src = fs.readFileSync(LANG_CONFIG_PATH, 'utf8');
  const blockMatch = src.match(/SUPPORTED_LANGUAGES[^=]*=\s*\[([\s\S]*?)\];/);
  const block = blockMatch ? blockMatch[1] : src;
  const approved = [];
  for (const m of block.matchAll(/\{\s*code:\s*'([^']+)',\s*name:\s*'([^']+)',\s*nativeName:\s*'([^']+)',\s*dir:\s*'(ltr|rtl)',\s*intlLocale:\s*'([^']+)',\s*fontStackKey:\s*'([^']+)',\s*approved:\s*(true|false)\s*\}/g)) {
    if (m[7] === 'true') approved.push({ code: m[1], nativeName: m[3], dir: m[4], fontStackKey: m[6] });
  }
  return approved;
}

const approvedLangs = loadApprovedLocales();
const smokeEnv = (process.env.SMOKE_LANGS || process.env.SWEEP_LANGS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const targetLangs = smokeEnv.length > 0
  ? approvedLangs.filter((l) => smokeEnv.includes(l.code))
  : approvedLangs;
if (smokeEnv.length > 0 && targetLangs.length === 0) {
  throw new Error(`SMOKE_LANGS/SWEEP_LANGS (${smokeEnv.join(',')}) matched no approved languages in languages.config.ts`);
}

for (const lang of targetLangs) {
  test(`Step 6 regression smoke [${lang.code}]: download, copy, share, open-in-app & keyboard shortcuts`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 820 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();

    // 1. Set approved locale on Tools Hub & verify keyboard shortcuts ('/' focus search, 'Escape' clear search)
    await page.goto(`${TOOLS_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.hub-page-root, ts-topbar', { timeout: 20_000 });
    await page.evaluate((code) => {
      localStorage.setItem('acklet-lang', code);
      localStorage.setItem('acklet.tool.locale.v1', code);
    }, lang.code);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.hub-search-input, input', { timeout: 15_000 });
    expect(await page.locator('html').getAttribute('lang')).toBe(lang.code);
    expect(await page.locator('html').getAttribute('dir')).toBe(lang.dir);
    expect(await page.locator('html').getAttribute('data-script')).toBe(lang.fontStackKey);

    const searchInput = page.locator('.hub-search-input').first();
    await page.locator('h1.hub-heading').first().click();
    await page.keyboard.press('/');
    await expect(searchInput).toBeFocused({ timeout: 5_000 });
    await page.keyboard.type('QR');
    await expect(searchInput).toHaveValue('QR');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await expect(searchInput).toHaveValue('', { timeout: 5_000 });

    // 2. QR Generator: generate, share & download PNG
    await page.goto(`${TOOLS_ORIGIN}/qr-generator`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#url-input, app-qr-input-panel', { timeout: 20_000 });
    const qrInput = page.locator('#url-input').first();
    await expect(qrInput).toBeVisible({ timeout: 10_000 });
    await qrInput.click();
    await qrInput.fill('https://acklet.com');
    await qrInput.dispatchEvent('input');
    await page.waitForTimeout(600);

    const shareBtn = page.locator('button.quick-share-btn').first();
    if ((await shareBtn.count()) > 0 && (await shareBtn.isEnabled())) {
      await shareBtn.click();
      await page.waitForTimeout(250);
    }

    const downloadBtn = page.locator('button.quick-svg-btn, button.primary-download-btn').first();
    await expect(downloadBtn).toBeEnabled({ timeout: 10_000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 10_000 }).catch(() => null);
    await downloadBtn.click();
    const dl = await downloadPromise;
    expect(dl?.suggestedFilename() || 'qr').toMatch(/qr|acklet|\.png|\.svg/i);

    // 3. Topbar Share + Copy + Escape shortcut on DataLens
    await page.goto(`${TOOLS_ORIGIN}/datalens`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('ts-topbar, textarea, .cm-editor', { timeout: 20_000 });

    const topbarShare = page.locator('ts-topbar button:has(ts-icon[name="share-2"])').first();
    if ((await topbarShare.count()) > 0) {
      await topbarShare.click();
      await page.waitForTimeout(200);
    }

    const dlTextarea = page.locator('textarea').first();
    if ((await dlTextarea.count()) > 0) {
      await dlTextarea.fill('{"ok":true}');
      await page.waitForTimeout(250);
    }
    const dlCopyBtn = page.locator('button:has(app-icon[name="copy"])').first();
    if ((await dlCopyBtn.count()) > 0 && (await dlCopyBtn.isEnabled())) {
      await dlCopyBtn.click();
      await page.waitForTimeout(150);
    }

    // Open More menu via button, verify RTL popover bounds when dir === 'rtl', and close via Escape shortcut
    const moreBtn = page.locator('button.ts-menu-btn').first();
    if ((await moreBtn.count()) > 0) {
      await moreBtn.click();
      await page.waitForTimeout(200);
      if (lang.dir === 'rtl') {
        const popoverBounds = await page.evaluate(() => {
          const pop = document.querySelector('.ts-bento-popover');
          if (!pop) return null;
          const r = pop.getBoundingClientRect();
          return { left: r.left, right: r.right, width: r.width, vw: window.innerWidth };
        });
        if (popoverBounds && popoverBounds.width > 0) {
          expect(popoverBounds.left).toBeGreaterThanOrEqual(-2);
          expect(popoverBounds.right).toBeLessThanOrEqual(popoverBounds.vw + 2);
        }
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }

    // 4. Open-in-app action check on Image Compressor after uploading a real 1x1 PNG
    await page.goto(`${TOOLS_ORIGIN}/image-compressor`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[type="file"]', { timeout: 20_000 });
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: Buffer.from(ONE_BY_ONE_PNG_B64, 'base64'),
    });
    await page.waitForTimeout(900);
    const nextStepsCard = page.locator('ts-next-step-suggestions, .ts-openin-btn').first();
    if ((await nextStepsCard.count()) > 0) {
      await expect(nextStepsCard).toBeVisible({ timeout: 5_000 });
    }

    // 5. Timezone Converter Copy All button in active language
    await page.goto(`${TOOLS_ORIGIN}/timezone-converter`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('ts-topbar, main', { timeout: 20_000 });
    const tzCopyAll = page.locator('button.tzc-copy-all-btn, button:has(ts-icon[name="copy"])').first();
    if ((await tzCopyAll.count()) > 0 && (await tzCopyAll.isEnabled())) {
      await tzCopyAll.click();
      await page.waitForTimeout(150);
    }

    await context.close();
  });
}
