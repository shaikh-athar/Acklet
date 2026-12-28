#!/usr/bin/env node
/**
 * scripts/check-template-i18n.mjs
 * CI guard that fails whenever new hardcoded user-visible strings or unlocalized
 * attributes (aria-label, title, placeholder, alt) appear in Angular templates.
 *
 * Legacy files awaiting Phase 2 migration are tracked by exact count in
 * scripts/i18n-template-baseline.json so any increase (> baseline) or any
 * hardcoded template string in new/migrated files (> 0) fails CI immediately.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(REPO_ROOT, 'client');
const BASELINE_PATH = path.join(__dirname, 'i18n-template-baseline.json');

const SCAN_ROOTS = [
  path.join(CLIENT_DIR, 'apps'),
  path.join(CLIENT_DIR, 'packages'),
  path.join(CLIENT_DIR, 'src'),
];

const IGNORED_DIRS = new Set(['node_modules', 'dist', '.angular', 'codecs', 'i18n', 'i18n-drafts']);

function walkTemplateSources(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walkTemplateSources(full, out);
      }
    } else if (
      (entry.name.endsWith('.html') || entry.name.endsWith('.ts')) &&
      !entry.name.endsWith('.spec.ts') &&
      entry.name !== 'index.html'
    ) {
      out.push(full);
    }
  }
  return out;
}

export function stripBalancedControlFlow(input) {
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

export function extractInlineTemplates(tsSource) {
  const templates = [];
  const rx =
    /template\s*:\s*`([\s\S]*?)`\s*(?:,|\n\s*(?:styles|styleUrls|changeDetection|host|encapsulation|imports|providers))/g;
  for (const m of tsSource.matchAll(rx)) {
    templates.push(m[1]);
  }
  return templates;
}

export function findHardcodedTemplateStrings(tpl) {
  const findings = [];
  const cleaned = stripBalancedControlFlow(
    tpl
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/\{\{[\s\S]*?\}\}/g, ' ')
  ).replace(/\}/g, ' ');

  const attrRx = /(?<![\[.])\b(aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/g;
  for (const m of cleaned.matchAll(attrRx)) {
    const val = m[2].trim();
    if (/[A-Za-z]{2,}/.test(val)) {
      findings.push({ kind: 'attr', sample: `${m[1]}="${val.slice(0, 60)}"` });
    }
  }

  const textOnly = cleaned.replace(/<\/?[a-zA-Z@][a-zA-Z0-9-]*\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g, '\n');
  for (const rawLine of textOnly.split('\n')) {
    const line = rawLine
      .replace(/&[a-zA-Z0-9#]+;/g, ' ')
      .replace(/[×•·—–\-+%/:().,0-9\[\]{}<>|~!?@#$%^&*_=`"'\\]/g, ' ')
      .trim();
    if (!line) continue;
    if (/[A-Za-z]{2,}/.test(line)) {
      findings.push({ kind: 'text', sample: rawLine.trim().slice(0, 60) });
    }
  }

  return findings;
}

export function scanTemplateHardcodedCounts(roots = SCAN_ROOTS) {
  const counts = {};
  const samples = {};

  for (const root of roots) {
    for (const filePath of walkTemplateSources(root)) {
      const content = fs.readFileSync(filePath, 'utf8');
      const templates = filePath.endsWith('.html') ? [content] : extractInlineTemplates(content);
      const findings = [];
      for (const tpl of templates) {
        findings.push(...findHardcodedTemplateStrings(tpl));
      }
      if (findings.length > 0) {
        const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
        counts[rel] = findings.length;
        samples[rel] = findings.slice(0, 5);
      }
    }
  }

  return { counts, samples };
}

export function checkTemplateI18n({
  roots = SCAN_ROOTS,
  baselinePath = BASELINE_PATH,
} = {}) {
  const { counts, samples } = scanTemplateHardcodedCounts(roots);
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
    : {};

  const violations = [];
  for (const [rel, count] of Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))) {
    const allowed = Number(baseline[rel] ?? 0);
    if (count > allowed) {
      violations.push({
        file: rel,
        actual: count,
        allowed,
        samples: samples[rel] || [],
      });
    }
  }

  return {
    ok: violations.length === 0,
    filesWithFindings: Object.keys(counts).length,
    totalFindings: Object.values(counts).reduce((a, b) => a + b, 0),
    violations,
    counts,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--update-baseline')) {
    const { counts } = scanTemplateHardcodedCounts();
    const sorted = Object.fromEntries(
      Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))
    );
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
    console.log(
      `[check-i18n-templates] Updated baseline (${Object.keys(sorted).length} files, ${Object.values(sorted).reduce((a, b) => a + b, 0)} entries).`
    );
    process.exit(0);
  }

  const result = checkTemplateI18n();
  console.log(
    `[check-i18n-templates] Scanned templates (${result.filesWithFindings} legacy baseline files, ${result.totalFindings} baseline entries).`
  );

  if (!result.ok) {
    for (const v of result.violations) {
      console.error(
        `  ✖ ERROR: ${v.file} has ${v.actual} hardcoded template string(s) (max allowed: ${v.allowed}):`
      );
      for (const s of v.samples) {
        console.error(`      - [${s.kind}] ${s.sample}`);
      }
    }
    console.error('\n❌ New hardcoded template strings detected. Extract them to i18n keys.');
    process.exit(1);
  }

  console.log('✅ No new hardcoded template strings detected.');
}
