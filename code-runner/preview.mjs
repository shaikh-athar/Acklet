// code-runner/preview.mjs
// Manages ephemeral, --network none live web preview containers (Express, Flask, FastAPI, Spring Boot).
// Requests to /preview/<sessionId>/* are reverse-proxied into the container's loopback via docker exec,
// guaranteeing ZERO outbound internet access, ZERO host access, and ZERO cross-session port access.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const MAX_TTL_MS = 15 * 60 * 1000;
const sessions = new Map();

const NODE_LOOPBACK_CLIENT = `
const http = require('node:http');
const [, port, method, targetPath, hdrJson] = process.argv;
const headers = JSON.parse(hdrJson || '{}');
const chunks = [];
process.stdin.on('data', c => chunks.push(c));
process.stdin.on('end', () => {
  const body = Buffer.concat(chunks);
  if (body.length) headers['content-length'] = body.length;
  const req = http.request({ hostname: '127.0.0.1', port: Number(port), path: targetPath, method, headers, timeout: 10000 }, res => {
    const resChunks = [];
    res.on('data', c => resChunks.push(c));
    res.on('end', () => {
      const out = { status: res.statusCode || 200, headers: res.headers, bodyBase64: Buffer.concat(resChunks).toString('base64') };
      process.stdout.write(JSON.stringify(out));
    });
  });
  req.on('error', e => { process.stderr.write(e.message); process.exit(2); });
  req.on('timeout', () => { req.destroy(); process.stderr.write('timeout'); process.exit(3); });
  if (body.length) req.write(body);
  req.end();
});
`;

const PYTHON_LOOPBACK_CLIENT = `
import sys, json, base64, urllib.request, urllib.error
port, method, target_path, hdr_json = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
headers = json.loads(hdr_json or '{}')
body = sys.stdin.buffer.read() or None
req = urllib.request.Request(f'http://127.0.0.1:{port}{target_path}', data=body, headers=headers, method=method)
try:
    with urllib.request.urlopen(req, timeout=10) as res:
        data = res.read()
        print(json.dumps({'status': res.status, 'headers': dict(res.headers), 'bodyBase64': base64.b64encode(data).decode('ascii')}))
except urllib.error.HTTPError as e:
    data = e.read()
    print(json.dumps({'status': e.code, 'headers': dict(e.headers), 'bodyBase64': base64.b64encode(data).decode('ascii')}))
except Exception as e:
    sys.stderr.write(str(e))
    sys.exit(2)
`;

const SH_WGET_HEALTH = (port) => `wget -q -O /dev/null http://127.0.0.1:${port}/ 2>/dev/null || wget -q -O /dev/null http://127.0.0.1:${port}/api/hello 2>/dev/null`;

// Minimal Java loopback forwarder helper is unavailable without javac; Spring Boot image uses Alpine BusyBox wget/nc.
const JAVA_HTTP_CLIENT_SH = (port, method, targetPath) =>
  `wget -q -S -O /tmp/_resp.bin --timeout=10 ${method === 'POST' ? '--post-data="$(cat)"' : ''} http://127.0.0.1:${port}${targetPath} 2>/tmp/_hdr.txt; rc=$?; if [ $rc -ne 0 ] && [ ! -s /tmp/_resp.bin ]; then cat /tmp/_hdr.txt >&2; exit 2; fi; cat /tmp/_hdr.txt >&2; cat /tmp/_resp.bin`;

function killContainerSync(name) {
  try {
    const p = spawn('docker', ['rm', '-f', name], { stdio: 'ignore' });
    p.on('error', () => {});
  } catch {}
}

export function listPreviewSessions() {
  return [...sessions.values()].map((s) => ({
    sessionId: s.sessionId,
    language: s.language,
    status: s.status,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
  }));
}

export async function stopPreviewSession(sessionId) {
  const s = sessions.get(sessionId);
  if (!s) return false;
  sessions.delete(sessionId);
  clearTimeout(s.ttlTimer);
  killContainerSync(s.containerName);
  if (s.tmpDir) {
    await fs.rm(s.tmpDir, { recursive: true, force: true }).catch(() => {});
  }
  return true;
}

export async function stopAllPreviewSessions() {
  const ids = [...sessions.keys()];
  await Promise.all(ids.map((id) => stopPreviewSession(id)));
}

function parseErrorLine(stderr, regex) {
  if (!stderr || !regex) return null;
  const m = regex.exec(stderr);
  return m ? Number(m[1]) || null : null;
}

function execInContainer(containerName, args, stdinBuf = null, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const child = spawn('docker', ['exec', '-i', containerName, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch {}
      resolve({ code: 124, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString('utf8') || 'timeout' });
    }, timeoutMs);
    child.stdout.on('data', (c) => out.push(c));
    child.stderr.on('data', (c) => err.push(c));
    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: 1, stdout: Buffer.alloc(0), stderr: e.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString('utf8') });
    });
    if (stdinBuf && stdinBuf.length) child.stdin.write(stdinBuf);
    child.stdin.end();
  });
}

async function waitForHealth(session, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!sessions.has(session.sessionId)) {
      return { ok: false, reason: 'stopped' };
    }
    if (session.exited) {
      return { ok: false, reason: 'exited' };
    }
    let check;
    if (session.proxyMode === 'node') {
      check = await execInContainer(
        session.containerName,
        ['node', '-e', `require('node:http').get('http://127.0.0.1:${session.port}/', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1));`],
        null,
        3000
      );
    } else if (session.proxyMode === 'python') {
      check = await execInContainer(
        session.containerName,
        ['python3', '-c', `import urllib.request, sys; r=urllib.request.urlopen('http://127.0.0.1:${session.port}/', timeout=2); sys.exit(0 if r.status < 500 else 1)`],
        null,
        3000
      );
    } else {
      check = await execInContainer(session.containerName, ['sh', '-c', SH_WGET_HEALTH(session.port)], null, 3000);
    }
    if (check.code === 0) return { ok: true };
    await new Promise((r) => setTimeout(r, 450));
  }
  return { ok: false, reason: 'timeout' };
}

export async function startPreviewSession(lang, code, ttlMs = MAX_TTL_MS, publicBaseUrl = 'http://localhost:5050') {
  const sessionId = crypto.randomBytes(8).toString('hex');
  const containerName = `acklet-prev-${lang.id}-${sessionId}`;
  const effectiveTtl = Math.max(2000, Math.min(Number(ttlMs) || MAX_TTL_MS, MAX_TTL_MS));
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'acklet-prev-'));
  const start = Date.now();

  try {
    await fs.chmod(tmpDir, 0o755);
    await fs.writeFile(path.join(tmpDir, lang.fileName), code, { encoding: 'utf8', mode: 0o644 });

    const envArgs = (lang.env || []).flatMap((e) => ['-e', e]);
    const dockerArgs = [
      'run',
      '--rm',
      '--name', containerName,
      '--network', 'none',
      '--memory', lang.memory,
      '--memory-swap', lang.memory,
      '--cpus', lang.cpus || '1.0',
      '--pids-limit', '128',
      '--read-only',
      '--tmpfs', '/tmp:rw,exec,size=256m',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--user', '1000:1000',
      ...envArgs,
      '-v', `${tmpDir}:/code:ro`,
      '-w', '/code',
      lang.image,
      'sh', '-c', lang.cmd,
    ];

    const child = spawn('docker', dockerArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    const session = {
      sessionId,
      language: lang.id,
      containerName,
      tmpDir,
      port: lang.port,
      proxyMode: lang.proxyMode,
      status: 'starting',
      stdout: '',
      stderr: '',
      exited: false,
      exitCode: null,
      createdAt: Date.now(),
      expiresAt: Date.now() + effectiveTtl,
      ttlTimer: null,
    };

    child.stdout.on('data', (c) => {
      if (session.stdout.length < 64 * 1024) session.stdout += c.toString('utf8');
    });
    child.stderr.on('data', (c) => {
      if (session.stderr.length < 64 * 1024) session.stderr += c.toString('utf8');
    });
    child.on('close', (exitCode) => {
      session.exited = true;
      session.exitCode = exitCode ?? 1;
      if (session.status === 'starting') session.status = 'error';
    });

    session.ttlTimer = setTimeout(() => {
      void stopPreviewSession(sessionId);
    }, effectiveTtl);

    sessions.set(sessionId, session);

    const health = await waitForHealth(session, lang.timeoutMs);
    if (!health.ok) {
      const errText = (session.stderr || session.stdout || `Server failed to start (${health.reason}) within ${Math.round(lang.timeoutMs / 1000)}s.`).trim();
      const errLine = parseErrorLine(errText, lang.errorRegex);
      await stopPreviewSession(sessionId);
      return {
        status: health.reason === 'timeout' ? 'timeout' : 'error',
        stdout: session.stdout.slice(0, 8192),
        stderr: errText.slice(0, 32768),
        exitCode: session.exitCode || (health.reason === 'timeout' ? 124 : 1),
        runtimeMs: Date.now() - start,
        memory: null,
        errorLine: errLine,
        errorFile: lang.fileName,
      };
    }

    session.status = 'running';
    return {
      status: 'ok',
      stdout: `Server running on preview port ${lang.port}.`,
      stderr: '',
      exitCode: 0,
      runtimeMs: Date.now() - start,
      memory: null,
      errorLine: null,
      errorFile: null,
      previewSessionId: sessionId,
      previewUrl: `${publicBaseUrl}/preview/${sessionId}/`,
      ttlMs: effectiveTtl,
    };
  } catch (err) {
    await stopPreviewSession(sessionId);
    return {
      status: 'error',
      stdout: '',
      stderr: err.message,
      exitCode: 1,
      runtimeMs: Date.now() - start,
      memory: null,
      errorLine: null,
      errorFile: lang.fileName,
    };
  }
}

function injectBaseTag(html, sessionId) {
  const baseTag = `<base href="/preview/${sessionId}/">`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}`);
  }
  return `${baseTag}\n${html}`;
}

function setProxyCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

export async function proxyPreviewRequest(req, res, sessionId, subPath) {
  setProxyCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Strictly block path traversal or outside-prefix access
  const decoded = decodeURIComponent(subPath || '/');
  if (!/^[a-f0-9]{16}$/.test(sessionId) || decoded.includes('..') || decoded.includes('\0')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden preview path');
    return;
  }

  const session = sessions.get(sessionId);
  if (!session || session.status !== 'running') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Preview session not found or stopped.' }));
    return;
  }

  const safePath = decoded.startsWith('/') ? decoded : `/${decoded}`;
  const reqBodyChunks = [];
  for await (const chunk of req) reqBodyChunks.push(chunk);
  const reqBody = Buffer.concat(reqBodyChunks);
  const forwardHeaders = {};
  if (req.headers['content-type']) forwardHeaders['content-type'] = req.headers['content-type'];
  if (req.headers['accept']) forwardHeaders['accept'] = req.headers['accept'];

  if (session.proxyMode === 'node') {
    const r = await execInContainer(
      session.containerName,
      ['node', '-e', NODE_LOOPBACK_CLIENT, String(session.port), req.method || 'GET', safePath, JSON.stringify(forwardHeaders)],
      reqBody
    );
    if (r.code !== 0) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Preview server unreachable', detail: r.stderr }));
      return;
    }
    const parsed = JSON.parse(r.stdout.toString('utf8'));
    let bodyBuf = Buffer.from(parsed.bodyBase64, 'base64');
    const ctype = String(parsed.headers?.['content-type'] || 'application/octet-stream');
    if (ctype.includes('text/html')) {
      bodyBuf = Buffer.from(injectBaseTag(bodyBuf.toString('utf8'), sessionId), 'utf8');
    }
    res.writeHead(parsed.status, { 'Content-Type': ctype, 'Content-Length': bodyBuf.length });
    res.end(bodyBuf);
    return;
  }

  if (session.proxyMode === 'python') {
    const r = await execInContainer(
      session.containerName,
      ['python3', '-c', PYTHON_LOOPBACK_CLIENT, String(session.port), req.method || 'GET', safePath, JSON.stringify(forwardHeaders)],
      reqBody
    );
    if (r.code !== 0) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Preview server unreachable', detail: r.stderr }));
      return;
    }
    const parsed = JSON.parse(r.stdout.toString('utf8'));
    let bodyBuf = Buffer.from(parsed.bodyBase64, 'base64');
    const ctype = String(parsed.headers?.['Content-Type'] || parsed.headers?.['content-type'] || 'application/octet-stream');
    if (ctype.includes('text/html')) {
      bodyBuf = Buffer.from(injectBaseTag(bodyBuf.toString('utf8'), sessionId), 'utf8');
    }
    res.writeHead(parsed.status, { 'Content-Type': ctype, 'Content-Length': bodyBuf.length });
    res.end(bodyBuf);
    return;
  }

  // Spring Boot (Alpine BusyBox wget fallback)
  const r = await execInContainer(
    session.containerName,
    ['sh', '-c', JAVA_HTTP_CLIENT_SH(session.port, req.method || 'GET', safePath)],
    reqBody
  );
  if (r.code !== 0 && r.stdout.length === 0) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Preview server unreachable', detail: r.stderr }));
    return;
  }
  const statusMatch = /HTTP\/\d\.\d\s+(\d{3})/.exec(r.stderr);
  const ctypeMatch = /Content-Type:\s*([^\r\n]+)/i.exec(r.stderr);
  const status = statusMatch ? Number(statusMatch[1]) : 200;
  const ctype = ctypeMatch ? ctypeMatch[1].trim() : 'text/plain; charset=utf-8';
  let bodyBuf = r.stdout;
  if (ctype.includes('text/html')) {
    bodyBuf = Buffer.from(injectBaseTag(bodyBuf.toString('utf8'), sessionId), 'utf8');
  }
  res.writeHead(status, { 'Content-Type': ctype, 'Content-Length': bodyBuf.length });
  res.end(bodyBuf);
}
