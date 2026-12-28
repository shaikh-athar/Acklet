// apps/tool-file-converter/src/converter.config.ts
import { FORMAT_ALIASES, normalizeTargetFormat } from './config/format-aliases.config';
import { ConversionOptions } from './converter.models';
export { FORMAT_ALIASES, normalizeTargetFormat };

export interface TargetFormatOption {
  format: string;
  label: string;
  description: string;
  icon?: string;
  applicableSourceCategories?: string[]; // 'DOCUMENT', 'SPREADSHEET', 'PRESENTATION'
  isBeta?: boolean;
  limitDescription?: string;
  recommendationScore?: number;
}

export const TARGET_FORMAT_METADATA: Record<string, { label: string; description: string; icon: string }> = {
  pdf: {
    label: 'file-converter.converter.pdfDocumentPdf',
    description: 'file-converter.converter.universalVectorAccuratePdfWithFont',
    icon: 'pdf'
  },
  docx: {
    label: 'file-converter.converter.wordDocx',
    description: 'file-converter.converter.editableMicrosoftWordDocumentWithFlowed',
    icon: 'docx'
  },
  doc: {
    label: 'file-converter.converter.wordDoc',
    description: 'file-converter.converter.legacyMicrosoftWordBinaryDocumentFormat',
    icon: 'doc'
  },
  md: {
    label: 'file-converter.converter.markdownMd',
    description: 'file-converter.converter.lightweightFormattedTextWithHeadingsAnd',
    icon: 'markdown'
  },
  xlsx: {
    label: 'file-converter.converter.excelXlsx',
    description: 'file-converter.converter.structuredSpreadsheetWorkbookWithFormula',
    icon: 'excel'
  },
  txt: {
    label: 'file-converter.converter.plainTextTxt',
    description: 'file-converter.converter.cleanExtractedTextContentWithoutLayout',
    icon: 'txt'
  },
  png: {
    label: 'file-converter.converter.pngImagePng',
    description: 'file-converter.converter.losslessRasterGraphicWithTransparencySup',
    icon: 'image'
  },
  jpg: {
    label: 'file-converter.converter.jpegImageJpg',
    description: 'file-converter.converter.compressedImageFormatOptimizedForPhotogr',
    icon: 'image'
  },
  jpeg: {
    label: 'file-converter.converter.jpegImageJpeg',
    description: 'file-converter.converter.compressedImageFormatOptimizedForPhotogr',
    icon: 'image'
  },
  webp: {
    label: 'file-converter.converter.webpImageWebp',
    description: 'file-converter.converter.modernLightweightImageFormatWithSuperior',
    icon: 'image'
  },
  odt: {
    label: 'file-converter.converter.opendocumentOdt',
    description: 'file-converter.converter.openStandardEditableTextDocumentFormat',
    icon: 'odt'
  },
  rtf: {
    label: 'file-converter.converter.richTextRtf',
    description: 'file-converter.converter.crossPlatformRichTextFormattingStandard',
    icon: 'rtf'
  },
  ods: {
    label: 'file-converter.converter.opendocumentSheetOds',
    description: 'file-converter.converter.openStandardSpreadsheetWorkbookFormat',
    icon: 'ods'
  },
  csv: {
    label: 'file-converter.converter.csvDataCsv',
    description: 'file-converter.converter.universalCommaDelimitedTabularTextFormat',
    icon: 'csv'
  },
  tsv: {
    label: 'file-converter.converter.tsvDataTsv',
    description: 'file-converter.converter.tabDelimitedTabularDataFormat',
    icon: 'csv'
  },
  pptx: {
    label: 'file-converter.converter.powerpointPptx',
    description: 'file-converter.converter.editableMicrosoftPowerpointPresentationS',
    icon: 'powerpoint'
  },
  odp: {
    label: 'file-converter.converter.opendocumentSlidesOdp',
    description: 'file-converter.converter.openStandardPresentationDocumentFormat',
    icon: 'odp'
  },
  html: {
    label: 'file-converter.converter.htmlDocumentHtml',
    description: 'file-converter.converter.webStandardMarkupWithStructuredStyling',
    icon: 'code-xml'
  },
  json: {
    label: 'file-converter.converter.jsonJson',
    description: 'file-converter.converter.standardJavascriptObjectNotationDataStru',
    icon: 'file-braces'
  },
  yaml: {
    label: 'file-converter.converter.yamlYaml',
    description: 'file-converter.converter.humanReadableStructuredDataSerialization',
    icon: 'file-sliders'
  },
  xml: {
    label: 'file-converter.converter.xmlXml',
    description: 'file-converter.converter.extensibleMarkupLanguageStructuredHierar',
    icon: 'xml'
  },
  vtt: {
    label: 'file-converter.converter.webvttSubtitlesVtt',
    description: 'file-converter.converter.standardWebVideoTextTracksCaption',
    icon: 'vtt'
  },
  srt: {
    label: 'file-converter.converter.subripSubtitlesSrt',
    description: 'file-converter.converter.subripSubtitleTextFileFormat',
    icon: 'srt'
  },
  vcf: {
    label: 'file-converter.converter.vcardContactVcf',
    description: 'file-converter.converter.electronicBusinessCardContactFormat',
    icon: 'vcf'
  },
  geojson: {
    label: 'file-converter.converter.geojsonGeojson',
    description: 'file-converter.converter.geographicFeaturecollectionWithGeometryA',
    icon: 'geojson'
  },
  gpx: {
    label: 'file-converter.converter.gpxGpx',
    description: 'file-converter.converter.gpsExchangeFormatWithWaypointsTracks',
    icon: 'land-plot'
  },
  kml: {
    label: 'file-converter.converter.kmlKml',
    description: 'file-converter.converter.keyholeMarkupLanguageGeographicAnnotatio',
    icon: 'earth'
  },
  ics: {
    label: 'file-converter.converter.icalendarIcs',
    description: 'file-converter.converter.standardCalendarEventsAndScheduleFormat',
    icon: 'ics'
  },
  epub: {
    label: 'file-converter.converter.epubEbookEpub',
    description: 'file-converter.converter.standardFlowableElectronicBookContainer',
    icon: 'epub'
  }
};

export const FALLBACK_TESTED_TARGETS: Record<string, string[]> = {
  pdf: ['docx', 'pptx', 'odp', 'odt', 'rtf', 'md', 'html', 'xlsx', 'csv', 'txt', 'png', 'jpg'],
  docx: ['pdf', 'pptx', 'odp', 'odt', 'rtf', 'txt', 'md', 'html'],
  doc: ['pdf', 'docx', 'pptx', 'odp', 'odt', 'rtf', 'txt', 'html', 'md'],
  odt: ['docx', 'pdf', 'pptx', 'odp', 'rtf', 'html', 'md', 'txt'],
  rtf: ['docx', 'pdf', 'pptx', 'odp', 'odt', 'html', 'md', 'txt'],
  txt: ['pdf', 'docx', 'pptx', 'odp', 'odt', 'rtf', 'html', 'md', 'srt', 'vtt'],
  md: ['pdf', 'docx', 'pptx', 'odp', 'odt', 'rtf', 'html', 'txt'],
  html: ['pdf', 'docx', 'pptx', 'odp', 'odt', 'rtf', 'md', 'txt'],
  epub: ['pdf', 'docx', 'pptx', 'odp', 'odt', 'rtf', 'html', 'md', 'txt'],
  xlsx: ['csv', 'tsv', 'pdf', 'ods', 'json', 'yaml', 'xml'],
  xls: ['xlsx', 'csv', 'tsv', 'pdf', 'ods', 'json', 'yaml', 'xml'],
  ods: ['xlsx', 'csv', 'tsv', 'pdf', 'json', 'yaml', 'xml'],
  csv: ['xlsx', 'tsv', 'ods', 'pdf', 'json', 'yaml', 'xml', 'vcf'],
  tsv: ['csv', 'xlsx', 'ods', 'pdf', 'json', 'yaml', 'xml'],
  pptx: ['pdf', 'docx', 'odp', 'odt', 'rtf', 'md', 'html', 'txt', 'png', 'jpg'],
  ppt: ['pdf', 'pptx', 'odp', 'docx', 'odt', 'rtf', 'txt', 'md', 'html'],
  odp: ['pdf', 'pptx', 'docx', 'odt', 'rtf', 'md', 'html', 'txt', 'png', 'jpg'],
  png: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  jpg: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  jpeg: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  webp: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  bmp: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  gif: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  tiff: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  heic: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  svg: ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'],
  json: ['csv', 'tsv', 'xlsx', 'ods', 'yaml', 'xml', 'geojson', 'ics', 'vcf'],
  yaml: ['json', 'csv', 'tsv', 'xlsx', 'ods', 'xml', 'geojson', 'ics', 'vcf'],
  yml: ['json', 'csv', 'tsv', 'xlsx', 'ods', 'xml', 'geojson', 'ics', 'vcf'],
  xml: ['json', 'yaml', 'csv', 'tsv', 'xlsx', 'ods', 'geojson', 'ics', 'vcf'],
  srt: ['vtt', 'txt'],
  vtt: ['srt', 'txt'],
  vcf: ['csv', 'json'],
  ics: ['csv', 'json'],
  gpx: ['geojson', 'json', 'csv'],
  kml: ['geojson', 'json', 'csv']
};

export function formatDisplayLabel(fmt: string): string {
  const lower = normalizeTargetFormat(fmt);
  switch (lower) {
    case 'pdf': return 'PDF';
    case 'docx':
    case 'doc': return 'Word';
    case 'xlsx':
    case 'xls':
    case 'ods': return 'Excel';
    case 'pptx':
    case 'ppt':
    case 'odp': return 'PowerPoint';
    case 'csv': return 'CSV';
    case 'tsv': return 'TSV';
    case 'txt': return 'Text';
    case 'md': return 'Markdown';
    case 'json': return 'JSON';
    case 'yaml':
    case 'yml': return 'YAML';
    case 'xml': return 'XML';
    case 'srt': return 'SRT';
    case 'vtt': return 'VTT';
    case 'vcf': return 'VCF';
    case 'geojson': return 'GeoJSON';
    case 'gpx': return 'GPX';
    case 'kml': return 'KML';
    case 'ics': return 'ICS';
    case 'jpg':
    case 'jpeg': return 'JPG';
    case 'png': return 'PNG';
    case 'webp': return 'WebP';
    case 'svg': return 'SVG';
    case 'html': return 'HTML';
    case 'epub': return 'EPUB';
    default: return lower.toUpperCase();
  }
}

export function getTargetFormatMeta(
  ext: string,
  capabilities: Array<{ inputType: string; outputType: string; tier?: string; limitDescription?: string; recommendationScore?: number }> = []
): TargetFormatOption {
  const lower = normalizeTargetFormat(ext);
  const meta = TARGET_FORMAT_METADATA[lower];
  const cap = capabilities.find(c => c.outputType.toLowerCase() === lower);
  const isBeta = cap?.tier === 'beta';
  const limitDescription = cap?.limitDescription;
  const recommendationScore = cap?.recommendationScore;

  if (meta) {
    return {
      format: lower,
      label: meta.label,
      description: meta.description,
      icon: meta.icon,
      isBeta,
      limitDescription,
      recommendationScore
    };
  }
  return {
    format: lower,
    label: `${lower.toUpperCase()} (.${lower})`,
    description: `Convert to ${lower.toUpperCase()} format`,
    icon: 'file',
    isBeta,
    limitDescription,
    recommendationScore
  };
}

export interface PopularConversionItem {
  inputCategories?: string[];
  inputFormats: string[];
  target: string;
  label: string;
  usage?: number;
  isBeta?: boolean;
  limitDescription?: string;
}

export const POPULAR_CONVERSIONS_LIST: PopularConversionItem[] = [
  { inputFormats: ['pdf'], target: 'docx', label: 'file-converter.converter.pdfWord', usage: 100, isBeta: true, limitDescription: 'Formatting and complex tables may require manual adjustment.' },
  { inputFormats: ['docx', 'doc', 'odt', 'rtf'], target: 'pdf', label: 'file-converter.converter.wordPdf', usage: 99 },
  { inputFormats: ['pdf'], target: 'jpg', label: 'file-converter.converter.pdfJpg', usage: 98 },
  { inputFormats: ['xlsx', 'xls', 'ods', 'csv'], target: 'csv', label: 'file-converter.converter.excelCsv', usage: 97 },
  { inputFormats: ['pptx', 'ppt', 'odp'], target: 'pdf', label: 'file-converter.converter.powerpointPdf', usage: 96 },
  { inputFormats: ['md'], target: 'pdf', label: 'file-converter.converter.markdownPdf', usage: 95 },
  { inputFormats: ['json'], target: 'csv', label: 'file-converter.converter.jsonCsv', usage: 94 },
  { inputFormats: ['srt'], target: 'vtt', label: 'file-converter.converter.srtVtt', usage: 93 },
  { inputFormats: ['xlsx', 'xls', 'ods', 'csv'], target: 'pdf', label: 'file-converter.converter.excelPdf', usage: 92 },
  { inputFormats: ['csv'], target: 'xlsx', label: 'file-converter.converter.csvExcel', usage: 91 },
  { inputFormats: ['vcf'], target: 'csv', label: 'file-converter.converter.vcfCsv', usage: 90 },
  { inputFormats: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic'], target: 'pdf', label: 'file-converter.converter.imagePdf', usage: 86 },
  { inputFormats: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic'], target: 'docx', label: 'file-converter.converter.imageWord', usage: 85 },
  { inputFormats: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic'], target: 'pptx', label: 'file-converter.converter.imagePowerpoint', usage: 84 },
  { inputFormats: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic'], target: 'odt', label: 'file-converter.converter.imageOpendocument', usage: 82 },
  { inputFormats: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic'], target: 'odp', label: 'file-converter.converter.imageOdpSlides', usage: 80 }
];

export const IMAGE_INPUT_FORMATS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'tif', 'svg', 'avif', 'heic', 'heif']);
export const IMAGE_OUTPUT_TARGETS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'tif', 'ico', 'avif', 'heic', 'heif', 'svg']);
const IMAGE_EXTS = IMAGE_INPUT_FORMATS;
const DOC_EXTS = new Set(['docx', 'doc', 'odt', 'rtf', 'txt', 'html', 'md', 'epub']);
const SHEET_EXTS = new Set(['xlsx', 'xls', 'ods', 'csv', 'tsv']);
const PRESENTATION_EXTS = new Set(['pptx', 'ppt', 'odp']);

/** Filters out invalid targets and strictly prevents image-to-image options inside File Converter. */
export function filterAllowedTargetsForSource(sourceExt: string, targets: string[]): string[] {
  const canonSrc = normalizeTargetFormat(sourceExt || '');
  const isImageSrc = IMAGE_INPUT_FORMATS.has(canonSrc);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of targets) {
    const tgt = (raw || '').toLowerCase().trim();
    if (!tgt || tgt === canonSrc || tgt === 'doc') continue;
    if (isImageSrc && IMAGE_OUTPUT_TARGETS.has(tgt)) continue;
    if (!seen.has(tgt)) {
      seen.add(tgt);
      out.push(tgt);
    }
  }
  return out;
}

export function computeRecommendedTarget(
  inputFormats: string[],
  availableTargets: string[],
  capabilities: Array<{ inputType: string; outputType: string; status: string; recommendationScore?: number }> = []
): string | null {
  if (availableTargets.length === 0) return null;
  const exts = inputFormats.map(e => e.toLowerCase());

  // Pick highest recommendationScore from capabilities for current inputs
  if (capabilities && capabilities.length > 0) {
    let best = availableTargets[0];
    let maxScore = -1;
    for (const tgt of availableTargets) {
      const matches = capabilities.filter(c =>
        exts.includes(c.inputType.toLowerCase()) &&
        c.outputType.toLowerCase() === tgt &&
        c.status === 'tested'
      );
      if (matches.length > 0) {
        const score = matches.reduce((acc, m) => acc + (m.recommendationScore ?? 0), 0) / matches.length;
        if (score > maxScore) {
          maxScore = score;
          best = tgt;
        }
      }
    }
    if (maxScore > 0) return best;
  }

  // Category-based fallback
  const allImages = exts.length > 0 && exts.every(e => IMAGE_EXTS.has(e));
  if (allImages) {
    for (const preferred of ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html']) {
      if (availableTargets.includes(preferred)) return preferred;
    }
    return availableTargets[0];
  }

  const allPdfs = exts.length > 0 && exts.every(e => e === 'pdf');
  if (allPdfs) {
    if (availableTargets.includes('docx')) return 'docx';
    if (availableTargets.includes('txt')) return 'txt';
    if (availableTargets.includes('xlsx')) return 'xlsx';
    if (availableTargets.includes('jpg')) return 'jpg';
    return availableTargets[0];
  }

  const allDocs = exts.length > 0 && exts.every(e => DOC_EXTS.has(e));
  if (allDocs) {
    if (availableTargets.includes('pdf')) return 'pdf';
    if (availableTargets.includes('docx')) return 'docx';
    return availableTargets[0];
  }

  const allSheets = exts.length > 0 && exts.every(e => SHEET_EXTS.has(e));
  if (allSheets) {
    if (availableTargets.includes('pdf')) return 'pdf';
    if (availableTargets.includes('xlsx')) return 'xlsx';
    if (availableTargets.includes('csv')) return 'csv';
    return availableTargets[0];
  }

  const allPresentations = exts.length > 0 && exts.every(e => PRESENTATION_EXTS.has(e));
  if (allPresentations) {
    if (availableTargets.includes('pdf')) return 'pdf';
    return availableTargets[0];
  }

  if (exts.every(e => e === 'ics' || e === 'vcf') && availableTargets.includes('csv')) {
    return 'csv';
  }
  if (exts.every(e => e === 'gpx' || e === 'kml') && availableTargets.includes('geojson')) {
    return 'geojson';
  }
  if (exts.every(e => e === 'srt') && availableTargets.includes('vtt')) {
    return 'vtt';
  }
  if (exts.every(e => e === 'vtt') && availableTargets.includes('srt')) {
    return 'srt';
  }

  if (availableTargets.includes('pdf')) return 'pdf';
  return availableTargets[0];
}

export function computeCommonTestedTargets(
  inputFormats: string[],
  capabilities: Array<{ inputType: string; outputType: string; status: string; tier?: string }> = []
): string[] {
  if (inputFormats.length === 0) return [];

  const perFileTargets = inputFormats.map(rawExt => {
    const src = normalizeTargetFormat(rawExt);
    if (capabilities && capabilities.length > 0) {
      const tested = capabilities
        .filter(c =>
          normalizeTargetFormat(c.inputType) === src &&
          (c.status === 'tested' || c.status === 'stable') &&
          c.tier !== 'not_offered'
        )
        .map(c => c.outputType.toLowerCase());
      return new Set(filterAllowedTargetsForSource(src, tested));
    }
    return new Set(filterAllowedTargetsForSource(src, FALLBACK_TESTED_TARGETS[src] ?? []));
  });

  let common = Array.from(perFileTargets[0]);
  for (let i = 1; i < perFileTargets.length; i++) {
    common = common.filter(t => perFileTargets[i].has(t));
  }
  return common;
}

export interface FidelityOption {
  id: 'editable' | 'balanced' | 'exact';
  label: string;
  helperText: string;
}

export interface DocumentConverterConfig {
  maxBatchFiles: number;
  maxFileSizeBytes: number;
  defaultTargetFormat: string;
  defaultFidelity: 'editable' | 'balanced' | 'exact';
  autoPurgeTtlHours: number;
  betaSimilarityThreshold: number;
  supportedInputExtensions: string[];
  acceptedInputMimeTypes: string;
  supportedTargetFormats: TargetFormatOption[];
  fidelityOptions: FidelityOption[];
}

export const DOCUMENT_CONVERTER_CONFIG: DocumentConverterConfig = {
  maxBatchFiles: 20,
  maxFileSizeBytes: 50 * 1024 * 1024, // 50 MB per file
  defaultTargetFormat: 'pdf',
  defaultFidelity: 'balanced',
  autoPurgeTtlHours: 1,
  betaSimilarityThreshold: 0.85,
  supportedInputExtensions: [
    'docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'html', 'epub',
    'xlsx', 'xls', 'ods', 'csv', 'tsv',
    'pptx', 'ppt', 'odp', 'pdf',
    'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic', 'svg',
    'json', 'yaml', 'yml', 'xml',
    'srt', 'vtt', 'vcf', 'ics', 'gpx', 'kml'
  ],
  acceptedInputMimeTypes: '.docx,.doc,.odt,.rtf,.txt,.md,.html,.epub,.xlsx,.xls,.ods,.csv,.tsv,.pptx,.ppt,.odp,.pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.heic,.svg,.json,.yaml,.yml,.xml,.srt,.vtt,.vcf,.ics,.gpx,.kml,application/pdf,application/msword,application/vnd.ms-excel,application/msexcel,application/vnd.oasis.opendocument.spreadsheet,application/vnd.ms-powerpoint,application/vnd.oasis.opendocument.presentation,application/epub+zip,application/json,application/xml,text/xml,application/x-yaml,application/yaml,text/yaml,text/x-yaml,text/markdown,text/calendar,application/gpx+xml,application/vnd.google-earth.kml+xml,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv,application/csv,text/tab-separated-values,image/png,image/jpeg,image/webp,image/bmp,image/gif,image/tiff,image/heic,image/svg+xml',
  supportedTargetFormats: [
    {
      format: 'pdf',
      label: 'file-converter.converter.pdfDocument',
      description: 'file-converter.converter.universalVectorAccuratePdfWithFont',
      icon: 'pdf',
      applicableSourceCategories: ['DOCUMENT', 'SPREADSHEET', 'PRESENTATION', 'DRAWING']
    },
    {
      format: 'docx',
      label: 'file-converter.converter.wordDocx',
      description: 'file-converter.converter.editableMicrosoftWordDocumentWithFlowed',
      icon: 'docx',
      applicableSourceCategories: ['DOCUMENT']
    },
    {
      format: 'xlsx',
      label: 'file-converter.converter.excelXlsx',
      description: 'file-converter.converter.structuredSpreadsheetWorkbookWithFormula',
      icon: 'excel',
      applicableSourceCategories: ['SPREADSHEET']
    }
  ],
  fidelityOptions: [
    {
      id: 'editable',
      label: 'file-converter.converter.editableText',
      helperText: 'Reflows paragraphs and optimizes headings for seamless re-editing.'
    },
    {
      id: 'balanced',
      label: 'file-converter.converter.balanced',
      helperText: 'Balanced: Preserves layout structure while keeping typography editable.'
    },
    {
      id: 'exact',
      label: 'file-converter.converter.exactLayout',
      helperText: 'Maximum visual accuracy preserving tables, margins, and embedded media.'
    }
  ]
};

const CUSTOM_DOC_TARGETS = new Set(['docx', 'odt', 'rtf', 'html', 'md']);
const CUSTOM_IMG_TARGETS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'avif', 'tiff', 'gif']);
const CUSTOM_SHEET_SET = new Set(['xlsx', 'xls', 'ods', 'csv', 'tsv']);
const CUSTOM_MULTI_SHEET_SOURCES = new Set(['xlsx', 'xls', 'ods']);
const CUSTOM_DATA_TARGETS = new Set(['json', 'yaml', 'yml', 'xml', 'geojson']);
const CUSTOM_AUDIO_SET = new Set(['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac']);
const CUSTOM_VIDEO_SET = new Set(['mp4', 'webm', 'mov', 'avi', 'mkv']);

/**
 * Strips custom options that either do not apply to the active (source, target) pair
 * or match platform defaults so switching targets never leaves stale custom indicators.
 */
export function pruneApplicableCustomOptions(
  sourceFormat: string,
  targetFormat: string,
  opts?: Partial<ConversionOptions>,
  hasScannedPages?: boolean
): Partial<ConversionOptions> | undefined {
  if (!opts) return undefined;
  const src = (sourceFormat || '').toLowerCase().trim();
  const tgt = (targetFormat || '').toLowerCase().trim();
  const next: Partial<ConversionOptions> = {};

  if (CUSTOM_DOC_TARGETS.has(tgt) && opts.fidelity && opts.fidelity !== 'balanced') {
    next.fidelity = opts.fidelity;
  }
  if ((CUSTOM_DOC_TARGETS.has(tgt) || tgt === 'pptx') && opts.keepImages === false) {
    next.keepImages = false;
  }
  if ((src === 'pdf' || Boolean(hasScannedPages)) && opts.ocr === false) {
    next.ocr = false;
  }
  if ((src === 'pdf' || CUSTOM_DOC_TARGETS.has(tgt)) && typeof opts.pageRange === 'string' && opts.pageRange.trim().length > 0) {
    next.pageRange = opts.pageRange.trim();
  }
  if (CUSTOM_MULTI_SHEET_SOURCES.has(src) && opts.sheetSelection && opts.sheetSelection !== 'all') {
    next.sheetSelection = opts.sheetSelection;
  }
  if (CUSTOM_MULTI_SHEET_SOURCES.has(src) && ['csv', 'tsv'].includes(tgt) && opts.multiSheetMode && opts.multiSheetMode !== 'zip') {
    next.multiSheetMode = opts.multiSheetMode;
  }
  if (CUSTOM_SHEET_SET.has(src) && ['csv', 'tsv'].includes(tgt) && opts.sanitizeFormulas === false) {
    next.sanitizeFormulas = false;
  }
  if (CUSTOM_SHEET_SET.has(src) && tgt === 'pdf' && opts.pageFit && opts.pageFit !== 'auto') {
    next.pageFit = opts.pageFit;
  }
  if (CUSTOM_SHEET_SET.has(src) && tgt === 'pdf' && opts.orientation && opts.orientation !== 'auto') {
    next.orientation = opts.orientation;
  }
  if (src === 'csv' && tgt === 'vcf') {
    if (opts.vcardVersion && opts.vcardVersion !== '3.0') {
      next.vcardVersion = opts.vcardVersion;
    }
    if (opts.columnMapping && Object.keys(opts.columnMapping).length > 0) {
      next.columnMapping = opts.columnMapping;
    }
  }
  if (['json', 'yaml', 'yml', 'xml'].includes(src) && ['csv', 'tsv', 'xlsx', 'ods'].includes(tgt) && opts.flatten === false) {
    next.flatten = false;
  }
  if ((CUSTOM_AUDIO_SET.has(src) || CUSTOM_AUDIO_SET.has(tgt)) && opts.audioBitrate) {
    next.audioBitrate = opts.audioBitrate;
  }
  if ((CUSTOM_VIDEO_SET.has(src) || CUSTOM_VIDEO_SET.has(tgt)) && opts.videoResolution) {
    next.videoResolution = opts.videoResolution;
  }
  if (CUSTOM_DATA_TARGETS.has(tgt) && opts.indentation && opts.indentation !== '2') {
    next.indentation = opts.indentation;
  }
  if (src === 'pdf' && CUSTOM_IMG_TARGETS.has(tgt) && opts.dpi && opts.dpi !== 150) {
    next.dpi = opts.dpi;
  }
  if (['jpg', 'jpeg', 'webp'].includes(tgt) && typeof opts.quality === 'number' && opts.quality !== 85) {
    next.quality = opts.quality;
  }
  if (CUSTOM_IMG_TARGETS.has(tgt) && opts.resizeMode && opts.resizeMode !== 'none') {
    next.resizeMode = opts.resizeMode;
    if (typeof opts.resizeDimension === 'number' && opts.resizeDimension > 0) next.resizeDimension = opts.resizeDimension;
    if (typeof opts.resizeWidth === 'number' && opts.resizeWidth > 0) next.resizeWidth = opts.resizeWidth;
    if (typeof opts.resizeHeight === 'number' && opts.resizeHeight > 0) next.resizeHeight = opts.resizeHeight;
  }
  if (CUSTOM_IMG_TARGETS.has(tgt) && opts.transforms && (opts.transforms.rotateAngle || opts.transforms.flipH)) {
    next.transforms = opts.transforms;
  }
  if (IMAGE_EXTS.has(src) && tgt === 'pdf' && opts.pdfPageSize && opts.pdfPageSize !== 'native') {
    next.pdfPageSize = opts.pdfPageSize;
  }

  return Object.keys(next).length > 0 ? next : undefined;
}

export function hasApplicableCustomOptions(
  sourceFormat: string,
  targetFormat: string,
  opts?: Partial<ConversionOptions>,
  hasScannedPages?: boolean
): boolean {
  return Boolean(pruneApplicableCustomOptions(sourceFormat, targetFormat, opts, hasScannedPages));
}

