// apps/tool-passport-photo/src/passport-photo.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  OnDestroy,
  inject,
  signal,
  computed,
  effect,
  viewChild,
  ElementRef,
  HostListener
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  TsIconComponent,
  HlmButtonImports,
  HlmBadgeImports,
  HlmInputImports,
  CloudDropboxService,
  CloudGoogleDriveService,
  CloudClipboardService,
  FileTransferService,
  TsNextStepSuggestionsComponent
} from '@acklet/tool-shell';
import { resolveActiveOperationFromLocation, tKey } from '@acklet/shared';
import {
  CropRect,
  CustomDimensionSpec,
  DimensionUnit,
  LoadedPhoto,
  OutputFormat,
  PassportPreset,
  PresetId,
  RenderedOutputResult
} from './models/passport-photo.models';
import { DEFAULT_PRESET_ID, PASSPORT_PRESETS } from './config/passport-presets.config';
import { PASSPORT_FEATURE_FLAGS } from './config/feature-flags.config';
import {
  clampDpi,
  formatFileSize,
  resolveTargetPixelSpec
} from './utils/dimension.util';
import {
  applyZoomToCropRect,
  computeZoomFromCrop,
  createDefaultCropRect,
  renderRotatedCanvas
} from './utils/crop-math.util';
import { PassportImageLoaderService } from './services/passport-image-loader.service';
import {
  PassportExportService,
  PrintSheetResult,
  PrintSheetSlotSource
} from './services/passport-export.service';
import {
  CustomPaperSpec,
  DEFAULT_PAPER_SIZE_ID,
  DEFAULT_SHEET_GAP_MM,
  DEFAULT_SHEET_MARGIN_MM,
  MAX_SHEET_GAP_MM,
  MAX_SHEET_MARGIN_MM,
  MIN_SHEET_GAP_MM,
  MIN_SHEET_MARGIN_MM,
  PAPER_SIZE_OPTIONS,
  PaperSizeId,
  PaperSizeOption,
  SheetExportFormat,
  SheetOrientation
} from './config/print-sheet.config';
import {
  SheetLayoutResult,
  computeSheetLayout,
  resolvePaperSizeMm,
  resolvePhotoSizeMm
} from './utils/print-sheet-layout.util';
import { PassportCropCanvasComponent } from './components/crop-canvas/passport-crop-canvas.component';
import { PassportUploadLandingComponent } from './components/upload-landing/passport-upload-landing.component';

import { TranslocoPipe } from '@jsverse/transloco';
export interface OutputPageSnapshot {
  output: RenderedOutputResult;
  baseName: string;
  ext: OutputFormat;
  presetLabel: string;
  hasDownloaded: boolean;
}

@Component({
  selector: 'app-passport-photo',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TsIconComponent,
    TsNextStepSuggestionsComponent,
    PassportCropCanvasComponent,
    PassportUploadLandingComponent,
    ...HlmButtonImports,
    ...HlmBadgeImports,
    ...HlmInputImports, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './passport-photo.component.html',
  styleUrls: ['./passport-photo.component.css']
})
export class PassportPhotoComponent implements OnDestroy {
  private readonly loader = inject(PassportImageLoaderService);
  private readonly exporter = inject(PassportExportService);
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly cloudClipboard = inject(CloudClipboardService, { optional: true });
  private readonly fileTransfer = inject(FileTransferService, { optional: true });

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  readonly presets = PASSPORT_PRESETS;
  readonly countryPresets = PASSPORT_PRESETS.filter(p => p.id !== 'custom');
  readonly customPreset = PASSPORT_PRESETS.find(p => p.id === 'custom')!;
  readonly featureFlags = PASSPORT_FEATURE_FLAGS;
  readonly units: Array<{ value: DimensionUnit; label: string }> = [
    { value: 'mm', label: 'mm' },
    { value: 'cm', label: 'cm' },
    { value: 'in', label: 'in' },
    { value: 'px', label: 'px' }
  ];

  readonly quickDpiOptions = [72, 150, 300, 600] as const;
  readonly paperSizeOptions = PAPER_SIZE_OPTIONS;
  readonly sheetPaperUnits: Array<{ value: CustomPaperSpec['unit']; label: string }> = [
    { value: 'mm', label: 'mm' },
    { value: 'cm', label: 'cm' },
    { value: 'in', label: 'in' }
  ];
  readonly sheetOrientations: Array<{ value: SheetOrientation; label: string }> = [
    { value: 'auto', label: 'Auto' },
    { value: 'portrait', label: 'Portrait' },
    { value: 'landscape', label: 'Landscape' }
  ];
  readonly sheetDpiOptions = [150, 300, 600] as const;
  readonly minSheetGapMm = MIN_SHEET_GAP_MM;
  readonly maxSheetGapMm = MAX_SHEET_GAP_MM;
  readonly minSheetMarginMm = MIN_SHEET_MARGIN_MM;
  readonly maxSheetMarginMm = MAX_SHEET_MARGIN_MM;

  // Photo & workspace state
  readonly loadedPhoto = signal<LoadedPhoto | null>(null);
  readonly isLoadingPhoto = signal<boolean>(false);
  readonly isStageDragOver = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  // Preset search & selection
  readonly presetQuery = signal<string>('');
  readonly selectedPresetId = signal<PresetId>(DEFAULT_PRESET_ID);
  readonly customSpec = signal<CustomDimensionSpec>({
    width: 35,
    height: 45,
    unit: 'mm',
    dpi: 300,
    maxSizeKb: 300
  });

  // Output settings (Details and Advanced both collapsed by default)
  readonly detailsOpen = signal<boolean>(false);
  readonly advancedOpen = signal<boolean>(false);
  readonly outputFormat = signal<OutputFormat>('jpg');
  readonly customDpi = signal<number | null>(null);
  readonly targetMaxKb = signal<number>(200);

  // Crop & transform state
  readonly rotationDeg = signal<number>(0);
  readonly flipHorizontal = signal<boolean>(false);
  readonly showFaceGuide = signal<boolean>(true);
  readonly cropRect = signal<CropRect>({ x: 0, y: 0, width: 100, height: 100 });

  // Live rendered output & output page view state
  readonly renderedOutput = signal<RenderedOutputResult | null>(null);
  readonly isRenderingOutput = signal<boolean>(false);
  readonly outputPageSnapshot = signal<OutputPageSnapshot | null>(null);
  readonly outputMode = signal<'single' | 'sheet'>('single');
  readonly printSheetResult = signal<PrintSheetResult | null>(null);
  readonly isGeneratingSheet = signal<boolean>(false);
  readonly isRenamingFile = signal<boolean>(false);
  readonly renameDraft = signal<string>('');

  // Print sheet configuration (A4 default, real-mm calculations)
  readonly sheetExtraInput = viewChild<ElementRef<HTMLInputElement>>('sheetExtraInput');
  readonly sheetPaperId = signal<PaperSizeId>(DEFAULT_PAPER_SIZE_ID);
  readonly customPaperSpec = signal<CustomPaperSpec>({ width: 210, height: 297, unit: 'mm' });
  readonly sheetOrientation = signal<SheetOrientation>('auto');
  readonly sheetMarginMm = signal<number>(DEFAULT_SHEET_MARGIN_MM);
  readonly sheetGapMm = signal<number>(DEFAULT_SHEET_GAP_MM);
  readonly sheetCutGuides = signal<boolean>(true);
  readonly sheetAutoFill = signal<boolean>(true);
  readonly sheetFixedCount = signal<number>(8);
  readonly sheetFormat = signal<SheetExportFormat>('jpg');
  readonly sheetDpi = signal<number>(300);
  readonly sheetPhotoPresetId = signal<PresetId | null>(null);
  readonly sheetDetailsOpen = signal<boolean>(false);
  readonly sheetAdvancedOpen = signal<boolean>(false);
  readonly sheetDifferentPhotos = signal<boolean>(false);
  readonly extraSlotPhotos = signal<Array<{ fileName: string; canvas: HTMLCanvasElement; previewDataUrl: string }>>([]);
  readonly renderedSheetKey = signal<string>('');

  readonly currentScreen = computed<'landing' | 'task' | 'output'>(() => {
    if (this.outputPageSnapshot()) return 'output';
    if (this.loadedPhoto()) return 'task';
    return 'landing';
  });

  private renderDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private renderSequence = 0;
  private sheetDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private sheetRenderSequence = 0;

  readonly filteredPresets = computed<PassportPreset[]>(() => {
    const q = this.presetQuery().trim().toLowerCase();
    if (!q) return this.countryPresets;
    return this.countryPresets.filter(p => {
      const hay = `${p.label} ${p.subtitle} ${p.countryOrRegion} ${p.keywords || ''}`.toLowerCase();
      return hay.includes(q);
    });
  });

  readonly selectedPreset = computed<PassportPreset>(() => {
    const id = this.selectedPresetId();
    return this.presets.find(p => p.id === id) ?? this.presets[0];
  });

  readonly isCustomPreset = computed(() => this.selectedPresetId() === 'custom');

  readonly effectiveDpi = computed(() => {
    if (this.isCustomPreset()) {
      return clampDpi(this.customSpec().dpi);
    }
    return clampDpi(this.customDpi() ?? this.selectedPreset().defaultDpi);
  });

  readonly targetSpec = computed(() =>
    resolveTargetPixelSpec(this.selectedPreset(), this.customSpec(), this.effectiveDpi())
  );

  readonly presetRequirementLine = computed(() => {
    const preset = this.selectedPreset();
    const spec = this.targetSpec();
    const maxKb = this.targetMaxKb();
    if (preset.id === 'custom') {
      return `Custom Size · ${spec.physicalLabel} · Under ${maxKb} KB`;
    }
    return `${tKey(preset.label)} · ${preset.backgroundLabel} · Under ${maxKb} KB`;
  });

  readonly rotatedCanvas = computed<HTMLCanvasElement | null>(() => {
    const photo = this.loadedPhoto();
    if (!photo) return null;
    return renderRotatedCanvas(photo.canvas, this.rotationDeg(), this.flipHorizontal());
  });

  readonly selectedPaperOption = computed<PaperSizeOption>(() => {
    const id = this.sheetPaperId();
    return this.paperSizeOptions.find(p => p.id === id) ?? this.paperSizeOptions[0];
  });

  readonly sheetPhotoPreset = computed<PassportPreset>(() => {
    const overrideId = this.sheetPhotoPresetId();
    if (overrideId) {
      return this.presets.find(p => p.id === overrideId) ?? this.selectedPreset();
    }
    return this.selectedPreset();
  });

  readonly sheetPhotoSizeMm = computed(() =>
    resolvePhotoSizeMm(this.sheetPhotoPreset(), this.customSpec(), this.sheetDpi())
  );

  readonly sheetPaperSizeMm = computed(() =>
    resolvePaperSizeMm(this.selectedPaperOption(), this.customPaperSpec())
  );

  readonly sheetLayout = computed<SheetLayoutResult>(() =>
    computeSheetLayout({
      paper: this.sheetPaperSizeMm(),
      photo: this.sheetPhotoSizeMm(),
      dpi: this.sheetDpi(),
      marginMm: this.sheetMarginMm(),
      gapMm: this.sheetGapMm(),
      orientation: this.sheetOrientation(),
      fixedCount: this.sheetAutoFill() ? null : this.sheetFixedCount()
    })
  );

  readonly sheetSummaryLabel = computed<string>(() => {
    const opt = this.selectedPaperOption();
    const layout = this.sheetLayout();
    const orientCap = layout.resolvedOrientation === 'portrait' ? 'Portrait' : 'Landscape';
    const orientNote = layout.requestedOrientation === 'auto' ? `${orientCap} (Auto)` : orientCap;
    if (!layout.fits) {
      return `${opt.label} ${orientNote} · 0 photos`;
    }
    const unitNoun = layout.count === 1 ? 'photo' : 'photos';
    return `${opt.label} ${orientNote} · ${layout.count} ${unitNoun} (${layout.cols} × ${layout.rows}) · ${layout.photoWidthMm} × ${layout.photoHeightMm} mm`;
  });

  readonly currentSheetKey = computed<string>(() => {
    const l = this.sheetLayout();
    const extrasLen = this.sheetDifferentPhotos() ? this.extraSlotPhotos().length : 0;
    return [
      l.pageWidthMm,
      l.pageHeightMm,
      l.photoWidthMm,
      l.photoHeightMm,
      l.marginMm,
      l.gapMm,
      l.count,
      l.dpi,
      this.sheetFormat(),
      this.sheetCutGuides(),
      this.sheetPhotoPreset().backgroundColorHex,
      extrasLen
    ].join('|');
  });

  readonly sheetPreviewGuides = computed<Array<{ x1: number; y1: number; x2: number; y2: number }>>(() => {
    if (!this.sheetCutGuides()) return [];
    const layout = this.sheetLayout();
    if (!layout.fits || layout.slots.length === 0) return [];

    const slots = layout.slots;
    const minX = Math.min(...slots.map(s => s.xMm));
    const maxX = Math.max(...slots.map(s => s.xMm + layout.photoWidthMm));
    const minY = Math.min(...slots.map(s => s.yMm));
    const maxY = Math.max(...slots.map(s => s.yMm + layout.photoHeightMm));
    const tick = Math.min(6, Math.max(2, layout.marginMm * 0.55));
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

    const firstRow = slots.filter(s => s.row === 0);
    if (layout.gapMm >= 0.4) {
      for (let i = 0; i < firstRow.length - 1; i++) {
        const midX = firstRow[i].xMm + layout.photoWidthMm + layout.gapMm / 2;
        lines.push({
          x1: midX,
          y1: Math.max(0, minY - tick),
          x2: midX,
          y2: Math.min(layout.pageHeightMm, maxY + tick)
        });
      }
    }

    const edgeXs = Array.from(
      new Set([
        ...firstRow.map(s => Number(s.xMm.toFixed(2))),
        ...firstRow.map(s => Number((s.xMm + layout.photoWidthMm).toFixed(2)))
      ])
    );
    for (const x of edgeXs) {
      if (minY > 0.3) lines.push({ x1: x, y1: Math.max(0, minY - tick), x2: x, y2: minY - 0.1 });
      if (layout.pageHeightMm - maxY > 0.3) {
        lines.push({ x1: x, y1: maxY + 0.1, x2: x, y2: Math.min(layout.pageHeightMm, maxY + tick) });
      }
    }

    const firstCol = slots.filter(s => s.col === 0);
    if (layout.gapMm >= 0.4) {
      for (let i = 0; i < firstCol.length - 1; i++) {
        const midY = firstCol[i].yMm + layout.photoHeightMm + layout.gapMm / 2;
        lines.push({
          x1: Math.max(0, minX - tick),
          y1: midY,
          x2: Math.min(layout.pageWidthMm, maxX + tick),
          y2: midY
        });
      }
    }

    const edgeYs = Array.from(
      new Set([
        ...firstCol.map(s => Number(s.yMm.toFixed(2))),
        ...firstCol.map(s => Number((s.yMm + layout.photoHeightMm).toFixed(2)))
      ])
    );
    for (const y of edgeYs) {
      if (minX > 0.3) lines.push({ x1: Math.max(0, minX - tick), y1: y, x2: minX - 0.1, y2: y });
      if (layout.pageWidthMm - maxX > 0.3) {
        lines.push({ x1: maxX + 0.1, y1: y, x2: Math.min(layout.pageWidthMm, maxX + tick), y2: y });
      }
    }

    return lines;
  });

  readonly zoomLevel = computed(() => {
    const canvas = this.rotatedCanvas();
    if (!canvas) return 1;
    return computeZoomFromCrop(
      this.cropRect(),
      canvas.width,
      canvas.height,
      this.targetSpec().aspectRatio
    );
  });

  readonly zoomSliderPercent = computed(() => {
    const pct = ((this.zoomLevel() - 1) / 3) * 100;
    return Math.max(0, Math.min(100, pct));
  });

  readonly lowResolutionWarning = computed<string | null>(() => {
    const photo = this.loadedPhoto();
    if (!photo) return null;
    const rect = this.cropRect();
    const spec = this.targetSpec();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const scaleRatioX = photo.originalWidth / photo.workingWidth;
    const scaleRatioY = photo.originalHeight / photo.workingHeight;
    const effectiveSrcW = Math.round(rect.width * scaleRatioX);
    const effectiveSrcH = Math.round(rect.height * scaleRatioY);

    if (effectiveSrcW < spec.pixelWidth || effectiveSrcH < spec.pixelHeight) {
      return `Selected area is ${effectiveSrcW} × ${effectiveSrcH} px, which is smaller than the ${spec.pixelWidth} × ${spec.pixelHeight} px target. Output may appear soft when printed.`;
    }
    return null;
  });

  constructor() {
    effect(() => {
      const canvas = this.rotatedCanvas();
      const rect = this.cropRect();
      const spec = this.targetSpec();
      const format = this.outputFormat();
      const maxKb = this.targetMaxKb();
      const bg = this.selectedPreset().backgroundColorHex;

      if (!canvas) {
        return;
      }

      this.scheduleOutputRender(canvas, rect, spec.pixelWidth, spec.pixelHeight, spec.dpi, format, maxKb, bg);
    });

    effect(() => {
      const mode = this.outputMode();
      const snap = this.outputPageSnapshot();
      const primaryCanvas = this.rotatedCanvas();
      const rect = this.cropRect();
      const layout = this.sheetLayout();
      const format = this.sheetFormat();
      const cutGuides = this.sheetCutGuides();
      const bgHex = this.sheetPhotoPreset().backgroundColorHex;
      const diffMode = this.sheetDifferentPhotos();
      const extras = this.extraSlotPhotos();

      if (mode !== 'sheet' || !snap || !primaryCanvas) {
        return;
      }

      this.scheduleSheetRender(
        layout,
        primaryCanvas,
        rect,
        bgHex,
        format,
        cutGuides,
        diffMode ? extras : []
      );
    });

    const activeOp = resolveActiveOperationFromLocation();
    if (activeOp?.toolSlug === 'passport-photo') {
      this.applyOperationPrefill(activeOp.prefill);
    }

    const pending = this.fileTransfer?.consumePendingFiles() ?? [];
    if (pending.length > 0) {
      void this.handleIncomingFiles(pending);
    }
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (typeof prefill['presetId'] === 'string') {
      this.selectPreset(prefill['presetId'] as PresetId);
    }
  }

  ngOnDestroy(): void {
    if (this.renderDebounceTimer) {
      clearTimeout(this.renderDebounceTimer);
    }
    if (this.sheetDebounceTimer) {
      clearTimeout(this.sheetDebounceTimer);
    }
    this.revokeCurrentOutputUrl();
    this.revokeOutputPageSnapshotUrl();
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          this.handleIncomingFiles([file]);
          return;
        }
      }
    }
  }

  onPopularPresetSelected(presetId: PresetId): void {
    this.selectPreset(presetId);
    this.triggerFilePicker();
  }

  async pasteFromClipboard(): Promise<void> {
    this.errorMessage.set(null);
    if (this.cloudClipboard) {
      const files = await this.cloudClipboard.openImportPicker({
        title: 'Import photo from Clipboard',
        acceptExtensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
        multiple: false
      });
      if (files.length > 0) {
        await this.handleIncomingFiles(files);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      this.errorMessage.set(tKey('passport-photo.passportPhoto.pressCtrlVOrCmdV'));
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find(type => type.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          const file = new File([blob], `pasted-photo.${ext}`, { type: imageType });
          await this.handleIncomingFiles([file]);
          return;
        }
      }
      this.errorMessage.set(tKey('passport-photo.passportPhoto.noImageFoundInClipboardCopy'));
    } catch {
      this.errorMessage.set(tKey('passport-photo.passportPhoto.clipboardAccessBlockedByBrowserPermissio'));
    }
  }

  triggerFilePicker(): void {
    const inputEl = this.fileInput()?.nativeElement;
    if (inputEl) {
      inputEl.value = '';
      inputEl.click();
    }
  }

  onFileInputChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const files = inputEl?.files ? Array.from(inputEl.files) : [];
    if (files.length > 0) {
      this.handleIncomingFiles(files);
    }
  }

  onStageDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types || !Array.from(event.dataTransfer.types).includes('Files')) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    this.isStageDragOver.set(true);
  }

  onStageDragLeave(event: DragEvent): void {
    const related = event.relatedTarget as Node | null;
    const current = event.currentTarget as HTMLElement | null;
    if (related && current?.contains(related)) {
      return;
    }
    this.isStageDragOver.set(false);
  }

  onStageDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isStageDragOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.handleIncomingFiles(Array.from(event.dataTransfer.files));
    }
  }

  async handleIncomingFiles(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    const file = files[0];

    this.errorMessage.set(null);
    this.isLoadingPhoto.set(true);

    try {
      const photo = await this.loader.loadPhoto(file);
      this.revokeOutputPageSnapshotUrl();
      this.outputPageSnapshot.set(null);
      this.isRenamingFile.set(false);
      this.revokeCurrentOutputUrl();
      this.renderedOutput.set(null);
      this.loadedPhoto.set(photo);
      this.rotationDeg.set(0);
      this.flipHorizontal.set(false);
      this.resetCropToDefault(photo.canvas.width, photo.canvas.height);
    } catch (err: any) {
      this.errorMessage.set(
        err?.message || 'Unable to open this photo. Please try a JPG, PNG, or WebP file.'
      );
    } finally {
      this.isLoadingPhoto.set(false);
    }
  }

  selectPreset(presetId: PresetId): void {
    this.selectedPresetId.set(presetId);
    const preset = this.presets.find(p => p.id === presetId) ?? this.presets[0];

    if (presetId === 'custom') {
      this.targetMaxKb.set(this.customSpec().maxSizeKb);
      this.customDpi.set(this.customSpec().dpi);
      this.showFaceGuide.set(true);
    } else {
      this.targetMaxKb.set(preset.defaultMaxSizeKb);
      this.customDpi.set(null);
      this.showFaceGuide.set(!preset.hideFaceGuideDefault);
    }

    const canvas = this.rotatedCanvas();
    if (canvas) {
      this.resetCropToDefault(canvas.width, canvas.height);
    }
  }

  clearSearch(): void {
    this.presetQuery.set('');
  }

  updateCustomField(
    field: keyof CustomDimensionSpec,
    rawValue: string | number
  ): void {
    const current = this.customSpec();
    const updated: CustomDimensionSpec = { ...current };

    if (field === 'unit') {
      updated.unit = rawValue as DimensionUnit;
    } else {
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      if (field === 'width') updated.width = Math.min(5000, parsed);
      if (field === 'height') updated.height = Math.min(5000, parsed);
      if (field === 'dpi') {
        updated.dpi = clampDpi(parsed);
        this.customDpi.set(updated.dpi);
      }
      if (field === 'maxSizeKb') {
        updated.maxSizeKb = Math.max(10, Math.min(20000, Math.round(parsed)));
        this.targetMaxKb.set(updated.maxSizeKb);
      }
    }

    this.customSpec.set(updated);

    const canvas = this.rotatedCanvas();
    if (canvas && (field === 'width' || field === 'height' || field === 'unit' || field === 'dpi')) {
      this.resetCropToDefault(canvas.width, canvas.height);
    }
  }

  onTargetMaxKbChange(rawValue: string | number): void {
    const parsed = Math.round(Number(rawValue));
    if (!Number.isFinite(parsed) || parsed < 10) return;
    const safeKb = Math.min(20000, parsed);
    this.targetMaxKb.set(safeKb);
    if (this.isCustomPreset()) {
      this.customSpec.update(spec => ({ ...spec, maxSizeKb: safeKb }));
    }
  }

  onAdvancedDpiChange(rawValue: string | number): void {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const safe = clampDpi(parsed);
    this.customDpi.set(safe);
    if (this.isCustomPreset()) {
      this.customSpec.update(spec => ({ ...spec, dpi: safe }));
    }
  }

  setOutputFormat(format: OutputFormat): void {
    this.outputFormat.set(format);
  }

  toggleDetails(): void {
    this.detailsOpen.update(v => !v);
  }

  toggleAdvanced(): void {
    this.advancedOpen.update(v => !v);
  }

  toggleFaceGuide(): void {
    this.showFaceGuide.update(v => !v);
  }

  onCropChange(next: CropRect): void {
    this.cropRect.set(next);
  }

  onZoomSliderChange(rawValue: string | number): void {
    const zoom = Number(rawValue);
    if (!Number.isFinite(zoom)) return;
    this.setZoom(zoom);
  }

  adjustZoomBy(delta: number): void {
    this.setZoom(this.zoomLevel() + delta);
  }

  private setZoom(targetZoom: number): void {
    const canvas = this.rotatedCanvas();
    if (!canvas) return;
    const updated = applyZoomToCropRect(
      this.cropRect(),
      targetZoom,
      canvas.width,
      canvas.height,
      this.targetSpec().aspectRatio
    );
    this.cropRect.set(updated);
  }

  rotateBy(deltaDeg: number): void {
    const photo = this.loadedPhoto();
    if (!photo) return;
    const nextRot = ((this.rotationDeg() + deltaDeg) % 360 + 360) % 360;
    this.rotationDeg.set(nextRot);
    const rotated = renderRotatedCanvas(photo.canvas, nextRot, this.flipHorizontal());
    this.resetCropToDefault(rotated.width, rotated.height);
  }

  toggleFlipHorizontal(): void {
    const photo = this.loadedPhoto();
    if (!photo) return;
    this.flipHorizontal.update(v => !v);
  }

  resetAdjustments(): void {
    const photo = this.loadedPhoto();
    if (!photo) return;
    this.rotationDeg.set(0);
    this.flipHorizontal.set(false);
    this.resetCropToDefault(photo.canvas.width, photo.canvas.height);
  }

  startOver(): void {
    if (this.renderDebounceTimer) {
      clearTimeout(this.renderDebounceTimer);
      this.renderDebounceTimer = null;
    }
    if (this.sheetDebounceTimer) {
      clearTimeout(this.sheetDebounceTimer);
      this.sheetDebounceTimer = null;
    }
    this.revokeOutputPageSnapshotUrl();
    this.outputPageSnapshot.set(null);
    this.outputMode.set('single');
    this.extraSlotPhotos.set([]);
    this.sheetDifferentPhotos.set(false);
    this.isRenamingFile.set(false);
    this.revokeCurrentOutputUrl();
    this.renderedOutput.set(null);
    this.loadedPhoto.set(null);
    this.errorMessage.set(null);
    this.rotationDeg.set(0);
    this.flipHorizontal.set(false);
    const inputEl = this.fileInput()?.nativeElement;
    if (inputEl) inputEl.value = '';
  }

  goToOutputPage(): void {
    const output = this.renderedOutput();
    if (!output) return;

    const presetSlug = this.selectedPresetId();
    const originalBase = (this.loadedPhoto()?.fileName || 'passport-photo')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'passport-photo';
    const baseName = `${originalBase}-${presetSlug}-${output.pixelWidth}x${output.pixelHeight}`;

    const snapshotUrl = URL.createObjectURL(output.blob);
    this.revokeOutputPageSnapshotUrl();
    this.outputMode.set('single');
    this.sheetPhotoPresetId.set(null);
    this.sheetDpi.set(output.dpi);
    this.isRenamingFile.set(false);
    this.outputPageSnapshot.set({
      output: { ...output, objectUrl: snapshotUrl },
      baseName,
      ext: output.format,
      presetLabel: this.selectedPreset().label,
      hasDownloaded: false
    });
  }

  setOutputMode(mode: 'single' | 'sheet'): void {
    this.outputMode.set(mode);
  }

  selectSheetPaper(id: PaperSizeId): void {
    this.sheetPaperId.set(id);
  }

  updateCustomPaperField(field: 'width' | 'height' | 'unit', rawValue: string | number): void {
    const curr = { ...this.customPaperSpec() };
    if (field === 'unit') {
      curr.unit = rawValue as CustomPaperSpec['unit'];
    } else {
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      if (field === 'width') curr.width = Math.min(2000, parsed);
      if (field === 'height') curr.height = Math.min(2000, parsed);
    }
    this.customPaperSpec.set(curr);
  }

  setSheetOrientation(orientation: SheetOrientation): void {
    this.sheetOrientation.set(orientation);
  }

  onSheetMarginChange(rawValue: string | number): void {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    this.sheetMarginMm.set(
      Math.max(MIN_SHEET_MARGIN_MM, Math.min(MAX_SHEET_MARGIN_MM, Number(parsed.toFixed(1))))
    );
  }

  onSheetGapChange(rawValue: string | number): void {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    this.sheetGapMm.set(
      Math.max(MIN_SHEET_GAP_MM, Math.min(MAX_SHEET_GAP_MM, Number(parsed.toFixed(1))))
    );
  }

  toggleSheetCutGuides(): void {
    this.sheetCutGuides.update(v => !v);
  }

  toggleSheetDetails(): void {
    this.sheetDetailsOpen.update(v => !v);
  }

  toggleSheetAdvanced(): void {
    this.sheetAdvancedOpen.update(v => !v);
  }

  setSheetAutoFill(autoFill: boolean): void {
    this.sheetAutoFill.set(autoFill);
    if (!autoFill) {
      const cap = Math.max(1, this.sheetLayout().maxCapacity || 8);
      this.sheetFixedCount.set(Math.min(this.sheetFixedCount(), cap));
    }
  }

  onSheetFixedCountChange(rawValue: string | number): void {
    const parsed = Math.round(Number(rawValue));
    if (!Number.isFinite(parsed) || parsed < 1) return;
    this.sheetFixedCount.set(Math.min(200, parsed));
  }

  onSheetPhotoPresetChange(presetId: string): void {
    this.sheetPhotoPresetId.set(presetId ? (presetId as PresetId) : null);
  }

  setSheetFormat(format: SheetExportFormat): void {
    this.sheetFormat.set(format);
  }

  setSheetDpi(rawValue: string | number): void {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    this.sheetDpi.set(clampDpi(parsed));
  }

  toggleDifferentPhotos(enabled: boolean): void {
    this.sheetDifferentPhotos.set(enabled);
  }

  triggerExtraSlotUpload(): void {
    const el = this.sheetExtraInput()?.nativeElement;
    if (el) {
      el.value = '';
      el.click();
    }
  }

  async onExtraSlotFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files) : [];
    if (files.length === 0) return;

    try {
      const loaded: Array<{ fileName: string; canvas: HTMLCanvasElement; previewDataUrl: string }> = [];
      for (const file of files.slice(0, 8)) {
        const photo = await this.loader.loadPhoto(file);
        loaded.push({
          fileName: photo.fileName,
          canvas: photo.canvas,
          previewDataUrl: photo.previewDataUrl
        });
      }
      this.extraSlotPhotos.update(curr => [...curr, ...loaded].slice(0, 12));
    } catch (err: any) {
      this.errorMessage.set(err?.message || 'Unable to load additional photo copy.');
    }
  }

  clearExtraSlotPhotos(): void {
    this.extraSlotPhotos.set([]);
  }

  getSlotPreviewSrc(slotIndex: number, fallbackUrl: string): string {
    if (this.sheetDifferentPhotos()) {
      const extras = this.extraSlotPhotos();
      if (extras.length > 0) {
        const pool = [fallbackUrl, ...extras.map(e => e.previewDataUrl)];
        return pool[slotIndex % pool.length];
      }
    }
    return fallbackUrl;
  }

  async downloadFromOutputPage(): Promise<void> {
    const snap = this.outputPageSnapshot();
    if (!snap) return;
    if (this.isRenamingFile()) {
      this.commitRename();
    }
    const latest = this.outputPageSnapshot();
    if (!latest) return;

    if (this.outputMode() === 'sheet') {
      const layout = this.sheetLayout();
      if (!layout.fits) return;
      const keyNow = this.currentSheetKey();
      let sheet = this.printSheetResult();
      if (!sheet || this.renderedSheetKey() !== keyNow) {
        sheet = await this.buildCurrentSheetImmediate();
      }
      if (!sheet) return;
      const sheetName = `${latest.baseName}-${this.sheetPaperId()}-${sheet.layout.resolvedOrientation}-sheet.${sheet.format}`;
      this.triggerBlobDownload(sheet.objectUrl, sheetName);
    } else {
      const fullName = `${latest.baseName}.${latest.ext}`;
      this.triggerBlobDownload(latest.output.objectUrl, fullName);
    }
    this.outputPageSnapshot.update(curr => (curr ? { ...curr, hasDownloaded: true } : curr));
  }

  async saveToDropboxFromOutputPage(): Promise<void> {
    await this.saveToCloudFromOutputPage('dropbox');
  }

  async saveToGoogleDriveFromOutputPage(): Promise<void> {
    await this.saveToCloudFromOutputPage('google');
  }

  private async saveToCloudFromOutputPage(provider: 'dropbox' | 'google'): Promise<void> {
    const snap = this.outputPageSnapshot();
    if (!snap) return;
    if (this.isRenamingFile()) {
      this.commitRename();
    }
    const latest = this.outputPageSnapshot();
    if (!latest) return;

    let blobUrl = latest.output.objectUrl;
    let fileName = `${latest.baseName}.${latest.ext}`;

    if (this.outputMode() === 'sheet') {
      if (!this.sheetLayout().fits) return;
      const keyNow = this.currentSheetKey();
      let sheet = this.printSheetResult();
      if (!sheet || this.renderedSheetKey() !== keyNow) {
        sheet = await this.buildCurrentSheetImmediate();
      }
      if (!sheet) return;
      blobUrl = sheet.objectUrl;
      fileName = `${latest.baseName}-${this.sheetPaperId()}-${sheet.layout.resolvedOrientation}-sheet.${sheet.format}`;
    }

    const resp = await fetch(blobUrl);
    if (!resp.ok) return;
    const blob = await resp.blob();

    if (provider === 'google' && this.cloudGoogleDrive) {
      await this.cloudGoogleDrive.openExportModal({
        title: 'Save passport photo to Google Drive',
        files: [{ blob, fileName }]
      });
    } else if (provider === 'dropbox' && this.cloudDropbox) {
      await this.cloudDropbox.openExportModal({
        title: 'Save passport photo to Dropbox',
        files: [{ blob, fileName }]
      });
    }
  }

  startRename(): void {
    const snap = this.outputPageSnapshot();
    if (!snap) return;
    this.renameDraft.set(snap.baseName);
    this.isRenamingFile.set(true);
    setTimeout(() => {
      const el = this.renameInput()?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 0);
  }

  commitRename(): void {
    const snap = this.outputPageSnapshot();
    if (!snap) {
      this.isRenamingFile.set(false);
      return;
    }
    const cleaned = this.renameDraft()
      .trim()
      .replace(/\.(jpg|jpeg|png)$/i, '')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (cleaned.length > 0) {
      this.outputPageSnapshot.update(curr => (curr ? { ...curr, baseName: cleaned } : curr));
    }
    this.isRenamingFile.set(false);
  }

  cancelRename(): void {
    this.isRenamingFile.set(false);
  }

  onRenameKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelRename();
    }
  }

  backToEditor(): void {
    if (this.sheetDebounceTimer) {
      clearTimeout(this.sheetDebounceTimer);
      this.sheetDebounceTimer = null;
    }
    this.isRenamingFile.set(false);
    this.revokeOutputPageSnapshotUrl();
    this.outputPageSnapshot.set(null);
  }

  formatBytes(bytes: number): string {
    return formatFileSize(bytes);
  }

  private triggerBlobDownload(url: string, fileName: string): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  private resetCropToDefault(imgW: number, imgH: number): void {
    const rect = createDefaultCropRect(imgW, imgH, this.targetSpec().aspectRatio);
    this.cropRect.set(rect);
  }

  private scheduleOutputRender(
    canvas: HTMLCanvasElement,
    cropRect: CropRect,
    pixelWidth: number,
    pixelHeight: number,
    dpi: number,
    format: OutputFormat,
    targetMaxKb: number,
    backgroundColorHex: string
  ): void {
    if (this.renderDebounceTimer) {
      clearTimeout(this.renderDebounceTimer);
    }

    this.isRenderingOutput.set(true);
    const seq = ++this.renderSequence;

    this.renderDebounceTimer = setTimeout(async () => {
      try {
        const result = await this.exporter.renderAndCompress({
          sourceCanvas: canvas,
          cropRect,
          pixelWidth,
          pixelHeight,
          dpi,
          format,
          targetMaxKb,
          backgroundColorHex
        });

        if (seq !== this.renderSequence) {
          URL.revokeObjectURL(result.objectUrl);
          return;
        }

        this.revokeCurrentOutputUrl();
        this.renderedOutput.set(result);
      } catch (err: any) {
        if (seq === this.renderSequence) {
          this.errorMessage.set(err?.message || 'Could not generate output preview.');
        }
      } finally {
        if (seq === this.renderSequence) {
          this.isRenderingOutput.set(false);
        }
      }
    }, 100);
  }

  private revokeCurrentOutputUrl(): void {
    const current = this.renderedOutput();
    if (current?.objectUrl) {
      URL.revokeObjectURL(current.objectUrl);
    }
  }

  private revokeOutputPageSnapshotUrl(): void {
    const snap = this.outputPageSnapshot();
    if (snap?.output.objectUrl) {
      URL.revokeObjectURL(snap.output.objectUrl);
    }
    this.revokePrintSheetUrl();
  }

  private async buildCurrentSheetImmediate(): Promise<PrintSheetResult | null> {
    const primaryCanvas = this.rotatedCanvas();
    if (!primaryCanvas) return null;

    const layout = this.sheetLayout();
    const bgHex = this.sheetPhotoPreset().backgroundColorHex;
    const format = this.sheetFormat();
    const showCutGuides = this.sheetCutGuides();
    const extras = this.sheetDifferentPhotos() ? this.extraSlotPhotos() : [];
    const keyNow = this.currentSheetKey();

    this.isGeneratingSheet.set(true);
    const seq = ++this.sheetRenderSequence;
    try {
      const photoAspect = layout.photoWidthMm / layout.photoHeightMm;
      const slotSources: PrintSheetSlotSource[] = [
        { sourceCanvas: primaryCanvas, cropRect: this.cropRect(), backgroundColorHex: bgHex },
        ...extras.map(extra => ({
          sourceCanvas: extra.canvas,
          cropRect: createDefaultCropRect(extra.canvas.width, extra.canvas.height, photoAspect),
          backgroundColorHex: bgHex
        }))
      ];

      const sheet = await this.exporter.renderPrintSheet({
        layout,
        slotSources,
        format,
        showCutGuides
      });

      this.revokePrintSheetUrl();
      this.printSheetResult.set(sheet);
      this.renderedSheetKey.set(keyNow);
      return sheet;
    } catch (err: any) {
      if (seq === this.sheetRenderSequence) {
        this.errorMessage.set(err?.message || 'Could not generate print sheet.');
      }
      return null;
    } finally {
      if (seq === this.sheetRenderSequence) {
        this.isGeneratingSheet.set(false);
      }
    }
  }

  private scheduleSheetRender(
    layout: SheetLayoutResult,
    primaryCanvas: HTMLCanvasElement,
    primaryCrop: CropRect,
    bgHex: string,
    format: SheetExportFormat,
    showCutGuides: boolean,
    extras: Array<{ fileName: string; canvas: HTMLCanvasElement; previewDataUrl: string }>
  ): void {
    if (this.sheetDebounceTimer) {
      clearTimeout(this.sheetDebounceTimer);
    }

    const seq = ++this.sheetRenderSequence;
    const targetKey = this.currentSheetKey();

    this.sheetDebounceTimer = setTimeout(async () => {
      this.isGeneratingSheet.set(true);
      try {
        const photoAspect = layout.photoWidthMm / layout.photoHeightMm;
        const slotSources: PrintSheetSlotSource[] = [
          { sourceCanvas: primaryCanvas, cropRect: primaryCrop, backgroundColorHex: bgHex },
          ...extras.map(extra => ({
            sourceCanvas: extra.canvas,
            cropRect: createDefaultCropRect(extra.canvas.width, extra.canvas.height, photoAspect),
            backgroundColorHex: bgHex
          }))
        ];

        const sheet = await this.exporter.renderPrintSheet({
          layout,
          slotSources,
          format,
          showCutGuides
        });

        if (seq !== this.sheetRenderSequence) {
          URL.revokeObjectURL(sheet.objectUrl);
          if (sheet.previewUrl && sheet.previewUrl !== sheet.objectUrl) {
            URL.revokeObjectURL(sheet.previewUrl);
          }
          return;
        }

        this.revokePrintSheetUrl();
        this.printSheetResult.set(sheet);
        this.renderedSheetKey.set(targetKey);
      } catch (err: any) {
        if (seq === this.sheetRenderSequence) {
          this.errorMessage.set(err?.message || 'Could not generate print sheet.');
        }
      } finally {
        if (seq === this.sheetRenderSequence) {
          this.isGeneratingSheet.set(false);
        }
      }
    }, 260);
  }

  private revokePrintSheetUrl(): void {
    const sheet = this.printSheetResult();
    if (sheet?.objectUrl) {
      URL.revokeObjectURL(sheet.objectUrl);
    }
    if (sheet?.previewUrl && sheet.previewUrl !== sheet.objectUrl) {
      URL.revokeObjectURL(sheet.previewUrl);
    }
    this.printSheetResult.set(null);
    this.renderedSheetKey.set('');
  }
}
