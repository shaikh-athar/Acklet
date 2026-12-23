#!/usr/bin/env node
/**
 * Build-time static prerenderer for Acklet Operation Pages.
 * Emits dist/acklet-portal/browser/<tool-slug>/<operation-slug>/index.html with unique
 * <title>, <meta name="description">, <link rel="canonical">, Open Graph tags, and semantic <h1>
 * baked into raw HTML before client JS hydration.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadReadyOperations, REPO_ROOT } from './load-operations-config.mjs';

const EN_DICT_PATH = path.join(REPO_ROOT, 'client', 'public', 'assets', 'i18n', 'en.json');
let cachedEnDict = null;
function resolveEnKey(keyOrValue) {
  if (!keyOrValue || typeof keyOrValue !== 'string' || !keyOrValue.includes('.')) return keyOrValue;
  if (!cachedEnDict && fs.existsSync(EN_DICT_PATH)) {
    cachedEnDict = JSON.parse(fs.readFileSync(EN_DICT_PATH, 'utf-8'));
  }
  let cur = cachedEnDict;
  for (const part of keyOrValue.split('.')) {
    if (!cur || typeof cur !== 'object') return keyOrValue;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : keyOrValue;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderOperationHtml(templateHtml, op) {
  const canonicalUrl = `https://tools.acklet.com/${op.toolSlug}/${op.operationSlug}`;
  const safeTitle = escapeHtml(resolveEnKey(op.title));
  const safeDesc = escapeHtml(resolveEnKey(op.metaDescription));
  const safeH1 = escapeHtml(resolveEnKey(op.h1));

  let html = templateHtml;

  // Replace or inject <title>
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  } else {
    html = html.replace('</head>', `  <title>${safeTitle}</title>\n</head>`);
  }

  // Upsert <meta name="description">
  if (/<meta[^>]+name=["']description["'][^>]*>/i.test(html)) {
    html = html.replace(
      /<meta[^>]+name=["']description["'][^>]*>/i,
      `<meta name="description" content="${safeDesc}">`
    );
  } else {
    html = html.replace('</head>', `  <meta name="description" content="${safeDesc}">\n</head>`);
  }

  // Inject canonical & OG tags (remove existing ones first if present)
  html = html.replace(/<link[^>]+rel=["']canonical["'][^>]*>\s*/gi, '');
  html = html.replace(/<meta[^>]+property=["']og:(?:title|description|url)["'][^>]*>\s*/gi, '');

  const seoHeadTags = [
    `<link rel="canonical" href="${canonicalUrl}">`,
    `<meta property="og:title" content="${safeTitle}">`,
    `<meta property="og:description" content="${safeDesc}">`,
    `<meta property="og:url" content="${canonicalUrl}">`,
  ].join('\n  ');
  html = html.replace('</head>', `  ${seoHeadTags}\n</head>`);

  // Bake pre-rendered H1 and intro inside <app-root> so raw HTML crawlers / view-source inspect it immediately
  const prerenderShell = `<main class="acklet-prerender-shell" style="max-width:720px;margin:64px auto;padding:0 24px;font-family:system-ui,sans-serif"><h1>${safeH1}</h1><p>${safeDesc}</p></main>`;
  if (/<app-root><\/app-root>/i.test(html)) {
    html = html.replace(/<app-root><\/app-root>/i, `<app-root>${prerenderShell}</app-root>`);
  } else if (/<app-root>[\s\S]*?<\/app-root>/i.test(html)) {
    html = html.replace(/<app-root>[\s\S]*?<\/app-root>/i, `<app-root>${prerenderShell}</app-root>`);
  }

  return html;
}

export function prerenderOperations(distBrowserDir = path.join(REPO_ROOT, 'client', 'dist', 'acklet-portal', 'browser')) {
  const indexHtmlPath = path.join(distBrowserDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(`Missing build output at ${indexHtmlPath}. Run ng build acklet-portal first.`);
  }

  const templateHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
  const { readyOperations } = loadReadyOperations();

  for (const op of readyOperations) {
    const outDir = path.join(distBrowserDir, op.toolSlug, op.operationSlug);
    fs.mkdirSync(outDir, { recursive: true });
    const rendered = renderOperationHtml(templateHtml, op);
    fs.writeFileSync(path.join(outDir, 'index.html'), rendered, 'utf-8');
  }

  console.log(`Prerendered ${readyOperations.length} ready operation pages under ${distBrowserDir}.`);
  return readyOperations.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPathOrArgv())) {
  prerenderOperations();
}

function fileURLToPathOrArgv() {
  return decodeURIComponent(new URL(import.meta.url).pathname);
}
