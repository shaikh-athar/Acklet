// apps/tool-resume-builder/src/utils/print-document.util.ts
// Isolated print-only HTML generator and hidden-iframe printer so browser printing
// prints ONLY the generated multi-page resume (exact layout engine output) or ONLY the
// generated cover letter — never Acklet tool chrome, sidebars, menus, or sticky bars.

import type {
  CountryCode,
  CoverLetterDraft,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from '../models/resume.models';
import { PAGE_DIMENSIONS_PT, buildResumeLayout, type LayoutToken } from './resume-layout.util';

const PRINT_FRAME_ID = 'rb-isolated-print-frame';

function escHtml(value: string): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTokensHtml(tokens: LayoutToken[], fallbackColor: string, linkColor: string): string {
  return tokens
    .map((tok) => {
      const txt = escHtml(tok.text);
      if (tok.href) {
        return `<a class="rb-link" href="${escHtml(tok.href)}" style="color:${escHtml(tok.colorHex || linkColor)}">${txt}</a>`;
      }
      return `<span style="color:${escHtml(tok.colorHex || fallbackColor)}">${txt}</span>`;
    })
    .join('');
}

/**
 * Builds standalone printable HTML containing strictly all generated resume pages
 * from the shared paginated layout engine (one fixed page box per sheet, zero UI chrome).
 */
export function buildPrintableResumeHtml(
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
): string {
  const layout = buildResumeLayout(data, template, accent, pageSize, {
    country: options?.country,
    sectionOrder: options?.sectionOrder,
    showFullUrls: options?.showFullUrls,
    photoDataUrl: options?.photoDataUrl,
  });

  const cssPageSize = layout.pageSize === 'a4' ? 'A4 portrait' : 'letter portrait';

  const pagesHtml = layout.pages
    .map((page) => {
      const contentW = page.widthPt - page.marginXPt * 2;
      const elementsHtml = page.elements
        .map((el) => {
          switch (el.kind) {
            case 'header-band':
              return `<div class="el" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;height:${el.heightPt}pt;background:${escHtml(el.bgHex)};border-radius:4pt"></div>`;
            case 'grid-box':
              return `<div class="el" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;height:${el.heightPt}pt;border:0.75pt solid ${escHtml(el.borderHex)};background:${escHtml(el.fillHex || 'transparent')}"></div>`;
            case 'header-name':
              return `<h1 class="el name ${el.align === 'center' ? 'center' : ''}" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;font-size:${el.fontSizePt}pt;color:${escHtml(el.colorHex)}">${escHtml(el.text)}</h1>`;
            case 'header-role':
              return `<p class="el role ${el.align === 'center' ? 'center' : ''}" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;font-size:${el.fontSizePt}pt;color:${escHtml(el.colorHex)}">${escHtml(el.text)}</p>`;
            case 'divider':
              return `<div class="el line" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;height:${el.thicknessPt}pt;background:${escHtml(el.colorHex)}"></div>`;
            case 'section-heading':
              return `<h2 class="el heading ${escHtml(el.headingStyle)}" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;color:${escHtml(el.accentHex)};--rb-accent:${escHtml(el.accentHex)};--rb-rule:${escHtml(el.ruleHex)}">${escHtml(el.title)}</h2>`;
            case 'text-line':
              return `<p class="el text ${el.bold ? 'bold' : ''} ${el.italic ? 'italic' : ''}" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${contentW}pt;font-size:${el.fontSizePt}pt;color:${escHtml(el.colorHex)}">${escHtml(el.text)}</p>`;
            case 'entry-header':
              return `<div class="el entry" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;font-size:${el.fontSizePt}pt"><strong style="color:${escHtml(el.darkHex)}">${escHtml(el.title)}</strong>${el.dateText ? `<span style="font-size:${el.smallSizePt}pt;color:${escHtml(el.mutedHex)}">${escHtml(el.dateText)}</span>` : ''}</div>`;
            case 'token-line':
              return `<p class="el tokens ${el.align === 'center' ? 'center' : ''} ${el.italic ? 'italic' : ''}" style="top:${el.topPt}pt;left:${el.leftPt}pt;width:${el.widthPt}pt;font-size:${el.fontSizePt}pt">${renderTokensHtml(el.tokens, '#475569', accent.hex)}</p>`;
            case 'bullet-line':
              return `<div class="el bullet" style="top:${el.topPt}pt;font-size:${el.fontSizePt}pt">${el.showBulletMark ? `<span class="b-dot" style="left:${el.bulletXPt}pt;color:${escHtml(el.bulletColorHex)}">&bull;</span>` : ''}<span class="b-text" style="left:${el.textXPt}pt;width:${page.widthPt - el.textXPt - page.marginXPt}pt">${renderTokensHtml(el.tokens, el.darkHex, accent.hex)}</span></div>`;
          }
        })
        .join('\n');

      const photoBoxHtml =
        page.pageNumber === 1 && layout.photoBox
          ? `<div class="rb-photo-box" style="top:${layout.photoBox.topPt}pt;left:${layout.photoBox.leftPt}pt;width:${layout.photoBox.widthPt}pt;height:${layout.photoBox.heightPt}pt"><img src="${escHtml(layout.photoBox.dataUrl)}" alt="Applicant headshot"/></div>`
          : '';

      const footerHtml = `<footer class="page-footer" style="top:${page.footerTopPt}pt;left:${page.marginXPt}pt;width:${contentW}pt">Page ${page.pageNumber} of ${layout.totalPages}</footer>`;

      return `<section class="sheet" style="width:${page.widthPt}pt;height:${page.heightPt}pt;font-family:${escHtml(template.fontFamilyCss)}">\n${elementsHtml}\n${photoBoxHtml}\n${footerHtml}\n</section>`;
    })
    .join('\n');

  const docTitle = escHtml(data.personal.fullName.trim() || 'Resume');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${docTitle} - Resume</title>
<style>
  @page { size: ${cssPageSize}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #18181b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { position: relative; overflow: hidden; background: #ffffff; page-break-after: always; break-after: page; }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .el, .page-footer { position: absolute; margin: 0; }
  .name { font-weight: 700; letter-spacing: -0.015em; line-height: 1.05; white-space: nowrap; overflow: hidden; }
  .role { line-height: 1.2; }
  .center { text-align: center; }
  .heading { font-size: 10.5pt; font-weight: 700; letter-spacing: 0.05em; line-height: 1.1; padding-bottom: 3pt; border-bottom: 0.8pt solid var(--rb-accent, #111827); }
  .heading.accent-left { border-bottom: 0.5pt solid var(--rb-rule, #cbd5e1); border-left: 3pt solid var(--rb-accent, #111827); padding-left: 6pt; }
  .heading.uppercase-bar { background: #f2f5fa; border-bottom: 0; padding: 2pt 4pt; }
  .heading.boxed-header { background: #f8fafc; border: 0.75pt solid #475569; padding: 2pt 5pt; }
  .heading.subtle-caps { border-bottom: 0.6pt solid var(--rb-rule, #cbd5e1); }
  .text { line-height: 1.25; white-space: nowrap; }
  .bold { font-weight: 700; }
  .italic { font-style: italic; }
  .entry { display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; line-height: 1.15; }
  .entry strong { font-weight: 700; }
  .entry span { flex-shrink: 0; }
  .tokens { line-height: 1.25; white-space: nowrap; overflow: hidden; }
  .bullet { left: 0; width: 100%; line-height: 1.25; }
  .b-dot, .b-text { position: absolute; top: 0; }
  .b-text { white-space: nowrap; }
  .rb-link { text-decoration: underline; text-underline-offset: 2px; }
  .page-footer { padding-top: 6pt; border-top: 0.5pt solid #e2e8f0; text-align: right; font-size: 8.5pt; color: #64748b; line-height: 1.1; }
  .rb-photo-box { position: absolute; border: 0.75pt solid #cbd5e1; background: #f8fafc; overflow: hidden; }
  .rb-photo-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}

/**
 * Builds standalone printable HTML containing strictly the generated Cover Letter.
 */
export function buildPrintableCoverLetterHtml(
  data: ResumeData,
  draft: CoverLetterDraft,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  pageSize: ResumePageSize = 'letter'
): string {
  const dims = PAGE_DIMENSIONS_PT[pageSize] ?? PAGE_DIMENSIONS_PT.letter;
  const cssPageSize = pageSize === 'a4' ? 'A4 portrait' : 'letter portrait';
  const name = escHtml(data.personal.fullName.trim() || 'Your Name');
  const contact = escHtml(
    [data.personal.targetRole, data.personal.email, data.personal.phone, data.personal.city]
      .map((s) => s.trim())
      .filter(Boolean)
      .join('  |  ')
  );

  const parasHtml = draft.paragraphs
    .map((p) => `<p class="cl-para">${escHtml(p).replace(/\r?\n/g, '<br/>')}</p>`)
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${name} - Cover Letter</title>
<style>
  @page { size: ${cssPageSize}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #18181b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .cl-sheet { width: ${dims.width}pt; min-height: ${dims.height}pt; padding: 48pt 54pt; font-family: ${escHtml(template.fontFamilyCss)}; background: #ffffff; }
  .cl-head { border-bottom: 1.4pt solid ${escHtml(accent.hex)}; padding-bottom: 8pt; margin-bottom: 18pt; }
  .cl-name { margin: 0; font-size: 18pt; font-weight: 700; color: ${escHtml(accent.hex)}; }
  .cl-contact { margin: 4pt 0 0; font-size: 9.5pt; color: #475569; }
  .cl-body { display: flex; flex-direction: column; gap: 11pt; }
  .cl-para { margin: 0; font-size: 10.5pt; line-height: 1.58; color: #18181b; }
</style>
</head>
<body>
<article class="cl-sheet">
  <header class="cl-head">
    <h1 class="cl-name">${name}</h1>
    ${contact ? `<p class="cl-contact">${contact}</p>` : ''}
  </header>
  <div class="cl-body">
    ${parasHtml}
  </div>
</article>
</body>
</html>`;
}

function printHtmlViaIsolatedIframe(html: string): void {
  if (typeof document === 'undefined') return;

  const existing = document.getElementById(PRINT_FRAME_ID);
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = PRINT_FRAME_ID;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';

  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument ?? win?.document;
  if (!doc || !win) return;

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.isConnected) iframe.remove();
    }, 300);
  };
  win.addEventListener('afterprint', cleanup, { once: true });

  setTimeout(() => {
    win.focus();
    win.print();
  }, 60);
}

export function printResumeDocument(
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
): void {
  const html = buildPrintableResumeHtml(data, template, accent, pageSize, options);
  printHtmlViaIsolatedIframe(html);
}

export function printCoverLetterDocument(
  data: ResumeData,
  draft: CoverLetterDraft,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  pageSize: ResumePageSize = 'letter'
): void {
  const html = buildPrintableCoverLetterHtml(data, draft, template, accent, pageSize);
  printHtmlViaIsolatedIframe(html);
}
