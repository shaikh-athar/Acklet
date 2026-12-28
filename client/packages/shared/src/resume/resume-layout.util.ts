// apps/tool-resume-builder/src/utils/resume-layout.util.ts
// Single shared paginated layout engine used identically by Preview, PDF export, and ATS analysis.

import type {
  CountryCode,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
  TemplateHeadingStyle,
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
  focusTag?: string;
}

export type ResumeLayoutElement =
  | {
      kind: 'header-band';
      topPt: number;
      leftPt: number;
      widthPt: number;
      heightPt: number;
      bgHex: string;
      focusTag?: string;
    }
  | {
      kind: 'grid-box';
      topPt: number;
      leftPt: number;
      widthPt: number;
      heightPt: number;
      borderHex: string;
      fillHex?: string;
      focusTag?: string;
    }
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
      focusTag?: string;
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
      uppercase?: boolean;
      focusTag?: string;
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
      focusTag?: string;
    }
  | {
      kind: 'divider';
      topPt: number;
      leftPt: number;
      widthPt: number;
      thicknessPt: number;
      colorHex: string;
      focusTag?: string;
    }
  | {
      kind: 'section-heading';
      topPt: number;
      leftPt: number;
      widthPt: number;
      fontSizePt: number;
      title: string;
      headingStyle: TemplateHeadingStyle;
      accentHex: string;
      ruleHex: string;
      focusTag?: string;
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
      focusTag?: string;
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
      roleBold: boolean;
      focusTag?: string;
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
      bulletMarker: string;
      bulletColorHex: string;
      tokens: LayoutToken[];
      darkHex: string;
      focusTag?: string;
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
  shape: 'circle' | 'rect';
  isPlaceholder?: boolean;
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
  const baseFactor = fontStyle === 'serif' ? 0.515 : 0.53;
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
  const safeMaxPt = maxWidthPt * 0.985;
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateTextWidthPt(candidate, fontStyle, fontSizePt, bold) <= safeMaxPt) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (estimateTextWidthPt(word, fontStyle, fontSizePt, bold) > safeMaxPt) {
        let slice = '';
        for (const ch of word) {
          if (estimateTextWidthPt(slice + ch, fontStyle, fontSizePt, bold) > safeMaxPt && slice) {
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

  // Prevent single-word orphan last lines (minimum 2 words on final line)
  if (lines.length >= 2) {
    const lastIdx = lines.length - 1;
    const lastWords = lines[lastIdx].trim().split(/\s+/);
    const prevWords = lines[lastIdx - 1].trim().split(/\s+/);
    if (lastWords.length === 1 && prevWords.length >= 2) {
      const moved = prevWords[prevWords.length - 1];
      const candidateLast = `${moved} ${lastWords[0]}`;
      if (estimateTextWidthPt(candidateLast, fontStyle, fontSizePt, bold) <= safeMaxPt) {
        lines[lastIdx - 1] = prevWords.slice(0, -1).join(' ');
        lines[lastIdx] = candidateLast;
      }
    }
  }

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
    showPhotoSlotPlaceholder?: boolean;
    mode?: 'preview' | 'ats-pdf';
  }
): ResumeLayoutResult {
  const country = options?.country ?? 'US';
  const rule = getCountryRule(country);
  const pageSize = pageSizeOverride ?? rule.defaultPageSize;
  const sectionOrder = options?.sectionOrder ?? template.sections.order;
  const showFullUrls = Boolean(options?.showFullUrls);
  const mode = options?.mode ?? 'preview';
  const isRirekishoVisual = template.header.style === 'boxed-grid' && mode !== 'ats-pdf';

  // Country rule always wins on photo visibility (e.g. US and UK hide photos even if template has a slot)
  const rawPhotoUrl = (options?.photoDataUrl ?? '').trim();
  const wantsPhotoSlot =
    template.header.photoSlot !== 'none' &&
    rule.photo.visibility !== 'hidden' &&
    (Boolean(rawPhotoUrl) ||
      Boolean(options?.showPhotoSlotPlaceholder) ||
      Boolean(template.header.photoDefaultEnabled));
  const hasPhoto = wantsPhotoSlot && (Boolean(rawPhotoUrl) || shouldRenderPhoto(rule, 'placeholder'));

  const dims = PAGE_DIMENSIONS_PT[pageSize] ?? PAGE_DIMENSIONS_PT.a4;
  const marginX = template.page.marginXPt;
  const marginTop = template.page.marginTopPt;
  const marginBottom = template.page.marginBottomPt;
  const footerTopPt = dims.height - 32;
  const contentWidth = dims.width - marginX * 2;
  const isBandHeader = template.header.style === 'dark-band';
  const bandPadX = isBandHeader ? 14 : 0;
  const bandPadY = isBandHeader ? 12 : 0;
  const photoWidthPt = template.header.photoShape === 'circle' ? 54 : 56;
  const photoHeightPt = template.header.photoShape === 'circle' ? 54 : 70;
  const photoGapPt = 14;
  const photoBox: LayoutPhotoBox | undefined = hasPhoto
    ? {
        topPt: marginTop + (isBandHeader ? bandPadY : isRirekishoVisual ? 8 : 0),
        leftPt:
          template.header.photoSlot === 'in-band'
            ? marginX + bandPadX
            : dims.width - marginX - bandPadX - photoWidthPt - (isRirekishoVisual ? 8 : 0),
        widthPt: photoWidthPt,
        heightPt: photoHeightPt,
        dataUrl: rawPhotoUrl,
        shape: template.header.photoShape,
        isPlaceholder: !rawPhotoUrl,
      }
    : undefined;
  const headerLeftX =
    marginX +
    bandPadX +
    (isRirekishoVisual ? 8 : 0) +
    (photoBox && template.header.photoSlot === 'in-band' ? photoWidthPt + photoGapPt : 0);
  const availableHeaderSpan = contentWidth - bandPadX * 2 - (isRirekishoVisual ? 16 : 0);
  const headerWidth = photoBox ? availableHeaderSpan - photoWidthPt - photoGapPt : availableHeaderSpan;

  const fontStyle = template.typography.pdfFontStyle;
  const bodySize = Math.min(12, Math.max(9.5, template.typography.bodySizePt));
  const bodyLineH = bodySize * template.typography.lineHeightMultiplier;
  const smallSize = Math.max(9, bodySize - 0.5);
  const smallLineH = smallSize * 1.32;
  const sectionGapPt = template.sections.gapPt;

  const darkHex = accent.textHex || '#18181B';
  const mutedHex = accent.mutedHex || '#475569';
  const ruleHex = accent.ruleHex || '#CBD5E1';
  const accentHex = accent.hex;
  const headingAccentHex = template.header.nameRuleOnly ? darkHex : accentHex;
  const nameColorHex = isBandHeader
    ? template.header.bandTextHex || '#F8FAFC'
    : template.header.nameRuleOnly
      ? darkHex
      : accentHex;
  const nameRuleColorHex =
    template.header.fixedRuleHex && accent.id === 'charcoal'
      ? template.header.fixedRuleHex
      : accentHex;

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
    maxWidthPt = contentWidth,
    xPt = marginX,
    focusTag?: string
  ) => {
    const sep = '  |  ';
    const sepW = estimateTextWidthPt(sep, fontStyle, fontSizePt, false);
    const lines: LayoutToken[][] = [];
    let currentLine: LayoutToken[] = [];
    let currentW = 0;

    for (const tok of tokens) {
      const cleanText = sanitizeForPdf(tok.text);
      if (!cleanText) continue;
      const w = estimateTextWidthPt(cleanText, fontStyle, fontSizePt, Boolean(tok.bold));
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
        leftPt: xPt,
        widthPt: maxWidthPt,
        fontSizePt,
        lineHeightPt,
        align,
        italic,
        tokens: lineTokens,
        focusTag,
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
    italic = false,
    focusTag?: string
  ) => {
    const lines = wrapLayoutLines(text, maxW, fontStyle, fontSizePt, false);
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
        focusTag,
      });
      topPt += lineHeightPt;
    }
  };

  const pushSectionHeading = (key: ResumeSectionKey, customTitle?: string) => {
    const effectiveHeadingStyle: TemplateHeadingStyle =
      template.sections.headingStyle === 'boxed-header' && mode === 'ats-pdf'
        ? 'rule-below'
        : template.sections.headingStyle;
    const title = customTitle ?? getCountrySectionHeading(country, key);
    ensureSpace(32);
    topPt += sectionGapPt;
    pushElement({
      kind: 'section-heading',
      topPt,
      leftPt: marginX,
      widthPt: contentWidth,
      fontSizePt: 11,
      title: title.toUpperCase(),
      headingStyle: effectiveHeadingStyle,
      accentHex: headingAccentHex,
      ruleHex,
      focusTag: key,
    });
    topPt +=
      effectiveHeadingStyle === 'uppercase-bar' || effectiveHeadingStyle === 'boxed-header'
        ? 20
        : 18;
  };

  const pushBullet = (raw: string, focusTag?: string) => {
    const clean = sanitizeForPdf(stripLeadingBullet(raw).replace(/\s*[\r\n]+\s*/g, ' '));
    if (!clean) return;
    const indentPt = template.bullets.indentPt;
    const hangingPt = template.bullets.hangingIndentPt;
    const bulletXPt = marginX + indentPt;
    const textXPt = marginX + hangingPt;
    const lines = wrapLayoutLines(clean, contentWidth - hangingPt, fontStyle, bodySize, false);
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
        bulletMarker: template.bullets.marker,
        bulletColorHex: headingAccentHex,
        tokens: [{ text: line, colorHex: darkHex }],
        darkHex,
        focusTag,
      });
      topPt += bodyLineH;
    });
  };

  // ── HEADER BLOCK
  const headerAlign = template.header.alignment;
  const nameSize = template.header.nameSizePt;
  const nameText = sanitizeForPdf(data.personal.fullName || 'Your Name');
  const headerStartY = topPt;
  const headerBandIndex = currentPage().elements.length;

  if (isBandHeader) {
    topPt += bandPadY;
  } else if (isRirekishoVisual) {
    topPt += 8;
  }

  pushElement({
    kind: 'header-name',
    topPt,
    leftPt: headerLeftX,
    widthPt: headerWidth,
    fontSizePt: nameSize,
    lineHeightPt: nameSize * 1.15,
    align: headerAlign,
    text: nameText,
    colorHex: nameColorHex,
    focusTag: 'personal:fullName',
  });
  topPt += nameSize * 1.12;

  if (template.header.nameRuleOnly && mode !== 'ats-pdf') {
    pushElement({
      kind: 'divider',
      topPt: topPt + 1,
      leftPt: headerLeftX,
      widthPt: Math.min(headerWidth, 160),
      thicknessPt: 1.5,
      colorHex: nameRuleColorHex,
    });
    topPt += 6;
  }

  if (data.personal.targetRole.trim()) {
    const rawRole = sanitizeForPdf(data.personal.targetRole.trim());
    pushElement({
      kind: 'header-role',
      topPt,
      leftPt: headerLeftX,
      widthPt: headerWidth,
      fontSizePt: 11,
      lineHeightPt: 15,
      align: headerAlign,
      text: template.header.titleStyle === 'uppercase-subtle' ? rawRole.toUpperCase() : rawRole,
      colorHex: isBandHeader ? template.header.bandMutedHex || '#CBD5E1' : mutedHex,
      uppercase: template.header.titleStyle === 'uppercase-subtle',
      focusTag: 'personal:targetRole',
    });
    topPt += 15;
  }

  // Contact line: email & phone ALWAYS plain text; external links use short labels unless toggled
  const contactTextColor = isBandHeader ? template.header.bandMutedHex || '#CBD5E1' : mutedHex;
  const contactLinkColor = isBandHeader
    ? template.header.bandTextHex || '#F8FAFC'
    : headingAccentHex;
  const contactTokens: LayoutToken[] = [];
  if (data.personal.email.trim()) {
    contactTokens.push({ text: data.personal.email.trim(), colorHex: contactTextColor, focusTag: 'personal:email' });
  }
  if (rule.personalFields.phone.visibility !== 'hidden' && data.personal.phone.trim()) {
    contactTokens.push({ text: data.personal.phone.trim(), colorHex: contactTextColor, focusTag: 'personal:phone' });
  }
  if (rule.personalFields.city.visibility !== 'hidden' && data.personal.city.trim()) {
    contactTokens.push({ text: data.personal.city.trim(), colorHex: contactTextColor, focusTag: 'personal:city' });
  }
  if (data.personal.linkedin.trim()) {
    const href = buildValidHref(data.personal.linkedin);
    contactTokens.push({
      text: formatShortLinkLabel(data.personal.linkedin, 'linkedin', undefined, showFullUrls),
      href,
      colorHex: href ? contactLinkColor : contactTextColor,
      focusTag: 'personal:linkedin',
    });
  }
  if (data.personal.portfolio.trim()) {
    const href = buildValidHref(data.personal.portfolio);
    contactTokens.push({
      text: formatShortLinkLabel(data.personal.portfolio, 'portfolio', undefined, showFullUrls),
      href,
      colorHex: href ? contactLinkColor : contactTextColor,
      focusTag: 'personal:portfolio',
    });
  }

  if (contactTokens.length > 0) {
    pushTokenLines(contactTokens, smallSize, smallLineH, headerAlign, false, headerWidth, headerLeftX, 'personal:contact');
  }

  if (photoBox) {
    topPt = Math.max(topPt, photoBox.topPt + photoBox.heightPt + (isRirekishoVisual ? 8 : 6));
  } else {
    topPt += 4;
  }

  if (isBandHeader) {
    topPt += bandPadY - 2;
    currentPage().elements.splice(headerBandIndex, 0, {
      kind: 'header-band',
      topPt: headerStartY,
      leftPt: marginX,
      widthPt: contentWidth,
      heightPt: topPt - headerStartY,
      bgHex: template.header.bandBgHex || accentHex,
    });
    topPt += 6;
  } else if (isRirekishoVisual) {
    topPt += 6;
    currentPage().elements.splice(headerBandIndex, 0, {
      kind: 'grid-box',
      topPt: headerStartY,
      leftPt: marginX,
      widthPt: contentWidth,
      heightPt: topPt - headerStartY,
      borderHex: '#334155',
      fillHex: '#F8FAFC',
    });
    topPt += 6;
  } else if (template.header.dividerStyle !== 'none') {
    pushElement({
      kind: 'divider',
      topPt,
      leftPt: marginX,
      widthPt: contentWidth,
      thicknessPt: template.header.dividerStyle === 'accent' ? 1.1 : 0.75,
      colorHex: template.header.dividerStyle === 'accent' ? nameRuleColorHex : ruleHex,
    });
    topPt += 8;
  } else {
    topPt += 4;
  }

  // ── BODY SECTIONS (strictly single-column flow)
  for (const section of sectionOrder) {
    if (section === 'summary' && data.summary.trim()) {
      pushSectionHeading('summary');
      pushWrappedLines(data.summary, marginX, contentWidth, bodySize, bodyLineH, darkHex, false, 'summary');
      topPt += 3;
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
        false,
        'skills'
      );
      topPt += 3;
    }

    if (section === 'experience' && data.experience.length > 0) {
      pushSectionHeading('experience');
      const roleBold = template.entries.roleTitleWeight === 'bold';
      const companyItalic = template.entries.companyLineStyle === 'italic-muted';
      data.experience.forEach((exp, idx) => {
        if (idx > 0) topPt += 5;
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
          roleBold,
          focusTag: `experience:${exp.id}:role`,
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
            italic: companyItalic,
            focusTag: `experience:${exp.id}:company`,
          });
          topPt += smallLineH + 2;
        }

        for (const bullet of exp.bullets) {
          pushBullet(bullet, `experience:${exp.id}:bullets`);
        }
      });
      topPt += 3;
    }

    if (section === 'projects') {
      const items =
        template.sections.publicationsAfterEducation && data.publications?.length
          ? data.publications
          : data.projects;
      if (items.length > 0) {
        pushSectionHeading(
          'projects',
          template.sections.publicationsAfterEducation ? 'Publications & Research' : undefined
        );
        const roleBold = template.entries.roleTitleWeight === 'bold';
        items.forEach((proj, idx) => {
          if (idx > 0) topPt += 5;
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
            roleBold,
            focusTag: `projects:${proj.id}:name`,
          });
          topPt += bodyLineH;

          const projTokens: LayoutToken[] = [];
          if (proj.techStack.trim()) {
            projTokens.push({ text: proj.techStack.trim(), colorHex: mutedHex, italic: true, focusTag: `projects:${proj.id}:techStack` });
          }
          if (proj.link.trim()) {
            const href = buildValidHref(proj.link);
            projTokens.push({
              text: formatShortLinkLabel(proj.link, 'project', proj.name, showFullUrls),
              href,
              colorHex: href ? headingAccentHex : mutedHex,
              italic: true,
              focusTag: `projects:${proj.id}:link`,
            });
          }
          if (projTokens.length > 0) {
            pushTokenLines(projTokens, smallSize, smallLineH, 'left', true, contentWidth, marginX, `projects:${proj.id}:meta`);
            topPt += 2;
          }

          for (const bullet of proj.bullets) {
            pushBullet(bullet, `projects:${proj.id}:bullets`);
          }
        });
        topPt += 3;
      }
    }

    if (section === 'education' && data.education.length > 0) {
      pushSectionHeading('education');
      const roleBold = template.entries.roleTitleWeight === 'bold';
      const companyItalic = template.entries.companyLineStyle === 'italic-muted';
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
          roleBold,
          focusTag: `education:${edu.id}:degree`,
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
            italic: companyItalic,
            focusTag: `education:${edu.id}:school`,
          });
          topPt += smallLineH;
        }

        const eduMeta = formatEducationSummary(edu);
        if (eduMeta) {
          pushWrappedLines(eduMeta, marginX, contentWidth, smallSize, smallLineH, darkHex, false, `education:${edu.id}:details`);
        }
      });
      topPt += 3;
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
        const startX = marginX + template.bullets.hangingIndentPt;
        const bulletX = marginX + template.bullets.indentPt;
        const tokens: LayoutToken[] = [];
        if (metaStr) tokens.push({ text: sanitizeForPdf(metaStr), colorHex: darkHex });
        if (url) {
          if (metaStr) tokens.push({ text: '  |  ', colorHex: mutedHex });
          const href = buildValidHref(url);
          tokens.push({
            text: sanitizeForPdf(formatShortLinkLabel(url, 'certification', cert.name, showFullUrls)),
            href,
            colorHex: href ? headingAccentHex : mutedHex,
          });
        }

        const totalText = tokens.map((t) => t.text).join('');
        const maxBulletW = contentWidth - template.bullets.hangingIndentPt;
        const certFocusTag = `certifications:${cert.id}`;
        if (estimateTextWidthPt(totalText, fontStyle, bodySize, false) <= maxBulletW) {
          pushElement({
            kind: 'bullet-line',
            topPt,
            leftPt: marginX,
            bulletXPt: bulletX,
            textXPt: startX,
            fontSizePt: bodySize,
            lineHeightPt: bodyLineH,
            showBulletMark: true,
            bulletMarker: template.bullets.marker,
            bulletColorHex: headingAccentHex,
            tokens,
            darkHex,
            focusTag: certFocusTag,
          });
          topPt += bodyLineH;
        } else {
          if (metaStr) {
            const lines = wrapLayoutLines(metaStr, maxBulletW, fontStyle, bodySize, false);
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
                bulletMarker: template.bullets.marker,
                bulletColorHex: headingAccentHex,
                tokens: [{ text: line, colorHex: darkHex }],
                darkHex,
                focusTag: certFocusTag,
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
              bulletMarker: template.bullets.marker,
              bulletColorHex: headingAccentHex,
              tokens: [
                {
                  text: sanitizeForPdf(formatShortLinkLabel(url, 'certification', cert.name, showFullUrls)),
                  href,
                  colorHex: href ? headingAccentHex : mutedHex,
                },
              ],
              darkHex,
              focusTag: certFocusTag,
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
    topPt += sectionGapPt;
    pushElement({
      kind: 'section-heading',
      topPt,
      leftPt: marginX,
      widthPt: contentWidth,
      fontSizePt: 11,
      title: 'RIREKISHO NOTES',
      headingStyle: template.sections.headingStyle === 'boxed-header' && mode === 'ats-pdf'
        ? 'rule-below'
        : template.sections.headingStyle,
      accentHex: headingAccentHex,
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
