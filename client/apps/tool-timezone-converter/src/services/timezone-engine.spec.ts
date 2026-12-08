// apps/tool-timezone-converter/src/services/timezone-engine.spec.ts
import { describe, expect, it } from 'vitest';
import {
  buildWorldClockCard,
  computeMeetingPlan,
  convertToTargetZone,
  formatMinutesDifference,
  formatOffsetLabel,
  getZoneAbbreviation,
  getZoneCatalog,
  getZoneOffsetMinutes,
  parseDateTimeStrings,
  resolveSourceDateTime,
  searchZones,
} from './timezone-engine';

describe('timezone-engine', () => {
  it('converts 10:00 AM New York to 8:30 PM Asia/Kolkata on the same day (winter standard time)', () => {
    // Dec 7, 2026: NY is EST (UTC-5), Kolkata is IST (UTC+5:30) -> +10h 30m
    const res = resolveSourceDateTime('2026-12-07', '10:00', 'America/New_York');
    expect(res.valid).toBe(true);
    expect(res.dstStatus).toBe('normal');
    expect(res.epochMs).toBeDefined();

    const converted12 = convertToTargetZone(
      res.epochMs!,
      'America/New_York',
      'Asia/Kolkata',
      'Asia/Kolkata',
      '12h',
      res.epochMs!
    );
    expect(converted12.formattedTime).toBe('8:30 PM');
    expect(converted12.dayDelta).toBe(0);
    expect(converted12.dayDeltaLabel).toBe('Same day');
    expect(converted12.offsetLabel).toBe('UTC+5:30');
    expect(converted12.diffFromSourceLabel).toBe('+10h 30m');

    const converted24 = convertToTargetZone(
      res.epochMs!,
      'America/New_York',
      'Asia/Kolkata',
      'America/New_York',
      '24h',
      res.epochMs!
    );
    expect(converted24.formattedTime).toBe('20:30');
    expect(converted24.diffFromUserLabel).toBe('+10h 30m');
  });

  it('converts across a DST change date with the correct offset', () => {
    // 2026 US DST starts Mar 8, EU DST starts Mar 29.
    // On Mar 7 (before US DST): NY UTC-5, London UTC+0 -> +5h
    const beforeDst = resolveSourceDateTime('2026-03-07', '12:00', 'America/New_York');
    expect(beforeDst.valid).toBe(true);
    const londonBefore = convertToTargetZone(
      beforeDst.epochMs!,
      'America/New_York',
      'Europe/London',
      'UTC',
      '24h',
      beforeDst.epochMs!
    );
    expect(londonBefore.formattedTime).toBe('17:00');
    expect(londonBefore.diffFromSourceLabel).toBe('+5h');

    // On Mar 15 (after US DST, before EU DST): NY UTC-4, London UTC+0 -> +4h
    const betweenDst = resolveSourceDateTime('2026-03-15', '12:00', 'America/New_York');
    expect(betweenDst.valid).toBe(true);
    const londonBetween = convertToTargetZone(
      betweenDst.epochMs!,
      'America/New_York',
      'Europe/London',
      'UTC',
      '24h',
      betweenDst.epochMs!
    );
    expect(londonBetween.formattedTime).toBe('16:00');
    expect(londonBetween.diffFromSourceLabel).toBe('+4h');

    // On Apr 5 (both in DST): NY UTC-4, London UTC+1 -> +5h
    const afterBothDst = resolveSourceDateTime('2026-04-05', '12:00', 'America/New_York');
    expect(afterBothDst.valid).toBe(true);
    const londonAfter = convertToTargetZone(
      afterBothDst.epochMs!,
      'America/New_York',
      'Europe/London',
      'UTC',
      '24h',
      afterBothDst.epochMs!
    );
    expect(londonAfter.formattedTime).toBe('17:00');
    expect(londonAfter.diffFromSourceLabel).toBe('+5h');
  });

  it('detects DST spring-forward skipped hours in both hemispheres', () => {
    // NY spring forward: 2026-03-08 02:30 does not exist -> adjusted to 03:30 EDT
    const nyGap = resolveSourceDateTime('2026-03-08', '02:30', 'America/New_York');
    expect(nyGap.valid).toBe(true);
    expect(nyGap.dstStatus).toBe('skipped');
    expect(nyGap.resolvedTime24).toBe('03:30');
    expect(nyGap.dstNotice).toContain('spring forward');

    // Auckland spring forward: 2026-09-27 02:30 does not exist -> adjusted to 03:30 NZDT
    const nzGap = resolveSourceDateTime('2026-09-27', '02:30', 'Pacific/Auckland');
    expect(nzGap.valid).toBe(true);
    expect(nzGap.dstStatus).toBe('skipped');
    expect(nzGap.resolvedTime24).toBe('03:30');
  });

  it('detects DST fall-back repeated hours', () => {
    // NY fall back: 2026-11-01 01:30 happens twice
    const nyOverlap = resolveSourceDateTime('2026-11-01', '01:30', 'America/New_York');
    expect(nyOverlap.valid).toBe(true);
    expect(nyOverlap.dstStatus).toBe('repeated');
    expect(nyOverlap.dstNotice).toContain('occurs twice');
  });

  it('handles 45-minute (Nepal) and 30-minute (India) zones accurately', () => {
    const res = resolveSourceDateTime('2026-06-15', '12:00', 'UTC');
    expect(res.valid).toBe(true);

    const nepal = convertToTargetZone(
      res.epochMs!,
      'UTC',
      'Asia/Kathmandu',
      'Asia/Kolkata',
      '24h',
      res.epochMs!
    );
    expect(nepal.formattedTime).toBe('17:45');
    expect(nepal.offsetLabel).toBe('UTC+5:45');
    expect(nepal.diffFromSourceLabel).toBe('+5h 45m');
    expect(nepal.diffFromUserLabel).toBe('+15m');
  });

  it('handles International Date Line crossings accurately', () => {
    // Pacific/Kiritimati (UTC+14) vs Pacific/Honolulu (UTC-10): 24h difference -> +1 day
    const res = resolveSourceDateTime('2026-05-10', '09:00', 'Pacific/Honolulu');
    expect(res.valid).toBe(true);
    const kiritimati = convertToTargetZone(
      res.epochMs!,
      'Pacific/Honolulu',
      'Pacific/Kiritimati',
      'UTC',
      '24h',
      res.epochMs!
    );
    expect(kiritimati.formattedTime).toBe('09:00');
    expect(kiritimati.dayDelta).toBe(1);
    expect(kiritimati.dayDeltaLabel).toBe('+1 day (Next day)');
  });

  it('validates empty and non-existent calendar dates', () => {
    expect(parseDateTimeStrings('', '10:00').error).toBeDefined();
    expect(parseDateTimeStrings('2026-12-07', '').error).toBeDefined();
    expect(parseDateTimeStrings('2026-02-29', '10:00').error).toContain('does not exist');
    expect(parseDateTimeStrings('2024-02-29', '10:00').parsed).toEqual({
      year: 2024,
      month: 2,
      day: 29,
      hour: 10,
      minute: 0,
    });
    expect(resolveSourceDateTime('2026-02-30', '10:00', 'UTC').valid).toBe(false);
    expect(resolveSourceDateTime('2026-12-07', '10:00', 'Invalid/Zone').valid).toBe(false);
  });

  it('searches zones by city, IANA id, and abbreviation', () => {
    const catalog = getZoneCatalog();
    expect(catalog.length).toBeGreaterThan(20);

    expect(searchZones('Tokyo')[0]?.id).toBe('Asia/Tokyo');
    expect(searchZones('IST').some((z) => z.id === 'Asia/Kolkata')).toBe(true);
    expect(searchZones('America/New_York')[0]?.id).toBe('America/New_York');
  });

  it('formats offsets and minute differences cleanly', () => {
    expect(formatOffsetLabel(0)).toBe('UTC+0');
    expect(formatOffsetLabel(330)).toBe('UTC+5:30');
    expect(formatOffsetLabel(-240)).toBe('UTC-4');
    expect(formatMinutesDifference(330)).toBe('+5h 30m');
    expect(formatMinutesDifference(-540)).toBe('-9h');
    expect(formatMinutesDifference(0)).toBe('Same time');
    expect(getZoneOffsetMinutes(Date.UTC(2026, 0, 1, 12, 0), 'Asia/Kathmandu')).toBe(345);
  });

  it('computes World Clock day/night status and live time accurately', () => {
    // 2026-12-07 15:00 UTC -> 10:00 AM in NY (daytime), 12:00 AM Dec 8 in Tokyo (nighttime)
    const nowMs = Date.UTC(2026, 11, 7, 15, 0, 0);
    const ny = buildWorldClockCard('America/New_York', 'UTC', '12h', nowMs);
    expect(ny.liveTime).toBe('10:00 AM');
    expect(ny.isDaytime).toBe(true);
    expect(ny.offsetLabel).toBe('UTC-5');

    const tokyo = buildWorldClockCard('Asia/Tokyo', 'UTC', '24h', nowMs);
    expect(tokyo.liveTime).toBe('00:00');
    expect(tokyo.isDaytime).toBe(false);
    expect(tokyo.offsetLabel).toBe('UTC+9');
  });

  it('finds overlapping free slots across three zones and highlights the best overlap', () => {
    // Dec 7, 2026: NY (UTC-5), London (UTC+0), Berlin (UTC+1), all 9 AM - 6 PM
    // NY 9-6 = 14:00-23:00 UTC; London 9-6 = 09:00-18:00 UTC; Berlin 9-6 = 08:00-17:00 UTC
    // Overlap = 14:00-17:00 UTC => 9:00 AM - 12:00 PM NY (3h)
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
    expect(plan.windows.length).toBe(1);
    expect(plan.bestWindow).not.toBeNull();
    expect(plan.bestWindow!.isBest).toBe(true);
    expect(plan.bestWindow!.durationMinutes).toBe(180);
    expect(plan.bestWindow!.baseTimeRange).toBe('9:00 AM – 12:00 PM');

    const londonDetail = plan.bestWindow!.zoneDetails.find((z) => z.zoneId === 'Europe/London');
    const berlinDetail = plan.bestWindow!.zoneDetails.find((z) => z.zoneId === 'Europe/Berlin');
    expect(londonDetail?.timeRange).toBe('2:00 PM – 5:00 PM');
    expect(berlinDetail?.timeRange).toBe('3:00 PM – 6:00 PM');
  });

  it('handles half-hour zones in Meeting Planner (London, Dubai, Kolkata)', () => {
    // London (UTC+0, 9-18 UTC), Dubai (UTC+4, 5-14 UTC), Kolkata (UTC+5:30, 3:30-12:30 UTC)
    // Overlap = 09:00-12:30 UTC (3h 30m)
    const plan = computeMeetingPlan(
      '2026-12-07',
      'Europe/London',
      [
        { zoneId: 'Europe/London', startHour: 9, endHour: 18 },
        { zoneId: 'Asia/Dubai', startHour: 9, endHour: 18 },
        { zoneId: 'Asia/Kolkata', startHour: 9, endHour: 18 },
      ],
      '24h'
    );

    expect(plan.valid).toBe(true);
    expect(plan.bestWindow).not.toBeNull();
    expect(plan.bestWindow!.durationMinutes).toBe(210);
    expect(plan.bestWindow!.baseTimeRange).toBe('09:00 – 12:30');
    const ist = plan.bestWindow!.zoneDetails.find((z) => z.zoneId === 'Asia/Kolkata');
    expect(ist?.timeRange).toBe('14:30 – 18:00');
  });

  it('returns standard zone abbreviations with DST sensitivity and UTC offset fallback', () => {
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

  it('reports best partial match when three zones have zero 100% overlap', () => {
    const plan = computeMeetingPlan(
      '2026-12-07',
      'America/Los_Angeles',
      [
        { zoneId: 'America/Los_Angeles', startHour: 9, endHour: 18 },
        { zoneId: 'Asia/Kolkata', startHour: 9, endHour: 18 },
        { zoneId: 'Australia/Sydney', startHour: 9, endHour: 18 },
      ],
      '12h'
    );

    expect(plan.valid).toBe(true);
    expect(plan.windows.length).toBe(0);
    expect(plan.bestWindow).toBeNull();
    expect(plan.bestPartialWindow).not.toBeNull();
    expect(plan.bestPartialWindow!.availableCount).toBe(2);
  });
});
