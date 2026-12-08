// apps/tool-timezone-converter/tests/unit/timezone-logic.spec.ts
import { describe, expect, it } from 'vitest';
import {
  computeMeetingPlan,
  convertToTargetZone,
  formatHourOption,
  formatOffsetLabel,
  formatTimeDisplay,
  getZoneAbbreviation,
  getZoneOffsetMinutes,
  isWorkingMinute,
  resolveSourceDateTime,
} from '../../src/services/timezone-engine';

describe('Layer 1: Time Zone Converter Core Time & Overlap Logic', () => {
  it('converts 10:00 AM America/New_York on 2026-12-07 to 8:30 PM Asia/Kolkata, same day', () => {
    const res = resolveSourceDateTime('2026-12-07', '10:00', 'America/New_York');
    expect(res.valid).toBe(true);
    const converted = convertToTargetZone(
      res.epochMs!,
      'America/New_York',
      'Asia/Kolkata',
      'Asia/Kolkata',
      '12h',
      res.epochMs!
    );
    expect(converted.formattedTime).toBe('8:30 PM');
    expect(converted.dayDelta).toBe(0);
    expect(converted.dayDeltaLabel).toBe('Same day');
  });

  it('converts 9:00 PM America/New_York on 2026-12-07 to 7:30 AM Asia/Kolkata, next day (+1)', () => {
    const res = resolveSourceDateTime('2026-12-07', '21:00', 'America/New_York');
    expect(res.valid).toBe(true);
    const converted = convertToTargetZone(
      res.epochMs!,
      'America/New_York',
      'Asia/Kolkata',
      'Asia/Kolkata',
      '12h',
      res.epochMs!
    );
    expect(converted.formattedTime).toBe('7:30 AM');
    expect(converted.dayDelta).toBe(1);
    expect(converted.dayDeltaLabel).toContain('+1 day');
  });

  it('shows +5:45 offset for Asia/Kathmandu and +5:30 offset for Asia/Kolkata', () => {
    const sampleMs = Date.UTC(2026, 11, 7, 12, 0, 0);
    const nepalOffset = getZoneOffsetMinutes(sampleMs, 'Asia/Kathmandu');
    const indiaOffset = getZoneOffsetMinutes(sampleMs, 'Asia/Kolkata');

    expect(nepalOffset).toBe(345);
    expect(formatOffsetLabel(nepalOffset)).toBe('UTC+5:45');
    expect(indiaOffset).toBe(330);
    expect(formatOffsetLabel(indiaOffset)).toBe('UTC+5:30');
  });

  it('handles US spring DST transition (2026-03-07 UTC-5 -> 2026-03-08 switch -> 2026-03-09 UTC-4)', () => {
    const mar7 = resolveSourceDateTime('2026-03-07', '12:00', 'America/New_York');
    const mar9 = resolveSourceDateTime('2026-03-09', '12:00', 'America/New_York');
    expect(formatOffsetLabel(getZoneOffsetMinutes(mar7.epochMs!, 'America/New_York'))).toBe('UTC-5');
    expect(formatOffsetLabel(getZoneOffsetMinutes(mar9.epochMs!, 'America/New_York'))).toBe('UTC-4');

    const switchGap = resolveSourceDateTime('2026-03-08', '02:30', 'America/New_York');
    expect(switchGap.valid).toBe(true);
    expect(switchGap.dstStatus).toBe('skipped');
  });

  it('handles US fall DST transition (2026-10-31 UTC-4 -> 2026-11-01 switch -> 2026-11-02 UTC-5)', () => {
    const oct31 = resolveSourceDateTime('2026-10-31', '12:00', 'America/New_York');
    const nov2 = resolveSourceDateTime('2026-11-02', '12:00', 'America/New_York');
    expect(formatOffsetLabel(getZoneOffsetMinutes(oct31.epochMs!, 'America/New_York'))).toBe('UTC-4');
    expect(formatOffsetLabel(getZoneOffsetMinutes(nov2.epochMs!, 'America/New_York'))).toBe('UTC-5');

    const fallBack = resolveSourceDateTime('2026-11-01', '01:30', 'America/New_York');
    expect(fallBack.valid).toBe(true);
    expect(fallBack.dstStatus).toBe('repeated');
  });

  it('handles EU spring DST transition (Berlin UTC+1 on 2026-03-28, switch 2026-03-29, UTC+2 on 2026-03-30)', () => {
    const mar28 = resolveSourceDateTime('2026-03-28', '12:00', 'Europe/Berlin');
    const mar30 = resolveSourceDateTime('2026-03-30', '12:00', 'Europe/Berlin');
    expect(formatOffsetLabel(getZoneOffsetMinutes(mar28.epochMs!, 'Europe/Berlin'))).toBe('UTC+1');
    expect(formatOffsetLabel(getZoneOffsetMinutes(mar30.epochMs!, 'Europe/Berlin'))).toBe('UTC+2');

    const euSwitch = resolveSourceDateTime('2026-03-29', '02:30', 'Europe/Berlin');
    expect(euSwitch.valid).toBe(true);
    expect(euSwitch.dstStatus).toBe('skipped');
  });

  it('keeps the exact negative day offset across the date line (Pacific/Auckland -> America/Los_Angeles)', () => {
    const res = resolveSourceDateTime('2026-06-15', '10:00', 'Pacific/Auckland');
    expect(res.valid).toBe(true);
    const la = convertToTargetZone(
      res.epochMs!,
      'Pacific/Auckland',
      'America/Los_Angeles',
      'UTC',
      '12h',
      res.epochMs!
    );
    // NZST (UTC+12) to PDT (UTC-7) is -19h: 10:00 AM Jun 15 -> 3:00 PM Jun 14 (-1 day)
    expect(la.formattedTime).toBe('3:00 PM');
    expect(la.dayDelta).toBe(-1);
    expect(la.dayDeltaLabel).toContain('-1 day');
  });

  it('rejects invalid input safely with validation error and no crash', () => {
    for (const [d, t] of [
      ['', '10:00'],
      ['abc', '10:00'],
      ['2026-12-07', '25:00'],
      ['02/30/2026', '10:00'],
      ['2026-02-30', '10:00'],
    ]) {
      const res = resolveSourceDateTime(d, t, 'America/New_York');
      expect(res.valid).toBe(false);
      expect(res.error).toBeTruthy();
    }
  });

  it('computes NY/London/Berlin 9:00-18:00 overlap on 2026-12-07 as UTC 14:00-17:00', () => {
    const plan = computeMeetingPlan(
      '2026-12-07',
      'America/New_York',
      [
        { zoneId: 'America/New_York', startHour: 9, endHour: 18 },
        { zoneId: 'Europe/London', startHour: 9, endHour: 18 },
        { zoneId: 'Europe/Berlin', startHour: 9, endHour: 18 },
      ],
      '12h'
    );
    expect(plan.valid).toBe(true);
    expect(plan.bestWindow).not.toBeNull();
    const best = plan.bestWindow!;
    expect(formatTimeDisplay(best.startMs, 'UTC', '24h')).toBe('14:00');
    expect(formatTimeDisplay(best.endMs, 'UTC', '24h')).toBe('17:00');
    expect(best.baseTimeRange).toBe('9:00 AM – 12:00 PM');
    expect(best.zoneDetails.find((z) => z.zoneId === 'Europe/London')?.timeRange).toBe('2:00 PM – 5:00 PM');
    expect(best.zoneDetails.find((z) => z.zoneId === 'Europe/Berlin')?.timeRange).toBe('3:00 PM – 6:00 PM');
  });

  it('returns no overlap when Kolkata is added to NY, London, Berlin (all 9:00-18:00)', () => {
    const plan = computeMeetingPlan(
      '2026-12-07',
      'America/New_York',
      [
        { zoneId: 'America/New_York', startHour: 9, endHour: 18 },
        { zoneId: 'Europe/London', startHour: 9, endHour: 18 },
        { zoneId: 'Europe/Berlin', startHour: 9, endHour: 18 },
        { zoneId: 'Asia/Kolkata', startHour: 9, endHour: 18 },
      ],
      '12h'
    );
    expect(plan.valid).toBe(true);
    expect(plan.windows).toHaveLength(0);
    expect(plan.bestWindow).toBeNull();
  });

  it('places half-hour zone Kolkata 9:00-18:00 at exact 03:30 UTC without rounding', () => {
    const kolkataStart = resolveSourceDateTime('2026-12-07', '09:00', 'Asia/Kolkata');
    expect(kolkataStart.valid).toBe(true);
    const utcDate = new Date(kolkataStart.epochMs!);
    expect(utcDate.getUTCHours()).toBe(3);
    expect(utcDate.getUTCMinutes()).toBe(30);

    const plan = computeMeetingPlan(
      '2026-12-07',
      'UTC',
      [
        { zoneId: 'UTC', startHour: 0, endHour: 24 },
        { zoneId: 'Asia/Kolkata', startHour: 9, endHour: 18 },
      ],
      '24h'
    );
    expect(plan.bestWindow).not.toBeNull();
    expect(plan.bestWindow!.baseTimeRange).toBe('03:30 – 12:30');
  });

  it('treats wrap-around working hours (22:00 to 06:00) as two separate segments on a 0..24 axis', () => {
    const morning = isWorkingMinute(2, 0, 22, 6);
    const midday = isWorkingMinute(12, 0, 22, 6);
    const night = isWorkingMinute(23, 0, 22, 6);
    expect(morning).toBe(true);
    expect(midday).toBe(false);
    expect(night).toBe(true);

    // Check segment split logic over [00:00..24:00) UTC for UTC working 22:00..06:00
    const d0Start = resolveSourceDateTime('2026-12-07', '00:00', 'UTC').epochMs!;
    const d0End = d0Start + 86_400_000;
    const prevShiftStart = resolveSourceDateTime('2026-12-06', '22:00', 'UTC').epochMs!;
    const prevShiftEnd = resolveSourceDateTime('2026-12-07', '06:00', 'UTC').epochMs!;
    const todayShiftStart = resolveSourceDateTime('2026-12-07', '22:00', 'UTC').epochMs!;
    const todayShiftEnd = resolveSourceDateTime('2026-12-08', '06:00', 'UTC').epochMs!;

    const visibleSegments = [
      [Math.max(prevShiftStart, d0Start), Math.min(prevShiftEnd, d0End)],
      [Math.max(todayShiftStart, d0Start), Math.min(todayShiftEnd, d0End)],
    ].filter(([s, e]) => e > s);

    expect(visibleSegments).toHaveLength(2);
    expect(visibleSegments[0]).toEqual([d0Start, d0Start + 6 * 3600_000]);
    expect(visibleSegments[1]).toEqual([d0Start + 22 * 3600_000, d0End]);
  });

  it('maps abbreviations accurately across winter/summer and falls back to UTC±x for unmapped zones', () => {
    const winterMs = Date.UTC(2026, 0, 15, 12, 0, 0);
    const summerMs = Date.UTC(2026, 6, 15, 12, 0, 0);

    expect(getZoneAbbreviation(winterMs, 'Asia/Kolkata')).toBe('IST');
    expect(getZoneAbbreviation(winterMs, 'Asia/Tokyo')).toBe('JST');
    expect(getZoneAbbreviation(winterMs, 'America/New_York')).toBe('EST');
    expect(getZoneAbbreviation(summerMs, 'America/New_York')).toBe('EDT');
    expect(getZoneAbbreviation(winterMs, 'Europe/London')).toBe('GMT');
    expect(getZoneAbbreviation(summerMs, 'Europe/London')).toBe('BST');
    expect(getZoneAbbreviation(winterMs, 'Pacific/Kiritimati')).toBe('UTC+14');
  });

  it('formats 12h as "9:00 AM" and 24h as "09:00"', () => {
    const nineAmUtc = Date.UTC(2026, 11, 7, 9, 0, 0);
    expect(formatTimeDisplay(nineAmUtc, 'UTC', '12h')).toBe('9:00 AM');
    expect(formatTimeDisplay(nineAmUtc, 'UTC', '24h')).toBe('09:00');
    expect(formatHourOption(9, '12h')).toBe('9:00 AM');
    expect(formatHourOption(9, '24h')).toBe('09:00');
  });
});
