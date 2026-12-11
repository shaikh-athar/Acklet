#!/usr/bin/env node
/**
 * Generates client/public/sitemap.xml from client/packages/shared/src/tools.config.ts.
 * Excludes disabled tools (such as AirVault while AIRVAULT_ENABLED=false).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const configPath = path.join(repoRoot, 'client', 'packages', 'shared', 'src', 'tools.config.ts');
const sitemapPath = path.join(repoRoot, 'client', 'public', 'sitemap.xml');

const source = fs.readFileSync(configPath, 'utf-8');
// Extract only TOOLS_CONFIG block (excludes AIRVAULT_TOOL_CONFIG)
const toolsBlockMatch = source.match(/export const TOOLS_CONFIG[\s\S]*?\n\];/);
if (!toolsBlockMatch) {
  throw new Error('Could not locate TOOLS_CONFIG in tools.config.ts');
}

const routeMatches = [...toolsBlockMatch[0].matchAll(/route:\s*'(\/[^']+)'/g)].map(m => m[1]);
const uniqueRoutes = Array.from(new Set(routeMatches));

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

const today = new Date().toISOString().slice(0, 10);
const entries = [...portalUrls, ...toolUrls]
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
console.log(`Generated ${sitemapPath} with ${portalUrls.length + toolUrls.length} URLs.`);
