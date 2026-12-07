// apps/tool-timezone-converter/src/components/world-clock/world-clock-tab.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  HlmBadgeImports,
  HlmButtonImports,
  HlmEmptyImports,
  HlmTooltipImports,
  TsIconComponent,
} from '@acklet/tool-shell';
import { TimeFormatMode, WorldClockCardData } from '../../models/timezone.models';
import { buildWorldClockCard } from '../../services/timezone-engine';
import { computeSunTimesForZone } from '../../services/timezone-extras';
import { ZonePickerComponent } from '../zone-picker/zone-picker.component';

@Component({
  selector: 'app-world-clock-tab',
  standalone: true,
  imports: [
    CommonModule,
    HlmBadgeImports,
    HlmButtonImports,
    HlmEmptyImports,
    HlmTooltipImports,
    TsIconComponent,
    ZonePickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wc-root" aria-labelledby="wc-heading">
      <div class="wc-header">
        <div class="wc-header-text">
          <h3 id="wc-heading" class="wc-title">World Clock</h3>
          <p class="wc-hint">
            Track live local time, day or night status, and UTC offsets across your saved zones.
          </p>
        </div>

        <app-zone-picker
          mode="add"
          buttonLabel="Add clock"
          align="right"
          [excludedZoneIds]="zones()"
          [format]="format()"
          [nowMs]="nowMs()"
          ariaLabel="Add zone to World Clock"
          tooltip="Add a city or IANA zone to World Clock"
          (zoneSelected)="addZone.emit($event)"
        />
      </div>

      @if (cards().length === 0) {
        <div hlmEmpty class="wc-empty">
          <div hlmEmptyHeader>
            <div hlmEmptyMedia variant="icon">
              <ts-icon name="globe" [size]="22" />
            </div>
            <h4 hlmEmptyTitle>No clocks added yet</h4>
            <p hlmEmptyDescription>Add a time zone to follow its live local clock.</p>
          </div>
          <div hlmEmptyContent>
            <button
              type="button"
              hlmBtn
              variant="default"
              size="sm"
              (click)="addZone.emit('America/New_York')"
            >
              <ts-icon name="plus" [size]="15" />
              <span>Add New York</span>
            </button>
          </div>
        </div>
      } @else {
        <div class="wc-grid">
          @for (card of cards(); track card.zoneId; let idx = $index; let isFirst = $first; let isLast = $last) {
            <article class="wc-card" [attr.aria-label]="card.city + ' live clock'">
              <div class="wc-card-top">
                <div class="wc-zone-meta">
                  <div class="wc-city-row">
                    <h4 class="wc-city">{{ card.city }}</h4>
                    <span
                      class="wc-daynight-pill"
                      [class.is-day]="card.isDaytime"
                      [class.is-night]="!card.isDaytime"
                      [hlmTooltip]="card.isDaytime ? 'Daytime (06:00–17:59 local)' : 'Nighttime (18:00–05:59 local)'"
                    >
                      <ts-icon [name]="card.isDaytime ? 'sun' : 'moon'" [size]="13" />
                      <span>{{ card.isDaytime ? 'Day' : 'Night' }}</span>
                    </span>
                  </div>
                  <span class="wc-zone-id">{{ card.zoneId }}</span>
                </div>

                <div class="wc-card-actions">
                  <button
                    type="button"
                    class="wc-icon-btn"
                    [disabled]="isFirst"
                    [hlmTooltip]="'Move ' + card.city + ' earlier'"
                    [attr.aria-label]="'Move ' + card.city + ' earlier'"
                    (click)="moveZone.emit({ fromIndex: idx, toIndex: idx - 1 })"
                  >
                    <ts-icon name="chevron-left" [size]="14" />
                  </button>
                  <button
                    type="button"
                    class="wc-icon-btn"
                    [disabled]="isLast"
                    [hlmTooltip]="'Move ' + card.city + ' later'"
                    [attr.aria-label]="'Move ' + card.city + ' later'"
                    (click)="moveZone.emit({ fromIndex: idx, toIndex: idx + 1 })"
                  >
                    <ts-icon name="chevron-right" [size]="14" />
                  </button>
                  <button
                    type="button"
                    class="wc-icon-btn is-danger"
                    [hlmTooltip]="'Remove ' + card.city"
                    [attr.aria-label]="'Remove ' + card.city"
                    (click)="removeZone.emit(card.zoneId)"
                  >
                    <ts-icon name="trash-2" [size]="14" />
                  </button>
                </div>
              </div>

              <div class="wc-time-row">
                <div class="wc-time">{{ card.liveTime }}</div>
                <div class="wc-date">{{ card.liveDate }}</div>
              </div>

              <!-- Day / Night Sunrise-Sunset Bar -->
              <div
                class="wc-sun-section"
                [attr.aria-label]="'Daylight progress: Sunrise ' + card.sunriseLabel + ', Sunset ' + card.sunsetLabel"
              >
                <div class="wc-sun-track">
                  @if (!card.isPolarNight) {
                    <div
                      class="wc-sun-day-span"
                      [style.left.%]="card.sunrisePct"
                      [style.width.%]="Math.max(0, (card.sunsetPct ?? 75) - (card.sunrisePct ?? 25))"
                    ></div>
                  }
                  <div
                    class="wc-sun-now-dot"
                    [style.left.%]="card.nowPct"
                    [hlmTooltip]="'Current local position (' + card.liveTime + ')'"
                  ></div>
                </div>
                <div class="wc-sun-labels">
                  <span>Sunrise {{ card.sunriseLabel }}</span>
                  <span>Sunset {{ card.sunsetLabel }}</span>
                </div>
              </div>

              <div class="wc-footer">
                <div class="wc-badges">
                  <span hlmBadge variant="secondary">{{ card.abbreviation }} · {{ card.offsetLabel }}</span>
                  @if (card.isDst) {
                    <span hlmBadge variant="outline" class="wc-dst-badge" hlmTooltip="Daylight Saving Time active">
                      DST
                    </span>
                  }
                </div>
                <span class="wc-diff">{{ card.diffFromUserLabel }}</span>
              </div>
            </article>
          }
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-width: 0;
    }

    .wc-root {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    .wc-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .wc-header-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .wc-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      margin: 0;
    }

    .wc-hint {
      font-size: 13px;
      color: var(--text-2);
      margin: 0;
    }

    .wc-empty {
      padding: 36px 16px;
      border-radius: var(--ts-radius-card, 20px);
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
    }

    .wc-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(265px, 1fr));
      gap: 14px;
      min-width: 0;
    }

    .wc-card {
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-card, 20px);
      box-shadow: var(--ts-surface-raised-shadow);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }

    .wc-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }

    .wc-zone-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .wc-city-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .wc-city {
      font-size: 15.5px;
      font-weight: 700;
      color: var(--text);
      margin: 0;
    }

    .wc-zone-id {
      font-size: 12px;
      color: var(--text-3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .wc-daynight-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 11.5px;
      font-weight: 600;
      border: 1px solid var(--border);
    }

    .wc-daynight-pill.is-day {
      background: var(--warning-soft);
      border-color: var(--warning-border);
      color: var(--text);
    }

    .wc-daynight-pill.is-night {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong, var(--accent));
    }

    .wc-card-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .wc-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset);
      color: var(--text-2);
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .wc-icon-btn:hover:not(:disabled) {
      background: var(--surface-hover);
      color: var(--text);
    }

    .wc-icon-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .wc-icon-btn.is-danger:hover:not(:disabled) {
      color: var(--danger);
      border-color: var(--danger-border);
      background: var(--danger-soft);
    }

    .wc-icon-btn:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .wc-time-row {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .wc-time {
      font-size: 28px;
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.02em;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .wc-date {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-2);
    }

    .wc-sun-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .wc-sun-track {
      position: relative;
      height: 8px;
      width: 100%;
      border-radius: 9999px;
      background: var(--ts-surface-inset);
      border: 1px solid var(--border);
      overflow: visible;
    }

    .wc-sun-day-span {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 9999px;
      background: linear-gradient(90deg, var(--warning-soft), var(--accent-soft), var(--warning-soft));
      border-left: 2px solid var(--warning);
      border-right: 2px solid var(--accent-strong, var(--accent));
    }

    .wc-sun-now-dot {
      position: absolute;
      top: 50%;
      width: 10px;
      height: 10px;
      border-radius: 9999px;
      transform: translate(-50%, -50%);
      background: var(--text);
      border: 2px solid var(--ts-surface-raised);
      box-shadow: 0 0 0 1px var(--accent);
      z-index: 2;
    }

    .wc-sun-labels {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--text-3);
      font-variant-numeric: tabular-nums;
    }

    .wc-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .wc-badges {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .wc-dst-badge {
      color: var(--accent-strong, var(--accent));
      border-color: var(--accent-border);
      background: var(--accent-soft);
    }

    .wc-diff {
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-strong, var(--accent));
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 639px) {
      .wc-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .wc-icon-btn {
        width: 36px;
        height: 36px;
      }
    }
  `],
})
export class WorldClockTabComponent {
  readonly zones = input.required<string[]>();
  readonly userZone = input.required<string>();
  readonly format = input.required<TimeFormatMode>();
  readonly nowMs = input.required<number>();

  readonly addZone = output<string>();
  readonly removeZone = output<string>();
  readonly moveZone = output<{ fromIndex: number; toIndex: number }>();

  protected readonly Math = Math;

  readonly cards = computed<WorldClockCardData[]>(() => {
    const now = this.nowMs();
    const user = this.userZone();
    const fmt = this.format();
    return this.zones().map((id) => {
      const base = buildWorldClockCard(id, user, fmt, now);
      const sun = computeSunTimesForZone(now, id, fmt);
      return {
        ...base,
        sunriseLabel: sun.sunriseLabel,
        sunsetLabel: sun.sunsetLabel,
        sunrisePct: sun.sunrisePct,
        sunsetPct: sun.sunsetPct,
        nowPct: sun.nowPct,
        isPolarDay: sun.isPolarDay,
        isPolarNight: sun.isPolarNight,
      };
    });
  });
}
