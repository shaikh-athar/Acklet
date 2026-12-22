import { describe, it, expect } from 'vitest';
import { matchOperationSearch, normalizeSearchQuery } from './index';

describe('matchOperationSearch (Pure Keyword Matcher)', () => {
  it('normalizes case, punctuation, arrows, size units, and whitespace', () => {
    expect(normalizeSearchQuery('  Compress-Image to 10KB!!  ')).toBe('compress image to 10 kb');
    expect(normalizeSearchQuery('PNG → JPG?')).toBe('png to jpg');
    expect(normalizeSearchQuery('  PDF -> Word  ')).toBe('pdf to word');
  });

  it('returns direct operation redirect on exact and normalized matches', () => {
    const exact = matchOperationSearch('compress image to 10 kb');
    expect(exact.outcome).toBe('operation');
    if (exact.outcome === 'operation') {
      expect(exact.operation.operationSlug).toBe('compress-image-to-10-kb');
      expect(exact.url).toContain('/image-compressor/compress-image-to-10-kb');
    }

    const compact = matchOperationSearch('  COMPRESS IMAGE TO 10KB!! ');
    expect(compact.outcome).toBe('operation');
    if (compact.outcome === 'operation') {
      expect(compact.operation.operationSlug).toBe('compress-image-to-10-kb');
    }

    const arrowQuery = matchOperationSearch('PNG -> JPG');
    expect(arrowQuery.outcome).toBe('operation');
    if (arrowQuery.outcome === 'operation') {
      expect(arrowQuery.operation.operationSlug).toBe('png-to-jpg');
    }
  });

  it('returns direct operation redirect on strong partial/token matches', () => {
    const res = matchOperationSearch('green card photo 600x600');
    expect(res.outcome).toBe('operation');
    if (res.outcome === 'operation') {
      expect(res.operation.operationSlug).toBe('us-dv-lottery-photo');
    }
  });

  it('returns tool base page when query matches the tool without a specific operation', () => {
    const res = matchOperationSearch('image compressor');
    expect(res.outcome).toBe('tool');
    if (res.outcome === 'tool') {
      expect(res.tool.slug).toBe('image-compressor');
      expect(res.url).toContain('/image-compressor');
    }

    const fc = matchOperationSearch('file converter');
    expect(fc.outcome).toBe('tool');
    if (fc.outcome === 'tool') {
      expect(fc.tool.slug).toBe('file-converter');
    }
  });

  it('returns disambiguation list (max 5) instead of guessing on ambiguous queries', () => {
    const res = matchOperationSearch('to pdf');
    expect(res.outcome).toBe('disambiguate');
    expect(res.matches.length).toBeGreaterThanOrEqual(2);
    expect(res.matches.length).toBeLessThanOrEqual(5);

    const compressRes = matchOperationSearch('compress image');
    expect(compressRes.outcome).toBe('disambiguate');
    expect(compressRes.matches.length).toBeLessThanOrEqual(5);
  });

  it('returns none on unmatched queries without redirecting', () => {
    const res = matchOperationSearch('quantum warp drive analyzer');
    expect(res.outcome).toBe('none');
    expect(res.matches).toEqual([]);

    const empty = matchOperationSearch('   ');
    expect(empty.outcome).toBe('none');
  });
});
