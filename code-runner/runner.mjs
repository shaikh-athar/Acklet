// code-runner/runner.mjs
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const MAX_OUTPUT_BYTES = 64 * 1024;

function extractErrorInfo(stderr, lineRegex, fileRegex, mapErrorFile) {
  if (!stderr) return { errorLine: null, errorFile: null };
  if (fileRegex) {
    const fm = fileRegex.exec(stderr);
    if (fm) {
      if (mapErrorFile) {
        return { errorFile: mapErrorFile, errorLine: Number(fm[1]) || null };
      }
      const cleanFile = fm[1].replace(/^\.\//, '').replace(/^\/tmp\/proj\//, '').replace(/^\/code\//, '');
      return { errorFile: cleanFile, errorLine: Number(fm[2]) || null };
    }
  }
  if (lineRegex) {
    const lm = lineRegex.exec(stderr);
    if (lm) return { errorFile: mapErrorFile || null, errorLine: Number(lm[1]) || null };
  }
  return { errorLine: null, errorFile: null };
}

function safeRelativePath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!cleaned || cleaned.includes('\0')) return null;
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.some((p) => p === '..' || p === '.' || /[:*?"<>|]/.test(p))) {
    return null;
  }
  return parts.join('/');
}

function killContainer(name) {
  try {
    const killer = spawn('docker', ['kill', name], { stdio: 'ignore' });
    killer.on('error', () => {});
  } catch {
    // Best-effort cleanup
  }
}

async function writeProjectFiles(tmpDir, lang, code, files) {
  await fs.chmod(tmpDir, 0o755);
  if (Array.isArray(files) && files.length > 0) {
    const resolvedRoot = path.resolve(tmpDir);
    let wroteAny = false;
    for (const f of files.slice(0, 32)) {
      const relRaw = f.folder ? `${f.folder}/${f.filename}` : f.filename;
      const rel = safeRelativePath(relRaw);
      if (!rel || typeof f.code !== 'string') continue;
      const fullPath = path.resolve(tmpDir, rel);
      if (!fullPath.startsWith(resolvedRoot + path.sep)) continue;
      await fs.mkdir(path.dirname(fullPath), { recursive: true, mode: 0o755 });
      await fs.writeFile(fullPath, f.code, { encoding: 'utf8', mode: 0o644 });
      wroteAny = true;
    }
    if (wroteAny) return;
  }
  await fs.writeFile(path.join(tmpDir, lang.fileName), code, { encoding: 'utf8', mode: 0o644 });
}

/**
 * Executes code inside a locked-down ephemeral Docker container.
 * Never logs user source code or stdin.
 */
export async function executeInDocker(lang, code, stdin = '', files = null) {
  const runId = crypto.randomBytes(6).toString('hex');
  const containerName = `acklet-run-${lang.id}-${runId}`;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'acklet-code-'));
  const start = Date.now();

  try {
    await writeProjectFiles(tmpDir, lang, code, files);

    const envArgs = (lang.env || []).flatMap((e) => ['-e', e]);
    const extraMountArgs = (lang.extraMounts || []).flatMap((m) => ['-v', m]);
    const dockerArgs = [
      'run',
      '--rm',
      '-i',
      '--name', containerName,
      '--network', 'none',
      '--memory', lang.memory,
      '--memory-swap', lang.memory,
      '--cpus', lang.cpus || '0.5',
      '--pids-limit', '128',
      '--read-only',
      '--tmpfs', '/tmp:rw,exec,size=128m',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--user', '1000:1000',
      ...envArgs,
      ...extraMountArgs,
      '-v', `${tmpDir}:/code:ro`,
      '-w', '/code',
      lang.image,
      'sh', '-c', lang.cmd,
    ];

    return await new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let outputLimit = false;
      let timedOut = false;
      let settled = false;

      const child = spawn('docker', dockerArgs, { stdio: ['pipe', 'pipe', 'pipe'] });

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        timedOut = true;
        killContainer(containerName);
        try { child.kill('SIGKILL'); } catch {}
        finish({
          status: 'timeout',
          stdout,
          stderr: `${stderr}\nTime limit exceeded (${Math.round(lang.timeoutMs / 1000)}s).`.trim(),
          exitCode: 124,
          runtimeMs: Date.now() - start,
          memory: null,
          errorLine: null,
          errorFile: null,
        });
      }, lang.timeoutMs);

      child.stdout.on('data', (chunk) => {
        if (stdoutBytes >= MAX_OUTPUT_BYTES) {
          outputLimit = true;
          return;
        }
        const remaining = MAX_OUTPUT_BYTES - stdoutBytes;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        stdout += slice.toString('utf8');
        stdoutBytes += slice.length;
        if (chunk.length > remaining) outputLimit = true;
      });

      child.stderr.on('data', (chunk) => {
        if (stderrBytes >= MAX_OUTPUT_BYTES) {
          outputLimit = true;
          return;
        }
        const remaining = MAX_OUTPUT_BYTES - stderrBytes;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        stderr += slice.toString('utf8');
        stderrBytes += slice.length;
        if (chunk.length > remaining) outputLimit = true;
      });

      child.on('error', (err) => {
        finish({
          status: 'error',
          stdout: '',
          stderr: err.code === 'ENOENT'
            ? 'Docker CLI is not available on this host.'
            : `Failed to start sandbox container: ${err.message}`,
          exitCode: 1,
          runtimeMs: Date.now() - start,
          memory: null,
          errorLine: null,
        });
      });

      child.on('close', (exitCode) => {
        if (timedOut) return;
        const codeNum = typeof exitCode === 'number' ? exitCode : 1;
        const { errorLine, errorFile } =
          codeNum !== 0
            ? extractErrorInfo(stderr, lang.errorRegex, lang.errorFileRegex, lang.mapErrorFile)
            : { errorLine: null, errorFile: null };
        finish({
          status: outputLimit ? 'output_limit' : (codeNum === 0 ? 'ok' : 'error'),
          stdout: outputLimit ? `${stdout}\n... [output truncated at 64 KB]` : stdout,
          stderr,
          exitCode: codeNum,
          runtimeMs: Date.now() - start,
          memory: null,
          errorLine,
          errorFile: errorFile || (codeNum !== 0 ? lang.fileName : null),
        });
      });

      if (stdin) {
        child.stdin.write(stdin);
      }
      child.stdin.end();
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Streams a Docker execution interactively (live stdout, stderr, stdin, and Ctrl+C kill).
 * Returns a controller { writeStdin(text), kill() } and calls callbacks as events occur.
 */
export function startStreamingDocker(lang, code, callbacks, files = null) {
  const runId = crypto.randomBytes(6).toString('hex');
  const containerName = `acklet-term-${lang.id}-${runId}`;
  let tmpDir = null;
  let child = null;
  let timer = null;
  let closed = false;
  let killed = false;
  let totalBytes = 0;

  const cleanup = async () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (tmpDir) {
      const dir = tmpDir;
      tmpDir = null;
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  };

  const kill = () => {
    if (closed) return;
    killed = true;
    killContainer(containerName);
    try { child?.kill('SIGKILL'); } catch {}
  };

  const writeStdin = (text) => {
    if (closed || !child?.stdin || child.stdin.destroyed) return;
    try {
      child.stdin.write(text);
    } catch {}
  };

  (async () => {
    try {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'acklet-term-'));
      await writeProjectFiles(tmpDir, lang, code, files);

      const envArgs = (lang.env || []).flatMap((e) => ['-e', e]);
      const extraMountArgs = (lang.extraMounts || []).flatMap((m) => ['-v', m]);
      const dockerArgs = [
        'run',
        '--rm',
        '-i',
        '--name', containerName,
        '--network', 'none',
        '--memory', lang.memory,
        '--memory-swap', lang.memory,
        '--cpus', lang.cpus || '0.5',
        '--pids-limit', '128',
        '--read-only',
        '--tmpfs', '/tmp:rw,exec,size=128m',
        '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges',
        '--user', '1000:1000',
        ...envArgs,
        ...extraMountArgs,
        '-v', `${tmpDir}:/code:ro`,
        '-w', '/code',
        lang.image,
        'sh', '-c', lang.cmd,
      ];

      child = spawn('docker', dockerArgs, { stdio: ['pipe', 'pipe', 'pipe'] });

      timer = setTimeout(() => {
        callbacks.onStderr(`\nTime limit exceeded (${Math.round(lang.timeoutMs / 1000)}s).\n`);
        kill();
      }, Math.max(lang.timeoutMs, 30000));

      const emitChunk = (kind, chunk) => {
        if (totalBytes >= MAX_OUTPUT_BYTES) return;
        const remaining = MAX_OUTPUT_BYTES - totalBytes;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        totalBytes += slice.length;
        const str = slice.toString('utf8');
        if (kind === 'stdout') callbacks.onStdout(str);
        else callbacks.onStderr(str);
        if (chunk.length > remaining) {
          callbacks.onStderr('\n... [output truncated at 64 KB]\n');
          kill();
        }
      };

      child.stdout.on('data', (chunk) => emitChunk('stdout', chunk));
      child.stderr.on('data', (chunk) => emitChunk('stderr', chunk));

      child.on('error', (err) => {
        if (closed) return;
        closed = true;
        callbacks.onStderr(
          err.code === 'ENOENT'
            ? 'Docker CLI is not available on this host.\n'
            : `Failed to start sandbox container: ${err.message}\n`
        );
        callbacks.onExit(1, false);
        void cleanup();
      });

      child.on('close', (exitCode) => {
        if (closed) return;
        closed = true;
        callbacks.onExit(typeof exitCode === 'number' ? exitCode : 1, killed);
        void cleanup();
      });
    } catch (err) {
      closed = true;
      callbacks.onStderr(`Terminal error: ${err.message}\n`);
      callbacks.onExit(1, false);
      void cleanup();
    }
  })();

  return { writeStdin, kill };
}
