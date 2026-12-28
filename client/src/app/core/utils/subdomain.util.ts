import { getToolUrl, buildLegacySubdomainRedirectUrl } from '@acklet/shared';

/**
 * Builds the canonical path-based URL for a tool on the single tools host.
 * Production: https://tools.acklet.com/<toolname>
 * Local: http://tools.localhost:4200/<toolname>
 */
export function buildToolSubdomainUrl(slug: string): string {
  return getToolUrl(slug);
}

/**
 * Subdomain-based tool resolution is retired; returns null.
 */
export function getToolSlugFromHostname(): string | null {
  return null;
}

export { buildLegacySubdomainRedirectUrl };
