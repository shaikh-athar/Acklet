// client/apps/tool-compiler/tests/preview-db-e2e.mjs
// Real-browser Playwright E2E for Express, Flask, FastAPI, Spring Boot, PostgreSQL, MySQL, MongoDB.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../node_modules/playwright/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const SHOT_ROOT = path.join(ROOT, 'test-results/screenshots');
const APP_URL = process.env.COMPILER_URL || 'http://tools.localhost:4202/compiler';
const EXEC_PATH = '/Users/ayaz/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';

const TARGETS = [
  { id: 'express', name: 'Express', search: 'express', type: 'preview', heading: 'Express Server Ready' },
  { id: 'flask', name: 'Flask', search: 'flask', type: 'preview', heading: 'Flask Server Ready' },
  { id: 'fastapi', name: 'FastAPI', search: 'fastapi', type: 'preview', heading: 'FastAPI Server Ready' },
  { id: 'springboot', name: 'Spring Boot', search: 'spring', type: 'preview', heading: 'Spring Boot Ready', captureBuildProgress: true },
  { id: 'postgresql', name: 'PostgreSQL', search: 'postgresql', type: 'db' },
  { id: 'mysql', name: 'MySQL', search: 'mysql', type: 'db' },
  { id: 'mongodb', name: 'MongoDB', search: 'mongodb', type: 'db' },
];

async function pickFromModal(page, target) {
  const moreBtn = page.locator('button[aria-label*="More languages"], button[aria-label*="language picker"]').first();
  await moreBtn.click();
  await page.waitForSelector('.tc-lp-tile', { timeout: 10000 });
  const search = page.locator('input[placeholder*="Search languages"]').first();
  await search.fill(target.search);
  await page.waitForTimeout(250);
  const escaped = target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tile = page.locator('.tc-lp-tile').filter({
    has: page.locator('.tc-lp-tile-name', { hasText: new RegExp(`^\\s*${escaped}\\s*$`, 'i') })
  }).first();
  await tile.waitFor({ state: 'visible', timeout: 8000 });
  const disabled = await tile.isDisabled();
  if (disabled) throw new Error(`Tile for ${target.name} is still disabled/Coming soon!`);
  await tile.click();
  await page.waitForTimeout(300);
  const replaceBtn = page.locator('button').filter({ hasText: /Replace file|Replace|Continue|Switch/i }).first();
  if (await replaceBtn.isVisible().catch(() => false)) {
    await replaceBtn.click();
    await page.waitForTimeout(300);
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: EXEC_PATH });
  const results = [];
  let passed = 0;
  let failed = 0;

  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    for (const target of TARGETS) {
      const t0 = Date.now();
      const shotDir = path.join(SHOT_ROOT, target.id);
      await fs.mkdir(shotDir, { recursive: true });
      try {
        await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
        await page.evaluate(() => localStorage.clear());
        await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
        await page.waitForSelector('.monaco-editor', { timeout: 25000 });
        await page.waitForTimeout(350);

        await pickFromModal(page, target);
        await page.locator('.tc-btn-run').click();
        await page.mouse.move(720, 40);

        if (target.captureBuildProgress) {
          await page.waitForSelector('.tc-running-stage', { timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(350);
          await page.screenshot({ path: path.join(shotDir, 'build-progress.png') });
          console.log(`SAVED [${target.id}] build-progress.png`);
        }

        await page.waitForFunction(
          () => !document.querySelector('.tc-running-stage') && !document.querySelector('.tc-btn-cancel'),
          { timeout: target.id === 'springboot' ? 125000 : 65000 }
        );
        await page.waitForTimeout(800);

        if (target.type === 'preview') {
          const iframe = page.locator('.tc-output-body iframe');
          await iframe.waitFor({ state: 'visible', timeout: 10000 });
          const sandboxAttr = await iframe.getAttribute('sandbox');
          if (!sandboxAttr || sandboxAttr.includes('allow-same-origin')) {
            throw new Error(`Unsafe iframe sandbox attr: ${sandboxAttr}`);
          }
          const h1 = await page.frameLocator('.tc-output-body iframe').locator('h1').textContent({ timeout: 10000 });
          if (!h1 || !h1.includes(target.heading)) {
            throw new Error(`Preview heading mismatch: got ${h1}`);
          }
          // Click /api/hello button inside iframe!
          await page.frameLocator('.tc-output-body iframe').locator('button').click({ timeout: 8000 });
          await page.waitForTimeout(600);
          const apiOut = await page.frameLocator('.tc-output-body iframe').locator('#out').textContent({ timeout: 8000 });
          if (!apiOut || !apiOut.includes('hello')) {
            throw new Error(`/api/hello inside preview iframe failed: got ${apiOut}`);
          }
          await page.screenshot({ path: path.join(shotDir, 'preview.png') });
          // Click Stop cleanly so no lingering container remains
          await page.locator('button[aria-label="Stop preview server"]').click();
          await page.waitForTimeout(300);
        } else {
          const tableText = await page.locator('.tc-simple-tables').innerText({ timeout: 10000 });
          if (!tableText.includes('Aarav') || !tableText.includes('Maya') || !tableText.includes('Zain')) {
            throw new Error(`DB table missing seeded rows: ${tableText}`);
          }
          await page.screenshot({ path: path.join(shotDir, 'db-result.png') });
          // Verify Reset DB button works
          await page.locator('button[aria-label="Reset database to seed data"]').click();
          await page.waitForTimeout(1000);
          await page.waitForFunction(
            () => !document.querySelector('.tc-running-stage') && !document.querySelector('.tc-btn-cancel'),
            { timeout: 65000 }
          );
          const resetText = await page.locator('.tc-simple-tables').innerText({ timeout: 10000 });
          if (!resetText.includes('Aarav')) throw new Error('Seed row missing after Reset DB');
        }

        const ms = Date.now() - t0;
        passed += 1;
        results.push({ target: target.id, status: 'PASS', ms });
        console.log(`PASS  [${target.id}] UI E2E (${ms}ms)`);
      } catch (err) {
        const ms = Date.now() - t0;
        failed += 1;
        results.push({ target: target.id, status: 'FAIL', ms, error: err.message });
        console.error(`FAIL  [${target.id}] UI E2E (${ms}ms): ${err.message}`);
        await page.screenshot({ path: path.join(shotDir, 'failure.png') }).catch(() => {});
      }
    }

    await ctx.close();
  } finally {
    await browser.close();
  }

  console.log(`\nPREVIEW & DB UI E2E: ${passed} PASS, ${failed} FAIL`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
