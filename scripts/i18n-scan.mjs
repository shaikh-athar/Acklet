#!/usr/bin/env node
/**
 * scripts/i18n-scan.mjs
 * Automated full-platform scanner for Acklet i18n readiness.
 * Records per app (client/apps/* + portal client/src) and per package (client/packages/*):
 *  - Bootstrap provider registration & pre-render language initialization
 *  - Hardcoded text nodes & attributes (aria-label, title, placeholder, alt, tooltip) in HTML/inline templates
 *  - Hardcoded UI strings in TypeScript files (configs, @Input defaults, constants, toasts, routes, manifests)
 *  - Translation pipe / service usages
 *  - All font-family declarations and per-tool script font overrides
 * Outputs: docs/i18n-scan.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(REPO_ROOT, 'client');
const OUTPUT_PATH = path.join(REPO_ROOT, 'docs', 'i18n-scan.json');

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

function stripBalancedControlFlow(input) {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    const match = rest.match(
      /^@(?:if|else\s+if|else|for|switch|case|default|empty|defer|placeholder|loading|error|let)\b/
    );
    if (match) {
      i += match[0].length;
      while (i < input.length && /\s/.test(input[i])) i++;
      if (match[0] === '@let') {
        while (i < input.length && input[i] !== ';' && input[i] !== '\n') i++;
        if (input[i] === ';') i++;
        out += ' ';
        continue;
      }
      if (input[i] === '(') {
        let depth = 0;
        let quote = null;
        while (i < input.length) {
          const ch = input[i];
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
      while (i < input.length && /\s/.test(input[i])) i++;
      if (input[i] === '{') i++;
      out += ' ';
      continue;
    }
    out += input[i++];
  }
  return out;
}

function extractInlineTemplates(tsSource) {
  const templates = [];
  const rx =
    /template\s*:\s*`([\s\S]*?)`\s*(?:,|\n\s*(?:styles|styleUrls|changeDetection|host|encapsulation|imports|providers))/g;
  for (const m of tsSource.matchAll(rx)) {
    templates.push(m[1]);
  }
  return templates;
}

function analyzeTemplate(tpl) {
  const cleaned = stripBalancedControlFlow(
    tpl
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/\{\{[\s\S]*?\}\}/g, ' ')
  ).replace(/\}/g, ' ');

  const attrs = [];
  const attrRx = /(?<![\[.])\b(aria-label|title|placeholder|alt|tooltip|hlmTooltip|tsTooltip)\s*=\s*"([^"]*)"/g;
  for (const m of cleaned.matchAll(attrRx)) {
    const val = m[2].trim();
    if (/[A-Za-z]{2,}/.test(val)) {
      attrs.push({ attr: m[1], value: val.slice(0, 80) });
    }
  }

  const textNodes = [];
  const textOnly = cleaned.replace(/<\/?[a-zA-Z@][a-zA-Z0-9-]*\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g, '\n');
  for (const rawLine of textOnly.split('\n')) {
    const line = rawLine
      .replace(/&[a-zA-Z0-9#]+;/g, ' ')
      .replace(/[×•·—–\-+%/:().,0-9\[\]{}<>|~!?@#$%^&*_=`"'\\]/g, ' ')
      .trim();
    if (!line) continue;
    if (/[A-Za-z]{2,}/.test(line)) {
      textNodes.push(rawLine.trim().slice(0, 80));
    }
  }

  const i18nUsages =
    (tpl.match(/\btransloco\b/g) || []).length +
    (tpl.match(/\b(?:i18n|langSvc|languageService)\.(?:t|translate|plural|getArray|resolve\w+)\(/g) || []).length +
    (tpl.match(/\b(?:t|tc|tcPlural|tcNum)\(/g) || []).length;

  return { textNodes, attrs, i18nUsages };
}

function analyzeTsFile(tsSource) {
  const withoutComments = tsSource
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');

  const strippedCode = withoutComments
    .replace(/styles\s*:\s*\[[\s\S]*?`[\s\S]*?`\s*\]/g, ' ')
    .replace(/template\s*:\s*`[\s\S]*?`\s*(?=,|\n\s*(?:styles|styleUrls|changeDetection|host|encapsulation|imports|providers))/g, ' ');

  const uiStrings = [];
  const propRx =
    /\b(?:label|title|subtitle|description|desc|heading|headline|placeholder|tooltip|message|errorMessage|emptyMessage|confirmText|cancelText|badge|cta|ctaVerb|ariaLabel|text|shortDescription|hubDescription|about|name|question|answer|h1|metaDescription|breadcrumbLabel|sidebarLabel|defaultLabel|header|sub)\s*:\s*(['"`])((?:\\.|(?!\1).)+)\1/g;
  for (const m of strippedCode.matchAll(propRx)) {
    const val = m[2].trim();
    if (
      /[A-Za-z]{2,}/.test(val) &&
      !/^[a-z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(val) &&
      !/^(?:https?:|\/|assets\/|#[0-9a-f]{3,8}|[a-z0-9-]+-[a-z0-9-]+)$/i.test(val)
    ) {
      uiStrings.push({ kind: 'prop', value: val.slice(0, 80) });
    }
  }

  const inputDefaultRx = /\binput(?:<[^>]+>)?\s*\(\s*(['"`])((?:\\.|(?!\1).)+)\1\s*\)/g;
  for (const m of strippedCode.matchAll(inputDefaultRx)) {
    const val = m[2].trim();
    if (/[A-Za-z]{2,}/.test(val) && !/^[a-z0-9-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(val) && !/^(?:left|right|top|bottom|center|default|outline|ghost|sm|md|lg|dark|light|select|add|horizontal|vertical|auto|none|solid|neutral|accent)$/i.test(val)) {
      uiStrings.push({ kind: 'inputDefault', value: val.slice(0, 80) });
    }
  }

  const toastErrRx = /\b(?:showToast|toast\.(?:success|error|info|warning)|throw\s+new\s+Error)\(\s*(?:['"`](?:success|error|info|warning)['"`]\s*,\s*)?(['"`])((?:\\.|(?!\1).)+)\1/g;
  for (const m of strippedCode.matchAll(toastErrRx)) {
    const val = m[2].trim();
    if (/[A-Za-z]{2,}/.test(val) && !/^[a-z0-9-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(val)) {
      uiStrings.push({ kind: 'toastOrError', value: val.slice(0, 80) });
    }
  }

  const arrayConstRx = /(?:FEATURES|HOW_TO|PRESETS|STEPS|OPTIONS|TABS|CATEGORIES|HEADLINES|HERO_LINES|BENEFITS)\b[^=]*=\s*\[/g;
  const hasConstantLists = arrayConstRx.test(strippedCode);

  const i18nUsages =
    (withoutComments.match(/\b(?:i18n|langSvc|languageService|transloco)\.(?:t|translate|plural|getArray|resolve\w+|setLanguage|setLocale)\(/g) || []).length +
    (withoutComments.match(/\b(?:tc|tcPlural|tcNum|tcArray|ti|t)\(/g) || []).length;

  const hasPerAppLangLogic =
    /localStorage\.(?:getItem|setItem)\(\s*['"](?!acklet-lang|acklet\.tool\.locale\.v1)[^'"]*(?:lang|locale)/i.test(withoutComments) ||
    /\bclass\s+(?!LanguageService\b|ToolI18nService\b)\w*(?:Lang|Locale|I18n)Service\b/.test(withoutComments);

  return { uiStrings, hasConstantLists, i18nUsages, hasPerAppLangLogic };
}

function scanFontsInFile(filePath, content) {
  const declarations = [];
  const overrides = [];
  const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
  const lines = content.split('\n');
  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (/font-family\s*:|fonts\.googleapis\.com/.test(line)) {
      declarations.push({ file: rel, line: idx + 1, value: line.slice(0, 140) });
      const isMono = /monospace|JetBrains Mono|--ts-font-mono|--tool-font-mono|--jl-font-mono|--font-mono/i.test(line);
      const isSharedVar = /^font-family\s*:\s*(?:inherit|var\(--ts-font-(?:sans|heading|mono|active)[^)]*\)|var\(--tool-font-(?:family|mono|sans)[^)]*\)|var\(--font-(?:sans|heading|body|mono|display)[^)]*\))\s*(!important)?\s*;?$/i.test(line);
      const isSharedTokens = rel.includes('packages/tool-shell/src/styles/tokens.css') || rel.endsWith('client/src/styles.css');
      if (!isMono && !isSharedVar && !isSharedTokens) {
        overrides.push({ file: rel, line: idx + 1, value: line.slice(0, 140) });
      }
    }
  });
  return { declarations, overrides };
}

function checkBootstrap(rootDir, isPortal = false) {
  const candidates = isPortal
    ? [path.join(rootDir, 'main.ts'), path.join(rootDir, 'app', 'app.config.ts')]
    : [path.join(rootDir, 'src', 'main.ts'), path.join(rootDir, 'src', 'app', 'app.config.ts')];

  const existing = candidates.filter((p) => fs.existsSync(p));
  let registersSharedProvider = false;
  let readsSavedBeforeRender = false;
  let importsLegacyLangService = false;
  const bootstrapFiles = existing.map((p) => path.relative(REPO_ROOT, p).replace(/\\/g, '/'));

  for (const p of existing) {
    const txt = fs.readFileSync(p, 'utf8');
    if (/provideAckletI18n\s*\(/.test(txt) || /provideTransloco\s*\(/.test(txt)) {
      registersSharedProvider = true;
      readsSavedBeforeRender = true; // provideAckletI18n includes provideAppInitializer(() => inject(LanguageService).init())
    }
    if (/ToolDomTranslatorService/.test(txt)) {
      importsLegacyLangService = true;
    }
  }

  return {
    bootstrapFiles,
    registersSharedProvider,
    readsSavedBeforeRender,
    importsLegacyLangService,
  };
}

function scanTarget(name, kind, targetDir, isPortal = false) {
  const srcDir = isPortal ? targetDir : path.join(targetDir, 'src');
  const bootstrap = checkBootstrap(targetDir, isPortal);

  const files = walkFiles(srcDir, (full, fileName) => {
    if (fileName.endsWith('.spec.ts') || fileName.endsWith('.d.ts')) return false;
    // Skip portal's duplicate tools/data-lens when scanning portal, or count separately
    return /\.(html|ts|css|scss)$/.test(fileName);
  });

  let hardcodedTextNodes = 0;
  let hardcodedAttributes = 0;
  let hardcodedTsStrings = 0;
  let inputDefaultStrings = 0;
  let i18nUsages = 0;
  let hasConstantLists = false;
  let hasPerAppLangLogic = false;
  const fontDeclarations = [];
  const fontOverrides = [];
  const filesWithHardcoded = [];

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    const fonts = scanFontsInFile(file, content);
    fontDeclarations.push(...fonts.declarations);
    fontOverrides.push(...fonts.overrides);

    if (file.endsWith('.css') || file.endsWith('.scss')) continue;

    let fileTplText = 0;
    let fileTplAttr = 0;
    let fileTs = 0;

    if (file.endsWith('.html')) {
      const res = analyzeTemplate(content);
      fileTplText = res.textNodes.length;
      fileTplAttr = res.attrs.length;
      i18nUsages += res.i18nUsages;
    } else if (file.endsWith('.ts')) {
      for (const tpl of extractInlineTemplates(content)) {
        const res = analyzeTemplate(tpl);
        fileTplText += res.textNodes.length;
        fileTplAttr += res.attrs.length;
        i18nUsages += res.i18nUsages;
      }
      const tsRes = analyzeTsFile(content);
      fileTs = tsRes.uiStrings.length;
      inputDefaultStrings += tsRes.uiStrings.filter((u) => u.kind === 'inputDefault').length;
      i18nUsages += tsRes.i18nUsages;
      if (tsRes.hasConstantLists) hasConstantLists = true;
      if (tsRes.hasPerAppLangLogic) hasPerAppLangLogic = true;
    }

    hardcodedTextNodes += fileTplText;
    hardcodedAttributes += fileTplAttr;
    hardcodedTsStrings += fileTs;

    if (fileTplText + fileTplAttr + fileTs > 0) {
      filesWithHardcoded.push({
        file: rel,
        textNodes: fileTplText,
        attributes: fileTplAttr,
        tsStrings: fileTs,
      });
    }
  }

  return {
    name,
    kind,
    path: path.relative(REPO_ROOT, targetDir).replace(/\\/g, '/'),
    ...bootstrap,
    hardcodedTextNodes,
    hardcodedAttributes,
    hardcodedTsStrings,
    inputDefaultStrings,
    totalHardcoded: hardcodedTextNodes + hardcodedAttributes + hardcodedTsStrings,
    i18nUsages,
    hasConstantLists,
    hasPerAppLangLogic,
    fontDeclarationCount: fontDeclarations.length,
    fontOverrideCount: fontOverrides.length,
    fontOverrides,
    filesWithHardcodedCount: filesWithHardcoded.length,
    filesWithHardcoded: filesWithHardcoded.slice(0, 60),
  };
}

export function runScan() {
  const pkgPath = path.join(CLIENT_DIR, 'package.json');
  const pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const allDeps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
  const i18nLibraries = Object.entries(allDeps)
    .filter(([k]) => /transloco|ngx-translate|i18n|localize/i.test(k))
    .map(([k, v]) => `${k}@${v}`);

  const appsDir = path.join(CLIENT_DIR, 'apps');
  const appEntries = fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

  const apps = appEntries.map((appName) =>
    scanTarget(appName, appName === 'tools-hub' ? 'hub' : 'tool-app', path.join(appsDir, appName), false)
  );
  apps.push(scanTarget('acklet-portal', 'portal', path.join(CLIENT_DIR, 'src'), true));

  const packagesDir = path.join(CLIENT_DIR, 'packages');
  const pkgEntries = fs
    .readdirSync(packagesDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const packages = pkgEntries.map((pkgName) =>
    scanTarget(pkgName, 'package', path.join(packagesDir, pkgName), false)
  );

  // Navbar selector check
  const navbarSwitcherFiles = [];
  for (const file of walkFiles(CLIENT_DIR, (f, n) => /\.(ts|html)$/.test(n) && !n.endsWith('.spec.ts'))) {
    const txt = fs.readFileSync(file, 'utf8');
    if (/<ts-language-switcher\b/.test(txt)) {
      navbarSwitcherFiles.push(path.relative(REPO_ROOT, file).replace(/\\/g, '/'));
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    i18nLibraries,
    navbarSwitcherFiles,
    summary: {
      appsScanned: apps.length,
      packagesScanned: packages.length,
      totalHardcodedTextNodes: [...apps, ...packages].reduce((s, a) => s + a.hardcodedTextNodes, 0),
      totalHardcodedAttributes: [...apps, ...packages].reduce((s, a) => s + a.hardcodedAttributes, 0),
      totalHardcodedTsStrings: [...apps, ...packages].reduce((s, a) => s + a.hardcodedTsStrings, 0),
      totalFontOverrides: [...apps, ...packages].reduce((s, a) => s + a.fontOverrideCount, 0),
    },
    apps,
    packages,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = runScan();
  console.log(
    `[i18n-scan] Scanned ${report.summary.appsScanned} apps and ${report.summary.packagesScanned} packages -> docs/i18n-scan.json`
  );
  console.log(
    `  Totals: textNodes=${report.summary.totalHardcodedTextNodes}, attrs=${report.summary.totalHardcodedAttributes}, tsStrings=${report.summary.totalHardcodedTsStrings}, fontOverrides=${report.summary.totalFontOverrides}`
  );
}
