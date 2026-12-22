// apps/tool-timezone-converter/src/components/timezone-converter.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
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
  HlmTabsImports,
  HlmTooltipImports,
  ToolI18nService,
  TsIconComponent,
} from '@acklet/tool-shell';
import {
  OperationConfig,
  applyOperationSeoTags,
  resolveActiveOperationFromLocation,
} from '@acklet/shared';
import {
  ConvertedZoneResult,
  MeetingParticipantConfig,
  TimeFormatMode,
} from '../models/timezone.models';
import {
  convertToTargetZone,
  formatMinutesDifference,
  formatZoneCity,
  getTodayInputsInZone,
  getUserLocalZone,
  getZoneOffsetMinutes,
  getZoneRuntimeInfo,
  resolveSourceDateTime,
} from '../services/timezone-engine';
import {
  decodeShareQueryString,
  encodeShareQueryString,
  parseNaturalTimeQuery,
} from '../services/timezone-extras';
import {
  loadPersistedTimezoneState,
  savePersistedTimezoneState,
} from '../services/timezone-storage';
import { ZonePickerComponent } from './zone-picker/zone-picker.component';
import { WorldClockTabComponent } from './world-clock/world-clock-tab.component';
import { MeetingPlannerTabComponent } from './meeting-planner/meeting-planner-tab.component';
import { TimezoneBadgeComponent } from './tz-badge/tz-badge.component';

import { TranslocoPipe } from '@jsverse/transloco';
export type TimezoneTabId = 'convert' | 'clock' | 'planner';

@Component({
  selector: 'app-timezone-converter',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmEmptyImports,
    HlmInputImports,
    HlmTabsImports,
    HlmTooltipImports,
    TsIconComponent,
    ZonePickerComponent,
    WorldClockTabComponent,
    MeetingPlannerTabComponent,
    TimezoneBadgeComponent, TranslocoPipe,
  ],
  templateUrl: './timezone-converter.component.html',
  styleUrls: ['./timezone-converter.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimezoneConverterComponent implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  readonly i18n = inject(ToolI18nService, { optional: true });

  t(key: string, fallback: string, params?: Record<string, string | number>): string {
    if (this.i18n) return this.i18n.t(key, params);
    if (!params) return fallback;
    return fallback.replace(/\{(\w+)\}/g, (_m, k) => String(params[k] ?? ''));
  }

  formatDiffLabel(diffMinutes: number | undefined, zeroKey: string, fallback: string): string {
    if (!this.i18n) return fallback;
    if (!diffMinutes) return this.i18n.t(zeroKey);
    const sign = diffMinutes > 0 ? '+' : '-';
    const abs = Math.abs(diffMinutes);
    const hours = Math.floor(abs / 60);
    const mins = abs % 60;
    if (hours > 0 && mins > 0) return this.i18n.t('timezone.common.offsetHm', { sign, hours, mins });
    if (hours > 0) return this.i18n.t('timezone.common.offsetH', { sign, hours });
    return this.i18n.t('timezone.common.offsetM', { sign, mins });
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

  readonly activeTab = signal<TimezoneTabId>('convert');
  readonly activeOperation: OperationConfig | null = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'timezone-converter' ? op : null;
  })();
  readonly nowMs = signal<number>(Date.now());
  readonly userLocalZone = signal<string>(getUserLocalZone());
  readonly timeFormat = signal<TimeFormatMode>('12h');

  // Tab 1: Convert state
  readonly sourceZone = signal<string>('America/New_York');
  readonly targetZones = signal<string[]>(['Asia/Kolkata', 'Europe/London', 'Asia/Tokyo']);
  readonly selectedDate = signal<string>('');
  readonly selectedTime = signal<string>('');

  // Natural language quick input
  readonly naturalQuery = signal<string>('');
  readonly naturalError = signal<string | null>(null);

  // Tab 2: World Clock state
  readonly worldClockZones = signal<string[]>([
    'America/New_York',
    'Europe/London',
    'Asia/Kolkata',
    'Asia/Tokyo',
  ]);

  // Tab 3: Meeting Planner state (default 9 AM – 6 PM each)
  readonly meetingDate = signal<string>('');
  readonly plannerBaseZone = signal<string>('America/New_York');
  readonly plannerParticipants = signal<MeetingParticipantConfig[]>([
    { zoneId: 'America/New_York', startHour: 9, endHour: 18 },
    { zoneId: 'Europe/London', startHour: 9, endHour: 18 },
    { zoneId: 'Europe/Berlin', startHour: 9, endHour: 18 },
  ]);

  readonly copiedZoneId = signal<string | null>(null);
  readonly copiedAll = signal<boolean>(false);
  readonly copiedShareLink = signal<boolean>(false);
  readonly statusAnnouncement = signal<string>('');

  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private copyAllResetTimer: ReturnType<typeof setTimeout> | null = null;
  private shareResetTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // 1. Restore saved preferences from localStorage (with safe fallback)
    const saved = loadPersistedTimezoneState();
    if (saved) {
      if (saved.sourceZone) this.sourceZone.set(saved.sourceZone);
      if (saved.targetZones) this.targetZones.set(saved.targetZones);
      if (saved.worldClockZones) this.worldClockZones.set(saved.worldClockZones);
      if (saved.plannerParticipants) {
        this.plannerParticipants.set(saved.plannerParticipants);
        if (saved.plannerParticipants.length > 0) {
          this.plannerBaseZone.set(saved.plannerParticipants[0].zoneId);
        }
      }
      if (saved.timeFormat) this.timeFormat.set(saved.timeFormat);
    }

    if (this.activeOperation?.toolSlug === 'timezone-converter') {
      applyOperationSeoTags(this.activeOperation);
      this.applyOperationPrefill(this.activeOperation.prefill);
    }

    const now = this.nowMs();
    const initial = getTodayInputsInZone(this.sourceZone(), now);
    this.selectedDate.set(initial.date);
    this.selectedTime.set(initial.time24);

    const localToday = getTodayInputsInZone(this.userLocalZone(), now);
    this.meetingDate.set(localToday.date);

    // 2. Override with shared URL parameters if present
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      const shared = decodeShareQueryString(window.location.search);
      if (shared) {
        if (shared.tab) this.activeTab.set(shared.tab);
        if (shared.sourceZone) this.sourceZone.set(shared.sourceZone);
        if (shared.targetZones) this.targetZones.set(shared.targetZones);
        if (shared.date) this.selectedDate.set(shared.date);
        if (shared.time) this.selectedTime.set(shared.time);
        if (shared.format) this.timeFormat.set(shared.format);
        if (shared.worldClockZones) this.worldClockZones.set(shared.worldClockZones);
        if (shared.plannerParticipants) this.plannerParticipants.set(shared.plannerParticipants);
        if (shared.plannerDate) this.meetingDate.set(shared.plannerDate);
        if (shared.plannerBaseZone) this.plannerBaseZone.set(shared.plannerBaseZone);
      }
    }
  }

  private persistState(): void {
    savePersistedTimezoneState({
      sourceZone: this.sourceZone(),
      targetZones: this.targetZones(),
      worldClockZones: this.worldClockZones(),
      plannerParticipants: this.plannerParticipants(),
      timeFormat: this.timeFormat(),
    });
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    const tab = prefill['activeTab'];
    if (tab === 'convert' || tab === 'clock' || tab === 'planner') {
      this.activeTab.set(tab);
    }
    const sourceZone = prefill['sourceZone'];
    if (typeof sourceZone === 'string' && sourceZone.trim()) {
      this.sourceZone.set(sourceZone.trim());
      const updated = getTodayInputsInZone(this.sourceZone(), this.nowMs());
      this.selectedDate.set(updated.date);
      this.selectedTime.set(updated.time24);
    }
    const targetZones = prefill['targetZones'];
    if (Array.isArray(targetZones)) {
      const cleanTargets = targetZones.filter((z): z is string => typeof z === 'string' && z.trim().length > 0);
      if (cleanTargets.length > 0) {
        this.targetZones.set(cleanTargets);
      }
    }
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'timezone-converter') {
      applyOperationSeoTags(this.activeOperation);
    }
    if (isPlatformBrowser(this.platformId)) {
      const intervalId = setInterval(() => {
        this.nowMs.set(Date.now());
      }, 1000);
      this.destroyRef.onDestroy(() => {
        clearInterval(intervalId);
        if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
        if (this.copyAllResetTimer) clearTimeout(this.copyAllResetTimer);
        if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
      });
    }
  }

  @HostListener('window:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target.isContentEditable
      ) {
        return;
      }
    }

    const key = event.key.toLowerCase();
    if (key === '1') {
      this.activeTab.set('convert');
    } else if (key === '2') {
      this.activeTab.set('clock');
    } else if (key === '3') {
      this.activeTab.set('planner');
    } else if (key === 't') {
      this.setFormat(this.timeFormat() === '12h' ? '24h' : '12h');
    } else if (key === 's' && this.activeTab() === 'convert' && this.targetZones().length > 0) {
      event.preventDefault();
      this.swapWithTarget();
    } else if (key === 'n' && this.activeTab() === 'convert') {
      event.preventDefault();
      this.setToNow();
    } else if (key === 'l') {
      event.preventDefault();
      void this.copyShareLink();
    }
  }

  readonly userLocalInfo = computed(() => {
    this.i18n?.locale();
    return getZoneRuntimeInfo(this.userLocalZone(), this.nowMs(), this.i18n?.intlLocale() ?? 'en-US');
  });

  readonly resolvedOperation = computed(() => {
    this.i18n?.locale();
    if (!this.activeOperation) return null;
    return this.i18n ? this.i18n.resolveOperationSeo(this.activeOperation) : this.activeOperation;
  });

  readonly sourceLiveInfo = computed(() => {
    this.i18n?.locale();
    const now = this.nowMs();
    const zone = this.sourceZone();
    const intlLocale = this.i18n?.intlLocale() ?? 'en-US';
    const info = getZoneRuntimeInfo(zone, now, intlLocale);
    const userOffset = getZoneOffsetMinutes(now, this.userLocalZone());
    const diffMinutes = info.offsetMinutes - userOffset;
    const diffFromUser = this.formatDiffLabel(
      diffMinutes,
      'timezone.common.yourZone',
      formatMinutesDifference(diffMinutes, 'Your zone')
    );
    return {
      ...info,
      liveTime: this.timeFormat() === '12h' ? info.liveTime12 : info.liveTime24,
      diffFromUser,
    };
  });

  readonly sourceResolution = computed(() => {
    return resolveSourceDateTime(
      this.selectedDate(),
      this.selectedTime(),
      this.sourceZone()
    );
  });

  readonly convertedTargets = computed<ConvertedZoneResult[]>(() => {
    this.i18n?.locale();
    const resolution = this.sourceResolution();
    if (!resolution.valid || resolution.epochMs === undefined) {
      return [];
    }
    const epochMs = resolution.epochMs;
    const src = this.sourceZone();
    const user = this.userLocalZone();
    const fmt = this.timeFormat();
    const now = this.nowMs();
    const intlLocale = this.i18n?.intlLocale() ?? 'en-US';

    return this.targetZones().map((targetId) =>
      convertToTargetZone(epochMs, src, targetId, user, fmt, now, intlLocale)
    );
  });

  readonly excludedTargetIds = computed(() => {
    return [this.sourceZone(), ...this.targetZones()];
  });

  onTabChange(tab: string | undefined): void {
    if (tab === 'convert' || tab === 'clock' || tab === 'planner') {
      this.activeTab.set(tab);
    }
  }

  setFormat(mode: TimeFormatMode): void {
    this.timeFormat.set(mode);
    this.persistState();
  }

  // ── Natural Language Quick Input ──────────────────────────────
  applyNaturalQuery(): void {
    const parsed = parseNaturalTimeQuery(
      this.naturalQuery(),
      this.sourceZone(),
      this.nowMs()
    );
    if (!parsed.ok) {
      this.naturalError.set(
        parsed.errorKey
          ? this.t(parsed.errorKey, parsed.error ?? 'Could not parse expression.', parsed.errorParams)
          : (parsed.error ?? this.t('timezone.errors.parseFailed', 'Could not parse expression.'))
      );
      return;
    }

    this.naturalError.set(null);
    const previousSource = this.sourceZone();
    const nextSource = parsed.sourceZone ?? previousSource;
    if (parsed.sourceZone) {
      this.sourceZone.set(parsed.sourceZone);
    }
    if (parsed.date) this.selectedDate.set(parsed.date);
    if (parsed.time24) this.selectedTime.set(parsed.time24);

    let nextTargets = [...this.targetZones()];
    if (parsed.sourceZone && parsed.sourceZone !== previousSource && nextTargets.includes(parsed.sourceZone)) {
      nextTargets = nextTargets.map((z) => (z === parsed.sourceZone ? previousSource : z));
    }
    nextTargets = nextTargets.filter((z, idx, arr) => z !== nextSource && arr.indexOf(z) === idx);
    if (parsed.targetZone && parsed.targetZone !== nextSource) {
      nextTargets = [parsed.targetZone, ...nextTargets.filter((z) => z !== parsed.targetZone)];
    }
    this.targetZones.set(nextTargets);
    this.persistState();
    if (parsed.summary) {
      this.statusAnnouncement.set(this.t('timezone.announce.applied', 'Applied: {summary}', { summary: parsed.summary }));
    }
  }

  clearNaturalQuery(): void {
    this.naturalQuery.set('');
    this.naturalError.set(null);
  }

  // ── Shareable URL ─────────────────────────────────────────────
  buildShareUrl(): string {
    const hasToolParam =
      isPlatformBrowser(this.platformId) &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('tool');

    const query = encodeShareQueryString(
      {
        tab: this.activeTab(),
        sourceZone: this.sourceZone(),
        targetZones: this.targetZones(),
        date: this.selectedDate(),
        time: this.selectedTime(),
        format: this.timeFormat(),
        worldClockZones: this.worldClockZones(),
        plannerParticipants: this.plannerParticipants(),
        plannerDate: this.meetingDate(),
        plannerBaseZone: this.plannerBaseZone(),
      },
      hasToolParam
    );

    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      return `${window.location.origin}${window.location.pathname}?${query}`;
    }
    return `?${query}`;
  }

  async copyShareLink(): Promise<void> {
    const url = this.buildShareUrl();
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      try {
        window.history.replaceState({}, '', url);
      } catch {
        // ignore history error
      }
    }
    const ok = await this.writeClipboard(url);
    if (ok) {
      this.copiedShareLink.set(true);
      this.statusAnnouncement.set(this.t('timezone.announce.copiedLink', 'Copied shareable link to clipboard.'));
      if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
      this.shareResetTimer = setTimeout(() => {
        this.copiedShareLink.set(false);
      }, 2000);
    }
  }

  // ── Tab 1: Convert Actions ────────────────────────────────────
  onSourceZoneChange(zoneId: string): void {
    const previousSource = this.sourceZone();
    if (zoneId === previousSource) return;
    const currentTargets = this.targetZones();
    if (currentTargets.includes(zoneId)) {
      const updated = currentTargets
        .map((z) => (z === zoneId ? previousSource : z))
        .filter((z, idx, arr) => z !== zoneId && arr.indexOf(z) === idx);
      this.targetZones.set(updated);
    }
    this.sourceZone.set(zoneId);
    this.persistState();
  }

  onAddTargetZone(zoneId: string): void {
    const current = this.targetZones();
    if (!current.includes(zoneId)) {
      this.targetZones.set([...current, zoneId]);
      this.persistState();
      this.statusAnnouncement.set(this.t('timezone.announce.addedTarget', 'Added {city} to target zones.', { city: formatZoneCity(zoneId) }));
    }
  }

  removeTargetZone(zoneId: string): void {
    this.targetZones.set(this.targetZones().filter((z) => z !== zoneId));
    this.persistState();
    this.statusAnnouncement.set(this.t('timezone.announce.removedZone', 'Removed {city}.', { city: formatZoneCity(zoneId) }));
  }

  swapWithTarget(targetZoneId?: string): void {
    const targets = this.targetZones();
    const chosenTarget = targetZoneId ?? targets[0];
    if (!chosenTarget) return;

    const previousSource = this.sourceZone();
    const updatedTargets = targets.map((z) => (z === chosenTarget ? previousSource : z));
    this.sourceZone.set(chosenTarget);
    this.targetZones.set(updatedTargets);
    this.persistState();
    this.statusAnnouncement.set(
      this.t('timezone.announce.swappedZones', 'Swapped {from} and {to} while keeping {date}.', {
        from: formatZoneCity(previousSource),
        to: formatZoneCity(chosenTarget),
        date: this.selectedDate(),
      })
    );
  }

  setToNow(): void {
    const now = Date.now();
    this.nowMs.set(now);
    const inputs = getTodayInputsInZone(this.sourceZone(), now);
    this.selectedDate.set(inputs.date);
    this.selectedTime.set(inputs.time24);
    this.statusAnnouncement.set(this.t('timezone.announce.resetNow', 'Reset date and time to current moment.'));
  }

  clearDateOrTime(): void {
    this.selectedDate.set('');
    this.selectedTime.set('');
  }

  addSuggestedTarget(zoneId: string): void {
    const fallback = zoneId === this.sourceZone() ? 'Europe/London' : zoneId;
    this.onAddTargetZone(fallback);
  }

  async copyResult(result: ConvertedZoneResult): Promise<void> {
    const ok = await this.writeClipboard(result.copyText);
    if (ok) {
      this.copiedZoneId.set(result.zoneId);
      this.statusAnnouncement.set(this.t('timezone.announce.copiedZone', 'Copied {city} time to clipboard.', { city: result.city }));
      if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
      this.copyResetTimer = setTimeout(() => {
        this.copiedZoneId.set(null);
      }, 2000);
    }
  }

  async copyAllResults(): Promise<void> {
    const results = this.convertedTargets();
    if (results.length === 0) return;
    const text = results.map((r) => r.copyText).join('\n');
    const ok = await this.writeClipboard(text);
    if (ok) {
      this.copiedAll.set(true);
      this.statusAnnouncement.set(this.t('timezone.announce.copiedAll', 'Copied {count} converted times to clipboard.', { count: results.length }));
      if (this.copyAllResetTimer) clearTimeout(this.copyAllResetTimer);
      this.copyAllResetTimer = setTimeout(() => {
        this.copiedAll.set(false);
      }, 2000);
    }
  }

  // ── Tab 2: World Clock Actions ────────────────────────────────
  addWorldClockZone(zoneId: string): void {
    const current = this.worldClockZones();
    if (!current.includes(zoneId)) {
      this.worldClockZones.set([...current, zoneId]);
      this.persistState();
      this.statusAnnouncement.set(this.t('timezone.announce.addedClock', 'Added {city} to World Clock.', { city: formatZoneCity(zoneId) }));
    }
  }

  removeWorldClockZone(zoneId: string): void {
    this.worldClockZones.set(this.worldClockZones().filter((z) => z !== zoneId));
    this.persistState();
    this.statusAnnouncement.set(this.t('timezone.announce.removedClock', 'Removed {city} from World Clock.', { city: formatZoneCity(zoneId) }));
  }

  moveWorldClockZone(move: { fromIndex: number; toIndex: number }): void {
    const list = [...this.worldClockZones()];
    const { fromIndex, toIndex } = move;
    if (
      fromIndex < 0 ||
      fromIndex >= list.length ||
      toIndex < 0 ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const [item] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, item);
    this.worldClockZones.set(list);
    this.persistState();
  }

  // ── Tab 3: Meeting Planner Actions ────────────────────────────
  addPlannerParticipant(zoneId: string): void {
    const current = this.plannerParticipants();
    if (current.some((p) => p.zoneId === zoneId)) return;
    const updated = [...current, { zoneId, startHour: 9, endHour: 18 }];
    this.plannerParticipants.set(updated);
    if (current.length === 0) {
      this.plannerBaseZone.set(zoneId);
    }
    this.persistState();
  }

  removePlannerParticipant(zoneId: string): void {
    const updated = this.plannerParticipants().filter((p) => p.zoneId !== zoneId);
    this.plannerParticipants.set(updated);
    if (this.plannerBaseZone() === zoneId && updated.length > 0) {
      this.plannerBaseZone.set(updated[0].zoneId);
    }
    this.persistState();
  }

  updatePlannerHours(update: { zoneId: string; startHour: number; endHour: number }): void {
    this.plannerParticipants.update((list) =>
      list.map((p) =>
        p.zoneId === update.zoneId
          ? { ...p, startHour: update.startHour, endHour: update.endHour }
          : p
      )
    );
    this.persistState();
  }

  loadDefaultPlannerSet(): void {
    this.plannerParticipants.set([
      { zoneId: 'America/New_York', startHour: 9, endHour: 18 },
      { zoneId: 'Europe/London', startHour: 9, endHour: 18 },
      { zoneId: 'Europe/Berlin', startHour: 9, endHour: 18 },
    ]);
    this.plannerBaseZone.set('America/New_York');
    this.persistState();
  }

  private async writeClipboard(text: string): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to textarea copy fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
}
