import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const matrixPath = path.resolve(__dirname, '.results/browser-matrix.json');

function isEngineEnabled(engine: 'chromium' | 'firefox' | 'webkit'): boolean {
  if (!fs.existsSync(matrixPath)) {
    return true;
  }
  try {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const info = matrix?.engines?.[engine];
    return info ? Boolean(info.available) : true;
  } catch {
    return true;
  }
}

const projects = [
  isEngineEnabled('chromium') && {
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      viewport: { width: 1366, height: 768 }
    }
  },
  isEngineEnabled('firefox') && {
    name: 'firefox',
    use: {
      ...devices['Desktop Firefox'],
      viewport: { width: 1366, height: 768 }
    }
  },
  isEngineEnabled('webkit') && {
    name: 'webkit',
    use: {
      ...devices['Desktop Safari'],
      viewport: { width: 1366, height: 768 }
    }
  }
].filter(Boolean) as Array<{ name: string; use: Record<string, unknown> }>;

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.e2e\.spec\.ts/,
  timeout: 60_000,
  expect: {
    timeout: 10_000
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: './.results/playwright-artifacts',
  reporter: [
    ['list'],
    ['./results-reporter.ts']
  ],
  use: {
    baseURL: 'http://127.0.0.1:4299',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true
  },
  projects,
  webServer: {
    command: 'node serve-app.mjs',
    url: 'http://127.0.0.1:4299',
    reuseExistingServer: false,
    timeout: 120_000
  }
});
