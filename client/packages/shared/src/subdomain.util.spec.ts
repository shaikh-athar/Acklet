// packages/shared/src/subdomain.util.spec.ts
import { describe, it, expect } from 'vitest';
import {
  getPortalUrl,
  getToolsHubUrl,
  getToolUrl,
  isToolsHubHostname,
  extractToolSlugFromHostname,
  resolveToolSlugFromPath,
  buildLegacySubdomainRedirectUrl,
  isUnknownToolSubdomain,
  RESERVED_SUBDOMAINS
} from './subdomain.util';
import { getActiveToolsConfig, resolveToolConfig } from './tools.config';

describe('Central URL Builder & Path Routing (tools.config + subdomain.util)', () => {
  describe('Local Development (Port 4200)', () => {
    const devConfig = {
      isProduction: false,
      baseDomain: 'localhost',
      protocol: 'http',
      portMap: {
        portal: 4200
      }
    };

    it('builds portal url on local port 4200', () => {
      expect(getPortalUrl(devConfig)).toBe('http://localhost:4200');
    });

    it('builds tools hub url on tools.localhost:4200', () => {
      expect(getToolsHubUrl(undefined, devConfig)).toBe('http://tools.localhost:4200');
      expect(getToolsHubUrl('utilities', devConfig)).toBe('http://tools.localhost:4200?category=utilities');
    });

    it('builds path-based tool urls on http://tools.localhost:4200/<slug>', () => {
      expect(getToolUrl('clipboard', devConfig)).toBe('http://tools.localhost:4200/clipboard');
      expect(getToolUrl('qr', devConfig)).toBe('http://tools.localhost:4200/qr-generator');
      expect(getToolUrl('urlshortener', devConfig)).toBe('http://tools.localhost:4200/url-shortener');
      expect(getToolUrl('color-studio/color-picker', devConfig)).toBe('http://tools.localhost:4200/color-studio/color-picker');
      expect(getToolUrl('audio-trimmer', devConfig)).toBe('http://tools.localhost:4200/audio-trimmer');
    });
  });

  describe('Local Development (Custom Port e.g. 5000)', () => {
    const customPortConfig = {
      isProduction: false,
      baseDomain: 'localhost',
      protocol: 'http',
      portMap: {
        portal: 5000
      }
    };

    it('builds portal, tools hub, and path-based tool URLs matching the custom port', () => {
      expect(getPortalUrl(customPortConfig)).toBe('http://localhost:5000');
      expect(getToolsHubUrl(undefined, customPortConfig)).toBe('http://tools.localhost:5000');
      expect(getToolsHubUrl('productivity', customPortConfig)).toBe('http://tools.localhost:5000?category=productivity');
      expect(getToolUrl('clipboard', customPortConfig)).toBe('http://tools.localhost:5000/clipboard');
    });
  });

  describe('Production', () => {
    const prodConfig = {
      isProduction: true,
      baseDomain: 'acklet.com',
      protocol: 'https'
    };

    it('builds root portal url without port', () => {
      expect(getPortalUrl(prodConfig)).toBe('https://acklet.com');
    });

    it('builds tools hub url without port', () => {
      expect(getToolsHubUrl(undefined, prodConfig)).toBe('https://tools.acklet.com');
      expect(getToolsHubUrl('developer-tools', prodConfig)).toBe('https://tools.acklet.com?category=developer-tools');
    });

    it('builds path-based tool urls on https://tools.acklet.com/<slug>', () => {
      expect(getToolUrl('clipboard', prodConfig)).toBe('https://tools.acklet.com/clipboard');
      expect(getToolUrl('qr-generator', prodConfig)).toBe('https://tools.acklet.com/qr-generator');
      expect(getToolUrl('temp-email', prodConfig)).toBe('https://tools.acklet.com/temp-email');
      expect(getToolUrl('device-studio/webcam', prodConfig)).toBe('https://tools.acklet.com/device-studio/webcam');
    });
  });

  describe('Reserved Subdomains Validation', () => {
    it('throws when attempting to build tool URL for a reserved subdomain', () => {
      for (const reserved of Array.from(RESERVED_SUBDOMAINS)) {
        expect(() => getToolUrl(reserved)).toThrowError(/reserved subdomain/);
      }
    });
  });

  describe('Path-Based Dispatch & Legacy Subdomain Redirects', () => {
    const prodConfig = { isProduction: true, baseDomain: 'acklet.com', protocol: 'https' };
    const devConfig = { isProduction: false, baseDomain: 'localhost', protocol: 'http', portMap: { portal: 4200 } };

    it('identifies tools.localhost and tools.acklet.com as Tools host', () => {
      expect(isToolsHubHostname('tools.localhost')).toBe(true);
      expect(isToolsHubHostname('tools.acklet.com')).toBe(true);
      expect(isToolsHubHostname('acklet.com')).toBe(false);
    });

    it('removes subdomain-based tool dispatch from extractToolSlugFromHostname', () => {
      expect(extractToolSlugFromHostname('clipboard.localhost')).toBeNull();
      expect(extractToolSlugFromHostname('qr.acklet.com')).toBeNull();
      expect(extractToolSlugFromHostname('tools.acklet.com')).toBeNull();
    });

    it('resolves canonical slugs from pathnames', () => {
      expect(resolveToolSlugFromPath('/qr-generator')).toBe('qr-generator');
      expect(resolveToolSlugFromPath('/qr')).toBe('qr-generator');
      expect(resolveToolSlugFromPath('/color-studio/color-picker')).toBe('color-studio');
      expect(resolveToolSlugFromPath('/urlshortener/links')).toBe('url-shortener');
      expect(resolveToolSlugFromPath('/pdf-organize')).toBe('pdf-organize');
      expect(resolveToolSlugFromPath('/tools/pdf-organize')).toBe('pdf-organize');
      expect(resolveToolSlugFromPath('/pdf-crop')).toBe('pdf-crop');
      expect(resolveToolSlugFromPath('/tools/pdf-crop')).toBe('pdf-crop');
      expect(resolveToolSlugFromPath('/translate-files')).toBe('translate-files');
      expect(resolveToolSlugFromPath('/file-translator')).toBe('translate-files');
      expect(resolveToolSlugFromPath('/background-remover')).toBe('background-remover');
      expect(resolveToolSlugFromPath('/tools/background-remover')).toBe('background-remover');
      expect(resolveToolSlugFromPath('/watermark-remover')).toBe('watermark-remover');
      expect(resolveToolSlugFromPath('/airvault')).toBeNull();
    });

    it('builds legacy subdomain redirect URLs preserving path, query, and hash', () => {
      expect(
        buildLegacySubdomainRedirectUrl('qr.acklet.com', '/notes/abc123', '?foo=bar', '#sec', prodConfig)
      ).toBe('https://tools.acklet.com/qr-generator/notes/abc123?foo=bar#sec');

      expect(
        buildLegacySubdomainRedirectUrl('urlshortener.localhost', '/links', '?page=2', '', devConfig)
      ).toBe('http://tools.localhost:4200/url-shortener/links?page=2');

      expect(
        buildLegacySubdomainRedirectUrl('tool.acklet.com', '/translate-files', '?lang=hi', '', prodConfig)
      ).toBe('https://tools.acklet.com/translate-files?lang=hi');

      expect(
        buildLegacySubdomainRedirectUrl('translate-files.localhost', '/input', '', '', devConfig)
      ).toBe('http://tools.localhost:4200/translate-files/input');

      expect(
        buildLegacySubdomainRedirectUrl('unknown-tool.acklet.com', '/', '', '', prodConfig)
      ).toBeNull();
    });

    it('flags unknown subdomains as 404 candidates (not home redirects)', () => {
      expect(isUnknownToolSubdomain('unknown-tool.acklet.com')).toBe(true);
      expect(isUnknownToolSubdomain('airvault.acklet.com')).toBe(true);
      expect(isUnknownToolSubdomain('qr.acklet.com')).toBe(false);
      expect(isUnknownToolSubdomain('tools.acklet.com')).toBe(false);
      expect(isUnknownToolSubdomain('tool.acklet.com')).toBe(false);
      expect(isUnknownToolSubdomain('www.acklet.com')).toBe(false);
    });

    it('excludes removed AirVault from active tools list and includes Translate Files, Background & Watermark Removers', () => {
      const active = getActiveToolsConfig();
      expect(active).toHaveLength(27);
      expect(active.some(t => t.slug === 'airvault')).toBe(false);
      expect(resolveToolConfig('airvault')).toBeUndefined();
      expect(resolveToolConfig('compiler')?.slug).toBe('compiler');
      expect(resolveToolConfig('online-compiler')?.slug).toBe('compiler');
      expect(resolveToolConfig('translate-files')?.slug).toBe('translate-files');
      expect(resolveToolConfig('file-translator')?.slug).toBe('translate-files');
      expect(resolveToolConfig('resume-builder')?.slug).toBe('resume-builder');
      expect(resolveToolConfig('resume-checker')?.slug).toBe('resume-checker');
      expect(resolveToolConfig('ats-checker')?.slug).toBe('resume-checker');
      expect(resolveToolConfig('remove-bg')?.slug).toBe('background-remover');
      expect(resolveToolConfig('watermark')?.slug).toBe('watermark-remover');
    });
  });
});
