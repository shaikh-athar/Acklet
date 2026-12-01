// client/apps/tool-docs/src/app/utils/syntax-highlight.util.ts

export interface CodeLanguageOption {
  value: string;
  label: string;
  keywords?: string;
}

export interface CodeSyntaxError {
  start: number;
  end: number;
  line: number;
  message: string;
}

export const SNIPPET_LANGUAGE_OPTIONS: CodeLanguageOption[] = [
  { value: 'bash', label: 'Bash / Shell', keywords: 'sh terminal cli shell' },
  { value: 'zsh', label: 'Zsh', keywords: 'shell mac terminal' },
  { value: 'powershell', label: 'PowerShell', keywords: 'ps1 pwsh windows' },
  { value: 'cmd', label: 'CMD / Batch', keywords: 'bat windows dos' },
  { value: 'typescript', label: 'TypeScript', keywords: 'ts' },
  { value: 'tsx', label: 'TSX (TypeScript JSX)', keywords: 'react typescript' },
  { value: 'javascript', label: 'JavaScript', keywords: 'js node es6' },
  { value: 'jsx', label: 'JSX (React)', keywords: 'react javascript' },
  { value: 'json', label: 'JSON', keywords: 'config object' },
  { value: 'json5', label: 'JSON5 / JSONC', keywords: 'json comments' },
  { value: 'yaml', label: 'YAML', keywords: 'yml config ci' },
  { value: 'toml', label: 'TOML', keywords: 'cargo config' },
  { value: 'python', label: 'Python', keywords: 'py python3 pip' },
  { value: 'java', label: 'Java', keywords: 'jvm spring maven gradle' },
  { value: 'kotlin', label: 'Kotlin', keywords: 'kt kts android jvm' },
  { value: 'go', label: 'Go', keywords: 'golang' },
  { value: 'rust', label: 'Rust', keywords: 'rs cargo' },
  { value: 'cpp', label: 'C++', keywords: 'c++ cpp clang' },
  { value: 'c', label: 'C', keywords: 'clang gcc' },
  { value: 'csharp', label: 'C#', keywords: 'dotnet cs c#' },
  { value: 'sql', label: 'SQL', keywords: 'postgres mysql sqlite query' },
  { value: 'graphql', label: 'GraphQL', keywords: 'gql query mutation' },
  { value: 'html', label: 'HTML', keywords: 'markup web' },
  { value: 'xml', label: 'XML / SVG', keywords: 'markup pom' },
  { value: 'css', label: 'CSS', keywords: 'styles stylesheet' },
  { value: 'scss', label: 'SCSS / Sass', keywords: 'css sass' },
  { value: 'php', label: 'PHP', keywords: 'laravel composer' },
  { value: 'ruby', label: 'Ruby', keywords: 'rb rails gem' },
  { value: 'swift', label: 'Swift', keywords: 'ios macos' },
  { value: 'dart', label: 'Dart / Flutter', keywords: 'flutter' },
  { value: 'scala', label: 'Scala', keywords: 'sbt jvm' },
  { value: 'elixir', label: 'Elixir', keywords: 'ex phoenix' },
  { value: 'lua', label: 'Lua', keywords: 'neovim script' },
  { value: 'perl', label: 'Perl', keywords: 'pl' },
  { value: 'r', label: 'R', keywords: 'stats data' },
  { value: 'groovy', label: 'Groovy', keywords: 'gradle jenkins' },
  { value: 'haskell', label: 'Haskell', keywords: 'hs' },
  { value: 'clojure', label: 'Clojure', keywords: 'clj' },
  { value: 'zig', label: 'Zig', keywords: 'systems' },
  { value: 'solidity', label: 'Solidity', keywords: 'sol web3' },
  { value: 'dockerfile', label: 'Dockerfile', keywords: 'docker container' },
  { value: 'makefile', label: 'Makefile', keywords: 'make build' },
  { value: 'nginx', label: 'Nginx Config', keywords: 'conf proxy' },
  { value: 'terraform', label: 'Terraform / HCL', keywords: 'tf iac hcl' },
  { value: 'prisma', label: 'Prisma Schema', keywords: 'orm db' },
  { value: 'markdown', label: 'Markdown', keywords: 'md mdx docs' },
  { value: 'http', label: 'HTTP / cURL', keywords: 'rest api request' },
  { value: 'csv', label: 'CSV / TSV', keywords: 'table spreadsheet' },
  { value: 'regex', label: 'RegEx', keywords: 'pattern regexp' },
  { value: 'plaintext', label: 'Plain Text', keywords: 'txt text output' }
];

export const CODE_LANGUAGE_OPTIONS: CodeLanguageOption[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'json', label: 'JSON' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'java', label: 'Java' },
  { value: 'python', label: 'Python' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'cpp', label: 'C++' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'plaintext', label: 'Plain Text' }
];

const LANGUAGE_ALIASES: Record<string, string> = {
  auto: 'auto',
  js: 'javascript',
  jsx: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  typescript: 'typescript',
  json: 'json',
  jsonc: 'json',
  java: 'java',
  py: 'python',
  python: 'python',
  html: 'html',
  xml: 'html',
  svg: 'html',
  css: 'css',
  scss: 'css',
  less: 'css',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  shell: 'bash',
  powershell: 'bash',
  go: 'go',
  golang: 'go',
  rs: 'rust',
  rust: 'rust',
  cpp: 'cpp',
  'c++': 'cpp',
  c: 'cpp',
  md: 'markdown',
  markdown: 'markdown',
  text: 'plaintext',
  txt: 'plaintext',
  plaintext: 'plaintext'
};

const LANGUAGE_LABELS: Record<string, string> = {
  auto: 'Auto',
  json: 'JSON',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  java: 'Java',
  python: 'Python',
  html: 'HTML',
  css: 'CSS',
  sql: 'SQL',
  bash: 'Bash',
  go: 'Go',
  rust: 'Rust',
  cpp: 'C++',
  markdown: 'Markdown',
  plaintext: 'Plain Text'
};

function escapeCodeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function normalizeCodeLanguage(lang?: string): string {
  const key = (lang || '').trim().toLowerCase();
  if (!key) return 'auto';
  return LANGUAGE_ALIASES[key] || key;
}

export function getCodeLanguageLabel(lang?: string): string {
  const normalized = normalizeCodeLanguage(lang);
  return LANGUAGE_LABELS[normalized] || (normalized ? normalized.toUpperCase() : 'Plain Text');
}

export function detectCodeLanguage(code?: string): string {
  const src = (code || '').trim();
  if (!src) return 'plaintext';

  // JSON: validate with JSON.parse before any JS/TS heuristic
  if (src.startsWith('{') || src.startsWith('[')) {
    try {
      JSON.parse(src);
      return 'json';
    } catch {
      if (src.startsWith('{') && /"[^"\n]+"\s*:/.test(src)) {
        return 'json';
      }
    }
  }

  // HTML / XML / SVG
  if (/^\s*<(!DOCTYPE|html|div|span|section|svg|head|body|template|app-[\w-]+)\b/i.test(src) ||
      /<\/[a-z][\w-]*>\s*$/i.test(src)) {
    return 'html';
  }

  // SQL
  if (/\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(src)) {
    return 'sql';
  }

  // Java
  if (/\b(System\.out\.|public\s+class\b|private\s+(?:static\s+)?(?:final\s+)?(?:int|long|double|boolean|void|String)\b|implements\s+\w+|extends\s+\w+\s*\{)/.test(src) ||
      (/\bprivate\s+\w+\s+\w+\s*\(/.test(src) && /\bint\s+\w+\s*=/.test(src))) {
    return 'java';
  }

  // Rust
  if (/\b(fn\s+\w+\s*\(|let\s+mut\s+\w+|impl\b|match\s+\w+\s*\{|println!\()/.test(src)) {
    return 'rust';
  }

  // Go
  if (/^\s*package\s+main\b/m.test(src) || /\bfunc\s+\w+\s*\([^)]*\)\s*(?:\w+\s*)?\{/.test(src) || /\bfmt\.Print/.test(src)) {
    return 'go';
  }

  // C++
  if (/^\s*#include\s+[<"]/m.test(src) || /\bstd::/.test(src)) {
    return 'cpp';
  }

  // Python
  if (/^\s*(def\s+\w+\s*\(|from\s+[\w.]+\s+import\b|elif\b|class\s+\w+(?:\([^)]*\))?:)/m.test(src) ||
      /\bprint\s*\(/.test(src)) {
    return 'python';
  }

  // Bash / Shell
  if (/^\s*#!\s*\/bin\/(ba)?sh/m.test(src) || /^\s*(npm|npx|yarn|pnpm|git|docker|curl|cd|ls|mkdir|export)\s+/m.test(src)) {
    return 'bash';
  }

  // CSS
  if (/[.#]?[\w-]+\s*\{[^}]*?(color|display|padding|margin|background|font-size|border|width|height)\s*:/is.test(src)) {
    return 'css';
  }

  // TypeScript vs JavaScript
  if (/\b(interface\s+\w+|type\s+\w+\s*=|readonly\s+\w+|:\s*(string|number|boolean|void|unknown|any)\b|<[A-Z]\w*>)/.test(src)) {
    return 'typescript';
  }

  if (/\b(const|let|var|function|import|export|async|await|return)\b/.test(src) || /=>\s*[{(]/.test(src)) {
    return 'javascript';
  }

  if (/^#{1,3}\s+\S/m.test(src) || /\*\*[^*\n]+\*\*/.test(src)) {
    return 'markdown';
  }

  return 'plaintext';
}

export function resolveCodeLanguage(code?: string, selectedLanguage?: string, manualOverride?: boolean): string {
  const norm = normalizeCodeLanguage(selectedLanguage);
  if (norm === 'auto' || (!manualOverride && norm === 'auto')) {
    return detectCodeLanguage(code);
  }
  return norm;
}

const COMMON_KEYWORDS = new Set([
  'abstract', 'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const',
  'continue', 'default', 'defer', 'delete', 'do', 'elif', 'else', 'enum', 'except',
  'export', 'extends', 'final', 'finally', 'fn', 'for', 'from', 'func', 'function',
  'if', 'impl', 'implements', 'import', 'in', 'interface', 'lambda', 'let', 'match',
  'mut', 'namespace', 'new', 'package', 'pass', 'private', 'protected', 'pub',
  'public', 'raise', 'readonly', 'return', 'static', 'struct', 'switch', 'throw',
  'throws', 'try', 'type', 'typeof', 'using', 'var', 'void', 'while', 'with', 'yield',
  'int', 'long', 'double', 'float', 'boolean', 'bool', 'char', 'string', 'number',
  'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set', 'create',
  'table', 'join', 'left', 'right', 'inner', 'on', 'group', 'by', 'order', 'limit',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'CREATE',
  'TABLE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON', 'GROUP', 'BY', 'ORDER', 'LIMIT',
  'AND', 'OR', 'NOT', 'AS', 'DISTINCT', 'DELETE', 'ALTER', 'DROP', 'PRIMARY', 'KEY'
]);

const LITERAL_KEYWORDS = new Set([
  'true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'True', 'False', 'None', 'self', 'this', 'super'
]);

const MATCHING_CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const MATCHING_OPEN: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

/**
 * Pure structural syntax validator (no logic/semantic checks).
 * Checks quotes, brackets/braces, HTML closing tags, and JSON syntax tokens.
 */
export function validateCodeSyntax(code?: string, selectedLanguage?: string): CodeSyntaxError[] {
  const source = code || '';
  if (!source.trim()) return [];

  const lang = resolveCodeLanguage(source, selectedLanguage);
  if (lang === 'plaintext' || lang === 'markdown') return [];

  if (lang === 'json') {
    return validateJsonSyntax(source);
  }

  const errors: CodeSyntaxError[] = [];
  const stack: Array<{ ch: string; idx: number }> = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    // Comments
    if ((lang !== 'python' && lang !== 'bash') && ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if ((lang !== 'python' && lang !== 'bash') && ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < source.length - 1 && !(source[i] === '*' && source[i + 1] === '/')) i++;
      if (i >= source.length - 1) {
        errors.push({ start, end: start + 2, line: lineNumberAt(source, start), message: 'Unclosed block comment' });
        break;
      }
      i += 2;
      continue;
    }
    if (lang === 'html' && ch === '<' && source.slice(i, i + 4) === '<!--') {
      const endIdx = source.indexOf('-->', i + 4);
      if (endIdx < 0) {
        errors.push({ start: i, end: i + 4, line: lineNumberAt(source, i), message: 'Unclosed HTML comment' });
        break;
      }
      i = endIdx + 3;
      continue;
    }
    if ((lang === 'python' || lang === 'bash') && ch === '#') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (lang === 'sql' && ch === '-' && next === '-') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }

    // String quotes (single-line for " and ')
    if (ch === '"' || ch === "'") {
      const quoteStart = i;
      const quoteChar = ch;
      i++;
      let closed = false;
      while (i < source.length && source[i] !== '\n') {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quoteChar) {
          closed = true;
          i++;
          break;
        }
        i++;
      }
      if (!closed) {
        errors.push({
          start: quoteStart,
          end: Math.max(quoteStart + 1, i),
          line: lineNumberAt(source, quoteStart),
          message: `Unclosed ${quoteChar === '"' ? 'double' : 'single'} quote`
        });
      }
      continue;
    }

    if (ch === '`' && (lang === 'javascript' || lang === 'typescript' || lang === 'bash' || lang === 'go' || lang === 'sql')) {
      const btStart = i;
      i++;
      let closed = false;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === '`') {
          closed = true;
          i++;
          break;
        }
        i++;
      }
      if (!closed) {
        errors.push({
          start: btStart,
          end: btStart + 1,
          line: lineNumberAt(source, btStart),
          message: 'Unclosed backtick literal'
        });
      }
      continue;
    }

    // Delimiters
    if (MATCHING_CLOSE[ch]) {
      stack.push({ ch, idx: i });
    } else if (MATCHING_OPEN[ch]) {
      const top = stack[stack.length - 1];
      if (!top || top.ch !== MATCHING_OPEN[ch]) {
        errors.push({
          start: i,
          end: i + 1,
          line: lineNumberAt(source, i),
          message: `Unexpected '${ch}'`
        });
      } else {
        stack.pop();
      }
    }

    i++;
  }

  for (const unclosed of stack) {
    errors.push({
      start: unclosed.idx,
      end: unclosed.idx + 1,
      line: lineNumberAt(source, unclosed.idx),
      message: `Unclosed '${unclosed.ch}'`
    });
  }

  if (lang === 'html') {
    const tagMatch = source.matchAll(/<(\/?)([A-Za-z][\w-]*)([^<>]*)(>|$)/g);
    const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
    const htmlStack: Array<{ name: string; idx: number; end: number }> = [];
    for (const m of tagMatch) {
      const full = m[0];
      const idx = m.index ?? 0;
      const isClose = m[1] === '/';
      const name = m[2].toLowerCase();
      const attrs = m[3] || '';
      const hasEnd = m[4] === '>';
      if (!hasEnd) {
        errors.push({ start: idx, end: idx + full.length, line: lineNumberAt(source, idx), message: `Unclosed '<${m[2]}'` });
        continue;
      }
      if (isClose) {
        const last = htmlStack[htmlStack.length - 1];
        if (!last || last.name !== name) {
          errors.push({ start: idx, end: idx + full.length, line: lineNumberAt(source, idx), message: `Unexpected closing tag '</${m[2]}>'` });
        } else {
          htmlStack.pop();
        }
      } else if (!attrs.trimEnd().endsWith('/') && !voidTags.has(name)) {
        htmlStack.push({ name, idx, end: idx + m[2].length + 1 });
      }
    }
    for (const unclosed of htmlStack) {
      errors.push({ start: unclosed.idx, end: unclosed.end, line: lineNumberAt(source, unclosed.idx), message: `Unclosed tag '<${unclosed.name}>'` });
    }
  }

  return errors;
}

function validateJsonSyntax(source: string): CodeSyntaxError[] {
  try {
    JSON.parse(source);
    return [];
  } catch (err) {
    const errors: CodeSyntaxError[] = [];
    const stack: Array<{ ch: string; idx: number }> = [];
    let i = 0;

    while (i < source.length) {
      const ch = source[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      if (ch === '"') {
        const start = i;
        i++;
        let closed = false;
        while (i < source.length && source[i] !== '\n') {
          if (source[i] === '\\') {
            i += 2;
            continue;
          }
          if (source[i] === '"') {
            closed = true;
            i++;
            break;
          }
          i++;
        }
        if (!closed) {
          errors.push({ start, end: Math.max(start + 1, i), line: lineNumberAt(source, start), message: 'Unclosed JSON string' });
        }
        continue;
      }

      if (ch === '{' || ch === '[') {
        stack.push({ ch, idx: i });
        i++;
        continue;
      }
      if (ch === '}' || ch === ']') {
        const top = stack[stack.length - 1];
        if (!top || top.ch !== MATCHING_OPEN[ch]) {
          errors.push({ start: i, end: i + 1, line: lineNumberAt(source, i), message: `Unexpected '${ch}' in JSON` });
        } else {
          stack.pop();
        }
        i++;
        continue;
      }

      if (ch === ',') {
        let j = i + 1;
        while (j < source.length && /\s/.test(source[j])) j++;
        if (source[j] === '}' || source[j] === ']') {
          errors.push({ start: i, end: i + 1, line: lineNumberAt(source, i), message: 'Trailing comma in JSON' });
        }
        i++;
        continue;
      }

      if (ch === ':') {
        i++;
        continue;
      }

      // Number check
      const numMatch = source.slice(i).match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (numMatch && (i + numMatch[0].length >= source.length || /[\s,}\]]/.test(source[i + numMatch[0].length]))) {
        i += numMatch[0].length;
        continue;
      }

      // Bare words / invalid JSON tokens (e.g. `not` in `"skills": {not`)
      const wordMatch = source.slice(i).match(/^[^\s,{}[\]:"]+/);
      if (wordMatch) {
        const tok = wordMatch[0];
        if (tok !== 'true' && tok !== 'false' && tok !== 'null') {
          errors.push({ start: i, end: i + tok.length, line: lineNumberAt(source, i), message: `Invalid JSON token '${tok}'` });
        }
        i += tok.length;
        continue;
      }

      i++;
    }

    for (const unclosed of stack) {
      errors.push({
        start: unclosed.idx,
        end: unclosed.idx + 1,
        line: lineNumberAt(source, unclosed.idx),
        message: `Unclosed '${unclosed.ch}' in JSON`
      });
    }

    // Fallback to V8 JSON.parse error offset if structural pass didn't pinpoint the fault
    if (errors.length === 0) {
      const msg = (err as Error)?.message || 'Invalid JSON syntax';
      let pos = 0;
      const posMatch = msg.match(/position\s+(\d+)/i);
      const lcMatch = msg.match(/line\s+(\d+)\s+column\s+(\d+)/i);
      if (posMatch) {
        pos = Math.min(source.length - 1, Math.max(0, parseInt(posMatch[1], 10)));
      } else if (lcMatch) {
        const targetLine = parseInt(lcMatch[1], 10);
        const targetCol = parseInt(lcMatch[2], 10);
        const lines = source.split('\n');
        let acc = 0;
        for (let ln = 0; ln < Math.min(targetLine - 1, lines.length); ln++) {
          acc += lines[ln].length + 1;
        }
        pos = Math.min(source.length - 1, acc + Math.max(0, targetCol - 1));
      }
      const spanEnd = Math.min(source.length, pos + 1);
      errors.push({ start: pos, end: Math.max(pos + 1, spanEnd), line: lineNumberAt(source, pos), message: msg });
    }

    return errors;
  }
}

export interface CodeHighlightBlockCache {
  lang: string;
  syntaxCheck: boolean;
  rawLines: string[];
  htmlLines: string[];
  errorKey: string;
}

export function createCodeLineHighlightCache(): Map<string, CodeHighlightBlockCache> {
  return new Map();
}

export function isExplicitCodeLanguage(lang?: string): boolean {
  const trimmed = (lang || '').trim();
  return !!trimmed && normalizeCodeLanguage(trimmed) !== 'auto';
}

function segmentHasError(
  segStart: number,
  segEnd: number,
  lineErrors: Array<{ start: number; end: number }>
): boolean {
  for (const err of lineErrors) {
    if (segStart < err.end && segEnd > err.start) {
      return true;
    }
  }
  return false;
}

function renderTextWithErrors(
  text: string,
  baseOffset: number,
  lineErrors: Array<{ start: number; end: number }>,
  baseCls: string
): string {
  if (!text) return '';
  if (lineErrors.length === 0) {
    const esc = escapeCodeHtml(text);
    return baseCls ? `<span class="${baseCls}">${esc}</span>` : esc;
  }

  const endOffset = baseOffset + text.length;
  const cuts = new Set<number>([baseOffset, endOffset]);
  for (const err of lineErrors) {
    if (err.end > baseOffset && err.start < endOffset) {
      cuts.add(Math.max(baseOffset, err.start));
      cuts.add(Math.min(endOffset, err.end));
    }
  }
  const points = Array.from(cuts).sort((a, b) => a - b);
  let out = '';
  for (let i = 0; i < points.length - 1; i++) {
    const s = points[i];
    const e = points[i + 1];
    if (s >= e) continue;
    const esc = escapeCodeHtml(text.slice(s - baseOffset, e - baseOffset));
    const hasErr = segmentHasError(s, e, lineErrors);
    if (baseCls && hasErr) {
      out += `<span class="${baseCls} docs-syntax-error">${esc}</span>`;
    } else if (baseCls) {
      out += `<span class="${baseCls}">${esc}</span>`;
    } else if (hasErr) {
      out += `<span class="docs-syntax-error">${esc}</span>`;
    } else {
      out += esc;
    }
  }
  return out;
}

function tokenizeLineToHtml(
  line: string,
  lang: string,
  lineErrors: Array<{ start: number; end: number }> = []
): string {
  if (!line) return '';
  if (lang === 'plaintext') {
    return renderTextWithErrors(line, 0, lineErrors, '');
  }

  const tokenPattern =
    /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][\w-]*\b|<\/?[A-Za-z][\w-]*|\/?>)/g;

  let out = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(line)) !== null) {
    if (match.index > lastIdx) {
      out += renderTextWithErrors(line.slice(lastIdx, match.index), lastIdx, lineErrors, '');
    }

    const tok = match[0];
    const afterChar = line.slice(match.index + tok.length).match(/^\s*([(:])/)?.[1];
    const prevChar = line.slice(Math.max(0, match.index - 1), match.index);

    let cls = '';
    if (
      tok.startsWith('//') ||
      tok.startsWith('/*') ||
      tok.startsWith('<!--') ||
      ((lang === 'python' || lang === 'bash' || lang === 'markdown') && tok.startsWith('#')) ||
      (lang === 'sql' && tok.startsWith('--'))
    ) {
      cls = 'docs-syntax-comment';
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      if ((lang === 'json' || lang === 'javascript' || lang === 'typescript') && afterChar === ':') {
        cls = 'docs-syntax-property';
      } else {
        cls = 'docs-syntax-string';
      }
    } else if (lang === 'html' && (tok.startsWith('<') || tok === '>' || tok === '/>')) {
      cls = 'docs-syntax-property';
    } else if (/^\d/.test(tok)) {
      cls = 'docs-syntax-number';
    } else if (LITERAL_KEYWORDS.has(tok)) {
      cls = 'docs-syntax-number';
    } else if (COMMON_KEYWORDS.has(tok) && (lang !== 'css' || afterChar !== ':')) {
      cls = 'docs-syntax-keyword';
    } else if (/^[A-Za-z_]/.test(tok)) {
      if (afterChar === '(') {
        cls = 'docs-syntax-function';
      } else if (prevChar === '.' || (lang === 'css' && afterChar === ':') || (lang === 'html' && line[match.index + tok.length] === '=')) {
        cls = 'docs-syntax-property';
      }
    }

    out += renderTextWithErrors(tok, match.index, lineErrors, cls);
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < line.length) {
    out += renderTextWithErrors(line.slice(lastIdx), lastIdx, lineErrors, '');
  }

  return out;
}

function mapErrorsByLine(source: string, errors: CodeSyntaxError[]): Map<number, Array<{ start: number; end: number }>> {
  const byLine = new Map<number, Array<{ start: number; end: number }>>();
  if (errors.length === 0) return byLine;

  const lines = source.split('\n');
  const lineStarts: number[] = [];
  let acc = 0;
  for (const ln of lines) {
    lineStarts.push(acc);
    acc += ln.length + 1;
  }

  for (const err of errors) {
    for (let li = 0; li < lines.length; li++) {
      const lStart = lineStarts[li];
      const lEnd = lStart + lines[li].length;
      if (err.start <= lEnd && err.end >= lStart && lines[li].length > 0) {
        const relStart = Math.max(0, err.start - lStart);
        const relEnd = Math.min(lines[li].length, Math.max(relStart + 1, err.end - lStart));
        const list = byLine.get(li) || [];
        list.push({ start: relStart, end: relEnd });
        byLine.set(li, list);
      }
    }
  }
  return byLine;
}

/**
 * Incrementally highlights code line-by-line, reusing cached HTML for untouched lines
 * when multi-line block comments are not present, and overlaying syntax error underlines when enabled.
 */
export function highlightCodeIncremental(
  cache: Map<string, CodeHighlightBlockCache>,
  blockId: string,
  code?: string,
  selectedLanguage?: string,
  enableSyntaxCheck = true
): string {
  const source = code || '';
  if (!source) {
    cache.delete(blockId);
    return '';
  }

  const lang = resolveCodeLanguage(source, selectedLanguage);
  const syntaxErrors = enableSyntaxCheck ? validateCodeSyntax(source, selectedLanguage) : [];
  const errorsByLine = mapErrorsByLine(source, syntaxErrors);
  const errorKey = syntaxErrors.map(e => `${e.start}:${e.end}`).join(',');

  if (source.includes('/*') || source.includes('<!--')) {
    cache.delete(blockId);
    return highlightCodeHtml(source, selectedLanguage, enableSyntaxCheck);
  }

  const rawLines = source.split('\n');
  const prev = cache.get(blockId);
  const canReuse = !!prev && prev.lang === lang && prev.syntaxCheck === enableSyntaxCheck && prev.errorKey === errorKey;
  const htmlLines = rawLines.map((line, i) => {
    if (canReuse && prev.rawLines[i] === line && prev.htmlLines[i] !== undefined) {
      return prev.htmlLines[i];
    }
    return tokenizeLineToHtml(line, lang, errorsByLine.get(i) || []);
  });

  cache.set(blockId, { lang, syntaxCheck: enableSyntaxCheck, rawLines, htmlLines, errorKey });
  return `${htmlLines.join('\n')}\n`;
}

/**
 * Single-pass tokenizer returning safe syntax-highlighted HTML spans using semantic
 * CSS classes that adapt cleanly across both Light and Dark themes.
 */
export function highlightCodeHtml(
  code?: string,
  selectedLanguage?: string,
  enableSyntaxCheck = true
): string {
  const source = code || '';
  if (!source) return '';

  const lang = resolveCodeLanguage(source, selectedLanguage);
  const errors = enableSyntaxCheck ? validateCodeSyntax(source, selectedLanguage) : [];
  if (lang === 'plaintext' && errors.length === 0) {
    return `${escapeCodeHtml(source)}\n`;
  }

  const tokenPattern =
    /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][\w-]*\b|<\/?[A-Za-z][\w-]*|\/?>)/g;

  let out = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(source)) !== null) {
    if (match.index > lastIdx) {
      out += renderTextWithErrors(source.slice(lastIdx, match.index), lastIdx, errors, '');
    }

    const tok = match[0];
    const afterChar = source.slice(match.index + tok.length).match(/^\s*([(:])/)?.[1];
    const prevChar = source.slice(Math.max(0, match.index - 1), match.index);

    let cls = '';
    if (
      tok.startsWith('//') ||
      tok.startsWith('/*') ||
      tok.startsWith('<!--') ||
      ((lang === 'python' || lang === 'bash' || lang === 'markdown') && tok.startsWith('#')) ||
      (lang === 'sql' && tok.startsWith('--'))
    ) {
      cls = 'docs-syntax-comment';
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      if ((lang === 'json' || lang === 'javascript' || lang === 'typescript') && afterChar === ':') {
        cls = 'docs-syntax-property';
      } else {
        cls = 'docs-syntax-string';
      }
    } else if (lang === 'html' && (tok.startsWith('<') || tok === '>' || tok === '/>')) {
      cls = 'docs-syntax-property';
    } else if (/^\d/.test(tok)) {
      cls = 'docs-syntax-number';
    } else if (LITERAL_KEYWORDS.has(tok)) {
      cls = 'docs-syntax-number';
    } else if (COMMON_KEYWORDS.has(tok) && (lang !== 'css' || afterChar !== ':')) {
      cls = 'docs-syntax-keyword';
    } else if (/^[A-Za-z_]/.test(tok)) {
      if (afterChar === '(') {
        cls = 'docs-syntax-function';
      } else if (prevChar === '.' || (lang === 'css' && afterChar === ':') || (lang === 'html' && source[match.index + tok.length] === '=')) {
        cls = 'docs-syntax-property';
      }
    }

    out += renderTextWithErrors(tok, match.index, errors, cls);
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < source.length) {
    out += renderTextWithErrors(source.slice(lastIdx), lastIdx, errors, '');
  }

  return `${out}\n`;
}
