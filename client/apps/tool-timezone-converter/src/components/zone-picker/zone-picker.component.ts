// apps/tool-timezone-converter/src/components/zone-picker/zone-picker.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolI18nService } from '@acklet/tool-shell';
import { TimeFormatMode } from '../../models/timezone.models';
import {
  formatOffsetLabel,
  formatTimeDisplay,
  formatZoneCity,
  getZoneAbbreviation,
  getZoneOffsetMinutes,
  searchZones,
} from '../../services/timezone-engine';
import { DropdownComponent, DropdownOption } from '../dropdown/dropdown.component';

import { TranslocoPipe } from '@jsverse/transloco';
const baseZoneOptionsCache = new Map<string, DropdownOption[]>();

function getSharedZoneDropdownOptions(
  minuteBucket: number,
  fmt: TimeFormatMode,
  intlLocale = 'en-US',
  langCode = 'en'
): DropdownOption[] {
  const key = `${minuteBucket}|${fmt}|${intlLocale}|${langCode}`;
  const cached = baseZoneOptionsCache.get(key);
  if (cached) return cached;

  const entries = searchZones('', 500);
  const now = minuteBucket * 60_000;
  const built: DropdownOption[] = entries.map((entry) => {
    const abbr = getZoneAbbreviation(now, entry.id);
    const offset = formatOffsetLabel(getZoneOffsetMinutes(now, entry.id));
    const liveTime = formatTimeDisplay(now, entry.id, fmt, intlLocale);
    return {
      value: entry.id,
      label: entry.city,
      secondaryText: `${abbr} · ${offset} · ${liveTime}`,
      searchText: `${entry.id} ${entry.region} ${entry.aliases.join(' ')}`,
    };
  });

  if (baseZoneOptionsCache.size >= 4) {
    const oldestKey = baseZoneOptionsCache.keys().next().value;
    if (oldestKey !== undefined) {
      baseZoneOptionsCache.delete(oldestKey);
    }
  }
  baseZoneOptionsCache.set(key, built);
  return built;
}

@Component({
  selector: 'app-zone-picker',
  standalone: true,
  imports: [CommonModule, DropdownComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dropdown
      [options]="dropdownOptions()"
      [selectedValue]="mode() === 'select' ? selectedZoneId() : ''"
      [variant]="mode() === 'add' ? 'action' : 'select'"
      [searchable]="true"
      [searchPlaceholder]="i18n ? i18n.t('timezone.picker.searchPlaceholder') : 'City, zone, or code (e.g. Tokyo, IST)...'"
      [buttonLabel]="resolvedButtonLabel()"
      [leadingIcon]="mode() === 'add' ? 'plus' : 'globe'"
      [badgeText]="mode() === 'select' ? selectedMeta().offsetLabel : null"
      [badgeTooltip]="mode() === 'select' ? selectedMeta().abbreviation + ' · ' + selectedMeta().offsetLabel : ''"
      [ariaLabel]="resolvedAriaLabel()"
      [tooltip]="resolvedTooltip()"
      [align]="align()"
      [minPanelWidth]="320"
      (valueSelected)="zoneSelected.emit($event)"
    />
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }
  `],
})
export class ZonePickerComponent {
  readonly i18n = inject(ToolI18nService, { optional: true });
  readonly selectedZoneId = input<string>('UTC');
  readonly mode = input<'select' | 'add'>('select');
  readonly buttonLabel = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly tooltip = input<string>('');
  readonly resolvedButtonLabel = computed(() => {
    this.i18n?.locale();
    return this.buttonLabel() || (this.i18n ? this.i18n.t('timezone.common.addZone') : '');
  });
  readonly resolvedAriaLabel = computed(() => {
    this.i18n?.locale();
    return this.ariaLabel() || (this.i18n ? this.i18n.t('timezone.convert.addZoneAria') : '');
  });
  readonly resolvedTooltip = computed(() => {
    this.i18n?.locale();
    return this.tooltip() || (this.i18n ? this.i18n.t('timezone.convert.addZoneTooltip') : '');
  });
  readonly align = input<'left' | 'right'>('left');
  readonly excludedZoneIds = input<string[]>([]);
  readonly format = input<TimeFormatMode>('12h');
  readonly nowMs = input<number>(Date.now());

  readonly zoneSelected = output<string>();

  readonly minuteBucket = computed(() => Math.floor(this.nowMs() / 60_000));

  readonly selectedMeta = computed(() => {
    this.i18n?.locale();
    const id = this.selectedZoneId() || 'UTC';
    const now = this.minuteBucket() * 60_000;
    return {
      id,
      city: formatZoneCity(id),
      abbreviation: getZoneAbbreviation(now, id),
      offsetLabel: formatOffsetLabel(getZoneOffsetMinutes(now, id)),
    };
  });

  readonly dropdownOptions = computed<DropdownOption[]>(() => {
    const langCode = this.i18n?.locale() ?? 'en';
    const baseOptions = getSharedZoneDropdownOptions(
      this.minuteBucket(),
      this.format(),
      this.i18n?.intlLocale() ?? 'en-US',
      langCode
    );
    if (this.mode() !== 'add') {
      return baseOptions;
    }
    const excluded = new Set(this.excludedZoneIds());
    if (excluded.size === 0) {
      return baseOptions;
    }
    return baseOptions.map((opt) =>
      excluded.has(opt.value) ? { ...opt, disabled: true } : opt
    );
  });
}
