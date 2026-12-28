// apps/tool-resume-builder/src/utils/ats-parse-view.util.ts
// Generates the plain-text ATS parse view from both the real pdfjs-dist PDF text layer
// and the synchronous paginated layout, flagging dropped characters, omitted links,
// reading-order anomalies, missing contact/date tokens, or table-like patterns.

import type {
  AtsParseViewReport,
  AtsParseWarning,
  AtsPdfVerificationDetails,
  CountryCode,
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
} from '../config/country-rules.config';
import { formatMonthYear } from './date-format.util';
import { generateResumePdf } from './pdf-exporter.util';
import { buildResumeLayout, type ResumeLayoutResult } from './resume-layout.util';
import { extractPdfTextLayerPages } from './resume-parser.util';
import { findUnusualCharacters, sanitizeForPdf } from './text-sanitize.util';
import { formatShortLinkLabel, getUrlDomainWarning } from './validation.util';

function collectAllRawFields(data: ResumeData, rule: ReturnType<typeof getCountryRule>): string[] {
  const fields: string[] = [
    data.personal.fullName,
    data.personal.targetRole,
    data.personal.email,
    data.personal.phone,
    data.personal.city,
    data.personal.linkedin,
    data.personal.portfolio,
    data.summary,
    ...data.skills,
    ...data.experience.flatMap((e) => [e.role, e.company, e.location, ...e.bullets]),
    ...data.education.flatMap((e) => [e.degree, e.school, e.location, e.details]),
    ...data.projects.flatMap((p) => [p.name, p.techStack, p.link, ...p.bullets]),
    ...data.certifications.flatMap((c) => [c.name, c.issuer, c.credentialId]),
    ...getRirekishoNoteLines(rule, data),
  ];
  return fields.filter((s) => Boolean(s && s.trim()));
}

function collectDroppedOrGarbledChars(
  rawFields: string[],
  extractedText = ''
): string[] {
  const dropped = new Set<string>(findUnusualCharacters(rawFields.join('\n')));
  for (const field of rawFields) {
    const clean = sanitizeForPdf(field);
    if (clean !== field.trim().replace(/[ \t]{2,}/g, ' ')) {
      for (const ch of field) {
        if (ch.trim() && !clean.includes(ch) && !/[\u2013\u2014\u2018\u2019\u201C\u201D\u2026\u2190\u2192\u2794\u279C\u00A0\u00D7\u25AA\u25AB\u25B8\u25BA\u25CF\u25CB\u25E6\u2023\u2043]/.test(ch)) {
          dropped.add(ch);
        }
      }
    }
  }
  if (extractedText.includes('\uFFFD')) {
    dropped.add('\uFFFD');
  }
  return [...dropped].slice(0, 12);
}

function collectSharedWarnings(
  data: ResumeData,
  rule: ReturnType<typeof getCountryRule>,
  extractedText = ''
): { warnings: AtsParseWarning[]; droppedChars: string[] } {
  const warnings: AtsParseWarning[] = [];
  const rawFields = collectAllRawFields(data, rule);
  const allRawText = rawFields.join('\n');
  const droppedChars = collectDroppedOrGarbledChars(rawFields, extractedText);

  if (droppedChars.length > 0) {
    warnings.push({
      severity: 'warn',
      code: 'unusual-chars',
      message: `Special or non-WinAnsi characters stripped/replaced in PDF: ${droppedChars.slice(0, 6).join(' ')}`,
    });
  }

  if (/\t|(?:\s*\|\s*){2,}/.test(allRawText)) {
    warnings.push({
      severity: 'warn',
      code: 'table-risk',
      message: 'Pipe/tab delimiters in text fields can parse unpredictably in older ATS systems.',
    });
  }

  if (data.personal.linkedin.trim() && getUrlDomainWarning(data.personal.linkedin, 'linkedin')) {
    warnings.push({
      severity: 'fail',
      code: 'dropped-link',
      message: 'LinkedIn URL did not match linkedin.com and was left unlinked.',
    });
  }
  if (data.personal.portfolio.trim() && getUrlDomainWarning(data.personal.portfolio, 'portfolio')) {
    warnings.push({
      severity: 'fail',
      code: 'dropped-link',
      message: 'Portfolio/GitHub URL failed domain validation and was left unlinked.',
    });
  }
  for (const proj of data.projects) {
    if (proj.link.trim() && getUrlDomainWarning(proj.link, 'project')) {
      warnings.push({
        severity: 'fail',
        code: 'dropped-project-link',
        message: `Project link for "${proj.name || 'Project'}" failed domain validation and was left unlinked.`,
      });
      break;
    }
  }
  for (const cert of data.certifications) {
    if ((cert.credentialUrl ?? '').trim() && getUrlDomainWarning(cert.credentialUrl ?? '', 'certification')) {
      warnings.push({
        severity: 'fail',
        code: 'dropped-cert-link',
        message: `Certification link for "${cert.name || 'Certification'}" failed domain validation and was left unlinked.`,
      });
      break;
    }
  }

  return { warnings, droppedChars };
}

function getActiveExpectedHeadings(
  data: ResumeData,
  country: CountryCode,
  sectionOrder: ResumeSectionKey[]
): string[] {
  const rule = getCountryRule(country);
  const headings: string[] = [];
  for (const sec of sectionOrder) {
    const hasContent =
      (sec === 'summary' && Boolean(data.summary.trim())) ||
      (sec === 'skills' && data.skills.length > 0) ||
      (sec === 'experience' && data.experience.length > 0) ||
      (sec === 'projects' && data.projects.length > 0) ||
      (sec === 'education' && data.education.length > 0) ||
      (sec === 'certifications' && data.certifications.length > 0);
    if (hasContent) {
      headings.push(getCountrySectionHeading(country, sec).toUpperCase());
    }
  }
  if (getRirekishoNoteLines(rule, data).length > 0) {
    headings.push('RIREKISHO NOTES');
  }
  return headings;
}

function collectExpectedDateTokens(data: ResumeData, country: CountryCode): string[] {
  const rule = getCountryRule(country);
  const tokens = new Set<string>();
  const addDate = (raw: string | undefined) => {
    const formatted = sanitizeForPdf(formatMonthYear(raw, country));
    if (formatted) tokens.add(formatted);
  };
  for (const exp of data.experience) {
    addDate(exp.startDate);
    if (exp.isCurrent) tokens.add(rule.datePresentLabel);
    else addDate(exp.endDate);
  }
  for (const edu of data.education) {
    addDate(edu.startDate);
    if (edu.isCurrent) tokens.add(rule.datePresentLabel);
    else addDate(edu.endDate);
  }
  for (const proj of data.projects) {
    addDate(proj.startDate);
    if (proj.isCurrent) tokens.add(rule.datePresentLabel);
    else addDate(proj.endDate);
  }
  for (const cert of data.certifications) {
    addDate(cert.issueDate);
  }
  return [...tokens];
}

/**
 * Synchronous ATS parse view derived directly from the paginated layout model.
 * Useful for instant fallback and deterministic layout-only heuristics.
 */
export function buildAtsParseViewReport(
  data: ResumeData,
  layout: ResumeLayoutResult,
  options?: { country?: CountryCode }
): AtsParseViewReport {
  const country = options?.country ?? 'US';
  const rule = getCountryRule(country);
  const pageTexts: string[] = [];

  for (const page of layout.pages) {
    const lines: string[] = [
      `--- PAGE ${page.pageNumber} OF ${page.totalPages} (${layout.pageSize.toUpperCase()}) ---`,
    ];
    for (const el of page.elements) {
      switch (el.kind) {
        case 'header-name':
        case 'header-role':
        case 'text-line':
          lines.push(el.text);
          break;
        case 'section-heading':
          lines.push('');
          lines.push(el.title);
          break;
        case 'entry-header':
          lines.push(el.dateText ? `${el.title}    [${el.dateText}]` : el.title);
          break;
        case 'token-line':
          lines.push(el.tokens.map((t) => t.text).join(''));
          break;
        case 'bullet-line': {
          const text = el.tokens.map((t) => t.text).join('');
          lines.push(el.showBulletMark ? `• ${text}` : `  ${text}`);
          break;
        }
        case 'divider':
          break;
      }
    }
    pageTexts.push(lines.join('\n'));
  }

  const extractedText = pageTexts.join('\n\n');
  const { warnings, droppedChars } = collectSharedWarnings(data, rule, extractedText);

  if (warnings.length === 0) {
    warnings.push({
      severity: 'pass',
      code: 'clean-parse',
      message:
        'All headings, dates, bullets, and contact fields sit in a single-column selectable text stream.',
    });
  }

  return {
    extractedText,
    pageTexts,
    warnings,
    verification: {
      source: 'layout-fallback',
      detectedHeadings: [],
      contactDetected: {
        email: !data.personal.email.trim() || extractedText.includes(data.personal.email.trim()),
        phone:
          rule.personalFields.phone.visibility === 'hidden' ||
          !data.personal.phone.trim() ||
          extractedText.includes(data.personal.phone.trim()),
        links: true,
      },
      parsedDatesCount: 0,
      readingOrderOk: true,
      droppedOrGarbledTokens: droppedChars,
    },
  };
}

/**
 * Verifies real PDF text extraction results (from pdfjs-dist getTextContent) against expected
 * headings, reading order, contact fields, dates, and character fidelity.
 */
export function buildAtsParseViewFromPdfPages(
  data: ResumeData,
  pdfPages: string[],
  layout: ResumeLayoutResult,
  options?: {
    country?: CountryCode;
    sectionOrder?: ResumeSectionKey[];
    showFullUrls?: boolean;
  }
): AtsParseViewReport {
  const country = options?.country ?? 'US';
  const rule = getCountryRule(country);
  const sectionOrder = options?.sectionOrder ?? [
    'summary',
    'experience',
    'education',
    'skills',
    'projects',
    'certifications',
  ];
  const showFullUrls = Boolean(options?.showFullUrls);
  const totalPages = Math.max(1, pdfPages.length);
  const pageTexts = pdfPages.map(
    (body, idx) =>
      `--- PAGE ${idx + 1} OF ${totalPages} (${layout.pageSize.toUpperCase()}) ---\n${body}`
  );
  const extractedText = pageTexts.join('\n\n');
  const extractedUpper = extractedText.toUpperCase();
  const extractedLower = extractedText.toLowerCase();

  const { warnings, droppedChars } = collectSharedWarnings(data, rule, extractedText);

  // 1. Check detected headings & reading order
  const expectedHeadings = getActiveExpectedHeadings(data, country, sectionOrder);
  const detectedHeadings: string[] = [];
  const missingHeadings: string[] = [];
  let lastIdx = -1;
  let readingOrderOk = true;

  for (const heading of expectedHeadings) {
    const idx = extractedUpper.indexOf(heading);
    if (idx === -1) {
      missingHeadings.push(heading);
    } else {
      detectedHeadings.push(heading);
      if (idx < lastIdx) {
        readingOrderOk = false;
      }
      lastIdx = idx;
    }
  }

  if (missingHeadings.length > 0) {
    warnings.push({
      severity: 'warn',
      code: 'missing-headings',
      message: `PDF text layer did not match expected heading(s): ${missingHeadings.join(', ')}.`,
    });
  }
  if (!readingOrderOk) {
    warnings.push({
      severity: 'warn',
      code: 'reading-order',
      message: 'Section headings in the extracted PDF text layer appeared out of expected top-to-bottom order.',
    });
  }

  // 2. Contact field verification in real PDF text
  const emailTrim = data.personal.email.trim();
  const emailOk = !emailTrim || extractedLower.includes(emailTrim.toLowerCase());

  const phoneTrim = data.personal.phone.trim();
  const phoneDigits = phoneTrim.replace(/\D/g, '');
  const extractedDigits = extractedText.replace(/\D/g, '');
  const phoneOk =
    rule.personalFields.phone.visibility === 'hidden' ||
    !phoneTrim ||
    extractedText.includes(sanitizeForPdf(phoneTrim)) ||
    (phoneDigits.length >= 7 && extractedDigits.includes(phoneDigits));

  const liTrim = data.personal.linkedin.trim();
  const portTrim = data.personal.portfolio.trim();
  const liLabel = liTrim
    ? sanitizeForPdf(formatShortLinkLabel(liTrim, 'linkedin', undefined, showFullUrls)).toLowerCase()
    : '';
  const portLabel = portTrim
    ? sanitizeForPdf(formatShortLinkLabel(portTrim, 'portfolio', undefined, showFullUrls)).toLowerCase()
    : '';
  const linksOk =
    (!liLabel || extractedLower.includes(liLabel)) &&
    (!portLabel || extractedLower.includes(portLabel));

  if (!emailOk || !phoneOk || !linksOk) {
    const missingContact: string[] = [];
    if (!emailOk) missingContact.push('email');
    if (!phoneOk) missingContact.push('phone');
    if (!linksOk) missingContact.push('profile links');
    warnings.push({
      severity: 'fail',
      code: 'missing-contact',
      message: `Contact field(s) missing from extracted PDF text layer: ${missingContact.join(', ')}.`,
    });
  }

  // 3. Date extraction verification
  const expectedDates = collectExpectedDateTokens(data, country);
  const parsedDatesCount = expectedDates.filter((tok) => extractedText.includes(tok)).length;
  if (expectedDates.length > 0 && parsedDatesCount < expectedDates.length) {
    warnings.push({
      severity: 'warn',
      code: 'missing-dates',
      message: `Extracted ${parsedDatesCount} of ${expectedDates.length} expected date tokens from PDF text layer.`,
    });
  }

  if (warnings.length === 0) {
    warnings.push({
      severity: 'pass',
      code: 'clean-parse',
      message: `Verified real PDF text layer (${detectedHeadings.length} headings, ${parsedDatesCount} date tokens, clean reading order).`,
    });
  }

  const verification: AtsPdfVerificationDetails = {
    source: 'pdf-layer',
    detectedHeadings,
    contactDetected: {
      email: emailOk,
      phone: phoneOk,
      links: linksOk,
    },
    parsedDatesCount,
    readingOrderOk,
    droppedOrGarbledTokens: droppedChars,
  };

  return {
    extractedText,
    pageTexts,
    warnings,
    verification,
  };
}

/**
 * Generates actual PDF bytes via `generateResumePdf(...)` and extracts the real PDF text layer
 * using `pdfjs-dist` (`getTextContent()`), verifying reading order, headings, contact fields,
 * parsed dates, and character fidelity.
 */
export async function extractAtsParseViewFromPdf(
  data: ResumeData,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  pageSize?: ResumePageSize,
  options?: {
    country?: CountryCode;
    sectionOrder?: ResumeSectionKey[];
    showFullUrls?: boolean;
    photoDataUrl?: string;
  }
): Promise<AtsParseViewReport> {
  const layout = buildResumeLayout(data, template, accent, pageSize, {
    country: options?.country,
    sectionOrder: options?.sectionOrder,
    showFullUrls: options?.showFullUrls,
    photoDataUrl: options?.photoDataUrl,
  });
  const { bytes } = await generateResumePdf(data, template, accent, pageSize, {
    country: options?.country,
    sectionOrder: options?.sectionOrder,
    showFullUrls: options?.showFullUrls,
    photoDataUrl: options?.photoDataUrl,
  });
  const pdfPages = await extractPdfTextLayerPages(bytes);
  return buildAtsParseViewFromPdfPages(data, pdfPages, layout, {
    country: options?.country,
    sectionOrder: options?.sectionOrder ?? template.sectionOrder,
    showFullUrls: options?.showFullUrls,
  });
}
