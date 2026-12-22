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
  limitsSummaryText: 'pdf.toolsConfig.upTo20Files50Mb'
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
  breadcrumbLabel: 'pdf.toolsConfig.pdfMerge',
  heading: 'pdf.toolsConfig.mergePdfsIntoOnePdf',
  accentWord: 'pdf.toolsConfig.onePdf',
  headlines: [
    { text: 'pdf.toolsConfig.mergePdfsIntoOnePdf', highlight: 'pdf.toolsConfig.onePdf' },
    { text: 'pdf.toolsConfig.combineReportsAndDocsInOrder', highlight: 'pdf.toolsConfig.inOrder' },
    { text: 'pdf.toolsConfig.joinScannedPdfsInSeconds', highlight: 'pdf.toolsConfig.inSeconds' },
    { text: 'pdf.toolsConfig.organizeUpTo20PdfsCleanly', highlight: 'pdf.toolsConfig.k20Pdfs' },
    { text: 'pdf.toolsConfig.turnScatteredPdfsIntoOneFile', highlight: 'pdf.toolsConfig.oneFile' }
  ],
  subtext: 'pdf.toolsConfig.combineUpTo20PdfFiles',
  popularLabel: 'pdf.toolsConfig.popularTasks',
  dropOverlayText: 'pdf.toolsConfig.dropPdfsHere',
  chips: [
    { id: 'merge-2', label: 'pdf.toolsConfig.merge2Pdfs', payload: { orderStrategy: 'keep', focusHint: '2 PDFs' } },
    { id: 'merge-5-plus', label: 'pdf.toolsConfig.merge5Pdfs', payload: { orderStrategy: 'keep', focusHint: '5+ PDFs' } },
    { id: 'merge-reorder', label: 'pdf.toolsConfig.mergeAndReorder', payload: { orderStrategy: 'reorder' } },
    { id: 'merge-scanned', label: 'pdf.toolsConfig.mergeScannedPdfs', payload: { orderStrategy: 'keep', focusHint: 'scanned' } },
    { id: 'merge-large', label: 'pdf.toolsConfig.mergeLargePdfs', payload: { orderStrategy: 'keep', focusHint: 'large' } },
    { id: 'merge-invoices', label: 'pdf.toolsConfig.mergeInvoices', payload: { orderStrategy: 'keep', focusHint: 'invoices' } }
  ],
  chipGroups: [
    [
      { id: 'merge-2', label: 'pdf.toolsConfig.merge2Pdfs', payload: { orderStrategy: 'keep', focusHint: '2 PDFs' } },
      { id: 'merge-5-plus', label: 'pdf.toolsConfig.merge5Pdfs', payload: { orderStrategy: 'keep', focusHint: '5+ PDFs' } },
      { id: 'merge-reorder', label: 'pdf.toolsConfig.mergeAndReorder', payload: { orderStrategy: 'reorder' } },
      { id: 'merge-scanned', label: 'pdf.toolsConfig.mergeScannedPdfs', payload: { orderStrategy: 'keep', focusHint: 'scanned' } },
      { id: 'merge-large', label: 'pdf.toolsConfig.mergeLargePdfs', payload: { orderStrategy: 'keep', focusHint: 'large' } },
      { id: 'merge-invoices', label: 'pdf.toolsConfig.mergeInvoices', payload: { orderStrategy: 'keep', focusHint: 'invoices' } }
    ],
    [
      { id: 'merge-contracts', label: 'pdf.toolsConfig.mergeContracts', payload: { orderStrategy: 'keep', focusHint: 'contracts' } },
      { id: 'merge-reports', label: 'pdf.toolsConfig.combineReports', payload: { orderStrategy: 'keep', focusHint: 'reports' } },
      { id: 'merge-receipts', label: 'pdf.toolsConfig.joinReceipts', payload: { orderStrategy: 'keep', focusHint: 'receipts' } },
      { id: 'merge-chapters', label: 'pdf.toolsConfig.mergeBookChapters', payload: { orderStrategy: 'reorder', focusHint: 'chapters' } },
      { id: 'merge-forms', label: 'pdf.toolsConfig.combineTaxForms', payload: { orderStrategy: 'keep', focusHint: 'forms' } },
      { id: 'merge-slides', label: 'pdf.toolsConfig.joinSlideDecks', payload: { orderStrategy: 'reorder', focusHint: 'slides' } }
    ],
    [
      { id: 'merge-portfolio', label: 'pdf.toolsConfig.buildPortfolioPdf', payload: { orderStrategy: 'reorder', focusHint: 'portfolio' } },
      { id: 'merge-bank', label: 'pdf.toolsConfig.mergeStatements', payload: { orderStrategy: 'keep', focusHint: 'statements' } },
      { id: 'merge-manuals', label: 'pdf.toolsConfig.combineManuals', payload: { orderStrategy: 'keep', focusHint: 'manuals' } },
      { id: 'merge-resumes', label: 'pdf.toolsConfig.mergeCvCover', payload: { orderStrategy: 'reorder', focusHint: 'resumes' } },
      { id: 'merge-batch-10', label: 'pdf.toolsConfig.merge10Files', payload: { orderStrategy: 'keep', focusHint: '10+ files' } },
      { id: 'merge-notes', label: 'pdf.toolsConfig.joinStudyNotes', payload: { orderStrategy: 'reorder', focusHint: 'notes' } }
    ]
  ]
};

export const PDF_SPLIT_LANDING_CONFIG: PdfToolLandingConfig<PdfSplitPresetPayload> = {
  id: 'pdf-split',
  breadcrumbLabel: 'pdf.toolsConfig.pdfSplit',
  heading: 'pdf.toolsConfig.splitAPdfIntoParts',
  accentWord: 'pdf.toolsConfig.parts',
  headlines: [
    { text: 'pdf.toolsConfig.splitAPdfIntoParts', highlight: 'pdf.toolsConfig.parts' },
    { text: 'pdf.toolsConfig.extractExactPagesInSeconds', highlight: 'pdf.toolsConfig.exactPages' },
    { text: 'pdf.toolsConfig.breakLargePdfsIntoSmallSections', highlight: 'pdf.toolsConfig.smallSections' },
    { text: 'pdf.toolsConfig.saveEveryPdfPageSeparately', highlight: 'pdf.toolsConfig.separately' },
    { text: 'pdf.toolsConfig.pullOnlyThePagesYouNeed', highlight: 'pdf.toolsConfig.youNeed' }
  ],
  subtext: 'pdf.toolsConfig.extractPageRangesSplitEveryN',
  popularLabel: 'pdf.toolsConfig.popularTasks',
  dropOverlayText: 'pdf.toolsConfig.dropPdfsHere',
  chips: [
    { id: 'split-1-5', label: 'pdf.toolsConfig.extractPages15', payload: { mode: 'range', range: '1-5' } },
    { id: 'split-every-10', label: 'pdf.toolsConfig.splitEvery10Pages', payload: { mode: 'every-n', everyN: 10 } },
    { id: 'split-each-page', label: 'pdf.toolsConfig.eachPageAsPdf', payload: { mode: 'each-page' } },
    { id: 'split-one-page', label: 'pdf.toolsConfig.extractOnePage', payload: { mode: 'range', range: '1' } },
    { id: 'split-large', label: 'pdf.toolsConfig.splitLargePdf', payload: { mode: 'every-n', everyN: 25 } },
    { id: 'split-scanned', label: 'pdf.toolsConfig.splitScannedPdf', payload: { mode: 'each-page' } }
  ],
  chipGroups: [
    [
      { id: 'split-1-5', label: 'pdf.toolsConfig.extractPages15', payload: { mode: 'range', range: '1-5' } },
      { id: 'split-every-10', label: 'pdf.toolsConfig.splitEvery10Pages', payload: { mode: 'every-n', everyN: 10 } },
      { id: 'split-each-page', label: 'pdf.toolsConfig.eachPageAsPdf', payload: { mode: 'each-page' } },
      { id: 'split-one-page', label: 'pdf.toolsConfig.extractOnePage', payload: { mode: 'range', range: '1' } },
      { id: 'split-large', label: 'pdf.toolsConfig.splitLargePdf', payload: { mode: 'every-n', everyN: 25 } },
      { id: 'split-scanned', label: 'pdf.toolsConfig.splitScannedPdf', payload: { mode: 'each-page' } }
    ],
    [
      { id: 'split-1-3', label: 'pdf.toolsConfig.first3Pages', payload: { mode: 'range', range: '1-3' } },
      { id: 'split-every-2', label: 'pdf.toolsConfig.splitEvery2Pages', payload: { mode: 'every-n', everyN: 2 } },
      { id: 'split-every-5', label: 'pdf.toolsConfig.splitEvery5Pages', payload: { mode: 'every-n', everyN: 5 } },
      { id: 'split-page-2', label: 'pdf.toolsConfig.extractPage2', payload: { mode: 'range', range: '2' } },
      { id: 'split-1-10', label: 'pdf.toolsConfig.extractPages110', payload: { mode: 'range', range: '1-10' } },
      { id: 'split-all-zip', label: 'pdf.toolsConfig.savePagesAsZip', payload: { mode: 'each-page' } }
    ],
    [
      { id: 'split-chapters', label: 'pdf.toolsConfig.splitByChapter', payload: { mode: 'every-n', everyN: 15 } },
      { id: 'split-cover', label: 'pdf.toolsConfig.extractCoverPage', payload: { mode: 'range', range: '1' } },
      { id: 'split-every-20', label: 'pdf.toolsConfig.splitEvery20Pages', payload: { mode: 'every-n', everyN: 20 } },
      { id: 'split-1-2', label: 'pdf.toolsConfig.extractPages12', payload: { mode: 'range', range: '1-2' } },
      { id: 'split-every-4', label: 'pdf.toolsConfig.splitEvery4Pages', payload: { mode: 'every-n', everyN: 4 } },
      { id: 'split-separate', label: 'pdf.toolsConfig.separateAllPages', payload: { mode: 'each-page' } }
    ]
  ]
};

export const PDF_COMPRESS_LANDING_CONFIG: PdfToolLandingConfig<PdfCompressPresetPayload> = {
  id: 'pdf-compress',
  breadcrumbLabel: 'pdf.toolsConfig.pdfCompress',
  heading: 'pdf.toolsConfig.makeYourPdfsSmaller',
  accentWord: 'pdf.toolsConfig.smaller',
  headlines: [
    { text: 'pdf.toolsConfig.makeYourPdfsSmaller', highlight: 'pdf.toolsConfig.smaller' },
    { text: 'pdf.toolsConfig.shrinkPdfsForQuickEmailSharing', highlight: 'pdf.toolsConfig.emailSharing' },
    { text: 'pdf.toolsConfig.reduceLargeScannedPdfSizesFast', highlight: 'pdf.toolsConfig.sizesFast' },
    { text: 'pdf.toolsConfig.cutPdfBloatWithoutHassle', highlight: 'pdf.toolsConfig.withoutHassle' },
    { text: 'pdf.toolsConfig.compressPdfsAndCompareSizeSavings', highlight: 'pdf.toolsConfig.sizeSavings' }
  ],
  subtext: 'pdf.toolsConfig.chooseACompressionLevelAndSee',
  popularLabel: 'pdf.toolsConfig.popularTasks',
  dropOverlayText: 'pdf.toolsConfig.dropPdfsHere',
  chips: [
    { id: 'compress-email', label: 'pdf.toolsConfig.emailSizePdf', payload: { level: 'medium' } },
    { id: 'compress-low', label: 'pdf.toolsConfig.compressLow', payload: { level: 'low' } },
    { id: 'compress-medium', label: 'pdf.toolsConfig.compressMedium', payload: { level: 'medium' } },
    { id: 'compress-high', label: 'pdf.toolsConfig.compressHigh', payload: { level: 'high' } },
    { id: 'compress-scanned', label: 'pdf.toolsConfig.compressScannedPdf', payload: { level: 'high' } },
    { id: 'compress-large', label: 'pdf.toolsConfig.compressLargePdf', payload: { level: 'medium' } }
  ],
  chipGroups: [
    [
      { id: 'compress-email', label: 'pdf.toolsConfig.emailSizePdf', payload: { level: 'medium' } },
      { id: 'compress-low', label: 'pdf.toolsConfig.compressLow', payload: { level: 'low' } },
      { id: 'compress-medium', label: 'pdf.toolsConfig.compressMedium', payload: { level: 'medium' } },
      { id: 'compress-high', label: 'pdf.toolsConfig.compressHigh', payload: { level: 'high' } },
      { id: 'compress-scanned', label: 'pdf.toolsConfig.compressScannedPdf', payload: { level: 'high' } },
      { id: 'compress-large', label: 'pdf.toolsConfig.compressLargePdf', payload: { level: 'medium' } }
    ],
    [
      { id: 'compress-web', label: 'pdf.toolsConfig.webReadyPdf', payload: { level: 'medium' } },
      { id: 'compress-lossless', label: 'pdf.toolsConfig.losslessRepack', payload: { level: 'low' } },
      { id: 'compress-maximum', label: 'pdf.toolsConfig.smallestSizePdf', payload: { level: 'high' } },
      { id: 'compress-invoice', label: 'pdf.toolsConfig.shrinkInvoices', payload: { level: 'medium' } },
      { id: 'compress-report', label: 'pdf.toolsConfig.optimizeReport', payload: { level: 'low' } },
      { id: 'compress-forms', label: 'pdf.toolsConfig.uploadLimitPdf', payload: { level: 'high' } }
    ],
    [
      { id: 'compress-under-limit', label: 'pdf.toolsConfig.portalAttachment', payload: { level: 'high' } },
      { id: 'compress-balanced', label: 'pdf.toolsConfig.balancedQuality', payload: { level: 'medium' } },
      { id: 'compress-keep-text', label: 'pdf.toolsConfig.keepSharpText', payload: { level: 'low' } },
      { id: 'compress-slides', label: 'pdf.toolsConfig.shrinkSlideDeck', payload: { level: 'medium' } },
      { id: 'compress-notes', label: 'pdf.toolsConfig.compactScan', payload: { level: 'high' } },
      { id: 'compress-archive', label: 'pdf.toolsConfig.archivePdf', payload: { level: 'low' } }
    ]
  ]
};

export const PDF_ORGANIZE_LANDING_CONFIG: PdfToolLandingConfig<PdfOrganizePresetPayload> = {
  id: 'pdf-organize',
  breadcrumbLabel: 'pdf.toolsConfig.pdfOrganize',
  heading: 'pdf.toolsConfig.putYourPdfPagesInOrder',
  accentWord: 'pdf.toolsConfig.inOrder',
  headlines: [
    { text: 'pdf.toolsConfig.putYourPdfPagesInOrder', highlight: 'pdf.toolsConfig.inOrder' },
    { text: 'pdf.toolsConfig.reorderRotateAndDeletePages', highlight: 'pdf.toolsConfig.deletePages' },
    { text: 'pdf.toolsConfig.fixUpsideDownPdfScansFast', highlight: 'pdf.toolsConfig.scansFast' },
    { text: 'pdf.toolsConfig.flipOrRearrangeLongPdfsCleanly', highlight: 'pdf.toolsConfig.longPdfs' },
    { text: 'pdf.toolsConfig.shapeOnePdfExactlyYourWay', highlight: 'pdf.toolsConfig.yourWay' }
  ],
  subtext: 'pdf.toolsConfig.oneFileUpTo500Pages',
  popularLabel: 'pdf.toolsConfig.popularTasks',
  dropOverlayText: 'pdf.toolsConfig.dropPdfHere',
  chips: [
    { id: 'org-reverse', label: 'pdf.toolsConfig.reversePageOrder', payload: { action: 'reverse' } },
    { id: 'org-rotate-all', label: 'pdf.toolsConfig.rotateAllPages', payload: { action: 'rotate-all-right' } },
    { id: 'org-last-first', label: 'pdf.toolsConfig.moveLastPageFirst', payload: { action: 'move-last-first' } },
    { id: 'org-delete-even', label: 'pdf.toolsConfig.deleteEveryOtherPage', payload: { action: 'delete-even' } },
    { id: 'org-reorder-large', label: 'pdf.toolsConfig.reorderLargePdf', payload: { action: 'reorder' } },
    { id: 'org-rotate-scanned', label: 'pdf.toolsConfig.rotateScannedPdf', payload: { action: 'rotate-all-right' } }
  ],
  chipGroups: [
    [
      { id: 'org-reverse', label: 'pdf.toolsConfig.reversePageOrder', payload: { action: 'reverse' } },
      { id: 'org-rotate-all', label: 'pdf.toolsConfig.rotateAllPages', payload: { action: 'rotate-all-right' } },
      { id: 'org-last-first', label: 'pdf.toolsConfig.moveLastPageFirst', payload: { action: 'move-last-first' } },
      { id: 'org-delete-even', label: 'pdf.toolsConfig.deleteEveryOtherPage', payload: { action: 'delete-even' } },
      { id: 'org-reorder-large', label: 'pdf.toolsConfig.reorderLargePdf', payload: { action: 'reorder' } },
      { id: 'org-rotate-scanned', label: 'pdf.toolsConfig.rotateScannedPdf', payload: { action: 'rotate-all-right' } }
    ],
    [
      { id: 'org-flip-back', label: 'pdf.toolsConfig.flipBackToFront', payload: { action: 'reverse' } },
      { id: 'org-fix-landscape', label: 'pdf.toolsConfig.fixRotatedPages', payload: { action: 'rotate-all-right' } },
      { id: 'org-promote-end', label: 'pdf.toolsConfig.bringAppendixToFront', payload: { action: 'move-last-first' } },
      { id: 'org-odd-only', label: 'pdf.toolsConfig.keepOddPagesOnly', payload: { action: 'delete-even' } },
      { id: 'org-sort-report', label: 'pdf.toolsConfig.rearrangeReport', payload: { action: 'reorder' } },
      { id: 'org-turn-90', label: 'pdf.toolsConfig.turnPdf90Right', payload: { action: 'rotate-all-right' } }
    ],
    [
      { id: 'org-tidy-scan', label: 'pdf.toolsConfig.tidyScannedDeck', payload: { action: 'rotate-all-right' } },
      { id: 'org-invert-pages', label: 'pdf.toolsConfig.invertPageSequence', payload: { action: 'reverse' } },
      { id: 'org-summary-first', label: 'pdf.toolsConfig.putSummaryFirst', payload: { action: 'move-last-first' } },
      { id: 'org-trim-alternating', label: 'pdf.toolsConfig.removeAlternatingPages', payload: { action: 'delete-even' } },
      { id: 'org-manual-sort', label: 'pdf.toolsConfig.organizeChapters', payload: { action: 'reorder' } },
      { id: 'org-clean-packet', label: 'pdf.toolsConfig.sortPacketPages', payload: { action: 'reorder' } }
    ]
  ]
};

export const PDF_CROP_LANDING_CONFIG: PdfToolLandingConfig<PdfCropPresetPayload> = {
  id: 'pdf-crop',
  breadcrumbLabel: 'pdf.toolsConfig.pdfCrop',
  heading: 'pdf.toolsConfig.trimAndTurnYourPdfPages',
  accentWord: 'pdf.toolsConfig.turnYourPdfPages',
  headlines: [
    { text: 'pdf.toolsConfig.trimAndTurnYourPdfPages', highlight: 'pdf.toolsConfig.turnYourPdfPages' },
    { text: 'pdf.toolsConfig.cropWidePdfMarginsVisually', highlight: 'pdf.toolsConfig.marginsVisually' },
    { text: 'pdf.toolsConfig.rotateSidewaysPdfScansCleanly', highlight: 'pdf.toolsConfig.scansCleanly' },
    { text: 'pdf.toolsConfig.removeScannerBordersInSeconds', highlight: 'pdf.toolsConfig.inSeconds' },
    { text: 'pdf.toolsConfig.resizePageFramingInYourBrowser', highlight: 'pdf.toolsConfig.yourBrowser' }
  ],
  subtext: 'pdf.toolsConfig.cropMarginsOrRotatePagesOne',
  popularLabel: 'pdf.toolsConfig.popularTasks',
  dropOverlayText: 'pdf.toolsConfig.dropPdfHere',
  chips: [
    { id: 'crop-margins', label: 'pdf.toolsConfig.cropMargins', payload: { section: 'crop', equalMarginMm: 10 } },
    { id: 'crop-tight', label: 'pdf.toolsConfig.cropToA4', payload: { section: 'crop', equalMarginMm: 12 } },
    { id: 'crop-rotate-all', label: 'pdf.toolsConfig.rotateAllPages', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
    { id: 'crop-rotate-landscape', label: 'pdf.toolsConfig.rotateLandscapePages', payload: { section: 'rotate', rotation: 90, rotateScope: 'landscape' } },
    { id: 'crop-scanner-border', label: 'pdf.toolsConfig.removeScannerBorder', payload: { section: 'crop', equalMarginMm: 8 } },
    { id: 'crop-rotate-scanned', label: 'pdf.toolsConfig.rotateScannedPdf', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } }
  ],
  chipGroups: [
    [
      { id: 'crop-margins', label: 'pdf.toolsConfig.cropMargins', payload: { section: 'crop', equalMarginMm: 10 } },
      { id: 'crop-tight', label: 'pdf.toolsConfig.cropToA4', payload: { section: 'crop', equalMarginMm: 12 } },
      { id: 'crop-rotate-all', label: 'pdf.toolsConfig.rotateAllPages', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
      { id: 'crop-rotate-landscape', label: 'pdf.toolsConfig.rotateLandscapePages', payload: { section: 'rotate', rotation: 90, rotateScope: 'landscape' } },
      { id: 'crop-scanner-border', label: 'pdf.toolsConfig.removeScannerBorder', payload: { section: 'crop', equalMarginMm: 8 } },
      { id: 'crop-rotate-scanned', label: 'pdf.toolsConfig.rotateScannedPdf', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } }
    ],
    [
      { id: 'crop-white-space', label: 'pdf.toolsConfig.trimWhiteMargins', payload: { section: 'crop', equalMarginMm: 15 } },
      { id: 'crop-180', label: 'pdf.toolsConfig.flipUpsideDownPdf', payload: { section: 'rotate', rotation: 180, rotateScope: 'all' } },
      { id: 'crop-rotate-left', label: 'pdf.toolsConfig.rotate90Left', payload: { section: 'rotate', rotation: 270, rotateScope: 'all' } },
      { id: 'crop-odd-pages', label: 'pdf.toolsConfig.rotateOddPages', payload: { section: 'rotate', rotation: 90, rotateScope: 'odd' } },
      { id: 'crop-even-pages', label: 'pdf.toolsConfig.rotateEvenPages', payload: { section: 'rotate', rotation: 90, rotateScope: 'even' } },
      { id: 'crop-light-trim', label: 'pdf.toolsConfig.light5MmTrim', payload: { section: 'crop', equalMarginMm: 5 } }
    ],
    [
      { id: 'crop-book-edges', label: 'pdf.toolsConfig.trimBookScanEdges', payload: { section: 'crop', equalMarginMm: 14 } },
      { id: 'crop-selected', label: 'pdf.toolsConfig.cropSelectedPages', payload: { section: 'crop' } },
      { id: 'crop-rotate-right', label: 'pdf.toolsConfig.rotate90Right', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
      { id: 'crop-clean-receipt', label: 'pdf.toolsConfig.trimReceiptScan', payload: { section: 'crop', equalMarginMm: 6 } },
      { id: 'crop-fix-slides', label: 'pdf.toolsConfig.fixSlideOrientation', payload: { section: 'rotate', rotation: 90, rotateScope: 'all' } },
      { id: 'crop-heavy-trim', label: 'pdf.toolsConfig.trim20MmBorders', payload: { section: 'crop', equalMarginMm: 20 } }
    ]
  ]
};
