// apps/tool-timezone-converter/src/services/timezone-extras.spec.ts
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { computeMeetingPlan } from './timezone-engine';
import {
  buildIcsCalendarEvent,
  computeSunTimesForZone,
  decodeShareQueryString,
  encodeShareQueryString,
  parseNaturalTimeQuery,
} from './timezone-extras';
import {
  loadPersistedTimezoneState,
  savePersistedTimezoneState,
} from './timezone-storage';

describe('timezone-extras (Phase 3)', () => {
  it('parses natural language queries like "3pm tomorrow in Tokyo"', () => {
    // Reference: 2026-12-07 10:00 UTC -> in Tokyo it is already Dec 7 19:00 -> tomorrow is 2026-12-08
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const res = parseNaturalTimeQuery('3pm tomorrow in Tokyo', 'America/New_York', nowMs);
    expect(res.ok).toBe(true);
    expect(res.sourceZone).toBe('Asia/Tokyo');
    expect(res.date).toBe('2026-12-08');
    expect(res.time24).toBe('15:00');
  });

  it('parses natural language queries with target zones and dates', () => {
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const res = parseNaturalTimeQuery('10:30 am Dec 25 in IST to London', 'UTC', nowMs);
    expect(res.ok).toBe(true);
    expect(res.sourceZone).toBe('Asia/Kolkata');
    expect(res.targetZone).toBe('Europe/London');
    expect(res.date).toBe('2026-12-25');
    expect(res.time24).toBe('10:30');

    const bad = parseNaturalTimeQuery('gibberish words', 'UTC', nowMs);
    expect(bad.ok).toBe(false);
    expect(bad.error).toBeDefined();
  });

  it('computes plausible sunrise and sunset times for saved zones', () => {
    const decNoon = Date.UTC(2026, 11, 7, 3, 0, 0); // 12:00 PM in Tokyo
    const tokyoSun = computeSunTimesForZone(decNoon, 'Asia/Tokyo', '12h');
    expect(tokyoSun.isPolarDay).toBe(false);
    expect(tokyoSun.isPolarNight).toBe(false);
    expect(tokyoSun.sunriseMinutes).toBeGreaterThan(360);
    expect(tokyoSun.sunriseMinutes).toBeLessThan(450);
    expect(tokyoSun.sunsetMinutes).toBeGreaterThan(940);
    expect(tokyoSun.sunsetMinutes).toBeLessThan(1040);
    expect(tokyoSun.sunrisePct).toBeLessThan(tokyoSun.sunsetPct);
  });

  it('generates a valid RFC 5545 .ics calendar file for a meeting window', () => {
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
    const best = plan.bestWindow!;
    const ics = buildIcsCalendarEvent(best, 'Global Sync');

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20261207T140000Z');
    expect(ics).toContain('DTEND:20261207T170000Z');
    expect(ics).toContain('SUMMARY:Global Sync');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('round-trips shareable URL state and filters invalid zones', () => {
    const encoded = encodeShareQueryString({
      tab: 'planner',
      sourceZone: 'America/New_York',
      targetZones: ['Asia/Kolkata', 'Asia/Tokyo'],
      date: '2026-12-07',
      time: '10:00',
      format: '24h',
      worldClockZones: ['UTC', 'Asia/Kolkata'],
      plannerParticipants: [
        { zoneId: 'America/New_York', startHour: 9, endHour: 17 },
        { zoneId: 'Europe/London', startHour: 10, endHour: 18 },
      ],
      plannerDate: '2026-12-08',
      plannerBaseZone: 'Europe/London',
    });

    const decoded = decodeShareQueryString('?' + encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.tab).toBe('planner');
    expect(decoded!.sourceZone).toBe('America/New_York');
    expect(decoded!.targetZones).toEqual(['Asia/Kolkata', 'Asia/Tokyo']);
    expect(decoded!.date).toBe('2026-12-07');
    expect(decoded!.time).toBe('10:00');
    expect(decoded!.format).toBe('24h');
    expect(decoded!.plannerParticipants).toEqual([
      { zoneId: 'America/New_York', startHour: 9, endHour: 17 },
      { zoneId: 'Europe/London', startHour: 10, endHour: 18 },
    ]);

    const tampered = decodeShareQueryString('?src=Invalid/Zone&to=Asia/Tokyo,Bad/Zone');
    expect(tampered?.sourceZone).toBeUndefined();
    expect(tampered?.targetZones).toEqual(['Asia/Tokyo']);
  });

  it('saves and restores state even if localStorage throws', () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Blocked');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Blocked');
    });

    savePersistedTimezoneState({
      sourceZone: 'Asia/Tokyo',
      targetZones: ['Europe/London'],
      timeFormat: '24h',
    });
    const restored = loadPersistedTimezoneState();
    expect(restored?.sourceZone).toBe('Asia/Tokyo');
    expect(restored?.targetZones).toEqual(['Europe/London']);
    expect(restored?.timeFormat).toBe('24h');

    getSpy.mockRestore();
    setSpy.mockRestore();
  });
});
