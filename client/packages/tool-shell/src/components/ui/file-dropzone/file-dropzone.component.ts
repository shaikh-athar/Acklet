// packages/tool-shell/src/components/ui/file-dropzone/file-dropzone.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../../icon/ts-icon.component';
import { HlmButton } from '../../../helm/button/hlm-button';

@Component({
  selector: 'ts-file-dropzone',
  standalone: true,
  imports: [CommonModule, TsIconComponent, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #fileInput
      type="file"
      class="ts-dropzone-input"
      [attr.accept]="accept()"
      [attr.multiple]="multiple() ? '' : null"
      [disabled]="disabled()"
      (change)="onInputChange($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    <div
      class="ts-dropzone-card"
      [class.is-compact]="compact()"
      [class.is-drag-over]="isDragOver()"
      [class.is-disabled]="disabled()"
      role="button"
      [attr.tabindex]="disabled() ? -1 : 0"
      [attr.aria-label]="ariaLabel()"
      [attr.aria-disabled]="disabled()"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onDrop($event)"
      (click)="openPicker()"
      (keydown.enter)="openPicker()"
      (keydown.space)="$event.preventDefault(); openPicker()"
    >
      <div class="ts-dropzone-icon-tile" aria-hidden="true">
        <ts-icon [name]="icon()" [size]="compact() ? 20 : 24" />
      </div>

      <div class="ts-dropzone-copy">
        <h3 class="ts-dropzone-heading">{{ heading() }}</h3>
        @if (subtext()) {
          <p class="ts-dropzone-subtext">{{ subtext() }}</p>
        }
      </div>

      <button
        type="button"
        hlmBtn
        class="ts-dropzone-btn"
        [disabled]="disabled()"
        (click)="$event.stopPropagation(); openPicker()"
      >
        <ts-icon name="upload" [size]="16" />
        <span>{{ buttonLabel() }}</span>
      </button>

      @if (limitsText()) {
        <p class="ts-dropzone-limits">{{ limitsText() }}</p>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-dropzone-input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
      overflow: hidden;
    }

    .ts-dropzone-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: var(--ts-space-12, 12px);
      padding: var(--ts-space-32, 32px) var(--ts-space-24, 24px);
      width: 100%;
      border-radius: var(--ts-radius-card, 20px);
      border: 1.5px dashed var(--border-strong, var(--border));
      background: var(--ts-surface-raised, var(--shell-card));
      cursor: pointer;
      outline: none;
      transition: border-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  background-color var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .ts-dropzone-card.is-compact {
      flex-direction: row;
      justify-content: space-between;
      text-align: left;
      padding: var(--ts-space-16, 16px) var(--ts-space-24, 24px);
      border-radius: var(--ts-radius-inner, 16px);
    }

    .ts-dropzone-card.is-compact .ts-dropzone-copy {
      flex: 1;
      min-width: 0;
    }

    .ts-dropzone-card:hover:not(.is-disabled),
    .ts-dropzone-card.is-drag-over:not(.is-disabled) {
      border-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
    }

    .ts-dropzone-card:focus-visible {
      border-color: var(--tool-accent, var(--accent));
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 2px;
    }

    .ts-dropzone-card.is-disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .ts-dropzone-icon-tile {
      width: 48px;
      height: 48px;
      border-radius: var(--ts-radius-control, 12px);
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--tool-accent-soft, var(--accent-soft));
      color: var(--tool-accent, var(--accent));
      border: 1px solid var(--tool-accent-border, var(--accent-border));
      flex-shrink: 0;
    }

    .ts-dropzone-card.is-compact .ts-dropzone-icon-tile {
      width: 40px;
      height: 40px;
    }

    .ts-dropzone-heading {
      margin: 0;
      font-size: 17px;
      font-weight: 600;
      color: var(--text);
      line-height: 1.3;
    }

    .ts-dropzone-card.is-compact .ts-dropzone-heading {
      font-size: 14px;
    }

    .ts-dropzone-subtext {
      margin: 4px 0 0;
      font-size: 13.5px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .ts-dropzone-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      padding: 0 18px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--tool-accent, var(--accent));
      color: var(--tool-accent-ink, var(--accent-ink));
      border: none;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-press, 150ms) var(--ts-ease);
    }

    .ts-dropzone-btn:hover:not(:disabled) {
      background: var(--tool-accent-hover, var(--accent-hover));
    }

    .ts-dropzone-btn:active:not(:disabled) {
      transform: scale(0.98);
    }

    .ts-dropzone-btn:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 2px;
    }

    .ts-dropzone-limits {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    @media (max-width: 640px) {
      .ts-dropzone-card.is-compact {
        flex-direction: column;
        text-align: center;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-dropzone-card,
      .ts-dropzone-btn {
        transition: none;
      }
    }
  `]
})
export class TsFileDropzoneComponent {
  readonly accept = input<string>('.pdf,application/pdf');
  readonly multiple = input<boolean>(false);
  readonly icon = input<string>('upload-cloud');
  readonly heading = input<string>('Drop PDF here');
  readonly subtext = input<string>('Or choose a file from your device');
  readonly buttonLabel = input<string>('Select PDF');
  readonly limitsText = input<string>('');
  readonly ariaLabel = input<string>('Drop PDF files here or press Enter to browse');
  readonly disabled = input<boolean>(false);
  readonly compact = input<boolean>(false);

  readonly filesSelected = output<File[]>();

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  readonly isDragOver = signal<boolean>(false);

  openPicker(): void {
    if (this.disabled()) return;
    this.fileInput()?.nativeElement.click();
  }

  onInputChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const files = inputEl?.files ? Array.from(inputEl.files) : [];
    if (files.length > 0) {
      this.filesSelected.emit(files);
    }
    if (inputEl) {
      inputEl.value = '';
    }
  }

  onDragOver(event: DragEvent): void {
    if (this.disabled() || !this.hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    this.isDragOver.set(true);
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
    if (this.disabled()) return;
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      this.filesSelected.emit(files);
    }
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  resetDrag(): void {
    this.isDragOver.set(false);
  }

  private hasFiles(event: DragEvent): boolean {
    return !!event.dataTransfer?.types && Array.from(event.dataTransfer.types).includes('Files');
  }
}
