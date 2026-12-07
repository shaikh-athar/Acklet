// apps/tool-file-converter/src/services/adapters/geo-conversion.adapter.ts
import { Injectable } from '@angular/core';
import { IConversionAdapter } from '../adapter.interface';
import { ConversionOptions, ConversionResult, ExecutionMode, FileCategory, FormatDescriptor } from '../../models/converter.models';

const GEO_OUTPUTS: FormatDescriptor[] = [
  { format: 'geojson', label: 'GeoJSON (.geojson)', extension: 'geojson', mimeType: 'application/geo+json', category: 'geo', executionMode: 'browser', description: 'RFC 7946 geographic FeatureCollection', lossless: true },
  { format: 'json', label: 'JSON (.json)', extension: 'json', mimeType: 'application/json', category: 'geo', executionMode: 'browser', description: 'Full structured JSON preserving all elements and metadata', lossless: true },
  { format: 'csv', label: 'CSV Data (.csv)', extension: 'csv', mimeType: 'text/csv', category: 'geo', executionMode: 'browser', description: 'Tabular coordinate export', lossless: false }
];

const SUPPORTED_OUTPUTS_MAP: Record<string, FormatDescriptor[]> = {
  gpx: GEO_OUTPUTS,
  kml: GEO_OUTPUTS
};

interface XmlNode {
  tag: string;
  localName: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

@Injectable({
  providedIn: 'root'
})
export class GeoConversionAdapter implements IConversionAdapter {
  readonly id = 'geo-adapter';
  readonly name = 'Geographic Conversion Adapter';
  readonly category: FileCategory = 'geo';
  readonly executionMode: ExecutionMode = 'browser';

  canConvert(sourceFormat: string, targetFormat: string): boolean {
    const available = SUPPORTED_OUTPUTS_MAP[sourceFormat.toLowerCase()];
    return Boolean(available?.some(o => o.format === targetFormat.toLowerCase()));
  }

  getSupportedOutputs(sourceFormat: string): FormatDescriptor[] {
    return SUPPORTED_OUTPUTS_MAP[sourceFormat.toLowerCase()] || [];
  }

  async convert(
    file: File,
    sourceFormat: string,
    targetFormat: string,
    options?: ConversionOptions,
    onProgress?: (progress: number, stage?: string) => void,
    abortSignal?: AbortSignal
  ): Promise<ConversionResult> {
    const startTime = performance.now();
    const src = sourceFormat.toLowerCase();
    const tgt = targetFormat.toLowerCase();
    if (abortSignal?.aborted) throw new Error('Conversion cancelled by user.');

    onProgress?.(20, 'Reading geographic XML...');
    const rawText = await file.text();
    if (abortSignal?.aborted) throw new Error('Conversion cancelled by user.');

    onProgress?.(50, 'Transforming coordinates...');
    const delim = options?.csvDelimiter || ',';
    let converted = '';
    if (src === 'gpx' && tgt === 'geojson') converted = this.convertGpxToGeoJson(rawText, file.name);
    else if (src === 'gpx' && tgt === 'json') converted = this.convertGpxToJson(rawText, file.name);
    else if (src === 'gpx' && tgt === 'csv') converted = this.convertGpxToCsv(rawText, file.name, delim);
    else if (src === 'kml' && tgt === 'geojson') converted = this.convertKmlToGeoJson(rawText, file.name);
    else if (src === 'kml' && tgt === 'json') converted = this.convertKmlToJson(rawText, file.name);
    else if (src === 'kml' && tgt === 'csv') converted = this.convertKmlToCsv(rawText, file.name, delim);
    else throw new Error(`Geo adapter does not support ${src} -> ${tgt}`);

    const mime = tgt === 'geojson'
      ? 'application/geo+json;charset=utf-8'
      : tgt === 'json'
        ? 'application/json;charset=utf-8'
        : 'text/csv;charset=utf-8';
    const blob = new Blob([converted], { type: mime });
    onProgress?.(100, 'Geographic conversion complete!');

    const dot = file.name.lastIndexOf('.');
    const baseName = dot > 0 ? file.name.slice(0, dot) : file.name;
    return {
      success: true,
      blob,
      outputFormat: tgt,
      outputExtension: tgt,
      outputFileName: `${baseName}.${tgt}`,
      outputSize: blob.size,
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  convertGpxToGeoJson(rawText: string, fileName = 'input.gpx'): string {
    const gpx = this.parseGpx(rawText, fileName);
    const features: any[] = [];
    let missingElePoints = 0;

    for (const wpt of gpx.waypoints) {
      if (wpt.elevation === undefined) missingElePoints++;
      const props: Record<string, any> = { feature_type: 'waypoint' };
      this.copyProps(wpt, props, ['name', 'cmt', 'desc', 'src', 'sym', 'time', 'extensions']);
      if (wpt.type !== undefined && wpt.type !== null) props['activity_type'] = wpt.type;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: this.toCoord(wpt) },
        properties: props
      });
    }

    for (const rte of gpx.routes) {
      const props: Record<string, any> = { feature_type: 'route' };
      this.copyProps(rte, props, ['name', 'cmt', 'desc', 'src', 'extensions']);
      if (rte.type !== undefined && rte.type !== null) props['activity_type'] = rte.type;
      const pts = rte.points as any[];
      const coords = pts.map(p => this.toCoord(p));
      const pointNames: Array<string | null> = [];
      let hasPointName = false;
      const coordTimes: Array<string | null> = [];
      let hasTime = false;
      for (const pt of pts) {
        if (pt.elevation === undefined) missingElePoints++;
        if (pt.name) {
          hasPointName = true;
          pointNames.push(pt.name);
        } else {
          pointNames.push(null);
        }
        if (pt.time) {
          hasTime = true;
          coordTimes.push(pt.time);
        } else {
          coordTimes.push(null);
        }
      }
      if (hasPointName) props['point_names'] = pointNames;
      if (hasTime) props['coordTimes'] = coordTimes;

      let geom: any = null;
      if (coords.length >= 2) geom = { type: 'LineString', coordinates: coords };
      else if (coords.length === 1) {
        console.warn(`GPX route '${rte.name || ''}' in ${fileName} has only 1 point; emitting Point geometry.`);
        geom = { type: 'Point', coordinates: coords[0] };
      } else {
        console.warn(`GPX route '${rte.name || ''}' in ${fileName} is empty (0 points); preserving feature with null geometry.`);
      }
      features.push({ type: 'Feature', geometry: geom, properties: props });
    }

    for (const trk of gpx.tracks) {
      const trkName = trk.name || '';
      const segs = trk.segments as any[][];
      const multiCoords: number[][][] = [];
      const emptySegments: number[] = [];
      const lineTimes: Array<string | null> = [];
      const lineHrs: Array<number | null> = [];
      const lineCads: Array<number | null> = [];
      let hasLineTimes = false;
      let hasLineHrs = false;
      let hasLineCads = false;

      const singlePointSegs: Array<{ segNum: number; pt: any }> = [];

      segs.forEach((seg: any[], idx: number) => {
        if (seg.length === 0) {
          emptySegments.push(idx + 1);
          console.warn(`GPX track '${trkName}' segment #${idx + 1} in ${fileName} is empty; recorded in properties.empty_segments.`);
          return;
        }
        for (const pt of seg) {
          if (pt.elevation === undefined) missingElePoints++;
        }
        if (seg.length === 1) {
          singlePointSegs.push({ segNum: idx + 1, pt: seg[0] });
          return;
        }
        multiCoords.push(seg.map(p => this.toCoord(p)));
        for (const pt of seg) {
          if (pt.time) {
            hasLineTimes = true;
            lineTimes.push(pt.time);
          } else {
            lineTimes.push(null);
          }
          const hr = pt.extensions ? this.findNumericExt(pt.extensions, ['hr', 'heartrate']) : null;
          if (hr !== null) hasLineHrs = true;
          lineHrs.push(hr);

          const cad = pt.extensions ? this.findNumericExt(pt.extensions, ['cad', 'cadence']) : null;
          if (cad !== null) hasLineCads = true;
          lineCads.push(cad);
        }
      });

      if (multiCoords.length > 0) {
        const props: Record<string, any> = { feature_type: 'track' };
        this.copyProps(trk, props, ['name', 'cmt', 'desc', 'src', 'extensions']);
        if (trk.type !== undefined && trk.type !== null) props['activity_type'] = trk.type;
        props['segment_count'] = segs.length;
        if (emptySegments.length) props['empty_segments'] = emptySegments;
        if (hasLineTimes) props['coordTimes'] = lineTimes;
        if (hasLineHrs) props['heartrates'] = lineHrs;
        if (hasLineCads) props['cadences'] = lineCads;

        const geom = multiCoords.length === 1
          ? { type: 'LineString', coordinates: multiCoords[0] }
          : { type: 'MultiLineString', coordinates: multiCoords };
        features.push({ type: 'Feature', geometry: geom, properties: props });
      }

      for (const { segNum, pt } of singlePointSegs) {
        console.warn(`GPX track '${trkName}' segment #${segNum} in ${fileName} has 1 point; emitting Point feature instead of duplicating coordinates.`);
        const ptProps: Record<string, any> = { feature_type: 'track' };
        this.copyProps(trk, ptProps, ['name', 'cmt', 'desc', 'src', 'extensions']);
        if (trk.type !== undefined && trk.type !== null) ptProps['activity_type'] = trk.type;
        ptProps['segment'] = segNum;
        ptProps['segment_count'] = segs.length;
        if (multiCoords.length === 0 && emptySegments.length) ptProps['empty_segments'] = emptySegments;
        if (pt.time) ptProps['coordTimes'] = [pt.time];
        const hr = pt.extensions ? this.findNumericExt(pt.extensions, ['hr', 'heartrate']) : null;
        if (hr !== null) ptProps['heartrates'] = [hr];
        const cad = pt.extensions ? this.findNumericExt(pt.extensions, ['cad', 'cadence']) : null;
        if (cad !== null) ptProps['cadences'] = [cad];

        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: this.toCoord(pt) },
          properties: ptProps
        });
      }

      if (multiCoords.length === 0 && singlePointSegs.length === 0) {
        const props: Record<string, any> = { feature_type: 'track' };
        this.copyProps(trk, props, ['name', 'cmt', 'desc', 'src', 'extensions']);
        if (trk.type !== undefined && trk.type !== null) props['activity_type'] = trk.type;
        props['segment_count'] = segs.length;
        if (emptySegments.length) props['empty_segments'] = emptySegments;
        console.warn(`GPX track '${trkName}' in ${fileName} has no coordinate points; emitting Feature with null geometry.`);
        features.push({ type: 'Feature', geometry: null, properties: props });
      }
    }

    if (missingElePoints > 0) {
      console.warn(`GPX -> GeoJSON note: ${missingElePoints} point(s) in ${fileName} omit <ele>; exported with 2D [lon, lat] coordinates.`);
    }

    const meta: Record<string, any> = {};
    if (gpx.version) meta['version'] = gpx.version;
    if (gpx.creator) meta['creator'] = gpx.creator;
    Object.assign(meta, gpx.metadata);

    const out: Record<string, any> = { type: 'FeatureCollection' };
    if (Object.keys(meta).length > 0) out['metadata'] = meta;
    out['features'] = features;
    return JSON.stringify(out, null, 2) + '\n';
  }

  convertGpxToJson(rawText: string, fileName = 'input.gpx'): string {
    const gpx = this.parseGpx(rawText, fileName);
    for (const trk of gpx.tracks) {
      const trkName = trk.name || '';
      (trk.segments as any[][]).forEach((seg, idx) => {
        if (seg.length === 0) {
          console.warn(`GPX -> JSON track '${trkName}' segment #${idx + 1} in ${fileName} is empty (preserved as []).`);
        }
      });
    }
    const out: Record<string, any> = {};
    if (gpx.version) out['version'] = gpx.version;
    if (gpx.creator) out['creator'] = gpx.creator;
    if (Object.keys(gpx.metadata).length) out['metadata'] = gpx.metadata;
    out['waypoints'] = gpx.waypoints;
    out['routes'] = gpx.routes;
    out['tracks'] = gpx.tracks;
    return JSON.stringify(out, null, 2) + '\n';
  }

  convertGpxToCsv(rawText: string, fileName = 'input.gpx', delimiter = ','): string {
    const gpx = this.parseGpx(rawText, fileName);
    const headers = [
      'type', 'name', 'latitude', 'longitude', 'elevation', 'time', 'segment',
      'route_name', 'track_type', 'desc', 'sym', 'heart_rate', 'cadence'
    ];
    const rows = [headers.join(delimiter)];
    const dropped = new Set<string>();
    if (Object.keys(gpx.metadata).length) dropped.add('metadata');

    const collectExtDropped = (obj: Record<string, any>) => {
      for (const [k, v] of Object.entries(obj)) {
        const idx = k.lastIndexOf(':');
        const local = (idx >= 0 ? k.slice(idx + 1) : k).toLowerCase();
        if (local === 'hr' || local === 'heartrate' || local === 'cad' || local === 'cadence') continue;
        if (v && typeof v === 'object' && !Array.isArray(v)) collectExtDropped(v);
        else dropped.add(k);
      }
    };

    const pushPoint = (type: string, name: string, pt: any, seg: string, routeName: string, trackType: string) => {
      const hr = pt.extensions ? this.findNumericExt(pt.extensions, ['hr', 'heartrate']) : null;
      const cad = pt.extensions ? this.findNumericExt(pt.extensions, ['cad', 'cadence']) : null;
      rows.push([
        type,
        name,
        pt.latitude !== undefined ? String(pt.latitude) : '',
        pt.longitude !== undefined ? String(pt.longitude) : '',
        pt.elevation !== undefined ? String(pt.elevation) : '',
        pt.time || '',
        seg,
        routeName,
        trackType,
        pt.desc || '',
        pt.sym || '',
        hr !== null ? String(hr) : '',
        cad !== null ? String(cad) : ''
      ].map(v => this.escapeCsvCell(v, delimiter)).join(delimiter));
      for (const k of Object.keys(pt)) {
        if (k === 'extensions' && pt.extensions && typeof pt.extensions === 'object') {
          collectExtDropped(pt.extensions);
        } else if (!['latitude', 'longitude', 'elevation', 'time', 'name', 'desc', 'sym'].includes(k)) {
          dropped.add(k);
        }
      }
    };

    for (const w of gpx.waypoints) pushPoint('waypoint', w.name || '', w, '', '', '');
    for (const r of gpx.routes) {
      for (const k of Object.keys(r)) {
        if (k !== 'name' && k !== 'points') dropped.add(`route.${k}`);
      }
      for (const p of r.points) pushPoint('route', p.name || '', p, '', r.name || '', '');
    }
    for (const t of gpx.tracks) {
      for (const k of Object.keys(t)) {
        if (k !== 'name' && k !== 'type' && k !== 'segments') dropped.add(`track.${k}`);
      }
      const trkName = t.name || '';
      const trkType = t.type || '';
      let trkPts = 0;
      (t.segments as any[][]).forEach((seg: any[], i: number) => {
        if (!seg.length) {
          console.warn(`GPX -> CSV skipped empty track segment #${i + 1} in track '${trkName}' of ${fileName}.`);
          return;
        }
        for (const p of seg) {
          pushPoint('track', p.name || trkName, p, String(i + 1), '', trkType);
          trkPts++;
        }
      });
      if (trkPts === 0) {
        const placeholder: any = t.desc ? { desc: t.desc } : {};
        pushPoint('track', trkName, placeholder, t.segments.length ? '1' : '', '', trkType);
        console.warn(`GPX -> CSV track '${trkName}' in ${fileName} has no coordinate points; emitted placeholder row with blank coordinates.`);
      }
    }
    if (rows.length === 1) throw new Error(`NO_GEO_COORDINATES: GPX file '${fileName}' contains no coordinate points.`);
    if (dropped.size > 0) console.warn(`GPX -> CSV omitted non-column elements/extensions from ${fileName}: ${Array.from(dropped).join(', ')}`);
    return rows.join('\n') + '\n';
  }

  convertKmlToGeoJson(rawText: string, fileName = 'input.kml'): string {
    const kml = this.parseKml(rawText, fileName);
    const features: any[] = [];
    for (const pm of kml.flatPlacemarks) {
      if (!pm.geometry) {
        console.warn(`KML -> GeoJSON Placemark '${pm.name}' in ${fileName} has no geometry (preserved with null geometry).`);
      }
      const props: Record<string, any> = {};
      if (pm.name) props['name'] = pm.name;
      if (pm.description) props['description'] = pm.description;
      if (pm.folder_path) {
        props['folder_path'] = pm.folder_path;
        const slash = pm.folder_path.lastIndexOf('/');
        props['folder'] = slash >= 0 ? pm.folder_path.slice(slash + 1).trim() : pm.folder_path;
      }
      if (pm.styleUrl) props['styleUrl'] = pm.styleUrl;
      if (pm.timestamp) props['timestamp'] = pm.timestamp;
      if (pm.timespan) props['timespan'] = pm.timespan;
      if (pm.extended_data && Object.keys(pm.extended_data).length) props['extended_data'] = pm.extended_data;
      features.push({ type: 'Feature', geometry: pm.geometry ?? null, properties: props });
    }
    if (!features.length) throw new Error(`NO_GEO_COORDINATES: No placemarks found in '${fileName}'.`);
    const metadata = this.buildKmlMetadata(kml);
    const out: Record<string, any> = { type: 'FeatureCollection' };
    if (Object.keys(metadata).length > 0) out['metadata'] = metadata;
    out['features'] = features;
    return JSON.stringify(out, null, 2) + '\n';
  }

  convertKmlToJson(rawText: string, fileName = 'input.kml'): string {
    const kml = this.parseKml(rawText, fileName);
    const allPlacemarks = kml.flatPlacemarks.map(pm => {
      if (!pm.geometry) {
        console.warn(`KML -> JSON Placemark '${pm.name}' in ${fileName} has no geometry (preserved with null geometry).`);
      }
      return this.toKmlJsonPlacemark(pm);
    });
    const out: Record<string, any> = {};
    const metadata = this.buildKmlMetadata(kml);
    if (Object.keys(metadata).length > 0) out['metadata'] = metadata;
    if (allPlacemarks.length) out['placemarks'] = allPlacemarks;
    if (kml.folders.length) out['folders'] = kml.folders;
    return JSON.stringify(out, null, 2) + '\n';
  }

  convertKmlToCsv(rawText: string, fileName = 'input.kml', delimiter = ','): string {
    const kml = this.parseKml(rawText, fileName);
    const headers = [
      'type', 'name', 'longitude', 'latitude', 'coordinates', 'holes', 'description', 'folder_path',
      'timestamp', 'timespan_begin', 'timespan_end', 'style_url', 'extended_data'
    ];
    const rows = [headers.join(delimiter)];
    const dropped = new Set<string>();
    if (kml.name) dropped.add('Document.name');
    if (kml.description) dropped.add('Document.description');
    for (const styleId of Object.keys(kml.styles)) {
      console.warn(`KML -> CSV omitted Style definition '${styleId}' from ${fileName}.`);
    }
    for (const smId of Object.keys(kml.style_maps)) {
      console.warn(`KML -> CSV omitted StyleMap definition '${smId}' from ${fileName}.`);
    }

    for (const pm of kml.flatPlacemarks) {
      if (!pm.geometry) {
        console.warn(`KML -> CSV Placemark '${pm.name}' in ${fileName} has no geometry (exported with blank coordinates).`);
      }

      const geomType = pm.geometry ? pm.geometry.type : '';
      const isPoint = geomType === 'Point' && Array.isArray(pm.geometry.coordinates) && pm.geometry.coordinates.length >= 2;
      const lonStr = isPoint ? String(pm.geometry.coordinates[0]) : '';
      const latStr = isPoint ? String(pm.geometry.coordinates[1]) : '';
      const coordStr = pm.geometry ? this.formatKmlGeomCsv(pm.geometry) : '';
      const holesStr = pm.geometry ? this.formatKmlHolesCsv(pm.geometry) : '';
      const tsBegin = pm.timespan?.begin || '';
      const tsEnd = pm.timespan?.end || '';
      const extJson = pm.extended_data && Object.keys(pm.extended_data).length
        ? JSON.stringify(pm.extended_data)
        : '';

      rows.push([
        geomType,
        pm.name || '',
        lonStr,
        latStr,
        coordStr,
        holesStr,
        pm.description || '',
        pm.folder_path || '',
        pm.timestamp || '',
        tsBegin,
        tsEnd,
        pm.styleUrl || '',
        extJson
      ].map(v => this.escapeCsvCell(v, delimiter)).join(delimiter));
    }
    if (rows.length === 1) throw new Error(`NO_GEO_COORDINATES: No placemarks with valid geometry found in '${fileName}'.`);
    if (dropped.size > 0) console.warn(`KML -> CSV omitted non-column elements from ${fileName}: ${Array.from(dropped).join(', ')}`);
    return rows.join('\n') + '\n';
  }

  private buildKmlMetadata(kml: { name: string; description: string; styles: Record<string, any>; style_maps: Record<string, any> }): Record<string, any> {
    const metadata: Record<string, any> = {};
    if (kml.name) metadata['name'] = kml.name;
    if (kml.description) metadata['description'] = kml.description;
    if (Object.keys(kml.styles).length) metadata['styles'] = kml.styles;
    if (Object.keys(kml.style_maps).length) metadata['style_maps'] = kml.style_maps;
    return metadata;
  }

  private parseGpx(rawText: string, fileName: string) {
    const root = this.parseXmlRoot(rawText, 'GPX', fileName);
    if (root.localName.toLowerCase() !== 'gpx') {
      throw new Error(`INVALID_GEO_COORDINATES: Invalid GPX file '${fileName}': root element is <${root.localName}> instead of <gpx>.`);
    }
    const metadata: Record<string, any> = {};
    const waypoints: any[] = [];
    const routes: any[] = [];
    const tracks: any[] = [];

    for (const c of root.children) {
      const tag = c.localName.toLowerCase();
      if (tag === 'metadata') {
        for (const mc of c.children) {
          const mt = mc.localName.toLowerCase();
          if (mt === 'bounds') metadata['bounds'] = { ...mc.attrs };
          else if (mc.children.length) metadata[mt] = this.nodeToObject(mc);
          else if (mc.text) metadata[mt] = mc.text;
        }
      } else if (tag === 'wpt') {
        waypoints.push(this.parseGpxPoint(c, fileName));
      } else if (tag === 'rte') {
        const rte: any = { points: [] };
        for (const rc of c.children) {
          const rt = rc.localName.toLowerCase();
          if (rt === 'rtept') rte.points.push(this.parseGpxPoint(rc, fileName));
          else if (rt === 'extensions') rte.extensions = this.nodeToObject(rc, true);
          else if (rc.text) rte[rt] = rc.text;
        }
        routes.push(rte);
      } else if (tag === 'trk') {
        const trk: any = { segments: [] };
        for (const tc of c.children) {
          const tt = tc.localName.toLowerCase();
          if (tt === 'trkseg') {
            trk.segments.push(
              tc.children.filter(sp => sp.localName.toLowerCase() === 'trkpt').map(sp => this.parseGpxPoint(sp, fileName))
            );
          } else if (tt === 'extensions') trk.extensions = this.nodeToObject(tc, true);
          else if (tc.text) trk[tt] = tc.text;
        }
        tracks.push(trk);
      }
    }

    if (!waypoints.length && !routes.length && !tracks.length) {
      throw new Error(`NO_GEO_COORDINATES: GPX file '${fileName}' contains no waypoints, routes, or tracks.`);
    }
    return {
      version: root.attrs['version'] || '',
      creator: root.attrs['creator'] || '',
      metadata,
      waypoints,
      routes,
      tracks
    };
  }

  private parseGpxPoint(node: XmlNode, fileName: string) {
    const lat = this.parseFinite(node.attrs['lat'], 'latitude', fileName);
    const lon = this.parseFinite(node.attrs['lon'], 'longitude', fileName);
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new Error(`INVALID_GEO_COORDINATES: Invalid GPX file '${fileName}': coordinate out of bounds (${lat}, ${lon}).`);
    }
    const pt: Record<string, any> = { latitude: lat, longitude: lon };
    for (const c of node.children) {
      const tag = c.localName.toLowerCase();
      if (tag === 'ele' && c.text) pt['elevation'] = this.parseFinite(c.text, 'elevation', fileName);
      else if (tag === 'extensions') pt['extensions'] = this.nodeToObject(c, true);
      else if (c.text) pt[tag] = c.text;
    }
    return pt;
  }

  private parseKml(rawText: string, fileName: string) {
    const root = this.parseXmlRoot(rawText, 'KML', fileName);
    if (root.localName.toLowerCase() !== 'kml') {
      throw new Error(`INVALID_GEO_COORDINATES: Invalid KML file '${fileName}': root element is <${root.localName}> instead of <kml>.`);
    }
    const result = {
      name: '',
      description: '',
      styles: {} as Record<string, any>,
      style_maps: {} as Record<string, any>,
      placemarks: [] as any[],
      folders: [] as any[],
      flatPlacemarks: [] as any[]
    };

    const walkContainer = (container: XmlNode, folderPath: string, pmsOut: any[], foldersOut: any[], isDoc: boolean) => {
      for (const c of container.children) {
        const tag = c.localName.toLowerCase();
        if (tag === 'name' && isDoc) result.name = c.text;
        else if (tag === 'description' && isDoc) result.description = c.text;
        else if (tag === 'style' && c.attrs['id']) result.styles[c.attrs['id']] = this.nodeToObject(c);
        else if (tag === 'stylemap' && c.attrs['id']) result.style_maps[c.attrs['id']] = this.nodeToObject(c);
        else if (tag === 'folder') {
          const fname = c.children.find(fc => fc.localName.toLowerCase() === 'name')?.text || '';
          const path = folderPath ? (fname ? `${folderPath} / ${fname}` : folderPath) : fname;
          const folderObj: any = { name: fname };
          if (path) folderObj.path = path;
          const childPms: any[] = [];
          const childFolders: any[] = [];
          walkContainer(c, path, childPms, childFolders, false);
          if (childFolders.length) folderObj.folders = childFolders;
          foldersOut.push(folderObj);
        } else if (tag === 'placemark') {
          const pm = this.parseKmlPlacemark(c, folderPath, fileName);
          result.flatPlacemarks.push(pm);
          pmsOut.push(this.toKmlJsonPlacemark(pm));
        }
      }
    };

    for (const c of root.children) {
      const tag = c.localName.toLowerCase();
      if (tag === 'document') walkContainer(c, '', result.placemarks, result.folders, true);
      else if (tag === 'folder') walkContainer({ ...root, children: [c] }, '', result.placemarks, result.folders, false);
      else if (tag === 'placemark') {
        const pm = this.parseKmlPlacemark(c, '', fileName);
        result.flatPlacemarks.push(pm);
        result.placemarks.push(this.toKmlJsonPlacemark(pm));
      } else if (tag === 'style' && c.attrs['id']) result.styles[c.attrs['id']] = this.nodeToObject(c);
      else if (tag === 'stylemap' && c.attrs['id']) result.style_maps[c.attrs['id']] = this.nodeToObject(c);
    }

    if (!result.flatPlacemarks.length) {
      throw new Error(`NO_GEO_COORDINATES: KML file '${fileName}' contains no <Placemark> entries.`);
    }
    return result;
  }

  private parseKmlPlacemark(node: XmlNode, folderPath: string, fileName: string) {
    const pm: any = { name: '', description: '', folder_path: folderPath, styleUrl: '', extended_data: {}, geometry: null, innerHoleCount: 0 };
    for (const c of node.children) {
      const tag = c.localName.toLowerCase();
      if (tag === 'name') pm.name = c.text;
      else if (tag === 'description') pm.description = c.text;
      else if (tag === 'styleurl') pm.styleUrl = c.text;
      else if (tag === 'timestamp') pm.timestamp = c.children.find(tc => tc.localName.toLowerCase() === 'when')?.text || undefined;
      else if (tag === 'timespan') {
        const ts: Record<string, string> = {};
        for (const tc of c.children) {
          const tt = tc.localName.toLowerCase();
          if (tt === 'begin' || tt === 'end') ts[tt] = tc.text;
        }
        if (Object.keys(ts).length) pm.timespan = ts;
      } else if (tag === 'extendeddata') {
        for (const ec of c.children) {
          const et = ec.localName.toLowerCase();
          if (et === 'data' && ec.attrs['name']) {
            pm.extended_data[ec.attrs['name']] = ec.children.find(v => v.localName.toLowerCase() === 'value')?.text || '';
          } else if (et === 'schemadata') {
            for (const sd of ec.children) {
              if (sd.localName.toLowerCase() === 'simpledata' && sd.attrs['name']) pm.extended_data[sd.attrs['name']] = sd.text;
            }
          }
        }
      } else if (['point', 'linestring', 'polygon', 'multigeometry'].includes(tag)) {
        const holes = { count: 0 };
        pm.geometry = this.parseKmlGeom(c, fileName, holes);
        pm.innerHoleCount += holes.count;
      }
    }
    return pm;
  }

  private toKmlJsonPlacemark(pm: any): Record<string, any> {
    const m: Record<string, any> = {};
    if (pm.name) m['name'] = pm.name;
    if (pm.description) m['description'] = pm.description;
    if (pm.folder_path) m['folder_path'] = pm.folder_path;
    if (pm.styleUrl) m['styleUrl'] = pm.styleUrl;
    if (pm.timestamp) m['timestamp'] = pm.timestamp;
    if (pm.timespan) m['timespan'] = pm.timespan;
    if (pm.extended_data && Object.keys(pm.extended_data).length) m['extended_data'] = pm.extended_data;
    m['geometry'] = pm.geometry;
    return m;
  }

  private parseKmlGeom(node: XmlNode, fileName: string, holes: { count: number }): any {
    const tag = node.localName.toLowerCase();
    if (tag === 'point') {
      const coords = this.parseKmlCoords(node.children.find(c => c.localName.toLowerCase() === 'coordinates')?.text || '', fileName);
      return coords.length ? { type: 'Point', coordinates: coords[0] } : null;
    }
    if (tag === 'linestring') {
      const coords = this.parseKmlCoords(node.children.find(c => c.localName.toLowerCase() === 'coordinates')?.text || '', fileName);
      return coords.length >= 2 ? { type: 'LineString', coordinates: coords } : null;
    }
    if (tag === 'polygon') {
      const rings: number[][][] = [];
      for (const c of node.children) {
        const ct = c.localName.toLowerCase();
        if (ct === 'outerboundaryis' || ct === 'innerboundaryis') {
          const lr = c.children.find(l => l.localName.toLowerCase() === 'linearring');
          const rawRing = lr ? this.parseKmlCoords(lr.children.find(co => co.localName.toLowerCase() === 'coordinates')?.text || '', fileName) : [];
          if (rawRing.length >= 3) {
            const first = rawRing[0];
            const last = rawRing[rawRing.length - 1];
            const closed = first.length === last.length && first.every((v, i) => v === last[i]) ? rawRing : [...rawRing, first];
            if (closed.length >= 4) {
              rings.push(closed);
              if (ct === 'innerboundaryis') holes.count++;
            }
          }
        }
      }
      return rings.length ? { type: 'Polygon', coordinates: rings } : null;
    }
    if (tag === 'multigeometry') {
      const geoms = node.children.map(c => this.parseKmlGeom(c, fileName, holes)).filter(Boolean);
      return geoms.length ? { type: 'GeometryCollection', geometries: geoms } : null;
    }
    return null;
  }

  private parseKmlCoords(raw: string, fileName: string): number[][] {
    if (!raw.trim()) return [];
    return raw.trim().split(/\s+/).filter(Boolean).map(tok => {
      const parts = tok.split(',');
      if (parts.length < 2) throw new Error(`INVALID_GEO_COORDINATES: Invalid KML coordinate tuple '${tok}' in '${fileName}'.`);
      const lon = this.parseFinite(parts[0], 'longitude', fileName);
      const lat = this.parseFinite(parts[1], 'latitude', fileName);
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        throw new Error(`INVALID_GEO_COORDINATES: KML coordinate out of bounds in '${fileName}'.`);
      }
      return parts.length >= 3 && parts[2].trim() !== ''
        ? [lon, lat, this.parseFinite(parts[2], 'altitude', fileName)]
        : [lon, lat];
    });
  }

  private formatKmlGeomCsv(geom: any): string {
    if (geom.type === 'GeometryCollection') {
      return this.formatKmlGeomWkt(geom);
    }
    if (geom.type === 'Point') return geom.coordinates.join(',');
    if (geom.type === 'LineString') return geom.coordinates.map((p: number[]) => p.join(',')).join(' ');
    if (geom.type === 'Polygon' && geom.coordinates?.length) {
      return geom.coordinates[0].map((p: number[]) => p.join(',')).join(' ');
    }
    return '';
  }

  private formatKmlHolesCsv(geom: any): string {
    const holes: string[] = [];
    const walk = (g: any) => {
      if (!g) return;
      if (g.type === 'Polygon' && Array.isArray(g.coordinates) && g.coordinates.length > 1) {
        for (let i = 1; i < g.coordinates.length; i++) {
          holes.push(g.coordinates[i].map((p: number[]) => p.join(',')).join(' '));
        }
      } else if (g.type === 'GeometryCollection' && Array.isArray(g.geometries)) {
        for (const sub of g.geometries) walk(sub);
      }
    };
    walk(geom);
    return holes.join('; ');
  }

  private formatKmlGeomWkt(geom: any): string {
    if (!geom) return '';
    if (geom.type === 'GeometryCollection') {
      const members = (geom.geometries || []).map((g: any) => this.formatKmlGeomWkt(g)).filter(Boolean);
      return members.length ? `GEOMETRYCOLLECTION (${members.join(', ')})` : '';
    }
    if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
      const hasZ = geom.coordinates.length >= 3;
      return `POINT${hasZ ? ' Z (' : ' ('}${geom.coordinates.join(' ')})`;
    }
    if (geom.type === 'LineString' && Array.isArray(geom.coordinates) && geom.coordinates.length) {
      const hasZ = geom.coordinates[0]?.length >= 3;
      return `LINESTRING${hasZ ? ' Z (' : ' ('}${geom.coordinates.map((p: number[]) => p.join(' ')).join(', ')})`;
    }
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && geom.coordinates.length) {
      const hasZ = geom.coordinates[0]?.[0]?.length >= 3;
      const rings = geom.coordinates.map((r: number[][]) => `(${r.map((p: number[]) => p.join(' ')).join(', ')})`);
      return `POLYGON${hasZ ? ' Z (' : ' ('}${rings.join(', ')})`;
    }
    return '';
  }

  private parseXmlRoot(rawText: string, kind: string, fileName: string): XmlNode {
    const cleaned = rawText.replace(/^\uFEFF/, '').trim();
    if (!cleaned) throw new Error(`INVALID_GEO_COORDINATES: Empty ${kind} file '${fileName}'.`);

    const stack: XmlNode[] = [];
    let root: XmlNode | null = null;
    let i = 0;

    while (i < cleaned.length) {
      const lt = cleaned.indexOf('<', i);
      if (lt < 0) {
        if (stack.length > 0) stack[stack.length - 1].text += cleaned.slice(i);
        break;
      }
      if (lt > i && stack.length > 0) {
        stack[stack.length - 1].text += cleaned.slice(i, lt);
      }
      if (cleaned.startsWith('<!--', lt)) {
        const end = cleaned.indexOf('-->', lt + 4);
        if (end < 0) throw new Error(`INVALID_GEO_COORDINATES: Malformed ${kind} XML comment in '${fileName}'.`);
        i = end + 3;
        continue;
      }
      if (cleaned.startsWith('<![CDATA[', lt)) {
        const end = cleaned.indexOf(']]>', lt + 9);
        if (end < 0) throw new Error(`INVALID_GEO_COORDINATES: Unterminated CDATA in '${fileName}'.`);
        if (stack.length > 0) stack[stack.length - 1].text += cleaned.slice(lt + 9, end);
        i = end + 3;
        continue;
      }
      if (cleaned.startsWith('<?', lt) || cleaned.startsWith('<!', lt)) {
        const gt = cleaned.indexOf('>', lt + 2);
        if (gt < 0) throw new Error(`INVALID_GEO_COORDINATES: Malformed ${kind} XML declaration in '${fileName}'.`);
        i = gt + 1;
        continue;
      }

      const gt = this.findTagEnd(cleaned, lt + 1);
      if (gt < 0) throw new Error(`INVALID_GEO_COORDINATES: Malformed ${kind} XML tag in '${fileName}'.`);
      const inside = cleaned.slice(lt + 1, gt).trim();
      i = gt + 1;

      if (inside.startsWith('/')) {
        const closeName = inside.slice(1).trim();
        const top = stack.pop();
        if (!top || top.tag !== closeName) {
          throw new Error(`INVALID_GEO_COORDINATES: Mismatched XML closing tag </${closeName}> in '${fileName}'.`);
        }
        top.text = this.decodeXmlEntities(top.text.trim());
        continue;
      }

      const selfClosing = inside.endsWith('/');
      const body = selfClosing ? inside.slice(0, -1).trim() : inside;
      const spaceIdx = body.search(/\s/);
      const tag = spaceIdx < 0 ? body : body.slice(0, spaceIdx);
      const localName = tag.includes(':') ? tag.slice(tag.indexOf(':') + 1) : tag;
      const attrs = spaceIdx < 0 ? {} : this.parseXmlAttrs(body.slice(spaceIdx + 1));

      const node: XmlNode = { tag, localName, attrs, children: [], text: '' };
      if (stack.length > 0) stack[stack.length - 1].children.push(node);
      else root = node;

      if (!selfClosing) stack.push(node);
    }

    if (!root || stack.length > 0) {
      throw new Error(`INVALID_GEO_COORDINATES: Malformed ${kind} XML in '${fileName}': unclosed or missing elements.`);
    }
    return root;
  }

  private findTagEnd(s: string, start: number): number {
    let quote: string | null = null;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === '>') {
        return i;
      }
    }
    return -1;
  }

  private parseXmlAttrs(raw: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      attrs[m[1]] = this.decodeXmlEntities(m[2] ?? m[3] ?? '');
    }
    return attrs;
  }

  private decodeXmlEntities(s: string): string {
    return s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  private nodeToObject(node: XmlNode, isGpxExtension = false): any {
    const out: Record<string, any> = {};
    for (const [ak, av] of Object.entries(node.attrs)) {
      out[ak] = isGpxExtension ? this.parseScalarOrString(av) : av;
    }
    for (const c of node.children) {
      const k = isGpxExtension ? c.tag : c.localName;
      const val = c.children.length || Object.keys(c.attrs).length
        ? this.nodeToObject(c, isGpxExtension)
        : (isGpxExtension ? this.parseScalarOrString(c.text) : c.text);
      if (k in out) {
        out[k] = Array.isArray(out[k]) ? [...out[k], val] : [out[k], val];
      } else {
        out[k] = val;
      }
    }
    return out;
  }

  private parseScalarOrString(raw: string): string | number {
    if (!raw) return '';
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) {
      const n = Number(raw);
      if (Number.isFinite(n)) return n;
    }
    return raw;
  }

  private toCoord(pt: any): number[] {
    return pt.elevation !== undefined ? [pt.longitude, pt.latitude, pt.elevation] : [pt.longitude, pt.latitude];
  }

  private copyProps(src: any, dst: Record<string, any>, keys: string[]) {
    for (const k of keys) {
      if (src[k] !== undefined && src[k] !== null) dst[k] = src[k];
    }
  }

  private findNumericExt(obj: any, keys: string[]): number | null {
    for (const [rawKey, v] of Object.entries(obj)) {
      const idx = rawKey.lastIndexOf(':');
      const k = (idx >= 0 ? rawKey.slice(idx + 1) : rawKey).toLowerCase();
      if (keys.includes(k)) {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
      }
      if (v && typeof v === 'object') {
        const nested = this.findNumericExt(v, keys);
        if (nested !== null) return nested;
      }
    }
    return null;
  }

  private parseFinite(raw: string | undefined, field: string, fileName: string): number {
    if (raw === undefined || raw.trim() === '') {
      throw new Error(`INVALID_GEO_COORDINATES: Missing ${field} value in '${fileName}'.`);
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      throw new Error(`INVALID_GEO_COORDINATES: Invalid ${field} value '${raw}' in '${fileName}'.`);
    }
    return n;
  }

  private escapeCsvCell(v: string, delim: string): string {
    if (!v) return '';
    if (v.includes(delim) || v.includes('"') || v.includes('\n') || v.includes('\r')) {
      return `"${v.replace(/"/g, '""')}"`;
    }
    return v;
  }
}
