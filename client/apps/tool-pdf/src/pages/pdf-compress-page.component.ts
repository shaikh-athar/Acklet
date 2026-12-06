// apps/tool-pdf/src/pages/pdf-compress-page.component.ts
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
  PDF_COMPRESS_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfCompressLevel,
  PdfCompressPresetPayload
} from '../config/pdf-tools.config';
import { ValidatedPdfEntry, validatePdfFiles } from '../services/pdf-validation';
import { CompressService, CompressServiceResult } from '../services/compress.service';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

@Component({
  selector: 'app-pdf-compress-page',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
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
          headingId="pdf-compress-hero-heading"
          [headlines]="landing.headlines"
          [headlineIntervalMs]="4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'Select a PDF file to compress'"
          [multiple]="false"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          popularAriaLabel="Popular PDF compression tasks"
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
          aria-label="PDF Compress workspace"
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
              <h2 class="workspace-title">Compress PDF Workspace</h2>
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
            <span class="control-label">Compression Level</span>
            <div class="segmented-options-grid" role="radiogroup" aria-label="Compression level">
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="level() === 'low'"
                (click)="setLevel('low')"
              >
                <span class="option-title">Low</span>
                <span class="option-subtitle">Lossless structure repack</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="level() === 'medium'"
                (click)="setLevel('medium')"
              >
                <span class="option-title">Medium</span>
                <span class="option-subtitle">Balanced email size</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="level() === 'high'"
                (click)="setLevel('high')"
              >
                <span class="option-title">High</span>
                <span class="option-subtitle">Smallest possible PDF</span>
              </button>
            </div>
          </div>

          <div class="size-comparison-card" aria-label="Before and after file size">
            <div class="size-stat">
              <span class="size-stat-label">Before</span>
              <span class="size-stat-value">{{ doc.sizeLabel }}</span>
            </div>
            <div class="size-stat">
              <span class="size-stat-label">After</span>
              <span class="size-stat-value is-accent">
                {{ result() ? formatSize(result()!.compressedBytes) : '—' }}
              </span>
            </div>
            <div class="size-stat">
              <span class="size-stat-label">Reduction</span>
              <span class="size-stat-value">
                {{
                  result()
                    ? (result()!.usedOriginalFallback ? 'Kept original (0%)' : '-' + result()!.savedPercent + '%')
                    : 'Pending'
                }}
              </span>
            </div>
          </div>

          @if (isProcessing()) {
            <ts-progress-bar [value]="progress()" [label]="progressLabel() || 'Compressing PDF...'" />
          }

          @if (result(); as res) {
            <ts-result-card
              [title]="res.outputFileName"
              [subtitle]="res.message"
              [badgeText]="formatSize(res.compressedBytes)"
              [tone]="res.usedOriginalFallback ? 'warning' : 'success'"
              [downloadLabel]="res.usedOriginalFallback ? 'Download Original PDF' : 'Download Compressed PDF'"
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
              [disabled]="!canCompress()"
              (click)="runCompress()"
            >
              <ts-icon name="minimize-2" [size]="16" />
              <span>{{ isProcessing() ? 'Compressing...' : 'Compress PDF' }}</span>
            </button>
          </footer>
        </section>
      }
    </ts-tool-shell>
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES]
})
export class PdfCompressPageComponent implements OnInit {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-compress'];
  readonly landing = PDF_COMPRESS_LANDING_CONFIG;
  readonly limits = PDF_TOOL_LIMITS;
  private readonly fileTransfer = inject(FileTransferService, { optional: true });

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');

  readonly selectedFile = signal<ValidatedPdfEntry | null>(null);
  readonly selectedPresetId = signal<string | null>(null);
  readonly level = signal<PdfCompressLevel>('medium');
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly fileValidationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);
  readonly result = signal<CompressServiceResult | null>(null);

  ngOnInit(): void {
    this.consumeTransferredFiles();
  }

  consumeTransferredFiles(): void {
    const files = this.fileTransfer?.consumePendingFiles() ?? [];
    if (files.length > 0) {
      void this.onFilesSelected(files);
    }
  }

  readonly canCompress = computed<boolean>(() =>
    Boolean(this.selectedFile()) && !this.isProcessing()
  );

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as PdfCompressPresetPayload | undefined;
    this.selectedPresetId.set(chip.id);
    if (payload?.level) {
      this.level.set(payload.level);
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
      this.selectedFile.set(validated.valid[0]);
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.fileValidationError.set(rejected[0].message);
    }
  }

  setLevel(nextLevel: PdfCompressLevel): void {
    this.level.set(nextLevel);
    this.result.set(null);
    this.operationError.set(null);
  }

  clearFile(): void {
    this.selectedFile.set(null);
    this.result.set(null);
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
  }

  async runCompress(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || !this.canCompress()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);
    this.result.set(null);

    try {
      const res = await CompressService.run(doc, {
        level: this.level(),
        onProgress: (pct, label) => {
          this.progress.set(pct);
          if (label) this.progressLabel.set(label);
        }
      });
      this.result.set(res);
    } catch (err) {
      this.operationError.set(err instanceof Error ? err.message : 'Unable to compress file.');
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
