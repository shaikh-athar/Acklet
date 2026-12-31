// apps/tool-resume-builder/src/components/resume-accordion-section.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';

@Component({
  selector: 'app-resume-accordion-section',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      [id]="'section-' + sectionId()"
      [attr.data-section-id]="sectionId()"
      class="rb-acc-card"
      [class.is-open]="open()"
      [attr.aria-labelledby]="'acc-heading-' + sectionId()"
    >
      <header class="rb-acc-head-bar">
        <button
          type="button"
          class="rb-acc-trigger"
          [id]="'acc-trigger-' + sectionId()"
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="'acc-body-' + sectionId()"
          [attr.data-accordion-toggle]="sectionId()"
          (click)="toggled.emit()"
        >
          <span
            class="rb-acc-status-icon"
            [class.is-warn]="hasError()"
            [class.is-done]="completed() && !hasError()"
            aria-hidden="true"
          >
            @if (hasError()) {
              <ts-icon name="alert-triangle" [size]="14" />
            } @else if (completed()) {
              <ts-icon name="check" [size]="14" />
            } @else {
              <span class="rb-acc-idle-dot"></span>
            }
          </span>

          <span class="rb-acc-title-wrap">
            <h2 [id]="'acc-heading-' + sectionId()" class="rb-acc-title">
              {{ title() }}
              @if (requiredMark()) {
                <span class="rb-req" aria-hidden="true">*</span>
              }
            </h2>
            @if (!open() && collapsedSummary()) {
              <span class="rb-acc-summary" [attr.data-accordion-summary]="sectionId()">
                {{ collapsedSummary() }}
              </span>
            }
          </span>

          <span class="rb-acc-chevron" [class.is-open]="open()" aria-hidden="true">
            <ts-icon name="chevron-down" [size]="16" />
          </span>
        </button>

        @if (showTipsButton()) {
          <button
            type="button"
            hlmBtn
            variant="ghost"
            size="sm"
            class="rb-acc-tip-btn"
            [attr.aria-label]="'Open ' + title() + ' tips'"
            (click)="tipClicked.emit()"
          >
            <ts-icon name="info" [size]="14" tone="inherit" />
            <span>Tips</span>
          </button>
        }
      </header>

      <div
        [id]="'acc-body-' + sectionId()"
        role="region"
        [attr.aria-labelledby]="'acc-heading-' + sectionId()"
        class="rb-acc-body"
        [class.is-open]="open()"
        [class.is-settled]="settled()"
        [attr.aria-hidden]="!open()"
      >
        <div class="rb-acc-inner" [class.is-settled]="settled()">
          <div class="rb-acc-content">
            <ng-content />
          </div>
        </div>
      </div>
    </section>
  `,
  styles: [`
    :host {
      display: block;
    }

    .rb-acc-card {
      scroll-margin-top: 64px;
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      transition: border-color 180ms ease;
    }

    .rb-acc-card.is-open {
      border-color: color-mix(in srgb, var(--border) 70%, var(--accent) 30%);
    }

    .rb-acc-head-bar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 10px 6px 8px;
    }

    .rb-acc-trigger {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    .rb-acc-trigger:hover {
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.04));
    }

    .rb-acc-trigger:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .rb-acc-status-icon {
      width: 22px;
      height: 22px;
      border-radius: 999px;
      border: 1.5px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text-3);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .rb-acc-status-icon.is-done {
      border-color: var(--success, #059669);
      background: var(--success-soft, rgba(16, 185, 129, 0.14));
      color: var(--success, #047857);
    }

    .rb-acc-status-icon.is-warn {
      border-color: #dc2626;
      background: rgba(220, 38, 38, 0.12);
      color: #dc2626;
    }

    .rb-acc-idle-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: currentColor;
      opacity: 0.55;
    }

    .rb-acc-title-wrap {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 10px;
    }

    .rb-acc-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      line-height: 1.3;
    }

    .rb-req {
      color: var(--danger, #dc2626);
      font-weight: 700;
    }

    .rb-acc-summary {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }

    .rb-acc-chevron {
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transform: rotate(0deg);
      transition: transform 200ms ease-out;
    }

    .rb-acc-chevron.is-open {
      transform: rotate(180deg);
    }

    .rb-acc-tip-btn {
      flex-shrink: 0;
    }

    /* Collapsible grid-template-rows animation: 0fr -> 1fr over 260ms ease-out */
    .rb-acc-body {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows 260ms ease-out;
    }

    .rb-acc-body.is-open {
      grid-template-rows: 1fr;
    }

    .rb-acc-inner {
      min-height: 0;
      overflow: hidden;
      opacity: 0;
      transition: opacity 200ms ease-out 0ms;
    }

    .rb-acc-body.is-open .rb-acc-inner {
      opacity: 1;
      transition: opacity 200ms ease-out 60ms;
    }

    .rb-acc-body.is-open.is-settled,
    .rb-acc-inner.is-settled {
      overflow: visible;
    }

    .rb-acc-body:not(.is-open) .rb-acc-content {
      visibility: hidden;
    }

    .rb-acc-content {
      padding: 4px 18px 18px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-acc-card,
      .rb-acc-chevron,
      .rb-acc-body,
      .rb-acc-inner {
        transition: none !important;
      }
    }
  `],
})
export class ResumeAccordionSectionComponent {
  private readonly destroyRef = inject(DestroyRef);

  readonly sectionId = input.required<string>();
  readonly title = input.required<string>();
  readonly collapsedSummary = input<string>('');
  readonly open = input<boolean>(true);
  readonly completed = input<boolean>(false);
  readonly hasError = input<boolean>(false);
  readonly requiredMark = input<boolean>(false);
  readonly showTipsButton = input<boolean>(true);

  readonly toggled = output<void>();
  readonly tipClicked = output<void>();

  readonly settled = signal(false);
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const isOpen = this.open();
      if (this.settleTimer) {
        clearTimeout(this.settleTimer);
        this.settleTimer = null;
      }
      if (!isOpen) {
        this.settled.set(false);
      } else {
        this.settleTimer = setTimeout(() => {
          this.settled.set(true);
          this.settleTimer = null;
        }, 280);
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.settleTimer) clearTimeout(this.settleTimer);
    });
  }
}
