// apps/tool-online-clipboard/src/clipboard.config.ts

export const CLIPBOARD_CONFIG = {
  maxTextSizeBytes: 50 * 1024 * 1024, // 50 MB text payload ceiling
  maxFileSizeBytes: 200 * 1024 * 1024, // 200 MB per file
  maxTotalShareSizeBytes: 500 * 1024 * 1024, // 500 MB total clipboard capacity
  textWarningThreshold: 0.9, // 90%
  chunkSize: 5 * 1024 * 1024, // 5 MB
  toastDurationMs: 6000,
  syncHighlightDurationMs: 1500,
  defaultExpiryHours: 168, // 7 days default
  retentionOptions: [
    { label: 'clipboard.settingsModal.retention7Days', hours: 168 },
    { label: 'clipboard.settingsModal.retention10Days', hours: 240 },
    { label: 'clipboard.settingsModal.retention20Days', hours: 480 }
  ]
} as const;

export type FileCategory =
  | 'images'
  | 'documents'
  | 'spreadsheets'
  | 'presentations'
  | 'pdfs'
  | 'videos'
  | 'audio'
  | 'archives'
  | 'code'
  | 'other';

export interface FileTypeMetadata {
  category: FileCategory;
  label: string;
  icon: string;
  color: string;
  bgTint: string;
}

export const FILE_TYPE_MAP: Record<string, FileTypeMetadata> = {
  // Images
  jpg: { category: 'images', label: 'clipboard.clipboard.jpegImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  jpeg: { category: 'images', label: 'clipboard.clipboard.jpegImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  png: { category: 'images', label: 'clipboard.clipboard.pngImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  gif: { category: 'images', label: 'clipboard.clipboard.gifImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  webp: { category: 'images', label: 'clipboard.clipboard.webpImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  svg: { category: 'images', label: 'clipboard.clipboard.svgVector', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  bmp: { category: 'images', label: 'clipboard.clipboard.bmpImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },
  avif: { category: 'images', label: 'clipboard.clipboard.avifImage', icon: 'image', color: '#10B981', bgTint: 'rgba(16, 185, 129, 0.08)' },

  // PDFs
  pdf: { category: 'pdfs', label: 'clipboard.clipboard.pdfDocument', icon: 'file-text', color: '#EF4444', bgTint: 'rgba(239, 68, 68, 0.08)' },

  // Documents (Word / Rich Text)
  doc: { category: 'documents', label: 'clipboard.clipboard.wordDocument', icon: 'file-text', color: '#2563EB', bgTint: 'rgba(37, 99, 235, 0.08)' },
  docx: { category: 'documents', label: 'clipboard.clipboard.wordDocument', icon: 'file-text', color: '#2563EB', bgTint: 'rgba(37, 99, 235, 0.08)' },
  odt: { category: 'documents', label: 'clipboard.clipboard.opendocumentText', icon: 'file-text', color: '#2563EB', bgTint: 'rgba(37, 99, 235, 0.08)' },
  rtf: { category: 'documents', label: 'clipboard.clipboard.richText', icon: 'file-text', color: '#2563EB', bgTint: 'rgba(37, 99, 235, 0.08)' },

  // Spreadsheets
  xls: { category: 'spreadsheets', label: 'clipboard.clipboard.excelSpreadsheet', icon: 'table', color: '#059669', bgTint: 'rgba(5, 150, 105, 0.08)' },
  xlsx: { category: 'spreadsheets', label: 'clipboard.clipboard.excelSpreadsheet', icon: 'table', color: '#059669', bgTint: 'rgba(5, 150, 105, 0.08)' },
  csv: { category: 'spreadsheets', label: 'clipboard.clipboard.csvSpreadsheet', icon: 'table', color: '#059669', bgTint: 'rgba(5, 150, 105, 0.08)' },
  ods: { category: 'spreadsheets', label: 'clipboard.clipboard.opendocumentSpreadsheet', icon: 'table', color: '#059669', bgTint: 'rgba(5, 150, 105, 0.08)' },

  // Presentations
  ppt: { category: 'presentations', label: 'clipboard.clipboard.powerpointPresentation', icon: 'presentation', color: '#EA580C', bgTint: 'rgba(234, 88, 12, 0.08)' },
  pptx: { category: 'presentations', label: 'clipboard.clipboard.powerpointPresentation', icon: 'presentation', color: '#EA580C', bgTint: 'rgba(234, 88, 12, 0.08)' },
  key: { category: 'presentations', label: 'clipboard.clipboard.keynotePresentation', icon: 'presentation', color: '#EA580C', bgTint: 'rgba(234, 88, 12, 0.08)' },
  odp: { category: 'presentations', label: 'clipboard.clipboard.opendocumentPresentation', icon: 'presentation', color: '#EA580C', bgTint: 'rgba(234, 88, 12, 0.08)' },

  // Videos
  mp4: { category: 'videos', label: 'clipboard.clipboard.mp4Video', icon: 'video', color: '#9333EA', bgTint: 'rgba(147, 51, 234, 0.08)' },
  mov: { category: 'videos', label: 'clipboard.clipboard.quicktimeVideo', icon: 'video', color: '#9333EA', bgTint: 'rgba(147, 51, 234, 0.08)' },
  mkv: { category: 'videos', label: 'clipboard.clipboard.mkvVideo', icon: 'video', color: '#9333EA', bgTint: 'rgba(147, 51, 234, 0.08)' },
  webm: { category: 'videos', label: 'clipboard.clipboard.webmVideo', icon: 'video', color: '#9333EA', bgTint: 'rgba(147, 51, 234, 0.08)' },
  avi: { category: 'videos', label: 'clipboard.clipboard.aviVideo', icon: 'video', color: '#9333EA', bgTint: 'rgba(147, 51, 234, 0.08)' },

  // Audio
  mp3: { category: 'audio', label: 'clipboard.clipboard.mp3Audio', icon: 'music', color: '#DB2777', bgTint: 'rgba(219, 39, 119, 0.08)' },
  wav: { category: 'audio', label: 'clipboard.clipboard.wavAudio', icon: 'music', color: '#DB2777', bgTint: 'rgba(219, 39, 119, 0.08)' },
  m4a: { category: 'audio', label: 'clipboard.clipboard.m4aAudio', icon: 'music', color: '#DB2777', bgTint: 'rgba(219, 39, 119, 0.08)' },
  flac: { category: 'audio', label: 'clipboard.clipboard.flacAudio', icon: 'music', color: '#DB2777', bgTint: 'rgba(219, 39, 119, 0.08)' },
  aac: { category: 'audio', label: 'clipboard.clipboard.aacAudio', icon: 'music', color: '#DB2777', bgTint: 'rgba(219, 39, 119, 0.08)' },

  // Archives
  zip: { category: 'archives', label: 'clipboard.clipboard.zipArchive', icon: 'folder-archive', color: '#D97706', bgTint: 'rgba(217, 119, 6, 0.08)' },
  rar: { category: 'archives', label: 'clipboard.clipboard.rarArchive', icon: 'folder-archive', color: '#D97706', bgTint: 'rgba(217, 119, 6, 0.08)' },
  '7z': { category: 'archives', label: 'clipboard.clipboard.k7ZipArchive', icon: 'folder-archive', color: '#D97706', bgTint: 'rgba(217, 119, 6, 0.08)' },
  tar: { category: 'archives', label: 'clipboard.clipboard.tarArchive', icon: 'folder-archive', color: '#D97706', bgTint: 'rgba(217, 119, 6, 0.08)' },
  gz: { category: 'archives', label: 'clipboard.clipboard.gzipArchive', icon: 'folder-archive', color: '#D97706', bgTint: 'rgba(217, 119, 6, 0.08)' },

  // Code & text
  txt: { category: 'code', label: 'clipboard.device.plainText', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  md: { category: 'code', label: 'clipboard.clipboard.markdown', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  json: { category: 'code', label: 'clipboard.clipboard.jsonDocument', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  xml: { category: 'code', label: 'clipboard.clipboard.xmlFile', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  js: { category: 'code', label: 'clipboard.clipboard.javascript', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  ts: { category: 'code', label: 'clipboard.clipboard.typescript', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  py: { category: 'code', label: 'clipboard.clipboard.pythonScript', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  java: { category: 'code', label: 'clipboard.clipboard.javaFile', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  html: { category: 'code', label: 'clipboard.clipboard.htmlFile', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  css: { category: 'code', label: 'clipboard.clipboard.cssStylesheet', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' },
  sql: { category: 'code', label: 'clipboard.clipboard.sqlScript', icon: 'file-code', color: '#64748B', bgTint: 'rgba(100, 116, 139, 0.08)' }
};

export const FALLBACK_FILE_METADATA: FileTypeMetadata = {
  category: 'other',
  label: 'clipboard.clipboard.file',
  icon: 'file',
  color: '#6B7280',
  bgTint: 'rgba(107, 114, 128, 0.08)'
};

export function resolveFileMetadata(filename: string, mime?: string): FileTypeMetadata {
  if (mime && mime.startsWith('image/')) {
    const ext = filename?.split('.').pop()?.toLowerCase() || 'png';
    return FILE_TYPE_MAP[ext] || { ...FILE_TYPE_MAP['png'], label: 'clipboard.clipboard.image' };
  }

  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext && FILE_TYPE_MAP[ext]) {
    return FILE_TYPE_MAP[ext];
  }

  if (ext) {
    return {
      category: 'other',
      label: ext.toUpperCase() + ' File',
      icon: 'file',
      color: '#6B7280',
      bgTint: 'rgba(107, 114, 128, 0.08)'
    };
  }

  return FALLBACK_FILE_METADATA;
}
