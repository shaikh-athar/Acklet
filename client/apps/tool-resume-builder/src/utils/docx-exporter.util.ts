// apps/tool-resume-builder/src/utils/docx-exporter.util.ts
import JSZip from 'jszip';
import type {
  CountryCode,
  CoverLetterDraft,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from '../models/resume.models';
import {
  getCountryRule,
  getCountrySectionHeading,
  getRirekishoNoteLines,
  shouldRenderPhoto,
} from '../config/country-rules.config';
import { formatEducationSummary } from '../config/templates.config';
import { formatDateRange, formatMonthYear } from './date-format.util';
import { stripLeadingBullet } from './text-sanitize.util';
import { formatShortLinkLabel, isValidUrl, normalizeUrlForHref } from './validation.util';

interface DocxRel {
  id: string;
  target: string;
  type: 'hyperlink' | 'image';
  targetMode?: 'External';
}

function decodeDocxImage(
  dataUrl: string
): { ext: 'png' | 'jpg'; contentType: string; bytes: Uint8Array } | null {
  const match = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const rawType = match[1].toLowerCase();
  const ext: 'png' | 'jpg' = rawType === 'png' ? 'png' : 'jpg';
  const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';
  try {
    if (typeof atob === 'function') {
      const bin = atob(match[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { ext, contentType, bytes };
    }
    if (typeof Buffer !== 'undefined') {
      return { ext, contentType, bytes: new Uint8Array(Buffer.from(match[2], 'base64')) };
    }
  } catch {
    return null;
  }
  return null;
}

interface InlineRun {
  text: string;
  href?: string;
  bold?: boolean;
  italic?: boolean;
  sizeHalfPt?: number;
  colorHex?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeXmlText(value: string): string {
  // Strip XML 1.0 disallowed control characters while keeping valid Unicode
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

/**
 * Generates an ATS-friendly single-column .docx document using JSZip with
 * real clickable OOXML hyperlinks for email, phone, LinkedIn, portfolio, projects, and certs.
 */
export async function generateResumeDocx(
  data: ResumeData,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  pageSize?: ResumePageSize,
  options?: {
    sectionOrder?: ResumeSectionKey[];
    country?: CountryCode;
    showFullUrls?: boolean;
    photoDataUrl?: string;
  }
): Promise<Uint8Array> {
  const country = options?.country ?? 'US';
  const sectionOrder = options?.sectionOrder ?? template.sectionOrder;
  const showFullUrls = Boolean(options?.showFullUrls);
  const rule = getCountryRule(country);
  const resolvedPageSize = pageSize ?? rule.defaultPageSize;
  const accentHex = accent.hex.replace('#', '').toUpperCase();
  const darkHex = '18181B';
  const mutedHex = '52525B';
  const linkHex = accentHex;

  const fontName =
    template.pdfFontStyle === 'serif'
      ? 'Times New Roman'
      : template.fontFamilyLabel.startsWith('Calibri')
        ? 'Calibri'
        : 'Arial';

  const bodyHalfPt = Math.round(template.bodySizePt * 2);
  const smallHalfPt = bodyHalfPt - 2;
  const rels: DocxRel[] = [];

  const registerLink = (href: string): string => {
    const existing = rels.find((r) => r.type === 'hyperlink' && r.target === href);
    if (existing) return existing.id;
    const id = `rId${rels.length + 1}`;
    rels.push({ id, target: href, type: 'hyperlink', targetMode: 'External' });
    return id;
  };

  const renderRunXml = (run: InlineRun): string => {
    const cleanText = escapeXml(sanitizeXmlText(run.text));
    const color = (run.href ? linkHex : run.colorHex) ?? darkHex;
    const sz = run.sizeHalfPt ?? bodyHalfPt;
    const rPr = [
      `<w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:cs="${fontName}"/>`,
      run.bold ? '<w:b/>' : '',
      run.italic ? '<w:i/>' : '',
      run.href ? '<w:u w:val="single"/>' : '',
      `<w:color w:val="${color}"/>`,
      `<w:sz w:val="${sz}"/>`,
      `<w:szCs w:val="${sz}"/>`,
    ]
      .filter(Boolean)
      .join('');

    const inner = `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${cleanText}</w:t></w:r>`;
    if (run.href) {
      const rId = registerLink(run.href);
      return `<w:hyperlink r:id="${rId}">${inner}</w:hyperlink>`;
    }
    return inner;
  };

  const renderParagraph = (
    runs: InlineRun[],
    opts?: {
      align?: 'left' | 'center' | 'right';
      spaceBefore?: number;
      spaceAfter?: number;
      bottomBorderHex?: string;
      rightTabStopTwips?: number;
      leftIndentTwips?: number;
      hangingTwips?: number;
    }
  ): string => {
    const pPrParts: string[] = [];
    if (opts?.align) {
      pPrParts.push(`<w:jc w:val="${opts.align}"/>`);
    }
    if (opts?.bottomBorderHex) {
      pPrParts.push(
        `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="3" w:color="${opts.bottomBorderHex}"/></w:pBdr>`
      );
    }
    if (opts?.rightTabStopTwips) {
      pPrParts.push(
        `<w:tabs><w:tab w:val="right" w:pos="${opts.rightTabStopTwips}"/></w:tabs>`
      );
    }
    if (opts?.leftIndentTwips || opts?.hangingTwips) {
      pPrParts.push(
        `<w:ind w:left="${opts.leftIndentTwips ?? 0}" w:hanging="${opts.hangingTwips ?? 0}"/>`
      );
    }
    pPrParts.push(
      `<w:spacing w:before="${opts?.spaceBefore ?? 0}" w:after="${opts?.spaceAfter ?? 60}" w:line="264" w:lineRule="auto"/>`
    );

    const pPr = `<w:pPr>${pPrParts.join('')}</w:pPr>`;
    return `<w:p>${pPr}${runs.map(renderRunXml).join('')}</w:p>`;
  };

  const contentWidthTwips = resolvedPageSize === 'a4' ? 11906 - 1440 : 12240 - 1440;
  const paragraphs: string[] = [];
  const headerAlign = template.headerAlign === 'center' ? 'center' : 'left';
  const embeddedPhoto =
    template.header.photoSlot !== 'none' && shouldRenderPhoto(rule, options?.photoDataUrl)
      ? decodeDocxImage(options!.photoDataUrl!)
      : null;

  // Header block (inline body, not OOXML header frame, for reliable ATS parsing)
  const headerParagraphs: string[] = [];
  headerParagraphs.push(
    renderParagraph(
      [
        {
          text: data.personal.fullName.trim() || 'Your Name',
          bold: true,
          sizeHalfPt: 36,
          colorHex: accentHex,
        },
      ],
      { align: headerAlign, spaceAfter: 40 }
    )
  );

  if (data.personal.targetRole.trim()) {
    headerParagraphs.push(
      renderParagraph(
        [
          {
            text: data.personal.targetRole.trim(),
            sizeHalfPt: 22,
            colorHex: mutedHex,
          },
        ],
        { align: headerAlign, spaceAfter: 60 }
      )
    );
  }

  const contactTokens: Array<{ text: string; href?: string }> = [];
  if (data.personal.email.trim()) {
    contactTokens.push({ text: data.personal.email.trim() });
  }
  if (rule.personalFields.phone.visibility !== 'hidden' && data.personal.phone.trim()) {
    contactTokens.push({ text: data.personal.phone.trim() });
  }
  if (rule.personalFields.city.visibility !== 'hidden' && data.personal.city.trim()) {
    contactTokens.push({ text: data.personal.city.trim() });
  }
  if (data.personal.linkedin.trim()) {
    contactTokens.push({
      text: formatShortLinkLabel(data.personal.linkedin, 'linkedin', undefined, showFullUrls),
      href: isValidUrl(data.personal.linkedin) ? normalizeUrlForHref(data.personal.linkedin) : undefined,
    });
  }
  if (data.personal.portfolio.trim()) {
    contactTokens.push({
      text: formatShortLinkLabel(data.personal.portfolio, 'portfolio', undefined, showFullUrls),
      href: isValidUrl(data.personal.portfolio) ? normalizeUrlForHref(data.personal.portfolio) : undefined,
    });
  }

  if (contactTokens.length > 0) {
    const contactRuns: InlineRun[] = [];
    contactTokens.forEach((tok, idx) => {
      if (idx > 0) {
        contactRuns.push({ text: '  |  ', sizeHalfPt: smallHalfPt, colorHex: mutedHex });
      }
      contactRuns.push({
        text: tok.text,
        href: tok.href,
        sizeHalfPt: smallHalfPt,
        colorHex: mutedHex,
      });
    });
    headerParagraphs.push(
      renderParagraph(contactRuns, {
        align: headerAlign,
        spaceAfter: 80,
      })
    );
  }

  if (embeddedPhoto) {
    const photoRelId = `rId${rels.length + 1}`;
    rels.push({ id: photoRelId, target: `media/photo.${embeddedPhoto.ext}`, type: 'image' });
    const photoWidthTwips = 1320;
    const textWidthTwips = contentWidthTwips - photoWidthTwips;
    const cxEmu = 736600; // ~58pt
    const cyEmu = 939800; // ~74pt
    const photoDrawingXml = `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="0" w:after="40"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cxEmu}" cy="${cyEmu}"/><wp:docPr id="1" name="Profile Photo"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="photo.${embeddedPhoto.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${photoRelId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    paragraphs.push(
      `<w:tbl><w:tblPr><w:tblW w:w="${contentWidthTwips}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="single" w:sz="6" w:space="4" w:color="CBD5E1"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${textWidthTwips}"/><w:gridCol w:w="${photoWidthTwips}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${textWidthTwips}" w:type="dxa"/></w:tcPr>${headerParagraphs.join('')}</w:tc><w:tc><w:tcPr><w:tcW w:w="${photoWidthTwips}" w:type="dxa"/></w:tcPr>${photoDrawingXml}</w:tc></w:tr></w:tbl>`
    );
  } else {
    paragraphs.push(...headerParagraphs);
    paragraphs.push(
      renderParagraph([], { spaceBefore: 0, spaceAfter: 100, bottomBorderHex: 'CBD5E1' })
    );
  }

  const pushHeading = (key: ResumeSectionKey) => {
    paragraphs.push(
      renderParagraph(
        [
          {
            text: getCountrySectionHeading(country, key).toUpperCase(),
            bold: true,
            sizeHalfPt: bodyHalfPt + 1,
            colorHex: accentHex,
          },
        ],
        { spaceBefore: 160, spaceAfter: 60, bottomBorderHex: accentHex }
      )
    );
  };

  for (const section of sectionOrder) {
    if (section === 'summary' && data.summary.trim()) {
      pushHeading('summary');
      paragraphs.push(renderParagraph([{ text: data.summary.trim() }], { spaceAfter: 80 }));
    }

    if (section === 'skills' && data.skills.length > 0) {
      pushHeading('skills');
      paragraphs.push(renderParagraph([{ text: data.skills.join(', ') }], { spaceAfter: 80 }));
    }

    if (section === 'experience' && data.experience.length > 0) {
      pushHeading('experience');
      for (const exp of data.experience) {
        const range = formatDateRange(exp.startDate, exp.endDate, exp.isCurrent, country);
        const titleRuns: InlineRun[] = [{ text: exp.role.trim() || 'Role', bold: true }];
        if (range) {
          titleRuns.push({ text: `\t${range}`, sizeHalfPt: smallHalfPt, colorHex: mutedHex });
        }
        paragraphs.push(
          renderParagraph(titleRuns, {
            spaceBefore: 80,
            spaceAfter: 20,
            rightTabStopTwips: contentWidthTwips,
          })
        );

        const sub = [exp.company.trim(), exp.location.trim()].filter(Boolean).join(' \u00B7 ');
        if (sub) {
          paragraphs.push(
            renderParagraph(
              [{ text: sub, italic: true, sizeHalfPt: smallHalfPt, colorHex: mutedHex }],
              { spaceAfter: 40 }
            )
          );
        }

        for (const rawBullet of exp.bullets) {
          const clean = stripLeadingBullet(rawBullet);
          if (!clean) continue;
          paragraphs.push(
            renderParagraph(
              [
                { text: '\u2022  ', colorHex: accentHex },
                { text: clean },
              ],
              { leftIndentTwips: 280, hangingTwips: 180, spaceAfter: 30 }
            )
          );
        }
      }
    }

    if (section === 'projects' && data.projects.length > 0) {
      pushHeading('projects');
      for (const proj of data.projects) {
        const range = formatDateRange(proj.startDate, proj.endDate, proj.isCurrent, country);
        const titleRuns: InlineRun[] = [{ text: proj.name.trim() || 'Project', bold: true }];
        if (range) {
          titleRuns.push({ text: `\t${range}`, sizeHalfPt: smallHalfPt, colorHex: mutedHex });
        }
        paragraphs.push(
          renderParagraph(titleRuns, {
            spaceBefore: 80,
            spaceAfter: 20,
            rightTabStopTwips: contentWidthTwips,
          })
        );

        const subRuns: InlineRun[] = [];
        if (proj.techStack.trim()) {
          subRuns.push({
            text: proj.techStack.trim(),
            italic: true,
            sizeHalfPt: smallHalfPt,
            colorHex: mutedHex,
          });
        }
        if (proj.link.trim()) {
          if (subRuns.length > 0) {
            subRuns.push({ text: ' | ', sizeHalfPt: smallHalfPt, colorHex: mutedHex });
          }
          subRuns.push({
            text: formatShortLinkLabel(proj.link, 'project', proj.name, showFullUrls),
            href: isValidUrl(proj.link) ? normalizeUrlForHref(proj.link) : undefined,
            italic: true,
            sizeHalfPt: smallHalfPt,
          });
        }
        if (subRuns.length > 0) {
          paragraphs.push(renderParagraph(subRuns, { spaceAfter: 40 }));
        }

        for (const rawBullet of proj.bullets) {
          const clean = stripLeadingBullet(rawBullet);
          if (!clean) continue;
          paragraphs.push(
            renderParagraph(
              [
                { text: '\u2022  ', colorHex: accentHex },
                { text: clean },
              ],
              { leftIndentTwips: 280, hangingTwips: 180, spaceAfter: 30 }
            )
          );
        }
      }
    }

    if (section === 'education' && data.education.length > 0) {
      pushHeading('education');
      for (const edu of data.education) {
        const range = formatDateRange(edu.startDate, edu.endDate, edu.isCurrent, country);
        const titleRuns: InlineRun[] = [{ text: edu.degree.trim() || 'Degree', bold: true }];
        if (range) {
          titleRuns.push({ text: `\t${range}`, sizeHalfPt: smallHalfPt, colorHex: mutedHex });
        }
        paragraphs.push(
          renderParagraph(titleRuns, {
            spaceBefore: 80,
            spaceAfter: 20,
            rightTabStopTwips: contentWidthTwips,
          })
        );

        const school = [edu.school.trim(), edu.location.trim()].filter(Boolean).join(' \u00B7 ');
        if (school) {
          paragraphs.push(
            renderParagraph(
              [{ text: school, italic: true, sizeHalfPt: smallHalfPt, colorHex: mutedHex }],
              { spaceAfter: 30 }
            )
          );
        }

        const eduMeta = formatEducationSummary(edu);
        if (eduMeta) {
          paragraphs.push(
            renderParagraph([{ text: eduMeta, sizeHalfPt: smallHalfPt }], { spaceAfter: 40 })
          );
        }
      }
    }

    if (section === 'certifications' && data.certifications.length > 0) {
      pushHeading('certifications');
      for (const cert of data.certifications) {
        const metaParts = [
          cert.name.trim(),
          cert.issuer.trim(),
          formatMonthYear(cert.issueDate, country),
          cert.credentialId.trim() ? `ID: ${cert.credentialId.trim()}` : '',
        ].filter(Boolean);
        const url = (cert.credentialUrl ?? '').trim();
        if (metaParts.length === 0 && !url) continue;

        const certRuns: InlineRun[] = [{ text: '\u2022  ', colorHex: accentHex }];
        if (metaParts.length > 0) {
          certRuns.push({ text: metaParts.join('  |  ') });
        }
        if (url) {
          if (metaParts.length > 0) {
            certRuns.push({ text: '  |  ', colorHex: mutedHex });
          }
          certRuns.push({
            text: formatShortLinkLabel(url, 'certification', cert.name, showFullUrls),
            href: isValidUrl(url) ? normalizeUrlForHref(url) : undefined,
          });
        }
        paragraphs.push(
          renderParagraph(certRuns, {
            leftIndentTwips: 280,
            hangingTwips: 180,
            spaceAfter: 30,
          })
        );
      }
    }
  }

  const jpItems = getRirekishoNoteLines(rule, data);
  if (jpItems.length > 0) {
    paragraphs.push(
      renderParagraph(
        [
          {
            text: 'RIREKISHO NOTES',
            bold: true,
            sizeHalfPt: bodyHalfPt + 1,
            colorHex: accentHex,
          },
        ],
        { spaceBefore: 160, spaceAfter: 60, bottomBorderHex: accentHex }
      )
    );
    for (const item of jpItems) {
      paragraphs.push(
        renderParagraph(
          [
            { text: '\u2022  ', colorHex: accentHex },
            { text: item },
          ],
          { leftIndentTwips: 280, hangingTwips: 180, spaceAfter: 30 }
        )
      );
    }
  }

  const pgW = resolvedPageSize === 'a4' ? 11906 : 12240;
  const pgH = resolvedPageSize === 'a4' ? 16838 : 15840;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="${pgW}" w:h="${pgH}"/>
      <w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels
    .map((r) =>
      r.type === 'image'
        ? `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${escapeXml(r.target)}"/>`
        : `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(r.target)}" TargetMode="External"/>`
    )
    .join('\n  ')}
</Relationships>`;

  const imageContentTypeDefault = embeddedPhoto
    ? `\n  <Default Extension="${embeddedPhoto.ext}" ContentType="${embeddedPhoto.contentType}"/>`
    : '';

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>${imageContentTypeDefault}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/document.xml', documentXml);
  zip.file('word/_rels/document.xml.rels', docRelsXml);
  if (embeddedPhoto) {
    zip.file(`word/media/photo.${embeddedPhoto.ext}`, embeddedPhoto.bytes);
  }

  return zip.generateAsync({ type: 'uint8array' });
}

/**
 * Generates an editable single-column .docx cover letter matching the active resume's typography & page size.
 */
export async function generateCoverLetterDocx(
  data: ResumeData,
  draft: CoverLetterDraft,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  pageSize: ResumePageSize = 'letter'
): Promise<Uint8Array> {
  const accentHex = accent.hex.replace('#', '').toUpperCase();
  const darkHex = '18181B';
  const mutedHex = '52525B';
  const fontName =
    template.pdfFontStyle === 'serif'
      ? 'Times New Roman'
      : template.fontFamilyLabel.startsWith('Calibri')
        ? 'Calibri'
        : 'Arial';

  const mkRun = (text: string, sizeHalfPt: number, color: string, bold = false): string =>
    `<w:r><w:rPr><w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:cs="${fontName}"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${sizeHalfPt}"/><w:szCs w:val="${sizeHalfPt}"/></w:rPr><w:t xml:space="preserve">${escapeXml(sanitizeXmlText(text))}</w:t></w:r>`;

  const parts: string[] = [];
  if (data.personal.fullName.trim()) {
    parts.push(`<w:p><w:pPr><w:spacing w:after="60"/></w:pPr>${mkRun(data.personal.fullName.trim(), 34, accentHex, true)}</w:p>`);
  }
  const contact = [data.personal.targetRole, data.personal.email, data.personal.phone, data.personal.city]
    .map((v) => v.trim())
    .filter(Boolean)
    .join('  |  ');
  if (contact) {
    parts.push(
      `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="${accentHex}"/></w:pBdr><w:spacing w:after="200"/></w:pPr>${mkRun(contact, 19, mutedHex)}</w:p>`
    );
  }

  for (const para of draft.paragraphs) {
    const lines = para.split(/\r?\n/);
    const runs = lines.flatMap((line, i) =>
      i === 0 ? [mkRun(line, 21, darkHex)] : [`<w:r><w:br/></w:r>`, mkRun(line, 21, darkHex)]
    );
    parts.push(`<w:p><w:pPr><w:spacing w:after="160" w:line="280" w:lineRule="auto"/></w:pPr>${runs.join('')}</w:p>`);
  }

  const pgW = pageSize === 'a4' ? 11906 : 12240;
  const pgH = pageSize === 'a4' ? 16838 : 15840;

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="${pgW}" w:h="${pgH}"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/document.xml', docXml);
  return zip.generateAsync({ type: 'uint8array' });
}
