// code-runner/db-session.mjs
// Manages ephemeral, --network none per-session database containers (PostgreSQL, MySQL, MongoDB).
// ZERO host port exposure: all queries run strictly via `docker exec` (psql, mysql, mongosh).
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const MAX_TTL_MS = 15 * 60 * 1000;
const MAX_OUTPUT_BYTES = 64 * 1024;
const sessions = new Map();

export const DB_ENGINES = {
  postgresql: {
    id: 'postgresql',
    label: 'PostgreSQL 16',
    image: 'postgres:16-alpine',
    memory: '512m',
    schema: 'users(id, name, role, email), projects(id, title, owner_id)',
    startArgs: [
      '-e', 'POSTGRES_PASSWORD=sandbox',
      '-e', 'POSTGRES_DB=sandbox',
      '--tmpfs', '/var/run/postgresql:rw,size=16m',
    ],
    readyCmd: ['psql', '-U', 'postgres', '-d', 'sandbox', '-c', 'SELECT 1'],
    seedSql: `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  email TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  owner_id INT REFERENCES users(id)
);
TRUNCATE projects, users RESTART IDENTITY CASCADE;
INSERT INTO users (name, role, email) VALUES
  ('Aarav', 'Frontend', 'aarav@acklet.dev'),
  ('Maya', 'Backend', 'maya@acklet.dev'),
  ('Zain', 'Full-Stack', 'zain@acklet.dev');
INSERT INTO projects (title, owner_id) VALUES
  ('Online Compiler', 1),
  ('GIF Maker', 2),
  ('Resume Builder', 3);
`,
  },
  mysql: {
    id: 'mysql',
    label: 'MySQL 8.0',
    image: 'mysql:8.0',
    memory: '768m',
    schema: 'users(id, name, role, email), projects(id, title, owner_id)',
    startArgs: [
      '-e', 'MYSQL_ROOT_PASSWORD=sandbox',
      '-e', 'MYSQL_DATABASE=sandbox',
    ],
    readyCmd: ['sh', '-c', 'mysqladmin ping -h 127.0.0.1 -uroot -psandbox --silent'],
    seedSql: `
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(100) NOT NULL,
  email VARCHAR(160) NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  owner_id INT,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);
DELETE FROM projects;
DELETE FROM users;
ALTER TABLE users AUTO_INCREMENT = 1;
ALTER TABLE projects AUTO_INCREMENT = 1;
INSERT INTO users (name, role, email) VALUES
  ('Aarav', 'Frontend', 'aarav@acklet.dev'),
  ('Maya', 'Backend', 'maya@acklet.dev'),
  ('Zain', 'Full-Stack', 'zain@acklet.dev');
INSERT INTO projects (title, owner_id) VALUES
  ('Online Compiler', 1),
  ('GIF Maker', 2),
  ('Resume Builder', 3);
`,
  },
  mongodb: {
    id: 'mongodb',
    label: 'MongoDB 7',
    image: 'mongo:7',
    memory: '768m',
    schema: 'users({ _id, name, role, email }), projects({ _id, title, owner_id })',
    startArgs: [],
    readyCmd: ['mongosh', '--quiet', '--eval', 'db.adminCommand("ping").ok'],
    seedJs: `
db.users.drop();
db.projects.drop();
db.users.insertMany([
  { _id: 1, name: "Aarav", role: "Frontend", email: "aarav@acklet.dev" },
  { _id: 2, name: "Maya", role: "Backend", email: "maya@acklet.dev" },
  { _id: 3, name: "Zain", role: "Full-Stack", email: "zain@acklet.dev" }
]);
db.projects.insertMany([
  { _id: 1, title: "Online Compiler", owner_id: 1 },
  { _id: 2, title: "GIF Maker", owner_id: 2 },
  { _id: 3, title: "Resume Builder", owner_id: 3 }
]);
`,
  },
};

function rmContainer(name) {
  return new Promise((resolve) => {
    const p = spawn('docker', ['rm', '-f', name], { stdio: 'ignore' });
    p.on('close', () => resolve());
    p.on('error', () => resolve());
  });
}

function execDocker(args, stdinText = '', timeoutMs = 15000) {
  return new Promise((resolve) => {
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch {}
      resolve({ code: 124, stdout, stderr: `${stderr}\nQuery timed out.`.trim() });
    }, timeoutMs);

    child.stdout.on('data', (c) => {
      if (stdout.length < MAX_OUTPUT_BYTES) stdout += c.toString('utf8');
    });
    child.stderr.on('data', (c) => {
      if (stderr.length < MAX_OUTPUT_BYTES) stderr += c.toString('utf8');
    });
    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: 1, stdout: '', stderr: e.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });

    if (stdinText) child.stdin.write(stdinText);
    child.stdin.end();
  });
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQ = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsvTable(stdout) {
  const lines = stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l.length > 0);
  if (lines.length < 1) return [];
  const columns = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map((l) => parseCsvLine(l));
  return [{ columns, rows }];
}

function parseTsvTable(stdout) {
  const lines = stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l.length > 0);
  if (lines.length < 1) return [];
  const columns = lines[0].split('\t');
  const rows = lines.slice(1).map((l) => l.split('\t'));
  return [{ columns, rows }];
}

function parseMongoJsonTables(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    if (arr.length === 0) return [{ columns: ['result'], rows: [['(0 documents)']] }];
    const colSet = new Set();
    for (const item of arr) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        Object.keys(item).forEach((k) => colSet.add(k));
      } else {
        colSet.add('value');
      }
    }
    const columns = [...colSet];
    const rows = arr.map((item) =>
      columns.map((c) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const v = item[c];
          return v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        }
        return String(item);
      })
    );
    return [{ columns, rows }];
  } catch {
    return [];
  }
}

function extractDbErrorLine(engine, stderr) {
  if (!stderr) return null;
  const m =
    engine === 'postgresql'
      ? /LINE (\d+):/i.exec(stderr)
      : engine === 'mysql'
        ? /at line (\d+)/i.exec(stderr)
        : /<anonymous>:(\d+)/i.exec(stderr);
  return m ? Number(m[1]) || null : null;
}

export function listDbSessions() {
  return [...sessions.values()].map((s) => ({
    sessionId: s.sessionId,
    engine: s.engine,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
  }));
}

export async function stopDbSession(sessionId) {
  const s = sessions.get(sessionId);
  if (!s) return false;
  sessions.delete(sessionId);
  clearTimeout(s.ttlTimer);
  await rmContainer(s.containerName);
  return true;
}

export async function stopAllDbSessions() {
  await Promise.all([...sessions.keys()].map((id) => stopDbSession(id)));
}

export async function startDbSession(engineId, ttlMs = MAX_TTL_MS) {
  const cfg = DB_ENGINES[engineId];
  if (!cfg) throw new Error(`Unsupported DB engine: ${engineId}`);

  const sessionId = crypto.randomBytes(8).toString('hex');
  const containerName = `acklet-db-${engineId}-${sessionId}`;
  const effectiveTtl = Math.max(5000, Math.min(Number(ttlMs) || MAX_TTL_MS, MAX_TTL_MS));

  const runArgs = [
    'run', '-d', '--rm',
    '--name', containerName,
    '--network', 'none',
    '--memory', cfg.memory,
    '--memory-swap', cfg.memory,
    '--cpus', '1.0',
    '--pids-limit', '128',
    '--security-opt', 'no-new-privileges',
    ...cfg.startArgs,
    cfg.image,
  ];

  const started = await execDocker(runArgs, '', 30000);
  if (started.code !== 0) {
    await rmContainer(containerName);
    throw new Error(`Failed to start ${cfg.label}: ${started.stderr}`);
  }

  // Wait for database readiness (up to 60s for MySQL first boot)
  const readyDeadline = Date.now() + (engineId === 'mysql' ? 60000 : 30000);
  let ready = false;
  while (Date.now() < readyDeadline) {
    const chk = await execDocker(['exec', containerName, ...cfg.readyCmd], '', 4000);
    if (chk.code === 0) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  if (!ready) {
    await rmContainer(containerName);
    throw new Error(`${cfg.label} did not become ready in time.`);
  }

  // Seed sample data
  let seedRes;
  if (engineId === 'postgresql') {
    seedRes = await execDocker(['exec', '-i', containerName, 'psql', '-U', 'postgres', '-d', 'sandbox', '-v', 'ON_ERROR_STOP=1'], cfg.seedSql, 15000);
  } else if (engineId === 'mysql') {
    seedRes = await execDocker(['exec', '-i', containerName, 'mysql', '-u', 'root', '-psandbox', '-D', 'sandbox'], cfg.seedSql, 15000);
  } else {
    seedRes = await execDocker(['exec', '-i', containerName, 'mongosh', '--quiet', 'sandbox'], cfg.seedJs, 15000);
  }
  if (seedRes.code !== 0) {
    await rmContainer(containerName);
    throw new Error(`Failed to seed ${cfg.label}: ${seedRes.stderr}`);
  }

  const session = {
    sessionId,
    engine: engineId,
    containerName,
    createdAt: Date.now(),
    expiresAt: Date.now() + effectiveTtl,
    ttlTimer: setTimeout(() => {
      void stopDbSession(sessionId);
    }, effectiveTtl),
  };
  sessions.set(sessionId, session);

  return { sessionId, engine: engineId, schema: cfg.schema, ttlMs: effectiveTtl };
}

export async function runDbQuery(engineId, sessionId, query) {
  const cfg = DB_ENGINES[engineId];
  if (!cfg) throw new Error(`Unsupported DB engine: ${engineId}`);

  let session = sessionId ? sessions.get(sessionId) : null;
  if (!session || session.engine !== engineId) {
    const created = await startDbSession(engineId);
    session = sessions.get(created.sessionId);
  }

  const start = Date.now();
  let res;
  let sqlTables = [];
  if (engineId === 'postgresql') {
    res = await execDocker(['exec', '-i', session.containerName, 'psql', '-U', 'postgres', '-d', 'sandbox', '-v', 'ON_ERROR_STOP=1', '--csv'], query, 15000);
    if (res.code === 0 && res.stdout.trim()) sqlTables = parseCsvTable(res.stdout);
  } else if (engineId === 'mysql') {
    res = await execDocker(['exec', '-i', session.containerName, 'mysql', '-u', 'root', '-psandbox', '-D', 'sandbox', '--batch', '--raw'], query, 15000);
    res.stderr = res.stderr.replace(/mysql: \[Warning\] Using a password on the command line interface can be insecure\.\n?/g, '');
    if (res.code === 0 && res.stdout.trim()) sqlTables = parseTsvTable(res.stdout);
  } else {
    const cleanExpr = query.trim().replace(/;+\s*$/, '');
    const wrapped = `const __res = (function() { return (${cleanExpr}); })(); const __out = __res && typeof __res.toArray === 'function' ? __res.toArray() : __res; print(JSON.stringify(__out));`;
    res = await execDocker(['exec', session.containerName, 'mongosh', '--quiet', '--norc', 'sandbox', '--eval', wrapped], '', 15000);
    if (res.code === 0 && res.stdout.trim()) sqlTables = parseMongoJsonTables(res.stdout);
  }

  const isErr = res.code !== 0;
  const errorLine = isErr ? extractDbErrorLine(engineId, res.stderr) : null;
  return {
    status: res.code === 124 ? 'timeout' : (isErr ? 'error' : 'ok'),
    stdout: res.stdout,
    stderr: res.stderr.trim(),
    exitCode: res.code,
    runtimeMs: Date.now() - start,
    memory: null,
    errorLine,
    errorFile: isErr ? (engineId === 'mongodb' ? 'query.js' : 'query.sql') : null,
    sqlTables,
    dbSessionId: session.sessionId,
  };
}

export async function resetDbSession(engineId, oldSessionId) {
  if (oldSessionId) await stopDbSession(oldSessionId);
  return startDbSession(engineId);
}
