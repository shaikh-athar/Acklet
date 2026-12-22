// packages/tool-shell/src/components/theme/ts-theme-toggle.component.ts
import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolThemeService } from '../../services/tool-theme.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsAnimatedIconComponent } from '../icon/ts-animated-icon.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-theme-toggle',
  standalone: true,
  imports: [CommonModule, TsAnimatedIconComponent, TranslocoPipe],
  template: `
    <button
      type="button"
      class="ts-theme-btn"
      [class.is-switching]="switchingGlow()"
      (click)="onToggleTheme()"
      (pointerenter)="hovered.set(true)"
      (pointerleave)="hovered.set(false)"
      (focus)="hovered.set(true)"
      (blur)="hovered.set(false)"
      [attr.aria-label]="themeService.effectiveTheme() === 'dark' ? i18n.t('shell.theme.switchToLight') : i18n.t('shell.theme.switchToDark')"
      [title]="i18n.t('shell.theme.toggleTitle')"
    >
      <span class="ts-theme-icon-stage" aria-hidden="true">
        <span
          class="ts-theme-icon sun-icon"
          [class.active]="themeService.effectiveTheme() === 'dark'"
        >
          <ts-animated-icon
            name="sun-medium"
            [size]="18"
            [active]="hovered() && themeService.effectiveTheme() === 'dark'"
            [pulseKey]="sunPulse()"
          />
        </span>
        <span
          class="ts-theme-icon moon-icon"
          [class.active]="themeService.effectiveTheme() === 'light'"
        >
          <ts-animated-icon
            name="moon"
            [size]="18"
            [active]="hovered() && themeService.effectiveTheme() === 'light'"
            [pulseKey]="moonPulse()"
          />
        </span>
      </span>
    </button>
  `,
  styles: [`
    .ts-theme-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      min-width: 36px;
      min-height: 36px;
      border-radius: 10px;
      background: transparent !important;
      border: none !important;
      outline: none;
      color: var(--text-muted);
      cursor: pointer;
      position: relative;
      transition: color 200ms var(--ts-ease, cubic-bezier(0.22, 1, 0.36, 1)),
                  filter 220ms var(--ts-ease, cubic-bezier(0.22, 1, 0.36, 1)),
                  transform 180ms var(--ts-ease, cubic-bezier(0.22, 1, 0.36, 1));
    }

    .ts-theme-btn:hover,
    .ts-theme-btn.is-switching {
      background: transparent !important;
      color: var(--accent, #2563EB);
      border: none !important;
      filter: drop-shadow(0 0 8px rgba(37, 99, 235, 0.55));
      transform: scale(1.08);
    }

    .ts-theme-btn:focus-visible {
      outline: 2px solid var(--accent, #2563EB) !important;
      outline-offset: 2px;
      color: var(--accent, #2563EB);
    }

    .ts-theme-icon-stage {
      position: relative;
      width: 18px;
      height: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .ts-theme-icon {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: rotate(-90deg) scale(0.65);
      transition: opacity 240ms cubic-bezier(0.22, 1, 0.36, 1),
                  transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
      pointer-events: none;
    }

    .ts-theme-icon.active {
      opacity: 1;
      transform: rotate(0deg) scale(1);
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-theme-btn,
      .ts-theme-icon {
        transform: none !important;
        transition: opacity 150ms ease, color 150ms ease !important;
      }
    }
  `]
})
export class TsThemeToggleComponent {
  readonly themeService = inject(ToolThemeService);
  readonly i18n = inject(ToolI18nService);

  readonly hovered = signal(false);
  readonly switchingGlow = signal(false);
  readonly sunPulse = signal(0);
  readonly moonPulse = signal(0);

  private switchTimer: ReturnType<typeof setTimeout> | null = null;

  onToggleTheme(): void {
    this.themeService.toggleTheme();
    const nextTheme = this.themeService.effectiveTheme();
    const triggerPulse = () => {
      if (nextTheme === 'dark') {
        this.sunPulse.update((n) => n + 1);
      } else {
        this.moonPulse.update((n) => n + 1);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(triggerPulse);
    } else {
      triggerPulse();
    }

    this.switchingGlow.set(true);
    if (this.switchTimer) clearTimeout(this.switchTimer);
    this.switchTimer = setTimeout(() => {
      this.switchingGlow.set(false);
      this.switchTimer = null;
    }, 360);
  }
}
