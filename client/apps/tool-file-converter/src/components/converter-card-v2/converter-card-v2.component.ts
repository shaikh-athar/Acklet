// apps/tool-file-converter/src/components/converter-card-v2/converter-card-v2.component.ts
import { Component, ChangeDetectionStrategy, input, output, computed, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '@acklet/tool-shell';
import { ConversionJob } from '../../models/converter.models';
import { ConverterStateV2Service } from '../../services/converter-state-v2.service';

@Component({
  selector: 'app-converter-card-v2',
  standalone: true,
  imports: [CommonModule, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article
      class="converter-card"
      [class.is-completed]="job().status === 'completed'"
      [class.is-converting]="job().status === 'converting'"
      [class.has-error]="job().status === 'error'"
      role="region"
      [attr.aria-label]="job().file.name"
    >
      <!-- Top Thumbnail Frame -->
      <div
        class="card-thumb-frame"
        (click)="isOutputScreen() ? previewRequested.emit(job().id) : customizeRequested.emit(job().id)"
        role="button"
        tabindex="0"
        (keydown.enter)="isOutputScreen() ? previewRequested.emit(job().id) : customizeRequested.emit(job().id)"
        (keydown.space)="(isOutputScreen() ? previewRequested.emit(job().id) : customizeRequested.emit(job().id)); $event.preventDefault()"
        [title]="isOutputScreen() ? ('Preview ' + job().file.name) : ('Customize settings for ' + job().file.name)"
        [attr.aria-label]="isOutputScreen() ? 'Preview image' : 'Customize image'"
      >
        @if (previewUrl()) {
          <img
            [src]="previewUrl()"
            [alt]="job().file.name"
            class="card-thumb-img"
            loading="lazy"
          />
        } @else {
          <div class="card-thumb-placeholder">
            <ts-icon name="image" [size]="28" class="placeholder-icon" />
          </div>
        }

        <!-- Format Badge overlay on Thumbnail -->
        <span class="card-thumb-badge font-mono font-bold">
          {{ targetFormatUpper() }}
        </span>

        @if (!isOutputScreen()) {
          <!-- Remove Button -->
          <button
            type="button"
            class="card-remove-btn"
            (click)="$event.stopPropagation(); removeRequested.emit(job().id)"
            title="Remove image"
            aria-label="Remove image"
          >
            <ts-icon name="x" [size]="14" />
          </button>
        }
      </div>

      <!-- Card Body Content -->
      <div class="card-content-body">
        <!-- Row 1: Filename and Rename -->
        <div class="filename-row">
          @if (isEditingName()) {
            <div class="card-name-edit-inline" (click)="$event.stopPropagation()">
              <input
                #nameInput
                type="text"
                class="card-name-input"
                [value]="editNameValue()"
                (input)="onNameInputChange($event)"
                (keydown.enter)="saveFileName()"
                (keydown.escape)="cancelFileNameEdit()"
                maxlength="100"
                aria-label="Edit file name"
              />
              <span class="card-name-ext">.{{ targetFormatExt() }}</span>
              <button type="button" class="card-name-btn check" (click)="saveFileName()" title="Save name">
                <ts-icon name="check" [size]="11" />
              </button>
              <button type="button" class="card-name-btn cancel" (click)="cancelFileNameEdit()" title="Cancel">
                <ts-icon name="x" [size]="11" />
              </button>
            </div>
          } @else {
            <div class="card-name-display-box">
              <span class="card-filename" [title]="displayName()" (click)="!isOutputScreen() && customizeRequested.emit(job().id)">
                <span class="name-base">{{ nameWithoutExt() }}</span><span class="name-ext">.{{ targetFormatExt() }}</span>
              </span>
              <button
                type="button"
                class="card-name-pencil-btn"
                (click)="$event.stopPropagation(); startNameEdit()"
                title="Rename file"
                aria-label="Rename file"
              >
                <ts-icon name="edit-2" [size]="11" />
              </button>
            </div>
          }
        </div>

        <!-- Row 2: Metrics / Format Change Details -->
        <div class="metrics-row">
          @if (isOutputScreen() && job().status === 'completed') {
            <!-- Output screen format change and size change info -->
            <div class="output-format-change-chip">
              <span class="format-pair font-semibold">{{ origFormatUpper() }} to {{ targetFormatUpper() }}</span>
              <span class="metric-divider">•</span>
              <span class="size-change-text">{{ outputSizeChangeText() }}</span>
            </div>
          } @else {
            <!-- Working screen: input size and estimated size -->
            <div class="working-metrics-line">
              <span class="metric-size">{{ formattedOrigSize() }}</span>
              <span class="metric-arrow">→</span>
              <span class="metric-size metric-est font-semibold">est. {{ formattedEstSize() }}</span>
            </div>
          }
        </div>

        <!-- Row 3: Action Bar -->
        @if (isOutputScreen() && job().status === 'completed') {
          <div class="card-action-bar">
            <!-- Button 1: Preview -->
            <button
              type="button"
              class="card-btn btn-secondary btn-preview"
              (click)="$event.stopPropagation(); previewRequested.emit(job().id)"
              title="Preview converted image"
              aria-label="Preview image"
            >
              <ts-icon name="eye" [size]="13" />
              <span>Preview</span>
            </button>

            <!-- Button 2: Direct Plain Save Button -->
            <button
              type="button"
              class="card-btn btn-primary btn-save"
              (click)="$event.stopPropagation(); downloadRequested.emit(job().id)"
              title="Save converted image"
              aria-label="Save image"
            >
              <ts-icon name="download" [size]="13" />
              <span>Save</span>
            </button>

            <!-- Button 3: Clipboard Share Icon -->
            <button
              type="button"
              class="card-btn-share"
              (click)="$event.stopPropagation(); copyToClipboard()"
              title="Copy image to clipboard"
              aria-label="Copy image"
            >
              <ts-icon [name]="isCopied() ? 'check' : 'copy'" [size]="13" />
            </button>
          </div>
        } @else {
          <!-- Working screen Customize trigger -->
          <div class="card-working-actions">
            <button
              type="button"
              class="card-btn-customize"
              (click)="$event.stopPropagation(); customizeRequested.emit(job().id)"
              title="Customize settings for this file"
            >
              <ts-icon name="sliders" [size]="12" />
              <span>Customize</span>
            </button>
          </div>
        }
      </div>
    </article>
  `,
  styleUrls: ['./converter-card-v2.component.css']
})
export class ConverterCardV2Component {
  readonly state = inject(ConverterStateV2Service);

  readonly job = input.required<ConversionJob>();
  readonly isOutputScreen = input<boolean>(false);

  readonly previewRequested = output<string>();
  readonly downloadRequested = output<string>();
  readonly removeRequested = output<string>();
  readonly customizeRequested = output<string>();
  readonly renameRequested = output<{ jobId: string; newName: string }>();

  readonly isEditingName = signal<boolean>(false);
  readonly editNameValue = signal<string>('');
  readonly isCopied = signal<boolean>(false);

  readonly previewUrl = computed(() => {
    const j = this.job();
    return j.resultPreviewUrl || j.resultUrl || j.previewUrl || '';
  });

  readonly displayName = computed(() => {
    return this.job().resultFileName || this.job().file.name;
  });

  readonly nameWithoutExt = computed(() => {
    const name = this.displayName();
    const idx = name.lastIndexOf('.');
    return idx > 0 ? name.substring(0, idx) : name;
  });

  readonly origFormatUpper = computed(() => {
    return (this.job().detectedFormat?.format || 'img').toUpperCase();
  });

  readonly targetFormatUpper = computed(() => {
    return (this.job().targetFormat?.format || this.state.targetFormat()).toUpperCase();
  });

  readonly targetFormatExt = computed(() => {
    return (this.job().targetFormat?.format || this.state.targetFormat()).toLowerCase();
  });

  readonly formattedOrigSize = computed(() => {
    return this.state.formatBytes(this.job().file.size);
  });

  readonly formattedEstSize = computed(() => {
    return this.state.formatBytes(this.state.getEstimatedSizeForJob(this.job()));
  });

  readonly outputSizeChangeText = computed(() => {
    const orig = this.job().file.size;
    const res = this.job().resultSize || (this.job().resultBlob ? this.job().resultBlob!.size : 0);
    const origStr = this.state.formatBytes(orig);
    const resStr = this.state.formatBytes(res);

    if (res < orig) {
      const savedPct = Math.round(((orig - res) / orig) * 100);
      return `${origStr} to ${resStr} (-${savedPct}%)`;
    } else if (res > orig) {
      return `${origStr} to ${resStr} (Larger after conversion.)`;
    }
    return `${origStr} to ${resStr} (Same size)`;
  });

  startNameEdit(): void {
    this.editNameValue.set(this.nameWithoutExt());
    this.isEditingName.set(true);
  }

  onNameInputChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.editNameValue.set(target.value);
  }

  saveFileName(): void {
    const val = this.editNameValue().trim();
    if (val && val !== this.nameWithoutExt()) {
      this.state.renameJob(this.job().id, val);
      this.renameRequested.emit({ jobId: this.job().id, newName: val });
    }
    this.isEditingName.set(false);
  }

  cancelFileNameEdit(): void {
    this.isEditingName.set(false);
  }

  async copyToClipboard(): Promise<void> {
    const res = await this.state.copyJobBlobToClipboard(this.job().id);
    if (res.success) {
      this.isCopied.set(true);
      setTimeout(() => this.isCopied.set(false), 2000);
    }
  }
}
