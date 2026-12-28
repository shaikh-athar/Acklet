// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  buildCloudFetchInit,
  computeAccountInitials,
  formatAcceptSummary,
  isCloudEntryAccepted,
  normalizeAcceptTokens
} from './cloud-accept-filter';

describe('cloud-accept-filter', () => {
  it('filters entries by wildcard MIME, exact MIME, Google Workspace export MIME, and extensions', () => {
    const img = { isFolder: false, name: 'photo.webp', mimeType: 'image/webp' };
    const pdf = { isFolder: false, name: 'contract.pdf', mimeType: 'application/pdf' };
    const doc = {
      isFolder: false,
      name: 'Notes',
      mimeType: 'application/vnd.google-apps.document'
    };
    const zip = { isFolder: false, name: 'bundle.zip', mimeType: 'application/zip' };
    const folder = { isFolder: true, name: 'Media', mimeType: 'application/vnd.google-apps.folder' };

    expect(isCloudEntryAccepted(folder, ['image/png'])).toBe(true);
    expect(isCloudEntryAccepted(img, ['image/*'])).toBe(true);
    expect(isCloudEntryAccepted(pdf, ['image/*'])).toBe(false);
    expect(isCloudEntryAccepted(pdf, ['image/*', 'application/pdf'])).toBe(true);
    expect(isCloudEntryAccepted(doc, ['docx'])).toBe(true);
    expect(isCloudEntryAccepted(doc, ['application/pdf'])).toBe(true);
    expect(isCloudEntryAccepted(zip, ['.png', 'jpg'])).toBe(false);
  });

  it('normalizes mixed accept lists and formats readable summaries', () => {
    expect(normalizeAcceptTokens(['IMAGE/PNG, .JPG', ' image/png ', 'pdf'])).toEqual([
      'image/png',
      '.jpg',
      'pdf'
    ]);
    expect(formatAcceptSummary(['image/*', 'application/pdf'])).toBe('IMAGE, PDF');
    expect(formatAcceptSummary([])).toBe('all files');
  });

  it('computes initials and attaches Bearer only for non-demo tokens', () => {
    expect(computeAccountInitials('Ada Lovelace', 'ada@gmail.com')).toBe('AL');
    expect(computeAccountInitials('', 'ada@gmail.com')).toBe('AD');

    const demoInit = buildCloudFetchInit(() => 'demo_dev_access_token');
    expect((demoInit.headers as Headers).has('Authorization')).toBe(false);

    const realInit = buildCloudFetchInit(() => 'jwt-123');
    expect((realInit.headers as Headers).get('Authorization')).toBe('Bearer jwt-123');
  });
});
