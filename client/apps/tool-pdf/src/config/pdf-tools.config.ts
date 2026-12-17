// apps/tool-pdf/src/config/pdf-tools.config.ts
import { AdConfig, HeroLine, PresetChipItem } from '@acklet/tool-shell';

export type PdfToolId = 'pdf-merge' | 'pdf-split' | 'pdf-compress' | 'pdf-organize' | 'pdf-crop';
export type PdfSplitMode = 'range' | 'every-n' | 'each-page';
export type PdfCompressLevel = 'low' | 'medium' | 'high';
export type PdfOrganizePresetAction =
  | 'reverse'
  | 'rotate-all-right'
  | 'move-last-first'
  | 'delete-even'
  | 'reorder';
export type PdfCropSection = 'crop' | 'rotate' | 'fine-tune';
export type PdfCropRotateScope = 'all' | 'selected' | 'odd' | 'even' | 'landscape';

export interface PdfLimitsConfig {
  maxFiles: number;
  maxFileSizeBytes: number;
  maxFileSizeMb: number;
  maxPages: number;
  acceptedFormatsAttr: string;
  acceptedExtensions: readonly string[];
  acceptedMimeTypes: readonly string[];
  limitsSummaryText: string;
}

export const PDF_TOOL_LIMITS: PdfLimitsConfig = {
  maxFiles: 20,
  maxFileSizeBytes: 50 * 1024 * 1024,
  maxFileSizeMb: 50,
  maxPages: 500,
  acceptedFormatsAttr: '.pdf,application/pdf',
  acceptedExtensions: ['pdf'],
  acceptedMimeTypes: ['application/pdf'],
  limitsSummaryText: 'Up to 20 files, 50 MB each, 500 pages max'
};

export const PDF_AD_CONFIG: AdConfig = {
  enabled: false,
  provider: 'none',
  slots: {
    'sidebar-left': 'acklet-pdf-sidebar-left',
    'sidebar-right': 'acklet-pdf-sidebar-right',
    'below-card': 'acklet-pdf-below-card',
    'in-content-1': 'acklet-pdf-in-content-1',
    'in-content-2': 'acklet-pdf-in-content-2'
  }
};

export interface PdfMergePresetPayload {
  orderStrategy?: 'keep' | 'reorder';
  focusHint?: string;
}

export interface PdfSplitPresetPayload {
  mode: PdfSplitMode;
  range?: string;
  everyN?: number;
}

export interface PdfCompressPresetPayload {
  level: PdfCompressLevel;
}

export interface PdfOrganizePresetPayload {
  action?: PdfOrganizePresetAction;
}

export interface PdfCropPresetPayload {
  section: PdfCropSection;
  equalMarginMm?: number;
  rotation?: 0 | 90 | 180 | 270;
  rotateScope?: PdfCropRotateScope;
}

export type PdfPresetChip<TChipPayload> = PresetChipItem & { payload: TChipPayload };

export interface PdfToolLandingConfig<TChipPayload> {
  id: PdfToolId;
  breadcrumbLabel: string;
  heading: string;
  accentWord: string;
  headlines: HeroLine[];
  subtext: string;
  popularLabel: string;
  dropOverlayText: string;
  chips: PdfPresetChip<TChipPayload>[];
  chipGroups: PdfPresetChip<TChipPayload>[][];
}

export const PDF_MERGE_LANDING_CONFIG: PdfToolLandingConfig<PdfMergePresetPayload> = {
  id: 'pdf-merge',
  breadcrumbLabel: 'PDF Merge',
  heading: 'Merge PDFs into one PDF.',
  accentWord: 'one PDF.',
  headlines: [
    { text: 'Merge PDFs into one PDF.', highlight: 'one PDF.' },
    { text: 'Combine reports and docs in order.', highlight: 'in order.' },
    { text: 'Join scanned PDFs in seconds.', highlight: 'in seconds.' },
    { text: 'Organize up to 20 PDFs cleanly.', highlight: '20 PDFs' },
    { text: 'Turn scattered PDFs into one file.', highlight: 'one file.' }
  ],
  subtext: `Combine up to 20 PDF files in the order you choose · ${PDF_TOOL_LIMITS.limitsSummaryText}`,
  popularLabel: 'POPULAR TASKS',
  dropOverlayText: 'Drop PDFs here',
  chips: [
    { id: 'merge-2', label: 'Merge 2 PDFs', payload: { orderStrategy: 'keep', focusHint: '2 PDFs' } },
    { id: 'merge-5-plus', label: 'Merge 5+ PDFs', payload: { orderStrategy: 'keep', focusHint: '5+ PDFs' } },
    { id: 'merge-reorder', label: 'Merge and reorder', payload: { orderStrategy: 'reorder' } },
    { id: 'merge-scanned', label: 'Merge scanned PDFs', payload: { orderStrategy: 'keep', focusHint: 'scanned' } },
    { id: 'merge-large', label: 'Merge large PDFs', payload: { orderStrategy: 'keep', focusHint: 'large' } },
    { id: 'merge-invoices', label: 'Merge invoices', payload: { orderStrategy: 'keep', focusHint: 'invoices' } }
  ],
  chipGroups: [
    [
      { id: 'merge-2', label: 'Merge 2 PDFs', payload: { orderStrategy: 'keep', focusHint: '2 PDFs' } },
      { id: 'merge-5-plus', label: 'Merge 5+ PDFs', payload: { orderStrategy: 'keep', focusHint: '5+ PDFs' } },
      { id: 'merge-reorder', label: 'Merge and reorder', payload: { orderStrategy: 'reorder' } },
      { id: 'merge-scanned', label: 'Merge scanned PDFs', payload: { orderStrategy: 'keep', focusHint: 'scanned' } },
      { id: 'merge-large', label: 'Merge large PDFs', payload: { orderStrategy: 'keep', focusHint: 'large' } },
      { id: 'merge-invoices', label: 'Merge invoices', payload: { orderStrategy: 'keep', focusHint: 'invoices' } }
    ],
    [
      { id: 'merge-contracts', label: 'Merge contracts', payload: { orderStrategy: 'keep', focusHint: 'contracts' } },
      { id: 'merge-reports', label: 'Combine reports', payload: { orderStrategy: 'keep', focusHint: 'reports' } },
      { id: 'merge-receipts', label: 'Join receipts', payload: { orderStrategy: 'keep', focusHint: 'receipts' } },
      { id: 'merge-chapters', label: 'Merge book chapters', payload: { orderStrategy: 'reorder', focusHint: 'chapters' } },
      { id: 'merge-forms', label: 'Combine tax forms', payload: { orderStrategy: 'keep', focusHint: 'forms' } },
      { id: 'merge-slides', label: 'Join slide decks', payload: { orderStrategy: 'reorder', focusHint: 'slides' } }
    ],
    [
      { id: 'merge-portfolio', label: 'Build portfolio PDF', payload: { orderStrategy: 'reorder', focusHint: 'portfolio' } },
      { id: 'merge-bank', label: 'Merge statements', payload: { orderStrategy: 'keep', focusHint: 'statements' } },
      { id: 'merge-manuals', label: 'Combine manuals', payload: { orderStrategy: 'keep', focusHint: 'manuals' } },
      { id: 'merge-resumes', label: 'Merge CV & cover', payload: { orderStrategy: 'reorder', focusHint: 'resumes' } },
      { id: 'merge-batch-10', label: 'Merge 10+ files', payload: { orderStrategy: 'keep', focusHint: '10+ files' } },
      { id: 'merge-notes', label: 'Join study notes', payload: { orderStrategy: 'reorder', focusHint: 'notes' } }
    ]
  ]
};

export const PDF_SPLIT_LANDING_CONFIG: PdfToolLandingConfig<PdfSplitPresetPayload> = {
  id: 'pdf-split',
  breadcrumbLabel: 'PDF Split',
  heading: 'Split a PDF into parts.',
  accentWord: 'parts.',
  headlines: [
    { text: 'Split a PDF into parts.', highlight: 'parts.' },
    { text: 'Extract exact pages in seconds.', highlight: 'exact pages' },
    { text: 'Break large PDFs into small sections.', highlight: 'small sections.' },
    { text: 'Save every PDF page separately.', highlight: 'separately.' },
    { text: 'Pull only the pages you need.', highlight: 'you need.' }
  ],
  subtext: 'Extract page ranges, split every N pages, or save each page separately.',
  popularLabel: 'POPULAR TASKS',
  dropOverlayText: 'Drop PDFs here',
  chips: [
    { id: 'split-1-5', label: 'Extract pages 1–5', payload: { mode: 'range', range: '1-5' } },
    { id: 'split-every-10', label: 'Split every 10 pages', payload: { mode: 'every-n', everyN: 10 } },
    { id: 'split-each-page', label: 'Each page as PDF', payload: { mode: 'each-page' } },
    { id: 'split-one-page', label: 'Extract one page', payload: { mode: 'range', range: '1' } },
    { id: 'split-large', label: 'Split large PDF', payload: { mode: 'every-n', everyN: 25 } },
    { id: 'split-scanned', label: 'Split scanned PDF', payload: { mode: 'each-page' } }
  ],
  chipGroups: [
    [
      { id: 'split-1-5', label: 'Extract pages 1–5', payload: { mode: 'range', range: '1-5' } },
      { id: 'split-every-10', label: 'Split every 10 pages', payload: { mode: 'every-n', everyN: 10 } },
      { id: 'split-each-page', label: 'Each page as PDF', payload: { mode: 'each-page' } },
      { id: 'split-one-page', label: 'Extract one page', payload: { mode: 'range', range: '1' } },
      { id: 'split-large', label: 'Split large PDF', payload: { mode: 'every-n', everyN: 25 } },
      { id: 'split-scanned', label: 'Split scanned PDF', payload: { mode: 'each-page' } }
    ],
    [
      { id: 'split-1-3', label: 'First 3 pages', payload: { mode: 'range', range: '1-3' } },
      { id: 'split-every-2', label: 'Split every 2 pages', payload: { mode: 'every-n', everyN: 2 } },
      { id: 'split-every-5', label: 'Split every 5 pages', payload: { mode: 'every-n', everyN: 5 } },
      { id: 'split-page-2', label: 'Extract page 2', payload: { mode: 'range', range: '2' } },
      { id: 'split-1-10', label: 'Extract pages 1–10', payload: { mode: 'range', range: '1-10' } },
      { id: 'split-all-zip', label: 'Save pages as ZIP', payload: { mode: 'each-page' } }
    ],
    [
      { id: 'split-chapters', label: 'Split by chapter', payload: { mode: 'every-n', everyN: 15 } },
      { id: 'split-cover', label: 'Extract cover page', payload: { mode: 'range', range: '1' } },
      { id: 'split-every-20', label: 'Split every 20 pages', payload: { mode: 'every-n', everyN: 20 } },
      { id: 'split-1-2', label: 'Extract pages 1–2', payload: { mode: 'range', range: '1-2' } },
      { id: 'split-every-4', label: 'Split every 4 pages', payload: { mode: 'every-n', everyN: 4 } },
      { id: 'split-separate', label: 'Separate all pages', payload: { mode: 'each-page' } }
    ]
  ]
};

export const PDF_COMPRESS_LANDING_CONFIG: PdfToolLandingConfig<PdfCompressPresetPayload> = {
  id: 'pdf-compress',
  breadcrumbLabel: 'PDF Compress',
  heading: 'Make your PDFs smaller.',
  accentWord: 'smaller.',
  headlines: [
    { text: 'Make your PDFs smaller.', highlight: 'smaller.' },
    { text: 'Shrink PDFs for quick email sharing.', highlight: 'email sharing.' },
    { text: 'Reduce large scanned PDF sizes fast.', highlight: 'sizes fast.' },
    { text: 'Cut PDF bloat without hassle.', highlight: 'without hassle.' },
    { text: 'Compress PDFs and compare size savings.', highlight: 'size savings.' }
  ],
  subtext: `Choose a compression level and see the size before and after · ${PDF_TOOL_LIMITS.limitsSummaryText}`,
  popularLabel: 'POPULAR TASKS',
  dropOverlayText: 'Drop PDFs here',
  chips: [
    { id: 'compress-email', label: 'Email-size PDF', payload: { level: 'medium' } },
    { id: 'compress-low', label: 'Compress: Low', payload: { level: 'low' } },
    { id: 'compress-medium', label: 'Compress: Medium', payload: { level: 'medium' } },
    { id: 'compress-high', label: 'Compress: High', payload: { level: 'high' } },
    { id: 'compress-scanned', label: 'Compress scanned PDF', payload: { level: 'high' } },
    { id: 'compress-large', label: 'Compress large PDF', payload: { level: 'medium' } }
  ],
  chipGroups: [
    [
      { id: 'compress-email', label: 'Email-size PDF', payload: { level: 'medium' } },
      { id: 'compress-low', label: 'Compress: Low', payload: { level: 'low' } },
      { id: 'compress-medium', label: 'Compress: Medium', payload: { level: 'medium' } },
      { id: 'compress-high', label: 'Compress: High', payload: { level: 'high' } },
      { id: 'compress-scanned', label: 'Compress scanned PDF', payload: { level: 'high' } },
      { id: 'compress-large', label: 'Compress large PDF', payload: { level: 'medium' } }
    ],
    [
      { id: 'compress-web', label: 'Web-ready PDF', payload: { level: 'medium' } },
      { id: 'compress-lossless', label: 'Lossless repack', payload: { level: 'low' } },
      { id: 'compress-maximum', label: 'Smallest size PDF', payload: { level: 'high' } },
      { id: 'compress-invoice', label: 'Shrink invoices', payload: { level: 'medium' } },
      { id: 'compress-report', label: 'Optimize report', payload: { level: 'low' } },
      { id: 'compress-forms', label: 'Upload-limit PDF', payload: { level: 'high' } }
    ],
    [
      { id: 'compress-under-limit', label: 'Portal attachment', payload: { level: 'high' } },
      { id: 'compress-balanced', label: 'Balanced quality', payload: { level: 'medium' } },
      { id: 'compress-keep-text', label: 'Keep sharp text', payload: { level: 'low' } },
      { id: 'compress-slides', label: 'Shrink slide deck', payload: { level: 'medium' } },
      { id: 'compress-notes', label: 'Compact scan', payload: { level: 'high' } },
      { id: 'compress-archive', label: 'Archive PDF', payload: { level: 'low' } }
    ]
  ]
};

export const PDF_ORGANIZE_LANDING_CONFIG: PdfToolLandingConfig<PdfOrganizePresetPayload> = {
  id: 'pdf-organize',
  breadcrumbLabel: 'PDF Organize',
  heading: 'Put your PDF pages in order.',
  accentWord: 'in order.',
  headlines: [
    { text: 'Put your PDF pages in order.', highlight: 'in order.' },
    { text: 'Reorder, rotate, and delete pages.', highlight: 'delete pages.' },
    { text: 'Fix upside-down PDF scans fast.', highlight: 'scans fast.' },
    { text: 'Flip or rearrange long PDFs cleanly.', highlight: 'long PDFs' },
    { text: 'Shape one PDF exactly your way.', highlight: 'your way.' }
  ],
  subtext: 'One file, up to 500 pages, 50 MB.',
  popularLabel: 'POPULAR TASKS',
  dropOverlayText: 'Drop PDF here',
  chips: [
    { id: 'org-reverse', label: 'Reverse page order', payload: { action: 'reverse' } },
    { id: 'org-rotate-all', label: 'Rotate all pages', payload: { action: 'rotate-all-right' } },
    { id: 'org-last-first', label: 'Move last page first', payload: { action: 'move-last-first' } },
    { id: 'org-delete-even', label: 'Delete every other page', payload: { action: 'delete-even' } },
    { id: 'org-reorder-large', label: 'Reorder large PDF', payload: { action: 'reorder' } },
    { id: 'org-rotate-scanned', label: 'Rotate scanned PDF', payload: { action: 'rotate-all-right' } }
  ],
  chipGroups: [
    [
      { id: 'org-reverse', label: 'Reverse page order', payload: { action: 'reverse' } },
      { id: 'org-rotate-all', label: 'Rotate all pages', payload: { action: 'rotate-all-right' } },
      { id: 'org-last-first', label: 'Move last page first', payload: { action: 'move-last-first' } },
      { id: 'org-delete-even', label: 'Delete every other page', payload: { action: 'delete-even' } },
      { id: 'org-reorder-large', label: 'Reorder large PDF', payload: { action: 'reorder' } },
      { id: 'org-rotate-scanned', label: 'Rotate scanned PDF', payload: { action: 'rotate-all-right' } }
    ],
    [
      { id: 'org-flip-back', label: 'Flip back to front', payload: { action: 'reverse' } },
      { id: 'org-fix-landscape', label: 'Fix rotated pages', payload: { action: 'rotate-all-right' } },
      { id: 'org-promote-end', label: 'Bring appendix to front', payload: { action: 'move-last-first' } },
      { id: 'org-odd-only', label: 'Keep odd pages only', payload: { action: 'delete-even' } },
      { id: 'org-sort-report', label: 'Rearrange report', payload: { action: 'reorder' } },
      { id: 'org-turn-90', label: 'Turn PDF 90° right', payload: { action: 'rotate-all-right' } }
    ],
    [
      { id: 'org-tidy-scan', label: 'Tidy scanned deck', payload: { action: 'rotate-all-right' } },
      { id: 'org-invert-pages', label: 'Invert page sequence', payload: { action: 'reverse' } },
      { id: 'org-summary-first', label: 'Put summary first', payload: { action: 'move-last-first' } },
      { id: 'org-trim-alternating', label: 'Remove alternating pages', payload: { action: 'delete-even' } },
      { id: 'org-manual-sort', label: 'Organize chapters', payload: { action: 'reorder' } },
      { id: 'org-clean-packet', label: 'Sort packet pages', payload: { action: 'reorder' } }
    ]
  ]
};

export const PDF_CROP_LANDING_CONFIG: PdfToolLandingConfig<PdfCropPresetPayload> = {
  id: 'pdf-crop',
  breadcrumbLabel: 'PDF Crop',
  heading: 'Trim and turn your PDF pages.',
  accentWord: 'turn your PDF pages.',
  headlines: [
    { text: 'Trim and turn your PDF pages.', highlight: 'turn your PDF pages.' },
    { text: 'Crop wide PDF margins visually.', highlight: 'margins visually.' },
    { text: 'Rotate sideways PDF scans cleanly.', highlight: 'scans cleanly.' },
    { text: 'Remove scanner borders in seconds.', highlight: 'in seconds.' },
    { text: 'Resize page framing in your browser.', highlight: 'your browser.' }
  ],
  subtext: 'Crop margins or rotate pages. One file, up to 500 pages.',
  popularLabel: 'POPULAR TASKS',
  dropOverlayText: 'Drop PDF here',
  chips: [
    { id: 'crop-margins', label: 'Crop margins', payload: { section: 'crop', equalMarginMm: 10 } },
    { id: 'crop-tight', label: 'Crop to A4', payload: { section: 'crop', equalMarginMm: 12 } },
    { id: 'crop-rotate-all', label: 'Rotate all pages', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
    { id: 'crop-rotate-landscape', label: 'Rotate landscape pages', payload: { section: 'rotate', rotation: 90, rotateScope: 'landscape' } },
    { id: 'crop-scanner-border', label: 'Remove scanner border', payload: { section: 'crop', equalMarginMm: 8 } },
    { id: 'crop-rotate-scanned', label: 'Rotate scanned PDF', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } }
  ],
  chipGroups: [
    [
      { id: 'crop-margins', label: 'Crop margins', payload: { section: 'crop', equalMarginMm: 10 } },
      { id: 'crop-tight', label: 'Crop to A4', payload: { section: 'crop', equalMarginMm: 12 } },
      { id: 'crop-rotate-all', label: 'Rotate all pages', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
      { id: 'crop-rotate-landscape', label: 'Rotate landscape pages', payload: { section: 'rotate', rotation: 90, rotateScope: 'landscape' } },
      { id: 'crop-scanner-border', label: 'Remove scanner border', payload: { section: 'crop', equalMarginMm: 8 } },
      { id: 'crop-rotate-scanned', label: 'Rotate scanned PDF', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } }
    ],
    [
      { id: 'crop-white-space', label: 'Trim white margins', payload: { section: 'crop', equalMarginMm: 15 } },
      { id: 'crop-180', label: 'Flip upside-down PDF', payload: { section: 'rotate', rotation: 180, rotateScope: 'all' } },
      { id: 'crop-rotate-left', label: 'Rotate 90° left', payload: { section: 'rotate', rotation: 270, rotateScope: 'all' } },
      { id: 'crop-odd-pages', label: 'Rotate odd pages', payload: { section: 'rotate', rotation: 90, rotateScope: 'odd' } },
      { id: 'crop-even-pages', label: 'Rotate even pages', payload: { section: 'rotate', rotation: 90, rotateScope: 'even' } },
      { id: 'crop-light-trim', label: 'Light 5 mm trim', payload: { section: 'crop', equalMarginMm: 5 } }
    ],
    [
      { id: 'crop-book-edges', label: 'Trim book scan edges', payload: { section: 'crop', equalMarginMm: 14 } },
      { id: 'crop-selected', label: 'Crop selected pages', payload: { section: 'crop' } },
      { id: 'crop-rotate-right', label: 'Rotate 90° right', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
      { id: 'crop-clean-receipt', label: 'Trim receipt scan', payload: { section: 'crop', equalMarginMm: 6 } },
      { id: 'crop-fix-slides', label: 'Fix slide orientation', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
      { id: 'crop-heavy-trim', label: 'Trim 20 mm borders', payload: { section: 'crop', equalMarginMm: 20 } }
    ]
  ]
};
