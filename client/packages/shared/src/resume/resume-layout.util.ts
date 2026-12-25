// apps/tool-resume-builder/src/utils/resume-layout.util.ts
// Single shared paginated layout engine used identically by Preview, PDF export, and ATS analysis.

import type {
  CountryCode,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from './resume.models';
import {
  getCountryRule,
  getCountrySectionHeading,
  getRirekishoNoteLines,
  shouldRenderPhoto,
} from './country-rules.config';
import { formatEducationSummary, getAccentSpec, getTemplateSpec } from './templates.config';
import { formatDateRange, formatMonthYear } from './date-format.util';
import { sanitizeForPdf, stripLeadingBullet } from './text-sanitize.util';
import { formatShortLinkLabel, isValidUrl, normalizeUrlForHref } from './validation.util';

export const PAGE_DIMENSIONS_PT: Record<ResumePageSize, { width: number; height: number }> = {
  letter: { width: 612, height: 792 },
  a4: { width: 595.28, height: 841.89 },
};

export interface LayoutToken {
  text: string;
  href?: string;
  colorHex?: string;
  italic?: boolean;
  bold?: boolean;
}

export type ResumeLayoutElement =
  | {
      kind: 'header-name';
      topPt: number;
      leftPt: number;
      widthPt: number;
      fontSizePt: number;
      lineHeightPt: number;
      align: 'center' | 'left';
      text: string;
      colorHex: string;
    }
  | {
      kind: 'header-role';
      topPt: number;
      leftPt: number;
      widthPt: number;
      fontSizePt: number;
      lineHeightPt: number;
      align: 'center' | 'left';
      text: string;
      colorHex: string;
    }
  | {
      kind: 'token-line';
      topPt: number;
      leftPt: number;
      widthPt: number;
      fontSizePt: number;
      lineHeightPt: number;
      align: 'center' | 'left';
      italic?: boolean;
      tokens: LayoutToken[];
    }
  | {
      kind: 'divider';
      topPt: number;
      leftPt: number;
      widthPt: number;
      thicknessPt: number;
      colorHex: string;
    }
  | {
      kind: 'section-heading';
      topPt: number;
      leftPt: number;
      widthPt: number;
      fontSizePt: number;
      title: string;
      headingStyle: ResumeTemplateSpec['headingStyle'];
      accentHex: string;
      ruleHex: string;
    }
  | {
      kind: 'text-line';
      topPt: number;
      leftPt: number;
      fontSizePt: number;
      lineHeightPt: number;
      text: string;
      colorHex: string;
      bold?: boolean;
      italic?: boolean;
    }
  | {
      kind: 'entry-header';
      topPt: number;
      leftPt: number;
      widthPt: number;
      fontSizePt: number;
      smallSizePt: number;
      lineHeightPt: number;
      title: string;
      dateText: string;
      darkHex: string;
      mutedHex: string;
    }
  | {
      kind: 'bullet-line';
      topPt: number;
      leftPt: number;
      bulletXPt: number;
      textXPt: number;
      fontSizePt: number;
      lineHeightPt: number;
      showBulletMark: boolean;
      bulletColorHex: string;
      tokens: LayoutToken[];
      darkHex: string;
    };

export interface ResumeLayoutPage {
  pageNumber: number;
  totalPages: number;
  widthPt: number;
  heightPt: number;
  marginXPt: number;
  marginTopPt: number;
  marginBottomPt: number;
  footerTopPt: number;
  elements: ResumeLayoutElement[];
}

export interface LayoutPhotoBox {
  topPt: number;
  leftPt: number;
  widthPt: number;
  heightPt: number;
  dataUrl: string;
}

export interface ResumeLayoutResult {
  pageSize: ResumePageSize;
  pageWidthPt: number;
  pageHeightPt: number;
  marginXPt: number;
  marginTopPt: number;
  marginBottomPt: number;
  totalPages: number;
  photoBox?: LayoutPhotoBox;
  pages: ResumeLayoutPage[];
}

const NARROW_CHARS = new Set(['i', 'l', 'I', 'j', 'f', 't', 'r', '.', ',', ':', ';', '|', '!', "'", ' ']);
const WIDE_CHARS = new Set(['m', 'w', 'M', 'W', 'G', 'O', 'Q', 'D', 'H', 'N', 'U', 'C', '@', '%']);

/**
 * Deterministic proportional width estimate calibrated conservatively for Standard Helvetica/TimesRoman.
 */
export function estimateTextWidthPt(
  text: string,
  fontStyle: 'serif' | 'sans',
  fontSizePt: number,
  bold = false
): number {
  const baseFactor = fontStyle === 'serif' ? 0.50 : 0.53;
  const boldMultiplier = bold ? 1.06 : 1;
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (NARROW_CHARS.has(ch)) {
      units += 0.34;
    } else if (WIDE_CHARS.has(ch)) {
      units += 0.84;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else if (ch >= '0' && ch <= '9') {
      units += 0.55;
    } else {
      units += 0.53;
    }
  }
  return units * fontSizePt * (baseFactor / 0.53) * boldMultiplier;
}

export function wrapLayoutLines(
  text: string,
  maxWidthPt: number,
  fontStyle: 'serif' | 'sans',
  fontSizePt: number,
  bold = false
): string[] {
  const clean = sanitizeForPdf(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateTextWidthPt(candidate, fontStyle, fontSizePt, bold) <= maxWidthPt) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (estimateTextWidthPt(word, fontStyle, fontSizePt, bold) > maxWidthPt) {
        let slice = '';
        for (const ch of word) {
          if (estimateTextWidthPt(slice + ch, fontStyle, fontSizePt, bold) > maxWidthPt && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildValidHref(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  if (!trimmed || !isValidUrl(trimmed)) return undefined;
  const href = normalizeUrlForHref(trimmed);
  return href || undefined;
}

export function buildResumeLayout(
  data: ResumeData,
  template: ResumeTemplateSpec = getTemplateSpec('classic'),
  accent: ResumeAccentSpec = getAccentSpec('charcoal'),
  pageSizeOverride?: ResumePageSize,
  options?: {
    country?: CountryCode;
    sectionOrder?: ResumeSectionKey[];
    showFullUrls?: boolean;
    photoDataUrl?: string;
  }
): ResumeLayoutResult {
  const country = options?.country ?? 'US';
  const rule = getCountryRule(country);
  const pageSize = pageSizeOverride ?? rule.defaultPageSize;
  const sectionOrder = options?.sectionOrder ?? template.sectionOrder;
  const showFullUrls = Boolean(options?.showFullUrls);
  const hasPhoto = shouldRenderPhoto(rule, options?.photoDataUrl);

  const dims = PAGE_DIMENSIONS_PT[pageSize] ?? PAGE_DIMENSIONS_PT.a4;
  const marginX = 48;
  const marginTop = 44;
  const marginBottom = 60; // Reserves bottom band for footer; body never renders below dims.height - 60
  const footerTopPt = dims.height - 32;
  const contentWidth = dims.width - marginX * 2;
  const photoWidthPt = 58;
  const photoHeightPt = 74;
  const photoGapPt = 14;
  const photoBox: LayoutPhotoBox | undefined = hasPhoto
    ? {
        topPt: marginTop,
        leftPt: dims.width - marginX - photoWidthPt,
        widthPt: photoWidthPt,
        heightPt: photoHeightPt,
        dataUrl: options!.photoDataUrl!.trim(),
      }
    : undefined;
  const headerWidth = photoBox ? contentWidth - photoWidthPt - photoGapPt : contentWidth;

  const bodySize = Math.min(12, Math.max(10, template.bodySizePt));
  const bodyLineH = bodySize * 1.38;
  const smallSize = Math.max(9.5, bodySize - 0.5);
  const smallLineH = smallSize * 1.35;

  const darkHex = '#18181B';
  const mutedHex = '#475569';
  const ruleHex = '#CBD5E1';
  const accentHex = accent.hex;

  const pagesRaw: Array<{ elements: ResumeLayoutElement[] }> = [{ elements: [] }];
  let topPt = marginTop;

  const currentPage = () => pagesRaw[pagesRaw.length - 1];
  const maxContentBottom = dims.height - marginBottom;

  const ensureSpace = (neededHeightPt: number) => {
    if (topPt + neededHeightPt > maxContentBottom) {
      pagesRaw.push({ elements: [] });
      topPt = marginTop;
    }
  };

  const pushElement = (el: ResumeLayoutElement) => {
    currentPage().elements.push(el);
  };

  const pushTokenLines = (
    tokens: LayoutToken[],
    fontSizePt: number,
    lineHeightPt: number,
    align: 'center' | 'left',
    italic = false,
    maxWidthPt = contentWidth
  ) => {
    const sep = '  |  ';
    const sepW = estimateTextWidthPt(sep, template.pdfFontStyle, fontSizePt, false);
    const lines: LayoutToken[][] = [];
    let currentLine: LayoutToken[] = [];
    let currentW = 0;

    for (const tok of tokens) {
      const cleanText = sanitizeForPdf(tok.text);
      if (!cleanText) continue;
      const w = estimateTextWidthPt(cleanText, template.pdfFontStyle, fontSizePt, Boolean(tok.bold));
      const needed = currentLine.length === 0 ? w : sepW + w;
      if (currentLine.length > 0 && currentW + needed > maxWidthPt) {
        lines.push(currentLine);
        currentLine = [{ ...tok, text: cleanText }];
        currentW = w;
      } else {
        if (currentLine.length > 0) {
          currentLine.push({ text: sep, colorHex: mutedHex });
          currentW += sepW;
        }
        currentLine.push({ ...tok, text: cleanText });
        currentW += w;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);

    for (const lineTokens of lines) {
      ensureSpace(lineHeightPt);
      pushElement({
        kind: 'token-line',
        topPt,
        leftPt: marginX,
        widthPt: maxWidthPt,
        fontSizePt,
        lineHeightPt,
        align,
        italic,
        tokens: lineTokens,
      });
      topPt += lineHeightPt;
    }
  };

  const pushWrappedLines = (
    text: string,
    xPt: number,
    maxW: number,
    fontSizePt: number,
    lineHeightPt: number,
    colorHex = darkHex,
    italic = false
  ) => {
    const lines = wrapLayoutLines(text, maxW, template.pdfFontStyle, fontSizePt, false);
    for (const line of lines) {
      ensureSpace(lineHeightPt);
      pushElement({
        kind: 'text-line',
        topPt,
        leftPt: xPt,
        fontSizePt,
        lineHeightPt,
        text: line,
        colorHex,
        italic,
      });
      topPt += lineHeightPt;
    }
  };

  const pushSectionHeading = (key: ResumeSectionKey) => {
    const title = getCountrySectionHeading(country, key);
    ensureSpace(34);
    topPt += 10;
    pushElement({
      kind: 'section-heading',
      topPt,
      leftPt: marginX,
      widthPt: contentWidth,
      fontSizePt: 11,
      title: title.toUpperCase(),
      headingStyle: template.headingStyle,
      accentHex,
      ruleHex,
    });
    topPt += template.headingStyle === 'uppercase-bar' ? 20 : 18;
  };

  const pushBullet = (raw: string) => {
    const clean = sanitizeForPdf(stripLeadingBullet(raw));
    if (!clean) return;
    const bulletXPt = marginX + 6;
    const textXPt = marginX + 16;
    const lines = wrapLayoutLines(clean, contentWidth - 16, template.pdfFontStyle, bodySize, false);
    lines.forEach((line, idx) => {
      ensureSpace(bodyLineH);
      pushElement({
        kind: 'bullet-line',
        topPt,
        leftPt: marginX,
        bulletXPt,
        textXPt,
        fontSizePt: bodySize,
        lineHeightPt: bodyLineH,
        showBulletMark: idx === 0,
        bulletColorHex: accentHex,
        tokens: [{ text: line, colorHex: darkHex }],
        darkHex,
      });
      topPt += bodyLineH;
    });
  };

  // ── HEADER BLOCK
  const headerAlign = template.headerAlign === 'center' ? 'center' : 'left';
  const nameSize = template.pdfFontStyle === 'serif' ? 21 : 19;
  const nameText = sanitizeForPdf(data.personal.fullName || 'Your Name');
  pushElement({
    kind: 'header-name',
    topPt,
    leftPt: marginX,
    widthPt: headerWidth,
    fontSizePt: nameSize,
    lineHeightPt: nameSize * 1.15,
    align: headerAlign,
    text: nameText,
    colorHex: accentHex,
  });
  topPt += nameSize * 1.12;

  if (data.personal.targetRole.trim()) {
    pushElement({
      kind: 'header-role',
      topPt,
      leftPt: marginX,
      widthPt: headerWidth,
      fontSizePt: 11.5,
      lineHeightPt: 15,
      align: headerAlign,
      text: sanitizeForPdf(data.personal.targetRole.trim()),
      colorHex: mutedHex,
    });
    topPt += 15;
  }

  // Contact line: email & phone ALWAYS plain text; external links use short labels unless toggled
  const contactTokens: LayoutToken[] = [];
  if (data.personal.email.trim()) {
    contactTokens.push({ text: data.personal.email.trim(), colorHex: mutedHex });
  }
  if (rule.personalFields.phone.visibility !== 'hidden' && data.personal.phone.trim()) {
    contactTokens.push({ text: data.personal.phone.trim(), colorHex: mutedHex });
  }
  if (rule.personalFields.city.visibility !== 'hidden' && data.personal.city.trim()) {
    contactTokens.push({ text: data.personal.city.trim(), colorHex: mutedHex });
  }
  if (data.personal.linkedin.trim()) {
    const href = buildValidHref(data.personal.linkedin);
    contactTokens.push({
      text: formatShortLinkLabel(data.personal.linkedin, 'linkedin', undefined, showFullUrls),
      href,
      colorHex: href ? accentHex : mutedHex,
    });
  }
  if (data.personal.portfolio.trim()) {
    const href = buildValidHref(data.personal.portfolio);
    contactTokens.push({
      text: formatShortLinkLabel(data.personal.portfolio, 'portfolio', undefined, showFullUrls),
      href,
      colorHex: href ? accentHex : mutedHex,
    });
  }

  if (contactTokens.length > 0) {
    pushTokenLines(contactTokens, smallSize, smallLineH, headerAlign, false, headerWidth);
  }

  if (photoBox) {
    topPt = Math.max(topPt, photoBox.topPt + photoBox.heightPt + 6);
  } else {
    topPt += 4;
  }
  pushElement({
    kind: 'divider',
    topPt,
    leftPt: marginX,
    widthPt: contentWidth,
    thicknessPt: 0.75,
    colorHex: ruleHex,
  });
  topPt += 8;

  // ── BODY SECTIONS (strictly single-column flow)
  for (const section of sectionOrder) {
    if (section === 'summary' && data.summary.trim()) {
      pushSectionHeading('summary');
      pushWrappedLines(data.summary, marginX, contentWidth, bodySize, bodyLineH, darkHex, false);
      topPt += 4;
    }

    if (section === 'skills' && data.skills.length > 0) {
      pushSectionHeading('skills');
      pushWrappedLines(
        data.skills.join(', '),
        marginX,
        contentWidth,
        bodySize,
        bodyLineH,
        darkHex,
        false
      );
      topPt += 4;
    }

    if (section === 'experience' && data.experience.length > 0) {
      pushSectionHeading('experience');
      data.experience.forEach((exp, idx) => {
        if (idx > 0) topPt += 6;
        ensureSpace(28);
        const dateStr = sanitizeForPdf(
          formatDateRange(exp.startDate, exp.endDate, exp.isCurrent, country)
        );
        pushElement({
          kind: 'entry-header',
          topPt,
          leftPt: marginX,
          widthPt: contentWidth,
          fontSizePt: bodySize + 0.5,
          smallSizePt: smallSize,
          lineHeightPt: bodyLineH,
          title: sanitizeForPdf(exp.role || 'Role'),
          dateText: dateStr,
          darkHex,
          mutedHex,
        });
        topPt += bodyLineH;

        const subParts = [exp.company.trim(), exp.location.trim()].filter(Boolean).join(' \u00B7 ');
        if (subParts) {
          ensureSpace(smallLineH);
          pushElement({
            kind: 'text-line',
            topPt,
            leftPt: marginX,
            fontSizePt: smallSize,
            lineHeightPt: smallLineH,
            text: sanitizeForPdf(subParts),
            colorHex: mutedHex,
            italic: true,
          });
          topPt += smallLineH + 2;
        }

        for (const bullet of exp.bullets) {
          pushBullet(bullet);
        }
      });
      topPt += 4;
    }

    if (section === 'projects' && data.projects.length > 0) {
      pushSectionHeading('projects');
      data.projects.forEach((proj, idx) => {
        if (idx > 0) topPt += 6;
        ensureSpace(26);
        const dateStr = sanitizeForPdf(
          formatDateRange(proj.startDate, proj.endDate, proj.isCurrent, country)
        );
        pushElement({
          kind: 'entry-header',
          topPt,
          leftPt: marginX,
          widthPt: contentWidth,
          fontSizePt: bodySize + 0.5,
          smallSizePt: smallSize,
          lineHeightPt: bodyLineH,
          title: sanitizeForPdf(proj.name || 'Project'),
          dateText: dateStr,
          darkHex,
          mutedHex,
        });
        topPt += bodyLineH;

        const projTokens: LayoutToken[] = [];
        if (proj.techStack.trim()) {
          projTokens.push({ text: proj.techStack.trim(), colorHex: mutedHex, italic: true });
        }
        if (proj.link.trim()) {
          const href = buildValidHref(proj.link);
          projTokens.push({
            text: formatShortLinkLabel(proj.link, 'project', proj.name, showFullUrls),
            href,
            colorHex: href ? accentHex : mutedHex,
            italic: true,
          });
        }
        if (projTokens.length > 0) {
          pushTokenLines(projTokens, smallSize, smallLineH, 'left', true);
          topPt += 2;
        }

        for (const bullet of proj.bullets) {
          pushBullet(bullet);
        }
      });
      topPt += 4;
    }

    if (section === 'education' && data.education.length > 0) {
      pushSectionHeading('education');
      data.education.forEach((edu, idx) => {
        if (idx > 0) topPt += 5;
        ensureSpace(26);
        const dateStr = sanitizeForPdf(
          formatDateRange(edu.startDate, edu.endDate, edu.isCurrent, country)
        );
        pushElement({
          kind: 'entry-header',
          topPt,
          leftPt: marginX,
          widthPt: contentWidth,
          fontSizePt: bodySize + 0.5,
          smallSizePt: smallSize,
          lineHeightPt: bodyLineH,
          title: sanitizeForPdf(edu.degree || 'Degree'),
          dateText: dateStr,
          darkHex,
          mutedHex,
        });
        topPt += bodyLineH;

        const schoolLine = [edu.school.trim(), edu.location.trim()].filter(Boolean).join(' \u00B7 ');
        if (schoolLine) {
          ensureSpace(smallLineH);
          pushElement({
            kind: 'text-line',
            topPt,
            leftPt: marginX,
            fontSizePt: smallSize,
            lineHeightPt: smallLineH,
            text: sanitizeForPdf(schoolLine),
            colorHex: mutedHex,
            italic: true,
          });
          topPt += smallLineH;
        }

        const eduMeta = formatEducationSummary(edu);
        if (eduMeta) {
          pushWrappedLines(eduMeta, marginX, contentWidth, smallSize, smallLineH, darkHex, false);
        }
      });
      topPt += 4;
    }

    if (section === 'certifications' && data.certifications.length > 0) {
      pushSectionHeading('certifications');
      for (const cert of data.certifications) {
        const metaStr = [
          cert.name.trim(),
          cert.issuer.trim(),
          formatMonthYear(cert.issueDate, country),
          cert.credentialId.trim() ? `ID: ${cert.credentialId.trim()}` : '',
        ]
          .filter(Boolean)
          .join('  |  ');
        const url = (cert.credentialUrl ?? '').trim();
        if (!metaStr && !url) continue;

        ensureSpace(bodyLineH);
        const startX = marginX + 16;
        const bulletX = marginX + 6;
        const tokens: LayoutToken[] = [];
        if (metaStr) tokens.push({ text: sanitizeForPdf(metaStr), colorHex: darkHex });
        if (url) {
          if (metaStr) tokens.push({ text: '  |  ', colorHex: mutedHex });
          const href = buildValidHref(url);
          tokens.push({
            text: sanitizeForPdf(formatShortLinkLabel(url, 'certification', cert.name, showFullUrls)),
            href,
            colorHex: href ? accentHex : mutedHex,
          });
        }

        // Check total line fit; if too wide with URL, wrap metadata then draw URL on next bullet continuation
        const totalText = tokens.map((t) => t.text).join('');
        const maxBulletW = contentWidth - 16;
        if (estimateTextWidthPt(totalText, template.pdfFontStyle, bodySize, false) <= maxBulletW) {
          pushElement({
            kind: 'bullet-line',
            topPt,
            leftPt: marginX,
            bulletXPt: bulletX,
            textXPt: startX,
            fontSizePt: bodySize,
            lineHeightPt: bodyLineH,
            showBulletMark: true,
            bulletColorHex: accentHex,
            tokens,
            darkHex,
          });
          topPt += bodyLineH;
        } else {
          if (metaStr) {
            const lines = wrapLayoutLines(metaStr, maxBulletW, template.pdfFontStyle, bodySize, false);
            lines.forEach((line, idx) => {
              ensureSpace(bodyLineH);
              pushElement({
                kind: 'bullet-line',
                topPt,
                leftPt: marginX,
                bulletXPt: bulletX,
                textXPt: startX,
                fontSizePt: bodySize,
                lineHeightPt: bodyLineH,
                showBulletMark: idx === 0,
                bulletColorHex: accentHex,
                tokens: [{ text: line, colorHex: darkHex }],
                darkHex,
              });
              topPt += bodyLineH;
            });
          }
          if (url) {
            ensureSpace(bodyLineH);
            const href = buildValidHref(url);
            pushElement({
              kind: 'bullet-line',
              topPt,
              leftPt: marginX,
              bulletXPt: bulletX,
              textXPt: startX,
              fontSizePt: bodySize,
              lineHeightPt: bodyLineH,
              showBulletMark: !metaStr,
              bulletColorHex: accentHex,
              tokens: [
                {
                  text: sanitizeForPdf(formatShortLinkLabel(url, 'certification', cert.name, showFullUrls)),
                  href,
                  colorHex: href ? accentHex : mutedHex,
                },
              ],
              darkHex,
            });
            topPt += bodyLineH;
          }
        }
      }
      topPt += 2;
    }
  }

  // Rirekisho country-specific details rendered cleanly when enabled by country rule
  const jpItems = getRirekishoNoteLines(rule, data);
  if (jpItems.length > 0) {
    ensureSpace(34);
    topPt += 10;
    pushElement({
      kind: 'section-heading',
      topPt,
      leftPt: marginX,
      widthPt: contentWidth,
      fontSizePt: 11,
      title: 'RIREKISHO NOTES',
      headingStyle: template.headingStyle,
      accentHex,
      ruleHex,
    });
    topPt += 18;
    for (const item of jpItems) {
      pushBullet(item);
    }
  }

  const totalPages = pagesRaw.length;
  const pages: ResumeLayoutPage[] = pagesRaw.map((raw, idx) => ({
    pageNumber: idx + 1,
    totalPages,
    widthPt: dims.width,
    heightPt: dims.height,
    marginXPt: marginX,
    marginTopPt: marginTop,
    marginBottomPt: marginBottom,
    footerTopPt,
    elements: raw.elements,
  }));

  return {
    pageSize,
    pageWidthPt: dims.width,
    pageHeightPt: dims.height,
    marginXPt: marginX,
    marginTopPt: marginTop,
    marginBottomPt: marginBottom,
    totalPages,
    photoBox,
    pages,
  };
}
