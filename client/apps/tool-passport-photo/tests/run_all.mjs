#!/usr/bin/env node
/**
 * Unified test runner & report generator for tool-passport-photo.
 * Runs Vitest (existing src specs, Layer A unit, Layer B integration) and
 * Playwright (Layer C E2E, Layer D accessibility, Layer E performance),
 * then writes test-report/report.json and test-report/report.md.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_DIR = path.resolve(__dirname, '..');
const CLIENT_DIR = path.resolve(APP_DIR, '../..');
const REPO_ROOT = path.resolve(CLIENT_DIR, '..');
const E2E_DIR = path.join(__dirname, 'e2e');
const REPORT_DIR = path.join(APP_DIR, 'test-report');
const PRESETS_CONFIG_PATH = path.join(APP_DIR, 'src/config/passport-presets.config.ts');

const VENV_PYTHON = path.join(__dirname, '.venv', 'bin', 'python');
const PYTHON_BIN = fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : 'python3';

fs.mkdirSync(REPORT_DIR, { recursive: true });

function relPath(absOrRel) {
  if (!absOrRel) return null;
  const abs = path.isAbsolute(absOrRel) ? absOrRel : path.resolve(REPO_ROOT, absOrRel);
  return path.relative(REPO_ROOT, abs).replace(/\\/g, '/');
}

function oraclePixels(value, unit, dpi) {
  let raw = value;
  if (unit === 'in') raw = value * dpi;
  else if (unit === 'mm') raw = (value / 25.4) * dpi;
  else if (unit === 'cm') raw = ((value * 10) / 25.4) * dpi;
  return Math.round(raw);
}

function loadBuiltInPresetsFromConfig() {
  const src = fs.readFileSync(PRESETS_CONFIG_PATH, 'utf8');
  const presets = [];
  const blockRegex = /\{\s*id:\s*'([^']+)'[\s\S]*?\n\s*\}/g;
  for (const match of src.matchAll(blockRegex)) {
    const block = match[0];
    const id = match[1];
    if (id === 'custom') continue;
    const strField = key => {
      const m = block.match(new RegExp(`${key}:\\s*'([^']*)'`));
      return m ? m[1] : '';
    };
    const numField = key => {
      const m = block.match(new RegExp(`${key}:\\s*([0-9.]+)`));
      return m ? Number(m[1]) : 0;
    };
    const width = numField('width');
    const height = numField('height');
    const unit = strField('unit');
    const defaultDpi = numField('defaultDpi') || 300;
    const pxW = oraclePixels(width, unit, defaultDpi);
    const pxH = oraclePixels(height, unit, defaultDpi);
    presets.push({
      id,
      label: strField('label'),
      subtitle: strField('subtitle'),
      countryOrRegion: strField('countryOrRegion'),
      width,
      height,
      unit,
      defaultDpi,
      pixelsAtDefaultDpi: `${pxW} × ${pxH} px`,
      defaultMaxSizeKb: numField('defaultMaxSizeKb'),
      backgroundHint: strField('backgroundHint'),
      backgroundLabel: strField('backgroundLabel'),
      backgroundColorHex: strField('backgroundColorHex')
    });
  }
  return presets;
}

function classifyVitestSuite(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  if (norm.endsWith('/tests/layer-a-unit.spec.ts')) return 'Layer A: Unit (Oracle)';
  if (norm.endsWith('/tests/layer-b-integration.spec.ts')) return 'Layer B: Integration (Real Pipeline + Pillow)';
  if (norm.includes('/apps/tool-passport-photo/src/')) return 'Existing App Unit Specs (src/)';
  return 'Other Vitest';
}

function classifyE2ELayer(title) {
  if (title.startsWith('WCAG AA axe-core') || title.includes('axe-core')) {
    return 'Layer D: Accessibility (axe-core)';
  }
  if (title.startsWith('12 MP fixture') || title.includes('blob URLs')) {
    return 'Layer E: Performance & Memory';
  }
  return 'Layer C: E2E User Flows';
}

function sanitizeSlug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function inferInputFile(layerName, title, failureText) {
  if (title.includes('CMYK')) return 'client/apps/tool-passport-photo/tests/fixtures/color-cmyk.jpg';
  if (title.includes('12 MP')) return 'client/apps/tool-passport-photo/tests/fixtures/perf-12mp-4000x3000.jpg';
  if (title.includes('EXIF orientation')) {
    const m = title.match(/EXIF orientation (\d)/);
    if (m) return `client/apps/tool-passport-photo/tests/fixtures/exif-orientation-${m[1]}.jpg`;
  }
  if (title.includes('Mobile layout') || title.includes('WCAG AA axe-core')) {
    return 'client/apps/tool-passport-photo/tests/fixtures/size-800x600.jpg (landing + task + output states)';
  }
  if (failureText && failureText.includes('invalid-')) {
    const m = failureText.match(/invalid-[a-z0-9-]+\.[a-z]+/i);
    if (m) return `client/apps/tool-passport-photo/tests/fixtures/${m[0]}`;
  }
  if (layerName.startsWith('Layer A') || layerName.startsWith('Existing')) {
    return 'In-memory unit fixtures / synthetic buffers';
  }
  return 'N/A';
}

function summarizeExpectedActual(failureMsg, e2eFinding) {
  const cleanMsg = (failureMsg || '').replace(/\u001b\[[0-9;]*m/g, '').trim();
  if (e2eFinding?.type === 'mobileLayout') {
    const count = e2eFinding.data.touchTargetFailureCount;
    const checked = e2eFinding.data.touchTargetsChecked;
    const sample = (e2eFinding.data.touchTargetFailures || [])
      .slice(0, 5)
      .map(f => `${f.screen}:${f.label} (${f.width}x${f.height}px)`)
      .join('; ');
    return {
      expected: `All visible interactive controls >= 44x44px (0px horizontal overflow, preview above controls)`,
      actual: `${count}/${checked} controls < 44x44px (overflow=0, panel order OK). Examples: ${sample}`
    };
  }
  if (e2eFinding?.type === 'a11y') {
    const d = e2eFinding.data;
    const ids = new Set();
    const details = [];
    for (const group of [d.landingViolations || [], d.taskViolations || [], d.outputViolations || []]) {
      for (const v of group) {
        if (!ids.has(v.id)) {
          ids.add(v.id);
          const firstNode = v.nodes?.[0];
          details.push(`${v.id} (${v.impact}): ${firstNode?.failureSummary?.replace(/\s+/g, ' ') || v.help}`);
        }
      }
    }
    return {
      expected: '0 WCAG 2.0/2.1 AA axe-core violations and 0 missing accessible names',
      actual: `landing=${d.landingViolationCount}, task=${d.taskViolationCount}, output=${d.outputViolationCount} violations (missingNames=${d.missingAccessibleNamesCount}): ${details.join(' | ')}`
    };
  }

  const lines = cleanMsg.split('\n').map(l => l.trim()).filter(Boolean);
  const firstLine = lines[0] || 'Unknown error';
  const expectedLine = lines.find(l => l.startsWith('Expected:'));
  const receivedLine = lines.find(l => l.startsWith('Received:'));
  if (expectedLine || receivedLine) {
    return {
      expected: expectedLine ? expectedLine.replace(/^Expected:\s*/, '') : 'See test assertion',
      actual: receivedLine ? receivedLine.replace(/^Received:\s*/, '') : firstLine
    };
  }
  return {
    expected: 'Clean decode/export without errors',
    actual: firstLine
  };
}

function runCommand(label, cmd, args, cwd) {
  console.log(`\n=== ${label} ===`);
  const start = Date.now();
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: process.env
  });
  const durationMs = Date.now() - start;
  return {
    status: res.status ?? 1,
    durationMs
  };
}

function main() {
  const startedAt = new Date().toISOString();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'passport-photo-run-all-'));
  const vitestJsonPath = path.join(tmpDir, 'vitest.json');

  // 1. Ensure fixtures exist cleanly (deterministic generator)
  const fixtureRun = runCommand(
    'Step 1/3: Verify Deterministic Test Fixtures',
    PYTHON_BIN,
    [path.join(__dirname, 'fixtures/generate_fixtures.py')],
    APP_DIR
  );

  // 2. Run Vitest (existing src specs + Layer A + Layer B)
  const vitestRun = runCommand(
    'Step 2/3: Vitest (Existing Unit Specs + Layer A Unit + Layer B Integration)',
    'npx',
    [
      'vitest',
      'run',
      'apps/tool-passport-photo/src',
      'apps/tool-passport-photo/tests/layer-a-unit.spec.ts',
      'apps/tool-passport-photo/tests/layer-b-integration.spec.ts',
      '--reporter=default',
      '--reporter=json',
      `--outputFile=${vitestJsonPath}`
    ],
    CLIENT_DIR
  );

  // 3. Run Playwright E2E (Layer C + Layer D + Layer E)
  const e2eRun = runCommand(
    'Step 3/3: Playwright (Layer C E2E + Layer D Accessibility + Layer E Performance)',
    'npm',
    ['run', 'test:e2e'],
    E2E_DIR
  );

  const layersMap = new Map();
  const ensureLayer = name => {
    if (!layersMap.has(name)) {
      layersMap.set(name, { layer: name, total: 0, passed: 0, failed: 0, skipped: 0, durationMs: 0 });
    }
    return layersMap.get(name);
  };

  // Initialize deterministic layer ordering
  [
    'Existing App Unit Specs (src/)',
    'Layer A: Unit (Oracle)',
    'Layer B: Integration (Real Pipeline + Pillow)',
    'Layer C: E2E User Flows',
    'Layer D: Accessibility (axe-core)',
    'Layer E: Performance & Memory'
  ].forEach(ensureLayer);

  const failures = [];

  // Parse Vitest JSON
  if (fs.existsSync(vitestJsonPath)) {
    const vJson = JSON.parse(fs.readFileSync(vitestJsonPath, 'utf8'));
    for (const suite of vJson.testResults || []) {
      const layerName = classifyVitestSuite(suite.name || '');
      const layerStats = ensureLayer(layerName);
      const suiteDur = Math.max(0, (suite.endTime || 0) - (suite.startTime || 0));
      layerStats.durationMs += suiteDur;

      for (const t of suite.assertionResults || []) {
        layerStats.total++;
        if (t.status === 'passed') {
          layerStats.passed++;
        } else if (t.status === 'skipped' || t.status === 'pending' || t.status === 'todo') {
          layerStats.skipped++;
        } else {
          layerStats.failed++;
          const msg = (t.failureMessages || []).join('\n');
          const { expected, actual } = summarizeExpectedActual(msg, null);
          failures.push({
            layer: layerName,
            project: 'vitest-jsdom',
            testName: t.fullName || t.title,
            expected,
            actual,
            inputFile: inferInputFile(layerName, t.fullName || t.title, msg),
            screenshotPath: null,
            logPath: relPath(suite.name)
          });
        }
      }
    }
  } else {
    const fallback = ensureLayer('Layer A: Unit (Oracle)');
    fallback.total = 1;
    fallback.failed = 1;
    failures.push({
      layer: 'Layer A: Unit (Oracle)',
      project: 'vitest-jsdom',
      testName: 'Vitest execution',
      expected: 'Vitest JSON report generated',
      actual: `Vitest failed to emit JSON output (exit code ${vitestRun.status})`,
      inputFile: 'N/A',
      screenshotPath: null,
      logPath: null
    });
  }

  // Parse Playwright E2E JSON
  const e2eJsonPath = path.join(E2E_DIR, '.results/e2e-results.json');
  let e2eData = null;
  if (fs.existsSync(e2eJsonPath)) {
    e2eData = JSON.parse(fs.readFileSync(e2eJsonPath, 'utf8'));
    for (const t of e2eData.tests || []) {
      const layerName = classifyE2ELayer(t.title || '');
      const layerStats = ensureLayer(layerName);
      layerStats.total++;
      layerStats.durationMs += t.durationMs || 0;
      if (t.status === 'passed') {
        layerStats.passed++;
      } else if (t.status === 'skipped') {
        layerStats.skipped++;
      } else {
        layerStats.failed++;
        let finding = null;
        if (t.metrics?.mobileLayout) finding = { type: 'mobileLayout', data: t.metrics.mobileLayout };
        else if (t.metrics?.a11y) finding = { type: 'a11y', data: t.metrics.a11y };

        const { expected, actual } = summarizeExpectedActual(t.error, finding);
        const slug = `${t.project}-${sanitizeSlug(t.title || '')}`;
        const candidateLog = path.join(E2E_DIR, '.results/logs', `${slug}.console.json`);
        const shot = t.screenshots?.[1] || t.screenshots?.[0] || null;
        failures.push({
          layer: layerName,
          project: t.project,
          testName: t.title,
          expected,
          actual,
          inputFile: inferInputFile(layerName, t.title || '', t.error || ''),
          screenshotPath: shot ? relPath(shot) : null,
          logPath: fs.existsSync(candidateLog) ? relPath(candidateLog) : relPath(e2eJsonPath)
        });
      }
    }
  } else {
    const fallback = ensureLayer('Layer C: E2E User Flows');
    fallback.total = 1;
    fallback.failed = 1;
    failures.push({
      layer: 'Layer C: E2E User Flows',
      project: 'playwright',
      testName: 'Playwright execution',
      expected: 'e2e-results.json generated',
      actual: `Playwright failed to emit e2e-results.json (exit code ${e2eRun.status})`,
      inputFile: 'N/A',
      screenshotPath: null,
      logPath: null
    });
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });

  const layers = Array.from(layersMap.values()).map(l => ({
    ...l,
    durationMs: Math.round(l.durationMs)
  }));

  const totals = layers.reduce(
    (acc, l) => {
      acc.total += l.total;
      acc.passed += l.passed;
      acc.failed += l.failed;
      acc.skipped += l.skipped;
      acc.durationMs += l.durationMs;
      return acc;
    },
    { total: 0, passed: 0, failed: 0, skipped: 0, durationMs: 0 }
  );

  const browserMatrix = e2eData?.browserMatrix?.engines || {};
  const unavailableBrowsers = Object.values(browserMatrix)
    .filter(b => b && b.available === false)
    .map(b => `${b.engine}: ${b.error || 'unavailable'}`);

  const knownGaps = [
    {
      area: 'CMYK JPEG decoding in browser E2E',
      status: 'Failed in Node / Not tested in E2E',
      reason: 'Layer B showed @jsquash/jpeg MozJPEG WASM rejects CMYK JPEGs ("Unsupported color conversion request"). Browser-native createImageBitmap() handling of color-cmyk.jpg across Chromium/Firefox/WebKit was not included in the E2E suite.'
    },
    {
      area: 'HEIC real-file decoding',
      status: 'Untested with real image fixture',
      reason: 'HEIC decoding depends on host OS/browser codecs (supported natively in Safari/macOS, typically unsupported in headless Chromium/Firefox); only magic-byte detection and error messaging are covered by unit tests.'
    },
    {
      area: 'WebP real-image pipeline',
      status: 'Untested in Layer B / E2E',
      reason: 'WebP signature detection is unit-tested, while real decode/export fixtures in tests/fixtures/ cover JPG and PNG only.'
    },
    {
      area: 'Dark theme & mobile viewport axe-core audit',
      status: 'Untested',
      reason: 'Layer D axe-core WCAG 2.0/2.1 AA scan ran in the default theme at 1366x768 desktop viewport; Dark theme contrast and mobile 375x667 axe scans were not separately executed.'
    },
    {
      area: 'Physical mobile device & physical print verification',
      status: 'Simulated only',
      reason: 'Mobile layout was tested via 375x667 Playwright viewport emulation (no physical touchscreen pinch/drag), and DPI outputs were verified digitally via Pillow metadata rather than physical 300 DPI printing.'
    },
    {
      area: 'Official government portal rules verification',
      status: 'Requires manual review',
      reason: 'Preset dimensions, DPI, max KB, and background colors are verified against passport-presets.config.ts and independent mm/in->px math, not live external government portal specifications.'
    },
    ...(unavailableBrowsers.length > 0
      ? [{
          area: 'Unavailable browser engines',
          status: 'Skipped',
          reason: unavailableBrowsers.join('; ')
        }]
      : [])
  ];

  const presets = loadBuiltInPresetsFromConfig();

  const finishedAt = new Date().toISOString();
  const reportJson = {
    generatedAt: finishedAt,
    startedAt,
    overallPassed: totals.failed === 0 && fixtureRun.status === 0 && vitestRun.status === 0 && e2eRun.status === 0,
    totals,
    layers,
    browserMatrix: e2eData?.browserMatrix || null,
    performanceSummary: e2eData?.findings?.performance || [],
    oracleDownloads: e2eData?.findings?.oracleVerification || [],
    failures,
    knownGaps,
    presetsToVerifyManually: presets
  };

  const jsonOutPath = path.join(REPORT_DIR, 'report.json');
  fs.writeFileSync(jsonOutPath, JSON.stringify(reportJson, null, 2));

  // Build Markdown report
  const md = [];
  md.push('# Passport & ID Photo Resizer (`tool-passport-photo`) — Verification Report');
  md.push('');
  md.push(`- **Generated:** ${finishedAt}`);
  md.push(`- **Overall Status:** ${reportJson.overallPassed ? 'PASS' : 'FAIL (real defects surfaced — zero tolerances loosened)'}`);
  md.push(`- **Totals:** ${totals.passed}/${totals.total} passed, ${totals.failed} failed, ${totals.skipped} skipped`);
  md.push(`- **Python Oracle:** \`${relPath(PYTHON_BIN)} tests/verify_output.py\``);
  md.push('');

  md.push('## Results by Layer');
  md.push('');
  md.push('| Layer | Total | Passed | Failed | Skipped | Duration |');
  md.push('|---|---:|---:|---:|---:|---:|');
  for (const l of layers) {
    md.push(`| ${l.layer} | ${l.total} | ${l.passed} | ${l.failed} | ${l.skipped} | ${(l.durationMs / 1000).toFixed(2)}s |`);
  }
  md.push(`| **Total** | **${totals.total}** | **${totals.passed}** | **${totals.failed}** | **${totals.skipped}** | **${(totals.durationMs / 1000).toFixed(2)}s** |`);
  md.push('');

  if (e2eData?.browserMatrix?.engines) {
    md.push('## E2E Browser Matrix & Performance');
    md.push('');
    md.push('| Browser | Version | Available | E2E Passed | E2E Failed | 12 MP Processing | Blob Leak (After Start Over) |');
    md.push('|---|---|---|---:|---:|---:|---:|');
    for (const [eng, info] of Object.entries(e2eData.browserMatrix.engines)) {
      const proj = e2eData.byProject?.[eng] || { passed: 0, failed: 0 };
      const perf = (e2eData.findings?.performance || []).find(p => p.project === eng);
      const perfStr = perf ? `${perf.processing12MpMs} ms (< ${perf.thresholdMs} ms)` : 'N/A';
      const blobStr = perf ? `${perf.blobTrackerAfterStartOver?.activeCount ?? '?'} active` : 'N/A';
      md.push(`| ${eng} | ${info.version || 'N/A'} | ${info.available ? 'Yes' : 'No'} | ${proj.passed} | ${proj.failed} | ${perfStr} | ${blobStr} |`);
    }
    md.push('');
  }

  md.push('## Exact Failures');
  md.push('');
  if (failures.length === 0) {
    md.push('None — all executed checks passed.');
  } else {
    for (let i = 0; i < failures.length; i++) {
      const f = failures[i];
      md.push(`### ${i + 1}. [${f.layer}] ${f.testName} (${f.project})`);
      md.push(`- **Expected:** ${f.expected}`);
      md.push(`- **Actual:** ${f.actual}`);
      md.push(`- **Input File:** \`${f.inputFile}\``);
      md.push(`- **Screenshot:** ${f.screenshotPath ? `\`${f.screenshotPath}\`` : 'N/A (non-browser test)'}`);
      md.push(`- **Log / Source:** ${f.logPath ? `\`${f.logPath}\`` : 'N/A'}`);
      md.push('');
    }
  }

  md.push('## Known Gaps');
  md.push('');
  md.push('| Area | Status | Reason |');
  md.push('|---|---|---|');
  for (const g of knownGaps) {
    md.push(`| ${g.area} | ${g.status} | ${g.reason} |`);
  }
  md.push('');

  md.push(`## Preset Values to Verify Manually (All ${presets.length} Built-In Presets)`);
  md.push('');
  md.push('Verify these configured values in `src/config/passport-presets.config.ts` against current official government portal specifications:');
  md.push('');
  md.push('| # | Preset ID | Label | Country / Region | Physical Size | Pixels @ 300 DPI | Default Max KB | Background Hint | Hex |');
  md.push('|---:|---|---|---|---|---|---:|---|---|');
  presets.forEach((p, idx) => {
    md.push(`| ${idx + 1} | \`${p.id}\` | ${p.label} | ${p.countryOrRegion} | ${p.width} × ${p.height} ${p.unit} | ${p.pixelsAtDefaultDpi} | ${p.defaultMaxSizeKb} KB | ${p.backgroundLabel} | \`${p.backgroundColorHex}\` |`);
  });
  md.push('');

  const mdOutPath = path.join(REPORT_DIR, 'report.md');
  fs.writeFileSync(mdOutPath, md.join('\n'));

  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(`  Unified Passport Photo Test Summary: ${totals.passed}/${totals.total} passed, ${totals.failed} failed, ${totals.skipped} skipped`);
  console.log(`  Report MD:   ${relPath(mdOutPath)}`);
  console.log(`  Report JSON: ${relPath(jsonOutPath)}`);
  console.log('════════════════════════════════════════════════════════════════\n');

  process.exit(reportJson.overallPassed ? 0 : 1);
}

main();
