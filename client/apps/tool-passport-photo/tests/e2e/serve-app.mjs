import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const clientDir = path.resolve(__dirname, '../../../..');
const appSrcDir = path.resolve(__dirname, '../../src');
const distBrowserDir = path.join(clientDir, 'dist', 'tool-passport-photo', 'browser');
const port = Number(process.env.E2E_PORT || 4299);
const host = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf'
};

function newestMtimeMs(dir) {
  let latest = 0;
  if (!fs.existsSync(dir)) return latest;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      latest = Math.max(latest, newestMtimeMs(full));
    } else {
      latest = Math.max(latest, fs.statSync(full).mtimeMs);
    }
  }
  return latest;
}

function ensureBuilt() {
  const indexHtml = path.join(distBrowserDir, 'index.html');
  const forceBuild = process.env.E2E_REBUILD === '1';
  let needsBuild = forceBuild || !fs.existsSync(indexHtml);

  if (!needsBuild) {
    const distMtime = fs.statSync(indexHtml).mtimeMs;
    const srcMtime = newestMtimeMs(appSrcDir);
    if (srcMtime > distMtime) {
      needsBuild = true;
    }
  }

  if (needsBuild) {
    console.log('[e2e-server] Building tool-passport-photo...');
    const res = spawnSync('npx', ['ng', 'build', 'tool-passport-photo'], {
      cwd: clientDir,
      stdio: 'inherit',
      env: process.env
    });
    if (res.status !== 0) {
      process.exit(res.status ?? 1);
    }
  } else {
    console.log('[e2e-server] Using up-to-date build at', distBrowserDir);
  }
}

ensureBuilt();

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${host}:${port}`);
  let relPath = decodeURIComponent(reqUrl.pathname);
  if (relPath === '/') relPath = '/index.html';

  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(distBrowserDir, safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distBrowserDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal server error');
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
});

server.listen(port, host, () => {
  console.log(`[e2e-server] Serving tool-passport-photo at http://${host}:${port}/`);
});

const shutdown = () => {
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
