// code-runner/test/preview-and-db.test.mjs
// End-to-end API, security, error, reset, and TTL tests for Express, Flask, FastAPI, Spring Boot, PostgreSQL, MySQL, MongoDB.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const BASE = process.env.CODE_RUNNER_URL || 'http://127.0.0.1:5050';
const results = [];

async function test(target, name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    const ms = Date.now() - t0;
    results.push({ target, name, status: 'PASS', ms });
    console.log(`PASS  [${target}] ${name} (${ms}ms)`);
  } catch (err) {
    const ms = Date.now() - t0;
    results.push({ target, name, status: 'FAIL', ms, error: err.message });
    console.error(`FAIL  [${target}] ${name} (${ms}ms): ${err.message}`);
  }
}

const PREVIEW_SAMPLES = {
  express: {
    heading: 'Express Server Ready',
    code: `const express = require('express');
const app = express();
app.get('/', (_req, res) => res.send('<!doctype html><html><head></head><body><h1>Express Server Ready</h1></body></html>'));
app.get('/api/hello', (_req, res) => res.json({ message: 'hello' }));
app.listen(3000, '127.0.0.1');`,
    broken: `const express = require('express');\nfunction broken( {\n`,
  },
  flask: {
    heading: 'Flask Server Ready',
    code: `from flask import Flask, jsonify
app = Flask(__name__)
@app.get("/")
def home():
    return "<!doctype html><html><head></head><body><h1>Flask Server Ready</h1></body></html>"
@app.get("/api/hello")
def hello():
    return jsonify({"message": "hello"})
app.run(host="127.0.0.1", port=5000)`,
    broken: `from flask import Flask\napp = Flask(__name__\n`,
  },
  fastapi: {
    heading: 'FastAPI Server Ready',
    code: `from fastapi import FastAPI
from fastapi.responses import HTMLResponse
app = FastAPI()
@app.get("/", response_class=HTMLResponse)
def home():
    return "<!doctype html><html><head></head><body><h1>FastAPI Server Ready</h1></body></html>"
@app.get("/api/hello")
def hello():
    return {"message": "hello"}`,
    broken: `from fastapi import FastAPI\napp = FastAPI(\n`,
  },
  springboot: {
    heading: 'Spring Boot Ready',
    code: `package com.example.app;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.Map;
@SpringBootApplication
@RestController
public class App {
    public static void main(String[] args) { SpringApplication.run(App.class, args); }
    @GetMapping("/") public String home() { return "<!doctype html><html><head></head><body><h1>Spring Boot Ready</h1></body></html>"; }
    @GetMapping("/api/hello") public Map<String, String> hello() { return Map.of("message", "hello"); }
}`,
    broken: `package com.example.app;\npublic class App { int x = "bad"; }\n`,
  },
};

for (const [lang, sample] of Object.entries(PREVIEW_SAMPLES)) {
  await test(lang, 'preview start + HTML heading + /api/hello JSON + path guard + stop', async () => {
    const startResp = await fetch(`${BASE}/preview/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: lang, code: sample.code }),
    });
    const started = await startResp.json();
    assert.equal(started.status, 'ok', `stderr=${started.stderr}`);
    assert.ok(started.previewSessionId, 'previewSessionId missing');
    assert.ok(started.previewUrl.includes(`/preview/${started.previewSessionId}/`));

    try {
      const htmlResp = await fetch(started.previewUrl);
      const html = await htmlResp.text();
      assert.equal(htmlResp.status, 200);
      assert.ok(html.includes(sample.heading), `HTML missing heading "${sample.heading}": ${html.slice(0, 200)}`);

      const apiResp = await fetch(`${started.previewUrl}api/hello`);
      const json = await apiResp.json();
      assert.equal(apiResp.status, 200);
      assert.deepEqual(json, { message: 'hello' });

      // Security: block path traversal outside session prefix
      const badResp = await fetch(`${BASE}/preview/${started.previewSessionId}/%2e%2e/etc/passwd`);
      assert.equal(badResp.status, 403, `Expected 403 on path traversal, got ${badResp.status}`);

      // Security: verify zero host ports & --network none
      const netMode = execSync(`docker inspect --format '{{.HostConfig.NetworkMode}}' acklet-prev-${lang}-${started.previewSessionId}`, { encoding: 'utf8' }).trim();
      assert.equal(netMode, 'none');
    } finally {
      await fetch(`${BASE}/preview/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: started.previewSessionId }),
      });
    }
  });

  await test(lang, 'syntax/compile error returns status=error with stderr', async () => {
    const resp = await fetch(`${BASE}/preview/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: lang, code: sample.broken }),
    });
    const body = await resp.json();
    assert.equal(body.status, 'error');
    assert.ok(body.stderr && body.stderr.length > 0, 'stderr must not be empty');
  });
}

// Short TTL cleanup check on Express
await test('express', 'short TTL automatically removes container', async () => {
  const resp = await fetch(`${BASE}/preview/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'express', code: PREVIEW_SAMPLES.express.code, ttlMs: 3000 }),
  });
  const started = await resp.json();
  assert.equal(started.status, 'ok', started.stderr);
  await new Promise((r) => setTimeout(r, 4200));
  const check = await fetch(started.previewUrl);
  assert.equal(check.status, 404, 'Session should have expired after TTL');
});

// ==================== DATABASES ====================
const DB_SAMPLES = {
  postgresql: {
    query: 'SELECT id, name, role FROM users ORDER BY id;',
    badQuery: 'SELEC broken syntax;',
    mutate: "DELETE FROM users WHERE name = 'Aarav';",
  },
  mysql: {
    query: 'SELECT id, name, role FROM users ORDER BY id;',
    badQuery: 'SELEC broken syntax;',
    mutate: "DELETE FROM users WHERE name = 'Aarav';",
  },
  mongodb: {
    query: 'db.users.find({}, { _id: 1, name: 1, role: 1 }).sort({ _id: 1 })',
    badQuery: 'db.users.find({ invalid',
    mutate: 'db.users.deleteOne({ name: "Aarav" })',
  },
};

for (const [engine, sample] of Object.entries(DB_SAMPLES)) {
  await test(engine, 'seed query + error + reset + zero host ports + network none', async () => {
    // 1. Query (auto-starts container & seeds)
    const qResp = await fetch(`${BASE}/db/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ engine, query: sample.query }),
    });
    const qBody = await qResp.json();
    assert.equal(qBody.status, 'ok', `stderr=${qBody.stderr}`);
    const sid = qBody.dbSessionId;
    assert.ok(sid, 'dbSessionId missing');
    const serialized = JSON.stringify(qBody.sqlTables);
    assert.ok(serialized.includes('Aarav') && serialized.includes('Maya') && serialized.includes('Zain'), `Missing seeded rows: ${serialized}`);

    try {
      // Security: verify zero host ports & --network none
      const netMode = execSync(`docker inspect --format '{{.HostConfig.NetworkMode}}' acklet-db-${engine}-${sid}`, { encoding: 'utf8' }).trim();
      assert.equal(netMode, 'none');
      const ports = execSync(`docker port acklet-db-${engine}-${sid}`, { encoding: 'utf8' }).trim();
      assert.equal(ports, '', `DB container must NOT expose host ports (got ${ports})`);

      // 2. Bad query
      const errResp = await fetch(`${BASE}/db/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, sessionId: sid, query: sample.badQuery }),
      });
      const errBody = await errResp.json();
      assert.equal(errBody.status, 'error');
      assert.ok(errBody.stderr.length > 0, 'expected stderr on bad query');

      // 3. Mutate then reset
      await fetch(`${BASE}/db/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, sessionId: sid, query: sample.mutate }),
      });
      const resetResp = await fetch(`${BASE}/db/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, sessionId: sid }),
      });
      const resetData = await resetResp.json();
      assert.ok(resetData.sessionId && resetData.sessionId !== sid, 'reset must create new session');

      // Verify seed restored
      const afterResp = await fetch(`${BASE}/db/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, sessionId: resetData.sessionId, query: sample.query }),
      });
      const afterBody = await afterResp.json();
      assert.ok(JSON.stringify(afterBody.sqlTables).includes('Aarav'), 'Aarav must be restored after reset');

      await fetch(`${BASE}/db/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: resetData.sessionId }),
      });
    } finally {
      await fetch(`${BASE}/db/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid }),
      });
    }
  });
}

console.log('\n=== SUMMARY ===');
for (const r of results) {
  console.log(`${r.target} | ${r.name} | ${r.status} | ${r.ms}ms`);
}
const failed = results.filter((r) => r.status === 'FAIL');
console.log(`\nTotal: ${results.length} | Passed: ${results.length - failed.length} | Failed: ${failed.length}`);
if (failed.length > 0) process.exit(1);
