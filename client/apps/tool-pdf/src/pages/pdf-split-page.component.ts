// apps/tool-pdf/src/pages/pdf-split-page.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  DropZoneDirective,
  DropZoneRejectedFile,
  FileTransferService,
  HlmButtonImports,
  HlmInputImports,
  PresetChipItem,
  ToolHeroComponent,
  ToolShellComponent,
  TsErrorBannerComponent,
  TsIconComponent,
  TsProgressBarComponent,
  TsResultCardComponent
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { downloadBlob, formatBytes } from '@acklet/shared';
import {
  PDF_SPLIT_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfSplitMode,
  PdfSplitPresetPayload
} from '../config/pdf-tools.config';
import {
  ValidatedPdfEntry,
  validatePdfFiles,
  validateSplitInterval,
  validateSplitRangeExpression
} from '../services/pdf-validation';
import { SplitService, SplitServiceResult } from '../services/split.service';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

@Component({
  selector: 'app-pdf-split-page',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    HlmInputImports,
    ToolShellComponent,
    ToolHeroComponent,
    DropZoneDirective,
    TsIconComponent,
    TsErrorBannerComponent,
    TsProgressBarComponent,
    TsResultCardComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-tool-shell
      [tool]="manifest"
      [showInfoTabs]="false"
      [fullHeightLanding]="true"
    >
      <input
        #workspaceFileInput
        type="file"
        [multiple]="false"
        [accept]="limits.acceptedFormatsAttr"
        class="pdf-hidden-input"
        (change)="onReplaceFileChange($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      @if (!selectedFile()) {
        <ts-tool-hero
          headingId="pdf-split-hero-heading"
          [headlines]="landing.headlines"
          [headlineIntervalMs]="4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'Select a PDF file to split'"
          [multiple]="false"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          popularAriaLabel="Popular PDF split tasks"
          [chipGroups]="landing.chipGroups"
          [chipCycleIntervalMs]="4000"
          [activeChipId]="selectedPresetId()"
          [openPickerOnChipSelect]="true"
          [externalError]="fileValidationError()"
          (presetSelected)="onPresetSelected($event)"
          (filesSelected)="onFilesSelected($event)"
          (filesRejected)="onDropRejected($event)"
        />
      } @else {
        @let doc = selectedFile()!;
        <section
          class="pdf-workspace-card"
          role="region"
          aria-label="PDF Split workspace"
          [class.is-drag-over]="isWorkspaceDrag()"
          tsDropZone
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          (dragActiveChange)="isWorkspaceDrag.set($event)"
          (filesAccepted)="onFilesSelected($event)"
          (filesRejected)="onDropRejected($event)"
        >
          <header class="workspace-header">
            <div class="workspace-title-group">
              <h2 class="workspace-title">Split PDF Workspace</h2>
              <span class="workspace-meta-line">
                {{ doc.name }} &middot; {{ doc.sizeLabel }} &middot; {{ doc.pageCount }} pages
              </span>
            </div>

            <div class="workspace-header-actions">
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                [disabled]="isProcessing()"
                (click)="openReplacePicker()"
              >
                Change file
              </button>
              <button
                type="button"
                hlmBtn
                variant="ghost"
                size="sm"
                class="pdf-danger-outline-btn"
                [disabled]="isProcessing()"
                (click)="clearFile()"
              >
                <ts-icon name="trash-2" [size]="14" />
                <span>Remove</span>
              </button>
            </div>
          </header>

          @if (operationError(); as err) {
            <ts-error-banner [message]="err" (dismiss)="operationError.set(null)" />
          }
          @if (fileValidationError(); as fErr) {
            <ts-error-banner [message]="fErr" (dismiss)="fileValidationError.set(null)" />
          }

          <div class="control-section">
            <span class="control-label">Split Mode</span>
            <div class="segmented-options-grid" role="radiogroup" aria-label="Split mode">
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="mode() === 'range'"
                (click)="setMode('range')"
              >
                <span class="option-title">Range</span>
                <span class="option-subtitle">Single extracted PDF</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="mode() === 'every-n'"
                (click)="setMode('every-n')"
              >
                <span class="option-title">Every N pages</span>
                <span class="option-subtitle">Multiple PDFs (ZIP)</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="mode() === 'each-page'"
                (click)="setMode('each-page')"
              >
                <span class="option-title">Each page</span>
                <span class="option-subtitle">1 PDF per page (ZIP)</span>
              </button>
            </div>
          </div>

          @if (mode() === 'range') {
            <div class="control-section">
              <label class="control-label" for="split-range-input">
                Page range (e.g. 1-3, 5, 8-10 &middot; max {{ doc.pageCount }})
              </label>
              <input
                id="split-range-input"
                hlmInput
                type="text"
                [value]="rangeExpression()"
                (input)="onRangeInput($any($event.target).value)"
                placeholder="1-3, 5"
              />
              @if (rangeError(); as rErr) {
                <p class="field-error-text" role="alert">{{ rErr }}</p>
              }
            </div>
          }

          @if (mode() === 'every-n') {
            <div class="control-section">
              <label class="control-label" for="split-interval-input">
                Pages per part (1 to {{ doc.pageCount }})
              </label>
              <input
                id="split-interval-input"
                hlmInput
                type="number"
                min="1"
                [max]="doc.pageCount"
                [value]="everyN()"
                (input)="onIntervalInput($any($event.target).value)"
              />
              @if (intervalError(); as iErr) {
                <p class="field-error-text" role="alert">{{ iErr }}</p>
              }
            </div>
          }

          @if (isProcessing()) {
            <ts-progress-bar [value]="progress()" [label]="progressLabel() || 'Splitting PDF...'" />
          }

          @if (result(); as res) {
            <ts-result-card
              [title]="res.outputFileName"
              [subtitle]="res.message"
              [badgeText]="formatSize(res.sizeBytes)"
              [downloadLabel]="res.outputFormat === 'zip' ? 'Download ZIP' : 'Download Split PDF'"
              [downloadDisabled]="false"
              secondaryLabel="Reset"
              (download)="downloadResult()"
              (secondaryAction)="result.set(null)"
            />
          }

          <footer class="workspace-footer-actions">
            <button
              type="button"
              hlmBtn
              variant="default"
              [disabled]="!canSplit()"
              (click)="runSplit()"
            >
              <ts-icon name="scissors" [size]="16" />
              <span>{{ isProcessing() ? 'Splitting...' : 'Split PDF' }}</span>
            </button>
          </footer>
        </section>
      }
    </ts-tool-shell>
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES]
})
export class PdfSplitPageComponent implements OnInit {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-split'];
  readonly landing = PDF_SPLIT_LANDING_CONFIG;
  readonly limits = PDF_TOOL_LIMITS;
  private readonly fileTransfer = inject(FileTransferService, { optional: true });

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');

  readonly selectedFile = signal<ValidatedPdfEntry | null>(null);
  readonly selectedPresetId = signal<string | null>(null);
  readonly mode = signal<PdfSplitMode>('range');
  readonly rangeExpression = signal<string>('1');
  readonly everyN = signal<number>(5);
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly fileValidationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);
  readonly result = signal<SplitServiceResult | null>(null);

  ngOnInit(): void {
    this.consumeTransferredFiles();
  }

  consumeTransferredFiles(): void {
    const files = this.fileTransfer?.consumePendingFiles() ?? [];
    if (files.length > 0) {
      void this.onFilesSelected(files);
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  readonly rangeError = computed<string | null>(() => {
    const doc = this.selectedFile();
    if (!doc || this.mode() !== 'range') return null;
    return validateSplitRangeExpression(this.rangeExpression(), doc.pageCount);
  });

  readonly intervalError = computed<string | null>(() => {
    const doc = this.selectedFile();
    if (!doc || this.mode() !== 'every-n') return null;
    return validateSplitInterval(this.everyN(), doc.pageCount);
  });

  readonly canSplit = computed<boolean>(() => {
    const doc = this.selectedFile();
    if (!doc || this.isProcessing()) return false;
    if (this.mode() === 'range') return this.rangeError() === null;
    if (this.mode() === 'every-n') return this.intervalError() === null;
    return true;
  });

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as PdfSplitPresetPayload | undefined;
    this.selectedPresetId.set(chip.id);
    if (!payload) return;
    this.mode.set(payload.mode);
    if (payload.range) {
      this.rangeExpression.set(payload.range);
    }
    if (payload.everyN) {
      this.everyN.set(payload.everyN);
    }
  }

  openReplacePicker(): void {
    const input = this.workspaceFileInput()?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  onReplaceFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      void this.onFilesSelected(files);
    }
  }

  async onFilesSelected(files: File[]): Promise<void> {
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.result.set(null);

    const validated = await validatePdfFiles(files.slice(0, 1), 0, 1);
    if (validated.errors.length > 0) {
      this.fileValidationError.set(validated.errors[0]);
      return;
    }

    if (validated.valid[0]) {
      const entry = validated.valid[0];
      this.selectedFile.set(entry);
      if (!this.rangeExpression() || this.rangeError()) {
        this.rangeExpression.set(entry.pageCount > 1 ? `1-${Math.min(5, entry.pageCount)}` : '1');
      }
      if (this.everyN() > entry.pageCount) {
        this.everyN.set(Math.max(1, Math.min(5, entry.pageCount)));
      }
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.fileValidationError.set(rejected[0].message);
    }
  }

  setMode(nextMode: PdfSplitMode): void {
    this.mode.set(nextMode);
    this.result.set(null);
    this.operationError.set(null);
  }

  onRangeInput(value: string): void {
    this.rangeExpression.set(value);
    this.result.set(null);
  }

  onIntervalInput(value: string): void {
    const parsed = Number.parseInt(value, 10);
    this.everyN.set(Number.isNaN(parsed) ? 0 : parsed);
    this.result.set(null);
  }

  clearFile(): void {
    this.selectedFile.set(null);
    this.result.set(null);
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
  }

  async runSplit(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || !this.canSplit()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);
    this.result.set(null);

    try {
      const res = await SplitService.run(doc, {
        mode: this.mode(),
        rangeExpression: this.rangeExpression(),
        everyN: this.everyN(),
        onProgress: (pct, label) => {
          this.progress.set(pct);
          if (label) this.progressLabel.set(label);
        }
      });
      this.result.set(res);
    } catch (err) {
      this.operationError.set(err instanceof Error ? err.message : 'Unable to split file.');
    } finally {
      this.isProcessing.set(false);
    }
  }

  downloadResult(): void {
    const res = this.result();
    if (!res) return;
    downloadBlob(res.blob, res.outputFileName);
  }
}
