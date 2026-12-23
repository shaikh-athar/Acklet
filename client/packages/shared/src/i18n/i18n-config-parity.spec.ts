import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OPERATIONS_CONFIG, TOOLS_CONFIG } from '../index';
import { SUPPORTED_LANGUAGES } from './languages.config';
import { EN_TRANSLATIONS } from './en';
import { getZoneCatalog, formatZoneCity, toTimezoneCityKey, getSupportedIanaZones } from '../../../../apps/tool-timezone-converter/src/services/timezone-engine';
import { TOOL_REGISTRY, getAllTools } from '../../../tool-registry/src/tools.manifest';

const REPO_ROOT = resolve(__dirname, '../../../../..');
const I18N_DIR = resolve(REPO_ROOT, 'client', 'public', 'assets', 'i18n');
const ROOT_DRAFT_DIR = resolve(REPO_ROOT, 'locales', 'draft');

const KEY_PATTERN = /^[a-z0-9-]+(?:\.[a-zA-Z0-9_/-]+)+$/;

function isKeyOrTemplateKey(val: unknown): boolean {
  return typeof val === 'string' && KEY_PATTERN.test(val.trim());
}

function flattenKeys(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof obj === 'string') {
    out[prefix] = obj;
    return out;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, idx) => Object.assign(out, flattenKeys(v, `${prefix}[${idx}]`)));
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      Object.assign(out, flattenKeys(v, prefix ? `${prefix}.${k}` : k));
    }
  }
  return out;
}

describe('i18n Config Keys, Locale Parity & Timezone Mapping', () => {
  it('stores translation keys (not raw English display text) in TOOLS_CONFIG, OPERATIONS_CONFIG, and TOOL_REGISTRY', () => {
    for (const tool of TOOLS_CONFIG) {
      expect(isKeyOrTemplateKey(tool.title), `TOOLS_CONFIG title not a key: ${tool.slug} -> ${tool.title}`).toBe(true);
      for (const sub of tool.subTools ?? []) {
        expect(isKeyOrTemplateKey(sub.title), `SubTool title not a key: ${sub.slug} -> ${sub.title}`).toBe(true);
      }
    }

    for (const op of OPERATIONS_CONFIG) {
      expect(isKeyOrTemplateKey(op.title), `OP title not a key: ${op.id}`).toBe(true);
      expect(isKeyOrTemplateKey(op.h1), `OP h1 not a key: ${op.id}`).toBe(true);
      expect(isKeyOrTemplateKey(op.metaDescription), `OP metaDescription not a key: ${op.id}`).toBe(true);
    }

    expect(Object.keys(TOOL_REGISTRY).length).toBeGreaterThan(0);
    for (const manifest of getAllTools()) {
      expect(isKeyOrTemplateKey(manifest.name), `Manifest name not a key: ${manifest.slug}`).toBe(true);
      expect(isKeyOrTemplateKey(manifest.shortDescription), `Manifest shortDescription not a key: ${manifest.slug}`).toBe(true);
      expect(isKeyOrTemplateKey(manifest.description), `Manifest description not a key: ${manifest.slug}`).toBe(true);
      if (manifest.about) expect(isKeyOrTemplateKey(manifest.about), `Manifest about: ${manifest.slug}`).toBe(true);
      if (manifest.sidebarLabel) expect(isKeyOrTemplateKey(manifest.sidebarLabel), `Manifest sidebarLabel: ${manifest.slug}`).toBe(true);
      if (manifest.breadcrumbLabel) expect(isKeyOrTemplateKey(manifest.breadcrumbLabel), `Manifest breadcrumbLabel: ${manifest.slug}`).toBe(true);

      for (const f of manifest.features ?? []) {
        expect(isKeyOrTemplateKey(f), `Manifest feature not a key: ${manifest.slug} -> ${f}`).toBe(true);
      }
      for (const h of manifest.howTo ?? []) {
        expect(isKeyOrTemplateKey(h), `Manifest howTo not a key: ${manifest.slug} -> ${h}`).toBe(true);
      }
      for (const h of manifest.howItWorks ?? []) {
        expect(isKeyOrTemplateKey(h), `Manifest howItWorks not a key: ${manifest.slug} -> ${h}`).toBe(true);
      }
      for (const faq of manifest.faqs ?? []) {
        expect(isKeyOrTemplateKey(faq.question), `Manifest faq question not a key: ${manifest.slug}`).toBe(true);
        expect(isKeyOrTemplateKey(faq.answer), `Manifest faq answer not a key: ${manifest.slug}`).toBe(true);
      }
      for (const fact of manifest.facts ?? []) {
        expect(isKeyOrTemplateKey(fact.label), `Manifest fact label not a key: ${manifest.slug}`).toBe(true);
        expect(isKeyOrTemplateKey(fact.value), `Manifest fact value not a key: ${manifest.slug}`).toBe(true);
      }
      for (const hl of manifest.highlights ?? []) {
        expect(isKeyOrTemplateKey(hl.label), `Manifest highlight label not a key: ${manifest.slug}`).toBe(true);
        expect(isKeyOrTemplateKey(hl.value), `Manifest highlight value not a key: ${manifest.slug}`).toBe(true);
        if (hl.tooltip) expect(isKeyOrTemplateKey(hl.tooltip), `Manifest highlight tooltip not a key: ${manifest.slug}`).toBe(true);
      }
      for (const tab of manifest.tabs ?? []) {
        expect(isKeyOrTemplateKey(tab.label), `Manifest tab label not a key: ${manifest.slug}`).toBe(true);
      }
      for (const sub of manifest.subItems ?? []) {
        expect(isKeyOrTemplateKey(sub.label), `Manifest subItem label not a key: ${manifest.slug}`).toBe(true);
      }
      if (manifest.seo) {
        expect(isKeyOrTemplateKey(manifest.seo.title), `Manifest seo.title not a key: ${manifest.slug}`).toBe(true);
        expect(isKeyOrTemplateKey(manifest.seo.description), `Manifest seo.description not a key: ${manifest.slug}`).toBe(true);
      }
    }
  });

  it('guarantees every approved locale has 100% of en.json keys and generated draft files match en.json', () => {
    const enDisk = JSON.parse(readFileSync(resolve(I18N_DIR, 'en.json'), 'utf8'));
    const enKeys = Object.keys(flattenKeys(enDisk)).sort();
    expect(enKeys.length).toBeGreaterThan(5000);

    const approvedCodes = SUPPORTED_LANGUAGES.filter((l) => l.approved).map((l) => l.code);
    expect(approvedCodes).toEqual(SUPPORTED_LANGUAGES.map((l) => l.code));

    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang.code === 'en') continue;
      if (lang.approved) {
        const approvedPath = resolve(I18N_DIR, `${lang.code}.json`);
        expect(existsSync(approvedPath), `Missing approved locale file ${approvedPath}`).toBe(true);
        const dict = JSON.parse(readFileSync(approvedPath, 'utf8'));
        const keys = Object.keys(flattenKeys(dict)).sort();
        expect(keys, `Key mismatch in ${approvedPath}`).toEqual(enKeys);
      } else {
        const rootDraftPath = resolve(ROOT_DRAFT_DIR, `${lang.code}.json`);
        if (existsSync(rootDraftPath)) {
          const rootDict = JSON.parse(readFileSync(rootDraftPath, 'utf8'));
          const draftKeys = Object.keys(flattenKeys(rootDict));
          const enKeySet = new Set(enKeys);
          const extraDraftKeys = draftKeys.filter((k) => !enKeySet.has(k));
          expect(extraDraftKeys, `Unexpected extra keys in draft ${rootDraftPath}`).toEqual([]);
        }
      }
    }
  });

  it('maps every supported timezone IANA city to a translated label in every draft/approved locale', () => {
    const zones = getSupportedIanaZones();
    expect(zones.length).toBeGreaterThan(300);

    for (const zoneId of zones) {
      expect(formatZoneCity(zoneId)).toBeTruthy();
      const cityKey = toTimezoneCityKey(zoneId);
      const enCities = (EN_TRANSLATIONS as any).timezone?.cities ?? {};
      expect(typeof enCities[cityKey], `Missing en city key for ${zoneId}`).toBe('string');
    }
    expect(getZoneCatalog().length).toBe(zones.length);

    for (const lang of SUPPORTED_LANGUAGES) {
      const targetPath = lang.approved
        ? resolve(I18N_DIR, `${lang.code}.json`)
        : resolve(I18N_DIR, 'draft', `${lang.code}.json`);
      if (!existsSync(targetPath)) continue;
      const dict = JSON.parse(readFileSync(targetPath, 'utf8'));
      const cities = dict.timezone?.cities ?? {};
      for (const zoneId of zones) {
        const cityKey = toTimezoneCityKey(zoneId);
        expect(typeof cities[cityKey], `Missing ${lang.code} city translation for ${zoneId}`).toBe('string');
        expect(cities[cityKey].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
