import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/ayaz/Acklet 3/client/node_modules/playwright');

const APP_URL = 'http://tools.localhost:4202/compiler';
const OUT_DIR = '/Users/ayaz/.gemini/antigravity/brain/45ca8600-2407-4f92-af77-cdb15f0a87c6/scratch/polish-verify';
const EXEC_PATH = '/Users/ayaz/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: EXEC_PATH });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.monaco-editor', { timeout: 25000 });
  await page.waitForTimeout(500);

  // 1. Output empty state: verify no Ctrl/Cmd+Enter inside .tc-empty-cta
  const ctaText = (await page.locator('.tc-empty-cta').innerText()).trim();
  console.log('Output Run button text:', JSON.stringify(ctaText));
  if (/Ctrl|Cmd|Enter/i.test(ctaText)) throw new Error('Shortcut still inside Output Run button');

  // 2. Verify sidebar has PostgreSQL + Spring Boot and NOT C++
  const railLabels = await page.locator('.tc-rail-btn:not(.tc-activity-btn)').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  console.log('Rail labels:', railLabels);

  // 3. Hide Output panel -> Run -> verify auto-opens and shows Hello, World!
  await page.locator('button[aria-label="Hide Output panel"]').click();
  await page.waitForTimeout(350);
  const collapsed = await page.locator('.tc-output-pane.is-collapsed').count();
  console.log('Output collapsed before Run:', collapsed);
  await page.locator('.tc-btn-run').click();
  await page.waitForFunction(() => !document.querySelector('.tc-output-pane.is-collapsed') && !document.querySelector('.tc-running-stage'), { timeout: 30000 });
  await page.waitForTimeout(350);
  console.log('Auto-opened output on Run: PASS');

  // 4. Open 3-dot menu, verify Contact us removed, open Packages modal
  await page.locator('button[aria-label="More options and settings"]').click();
  await page.waitForTimeout(250);
  const contactCount = await page.locator('[role="menuitem"]').filter({ hasText: /Contact us/i }).count();
  console.log('Contact us in menu:', contactCount);
  await page.locator('[role="menuitem"]').filter({ hasText: /^Packages$/i }).click();
  await page.waitForSelector('#tc-pkg-title', { timeout: 8000 });
  await page.waitForTimeout(300);
  const pkgInputs = await page.locator('.tc-modal-card input').count();
  console.log('Packages modal input count:', pkgInputs);
  await page.screenshot({ path: path.join(OUT_DIR, 'packages-modal.png') });
  await page.locator('button[aria-label="Close packages dialog"]').click();
  await page.waitForTimeout(250);

  // 5. Open Share modal, verify Public / Private buttons, create link & open Share page
  await page.locator('button[aria-label="Share code snippet"]').click();
  await page.waitForSelector('#tc-share-url', { timeout: 10000 });
  await page.waitForTimeout(300);
  const shareUrl = await page.locator('#tc-share-url').inputValue();
  const hasPublic = await page.locator('.tc-share-vis-btn').filter({ hasText: 'Public' }).count();
  const hasPrivate = await page.locator('.tc-share-vis-btn').filter({ hasText: 'Private' }).count();
  console.log('Share Public/Private buttons:', hasPublic, hasPrivate);
  await page.locator('.tc-modal-card button').filter({ hasText: /^Copy$/i }).click();
  await page.waitForTimeout(150);
  console.log('Share modal copy button after click:', (await page.locator('.tc-copy-row button').innerText()).trim());
  await page.screenshot({ path: path.join(OUT_DIR, 'share-modal.png') });

  // 6. Visit Share page & check Fork button visibility + Copy link feedback
  const sPage = await ctx.newPage();
  await sPage.goto(shareUrl, { waitUntil: 'networkidle', timeout: 25000 });
  await sPage.waitForSelector('.tc-sh-btn.is-primary', { timeout: 10000 });
  const forkBg = await sPage.locator('.tc-sh-btn.is-primary').evaluate((el) => getComputedStyle(el).backgroundColor);
  console.log('Fork button bg color:', forkBg);
  await sPage.locator('.tc-sh-btn').filter({ hasText: /Copy link/i }).click();
  await sPage.waitForTimeout(150);
  const copyLinkAfter = (await sPage.locator('.tc-sh-btn').first().innerText()).trim();
  console.log('Share page Copy link after click:', copyLinkAfter);
  await sPage.screenshot({ path: path.join(OUT_DIR, 'share-page.png') });

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
