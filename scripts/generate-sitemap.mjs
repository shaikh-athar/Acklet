#!/usr/bin/env node
/**
 * Generates client/public/sitemap.xml from:
 * - client/packages/shared/src/tools.config.ts (TOOLS_CONFIG)
 * - client/packages/shared/src/operations.config.ts (OPERATIONS_CONFIG where status === 'ready')
 *
 * Excludes disabled tools (such as AirVault while AIRVAULT_ENABLED=false) and non-ready operations.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadReadyOperations, REPO_ROOT } from './load-operations-config.mjs';

const sitemapPath = path.join(REPO_ROOT, 'client', 'public', 'sitemap.xml');

const { toolsConfig, readyOperations } = loadReadyOperations();

const routeList = [];
for (const tool of toolsConfig) {
  if (tool.status === 'hidden') continue;
  routeList.push(tool.route);
  if (Array.isArray(tool.subTools)) {
    for (const sub of tool.subTools) {
      routeList.push(sub.route);
    }
  }
}

const uniqueRoutes = Array.from(new Set(routeList));

const portalUrls = [
  { loc: 'https://acklet.com/', priority: '1.0', changefreq: 'weekly' },
  { loc: 'https://acklet.com/about', priority: '0.6', changefreq: 'monthly' },
  { loc: 'https://acklet.com/contact', priority: '0.5', changefreq: 'monthly' },
  { loc: 'https://acklet.com/community/discussions', priority: '0.6', changefreq: 'daily' },
  { loc: 'https://acklet.com/blog', priority: '0.7', changefreq: 'weekly' },
  { loc: 'https://tools.acklet.com/', priority: '1.0', changefreq: 'weekly' },
];

const toolUrls = uniqueRoutes.map(route => ({
  loc: `https://tools.acklet.com${route}`,
  priority: route.split('/').filter(Boolean).length === 1 ? '0.9' : '0.8',
  changefreq: 'weekly',
}));

const operationUrls = readyOperations.map(op => ({
  loc: `https://tools.acklet.com/${op.toolSlug}/${op.operationSlug}`,
  priority: '0.85',
  changefreq: 'weekly',
}));

const today = new Date().toISOString().slice(0, 10);
const entries = [...portalUrls, ...toolUrls, ...operationUrls]
  .map(
    item => `  <url>
    <loc>${item.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${item.changefreq}</changefreq>
    <priority>${item.priority}</priority>
  </url>`
  )
  .join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;

fs.writeFileSync(sitemapPath, xml, 'utf-8');
console.log(
  `Generated ${sitemapPath} with ${portalUrls.length + toolUrls.length + operationUrls.length} URLs (${operationUrls.length} ready operations).`
);
