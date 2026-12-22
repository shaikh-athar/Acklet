#!/usr/bin/env node
/**
 * scripts/check-i18n.mjs
 * Translator & CI verification script for Acklet runtime i18n dictionaries.
 *
 * Rules enforced:
 *  1. Fails if any configured locale file is missing a key present in en.json.
 *  2. Fails if any locale has a key that does not exist in en.json (or extra JSON files).
 *  3. Fails if {{placeholder}} sets differ between en.json and any locale for the same key.
 *  4. Warns about keys in en.json that appear unused in client TypeScript/HTML source code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_I18N_DIR = path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n');
const DEFAULT_CONFIG_PATH = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src', 'i18n', 'languages.config.ts');
const DEFAULT_CLIENT_DIR = path.join(REPO_ROOT, 'client');

export function flattenKeys(obj, prefix = '', options = {}) {
  const { includeArrayIndices = true } = options;
  const out = {};
  if (!obj || typeof obj !== 'object') return out;

  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      if (includeArrayIndices) {
        if (v.length === 0) {
          out[key] = '[]';
        } else {
          v.forEach((item, idx) => {
            if (item && typeof item === 'object') {
              Object.assign(out, flattenKeys(item, `${key}[${idx}]`, options));
            } else {
              out[`${key}[${idx}]`] = item;
            }
          });
        }
      } else {
        out[key] = v;
      }
    } else if (v && typeof v === 'object') {
      Object.assign(out, flattenKeys(v, key, options));
    } else {
      out[key] = v;
    }
  }
  return out;
}

export function extractPlaceholders(value) {
  const matches = String(value ?? '').matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  return Array.from(new Set([...matches].map((m) => m[1]))).sort();
}

export function extractConfiguredLocales(configPath = DEFAULT_CONFIG_PATH) {
  const src = fs.readFileSync(configPath, 'utf8');
  const entries = [];
  const blockMatch = src.match(/SUPPORTED_LANGUAGES[^=]*=\s*\[([\s\S]*?)\];/);
  const target = blockMatch ? blockMatch[1] : src;
  for (const m of target.matchAll(/\{\s*code:\s*'([^']+)'[^}]*approved:\s*(true|false)/g)) {
    entries.push({ code: m[1], approved: m[2] === 'true' });
  }
  return entries;
}

export function analyzeI18nLocales(enDict, localeDicts, configuredEntries = null) {
  const errors = [];
  const enFlat = flattenKeys(enDict, '', { includeArrayIndices: true });
  const enKeys = Object.keys(enFlat).sort();
  const enKeySet = new Set(enKeys);

  const configuredCodes = Array.isArray(configuredEntries)
    ? configuredEntries.map((e) => (typeof e === 'string' ? e : e.code))
    : null;

  if (Array.isArray(configuredEntries)) {
    for (const entry of configuredEntries) {
      const code = typeof entry === 'string' ? entry : entry.code;
      const isApproved = typeof entry === 'object' ? entry.approved === true : true;
      if (isApproved && !(code in localeDicts)) {
        errors.push(`[${code}] Missing approved translation JSON file "${code}.json" declared in languages.config.ts`);
      }
    }
    for (const code of Object.keys(localeDicts)) {
      if (!configuredCodes.includes(code)) {
        errors.push(`[${code}] Unregistered locale file "${code}.json" is not listed in languages.config.ts`);
      }
    }
  }

  for (const [code, dict] of Object.entries(localeDicts)) {
    if (code === 'en') continue;
    if (!dict || typeof dict !== 'object') {
      errors.push(`[${code}] Invalid JSON object`);
      continue;
    }

    const flat = flattenKeys(dict, '', { includeArrayIndices: true });
    const localeKeys = Object.keys(flat).sort();
    const localeKeySet = new Set(localeKeys);

    const missing = enKeys.filter((k) => !localeKeySet.has(k));
    if (missing.length > 0) {
      errors.push(`[${code}] Missing ${missing.length} key(s) present in en.json: ${missing.slice(0, 10).join(', ')}${missing.length > 10 ? ' ...' : ''}`);
    }

    const extra = localeKeys.filter((k) => !enKeySet.has(k));
    if (extra.length > 0) {
      errors.push(`[${code}] Extra ${extra.length} key(s) not in en.json: ${extra.slice(0, 10).join(', ')}${extra.length > 10 ? ' ...' : ''}`);
    }

    for (const key of enKeys) {
      if (!localeKeySet.has(key)) continue;
      const enParams = extractPlaceholders(enFlat[key]);
      const localeParams = extractPlaceholders(flat[key]);
      if (JSON.stringify(enParams) !== JSON.stringify(localeParams)) {
        errors.push(
          `[${code}] Placeholder mismatch for "${key}": expected [${enParams.map((p) => `{{${p}}}`).join(', ')}], got [${localeParams.map((p) => `{{${p}}}`).join(', ')}]`
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    totalKeys: enKeys.length,
    errors,
  };
}

function walkSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.angular', 'assets'].includes(entry.name)) continue;
      results.push(...walkSourceFiles(full));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.html')) &&
      !entry.name.endsWith('.spec.ts') &&
      !full.endsWith(path.join('i18n', 'en.ts'))
    ) {
      results.push(full);
    }
  }
  return results;
}

export function findUnusedEnKeys(enDict, clientDir = DEFAULT_CLIENT_DIR) {
  const topFlat = flattenKeys(enDict, '', { includeArrayIndices: false });
  const allKeys = Object.keys(topFlat).sort();
  const files = walkSourceFiles(clientDir);
  const corpus = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  // Collect plural prefixes passed to i18n.plural(count, 'prefix') or plural/pluralWord/tPlural/tcPlural helpers
  const argPattern = '(?:[^,;)]|\\([^)]*\\))+';
  const pluralPrefixes = new Set();
  for (const m of corpus.matchAll(new RegExp(`(?:\\.|\\b)tcPlural\\(${argPattern},\\s*${argPattern},\\s*['"]([^'"]+)['"]`, 'g'))) {
    pluralPrefixes.add(m[1]);
  }
  for (const m of corpus.matchAll(new RegExp(`(?:\\.|\\b)(?:plural|pluralWord|tPlural)\\(${argPattern},\\s*['"]([^'"]+)['"]`, 'g'))) {
    pluralPrefixes.add(m[1]);
  }

  // Collect dynamic prefix templates like `shell.feedback.${var}`
  const dynamicPrefixes = new Set();
  for (const m of corpus.matchAll(/`([a-zA-Z0-9_.-]+\.)\$\{/g)) {
    dynamicPrefixes.add(m[1]);
  }

  const unused = [];
  for (const key of allKeys) {
    if (corpus.includes(key)) continue;

    // Match plural suffixes (_zero, _one, _two, _few, _many, _other)
    const pluralMatch = key.match(/^(.+)_(zero|one|two|few|many|other)$/);
    if (pluralMatch && pluralPrefixes.has(pluralMatch[1])) continue;

    // Match dynamic key prefixes
    let matchedDynamic = false;
    for (const prefix of dynamicPrefixes) {
      if (key.startsWith(prefix)) {
        matchedDynamic = true;
        break;
      }
    }
    if (matchedDynamic) continue;

    unused.push(key);
  }
  return unused;
}

export function runI18nCheck({
  i18nDir = DEFAULT_I18N_DIR,
  configPath = DEFAULT_CONFIG_PATH,
  clientDir = DEFAULT_CLIENT_DIR,
  strictUnused = false,
  strictDrafts = false,
} = {}) {
  const enPath = path.join(i18nDir, 'en.json');
  if (!fs.existsSync(enPath)) {
    return {
      ok: false,
      totalKeys: 0,
      localeCount: 0,
      errors: [`Missing canonical source of truth file: ${enPath}`],
      warnings: [],
    };
  }

  const enDict = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  const configuredEntries = fs.existsSync(configPath) ? extractConfiguredLocales(configPath) : null;
  const approvedMap = new Map((configuredEntries || []).map((e) => [e.code, e.approved]));
  const localeDicts = {};
  const warnings = [];

  for (const file of fs.readdirSync(i18nDir).sort()) {
    if (!file.endsWith('.json')) continue;
    const code = file.replace(/\.json$/, '');
    try {
      localeDicts[code] = JSON.parse(fs.readFileSync(path.join(i18nDir, file), 'utf8'));
    } catch (err) {
      localeDicts[code] = null;
    }
  }

  const draftDir = path.join(i18nDir, 'draft');
  const rootDraftDir = path.join(REPO_ROOT, 'locales', 'draft');
  for (const dir of [rootDraftDir, draftDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith('.json') || file === 'status.json') continue;
      const code = file.replace(/\.json$/, '');
      if (approvedMap.get(code) === true) continue;
      try {
        localeDicts[code] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      } catch (err) {
        localeDicts[code] = null;
      }
    }
  }

  if (configuredEntries) {
    for (const { code, approved } of configuredEntries) {
      if (!approved && code !== 'en' && !(code in localeDicts)) {
        const msg = `[${code}] Draft locale not yet generated in locales/draft/${code}.json`;
        if (strictDrafts) errors?.push?.(msg);
        warnings.push(msg);
      }
    }
  }

  const parity = analyzeI18nLocales(enDict, localeDicts, configuredEntries);
  const approvedSet = new Set(
    (configuredEntries || []).filter((e) => e.approved || e.code === 'en').map((e) => e.code)
  );
  const finalErrors = [];
  for (const err of parity.errors) {
    const codeMatch = err.match(/^\[([^\]]+)\]/);
    const code = codeMatch?.[1];
    if (!strictDrafts && code && !approvedSet.has(code)) {
      warnings.push(`[draft] ${err}`);
    } else {
      finalErrors.push(err);
    }
  }
  if (strictDrafts && configuredEntries) {
    const missingDrafts = configuredEntries
      .filter((e) => !e.approved && e.code !== 'en' && !(e.code in localeDicts))
      .map((e) => `[${e.code}] Missing draft translation file locales/draft/${e.code}.json`);
    finalErrors.push(...missingDrafts);
  }
  if (fs.existsSync(rootDraftDir) && configuredEntries) {
    const presentDraftEntries = configuredEntries.filter(
      (e) => e.code === 'en' || (!e.approved && fs.existsSync(path.join(rootDraftDir, `${e.code}.json`)))
    );
    const rootDraftDicts = { en: enDict };
    for (const { code } of presentDraftEntries) {
      if (code === 'en') continue;
      const p = path.join(rootDraftDir, `${code}.json`);
      try {
        rootDraftDicts[code] = JSON.parse(fs.readFileSync(p, 'utf8'));
      } catch {
        rootDraftDicts[code] = null;
      }
    }
    const rootParity = analyzeI18nLocales(enDict, rootDraftDicts, presentDraftEntries);
    for (const err of rootParity.errors) {
      if (strictDrafts) {
        finalErrors.push(`[locales/draft] ${err}`);
      } else {
        warnings.push(`[locales/draft] ${err}`);
      }
    }
  }
  const unused = findUnusedEnKeys(enDict, clientDir);
  for (const k of unused) warnings.push(`Unused key in en.json: "${k}"`);
  const errors = [...finalErrors];
  if (strictUnused && unused.length > 0) {
    errors.push(...unused.map((k) => `Unused key in en.json: "${k}"`));
  }

  return {
    ok: errors.length === 0,
    totalKeys: parity.totalKeys,
    localeCount: Object.keys(localeDicts).length,
    errors,
    warnings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const strictUnused = process.argv.includes('--strict-unused');
  const warnOnly = process.argv.includes('--warn-only');
  const result = runI18nCheck({ strictUnused });

  console.log(
    `[check-i18n] Checked ${result.localeCount} locale files against en.json (${result.totalKeys} leaf keys).`
  );

  for (const warn of result.warnings) {
    console.warn(`  ⚠ WARN: ${warn}`);
  }

  if (!result.ok) {
    for (const err of result.errors) {
      if (warnOnly) {
        console.warn(`  ⚠ WARN: ${err}`);
      } else {
        console.error(`  ✖ ERROR: ${err}`);
      }
    }
    if (warnOnly) {
      console.warn(`\n⚠ i18n check logged ${result.errors.length} warning(s) (--warn-only; build continues).`);
      process.exit(0);
    }
    console.error(`\n❌ i18n check failed with ${result.errors.length} error(s).`);
    process.exit(1);
  }

  if (result.warnings.length > 0) {
    console.log(`⚠️  i18n parity passed with ${result.warnings.length} unused-key warning(s).`);
  } else {
    console.log('✅ i18n check passed: 100% key parity, placeholders match, and 0 unused keys.');
  }
}
