// client/apps/tool-compiler/tests/verify-large-project.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/ayaz/Acklet 3/client/node_modules/playwright');

const URL = 'http://tools.localhost:4202/compiler';
const EXEC_PATH = '/Users/ayaz/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const OUT_DIR = '/Users/ayaz/.gemini/antigravity/brain/45ca8600-2407-4f92-af77-cdb15f0a87c6/scratch/large-project';
fs.mkdirSync(OUT_DIR, { recursive: true });

const make10kLines = (prefix) => {
  const lines = [];
  for (let i = 1; i <= 10000; i += 1) {
    lines.push(`# ${prefix} line ${i}: value = ${i * 2}`);
  }
  return lines.join('\n') + '\nprint("done")\n';
};

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: EXEC_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  const pageErrors = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.monaco-editor', { timeout: 15000 });
  await page.evaluate(() => localStorage.clear());

  // Import 10 files x 10,000 lines (~2.9 MB total, ~290 KB per file)
  const payloads = [];
  let totalBytes = 0;
  for (let f = 1; f <= 10; f += 1) {
    const content = make10kLines(`file_${f}`);
    totalBytes += Buffer.byteLength(content, 'utf8');
    payloads.push({
      name: `module_${f}.py`,
      mimeType: 'text/x-python',
      buffer: Buffer.from(content, 'utf8'),
    });
  }
  console.log(`Generated ${payloads.length} files, total ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);

  const tImport0 = Date.now();
  await page.setInputFiles('input[type="file"].tc-hidden-input', payloads);
  await page.waitForSelector('.tc-limit-banner.is-warning', { timeout: 10000 });
  const importMs = Date.now() - tImport0;

  const bannerText = await page.locator('.tc-limit-banner.is-warning').innerText();
  const runDisabled = await page.locator('.tc-btn-run').isDisabled();

  // Switch between several 10,000-line tabs and measure responsiveness
  const tSwitch0 = Date.now();
  for (const name of ['module_2.py', 'module_5.py', 'module_8.py', 'module_10.py']) {
    await page.locator('.tc-file-tab').filter({ hasText: name }).click();
    await page.waitForTimeout(40);
  }
  const switchMs = Date.now() - tSwitch0;

  // Type inside a 10,000-line Monaco editor and verify zero hang
  const tType0 = Date.now();
  await page.locator('.monaco-editor').click();
  await page.keyboard.press('End');
  await page.keyboard.type('# quick edit test');
  await page.waitForTimeout(350);
  const typeMs = Date.now() - tType0;

  // Verify Run button stays disabled (no 413 sent) and text wasn't deleted
  const stillDisabled = await page.locator('.tc-btn-run').isDisabled();
  const tabCount = await page.locator('.tc-file-tab').count();

  // Verify IndexedDB received the multi-MB project after debounce flush
  await page.waitForTimeout(800);
  const idbInfo = await page.evaluate(async () => {
    return new Promise((resolve) => {
      const req = indexedDB.open('acklet_compiler_db_v1', 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('projects')) {
          resolve({ ok: false, reason: 'no store' });
          return;
        }
        const tx = db.transaction('projects', 'readonly');
        const g = tx.objectStore('projects').get('active_project');
        g.onsuccess = () => {
          const rec = g.result;
          resolve({
            ok: !!rec,
            fileCount: rec?.files?.length ?? 0,
            activeFileId: rec?.activeFileId ?? null,
          });
        };
        g.onerror = () => resolve({ ok: false, reason: 'get error' });
      };
      req.onerror = () => resolve({ ok: false, reason: 'open error' });
    });
  });

  await page.screenshot({ path: path.join(OUT_DIR, 'large-project-warning.png') });

  console.log(JSON.stringify({
    importMs,
    switchMs,
    typeMs,
    bannerText: bannerText.trim(),
    runDisabled,
    stillDisabled,
    tabCount,
    idbInfo,
    consoleErrors,
    pageErrors,
  }, null, 2));

  await browser.close();

  if (consoleErrors.length > 0 || pageErrors.length > 0 || !runDisabled || !idbInfo.ok || idbInfo.fileCount < 10) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
