// code-runner/test/full-runner-suite.mjs
// Full runner-level API, multi-file, contract-shape, and sandbox security test suite
// Reads tests/fixtures/language-matrix.json and writes test-results/runner-results.json
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const MATRIX_PATH = path.join(ROOT, 'tests/fixtures/language-matrix.json');
const OUT_PATH = path.join(ROOT, 'test-results/runner-results.json');
const RUNNER_URL = process.env.CODE_RUNNER_URL || 'http://127.0.0.1:5050';
const REQUIRED_KEYS = ['status', 'stdout', 'stderr', 'exitCode', 'runtimeMs', 'memory', 'errorLine', 'errorFile'];

function norm(s) {
  return String(s ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

async function execApi(payload) {
  const t0 = Date.now();
  const resp = await fetch(`${RUNNER_URL}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await resp.json();
  return { httpStatus: resp.status, body, durationMs: Date.now() - t0 };
}

function assertShape(body) {
  const missing = REQUIRED_KEYS.filter((k) => !(k in body));
  if (missing.length) {
    throw new Error(`Missing contract keys: ${missing.join(', ')}`);
  }
}

async function countTempDirs() {
  const entries = await fs.readdir(os.tmpdir()).catch(() => []);
  return entries.filter((e) => e.startsWith('acklet-code-')).length;
}

const matrix = JSON.parse(await fs.readFile(MATRIX_PATH, 'utf8'));
const serverLangs = matrix.active.filter((l) => l.runner === 'server');
const langFilter = process.env.LANG_FILTER ? new Set(process.env.LANG_FILTER.split(',')) : null;

const records = [];
let passed = 0;
let failed = 0;

async function recordTest(language, feature, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    const durationMs = Date.now() - t0;
    passed += 1;
    records.push({ layer: 'runner', language, feature, test: name, status: 'PASS', durationMs, detail: detail || null });
    console.log(`PASS  [${language}] ${feature}: ${name} (${durationMs}ms)`);
  } catch (err) {
    const durationMs = Date.now() - t0;
    failed += 1;
    records.push({ layer: 'runner', language, feature, test: name, status: 'FAIL', durationMs, error: err.message });
    console.error(`FAIL  [${language}] ${feature}: ${name} (${durationMs}ms) -> ${err.message}`);
  }
}

const tmpBefore = await countTempDirs();

// Run each server language's suite sequentially (avoid crowding 4-concurrency limit)
for (const lang of serverLangs) {
  if (langFilter && !langFilter.has(lang.id)) continue;

  // 1. Hello world
  await recordTest(lang.id, 'run', 'hello world exact stdout', async () => {
    const { httpStatus, body } = await execApi({ language: lang.id, code: lang.hello, stdin: '' });
    if (httpStatus !== 200) throw new Error(`HTTP ${httpStatus}`);
    assertShape(body);
    if (body.status !== 'ok') throw new Error(`status=${body.status} stderr=${body.stderr}`);
    if (body.exitCode !== 0) throw new Error(`exitCode=${body.exitCode}`);
    if (norm(body.stdout) !== norm(lang.expectedHello)) {
      throw new Error(`stdout expected=${JSON.stringify(norm(lang.expectedHello))} actual=${JSON.stringify(norm(body.stdout))}`);
    }
  });

  // 2. Stdin echo
  if (lang.stdinCode) {
    await recordTest(lang.id, 'stdin', 'stdin echo Athar', async () => {
      const { body } = await execApi({ language: lang.id, code: lang.stdinCode, stdin: lang.stdinInput });
      assertShape(body);
      if (body.status !== 'ok') throw new Error(`status=${body.status} stderr=${body.stderr}`);
      if (norm(body.stdout) !== norm(lang.stdinExpected)) {
        throw new Error(`stdout expected=${JSON.stringify(lang.stdinExpected)} actual=${JSON.stringify(norm(body.stdout))}`);
      }
    });
  }

  // 3. Runtime error
  if (lang.runtimeError) {
    await recordTest(lang.id, 'error_line', 'runtime error', async () => {
      const { body } = await execApi({ language: lang.id, code: lang.runtimeError, stdin: '' });
      assertShape(body);
      if (body.status !== 'error') throw new Error(`status expected=error actual=${body.status}`);
      if (!body.exitCode || body.exitCode === 0) throw new Error(`exitCode expected non-zero actual=${body.exitCode}`);
      if (!body.errorFile) throw new Error(`errorFile missing (got ${body.errorFile})`);
      if (lang.runtimeErrorLine != null && body.errorLine !== lang.runtimeErrorLine) {
        throw new Error(`errorLine expected=${lang.runtimeErrorLine} actual=${body.errorLine} stderr=${body.stderr.slice(0, 180)}`);
      }
    });
  }

  // 4. Compile/syntax error
  if (lang.compileError) {
    await recordTest(lang.id, 'error_line', 'compile/syntax error', async () => {
      const { body } = await execApi({ language: lang.id, code: lang.compileError, stdin: '' });
      assertShape(body);
      if (body.status !== 'error') throw new Error(`status expected=error actual=${body.status}`);
      if (!body.exitCode || body.exitCode === 0) throw new Error(`exitCode expected non-zero actual=${body.exitCode}`);
      if (lang.compileErrorLine != null && body.errorLine !== lang.compileErrorLine) {
        throw new Error(`errorLine expected=${lang.compileErrorLine} actual=${body.errorLine} stderr=${body.stderr.slice(0, 180)}`);
      }
      if (!body.errorFile) throw new Error(`errorFile missing`);
    });
  }

  // 5. Output limit > 64KB
  if (lang.outputLimit) {
    await recordTest(lang.id, 'output_limit', 'output > 64KB truncated', async () => {
      const { body } = await execApi({ language: lang.id, code: lang.outputLimit, stdin: '' });
      assertShape(body);
      if (body.status !== 'output_limit') throw new Error(`status expected=output_limit actual=${body.status} len=${body.stdout.length}`);
    });
  }

  // 6. Exit code 3
  if (lang.exitCode) {
    await recordTest(lang.id, 'exit_code', 'exit code 3', async () => {
      const { body } = await execApi({ language: lang.id, code: lang.exitCode, stdin: '' });
      assertShape(body);
      if (body.status !== 'error') throw new Error(`status expected=error actual=${body.status}`);
      if (body.exitCode !== 3) throw new Error(`exitCode expected=3 actual=${body.exitCode}`);
    });
  }

  // 7. Unicode source & output
  if (lang.unicode) {
    await recordTest(lang.id, 'unicode', 'unicode source & output', async () => {
      const { body } = await execApi({ language: lang.id, code: lang.unicode, stdin: '' });
      assertShape(body);
      if (body.status !== 'ok') throw new Error(`status=${body.status} stderr=${body.stderr}`);
      if (norm(body.stdout) !== norm(lang.unicodeExpected)) {
        throw new Error(`stdout expected=${JSON.stringify(lang.unicodeExpected)} actual=${JSON.stringify(norm(body.stdout))}`);
      }
    });
  }

  // 8. Multi-file (for languages with multiFile sample)
  if (lang.multiFile) {
    await recordTest(lang.id, 'multi_file', `two-file (${lang.fileName} + ${lang.multiFile.secondFile})`, async () => {
      const { body } = await execApi({
        language: lang.id,
        code: lang.multiFile.mainCode,
        stdin: '',
        files: [
          { filename: lang.fileName, code: lang.multiFile.mainCode },
          { filename: lang.multiFile.secondFile, code: lang.multiFile.secondCode },
        ],
      });
      assertShape(body);
      if (body.status !== 'ok') throw new Error(`status=${body.status} stderr=${body.stderr}`);
      if (norm(body.stdout) !== norm(lang.multiFile.expected)) {
        throw new Error(`stdout expected=${JSON.stringify(lang.multiFile.expected)} actual=${JSON.stringify(norm(body.stdout))}`);
      }
    });
  }

  // 9. Timeout check (unless SKIP_TIMEOUTS=1)
  if (lang.infiniteLoop && process.env.SKIP_TIMEOUTS !== '1') {
    await recordTest(lang.id, 'timeout', `infinite loop killed within ${lang.timeoutMs + 2000}ms`, async () => {
      const { body, durationMs } = await execApi({ language: lang.id, code: lang.infiniteLoop, stdin: '' });
      assertShape(body);
      if (body.status !== 'timeout') throw new Error(`status expected=timeout actual=${body.status}`);
      if (durationMs > lang.timeoutMs + 2500) {
        throw new Error(`timeout too slow: ${durationMs}ms > ${lang.timeoutMs + 2500}ms`);
      }
    });
  }
}

// Security suite (skip if filtered to unrelated single language)
if (!langFilter) {
  await recordTest('security', 'sandbox', 'no outbound network access', async () => {
    const { body } = await execApi({
      language: 'nodejs',
      code: 'fetch("https://example.com").then(() => console.log("LEAK")).catch(() => console.log("BLOCKED"));',
      stdin: '',
    });
    if (norm(body.stdout) !== 'BLOCKED') throw new Error(`Expected BLOCKED, got ${body.stdout}`);
  });

  await recordTest('security', 'sandbox', 'cannot read host /Users directory', async () => {
    const { body } = await execApi({
      language: 'bash',
      code: 'if [ -d /Users ]; then echo "LEAK"; else echo "HIDDEN"; fi',
      stdin: '',
    });
    if (norm(body.stdout) !== 'HIDDEN') throw new Error(`Expected HIDDEN, got ${body.stdout}`);
  });

  await recordTest('security', 'sandbox', 'cannot write outside /tmp (read-only root)', async () => {
    const { body } = await execApi({
      language: 'bash',
      code: 'if touch /root_escape_test 2>/dev/null; then echo "WRITABLE"; else echo "READONLY"; fi',
      stdin: '',
    });
    if (norm(body.stdout) !== 'READONLY') throw new Error(`Expected READONLY, got ${body.stdout}`);
  });

  await recordTest('security', 'sandbox', 'no lingering acklet-run containers after timeout', async () => {
    const ps = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8' });
    const lingering = ps.split('\n').filter((n) => n.startsWith('acklet-run-'));
    if (lingering.length > 0) throw new Error(`Lingering containers: ${lingering.join(', ')}`);
  });

  await recordTest('security', 'sandbox', 'temp dirs cleaned up after runs', async () => {
    const tmpAfter = await countTempDirs();
    if (tmpAfter > tmpBefore) {
      throw new Error(`Temp dir leak: before=${tmpBefore}, after=${tmpAfter}`);
    }
    return `before=${tmpBefore}, after=${tmpAfter}`;
  });
}

await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
await fs.writeFile(OUT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), passed, failed, records }, null, 2) + '\n');
console.log(`\nFULL RUNNER SUITE: ${passed} PASS, ${failed} FAIL`);
if (failed > 0) process.exitCode = 1;
