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
  HlmBadgeImports,
  HlmButtonImports,
  HlmEmptyImports,
  HlmInputImports,
  HlmTooltipImports,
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
  formatZoneCity,
  getZoneOffsetMinutes,
} from '../../services/timezone-engine';
import { buildIcsCalendarEvent } from '../../services/timezone-extras';
import { ZonePickerComponent } from '../zone-picker/zone-picker.component';

@Component({
  selector: 'app-meeting-planner-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmEmptyImports,
    HlmInputImports,
    HlmTooltipImports,
    TsIconComponent,
    ZonePickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mp-root" aria-labelledby="mp-heading">
      <div class="mp-header">
        <div class="mp-header-text">
          <h3 id="mp-heading" class="mp-title">Meeting Planner</h3>
          <p class="mp-hint">
            Set working hours for each zone to highlight overlapping meeting times.
          </p>
        </div>

        <div class="mp-controls">
          <label class="mp-inline-field">
            <span class="mp-inline-label">Date</span>
            <input
              type="date"
              hlmInput
              class="mp-date-input"
              [ngModel]="meetingDate()"
              (ngModelChange)="dateChange.emit($event)"
              aria-label="Meeting date"
            />
          </label>

          @if (participants().length > 0) {
            <label class="mp-inline-field">
              <span class="mp-inline-label">Timeline zone</span>
              <select
                class="mp-select"
                [ngModel]="baseZone()"
                (ngModelChange)="baseZoneChange.emit($event)"
                aria-label="Timeline reference time zone"
              >
                @for (p of participants(); track p.zoneId) {
                  <option [value]="p.zoneId">{{ cityOf(p.zoneId) }}</option>
                }
              </select>
            </label>
          }

          <app-zone-picker
            mode="add"
            buttonLabel="Add zone"
            align="right"
            [excludedZoneIds]="excludedZones()"
            [format]="format()"
            [nowMs]="nowMs()"
            ariaLabel="Add participant time zone"
            tooltip="Add a participant time zone"
            (zoneSelected)="addParticipant.emit($event)"
          />
        </div>
      </div>

      <!-- Participants Working-Hours List -->
      @if (participants().length === 0) {
        <div hlmEmpty class="mp-empty">
          <div hlmEmptyHeader>
            <div hlmEmptyMedia variant="icon">
              <ts-icon name="calendar" [size]="22" />
            </div>
            <h4 hlmEmptyTitle>No zones in planner</h4>
            <p hlmEmptyDescription>Add at least two time zones to compare working hours.</p>
          </div>
          <div hlmEmptyContent>
            <button
              type="button"
              hlmBtn
              variant="default"
              size="sm"
              (click)="addDefaultSet.emit()"
            >
              <ts-icon name="plus" [size]="15" />
              <span>Load sample team (NY, London, Berlin)</span>
            </button>
          </div>
        </div>
      } @else {
        <div class="mp-participants-card">
          <div class="mp-participants-list">
            @for (p of participants(); track p.zoneId) {
              <div class="mp-participant-row">
                <div class="mp-p-zone">
                  <span class="mp-p-city">{{ cityOf(p.zoneId) }}</span>
                  <span class="mp-p-meta">{{ p.zoneId }} · {{ offsetOf(p.zoneId) }}</span>
                </div>

                <div class="mp-p-hours">
                  <label class="mp-hour-field">
                    <span class="sr-only">{{ cityOf(p.zoneId) }} start hour</span>
                    <select
                      class="mp-hour-select"
                      [ngModel]="p.startHour"
                      (ngModelChange)="updateHours.emit({ zoneId: p.zoneId, startHour: +$event, endHour: p.endHour })"
                      [attr.aria-label]="cityOf(p.zoneId) + ' working start hour'"
                      [hlmTooltip]="'Working hours start'"
                    >
                      @for (h of startHourOptions; track h) {
                        <option [value]="h">{{ hourLabel(h) }}</option>
                      }
                    </select>
                  </label>
                  <span class="mp-hour-sep">to</span>
                  <label class="mp-hour-field">
                    <span class="sr-only">{{ cityOf(p.zoneId) }} end hour</span>
                    <select
                      class="mp-hour-select"
                      [ngModel]="p.endHour"
                      (ngModelChange)="updateHours.emit({ zoneId: p.zoneId, startHour: p.startHour, endHour: +$event })"
                      [attr.aria-label]="cityOf(p.zoneId) + ' working end hour'"
                      [hlmTooltip]="'Working hours end'"
                    >
                      @for (h of endHourOptions; track h) {
                        <option [value]="h">{{ hourLabel(h) }}</option>
                      }
                    </select>
                  </label>

                  <button
                    type="button"
                    class="mp-remove-btn"
                    [hlmTooltip]="'Remove ' + cityOf(p.zoneId)"
                    [attr.aria-label]="'Remove ' + cityOf(p.zoneId)"
                    (click)="removeParticipant.emit(p.zoneId)"
                  >
                    <ts-icon name="trash-2" [size]="14" />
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
              <h5 hlmAlertTitle>Add one more zone</h5>
              <p hlmAlertDescription>Select at least two zones to find overlapping meeting times.</p>
            </div>
          </div>
        } @else if (!plan().valid) {
          <div hlmAlert variant="destructive" class="mp-alert">
            <ts-icon name="alert-circle" [size]="16" />
            <div>
              <h5 hlmAlertTitle>Invalid meeting date</h5>
              <p hlmAlertDescription>{{ plan().error }}</p>
            </div>
          </div>
        } @else {
          <!-- Best Overlap Highlight Card -->
          @if (plan().bestWindow; as best) {
            <div class="mp-best-card" role="region" aria-label="Best overlapping meeting slot">
              <div class="mp-best-top">
                <div class="mp-best-heading">
                  <span hlmBadge variant="default" class="mp-best-badge">
                    <ts-icon name="sparkles" [size]="12" />
                    <span>Best overlap</span>
                  </span>
                  <span class="mp-best-time">{{ best.baseTimeRange }}</span>
                  <span class="mp-best-duration">{{ best.durationLabel }} · {{ cityOf(baseZone()) }}</span>
                </div>

                <div class="mp-best-actions">
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="sm"
                    class="mp-copy-btn"
                    [hlmTooltip]="'Export this meeting slot as an .ics calendar file'"
                    [attr.aria-label]="'Export best meeting slot as .ics calendar file'"
                    (click)="exportIcs(best)"
                  >
                    <ts-icon name="download" [size]="14" />
                    <span>Export .ics</span>
                  </button>

                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="sm"
                    class="mp-copy-btn"
                    [hlmTooltip]="'Copy best meeting slot summary'"
                    (click)="copyWindow(best)"
                  >
                    <ts-icon [name]="copiedWindowId() === best.id ? 'check' : 'copy'" [size]="14" />
                    <span>{{ copiedWindowId() === best.id ? 'Copied' : 'Copy' }}</span>
                  </button>
                </div>
              </div>

              <div class="mp-best-zones">
                @for (detail of best.zoneDetails; track detail.zoneId) {
                  <div class="mp-best-zone-chip">
                    <span class="mp-bz-city">{{ detail.city }}</span>
                    <span class="mp-bz-range">{{ detail.timeRange }}</span>
                    <span class="mp-bz-meta">{{ detail.offsetLabel }} · {{ detail.dayDeltaLabel }}</span>
                  </div>
                }
              </div>
            </div>
          } @else {
            <div hlmAlert variant="default" class="mp-alert">
              <ts-icon name="alert-circle" [size]="16" />
              <div>
                <h5 hlmAlertTitle>No full overlap across all {{ participants().length }} zones</h5>
                <p hlmAlertDescription>
                  @if (plan().bestPartialWindow; as partial) {
                    Best partial match: {{ partial.availableCount }} of {{ partial.totalCount }} zones available from {{ partial.baseTimeRange }} ({{ cityOf(baseZone()) }}). Adjust working hours to create a full overlap.
                  } @else {
                    Adjust working hours above to find an overlapping slot.
                  }
                </p>
              </div>
            </div>
          }

          <!-- 24-Hour Timeline Visualization -->
          <div class="mp-timeline-card">
            <div class="mp-timeline-header">
              <span class="mp-timeline-title">24-hour overlap timeline ({{ cityOf(baseZone()) }})</span>
              <div class="mp-legend">
                <span class="mp-legend-item">
                  <span class="mp-swatch is-best"></span>
                  <span>Best overlap</span>
                </span>
                <span class="mp-legend-item">
                  <span class="mp-swatch is-overlap"></span>
                  <span>All available</span>
                </span>
                <span class="mp-legend-item">
                  <span class="mp-swatch is-work"></span>
                  <span>Working hours</span>
                </span>
              </div>
            </div>

            <div class="mp-timeline-scroll">
              <div class="mp-timeline-table">
                <!-- Hour Axis -->
                <div class="mp-tl-axis-row">
                  <div class="mp-tl-label-col">Zone</div>
                  <div class="mp-tl-track">
                    @for (slot of plan().slots; track slot.index) {
                      <div class="mp-tl-tick" [class.is-hour]="slot.isHourStart">
                        @if (slot.isHourStart && slot.index % 4 === 0) {
                          <span class="mp-tl-tick-label">{{ slot.baseHourLabel }}</span>
                        }
                      </div>
                    }
                  </div>
                </div>

                <!-- Participant Rows -->
                @for (p of participants(); track p.zoneId; let pIdx = $index) {
                  <div class="mp-tl-row">
                    <div class="mp-tl-label-col">
                      <span class="mp-tl-city">{{ cityOf(p.zoneId) }}</span>
                    </div>
                    <div class="mp-tl-track">
                      @for (slot of plan().slots; track slot.index) {
                        @let state = slot.participantStates[pIdx];
                        <button
                          type="button"
                          class="mp-tl-cell"
                          [class.is-working]="state.available"
                          [class.is-full-overlap]="slot.isFullOverlap"
                          [class.is-best]="slot.isBestWindow"
                          [class.is-selected]="selectedSlotIndex() === slot.index"
                          [hlmTooltip]="cityOf(p.zoneId) + ': ' + state.localTimeLabel + (state.available ? ' (Available)' : ' (Off hours)')"
                          [attr.aria-label]="cityOf(p.zoneId) + ' at ' + state.localTimeLabel + (state.available ? ', available' : ', off hours')"
                          (click)="selectedSlotIndex.set(slot.index)"
                        ></button>
                      }
                    </div>
                  </div>
                }

                <!-- Combined Overlap Bar -->
                <div class="mp-tl-row mp-tl-summary-row">
                  <div class="mp-tl-label-col">
                    <span class="mp-tl-city">Overlap</span>
                  </div>
                  <div class="mp-tl-track">
                    @for (slot of plan().slots; track slot.index) {
                      <button
                        type="button"
                        class="mp-tl-cell mp-tl-summary-cell"
                        [class.is-full-overlap]="slot.isFullOverlap"
                        [class.is-best]="slot.isBestWindow"
                        [class.is-partial]="!slot.isFullOverlap && slot.availableCount > 0"
                        [class.is-selected]="selectedSlotIndex() === slot.index"
                        [hlmTooltip]="slot.baseTimeLabel + ': ' + slot.availableCount + '/' + participants().length + ' available'"
                        [attr.aria-label]="slot.baseTimeLabel + ', ' + slot.availableCount + ' of ' + participants().length + ' available'"
                        (click)="selectedSlotIndex.set(slot.index)"
                      ></button>
                    }
                  </div>
                </div>
              </div>
            </div>

            <!-- Selected Slot Inspector -->
            @if (selectedSlot(); as sel) {
              <div class="mp-slot-inspector">
                <div class="mp-slot-head">
                  <span class="mp-slot-title">
                    Selected slot: {{ sel.baseTimeLabel }} ({{ cityOf(baseZone()) }})
                  </span>
                  <span class="mp-slot-count">
                    {{ sel.availableCount }}/{{ participants().length }} available
                  </span>
                </div>
                <div class="mp-slot-chips">
                  @for (ps of sel.participantStates; track ps.zoneId) {
                    <span class="mp-slot-chip" [class.is-ok]="ps.available">
                      <span>{{ cityOf(ps.zoneId) }}: {{ ps.localTimeLabel }}</span>
                    </span>
                  }
                </div>
              </div>
            }
          </div>

          <!-- All Overlapping Windows -->
          @if (plan().windows.length > 0) {
            <div class="mp-windows-section">
              <h4 class="mp-windows-title">
                All overlapping slots ({{ plan().windows.length }})
              </h4>
              <div class="mp-windows-grid">
                @for (win of plan().windows; track win.id) {
                  <article class="mp-window-card" [class.is-best]="win.isBest">
                    <div class="mp-window-top">
                      <div class="mp-window-heading">
                        <span class="mp-window-time">{{ win.baseTimeRange }}</span>
                        <span class="mp-window-dur">{{ win.durationLabel }}</span>
                        @if (win.isBest) {
                          <span hlmBadge variant="default" class="mp-best-badge-sm">Best</span>
                        }
                      </div>
                      <div class="mp-window-actions">
                        <button
                          type="button"
                          class="mp-window-copy"
                          [hlmTooltip]="'Export slot as .ics'"
                          [attr.aria-label]="'Export slot ' + win.baseTimeRange + ' as .ics'"
                          (click)="exportIcs(win)"
                        >
                          <ts-icon name="download" [size]="13" />
                        </button>
                        <button
                          type="button"
                          class="mp-window-copy"
                          [hlmTooltip]="'Copy slot times'"
                          [attr.aria-label]="'Copy slot ' + win.baseTimeRange"
                          (click)="copyWindow(win)"
                        >
                          <ts-icon [name]="copiedWindowId() === win.id ? 'check' : 'copy'" [size]="13" />
                        </button>
                      </div>
                    </div>
                    <div class="mp-window-list">
                      @for (d of win.zoneDetails; track d.zoneId) {
                        <div class="mp-window-line">
                          <span class="mp-wl-city">{{ d.city }}</span>
                          <span class="mp-wl-range">{{ d.timeRange }}</span>
                        </div>
                      }
                    </div>
                  </article>
                }
              </div>
            </div>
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
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .mp-header-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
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
      gap: 6px;
    }

    .mp-inline-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
    }

    .mp-date-input,
    .mp-select,
    .mp-hour-select {
      height: 36px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset);
      color: var(--text);
      font-family: var(--ts-font-sans);
      font-size: 13px;
      padding: 0 10px;
    }

    .mp-date-input:focus-visible,
    .mp-select:focus-visible,
    .mp-hour-select:focus-visible,
    .mp-remove-btn:focus-visible,
    .mp-tl-cell:focus-visible,
    .mp-window-copy:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .mp-empty {
      padding: 36px 16px;
      border-radius: var(--ts-radius-card, 20px);
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
    }

    .mp-participants-card,
    .mp-timeline-card {
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-card, 20px);
      box-shadow: var(--ts-surface-raised-shadow);
      padding: 16px;
      min-width: 0;
    }

    .mp-participants-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .mp-participant-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset);
      border: 1px solid var(--border);
    }

    .mp-p-zone {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .mp-p-city {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-p-meta {
      font-size: 12px;
      color: var(--text-3);
    }

    .mp-p-hours {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .mp-hour-sep {
      font-size: 12px;
      color: var(--text-2);
    }

    .mp-remove-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised);
      color: var(--text-2);
      cursor: pointer;
    }

    .mp-remove-btn:hover {
      color: var(--danger);
      border-color: var(--danger-border);
      background: var(--danger-soft);
    }

    .mp-alert {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }

    /* Best Overlap Card */
    .mp-best-card {
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      border-radius: var(--ts-radius-card, 20px);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .mp-best-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .mp-best-actions,
    .mp-window-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .mp-best-heading {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .mp-best-badge {
      gap: 4px;
      background: var(--accent);
      color: var(--accent-ink);
    }

    .mp-best-time {
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .mp-best-duration {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-2);
    }

    .mp-best-zones {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
      gap: 10px;
    }

    .mp-best-zone-chip {
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .mp-bz-city {
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-bz-range {
      font-size: 14px;
      font-weight: 600;
      color: var(--accent-strong, var(--accent));
      font-variant-numeric: tabular-nums;
    }

    .mp-bz-meta {
      font-size: 11.5px;
      color: var(--text-3);
    }

    /* Timeline */
    .mp-timeline-card {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .mp-timeline-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .mp-timeline-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-legend {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .mp-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-2);
    }

    .mp-swatch {
      width: 12px;
      height: 12px;
      border-radius: 4px;
      display: inline-block;
    }

    .mp-swatch.is-best {
      background: var(--accent);
    }

    .mp-swatch.is-overlap {
      background: var(--success);
    }

    .mp-swatch.is-work {
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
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

    .mp-tl-axis-row,
    .mp-tl-row {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr);
      align-items: center;
      gap: 10px;
    }

    .mp-tl-label-col {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mp-tl-city {
      color: var(--text);
    }

    .mp-tl-track {
      display: grid;
      grid-template-columns: repeat(48, minmax(0, 1fr));
      gap: 2px;
      align-items: center;
    }

    .mp-tl-tick {
      height: 18px;
      position: relative;
      border-left: 1px solid transparent;
    }

    .mp-tl-tick.is-hour {
      border-left-color: var(--border);
    }

    .mp-tl-tick-label {
      position: absolute;
      left: 3px;
      top: 0;
      font-size: 10.5px;
      color: var(--text-3);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .mp-tl-cell {
      height: 24px;
      width: 100%;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--ts-surface-inset);
      cursor: pointer;
      transition: transform 100ms ease, border-color 120ms ease;
    }

    .mp-tl-cell.is-working {
      background: var(--accent-soft);
      border-color: var(--accent-border);
    }

    .mp-tl-cell.is-full-overlap {
      background: var(--success-soft);
      border-color: var(--success-border);
    }

    .mp-tl-cell.is-best {
      background: var(--accent);
      border-color: var(--accent-strong, var(--accent));
    }

    .mp-tl-summary-row {
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }

    .mp-tl-summary-cell {
      height: 14px;
    }

    .mp-tl-summary-cell.is-partial {
      background: var(--ts-surface-raised);
      border-color: var(--ts-border-hover, var(--border));
    }

    .mp-tl-cell.is-selected {
      box-shadow: 0 0 0 2px var(--text);
      z-index: 2;
    }

    /* Slot Inspector */
    .mp-slot-inspector {
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--ts-surface-inset);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .mp-slot-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .mp-slot-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
    }

    .mp-slot-count {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
    }

    .mp-slot-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .mp-slot-chip {
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 9999px;
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      color: var(--text-2);
      font-variant-numeric: tabular-nums;
    }

    .mp-slot-chip.is-ok {
      background: var(--success-soft);
      border-color: var(--success-border);
      color: var(--text);
    }

    /* Windows List */
    .mp-windows-section {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .mp-windows-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
      margin: 0;
    }

    .mp-windows-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 12px;
    }

    .mp-window-card {
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .mp-window-card.is-best {
      border-color: var(--accent-border);
    }

    .mp-window-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .mp-window-heading {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .mp-window-time {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .mp-window-dur {
      font-size: 12px;
      color: var(--text-2);
    }

    .mp-best-badge-sm {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .mp-window-copy {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset);
      color: var(--text-2);
      cursor: pointer;
    }

    .mp-window-copy:hover {
      color: var(--text);
      background: var(--surface-hover);
    }

    .mp-window-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .mp-window-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12.5px;
    }

    .mp-wl-city {
      color: var(--text-2);
    }

    .mp-wl-range {
      color: var(--text);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  `],
})
export class MeetingPlannerTabComponent {
  private readonly platformId = inject(PLATFORM_ID);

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

  readonly selectedSlotIndex = signal<number | null>(null);
  readonly copiedWindowId = signal<string | null>(null);

  readonly excludedZones = computed(() => this.participants().map((p) => p.zoneId));

  readonly plan = computed(() => {
    return computeMeetingPlan(
      this.meetingDate(),
      this.baseZone(),
      this.participants(),
      this.format()
    );
  });

  readonly selectedSlot = computed(() => {
    const idx = this.selectedSlotIndex();
    const slots = this.plan().slots;
    if (idx === null || idx < 0 || idx >= slots.length) return null;
    return slots[idx];
  });

  cityOf(zoneId: string): string {
    return formatZoneCity(zoneId);
  }

  offsetOf(zoneId: string): string {
    return formatOffsetLabel(getZoneOffsetMinutes(this.nowMs(), zoneId));
  }

  hourLabel(hour: number): string {
    if (hour === 24) {
      return this.format() === '24h' ? '24:00' : '12:00 AM (+1d)';
    }
    return formatHourOption(hour, this.format());
  }

  async copyWindow(win: OverlapWindow): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const lines = [
      `Meeting Slot (${this.meetingDate()} · ${win.durationLabel})`,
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
    const ics = buildIcsCalendarEvent(win);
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
