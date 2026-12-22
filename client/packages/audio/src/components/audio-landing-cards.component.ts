// packages/audio/src/components/audio-landing-cards.component.ts
import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '@acklet/tool-shell';

import { TranslocoPipe } from '@jsverse/transloco';
export interface AudioOptionCardItem {
  id: string;
  icon: string;
  title: string;
  description: string;
}

@Component({
  selector: 'acklet-audio-landing-cards',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="alc-stage" [attr.aria-labelledby]="headingId()">
      <div class="alc-header">
        <h1 [id]="headingId()" class="alc-title">
          {{ headingPrefix() }}
          @if (headingAccent()) {
            <span class="alc-title-accent">{{ headingAccent() }}</span>
          }
        </h1>
        <p class="alc-subtitle">{{ subheading() }}</p>
      </div>

      <div class="alc-grid" role="list">
        @for (card of options(); track card.id) {
          <button
            type="button"
            role="listitem"
            class="alc-card"
            (click)="optionSelected.emit(card.id)"
          >
            <div class="alc-icon-tile" aria-hidden="true">
              <ts-icon [name]="card.icon" [size]="22" />
            </div>

            <div class="alc-card-copy">
              <span class="alc-card-title">{{ card.title }}</span>
              <span class="alc-card-desc">{{ card.description }}</span>
            </div>

            <div class="alc-card-arrow" aria-hidden="true">
              <ts-icon name="arrow-right" [size]="18" />
            </div>
          </button>
        }
      </div>

      @if (privacyText()) {
        <div class="alc-privacy-pill" role="note">
          <ts-icon name="shield-check" [size]="15" class="alc-privacy-icon" />
          <span>{{ privacyText() }}</span>
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      display: flex;
      width: 100%;
      justify-content: center;
    }

    .alc-stage {
      width: 100%;
      max-width: 700px;
      min-height: calc(100dvh - 180px);
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 24px;
      padding: 24px 12px;
      animation: alcEnter 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes alcEnter {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .alc-header {
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .alc-title {
      margin: 0;
      font-size: clamp(28px, 4vw, 40px);
      line-height: 1.15;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text);
    }

    .alc-title-accent {
      color: var(--accent);
    }

    .alc-subtitle {
      margin: 0;
      font-size: 15px;
      line-height: 1.5;
      color: var(--text-2);
    }

    .alc-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .alc-card {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 18px;
      border-radius: var(--shell-radius, var(--ts-radius-card, 20px));
      background: linear-gradient(
        180deg,
        color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a1, .52) * 58%), transparent),
        color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a2, .34) * 52%), transparent)
      );
      -webkit-backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
      backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
      border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 45%, var(--border));
      box-shadow: var(--ts-edge), var(--ts-shadow);
      cursor: pointer;
      text-align: left;
      transition: transform 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
    }

    :host-context([data-theme="dark"]) .alc-card,
    [data-theme="dark"] .alc-card {
      background: linear-gradient(
        180deg,
        color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a1, .52) * 62%), transparent),
        color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a2, .34) * 56%), transparent)
      );
    }

    .alc-card:hover {
      transform: translateY(-2px);
      border-color: var(--accent-border);
      box-shadow: var(--ts-edge), var(--ts-shadow), 0 0 0 1px var(--accent-border);
    }

    .alc-card:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .alc-icon-tile {
      width: 44px;
      height: 44px;
      border-radius: var(--ts-radius-control, 12px);
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      color: var(--accent-strong);
      flex-shrink: 0;
    }

    .alc-card-copy {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .alc-card-title {
      font-size: 15.5px;
      font-weight: 700;
      color: var(--text);
    }

    .alc-card-desc {
      font-size: 13px;
      line-height: 1.4;
      color: var(--text-2);
    }

    .alc-card-arrow {
      color: var(--text-3);
      flex-shrink: 0;
      transition: transform 150ms ease, color 150ms ease;
    }

    .alc-card:hover .alc-card-arrow {
      color: var(--accent-strong);
      transform: translateX(2px);
    }

    .alc-privacy-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      border-radius: 9999px;
      background: color-mix(in srgb, var(--accent-soft, rgba(37, 99, 235, 0.08)) 42%, var(--ts-surface-raised, #FFFFFF));
      border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 50%, var(--border));
      color: var(--text-2);
      font-size: 12.5px;
      font-weight: 500;
    }

    :host-context([data-theme="dark"]) .alc-privacy-pill,
    [data-theme="dark"] .alc-privacy-pill {
      background: rgba(255, 255, 255, 0.05);
      border-color: rgba(255, 255, 255, 0.12);
    }

    .alc-privacy-icon {
      color: var(--success, #10B981);
      flex-shrink: 0;
    }

    @media (max-width: 720px) {
      .alc-stage {
        min-height: calc(100dvh - 150px);
        padding: 16px 8px;
      }

      .alc-grid {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class AudioLandingCardsComponent {
  readonly headingId = input<string>('audio-landing-heading');
  readonly headingPrefix = input.required<string>();
  readonly headingAccent = input<string>('');
  readonly subheading = input.required<string>();
  readonly privacyText = input<string>('');
  readonly options = input.required<readonly AudioOptionCardItem[]>();

  readonly optionSelected = output<string>();
}
