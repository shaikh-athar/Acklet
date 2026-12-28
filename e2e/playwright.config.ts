import { defineConfig } from '../client/node_modules/@playwright/test/index.js';
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(__dirname, '..');

const cachedChromeArm64 = '/Users/ayaz/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const cachedChromeX64 = '/Users/ayaz/Library/Caches/ms-playwright/chromium-1255/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const executablePath = fs.existsSync(cachedChromeArm64)
  ? cachedChromeArm64
  : fs.existsSync(cachedChromeX64)
    ? cachedChromeX64
    : undefined;

const SWEEP_PORT = process.env.SWEEP_PORT || '4210';
const DIST_INDEX = path.join(REPO_ROOT, 'client', 'dist', 'acklet-portal', 'browser', 'index.html');
const USE_NG_SERVE = process.env.SWEEP_USE_NG_SERVE === '1' || !fs.existsSync(DIST_INDEX);
const SERVER_CMD = USE_NG_SERVE
  ? `cd client && npx ng serve acklet-portal --host 0.0.0.0 --port ${SWEEP_PORT}`
  : `SWEEP_PORT=${SWEEP_PORT} node e2e/serve-dist.mjs`;

export default defineConfig({
  testDir: __dirname,
  testMatch: /.*\.spec\.ts$/,
  timeout: 180_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_TOOLS_BASE_URL || `http://tools.localhost:${SWEEP_PORT}`,
    viewport: { width: 1366, height: 820 },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    },
  },
  webServer: {
    command: SERVER_CMD,
    url: `http://localhost:${SWEEP_PORT}`,
    reuseExistingServer: !process.env.SWEEP_FRESH_SERVER,
    timeout: USE_NG_SERVE ? 120_000 : 30_000,
    cwd: REPO_ROOT,
  },
});
