// apps/tool-file-converter/src/converter.component.ts
import { Component, ChangeDetectionStrategy, signal, computed, inject, OnInit, OnDestroy, ViewChild, ElementRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { TsIconComponent, TS_ICON_MAP, TsNavbarOpenInService, NavbarOpenInContext } from '@acklet/tool-shell';
import { RotatingHeadingComponent } from './components/rotating-heading/rotating-heading.component';
import { FILE_CONVERTER_HERO_LINES } from './config/converter-hero-lines.config';
import { SOURCE_ICONS, PLATFORM_ICONS } from './config/source-icons.config';
import { getCompatiblePlatformApps, PLATFORM_APP_CATALOG, resolvePlatformIconKey } from './config/platform-registry.config';
import {
  FileJobItem,
  FileItemStatus,
  ConversionOptions,
  BatchJob,
  ConversionCapability,
  PlatformActionAppId,
  PlatformAppId,
  PlatformButtonState,
  PlatformProvider,
  PlatformStatusResponse
} from './converter.models';
import { ConverterApiService } from './converter.service';
import { BrowserConverterService } from './services/browser-converter.service';
import {
  DOCUMENT_CONVERTER_CONFIG,
  computeCommonTestedTargets,
  computeRecommendedTarget,
  formatDisplayLabel,
  FALLBACK_TESTED_TARGETS
} from './converter.config';
import { FileListComponent } from './components/document-converter/file-list.component';
import { ConversionSettingsComponent } from './components/document-converter/conversion-settings.component';
import { FileCardComponent } from './components/document-converter/file-card.component';
import { CustomizeModalComponent } from './components/document-converter/customize-modal.component';

export interface ConverterToast {
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  isLeaving?: boolean;
}

@Component({
  selector: 'app-file-converter',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    RotatingHeadingComponent,
    FileListComponent,
    ConversionSettingsComponent,
    FileCardComponent,
    CustomizeModalComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './converter.component.html',
  styleUrls: ['./converter.component.css']
})
export class FileConverterComponent implements OnInit, OnDestroy {
  readonly api = inject(ConverterApiService);
  readonly browserConverter = inject(BrowserConverterService);
  readonly config = DOCUMENT_CONVERTER_CONFIG;

  @ViewChild('emptyFilePicker') emptyFilePicker?: ElementRef<HTMLInputElement>;
  @ViewChild('workspaceFilePicker') workspaceFilePicker?: ElementRef<HTMLInputElement>;
  @ViewChild('interactiveArea') interactiveArea?: ElementRef<HTMLElement>;
  @ViewChild('sourceMenu') sourceMenu?: ElementRef<HTMLElement>;
  @ViewChild('selectBtn') selectBtn?: ElementRef<HTMLButtonElement>;

  readonly heroLines = FILE_CONVERTER_HERO_LINES;

  readonly isMenuOpen = signal<boolean>(false);
  readonly isMenuClosing = signal<boolean>(false);
  private closeMenuTimer: any = null;

  readonly availableSources = [
    {
      id: 'device',
      label: 'This device',
      ariaLabel: 'Upload from this device',
      tooltip: 'Choose files from this device',
      icon: 'monitor-smartphone',
      isConfigured: true
    },
    {
      id: 'drive',
      label: 'Google Drive',
      ariaLabel: 'Add from Google Drive',
      tooltip: 'Coming soon',
      logo: SOURCE_ICONS.googleDrive,
      icon: 'hard-drive',
      isConfigured: false
    },
    {
      id: 'dropbox',
      label: 'Dropbox',
      ariaLabel: 'Add from Dropbox',
      tooltip: 'Coming soon',
      logo: SOURCE_ICONS.dropbox,
      icon: 'folder-up',
      isConfigured: false
    },
    {
      id: 'onedrive',
      label: 'OneDrive',
      ariaLabel: 'Add from OneDrive',
      tooltip: 'Coming soon',
      logo: SOURCE_ICONS.oneDrive,
      icon: 'cloud',
      isConfigured: false
    },
    {
      id: 'clipboard',
      label: 'Clipboard',
      ariaLabel: 'Paste from clipboard',
      tooltip: 'Coming soon',
      icon: 'clipboard-paste',
      isConfigured: false
    }
  ];

  readonly activePickerAccept = signal<string>('');

  readonly allTestedInputExtensions = computed<string[]>(() => {
    const caps = this.capabilities();
    if (!caps || caps.length === 0) {
      return this.config.supportedInputExtensions;
    }
    const set = new Set(
      caps
        .filter(c => (c.status === 'tested' || c.status === 'stable') && c.tier !== 'not_offered')
        .map(c => c.inputType.toLowerCase())
    );
    return Array.from(set);
  });

  readonly allSupportedAcceptTypes = computed<string>(() => {
    const exts = this.allTestedInputExtensions();
    return exts.map(e => `.${e}`).join(',');
  });

  readonly popularGroups = computed<{ source: string; target: string; label: string; sourceLabel: string; targetLabel: string }[][]>(() => {
    const caps = this.capabilities();
    let sourcePairs: { source: string; target: string; usage: number }[] = [];
    if (caps && caps.length > 0) {
      sourcePairs = caps
        .filter(c => (c.status === 'tested' || c.status === 'stable') && (c.tier === 'stable' || (c.inputType.toLowerCase() === 'pdf' && c.outputType.toLowerCase() === 'docx')) && c.inputType.toLowerCase() !== c.outputType.toLowerCase())
        .map(c => ({
          source: c.inputType.toLowerCase(),
          target: c.outputType.toLowerCase(),
          usage: c.usage ?? c.recommendationScore ?? 50
        }))
        .sort((a, b) => b.usage - a.usage);
    }

    const fallbackDefaults: { source: string; target: string; usage: number }[] = [
      { source: 'pdf', target: 'docx', usage: 100 },
      { source: 'docx', target: 'pdf', usage: 99 },
      { source: 'xlsx', target: 'csv', usage: 98 },
      { source: 'pptx', target: 'pdf', usage: 97 },
      { source: 'pdf', target: 'jpg', usage: 96 },
      { source: 'md', target: 'pdf', usage: 95 },
      { source: 'json', target: 'csv', usage: 94 },
      { source: 'csv', target: 'xlsx', usage: 93 },
      { source: 'xlsx', target: 'pdf', usage: 92 },
      { source: 'vcf', target: 'csv', usage: 91 },
      { source: 'srt', target: 'vtt', usage: 90 },
      { source: 'png', target: 'pdf', usage: 89 }
    ];

    const pairs = sourcePairs.length > 0 ? sourcePairs : fallbackDefaults;
    const formatted = pairs.map(p => ({
      source: p.source,
      target: p.target,
      sourceLabel: formatDisplayLabel(p.source),
      targetLabel: formatDisplayLabel(p.target),
      label: `${formatDisplayLabel(p.source)} → ${formatDisplayLabel(p.target)}`
    }));

    const groups: { source: string; target: string; label: string; sourceLabel: string; targetLabel: string }[][] = [];
    for (let i = 0; i < formatted.length && groups.length < 3; i += 6) {
      groups.push(formatted.slice(i, i + 6));
    }
    return groups.length > 0 ? groups : [formatted.slice(0, 6)];
  });

  readonly currentGroupIndex = signal<number>(0);
  readonly previousGroupIndex = signal<number | null>(null);
  readonly isPopularPaused = signal<boolean>(false);
  readonly isReducedMotion = signal<boolean>(false);
  readonly isDragOver = signal<boolean>(false);

  private popularTimer: any = null;
  private popularAnimTimer: any = null;

  readonly files = signal<FileJobItem[]>([]);
  readonly capabilities = signal<ConversionCapability[]>([]);

  readonly options = signal<ConversionOptions>({
    targetFormat: this.config.defaultTargetFormat,
    fidelity: this.config.defaultFidelity,
    ocr: true,
    keepImages: true,
    pageRange: '',
    deliveryMode: 'individual'
  });

  readonly isConverting = signal<boolean>(false);
  readonly currentScreen = signal<'home' | 'working' | 'output'>('home');
  readonly isDownloadSaveDropdownOpen = signal<boolean>(false);
  readonly isDownloadSaveDropdownClosing = signal<boolean>(false);
  readonly selectedOutputFileId = signal<string | null>(null);
  private downloadMenuCloseTimer: any = null;

  private readonly sanitizer = inject(DomSanitizer);
  private readonly navbarOpenIn = inject(TsNavbarOpenInService);
  readonly sourceIcons = SOURCE_ICONS;
  readonly platformIcons = PLATFORM_ICONS;
  readonly platformStatus = signal<PlatformStatusResponse>({
    google: { configured: false, connected: false },
    microsoft: { configured: false, connected: false }
  });
  get isGoogleDriveConfigured(): boolean { return this.platformStatus().google.configured; }
  readonly isDropboxConfigured = false;
  readonly isOneDriveConfigured = false;
  get isGoogleDocsConfigured(): boolean { return this.platformStatus().google.configured; }
  get isGoogleSheetsConfigured(): boolean { return this.platformStatus().google.configured; }
  get isGoogleSlidesConfigured(): boolean { return this.platformStatus().google.configured; }
  get isMicrosoftWordConfigured(): boolean { return this.platformStatus().microsoft.configured; }
  get isMicrosoftExcelConfigured(): boolean { return this.platformStatus().microsoft.configured; }
  get isMicrosoftPowerpointConfigured(): boolean { return this.platformStatus().microsoft.configured; }
  readonly isNotionConfigured = false;

  readonly hasPlatformConsent = signal<boolean>(false);
  readonly pendingConsentAction = signal<{
    app: PlatformActionAppId;
    provider: PlatformProvider;
    file: FileJobItem;
    label: string;
  } | null>(null);
  readonly platformButtonStates = signal<Record<string, {
    state: PlatformButtonState;
    progress: number;
    errorMessage?: string;
  }>>({});

  readonly selectedOutputFile = computed<FileJobItem | null>(() => {
    const modalFile = this.previewingFile();
    if (modalFile) {
      return modalFile;
    }
    if (this.currentScreen() !== 'output') {
      return null;
    }
    const selId = this.selectedOutputFileId();
    if (!selId) {
      return null;
    }
    const found = this.files().find(f => f.fileId === selId && f.status === 'ready');
    return found ?? null;
  });

  readonly navbarOpenInContext = computed<NavbarOpenInContext>(() => {
    const sel = this.selectedOutputFile();
    this.platformStatus();
    const btnStates = this.platformButtonStates();
    const pending = this.pendingConsentAction();
    const consentMessage =
      'This copy is stored in your Google or Microsoft account. Acklet deletes its own copy after 1 hour.';

    if (!sel) {
      return {
        selectedFileName: null,
        selectedFormat: null,
        platforms: [],
        emptyNote: 'Select a file first',
        pendingConsentAppId: null,
        consentMessage,
        onSelectPlatform: () => {},
        onConfirmConsent: () => {},
        onCancelConsent: () => {},
        onDownloadSelected: () => {}
      };
    }

    const fmt = this.getEffectiveOutputFormat(sel);
    const opts = this.getOpenInOptions(sel);
    const platforms = opts.map(o => {
      const st = btnStates[o.id] || { state: 'idle' as PlatformButtonState, progress: 0 };
      return {
        id: o.id,
        provider: o.provider,
        label: o.label,
        iconKey: PLATFORM_APP_CATALOG[o.id].iconKey,
        configured: o.configured,
        state: st.state,
        progress: st.progress,
        errorMessage: st.errorMessage
      };
    });

    return {
      selectedFileName: this.getOutputDisplayName(sel),
      selectedFormat: fmt,
      platforms,
      emptyNote: opts.length === 0 ? 'This format opens only on your device. Use Download.' : null,
      pendingConsentAppId: pending && pending.file.fileId === sel.fileId ? pending.app : null,
      consentMessage,
      onSelectPlatform: (appId: string) => this.openInOnlineApp(appId, sel),
      onConfirmConsent: () => this.acceptPlatformConsent(),
      onCancelConsent: () => this.cancelPlatformConsent(),
      onDownloadSelected: () => this.downloadSingleFile(sel.fileId)
    };
  });

  readonly hasDocumentOutput = computed<boolean>(() => {
    return this.files().some(f => ['docx', 'doc', 'odt', 'rtf'].includes(this.getEffectiveOutputFormat(f)));
  });

  readonly hasSpreadsheetOutput = computed<boolean>(() => {
    return this.files().some(f => ['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(this.getEffectiveOutputFormat(f)));
  });

  readonly hasPresentationOutput = computed<boolean>(() => {
    return this.files().some(f => ['pptx', 'ppt', 'odp'].includes(this.getEffectiveOutputFormat(f)));
  });

  readonly hasTextOrMarkdownOutput = computed<boolean>(() => {
    return this.files().some(f => ['md', 'markdown', 'txt'].includes(this.getEffectiveOutputFormat(f)));
  });
  readonly isOutputCopiedToClipboard = signal<boolean>(false);
  readonly previewingFile = signal<FileJobItem | null>(null);
  readonly isClosingPreview = signal<boolean>(false);
  readonly isPreviewOpenInOpen = signal<boolean>(false);
  readonly isPreviewOpenInClosing = signal<boolean>(false);
  private previewOpenInCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly isPreviewSaveDropdownOpen = signal<boolean>(false);
  readonly isPreviewSaveDropdownClosing = signal<boolean>(false);
  private previewSaveMenuCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly failurePopupFiles = signal<FileJobItem[]>([]);
  readonly isClosingFailurePopup = signal<boolean>(false);
  private closeFailurePopupTimer: any = null;
  private failureReturnFocusEl: HTMLElement | null = null;
  readonly previewHtmlContent = signal<string>('');
  readonly previewMarkdownContent = signal<SafeHtml>('');
  readonly previewTextContent = signal<string>('');
  readonly isTxtTruncated = signal<boolean>(false);
  readonly isPreviewLoading = signal<boolean>(false);
  readonly previewPdfPageCount = signal<number | null>(null);
  readonly previewPdfBlobUrl = signal<string | null>(null);
  readonly previewImageBlobUrl = signal<string | null>(null);
  private previewReturnFocusEl: HTMLElement | null = null;
  private closePreviewTimer: any = null;

  readonly customizingFileId = signal<string | null>(null);
  readonly customizingFile = computed<FileJobItem | null>(() => {
    const id = this.customizingFileId();
    return id ? this.files().find(f => f.fileId === id) || null : null;
  });
  readonly isCustomizeOpen = computed<boolean>(() => Boolean(this.customizingFileId()));

  readonly safePreviewUrl = computed<SafeResourceUrl | null>(() => {
    const blobUrl = this.previewPdfBlobUrl();
    if (blobUrl) {
      return this.sanitizer.bypassSecurityTrustResourceUrl(blobUrl);
    }
    const file = this.previewingFile();
    if (!file) return null;
    const url = this.resolveOutputDownloadUrl(file);
    if (!url) return null;
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  });

  readonly completedFilesCount = computed<number>(() => {
    return this.files().filter(f => f.status === 'ready' && Boolean(f.convertedSizeBytes || f.downloadUrl)).length;
  });

  readonly outputSearchQuery = signal<string>('');

  readonly filteredOutputFiles = computed<FileJobItem[]>(() => {
    const q = this.outputSearchQuery().toLowerCase().trim();
    const all = this.files();
    if (!q) return all;
    return all.filter(f => {
      const name = (f.originalFileName || '').toLowerCase();
      const target = (f.customOptions?.targetFormat || f.targetFormat || '').toLowerCase();
      const source = (f.sourceFormat || '').toLowerCase();
      return name.includes(q) || target.includes(q) || source.includes(q);
    });
  });

  readonly outputGroups = computed<{ name: string; files: FileJobItem[] }[]>(() => {
    const list = this.filteredOutputFiles();
    const docExts = new Set(['docx', 'doc', 'pdf', 'odt', 'rtf', 'txt', 'html', 'htm', 'md', 'markdown']);
    const imgExts = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif', 'ico']);
    const dataExts = new Set(['xlsx', 'xls', 'csv', 'ods', 'tsv', 'json', 'yaml', 'yml', 'xml', 'vcf', 'srt', 'vtt']);
    const presExts = new Set(['pptx', 'ppt', 'odp']);

    const docs: FileJobItem[] = [];
    const imgs: FileJobItem[] = [];
    const data: FileJobItem[] = [];
    const pres: FileJobItem[] = [];

    for (const f of list) {
      const target = (f.customOptions?.targetFormat || f.targetFormat || '').toLowerCase();
      if (docExts.has(target)) docs.push(f);
      else if (imgExts.has(target)) imgs.push(f);
      else if (dataExts.has(target)) data.push(f);
      else if (presExts.has(target)) pres.push(f);
      else docs.push(f);
    }

    const groups: { name: string; files: FileJobItem[] }[] = [];
    if (docs.length > 0) groups.push({ name: 'Documents', files: docs });
    if (imgs.length > 0) groups.push({ name: 'Images', files: imgs });
    if (data.length > 0) groups.push({ name: 'Data & Spreadsheets', files: data });
    if (pres.length > 0) groups.push({ name: 'Presentations', files: pres });
    return groups;
  });

  onOutputSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value || '';
    this.outputSearchQuery.set(val);
  }

  clearOutputSearch(): void {
    this.outputSearchQuery.set('');
  }

  onOutputCardKeydown(event: KeyboardEvent, fileId: string): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.openPreview(fileId);
    }
  }

  getFileFormatIconName(format?: string): string {
    const fmt = (format || 'file').trim().toLowerCase();
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(fmt)) return 'file-archive';
    if (fmt === 'json') return 'file-braces';
    if (fmt === 'html' || fmt === 'htm') return 'code-xml';
    if (fmt === 'yaml' || fmt === 'yml') return 'file-sliders';
    if (['doc', 'docs', 'docx'].includes(fmt)) return 'file-text';
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'file-spreadsheet';
    if (['pptx', 'ppt', 'odp', 'powerpoint'].includes(fmt)) return 'presentation';
    if (['pdf', 'txt', 'odt', 'rtf', 'md', 'markdown'].includes(fmt)) return 'file-text';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'svg', 'avif', 'heic', 'ico', 'gif'].includes(fmt)) return 'image';
    if (fmt === 'xml') return 'file-code';
    return 'file';
  }

  getFormatColorClass(format?: string): string {
    const fmt = (format || 'file').trim().toLowerCase();
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(fmt)) return 'is-archive';
    if (fmt === 'pdf') return 'is-pdf';
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'is-sheet';
    if (['pptx', 'ppt', 'odp', 'powerpoint'].includes(fmt)) return 'is-presentation';
    if (['docx', 'doc', 'odt', 'rtf', 'txt', 'word'].includes(fmt)) return 'is-doc';
    if (['md', 'markdown'].includes(fmt)) return 'is-markdown';
    if (fmt === 'json') return 'is-json';
    if (fmt === 'html' || fmt === 'htm') return 'is-html';
    if (fmt === 'yaml' || fmt === 'yml') return 'is-yaml';
    if (fmt === 'xml') return 'is-xml';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif', 'heic'].includes(fmt)) return 'is-image';
    return 'is-neutral';
  }

  readonly toast = signal<ConverterToast | null>(null);
  readonly currentBatchJobId = signal<string | null>(null);
  readonly zipDownloadUrl = signal<string | null>(null);
  readonly screenReaderStatus = signal<string>('');
  readonly isMobileSettingsOpen = signal<boolean>(false);

  private pollSub?: Subscription;
  private pollTimeoutId?: any;
  private finishAnimationTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pendingReadyIds = new Set<string>();
  private activeBatchCreateSub?: Subscription;
  private readonly activeFileSubs = new Map<string, Subscription>();
  private readonly cancelledFileIds = new Set<string>();
  private toastTimer?: any;

  constructor() {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo')) {
        this.currentScreen.set(params.get('demo') === 'output' ? 'output' : 'working');
      }
      if (params.get('demo') === 'output') {
        this.files.set([
          {
            fileId: 'out-1',
            originalFileName: 'Quarterly_Financial_Report_2026.docx',
            sanitizedFileName: 'Quarterly_Financial_Report_2026',
            sourceFormat: 'docx',
            targetFormat: 'pdf',
            sizeBytes: 2450000,
            convertedSizeBytes: 2150000,
            status: 'ready',
            progress: 100,
            downloadUrl: '/api/file-converter/jobs/demo/files/out-1',
            structureReport: {
              headingsCount: 14,
              tablesCount: 6,
              columnsCount: 2,
              imagesCount: 8,
              hasLowConfidence: false,
              summary: '14 headings, 6 tables detected'
            }
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'pdf' }));
      } else if (params.get('demo') === 'part5-png') {
        this.currentScreen.set('output');
        this.files.set([
          {
            fileId: 'png-1',
            originalFileName: 'Project_Schematic.pdf',
            sanitizedFileName: 'Project_Schematic',
            sourceFormat: 'pdf',
            targetFormat: 'png',
            sizeBytes: 1850000,
            convertedSizeBytes: 420000,
            status: 'ready',
            progress: 100,
            downloadUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%232563EB" rx="16"/><text x="300" y="200" fill="%23ffffff" font-size="28" font-family="sans-serif" font-weight="bold" text-anchor="middle">Project Schematic Preview</text></svg>'
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'png' }));
      } else if (params.get('demo') === 'part5-modal') {
        this.currentScreen.set('output');
        const modalPngFile: FileJobItem = {
          fileId: 'png-1',
          originalFileName: 'Project_Schematic.png',
          sanitizedFileName: 'Project_Schematic',
          sourceFormat: 'pdf',
          targetFormat: 'png',
          sizeBytes: 1850000,
          convertedSizeBytes: 420000,
          status: 'ready',
          progress: 100,
          downloadUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%232563EB" rx="16"/><text x="300" y="200" fill="%23ffffff" font-size="28" font-family="sans-serif" font-weight="bold" text-anchor="middle">Project Schematic Preview</text></svg>'
        };
        this.files.set([modalPngFile]);
        this.options.update(o => ({ ...o, targetFormat: 'png' }));
        this.previewingFile.set(modalPngFile);
      } else if (params.get('demo') === 'part5-docx') {
        this.currentScreen.set('output');
        this.files.set([
          {
            fileId: 'docx-1',
            originalFileName: 'Employment_Agreement.pdf',
            sanitizedFileName: 'Employment_Agreement',
            sourceFormat: 'pdf',
            targetFormat: 'docx',
            sizeBytes: 1540000,
            convertedSizeBytes: 1420000,
            status: 'ready',
            progress: 100,
            downloadUrl: '/api/file-converter/jobs/demo/files/docx-1'
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'docx' }));
      } else if (params.get('demo') === 'part5-docx-modal') {
        this.currentScreen.set('output');
        const modalDocxFile: FileJobItem = {
          fileId: 'docx-1',
          originalFileName: 'Employment_Agreement.docx',
          sanitizedFileName: 'Employment_Agreement',
          sourceFormat: 'pdf',
          targetFormat: 'docx',
          sizeBytes: 1540000,
          convertedSizeBytes: 1420000,
          status: 'ready',
          progress: 100,
          downloadUrl: '/api/file-converter/jobs/demo/files/docx-1'
        };
        this.files.set([modalDocxFile]);
        this.options.update(o => ({ ...o, targetFormat: 'docx' }));
        this.previewingFile.set(modalDocxFile);
      } else if (params.get('demo') === 'part5-multi') {
        this.currentScreen.set('output');
        this.files.set([
          { fileId: 'm1', originalFileName: 'Financial_Report.pdf', sanitizedFileName: 'Financial_Report', sourceFormat: 'docx', targetFormat: 'pdf', sizeBytes: 2450000, convertedSizeBytes: 2150000, status: 'ready', progress: 100 },
          { fileId: 'm2', originalFileName: 'Employment_Contract.docx', sanitizedFileName: 'Employment_Contract', sourceFormat: 'pdf', targetFormat: 'docx', sizeBytes: 1200000, convertedSizeBytes: 980000, status: 'ready', progress: 100 },
          { fileId: 'm3', originalFileName: 'Meeting_Notes.txt', sanitizedFileName: 'Meeting_Notes', sourceFormat: 'md', targetFormat: 'txt', sizeBytes: 45000, convertedSizeBytes: 42000, status: 'ready', progress: 100 },
          { fileId: 'm4', originalFileName: 'Architecture_Diagram.png', sanitizedFileName: 'Architecture_Diagram', sourceFormat: 'pdf', targetFormat: 'png', sizeBytes: 850000, convertedSizeBytes: 620000, status: 'ready', progress: 100 },
          { fileId: 'm5', originalFileName: 'App_Logo.webp', sanitizedFileName: 'App_Logo', sourceFormat: 'png', targetFormat: 'webp', sizeBytes: 310000, convertedSizeBytes: 145000, status: 'ready', progress: 100 },
          { fileId: 'm6', originalFileName: 'Product_Inventory.xlsx', sanitizedFileName: 'Product_Inventory', sourceFormat: 'csv', targetFormat: 'xlsx', sizeBytes: 420000, convertedSizeBytes: 380000, status: 'ready', progress: 100 },
          { fileId: 'm7', originalFileName: 'Customer_Data.csv', sanitizedFileName: 'Customer_Data', sourceFormat: 'json', targetFormat: 'csv', sizeBytes: 125000, convertedSizeBytes: 89000, status: 'ready', progress: 100 },
          { fileId: 'm8', originalFileName: 'Investor_Deck.pptx', sanitizedFileName: 'Investor_Deck', sourceFormat: 'pdf', targetFormat: 'pptx', sizeBytes: 4800000, convertedSizeBytes: 4200000, status: 'ready', progress: 100 }
        ]);
      } else if (params.get('demo') === 'part5-failed') {
        this.currentScreen.set('output');
        this.files.set([
          {
            fileId: 'empty-pdf-1',
            originalFileName: 'Empty_Document.pdf',
            sanitizedFileName: 'Empty_Document',
            sourceFormat: 'pdf',
            targetFormat: 'xlsx',
            sizeBytes: 42000,
            status: 'failed',
            progress: 0,
            errorMessage: "We couldn't find a table in this file, so there is nothing to put in a spreadsheet."
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'xlsx' }));
      } else if (params.get('demo') === 'beta') {
        this.files.set([
          {
            fileId: 'f1',
            originalFileName: 'Quarterly_Financial_Report_2026.docx',
            sanitizedFileName: 'Quarterly_Financial_Report_2026',
            sourceFormat: 'docx',
            targetFormat: 'md',
            sizeBytes: 2450000,
            status: 'ready',
            progress: 100,
            runtime: 'browser',
            tier: 'beta',
            downloadUrl: '/api/file-converter/jobs/demo/files/f1',
            structureReport: {
              headingsCount: 14,
              tablesCount: 6,
              columnsCount: 2,
              imagesCount: 8,
              hasLowConfidence: false,
              chips: [
                { type: 'headings', label: '14 Headings', count: 14, lowConfidence: false, confidenceLabel: 'Verified' },
                { type: 'tables', label: '6 Tables', count: 6, lowConfidence: false, confidenceLabel: 'Verified' },
                { type: 'columns', label: '2 Columns', count: 2, lowConfidence: false, confidenceLabel: 'Verified' },
                { type: 'images', label: '8 Images', count: 8, lowConfidence: false, confidenceLabel: 'Verified' }
              ],
              summary: 'Structure analyzed.'
            }
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'md' }));
      } else if (params.get('demo') === '1' || params.get('demo') === 'status') {
        this.files.set([
          {
            fileId: 'f1',
            originalFileName: 'Quarterly_Financial_Report_2026.docx',
            sanitizedFileName: 'Quarterly_Financial_Report_2026',
            sourceFormat: 'docx',
            targetFormat: 'md',
            sizeBytes: 2450000,
            status: 'ready',
            progress: 100,
            runtime: 'browser',
            tier: 'beta',
            downloadUrl: '/api/file-converter/jobs/demo/files/f1',
            structureReport: {
              headingsCount: 14,
              tablesCount: 6,
              columnsCount: 2,
              imagesCount: 8,
              hasLowConfidence: false,
              chips: [
                { type: 'headings', label: '14 Headings', count: 14, lowConfidence: false, confidenceLabel: 'Verified' },
                { type: 'tables', label: '6 Tables', count: 6, lowConfidence: false, confidenceLabel: 'Verified' },
                { type: 'columns', label: '2 Columns', count: 2, lowConfidence: false, confidenceLabel: 'Verified' },
                { type: 'images', label: '8 Images', count: 8, lowConfidence: false, confidenceLabel: 'Verified' }
              ],
              summary: 'Structure analyzed.'
            }
          },
          {
            fileId: 'f2',
            originalFileName: 'Global_Supply_Chain_Matrix.xlsx',
            sanitizedFileName: 'Global_Supply_Chain_Matrix',
            sourceFormat: 'xlsx',
            targetFormat: 'pdf',
            sizeBytes: 5120000,
            status: 'queued',
            progress: 0,
            runtime: 'server',
            queue: 'fc.convert.office',
            queueMessage: 'Waiting for a free converter.'
          },
          {
            fileId: 'f3',
            originalFileName: 'Corrupted_Archive_Scan.pdf',
            sanitizedFileName: 'Corrupted_Archive_Scan',
            sourceFormat: 'pdf',
            targetFormat: 'docx',
            sizeBytes: 1240000,
            status: 'failed',
            progress: 0,
            errorCode: 'UNSUPPORTED_PAIR',
            errorMessage: 'Conversion from this format to the chosen target is not supported.'
          },
          {
            fileId: 'f4',
            originalFileName: 'Enterprise_Architecture_Overview.pptx',
            sanitizedFileName: 'Enterprise_Architecture_Overview',
            sourceFormat: 'pptx',
            targetFormat: 'txt',
            sizeBytes: 3820000,
            status: 'failed',
            progress: 0,
            errorCode: 'TIMEOUT',
            errorMessage: 'Conversion took longer than the time limit. Retrying...'
          }
        ]);
        if (params.get('demo') === 'beta') {
          this.options.update(o => ({ ...o, targetFormat: 'md' }));
        }
      } else if (params.get('demo') === 'phase8-zip') {
        this.currentScreen.set('output');
        this.files.set([
          {
            fileId: 'pdf-zip-1',
            originalFileName: 'sample.pdf',
            sanitizedFileName: 'sample.zip',
            sourceFormat: 'pdf',
            targetFormat: 'jpg',
            sizeBytes: 4284,
            convertedSizeBytes: 120032,
            status: 'ready',
            progress: 100,
            downloadUrl: '/api/file-converter/jobs/demo/files/pdf-zip-1'
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'jpg' }));
      } else if (params.get('demo') === 'phase8-scanned') {
        this.currentScreen.set('output');
        this.files.set([
          {
            fileId: 'scanned-pdf-1',
            originalFileName: 'scanned_sample.pdf',
            sanitizedFileName: 'scanned_sample.rtf',
            sourceFormat: 'pdf',
            targetFormat: 'rtf',
            sizeBytes: 6715,
            convertedSizeBytes: 0,
            status: 'failed',
            progress: 0,
            errorCode: 'NO_SELECTABLE_TEXT',
            errorMessage: "This file has no selectable text, so this format can't be produced."
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'rtf' }));
      } else if (params.get('demo') === 'pdf') {
        this.files.set([
          {
            fileId: 'pdf-1',
            originalFileName: 'Quarterly_Financial_Report_2026.pdf',
            sanitizedFileName: 'Quarterly_Financial_Report_2026',
            sourceFormat: 'pdf',
            targetFormat: 'docx',
            sizeBytes: 2450000,
            status: 'ready',
            progress: 100,
            structureReport: {
              headingsCount: 14,
              tablesCount: 6,
              columnsCount: 2,
              imagesCount: 4,
              hasLowConfidence: false,
              summary: '14 headings, 6 tables detected'
            }
          },
          {
            fileId: 'pdf-2',
            originalFileName: 'Audit_Summary_Q4.pdf',
            sanitizedFileName: 'Audit_Summary_Q4',
            sourceFormat: 'pdf',
            targetFormat: 'docx',
            sizeBytes: 1820000,
            status: 'ready',
            progress: 100,
            structureReport: {
              headingsCount: 8,
              tablesCount: 2,
              columnsCount: 1,
              imagesCount: 0,
              hasLowConfidence: false,
              summary: '8 headings, 2 tables detected'
            }
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'docx', pageRange: '1-5' }));
      } else if (params.get('demo') === 'image') {
        this.files.set([
          {
            fileId: 'img-1',
            originalFileName: 'Company_Hero_Banner.png',
            sanitizedFileName: 'Company_Hero_Banner',
            sourceFormat: 'png',
            targetFormat: 'webp',
            sizeBytes: 3450000,
            status: 'ready',
            progress: 100
          },
          {
            fileId: 'img-2',
            originalFileName: 'Executive_Profile_Photo.jpg',
            sanitizedFileName: 'Executive_Profile_Photo',
            sourceFormat: 'jpg',
            targetFormat: 'webp',
            sizeBytes: 1250000,
            status: 'ready',
            progress: 100
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'webp', quality: 85 }));
      } else if (params.get('demo') === 'mixed') {
        this.files.set([
          {
            fileId: 'mix-1',
            originalFileName: 'Enterprise_Architecture_Overview.pptx',
            sanitizedFileName: 'Enterprise_Architecture_Overview',
            sourceFormat: 'pptx',
            targetFormat: 'pdf',
            sizeBytes: 4200000,
            status: 'ready',
            progress: 100
          },
          {
            fileId: 'mix-2',
            originalFileName: 'Global_Supply_Chain_Matrix.xlsx',
            sanitizedFileName: 'Global_Supply_Chain_Matrix',
            sourceFormat: 'xlsx',
            targetFormat: 'pdf',
            sizeBytes: 2800000,
            status: 'ready',
            progress: 100,
            structureReport: {
              headingsCount: 4,
              tablesCount: 3,
              columnsCount: 8,
              imagesCount: 0,
              hasLowConfidence: false,
              summary: '3 tables detected'
            }
          },
          {
            fileId: 'mix-3',
            originalFileName: 'Technical_Documentation_v2.docx',
            sanitizedFileName: 'Technical_Documentation_v2',
            sourceFormat: 'docx',
            targetFormat: 'pdf',
            sizeBytes: 1450000,
            status: 'ready',
            progress: 100,
            structureReport: {
              headingsCount: 12,
              tablesCount: 1,
              columnsCount: 1,
              imagesCount: 3,
              hasLowConfidence: true,
              summary: '1 table, review required'
            }
          }
        ]);
        this.options.update(o => ({ ...o, targetFormat: 'pdf' }));
      }
    }
  }

  ngOnInit(): void {
    this.api.getCapabilities().subscribe({
      next: caps => {
        if (caps && caps.length > 0) {
          this.capabilities.set(caps);
          this.ensureValidTargetFormat();
        }
      },
      error: () => {}
    });

    this.api.getPlatformStatus?.().subscribe({
      next: status => {
        if (status) {
          this.platformStatus.set(status);
        }
      },
      error: () => {}
    });

    if (typeof window !== 'undefined') {
      try {
        if (window.sessionStorage?.getItem('acklet_fc_platform_consent') === '1') {
          this.hasPlatformConsent.set(true);
        }
      } catch {}
    }

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.isReducedMotion.set(mediaQuery.matches);
      mediaQuery.addEventListener?.('change', (e) => {
        this.isReducedMotion.set(e.matches);
      });
    }

    this.startPopularCycle();
  }

  readonly pageRangeError = computed<string | null>(() => {
    const range = this.options().pageRange;
    if (!range || !range.trim()) return null;
    const res = this.api.validatePageRange(range);
    return res.valid ? null : (res.error ?? 'Invalid page range');
  });

  ngOnDestroy(): void {
    this.stopPopularCycle();
    this.pollSub?.unsubscribe();
    this.activeBatchCreateSub?.unsubscribe();
    this.cancelAllActiveFileSubscriptions();
    if (this.pollTimeoutId) {
      clearTimeout(this.pollTimeoutId);
      this.pollTimeoutId = undefined;
    }
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    if (this.closeMenuTimer) {
      clearTimeout(this.closeMenuTimer);
    }
    if (this.downloadMenuCloseTimer) {
      clearTimeout(this.downloadMenuCloseTimer);
    }
    if (this.previewSaveMenuCloseTimer) {
      clearTimeout(this.previewSaveMenuCloseTimer);
    }
    if (this.previewOpenInCloseTimer) {
      clearTimeout(this.previewOpenInCloseTimer);
    }
    if (this.closePreviewTimer) {
      clearTimeout(this.closePreviewTimer);
    }
    if (this.closeFailurePopupTimer) {
      clearTimeout(this.closeFailurePopupTimer);
    }
    this.navbarOpenIn.clear();
    this.revokePdfBlobUrl();
  }

  toggleMenuFromChevron(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.isMenuOpen()) {
      this.closeMenu();
    } else {
      this.openMenu();
    }
  }

  openMenu(): void {
    if (this.closeMenuTimer) clearTimeout(this.closeMenuTimer);
    this.isMenuClosing.set(false);
    this.isMenuOpen.set(true);
  }

  closeMenu(immediate = false): void {
    if (!this.isMenuOpen() && !this.isMenuClosing()) return;
    if (immediate) {
      if (this.closeMenuTimer) clearTimeout(this.closeMenuTimer);
      this.isMenuClosing.set(false);
      this.isMenuOpen.set(false);
      return;
    }
    this.isMenuOpen.set(false);
    this.isMenuClosing.set(true);
    if (this.closeMenuTimer) clearTimeout(this.closeMenuTimer);
    this.closeMenuTimer = setTimeout(() => {
      this.isMenuClosing.set(false);
      this.closeMenuTimer = null;
    }, this.isReducedMotion() ? 80 : 240);
  }

  onSourceClick(src: typeof this.availableSources[0], event: MouseEvent): void {
    event.stopPropagation();
    if (!src.isConfigured) {
      event.preventDefault();
      return;
    }
    if (src.id === 'device') {
      this.closeMenu(true);
      this.openSelectFiles();
    }
  }

  onPointerEnter(event: MouseEvent): void {}
  onPointerLeave(): void {}
  onFocusIn(): void {}

  onFocusOut(event: FocusEvent): void {
    const related = event.relatedTarget as HTMLElement | null;
    if (related && this.interactiveArea?.nativeElement.contains(related)) {
      return;
    }
    this.closeMenu();
  }

  onEscape(event: Event): void {
    event.stopPropagation();
    this.closeMenu(true);
    this.selectBtn?.nativeElement.focus();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event?: MouseEvent): void {
    if (this.isMenuOpen()) {
      const target = event?.target as HTMLElement | null;
      const interactiveEl = this.interactiveArea?.nativeElement;
      if (!target || !interactiveEl || !interactiveEl.contains(target)) {
        this.closeMenu();
      }
    }

    if (this.isDownloadSaveDropdownOpen()) {
      const target = event?.target as HTMLElement | null;
      if (typeof document !== 'undefined') {
        const anchor = document.querySelector('.output-download-anchor-wrapper:not(.preview-download-anchor-wrapper)');
        if (!anchor || !anchor.contains(target)) {
          this.closeDownloadSaveDropdown();
        }
      }
    }

    if (this.isPreviewSaveDropdownOpen()) {
      const target = event?.target as HTMLElement | null;
      if (typeof document !== 'undefined') {
        const anchor = document.querySelector('.preview-download-anchor-wrapper');
        if (!anchor || !anchor.contains(target)) {
          this.closePreviewSaveDropdown();
        }
      }
    }

    if (this.isPreviewOpenInOpen()) {
      const target = event?.target as HTMLElement | null;
      if (typeof document !== 'undefined') {
        const anchor = document.querySelector('.preview-openin-wrapper');
        if (!anchor || !anchor.contains(target)) {
          this.closePreviewOpenIn();
        }
      }
    }
  }

  onMenuKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.onEscape(event);
      return;
    }
    const buttons = Array.from(
      (this.sourceMenu?.nativeElement as HTMLElement)?.querySelectorAll<HTMLButtonElement>('.menu-item-btn') || []
    );
    if (buttons.length === 0) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex < buttons.length - 1 ? currentIndex + 1 : 0;
      buttons[nextIndex]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex = currentIndex > 0 ? currentIndex - 1 : buttons.length - 1;
      buttons[prevIndex]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  }

  startPopularCycle(): void {
    this.stopPopularCycle();
    this.popularTimer = setInterval(() => {
      if (this.isPopularPaused() || this.isReducedMotion()) return;
      const groups = this.popularGroups();
      if (!groups || groups.length === 0) return;
      const prev = this.currentGroupIndex();
      const next = (prev + 1) % groups.length;
      this.previousGroupIndex.set(prev);
      this.currentGroupIndex.set(next);

      if (this.popularAnimTimer) clearTimeout(this.popularAnimTimer);
      this.popularAnimTimer = setTimeout(() => {
        this.previousGroupIndex.set(null);
      }, 1000);
    }, 3000);
  }

  stopPopularCycle(): void {
    if (this.popularTimer) {
      clearInterval(this.popularTimer);
      this.popularTimer = null;
    }
    if (this.popularAnimTimer) {
      clearTimeout(this.popularAnimTimer);
      this.popularAnimTimer = null;
    }
  }

  onPopularMouseEnter(): void { this.isPopularPaused.set(true); }
  onPopularMouseLeave(): void { this.isPopularPaused.set(false); }
  onPopularFocusIn(): void { this.isPopularPaused.set(true); }
  onPopularFocusOut(): void { this.isPopularPaused.set(false); }

  onSelectPopularPair(pair: { source: string; target: string; label: string }): void {
    this.options.update(opt => ({ ...opt, targetFormat: pair.target }));
    this.activePickerAccept.set('.' + pair.source.toLowerCase());
    this.openFilePicker();
  }

  openSelectFiles(): void {
    this.activePickerAccept.set(this.allSupportedAcceptTypes());
    this.openFilePicker();
  }

  openFilePicker(): void {
    if (!this.activePickerAccept()) {
      this.activePickerAccept.set(this.allSupportedAcceptTypes());
    }
    this.emptyFilePicker?.nativeElement.click();
  }

  openEmptyPicker(): void {
    this.openSelectFiles();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer?.types.includes('Files')) {
      this.isDragOver.set(true);
    }
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.onFilesDropped(Array.from(event.dataTransfer.files));
    }
  }

  showToast(type: 'success' | 'error' | 'warning' | 'info', message: string, durationMs: number = 3200): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toast.set({ type, message, isLeaving: false });
    this.toastTimer = setTimeout(() => {
      this.toast.update(t => t ? { ...t, isLeaving: true } : null);
      this.toastTimer = setTimeout(() => {
        this.toast.set(null);
      }, 250);
    }, durationMs);
  }

  onEmptyPickerChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.onFilesDropped(Array.from(input.files));
      input.value = '';
    }
    this.activePickerAccept.set(this.allSupportedAcceptTypes());
  }

  onFilesDropped(incomingFiles: File[]): void {
    const current = this.files();
    const remainingSlots = this.config.maxBatchFiles - current.length;

    if (remainingSlots <= 0) {
      this.showToast('warning', `Batch limit reached. Up to ${this.config.maxBatchFiles} files permitted per batch.`);
      return;
    }

    const accepted: FileJobItem[] = [];
    const rejectedErrors: string[] = [];

    for (const file of incomingFiles) {
      if (accepted.length >= remainingSlots) {
        rejectedErrors.push(`Limit of ${this.config.maxBatchFiles} files reached.`);
        break;
      }

      const fileId = Math.random().toString(36).substring(2, 10);
      const isFolder = (file as any).isDirectory || (file.size === 0 && !file.type && !file.name.includes('.'));

      if (isFolder) {
        const item: FileJobItem = {
          fileId,
          originalFileName: file.name,
          sanitizedFileName: file.name,
          sourceFormat: 'folder',
          targetFormat: this.options().targetFormat,
          sizeBytes: file.size,
          status: 'failed',
          progress: 0,
          nativeFile: file,
          isExpanded: false,
          errorMessage: 'Folders are not supported yet. Add the files inside.'
        };
        accepted.push(item);
        continue;
      }

      if (file.size > this.config.maxFileSizeBytes) {
        const ext = file.name.includes('.') ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase() : '';
        const item: FileJobItem = {
          fileId,
          originalFileName: file.name,
          sanitizedFileName: file.name,
          sourceFormat: ext || 'file',
          targetFormat: this.options().targetFormat,
          sizeBytes: file.size,
          status: 'failed',
          progress: 0,
          nativeFile: file,
          isExpanded: false,
          errorMessage: `File exceeds 50 MB limit (${this.api.formatBytes(file.size)}).`
        };
        accepted.push(item);
        continue;
      }

      const ext = file.name.includes('.') ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase() : '';
      const allowedExts = this.allTestedInputExtensions();
      const isSupportedExt = allowedExts.includes(ext);
      const caps = this.capabilities();
      const hasTestedTarget = !caps || caps.length === 0
        ? isSupportedExt
        : caps.some(c => c.inputType.toLowerCase() === ext && (c.status === 'tested' || c.status === 'stable'));

      if (!isSupportedExt || !hasTestedTarget) {
        const item: FileJobItem = {
          fileId,
          originalFileName: file.name,
          sanitizedFileName: file.name,
          sourceFormat: ext || 'unknown',
          targetFormat: this.options().targetFormat,
          sizeBytes: file.size,
          status: 'failed',
          progress: 0,
          nativeFile: file,
          isExpanded: false,
          errorCode: 'NOT_OFFERED',
          errorMessage: "We can't convert this format yet."
        };
        accepted.push(item);
        continue;
      }

      const fileTargets = caps.filter(c => c.inputType.toLowerCase() === ext && (c.status === 'tested' || c.status === 'stable')).map(c => c.outputType.toLowerCase());
      const availableTargets = fileTargets.length > 0 ? Array.from(new Set(fileTargets)) : (FALLBACK_TESTED_TARGETS[ext] || []);
      const rec = computeRecommendedTarget([ext], availableTargets, caps) || (availableTargets.length > 0 ? availableTargets[0] : this.options().targetFormat);
      const initialTarget = (rec && rec !== ext) ? rec : this.options().targetFormat;

      const item: FileJobItem = {
        fileId,
        originalFileName: file.name,
        sanitizedFileName: file.name,
        sourceFormat: ext,
        targetFormat: initialTarget,
        sizeBytes: file.size,
        status: 'queued',
        progress: 0,
        nativeFile: file,
        isExpanded: true
      };

      accepted.push(item);

      // Background structure analysis
      this.api.analyzeDocument(file).subscribe({
        next: report => {
          this.files.update(list => list.map(f => f.fileId === fileId ? { ...f, structureReport: report } : f));
        }
      });
    }

    if (rejectedErrors.length > 0) {
      this.showToast('error', rejectedErrors[0]);
    }

    if (accepted.length > 0) {
      this.files.update(list => [...list, ...accepted]);
      this.screenReaderStatus.set(`${accepted.length} files added. Total: ${this.files().length} files.`);
      this.ensureValidTargetFormat();
      if (this.currentScreen() === 'home') {
        this.currentScreen.set('working');
      }
    }
  }

  private cancelAllActiveFileSubscriptions(): void {
    for (const sub of this.activeFileSubs.values()) {
      sub.unsubscribe();
    }
    this.activeFileSubs.clear();
  }

  private cancelActivePolling(): void {
    this.pollSub?.unsubscribe();
    this.pollSub = undefined;
    if (this.pollTimeoutId) {
      clearTimeout(this.pollTimeoutId);
      this.pollTimeoutId = undefined;
    }
  }

  removeFile(fileId: string): void {
    const existing = this.files().find(f => f.fileId === fileId);
    const wasConverting = existing?.status === 'converting';

    const activeSub = this.activeFileSubs.get(fileId);
    if (activeSub) {
      activeSub.unsubscribe();
      this.activeFileSubs.delete(fileId);
    }

    if (wasConverting) {
      this.cancelledFileIds.add(fileId);
    }
    this.pendingReadyIds.delete(fileId);

    this.files.update(list => list.filter(f => f.fileId !== fileId));
    this.failurePopupFiles.update(list => list.filter(f => f.fileId !== fileId));

    const remaining = this.files();
    const hasConvertingLeft = remaining.some(f => f.status === 'converting');

    if (wasConverting && existing) {
      const targetBatchId = existing.batchJobId || this.currentBatchJobId();
      if (targetBatchId) {
        if (!hasConvertingLeft) {
          this.api.deleteBatchJob?.(targetBatchId)?.subscribe?.({ error: () => {} });
        } else {
          const remoteFileId = existing.outputFileId || existing.fileId;
          this.api.cancelBatchFile?.(targetBatchId, remoteFileId)?.subscribe?.({ error: () => {} });
        }
      }
      if (!hasConvertingLeft) {
        this.activeBatchCreateSub?.unsubscribe();
        this.activeBatchCreateSub = undefined;
        this.cancelActivePolling();
        this.isConverting.set(false);
        this.currentBatchJobId.set(null);
      }
    }

    if (this.selectedOutputFileId() === fileId) {
      this.selectedOutputFileId.set(null);
    }
    if (this.previewingFile()?.fileId === fileId) {
      this.closePreview();
    }

    this.screenReaderStatus.set(wasConverting ? 'Conversion stopped and file removed.' : 'File removed.');
    this.ensureValidTargetFormat();
    if (remaining.length === 0) {
      this.isConverting.set(false);
      this.currentScreen.set('home');
    } else if (wasConverting && !hasConvertingLeft && remaining.every(f => f.status === 'ready')) {
      this.currentScreen.set('output');
    }
  }

  clearAll(): void {
    const batchIdToDelete = this.isConverting() ? this.currentBatchJobId() : null;
    this.cancelActivePolling();
    this.activeBatchCreateSub?.unsubscribe();
    this.activeBatchCreateSub = undefined;
    this.cancelAllActiveFileSubscriptions();
    this.cancelledFileIds.clear();
    this.pendingReadyIds.clear();
    if (this.finishAnimationTimer) {
      clearTimeout(this.finishAnimationTimer);
      this.finishAnimationTimer = null;
    }
    if (batchIdToDelete) {
      this.api.deleteBatchJob?.(batchIdToDelete)?.subscribe?.({ error: () => {} });
    }
    this.files.set([]);
    this.selectedOutputFileId.set(null);
    this.previewingFile.set(null);
    this.failurePopupFiles.set([]);
    this.isClosingFailurePopup.set(false);
    this.pendingConsentAction.set(null);
    this.isConverting.set(false);
    this.currentBatchJobId.set(null);
    this.zipDownloadUrl.set(null);
    this.screenReaderStatus.set('All files cleared.');
    this.currentScreen.set('home');
  }

  retryFile(fileId: string): void {
    if (this.isConverting()) return;
    this.closeFailurePopup(true);
    this.files.update(list => list.map(f => f.fileId === fileId ? { ...f, status: 'queued', progress: 0, errorCode: undefined, errorMessage: undefined } : f));
    this.convertSingle(fileId);
  }

  selectAll(): void {
    this.showToast('info', `All ${this.files().length} files selected.`);
  }

  removeFailed(): void {
    const failedCount = this.files().filter(f => f.status === 'failed').length;
    if (failedCount > 0) {
      this.files.update(list => list.filter(f => f.status !== 'failed'));
      this.showToast('info', `Removed ${failedCount} failed ${failedCount === 1 ? 'file' : 'files'}.`);
      this.ensureValidTargetFormat();
    }
  }

  convertSingle(fileId: string): void {
    const item = this.files().find(f => f.fileId === fileId);
    if (!item || this.isConverting()) return;

    this.cancelledFileIds.delete(fileId);
    this.pendingReadyIds.clear();
    if (this.finishAnimationTimer) {
      clearTimeout(this.finishAnimationTimer);
      this.finishAnimationTimer = null;
    }
    this.files.update(list => list.map(f => f.fileId === fileId ? { ...f, status: 'converting', progress: 1 } : f));
    const targetFormat = item.customOptions?.targetFormat || this.options().targetFormat;

    if (item.nativeFile && this.browserConverter.isBrowserPair(item.sourceFormat, targetFormat)) {
      const browserSub = this.browserConverter.convertInBrowser(item.nativeFile, targetFormat, { ...this.options(), ...item.customOptions }).subscribe({
        next: prog => {
          if (this.cancelledFileIds.has(fileId) || !this.files().some(f => f.fileId === fileId)) {
            return;
          }
          this.files.update(list => list.map(f => {
            if (f.fileId === fileId) {
              if (prog.status === 'ready' && prog.result) {
                return {
                  ...f,
                  status: 'ready',
                  progress: 100,
                  downloadUrl: prog.result.downloadUrl,
                  convertedSizeBytes: prog.result.sizeBytes
                };
              }
              if (prog.status === 'failed') {
                return {
                  ...f,
                  status: 'failed',
                  progress: 0,
                  errorCode: prog.errorCode,
                  errorMessage: prog.errorMessage
                };
              }
              return { ...f, status: prog.status, progress: prog.progress };
            }
            return f;
          }));
          if (prog.status === 'ready') {
            this.activeFileSubs.delete(fileId);
            this.currentScreen.set('output');
          } else if (prog.status === 'failed') {
            this.activeFileSubs.delete(fileId);
            const failed = this.files().find(f => f.fileId === fileId);
            if (failed) {
              this.openFailurePopup([failed]);
            }
          }
        },
        complete: () => {
          this.activeFileSubs.delete(fileId);
        }
      });
      this.activeFileSubs.set(fileId, browserSub);
    } else if (item.nativeFile) {
      this.isConverting.set(true);
      const opts = { ...this.options(), ...item.customOptions, targetFormat };
      const createSub = this.api.createBatchJob([item.nativeFile], opts).subscribe({
        next: batchJob => {
          this.activeFileSubs.delete(fileId);
          if (this.cancelledFileIds.has(fileId) || !this.files().some(f => f.fileId === fileId)) {
            this.isConverting.set(false);
            this.api.deleteBatchJob?.(batchJob.jobId)?.subscribe?.({ error: () => {} });
            return;
          }
          const remoteFileId = batchJob.files?.[0]?.fileId;
          this.files.update(list => list.map(f => f.fileId === fileId
            ? { ...f, batchJobId: batchJob.jobId, outputFileId: remoteFileId || f.outputFileId }
            : f));
          this.currentBatchJobId.set(batchJob.jobId);
          if (batchJob.zipDownloadUrl) {
            this.zipDownloadUrl.set(batchJob.zipDownloadUrl);
          }
          this.pollServerBatchJob(batchJob.jobId);
        },
        error: err => {
          this.activeFileSubs.delete(fileId);
          this.isConverting.set(false);
          if (this.cancelledFileIds.has(fileId) || !this.files().some(f => f.fileId === fileId)) {
            return;
          }
          const isUnsupported = err.status === 422 || err.error?.code === 'UNSUPPORTED_PAIR';
          const errorCode = isUnsupported ? 'UNSUPPORTED_PAIR' : (err.error?.code || 'TEMPORARY_FAILURE');
          const msg = this.resolveHttpFailureMessage(err, isUnsupported);
          this.files.update(list => list.map(f => {
            if (f.fileId === fileId) {
              return {
                ...f,
                status: 'failed',
                progress: 0,
                errorCode: errorCode,
                errorMessage: msg
              };
            }
            return f;
          }));
          const failed = this.files().find(f => f.fileId === fileId);
          if (failed) {
            this.openFailurePopup([failed]);
          }
        }
      });
      this.activeFileSubs.set(fileId, createSub);
    } else {
      setTimeout(() => {
        this.files.update(list => list.map(f => f.fileId === fileId ? { ...f, status: 'ready', progress: 100 } : f));
        this.currentScreen.set('output');
      }, 700);
    }
  }

  onChangeFormat(fileId?: string): void {
    if (typeof document !== 'undefined') {
      const el = document.getElementById('section-convert-each-file');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  onOpenCustomize(fileId: string): void {
    this.customizingFileId.set(fileId);
  }

  onCloseCustomize(): void {
    this.customizingFileId.set(null);
  }

  onSaveFileOptions(event: { fileId: string; options: Partial<ConversionOptions> }): void {
    this.files.update(list => list.map(f => {
      if (f.fileId === event.fileId) {
        return {
          ...f,
          customOptions: {
            ...(f.customOptions || {}),
            ...event.options
          }
        };
      }
      return f;
    }));
  }

  onResetFileOptions(fileId: string): void {
    this.files.update(list => list.map(f => {
      if (f.fileId === fileId) {
        return {
          ...f,
          customOptions: undefined
        };
      }
      return f;
    }));
  }

  onFileTargetChange(event: { fileId: string; targetFormat: string }): void {
    const tgt = event.targetFormat.toLowerCase();
    if (this.files().length === 1) {
      this.options.update(o => ({ ...o, targetFormat: tgt }));
    }
    this.files.update(list => list.map(f => {
      if (f.fileId === event.fileId) {
        let custom = f.customOptions;
        if (custom) {
          const updated: Partial<ConversionOptions> = { ...custom, targetFormat: tgt };
          if (!['jpg', 'jpeg', 'webp'].includes(tgt)) delete updated.quality;
          if (!['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'].includes(tgt)) {
            delete updated.resizeMode;
            delete updated.resizeDimension;
            delete updated.resizeWidth;
            delete updated.resizeHeight;
            delete updated.dpi;
          }
          if (!['docx', 'doc', 'odt', 'rtf'].includes(tgt)) delete updated.fidelity;
          custom = Object.keys(updated).length > 0 ? updated : undefined;
        }
        return {
          ...f,
          targetFormat: tgt,
          customOptions: custom,
          status: f.status === 'failed' && f.errorCode === 'UNSUPPORTED_PAIR' ? 'queued' : f.status,
          errorCode: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorCode,
          errorMessage: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorMessage
        };
      }
      return f;
    }));
  }

  onApplyTargetToAll(event: { sourceFormat: string; targetFormat: string }): void {
    const src = event.sourceFormat.toLowerCase();
    const tgt = event.targetFormat.toLowerCase();
    this.files.update(list => list.map(f => {
      if ((f.sourceFormat || '').toLowerCase() === src || src === '') {
        return {
          ...f,
          targetFormat: tgt,
          status: f.status === 'failed' && f.errorCode === 'UNSUPPORTED_PAIR' ? 'queued' : f.status,
          errorCode: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorCode,
          errorMessage: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorMessage
        };
      }
      return f;
    }));
  }

  private ensureValidTargetFormat(): void {
    const list = this.files();
    if (list.length === 0) return;
    const exts = list.map(f => f.sourceFormat.toLowerCase());
    const commonTargets = computeCommonTestedTargets(exts, this.capabilities());
    if (commonTargets.length === 0) return;

    const currentTarget = this.options().targetFormat?.toLowerCase();
    if (!commonTargets.includes(currentTarget)) {
      // Pick best recommended target
      const best = computeRecommendedTarget(exts, commonTargets, this.capabilities()) || commonTargets[0];
      this.options.update(opt => ({ ...opt, targetFormat: best }));
    }
  }

  onOptionsChange(newOptions: ConversionOptions): void {
    const oldTarget = this.options().targetFormat;
    this.options.set(newOptions);
    if (newOptions.targetFormat !== oldTarget) {
      this.files.update(list => list.map(f => {
        if (f.status === 'failed' && f.errorCode === 'UNSUPPORTED_PAIR') {
          return {
            ...f,
            status: 'queued',
            progress: 0,
            errorCode: undefined,
            errorMessage: undefined
          };
        }
        return f;
      }));
    }
  }

  startBatchConversion(): void {
    if (this.isConverting()) return;
    if (this.files().length === 0) return;

    this.pollSub?.unsubscribe();
    if (this.pollTimeoutId) {
      clearTimeout(this.pollTimeoutId);
      this.pollTimeoutId = undefined;
    }
    if (this.finishAnimationTimer) {
      clearTimeout(this.finishAnimationTimer);
      this.finishAnimationTimer = null;
    }
    this.pendingReadyIds.clear();
    this.isConverting.set(true);

    const targetFormat = this.options().targetFormat.toLowerCase();
    const pending = this.files().filter(f => f.status === 'queued' || f.status === 'failed');

    const isImageOutputFromDoc = pending.some(f => {
      const src = (f.sourceFormat || '').toLowerCase();
      const tgt = (f.customOptions?.targetFormat || f.targetFormat || targetFormat).toLowerCase();
      return (src === 'pdf' || src === 'docx' || src === 'pptx') && ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'avif', 'tiff'].includes(tgt);
    });
    if (pending.length > 3 || isImageOutputFromDoc) {
      if (this.options().deliveryMode !== 'zip') {
        this.options.update(o => ({ ...o, deliveryMode: 'zip' }));
      }
    }

    const browserItems: FileJobItem[] = [];
    const serverItems: FileJobItem[] = [];

    for (const item of pending) {
      const itemTarget = item.customOptions?.targetFormat || item.targetFormat || targetFormat;
      if (item.nativeFile && this.browserConverter.isBrowserPair(item.sourceFormat, itemTarget)) {
        browserItems.push(item);
      } else {
        serverItems.push(item);
      }
    }

    if (browserItems.length === 0 && serverItems.length === 0) {
      this.files.update(list => list.map(f => ({ ...f, status: 'ready', progress: 100 })));
      this.isConverting.set(false);
      this.currentScreen.set('output');
      return;
    }

    this.screenReaderStatus.set('Conversion started.');

    // 1. Browser-runtime items
    for (const bItem of browserItems) {
      if (!bItem.nativeFile) continue;
      this.cancelledFileIds.delete(bItem.fileId);
      this.files.update(list => list.map(f => f.fileId === bItem.fileId ? { ...f, status: 'converting', progress: 15 } : f));
      const itemTarget = bItem.customOptions?.targetFormat || bItem.targetFormat || targetFormat;
      const bSub = this.browserConverter.convertInBrowser(bItem.nativeFile, itemTarget, { ...this.options(), ...bItem.customOptions }).subscribe({
        next: prog => {
          if (this.cancelledFileIds.has(bItem.fileId) || !this.files().some(f => f.fileId === bItem.fileId)) {
            return;
          }
          if (prog.status === 'ready' && prog.result) {
            this.pendingReadyIds.add(bItem.fileId);
          }
          this.files.update(list => list.map(f => {
            if (f.fileId === bItem.fileId) {
              if (prog.status === 'ready' && prog.result) {
                return {
                  ...f,
                  status: 'converting',
                  progress: 100,
                  downloadUrl: prog.result.downloadUrl,
                  convertedSizeBytes: prog.result.sizeBytes,
                  runtime: 'browser',
                  tier: prog.result.tier
                };
              }
              if (prog.status === 'failed') {
                this.pendingReadyIds.delete(bItem.fileId);
                return {
                  ...f,
                  status: 'failed',
                  progress: 0,
                  errorCode: prog.errorCode,
                  errorMessage: prog.errorMessage
                };
              }
              return {
                ...f,
                status: prog.status,
                progress: prog.progress
              };
            }
            return f;
          }));

          if (prog.status === 'ready' || prog.status === 'failed') {
            this.activeFileSubs.delete(bItem.fileId);
          }
          if (serverItems.length === 0 && this.files().length > 0 && this.files().every(f => f.status === 'ready' || f.status === 'failed' || this.pendingReadyIds.has(f.fileId))) {
            this.finalizeWithSmoothProgress(false);
          }
        },
        complete: () => {
          this.activeFileSubs.delete(bItem.fileId);
        }
      });
      this.activeFileSubs.set(bItem.fileId, bSub);
    }

    // 2. Server-runtime items
    if (serverItems.length > 0) {
      const uploadFiles = serverItems.map(f => f.nativeFile).filter((f): f is File => Boolean(f));
      if (uploadFiles.length === 0) {
        if (browserItems.length === 0) {
          setTimeout(() => {
            this.files.update(list => list.map(f => ({ ...f, status: 'ready', progress: 100 })));
            this.isConverting.set(false);
            this.currentScreen.set('output');
          }, 800);
        }
        return;
      }

      serverItems.forEach(s => this.cancelledFileIds.delete(s.fileId));
      this.files.update(list => list.map(f => {
        if (serverItems.some(s => s.fileId === f.fileId)) {
          return { ...f, status: 'converting', progress: 1 };
        }
        return f;
      }));

      const effectiveBatchOptions: ConversionOptions = {
        ...this.options(),
        targetFormat: serverItems.length === 1 && serverItems[0].targetFormat
          ? serverItems[0].targetFormat
          : this.options().targetFormat
      };

      this.activeBatchCreateSub?.unsubscribe();
      this.activeBatchCreateSub = this.api.createBatchJob(uploadFiles, effectiveBatchOptions).subscribe({
        next: batchJob => {
          const currentFiles = this.files();
          const activeRemaining = currentFiles.filter(f => serverItems.some(s => s.fileId === f.fileId));
          if (activeRemaining.length === 0) {
            this.api.deleteBatchJob?.(batchJob.jobId)?.subscribe?.({ error: () => {} });
            if (!currentFiles.some(f => f.status === 'converting')) {
              this.isConverting.set(false);
            }
            return;
          }

          // Cancel any item removed while POST /jobs was in flight
          for (const remote of batchJob.files || []) {
            const stillPresent = activeRemaining.some(f => f.originalFileName === remote.originalFileName);
            if (!stillPresent) {
              this.api.cancelBatchFile?.(batchJob.jobId, remote.fileId)?.subscribe?.({ error: () => {} });
            }
          }

          this.files.update(list => list.map(f => {
            const remote = (batchJob.files || []).find(rf => rf.originalFileName === f.originalFileName);
            if (serverItems.some(s => s.fileId === f.fileId)) {
              return { ...f, batchJobId: batchJob.jobId, outputFileId: remote?.fileId || f.outputFileId };
            }
            return f;
          }));

          this.currentBatchJobId.set(batchJob.jobId);
          if (batchJob.zipDownloadUrl) {
            this.zipDownloadUrl.set(batchJob.zipDownloadUrl);
          }
          this.pollServerBatchJob(batchJob.jobId);
        },
        error: err => {
          this.isConverting.set(false);
          const isUnsupported = err.status === 422 || err.error?.code === 'UNSUPPORTED_PAIR';
          const errorCode = isUnsupported ? 'UNSUPPORTED_PAIR' : (err.error?.code || 'TEMPORARY_FAILURE');
          const msg = this.resolveHttpFailureMessage(err, isUnsupported);
          this.files.update(list => list.map(f => {
            if (serverItems.some(s => s.fileId === f.fileId)) {
              return {
                ...f,
                status: 'failed',
                progress: 0,
                errorCode: errorCode,
                errorMessage: msg
              };
            }
            return f;
          }));
          const failedList = this.files().filter(f => serverItems.some(s => s.fileId === f.fileId) && f.status === 'failed');
          if (failedList.length > 0) {
            this.openFailurePopup(failedList);
          }
        }
      });
    }
  }

  private pollServerBatchJob(jobId: string): void {
    let attempts = 0;
    let latestVersion = 0;

    const stopPolling = () => {
      this.pollSub?.unsubscribe();
      this.pollSub = undefined;
      if (this.pollTimeoutId) {
        clearTimeout(this.pollTimeoutId);
        this.pollTimeoutId = undefined;
      }
    };

    stopPolling();

    const executePoll = () => {
      if (this.files().filter(f => f.status === 'converting').length === 0) {
        stopPolling();
        this.isConverting.set(false);
        return;
      }
      attempts++;
      this.pollSub = this.api.getBatchJob(jobId).subscribe({
        next: (job: BatchJob) => {
          // Version check: ignore older or out-of-order responses
          if (job.version !== undefined && job.version < latestVersion) {
            scheduleNext();
            return;
          }
          if (job.version !== undefined) {
            latestVersion = Math.max(latestVersion, job.version);
          }

          if (job.zipDownloadUrl) {
            this.zipDownloadUrl.set(job.zipDownloadUrl);
          }

          if (job.files && job.files.length > 0) {
            this.files.update(list => list.map((f, idx) => {
              const remote = job.files.find((rf: any) => rf.originalFileName === f.originalFileName) ||
                             (job.files.length === 1 && list.length === 1 ? job.files[0] : (job.files[idx] || undefined));
              if (remote) {
                const remoteStatus = (remote.status || '').toUpperCase();
                if (remoteStatus === 'CANCELLED') {
                  return f;
                }
                let mappedStatus: FileItemStatus = f.status;
                if (remoteStatus === 'COMPLETED' || remoteStatus === 'DONE') {
                  this.pendingReadyIds.add(f.fileId);
                  mappedStatus = 'converting';
                } else if (remoteStatus === 'PROCESSING' || remoteStatus === 'PENDING' || remoteStatus === 'QUEUED') {
                  mappedStatus = 'converting';
                } else if (remoteStatus === 'FAILED' || remoteStatus === 'TIMED_OUT') {
                  this.pendingReadyIds.delete(f.fileId);
                  mappedStatus = 'failed';
                }

                // Warn user if processing exceeds typical job timeout threshold (> 15 attempts / ~20s)
                let errorMsg = remote.errorMessage;
                if (mappedStatus === 'converting' && !this.pendingReadyIds.has(f.fileId) && attempts >= 15) {
                  errorMsg = "This is taking longer than usual. We're still working on it.";
                }

                return {
                  ...f,
                  outputFileId: remote.fileId || f.outputFileId,
                  batchJobId: job.jobId || f.batchJobId,
                  sanitizedFileName: remote.sanitizedFileName || f.sanitizedFileName,
                  status: mappedStatus,
                  progress: this.pendingReadyIds.has(f.fileId) ? 100 : Math.min(remote.progress || 0, 95),
                  downloadUrl: remote.downloadUrl || f.downloadUrl,
                  convertedSizeBytes: remote.convertedSizeBytes || f.convertedSizeBytes,
                  outputSha256: remote.outputSha256 ?? f.outputSha256,
                  pageCount: remote.outputPageCount ?? f.pageCount,
                  errorCode: remote.errorCode ?? f.errorCode,
                  errorMessage: errorMsg
                };
              }
              return f;
            }));
          }

          const isJobFinished = job.status === 'COMPLETED' || job.status === 'DONE' || job.status === 'FAILED' || job.status === 'CANCELLED';
          const allFilesDone = this.files().length > 0 && this.files().every(f => f.status === 'ready' || f.status === 'failed' || this.pendingReadyIds.has(f.fileId));

          if (isJobFinished || allFilesDone || attempts > 60) {
            stopPolling();
            this.finalizeWithSmoothProgress(job.status === 'CANCELLED');
          } else {
            scheduleNext();
          }
        },
        error: () => {
          stopPolling();
          this.isConverting.set(false);
        }
      });
    };

    const scheduleNext = () => {
      stopPolling();
      // Polling cadence: every 450ms for the first 15 attempts (~7s) for smooth progress flow, then 1.5s
      const delayMs = attempts <= 15 ? 450 : 1500;
      this.pollTimeoutId = setTimeout(executePoll, delayMs);
    };

    scheduleNext();
  }

  private finalizeWithSmoothProgress(batchCancelled: boolean): void {
    const commitFinalState = () => {
      this.finishAnimationTimer = null;
      if (this.pendingReadyIds.size > 0) {
        const readySet = new Set(this.pendingReadyIds);
        this.pendingReadyIds.clear();
        this.files.update(list => list.map(f =>
          readySet.has(f.fileId) ? { ...f, status: 'ready', progress: 100 } : f
        ));
      }
      this.isConverting.set(false);
      this.screenReaderStatus.set('Conversion completed.');
      const failedItems = this.files().filter(f => f.status === 'failed');
      if (this.files().some(f => f.status === 'ready')) {
        this.currentScreen.set('output');
      }
      if (failedItems.length > 0 && !batchCancelled) {
        this.openFailurePopup(failedItems);
      }
    };

    if (this.pendingReadyIds.size === 0) {
      commitFinalState();
      return;
    }
    if (this.finishAnimationTimer) {
      clearTimeout(this.finishAnimationTimer);
    }
    // Allow card progress tickers to fast-forward through 34 -> 100% before transitioning to output screen
    this.finishAnimationTimer = setTimeout(commitFinalState, 680);
  }

  toggleDownloadSaveDropdown(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.isDownloadSaveDropdownOpen()) {
      this.closeDownloadSaveDropdown();
    } else {
      if (this.downloadMenuCloseTimer) {
        clearTimeout(this.downloadMenuCloseTimer);
        this.downloadMenuCloseTimer = null;
      }
      this.isDownloadSaveDropdownClosing.set(false);
      this.isDownloadSaveDropdownOpen.set(true);
    }
  }

  closeDownloadSaveDropdown(immediate = false): void {
    if (!this.isDownloadSaveDropdownOpen() && !this.isDownloadSaveDropdownClosing()) return;
    if (immediate) {
      if (this.downloadMenuCloseTimer) clearTimeout(this.downloadMenuCloseTimer);
      this.downloadMenuCloseTimer = null;
      this.isDownloadSaveDropdownClosing.set(false);
      this.isDownloadSaveDropdownOpen.set(false);
      return;
    }
    this.isDownloadSaveDropdownOpen.set(false);
    this.isDownloadSaveDropdownClosing.set(true);
    if (this.downloadMenuCloseTimer) clearTimeout(this.downloadMenuCloseTimer);
    this.downloadMenuCloseTimer = setTimeout(() => {
      this.isDownloadSaveDropdownClosing.set(false);
      this.downloadMenuCloseTimer = null;
    }, this.isReducedMotion() ? 80 : 240);
  }

  downloadAllToDevice(): void {
    const ready = this.files().filter(f => f.status === 'ready');
    if (ready.length === 0) return;
    if (ready.length === 1) {
      this.downloadSingleFile(ready[0].fileId);
    } else {
      this.downloadAllZip();
    }
  }

  downloadAllZip(): void {
    this.closeDownloadSaveDropdown(true);
    if (this.zipDownloadUrl()) {
      if (typeof window !== 'undefined') {
        window.open(this.zipDownloadUrl()!, '_blank');
      }
      return;
    }
    this.downloadEachFile();
  }

  downloadEachFile(): void {
    this.closeDownloadSaveDropdown(true);
    const ready = this.files().filter(f => f.status === 'ready');
    ready.forEach((file, index) => {
      setTimeout(() => {
        this.downloadSingleFile(file.fileId);
      }, index * 200);
    });
  }

  resolveOutputFileId(file: FileJobItem): string {
    return file.outputFileId || file.fileId;
  }

  resolveOutputDownloadUrl(file: FileJobItem): string {
    if (file.downloadUrl) {
      return file.downloadUrl;
    }
    const jobId = file.batchJobId || this.currentBatchJobId();
    if (jobId && file.outputFileId) {
      return `/api/file-converter/jobs/${encodeURIComponent(jobId)}/files/${encodeURIComponent(file.outputFileId)}`;
    }
    return '';
  }

  downloadSingleFile(fileId: string): void {
    const file = this.files().find(f => f.fileId === fileId);
    if (!file) return;
    const filename = this.getOutputDisplayName(file);
    const url = this.resolveOutputDownloadUrl(file);
    if (!url) return;

    if (typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }

  onRenameFile(event: { fileId: string; newBaseName: string }): void {
    const trimmed = event.newBaseName.trim();
    if (!trimmed) return;
    this.files.update(list => list.map(f => {
      if (f.fileId === event.fileId) {
        const ext = f.originalFileName.includes('.') ? f.originalFileName.substring(f.originalFileName.lastIndexOf('.')) : '';
        return {
          ...f,
          sanitizedFileName: trimmed,
          originalFileName: `${trimmed}${ext}`
        };
      }
      return f;
    }));
    this.screenReaderStatus.set(`File renamed to ${trimmed}`);
  }

  goBackToWorkspace(): void {
    this.customizingFileId.set(null);
    this.previewingFile.set(null);
    this.failurePopupFiles.set([]);
    this.isClosingFailurePopup.set(false);
    this.selectedOutputFileId.set(null);
    this.pendingConsentAction.set(null);
    this.closeDownloadSaveDropdown(true);
    this.outputSearchQuery.set('');
    this.files.update(list => list.map(f => ({
      ...f,
      status: f.status === 'ready' || f.status === 'converting' ? 'queued' : f.status,
      progress: 0
    })));
    this.currentScreen.set(this.files().length > 0 ? 'working' : 'home');
  }

  goBackToMain(): void {
    this.clearAll();
  }

  onConvertAgain(fileId?: string): void {
    this.previewingFile.set(null);
    this.failurePopupFiles.set([]);
    this.isClosingFailurePopup.set(false);
    this.selectedOutputFileId.set(null);
    this.pendingConsentAction.set(null);
    if (fileId) {
      this.files.update(list => list.map(f => f.fileId === fileId ? { ...f, status: 'queued', progress: 0 } : f));
    } else {
      this.files.update(list => list.map(f => ({ ...f, status: 'queued', progress: 0 })));
    }
    this.currentScreen.set('working');
  }

  formatBytes(bytes?: number): string {
    return this.api.formatBytes(bytes || 0);
  }

  private revokePdfBlobUrl(): void {
    for (const prev of [this.previewPdfBlobUrl(), this.previewImageBlobUrl()]) {
      if (prev && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(prev);
        } catch {}
      }
    }
    this.previewPdfBlobUrl.set(null);
    this.previewImageBlobUrl.set(null);
  }

  private extractPdfPageCountFromBytes(buf: ArrayBuffer): number | null {
    try {
      const text = new TextDecoder('latin1').decode(new Uint8Array(buf));
      const countMatches = [...text.matchAll(/\/Type\s*\/Pages\b[\s\S]{0,200}?\/Count\s+(\d+)/g)];
      if (countMatches.length > 0) {
        const counts = countMatches.map(m => parseInt(m[1], 10)).filter(n => !isNaN(n) && n > 0);
        if (counts.length > 0) return Math.max(...counts);
      }
      const pageLeafMatches = text.match(/\/Type\s*\/Page\b(?!s)/g);
      if (pageLeafMatches && pageLeafMatches.length > 0) {
        return pageLeafMatches.length;
      }
    } catch {}
    return null;
  }

  openPreview(fileId: string): void {
    const file = this.files().find(f => f.fileId === fileId);
    if (!file) return;
    if (this.closePreviewTimer) {
      clearTimeout(this.closePreviewTimer);
      this.closePreviewTimer = null;
    }
    if (typeof document !== 'undefined') {
      const tileEl = document.querySelector(`[data-file-id="${file.fileId}"]`) as HTMLElement | null;
      this.previewReturnFocusEl = tileEl || (document.activeElement as HTMLElement | null);
    }

    this.revokePdfBlobUrl();
    this.isClosingPreview.set(false);
    this.pendingConsentAction.set(null);
    this.platformButtonStates.set({});
    this.previewHtmlContent.set('');
    this.previewMarkdownContent.set('');
    this.previewTextContent.set('');
    this.isTxtTruncated.set(false);
    this.previewPdfPageCount.set(file.pageCount || null);
    this.selectedOutputFileId.set(file.fileId);
    this.previewingFile.set(file);

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      setTimeout(() => {
        const closeBtn = document.querySelector('.inapp-preview-dialog .preview-close-btn') as HTMLElement | null;
        closeBtn?.focus?.();
      }, 0);
    }

    const targetExt = this.getEffectiveOutputFormat(file);
    const downloadEndpoint = this.resolveOutputDownloadUrl(file);
    if (!downloadEndpoint) return;

    if (targetExt === 'pdf') {
      this.isPreviewLoading.set(true);
      const inlineUrl = downloadEndpoint.startsWith('blob:') || downloadEndpoint.startsWith('data:')
        ? downloadEndpoint
        : downloadEndpoint + (downloadEndpoint.includes('?') ? '&' : '?') + 'inline=true';
      fetch(inlineUrl)
        .then(async res => {
          const headerPages = res.headers?.get?.('X-Page-Count');
          const buf = await res.arrayBuffer();
          const parsedCount = headerPages ? parseInt(headerPages, 10) : this.extractPdfPageCountFromBytes(buf);
          if (parsedCount && !isNaN(parsedCount)) {
            this.previewPdfPageCount.set(parsedCount);
          }
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            const pdfBlob = new Blob([buf], { type: 'application/pdf' });
            this.previewPdfBlobUrl.set(URL.createObjectURL(pdfBlob));
          }
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.isPreviewLoading.set(false);
        });
    } else if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tiff', 'ico', 'avif', 'svg'].includes(targetExt)) {
      this.isPreviewLoading.set(true);
      const inlineUrl = downloadEndpoint.startsWith('blob:') || downloadEndpoint.startsWith('data:')
        ? downloadEndpoint
        : downloadEndpoint + (downloadEndpoint.includes('?') ? '&' : '?') + 'inline=true';
      fetch(inlineUrl)
        .then(res => res.blob())
        .then(blob => {
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            this.previewImageBlobUrl.set(URL.createObjectURL(blob));
          }
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.previewImageBlobUrl.set(null);
          this.isPreviewLoading.set(false);
        });
    } else if (['html', 'htm'].includes(targetExt)) {
      this.isPreviewLoading.set(true);
      fetch(downloadEndpoint)
        .then(res => res.text())
        .then(text => {
          this.previewHtmlContent.set(text);
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.previewHtmlContent.set('<p>Unable to load preview.</p>');
          this.isPreviewLoading.set(false);
        });
    } else if (['md', 'markdown'].includes(targetExt)) {
      this.isPreviewLoading.set(true);
      fetch(downloadEndpoint)
        .then(res => res.text())
        .then(text => {
          const rendered = this.renderMarkdownSafely(text);
          this.previewMarkdownContent.set(this.sanitizer.bypassSecurityTrustHtml(rendered));
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.previewMarkdownContent.set('');
          this.isPreviewLoading.set(false);
        });
    } else if (targetExt === 'txt') {
      this.isPreviewLoading.set(true);
      fetch(downloadEndpoint)
        .then(async res => {
          const MAX_BYTES = 200 * 1024;
          const buf = await res.arrayBuffer();
          if (buf.byteLength > MAX_BYTES) {
            const sliced = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, MAX_BYTES));
            this.previewTextContent.set(sliced);
            this.isTxtTruncated.set(true);
          } else {
            const fullText = new TextDecoder('utf-8', { fatal: false }).decode(buf);
            this.previewTextContent.set(fullText);
            this.isTxtTruncated.set(false);
          }
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.previewTextContent.set('');
          this.isTxtTruncated.set(false);
          this.isPreviewLoading.set(false);
        });
    }
  }

  renderMarkdownSafely(raw: string): string {
    if (!raw) return '';
    const escapeHtml = (str: string) => str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const formatInline = (line: string): string => {
      let s = escapeHtml(line);
      s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
      s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
        const trimmedHref = String(href).trim();
        if (/^(https?:\/\/|mailto:)/i.test(trimmedHref)) {
          return `<a href="${trimmedHref}" target="_blank" rel="noopener noreferrer" style="color: var(--tool-accent, #2563EB); text-decoration: underline;">${label}</a>`;
        }
        return label;
      });
      return s;
    };

    const lines = raw.replace(/\r\n/g, '\n').split('\n');
    const out: string[] = [];
    let listType: 'ul' | 'ol' | null = null;
    let inCodeBlock = false;
    let codeLines: string[] = [];

    const closeList = () => {
      if (listType) {
        out.push(`</${listType}>`);
        listType = null;
      }
    };

    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        closeList();
        if (!inCodeBlock) {
          inCodeBlock = true;
          codeLines = [];
        } else {
          out.push(`<pre class="md-code-block"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
          inCodeBlock = false;
          codeLines = [];
        }
        continue;
      }

      if (inCodeBlock) {
        codeLines.push(line);
        continue;
      }

      const trimmed = line.trim();
      if (!trimmed) {
        closeList();
        continue;
      }

      const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        closeList();
        const lvl = hMatch[1].length;
        const sizes = ['1.5rem', '1.3rem', '1.12rem', '1rem'];
        out.push(`<h${lvl} style="font-size: ${sizes[lvl - 1]}; font-weight: 600; margin: 1em 0 0.45em;">${formatInline(hMatch[2])}</h${lvl}>`);
        continue;
      }

      const ulMatch = /^[-*]\s+(.+)$/.exec(trimmed);
      if (ulMatch) {
        if (listType !== 'ul') {
          closeList();
          listType = 'ul';
          out.push('<ul style="margin: 0.5em 0 0.75em 1.5em; list-style-type: disc;">');
        }
        out.push(`<li>${formatInline(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
      if (olMatch) {
        if (listType !== 'ol') {
          closeList();
          listType = 'ol';
          out.push('<ol style="margin: 0.5em 0 0.75em 1.5em; list-style-type: decimal;">');
        }
        out.push(`<li>${formatInline(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      out.push(`<p style="margin: 0.45em 0;">${formatInline(trimmed)}</p>`);
    }

    if (inCodeBlock && codeLines.length > 0) {
      out.push(`<pre class="md-code-block"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
    }
    closeList();
    return out.join('\n');
  }

  togglePreviewOpenIn(event?: Event): void {
    event?.stopPropagation();
    if (this.isPreviewOpenInOpen()) {
      this.closePreviewOpenIn();
    } else {
      this.closePreviewSaveDropdown(true);
      if (this.previewOpenInCloseTimer) clearTimeout(this.previewOpenInCloseTimer);
      this.isPreviewOpenInClosing.set(false);
      this.isPreviewOpenInOpen.set(true);
    }
  }

  closePreviewOpenIn(): void {
    if (!this.isPreviewOpenInOpen() && !this.isPreviewOpenInClosing()) return;
    this.isPreviewOpenInOpen.set(false);
    this.isPreviewOpenInClosing.set(true);
    if (this.previewOpenInCloseTimer) clearTimeout(this.previewOpenInCloseTimer);
    this.previewOpenInCloseTimer = setTimeout(() => {
      this.isPreviewOpenInClosing.set(false);
      this.previewOpenInCloseTimer = null;
    }, this.isReducedMotion() ? 80 : 180);
  }

  togglePreviewSaveDropdown(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.isPreviewSaveDropdownOpen()) {
      this.closePreviewSaveDropdown();
    } else {
      this.closePreviewOpenIn();
      if (this.previewSaveMenuCloseTimer) {
        clearTimeout(this.previewSaveMenuCloseTimer);
        this.previewSaveMenuCloseTimer = null;
      }
      this.isPreviewSaveDropdownClosing.set(false);
      this.isPreviewSaveDropdownOpen.set(true);
    }
  }

  closePreviewSaveDropdown(immediate = false): void {
    if (!this.isPreviewSaveDropdownOpen() && !this.isPreviewSaveDropdownClosing()) return;
    if (immediate) {
      if (this.previewSaveMenuCloseTimer) clearTimeout(this.previewSaveMenuCloseTimer);
      this.previewSaveMenuCloseTimer = null;
      this.isPreviewSaveDropdownClosing.set(false);
      this.isPreviewSaveDropdownOpen.set(false);
      return;
    }
    this.isPreviewSaveDropdownOpen.set(false);
    this.isPreviewSaveDropdownClosing.set(true);
    if (this.previewSaveMenuCloseTimer) clearTimeout(this.previewSaveMenuCloseTimer);
    this.previewSaveMenuCloseTimer = setTimeout(() => {
      this.isPreviewSaveDropdownClosing.set(false);
      this.previewSaveMenuCloseTimer = null;
    }, this.isReducedMotion() ? 80 : 240);
  }

  selectPreviewOpenInOption(appId: PlatformAppId | string, configured: boolean, file: FileJobItem): void {
    if (!configured) return;
    this.openInOnlineApp(appId, file);
    this.closePreviewOpenIn();
  }

  closePreview(): void {
    this.closePreviewOpenIn();
    this.closePreviewSaveDropdown(true);
    if (this.isClosingPreview() || !this.previewingFile()) return;
    const returnEl = this.previewReturnFocusEl;
    const finishClose = () => {
      this.revokePdfBlobUrl();
      this.previewingFile.set(null);
      this.pendingConsentAction.set(null);
      this.isClosingPreview.set(false);
      this.closePreviewTimer = null;
      if (returnEl && typeof returnEl.focus === 'function') {
        try {
          returnEl.focus();
        } catch {}
      }
      this.previewReturnFocusEl = null;
    };

    this.isClosingPreview.set(true);
    this.closePreviewTimer = setTimeout(finishClose, this.isReducedMotion() ? 80 : 240);
  }

  onPreviewKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (this.isPreviewSaveDropdownOpen()) {
        this.closePreviewSaveDropdown();
        return;
      }
      if (this.isPreviewOpenInOpen()) {
        this.closePreviewOpenIn();
        return;
      }
      this.closePreview();
      return;
    }
    if (event.key !== 'Tab' || typeof document === 'undefined') return;
    const dialog = event.currentTarget as HTMLElement | null;
    if (!dialog) return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(el => el.offsetParent !== null || el === document.activeElement);
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (!active || active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (!active || active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  private resolveHttpFailureMessage(err: any, isUnsupported: boolean): string {
    if (isUnsupported) {
      return "This format isn't available for this file yet. Choose another format.";
    }
    const serverMsg = typeof err?.error?.message === 'string' ? err.error.message.trim() : '';
    if (
      serverMsg &&
      !serverMsg.includes('Exception') &&
      !serverMsg.includes('java.') &&
      !/\berror\b/i.test(serverMsg)
    ) {
      return serverMsg;
    }
    return "We couldn't finish this file. Try again in a moment.";
  }

  readonly hasRetryableFailure = computed<boolean>(() => {
    return this.failurePopupFiles().some(f => this.isFailureRetryable(f));
  });

  openFailurePopup(failedItems: FileJobItem[]): void {
    if (!failedItems || failedItems.length === 0) return;
    if (this.closeFailurePopupTimer) {
      clearTimeout(this.closeFailurePopupTimer);
      this.closeFailurePopupTimer = null;
    }
    if (typeof document !== 'undefined') {
      this.failureReturnFocusEl = document.activeElement as HTMLElement | null;
    }
    this.isClosingFailurePopup.set(false);
    this.failurePopupFiles.set(failedItems);
    this.screenReaderStatus.set(
      failedItems.length === 1
        ? `Can't convert ${failedItems[0].originalFileName}. ${this.getFailurePopupReason(failedItems[0])}`
        : `Couldn't convert ${failedItems.length} files.`
    );
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      setTimeout(() => {
        const closeBtn = document.querySelector('.inapp-failure-dialog .failure-close-btn') as HTMLElement | null;
        closeBtn?.focus?.();
      }, 0);
    }
  }

  closeFailurePopup(immediate = false): void {
    if (this.isClosingFailurePopup() || this.failurePopupFiles().length === 0) return;
    const returnEl = this.failureReturnFocusEl;
    const finishClose = () => {
      this.failurePopupFiles.set([]);
      this.isClosingFailurePopup.set(false);
      this.closeFailurePopupTimer = null;
      if (returnEl && typeof returnEl.focus === 'function') {
        try {
          returnEl.focus();
        } catch {}
      }
      this.failureReturnFocusEl = null;
    };

    if (immediate) {
      if (this.closeFailurePopupTimer) clearTimeout(this.closeFailurePopupTimer);
      finishClose();
      return;
    }

    this.isClosingFailurePopup.set(true);
    this.closeFailurePopupTimer = setTimeout(finishClose, this.isReducedMotion() ? 80 : 240);
  }

  onFailureKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeFailurePopup();
      return;
    }
    if (event.key !== 'Tab' || typeof document === 'undefined') return;
    const dialog = event.currentTarget as HTMLElement | null;
    if (!dialog) return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
    ).filter(el => el.offsetParent !== null || el === document.activeElement);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (event.shiftKey) {
      if (!active || active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  getFailurePopupReason(file: FileJobItem): string {
    const code = (file.errorCode || '').toUpperCase();
    const raw = (file.errorMessage || '').trim();
    const lower = raw.toLowerCase();

    if (code === 'NO_TABLE_FOUND' || lower.includes('find a table') || lower.includes('put in a spreadsheet')) {
      return "We couldn't find a table in this file, so there is nothing to put in a spreadsheet.";
    }
    if (code === 'NO_SELECTABLE_TEXT' || code === 'NO_TEXT_FOUND' || lower.includes('no selectable text')) {
      return "This file has no selectable text, so this format can't be produced.";
    }
    if (code === 'UNSUPPORTED_PAIR' || code === 'NOT_OFFERED' || lower.includes("format isn't available") || lower.includes('format is not available')) {
      return "This format isn't available for this file yet. Choose another format.";
    }
    if (code === 'PASSWORD_PROTECTED' || code === 'PASSWORD_REQUIRED' || code === 'ENCRYPTED' || code === 'ENCRYPTED_FILE' || lower.includes('password')) {
      return 'This file is password protected.';
    }
    if (code === 'CORRUPT_FILE' || code === 'CORRUPTED_FILE' || lower.includes('corrupt') || lower.includes('damaged')) {
      return 'This file is corrupted or unreadable.';
    }
    if (code === 'EMPTY_FILE' || lower.includes('is empty')) {
      return 'This file is empty.';
    }
    if (code === 'INSUFFICIENT_CONTENT' || lower.includes('read enough text') || lower.includes('read enough content') || lower.includes('at least one slide')) {
      return raw || "We couldn't read enough content from this file to convert it.";
    }
    if (code === 'TOO_LARGE') {
      return 'This file exceeds the allowed size limit.';
    }
    if (raw && !raw.includes('Exception') && !raw.includes('java.') && !/\berror\b/i.test(raw)) {
      return raw;
    }
    return "We couldn't convert this file right now.";
  }

  getFailurePopupTip(file: FileJobItem): string {
    const code = (file.errorCode || '').toUpperCase();
    const lower = (file.errorMessage || '').toLowerCase();
    const target = (file.customOptions?.targetFormat || file.targetFormat || '').toLowerCase();

    if (code === 'NO_TABLE_FOUND' || lower.includes('find a table') || lower.includes('put in a spreadsheet')) {
      return 'Spreadsheets need tables, rows, or columns. Try converting to Word (.docx), Text (.txt), or Markdown (.md) instead.';
    }
    if (code === 'NO_SELECTABLE_TEXT' || code === 'NO_TEXT_FOUND' || lower.includes('no selectable text')) {
      return 'Turn on OCR for scanned pages in Customize, or convert this file to PNG or JPG images instead.';
    }
    if (code === 'UNSUPPORTED_PAIR' || code === 'NOT_OFFERED') {
      return 'Pick a compatible target format in Conversion Settings.';
    }
    if (code === 'PASSWORD_PROTECTED' || code === 'PASSWORD_REQUIRED' || code === 'ENCRYPTED' || code === 'ENCRYPTED_FILE') {
      return 'Remove password protection from the source file and upload it again.';
    }
    if (code === 'INSUFFICIENT_CONTENT' || lower.includes('read enough text') || lower.includes('read enough content')) {
      return target ? `This file does not contain enough extractable content for ${target.toUpperCase()}.` : 'Try converting a file with more readable content.';
    }
    if (!this.isFailureRetryable(file)) {
      return 'Choose another output format in Conversion Settings.';
    }
    return 'You can try again or choose another output format.';
  }

  isFailureRetryable(file: FileJobItem): boolean {
    const code = (file.errorCode || '').toUpperCase();
    const lower = (file.errorMessage || '').toLowerCase();
    if (
      code === 'NO_TABLE_FOUND' ||
      code === 'NO_SELECTABLE_TEXT' ||
      code === 'NO_TEXT_FOUND' ||
      code === 'INSUFFICIENT_CONTENT' ||
      code === 'UNSUPPORTED_PAIR' ||
      code === 'NOT_OFFERED' ||
      code === 'UNSUPPORTED_FORMAT' ||
      code === 'UNSUPPORTED_FILE' ||
      code === 'CORRUPT_FILE' ||
      code === 'CORRUPTED_FILE' ||
      code === 'PASSWORD_PROTECTED' ||
      code === 'PASSWORD_REQUIRED' ||
      code === 'ENCRYPTED' ||
      code === 'ENCRYPTED_FILE' ||
      code === 'EMPTY_FILE' ||
      code === 'TOO_LARGE' ||
      code === 'SIGNATURE_MISMATCH' ||
      code === 'OCR_FAILED' ||
      lower.includes('find a table') ||
      lower.includes('no selectable text') ||
      lower.includes('read enough text') ||
      lower.includes('read enough content') ||
      lower.includes('password') ||
      lower.includes('corrupt') ||
      lower.includes('is empty') ||
      lower.includes("format isn't available")
    ) {
      return false;
    }
    return true;
  }

  chooseAnotherFormatFromFailurePopup(): void {
    const firstFailed = this.failurePopupFiles()[0];
    this.closeFailurePopup(true);
    if (this.currentScreen() === 'output') {
      this.files.update(list =>
        list.map(f =>
          f.status === 'failed' ? { ...f, status: 'queued', progress: 0 } : f
        )
      );
      this.currentScreen.set('working');
    }
    if (firstFailed) {
      setTimeout(() => {
        if (typeof document !== 'undefined') {
          const trigger = document.querySelector(`#dropdown-wrap-${firstFailed.fileId} .custom-dropdown-trigger`) as HTMLElement | null;
          if (trigger) {
            trigger.scrollIntoView({ behavior: 'smooth', block: 'center' });
            trigger.focus();
            return;
          }
        }
        this.onChangeFormat(firstFailed.fileId);
      }, 40);
    }
  }

  retryFailedFromPopup(): void {
    const retryables = this.failurePopupFiles().filter(f => this.isFailureRetryable(f));
    this.closeFailurePopup(true);
    if (retryables.length > 0) {
      this.retryFile(retryables[0].fileId);
    }
  }

  onPreviewRequested(fileId: string): void {
    this.openPreview(fileId);
  }

  onOutputCardSelected(fileId: string): void {
    const file = this.files().find(f => f.fileId === fileId && f.status === 'ready');
    if (file) {
      this.selectedOutputFileId.set(file.fileId);
    }
  }

  onShareCardItem(fileId: string): void {
    const file = this.files().find(f => f.fileId === fileId);
    if (!file) return;
    this.showToast('success', 'File ready to share');
  }

  @HostListener('window:keydown.escape', ['$event'])
  onEscapeKey(event?: Event): void {
    if (this.failurePopupFiles().length > 0) {
      event?.preventDefault();
      event?.stopPropagation();
      this.closeFailurePopup();
      return;
    }
    if (this.previewingFile()) {
      event?.preventDefault();
      event?.stopPropagation();
      if (this.isPreviewSaveDropdownOpen()) {
        this.closePreviewSaveDropdown();
        return;
      }
      if (this.isPreviewOpenInOpen()) {
        this.closePreviewOpenIn();
        return;
      }
      this.closePreview();
      return;
    }
    if (this.isDownloadSaveDropdownOpen()) {
      event?.preventDefault();
      event?.stopPropagation();
      this.closeDownloadSaveDropdown();
      return;
    }
  }

  async onPreviewSaveItemClick(destination: 'device' | 'drive' | 'dropbox' | 'onedrive' | 'clipboard', file: FileJobItem): Promise<void> {
    if (destination === 'device') {
      this.closePreviewSaveDropdown(true);
      this.downloadSingleFile(file.fileId);
      return;
    }
    if (destination === 'clipboard') {
      this.closePreviewSaveDropdown(true);
      await this.copyOutputToClipboard(file);
      return;
    }
    await this.handleCloudSaveDestination(destination, () => this.closePreviewSaveDropdown(true), file);
  }

  async onDownloadSaveItemClick(destination: 'device' | 'zip' | 'each' | 'drive' | 'dropbox' | 'onedrive' | 'clipboard'): Promise<void> {
    if (destination === 'device') {
      this.closeDownloadSaveDropdown(true);
      this.downloadAllToDevice();
      return;
    }
    if (destination === 'zip') {
      this.closeDownloadSaveDropdown(true);
      this.downloadAllZip();
      return;
    }
    if (destination === 'each') {
      this.closeDownloadSaveDropdown(true);
      this.downloadEachFile();
      return;
    }
    if (destination === 'clipboard') {
      this.closeDownloadSaveDropdown(true);
      await this.copyOutputToClipboard();
      return;
    }
    await this.handleCloudSaveDestination(destination, () => this.closeDownloadSaveDropdown(true));
  }

  private async handleCloudSaveDestination(
    destination: 'drive' | 'dropbox' | 'onedrive',
    closeMenu: () => void,
    targetFile?: FileJobItem
  ): Promise<void> {
    if (destination === 'drive') {
      if (!this.isGoogleDriveConfigured) return;
      closeMenu();
      const resolvedFile = targetFile
        || this.selectedOutputFile()
        || this.files().find(f => f.status === 'ready');
      if (!resolvedFile) {
        this.showToast('info', 'No converted file available to save.');
        return;
      }
      if (!this.hasPlatformConsent()) {
        this.pendingConsentAction.set({
          app: 'gdrive',
          provider: 'google',
          file: resolvedFile,
          label: 'Save to Google Drive'
        });
        return;
      }
      this.executePlatformOpen('gdrive', 'google', resolvedFile);
      return;
    }
    if (destination === 'dropbox') {
      if (!this.isDropboxConfigured) return;
      closeMenu();
      this.showToast('info', 'Connecting to Dropbox...');
      return;
    }
    if (destination === 'onedrive') {
      if (!this.isOneDriveConfigured) return;
      closeMenu();
      this.showToast('info', 'Connecting to OneDrive...');
    }
  }

  getEffectiveOutputFormat(file: FileJobItem): string {
    if (file.sanitizedFileName?.toLowerCase().endsWith('.zip')) {
      return 'zip';
    }
    return (file.customOptions?.targetFormat || file.targetFormat || file.sourceFormat || 'file').toLowerCase().trim();
  }

  getOutputDisplayName(file: FileJobItem): string {
    const ext = this.getEffectiveOutputFormat(file);
    const raw = (file.sanitizedFileName || file.originalFileName || 'document').replace(/^(out|in)-[a-zA-Z0-9]+-/, '');
    const base = raw.replace(/\.[^/.]+$/, '');
    return ext ? `${base}.${ext}` : base;
  }

  isDocFormat(file: FileJobItem): boolean {
    const ext = this.getEffectiveOutputFormat(file);
    return ['docx', 'doc', 'odt', 'rtf'].includes(ext);
  }

  isSpreadsheetFormat(file: FileJobItem): boolean {
    const ext = this.getEffectiveOutputFormat(file);
    return ['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(ext);
  }

  isPresentationFormat(file: FileJobItem): boolean {
    const ext = this.getEffectiveOutputFormat(file);
    return ['pptx', 'ppt', 'odp'].includes(ext);
  }

  isTextOrMarkdownFormat(file: FileJobItem): boolean {
    const ext = this.getEffectiveOutputFormat(file);
    return ['md', 'markdown', 'txt'].includes(ext);
  }

  private isPlatformAppConfigured(provider: PlatformProvider): boolean {
    return provider === 'google'
      ? this.platformStatus().google.configured
      : this.platformStatus().microsoft.configured;
  }

  getOpenInOptions(file: FileJobItem): Array<{
    id: PlatformAppId;
    provider: PlatformProvider;
    label: string;
    iconName: string;
    configured: boolean;
  }> {
    const ext = this.getEffectiveOutputFormat(file);
    return getCompatiblePlatformApps(ext).map(spec => ({
      id: spec.id,
      provider: spec.provider,
      label: spec.label,
      iconName: resolvePlatformIconKey(spec.iconKey),
      configured: this.isPlatformAppConfigured(spec.provider)
    }));
  }

  hasOpenInOptions(file: FileJobItem): boolean {
    return this.getOpenInOptions(file).length > 0;
  }

  hasAnyConfiguredOpenInOption(file: FileJobItem): boolean {
    return this.getOpenInOptions(file).some(o => o.configured);
  }

  private platformStageTimers = new Map<PlatformActionAppId, ReturnType<typeof setTimeout>>();

  private clearPlatformStageTimer(app: PlatformActionAppId): void {
    const t = this.platformStageTimers.get(app);
    if (t) {
      clearTimeout(t);
      this.platformStageTimers.delete(app);
    }
  }

  isPlatformStateBusy(state: PlatformButtonState): boolean {
    return state === 'preparing' || state === 'uploading' || state === 'ready_to_launch' || state === 'opening';
  }

  getPlatformButtonState(app: PlatformActionAppId): { state: PlatformButtonState; progress: number; errorMessage?: string } {
    return this.platformButtonStates()[app] || { state: 'idle', progress: 0 };
  }

  private setPlatformButtonState(app: PlatformActionAppId, state: PlatformButtonState, progress = 0, errorMessage?: string): void {
    this.platformButtonStates.update(curr => ({
      ...curr,
      [app]: { state, progress, errorMessage }
    }));
  }

  private getShortPlatformTargetName(app: PlatformActionAppId): string {
    if (app === 'gdrive') return 'Google Drive';
    const spec = PLATFORM_APP_CATALOG[app];
    return spec ? spec.label.replace(/^Open in\s+/i, '') : 'workspace';
  }

  getPlatformButtonLabel(opt: { id: PlatformAppId; label: string }): string {
    const st = this.getPlatformButtonState(opt.id);
    const targetName = this.getShortPlatformTargetName(opt.id);
    if (st.state === 'preparing') return 'Getting ready…';
    if (st.state === 'uploading') return `Preparing in ${targetName}…`;
    if (st.state === 'ready_to_launch' || st.state === 'opening') return 'Ready to launch!';
    if (st.state === 'opened') return 'Launched';
    return opt.label;
  }

  getActivePreviewOpenInState(file: FileJobItem): { label: string; isBusy: boolean; isReadyToLaunch: boolean; isDone: boolean } | null {
    const opts = this.getOpenInOptions(file);
    for (const opt of opts) {
      const st = this.getPlatformButtonState(opt.id);
      if (st.state !== 'idle' && st.state !== 'failed') {
        const targetName = this.getShortPlatformTargetName(opt.id);
        if (st.state === 'preparing') {
          return { label: `Getting ${targetName} ready…`, isBusy: true, isReadyToLaunch: false, isDone: false };
        }
        if (st.state === 'uploading') {
          return { label: `Preparing in ${targetName}…`, isBusy: true, isReadyToLaunch: false, isDone: false };
        }
        if (st.state === 'ready_to_launch' || st.state === 'opening') {
          return { label: 'Ready to launch!', isBusy: true, isReadyToLaunch: true, isDone: false };
        }
        if (st.state === 'opened') {
          return { label: 'Launched', isBusy: false, isReadyToLaunch: false, isDone: true };
        }
      }
    }
    return null;
  }

  getGoogleDriveActionStatus(): { label: string; isBusy: boolean; isDone: boolean } | null {
    const st = this.getPlatformButtonState('gdrive');
    if (st.state === 'preparing') return { label: 'Getting Drive ready…', isBusy: true, isDone: false };
    if (st.state === 'uploading') return { label: 'Saving to Drive…', isBusy: true, isDone: false };
    if (st.state === 'ready_to_launch' || st.state === 'opening') return { label: 'Ready to launch!', isBusy: true, isDone: false };
    if (st.state === 'opened') return { label: 'Saved to Drive', isBusy: false, isDone: true };
    return null;
  }

  openInOnlineApp(app: PlatformAppId | string, file: FileJobItem): void {
    const appId = app as PlatformAppId;
    const spec = PLATFORM_APP_CATALOG[appId];
    if (!spec) {
      return;
    }
    const provider: PlatformProvider = spec.provider;
    if (!this.isPlatformAppConfigured(provider)) {
      return;
    }

    if (!this.hasPlatformConsent()) {
      this.pendingConsentAction.set({
        app: appId,
        provider,
        file,
        label: spec.label
      });
      return;
    }

    this.executePlatformOpen(appId, provider, file);
  }

  acceptPlatformConsent(): void {
    const pending = this.pendingConsentAction();
    this.hasPlatformConsent.set(true);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage?.setItem('acklet_fc_platform_consent', '1');
      } catch {}
    }
    this.pendingConsentAction.set(null);
    if (pending) {
      this.executePlatformOpen(pending.app, pending.provider, pending.file);
    }
  }

  cancelPlatformConsent(): void {
    this.pendingConsentAction.set(null);
  }

  private executePlatformOpen(app: PlatformActionAppId, provider: PlatformProvider, file: FileJobItem, isRetryAfterAuth = false): void {
    const jobId = file.batchJobId || this.currentBatchJobId() || '';
    const outputFileId = this.resolveOutputFileId(file);
    if (!jobId || !outputFileId) {
      this.setPlatformButtonState(app, 'failed', 0, "We couldn't open this file on that service. You can still download it.");
      return;
    }

    this.clearPlatformStageTimer(app);
    this.setPlatformButtonState(app, 'preparing', 10);
    this.platformStageTimers.set(app, setTimeout(() => {
      if (this.getPlatformButtonState(app).state === 'preparing') {
        this.setPlatformButtonState(app, 'uploading', 50);
        this.platformStageTimers.set(app, setTimeout(() => {
          if (this.getPlatformButtonState(app).state === 'uploading') {
            this.setPlatformButtonState(app, 'ready_to_launch', 90);
          }
        }, 1000));
      }
    }, 400));

    this.api.openInPlatform(provider, jobId, outputFileId, app, true).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          const pct = Math.max(25, Math.min(85, Math.round((event.loaded / event.total) * 85)));
          if (this.getPlatformButtonState(app).state === 'uploading') {
            this.setPlatformButtonState(app, 'uploading', pct);
          }
        } else if (event.type === HttpEventType.Response) {
          this.clearPlatformStageTimer(app);
          const body = event.body;
          if (body?.needsAuth && body.authUrl && !isRetryAfterAuth) {
            this.setPlatformButtonState(app, 'preparing', 15);
            this.launchOAuthPopup(provider, body.authUrl, () => {
              this.executePlatformOpen(app, provider, file, true);
            }, () => {
              this.clearPlatformStageTimer(app);
              const msg = "We couldn't open this file on that service. You can still download it.";
              this.setPlatformButtonState(app, 'failed', 0, msg);
              if (app === 'gdrive') {
                this.showToast('error', msg);
              }
            });
            return;
          }
          if (body?.url) {
            if (file.outputSha256 && body.outputSha256 && file.outputSha256.toLowerCase() !== body.outputSha256.toLowerCase()) {
              const msg = "We couldn't open this file on that service. You can still download it.";
              this.setPlatformButtonState(app, 'failed', 0, msg);
              if (app === 'gdrive') {
                this.showToast('error', msg);
              }
              return;
            }
            this.setPlatformButtonState(app, 'opening', 100);
            if (typeof window !== 'undefined') {
              window.open(body.url, '_blank', 'noopener,noreferrer');
            }
            if (app === 'gdrive') {
              this.showToast('success', 'Saved to Google Drive');
            }
            this.setPlatformButtonState(app, 'opened', 100);
            this.platformStageTimers.set(app, setTimeout(() => {
              if (this.getPlatformButtonState(app).state === 'opened') {
                this.setPlatformButtonState(app, 'idle', 0);
              }
            }, 600));
            return;
          }
          const msg = "We couldn't open this file on that service. You can still download it.";
          this.setPlatformButtonState(app, 'failed', 0, msg);
          if (app === 'gdrive') {
            this.showToast('error', msg);
          }
        }
      },
      error: () => {
        this.clearPlatformStageTimer(app);
        const msg = "We couldn't open this file on that service. You can still download it.";
        this.setPlatformButtonState(app, 'failed', 0, msg);
        if (app === 'gdrive') {
          this.showToast('error', msg);
        }
      }
    });
  }

  private launchOAuthPopup(provider: PlatformProvider, authUrl: string, onSuccess: () => void, onFail: () => void): void {
    if (typeof window === 'undefined') {
      onFail();
      return;
    }
    const popup = window.open(authUrl, 'acklet-platform-auth', 'width=540,height=680,noopener=no');
    if (!popup) {
      onFail();
      return;
    }

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('message', onMsg);
      clearInterval(pollClosed);
    };

    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'acklet-platform-auth' && ev.data?.platform === provider) {
        settled = true;
        cleanup();
        if (ev.data.ok) {
          this.api.getPlatformStatus?.().subscribe(s => this.platformStatus.set(s));
          onSuccess();
        } else {
          onFail();
        }
      }
    };

    const pollClosed = setInterval(() => {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        onFail();
      }
    }, 400);

    window.addEventListener('message', onMsg);
  }

  async copyOutputToClipboard(targetFile?: FileJobItem): Promise<void> {
    const ready = targetFile
      ? (targetFile.downloadUrl ? [targetFile] : [])
      : this.files().filter(f => f.status === 'ready' && f.downloadUrl);
    if (ready.length === 0) return;

    if (ready.length === 1) {
      const file = ready[0];
      const url = targetFile ? (this.resolveOutputDownloadUrl(file) || file.downloadUrl!) : file.downloadUrl!;
      try {
        const res = await fetch(url);
        const blob = await res.blob();
        if (blob.type === 'image/png' && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          this.isOutputCopiedToClipboard.set(true);
          this.showToast('success', 'Image copied to clipboard');
          setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
          return;
        } else if (blob.type.startsWith('text/') || ['txt', 'md', 'csv', 'json'].includes(file.targetFormat?.toLowerCase() || '')) {
          const text = await blob.text();
          await navigator.clipboard.writeText(text);
          this.isOutputCopiedToClipboard.set(true);
          this.showToast('success', 'Content copied to clipboard');
          setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
          return;
        } else {
          const ext = file.customOptions?.targetFormat || file.targetFormat || 'bin';
          const name = `${file.originalFileName.replace(/\.[^/.]+$/, '')}.${ext}`;
          await navigator.clipboard.writeText(name);
          this.isOutputCopiedToClipboard.set(true);
          this.showToast('success', 'File name copied to clipboard');
          setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
          return;
        }
      } catch {
        this.showToast('info', 'Unable to copy binary file to clipboard. Use Download.');
      }
    } else {
      const names = ready.map(f => {
        const ext = f.customOptions?.targetFormat || f.targetFormat || 'bin';
        return `${f.originalFileName.replace(/\.[^/.]+$/, '')}.${ext}`;
      }).join(', ');
      try {
        await navigator.clipboard.writeText(names);
        this.isOutputCopiedToClipboard.set(true);
        this.showToast('success', 'File list copied to clipboard');
        setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
      } catch {
        this.showToast('info', 'Clipboard unavailable');
      }
    }
  }
}
