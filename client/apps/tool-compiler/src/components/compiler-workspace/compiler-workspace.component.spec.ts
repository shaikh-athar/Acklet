// @vitest-environment jsdom
// apps/tool-compiler/src/components/compiler-workspace/compiler-workspace.component.spec.ts
import '@angular/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementRef } from '@angular/core';
import { getTestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting
} from '@angular/platform-browser/testing';
import { CompilerWorkspaceComponent } from './compiler-workspace.component';
import { CompilerMenuComponent } from '../compiler-menu/compiler-menu.component';
import { ShellTerminalComponent } from '../shell-terminal/shell-terminal.component';
import { ExplorerPanelComponent } from '../explorer-panel/explorer-panel.component';
import { LanguagePickerModalComponent } from '../language-picker-modal/language-picker-modal.component';
import {
  buildLanguagePickerGroups,
  filterLanguagePickerGroups
} from '../../config/language-registry';
import {
  COMPILER_SETTINGS_STORAGE_KEY,
  CompilerSettingsService,
  clampExplorerWidth,
  clampSplitRatio
} from '../../services/compiler-settings.service';
import {
  COMPILER_DRAFTS_STORAGE_KEY,
  COMPILER_MAX_DRAFT_VERSIONS,
  CompilerDraftService
} from '../../services/compiler-draft.service';
import { CompilerFormatService } from '../../services/compiler-format.service';
import { CompilerExecutionService } from '../../services/compiler-execution.service';
import { CompilerTraceService } from '../../services/compiler-trace.service';
import { MultiFileResolverService } from '../../services/multi-file-resolver.service';
import {
  COMPILER_PACKAGES_STORAGE_KEY,
  CompilerPackageManifestService
} from '../../services/compiler-package-manifest.service';
import { CodeRunnerService } from '../../services/code-runner.service';
import {
  BrowserRunnerFactory,
  classifyTypeScriptDiagnostics,
  extractRErrorLine
} from '../../services/browser-runner.factory';
import { ServerRunnerAdapter } from '../../services/server-runner.adapter';
import {
  COMPILER_LIMITS,
  DEFAULT_LANGUAGES,
  detectStdinRequired,
  formatByteLimit,
  getLanguageById
} from '../../models/compiler.models';
import {
  COMPILER_PROJECT_STORAGE_KEY,
  CompilerStateService,
  detectLanguageFromFilename,
  detectLanguageFromSnippet
} from '../../services/compiler-state.service';
import { COMPILER_CONTENT } from '../../config/compiler.content';
import { COMPILER_SCREEN_ROUTES, compilerRoutes } from '../../routes';

describe('Online Compiler Phase 1', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defines 24 active languages (6 browser, 11 server, 4 preview, 3 db) in the single language registry', () => {
    const active = DEFAULT_LANGUAGES.filter(l => l.status === 'active').map(l => l.id);
    expect(active).toEqual([
      'python', 'javascript', 'java', 'c', 'cpp', 'typescript', 'go', 'rust', 'kotlin', 'r', 'sql', 'html', 'bash', 'nodejs', 'ruby', 'php', 'csharp',
      'express', 'flask', 'fastapi', 'springboot', 'postgresql', 'mysql', 'mongodb'
    ]);

    const browserRunners = DEFAULT_LANGUAGES.filter(l => l.status === 'active' && l.runner === 'browser').map(l => l.id);
    expect(browserRunners).toEqual(['python', 'javascript', 'typescript', 'r', 'sql', 'html']);

    const serverRunners = DEFAULT_LANGUAGES.filter(l => l.status === 'active' && l.runner === 'server').map(l => l.id);
    expect(serverRunners).toEqual(['java', 'c', 'cpp', 'go', 'rust', 'kotlin', 'bash', 'nodejs', 'ruby', 'php', 'csharp']);

    const previewRunners = DEFAULT_LANGUAGES.filter(l => l.status === 'active' && l.runner === 'preview').map(l => l.id);
    expect(previewRunners).toEqual(['express', 'flask', 'fastapi', 'springboot']);

    const dbRunners = DEFAULT_LANGUAGES.filter(l => l.status === 'active' && l.runner === 'db').map(l => l.id);
    expect(dbRunners).toEqual(['postgresql', 'mysql', 'mongodb']);

    const ruby = getLanguageById('ruby');
    expect(ruby?.fileName).toBe('main.rb');
    expect(ruby?.timeoutMs).toBe(10000);
    expect(ruby?.errorRegex?.exec("main.rb:4:in `<main>'")?.[1]).toBe('4');
    expect(detectStdinRequired('ruby', 'name = gets.chomp')).toBe(true);

    const php = getLanguageById('php');
    expect(php?.fileName).toBe('main.php');
    expect(php?.timeoutMs).toBe(10000);
    expect(php?.errorRegex?.exec('Fatal error: ... in /code/main.php on line 6')?.[1]).toBe('6');
    expect(detectStdinRequired('php', '$name = fgets(STDIN);')).toBe(true);

    const csharp = getLanguageById('csharp');
    expect(csharp?.fileName).toBe('main.cs');
    expect(csharp?.timeoutMs).toBe(30000);
    expect(csharp?.errorRegex?.exec('/tmp/app/Program.cs(5,13): error CS0029')?.[1]).toBe('5');
    expect(detectStdinRequired('csharp', 'var name = Console.ReadLine();')).toBe(true);

    const kotlin = getLanguageById('kotlin');
    expect(kotlin?.fileName).toBe('main.kt');
    expect(kotlin?.errorRegex?.exec('main.kt:5: error')?.[1]).toBe('5');

    const rLang = getLanguageById('r');
    expect(rLang?.runner).toBe('browser');
    expect(extractRErrorLine('Error: <text>:3:1: unexpected symbol')).toBe(3);
    expect(extractRErrorLine('Error in line 7: object not found')).toBe(7);
  });

  it('provides non-empty starter code for every active language', () => {
    for (const lang of DEFAULT_LANGUAGES.filter(l => l.status === 'active')) {
      expect(lang.starterCode.trim().length).toBeGreaterThan(10);
      expect(lang.defaultFilename.endsWith(`.${lang.extension}`)).toBe(true);
    }
  });

  it('clamps split ratio within safe bounds', () => {
    expect(clampSplitRatio(5)).toBe(COMPILER_LIMITS.minSplitRatio);
    expect(clampSplitRatio(95)).toBe(COMPILER_LIMITS.maxSplitRatio);
    expect(clampSplitRatio(52.34)).toBe(52.3);
    expect(clampSplitRatio(Number.NaN)).toBe(COMPILER_LIMITS.defaultSplitRatio);
  });

  it('persists and restores settings via CompilerSettingsService', () => {
    const service = new CompilerSettingsService();
    expect(service.settings().indentSize).toBe(4);
    expect(service.settings().autocomplete).toBe(true);

    service.toggleAutocomplete();
    service.setIndentSize(2);
    service.setSplitRatio(62.5);

    const raw = localStorage.getItem(COMPILER_SETTINGS_STORAGE_KEY);
    expect(raw).toBeTruthy();

    const reloaded = new CompilerSettingsService();
    expect(reloaded.settings().autocomplete).toBe(false);
    expect(reloaded.settings().indentSize).toBe(2);
    expect(reloaded.settings().splitRatio).toBe(62.5);
  });

  it('opens the IDE directly on root route without a landing page', () => {
    expect(COMPILER_SCREEN_ROUTES.map(r => r.path)).toEqual(['', 'input', 'output']);
    expect(COMPILER_CONTENT.landing.heroHeadlines.length).toBeGreaterThanOrEqual(4);
    expect(COMPILER_CONTENT.landing.popularChipGroups.length).toBeGreaterThanOrEqual(2);
  });

  it('detects languages from filenames and pasted snippets', () => {
    expect(detectLanguageFromFilename('script.py')).toBe('python');
    expect(detectLanguageFromFilename('Main.java')).toBe('java');
    expect(detectLanguageFromFilename('algo.cpp')).toBe('cpp');
    expect(detectLanguageFromFilename('noext')).toBeNull();
    expect(detectLanguageFromSnippet('#include <iostream>\nint main() { std::cout << 1; }')).toBe('cpp');
    expect(detectLanguageFromSnippet('console.log("hi");')).toBe('javascript');
  });

  it('imports multiple existing code files as tabs, validates dynamic maxCodeBytes limit, and closes tabs cleanly', async () => {
    const state = new CompilerStateService();
    const expectedLimitLabel = formatByteLimit(COMPILER_LIMITS.maxCodeBytes);
    const cppFile = new File(['#include <iostream>\nint main(){return 0;}'], 'demo.cpp', {
      type: 'text/x-c++src'
    });
    const jsFile = new File(['console.log("hi")'], 'app.js', {
      type: 'text/javascript'
    });
    const largeValidFile = new File(['// ok\n'.repeat(Math.floor((400 * 1024) / 6))], 'big_valid.py', {
      type: 'text/x-python'
    });
    const hugeFile = new File(['x'.repeat(COMPILER_LIMITS.maxCodeBytes + 10)], 'huge.py', {
      type: 'text/x-python'
    });

    const multi = await state.importCodeFiles([cppFile, jsFile, largeValidFile, hugeFile]);
    expect(multi.imported).toHaveLength(3);
    expect(multi.rejected).toHaveLength(1);
    expect(multi.rejected[0].error).toContain(expectedLimitLabel);
    expect(state.openFiles().map(f => f.filename)).toEqual(['main.py', 'demo.cpp', 'app.js', 'big_valid.py']);
    expect(state.activeLanguageId()).toBe('python');

    const cppTab = state.openFiles().find(f => f.filename === 'demo.cpp')!;
    state.selectFileTab(cppTab.id);
    expect(state.activeLanguageId()).toBe('cpp');

    state.stdin.set('42\n');
    const snap = state.prepareRunSnapshot();
    expect(snap.filename).toBe('demo.cpp');
    expect(snap.stdinSnapshot).toBe('42\n');
    expect(snap.lineCount).toBe(2);

    state.closeFileTab(cppTab.id);
    expect(state.openFiles().map(f => f.filename)).toEqual(['main.py', 'app.js', 'big_valid.py']);

    state.startOver();
    expect(state.openFiles().map(f => f.filename)).toEqual(['main.py']);
    expect(state.activeLanguageId()).toBe('python');
    expect(state.lastRun()).toBeNull();
    expect(state.stdin()).toBe('');
  });

  it('toggles expanded state in memory and resets on startOver', () => {
    const state = new CompilerStateService();
    expect(state.expanded()).toBe(false);

    state.toggleExpanded();
    expect(state.expanded()).toBe(true);

    state.setExpanded(true);
    expect(state.expanded()).toBe(true);

    state.startOver();
    expect(state.expanded()).toBe(false);
  });

  it('uses custom tsTooltip directive and zero native title attributes across compiler components', () => {
    const cmp = (CompilerWorkspaceComponent as any)['\u0275cmp'];
    expect(cmp).toBeDefined();
    const consts = JSON.stringify(cmp.consts ?? []);
    expect(consts).toContain('tsTooltip');
    expect(consts).not.toMatch(/"title",/);
  });

  it('formats JavaScript with Prettier and brace/Python languages deterministically honoring indentSize', async () => {
    const formatter = new CompilerFormatService();

    const jsRes = await formatter.format('const a=1;function f(){return a+2}', 'javascript', 2);
    expect(jsRes.engine).toBe('prettier');
    expect(jsRes.changed).toBe(true);
    expect(jsRes.code).toContain('  return a + 2;');

    const cppRes = await formatter.format('#include <iostream>\nint main(){\nstd::cout<<1;\n}', 'cpp', 4);
    expect(cppRes.engine).toBe('indent');
    expect(cppRes.code).toContain('    std::cout<<1;');

    const pyRes = await formatter.format('def foo():\n  return 1   \n', 'python', 4);
    expect(pyRes.engine).toBe('indent');
    expect(pyRes.code).toBe('def foo():\n    return 1\n');
  });

  it('auto-saves drafts, deduplicates identical snapshots, caps history at 20, and restores files', () => {
    const drafts = new CompilerDraftService();
    const state = new CompilerStateService();

    const baseInput = {
      activeFilename: 'main.py',
      activeLanguageId: 'python' as const,
      activeCode: 'print(0)',
      stdin: '',
      files: [{ id: 't1', filename: 'main.py', languageId: 'python' as const, code: 'print(0)' }]
    };

    expect(drafts.saveSnapshot(baseInput)).not.toBeNull();
    // Duplicate snapshot is skipped
    expect(drafts.saveSnapshot(baseInput)).toBeNull();

    for (let i = 1; i <= 24; i += 1) {
      drafts.saveSnapshot({
        ...baseInput,
        activeCode: `print(${i})`,
        files: [{ id: 't1', filename: 'main.py', languageId: 'python' as const, code: `print(${i})` }]
      });
    }

    expect(drafts.versions()).toHaveLength(COMPILER_MAX_DRAFT_VERSIONS);
    expect(drafts.versions()[0].code).toBe('print(24)');
    expect(localStorage.getItem(COMPILER_DRAFTS_STORAGE_KEY)).toBeTruthy();

    // Restore older snapshot into state
    const older = drafts.versions()[5];
    state.restoreFiles(older.files, older.stdin, older.filename);
    expect(state.currentCode()).toBe(older.code);

    drafts.deleteSnapshot(older.id);
    expect(drafts.versions()).toHaveLength(COMPILER_MAX_DRAFT_VERSIONS - 1);

    drafts.clearAll();
    expect(drafts.versions()).toHaveLength(0);
  });

  it('returns SANDBOX_UNAVAILABLE gracefully when execution HTTP client is offline', async () => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
    getTestBed().resetTestingModule();
    const execSvc = getTestBed().runInInjectionContext(() => new CompilerExecutionService());
    const res = await execSvc.execute({
      languageId: 'python',
      filename: 'main.py',
      code: 'print("hi")',
      stdin: ''
    });
    expect(res.status).toBe('SANDBOX_UNAVAILABLE');
    expect(res.message).toBeTruthy();
  });

  it('returns honest unsupported trace for non-Python languages and locates next breakpoints', () => {
    const tracer = new CompilerTraceService();

    const javaTrace = tracer.buildUnsupportedTrace('java');
    expect(javaTrace.source).toBe('unsupported');
    expect(javaTrace.steps).toEqual([]);
    expect(javaTrace.note).toContain('Python');

    const steps = [
      { line: 1, event: 'step' as const, funcName: '<module>', locals: {} },
      { line: 2, event: 'step' as const, funcName: '<module>', locals: {} },
      { line: 5, event: 'step' as const, funcName: '<module>', locals: { x: '1' } },
      { line: 8, event: 'step' as const, funcName: '<module>', locals: { x: '2' } }
    ];
    expect(tracer.findNextBreakpointStep(steps, 0, [5, 8])).toBe(2);
    expect(tracer.findNextBreakpointStep(steps, 2, [5, 8])).toBe(3);
    expect(tracer.findNextBreakpointStep(steps, 3, [5, 8])).toBe(-1);
    expect(tracer.findNextBreakpointStep(steps, 0, [])).toBe(-1);
  });

  it('routes /c/:code to the read-only compiler share view', () => {
    expect(compilerRoutes.some((r) => r.path === 'c/:code')).toBe(true);
  });

  it('CodeRunnerService runs HTML preview safely and returns unsupported for unknown languages', async () => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
    getTestBed().resetTestingModule();
    getTestBed().configureTestingModule({
      providers: [BrowserRunnerFactory, ServerRunnerAdapter, CodeRunnerService]
    });
    const runner = getTestBed().inject(CodeRunnerService);

    const htmlRes = await runner.run({
      language: 'html',
      code: '<h1>Hi</h1>',
      stdin: ''
    });
    expect(htmlRes.status).toBe('ok');
    expect(htmlRes.htmlPreview).toBe('<h1>Hi</h1>');

    const unknownRes = await runner.run({
      language: 'unknown-lang' as never,
      code: 'print(1)',
      stdin: ''
    });
    expect(unknownRes.status).toBe('unsupported');
  });

  it('classifies TypeScript diagnostics (valid code, type error with line, deprecation ignored) and times out infinite loops', async () => {
    const tsApi = (await import('typescript')).default ?? (await import('typescript'));
    const opts = {
      module: tsApi.ModuleKind.CommonJS,
      target: tsApi.ScriptTarget.ES2020,
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      noLib: true
    };
    const ambient =
      'declare var console: { log(...a: any[]): void }; declare interface Object {} declare interface Function {} declare interface Boolean {} declare interface Number {} declare interface String {} declare interface Array<T> {}';

    const checkCode = (src: string) => {
      const sf = tsApi.createSourceFile('main.ts', src, tsApi.ScriptTarget.ES2020, true);
      const libSf = tsApi.createSourceFile('lib.acklet.d.ts', ambient, tsApi.ScriptTarget.ES2020, true);
      const host = {
        getSourceFile: (f: string) => (f === 'main.ts' ? sf : f === 'lib.acklet.d.ts' ? libSf : undefined),
        writeFile: () => {},
        getCurrentDirectory: () => '',
        getDirectories: () => [],
        fileExists: (f: string) => f === 'main.ts' || f === 'lib.acklet.d.ts',
        readFile: () => '',
        getCanonicalFileName: (f: string) => f,
        useCaseSensitiveFileNames: () => true,
        getNewLine: () => '\n',
        getDefaultLibFileName: () => 'lib.acklet.d.ts'
      };
      const program = tsApi.createProgram(['main.ts', 'lib.acklet.d.ts'], opts, host);
      return classifyTypeScriptDiagnostics(tsApi, [
        ...program.getSyntacticDiagnostics(sf),
        ...program.getSemanticDiagnostics(sf)
      ]);
    };

    // 1. Valid TypeScript code -> zero errors
    const valid = checkCode('interface User { name: string }\nconst u: User = { name: "World" };\nconsole.log(u.name);');
    expect(valid.errors).toHaveLength(0);

    // 2. Type error -> exact line number (line 2)
    const bad = checkCode('const a: number = 1;\nconst x: number = "a";');
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0].line).toBe(2);
    expect(bad.errors[0].code).toBe(2322);

    // 3. Deprecation / Warning diagnostics ignored and do not block execution
    const mixed = classifyTypeScriptDiagnostics(tsApi, [
      { category: tsApi.DiagnosticCategory.Error, code: 5107, messageText: "Option 'module=None' is deprecated." },
      { category: tsApi.DiagnosticCategory.Warning, code: 9999, messageText: 'Advisory warning' }
    ]);
    expect(mixed.errors).toHaveLength(0);
    expect(mixed.warnings).toHaveLength(2);

    // 4. Infinite loop timeout (mock Worker that never replies)
    const origWorker = globalThis.Worker;
    const origCreateUrl = URL.createObjectURL;
    const origRevokeUrl = URL.revokeObjectURL;
    const terminate = vi.fn();
    globalThis.Worker = class {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: ErrorEvent) => void) | null = null;
      postMessage() {}
      terminate = terminate;
    } as unknown as typeof Worker;
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    try {
      const factory = new BrowserRunnerFactory();
      const timeoutRes = await factory.run(
        { language: 'javascript', code: 'while(true){}', stdin: '' },
        { ...DEFAULT_LANGUAGES[1], timeoutMs: 30 }
      );
      expect(timeoutRes.status).toBe('timeout');
      expect(terminate).toHaveBeenCalledOnce();
    } finally {
      globalThis.Worker = origWorker;
      URL.createObjectURL = origCreateUrl;
      URL.revokeObjectURL = origRevokeUrl;
    }
  });
});

describe('Online Compiler — Expand Tool Area component behavior', () => {
  beforeEach(() => {
    try {
      getTestBed().initTestEnvironment(
        BrowserTestingModule,
        platformBrowserTesting()
      );
    } catch {
      // Already initialized in this worker
    }
    getTestBed().resetTestingModule();
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('declares expand/collapse button with ARIA attrs, live region, icon swap, and reduced-motion rules', () => {
    const cmp = (CompilerWorkspaceComponent as any)['\u0275cmp'];
    expect(cmp).toBeDefined();
    const consts = JSON.stringify(cmp.consts ?? []);
    const styles = (cmp.styles ?? []).join('\n');
    expect(consts).toContain('tc-expand-fab');
    expect(consts).toContain('aria-live');
    expect(styles).toContain('prefers-reduced-motion');
    expect(styles).toContain('env(safe-area-inset-left)');
    expect(styles).toContain('100dvh');
  });

  it('toggles expanded state, updates announcement, preserves split ratio, and honors Escape guards', () => {
    const tb = getTestBed();
    tb.configureTestingModule({ providers: [CompilerStateService, CompilerSettingsService] });
    const comp = tb.runInInjectionContext(() => new CompilerWorkspaceComponent());
    const settingsSvc = tb.inject(CompilerSettingsService);
    settingsSvc.setSplitRatio(62);

    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    try {
      // Collapsed: Escape must NOT exit/prevent
      const collapsedEsc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      expect(comp.shouldExitExpandedOnEscape(collapsedEsc)).toBe(false);

      // Enter expanded mode
      comp.onToggleExpand();
      expect(comp.state.expanded()).toBe(true);
      expect(comp.expandAnnouncement()).toBe('Expanded view on');

      // Already consumed by Monaco/widget
      const preventedEsc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      preventedEsc.preventDefault();
      expect(comp.shouldExitExpandedOnEscape(preventedEsc)).toBe(false);

      // Monaco find widget visible
      const findWidget = document.createElement('div');
      findWidget.className = 'find-widget visible';
      document.body.appendChild(findWidget);
      expect(comp.shouldExitExpandedOnEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(false);
      findWidget.remove();

      // Modal dialog open
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      document.body.appendChild(dialog);
      expect(comp.shouldExitExpandedOnEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(false);
      dialog.remove();

      // Clean expanded state: Escape exits and restores ratio
      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      expect(comp.shouldExitExpandedOnEscape(escEvent)).toBe(true);
      comp.onGlobalKeyDown(escEvent);
      expect(escEvent.defaultPrevented).toBe(true);
      expect(comp.state.expanded()).toBe(false);
      expect(comp.expandAnnouncement()).toBe('Expanded view off');
      expect(settingsSvc.settings().splitRatio).toBe(62);
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it('manages Debug breakpoints per tab, continue jumps, step bounds, speed, and clears highlight on tab switch', () => {
    const tb = getTestBed();
    tb.configureTestingModule({ providers: [CompilerStateService, CompilerSettingsService] });
    const comp = tb.runInInjectionContext(() => new CompilerWorkspaceComponent());

    const firstTabId = comp.state.activeFileId();
    comp.toggleBreakpoint(5);
    comp.toggleBreakpoint(2);
    expect(comp.activeBreakpoints()).toEqual([2, 5]);
    comp.toggleBreakpoint(2);
    expect(comp.activeBreakpoints()).toEqual([5]);

    comp.activeTrace.set({
      language: 'python',
      source: 'python-trace',
      truncated: false,
      steps: [
        { line: 1, event: 'step', funcName: '<module>', locals: {}, stack: ['<module>'] },
        { line: 2, event: 'step', funcName: '<module>', locals: { n: '1' }, stack: ['<module>'] },
        { line: 5, event: 'call', funcName: 'greet', locals: { name: "'Athar'" }, stack: ['<module>', "greet(name='Athar')"] },
        { line: 6, event: 'return', funcName: 'greet', locals: { name: "'Athar'" }, stdoutDelta: 'FizzBuzz ', stack: ['<module>', "greet(name='Athar')"] }
      ]
    });

    comp.setTraceStep(-10);
    expect(comp.traceIndex()).toBe(0);
    expect(comp.traceLine()).toBe(1);

    comp.continueTrace();
    expect(comp.traceIndex()).toBe(2);
    expect(comp.traceLine()).toBe(5);
    expect(comp.traceStackFrames()).toEqual(['<module>', "greet(name='Athar')"]);

    comp.continueTrace();
    expect(comp.traceIndex()).toBe(3);
    expect(comp.traceStdout()).toBe('FizzBuzz ');

    comp.stepTrace(99);
    expect(comp.traceIndex()).toBe(3);

    comp.setTraceSpeed(2);
    expect(comp.traceSpeed()).toBe(2);
    comp.setTraceSpeed(0.5);
    expect(comp.traceSpeed()).toBe(0.5);

    comp.restartTrace();
    expect(comp.traceIndex()).toBe(0);
    expect(comp.traceLine()).toBe(1);

    // Switching tabs isolates breakpoints and clears highlight
    comp.addTab();
    expect(comp.activeBreakpoints()).toEqual([]);
    expect(comp.traceLine()).toBeNull();

    // Switching back restores tab breakpoints
    const origTab = comp.state.openFiles().find((f) => f.id === firstTabId)!;
    comp.selectTab(origTab);
    expect(comp.activeBreakpoints()).toEqual([5]);

    comp.clearBreakpoints();
    expect(comp.activeBreakpoints()).toEqual([]);

    comp.openOutputTab();
    expect(comp.outputTab()).toBe('output');
    expect(comp.traceLine()).toBeNull();
  });

  it('detects stdin requirements per language from the single registry and hides panel for Hello World', () => {
    for (const lang of DEFAULT_LANGUAGES) {
      expect(detectStdinRequired(lang.id, lang.starterCode)).toBe(false);
    }

    const cases: Array<[Parameters<typeof detectStdinRequired>[0], string, string]> = [
      ['python', 'name = input("Name: ")\nprint(f"Hi, {name}")', 'print("Hello, World!")'],
      ['javascript', 'const name = prompt("Name?");', 'console.log("Hello");'],
      ['javascript', 'process.stdin.on("data", () => {});', 'const x = 1 + 2;'],
      ['typescript', 'const line = readline();', 'console.log("Hello");'],
      ['java', 'Scanner sc = new Scanner(System.in);', 'System.out.println("Hello");'],
      ['java', 'BufferedReader br = new BufferedReader(r);', 'int x = 10;'],
      ['c', 'scanf("%d", &n);', 'printf("Hello\\n");'],
      ['cpp', 'std::cin >> x;', 'std::cout << "Hello";'],
      ['c', 'char c = getchar();', 'return 0;'],
      ['c', 'fgets(buf, 32, stdin);', 'puts("hi");'],
      ['go', 'r := bufio.NewReader(os.Stdin)', 'fmt.Println("Hello")'],
      ['go', 's := bufio.NewScanner(os.Stdin)', 'x := 1'],
      ['go', 'fmt.Scan(&name)', 'fmt.Println(name)'],
      ['rust', 'io::stdin().read_line(&mut s).unwrap();', 'println!("Hello");'],
      ['kotlin', 'val name = readln()', 'println("Hello")'],
      ['kotlin', 'val name = readLine()', 'println("Hello")']
    ];
    for (const [langId, needsInput, noInput] of cases) {
      expect(detectStdinRequired(langId, needsInput)).toBe(true);
      expect(detectStdinRequired(langId, noInput)).toBe(false);
    }
    expect(detectStdinRequired('html', '<input type="text" />')).toBe(false);
    expect(detectStdinRequired('sql', 'SELECT input FROM t;')).toBe(false);
  });

  it('controls stdin panel visibility, Send, Clear, Close, and Ctrl/Cmd+Enter shortcut', () => {
    const tb = getTestBed();
    tb.configureTestingModule({ providers: [CompilerStateService, CompilerSettingsService] });
    const comp = tb.runInInjectionContext(() => new CompilerWorkspaceComponent());

    // Hidden by default on Python Hello World
    expect(comp.showStdinDock()).toBe(false);

    // Even leftover text must not keep Hello World open
    comp.state.stdin.set('old text');
    expect(comp.showStdinDock()).toBe(false);

    // Show when code calls input() (debounced on typing path)
    vi.useFakeTimers();
    comp.onCodeChange('name = input()\nprint(f"Hi, {name}")');
    expect(comp.codeNeedsStdin()).toBe(false);
    vi.advanceTimersByTime(COMPILER_LIMITS.stdinCheckDebounceMs + 20);
    vi.useRealTimers();
    expect(comp.codeNeedsStdin()).toBe(true);
    expect(comp.showStdinDock()).toBe(true);

    // Close hides it even when input() is still in code
    comp.onCloseStdin();
    expect(comp.showStdinDock()).toBe(false);

    // Toggle re-opens it
    comp.toggleStdinDock();
    expect(comp.showStdinDock()).toBe(true);

    // Clear empties input
    comp.state.stdin.set('Athar');
    comp.onClearStdin();
    expect(comp.state.stdin()).toBe('');

    // Ctrl/Cmd+Enter triggers send (calls onRun)
    const runSpy = vi.spyOn(comp, 'onRun').mockResolvedValue();
    comp.state.stdin.set('Athar');
    const ev = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true });
    comp.onStdinKeyDown(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(runSpy).toHaveBeenCalledTimes(1);

    // Plain Enter inserts newline (does not submit)
    const plainEnter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    comp.onStdinKeyDown(plainEnter);
    expect(plainEnter.defaultPrevented).toBe(false);
    expect(runSpy).toHaveBeenCalledTimes(1);

    // EOFError forces panel open even if dismissed
    comp.onCloseStdin();
    comp.stdinRequestedByError.set(true);
    comp.stdinDismissed.set(false);
    expect(comp.showStdinDock()).toBe(true);
  });

  it('removes Dark mode from 3-dot menu, keeps all required items, and closes on Escape', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const menuSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/tool-compiler/src/components/compiler-menu/compiler-menu.component.ts'),
      'utf8'
    );
    expect(menuSrc).not.toContain('themeToggle');
    expect(menuSrc).not.toMatch(/Dark mode|Light mode/i);
    for (const label of [
      'Autocomplete',
      'Indent',
      'Format code',
      'Restore code',
      'Full screen',
      'My snippets',
      'Packages',
      'Download current file',
      'Download project (.zip)'
    ]) {
      expect(menuSrc).toContain(label);
    }
    expect(menuSrc).not.toContain('Contact us');

    const tb = getTestBed();
    tb.configureTestingModule({
      providers: [{ provide: ElementRef, useValue: new ElementRef(document.createElement('div')) }]
    });
    const menu = tb.runInInjectionContext(() => new CompilerMenuComponent());
    expect(menu.disclosure.open()).toBe(false);
    menu.toggle();
    expect(menu.disclosure.open()).toBe(true);
    menu.onEscape();
    expect(menu.disclosure.open()).toBe(false);
    menu.toggle();
    expect(menu.disclosure.open()).toBe(true);
    menu.onDocumentClick({ target: document.body } as unknown as MouseEvent);
    expect(menu.disclosure.open()).toBe(false);
    menu.ngOnDestroy();
  });

  it('mounts ShellTerminalComponent cleanly with fit/clear/resetInputLine and undoable restore', () => {
    const tb = getTestBed();
    tb.configureTestingModule({
      imports: [ShellTerminalComponent],
      providers: [CompilerStateService, CompilerSettingsService]
    });
    const termFixture = tb.createComponent(ShellTerminalComponent);
    termFixture.detectChanges();
    expect(() => termFixture.componentInstance.fit()).not.toThrow();
    expect(() => termFixture.componentInstance.clear()).not.toThrow();
    expect(() => termFixture.componentInstance.resetInputLine()).not.toThrow();

    const comp = tb.runInInjectionContext(() => new CompilerWorkspaceComponent());
    comp.state.setCode('print("v1")');
    comp.draftService.saveSnapshot({
      activeFilename: 'main.py',
      activeLanguageId: 'python',
      activeCode: 'print("v1")',
      stdin: '',
      files: comp.state.openFiles(),
      label: 'V1'
    });
    comp.state.setCode('print("v2")');
    const v1 = comp.draftService.versions().find((v) => v.code === 'print("v1")')!;
    comp.restoreSnapshot(v1);
    expect(comp.currentCode()).toBe('print("v1")');
    expect(comp.draftService.versions().some((v) => v.label === 'Before restore')).toBe(true);
  });

  it('persists Explorer width/collapse & Output collapse state, duplicates files, and handles Ctrl/Cmd+B', () => {
    expect(clampExplorerWidth(50)).toBe(COMPILER_LIMITS.minExplorerWidth);
    expect(clampExplorerWidth(900)).toBe(COMPILER_LIMITS.maxExplorerWidth);
    expect(clampExplorerWidth(240)).toBe(240);

    const tb = getTestBed();
    tb.configureTestingModule({
      providers: [
        CompilerStateService,
        CompilerSettingsService,
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) }
      ]
    });
    const settingsSvc = tb.inject(CompilerSettingsService);
    settingsSvc.setExplorerWidth(280);
    settingsSvc.setExplorerOpen(false);
    settingsSvc.setOutputOpen(false);
    const saved = JSON.parse(localStorage.getItem(COMPILER_SETTINGS_STORAGE_KEY) || '{}');
    expect(saved.explorerWidth).toBe(280);
    expect(saved.explorerOpen).toBe(false);
    expect(saved.outputOpen).toBe(false);

    const comp = tb.runInInjectionContext(() => new CompilerWorkspaceComponent());
    const initialCount = comp.state.openFiles().length;
    comp.onExplorerDuplicateFile(comp.state.activeFileId());
    expect(comp.state.openFiles().length).toBe(initialCount + 1);
    comp.onExplorerCreateFolder('src');
    expect(comp.state.folders()).toEqual(['src']);

    // Ctrl+B toggles Explorer back open
    const ev = new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, cancelable: true });
    comp.onGlobalKeyDown(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(settingsSvc.settings().explorerOpen).toBe(true);

    // ExplorerPanelComponent collapse & context menu behavior
    const exp = tb.runInInjectionContext(() => new ExplorerPanelComponent());
    exp.triggerDuplicate('x');
    exp.toggleFolder('src');
    expect(exp.collapsedFolders().has('src')).toBe(true);
    exp.toggleFolder('src');
    expect(exp.collapsedFolders().has('src')).toBe(false);
  });

  it('groups language picker categories, filters by name/alias, handles Show N More, and guards unsaved changes', () => {
    const groups = buildLanguagePickerGroups();
    expect(groups.map((g) => g.label)).toEqual([
      'Programming Languages',
      'Web Languages',
      'Backend',
      'Databases'
    ]);

    const programming = groups.find((g) => g.id === 'programming')!;
    expect(programming.items.map((i) => i.name)).toEqual([
      'Python', 'JavaScript', 'Java', 'C', 'C++', 'TypeScript', 'Go', 'Rust', 'Kotlin', 'C#', 'PHP', 'Ruby', 'R', 'Bash / sh', 'SQL (SQLite)'
    ]);

    const web = groups.find((g) => g.id === 'web')!;
    expect(web.items.map((i) => i.name)).toEqual(['HTML']);

    const backend = groups.find((g) => g.id === 'backend')!;
    expect(backend.items.map((i) => i.name)).toEqual([
      'Node.js', 'Express', 'Flask', 'FastAPI', 'Spring Boot', 'Kotlin', 'Go'
    ]);
    expect(backend.items.find((i) => i.name === 'Kotlin')?.status).toBe('active');
    expect(backend.items.find((i) => i.name === 'Go')?.status).toBe('active');
    expect(backend.items.find((i) => i.name === 'Node.js')?.status).toBe('active');
    expect(backend.items.find((i) => i.name === 'Express')?.status).toBe('active');

    const dbs = groups.find((g) => g.id === 'databases')!;
    expect(dbs.items.map((i) => i.name)).toEqual(['SQL (SQLite)', 'PostgreSQL', 'MySQL', 'MongoDB']);

    // Alias filtering
    const jsMatch = filterLanguagePickerGroups('js').flatMap((g) => g.items);
    expect(jsMatch.some((i) => i.languageId === 'javascript')).toBe(true);
    const cppMatch = filterLanguagePickerGroups('c++').flatMap((g) => g.items);
    expect(cppMatch.some((i) => i.languageId === 'cpp')).toBe(true);
    expect(filterLanguagePickerGroups('zzzz-nonexistent')).toEqual([]);

    // Modal Show N More & disabled coming-soon tile
    const tb = getTestBed();
    tb.configureTestingModule({
      providers: [
        CompilerStateService,
        CompilerSettingsService,
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) }
      ]
    });
    const modal = tb.runInInjectionContext(() => new LanguagePickerModalComponent());
    const progGroup = groups.find((g) => g.id === 'programming')!;
    expect(progGroup.items.length).toBeGreaterThan(6);

    let selectedId = '';
    modal.selectLanguage.subscribe((id) => (selectedId = id));
    const soonTile = backend.items.find((i) => i.name === 'Spring Boot')!;
    expect(soonTile.status).toBe('active');
    const soonItem = { ...soonTile, key: 'synthetic-soon', status: 'coming_soon' as const };
    modal.onSelect(soonItem);
    expect(selectedId).toBe('');
    expect(modal.tileAriaLabel(soonItem)).toContain('coming soon');

    // Unsaved changes confirm on language switch & delete + folder rename updates file paths
    localStorage.removeItem(COMPILER_PROJECT_STORAGE_KEY);
    const comp = tb.runInInjectionContext(() => new CompilerWorkspaceComponent());
    comp.state.setCode('print("custom user code")');
    expect(comp.state.isFileDirty(comp.state.activeFile())).toBe(true);
    comp.onPickerLanguageSelected('java');
    expect(comp.pendingLanguageSwitch()?.id).toBe('java');
    comp.confirmNewFileForLanguage(comp.pendingLanguageSwitch()!);
    expect(comp.state.openFiles().length).toBe(2);

    // Validation & folder rename sync
    expect(comp.state.createNamedFile('').ok).toBe(false);
    expect(comp.state.createNamedFile('bad:name.py').ok).toBe(false);
    expect(comp.state.createNamedFile('main.py').ok).toBe(false);
    comp.state.addFolder('utils');
    const created = comp.state.createNamedFile('math_ops.py', 'utils');
    expect(created.ok).toBe(true);
    expect(created.tab?.folder).toBe('utils');
    const renamed = comp.state.renameFolder('utils', 'lib');
    expect(renamed.ok).toBe(true);
    expect(comp.state.openFiles().find((f) => f.filename === 'math_ops.py')?.folder).toBe('lib');

    // Delete dirty file triggers confirmation
    const dirtyFile = comp.state.openFiles().find((f) => f.filename === 'main.py')!;
    comp.requestCloseTab(dirtyFile.id);
    expect(comp.pendingDeleteFile()?.id).toBe(dirtyFile.id);
  });

  it('resolves multi-file JS, Python, HTML imports and reports missing exports & circular imports', () => {
    const resolver = new MultiFileResolverService();

    // JS two-file import & bundle
    const jsEntry = { id: '1', filename: 'main.js', languageId: 'javascript' as const, code: 'import { add } from "./math.js";\nconsole.log(add(2, 3));' };
    const jsMod = { id: '2', filename: 'math.js', languageId: 'javascript' as const, code: 'export function add(a, b) { return a + b; }' };
    const jsRes = resolver.resolveForExecution([jsEntry, jsMod], jsEntry, 'javascript');
    expect(jsRes.problems).toEqual([]);
    expect(jsRes.bundledCode).toContain('function add(a, b)');

    // Missing export error
    const badEntry = { ...jsEntry, code: 'import { missingFn } from "./math.js";' };
    const badProblems = resolver.analyzeProject([badEntry, jsMod], badEntry);
    expect(badProblems.some((p) => p.severity === 'error' && p.message.includes('Missing export'))).toBe(true);

    // Circular import warning
    const cycA = { id: 'a', filename: 'a.js', languageId: 'javascript' as const, code: 'import { b } from "./b.js";\nexport const a = 1;' };
    const cycB = { id: 'b', filename: 'b.js', languageId: 'javascript' as const, code: 'import { a } from "./a.js";\nexport const b = 2;' };
    const cycProblems = resolver.analyzeProject([cycA, cycB], cycA);
    expect(cycProblems.some((p) => p.severity === 'warning' && p.message.includes('Circular import'))).toBe(true);

    // HTML inline CSS & JS
    const htmlFile = { id: 'h', filename: 'index.html', languageId: 'html' as const, code: '<link rel="stylesheet" href="style.css"><script src="app.js"></script>' };
    const cssFile = { id: 'c', filename: 'style.css', languageId: 'html' as const, code: 'h1 { color: red; }' };
    const appJs = { id: 'j', filename: 'app.js', languageId: 'javascript' as const, code: 'console.log(1);' };
    const htmlRes = resolver.resolveForExecution([htmlFile, cssFile, appJs], htmlFile, 'html');
    expect(htmlRes.htmlPreview).toContain('<style>');
    expect(htmlRes.htmlPreview).toContain('h1 { color: red; }');
    expect(htmlRes.htmlPreview).toContain('<script>');
  });

  it('persists approved package Enable/Disable toggles and rejects unapproved names', () => {
    const svc = new CompilerPackageManifestService();
    const manifest = {
      languageId: 'python' as const,
      packageManager: 'pip',
      packages: [{ name: 'numpy', version: '2.1.3', description: 'Arrays' }]
    };
    expect(svc.checkPackageApproval(manifest, 'numpy==2.1.3').approved).toBe(true);
    expect(svc.checkPackageApproval(manifest, 'evil-unapproved-pkg').approved).toBe(false);
    expect(svc.toggleEnabled('python', 'numpy')).toBe(true);
    expect(svc.isEnabled('python', 'numpy')).toBe(true);
    expect(JSON.parse(localStorage.getItem(COMPILER_PACKAGES_STORAGE_KEY) || '{}').python).toEqual(['numpy']);
    expect(svc.toggleEnabled('python', 'numpy')).toBe(false);
    expect(svc.parseManifestUpload('numpy>=2.0\n# comment\nflask', 'requirements.txt')).toEqual(['numpy', 'flask']);
    expect(svc.parseManifestUpload('{"dependencies":{"lodash":"^4.17"}}', 'package.json')).toEqual(['lodash']);
  });

  it('debounces rapid setCode writes, flushes on demand/tab switch, and surfaces quota errors', () => {
    vi.useFakeTimers();
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const state = new CompilerStateService();
    setItemSpy.mockClear();

    for (let i = 0; i < 150; i += 1) {
      state.setCode(`print(${i})`);
    }
    expect(setItemSpy).toHaveBeenCalledTimes(0);

    vi.advanceTimersByTime(COMPILER_LIMITS.projectSaveDebounceMs + 10);
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    // Flush immediately on tab switch / explicit flush
    setItemSpy.mockClear();
    state.setCode('print("before-flush")');
    expect(setItemSpy).toHaveBeenCalledTimes(0);
    state.flushPendingSave();
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    // QuotaExceededError surfaces a dismissible warning instead of failing silently
    setItemSpy.mockImplementation(() => {
      const err = new Error('quota exceeded');
      (err as { name: string }).name = 'QuotaExceededError';
      throw err;
    });
    state.setCode('x'.repeat(1024));
    state.flushPendingSave();
    expect(state.storageWarning()).toContain('auto-save');
    state.dismissStorageWarning();
    expect(state.storageWarning()).toBeNull();

    setItemSpy.mockRestore();
    vi.useRealTimers();
    state.ngOnDestroy();
  });

  it('deduplicates unchanged files in draft history and prunes oldest snapshots within budget', () => {
    const drafts = new CompilerDraftService();
    const sharedLarge = 'a'.repeat(200 * 1024);
    const baseFiles = [
      { id: 'f1', filename: 'main.py', languageId: 'python' as const, code: 'print(0)' },
      { id: 'f2', filename: 'shared.py', languageId: 'python' as const, code: sharedLarge }
    ];

    // 10 snapshots modifying only main.py should store shared.py blob only once
    for (let i = 0; i < 10; i += 1) {
      drafts.saveSnapshot({
        activeFilename: 'main.py',
        activeLanguageId: 'python',
        activeCode: `print(${i})`,
        stdin: '',
        files: [
          { ...baseFiles[0], code: `print(${i})` },
          baseFiles[1]
        ]
      });
    }
    expect(drafts.versions()).toHaveLength(10);
    expect(drafts.getPersistedBlobBytes()).toBeLessThan(220 * 1024);

    // Large distinct snapshots prune oldest entries to stay under maxDraftStorageBytes
    const bigChunkSize = 400 * 1024;
    for (let i = 0; i < 6; i += 1) {
      drafts.saveSnapshot({
        activeFilename: 'main.py',
        activeLanguageId: 'python',
        activeCode: String(i).repeat(bigChunkSize),
        stdin: '',
        files: [
          { id: 'f1', filename: 'main.py', languageId: 'python', code: String(i).repeat(bigChunkSize) }
        ]
      });
    }
    expect(drafts.getPersistedBlobBytes()).toBeLessThanOrEqual(COMPILER_LIMITS.maxDraftStorageBytes);
    expect(drafts.versions().length).toBeGreaterThanOrEqual(1);
    expect(drafts.versions().length).toBeLessThan(6);

    // QuotaExceededError surfaces storageWarning explicitly
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      const err = new Error('quota exceeded');
      (err as { name: string }).name = 'QuotaExceededError';
      throw err;
    });
    drafts.saveSnapshot({
      activeFilename: 'main.py',
      activeLanguageId: 'python',
      activeCode: 'print("quota-check")',
      stdin: '',
      files: [{ id: 'f1', filename: 'main.py', languageId: 'python', code: 'print("quota-check")' }]
    });
    expect(drafts.storageWarning()).not.toBeNull();
    setItemSpy.mockRestore();
    drafts.clearAll();
  });

  it('detects oversized files/projects cleanly and scans 500 KB single-line stdin patterns quickly', () => {
    const state = new CompilerStateService();
    state.setCode('a'.repeat(COMPILER_LIMITS.maxCodeBytes + 5));
    expect(state.activeFileExceedsLimit()).toBe(true);
    expect(state.executionLimitWarning()).toContain(formatByteLimit(COMPILER_LIMITS.maxCodeBytes));

    // Reset active file under per-file cap, push total project > 2 MB across 6 files
    state.setCode('print("ok")');
    for (let i = 0; i < 6; i += 1) {
      const tab = state.addNewFile('python');
      state.openFiles.update((list) =>
        list.map((f) => (f.id === tab.id ? { ...f, code: 'b'.repeat(400 * 1024) } : f))
      );
    }
    expect(state.activeFileExceedsLimit()).toBe(false);
    expect(state.totalProjectExceedsLimit()).toBe(true);
    expect(state.executionLimitWarning()).toContain(formatByteLimit(COMPILER_LIMITS.maxTotalProjectBytes));

    const hugeSingleLine = `${' '.repeat(250_000)}${'x'.repeat(250_000)}`;
    const t0 = performance.now();
    for (const lang of DEFAULT_LANGUAGES) {
      expect(detectStdinRequired(lang.id, hugeSingleLine)).toBe(false);
    }
    expect(performance.now() - t0).toBeLessThan(200);
    state.ngOnDestroy();
  });
});
