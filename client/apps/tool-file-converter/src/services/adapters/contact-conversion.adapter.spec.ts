// apps/tool-file-converter/src/services/adapters/contact-conversion.adapter.spec.ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ContactConversionAdapter } from './contact-conversion.adapter';

const CONTACT_FIXTURE_DIR = resolve(process.cwd(), '../server/acklet/src/test/resources/fixtures/contacts');

function createTextFile(text: string, name: string): File {
  return new File([text], name, { type: 'text/plain' });
}

describe('ContactConversionAdapter', () => {
  let adapter: ContactConversionAdapter;

  beforeEach(() => {
    adapter = new ContactConversionAdapter();
  });

  it('should declare support for vcf -> csv, vcf -> json, and csv -> vcf', () => {
    expect(adapter.canConvert('vcf', 'csv')).toBe(true);
    expect(adapter.canConvert('vcf', 'json')).toBe(true);
    expect(adapter.canConvert('csv', 'vcf')).toBe(true);
    expect(adapter.canConvert('vcf', 'png')).toBe(false);
  });

  describe('VCF to CSV Conversion', () => {
    it('should parse vCard entries and output expanded RFC 4180 CSV with headers', async () => {
      const vcf = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:John Doe',
        'N:Doe;John;;;',
        'ORG:Acme Corp',
        'TITLE:Chief Engineer',
        'TEL;TYPE=CELL:+1-555-0199',
        'EMAIL;TYPE=WORK:john@acme.com',
        'ADR;TYPE=WORK:;;123 Main St;Springfield;IL;62701;USA',
        'NOTE:Important client',
        'END:VCARD'
      ].join('\n');

      const file = createTextFile(vcf, 'contacts.vcf');
      const result = await adapter.convert(file, 'vcf', 'csv');

      expect(result.success).toBe(true);
      expect(result.outputExtension).toBe('csv');
      expect(result.outputFileName).toBe('contacts.csv');

      const csv = await result.blob!.text();
      expect(csv).toContain('Name,Email,Email Types,Phone,Phone Types,Title,Organization,Address,Birthday,URL,Categories,Notes,Has Photo');
      expect(csv).toContain('John Doe');
      expect(csv).toContain('Acme Corp');
      expect(csv).toContain('+1-555-0199');
      expect(csv).toContain('john@acme.com');
      expect(csv).toContain('Springfield');
    });

    it('should convert all 8 vCards in contacts_all_scenarios.vcf to expected CSV and warn on every dropped property', async () => {
      const rawVcf = readFileSync(resolve(CONTACT_FIXTURE_DIR, 'contacts_all_scenarios.vcf'), 'utf-8');
      const expectedCsv = readFileSync(resolve(CONTACT_FIXTURE_DIR, 'contacts_all_scenarios.expected.csv'), 'utf-8');
      const file = createTextFile(rawVcf, 'contacts_all_scenarios.vcf');

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const result = await adapter.convert(file, 'vcf', 'csv');
        expect(result.success).toBe(true);
        const actualCsv = await result.blob!.text();
        expect(actualCsv).toBe(expectedCsv);

        const warnings = warnSpy.mock.calls.map(c => String(c[0]));
        expect(warnings.length).toBe(16);
        expect(warnings.some(w => w.includes('पटेल Rahul') && w.includes("'UID'"))).toBe(true);
        for (const p of ["'NICKNAME'", "'GENDER'", "'ROLE'", "'GEO'", "'TZ'", "'UID'", "'REV'", "'ANNIVERSARY'"]) {
          expect(warnings.some(w => w.includes('Priya Nair') && w.includes(p))).toBe(true);
        }
        expect(warnings.some(w => w.includes('Kavya Desai') && w.includes('PHOTO'))).toBe(true);
        expect(warnings.some(w => w.includes('Folded Line') && w.includes("'X-DEPARTMENT'"))).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('should handle multi-contact vCards properly', async () => {
      const vcf = [
        'BEGIN:VCARD\nVERSION:3.0\nFN:Alice Wonderland\nTEL:111-222\nEND:VCARD',
        'BEGIN:VCARD\nVERSION:3.0\nFN:Bob Builder\nTEL:333-444\nEND:VCARD'
      ].join('\n');

      const file = createTextFile(vcf, 'all.vcf');
      const result = await adapter.convert(file, 'vcf', 'csv');
      const csv = await result.blob!.text();

      expect(csv).toContain('Alice Wonderland');
      expect(csv).toContain('Bob Builder');
    });
  });

  describe('VCF to JSON Conversion', () => {
    it('should convert all 8 vCards in contacts_all_scenarios.vcf to expected valid JSON preserving all properties and UTF-8 scripts', async () => {
      const rawVcf = readFileSync(resolve(CONTACT_FIXTURE_DIR, 'contacts_all_scenarios.vcf'), 'utf-8');
      const expectedJson = readFileSync(resolve(CONTACT_FIXTURE_DIR, 'contacts_all_scenarios.expected.json'), 'utf-8');
      const file = createTextFile(rawVcf, 'contacts_all_scenarios.vcf');

      const result = await adapter.convert(file, 'vcf', 'json');
      expect(result.success).toBe(true);
      expect(result.outputExtension).toBe('json');
      expect(result.outputFileName).toBe('contacts_all_scenarios.json');

      const actualJson = await result.blob!.text();
      expect(actualJson).toBe(expectedJson);

      const parsed = JSON.parse(actualJson);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBe(8);
      expect(parsed[0].fn).toBe('पटेल Rahul');
      expect(parsed[0].emails[0].type).toBeUndefined();
      expect(parsed[0].phones[0].type).toBeUndefined();
      expect(parsed[1].anniversary).toBe('2015-01-01');
      expect(parsed[1].phones.map((p: { value: string }) => p.value)).toEqual(['+91-80-4000-1111', '+91-98450-22334']);
      expect(parsed[1].note).toBe('First line for Priya\nSecond line continued across a real folded continuation line.');
      expect(parsed[2].photo).toEqual({ encoding: 'base64', type: 'JPEG', has_data: true });
      expect(parsed[3].emails[0].type).toBeUndefined();
      expect(parsed[3].phones[0].type).toBe('Mobile');
      expect(parsed[7].fn).toBe('Folded Line');
      expect(parsed[7].note).toBe('Part one and tab-folded part two.');
    });
  });

  describe('CSV to VCF Conversion', () => {
    it('should parse CSV rows and serialize into valid vCard 3.0 blocks', async () => {
      const csv = [
        'Full Name,First Name,Last Name,Organization,Phone,Email',
        'Jane Smith,Jane,Smith,Tech Corp,555-9876,jane@tech.io'
      ].join('\n');

      const file = createTextFile(csv, 'import.csv');
      const result = await adapter.convert(file, 'csv', 'vcf');

      expect(result.success).toBe(true);
      expect(result.outputExtension).toBe('vcf');
      expect(result.outputFileName).toBe('import.vcf');

      const vcf = await result.blob!.text();
      expect(vcf).toContain('BEGIN:VCARD');
      expect(vcf).toContain('VERSION:3.0');
      expect(vcf).toContain('FN:Jane Smith');
      expect(vcf).toContain('N:Smith;Jane;;;');
      expect(vcf).toContain('ORG:Tech Corp');
      expect(vcf).toContain('TEL;TYPE=CELL:555-9876');
      expect(vcf).toContain('EMAIL;TYPE=INTERNET:jane@tech.io');
      expect(vcf).toContain('END:VCARD');
    });
  });
});

