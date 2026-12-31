// @vitest-environment jsdom
// Browser runner & multi-file resolver verification suite
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { MultiFileResolverService } from './multi-file-resolver.service';
import { BrowserRunnerFactory } from './browser-runner.factory';
import type { CompilerFileTab } from './compiler-state.service';
import { getLanguageById } from '../models/compiler.models';

function tab(id: string, filename: string, languageId: CompilerFileTab['languageId'], code: string): CompilerFileTab {
  return { id, filename, languageId, code, originalCode: code, isDirty: false };
}

describe('Online Compiler Matrix — Browser Multi-File & Adapter Contract', () => {
  const resolver = new MultiFileResolverService();
  const factory = new BrowserRunnerFactory();

  it('resolves JS two-file import cleanly', () => {
    const main = tab('1', 'main.js', 'javascript', 'import { greet } from "./helper.js";\nconsole.log(greet("Athar"));');
    const helper = tab('2', 'helper.js', 'javascript', 'export function greet(name) { return `Hi, ${name}!`; }');
    const res = resolver.resolveForExecution([main, helper], main, 'javascript');
    expect(res.problems).toEqual([]);
    expect(res.bundledCode).toContain('Hi,');
    expect(res.bundledCode).toContain('console.log(greet("Athar"))');
  });

  it('reports missing-export error with file name', () => {
    const main = tab('1', 'main.js', 'javascript', 'import { missingFn } from "./helper.js";\nconsole.log(missingFn());');
    const helper = tab('2', 'helper.js', 'javascript', 'export function greet() { return "hi"; }');
    const problems = resolver.analyzeProject([main, helper], main);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((p) => p.file === 'main.js' && /missingFn|export/i.test(p.message))).toBe(true);
  });

  it('reports circular import warning cleanly', () => {
    const a = tab('1', 'a.js', 'javascript', 'import { b } from "./b.js";\nexport const a = 1;');
    const b = tab('2', 'b.js', 'javascript', 'import { a } from "./a.js";\nexport const b = 2;');
    const problems = resolver.analyzeProject([a, b], a);
    expect(problems.some((p) => /circular/i.test(p.message))).toBe(true);
  });

  it('analyzes Python two-file import cleanly with zero errors', () => {
    const main = tab('1', 'main.py', 'python', 'from helper import greet\nprint(greet("Athar"))');
    const helper = tab('2', 'helper.py', 'python', 'def greet(name):\n    return f"Hi, {name}!"');
    const problems = resolver.analyzeProject([main, helper], main);
    expect(problems).toEqual([]);
  });

  it('inlines HTML linked style.css and app.js', () => {
    const index = tab('1', 'index.html', 'html', '<html><head><link rel="stylesheet" href="style.css"></head><body><h1>Hi</h1><script src="app.js"></script></body></html>');
    const css = tab('2', 'style.css', 'html', 'h1 { color: #2563eb; }');
    const js = tab('3', 'app.js', 'javascript', 'console.log("loaded");');
    const res = resolver.resolveForExecution([index, css, js], index, 'html');
    expect(res.htmlPreview).toContain('color: #2563eb');
    expect(res.htmlPreview).toContain('console.log("loaded")');
  });

  it('HTML browser runner returns the exact shared contract shape', async () => {
    const htmlLang = getLanguageById('html')!;
    const result = await factory.run(
      {
        language: 'html',
        code: '<!doctype html><html><body><h1>Hello, World!</h1></body></html>',
        stdin: '',
      },
      htmlLang
    );
    for (const key of ['status', 'stdout', 'stderr', 'exitCode', 'runtimeMs', 'memory', 'errorLine', 'errorFile']) {
      expect(key in result).toBe(true);
    }
    expect(result.status).toBe('ok');
    expect(result.htmlPreview).toContain('Hello, World!');
  });
});
