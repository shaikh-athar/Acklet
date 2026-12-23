import { Component, inject, input, output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolRegistryItem } from '@acklet/tool-registry';
import { TsIconComponent } from '../icon/ts-icon.component';
import { RevealDirective } from '../../directives/reveal.directive';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-about-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TsIconComponent, RevealDirective, TranslocoPipe],
  template: `
    @if (tool(); as currentTool) {
      <div class="ts-about-card-root" appReveal [revealDelay]="0">
        <div class="ts-about-card-header">
          <div class="ts-about-card-title-group">
            <span class="ts-about-card-title">{{ i18n.t('aboutPanel.aboutTool', { name: i18n.resolveToolName(currentTool) }) }}</span>
          </div>
          <button 
            type="button" 
            class="ts-about-action-btn"
            (click)="readMore.emit()"
            [attr.aria-label]="i18n.t('shell.aboutCard.readMoreAria')"
          >
            <span>{{ i18n.t('shell.aboutCard.readMore') }}</span>
            <ts-icon name="arrow-right" [size]="14" />
          </button>
        </div>

        <div class="ts-about-card-body">
          <p class="ts-about-desc-text">{{ i18n.resolveToolText(currentTool.slug, 'shortDescription', currentTool.shortDescription) }}</p>
        </div>
      </div>
    }
  `,
  styles: [`
    .ts-about-card-root {
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--ts-surface-raised-border, rgba(15, 23, 42, 0.06));
      border-radius: var(--ts-radius-card, 20px);
      padding: 20px 24px;
      box-shadow: var(--ts-surface-raised-shadow);
      transition: opacity 0.65s cubic-bezier(0.22, 1, 0.36, 1),
                  transform 0.65s cubic-bezier(0.22, 1, 0.36, 1),
                  background-color var(--ts-dur-base, 200ms) var(--ts-ease),
                  border-color var(--ts-dur-base, 200ms) var(--ts-ease);
      transition-delay: var(--reveal-delay, 0ms);
      user-select: text;
    }

    .ts-about-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 8px;
    }

    .ts-about-card-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .ts-about-card-title {
      font-family: var(--ts-font-heading);
      font-size: 18px;
      font-weight: 600;
      color: var(--text);
      letter-spacing: var(--ts-tracking-tight);
    }

    .ts-about-action-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      font-size: 13px;
      font-weight: 500;
      color: var(--text);
      background: var(--accent-soft);
      border: 1px solid var(--border);
      border-radius: 9999px;
      cursor: pointer;
      transition: all var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .ts-about-action-btn:hover {
      background: var(--surface-hover);
      color: var(--text);
    }

    .ts-about-desc-text {
      font-size: 14.5px;
      color: var(--text-muted);
      line-height: 1.6;
      max-width: 72ch;
      margin: 0;
    }
  `]
})
export class TsAboutCardComponent {
  readonly i18n = inject(ToolI18nService);
  readonly tool = input<ToolRegistryItem | null>(null);
  readonly readMore = output<void>();
}
