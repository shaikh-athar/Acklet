import fs from 'node:fs';
import path from 'node:path';
import { test, expect, Page } from '../client/node_modules/@playwright/test/index.js';

const ts = require('../client/node_modules/typescript');
const REPO_ROOT = path.resolve(__dirname, '..');

function loadReadyOperations() {
  const sharedDir = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src');
  const toolsSource = fs.readFileSync(path.join(sharedDir, 'tools.config.ts'), 'utf8');
  const opsSource = fs.readFileSync(path.join(sharedDir, 'operations.config.ts'), 'utf8');
  const loadArrayFromTs = (source: string, exportName: string): any[] => {
    const sf = ts.createSourceFile('file.ts', source, ts.ScriptTarget.ES2022, true);
    let arr: any[] | null = null;
    ts.forEachChild(sf, (node: any) => {
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === exportName && decl.initializer) {
            const raw = source.slice(decl.initializer.pos, decl.initializer.end);
            const transpiled = ts.transpileModule(`export default ${raw};`, {
              compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
            });
            const mod: { exports: { default?: any } } = { exports: {} };
            new Function('exports', 'module', transpiled.outputText)(mod.exports, mod);
            arr = mod.exports.default;
          }
        }
      }
    });
    return arr || [];
  };
  const toolsConfig = loadArrayFromTs(toolsSource, 'TOOLS_CONFIG');
  const opsConfig = loadArrayFromTs(opsSource, 'OPERATIONS_CONFIG');
  const activeSlugs = new Set(toolsConfig.map((t: any) => t.slug));
  const readyOperations = opsConfig.filter((op: any) => op.status === 'ready' && activeSlugs.has(op.toolSlug));
  return { toolsConfig, opsConfig, readyOperations };
}

const EN_JSON_PATH = path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', 'en.json');
const LANG_CONFIG_PATH = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src', 'i18n', 'languages.config.ts');
const GLOSSARY_PATH = path.join(REPO_ROOT, 'docs', 'glossary.md');
const REPORT_PATH = path.join(REPO_ROOT, 'docs', 'i18n-complete-report.json');
const REPORTS_DIR = path.join(REPO_ROOT, 'docs', 'i18n-reports');
const SWEEP_MODE = (process.env.SWEEP_MODE || 'full').trim().toLowerCase() === 'fast' ? 'fast' : 'full';
const INCLUDE_UNAPPROVED = process.env.SWEEP_INCLUDE_UNAPPROVED === '1';

const SWEEP_PORT = process.env.SWEEP_PORT || '4210';
const TOOLS_ORIGIN = process.env.E2E_TOOLS_BASE_URL || `http://tools.localhost:${SWEEP_PORT}`;
const PORTAL_ORIGIN = process.env.E2E_PORTAL_BASE_URL || `http://localhost:${SWEEP_PORT}`;

const EXPECTED_FONT_PATTERNS: Record<string, RegExp> = {
  latin: /Scoutie Sans|Instrument Sans|sans-serif|-apple-system|BlinkMacSystemFont|Segoe UI/i,
  devanagari: /Noto Sans Devanagari|Kohinoor Devanagari|Devanagari Sangam MN|Nirmala UI/i,
  arabic: /Noto Sans Arabic|Geeza Pro|Noto Naskh Arabic|SF Arabic|Tahoma/i,
  cyrillic: /Noto Sans|Segoe UI.*Roboto/i,
  greek: /Noto Sans|Segoe UI.*Roboto/i,
  'cjk-jp': /Hiragino Sans|Hiragino Kaku Gothic ProN|Yu Gothic|Meiryo|Noto Sans JP/i,
  'cjk-kr': /Apple SD Gothic Neo|Malgun Gothic|Nanum Gothic|Noto Sans KR/i,
  'cjk-sc': /PingFang SC|Hiragino Sans GB|Microsoft YaHei|Noto Sans SC|蘋方-簡/i,
  'cjk-tc': /PingFang TC|Hiragino Sans CNS|Microsoft JhengHei|Noto Sans TC|蘋方-繁/i,
  thai: /Thonburi|Sukhumvit Set|Leelawadee UI|Noto Sans Thai|Tahoma/i,
};

const TARGET_SCRIPT_RX: Record<string, RegExp> = {
  devanagari: /[\u0900-\u097F]/,
  arabic: /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/,
  cyrillic: /[\u0400-\u04FF]/,
  greek: /[\u0370-\u03FF\u1F00-\u1FFF]/,
  'cjk-jp': /[\u3040-\u30FF\u4E00-\u9FFF\uFF66-\uFF9F]/,
  'cjk-kr': /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/,
  'cjk-sc': /[\u4E00-\u9FFF\u3400-\u4DBF]/,
  'cjk-tc': /[\u4E00-\u9FFF\u3400-\u4DBF]/,
  thai: /[\u0E00-\u0E7F]/,
};

interface LangEntry {
  code: string;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  intlLocale: string;
  fontStackKey: string;
  approved: boolean;
}

function loadLanguagesRegistry(): LangEntry[] {
  const src = fs.readFileSync(LANG_CONFIG_PATH, 'utf8');
  const blockMatch = src.match(/SUPPORTED_LANGUAGES[^=]*=\s*\[([\s\S]*?)\];/);
  const block = blockMatch ? blockMatch[1] : src;
  const items: LangEntry[] = [];
  for (const m of block.matchAll(/\{\s*code:\s*'([^']+)',\s*name:\s*'([^']+)',\s*nativeName:\s*'([^']+)',\s*dir:\s*'(ltr|rtl)',\s*intlLocale:\s*'([^']+)',\s*fontStackKey:\s*'([^']+)',\s*approved:\s*(true|false)\s*\}/g)) {
    items.push({
      code: m[1],
      name: m[2],
      nativeName: m[3],
      dir: m[4] as 'ltr' | 'rtl',
      intlLocale: m[5],
      fontStackKey: m[6],
      approved: m[7] === 'true',
    });
  }
  return items;
}

function loadGlossarySet(): Set<string> {
  const md = fs.readFileSync(GLOSSARY_PATH, 'utf8');
  const set = new Set<string>();
  for (const line of md.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('- ')) continue;
    const raw = trimmed.slice(2).trim();
    for (const part of raw.split(',')) {
      const tok = part.trim();
      if (tok) set.add(tok.toLowerCase());
    }
  }
  for (const lang of loadLanguagesRegistry()) {
    set.add(lang.nativeName.toLowerCase());
    set.add(lang.name.toLowerCase());
    set.add(lang.code.toLowerCase());
  }
  return set;
}

function isIgnorableUnitOrCode(tl: string): boolean {
  if (/^\d+(?:px|ms|mb|kb|gb|s|h|m|k|x)$/i.test(tl)) return true;
  if (/^\d+x\d+$/i.test(tl)) return true;
  if (/^(?:e\.g|v\d+|sha\d+|utf8)$/i.test(tl)) return true;
  return false;
}

function stripGlossaryAndCodes(input: string, multiWordGlossary: string[]): string {
  let out = input
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, ' ')
    .replace(/(?<![A-Za-z0-9])(?:[a-z0-9-]+\.)+(?:com|app|io|org|net|dev|co)(?![A-Za-z0-9])/gi, ' ')
    .replace(/(?:^|\s)[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,}(?=\s|$|[),.;:])/gi, ' ')
    .replace(/\bAS\d{3,}\b/g, ' ')
    .replace(/(?<![A-Za-z0-9])#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?(?![A-Za-z0-9])/g, ' ')
    .replace(/(?<![A-Za-z0-9])(?=[A-Fa-f0-9]{6}(?:[A-Fa-f0-9]{2})?(?![A-Za-z0-9]))[A-Fa-f0-9]*[0-9][A-Fa-f0-9]*(?![A-Za-z0-9])/g, ' ')
    .replace(/(?:^|\s)[A-Z]{2,}(?:-[A-Z0-9]{2,})+(?=\s|$|[),.;:])/g, ' ')
    .replace(/\bUTC[+-]\d+(?::\d+)?\b/gi, 'UTC');

  for (const phrase of multiWordGlossary) {
    if (out.toLowerCase().includes(phrase)) {
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=[^\\p{L}\\p{N}]|$)`, 'giu'), '$1 ');
    }
  }
  return out;
}

function extractUnicodeTokens(cleaned: string): string[] {
  return cleaned
    .split(/[^\p{L}\p{N}+_-]+/u)
    .map((t) => t.replace(/^[-+_]+|[-+_]+$/g, ''))
    .filter((t) => /\p{L}/u.test(t));
}

interface PhraseMatcher {
  phrase: string;
  phraseLower: string;
  rx: RegExp;
}

interface TemplateMatcher {
  anchor: string;
  rx: RegExp;
}

function buildEnglishValueLookup(enObj: any, glossary: Set<string>, multiWordGlossary: string[]) {
  const normalizedMap = new Map<string, string>();
  const phraseIndex = new Map<string, PhraseMatcher[]>();
  const seenPhrases = new Set<string>();

  function walk(node: any) {
    if (typeof node === 'string') {
      const clean = node.replace(/\s+/g, ' ').trim();
      if (clean.length >= 2 && /[A-Za-z]{2,}/.test(clean) && !clean.includes('{{')) {
        const low = clean.toLowerCase();
        normalizedMap.set(low, clean);
        const stripped = stripGlossaryAndCodes(clean, multiWordGlossary);
        const allWords = extractUnicodeTokens(stripped);
        const nonGlossaryWords = allWords.filter((t) => {
          const tl = t.toLowerCase();
          return !glossary.has(tl) && !isIgnorableUnitOrCode(tl) && t.length >= 2;
        });
        if (nonGlossaryWords.length >= 3 && clean.length >= 15 && !seenPhrases.has(low)) {
          seenPhrases.add(low);
          const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const keyToken = allWords[0]?.toLowerCase() || '';
          if (keyToken) {
            const list = phraseIndex.get(keyToken) || [];
            list.push({
              phrase: clean,
              phraseLower: low,
              rx: new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu'),
            });
            phraseIndex.set(keyToken, list);
          }
        }
      }
    } else if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node && typeof node === 'object') {
      Object.values(node).forEach(walk);
    }
  }
  walk(enObj);
  return { normalizedMap, phraseIndex };
}

function buildUntranslatedTemplateRegexes(
  enObj: any,
  langObj: any,
  glossary: Set<string>,
  multiWordGlossary: string[]
): TemplateMatcher[] {
  const matchers: TemplateMatcher[] = [];
  function walk(eNode: any, lNode: any) {
    if (typeof eNode === 'string') {
      if (!eNode.includes('{{')) return;
      const cleanEn = eNode.replace(/\s+/g, ' ').trim();
      const cleanLang = typeof lNode === 'string' ? lNode.replace(/\s+/g, ' ').trim() : '';
      if (cleanLang && cleanLang.toLowerCase() !== cleanEn.toLowerCase()) return;

      const withoutVars = cleanEn.replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, ' ').replace(/\s+/g, ' ').trim();
      const stripped = stripGlossaryAndCodes(withoutVars, multiWordGlossary);
      const nonGlossaryWords = extractUnicodeTokens(stripped).filter((t) => {
        const tl = t.toLowerCase();
        return !glossary.has(tl) && !isIgnorableUnitOrCode(tl) && t.length >= 2;
      });
      if (nonGlossaryWords.length >= 3 && withoutVars.length >= 12) {
        const rawParts = cleanEn.split(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g);
        const longestAnchor = rawParts.reduce((best, p) => (p.trim().length > best.length ? p.trim().toLowerCase() : best), '');
        const parts = rawParts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        matchers.push({
          anchor: longestAnchor,
          rx: new RegExp(`^${parts.join('.+?')}$`, 'i'),
        });
      }
    } else if (Array.isArray(eNode)) {
      eNode.forEach((item, i) => walk(item, Array.isArray(lNode) ? lNode[i] : undefined));
    } else if (eNode && typeof eNode === 'object') {
      for (const [k, v] of Object.entries(eNode)) {
        walk(v, lNode && typeof lNode === 'object' ? lNode[k] : undefined);
      }
    }
  }
  walk(enObj, langObj);
  return matchers;
}

function buildAllRoutes() {
  const { toolsConfig, readyOperations } = loadReadyOperations();
  const routes: Array<{ kind: string; origin: string; path: string; label: string }> = [
    { kind: 'hub', origin: TOOLS_ORIGIN, path: '/', label: 'Tools Hub' },
  ];

  for (const tool of toolsConfig) {
    if (tool.status === 'hidden') continue;
    routes.push({ kind: 'tool', origin: TOOLS_ORIGIN, path: tool.route, label: tool.slug });
    for (const sub of tool.subTools || []) {
      routes.push({ kind: 'subtool', origin: TOOLS_ORIGIN, path: sub.route, label: `${tool.slug}/${sub.slug}` });
    }
  }

  for (const op of readyOperations) {
    routes.push({
      kind: 'operation',
      origin: TOOLS_ORIGIN,
      path: `/${op.toolSlug}/${op.operationSlug}`,
      label: `${op.toolSlug}/${op.operationSlug}`,
    });
  }

  for (const p of ['/', '/about', '/contact', '/blog', '/categories', '/tools']) {
    routes.push({ kind: 'portal', origin: PORTAL_ORIGIN, path: p, label: `portal${p}` });
  }
  return routes;
}

const RAW_KEY_PREFIX_RX = /^(?:common|shell|tools|operations|datalens|clipboard|qr-generator|barcode-generator|pdf|tempEmail|timezone|url-shortener|background-remover|watermark-remover|image-compressor|file-converter|image-converter|passport-photo|photo-metadata|audio-trimmer|audio-converter|color-studio|device-studio|portal|hub)\.[a-z0-9_.-]+$/i;

interface AuditFailure {
  language: string;
  route: string;
  element: string;
  text: string;
  result: 'FAIL';
  reason: string;
}

interface RouteRecord {
  language: string;
  route: string;
  elementCount: number;
  failures: number;
  result: 'PASS' | 'FAIL';
}

async function collectDomSnapshot(page: Page) {
  return page.evaluate(() => {
    const htmlLang = document.documentElement.getAttribute('lang') || '';
    const htmlDir = document.documentElement.getAttribute('dir') || '';
    const htmlScript = document.documentElement.getAttribute('data-script') || '';
    const title = document.title || '';
    const bodyFont = getComputedStyle(document.body).fontFamily || '';
    const shellEl = document.querySelector('.ts-root, .hub-page-root, [data-tool], [data-slot="tool-shell"]');
    const shellFont = shellEl ? getComputedStyle(shellEl).fontFamily || '' : '';
    const overflowX = document.documentElement.scrollWidth > window.innerWidth + 2;

    const items: Array<{ kind: string; tag: string; text: string }> = [];
    const skipTags = new Set(['SCRIPT', 'STYLE', 'SVG', 'PRE', 'CODE', 'NOSCRIPT']);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const el = node.parentElement;
      if (!el) continue;
      if (skipTags.has(el.tagName)) continue;
      if (el.closest('svg, pre, code, .font-mono, ts-icon, app-icon, .ts-brand-wordmark, .logo-text-shining, [translate="no"]')) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const text = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (text.length >= 2) {
        items.push({ kind: 'text', tag: el.tagName.toLowerCase(), text });
      }
    }

    const attrNames = ['placeholder', 'title', 'aria-label', 'alt', 'data-tooltip'];
    for (const el of document.querySelectorAll('[placeholder], [title], [aria-label], [alt], [data-tooltip]')) {
      if (el.tagName.toLowerCase().startsWith('i-') || el.closest('[translate="no"]')) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      for (const attr of attrNames) {
        const val = el.getAttribute(attr);
        if (val && val.trim().length >= 2) {
          items.push({ kind: attr, tag: el.tagName.toLowerCase(), text: val.replace(/\s+/g, ' ').trim() });
        }
      }
    }
    return { htmlLang, htmlDir, htmlScript, title, bodyFont, shellFont, overflowX, items };
  });
}

async function exerciseInteractiveStates(
  page: Page,
  r: { kind: string; path: string },
  langCode: string,
  collectedItems: Array<{ kind: string; tag: string; text: string }>,
  overflowErrors: Array<{ element: string; text: string }>
) {
  const routePath = r.path;
  const mergeSnap = async () => {
    const snap = await collectDomSnapshot(page);
    collectedItems.push(...snap.items);
  };

  // Expand <details>, tabs, and safe accordions across hub, portal, tool, and subtool routes
  if (r.kind !== 'operation') {
    const detailsOpened = await page.evaluate(() => {
      const closed = document.querySelectorAll('details:not([open])');
      closed.forEach((d) => {
        (d as HTMLDetailsElement).open = true;
      });
      return closed.length;
    });
    const expandBtns = page.locator('main button[aria-expanded="false"], .ts-faq-trigger[aria-expanded="false"], ts-section button[aria-expanded="false"]');
    const expCount = await expandBtns.count().catch(() => 0);
    let clickedAny = false;
    for (let i = 0; i < Math.min(expCount, 8); i++) {
      const b = expandBtns.nth(i);
      if (await b.isVisible().catch(() => false)) {
        await b.click({ timeout: 1500 }).catch(() => null);
        clickedAny = true;
      }
    }
    if (detailsOpened > 0 || clickedAny) {
      await page.waitForTimeout(120);
      await mergeSnap();
    }
  }

  if (routePath === '/qr' || routePath === '/qr-generator') {
    const tabs = page.locator('button[role="tab"], .qr-tab-btn, .sidebar-tab-btn');
    const tabCount = await tabs.count();
    for (let i = 0; i < Math.min(tabCount, 6); i++) {
      await tabs.nth(i).click({ timeout: 3000 }).catch(() => null);
      await page.waitForTimeout(200);
      await mergeSnap();
    }
    // Check QR style preset buttons for text clipping/overflow
    const ov = await page.evaluate(() => {
      const bad: Array<{ element: string; text: string }> = [];
      for (const btn of document.querySelectorAll('.template-preset-btn')) {
        const btnRect = btn.getBoundingClientRect();
        if (btnRect.width === 0) continue;
        for (const el of btn.querySelectorAll('.template-name, .template-sub')) {
          const r = el.getBoundingClientRect();
          if (r.right > btnRect.right + 2 || el.scrollWidth > el.clientWidth + 4) {
            bad.push({ element: '.template-preset-btn', text: (el.textContent || '').trim() });
          }
        }
      }
      return bad;
    });
    overflowErrors.push(...ov);

    // Open Dynamic Links tab and exercise QrSelect dropdowns if present
    const dynTab = page.locator('button').filter({ hasText: /Dynamic Links|डायनामिक QR|الروابط الديناميكية|Enlaces dinámicos|Liens dynamiques/i }).first();
    if ((await dynTab.count()) > 0) {
      await dynTab.click({ timeout: 3000 }).catch(() => null);
      await page.waitForTimeout(250);
      await mergeSnap();
      for (const sel of ['#typeFilterSelect button', '#statusFilterSelect button', '#sortBySelect button']) {
        const trigger = page.locator(sel).first();
        if ((await trigger.count()) > 0) {
          await trigger.click({ timeout: 2500 }).catch(() => null);
          await page.waitForTimeout(150);
          await mergeSnap();
          await page.keyboard.press('Escape').catch(() => null);
        }
      }
    }
  } else if (routePath === '/barcode-generator' || routePath === '/barcode') {
    // Open Format Picker
    const picker = page.locator('button.picker-trigger-btn').first();
    if ((await picker.count()) > 0) {
      await picker.click({ timeout: 3000 }).catch(() => null);
      await page.waitForTimeout(250);
      await mergeSnap();
      const ov = await page.evaluate(() => {
        const bad: Array<{ element: string; text: string }> = [];
        for (const btn of document.querySelectorAll('.category-nav-btn, .category-pill-btn')) {
          const btnRect = btn.getBoundingClientRect();
          if (btnRect.width === 0) continue;
          const span = btn.querySelector('span') || btn;
          const sRect = span.getBoundingClientRect();
          if (sRect.right > btnRect.right + 2 || span.scrollWidth > span.clientWidth + 4) {
            bad.push({ element: '.category-nav-btn', text: (btn.textContent || '').trim() });
          }
        }
        return bad;
      });
      overflowErrors.push(...ov);
      await page.keyboard.press('Escape').catch(() => null);
    }
    // Check More menu dropdown
    const moreBtn = page.locator('button.more-action-trigger').first();
    if ((await moreBtn.count()) > 0 && (await moreBtn.isEnabled().catch(() => false))) {
      await moreBtn.click({ timeout: 2500 }).catch(() => null);
      await page.waitForTimeout(150);
      await mergeSnap();
      await page.keyboard.press('Escape').catch(() => null);
    }
  } else if (routePath === '/datalens') {
    const ov = await page.evaluate(() => {
      const bad: Array<{ element: string; text: string }> = [];
      for (const btn of document.querySelectorAll('.workspace-toolbar .toggle-control-btn')) {
        const btnRect = btn.getBoundingClientRect();
        if (btnRect.width === 0) continue;
        for (const sp of btn.querySelectorAll('span')) {
          const sRect = sp.getBoundingClientRect();
          if (sRect.right > btnRect.right + 2 || sp.scrollWidth > sp.clientWidth + 4) {
            bad.push({ element: '.workspace-toolbar .toggle-control-btn', text: (sp.textContent || '').trim() });
          }
        }
      }
      return bad;
    });
    overflowErrors.push(...ov);

    // Click Indent/Format/Transform menus and Inspector view tabs
    const menuBtns = page.locator('.workspace-toolbar .indent-menu-btn');
    const menuCount = await menuBtns.count();
    for (let i = 0; i < Math.min(menuCount, 3); i++) {
      await menuBtns.nth(i).click({ timeout: 2500 }).catch(() => null);
      await page.waitForTimeout(150);
      await mergeSnap();
      await page.keyboard.press('Escape').catch(() => null);
    }
    const inspTabs = page.locator('app-json-lens-inspector button[role="tab"], app-json-lens-inspector .view-tab-btn, .nav-tab-btn');
    const itCount = await inspTabs.count();
    for (let i = 0; i < Math.min(itCount, 6); i++) {
      await inspTabs.nth(i).click({ timeout: 2500 }).catch(() => null);
      await page.waitForTimeout(150);
      await mergeSnap();
    }
  } else if (routePath === '/timezone-converter') {
    const tabs = page.locator('[role="tab"]');
    const tCount = await tabs.count();
    for (let i = 0; i < Math.min(tCount, 4); i++) {
      await tabs.nth(i).click({ timeout: 2500 }).catch(() => null);
      await page.waitForTimeout(200);
      await mergeSnap();
    }
  } else if (r.kind === 'tool' || r.kind === 'subtool') {
    const tabs = page.locator('main [role="tab"], main .ts-pill-tab');
    const tCount = await tabs.count().catch(() => 0);
    for (let i = 0; i < Math.min(tCount, 5); i++) {
      if (await tabs.nth(i).isVisible().catch(() => false)) {
        await tabs.nth(i).click({ timeout: 2000 }).catch(() => null);
        await page.waitForTimeout(150);
        await mergeSnap();
      }
    }
  }
}

const allLangs = loadLanguagesRegistry();
const approvedLangs = allLangs.filter((l) => l.approved);
const shardEnv = (process.env.SWEEP_LANGS || process.env.COMPLETE_LANGS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const selectableLangs = INCLUDE_UNAPPROVED
  ? allLangs.filter((l) => fs.existsSync(path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', `${l.code}.json`)))
  : shardEnv.length > 0
    ? allLangs.filter((l) => (l.approved || fs.existsSync(path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', `${l.code}.json`))) && shardEnv.includes(l.code))
    : approvedLangs;
const targetLangs = shardEnv.length > 0
  ? selectableLangs.filter((l) => shardEnv.includes(l.code))
  : selectableLangs;
if (shardEnv.length > 0 && targetLangs.length === 0) {
  throw new Error(`SWEEP_LANGS/COMPLETE_LANGS (${shardEnv.join(',')}) matched no available languages with JSON dictionaries`);
}

const enJson = JSON.parse(fs.readFileSync(EN_JSON_PATH, 'utf8'));
const glossarySet = loadGlossarySet();
const multiWordGlossary = [...glossarySet].filter((g) => g.includes(' ') || g.includes('-')).sort((a, b) => b.length - a.length);
const { normalizedMap: enNormalizedMap, phraseIndex: enPhraseIndex } = buildEnglishValueLookup(
  enJson,
  glossarySet,
  multiWordGlossary
);
const allRoutes = buildAllRoutes();
const seenOpTool = new Set<string>();
const routesToCheck = SWEEP_MODE === 'fast'
  ? allRoutes.filter((r) => {
      if (r.kind !== 'operation') return true;
      const toolSlug = r.path.split('/')[1] || r.label;
      if (seenOpTool.has(toolSlug)) return false;
      seenOpTool.add(toolSlug);
      return true;
    })
  : allRoutes;

const allFailures: AuditFailure[] = [];
const allRouteRecords: RouteRecord[] = [];

function writeLanguageReport(lang: LangEntry, recs: RouteRecord[], fails: AuditFailure[]) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const langReport = {
    generatedAt: new Date().toISOString(),
    mode: SWEEP_MODE,
    routesTotal: routesToCheck.length,
    language: lang.code,
    name: lang.name,
    approved: lang.approved,
    result: fails.length === 0 && recs.length === routesToCheck.length ? 'PASS' : 'FAIL',
    routesChecked: recs.length,
    elementsChecked: recs.reduce((acc, r) => acc + r.elementCount, 0),
    failureCount: fails.length,
    failures: fails,
    routes: recs,
  };
  fs.writeFileSync(path.join(REPORTS_DIR, `${lang.code}.json`), JSON.stringify(langReport, null, 2) + '\n', 'utf8');
}

function mergeAllLanguageReports() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const perLanguage: Record<string, any> = {};
  const mergedFailures: AuditFailure[] = [];
  const mergedRoutes: RouteRecord[] = [];
  const checkedCodes: string[] = [];
  let routesTotal = routesToCheck.length;

  for (const file of fs.readdirSync(REPORTS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const lr = JSON.parse(fs.readFileSync(path.join(REPORTS_DIR, file), 'utf8'));
    const code = lr.language || path.basename(file, '.json');
    checkedCodes.push(code);
    routesTotal = Math.max(routesTotal, lr.routesTotal || 0);
    perLanguage[code] = {
      code,
      name: lr.name || code,
      mode: lr.mode || SWEEP_MODE,
      approved: Boolean(lr.approved),
      result: lr.result,
      routesChecked: lr.routesChecked || 0,
      elementsChecked: lr.elementsChecked || 0,
      failureCount: lr.failureCount || 0,
    };
    if (Array.isArray(lr.failures)) mergedFailures.push(...lr.failures);
    if (Array.isArray(lr.routes)) mergedRoutes.push(...lr.routes);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: SWEEP_MODE,
    routesTotal,
    languagesChecked: checkedCodes,
    totalFailures: mergedFailures.length,
    overallResult: mergedFailures.length === 0 && Object.values(perLanguage).every((p: any) => p.result === 'PASS') ? 'PASS' : 'FAIL',
    perLanguage,
    failures: mergedFailures,
    routes: mergedRoutes,
  };
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

test.afterAll(() => {
  mergeAllLanguageReports();
});

for (const lang of targetLangs) {
  test(`complete i18n audit [${lang.code}:${SWEEP_MODE}] across ${routesToCheck.length} routes + interactive states`, async ({ browser }) => {
    test.setTimeout(600_000);
    const context = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('/api/') && !text.includes('ERR_CONNECTION_REFUSED') && !text.includes('Failed to load resource') && !text.includes('Failed to generate temporary email attempt') && !text.includes('Failed to retrieve domains')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    const langDictPath = path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', `${lang.code}.json`);
    const langDict = JSON.parse(fs.readFileSync(langDictPath, 'utf8'));
    const langTranslatedSet = new Set<string>();
    (function walkLang(n: any) {
      if (typeof n === 'string') langTranslatedSet.add(n.replace(/\s+/g, ' ').trim().toLowerCase());
      else if (Array.isArray(n)) n.forEach(walkLang);
      else if (n && typeof n === 'object') Object.values(n).forEach(walkLang);
    })(langDict);
    const untranslatedTemplateRxs = lang.code === 'en'
      ? []
      : buildUntranslatedTemplateRegexes(enJson, langDict, glossarySet, multiWordGlossary);

    // Verify More menu only exposes approved languages and navbar has no top-level language dropdown
    await page.goto(`${TOOLS_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.hub-page-root, ts-topbar, header', { timeout: 20_000 });
    await page.waitForTimeout(300);

    const navLangCount = await page.locator('header ts-language-switcher, nav ts-language-switcher, .ts-topbar-card [data-testid="language-switcher"]').count();
    if (navLangCount > 0) {
      allFailures.push({
        language: lang.code,
        route: '/',
        element: 'navbar ts-language-switcher',
        text: `Found ${navLangCount} navbar language switcher(s)`,
        result: 'FAIL',
        reason: 'navbar_has_language_dropdown',
      });
    }

    const moreBtn = page.locator('button.ts-menu-btn, button[aria-label*="Menu" i]').first();
    await moreBtn.click();
    await page.waitForTimeout(250);
    const langEntry = page.locator('button.ts-bento-tile, [role="menuitem"], button').filter({ hasText: /Language|भाषा/i }).first();
    await langEntry.click();
    await page.waitForTimeout(250);

    const renderedHubLangs = await page.locator('button.ts-drawer-lang-btn').count();
    if (renderedHubLangs !== approvedLangs.length) {
      allFailures.push({
        language: lang.code,
        route: '/',
        element: 'More -> Language list',
        text: `Expected ${approvedLangs.length} approved languages, found ${renderedHubLangs}`,
        result: 'FAIL',
        reason: 'unapproved_languages_exposed',
      });
    }

    if (lang.approved) {
      const targetLangOption = page.locator('button.ts-drawer-lang-btn').filter({ hasText: lang.nativeName }).first();
      await targetLangOption.click();
    } else {
      await page.keyboard.press('Escape').catch(() => null);
      await page.evaluate((code) => {
        localStorage.setItem('acklet-lang', code);
        localStorage.setItem('acklet.tool.locale.v1', code);
      }, lang.code);
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
    await page.waitForFunction(
      (code) => document.documentElement.getAttribute('lang') === code,
      lang.code,
      { timeout: 10_000 }
    ).catch(() => null);
    await page.waitForTimeout(300);

    if (lang.dir === 'rtl') {
      const popoverClipped = await page.evaluate(() => {
        const pop = document.querySelector('.ts-bento-popover');
        if (!pop) return null;
        const r = pop.getBoundingClientRect();
        if (r.width === 0) return null;
        if (r.left < -2 || r.right > window.innerWidth + 2) {
          return `popover bounds [${Math.round(r.left)}, ${Math.round(r.right)}] outside viewport [0, ${window.innerWidth}]`;
        }
        return null;
      });
      if (popoverClipped) {
        allFailures.push({
          language: lang.code,
          route: `${TOOLS_ORIGIN}/`,
          element: '.ts-bento-popover',
          text: popoverClipped,
          result: 'FAIL',
          reason: 'rtl_popover_clipped',
        });
      }
    }

    // Sync portal origin via localStorage + reload
    await page.goto(`${PORTAL_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((code) => {
      localStorage.setItem('acklet-lang', code);
      localStorage.setItem('acklet.tool.locale.v1', code);
    }, lang.code);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      (code) => document.documentElement.getAttribute('lang') === code,
      lang.code,
      { timeout: 10_000 }
    ).catch(() => null);
    await page.waitForTimeout(250);

    const expectedFontRx = EXPECTED_FONT_PATTERNS[lang.fontStackKey];

    for (const r of routesToCheck) {
      const fullUrl = `${r.origin}${r.path}`;
      const routeStartFailures = allFailures.length;
      await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('ts-topbar, nav.navbar-root, h1, main', { timeout: 15_000 }).catch(() => null);
      await page.waitForFunction(
        (code) => document.documentElement.getAttribute('lang') === code,
        lang.code,
        { timeout: 5_000 }
      ).catch(() => null);
      await page.waitForTimeout(120);

      const snapshot = await collectDomSnapshot(page);
      const collectedItems = [...snapshot.items];
      const overflowErrors: Array<{ element: string; text: string }> = [];

      await exerciseInteractiveStates(page, r, lang.code, collectedItems, overflowErrors);

      for (const ov of overflowErrors) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: ov.element,
          text: ov.text,
          result: 'FAIL',
          reason: 'button_or_chip_overflow',
        });
      }

      if (snapshot.htmlLang !== lang.code) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'html[lang]',
          text: snapshot.htmlLang || '(empty)',
          result: 'FAIL',
          reason: `expected_${lang.code}`,
        });
      }
      if (snapshot.htmlDir !== lang.dir) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'html[dir]',
          text: snapshot.htmlDir || '(empty)',
          result: 'FAIL',
          reason: `expected_${lang.dir}`,
        });
      }
      if (snapshot.htmlScript && snapshot.htmlScript !== lang.fontStackKey) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'html[data-script]',
          text: snapshot.htmlScript,
          result: 'FAIL',
          reason: `expected_script_${lang.fontStackKey}`,
        });
      }
      if (lang.dir === 'rtl' && snapshot.overflowX) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'documentElement.scrollWidth',
          text: 'Horizontal page overflow detected in RTL mode',
          result: 'FAIL',
          reason: 'rtl_horizontal_overflow',
        });
      }
      if (!snapshot.title || RAW_KEY_PREFIX_RX.test(snapshot.title)) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'document.title',
          text: snapshot.title || '(empty)',
          result: 'FAIL',
          reason: 'invalid_or_raw_key_title',
        });
      }
      if (expectedFontRx && !expectedFontRx.test(snapshot.bodyFont)) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'body.style.fontFamily',
          text: snapshot.bodyFont,
          result: 'FAIL',
          reason: `font_mismatch_${lang.fontStackKey}`,
        });
      }
      if (expectedFontRx && snapshot.shellFont && !expectedFontRx.test(snapshot.shellFont)) {
        allFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'shell.style.fontFamily',
          text: snapshot.shellFont,
          result: 'FAIL',
          reason: `shell_font_mismatch_${lang.fontStackKey}`,
        });
      }

      const seenOnRoute = new Set<string>();
      for (const item of collectedItems) {
        const clean = item.text;
        const low = clean.toLowerCase();
        if (seenOnRoute.has(`${item.kind}:${low}`)) continue;
        seenOnRoute.add(`${item.kind}:${low}`);

        if (RAW_KEY_PREFIX_RX.test(clean)) {
          allFailures.push({
            language: lang.code,
            route: fullUrl,
            element: `${item.tag}[${item.kind}]`,
            text: clean,
            result: 'FAIL',
            reason: 'raw_key_leaked',
          });
          continue;
        }

        if (lang.code === 'en') continue;

        if (glossarySet.has(low) || glossarySet.has(low.replace(/[:.,!?]+$/, ''))) continue;
        if (!/\p{L}/u.test(clean)) continue;
        if (/^[A-Z]{2}$/.test(clean)) continue;
        if (/^(?:https?:|\/|#|@|\+\d)/.test(clean)) continue;
        if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?$/i.test(clean)) continue;
        if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(clean)) continue;
        if (clean === 'acklet' || low.startsWith('©')) continue;

        const cleanedForTokens = stripGlossaryAndCodes(clean, multiWordGlossary);
        const unicodeTokens = extractUnicodeTokens(cleanedForTokens);
        const nonGlossaryUnicodeTokens = unicodeTokens.filter((t) => {
          const tl = t.toLowerCase();
          if (glossarySet.has(tl)) return false;
          if (isIgnorableUnitOrCode(tl)) return false;
          return t.length >= 2;
        });

        if (unicodeTokens.length > 0 && nonGlossaryUnicodeTokens.length === 0) continue;

        if (lang.fontStackKey !== 'latin') {
          const asciiTokens: string[] = [];
          for (const tok of nonGlossaryUnicodeTokens) {
            if (/^[A-Za-z0-9+_-]+$/.test(tok)) {
              if (/[A-Za-z]/.test(tok)) asciiTokens.push(tok);
            } else if (!/[\u00C0-\u024F\u1E00-\u1EFF]/.test(tok)) {
              for (const rawSub of tok.match(/[A-Za-z0-9+_-]+/g) || []) {
                const sub = rawSub.replace(/^[-+_]+|[-+_]+$/g, '');
                const stl = sub.toLowerCase();
                if (/[A-Za-z]/.test(sub) && sub.length >= 2 && !glossarySet.has(stl) && !isIgnorableUnitOrCode(stl)) {
                  asciiTokens.push(sub);
                }
              }
            }
          }

          const targetScriptRx = TARGET_SCRIPT_RX[lang.fontStackKey];
          const hasTargetScript = targetScriptRx ? targetScriptRx.test(clean) : /[^\u0000-\u007F]/.test(clean);

          if (enNormalizedMap.has(low)) {
            allFailures.push({
              language: lang.code,
              route: fullUrl,
              element: `${item.tag}[${item.kind}]`,
              text: clean,
              result: 'FAIL',
              reason: 'untranslated_english',
            });
          } else if (asciiTokens.length > 0) {
            allFailures.push({
              language: lang.code,
              route: fullUrl,
              element: `${item.tag}[${item.kind}]`,
              text: `${clean} (tokens: ${asciiTokens.slice(0, 5).join(', ')})`,
              result: 'FAIL',
              reason: hasTargetScript ? 'mixed_language' : 'untranslated_english',
            });
          }
        } else {
          if (enNormalizedMap.has(low)) {
            if (!langTranslatedSet.has(low) || nonGlossaryUnicodeTokens.length >= 3) {
              allFailures.push({
                language: lang.code,
                route: fullUrl,
                element: `${item.tag}[${item.kind}]`,
                text: clean,
                result: 'FAIL',
                reason: 'untranslated_english',
              });
            }
          } else if (untranslatedTemplateRxs.some((m) => (!m.anchor || low.includes(m.anchor)) && m.rx.test(clean))) {
            allFailures.push({
              language: lang.code,
              route: fullUrl,
              element: `${item.tag}[${item.kind}]`,
              text: clean,
              result: 'FAIL',
              reason: 'untranslated_english',
            });
          } else {
            const cleanedLower = cleanedForTokens.toLowerCase();
            let matchedPhrase: PhraseMatcher | undefined;
            for (const tok of unicodeTokens) {
              const candidates = enPhraseIndex.get(tok.toLowerCase());
              if (!candidates) continue;
              matchedPhrase = candidates.find((p) => cleanedLower.includes(p.phraseLower) && p.rx.test(cleanedForTokens));
              if (matchedPhrase) break;
            }
            if (matchedPhrase) {
              allFailures.push({
                language: lang.code,
                route: fullUrl,
                element: `${item.tag}[${item.kind}]`,
                text: `${clean} (phrase: ${matchedPhrase.phrase})`,
                result: 'FAIL',
                reason: 'untranslated_english',
              });
            }
          }
        }
      }

      const routeFailCount = allFailures.length - routeStartFailures;
      allRouteRecords.push({
        language: lang.code,
        route: fullUrl,
        elementCount: seenOnRoute.size,
        failures: routeFailCount,
        result: routeFailCount === 0 ? 'PASS' : 'FAIL',
      });
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      allFailures.push({
        language: lang.code,
        route: TOOLS_ORIGIN,
        element: 'console/pageerror',
        text: [...consoleErrors, ...pageErrors].slice(0, 5).join(' | '),
        result: 'FAIL',
        reason: 'runtime_console_error',
      });
    }

    await context.close();
    const langRecs = allRouteRecords.filter((r) => r.language === lang.code);
    const langFails = allFailures.filter((f) => f.language === lang.code);
    writeLanguageReport(lang, langRecs, langFails);
    mergeAllLanguageReports();
    expect(langFails, `${lang.code} had ${langFails.length} i18n failures; see docs/i18n-reports/${lang.code}.json`).toEqual([]);
  });
}
