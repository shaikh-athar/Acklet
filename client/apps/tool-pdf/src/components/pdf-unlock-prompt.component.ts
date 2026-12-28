// apps/tool-pdf/src/components/pdf-unlock-prompt.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent, HlmButton } from '@acklet/tool-shell';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-pdf-unlock-prompt',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, HlmButton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pdf-unlock-card" role="region" [attr.aria-label]="'pdf.pdfUnlockPrompt.unlockPasswordProtectedPdfAria' | transloco">
      <div class="pdf-unlock-header">
        <div class="pdf-unlock-icon" aria-hidden="true">
          <ts-icon name="lock" [size]="18" />
        </div>
        <div class="pdf-unlock-copy">
          <strong class="pdf-unlock-title">{{ 'pdf.pdfUnlockPrompt.isPasswordProtected' | transloco : { v0: (filename()) } }}</strong>
          <span class="pdf-unlock-sub">{{ 'pdf.pdfUnlockPrompt.enterThePasswordToUnlockIt' | transloco }}</span>
        </div>
      </div>

      <form class="pdf-unlock-form" (ngSubmit)="submitUnlock()">
        <input
          type="password"
          class="pdf-unlock-input"
          [ngModel]="password()"
          (ngModelChange)="password.set($event)"
          name="pdfPassword"
          [placeholder]="'pdf.pdfUnlockPrompt.pdfPasswordPlaceholder' | transloco"
          autocomplete="off"
          [disabled]="isUnlocking()"
          [attr.aria-label]="'pdf.pdfUnlockPrompt.pdfPasswordPlaceholder' | transloco"
        />
        <button
          type="submit"
          hlmBtn class="pdf-unlock-btn"
          [disabled]="isUnlocking() || !password().trim()"
        >
          <ts-icon name="unlock" [size]="15" />
          <span>{{ isUnlocking() ? 'Unlocking...' : 'Unlock' }}</span>
        </button>
        <button
          type="button"
          class="pdf-unlock-cancel"
          [disabled]="isUnlocking()"
          (click)="cancel.emit()"
        >
          {{ 'common.actions.cancel' | transloco }}
        </button>
      </form>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .pdf-unlock-card {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 16px;
      border-radius: var(--ts-radius-inner, 16px);
      border: 1px solid var(--warning-border);
      background: var(--warning-soft);
    }

    .pdf-unlock-header {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .pdf-unlock-icon {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--warning);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .pdf-unlock-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .pdf-unlock-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
      word-break: break-word;
    }

    .pdf-unlock-sub {
      font-size: 13px;
      color: var(--text-2);
    }

    .pdf-unlock-form {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .pdf-unlock-input {
      flex: 1 1 200px;
      height: 40px;
      padding: 0 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border-strong, var(--border));
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text);
      font-size: 14px;
    }

    .pdf-unlock-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 40px;
      padding: 0 16px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--tool-accent, var(--accent));
      color: var(--tool-accent-ink, var(--accent-ink));
      border: none;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .pdf-unlock-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .pdf-unlock-cancel {
      height: 40px;
      padding: 0 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text-2);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .pdf-unlock-input:focus-visible,
    .pdf-unlock-btn:focus-visible,
    .pdf-unlock-cancel:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 2px;
    }
  `]
})
export class PdfUnlockPromptComponent {
  readonly filename = input.required<string>();
  readonly isUnlocking = input<boolean>(false);

  readonly unlock = output<string>();
  readonly cancel = output<void>();

  readonly password = signal<string>('');

  submitUnlock(): void {
    const pwd = this.password().trim();
    if (!pwd || this.isUnlocking()) return;
    this.unlock.emit(pwd);
  }
}
