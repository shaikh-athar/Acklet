import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/ayaz/Acklet 3/client/node_modules/playwright');

const APP_URL = 'http://tools.localhost:4202/compiler';
const OUT_DIR = '/Users/ayaz/.gemini/antigravity/brain/45ca8600-2407-4f92-af77-cdb15f0a87c6/scratch/rename-shell';
const EXEC_PATH = '/Users/ayaz/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: EXEC_PATH });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.monaco-editor', { timeout: 25000 });
  await page.waitForTimeout(500);

  // 1. Seed a nested file project in localStorage so Explorer & Shell both show real nested structure
  await page.evaluate(() => {
    localStorage.setItem('acklet_compiler_project_v1', JSON.stringify({
      activeFileId: 'main-1',
      stdin: '',
      folders: ['src', 'src/utils'],
      files: [
        { id: 'main-1', filename: 'main.py', languageId: 'python', code: 'from helper import greet\nprint(greet("Athar"))\n' },
        { id: 'util-1', filename: 'helper.py', folder: 'src/utils', languageId: 'python', code: 'def greet(name):\n    return f"Hi, {name}!"\n' }
      ]
    }));
  });
  await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.monaco-editor', { timeout: 25000 });
  await page.waitForTimeout(500);

  // 2. Test tab rename: double-click main.py tab -> verify input value is ONLY "main" (no ".py"), border is none, static ".py" shown
  await page.locator('.tc-file-tab button').filter({ hasText: 'main.py' }).first().dblclick();
  await page.waitForSelector('.tc-filename-input', { timeout: 5000 });
  await page.waitForTimeout(200);
  const renameInfo = await page.evaluate(() => {
    const inp = document.querySelector('.tc-filename-input');
    const ext = document.querySelector('.tc-filename-ext');
    const cs = inp ? getComputedStyle(inp) : null;
    return {
      value: inp?.value,
      extText: ext?.textContent,
      borderTopWidth: cs?.borderTopWidth,
      outlineStyle: cs?.outlineStyle,
    };
  });
  console.log('Tab rename info:', renameInfo);
  await page.screenshot({ path: path.join(OUT_DIR, 'tab-rename.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 3. Open Shell tab -> confirm banner + prompt + nested FS commands + Run & Clear buttons untouched
  await page.locator('button[role="tab"]').filter({ hasText: /^Shell$/i }).first().click();
  await page.waitForSelector('.xterm', { timeout: 10000 });
  await page.waitForTimeout(500);
  const hasRunBtn = await page.locator('button').filter({ hasText: /^Run$/ }).count();
  const hasClearBtn = await page.locator('button').filter({ hasText: /^Clear$/ }).count();
  console.log('Shell Run/Clear buttons present:', { hasRunBtn, hasClearBtn });

  await page.locator('.xterm').click();
  for (const cmd of ['tree', 'ls -la', 'cd src/utils', 'pwd', 'cat helper.py', 'cd ../..', 'pwd']) {
    await page.keyboard.type(cmd);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(180);
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, 'shell-nested-fs.png') });

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
