// apps/tool-resume-builder/src/utils/txt-exporter.util.ts
import type {
  CountryCode,
  ResumeAccentSpec,
  ResumeData,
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
import { formatShortLinkLabel, isValidUrl, normalizeUrlForDisplay, normalizeUrlForHref } from './validation.util';

/**
 * Produces an ATS-safe plain text (.txt) fallback with single-column flow,
 * country-aware standard section headings, consistent dates, and plain hyphen bullets.
 */
export function buildPlainTextResume(
  data: ResumeData,
  template: ResumeTemplateSpec,
  sectionOrder: ResumeSectionKey[] = template.sectionOrder,
  country: CountryCode = 'US'
): string {
  const lines: string[] = [];

  if (data.personal.fullName.trim()) {
    lines.push(data.personal.fullName.trim().toUpperCase());
  }
  if (data.personal.targetRole.trim()) {
    lines.push(data.personal.targetRole.trim());
  }

  const rule = getCountryRule(country);
  const contactParts = [
    data.personal.email.trim(),
    rule.personalFields.phone.visibility !== 'hidden' ? data.personal.phone.trim() : '',
    rule.personalFields.city.visibility !== 'hidden' ? data.personal.city.trim() : '',
    data.personal.linkedin.trim() ? normalizeUrlForDisplay(data.personal.linkedin) : '',
    data.personal.portfolio.trim() ? normalizeUrlForDisplay(data.personal.portfolio) : '',
  ].filter(Boolean);

  if (contactParts.length > 0) {
    lines.push(contactParts.join(' | '));
  }

  const pushHeading = (key: ResumeSectionKey) => {
    const title = getCountrySectionHeading(country, key).toUpperCase();
    lines.push('');
    lines.push(title);
    lines.push('-'.repeat(Math.max(title.length, 24)));
  };

  for (const section of sectionOrder) {
    if (section === 'summary' && data.summary.trim()) {
      pushHeading('summary');
      lines.push(data.summary.trim());
    }

    if (section === 'experience' && data.experience.length > 0) {
      pushHeading('experience');
      data.experience.forEach((exp, idx) => {
        if (idx > 0) lines.push('');
        const titleLine = [exp.role.trim(), exp.company.trim()].filter(Boolean).join(' - ');
        if (titleLine) lines.push(titleLine);
        const metaLine = [
          formatDateRange(exp.startDate, exp.endDate, exp.isCurrent, country),
          exp.location.trim(),
        ]
          .filter(Boolean)
          .join(' | ');
        if (metaLine) lines.push(metaLine);
        for (const bullet of exp.bullets) {
          const clean = stripLeadingBullet(bullet);
          if (clean) lines.push(`- ${clean}`);
        }
      });
    }

    if (section === 'education' && data.education.length > 0) {
      pushHeading('education');
      data.education.forEach((edu, idx) => {
        if (idx > 0) lines.push('');
        const titleLine = [edu.degree.trim(), edu.school.trim()].filter(Boolean).join(' - ');
        if (titleLine) lines.push(titleLine);
        const metaLine = [
          formatDateRange(edu.startDate, edu.endDate, edu.isCurrent, country),
          edu.location.trim(),
        ]
          .filter(Boolean)
          .join(' | ');
        if (metaLine) lines.push(metaLine);
        const eduMeta = formatEducationSummary(edu);
        if (eduMeta) lines.push(eduMeta);
      });
    }

    if (section === 'skills' && data.skills.length > 0) {
      pushHeading('skills');
      lines.push(data.skills.join(', '));
    }

    if (section === 'projects' && data.projects.length > 0) {
      pushHeading('projects');
      data.projects.forEach((proj, idx) => {
        if (idx > 0) lines.push('');
        const header = [proj.name.trim(), proj.techStack.trim()].filter(Boolean).join(' | ');
        if (header) lines.push(header);
        const meta = [
          formatDateRange(proj.startDate, proj.endDate, proj.isCurrent, country),
          proj.link.trim() ? normalizeUrlForDisplay(proj.link) : '',
        ]
          .filter(Boolean)
          .join(' | ');
        if (meta) lines.push(meta);
        for (const bullet of proj.bullets) {
          const clean = stripLeadingBullet(bullet);
          if (clean) lines.push(`- ${clean}`);
        }
      });
    }

    if (section === 'certifications' && data.certifications.length > 0) {
      pushHeading('certifications');
      for (const cert of data.certifications) {
        const parts = [
          cert.name.trim(),
          cert.issuer.trim(),
          formatMonthYear(cert.issueDate, country),
          cert.credentialId.trim() ? `ID: ${cert.credentialId.trim()}` : '',
          (cert.credentialUrl ?? '').trim() ? normalizeUrlForDisplay(cert.credentialUrl ?? '') : '',
        ].filter(Boolean);
        if (parts.length > 0) lines.push(`- ${parts.join(' | ')}`);
      }
    }
  }

  const jpItems = getRirekishoNoteLines(rule, data);
  if (jpItems.length > 0) {
    lines.push('');
    lines.push('RIREKISHO NOTES');
    lines.push('-'.repeat(24));
    for (const item of jpItems) {
      lines.push(`- ${item}`);
    }
  }

  return lines.join('\n').trim() + '\n';
}

function escHtml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Produces a standalone, ATS-friendly single-column HTML resume with clickable links.
 */
export function buildHtmlResume(
  data: ResumeData,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  sectionOrder: ResumeSectionKey[] = template.sectionOrder,
  country: CountryCode = 'US',
  showFullUrls = false,
  photoDataUrl = ''
): string {
  const rule = getCountryRule(country);
  const showPhoto = shouldRenderPhoto(rule, photoDataUrl);
  const contactLinks: string[] = [];
  if (data.personal.email.trim()) {
    contactLinks.push(escHtml(data.personal.email.trim()));
  }
  if (rule.personalFields.phone.visibility !== 'hidden' && data.personal.phone.trim()) {
    contactLinks.push(escHtml(data.personal.phone.trim()));
  }
  if (rule.personalFields.city.visibility !== 'hidden' && data.personal.city.trim()) {
    contactLinks.push(escHtml(data.personal.city.trim()));
  }
  if (data.personal.linkedin.trim()) {
    const label = formatShortLinkLabel(data.personal.linkedin, 'linkedin', undefined, showFullUrls);
    if (isValidUrl(data.personal.linkedin)) {
      contactLinks.push(
        `<a href="${escHtml(normalizeUrlForHref(data.personal.linkedin))}" target="_blank" rel="noopener noreferrer">${escHtml(label)}</a>`
      );
    } else {
      contactLinks.push(escHtml(label));
    }
  }
  if (data.personal.portfolio.trim()) {
    const label = formatShortLinkLabel(data.personal.portfolio, 'portfolio', undefined, showFullUrls);
    if (isValidUrl(data.personal.portfolio)) {
      contactLinks.push(
        `<a href="${escHtml(normalizeUrlForHref(data.personal.portfolio))}" target="_blank" rel="noopener noreferrer">${escHtml(label)}</a>`
      );
    } else {
      contactLinks.push(escHtml(label));
    }
  }

  const sectionsHtml: string[] = [];
  for (const section of sectionOrder) {
    const heading = `<h2>${escHtml(getCountrySectionHeading(country, section))}</h2>`;
    if (section === 'summary' && data.summary.trim()) {
      sectionsHtml.push(`<section>${heading}<p>${escHtml(data.summary.trim())}</p></section>`);
    } else if (section === 'skills' && data.skills.length > 0) {
      sectionsHtml.push(`<section>${heading}<p>${escHtml(data.skills.join(', '))}</p></section>`);
    } else if (section === 'experience' && data.experience.length > 0) {
      const items = data.experience
        .map((exp) => {
          const range = formatDateRange(exp.startDate, exp.endDate, exp.isCurrent, country);
          const sub = [exp.company.trim(), exp.location.trim()].filter(Boolean).join(' · ');
          const bullets = exp.bullets.map(stripLeadingBullet).filter(Boolean);
          return `<div class="entry"><div class="row"><strong>${escHtml(exp.role.trim() || 'Role')}</strong><span>${escHtml(range)}</span></div>${sub ? `<div class="sub">${escHtml(sub)}</div>` : ''}${bullets.length ? `<ul>${bullets.map((b) => `<li>${escHtml(b)}</li>`).join('')}</ul>` : ''}</div>`;
        })
        .join('');
      sectionsHtml.push(`<section>${heading}${items}</section>`);
    } else if (section === 'education' && data.education.length > 0) {
      const items = data.education
        .map((edu) => {
          const range = formatDateRange(edu.startDate, edu.endDate, edu.isCurrent, country);
          const school = [edu.school.trim(), edu.location.trim()].filter(Boolean).join(' · ');
          const meta = formatEducationSummary(edu);
          return `<div class="entry"><div class="row"><strong>${escHtml(edu.degree.trim() || 'Degree')}</strong><span>${escHtml(range)}</span></div>${school ? `<div class="sub">${escHtml(school)}</div>` : ''}${meta ? `<p>${escHtml(meta)}</p>` : ''}</div>`;
        })
        .join('');
      sectionsHtml.push(`<section>${heading}${items}</section>`);
    } else if (section === 'projects' && data.projects.length > 0) {
      const items = data.projects
        .map((proj) => {
          const range = formatDateRange(proj.startDate, proj.endDate, proj.isCurrent, country);
          const subParts: string[] = [];
          if (proj.techStack.trim()) subParts.push(escHtml(proj.techStack.trim()));
          if (proj.link.trim()) {
            const label = formatShortLinkLabel(proj.link, 'project', proj.name, showFullUrls);
            if (isValidUrl(proj.link)) {
              subParts.push(
                `<a href="${escHtml(normalizeUrlForHref(proj.link))}" target="_blank" rel="noopener noreferrer">${escHtml(label)}</a>`
              );
            } else {
              subParts.push(escHtml(label));
            }
          }
          const bullets = proj.bullets.map(stripLeadingBullet).filter(Boolean);
          return `<div class="entry"><div class="row"><strong>${escHtml(proj.name.trim() || 'Project')}</strong><span>${escHtml(range)}</span></div>${subParts.length ? `<div class="sub">${subParts.join(' | ')}</div>` : ''}${bullets.length ? `<ul>${bullets.map((b) => `<li>${escHtml(b)}</li>`).join('')}</ul>` : ''}</div>`;
        })
        .join('');
      sectionsHtml.push(`<section>${heading}${items}</section>`);
    } else if (section === 'certifications' && data.certifications.length > 0) {
      const items = data.certifications
        .map((cert) => {
          const parts = [
            cert.name.trim(),
            cert.issuer.trim(),
            formatMonthYear(cert.issueDate, country),
            cert.credentialId.trim() ? `ID: ${cert.credentialId.trim()}` : '',
          ]
            .filter(Boolean)
            .map(escHtml);
          const url = (cert.credentialUrl ?? '').trim();
          if (url) {
            const label = formatShortLinkLabel(url, 'certification', cert.name, showFullUrls);
            if (isValidUrl(url)) {
              parts.push(
                `<a href="${escHtml(normalizeUrlForHref(url))}" target="_blank" rel="noopener noreferrer">${escHtml(label)}</a>`
              );
            } else {
              parts.push(escHtml(label));
            }
          }
          return parts.length ? `<li>${parts.join(' | ')}</li>` : '';
        })
        .filter(Boolean)
        .join('');
      sectionsHtml.push(`<section>${heading}<ul>${items}</ul></section>`);
    }
  }

  const jpItems = getRirekishoNoteLines(rule, data);
  if (jpItems.length > 0) {
    sectionsHtml.push(
      `<section><h2>RIREKISHO NOTES</h2><ul>${jpItems.map((item) => `<li>${escHtml(item)}</li>`).join('')}</ul></section>`
    );
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${escHtml(data.personal.fullName.trim() || 'Resume')}</title>
<style>
  body { max-width: 780px; margin: 32px auto; padding: 0 24px; font-family: ${template.fontFamilyCss}; font-size: ${template.bodySizePt}pt; color: #18181b; line-height: 1.45; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 14px; }
  .head-text { flex: 1; min-width: 0; text-align: ${template.headerAlign}; }
  .head-photo { width: 58pt; height: 74pt; border: 1px solid #cbd5e1; overflow: hidden; flex-shrink: 0; }
  .head-photo img { width: 100%; height: 100%; object-fit: cover; }
  h1 { margin: 0; font-size: 1.85em; color: ${accent.hex}; }
  .role { margin: 3px 0 0; color: #3f3f46; font-size: 1.05em; }
  .contact { margin: 6px 0 0; color: #52525b; font-size: 0.9em; }
  h2 { font-size: 0.95em; text-transform: uppercase; letter-spacing: 0.06em; color: ${accent.hex}; border-bottom: 1px solid #d4d4d8; padding-bottom: 2px; margin: 14px 0 6px; }
  .row { display: flex; justify-content: space-between; gap: 12px; }
  .sub { color: #52525b; font-style: italic; font-size: 0.92em; }
  ul { margin: 4px 0 6px 18px; padding: 0; }
  p { margin: 3px 0 6px; }
  a { color: #1d4ed8; text-decoration: underline; }
</style>
</head>
<body>
<header>
  <div class="head-text">
    <h1>${escHtml(data.personal.fullName.trim() || 'Your Name')}</h1>
    ${data.personal.targetRole.trim() ? `<div class="role">${escHtml(data.personal.targetRole.trim())}</div>` : ''}
    ${contactLinks.length ? `<div class="contact">${contactLinks.join(' | ')}</div>` : ''}
  </div>
  ${showPhoto ? `<div class="head-photo"><img src="${escHtml(photoDataUrl.trim())}" alt="Profile photo"/></div>` : ''}
</header>
${sectionsHtml.join('\n')}
</body>
</html>`;
}

export function buildResumeFileSlug(
  fullName: string,
  ext: 'pdf' | 'docx' | 'txt' | 'html'
): string {
  const cleaned = (fullName || '')
    .trim()
    .replace(/[^a-zA-Z0-9\s]+/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return cleaned ? `${cleaned}_Resume.${ext}` : `Resume.${ext}`;
}

export interface ExportLossSummary {
  format: 'pdf' | 'docx' | 'txt';
  summary: string;
  lostOrChanged: string[];
}

/**
 * Explains plainly what formatting/elements are kept vs stripped in DOCX and TXT exports.
 */
export function describeExportLoss(
  format: 'pdf' | 'docx' | 'txt',
  hasPhoto: boolean
): ExportLossSummary {
  if (format === 'pdf') {
    return {
      format,
      summary: 'Exact print layout with fixed page breaks, accent dividers, and clickable short links.',
      lostOrChanged: hasPhoto
        ? ['Profile photo is embedded in the top-right header box with reserved text clearance.']
        : [],
    };
  }
  if (format === 'docx') {
    return {
      format,
      summary: 'Editable Word document with matching section order, dates, and clickable links.',
      lostOrChanged: [
        'Line breaks may reflow slightly depending on installed fonts in Word or Google Docs.',
        'Minimal inline borders/accent tint replace pixel-fixed boxes.',
        ...(hasPhoto ? ['Photo box reflows beside the header block in Word/Google Docs.'] : []),
      ],
    };
  }
  return {
    format,
    summary: 'Plain ASCII/UTF-8 text for pasting into online application forms.',
    lostOrChanged: [
      'Removes all typography, colors, accent dividers, and page margins.',
      'Replaces clickable links with plain text URLs/labels.',
      'Removes special symbols/bullets beyond plain hyphens (-).',
      ...(hasPhoto ? ['Profile photo cannot be included in .txt files.'] : []),
    ],
  };
}

export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

export function downloadBinaryFile(bytes: Uint8Array, filename: string, mimeType: string): void {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: mimeType });
  triggerBlobDownload(blob, filename);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    anchor.remove();
  }, 1500);
}
