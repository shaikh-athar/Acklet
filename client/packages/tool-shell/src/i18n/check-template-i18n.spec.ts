import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkTemplateI18n } from '../../../../../scripts/check-template-i18n.mjs';

describe('check-template-i18n CI Guard', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function createTempFixture() {
    const dir = mkdtempSync(join(tmpdir(), 'acklet-i18n-guard-'));
    tempDirs.push(dir);
    return dir;
  }

  it('passes for templates using translation keys cleanly', () => {
    const dir = createTempFixture();
    const baselinePath = join(dir, 'baseline.json');
    writeFileSync(baselinePath, '{}', 'utf8');
    writeFileSync(
      join(dir, 'sample.component.html'),
      `<button type="button" [attr.aria-label]="i18n.t('common.copy')">{{ i18n.t('common.copy') }}</button>`,
      'utf8'
    );

    const res = checkTemplateI18n({ roots: [dir], baselinePath });
    expect(res.ok).toBe(true);
    expect(res.violations).toHaveLength(0);
  });

  it('fails when new hardcoded user-visible text or literal attribute is added to a template', () => {
    const dir = createTempFixture();
    const baselinePath = join(dir, 'baseline.json');
    writeFileSync(baselinePath, '{}', 'utf8');
    writeFileSync(
      join(dir, 'bad.component.html'),
      `<button type="button" title="Copy">Copy Result</button>`,
      'utf8'
    );

    const res = checkTemplateI18n({ roots: [dir], baselinePath });
    expect(res.ok).toBe(false);
    expect(res.violations.length).toBe(1);
    expect(res.violations[0].actual).toBe(2);
    expect(res.violations[0].allowed).toBe(0);
  });
});
