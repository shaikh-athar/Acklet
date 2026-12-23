#!/usr/bin/env node
/**
 * scripts/i18n-coverage.mjs
 * Exhaustive Step 1 scanner over client/src/app, client/apps/tool-*, client/apps/tools-hub, and client/packages/*.
 * Finds every remaining hardcoded visible string:
 *  - .html templates and inline `template:` strings (text nodes, aria-label, title, placeholder, alt, tooltip, heading, subtext, actionLabel, etc.)
 *  - .ts display strings (props, dropdown option labels, enum display names, style/preset names, config tooltips,
 *    input() defaults, empty-state/returned messages, matSnackBar/toast/error calls)
 * Outputs docs/i18n-coverage.json with:
 *  - items: [{ app, file, line, string, type }]
 *  - apps / packages summaries
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(REPO_ROOT, 'client');
const OUTPUT_PATH = path.join(REPO_ROOT, 'docs', 'i18n-coverage.json');

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.angular',
  'codecs',
  'i18n',
  'i18n-drafts',
  'tests',
  'e2e',
  'assets',
]);

const GLOSSARY_EXACT = new Set([
  'Acklet', 'DataLens', 'PDF', 'PNG', 'JPG', 'JPEG', 'WebP', 'AVIF', 'TIFF', 'BMP', 'GIF', 'SVG', 'ICO',
  'MP3', 'WAV', 'OGG', 'OPUS', 'Opus', 'M4A', 'FLAC', 'AIFF', 'AAC', 'ZIP', 'JSON', 'YAML', 'XML', 'CSV', 'TSV',
  'SQL', 'HTML', 'CSS', 'TOML', 'Markdown', 'RTF', 'DOCX', 'XLSX', 'PPTX', 'ODT', 'ODS', 'EPUB', 'TXT',
  'QR', 'DPI', 'PPI', 'KB', 'MB', 'GB', 'B', 'MS', 'ms', 'FPS', 'Hz', 'kHz', 'kbps', 'Mbps', 'px',
  'RGB', 'RGBA', 'HSL', 'HSLA', 'HSV', 'HEX', 'OKLCH', 'CMYK', 'LAB', 'sRGB', 'WCAG', 'AA', 'AAA',
  'EXIF', 'XMP', 'IPTC', 'ICC', 'GPS', 'UTC', 'GMT', 'IST', 'EST', 'EDT', 'CST', 'CDT', 'MST', 'MDT', 'PST', 'PDT',
  'URL', 'URLs', 'URI', 'HTTP', 'HTTPS', 'API', 'REST', 'OAuth', 'JWT', 'UUID', 'OTP', 'IP', 'IPv4', 'IPv6',
  'ISP', 'ASN', 'VPN', 'DNS', 'SSL', 'TLS', 'CORS', 'UTM', 'ASCII', 'Base64', 'UTF-8', 'Regex',
  'Google Drive', 'OneDrive', 'Dropbox', 'GitHub', 'GitLab', 'Discord', 'OpenGraph', 'OK', 'ID', 'N/A',
  'Code 128', 'Code 39', 'Code 93', 'EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'ITF-14', 'Codabar', 'MSI', 'Pharmacode',
  'Data Matrix', 'PDF417', 'Aztec', 'GS1 DataBar', 'macOS', 'ESC', 'Esc', 'Ctrl', 'Cmd', 'FinTech',
  'Zoom', 'Google Meet', 'MS Teams', 'Cisco Webex', 'WebRTC', 'HEIC', 'HEIF', 'PSD', 'RAW', 'DNG',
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

function getLineNumber(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function isKeyOrNonUserText(val) {
  const s = (val || '').trim();
  if (!s || s.length < 2) return true;
  if (!/[A-Za-z]{2,}/.test(s)) return true;
  if (GLOSSARY_EXACT.has(s)) return true;
  if (/^[a-z0-9-]+(?:\.[a-zA-Z0-9_/-]+)+$/.test(s)) return true;
  if (/^(?:https?:|mailto:|\/|\.\/|\.\.\/|assets\/|#[0-9a-fA-F]{3,8}$)/.test(s)) return true;
  if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(s)) return true;
  if (/^(?:<!doctype|<meta|<link|<style|<script)/i.test(s)) return true;
  if (/^(?:translate|rotate|scale|calc|var|rgba?|hsla?|linear-gradient)\(/i.test(s)) return true;
  if (/^[A-Za-z0-9_-]+(?:\s+[A-Za-z0-9_-]+)*$/.test(s) && s.includes('--')) return true;
  return false;
}

function scanTemplateSource(rel, content, lineOffset = 0) {
  const findings = [];
  // Blank out comments, script, style, svg, pre while preserving newlines for accurate line numbers
  const preserveNewlines = (m) => m.replace(/[^\n]/g, ' ');
  const cleaned = content
    .replace(/<!--[\s\S]*?-->/g, preserveNewlines)
    .replace(/<script\b[\s\S]*?<\/script>/gi, preserveNewlines)
    .replace(/<style\b[\s\S]*?<\/style>/gi, preserveNewlines)
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, preserveNewlines)
    .replace(/<pre\b[\s\S]*?<\/pre>/gi, preserveNewlines)
    .replace(/\{\{[\s\S]*?\}\}/g, preserveNewlines);

  const attrRx = /(?<![\[.])\b(aria-label|title|placeholder|alt|tooltip|data-tooltip|hlmTooltip|tsTooltip|heading|subtext|actionLabel|emptyText|emptyHeading|emptySubtext|emptyActionLabel|eyebrow|subtitle|description|badge|buttonLabel)\s*=\s*"([^"]*)"/g;
  for (const m of cleaned.matchAll(attrRx)) {
    const val = m[2].replace(/\s+/g, ' ').trim();
    if (!isKeyOrNonUserText(val)) {
      findings.push({
        file: rel,
        line: lineOffset + getLineNumber(cleaned, m.index),
        string: val,
        type: `html-attr:${m[1]}`,
      });
    }
  }

  // Strip tags while preserving newline positions
  const noTags = cleaned.replace(/<\/?[a-zA-Z@!][a-zA-Z0-9-]*\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g, preserveNewlines);
  const lines = noTags.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
      .replace(/^\s*@?(?:if|else|for|switch|case|default|empty)\b[^\n{]*\{?\s*/g, '')
      .replace(/[{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw || raw.startsWith(';') || raw.startsWith(')')) continue;
    // Ignore @for/@switch/@let expressions or Angular structural syntax fragments
    if (/^(?:track\s+|let\s+|of\s+|;|\|\s*async)/.test(raw)) continue;
    if (/^(?:<!doctype|<\/?html|<\/?head|<\/?body)/i.test(raw)) continue;
    if (!isKeyOrNonUserText(raw)) {
      findings.push({
        file: rel,
        line: lineOffset + i + 1,
        string: raw.slice(0, 140),
        type: 'html-text',
      });
    }
  }
  return findings;
}

function extractInlineTemplatesWithLines(tsSource) {
  const results = [];
  const rx = /template\s*:\s*`([\s\S]*?)`\s*(?=,|\n\s*(?:styles|styleUrls|changeDetection|host|encapsulation|imports|providers))/g;
  for (const m of tsSource.matchAll(rx)) {
    const startLine = getLineNumber(tsSource, m.index);
    results.push({ template: m[1], lineOffset: startLine - 1 });
  }
  return results;
}

function scanTsSource(rel, content) {
  const findings = [];
  const preserveNewlines = (m) => m.replace(/[^\n]/g, ' ');
  const codeOnly = content
    .replace(/\/\*[\s\S]*?\*\//g, preserveNewlines)
    .replace(/^\s*\/\/.*$/gm, preserveNewlines)
    .replace(/styles\s*:\s*\[[\s\S]*?`[\s\S]*?`\s*\]/g, preserveNewlines)
    .replace(/template\s*:\s*`([\s\S]*?)`\s*(?=,|\n\s*(?:styles|styleUrls|changeDetection|host|encapsulation|imports|providers))/g, preserveNewlines);

  const uiPropNames = new Set([
    'label', 'title', 'h1', 'metaDescription', 'subtitle', 'description', 'desc', 'sublabel',
    'heading', 'headline', 'placeholder', 'tooltip', 'message', 'errorMessage', 'emptyMessage',
    'confirmText', 'cancelText', 'shortDescription', 'hubDescription', 'about', 'question', 'answer',
    'summaryText', 'reason', 'recommendation', 'actionLabel', 'structureHelperText', 'category',
    'emptyText', 'dropOverlayTitle', 'dropOverlaySubtitle', 'emptyTitle', 'emptySubtitle',
  ]);
  const propRx = new RegExp(`\\b(${[...uiPropNames].join('|')})\\s*:\\s*(['"\`])((?:\\\\.|(?!\\1)[^\\n])+)\\1`, 'g');
  for (const m of codeOnly.matchAll(propRx)) {
    const prop = m[1];
    const val = m[3].trim();
    if (prop === 'category' && /^[a-z0-9-]+$/.test(val)) continue;
    if (prop === 'label' && /^(?:[a-z]+|[A-Z0-9-]+)$/.test(val) && GLOSSARY_EXACT.has(val)) continue;
    if (isKeyOrNonUserText(val)) continue;
    if (/\$\{/.test(val) && !/[A-Za-z]{3,}/.test(val.replace(/\$\{[^}]+\}/g, ''))) continue;
    findings.push({
      file: rel,
      line: getLineNumber(codeOnly, m.index),
      string: val.slice(0, 140),
      type: `ts-prop:${prop}`,
    });
  }

  const inputRx = /\binput(?:<[^>]+>)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\n])+)\1\s*\)/g;
  for (const m of codeOnly.matchAll(inputRx)) {
    const val = m[2].trim();
    if (isKeyOrNonUserText(val)) continue;
    if (/^(?:left|right|top|bottom|center|default|outline|ghost|sm|md|lg|dark|light|select|add|horizontal|vertical|auto|none|solid|neutral|accent|tree|json|format|all|portrait|landscape)$/i.test(val)) continue;
    findings.push({
      file: rel,
      line: getLineNumber(codeOnly, m.index),
      string: val.slice(0, 140),
      type: 'ts-input-default',
    });
  }

  const toastRx = /\b(?:showToast|toast\.(?:success|error|info|warning)|snackBar\.open|matSnackBar\.open|setError|uploadError\.set|throw\s+new\s+Error)\(\s*(?:['"`](?:success|error|info|warning)['"`]\s*,\s*)?(['"`])((?:\\.|(?!\1)[^\n])+)\1/g;
  for (const m of codeOnly.matchAll(toastRx)) {
    const val = m[2].trim();
    if (isKeyOrNonUserText(val)) continue;
    findings.push({
      file: rel,
      line: getLineNumber(codeOnly, m.index),
      string: val.slice(0, 140),
      type: 'ts-toast-or-error',
    });
  }

  // Returned display literals in helper methods (e.g. `return 'Any ASCII text · Max 80';`, `return 'Not tested';`)
  const retRx = /^\s*(?:case\s+[^:]+:\s*|default:\s*)?return\s+(['"`])((?:\\.|(?!\1)[^\n])+)\1\s*;/gm;
  for (const m of codeOnly.matchAll(retRx)) {
    const val = m[2].trim();
    if (isKeyOrNonUserText(val)) continue;
    if (!/\s/.test(val) && /^[a-z0-9_.-]+$/.test(val)) continue;
    if (/^[A-Z][a-z]+(?:\s+[A-Za-z0-9]+)*$/.test(val) || /\s/.test(val)) {
      findings.push({
        file: rel,
        line: getLineNumber(codeOnly, m.index),
        string: val.slice(0, 140),
        type: 'ts-return-label',
      });
    }
  }

  return findings;
}

function checkBootstrapStatus(appName, rootDir, isPortal = false) {
  const candidates = isPortal
    ? [path.join(CLIENT_DIR, 'src', 'main.ts'), path.join(rootDir, 'app.config.ts')]
    : [path.join(rootDir, 'src', 'main.ts'), path.join(rootDir, 'src', 'app', 'app.config.ts')];
  const existing = candidates.filter((p) => fs.existsSync(p));
  let registersSharedProvider = false;
  let loadsSavedLanguageBeforeRender = false;
  let viaPortalHost = false;

  for (const p of existing) {
    const txt = fs.readFileSync(p, 'utf8');
    if (/provideAckletI18n\s*\(/.test(txt)) {
      registersSharedProvider = true;
      loadsSavedLanguageBeforeRender = true;
    }
  }
  if (!existing.length) {
    const mainTxt = fs.readFileSync(path.join(CLIENT_DIR, 'src', 'main.ts'), 'utf8');
    if (mainTxt.includes(appName)) {
      registersSharedProvider = true;
      loadsSavedLanguageBeforeRender = true;
      viaPortalHost = true;
    }
  }

  const scanDir = isPortal ? rootDir : path.join(rootDir, 'src');
  const tsFiles = walkFiles(scanDir, (_f, n) => n.endsWith('.ts') && !n.endsWith('.spec.ts'));
  const hasPerAppLangLogic = tsFiles.some((f) => {
    const txt = fs.readFileSync(f, 'utf8');
    return (
      /localStorage\.(?:getItem|setItem)\(\s*['"](?!acklet-lang|acklet\.tool\.locale\.v1)[^'"]*(?:lang|locale)/i.test(txt) ||
      /\bclass\s+(?!LanguageService\b|ToolI18nService\b)\w*(?:Lang|Locale|I18n)Service\b/.test(txt)
    );
  });

  return {
    bootstrapFiles: existing.map((p) => path.relative(REPO_ROOT, p).replace(/\\/g, '/')),
    registersSharedProvider,
    loadsSavedLanguageBeforeRender,
    usesSharedLanguageService: !hasPerAppLangLogic,
    viaPortalHost,
  };
}

function measureTarget(name, kind, targetDir, isPortal = false) {
  const srcDir = isPortal ? targetDir : path.join(targetDir, 'src');
  const bootstrap = checkBootstrapStatus(name, targetDir, isPortal);
  const files = walkFiles(srcDir, (full, fileName) => {
    if (fileName.endsWith('.spec.ts') || fileName.endsWith('.d.ts')) return false;
    if (isPortal && full.includes(`${path.sep}app${path.sep}tools${path.sep}`)) return false;
    // Skip service/model pure-non-UI files? No, scan all .html and .ts except *i18n*.ts dictionaries
    if (fileName === 'en.ts' || fileName === 'languages.config.ts') return false;
    return fileName.endsWith('.html') || fileName.endsWith('.ts');
  });

  const items = [];
  const perFileCounts = {};
  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    let fileFindings = [];
    if (file.endsWith('.html')) {
      fileFindings = scanTemplateSource(rel, content, 0);
    } else if (file.endsWith('.ts')) {
      for (const { template, lineOffset } of extractInlineTemplatesWithLines(content)) {
        fileFindings.push(...scanTemplateSource(rel, template, lineOffset));
      }
      fileFindings.push(...scanTsSource(rel, content));
    }
    if (fileFindings.length > 0) {
      perFileCounts[rel] = fileFindings.length;
      for (const f of fileFindings) {
        items.push({ app: name, ...f });
      }
    }
  }

  return {
    name,
    kind,
    path: path.relative(REPO_ROOT, srcDir).replace(/\\/g, '/'),
    ...bootstrap,
    totalFindings: items.length,
    filesWithFindings: Object.keys(perFileCounts).length,
    perFileCounts,
    items,
  };
}

export function runCoverage() {
  const appsDir = path.join(CLIENT_DIR, 'apps');
  const appNames = fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

  const apps = appNames.map((name) =>
    measureTarget(name, name === 'tools-hub' ? 'hub' : 'tool-app', path.join(appsDir, name), false)
  );
  apps.push(measureTarget('acklet-portal', 'portal', path.join(CLIENT_DIR, 'src', 'app'), true));

  const pkgDir = path.join(CLIENT_DIR, 'packages');
  const pkgNames = fs
    .readdirSync(pkgDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const packages = pkgNames.map((name) =>
    measureTarget(name, 'package', path.join(pkgDir, name), false)
  );

  const allItems = [...apps.flatMap((a) => a.items), ...packages.flatMap((p) => p.items)];
  const byType = {};
  for (const item of allItems) {
    byType[item.type] = (byType[item.type] || 0) + 1;
  }

  const report = {
    generatedAt: new Date().toISOString(),
    summary: {
      appsCount: apps.length,
      packagesCount: packages.length,
      totalFindings: allItems.length,
      byType,
    },
    apps: apps.map(({ items: _omit, ...rest }) => rest),
    packages: packages.map(({ items: _omit, ...rest }) => rest),
    items: allItems,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = runCoverage();
  console.log(
    `[i18n-coverage] Measured ${report.summary.appsCount} apps + ${report.summary.packagesCount} packages -> docs/i18n-coverage.json`
  );
  console.log(`  Total findings with file+line+string+type: ${report.summary.totalFindings}`);
  console.log(`  Breakdown by type:`, report.summary.byType);
}
