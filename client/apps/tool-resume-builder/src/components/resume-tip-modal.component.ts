// apps/tool-resume-builder/src/components/resume-tip-modal.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';
import type { GuidedSectionMeta } from '../config/local-suggestions.config';

@Component({
  selector: 'app-resume-tip-modal',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open() && tip(); as t) {
      <div
        class="rb-tip-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rb-tip-modal-title"
        (click)="handleClose(false)"
      >
        <div class="rb-tip-card" (click)="$event.stopPropagation()">
          <div class="rb-tip-head">
            <div class="rb-tip-kicker">
              <ts-icon name="info" [size]="15" />
              <span>{{ t.label }} guidance · Truth-locked</span>
            </div>
            <button
              type="button"
              class="rb-tip-x"
              aria-label="Close guidance modal"
              (click)="handleClose(false)"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </div>

          <h2 id="rb-tip-modal-title" class="rb-tip-title">{{ t.tipTitle }}</h2>
          <p class="rb-tip-body">{{ t.tipBody }}</p>

          <ul class="rb-tip-list">
            @for (bullet of t.tipBullets; track bullet) {
              <li>{{ bullet }}</li>
            }
          </ul>

          <div class="rb-tip-footer">
            <label class="rb-tip-checkbox">
              <input
                type="checkbox"
                [checked]="dontShowAgain()"
                (change)="dontShowAgain.set($any($event.target).checked)"
              />
              <span>Don't show again</span>
            </label>

            <div class="rb-tip-actions">
              <button
                type="button"
                hlmBtn
                variant="ghost"
                size="sm"
                (click)="handleClose(true)"
              >
                Skip
              </button>
              <button type="button" hlmBtn size="sm" (click)="handleClose(false)">
                Got it
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .rb-tip-backdrop {
      position: fixed;
      inset: 0;
      z-index: 950;
      background: rgba(2, 6, 23, 0.48);
      backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      animation: rbTipFade 160ms ease-out;
    }

    .rb-tip-card {
      width: 100%;
      max-width: 440px;
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text);
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-shadow: 0 20px 44px rgba(15, 23, 42, 0.22);
      animation: rbTipSlide 180ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    .rb-tip-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rb-tip-kicker {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
    }

    .rb-tip-x {
      width: 28px;
      height: 28px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .rb-tip-x:hover {
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
    }

    .rb-tip-title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
      letter-spacing: -0.01em;
    }

    .rb-tip-body {
      margin: 0;
      font-size: 13.5px;
      color: var(--text-2);
      line-height: 1.5;
    }

    .rb-tip-list {
      margin: 0;
      padding: 0 0 0 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
      color: var(--text);
      line-height: 1.45;
    }

    .rb-tip-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .rb-tip-checkbox {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      color: var(--text-2);
      cursor: pointer;
      user-select: none;
    }

    .rb-tip-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    @keyframes rbTipFade {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes rbTipSlide {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-tip-backdrop,
      .rb-tip-card {
        animation: none;
      }
    }
  `],
})
export class ResumeTipModalComponent {
  readonly open = input<boolean>(false);
  readonly tip = input<GuidedSectionMeta | null>(null);

  readonly closed = output<{ dontShowAgain: boolean; skipped: boolean }>();

  readonly dontShowAgain = signal(false);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) {
      this.handleClose(true);
    }
  }

  handleClose(skipped: boolean): void {
    const persistDisable = this.dontShowAgain();
    this.dontShowAgain.set(false);
    this.closed.emit({ dontShowAgain: persistDisable, skipped });
  }
}
