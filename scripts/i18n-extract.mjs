#!/usr/bin/env node
/**
 * scripts/i18n-extract.mjs
 * Automated platform-wide i18n extractor for Acklet:
 *  1. Keys TOOLS_CONFIG, OPERATIONS_CONFIG, and tool-registry manifests into en.json
 *  2. Converts hardcoded text nodes & UI attributes in .html and inline TS templates to `| transloco`
 *  3. Injects TranslocoPipe into modified standalone @Component imports
 *  4. Converts TypeScript UI strings (route titles, input defaults, toasts, errors, UI properties, config objects)
 *  5. Writes updated client/public/assets/i18n/en.json and docs/i18n-extract-summary.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(REPO_ROOT, 'client');
const EN_JSON_PATH = path.join(CLIENT_DIR, 'public', 'assets', 'i18n', 'en.json');
const SUMMARY_PATH = path.join(REPO_ROOT, 'docs', 'i18n-extract-summary.json');

const require = createRequire(import.meta.url);
const ts = require(path.join(CLIENT_DIR, 'node_modules', 'typescript'));

const DRY_RUN = process.argv.includes('--dry-run');

const SLUG_NAMESPACE_MAP = {
  'tool-urlshortener': 'url-shortener',
  'tool-online-clipboard': 'clipboard',
  'tool-temp-email': 'tempEmail',
  'tool-timezone-converter': 'timezone',
  'tool-audio-converter': 'audio-converter',
  'tool-audio-trimmer': 'audio-trimmer',
  'tool-background-remover': 'background-remover',
  'tool-barcode-generator': 'barcode-generator',
  'tool-color-studio': 'color-studio',
  'tool-datalens': 'datalens',
  'tool-device-studio': 'device-studio',
  'tool-file-converter': 'file-converter',
  'tool-image-compressor': 'image-compressor',
  'tool-passport-photo': 'passport-photo',
  'tool-pdf': 'pdf',
  'tool-photo-metadata': 'photo-metadata',
  'tool-qr-generator': 'qr-generator',
  'tool-watermark-remover': 'watermark-remover',
  'tools-hub': 'hub',
};

const EXACT_COMMON_MAP = new Map([
  ['back', 'common.actions.back'],
  ['cancel', 'common.actions.cancel'],
  ['close', 'common.actions.close'],
  ['save', 'common.actions.save'],
  ['apply', 'common.actions.apply'],
  ['retry', 'common.actions.retry'],
  ['clear', 'common.actions.clear'],
  ['export', 'common.actions.export'],
  ['download', 'common.actions.download'],
  ['download all', 'common.actions.downloadAll'],
  ['packaging zip...', 'common.actions.packagingZip'],
  ['copy', 'common.actions.copy'],
  ['copy to clipboard', 'common.actions.copyToClipboard'],
  ['copied to clipboard', 'common.actions.copiedToClipboard'],
  ['done', 'common.status.done'],
  ['failed', 'common.status.failed'],
  ['custom', 'common.status.custom'],
  ['system', 'common.status.system'],
  ['none', 'common.status.none'],
  ['setup needed', 'common.status.setupNeeded'],
  ['not set up yet', 'common.status.notSetUpYet'],
  ['this device', 'common.sources.thisDevice'],
  ['google drive', 'common.sources.googleDrive'],
  ['dropbox', 'common.sources.dropbox'],
  ['onedrive', 'common.sources.oneDrive'],
  ['clipboard', 'common.sources.clipboard'],
  ['download to device', 'common.sources.downloadToDevice'],
  ['more save options', 'common.sources.moreSaveOptions'],
  ['original', 'common.formats.original'],
  ['webp', 'common.formats.webp'],
  ['jpg', 'common.formats.jpg'],
  ['png', 'common.formats.png'],
  ['avif', 'common.formats.avif'],
  ['tiff', 'common.formats.tiff'],
]);

const SKIP_EXACT_VALUES = new Set([
  'http', 'https', 'utf-8', 'ascii', 'json', 'yaml', 'xml', 'csv', 'tsv', 'sql', 'html', 'toml',
  'svg', 'png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico', 'pdf', 'mp3', 'wav',
  'aac', 'flac', 'ogg', 'opus', 'm4a', 'zip', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'rtf', 'epub',
  'rgb', 'rgba', 'hsl', 'hsla', 'hex', 'oklch', 'cmyk', 'lab', 'srgb', 'wcag', 'exif', 'xmp', 'iptc',
  'dpi', 'ppi', 'px', 'kb', 'mb', 'gb', 'ms', 'fps', 'hz', 'khz', 'kbps', 'id', 'ok', 'n/a',
  'utc', 'gmt', 'ist', 'est', 'edt', 'cst', 'cdt', 'mst', 'mdt', 'pst', 'pdt', 'bst', 'jst',
  'acklet', 'datalens', 'github', 'gitlab', 'google drive', 'onedrive', 'dropbox', 'discord',
  'code 128', 'code 39', 'code 93', 'ean-13', 'ean-8', 'upc-a', 'upc-e', 'itf-14', 'codabar',
  'pdf417', 'aztec', 'data matrix', 'qr', 'ctrl', 'cmd', 'esc', '12h', '24h', 'GET', 'POST', 'PUT', 'DELETE',
]);

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.angular',
  'codecs',
  'i18n',
  'i18n-drafts',
  'tests',
  'e2e',
]);

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walkFiles(full, predicate, out);
      }
    } else if (predicate(full, entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function getAtPath(obj, dotPath) {
  let cur = obj;
  for (const part of dotPath.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function setAtPath(obj, dotPath, value) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!cur[p] || typeof cur[p] !== 'object' || Array.isArray(cur[p])) {
      cur[p] = {};
    }
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function slugifyItem(text, maxLen = 40) {
  const cleaned = text
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .map((w, idx) => {
      const low = w.toLowerCase();
      return idx === 0 ? low : low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join('')
    .replace(/[^a-zA-Z0-9]/g, '');
  let out = cleaned || 'label';
  if (/^\d/.test(out)) out = 'k' + out;
  return out.slice(0, maxLen);
}

function inferNamespaceAndSection(filePath) {
  const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
  let ns = 'portal';
  const appMatch = rel.match(/^client\/apps\/([^/]+)\//);
  if (appMatch) {
    ns = SLUG_NAMESPACE_MAP[appMatch[1]] || appMatch[1].replace(/^tool-/, '');
  } else if (rel.startsWith('client/packages/tool-shell/')) {
    ns = 'shell';
  } else if (rel.startsWith('client/packages/audio/')) {
    ns = 'audioShared';
  } else if (rel.startsWith('client/packages/tool-registry/')) {
    ns = 'tools';
  } else if (rel.startsWith('client/packages/shared/')) {
    ns = 'shared';
  } else if (rel.startsWith('client/src/tools/data-lens/')) {
    ns = 'datalens';
  }

  const base = path.basename(rel).replace(/\.(component|service|config|model|models|data|routes|pipe|directive|util|html|ts).*$/g, '');
  const section = slugifyItem(base.replace(/-/g, ' '), 32) || 'ui';
  return { ns, section, rel };
}

function isUserVisibleString(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 2) return false;
  if (!/[A-Za-z]{2,}/.test(trimmed)) return false;
  if (/^[a-z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(trimmed)) return false; // already a key or filename
  if (/^(?:https?:|mailto:|tel:|data:|blob:|\/|assets\/|#[0-9a-f]{3,8}|var\(--)/i.test(trimmed)) return false;
  if (/^[a-z0-9-]+(?:-[a-z0-9-]+)*$/i.test(trimmed) && trimmed === trimmed.toLowerCase() && trimmed.includes('-')) return false; // kebab css class/icon
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(trimmed)) return false; // email
  if (/^(?:application|image|audio|video|text)\/[a-z0-9*+.-]+/i.test(trimmed)) return false; // MIME
  if (/^(\.[a-z0-9]+,?\s*)+$/i.test(trimmed)) return false; // file extensions
  if (/^M[\d.,\sLlHhVvCcSsQqTtAaZz-]+$/.test(trimmed)) return false; // SVG path
  if (SKIP_EXACT_VALUES.has(trimmed.toLowerCase()) || SKIP_EXACT_VALUES.has(trimmed)) return false;
  return true;
}

class KeyAllocator {
  constructor(enDict) {
    this.enDict = enDict;
    this.stats = { added: 0, reused: 0, byTool: {} };
    this.reverseCommon = new Map(EXACT_COMMON_MAP);
    this.reverseInNs = new Map();
    this.indexNamespace(enDict);
  }

  indexNamespace(obj, prefix = '') {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'string') {
        const ns = p.split('.')[0];
        if (!this.reverseInNs.has(ns)) this.reverseInNs.set(ns, new Map());
        const m = this.reverseInNs.get(ns);
        if (!m.has(v)) m.set(v, p);
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        this.indexNamespace(v, p);
      }
    }
  }

  allocate(ns, section, englishValue, hint = '') {
    const cleanVal = englishValue.replace(/\s+/g, ' ').trim();
    const commonMatch = this.reverseCommon.get(cleanVal.toLowerCase());
    if (commonMatch && typeof getAtPath(this.enDict, commonMatch) === 'string') {
      this.stats.reused++;
      this.bump(ns);
      return commonMatch;
    }

    const nsMap = this.reverseInNs.get(ns);
    if (nsMap && nsMap.has(cleanVal)) {
      this.stats.reused++;
      this.bump(ns);
      return nsMap.get(cleanVal);
    }

    let itemName = slugifyItem(hint || cleanVal, 40);
    let candidate = `${ns}.${section}.${itemName}`;
    let existing = getAtPath(this.enDict, candidate);
    let suffix = 2;
    while (existing !== undefined && existing !== cleanVal) {
      candidate = `${ns}.${section}.${itemName}${suffix++}`;
      existing = getAtPath(this.enDict, candidate);
    }

    if (existing === undefined) {
      setAtPath(this.enDict, candidate, cleanVal);
      if (!this.reverseInNs.has(ns)) this.reverseInNs.set(ns, new Map());
      this.reverseInNs.get(ns).set(cleanVal, candidate);
      this.stats.added++;
    } else {
      this.stats.reused++;
    }
    this.bump(ns);
    return candidate;
  }

  bump(ns) {
    this.stats.byTool[ns] = (this.stats.byTool[ns] || 0) + 1;
  }
}

// Injects TranslocoPipe into a standalone Angular component TS file
function ensureTranslocoPipeImport(tsSource) {
  let out = tsSource;
  if (!/@Component\s*\(\s*\{/.test(out)) return out;
  const hasPipeImport = /\bimport\s+\{[^}]*\bTranslocoPipe\b[^}]*\}\s+from\s+['"]@jsverse\/transloco['"]/.test(out);
  if (!hasPipeImport) {
    const existingTranslocoImport = out.match(/import\s+\{([^}]*)\}\s+from\s+['"]@jsverse\/transloco['"];/);
    if (existingTranslocoImport) {
      const inner = existingTranslocoImport[1].trim();
      if (!/\bTranslocoPipe\b/.test(inner)) {
        out = out.replace(
          existingTranslocoImport[0],
          `import { ${inner ? inner + ', ' : ''}TranslocoPipe } from '@jsverse/transloco';`
        );
      }
    } else {
      // Insert after last import statement
      const lastImportMatch = [...out.matchAll(/^import\s+[\s\S]*?;\s*$/gm)].pop();
      if (lastImportMatch) {
        const pos = lastImportMatch.index + lastImportMatch[0].length;
        out = out.slice(0, pos) + `\nimport { TranslocoPipe } from '@jsverse/transloco';` + out.slice(pos);
      } else {
        out = `import { TranslocoPipe } from '@jsverse/transloco';\n` + out;
      }
    }
  }

  // Add TranslocoPipe to every @Component({ imports: [...] }) in file if not present
  const sf = ts.createSourceFile('cmp.ts', out, ts.ScriptTarget.ES2022, true);
  const replacements = [];
  function visit(node) {
    if (ts.isDecorator(node) && ts.isCallExpression(node.expression)) {
      const expr = node.expression;
      if (ts.isIdentifier(expr.expression) && expr.expression.text === 'Component' && expr.arguments.length > 0) {
        const arg = expr.arguments[0];
        if (ts.isObjectLiteralExpression(arg)) {
          const importsProp = arg.properties.find(
            (p) => ts.isPropertyAssignment(p) && p.name.getText(sf) === 'imports'
          );
          if (importsProp && ts.isPropertyAssignment(importsProp)) {
            const initText = importsProp.initializer.getText(sf);
            if (!/\bTranslocoPipe\b/.test(initText) && ts.isArrayLiteralExpression(importsProp.initializer)) {
              const elems = importsProp.initializer.elements;
              if (elems.length > 0) {
                const last = elems[elems.length - 1];
                replacements.push({ start: last.getEnd(), end: last.getEnd(), text: ', TranslocoPipe' });
              } else {
                const arrStart = importsProp.initializer.getStart(sf) + 1;
                replacements.push({ start: arrStart, end: arrStart, text: 'TranslocoPipe' });
              }
            }
          } else {
            const objStart = arg.getStart(sf) + 1;
            replacements.push({ start: objStart, end: objStart, text: '\n  imports: [TranslocoPipe],' });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  for (const r of replacements.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, r.start) + r.text + out.slice(r.end);
  }
  return out;
}

// Mask out <svg>...</svg>, <style>...</style>, <script>...</script>, HTML comments <!--...-->
function maskBlocks(tpl) {
  const masks = [];
  // Step 0: Strip comments, svg, style, script, pre, and code-like <code> blocks before attribute/text extraction
  let out = tpl.replace(/<!--[\s\S]*?-->|<svg\b[\s\S]*?<\/svg>|<style\b[\s\S]*?<\/style>|<script\b[\s\S]*?<\/script>|<pre\b[\s\S]*?<\/pre>/gi, (m) => {
    const id = `__MASK_${masks.length}__`;
    masks.push(m);
    return id;
  });
  out = out.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (m, inner) => {
    if (/[{}\[\]()=>/<>\\;`]|^\s*(?:npm|npx|curl|git|bash|zsh|SELECT|INSERT|CREATE)\b/i.test(inner)) {
      const id = `__MASK_${masks.length}__`;
      masks.push(m);
      return id;
    }
    return m;
  });
  return {
    masked: out,
    maskExtra: (s) => {
      const cfMasks = [];
      const qMasks = [];
      let cur = s;
      // 1) Mask balanced Angular control-flow headers (@if (...), @else if (...), @for (...), @switch (...), @case (...), @let ...)
      let rebuilt = '';
      let i = 0;
      while (i < cur.length) {
        const rest = cur.slice(i);
        const match = rest.match(/^@(?:if|else\s+if|else|for|switch|case|default|empty|defer|placeholder|loading|error|let)\b/);
        if (match) {
          const start = i;
          i += match[0].length;
          while (i < cur.length && /\s/.test(cur[i])) i++;
          if (match[0] === '@let') {
            while (i < cur.length && cur[i] !== ';' && cur[i] !== '\n') i++;
            if (cur[i] === ';') i++;
          } else if (cur[i] === '(') {
            let depth = 0;
            let quote = null;
            while (i < cur.length) {
              const ch = cur[i];
              if (quote) {
                if (ch === '\\') i++;
                else if (ch === quote) quote = null;
              } else {
                if (ch === '"' || ch === "'") quote = ch;
                else if (ch === '(') depth++;
                else if (ch === ')') {
                  depth--;
                  i++;
                  if (depth === 0) break;
                  continue;
                }
              }
              i++;
            }
          }
          while (i < cur.length && /\s/.test(cur[i])) i++;
          if (cur[i] === '{') i++;
          const id = `__CFMASK_${cfMasks.length}__`;
          cfMasks.push(cur.slice(start, i));
          rebuilt += id;
          continue;
        }
        rebuilt += cur[i++];
      }
      cur = rebuilt;

      // 2) Mask quoted attribute values inside HTML tags using separate __QMASK_k__ token so Step B never matches inside tags
      cur = cur.replace(/<([a-zA-Z][a-zA-Z0-9-]*)\b((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/g, (full, tag, attrs, sc) => {
        const safeAttrs = attrs.replace(/"[^"]*"|'[^']*'/g, (q) => {
          const id = `__QMASK_${qMasks.length}__`;
          qMasks.push(q);
          return id;
        });
        return `<${tag}${safeAttrs}${sc}>`;
      });

      // 2) Mask Angular {{ ... }} interpolations with __EXPR_k__ so Step B never matches '>' or '}' inside JS expressions
      const exprMasks = [];
      const maskExprs = (inp) =>
        inp.replace(/\{\{[\s\S]*?\}\}/g, (m) => {
          const id = `__EXPR_${exprMasks.length}__`;
          exprMasks.push(m);
          return id;
        });

      return {
        str: cur,
        maskExprs,
        unmaskExprs: (res) => res.replace(/__EXPR_(\d+)__/g, (_m, idx) => exprMasks[Number(idx)]),
        unmaskExtra: (res) =>
          res
            .replace(/__QMASK_(\d+)__/g, (_m, idx) => qMasks[Number(idx)])
            .replace(/__CFMASK_(\d+)__/g, (_m, idx) => cfMasks[Number(idx)]),
      };
    },
    unmask: (s) => s.replace(/__MASK_(\d+)__/g, (_m, i) => masks[Number(i)]),
  };
}

function transformTemplateHtml(tpl, ns, section, allocator) {
  const { masked, maskExtra, unmask } = maskBlocks(tpl);
  let changed = 0;

  // Step A: Transform static attributes outside bound [...] / (...) syntax
  const ATTR_NAMES = [
    'aria-label',
    'title',
    'placeholder',
    'alt',
    'data-tooltip',
    'tooltip',
    'hlmTooltip',
    'tsTooltip',
    'searchPlaceholder',
    'buttonLabel',
    'ariaLabel',
    'emptyTitle',
    'emptyMessage',
  ];
  const BOUND_PROP_MAP = {
    'aria-label': '[attr.aria-label]',
    title: '[attr.title]',
    alt: '[attr.alt]',
    'data-tooltip': '[attr.data-tooltip]',
    placeholder: '[placeholder]',
    tooltip: '[tooltip]',
    hlmTooltip: '[hlmTooltip]',
    tsTooltip: '[tsTooltip]',
    searchPlaceholder: '[searchPlaceholder]',
    buttonLabel: '[buttonLabel]',
    ariaLabel: '[ariaLabel]',
    emptyTitle: '[emptyTitle]',
    emptyMessage: '[emptyMessage]',
  };

  // Scan tag-by-tag so we never touch inside `{{ }}`
  let step1 = masked.replace(/<([a-zA-Z][a-zA-Z0-9-]*)\b((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/g, (full, tag, attrs, selfClose) => {
    let newAttrs = attrs;
    const isComponentTag = /^(?:app|ts|lib|hlm|acklet)-/.test(tag);
    const attrRx = new RegExp(`(?<![.\\[:a-zA-Z0-9_-])\\b(${ATTR_NAMES.join('|')})\\s*=\\s*"([^"{}]+)"`, 'g');
    newAttrs = newAttrs.replace(attrRx, (am, attrName, attrVal) => {
      if (!isUserVisibleString(attrVal)) return am;
      // Use [title] input binding on custom Angular components, [attr.title] on native elements
      const boundName =
        attrName === 'title' && isComponentTag
          ? '[title]'
          : BOUND_PROP_MAP[attrName] || `[${attrName}]`;
      if (newAttrs.includes(boundName + '=')) return am;
      const hint = attrVal + (attrName === 'aria-label' || attrName === 'ariaLabel' ? ' Aria' : attrName === 'title' ? ' Title' : attrName === 'placeholder' || attrName === 'searchPlaceholder' ? ' Placeholder' : '');
      const key = allocator.allocate(ns, section, attrVal, hint);
      changed++;
      return `${boundName}="'${key}' | transloco"`;
    });
    return `<${tag}${newAttrs}${selfClose}>`;
  });

  // Mask Angular control flow & quoted attribute values before text-node extraction
  const { str: safeBase, maskExprs, unmaskExprs, unmaskExtra } = maskExtra(step1);
  const safeForText = maskExprs(safeBase);

  // Step B: Transform pure literal text between '>' or __CFMASK__ control-flow blocks and '<' / __CFMASK__ / '}'
  let step2Raw = safeForText.replace(/(>|__CFMASK_\d+__)\s*([^<>{}@]+?)\s*(<|__CFMASK_\d+__|\})/g, (full, openTok, coreRaw, closeTok) => {
    const core = coreRaw.trim();
    if (!core || core.includes('__MASK_') || core.includes('__CFMASK_') || core.includes('__QMASK_') || core.includes('__EXPR_')) return full;
    if (!isUserVisibleString(core)) return full;
    // Skip CSS/TS fragments or dangling attribute tokens
    if (/^\s*(?:&&|\|\||===|!==|=>|\?|:|\(|\)|;|\.)/.test(core) || core.endsWith('=')) return full;
    const innerPart = full.slice(openTok.length, full.length - closeTok.length);
    const leading = innerPart.match(/^\s*/)[0];
    const trailing = innerPart.match(/\s*$/)[0];
    const key = allocator.allocate(ns, section, core);
    changed++;
    return `${openTok}${leading}{{ '${key}' | transloco }}${trailing}${closeTok}`;
  });
  let step2 = unmaskExprs(step2Raw);

  // Step C: Transform simple inline mixed text + {{ expr }} inside a leaf tag <tag ...>text {{ x }} text</tag>
  let step3 = step2.replace(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>([^<{}@]*(?:\{\{[^{}]+\}\}[^<{}@]*)+)<\/\1>/g, (full, tag, attrs, inner) => {
    if (tag === 'code' || tag === 'pre' || tag === 'script' || tag === 'style' || inner.includes('__MASK_') || inner.includes('__CFMASK_') || inner.includes('__QMASK_')) return full;
    if (/\btransloco\b|\bi18n\.|\bt\(|\btc\(|\btKey\(/.test(inner)) return full;
    // Check non-interpolation parts have user-visible text
    const stripped = inner.replace(/\{\{[^{}]+\}\}/g, ' ').trim();
    if (!isUserVisibleString(stripped)) return full;

    const exprs = [];
    let ok = true;
    const parameterized = inner.replace(/\{\{([^{}]+)\}\}/g, (_m, exprRaw) => {
      const expr = exprRaw.trim();
      // Skip complex ternary/pipes inside interpolation
      if (expr.includes('|') || expr.includes('?') || expr.includes('\n') || expr.includes("'") || expr.includes('"') || expr.length > 50) {
        ok = false;
        return _m;
      }
      const pName = `v${exprs.length}`;
      exprs.push(`${pName}: (${expr})`);
      return `{{${pName}}}`;
    });
    if (!ok || exprs.length === 0) return full;
    const cleanText = parameterized.replace(/\s+/g, ' ').trim();
    if (!isUserVisibleString(cleanText.replace(/\{\{v\d+\}\}/g, '').trim())) return full;
    const key = allocator.allocate(ns, section, cleanText);
    changed++;
    const lead = inner.match(/^\s*/)[0];
    const trail = inner.match(/\s*$/)[0];
    return `<${tag}${attrs}>${lead}{{ '${key}' | transloco : { ${exprs.join(', ')} } }}${trail}</${tag}>`;
  });

  return { result: unmask(unmaskExtra(step3)), changed };
}

function extractInlineTemplatesFromTs(tsSource, ns, section, allocator) {
  const sf = ts.createSourceFile('file.ts', tsSource, ts.ScriptTarget.ES2022, true);
  const edits = [];
  let totalChanged = 0;

  function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(sf) === 'template' && ts.isNoSubstitutionTemplateLiteral(node.initializer)) {
      const lit = node.initializer;
      const raw = tsSource.slice(lit.getStart(sf) + 1, lit.getEnd(sf) - 1);
      const { result, changed } = transformTemplateHtml(raw, ns, section, allocator);
      if (changed > 0) {
        // Ensure no unescaped backticks or ${ inside static template literal
        if (!result.includes('`') && !result.includes('${')) {
          edits.push({ start: lit.getStart(sf) + 1, end: lit.getEnd(sf) - 1, text: result });
          totalChanged += changed;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  let out = tsSource;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  if (totalChanged > 0) {
    out = ensureTranslocoPipeImport(out);
  }
  return { result: out, changed: totalChanged };
}

function findExternalHtmlComponentTs(htmlPath) {
  const dir = path.dirname(htmlPath);
  const base = path.basename(htmlPath, '.html');
  const direct = path.join(dir, base + '.ts');
  if (fs.existsSync(direct)) return direct;
  return null;
}

export function runExtract() {
  const enDict = JSON.parse(fs.readFileSync(EN_JSON_PATH, 'utf8'));
  const allocator = new KeyAllocator(enDict);
  const summary = {
    generatedAt: new Date().toISOString(),
    dryRun: DRY_RUN,
    htmlFilesModified: 0,
    tsTemplateFilesModified: 0,
    totalStringsConverted: 0,
    addedEnKeys: 0,
    reusedKeys: 0,
    byNamespace: {},
  };

  const scanRoots = [
    path.join(CLIENT_DIR, 'apps'),
    path.join(CLIENT_DIR, 'packages'),
    path.join(CLIENT_DIR, 'src'),
  ];

  // Skip already-verified apps whose templates have custom dynamic translators unless remaining literals exist
  const htmlFiles = [];
  const tsFiles = [];
  for (const root of scanRoots) {
    walkFiles(root, (full, name) => {
      if (name.endsWith('.spec.ts') || name.endsWith('.d.ts') || name === 'index.html' || name === 'app.html') return false;
      if (full.includes(`${path.sep}helm${path.sep}`)) return false;
      if (name.endsWith('.html')) htmlFiles.push(full);
      else if (name.endsWith('.ts')) tsFiles.push(full);
      return false;
    });
  }

  const tsComponentsToImportPipe = new Set();

  for (const htmlPath of htmlFiles) {
    const src = fs.readFileSync(htmlPath, 'utf8');
    const { ns, section } = inferNamespaceAndSection(htmlPath);
    const { result, changed } = transformTemplateHtml(src, ns, section, allocator);
    if (changed > 0) {
      summary.htmlFilesModified++;
      summary.totalStringsConverted += changed;
      if (!DRY_RUN) {
        fs.writeFileSync(htmlPath, result, 'utf8');
      }
      const companionTs = findExternalHtmlComponentTs(htmlPath);
      if (companionTs) tsComponentsToImportPipe.add(companionTs);
    }
  }

  for (const tsPath of tsFiles) {
    let src = fs.readFileSync(tsPath, 'utf8');
    const { ns, section } = inferNamespaceAndSection(tsPath);
    const { result, changed } = extractInlineTemplatesFromTs(src, ns, section, allocator);
    let updated = result;
    if (changed > 0) {
      summary.tsTemplateFilesModified++;
      summary.totalStringsConverted += changed;
    }
    if (tsComponentsToImportPipe.has(tsPath)) {
      updated = ensureTranslocoPipeImport(updated);
    }
    if (updated !== src && !DRY_RUN) {
      fs.writeFileSync(tsPath, updated, 'utf8');
    }
  }

  summary.addedEnKeys = allocator.stats.added;
  summary.reusedKeys = allocator.stats.reused;
  summary.byNamespace = allocator.stats.byTool;

  if (!DRY_RUN) {
    fs.writeFileSync(EN_JSON_PATH, JSON.stringify(enDict, null, 2) + '\n', 'utf8');
    fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = runExtract();
  console.log('[i18n-extract] Completed:', JSON.stringify(s, null, 2));
}
