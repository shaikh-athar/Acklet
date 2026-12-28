import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../client/node_modules/@playwright/test/index.js';

const ts = require('../client/node_modules/typescript');
const REPO_ROOT = path.resolve(__dirname, '..');

function loadReadyOperations() {
  const sharedDir = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src');
  const toolsSource = fs.readFileSync(path.join(sharedDir, 'tools.config.ts'), 'utf8');
  const opsSource = fs.readFileSync(path.join(sharedDir, 'operations.config.ts'), 'utf8');
  const loadArrayFromTs = (source, exportName) => {
    const sf = ts.createSourceFile('file.ts', source, ts.ScriptTarget.ES2022, true);
    let arr = null;
    ts.forEachChild(sf, (node) => {
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === exportName && decl.initializer) {
            const raw = source.slice(decl.initializer.pos, decl.initializer.end);
            const transpiled = ts.transpileModule(`export default ${raw};`, {
              compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
            });
            const mod = { exports: {} };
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
  const activeSlugs = new Set(toolsConfig.map((t) => t.slug));
  const readyOperations = opsConfig.filter((op) => op.status === 'ready' && activeSlugs.has(op.toolSlug));
  return { toolsConfig, opsConfig, readyOperations };
}
const EN_JSON_PATH = path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', 'en.json');
const LANG_CONFIG_PATH = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src', 'i18n', 'languages.config.ts');
const GLOSSARY_PATH = path.join(REPO_ROOT, 'docs', 'glossary.md');
const REPORT_PATH = path.join(REPO_ROOT, 'docs', 'i18n-sweep-report.json');

const SWEEP_PORT = process.env.SWEEP_PORT || '4210';
const TOOLS_ORIGIN = process.env.E2E_TOOLS_BASE_URL || `http://tools.localhost:${SWEEP_PORT}`;
const PORTAL_ORIGIN = process.env.E2E_PORTAL_BASE_URL || `http://localhost:${SWEEP_PORT}`;

const EXPECTED_FONT_PATTERNS = {
  latin: /Scoutie Sans|sans-serif|-apple-system|BlinkMacSystemFont|Segoe UI/i,
  devanagari: /Noto Sans Devanagari|Kohinoor Devanagari|Devanagari Sangam MN|Nirmala UI/i,
  arabic: /Noto Sans Arabic|Geeza Pro|Noto Naskh Arabic|Tahoma/i,
  cyrillic: /Scoutie Sans|Segoe UI|Roboto/i,
  greek: /Scoutie Sans|Segoe UI|Roboto/i,
  'cjk-jp': /Hiragino Sans|Hiragino Kaku Gothic ProN|Yu Gothic|Meiryo/i,
  'cjk-kr': /Apple SD Gothic Neo|Malgun Gothic|Nanum Gothic/i,
  'cjk-sc': /PingFang SC|Hiragino Sans GB|Microsoft YaHei/i,
  'cjk-tc': /PingFang TC|Hiragino Sans CNS|Microsoft JhengHei/i,
  thai: /Thonburi|Sukhumvit Set|Leelawadee UI|Tahoma/i,
};

function loadLanguagesRegistry() {
  const src = fs.readFileSync(LANG_CONFIG_PATH, 'utf8');
  const blockMatch = src.match(/SUPPORTED_LANGUAGES[^=]*=\s*\[([\s\S]*?)\];/);
  const block = blockMatch ? blockMatch[1] : src;
  const items = [];
  for (const m of block.matchAll(/\{\s*code:\s*'([^']+)',\s*name:\s*'([^']+)',\s*nativeName:\s*'([^']+)',\s*dir:\s*'(ltr|rtl)',\s*intlLocale:\s*'([^']+)',\s*fontStackKey:\s*'([^']+)',\s*approved:\s*(true|false)\s*\}/g)) {
    items.push({
      code: m[1],
      name: m[2],
      nativeName: m[3],
      dir: m[4],
      intlLocale: m[5],
      fontStackKey: m[6],
      approved: m[7] === 'true',
    });
  }
  return items;
}

function loadGlossarySet() {
  const md = fs.readFileSync(GLOSSARY_PATH, 'utf8');
  const set = new Set();
  for (const line of md.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('- ')) continue;
    const raw = trimmed.slice(2).trim();
    for (const part of raw.split(',')) {
      const tok = part.trim();
      if (tok) set.add(tok.toLowerCase());
    }
  }
  // Standard native language labels rendered in Language menu should also be allowed
  for (const lang of loadLanguagesRegistry()) {
    set.add(lang.nativeName.toLowerCase());
    set.add(lang.name.toLowerCase());
    set.add(lang.code.toLowerCase());
  }
  return set;
}

function buildEnglishValueLookup(enObj) {
  const englishStrings = new Set();
  const normalizedMap = new Map();
  function walk(node) {
    if (typeof node === 'string') {
      const clean = node.replace(/\s+/g, ' ').trim();
      if (clean.length >= 2 && /[A-Za-z]{2,}/.test(clean) && !clean.includes('{{')) {
        englishStrings.add(clean);
        normalizedMap.set(clean.toLowerCase(), clean);
      }
    } else if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node && typeof node === 'object') {
      Object.values(node).forEach(walk);
    }
  }
  walk(enObj);
  return { englishStrings, normalizedMap };
}

function buildAllRoutes() {
  const { toolsConfig, readyOperations } = loadReadyOperations();
  const routes = [{ kind: 'hub', origin: TOOLS_ORIGIN, path: '/', label: 'Tools Hub' }];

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

  for (const p of ['/', '/about', '/contact', '/blog']) {
    routes.push({ kind: 'portal', origin: PORTAL_ORIGIN, path: p, label: `portal${p}` });
  }
  return routes;
}

const allLangs = loadLanguagesRegistry();
const approvedNonEnLangs = allLangs.filter((l) => l.approved && l.code !== 'en');
const nonEnLangs = allLangs.filter((l) => l.code !== 'en');
const shardEnv = (process.env.SWEEP_LANGS || '').split(',').map((s) => s.trim()).filter(Boolean);
const selectedLangs = shardEnv.length > 0
  ? nonEnLangs.filter((l) => shardEnv.includes(l.code))
  : approvedNonEnLangs;

const enJson = JSON.parse(fs.readFileSync(EN_JSON_PATH, 'utf8'));
const glossarySet = loadGlossarySet();
const { normalizedMap: enNormalizedMap } = buildEnglishValueLookup(enJson);
const enTitleSet = new Set(
  [enJson.portal?.routes, enJson.hub?.meta]
    .filter(Boolean)
    .flatMap((o) => Object.values(o).filter((v) => typeof v === 'string'))
);

const allRoutes = buildAllRoutes();
const routeMode = process.env.SWEEP_ROUTES || 'all';
const routesToCheck = routeMode === 'core'
  ? allRoutes.filter((r) => r.kind !== 'operation')
  : allRoutes;

const RAW_KEY_PREFIX_RX = /^(?:common|shell|tools|operations|datalens|clipboard|qr-generator|barcode-generator|pdf|tempEmail|timezone|url-shortener|background-remover|watermark-remover|image-compressor|file-converter|image-converter|passport-photo|photo-metadata|audio-trimmer|audio-converter|color-studio|device-studio|portal|hub)\.[a-z0-9_.-]+$/i;

const reportFailures = [];

test.describe.configure({ mode: 'serial' });

test.afterAll(() => {
  const existing = fs.existsSync(REPORT_PATH)
    ? (() => { try { return JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8')); } catch { return {}; } })()
    : {};
  const perLang = existing.perLanguage || {};
  for (const lang of selectedLangs) {
    perLang[lang.code] = {
      code: lang.code,
      name: lang.name,
      approved: lang.approved,
      routesChecked: routesToCheck.length,
      failures: reportFailures.filter((f) => f.language === lang.code),
    };
  }
  const summary = {
    generatedAt: new Date().toISOString(),
    routesTotal: routesToCheck.length,
    shardedLanguages: selectedLangs.map((l) => l.code),
    totalFailuresThisRun: reportFailures.length,
    perLanguage: perLang,
    failures: reportFailures,
  };
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
});

for (const lang of selectedLangs) {
  test(`i18n sweep [${lang.code}] across ${routesToCheck.length} routes`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore network/401/404 from unstarted Java APIs during static frontend route sweep
        if (!text.includes('/api/') && !text.includes('ERR_CONNECTION_REFUSED') && !text.includes('Failed to load resource')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    const langDictPath = lang.approved
      ? path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', `${lang.code}.json`)
      : path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', 'draft', `${lang.code}.json`);
    const langDict = JSON.parse(fs.readFileSync(langDictPath, 'utf8'));
    const langTranslatedSet = new Set();
    (function walkLang(n) {
      if (typeof n === 'string') langTranslatedSet.add(n.replace(/\s+/g, ' ').trim().toLowerCase());
      else if (Array.isArray(n)) n.forEach(walkLang);
      else if (n && typeof n === 'object') Object.values(n).forEach(walkLang);
    })(langDict);

    // 1. Switch language once via More menu UI on Tools Hub
    await page.goto(`${TOOLS_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.hub-page-root, ts-topbar, header', { timeout: 20_000 });
    await page.waitForTimeout(400);

    // Verify navbar has NO language dropdown trigger directly inside topbar/navbar
    const navLangCount = await page.locator('header ts-language-switcher, nav ts-language-switcher, .ts-topbar-card [data-testid="language-switcher"]').count();
    if (navLangCount > 0) {
      reportFailures.push({
        language: lang.code,
        route: '/',
        element: 'navbar ts-language-switcher',
        failingText: `Found ${navLangCount} navbar language switcher(s)`,
        reason: 'navbar_has_language_dropdown',
      });
    }

    // Open More menu (.ts-menu-btn) and switch language via UI
    const moreBtn = page.locator('button.ts-menu-btn, button[aria-label*="Menu" i]').first();
    await moreBtn.click();
    await page.waitForTimeout(300);

    const langEntry = page.locator('button.ts-bento-tile, [role="menuitem"], button').filter({ hasText: /Language|भाषा|Idioma|Langue|Sprache/i }).first();
    const hasLangEntry = await langEntry.count();
    if (hasLangEntry === 0) {
      reportFailures.push({
        language: lang.code,
        route: '/',
        element: 'More menu',
        failingText: 'Missing Language entry in More menu',
        reason: 'missing_more_menu_language',
      });
      await page.evaluate((code) => {
        localStorage.setItem('acklet-lang', code);
        localStorage.setItem('acklet.tool.locale.v1', code);
      }, lang.code);
      await page.reload({ waitUntil: 'domcontentloaded' });
    } else {
      await langEntry.click();
      await page.waitForTimeout(300);
      const renderedHubLangs = await page.locator('button.ts-drawer-lang-btn').count();
      const expectedApprovedCount = allLangs.filter((l) => l.approved).length;
      if (renderedHubLangs !== expectedApprovedCount) {
        reportFailures.push({
          language: lang.code,
          route: '/',
          element: 'More menu -> Language list',
          failingText: `Expected ${expectedApprovedCount} approved language(s), found ${renderedHubLangs}`,
          reason: 'unapproved_languages_exposed_in_menu',
        });
      }
      const targetLangOption = page.locator('button, [role="option"], [role="menuitem"], [role="radio"]').filter({ hasText: lang.nativeName }).first();
      if ((await targetLangOption.count()) > 0) {
        await targetLangOption.click();
        await page.waitForTimeout(700);
      } else {
        await page.evaluate((code) => {
          localStorage.setItem('acklet-lang', code);
          localStorage.setItem('acklet.tool.locale.v1', code);
        }, lang.code);
        await page.reload({ waitUntil: 'domcontentloaded' });
      }
    }

    // Verify portal navbar has NO top-level language dropdown and HAS More -> Language entry, then sync language to portal origin
    await page.goto(`${PORTAL_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('button.pmm-trigger, nav.navbar-root', { timeout: 15_000 });
    const portalNavLang = await page.locator('app-navbar .lang-dropdown, app-navbar ts-language-switcher').count();
    if (portalNavLang > 0) {
      reportFailures.push({
        language: lang.code,
        route: `${PORTAL_ORIGIN}/`,
        element: 'app-navbar',
        failingText: 'Language dropdown still present in portal navbar',
        reason: 'portal_navbar_has_language_dropdown',
      });
    }
    const pmmBtn = page.locator('button.pmm-trigger').first();
    if ((await pmmBtn.count()) > 0) {
      await pmmBtn.click();
      await page.waitForTimeout(250);
      const pmmLangEntry = page.locator('.pmm-popover button').filter({ hasText: /Language|भाषा|Idioma|Langue|Sprache/i }).first();
      if ((await pmmLangEntry.count()) === 0) {
        reportFailures.push({
          language: lang.code,
          route: `${PORTAL_ORIGIN}/`,
          element: 'portal More menu',
          failingText: 'Missing Language entry in portal More menu',
          reason: 'missing_portal_more_menu_language',
        });
      } else {
        await pmmLangEntry.click();
        await page.waitForTimeout(250);
        const renderedPortalLangs = await page.locator('button.pmm-lang-item').count();
        const expectedApprovedCount = allLangs.filter((l) => l.approved).length;
        if (renderedPortalLangs !== expectedApprovedCount) {
          reportFailures.push({
            language: lang.code,
            route: `${PORTAL_ORIGIN}/`,
            element: 'portal More menu -> Language list',
            failingText: `Expected ${expectedApprovedCount} approved language(s), found ${renderedPortalLangs}`,
            reason: 'portal_unapproved_languages_exposed_in_menu',
          });
        }
        const pmmOpt = page.locator('.pmm-popover button').filter({ hasText: lang.nativeName }).first();
        if ((await pmmOpt.count()) > 0) {
          await pmmOpt.click();
          await page.waitForTimeout(500);
        }
      }
    }
    await page.evaluate((code) => {
      localStorage.setItem('acklet-lang', code);
      localStorage.setItem('acklet.tool.locale.v1', code);
    }, lang.code);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    const expectedFontRx = EXPECTED_FONT_PATTERNS[lang.fontStackKey];

    // 2. Visit every route in this language
    for (const r of routesToCheck) {
      const fullUrl = `${r.origin}${r.path}`;
      await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('ts-topbar, nav.navbar-root, h1, main', { timeout: 15_000 }).catch(() => null);
      await page.waitForTimeout(300);

      const snapshot = await page.evaluate(() => {
        const htmlLang = document.documentElement.getAttribute('lang') || '';
        const htmlDir = document.documentElement.getAttribute('dir') || '';
        const title = document.title || '';
        const bodyFont = getComputedStyle(document.body).fontFamily || '';

        const items = [];
        const skipTags = new Set(['SCRIPT', 'STYLE', 'SVG', 'PRE', 'CODE', 'NOSCRIPT']);
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const el = node.parentElement;
          if (!el) continue;
          if (skipTags.has(el.tagName)) continue;
          if (el.closest('svg, pre, code, .font-mono, ts-icon, app-icon, .ts-brand-wordmark, .logo-text-shining')) continue;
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
          // Skip lucide icon wrappers (i-upload, i-history, i-chevron-down, ...) whose internal SVG icon library adds lowercase icon-name aria-label
          if (el.tagName.toLowerCase().startsWith('i-')) continue;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          for (const attr of attrNames) {
            const val = el.getAttribute(attr);
            if (val && val.trim().length >= 2) {
              items.push({ kind: attr, tag: el.tagName.toLowerCase(), text: val.replace(/\s+/g, ' ').trim() });
            }
          }
        }
        return { htmlLang, htmlDir, title, bodyFont, items };
      });

      if (snapshot.htmlLang !== lang.code) {
        reportFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'html[lang]',
          failingText: snapshot.htmlLang || '(empty)',
          reason: `expected_${lang.code}`,
        });
      }
      if (snapshot.htmlDir !== lang.dir) {
        reportFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'html[dir]',
          failingText: snapshot.htmlDir || '(empty)',
          reason: `expected_${lang.dir}`,
        });
      }
      if (!snapshot.title || RAW_KEY_PREFIX_RX.test(snapshot.title)) {
        reportFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'document.title',
          failingText: snapshot.title || '(empty)',
          reason: 'invalid_or_untranslated_title',
        });
      }
      if (expectedFontRx && !expectedFontRx.test(snapshot.bodyFont)) {
        reportFailures.push({
          language: lang.code,
          route: fullUrl,
          element: 'body.style.fontFamily',
          failingText: snapshot.bodyFont,
          reason: `font_mismatch_${lang.fontStackKey}`,
        });
      }

      const seenOnRoute = new Set();
      for (const item of snapshot.items) {
        const clean = item.text;
        const low = clean.toLowerCase();
        if (seenOnRoute.has(`${item.kind}:${low}`)) continue;
        seenOnRoute.add(`${item.kind}:${low}`);

        if (RAW_KEY_PREFIX_RX.test(clean)) {
          reportFailures.push({
            language: lang.code,
            route: fullUrl,
            element: `${item.tag}[${item.kind}]`,
            failingText: clean,
            reason: 'raw_key_leaked',
          });
          continue;
        }

        if (glossarySet.has(low) || glossarySet.has(low.replace(/[:.,!?]+$/, ''))) continue;
        if (/^[^A-Za-z]*$/.test(clean)) continue;
        if (/^[A-Z]{2}$/.test(clean)) continue;
        if (/^(?:https?:|\/|#|@|\+\d)/.test(clean)) continue;
        if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(clean)) continue;
        if (clean === 'acklet' || low.startsWith('©')) continue;
        // Allow compound glossary expressions (e.g. "PDF → Word", "Barcode 1", "PNG · SVG")
        const alphaTokens = clean.split(/[^A-Za-z0-9-]+/).filter((t) => /[A-Za-z]/.test(t));
        if (alphaTokens.length > 0 && alphaTokens.every((t) => glossarySet.has(t.toLowerCase()))) continue;

        // Check if visible text matches an English source string from en.json and isn't an intentionally identical translated string for this locale
        if (enNormalizedMap.has(low)) {
          // If the locale dictionary translated this differently from English, OR this text is non-glossary English, flag it!
          if (!langTranslatedSet.has(low) || lang.fontStackKey !== 'latin') {
            reportFailures.push({
              language: lang.code,
              route: fullUrl,
              element: `${item.tag}[${item.kind}]`,
              failingText: clean,
              reason: 'untranslated_english',
            });
          }
        }
      }
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      reportFailures.push({
        language: lang.code,
        route: TOOLS_ORIGIN,
        element: 'console/pageerror',
        failingText: [...consoleErrors, ...pageErrors].slice(0, 5).join(' | '),
        reason: 'runtime_console_error',
      });
    }

    await context.close();

    const langFails = reportFailures.filter((f) => f.language === lang.code);
    expect(langFails, `${lang.code} had ${langFails.length} i18n failures; see docs/i18n-sweep-report.json`).toEqual([]);
  });
}
