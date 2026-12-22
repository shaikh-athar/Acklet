// apps/tool-file-converter/src/converter.component.ts
import { Component, ChangeDetectionStrategy, signal, computed, inject, effect, OnInit, OnDestroy, ViewChild, ElementRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import {
  TsIconComponent,
  TS_ICON_MAP,
  TsNavbarOpenInService,
  NavbarOpenInContext,
  FileTransferService,
  CloudDropboxService,
  CloudGoogleDriveService,
  CloudClipboardService,
  ChipGridComponent,
  PresetChipItem,
  DropZoneDirective,
  FeedbackContextService,
  ToolI18nService,
  TsNextStepSuggestionsComponent,
  type SuggestionResultContext
} from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { resolveActiveOperationFromLocation, tKey } from '@acklet/shared';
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
  SpreadsheetCompatibilityReport,
  SpreadsheetPreviewCell,
  SpreadsheetPreviewPayload,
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
  FORMAT_ALIASES,
  computeCommonTestedTargets,
  computeRecommendedTarget,
  filterAllowedTargetsForSource,
  formatDisplayLabel,
  FALLBACK_TESTED_TARGETS,
  IMAGE_INPUT_FORMATS,
  normalizeTargetFormat,
  pruneApplicableCustomOptions
} from './converter.config';
import { FileListComponent } from './components/document-converter/file-list.component';
import { ConversionSettingsComponent } from './components/document-converter/conversion-settings.component';
import { FileCardComponent } from './components/document-converter/file-card.component';
import { CustomizeModalComponent } from './components/document-converter/customize-modal.component';
import { buildHighlightedEditorLines, isEditorPreviewFormat } from './utils/code-syntax-highlighter';
import { traceInputFile } from './utils/file-trace.util';
import {
  ExternalActionFeedback,
  GeoFeatureSummary,
  InspectedConversionOutput,
  ParsedIcsEvent,
  ParsedVcfContact,
  PostConversionFormat,
  buildGeoJsonIoUrl,
  buildGoogleCalendarEventUrl,
  buildGoogleMapsPointUrl,
  formatRecordCountBadge,
  inspectConvertedOutput,
  isPostConversionActionFormat
} from './services/post-conversion-actions.service';

import { TranslocoPipe } from '@jsverse/transloco';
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
    ToolMappedIconComponent,
    RotatingHeadingComponent,
    ChipGridComponent,
    DropZoneDirective,
    FileListComponent,
    ConversionSettingsComponent,
    FileCardComponent,
    CustomizeModalComponent,
    TsNextStepSuggestionsComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './converter.component.html',
  styleUrls: ['./converter.component.css']
})
export class FileConverterComponent implements OnInit, OnDestroy {
  readonly api = inject(ConverterApiService);
  readonly browserConverter = inject(BrowserConverterService);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  readonly config = DOCUMENT_CONVERTER_CONFIG;

  @ViewChild('emptyFilePicker') emptyFilePicker?: ElementRef<HTMLInputElement>;
  @ViewChild('workspaceFilePicker') workspaceFilePicker?: ElementRef<HTMLInputElement>;
  @ViewChild('interactiveArea') interactiveArea?: ElementRef<HTMLElement>;
  @ViewChild('sourceMenu') sourceMenu?: ElementRef<HTMLElement>;
  @ViewChild('selectBtn') selectBtn?: ElementRef<HTMLButtonElement>;

  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'file-converter' ? op : null;
  })();

  readonly suggestionContext = computed<SuggestionResultContext | null>(() => {
    if (this.currentScreen() !== 'output') return null;
    const ready = this.files().filter((f) => f.status === 'ready');
    if (ready.length === 0) return null;
    const fmt = (ready[0].targetFormat || '').toLowerCase();
    const totalBytes = ready.reduce((sum, f) => sum + (f.convertedSizeBytes ?? f.sizeBytes ?? 0), 0);
    let producedType: SuggestionResultContext['producedType'] = 'file-any';
    if (fmt === 'pdf') producedType = 'pdf';
    else if (['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'svg', 'ico'].includes(fmt)) producedType = 'image';
    else if (['txt', 'md', 'csv', 'json', 'yaml', 'xml', 'srt', 'vtt', 'html'].includes(fmt)) producedType = 'text';
    return {
      sourceToolId: 'file-converter',
      producedType,
      outputSizeBytes: totalBytes,
      outputFormat: fmt || null,
      completedIntent: 'convert',
    };
  });

  readonly heroLines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : FILE_CONVERTER_HERO_LINES;

  readonly isMenuOpen = signal<boolean>(false);
  readonly isMenuClosing = signal<boolean>(false);
  private closeMenuTimer: any = null;

  readonly availableSources: Array<{
    id: string;
    label: string;
    ariaLabel: string;
    tooltip: string;
    icon: string;
    logo?: string;
    isConfigured: boolean;
  }> = [
    {
      id: 'device',
      label: 'This device',
      ariaLabel: 'Upload from this device',
      tooltip: 'Choose files from this device',
      icon: 'monitor-smartphone',
      isConfigured: true
    },
    ((self) => ({
      id: 'drive',
      label: 'Google Drive',
      ariaLabel: 'Add from Google Drive',
      tooltip: 'Add files from Google Drive',
      logo: SOURCE_ICONS.googleDrive,
      icon: 'google-drive',
      get isConfigured(): boolean {
        return Boolean(self.cloudGoogleDrive?.isPickerConfigured());
      }
    }))(this),
    ((self) => ({
      id: 'dropbox',
      label: 'Dropbox',
      ariaLabel: 'Add from Dropbox',
      tooltip: 'Add files from Dropbox',
      logo: SOURCE_ICONS.dropbox,
      icon: 'dropbox',
      get isConfigured(): boolean {
        return self.isDropboxConfigured;
      }
    }))(this),
    {
      id: 'clipboard',
      label: 'Clipboard',
      ariaLabel: 'Import from clipboard',
      tooltip: 'Import from Acklet Clipboard or device clipboard',
      icon: 'clipboard-paste',
      isConfigured: true
    }
  ];

  readonly activePickerAccept = signal<string>('');
  readonly hoveredSourceId = signal<string | null>(null);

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
    for (const [alias, canonical] of Object.entries(FORMAT_ALIASES)) {
      if (set.has(canonical)) {
        set.add(alias);
      }
    }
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

  readonly popularChipGroups = computed<PresetChipItem[][]>(() => {
    this.i18n?.locale();
    return this.popularGroups().map(group =>
      group.map(pair => ({
        id: `${pair.source}-${pair.target}`,
        label: pair.label,
        title: tKey('file-converter.converter.applyPresetTitle', { v0: pair.label }),
        ariaLabel: tKey('file-converter.converter.conversionPresetAria', { v0: pair.label }),
        payload: pair
      }))
    );
  });

  private readonly i18n = inject(ToolI18nService, { optional: true });

  getSourceLabel(src: { id: string; label: string }): string {
    if (src.id === 'device') return 'common.sources.thisDevice';
    if (src.id === 'drive') return 'common.sources.googleDrive';
    if (src.id === 'dropbox') return 'common.sources.dropbox';
    if (src.id === 'clipboard') return 'common.sources.clipboard';
    return src.label;
  }

  getSourceAriaLabel(src: { id: string; ariaLabel: string }): string {
    if (src.id === 'device') return 'common.sources.thisDeviceUploadAria';
    if (src.id === 'drive') return 'common.sources.googleDriveAddAria';
    if (src.id === 'dropbox') return 'common.sources.dropboxAddAria';
    if (src.id === 'clipboard') return 'common.sources.clipboardPasteAria';
    return src.ariaLabel;
  }

  getSourceTooltip(src: { id: string; tooltip: string }): string {
    if (src.id === 'device') return 'common.sources.thisDeviceTooltip';
    if (src.id === 'drive') return 'common.sources.googleDriveTooltip';
    if (src.id === 'dropbox') return 'common.sources.dropboxTooltip';
    if (src.id === 'clipboard') return 'common.sources.clipboardPasteTooltip';
    return src.tooltip;
  }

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
    deliveryMode: 'individual',
    pdfPageSize: 'native',
    imageCombineMode: 'per-image'
  });

  readonly showImageCombinePrompt = computed<boolean>(() => {
    const docTargets = new Set(['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html']);
    const fallbackTgt = (this.options().targetFormat || '').toLowerCase();
    const matching = this.files().filter(f => {
      const src = normalizeTargetFormat(f.sourceFormat || '');
      const tgt = (f.customOptions?.targetFormat || f.targetFormat || fallbackTgt).toLowerCase();
      return IMAGE_INPUT_FORMATS.has(src) && src !== 'svg' && docTargets.has(tgt);
    });
    return matching.length >= 2;
  });

  readonly showImageReorderControls = computed<boolean>(() => {
    return this.showImageCombinePrompt() && (this.options().imageCombineMode ?? 'per-image') === 'combine';
  });

  readonly isConverting = signal<boolean>(false);
  readonly currentScreen = signal<'home' | 'working' | 'output'>('home');
  readonly isDownloadSaveDropdownOpen = signal<boolean>(false);
  readonly isDownloadSaveDropdownClosing = signal<boolean>(false);
  readonly selectedOutputFileId = signal<string | null>(null);
  private downloadMenuCloseTimer: any = null;
  private preCombineFilesSnapshot: FileJobItem[] | null = null;

  private readonly sanitizer = inject(DomSanitizer);
  private readonly navbarOpenIn = inject(TsNavbarOpenInService);
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly cloudClipboard = inject(CloudClipboardService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });
  readonly sourceIcons = SOURCE_ICONS;
  readonly platformIcons = PLATFORM_ICONS;
  readonly platformStatus = signal<PlatformStatusResponse>({
    google: { configured: false, connected: false }
  });
  get isGoogleDriveConfigured(): boolean { return this.platformStatus().google.configured || Boolean(this.cloudGoogleDrive?.isConfigured()); }
  get isDropboxConfigured(): boolean { return Boolean(this.cloudDropbox?.isConfigured()); }
  get isGoogleDocsConfigured(): boolean { return this.platformStatus().google.configured; }
  get isGoogleSheetsConfigured(): boolean { return this.platformStatus().google.configured; }
  get isGoogleSlidesConfigured(): boolean { return this.platformStatus().google.configured; }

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
      'This copy is stored in your Google account. Acklet deletes its own copy after 1 hour.';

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
  readonly isEditingPreviewName = signal<boolean>(false);
  readonly previewEditNameValue = signal<string>('');
  readonly previewNameError = signal<string>('');
  readonly isPreviewOpenInOpen = signal<boolean>(false);
  readonly isPreviewOpenInClosing = signal<boolean>(false);
  private previewOpenInCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly isPreviewSaveDropdownOpen = signal<boolean>(false);
  readonly isPreviewSaveDropdownClosing = signal<boolean>(false);
  private previewSaveMenuCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly postInspections = signal<Record<string, InspectedConversionOutput>>({});
  readonly postActionFeedback = signal<ExternalActionFeedback | null>(null);
  readonly previewStageMode = signal<'structured' | 'code'>('structured');
  readonly previewContactsQuery = signal<string>('');
  readonly previewContactsLimit = signal<number>(100);
  readonly previewEventsLimit = signal<number>(60);
  readonly selectedGeoFeatureIndex = signal<number | null>(null);
  readonly geoLocationsQuery = signal<string>('');
  private readonly inspectionCacheKeys = new Map<string, string>();
  readonly failurePopupFiles = signal<FileJobItem[]>([]);
  readonly isClosingFailurePopup = signal<boolean>(false);
  private closeFailurePopupTimer: any = null;
  private failureReturnFocusEl: HTMLElement | null = null;
  readonly previewHtmlContent = signal<SafeHtml | string>('');
  readonly previewMarkdownContent = signal<SafeHtml>('');
  readonly previewTextContent = signal<string>('');
  readonly isTxtTruncated = signal<boolean>(false);
  readonly previewCodeWrap = signal<boolean>(false);
  readonly previewCodeCopied = signal<boolean>(false);
  readonly showCompatibilityDetails = signal<boolean>(false);
  readonly spreadsheetPreview = signal<SpreadsheetPreviewPayload | null>(null);
  readonly spreadsheetPreviewError = signal<string | null>(null);
  readonly spreadsheetShowFormulas = signal<boolean>(false);
  readonly spreadsheetSelectedCell = signal<SpreadsheetPreviewCell | null>(null);
  private previewCopyTimer: ReturnType<typeof setTimeout> | null = null;

  toggleCompatibilityDetails(): void {
    this.showCompatibilityDetails.update(v => !v);
  }

  getCompatibilityTierLabel(tier: string | undefined): string {
    switch (tier) {
      case 'full':
        return 'Fully preserved';
      case 'lossy':
        return 'Lossy export';
      default:
        return 'Partially preserved';
    }
  }

  getCompatibilityBadgeLabel(report: SpreadsheetCompatibilityReport): string {
    const tierLabel = this.getCompatibilityTierLabel(report.preservationTier);
    if (report.warningsCount > 0) {
      return `${tierLabel} · ${report.warningsCount} ${report.warningsCount === 1 ? 'note' : 'notes'}`;
    }
    return tierLabel;
  }

  isSpreadsheetWorkbookPreviewFormat(ext: string): boolean {
    return ['xlsx', 'xls', 'ods'].includes((ext || '').trim().toLowerCase());
  }

  toggleSpreadsheetFormulaMode(): void {
    this.spreadsheetShowFormulas.update(v => !v);
  }

  selectSpreadsheetPreviewCell(cell: SpreadsheetPreviewCell): void {
    this.spreadsheetSelectedCell.set(cell);
  }

  loadSpreadsheetPreviewWindow(file: FileJobItem, sheetIndex: number, offset = 0): void {
    const remoteFileId = file.outputFileId || file.fileId;
    if (!file.batchJobId || typeof this.api?.getSpreadsheetPreview !== 'function') {
      this.spreadsheetPreviewError.set('Interactive workbook preview requires a completed server conversion job.');
      this.isPreviewLoading.set(false);
      return;
    }
    this.isPreviewLoading.set(true);
    this.spreadsheetPreviewError.set(null);
    // Load a concise first-rows sample in preview; full dataset downloads or opens in Google Sheets
    this.api.getSpreadsheetPreview(file.batchJobId, remoteFileId, sheetIndex, 0, 25).subscribe({
      next: payload => {
        this.spreadsheetPreview.set(payload);
        const firstRow = payload.sheet?.rows?.[0];
        const firstNonEmpty = firstRow?.cells?.find(c => c.displayText || c.formula) || firstRow?.cells?.[0] || null;
        this.spreadsheetSelectedCell.set(firstNonEmpty);
        this.isPreviewLoading.set(false);
      },
      error: () => {
        this.spreadsheetPreviewError.set('Unable to read the converted workbook for interactive preview.');
        this.isPreviewLoading.set(false);
      }
    });
  }

  handleSpreadsheetLinkClick(event: Event, cell: SpreadsheetPreviewCell, file: FileJobItem): void {
    if (!cell.hyperlinkTarget) return;
    if (cell.hyperlinkKind === 'DOCUMENT') {
      event.preventDefault();
      event.stopPropagation();
      let ref = cell.hyperlinkTarget.replace(/^#/, '');
      const sep = ref.includes('!') ? '!' : (ref.includes('.') ? '.' : '');
      const targetSheet = sep ? ref.split(sep)[0].replace(/^'|'$/g, '') : ref;
      const tabs = this.spreadsheetPreview()?.worksheets || [];
      const found = tabs.find(t => t.name.toLowerCase() === targetSheet.toLowerCase());
      if (found) {
        this.loadSpreadsheetPreviewWindow(file, found.index, 0);
      }
    }
  }

  isSpreadsheetCellHiddenByMerge(rowIdx: number, colIdx: number): boolean {
    const merges = this.spreadsheetPreview()?.sheet?.mergedRegions;
    if (!merges || merges.length === 0) return false;
    for (const mr of merges) {
      if (rowIdx >= mr.firstRow && rowIdx <= mr.lastRow && colIdx >= mr.firstCol && colIdx <= mr.lastCol) {
        return !(rowIdx === mr.firstRow && colIdx === mr.firstCol);
      }
    }
    return false;
  }

  getSpreadsheetCellSpan(rowIdx: number, colIdx: number): { colspan: number; rowspan: number } {
    const merges = this.spreadsheetPreview()?.sheet?.mergedRegions;
    if (!merges || merges.length === 0) return { colspan: 1, rowspan: 1 };
    for (const mr of merges) {
      if (rowIdx === mr.firstRow && colIdx === mr.firstCol) {
        return {
          colspan: Math.max(1, mr.lastCol - mr.firstCol + 1),
          rowspan: Math.max(1, mr.lastRow - mr.firstRow + 1)
        };
      }
    }
    return { colspan: 1, rowspan: 1 };
  }

  getSpreadsheetCellText(cell: SpreadsheetPreviewCell): string {
    if (this.spreadsheetShowFormulas() && cell.formula) {
      return cell.formula;
    }
    return cell.displayText || '';
  }

  readonly activePreviewInspection = computed<InspectedConversionOutput | null>(() => {
    const file = this.previewingFile();
    if (!file) return null;
    return this.postInspections()[file.fileId] || null;
  });

  readonly filteredPreviewContacts = computed<ParsedVcfContact[]>(() => {
    const contacts = this.activePreviewInspection()?.contacts || [];
    const q = this.previewContactsQuery().trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(c => {
      if (c.fullName.toLowerCase().includes(q)) return true;
      if (c.organization?.toLowerCase().includes(q)) return true;
      if (c.title?.toLowerCase().includes(q)) return true;
      if (c.emails.some(e => e.value.toLowerCase().includes(q))) return true;
      if (c.phones.some(p => p.value.toLowerCase().includes(q))) return true;
      return false;
    });
  });

  readonly visiblePreviewContacts = computed<ParsedVcfContact[]>(() => {
    return this.filteredPreviewContacts().slice(0, this.previewContactsLimit());
  });

  readonly visiblePreviewEvents = computed<ParsedIcsEvent[]>(() => {
    const events = this.activePreviewInspection()?.events || [];
    return events.slice(0, this.previewEventsLimit());
  });

  readonly filteredGeoFeatures = computed<GeoFeatureSummary[]>(() => {
    const features = this.activePreviewInspection()?.features || [];
    const q = this.geoLocationsQuery().trim().toLowerCase();
    if (!q) return features;
    return features.filter(f => {
      if (f.label.toLowerCase().includes(q)) return true;
      return Object.entries(f.properties || {}).some(
        ([k, v]) => k.toLowerCase().includes(q) || String(v ?? '').toLowerCase().includes(q)
      );
    });
  });

  readonly visibleGeoFeatures = computed<GeoFeatureSummary[]>(() => {
    return this.filteredGeoFeatures().slice(0, 120);
  });

  readonly selectedGeoFeature = computed<GeoFeatureSummary | null>(() => {
    const features = this.activePreviewInspection()?.features || [];
    if (features.length === 0) return null;
    const idx = this.selectedGeoFeatureIndex();
    if (idx === null) return features[0];
    return features.find(f => f.index === idx) || features[0];
  });

  readonly selectedGeoPropertyEntries = computed<Array<{ key: string; value: string }>>(() => {
    const sel = this.selectedGeoFeature();
    if (!sel || !sel.properties) return [];
    return Object.entries(sel.properties)
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([key, v]) => ({
        key,
        value: typeof v === 'object' ? JSON.stringify(v) : String(v)
      }));
  });

  readonly previewEditorLines = computed<SafeHtml[]>(() => {
    const file = this.previewingFile();
    const raw = this.previewTextContent();
    if (!file || !raw) return [];
    const ext = this.getPreviewEditorFormat(file);
    if (!isEditorPreviewFormat(ext)) return [];
    const lines = buildHighlightedEditorLines(raw, ext);
    return lines.map(fragment =>
      typeof this.sanitizer?.bypassSecurityTrustHtml === 'function'
        ? this.sanitizer.bypassSecurityTrustHtml(fragment)
        : (fragment as unknown as SafeHtml)
    );
  });
  readonly previewArchiveSheets = signal<Array<{ sheetName: string; fileName: string; content: string }>>([]);
  readonly activeArchiveSheetIndex = signal<number>(0);
  readonly selectedArchiveSheet = computed(() => {
    const list = this.previewArchiveSheets();
    if (list.length === 0) return null;
    const idx = this.activeArchiveSheetIndex();
    return list[idx] || list[0] || null;
  });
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
    const dataExts = new Set(['xlsx', 'xls', 'csv', 'ods', 'tsv', 'json', 'yaml', 'yml', 'xml', 'geojson', 'ics', 'vcf', 'srt', 'vtt']);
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
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'file-spreadsheet';
    if (fmt === 'odp') return 'presentation';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'svg', 'avif', 'heic', 'ico', 'gif'].includes(fmt)) return 'image';
    if (fmt === 'xml') return 'file-code';
    if (fmt === 'gpx') return 'land-plot';
    if (fmt === 'kml') return 'earth';
    if (['doc', 'docs', 'docx', 'word', 'pdf', 'txt', 'md', 'markdown', 'ppt', 'pptx', 'powerpoint', 'odt', 'rtf', 'srt', 'vtt', 'vcf', 'epub', 'geojson', 'ics'].includes(fmt)) return fmt;
    return 'file';
  }

  getFormatColorClass(format?: string): string {
    const fmt = (format || 'file').trim().toLowerCase();
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(fmt)) return 'is-archive';
    if (fmt === 'pdf') return 'is-pdf';
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'is-sheet';
    if (['pptx', 'ppt', 'odp', 'powerpoint'].includes(fmt)) return 'is-presentation';
    if (['docx', 'doc', 'odt', 'rtf', 'txt', 'epub', 'word'].includes(fmt)) return 'is-doc';
    if (['md', 'markdown'].includes(fmt)) return 'is-markdown';
    if (fmt === 'json' || fmt === 'geojson') return 'is-json';
    if (fmt === 'html' || fmt === 'htm') return 'is-html';
    if (fmt === 'yaml' || fmt === 'yml' || fmt === 'ics') return 'is-yaml';
    if (fmt === 'xml' || fmt === 'vcf') return 'is-xml';
    if (fmt === 'gpx' || fmt === 'kml') return 'is-geo';
    if (fmt === 'srt') return 'is-srt';
    if (fmt === 'vtt') return 'is-vtt';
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
  private readonly renamedFileIds = new Set<string>();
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

    try {
      effect(() => {
        const pending = this.fileTransfer?.pendingFiles() ?? [];
        if (pending.length > 0) {
          const consumed = this.fileTransfer?.consumePendingFiles() ?? [];
          if (consumed.length > 0) {
            this.onFilesDropped(consumed);
          }
        }
      });
    } catch {}
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'file-converter') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }

    const initialPending = this.fileTransfer?.consumePendingFiles() ?? [];
    if (initialPending.length > 0) {
      this.onFilesDropped(initialPending);
    }

    this.api.getCapabilities().subscribe({
      next: caps => {
        if (caps && caps.length > 0) {
          this.capabilities.set(caps);
          this.ensureValidTargetFormat();
        }
      },
      error: () => {}
    });

    if (typeof window !== 'undefined') {
      try {
        const rawConsent = window.localStorage?.getItem('acklet_fc_platform_consent_v1');
        if (rawConsent) {
          const parsed = JSON.parse(rawConsent) as { expiresAt?: number };
          if (typeof parsed?.expiresAt === 'number' && parsed.expiresAt > Date.now()) {
            this.hasPlatformConsent.set(true);
          } else {
            window.localStorage?.removeItem('acklet_fc_platform_consent_v1');
          }
        } else if (window.sessionStorage?.getItem('acklet_fc_platform_consent') === '1') {
          this.hasPlatformConsent.set(true);
        }
      } catch {}
    }

    this.api.getPlatformStatus?.().subscribe({
      next: status => {
        if (status) {
          this.platformStatus.set(status);
          if (status.google?.connected) {
            this.hasPlatformConsent.set(true);
          }
        }
      },
      error: () => {}
    });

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
    } else if (src.id === 'clipboard') {
      this.closeMenu(true);
      void this.importFromClipboard();
    } else if (src.id === 'dropbox') {
      this.closeMenu(true);
      void this.importFromCloud('dropbox');
    } else if (src.id === 'drive') {
      this.closeMenu(true);
      void this.importFromCloud('drive');
    }
  }

  private async importFromClipboard(): Promise<void> {
    const files = await (this.cloudClipboard?.openImportPicker({
      title: 'Import files from Clipboard',
      acceptExtensions: this.allTestedInputExtensions(),
      multiple: true
    }) ?? Promise.resolve([]));
    if (files.length > 0) {
      this.onFilesDropped(files);
    }
  }

  private async importFromCloud(provider: 'dropbox' | 'drive'): Promise<void> {
    const opts = {
      title: provider === 'drive' ? 'Import files from Google Drive' : 'Import files from Dropbox',
      acceptExtensions: this.allTestedInputExtensions(),
      multiple: true
    };
    const files = provider === 'drive'
      ? await (this.cloudGoogleDrive?.openImportPicker(opts) ?? Promise.resolve([]))
      : await (this.cloudDropbox?.openImportPicker(opts) ?? Promise.resolve([]));
    if (files.length > 0) {
      this.onFilesDropped(files);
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

  onPresetChipSelected(chip: PresetChipItem): void {
    const pair = chip.payload as { source: string; target: string; label: string } | undefined;
    if (pair) {
      this.onSelectPopularPair(pair);
    }
  }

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
    const types = event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [];
    if (types.includes('Files') || (event.dataTransfer?.files?.length ?? 0) > 0) {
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
    this.fileTransfer?.clearDragging();
    const dropped: File[] = [];
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      dropped.push(...Array.from(event.dataTransfer.files));
    } else if (event.dataTransfer?.items && event.dataTransfer.items.length > 0) {
      for (const item of Array.from(event.dataTransfer.items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) dropped.push(f);
        }
      }
    }
    if (dropped.length > 0) {
      this.onFilesDropped(dropped);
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
    const isReplacingOutput = this.currentScreen() === 'output';
    const current = isReplacingOutput ? [] : this.files();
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
      const canonExt = normalizeTargetFormat(ext);
      const allowedExts = this.allTestedInputExtensions();
      const isSupportedExt = allowedExts.includes(ext) || allowedExts.includes(canonExt);
      const caps = this.capabilities();
      const hasTestedTarget = !caps || caps.length === 0
        ? isSupportedExt
        : caps.some(c => {
            const cIn = normalizeTargetFormat(c.inputType);
            const cOut = c.outputType.toLowerCase();
            return cIn === canonExt
              && (c.status === 'tested' || c.status === 'stable')
              && filterAllowedTargetsForSource(canonExt, [cOut]).length > 0;
          });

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

      const fileTargets = caps
        .filter(c => normalizeTargetFormat(c.inputType) === canonExt && (c.status === 'tested' || c.status === 'stable'))
        .map(c => c.outputType.toLowerCase());
      const rawTargets = fileTargets.length > 0 ? fileTargets : (FALLBACK_TESTED_TARGETS[canonExt] || FALLBACK_TESTED_TARGETS[ext] || []);
      const availableTargets = filterAllowedTargetsForSource(canonExt, rawTargets);
      const rec = computeRecommendedTarget([canonExt], availableTargets, caps) || availableTargets[0] || '';
      const initialTarget = (rec && availableTargets.includes(rec)) ? rec : (availableTargets[0] || this.options().targetFormat);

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

      void this.captureFileInputTrace(fileId, file, 'upload');

      // Background structure analysis
      this.api.analyzeDocument(file).subscribe({
        next: report => {
          this.files.update(list => list.map(f => f.fileId === fileId ? { ...f, structureReport: report } : f));
        }
      });

      // Background spreadsheet/CSV metadata inspection (sheets, headers, suggested VCF column mapping)
      if (['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(ext)) {
        this.api.inspectSpreadsheet(file).subscribe({
          next: meta => {
            if (!meta) return;
            this.files.update(list => list.map(f => {
              if (f.fileId !== fileId) return f;
              return { ...f, spreadsheetMeta: meta };
            }));
          }
        });
      }
    }

    if (rejectedErrors.length > 0) {
      this.showToast('error', rejectedErrors[0]);
    }

    if (accepted.length > 0) {
      if (isReplacingOutput) {
        this.preCombineFilesSnapshot = null;
        this.cancelActivePolling();
        this.activeBatchCreateSub?.unsubscribe();
        this.activeBatchCreateSub = undefined;
        this.cancelAllActiveFileSubscriptions();
        this.pendingReadyIds.clear();
        this.revokeBlobUrlsForItems(this.files());
        this.currentBatchJobId.set(null);
        this.zipDownloadUrl.set(null);
        this.postInspections.set({});
        this.inspectionCacheKeys.clear();
        this.previewTextContent.set('');
        this.closePreview();
        this.closeFailurePopup(true);
        this.selectedOutputFileId.set(null);
        this.files.set(accepted);
        this.currentScreen.set('working');
      } else {
        this.files.update(list => [...list, ...accepted]);
        if (this.currentScreen() === 'home') {
          this.currentScreen.set('working');
        }
      }
      this.screenReaderStatus.set(`${accepted.length} files added. Total: ${this.files().length} files.`);
      this.ensureValidTargetFormat();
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
    this.inspectionCacheKeys.delete(fileId);
    this.postInspections.update(curr => {
      if (!(fileId in curr)) return curr;
      const next = { ...curr };
      delete next[fileId];
      return next;
    });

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
    this.renamedFileIds.clear();
    this.pendingReadyIds.clear();
    this.preCombineFilesSnapshot = null;
    if (this.finishAnimationTimer) {
      clearTimeout(this.finishAnimationTimer);
      this.finishAnimationTimer = null;
    }
    if (batchIdToDelete) {
      this.api.deleteBatchJob?.(batchIdToDelete)?.subscribe?.({ error: () => {} });
    }
    this.revokeBlobUrlsForItems(this.files());
    this.files.set([]);
    this.postInspections.set({});
    this.inspectionCacheKeys.clear();
    this.previewTextContent.set('');
    this.revokePdfBlobUrl();
    this.postActionFeedback.set(null);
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
    this.pendingReadyIds.delete(fileId);
    this.inspectionCacheKeys.delete(fileId);
    this.postInspections.update(curr => {
      if (!(fileId in curr)) return curr;
      const next = { ...curr };
      delete next[fileId];
      return next;
    });
    this.previewTextContent.set('');
    this.revokePdfBlobUrl();
    if (this.finishAnimationTimer) {
      clearTimeout(this.finishAnimationTimer);
      this.finishAnimationTimer = null;
    }
    this.files.update(list => list.map(f => f.fileId === fileId
      ? { ...this.clearCardCachedState(f), status: 'converting', progress: 1 }
      : f));
    const targetFormat = item.customOptions?.targetFormat || item.targetFormat || this.options().targetFormat;
    if (item.nativeFile) {
      void this.captureFileInputTrace(fileId, item.nativeFile, `dispatch:${item.sourceFormat}->${targetFormat}`);
    }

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
            this.feedbackCtx?.triggerSuccessEvent('file_convert_success');
            const updated = this.files().find(f => f.fileId === fileId);
            if (updated) {
              void this.validatePostConversionOutputs([updated]);
            }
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
      const opts: ConversionOptions = { ...this.options(), ...item.customOptions, targetFormat, imageCombineMode: 'per-image' };
      const customNames = item.originalFileName && item.originalFileName !== item.nativeFile.name
        ? [item.originalFileName]
        : undefined;
      const createSub = this.api.createBatchJob([item.nativeFile], opts, undefined, customNames).subscribe({
        next: batchJob => {
          this.activeFileSubs.delete(fileId);
          if (this.cancelledFileIds.has(fileId) || !this.files().some(f => f.fileId === fileId)) {
            this.isConverting.set(false);
            this.api.deleteBatchJob?.(batchJob.jobId)?.subscribe?.({ error: () => {} });
            return;
          }
          const remoteFileId = batchJob.files?.[0]?.fileId;
          this.files.update(list => list.map(f => f.fileId === fileId
            ? {
                ...f,
                batchJobId: batchJob.jobId,
                outputFileId: remoteFileId || f.outputFileId,
                inputSha256: batchJob.files?.[0]?.inputSha256 ?? f.inputSha256
              }
            : f));
          this.currentBatchJobId.set(batchJob.jobId);
          this.zipDownloadUrl.set(batchJob.zipDownloadUrl || null);
          this.pollServerBatchJob(batchJob.jobId, new Set([fileId]));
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
        const tgt = (event.options.targetFormat || f.targetFormat || '').toLowerCase();
        const merged = { ...(f.customOptions || {}), ...event.options };
        return {
          ...f,
          customOptions: pruneApplicableCustomOptions(f.sourceFormat, tgt, merged, f.structureReport?.hasScannedPages)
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
        return {
          ...f,
          targetFormat: tgt,
          customOptions: pruneApplicableCustomOptions(f.sourceFormat, tgt, f.customOptions, f.structureReport?.hasScannedPages),
          status: f.status === 'failed' && f.errorCode === 'UNSUPPORTED_PAIR' ? 'queued' : f.status,
          errorCode: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorCode,
          errorMessage: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorMessage
        };
      }
      return f;
    }));
  }

  onApplyTargetToAll(event: { sourceFormat: string; targetFormat: string }): void {
    const src = normalizeTargetFormat(event.sourceFormat || '');
    const tgt = event.targetFormat.toLowerCase();
    this.files.update(list => list.map(f => {
      if (normalizeTargetFormat(f.sourceFormat || '') === src || src === '') {
        return {
          ...f,
          targetFormat: tgt,
          customOptions: pruneApplicableCustomOptions(f.sourceFormat, tgt, f.customOptions, f.structureReport?.hasScannedPages),
          status: f.status === 'failed' && f.errorCode === 'UNSUPPORTED_PAIR' ? 'queued' : f.status,
          errorCode: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorCode,
          errorMessage: f.errorCode === 'UNSUPPORTED_PAIR' ? undefined : f.errorMessage
        };
      }
      return f;
    }));
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (typeof prefill['targetFormat'] === 'string') {
      const target = normalizeTargetFormat(prefill['targetFormat']);
      this.options.update(o => ({ ...o, targetFormat: target }));
    }
  }

  private ensureValidTargetFormat(): void {
    const list = this.files();
    if (list.length === 0) return;
    const exts = list.map(f => normalizeTargetFormat(f.sourceFormat || ''));
    const commonTargets = computeCommonTestedTargets(exts, this.capabilities());
    if (commonTargets.length === 0) return;

    const currentTarget = normalizeTargetFormat(this.options().targetFormat || '');
    if (!commonTargets.includes(currentTarget)) {
      // Pick best recommended target
      const best = computeRecommendedTarget(exts, commonTargets, this.capabilities()) || commonTargets[0];
      this.options.update(opt => ({ ...opt, targetFormat: best }));
    }
  }

  onImageCombineModeChange(mode: 'per-image' | 'combine'): void {
    this.options.update(o => ({ ...o, imageCombineMode: mode }));
    this.screenReaderStatus.set(
      mode === 'combine'
        ? 'All images will be combined into one document in card order.'
        : 'Each image will be converted into its own separate document.'
    );
  }

  onReorderFile(event: { fileId: string; direction: 'up' | 'down' }): void {
    if (this.isConverting()) return;
    const list = [...this.files()];
    const idx = list.findIndex(f => f.fileId === event.fileId);
    if (idx < 0) return;
    const targetIdx = event.direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(targetIdx, 0, moved);
    this.files.set(list);
    this.screenReaderStatus.set(`Moved ${moved.originalFileName} to position ${targetIdx + 1} of ${list.length}.`);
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
    this.postInspections.set({});
    this.inspectionCacheKeys.clear();
    this.previewTextContent.set('');
    this.revokePdfBlobUrl();
    this.currentBatchJobId.set(null);
    this.zipDownloadUrl.set(null);
    this.isConverting.set(true);

    const targetFormat = this.options().targetFormat.toLowerCase();
    const pending = this.files().filter(f => f.status === 'queued' || f.status === 'failed');
    const pendingIds = new Set(pending.map(p => p.fileId));
    this.files.update(list => list.map(f => pendingIds.has(f.fileId) ? this.clearCardCachedState(f) : f));
    for (const p of pending) {
      if (p.nativeFile) {
        const pTarget = p.customOptions?.targetFormat || p.targetFormat || targetFormat;
        void this.captureFileInputTrace(p.fileId, p.nativeFile, `batch:${p.sourceFormat}->${pTarget}`);
      }
    }

    const isImageOutputFromDoc = pending.some(f => {
      const src = (f.sourceFormat || '').toLowerCase();
      const tgt = (f.customOptions?.targetFormat || f.targetFormat || targetFormat).toLowerCase();
      return (src === 'pdf' || src === 'docx' || src === 'pptx' || src === 'odp') && ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'avif', 'tiff'].includes(tgt);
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
          return { ...f, status: 'converting', processingStage: 'UPLOADING', progress: 1 };
        }
        return f;
      }));

      const uploadItems = serverItems.filter((s): s is FileJobItem & { nativeFile: File } => Boolean(s.nativeFile));
      const fileTargets: Record<string, string> = {};
      const customNames: string[] = [];
      let hasCustomNames = false;
      uploadItems.forEach((s, idx) => {
        const chosen = (s.customOptions?.targetFormat || s.targetFormat || targetFormat).toLowerCase();
        const uploadName = s.originalFileName || s.nativeFile.name;
        if (uploadName !== s.nativeFile.name) hasCustomNames = true;
        customNames.push(uploadName);
        fileTargets[uploadName] = chosen;
        fileTargets[String(idx)] = chosen;
      });

      const singleServerCustom = serverItems.length === 1 ? (serverItems[0].customOptions || {}) : {};
      const effectiveBatchOptions: ConversionOptions = {
        ...this.options(),
        ...singleServerCustom,
        targetFormat: serverItems.length === 1 && (serverItems[0].customOptions?.targetFormat || serverItems[0].targetFormat)
          ? (serverItems[0].customOptions?.targetFormat || serverItems[0].targetFormat)
          : this.options().targetFormat
      };

      this.activeBatchCreateSub?.unsubscribe();
      this.activeBatchCreateSub = this.api.createBatchJob(
        uploadFiles,
        effectiveBatchOptions,
        fileTargets,
        hasCustomNames ? customNames : undefined
      ).subscribe({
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

          // Cancel any item removed while POST /jobs was in flight (skip combined image placeholder outputs)
          for (const remote of batchJob.files || []) {
            const isCombinedRemote = effectiveBatchOptions.imageCombineMode === 'combine'
              && Boolean(remote.originalFileName?.startsWith('combined-images.'));
            const stillPresent = isCombinedRemote || activeRemaining.some(f => f.originalFileName === remote.originalFileName);
            if (!stillPresent) {
              this.api.cancelBatchFile?.(batchJob.jobId, remote.fileId)?.subscribe?.({ error: () => {} });
            }
          }

          let trackedServerIds = new Set(serverItems.map(s => s.fileId));
          const remoteFiles = batchJob.files || [];

          if (effectiveBatchOptions.imageCombineMode === 'combine' && remoteFiles.length > 0 && remoteFiles.length < serverItems.length) {
            const combinedByTarget = new Map<string, any>();
            for (const rf of remoteFiles) {
              if (rf.originalFileName?.startsWith('combined-images.')) {
                combinedByTarget.set((rf.targetFormat || '').toLowerCase(), rf);
              }
            }
            if (combinedByTarget.size > 0) {
              this.preCombineFilesSnapshot = this.files().map(item => this.clearCardCachedState(item));
              const seenTargets = new Set<string>();
              const nextTracked = new Set<string>();
              this.files.update(list => {
                const updatedList: FileJobItem[] = [];
                for (const f of list) {
                  if (!trackedServerIds.has(f.fileId)) {
                    updatedList.push(f);
                    continue;
                  }
                  const tgt = (f.customOptions?.targetFormat || f.targetFormat || targetFormat).toLowerCase();
                  const combinedRemote = combinedByTarget.get(tgt);
                  if (combinedRemote) {
                    if (!seenTargets.has(tgt)) {
                      seenTargets.add(tgt);
                      nextTracked.add(f.fileId);
                      updatedList.push({
                        ...f,
                        originalFileName: combinedRemote.originalFileName,
                        sanitizedFileName: combinedRemote.sanitizedFileName,
                        targetFormat: combinedRemote.targetFormat || tgt,
                        sizeBytes: combinedRemote.sizeBytes ?? f.sizeBytes,
                        batchJobId: batchJob.jobId,
                        outputFileId: combinedRemote.fileId,
                        inputSha256: combinedRemote.inputSha256 ?? f.inputSha256
                      });
                    }
                  } else {
                    const matchedIdx = serverItems.findIndex(s => s.fileId === f.fileId);
                    const rf = remoteFiles.find(r => r.originalFileName === f.originalFileName)
                      || (matchedIdx >= 0 ? remoteFiles[matchedIdx] : undefined);
                    nextTracked.add(f.fileId);
                    updatedList.push({
                      ...f,
                      batchJobId: batchJob.jobId,
                      outputFileId: rf?.fileId || f.outputFileId,
                      inputSha256: rf?.inputSha256 ?? f.inputSha256
                    });
                  }
                }
                return updatedList;
              });
              trackedServerIds = nextTracked;
            }
          } else {
            this.files.update(list => list.map(f => {
              if (!trackedServerIds.has(f.fileId)) {
                return f;
              }
              const matchedIdx = serverItems.findIndex(s => s.fileId === f.fileId);
              const remote = remoteFiles.find(rf => rf.originalFileName === f.originalFileName)
                || (matchedIdx >= 0 ? remoteFiles[matchedIdx] : undefined);
              return {
                ...f,
                batchJobId: batchJob.jobId,
                outputFileId: remote?.fileId || f.outputFileId,
                inputSha256: remote?.inputSha256 ?? f.inputSha256
              };
            }));
          }

          this.currentBatchJobId.set(batchJob.jobId);
          this.zipDownloadUrl.set(batchJob.zipDownloadUrl || null);
          this.pollServerBatchJob(batchJob.jobId, trackedServerIds);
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

  private pollServerBatchJob(jobId: string, targetFileIds?: Set<string>): void {
    let attempts = 0;
    let latestVersion = 0;
    const startedAt = Date.now();
    let lastProgressAt = startedAt;
    let lastStateSignature = '';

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

          const stateSig = (job.files || [])
            .map((rf: any) => `${rf.fileId || ''}:${rf.status || ''}:${rf.processingStage || ''}:${rf.progress ?? 0}:${rf.attempts ?? 0}`)
            .join('|');
          if (stateSig && stateSig !== lastStateSignature) {
            lastStateSignature = stateSig;
            lastProgressAt = Date.now();
          }

          if (job.files && job.files.length > 0) {
            const singleCombinedRemote = (this.options().imageCombineMode ?? 'per-image') === 'combine'
              && job.files.length === 1
              && Boolean(job.files[0].originalFileName?.startsWith('combined-images.'));
            if (singleCombinedRemote && this.files().length > 1) {
              if (!this.preCombineFilesSnapshot) {
                this.preCombineFilesSnapshot = this.files().map(item => this.clearCardCachedState(item));
              }
              const comb = job.files[0];
              const base = this.files().find(f => !targetFileIds || targetFileIds.has(f.fileId)) || this.files()[0];
              const combStatus = (comb.status || '').toUpperCase();
              let mappedCombStatus: FileItemStatus = base.status;
              if (combStatus === 'COMPLETED' || combStatus === 'DONE') {
                this.pendingReadyIds.add(base.fileId);
                mappedCombStatus = 'converting';
              } else if (combStatus === 'PROCESSING' || combStatus === 'PENDING' || combStatus === 'QUEUED') {
                mappedCombStatus = 'converting';
              } else if (combStatus === 'FAILED' || combStatus === 'TIMED_OUT') {
                this.pendingReadyIds.delete(base.fileId);
                mappedCombStatus = 'failed';
              }
              this.files.set([{
                ...base,
                originalFileName: comb.originalFileName || base.originalFileName,
                sanitizedFileName: this.renamedFileIds.has(base.fileId)
                  ? base.sanitizedFileName
                  : (comb.sanitizedFileName || base.sanitizedFileName),
                targetFormat: comb.targetFormat || base.targetFormat,
                sizeBytes: comb.sizeBytes ?? base.sizeBytes,
                outputFileId: comb.fileId || base.outputFileId,
                batchJobId: job.jobId,
                status: mappedCombStatus,
                processingStage: comb.processingStage || base.processingStage,
                progress: this.pendingReadyIds.has(base.fileId) ? 100 : Math.min(comb.progress || 0, 95),
                downloadUrl: comb.downloadUrl || undefined,
                convertedSizeBytes: comb.convertedSizeBytes ?? undefined,
                inputSha256: comb.inputSha256 ?? base.inputSha256,
                outputSha256: comb.outputSha256 ?? undefined,
                pageCount: comb.outputPageCount ?? undefined,
                structureReport: comb.structureReport ?? base.structureReport,
                compatibilityReport: comb.compatibilityReport ?? undefined,
                errorCode: comb.errorCode ?? undefined,
                errorMessage: comb.errorMessage
              }]);
            } else {
            this.files.update(list => {
              const scopedItems = targetFileIds
                ? list.filter(item => targetFileIds.has(item.fileId))
                : list;
              return list.map(f => {
                if (targetFileIds && !targetFileIds.has(f.fileId)) {
                  return f;
                }
                const scopedIdx = scopedItems.findIndex(item => item.fileId === f.fileId);
                const remote =
                  (f.outputFileId ? job.files.find((rf: any) => rf.fileId === f.outputFileId) : undefined) ||
                  (scopedItems.length === 1 && job.files.length === 1 ? job.files[0] : undefined) ||
                  job.files.find((rf: any) => rf.originalFileName === f.originalFileName) ||
                  (scopedIdx >= 0 ? job.files[scopedIdx] : undefined);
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

                  return {
                    ...f,
                    outputFileId: remote.fileId || f.outputFileId,
                    batchJobId: job.jobId,
                    sanitizedFileName: this.renamedFileIds.has(f.fileId)
                      ? f.sanitizedFileName
                      : (remote.sanitizedFileName || f.sanitizedFileName),
                    status: mappedStatus,
                    processingStage: remote.processingStage || f.processingStage,
                    progress: this.pendingReadyIds.has(f.fileId) ? 100 : Math.min(remote.progress || 0, 95),
                    downloadUrl: remote.downloadUrl || undefined,
                    convertedSizeBytes: remote.convertedSizeBytes ?? undefined,
                    inputSha256: remote.inputSha256 ?? f.inputSha256,
                    outputSha256: remote.outputSha256 ?? undefined,
                    pageCount: remote.outputPageCount ?? undefined,
                    structureReport: remote.structureReport ?? f.structureReport,
                    compatibilityReport: remote.compatibilityReport ?? undefined,
                    errorCode: remote.errorCode ?? undefined,
                    errorMessage: remote.errorMessage
                  };
                }
                return f;
              });
            });
            }
          }

          const isJobFinished = job.status === 'COMPLETED' || job.status === 'DONE' || job.status === 'FAILED' || job.status === 'CANCELLED';
          const scopedList = targetFileIds
            ? this.files().filter(f => targetFileIds.has(f.fileId))
            : this.files();
          const allFilesDone = scopedList.length > 0 && scopedList.every(f => f.status === 'ready' || f.status === 'failed' || this.pendingReadyIds.has(f.fileId));
          const now = Date.now();
          const hasStalledOut = !isJobFinished && !allFilesDone && (
            now - lastProgressAt >= 25_000 ||
            now - startedAt >= 45_000 ||
            attempts > 45
          );

          if (hasStalledOut) {
            stopPolling();
            this.failStuckBatchFiles(jobId, 'Something went wrong while converting this file. Please try again.');
            return;
          }

          if (isJobFinished || allFilesDone) {
            stopPolling();
            this.finalizeWithSmoothProgress(job.status === 'CANCELLED');
          } else {
            scheduleNext();
          }
        },
        error: () => {
          stopPolling();
          this.failStuckBatchFiles(jobId, 'Something went wrong while converting this file. Please try again.');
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

  private failStuckBatchFiles(jobId?: string, failureMessage = 'Something went wrong while converting this file. Please try again.'): void {
    if (jobId) {
      this.api.deleteBatchJob?.(jobId)?.subscribe?.({ error: () => {} });
    }
    const readySet = new Set(this.pendingReadyIds);
    this.pendingReadyIds.clear();

    this.files.update(list => list.map(f => {
      if (readySet.has(f.fileId)) {
        return { ...f, status: 'ready', progress: 100 };
      }
      if (f.status === 'converting') {
        return {
          ...f,
          status: 'failed',
          progress: 0,
          errorCode: 'TEMPORARY_FAILURE',
          errorMessage: failureMessage
        };
      }
      return f;
    }));

    this.isConverting.set(false);
    const failedItems = this.files().filter(f => f.status === 'failed');
    if (this.files().some(f => f.status === 'ready')) {
      this.currentScreen.set('output');
      void this.validatePostConversionOutputs(this.files().filter(f => f.status === 'ready'));
    }
    if (failedItems.length > 0) {
      this.screenReaderStatus.set(failureMessage);
      this.openFailurePopup(failedItems);
    }
  }

  private finalizeWithSmoothProgress(batchCancelled: boolean): void {
    const commitFinalState = () => {
      this.finishAnimationTimer = null;
      const readySet = new Set(this.pendingReadyIds);
      this.pendingReadyIds.clear();
      this.files.update(list => list.map(f => {
        if (readySet.has(f.fileId)) {
          return { ...f, status: 'ready', progress: 100 };
        }
        if (f.status === 'converting' && !batchCancelled) {
          return {
            ...f,
            status: 'failed',
            progress: 0,
            errorCode: 'TEMPORARY_FAILURE',
            errorMessage: 'Something went wrong while converting this file. Please try again.'
          };
        }
        return f;
      }));
      this.isConverting.set(false);
      this.screenReaderStatus.set('Conversion completed.');
      const failedItems = this.files().filter(f => f.status === 'failed');
      if (this.files().some(f => f.status === 'ready')) {
        this.currentScreen.set('output');
        void this.validatePostConversionOutputs(this.files().filter(f => f.status === 'ready'));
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
    this.feedbackCtx?.triggerSuccessEvent('file_download_success');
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
    const baseUrl = this.resolveOutputDownloadUrl(file);
    if (!baseUrl) return;

    let downloadHref = baseUrl;
    if (!baseUrl.startsWith('blob:') && !baseUrl.startsWith('data:')) {
      const cleaned = baseUrl.replace(/([?&])filename=[^&]*(&|$)/, (_, p1, p2) => (p1 === '?' && p2 === '&' ? '?' : p2 === '&' ? p1 : ''));
      const sep = cleaned.includes('?') ? '&' : '?';
      downloadHref = `${cleaned}${sep}filename=${encodeURIComponent(filename)}`;
    }

    if (typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = downloadHref;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }

  onRenameFile(event: { fileId: string; newBaseName: string }): void {
    const trimmed = event.newBaseName.trim().replace(/[/\\]/g, '').replace(/\.\./g, '');
    if (!trimmed) return;
    this.renamedFileIds.add(event.fileId);
    let updatedItem: FileJobItem | undefined;
    this.files.update(list => list.map(f => {
      if (f.fileId === event.fileId) {
        const ext = f.originalFileName.includes('.') ? f.originalFileName.substring(f.originalFileName.lastIndexOf('.')) : '';
        updatedItem = {
          ...f,
          sanitizedFileName: trimmed,
          originalFileName: `${trimmed}${ext}`
        };
        return updatedItem;
      }
      return f;
    }));
    if (updatedItem) {
      if (this.previewingFile()?.fileId === event.fileId) {
        this.previewingFile.set(updatedItem);
      }
      const jobId = updatedItem.batchJobId || this.currentBatchJobId();
      const remoteFileId = updatedItem.outputFileId || updatedItem.fileId;
      if (jobId && remoteFileId && updatedItem.runtime !== 'browser') {
        this.api.renameBatchFile?.(jobId, remoteFileId, this.getOutputDisplayName(updatedItem))?.subscribe?.({ error: () => {} });
      }
    }
    this.screenReaderStatus.set(`File renamed to ${trimmed}`);
  }

  getPreviewBaseName(file: FileJobItem): string {
    const display = this.getOutputDisplayName(file);
    const dotIdx = display.lastIndexOf('.');
    return dotIdx > 0 ? display.substring(0, dotIdx) : display;
  }

  startPreviewNameEdit(file: FileJobItem): void {
    this.previewEditNameValue.set(this.getPreviewBaseName(file));
    this.previewNameError.set('');
    this.isEditingPreviewName.set(true);
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const input = document.querySelector('.preview-name-input') as HTMLInputElement | null;
        input?.focus();
        input?.select();
      }, 0);
    }
  }

  cancelPreviewNameEdit(): void {
    this.isEditingPreviewName.set(false);
    this.previewNameError.set('');
  }

  onPreviewNameInputChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.previewEditNameValue.set(val);
    if (this.previewNameError() && val.trim().length > 0) {
      this.previewNameError.set('');
    }
  }

  savePreviewName(file: FileJobItem): void {
    const trimmed = this.previewEditNameValue().trim();
    if (!trimmed) {
      this.previewNameError.set('File name cannot be empty');
      return;
    }
    this.onRenameFile({ fileId: file.fileId, newBaseName: trimmed });
    this.isEditingPreviewName.set(false);
    this.previewNameError.set('');
  }

  goBackToWorkspace(): void {
    this.cancelActivePolling();
    this.activeBatchCreateSub?.unsubscribe();
    this.activeBatchCreateSub = undefined;
    this.customizingFileId.set(null);
    this.previewingFile.set(null);
    this.failurePopupFiles.set([]);
    this.isClosingFailurePopup.set(false);
    this.selectedOutputFileId.set(null);
    this.pendingConsentAction.set(null);
    this.postActionFeedback.set(null);
    this.postInspections.set({});
    this.inspectionCacheKeys.clear();
    this.previewTextContent.set('');
    this.revokePdfBlobUrl();
    this.currentBatchJobId.set(null);
    this.zipDownloadUrl.set(null);
    this.pendingReadyIds.clear();
    this.closeDownloadSaveDropdown(true);
    this.outputSearchQuery.set('');
    this.files.update(list => list.map(f => ({
      ...this.clearCardCachedState(f),
      status: f.status === 'ready' || f.status === 'converting' ? 'queued' : f.status,
      progress: 0
    })));
    this.currentScreen.set(this.files().length > 0 ? 'working' : 'home');
  }

  goBackToMain(): void {
    this.clearAll();
  }

  onConvertAgain(fileId?: string): void {
    this.cancelActivePolling();
    this.activeBatchCreateSub?.unsubscribe();
    this.activeBatchCreateSub = undefined;
    this.previewingFile.set(null);
    this.failurePopupFiles.set([]);
    this.isClosingFailurePopup.set(false);
    this.selectedOutputFileId.set(null);
    this.pendingConsentAction.set(null);
    this.postActionFeedback.set(null);
    this.previewTextContent.set('');
    this.revokePdfBlobUrl();
    this.currentBatchJobId.set(null);
    this.zipDownloadUrl.set(null);
    const isRestoringCombinedCard = Boolean(
      this.preCombineFilesSnapshot
      && this.preCombineFilesSnapshot.length > 1
      && (!fileId || (this.files().length === 1 && this.files()[0].fileId === fileId))
    );
    if (isRestoringCombinedCard) {
      this.pendingReadyIds.clear();
      this.postInspections.set({});
      this.inspectionCacheKeys.clear();
      const restored = this.preCombineFilesSnapshot!.map(item => ({
        ...this.clearCardCachedState(item),
        status: 'queued' as const,
        progress: 0
      }));
      this.preCombineFilesSnapshot = null;
      this.files.set(restored);
    } else if (fileId) {
      this.pendingReadyIds.delete(fileId);
      this.inspectionCacheKeys.delete(fileId);
      this.postInspections.update(curr => {
        if (!(fileId in curr)) return curr;
        const next = { ...curr };
        delete next[fileId];
        return next;
      });
      this.files.update(list => list.map(f => f.fileId === fileId ? { ...this.clearCardCachedState(f), status: 'queued', progress: 0 } : f));
    } else {
      this.pendingReadyIds.clear();
      this.postInspections.set({});
      this.inspectionCacheKeys.clear();
      this.files.update(list => list.map(f => ({ ...this.clearCardCachedState(f), status: 'queued', progress: 0 })));
    }
    this.currentScreen.set('working');
  }

  private clearCardCachedState(item: FileJobItem): FileJobItem {
    if (item.downloadUrl && item.downloadUrl.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(item.downloadUrl);
      } catch {}
    }
    const baseName = item.originalFileName && item.originalFileName.includes('.')
      ? item.originalFileName.substring(0, item.originalFileName.lastIndexOf('.'))
      : (item.sanitizedFileName || item.originalFileName || '');
    return {
      ...item,
      batchJobId: undefined,
      outputFileId: undefined,
      downloadUrl: undefined,
      convertedSizeBytes: undefined,
      outputSha256: undefined,
      pageCount: undefined,
      compatibilityReport: undefined,
      archiveSheetNames: undefined,
      sanitizedFileName: this.renamedFileIds.has(item.fileId) ? item.sanitizedFileName : baseName,
      processingStage: undefined,
      errorCode: undefined,
      errorMessage: undefined
    };
  }

  private revokeBlobUrlsForItems(items: FileJobItem[]): void {
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
    for (const item of items) {
      if (item.downloadUrl && item.downloadUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(item.downloadUrl);
        } catch {}
      }
    }
  }

  private async captureFileInputTrace(fileId: string, file: File, stage: string): Promise<void> {
    try {
      const trace = await traceInputFile(file);
      const current = this.files().find(f => f.fileId === fileId);
      if (current?.inputSha256 && current.inputSha256 !== trace.sha256) {
        console.warn('[FileConverter] Input SHA-256 changed between upload and dispatch', {
          fileId,
          stage,
          fileName: trace.fileName,
          previousSha256: current.inputSha256,
          currentSha256: trace.sha256
        });
      }
      console.info('[FileConverter] Input file trace', {
        stage,
        fileId,
        fileName: trace.fileName,
        sizeBytes: trace.sizeBytes,
        sha256: trace.sha256,
        first200Bytes: trace.first200Bytes
      });
      this.files.update(list => list.map(f => f.fileId === fileId
        ? { ...f, inputSha256: trace.sha256, inputPreview200: trace.first200Bytes }
        : f));
    } catch {
      // Non-fatal in minimal test environments without File bytes APIs
    }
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

  openPreview(fileId: string, initialMode: 'structured' | 'code' = 'structured'): void {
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
    this.cancelPreviewNameEdit();
    this.isClosingPreview.set(false);
    this.pendingConsentAction.set(null);
    this.postActionFeedback.set(null);
    this.previewStageMode.set(initialMode);
    this.previewContactsQuery.set('');
    this.previewContactsLimit.set(100);
    this.previewEventsLimit.set(60);
    this.selectedGeoFeatureIndex.set(null);
    this.geoLocationsQuery.set('');
    this.platformButtonStates.set({});
    this.previewHtmlContent.set('');
    this.previewMarkdownContent.set('');
    this.previewTextContent.set('');
    this.previewArchiveSheets.set([]);
    this.activeArchiveSheetIndex.set(0);
    this.isTxtTruncated.set(false);
    this.previewCodeWrap.set(false);
    this.previewCodeCopied.set(false);
    this.showCompatibilityDetails.set(false);
    this.spreadsheetPreview.set(null);
    this.spreadsheetPreviewError.set(null);
    this.spreadsheetShowFormulas.set(false);
    this.spreadsheetSelectedCell.set(null);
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
    if (this.isSpreadsheetWorkbookPreviewFormat(targetExt) && file.batchJobId) {
      this.loadSpreadsheetPreviewWindow(file, 0, 0);
      return;
    }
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
          this.previewHtmlContent.set(this.sanitizeHtmlForPreview(text));
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.previewHtmlContent.set(this.sanitizeHtmlForPreview('<p>Unable to load preview.</p>'));
          this.isPreviewLoading.set(false);
        });
    } else if (['md', 'markdown'].includes(targetExt)) {
      this.isPreviewLoading.set(true);
      fetch(downloadEndpoint)
        .then(res => res.text())
        .then(text => {
          this.previewTextContent.set(text);
          const rendered = this.renderMarkdownSafely(text);
          this.previewMarkdownContent.set(
            typeof this.sanitizer?.bypassSecurityTrustHtml === 'function'
              ? this.sanitizer.bypassSecurityTrustHtml(rendered)
              : rendered
          );
          this.isPreviewLoading.set(false);
        })
        .catch(() => {
          this.previewTextContent.set('');
          this.previewMarkdownContent.set('');
          this.isPreviewLoading.set(false);
        });
    } else {
      const editorExt = this.getPreviewEditorFormat(file);
      if (this.isArchiveDelimitedOutput(file) || isEditorPreviewFormat(editorExt)) {
        const MAX_BYTES = 200 * 1024;
        const existingInspection = this.postInspections()[file.fileId];
        if (!this.isArchiveDelimitedOutput(file) && isPostConversionActionFormat(editorExt) && existingInspection && existingInspection.status !== 'validating' && existingInspection.rawText) {
          const fullText = existingInspection.rawText;
          if (fullText.length > MAX_BYTES) {
            this.previewTextContent.set(fullText.slice(0, MAX_BYTES));
            this.isTxtTruncated.set(true);
          } else {
            this.previewTextContent.set(fullText);
            this.isTxtTruncated.set(false);
          }
          this.isPreviewLoading.set(false);
          return;
        }
        this.isPreviewLoading.set(true);
        fetch(downloadEndpoint, { cache: 'no-store' })
          .then(async res => {
            if (!res.ok) {
              throw new Error(`HTTP ${res.status}`);
            }
            const buf = await res.arrayBuffer();
            const bytes = new Uint8Array(buf);
            const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04;
            if (isZip) {
              const JSZip = (await import('jszip')).default;
              const zip = await JSZip.loadAsync(buf);
              const extracted: Array<{ sheetName: string; fileName: string; content: string }> = [];
              for (const entryName of Object.keys(zip.files)) {
                const entry = zip.files[entryName];
                if (entry.dir) continue;
                const lower = entryName.toLowerCase();
                if (!lower.endsWith('.csv') && !lower.endsWith('.tsv')) continue;
                const content = await entry.async('string');
                const base = entryName.split('/').pop() || entryName;
                const sheetName = base.replace(/\.[^/.]+$/, '');
                extracted.push({ sheetName, fileName: base, content });
              }
              if (extracted.length > 0) {
                this.previewArchiveSheets.set(extracted);
                this.activeArchiveSheetIndex.set(0);
                this.applyPreviewTextSample(extracted[0].content, editorExt, MAX_BYTES);
                this.files.update(list => list.map(f => f.fileId === file.fileId
                  ? { ...f, archiveSheetNames: extracted.map(s => s.sheetName) }
                  : f));
                this.isPreviewLoading.set(false);
                return;
              }
            }
            const fullText = new TextDecoder('utf-8', { fatal: false }).decode(buf);
            if (buf.byteLength > MAX_BYTES) {
              const sliced = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, MAX_BYTES));
              this.applyPreviewTextSample(sliced, editorExt, MAX_BYTES, true);
            } else {
              this.applyPreviewTextSample(fullText, editorExt, MAX_BYTES, false);
            }
            if (isPostConversionActionFormat(editorExt)) {
              this.storePostInspection(file, editorExt, fullText);
            }
            this.isPreviewLoading.set(false);
          })
          .catch(() => {
            this.previewTextContent.set('');
            this.previewArchiveSheets.set([]);
            this.isTxtTruncated.set(false);
            if (isPostConversionActionFormat(editorExt)) {
              this.storePostInspectionError(file, editorExt, 'Could not read or validate this converted output.');
            }
            this.isPreviewLoading.set(false);
          });
      }
    }
  }

  selectPreviewArchiveSheet(index: number): void {
    const sheets = this.previewArchiveSheets();
    if (index < 0 || index >= sheets.length) return;
    const MAX_BYTES = 200 * 1024;
    const selected = sheets[index];
    this.activeArchiveSheetIndex.set(index);
    this.previewCodeCopied.set(false);
    this.applyPreviewTextSample(selected.content, 'csv', MAX_BYTES);
  }

  private applyPreviewTextSample(raw: string, ext: string, maxBytes: number, alreadyTruncated = false): void {
    let sample = raw.length > maxBytes ? raw.slice(0, maxBytes) : raw;
    let truncated = alreadyTruncated || raw.length > maxBytes;
    if (ext === 'csv' || ext === 'tsv') {
      const lines = sample.split(/\r?\n/);
      if (lines.length > 25) {
        sample = lines.slice(0, 25).join('\n');
        truncated = true;
      }
    }
    this.previewTextContent.set(sample);
    this.isTxtTruncated.set(truncated);
  }

  downloadActiveArchiveSheet(file: FileJobItem): void {
    const sheet = this.selectedArchiveSheet();
    if (!sheet || typeof document === 'undefined' || typeof URL === 'undefined') return;
    const ext = this.getPreviewEditorFormat(file);
    const mime = ext === 'tsv' ? 'text/tab-separated-values;charset=utf-8' : 'text/csv;charset=utf-8';
    const blob = new Blob([sheet.content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sheet.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  isEditorPreview(format?: string): boolean {
    return isEditorPreviewFormat(format);
  }

  togglePreviewCodeWrap(): void {
    this.previewCodeWrap.update(v => !v);
  }

  async copyPreviewCodeContent(): Promise<void> {
    const text = this.previewTextContent();
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      this.previewCodeCopied.set(true);
      if (this.previewCopyTimer) clearTimeout(this.previewCopyTimer);
      this.previewCopyTimer = setTimeout(() => this.previewCodeCopied.set(false), 1800);
    } catch {
      this.showToast('error', tKey('file-converter.converter.couldNotCopyContentToClipboard'));
    }
  }

  sanitizeHtmlForPreview(rawHtml: string): SafeHtml {
    if (!rawHtml) return '';
    // Keep layout styles and safe embedded data:image/* assets intact inside the sandbox="" iframe
    // (Angular's default URL sanitizer rewrites data:image/... URIs to unsafe:data:...).
    let cleaned = rawHtml
      .replace(/<\s*(script|noscript|iframe|object|embed|applet|base|form)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
      .replace(/<\s*(script|noscript|iframe|object|embed|applet|base|form)\b[^>]*\/?>/gi, '')
      .replace(/<\s*meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src|action|formaction)\s*=\s*(["'])\s*(?:javascript|vbscript):[\s\S]*?\2/gi, '$1=$2#$2');
    return typeof this.sanitizer?.bypassSecurityTrustHtml === 'function'
      ? this.sanitizer.bypassSecurityTrustHtml(cleaned)
      : cleaned;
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
      // Tokenize safe embedded data-URI images before inline emphasis/link passes so alt text never gets corrupted
      const imgTokens: string[] = [];
      s = s.replace(/!\[([^\]]*)\]\((data:image\/(?:png|x-png|jpeg|pjpeg|jpg|gif|webp|bmp|tiff|avif|ico);base64,[A-Za-z0-9+/=\s]+)(?:\s+&quot;[^&]*&quot;)?\)/gi, (_m, alt, dataUrl) => {
        const token = `\u0000IMG${imgTokens.length}\u0000`;
        const cleanDataUrl = String(dataUrl).replace(/\s+/g, '');
        imgTokens.push(`<img src="${cleanDataUrl}" alt="${alt}" style="display:block;max-width:100%;height:auto;border-radius:6px;margin:0.5rem 0;" />`);
        return token;
      });
      s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
      s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
      s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
      s = s.replace(/&lt;u&gt;([^&<]+?)&lt;\/u&gt;/g, '<u>$1</u>');
      s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
        const trimmedHref = String(href).trim();
        if (/^(https?:\/\/|mailto:)/i.test(trimmedHref)) {
          return `<a href="${trimmedHref}" target="_blank" rel="noopener noreferrer" style="color: var(--tool-accent, #2563EB); text-decoration: underline;">${label}</a>`;
        }
        return label;
      });
      if (imgTokens.length > 0) {
        s = s.replace(/\u0000IMG(\d+)\u0000/g, (_m, idx) => imgTokens[Number(idx)] ?? '');
      }
      return s;
    };

    const splitTableCells = (row: string): string[] => {
      let trimmed = row.trim();
      if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
      if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
      return trimmed.split('|').map(c => c.trim());
    };

    const isTableSep = (line: string): boolean => /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);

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

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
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

      if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
        closeList();
        out.push('<hr />');
        continue;
      }

      if (trimmed.includes('|') && idx + 1 < lines.length && isTableSep(lines[idx + 1])) {
        closeList();
        const headerCells = splitTableCells(trimmed);
        const sepCells = splitTableCells(lines[idx + 1]);
        const aligns = sepCells.map(sc => {
          const left = sc.startsWith(':');
          const right = sc.endsWith(':');
          if (left && right) return 'center';
          if (right) return 'right';
          return 'left';
        });
        const tableRows: string[] = ['<table><thead><tr>'];
        headerCells.forEach((hc, ci) => {
          const al = aligns[ci] || 'left';
          const attr = al !== 'left' ? ` style="text-align:${al};"` : '';
          tableRows.push(`<th${attr}>${formatInline(hc)}</th>`);
        });
        tableRows.push('</tr></thead><tbody>');
        idx += 2;
        while (idx < lines.length && lines[idx].trim().includes('|') && lines[idx].trim().length > 0) {
          const rowCells = splitTableCells(lines[idx]);
          tableRows.push('<tr>');
          for (let ci = 0; ci < headerCells.length; ci++) {
            const al = aligns[ci] || 'left';
            const attr = al !== 'left' ? ` style="text-align:${al};"` : '';
            tableRows.push(`<td${attr}>${formatInline(rowCells[ci] || '')}</td>`);
          }
          tableRows.push('</tr>');
          idx++;
        }
        idx--;
        tableRows.push('</tbody></table>');
        out.push(tableRows.join(''));
        continue;
      }

      const hMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        closeList();
        const lvl = hMatch[1].length;
        const sizes = ['1.65rem', '1.38rem', '1.16rem', '1.04rem', '0.96rem', '0.9rem'];
        out.push(`<h${lvl} style="font-size: ${sizes[lvl - 1]}; font-weight: 700; margin: 1em 0 0.45em; line-height: 1.25;">${formatInline(hMatch[2])}</h${lvl}>`);
        continue;
      }

      const quoteMatch = /^>\s*(.*)$/.exec(trimmed);
      if (quoteMatch) {
        closeList();
        out.push(`<blockquote>${formatInline(quoteMatch[1])}</blockquote>`);
        continue;
      }

      const ulMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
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
    this.cancelPreviewNameEdit();
    this.closePreviewOpenIn();
    this.closePreviewSaveDropdown(true);
    if (this.isClosingPreview() || !this.previewingFile()) return;
    const returnEl = this.previewReturnFocusEl;
    const finishClose = () => {
      this.revokePdfBlobUrl();
      this.previewingFile.set(null);
      this.pendingConsentAction.set(null);
      this.postActionFeedback.set(null);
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
      if (this.isEditingPreviewName()) {
        this.cancelPreviewNameEdit();
        return;
      }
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
    const subtitleCodeMatch = serverMsg.match(/^(?:INVALID_WEBVTT|INVALID_SUBTITLE_FORMAT|SIGNATURE_MISMATCH):\s*(.+)$/i);
    if (subtitleCodeMatch && !serverMsg.includes('Exception') && !serverMsg.includes('java.')) {
      return subtitleCodeMatch[1].trim();
    }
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

    if (code === 'NO_SUBTITLE_TIMESTAMPS' || lower.includes('valid timestamps')) {
      return 'No valid timestamps found in this text file to build subtitles.';
    }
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

    if (code === 'NO_SUBTITLE_TIMESTAMPS' || lower.includes('valid timestamps')) {
      return 'Add timestamps like 00:00:01,000 --> 00:00:04,000 or [00:00:01] text, or choose Word, PDF, or HTML instead.';
    }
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
      code === 'INVALID_WEBVTT' ||
      code === 'INVALID_SUBTITLE_FORMAT' ||
      code === 'SIGNATURE_MISMATCH' ||
      code === 'NO_SUBTITLE_TIMESTAMPS' ||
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
    this.showToast('success', tKey('file-converter.converter.fileReadyToShare'));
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
      if (this.isEditingPreviewName()) {
        this.cancelPreviewNameEdit();
        return;
      }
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

  async onPreviewSaveItemClick(destination: 'device' | 'drive' | 'dropbox' | 'clipboard', file: FileJobItem): Promise<void> {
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

  async onDownloadSaveItemClick(destination: 'device' | 'zip' | 'each' | 'drive' | 'dropbox' | 'clipboard'): Promise<void> {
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
    destination: 'drive' | 'dropbox',
    closeMenu: () => void,
    targetFile?: FileJobItem
  ): Promise<void> {
    if (destination === 'drive' && (!this.isGoogleDriveConfigured || !this.cloudGoogleDrive)) {
      if (!this.isGoogleDriveConfigured) return;
    }
    if (destination === 'dropbox' && (!this.isDropboxConfigured || !this.cloudDropbox)) {
      return;
    }
    closeMenu();

    const targetList: FileJobItem[] = targetFile
      ? [targetFile]
      : (this.selectedOutputFile()
          ? [this.selectedOutputFile()!]
          : this.files().filter(f => f.status === 'ready'));
    if (targetList.length === 0) {
      this.showToast('info', tKey('file-converter.converter.noConvertedFileAvailableToSave'));
      return;
    }

    const payloads: Array<{ blob: Blob; fileName: string }> = [];
    for (const item of targetList) {
      const url = this.resolveOutputDownloadUrl(item);
      if (!url) continue;
      try {
        const resp = await fetch(url);
        if (resp.ok) {
          payloads.push({
            blob: await resp.blob(),
            fileName: this.getOutputDisplayName(item)
          });
        }
      } catch {
        // Skip unreadable item
      }
    }
    if (payloads.length === 0) {
      this.showToast('warning', tKey('file-converter.converter.unableToPrepareConvertedFilesFor'));
      return;
    }

    if (destination === 'drive' && this.cloudGoogleDrive) {
      await this.cloudGoogleDrive.openExportModal({
        title: 'Save converted files to Google Drive',
        files: payloads
      });
    } else if (destination === 'dropbox' && this.cloudDropbox) {
      await this.cloudDropbox.openExportModal({
        title: 'Save converted files to Dropbox',
        files: payloads
      });
    }
  }

  getEffectiveOutputFormat(file: FileJobItem): string {
    if (file.sanitizedFileName?.toLowerCase().endsWith('.zip')) {
      return 'zip';
    }
    return (file.customOptions?.targetFormat || file.targetFormat || file.sourceFormat || 'file').toLowerCase().trim();
  }

  isArchiveDelimitedOutput(file: FileJobItem): boolean {
    if (this.getEffectiveOutputFormat(file) !== 'zip') return false;
    const rawTarget = (file.customOptions?.targetFormat || file.targetFormat || '').toLowerCase().trim();
    return rawTarget === 'csv' || rawTarget === 'tsv';
  }

  getPreviewEditorFormat(file: FileJobItem): string {
    if (this.isArchiveDelimitedOutput(file)) {
      return (file.customOptions?.targetFormat || file.targetFormat || 'csv').toLowerCase().trim();
    }
    return this.getEffectiveOutputFormat(file);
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
    if (provider === 'google') {
      return this.platformStatus().google.configured;
    }
    return false;
  }

  getOpenInOptions(file: FileJobItem): Array<{
    id: PlatformAppId;
    provider: PlatformProvider;
    label: string;
    iconName: string;
    configured: boolean;
  }> {
    const ext = this.isArchiveDelimitedOutput(file)
      ? this.getPreviewEditorFormat(file)
      : this.getEffectiveOutputFormat(file);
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
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      try {
        window.localStorage?.setItem(
          'acklet_fc_platform_consent_v1',
          JSON.stringify({ expiresAt: Date.now() + sevenDaysMs })
        );
      } catch {}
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
              this.showToast('success', tKey('file-converter.converter.savedToGoogleDrive'));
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
          this.showToast('success', tKey('file-converter.converter.imageCopiedToClipboard'));
          setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
          return;
        } else if (blob.type.startsWith('text/') || ['txt', 'md', 'csv', 'json'].includes(file.targetFormat?.toLowerCase() || '')) {
          const text = await blob.text();
          await navigator.clipboard.writeText(text);
          this.isOutputCopiedToClipboard.set(true);
          this.showToast('success', tKey('file-converter.converter.contentCopiedToClipboard'));
          setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
          return;
        } else {
          const ext = file.customOptions?.targetFormat || file.targetFormat || 'bin';
          const name = `${file.originalFileName.replace(/\.[^/.]+$/, '')}.${ext}`;
          await navigator.clipboard.writeText(name);
          this.isOutputCopiedToClipboard.set(true);
          this.showToast('success', tKey('file-converter.converter.fileNameCopiedToClipboard'));
          setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
          return;
        }
      } catch {
        this.showToast('info', tKey('file-converter.converter.unableToCopyBinaryFileTo'));
      }
    } else {
      const names = ready.map(f => {
        const ext = f.customOptions?.targetFormat || f.targetFormat || 'bin';
        return `${f.originalFileName.replace(/\.[^/.]+$/, '')}.${ext}`;
      }).join(', ');
      try {
        await navigator.clipboard.writeText(names);
        this.isOutputCopiedToClipboard.set(true);
        this.showToast('success', tKey('file-converter.converter.fileListCopiedToClipboard'));
        setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
      } catch {
        this.showToast('info', tKey('file-converter.converter.clipboardUnavailable'));
      }
    }
  }

  // ── Format-Specific Post-Conversion Actions (ICS, VCF, GeoJSON) ────────────

  isPostActionFormat(format?: string | null): boolean {
    return isPostConversionActionFormat(format);
  }

  getPostInspection(file: FileJobItem): InspectedConversionOutput | null {
    return this.postInspections()[file.fileId] || null;
  }

  getPostRecordBadge(inspection?: InspectedConversionOutput | null): string {
    return formatRecordCountBadge(inspection);
  }

  setPreviewStageMode(mode: 'structured' | 'code'): void {
    this.previewStageMode.set(mode);
  }

  dismissPostActionFeedback(): void {
    this.postActionFeedback.set(null);
  }

  onPreviewContactsSearch(event: Event): void {
    this.previewContactsQuery.set((event.target as HTMLInputElement).value || '');
    this.previewContactsLimit.set(100);
  }

  showMorePreviewContacts(): void {
    this.previewContactsLimit.update(n => n + 100);
  }

  showMorePreviewEvents(): void {
    this.previewEventsLimit.update(n => n + 60);
  }

  selectGeoFeature(featureIndex: number): void {
    this.selectedGeoFeatureIndex.set(featureIndex);
  }

  onGeoLocationsSearch(event: Event): void {
    this.geoLocationsQuery.set((event.target as HTMLInputElement).value || '');
  }

  openSelectedGeoInGoogleMaps(file: FileJobItem): void {
    this.triggerPostConversionTarget('gmaps', file);
  }

  onPostActionRequested(event: { fileId: string; format: PostConversionFormat }): void {
    this.openPreview(event.fileId, 'structured');
  }

  async validatePostConversionOutputs(readyFiles: FileJobItem[]): Promise<void> {
    const eligible = readyFiles.filter(f => {
      const ext = this.getEffectiveOutputFormat(f);
      return isPostConversionActionFormat(ext) && Boolean(this.resolveOutputDownloadUrl(f));
    });
    if (eligible.length === 0) return;

    await Promise.all(eligible.map(file => this.ensurePostInspectionForFile(file)));
  }

  async ensurePostInspectionForFile(file: FileJobItem): Promise<InspectedConversionOutput | null> {
    const ext = this.getEffectiveOutputFormat(file);
    if (!isPostConversionActionFormat(ext)) return null;

    const downloadEndpoint = this.resolveOutputDownloadUrl(file);
    if (!downloadEndpoint) return null;

    const cacheKey = `${file.fileId}:${ext}:${file.outputSha256 || file.convertedSizeBytes || downloadEndpoint}`;
    const cached = this.postInspections()[file.fileId];
    if (this.inspectionCacheKeys.get(file.fileId) === cacheKey && cached && cached.status !== 'validating') {
      return cached;
    }

    this.inspectionCacheKeys.set(file.fileId, cacheKey);
    this.postInspections.update(curr => ({
      ...curr,
      [file.fileId]: {
        format: ext,
        valid: false,
        status: 'validating',
        recordCount: 0,
        recordNounSingular: ext === 'ics' ? 'event' : ext === 'vcf' ? 'contact' : 'location',
        recordNounPlural: ext === 'ics' ? 'events' : ext === 'vcf' ? 'contacts' : 'locations',
        summary: 'Validating converted output…',
        errors: [],
        warnings: [],
        rawText: ''
      }
    }));

    try {
      const res = await fetch(downloadEndpoint, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const rawText = await res.text();
      return this.storePostInspection(file, ext, rawText);
    } catch {
      return this.storePostInspectionError(file, ext, 'Unable to read and validate converted output.');
    }
  }

  private storePostInspection(file: FileJobItem, format: PostConversionFormat, rawText: string): InspectedConversionOutput {
    const result = inspectConvertedOutput(format, rawText);
    this.postInspections.update(curr => ({
      ...curr,
      [file.fileId]: result
    }));
    return result;
  }

  private storePostInspectionError(file: FileJobItem, format: PostConversionFormat, message: string): InspectedConversionOutput {
    const failed: InspectedConversionOutput = {
      format,
      valid: false,
      status: 'invalid',
      recordCount: 0,
      recordNounSingular: format === 'ics' ? 'event' : format === 'vcf' ? 'contact' : 'location',
      recordNounPlural: format === 'ics' ? 'events' : format === 'vcf' ? 'contacts' : 'locations',
      summary: message,
      errors: [message],
      warnings: [],
      rawText: ''
    };
    this.postInspections.update(curr => ({
      ...curr,
      [file.fileId]: failed
    }));
    return failed;
  }

  triggerPostConversionTarget(targetId: string, file: FileJobItem, eventIndex?: number): void {
    const inspection = this.postInspections()[file.fileId];
    if (!inspection || !inspection.valid) {
      const msg = inspection?.errors?.[0] || 'Output must pass validation before opening in an external application.';
      this.postActionFeedback.set({
        status: 'error',
        providerLabel: 'Validation required',
        message: msg
      });
      this.showToast('error', msg);
      return;
    }

    const displayName = this.getOutputDisplayName(file);

    switch (targetId) {
      case 'gcal':
      case 'gcal-single': {
        const events = inspection.events || [];
        if (events.length === 0) return;
        if (targetId === 'gcal-single' || events.length === 1) {
          const ev = targetId === 'gcal-single' && eventIndex !== undefined
            ? (events[eventIndex] || events[0])
            : events[0];
          const { url, truncated } = buildGoogleCalendarEventUrl(ev, inspection.calendarTimezone);
          const opened = this.openExternalUrl(url);
          if (!opened) {
            this.downloadSingleFile(file.fileId);
            this.postActionFeedback.set({
              status: 'warning',
              providerLabel: 'Google Calendar',
              message: `Your browser blocked opening Google Calendar in a new tab. Downloaded ${displayName} so you can import it manually.`
            });
            this.showToast('warning', tKey('file-converter.converter.popupBlockedDownloadedIcsFileInstead'));
            return;
          }
          this.postActionFeedback.set({
            status: 'opened',
            providerLabel: 'Google Calendar',
            message: `Opened Google Calendar event composer for "${ev.summary}". Review details and click Save in Google Calendar to confirm.${truncated ? ' Long description or attendee list was shortened to fit URL limits — download the .ics file for full details.' : ''}`
          });
          return;
        }
        this.downloadSingleFile(file.fileId);
        const importUrl = 'https://calendar.google.com/calendar/r/settings/export';
        const opened = this.openExternalUrl(importUrl);
        this.postActionFeedback.set({
          status: opened ? 'download-assisted' : 'warning',
          providerLabel: 'Google Calendar (Bulk Import)',
          message: opened
            ? `Downloaded ${displayName} (${events.length} events) and opened Google Calendar Import. Select the downloaded .ics file in Google Calendar to import all ${events.length} events.`
            : `Downloaded ${displayName} (${events.length} events). Open calendar.google.com → Settings → Import & export to upload all events.`
        });
        return;
      }

      case 'gcontacts': {
        const count = inspection.recordCount;
        this.downloadSingleFile(file.fileId);
        const opened = this.openExternalUrl('https://contacts.google.com/');
        this.postActionFeedback.set({
          status: opened ? 'download-assisted' : 'warning',
          providerLabel: 'Google Contacts',
          message: opened
            ? `Downloaded ${displayName} (${count} ${count === 1 ? 'contact' : 'contacts'}) and opened Google Contacts. Click "Import" in the Google Contacts sidebar and choose ${displayName}. (Direct automatic sync requires Google Contacts OAuth authorization.)`
            : `Downloaded ${displayName} (${count} ${count === 1 ? 'contact' : 'contacts'}). Open contacts.google.com → Import and select ${displayName} to finish importing.`
        });
        return;
      }

      case 'gmaps': {
        const selected = this.selectedGeoFeature() || inspection.features?.[0];
        if (!selected) return;
        const mapsUrl = buildGoogleMapsPointUrl(selected.centroid[1], selected.centroid[0]);
        const opened = this.openExternalUrl(mapsUrl);
        if (!opened) {
          this.postActionFeedback.set({
            status: 'warning',
            providerLabel: 'Google Maps',
            message: `Your browser blocked opening Google Maps in a new tab for "${selected.label}" (${selected.centroid[1].toFixed(5)}, ${selected.centroid[0].toFixed(5)}).`
          });
          this.showToast('warning', tKey('file-converter.converter.popupBlockedWhileOpeningGoogleMaps'));
          return;
        }
        this.postActionFeedback.set({
          status: 'opened',
          providerLabel: 'Google Maps',
          message: `Opened "${selected.label}" (${selected.centroid[1].toFixed(5)}, ${selected.centroid[0].toFixed(5)}) in Google Maps.`
        });
        return;
      }

      case 'geojson-io': {
        const { url, inlineData } = buildGeoJsonIoUrl(inspection.rawText);
        if (!inlineData) {
          this.downloadSingleFile(file.fileId);
        }
        const opened = this.openExternalUrl(url);
        if (!opened) {
          this.downloadSingleFile(file.fileId);
          this.postActionFeedback.set({
            status: 'warning',
            providerLabel: 'geojson.io',
            message: `Popup blocked by browser. Downloaded ${displayName} so you can drag and drop it onto geojson.io.`
          });
          return;
        }
        this.postActionFeedback.set({
          status: inlineData ? 'opened' : 'download-assisted',
          providerLabel: 'geojson.io',
          message: inlineData
            ? `Opened ${displayName} (${inspection.recordCount} ${inspection.recordCount === 1 ? 'location' : 'locations'}) in geojson.io.`
            : `Dataset exceeds URL transfer limit — downloaded ${displayName} and opened geojson.io. Drag ${displayName} onto geojson.io.`
        });
        return;
      }
    }
  }

  private openExternalUrl(url: string): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      return Boolean(win);
    } catch {
      return false;
    }
  }
}
