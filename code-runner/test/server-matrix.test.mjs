// code-runner/test/server-matrix.test.mjs
// Layer A: Direct HTTP runner tests against http://127.0.0.1:5050/execute for all 6 server languages.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_MATRIX } from '../../client/apps/tool-compiler/tests/compiler-matrix.fixture.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNNER_URL = process.env.CODE_RUNNER_URL || 'http://127.0.0.1:5050';
const OUT_FILE = path.join(__dirname, '.last-server-results.json');

function norm(s) {
  return String(s ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

const langFilter = process.env.LANG_FILTER ? new Set(process.env.LANG_FILTER.split(',')) : null;
const catFilter = process.env.CAT_FILTER ? new Set(process.env.CAT_FILTER.split(',')) : null;

const results = [];
let passed = 0;
let failed = 0;

for (const [lang, cases] of Object.entries(SERVER_MATRIX)) {
  if (langFilter && !langFilter.has(lang)) continue;
  for (const tc of cases) {
    if (catFilter && !catFilter.has(tc.category)) continue;
    const t0 = Date.now();
    let res;
    let errors = [];
    try {
      const resp = await fetch(`${RUNNER_URL}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: lang, code: tc.code, stdin: tc.stdin ?? '' })
      });
      res = await resp.json();
      if (!resp.ok) {
        errors.push(`HTTP ${resp.status}: ${JSON.stringify(res)}`);
      }
      const ex = tc.expect;
      if (ex.status && res.status !== ex.status) {
        errors.push(`status expected=${ex.status} actual=${res.status}`);
      }
      if (ex.exitCode !== undefined && res.exitCode !== ex.exitCode) {
        errors.push(`exitCode expected=${ex.exitCode} actual=${res.exitCode}`);
      }
      if (ex.exitCodeNonZero && (!res.exitCode || res.exitCode === 0)) {
        errors.push(`exitCode expected non-zero actual=${res.exitCode}`);
      }
      if (ex.stdout !== undefined && norm(res.stdout) !== norm(ex.stdout)) {
        errors.push(`stdout expected=${JSON.stringify(norm(ex.stdout))} actual=${JSON.stringify(norm(res.stdout))}`);
      }
      if (ex.stdoutExcludes && String(res.stdout ?? '').includes(ex.stdoutExcludes)) {
        errors.push(`stdout should exclude ${JSON.stringify(ex.stdoutExcludes)}`);
      }
      if (ex.stderrContains && !String(res.stderr ?? '').toLowerCase().includes(ex.stderrContains.toLowerCase())) {
        errors.push(`stderr missing ${JSON.stringify(ex.stderrContains)} (got ${JSON.stringify(String(res.stderr ?? '').slice(0, 160))})`);
      }
      if (ex.errorLine !== undefined && res.errorLine !== ex.errorLine) {
        errors.push(`errorLine expected=${ex.errorLine} actual=${res.errorLine}`);
      }
    } catch (err) {
      errors.push(`Request error: ${err.message}`);
    }

    const durationMs = Date.now() - t0;
    const status = errors.length === 0 ? 'PASS' : 'FAIL';
    if (status === 'PASS') passed += 1;
    else failed += 1;

    results.push({
      layer: 'server',
      language: lang,
      category: tc.category,
      status,
      durationMs,
      actual: res ? { status: res.status, exitCode: res.exitCode, errorLine: res.errorLine, stdout: norm(res.stdout).slice(0, 120), stderr: String(res.stderr ?? '').slice(0, 160) } : null,
      errors
    });

    const mark = status === 'PASS' ? '✓' : '✗';
    console.log(`${mark} [${lang}] ${tc.category} (${durationMs}ms)${errors.length ? ' -> ' + errors.join('; ') : ''}`);
  }
}

await fs.writeFile(OUT_FILE, JSON.stringify({ passed, failed, results }, null, 2));
console.log(`\nSERVER MATRIX: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) process.exitCode = 1;
