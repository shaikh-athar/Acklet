// apps/tool-compiler/src/services/compiler-format.service.ts
import { Injectable } from '@angular/core';
import { IndentSize, LanguageId } from '../models/compiler.models';

export interface FormatResult {
  readonly code: string;
  readonly engine: 'prettier' | 'indent';
  readonly changed: boolean;
}

@Injectable({ providedIn: 'root' })
export class CompilerFormatService {
  async format(code: string, languageId: LanguageId, indentSize: IndentSize): Promise<FormatResult> {
    if (!code.trim()) {
      return { code, engine: 'indent', changed: false };
    }

    if (languageId === 'javascript' || languageId === 'typescript') {
      try {
        const [prettier, babelPlugin, estreePlugin] = await Promise.all([
          import('prettier/standalone'),
          import('prettier/plugins/babel'),
          import('prettier/plugins/estree')
        ]);
        const formatted = await prettier.format(code, {
          parser: languageId === 'typescript' ? 'babel-ts' : 'babel',
          plugins: [babelPlugin.default ?? babelPlugin, estreePlugin.default ?? estreePlugin],
          tabWidth: indentSize,
          useTabs: false,
          semi: true,
          singleQuote: false,
          trailingComma: 'none',
          printWidth: 96
        });
        return { code: formatted, engine: 'prettier', changed: formatted !== code };
      } catch {
        // Fall through to deterministic whitespace/indentation cleanup if code has syntax errors.
      }
    }

    const formatted =
      languageId === 'python' || languageId === 'ruby'
        ? this.formatPython(code, indentSize)
        : languageId === 'bash'
          ? this.formatBash(code, indentSize)
          : this.formatBraceLanguage(code, indentSize);

    return { code: formatted, engine: 'indent', changed: formatted !== code };
  }

  private formatBash(source: string, indentSize: IndentSize): string {
    const normalized = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n');
    const indentUnit = ' '.repeat(indentSize);
    const out: string[] = [];
    let depth = 0;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        out.push('');
        continue;
      }
      if (/^(fi|done|esac|else|elif\b|\}|\))/.test(trimmed)) {
        depth = Math.max(0, depth - 1);
      }
      out.push(`${indentUnit.repeat(depth)}${trimmed}`);
      if (/(;\s*then|\bthen|;\s*do|\bdo|\belse|\belif\b.*then|\{)$/.test(trimmed)) {
        depth += 1;
      }
    }
    return `${out.join('\n').replace(/\n+$/, '')}\n`;
  }

  private formatPython(source: string, indentSize: IndentSize): string {
    const normalized = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n');
    const out: string[] = [];
    let blankRun = 0;

    for (const rawLine of lines) {
      const expanded = rawLine.replace(/\t/g, ' '.repeat(indentSize));
      const trimmedEnd = expanded.replace(/[ \t]+$/g, '');
      if (trimmedEnd.length === 0) {
        blankRun += 1;
        if (blankRun <= 2) out.push('');
        continue;
      }
      blankRun = 0;

      // Snap leading indentation to the nearest multiple of indentSize while preserving nesting.
      const match = /^ */.exec(trimmedEnd);
      const leading = match ? match[0].length : 0;
      const body = trimmedEnd.slice(leading);
      const snappedLevel = leading === 0 ? 0 : Math.max(1, Math.round(leading / indentSize));
      out.push(`${' '.repeat(snappedLevel * indentSize)}${body}`);
    }

    return `${out.join('\n').replace(/\n+$/, '')}\n`;
  }

  private formatBraceLanguage(source: string, indentSize: IndentSize): string {
    const normalized = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n');
    const indentUnit = ' '.repeat(indentSize);
    const out: string[] = [];
    let depth = 0;
    let blankRun = 0;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (trimmed.length === 0) {
        blankRun += 1;
        if (blankRun <= 1) out.push('');
        continue;
      }
      blankRun = 0;

      // Preprocessor directives stay flush-left in C/C++.
      if (trimmed.startsWith('#')) {
        out.push(trimmed);
        continue;
      }

      const startsWithClose = /^[}\])]/.test(trimmed);
      const lineDepth = startsWithClose ? Math.max(0, depth - 1) : depth;
      out.push(`${indentUnit.repeat(lineDepth)}${trimmed}`);

      const scrubbed = this.stripStringsAndLineComments(trimmed);
      const opens = (scrubbed.match(/\{/g) ?? []).length;
      const closes = (scrubbed.match(/\}/g) ?? []).length;
      depth = Math.max(0, depth + opens - closes);
    }

    return `${out.join('\n').replace(/\n+$/, '')}\n`;
  }

  private stripStringsAndLineComments(line: string): string {
    let result = '';
    let inSingle = false;
    let inDouble = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      const next = line[i + 1];
      if (!inSingle && !inDouble && ch === '/' && next === '/') {
        break;
      }
      if (!inDouble && ch === '\'' && line[i - 1] !== '\\') {
        inSingle = !inSingle;
        continue;
      }
      if (!inSingle && ch === '"' && line[i - 1] !== '\\') {
        inDouble = !inDouble;
        continue;
      }
      if (!inSingle && !inDouble) {
        result += ch;
      }
    }
    return result;
  }
}
