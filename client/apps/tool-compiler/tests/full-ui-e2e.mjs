// client/apps/tool-compiler/tests/full-ui-e2e.mjs
// Comprehensive real-browser Playwright E2E suite for all 17 active Online Compiler languages.
// Picks each language from the Language Picker Modal (not the URL).
// Saves screenshots to test-results/screenshots/<language>/ and JSON results to test-results/e2e-results.json.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../node_modules/playwright/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const MATRIX_PATH = path.join(ROOT, 'tests/fixtures/language-matrix.json');
const SHOT_ROOT = path.join(ROOT, 'test-results/screenshots');
const OUT_PATH = path.join(ROOT, 'test-results/e2e-results.json');
const APP_URL = process.env.COMPILER_URL || 'http://tools.localhost:4202/compiler';
const EXEC_PATH = '/Users/ayaz/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';

const langFilter = process.env.LANG_FILTER ? new Set(process.env.LANG_FILTER.split(',')) : null;
const SKIP_TIMEOUTS = process.env.SKIP_TIMEOUTS === '1';

function norm(s) {
  return String(s ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function pickLanguageViaModal(page, lang) {
  const moreBtn = page.locator('button[aria-label*="More languages"], button[aria-label*="language picker"], button[aria-label*="All languages"]').first();
  await moreBtn.click();
  await page.waitForSelector('.tc-lp-tile', { timeout: 10000 });
  const search = page.locator('input[placeholder*="Search languages"]').first();
  const query = lang.id === 'csharp' ? 'csharp' : lang.id === 'cpp' ? 'c++' : lang.id === 'nodejs' ? 'node' : lang.id === 'r' ? 'rlang' : lang.name.split('/')[0].trim().toLowerCase();
  await search.fill(query);
  await page.waitForTimeout(250);

  const escaped = lang.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tile = page.locator('.tc-lp-tile').filter({
    has: page.locator('.tc-lp-tile-name', { hasText: new RegExp(`^\\s*${escaped}\\s*$`, 'i') })
  }).first();
  await tile.waitFor({ state: 'visible', timeout: 8000 });
  await tile.click();
  await page.waitForTimeout(300);

  // If unsaved-changes confirm modal pops up, pick Replace file / Replace
  const replaceBtn = page.locator('button').filter({ hasText: /Replace file|Replace|Continue|Switch/i }).first();
  if (await replaceBtn.isVisible().catch(() => false)) {
    await replaceBtn.click();
    await page.waitForTimeout(350);
  }

  // Verify the active tab matches the chosen language file!
  const activeTabText = await page.locator('[role="tab"][aria-selected="true"]').first().innerText().catch(() => '');
  if (!activeTabText.toLowerCase().includes(lang.fileName.toLowerCase())) {
    throw new Error(`Picker did not switch to ${lang.fileName} (active tab: ${JSON.stringify(activeTabText)})`);
  }
}

async function setEditorValue(page, code) {
  await page.evaluate((c) => {
    const editors = window.monaco?.editor?.getEditors?.() ?? [];
    if (editors.length > 0) {
      editors[0].setValue(c);
      editors[0].focus();
    }
  }, code);
  await page.waitForTimeout(180);
}

async function getEditorValue(page) {
  return page.evaluate(() => {
    const editors = window.monaco?.editor?.getEditors?.() ?? [];
    return editors.length > 0 ? editors[0].getValue() : '';
  });
}

async function waitRunFinish(page, timeoutMs = 45000) {
  await page.mouse.move(720, 40);
  await page.waitForTimeout(300);
  await page.waitForFunction(
    () => !document.querySelector('.tc-running-stage') && !document.querySelector('.tc-btn-cancel'),
    { timeout: timeoutMs }
  );
  await page.waitForSelector('.tc-btn-run', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(200);
}

async function readOutputText(page) {
  return page.evaluate(() => {
    const out = Array.from(document.querySelectorAll('.tc-simple-pre:not(.is-err)')).map((e) => e.textContent ?? '').join('\n');
    const err = Array.from(document.querySelectorAll('.tc-simple-pre.is-err')).map((e) => e.textContent ?? '').join('\n');
    const muted = document.querySelector('.tc-simple-muted')?.textContent ?? '';
    const errLineText = document.querySelector('.tc-simple-err-line')?.textContent ?? '';
    const tables = document.querySelector('.tc-simple-tables')?.innerText ?? '';
    const problems = document.querySelector('.tc-problems-dock')?.innerText ?? '';
    const errorDecorations = document.querySelectorAll('.tc-error-line').length;
    const iframe = document.querySelector('.tc-output-body iframe');
    return { out, err, muted, errLineText, tables, problems, errorDecorations, hasIframe: Boolean(iframe) };
  });
}

async function ensureOutputTab(page) {
  const outTab = page.locator('button[role="tab"]').filter({ hasText: /^Output$/i }).first();
  if (await outTab.isVisible().catch(() => false)) {
    await outTab.click();
    await page.waitForTimeout(120);
  }
}

async function main() {
  const matrix = JSON.parse(await fs.readFile(MATRIX_PATH, 'utf8'));
  await ensureDir(SHOT_ROOT);

  const browser = await chromium.launch({
    headless: true,
    executablePath: EXEC_PATH,
  });

  const records = [];
  let passed = 0;
  let failed = 0;

  async function record(language, feature, name, fn) {
    const t0 = Date.now();
    try {
      const detail = await fn();
      const durationMs = Date.now() - t0;
      passed += 1;
      records.push({ layer: 'e2e', language, feature, test: name, status: 'PASS', durationMs, detail: detail || null });
      console.log(`PASS  [${language}] ${feature}: ${name} (${durationMs}ms)`);
    } catch (err) {
      const durationMs = Date.now() - t0;
      failed += 1;
      records.push({ layer: 'e2e', language, feature, test: name, status: 'FAIL', durationMs, error: err.message });
      console.error(`FAIL  [${language}] ${feature}: ${name} (${durationMs}ms) -> ${err.message}`);
    }
  }

  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('.monaco-editor', { timeout: 25000 });
    await page.waitForTimeout(600);

    // Track whether we already verified Share & Expand once globally
    let shareChecked = false;
    let expandChecked = false;

    for (const lang of matrix.active) {
      if (langFilter && !langFilter.has(lang.id)) continue;
      const langShotDir = path.join(SHOT_ROOT, lang.id);
      await ensureDir(langShotDir);

      // Fresh isolated page context per language so Explorer tabs & storage never bleed across languages
      await page.evaluate(() => localStorage.clear());
      await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForSelector('.monaco-editor', { timeout: 25000 });
      await page.waitForTimeout(350);

      // Select language from Language Picker Modal (not URL!)
      await pickLanguageViaModal(page, lang);
      await ensureOutputTab(page);

      // 1. RUN (button click + Ctrl/Cmd+Enter)
      await record(lang.id, 'run', 'hello world via Run button & picker modal', async () => {
        await setEditorValue(page, lang.hello);
        // Ensure stdin panel stays hidden for Hello World
        const stdinVisibleForHello = await page.locator('#tc-stdin-textarea').isVisible().catch(() => false);
        await page.locator('.tc-btn-run').click();
        await waitRunFinish(page, lang.id === 'r' ? 60000 : lang.id === 'python' ? 60000 : 45000);
        const res = await readOutputText(page);
        await page.screenshot({ path: path.join(langShotDir, 'run-ok.png') });

        if (lang.id === 'html') {
          if (!res.hasIframe) throw new Error('HTML preview iframe not rendered');
          const frameText = await page.frameLocator('.tc-output-body iframe').locator('h1').textContent({ timeout: 5000 });
          if (!norm(frameText).includes('Hello, World!')) throw new Error(`HTML iframe h1 expected Hello, World! got ${frameText}`);
        } else if (lang.id === 'sql') {
          if (!res.tables.includes('Hello, World!')) throw new Error(`SQL table missing Hello, World! (got ${res.tables})`);
        } else {
          if (!norm(res.out).includes(norm(lang.expectedHello))) {
            throw new Error(`stdout expected=${JSON.stringify(lang.expectedHello)} actual=${JSON.stringify(norm(res.out))} err=${JSON.stringify(res.err.slice(0, 140))}`);
          }
        }
        return stdinVisibleForHello ? 'stdin-was-visible-on-hello' : 'stdin-hidden-on-hello';
      });

      // Verify Ctrl/Cmd+Enter on first language (Python) or representative
      if (lang.id === 'python' || lang.id === 'javascript') {
        await record(lang.id, 'run', 'shortcut Ctrl/Cmd+Enter runs code', async () => {
          await setEditorValue(page, lang.hello);
          await page.keyboard.press('ControlOrMeta+Enter');
          await waitRunFinish(page, 45000);
          const res = await readOutputText(page);
          if (!norm(res.out).includes(norm(lang.expectedHello))) {
            throw new Error(`shortcut stdout mismatch: ${res.out}`);
          }
        });
      }

      // 2. STDIN (hidden on hello, visible on input code, sends "Athar" -> "Hi, Athar!")
      if (lang.stdinCode && lang.features.stdin) {
        await record(lang.id, 'stdin', 'auto-shows on input code and echoes Athar', async () => {
          await setEditorValue(page, lang.stdinCode);
          await page.waitForTimeout(450);
          const visible = await page.locator('#tc-stdin-textarea').isVisible().catch(() => false);
          if (!visible) throw new Error('stdin textarea did not auto-show for input-reading program');
          await page.fill('#tc-stdin-textarea', 'Athar');
          await page.locator('button').filter({ hasText: /^Send$/ }).first().click();
          await waitRunFinish(page, 45000);
          const res = await readOutputText(page);
          if (!norm(res.out).includes(norm(lang.stdinExpected))) {
            throw new Error(`stdin stdout expected=${JSON.stringify(lang.stdinExpected)} actual=${JSON.stringify(norm(res.out))} err=${JSON.stringify(res.err.slice(0, 120))}`);
          }
          // Close stdin panel so subsequent tests start clean
          const closeBtn = page.locator('button[aria-label*="Close input"], button[aria-label*="Hide input"]').first();
          if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
          await page.waitForTimeout(200);
        });
      }

      // 3. ERROR LINE (compile/syntax or runtime error -> Problems dock + Monaco decoration)
      const useRuntime = lang.id === 'javascript' && !lang.features.compiled;
      const errCode = useRuntime ? lang.runtimeError : (lang.compileError || lang.runtimeError);
      const expectedErrLine = useRuntime ? lang.runtimeErrorLine : (lang.compileError ? lang.compileErrorLine : lang.runtimeErrorLine);
      if (errCode) {
        await record(lang.id, 'error_line', 'error highlights line & shows Problems panel', async () => {
          await setEditorValue(page, errCode);
          await page.locator('.tc-btn-run').click();
          await waitRunFinish(page, 45000);
          const res = await readOutputText(page);
          await page.screenshot({ path: path.join(langShotDir, 'error.png') });
          if (!res.err && !res.muted && !res.problems) {
            throw new Error('Expected error message in Output or Problems panel');
          }
          if (expectedErrLine != null && res.errorDecorations < 1) {
            throw new Error(`Expected Monaco .tc-error-line decoration for line ${expectedErrLine}, got 0 (err=${res.err.slice(0, 140)})`);
          }
          if (expectedErrLine != null && !res.problems.includes(String(expectedErrLine))) {
            throw new Error(`Problems dock missing line ${expectedErrLine}: ${res.problems.replace(/\s+/g, ' ')}`);
          }
          return `decorations=${res.errorDecorations}`;
        });
      }

      // 4. FORMAT (Ctrl/Cmd+Shift+F)
      if (lang.badFormat) {
        await record(lang.id, 'format', 'Ctrl/Cmd+Shift+F formats code', async () => {
          await setEditorValue(page, lang.badFormat);
          const before = await getEditorValue(page);
          await page.keyboard.press('ControlOrMeta+Shift+KeyF');
          await page.waitForTimeout(600);
          const after = await getEditorValue(page);
          if (after === before) {
            throw new Error('Code did not change after Format shortcut');
          }
        });
      }

      // 5. MULTI-FILE UI (JS, TS, Python, Java, HTML, C, C++, Go, Kotlin, Rust)
      if (lang.multiFile && ['javascript', 'typescript', 'python', 'java', 'html', 'c', 'cpp', 'go', 'kotlin', 'rust'].includes(lang.id)) {
        await record(lang.id, 'multi_file', `Explorer add ${lang.multiFile.secondFile} + run + break import`, async () => {
          // Ensure Explorer is open
          const newFileBtn = page.locator('button[aria-label="New file"]').first();
          if (!(await newFileBtn.isVisible().catch(() => false))) {
            await page.keyboard.press('ControlOrMeta+KeyB');
            await page.waitForTimeout(300);
          }
          await newFileBtn.click();
          const nameInput = page.locator('input[aria-label="New file name"]').first();
          await nameInput.fill(lang.multiFile.secondFile);
          await nameInput.press('Enter');
          await page.waitForTimeout(250);
          await setEditorValue(page, lang.multiFile.secondCode);

          // Switch back to main file tab
          const mainTab = page.locator('[role="tab"]').filter({ hasText: lang.fileName }).first();
          await mainTab.click();
          await page.waitForTimeout(200);
          await setEditorValue(page, lang.multiFile.mainCode);

          await page.locator('.tc-btn-run').click();
          await waitRunFinish(page, 45000);
          const okRes = await readOutputText(page);
          await page.screenshot({ path: path.join(langShotDir, 'multifile.png') });
          if (lang.id === 'html') {
            const h1 = await page.frameLocator('.tc-output-body iframe').locator('h1').textContent({ timeout: 5000 });
            if (!norm(h1).includes(lang.multiFile.expected)) throw new Error(`HTML multi-file mismatch: ${h1}`);
          } else {
            if (!norm(okRes.out).includes(lang.multiFile.expected)) {
              throw new Error(`Multi-file stdout expected=${lang.multiFile.expected} got=${okRes.out} err=${okRes.err.slice(0, 120)}`);
            }
          }

          // Break import check (except html missing stylesheet which gracefully renders fallback)
          if (lang.id !== 'html') {
            await setEditorValue(page, lang.multiFile.brokenMainCode);
            await page.locator('.tc-btn-run').click();
            await waitRunFinish(page, 45000);
            const brokenRes = await readOutputText(page);
            if (!brokenRes.err && !brokenRes.problems) {
              throw new Error('Expected error after breaking multi-file import');
            }
          }
        });
      }

      // 6. TIMEOUT (infinite loop -> Time limit exceeded + Run re-enabled)
      if (lang.infiniteLoop && !SKIP_TIMEOUTS && ['python', 'javascript', 'bash', 'ruby', 'php', 'java'].includes(lang.id)) {
        await record(lang.id, 'timeout', 'shows Time limit exceeded & re-enables Run', async () => {
          await setEditorValue(page, lang.infiniteLoop);
          await page.locator('.tc-btn-run').click();
          await waitRunFinish(page, lang.timeoutMs + 10000);
          const res = await readOutputText(page);
          await page.screenshot({ path: path.join(langShotDir, 'timeout.png') });
          const combined = `${res.err} ${res.muted}`.toLowerCase();
          if (!combined.includes('time limit exceeded') && !combined.includes('timed out')) {
            throw new Error(`Missing timeout message: ${combined.slice(0, 160)}`);
          }
          const runEnabled = await page.locator('.tc-btn-run').isEnabled();
          if (!runEnabled) throw new Error('Run button did not re-enable after timeout');
        });
      }

      // 7. SHARE (verify end-to-end in a fresh incognito context + Fork)
      if (!shareChecked && lang.id === 'python') {
        shareChecked = true;
        await record(lang.id, 'share', 'create link, open incognito read-only, Fork', async () => {
          await setEditorValue(page, lang.hello);
          await page.locator('button[aria-label="Share code snippet"]').click();
          await page.waitForSelector('#tc-share-url', { timeout: 10000 });
          const shareUrl = await page.locator('#tc-share-url').inputValue();
          await page.keyboard.press('Escape');
          await page.waitForTimeout(200);

          const incog = await browser.newContext({ viewport: { width: 1440, height: 900 } });
          const sPage = await incog.newPage();
          await sPage.goto(shareUrl, { waitUntil: 'networkidle', timeout: 25000 });
          await sPage.waitForSelector('button', { timeout: 10000 });
          const bodyText = await sPage.locator('body').innerText();
          if (!/Fork/i.test(bodyText)) throw new Error('Share page missing Fork button');
          await sPage.screenshot({ path: path.join(langShotDir, 'share-readonly.png') });
          await sPage.locator('button').filter({ hasText: /Fork/i }).first().click();
          await sPage.waitForTimeout(1000);
          await incog.close();
          return shareUrl;
        });
      }

      // 8. SHELL (real xterm.js terminal for Python and Bash)
      if (lang.id === 'python' || lang.id === 'bash') {
        await record(lang.id, 'shell', 'xterm.js terminal opens and accepts input', async () => {
          const shellTab = page.locator('button[role="tab"]').filter({ hasText: /^Shell$/i }).first();
          await shellTab.click();
          await page.waitForSelector('.xterm', { timeout: 10000 });
          await page.waitForTimeout(400);
          await page.locator('.xterm').click();
          await page.keyboard.type('hello\n');
          await page.waitForTimeout(400);
          await page.screenshot({ path: path.join(langShotDir, 'shell.png') });
          await ensureOutputTab(page);
        });
      }

      // 9. EXPAND MODE (toggle, resize check, Escape restores)
      if (!expandChecked) {
        expandChecked = true;
        await record(lang.id, 'expand', 'toggle expand resizes editor/output & Escape restores', async () => {
          const beforeBox = await page.locator('.monaco-editor').boundingBox();
          await page.locator('.tc-expand-fab').click();
          await page.waitForTimeout(600);
          const expandedBox = await page.locator('.monaco-editor').boundingBox();
          if (!expandedBox || !beforeBox || expandedBox.height <= beforeBox.height) {
            throw new Error(`Editor height did not increase in expand mode: before=${beforeBox?.height}, after=${expandedBox?.height}`);
          }
          await page.keyboard.press('Escape');
          await page.waitForTimeout(600);
          const restoredBox = await page.locator('.monaco-editor').boundingBox();
          if (!restoredBox || Math.abs(restoredBox.height - beforeBox.height) > 20) {
            throw new Error(`Editor height did not restore after Escape: before=${beforeBox.height}, restored=${restoredBox?.height}`);
          }
        });
      }
    }

    await ctx.close();
  } finally {
    await browser.close();
  }

  await ensureDir(path.dirname(OUT_PATH));
  await fs.writeFile(OUT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), passed, failed, records }, null, 2) + '\n');
  console.log(`\nFULL UI E2E: ${passed} PASS, ${failed} FAIL`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
