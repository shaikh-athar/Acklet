#!/usr/bin/env node
/**
 * scripts/i18n-extract-configs.mjs
 * Populates tools.* and operations.* keys in client/public/assets/i18n/en.json and
 * converts display strings in:
 *   - client/packages/shared/src/tools.config.ts
 *   - client/packages/shared/src/operations.config.ts
 *   - client/packages/tool-registry/src/tools.manifest.ts
 *   - client/packages/tool-registry/src/manifests/*.manifest.ts
 *   - COMPACT_HUB_DESCRIPTIONS / STUDIO_SUBTOOL_DESCRIPTIONS in hub-home.component.ts
 * into translation keys.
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

function ensureObj(parent, key) {
  if (!parent[key] || typeof parent[key] !== 'object' || Array.isArray(parent[key])) {
    parent[key] = {};
  }
  return parent[key];
}

function isKeyLike(s) {
  return typeof s === 'string' && /^(?:tools|operations|shell|common|tempEmail)\.[a-z0-9_./-]+$/i.test(s.trim());
}

function evalStringExpr(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const l = evalStringExpr(node.left);
    const r = evalStringExpr(node.right);
    if (l !== null && r !== null) return l + r;
  }
  return null;
}

function getProp(objLit, name) {
  for (const prop of objLit.properties) {
    if (ts.isPropertyAssignment(prop)) {
      const pname = ts.isIdentifier(prop.name)
        ? prop.name.text
        : ts.isStringLiteral(prop.name)
          ? prop.name.text
          : null;
      if (pname === name) return prop;
    }
  }
  return null;
}

function escapeSingleQuoted(str) {
  return "'" + str.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

function applyEdits(source, edits) {
  let out = source;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

function lookupEn(enDict, key) {
  let cur = enDict;
  for (const part of key.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function processToolsConfig(enDict) {
  const filePath = path.join(CLIENT_DIR, 'packages', 'shared', 'src', 'tools.config.ts');
  const src = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
  const toolsRoot = ensureObj(enDict, 'tools');
  const edits = [];
  let updated = 0;

  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'TOOLS_CONFIG' && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
      for (const el of node.initializer.elements) {
        if (!ts.isObjectLiteralExpression(el)) continue;
        const slugProp = getProp(el, 'slug');
        const titleProp = getProp(el, 'title');
        const slug = evalStringExpr(slugProp?.initializer);
        if (!slug) continue;
        const entryDict = ensureObj(toolsRoot, slug);
        const titleVal = evalStringExpr(titleProp?.initializer);
        if (titleVal !== null) {
          const key = `tools.${slug}.name`;
          if (!isKeyLike(titleVal)) {
            if (!entryDict.name) entryDict.name = titleVal;
            edits.push({ start: titleProp.initializer.getStart(sf), end: titleProp.initializer.getEnd(), text: escapeSingleQuoted(key) });
            updated++;
          } else if (!entryDict.name) {
            const existing = lookupEn(enDict, titleVal);
            if (typeof existing === 'string') entryDict.name = existing;
          }
        }

        const subProp = getProp(el, 'subTools');
        if (subProp && ts.isArrayLiteralExpression(subProp.initializer)) {
          for (const subEl of subProp.initializer.elements) {
            if (!ts.isObjectLiteralExpression(subEl)) continue;
            const sSlug = evalStringExpr(getProp(subEl, 'slug')?.initializer);
            const sTitleProp = getProp(subEl, 'title');
            const sTitleVal = evalStringExpr(sTitleProp?.initializer);
            if (!sSlug || sTitleVal === null) continue;
            const fullSubKey = `${slug}/${sSlug}`;
            const subDict = ensureObj(toolsRoot, fullSubKey);
            const key = `tools.${fullSubKey}.name`;
            if (!isKeyLike(sTitleVal)) {
              if (!subDict.name) subDict.name = sTitleVal;
              edits.push({ start: sTitleProp.initializer.getStart(sf), end: sTitleProp.initializer.getEnd(), text: escapeSingleQuoted(key) });
              updated++;
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (edits.length > 0) {
    fs.writeFileSync(filePath, applyEdits(src, edits), 'utf8');
  }
  return updated;
}

function processOperationsConfig(enDict) {
  const filePath = path.join(CLIENT_DIR, 'packages', 'shared', 'src', 'operations.config.ts');
  const src = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
  const opsRoot = ensureObj(enDict, 'operations');
  const edits = [];
  let updated = 0;

  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'OPERATIONS_CONFIG' && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
      for (const el of node.initializer.elements) {
        if (!ts.isObjectLiteralExpression(el)) continue;
        const toolSlug = evalStringExpr(getProp(el, 'toolSlug')?.initializer);
        const opSlug = evalStringExpr(getProp(el, 'operationSlug')?.initializer);
        if (!toolSlug || !opSlug) continue;
        const toolOps = ensureObj(opsRoot, toolSlug);
        const opDict = ensureObj(toolOps, opSlug);

        for (const field of ['title', 'h1', 'metaDescription']) {
          const prop = getProp(el, field);
          if (!prop) continue;
          const val = evalStringExpr(prop.initializer);
          if (val === null) continue;
          const key = `operations.${toolSlug}.${opSlug}.${field}`;
          if (!isKeyLike(val)) {
            if (!opDict[field]) opDict[field] = val;
            edits.push({ start: prop.initializer.getStart(sf), end: prop.initializer.getEnd(), text: escapeSingleQuoted(key) });
            updated++;
          } else if (!opDict[field]) {
            const existing = lookupEn(enDict, val);
            if (typeof existing === 'string') opDict[field] = existing;
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (edits.length > 0) {
    fs.writeFileSync(filePath, applyEdits(src, edits), 'utf8');
  }
  return updated;
}

function processManifestFile(filePath, enDict) {
  const src = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
  const toolsRoot = ensureObj(enDict, 'tools');
  const edits = [];
  let updated = 0;

  function queueStringEdit(exprNode, key, setter) {
    const val = evalStringExpr(exprNode);
    if (val === null) return;
    if (!isKeyLike(val)) {
      setter(val);
      edits.push({ start: exprNode.getStart(sf), end: exprNode.getEnd(), text: escapeSingleQuoted(key) });
      updated++;
    }
  }

  function processManifestObj(objLit) {
    const slug = evalStringExpr(getProp(objLit, 'slug')?.initializer);
    if (!slug) return;
    const dict = ensureObj(toolsRoot, slug);

    for (const field of ['name', 'sidebarLabel', 'breadcrumbLabel', 'shortDescription', 'about', 'description']) {
      const prop = getProp(objLit, field);
      if (!prop) continue;
      const key = `tools.${slug}.${field}`;
      queueStringEdit(prop.initializer, key, (val) => {
        if (!dict[field]) dict[field] = val;
      });
    }

    // facts: [{ label, value }]
    const factsProp = getProp(objLit, 'facts');
    if (factsProp && ts.isArrayLiteralExpression(factsProp.initializer)) {
      const arr = Array.isArray(dict.facts) ? dict.facts : [];
      factsProp.initializer.elements.forEach((el, idx) => {
        if (!ts.isObjectLiteralExpression(el)) return;
        const item = ensureObj(arr, idx);
        const lp = getProp(el, 'label');
        const vp = getProp(el, 'value');
        if (lp) queueStringEdit(lp.initializer, `tools.${slug}.facts.${idx}.label`, (v) => { if (!item.label) item.label = v; });
        if (vp) queueStringEdit(vp.initializer, `tools.${slug}.facts.${idx}.value`, (v) => { if (!item.value) item.value = v; });
      });
      if (arr.length > 0) dict.facts = arr;
    }

    // highlights: [{ label, value, tooltip? }]
    const hlProp = getProp(objLit, 'highlights');
    if (hlProp && ts.isArrayLiteralExpression(hlProp.initializer)) {
      const arr = Array.isArray(dict.highlights) ? dict.highlights : [];
      hlProp.initializer.elements.forEach((el, idx) => {
        if (!ts.isObjectLiteralExpression(el)) return;
        const item = ensureObj(arr, idx);
        for (const f of ['label', 'value', 'tooltip']) {
          const p = getProp(el, f);
          if (p) queueStringEdit(p.initializer, `tools.${slug}.highlights.${idx}.${f}`, (v) => { if (!item[f]) item[f] = v; });
        }
      });
      if (arr.length > 0) dict.highlights = arr;
    }

    // tabs: [{ id, label, ... }]
    const tabsProp = getProp(objLit, 'tabs');
    if (tabsProp && ts.isArrayLiteralExpression(tabsProp.initializer)) {
      const tabsObj = ensureObj(dict, 'tabs');
      tabsProp.initializer.elements.forEach((el, idx) => {
        if (!ts.isObjectLiteralExpression(el)) return;
        const id = evalStringExpr(getProp(el, 'id')?.initializer) || `tab${idx}`;
        const lp = getProp(el, 'label');
        if (lp) {
          queueStringEdit(lp.initializer, `tools.${slug}.tabs.${id}.label`, (v) => {
            if (!tabsObj[id]) tabsObj[id] = {};
            if (!tabsObj[id].label) tabsObj[id].label = v;
          });
        }
      });
      if (Object.keys(tabsObj).length === 0) delete dict.tabs;
    }

    // subItems: [{ id, label, path, icon }]
    const subItemsProp = getProp(objLit, 'subItems');
    if (subItemsProp && ts.isArrayLiteralExpression(subItemsProp.initializer)) {
      const subObj = ensureObj(dict, 'subItems');
      subItemsProp.initializer.elements.forEach((el, idx) => {
        if (!ts.isObjectLiteralExpression(el)) return;
        const id = evalStringExpr(getProp(el, 'id')?.initializer) || `sub${idx}`;
        const lp = getProp(el, 'label');
        if (lp) {
          queueStringEdit(lp.initializer, `tools.${slug}.subItems.${id}.label`, (v) => {
            if (!subObj[id]) subObj[id] = {};
            if (!subObj[id].label) subObj[id].label = v;
          });
        }
      });
      if (Object.keys(subObj).length === 0) delete dict.subItems;
    }

    // String array fields: features, howTo, howItWorks
    for (const arrField of ['features', 'howTo', 'howItWorks']) {
      const prop = getProp(objLit, arrField);
      if (!prop || !ts.isArrayLiteralExpression(prop.initializer)) continue;
      const arr = Array.isArray(dict[arrField]) ? [...dict[arrField]] : [];
      prop.initializer.elements.forEach((el, idx) => {
        queueStringEdit(el, `tools.${slug}.${arrField}.${idx}`, (v) => {
          if (!arr[idx]) arr[idx] = v;
        });
      });
      if (arr.length > 0) dict[arrField] = arr;
    }

    // faqs: [{ id, question, answer }]
    const faqsProp = getProp(objLit, 'faqs');
    if (faqsProp && ts.isArrayLiteralExpression(faqsProp.initializer)) {
      const arr = Array.isArray(dict.faqs) ? dict.faqs : [];
      faqsProp.initializer.elements.forEach((el, idx) => {
        if (!ts.isObjectLiteralExpression(el)) return;
        const idVal = evalStringExpr(getProp(el, 'id')?.initializer) || `faq-${idx}`;
        const item = ensureObj(arr, idx);
        if (!item.id) item.id = idVal;
        const qp = getProp(el, 'question');
        const ap = getProp(el, 'answer');
        if (qp) queueStringEdit(qp.initializer, `tools.${slug}.faqs.${idx}.question`, (v) => { if (!item.question) item.question = v; });
        if (ap) queueStringEdit(ap.initializer, `tools.${slug}.faqs.${idx}.answer`, (v) => { if (!item.answer) item.answer = v; });
      });
      if (arr.length > 0) dict.faqs = arr;
    }

    // seo: { title, description }
    const seoProp = getProp(objLit, 'seo');
    if (seoProp && ts.isObjectLiteralExpression(seoProp.initializer)) {
      const seoObj = ensureObj(dict, 'seo');
      for (const f of ['title', 'description']) {
        const p = getProp(seoProp.initializer, f);
        if (p) queueStringEdit(p.initializer, `tools.${slug}.seo.${f}`, (v) => { if (!seoObj[f]) seoObj[f] = v; });
      }
      if (Object.keys(seoObj).length === 0) delete dict.seo;
    }
  }

  ts.forEachChild(sf, (node) => {
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (decl.initializer && ts.isObjectLiteralExpression(decl.initializer)) {
          const idProp = getProp(decl.initializer, 'id');
          const slugProp = getProp(decl.initializer, 'slug');
          if (idProp && slugProp) {
            processManifestObj(decl.initializer);
          }
        }
      }
    }
  });

  if (edits.length > 0) {
    fs.writeFileSync(filePath, applyEdits(src, edits), 'utf8');
  }
  return updated;
}

function processHubDescriptions(enDict) {
  const filePath = path.join(CLIENT_DIR, 'packages', 'tool-shell', 'src', 'hub', 'hub-home.component.ts');
  const src = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.ES2022, true);
  const toolsRoot = ensureObj(enDict, 'tools');
  const edits = [];
  let updated = 0;

  ts.forEachChild(sf, (node) => {
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        if ((name === 'COMPACT_HUB_DESCRIPTIONS' || name === 'STUDIO_SUBTOOL_DESCRIPTIONS') && decl.initializer && ts.isObjectLiteralExpression(decl.initializer)) {
          const field = name === 'COMPACT_HUB_DESCRIPTIONS' ? 'hubDescription' : 'shortDescription';
          for (const prop of decl.initializer.properties) {
            if (!ts.isPropertyAssignment(prop)) continue;
            const slug = ts.isIdentifier(prop.name)
              ? prop.name.text
              : ts.isStringLiteral(prop.name)
                ? prop.name.text
                : null;
            if (!slug) continue;
            const val = evalStringExpr(prop.initializer);
            if (val === null || isKeyLike(val)) continue;
            const dict = ensureObj(toolsRoot, slug);
            if (!dict[field]) dict[field] = val;
            edits.push({
              start: prop.initializer.getStart(sf),
              end: prop.initializer.getEnd(),
              text: escapeSingleQuoted(`tools.${slug}.${field}`),
            });
            updated++;
          }
        }
      }
    }
  });

  if (edits.length > 0) {
    fs.writeFileSync(filePath, applyEdits(src, edits), 'utf8');
  }
  return updated;
}

function seedShellAndCommonKeys(enDict) {
  const shell = ensureObj(enDict, 'shell');
  const badges = ensureObj(shell, 'badges');
  if (!badges.new) badges.new = 'New';
  if (!badges.beta) badges.beta = 'Beta';
  if (!badges.updated) badges.updated = 'Updated';

  const toolHeader = ensureObj(shell, 'toolHeader');
  if (!toolHeader.regionAria) toolHeader.regionAria = '{{name}} header';

  const common = ensureObj(enDict, 'common');
  const actions = ensureObj(common, 'actions');
  Object.assign(actions, {
    back: actions.back || 'Back',
    cancel: actions.cancel || 'Cancel',
    close: actions.close || 'Close',
    save: actions.save || 'Save',
    apply: actions.apply || 'Apply',
    retry: actions.retry || 'Retry',
    clear: actions.clear || 'Clear',
    export: actions.export || 'Export',
    download: actions.download || 'Download',
    downloadAll: actions.downloadAll || 'Download All',
    packagingZip: actions.packagingZip || 'Packaging ZIP...',
    copy: actions.copy || 'Copy',
    copyToClipboard: actions.copyToClipboard || 'Copy to Clipboard',
    copiedToClipboard: actions.copiedToClipboard || 'Copied to Clipboard',
  });
  const status = ensureObj(common, 'status');
  Object.assign(status, {
    done: status.done || 'Done',
    failed: status.failed || 'Failed',
    custom: status.custom || 'Custom',
    system: status.system || 'System',
    none: status.none || 'None',
    setupNeeded: status.setupNeeded || 'Setup needed',
    notSetUpYet: status.notSetUpYet || 'Not set up yet',
  });
  const sources = ensureObj(common, 'sources');
  Object.assign(sources, {
    thisDevice: sources.thisDevice || 'This Device',
    googleDrive: sources.googleDrive || 'Google Drive',
    dropbox: sources.dropbox || 'Dropbox',
    oneDrive: sources.oneDrive || 'OneDrive',
    clipboard: sources.clipboard || 'Clipboard',
    downloadToDevice: sources.downloadToDevice || 'Download to Device',
    moreSaveOptions: sources.moreSaveOptions || 'More save options',
  });
  const formats = ensureObj(common, 'formats');
  Object.assign(formats, {
    original: formats.original || 'Original',
    webp: formats.webp || 'WebP',
    jpg: formats.jpg || 'JPG',
    png: formats.png || 'PNG',
    avif: formats.avif || 'AVIF',
    tiff: formats.tiff || 'TIFF',
  });
}

export function runConfigExtract() {
  const enDict = JSON.parse(fs.readFileSync(EN_JSON_PATH, 'utf8'));
  seedShellAndCommonKeys(enDict);

  const toolsConfigUpdates = processToolsConfig(enDict);
  const opsConfigUpdates = processOperationsConfig(enDict);

  const manifestDir = path.join(CLIENT_DIR, 'packages', 'tool-registry', 'src', 'manifests');
  const manifestFiles = [
    path.join(CLIENT_DIR, 'packages', 'tool-registry', 'src', 'tools.manifest.ts'),
    ...fs.readdirSync(manifestDir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => path.join(manifestDir, f)),
  ];

  let manifestUpdates = 0;
  for (const mf of manifestFiles) {
    manifestUpdates += processManifestFile(mf, enDict);
  }

  const hubDescUpdates = processHubDescriptions(enDict);

  fs.writeFileSync(EN_JSON_PATH, JSON.stringify(enDict, null, 2) + '\n', 'utf8');
  return {
    toolsConfigUpdates,
    opsConfigUpdates,
    manifestFilesProcessed: manifestFiles.length,
    manifestUpdates,
    hubDescUpdates,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = runConfigExtract();
  console.log('[i18n-extract-configs] Completed:', JSON.stringify(res, null, 2));
}
