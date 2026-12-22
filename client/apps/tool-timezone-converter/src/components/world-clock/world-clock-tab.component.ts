// apps/tool-timezone-converter/src/components/world-clock/world-clock-tab.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  HlmBadgeImports,
  HlmButtonImports,
  HlmEmptyImports,
  HlmTooltipImports,
  ToolI18nService,
  TsIconComponent,
} from '@acklet/tool-shell';
import { TimeFormatMode, WorldClockCardData } from '../../models/timezone.models';
import { buildWorldClockCard } from '../../services/timezone-engine';
import { computeSunTimesForZone } from '../../services/timezone-extras';
import { ZonePickerComponent } from '../zone-picker/zone-picker.component';
import { TimezoneBadgeComponent } from '../tz-badge/tz-badge.component';

import { TranslocoPipe } from '@jsverse/transloco';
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
    TimezoneBadgeComponent, TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wc-root" aria-labelledby="wc-heading">
      <div class="wc-header">
        <div class="wc-header-text">
          <h3 id="wc-heading" class="wc-title">{{ t('timezone.tabs.worldClock', 'World Clock') }}</h3>
          <p class="wc-hint">
            {{ t('timezone.worldClock.hint', 'Track live local time, day or night status, and UTC offsets across your saved zones.') }}
          </p>
        </div>

        <app-zone-picker
          mode="add"
          [buttonLabel]="t('timezone.worldClock.addClock', 'Add clock')"
          align="right"
          [excludedZoneIds]="zones()"
          [format]="format()"
          [nowMs]="nowMs()"
          [ariaLabel]="t('timezone.worldClock.addZoneAria', 'Add zone to World Clock')"
          [tooltip]="t('timezone.worldClock.addZoneTooltip', 'Add a city or IANA zone to World Clock')"
          (zoneSelected)="addZone.emit($event)"
        />
      </div>

      @if (cards().length === 0) {
        <div hlmEmpty class="wc-empty">
          <div hlmEmptyHeader>
            <div hlmEmptyMedia variant="icon">
              <ts-icon name="globe" [size]="22" />
            </div>
            <h4 hlmEmptyTitle>{{ t('timezone.worldClock.emptyTitle', 'No clocks added yet') }}</h4>
            <p hlmEmptyDescription>{{ t('timezone.worldClock.emptyDesc', 'Add a time zone to follow its live local clock.') }}</p>
          </div>
          <div hlmEmptyContent>
            <app-zone-picker
              mode="add"
              [buttonLabel]="t('timezone.worldClock.addClock', 'Add clock')"
              align="left"
              [excludedZoneIds]="zones()"
              [format]="format()"
              [nowMs]="nowMs()"
              [ariaLabel]="t('timezone.worldClock.addClock', 'Add clock')"
              [tooltip]="t('timezone.worldClock.addClockTooltip', 'Add a city or IANA time zone')"
              (zoneSelected)="addZone.emit($event)"
            />
          </div>
        </div>
      } @else {
        <div class="wc-grid">
          @for (card of cards(); track card.zoneId; let idx = $index; let isFirst = $first; let isLast = $last) {
            <article class="wc-card" [attr.aria-label]="t('timezone.worldClock.cardAria', '{city} live clock', { city: card.city })">
              <div class="wc-card-top">
                <div class="wc-zone-meta">
                  <div class="wc-city-row">
                    <h4 class="wc-city">{{ card.city }}</h4>
                    <app-tz-badge
                      [label]="card.isDaytime ? t('timezone.worldClock.day', 'Day') : t('timezone.worldClock.night', 'Night')"
                      [variant]="card.isDaytime ? 'day' : 'night'"
                      [icon]="card.isDaytime ? 'sun' : 'moon'"
                      [tooltip]="card.isDaytime ? t('timezone.worldClock.daytimeTooltip', 'Daytime (06:00–17:59 local)') : t('timezone.worldClock.nighttimeTooltip', 'Nighttime (18:00–05:59 local)')"
                    />
                  </div>
                  <span class="wc-zone-id">{{ card.abbreviation }} · {{ card.offsetLabel }}</span>
                </div>

                <div class="wc-card-actions">
                  <button
                    type="button"
                    class="wc-icon-btn"
                    [disabled]="isFirst"
                    [hlmTooltip]="isFirst ? '' : t('timezone.worldClock.moveEarlier', 'Move {city} earlier', { city: card.city })"
                    [attr.aria-label]="t('timezone.worldClock.moveEarlier', 'Move {city} earlier', { city: card.city })"
                    (click)="moveZone.emit({ fromIndex: idx, toIndex: idx - 1 })"
                  >
                    <ts-icon name="chevron-left" [size]="14" />
                  </button>
                  <button
                    type="button"
                    class="wc-icon-btn"
                    [disabled]="isLast"
                    [hlmTooltip]="isLast ? '' : t('timezone.worldClock.moveLater', 'Move {city} later', { city: card.city })"
                    [attr.aria-label]="t('timezone.worldClock.moveLater', 'Move {city} later', { city: card.city })"
                    (click)="moveZone.emit({ fromIndex: idx, toIndex: idx + 1 })"
                  >
                    <ts-icon name="chevron-right" [size]="14" />
                  </button>
                  <button
                    type="button"
                    class="wc-icon-btn is-danger"
                    [hlmTooltip]="t('timezone.common.removeCity', 'Remove {city}', { city: card.city })"
                    [attr.aria-label]="t('timezone.common.removeCity', 'Remove {city}', { city: card.city })"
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
              <div class="wc-sun-section">
                <span class="sr-only">{{ t('timezone.worldClock.daylightSr', 'Daylight progress: Sunrise {sunrise}, Sunset {sunset}', { sunrise: card.sunriseLabel || '', sunset: card.sunsetLabel || '' }) }}</span>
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
                    [hlmTooltip]="t('timezone.worldClock.currentLocalTime', 'Current local time ({time})', { time: card.liveTime })"
                  ></div>
                </div>
                <div class="wc-sun-labels">
                  <span>{{ card.isPolarNight ? t('timezone.worldClock.polarNight', 'Polar night') : card.isPolarDay ? t('timezone.worldClock.midnightSun', 'Midnight sun') : t('timezone.worldClock.sunriseLabel', 'Sunrise {time}', { time: card.sunriseLabel || '' }) }}</span>
                  <span>{{ card.isPolarNight ? t('timezone.worldClock.noSunset', 'No sunset') : card.isPolarDay ? t('timezone.worldClock.daylight24h', '24h daylight') : t('timezone.worldClock.sunsetLabel', 'Sunset {time}', { time: card.sunsetLabel || '' }) }}</span>
                </div>
              </div>

              <div class="wc-footer">
                <div class="wc-badges">
                  <app-tz-badge
                    [label]="card.abbreviation"
                    variant="neutral"
                    [tooltip]="card.offsetLabel"
                  />
                  @if (card.isDst) {
                    <app-tz-badge
                      [label]="t('timezone.common.dst', 'DST')"
                      variant="accent"
                      [tooltip]="t('timezone.common.dstActive', 'Daylight Saving Time active')"
                    />
                  }
                </div>
                @if (card.diffFromUserMinutes === 0) {
                  <app-tz-badge [label]="t('timezone.common.yourZone', 'Your zone')" variant="accent" />
                } @else {
                  <span class="wc-diff">{{ formatDiff(card.diffFromUserMinutes ?? 0, card.diffFromUserLabel) }}</span>
                }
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
      gap: 16px;
      flex-wrap: wrap;
    }

    .wc-header-text {
      display: flex;
      flex-direction: column;
      gap: 4px;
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
      padding: 32px 16px;
      border-radius: var(--ts-radius-card, 20px);
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
    }

    .wc-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
      align-items: stretch;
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
      gap: 16px;
      height: 100%;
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
      gap: 4px;
      min-width: 0;
      flex: 1 1 auto;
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
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: none;
      background: color-mix(in srgb, var(--text) 5%, var(--ts-surface-raised));
      color: var(--text-2);
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease;
    }

    .wc-icon-btn:hover:not(:disabled) {
      background: var(--surface-hover);
      color: var(--text);
    }

    .wc-icon-btn:disabled {
      background: transparent;
      color: var(--text-3);
      opacity: 0.35;
      cursor: not-allowed;
      pointer-events: none;
    }

    .wc-icon-btn.is-danger:hover:not(:disabled) {
      color: var(--danger);
      background: var(--danger-soft);
    }

    .wc-icon-btn:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
      box-shadow: none;
    }

    .wc-time-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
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
      gap: 8px;
    }

    .wc-sun-track {
      position: relative;
      height: 8px;
      width: 100%;
      border-radius: 9999px;
      background: color-mix(in srgb, var(--text) 7%, var(--ts-surface-raised));
      border: none;
      overflow: visible;
    }

    .wc-sun-day-span {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 9999px;
      background: color-mix(in srgb, var(--accent) 26%, transparent);
    }

    .wc-sun-now-dot {
      position: absolute;
      top: 50%;
      width: 12px;
      height: 12px;
      border-radius: 9999px;
      transform: translate(-50%, -50%);
      background: var(--accent);
      border: 2px solid var(--ts-surface-raised);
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
      margin-top: auto;
      padding-top: 8px;
    }

    .wc-badges {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .wc-diff {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 1199px) {
      .wc-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }

    @media (max-width: 959px) {
      .wc-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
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
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly zones = input.required<string[]>();
  readonly userZone = input.required<string>();
  readonly format = input.required<TimeFormatMode>();
  readonly nowMs = input.required<number>();

  readonly addZone = output<string>();
  readonly removeZone = output<string>();
  readonly moveZone = output<{ fromIndex: number; toIndex: number }>();

  protected readonly Math = Math;

  t(key: string, fallback: string, params?: Record<string, string | number>): string {
    if (this.i18n) return this.i18n.t(key, params);
    if (!params) return fallback;
    return fallback.replace(/\{(\w+)\}/g, (_m, k) => String(params[k] ?? ''));
  }

  formatDiff(diffMinutes: number, fallback: string): string {
    if (!this.i18n || diffMinutes === 0) return fallback;
    const sign = diffMinutes > 0 ? '+' : '-';
    const abs = Math.abs(diffMinutes);
    const hours = Math.floor(abs / 60);
    const mins = abs % 60;
    if (hours > 0 && mins > 0) return this.i18n.t('timezone.common.offsetHm', { sign, hours, mins });
    if (hours > 0) return this.i18n.t('timezone.common.offsetH', { sign, hours });
    return this.i18n.t('timezone.common.offsetM', { sign, mins });
  }

  readonly cards = computed<WorldClockCardData[]>(() => {
    this.i18n?.locale();
    const now = this.nowMs();
    const user = this.userZone();
    const fmt = this.format();
    const intlLocale = this.i18n?.intlLocale() ?? 'en-US';
    return this.zones().map((id) => {
      const base = buildWorldClockCard(id, user, fmt, now, intlLocale);
      const sun = computeSunTimesForZone(now, id, fmt, intlLocale);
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
