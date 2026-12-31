// code-runner/server.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { SERVER_LANGUAGES, PREVIEW_LANGUAGES, listPublicLanguages } from './languages.mjs';
import { executeInDocker, startStreamingDocker } from './runner.mjs';
import { startPreviewSession, stopPreviewSession, stopAllPreviewSessions, proxyPreviewRequest, listPreviewSessions } from './preview.mjs';
import { DB_ENGINES, startDbSession, runDbQuery, resetDbSession, stopDbSession, stopAllDbSessions, listDbSessions } from './db-session.mjs';

const PORT = Number(process.env.CODE_RUNNER_PORT || 5050);
const HOST = process.env.CODE_RUNNER_HOST || '127.0.0.1';
const MAX_CODE_BYTES = 512 * 1024;
const MAX_STDIN_BYTES = 16 * 1024;
const MAX_TOTAL_PAYLOAD_BYTES = 2 * 1024 * 1024;
const MAX_CONCURRENT = 4;

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function validateProjectPayload(code, stdin, files) {
  const codeBytes = Buffer.byteLength(code, 'utf8');
  if (codeBytes > MAX_CODE_BYTES) {
    return `Code exceeds ${formatBytes(MAX_CODE_BYTES)} limit (${formatBytes(codeBytes)}).`;
  }
  const stdinBytes = Buffer.byteLength(stdin, 'utf8');
  if (stdinBytes > MAX_STDIN_BYTES) {
    return `Input (stdin) exceeds ${formatBytes(MAX_STDIN_BYTES)} limit (${formatBytes(stdinBytes)}).`;
  }
  let filesBytes = 0;
  let codeInFiles = false;
  if (Array.isArray(files)) {
    for (const file of files) {
      if (!file || typeof file.code !== 'string') continue;
      if (file.code === code) codeInFiles = true;
      const fBytes = Buffer.byteLength(file.code, 'utf8');
      if (fBytes > MAX_CODE_BYTES) {
        const label = typeof file.filename === 'string' && file.filename.trim() ? file.filename.trim() : 'File';
        return `${label} exceeds ${formatBytes(MAX_CODE_BYTES)} limit (${formatBytes(fBytes)}).`;
      }
      filesBytes += fBytes;
    }
  }
  const totalBytes = stdinBytes + (Array.isArray(files) ? filesBytes + (codeInFiles ? 0 : codeBytes) : codeBytes);
  if (totalBytes > MAX_TOTAL_PAYLOAD_BYTES) {
    return `Total project payload exceeds ${formatBytes(MAX_TOTAL_PAYLOAD_BYTES)} limit (${formatBytes(totalBytes)}).`;
  }
  return null;
}

const ALLOWED_ORIGINS = new Set([
  'http://tools.localhost:4202',
  'http://localhost:4202',
]);

let activeRuns = 0;

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(raw),
  });
  res.end(raw);
}

function readJsonBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    const hardCap = limitBytes + 4 * 1024 * 1024;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (tooLarge) {
        if (total > hardCap) req.destroy();
        return;
      }
      if (total > limitBytes) {
        tooLarge = true;
        chunks.length = 0;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', (err) => {
      if (!tooLarge) reject(err);
    });
  });
}

const server = http.createServer(async (req, res) => {
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { ok: true, activeRuns, maxConcurrent: MAX_CONCURRENT });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/languages') {
    sendJson(res, 200, {
      languages: listPublicLanguages(),
      previewLanguages: Object.keys(PREVIEW_LANGUAGES),
      dbEngines: Object.keys(DB_ENGINES),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/sessions') {
    sendJson(res, 200, { preview: listPreviewSessions(), db: listDbSessions() });
    return;
  }

  // Reverse proxy for live preview apps: /preview/<sessionId>/*
  const prevMatch = /^\/preview\/([a-f0-9]{16})(\/.*)?$/.exec(url.pathname);
  if (prevMatch) {
    await proxyPreviewRequest(req, res, prevMatch[1], `${prevMatch[2] || '/'}${url.search}`);
    return;
  }
  if (url.pathname.startsWith('/preview/') && !['/preview/start', '/preview/stop'].includes(url.pathname)) {
    sendJson(res, 403, { error: 'Invalid preview session path.' });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/preview/start') {
    let body;
    try {
      body = await readJsonBody(req, MAX_TOTAL_PAYLOAD_BYTES);
    } catch (err) {
      const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      sendJson(res, status, {
        error: status === 413
          ? `Request exceeds ${formatBytes(MAX_TOTAL_PAYLOAD_BYTES)} limit.`
          : 'Invalid JSON body.',
      });
      return;
    }
    const langId = String(body.language || '').trim().toLowerCase();
    const lang = PREVIEW_LANGUAGES[langId];
    if (!lang) {
      sendJson(res, 400, { error: `Unsupported preview language: ${langId}` });
      return;
    }
    const code = typeof body.code === 'string' ? body.code : '';
    if (!code.trim()) {
      sendJson(res, 400, { error: 'Code must not be empty.' });
      return;
    }
    const limitError = validateProjectPayload(code, '', null);
    if (limitError) {
      sendJson(res, 413, { error: limitError });
      return;
    }
    const result = await startPreviewSession(lang, code, body.ttlMs, `http://localhost:${PORT}`);
    sendJson(res, 200, result);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/preview/stop') {
    const body = await readJsonBody(req, 4096).catch(() => ({}));
    const ok = await stopPreviewSession(String(body.sessionId || ''));
    sendJson(res, 200, { ok });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/db/start') {
    const body = await readJsonBody(req, 4096).catch(() => ({}));
    const engine = String(body.engine || body.language || '').trim().toLowerCase();
    if (!DB_ENGINES[engine]) {
      sendJson(res, 400, { error: `Unsupported DB engine: ${engine}` });
      return;
    }
    try {
      const started = await startDbSession(engine, body.ttlMs);
      sendJson(res, 200, started);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/db/query') {
    let body;
    try {
      body = await readJsonBody(req, MAX_CODE_BYTES + 8192);
    } catch (err) {
      const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      sendJson(res, status, {
        error: status === 413
          ? `Query exceeds ${formatBytes(MAX_CODE_BYTES)} limit.`
          : 'Invalid JSON body.',
      });
      return;
    }
    const engine = String(body.engine || body.language || '').trim().toLowerCase();
    if (!DB_ENGINES[engine]) {
      sendJson(res, 400, { error: `Unsupported DB engine: ${engine}` });
      return;
    }
    const query = String(body.query || body.code || '');
    const queryBytes = Buffer.byteLength(query, 'utf8');
    if (queryBytes > MAX_CODE_BYTES) {
      sendJson(res, 413, {
        error: `Query exceeds ${formatBytes(MAX_CODE_BYTES)} limit (${formatBytes(queryBytes)}).`,
      });
      return;
    }
    try {
      const result = await runDbQuery(engine, body.sessionId || null, query);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { status: 'error', stdout: '', stderr: err.message, exitCode: 1, runtimeMs: 0, memory: null, errorLine: null, errorFile: null });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/db/reset') {
    const body = await readJsonBody(req, 4096).catch(() => ({}));
    const engine = String(body.engine || body.language || '').trim().toLowerCase();
    if (!DB_ENGINES[engine]) {
      sendJson(res, 400, { error: `Unsupported DB engine: ${engine}` });
      return;
    }
    try {
      const reset = await resetDbSession(engine, body.sessionId || null);
      sendJson(res, 200, reset);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/db/stop') {
    const body = await readJsonBody(req, 4096).catch(() => ({}));
    const ok = await stopDbSession(String(body.sessionId || ''));
    sendJson(res, 200, { ok });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/execute') {
    if (activeRuns >= MAX_CONCURRENT) {
      sendJson(res, 503, { error: 'Runner is busy. Please try again in a moment.' });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req, MAX_TOTAL_PAYLOAD_BYTES * 2);
    } catch (err) {
      const code = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      sendJson(res, code, {
        error: code === 413
          ? `Total payload exceeds ${formatBytes(MAX_TOTAL_PAYLOAD_BYTES)} limit.`
          : 'Invalid JSON body.',
      });
      return;
    }

    const langId = String(body.language || '').trim().toLowerCase();
    const lang = SERVER_LANGUAGES[langId];
    if (!lang) {
      sendJson(res, 400, { error: `Unsupported server language: ${langId}` });
      return;
    }

    const code = typeof body.code === 'string' ? body.code : '';
    const stdin = typeof body.stdin === 'string' ? body.stdin : '';
    const files = Array.isArray(body.files) ? body.files : null;

    if (!code.trim()) {
      sendJson(res, 400, { error: 'Code must not be empty.' });
      return;
    }
    const limitError = validateProjectPayload(code, stdin, files);
    if (limitError) {
      sendJson(res, 413, { error: limitError });
      return;
    }

    activeRuns += 1;
    try {
      const result = await executeInDocker(lang, code, stdin, files);
      sendJson(res, 200, result);
    } finally {
      activeRuns = Math.max(0, activeRuns - 1);
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

function encodeWsText(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function attachWsHandler(socket, req) {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );

  let session = null;
  let buf = Buffer.alloc(0);

  const send = (obj) => {
    if (!socket.destroyed) {
      socket.write(encodeWsText(JSON.stringify(obj)));
    }
  };

  const stopSession = () => {
    if (session) {
      session.kill();
      session = null;
    }
  };

  const handleMessage = (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === 'run') {
      stopSession();
      if (activeRuns >= MAX_CONCURRENT) {
        send({ type: 'stderr', data: 'Runner is busy. Please try again in a moment.\n' });
        send({ type: 'exit', code: 1, killed: false });
        return;
      }
      const langId = String(msg.language || '').trim().toLowerCase();
      const lang = SERVER_LANGUAGES[langId];
      const code = typeof msg.code === 'string' ? msg.code : '';
      if (!lang || !code.trim()) {
        send({ type: 'stderr', data: `Unsupported or empty code for: ${langId}\n` });
        send({ type: 'exit', code: 1, killed: false });
        return;
      }
      const files = Array.isArray(msg.files) ? msg.files : null;
      const limitError = validateProjectPayload(code, '', files);
      if (limitError) {
        send({ type: 'stderr', data: `${limitError}\n` });
        send({ type: 'exit', code: 1, killed: false });
        return;
      }
      activeRuns += 1;
      let decremented = false;
      const done = () => {
        if (!decremented) {
          decremented = true;
          activeRuns = Math.max(0, activeRuns - 1);
        }
      };
      send({ type: 'started', language: langId });
      session = startStreamingDocker(lang, code, {
        onStdout: (data) => send({ type: 'stdout', data }),
        onStderr: (data) => send({ type: 'stderr', data }),
        onExit: (codeNum, killed) => {
          session = null;
          done();
          send({ type: 'exit', code: codeNum, killed });
        },
      }, files);
      return;
    }

    if (msg.type === 'stdin' && typeof msg.data === 'string' && session) {
      session.writeStdin(msg.data);
      return;
    }

    if (msg.type === 'kill') {
      stopSession();
    }
  };

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) break;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) break;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      const frameLen = offset + (masked ? 4 : 0) + len;
      if (buf.length < frameLen) break;
      const mask = masked ? buf.subarray(offset, offset + 4) : null;
      const payload = buf.subarray(offset + (masked ? 4 : 0), frameLen);
      buf = buf.subarray(frameLen);

      if (opcode === 0x08) {
        stopSession();
        socket.end();
        return;
      }
      if (opcode === 0x09) {
        // Ping -> Pong
        if (!socket.destroyed) socket.write(Buffer.from([0x8a, 0x00]));
        continue;
      }
      if (opcode === 0x01) {
        const unmasked = Buffer.alloc(payload.length);
        for (let i = 0; i < payload.length; i += 1) {
          unmasked[i] = mask ? payload[i] ^ mask[i & 3] : payload[i];
        }
        handleMessage(unmasked.toString('utf8'));
      }
    }
  });

  socket.on('close', stopSession);
  socket.on('error', stopSession);
}

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const origin = req.headers.origin;
  if (url.pathname !== '/ws/shell' || (origin && !ALLOWED_ORIGINS.has(origin))) {
    socket.destroy();
    return;
  }
  attachWsHandler(socket, req);
});

server.listen(PORT, HOST, () => {
  console.log(`[code-runner] Listening on http://${HOST}:${PORT} (WS: /ws/shell, Preview: /preview/*, DB: /db/*, CORS: ${[...ALLOWED_ORIGINS].join(', ')})`);
});

const shutdown = async () => {
  await Promise.all([stopAllPreviewSessions(), stopAllDbSessions()]);
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
