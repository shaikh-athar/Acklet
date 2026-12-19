// packages/shared/src/subdomain.util.ts
import { resolveToolConfig } from './tools.config';

export interface SubdomainConfig {
  protocol?: string;
  baseDomain?: string;
  portMap?: Record<string, number>;
  isProduction?: boolean;
}

/**
 * Reserved subdomains that should never be resolved as a tool slug.
 */
export const RESERVED_SUBDOMAINS = new Set([
  'tools',
  'www',
  'api',
  'app',
  'admin',
  'static',
  'cdn',
  'assets',
  'mail',
  'dev'
]);

export const DEFAULT_LOCAL_PORT_MAP: Record<string, number> = {
  portal: 4200
};

/**
 * Detects whether the current runtime environment is production.
 */
function resolveConfig(config?: SubdomainConfig): {
  protocol: string;
  baseDomain: string;
  isProduction: boolean;
  portMap: Record<string, number>;
  currentPort?: string;
} {
  let isProduction = config?.isProduction;
  let baseDomain = config?.baseDomain;
  let protocol = config?.protocol;
  let currentPort: string | undefined;

  const portMap = config?.portMap || DEFAULT_LOCAL_PORT_MAP;
  const explicitPortalPort = config?.portMap?.['portal'];

  if (typeof window !== 'undefined') {
    const loc = window.location;
    if (baseDomain === undefined) {
      baseDomain = loc.hostname.includes('localhost') ? 'localhost' : 'acklet.com';
    }
    if (protocol === undefined) {
      protocol = loc.protocol.replace(':', '');
    }
    if (isProduction === undefined) {
      isProduction = !loc.hostname.includes('localhost') && loc.hostname !== '127.0.0.1';
    }
    currentPort = explicitPortalPort ? String(explicitPortalPort) : (loc.port || '4200');
  } else {
    isProduction = isProduction ?? false;
    baseDomain = baseDomain ?? (isProduction ? 'acklet.com' : 'localhost');
    protocol = protocol ?? (isProduction ? 'https' : 'http');
    currentPort = explicitPortalPort ? String(explicitPortalPort) : '4200';
  }

  return {
    protocol,
    baseDomain,
    isProduction,
    portMap,
    currentPort
  };
}

/**
 * Builds the root Acklet portal URL.
 * Production: https://acklet.com
 * Local: http://localhost:4200 (or current runtime port)
 */
export function getPortalUrl(config?: SubdomainConfig): string {
  const { protocol, baseDomain, isProduction, portMap, currentPort } = resolveConfig(config);
  if (!isProduction && baseDomain === 'localhost') {
    const port = currentPort || (portMap['portal'] ? String(portMap['portal']) : '4200');
    return `${protocol}://localhost:${port}`;
  }
  return `${protocol}://${baseDomain}`;
}

/**
 * Builds the single path-based Tools Hub URL.
 * Production: https://tools.acklet.com
 * Local: http://tools.localhost:4200
 */
export function getToolsHubUrl(categorySlug?: string, config?: SubdomainConfig): string {
  const { protocol, baseDomain, isProduction, portMap, currentPort } = resolveConfig(config);
  let url: string;
  if (!isProduction && baseDomain === 'localhost') {
    const port = currentPort || (portMap['portal'] ? String(portMap['portal']) : '4200');
    url = `${protocol}://tools.localhost:${port}`;
  } else {
    url = `${protocol}://tools.${baseDomain}`;
  }

  if (categorySlug) {
    url += `?category=${encodeURIComponent(categorySlug)}`;
  }
  return url;
}

/**
 * Builds a tool's canonical path-based URL on the single tools host:
 * - Production: https://tools.acklet.com/<toolname>
 * - Local:      http://tools.localhost:4200/<toolname>
 * Supports nested tool paths like 'color-studio/color-picker'.
 */
export function getToolUrl(slug: string, config?: SubdomainConfig): string {
  const cleaned = slug.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
  const [basePart, ...restParts] = cleaned.split('/');

  if (RESERVED_SUBDOMAINS.has(basePart)) {
    throw new Error(`Cannot build tool URL for reserved subdomain: "${basePart}"`);
  }

  const resolved = resolveToolConfig(basePart);
  const canonicalSlug = resolved ? resolved.slug : basePart;
  const subPath = restParts.length > 0 ? '/' + restParts.join('/') : '';

  return `${getToolsHubUrl(undefined, config)}/${canonicalSlug}${subPath}`;
}

/**
 * Detects whether a given hostname belongs to the Tools host (tools.acklet.com or tools.localhost).
 */
export function isToolsHubHostname(hostname?: string): boolean {
  const host = hostname !== undefined
    ? hostname
    : (typeof window !== 'undefined' ? window.location.hostname : '');

  const normalized = host.toLowerCase().trim();
  return normalized.startsWith('tools.') || normalized === 'tools';
}

/**
 * Subdomain-based tool dispatch has been removed in favor of path-based routing under tools.<domain>/<slug>.
 * Always returns null; legacy subdomains are handled via 301 redirects.
 */
export function extractToolSlugFromHostname(_hostname?: string): string | null {
  return null;
}

/**
 * Extracts a non-reserved subdomain label from a legacy tool host (e.g. 'qr.acklet.com' -> 'qr').
 * Returns null for portal root, www, tools.*, localhost, or 127.0.0.1.
 */
export function extractLegacyToolSubdomain(hostname?: string): string | null {
  const host = hostname !== undefined
    ? hostname
    : (typeof window !== 'undefined' ? window.location.hostname : '');

  const normalized = host.toLowerCase().trim();
  if (
    !normalized ||
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === 'acklet.com' ||
    normalized === 'www.acklet.com'
  ) {
    return null;
  }

  const parts = normalized.split('.');
  if (parts.length < 2) return null;

  const subdomain = parts[0];
  if (RESERVED_SUBDOMAINS.has(subdomain)) {
    return null;
  }

  return subdomain;
}

/**
 * Resolves a canonical tool slug from a URL pathname (e.g. '/qr-generator/view/abc' -> 'qr-generator').
 * Supports optional legacy '/tools/<slug>' prefix and '/convert/...' aliases.
 */
export function resolveToolSlugFromPath(pathname: string): string | null {
  const clean = pathname.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return null;

  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  let candidate = segments[0];
  if (candidate === 'tools' && segments.length > 1) {
    candidate = segments[1];
  } else if (candidate === 'convert') {
    candidate = 'file-converter';
  }

  const resolved = resolveToolConfig(candidate);
  return resolved ? resolved.slug : null;
}

/**
 * Builds a redirect target URL for legacy <toolname>.acklet.com / <toolname>.localhost:4200
 * or tool.acklet.com / tool.localhost hosts.
 * Returns null for unknown subdomains (which should 404) or non-legacy hosts.
 */
export function buildLegacySubdomainRedirectUrl(
  hostname: string,
  pathname = '/',
  search = '',
  hash = '',
  config?: SubdomainConfig
): string | null {
  const legacySub = extractLegacyToolSubdomain(hostname);
  if (!legacySub) return null;

  const cleanPath = pathname === '/' ? '' : pathname;
  if (legacySub === 'tool') {
    return `${getToolsHubUrl(undefined, config)}${cleanPath}${search}${hash}`;
  }

  const tool = resolveToolConfig(legacySub);
  if (!tool) return null;

  return `${getToolsHubUrl(undefined, config)}${tool.route}${cleanPath}${search}${hash}`;
}

/**
 * Returns true if the hostname has a non-reserved subdomain that does not map to any known active tool.
 */
export function isUnknownToolSubdomain(hostname: string): boolean {
  const legacySub = extractLegacyToolSubdomain(hostname);
  if (!legacySub) return false;
  if (legacySub === 'tool') return false;
  return !resolveToolConfig(legacySub);
}

// Backward compatibility aliases
export const buildToolSubdomainUrl = (slug: string, config?: SubdomainConfig) => getToolUrl(slug, config);
export const buildPortalUrl = (config?: SubdomainConfig) => getPortalUrl(config);
