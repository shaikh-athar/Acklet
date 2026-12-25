// apps/tool-resume-builder/src/components/resume-upload-import.component.ts
import { ChangeDetectionStrategy, Component, effect, inject, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  HlmAlertImports,
  HlmBadgeImports,
  HlmButtonImports,
  ToastService,
  TsFileDropzoneComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import type { ParsedUploadResult, ResumeData } from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';
import { parseUploadedResumeFile } from '../utils/resume-parser.util';

@Component({
  selector: 'app-resume-upload-import',
  standalone: true,
  imports: [
    CommonModule,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    TsFileDropzoneComponent,
    TsIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rb-import-card" aria-labelledby="rb-import-heading">
      <div class="rb-import-head">
        <div>
          <h2 id="rb-import-heading" class="rb-import-title">Upload &amp; rebuild from PDF or DOCX</h2>
          <p class="rb-import-sub">
            Parsed locally in your browser. Nothing is saved until you confirm below.
          </p>
        </div>
        <button type="button" hlmBtn variant="ghost" size="sm" (click)="closed.emit()">
          Close
        </button>
      </div>

      <ts-file-dropzone
        [compact]="true"
        [accept]="'.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'"
        [multiple]="false"
        icon="upload-cloud"
        heading="Drop your PDF or DOCX resume here"
        subtext="Or choose a file from your device or clipboard"
        [buttonLabel]="parsing() ? 'Parsing file…' : 'Choose PDF or DOCX'"
        limitsText="PDF or DOCX · Max 8 MB"
        [disabled]="parsing()"
        (filesSelected)="onFilesDroppedOrSelected($event)"
        (filesRejected)="onFilesRejected($event)"
      />

      @if (result(); as res) {
        <div class="rb-file-pill">
          <ts-icon name="file-check" [size]="14" />
          <span>{{ res.fileName }} ({{ res.fileType.toUpperCase() }})</span>
        </div>
      }

      @if (errorMessage(); as err) {
        <div hlmAlert variant="destructive">
          <ts-icon name="alert-triangle" [size]="16" />
          <div hlmAlertDescription>{{ err }}</div>
        </div>
      }

      @if (result(); as res) {
        <div class="rb-conf-grid">
          @for (c of res.confidences; track c.section) {
            <div class="rb-conf-card">
              <div class="rb-conf-top">
                <strong>{{ c.section }}</strong>
                <span
                  hlmBadge
                  [variant]="c.confidence === 'high' ? 'default' : 'secondary'"
                >
                  {{ c.confidence }}
                </span>
              </div>
              <small>{{ c.note }}</small>
            </div>
          }
        </div>

        @if (res.unreadableItems.length > 0) {
          <div class="rb-unreadable-box">
            <strong>Unreadable / please check ({{ res.unreadableItems.length }})</strong>
            <ul>
              @for (item of res.unreadableItems; track $index) {
                <li>
                  <code>{{ item.rawText }}</code> — <span>{{ item.reason }}</span>
                </li>
              }
            </ul>
          </div>
        }

        <div class="rb-import-footer">
          <button type="button" hlmBtn variant="ghost" size="sm" (click)="discard()">
            Discard
          </button>
          <button type="button" hlmBtn size="sm" (click)="confirmImport(res.extractedData)">
            <ts-icon name="check" [size]="14" tone="inherit" />
            Confirm &amp; load into draft
          </button>
        </div>
      }
    </section>
  `,
  styles: [RESUME_SHARED_STYLES, `
    .rb-import-card {
      padding: 14px 16px;
      border-radius: var(--ts-radius-inner, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .rb-import-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }

    .rb-import-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-import-sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--text-2);
    }

    .rb-file-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-conf-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }

    .rb-conf-card {
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rb-conf-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
    }

    .rb-conf-card small {
      font-size: 11px;
      color: var(--text-2);
      line-height: 1.35;
    }

    .rb-unreadable-box {
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--warning-border);
      background: var(--warning-soft);
      font-size: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-unreadable-box ul {
      margin: 0;
      padding-left: 16px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rb-import-footer {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }

    @media (max-width: 720px) {
      .rb-conf-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `],
})
export class ResumeUploadImportComponent {
  private readonly toast = inject(ToastService, { optional: true });
  private readonly state = inject(ResumeStateService);
  readonly imported = output<ResumeData>();
  readonly closed = output<void>();

  readonly parsing = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly result = signal<ParsedUploadResult | null>(null);

  constructor() {
    effect(() => {
      const pending = this.state.pendingImportFile();
      if (pending) {
        const consumed = this.state.consumePendingImportFile();
        if (consumed) {
          void this.parseFile(consumed);
        }
      }
    });
  }

  async onFilesDroppedOrSelected(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    await this.parseFile(files[0]);
  }

  onFilesRejected(rejected: Array<{ file: File; reason: string }>): void {
    if (rejected && rejected.length > 0) {
      this.errorMessage.set(rejected[0].reason);
    }
  }

  private async parseFile(file: File): Promise<void> {
    if (file.size > 8 * 1024 * 1024) {
      this.errorMessage.set('Please select a PDF or DOCX smaller than 8 MB.');
      return;
    }
    this.parsing.set(true);
    this.errorMessage.set(null);
    try {
      const parsed = await parseUploadedResumeFile(file);
      this.result.set(parsed);
    } catch (err) {
      console.error('[ResumeUploadImport]', err);
      this.errorMessage.set(
        err instanceof Error && err.message
          ? err.message
          : 'Could not extract text from this file. Check that it is an unlocked PDF or DOCX.'
      );
    } finally {
      this.parsing.set(false);
    }
  }

  discard(): void {
    this.result.set(null);
    this.errorMessage.set(null);
  }

  confirmImport(data: ResumeData): void {
    this.imported.emit(data);
    this.toast?.success('Loaded extracted details into your draft. Review each step before exporting.');
  }
}
