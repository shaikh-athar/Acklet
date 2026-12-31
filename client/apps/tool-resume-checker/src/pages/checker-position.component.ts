// apps/tool-resume-checker/src/pages/checker-position.component.ts
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HlmButtonImports, ToolI18nService, TsIconComponent } from '@acklet/tool-shell';
import { CheckerStageShellComponent } from '../components/checker-stage-shell.component';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-checker-position',
  standalone: true,
  imports: [CommonModule, CheckerStageShellComponent, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.report()) {
      <app-checker-stage-shell [stepNumber]="2" backScreen="report">
        <div class="rc-pos-wrap">
          <h1 tabindex="-1" class="rc-pos-headline">{{ i18n.t('resumeChecker.flow.positionHeadline') }}</h1>
          <p class="rc-pos-subline">
            {{ i18n.t('resumeChecker.flow.positionSubline') }}
          </p>

          <div
            class="rc-pos-list"
            role="radiogroup"
            [attr.aria-label]="i18n.t('resumeChecker.flow.positionAria')"
          >
            @for (opt of state.detectedPositions(); track opt.id) {
              <button
                type="button"
                role="radio"
                class="rc-pos-card"
                [class.is-selected]="state.selectedPositionId() === opt.id"
                [attr.aria-checked]="state.selectedPositionId() === opt.id"
                (click)="state.selectPosition(opt.id)"
              >
                <div class="rc-pos-top">
                  <strong class="rc-pos-title">{{ opt.title }}</strong>
                  <span
                    class="rc-pos-check"
                    [class.is-visible]="state.selectedPositionId() === opt.id"
                    aria-hidden="true"
                  >
                    <ts-icon name="check" [size]="15" />
                  </span>
                </div>

                @if (opt.skills.length > 0 || opt.metaTags.length > 0) {
                  <div class="rc-chip-row">
                    @for (tag of opt.metaTags; track tag) {
                      <span class="rc-meta-chip">{{ tag }}</span>
                    }
                    @for (skill of opt.skills; track skill) {
                      <span class="rc-skill-chip">{{ skill }}</span>
                    }
                  </div>
                }
              </button>
            }

            @if (!addingCustom()) {
              <button type="button" class="rc-new-pos-btn" (click)="openCustom()">
                <ts-icon name="plus" [size]="16" />
                <span>{{ i18n.t('resumeChecker.flow.newPosition') }}</span>
              </button>
            } @else {
              <form class="rc-custom-pos-card" (submit)="submitCustom($event)">
                <label for="rc-custom-pos-input" class="rc-custom-label">
                  {{ i18n.t('resumeChecker.flow.customPositionLabel') }}
                </label>
                <div class="rc-custom-row">
                  <input
                    id="rc-custom-pos-input"
                    type="text"
                    class="rc-custom-input"
                    [placeholder]="i18n.t('resumeChecker.flow.customPositionPlaceholder')"
                    [value]="customDraft()"
                    (input)="customDraft.set($any($event.target).value)"
                    autofocus
                  />
                  <button type="submit" hlmBtn size="sm" class="rc-custom-add" [disabled]="!customDraft().trim()">
                    {{ i18n.t('resumeChecker.flow.addPosition') }}
                  </button>
                </div>
              </form>
            }
          </div>

          <div class="rc-primary-action-wrap">
            <button
              type="button"
              hlmBtn
              size="lg"
              class="rc-cta-primary"
              [disabled]="!state.getSelectedPositionTitle()"
              (click)="goNext()"
            >
              {{ i18n.t('resumeChecker.flow.continue') }}
            </button>
          </div>
        </div>
      </app-checker-stage-shell>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-pos-wrap {
      width: 100%;
      max-width: 480px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 16px;
    }

    .rc-pos-headline {
      margin: 0;
      font-size: clamp(26px, 4vw, 33px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rc-pos-subline {
      margin: 0;
      font-size: 14px;
      color: var(--text-2, #475569);
    }

    .rc-pos-list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 12px;
      text-align: left;
    }

    .rc-pos-card {
      width: 100%;
      padding: 18px 20px;
      border-radius: 18px;
      border: 2px solid var(--border, rgba(15, 23, 42, 0.1));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
      display: flex;
      flex-direction: column;
      gap: 10px;
      cursor: pointer;
      color: inherit;
      text-align: left;
      transition: border-color 180ms ease, transform 180ms ease;
    }

    .rc-pos-card:hover {
      transform: translateY(-1px);
    }

    .rc-pos-card.is-selected {
      border-color: var(--accent, #2563eb);
    }

    .rc-pos-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .rc-pos-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text, #111827);
    }

    .rc-pos-check {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--accent, #2563eb);
      color: var(--accent-ink, #ffffff);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: scale(0.85);
      transition: opacity 180ms ease, transform 180ms ease;
      flex-shrink: 0;
    }

    .rc-pos-check.is-visible {
      opacity: 1;
      transform: scale(1);
    }

    .rc-chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rc-meta-chip,
    .rc-skill-chip {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--accent-soft, rgba(37, 99, 235, 0.1));
      color: var(--accent-strong, #1d4ed8);
      border: 1px solid var(--accent-border, rgba(37, 99, 235, 0.2));
    }

    .rc-new-pos-btn {
      width: 100%;
      padding: 14px 18px;
      border-radius: 16px;
      border: 1.5px dashed var(--border-strong, rgba(15, 23, 42, 0.22));
      background: var(--shell-card, #ffffff);
      color: var(--text, #111827);
      font-size: 14.5px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      transition: border-color 160ms ease;
    }

    .rc-new-pos-btn:hover {
      border-color: var(--accent, #2563eb);
    }

    .rc-custom-pos-card {
      padding: 16px;
      border-radius: 16px;
      border: 1.5px solid var(--accent, #2563eb);
      background: var(--shell-card, #ffffff);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-custom-label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-2, #475569);
    }

    .rc-custom-row {
      display: flex;
      gap: 8px;
    }

    .rc-custom-input {
      flex: 1;
      height: 40px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-strong, rgba(15, 23, 42, 0.2));
      background: var(--ts-surface-inset, #f8fafc);
      color: var(--text, #111827);
      font-size: 14px;
    }

    .rc-custom-add {
      height: 40px;
      padding: 0 16px;
    }

    .rc-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
      margin-top: 4px;
    }

    .rc-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 48px;
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-pos-card,
      .rc-pos-check,
      .rc-cta-primary {
        transition: none !important;
      }
    }
  `],
})
export class CheckerPositionComponent implements OnInit {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly addingCustom = signal(false);
  readonly customDraft = signal('');

  ngOnInit(): void {
    if (!this.state.report()) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
    }
  }

  openCustom(): void {
    this.addingCustom.set(true);
  }

  submitCustom(event: Event): void {
    event.preventDefault();
    if (this.state.addCustomPosition(this.customDraft())) {
      this.customDraft.set('');
      this.addingCustom.set(false);
    }
  }

  goNext(): void {
    if (!this.state.getSelectedPositionTitle()) return;
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'template'));
  }
}
