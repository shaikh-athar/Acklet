// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  validateReturnUrl,
  buildCurrentRelativeReturnUrl,
  buildPortalLoginRedirectUrl,
  buildToolsReturnUrl,
} from './auth-redirect.util';

describe('auth-redirect.util', () => {
  it('accepts valid same-origin relative returnUrl with query and hash', () => {
    expect(validateReturnUrl('/qr-generator?type=url#preview')).toBe('/qr-generator?type=url#preview');
    expect(validateReturnUrl('/color-studio/color-picker?hex=2563eb')).toBe(
      '/color-studio/color-picker?hex=2563eb'
    );
    expect(validateReturnUrl('/')).toBe('/');
  });

  it('rejects external URLs, protocol-relative URLs, backslashes, schemes, and non-leading-slash values', () => {
    expect(validateReturnUrl(null)).toBe('/');
    expect(validateReturnUrl(undefined)).toBe('/');
    expect(validateReturnUrl('')).toBe('/');
    expect(validateReturnUrl('qr-generator')).toBe('/');
    expect(validateReturnUrl('https://evil.com/steal')).toBe('/');
    expect(validateReturnUrl('http://localhost:4200/qr-generator')).toBe('/');
    expect(validateReturnUrl('//evil.com/phish')).toBe('/');
    expect(validateReturnUrl('/\\evil.com')).toBe('/');
    expect(validateReturnUrl('/qr\\foo')).toBe('/');
    expect(validateReturnUrl('javascript:alert(1)')).toBe('/');
    expect(validateReturnUrl('/javascript:alert(1)')).toBe('/');
    expect(validateReturnUrl('/ok\nSet-Cookie: bad=1')).toBe('/');
  });

  it('strips transient authError query parameter when capturing current relative URL', () => {
    const url = buildCurrentRelativeReturnUrl({
      pathname: '/image-compressor',
      search: '?preset=web&authError=cancelled',
      hash: '#settings',
    });
    expect(url).toBe('/image-compressor?preset=web#settings');
  });

  it('builds portal /auth/login redirect URL and safe tools return URL with optional error', () => {
    const devCfg = { isProduction: false, baseDomain: 'localhost', protocol: 'http', portMap: { portal: 4200 } };
    const loginUrl = buildPortalLoginRedirectUrl('/datalens?tab=diff#line12', devCfg);
    expect(loginUrl).toBe(
      'http://localhost:4200/auth/login?returnUrl=%2Fdatalens%3Ftab%3Ddiff%23line12&source=tools'
    );

    const retOk = buildToolsReturnUrl('/datalens?tab=diff#line12', null, devCfg);
    expect(retOk).toBe('http://tools.localhost:4200/datalens?tab=diff#line12');

    const retErr = buildToolsReturnUrl('https://evil.com', 'cancelled', devCfg);
    expect(retErr).toBe('http://tools.localhost:4200/?authError=cancelled');
  });
});
