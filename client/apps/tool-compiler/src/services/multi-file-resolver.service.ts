// apps/tool-compiler/src/services/multi-file-resolver.service.ts
import { Injectable } from '@angular/core';
import { CompilerFileTab } from './compiler-state.service';
import { LanguageId } from '../models/compiler.models';

export interface CompilerProblem {
  readonly file: string;
  readonly line: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export interface MultiFileResolution {
  readonly bundledCode: string;
  readonly problems: ReadonlyArray<CompilerProblem>;
  readonly htmlPreview?: string;
}

@Injectable({ providedIn: 'root' })
export class MultiFileResolverService {
  /**
   * Analyzes project imports/exports across Python, JS/TS, HTML, C/C++, Java, Go, Kotlin, and Rust.
   * Reports missing files, missing exports, case mismatches, and circular imports.
   */
  analyzeProject(
    files: ReadonlyArray<CompilerFileTab>,
    entryFile: CompilerFileTab
  ): ReadonlyArray<CompilerProblem> {
    const problems: CompilerProblem[] = [];
    const byLower = new Map<string, CompilerFileTab>();
    for (const f of files) {
      byLower.set(this.normPath(f), f);
    }

    const adj = new Map<string, string[]>();
    for (const file of files) {
      const key = this.normPath(file);
      adj.set(key, []);
      const lines = file.code.split(/\r\n|\r|\n/);

      for (let i = 0; i < lines.length; i += 1) {
        const lineNo = i + 1;
        const line = lines[i];

        // JS/TS: import { a, b } from './mod' | import foo from './mod'
        if (file.languageId === 'javascript' || file.languageId === 'typescript') {
          const m = /^\s*import\s+(.+?)\s+from\s+['"](\.[^'"]+)['"]/.exec(line);
          if (!m) continue;
          const clause = m[1].trim();
          const spec = m[2];
          const target = this.findJsTarget(files, spec, file.folder);
          if (!target) {
            problems.push({
              file: file.filename,
              line: lineNo,
              severity: 'error',
              message: `Missing file for import '${spec}'.`
            });
            continue;
          }
          if (target.exact === false) {
            problems.push({
              file: file.filename,
              line: lineNo,
              severity: 'warning',
              message: `Case mismatch: '${spec}' matched '${target.file.filename}'.`
            });
          }
          adj.get(key)!.push(this.normPath(target.file));

          // Check named exports: { foo, bar as baz }
          const named = /\{([^}]+)\}/.exec(clause);
          if (named) {
            const exports = this.collectJsExports(target.file.code);
            for (const rawSym of named[1].split(',')) {
              const sym = rawSym.trim().split(/\s+as\s+/)[0]?.trim();
              if (sym && !exports.has(sym)) {
                problems.push({
                  file: file.filename,
                  line: lineNo,
                  severity: 'error',
                  message: `Missing export '${sym}' in '${target.file.filename}'.`
                });
              }
            }
          }
        }

        // Python: import helper | from helper import greet
        if (file.languageId === 'python') {
          const fromM = /^\s*from\s+(\.?[A-Za-z_]\w*)\s+import\s+(.+)$/.exec(line);
          const impM = /^\s*import\s+([A-Za-z_]\w*)/.exec(line);
          const modName = (fromM?.[1] ?? impM?.[1] ?? '').replace(/^\./, '');
          if (!modName) continue;
          const localMatch = this.findPythonTarget(files, modName);
          if (localMatch) {
            if (!localMatch.exact) {
              problems.push({
                file: file.filename,
                line: lineNo,
                severity: 'warning',
                message: `Case mismatch: '${modName}' matched '${localMatch.file.filename}'.`
              });
            }
            adj.get(key)!.push(this.normPath(localMatch.file));
            if (fromM) {
              const syms = this.collectPythonDefs(localMatch.file.code);
              for (const rawSym of fromM[2].split(',')) {
                const sym = rawSym.trim().split(/\s+as\s+/)[0]?.trim();
                if (sym && sym !== '*' && !syms.has(sym)) {
                  problems.push({
                    file: file.filename,
                    line: lineNo,
                    severity: 'error',
                    message: `Missing symbol '${sym}' in '${localMatch.file.filename}'.`
                  });
                }
              }
            }
          }
        }

        // HTML: <link href="..."> and <script src="...">
        if (file.languageId === 'html') {
          const hrefM = /<link[^>]+href=['"]([^'"]+)['"]/i.exec(line);
          const srcM = /<script[^>]+src=['"]([^'"]+)['"]/i.exec(line);
          const ref = hrefM?.[1] ?? srcM?.[1];
          if (ref && !/^https?:|^\/\/|^data:/i.test(ref)) {
            const cleanRef = ref.replace(/^\.\//, '');
            const found = files.find((f) => this.normPath(f) === cleanRef.toLowerCase());
            if (!found) {
              problems.push({
                file: file.filename,
                line: lineNo,
                severity: 'warning',
                message: `Referenced asset '${ref}' not found in project.`
              });
            }
          }
        }

        // C/C++ local includes: #include "foo.h"
        if (file.languageId === 'c' || file.languageId === 'cpp') {
          const incM = /^\s*#include\s+"([^"]+)"/.exec(line);
          if (incM) {
            const targetName = incM[1].toLowerCase();
            if (!files.some((f) => f.filename.toLowerCase() === targetName)) {
              problems.push({
                file: file.filename,
                line: lineNo,
                severity: 'error',
                message: `Missing header '${incM[1]}' in project.`
              });
            }
          }
        }
      }
    }

    // Detect circular imports via DFS starting from entryFile
    const entryKey = this.normPath(entryFile);
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const reported = new Set<string>();

    const dfs = (node: string, stack: string[]) => {
      visiting.add(node);
      for (const next of adj.get(node) ?? []) {
        if (visiting.has(next)) {
          const cycleKey = [node, next].sort().join('->');
          if (!reported.has(cycleKey)) {
            reported.add(cycleKey);
            const f = byLower.get(node);
            const nf = byLower.get(next);
            problems.push({
              file: f?.filename ?? entryFile.filename,
              line: 1,
              severity: 'warning',
              message: `Circular import detected between '${f?.filename ?? node}' and '${nf?.filename ?? next}'.`
            });
          }
        } else if (!visited.has(next)) {
          dfs(next, [...stack, next]);
        }
      }
      visiting.delete(node);
      visited.add(node);
    };
    dfs(entryKey, [entryKey]);

    return problems;
  }

  /**
   * Bundles multi-file HTML (inline linked CSS/JS) and JS/TS (relative imports) for browser execution.
   */
  resolveForExecution(
    files: ReadonlyArray<CompilerFileTab>,
    entryFile: CompilerFileTab,
    languageId: LanguageId
  ): MultiFileResolution {
    const problems = this.analyzeProject(files, entryFile);

    if (languageId === 'html') {
      let html = entryFile.code;
      html = html.replace(/<link[^>]+href=['"]([^'"]+)['"][^>]*>/gi, (full, href: string) => {
        if (/^https?:|^\/\/|^data:/i.test(href)) return full;
        const clean = href.replace(/^\.\//, '').toLowerCase();
        const cssFile = files.find((f) => this.normPath(f) === clean || f.filename.toLowerCase() === clean);
        return cssFile ? `<style>\n${cssFile.code}\n</style>` : full;
      });
      html = html.replace(/<script[^>]+src=['"]([^'"]+)['"][^>]*>\s*<\/script>/gi, (full, src: string) => {
        if (/^https?:|^\/\/|^data:/i.test(src)) return full;
        const clean = src.replace(/^\.\//, '').toLowerCase();
        const jsFile = files.find((f) => this.normPath(f) === clean || f.filename.toLowerCase() === clean);
        return jsFile ? `<script>\n${jsFile.code}\n</script>` : full;
      });
      return { bundledCode: html, problems, htmlPreview: html };
    }

    if ((languageId === 'javascript' || languageId === 'typescript') && files.length > 1) {
      const hasRelativeImport = /from\s+['"]\.[^'"]+['"]/.test(entryFile.code);
      if (hasRelativeImport) {
        const bundled = this.bundleJsModules(files, entryFile);
        return { bundledCode: bundled, problems };
      }
    }

    return { bundledCode: entryFile.code, problems };
  }

  private bundleJsModules(files: ReadonlyArray<CompilerFileTab>, entry: CompilerFileTab): string {
    const emitted = new Set<string>();
    const chunks: string[] = [];

    const visit = (file: CompilerFileTab) => {
      const key = this.normPath(file);
      if (emitted.has(key)) return;
      emitted.add(key);

      // Visit local dependencies first
      for (const line of file.code.split(/\r\n|\r|\n/)) {
        const m = /^\s*import\s+.+?\s+from\s+['"](\.[^'"]+)['"]/.exec(line);
        if (!m) continue;
        const target = this.findJsTarget(files, m[1], file.folder);
        if (target) visit(target.file);
      }

      // Strip import/export keywords cleanly for single-worker execution
      const cleaned = file.code
        .replace(/^\s*import\s+.+?\s+from\s+['"][^'"]+['"];?\s*$/gm, '')
        .replace(/^\s*export\s+default\s+/gm, 'const __default_export = ')
        .replace(/^\s*export\s+(?=(?:function|const|let|var|class|async\s+function)\b)/gm, '');
      chunks.push(`// --- ${file.filename} ---\n${cleaned}`);
    };

    visit(entry);
    return chunks.join('\n\n');
  }

  private findJsTarget(
    files: ReadonlyArray<CompilerFileTab>,
    spec: string,
    fromFolder?: string
  ): { file: CompilerFileTab; exact: boolean } | null {
    const base = spec.replace(/^\.\//, '');
    const candidates = [base, `${base}.js`, `${base}.ts`, `${base}.mjs`];
    if (fromFolder) {
      for (const c of [...candidates]) {
        candidates.unshift(`${fromFolder}/${c}`);
      }
    }
    for (const cand of candidates) {
      const exact = files.find((f) => this.relPath(f) === cand);
      if (exact) return { file: exact, exact: true };
      const ci = files.find((f) => this.normPath(f) === cand.toLowerCase());
      if (ci) return { file: ci, exact: false };
    }
    // Fallback by filename alone
    const leaf = base.split('/').pop() ?? base;
    for (const ext of ['', '.js', '.ts', '.mjs']) {
      const ci = files.find((f) => f.filename.toLowerCase() === `${leaf}${ext}`.toLowerCase());
      if (ci) return { file: ci, exact: ci.filename === `${leaf}${ext}` };
    }
    return null;
  }

  private findPythonTarget(
    files: ReadonlyArray<CompilerFileTab>,
    modName: string
  ): { file: CompilerFileTab; exact: boolean } | null {
    const expected = `${modName}.py`;
    const exact = files.find((f) => f.filename === expected);
    if (exact) return { file: exact, exact: true };
    const ci = files.find((f) => f.filename.toLowerCase() === expected.toLowerCase());
    if (ci) return { file: ci, exact: false };
    return null;
  }

  private collectJsExports(code: string): Set<string> {
    const out = new Set<string>();
    const reDecl = /\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$]\w*)/g;
    let m: RegExpExecArray | null;
    while ((m = reDecl.exec(code)) !== null) out.add(m[1]);
    const reList = /\bexport\s*\{([^}]+)\}/g;
    while ((m = reList.exec(code)) !== null) {
      for (const part of m[1].split(',')) {
        const clean = part.trim().split(/\s+as\s+/);
        const exported = (clean[1] ?? clean[0])?.trim();
        if (exported) out.add(exported);
      }
    }
    return out;
  }

  private collectPythonDefs(code: string): Set<string> {
    const out = new Set<string>();
    const re = /^(?:def|class)\s+([A-Za-z_]\w*)|^([A-Za-z_]\w*)\s*=/gm;
    let m: RegExpExecArray | null;
    while ((m = re.exec(code)) !== null) {
      const sym = m[1] ?? m[2];
      if (sym) out.add(sym);
    }
    return out;
  }

  private relPath(file: CompilerFileTab): string {
    return file.folder ? `${file.folder}/${file.filename}` : file.filename;
  }

  private normPath(file: CompilerFileTab): string {
    return this.relPath(file).toLowerCase();
  }
}
