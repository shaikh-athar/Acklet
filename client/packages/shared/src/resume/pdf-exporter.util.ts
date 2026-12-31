// packages/shared/src/resume/pdf-exporter.util.ts
import { PDFDocument, PDFFont, PDFImage, PDFPage, PDFString, StandardFonts, rgb } from 'pdf-lib';
import type {
  CountryCode,
  CoverLetterDraft,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from './resume.models';
import { PAGE_DIMENSIONS_PT, buildResumeLayout } from './resume-layout.util';
import { sanitizeForPdf } from './text-sanitize.util';

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0.07,
    Number.isFinite(g) ? g : 0.09,
    Number.isFinite(b) ? b : 0.15
  );
}

export interface PdfGenerationResult {
  bytes: Uint8Array;
  pageCount: number;
}

/**
 * Generates an ATS-safe PDF directly from the shared paginated layout engine so
 * page breaks, text, spacing, and link labels match the live preview 1-for-1.
 */
function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const base64 = match[2];
  try {
    if (typeof atob === 'function') {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { mime, bytes };
    }
    if (typeof Buffer !== 'undefined') {
      return { mime, bytes: new Uint8Array(Buffer.from(base64, 'base64')) };
    }
  } catch {
    return null;
  }
  return null;
}

async function convertWebpToPngBytes(dataUrl: string): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 260;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const decoded = decodeDataUrl(canvas.toDataURL('image/png'));
        resolve(decoded?.bytes ?? null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function embedPhotoImage(pdfDoc: PDFDocument, dataUrl: string): Promise<PDFImage | null> {
  const parsed = decodeDataUrl(dataUrl);
  if (!parsed) return null;
  try {
    if (parsed.mime === 'image/png') {
      return await pdfDoc.embedPng(parsed.bytes);
    }
    if (parsed.mime === 'image/jpeg' || parsed.mime === 'image/jpg') {
      return await pdfDoc.embedJpg(parsed.bytes);
    }
    if (parsed.mime === 'image/webp') {
      const pngBytes = await convertWebpToPngBytes(dataUrl);
      if (pngBytes) return await pdfDoc.embedPng(pngBytes);
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateResumePdf(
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
): Promise<PdfGenerationResult> {
  const layout = buildResumeLayout(data, template, accent, pageSize, {
    country: options?.country,
    sectionOrder: options?.sectionOrder,
    showFullUrls: options?.showFullUrls,
    photoDataUrl: options?.photoDataUrl,
    mode: 'ats-pdf',
  });

  const pdfDoc = await PDFDocument.create();
  const fullName = sanitizeForPdf(data.personal.fullName || 'Resume');
  pdfDoc.setTitle(`${fullName} — Resume`);
  pdfDoc.setAuthor(fullName);
  pdfDoc.setSubject('ATS-Friendly Resume');
  pdfDoc.setCreator('Acklet Resume Builder');

  const regular = await pdfDoc.embedFont(
    template.typography.pdfFontStyle === 'serif' ? StandardFonts.TimesRoman : StandardFonts.Helvetica
  );
  const bold = await pdfDoc.embedFont(
    template.typography.pdfFontStyle === 'serif'
      ? StandardFonts.TimesRomanBold
      : StandardFonts.HelveticaBold
  );
  const italic = await pdfDoc.embedFont(
    template.typography.pdfFontStyle === 'serif'
      ? StandardFonts.TimesRomanItalic
      : StandardFonts.HelveticaOblique
  );

  const addLinkAnnotation = (
    targetPage: PDFPage,
    x: number,
    y: number,
    width: number,
    height: number,
    uri: string
  ) => {
    if (!uri || width <= 0) return;
    const annot = pdfDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x, y - 2, x + width, y + height + 1],
      Border: [0, 0, 0],
      A: pdfDoc.context.obj({
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(uri),
      }),
    });
    targetPage.node.addAnnot(pdfDoc.context.register(annot));
  };

  const drawText = (
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    font: PDFFont,
    size: number,
    colorHex: string,
    href?: string
  ) => {
    const clean = sanitizeForPdf(text);
    if (!clean) return;
    const color = hexToRgb(colorHex);
    page.drawText(clean, { x, y, size, font, color });
    if (href) {
      const w = font.widthOfTextAtSize(clean, size);
      page.drawLine({
        start: { x, y: y - 1.2 },
        end: { x: x + w, y: y - 1.2 },
        thickness: 0.45,
        color,
      });
      addLinkAnnotation(page, x, y, w, size, href);
    }
  };

  const embeddedPhoto = layout.photoBox
    ? await embedPhotoImage(pdfDoc, layout.photoBox.dataUrl)
    : null;

  for (const layoutPage of layout.pages) {
    const page = pdfDoc.addPage([layoutPage.widthPt, layoutPage.heightPt]);
    const pageH = layoutPage.heightPt;
    const pageW = layoutPage.widthPt;
    const marginX = layoutPage.marginXPt;
    const toPdfY = (topPt: number, fontSizePt = 10) => pageH - topPt - fontSizePt * 0.82;

    if (layoutPage.pageNumber === 1 && layout.photoBox && embeddedPhoto) {
      const box = layout.photoBox;
      const boxY = pageH - box.topPt - box.heightPt;
      const scale = Math.min(box.widthPt / embeddedPhoto.width, box.heightPt / embeddedPhoto.height);
      const drawW = embeddedPhoto.width * scale;
      const drawH = embeddedPhoto.height * scale;
      const drawX = box.leftPt + (box.widthPt - drawW) / 2;
      const drawY = boxY + (box.heightPt - drawH) / 2;
      page.drawImage(embeddedPhoto, { x: drawX, y: drawY, width: drawW, height: drawH });
      page.drawRectangle({
        x: box.leftPt,
        y: boxY,
        width: box.widthPt,
        height: box.heightPt,
        borderWidth: 0.6,
        borderColor: rgb(0.8, 0.84, 0.88),
      });
    }

    for (const el of layoutPage.elements) {
      switch (el.kind) {
        case 'header-band': {
          const y = pageH - el.topPt - el.heightPt;
          page.drawRectangle({
            x: el.leftPt,
            y,
            width: el.widthPt,
            height: el.heightPt,
            color: hexToRgb(el.bgHex),
          });
          break;
        }
        case 'grid-box': {
          const y = pageH - el.topPt - el.heightPt;
          page.drawRectangle({
            x: el.leftPt,
            y,
            width: el.widthPt,
            height: el.heightPt,
            borderWidth: 0.7,
            borderColor: hexToRgb(el.borderHex),
          });
          break;
        }
        case 'header-name': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const w = bold.widthOfTextAtSize(el.text, el.fontSizePt);
          const x =
            el.align === 'center' ? el.leftPt + Math.max(0, (el.widthPt - w) / 2) : el.leftPt;
          drawText(page, el.text, x, y, bold, el.fontSizePt, el.colorHex);
          break;
        }
        case 'header-role': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const w = regular.widthOfTextAtSize(el.text, el.fontSizePt);
          const x =
            el.align === 'center' ? el.leftPt + Math.max(0, (el.widthPt - w) / 2) : el.leftPt;
          drawText(page, el.text, x, y, regular, el.fontSizePt, el.colorHex);
          break;
        }
        case 'divider': {
          const y = pageH - el.topPt;
          page.drawLine({
            start: { x: el.leftPt, y },
            end: { x: el.leftPt + el.widthPt, y },
            thickness: el.thicknessPt,
            color: hexToRgb(el.colorHex),
          });
          break;
        }
        case 'section-heading': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const accentColor = hexToRgb(el.accentHex);
          const ruleColor = hexToRgb(el.ruleHex);
          if (el.headingStyle === 'accent-left') {
            page.drawRectangle({
              x: el.leftPt,
              y: y - 2,
              width: 3,
              height: 12,
              color: accentColor,
            });
            drawText(page, el.title, el.leftPt + 9, y, bold, 10.5, el.accentHex);
            page.drawLine({
              start: { x: el.leftPt, y: y - 6 },
              end: { x: el.leftPt + el.widthPt, y: y - 6 },
              thickness: 0.5,
              color: ruleColor,
            });
          } else if (el.headingStyle === 'uppercase-bar') {
            page.drawRectangle({
              x: el.leftPt,
              y: y - 4,
              width: el.widthPt,
              height: 16,
              color: rgb(0.95, 0.96, 0.98),
            });
            drawText(page, el.title, el.leftPt + 4, y, bold, 10, el.accentHex);
          } else if (el.headingStyle === 'subtle-caps') {
            drawText(page, el.title, el.leftPt, y, bold, 10.5, el.accentHex);
            page.drawLine({
              start: { x: el.leftPt, y: y - 4 },
              end: { x: el.leftPt + el.widthPt, y: y - 4 },
              thickness: 0.6,
              color: ruleColor,
            });
          } else {
            drawText(page, el.title, el.leftPt, y, bold, 11, el.accentHex);
            page.drawLine({
              start: { x: el.leftPt, y: y - 4 },
              end: { x: el.leftPt + el.widthPt, y: y - 4 },
              thickness: 0.8,
              color: accentColor,
            });
          }
          break;
        }
        case 'text-line': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const font = el.bold ? bold : el.italic ? italic : regular;
          drawText(page, el.text, el.leftPt, y, font, el.fontSizePt, el.colorHex);
          break;
        }
        case 'entry-header': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const titleFont = el.roleBold ? bold : regular;
          drawText(page, el.title, el.leftPt, y, titleFont, el.fontSizePt, el.darkHex);
          if (el.dateText) {
            const dw = regular.widthOfTextAtSize(el.dateText, el.smallSizePt);
            drawText(
              page,
              el.dateText,
              el.leftPt + el.widthPt - dw,
              y,
              regular,
              el.smallSizePt,
              el.mutedHex
            );
          }
          break;
        }
        case 'token-line': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const lineFont = el.italic ? italic : regular;
          const totalW = el.tokens.reduce(
            (sum, tok) => sum + lineFont.widthOfTextAtSize(tok.text, el.fontSizePt),
            0
          );
          let cursorX =
            el.align === 'center'
              ? el.leftPt + Math.max(0, (el.widthPt - totalW) / 2)
              : el.leftPt;
          for (const tok of el.tokens) {
            const w = lineFont.widthOfTextAtSize(tok.text, el.fontSizePt);
            drawText(
              page,
              tok.text,
              cursorX,
              y,
              lineFont,
              el.fontSizePt,
              tok.colorHex ?? '#475569',
              tok.href
            );
            cursorX += w;
          }
          break;
        }
        case 'bullet-line': {
          const y = toPdfY(el.topPt, el.fontSizePt);
          const bulletPrefix = '\u2022 ';
          const bulletPrefixW = regular.widthOfTextAtSize(bulletPrefix, el.fontSizePt);
          let cursorX = el.textXPt;

          if (el.showBulletMark && el.tokens.length > 0 && !el.tokens[0].href) {
            const first = el.tokens[0];
            const combined = `${bulletPrefix}${first.text}`;
            drawText(
              page,
              combined,
              el.textXPt - bulletPrefixW,
              y,
              regular,
              el.fontSizePt,
              first.colorHex ?? el.darkHex
            );
            cursorX += regular.widthOfTextAtSize(first.text, el.fontSizePt);
            for (let i = 1; i < el.tokens.length; i++) {
              const tok = el.tokens[i];
              const w = regular.widthOfTextAtSize(tok.text, el.fontSizePt);
              drawText(
                page,
                tok.text,
                cursorX,
                y,
                regular,
                el.fontSizePt,
                tok.colorHex ?? el.darkHex,
                tok.href
              );
              cursorX += w;
            }
          } else {
            if (el.showBulletMark) {
              drawText(
                page,
                bulletPrefix,
                el.textXPt - bulletPrefixW,
                y,
                regular,
                el.fontSizePt,
                el.bulletColorHex
              );
            }
            for (const tok of el.tokens) {
              const w = regular.widthOfTextAtSize(tok.text, el.fontSizePt);
              drawText(
                page,
                tok.text,
                cursorX,
                y,
                regular,
                el.fontSizePt,
                tok.colorHex ?? el.darkHex,
                tok.href
              );
              cursorX += w;
            }
          }
          break;
        }
      }
    }

    // Draw reserved page footer strictly inside bottom safe zone
    const footerLineY = pageH - layoutPage.footerTopPt + 4;
    page.drawLine({
      start: { x: marginX, y: footerLineY },
      end: { x: pageW - marginX, y: footerLineY },
      thickness: 0.5,
      color: rgb(0.88, 0.90, 0.93),
    });
    const footerLabel = `Page ${layoutPage.pageNumber} of ${layoutPage.totalPages}`;
    const footerW = regular.widthOfTextAtSize(footerLabel, 8.5);
    drawText(
      page,
      footerLabel,
      pageW - marginX - footerW,
      footerLineY - 11,
      regular,
      8.5,
      '#64748B'
    );
  }

  const bytes = await pdfDoc.save();
  return {
    bytes,
    pageCount: pdfDoc.getPageCount(),
  };
}

/**
 * Generates a crisp single-page (or multi-page if extended) selectable-text PDF for the Cover Letter
 * matched to the active resume's typography, accent rule, and country page size (A4 / US Letter).
 */
export async function generateCoverLetterPdf(
  data: ResumeData,
  draft: CoverLetterDraft,
  template: ResumeTemplateSpec,
  accent: ResumeAccentSpec,
  pageSize: ResumePageSize = 'letter'
): Promise<PdfGenerationResult> {
  const dims = PAGE_DIMENSIONS_PT[pageSize] ?? PAGE_DIMENSIONS_PT.letter;
  const pdfDoc = await PDFDocument.create();
  const fullName = sanitizeForPdf(data.personal.fullName || 'Candidate');
  pdfDoc.setTitle(`${fullName} — Cover Letter`);
  pdfDoc.setAuthor(fullName);
  pdfDoc.setSubject('Cover Letter');
  pdfDoc.setCreator('Acklet Resume Builder');

  const regular = await pdfDoc.embedFont(
    template.pdfFontStyle === 'serif' ? StandardFonts.TimesRoman : StandardFonts.Helvetica
  );
  const bold = await pdfDoc.embedFont(
    template.pdfFontStyle === 'serif' ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold
  );

  const marginX = 52;
  const marginTop = 52;
  const marginBottom = 56;
  const contentWidth = dims.width - marginX * 2;
  const accentRgb = hexToRgb(accent.hex);
  const textRgb = rgb(0.09, 0.11, 0.15);
  const mutedRgb = rgb(0.39, 0.45, 0.55);

  let page = pdfDoc.addPage([dims.width, dims.height]);
  let cursorY = dims.height - marginTop;

  // Header
  if (fullName.trim()) {
    page.drawText(fullName, { x: marginX, y: cursorY - 16, size: 17, font: bold, color: accentRgb });
    cursorY -= 24;
  }
  const roleOrContact = [
    sanitizeForPdf(data.personal.targetRole),
    sanitizeForPdf(data.personal.email),
    sanitizeForPdf(data.personal.phone),
    sanitizeForPdf(data.personal.city),
  ]
    .filter(Boolean)
    .join('  |  ');
  if (roleOrContact) {
    page.drawText(roleOrContact, { x: marginX, y: cursorY - 9, size: 9.5, font: regular, color: mutedRgb });
    cursorY -= 16;
  }

  page.drawLine({
    start: { x: marginX, y: cursorY },
    end: { x: dims.width - marginX, y: cursorY },
    thickness: 1,
    color: accentRgb,
  });
  cursorY -= 22;

  const wrapParagraph = (paragraph: string, fontSize: number): string[] => {
    const clean = sanitizeForPdf(paragraph).replace(/\r\n/g, '\n');
    const blocks = clean.split('\n');
    const out: string[] = [];
    for (const block of blocks) {
      const words = block.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) continue;
      let line = words[0];
      for (let i = 1; i < words.length; i++) {
        const candidate = `${line} ${words[i]}`;
        if (regular.widthOfTextAtSize(candidate, fontSize) <= contentWidth) {
          line = candidate;
        } else {
          out.push(line);
          line = words[i];
        }
      }
      out.push(line);
    }
    return out;
  };

  const keptParagraphs = draft.paragraphs.filter(
    (_, idx) => draft.paragraphDecisions?.[idx] !== false
  );
  const bodyFontSize = 10.5;
  const lineHeight = 15;

  for (const para of keptParagraphs) {
    const lines = wrapParagraph(para, bodyFontSize);
    for (const line of lines) {
      if (cursorY - lineHeight < marginBottom) {
        page = pdfDoc.addPage([dims.width, dims.height]);
        cursorY = dims.height - marginTop;
      }
      page.drawText(line, {
        x: marginX,
        y: cursorY - bodyFontSize,
        size: bodyFontSize,
        font: regular,
        color: textRgb,
      });
      cursorY -= lineHeight;
    }
    cursorY -= 10;
  }

  const bytes = await pdfDoc.save();
  return {
    bytes,
    pageCount: pdfDoc.getPageCount(),
  };
}
