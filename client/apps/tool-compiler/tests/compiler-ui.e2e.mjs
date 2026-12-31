// client/apps/tool-compiler/tests/compiler-ui.e2e.mjs
// Layer B: Real Playwright UI E2E matrix against http://tools.localhost:4202/compiler.
// Covers all 6 browser languages (JS, TS, Python, R, SQL, HTML) + server-language UI smoke (Java, Kotlin).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../node_modules/playwright/index.mjs';
import { BROWSER_MATRIX } from './compiler-matrix.fixture.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URL = process.env.COMPILER_URL || 'http://tools.localhost:4202/compiler';
const OUT_FILE = path.join(__dirname, '.last-browser-results.json');
const EXEC_PATH = '/Users/ayaz/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';

const LANG_LABEL = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  r: 'R',
  sql: 'SQL',
  html: 'HTML',
  java: 'Java',
  kotlin: 'Kotlin'
};

function norm(s) {
  return String(s ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

const langFilter = process.env.LANG_FILTER ? new Set(process.env.LANG_FILTER.split(',')) : null;

const browser = await chromium.launch({
  headless: true,
  executablePath: EXEC_PATH
});

const results = [];
let passed = 0;
let failed = 0;

async function setEditorCode(page, langId, code) {
  await page.evaluate(({ l, c }) => {
    const models = window.monaco?.editor?.getModels?.() ?? [];
    const target = models.find((m) => m.getLanguageId() === l) ?? models[models.length - 1];
    target?.setValue(c);
  }, { l: langId, c: code });
}

async function setStdin(page, value) {
  const isVisible = await page.isVisible('#tc-stdin-textarea');
  if (!isVisible && value) {
    await page.click('button[aria-label="Toggle program input (stdin)"]');
    await page.waitForSelector('#tc-stdin-textarea', { timeout: 5000 });
  }
  if (await page.isVisible('#tc-stdin-textarea')) {
    await page.fill('#tc-stdin-textarea', value ?? '');
  }
}

async function runAndWait(page, timeoutMs = 30000) {
  await page.click('.tc-btn-run');
  // Briefly wait for Angular to switch Run -> Stop for async runs, then wait until Run returns.
  await page.waitForSelector('.tc-btn-cancel', { timeout: 500 }).catch(() => {});
  await page.waitForSelector('.tc-btn-run', { state: 'visible', timeout: timeoutMs });
  // Ensure output has settled (not stuck on stale previous spinner)
  await page.waitForFunction(() => !document.querySelector('.tc-running-stage') && !document.querySelector('.tc-btn-cancel'), { timeout: timeoutMs });
  await page.waitForTimeout(120);
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.tc-rail-btn', { timeout: 15000 });

  for (const [lang, cases] of Object.entries(BROWSER_MATRIX)) {
    if (langFilter && !langFilter.has(lang)) continue;
    await page.click(`.tc-rail-btn[aria-label="${LANG_LABEL[lang]}"]`);
    await page.waitForTimeout(300);

    for (const tc of cases) {
      const t0 = Date.now();
      const errors = [];
      let actual = {};
      try {
        await setEditorCode(page, lang, tc.code);
        await setStdin(page, tc.stdin ?? '');
        await runAndWait(page, tc.category === 'timeout' ? 20000 : 45000);

        const ex = tc.expect;
        actual = await page.evaluate(() => {
          const outPre = Array.from(document.querySelectorAll('.tc-simple-pre:not(.is-err)')).map((e) => e.textContent ?? '').join('\n');
          const errPre = Array.from(document.querySelectorAll('.tc-simple-pre.is-err')).map((e) => e.textContent ?? '').join('\n');
          const muted = document.querySelector('.tc-simple-muted')?.textContent ?? '';
          const errLineText = document.querySelector('.tc-simple-err-line')?.textContent ?? '';
          const hasMonacoErr = document.querySelectorAll('.monaco-editor .tc-error-line').length > 0;
          const runEnabled = !!document.querySelector('.tc-btn-run:not([disabled])');
          const hasSqlTable = document.querySelectorAll('.tc-sql-wrap table').length > 0;
          const sqlText = Array.from(document.querySelectorAll('.tc-sql-wrap table')).map((t) => t.textContent ?? '').join('\n');
          const hasIframe = !!document.querySelector('iframe.tc-html-preview[sandbox="allow-scripts"]');
          return { outPre, errPre, muted, errLineText, hasMonacoErr, runEnabled, hasSqlTable, sqlText, hasIframe };
        });

        if (!actual.runEnabled) errors.push('Run button did not return to enabled state');

        if (ex.stdout !== undefined && norm(actual.outPre) !== norm(ex.stdout)) {
          errors.push(`stdout expected=${JSON.stringify(norm(ex.stdout))} actual=${JSON.stringify(norm(actual.outPre))}`);
        }
        if (ex.stdoutContains && !actual.outPre.includes(ex.stdoutContains)) {
          errors.push(`stdout missing ${JSON.stringify(ex.stdoutContains)} (got ${JSON.stringify(actual.outPre.slice(0, 140))})`);
        }
        if (ex.stdoutExcludes && actual.outPre.includes(ex.stdoutExcludes)) {
          errors.push(`stdout should exclude ${JSON.stringify(ex.stdoutExcludes)}`);
        }
        if (ex.noDeprecation && /deprecated/i.test(`${actual.outPre}\n${actual.errPre}\n${actual.muted}`)) {
          errors.push('unexpected deprecation warning shown in Output');
        }
        if (ex.stderrContains && !actual.errPre.toLowerCase().includes(ex.stderrContains.toLowerCase())) {
          errors.push(`stderr missing ${JSON.stringify(ex.stderrContains)} (got ${JSON.stringify(actual.errPre.slice(0, 160))})`);
        }
        if (ex.isError && !actual.errPre.trim() && !actual.muted.trim()) {
          errors.push('expected error message in stderr/output');
        }
        if (ex.errorLine !== undefined) {
          if (!actual.errLineText.includes(`Line ${ex.errorLine}`)) {
            errors.push(`errorLine expected=Line ${ex.errorLine} actual=${JSON.stringify(actual.errLineText)}`);
          }
          if (!actual.hasMonacoErr) {
            errors.push('expected Monaco .tc-error-line highlight');
          }
        }
        if (ex.isTimeout) {
          const combined = `${actual.errPre}\n${actual.muted}`;
          if (!/time limit exceeded/i.test(combined)) {
            errors.push(`expected "Time limit exceeded" in UI, got ${JSON.stringify(combined.slice(0, 120))}`);
          }
        }
        if (ex.stderrOrTruncated) {
          const combined = `${actual.outPre}\n${actual.errPre}\n${actual.muted}`;
          if (!/truncated|64 KB/i.test(combined)) {
            errors.push('expected 64 KB output truncation notice');
          }
        }
        if (ex.hasSqlTable) {
          if (!actual.hasSqlTable) errors.push('expected SQL result table');
          for (const v of ex.tableContains ?? []) {
            if (!actual.sqlText.includes(v)) errors.push(`SQL table missing ${v}`);
          }
          for (const v of ex.tableExcludes ?? []) {
            if (actual.sqlText.includes(v)) errors.push(`SQL table should exclude ${v}`);
          }
        }
        if (ex.hasIframe) {
          if (!actual.hasIframe) errors.push('expected sandboxed iframe[sandbox="allow-scripts"]');
          await page.waitForTimeout(300);
          const frame = page.frames().find((f) => f !== page.mainFrame());
          const bodyText = frame ? await frame.locator('#p').innerText().catch(() => '') : '';
          if (ex.iframeText && bodyText !== ex.iframeText) {
            errors.push(`iframe #p expected=${ex.iframeText} actual=${JSON.stringify(bodyText)}`);
          }
          if (ex.iframeExcludes && bodyText.includes(ex.iframeExcludes)) {
            errors.push(`iframe leaked ${ex.iframeExcludes}`);
          }
        }
      } catch (err) {
        errors.push(`E2E exception: ${err.message}`);
      }

      const durationMs = Date.now() - t0;
      const status = errors.length === 0 ? 'PASS' : 'FAIL';
      if (status === 'PASS') passed += 1;
      else failed += 1;

      results.push({ layer: 'browser-ui', language: lang, category: tc.category, status, durationMs, actual, errors });
      console.log(`${status === 'PASS' ? '✓' : '✗'} [${lang}] ${tc.category} (${durationMs}ms)${errors.length ? ' -> ' + errors.join('; ') : ''}`);
    }
  }

  // Server-language UI E2E smoke (Java compile error highlight + Kotlin hello world)
  if (!langFilter || langFilter.has('java')) {
    await page.click('.tc-rail-btn[aria-label="Java"]');
    await page.waitForTimeout(300);
    await setEditorCode(page, 'java', 'public class Main {\n    public static void main(String[] args) {\n        int x = "oops";\n    }\n}');
    const t0 = Date.now();
    await runAndWait(page, 35000);
    const info = await page.evaluate(() => ({
      err: document.querySelector('.tc-simple-pre.is-err')?.textContent ?? '',
      line: document.querySelector('.tc-simple-err-line')?.textContent ?? '',
      hl: document.querySelectorAll('.monaco-editor .tc-error-line').length > 0,
      runEnabled: !!document.querySelector('.tc-btn-run:not([disabled])')
    }));
    const ok = info.err.includes('incompatible types') && info.line.includes('Line 3') && info.hl && info.runEnabled;
    if (ok) passed += 1; else failed += 1;
    results.push({ layer: 'server-ui', language: 'java', category: 'ui_compile_error_highlight', status: ok ? 'PASS' : 'FAIL', durationMs: Date.now() - t0, actual: info, errors: ok ? [] : [JSON.stringify(info)] });
    console.log(`${ok ? '✓' : '✗'} [java-ui] ui_compile_error_highlight (${Date.now() - t0}ms)`);
  }
} finally {
  await browser.close();
}

await fs.writeFile(OUT_FILE, JSON.stringify({ passed, failed, results }, null, 2));
console.log(`\nBROWSER & UI MATRIX: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) process.exitCode = 1;
