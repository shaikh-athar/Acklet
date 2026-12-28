// @vitest-environment jsdom
// apps/tool-file-converter/src/services/post-conversion-actions.service.spec.ts
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import {
  buildGeoJsonIoUrl,
  buildGoogleCalendarEventUrl,
  buildGoogleMapsPointUrl,
  formatRecordCountBadge,
  inspectConvertedOutput,
  isPostConversionActionFormat
} from './post-conversion-actions.service';

describe('post-conversion-actions.service', () => {
  it('recognizes only ics, vcf, and geojson as post-conversion action formats', () => {
    expect(isPostConversionActionFormat('ics')).toBe(true);
    expect(isPostConversionActionFormat('VCF')).toBe(true);
    expect(isPostConversionActionFormat('geojson')).toBe(true);
    for (const other of ['pdf', 'docx', 'xlsx', 'json', 'yaml', 'xml', 'png']) {
      expect(isPostConversionActionFormat(other)).toBe(false);
    }
  });

  it('parses and validates single and multi-event ICS files and builds Google Calendar links', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'X-WR-CALNAME:Team Schedule',
      'X-WR-TIMEZONE:Asia/Kolkata',
      'BEGIN:VEVENT',
      'UID:ev-1@acklet.com',
      'DTSTART;TZID=Asia/Kolkata:20261205T103000',
      'DTEND;TZID=Asia/Kolkata:20261205T113000',
      'SUMMARY:Acklet Calendar Conversion Test',
      'DESCRIPTION:Review roadmap\\nConfirm rollout',
      'LOCATION:Conference Room 2\\, Ahmedabad',
      'ORGANIZER;CN=Aarav Mehta:mailto:aarav@example.com',
      'ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:nisha.shah@example.com',
      'ATTENDEE;ROLE=REQ-PARTICIPANT:mailto:user@acklet.invalid',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:ev-2@acklet.com',
      'DTSTART;VALUE=DATE:20261206',
      'DTEND;VALUE=DATE:20261207',
      'SUMMARY:All-Day Hackathon',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const inspected = inspectConvertedOutput('ics', ics);
    expect(inspected.valid).toBe(true);
    expect(inspected.recordCount).toBe(2);
    expect(formatRecordCountBadge(inspected)).toBe('2 events');
    expect(inspected.calendarName).toBe('Team Schedule');
    expect(inspected.calendarTimezone).toBe('Asia/Kolkata');

    const ev1 = inspected.events![0];
    expect(ev1.summary).toBe('Acklet Calendar Conversion Test');
    expect(ev1.location).toBe('Conference Room 2, Ahmedabad');
    expect(ev1.description).toContain('Review roadmap\nConfirm rollout');
    expect(ev1.timezone).toBe('Asia/Kolkata');
    expect(ev1.attendees.length).toBe(2);

    const gcal = buildGoogleCalendarEventUrl(ev1, inspected.calendarTimezone);
    expect(gcal.truncated).toBe(false);
    expect(gcal.url).toContain('https://calendar.google.com/calendar/render?');
    expect(gcal.url).toContain('action=TEMPLATE');
    expect(gcal.url).toContain('ctz=Asia%2FKolkata');
    expect(gcal.url).toContain('add=nisha.shah%40example.com');
    expect(gcal.url).not.toContain('acklet.invalid');

    const invalidIcs = inspectConvertedOutput('ics', 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:No start date\r\nEND:VEVENT\r\nEND:VCALENDAR');
    expect(invalidIcs.valid).toBe(false);
    expect(invalidIcs.errors[0]).toContain('missing a valid DTSTART');
  });

  it('parses and validates single and bulk VCF contacts for Google Contacts import', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Nisha Shah',
      'N:Shah;Nisha;;;',
      'ORG:Acklet Corp',
      'TITLE:Staff Engineer',
      'EMAIL;TYPE=INTERNET,WORK:nisha@acklet.com',
      'EMAIL;TYPE=HOME:nisha.personal@example.com',
      'TEL;TYPE=CELL:+91-9876543210',
      'ADR;TYPE=WORK:;;SG Highway;Ahmedabad;GJ;380054;India',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Kabir Rao',
      'N:Rao;Kabir;;;',
      'EMAIL;TYPE=INTERNET:kabir@acklet.com',
      'END:VCARD'
    ].join('\r\n');

    const inspected = inspectConvertedOutput('vcf', vcf);
    expect(inspected.valid).toBe(true);
    expect(inspected.recordCount).toBe(2);
    expect(inspected.status).toBe('valid');
    expect(formatRecordCountBadge(inspected)).toBe('2 contacts');
    expect(inspected.contacts![0].emails.length).toBe(2);
    expect(inspected.contacts![0].phones[0].value).toBe('+91-9876543210');

    const invalidVcf = inspectConvertedOutput('vcf', 'BEGIN:VCARD\r\nVERSION:3.0\r\nORG:Empty Only\r\nEND:VCARD');
    expect(invalidVcf.valid).toBe(false);
    expect(invalidVcf.errors[0]).toContain('missing name, email, and phone');
  });

  it('validates GeoJSON features, rejects out-of-range coordinates, and builds Google Maps and geojson.io links', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'loc-1',
          properties: { name: 'Sabarmati Ashram', city: 'Ahmedabad' },
          geometry: { type: 'Point', coordinates: [72.5808, 23.0607] }
        },
        {
          type: 'Feature',
          properties: { name: 'Riverfront Trail' },
          geometry: { type: 'LineString', coordinates: [[72.57, 23.02], [72.58, 23.04]] }
        }
      ]
    });

    const inspected = inspectConvertedOutput('geojson', geojson);
    expect(inspected.valid).toBe(true);
    expect(inspected.recordCount).toBe(2);
    expect(inspected.features![0].label).toBe('Sabarmati Ashram');
    expect(inspected.features![0].centroid).toEqual([72.5808, 23.0607]);

    const gmapsUrl = buildGoogleMapsPointUrl(23.0607, 72.5808);
    expect(gmapsUrl).toBe('https://www.google.com/maps/search/?api=1&query=23.0607%2C72.5808');

    const gio = buildGeoJsonIoUrl(geojson);
    expect(gio.inlineData).toBe(true);
    expect(gio.url.startsWith('https://geojson.io/#data=data:application/json,')).toBe(true);

    const badGeo = inspectConvertedOutput('geojson', JSON.stringify({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [195, 23] }, properties: {} }]
    }));
    expect(badGeo.valid).toBe(false);
    expect(badGeo.errors[0]).toContain('Invalid Point coordinate');
  });
});
