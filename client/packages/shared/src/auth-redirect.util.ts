// packages/shared/src/auth-redirect.util.ts
import { SubdomainConfig, getPortalUrl, getToolsHubUrl } from './subdomain.util';

export const OAUTH_RETURN_URL_PARAM = 'returnUrl';
export const AUTH_ERROR_QUERY_PARAM = 'authError';

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

/**
 * Validates that a returnUrl is strictly a same-origin relative path starting with '/'.
 * Rejects absolute URLs, protocol-relative '//', backslashes, schemes, and control chars.
 * Falls back cleanly to '/' (tools home) whenever missing or invalid.
 */
export function validateReturnUrl(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/')) return '/';
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return '/';
  if (trimmed.includes('\\') || CONTROL_CHAR_REGEX.test(trimmed)) return '/';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('/http:') ||
    lower.startsWith('/https:') ||
    lower.startsWith('/javascript:') ||
    lower.startsWith('/data:') ||
    lower.startsWith('/vbscript:')
  ) {
    return '/';
  }

  try {
    const sentinel = 'https://acklet.invalid';
    const parsed = new URL(trimmed, sentinel);
    if (parsed.origin !== sentinel) {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
  } catch {
    return '/';
  }
}

/**
 * Captures the current location (path, query, and hash) as a sanitized relative returnUrl,
 * stripping transient auth error query parameters so repeat attempts start clean.
 */
export function buildCurrentRelativeReturnUrl(loc?: {
  pathname?: string;
  search?: string;
  hash?: string;
}): string {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target) return '/';

  const pathname = target.pathname || '/';
  const hash = target.hash || '';
  let search = target.search || '';
  if (search) {
    try {
      const params = new URLSearchParams(search);
      params.delete(AUTH_ERROR_QUERY_PARAM);
      const qs = params.toString();
      search = qs ? `?${qs}` : '';
    } catch {
      search = '';
    }
  }
  return validateReturnUrl(`${pathname}${search}${hash}`);
}

/**
 * Builds the full-page redirect URL to the existing Acklet login route (/auth/login),
 * preserving the validated current path+query+hash in returnUrl.
 */
export function buildPortalLoginRedirectUrl(
  returnUrl?: string | null,
  config?: SubdomainConfig
): string {
  const safeReturn = validateReturnUrl(returnUrl);
  const loginBase = `${getPortalUrl(config)}/auth/login`;
  const params = new URLSearchParams({
    [OAUTH_RETURN_URL_PARAM]: safeReturn,
    source: 'tools',
  });
  return `${loginBase}?${params.toString()}`;
}

/**
 * Resolves the safe full URL back on the tools host, appending an optional non-blocking
 * authError indicator before any hash fragment.
 */
export function buildToolsReturnUrl(
  returnUrl?: string | null,
  authError?: string | null,
  config?: SubdomainConfig
): string {
  const safePath = validateReturnUrl(returnUrl);
  const base = getToolsHubUrl(undefined, config);
  try {
    const url = new URL(safePath, base);
    if (authError) {
      url.searchParams.set(AUTH_ERROR_QUERY_PARAM, authError);
    }
    return url.toString();
  } catch {
    return base;
  }
}

/**
 * Resolves the shared API base URL across acklet.com / tools.acklet.com (and local localhost / tools.localhost).
 * Local dev uses http://localhost:8080/api/v1 so HttpOnly session cookies live on one consistent localhost host.
 */
export function resolveAuthApiBaseUrl(config?: SubdomainConfig): string {
  const isProd =
    config?.isProduction ??
    (typeof window !== 'undefined' &&
      !window.location.hostname.includes('localhost') &&
      window.location.hostname !== '127.0.0.1');

  if (!isProd) {
    return 'http://localhost:8080/api/v1';
  }
  return 'https://api.acklet.com/api/v1';
}
