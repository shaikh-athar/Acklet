// apps/tool-timezone-converter/src/components/meeting-planner/meeting-planner-tab.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HlmAlertImports,
  HlmButtonImports,
  HlmEmptyImports,
  HlmInputImports,
  HlmTooltipImports,
  ToolI18nService,
  TsIconComponent,
} from '@acklet/tool-shell';
import {
  MeetingParticipantConfig,
  OverlapWindow,
  TimeFormatMode,
} from '../../models/timezone.models';
import {
  computeMeetingPlan,
  formatHourOption,
  formatOffsetLabel,
  formatTimeDisplay,
  formatZoneCity,
  getTodayInputsInZone,
  getZoneAbbreviation,
  getZoneOffsetMinutes,
  getZonedWallParts,
  resolveSourceDateTime,
} from '../../services/timezone-engine';
import { buildIcsCalendarEvent } from '../../services/timezone-extras';
import { ZonePickerComponent } from '../zone-picker/zone-picker.component';
import { TimezoneBadgeComponent } from '../tz-badge/tz-badge.component';
import { DropdownComponent, DropdownOption } from '../dropdown/dropdown.component';

import { TranslocoPipe } from '@jsverse/transloco';
interface TimelineBarSegment {
  leftPct: number;
  widthPct: number;
  anchorPct: number;
  localStartLabel: string;
  localEndLabel: string;
  baseStartLabel: string;
  baseEndLabel: string;
  durationLabel: string;
  tooltipText: string;
}

interface TimelineRowView {
  zoneId: string;
  city: string;
  abbr: string;
  segments: TimelineBarSegment[];
}

interface TimelineOverlapBand {
  window: OverlapWindow;
  leftPct: number;
  widthPct: number;
  anchorPct: number;
  startLabel: string;
  endLabel: string;
  tooltipText: string;
}

interface TimelineAxisTick {
  hour: number;
  leftPct: number;
  label: string | null;
  align: 'start' | 'center' | 'end';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function shiftYmdDate(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function formatDurationCompact(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

@Component({
  selector: 'app-meeting-planner-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmAlertImports,
    HlmButtonImports,
    HlmEmptyImports,
    HlmInputImports,
    HlmTooltipImports,
    TsIconComponent,
    ZonePickerComponent,
    TimezoneBadgeComponent,
    DropdownComponent, TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mp-root" aria-labelledby="mp-heading">
      <div class="mp-header">
        <div class="mp-header-text">
          <h3 id="mp-heading" class="mp-title">{{ t('timezone.tabs.meetingPlanner', 'Meeting Planner') }}</h3>
          <p class="mp-hint">
            {{ t('timezone.planner.hint', 'Set working hours for each zone to highlight overlapping meeting times.') }}
          </p>
        </div>

        <div class="mp-controls">
          <label class="mp-inline-field" for="mp-date-input">
            <span class="mp-inline-label">{{ t('timezone.common.date', 'Date') }}</span>
            <input
              id="mp-date-input"
              type="date"
              hlmInput
              class="mp-date-input"
              [ngModel]="meetingDate()"
              (ngModelChange)="dateChange.emit($event)"
              [attr.aria-label]="t('timezone.planner.meetingDateAria', 'Meeting date')"
            />
          </label>

          @if (participants().length > 0) {
            <div class="mp-inline-field mp-zone-select-field">
              <span id="mp-timeline-zone-label" class="mp-inline-label">{{ t('timezone.planner.timelineZone', 'Timeline zone') }}</span>
              <div class="mp-timeline-dropdown-wrap">
                <app-dropdown
                  [options]="baseZoneDropdownOptions()"
                  [selectedValue]="baseZone()"
                  leadingIcon="globe"
                  [ariaLabel]="t('timezone.planner.timelineZoneAria', 'Timeline reference time zone')"
                  ariaLabelledBy="mp-timeline-zone-label"
                  (valueSelected)="baseZoneChange.emit($event)"
                />
              </div>
            </div>
          }

          <app-zone-picker
            mode="add"
            [buttonLabel]="t('timezone.common.addZone', 'Add zone')"
            align="right"
            [excludedZoneIds]="excludedZones()"
            [format]="format()"
            [nowMs]="nowMs()"
            [ariaLabel]="t('timezone.planner.addZoneAria', 'Add participant time zone')"
            [tooltip]="t('timezone.planner.addZoneTooltip', 'Add a participant time zone')"
            (zoneSelected)="addParticipant.emit($event)"
          />
        </div>
      </div>

      @if (participants().length === 0) {
        <div hlmEmpty class="mp-empty">
          <div hlmEmptyHeader>
            <div hlmEmptyMedia variant="icon">
              <ts-icon name="calendar" [size]="22" />
            </div>
            <h4 hlmEmptyTitle>{{ t('timezone.planner.emptyTitle', 'No zones in planner') }}</h4>
            <p hlmEmptyDescription>{{ t('timezone.planner.emptyDesc', 'Add at least two time zones to compare working hours.') }}</p>
          </div>
          <div hlmEmptyContent>
            <button
              type="button"
              hlmBtn variant="outline"
              size="sm"
              (click)="addDefaultSet.emit()"
            >
              <ts-icon name="plus" [size]="15" />
              <span>{{ t('timezone.planner.loadSampleTeam', 'Load sample team (NY, London, Berlin)') }}</span>
            </button>
          </div>
        </div>
      } @else {
        <!-- Working Hours Configuration Card -->
        <div class="mp-card mp-participants-card">
          <div class="mp-participants-list">
            @for (p of participants(); track p.zoneId) {
              <div class="mp-participant-row">
                <div class="mp-p-zone">
                  <div class="mp-p-heading">
                    <span class="mp-p-city">{{ cityOf(p.zoneId) }}</span>
                    <app-tz-badge
                      [label]="abbrOf(p.zoneId)"
                      variant="neutral"
                      [tooltip]="offsetOf(p.zoneId)"
                    />
                  </div>
                  <span class="mp-p-meta">{{ abbrOf(p.zoneId) }} · {{ offsetOf(p.zoneId) }}</span>
                </div>

                <div class="mp-p-controls">
                  <div class="mp-p-hours">
                    <div class="mp-hour-field">
                      <span [id]="'mp-start-lbl-' + $index" class="mp-hour-label">{{ t('timezone.planner.start', 'Start') }}</span>
                      <app-dropdown
                        [options]="startHourDropdownOptions()"
                        [selectedValue]="'' + p.startHour"
                        leadingIcon="clock"
                        [ariaLabel]="t('timezone.planner.startHourAria', '{city} start hour', { city: cityOf(p.zoneId) })"
                        [ariaLabelledBy]="'mp-start-lbl-' + $index"
                        [minPanelWidth]="156"
                        (valueSelected)="updateHours.emit({ zoneId: p.zoneId, startHour: +$event, endHour: p.endHour })"
                      />
                    </div>

                    <div class="mp-hour-field">
                      <span [id]="'mp-end-lbl-' + $index" class="mp-hour-label">{{ t('timezone.planner.end', 'End') }}</span>
                      <app-dropdown
                        [options]="endHourDropdownOptions()"
                        [selectedValue]="'' + p.endHour"
                        leadingIcon="clock"
                        [ariaLabel]="t('timezone.planner.endHourAria', '{city} end hour', { city: cityOf(p.zoneId) })"
                        [ariaLabelledBy]="'mp-end-lbl-' + $index"
                        [minPanelWidth]="176"
                        (valueSelected)="updateHours.emit({ zoneId: p.zoneId, startHour: p.startHour, endHour: +$event })"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    class="mp-remove-btn"
                    [hlmTooltip]="t('timezone.common.removeCity', 'Remove {city}', { city: cityOf(p.zoneId) })"
                    [attr.aria-label]="t('timezone.common.removeCity', 'Remove {city}', { city: cityOf(p.zoneId) })"
                    (click)="removeParticipant.emit(p.zoneId)"
                  >
                    <ts-icon name="trash-2" [size]="15" />
                  </button>
                </div>
              </div>
            }
          </div>
        </div>

        @if (participants().length < 2) {
          <div hlmAlert variant="info" class="mp-alert">
            <ts-icon name="alert-circle" [size]="16" />
            <div>
              <h5 hlmAlertTitle>{{ t('timezone.planner.needMoreTitle', 'Add one more zone') }}</h5>
              <p hlmAlertDescription>{{ t('timezone.planner.needMoreDesc', 'Select at least two zones to find overlapping meeting times.') }}</p>
            </div>
          </div>
        } @else if (!plan().valid) {
          <div hlmAlert variant="destructive" class="mp-alert">
            <ts-icon name="alert-circle" [size]="16" />
            <div>
              <h5 hlmAlertTitle>{{ t('timezone.planner.invalidDateTitle', 'Invalid meeting date') }}</h5>
              <p hlmAlertDescription>{{ plan().errorKey && i18n ? i18n.t(plan().errorKey!, plan().errorParams) : plan().error }}</p>
            </div>
          </div>
        } @else {
          <!-- 24-Hour Timeline Visualization Card (Always Visible When Valid) -->
          <div class="mp-card mp-timeline-card">
            <div class="mp-timeline-header">
              <span class="mp-timeline-title">{{ t('timezone.planner.timelineTitle', '24-hour overlap timeline ({city})', { city: cityOf(baseZone()) }) }}</span>
              <span class="mp-timeline-date-chip">{{ meetingDate() }}</span>
            </div>

            <div class="mp-timeline-scroll" (mouseleave)="hoveredTip.set(null)">
              <div class="mp-timeline-table">
                <!-- Dedicated Non-Overlapping Tooltip Lane Strictly Above Timeline Axis & Bars -->
                <div class="mp-tl-tooltip-lane" aria-live="polite">
                  @if (hoveredTip(); as tip) {
                    <div class="mp-tl-tooltip" [style.left.%]="tip.pct">
                      {{ tip.text }}
                    </div>
                  }
                </div>

                <!-- Shared 0 to 24 Axis in Timeline Zone -->
                <div class="mp-tl-axis-row">
                  <div class="mp-tl-label-spacer">{{ t('timezone.planner.zoneLabel', 'Zone') }}</div>
                  <div class="mp-tl-axis-track" aria-hidden="true">
                    @for (tick of timelineTicks(); track tick.hour) {
                      <div class="mp-tl-tick" [style.left.%]="tick.leftPct">
                        <span class="mp-tl-tick-mark"></span>
                        @if (tick.label) {
                          <span
                            class="mp-tl-tick-label"
                            [class.is-start]="tick.align === 'start'"
                            [class.is-end]="tick.align === 'end'"
                          >
                            {{ tick.label }}
                          </span>
                        }
                      </div>
                    }
                  </div>
                </div>

                <!-- Grid Rows + Full-Height Shared Overlap Band & Current Time Marker -->
                <div class="mp-tl-rows-area">
                  <!-- Shared Overlay Layer Across All Zone Tracks -->
                  <div class="mp-tl-overlay-grid" aria-hidden="true">
                    <div class="mp-tl-label-col-spacer"></div>
                    <div class="mp-tl-overlay-track">
                      @for (tick of timelineTicks(); track tick.hour) {
                        @if (tick.hour > 0 && tick.hour < 24) {
                          <div class="mp-tl-gridline" [style.left.%]="tick.leftPct"></div>
                        }
                      }

                      @for (band of overlapBands(); track band.window.id) {
                        <div
                          class="mp-tl-overlap-band"
                          [style.left.%]="band.leftPct"
                          [style.width.%]="band.widthPct"
                        ></div>
                      }

                      @if (currentTimePct(); as nowPos) {
                        <div class="mp-tl-now-line" [style.left.%]="nowPos">
                          <span class="mp-tl-now-head"></span>
                        </div>
                      }
                    </div>
                  </div>

                  <!-- One Row Per Zone -->
                  @for (row of timelineRows(); track row.zoneId) {
                    <div class="mp-tl-row">
                      <div class="mp-tl-label-col">
                        <span class="mp-tl-city">{{ row.city }}</span>
                        <app-tz-badge [label]="row.abbr" variant="neutral" />
                      </div>
                      <div class="mp-tl-track">
                        @for (seg of row.segments; track $index) {
                          <button
                            type="button"
                            class="mp-tl-work-bar"
                            [style.left.%]="seg.leftPct"
                            [style.width.%]="seg.widthPct"
                            [attr.aria-label]="seg.tooltipText"
                            (mouseenter)="setHoveredTip(seg.anchorPct, seg.tooltipText)"
                            (focus)="setHoveredTip(seg.anchorPct, seg.tooltipText)"
                            (blur)="hoveredTip.set(null)"
                          ></button>
                        }
                      </div>
                    </div>
                  }

                  <!-- Shared Overlap Row with Interactive Overlap Bands -->
                  <div class="mp-tl-row mp-tl-overlap-row">
                    <div class="mp-tl-label-col">
                      <span class="mp-tl-overlap-title">{{ t('timezone.planner.overlap', 'Overlap') }}</span>
                    </div>
                    <div class="mp-tl-track is-overlap-summary-track">
                      @for (band of overlapBands(); track band.window.id) {
                        <button
                          type="button"
                          class="mp-tl-overlap-hit"
                          [style.left.%]="band.leftPct"
                          [style.width.%]="band.widthPct"
                          [attr.aria-label]="band.tooltipText"
                          (mouseenter)="setHoveredTip(band.anchorPct, band.tooltipText)"
                          (focus)="setHoveredTip(band.anchorPct, band.tooltipText)"
                          (blur)="hoveredTip.set(null)"
                        ></button>
                      }
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Legend Below the Timeline -->
            <div class="mp-legend" [attr.aria-label]="t('timezone.planner.legendAria', 'Timeline legend')">
              <span class="mp-legend-item">
                <span class="mp-swatch is-work" aria-hidden="true"></span>
                <span>{{ t('timezone.planner.workingHours', 'Working hours') }}</span>
              </span>
              <span class="mp-legend-item">
                <span class="mp-swatch is-overlap" aria-hidden="true"></span>
                <span>{{ t('timezone.planner.overlap', 'Overlap') }}</span>
              </span>
              @if (currentTimePct() !== null) {
                <span class="mp-legend-item">
                  <span class="mp-swatch-line" aria-hidden="true"></span>
                  <span>{{ t('timezone.planner.currentTime', 'Current time') }}</span>
                </span>
              }
            </div>
          </div>

          @if (plan().windows.length === 0) {
            <!-- No Overlap Empty State -->
            <div hlmEmpty class="mp-empty mp-no-overlap">
              <div hlmEmptyHeader>
                <div hlmEmptyMedia variant="icon">
                  <ts-icon name="calendar" [size]="22" />
                </div>
                <h4 hlmEmptyTitle>{{ t('timezone.planner.noOverlapTitle', 'No overlap found. Try wider hours or fewer zones.') }}</h4>
                @if (plan().bestPartialWindow; as partial) {
                  <p hlmEmptyDescription>
                    {{ t('timezone.planner.bestPartial', 'Best partial match: {available} of {total} zones available from {range} ({city}).', { available: partial.availableCount, total: partial.totalCount, range: partial.baseTimeRange, city: cityOf(baseZone()) }) }}
                  </p>
                }
              </div>
            </div>
          } @else {
            <!-- All Free Overlap Slots Listed as Rows -->
            <div class="mp-card mp-slots-card">
              <div class="mp-slots-header">
                <h4 class="mp-slots-title">{{ t('timezone.planner.availableSlots', 'Available overlap slots') }}</h4>
                <app-tz-badge [label]="'' + plan().windows.length" variant="neutral" />
              </div>

              <div class="mp-slots-list">
                @for (row of overlapSlotRows(); track row.window.id) {
                  <div class="mp-slot-row" [class.is-longest]="longestWindow()?.id === row.window.id">
                    <div class="mp-slot-main">
                      <div class="mp-slot-time-line">
                        <span class="mp-slot-range">{{ row.startLabel }} – {{ row.endLabel }}</span>
                        <app-tz-badge [label]="formatDur(row.window.durationMinutes, row.window.durationLabel)" variant="neutral" />
                        @if (longestWindow()?.id === row.window.id) {
                          <app-tz-badge [label]="t('timezone.planner.longest', 'Longest')" variant="accent" />
                        }
                      </div>
                      <div class="mp-slot-zones-inline">
                        @for (d of row.window.zoneDetails; track d.zoneId) {
                          <span class="mp-slot-zone-pair">
                            <span class="mp-sz-name">{{ d.city }}</span>
                            <span class="mp-sz-time">{{ d.timeRange }}</span>
                          </span>
                        }
                      </div>
                    </div>

                    <div class="mp-slot-actions">
                      <button
                        type="button"
                        hlmBtn variant="outline"
                        size="sm"
                        [hlmTooltip]="t('timezone.planner.exportIcsTooltip', 'Export slot as .ics calendar file')"
                        [attr.aria-label]="t('timezone.planner.exportIcsAria', 'Export slot {range} as .ics', { range: row.window.baseTimeRange })"
                        (click)="exportIcs(row.window)"
                      >
                        <ts-icon name="download" [size]="14" />
                        <span>{{ t('timezone.planner.exportIcs', 'Export .ics') }}</span>
                      </button>

                      <button
                        type="button"
                        hlmBtn variant="outline"
                        size="sm"
                        [hlmTooltip]="t('timezone.planner.copySlotTooltip', 'Copy slot times')"
                        [attr.aria-label]="t('timezone.planner.copySlotAria', 'Copy slot {range}', { range: row.window.baseTimeRange })"
                        (click)="copyWindow(row.window)"
                      >
                        <ts-icon [name]="copiedWindowId() === row.window.id ? 'check' : 'copy'" [size]="14" />
                        <span>{{ copiedWindowId() === row.window.id ? t('timezone.common.copied', 'Copied') : t('timezone.common.copy', 'Copy') }}</span>
                      </button>
                    </div>
                  </div>
                }
              </div>
            </div>

            <!-- Best Overlap Card (Longest Slot Only) -->
            @if (longestWindow(); as best) {
              <div class="mp-card mp-best-card" role="region" [attr.aria-label]="t('timezone.planner.bestOverlapRegionAria', 'Best overlapping meeting slot')">
                <div class="mp-best-top">
                  <div class="mp-best-heading">
                    <app-tz-badge
                      [label]="t('timezone.planner.bestOverlap', 'Best overlap')"
                      variant="accent"
                      icon="sparkles"
                    />
                    <span class="mp-best-time">{{ best.baseTimeRange }}</span>
                    <span class="mp-best-duration">{{ formatDur(best.durationMinutes, best.durationLabel) }} · {{ cityOf(baseZone()) }}</span>
                  </div>

                  <div class="mp-best-actions">
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      [hlmTooltip]="t('timezone.planner.exportBestTooltip', 'Export this meeting slot as an .ics calendar file')"
                      [attr.aria-label]="t('timezone.planner.exportBestAria', 'Export best meeting slot as .ics calendar file')"
                      (click)="exportIcs(best)"
                    >
                      <ts-icon name="download" [size]="14" />
                      <span>{{ t('timezone.planner.exportIcs', 'Export .ics') }}</span>
                    </button>

                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      [hlmTooltip]="t('timezone.planner.copyBestTooltip', 'Copy best meeting slot summary')"
                      (click)="copyWindow(best)"
                    >
                      <ts-icon [name]="copiedWindowId() === best.id ? 'check' : 'copy'" [size]="14" />
                      <span>{{ copiedWindowId() === best.id ? t('timezone.common.copied', 'Copied') : t('timezone.common.copy', 'Copy') }}</span>
                    </button>
                  </div>
                </div>

                <div class="mp-best-zones">
                  @for (detail of best.zoneDetails; track detail.zoneId) {
                    <div class="mp-best-zone-card">
                      <div class="mp-bz-top">
                        <span class="mp-bz-city">{{ detail.city }}</span>
                        <app-tz-badge
                          [label]="detail.abbreviation || abbrOf(detail.zoneId)"
                          variant="neutral"
                          [tooltip]="detail.offsetLabel"
                        />
                      </div>
                      <span class="mp-bz-range">{{ detail.timeRange }}</span>
                      <div class="mp-bz-footer">
                        <span class="mp-bz-offset">{{ detail.offsetLabel }}</span>
                        <app-tz-badge
                          [label]="formatDayDelta(detail.dayDelta ?? 0, detail.dayDeltaLabel)"
                          [variant]="(detail.dayDelta ?? 0) === 0 ? 'neutral' : 'shifted'"
                        />
                      </div>
                    </div>
                  }
                </div>
              </div>
            }
          }
        }
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-width: 0;
    }

    .mp-root {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    .mp-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .mp-header-text {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .mp-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      margin: 0;
    }

    .mp-hint {
      font-size: 13px;
      color: var(--text-2);
      margin: 0;
    }

    .mp-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .mp-inline-field {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .mp-inline-label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-2);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .mp-timeline-dropdown-wrap {
      min-width: 156px;
    }

    .mp-date-input {
      height: 40px;
      min-height: 40px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-raised);
      color: var(--text);
      font-family: var(--ts-font-sans);
      font-size: 13.5px;
      font-weight: 500;
      padding: 0 12px;
      font-variant-numeric: tabular-nums;
      transition: border-color 150ms ease;
    }

    .mp-date-input:hover {
      border-color: var(--ts-border-hover, var(--accent-border));
    }

    .mp-date-input:focus-visible,
    .mp-remove-btn:focus-visible,
    .mp-tl-work-bar:focus-visible,
    .mp-tl-overlap-hit:focus-visible {
      outline: 2px solid var(--accent) !important;
      outline-offset: 2px !important;
      box-shadow: none !important;
    }

    .mp-card {
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-card, 20px);
      box-shadow: var(--ts-surface-raised-shadow);
      padding: 16px;
      min-width: 0;
    }

    .mp-empty {
      padding: 32px 16px;
      border-radius: var(--ts-radius-card, 20px);
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
    }

    .mp-participants-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .mp-participant-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      padding: 12px 16px;
      border-radius: var(--ts-radius-control, 12px);
      background: color-mix(in srgb, var(--text) 4%, var(--ts-surface-raised));
      border: none;
    }

    .mp-p-zone {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1 1 180px;
    }

    .mp-p-heading {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .mp-p-city {
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-p-meta {
      font-size: 12px;
      color: var(--text-3);
    }

    .mp-p-controls {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      flex-shrink: 0;
    }

    .mp-p-hours {
      display: grid;
      grid-template-columns: repeat(2, minmax(128px, 1fr));
      gap: 8px;
    }

    .mp-hour-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .mp-hour-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-3);
      line-height: 1.2;
      white-space: nowrap;
    }

    .mp-remove-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: var(--ts-radius-control, 12px);
      border: none;
      background: var(--ts-surface-raised);
      color: var(--text-2);
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .mp-remove-btn:hover {
      color: var(--danger);
      background: var(--danger-soft);
    }

    .mp-alert {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }

    /* 24-Hour Timeline Visualization */
    .mp-timeline-card {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .mp-timeline-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .mp-timeline-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-timeline-date-chip {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-3);
      font-variant-numeric: tabular-nums;
    }

    .mp-timeline-scroll {
      width: 100%;
      overflow-x: auto;
      padding-bottom: 4px;
      scrollbar-width: thin;
      scrollbar-color: var(--ts-scrollbar-thumb) transparent;
    }

    .mp-timeline-table {
      min-width: 620px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    /* Reserved Hover / Focus Tooltip Lane Strictly Above Timeline Axis */
    .mp-tl-tooltip-lane {
      position: relative;
      height: 30px;
      margin-left: 164px;
    }

    .mp-tl-tooltip {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      padding: 5px 10px;
      border-radius: 8px;
      background: var(--text);
      color: var(--ts-surface-raised);
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: none;
      z-index: 5;
      font-variant-numeric: tabular-nums;
      box-shadow: var(--ts-shadow-sm);
    }

    .mp-tl-axis-row {
      display: grid;
      grid-template-columns: 156px minmax(0, 1fr);
      align-items: end;
      gap: 8px;
    }

    .mp-tl-label-spacer {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-3);
      padding-bottom: 2px;
    }

    .mp-tl-axis-track {
      position: relative;
      height: 24px;
    }

    .mp-tl-tick {
      position: absolute;
      bottom: 0;
      height: 22px;
      width: 0;
    }

    .mp-tl-tick-mark {
      position: absolute;
      bottom: 0;
      left: 0;
      width: 1px;
      height: 6px;
      background: var(--border);
    }

    .mp-tl-tick-label {
      position: absolute;
      bottom: 9px;
      transform: translateX(-50%);
      font-size: 11px;
      font-weight: 500;
      color: var(--text-3);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      line-height: 1;
    }

    .mp-tl-tick-label.is-start {
      transform: translateX(0);
    }

    .mp-tl-tick-label.is-end {
      transform: translateX(-100%);
    }

    .mp-tl-rows-area {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    /* Overlay Grid Spans All Zone Rows + Overlap Band Vertically */
    .mp-tl-overlay-grid {
      position: absolute;
      inset: 0;
      display: grid;
      grid-template-columns: 156px minmax(0, 1fr);
      gap: 8px;
      pointer-events: none;
      z-index: 3;
    }

    .mp-tl-overlay-track {
      position: relative;
      height: 100%;
    }

    .mp-tl-gridline {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 1px;
      background: color-mix(in srgb, var(--text) 7%, transparent);
    }

    .mp-tl-overlap-band {
      position: absolute;
      top: 0;
      bottom: 0;
      background: color-mix(in srgb, var(--accent) 22%, transparent);
      border-left: 2px solid var(--accent);
      border-right: 2px solid var(--accent);
      box-sizing: border-box;
    }

    .mp-tl-now-line {
      position: absolute;
      top: -2px;
      bottom: 0;
      width: 2px;
      background: var(--danger);
      transform: translateX(-50%);
      z-index: 4;
    }

    .mp-tl-now-head {
      position: absolute;
      top: -3px;
      left: 50%;
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: var(--danger);
      transform: translateX(-50%);
    }

    .mp-tl-row {
      position: relative;
      display: grid;
      grid-template-columns: 156px minmax(0, 1fr);
      align-items: center;
      gap: 8px;
      z-index: 2;
    }

    .mp-tl-label-col {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }

    .mp-tl-city {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mp-tl-overlap-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--accent-strong, var(--accent));
    }

    .mp-tl-track {
      position: relative;
      height: 28px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--text) 5%, var(--ts-surface-raised));
      overflow: hidden;
    }

    .mp-tl-track.is-overlap-summary-track {
      height: 20px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--text) 4%, var(--ts-surface-raised));
    }

    .mp-tl-work-bar {
      position: absolute;
      top: 3px;
      bottom: 3px;
      border: none;
      padding: 0;
      border-radius: 6px;
      background: color-mix(in srgb, var(--text) 18%, var(--ts-surface-raised));
      cursor: pointer;
      transition: background-color 140ms ease;
    }

    .mp-tl-work-bar:hover,
    .mp-tl-work-bar:focus-visible {
      background: color-mix(in srgb, var(--text) 28%, var(--ts-surface-raised));
    }

    .mp-tl-overlap-hit {
      position: absolute;
      top: 2px;
      bottom: 2px;
      border: none;
      padding: 0;
      border-radius: 6px;
      background: var(--accent);
      cursor: pointer;
      z-index: 4;
      transition: filter 140ms ease;
    }

    .mp-tl-overlap-hit:hover,
    .mp-tl-overlap-hit:focus-visible {
      filter: brightness(1.08);
    }

    .mp-tl-overlap-row {
      margin-top: 2px;
    }

    /* Legend Below Timeline */
    .mp-legend {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      padding-top: 4px;
    }

    .mp-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-2);
    }

    .mp-swatch {
      width: 14px;
      height: 10px;
      border-radius: 3px;
      display: inline-block;
    }

    .mp-swatch.is-work {
      background: color-mix(in srgb, var(--text) 18%, var(--ts-surface-raised));
    }

    .mp-swatch.is-overlap {
      background: var(--accent);
    }

    .mp-swatch-line {
      width: 2px;
      height: 12px;
      border-radius: 1px;
      background: var(--danger);
      display: inline-block;
    }

    /* All Free Overlap Slots Card */
    .mp-slots-card {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .mp-slots-header {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .mp-slots-title {
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
      margin: 0;
    }

    .mp-slots-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .mp-slot-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 16px;
      border-radius: var(--ts-radius-control, 12px);
      background: color-mix(in srgb, var(--text) 4%, var(--ts-surface-raised));
    }

    .mp-slot-main {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      flex: 1 1 260px;
    }

    .mp-slot-time-line {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .mp-slot-range {
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .mp-slot-zones-inline {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .mp-slot-zone-pair {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
    }

    .mp-sz-name {
      color: var(--text-2);
      font-weight: 500;
    }

    .mp-sz-time {
      color: var(--accent-strong, var(--accent));
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .mp-slot-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    /* Best Overlap Card */
    .mp-best-card {
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .mp-best-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .mp-best-heading {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .mp-best-time {
      font-size: 22px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--text);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }

    .mp-best-duration {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-2);
    }

    .mp-best-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .mp-best-zones {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
      gap: 12px;
      align-items: stretch;
    }

    .mp-best-zone-card {
      background: color-mix(in srgb, var(--text) 4%, var(--ts-surface-raised));
      border: none;
      border-radius: var(--ts-radius-inner, 16px);
      padding: 12px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      height: 100%;
    }

    .mp-bz-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .mp-bz-city {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-bz-range {
      font-size: 15px;
      font-weight: 700;
      color: var(--accent-strong, var(--accent));
      font-variant-numeric: tabular-nums;
    }

    .mp-bz-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: auto;
      padding-top: 2px;
    }

    .mp-bz-offset {
      font-size: 11.5px;
      color: var(--text-3);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 639px) {
      .mp-controls {
        width: 100%;
      }

      .mp-inline-field {
        width: 100%;
        justify-content: space-between;
      }

      .mp-timeline-dropdown-wrap {
        flex: 1 1 auto;
      }

      .mp-participant-row {
        flex-direction: column;
        align-items: stretch;
      }

      .mp-p-zone {
        flex: 0 0 auto;
      }

      .mp-p-controls {
        width: 100%;
        justify-content: space-between;
      }

      .mp-p-hours {
        grid-template-columns: minmax(0, 1fr);
        flex: 1 1 auto;
      }

      .mp-best-zones {
        grid-template-columns: minmax(0, 1fr);
      }

      .mp-best-time {
        font-size: 20px;
      }
    }
  `],
})
export class MeetingPlannerTabComponent {
  private readonly platformId = inject(PLATFORM_ID);
  readonly i18n = inject(ToolI18nService, { optional: true });

  t(key: string, fallback: string, params?: Record<string, string | number>): string {
    if (this.i18n) return this.i18n.t(key, params);
    if (!params) return fallback;
    return fallback.replace(/\{(\w+)\}/g, (_m, k) => String(params[k] ?? ''));
  }

  formatDur(minutes: number, fallback: string): string {
    if (!this.i18n) return fallback;
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs > 0 && mins > 0) return this.i18n.t('timezone.common.durHm', { hours: hrs, mins });
    if (hrs > 0) return this.i18n.t('timezone.common.durH', { hours: hrs });
    return this.i18n.t('timezone.common.durM', { mins });
  }

  formatDayDelta(delta: number, fallback: string): string {
    if (!this.i18n) return fallback;
    if (delta === 0) return this.i18n.t('timezone.convert.sameDay');
    if (delta === 1) return this.i18n.t('timezone.convert.nextDay');
    if (delta === -1) return this.i18n.t('timezone.convert.prevDay');
    return delta > 0
      ? this.i18n.t('timezone.convert.daysPlus', { count: delta })
      : this.i18n.t('timezone.convert.daysMinus', { count: Math.abs(delta) });
  }

  readonly participants = input.required<MeetingParticipantConfig[]>();
  readonly baseZone = input.required<string>();
  readonly meetingDate = input.required<string>();
  readonly format = input.required<TimeFormatMode>();
  readonly nowMs = input.required<number>();

  readonly dateChange = output<string>();
  readonly baseZoneChange = output<string>();
  readonly addParticipant = output<string>();
  readonly removeParticipant = output<string>();
  readonly updateHours = output<{ zoneId: string; startHour: number; endHour: number }>();
  readonly addDefaultSet = output<void>();

  readonly startHourOptions = Array.from({ length: 24 }, (_, i) => i);
  readonly endHourOptions = Array.from({ length: 24 }, (_, i) => i + 1);

  readonly copiedWindowId = signal<string | null>(null);
  readonly hoveredTip = signal<{ pct: number; text: string } | null>(null);

  readonly excludedZones = computed(() => this.participants().map((p) => p.zoneId));

  readonly baseZoneDropdownOptions = computed<DropdownOption[]>(() => {
    this.i18n?.locale();
    const now = this.nowMs();
    return this.participants().map((p) => ({
      value: p.zoneId,
      label: formatZoneCity(p.zoneId),
      secondaryText: `${getZoneAbbreviation(now, p.zoneId)} · ${formatOffsetLabel(getZoneOffsetMinutes(now, p.zoneId))}`,
    }));
  });

  readonly startHourDropdownOptions = computed<DropdownOption[]>(() => {
    const fmt = this.format();
    const intlLocale = this.i18n?.intlLocale() ?? 'en-US';
    return this.startHourOptions.map((h) => ({
      value: String(h),
      label: formatHourOption(h, fmt, intlLocale),
    }));
  });

  readonly endHourDropdownOptions = computed<DropdownOption[]>(() => {
    const fmt = this.format();
    const intlLocale = this.i18n?.intlLocale() ?? 'en-US';
    return this.endHourOptions.map((h) => ({
      value: String(h),
      label:
        h === 24
          ? (fmt === '24h'
              ? '24:00'
              : `${formatHourOption(0, fmt, intlLocale)} (+1d)`)
          : formatHourOption(h, fmt, intlLocale),
    }));
  });

  readonly plan = computed(() => {
    this.i18n?.locale();
    return computeMeetingPlan(
      this.meetingDate(),
      this.baseZone(),
      this.participants(),
      this.format(),
      this.i18n?.intlLocale() ?? 'en-US'
    );
  });

  readonly longestWindow = computed<OverlapWindow | null>(() => {
    const wins = this.plan().windows;
    if (wins.length === 0) return null;
    return wins.reduce<OverlapWindow | null>((best, cur) => {
      if (!best) return cur;
      if (cur.durationMinutes > best.durationMinutes) return cur;
      return best;
    }, null);
  });

  readonly timelineTicks = computed<TimelineAxisTick[]>(() => {
    const fmt = this.format();
    const hours = [0, 3, 6, 9, 12, 15, 18, 21, 24];
    const major12h: Record<number, string> = {
      0: '12 AM',
      6: '6 AM',
      12: '12 PM',
      18: '6 PM',
      24: '12 AM',
    };
    return hours.map((h) => {
      const label = fmt === '24h' ? pad2(h) : (major12h[h] ?? null);
      const align: TimelineAxisTick['align'] = h === 0 ? 'start' : h === 24 ? 'end' : 'center';
      return {
        hour: h,
        leftPct: (h / 24) * 100,
        label,
        align,
      };
    });
  });

  readonly timelineRows = computed<TimelineRowView[]>(() => {
    const pResult = this.plan();
    if (!pResult.valid || pResult.slots.length === 0) return [];

    const dayStartMs = pResult.slots[0].startMs;
    const dayEndMs = pResult.slots[pResult.slots.length - 1].endMs;
    const totalMs = Math.max(1, dayEndMs - dayStartMs);
    const fmt = this.format();
    const base = this.baseZone();
    const baseParts = getZonedWallParts(dayStartMs, base);
    const baseYmd = `${baseParts.year}-${pad2(baseParts.month)}-${pad2(baseParts.day)}`;

    return this.participants().map((p) => {
      const city = formatZoneCity(p.zoneId);
      const abbr = getZoneAbbreviation(dayStartMs, p.zoneId);
      const pStartParts = getZonedWallParts(dayStartMs, p.zoneId);
      const pCenterYmd = `${pStartParts.year}-${pad2(pStartParts.month)}-${pad2(pStartParts.day)}`;
      const candidateDays = [
        shiftYmdDate(pCenterYmd, -1),
        pCenterYmd,
        shiftYmdDate(pCenterYmd, 1),
      ];
      // Ensure baseYmd neighborhood is also checked on extreme offsets
      if (!candidateDays.includes(baseYmd)) {
        candidateDays.push(baseYmd);
      }

      const rawSegs: Array<{ visStart: number; visEnd: number; sMs: number; eMs: number }> = [];
      for (const ymd of candidateDays) {
        if (p.startHour === p.endHour) continue;
        const startRes = resolveSourceDateTime(ymd, `${pad2(p.startHour)}:00`, p.zoneId);
        const endDate = p.endHour === 24 || p.endHour < p.startHour ? shiftYmdDate(ymd, 1) : ymd;
        const endHourNorm = p.endHour === 24 ? 0 : p.endHour;
        const endRes = resolveSourceDateTime(endDate, `${pad2(endHourNorm)}:00`, p.zoneId);
        if (!startRes.valid || !endRes.valid || startRes.epochMs === undefined || endRes.epochMs === undefined) {
          continue;
        }
        const sMs = startRes.epochMs;
        const eMs = endRes.epochMs;
        const visStart = Math.max(sMs, dayStartMs);
        const visEnd = Math.min(eMs, dayEndMs);
        if (visEnd > visStart) {
          rawSegs.push({ visStart, visEnd, sMs, eMs });
        }
      }

      // Deduplicate & sort left-to-right
      rawSegs.sort((a, b) => a.visStart - b.visStart);
      const deduped: typeof rawSegs = [];
      for (const seg of rawSegs) {
        if (!deduped.some((d) => Math.abs(d.visStart - seg.visStart) < 60_000 && Math.abs(d.visEnd - seg.visEnd) < 60_000)) {
          deduped.push(seg);
        }
      }

      const segments: TimelineBarSegment[] = deduped.map((seg) => {
        const leftPct = ((seg.visStart - dayStartMs) / totalMs) * 100;
        const widthPct = ((seg.visEnd - seg.visStart) / totalMs) * 100;
        const anchorPct = Math.max(10, Math.min(90, leftPct + widthPct / 2));
        const localStartLabel = formatTimeDisplay(seg.sMs, p.zoneId, fmt, this.i18n?.intlLocale() ?? 'en-US');
        const localEndLabel = formatTimeDisplay(seg.eMs, p.zoneId, fmt, this.i18n?.intlLocale() ?? 'en-US');
        const baseStartLabel = formatTimeDisplay(seg.visStart, base, fmt, this.i18n?.intlLocale() ?? 'en-US');
        const baseEndLabel = formatTimeDisplay(seg.visEnd, base, fmt, this.i18n?.intlLocale() ?? 'en-US');
        const fullDurMins = Math.round((seg.eMs - seg.sMs) / 60_000);
        const durationLabel = this.formatDur(fullDurMins, formatDurationCompact(fullDurMins));
        const tooltipText = `${city} (${abbr}): ${localStartLabel} – ${localEndLabel} (${durationLabel})`;
        return {
          leftPct,
          widthPct,
          anchorPct,
          localStartLabel,
          localEndLabel,
          baseStartLabel,
          baseEndLabel,
          durationLabel,
          tooltipText,
        };
      });

      return { zoneId: p.zoneId, city, abbr, segments };
    });
  });

  readonly overlapBands = computed<TimelineOverlapBand[]>(() => {
    const pResult = this.plan();
    if (!pResult.valid || pResult.slots.length === 0) return [];

    const dayStartMs = pResult.slots[0].startMs;
    const dayEndMs = pResult.slots[pResult.slots.length - 1].endMs;
    const totalMs = Math.max(1, dayEndMs - dayStartMs);
    const fmt = this.format();
    const base = this.baseZone();
    const baseCity = formatZoneCity(base);

    return pResult.windows.map((win) => {
      const visStart = Math.max(win.startMs, dayStartMs);
      const visEnd = Math.min(win.endMs, dayEndMs);
      const leftPct = ((visStart - dayStartMs) / totalMs) * 100;
      const widthPct = ((visEnd - visStart) / totalMs) * 100;
      const anchorPct = Math.max(10, Math.min(90, leftPct + widthPct / 2));
      const startLabel = formatTimeDisplay(win.startMs, base, fmt, this.i18n?.intlLocale() ?? 'en-US');
      const endLabel = formatTimeDisplay(win.endMs, base, fmt, this.i18n?.intlLocale() ?? 'en-US');
      const durText = this.formatDur(win.durationMinutes, win.durationLabel);
      return {
        window: win,
        leftPct,
        widthPct,
        anchorPct,
        startLabel,
        endLabel,
        tooltipText: this.t('timezone.planner.overlapTip', 'Overlap ({city}): {start} – {end} ({duration})', {
          city: baseCity,
          start: startLabel,
          end: endLabel,
          duration: durText,
        }),
      };
    });
  });

  readonly overlapSlotRows = computed(() => {
    const fmt = this.format();
    const base = this.baseZone();
    const intlLocale = this.i18n?.intlLocale() ?? 'en-US';
    return this.plan().windows.map((win) => ({
      window: win,
      startLabel: formatTimeDisplay(win.startMs, base, fmt, intlLocale),
      endLabel: formatTimeDisplay(win.endMs, base, fmt, intlLocale),
    }));
  });

  readonly currentTimePct = computed<number | null>(() => {
    const pResult = this.plan();
    if (!pResult.valid || pResult.slots.length === 0) return null;
    const base = this.baseZone();
    const now = this.nowMs();
    const todayInBase = getTodayInputsInZone(base, now).date;
    if (todayInBase !== this.meetingDate()) return null;

    const dayStartMs = pResult.slots[0].startMs;
    const dayEndMs = pResult.slots[pResult.slots.length - 1].endMs;
    const totalMs = Math.max(1, dayEndMs - dayStartMs);
    const pct = ((now - dayStartMs) / totalMs) * 100;
    if (pct < 0 || pct > 100) return null;
    return pct;
  });

  setHoveredTip(anchorPct: number, text: string): void {
    this.hoveredTip.set({ pct: anchorPct, text });
  }

  cityOf(zoneId: string): string {
    return formatZoneCity(zoneId);
  }

  abbrOf(zoneId: string): string {
    return getZoneAbbreviation(this.nowMs(), zoneId);
  }

  offsetOf(zoneId: string): string {
    return formatOffsetLabel(getZoneOffsetMinutes(this.nowMs(), zoneId));
  }

  async copyWindow(win: OverlapWindow): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const dur = this.formatDur(win.durationMinutes, win.durationLabel);
    const lines = [
      this.t('timezone.planner.icsCopyHeader', 'Meeting Slot ({date} · {duration})', {
        date: this.meetingDate(),
        duration: dur,
      }),
      ...win.zoneDetails.map((d) => `${d.city}: ${d.timeRange} (${d.offsetLabel})`),
    ];
    const text = lines.join('\n');
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.copiedWindowId.set(win.id);
        setTimeout(() => this.copiedWindowId.set(null), 2000);
      }
    } catch {
      // ignore clipboard errors
    }
  }

  exportIcs(win: OverlapWindow): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const ics = buildIcsCalendarEvent(win, this.t('timezone.planner.icsTitle', 'Team Meeting (Acklet Time Zone Planner)'));
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `meeting-${this.meetingDate() || 'slot'}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}
