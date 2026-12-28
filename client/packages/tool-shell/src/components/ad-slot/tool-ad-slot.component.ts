// packages/tool-shell/src/components/ad-slot/tool-ad-slot.component.ts
import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolAdService } from '../../services/tool-ad.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-ad-slot, lib-tool-ad-slot',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isRendered()) {
      <div
        class="tool-ad-container"
        [attr.data-placement]="placement()"
        [attr.data-size]="size()"
        [attr.data-slot-id]="slotId()"
      >
        <div class="tool-ad-label">{{ 'shell.toolAdSlot.advertisement' | transloco }}</div>
        <div class="tool-ad-render-box">
          <div class="tool-ad-placeholder">
            <span>{{ 'shell.toolAdSlot.sponsoredSlot' | transloco : { v0: (size()) } }}</span>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tool-ad-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      margin: 16px 0;
      width: 100%;
    }

    .tool-ad-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-3, #64748B);
      margin-bottom: 4px;
    }

    .tool-ad-render-box {
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.03));
      border: 1px dashed var(--border, rgba(15, 23, 42, 0.12));
      border-radius: var(--ts-radius-control, 12px);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      width: 100%;
      min-height: 90px;
    }

    :host-context([data-theme="dark"]) .tool-ad-render-box,
    [data-theme="dark"] .tool-ad-render-box {
      background: rgba(255, 255, 255, 0.03);
      border-color: rgba(255, 255, 255, 0.1);
    }

    [data-size="skyscraper"] .tool-ad-render-box {
      min-height: 600px;
      width: 160px;
    }

    [data-size="leaderboard"] .tool-ad-render-box {
      min-height: 90px;
      max-width: 728px;
    }

    [data-size="responsive"] .tool-ad-render-box {
      min-height: 110px;
    }

    .tool-ad-placeholder {
      font-size: 12px;
      color: var(--text-3, #64748B);
    }
  `]
})
export class ToolAdSlotComponent {
  readonly placement = input.required<string>();
  readonly size = input<'skyscraper' | 'leaderboard' | 'responsive' | 'rectangle'>('responsive');

  readonly adService = inject(ToolAdService);

  readonly slotId = computed<string | undefined>(() => {
    return this.adService.getSlotId(this.placement());
  });

  readonly isRendered = computed<boolean>(() => {
    return this.adService.isAdEnabled() && Boolean(this.slotId());
  });
}

export { ToolAdSlotComponent as AdSlotComponent };
