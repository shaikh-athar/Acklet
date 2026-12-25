// apps/tool-resume-checker/src/utils/checker-report-export.util.ts
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { sanitizeForPdf, type ResumeCheckerReport } from '@acklet/shared/resume';

export function buildCheckerSummaryText(report: ResumeCheckerReport): string {
  const lines: string[] = [];
  lines.push(`Resume ATS Checker Report — ${report.fileName}`);
  lines.push(`Target country: ${report.countryNotes.countryName}`);
  lines.push(
    report.isScannedBlocked || report.overallScore === null
      ? `Overall Score: OCR needed (scanned PDF with no selectable text)`
      : `Overall Score: ${report.overallScore}/100 (${report.label})`
  );
  lines.push('');
  lines.push('Sub-scores:');
  for (const sub of report.subScores) {
    if (sub.unavailableReason && sub.id === 'job-match') {
      lines.push(`- ${sub.label} (${sub.weightPercent}% weight): ${sub.unavailableReason}`);
    } else {
      lines.push(
        `- ${sub.label} (${sub.weightPercent}% weight): ${sub.earned}/${sub.max} (${sub.percent}%)`
      );
    }
  }

  if (report.topImprovements.length > 0) {
    lines.push('');
    lines.push('Top Improvements (biggest impact first):');
    for (const imp of report.topImprovements) {
      const gain = imp.potentialGain > 0 ? ` (+${imp.potentialGain} pts)` : '';
      lines.push(`${imp.rank}. [${imp.subScoreLabel}] ${imp.title}${gain} — ${imp.exactFix}`);
    }
  }

  if (report.missingItems.length > 0) {
    lines.push('');
    lines.push('Missing Items:');
    for (const m of report.missingItems) {
      lines.push(`- ${m.item} (${m.source}): ${m.whyExpected}`);
    }
  }

  if (report.keywordMatch) {
    lines.push('');
    lines.push(
      `Job Match: ${report.keywordMatch.matchPercent}% (${report.keywordMatch.matched.length}/${report.keywordMatch.totalKeywords})`
    );
    if (report.keywordMatch.missing.length > 0) {
      lines.push(`Missing keywords: ${report.keywordMatch.missing.join(', ')}`);
    }
  }

  return lines.join('\n');
}

function wrapTextToWidth(
  text: string,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  size: number,
  maxWidth: number
): string[] {
  const clean = sanitizeForPdf(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

export async function generateCheckerReportPdf(report: ResumeCheckerReport): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 48;
  const maxWidth = pageWidth - marginX * 2;
  const bottomLimit = 54;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - 50;

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < bottomLimit) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - 50;
    }
  };

  const drawWrapped = (
    text: string,
    options: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; indent?: number; gapAfter?: number } = {}
  ) => {
    const size = options.size ?? 10;
    const font = options.bold ? fontBold : fontRegular;
    const color = options.color ?? rgb(0.11, 0.14, 0.2);
    const indent = options.indent ?? 0;
    const lines = wrapTextToWidth(text, font, size, maxWidth - indent);
    const lineHeight = size * 1.4;
    for (const line of lines) {
      ensureSpace(lineHeight + 4);
      page.drawText(line, { x: marginX + indent, y: cursorY, size, font, color });
      cursorY -= lineHeight;
    }
    if (options.gapAfter) cursorY -= options.gapAfter;
  };

  // Header
  drawWrapped('Resume ATS Checker Report', { size: 18, bold: true, color: rgb(0.08, 0.11, 0.18), gapAfter: 4 });
  drawWrapped(
    `File: ${report.fileName}  |  Country: ${report.countryNotes.countryName}  |  Pages: ${report.pageCount}`,
    { size: 10, color: rgb(0.35, 0.4, 0.48), gapAfter: 10 }
  );

  // Score
  const scoreLine =
    report.isScannedBlocked || report.overallScore === null
      ? 'Overall Score: OCR needed (scanned PDF with no selectable text)'
      : `Overall ATS Score: ${report.overallScore}/100 (${report.label})`;
  drawWrapped(scoreLine, { size: 14, bold: true, color: rgb(0.15, 0.39, 0.92), gapAfter: 8 });

  // Sub-scores
  drawWrapped('Sub-Scores & Weights', { size: 12, bold: true, gapAfter: 4 });
  for (const sub of report.subScores) {
    const val =
      sub.unavailableReason && sub.id === 'job-match'
        ? sub.unavailableReason
        : `${sub.earned}/${sub.max} (${sub.percent}%)`;
    drawWrapped(`• ${sub.label} (${sub.weightPercent}% weight): ${val}`, { size: 10, indent: 8 });
  }
  cursorY -= 8;

  // Top 5 Improvements
  if (report.topImprovements.length > 0) {
    drawWrapped('Top Improvements (Biggest Impact First)', { size: 12, bold: true, gapAfter: 4 });
    for (const imp of report.topImprovements) {
      const gain = imp.potentialGain > 0 ? ` (+${imp.potentialGain} pts)` : '';
      drawWrapped(`${imp.rank}. ${imp.title}${gain} [${imp.subScoreLabel}]`, { size: 10, bold: true, indent: 8 });
      drawWrapped(`Fix: ${imp.exactFix}`, { size: 9.5, indent: 18, color: rgb(0.28, 0.33, 0.41), gapAfter: 4 });
    }
    cursorY -= 4;
  }

  // Missing Items
  if (report.missingItems.length > 0) {
    drawWrapped('Missing Items', { size: 12, bold: true, gapAfter: 4 });
    for (const m of report.missingItems) {
      drawWrapped(`• ${m.item} (${m.source})`, { size: 10, bold: true, indent: 8 });
      drawWrapped(m.whyExpected, { size: 9.5, indent: 18, color: rgb(0.28, 0.33, 0.41), gapAfter: 3 });
    }
    cursorY -= 4;
  }

  // Detailed Results
  drawWrapped('Detailed Check Results', { size: 12, bold: true, gapAfter: 4 });
  for (const sub of report.subScores) {
    if (sub.checks.length === 0) continue;
    drawWrapped(`${sub.label} (${sub.earned}/${sub.max})`, { size: 10.5, bold: true, gapAfter: 2 });
    for (const chk of sub.checks) {
      const tag = chk.severity === 'pass' ? 'PASS' : chk.severity === 'warn' ? 'WARN' : 'FAIL';
      drawWrapped(`[${tag}] ${chk.title}`, { size: 9.5, bold: true, indent: 8 });
      drawWrapped(`Found: ${chk.whatWeFound}`, { size: 9, indent: 16, color: rgb(0.3, 0.35, 0.43) });
      if (chk.severity !== 'pass') {
        drawWrapped(`Fix: ${chk.exactFix}`, { size: 9, indent: 16, color: rgb(0.2, 0.25, 0.33), gapAfter: 3 });
      }
    }
    cursorY -= 4;
  }

  // Country Notes
  drawWrapped(`Country Notes (${report.countryNotes.countryName})`, { size: 12, bold: true, gapAfter: 4 });
  for (const item of report.countryNotes.items) {
    drawWrapped(`• ${item.label}: ${item.value} (${item.sourceUrl})`, { size: 9.5, indent: 8 });
  }

  return pdfDoc.save();
}
