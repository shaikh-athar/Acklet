// apps/tool-resume-builder/src/components/onboarding/onboarding-position.component.ts
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';

@Component({
  selector: 'app-onboarding-position',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-pos-wrap">
      <h1 tabindex="-1" class="rb-pos-headline">Which position is this resume for?</h1>
      <p class="rb-pos-subline">
        Select the role detected from your resume or add a custom target title.
      </p>

      <div class="rb-pos-list" role="radiogroup" aria-label="Target resume position">
        @for (opt of onboarding.detectedPositions(); track opt.id) {
          <button
            type="button"
            role="radio"
            class="rb-pos-card"
            [class.is-selected]="onboarding.selectedPositionId() === opt.id"
            [attr.aria-checked]="onboarding.selectedPositionId() === opt.id"
            (click)="onboarding.selectPosition(opt.id)"
          >
            <div class="rb-pos-top">
              <strong class="rb-pos-title">{{ opt.title }}</strong>
              <span
                class="rb-pos-check"
                [class.is-visible]="onboarding.selectedPositionId() === opt.id"
                aria-hidden="true"
              >
                <ts-icon name="check" [size]="15" />
              </span>
            </div>

            @if (opt.skills.length > 0 || opt.metaTags.length > 0) {
              <div class="rb-chip-row">
                @for (tag of opt.metaTags; track tag) {
                  <span class="rb-meta-chip">{{ tag }}</span>
                }
                @for (skill of opt.skills; track skill) {
                  <span class="rb-skill-chip">{{ skill }}</span>
                }
              </div>
            }
          </button>
        }

        @if (!addingCustom()) {
          <button type="button" class="rb-new-pos-btn" (click)="openCustom()">
            <ts-icon name="plus" [size]="16" />
            <span>New position</span>
          </button>
        } @else {
          <form class="rb-custom-pos-card" (submit)="submitCustom($event)">
            <label for="rb-custom-pos-input" class="rb-custom-label">Enter target job title</label>
            <div class="rb-custom-row">
              <input
                id="rb-custom-pos-input"
                type="text"
                class="rb-custom-input"
                placeholder="e.g. Product Manager"
                [value]="customDraft()"
                (input)="customDraft.set($any($event.target).value)"
                autofocus
              />
              <button type="submit" hlmBtn size="sm" class="rb-custom-add" [disabled]="!customDraft().trim()">
                Add
              </button>
            </div>
          </form>
        }
      </div>

      <div class="rb-primary-action-wrap">
        <button
          type="button"
          hlmBtn
          size="lg"
          class="rb-cta-primary"
          [disabled]="!onboarding.selectedPosition()"
          (click)="goNext()"
        >
          Continue
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-pos-wrap {
      width: 100%;
      max-width: 480px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 16px;
    }

    .rb-pos-headline {
      margin: 0;
      font-size: clamp(26px, 4vw, 33px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rb-pos-subline {
      margin: 0;
      font-size: 14px;
      color: var(--text-2, #475569);
    }

    .rb-pos-list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 12px;
      text-align: left;
    }

    .rb-pos-card {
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

    .rb-pos-card:hover {
      transform: translateY(-1px);
    }

    .rb-pos-card.is-selected {
      border-color: var(--accent, #2563eb);
    }

    .rb-pos-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .rb-pos-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text, #111827);
    }

    .rb-pos-check {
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

    .rb-pos-check.is-visible {
      opacity: 1;
      transform: scale(1);
    }

    .rb-chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rb-meta-chip,
    .rb-skill-chip {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--accent-soft, rgba(37, 99, 235, 0.1));
      color: var(--accent-strong, #1d4ed8);
      border: 1px solid var(--accent-border, rgba(37, 99, 235, 0.2));
    }

    .rb-new-pos-btn {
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
      transition: border-color 180ms ease;
    }

    .rb-new-pos-btn:hover {
      border-color: var(--accent, #2563eb);
    }

    .rb-custom-pos-card {
      padding: 16px;
      border-radius: 16px;
      border: 1.5px solid var(--accent, #2563eb);
      background: var(--shell-card, #ffffff);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rb-custom-label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-2, #475569);
    }

    .rb-custom-row {
      display: flex;
      gap: 8px;
    }

    .rb-custom-input {
      flex: 1;
      height: 40px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-strong, rgba(15, 23, 42, 0.2));
      background: var(--ts-surface-inset, #f8fafc);
      color: var(--text, #111827);
      font-size: 14px;
    }

    .rb-custom-add {
      height: 40px;
      padding: 0 16px;
    }

    .rb-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
      margin-top: 4px;
    }

    .rb-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 48px;
    }

    .rb-cta-primary:disabled {
      opacity: 0.45;
      cursor: not-allowed;
      box-shadow: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-pos-card,
      .rb-pos-check,
      .rb-new-pos-btn,
      .rb-cta-primary {
        transition: none !important;
      }
    }
  `],
})
export class OnboardingPositionComponent {
  readonly onboarding = inject(ResumeOnboardingService);
  private readonly router = inject(Router);

  readonly addingCustom = signal(false);
  readonly customDraft = signal('');

  openCustom(): void {
    this.addingCustom.set(true);
  }

  submitCustom(event: Event): void {
    event.preventDefault();
    if (this.onboarding.addCustomPosition(this.customDraft())) {
      this.customDraft.set('');
      this.addingCustom.set(false);
    }
  }

  goNext(): void {
    if (!this.onboarding.selectedPosition()) return;
    void this.router.navigateByUrl(this.onboarding.startUrl('template'));
  }
}
