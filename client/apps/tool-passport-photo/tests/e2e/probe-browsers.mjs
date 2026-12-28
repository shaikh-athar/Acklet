import { chromium, firefox, webkit } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const resultsDir = path.join(__dirname, '.results');
fs.mkdirSync(resultsDir, { recursive: true });

async function probeEngine(name, browserType) {
  const start = Date.now();
  try {
    const executablePath = browserType.executablePath();
    const browser = await browserType.launch({ headless: true });
    const version = browser.version();
    await browser.close();
    return {
      engine: name,
      available: true,
      version,
      executablePath,
      launchDurationMs: Date.now() - start,
      error: null
    };
  } catch (err) {
    return {
      engine: name,
      available: false,
      version: null,
      executablePath: null,
      launchDurationMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

const matrix = {
  probedAt: new Date().toISOString(),
  engines: {
    chromium: await probeEngine('chromium', chromium),
    firefox: await probeEngine('firefox', firefox),
    webkit: await probeEngine('webkit', webkit)
  }
};

const outPath = path.join(resultsDir, 'browser-matrix.json');
fs.writeFileSync(outPath, JSON.stringify(matrix, null, 2));
console.log(JSON.stringify(matrix, null, 2));
