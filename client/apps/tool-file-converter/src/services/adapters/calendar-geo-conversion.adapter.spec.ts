// apps/tool-file-converter/src/services/adapters/calendar-geo-conversion.adapter.spec.ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CalendarConversionAdapter } from './calendar-conversion.adapter';
import { GeoConversionAdapter } from './geo-conversion.adapter';
import { AdapterRegistryService } from '../adapter-registry.service';

const CALENDAR_FIXTURE_DIR = resolve(process.cwd(), '../server/acklet/src/test/resources/fixtures/calendar');
const GEO_FIXTURE_DIR = resolve(process.cwd(), '../server/acklet/src/test/resources/fixtures/geo');

function createTextFile(text: string, name: string, type = 'text/plain'): File {
  return new File([text], name, { type });
}

describe('CalendarConversionAdapter & GeoConversionAdapter', () => {
  let calendarAdapter: CalendarConversionAdapter;
  let geoAdapter: GeoConversionAdapter;
  let registry: AdapterRegistryService;

  beforeEach(() => {
    calendarAdapter = new CalendarConversionAdapter();
    geoAdapter = new GeoConversionAdapter();
    registry = new AdapterRegistryService();
  });

  it('registers exact matrix outputs in AdapterRegistryService for ics, gpx, kml, srt, vtt, vcf', () => {
    expect(registry.getAvailableOutputs('ics').map(o => o.format)).toEqual(['csv', 'json']);
    expect(registry.getAvailableOutputs('gpx').map(o => o.format)).toEqual(['geojson', 'json', 'csv']);
    expect(registry.getAvailableOutputs('kml').map(o => o.format)).toEqual(['geojson', 'json', 'csv']);
    expect(registry.getAvailableOutputs('srt').map(o => o.format)).toEqual(['vtt', 'txt']);
    expect(registry.getAvailableOutputs('vtt').map(o => o.format)).toEqual(['srt', 'txt']);
    expect(registry.getAvailableOutputs('vcf').map(o => o.format)).toContain('csv');
    expect(registry.getAvailableOutputs('vcf').map(o => o.format)).toContain('json');
  });

  it('converts calendar_all_scenarios.ics -> CSV matching golden fixture with all 21 columns, escaped quotes/newlines, and per-UID warnings', async () => {
    const rawIcs = readFileSync(resolve(CALENDAR_FIXTURE_DIR, 'calendar_all_scenarios.ics'), 'utf8');
    const expectedCsv = readFileSync(resolve(CALENDAR_FIXTURE_DIR, 'calendar_all_scenarios.expected.csv'), 'utf8')
      .replace(/\r\n/g, '\n');

    expect(rawIcs).toContain('Folded correctly \n and this continues');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = await calendarAdapter.convert(
        createTextFile(rawIcs, 'calendar_all_scenarios.ics', 'text/calendar'),
        'ics',
        'csv'
      );
      const actualCsv = (await res.blob.text()).replace(/\r\n/g, '\n');
      expect(actualCsv).toBe(expectedCsv);
      expect(actualCsv).toContain('correctly and this continues with ""quoted"" notes');
      expect(actualCsv).toContain('evt-empty-summary-004@acklet.example,,2026-06-14T08:00:00,,FALSE,,,Floating local time event with blank summary and no DTEND.,TENTATIVE');
      const warnMsgs = warnSpy.mock.calls.map(c => String(c[0]));
      expect(warnMsgs.some(m => m.includes('evt-sync-001@acklet.example') && m.includes('CATEGORIES'))).toBe(true);
      expect(warnMsgs.some(m => m.includes('evt-sync-001@acklet.example') && m.includes('X-CONFERENCE'))).toBe(true);
      expect(warnMsgs.some(m => m.includes('evt-sync-001@acklet.example') && m.includes('VALARM.ACTION'))).toBe(true);
      expect(warnMsgs.some(m => m.includes('evt-sync-001@acklet.example') && m.includes('VALARM.DESCRIPTION'))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('converts calendar_all_scenarios.ics -> JSON matching golden JSON with metadata, timezones/offsets, floating/all-day, numeric VTODO fields, and RECURRENCE-ID linking', async () => {
    const rawIcs = readFileSync(resolve(CALENDAR_FIXTURE_DIR, 'calendar_all_scenarios.ics'), 'utf8');
    const expectedJson = JSON.parse(readFileSync(resolve(CALENDAR_FIXTURE_DIR, 'calendar_all_scenarios.expected.json'), 'utf8'));

    const res = await calendarAdapter.convert(
      createTextFile(rawIcs, 'calendar_all_scenarios.ics', 'text/calendar'),
      'ics',
      'json'
    );
    const actualJson = JSON.parse(await res.blob.text());
    expect(actualJson).toEqual(expectedJson);
    expect(actualJson.events[0].series_uid).toBeNull();
    expect(actualJson.events[0].utc_offset).toBe('+05:30');
    expect(actualJson.events[1].end_inclusive).toBe('2026-04-03');
    expect(actualJson.events[2].series_uid).toBe('recurring-standup@acklet.example');
    expect(actualJson.events[3].series_uid).toBe('recurring-standup@acklet.example');
    expect(actualJson.events[3].recurrence_id).toBe('2026-06-10T09:00:00Z');
    expect(actualJson.events[5].floating).toBe(true);
    expect(actualJson.events[6].priority).toBe(1);
    expect(actualJson.events[6].percent_complete).toBe(50);
  });

  it('converts geo_all_scenarios.gpx -> GeoJSON, JSON, and CSV matching golden fixtures and verifying single-point segment, aligned arrays, numeric extensions, and warnings', async () => {
    const rawGpx = readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios.gpx'), 'utf8');
    const expectedGeoJson = JSON.parse(readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios_gpx.expected.geojson'), 'utf8'));
    const expectedJson = JSON.parse(readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios_gpx.expected.json'), 'utf8'));
    const expectedCsv = readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios_gpx.expected.csv'), 'utf8')
      .replace(/\r\n/g, '\n');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const gjRes = await geoAdapter.convert(createTextFile(rawGpx, 'geo_all_scenarios.gpx'), 'gpx', 'geojson');
      const actualGj = JSON.parse(await gjRes.blob.text());
      expect(actualGj).toEqual(expectedGeoJson);
      expect(actualGj.metadata).toMatchObject({ version: '1.1', creator: 'Acklet GeoTest 1.0' });
      expect(actualGj.features[4].properties.point_names).toEqual(['Bridge North', 'Riverfront Gate']);
      expect(actualGj.features[5].properties.activity_type).toBe('running');
      expect(actualGj.features[5].properties.type).toBeUndefined();
      expect(actualGj.features[5].properties.heartrates).toEqual([142, 151, null, null]);
      expect(actualGj.features[5].properties.cadences).toEqual([88, 92, null, null]);
      expect(actualGj.features[6].geometry.type).toBe('Point');
      expect(actualGj.features[6].geometry.coordinates).toEqual([72.61, 23.06, 75]);
      expect(actualGj.features[7].geometry).toBeNull();
      const gjWarns = warnSpy.mock.calls.map(c => String(c[0]));
      expect(gjWarns.some(w => w.includes('empty'))).toBe(true);
      expect(gjWarns.some(w => w.includes('1 point'))).toBe(true);
      expect(gjWarns.some(w => w.includes('<ele>'))).toBe(true);

      warnSpy.mockClear();
      const jRes = await geoAdapter.convert(createTextFile(rawGpx, 'geo_all_scenarios.gpx'), 'gpx', 'json');
      const actualJson = JSON.parse(await jRes.blob.text());
      expect(actualJson).toEqual(expectedJson);
      const trkExt = actualJson.tracks[0].segments[0][0].extensions['gpxtpx:TrackPointExtension'];
      expect(typeof trkExt['gpxtpx:hr']).toBe('number');
      expect(typeof trkExt['gpxtpx:cad']).toBe('number');
      expect(warnSpy.mock.calls.some(c => String(c[0]).includes('empty'))).toBe(true);

      warnSpy.mockClear();
      const cRes = await geoAdapter.convert(createTextFile(rawGpx, 'geo_all_scenarios.gpx'), 'gpx', 'csv');
      const actualCsv = (await cRes.blob.text()).replace(/\r\n/g, '\n');
      expect(actualCsv).toBe(expectedCsv);
      const csvWarns = warnSpy.mock.calls.map(c => String(c[0]));
      expect(csvWarns.some(w => w.includes('skipped empty track segment'))).toBe(true);
      expect(csvWarns.some(w => w.includes('Empty Trace Only'))).toBe(true);
      expect(csvWarns.some(w => w.includes('metadata') && w.includes('route.desc'))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('converts geo_all_scenarios.kml -> GeoJSON, JSON, and CSV matching golden fixtures and checking metadata, null-geometry, WKT, and warnings', async () => {
    const rawKml = readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios.kml'), 'utf8');
    const expectedGeoJson = JSON.parse(readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios_kml.expected.geojson'), 'utf8'));
    const expectedJson = JSON.parse(readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios_kml.expected.json'), 'utf8'));
    const expectedCsv = readFileSync(resolve(GEO_FIXTURE_DIR, 'geo_all_scenarios_kml.expected.csv'), 'utf8')
      .replace(/\r\n/g, '\n');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const gjRes = await geoAdapter.convert(createTextFile(rawKml, 'geo_all_scenarios.kml'), 'kml', 'geojson');
      const actualGj = JSON.parse(await gjRes.blob.text());
      expect(actualGj).toEqual(expectedGeoJson);
      expect(actualGj.metadata.name).toBe('Acklet KML Test Scenarios');
      expect(actualGj.metadata.styles.trailStyle).toBeDefined();
      expect(actualGj.features).toHaveLength(5);
      expect(actualGj.features[2].geometry.coordinates).toHaveLength(2);
      expect(actualGj.features[4].geometry).toBeNull();
      expect(warnSpy.mock.calls.some(c => String(c[0]).includes('Metadata Only Note'))).toBe(true);

      warnSpy.mockClear();
      const jRes = await geoAdapter.convert(createTextFile(rawKml, 'geo_all_scenarios.kml'), 'kml', 'json');
      const jsonText = await jRes.blob.text();
      const actualJson = JSON.parse(jsonText);
      expect(actualJson).toEqual(expectedJson);
      expect(actualJson.metadata.name).toBe('Acklet KML Test Scenarios');
      expect(actualJson.placemarks).toHaveLength(5);
      expect(actualJson.placemarks[0].folder_path).toBe('Regions / Gujarat Heritage');
      expect(actualJson.folders[0].folders[0].placemarks).toBeUndefined();
      expect(jsonText.split('पटेल Ashram Point').length - 1).toBe(1);
      expect(actualJson.placemarks[4].geometry).toBeNull();
      expect(warnSpy.mock.calls.some(c => String(c[0]).includes('Metadata Only Note'))).toBe(true);

      warnSpy.mockClear();
      const cRes = await geoAdapter.convert(createTextFile(rawKml, 'geo_all_scenarios.kml'), 'kml', 'csv');
      const actualCsv = (await cRes.blob.text()).replace(/\r\n/g, '\n');
      expect(actualCsv).toBe(expectedCsv);
      expect(actualCsv.trim().split('\n')).toHaveLength(6); // header + 5 placemarks matching GeoJSON & JSON
      expect(actualCsv).toMatch(/GEOMETRYCOLLECTION \(POINT \([^)]+\), LINESTRING \([^)]+\)\)/);
      expect(actualCsv).toContain('72.5705,23.0205,50 72.5715,23.0205,50 72.5715,23.0215,50 72.5705,23.0215,50 72.5705,23.0205,50');
      expect(actualCsv).toContain(',Metadata Only Note,,,,,Placemark without any geometry,,,,,,');
      const csvWarns = warnSpy.mock.calls.map(c => String(c[0]));
      expect(csvWarns.some(w => w.includes('Metadata Only Note'))).toBe(true);
      expect(csvWarns.some(w => w.includes('trailStyle'))).toBe(true);
      expect(csvWarns.some(w => w.includes('trailStyleMap'))).toBe(true);
      expect(csvWarns.some(w => w.includes('Document.name') && w.includes('Document.description'))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('rejects invalid ICS/GPX/KML with clear error naming the file and reason', async () => {
    await expect(
      calendarAdapter.convert(createTextFile('INVALID DATA', 'my_events.ics'), 'ics', 'csv')
    ).rejects.toThrow(/my_events\.ics/);

    await expect(
      geoAdapter.convert(createTextFile('<gpx><wpt lat="120" lon="10"/></gpx>', 'bad_hike.gpx'), 'gpx', 'geojson')
    ).rejects.toThrow(/bad_hike\.gpx/);

    await expect(
      geoAdapter.convert(createTextFile('<kml><Document></Document>', 'broken.kml'), 'kml', 'json')
    ).rejects.toThrow(/broken\.kml/);
  });
});
