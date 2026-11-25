export interface InaccuracyHelpInfo {
  title: string;
  summary: string;
  whatMayChange: string[];
  recommendations: string[];
}

export const INACCURACY_HELP_DATA: Record<string, InaccuracyHelpInfo> = {
  'pdf->docx': {
    title: 'Converting PDF to Word (.docx)',
    summary: 'PDF is a fixed-position visual layout, while Word documents use reflowable text streams.',
    whatMayChange: [
      'Multi-column layouts and sidebars reflow into sequential paragraphs.',
      'Custom fonts may be substituted with standard system fonts.',
      'Decorative backgrounds and floating vector lines may be simplified.'
    ],
    recommendations: [
      'Choose "Editable text" in Customize if your goal is editing paragraphs.',
      'Choose "Balanced" or "Exact layout" to preserve spacing and margins.'
    ]
  },
  'pdf->xlsx': {
    title: 'Converting PDF to Excel (.xlsx)',
    summary: 'PDF tables are extracted by detecting visual cell borders and aligned text columns.',
    whatMayChange: [
      'Only detected tabular data is placed into spreadsheet cells.',
      'Paragraph text outside tables is omitted from the spreadsheet.',
      'Merged headers or borderless tables may require cell adjustments.'
    ],
    recommendations: [
      'Verify column alignments after downloading.',
      'Ensure source tables have consistent column boundaries.'
    ]
  },
  'pdf->odt': {
    title: 'Converting PDF to OpenDocument Text (.odt)',
    summary: 'Text and structural paragraphs are extracted into standard OpenDocument format.',
    whatMayChange: [
      'Fixed coordinate positions are reflowed into paragraph streams.',
      'Floating shapes and non-standard fonts are simplified.'
    ],
    recommendations: [
      'Review document headings and margins in your office application.'
    ]
  },
  'pdf->rtf': {
    title: 'Converting PDF to Rich Text (.rtf)',
    summary: 'Extracts formatted text paragraphs for universal word processor compatibility.',
    whatMayChange: [
      'Advanced vector drawings and complex tables reflow into plain text blocks.',
      'Page headers and footers become standard text lines.'
    ],
    recommendations: [
      'Ideal for importing text into legacy word processors.'
    ]
  },
  'scanned': {
    title: 'Text Recognition for Scanned Pages (OCR)',
    summary: 'Optical character recognition identifies letterforms from paper scans and photographs.',
    whatMayChange: [
      'Faint, skewed, or low-contrast text may have minor recognition differences.',
      'Handwritten notes are not recognized.'
    ],
    recommendations: [
      'Use clean 300 DPI scans with good lighting for best accuracy.'
    ]
  }
};

export function isLossyConversion(source?: string, target?: string, hasScannedPages?: boolean): boolean {
  if (!source || !target) return false;
  const s = source.toLowerCase().trim();
  const t = target.toLowerCase().trim();
  if (s === 'pdf' && ['docx', 'doc', 'xlsx', 'csv', 'odt', 'rtf'].includes(t)) {
    return true;
  }
  if (hasScannedPages) {
    return true;
  }
  return false;
}

export function getInaccuracyHelp(source?: string, target?: string, hasScannedPages?: boolean): InaccuracyHelpInfo {
  const s = (source || '').toLowerCase().trim();
  const t = (target || '').toLowerCase().trim();
  const key = `${s}->${t}`;
  if (INACCURACY_HELP_DATA[key]) {
    return INACCURACY_HELP_DATA[key];
  }
  if (hasScannedPages && INACCURACY_HELP_DATA['scanned']) {
    return INACCURACY_HELP_DATA['scanned'];
  }
  return {
    title: 'Format Layout Differences',
    summary: 'Converting between different file architectures may reflow visual elements.',
    whatMayChange: [
      'Formatting and layout may adjust to fit the target format structure.',
      'Fonts and spacing may be standardized.'
    ],
    recommendations: [
      'Check the converted file to ensure your content looks right.'
    ]
  };
}
