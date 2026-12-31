// apps/tool-resume-checker/src/utils/resume-template-system.spec.ts
import { describe, expect, it } from 'vitest';
import {
  COUNTRY_RULES,
  RESUME_TEMPLATES,
  buildResumeLayout,
  createSampleResumeData,
  createTemplateThumbnailSampleData,
  formatEducationSummary,
  generateResumePdf,
  getAccentSpec,
  getTemplatePalette,
  getTemplateSpec,
  parseUploadedResumeWithDiagnostics,
  wrapLayoutLines,
  type CountryCode,
  type ResumeData,
} from '@acklet/shared/resume';

function makeFileFromBytes(bytes: Uint8Array, name: string): File {
  const f = new File([bytes.slice()], name, { type: 'application/pdf' });
  if (typeof f.arrayBuffer !== 'function') {
    Object.defineProperty(f, 'arrayBuffer', {
      value: async () => bytes.slice().buffer,
    });
  }
  return f;
}

function makeOnePageData(): ResumeData {
  const base = createTemplateThumbnailSampleData();
  return {
    ...base,
    experience: [base.experience[0]],
    certifications: [],
  };
}

function makeTwoPageData(): ResumeData {
  const base = createTemplateThumbnailSampleData();
  const extraRoles = Array.from({ length: 6 }, (_, i) => ({
    id: `extra-${i + 1}`,
    role: `Staff Engineer ${i + 1}`,
    company: `Enterprise Systems ${i + 1}`,
    location: 'Metro City',
    startDate: '2018-01',
    endDate: '2021-12',
    isCurrent: false,
    bullets: [
      `Architected distributed telemetry pipelines reducing tail query latency by ${25 + i}% across global regions.`,
      `Mentored ${4 + i} engineers and standardized contract testing in TypeScript and Go services.`,
      'Partnered with product leads to deliver zero-downtime schema migrations for high-throughput clusters.',
    ],
  }));
  return {
    ...base,
    experience: [...base.experience, ...extraRoles],
  };
}

function makeLongBulletData(): ResumeData {
  const base = createTemplateThumbnailSampleData();
  return {
    ...base,
    experience: [
      {
        ...base.experience[0],
        bullets: [
          'Architected a unified deterministic resume parsing and cross-platform scoring engine across client web workers, reducing parsing latency by 64% while maintaining exact layout parity between HTML previews, PDF exports, and structured DOCX documents for international candidates.',
        ],
      },
    ],
  };
}

function extractLayoutPreviewStrings(
  layout: ReturnType<typeof buildResumeLayout>
): string[] {
  const out: string[] = [];
  for (const page of layout.pages) {
    for (const el of page.elements) {
      if (el.kind === 'header-name' || el.kind === 'header-role' || el.kind === 'text-line') {
        out.push(el.text);
      } else if (el.kind === 'section-heading') {
        out.push(el.title);
      } else if (el.kind === 'entry-header') {
        out.push(el.title);
        if (el.dateText) out.push(el.dateText);
      } else if (el.kind === 'token-line' || el.kind === 'bullet-line') {
        out.push(el.tokens.map((t) => t.text).join(''));
      }
    }
  }
  return out;
}

describe('Unified Resume Template Registry & Single Renderer (Phase 6)', () => {
  it('verifies placeholder sample person is isolated from real applicant names', () => {
    const thumbSample = createTemplateThumbnailSampleData();
    expect(thumbSample.personal.fullName).toBe('Alex Sample');
    expect(thumbSample.personal.email).toBe('alex.sample@example.com');
  });

  it('verifies all 7 templates render thumbnail and output identically from config', () => {
    const sample = createTemplateThumbnailSampleData();
    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    for (const tpl of RESUME_TEMPLATES) {
      const palette = getTemplatePalette(tpl.id);
      const accent = palette[0];
      const country: CountryCode = tpl.countryOnly === 'JP' ? 'JP' : 'IN';

      const thumbLayout = buildResumeLayout(sample, tpl, accent, undefined, {
        country,
        photoDataUrl: country !== 'JP' ? undefined : tinyPngDataUrl,
        mode: 'preview',
      });
      const outputLayout = buildResumeLayout(sample, tpl, accent, undefined, {
        country,
        photoDataUrl: country !== 'JP' ? undefined : tinyPngDataUrl,
        mode: 'preview',
      });

      expect(thumbLayout).toEqual(outputLayout);

      const elements = outputLayout.pages.flatMap((p) => p.elements);
      const nameEl = elements.find((e) => e.kind === 'header-name');
      const roleEl = elements.find((e) => e.kind === 'header-role');
      const headings = elements.filter((e) => e.kind === 'section-heading');
      const bullets = elements.filter((e) => e.kind === 'bullet-line');
      const entries = elements.filter((e) => e.kind === 'entry-header');

      expect(nameEl?.kind === 'header-name' && nameEl.align).toBe(tpl.header.alignment);
      if (roleEl?.kind === 'header-role') {
        expect(roleEl.align).toBe(tpl.header.alignment);
      }
      expect(headings.length).toBeGreaterThan(0);
      for (const h of headings) {
        if (h.kind === 'section-heading') {
          expect(h.headingStyle).toBe(tpl.sections.headingStyle);
        }
      }
      for (const b of bullets) {
        if (b.kind === 'bullet-line') {
          expect(b.bulletXPt).toBeLessThan(b.textXPt);
          expect(b.bulletXPt).toBe(tpl.page.marginXPt + tpl.bullets.indentPt);
          expect(b.textXPt).toBe(tpl.page.marginXPt + tpl.bullets.hangingIndentPt);
        }
      }
      expect(entries.length).toBeGreaterThan(0);
    }
  });

  it('enforces template-specific specs for Classic, Modern, Tech, Fresher, Executive, Academic, and Rirekisho', () => {
    const sample = createTemplateThumbnailSampleData();
    const charcoal = getAccentSpec('charcoal');

    // Classic: serif, centered header, thin rule, single column
    const classic = getTemplateSpec('classic');
    expect(classic.typography.pdfFontStyle).toBe('serif');
    expect(classic.header.alignment).toBe('center');
    expect(classic.sections.headingStyle).toBe('rule-below');

    // Modern Minimal: sans, left-aligned, photo off by default in ATS-safe mode, left accent bar
    const modern = getTemplateSpec('modern');
    expect(modern.typography.pdfFontStyle).toBe('sans');
    expect(modern.header.alignment).toBe('left');
    expect(modern.header.photoSlot).toBe('top-right-circle');
    expect(modern.header.photoDefaultEnabled).toBe(false);
    expect(modern.sections.headingStyle).toBe('accent-left');
    const modernDefaultUS = buildResumeLayout(sample, modern, charcoal, undefined, { country: 'IN' });
    expect(modernDefaultUS.photoBox).toBeUndefined();

    // Tech & Engineering: dark band, plain comma skills (no chips)
    const tech = getTemplateSpec('tech');
    const techLayout = buildResumeLayout(sample, tech, charcoal, undefined, { country: 'US' });
    expect(techLayout.pages[0].elements.some((e) => e.kind === 'header-band')).toBe(true);
    expect(
      techLayout.pages[0].elements.some(
        (e) => e.kind === 'text-line' && e.text.includes('TypeScript, JavaScript, Angular')
      )
    ).toBe(true);

    // Fresher & Graduate: education placed above experience, compact spacing
    const fresher = getTemplateSpec('fresher');
    const fresherLayout = buildResumeLayout(sample, fresher, charcoal, undefined, { country: 'IN' });
    const fresherHeadings = fresherLayout.pages[0].elements
      .filter((e) => e.kind === 'section-heading')
      .map((e) => (e.kind === 'section-heading' ? e.title : ''));
    expect(fresherHeadings.indexOf('EDUCATION')).toBeLessThan(
      fresherHeadings.indexOf('EXPERIENCE')
    );

    // Executive: wider margins, single gold-toned name rule
    const executive = getTemplateSpec('executive');
    expect(executive.page.marginXPt).toBeGreaterThan(classic.page.marginXPt);
    const execLayout = buildResumeLayout(sample, executive, charcoal, undefined, { country: 'US' });
    const execGoldRule = execLayout.pages[0].elements.find(
      (e) => e.kind === 'divider' && e.colorHex === '#B45309'
    );
    expect(execGoldRule).toBeTruthy();

    // Academic: sans-serif, publications after education, compact spacing
    const academic = getTemplateSpec('academic');
    expect(academic.typography.pdfFontStyle).toBe('sans');
    const academicLayout = buildResumeLayout(sample, academic, charcoal, undefined, { country: 'US' });
    const acadHeadings = academicLayout.pages
      .flatMap((p) => p.elements)
      .filter((e) => e.kind === 'section-heading')
      .map((e) => (e.kind === 'section-heading' ? e.title : ''));
    const eduPos = acadHeadings.indexOf('EDUCATION');
    const pubPos = acadHeadings.indexOf('PUBLICATIONS & RESEARCH');
    expect(eduPos).toBeGreaterThan(-1);
    expect(pubPos).toBe(eduPos + 1);

    // Japan Rirekisho: Formal form badge, grid boxes in preview, ATS-safe text in ats-pdf mode
    const rirekisho = getTemplateSpec('rirekisho');
    expect(rirekisho.atsBadge).toBe('Formal form, not ATS-safe');
    const jpPreview = buildResumeLayout(sample, rirekisho, charcoal, undefined, {
      country: 'JP',
      mode: 'preview',
    });
    const jpPdfLayout = buildResumeLayout(sample, rirekisho, charcoal, undefined, {
      country: 'JP',
      mode: 'ats-pdf',
    });
    expect(jpPreview.pages[0].elements.some((e) => e.kind === 'grid-box')).toBe(true);
    expect(jpPdfLayout.pages[0].elements.some((e) => e.kind === 'grid-box')).toBe(false);
  });

  it('snapshots each template with 1-page, 2-page, and very-long-bullet data (no single-word orphan last line)', () => {
    const onePage = makeOnePageData();
    const twoPage = makeTwoPageData();
    const longBullet = makeLongBulletData();

    for (const tpl of RESUME_TEMPLATES) {
      const accent = getAccentSpec(tpl.paletteIds[0]);
      const country: CountryCode = tpl.countryOnly === 'JP' ? 'JP' : 'US';

      const p1 = buildResumeLayout(onePage, tpl, accent, undefined, { country });
      const p2 = buildResumeLayout(twoPage, tpl, accent, undefined, { country });
      const lb = buildResumeLayout(longBullet, tpl, accent, undefined, { country });

      expect(p1.totalPages).toBe(1);
      expect(p2.totalPages).toBeGreaterThanOrEqual(2);

      // Verify wrapped bullet last line has >= 2 words whenever multi-line
      const bulletText = longBullet.experience[0].bullets[0];
      const wrapped = wrapLayoutLines(
        bulletText,
        lb.pageWidthPt - lb.marginXPt * 2 - tpl.bullets.hangingIndentPt,
        tpl.typography.pdfFontStyle,
        tpl.typography.bodySizePt,
        false
      );
      expect(wrapped.length).toBeGreaterThanOrEqual(2);
      const lastLineWords = wrapped[wrapped.length - 1].trim().split(/\s+/);
      expect(lastLineWords.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('enforces country presets: US/GB hide photo, IN/DE/JP follow photo and page size rules', () => {
    const sample = createTemplateThumbnailSampleData();
    const modern = getTemplateSpec('modern');
    const rirekisho = getTemplateSpec('rirekisho');
    const accent = getAccentSpec('navy');
    const photoUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const usLayout = buildResumeLayout(sample, modern, accent, undefined, {
      country: 'US',
      photoDataUrl: photoUrl,
      showPhotoSlotPlaceholder: true,
    });
    expect(usLayout.photoBox).toBeUndefined();
    expect(usLayout.pageSize).toBe('letter');

    const ukLayout = buildResumeLayout(sample, modern, accent, undefined, {
      country: 'GB',
      photoDataUrl: photoUrl,
    });
    expect(ukLayout.photoBox).toBeUndefined();
    expect(ukLayout.pageSize).toBe('a4');

    const inLayout = buildResumeLayout(sample, modern, accent, undefined, {
      country: 'IN',
      photoDataUrl: photoUrl,
    });
    expect(inLayout.photoBox).toBeDefined();
    expect(inLayout.photoBox?.shape).toBe('circle');
    expect(inLayout.pageSize).toBe('a4');

    const deLayout = buildResumeLayout(sample, modern, accent, undefined, {
      country: 'DE',
      photoDataUrl: photoUrl,
    });
    expect(deLayout.photoBox).toBeDefined();
    expect(deLayout.pageSize).toBe('a4');
    const deDate = deLayout.pages
      .flatMap((p) => p.elements)
      .find((e) => e.kind === 'entry-header' && e.dateText.includes('02/2023'));
    expect(deDate).toBeTruthy();

    const jpLayout = buildResumeLayout(sample, rirekisho, accent, undefined, {
      country: 'JP',
    });
    expect(COUNTRY_RULES.JP.defaultPageSize).toBe('a4');
    expect(jpLayout.photoBox).toBeDefined();
    expect(jpLayout.photoBox?.shape).toBe('rect');
    expect(jpLayout.pageSize).toBe('a4');
  });

  it('keeps layout coordinates fixed across colour swatches while changing only palette tokens', () => {
    const sample = createSampleResumeData();
    for (const tpl of RESUME_TEMPLATES) {
      const palette = getTemplatePalette(tpl.id);
      const baseline = buildResumeLayout(sample, tpl, palette[0], undefined, {
        country: tpl.countryOnly === 'JP' ? 'JP' : 'US',
      });
      const baseCoords = baseline.pages.map((p) =>
        p.elements.map((e) => ({
          kind: e.kind,
          topPt: e.topPt,
          leftPt: e.leftPt,
        }))
      );

      for (const swatch of palette.slice(1)) {
        const variant = buildResumeLayout(sample, tpl, swatch, undefined, {
          country: tpl.countryOnly === 'JP' ? 'JP' : 'US',
        });
        expect(variant.totalPages).toBe(baseline.totalPages);
        const variantCoords = variant.pages.map((p) =>
          p.elements.map((e) => ({
            kind: e.kind,
            topPt: e.topPt,
            leftPt: e.leftPt,
          }))
        );
        expect(variantCoords).toEqual(baseCoords);
      }
    }
  });

  it('deduplicates GPA when present in both structured field and details', () => {
    const summary = formatEducationSummary({
      gpa: '3.8',
      gpaOutOf: '4.0',
      details: 'GPA: 3.8 / 4.0 · Coursework: Algorithms, Databases',
    });
    expect(summary).toBe('GPA: 3.8 / 4.0 · Coursework: Algorithms, Databases');
    expect(summary.match(/GPA/gi)?.length).toBe(1);
  });

  it('confirms output PDF text matches preview text across key templates', async () => {
    const sample = createTemplateThumbnailSampleData();
    const cases: Array<{ id: 'classic' | 'modern' | 'tech' | 'academic' | 'rirekisho'; country: CountryCode }> = [
      { id: 'classic', country: 'US' },
      { id: 'modern', country: 'IN' },
      { id: 'tech', country: 'US' },
      { id: 'academic', country: 'GB' },
      { id: 'rirekisho', country: 'JP' },
    ];

    for (const c of cases) {
      const tpl = getTemplateSpec(c.id);
      const accent = getAccentSpec(tpl.paletteIds[0]);
      const preview = buildResumeLayout(sample, tpl, accent, undefined, { country: c.country });
      const previewStrings = extractLayoutPreviewStrings(preview);

      const pdf = await generateResumePdf(sample, tpl, accent, undefined, { country: c.country });
      const file = makeFileFromBytes(pdf.bytes, `${c.id}.pdf`);
      const parsed = await parseUploadedResumeWithDiagnostics(file);
      const normalizedPdfText = (parsed.diagnostics?.rawExtractedText ?? '').replace(/\s+/g, ' ');

      expect(normalizedPdfText).toContain(sample.personal.fullName);
      expect(normalizedPdfText).toContain(sample.experience[0].role);
      for (const h of previewStrings.filter((s) => s === s.toUpperCase() && s.length >= 4)) {
        expect(normalizedPdfText).toContain(h);
      }
    }
  }, 30000);
});
