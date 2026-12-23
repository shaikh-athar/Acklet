#!/usr/bin/env node
/**
 * scripts/i18n-extract-ts.mjs
 * Extracts user-visible strings from TypeScript configs, content files, route titles,
 * catalogs, and imperative toasts/errors into client/public/assets/i18n/en.json.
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

const require = createRequire(import.meta.url);
const ts = require(path.join(CLIENT_DIR, 'node_modules', 'typescript'));

const SLUG_NS = {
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

function inferNsAndSec(filePath) {
  const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
  let ns = 'portal';
  const m = rel.match(/^client\/apps\/([^/]+)\//);
  if (m) ns = SLUG_NS[m[1]] || m[1].replace(/^tool-/, '');
  else if (rel.startsWith('client/packages/tool-shell/')) ns = 'shell';
  else if (rel.startsWith('client/packages/audio/')) ns = 'audioShared';
  else if (rel.startsWith('client/src/tools/data-lens/')) ns = 'datalens';
  const base = path.basename(rel).replace(/\.(component|service|config|content|model|models|data|routes|pipe|directive|util|ts).*$/g, '');
  const section = slugify(base.replace(/-/g, ' '), 30) || 'ui';
  return { ns, section, rel };
}

function slugify(text, maxLen = 40) {
  const cleaned = text
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('')
    .replace(/[^a-zA-Z0-9]/g, '');
  let out = cleaned || 'item';
  if (/^\d/.test(out)) out = 'k' + out;
  return out.slice(0, maxLen);
}

function getAt(obj, dotPath) {
  let c = obj;
  for (const p of dotPath.split('.')) {
    if (!c || typeof c !== 'object') return undefined;
    c = c[p];
  }
  return c;
}

function setAt(obj, dotPath, val) {
  const parts = dotPath.split('.');
  let c = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!c[p] || typeof c[p] !== 'object' || Array.isArray(c[p])) c[p] = {};
    c = c[p];
  }
  c[parts[parts.length - 1]] = val;
}

function isKeyLike(s) {
  return typeof s === 'string' && /^[a-z0-9-]+(?:\.[a-zA-Z0-9_/-]+)+$/i.test(s.trim());
}

function isUserVisibleString(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 2) return false;
  if (!/[A-Za-z]{2,}/.test(trimmed)) return false;
  if (isKeyLike(trimmed)) return false;
  if (/^(?:https?:|mailto:|tel:|data:|blob:|\/|assets\/|#[0-9a-f]{3,8}|var\(--)/i.test(trimmed)) return false;
  if (/^(?:[a-z]+-)+[a-z0-9-]+$/.test(trimmed)) return false; // kebab id / css class / icon
  if (/^(?:application|image|audio|video|text)\/[a-z0-9*+.-]+/i.test(trimmed)) return false;
  return true;
}

class Allocator {
  constructor(enDict) {
    this.enDict = enDict;
    this.nsMap = new Map();
    this.index(enDict);
    this.count = 0;
  }
  index(obj, prefix = '') {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'string') {
        const ns = p.split('.')[0];
        if (!this.nsMap.has(ns)) this.nsMap.set(ns, new Map());
        if (!this.nsMap.get(ns).has(v)) this.nsMap.get(ns).set(v, p);
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        this.index(v, p);
      }
    }
  }
  alloc(ns, section, val, hint = '') {
    const clean = val.replace(/\s+/g, ' ').trim();
    const m = this.nsMap.get(ns);
    if (m && m.has(clean)) return m.get(clean);
    const item = slugify(hint || clean, 40);
    let cand = `${ns}.${section}.${item}`;
    let cur = getAt(this.enDict, cand);
    let n = 2;
    while (cur !== undefined && cur !== clean) {
      cand = `${ns}.${section}.${item}${n++}`;
      cur = getAt(this.enDict, cand);
    }
    if (cur === undefined) {
      setAt(this.enDict, cand, clean);
      if (!this.nsMap.has(ns)) this.nsMap.set(ns, new Map());
      this.nsMap.get(ns).set(clean, cand);
    }
    this.count++;
    return cand;
  }
}

function escapeSingle(s) {
  return "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

function applyEdits(src, edits) {
  let out = src;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

function ensureTKeyImport(tsSource) {
  if (/\bimport\s+\{[^}]*\btKey\b[^}]*\}\s+from\s+['"]@acklet\/shared['"]/.test(tsSource)) return tsSource;
  const existingShared = tsSource.match(/import\s+\{([^}]*)\}\s+from\s+['"]@acklet\/shared['"];/);
  if (existingShared) {
    const inner = existingShared[1].trim().replace(/,\s*$/, '');
    return tsSource.replace(
      existingShared[0],
      `import { ${inner ? inner + ', ' : ''}tKey } from '@acklet/shared';`
    );
  }
  const imports = [...tsSource.matchAll(/^import\s+[\s\S]*?;\s*$/gm)];
  if (imports.length > 0) {
    const last = imports[imports.length - 1];
    const pos = last.index + last[0].length;
    return tsSource.slice(0, pos) + `\nimport { tKey } from '@acklet/shared';` + tsSource.slice(pos);
  }
  return `import { tKey } from '@acklet/shared';\n` + tsSource;
}

function evalLit(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

function propName(prop) {
  if (!ts.isPropertyAssignment(prop)) return null;
  if (ts.isIdentifier(prop.name)) return prop.name.text;
  if (ts.isStringLiteral(prop.name)) return prop.name.text;
  return null;
}

function processConfigPropsInFile(filePath, propNamesSet, enDict, alloc, opts = {}) {
  if (!fs.existsSync(filePath)) return 0;
  let src = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
  const { ns, section } = inferNsAndSec(filePath);
  const edits = [];

  function visit(node) {
    if (ts.isPropertyAssignment(node)) {
      const name = propName(node);
      if (name && propNamesSet.has(name)) {
        const val = evalLit(node.initializer);
        if (val !== null && isUserVisibleString(val)) {
          if (opts.routesOnly && ts.isObjectLiteralExpression(node.parent)) {
            const hasPath = node.parent.properties.some((p) => propName(p) === 'path');
            if (!hasPath) return;
          }
          const key = alloc.alloc(ns, opts.sectionOverride || section, val);
          edits.push({
            start: node.initializer.getStart(sf),
            end: node.initializer.getEnd(),
            text: opts.wrapTKey ? `tKey(${escapeSingle(key)})` : escapeSingle(key),
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (edits.length > 0) {
    src = applyEdits(src, edits);
    if (opts.wrapTKey) src = ensureTKeyImport(src);
    fs.writeFileSync(filePath, src, 'utf8');
  }
  return edits.length;
}

function processPdfToolsConfig(enDict, alloc) {
  const filePath = path.join(CLIENT_DIR, 'apps', 'tool-pdf', 'src', 'config', 'pdf-tools.config.ts');
  let src = fs.readFileSync(filePath, 'utf8');
  // Replace `${PDF_TOOL_LIMITS.limitsSummaryText}` in template literals before AST pass
  src = src.replace(/ · \$\{PDF_TOOL_LIMITS\.limitsSummaryText\}`/g, ' · Up to 20 files, 50 MB each, 500 pages max`');
  fs.writeFileSync(filePath, src, 'utf8');
  return processConfigPropsInFile(
    filePath,
    new Set(['limitsSummaryText', 'breadcrumbLabel', 'heading', 'accentWord', 'text', 'highlight', 'subtext', 'popularLabel', 'dropOverlayText', 'label', 'title']),
    enDict,
    alloc,
    { sectionOverride: 'toolsConfig' }
  );
}

function processBarcodeCatalog(enDict, alloc) {
  const filePath = path.join(CLIENT_DIR, 'apps', 'tool-barcode-generator', 'src', 'config', 'barcode-catalog.config.ts');
  let src = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
  const { ns } = inferNsAndSec(filePath);
  const edits = [];

  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && (node.name.text === 'RETAIL_NOTICE' || node.name.text === 'ENCRYPTION_NOTICE')) {
      const val = evalLit(node.initializer);
      if (val && isUserVisibleString(val)) {
        const key = alloc.alloc(ns, 'notices', val, node.name.text);
        edits.push({ start: node.initializer.getStart(sf), end: node.initializer.getEnd(), text: escapeSingle(key) });
      }
    }
    if (ts.isPropertyAssignment(node)) {
      const name = propName(node);
      if (name === 'structureHelperText' || name === 'description' || name === 'notes' || name === 'hint') {
        const val = evalLit(node.initializer);
        if (val && isUserVisibleString(val)) {
          const key = alloc.alloc(ns, 'catalog', val);
          edits.push({ start: node.initializer.getStart(sf), end: node.initializer.getEnd(), text: escapeSingle(key) });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (edits.length > 0) {
    fs.writeFileSync(filePath, applyEdits(src, edits), 'utf8');
  }
  return edits.length;
}

function processImperativeCalls(enDict, alloc) {
  const roots = [path.join(CLIENT_DIR, 'apps'), path.join(CLIENT_DIR, 'packages'), path.join(CLIENT_DIR, 'src')];
  const ignored = new Set(['node_modules', 'dist', '.angular', 'codecs', 'i18n', 'tests', 'e2e']);
  const tsFiles = [];
  function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { if (!ignored.has(e.name)) walk(full); }
      else if (e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') && !e.name.endsWith('.d.ts')) tsFiles.push(full);
    }
  }
  for (const r of roots) walk(r);

  let total = 0;
  let filesModified = 0;
  for (const filePath of tsFiles) {
    let src = fs.readFileSync(filePath, 'utf8');
    if (!/(?:showToast|toast\.(?:success|error|info|warning)|errorMessage\.set|statusMessage\.set|titleService\.setTitle|setTitle)\s*\(/.test(src)) {
      continue;
    }
    const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
    const { ns, section } = inferNsAndSec(filePath);
    const edits = [];

    function visit(node) {
      if (ts.isCallExpression(node) && node.arguments.length > 0) {
        const callee = node.expression.getText(sf);
        let argIdx = -1;
        if (/(?:toast\.(?:success|error|info|warning)|(?:errorMessage|statusMessage|errorMsg|validationError)\.set|(?:titleService|title)\.setTitle)$/.test(callee)) {
          argIdx = 0;
        } else if (/showToast$/.test(callee)) {
          argIdx = node.arguments.length >= 2 && /^(?:success|error|info|warning)$/.test(evalLit(node.arguments[0]) || '') ? 1 : 0;
        }
        if (argIdx >= 0 && argIdx < node.arguments.length) {
          const arg = node.arguments[argIdx];
          const val = evalLit(arg);
          if (val !== null && isUserVisibleString(val)) {
            const key = alloc.alloc(ns, section, val);
            edits.push({
              start: arg.getStart(sf),
              end: arg.getEnd(),
              text: `tKey(${escapeSingle(key)})`,
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);

    if (edits.length > 0) {
      src = applyEdits(src, edits);
      src = ensureTKeyImport(src);
      fs.writeFileSync(filePath, src, 'utf8');
      total += edits.length;
      filesModified++;
    }
  }
  return { total, filesModified };
}

export function runTsExtract() {
  const enDict = JSON.parse(fs.readFileSync(EN_JSON_PATH, 'utf8'));
  const alloc = new Allocator(enDict);
  const report = { configFiles: {}, routeFiles: {}, imperative: {} };

  const heroProps = new Set(['toolTitle', 'text', 'highlight', 'subtext', 'limitsText', 'selectButtonLabel', 'selectButtonAriaLabel', 'popularLabel', 'popularAriaLabel', 'dropOverlayText', 'label', 'title', 'ariaLabel', 'tooltip', 'description', 'hint', 'privacyBadgeText']);
  const heroTargets = [
    path.join(CLIENT_DIR, 'apps/tool-background-remover/src/config/bg-remover.content.ts'),
    path.join(CLIENT_DIR, 'apps/tool-watermark-remover/src/config/wm-remover.content.ts'),
    path.join(CLIENT_DIR, 'apps/tool-audio-trimmer/src/config/audio-trimmer.content.ts'),
    path.join(CLIENT_DIR, 'apps/tool-audio-converter/src/config/audio-converter.content.ts'),
    path.join(CLIENT_DIR, 'apps/tool-passport-photo/src/config/hero-lines.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-passport-photo/src/config/passport-presets.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-photo-metadata/src/config/hero-lines.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-file-converter/src/config/converter-hero-lines.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-datalens/src/services/format-operations.service.ts'),
    path.join(CLIENT_DIR, 'src/tools/data-lens/services/format-operations.service.ts'),
    path.join(CLIENT_DIR, 'apps/tool-file-converter/src/converter.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-barcode-generator/src/config/label-templates.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-online-clipboard/src/clipboard.config.ts'),
    path.join(CLIENT_DIR, 'apps/tool-qr-generator/src/components/input-panel/input-panel.component.ts'),
    path.join(CLIENT_DIR, 'apps/tool-qr-generator/src/models/qr-generator.models.ts'),
    path.join(CLIENT_DIR, 'apps/tool-qr-generator/src/qr-generator.component.ts'),
    path.join(CLIENT_DIR, 'packages/tool-shell/src/components/topbar/ts-secondary-drawer.config.ts'),
    path.join(CLIENT_DIR, 'packages/audio/src/audio-formats.ts'),
    path.join(CLIENT_DIR, 'src/app/shared/components/navbar/navbar.ts'),
  ];

  // For clipboard.config.ts & passport-presets.config.ts: restrict properties strictly to UI text properties
  for (const target of heroTargets) {
    const props = target.endsWith('navbar.ts')
      ? new Set(['label', 'desc'])
      : target.endsWith('input-panel.component.ts')
        ? new Set(['label', 'placeholder', 'helperText', 'targetLabel', 'message'])
        : target.endsWith('qr-generator.models.ts')
          ? new Set(['label', 'helperText', 'placeholder'])
          : target.endsWith('qr-generator.component.ts')
            ? new Set(['label', 'desc'])
            : target.endsWith('passport-presets.config.ts')
              ? new Set(['name', 'label', 'description', 'country', 'category'])
              : heroProps;
    report.configFiles[path.relative(REPO_ROOT, target)] = processConfigPropsInFile(target, props, enDict, alloc);
  }

  report.configFiles['client/apps/tool-pdf/src/config/pdf-tools.config.ts'] = processPdfToolsConfig(enDict, alloc);
  report.configFiles['client/apps/tool-barcode-generator/src/config/barcode-catalog.config.ts'] = processBarcodeCatalog(enDict, alloc);

  const routeFiles = [
    path.join(CLIENT_DIR, 'src/app/app.routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-device-studio/src/app/device-studio.routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-color-studio/src/app/color-studio.routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-watermark-remover/src/routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-background-remover/src/routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-audio-trimmer/src/routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-audio-converter/src/routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-image-compressor/src/routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-file-converter/src/routes.ts'),
    path.join(CLIENT_DIR, 'apps/tool-pdf/src/routes.ts'),
  ];
  for (const rf of routeFiles) {
    report.routeFiles[path.relative(REPO_ROOT, rf)] = processConfigPropsInFile(rf, new Set(['title']), enDict, alloc, { routesOnly: true, sectionOverride: 'routes' });
  }

  report.imperative = processImperativeCalls(enDict, alloc);

  fs.writeFileSync(EN_JSON_PATH, JSON.stringify(enDict, null, 2) + '\n', 'utf8');
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = runTsExtract();
  console.log('[i18n-extract-ts] Completed:', JSON.stringify(res, null, 2));
}
