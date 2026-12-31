// apps/tool-compiler/src/services/browser-runner.factory.ts
import { Injectable } from '@angular/core';
import { COMPILER_LIMITS, CompilerLanguage, ExecutionTracePayload } from '../models/compiler.models';
import { CodeRunRequest, CodeRunResult, RunnerProgressState } from './code-runner.types';

const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full';
const WEBR_CDN = 'https://webr.r-wasm.org/v0.6.1/';
const MAX_OUT = COMPILER_LIMITS.maxOutputBytes;

export function extractRErrorLine(stderr: string): number | null {
  if (!stderr) return null;
  const match = /<text>:(\d+):\d+|line\s+(\d+)/i.exec(stderr);
  const raw = match?.[1] ?? match?.[2];
  return raw ? Number(raw) : null;
}

export const TS_DEPRECATION_CODES = new Set<number>([5095, 5096, 5101, 5107, 5108, 5110]);

export interface ClassifiedTsDiagnostic {
  readonly errors: Array<{ readonly code: number; readonly line: number | null; readonly message: string }>;
  readonly warnings: Array<{ readonly code: number; readonly line: number | null; readonly message: string }>;
}

/**
 * Splits TypeScript diagnostics by category:
 * - Real Error diagnostics block execution and report exact line numbers.
 * - Warnings, Suggestions, Messages, and deprecation codes never block execution.
 */
export function classifyTypeScriptDiagnostics(
  tsApi: {
    DiagnosticCategory: { Error: number; Warning: number; Suggestion?: number; Message?: number };
    flattenDiagnosticMessageText: (msg: unknown, newLine: string) => string;
  },
  diagnostics: ReadonlyArray<{
    category: number;
    code: number;
    messageText: unknown;
    file?: { getLineAndCharacterOfPosition: (pos: number) => { line: number } };
    start?: number;
  }>
): ClassifiedTsDiagnostic {
  const errors: Array<{ code: number; line: number | null; message: string }> = [];
  const warnings: Array<{ code: number; line: number | null; message: string }> = [];

  for (const d of diagnostics) {
    const message = tsApi.flattenDiagnosticMessageText(d.messageText, '\n');
    const line =
      d.file && typeof d.start === 'number'
        ? d.file.getLineAndCharacterOfPosition(d.start).line + 1
        : null;
    if (TS_DEPRECATION_CODES.has(d.code) || d.category !== tsApi.DiagnosticCategory.Error) {
      warnings.push({ code: d.code, line, message });
      continue;
    }
    errors.push({ code: d.code, line, message });
  }
  return { errors, warnings };
}

function clampOutput(str: string): { text: string; truncated: boolean } {
  if (str.length <= MAX_OUT) return { text: str, truncated: false };
  return { text: str.slice(0, MAX_OUT) + '\n... [output truncated at 64 KB]', truncated: true };
}

function makeBlobWorker(source: string): { worker: Worker; url: string } {
  const blob = new Blob([source], { type: 'text/javascript' });
  const url = URL.createObjectURL(blob);
  return { worker: new Worker(url), url };
}

function originUrl(path: string): string {
  return typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
}

const JS_WORKER_SOURCE = `
self.onmessage = async (ev) => {
  const { code, stdin, isTs, tsUrl } = ev.data;
  const maxOut = ${MAX_OUT};
  let stdout = '';
  let stderr = '';
  let truncated = false;
  const start = performance.now();

  const appendOut = (chunk, isErr) => {
    const line = String(chunk) + '\\n';
    if (isErr) {
      if (stderr.length + line.length > maxOut) { truncated = true; return; }
      stderr += line;
    } else {
      if (stdout.length + line.length > maxOut) { truncated = true; return; }
      stdout += line;
    }
  };

  const fmt = (args) => args.map(a => {
    if (typeof a === 'string') return a;
    if (a instanceof Error) return a.stack || a.message;
    try { return JSON.stringify(a); } catch { return String(a); }
  }).join(' ');

  const stdinLines = String(stdin || '').replace(/\\r\\n/g, '\\n').split('\\n');
  let stdinIdx = 0;
  const input = (promptText) => {
    if (promptText !== undefined) stdout += String(promptText);
    return stdinIdx < stdinLines.length ? stdinLines[stdinIdx++] : '';
  };

  const customConsole = {
    log: (...a) => appendOut(fmt(a), false),
    info: (...a) => appendOut(fmt(a), false),
    warn: (...a) => appendOut(fmt(a), true),
    error: (...a) => appendOut(fmt(a), true),
  };

  let jsCode = code;
  if (isTs) {
    try {
      importScripts(tsUrl);
      const tsApi = self.ts;
      const compilerOptions = {
        module: tsApi.ModuleKind.CommonJS,
        target: tsApi.ScriptTarget.ES2020,
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true
      };
      const deprecationCodes = new Set([5095, 5096, 5101, 5107, 5108, 5110]);
      const splitDiags = (list) => {
        const errors = [];
        for (const d of (list || [])) {
          if (deprecationCodes.has(d.code) || d.category !== tsApi.DiagnosticCategory.Error) {
            continue;
          }
          const line = d.file && typeof d.start === 'number'
            ? d.file.getLineAndCharacterOfPosition(d.start).line + 1
            : null;
          errors.push({
            code: d.code,
            line,
            message: tsApi.flattenDiagnosticMessageText(d.messageText, '\\n')
          });
        }
        return errors;
      };

      const transpileRes = tsApi.transpileModule(code, {
        fileName: 'main.ts',
        reportDiagnostics: true,
        compilerOptions
      });
      let blockingErrors = splitDiags(transpileRes.diagnostics);

      // Run strict semantic type checking via virtual in-memory Program (zero network calls)
      if (blockingErrors.length === 0 && typeof tsApi.createProgram === 'function') {
        const ambientLib = [
          'declare var console: { log(...a: any[]): void; error(...a: any[]): void; warn(...a: any[]): void; info(...a: any[]): void; };',
          'declare function input(p?: string): string;',
          'declare function prompt(p?: string): string;',
          'declare function parseInt(s: string, r?: number): number;',
          'declare function parseFloat(s: string): number;',
          'declare function isNaN(n: number): boolean;',
          'declare interface Object { toString(): string; }',
          'declare interface Function {}',
          'declare interface Boolean {}',
          'declare interface Number { toFixed(d?: number): string; toString(r?: number): string; }',
          'declare interface String { length: number; toUpperCase(): string; toLowerCase(): string; trim(): string; split(s: string): string[]; includes(s: string): boolean; replace(a: string | RegExp, b: string): string; slice(a: number, b?: number): string; }',
          'declare interface RegExp {}',
          'declare interface Array<T> { length: number; push(...items: T[]): number; pop(): T | undefined; map<U>(fn: (v: T, i: number) => U): U[]; filter(fn: (v: T, i: number) => boolean): T[]; forEach(fn: (v: T, i: number) => void): void; join(s?: string): string; reduce<U>(fn: (acc: U, v: T) => U, init: U): U; }',
          'declare interface Promise<T> { then<R>(fn: (v: T) => R | Promise<R>): Promise<R>; catch<R>(fn: (e: any) => R): Promise<R>; }',
          'declare interface Record<K extends keyof any, T> { [P in K]: T; }',
          'declare var JSON: { stringify(v: any, r?: any, s?: number): string; parse(s: string): any; };',
          'declare var Math: any;',
          'declare var Date: any;',
          'declare var Error: any;',
          'declare var Object: any;',
          'declare var Array: any;',
          'declare var Number: any;',
          'declare var String: any;',
          'declare var Boolean: any;',
          'declare var Map: any;',
          'declare var Set: any;',
        ].join('\\n');
        const sf = tsApi.createSourceFile('main.ts', code, tsApi.ScriptTarget.ES2020, true);
        const libSf = tsApi.createSourceFile('lib.acklet.d.ts', ambientLib, tsApi.ScriptTarget.ES2020, true);
        const host = {
          getSourceFile: (f) => f === 'main.ts' ? sf : (f === 'lib.acklet.d.ts' ? libSf : undefined),
          writeFile: () => {},
          getCurrentDirectory: () => '',
          getDirectories: () => [],
          fileExists: (f) => f === 'main.ts' || f === 'lib.acklet.d.ts',
          readFile: () => '',
          getCanonicalFileName: (f) => f,
          useCaseSensitiveFileNames: () => true,
          getNewLine: () => '\\n',
          getDefaultLibFileName: () => 'lib.acklet.d.ts'
        };
        const program = tsApi.createProgram(
          ['main.ts', 'lib.acklet.d.ts'],
          { ...compilerOptions, noLib: true },
          host
        );
        blockingErrors = splitDiags([
          ...program.getSyntacticDiagnostics(sf),
          ...program.getSemanticDiagnostics(sf)
        ]);
      }

      if (blockingErrors.length > 0) {
        const first = blockingErrors[0];
        const stderrText = blockingErrors
          .map((e) => (e.line ? 'Line ' + e.line + ': ' : '') + e.message)
          .join('\\n');
        self.postMessage({
          status: 'error',
          stdout: '',
          stderr: stderrText,
          exitCode: 1,
          runtimeMs: Math.round(performance.now() - start),
          memory: null,
          errorLine: first.line
        });
        return;
      }
      jsCode = transpileRes.outputText;
    } catch (e) {
      self.postMessage({
        status: 'error',
        stdout: '',
        stderr: 'TypeScript compiler error: ' + (e && e.message ? e.message : String(e)),
        exitCode: 1,
        runtimeMs: Math.round(performance.now() - start),
        memory: null,
        errorLine: null
      });
      return;
    }
  }

  try {
    const exportsObj = {};
    const moduleObj = { exports: exportsObj };
    const fn = new Function('console', 'input', 'prompt', 'exports', 'module', '"use strict";\\n' + jsCode);
    const maybePromise = fn(customConsole, input, input, exportsObj, moduleObj);
    if (maybePromise && typeof maybePromise.then === 'function') {
      await maybePromise;
    }
    self.postMessage({
      status: truncated ? 'output_limit' : 'ok',
      stdout: truncated ? stdout + '\\n... [output truncated at 64 KB]' : stdout,
      stderr,
      exitCode: 0,
      runtimeMs: Math.round(performance.now() - start),
      memory: null,
      errorLine: null
    });
  } catch (err) {
    const stack = err && err.stack ? String(err.stack) : String(err);
    const lineMatch = stack.match(/<anonymous>:(\\d+):\\d+/);
    const rawLine = lineMatch ? Number(lineMatch[1]) : null;
    // Account for the wrapper header lines injected by new Function
    const errorLine = rawLine && rawLine > 3 ? rawLine - 3 : rawLine;
    self.postMessage({
      status: 'error',
      stdout,
      stderr: (stderr ? stderr + '\\n' : '') + (err && err.message ? err.name + ': ' + err.message : String(err)),
      exitCode: 1,
      runtimeMs: Math.round(performance.now() - start),
      memory: null,
      errorLine
    });
  }
};
`;

const PYTHON_WORKER_SOURCE = `
let pyodideReady = null;
async function ensurePyodide() {
  if (pyodideReady) return pyodideReady;
  self.postMessage({ type: 'progress', phase: 'loading_runtime', message: 'Building…' });
  importScripts('${PYODIDE_CDN}/pyodide.js');
  pyodideReady = await self.loadPyodide({ indexURL: '${PYODIDE_CDN}/' });
  return pyodideReady;
}

self.onmessage = async (ev) => {
  const { code, stdin, mode, files } = ev.data;
  const maxOut = ${MAX_OUT};
  try {
    const py = await ensurePyodide();
    const isTrace = mode === 'trace';
    self.postMessage({ type: 'progress', phase: 'running', message: isTrace ? 'Tracing…' : 'Executing…' });
    const start = performance.now();
    py.globals.set('__acklet_code__', code);
    py.globals.set('__acklet_stdin__', String(stdin || ''));
    py.globals.set('__acklet_files__', JSON.stringify(Array.isArray(files) ? files : []));

    if (isTrace) {
      const traceRaw = await py.runPythonAsync(\`
import io, sys, json, types, traceback
_out = io.StringIO()
_err = io.StringIO()
_old_out, _old_err, _old_in = sys.stdout, sys.stderr, sys.stdin
sys.stdout, sys.stderr = _out, _err
sys.stdin = io.StringIO(__acklet_stdin__)
_steps = []
_max_steps = 500
_truncated = False
_last_out_pos = 0
_error_msg = None
_error_line = None

def _fmt_val(_v):
    if isinstance(_v, types.FunctionType):
        return f"<function {_v.__name__}>"
    if isinstance(_v, types.MethodType):
        return f"<method {_v.__name__}>"
    if isinstance(_v, types.ModuleType):
        return f"<module {_v.__name__}>"
    if isinstance(_v, type):
        return f"<class {_v.__name__}>"
    try:
        _r = repr(_v)
    except Exception:
        _r = f"<{type(_v).__name__}>"
    return (_r[:77] + "...") if len(_r) > 80 else _r

def _fmt_locals(_f):
    _res = {}
    for _k, _v in list(_f.f_locals.items()):
        if _k.startswith('__') or _k == '__acklet_code__' or _k == '__acklet_stdin__':
            continue
        if isinstance(_v, (types.ModuleType, type)):
            continue
        _res[_k] = _fmt_val(_v)
        if len(_res) >= 24:
            break
    return _res

def _fmt_stack(_f):
    _frames = []
    _cur = _f
    while _cur is not None and _cur.f_code.co_filename == '<main.py>':
        _name = _cur.f_code.co_name
        if _name == '<module>':
            _frames.append('<module>')
        else:
            _argcount = _cur.f_code.co_argcount
            _argnames = _cur.f_code.co_varnames[:_argcount]
            _parts = []
            for _an in _argnames[:4]:
                if _an in _cur.f_locals:
                    _parts.append(f"{_an}={_fmt_val(_cur.f_locals[_an])}")
            _frames.append(f"{_name}({', '.join(_parts)})")
        _cur = _cur.f_back
    _frames.reverse()
    return _frames

def _read_stdout_delta():
    global _last_out_pos
    _val = _out.getvalue()
    if len(_val) > _last_out_pos:
        _delta = _val[_last_out_pos:]
        _last_out_pos = len(_val)
        return _delta
    return ''

def _tracer(_frame, _event, _arg):
    global _truncated
    if _frame.f_code.co_filename != '<main.py>':
        return None
    if _truncated or len(_steps) >= _max_steps:
        _truncated = True
        sys.settrace(None)
        return None
    if _event not in ('line', 'call', 'return', 'exception'):
        return _tracer
    _fn = _frame.f_code.co_name
    if _event == 'call' and _fn == '<module>':
        return _tracer
    _mapped = 'step' if _event == 'line' else _event
    _delta = _read_stdout_delta()
    _entry = {
        'line': int(_frame.f_lineno),
        'event': _mapped,
        'funcName': _fn,
        'locals': _fmt_locals(_frame),
        'stack': _fmt_stack(_frame)
    }
    if _delta:
        _entry['stdoutDelta'] = _delta
    _steps.append(_entry)
    return _tracer

_ns = {'__name__': '__main__'}
try:
    _compiled = compile(__acklet_code__, '<main.py>', 'exec')
    sys.settrace(_tracer)
    exec(_compiled, _ns)
except SystemExit:
    pass
except BaseException as _exc:
    _error_msg = f"{type(_exc).__name__}: {_exc}"
    _tb = traceback.extract_tb(_exc.__traceback__)
    for _fr in reversed(_tb):
        if _fr.filename == '<main.py>':
            _error_line = int(_fr.lineno)
            break
    if _error_line is not None and not _truncated and len(_steps) < _max_steps:
        _delta = _read_stdout_delta()
        _last_step_exc = len(_steps) > 0 and _steps[-1]['event'] == 'exception'
        if not _last_step_exc:
            _exc_entry = {
                'line': _error_line,
                'event': 'exception',
                'funcName': _steps[-1]['funcName'] if _steps else '<module>',
                'locals': _steps[-1]['locals'] if _steps else {},
                'stack': _steps[-1]['stack'] if _steps else ['<module>']
            }
            if _delta:
                _exc_entry['stdoutDelta'] = _delta
            _steps.append(_exc_entry)
finally:
    sys.settrace(None)
    _tail = _read_stdout_delta()
    if _tail:
        if _steps:
            _prev_locals = {k: _fmt_val(v) for k, v in list(_ns.items()) if not k.startswith('__') and k not in ('__acklet_code__', '__acklet_stdin__') and not isinstance(v, (types.ModuleType, type))}
            _last_step = _steps[-1]
            _final_entry = {
                'line': _last_step['line'],
                'event': 'return',
                'funcName': _last_step['funcName'],
                'locals': _prev_locals if _last_step['funcName'] == '<module>' else _last_step['locals'],
                'stack': _last_step['stack'],
                'stdoutDelta': _tail
            }
            if len(_steps) < _max_steps:
                _steps.append(_final_entry)
            else:
                _last_step['stdoutDelta'] = _last_step.get('stdoutDelta', '') + _tail
        else:
            _steps.append({
                'line': 1,
                'event': 'step',
                'funcName': '<module>',
                'locals': {},
                'stack': ['<module>'],
                'stdoutDelta': _tail
            })
    sys.stdout, sys.stderr, sys.stdin = _old_out, _old_err, _old_in

json.dumps({
    'steps': _steps,
    'truncated': _truncated,
    'error': _error_msg,
    'errorLine': _error_line
})
\`);
      const parsedTrace = JSON.parse(traceRaw);
      self.postMessage({
        type: 'trace',
        trace: {
          language: 'python',
          steps: parsedTrace.steps || [],
          truncated: Boolean(parsedTrace.truncated),
          source: 'python-trace',
          ...(parsedTrace.error ? { error: parsedTrace.error } : {})
        }
      });
      return;
    }

    if (mode === 'shell') {
      py.globals.set('__acklet_stdin_lines__', JSON.stringify(Array.isArray(ev.data.stdinLines) ? ev.data.stdinLines : []));
      const shellRaw = await py.runPythonAsync(\`
import io, sys, json, builtins, traceback
_out = io.StringIO()
_err = io.StringIO()
_old_out, _old_err, _old_in, _old_input = sys.stdout, sys.stderr, sys.stdin, builtins.input
_lines = json.loads(__acklet_stdin_lines__)
_idx = 0

class _NeedInput(BaseException):
    def __init__(self, prompt=''):
        self.prompt = str(prompt)

def _interactive_input(prompt=''):
    global _idx
    if prompt:
        _out.write(str(prompt))
    if _idx < len(_lines):
        _val = str(_lines[_idx])
        _idx += 1
        return _val
    raise _NeedInput(str(prompt))

class _InteractiveStdin:
    def readline(self):
        return _interactive_input('') + chr(10)
    def read(self, n=-1):
        global _idx
        if _idx < len(_lines):
            _rest = chr(10).join(str(x) for x in _lines[_idx:])
            _idx = len(_lines)
            return _rest
        raise _NeedInput('')

sys.stdout, sys.stderr, sys.stdin = _out, _err, _InteractiveStdin()
builtins.input = _interactive_input
_need = None
_exit_code = 0
try:
    exec(compile(__acklet_code__, '<main.py>', 'exec'), {'__name__': '__main__'})
except _NeedInput as _ni:
    _need = _ni.prompt
except SystemExit as _se:
    _exit_code = int(_se.code) if isinstance(_se.code, int) else (0 if _se.code is None else 1)
except BaseException:
    _exit_code = 1
    traceback.print_exc(file=_err)
finally:
    sys.stdout, sys.stderr, sys.stdin, builtins.input = _old_out, _old_err, _old_in, _old_input

json.dumps({
    'needInput': _need is not None,
    'prompt': _need or '',
    'stdout': _out.getvalue(),
    'stderr': _err.getvalue(),
    'exitCode': _exit_code
})
\`);
      self.postMessage({ type: 'shell', data: JSON.parse(shellRaw) });
      return;
    }

    const raw = await py.runPythonAsync(\`
import io, os, sys, traceback, json, importlib
_out = io.StringIO()
_err = io.StringIO()
_old_out, _old_err, _old_in = sys.stdout, sys.stderr, sys.stdin
sys.stdout, sys.stderr = _out, _err
sys.stdin = io.StringIO(__acklet_stdin__)
_exit_code = 0
_error_line = None
_error_file = None
_ws = '/tmp/acklet_py_ws'
os.makedirs(_ws, exist_ok=True)
if _ws not in sys.path:
    sys.path.insert(0, _ws)
try:
    _extra = json.loads(__acklet_files__)
    for _f in _extra:
        _name = os.path.basename(str(_f.get('filename', '')))
        if _name.endswith('.py'):
            with open(os.path.join(_ws, _name), 'w', encoding='utf-8') as _fp:
                _fp.write(str(_f.get('code', '')))
            _mod = _name[:-3]
            if _mod in sys.modules:
                del sys.modules[_mod]
    importlib.invalidate_caches()
except Exception:
    pass
try:
    exec(compile(__acklet_code__, '<main.py>', 'exec'), {'__name__': '__main__'})
except SystemExit as _se:
    _exit_code = int(_se.code) if isinstance(_se.code, int) else (0 if _se.code is None else 1)
except BaseException as _exc:
    _exit_code = 1
    if isinstance(_exc, SyntaxError) and (_exc.filename == '<main.py>' or str(_exc.filename or '').startswith(_ws)):
        _error_line = _exc.lineno
        _error_file = 'main.py' if _exc.filename == '<main.py>' else os.path.basename(_exc.filename)
    else:
        _tb = traceback.extract_tb(_exc.__traceback__)
        for _frame in reversed(_tb):
            if _frame.filename == '<main.py>' or _frame.filename.startswith(_ws):
                _error_line = _frame.lineno
                _error_file = 'main.py' if _frame.filename == '<main.py>' else os.path.basename(_frame.filename)
                break
    traceback.print_exc(file=_err)
finally:
    sys.stdout, sys.stderr, sys.stdin = _old_out, _old_err, _old_in
json.dumps({
    'stdout': _out.getvalue(),
    'stderr': _err.getvalue(),
    'exitCode': _exit_code,
    'errorLine': _error_line,
    'errorFile': _error_file
})
\`);
    const parsed = JSON.parse(raw);
    const outTrunc = parsed.stdout.length > maxOut;
    const errTrunc = parsed.stderr.length > maxOut;
    self.postMessage({
      type: 'result',
      result: {
        status: (outTrunc || errTrunc) ? 'output_limit' : (parsed.exitCode === 0 ? 'ok' : 'error'),
        stdout: outTrunc ? parsed.stdout.slice(0, maxOut) + '\\n... [output truncated at 64 KB]' : parsed.stdout,
        stderr: errTrunc ? parsed.stderr.slice(0, maxOut) + '\\n... [output truncated at 64 KB]' : parsed.stderr,
        exitCode: parsed.exitCode,
        runtimeMs: Math.round(performance.now() - start),
        memory: null,
        errorLine: parsed.errorLine,
        errorFile: parsed.errorFile || null
      }
    });
  } catch (err) {
    self.postMessage({
      type: 'result',
      result: {
        status: 'error',
        stdout: '',
        stderr: 'Could not start Python runtime: ' + (err && err.message ? err.message : String(err)),
        exitCode: 1,
        runtimeMs: 0,
        memory: null,
        errorLine: null
      }
    });
  }
};
`;

const SQL_WORKER_SOURCE = `
let sqlInitPromise = null;
async function ensureSql(sqlJsUrl, sqlWasmUrl) {
  if (sqlInitPromise) return sqlInitPromise;
  importScripts(sqlJsUrl);
  sqlInitPromise = self.initSqlJs({ locateFile: () => sqlWasmUrl });
  return sqlInitPromise;
}

self.onmessage = async (ev) => {
  const { code, sqlJsUrl, sqlWasmUrl } = ev.data;
  const start = performance.now();
  try {
    const SQL = await ensureSql(sqlJsUrl, sqlWasmUrl);
    const db = new SQL.Database();
    try {
      const results = db.exec(code);
      const sqlTables = results.map(r => ({
        columns: r.columns,
        rows: r.values.map(row => row.map(v => v === null ? 'NULL' : String(v)))
      }));
      const summary = sqlTables.length === 0
        ? 'Query executed successfully (no rows returned).'
        : sqlTables.map((t, i) => 'Result set ' + (i + 1) + ': ' + t.rows.length + ' row(s)').join('\\n');
      self.postMessage({
        status: 'ok',
        stdout: summary,
        stderr: '',
        exitCode: 0,
        runtimeMs: Math.round(performance.now() - start),
        memory: null,
        errorLine: null,
        sqlTables
      });
    } finally {
      db.close();
    }
  } catch (err) {
    self.postMessage({
      status: 'error',
      stdout: '',
      stderr: err && err.message ? err.message : String(err),
      exitCode: 1,
      runtimeMs: Math.round(performance.now() - start),
      memory: null,
      errorLine: null
    });
  }
};
`;

@Injectable({ providedIn: 'root' })
export class BrowserRunnerFactory {
  private activeWorker: Worker | null = null;
  private activeWorkerUrl: string | null = null;
  private pyWorker: Worker | null = null;
  private pyWorkerUrl: string | null = null;
  private webRInstance: import('webr').WebR | null = null;
  private webRInitPromise: Promise<import('webr').WebR> | null = null;
  private timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private activeReject: ((res: CodeRunResult) => void) | null = null;

  cancel(): void {
    this.clearTimer();
    if (this.activeWorker) {
      const isPy = this.activeWorker === this.pyWorker;
      this.activeWorker.terminate();
      if (this.activeWorkerUrl) URL.revokeObjectURL(this.activeWorkerUrl);
      this.activeWorker = null;
      this.activeWorkerUrl = null;
      if (isPy) {
        this.pyWorker = null;
        this.pyWorkerUrl = null;
      }
    }
    if (this.activeReject) {
      const finish = this.activeReject;
      this.activeReject = null;
      finish({
        status: 'error',
        stdout: '',
        stderr: 'Execution canceled by user.',
        exitCode: 130,
        runtimeMs: 0,
        memory: null,
        errorLine: null,
        errorFile: null
      });
    }
  }

  async run(
    request: CodeRunRequest,
    lang: CompilerLanguage,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<CodeRunResult> {
    if (request.language === 'html') {
      const out = clampOutput(request.code);
      return {
        status: out.truncated ? 'output_limit' : 'ok',
        stdout: '',
        stderr: '',
        exitCode: 0,
        runtimeMs: 1,
        memory: null,
        errorLine: null,
        errorFile: null,
        htmlPreview: out.text
      };
    }

    if (request.language === 'javascript' || request.language === 'typescript') {
      onProgress?.({
        phase: request.language === 'typescript' ? 'compiling' : 'running',
        message: request.language === 'typescript' ? 'Compiling…' : 'Executing…'
      });
      return this.runInEphemeralWorker(
        JS_WORKER_SOURCE,
        {
          code: request.code,
          stdin: request.stdin,
          isTs: request.language === 'typescript',
          tsUrl: originUrl('/assets/ts/typescript.js')
        },
        lang.timeoutMs
      );
    }

    if (request.language === 'sql') {
      onProgress?.({ phase: 'running', message: 'Executing…' });
      return this.runInEphemeralWorker(
        SQL_WORKER_SOURCE,
        {
          code: request.code,
          sqlJsUrl: originUrl('/assets/sqljs/sql-wasm.js'),
          sqlWasmUrl: originUrl('/assets/sqljs/sql-wasm.wasm')
        },
        lang.timeoutMs
      );
    }

    if (request.language === 'python') {
      return this.runPython(request, lang.timeoutMs, onProgress);
    }

    if (request.language === 'r') {
      return this.runR(request, lang.timeoutMs, onProgress);
    }

    return {
      status: 'unsupported',
      stdout: '',
      stderr: `${lang.name} browser execution is not available yet.`,
      exitCode: 1,
      runtimeMs: 0,
      memory: null,
      errorLine: null
    };
  }

  private async ensureWebR(
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<import('webr').WebR> {
    if (this.webRInstance) return this.webRInstance;
    if (this.webRInitPromise) return this.webRInitPromise;

    onProgress?.({
      phase: 'loading_runtime',
      message: 'Loading R runtime (first time only, several MB)'
    });

    this.webRInitPromise = (async () => {
      const { WebR, ChannelType } = await import('webr');
      const webR = new WebR({
        baseUrl: WEBR_CDN,
        // PostMessage channel runs in a Web Worker WITHOUT requiring COOP/COEP headers.
        channelType: ChannelType.PostMessage
      });
      await webR.init();
      this.webRInstance = webR;
      return webR;
    })().catch((err) => {
      this.webRInitPromise = null;
      throw err;
    });

    return this.webRInitPromise;
  }

  private async runR(
    request: CodeRunRequest,
    timeoutMs: number,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<CodeRunResult> {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const webR = await this.ensureWebR(onProgress);
      onProgress?.({ phase: 'running', message: 'Executing…' });

      const execPromise = (async () => {
        const shelter = await new webR.Shelter();
        try {
          const res = await shelter.captureR(request.code, {
            withAutoprint: true,
            captureStreams: true,
            captureConditions: true,
            captureGraphics: false
          });
          let stdout = '';
          let stderr = '';
          let hasError = false;
          for (const item of res.output) {
            if (item.type === 'stdout') {
              stdout += `${String(item.data)}\n`;
            } else if (item.type === 'stderr' || item.type === 'warning' || item.type === 'message') {
              stderr += `${String(item.data)}\n`;
            } else if (item.type === 'error') {
              hasError = true;
              stderr += `${String(item.data)}\n`;
            }
          }
          const outClamped = clampOutput(stdout);
          const errClamped = clampOutput(stderr);
          const truncated = outClamped.truncated || errClamped.truncated;
          return {
            status: truncated ? 'output_limit' : (hasError ? 'error' : 'ok'),
            stdout: outClamped.text,
            stderr: errClamped.text,
            exitCode: hasError ? 1 : 0,
            runtimeMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start),
            memory: null,
            errorLine: hasError ? extractRErrorLine(errClamped.text) : null
          } satisfies CodeRunResult;
        } finally {
          await shelter.purge();
        }
      })();

      const timeoutPromise = new Promise<CodeRunResult>((resolve) => {
        this.timeoutHandle = setTimeout(() => {
          resolve({
            status: 'timeout',
            stdout: '',
            stderr: `Time limit exceeded (${Math.round(timeoutMs / 1000)}s).`,
            exitCode: 124,
            runtimeMs: timeoutMs,
            memory: null,
            errorLine: null
          });
        }, timeoutMs);
      });

      const result = await Promise.race([execPromise, timeoutPromise]);
      this.clearTimer();
      return result;
    } catch (err) {
      this.clearTimer();
      const stderr = err instanceof Error ? err.message : String(err);
      return {
        status: 'error',
        stdout: '',
        stderr,
        exitCode: 1,
        runtimeMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start),
        memory: null,
        errorLine: extractRErrorLine(stderr)
      };
    }
  }

  private runInEphemeralWorker(
    source: string,
    payload: Record<string, unknown>,
    timeoutMs: number
  ): Promise<CodeRunResult> {
    this.cancel();
    return new Promise((resolve) => {
      const { worker, url } = makeBlobWorker(source);
      this.activeWorker = worker;
      this.activeWorkerUrl = url;
      this.activeReject = resolve;

      const cleanup = () => {
        this.clearTimer();
        worker.terminate();
        URL.revokeObjectURL(url);
        if (this.activeWorker === worker) {
          this.activeWorker = null;
          this.activeWorkerUrl = null;
        }
        if (this.activeReject === resolve) {
          this.activeReject = null;
        }
      };

      worker.onmessage = (ev: MessageEvent<CodeRunResult>) => {
        cleanup();
        resolve(ev.data);
      };

      worker.onerror = (ev) => {
        cleanup();
        resolve({
          status: 'error',
          stdout: '',
          stderr: ev.message || 'Worker execution failed.',
          exitCode: 1,
          runtimeMs: 0,
          memory: null,
          errorLine: ev.lineno || null
        });
      };

      this.timeoutHandle = setTimeout(() => {
        cleanup();
        resolve({
          status: 'timeout',
          stdout: '',
          stderr: `Time limit exceeded (${Math.round(timeoutMs / 1000)}s).`,
          exitCode: 124,
          runtimeMs: timeoutMs,
          memory: null,
          errorLine: null
        });
      }, timeoutMs);

      worker.postMessage(payload);
    });
  }

  cancelPythonShell(): void {
    this.clearTimer();
    if (this.pyWorker) {
      this.pyWorker.terminate();
      if (this.pyWorkerUrl) URL.revokeObjectURL(this.pyWorkerUrl);
      this.pyWorker = null;
      this.pyWorkerUrl = null;
    }
    this.activeWorker = null;
    this.activeWorkerUrl = null;
  }

  runPythonShell(
    code: string,
    stdinLines: ReadonlyArray<string>,
    timeoutMs: number,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<{ needInput: boolean; prompt: string; stdout: string; stderr: string; exitCode: number }> {
    this.clearTimer();
    const isCold = !this.pyWorker;
    if (!this.pyWorker) {
      const created = makeBlobWorker(PYTHON_WORKER_SOURCE);
      this.pyWorker = created.worker;
      this.pyWorkerUrl = created.url;
    }

    const worker = this.pyWorker;
    this.activeWorker = worker;
    this.activeWorkerUrl = this.pyWorkerUrl;

    return new Promise((resolve) => {
      let timerStarted = false;
      const armTimeout = (ms: number) => {
        this.clearTimer();
        this.timeoutHandle = setTimeout(() => {
          this.cancelPythonShell();
          resolve({
            needInput: false,
            prompt: '',
            stdout: '',
            stderr: `Time limit exceeded (${Math.round(timeoutMs / 1000)}s).\n`,
            exitCode: 124
          });
        }, ms);
      };
      armTimeout(isCold ? 45000 : timeoutMs);

      worker.onmessage = (
        ev: MessageEvent<{
          type: string;
          phase?: RunnerProgressState['phase'];
          message?: string;
          data?: { needInput: boolean; prompt: string; stdout: string; stderr: string; exitCode: number };
          result?: CodeRunResult;
        }>
      ) => {
        if (ev.data.type === 'progress') {
          onProgress?.({ phase: ev.data.phase ?? 'running', message: ev.data.message ?? 'Running…' });
          if (ev.data.phase === 'running' && !timerStarted) {
            timerStarted = true;
            armTimeout(timeoutMs);
          }
          return;
        }
        if (ev.data.type === 'shell' && ev.data.data) {
          this.clearTimer();
          this.activeWorker = null;
          resolve(ev.data.data);
          return;
        }
        if (ev.data.type === 'result' && ev.data.result) {
          this.clearTimer();
          this.activeWorker = null;
          resolve({
            needInput: false,
            prompt: '',
            stdout: ev.data.result.stdout,
            stderr: ev.data.result.stderr,
            exitCode: ev.data.result.exitCode
          });
        }
      };

      worker.onerror = (ev) => {
        this.clearTimer();
        this.cancelPythonShell();
        resolve({
          needInput: false,
          prompt: '',
          stdout: '',
          stderr: (ev.message || 'Python runtime failed to initialize.') + '\n',
          exitCode: 1
        });
      };

      worker.postMessage({ code, stdinLines: [...stdinLines], mode: 'shell' });
    });
  }

  tracePython(
    request: CodeRunRequest,
    timeoutMs: number,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<ExecutionTracePayload> {
    this.clearTimer();
    const isCold = !this.pyWorker;
    if (!this.pyWorker) {
      const created = makeBlobWorker(PYTHON_WORKER_SOURCE);
      this.pyWorker = created.worker;
      this.pyWorkerUrl = created.url;
    }

    const worker = this.pyWorker;
    this.activeWorker = worker;
    this.activeWorkerUrl = this.pyWorkerUrl;

    return new Promise((resolve) => {
      let timerStarted = false;

      const armTimeout = (ms: number) => {
        this.clearTimer();
        this.timeoutHandle = setTimeout(() => {
          worker.terminate();
          if (this.pyWorkerUrl) URL.revokeObjectURL(this.pyWorkerUrl);
          this.pyWorker = null;
          this.pyWorkerUrl = null;
          this.activeWorker = null;
          this.activeWorkerUrl = null;
          resolve({
            language: 'python',
            steps: [],
            truncated: false,
            source: 'python-trace',
            error: 'Debugging timed out. Check for an infinite loop and try again.'
          });
        }, ms);
      };

      armTimeout(isCold ? 45000 : timeoutMs);

      worker.onmessage = (
        ev: MessageEvent<{
          type: string;
          phase?: RunnerProgressState['phase'];
          message?: string;
          trace?: ExecutionTracePayload;
          result?: CodeRunResult;
        }>
      ) => {
        if (ev.data.type === 'progress') {
          onProgress?.({
            phase: ev.data.phase ?? 'running',
            message: ev.data.message ?? 'Tracing…'
          });
          if (ev.data.phase === 'running' && !timerStarted) {
            timerStarted = true;
            armTimeout(timeoutMs);
          }
          return;
        }
        if (ev.data.type === 'trace' && ev.data.trace) {
          this.clearTimer();
          this.activeWorker = null;
          resolve(ev.data.trace);
          return;
        }
        if (ev.data.type === 'result' && ev.data.result) {
          this.clearTimer();
          this.activeWorker = null;
          resolve({
            language: 'python',
            steps: [],
            truncated: false,
            source: 'python-trace',
            error: ev.data.result.stderr || 'Could not trace this Python program.'
          });
        }
      };

      worker.onerror = (ev) => {
        this.clearTimer();
        worker.terminate();
        if (this.pyWorkerUrl) URL.revokeObjectURL(this.pyWorkerUrl);
        this.pyWorker = null;
        this.pyWorkerUrl = null;
        this.activeWorker = null;
        this.activeWorkerUrl = null;
        resolve({
          language: 'python',
          steps: [],
          truncated: false,
          source: 'python-trace',
          error: ev.message || 'Python runtime failed to initialize.'
        });
      };

      worker.postMessage({ code: request.code, stdin: request.stdin, mode: 'trace' });
    });
  }

  private runPython(
    request: CodeRunRequest,
    timeoutMs: number,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<CodeRunResult> {
    this.clearTimer();
    const isCold = !this.pyWorker;
    if (!this.pyWorker) {
      const created = makeBlobWorker(PYTHON_WORKER_SOURCE);
      this.pyWorker = created.worker;
      this.pyWorkerUrl = created.url;
    }

    const worker = this.pyWorker;
    this.activeWorker = worker;
    this.activeWorkerUrl = this.pyWorkerUrl;

    return new Promise((resolve) => {
      this.activeReject = resolve;
      let timerStarted = false;

      const armTimeout = (ms: number) => {
        this.clearTimer();
        this.timeoutHandle = setTimeout(() => {
          // Kill stuck Python worker so a new clean one starts next run
          worker.terminate();
          if (this.pyWorkerUrl) URL.revokeObjectURL(this.pyWorkerUrl);
          this.pyWorker = null;
          this.pyWorkerUrl = null;
          this.activeWorker = null;
          this.activeWorkerUrl = null;
          this.activeReject = null;
          resolve({
            status: 'timeout',
            stdout: '',
            stderr: `Time limit exceeded (${Math.round(timeoutMs / 1000)}s).`,
            exitCode: 124,
            runtimeMs: timeoutMs,
            memory: null,
            errorLine: null
          });
        }, ms);
      };

      // Give cold Pyodide download generous 45s before switching to execution timeout
      armTimeout(isCold ? 45000 : timeoutMs);

      worker.onmessage = (ev: MessageEvent<{ type: string; phase?: RunnerProgressState['phase']; message?: string; result?: CodeRunResult }>) => {
        if (ev.data.type === 'progress') {
          onProgress?.({
            phase: ev.data.phase ?? 'running',
            message: ev.data.message ?? 'Running…'
          });
          if (ev.data.phase === 'running' && !timerStarted) {
            timerStarted = true;
            armTimeout(timeoutMs);
          }
          return;
        }
        if (ev.data.type === 'result' && ev.data.result) {
          this.clearTimer();
          this.activeWorker = null;
          this.activeReject = null;
          resolve(ev.data.result);
        }
      };

      worker.onerror = (ev) => {
        this.clearTimer();
        worker.terminate();
        if (this.pyWorkerUrl) URL.revokeObjectURL(this.pyWorkerUrl);
        this.pyWorker = null;
        this.pyWorkerUrl = null;
        this.activeWorker = null;
        this.activeWorkerUrl = null;
        this.activeReject = null;
        resolve({
          status: 'error',
          stdout: '',
          stderr: ev.message || 'Python runtime failed to initialize.',
          exitCode: 1,
          runtimeMs: 0,
          memory: null,
          errorLine: null
        });
      };

      worker.postMessage({
        code: request.code,
        stdin: request.stdin,
        ...(request.files && request.files.length > 0 ? { files: request.files } : {})
      });
    });
  }

  private clearTimer(): void {
    if (this.timeoutHandle) {
      clearTimeout(this.timeoutHandle);
      this.timeoutHandle = null;
    }
  }
}
